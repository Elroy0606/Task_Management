# Celsun Tasks: Architecture

Audience: system administrators. Every claim cites a file path, and line numbers where they help.

## 1. Stack & File Map

| Layer | What it is | Where |
|---|---|---|
| Frontend | Next.js 16.2.2 (App Router), React 19.2.4, TypeScript, Tailwind v4 | `package.json`, `app/layout.tsx`, `app/page.tsx`, `app/globals.css`, `postcss.config.mjs` |
| Backend/API | None in this repo. No `app/api/`, no `middleware.ts`, no `proxy.ts`. The browser talks to Supabase directly. | (verified absent) |
| Data access layer | One `Repo` interface with two implementations: `supabaseRepo` (production) and `demoRepo` (localStorage). | `lib/repo/types.ts`, `lib/repo/index.ts:6`, `lib/repo/supabaseRepo.ts`, `lib/repo/demoRepo.ts` |
| Database | Supabase Postgres. No ORM; schema is hand-written SQL. | `supabase/migrations/20261206000000_task_tracker.sql` |
| Auth | Supabase Auth, email and password. Roles live in `public.profiles.role`. | Migration lines 21–73; `lib/repo/supabaseRepo.ts:23–46` |
| Realtime | Supabase `postgres_changes` on `tasks`, `task_comments`, `task_comment_reads` | `supabaseRepo.ts:75–85`; migration lines 270–284 |
| State | React context store | `lib/store.tsx` |
| Config | Env vars, timezone, EOD, urgency thresholds | `lib/config.ts` |
| Seeding | Node script using the service-role key | `scripts/seed.ts`, `lib/seedData.ts` |
| Hosting | README says "Vercel or similar." No deploy config in the repo (no `vercel.json`, no Dockerfile). | `README.md` §6 |

### Environment variables

| Variable | Read in | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `lib/config.ts:19` | Project URL. Missing means Demo Mode. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `lib/config.ts:20` | Public anon key. Missing means Demo Mode. |
| `NEXT_PUBLIC_APP_TZ` / `NEXT_PUBLIC_APP_TZ_LABEL` | `lib/config.ts:5,7` | Team timezone (default `Asia/Kolkata` / `IST`) |
| `NEXT_PUBLIC_EOD_TIME` | `lib/config.ts:10` | End-of-day cutoff (default `18:00`) |
| `NEXT_PUBLIC_WEEK_END_DAY` | `lib/config.ts:15` | Week end (default `6`, Saturday) |
| `SUPABASE_SERVICE_ROLE_KEY` | `lib/server/admin.ts` (admin API routes), `scripts/seed.ts:14` | **Server-only.** Needed for the Team & Access screens and `npm run seed`. Never prefix with `NEXT_PUBLIC_`. |
| `SEED_PASSWORD` | `scripts/seed.ts:18` | Optional password for seeded accounts |

`NEXT_PUBLIC_*` values are inlined into the client bundle at build time. `.gitignore` ignores `.env*` except `.env.example`. There is no `.env.local` in this checkout, so it runs in Demo Mode.

## 2. End-to-End User Login Flow

