'use client'
import { useState } from 'react'
import { repo } from '@/lib/repo'
import { useStore } from '@/lib/store'
import type { Profile, Role } from '@/lib/types'
import { MIN_PASSWORD } from '@/lib/userRules'
import { Avatar } from './Badges'
import Icon from './Icon'
import Sheet from './Sheet'
import { Spinner } from './TaskDetailSheet'

const inputCls =
  'w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-3 text-base font-medium text-slate-900 focus:border-orange-500 focus:outline-none placeholder:text-slate-400'

const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', supervisor: 'Supervisor', staff: 'Staff' }

/** Readable, no look-alike characters. Used for the one-time temporary password. */
function generatePassword(len = 14) {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(len))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

export default function StaffManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profiles, tasks, links, user } = useStore()
  const sorted = [...profiles].sort(
    (a, b) => Number(a.active === false) - Number(b.active === false) || (a.full_name ?? '').localeCompare(b.full_name ?? ''),
  )
  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.full_name ?? 'Unknown'

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="lg"
      title={
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-orange-600">Admin</p>
          <h2 className="text-xl font-black text-slate-900">Team & Access</h2>
        </div>
      }
    >
      <div className="space-y-6">
        <AddPersonForm />

        <section>
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-600 mb-2">
            Everyone <span className="text-slate-400">({profiles.length})</span>
          </h3>
          <ul className="space-y-2">
            {sorted.map((p) => (
              <PersonRow
                key={p.id}
                person={p}
                isSelf={p.id === user?.id}
                assigned={tasks.filter((t) => t.assignee_id === p.id).length}
                supervisorNames={links.filter((l) => l.employee_id === p.id).map((l) => nameOf(l.supervisor_id))}
                staffCount={links.filter((l) => l.supervisor_id === p.id).length}
                staffOptions={profiles.filter((x) => x.role === 'staff' && x.active !== false)}
                currentStaffIds={links.filter((l) => l.supervisor_id === p.id).map((l) => l.employee_id)}
              />
            ))}
          </ul>
        </section>

        <div className="text-xs text-slate-500 space-y-1">
          <p>
            <b>Staff</b> see their own tasks. <b>Supervisors</b> manage only the staff assigned to them. <b>Admins</b> manage everything.
          </p>
          <p>
            New accounts are always staff. Changing a role to supervisor needs no password. Any demotion, or a promotion to admin, needs your admin password, and is checked on the server.
          </p>
          <p>
            Deactivated people can&apos;t sign in. Delete is only offered once nothing is assigned to them.
          </p>
        </div>
      </div>
    </Sheet>
  )
}

