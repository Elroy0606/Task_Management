// lib/repo/demoRepo.ts — Demo Mode (no Supabase env vars set).
// A localStorage "database" that applies the SAME access rules as the SQL
// policies + triggers, so role isolation can be tested end-to-end before wiring
// a backend. Open admin in one tab and an employee in another — changes sync
// live across tabs via the `storage` event.
//
// Demo limits (the live database enforces these; demo cannot):
//   • Passwords are not checked. Demo sign-in is by email only.
//   • The activity log is not hash-chained, so it can't be verified here.
import { eodOf, eodOfWeek, at } from '../time'
import { buildSeedTasks, SEED_PEOPLE } from '../seedData'
import type {
  AuditEntry,
  CommentRead,
  NewUserInput,
  Profile,
  Role,
  SessionUser,
  SupervisorLink,
  Task,
  TaskComment,
  TaskPatch,
} from '../types'
import type { Repo, Snapshot } from './types'

const DB_KEY = 'celsun-tasks-demo-db-v2'
const SESSION_KEY = 'celsun-tasks-demo-session-v1'

type DB = {
  profiles: Profile[]
  tasks: Task[]
  comments: TaskComment[]
  reads: CommentRead[]
  links: SupervisorLink[]
  audit: AuditEntry[]
}

const uid = () => crypto.randomUUID()
const iso = (d: Date | number = Date.now()) => new Date(d).toISOString()
const RANK: Record<Role, number> = { staff: 1, supervisor: 2, admin: 3 }

function seed(): DB {
  const now = new Date()
  const ids = new Map(SEED_PEOPLE.map((p) => [p.key, uid()]))
  const profiles: Profile[] = SEED_PEOPLE.map((p) => ({
    id: ids.get(p.key)!,
    email: p.email,
    full_name: p.full_name,
    role: p.role,
    job_title: p.job_title,
    active: true,
    must_change_password: false,
  }))
  const { tasks: st, comments: sc } = buildSeedTasks({
    now,
    eod: (o) => eodOf(now, o),
    eodWeek: () => eodOfWeek(now),
    dayStart: (o) => at(now, o, 9, 30),
  })
  const taskIds = new Map(st.map((t) => [t.key, uid()]))
  const adminId = ids.get('admin')!
  const tasks: Task[] = st.map((t) => ({
    id: taskIds.get(t.key)!,
    batch_id: null,
    title: t.title,
    description: t.description,
    assignee_id: ids.get(t.assignee)!,
    created_by: adminId,
    status: t.status,
    priority: t.priority,
    tag: t.tag,
    deadline_kind: t.deadline_kind,
    due_at: t.due_at ? iso(t.due_at) : null,
    window_start: iso(t.window_start),
    status_note: t.status_note,
    completed_at: t.completed_at ? iso(t.completed_at) : null,
    archived_at: null,
    created_at: iso(t.window_start),
    updated_at: iso(t.window_start),
  }))
  const comments: TaskComment[] = sc.map((c) => ({
    id: uid(),
    task_id: taskIds.get(c.task)!,
    author_id: ids.get(c.author)!,
    body: c.body,
    kind: c.kind ?? 'comment',
    status: c.status ?? null,
    created_at: iso(now.getTime() - c.minutesAgo * 60_000),
  }))
  // Admin has read everything except the newest staff replies; staff have read nothing new.
  const reads: CommentRead[] = tasks.map((t) => ({ task_id: t.id, user_id: adminId, last_read_at: iso(now.getTime() - 30 * 60_000) }))
  return { profiles, tasks, comments, reads, links: [], audit: [] }
}

function readDb(): DB {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) {
      const db = JSON.parse(raw) as DB
      db.links ??= []
      db.audit ??= []
      return db
    }
  } catch {}
  const db = seed()
  writeDb(db)
  return db
}

const localListeners = new Set<() => void>()
function writeDb(db: DB) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  } catch {}
  localListeners.forEach((l) => l())
}

function sessionId(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
}

function me(db: DB): Profile {
  const id = sessionId()
  const p = db.profiles.find((x) => x.id === id)
  if (!p) throw new Error('Not signed in')
  return p
}

/** Mirrors public.task_is_admin() / task_can_manage(). */
const isAdmin = (u: Profile) => u.role === 'admin' && u.active !== false
const supervises = (db: DB, supervisorId: string, employeeId: string) =>
  db.links.some((l) => l.supervisor_id === supervisorId && l.employee_id === employeeId)
