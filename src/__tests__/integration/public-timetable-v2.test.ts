import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import * as publicRoute from '@/app/api/timetable/public/route';
import * as filtersRoute from '@/app/api/timetable/public/filters/route';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    classSession: { findMany: vi.fn() },
    centre: { findMany: vi.fn() },
    room: { findMany: vi.fn() },
    course: { findMany: vi.fn() },
    teacher: { findMany: vi.fn() },
  },
}));

const DIRTY_SESSION_ROW = {
  id: 'sess-1',
  className: 'IELTS Achiever 1 — Group A',
  date: new Date('2026-11-25T00:00:00.000Z'),
  startTime: '18:00',
  endTime: '20:00',
  seriesId: 'series-1',
  sessionNumber: 1,
  testType: null,
  notes: 'CONFIDENTIAL STAFF NOTE',
  examDownloadUrl: 'https://internal.jaxtina.edu/exam.pdf',
  lmsUrl: 'https://lms.jaxtina.com/test/1',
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
    email: 'teacher@jaxtina.edu.vn',
    phone: '0901234567',
    isActive: true,
  },
  centre: {
    id: 'centre-1',
    name: 'Jaxtina Cau Giay',
    address: '123 Cau Giay',
  },
  room: {
    id: 'room-1',
    centreId: 'centre-1',
    name: 'Room 301',
    capacity: 20,
    isActive: true,
  },
};

describe('Phase 2 public timetable API endpoints', () => {
  beforeEach(() => {
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([
      DIRTY_SESSION_ROW as never,
    ]);
  });

  it('returns 200 with sessions and meta for a valid 7-day request', async () => {
    const req = new NextRequest(
      'http://localhost/api/timetable/public?from=2026-11-23&to=2026-11-29&centreId=centre-1',
    );
    const res = await publicRoute.GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.meta).toEqual({
      from: '2026-11-23',
      to: '2026-11-29',
      count: 1,
    });
    expect(body.sessions).toHaveLength(1);
    expect(body.sessions[0].teacher).toEqual({
      id: 'teacher-1',
      name: 'Nguyen Van A',
    });
  });

  it('defaults to the current week when from and to are omitted', async () => {
    const req = new NextRequest('http://localhost/api/timetable/public');
    const res = await publicRoute.GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.meta.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.meta.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.meta.count).toBe(1);
  });

  it('returns 200 for a 31-day range and 400 for a 32-day range', async () => {
    const okReq = new NextRequest(
      'http://localhost/api/timetable/public?from=2026-11-01&to=2026-12-02',
    );
    const okRes = await publicRoute.GET(okReq);
    expect(okRes.status).toBe(200);

    const badReq = new NextRequest(
      'http://localhost/api/timetable/public?from=2026-11-01&to=2026-12-03',
    );
    const badRes = await publicRoute.GET(badReq);
    expect(badRes.status).toBe(400);
  });

  it('returns 400 for invalid dates, partial date ranges, or empty filter IDs', async () => {
    const badUrls = [
      'http://localhost/api/timetable/public?from=2026-02-30&to=2026-03-05',
      'http://localhost/api/timetable/public?from=2026/11/23&to=2026-11-29',
      'http://localhost/api/timetable/public?from=2026-11-29&to=2026-11-23',
      'http://localhost/api/timetable/public?from=2026-11-23',
      'http://localhost/api/timetable/public?centreId=%20%20',
    ];

    for (const url of badUrls) {
      const res = await publicRoute.GET(new NextRequest(url));
      expect(res.status).toBe(400);
    }
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('never leaks notes, examDownloadUrl, lmsUrl, teacher.email, or teacher.phone in JSON', async () => {
    const req = new NextRequest(
      'http://localhost/api/timetable/public?from=2026-11-23&to=2026-11-29',
    );
    const res = await publicRoute.GET(req);
    const text = await res.text();

    expect(text).not.toContain('notes');
    expect(text).not.toContain('CONFIDENTIAL STAFF NOTE');
    expect(text).not.toContain('examDownloadUrl');
    expect(text).not.toContain('exam.pdf');
    expect(text).not.toContain('lmsUrl');
    expect(text).not.toContain('lms.jaxtina.com');
    expect(text).not.toContain('teacher@jaxtina.edu.vn');
    expect(text).not.toContain('0901234567');
    expect(text).not.toContain('123 Cau Giay');
  });

  it('returns safe filter lists on GET /api/timetable/public/filters without sensitive fields', async () => {
    vi.mocked(prisma.centre.findMany).mockResolvedValue([
      { id: 'c1', name: 'Cau Giay', address: '123 Secret St' } as never,
    ]);
    vi.mocked(prisma.room.findMany).mockResolvedValue([
      { id: 'r1', centreId: 'c1', name: 'Room 101', capacity: 20, isActive: true } as never,
    ]);
    vi.mocked(prisma.course.findMany).mockResolvedValue([
      { id: 'co1', name: 'IELTS 1', category: 'IELTS', colorHex: '#e8a020', totalSessions: 24 } as never,
    ]);
    vi.mocked(prisma.teacher.findMany).mockResolvedValue([
      { id: 't1', name: 'Nguyen Van A', email: 't@jaxtina.edu.vn', phone: '0900' } as never,
    ]);
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([
      { className: 'IELTS 1 - Group A' } as never,
    ]);

    const res = await filtersRoute.GET();
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);

    expect(body).toEqual({
      centres: [{ id: 'c1', name: 'Cau Giay' }],
      rooms: [{ id: 'r1', centreId: 'c1', name: 'Room 101', capacity: 20 }],
      courses: [{ id: 'co1', name: 'IELTS 1', category: 'IELTS', colorHex: '#e8a020', totalSessions: 24 }],
      classes: ['IELTS 1 - Group A'],
      teachers: [{ id: 't1', name: 'Nguyen Van A' }],
    });
    expect(text).not.toContain('t@jaxtina.edu.vn');
    expect(text).not.toContain('0900');
    expect(text).not.toContain('123 Secret St');
    expect(text).not.toContain('isActive');
  });

  it('does not export POST, PATCH, or DELETE on public endpoints', () => {
    expect('POST' in publicRoute).toBe(false);
    expect('PATCH' in publicRoute).toBe(false);
    expect('DELETE' in publicRoute).toBe(false);
    expect('POST' in filtersRoute).toBe(false);
    expect('PATCH' in filtersRoute).toBe(false);
    expect('DELETE' in filtersRoute).toBe(false);
  });
});

