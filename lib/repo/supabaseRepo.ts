// lib/repo/supabaseRepo.ts — production data layer.
// Uses only the public anon key + the user's JWT. Every query is filtered by the
// RLS policies in supabase/migrations, so a user physically cannot read rows they
// are not allowed to see, even by calling the REST API directly.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config'
import type { AuditCheck, AuditEntry, NewUserInput, Profile, Role, SessionUser, SupervisorLink, UserPatch } from '../types'
import type { Repo, Snapshot } from './types'

let client: SupabaseClient | null = null
function sb(): SupabaseClient {
  if (!client) client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  return client
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

/** Calls a server route with the signed-in user's token. The server re-checks the role. */
async function adminApi(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<void> {
  const { data } = await sb().auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Not signed in')
  const res = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`)
}

const PROFILE_COLUMNS = 'id, email, full_name, role, job_title, active, must_change_password'

export const supabaseRepo: Repo = {
  mode: 'supabase',

  async getSession() {
    const { data } = await sb().auth.getSession()
    const user = data.session?.user
    if (!user) return null
    const { data: profile, error } = await sb().from('profiles').select(PROFILE_COLUMNS).eq('id', user.id).single()
    if (error || !profile) {
      // Signed in but no profile row: treat as staff with no data rather than crash.
      return {
        id: user.id,
        email: user.email ?? null,
        full_name: user.email ?? null,
        role: 'staff',
        job_title: null,
        active: true,
        must_change_password: false,
      }
    }
    if (profile.active === false) {
      // Deactivated by an admin: end this session instead of showing the app.
      await sb().auth.signOut()
      return null
    }
    return profile as SessionUser
  },

  async signIn(email, password) {
    const { error } = await sb().auth.signInWithPassword({ email, password })
    fail(error)
  },

  async signOut() {
    await sb().auth.signOut()
  },

  onAuthChange(cb) {
    const { data } = sb().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') cb()
    })
    return () => data.subscription.unsubscribe()
  },

  async changeOwnPassword(newPassword) {
    const { error } = await sb().auth.updateUser({ password: newPassword })
    fail(error)
    const { error: flagErr } = await sb().rpc('task_password_changed')
    fail(flagErr)
  },

  async load(): Promise<Snapshot> {
    const db = sb()
    const [p, t, c, r, l] = await Promise.all([
      db.from('profiles').select(PROFILE_COLUMNS).order('full_name'),
      db.from('tasks').select('*').order('due_at', { ascending: true, nullsFirst: false }),
      db.from('task_comments').select('*').order('created_at', { ascending: true }),
      db.from('task_comment_reads').select('*'),
      db.from('task_supervisors').select('supervisor_id, employee_id'),
    ])
    fail(p.error)
    fail(t.error)
    fail(c.error)
    fail(r.error)
    fail(l.error)
    return {
      profiles: (p.data ?? []) as Profile[],
      tasks: t.data ?? [],
      comments: c.data ?? [],
      reads: r.data ?? [],
      links: (l.data ?? []) as SupervisorLink[],
    }
  },

  subscribe(cb) {
    const ch = sb()
      .channel('celsun-tasks')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, cb)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_comments' }, cb)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_comment_reads' }, cb)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_supervisors' }, cb)
      .subscribe()
    return () => {
      sb().removeChannel(ch)
    }
  },

  async createTasks(input, assigneeIds) {
    const batch_id = assigneeIds.length > 1 ? crypto.randomUUID() : null
    const rows = assigneeIds.map((assignee_id) => ({ ...input, assignee_id, batch_id }))
    const { error } = await sb().from('tasks').insert(rows)
    fail(error)
  },

  async updateTask(id, patch) {
    const { error } = await sb().from('tasks').update(patch).eq('id', id)
    fail(error)
  },

  async addComment(taskId, body) {
    const { data } = await sb().auth.getUser()
    const { error } = await sb()
      .from('task_comments')
      .insert({ task_id: taskId, body, author_id: data.user?.id, kind: 'comment' })
    fail(error)
  },

  async markRead(taskId) {
    const { data } = await sb().auth.getUser()
    if (!data.user) return
    const { error } = await sb()
      .from('task_comment_reads')
      .upsert({ task_id: taskId, user_id: data.user.id, last_read_at: new Date().toISOString() })
    fail(error)
  },

  // RLS: only admins can delete tasks and comments.
  async deleteTask(id) {
    const { error } = await sb().from('tasks').delete().eq('id', id)
    fail(error)
  },

  async deleteComment(id) {
    const { error } = await sb().from('task_comments').delete().eq('id', id)
    fail(error)
  },

  adminCreateUser: (input: NewUserInput) => adminApi('POST', '/api/admin/users', input),
  adminUpdateUser: (id: string, patch: UserPatch) => adminApi('PATCH', `/api/admin/users/${encodeURIComponent(id)}`, patch),
  adminDeleteUser: (id: string) => adminApi('DELETE', `/api/admin/users/${encodeURIComponent(id)}`),
  adminSetRole: (id: string, role: Role, adminPassword?: string) =>
    adminApi('POST', `/api/admin/users/${encodeURIComponent(id)}/role`, { role, adminPassword }),
  adminSetSupervisees: (supervisorId: string, staffIds: string[]) =>
    adminApi('PUT', `/api/admin/users/${encodeURIComponent(supervisorId)}/assignments`, { staffIds }),

  // RLS: the audit_log table is readable by admins only.
  async adminActivity(limit = 500): Promise<AuditEntry[]> {
    const { data, error } = await sb()
      .from('audit_log')
      .select('seq, occurred_at, actor_id, action, target_type, target_id, details')
      .order('seq', { ascending: false })
      .limit(limit)
    fail(error)
    return (data ?? []) as AuditEntry[]
  },

  async adminVerifyActivity(): Promise<AuditCheck> {
    const { data, error } = await sb().rpc('task_audit_verify')
    fail(error)
    const row = (data as AuditCheck[] | null)?.[0]
    if (!row) throw new Error('No result from the integrity check')
    return { ok: row.ok, rows_checked: Number(row.rows_checked), first_bad_seq: row.first_bad_seq == null ? null : Number(row.first_bad_seq) }
  },
}
