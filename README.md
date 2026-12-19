# Celsun Tasks — Employee To-Do & Deadline Tracker

Mobile-first, role-based task tracker for Celsun EcoEnergy & Infratech. Same stack and look as
Celsun Inventory: **Next.js 16.2 (App Router) · React 19 · Tailwind v4 · Supabase (Postgres + Auth + RLS + Realtime)**.

```bash
npm install
npm run dev            # http://localhost:3000 — runs in Demo Mode until Supabase env vars are set
```

**Demo Mode** (no `.env.local`): a localStorage database that applies the same access rules as the SQL
policies. Pick an account on the login screen. Open the admin in one tab and an employee in another and
changes sync live between them. Use **Reset demo** in the header to re-seed relative to the current time.

---

## 1. Architecture

```
app/
  page.tsx                 StoreProvider → role router (admin → AdminBoard, staff → EmployeeView)
  components/
    AuthGate.tsx           Login (Celsun orb/scanline style); demo account picker in Demo Mode
    AppHeader.tsx          Sticky orange gradient header, live team-TZ clock, unread count
    EmployeeView.tsx       "My Tasks": greeting, comment banner, card list, mobile bottom nav
    AdminBoard.tsx         "Team Overview & Assignment Board": stat tiles, filters, board/table
    TaskCard.tsx           Scannable card: priority, tag, title, clamp, countdown, status, comments
    Countdown.tsx          Live countdown pill + window bar (continuous green→amber→red hue)
    TaskDetailSheet.tsx    Instructions, 4 status buttons + note, thread, "Seen" receipts, admin tools
    TaskFormSheet.tsx      Create / edit / reassign with deadline presets
    Sheet.tsx              Bottom sheet (<768px) / right slide-over (≥768px)
    Badges.tsx, Icon.tsx, Toasts.tsx
lib/
  config.ts                TZ, EOD time, week end, urgency thresholds, DEMO_MODE switch
  tzcore.ts / time.ts      Team-timezone math (DST-safe), formatting, datetime-input conversion
  urgency.ts               Countdown model + sort order
  filters.ts               Today / This Week / Overdue / Done windows, grouping
  store.tsx                Session, RLS-scoped snapshot, optimistic actions, realtime refresh
  useNow.ts                One shared 15s ticker for every countdown
  repo/                    Query layer: supabaseRepo (production) · demoRepo (local)
  seedData.ts              Shared sample data (1 admin + 4 staff, 16 tasks, comments)
supabase/migrations/       Schema + RLS + guard triggers
scripts/seed.ts            Seeds a real Supabase project (service-role key, server-only)
```

The UI goes through one `Repo` interface. In production that's `supabase-js` with the user's JWT, the same
client-side pattern Celsun Inventory uses. **Security isn't enforced by the UI.** Postgres RLS and triggers
enforce it, so a staff member calling the REST API directly with their own token gets exactly what the app
shows them.

## 2. Responsive layout strategy

| Width | Employee | Admin |
|---|---|---|
| `< 768px` | Single-column cards, **bottom nav** (Today / This Week / Overdue / Done with counts), detail = **bottom sheet** | Stat tiles 2-up, stacked collapsible groups, floating **+** button, form = bottom sheet |
| `768–1279px` | 2-column card grid, top filter pills, detail = slide-over | 2-column board, Board/Table toggle, slide-over forms |
| `≥ 1280px` | 3-column grid | Auto-fill board columns (≥320px each, so all employees side by side), 6 stat tiles in one row, full table |

* Every interactive control is at least **44px** tall. The status buttons are 52px.
* Uses `dvh`, `viewport-fit=cover`, and `env(safe-area-inset-*)` so browser bars and the iPhone home indicator never cover the nav, composer or submit buttons.
* Titles clamp to 2 lines and descriptions to 2 lines on cards. In the sheet, long text clamps to 5 lines with a **Show full instructions** button.
* Urgency never relies on colour alone. Each state has an icon, a text label ("Overdue by 35m") and screen-reader text. Motion respects `prefers-reduced-motion`.

## 3. Countdown & urgency

`window = due_at − window_start` and `ratio = remaining / window`.

| Condition | Level | Look |
|---|---|---|
| ratio ≥ 0.5 | On track | green (hue slides 142° → 38°) |
| 0.2 ≤ ratio < 0.5 | Due soon | amber (38° → 10°) |
| ratio < 0.2, **or** short task (window ≤ 12h) with < 1h left | Due very soon | red |
| past due | Overdue | solid red pill, pulsing dot, "Overdue by 2h 5m" |
| completed | Frozen | green "Done 3:42 PM · On time / Late by 20m" |

