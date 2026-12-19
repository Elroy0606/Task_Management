'use client'
// Responsive overlay: slide-up bottom sheet on phones (< 768px),
// right-hand slide-over panel on tablet/desktop. Uses dvh + safe-area padding
// so mobile browser chrome and the home indicator never cover the actions.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Icon from './Icon'

interface Props {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  /** Sticky footer (composer, submit buttons). */
  footer?: ReactNode
  width?: 'md' | 'lg'
}

export default function Sheet({ open, onClose, title, children, footer, width = 'md' }: Props) {
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mount/unmount animation
      setMounted(true)
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
      return () => cancelAnimationFrame(r)
    }
    setShown(false)
    const t = setTimeout(() => setMounted(false), 280)
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!mounted) return null

  const w = width === 'lg' ? 'md:w-[560px]' : 'md:w-[480px]'

  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true">
      <button
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        className={`absolute inset-0 bg-slate-950/50 backdrop-blur-[2px] transition-opacity duration-300 ${shown ? 'opacity-100' : 'opacity-0'}`}
      />
      <div
        className={`absolute flex flex-col bg-orange-50 shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]
          inset-x-0 bottom-0 max-h-[92dvh] rounded-t-3xl
          md:inset-x-auto md:right-0 md:top-0 md:bottom-0 md:max-h-none md:h-dvh md:rounded-none md:rounded-l-3xl ${w}
          ${shown ? 'translate-y-0 md:translate-x-0' : 'translate-y-full md:translate-y-0 md:translate-x-full'}`}
      >
        {/* Grab handle (mobile) */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
          <span className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>
        <header className="flex items-start gap-3 px-4 md:px-6 pt-2 md:pt-6 pb-3 border-b border-orange-200/70">
          <div className="flex-1 min-w-0">{title}</div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="w-11 h-11 -mr-1 shrink-0 rounded-xl flex items-center justify-center text-slate-500 hover:bg-orange-100 active:scale-95 transition"
            aria-label="Close panel"
          >
            <Icon name="x" className="w-5 h-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 md:px-6 py-4">{children}</div>
        {footer && <div className="border-t border-orange-200/70 bg-white/80 backdrop-blur px-4 md:px-6 pt-3 pb-safe">{footer}</div>}
      </div>
    </div>
  )
}