1. **Gate.** `app/page.tsx:18–31` (`Router`). Until `authReady` is true it shows a loading text. With no user it renders `<AuthGate />`. Admins get `<AdminBoard />`; everyone else gets `<EmployeeView />`. There are no URL redirects. Everything is at `/` and switches by React state.
2. **Submit.** `app/components/AuthGate.tsx:113–117` calls `go(email, password)`, which calls `useStore().signIn` (`lib/store.tsx:100–103`).
3. **Credential check.** `supabaseRepo.signIn` (`supabaseRepo.ts:39–42`) calls `auth.signInWithPassword`. Supabase Auth verifies the password and returns a JWT access token and a refresh token. Errors are thrown and shown in the `role="alert"` paragraph (`AuthGate.tsx:160–163`).
4. **Token storage.** This app issues no cookie. `createClient(url, key)` at `supabaseRepo.ts:12` passes no `auth` options, so supabase-js defaults apply. In the browser those are normally `localStorage`. This was not verified against the installed version (2.101.1).
5. **Session restore.** `store.tsx:56–67` calls `repo.getSession()` (`supabaseRepo.ts:23–37`), which calls `auth.getSession()`. That reads the local session without a server check. It then loads the caller's `profiles` row (`id, email, full_name, role, job_title`). If the row is missing, the user falls back to `role: 'staff'`, with the email as the name.
6. **Change listener.** `supabaseRepo.onAuthChange` (`:48–53`) reacts to `SIGNED_IN`, `SIGNED_OUT`, and `USER_UPDATED`, and re-syncs.
7. **Data load.** Once `user` is set, `store.tsx:78–97` runs `repo.load()` (`supabaseRepo.ts:55–73`), which fetches `profiles`, `tasks`, `task_comments`, and `task_comment_reads`. It also opens the realtime channel `celsun-tasks` and re-fetches on `visibilitychange`.
8. **Session validation.** Every PostgREST and Realtime request carries the JWT. Postgres resolves `auth.uid()` from it, and RLS filters rows. The app never validates the token itself. `addComment` and `markRead` call `auth.getUser()` (`supabaseRepo.ts:100, 108`), which makes a server-side check.
9. **Redirect after login.** The state change re-renders `Router`. No navigation happens.
10. **Logout.** `AppHeader.tsx:51–58` → `store.signOut` (`store.tsx:105–108`) → `supabaseRepo.signOut` → `auth.signOut()` (`supabaseRepo.ts:44–46`) → `syncSession` sets `user = null` and clears the snapshot (`store.tsx:59`). The realtime effect cleanup removes the channel (`store.tsx:92–96`; `supabaseRepo.ts:82–84`). `AuthGate` renders again.

**Demo Mode branch.** `lib/repo/index.ts:6` picks `demoRepo` when `DEMO_MODE` is true (`config.ts:21`). `demoRepo.signIn` (`demoRepo.ts:128–134`) takes only an email, with no password. `AuthGate.tsx:91` passes `''` as the password. The login page lists every account as a button (`AuthGate.tsx:88–109`).

## 3. Task Data Flow (CRUD and Authorization)

Role checks in the UI are cosmetic. The real rules are the RLS policies and the `task_guard` trigger in the migration. The Demo repo repeats the same checks in code.

| Op | UI entry point | Client call | Server enforcement |
|---|---|---|---|
| **Create** | `AdminBoard.tsx:145` "New Task"; `:251` FAB → `TaskFormSheet.tsx:101–131` | `store.createTasks` (`store.tsx:110`) → `supabaseRepo.createTasks` (`:87–92`): one row per assignee, shared `batch_id` if more than one | RLS `tasks_insert_admin` (migration 219–221). `task_guard` INSERT branch (138–146) overwrites `created_by`, `window_start`, `completed_at`, `archived_at`, `created_at`, `updated_at`. Demo: `demoRepo.ts:174` throws for non-admins. |
| **Read** | `store.load()` | `supabaseRepo.load` (`:55–73`) does `select('*')` | RLS `tasks_select` (215–217): `assignee_id = auth.uid()` or admin. `EmployeeView.tsx:27` filters again client-side. |
| **Update: status / note (staff)** | `TaskDetailSheet.tsx:78–95` | `store.updateTask` (`store.tsx:125`, optimistic) → `supabaseRepo.updateTask` (`:94–97`) | RLS `tasks_update` (223–226). `task_guard` (150–158) raises `42501` for changes to title, description, assignee, priority, tag, deadline, `archived_at`, and similar. `status` and `status_note` are allowed. |
| **Update: details, reassign (admin)** | `TaskFormSheet.tsx:116–125` (edit mode, one assignee) | Same `updateTask` path | Same policy; guard passes for admin. |
| **Status history** | Automatic | None | Trigger `task_log_status_trg` (188–207) writes a `kind='status'` comment. Clients cannot forge it: the insert policy requires `kind='comment'` (240–242). |
| **Comment** | `TaskDetailSheet.tsx` `Composer` → `store.addComment` (`store.tsx:160`) | `supabaseRepo.addComment` (`:99–105`) | RLS `task_comments_insert` (238–245): author is self, kind is comment, and user is admin or assignee. Body length enforced by table constraint. |
| **Read receipts** | `TaskDetailSheet.tsx:74–76` (`markRead`) | `supabaseRepo.markRead` (`:107–114`, upsert) | Policies at migration 256–264. |
| **Delete** | None. No button, no repo method. | None | RLS `tasks_delete_admin` (228–230) allows it. Cascades to comments and reads. |

