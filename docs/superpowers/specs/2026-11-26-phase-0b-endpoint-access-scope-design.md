# Phase 0B — Endpoint Access Scope: Design

**Date:** 2026-11-26
**Status:** Approved for local implementation by the repository owner in the Phase 0B prompt.
**Checkout:** `main` at `43fa9bfbccec3e83c261521b46beeae566ebb11d`; only `report.md` untracked.
**Historical checkpoint:** Phase 0A is complete locally. Its test, HTTP, browser and build results are historical evidence, not current verification.

## 1. Purpose

Phase 0A closed the anonymous timetable path and enforced role scope on `GET /api/sessions`. Six adjacent endpoints still authenticate callers without scoping what they return:

1. `GET /api/sessions/export`
2. `GET /api/search`
3. `GET /api/audit-log`
4. `GET /api/teachers`
5. `GET /api/teachers/workload`
6. `GET /api/sessions/check-conflict`

This design records what each endpoint actually returns today, which roles need it, what happens when a required assignment is missing, and the minimum change that closes the gap without breaking legitimate staff workflows. It does not reopen Phase 0A.

## 2. What the code actually does today

| Endpoint | Authentication today | Effective row scope today | Sensitive fields returned | In-repo consumers |
|---|---|---|---|---|
| `GET /api/sessions/export` | `requireAuth()` | **None.** `centreId`/`teacherId` come straight from the query string. `courseId` is ignored. | Full session rows: notes, teacher name, centre, room, class name. | `week-view.tsx` `handleExportCSV`; `filter-bar.tsx` export anchor |
| `GET /api/search` | `requireAuth()` | **None.** | Session class names + centre names; teacher name + **email** as subtitle; course names; centre names + **address** | `global-search.tsx` |
| `GET /api/audit-log` | `requireAuth()` | **None.** `AuditLog` has no `centreId`; scope cannot be derived reliably from `details` or `entityName`. | Global actor names, entity names, free-text details | `notifications-menu.tsx` (polls every 30s for every user); `audit-log-view.tsx` (Activity tab) |
| `GET /api/teachers` | `requireAuth()` | All active teachers | **email, phone**, id, name, active | `use-teachers.ts` → `management-panel.tsx` (contacts), `user-management-panel.tsx` (dropdown), `class-planning-view.tsx` (teacher select), `filter-bar.tsx` (filter), `session-form.tsx` (select) |
| `GET /api/teachers/[id]` | `requireAuth()` | Any teacher by id | **email, phone** | No GET consumer in the repository |
| `GET /api/teachers/workload` | `requireAuth()` | All active teachers, all centres | Contacts + every session's course/centre/room + hours | `teacher-workload-view.tsx` |
| `GET /api/sessions/check-conflict` | `requireAuth()` | Any teacher/room, any centre | Full conflicting sessions: id, class name, notes, teacher (email/phone), centre, room | `class-planning-view.tsx` only. Session create/edit use the authoritative `409` from the write routes, not this preview. |

### 2.1 What happens when an assignment is missing today

- `GET /api/sessions` already returns `403` before querying for a teacher without `teacherId` or a manager without `centreId` (Phase 0A).
- The other five routes have no equivalent check. A manager with no centre sees everything; a teacher with no teacher link sees everything the query allows.

### 2.2 Roles that legitimately schedule

`CENTRAL_ADMIN`, `CENTRE_MANAGER`, `ACADEMIC_SUPERVISOR`. `TEACHER` is read-only for sessions and cannot create, edit or submit a class opening.

### 2.3 Write-conflict disclosure (flagged, not fixed)

The authoritative write paths return the full conflicting session on `409`:

- `src/app/api/sessions/route.ts:150-167` (`conflicts[].session`), `:219-224` (`conflict`), `:272-276` (re-throw).
- `src/app/api/sessions/[id]/route.ts:84-90`, `:158-161`.
- `src/app/api/class-planning/[id]/submit/route.ts:93-100`, `:155-157`.

Those payloads include `notes`, `className`, `centre`, `room`, and the teacher relation with `email`/`phone`. This is a real disclosure path for a manager scheduling across a centre boundary. It is **out of scope** for Phase 0B: the authoritative checks must keep returning enough for the write route to explain a conflict, and refactoring writes is explicitly excluded. The plan records the exact paths and does not claim the broader issue is closed.

## 3. Permission categories

Keep these separate; one permission must not imply another.

| Category | Meaning | Who |
|---|---|---|
| Read timetable rows | See session rows and their scheduling fields | Scoped by `resolveSessionScope` |
| Select scheduling resources | Look up id, display name, active status for teachers, rooms, courses, centres | All authenticated staff for the minimal fields |
| See staff contacts | Teacher email/phone in an explicit management view | `CENTRAL_ADMIN`, `CENTRE_MANAGER`, `ACADEMIC_SUPERVISOR` |
| See administrative activity | Organisation-wide audit feed | `CENTRAL_ADMIN` only |
| Receive a minimal availability result | Boolean/typed conflict result without the underlying session | Scheduling roles, within the validated centre |

## 4. Role-by-endpoint matrix (after Phase 0B)

