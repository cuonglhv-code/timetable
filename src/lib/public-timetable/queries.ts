/**
 * Read-only, whitelist-projected Prisma queries for the public timetable.
 *
 * Every query uses an explicit `select` whitelist (never `include`) and a
 * defensive DTO mapper so internal fields (notes, exam/LMS URLs, teacher
 * contacts, etc.) can never leave this module.
 *
 * @module lib/public-timetable/queries
 */

import { prisma } from '@/lib/prisma';
import { formatDate } from '@/lib/utils';
import {
  MAX_PUBLIC_DATE_RANGE_DAYS,
  type PublicFilterOptions,
  type PublicSessionDTO,
} from '@/types/public-timetable';

export { MAX_PUBLIC_DATE_RANGE_DAYS };

/**
 * Shared Prisma `where` predicate defining when a ClassSession is visible on
 * the public timetable and eligible to populate public filter lists.
 */
export const PUBLIC_SESSION_VISIBILITY_WHERE = {
  isPublished: true,
  room: { isActive: true },
  teacher: { isActive: true },
} as const;

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export class PublicTimetableValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublicTimetableValidationError';
  }
}

/**
 * Explicit Prisma `select` whitelist for public session queries.
 * Never add `notes`, `examDownloadUrl`, `lmsUrl`, `teacher.email`,
 * `teacher.phone`, `teacher.isActive`, or `room.isActive` here.
 */
export const PUBLIC_SESSION_SELECT = {
  id: true,
  className: true,
  date: true,
  startTime: true,
  endTime: true,
  seriesId: true,
  sessionNumber: true,
  testType: true,
  course: {
    select: {
      id: true,
      name: true,
      category: true,
      colorHex: true,
      totalSessions: true,
    },
  },
  teacher: {
    select: {
      id: true,
      name: true,
    },
  },
  centre: {
    select: {
      id: true,
      name: true,
    },
  },
  room: {
    select: {
      id: true,
      centreId: true,
      name: true,
      capacity: true,
    },
  },
} as const;

interface SelectedPublicSessionRow {
  id: string;
  className: string;
  date: Date;
  startTime: string;
  endTime: string;
  seriesId: string | null;
  sessionNumber: number | null;
  testType: string | null;
  course: {
    id: string;
    name: string;
    category: string;
    colorHex: string | null;
    totalSessions: number | null;
  };
  teacher: {
    id: string;
    name: string;
  };
  centre: {
    id: string;
    name: string;
  };
  room: {
    id: string;
    centreId: string;
    name: string;
    capacity: number | null;
  };
}

/**
 * Parse and validate a YYYY-MM-DD string as a real UTC calendar date.
 */
function parseStrictUtcDate(value: string, fieldName: string): Date {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) {
    throw new PublicTimetableValidationError(
      `${fieldName} must be in YYYY-MM-DD format`,
    );
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new PublicTimetableValidationError(
      `${fieldName} is not a valid calendar date`,
    );
  }
  return date;
}

/**
 * Validate that startDate <= endDate and the span does not exceed
 * MAX_PUBLIC_DATE_RANGE_DAYS.
 */
export function validatePublicDateRange(
  startDate: string,
  endDate: string,
): { start: Date; end: Date } {
  const start = parseStrictUtcDate(startDate, 'startDate');
  const end = parseStrictUtcDate(endDate, 'endDate');

  if (end.getTime() < start.getTime()) {
    throw new PublicTimetableValidationError(
      'endDate must be on or after startDate',
    );
  }

  const diffDays = (end.getTime() - start.getTime()) / MS_PER_DAY;
  if (diffDays > MAX_PUBLIC_DATE_RANGE_DAYS) {
    throw new PublicTimetableValidationError(
      `Date range cannot exceed ${MAX_PUBLIC_DATE_RANGE_DAYS} days`,
    );
  }

  const endOfDay = new Date(end);
  endOfDay.setUTCHours(23, 59, 59, 999);

  return { start, end: endOfDay };
}

