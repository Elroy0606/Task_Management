// PUT /api/admin/users/:id/assignments — set which staff a supervisor manages.
// Body: { staffIds: string[] }. The list replaces the current one. Each added or
// removed link is recorded in the activity log. The database checks that the
// supervisor really has the supervisor role and each person is staff.
import { requireAdmin } from '@/lib/server/admin'
import { isUuid, validateStaffIds } from '@/lib/userRules'

type Params = { params: Promise<{ id: string }> }

export async function PUT(req: Request, { params }: Params) {
  const { id } = await params
  if (!isUuid(id)) return Response.json({ error: 'Invalid person.' }, { status: 400 })
  const ctx = await requireAdmin(req)
  if ('error' in ctx) return ctx.error

  const body = (await req.json().catch(() => null)) as { staffIds?: unknown } | null
  const parsed = validateStaffIds(body?.staffIds ?? [])
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 })

  const { error } = await ctx.db.rpc('task_admin_set_links', {
    p_actor: ctx.actorId,
    p_supervisor: id,
    p_staff: parsed.ids,
  })
  if (error) return Response.json({ error: error.message }, { status: 400 })
  return Response.json({ ok: true, count: parsed.ids.length })
}
