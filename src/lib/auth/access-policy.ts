/**
 * Pure access policy shared by the edge middleware and the login form.
 *
 * This module must stay free of `next/server`, `next/headers`, Prisma and any
 * request state so it can run in the edge runtime and in unit tests.
 */

export type AccessDecision =
  | { action: 'allow' }
  | { action: 'redirect'; location: string };

export interface AccessPolicyInput {
  pathname: string;
  search: string;
  authenticated: boolean;
  method?: string;
}

const LEGACY_TIMETABLE_TARGET = '/?view=timetable';

function isPublicReadPath(pathname: string): boolean {
  return (
    pathname === '/timetable' ||
    pathname === '/api/health' ||
    pathname === '/api/timetable/public' ||
    pathname.startsWith('/api/timetable/public/')
  );
}

/**
 * Accept only same-origin, app-relative destinations. Query strings survive;
 * everything else falls back to the root so a crafted `callbackUrl` cannot
 * leave the origin.
 */
export function sanitizeCallbackUrl(candidate: unknown): string {
  if (typeof candidate !== 'string') return '/';
  if (candidate.length === 0) return '/';
  if (candidate !== candidate.trim()) return '/';
  if (!candidate.startsWith('/')) return '/';
  if (candidate.startsWith('//')) return '/';
  if (candidate.includes('\\')) return '/';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) return '/';
  return candidate;
}

export function resolveAccessPolicy({
  pathname,
  search,
  authenticated,
  method = 'GET',
}: AccessPolicyInput): AccessDecision {
  if (pathname === '/login') {
    return { action: 'redirect', location: '/admin/login' };
  }

  if (pathname === '/public/timetable') {
    if (authenticated) {
      return { action: 'redirect', location: LEGACY_TIMETABLE_TARGET };
    }
    return {
      action: 'redirect',
      location: `/admin/login?callbackUrl=${encodeURIComponent(LEGACY_TIMETABLE_TARGET)}`,
    };
  }

  if (method.toUpperCase() === 'GET' && isPublicReadPath(pathname)) {
    return { action: 'allow' };
  }

  if (authenticated) {
    return { action: 'allow' };
  }

  return {
    action: 'redirect',
    location: `/admin/login?callbackUrl=${encodeURIComponent(pathname + search)}`,
  };
}

/** Map the public `?view=` value onto the existing internal view key. */
export function parseInitialView(value: unknown): 'timetable' | undefined {
  return value === 'timetable' ? 'timetable' : undefined;
}