function AddPersonForm() {
  const { run } = useStore()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [title, setTitle] = useState('')
  const [password, setPassword] = useState(() => generatePassword())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setError(null)
    if (!name.trim()) return setError('Enter the person’s name.')
    if (!email.trim()) return setError('Enter their work email.')
    if (password.length < MIN_PASSWORD) return setError(`Temporary password must be at least ${MIN_PASSWORD} characters.`)
    setSaving(true)
    const ok = await run(`Added ${name.trim()}`, () =>
      repo.adminCreateUser({ email, password, full_name: name, job_title: title.trim() || null }),
    )
    setSaving(false)
    if (ok) {
      setName('')
      setEmail('')
      setTitle('')
      setPassword(generatePassword())
      setOpen(false)
    } else {
      setError('Could not add this person. See the message at the bottom of the screen.')
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full min-h-12 rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 text-white font-black uppercase tracking-[0.15em] text-xs shadow-md border-b-4 border-orange-800 flex items-center justify-center gap-2 active:scale-[0.98]"
      >
        <Icon name="userPlus" className="w-5 h-5" /> Add a person
      </button>
    )
  }

  return (
    <section className="rounded-2xl bg-white border border-orange-200 p-4 space-y-3">
      <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-600">New account (created as staff)</h3>
      <Field label="Full name">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className={inputCls} placeholder="e.g. Ravi Patil" autoFocus />
      </Field>
      <Field label="Work email">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} className={inputCls} placeholder="name@celsunecoenergy.com" />
      </Field>
      <Field label="Job title (optional)">
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className={inputCls} placeholder="e.g. Site Technician" />
      </Field>
      <Field label="Temporary password">
        <div className="flex gap-2">
          <input value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputCls} font-mono`} />
          <button type="button" onClick={() => setPassword(generatePassword())} className="min-h-11 px-3 rounded-xl border-2 border-slate-200 bg-white text-xs font-black text-slate-700 shrink-0">
            New
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">They must choose their own password at first sign-in. Share this one through a secure channel.</p>
      </Field>
      {error && (
        <p role="alert" className="text-sm font-bold text-red-700 flex items-center gap-1.5">
          <Icon name="alert" /> {error}
        </p>
      )}
      <div className="flex gap-2">
        <button onClick={() => setOpen(false)} className="min-h-12 px-4 rounded-2xl border-2 border-slate-200 bg-white font-black text-slate-700">
          Cancel
        </button>
        <button
          onClick={submit}
          disabled={saving}
          className="flex-1 min-h-12 rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 text-white font-black uppercase tracking-[0.15em] text-xs flex items-center justify-center gap-2 disabled:opacity-60 active:scale-[0.98]"
        >
          {saving ? <Spinner /> : <Icon name="userPlus" className="w-5 h-5" />} Create account
        </button>
      </div>
    </section>
  )
}

type PersonRowProps = {
  person: Profile
  isSelf: boolean
  assigned: number
  supervisorNames: string[]
  staffCount: number
  staffOptions: Profile[]
  currentStaffIds: string[]
}

function PersonRow({ person, isSelf, assigned, supervisorNames, staffCount, staffOptions, currentStaffIds }: PersonRowProps) {
  const { run } = useStore()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(person.full_name ?? '')
  const [title, setTitle] = useState(person.job_title ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [busy, setBusy] = useState(false)
  const label = person.full_name ?? person.email ?? 'Unnamed'
  const inactive = person.active === false

  async function act(okText: string, fn: () => Promise<void>) {
    setBusy(true)
    await run(okText, fn)
    setBusy(false)
  }

  async function save() {
    if (!name.trim()) return
    const ok = await run('Saved', () => repo.adminUpdateUser(person.id, { full_name: name.trim(), job_title: title.trim() || null }))
    if (ok) setEditing(false)
  }

  return (
    <li className={`rounded-2xl border-2 bg-white p-3 ${inactive ? 'border-slate-200 opacity-70' : 'border-orange-100'}`}>
      <div className="flex items-center gap-3 min-w-0">
        <Avatar name={person.full_name} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-black text-slate-900 truncate">
            {label} {isSelf && <span className="text-[11px] font-bold text-slate-500">(you)</span>}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {person.job_title || 'No title'} · {person.email}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${person.role === 'admin' ? 'bg-orange-600 text-white' : person.role === 'supervisor' ? 'bg-amber-200 text-amber-900' : 'bg-slate-200 text-slate-700'}`}>
              {ROLE_LABEL[person.role]}
            </span>
            {person.must_change_password && <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">Must change password</span>}
            {inactive && <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-red-100 text-red-700">Deactivated</span>}
            {assigned > 0 && <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{assigned} assigned</span>}
            {person.role === 'supervisor' && <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{staffCount} staff</span>}
          </div>
          {supervisorNames.length > 0 && <p className="mt-1 text-xs text-slate-500">Supervised by {supervisorNames.join(', ')}</p>}
        </div>
      </div>

      {editing && (
        <div className="mt-3 space-y-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className={inputCls} aria-label="Full name" />
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className={inputCls} aria-label="Job title" placeholder="Job title" />
          <div className="flex gap-2">
            <button onClick={() => setEditing(false)} className="min-h-11 px-4 rounded-xl border-2 border-slate-200 font-black text-slate-700">
              Cancel
            </button>
            <button onClick={save} disabled={busy} className="flex-1 min-h-11 rounded-xl bg-orange-600 text-white font-black disabled:opacity-60">
              Save
            </button>
          </div>
        </div>
      )}

      {!editing && !assigning && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => setEditing(true)} className="min-h-11 px-3 rounded-xl border-2 border-slate-200 bg-white text-xs font-black text-slate-700 flex items-center gap-1.5">
            <Icon name="edit" className="w-4 h-4" /> Edit
          </button>

          {person.role === 'supervisor' && (
            <button onClick={() => setAssigning(true)} className="min-h-11 px-3 rounded-xl border-2 border-amber-300 bg-amber-50 text-xs font-black text-amber-900 flex items-center gap-1.5">
              <Icon name="users" className="w-4 h-4" /> Manage staff
            </button>
          )}

          {!isSelf && !inactive && person.role === 'staff' && (
            <RoleButton person={person} to="supervisor" needsPassword={false} />
          )}
          {!isSelf && !inactive && person.role !== 'admin' && <RoleButton person={person} to="admin" needsPassword />}
          {!isSelf && !inactive && person.role === 'supervisor' && <RoleButton person={person} to="staff" needsPassword />}
          {!isSelf && !inactive && person.role === 'admin' && <RoleButton person={person} to="supervisor" needsPassword />}
          {!isSelf && !inactive && person.role === 'admin' && <RoleButton person={person} to="staff" needsPassword />}

          {!isSelf &&
            (inactive ? (
              <button onClick={() => act(`${label} reactivated`, () => repo.adminUpdateUser(person.id, { active: true }))} disabled={busy} className="min-h-11 px-3 rounded-xl border-2 border-slate-200 bg-white text-xs font-black text-slate-700 flex items-center gap-1.5 disabled:opacity-60">
                <Icon name="check" className="w-4 h-4" /> Reactivate
              </button>
            ) : (
              <button onClick={() => act(`${label} deactivated`, () => repo.adminUpdateUser(person.id, { active: false }))} disabled={busy} className="min-h-11 px-3 rounded-xl border-2 border-slate-200 bg-white text-xs font-black text-slate-700 flex items-center gap-1.5 disabled:opacity-60">
                <Icon name="ban" className="w-4 h-4" /> Deactivate
              </button>
            ))}

          {!isSelf && (
            <button
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true)
                setConfirmDelete(false)
                act(`${label} deleted`, () => repo.adminDeleteUser(person.id))
              }}
              disabled={busy || assigned > 0}
              title={assigned > 0 ? `Reassign their ${assigned} task${assigned === 1 ? '' : 's'} first` : 'Delete this account'}
              className={`min-h-11 px-3 rounded-xl text-xs font-black flex items-center gap-1.5 disabled:opacity-40 ${confirmDelete ? 'bg-red-600 text-white' : 'border-2 border-red-200 bg-white text-red-700'}`}
            >
              <Icon name="trash" className="w-4 h-4" /> {confirmDelete ? 'Tap again to delete' : 'Delete'}
            </button>
          )}
        </div>
      )}

      {assigning && (
        <StaffAssignment
          supervisor={person}
          options={staffOptions}
          initial={currentStaffIds}
          onDone={() => setAssigning(false)}
        />
      )}
    </li>
  )
}

