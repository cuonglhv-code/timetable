import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prisma } from '@/lib/prisma';
import {
  MAX_PUBLIC_DATE_RANGE_DAYS,
  PUBLIC_SESSION_SELECT,
  PublicTimetableValidationError,
  getPublicSessions,
  getPublicSessionsByCourse,
  getPublicSessionsByRoomOrCentre,
  getPublicSessionsByClassName,
  getPublicSessionsByTeacher,
} from '@/lib/public-timetable/queries';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    classSession: {
      findMany: vi.fn(),
    },
  },
}));

/**
 * Simulated DB row containing sensitive internal fields that might exist in
 * the database or be returned by an over-broad mock.
 */
const DIRTY_DB_ROW = {
  id: 'sess-1',
  className: 'IELTS Achiever 1 — Group A',
  date: new Date('2026-11-27T00:00:00.000Z'),
  startTime: '18:00',
  endTime: '20:00',
  seriesId: 'series-1',
  sessionNumber: 3,
  testType: 'MINI_TEST',
  // Forbidden ClassSession fields:
  notes: 'Internal staff note: student needs extra support',
  examDownloadUrl: 'https://internal.jaxtina.edu/exams/secret.pdf',
  lmsUrl: 'https://lms.jaxtina.com/tests/123',
  createdAt: new Date('2026-11-01T00:00:00.000Z'),
  updatedAt: new Date('2026-11-02T00:00:00.000Z'),
  course: {
    id: 'course-1',
    name: 'IELTS Achiever 1',
    category: 'IELTS',
    colorHex: '#e8a020',
    totalSessions: 24,
  },
  teacher: {
    id: 'teacher-1',
    name: 'Nguyen Van A',
    // Forbidden Teacher fields:
    email: 'nguyenvana@jaxtina.edu.vn',
    phone: '0901234567',
    isActive: true,
  },
  centre: {
    id: 'centre-1',
    name: 'Jaxtina Cau Giay',
    // Forbidden Centre fields:
    address: '123 Cau Giay, Hanoi',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  },
  room: {
    id: 'room-1',
    centreId: 'centre-1',
    name: 'Room 301',
    capacity: 20,
    // Forbidden Room field:
    isActive: true,
  },
};

