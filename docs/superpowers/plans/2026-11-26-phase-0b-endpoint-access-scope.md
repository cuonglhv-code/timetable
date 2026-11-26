# Phase 0B — Endpoint Access Scope: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Execute one task per fresh implementer subagent, then a fresh spec-then-quality reviewer. Do not use `executing-plans`.

**Goal:** Close the six remaining authorisation gaps without breaking legitimate staff workflows: scope session export and search to the Phase 0A session policy, minimise the teacher directory and search payloads, restrict the audit feed to central admins, scope workload aggregates to visible rows, and reduce conflict preview to a validated availability result.

**Architecture:** Extract the Phase 0A scope policy into a pure module reused by session reads, export and search. Add a pure role-predicate module shared by route handlers and client gating. Minimise responses with explicit Prisma `select`. Keep authoritative write validation untouched.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5 (strict), NextAuth v5 beta (JWT), Prisma 7 (client generated to `src/generated/prisma`), Vitest 4 with jsdom and mocked Prisma, Tailwind CSS, React Query.

**Spec:** `docs/superpowers/specs/2026-11-26-phase-0b-endpoint-access-scope-design.md`

**Approval:** Local design, implementation, testing and local commits approved by the repository owner in the Phase 0B prompt. No push, deploy, remote, service provisioning or live database. Completion is not deployment approval.

## Global Constraints

- `GET /api/sessions` must keep the Phase 0A contract: teacher forced to `teacherId`; manager forced to `centreId`; admin/supervisor keep optional filters; missing/empty assignment and unknown roles return `403` **before any Prisma call**.
- Every new or changed route resolves the caller before building a query and fails closed on a missing/empty assignment or an unrecognised role.
- User-supplied filters narrow authorised results; they never widen a forced scope.
- Explicit `select` for every minimised response. Never rely on the UI to hide a field the API already returned.
- Tests assert the effective Prisma `where`/`select` arguments **and** the response body, including the absence of protected fields. Status codes alone are not evidence.
- Do not modify `report.md`, `prisma/**`, `prisma/migrations/**`, `package.json`, `package-lock.json`, `src/auth.ts`, `src/auth.config.ts`, or `scripts/**`.
- Do not run `npm run build`, `npm install`, `postinstall`, or `node scripts/prepare-prisma.js` in the active checkout. Each can rewrite `prisma/schema.prisma`. The isolated build runs only in a disposable copy.
- Do not fix unrelated lint. Compare against `%TEMP%\phase0b-lint-baseline.txt`.
- Stage only the files a task names. Never `git add -A` or `git add .`.
- Do not refactor scheduling writes. Do not build a replacement notification feed.
- Out of scope: centre-scoped audit access, write-conflict payload minimisation, stale JWT claims, JWT refresh, production migrations, deployment, dependencies.

## Review Focus

1. A teacher calling export or search with `?teacherId=T2&centreId=B` must still receive only their own rows.
2. A manager calling export or search with `?centreId=B` must still receive only their own centre.
3. A teacher must not obtain a staff email through `/api/search` or the default `/api/teachers`.
4. A manager or supervisor must receive `403` from `/api/audit-log`, and the client must not poll or render the feed.
5. Workload totals, session counts and warning flags must be computed only from rows the caller may see; a manager must not receive another centre's hours.
6. Conflict preview must still detect a cross-centre teacher collision while returning no session id, class name, centre, room name, notes or contact details.
7. Missing or empty `teacherId`/`centreId` must fail closed before Prisma, not run a query filtered by `null` or `''`.
8. An unknown role must be denied, not inherit admin scope.

## Preconditions

- [x] Checkout confirmed: `main` at `43fa9bf`, only `report.md` untracked.
- [x] Historical baseline: 6 test files, 68 tests passing at HEAD (`npx vitest run`).
- [x] Pre-change focused lint captured to `%TEMP%\phase0b-lint-baseline.txt`: 12 errors / 6 warnings across the touched files, all pre-existing.
- [ ] Confirm the generated Prisma client exists at `src/generated/prisma`. If missing, run `npx prisma generate` only.

## Task Map

| Task | Deliverable | Evidence level |
|---|---|---|
| 1 | Shared session scope + role predicates; `GET /api/sessions` rewired | Unit tests + Phase 0A regression |
| 2 | Session CSV export scoped | Route tests |
| 3 | Global search scoped and minimised | Route tests |
| 4 | Teacher directory minimised; hook/UI split | Route tests + typecheck |
| 5 | Workload scoped; aggregates and UI type narrowed | Route tests + typecheck |
| 6 | Audit log admin-only; client polling/render gated | Route tests + unit tests + browser |
| 7 | Conflict preview minimised and centre-validated; planner sends centre | Route tests + browser |
| 8 | HTTP, browser, typecheck, lint, isolated build, verification record | Local HTTP + browser + static checks |

---

### Task 1: Shared session scope and role predicates

**Files:**
- Create: `src/lib/auth/session-scope.ts`
- Create: `src/lib/auth/roles.ts`
- Create: `src/__tests__/unit/session-scope.test.ts`
- Create: `src/__tests__/unit/roles.test.ts`
- Modify: `src/app/api/sessions/route.ts` (the scope block at `:20-37` and the import list)

**Interfaces:**
- `resolveSessionScope(user, filters?)` returns `{ ok: true; where: { teacherId?: string; centreId?: string } }` or `{ ok: false; reason: 'forbidden' }`.
- `canSchedule(role)`, `canViewWorkload(role)`, `canViewTeacherContacts(role)`, `canViewAuditLog(role)` return `boolean`.
- Both modules import only types at runtime; neither may import `@/auth`, Prisma or `next/server`.

- [ ] **Step 1: Write the failing unit tests**

Create `src/__tests__/unit/session-scope.test.ts`:

```ts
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
```

Create `src/__tests__/unit/roles.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  canSchedule,
  canViewWorkload,
  canViewTeacherContacts,
  canViewAuditLog,
} from '@/lib/auth/roles';

const ROLES = ['CENTRAL_ADMIN', 'CENTRE_MANAGER', 'ACADEMIC_SUPERVISOR', 'TEACHER', 'CONTRACTOR'];

describe('role predicates', () => {
  it.each([
    ['CENTRAL_ADMIN', true],
    ['CENTRE_MANAGER', true],
    ['ACADEMIC_SUPERVISOR', true],
    ['TEACHER', false],
    ['CONTRACTOR', false],
  ])('canSchedule(%s) is %s', (role, expected) => {
    expect(canSchedule(role)).toBe(expected);
  });

  it.each([
    ['CENTRAL_ADMIN', true],
    ['CENTRE_MANAGER', true],
    ['ACADEMIC_SUPERVISOR', true],
    ['TEACHER', false],
    ['CONTRACTOR', false],
  ])('canViewWorkload(%s) is %s', (role, expected) => {
    expect(canViewWorkload(role)).toBe(expected);
  });

  it.each([
    ['CENTRAL_ADMIN', true],
    ['CENTRE_MANAGER', true],
    ['ACADEMIC_SUPERVISOR', true],
    ['TEACHER', false],
    ['CONTRACTOR', false],
  ])('canViewTeacherContacts(%s) is %s', (role, expected) => {
    expect(canViewTeacherContacts(role)).toBe(expected);
  });

  it.each([
    ['CENTRAL_ADMIN', true],
    ['CENTRE_MANAGER', false],
    ['ACADEMIC_SUPERVISOR', false],
    ['TEACHER', false],
    ['CONTRACTOR', false],
  ])('canViewAuditLog(%s) is %s', (role, expected) => {
    expect(canViewAuditLog(role)).toBe(expected);
  });

  it('covers every known role without throwing', () => {
    for (const role of ROLES) {
      expect(typeof canSchedule(role)).toBe('boolean');
      expect(typeof canViewAuditLog(role)).toBe('boolean');
    }
  });
});
```

