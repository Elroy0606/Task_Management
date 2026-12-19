'use client'
import { useEffect, useRef, useState } from 'react'
import { repo } from '@/lib/repo'
import { useStore } from '@/lib/store'
import { APP_TZ_LABEL, fmtAgo, fmtLongDay, fmtTime, fmtWhen } from '@/lib/time'
import type { Task, TaskStatus } from '@/lib/types'
import { useNow } from '@/lib/useNow'
import { Avatar, PriorityBadge, STATUS_META, STATUS_ORDER, StatusBadge, TagChip } from './Badges'
import Countdown from './Countdown'
import Icon from './Icon'
import Sheet from './Sheet'

export type DetailState = { id: string | null; open: boolean; focus?: 'status' | 'comments' }

interface Props {
  /** `id` stays set while `open` flips false, so content remains during the close animation. */
  state: DetailState
  onClose: () => void
  onEdit?: (task: Task) => void
}

export default function TaskDetailSheet({ state, onClose, onEdit }: Props) {
  const { tasks } = useStore()
  const task = tasks.find((t) => t.id === state.id) ?? null
  const focus = state.focus

  return (
    <Sheet
      open={state.open && !!task}
      onClose={onClose}
      title={task ? <SheetTitle task={task} /> : null}
      footer={task ? <Composer key={task.id} task={task} /> : null}
    >
      {task && <Body key={task.id} task={task} focus={focus} onEdit={onEdit} onClose={onClose} />}
    </Sheet>
  )
}

function SheetTitle({ task }: { task: Task }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
        <StatusBadge status={task.status} short />
        <PriorityBadge priority={task.priority} />
        <TagChip tag={task.tag} />
      </div>
      <h2 className="text-lg md:text-xl font-black text-slate-900 leading-tight break-words">{task.title}</h2>
    </div>
  )
}

