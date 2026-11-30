import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { formatDate } from '@/lib/utils';
import {
  getPublicSessions,
  PublicTimetableValidationError,
} from '@/lib/public-timetable/queries';
import {
  MAX_PUBLIC_DATE_RANGE_DAYS,
  type PublicSessionDTO,
} from '@/types/public-timetable';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const optionalIdSchema = z
  .string()
  .trim()
  .min(1, 'Filter parameter cannot be empty')
  .max(100, 'Filter parameter is too long')
  .optional();

const publicExportQuerySchema = z
  .object({
    centreId: optionalIdSchema,
    roomId: optionalIdSchema,
    courseId: optionalIdSchema,
    teacherId: optionalIdSchema,
    className: optionalIdSchema,
    from: z.string().regex(DATE_REGEX, 'from must be in YYYY-MM-DD format').optional(),
    to: z.string().regex(DATE_REGEX, 'to must be in YYYY-MM-DD format').optional(),
  })
  .superRefine((data, ctx) => {
    if ((data.from && !data.to) || (!data.from && data.to)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Both from and to must be provided together',
        path: [data.from ? 'to' : 'from'],
      });
    }
  });

function getCurrentUtcWeekRange(): { from: string; to: string } {
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const dayOfWeek = todayUtc.getUTCDay() === 0 ? 7 : todayUtc.getUTCDay();
  const monday = new Date(todayUtc.getTime() - (dayOfWeek - 1) * MS_PER_DAY);
  const sunday = new Date(monday.getTime() + 6 * MS_PER_DAY);
  return {
    from: formatDate(monday),
    to: formatDate(sunday),
  };
}

function parseStrictUtcDate(value: string): Date | null {
  if (!DATE_REGEX.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sessionToCsvRow(session: PublicSessionDTO): string {
  const cells = [
    session.date,
    session.startTime,
    session.endTime,
    session.className,
    session.course.name,
    session.course.category,
    session.teacher.name,
    session.centre.name,
    session.room.name,
    session.sessionNumber !== null ? String(session.sessionNumber) : '',
    session.testType ?? '',
  ];
  return cells.map(escapeCsvCell).join(',');
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const rawParams: Record<string, string | undefined> = {
      centreId: searchParams.get('centreId') ?? undefined,
      roomId: searchParams.get('roomId') ?? undefined,
      courseId: searchParams.get('courseId') ?? undefined,
      teacherId: searchParams.get('teacherId') ?? undefined,
      className: searchParams.get('className') ?? undefined,
      from: searchParams.get('from') ?? undefined,
      to: searchParams.get('to') ?? undefined,
    };

    const parsed = publicExportQuerySchema.safeParse(rawParams);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid query parameters', details: parsed.error.issues },
        { status: 400 },
      );
    }

    const { centreId, roomId, courseId, teacherId, className } = parsed.data;
    const { from, to } =
      parsed.data.from && parsed.data.to
        ? { from: parsed.data.from, to: parsed.data.to }
        : getCurrentUtcWeekRange();

    const start = parseStrictUtcDate(from);
    const end = parseStrictUtcDate(to);
    if (!start || !end) {
      return NextResponse.json(
        { error: 'Invalid calendar date in from or to' },
        { status: 400 },
      );
    }

    if (end.getTime() < start.getTime()) {
      return NextResponse.json(
        { error: 'to must be on or after from' },
        { status: 400 },
      );
    }

    const diffDays = (end.getTime() - start.getTime()) / MS_PER_DAY;
    if (diffDays > MAX_PUBLIC_DATE_RANGE_DAYS) {
      return NextResponse.json(
        { error: `Date range cannot exceed ${MAX_PUBLIC_DATE_RANGE_DAYS} days` },
        { status: 400 },
      );
    }

    const sessions = await getPublicSessions({
      startDate: from,
      endDate: to,
      centreId,
      roomId,
      courseId,
      teacherId,
      className,
    });

    const header =
      'Date,Start,End,Class,Course,Category,Teacher,Centre,Room,Session,Test Type';
    const lines = [header, ...sessions.map(sessionToCsvRow)];
    const csvWithBom = `\uFEFF${lines.join('\r\n')}`;

    return new NextResponse(csvWithBom, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="jaxtina-timetable-${from}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof PublicTimetableValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Failed to export public timetable' },
      { status: 500 },
    );
  }
}