Tasks more than 2 days out always show as green. Editing a deadline resets `window_start` (done by a DB
trigger), so the colour scale always matches the new window. All thresholds are in `lib/config.ts`.

## 4. Database schema (`supabase/migrations/20261206000000_task_tracker.sql`)

* **profiles** (`id → auth.users`, `role 'admin'|'staff'`, `full_name`, `email`, `job_title`). This reuses the inventory app's `profiles` convention and only adds missing columns.
* **tasks**: `title`, `description`, `assignee_id`, `created_by`, `status`, `priority`, `tag`, `deadline_kind ('time'|'eod'|'datetime'|'none')`, `due_at timestamptz` (UTC), `window_start`, `status_note`, `completed_at`, `archived_at`, `batch_id` (shared by copies from one multi-assign).
* **task_comments**: `kind 'comment'` (typed by a person) or `'status'` (written by a trigger on each status/note change, so the history can't be forged).
* **task_comment_reads**: per-user `last_read_at`. Drives the "N new" badges and the admin's **Seen 3:10 PM** receipts.

**Access rules**

| | staff | admin |
|---|---|---|
| tasks SELECT | own (`assignee_id = auth.uid()`) | all |
| tasks INSERT / DELETE | ✗ | ✓ |
| tasks UPDATE | own, **only `status` + `status_note`** (`task_guard` trigger raises 42501 on anything else) | all |
| comments SELECT / INSERT | only on own tasks; can't insert `kind='status'` | all |
| profiles SELECT | self + admins (to show comment authors) | all |
| profiles UPDATE | ✗ (no self-promotion) | ✓ |

`completed_at`, `created_by`, `window_start` and `updated_at` are set by the server. New sign-ups always
start as `staff`, and the role is never read from user metadata.

## 5. Timezone handling

Everything is stored in UTC. "Today", "EOD", "This Week", and the times admins type into date/time inputs
are all evaluated in **`NEXT_PUBLIC_APP_TZ` (default `Asia/Kolkata`)**, not in the device's timezone. A phone
set to the wrong zone, or a manager travelling abroad, still sees the right deadlines. Times are labelled
`IST`. The conversion handles DST, in case the team timezone ever changes to one that uses it.

## 6. Production setup

1. **Create a Supabase project.** A separate project is recommended. If you share the inventory project, see the note below.
2. SQL Editor → run `supabase/migrations/20261206000000_task_tracker.sql`.
3. Copy `.env.example` → `.env.local` and fill in:
   * `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Setting these switches Demo Mode off.
   * `SUPABASE_SERVICE_ROLE_KEY`. **Only for `npm run seed`.** Never add the `NEXT_PUBLIC_` prefix and never set it in Vercel's client env.
   * Optional: `NEXT_PUBLIC_EOD_TIME` (default `18:00`), `NEXT_PUBLIC_WEEK_END_DAY` (default `6` = Saturday).
4. Optional sample data: `npm run seed` creates `admin@celsun.demo` and the 4 staff accounts.
5. **Real users:** invite them in Auth → Users. They're created as `staff`. Promote admins with
   `update profiles set role = 'admin' where email = '…';`
6. Auth settings: turn **off** public sign-ups (Authentication → Providers → Email) so only invited staff can join. Set Site URL / redirect URLs to the production domain.
7. Realtime: the migration adds the tables to `supabase_realtime`. Check under Database → Publications.
8. Deploy (Vercel or similar) with the two `NEXT_PUBLIC_*` vars and the TZ vars.

**If you share the inventory Supabase project:** the migration is idempotent and namespaced (`task_*`
functions and policies). However, Postgres combines permissive policies with OR, so any existing broad
`profiles` SELECT policy from the inventory app would let staff see the full staff list (names and emails
only, never tasks). Review `select * from pg_policies where tablename = 'profiles';`.

## 7. Assumptions

* The team timezone is IST, EOD is 6:00 PM, and the work week runs Mon–Sat. All three are configurable.
* "Today" includes tasks that are already overdue, so nothing urgent drops out of sight. "This Week" includes tasks with no deadline.
* Opening a task marks its comments as read. That acts as the acknowledgement, and the admin sees a "Seen" receipt.
* Admins can archive completed tasks. Deleting is supported by RLS but has no button yet.
* Sample people, sites and invoice numbers are fictional.
#   T a s k _ M a n a g e m e n t  
 