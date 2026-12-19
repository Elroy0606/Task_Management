// PATCH  /api/admin/users/:id — change name, job title, or active status. (Role: see ./role)
// DELETE /api/admin/users/:id — remove the login and profile (only if nothing is assigned to them).
// Server-only: uses SUPABASE_SERVICE_ROLE_KEY after requireAdmin() passes.
import { logAdminEvent, requireAdmin } from '@/lib/server/admin'
import { isUuid, validateUserPatch } from '@/lib/userRules'

type Params = { params: Promise<{ id: string }> }

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params
  if (!isUuid(id)) return Response.json({ error: 'Invalid person.' }, { status: 400 })
  const ctx = await requireAdmin(req)
  if ('error' in ctx) return ctx.error

  const parsed = validateUserPatch(await req.json().catch(() => null))
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 })
  const patch = parsed.value

  // The database re-checks self-deactivation and the last-admin rule in the same call.
  const { error } = await ctx.db.rpc('task_admin_update_profile', {
    p_actor: ctx.actorId,
    p_target: id,
    p_patch: patch,
  })
  if (error) return Response.json({ error: error.message }, { status: 400 })

  // Deactivate = ban the login so no new sign-ins are possible. Tokens already
  // issued stay valid until they expire (about an hour by default).
  if (patch.active !== undefined) {
    const { error: banErr } = await ctx.db.auth.admin.updateUserById(id, {
      ban_duration: patch.active ? 'none' : '876000h',
    })
    if (banErr) return Response.json({ error: banErr.message }, { status: 400 })
  }
  return Response.json({ ok: true })
}

export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params
  if (!isUuid(id)) return Response.json({ error: 'Invalid person.' }, { status: 400 })
  const ctx = await requireAdmin(req)
  if ('error' in ctx) return ctx.error

  if (id === ctx.actorId) {
    return Response.json({ error: 'You cannot delete your own account.' }, { status: 400 })
  }

  const { data: target } = await ctx.db.from('profiles').select('role, active, email').eq('id', id).single()
  if (!target) return Response.json({ error: 'Person not found.' }, { status: 404 })
  if (target.role === 'admin' && target.active) {
    const { count } = await ctx.db
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin')
      .eq('active', true)
      .neq('id', id)
    if (!count) return Response.json({ error: 'There must always be at least one active admin.' }, { status: 400 })
  }

  // Refuse while anything is assigned, so no tasks disappear by accident.
  const { count: assigned } = await ctx.db.from('tasks').select('id', { count: 'exact', head: true }).eq('assignee_id', id)
  if (assigned && assigned > 0) {
    return Response.json(
      { error: `${assigned} task${assigned === 1 ? ' is' : 's are'} still assigned to this person. Reassign ${assigned === 1 ? 'it' : 'them'} first, or deactivate the account instead.` },
      { status: 409 },
    )
  }

  const { error } = await ctx.db.auth.admin.deleteUser(id)
  if (error) return Response.json({ error: error.message }, { status: 400 })

  // Their profile, comments and supervisor links are removed by cascade; each removal is recorded by the database.
  await logAdminEvent(ctx.db, ctx.actorId, 'user.delete', 'profiles', id, { email: target.email, role: target.role })
  return Response.json({ ok: true })
}
