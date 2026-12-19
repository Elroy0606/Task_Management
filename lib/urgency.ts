// lib/urgency.ts — the deadline countdown model.
//
// remaining = due_at - now
// window    = due_at - window_start   (window_start resets whenever the deadline is edited)
// ratio     = remaining / window      (1 = just assigned, 0 = due now)
//
//   ratio ≥ 0.5                          → green  (plenty of buffer)
//   0.2 ≤ ratio < 0.5                    → amber  (approaching)
//   ratio < 0.2  OR  short task < 1h     → red    (imminent)
//   remaining ≤ 0                        → overdue
//   status = completed                   → frozen; shows completion time, never turns red
//
// The colour is a continuous hue (green 142° → amber 38° → red 4°) so the accent
// slides smoothly as time passes instead of jumping between three swatches.
import { URGENCY } from './config'
import { fmtDayLabel, fmtDuration, fmtTime, fmtWhen, sameZonedDay } from './time'
import type { Task } from './types'

export type UrgencyLevel = 'done' | 'none' | 'green' | 'amber' | 'red' | 'overdue'

export interface Urgency {
  level: UrgencyLevel
  hue: number
  /** 0–100, share of the window still remaining (for the progress bar). */
  pct: number
  remainingMs: number
  /** Short headline: "2h 15m left", "Overdue by 35m", "Done 3:42 PM". */
  label: string
  /** Context line: "Due 6:00 PM · EOD", "Due Thu, Dec 10 11:00 AM", "On time". */
  detail: string
  /** Accessible text that doesn't rely on colour. */
  levelText: string
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))

export function hueForRatio(r: number): number {
  if (r >= 0.75) return 142
  if (r >= URGENCY.amberBelow) return lerp(38, 142, (r - URGENCY.amberBelow) / (0.75 - URGENCY.amberBelow))
  if (r >= URGENCY.redBelow) return lerp(10, 38, (r - URGENCY.redBelow) / (URGENCY.amberBelow - URGENCY.redBelow))
  return lerp(2, 10, r / URGENCY.redBelow)
}

export function dueDetail(task: Pick<Task, 'due_at' | 'deadline_kind'>, now: Date): string {
  if (!task.due_at) return 'No deadline'
  const due = new Date(task.due_at)
  const when = sameZonedDay(due, now) ? fmtTime(due) : fmtWhen(due, now)
  return task.deadline_kind === 'eod' ? `Due ${when} · EOD` : `Due ${when}`
}

export function getUrgency(task: Task, now: Date): Urgency {
  if (task.status === 'completed') {
    const doneAt = task.completed_at ? new Date(task.completed_at) : null
    let detail = 'Completed'
    if (doneAt && task.due_at) {
      const late = doneAt.getTime() - new Date(task.due_at).getTime()
      detail = late > 60_000 ? `Late by ${fmtDuration(late)}` : 'On time'
    }
    return {
      level: 'done',
      hue: 152,
      pct: 100,
      remainingMs: 0,
      label: doneAt ? `Done ${fmtDayLabel(doneAt, now) === 'Today' ? fmtTime(doneAt) : fmtWhen(doneAt, now)}` : 'Done',
      detail,
      levelText: 'Completed',
    }
  }

  if (!task.due_at) {
    return { level: 'none', hue: 220, pct: 100, remainingMs: Infinity, label: 'No deadline', detail: 'Flexible', levelText: 'No deadline' }
  }

  const due = new Date(task.due_at).getTime()
  const start = new Date(task.window_start).getTime()
  const remaining = due - now.getTime()
  const windowMs = Math.max(due - start, 60_000)
  const ratio = remaining / windowMs
  const detail = dueDetail(task, now)

  if (remaining <= 0) {
    return {
      level: 'overdue',
      hue: 0,
      pct: 0,
      remainingMs: remaining,
      label: `Overdue by ${fmtDuration(remaining)}`,
      detail,
      levelText: 'Overdue',
    }
  }

  const short = windowMs <= URGENCY.shortWindowMs
  let level: UrgencyLevel =
    ratio < URGENCY.redBelow || (short && remaining < URGENCY.shortRedUnderMs)
      ? 'red'
      : ratio < URGENCY.amberBelow
        ? 'amber'
        : 'green'
  let hue = hueForRatio(ratio)
  if (level === 'red') hue = Math.min(hue, 10)
  // Long tasks that are > 2 days out never look alarming even if most of the window is gone.
  if (level !== 'green' && remaining > 2 * 24 * 3600_000) {
    level = 'green'
    hue = 142
  }

  return {
    level,
    hue,
    pct: Math.max(2, Math.min(100, ratio * 100)),
    remainingMs: remaining,
    label: `${fmtDuration(remaining)} left`,
    detail,
    levelText: level === 'red' ? 'Due very soon' : level === 'amber' ? 'Due soon' : 'On track',
  }
}

/** Sort key: overdue first, then soonest deadline, then priority. */
const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 } as const
export function compareTasks(a: Task, b: Task): number {
  const ad = a.status === 'completed', bd = b.status === 'completed'
  if (ad !== bd) return ad ? 1 : -1
  if (ad && bd) return (b.completed_at ?? '').localeCompare(a.completed_at ?? '')
  const at = a.due_at ? new Date(a.due_at).getTime() : Infinity
  const bt = b.due_at ? new Date(b.due_at).getTime() : Infinity
  if (at !== bt) return at - bt
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
}
