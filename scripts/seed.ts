// scripts/seed.ts — seeds a Supabase project with 1 admin + 4 employees and a
// realistic task mix (green / amber / red / overdue / completed; hourly, EOD, weekly).
//
//   npm run seed            (reads .env.local via --env-file)
//
// Needs SUPABASE_SERVICE_ROLE_KEY (server-only; never prefix it with NEXT_PUBLIC_).
// Safe to re-run: users are reused, and only tasks created by the seed admin are replaced.
// Runs on Node 22.18+ / 24 native type stripping, so imports use explicit .ts paths.
import { createClient } from '@supabase/supabase-js'
import { buildSeedTasks, DEMO_PASSWORD, SEED_PEOPLE } from '../lib/seedData.ts'
import { zonedAt } from '../lib/tzcore.ts'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const tz = process.env.NEXT_PUBLIC_APP_TZ || 'Asia/Kolkata'
const [eodH, eodM] = (process.env.NEXT_PUBLIC_EOD_TIME || '18:00').split(':').map(Number)
const weekEnd = Number(process.env.NEXT_PUBLIC_WEEK_END_DAY ?? 6)
const password = process.env.SEED_PASSWORD || DEMO_PASSWORD

if (!url || !serviceKey) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.')
  process.exit(1)
}

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

async function ensureUser(p: (typeof SEED_PEOPLE)[number]): Promise<string> {
  const { data: list, error: listErr } = await db.auth.admin.listUsers({ perPage: 1000 })
  if (listErr) throw listErr
  let id = list.users.find((u) => u.email?.toLowerCase() === p.email)?.id
  if (!id) {
    const { data, error } = await db.auth.admin.createUser({
      email: p.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: p.full_name },
    })
    if (error) throw error
    id = data.user.id
    console.log(`  + created ${p.email}`)
  } else {
    console.log(`  = exists  ${p.email}`)
  }
  // Role is set here with the service key — the app itself can never self-assign it.
  const { error } = await db
    .from('profiles')
    .upsert({ id, email: p.email, full_name: p.full_name, role: p.role, job_title: p.job_title })
  if (error) throw error
  return id
}

async function main() {
  console.log(`Seeding ${url} (team TZ ${tz})`)
  const ids = new Map<string, string>()
  for (const p of SEED_PEOPLE) ids.set(p.key, await ensureUser(p))
  const adminId = ids.get('admin')!

  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(now)
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts)
  const { tasks, comments } = buildSeedTasks({
    now,
    eod: (o) => zonedAt(now, o, eodH || 18, eodM || 0, tz),
    eodWeek: () => zonedAt(now, (weekEnd - dow + 7) % 7, eodH || 18, eodM || 0, tz),
    dayStart: (o) => zonedAt(now, o, 9, 30, tz),
  })

  const { error: delErr } = await db.from('tasks').delete().eq('created_by', adminId)
  if (delErr) throw delErr

  const rows = tasks.map((t) => ({
    title: t.title,
    description: t.description,
    assignee_id: ids.get(t.assignee)!,
    created_by: adminId,
    status: t.status,
    priority: t.priority,
    tag: t.tag,
    deadline_kind: t.deadline_kind,
    due_at: t.due_at?.toISOString() ?? null,
    window_start: t.window_start.toISOString(),
    completed_at: t.completed_at?.toISOString() ?? null,
    status_note: t.status_note,
    created_at: t.window_start.toISOString(),
  }))
  const { data: inserted, error: insErr } = await db.from('tasks').insert(rows).select('id')
  if (insErr) throw insErr
  const taskIds = new Map(tasks.map((t, i) => [t.key, inserted![i].id as string]))
  console.log(`  + ${inserted!.length} tasks`)

  const commentRows = comments.map((c) => ({
    task_id: taskIds.get(c.task)!,
    author_id: ids.get(c.author)!,
    body: c.body,
    kind: c.kind ?? 'comment',
    status: c.status ?? null,
    created_at: new Date(now.getTime() - c.minutesAgo * 60_000).toISOString(),
  }))
  const { error: cErr } = await db.from('task_comments').insert(commentRows)
  if (cErr) throw cErr
  console.log(`  + ${commentRows.length} comments`)

  console.log(`\nDone. Sign in with any seed email (e.g. admin@celsun.demo / ravi@celsun.demo).`)
  console.log(`Password: ${process.env.SEED_PASSWORD ? '(SEED_PASSWORD from env)' : DEMO_PASSWORD}`)
}

main().catch((e) => {
  console.error('Seed failed:', e.message ?? e)
  process.exit(1)
})
