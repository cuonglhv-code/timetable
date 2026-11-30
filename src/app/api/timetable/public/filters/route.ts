import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { PUBLIC_SESSION_VISIBILITY_WHERE } from '@/lib/public-timetable/queries';
import type {
  PublicCentreDTO,
  PublicCourseDTO,
  PublicRoomDTO,
  PublicTeacherDTO,
} from '@/types/public-timetable';

/**
 * Explicit Prisma `select` whitelist for deriving public filter choices from
 * published sessions. Never add internal fields (notes, lmsUrl,
 * examDownloadUrl, isPublished, teacher email/phone/isActive, Centre.address,
 * or Room.isActive).
 */
const PUBLIC_FILTER_SESSION_SELECT = {
  className: true,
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
} as const;

export async function GET() {
  try {
    const sessions = await prisma.classSession.findMany({
      where: PUBLIC_SESSION_VISIBILITY_WHERE,
      select: PUBLIC_FILTER_SESSION_SELECT,
    });

    const centreMap = new Map<string, PublicCentreDTO>();
    const roomMap = new Map<string, PublicRoomDTO>();
    const courseMap = new Map<string, PublicCourseDTO>();
    const teacherMap = new Map<string, PublicTeacherDTO>();
    const classSet = new Set<string>();

    for (const session of sessions) {
      if (!centreMap.has(session.centre.id)) {
        centreMap.set(session.centre.id, {
          id: session.centre.id,
          name: session.centre.name,
        });
      }
      if (!roomMap.has(session.room.id)) {
        roomMap.set(session.room.id, {
          id: session.room.id,
          centreId: session.room.centreId,
          name: session.room.name,
          capacity: session.room.capacity,
        });
      }
      if (!courseMap.has(session.course.id)) {
        courseMap.set(session.course.id, {
          id: session.course.id,
          name: session.course.name,
          category: session.course.category,
          colorHex: session.course.colorHex,
          totalSessions: session.course.totalSessions,
        });
      }
      if (!teacherMap.has(session.teacher.id)) {
        teacherMap.set(session.teacher.id, {
          id: session.teacher.id,
          name: session.teacher.name,
        });
      }
      classSet.add(session.className);
    }

    const byName = <T extends { name: string }>(a: T, b: T) =>
      a.name.localeCompare(b.name);

    const safeCentres: PublicCentreDTO[] = Array.from(centreMap.values()).sort(byName);
    const safeRooms: PublicRoomDTO[] = Array.from(roomMap.values()).sort(byName);
    const safeCourses: PublicCourseDTO[] = Array.from(courseMap.values()).sort(byName);
    const safeTeachers: PublicTeacherDTO[] = Array.from(teacherMap.values()).sort(byName);
    const classes: string[] = Array.from(classSet).sort((a, b) => a.localeCompare(b));

    return NextResponse.json({
      centres: safeCentres,
      rooms: safeRooms,
      courses: safeCourses,
      classes,
      teachers: safeTeachers,
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to load public timetable filters' },
      { status: 500 },
    );
  }
}

