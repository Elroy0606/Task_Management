// lib/tzcore.ts
// Dependency-free timezone math. Kept import-free on purpose so the Node seed
// script (scripts/seed.ts, run with native type stripping) can share it.
//
// All timestamps are stored as UTC (timestamptz). Every "wall clock" concept —
// "today", "EOD", "end of week", the datetime the admin typed — is evaluated in
// the team timezone, never the device timezone, so a phone set to the wrong
// zone still shows correct deadlines.

export type ZonedParts = {
  year: number
  month: number // 1-12
  day: number
  hour: number
  minute: number
  second: number
  weekday: number // 0 = Sunday … 6 = Saturday
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
const partsFormatters = new Map<string, Intl.DateTimeFormat>()

function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      weekday: 'short',
    })
    partsFormatters.set(tz, f)
  }
  return f
}

export function zonedParts(date: Date, tz: string): ZonedParts {
  const out: Record<string, string> = {}
  for (const p of partsFormatter(tz).formatToParts(date)) out[p.type] = p.value
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    second: Number(out.second),
    weekday: WEEKDAYS[out.weekday] ?? 0,
  }
}

/** Offset of `tz` from UTC at instant `date`, in ms (IST = +19_800_000). */
export function tzOffsetMs(date: Date, tz: string): number {
  const p = zonedParts(date, tz)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUtc - Math.floor(date.getTime() / 1000) * 1000
}

/** Convert a wall-clock time in `tz` to the UTC instant. DST-safe (two-pass). */
export function zonedToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  tz: string,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute)
  const off1 = tzOffsetMs(new Date(guess), tz)
  let t = guess - off1
  const off2 = tzOffsetMs(new Date(t), tz)
  if (off2 !== off1) t = guess - off2
  return new Date(t)
}

/** Wall-clock time `hour:minute` on the team-calendar day `dayOffset` days from `from`. */
export function zonedAt(from: Date, dayOffset: number, hour: number, minute: number, tz: string): Date {
  const p = zonedParts(from, tz)
  // Date.UTC normalises day overflow (e.g. Dec 32 -> Jan 1).
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + dayOffset))
  return zonedToUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hour, minute, tz)
}
