import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/auth/authorization';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

function parseBoundedInt(raw: string | null, fallback: number, min: number, max?: number): number {
  const parsed = raw !== null ? Number.parseInt(raw, 10) : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  const clampedMin = Math.max(min, parsed);
  return max !== undefined ? Math.min(max, clampedMin) : clampedMin;
}

export async function GET(req: Request) {
  try {
    await requireRole(['CENTRAL_ADMIN']);
    const { searchParams } = new URL(req.url);
    const limit = parseBoundedInt(searchParams.get('limit'), DEFAULT_LIMIT, 1, MAX_LIMIT);
    const page = parseBoundedInt(searchParams.get('page'), 0, 0);
    const action = searchParams.get('action') ?? undefined;
    const entity = searchParams.get('entityType') ?? undefined;

    const where: Record<string, unknown> = {};
    if (action) where.action = action;
    if (entity) where.entityType = entity;

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: page * limit,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return NextResponse.json({ logs, total, page, limit });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof Error && error.message === 'Forbidden') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