- [ ] **Step 2: Run the tests and confirm the expected failure**

Run: `npx vitest run src/__tests__/unit/session-scope.test.ts src/__tests__/unit/roles.test.ts`

Expected: FAIL — cannot resolve `@/lib/auth/session-scope` and `@/lib/auth/roles`.

- [ ] **Step 3: Implement the modules**

`src/lib/auth/session-scope.ts`:

- Type-only import `SessionUser` from `./authorization`.
- `SessionScopeFilters = { centreId?: string | null; teacherId?: string | null }`.
- `SessionScope` union as above.
- Private `present(value)`: return `undefined` unless it is a string whose `trim()` is non-empty; otherwise return the trimmed value.
- `resolveSessionScope` switch exactly as the design §5.1: teacher/manager forced; admin/supervisor copy present filters; default forbidden.

`src/lib/auth/roles.ts`:

- Type-only import `Role` from `./authorization`.
- `MANAGEMENT_ROLES: readonly Role[] = ['CENTRAL_ADMIN', 'CENTRE_MANAGER', 'ACADEMIC_SUPERVISOR']`.
- `isManagementRole(role: string): boolean`.
- `canSchedule`, `canViewWorkload`, `canViewTeacherContacts` each return `isManagementRole(role)`.
- `canViewAuditLog` returns `role === 'CENTRAL_ADMIN'`.

- [ ] **Step 4: Run the unit tests and confirm they pass**

Run: `npx vitest run src/__tests__/unit/session-scope.test.ts src/__tests__/unit/roles.test.ts`

Expected: PASS.

- [ ] **Step 5: Rewire `GET /api/sessions` to the helper**

In `src/app/api/sessions/route.ts`:

- Add `import { resolveSessionScope } from '@/lib/auth/session-scope';`.
- Replace the role `if/else` block at `:22-37` with:

```ts
const scope = resolveSessionScope(user, { centreId, teacherId });
if (!scope.ok) {
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}
Object.assign(where, scope.where);
```

Nothing else changes: `courseId`, `searchQuery`, dates, ordering, includes and response shape stay identical.

- [ ] **Step 6: Confirm the Phase 0A regression suite is still green**

Run: `npx vitest run src/__tests__/integration/sessions-scope.test.ts`

Expected: all 14 Phase 0A cases pass, including the empty-string and unknown-role denials.

- [ ] **Step 7: Commit**

```powershell
git add src/lib/auth/session-scope.ts src/lib/auth/roles.ts src/__tests__/unit/session-scope.test.ts src/__tests__/unit/roles.test.ts src/app/api/sessions/route.ts
git commit -m "refactor(auth): extract the shared session scope policy"
```

---

### Task 2: Scope session CSV export

**Files:**
- Modify: `src/app/api/sessions/export/route.ts`
- Create: `src/__tests__/integration/sessions-export-scope.test.ts`

**Interfaces:**
- Consumes `resolveSessionScope` from Task 1.
- Produces no new export. Behaviour: the CSV contains only rows the caller may see; `courseId` narrows; missing/empty assignment and unknown roles return `403` before Prisma.

- [ ] **Step 1: Write the failing test**

Create `src/__tests__/integration/sessions-export-scope.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/sessions/export/route';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';

vi.mock('@/lib/auth/authorization', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { classSession: { findMany: vi.fn() } } }));

type Row = {
  id: string;
  teacherId: string;
  centreId: string;
  courseId: string;
  className: string;
  date: Date;
  startTime: string;
  endTime: string;
  notes: string | null;
  course: { name: string; category: string };
  teacher: { name: string };
  centre: { name: string };
  room: { name: string };
};

const row = (id: string, teacherId: string, centreId: string, courseId: string): Row => ({
  id,
  teacherId,
  centreId,
  courseId,
  className: `Class ${id}`,
  date: new Date(Date.UTC(2026, 10, 23)),
  startTime: '09:00',
  endTime: '10:00',
  notes: `Notes ${id}`,
  course: { name: `Course ${courseId}`, category: 'General' },
  teacher: { name: `Teacher ${teacherId}` },
  centre: { name: `Centre ${centreId}` },
  room: { name: `Room ${id}` },
});

const ROWS: Row[] = [
  row('A-T1-C1', 'T1', 'A', 'C1'),
  row('A-T2-C2', 'T2', 'A', 'C2'),
  row('B-T1-C2', 'T1', 'B', 'C2'),
  row('B-T2-C1', 'T2', 'B', 'C1'),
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

function emulateDb() {
  vi.mocked(prisma.classSession.findMany).mockImplementation(
    ((args: { where?: Record<string, unknown> }) =>
      Promise.resolve(
        ROWS.filter(
          (r) =>
            (args.where?.teacherId === undefined || r.teacherId === args.where.teacherId) &&
            (args.where?.centreId === undefined || r.centreId === args.where.centreId) &&
            (args.where?.courseId === undefined || r.courseId === args.where.courseId),
        ),
      )) as unknown as typeof prisma.classSession.findMany,
  );
}

const call = (qs = '') => GET(new Request(`http://localhost/api/sessions/export${qs}`));
const lastWhere = () => vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0]?.where;

