# Jaxtina Timetable (`my-timetable`)

## 1. Overview / Giới thiệu

**Jaxtina Timetable** is the internal class scheduling and academic operations timetable system for **Jaxtina English Center**, paired with a guest-accessible, read-only public timetable at `/timetable` modelled on [`opentimetable.le.ac.uk`](https://opentimetable.le.ac.uk).

- **Internal Staff Portal (`/`)**: Authenticated scheduling, conflict prevention, class opening plans, workload analytics, and resource management.
- **Public Timetable (`/timetable`)**: Read-only schedule lookup for students and guests with strict field-level data projection.

---

## 2. Features / Tính năng chính

### Internal Staff Timetable & Operations (Hệ thống nội bộ)
- **Timetable Views**: Interactive **Week** grid (`08:00`–`21:00` with `@dnd-kit` drag-and-drop rescheduling) and **Month** calendar view, with **Draft** / **Published** badges on sessions.
- **Session CRUD & Recurring Series**: Create, edit, and delete single or recurring weekly sessions (`seriesId`), session numbering, test types (`MINI_TEST`, `MID_TEST`, `FINAL_TEST`), exam download URLs, LMS links, and a **Published** toggle (`isPublished`, default `true`) to keep draft schedules hidden from the public view.
- **Conflict Detection**: Real-time conflict pre-check and `Serializable` transaction enforcement preventing double-booking of rooms (within a centre) and teachers (across all centres).
- **Class Opening Plans**: `ClassOpeningPlan` workflow (`PLANNING` → `SUBMITTED`) tracking `minStudents` vs. `currentStudents` before launching classes.
- **Dashboards & Settings**: Overview KPIs, Teacher Workload, Analytics (`recharts`), Audit Log (`CENTRAL_ADMIN`), and CRUD management for Centres, Rooms, Courses (including CSV bulk import), Teachers, and Users.
- **Role-Based Access Control (`UserRole`)**:
  - `CENTRAL_ADMIN`: Full global access across all centres, user management, and audit logs.
  - `CENTRE_MANAGER`: Scoped to their assigned `centreId`.
  - `ACADEMIC_SUPERVISOR`: Global scheduling, workload, and curriculum oversight.
  - `TEACHER`: Read-only access to the Timetable view, automatically filtered server-side to their own `teacherId` sessions.

### Public Timetable `/timetable` (Thời khóa biểu công khai)
- **Three Read-Only Views**: **Week** (Mon–Sun grid coloured by `Course.colorHex`), **List** (chronological agenda with sort toggle), and **Lanes** (compare Room or Teacher availability side-by-side).
- **Multi-Axis Filtering**: Filter by **Programme** (`Course.category`), **Module / Course**, **Centre / Zone**, **Room / Location** (narrowed by Centre), **Class** (`className`), **Teacher** (display name only), and week/day picker.
- **Legend & Details**: Interactive legend filtering by Course or assessment type, plus a read-only Activity Detail modal.
- **CSV Export**: Export the currently filtered view to UTF-8 CSV (with BOM for Excel) via `/api/timetable/public/export`.
- **Draft Isolation**: Only `isPublished: true` sessions in active rooms with active teachers are visible.

---

## 3. Tech Stack / Công nghệ sử dụng

- **Framework**: Next.js `16.2.6` (App Router, Turbopack), React `19.2.4`, TypeScript `^5`
- **Styling & UI**: Tailwind CSS `^4`, `lucide-react` `^1.16.0`, `recharts` `^3.8.1`, `@dnd-kit/core` `^6.3.1`, `@dnd-kit/sortable` `^10.0.0`
- **Data & Forms**: `@tanstack/react-query` `^5.100.10`, `react-hook-form` `^7.76.0`, `zod` `^4.4.3`, `date-fns` `^4.1.0`
- **Database & ORM**: Prisma `^7.8.0` (`src/generated/prisma`), SQLite (`better-sqlite3` `^12.10.0` + `@prisma/adapter-better-sqlite3`) locally, PostgreSQL (`pg` `^8.20.0` + `@prisma/adapter-pg`) in production
- **Authentication**: NextAuth `^5.0.0-beta.31` (`@auth/prisma-adapter` `^2.11.2`, `bcryptjs` `^3.0.3`, JWT strategy)
- **Testing & Linting**: Vitest `^4.1.7` (`jsdom`, `@testing-library/react`), ESLint `^9` (`eslint-config-next` `16.2.6`)

---

## 4. Local Setup / Cài đặt & Chạy local

1. **Copy environment template**:
   ```bash
   cp .env.example .env
   ```
   Set `AUTH_SECRET` (e.g. via `npx auth secret`).

2. **Install dependencies** (automatically runs `postinstall` → `scripts/prepare-prisma.js` + `prisma generate`):
   ```bash
   npm install
   ```

3. **Initialize the local SQLite database (`dev.db`)**:
   ```bash
   npx prisma db push
   ```
   *(Or `npx prisma migrate deploy` on a fresh database.)*

4. **Seed initial data** (set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env` first — the seed scripts fail fast if credentials are missing; `create-teachers.js` also requires `SEED_TEACHER_PASSWORD`):
   ```bash
   node scripts/seed-admin.js
   # Optional sample data:
   node scripts/create-centres.js
   node scripts/create-courses.js
   node scripts/create-rooms.js
   node scripts/create-teachers.js
   ```

5. **Start the development server**:
   ```bash
   npm run dev
   ```
   - **Staff Login**: [http://localhost:3000/admin/login](http://localhost:3000/admin/login)
   - **Public Timetable (Guest)**: [http://localhost:3000/timetable](http://localhost:3000/timetable)

---

## 5. Environment Variables / Biến môi trường

| Variable | Local (`.env.example`) | Production (`.env.production.example`) | Purpose |
|---|---|---|---|
| `DATABASE_URL` | `"file:./dev.db"` | Supabase Transaction pooler URI (port `6543`) | Database connection string |
| `AUTH_SECRET` | Random secret (`npx auth secret`) | Random secret | NextAuth JWT/session encryption |
| `AUTH_URL` | `"http://localhost:3000"` | `"https://your-app.vercel.app"` | Canonical application URL |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | *(optional)* | Google OAuth credentials | Optional Google SSO config |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Set in `.env` when seeding | Set temporarily when seeding | Required by `seed-admin.js` (and `clear-all-data.js` / `seed-demo-data.js` / `seed-projects.js` if no admin exists); optional `SEED_ADMIN_NAME` & `SEED_ADMIN_2_*` |
| `SEED_TEACHER_PASSWORD` | Set in `.env` when seeding teachers | — | Required by `create-teachers.js` |

### How `scripts/prepare-prisma.js` Works
`prisma/schema.prisma` is checked into Git with `provider = "sqlite"`. On `postinstall` and `npm run build`, `scripts/prepare-prisma.js` inspects `DATABASE_URL` (from `process.env` or `.env`) and dynamically sets the `datasource db` provider to `postgresql` (when `DATABASE_URL` starts with `postgresql://` or `postgres://`) or `sqlite` before running `prisma generate`.

---

## 6. Production Deployment / Triển khai Production (Vercel + Supabase)

- **Repository**: `https://github.com/cuonglhv-code/timetable.git` (branch: `main`)

1. Provision a **Supabase** PostgreSQL database and copy the **Transaction** mode connection string (port `6543`).
2. Configure `DATABASE_URL`, `AUTH_SECRET`, and `AUTH_URL` in Vercel Project Settings (see [`DEPLOYMENT.md`](DEPLOYMENT.md) for full details).
3. Apply migrations to production:
   ```bash
   npx prisma migrate deploy
   ```

> **Migration Drift Warning**: Local `dev.db` may have pre-existing schema drift from earlier `db push` usage. **Never** run `npx prisma migrate dev` with a database reset against a live or production database — always use `npx prisma migrate deploy` in production.

---

## 7. Public Timetable Safety / Bảo mật Thời khóa biểu công khai

The public surface (`/timetable`, `/api/timetable/public`, `/api/timetable/public/filters`, `/api/timetable/public/export`) uses explicit Prisma `select` whitelists (`src/lib/public-timetable/queries.ts`) and strict DTO mapping (`src/types/public-timetable.ts`):

- **Published Fields**:
  - `ClassSession`: `id`, `className`, `date`, `startTime`, `endTime`, `seriesId`, `sessionNumber`, `testType` (filtered to `isPublished: true`)
  - `Course`: `id`, `name`, `category`, `colorHex`, `totalSessions`
  - `Teacher`: `id`, `name` (display name only, active teachers only)
  - `Centre`: `id`, `name`
  - `Room`: `id`, `centreId`, `name`, `capacity` (active rooms only)
- **Never Published**: `ClassSession.notes`, `examDownloadUrl`, `lmsUrl`, `createdAt`, `updatedAt`, `isPublished`; `Teacher.email`, `phone`, `isActive`; `Room.isActive`; `Centre.address`; `ClassOpeningPlan`; `AuditLog`; `User`.
- **Guardrails**:
  - `/api/timetable/public` and `/api/timetable/public/export` are `GET`-only and enforce a **31-day maximum** date range (`400` on invalid or out-of-range params).
  - The legacy `/api/public/timetable` endpoint remains retired and returns **`410 Gone`**.

---

## 8. Commands / Lệnh thường dùng

| Command | Purpose | Current Verified Status |
|---|---|---|
| `npm run dev` | Start Next.js dev server | — |
| `npm run build` | Run `prepare-prisma.js` → `prisma generate` → `next build` | Passes |
| `npm run start` | Start production server | — |
| `npm run test` | Run Vitest unit & integration suite | **19 files, 173/173 passed** |
| `npm run lint` | Run ESLint 9 flat config check | **0 problems (0 errors, 0 warnings)** |

---

## 9. Project Structure / Cấu trúc thư mục

```text
my-timetable/
├── prisma/                  # Prisma schema (schema.prisma) and SQL migrations
├── scripts/                 # ESM CLI scripts for Prisma setup, DB checks, and seeding
├── src/
│   ├── app/                 # Next.js App Router pages (/, /timetable, /admin/login) & API routes
│   ├── components/
│   │   ├── dashboard/       # Internal analytics, workload, class planning, and audit log views
│   │   ├── public-timetable/# Guest-accessible Week, List, Lanes, Filter, Legend, and Modal UI
│   │   ├── timetable/       # Internal Week/Month grids, session form, drawer, and CRUD panels
│   │   └── ui/              # Shared UI primitives (date picker, search, theme/language toggles)
│   ├── hooks/               # React Query hooks for internal and public timetable data
│   ├── lib/                 # Prisma client, Zod validators, public queries, audit, i18n, and auth/scope
│   ├── providers/           # Theme, Language, React Query, and Toast context providers
│   ├── types/               # Internal domain types, NextAuth types, and Public*DTO contracts
│   └── __tests__/           # Vitest unit and mocked integration test suites
├── supabase/                # Row-Level Security policies (rls-policies.sql)
└── templates/csv/           # Sample CSV templates for bulk imports
```
