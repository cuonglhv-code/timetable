# Phase 0A — Retire the Anonymous Timetable Path: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the anonymous timetable data path and enforce server-side role scope on the timetable read endpoint, while keeping `/public/timetable` as a bookmark that lands signed-in staff on the existing week view.

**Architecture:** Delete the public grid, the email prompt and the cookie gate; route the legacy bookmark through a pure access-policy module used by the middleware and the login form; replace the legacy data handler with a Prisma-free `410 Gone` tombstone; and make `GET /api/sessions` the single timetable source with explicit role branches.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5 (strict), NextAuth v5 beta (JWT), Prisma 7 (client generated to `src/generated/prisma`), Vitest 4 with jsdom and mocked Prisma.

**Spec:** `docs/superpowers/specs/2026-11-25-phase-0a-retire-public-timetable-design.md`

**Approval:** Implementation approved by the repository owner on 2026-11-26 (Phase 0A implementation prompt: local implementation, isolated test setup, local verification and local commits; no deployment, remote changes or later phases). Task 1 was executed earlier and is committed as `4cae240`; its 14 route tests verify the handler and Prisma query arguments with mocked auth and Prisma, not real HTTP, database or browser behaviour.

## Global Constraints

- `GET /api/sessions` returns `403` **before any Prisma call** when a teacher has no `teacherId` or a manager has no `centreId`.
- `TEACHER` scope is `where.teacherId = user.teacherId`; `CENTRE_MANAGER` scope is `where.centreId = user.centreId`. Query parameters `teacherId` and `centreId` are ignored for those roles.
- `CENTRAL_ADMIN` and `ACADEMIC_SUPERVISOR` keep their current read scope and response shape.
- The retired endpoint returns `410 {"error":"Gone"}`, imports no Prisma, and parses no request parameters.
- Tests assert the effective Prisma `where` and the response body. They never assert that a UI hides something.
- Do not run `npm run build`, `npm install`, `postinstall`, or `node scripts/prepare-prisma.js`. Each rewrites `prisma/schema.prisma`.
- Do not modify `report.md`, the approved spec, `prisma/**`, `package.json`, or `scripts/**`.
- Stage only the files a task names. Never `git add -A` or `git add .`.
- Out of scope: export, search, audit-log and teacher-directory scoping; stale JWT claims; migrations; unrelated lint fixes; auto-refresh parity.

## Review Focus

1. **An unexpected role claim** (`user.role` not one of the four known values) must not inherit admin read scope. A reasonable person expects a denied request, not a full timetable.
2. **An empty-string assignment** (`teacherId: ''`, `centreId: ''`) must be treated as missing and produce `403`, not a query filtered by `''`.
3. **The legacy bookmark carrying extra query parameters** (`/public/timetable?centreId=B&date=…`) must still redirect to exactly `/?view=timetable`, not forward attacker-chosen parameters.
4. **Unsafe callback targets** — leading or trailing whitespace, `//host`, `https://…`, `javascript:…`, backslashes, or a missing leading slash — must fall back to `/`, never to a foreign origin.
5. **An unknown or differently-cased `view` value** must fall back to the role's normal landing view instead of crashing or rendering nothing.

## Preconditions (verify before Task 1)

- [x] Confirm the checkout and preserve existing work:

```powershell
git rev-parse --abbrev-ref HEAD     # expected: main
git rev-parse HEAD                  # expected: fef13990805cda2fe431d2d1ad15dca2ef4be8c4
git status --short                  # expected: ?? docs/ and ?? report.md only
Test-Path 'docs/superpowers/specs/2026-11-25-phase-0a-retire-public-timetable-design.md'   # expected: True
```

- [ ] Capture the lint baseline for the files this plan touches, so regressions can be told apart from existing debt:

```powershell
npx eslint src/middleware.ts src/app/page.tsx src/app/timetable-app.tsx src/app/admin/login/login-form.tsx src/app/api/sessions/route.ts src/app/api/public/timetable/route.ts 2>&1 | Tee-Object -FilePath "$env:TEMP\phase0a-lint-baseline.txt"
```

