import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';
import { resolveSessionScope } from '@/lib/auth/session-scope';

export async function GET(req: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') ?? '').trim();
    if (!q || q.length < 2) return NextResponse.json([]);

    const scope = resolveSessionScope(user, {});
    if (!scope.ok) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const search = { contains: q, mode: 'insensitive' as const };

    const centreResults: Promise<Array<{ id: string; name: string; address: string | null }>> =
      user.role === 'TEACHER'
        ? Promise.resolve([])
        : prisma.centre.findMany({
            where:
              user.role === 'CENTRE_MANAGER'
                ? { id: user.centreId as string, name: search }
                : { name: search },
            take: 3,
            select: { id: true, name: true, address: true },
          });

    const [sessions, teachers, courses, centres] = await Promise.all([
      prisma.classSession.findMany({
        where: { ...scope.where, OR: [{ className: search }] },
        take: 5,
        select: {
          id: true,
          className: true,
          date: true,
          startTime: true,
          course: { select: { colorHex: true } },
          centre: { select: { name: true } },
        },
        orderBy: { date: 'desc' },
      }),
      prisma.teacher.findMany({
        where: { name: search },
        take: 5,
        select: { id: true, name: true, isActive: true },
      }),
      prisma.course.findMany({
        where: { OR: [{ name: search }, { category: search }] },
        take: 5,
        select: { id: true, name: true, category: true, colorHex: true },
      }),
      centreResults,
    ]);

    const results = [
      ...sessions.map(s => ({
        type: 'session',
        id: s.id,
        title: s.className,
        subtitle: `${new Date(s.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${s.startTime} · ${s.centre.name}`,
        color: s.course.colorHex,
      })),
      ...teachers.map(t => ({
        type: 'teacher',
        id: t.id,
        title: t.name,
        subtitle: 'Teacher',
        color: '#34d399',
      })),
      ...courses.map(c => ({
        type: 'course',
        id: c.id,
        title: c.name,
        subtitle: c.category,
        color: c.colorHex ?? '#6366f1',
      })),
      ...centres.map(c => ({
        type: 'centre',
        id: c.id,
        title: c.name,
        subtitle: c.address ?? 'Centre',
        color: '#a78bfa',
      })),
    ];

    return NextResponse.json(results);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (message === 'Forbidden') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