| Endpoint | `CENTRAL_ADMIN` | `ACADEMIC_SUPERVISOR` | `CENTRE_MANAGER` | `TEACHER` | Missing assignment / unknown role |
|---|---|---|---|---|---|
| `GET /api/sessions/export` | All rows; `centreId`/`teacherId`/`courseId` narrow | All rows; filters narrow | Forced own centre; query filters cannot widen | Forced own teacher; query filters cannot widen | `403`, no query |
| `GET /api/search` | Sessions all; centres all; teachers minimal | Same as admin | Sessions forced own centre; centres only own; teachers minimal | Sessions forced own teacher; **no centre results**; teachers minimal; courses | `403`, no query |
| `GET /api/audit-log` | Allowed | `403` | `403` | `403` | `401` unauthenticated |
| `GET /api/teachers` (default) | `{id,name,isActive}` | `{id,name,isActive}` | `{id,name,isActive}` | `{id,name,isActive}` | n/a |
| `GET /api/teachers?view=manage` | `{id,name,email,phone,isActive}` | `{id,name,email,phone,isActive}` | `{id,name,email,phone,isActive}` | `403` | `403` |
| `GET /api/teachers/[id]` (default) | `{id,name,isActive}` or `404` | Same | Same | Same | `404` |
| `GET /api/teachers/[id]?view=manage` | Contacts or `404` | Contacts or `404` | Contacts or `404` | `403` | `403` |
| `GET /api/teachers/workload` | All active teachers, all centres | All active teachers, all centres | Only teachers with sessions in own centre this week; only own-centre sessions; aggregates from those rows | `403` | Manager without centre `403`; unknown role `403` |
| `GET /api/sessions/check-conflict` | Any centre | Any centre | Only own centre; room must belong to centre | `403` | Missing `centreId`/date/time or no room/teacher `400`; unknown role `403` |

### 4.1 Why `view=manage` includes the academic supervisor

The settings UI already renders the Teachers tab for `CENTRAL_ADMIN`, `CENTRE_MANAGER` and `ACADEMIC_SUPERVISOR`, and `POST /api/teachers` already permits any non-teacher to create teachers. Excluding supervisors from the management view would turn an existing, working teacher-management page into an empty state. The safer boundary is preserved by requiring the explicit `?view=manage` request and by keeping every general lookup minimal. **Ruling:** contacts are available on the explicit management view for all three management roles; general lookups never return them.

### 4.2 Why teachers get no centre results in search

Teachers have no centre-assignment model. Inferring centre membership from historical sessions would invent a permission. Returning no centre results is the fail-closed choice. They still see centre names on their own session rows, which is in-scope session data.

### 4.3 Why teacher search no longer matches email

Matching a teacher by email would let any authenticated caller test whether a private email belongs to a staff member, even if the email is not echoed. General teacher lookup therefore matches display name only and returns `{id,name,isActive}`. Contact lookup belongs to the explicit management view.

## 5. Shared policy modules

### 5.1 `src/lib/auth/session-scope.ts`

Pure, server-safe module. No runtime import of `@/auth` or Prisma (type-only import of `SessionUser`).

```ts
resolveSessionScope(
  user: Pick<SessionUser, 'role' | 'centreId' | 'teacherId'>,
  filters?: { centreId?: string | null; teacherId?: string | null },
): { ok: true; where: { teacherId?: string; centreId?: string } } | { ok: false; reason: 'forbidden' }
```

Rules:

1. `TEACHER`: use `user.teacherId`; missing/empty/whitespace → `forbidden`; ignore `filters`.
2. `CENTRE_MANAGER`: use `user.centreId`; missing/empty/whitespace → `forbidden`; ignore `filters`.
3. `CENTRAL_ADMIN` / `ACADEMIC_SUPERVISOR`: copy non-empty `filters.centreId` and `filters.teacherId`.
4. Any other role: `forbidden`.

This is the Phase 0A policy, extracted without changing behaviour. `GET /api/sessions` is rewired to it and the Phase 0A tests must stay green.

### 5.2 `src/lib/auth/roles.ts`

Pure, client-safe module. No runtime imports (type-only import of `Role`).

```ts
canSchedule(role: string): boolean            // admin, manager, supervisor
canViewWorkload(role: string): boolean        // admin, manager, supervisor
canViewTeacherContacts(role: string): boolean // admin, manager, supervisor
canViewAuditLog(role: string): boolean        // admin only
```

Used by route handlers and by `timetable-app.tsx` for UI gating. The server check is authoritative; the UI check only prevents needless denied requests and hidden-view rendering.

## 6. Endpoint policy details

### 6.1 Export

- Build the `where` from `resolveSessionScope(user, { centreId, teacherId })`.
- `courseId` narrows the result for every role.
- Date range narrows the result; it never widens scope.
- Missing/empty assignment → `403` before Prisma.
- Unknown role → `403`.
- CSV body is built only from the returned rows. No response field changes.

### 6.2 Search