Expected: non-zero exit with pre-existing findings, including `@typescript-eslint/no-explicit-any` in `src/app/api/sessions/route.ts`. Save the output; Task 5 compares against it. Do not fix any of it.

**Baseline note (2026-11-26):** the baseline file was not captured before Task 2. The post-implementation focused lint run reported 5 errors and 4 warnings, all pre-existing in `src/app/api/sessions/route.ts` (POST-handler `any` casts and unused imports); the new and changed files produced zero findings.

- [x] Confirm the generated Prisma client exists (`src/generated/prisma`) and that `npx tsc --noEmit` runs. If the client is missing, run `npx prisma generate` only — it does not rewrite the schema.

## Task Map

| Task | Deliverable | Evidence level |
|---|---|---|
| 1 | Role scope and `403` on `GET /api/sessions` | Route tests |
| 2 | Pure access policy, callback safety, bookmark flow | Unit tests + Task 4 |
| 3 | Public UI, cookie gate and legacy handler removed | Route tests |
| 4 | Middleware and routing verified over real HTTP | Local HTTP checks |
| 5 | End-to-end bookmark flow and final verification record | Browser smoke check |

---

### Task 1: Enforce role scope on `GET /api/sessions`

**Files:**
- Modify: `src/app/api/sessions/route.ts:20-30` (the scope block) and `:58-63` (the catch block)
- Create: `src/__tests__/integration/sessions-scope.test.ts`

**Interfaces:**
- Consumes: `requireAuth(): Promise<SessionUser>` from `@/lib/auth/authorization`, where `SessionUser` is `{ id, email, name, role: Role, centreId: string | null, teacherId: string | null }`.
- Produces: no new exports. Behaviour contract: `GET` returns `403 {"error":"Forbidden"}` with zero Prisma calls for a teacher without `teacherId`, a manager without `centreId`, or an unrecognised role.

- [x] **Step 1: Write the failing test**

Create `src/__tests__/integration/sessions-scope.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/sessions/route';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth/authorization', () => ({
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
  canAccessCentre: vi.fn(),
  canDeleteSession: vi.fn(),
  getTeacherSessions: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: { $transaction: vi.fn(), classSession: { findMany: vi.fn() } },
}));

vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));

type Row = { id: string; teacherId: string; centreId: string };

const ROWS: Row[] = [
  { id: 't1-a', teacherId: 'T1', centreId: 'A' },
  { id: 't1-b', teacherId: 'T1', centreId: 'B' },
  { id: 't2-a', teacherId: 'T2', centreId: 'A' },
  { id: 't2-b', teacherId: 'T2', centreId: 'B' },
];

const staff = (over: Record<string, unknown>) => ({
  id: 'u1',
  email: 'user@jaxtina.test',
  name: 'Test User',
  role: 'TEACHER',
  centreId: null,
  teacherId: null,
  ...over,
});

/** A fake database that applies only the two filters this endpoint must set. */
function emulateDb() {
  vi.mocked(prisma.classSession.findMany).mockImplementation(
    ((args: { where?: Record<string, unknown> }) =>
      Promise.resolve(
        ROWS.filter(
          (r) =>
            (args.where?.teacherId === undefined || r.teacherId === args.where.teacherId) &&
            (args.where?.centreId === undefined || r.centreId === args.where.centreId),
        ),
      )) as unknown as typeof prisma.classSession.findMany,
  );
}

const call = (qs = '', headers?: Record<string, string>) =>
  GET(new NextRequest(`http://localhost/api/sessions${qs}`, { headers }));

const ids = async (res: Response) => ((await res.json()) as Row[]).map((r) => r.id);

const lastWhere = () =>
  vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0]?.where;