const canManage = (db: DB, u: Profile, employeeId: string) => isAdmin(u) || supervises(db, u.id, employeeId)

/** Mirrors the RLS select policy on tasks. */
const canSee = (db: DB, u: Profile, t: Task) => t.assignee_id === u.id || canManage(db, u, t.assignee_id)

function requireAdmin(db: DB): Profile {
  const u = me(db)
  if (!isAdmin(u)) throw new Error('Admins only')
  return u
}

function audit(db: DB, actor: string | null, action: string, ttype: string, tid: string, details: Record<string, unknown> = {}) {
  db.audit.push({
    seq: (db.audit.at(-1)?.seq ?? 0) + 1,
    occurred_at: iso(),
    actor_id: actor,
    action,
    target_type: ttype,
    target_id: tid,
    details,
  })
}

const authListeners = new Set<() => void>()

export function resetDemo() {
  try {
    localStorage.removeItem(DB_KEY)
  } catch {}
  readDb()
}

export function demoAccounts(): Profile[] {
  return readDb().profiles
}

export const demoRepo: Repo = {
  mode: 'demo',

  async getSession() {
    const db = readDb()
    const p = db.profiles.find((x) => x.id === sessionId())
    if (p && p.active === false) return null
    return (p as SessionUser) ?? null
  },

  async signIn(email) {
    const db = readDb()
    const p = db.profiles.find((x) => x.email?.toLowerCase() === email.trim().toLowerCase())
    if (!p) throw new Error('No demo account with that email')
    if (p.active === false) throw new Error('This account has been deactivated')
    localStorage.setItem(SESSION_KEY, p.id)
    authListeners.forEach((l) => l())
  },

  async signOut() {
    localStorage.removeItem(SESSION_KEY)
    authListeners.forEach((l) => l())
  },

  onAuthChange(cb) {
    authListeners.add(cb)
    return () => authListeners.delete(cb)
  },

  async changeOwnPassword() {
    const db = readDb()
    const u = me(db)
    u.must_change_password = false
    writeDb(db)
  },

  async load(): Promise<Snapshot> {
    const db = readDb()
    const u = me(db)
    const tasks = db.tasks.filter((t) => canSee(db, u, t))
    const visible = new Set(tasks.map((t) => t.id))
    const related = (p: Profile) =>
      isAdmin(u) || p.id === u.id || p.role === 'admin' || supervises(db, u.id, p.id) || supervises(db, p.id, u.id)
    return {
      profiles: db.profiles.filter(related),
      tasks,
      comments: db.comments.filter((c) => visible.has(c.task_id)),
      reads: db.reads.filter((r) => visible.has(r.task_id) && (isAdmin(u) || r.user_id === u.id)),
      links: db.links.filter((l) => isAdmin(u) || l.supervisor_id === u.id || l.employee_id === u.id),
    }
  },

  subscribe(cb) {
    const onStorage = (e: StorageEvent) => {
      if (e.key === DB_KEY) cb()
    }
    window.addEventListener('storage', onStorage)
    localListeners.add(cb)
    return () => {
      window.removeEventListener('storage', onStorage)
      localListeners.delete(cb)
    }
  },

  async createTasks(input, assigneeIds) {
    const db = readDb()
    const u = me(db)
    for (const a of assigneeIds) {
      if (!canManage(db, u, a)) throw new Error('You can only assign tasks to people you manage')
    }
    const batch_id = assigneeIds.length > 1 ? uid() : null
    const now = iso()
    for (const assignee_id of assigneeIds) {
      const id = uid()
      db.tasks.push({
        ...input,
        id,
        batch_id,
        assignee_id,
        created_by: u.id,
        status: 'not_started',
        window_start: now,
        status_note: null,
        completed_at: null,
        archived_at: null,
        created_at: now,
        updated_at: now,
      })
      audit(db, u.id, 'task.insert', 'tasks', id, { title: input.title, assignee_id })
    }
    writeDb(db)
  },

  async updateTask(id, patch) {
    const db = readDb()
    const u = me(db)
    const t = db.tasks.find((x) => x.id === id)
    if (!t || !canSee(db, u, t)) throw new Error('Task not found')
    // Mirrors public.task_guard(): details need an admin, or a supervisor for both old and new assignee.
    const canEditDetails = isAdmin(u) || (supervises(db, u.id, t.assignee_id) && supervises(db, u.id, (patch.assignee_id ?? t.assignee_id) as string))
    const staffAllowed = new Set(['status', 'status_note'])
    if (!canEditDetails) {
      for (const k of Object.keys(patch)) {
        if (!staffAllowed.has(k) && patch[k as keyof TaskPatch] !== t[k as keyof Task]) {
          throw new Error('Only an admin or the employee’s supervisor can change task details')
        }
      }
    }
    const before = { ...t }
    Object.assign(t, patch)
    if (t.due_at !== before.due_at) t.window_start = iso()
    if (t.status === 'completed' && before.status !== 'completed') t.completed_at = iso()
    else if (t.status !== 'completed') t.completed_at = null
    t.updated_at = iso()
    // Mirrors public.task_log_status()
    const noteChanged = t.status_note !== before.status_note && (t.status_note ?? '').trim() !== ''
    if (t.status !== before.status || noteChanged) {
      const cid = uid()
      db.comments.push({
        id: cid,
        task_id: t.id,
        author_id: u.id,
        body: noteChanged ? (t.status_note ?? '').trim() : '',
        kind: 'status',
        status: t.status,
        created_at: iso(),
      })
    }
    audit(db, u.id, 'task.update', 'tasks', t.id, diff(before, t))
    writeDb(db)
  },

  async addComment(taskId, body) {
    const db = readDb()
    const u = me(db)
    const t = db.tasks.find((x) => x.id === taskId)
    if (!t || !canSee(db, u, t)) throw new Error('Task not found')
    if (!body.trim()) throw new Error('Comment is empty')
    const cid = uid()
    db.comments.push({ id: cid, task_id: taskId, author_id: u.id, body: body.trim().slice(0, 2000), kind: 'comment', status: null, created_at: iso() })
    audit(db, u.id, 'comments.insert', 'task_comments', cid, { task_id: taskId })
    writeDb(db)
  },

  async markRead(taskId) {
    const db = readDb()
    const u = me(db)
    const t = db.tasks.find((x) => x.id === taskId)
    if (!t || !canSee(db, u, t)) return
    const r = db.reads.find((x) => x.task_id === taskId && x.user_id === u.id)
    if (r) r.last_read_at = iso()
    else db.reads.push({ task_id: taskId, user_id: u.id, last_read_at: iso() })
    writeDb(db)
  },

  async deleteTask(id) {
    const db = readDb()
    const u = requireAdmin(db)
    const t = db.tasks.find((x) => x.id === id)
    audit(db, u.id, 'tasks.delete', 'tasks', id, { title: t?.title ?? null })
    db.tasks = db.tasks.filter((x) => x.id !== id)
    db.comments = db.comments.filter((c) => c.task_id !== id)
    db.reads = db.reads.filter((r) => r.task_id !== id)
    writeDb(db)
  },

  async deleteComment(id) {
    const db = readDb()
    const u = requireAdmin(db)
    audit(db, u.id, 'comments.delete', 'task_comments', id)
    db.comments = db.comments.filter((c) => c.id !== id)
    writeDb(db)
  },

  async adminCreateUser(input: NewUserInput) {
    const db = readDb()
    const u = requireAdmin(db)
    const email = input.email.trim().toLowerCase()
    if (db.profiles.some((p) => p.email?.toLowerCase() === email)) throw new Error('An account with that email already exists.')
    const id = uid()
    db.profiles.push({
      id,
      email,
      full_name: input.full_name,
      role: 'staff',
      job_title: input.job_title,
      active: true,
      must_change_password: true,
    })
    audit(db, u.id, 'user.create', 'profiles', id, { email, role: 'staff' })
    writeDb(db)
  },

  async adminUpdateUser(id, patch) {
    const db = readDb()
    const u = requireAdmin(db)
    const p = db.profiles.find((x) => x.id === id)
    if (!p) throw new Error('Person not found.')
    if (id === u.id && patch.active === false) throw new Error('You cannot deactivate your own account.')
    if (p.role === 'admin' && p.active !== false && patch.active === false) {
      const others = db.profiles.filter((x) => x.role === 'admin' && x.active !== false && x.id !== id).length
      if (others === 0) throw new Error('There must always be at least one active admin.')
    }
    const before = { ...p }
    Object.assign(p, patch)
    audit(db, u.id, 'profiles.update', 'profiles', id, diff(before, p))
    writeDb(db)
  },

  async adminDeleteUser(id) {
    const db = readDb()
    const u = requireAdmin(db)
    if (id === u.id) throw new Error('You cannot delete your own account.')
    const p = db.profiles.find((x) => x.id === id)
    if (!p) throw new Error('Person not found.')
    const assigned = db.tasks.filter((t) => t.assignee_id === id).length
    if (assigned > 0) {
      throw new Error(`${assigned} task${assigned === 1 ? ' is' : 's are'} still assigned to this person. Reassign ${assigned === 1 ? 'it' : 'them'} first, or deactivate the account instead.`)
    }
    db.profiles = db.profiles.filter((x) => x.id !== id)
    db.comments = db.comments.filter((c) => c.author_id !== id)
    db.reads = db.reads.filter((r) => r.user_id !== id)
    db.links = db.links.filter((l) => l.supervisor_id !== id && l.employee_id !== id)
    audit(db, u.id, 'user.delete', 'profiles', id, { email: p.email, role: p.role })
    writeDb(db)
  },

  async adminSetRole(id, role, adminPassword) {
    const db = readDb()
    const u = requireAdmin(db)
    const p = db.profiles.find((x) => x.id === id)
    if (!p) throw new Error('Person not found.')
    if (p.role === role) return
    if (id === u.id && role !== 'admin') throw new Error('You cannot demote your own account. Ask another admin.')
    const demotion = RANK[role] < RANK[p.role]
    if (demotion || role === 'admin') {
      // Demo has no passwords to check. The form still requires one, to match the live rules.
      if (!adminPassword) throw new Error('Enter your admin password to confirm this change.')
    }
    if (role !== 'staff' && db.links.some((l) => l.employee_id === id)) {
      throw new Error('Remove this person’s supervisors before changing their role')
    }
    if (p.role === 'supervisor' && db.links.some((l) => l.supervisor_id === id)) {
      throw new Error('Unassign this supervisor’s staff before changing their role')
    }
    if (p.role === 'admin' && p.active !== false) {
      const others = db.profiles.filter((x) => x.role === 'admin' && x.active !== false && x.id !== id).length
      if (others === 0) throw new Error('There must always be at least one active admin.')
    }
    const from = p.role
    p.role = role
    audit(db, u.id, 'profiles.update', 'profiles', id, { role: { from, to: role } })
    if (demotion || role === 'admin') audit(db, u.id, 'role.confirmed_with_password', 'profiles', id, { from, to: role })
    writeDb(db)
  },

  async adminSetSupervisees(supervisorId, staffIds) {
    const db = readDb()
    const u = requireAdmin(db)
    const sup = db.profiles.find((x) => x.id === supervisorId)
    if (!sup || sup.role !== 'supervisor') throw new Error('Only a person with the supervisor role can supervise others')
    for (const sid of staffIds) {
      const s = db.profiles.find((x) => x.id === sid)
      if (!s || s.role !== 'staff') throw new Error('Only staff can be assigned to a supervisor')
    }
    const wanted = new Set(staffIds)
    for (const l of db.links.filter((l) => l.supervisor_id === supervisorId && !wanted.has(l.employee_id))) {
      audit(db, u.id, 'task_supervisors.delete', 'task_supervisors', `${l.supervisor_id}:${l.employee_id}`)
    }
    db.links = db.links.filter((l) => l.supervisor_id !== supervisorId || wanted.has(l.employee_id))
    for (const sid of wanted) {
      if (!supervises(db, supervisorId, sid)) {
        db.links.push({ supervisor_id: supervisorId, employee_id: sid })
        audit(db, u.id, 'task_supervisors.insert', 'task_supervisors', `${supervisorId}:${sid}`)
      }
    }
    writeDb(db)
  },

  async adminActivity(limit = 500) {
    const db = readDb()
    requireAdmin(db)
    return [...db.audit].reverse().slice(0, limit)
  },

  async adminVerifyActivity() {
    throw new Error('The integrity check runs on the live database. Demo mode does not hash the log.')
  },
}

/** Field-by-field changes, in the same shape the database stores. Ignores timestamps. */
function diff(before: object, after: object): Record<string, unknown> {
  const b = before as Record<string, unknown>
  const a = after as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(a)) {
    if (k === 'updated_at' || k === 'window_start' || k === 'completed_at') continue
    if (JSON.stringify(b[k]) !== JSON.stringify(a[k])) out[k] = { from: b[k] ?? null, to: a[k] ?? null }
  }
  return out
}