describe('GET /api/sessions/export scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    emulateDb();
  });

  it('returns 401 for anonymous callers', async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error('Unauthorized'));
    const res = await call();
    expect(res.status).toBe(401);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('scopes a teacher to their own rows and ignores query filters', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: 'T1' }) as never);
    const res = await call('?teacherId=T2&centreId=B');
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(lastWhere()).toMatchObject({ teacherId: 'T1' });
    expect(body).toContain('Class A-T1-C1');
    expect(body).toContain('Class B-T1-C2');
    expect(body).not.toContain('Class B-T2-C1');
    expect(body).not.toContain('Class A-T2-C2');
  });

  it('fails closed when a teacher has no teacherId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: null }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Forbidden' });
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('fails closed when a teacher assignment is an empty string', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: '' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('scopes a manager to their own centre and ignores centreId=B', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const res = await call('?centreId=B');
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(lastWhere()).toMatchObject({ centreId: 'A' });
    expect(body).toContain('Class A-T1-C1');
    expect(body).toContain('Class A-T2-C2');
    expect(body).not.toContain('Class B-T1-C2');
  });

  it('fails closed when a manager has no centreId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: null }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('denies an unknown role', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'CONTRACTOR' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('lets an admin narrow by centre, teacher and course', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    const res = await call('?centreId=B&teacherId=T2&courseId=C1');
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(lastWhere()).toMatchObject({ centreId: 'B', teacherId: 'T2', courseId: 'C1' });
    expect(body).toContain('Class B-T2-C1');
    expect(body).not.toContain('Class A-T1-C1');
  });

  it('lets a supervisor narrow by course', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'ACADEMIC_SUPERVISOR', centreId: null }) as never,
    );
    const res = await call('?courseId=C2');
    const body = await res.text();
    expect(body).toContain('Class A-T2-C2');
    expect(body).toContain('Class B-T1-C2');
    expect(body).not.toContain('Class A-T1-C1');
  });

  it('keeps a date range as an additional filter', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    await call('?startDate=2026-11-01&endDate=2026-11-30');
    const where = lastWhere() as { date?: { gte?: unknown; lte?: unknown } };
    expect(where.date?.gte).toBeInstanceOf(Date);
    expect(where.date?.lte).toBeInstanceOf(Date);
  });

  it('still returns the CSV header', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    const body = await (await call()).text();
    expect(body.split('\n')[0]).toBe(
      'Date,Day,Start,End,Class Name,Course,Category,Teacher,Centre,Room,Notes,Status',
    );
  });
});
```

- [ ] **Step 2: Run the test and confirm the expected failure**

Run: `npx vitest run src/__tests__/integration/sessions-export-scope.test.ts`

Expected: FAIL — teacher/manager cases return rows outside their scope; missing-assignment and unknown-role cases return `200` instead of `403`; `courseId` is ignored.

- [ ] **Step 3: Implement the scope**

In `src/app/api/sessions/export/route.ts`:

- Replace `await requireAuth();` with `const user = await requireAuth();`.
- Add `import { resolveSessionScope } from '@/lib/auth/session-scope';`.
- Read `courseId` from the query string.
- Replace the `where` construction with:

```ts
const scope = resolveSessionScope(user, { centreId, teacherId });
if (!scope.ok) {
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}
const where: Record<string, unknown> = { ...scope.where };
if (courseId) where.courseId = courseId;
if (startDate || endDate) {
  where.date = {};
  if (startDate) (where.date as Record<string, unknown>).gte = parseDate(startDate);
  if (endDate) {
    const end = parseDate(endDate);
    end.setUTCHours(23, 59, 59, 999);
    (where.date as Record<string, unknown>).lte = end;
  }
}
```

- Add a `Forbidden` branch to the catch before the generic `500`.

- [ ] **Step 4: Run the focused test and confirm it passes**

Run: `npx vitest run src/__tests__/integration/sessions-export-scope.test.ts`

Expected: PASS on all cases.

- [ ] **Step 5: Commit**

```powershell
git add src/app/api/sessions/export/route.ts src/__tests__/integration/sessions-export-scope.test.ts
git commit -m "fix(api): scope session CSV export to the caller"
```

---

### Task 3: Scope and minimise global search

**Files:**
- Modify: `src/app/api/search/route.ts`
- Create: `src/__tests__/integration/search-scope.test.ts`

**Interfaces:**
- Consumes `resolveSessionScope` from Task 1.
- Behaviour: session results follow the session scope; teacher results are `{id,name,isActive}` and match display name only; manager centre results are limited to their centre; teachers get no centre results; missing assignment/unknown role return `403`.

- [ ] **Step 1: Write the failing test**

Create `src/__tests__/integration/search-scope.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/search/route';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';

vi.mock('@/lib/auth/authorization', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    classSession: { findMany: vi.fn() },
    teacher: { findMany: vi.fn() },
    course: { findMany: vi.fn() },
    centre: { findMany: vi.fn() },
  },
}));

type SessionRow = {
  id: string;
  className: string;
  date: Date;
  startTime: string;
  teacherId: string;
  centreId: string;
  course: { colorHex: string | null };
  centre: { name: string };
};

const SESSIONS: SessionRow[] = [
  {
    id: 's-a-t1',
    className: 'Alpha T1 A',
    date: new Date(Date.UTC(2026, 10, 23)),
    startTime: '09:00',
    teacherId: 'T1',
    centreId: 'A',
    course: { colorHex: '#111111' },
    centre: { name: 'Centre Alpha' },
  },
  {
    id: 's-a-t2',
    className: 'Alpha T2 A',
    date: new Date(Date.UTC(2026, 10, 24)),
    startTime: '10:00',
    teacherId: 'T2',
    centreId: 'A',
    course: { colorHex: '#222222' },
    centre: { name: 'Centre Alpha' },
  },
  {
    id: 's-b-t1',
    className: 'Alpha T1 B',
    date: new Date(Date.UTC(2026, 10, 25)),
    startTime: '11:00',
    teacherId: 'T1',
    centreId: 'B',
    course: { colorHex: '#333333' },
    centre: { name: 'Centre Alpha B' },
  },
];

const TEACHERS = [{ id: 'T1', name: 'Alpha Teacher', isActive: true, email: 'secret@example.test' }];
const COURSES = [{ id: 'C1', name: 'Alpha Course', category: 'General', colorHex: '#444444' }];
const CENTRES = [
  { id: 'A', name: 'Centre Alpha', address: '1 Secret Road' },
  { id: 'B', name: 'Centre Alpha B', address: '2 Secret Road' },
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

function emulateDb() {
  vi.mocked(prisma.classSession.findMany).mockImplementation(
    ((args: { where?: Record<string, unknown> }) =>
      Promise.resolve(
        SESSIONS.filter(
          (r) =>
            (args.where?.teacherId === undefined || r.teacherId === args.where.teacherId) &&
            (args.where?.centreId === undefined || r.centreId === args.where.centreId),
        ),
      )) as unknown as typeof prisma.classSession.findMany,
  );
  vi.mocked(prisma.teacher.findMany).mockResolvedValue(TEACHERS as never);
  vi.mocked(prisma.course.findMany).mockResolvedValue(COURSES as never);
  vi.mocked(prisma.centre.findMany).mockImplementation(
    ((args: { where?: Record<string, unknown> }) =>
      Promise.resolve(
        CENTRES.filter((c) => args.where?.id === undefined || c.id === args.where.id),
      )) as unknown as typeof prisma.centre.findMany,
  );
}

const call = () => GET(new Request('http://localhost/api/search?q=alpha'));
const sessionWhere = () => vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0]?.where;
const teacherArgs = () => vi.mocked(prisma.teacher.findMany).mock.calls[0]?.[0];
const centreArgs = () => vi.mocked(prisma.centre.findMany).mock.calls[0]?.[0];