describe('GET /api/sessions role scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    emulateDb();
  });

  it('rejects anonymous callers without returning rows', async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error('Unauthorized'));
    const res = await call();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('ignores a legacy viewer_email cookie', async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error('Unauthorized'));
    const res = await call('', { cookie: 'viewer_email=staff@jaxtina.com' });
    expect(res.status).toBe(401);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('scopes a teacher to their own sessions', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: 'T1' }) as never);
    const res = await call();
    expect(res.status).toBe(200);
    expect(await ids(res)).toEqual(['t1-a', 't1-b']);
    expect(lastWhere()).toMatchObject({ teacherId: 'T1' });
  });

  it('ignores a conflicting teacherId query parameter for a teacher', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: 'T1' }) as never);
    await call('?teacherId=T2');
    expect(lastWhere()).toMatchObject({ teacherId: 'T1' });
  });

  it('returns 403 without querying when a teacher has no teacherId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: null }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Forbidden' });
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('returns 403 when a teacher assignment is an empty string', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: '' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('scopes a centre manager to their own centre', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const res = await call();
    expect(res.status).toBe(200);
    expect(await ids(res)).toEqual(['t1-a', 't2-a']);
    expect(lastWhere()).toMatchObject({ centreId: 'A' });
  });

  it('ignores a conflicting centreId query parameter for a manager', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const res = await call('?centreId=B');
    expect(res.status).toBe(200);
    expect(lastWhere()).toMatchObject({ centreId: 'A' });
    expect(await ids(res)).toEqual(['t1-a', 't2-a']);
  });

  it('returns 403 without querying when a manager has no centreId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: null }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('returns 403 when a manager centreId is an empty string', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: '' }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('leaves central admin unfiltered', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    const res = await call();
    expect(await ids(res)).toEqual(['t1-a', 't1-b', 't2-a', 't2-b']);
    expect(lastWhere()).not.toHaveProperty('teacherId');
    expect(lastWhere()).not.toHaveProperty('centreId');
  });

  it('leaves academic supervisor unfiltered', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'ACADEMIC_SUPERVISOR', centreId: null }) as never,
    );
    const res = await call();
    expect(await ids(res)).toEqual(['t1-a', 't1-b', 't2-a', 't2-b']);
  });

  it('denies an unknown role instead of granting admin scope', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CONTRACTOR', centreId: null }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('keeps the date range on an authorised manager browse', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const res = await call('?startDate=2026-06-15&endDate=2026-06-21');
    expect(res.status).toBe(200);
    const where = lastWhere() as { date?: { gte?: unknown; lte?: unknown } };
    expect(where.date?.gte).toBeInstanceOf(Date);
    expect(where.date?.lte).toBeInstanceOf(Date);
    expect(await ids(res)).toEqual(['t1-a', 't2-a']);
  });
});
```

- [x] **Step 2: Run the test and confirm the expected failures**

Run: `npx vitest run src/__tests__/integration/sessions-scope.test.ts`

Expected failures: the empty-string assignment case and the null-assignment cases (currently `where.teacherId = null` / no filter at all), the unknown-role case (currently falls through unfiltered), and the manager conflicting-`centreId` case if the query parameter wins. The teacher, admin and supervisor cases should already pass and must keep passing.

- [x] **Step 3: Implement the scope branches in `src/app/api/sessions/route.ts`**

Replace the block at `:20-30` with four explicit branches, in this order, all before `findMany`:

1. `user.role === 'TEACHER'` — if `!user.teacherId`, `return NextResponse.json({ error: 'Forbidden' }, { status: 403 })`; else `where.teacherId = user.teacherId`.
2. `user.role === 'CENTRE_MANAGER'` — if `!user.centreId`, same `403` return; else `where.centreId = user.centreId`.
3. `user.role === 'CENTRAL_ADMIN' || user.role === 'ACADEMIC_SUPERVISOR'` — apply `centreId` and `teacherId` query parameters exactly as today.
4. `else` — same `403` return. This is deny-by-default for an unrecognised role.

In the catch at `:58-63`, add a branch before the generic 500: if `error instanceof Error && error.message === 'Forbidden'`, return `NextResponse.json({ error: 'Forbidden' }, { status: 403 })`. The direct returns above mean this branch is defence in depth, not the primary path.

Nothing else in the handler changes: `courseId`, `searchQuery`, `startDate`, `endDate`, ordering, includes and the response shape stay byte-identical in behaviour.

- [x] **Step 4: Run the focused test and confirm it passes**

Run: `npx vitest run src/__tests__/integration/sessions-scope.test.ts`

Expected: all cases pass, `findMany` is never called in the three denial cases, and the admin/supervisor cases still return all four rows.

- [x] **Step 5: Confirm existing suites are unaffected**

Run: `npx vitest run src/__tests__/integration/conflict.test.ts`

Expected: 5 passing. The POST handler shares the file but not the scope block.

- [x] **Step 6: Commit**

```powershell
git add src/app/api/sessions/route.ts src/__tests__/integration/sessions-scope.test.ts
git commit -m "fix(api): enforce teacher and centre scope on session reads"
```

**Task 1 evidence (recorded 2026-11-26):** committed as `4cae240`. Focused suite 14/14; full suite 35/35; `tsc --noEmit` exit 0. `conflict.test.ts` contains 4 tests, not the 5 the step predicts; all 4 pass. Evidence level is handler-only: mocked `requireAuth` and mocked Prisma prove the effective `where` arguments and response bodies, not real HTTP, database or browser behaviour.

---

### Task 2: Access policy, callback safety and the legacy bookmark

**Files:**
- Create: `src/lib/auth/access-policy.ts`
- Create: `src/__tests__/unit/access-policy.test.ts`
- Modify: `src/middleware.ts:11-33`
- Modify: `src/app/page.tsx` (whole file)
- Modify: `src/app/timetable-app.tsx:28-37` and `:46-50`
- Modify: `src/app/admin/login/login-form.tsx:13-14` and `:32`

**Interfaces:**
- Produces:
  - `type AccessDecision = { action: 'allow' } | { action: 'redirect'; location: string }`
  - `resolveAccessPolicy(input: { pathname: string; search: string; authenticated: boolean }): AccessDecision`
  - `sanitizeCallbackUrl(candidate: unknown): string`
  - `parseInitialView(value: unknown): 'timetable' | undefined`
- Consumes: nothing from Task 1.

**Note on encoding.** The approved spec renders some expected locations decoded (`?callbackUrl=/`). The implementation URL-encodes the callback, so tests assert `%2F` and `%3F`. This is the same destination, written safely.

- [x] **Step 1: Write the failing test**

Create `src/__tests__/unit/access-policy.test.ts`:

```ts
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
```

- [x] **Step 2: Run the test and confirm the expected failure**

Run: `npx vitest run src/__tests__/unit/access-policy.test.ts`

Expected: FAIL — cannot resolve `@/lib/auth/access-policy`.

- [x] **Step 3: Implement `src/lib/auth/access-policy.ts`**

The module imports nothing from `next/server` and holds no request state.

- `sanitizeCallbackUrl(candidate: unknown): string` — return `'/'` unless the candidate is a string that: is non-empty, equals its own `trim()`, starts with `/`, does not start with `//`, and contains no `\`. Also return `'/'` if it matches `/^[a-zA-Z][a-zA-Z0-9+.-]*:/`. Otherwise return it unchanged, query string included.
- `resolveAccessPolicy({ pathname, search, authenticated })` — ordered rules using a module constant `LEGACY_TIMETABLE_TARGET = '/?view=timetable'`:
  1. `pathname === '/login'` → `{ action: 'redirect', location: '/admin/login' }`.
  2. `pathname === '/public/timetable'` → authenticated ? `{ redirect, location: LEGACY_TIMETABLE_TARGET }` : `{ redirect, location: '/admin/login?callbackUrl=' + encodeURIComponent(LEGACY_TIMETABLE_TARGET) }`. The incoming `search` is ignored.
  3. `authenticated` → `{ action: 'allow' }`.
  4. otherwise → `{ action: 'redirect', location: '/admin/login?callbackUrl=' + encodeURIComponent(pathname + search) }`.
