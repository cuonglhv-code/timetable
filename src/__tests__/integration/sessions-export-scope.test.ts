import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/sessions/export/route';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';

vi.mock('@/lib/auth/authorization', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { classSession: { findMany: vi.fn() } } }));

type Row = {
  id: string;
  teacherId: string;
  centreId: string;
  courseId: string;
  className: string;
  date: Date;
  startTime: string;
  endTime: string;
  notes: string | null;
  course: { name: string; category: string };
  teacher: { name: string };
  centre: { name: string };
  room: { name: string };
};

const row = (id: string, teacherId: string, centreId: string, courseId: string): Row => ({
  id,
  teacherId,
  centreId,
  courseId,
  className: `Class ${id}`,
  date: new Date(Date.UTC(2026, 10, 23)),
  startTime: '09:00',
  endTime: '10:00',
  notes: `Notes ${id}`,
  course: { name: `Course ${courseId}`, category: 'General' },
  teacher: { name: `Teacher ${teacherId}` },
  centre: { name: `Centre ${centreId}` },
  room: { name: `Room ${id}` },
});

const ROWS: Row[] = [
  row('A-T1-C1', 'T1', 'A', 'C1'),
  row('A-T2-C2', 'T2', 'A', 'C2'),
  row('B-T1-C2', 'T1', 'B', 'C2'),
  row('B-T2-C1', 'T2', 'B', 'C1'),
];

const staff = (over: Record<string, unknown>) => ({
  id: 'u1',
  email: 'user@jaxtina.test',
  name: 'Test User',
  role: 'TEACHER',
  centreId: null,
  teacherId: null,
  ...over,
});

function emulateDb() {
  vi.mocked(prisma.classSession.findMany).mockImplementation(
    ((args: { where?: Record<string, unknown> }) =>
      Promise.resolve(
        ROWS.filter(
          (r) =>
            (args.where?.teacherId === undefined || r.teacherId === args.where.teacherId) &&
            (args.where?.centreId === undefined || r.centreId === args.where.centreId) &&
            (args.where?.courseId === undefined || r.courseId === args.where.courseId),
        ),
      )) as unknown as typeof prisma.classSession.findMany,
  );
}

const call = (qs = '') => GET(new Request(`http://localhost/api/sessions/export${qs}`));
const lastWhere = () => vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0]?.where;

describe('GET /api/sessions/export scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    emulateDb();
  });

  it('returns 401 for anonymous callers', async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error('Unauthorized'));
    const res = await call();
    expect(res.status).toBe(401);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('scopes a teacher to their own rows and ignores query filters', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: 'T1' }) as never);
    const res = await call('?teacherId=T2&centreId=B');
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(lastWhere()).toMatchObject({ teacherId: 'T1' });
    expect(body).toContain('Class A-T1-C1');
    expect(body).toContain('Class B-T1-C2');
    expect(body).not.toContain('Class B-T2-C1');
    expect(body).not.toContain('Class A-T2-C2');
  });

  it('fails closed when a teacher has no teacherId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: null }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Forbidden' });
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('fails closed when a teacher assignment is an empty string', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: '' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('scopes a manager to their own centre and ignores centreId=B', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const res = await call('?centreId=B');
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(lastWhere()).toMatchObject({ centreId: 'A' });
    expect(body).toContain('Class A-T1-C1');
    expect(body).toContain('Class A-T2-C2');
    expect(body).not.toContain('Class B-T1-C2');
  });

  it('fails closed when a manager has no centreId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: null }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('denies an unknown role', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'CONTRACTOR' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('lets an admin narrow by centre, teacher and course', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    const res = await call('?centreId=B&teacherId=T2&courseId=C1');
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(lastWhere()).toMatchObject({ centreId: 'B', teacherId: 'T2', courseId: 'C1' });
    expect(body).toContain('Class B-T2-C1');
    expect(body).not.toContain('Class A-T1-C1');
  });

  it('lets a supervisor narrow by course', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'ACADEMIC_SUPERVISOR', centreId: null }) as never,
    );
    const res = await call('?courseId=C2');
    const body = await res.text();
    expect(body).toContain('Class A-T2-C2');
    expect(body).toContain('Class B-T1-C2');
    expect(body).not.toContain('Class A-T1-C1');
  });

  it('keeps a date range as an additional filter', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    await call('?startDate=2026-11-01&endDate=2026-11-30');
    const where = lastWhere() as { date?: { gte?: unknown; lte?: unknown } };
    expect(where.date?.gte).toBeInstanceOf(Date);
    expect(where.date?.lte).toBeInstanceOf(Date);
  });

  it('still returns the CSV header', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    const body = await (await call()).text();
    expect(body.split('\n')[0]).toBe(
      'Date,Day,Start,End,Class Name,Course,Category,Teacher,Centre,Room,Notes,Status',
    );
  });
});
