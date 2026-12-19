// lib/filters.ts — deadline-window filters & grouping shared by both views.
import { endOfDay, endOfWeek, startOfDay } from './time'
import { getUrgency, type UrgencyLevel } from './urgency'
import type { Task } from './types'

export type WindowFilter = 'all' | 'today' | 'week' | 'overdue' | 'done'

export const WINDOW_LABELS: Record<WindowFilter, string> = {
  all: 'All Active',
  today: 'Today',
  week: 'This Week',
  overdue: 'Overdue',
  done: 'Done',
}

const due = (t: Task) => (t.due_at ? new Date(t.due_at).getTime() : null)
const active = (t: Task) => t.status !== 'completed'

export function matchesWindow(t: Task, w: WindowFilter, now: Date): boolean {
  const d = due(t)
  switch (w) {
    case 'all':
      return active(t)
    case 'today': // everything that must be dealt with today, including anything already overdue
      return active(t) && d !== null && d <= endOfDay(now).getTime()
    case 'week': // includes no-deadline tasks so they aren't invisible
      return active(t) && (d === null || d <= endOfWeek(now).getTime())
    case 'overdue':
      return active(t) && d !== null && d < now.getTime()
    case 'done':
      return t.status === 'completed'
  }
}

export function isDoneToday(t: Task, now: Date): boolean {
  return t.status === 'completed' && !!t.completed_at && new Date(t.completed_at) >= startOfDay(now)
}

export type GroupBy = 'employee' | 'status' | 'urgency' | 'tag'

export const URGENCY_ORDER: UrgencyLevel[] = ['overdue', 'red', 'amber', 'green', 'none', 'done']
export const URGENCY_GROUP_LABELS: Record<UrgencyLevel, string> = {
  overdue: 'Overdue',
  red: 'Due very soon',
  amber: 'Due soon',
  green: 'On track',
  none: 'No deadline',
  done: 'Completed',
}

export function groupKey(t: Task, by: GroupBy, now: Date): string {
  switch (by) {
    case 'employee':
      return t.assignee_id
    case 'status':
      return t.status
    case 'urgency':
      return getUrgency(t, now).level
    case 'tag':
      return t.tag || '—'
  }
}
