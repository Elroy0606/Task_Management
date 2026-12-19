'use client'
// Read-only activity log (admins only). Entries cannot be edited or deleted by
// anyone, and the integrity check recomputes the hash chain on the database.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { repo } from '@/lib/repo'
import { useStore } from '@/lib/store'
import { fmtWhen } from '@/lib/time'
import type { AuditCheck, AuditEntry } from '@/lib/types'
import Icon from './Icon'
import Sheet from './Sheet'
import { Spinner } from './TaskDetailSheet'

const LABELS: Record<string, string> = {
  'tasks.insert': 'Created a task',
  'tasks.update': 'Changed a task',
  'tasks.delete': 'Deleted a task',
  'task.insert': 'Created a task',
  'task.update': 'Changed a task',
  'comments.insert': 'Posted a comment',
  'task_comments.insert': 'Posted a comment',
  'comments.delete': 'Deleted a comment',
  'task_comments.delete': 'Deleted a comment',
  'task_comments.insert_status': 'Changed status',
  'profiles.update': 'Changed a profile',
  'profiles.insert': 'New profile created',
  'profiles.delete': 'Profile deleted',
  'user.create': 'Created an account',
  'user.delete': 'Deleted an account',
  'role.confirmed_with_password': 'Confirmed a role change with password',
  'auth.password_check_failed': 'Failed password check',
  'task_supervisors.insert': 'Assigned staff to a supervisor',
  'task_supervisors.delete': 'Removed staff from a supervisor',
}

const FILTERS: { id: string; label: string; match: (a: string) => boolean }[] = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'tasks', label: 'Tasks', match: (a) => a.startsWith('task') },
  { id: 'comments', label: 'Comments', match: (a) => a.includes('comment') },
  { id: 'people', label: 'People & roles', match: (a) => a.startsWith('profiles') || a.startsWith('user') || a.startsWith('role') || a.startsWith('auth') },
  { id: 'links', label: 'Supervision', match: (a) => a.startsWith('task_supervisors') },
]

export default function ActivityPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profiles, toast } = useStore()
  const [rows, setRows] = useState<AuditEntry[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState('all')
  const [check, setCheck] = useState<AuditCheck | null>(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nameOf = useCallback(
    (id: string | null) => {
      if (!id) return 'System (automatic)'
      const p = profiles.find((x) => x.id === id)
      return p ? p.full_name ?? p.email ?? 'Unknown' : 'Removed account'
    },
    [profiles],
  )

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await repo.adminActivity(500))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- load when opened
      load()
    }
  }, [open, load])

  async function verify() {
    setChecking(true)
    try {
      const result = await repo.adminVerifyActivity()
      setCheck(result)
      toast(result.ok ? 'ok' : 'error', result.ok ? `Log intact: ${result.rows_checked} entries verified` : `Tampering detected at entry #${result.first_bad_seq}`)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setChecking(false)
    }
  }

  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0]
    return (rows ?? []).filter((r) => f.match(r.action))
  }, [rows, filter])

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="lg"
      title={
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-orange-600">Admin only</p>
          <h2 className="text-xl font-black text-slate-900">Activity log</h2>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl bg-white border border-orange-200 p-3 space-y-2">
          <p className="text-xs text-slate-600">
            Every task, comment, role and supervision change is recorded by the database itself. Entries cannot be edited or deleted, and each one is linked to the one before it by a hash.
          </p>
          <div className="flex items-center gap-2">
            <button onClick={verify} disabled={checking} className="min-h-11 px-4 rounded-xl bg-slate-800 text-white text-xs font-black flex items-center gap-2 disabled:opacity-60">
              {checking ? <Spinner /> : <Icon name="lock" className="w-4 h-4" />} Verify the log
            </button>
            {check && (
              <span className={`text-xs font-black ${check.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                {check.ok ? `✓ Intact (${check.rows_checked} entries)` : `✗ Changed at entry #${check.first_bad_seq}`}
              </span>
            )}
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`shrink-0 min-h-10 px-3 rounded-full text-xs font-black border-2 ${filter === f.id ? 'bg-orange-600 border-orange-600 text-white' : 'bg-white border-orange-200 text-slate-600'}`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="text-sm font-bold text-red-700">
            {error}
          </p>
        )}
        {loading && <p className="text-sm text-slate-500">Loading…</p>}
        {!loading && rows && shown.length === 0 && <p className="text-sm text-slate-500">Nothing recorded yet.</p>}

        <ol className="space-y-2">
          {shown.map((r) => (
            <li key={r.seq} className="rounded-xl bg-white border border-orange-100 p-3">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-[10px] font-black text-slate-400">#{r.seq}</span>
                <span className="font-black text-slate-900 text-sm">{LABELS[r.action] ?? r.action}</span>
                <span className="text-xs text-slate-500">by {nameOf(r.actor_id)}</span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{fmtWhen(new Date(r.occurred_at), new Date())}</p>
              <Details entry={r} nameOf={nameOf} />
            </li>
          ))}
        </ol>
      </div>
    </Sheet>
  )
}

/** Human-readable summary of what changed. Falls back to the raw fields. */
function Details({ entry, nameOf }: { entry: AuditEntry; nameOf: (id: string | null) => string }) {
  const d = entry.details ?? {}
  const rows: string[] = []
  for (const [key, value] of Object.entries(d)) {
    if (value && typeof value === 'object' && 'from' in (value as object) && 'to' in (value as object)) {
      const v = value as { from: unknown; to: unknown }
      rows.push(`${key}: ${show(v.from)} → ${show(v.to)}`)
    } else if (key === 'assignee_id' && typeof value === 'string') {
      rows.push(`assigned to ${nameOf(value)}`)
    } else if (key === 'title' || key === 'email' || key === 'role' || key === 'reason' || key === 'from' || key === 'to') {
      rows.push(`${key}: ${show(value)}`)
    }
  }
  if (entry.target_type === 'task_supervisors') rows.push(`supervisor → ${nameOf(entry.target_id.split(':')[0])}, staff → ${nameOf(entry.target_id.split(':')[1])}`)
  if (rows.length === 0) return null
  return (
    <ul className="mt-1.5 space-y-0.5">
      {rows.map((r, i) => (
        <li key={i} className="text-xs text-slate-700 break-words">
          {r}
        </li>
      ))}
    </ul>
  )
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
