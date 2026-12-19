'use client'
import type { CSSProperties } from 'react'
import type { Task } from '@/lib/types'
import { getUrgency, type UrgencyLevel } from '@/lib/urgency'
import { useNow } from '@/lib/useNow'
import Icon, { type IconName } from './Icon'

const LEVEL_ICON: Record<UrgencyLevel, IconName> = {
  done: 'check',
  none: 'calendar',
  green: 'clock',
  amber: 'clock',
  red: 'alert',
  overdue: 'alert',
}

/** Live countdown pill + window bar. `compact` = single line for tables / dense boards. */
export default function Countdown({ task, compact = false }: { task: Task; compact?: boolean }) {
  const now = useNow()
  const u = getUrgency(task, now)
  const style = { '--u-h': u.hue } as CSSProperties
  const stateCls = u.level === 'overdue' ? 'is-overdue' : u.level === 'done' ? 'is-done' : u.level === 'none' ? 'is-none' : ''

  if (compact) {
    return (
      <span
        style={style}
        className={`urgency ${stateCls} inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-black whitespace-nowrap`}
        title={`${u.levelText} — ${u.detail}`}
      >
        {u.level === 'overdue' ? <span className="overdue-dot w-2 h-2 rounded-full bg-white" /> : <Icon name={LEVEL_ICON[u.level]} className="w-3.5 h-3.5" />}
        {u.label}
        <span className="sr-only">({u.levelText})</span>
      </span>
    )
  }

  return (
    <div style={style} className={`urgency ${stateCls} rounded-xl border px-3 py-2`} role="timer" aria-live="off">
      <div className="flex items-center gap-2 min-w-0">
        {u.level === 'overdue' ? (
          <span className="overdue-dot w-2.5 h-2.5 rounded-full bg-white shrink-0" />
        ) : (
          <Icon name={LEVEL_ICON[u.level]} className="w-4 h-4" />
        )}
        <span className="text-sm sm:text-base font-black tabular-nums truncate">{u.label}</span>
        <span className="ml-auto text-[11px] font-bold opacity-80 truncate text-right">{u.detail}</span>
      </div>
      {u.level !== 'done' && u.level !== 'none' && (
        <div className="mt-1.5 h-1.5 rounded-full bg-black/10 overflow-hidden" aria-hidden="true">
          <div className={u.level === 'overdue' ? 'h-full bg-white/70 w-full' : 'urgency-bar h-full rounded-full'} style={u.level === 'overdue' ? undefined : { width: `${u.pct}%` }} />
        </div>
      )}
      <span className="sr-only">Status: {u.levelText}</span>
    </div>
  )
}
