// lib/config.ts
// Team-wide settings. Override any of these in .env.local.

/** IANA timezone every deadline is evaluated in. Celsun HQ is in India. */
export const APP_TZ = process.env.NEXT_PUBLIC_APP_TZ || 'Asia/Kolkata'
/** Short label shown next to times so nobody wonders which zone they're in. */
export const APP_TZ_LABEL = process.env.NEXT_PUBLIC_APP_TZ_LABEL || 'IST'

/** End-of-Day cut-off, team local time. Default 6:00 PM. */
const [eodH, eodM] = (process.env.NEXT_PUBLIC_EOD_TIME || '18:00').split(':').map(Number)
export const EOD_HOUR = Number.isFinite(eodH) ? eodH : 18
export const EOD_MINUTE = Number.isFinite(eodM) ? eodM : 0

/** Last working day of the week (0 = Sun … 6 = Sat). Default Saturday (6-day week). */
const weekEnd = Number(process.env.NEXT_PUBLIC_WEEK_END_DAY ?? 6)
export const WEEK_END_DAY = weekEnd >= 0 && weekEnd <= 6 ? weekEnd : 6

/** Supabase credentials. When either is missing the app runs in local Demo Mode. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
export const DEMO_MODE = !SUPABASE_URL || !SUPABASE_ANON_KEY

/** Urgency thresholds (fraction of the task window remaining). */
export const URGENCY = {
  amberBelow: 0.5,
  redBelow: 0.2,
  /** For short tasks (window ≤ shortWindowMs) anything under this is red regardless of ratio. */
  shortRedUnderMs: 60 * 60 * 1000,
  shortWindowMs: 12 * 60 * 60 * 1000,
}
