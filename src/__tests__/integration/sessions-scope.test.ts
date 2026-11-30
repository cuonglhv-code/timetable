import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/sessions/route';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth/authorization', () => ({
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
  canAccessCentre: vi.fn(),
  canDeleteSession: vi.fn(),
  getTeacherSessions: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: { $transaction: vi.fn(), classSession: { findMany: vi.fn() } },
}));

vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));

type Row = { id: string; teacherId: string; centreId: string };

const ROWS: Row[] = [
  { id: 't1-a', teacherId: 'T1', centreId: 'A' },
  { id: 't1-b', teacherId: 'T1', centreId: 'B' },
  { id: 't2-a', teacherId: 'T2', centreId: 'A' },
  { id: 't2-b', teacherId: 'T2', centreId: 'B' },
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

/** A fake database that applies only the two filters this endpoint must set. */
function emulateDb() {
  vi.mocked(prisma.classSession.findMany).mockImplementation(
    ((args: { where?: Record<string, unknown> }) =>
      Promise.resolve(
        ROWS.filter(
          (r) =>
            (args.where?.teacherId === undefined || r.teacherId === args.where.teacherId) &&
            (args.where?.centreId === undefined || r.centreId === args.where.centreId),
        ),
      )) as unknown as typeof prisma.classSession.findMany,
  );
}

const call = (qs = '', headers?: Record<string, string>) =>
  GET(new NextRequest(`http://localhost/api/sessions${qs}`, { headers }));

const ids = async (res: Response) => ((await res.json()) as Row[]).map((r) => r.id);

const lastWhere = () =>
  vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0]?.where;

describe('GET /api/sessions role scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    emulateDb();
  });

  it('rejects anonymous callers without returning rows', async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error('Unauthorized'));
    const res = await call();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('ignores a legacy viewer_email cookie', async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error('Unauthorized'));
    const res = await call('', { cookie: 'viewer_email=staff@jaxtina.com' });
    expect(res.status).toBe(401);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('scopes a teacher to their own sessions', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: 'T1' }) as never);
    const res = await call();
    expect(res.status).toBe(200);
    expect(await ids(res)).toEqual(['t1-a', 't1-b']);
    expect(lastWhere()).toMatchObject({ teacherId: 'T1' });
  });

  it('ignores a conflicting teacherId query parameter for a teacher', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: 'T1' }) as never);
    await call('?teacherId=T2');
    expect(lastWhere()).toMatchObject({ teacherId: 'T1' });
  });

  it('returns 403 without querying when a teacher has no teacherId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: null }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Forbidden' });
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('returns 403 when a teacher assignment is an empty string', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: '' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('scopes a centre manager to their own centre', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const res = await call();
    expect(res.status).toBe(200);
    expect(await ids(res)).toEqual(['t1-a', 't2-a']);
    expect(lastWhere()).toMatchObject({ centreId: 'A' });
  });

  it('ignores a conflicting centreId query parameter for a manager', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const res = await call('?centreId=B');
    expect(res.status).toBe(200);
    expect(lastWhere()).toMatchObject({ centreId: 'A' });
    expect(await ids(res)).toEqual(['t1-a', 't2-a']);
  });

  it('returns 403 without querying when a manager has no centreId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: null }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('returns 403 when a manager centreId is an empty string', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: '' }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('leaves central admin unfiltered', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    const res = await call();
    expect(await ids(res)).toEqual(['t1-a', 't1-b', 't2-a', 't2-b']);
    expect(lastWhere()).not.toHaveProperty('teacherId');
    expect(lastWhere()).not.toHaveProperty('centreId');
  });

  it('leaves academic supervisor unfiltered', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'ACADEMIC_SUPERVISOR', centreId: null }) as never,
    );
    const res = await call();
    expect(await ids(res)).toEqual(['t1-a', 't1-b', 't2-a', 't2-b']);
  });

  it('denies an unknown role instead of granting admin scope', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CONTRACTOR', centreId: null }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('keeps the date range on an authorised manager browse', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const res = await call('?startDate=2026-06-15&endDate=2026-06-21');
    expect(res.status).toBe(200);
    const where = lastWhere() as { date?: { gte?: Date; lte?: Date } };
    expect(where.date?.gte).toBeInstanceOf(Date);
    expect(where.date?.lte).toBeInstanceOf(Date);
    expect(where.date?.gte?.toISOString()).toBe('2026-06-15T00:00:00.000Z');
    expect(where.date?.lte?.toISOString()).toBe('2026-06-21T23:59:59.999Z');
    expect(await ids(res)).toEqual(['t1-a', 't2-a']);
  });
});