**Ownership rules.** Staff read and update only their own tasks, and can change only `status` and `status_note`. Supervisors manage tasks for the staff linked to them (see §7). Admins can do everything. Nobody can change their own role: since the 20261219010000 migration, logged-in users can update only `full_name` and `job_title` on `profiles` (column grant), so role, active status and must-change flags can be changed only through server routes. New sign-ups start as `staff` (`task_handle_new_user`, 56–73), and the role is never read from user metadata.

## 4. Admin Capabilities: Current vs. Missing

### Current

| Action | How | Notes |
|---|---|---|
| Create tasks | `AdminBoard` → `TaskFormSheet` | Multi-assign creates one copy per person |
| Edit title, description, priority, tag, deadline | `TaskDetailSheet` → Edit | DB enforces admin-only for these fields |
| Reassign | `TaskFormSheet` edit mode | Single assignee only (`TaskFormSheet.tsx:97`) |
| Archive / unarchive | `TaskDetailSheet.tsx:199–227` | Archive is shown only when the task is completed (`:215`). That rule is client-only; the DB lets any admin set `archived_at` on any status. |
| Comment / instruct | `Composer` | |
| Filter, group, search | `AdminBoard.tsx` | Client-side only |

### Missing, hardcoded, or client-only

| Item | Status | Detail |
|---|---|---|
| Create user | Added (Team & Access) | `StaffManager.tsx` → `repo.adminCreateUser` → `POST /api/admin/users` (`app/api/admin/users/route.ts`), which uses the service-role key after `requireAdmin` (`lib/server/admin.ts`). |
| Edit name, title, role | Added | `PATCH /api/admin/users/[id]`. Guards: you can't demote yourself, and the last active admin can't be removed. |
| Deactivate / reactivate | Added | Sets `profiles.active` through `task_admin_update_profile` (migration `20261219010000_roles_and_activity_log.sql`) and bans or unbans the Auth login. Already-issued tokens stay valid until they expire (about an hour). `supabaseRepo.getSession` signs out inactive profiles. |
| Delete user | Added, guarded | `DELETE /api/admin/users/[id]` refuses if any task is still assigned to them. Otherwise it deletes the Auth user, which cascades to their profile and comments. |
| Assign / change role | Added | Admin's People screen → `POST /api/admin/users/[id]/role`. Staff → supervisor needs no password. Any demotion, or any promotion to admin, needs the admin's password (§7). |
| Assign staff to a supervisor | Added | `PUT /api/admin/users/[id]/assignments` → `task_admin_set_links`. |
| View activity log | Added (admin only) | `ActivityPanel.tsx` reads `public.audit_log` through RLS. Integrity check: `task_audit_verify()`. |
| Delete task | Added | `TaskDetailSheet.tsx` → `repo.deleteTask`. RLS `tasks_delete_admin`. Two-tap confirmation. |
| Delete comment | Added | `TaskDetailSheet.tsx` → `repo.deleteComment`. RLS `task_comments_delete_admin`. Admin only, on normal comments (not status history). |
| Assign to admins | Not possible by design | `store.tsx:191` lists only `role === 'staff'` as assignees. |
| Hardcoded values | Some | `SUGGESTED_TAGS` in `TaskFormSheet.tsx:31`. Urgency thresholds in `lib/config.ts:24–30` (not env-driven). |
| Client-only rules | Several | Role gates in `page.tsx:30` and `TaskDetailSheet.tsx:54, 199`. Archive-only-when-completed (`TaskDetailSheet.tsx:215`). Deadline-in-the-past check (`TaskFormSheet.tsx:106`); the DB accepts past `due_at`. |
| Demo-only data | Hardcoded | `SEED_PEOPLE`, `DEMO_PASSWORD` in `lib/seedData.ts:48–56` |

