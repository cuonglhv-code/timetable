# Phase 0A — Retire the anonymous timetable path

**Status:** Design approved in conversation on 2026-11-25. Implementation approved by the repository owner on 2026-11-26 (Phase 0A implementation prompt). Task 1 is committed as `4cae240`; Tasks 2–5 were implemented and verified in the 2026-11-26 session, with the evidence recorded in the plan's Verification Record.

**Scope:** one security slice of the Jaxtina Timetable refactor (strategy B, "targeted core refactor" from the repository audit). This slice closes the anonymous timetable data path and adds server-enforced scope to the timetable read endpoint. It does not touch export, search, the audit log, the teacher directory, Prisma migrations, or the build pipeline.

---

## 1. Intent

The application is an internal staff tool. Nobody outside the organisation needs to read the timetable, and student, parent and public access are explicitly out of scope for this release.

Today the app presents an unauthenticated timetable:

- `GET /api/public/timetable` returns a full week of sessions with `course`, `teacher`, `centre` and `room` relations inlined, so internal `notes`, `lmsUrl`, `examDownloadUrl` and teacher email/phone leave the server to any caller.
- `src/middleware.ts:15` allow-lists `/`, `/public*` and `/api/public*`, so no authentication stands in front of that route.
- The only "gate" is a client-set `viewer_email` cookie (`src/app/public-email-prompt.tsx:33`) checked by suffix at `src/app/page.tsx:28`. It is forgeable and is not consulted by the API at all.

The staff application already has a better timetable: `WeekView` and `MonthView` under `TimetableApp`, fed by `GET /api/sessions`, which already applies teacher and centre scoping in its read path.

**Goal:** one timetable UI, one data source, one place where scope is enforced, and no anonymous path to session data.

## 2. Goals, non-goals, anti-goals

**Goals**

1. No anonymous request can obtain timetable data, by page or by API.
2. An old `viewer_email` cookie grants nothing, because nothing reads it.
3. `/public/timetable` still works as a bookmark: signed-out users reach sign-in with a safe callback that lands them on the staff timetable; signed-in users land there directly.
4. `GET /api/sessions` enforces role scope server-side and refuses to query when the required assignment is missing.
5. Authenticated staff keep the timetable experience they have today, including the session drawer and its existing fields.
6. Acceptance tests prove the data boundary by calling handlers and asserting query scope and response bodies, not by inspecting the UI.

**Non-goals (this slice)**

- Export, global search, audit log and teacher-directory scoping.
- Prisma migrations, schema changes, model additions.
- Changes to `scripts/prepare-prisma.js` or the `build` / `postinstall` scripts.
- Lint cleanup, type-debt cleanup, design-system or timetable redesign.
- Router-based navigation or URL state for views.
- Shortening JWT lifetime, refreshing claims per request, or reworking authentication.
- Deploying, or connecting to any live database.

**Anti-goals (would make this a failure even if it "works")**

- Leaving a second timetable data path that future changes can drift away from.
- Leaving the retired endpoint alive behind a new guard, or alive with Prisma access.
- Treating an email suffix, a browser cookie, or a redirect as authorisation.
- Widening access to `notes`, `examUrl` or `lmsUrl` anywhere, including the staff drawer.
- A "fix" that only hides UI: the API response itself must be safe.

## 3. Constraints

- Read-only facts below were verified at commit `fef13990805cda2fe431d2d1ad15dca2ef4be8c4` (`fef1399`), branch `main`, working tree clean apart from untracked `report.md`.
- `npm run build` and `postinstall` run `scripts/prepare-prisma.js`, which rewrites `prisma/schema.prisma` on disk. This slice must not run either.
- Tests mock Prisma and `requireAuth`; there is no test database. Any assertion about real SQL behaviour must be expressed as an assertion about the arguments passed to `findMany`, or deferred to the browser smoke check.
- Next.js 16: `searchParams` in a server component is a Promise. Confirm against `node_modules/next/dist/docs/` at implementation time before writing the page.
- No new dependencies.

## 4. Approaches considered

