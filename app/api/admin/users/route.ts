// POST /api/admin/users — admin creates a login. The account is ALWAYS created as
// staff; any role in the request is ignored. The person must change the
// temporary password at first sign-in.
// Server-only: uses SUPABASE_SERVICE_ROLE_KEY after requireAdmin() passes.
import { logAdminEvent, requireAdmin } from '@/lib/server/admin'
import { validateNewUser } from '@/lib/userRules'

export async function POST(req: Request) {
  const ctx = await requireAdmin(req)
  if ('error' in ctx) return ctx.error

  const parsed = validateNewUser(await req.json().catch(() => null))
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 })
  const { email, password, full_name, job_title } = parsed.value

  const { data, error } = await ctx.db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
  })
  if (error || !data.user) {
    const msg = error?.message ?? 'Could not create the account.'
    const exists = /already|registered|exists/i.test(msg)
    return Response.json({ error: exists ? 'An account with that email already exists.' : msg }, { status: exists ? 409 : 400 })
  }

  // Role is fixed here on the server. Upsert so the profile exists even if the sign-up trigger didn't run.
  const { error: pErr } = await ctx.db.from('profiles').upsert({
    id: data.user.id,
    email,
    full_name,
    job_title,
    role: 'staff',
    active: true,
    must_change_password: true,
  })
  if (pErr) {
    return Response.json({ error: `Account created but profile failed: ${pErr.message}` }, { status: 500 })
  }

  await logAdminEvent(ctx.db, ctx.actorId, 'user.create', 'profiles', data.user.id, { email, role: 'staff' })
  return Response.json({ id: data.user.id }, { status: 201 })
}