function nonEmpty(value: string | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Defensive projection mapper: copies only whitelisted DTO fields so even
 * unexpected extra properties on a row object are stripped.
 */
export function toPublicSessionDTO(
  row: SelectedPublicSessionRow,
): PublicSessionDTO {
  return {
    id: row.id,
    className: row.className,
    date: formatDate(row.date),
    startTime: row.startTime,
    endTime: row.endTime,
    seriesId: row.seriesId,
    sessionNumber: row.sessionNumber,
    testType: row.testType,
    course: {
      id: row.course.id,
      name: row.course.name,
      category: row.course.category,
      colorHex: row.course.colorHex,
      totalSessions: row.course.totalSessions,
    },
    teacher: {
      id: row.teacher.id,
      name: row.teacher.name,
    },
    centre: {
      id: row.centre.id,
      name: row.centre.name,
    },
    room: {
      id: row.room.id,
      centreId: row.room.centreId,
      name: row.room.name,
      capacity: row.room.capacity,
    },
  };
}

/**
 * Core read-only query for public sessions. Enforces date-range bounds and
 * restricts results to active rooms and active teachers.
 */
export async function getPublicSessions(
  filters: PublicFilterOptions,
): Promise<PublicSessionDTO[]> {
  const { start, end } = validatePublicDateRange(
    filters.startDate,
    filters.endDate,
  );

  const centreId = nonEmpty(filters.centreId);
  const roomId = nonEmpty(filters.roomId);
  const courseId = nonEmpty(filters.courseId);
  const teacherId = nonEmpty(filters.teacherId);
  const className = nonEmpty(filters.className);

  const rows = await prisma.classSession.findMany({
    where: {
      ...PUBLIC_SESSION_VISIBILITY_WHERE,
      date: { gte: start, lte: end },
      ...(centreId ? { centreId } : {}),
      ...(roomId ? { roomId } : {}),
      ...(courseId ? { courseId } : {}),
      ...(teacherId ? { teacherId } : {}),
      ...(className ? { className } : {}),
    },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    select: PUBLIC_SESSION_SELECT,
  });

  return rows.map((row) =>
    toPublicSessionDTO(row as unknown as SelectedPublicSessionRow),
  );
}

/**
 * Get public sessions for a specific course within a bounded date range.
 */
export async function getPublicSessionsByCourse(
  courseId: string,
  startDate: string,
  endDate: string,
  centreId?: string,
): Promise<PublicSessionDTO[]> {
  const validCourseId = nonEmpty(courseId);
  if (!validCourseId) {
    throw new PublicTimetableValidationError('courseId is required');
  }
  return getPublicSessions({
    courseId: validCourseId,
    centreId,
    startDate,
    endDate,
  });
}

/**
 * Get public sessions for a room and/or centre within a bounded date range.
 */
export async function getPublicSessionsByRoomOrCentre(
  params: { centreId?: string; roomId?: string },
  startDate: string,
  endDate: string,
): Promise<PublicSessionDTO[]> {
  const centreId = nonEmpty(params.centreId);
  const roomId = nonEmpty(params.roomId);
  if (!centreId && !roomId) {
    throw new PublicTimetableValidationError(
      'At least one of centreId or roomId is required',
    );
  }
  return getPublicSessions({
    centreId,
    roomId,
    startDate,
    endDate,
  });
}

/**
 * Get public sessions for a specific class name within a bounded date range.
 */
export async function getPublicSessionsByClassName(
  className: string,
  startDate: string,
  endDate: string,
  centreId?: string,
): Promise<PublicSessionDTO[]> {
  const validClassName = nonEmpty(className);
  if (!validClassName) {
    throw new PublicTimetableValidationError('className is required');
  }
  return getPublicSessions({
    className: validClassName,
    centreId,
    startDate,
    endDate,
  });
}

/**
 * Get public sessions for a specific teacher (display name only) within a
 * bounded date range.
 */
export async function getPublicSessionsByTeacher(
  teacherId: string,
  startDate: string,
  endDate: string,
): Promise<PublicSessionDTO[]> {
  const validTeacherId = nonEmpty(teacherId);
  if (!validTeacherId) {
    throw new PublicTimetableValidationError('teacherId is required');
  }
  return getPublicSessions({
    teacherId: validTeacherId,
    startDate,
    endDate,
  });
}