| Option | Summary | Verdict |
|---|---|---|
| A — guard in place | Add `requireAuth` + scope to `/api/public/timetable`, remove it from the allow-list, keep the public grid. | Rejected: two timetable UIs and two query paths forever; scope logic duplicated, which is how the hole opened. |
| **B — retire the public path** | Delete the public grid, prompt and cookie branch; `/public/timetable` redirects into the authenticated timetable; staff use `/api/sessions`. | **Chosen.** One UI, one query, one enforcement point that is already correct. |
| C — hybrid port | Move the public grid component inside the authenticated shell and repoint it at `/api/sessions`. | Rejected: touches data and presentation layers together, larger than the slice needs. |

**Accepted loss.** Only two things disappear: the "Public Timetable" branded header, and the 60-second auto-refresh (`public-timetable.tsx:43`; `useSessions` sets no `refetchInterval`). The staff grid already has the Day/Week toggle (`week-view.tsx:275-293`), working-days filter (`:240-249`), the 9–17 / 7–21 hour range (`:68-70`, `:253`) and the mobile day navigator (`:302`). An earlier draft of this design claimed those were lost; that was wrong and is corrected here.

## 5. Access matrix

Page results assume the redirect chain in §6 and the policy module in §9.1. API results distinguish the direct handler invocation from the HTTP result after middleware, because the middleware answers unauthenticated requests with a redirect rather than a JSON status.

| Actor | `/` | `/public/timetable` | `GET /api/public/timetable` — direct handler | `GET /api/public/timetable` — through middleware | `GET /api/sessions` — direct handler | `GET /api/sessions` — through middleware |
|---|---|---|---|---|---|---|
| Signed out | 307 → `/admin/login?callbackUrl=/` | 307 → `/admin/login?callbackUrl=%2F%3Fview%3Dtimetable` | `410 {"error":"Gone"}` | 307 → login, no body | `401 {"error":"Unauthorized"}` | 307 → login, no body |
| `viewer_email` cookie only, no session | identical to signed out | identical | `410` | 307 → login | `401` | 307 → login |
| `TEACHER` with `teacherId` | 200, timetable view, own sessions | 307 → `/?view=timetable` | `410` | `410` | 200, `where.teacherId = own` | 200 |
| `TEACHER` with `teacherId = null` | 200 shell; the timetable data request returns 403 (the resulting UI error state is not specified by this slice) | 307 → `/?view=timetable` | `410` | `410` | `403 {"error":"Forbidden"}`, **no query** | 403 |
| `CENTRE_MANAGER` with `centreId` | 200, dashboard default | 307 → `/?view=timetable` | `410` | `410` | 200, `where.centreId = own` | 200 |
| `CENTRE_MANAGER` with `centreId = null` | 200 shell; the timetable data request returns 403 | 307 → `/?view=timetable` | `410` | `410` | `403`, **no query** | 403 |
| `CENTRAL_ADMIN` | 200, dashboard default | 307 → `/?view=timetable` | `410` | `410` | 200, existing scope | 200 |
| `ACADEMIC_SUPERVISOR` | 200, dashboard default | 307 → `/?view=timetable` | `410` | `410` | 200, existing scope | 200 |

**The security assertion is "no timetable data", not "empty body".** A redirect to an HTML login page returns no session data and is acceptable for this slice. A `410` returns a one-key error object and is acceptable. A `403` before querying is acceptable. What is not acceptable is any response whose body contains session rows, `sessions`, `centres` or the retired payload envelope.

## 6. Redirect chain, exactly

1. `/public/timetable` is matched as an **exact path**, not a `/public*` prefix. Other `/public/*` paths are not part of this feature and receive no special handling.
2. Target is always `/?view=timetable`.
3. Signed out → `307 Location: /admin/login?callbackUrl=<url-encoded target>`. The login form pushes `callbackUrl` after a successful credentials sign-in (`login-form.tsx:32`), so the user lands on `/?view=timetable`.
4. Signed in → `307 Location: /?view=timetable`. `page.tsx` renders `TimetableApp` with `initialView = 'timetable'`, so there is no second hop and no dashboard flash.
5. An already-signed-in user who reaches `/admin/login` is redirected to `/` by `src/app/admin/login/page.tsx:7-10`, so the chain cannot loop.
6. `/` is no longer anonymous. Signed out → `/admin/login?callbackUrl=<pathname + search>`. The query string is preserved so `/?view=timetable` survives the round trip.