describe('GET /api/search scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    emulateDb();
  });

  it('returns 401 for anonymous callers', async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error('Unauthorized'));
    const res = await call();
    expect(res.status).toBe(401);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('scopes a teacher to their own sessions and hides centres', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER', teacherId: 'T1' }) as never);
    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(sessionWhere()).toMatchObject({ teacherId: 'T1' });
    expect(prisma.centre.findMany).not.toHaveBeenCalled();
    const titles = body.map((r: { title: string }) => r.title);
    expect(titles).toContain('Alpha T1 A');
    expect(titles).toContain('Alpha T1 B');
    expect(titles).not.toContain('Alpha T2 A');
    expect(titles).not.toContain('Centre Alpha');
  });

  it('never returns a teacher email from search', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    const body = await (await call()).json();
    expect(JSON.stringify(body)).not.toContain('secret@example.test');
    const teacher = body.find((r: { type: string }) => r.type === 'teacher');
    expect(teacher).toMatchObject({ title: 'Alpha Teacher', subtitle: 'Teacher' });
    expect(teacher).not.toHaveProperty('email');
  });

  it('queries teachers by name only and selects minimal fields', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    await call();
    expect(teacherArgs()).toMatchObject({
      where: { name: { contains: 'alpha', mode: 'insensitive' } },
      select: { id: true, name: true, isActive: true },
    });
    expect(JSON.stringify(teacherArgs()?.where)).not.toContain('email');
  });

  it('scopes a manager to their own centre for sessions and centres', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    const body = await (await call()).json();
    expect(sessionWhere()).toMatchObject({ centreId: 'A' });
    expect(centreArgs()).toMatchObject({ where: { id: 'A', name: expect.anything() } });
    const titles = body.map((r: { title: string }) => r.title);
    expect(titles).toContain('Centre Alpha');
    expect(titles).not.toContain('Centre Alpha B');
  });

  it('fails closed when a manager has no centreId', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: null }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
    expect(prisma.teacher.findMany).not.toHaveBeenCalled();
  });

  it('denies an unknown role', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'CONTRACTOR' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('leaves admin session results unfiltered', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    await call();
    expect(sessionWhere()).not.toHaveProperty('teacherId');
    expect(sessionWhere()).not.toHaveProperty('centreId');
    expect(centreArgs()).toMatchObject({ where: { name: expect.anything() } });
    expect(centreArgs()?.where).not.toHaveProperty('id');
  });
});
```

- [ ] **Step 2: Run the test and confirm the expected failure**

Run: `npx vitest run src/__tests__/integration/search-scope.test.ts`

Expected: FAIL — no scope, teacher email appears, centre results are global, missing assignment returns `200`.

- [ ] **Step 3: Implement the scoped search**

In `src/app/api/search/route.ts`:

- `const user = await requireAuth();`
- Import `resolveSessionScope`.
- After the short-query guard, resolve `const scope = resolveSessionScope(user, {});` and return `403 {"error":"Forbidden"}` when `!scope.ok`.
- Session query: `where: { ...scope.where, OR: [{ className: search }] }`, with explicit `select` `{ id, className, date, startTime, course: { select: { colorHex: true } }, centre: { select: { name: true } } }`.
- Teacher query: `where: { name: search }`, `select: { id: true, name: true, isActive: true }`; response subtitle `'Teacher'`.
- Course query unchanged, but add an explicit `select` for `id`, `name`, `category`, `colorHex`.
- Centre query:
  - `TEACHER`: do not call Prisma; use `Promise.resolve([])`.
  - `CENTRE_MANAGER`: `where: { id: user.centreId, name: search }`.
  - otherwise: `where: { name: search }`.
  - `select: { id: true, name: true, address: true }`.
- Catch: `Unauthorized` → `401`; `Forbidden` → `403`; otherwise `500 {"error":"Search failed"}`.

- [ ] **Step 4: Run the focused test and confirm it passes**

Run: `npx vitest run src/__tests__/integration/search-scope.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/app/api/search/route.ts src/__tests__/integration/search-scope.test.ts
git commit -m "fix(api): scope global search and minimise teacher results"
```

---

### Task 4: Minimise the teacher directory and split the hook

**Files:**
- Modify: `src/app/api/teachers/route.ts`
- Modify: `src/app/api/teachers/[id]/route.ts`
- Modify: `src/hooks/use-teachers.ts`
- Modify: `src/components/timetable/management-panel.tsx` (the `TeachersManager` hook call)
- Modify: `src/types/index.ts` (add `TeacherSummary`)
- Create: `src/__tests__/integration/teachers-directory.test.ts`

**Interfaces:**
- Consumes `canViewTeacherContacts` from Task 1.
- `GET /api/teachers` default → `TeacherSummary[]`; `?view=manage` → `Teacher[]` for management roles.
- `GET /api/teachers/[id]` follows the same split.
- `useTeachers()` → `UseQueryResult<TeacherSummary[]>`; `useTeachers({ withContact: true })` → `UseQueryResult<Teacher[]>`.

- [ ] **Step 1: Write the failing test**

Create `src/__tests__/integration/teachers-directory.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/teachers/route';
import { GET as getTeacher } from '@/app/api/teachers/[id]/route';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth/authorization', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/prisma', () => ({
  prisma: { teacher: { findMany: vi.fn(), findUnique: vi.fn() } },
}));

const FULL = {
  id: 'T1',
  name: 'Teacher One',
  email: 't1@example.test',
  phone: '0900000001',
  isActive: true,
};

const staff = (over: Record<string, unknown>) => ({
  id: 'u1',
  email: 'user@jaxtina.test',
  name: 'Test User',
  role: 'TEACHER',
  centreId: null,
  teacherId: null,
  ...over,
});

const list = (qs = '') => GET(new Request(`http://localhost/api/teachers${qs}`));
const one = (qs = '') =>
  getTeacher(new NextRequest(`http://localhost/api/teachers/T1${qs}`), {
    params: Promise.resolve({ id: 'T1' }),
  });

