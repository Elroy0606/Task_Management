// POST /api/admin/users/:id/role — change someone's role.
//   • staff → supervisor: no password needed.
//   • any demotion, or any promotion to admin: the admin must re-enter their own
//     password. It is checked here on the server with Supabase Auth; nothing is
//     changed unless the check passes. Failed checks are recorded in the activity log.
// Body: { role: 'admin' | 'supervisor' | 'staff', adminPassword?: string }
import { logAdminEvent, requireAdmin, verifyAdminPassword } from '@/lib/server/admin'
import { isUuid, ROLE_RANK, validateRole } from '@/lib/userRules'

type Params = { params: Promise<{ id: string }> }

export async function POST(req: Request, { params }: Params) {
  const { id } = await params
  if (!isUuid(id)) return Response.json({ error: 'Invalid person.' }, { status: 400 })
  const ctx = await requireAdmin(req)
  if ('error' in ctx) return ctx.error

  const body = (await req.json().catch(() => null)) as { role?: unknown; adminPassword?: unknown } | null
  const newRole = validateRole(body?.role)
  if (!newRole) return Response.json({ error: 'Choose admin, supervisor or staff.' }, { status: 400 })
  const password = typeof body?.adminPassword === 'string' ? body.adminPassword : ''

  if (id === ctx.actorId && newRole !== 'admin') {
    return Response.json({ error: 'You cannot demote your own account. Ask another admin.' }, { status: 400 })
  }

  const { data: target } = await ctx.db.from('profiles').select('role, email').eq('id', id).single()
  if (!target) return Response.json({ error: 'Person not found.' }, { status: 404 })
  if (target.role === newRole) return Response.json({ ok: true, unchanged: true })

  const isDemotion = ROLE_RANK[newRole] < ROLE_RANK[target.role as keyof typeof ROLE_RANK]
  const isAdminPromotion = newRole === 'admin'
  const needsPassword = isDemotion || isAdminPromotion

  if (needsPassword) {
    if (!password) {
      return Response.json({ error: 'Enter your admin password to confirm this change.' }, { status: 400 })
    }
    const passwordOk = await verifyAdminPassword(ctx.actorEmail, password, ctx.actorId)
    if (!passwordOk) {
      await logAdminEvent(ctx.db, ctx.actorId, 'auth.password_check_failed', 'profiles', id, {
        reason: 'role change',
        from: target.role,
        to: newRole,
      })
      return Response.json({ error: 'That password is not correct.' }, { status: 403 })
    }
  }

  // The database re-checks the rules (supervisor links, last admin) and makes the change.
  const { error } = await ctx.db.rpc('task_admin_set_role', {
    p_actor: ctx.actorId,
    p_target: id,
    p_new_role: newRole,
  })
  if (error) return Response.json({ error: error.message }, { status: 400 })

  if (needsPassword) {
    await logAdminEvent(ctx.db, ctx.actorId, 'role.confirmed_with_password', 'profiles', id, {
      from: target.role,
      to: newRole,
    })
  }
  return Response.json({ ok: true })
}
