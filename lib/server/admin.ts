// lib/server/admin.ts — SERVER ONLY. Never import this from a client component.
// Verifies that the caller is an active admin, then returns a service-role client.
// The service-role key bypasses RLS, so every route using it MUST call requireAdmin first.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const OPTS = { auth: { persistSession: false, autoRefreshToken: false } }

export function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, OPTS)
}

export type AdminContext = { actorId: string; actorEmail: string; db: SupabaseClient }
type Denied = { error: Response }

/** Returns the admin's id, email and a service client, or a ready-made error Response. */
export async function requireAdmin(req: Request): Promise<AdminContext | Denied> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const db = serviceClient()
  if (!url || !anonKey || !db) {
    return { error: Response.json({ error: 'Server is missing Supabase configuration' }, { status: 500 }) }
  }

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!token) return { error: Response.json({ error: 'Not signed in' }, { status: 401 }) }

  // Ask Supabase Auth who this token belongs to (server-side check, not just a decode).
  const anon = createClient(url, anonKey, OPTS)
  const { data: userData, error: userErr } = await anon.auth.getUser(token)
  if (userErr || !userData.user) {
    return { error: Response.json({ error: 'Session expired. Sign in again.' }, { status: 401 }) }
  }

  const { data: profile } = await db.from('profiles').select('role, active').eq('id', userData.user.id).single()
  if (!profile || profile.role !== 'admin' || profile.active === false) {
    return { error: Response.json({ error: 'Admins only' }, { status: 403 }) }
  }
  return { actorId: userData.user.id, actorEmail: userData.user.email ?? '', db }
}

/**
 * Re-checks the admin's own password with Supabase Auth. Used before any demotion
 * or promotion to admin. The sign-in session created here is discarded (never stored).
 */
export async function verifyAdminPassword(email: string, password: string, expectedId: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey || !email || !password) return false
  const anon = createClient(url, anonKey, OPTS)
  const { data, error } = await anon.auth.signInWithPassword({ email, password })
  if (error || !data.user) return false
  return data.user.id === expectedId
}

/** Writes one event to the activity log, as the given admin. */
export async function logAdminEvent(
  db: SupabaseClient,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  const { error } = await db.rpc('task_admin_log', {
    p_actor: actorId,
    p_action: action,
    p_ttype: targetType,
    p_tid: targetId,
    p_details: details,
  })
  if (error) throw new Error(`Could not record the activity: ${error.message}`)
}
