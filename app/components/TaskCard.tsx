'use client'
import type { CSSProperties } from 'react'
import { useStore } from '@/lib/store'
import type { Task } from '@/lib/types'
import { getUrgency } from '@/lib/urgency'
import { useNow } from '@/lib/useNow'
import { Avatar, PriorityBadge, StatusBadge, TagChip } from './Badges'
import Countdown from './Countdown'
import Icon from './Icon'

interface Props {
  task: Task
  onOpen: (id: string, focus?: 'status' | 'comments') => void
  /** Admin board shows who the task belongs to. */
  showAssignee?: boolean
  dense?: boolean
}

export default function TaskCard({ task, onOpen, showAssignee, dense }: Props) {
  const { profileById, unreadByTask, commentsByTask } = useStore()
  const now = useNow()
  const u = getUrgency(task, now)
  const unread = unreadByTask.get(task.id) ?? 0
  const commentCount = (commentsByTask.get(task.id) ?? []).filter((c) => c.kind === 'comment').length
  const assignee = profileById.get(task.assignee_id)
  const done = task.status === 'completed'

  return (
    <article
      style={{ '--u-h': u.hue } as CSSProperties}
      className={`urgency-edge relative rounded-2xl bg-white border border-orange-100 border-l-[6px] shadow-sm hover:shadow-md transition-shadow ${
        done ? 'opacity-80' : ''
      } ${u.level === 'overdue' ? '!border-l-red-600 ring-1 ring-red-200' : ''} ${u.level === 'done' ? '!border-l-emerald-400' : ''}`}
    >
      <button
        onClick={() => onOpen(task.id)}
        className={`block w-full text-left ${dense ? 'p-3' : 'p-4'} pb-2 rounded-t-2xl active:bg-orange-50/60`}
        aria-label={`Open task: ${task.title}`}
      >
        <div className="flex flex-wrap items-center gap-1.5 mb-2">
          <PriorityBadge priority={task.priority} />
          <TagChip tag={task.tag} />
          {task.archived_at && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 text-slate-700 px-2 py-0.5 text-[11px] font-black uppercase">
              <Icon name="archive" className="w-3 h-3" /> Archived
            </span>
          )}
          {unread > 0 && (
            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-orange-600 text-white px-2 py-0.5 text-[11px] font-black uppercase tracking-wide shadow-sm shadow-orange-600/30">
              <span className="w-1.5 h-1.5 rounded-full bg-white overdue-dot" />
              {unread} new
            </span>
          )}
        </div>
        {showAssignee && assignee && (
          <div className="flex items-center gap-2 mb-1.5">
            <Avatar name={assignee.full_name} size="sm" />
            <span className="text-xs font-bold text-slate-600 truncate">{assignee.full_name}</span>
          </div>
        )}
        <h3 className={`font-bold text-slate-900 leading-snug line-clamp-2 ${dense ? 'text-[15px]' : 'text-base'} ${done ? 'line-through decoration-slate-300' : ''}`}>
          {task.title}
        </h3>
        {task.description && !dense && <p className="mt-1 text-sm text-slate-600 line-clamp-2 break-words">{task.description}</p>}
        {task.status_note && !done && (
          <p className="mt-1.5 text-xs text-fuchsia-800 bg-fuchsia-50 rounded-lg px-2 py-1 line-clamp-1">
            <span className="font-black">Note:</span> {task.status_note}
          </p>
        )}
        <div className="mt-3">
          <Countdown task={task} />
        </div>
      </button>

      <div className={`flex items-center gap-2 ${dense ? 'px-3 pb-3' : 'px-4 pb-4'}`}>
        <button
          onClick={() => onOpen(task.id, 'status')}
          className="min-h-11 flex-1 min-w-0 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 active:scale-[0.98] transition"
          aria-label={`Change status (currently ${task.status.replace('_', ' ')})`}
        >
          <StatusBadge status={task.status} short />
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 hidden min-[380px]:inline">Update</span>
          <Icon name="chevronDown" className="w-4 h-4 text-slate-400" />
        </button>
        <button
          onClick={() => onOpen(task.id, 'comments')}
          className={`min-h-11 min-w-11 px-3 flex items-center justify-center gap-1.5 rounded-xl border text-sm font-black active:scale-95 transition ${
            unread ? 'border-orange-400 bg-orange-100 text-orange-800' : 'border-slate-200 bg-white text-slate-500'
          }`}
          aria-label={unread ? `${unread} new comments` : `${commentCount} comments`}
        >
          <Icon name="chat" className="w-4 h-4" />
          {commentCount > 0 && <span className="tabular-nums">{commentCount}</span>}
        </button>
      </div>
    </article>
  )
}