function Body({ task, focus, onEdit, onClose }: { task: Task; focus?: DetailState['focus']; onEdit?: Props['onEdit']; onClose: () => void }) {
  const { user, profileById, updateTask, commentsByTask, markRead, assigneeReadAt, run } = useStore()
  const now = useNow()
  const isAdmin = user?.role === 'admin'
  // Admins and supervisors edit details of tasks they manage; RLS decides which tasks those are.
  const canManage = user?.role === 'admin' || user?.role === 'supervisor'
  const [expanded, setExpanded] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState<TaskStatus | 'note' | null>(null)
  const statusRef = useRef<HTMLElement>(null)
  const commentsRef = useRef<HTMLElement>(null)
  const comments = commentsByTask.get(task.id) ?? []
  const assignee = profileById.get(task.assignee_id)
  const creator = task.created_by ? profileById.get(task.created_by) : null
  const longDesc = task.description.length > 280 || task.description.split('\n').length > 5
  const seenAt = assigneeReadAt(task)

  // Scroll to the section the user tapped on the card.
  useEffect(() => {
    const el = focus === 'status' ? statusRef.current : focus === 'comments' ? commentsRef.current : null
    if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 320)
  }, [focus])

  // Opening the thread = reading it. Re-runs when new comments arrive while open.
  const latest = comments.at(-1)?.created_at
  useEffect(() => {
    markRead(task.id)
  }, [task.id, latest, markRead])

  async function setStatus(s: TaskStatus) {
    if (s === task.status && !note.trim()) return
    setSaving(s)
    const ok = await updateTask(
      task.id,
      { status: s, ...(note.trim() ? { status_note: note.trim() } : {}) },
      s === 'completed' ? 'Marked complete — nice work!' : `Status: ${STATUS_META[s].short}`,
    )
    if (ok) setNote('')
    setSaving(null)
  }

  async function saveNote() {
    if (!note.trim()) return
    setSaving('note')
    if (await updateTask(task.id, { status_note: note.trim() }, 'Note added')) setNote('')
    setSaving(null)
  }

  return (
    <div className="space-y-5">
      <Countdown task={task} />

      {/* Who / when */}
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-xl bg-white border border-orange-100 p-3">
          <dt className="text-[10px] font-black uppercase tracking-widest text-orange-600">Assigned to</dt>
          <dd className="mt-1 flex items-center gap-2 font-bold text-slate-800 min-w-0">
            <Avatar name={assignee?.full_name} size="sm" />
            <span className="truncate">{assignee?.full_name ?? 'You'}</span>
          </dd>
        </div>
        <div className="rounded-xl bg-white border border-orange-100 p-3">
          <dt className="text-[10px] font-black uppercase tracking-widest text-orange-600">Deadline ({APP_TZ_LABEL})</dt>
          <dd className="mt-1 font-bold text-slate-800">
            {task.due_at ? (
              <>
                {fmtWhen(new Date(task.due_at), now)}
                {task.deadline_kind === 'eod' && <span className="ml-1 text-[10px] font-black text-orange-700 bg-orange-100 rounded px-1">EOD</span>}
              </>
            ) : (
              'No deadline'
            )}
          </dd>
        </div>
      </dl>

      {/* Instructions */}
      <section>
        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-600 mb-1.5">Instructions</h3>
        {task.description ? (
          <>
            <p className={`text-[15px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words ${longDesc && !expanded ? 'line-clamp-5' : ''}`}>
              {task.description}
            </p>
            {longDesc && (
              <button onClick={() => setExpanded((v) => !v)} className="mt-1 min-h-11 text-sm font-black text-orange-700 underline underline-offset-4">
                {expanded ? 'Show less' : 'Show full instructions'}
              </button>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-400 italic">No extra instructions.</p>
        )}
        <p className="mt-2 text-xs text-slate-500">
          Assigned {fmtAgo(task.created_at, now)}
          {creator ? ` by ${creator.full_name}` : ''}
        </p>
      </section>

      {/* Status */}
      <section ref={statusRef} className="scroll-mt-4">
        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-600 mb-2">Update status</h3>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Task status">
          {STATUS_ORDER.map((s) => {
            const m = STATUS_META[s]
            const active = task.status === s
            return (
              <button
                key={s}
                role="radio"
                aria-checked={active}
                disabled={saving !== null}
                onClick={() => setStatus(s)}
                className={`min-h-[52px] rounded-2xl border-2 px-3 py-2 flex items-center gap-2 text-left text-sm font-black transition active:scale-[0.97] disabled:opacity-60 ${
                  active ? `${m.active} shadow-md` : `${m.cls} bg-white`
                }`}
              >
                {saving === s ? <Spinner /> : <Icon name={active ? 'tick' : m.icon} className="w-5 h-5" />}
                <span className="leading-tight">{s === 'blocked' ? 'Blocked / Need help' : m.label}</span>
              </button>
            )
          })}
        </div>
        <label className="block mt-3">
          <span className="sr-only">Progress or completion note</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 1000))}
            rows={2}
            placeholder={task.status === 'blocked' ? 'What do you need to get unblocked?' : 'Optional note — tap a status above to send it with the update'}
            className="w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2.5 text-base focus:border-orange-500 focus:outline-none"
          />
        </label>
        {note.trim() && (
          <button
            onClick={saveNote}
            disabled={saving !== null}
            className="mt-2 min-h-11 w-full rounded-xl border-2 border-orange-300 bg-white text-sm font-black text-orange-700 active:scale-[0.98]"
          >
            {saving === 'note' ? 'Saving…' : 'Post note without changing status'}
          </button>
        )}
        {task.status === 'completed' && task.completed_at && (
          <p className="mt-2 text-xs font-bold text-emerald-700">
            Completed {fmtWhen(new Date(task.completed_at), now)} · countdown frozen
          </p>
        )}
      </section>

      {/* Manager tools (admin and supervisor) */}
      {canManage && (
        <section className="flex flex-wrap gap-2">
          <button
            onClick={() => onEdit?.(task)}
            className="min-h-11 flex-1 rounded-xl bg-white border-2 border-slate-200 px-4 text-sm font-black text-slate-700 flex items-center justify-center gap-2 active:scale-[0.98]"
          >
            <Icon name="edit" /> Edit / Reassign
          </button>
          {task.archived_at ? (
            <button
              onClick={() => updateTask(task.id, { archived_at: null }, 'Task restored')}
              className="min-h-11 flex-1 rounded-xl bg-white border-2 border-slate-200 px-4 text-sm font-black text-slate-700 flex items-center justify-center gap-2"
            >
              <Icon name="refresh" /> Unarchive
            </button>
          ) : (
            task.status === 'completed' && (
              <button
                onClick={async () => {
                  if (await updateTask(task.id, { archived_at: new Date().toISOString() }, 'Archived')) onClose()
                }}
                className="min-h-11 flex-1 rounded-xl bg-slate-800 text-white px-4 text-sm font-black flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                <Icon name="archive" /> Archive
              </button>
            )
          )}
          {isAdmin && (
            <button
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true)
                run('Task deleted', () => repo.deleteTask(task.id)).then((ok) => ok && onClose())
              }}
              className={`min-h-11 w-full rounded-xl text-sm font-black flex items-center justify-center gap-2 active:scale-[0.98] ${
                confirmDelete ? 'bg-red-600 text-white' : 'border-2 border-red-200 bg-white text-red-700'
              }`}
            >
              <Icon name="trash" /> {confirmDelete ? 'Tap again to permanently delete this task' : 'Delete task'}
            </button>
          )}
        </section>
      )}

      {/* Thread */}
      <section ref={commentsRef} className="scroll-mt-4 pb-2">
        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-600 mb-2">
          Comments & updates <span className="text-slate-400">({comments.length})</span>
        </h3>
        {comments.length === 0 && <p className="text-sm text-slate-400 italic">No comments yet.</p>}
        <ol className="space-y-2.5">
          {comments.map((c) => {
            const author = profileById.get(c.author_id)
            const mine = c.author_id === user?.id
            const fromAdmin = author?.role === 'admin'
            if (c.kind === 'status') {
              return (
                <li key={c.id} className="flex items-start gap-2 text-xs text-slate-600 px-1">
                  <Icon name={c.status ? STATUS_META[c.status].icon : 'refresh'} className="w-4 h-4 mt-0.5 text-slate-400" />
                  <div className="min-w-0">
                    <span className="font-bold">{mine ? 'You' : author?.full_name ?? 'Someone'}</span>{' '}
                    {c.status ? (
                      <>
                        set status to <span className="font-black">{STATUS_META[c.status].short}</span>
                      </>
                    ) : (
                      'added a note'
                    )}
                    <span className="text-slate-400"> · {fmtAgo(c.created_at, now)}</span>
                    {c.body && <p className="mt-0.5 text-[13px] text-slate-800 bg-white border border-slate-200 rounded-lg px-2 py-1 break-words">“{c.body}”</p>}
                  </div>
                </li>
              )
            }
            const seen = isAdmin && fromAdmin && seenAt && seenAt >= c.created_at
            return (
              <li key={c.id} className={`flex gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                <Avatar name={author?.full_name} size="sm" />
                <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${mine ? 'bg-orange-600 text-white rounded-tr-sm' : fromAdmin ? 'bg-white border-2 border-orange-200 rounded-tl-sm' : 'bg-white border border-slate-200 rounded-tl-sm'}`}>
                  <div className={`text-[11px] font-black ${mine ? 'text-orange-100' : 'text-slate-500'}`}>
                    {mine ? 'You' : author?.full_name}
                    {fromAdmin && !mine && <span className="ml-1 rounded bg-orange-100 text-orange-700 px-1 uppercase text-[9px] tracking-wider">Admin</span>}
                    <span className="font-semibold opacity-80"> · {fmtTime(new Date(c.created_at))}</span>
                  </div>
                  <p className="text-[15px] leading-snug whitespace-pre-wrap break-words">{c.body}</p>
                  {isAdmin && (
                    <button
                      onClick={() => run('Comment deleted', () => repo.deleteComment(c.id))}
                      className={`mt-1 min-h-8 text-[11px] font-black underline underline-offset-2 ${mine ? 'text-orange-100' : 'text-red-700'}`}
                    >
                      Delete comment
                    </button>
                  )}
                  {seen && (
                    <div className="mt-0.5 text-[10px] font-bold text-orange-100 flex items-center gap-1 justify-end">
                      <Icon name="eye" className="w-3 h-3" /> Seen {fmtTime(new Date(seenAt!))}
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
        <p className="mt-3 text-[10px] text-slate-400 text-center">{fmtLongDay(now)} · times in {APP_TZ_LABEL}</p>
      </section>
    </div>
  )
}

function Composer({ task }: { task: Task }) {
  const { addComment, user } = useStore()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  async function send() {
    if (!text.trim()) return
    setSending(true)
    if (await addComment(task.id, text.trim())) setText('')
    setSending(false)
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
      className="flex items-end gap-2"
    >
      <label className="flex-1">
        <span className="sr-only">Write a comment</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 2000))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send()
          }}
          rows={1}
          placeholder={user?.role === 'admin' ? 'Add an instruction or comment…' : 'Reply to your admin…'}
          className="w-full max-h-32 min-h-11 resize-none rounded-xl border-2 border-slate-200 bg-white px-3 py-2.5 text-base focus:border-orange-500 focus:outline-none"
        />
      </label>
      <button
        type="submit"
        disabled={sending || !text.trim()}
        className="min-h-11 min-w-11 px-4 rounded-xl bg-gradient-to-r from-orange-600 to-amber-500 text-white font-black flex items-center gap-2 shadow-md shadow-orange-600/30 disabled:opacity-40 active:scale-95"
        aria-label="Send comment"
      >
        {sending ? <Spinner /> : <Icon name="send" className="w-5 h-5 rotate-90" />}
        <span className="hidden sm:inline text-xs uppercase tracking-widest">Send</span>
      </button>
    </form>
  )
}

export function Spinner() {
  return (
    <svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  )
}