`view=timetable` is a public-facing query value only. Internally the view key is already `'timetable'` (`ViewType` at `timetable-app.tsx:26`), and the default sub-tab is `'week'` (`:54`), so the value maps onto the existing week view. No new internal key and no routing change are required.

## 7. Verified repository evidence

Every path and symbol below was read from the current checkout.

| Concern | Evidence |
|---|---|
| Public data leak | `src/app/api/public/timetable/route.ts:34-41` — `findMany` with `include: { course, teacher, centre, room }`, unfiltered by role; `:43` returns all centres; no auth call anywhere in the file |
| Public UI | `src/app/public/timetable/page.tsx` (Suspense wrapper), `public-timetable.tsx` (60s `refetchInterval` at `:43`, brand header at `:90-93`), `public-session-detail.tsx` (renders `session.notes` at `:125-128` and `session.lmsUrl` at `:133-136`) |
| Cookie gate | `src/app/page.tsx:25-32` reads `viewer_email` and checks the `@jaxtina.com` suffix; `src/app/public-email-prompt.tsx:33` sets the cookie client-side |
| `viewer_email` references | Only `page.tsx:26` and `public-email-prompt.tsx:33` in `src/` — removal leaves no dangling reference |
| Middleware | `src/middleware.ts:8` matcher excludes `api/auth`, `admin/login`, `_next/static`, `_next/image`, `favicon.ico` and dot-paths; `:15` is the inline allow-list; `:20-22` legacy `/login` redirect; `:24-30` auth check; `:28` sets `callbackUrl` from the pathname only, dropping the query string |
| Session scope | `src/app/api/sessions/route.ts:22-30`; teacher branch at `:22-23`; manager override at `:27-29` is guarded by `user.centreId`, so a manager with no centre falls through unfiltered |
| Error mapping | `sessions/route.ts:58-63` maps only `Unauthorized` to 401; everything else becomes 500, so `Forbidden` needs an explicit branch |
| Auth helpers | `src/lib/auth/authorization.ts:15-29` (`requireAuth`, `requireRole`), `:31-39` (`canAccessCentre`) |
| App shell | `src/app/timetable-app.tsx:26` `ViewType`; `:28` `TimetableAppProps`; `:46` component signature; `:48-50` initial view (`'timetable'` for teachers, `'dashboard'` otherwise); `:54` default sub-tab; `:408-412` filter bar; `:425-428` week/month render |
| Login | `src/app/admin/login/page.tsx:7-10` redirects signed-in users to `/`; `src/app/admin/login/login-form.tsx:14` defaults `callbackUrl` to `/`; `:32` pushes it verbatim (pre-existing open-redirect risk) |
| Existing tests | `src/__tests__/integration/conflict.test.ts:2` is the only import of `sessions/route`, and it imports `POST`. **`GET /api/sessions` has no tests.** |
| Test harness | `vitest.config.ts` — jsdom, `@/` alias, setup `src/__tests__/setup.ts`; integration tests mock `@/lib/prisma` and `@/lib/auth/authorization` |
| Retained type | `ClassSessionWithRelations` (`src/types/index.ts:57`) is used by `use-sessions.ts:22`, both staff views, the drawer and the dashboard — it must not be removed |

## 8. Scope of changes

**Remove**

| Path | Reason |
|---|---|
| `src/app/public-email-prompt.tsx` | The email prompt and the cookie it sets |
| `src/app/public/timetable/page.tsx` | Superseded by the middleware redirect |
| `src/app/public/timetable/public-timetable.tsx` | The retired grid |
| `src/app/public/timetable/public-session-detail.tsx` | Drawer that rendered public notes and LMS links |

**Modify**

