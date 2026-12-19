'use client'
import { useStore } from '@/lib/store'
import Icon from './Icon'

export default function Toasts() {
  const { toasts } = useStore()
  return (
    <div
      className="fixed z-[100] inset-x-0 flex flex-col items-center gap-2 pointer-events-none px-4 bottom-[calc(var(--bottom-nav-h)+var(--safe-bottom)+0.75rem)] md:bottom-6"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast-in pointer-events-auto max-w-sm w-full sm:w-auto rounded-2xl px-4 py-3 shadow-xl text-sm font-bold flex items-center gap-2 ${
            t.kind === 'error' ? 'bg-red-600 text-white' : 'bg-slate-900 text-white'
          }`}
          role={t.kind === 'error' ? 'alert' : 'status'}
        >
          <Icon name={t.kind === 'error' ? 'alert' : 'check'} className="w-5 h-5" />
          {t.text}
        </div>
      ))}
    </div>
  )
}
