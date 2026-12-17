import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import mascotFace from '@/assets/mascot-face.webp'
import { GlassLayer } from '@/components/liquid-glass'
import { SOFT_OPTICS } from './glass-optics'

const rocketIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12.8 15.9c4.6-2.3 6.8-6.4 7.1-9.9.1-1-.7-1.8-1.7-1.8-3.5.3-7.6 2.5-9.9 7.1" />
    <path d="m8.3 11.3-2.4.8c-.8.3-1.1 1.3-.6 2l1.9 2.7" />
    <path d="m12.7 15.7.8 2.4c.3.8 1.3 1.1 2 .6l2.7-1.9" />
    <circle cx="14.7" cy="9.3" r="1.35" />
    <path d="M6.5 17.5c-.9.5-1.7 1.4-2 2.6 1.2-.3 2.1-1.1 2.6-2" />
    <path d="M4.5 14.8 3.1 15c-.5 1.3-.3 2.7.7 3.7s2.4 1.2 3.7.7l.2-1.4" />
  </svg>
)

const chatIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 4.2c4.6 0 8.2 3.1 8.2 7 0 3.9-3.6 7-8.2 7-1 0-2-.2-2.9-.5L5 19.6c-.4.2-.9-.1-.8-.6l.6-2.6C3.8 15.2 3.4 13.7 3.4 12c0-3.9 3.6-7.8 8.6-7.8Z" />
    <path d="M8.2 12h.01M12 12h.01M15.8 12h.01" strokeWidth="2.2" />
  </svg>
)

type DockItem = {
  id: 'game' | 'chat'
  label: string
  hint: string
  icon: ReactNode
}

const ITEMS: DockItem[] = [
  { id: 'game', label: 'Игра', hint: 'мини-игра', icon: rocketIcon },
  { id: 'chat', label: 'Чат', hint: 'задать вопрос', icon: chatIcon },
]

/**
 * Liquid-glass mascot dock in the bottom-right corner.
 * A face orb opens an upward stack of round glass actions: Игра and Чат.
 */
export function MascotDock({ glass = true, onGame }: { glass?: boolean; onGame?: () => void }) {
  const [open, setOpen] = useState(false)
  const [toast, setToast] = useState<{ id: DockItem['id']; label: string } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const orbRef = useRef<HTMLButtonElement>(null)
  const toastTimer = useRef<number | null>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open])

  useEffect(() => () => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
  }, [])

  // Tell the 3D hero to take the phone out while the dock is open and put it
  // away when it closes (including outside-click / Escape / choosing an action).
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('portfolio:dock', { detail: { open } }))
  }, [open])

  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent('portfolio:dock', { detail: { open: false } }))
  }, [])

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    setOpen(false)
    orbRef.current?.focus()
  }

  const choose = (item: DockItem) => {
    if (item.id === 'game') {
      setOpen(false)
      if (onGame) onGame()
      else window.location.assign(new URL('./game/', window.location.href).href)
      return
    }
    setToast({ id: item.id, label: item.label })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2600)
    setOpen(false)
  }

  return (
    <div
      ref={rootRef}
      className={`mascot-dock${open ? ' is-open' : ''}${toast ? ' has-toast' : ''}`}
      onKeyDown={onKeyDown}
    >
      {toast && (
        <div className="mascot-dock__toast" role="status" aria-live="polite" key={toast.id}>
          <span className="mascot-dock__toast-icon" aria-hidden="true">{ITEMS.find((i) => i.id === toast.id)?.icon}</span>
          <span>
            <strong>{toast.label}</strong>
            <small>скоро появится</small>
          </span>
        </div>
      )}

      <div
        id="mascot-dock-actions"
        className="mascot-dock__actions"
        aria-hidden={!open}
        inert={!open ? true : undefined}
      >
        {ITEMS.map((item, index) => (
          <div
            key={item.id}
            className="mascot-bubble-wrap"
            style={{ '--dock-i': ITEMS.length - 1 - index } as CSSProperties}
          >
            <span className="mascot-bubble__label" aria-hidden="true">{item.label}</span>
            <button
              type="button"
              className="mascot-bubble"
              data-glass-host=""
              aria-label={`${item.label} — ${item.hint}`}
              onClick={() => choose(item)}
            >
              {glass && <GlassLayer material="clear" tint={0.05} pull={false} swell={false} optics={SOFT_OPTICS} except="#stage" />}
              {item.icon}
            </button>
          </div>
        ))}
      </div>

      <button
        ref={orbRef}
        type="button"
        className="mascot-orb"
        data-glass-host=""
        aria-expanded={open}
        aria-controls="mascot-dock-actions"
        aria-label={open ? 'Закрыть быстрые действия' : 'Открыть быстрые действия'}
        onClick={() => setOpen((value) => !value)}
      >
        {glass && <GlassLayer material="clear" tint={0.04} pull={false} swell={false} optics={SOFT_OPTICS} except="#stage" />}
        <span className="mascot-orb__glow" aria-hidden="true" />
        <img className="mascot-orb__face" src={mascotFace} alt="" draggable={false} width={320} height={320} />
        <span className="mascot-orb__glint" aria-hidden="true" />
      </button>
    </div>
  )
}