## 5. Safe Change & Rollback Workflow

**Before any change.** The folder is not a git repo. Initialize one and commit a baseline. Take a database backup (Supabase dashboard or `pg_dump`) before running any migration.

```powershell
git init
git add -A
git commit -m "Baseline before changes"
```

**Adding a feature (UI or data):**
1. Add the type in `lib/types.ts`. Add any new method to the `Repo` interface in `lib/repo/types.ts`.
2. Implement it in **both** `lib/repo/supabaseRepo.ts` and `lib/repo/demoRepo.ts`. `index.ts` picks one at build time, so a method missing from either fails type-checking.
3. Add a store action in `lib/store.tsx` if the UI needs state.
4. Build the component in `app/components/`.
5. Every admin-only action needs a server-side rule: an RLS policy or guard in a migration. A UI check alone is not security.

**Schema or RLS changes:**
1. Create a new file in `supabase/migrations/` with a later timestamp. Never edit an applied migration.
2. Make it idempotent (`create ... if not exists`, `drop policy if exists`, `create or replace function`).
3. Run it in a **development** Supabase project first (SQL Editor). The migration header mentions `supabase db push`, but there is no `supabase/config.toml`, so the CLI is not set up.
4. Update `lib/types.ts` and the README §4 table.

**Testing locally:**
```powershell
npm ci                 # uses package-lock.json
npm run typecheck
npm run lint
npm run build          # catches build-time env issues
npm run dev            # Demo Mode if no .env.local
```
- Demo Mode (no env file): sign in as admin and as staff in two tabs.
- Dev Supabase project with `.env.local` (copy `.env.example`). Run `npm run seed` there only.
- RLS check: sign in as a staff user and call `GET /rest/v1/tasks` with that user's token. Only that user's tasks should return, and writes to other rows should be refused.
- `AGENTS.md` warns this Next.js version has breaking changes. Read `node_modules/next/dist/docs/` before writing code.

**Rolling back:**
- **Code:** `git log` to find the last good commit, then `git revert <sha>`. Redeploy the previous build.
- **Database:** Write a new migration that restores the previous function or policy text. Keep copies of old function bodies before changing them. Restore from backup if data was damaged. Do not drop columns with data without a backup.
- **Verify:** Re-run the RLS check above.

## 6. Top 3 Security / Maintainability Risks

### Risk 1: Fail-open Demo Mode (High)
- `lib/config.ts:19–21` sets `DEMO_MODE = !SUPABASE_URL || !SUPABASE_ANON_KEY`. These values are inlined at build time.
- `lib/repo/index.ts:6` selects `demoRepo` when `DEMO_MODE` is true.
- `demoRepo.ts:128–134` signs in by email alone. `AuthGate.tsx:88–109` lists every account as a clickable button, including the admin.
- **Result:** A production build without the `NEXT_PUBLIC_SUPABASE_*` variables shows a public "pick admin" screen with no password. The data is local seed data, not the production database, but the app is effectively unauthenticated, and nothing warns anyone.
- **Fix:** Fail the build when `NODE_ENV === 'production'` and the Supabase variables are missing, or require an explicit opt-in flag to enable demo sign-in.

