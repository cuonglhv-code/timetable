import { describe, it, expect, vi } from 'vitest';
import { prisma } from '@/lib/prisma';
import * as healthRoute from '@/app/api/health/route';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(),
  },
}));

describe('GET /api/health', () => {
  it('returns 200 with connected status when database responds', async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ 1: 1 }] as never);

    const res = await healthRoute.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.database).toBe('connected');
    expect(typeof body.timestamp).toBe('string');
  });

  it('returns 503 without leaking internal error details when database fails', async () => {
    vi.mocked(prisma.$queryRaw).mockRejectedValueOnce(
      new Error('postgresql://secret-user:secret-pass@db.internal:5432/prod'),
    );

    const res = await healthRoute.GET();
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');

    const text = await res.text();
    const body = JSON.parse(text);
    expect(body.status).toBe('error');
    expect(body.database).toBe('disconnected');
    expect(text).not.toContain('secret-pass');
    expect(text).not.toContain('postgresql://');
  });

  it('is GET-only', () => {
    expect('POST' in healthRoute).toBe(false);
    expect('PATCH' in healthRoute).toBe(false);
    expect('DELETE' in healthRoute).toBe(false);
  });
});