describe('GET /api/teachers directory fields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.teacher.findMany).mockResolvedValue([FULL] as never);
    vi.mocked(prisma.teacher.findUnique).mockResolvedValue(FULL as never);
  });

  it('returns 401 for anonymous callers', async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error('Unauthorized'));
    const res = await list();
    expect(res.status).toBe(401);
    expect(prisma.teacher.findMany).not.toHaveBeenCalled();
  });

  it('returns only id, name and isActive by default', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER' }) as never);
    const res = await list();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toEqual([{ id: 'T1', name: 'Teacher One', isActive: true }]);
    expect(body[0]).not.toHaveProperty('email');
    expect(body[0]).not.toHaveProperty('phone');
    expect(prisma.teacher.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ select: { id: true, name: true, isActive: true } }),
    );
  });

  it.each([['CENTRAL_ADMIN'], ['CENTRE_MANAGER'], ['ACADEMIC_SUPERVISOR']])(
    'returns contacts on the explicit management view for %s',
    async (role) => {
      vi.mocked(requireAuth).mockResolvedValue(staff({ role, centreId: 'A' }) as never);
      const res = await list('?view=manage');
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body[0]).toMatchObject({
        id: 'T1',
        name: 'Teacher One',
        email: 't1@example.test',
        phone: '0900000001',
      });
      expect(prisma.teacher.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: { id: true, name: true, email: true, phone: true, isActive: true },
        }),
      );
    },
  );

  it('denies a teacher the management view without querying', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER' }) as never);
    const res = await list('?view=manage');
    expect(res.status).toBe(403);
    expect(prisma.teacher.findMany).not.toHaveBeenCalled();
  });

  it('treats an unknown view as the minimal default', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER' }) as never);
    const body = await (await list('?view=everything')).json();
    expect(body[0]).not.toHaveProperty('email');
  });

  it('returns the minimal teacher by id', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER' }) as never);
    const body = await (await one()).json();
    expect(body).toEqual({ id: 'T1', name: 'Teacher One', isActive: true });
    expect(body).not.toHaveProperty('email');
  });

  it('returns contacts by id on the management view for an admin', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'CENTRAL_ADMIN' }) as never);
    const body = await (await one('?view=manage')).json();
    expect(body).toMatchObject({ email: 't1@example.test', phone: '0900000001' });
  });

  it('denies a teacher the by-id management view', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER' }) as never);
    const res = await one('?view=manage');
    expect(res.status).toBe(403);
    expect(prisma.teacher.findUnique).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing teacher', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'CENTRAL_ADMIN' }) as never);
    vi.mocked(prisma.teacher.findUnique).mockResolvedValue(null);
    const res = await one();
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run the test and confirm the expected failure**

Run: `npx vitest run src/__tests__/integration/teachers-directory.test.ts`

Expected: FAIL — default responses include email/phone, `view=manage` is ignored, and teacher management requests return `200`.

- [ ] **Step 3: Implement the split**

`src/types/index.ts` — add:

```ts
export interface TeacherSummary {
  id: string;
  name: string;
  isActive: boolean;
}
```

`src/app/api/teachers/route.ts` — `GET(req: Request)`:

```ts
const user = await requireAuth();
const view = new URL(req.url).searchParams.get('view');

if (view === 'manage') {
  if (!canViewTeacherContacts(user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const teachers = await prisma.teacher.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, email: true, phone: true, isActive: true },
  });
  return NextResponse.json(teachers);
}

const teachers = await prisma.teacher.findMany({
  where: { isActive: true },
  orderBy: { name: 'asc' },
  select: { id: true, name: true, isActive: true },
});
return NextResponse.json(teachers);
```

Add a `Forbidden` catch branch. Leave `POST` untouched.

`src/app/api/teachers/[id]/route.ts` — `GET(request, { params })`:

- Read `view` from `request.url`.
- `view === 'manage'`: require `canViewTeacherContacts(user.role)` else `403`; `findUnique` with `select { id, name, email, phone, isActive }`.
- default: `findUnique` with `select { id, name, isActive }`.
- `404` when absent. Add a `Forbidden` catch branch. Leave `PATCH`/`DELETE` untouched.

`src/hooks/use-teachers.ts`:

- Import `type { Teacher, TeacherSummary }` and `type UseQueryResult`.
- Add overloads and implementation:

```ts
export function useTeachers(options: { withContact: true }): UseQueryResult<Teacher[]>;
export function useTeachers(): UseQueryResult<TeacherSummary[]>;
export function useTeachers(options?: { withContact?: boolean }) {
  const withContact = options?.withContact === true;
  return useQuery<Teacher[] | TeacherSummary[]>({
    queryKey: ['teachers', withContact ? 'manage' : 'minimal'],
    queryFn: async () => {
      const res = await fetch(withContact ? '/api/teachers?view=manage' : '/api/teachers');
      if (!res.ok) throw new Error('Failed to fetch teachers');
      return res.json();
    },
  }) as UseQueryResult<Teacher[]> | UseQueryResult<TeacherSummary[]>;
}
```

`src/components/timetable/management-panel.tsx` — change `useTeachers()` at the `TeachersManager` call to `useTeachers({ withContact: true })`.

- [ ] **Step 4: Run the focused test and the type check**

```powershell
npx vitest run src/__tests__/integration/teachers-directory.test.ts
npx tsc --noEmit
```

Expected: tests pass; `tsc` reports no error from the hook overloads or the consumers.

- [ ] **Step 5: Commit**

```powershell
git add src/app/api/teachers/route.ts "src/app/api/teachers/[id]/route.ts" src/hooks/use-teachers.ts src/components/timetable/management-panel.tsx src/types/index.ts src/__tests__/integration/teachers-directory.test.ts
git commit -m "fix(api): minimise teacher directory fields by view"
```

---

### Task 5: Scope teacher workload and narrow its UI type

**Files:**
- Modify: `src/app/api/teachers/workload/route.ts`
- Modify: `src/components/dashboard/teacher-workload-view.tsx`
- Create: `src/__tests__/integration/workload-scope.test.ts`

**Interfaces:**
- Consumes `canViewWorkload` from Task 1.
- Manager response contains only teachers with a session in the manager's centre this week, and only that centre's sessions. Totals are computed from those sessions. `phone` is never returned.

- [ ] **Step 1: Write the failing test**

Create `src/__tests__/integration/workload-scope.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/teachers/workload/route';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';

vi.mock('@/lib/auth/authorization', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { teacher: { findMany: vi.fn() } } }));

const session = (id: string, centreId: string, startTime: string, endTime: string) => ({
  id,
  className: `Class ${id}`,
  date: new Date(Date.UTC(2026, 10, 23)),
  startTime,
  endTime,
  centreId,
  courseId: 'C1',
  room: { name: `Room ${id}` },
});

const staff = (over: Record<string, unknown>) => ({
  id: 'u1',
  email: 'user@jaxtina.test',
  name: 'Test User',
  role: 'TEACHER',
  centreId: null,
  teacherId: null,
  ...over,
});

const call = () => GET();
const args = () => vi.mocked(prisma.teacher.findMany).mock.calls[0]?.[0];

describe('GET /api/teachers/workload scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('denies a teacher without querying', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'TEACHER' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.teacher.findMany).not.toHaveBeenCalled();
  });

  it('denies an unknown role', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff({ role: 'CONTRACTOR' }) as never);
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.teacher.findMany).not.toHaveBeenCalled();
  });

  it('fails closed for a manager without a centre', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: null }) as never,
    );
    const res = await call();
    expect(res.status).toBe(403);
    expect(prisma.teacher.findMany).not.toHaveBeenCalled();
  });

  it('scopes a manager to their centre and computes totals from those rows only', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    vi.mocked(prisma.teacher.findMany).mockResolvedValue([
      {
        id: 'T1',
        name: 'Teacher One',
        email: 't1@example.test',
        sessions: [session('s-a', 'A', '09:00', '10:00')],
      },
    ] as never);

    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.teachers[0]).toMatchObject({
      id: 'T1',
      weeklyMinutes: 60,
      weeklyHours: 1,
      sessionCount: 1,
    });
    expect(body.teachers[0].sessions).toHaveLength(1);
    expect(body.teachers[0].sessions[0].centreId).toBe('A');

    const query = args() as {
      where?: { sessions?: { some?: { centreId?: string } } };
      select?: { sessions?: { where?: { centreId?: string } }; phone?: unknown };
    };
    expect(query.where?.sessions?.some?.centreId).toBe('A');
    expect(query.select?.sessions?.where?.centreId).toBe('A');
    expect(query.select).not.toHaveProperty('phone');
  });

  it('does not return another centre session to a manager', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRE_MANAGER', centreId: 'A' }) as never,
    );
    vi.mocked(prisma.teacher.findMany).mockResolvedValue([
      {
        id: 'T1',
        name: 'Teacher One',
        email: 't1@example.test',
        sessions: [session('s-a', 'A', '09:00', '10:00')],
      },
    ] as never);
    const body = await (await call()).json();
    const centreIds = body.teachers.flatMap((t: { sessions: { centreId: string }[] }) =>
      t.sessions.map((s) => s.centreId),
    );
    expect(centreIds).toEqual(['A']);
    expect(body.teachers[0].weeklyMinutes).toBe(60);
  });

  it('leaves an admin unscoped and totals all returned sessions', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    vi.mocked(prisma.teacher.findMany).mockResolvedValue([
      {
        id: 'T1',
        name: 'Teacher One',
        email: 't1@example.test',
        sessions: [
          session('s-a', 'A', '09:00', '10:00'),
          session('s-b', 'B', '10:00', '12:00'),
        ],
      },
    ] as never);

    const body = await (await call()).json();
    expect(body.teachers[0]).toMatchObject({ weeklyMinutes: 180, weeklyHours: 3, sessionCount: 2 });
    const query = args() as { where?: { sessions?: unknown } };
    expect(query.where?.sessions).toBeUndefined();
  });

  it('leaves a supervisor unscoped', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'ACADEMIC_SUPERVISOR', centreId: null }) as never,
    );
    vi.mocked(prisma.teacher.findMany).mockResolvedValue([] as never);
    const res = await call();
    expect(res.status).toBe(200);
    const query = args() as { where?: { sessions?: unknown } };
    expect(query.where?.sessions).toBeUndefined();
  });

  it('never returns a phone field', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      staff({ role: 'CENTRAL_ADMIN', centreId: null }) as never,
    );
    vi.mocked(prisma.teacher.findMany).mockResolvedValue([
      { id: 'T1', name: 'Teacher One', email: 't1@example.test', sessions: [] },
    ] as never);
    const body = await (await call()).json();
    expect(body.teachers[0]).not.toHaveProperty('phone');
    const query = args() as { select?: Record<string, unknown> };
    expect(query.select).not.toHaveProperty('phone');
  });
});
```

- [ ] **Step 2: Run the test and confirm the expected failure**

Run: `npx vitest run src/__tests__/integration/workload-scope.test.ts`

Expected: FAIL — teachers and unknown roles receive `200`, manager rows are unscoped, `phone` is returned.

- [ ] **Step 3: Implement the scoped workload**

`src/app/api/teachers/workload/route.ts`:

- `const user = await requireAuth();`
- Import `canViewWorkload`.
- If `!canViewWorkload(user.role)` → `403`.
- `const centreId = user.role === 'CENTRE_MANAGER' ? user.centreId : null;`
- If `user.role === 'CENTRE_MANAGER' && !centreId` → `403`.
- Build `const sessionWhere = { date: { gte: weekStart, lte: weekEnd }, ...(centreId ? { centreId } : {}) };`.
- Query with `select`:

```ts
const teachers = await prisma.teacher.findMany({
  where: {
    isActive: true,
    ...(centreId
      ? { sessions: { some: { centreId, date: { gte: weekStart, lte: weekEnd } } } }
      : {}),
  },
  select: {
    id: true,
    name: true,
    email: true,
    sessions: {
      where: sessionWhere,
      select: {
        id: true,
        className: true,
        date: true,
        startTime: true,
        endTime: true,
        centreId: true,
        courseId: true,
        room: { select: { name: true } },
      },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    },
  },
  orderBy: { name: 'asc' },
});
```

- Keep the existing minutes/hours/count computation. Drop `phone` from the result object.
- Add a `Forbidden` catch branch.

`src/components/dashboard/teacher-workload-view.tsx`:

- Replace the imported `ClassSessionWithRelations` type with a local `WorkloadSession`:

```ts
interface WorkloadSession {
  id: string;
  className: string;
  date: string;
  startTime: string;
  endTime: string;
  centreId: string;
  courseId: string;
  room: { name: string };
}
```

- `TeacherWorkload` becomes `{ id; name; email: string | null; weeklyMinutes; weeklyHours; sessionCount; sessions: WorkloadSession[] }`. Remove `phone`.
- No other rendering change.

- [ ] **Step 4: Run the focused test and the type check**

```powershell
npx vitest run src/__tests__/integration/workload-scope.test.ts
npx tsc --noEmit
```

Expected: tests pass; `tsc` reports no error.

- [ ] **Step 5: Commit**

```powershell
git add src/app/api/teachers/workload/route.ts src/components/dashboard/teacher-workload-view.tsx src/__tests__/integration/workload-scope.test.ts
git commit -m "fix(api): scope teacher workload to the caller's centres"
```

---

### Task 6: Restrict the audit log and gate its consumers

**Files:**
- Modify: `src/app/api/audit-log/route.ts`
- Modify: `src/app/timetable-app.tsx`
- Create: `src/__tests__/integration/audit-log-scope.test.ts`

**Interfaces:**
- Consumes `canViewAuditLog` from Task 1.
- Server: admin only. Client: the bell and the Activity tab render only for admins; no denied poll occurs.

- [ ] **Step 1: Write the failing test**

Create `src/__tests__/integration/audit-log-scope.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/audit-log/route';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';

vi.mock('@/lib/auth/authorization', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/prisma', () => ({
  prisma: { auditLog: { findMany: vi.fn(), count: vi.fn() } },
}));

const staff = (role: string) => ({
  id: 'u1',
  email: 'user@jaxtina.test',
  name: 'Test User',
  role,
  centreId: null,
  teacherId: null,
});

const call = () => GET(new Request('http://localhost/api/audit-log?limit=5&page=0'));

describe('GET /api/audit-log access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([{ id: 'log-1' }] as never);
    vi.mocked(prisma.auditLog.count).mockResolvedValue(1 as never);
  });

  it('returns 401 for anonymous callers', async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error('Unauthorized'));
    const res = await call();
    expect(res.status).toBe(401);
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
  });

  it.each([['TEACHER'], ['CENTRE_MANAGER'], ['ACADEMIC_SUPERVISOR'], ['CONTRACTOR']])(
    'denies %s without querying',
    async (role) => {
      vi.mocked(requireAuth).mockResolvedValue(staff(role) as never);
      const res = await call();
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'Forbidden' });
      expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
      expect(prisma.auditLog.count).not.toHaveBeenCalled();
    },
  );

  it('lets a central admin read the feed with the existing shape', async () => {
    vi.mocked(requireAuth).mockResolvedValue(staff('CENTRAL_ADMIN') as never);
    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ total: 1, page: 0, limit: 5 });
    expect(body.logs).toEqual([{ id: 'log-1' }]);
    expect(prisma.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 5, skip: 0 }),
    );
  });
});
```

- [ ] **Step 2: Run the test and confirm the expected failure**

Run: `npx vitest run src/__tests__/integration/audit-log-scope.test.ts`

Expected: FAIL — every authenticated role receives `200`.

- [ ] **Step 3: Implement the server restriction**

In `src/app/api/audit-log/route.ts`:

- `const user = await requireAuth();`
- Import `canViewAuditLog`.
- If `!canViewAuditLog(user.role)` → `NextResponse.json({ error: 'Forbidden' }, { status: 403 })` before parsing or querying.
- Keep the existing filters, pagination and response shape for admins.
- Add a `Forbidden` catch branch.

- [ ] **Step 4: Gate the client consumers**

In `src/app/timetable-app.tsx`:

- Import `canViewAuditLog` from `@/lib/auth/roles`.
- In `handleNavigate`, add at the top:

```ts
if (user.role === 'TEACHER' && target !== 'week' && target !== 'month') return;
```

- Render the bell only for admins:

```tsx
{canViewAuditLog(user.role) && <NotificationsMenu />}
```

- Render the Activity tab button only for admins: wrap the existing `dashboardTab === 'activity'` button block in `{canViewAuditLog(user.role) && ( ... )}`.
- Render the view only for admins:

```tsx
{dashboardTab === 'activity' && canViewAuditLog(user.role) && <AuditLogView />}
```

Do not change `notifications-menu.tsx` or `audit-log-view.tsx`; not rendering them is the gate.

- [ ] **Step 5: Run the focused test and the type check**

```powershell
npx vitest run src/__tests__/integration/audit-log-scope.test.ts src/__tests__/unit/roles.test.ts
npx tsc --noEmit
```

Expected: tests pass; `tsc` reports no error.

- [ ] **Step 6: Commit**

```powershell
git add src/app/api/audit-log/route.ts src/app/timetable-app.tsx src/__tests__/integration/audit-log-scope.test.ts
git commit -m "fix(api): restrict audit log to central admins"
```

---

### Task 7: Minimise conflict preview and validate its context

**Files:**
- Modify: `src/app/api/sessions/check-conflict/route.ts`
- Modify: `src/components/dashboard/class-planning-view.tsx` (the `PlannerCard` conflict query)
- Modify: `src/types/index.ts` (`ConflictCheck`)
- Modify: `src/__tests__/integration/conflict.test.ts` (replace the `check-conflict GET Endpoint` describe and add `room.findFirst` to the Prisma mock)

**Interfaces:**
- Consumes `canSchedule` from Task 1.
- Response is exactly `{ hasConflict: boolean, conflictType: 'room' | 'teacher' | 'none' }`.
- Manager centre mismatch → `403`; missing context → `400`; room outside centre → `400`.

- [ ] **Step 1: Update the existing test to the new contract**

In `src/__tests__/integration/conflict.test.ts`:

- Add `room: { findFirst: vi.fn() }` to the `@/lib/prisma` mock object.
- Replace the whole `describe('check-conflict GET Endpoint', ...)` block with:

```ts
describe('check-conflict GET Endpoint', () => {
  const managerA = { id: 'u1', role: 'CENTRE_MANAGER', centreId: 'A' };
  const admin = { id: 'u2', role: 'CENTRAL_ADMIN', centreId: null };
  const teacher = { id: 'u3', role: 'TEACHER', teacherId: 'T1' };
  const base = 'centreId=A&date=2026-05-21&startTime=09:00&endTime=10:30';

  const url = (qs: string) => new NextRequest(`http://localhost/api/sessions/check-conflict?${qs}`);
  const lastWhere = () => vi.mocked(prisma.classSession.findMany).mock.calls[0]?.[0]?.where;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.room.findFirst).mockResolvedValue({ id: 'room-1' } as never);
  });

  it('denies a teacher', async () => {
    vi.mocked(requireAuth).mockResolvedValue(teacher as never);
    const res = await checkConflictGET(url(`${base}&roomId=room-1`));
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('returns 400 without centre context', async () => {
    vi.mocked(requireAuth).mockResolvedValue(managerA as never);
    const res = await checkConflictGET(
      url('date=2026-05-21&startTime=09:00&endTime=10:30&roomId=room-1'),
    );
    expect(res.status).toBe(400);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('returns 400 without a room or teacher', async () => {
    vi.mocked(requireAuth).mockResolvedValue(managerA as never);
    const res = await checkConflictGET(url(base));
    expect(res.status).toBe(400);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('denies a manager previewing another centre', async () => {
    vi.mocked(requireAuth).mockResolvedValue(managerA as never);
    const res = await checkConflictGET(
      url('centreId=B&date=2026-05-21&startTime=09:00&endTime=10:30&roomId=room-1'),
    );
    expect(res.status).toBe(403);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('rejects a room that does not belong to the centre', async () => {
    vi.mocked(requireAuth).mockResolvedValue(managerA as never);
    vi.mocked(prisma.room.findFirst).mockResolvedValue(null);
    const res = await checkConflictGET(url(`${base}&roomId=room-1`));
    expect(res.status).toBe(400);
    expect(prisma.classSession.findMany).not.toHaveBeenCalled();
  });

  it('returns only the minimal room conflict result', async () => {
    vi.mocked(requireAuth).mockResolvedValue(managerA as never);
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([
      { id: 'session-1', roomId: 'room-1', teacherId: 'teacher-1' },
    ] as never);

    const res = await checkConflictGET(url(`${base}&roomId=room-1`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ hasConflict: true, conflictType: 'room' });
    expect(prisma.classSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: { id: true, roomId: true, teacherId: true },
        where: expect.objectContaining({
          date: new Date(Date.UTC(2026, 4, 21)),
          startTime: { lt: '10:30' },
          endTime: { gt: '09:00' },
          OR: [{ roomId: 'room-1' }],
        }),
      }),
    );
  });

  it('detects a cross-centre teacher clash without disclosing the other session', async () => {
    vi.mocked(requireAuth).mockResolvedValue(managerA as never);
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([
      { id: 'other-centre-session', roomId: 'room-B', teacherId: 'T2' },
    ] as never);

    const res = await checkConflictGET(url(`${base}&roomId=room-1&teacherId=T2`));
    const body = await res.json();
    expect(body).toEqual({ hasConflict: true, conflictType: 'teacher' });
    expect(JSON.stringify(body)).not.toContain('other-centre-session');
    expect(lastWhere()).not.toHaveProperty('centreId');
    expect(lastWhere()).toMatchObject({ OR: [{ roomId: 'room-1' }, { teacherId: 'T2' }] });
  });

  it('prefers room over teacher when both collide', async () => {
    vi.mocked(requireAuth).mockResolvedValue(managerA as never);
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([
      { id: 'session-1', roomId: 'room-1', teacherId: 'T2' },
    ] as never);
    const body = await (await checkConflictGET(url(`${base}&roomId=room-1&teacherId=T2`))).json();
    expect(body).toEqual({ hasConflict: true, conflictType: 'room' });
  });

  it('returns none when nothing overlaps', async () => {
    vi.mocked(requireAuth).mockResolvedValue(managerA as never);
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([] as never);
    const body = await (await checkConflictGET(url(`${base}&roomId=room-1`))).json();
    expect(body).toEqual({ hasConflict: false, conflictType: 'none' });
  });

  it('lets an admin preview any centre', async () => {
    vi.mocked(requireAuth).mockResolvedValue(admin as never);
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([] as never);
    const res = await checkConflictGET(
      url('centreId=B&date=2026-05-21&startTime=09:00&endTime=10:30&roomId=room-B'),
    );
    expect(res.status).toBe(200);
    expect(prisma.room.findFirst).toHaveBeenCalledWith({
      where: { id: 'room-B', centreId: 'B' },
      select: { id: true },
    });
  });

  it('passes excludeId through', async () => {
    vi.mocked(requireAuth).mockResolvedValue(managerA as never);
    vi.mocked(prisma.classSession.findMany).mockResolvedValue([] as never);
    await checkConflictGET(url(`${base}&roomId=room-1&excludeId=session-1`));
    expect(lastWhere()).toMatchObject({ id: { not: 'session-1' } });
  });
});
```

- [ ] **Step 2: Run the test and confirm the expected failure**

Run: `npx vitest run src/__tests__/integration/conflict.test.ts`

Expected: FAIL — teachers receive `200`, missing centre returns a `200` empty result, full conflict arrays are returned, and the room is not validated.

- [ ] **Step 3: Implement the preview**

Rewrite `src/app/api/sessions/check-conflict/route.ts`:

```ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/authorization';
import { canSchedule } from '@/lib/auth/roles';
import { parseDate } from '@/lib/utils';

export async function GET(req: Request) {
  try {
    const user = await requireAuth();
    if (!canSchedule(user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const centreId = searchParams.get('centreId');
    const teacherId = searchParams.get('teacherId') ?? undefined;
    const roomId = searchParams.get('roomId') ?? undefined;
    const date = searchParams.get('date');
    const startTime = searchParams.get('startTime');
    const endTime = searchParams.get('endTime');
    const excludeId = searchParams.get('excludeId') ?? undefined;

    if (!centreId || !date || !startTime || !endTime || (!roomId && !teacherId)) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    if (user.role === 'CENTRE_MANAGER' && user.centreId !== centreId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (roomId) {
      const room = await prisma.room.findFirst({
        where: { id: roomId, centreId },
        select: { id: true },
      });
      if (!room) {
        return NextResponse.json({ error: 'Invalid room for centre' }, { status: 400 });
      }
    }

    const orConditions: Record<string, string>[] = [];
    if (roomId) orConditions.push({ roomId });
    if (teacherId) orConditions.push({ teacherId });

    const conflicts = await prisma.classSession.findMany({
      where: {
        id: excludeId ? { not: excludeId } : undefined,
        date: parseDate(date),
        startTime: { lt: endTime },
        endTime: { gt: startTime },
        OR: orConditions,
      },
      select: { id: true, roomId: true, teacherId: true },
    });

    const roomConflict = roomId ? conflicts.some((s) => s.roomId === roomId) : false;
    const teacherConflict = teacherId ? conflicts.some((s) => s.teacherId === teacherId) : false;
    const conflictType = roomConflict ? 'room' : teacherConflict ? 'teacher' : 'none';

    return NextResponse.json({ hasConflict: conflictType !== 'none', conflictType });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof Error && error.message === 'Forbidden') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Failed to check conflicts' }, { status: 500 });
  }
}
```

- [ ] **Step 4: Update the planner**

In `src/components/dashboard/class-planning-view.tsx` `PlannerCard`:

- Add `plan.centreId` to the `queryKey`.
- Add `query.append('centreId', plan.centreId);` before the date parameters.

No other change. The submit route remains the authoritative check.

- [ ] **Step 5: Update the unused type**

In `src/types/index.ts`:

```ts
export interface ConflictCheck {
  hasConflict: boolean;
  conflictType: 'room' | 'teacher' | 'none';
}
```

- [ ] **Step 6: Run the focused test and the type check**

```powershell
npx vitest run src/__tests__/integration/conflict.test.ts
npx tsc --noEmit
```

Expected: the two write-conflict tests and all preview cases pass; `tsc` reports no error.

- [ ] **Step 7: Commit**

```powershell
git add src/app/api/sessions/check-conflict/route.ts src/components/dashboard/class-planning-view.tsx src/types/index.ts src/__tests__/integration/conflict.test.ts
git commit -m "fix(api): minimise conflict preview to an availability result"
```

---

### Task 8: Local verification and evidence record

No source changes. If a check requires a source change, stop and report rather than editing here.

**Prerequisites**

- Disposable SQLite database under `%TEMP%\phase0b-verify\dev.db`. Every command must set `DATABASE_URL` explicitly to that file; never rely on `.env` fallback.
- Synthetic data only: two centres (A, B), rooms in each, courses, teachers with distinct email/phone, four sessions across centres in the week 2026-11-23..2026-11-29, audit entries, and users:
  - `CENTRAL_ADMIN`
  - `ACADEMIC_SUPERVISOR`
  - `CENTRE_MANAGER` for A
  - `CENTRE_MANAGER` for B
  - `CENTRE_MANAGER` with no centre
  - `TEACHER` linked to T1
  - `TEACHER` with no teacher link
- `git diff -- prisma/schema.prisma` must be empty before and after.
- Dev server on `http://localhost:3100` started with `npm run dev -- --port 3100` and `DATABASE_URL` set to the disposable file.

- [ ] **Step 1: Mocked and regression tests**

```powershell
npx vitest run
```

Expected: all test files pass, including Phase 0A `sessions-scope.test.ts`.

- [ ] **Step 2: Real HTTP matrix**

Using the seeded cookies for each role, record status, effective rows and protected-field absence for:

1. `GET /api/sessions/export?centreId=B` as manager A → only centre A rows.
2. `GET /api/sessions/export?teacherId=T2` as teacher T1 → only T1 rows.
3. `GET /api/sessions/export` as the manager without a centre → `403`.
4. `GET /api/search?q=...` as teacher T1 → only T1 session titles; no email, no centre results.
5. `GET /api/search?q=...` as manager A → only centre A session/centre results.
6. `GET /api/teachers` as teacher T1 → only `{id,name,isActive}`.
7. `GET /api/teachers?view=manage` as teacher T1 → `403`.
8. `GET /api/teachers?view=manage` as manager A → contacts.
9. `GET /api/teachers/workload` as teacher T1 → `403`.
10. `GET /api/teachers/workload` as manager A → only centre A sessions and hours.
11. `GET /api/audit-log` as manager A / supervisor → `403`; as admin → `200`.
12. `GET /api/sessions/check-conflict?centreId=A&date=...&roomId=<A room>` as manager A → minimal result.
13. Same with a teacher already booked in centre B → `hasConflict:true`, `conflictType:'teacher'`, no other-session details.
14. Same with `centreId=B` as manager A → `403`.
15. `POST /api/sessions` with a cross-centre teacher clash → still `409` (authoritative write check unchanged).

- [ ] **Step 3: Browser smoke**

Using the available Playwright harness and the same seeded users:

1. Phase 0A bookmark `/public/timetable` → login → week view.
2. Manager A: timetable shows only centre A; export downloads only centre A rows.
3. Search for a class/teacher: no email in the teacher result; selecting a teacher still works in the session form.
4. Admin: Activity tab and notification bell work.
5. Manager/supervisor/teacher: no notification-bell polling request to `/api/audit-log` in the network log; Activity tab absent.
6. Class Opening Planner: preview request includes `centreId`; a free slot shows no conflict; a cross-centre teacher clash shows conflict without exposing the other session.
7. Teacher: GlobalSearch cannot navigate to workload/settings.

- [ ] **Step 4: Typecheck, lint and isolated build**

```powershell
npx tsc --noEmit
npx eslint src/lib/auth/session-scope.ts src/lib/auth/roles.ts src/app/api/sessions/export/route.ts src/app/api/search/route.ts src/app/api/audit-log/route.ts src/app/api/teachers/route.ts "src/app/api/teachers/[id]/route.ts" src/app/api/teachers/workload/route.ts src/app/api/sessions/check-conflict/route.ts src/app/api/sessions/route.ts src/app/timetable-app.tsx src/components/dashboard/class-planning-view.tsx src/components/dashboard/teacher-workload-view.tsx src/hooks/use-teachers.ts src/components/timetable/management-panel.tsx
```

Compare the lint output with `%TEMP%\phase0b-lint-baseline.txt`; report existing debt separately and fix any new finding.

Isolated production build:

1. Copy the checkout to `%TEMP%\phase0b-build` excluding `node_modules`, `.next`, `.git`, `report.md` and the disposable database.
2. Copy or link `node_modules` into the copy.
3. In the copy only, set `DATABASE_URL` to a disposable SQLite file and run `npm run build`.
4. Confirm exit 0 and that `prisma/schema.prisma` in the active checkout is unchanged.

- [ ] **Step 5: Record the evidence**

Append a Verification Record table to this plan: check, command, expected, actual, PASS/BLOCKED/NOT RUN. Never mark a row PASS without an observed result. Record `Blocked — <reason>` for anything that could not run.

- [ ] **Step 6: Commit the plan update**

```powershell
git add docs/superpowers/plans/2026-11-26-phase-0b-endpoint-access-scope.md
git commit -m "docs(phase-0b): record verification evidence"
```

---

## Self-Review Notes

- **Spec coverage:** design §4 matrix → Tasks 1-7; §5 helpers → Task 1; §6.1 → Task 2; §6.2 → Task 3; §6.4 → Task 4; §6.5 → Task 5; §6.3 → Task 6; §6.6 → Task 7; §7 → Task 8.
- **Deliberate ruling:** `view=manage` includes `ACADEMIC_SUPERVISOR` because the existing settings UI and `POST /api/teachers` already give them teacher management. This is documented in design §4.1 and needs the owner's confirmation at handover.
- **Deliberate narrowing:** managers and supervisors lose the audit feed and notification bell. This is the approved default; no replacement feed is built.
- **Known gap, stated rather than hidden:** the write-conflict `409` payloads still include the full conflicting session. Task 7 does not touch them.
- **Evidence gap, stated rather than hidden:** UI gating in `timetable-app.tsx` has no component test; browser smoke is its evidence. Server tests prove the boundary independently.