| Path | Change |
|---|---|
| `src/middleware.ts` | Replace the inline allow-list with `resolveAccessPolicy`; add the exact `/public/timetable` rule; build `callbackUrl` from `pathname + search` |
| `src/app/page.tsx` | Remove `cookies` and the suffix branch; redirect when unauthenticated; read `searchParams.view` (awaited) and pass `initialView` |
| `src/app/timetable-app.tsx` | Optional `initialView?: 'timetable'` prop on `TimetableAppProps`, used in the `useState` initializer at `:48`; default behaviour unchanged |
| `src/app/api/sessions/route.ts` | Explicit role branches; `403` before querying when the assignment is missing; `Forbidden` → 403 in the catch |
| `src/app/api/public/timetable/route.ts` | Replace the handler with a `410 Gone` tombstone: no Prisma import, no parameter parsing, no data access |
| `src/app/admin/login/login-form.tsx` | Route `callbackUrl` through `sanitizeCallbackUrl` before `router.push` |

**Add**

| Path | Purpose |
|---|---|
| `src/lib/auth/access-policy.ts` | Pure `resolveAccessPolicy({ pathname, search, authenticated })` and `sanitizeCallbackUrl(candidate)` |
| `src/__tests__/unit/access-policy.test.ts` | Policy and callback-safety tests |
| `src/__tests__/integration/sessions-scope.test.ts` | Role scope, missing assignments, conflicting filters |
| `src/__tests__/integration/public-timetable-retired.test.ts` | Tombstone behaviour |

**Untouched:** `report.md`, `prisma/**`, `package.json`, `scripts/**`, `src/app/api/sessions/export/route.ts`, `src/app/api/search/route.ts`, `src/app/api/audit-log/route.ts`, `src/app/api/teachers/route.ts`, the session drawer, `WeekView`, `MonthView`, `FilterBar`.

## 9. Design detail

### 9.1 Access policy module

`resolveAccessPolicy` takes only `pathname`, `search` and an `authenticated` boolean. It returns `{ action: 'allow' }` or `{ action: 'redirect', location: string }`. It imports nothing from `next/server`, so it is unit-testable without booting Next.

Ordered rules:

1. `pathname === '/login'` → redirect `/admin/login`.
2. `pathname === '/public/timetable'` → target `/?view=timetable`; signed out → `/admin/login?callbackUrl=` + encoded target; signed in → target.
3. Everything else → authenticated allowed; unauthenticated → `/admin/login?callbackUrl=` + encoded `pathname + search`.

No anonymous allow-list entry remains. Sign-in is unaffected because `api/auth` and `admin/login` are excluded by the matcher lookahead at `middleware.ts:8`, not by this list.

### 9.2 Callback safety

`sanitizeCallbackUrl(candidate)` accepts only same-origin, app-relative destinations and falls back to `/`:

- Reject non-strings and empty strings.
- Reject anything not starting with a single `/`.
- Reject `//host` (protocol-relative) and any occurrence of `\`.
- Reject values containing a scheme (`^[a-zA-Z][a-zA-Z0-9+.-]*:`).
- Otherwise return the candidate unchanged, **including its query string**, so `/?view=timetable` survives.
- On rejection, return `/`.

Both the middleware and `login-form.tsx` use this helper, so the rule has one implementation. This also closes the pre-existing open redirect where a crafted `/admin/login?callbackUrl=https://example.com` was pushed verbatim.

### 9.3 Timetable read scope

Replace the branch structure at `sessions/route.ts:22-30` with three explicit cases, evaluated before any query:

- `TEACHER`: if `user.teacherId` is null or empty → `403 Forbidden` and no query. Otherwise `where.teacherId = user.teacherId`, ignoring any `teacherId` query parameter.
- `CENTRE_MANAGER`: if `user.centreId` is null or empty → `403 Forbidden` and no query. Otherwise `where.centreId = user.centreId`, ignoring any `centreId` query parameter.
- `CENTRAL_ADMIN` / `ACADEMIC_SUPERVISOR`: `centreId` and `teacherId` query parameters apply as today.

`courseId`, `searchQuery`, `startDate` and `endDate` keep their current behaviour. Relations and the response shape are unchanged.

