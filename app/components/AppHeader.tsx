'use client'
import { resetDemo } from '@/lib/repo/demoRepo'
import { useStore } from '@/lib/store'
import { APP_TZ_LABEL, fmtDayLabel, fmtTime } from '@/lib/time'
import { useNow } from '@/lib/useNow'
import { Avatar } from './Badges'
import Icon from './Icon'

/** Sticky brand header — same gradient + type treatment as Celsun Inventory. */
export default function AppHeader({ subtitle }: { subtitle: string }) {
  const { user, signOut, mode, refresh, unreadByTask } = useStore()
  const now = useNow()
  const unread = [...unreadByTask.values()].reduce((a, b) => a + b, 0)

  return (
    <header className="bg-gradient-to-r from-orange-600 via-orange-500 to-yellow-500 sticky top-0 z-50 shadow-md w-full pt-safe">
      <div className="w-full max-w-[1600px] mx-auto px-4 md:px-6 py-2.5 flex items-center gap-2 md:gap-4">
        <div className="min-w-0">
          <h1 className="text-white text-base md:text-xl font-black tracking-tighter leading-none">
            CELSUN <span className="text-orange-100/90">Tasks</span>
          </h1>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-100/90 truncate mt-0.5">{subtitle}</p>
        </div>

        <div className="ml-auto flex items-center gap-2 md:gap-3 shrink-0">
          <span className="hidden md:inline text-white/90 text-[11px] font-black bg-black/15 px-3 py-1.5 rounded-full tabular-nums">
            {fmtDayLabel(now, now)} · {fmtTime(now)} {APP_TZ_LABEL}
          </span>
          {unread > 0 && (
            <span className="text-white text-[10px] font-black bg-black/25 px-2.5 py-1.5 rounded-full flex items-center gap-1" title={`${unread} unread comments`}>
              <Icon name="chat" className="w-3.5 h-3.5" /> {unread}
            </span>
          )}
          <span className="hidden sm:flex items-center gap-2 text-white">
            <Avatar name={user?.full_name} size="sm" />
            <span className="text-xs font-bold max-w-[10rem] truncate">{user?.full_name}</span>
            <span className="text-[10px] font-black bg-black/20 px-2 py-0.5 rounded-full uppercase">{user?.role}</span>
          </span>
          {mode === 'demo' && (
            <button
              onClick={() => {
                resetDemo()
                refresh()
              }}
              className="bg-white/10 text-white px-3 min-h-11 rounded-xl text-[10px] font-black uppercase border border-white/20 hover:bg-white/20 transition hidden sm:flex items-center gap-1"
              title="Re-seed demo data relative to now"
            >
              <Icon name="refresh" className="w-3.5 h-3.5" /> Reset demo
            </button>
          )}
          <button
            onClick={signOut}
            className="bg-white/10 text-white px-3 md:px-4 min-h-11 rounded-xl text-[10px] font-black uppercase border border-white/20 hover:bg-white/20 transition whitespace-nowrap flex items-center gap-1.5"
            aria-label="Sign out"
          >
            <Icon name="logout" className="w-4 h-4" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  )
}
