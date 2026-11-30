import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import * as exportRoute from '@/app/api/timetable/public/export/route';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    classSession: { findMany: vi.fn() },
  },
}));

const DIRTY_SESSION_ROW = {
  id: 'sess-1',
  className: 'IELTS Achiever 1, Group A',
  date: new Date('2026-11-25T00:00:00.000Z'),
  startTime: '18:00',
  endTime: '20:00',
  seriesId: 'series-1',
  sessionNumber: 3,
  testType: 'MINI_TEST',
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

describe('GET /api/timetable/public/export', () => {
  beforeEach(() => {
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([
      DIRTY_SESSION_ROW as never,
    ]);
  });

  it('returns UTF-8 CSV with BOM, expected headers, and only safe fields', async () => {
    const req = new NextRequest(
      'http://localhost/api/timetable/public/export?from=2026-11-23&to=2026-11-29&centreId=centre-1',
    );
    const res = await exportRoute.GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    expect(res.headers.get('Content-Disposition')).toBe(
      'attachment; filename="jaxtina-timetable-2026-11-23.csv"',
    );

    const bytes = new Uint8Array(await res.clone().arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);

    const csv = await res.text();
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
    expect(lines[0]).toBe(
      'Date,Start,End,Class,Course,Category,Teacher,Centre,Room,Session,Test Type',
    );
    expect(lines[1]).toBe(
      '2026-11-25,18:00,20:00,"IELTS Achiever 1, Group A",IELTS Achiever 1,IELTS,Nguyen Van A,Jaxtina Cau Giay,Room 301,3,MINI_TEST',
    );

    // Ensure no sensitive fields appear anywhere
    expect(csv).not.toContain('CONFIDENTIAL STAFF NOTE');
    expect(csv).not.toContain('exam.pdf');
    expect(csv).not.toContain('lms.jaxtina.com');
    expect(csv).not.toContain('teacher@jaxtina.edu.vn');
    expect(csv).not.toContain('0901234567');
  });

  it('returns 200 for a 31-day range and 400 for a 32-day range', async () => {
    const okReq = new NextRequest(
      'http://localhost/api/timetable/public/export?from=2026-11-01&to=2026-12-02',
    );
    const okRes = await exportRoute.GET(okReq);
    expect(okRes.status).toBe(200);

    const badReq = new NextRequest(
      'http://localhost/api/timetable/public/export?from=2026-11-01&to=2026-12-03',
    );
    const badRes = await exportRoute.GET(badReq);
    expect(badRes.status).toBe(400);
  });

  it('does not export POST, PATCH, or DELETE', () => {
    expect('POST' in exportRoute).toBe(false);
    expect('PATCH' in exportRoute).toBe(false);
    expect('DELETE' in exportRoute).toBe(false);
  });
});