describe('public-timetable DTO & queries', () => {
  beforeEach(() => {
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([
      DIRTY_DB_ROW as never,
    ]);
  });

  it('uses explicit select whitelists (never include) and filters active rooms/teachers', async () => {
    await getPublicSessions({
      startDate: '2026-11-23',
      endDate: '2026-11-29',
    });

    const callArgs = vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0];
    expect(callArgs).toBeDefined();
    expect(callArgs).not.toHaveProperty('include');
    expect(callArgs?.select).toEqual(PUBLIC_SESSION_SELECT);
    expect(callArgs?.where).toMatchObject({
      isPublished: true,
      room: { isActive: true },
      teacher: { isActive: true },
    });

    // Verify teacher select only asks for id + name
    expect(PUBLIC_SESSION_SELECT.teacher.select).toEqual({
      id: true,
      name: true,
    });
  });

  it('returns only whitelisted fields and strips forbidden fields even if present on DB rows', async () => {
    const result = await getPublicSessions({
      startDate: '2026-11-23',
      endDate: '2026-11-29',
    });

    expect(result).toHaveLength(1);
    const dto = result[0];

    expect(dto).toEqual({
      id: 'sess-1',
      className: 'IELTS Achiever 1 — Group A',
      date: '2026-11-27',
      startTime: '18:00',
      endTime: '20:00',
      seriesId: 'series-1',
      sessionNumber: 3,
      testType: 'MINI_TEST',
      course: {
        id: 'course-1',
        name: 'IELTS Achiever 1',
        category: 'IELTS',
        colorHex: '#e8a020',
        totalSessions: 24,
      },
      teacher: {
        id: 'teacher-1',
        name: 'Nguyen Van A',
      },
      centre: {
        id: 'centre-1',
        name: 'Jaxtina Cau Giay',
      },
      room: {
        id: 'room-1',
        centreId: 'centre-1',
        name: 'Room 301',
        capacity: 20,
      },
    });

    // Explicitly assert forbidden fields are absent
    expect(dto).not.toHaveProperty('notes');
    expect(dto).not.toHaveProperty('isPublished');
    expect(dto).not.toHaveProperty('examDownloadUrl');
    expect(dto).not.toHaveProperty('lmsUrl');
    expect(dto).not.toHaveProperty('createdAt');
    expect(dto).not.toHaveProperty('updatedAt');
    expect(dto.teacher).not.toHaveProperty('email');
    expect(dto.teacher).not.toHaveProperty('phone');
    expect(dto.teacher).not.toHaveProperty('isActive');
    expect(dto.room).not.toHaveProperty('isActive');
    expect(dto.centre).not.toHaveProperty('address');
  });

  it('excludes unpublished sessions and includes published ones when querying', async () => {
    const dbRows = [
      { ...DIRTY_DB_ROW, id: 'pub-1', isPublished: true },
      { ...DIRTY_DB_ROW, id: 'draft-1', isPublished: false },
    ];
    vi.mocked(prisma.classSession.findMany).mockImplementation((async (args?: {
      where?: { isPublished?: boolean };
    }) => {
      return dbRows.filter(
        (r) =>
          args?.where?.isPublished === undefined ||
          r.isPublished === args.where.isPublished,
      ) as never;
    }) as unknown as typeof prisma.classSession.findMany);

    const result = await getPublicSessions({
      startDate: '2026-11-23',
      endDate: '2026-11-29',
    });

    expect(result.map((s) => s.id)).toEqual(['pub-1']);
  });

  it('supports querying by course, room/centre, className, and teacher', async () => {
    await getPublicSessionsByCourse('course-1', '2026-11-23', '2026-11-29', 'centre-1');
    expect(vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0]?.where).toMatchObject({
      courseId: 'course-1',
      centreId: 'centre-1',
    });

    await getPublicSessionsByRoomOrCentre(
      { centreId: 'centre-1', roomId: 'room-1' },
      '2026-11-23',
      '2026-11-29',
    );
    expect(vi.mocked(prisma.classSession.findMany).mock.calls[1]?.[0]?.where).toMatchObject({
      centreId: 'centre-1',
      roomId: 'room-1',
    });

    await getPublicSessionsByClassName(
      'IELTS Achiever 1 — Group A',
      '2026-11-23',
      '2026-11-29',
    );
    expect(vi.mocked(prisma.classSession.findMany).mock.calls[2]?.[0]?.where).toMatchObject({
      className: 'IELTS Achiever 1 — Group A',
    });

    await getPublicSessionsByTeacher('teacher-1', '2026-11-23', '2026-11-29');
    expect(vi.mocked(prisma.classSession.findMany).mock.calls[3]?.[0]?.where).toMatchObject({
      teacherId: 'teacher-1',
    });
  });

  describe('date range & parameter validation', () => {
    it('rejects endDate earlier than startDate without querying Prisma', async () => {
      await expect(
        getPublicSessions({ startDate: '2026-11-29', endDate: '2026-11-23' }),
      ).rejects.toThrow(PublicTimetableValidationError);
      expect(prisma.classSession.findMany).not.toHaveBeenCalled();
    });

    it('rejects malformed date strings without querying Prisma', async () => {
      await expect(
        getPublicSessions({ startDate: '2026/11/23', endDate: '2026-11-29' }),
      ).rejects.toThrow(PublicTimetableValidationError);
      expect(prisma.classSession.findMany).not.toHaveBeenCalled();
    });

    it('rejects non-existent calendar dates without querying Prisma', async () => {
      await expect(
        getPublicSessions({ startDate: '2026-02-30', endDate: '2026-03-05' }),
      ).rejects.toThrow(PublicTimetableValidationError);
      expect(prisma.classSession.findMany).not.toHaveBeenCalled();
    });

    it('exports MAX_PUBLIC_DATE_RANGE_DAYS as 31', () => {
      expect(MAX_PUBLIC_DATE_RANGE_DAYS).toBe(31);
    });

    it('accepts a 31-day range and sets end-of-day UTC on lte', async () => {
      await getPublicSessions({
        startDate: '2026-11-01',
        endDate: '2026-12-02',
      });
      const whereDate = vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0]
        ?.where?.date as { gte?: Date; lte?: Date } | undefined;
      expect(whereDate?.gte?.toISOString()).toBe('2026-11-01T00:00:00.000Z');
      expect(whereDate?.lte?.toISOString()).toBe('2026-12-02T23:59:59.999Z');
    });

    it('rejects date ranges exceeding 31 days (32 days) without querying Prisma', async () => {
      await expect(
        getPublicSessions({ startDate: '2026-11-01', endDate: '2026-12-03' }),
      ).rejects.toThrow(PublicTimetableValidationError);
      expect(prisma.classSession.findMany).not.toHaveBeenCalled();
    });

    it('rejects empty identifiers on scoped helpers', async () => {
      await expect(
        getPublicSessionsByCourse('   ', '2026-11-23', '2026-11-29'),
      ).rejects.toThrow(PublicTimetableValidationError);
      await expect(
        getPublicSessionsByRoomOrCentre({}, '2026-11-23', '2026-11-29'),
      ).rejects.toThrow(PublicTimetableValidationError);
      await expect(
        getPublicSessionsByClassName('', '2026-11-23', '2026-11-29'),
      ).rejects.toThrow(PublicTimetableValidationError);
      await expect(
        getPublicSessionsByTeacher('', '2026-11-23', '2026-11-29'),
      ).rejects.toThrow(PublicTimetableValidationError);
      expect(prisma.classSession.findMany).not.toHaveBeenCalled();
    });
  });
});

