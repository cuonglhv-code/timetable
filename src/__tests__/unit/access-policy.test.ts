import { describe, it, expect } from 'vitest';
import {
  resolveAccessPolicy,
  sanitizeCallbackUrl,
  parseInitialView,
} from '@/lib/auth/access-policy';

const policy = (pathname: string, search = '', authenticated = false) =>
  resolveAccessPolicy({ pathname, search, authenticated });

describe('resolveAccessPolicy', () => {
  it('sends a signed-out legacy bookmark to login with the timetable callback', () => {
    expect(policy('/public/timetable')).toEqual({
      action: 'redirect',
      location: '/admin/login?callbackUrl=%2F%3Fview%3Dtimetable',
    });
  });

  it('sends a signed-in legacy bookmark straight to the timetable view', () => {
    expect(policy('/public/timetable', '', true)).toEqual({
      action: 'redirect',
      location: '/?view=timetable',
    });
  });

  it('drops extra query parameters carried by the legacy bookmark', () => {
    expect(policy('/public/timetable', '?centreId=B&date=2026-06-15', true)).toEqual({
      action: 'redirect',
      location: '/?view=timetable',
    });
  });

  it('does not treat other /public paths as the legacy bookmark', () => {
    expect(policy('/public/other', '', true)).toEqual({ action: 'allow' });
  });

  it('requires sign-in for the root page and preserves its query string', () => {
    expect(policy('/', '?view=timetable')).toEqual({
      action: 'redirect',
      location: '/admin/login?callbackUrl=%2F%3Fview%3Dtimetable',
    });
  });

  it('allows the root page when signed in', () => {
    expect(policy('/', '', true)).toEqual({ action: 'allow' });
  });

  it('requires sign-in for API routes', () => {
    expect(policy('/api/sessions')).toEqual({
      action: 'redirect',
      location: '/admin/login?callbackUrl=%2Fapi%2Fsessions',
    });
    expect(policy('/api/public/timetable')).toEqual({
      action: 'redirect',
      location: '/admin/login?callbackUrl=%2Fapi%2Fpublic%2Ftimetable',
    });
  });

  it('sends the legacy /login path to the admin login page', () => {
    expect(policy('/login')).toEqual({ action: 'redirect', location: '/admin/login' });
  });

  it('allows guest GET requests to /timetable, /api/health, and /api/timetable/public*', () => {
    expect(resolveAccessPolicy({ pathname: '/timetable', search: '', authenticated: false, method: 'GET' })).toEqual({ action: 'allow' });
    expect(resolveAccessPolicy({ pathname: '/api/health', search: '', authenticated: false, method: 'GET' })).toEqual({ action: 'allow' });
    expect(resolveAccessPolicy({ pathname: '/api/timetable/public', search: '?centreId=c1', authenticated: false, method: 'GET' })).toEqual({ action: 'allow' });
    expect(resolveAccessPolicy({ pathname: '/api/timetable/public/filters', search: '', authenticated: false, method: 'GET' })).toEqual({ action: 'allow' });
  });

  it('does not allow unauthenticated POST requests to /api/health or /api/timetable/public*', () => {
    expect(resolveAccessPolicy({ pathname: '/api/health', search: '', authenticated: false, method: 'POST' })).toEqual({
      action: 'redirect',
      location: '/admin/login?callbackUrl=%2Fapi%2Fhealth',
    });
    expect(resolveAccessPolicy({ pathname: '/api/timetable/public', search: '', authenticated: false, method: 'POST' })).toEqual({
      action: 'redirect',
      location: '/admin/login?callbackUrl=%2Fapi%2Ftimetable%2Fpublic',
    });
  });
});

describe('sanitizeCallbackUrl', () => {
  it('keeps an internal path with a query string', () => {
    expect(sanitizeCallbackUrl('/?view=timetable')).toBe('/?view=timetable');
  });

  it('keeps the root path', () => {
    expect(sanitizeCallbackUrl('/')).toBe('/');
  });

  it.each([
    ['//evil.example'],
    ['https://evil.example'],
    ['javascript:alert(1)'],
    ['/\\evil.example'],
    [' /evil.example'],
    ['/evil.example '],
    ['?view=timetable'],
    ['evil.example'],
    [''],
  ])('falls back to / for %j', (candidate) => {
    expect(sanitizeCallbackUrl(candidate)).toBe('/');
  });

  it.each([[null], [undefined], [42], [{}]])('falls back to / for %j', (candidate) => {
    expect(sanitizeCallbackUrl(candidate)).toBe('/');
  });
});

describe('parseInitialView', () => {
  it('maps the public query value to the internal view key', () => {
    expect(parseInitialView('timetable')).toBe('timetable');
  });

  it.each([['TIMETABLE'], ['dashboard'], ['settings'], [''], [undefined], [null]])(
    'ignores %j',
    (value) => {
      expect(parseInitialView(value)).toBeUndefined();
    },
  );
});