### 9.4 Retired endpoint

`src/app/api/public/timetable/route.ts` becomes:

- a `GET` export returning `NextResponse.json({ error: 'Gone' }, { status: 410 })`;
- no import of `@/lib/prisma`;
- no `searchParams` access, no date parsing, no centre lookup.

It is a tombstone, not the old handler behind a guard. Anonymous callers normally never reach it because the middleware intercepts; calling the handler directly still yields `410`. A hard delete was considered and rejected because it makes "even when called directly" untestable at the handler level; the router would return an HTML 404 and the assertion would have to live in a dev-server check.

## 10. Test plan

Two layers, clearly separated. **Route-level tests prove handler and query behaviour. They do not prove the browser flow.** The browser smoke check proves rendering and navigation only; it is not an authorisation proof.

### 10.1 Route-level, vitest, mocked Prisma and auth, no database

**`src/__tests__/integration/sessions-scope.test.ts`** — imports `GET` from `@/app/api/sessions/route`. Fixture: teachers T1 and T2, centres A and B, four sessions (T1/A, T1/B, T2/A, T2/B).

| # | Case | Assertion |
|---|---|---|
| 1 | Anonymous (`requireAuth` rejects `Unauthorized`) | 401; body contains no session rows |
| 2 | `Cookie: viewer_email=staff@jaxtina.com`, no session | 401; body contains no session rows |
| 3 | TEACHER T1 | `findMany` called with `where.teacherId === 'T1'`; body contains no T2 rows |
| 4 | TEACHER T1 + `?teacherId=T2` | `where.teacherId === 'T1'` |
| 5 | TEACHER with `teacherId: null` | 403 **and** `findMany` never called |
| 6 | MANAGER A | `where.centreId === 'A'`; no B rows |
| 7 | MANAGER A + `?centreId=B` | `where.centreId === 'A'` |
| 8 | MANAGER with `centreId: null` | 403 **and** `findMany` never called |
| 9 | CENTRAL_ADMIN | no forced `centreId` or `teacherId`; rows from both centres present |
| 10 | ACADEMIC_SUPERVISOR | same as 9 |
| 11 | Positive browse: MANAGER A over a week range | 200 with only in-scope rows, `startDate`/`endDate` still applied |

**`src/__tests__/integration/public-timetable-retired.test.ts`** — imports `GET` from `@/app/api/public/timetable/route`.

| # | Case | Assertion |
|---|---|---|
| 12 | Plain call | status 410; body has no `sessions` or `centres` key |
| 13 | Call with a staff-session-shaped cookie header | still 410, identical body |
| 14 | Call with `viewer_email` cookie | still 410 |
| 15 | Query params that previously worked (`?centreId=…&date=…`) | still 410; `prisma.classSession.findMany` never called |
| 16 | Source inspection | the route file's text contains no reference to `@/lib/prisma` (read with `node:fs`), and the Prisma mock records zero calls across cases 12-15 |

**`src/__tests__/unit/access-policy.test.ts`** — pure functions, no HTTP.

| # | Case | Expected |
|---|---|---|
| 17 | `/public/timetable`, signed out | redirect `/admin/login?callbackUrl=%2F%3Fview%3Dtimetable` |
| 18 | `/public/timetable`, signed in | redirect `/?view=timetable` |
| 19 | `/public/anything-else`, signed out | no special handling: falls to the auth rule, `callbackUrl` = that path (after sign-in it 404s, which is out of scope) |
| 20 | `/api/public/timetable`, signed out | redirect to login, `callbackUrl` = the path |
| 21 | `/`, signed out | redirect `/admin/login?callbackUrl=/` |
| 22 | `/?view=timetable`, signed out | `callbackUrl` = `/?view=timetable`, encoded |
| 23 | `/api/sessions`, signed in | allow |
| 24 | `/login` | redirect `/admin/login` |
| 25 | `sanitizeCallbackUrl('/?view=timetable')` | unchanged |
| 26 | `sanitizeCallbackUrl('/')` | `/` |
| 27 | `sanitizeCallbackUrl('//evil.example')` | `/` |
| 28 | `sanitizeCallbackUrl('https://evil.example')` | `/` |
| 29 | `sanitizeCallbackUrl('javascript:alert(1)')` | `/` |
| 30 | `sanitizeCallbackUrl('/\\evil.example')` | `/` |
| 31 | `sanitizeCallbackUrl('')`, `null`, `undefined` | `/` |
| 32 | `sanitizeCallbackUrl('?view=timetable')` | `/` (no leading slash) |