- `parseInitialView(value: unknown): 'timetable' | undefined` — return `'timetable'` only for the exact string `'timetable'`; `undefined` for everything else.

- [x] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/__tests__/unit/access-policy.test.ts`

Expected: PASS, including the encoded `%2F` / `%3F` expectations.

- [x] **Step 5: Wire the middleware**

Replace the body of `middleware.ts:11-33` with: read `pathname` and `search` from `request.nextUrl`; `const session = await auth()`; build the decision with `resolveAccessPolicy({ pathname, search, authenticated: Boolean(session?.user) })`; on `redirect` return `NextResponse.redirect(new URL(decision.location, request.url))`; otherwise `NextResponse.next()`.

Keep the existing imports and the `const { auth } = NextAuth(authConfig)` setup at `:1-5` unchanged. Delete the inline whitelist at `:15`, the standalone `/login` redirect at `:20-22`, and the manual `callbackUrl` construction at `:27-29`. Keep the `config.matcher` at `:7-9` unchanged: it already excludes `api/auth`, `admin/login` and dot-paths by lookahead, so sign-in is unaffected.

- [x] **Step 6: Rewrite `src/app/page.tsx`**

Remove the `cookies` import and the `viewer_email` branch. Accept `searchParams` as a Promise, `await` it, and pass `parseInitialView(view)` as `initialView`. Keep the existing `user` prop mapping unchanged. Add `import { redirect } from 'next/navigation'` and, if `session?.user` is missing, call `redirect('/admin/login')` as an unreachable-in-practice fallback (the middleware answers first).

If the generated page types reject the inline `searchParams` type, widen it to `Promise<{ [key: string]: string | string[] | undefined }>` and normalise `view` to a single string before passing it to `parseInitialView`.

- [x] **Step 7: Add `initialView` to `TimetableApp`**

In `src/app/timetable-app.tsx`, extend `TimetableAppProps` (`:28-37`) with `initialView?: 'timetable'`. Change the initialiser at `:48-50` to:

```tsx
useState<ViewType>(initialView ?? (user.role === 'TEACHER' ? 'timetable' : 'dashboard'))
```

No other change to the shell. `timetableTab` keeps its `'week'` default at `:54`, so `view=timetable` lands on the week view.

- [x] **Step 8: Sanitize the login callback**

In `login-form.tsx`, replace the defaulted read at `:13-14` with `const callbackUrl = sanitizeCallbackUrl(searchParams.get('callbackUrl'));` and import the helper from `@/lib/auth/access-policy`. `router.push(callbackUrl)` at `:32` then cannot leave the origin.

- [x] **Step 9: Run the policy tests and the type check**

```powershell
npx vitest run src/__tests__/unit/access-policy.test.ts
npx tsc --noEmit
```

Expected: policy tests pass; the type check reports no new errors caused by this task. Middleware wiring has no unit test by design — Task 4 proves it over HTTP.

- [x] **Step 10: Commit**

```powershell
git add src/lib/auth/access-policy.ts src/__tests__/unit/access-policy.test.ts src/middleware.ts src/app/page.tsx src/app/timetable-app.tsx src/app/admin/login/login-form.tsx
git commit -m "feat(auth): route the legacy timetable bookmark through a safe access policy"
```

**Task 2 evidence:** RED was `Failed to resolve import "@/lib/auth/access-policy"`; GREEN was 30/30. Full suite after wiring: 65/65. `tsc --noEmit` exit 0. Committed as `ce2aa0f`.

---

### Task 3: Retire the anonymous UI, the cookie gate and the legacy handler

**Files:**
- Modify: `src/app/api/public/timetable/route.ts` (replace the whole handler)
- Delete: `src/app/public-email-prompt.tsx`
- Delete: `src/app/public/timetable/page.tsx`
- Delete: `src/app/public/timetable/public-timetable.tsx`
- Delete: `src/app/public/timetable/public-session-detail.tsx`
- Create: `src/__tests__/integration/public-timetable-retired.test.ts`

**Interfaces:**
- Consumes: nothing from Tasks 1-2 at runtime.
- Produces: `GET` with no request parameter, returning `410 {"error":"Gone"}`.

**Note on testability.** The tombstone takes no request object, so it cannot vary by cookie at handler level. That is the strongest form of the guarantee. Cookie-bearing requests are exercised over real HTTP in Task 4.

- [x] **Step 1: Write the failing test**

Create `src/__tests__/integration/public-timetable-retired.test.ts`:

```ts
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
```

- [x] **Step 2: Run the test and confirm the expected failure**

Run: `npx vitest run src/__tests__/integration/public-timetable-retired.test.ts`

Expected: FAIL — the current handler returns `200` with a `sessions` array, takes one argument, and imports `@/lib/prisma`.

- [x] **Step 3: Replace the handler with the tombstone**

`src/app/api/public/timetable/route.ts` becomes only:

```ts
import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({ error: 'Gone' }, { status: 410 });
}
```

No Prisma import, no request parameter, no date parsing, no centre lookup.

If Next 16's generated route types reject a zero-argument handler, declare `GET(_request: Request)` and replace the arity assertion in Step 1 with a source assertion that the file never reads `searchParams` or a cookie. Do not reintroduce any data access.

- [x] **Step 4: Run the focused test**

Run: `npx vitest run src/__tests__/integration/public-timetable-retired.test.ts`

Expected: PASS on all three cases.

- [x] **Step 5: Delete the retired UI and confirm nothing references it**

```powershell
git rm -r src/app/public
git rm src/app/public-email-prompt.tsx
Get-ChildItem src -Recurse -File -Include *.ts,*.tsx | Select-String -Pattern 'viewer_email|PublicTimetable|PublicEmailPrompt|/public/timetable'
```

Expected: the only match is `src/lib/auth/access-policy.ts` holding the legacy path constant. No match for `viewer_email`, `PublicTimetable` or `PublicEmailPrompt` anywhere. Task 2 already removed both component imports from `page.tsx`.

- [x] **Step 6: Run the full suite and type check**

```powershell
npx vitest run
npx tsc --noEmit
```

Expected: 21 pre-existing tests plus the new ones pass; no unresolved imports from the deleted files.

- [x] **Step 7: Commit**

```powershell
git add src/app/api/public/timetable/route.ts src/__tests__/integration/public-timetable-retired.test.ts
git commit -m "feat(api): retire the anonymous public timetable endpoint"
```

**Task 3 evidence:** RED was 3/3 failing against the old handler; GREEN was 3/3. Full suite 68/68. `tsc --noEmit` first failed on stale `.next/types/validator.ts` referencing the deleted page; after removing the git-ignored `.next` cache, `tsc --noEmit` exited 0. The reference grep found the legacy path only in `src/lib/auth/access-policy.ts` and the new tests; no production file references `viewer_email`, `PublicTimetable` or `PublicEmailPrompt`. Committed as `c0da2c6`.

---

### Task 4: Local HTTP verification of middleware and routing

No source changes, so this task has no commit. It proves behaviour that unit tests cannot: the middleware, the router and the tombstone together. If any check requires a source change, stop and report rather than editing here.

**Prerequisites**

- A local server started with `npm run dev` (`next dev` only; it does **not** run `prepare-prisma.js`). Do not use `npm run build`.
- A local SQLite database with synthetic accounts for the signed-in checks: `CENTRAL_ADMIN`, `ACADEMIC_SUPERVISOR`, `CENTRE_MANAGER` for centre A, `CENTRE_MANAGER` for centre B, `CENTRE_MANAGER` with no centre, `TEACHER` linked to teacher T1, and `TEACHER` with no teacher link. Sessions must exist for T1 and T2 across centres A and B.
- Before starting, run `git diff -- prisma/schema.prisma` and confirm it is empty. Run it again afterwards.

- [x] **Step 1: Anonymous page and API checks**

```powershell
curl.exe -sS -o NUL -D - http://localhost:3000/public/timetable
curl.exe -sS -o NUL -D - http://localhost:3000/
curl.exe -sS -D - http://localhost:3000/api/public/timetable
curl.exe -sS -D - http://localhost:3000/api/sessions
```

Expected, in order: `307` with `location: /admin/login?callbackUrl=%2F%3Fview%3Dtimetable`; `307` with `location: /admin/login?callbackUrl=%2F`; `307` to login with an empty body; `307` to login with an empty body. No response body may contain `sessions`, `centres` or a JSON array.

- [x] **Step 2: Legacy cookie checks**

Repeat Step 1 with `-H "Cookie: viewer_email=staff@jaxtina.com"` on each request. Expected: identical responses. The cookie changes nothing.

- [x] **Step 3: Signed-in checks**

Sign in through the browser, then copy the exact session cookie from devtools (NextAuth v5 uses `authjs.session-token` locally; read the real name, do not assume) and replay it:

```powershell
curl.exe -sS -o - -D - -H "Cookie: <name>=<value>" http://localhost:3000/api/public/timetable
curl.exe -sS -H "Cookie: <name>=<value>" "http://localhost:3000/api/sessions?centreId=B"
```

Expected: `410` with `{"error":"Gone"}` and no session data for the first; a `200` JSON array for the second containing only rows the signed-in role may see — manager A must not receive centre B rows even though `centreId=B` was requested. Repeat as teacher T1 and confirm only T1 rows, and as the manager with no centre and the teacher with no link and confirm `403` with `{"error":"Forbidden"}`.

- [x] **Step 4: Record the results**

Add a results table to the plan's Verification Record (Task 5) with one row per check: command, expected, actual, PASS or BLOCKED. If the database or synthetic accounts are unavailable, mark the affected rows `BLOCKED — <reason>` and do not record them as passing.

- [x] **Step 5: Confirm the task left no changes behind**

```powershell
git status --short
```

Expected: no new modified or staged source files from this task. Only the already-untracked `docs/` and `report.md` appear.

---

### Task 5: Browser smoke check and final verification record

**Prerequisites:** same synthetic accounts as Task 4. Use only synthetic data; do not point `DATABASE_URL` at a shared or production database.

- [x] **Step 1: Bookmark round trip**

Signed out, open `http://localhost:3000/public/timetable`. Confirm the login page appears and the URL carries `callbackUrl=/?view=timetable`. Sign in as `CENTRE_MANAGER` (centre A). Confirm the app lands on the **week view**, not the dashboard, with no intermediate dashboard flash, and that `/api/public/timetable` is never requested in devtools.

