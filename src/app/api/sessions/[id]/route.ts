import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sessionUpdateSchema } from '@/lib/validators';
import { isTimeOverlap, parseDate, formatDate } from '@/lib/utils';
import { requireAuth, canDeleteSession } from '@/lib/auth/authorization';
import { logAudit } from '@/lib/audit';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const user = await requireAuth();
    const { id } = await params;

    const session = await prisma.classSession.findUnique({
      where: { id },
      include: { course: true, teacher: true, centre: true, room: true },
    });

    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    if (user.role === 'TEACHER' && session.teacherId !== user.teacherId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (user.role === 'CENTRE_MANAGER' && user.centreId !== session.centreId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.json(session);
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof Error && error.message === 'Forbidden') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Failed to fetch session' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const user = await requireAuth();
    const { id } = await params;

    if (user.role === 'TEACHER') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const validation = sessionUpdateSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: validation.error.issues },
        { status: 400 }
      );
    }

    const sessionResult = await prisma.$transaction(async (tx) => {
      const existing = await tx.classSession.findUnique({
        where: { id },
        include: { course: true, teacher: true, centre: true, room: true },
      });
      if (!existing) {
        return { isNotFound: true };
      }

      if (user.role === 'CENTRE_MANAGER' && user.centreId !== existing.centreId) {
        return { isForbidden: true };
      }

      const roomId = validation.data.roomId ?? existing.roomId;
      const teacherId = validation.data.teacherId ?? existing.teacherId;
      const date = validation.data.date ? parseDate(validation.data.date) : existing.date;
      const startTime = validation.data.startTime ?? existing.startTime;
      const endTime = validation.data.endTime ?? existing.endTime;

      const conflict = await checkConflicts(tx, id, roomId, teacherId, date, startTime, endTime);
      if (conflict.hasConflict) {
        return {
          isConflict: true,
          error: `Scheduling conflict detected: ${conflict.conflictType === 'room' ? 'Room' : 'Teacher'} is already booked`,
          conflict: conflict.conflictingSession,
          conflictType: conflict.conflictType,
        };
      }

      const testType = validation.data.testType === '' ? null : (validation.data.testType !== undefined ? validation.data.testType : existing.testType);
      const examDownloadUrl = validation.data.examDownloadUrl === '' ? null : (validation.data.examDownloadUrl !== undefined ? validation.data.examDownloadUrl : existing.examDownloadUrl);
      const lmsUrl = validation.data.lmsUrl === '' ? null : (validation.data.lmsUrl !== undefined ? validation.data.lmsUrl : existing.lmsUrl);

      const session = await tx.classSession.update({
        where: { id },
        data: {
          ...validation.data,
          date: validation.data.date ? parseDate(validation.data.date) : undefined,
          notes: validation.data.notes ?? existing.notes,
          testType,
          examDownloadUrl,
          lmsUrl,
        },
        include: { course: true, teacher: true, centre: true, room: true },
      });

      const changes: string[] = [];
      if (validation.data.className && validation.data.className !== existing.className) {
        changes.push(`class name from "${existing.className}" to "${validation.data.className}"`);
      }
      if (validation.data.date && validation.data.date !== formatDate(existing.date)) {
        changes.push(`date from "${formatDate(existing.date)}" to "${validation.data.date}"`);
      }
      if (validation.data.startTime && validation.data.startTime !== existing.startTime) {
        changes.push(`start time from "${existing.startTime}" to "${validation.data.startTime}"`);
      }
      if (validation.data.endTime && validation.data.endTime !== existing.endTime) {
        changes.push(`end time from "${existing.endTime}" to "${validation.data.endTime}"`);
      }
      if (validation.data.teacherId && validation.data.teacherId !== existing.teacherId) {
        changes.push(`teacher to "${session.teacher.name}"`);
      }
      if (validation.data.roomId && validation.data.roomId !== existing.roomId) {
        changes.push(`room to "${session.room.name}"`);
      }
      if (validation.data.isPublished !== undefined && validation.data.isPublished !== existing.isPublished) {
        changes.push(`visibility to ${validation.data.isPublished ? 'Published' : 'Draft'}`);
      }

      await logAudit({
        userId: user.id,
        userName: user.name,
        action: 'UPDATE',
        entityType: 'ClassSession',
        entityId: session.id,
        entityName: session.className,
        details: changes.length > 0 ? `Updated session: ${changes.join(', ')}` : 'Updated session properties with no major scheduling changes',
      });

      return { isConflict: false, data: session };
    }, {
      isolationLevel: 'Serializable'
    });

    if (sessionResult.isNotFound) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    if (sessionResult.isForbidden) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (sessionResult.isConflict) {
      return NextResponse.json(
        {
          error: sessionResult.error,
          conflict: 'conflict' in sessionResult ? sessionResult.conflict : undefined,
          conflictType: 'conflictType' in sessionResult ? sessionResult.conflictType : undefined,
        },
        { status: 409 }
      );
    }

    return NextResponse.json(sessionResult.data);
  } catch (error: unknown) {
    if (error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2034') {
      return NextResponse.json({ error: 'Scheduling conflict: Concurrent scheduling action detected. Please try again.' }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof Error && error.message === 'Forbidden') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Failed to update session' }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const user = await requireAuth();
    const { id } = await params;

    if (!canDeleteSession(user)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const existing = await prisma.classSession.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    if (user.role === 'CENTRE_MANAGER' && user.centreId !== existing.centreId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await prisma.classSession.delete({ where: { id } });

    await logAudit({
      userId: user.id,
      userName: user.name,
      action: 'DELETE',
      entityType: 'ClassSession',
      entityId: id,
      entityName: existing.className,
      details: `Deleted class session "${existing.className}" previously scheduled on ${existing.date.toISOString().split('T')[0]} at ${existing.startTime}-${existing.endTime}`,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof Error && error.message === 'Forbidden') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Failed to delete session' }, { status: 500 });
  }
}

type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function checkConflicts(
  tx: TransactionClient,
  excludeId: string,
  roomId: string,
  teacherId: string,
  date: Date,
  startTime: string,
  endTime: string
) {
  const sessionsOnDate = await tx.classSession.findMany({
    where: {
      id: { not: excludeId },
      date,
      OR: [{ roomId }, { teacherId }],
    },
    include: { course: true, teacher: true, centre: true, room: true },
  });

  for (const session of sessionsOnDate) {
    if (isTimeOverlap(startTime, endTime, session.startTime, session.endTime)) {
      if (session.roomId === roomId) {
        return { hasConflict: true, conflictingSession: session, conflictType: 'room' as const };
      }
      if (session.teacherId === teacherId) {
        return { hasConflict: true, conflictingSession: session, conflictType: 'teacher' as const };
      }
    }
  }

  return { hasConflict: false, conflictType: 'none' as const };
}
