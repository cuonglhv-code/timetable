import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/auth/authorization';
import { GET } from '@/app/api/audit-log/route';

vi.mock('@/lib/auth/authorization', () => ({
  requireRole: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    auditLog: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

describe('GET /api/audit-log access control & pagination bounds', () => {
  beforeEach(() => {
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([]);
    vi.mocked(prisma.auditLog.count).mockResolvedValue(0);
  });

  it('returns 401 when unauthenticated', async () => {
    vi.mocked(requireRole).mockRejectedValueOnce(new Error('Unauthorized'));

    const res = await GET(new Request('http://localhost/api/audit-log'));
    expect(res.status).toBe(401);
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('returns 403 for non-CENTRAL_ADMIN roles', async () => {
    vi.mocked(requireRole).mockRejectedValueOnce(new Error('Forbidden'));

    const res = await GET(new Request('http://localhost/api/audit-log'));
    expect(res.status).toBe(403);
    expect(requireRole).toHaveBeenCalledWith(['CENTRAL_ADMIN']);
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('returns logs for CENTRAL_ADMIN with default pagination', async () => {
    vi.mocked(requireRole).mockResolvedValueOnce({
      id: 'admin-1',
      email: 'admin@jaxtina.test',
      name: 'Admin',
      role: 'CENTRAL_ADMIN',
      centreId: null,
      teacherId: null,
    });
    vi.mocked(prisma.auditLog.findMany).mockResolvedValueOnce([
      {
        id: 'log-1',
        userId: 'admin-1',
        userName: 'Admin',
        action: 'CREATE',
        entityType: 'ClassSession',
        entityId: 's-1',
        entityName: 'IELTS 1',
        details: 'Created session',
        createdAt: new Date('2026-11-30T10:00:00.000Z'),
      } as never,
    ]);
    vi.mocked(prisma.auditLog.count).mockResolvedValueOnce(1);

    const res = await GET(new Request('http://localhost/api/audit-log'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(1);
    expect(body.page).toBe(0);
    expect(body.limit).toBe(50);
    expect(body.logs).toHaveLength(1);
  });

  it('clamps out-of-range and malformed pagination parameters safely', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      id: 'admin-1',
      email: 'admin@jaxtina.test',
      name: 'Admin',
      role: 'CENTRAL_ADMIN',
      centreId: null,
      teacherId: null,
    });

    const res1 = await GET(new Request('http://localhost/api/audit-log?page=-5&limit=9999'));
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.page).toBe(0);
    expect(body1.limit).toBe(100);
    expect(prisma.auditLog.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ take: 100, skip: 0 }),
    );

    const res2 = await GET(new Request('http://localhost/api/audit-log?page=abc&limit=0'));
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.page).toBe(0);
    expect(body2.limit).toBe(1);
    expect(prisma.auditLog.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ take: 1, skip: 0 }),
    );
  });
});
