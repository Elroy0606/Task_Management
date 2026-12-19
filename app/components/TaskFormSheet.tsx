'use client'
import { useMemo, useState } from 'react'
import { useStore } from '@/lib/store'
import {
  APP_TZ_LABEL,
  eodOf,
  eodOfWeek,
  fmtWhen,
  fromInputValue,
  HOUR,
  toInputValue,
  todayAtInput,
  toTimeInputValue,
} from '@/lib/time'
import type { DeadlineKind, Task, TaskPriority } from '@/lib/types'
import { useNow } from '@/lib/useNow'
import { Avatar, PRIORITY_META, PRIORITY_ORDER } from './Badges'
import Icon from './Icon'
import Sheet from './Sheet'
import { Spinner } from './TaskDetailSheet'

type Preset = 'time' | 'eod' | 'eod_tomorrow' | 'week' | 'custom' | 'none'
const PRESETS: { id: Preset; label: string; hint: string }[] = [
  { id: 'time', label: 'Time today', hint: 'Specific hour' },
  { id: 'eod', label: 'EOD today', hint: 'End of day' },
  { id: 'eod_tomorrow', label: 'Tomorrow', hint: 'EOD' },
  { id: 'week', label: 'This week', hint: 'Week-end EOD' },
  { id: 'custom', label: 'Custom', hint: 'Date & time' },
  { id: 'none', label: 'No deadline', hint: 'Flexible' },
]
const SUGGESTED_TAGS = ['Site Visit', 'Installation', 'Maintenance', 'Inventory', 'Dispatch', 'Documentation', 'Follow-up', 'Safety', 'Admin']

interface Props {
  open: boolean
  onClose: () => void
  /** Present = edit mode. */
  editing?: Task | null
  /** Pre-select assignee (e.g. "+" on an employee column). */
  presetAssignee?: string | null
}

