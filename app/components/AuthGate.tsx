'use client'
import { useEffect, useState } from 'react'
import { demoAccounts } from '@/lib/repo/demoRepo'
import { useStore } from '@/lib/store'
import type { Profile } from '@/lib/types'
import { Avatar } from './Badges'
import Icon from './Icon'
import { Spinner } from './TaskDetailSheet'

export default function AuthGate() {
  const { signIn, mode } = useStore()
  const [mounted, setMounted] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [accounts, setAccounts] = useState<Profile[]>([])

  useEffect(() => {
    // Demo accounts come from localStorage, so read them after mount (not during SSR).
    const t = setTimeout(() => {
      if (mode === 'demo') setAccounts(demoAccounts())
      setMounted(true)
    }, 60)
    return () => clearTimeout(t)
  }, [mode])

  async function go(e: string, p: string, tag: string) {
    setBusy(tag)
    setError(null)
    try {
      await signIn(e, p)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="min-h-dvh bg-slate-950 flex items-center justify-center p-4 overflow-hidden relative pt-safe pb-safe">
      <div className="auth-orb auth-orb-1" />
      <div className="auth-orb auth-orb-2" />
      <div className="auth-orb auth-orb-3" />
      <div
        className="absolute inset-0 opacity-[0.07] pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(rgba(249,115,22,1) 1px, transparent 1px), linear-gradient(90deg, rgba(249,115,22,1) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />
      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-40">
        <div className="auth-scanline" />
      </div>
      <div className="hidden sm:block absolute top-6 left-6 w-12 h-12 border-t-2 border-l-2 border-orange-600/40 rounded-tl-xl pointer-events-none" />
      <div className="hidden sm:block absolute top-6 right-6 w-12 h-12 border-t-2 border-r-2 border-orange-600/40 rounded-tr-xl pointer-events-none" />
      <div className="hidden sm:block absolute bottom-6 left-6 w-12 h-12 border-b-2 border-l-2 border-orange-600/40 rounded-bl-xl pointer-events-none" />
      <div className="hidden sm:block absolute bottom-6 right-6 w-12 h-12 border-b-2 border-r-2 border-orange-600/40 rounded-br-xl pointer-events-none" />

      <div className={`relative z-10 w-full max-w-md transition-all duration-700 ease-out ${mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}>
        <div className="absolute -inset-px bg-gradient-to-br from-orange-600 via-amber-500 to-orange-700 rounded-[32px] opacity-60 blur-[2px]" />
        <div className="relative bg-slate-900 rounded-[30px] p-6 sm:p-10 border border-orange-500/20 overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-orange-500/40 to-transparent" />

          <div className="text-center mb-8">
            <div className="w-16 h-16 mx-auto mb-5 rounded-2xl bg-gradient-to-br from-orange-600 to-amber-500 flex items-center justify-center shadow-xl shadow-orange-600/40">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            </div>
            <h1 className="text-4xl font-black text-white tracking-tighter uppercase">CELSUN</h1>
            <div className="flex items-center justify-center gap-3 mt-3">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent to-orange-600/40" />
              <span className="text-[10px] font-black text-orange-500 uppercase tracking-[0.3em] whitespace-nowrap">Task & Deadline Tracker</span>
              <div className="h-px flex-1 bg-gradient-to-l from-transparent to-orange-600/40" />
            </div>
          </div>

          {mode === 'demo' ? (
            <div>
              <p className="text-xs text-slate-400 mb-4 text-center leading-relaxed">
                <span className="font-black text-amber-400 uppercase tracking-widest">Demo mode</span>
                <br />
                Supabase isn&apos;t configured, so data lives in this browser. Pick an account — try admin in one tab and an employee in another.
              </p>
              <ul className="space-y-2">
                {accounts.map((a) => (
                  <li key={a.id}>
                    <button
                      onClick={() => go(a.email!, '', a.id)}
                      disabled={!!busy}
                      className="w-full min-h-14 flex items-center gap-3 rounded-2xl bg-slate-800 border-2 border-slate-700 hover:border-orange-500 px-4 text-left transition active:scale-[0.98] disabled:opacity-60"
                    >
                      <Avatar name={a.full_name} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-white truncate">{a.full_name}</span>
                        <span className="block text-[11px] text-slate-400 truncate">{a.job_title}</span>
                      </span>
                      <span
                        className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-full ${
                          a.role === 'admin' ? 'bg-orange-600 text-white' : 'bg-slate-700 text-slate-300'
                        }`}
                      >
                        {busy === a.id ? <Spinner /> : a.role === 'admin' ? 'Admin' : 'Staff'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                go(email, password, 'form')
              }}
              className="space-y-5"
            >
              <label className="block">
                <span className="text-[10px] font-black text-orange-400 uppercase tracking-[0.25em] block mb-2">Email Address</span>
                <input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@celsunecoenergy.com"
                  required
                  className="w-full px-5 py-4 bg-slate-800 border-2 border-slate-700 rounded-2xl focus:border-orange-500 focus:outline-none font-semibold text-white text-base transition-all placeholder:text-slate-600 caret-orange-500 hover:border-slate-600"
                />
              </label>
              <label className="block">
                <span className="text-[10px] font-black text-orange-400 uppercase tracking-[0.25em] block mb-2">Password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full px-5 py-4 bg-slate-800 border-2 border-slate-700 rounded-2xl focus:border-orange-500 focus:outline-none font-semibold text-white text-base transition-all placeholder:text-slate-600 caret-orange-500 hover:border-slate-600"
                />
              </label>
              <button
                type="submit"
                disabled={!!busy}
                className="relative w-full overflow-hidden bg-gradient-to-r from-orange-600 to-amber-500 hover:from-orange-500 hover:to-amber-400 text-white font-black py-4 rounded-2xl mt-2 transition-all active:scale-95 disabled:opacity-60 uppercase tracking-[0.2em] text-sm shadow-lg shadow-orange-700/40 border-b-4 border-orange-800"
              >
                {busy ? (
                  <span className="flex items-center justify-center gap-3">
                    <Spinner /> Verifying Identity…
                  </span>
                ) : (
                  'Authorize Access'
                )}
              </button>
            </form>
          )}

          {error && (
            <p role="alert" className="mt-4 text-sm font-bold text-red-400 text-center">
              {error}
            </p>
          )}

          <div className="mt-8 flex items-center justify-center gap-2">
            <Icon name="lock" className="w-3.5 h-3.5 text-orange-700/70" />
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-600">Secure Encrypted Connection</span>
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-orange-500/20 to-transparent" />
        </div>
      </div>
    </div>
  )
}
