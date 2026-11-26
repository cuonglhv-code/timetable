import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/search/route';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';

vi.mock('@/lib/auth/authorization', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    classSession: { findMany: vi.fn() },
    teacher: { findMany: vi.fn() },
    course: { findMany: vi.fn() },
    centre: { findMany: vi.fn() },
  },
}));

type SessionRow = {
  id: string;
  className: string;
  date: Date;
  startTime: string;
  teacherId: string;
  centreId: string;
  course: { colorHex: string | null };
  centre: { name: string };
};

const SESSIONS: SessionRow[] = [
  {
    id: 's-a-t1',
    className: 'Alpha T1 A',
    date: new Date(Date.UTC(2026, 10, 23)),
    startTime: '09:00',
    teacherId: 'T1',
    centreId: 'A',
    course: { colorHex: '#111111' },
    centre: { name: 'Centre Alpha' },
  },
  {
    id: 's-a-t2',
    className: 'Alpha T2 A',
    date: new Date(Date.UTC(2026, 10, 24)),
    startTime: '10:00',
    teacherId: 'T2',
    centreId: 'A',
    course: { colorHex: '#222222' },
    centre: { name: 'Centre Alpha' },
  },
  {
    id: 's-b-t1',
    className: 'Alpha T1 B',
    date: new Date(Date.UTC(2026, 10, 25)),
    startTime: '11:00',
    teacherId: 'T1',
    centreId: 'B',
    course: { colorHex: '#333333' },
    centre: { name: 'Centre Alpha B' },
  },
];

const TEACHERS = [{ id: 'T1', name: 'Alpha Teacher', isActive: true, email: 'secret@example.test' }];
const COURSES = [{ id: 'C1', name: 'Alpha Course', category: 'General', colorHex: '#444444' }];
const CENTRES = [
  { id: 'A', name: 'Centre Alpha', address: '1 Secret Road' },
  { id: 'B', name: 'Centre Alpha B', address: '2 Secret Road' },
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
        SESSIONS.filter(
          (r) =>
            (args.where?.teacherId === undefined || r.teacherId === args.where.teacherId) &&
            (args.where?.centreId === undefined || r.centreId === args.where.centreId),
        ),
      )) as unknown as typeof prisma.classSession.findMany,
  );
  vi.mocked(prisma.teacher.findMany).mockResolvedValue(TEACHERS as never);
  vi.mocked(prisma.course.findMany).mockResolvedValue(COURSES as never);
  vi.mocked(prisma.centre.findMany).mockImplementation(
    ((args: { where?: Record<string, unknown> }) =>
      Promise.resolve(
        CENTRES.filter((c) => args.where?.id === undefined || c.id === args.where.id),
      )) as unknown as typeof prisma.centre.findMany,
  );
}

const call = () => GET(new Request('http://localhost/api/search?q=alpha'));
const sessionWhere = () => vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0]?.where;
const teacherArgs = () => vi.mocked(prisma.teacher.findMany).mock.calls[0]?.[0];
const centreArgs = () => vi.mocked(prisma.centre.findMany).mock.calls[0]?.[0];

describe('GET /api/search scope', () => {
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

  it('scopes a teacher to their own sessions and hides centres', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: 'T1' }) as never);
    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(sessionWhere()).toMatchObject({ teacherId: 'T1' });
    expect(prisma.centre.findMany).not.toHaveBeenCalled();
    const titles = body.map((r: { title: string }) => r.title);
    expect(titles).toContain('Alpha T1 A');
    expect(titles).toContain('Alpha T1 B');
    expect(titles).not.toContain('Alpha T2 A');
    expect(titles).not.toContain('Centre Alpha');
  });

  it('never returns a teacher email from search', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    const body = await (await call()).json();
    expect(JSON.stringify(body)).not.toContain('secret@example.test');
    const teacher = body.find((r: { type: string }) => r.type === 'teacher');
    expect(teacher).toMatchObject({ title: 'Alpha Teacher', subtitle: 'Teacher' });
    expect(teacher).not.toHaveProperty('email');
  });

  it('queries teachers by name only and selects minimal fields', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    await call();
    expect(teacherArgs()).toMatchObject({
      where: { name: { contains: 'alpha', mode: 'insensitive' } },
      select: { id: true, name: true, isActive: true },
    });
    expect(JSON.stringify(teacherArgs()?.where)).not.toContain('email');
  });

  it('scopes a manager to their own centre for sessions and centres', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const body = await (await call()).json();
    expect(sessionWhere()).toMatchObject({ centreId: 'A' });
    expect(centreArgs()).toMatchObject({ where: { id: 'A', name: expect.anything() } });
    const titles = body.map((r: { title: string }) => r.title);
    expect(titles).toContain('Centre Alpha');
    expect(titles).not.toContain('Centre Alpha B');
  });

  it('fails closed when a manager has no centreId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: null }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
    expect(prisma.teacher.findMany).not.toHaveBeenCalled();
  });

  it('denies an unknown role', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'CONTRACTOR' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('leaves admin session results unfiltered', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    await call();
    expect(sessionWhere()).not.toHaveProperty('teacherId');
    expect(sessionWhere()).not.toHaveProperty('centreId');
    expect(centreArgs()).toMatchObject({ where: { name: expect.anything() } });
    expect(centreArgs()?.where).not.toHaveProperty('id');
  });
});