/** One role change. Promotions to supervisor are direct; anything else asks for the admin's password. */
function RoleButton({ person, to, needsPassword }: { person: Profile; to: Role; needsPassword: boolean }) {
  const { run } = useStore()
  const [askPw, setAskPw] = useState(false)
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const label = person.full_name ?? person.email ?? 'This person'
  const text = to === 'admin' ? 'Make admin' : to === 'supervisor' ? 'Make supervisor' : 'Make staff'

  async function go(password?: string) {
    setBusy(true)
    await run(`${label} is now ${ROLE_LABEL[to]}`, () => repo.adminSetRole(person.id, to, password))
    setBusy(false)
    setPw('')
    setAskPw(false)
  }

  if (!needsPassword) {
    return (
      <button onClick={() => go()} disabled={busy} className="min-h-11 px-3 rounded-xl border-2 border-orange-200 bg-white text-xs font-black text-orange-800 flex items-center gap-1.5 disabled:opacity-60">
        <Icon name="tick" className="w-4 h-4" /> {text}
      </button>
    )
  }

  if (!askPw) {
    return (
      <button onClick={() => setAskPw(true)} className="min-h-11 px-3 rounded-xl border-2 border-orange-200 bg-white text-xs font-black text-orange-800 flex items-center gap-1.5">
        <Icon name="lock" className="w-4 h-4" /> {text}…
      </button>
    )
  }

  return (
    <form
      className="w-full rounded-xl bg-orange-50 border border-orange-200 p-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (pw) go(pw)
      }}
    >
      <p className="text-xs font-bold text-slate-700">
        Enter <b>your</b> admin password to {to === 'admin' ? 'make' : 'change'} {label} {to === 'admin' ? 'an admin' : `${ROLE_LABEL[to].toLowerCase()}`}.
      </p>
      <input
        type="password"
        autoComplete="current-password"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        className={inputCls}
        aria-label="Your admin password"
        autoFocus
      />
      <div className="flex gap-2">
        <button type="button" onClick={() => { setAskPw(false); setPw('') }} className="min-h-11 px-4 rounded-xl border-2 border-slate-200 bg-white text-xs font-black text-slate-700">
          Cancel
        </button>
        <button type="submit" disabled={!pw || busy} className="flex-1 min-h-11 rounded-xl bg-orange-600 text-white text-xs font-black disabled:opacity-60 flex items-center justify-center gap-2">
          {busy && <Spinner />} Confirm {ROLE_LABEL[to]}
        </button>
      </div>
    </form>
  )
}

