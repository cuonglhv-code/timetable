import type { SessionUser } from './authorization';

export type SessionScopeFilters = {
  centreId?: string | null;
  teacherId?: string | null;
};

export type SessionScope =
  | { ok: true; where: { teacherId?: string; centreId?: string } }
  | { ok: false; reason: 'forbidden' };

/** Returns the trimmed value for a non-empty string, otherwise `undefined`. */
function present(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Resolves the session row scope for a user. Teachers and centre managers are
 * forced to their own assignment and cannot widen it with query filters.
 * Central admins and academic supervisors may narrow with filters. Any other
 * role, or a missing required assignment, fails closed.
 */
export function resolveSessionScope(
  user: Pick<SessionUser, 'role' | 'centreId' | 'teacherId'>,
  filters?: SessionScopeFilters,
): SessionScope {
  switch (user.role) {
    case 'TEACHER': {
      const teacherId = present(user.teacherId);
      if (!teacherId) return { ok: false, reason: 'forbidden' };
      return { ok: true, where: { teacherId } };
    }
    case 'CENTRE_MANAGER': {
      const centreId = present(user.centreId);
      if (!centreId) return { ok: false, reason: 'forbidden' };
      return { ok: true, where: { centreId } };
    }
    case 'CENTRAL_ADMIN':
    case 'ACADEMIC_SUPERVISOR': {
      const where: { teacherId?: string; centreId?: string } = {};
      const centreId = present(filters?.centreId);
      const teacherId = present(filters?.teacherId);
      if (centreId) where.centreId = centreId;
      if (teacherId) where.teacherId = teacherId;
      return { ok: true, where };
    }
    default:
      return { ok: false, reason: 'forbidden' };
  }
}
