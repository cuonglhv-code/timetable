import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import type {
  PublicCentreDTO,
  PublicCourseDTO,
  PublicRoomDTO,
  PublicTeacherDTO,
} from '@/types/public-timetable';

export async function GET() {
  try {
    const [centres, rooms, courses, teachers, classRows] = await Promise.all([
      prisma.centre.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      prisma.room.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, centreId: true, name: true, capacity: true },
      }),
      prisma.course.findMany({
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          category: true,
          colorHex: true,
          totalSessions: true,
        },
      }),
      prisma.teacher.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      prisma.classSession.findMany({
        where: {
          isPublished: true,
          room: { isActive: true },
          teacher: { isActive: true },
        },
        distinct: ['className'],
        orderBy: { className: 'asc' },
        select: { className: true },
      }),
    ]);

    const safeCentres: PublicCentreDTO[] = centres.map((c) => ({
      id: c.id,
      name: c.name,
    }));
    const safeRooms: PublicRoomDTO[] = rooms.map((r) => ({
      id: r.id,
      centreId: r.centreId,
      name: r.name,
      capacity: r.capacity,
    }));
    const safeCourses: PublicCourseDTO[] = courses.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      colorHex: c.colorHex,
      totalSessions: c.totalSessions,
    }));
    const safeTeachers: PublicTeacherDTO[] = teachers.map((t) => ({
      id: t.id,
      name: t.name,
    }));
    const classes: string[] = classRows.map((row) => row.className);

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

