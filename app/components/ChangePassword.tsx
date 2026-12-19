'use client'
// Shown before the app when an admin created the account or reset the password.
import { useState } from 'react'
import { repo } from '@/lib/repo'
import { useStore } from '@/lib/store'
import { MIN_PASSWORD } from '@/lib/userRules'
import Icon from './Icon'
import { Spinner } from './TaskDetailSheet'

const inputCls =
  'w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-3 text-base font-medium text-slate-900 focus:border-orange-500 focus:outline-none'

export default function ChangePassword() {
  const { user, signOut, refreshSession, toast } = useStore()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setError(null)
    if (pw.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`)
    if (pw !== pw2) return setError('The two passwords do not match.')
    setSaving(true)
    try {
      await repo.changeOwnPassword(pw)
      toast('ok', 'Password updated')
      await refreshSession()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-dvh bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl">
        <p className="text-[10px] font-black uppercase tracking-[0.25em] text-orange-600">Welcome, {user?.full_name?.split(' ')[0]}</p>
        <h1 className="text-2xl font-black text-slate-900 mt-1">Choose your password</h1>
        <p className="text-sm text-slate-600 mt-2">
          Your administrator set a temporary password. Choose your own before you continue.
        </p>
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label className="block">
            <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-orange-600 mb-1.5">New password</span>
            <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-orange-600 mb-1.5">Confirm password</span>
            <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={inputCls} />
          </label>
          {error && (
            <p role="alert" className="text-sm font-bold text-red-700 flex items-center gap-1.5">
              <Icon name="alert" /> {error}
            </p>
          )}
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 text-white font-black uppercase tracking-[0.15em] text-sm py-4 flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving && <Spinner />} Save and continue
          </button>
        </form>
        <button onClick={signOut} className="mt-4 w-full min-h-11 text-sm font-black text-slate-500 underline underline-offset-4">
          Sign out instead
        </button>
      </div>
    </div>
  )
}
