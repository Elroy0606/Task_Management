'use client'
// lib/store.tsx — app state: session, RLS-scoped snapshot, optimistic actions,
// realtime refresh, and derived lookups (names, unread counts, read receipts).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { repo, type Snapshot } from './repo'
import type { NewTaskInput, Profile, SessionUser, Task, TaskComment, TaskPatch } from './types'

type Toast = { id: number; kind: 'ok' | 'error'; text: string }

interface Store extends Snapshot {
  user: SessionUser | null
  authReady: boolean
  loading: boolean
  mode: 'supabase' | 'demo'
  toasts: Toast[]
  profileById: Map<string, Profile>
  staff: Profile[]
  commentsByTask: Map<string, TaskComment[]>
  unreadByTask: Map<string, number>
  /** Latest time the task's assignee read its comments (admins only see this). */
  assigneeReadAt: (task: Task) => string | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Re-reads the signed-in user's profile (role, must-change flag, etc.). */
  refreshSession: () => Promise<void>
  refresh: () => Promise<void>
  createTasks: (input: NewTaskInput, assigneeIds: string[]) => Promise<boolean>
  updateTask: (id: string, patch: TaskPatch, okText?: string) => Promise<boolean>
  addComment: (taskId: string, body: string) => Promise<boolean>
  markRead: (taskId: string) => void
  /** Runs a write, shows the result as a toast, then reloads. Returns false and shows the error on failure. */
  run: (okText: string, action: () => Promise<void>) => Promise<boolean>
  toast: (kind: Toast['kind'], text: string) => void
}

const EMPTY: Snapshot = { profiles: [], tasks: [], comments: [], reads: [], links: [] }
const Ctx = createContext<Store | null>(null)

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside <StoreProvider>')
  return s
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [snap, setSnap] = useState<Snapshot>(EMPTY)
  const [loading, setLoading] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)

  const toast = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++toastId.current
    setToasts((t) => [...t.slice(-2), { id, kind, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 2600)
  }, [])

  // ── Auth ──
  const syncSession = useCallback(async () => {
    const u = await repo.getSession().catch(() => null)
    setUser(u)
    if (!u) setSnap(EMPTY)
    setAuthReady(true)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial session restore
    syncSession()
    return repo.onAuthChange(syncSession)
  }, [syncSession])

  // ── Data ──
  const refresh = useCallback(async () => {
    try {
      setSnap(await repo.load())
    } catch (e) {
      toast('error', `Couldn't load tasks: ${(e as Error).message}`)
    }
  }, [toast])

  useEffect(() => {
    if (!user) return
    let timer: ReturnType<typeof setTimeout> | null = null
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on sign-in
    setLoading(true)
    refresh().finally(() => setLoading(false))
    // Debounce bursts (a status change emits a task update + a status comment).
    const unsub = repo.subscribe(() => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(refresh, 250)
    })
    // Realtime can drop on mobile networks; re-sync when the app comes back.
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      unsub()
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [user, refresh])

  // ── Actions ──
  const signIn = useCallback(async (email: string, password: string) => {
    await repo.signIn(email, password)
    await syncSession()
  }, [syncSession])

  const signOut = useCallback(async () => {
    await repo.signOut()
    await syncSession()
  }, [syncSession])

  const createTasks = useCallback(
    async (input: NewTaskInput, ids: string[]) => {
      try {
        await repo.createTasks(input, ids)
        toast('ok', ids.length > 1 ? `Assigned to ${ids.length} people` : 'Task assigned')
        await refresh()
        return true
      } catch (e) {
        toast('error', (e as Error).message)
        return false
      }
    },
    [refresh, toast],
  )

  const updateTask = useCallback(
    async (id: string, patch: TaskPatch, okText?: string) => {
      const prev = snap.tasks
      // Optimistic: the tap feels instant even on a slow site connection.
      setSnap((s) => ({
        ...s,
        tasks: s.tasks.map((t) =>
          t.id === id
            ? {
                ...t,
                ...patch,
                completed_at:
                  patch.status === 'completed' && t.status !== 'completed'
                    ? new Date().toISOString()
                    : patch.status && patch.status !== 'completed'
                      ? null
                      : t.completed_at,
              }
            : t,
        ),
      }))
      try {
        await repo.updateTask(id, patch)
        if (okText) toast('ok', okText)
        await refresh()
        return true
      } catch (e) {
        setSnap((s) => ({ ...s, tasks: prev }))
        toast('error', (e as Error).message)
        return false
      }
    },
    [snap.tasks, refresh, toast],
  )

  const addComment = useCallback(
    async (taskId: string, body: string) => {
      try {
        await repo.addComment(taskId, body)
        await repo.markRead(taskId)
        await refresh()
        return true
      } catch (e) {
        toast('error', (e as Error).message)
        return false
      }
    },
    [refresh, toast],
  )

  const run = useCallback(
    async (okText: string, action: () => Promise<void>) => {
      try {
        await action()
        toast('ok', okText)
        await refresh()
        return true
      } catch (e) {
        toast('error', (e as Error).message)
        return false
      }
    },
    [refresh, toast],
  )

  const markRead = useCallback(
    (taskId: string) => {
      const now = new Date().toISOString()
      setSnap((s) => {
        if (!user) return s
        const others = s.reads.filter((r) => !(r.task_id === taskId && r.user_id === user.id))
        return { ...s, reads: [...others, { task_id: taskId, user_id: user.id, last_read_at: now }] }
      })
      repo.markRead(taskId).catch(() => {})
    },
    [user],
  )

  // ── Derived ──
  const derived = useMemo(() => {
    const profileById = new Map(snap.profiles.map((p) => [p.id, p]))
    // Only active staff can be assigned work.
    const staff = snap.profiles.filter((p) => p.role === 'staff' && p.active !== false)
    const commentsByTask = new Map<string, TaskComment[]>()
    for (const c of snap.comments) {
      const list = commentsByTask.get(c.task_id) ?? []
      list.push(c)
      commentsByTask.set(c.task_id, list)
    }
    const readsKey = new Map(snap.reads.map((r) => [`${r.task_id}:${r.user_id}`, r.last_read_at]))
    const unreadByTask = new Map<string, number>()
    if (user) {
      for (const [taskId, list] of commentsByTask) {
        const seen = readsKey.get(`${taskId}:${user.id}`) ?? ''
        const n = list.filter((c) => c.author_id !== user.id && c.created_at > seen).length
        if (n) unreadByTask.set(taskId, n)
      }
    }
    const assigneeReadAt = (t: Task) => readsKey.get(`${t.id}:${t.assignee_id}`) ?? null
    return { profileById, staff, commentsByTask, unreadByTask, assigneeReadAt }
  }, [snap, user])

  const value: Store = {
    ...snap,
    ...derived,
    user,
    authReady,
    loading,
    mode: repo.mode,
    toasts,
    signIn,
    signOut,
    refreshSession: syncSession,
    refresh,
    createTasks,
    updateTask,
    addComment,
    markRead,
    run,
    toast,
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
