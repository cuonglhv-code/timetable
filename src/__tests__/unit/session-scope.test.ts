import { describe, it, expect } from 'vitest';
import { resolveSessionScope } from '@/lib/auth/session-scope';

const user = (over: Record<string, unknown>) =>
  ({
    role: 'TEACHER',
    centreId: null,
    teacherId: null,
    ...over,
  }) as never;

describe('resolveSessionScope', () => {
  it('forces a teacher to their own teacherId and ignores filters', () => {
    expect(
      resolveSessionScope(user({ role: 'TEACHER', teacherId: 'T1' }), {
        teacherId: 'T2',
        centreId: 'B',
      }),
    ).toEqual({ ok: true, where: { teacherId: 'T1' } });
  });

  it.each([[null], [undefined], [''], ['   ']])(
    'fails closed for a teacher assignment of %j',
    (teacherId) => {
      expect(resolveSessionScope(user({ role: 'TEACHER', teacherId }))).toEqual({
        ok: false,
        reason: 'forbidden',
      });
    },
  );

  it('forces a manager to their own centre and ignores filters', () => {
    expect(
      resolveSessionScope(user({ role: 'CENTRE_MANAGER', centreId: 'A' }), {
        centreId: 'B',
        teacherId: 'T2',
      }),
    ).toEqual({ ok: true, where: { centreId: 'A' } });
  });

  it.each([[null], [undefined], [''], ['   ']])(
    'fails closed for a manager assignment of %j',
    (centreId) => {
      expect(resolveSessionScope(user({ role: 'CENTRE_MANAGER', centreId }))).toEqual({
        ok: false,
        reason: 'forbidden',
      });
    },
  );

  it('lets a central admin narrow with both filters', () => {
    expect(
      resolveSessionScope(user({ role: 'CENTRAL_ADMIN' }), {
        centreId: 'B',
        teacherId: 'T2',
      }),
    ).toEqual({ ok: true, where: { centreId: 'B', teacherId: 'T2' } });
  });

  it('leaves a central admin unfiltered when no filters are given', () => {
    expect(resolveSessionScope(user({ role: 'CENTRAL_ADMIN' }))).toEqual({ ok: true, where: {} });
  });

  it('lets an academic supervisor narrow with both filters', () => {
    expect(
      resolveSessionScope(user({ role: 'ACADEMIC_SUPERVISOR' }), {
        centreId: 'A',
        teacherId: 'T1',
      }),
    ).toEqual({ ok: true, where: { centreId: 'A', teacherId: 'T1' } });
  });

  it('ignores empty-string filters for a central admin', () => {
    expect(
      resolveSessionScope(user({ role: 'CENTRAL_ADMIN' }), { centreId: '', teacherId: '   ' }),
    ).toEqual({ ok: true, where: {} });
  });

  it('denies an unknown role', () => {
    expect(resolveSessionScope(user({ role: 'CONTRACTOR' }))).toEqual({
      ok: false,
      reason: 'forbidden',
    });
  });
});
