// lib/userRules.ts — input rules for accounts. Shared by the admin form and the API routes.
import type { NewUserInput, Role, UserPatch } from './types'

export const MIN_PASSWORD = 10
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string }

const cleanText = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** Accounts are always created as staff. Any role sent in the request is ignored. */
export function validateNewUser(body: unknown): Validated<NewUserInput> {
  const b = (body ?? {}) as Record<string, unknown>
  const email = cleanText(b.email, 200).toLowerCase()
  const password = typeof b.password === 'string' ? b.password : ''
  const full_name = cleanText(b.full_name, 100)
  const job_title = cleanText(b.job_title, 100) || null
  if (!EMAIL.test(email)) return { ok: false, error: 'Enter a valid email address.' }
  if (password.length < MIN_PASSWORD) return { ok: false, error: `Temporary password must be at least ${MIN_PASSWORD} characters.` }
  if (!full_name) return { ok: false, error: 'Enter the person’s name.' }
  return { ok: true, value: { email, password, full_name, job_title } }
}

/** Name, job title and active status only. Role changes have their own route. */
export function validateUserPatch(body: unknown): Validated<UserPatch> {
  const b = (body ?? {}) as Record<string, unknown>
  const patch: UserPatch = {}
  if ('full_name' in b) {
    const name = cleanText(b.full_name, 100)
    if (!name) return { ok: false, error: 'Name cannot be empty.' }
    patch.full_name = name
  }
  if ('job_title' in b) patch.job_title = cleanText(b.job_title, 100) || null
  if ('active' in b) {
    if (typeof b.active !== 'boolean') return { ok: false, error: 'Active must be true or false.' }
    patch.active = b.active
  }
  if (Object.keys(patch).length === 0) return { ok: false, error: 'Nothing to change.' }
  return { ok: true, value: patch }
}

export function validateRole(v: unknown): Role | null {
  return v === 'admin' || v === 'supervisor' || v === 'staff' ? v : null
}

/** Ranks used to decide whether a change is a promotion or a demotion. */
export const ROLE_RANK: Record<Role, number> = { staff: 1, supervisor: 2, admin: 3 }

export function validateStaffIds(v: unknown): { ok: true; ids: string[] } | { ok: false; error: string } {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && UUID.test(x))) {
    return { ok: false, error: 'staffIds must be a list of person IDs.' }
  }
  return { ok: true, ids: [...new Set(v as string[])] }
}

export const isUuid = (v: string) => UUID.test(v)
