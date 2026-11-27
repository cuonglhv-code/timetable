import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';
import { POST } from '@/app/api/sessions/route';
import { PATCH } from '@/app/api/sessions/[id]/route';

vi.mock('@/lib/auth/authorization', () => ({
  requireAuth: vi.fn(),
  canDeleteSession: vi.fn(() => true),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}));

vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn(),
}));

describe('Internal session API isPublished handling', () => {
  beforeEach(() => {
    vi.mocked(requireAuth).mockResolvedValue({
      id: 'user-1',
      email: 'admin@jaxtina.test',
      name: 'Admin User',
      role: 'CENTRAL_ADMIN',
      centreId: null,
      teacherId: null,
    });
  });

  it('accepts isPublished=false on POST /api/sessions and returns it', async () => {
    const createMock = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'sess-draft-1',
      ...data,
      course: { id: 'c1', name: 'IELTS 1' },
      teacher: { id: 't1', name: 'Teacher A' },
      centre: { id: 'ce1', name: 'Centre A' },
      room: { id: 'r1', name: 'Room 101' },
    }));

    vi.mocked(prisma.$transaction).mockImplementation((async (
      cb: (tx: unknown) => Promise<unknown>,
    ) => {
      return cb({
        classSession: {
          findMany: vi.fn().mockResolvedValue([]),
          create: createMock,
        },
      });
    }) as unknown as typeof prisma.$transaction);

    const req = new NextRequest('http://localhost/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        className: 'Draft Class A',
        courseId: 'c1',
        teacherId: 't1',
        centreId: 'ce1',
        roomId: 'r1',
        date: '2026-11-27',
        startTime: '18:00',
        endTime: '20:00',
        isPublished: false,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.isPublished).toBe(false);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          isPublished: false,
        }),
      }),
    );
  });

  it('allows toggling isPublished on PATCH /api/sessions/[id]', async () => {
    const updateMock = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'sess-draft-1',
      className: 'Draft Class A',
      date: new Date('2026-11-27T00:00:00.000Z'),
      startTime: '18:00',
      endTime: '20:00',
      isPublished: data.isPublished,
      course: { id: 'c1', name: 'IELTS 1' },
      teacher: { id: 't1', name: 'Teacher A' },
      centre: { id: 'ce1', name: 'Centre A' },
      room: { id: 'r1', name: 'Room 101' },
    }));

    vi.mocked(prisma.$transaction).mockImplementation((async (
      cb: (tx: unknown) => Promise<unknown>,
    ) => {
      return cb({
        classSession: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'sess-draft-1',
            className: 'Draft Class A',
            centreId: 'ce1',
            roomId: 'r1',
            teacherId: 't1',
            date: new Date('2026-11-27T00:00:00.000Z'),
            startTime: '18:00',
            endTime: '20:00',
            notes: null,
            testType: null,
            examDownloadUrl: null,
            lmsUrl: null,
            isPublished: false,
            course: { id: 'c1', name: 'IELTS 1' },
            teacher: { id: 't1', name: 'Teacher A' },
            centre: { id: 'ce1', name: 'Centre A' },
            room: { id: 'r1', name: 'Room 101' },
          }),
          findMany: vi.fn().mockResolvedValue([]),
          update: updateMock,
        },
      });
    }) as unknown as typeof prisma.$transaction);

    const req = new NextRequest('http://localhost/api/sessions/sess-draft-1', {
      method: 'PATCH',
      body: JSON.stringify({ isPublished: true }),
    });

    const res = await PATCH(req, {
      params: Promise.resolve({ id: 'sess-draft-1' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isPublished).toBe(true);
  });
});

