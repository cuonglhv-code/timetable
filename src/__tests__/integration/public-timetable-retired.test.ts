import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GET } from '@/app/api/public/timetable/route';
import { prisma } from '@/lib/prisma';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    classSession: { findMany: vi.fn() },
    centre: { findMany: vi.fn() },
  },
}));

describe('retired public timetable endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 410 with no timetable payload', async () => {
    const res = await GET();
    expect(res.status).toBe(410);
    const body = await res.json();
    expect(body).toEqual({ error: 'Gone' });
    expect(body).not.toHaveProperty('sessions');
    expect(body).not.toHaveProperty('centres');
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
    expect(prisma.centre.findMany).not.toHaveBeenCalled();
  });

  it('takes no request parameter, so no query or cookie can influence it', () => {
    expect(GET.length).toBe(0);
  });

  it('has no Prisma import in the route source', () => {
    const source = readFileSync(
      path.resolve(process.cwd(), 'src/app/api/public/timetable/route.ts'),
      'utf8',
    );
    expect(source).not.toContain('@/lib/prisma');
    expect(source).not.toContain('searchParams');
  });
});