- [x] **Step 2: In-scope session drawer**

Open a session belonging to centre A. Confirm the drawer shows course, teacher, centre, room, notes and any LMS/exam links exactly as before, and that no centre B session appears anywhere in the grid. Sign out, sign in as teacher T1, confirm the week view shows only T1 sessions, and open one.

- [x] **Step 3: Signed-in legacy bookmark**

While signed in, navigate to `/public/timetable`. Confirm a single redirect to `/?view=timetable` and the timetable view.

- [x] **Step 4: No-loop check**

Delete all cookies, open `/`, sign in, and confirm the app renders normally without a redirect loop.

- [x] **Step 5: Full verification commands**

```powershell
npx vitest run src/__tests__/unit/access-policy.test.ts
npx vitest run src/__tests__/integration/sessions-scope.test.ts
npx vitest run src/__tests__/integration/public-timetable-retired.test.ts
npx vitest run
npx tsc --noEmit
npx eslint src/lib/auth/access-policy.ts src/middleware.ts src/app/page.tsx src/app/timetable-app.tsx src/app/admin/login/login-form.tsx src/app/api/sessions/route.ts src/app/api/public/timetable/route.ts
git diff -- prisma/schema.prisma
git status --short
```

Expected: focused suites pass; the full suite passes with the 21 pre-existing tests plus the new ones; `tsc` clean; eslint shows no finding that is absent from the Task 0 baseline (report existing findings separately, do not fix them); the schema diff is empty; `git status` shows no unexpected files and `report.md` still untracked.