/** Tick the staff a supervisor manages. Replaces the whole list on save. */
function StaffAssignment({ supervisor, options, initial, onDone }: { supervisor: Profile; options: Profile[]; initial: string[]; onDone: () => void }) {
  const { run } = useStore()
  const [picked, setPicked] = useState<Set<string>>(new Set(initial))
  const [busy, setBusy] = useState(false)

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  async function save() {
    setBusy(true)
    const ok = await run(`Updated ${supervisor.full_name ?? 'supervisor'}’s staff`, () => repo.adminSetSupervisees(supervisor.id, [...picked]))
    setBusy(false)
    if (ok) onDone()
  }

  return (
    <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2">
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-900">Staff {supervisor.full_name?.split(' ')[0]} can manage</p>
      {options.length === 0 && <p className="text-xs text-slate-600">No active staff accounts yet.</p>}
      <ul className="space-y-1">
        {options.map((s) => (
          <li key={s.id}>
            <label className="flex items-center gap-2 min-h-11 px-2 rounded-lg bg-white border border-amber-100 cursor-pointer">
              <input type="checkbox" className="w-5 h-5 accent-orange-600" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
              <span className="text-sm font-bold text-slate-800 truncate">{s.full_name ?? s.email}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button onClick={onDone} className="min-h-11 px-4 rounded-xl border-2 border-slate-200 bg-white text-xs font-black text-slate-700">
          Cancel
        </button>
        <button onClick={save} disabled={busy} className="flex-1 min-h-11 rounded-xl bg-orange-600 text-white text-xs font-black disabled:opacity-60 flex items-center justify-center gap-2">
          {busy && <Spinner />} Save ({picked.size})
        </button>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-orange-600 mb-1.5">{label}</span>
      {children}
    </div>
  )
}