/** Parent passes a fresh `key` each time it opens the form so state starts clean. */
export default function TaskFormSheet({ open, onClose, editing, presetAssignee }: Props) {
  const { staff, tasks, createTasks, updateTask } = useStore()
  const now = useNow()
  const isEdit = !!editing

  const [title, setTitle] = useState(editing?.title ?? '')
  const [description, setDescription] = useState(editing?.description ?? '')
  const [assignees, setAssignees] = useState<string[]>(
    editing ? [editing.assignee_id] : presetAssignee ? [presetAssignee] : [],
  )
  const [priority, setPriority] = useState<TaskPriority>(editing?.priority ?? 'normal')
  const [tag, setTag] = useState(editing?.tag ?? '')
  const [preset, setPreset] = useState<Preset>(editing ? (editing.due_at ? 'custom' : 'none') : 'eod')
  const [timeToday, setTimeToday] = useState(() => toTimeInputValue(new Date(Math.ceil((Date.now() + HOUR) / HOUR) * HOUR)))
  const [custom, setCustom] = useState(() => toInputValue(editing?.due_at ? new Date(editing.due_at) : new Date(Date.now() + 24 * HOUR)))
  const [deadlineTouched, setDeadlineTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const knownTags = useMemo(() => {
    const s = new Set(SUGGESTED_TAGS)
    tasks.forEach((t) => t.tag && s.add(t.tag))
    return [...s]
  }, [tasks])

  // Resolve the preset to a concrete UTC instant + kind.
  const deadline: { due: Date | null; kind: DeadlineKind } = (() => {
    switch (preset) {
      case 'time':
        return { due: todayAtInput(timeToday, now), kind: 'time' }
      case 'eod':
        return { due: eodOf(now), kind: 'eod' }
      case 'eod_tomorrow':
        return { due: eodOf(now, 1), kind: 'eod' }
      case 'week':
        return { due: eodOfWeek(now), kind: 'eod' }
      case 'custom':
        return {
          due: fromInputValue(custom),
          kind: isEdit && !deadlineTouched ? editing!.deadline_kind : 'datetime',
        }
      case 'none':
        return { due: null, kind: 'none' }
    }
  })()
  const inPast = deadline.due !== null && deadline.due.getTime() <= now.getTime()
  const deadlineChanged = !isEdit || deadlineTouched

  function pickPreset(p: Preset) {
    setPreset(p)
    setDeadlineTouched(true)
  }

  function toggleAssignee(id: string) {
    if (isEdit) return setAssignees([id]) // reassign = single
    setAssignees((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))
  }

  async function submit() {
    setError(null)
    if (!title.trim()) return setError('Give the task a title.')
    if (!assignees.length) return setError('Pick at least one employee.')
    if (preset !== 'none' && !deadline.due) return setError('Enter a valid deadline.')
    if (deadlineChanged && inPast) return setError('That deadline has already passed.')
    setSaving(true)
    const base = {
      title: title.trim().slice(0, 200),
      description: description.trim().slice(0, 5000),
      priority,
      tag: tag.trim().slice(0, 40) || null,
    }
    const due = deadline.due ? deadline.due.toISOString() : null
    let ok: boolean
    if (isEdit) {
      ok = await updateTask(
        editing!.id,
        {
          ...base,
          assignee_id: assignees[0],
          ...(deadlineChanged ? { due_at: due, deadline_kind: deadline.kind } : {}),
        },
        'Task updated',
      )
    } else {
      ok = await createTasks({ ...base, deadline_kind: deadline.kind, due_at: due }, assignees)
    }
    setSaving(false)
    if (ok) onClose()
  }

  const allSelected = staff.length > 0 && assignees.length === staff.length

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="lg"
      title={
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-orange-600">{isEdit ? 'Edit task' : 'New assignment'}</p>
          <h2 className="text-xl font-black text-slate-900">{isEdit ? 'Update details & deadline' : 'Assign a task'}</h2>
        </div>
      }
      footer={
        <div className="space-y-2">
          {error && (
            <p role="alert" className="text-sm font-bold text-red-700 flex items-center gap-1.5">
              <Icon name="alert" /> {error}
            </p>
          )}
          <button
            onClick={submit}
            disabled={saving}
            className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 text-white font-black uppercase tracking-[0.15em] text-sm shadow-lg shadow-orange-700/30 border-b-4 border-orange-800 active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {saving ? <Spinner /> : <Icon name={isEdit ? 'tick' : 'plus'} className="w-5 h-5" />}
            {isEdit ? 'Save changes' : assignees.length > 1 ? `Assign to ${assignees.length} people` : 'Assign task'}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <Field label="Task title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="e.g. Inspect inverter at Hadapsar site"
            className={inputCls}
            autoFocus={!isEdit}
          />
        </Field>

        <Field label="Instructions">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={5000}
            rows={4}
            placeholder="What needs doing, where, and anything they should bring"
            className={inputCls}
          />
        </Field>

        <Field
          label={isEdit ? 'Assigned to (tap to reassign)' : 'Assign to'}
          aside={
            !isEdit && staff.length > 1 ? (
              <button type="button" onClick={() => setAssignees(allSelected ? [] : staff.map((s) => s.id))} className="text-xs font-black text-orange-700 min-h-8 px-2">
                {allSelected ? 'Clear' : 'Select all'}
              </button>
            ) : null
          }
        >
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
            {staff.map((p) => {
              const on = assignees.includes(p.id)
              return (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => toggleAssignee(p.id)}
                  aria-pressed={on}
                  className={`min-h-[52px] flex items-center gap-2.5 rounded-xl border-2 px-3 text-left transition active:scale-[0.98] ${
                    on ? 'border-orange-500 bg-orange-100' : 'border-slate-200 bg-white'
                  }`}
                >
                  <Avatar name={p.full_name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-slate-900 truncate">{p.full_name}</span>
                    {p.job_title && <span className="block text-[11px] text-slate-500 truncate">{p.job_title}</span>}
                  </span>
                  <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center ${on ? 'bg-orange-600 border-orange-600 text-white' : 'border-slate-300'}`}>
                    {on && <Icon name="tick" className="w-3.5 h-3.5" />}
                  </span>
                </button>
              )
            })}
            {staff.length === 0 && <p className="text-sm text-slate-500">No employees yet. Add users in Supabase Auth — they appear here automatically.</p>}
          </div>
          {!isEdit && assignees.length > 1 && (
            <p className="mt-1.5 text-xs text-slate-500">Each person gets their own copy to update independently.</p>
          )}
        </Field>

        <Field label={`Deadline (${APP_TZ_LABEL})`}>
          <div className="grid grid-cols-3 gap-2">
            {PRESETS.map((p) => (
              <button
                type="button"
                key={p.id}
                onClick={() => pickPreset(p.id)}
                aria-pressed={preset === p.id}
                className={`min-h-[52px] rounded-xl border-2 px-2 py-1.5 text-center transition active:scale-[0.97] ${
                  preset === p.id ? 'border-orange-500 bg-orange-600 text-white shadow-md' : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                <span className="block text-[13px] font-black leading-tight">{p.label}</span>
                <span className={`block text-[10px] font-semibold ${preset === p.id ? 'text-orange-100' : 'text-slate-500'}`}>{p.hint}</span>
              </button>
            ))}
          </div>
          {preset === 'time' && (
            <input type="time" value={timeToday} onChange={(e) => { setTimeToday(e.target.value); setDeadlineTouched(true) }} className={`${inputCls} mt-2`} aria-label="Time today" />
          )}
          {preset === 'custom' && (
            <input
              type="datetime-local"
              value={custom}
              onChange={(e) => { setCustom(e.target.value); setDeadlineTouched(true) }}
              className={`${inputCls} mt-2`}
              aria-label="Custom deadline"
            />
          )}
          <p className={`mt-2 text-sm font-bold flex items-center gap-1.5 ${inPast && deadlineChanged ? 'text-red-700' : 'text-slate-700'}`}>
            <Icon name={inPast && deadlineChanged ? 'alert' : 'calendar'} />
            {deadline.due ? (
              <>
                Due {fmtWhen(deadline.due, now)} {APP_TZ_LABEL}
                {deadline.kind === 'eod' && ' · EOD'}
                {inPast && deadlineChanged && ' — already passed'}
              </>
            ) : (
              'No deadline — no countdown shown'
            )}
          </p>
          {isEdit && deadlineTouched && <p className="text-xs text-slate-500 mt-1">Changing the deadline restarts the countdown window.</p>}
        </Field>

        <Field label="Priority">
          <div className="grid grid-cols-4 gap-2">
            {PRIORITY_ORDER.map((p) => (
              <button
                type="button"
                key={p}
                onClick={() => setPriority(p)}
                aria-pressed={priority === p}
                className={`min-h-11 rounded-xl border-2 text-xs font-black uppercase tracking-wide flex items-center justify-center gap-1 ${
                  priority === p ? `${PRIORITY_META[p].cls} ring-2 ring-orange-500 ring-offset-1` : 'border-slate-200 bg-white text-slate-500'
                }`}
              >
                <Icon name={PRIORITY_META[p].icon} className="w-3.5 h-3.5" />
                {PRIORITY_META[p].label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Tag / category">
          <input value={tag} onChange={(e) => setTag(e.target.value)} maxLength={40} placeholder="e.g. Site Visit" className={inputCls} list="tag-options" />
          <datalist id="tag-options">
            {knownTags.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <div className="mt-2 flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
            {knownTags.slice(0, 9).map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setTag(t)}
                className={`shrink-0 min-h-9 rounded-full px-3 text-xs font-bold border ${tag === t ? 'bg-orange-600 text-white border-orange-600' : 'bg-white text-slate-600 border-slate-200'}`}
              >
                {t}
              </button>
            ))}
          </div>
        </Field>
      </div>
    </Sheet>
  )
}

const inputCls =
  'w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-3 text-base font-medium text-slate-900 focus:border-orange-500 focus:outline-none placeholder:text-slate-400'

function Field({ label, aside, children }: { label: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-600">{label}</span>
        {aside}
      </div>
      {children}
    </div>
  )
}
