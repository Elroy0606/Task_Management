// lib/time.ts — team-timezone helpers used by the UI.
import { APP_TZ, APP_TZ_LABEL, EOD_HOUR, EOD_MINUTE, WEEK_END_DAY } from './config'
import { zonedAt, zonedParts, zonedToUtc } from './tzcore'

export { APP_TZ_LABEL }

export const MIN = 60_000
export const HOUR = 60 * MIN
export const DAY = 24 * HOUR

export const parts = (d: Date) => zonedParts(d, APP_TZ)
export const at = (from: Date, dayOffset: number, h: number, m: number) => zonedAt(from, dayOffset, h, m, APP_TZ)

export const startOfDay = (d: Date, offset = 0) => at(d, offset, 0, 0)
export const endOfDay = (d: Date, offset = 0) => new Date(startOfDay(d, offset + 1).getTime() - 1)
export const eodOf = (d: Date, offset = 0) => at(d, offset, EOD_HOUR, EOD_MINUTE)

/** Days from `d` until the configured last working day (0 if today is that day). */
export function daysToWeekEnd(d: Date): number {
  return (WEEK_END_DAY - parts(d).weekday + 7) % 7
}
/** End (23:59:59) of the current team week — used by the "This Week" filter. */
export const endOfWeek = (d: Date) => endOfDay(d, daysToWeekEnd(d))
/** EOD on the last working day — used by the "End of week" deadline preset. */
export const eodOfWeek = (d: Date) => eodOf(d, daysToWeekEnd(d))

export const sameZonedDay = (a: Date, b: Date) => {
  const pa = parts(a)
  const pb = parts(b)
  return pa.year === pb.year && pa.month === pb.month && pa.day === pb.day
}

const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: APP_TZ, hour: 'numeric', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: APP_TZ, weekday: 'short', day: 'numeric', month: 'short' })
const longFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: APP_TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

export const fmtTime = (d: Date) => timeFmt.format(d)
export const fmtLongDay = (d: Date) => longFmt.format(d)

/** "Today", "Tomorrow", "Yesterday" or "Thu, Dec 10". */
export function fmtDayLabel(d: Date, now: Date): string {
  if (sameZonedDay(d, now)) return 'Today'
  if (sameZonedDay(d, startOfDay(now, 1))) return 'Tomorrow'
  if (sameZonedDay(d, startOfDay(now, -1))) return 'Yesterday'
  return dayFmt.format(d)
}

/** "Today 5:00 PM", "Thu, Dec 10 11:00 AM". */
export const fmtWhen = (d: Date, now: Date) => `${fmtDayLabel(d, now)} ${fmtTime(d)}`

/** 2d 4h · 2h 15m · 35m · <1m */
export function fmtDuration(ms: number): string {
  const abs = Math.abs(ms)
  if (abs < MIN) return '<1m'
  const d = Math.floor(abs / DAY)
  const h = Math.floor((abs % DAY) / HOUR)
  const m = Math.floor((abs % HOUR) / MIN)
  if (d > 0) return h ? `${d}d ${h}h` : `${d}d`
  if (h > 0) return m ? `${h}h ${m}m` : `${h}h`
  return `${m}m`
}

export function fmtAgo(iso: string, now: Date): string {
  const ms = now.getTime() - new Date(iso).getTime()
  if (ms < MIN) return 'just now'
  if (ms < DAY) return `${fmtDuration(ms)} ago`
  return fmtWhen(new Date(iso), now)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** UTC instant -> "YYYY-MM-DDTHH:mm" wall time in the team TZ (for <input type="datetime-local">). */
export function toInputValue(d: Date): string {
  const p = parts(d)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/** "YYYY-MM-DDTHH:mm" typed in the team TZ -> UTC instant. */
export function fromInputValue(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v)
  if (!m) return null
  return zonedToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], APP_TZ)
}

/** "HH:mm" today in the team TZ -> UTC instant. */
export function todayAtInput(v: string, now: Date): Date | null {
  const m = /^(\d{2}):(\d{2})$/.exec(v)
  if (!m) return null
  return at(now, 0, +m[1], +m[2])
}

export function toTimeInputValue(d: Date): string {
  const p = parts(d)
  return `${pad(p.hour)}:${pad(p.minute)}`
}

export function greeting(now: Date): string {
  const h = parts(now).hour
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