### 10.2 Browser smoke check, manual, local

Run with `npm run dev`. This runs `next dev` only; it does **not** invoke `scripts/prepare-prisma.js`, does not rewrite the schema and does not regenerate the client. Do not use `npm run build` for this check.

1. Signed out, open `/public/timetable` → login page; the URL carries `callbackUrl=/?view=timetable`.
2. Sign in as a `CENTRE_MANAGER` → lands on the timetable **week view**, not the dashboard, with no intermediate flash.
3. Open a session in scope → the drawer shows course, teacher, centre, room, notes and any LMS/exam links, unchanged.
4. Confirm the session list contains no session from another centre.
5. Sign in as a `TEACHER` → week view shows only that teacher's sessions.
6. Send `GET /api/public/timetable` in a browser tab → `410`, no JSON session data.
7. Delete cookies, reopen `/` → login, and after sign-in the dashboard/timetable renders normally (no loop).
8. Devtools: the timetable network calls go to `/api/sessions` only; no request to `/api/public/timetable`.

Sign-in itself requires a local database and seeded credentials; it does not require a schema rewrite. If a local database is not available, steps 1, 2, 3, 5 and 7 are recorded as not executed rather than assumed to pass.

### 10.3 Running the suite

```
npx vitest run src/__tests__/unit/access-policy.test.ts
npx vitest run src/__tests__/integration/sessions-scope.test.ts
npx vitest run src/__tests__/integration/public-timetable-retired.test.ts
npx vitest run                 # full suite: 21 existing + new
npx tsc --noEmit               # safe: type check only, no schema rewrite
```

None of these touch a database or run `prepare-prisma.js`. `npx tsc --noEmit` needs `src/generated/prisma` to be present; if it is missing, `npx prisma generate` is safe (it reads the schema and writes only the client) — only `scripts/prepare-prisma.js`, `build` and `postinstall` rewrite the schema file.

## 11. Acceptance criteria

1. `/api/public/timetable` contains no Prisma import and no request parsing; direct invocation returns 410 with no session data.
2. No source file references `viewer_email`, and `src/app/public-email-prompt.tsx` no longer exists.
3. `/public/timetable` redirects to `/?view=timetable` for signed-in users and to login with that callback for signed-out users, with no loop.
4. `GET /api/sessions` returns 403 without querying when a teacher has no `teacherId` or a manager has no `centreId`.
5. Teacher and manager scope holds even when a conflicting query parameter is supplied.
6. Admin and supervisor responses are unchanged in scope and shape.
7. The three new test files pass, the 21 existing tests still pass, and `npx tsc --noEmit` is clean.
8. `prisma/schema.prisma` is byte-identical to its state before the slice, and `report.md` is unmodified.

## 12. Regression risks and deferred work

