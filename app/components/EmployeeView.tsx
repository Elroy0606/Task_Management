'use client'
import { useCallback, useMemo, useState } from 'react'
import { matchesWindow, type WindowFilter } from '@/lib/filters'
import { useStore } from '@/lib/store'
import { fmtLongDay, greeting } from '@/lib/time'
import { compareTasks, getUrgency } from '@/lib/urgency'
import { useNow } from '@/lib/useNow'
import AppHeader from './AppHeader'
import Icon, { type IconName } from './Icon'
import TaskCard from './TaskCard'
import TaskDetailSheet, { type DetailState } from './TaskDetailSheet'

const TABS: { id: WindowFilter; label: string; icon: IconName }[] = [
  { id: 'today', label: 'Today', icon: 'sun' },
  { id: 'week', label: 'This Week', icon: 'calendar' },
  { id: 'overdue', label: 'Overdue', icon: 'alert' },
  { id: 'done', label: 'Done', icon: 'check' },
]

export default function EmployeeView() {
  const { user, tasks, unreadByTask, loading } = useStore()
  const now = useNow()
  const [tab, setTab] = useState<WindowFilter>('today')
  const [detail, setDetail] = useState<DetailState>({ id: null, open: false })

  // Defence in depth: RLS already scopes rows to this user; filter again client-side.
  const mine = useMemo(() => tasks.filter((t) => t.assignee_id === user?.id && !t.archived_at), [tasks, user?.id])

  const counts = useMemo(() => {
    const c = {} as Record<WindowFilter, number>
    for (const t of TABS) c[t.id] = mine.filter((x) => matchesWindow(x, t.id, now)).length
    return c
  }, [mine, now])

  const list = useMemo(() => mine.filter((t) => matchesWindow(t, tab, now)).sort(compareTasks), [mine, tab, now])
  const unreadTasks = mine.filter((t) => unreadByTask.has(t.id))
  const atRisk = mine.filter((t) => ['red', 'overdue'].includes(getUrgency(t, now).level)).length

  const open = useCallback((id: string, focus?: DetailState['focus']) => setDetail({ id, open: true, focus }), [])
  const close = useCallback(() => setDetail((d) => ({ ...d, open: false })), [])

  return (
    <div className="min-h-dvh dashboard-enter">
      <AppHeader subtitle="My Tasks" />

      <main className="w-full max-w-6xl mx-auto px-4 md:px-6 pt-4 pb-nav">
        {/* Greeting + summary */}
        <section className="mb-4">
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-orange-600">{fmtLongDay(now)}</p>
          <h2 className="text-2xl md:text-3xl font-black tracking-tight text-slate-900">
            {greeting(now)}, {user?.full_name?.split(' ')[0]}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            <b>{counts.today}</b> due today
            {counts.overdue > 0 && (
              <>
                {' · '}
                <b className="text-red-700">{counts.overdue} overdue</b>
              </>
            )}
            {atRisk - counts.overdue > 0 && (
              <>
                {' · '}
                <b className="text-orange-700">{atRisk - counts.overdue} due very soon</b>
              </>
            )}
          </p>
        </section>

        {/* New-comment banner */}
        {unreadTasks.length > 0 && (
          <button
            onClick={() => open(unreadTasks[0].id, 'comments')}
            className="w-full mb-4 min-h-14 rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 text-white px-4 py-3 flex items-center gap-3 text-left shadow-lg shadow-orange-600/25 active:scale-[0.99]"
          >
            <span className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <Icon name="chat" className="w-5 h-5" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block font-black">
                New comment{unreadTasks.length > 1 ? 's' : ''} from your admin
              </span>
              <span className="block text-xs text-orange-50 truncate">
                {unreadTasks.length > 1 ? `On ${unreadTasks.length} tasks · tap to read the first` : unreadTasks[0].title}
              </span>
            </span>
            <Icon name="chevronDown" className="w-5 h-5 -rotate-90" />
          </button>
        )}

        {/* Desktop/tablet filter pills (mobile uses the bottom nav) */}
        <nav className="hidden md:flex gap-2 mb-5" aria-label="Filter tasks">
          {TABS.map((t) => (
            <FilterPill key={t.id} tab={t} active={tab === t.id} count={counts[t.id]} onClick={() => setTab(t.id)} />
          ))}
        </nav>

        {loading && mine.length === 0 ? (
          <SkeletonList />
        ) : list.length === 0 ? (
          <EmptyState tab={tab} />
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4">
            {list.map((t) => (
              <li key={t.id}>
                <TaskCard task={t} onOpen={open} />
              </li>
            ))}
          </ul>
        )}
      </main>

      {/* Mobile bottom nav — one-handed filter switching */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-orange-200 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]"
        style={{ paddingBottom: 'var(--safe-bottom)' }}
        aria-label="Filter tasks"
      >
        <div className="grid grid-cols-4 h-[var(--bottom-nav-h)]">
          {TABS.map((t) => {
            const active = tab === t.id
            const n = counts[t.id]
            return (
              <button
                key={t.id}
                onClick={() => {
                  setTab(t.id)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-black uppercase tracking-wide transition ${
                  active ? 'text-orange-600' : 'text-slate-500'
                }`}
              >
                {active && <span className="absolute top-0 inset-x-4 h-1 rounded-b-full bg-gradient-to-r from-orange-600 to-amber-500" />}
                <span className="relative">
                  <Icon name={t.icon} className="w-6 h-6" />
                  {n > 0 && (
                    <span
                      className={`absolute -top-1.5 -right-3 min-w-5 h-5 px-1 rounded-full text-[10px] font-black flex items-center justify-center tabular-nums ${
                        t.id === 'overdue' ? 'bg-red-600 text-white' : active ? 'bg-orange-600 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {n}
                    </span>
                  )}
                </span>
                {t.label}
              </button>
            )
          })}
        </div>
      </nav>

      <TaskDetailSheet state={detail} onClose={close} />
    </div>
  )
}

function FilterPill({ tab, active, count, onClick }: { tab: (typeof TABS)[number]; active: boolean; count: number; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 px-4 rounded-full border-2 flex items-center gap-2 text-xs font-black uppercase tracking-widest transition ${
        active ? 'bg-orange-600 border-orange-600 text-white shadow-md shadow-orange-600/30' : 'bg-white border-orange-200 text-slate-600 hover:border-orange-400'
      }`}
    >
      <Icon name={tab.icon} />
      {tab.label}
      <span
        className={`min-w-6 h-6 px-1.5 rounded-full text-[11px] flex items-center justify-center tabular-nums ${
          active ? 'bg-white/25' : tab.id === 'overdue' && count ? 'bg-red-600 text-white' : 'bg-orange-100 text-orange-800'
        }`}
      >
        {count}
      </span>
    </button>
  )
}

function EmptyState({ tab }: { tab: WindowFilter }) {
  const msg: Record<WindowFilter, string> = {
    today: 'Nothing due today. Check This Week for what’s coming up.',
    week: 'No open tasks this week. Enjoy the breather!',
    overdue: 'Nothing overdue — great job staying on top of it.',
    done: 'Completed tasks will show up here.',
    all: 'No tasks.',
  }
  return (
    <div className="rounded-3xl border-2 border-dashed border-orange-200 bg-white/60 px-6 py-12 text-center">
      <div className="w-14 h-14 mx-auto rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mb-3">
        <Icon name="check" className="w-7 h-7" />
      </div>
      <p className="font-bold text-slate-700">{msg[tab]}</p>
    </div>
  )
}

export function SkeletonList() {
  return (
    <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4" aria-busy="true">
      {[0, 1, 2].map((i) => (
        <li key={i} className="h-48 rounded-2xl bg-white border border-orange-100 animate-pulse" />
      ))}
    </ul>
  )
}
