'use client'
// lib/useNow.ts — one shared ticking clock for every countdown on screen.
// A single interval (not one per card) keeps 100+ cards cheap to render.
import { useSyncExternalStore } from 'react'

const TICK_MS = 15_000
let now = Date.now()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null

function tick() {
  now = Date.now()
  listeners.forEach((l) => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  if (!timer) {
    tick()
    timer = setInterval(tick, TICK_MS)
    // Catch up instantly when a phone wakes / tab regains focus.
    document.addEventListener('visibilitychange', tick)
  }
  return () => {
    listeners.delete(cb)
    if (!listeners.size && timer) {
      clearInterval(timer)
      timer = null
      document.removeEventListener('visibilitychange', tick)
    }
  }
}

const getSnapshot = () => now

export function useNow(): Date {
  const t = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return new Date(t)
}