| # | Risk | Handling |
|---|---|---|
| 1 | Middleware answers unauthenticated API calls with 307, not 401 | Pre-existing. Tests assert absence of data, never status alone. Changing it is a separate behavioural decision. |
| 2 | JWT claims are stale for up to 8h (`auth.config.ts`) | A manager re-assigned to another centre keeps the old scope until re-login. Cannot be caught by mocked tests. Deferred. |
| 3 | Existing accounts with `teacherId = null` or `centreId = null` now receive 403 instead of an unfiltered or empty result | Intended. Requires a one-off account check by the owner at deploy time; not queryable in this session. |
| 4 | External consumers of `/api/public/timetable` | **Open question.** No reference exists in the repository, but an iframe, external dashboard or shared link outside the repo cannot be ruled out from code. Confirm before deploy. |
| 5 | `callbackUrl` open redirect at `login-form.tsx:32` | Pre-existing; closed by `sanitizeCallbackUrl` in this slice. |
| 6 | Loss of 60-second auto-refresh | Accepted. Portable later as `refetchInterval` on `useSessions`; cosmetic, not scheduled. |
| 7 | Deleting `src/app/public/timetable/page.tsx` means the bookmark relies on the middleware matcher | The exact-path rule is covered by test 17-18. If the matcher is later edited, the path would 404 rather than redirect. Accepted for now. |
| 8 | `?view=timetable` stays in the URL after navigating to another tab | Cosmetic; the value is read only on first render. Fixing it needs URL state, which is a routing refactor. Deferred. |
| 9 | Export, search, audit log and teacher directory still lack role/tenancy scope | Explicitly deferred to the next security slice. `/api/sessions/export` in particular still lets a teacher export every centre's data. |
| 10 | Prisma migration drift, `prepare-prisma.js` source rewriting, 110 lint errors | Untouched and unchanged by this slice. |
| 11 | Next 16 async `searchParams` | Verify against `node_modules/next/dist/docs/` before writing `page.tsx`. |
| 12 | Teacher with `teacherId = null` currently matches `teacherId: null` in Prisma | Behaviour happens to be safe because the column is required, but it is implicit. The explicit 403 removes the accident. |

**Deferred work, explicitly not in this slice:** export scoping, search tenancy, audit-log role restriction (including whether teachers get a personal activity feed once audit access is narrowed), teacher-directory scoping, conflict pre-check tenancy, default credentials in scripts and docs, migration baseline, build-pipeline rewrite, lint and type debt, auto-refresh parity.

## 13. Corrections applied to the approved design draft

These were found while verifying the checkout for this spec. Each changes a claim, a line reference or a test, not the agreed approach.

| # | Draft said | Verified fact |
|---|---|---|
| 1 | Option B loses the Day/Week toggle, hour-range control and auto-refresh. | The staff grid already has Day/Week (`week-view.tsx:275-293`), working-days (`:240-249`), 9–17 / 7–21 (`:68-70`, `:253`) and a mobile day navigator (`:302`). Only the public header and 60s auto-refresh are lost. |
| 2 | (Implicit) `GET /api/sessions` scoping is covered by existing tests. | It has none; `conflict.test.ts:2` imports `POST` only. |
| 3 | Removing `/public` and `/api/public` from the allow-list requires care not to break sign-in. | `api/auth` and `admin/login` are excluded by the matcher lookahead (`middleware.ts:8`), so the allow-list never protected them. |
| 4 | `callbackUrl` keeps the current pathname. | It uses the pathname only (`middleware.ts:28`) and drops the query string, so `/?view=timetable` would be lost without the `pathname + search` change. |
| 5 | A new internal view key may be needed for `view=timetable`. | The internal key is already `'timetable'` (`timetable-app.tsx:26`) with `'week'` as the default sub-tab (`:54`), so the query value maps directly. |
| 6 | Callback handling was assumed safe. | `login-form.tsx:32` pushes `callbackUrl` verbatim, a pre-existing open redirect; `sanitizeCallbackUrl` closes it. |
| 7 | The retired endpoint's signed-in behaviour needed no design decision. | Deletion would yield an HTML 404 that cannot be asserted at handler level, which is why the approved 410 tombstone is specified. |
| 8 | `Forbidden` would map to 403 automatically. | `sessions/route.ts:58-63` maps only `Unauthorized`; a `Forbidden` branch is required. |

## 14. Open decisions

1. **External consumers of `/api/public/timetable`.** Does anything outside this repository — an iframe, a printed QR link, an external dashboard — call it? If yes, it needs a replacement before the 410 ships.
2. **Auto-refresh parity.** Whether the staff timetable should get a 60-second `refetchInterval` later, or whether manual refresh is acceptable for staff.
3. **Activity feed for teachers.** Once audit-log access is restricted in the next slice, teachers lose the only feed they currently have. Out of scope here, but a decision is needed before that slice.