### Risk 2: Known-password admin via seed script; secrets handling (High)
- `lib/seedData.ts:56` hardcodes `DEMO_PASSWORD = 'CelsunDemo#2026'` in the repo.
- `scripts/seed.ts:18` falls back to it when `SEED_PASSWORD` is unset. `scripts/seed.ts:28–40` creates users. `scripts/seed.ts:45–47` upserts `role: 'admin'` for `admin@celsun.demo` (`lib/seedData.ts:49`).
- `scripts/seed.ts:68` deletes every task whose `created_by` is the seed admin, on whatever project the env points to.
- **Result:** Running `npm run seed` against a real project creates or promotes `admin@celsun.demo` with a publicly known password. The service-role key is read from `.env.local` by a Node script, so it must never reach the client.
- **Fix:** Refuse to run the seed unless the URL is on an allow-list or a confirm flag is passed. Require `SEED_PASSWORD` with no default. Remove the seed admin before any production use.

### Risk 3: Browser-held session and UI-only role gating (Medium–High)
- The only Supabase client is `supabaseRepo.ts:12`, with default options. The session lives in browser storage; the app sets no cookies. There is no server-side gate: no middleware, no route handlers, and `next.config.ts:3–5` is empty (no CSP or security headers).
- Role decisions on screen come from client state (`page.tsx:30`, `TaskDetailSheet.tsx:54`). The DB enforces the important rules, but client-only rules such as archive-only-when-completed (`TaskDetailSheet.tsx:215`) are not enforced on the server.
- A cross-site scripting bug would expose the token. RLS limits what it can reach, but it stays valid until it expires or is revoked. No raw-HTML rendering was found (`dangerouslySetInnerHTML`, `innerHTML`, `eval`).
- The RLS policies have no automated tests. The README warns that permissive `profiles` policies from a shared Supabase project would OR together with these, and nothing checks for that.
- **Fix:** Add a CSP and security headers in `next.config.ts`. Consider `@supabase/ssr` with HTTP-only cookies. Add pgTAP or a script that checks RLS as staff and as admin. Run `select * from pg_policies where tablename = 'profiles'` in any project that shares tables.

## 7. Roles, Supervisors, Password Checks, and the Activity Log

Migrations, in order: `20261206000000_task_tracker.sql` (base schema, as uploaded) then `20261219010000_roles_and_activity_log.sql` (this section).

### 7.1 Roles

| Role | Can do |
|---|---|
| **admin** | Everything: all tasks and people, create accounts, change roles, manage supervisor links, delete tasks and comments, read the activity log. |
| **supervisor** | Create, edit, reassign, archive, and comment on tasks for the staff linked to them. Sees only those staff and their tasks. Cannot delete tasks, manage people, or see the activity log. |
| **staff** | See and update only their own tasks (status and note). Comment on them. |

- The role is stored in `profiles.role`, which allows `admin`, `supervisor`, `staff` (`profiles_role_check`).
- Every new account is created as **staff**. `validateNewUser` ignores any role in the request (`lib/userRules.ts`), `POST /api/admin/users` always sets `staff`, and the sign-up trigger does the same.

### 7.2 Supervisor-to-staff relationship

- Stored in `public.task_supervisors (supervisor_id, employee_id)`. One staff member can have several supervisors.
- `task_supervisors_check` (migration) allows a link only when the supervisor has the `supervisor` role and the employee has the `staff` role.
- Access is enforced by RLS through `task_can_manage(assignee)` = admin, or a supervisor of that assignee. The same rule covers task reads, inserts, updates, comments, and read receipts.
- An admin sets the list with `PUT /api/admin/users/[id]/assignments`, which calls `task_admin_set_links`. The list replaces the old one, and each added or removed link is logged.
- Blocked rules: a person with supervisors can't become a supervisor or admin until those links are removed, and a supervisor with staff can't be demoted until they're unassigned. The database enforces both.

### 7.3 Role changes and password re-check

| Change | Password needed | Route → database function |
|---|---|---|
| Staff → supervisor | No | `POST /api/admin/users/[id]/role` → `task_admin_set_role` |
| Any demotion (admin → supervisor or staff, supervisor → staff) | **Yes** | same |
| Any promotion to admin | **Yes** | same |