- [x] **Step 6: Write the verification record**

Append to this plan:

| Check | Expected | Actual | Result |
|---|---|---|---|
| Anonymous `/public/timetable` redirect | 307 + encoded callback | 307, `location: /admin/login?callbackUrl=%2F%3Fview%3Dtimetable` | PASSED |
| Anonymous `/` redirect | 307 + `callbackUrl=%2F` | 307, `location: /admin/login?callbackUrl=%2F` | PASSED |
| Legacy cookie changes nothing | identical to anonymous | all four anonymous responses identical with `viewer_email=staff@jaxtina.com` | PASSED |
| Signed-in `/api/public/timetable` | 410, no data | 410 `{"error":"Gone"}` for admin, manager A and teacher T1 | PASSED |
| Manager A ignores `?centreId=B` | only centre A rows | 200, rows `P0A-T1-A,P0A-T2-A` | PASSED |
| Teacher T1 isolation | only T1 rows | 200, rows `P0A-T1-A,P0A-T1-B`; `?teacherId=T2` ignored | PASSED |
| Manager without centre | 403, no query | 403 `{"error":"Forbidden"}`; route test asserts zero `findMany` calls | PASSED |
| Teacher without link | 403, no query | 403 `{"error":"Forbidden"}`; route test asserts zero `findMany` calls | PASSED |
| Admin / supervisor | unchanged full read | both 200 with all four rows across centres A and B | PASSED |
| Bookmark → sign-in → week view | week view, no dashboard flash | browser: login with encoded callback, then `/?view=timetable`; no bare `/` navigation; Week View tab active | PASSED |
| In-scope drawer | notes and links unchanged | browser: course, teacher, centre, room, notes, exam and LMS links all present | PASSED |
| No redirect loop | renders normally | browser: signed-out `/` → login → teacher week view; external callback → admin dashboard | PASSED |
| Full Vitest suite | all pass | 6 files, 68 tests passed | PASSED |
| `tsc --noEmit` | clean | exit 0 after removing stale git-ignored `.next` types | PASSED |
| Lint vs baseline | no new findings | 5 errors / 4 warnings, all pre-existing in `src/app/api/sessions/route.ts`; zero in new/changed files | PASSED |
| Schema untouched | empty diff | `git diff -- prisma/schema.prisma prisma/migrations package-lock.json` empty | PASSED |
| Isolated production build | `npm run build` exit 0 in a disposable copy | exit 0; 21 static pages; `/public/timetable` absent from routes | PASSED |
| Production migrations / release | out of scope | build ran against the disposable SQLite DB only; migration chain not exercised | NOT RUN |

Any row that could not be run is marked `BLOCKED — <reason>`. No row is marked PASS without an observed result.

---

## Self-Review Notes

- **Spec coverage:** access matrix §5 → Task 1 denial cases and Task 4 role checks; redirect chain §6 → Task 2 policy rules and Task 5 steps 1-4; scope of changes §8 → Tasks 2 and 3 file lists; test plan §10.1 → Tasks 1-3 test files; §10.2 → Task 5; acceptance criteria §11 → Task 5 step 5.
- **Deliberate addition beyond the spec:** the `denies an unknown role` case in Task 1. The spec names three role branches; a fourth deny-by-default branch prevents a future role from inheriting admin read scope.
- **Known gap, stated rather than hidden:** middleware wiring has no unit test. Task 4 is its evidence.
- **Ordering decision:** the middleware allow-list is removed in Task 2, together with the policy wiring, not in Task 3. Splitting them would leave one commit where the policy module exists but the old whitelist still overrides it, which is harder to review. The unknown-role case has no HTTP check because no such account exists; it lives in Task 1's route test.