- Resolve session scope with no user filters.
- Session query: `{ ...scope.where, OR: [{ className: search }] }`; explicit `select` for id, class name, date, start time, course colour, centre name.
- Teacher query: match `name` only; `select { id, name, isActive }`; subtitle is `Teacher`, never an email.
- Course query: unchanged for all authenticated staff (courses are global resources).
- Centre query:
  - admin/supervisor: match name, all centres;
  - manager: match name **and** own centre id;
  - teacher: skip the query and return no centre results.
- Missing assignment / unknown role → `403` before any query.

### 6.3 Audit log

- `requireAuth()`, then `canViewAuditLog(user.role)`; otherwise `403` before Prisma.
- Keep the existing filters, pagination and response shape for admins.
- `timetable-app.tsx` renders `NotificationsMenu` only for admins.
- The Activity tab button and `AuditLogView` render only for admins.
- No replacement teacher feed and no new notification system.

### 6.4 Teacher directory

- Default `GET /api/teachers`: `requireAuth()`; `select { id, name, isActive }`; `where { isActive: true }`.
- `?view=manage`: `canViewTeacherContacts(user.role)` else `403`; `select { id, name, email, phone, isActive }`; `where { isActive: true }`.
- Unknown `view` value falls back to the minimal default.
- `GET /api/teachers/[id]`: same split; `404` when absent.
- `useTeachers()` returns `TeacherSummary[]` (minimal). `useTeachers({ withContact: true })` returns `Teacher[]`.
- `management-panel.tsx` requests the management view; every other consumer keeps the minimal default.

### 6.5 Workload

- `requireAuth()`, then `canViewWorkload(user.role)`; otherwise `403` before Prisma.
- Manager without `centreId` → `403`.
- Manager: `where.sessions.some = { centreId: user.centreId, date: { gte, lte } }`; nested session `where` also forces `centreId`. Only teachers with a session in the manager's centre this week appear, and each teacher's sessions are only the manager's centre.
- Admin/supervisor: no centre filter.
- Explicit `select`: teacher `{ id, name, email }`; session `{ id, className, date, startTime, endTime, centreId, courseId, room: { name } }`. `phone` is not returned.
- `weeklyMinutes`, `weeklyHours` and `sessionCount` are computed only from the returned sessions.
- UI type is narrowed to the fields it renders; `globalHours` remains the scoped weekly hours.

### 6.6 Conflict preview

- `requireAuth()`, then `canSchedule(user.role)`; otherwise `403`.
- Require `centreId`, `date`, `startTime`, `endTime`, and at least one of `roomId`/`teacherId`; otherwise `400`.
- Manager's `user.centreId` must equal the requested `centreId`; otherwise `403`.
- If `roomId` is present, `prisma.room.findFirst({ where: { id: roomId, centreId } })` must find it; otherwise `400`.
- Conflict query stays global for the teacher: `OR: [{ roomId }, { teacherId }]` with no centre filter, so a cross-centre teacher clash is still detected.
- Query uses `select { id, roomId, teacherId }`; no relations, no notes, no class name, no contacts.
- Response is exactly `{ hasConflict: boolean, conflictType: 'room' | 'teacher' | 'none' }`. Room wins over teacher.
- `class-planning-view.tsx` adds `centreId` to the query and query key.
- Writes remain authoritative and are not refactored.

## 7. Test strategy

- **Unit:** `resolveSessionScope` matrix; role predicates.
- **Integration (mocked auth + mocked Prisma):** export, search, teachers, workload, audit, conflict preview. Assert effective `where`/`select` arguments **and** response bodies, including absence of protected fields.
- **Regression:** full Vitest suite; Phase 0A `sessions-scope` tests unchanged and green.
- **Real HTTP:** disposable SQLite database, synthetic staff/centres/sessions/audit entries, dev server on an alternate port; authorised and denied requests; CSV contents; cross-centre clash detection without disclosure.
- **Browser:** bookmark/sign-in, manager timetable + export, search + teacher selection, admin audit access, restricted users do not poll the audit feed, conflict preview UI where practical.
- **Static:** `tsc --noEmit`; focused ESLint against the captured pre-change baseline; isolated production build in a disposable copy.

## 8. Out of scope

- Write-conflict payload minimisation (flagged above).
- Centre-scoped audit access.
- A replacement teacher notification feed.
- Stale JWT claims and JWT refresh.
- Production migrations, deployment, dependency or lockfile changes.
- Unrelated lint debt.
- Changes to the timetable domain model or Prisma schema/migrations.

## 9. Rollout carry-forward

- Legacy external consumers of the six endpoints may rely on the old unscoped shapes. They must be identified before rollout.
- Accounts with missing teacher/centre assignments will now receive `403` on more routes; they must be repaired before rollout.
- Stale JWT claims can keep an old role/assignment alive until token expiry; this slice does not change JWT refresh behaviour.
- Production migrations are not exercised by a scratch `db push`; they remain unverified.

## 10. Next slice (recommended, not started)

Reproducible Prisma migrations and removal of build-time schema rewriting:

1. Replace `scripts/prepare-prisma.js` datasource rewriting with provider-agnostic schema handling or separate checked-in schemas.
2. Commit a reproducible migration chain and verify it against a disposable PostgreSQL database.
3. Make `npm run build` side-effect free on `prisma/schema.prisma`.