How the password check works:
1. The route checks that the caller is an active admin (`requireAdmin`, `lib/server/admin.ts`).
2. For a demotion or admin promotion, it re-verifies the **admin's own password** on the server by calling Supabase Auth `signInWithPassword` with the admin's email. The resulting session is discarded and never stored (`verifyAdminPassword`).
3. A failed check writes `auth.password_check_failed` to the activity log and returns 403. Nothing changes.
4. On success, the route calls `task_admin_set_role`. The database re-checks the rules and the last-admin guard, then makes the change. A `role.confirmed_with_password` entry is written.

Why this is enforced and not just shown in the UI:
- `grant update (full_name, job_title)` is the only update privilege a logged-in user has on `profiles`. Role changes through the REST API fail with a permission error, so the only path is the route, which checks the password first.
- `task_admin_set_role` and the other admin functions are granted only to `service_role` (the server key), and each one checks `_task_assert_admin(p_actor)` again.

### 7.4 Activity log (permanent, tamper-evident)

- **Table:** `public.audit_log` (`seq`, `occurred_at`, `actor_id`, `action`, `target_type`, `target_id`, `details`, `prev_hash`, `row_hash`).
- **Recorded automatically by triggers** `audit_tasks`, `audit_comments`, `audit_profiles`, and `audit_supervisors` (function `task_audit_row`): inserts, field-by-field updates (`{field: {from, to}}`), and deletes. A change that touches only timestamps isn't recorded.
- **Recorded by admin routes:** `user.create`, `user.delete`, `role.confirmed_with_password`, and `auth.password_check_failed`.
- **Actor:** the logged-in user, or the admin named by a server call. Automatic changes such as cascades are recorded as "System."
- **Cannot be changed:** `audit_log_no_change` blocks every update and delete, and `audit_log_no_truncate` blocks truncate, for every role including admins. Writes go only through `task_audit_write`, which no client role can call.
- **Tamper-evident:** each row stores `row_hash = SHA-256(prev_hash, time, actor, action, target, details)`. The writer takes an advisory lock so the chain can't fork. `task_audit_verify()` recomputes the whole chain and reports the first row that doesn't match. Editing a row, deleting one, or reordering breaks the chain at that point.
- **Who can read:** RLS `audit_log_admin_select`, admins only. Nobody else gets any access. The UI is `ActivityPanel.tsx` (Team & Access → Activity / Log).

**Limit:** No software can make a database owner unable to change data. Someone with direct superuser access in the Supabase dashboard could disable triggers or rewrite the table. The chain makes that tampering detectable, but it can't prevent it. To make it visible to others, record the latest `row_hash` somewhere outside the database on a regular basis, such as weekly. If that value changes unexpectedly, the log was altered.

### 7.5 Changing your own password

- An admin creates an account with a temporary password. `must_change_password` is set to true.
- At sign-in, the app shows `ChangePassword.tsx` before anything else. It calls `supabase.auth.updateUser` and then `task_password_changed()`.

## Read First (5 most important files)

1. `supabase/migrations/20261206000000_task_tracker.sql` and `20261219010000_roles_and_activity_log.sql`: all real authorization (RLS, `task_guard`, role rules, supervisor links, activity log).
2. `lib/repo/supabaseRepo.ts`: every database and auth call in production.
3. `lib/config.ts`: the Demo Mode switch and all env-driven settings.
4. `lib/store.tsx`: session state, data snapshot, optimistic updates, realtime refresh.
5. `app/page.tsx` (with `app/components/AuthGate.tsx`): role router and login screen.

## Not verified

- No `npm ci`, typecheck, lint, build, or dev server run, and no live Supabase queries. RLS behavior comes from reading the SQL.
- `Badges.tsx`, `TaskCard.tsx`, `Countdown.tsx`, `Sheet.tsx`, `Toasts.tsx`, and the time, urgency, and filter libraries were not read. None handles auth or writes.
- supabase-js browser storage default is from library knowledge, not from the installed version's source.
