import type { TaskPriority, TaskStatus } from '@/lib/types'
import Icon, { type IconName } from './Icon'

// Every badge pairs colour with an icon AND a text label — never colour alone.
export const STATUS_META: Record<TaskStatus, { label: string; short: string; icon: IconName; cls: string; active: string }> = {
  not_started: {
    label: 'Not Started',
    short: 'To Do',
    icon: 'circle',
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
    active: 'bg-slate-700 text-white border-slate-800',
  },
  in_progress: {
    label: 'In Progress',
    short: 'In Progress',
    icon: 'play',
    cls: 'bg-sky-50 text-sky-800 border-sky-300',
    active: 'bg-sky-600 text-white border-sky-700',
  },
  blocked: {
    label: 'Blocked / Needs Clarification',
    short: 'Blocked',
    icon: 'ban',
    cls: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-300',
    active: 'bg-fuchsia-600 text-white border-fuchsia-700',
  },
  completed: {
    label: 'Completed',
    short: 'Done',
    icon: 'check',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    active: 'bg-emerald-600 text-white border-emerald-700',
  },
}
export const STATUS_ORDER: TaskStatus[] = ['not_started', 'in_progress', 'blocked', 'completed']

export const PRIORITY_META: Record<TaskPriority, { label: string; icon: IconName; cls: string }> = {
  low: { label: 'Low', icon: 'arrowDown', cls: 'bg-white text-slate-500 border-slate-200' },
  normal: { label: 'Normal', icon: 'flag', cls: 'bg-white text-slate-700 border-slate-300' },
  high: { label: 'High', icon: 'flag', cls: 'bg-amber-100 text-amber-900 border-amber-300' },
  urgent: { label: 'Urgent', icon: 'flame', cls: 'bg-red-600 text-white border-red-700' },
}
export const PRIORITY_ORDER: TaskPriority[] = ['low', 'normal', 'high', 'urgent']

const pill = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-black uppercase tracking-wider whitespace-nowrap'

export function StatusBadge({ status, short }: { status: TaskStatus; short?: boolean }) {
  const m = STATUS_META[status]
  return (
    <span className={`${pill} ${m.cls}`}>
      <Icon name={m.icon} className="w-3.5 h-3.5" />
      {short ? m.short : m.label}
    </span>
  )
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const m = PRIORITY_META[priority]
  return (
    <span className={`${pill} ${m.cls}`} title={`Priority: ${m.label}`}>
      <Icon name={m.icon} className="w-3 h-3" />
      {m.label}
    </span>
  )
}

export function TagChip({ tag }: { tag: string | null }) {
  if (!tag) return null
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-orange-100 text-orange-800 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap max-w-[10rem] truncate">
      <Icon name="tag" className="w-3 h-3" />
      {tag}
    </span>
  )
}

export function Avatar({ name, size = 'md' }: { name: string | null | undefined; size?: 'sm' | 'md' | 'lg' }) {
  const initials = (name || '?')
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const sz = size === 'sm' ? 'w-6 h-6 text-[10px]' : size === 'lg' ? 'w-10 h-10 text-sm' : 'w-8 h-8 text-xs'
  return (
    <span
      className={`${sz} shrink-0 rounded-full bg-gradient-to-br from-orange-600 to-amber-500 text-white font-black flex items-center justify-center shadow-sm`}
      aria-hidden="true"
    >
      {initials}
    </span>
  )
}
