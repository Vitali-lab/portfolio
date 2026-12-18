import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import phoneIcon from '@/assets/phone-dock.svg'
import { GlassLayer } from '@/components/liquid-glass'
import { SOFT_OPTICS } from './glass-optics'

/**
 * Bottom-right launcher: a single liquid-glass orb with a phone icon.
 * Pressing it starts the camera dive into the mascot's phone and opens the
 * in-phone menu (Багмен / Чат) — the old floating bubble stack is gone.
 */
export function MascotDock({ glass = true, onPhone }: { glass?: boolean; onPhone?: () => void }) {
  const [pressed, setPressed] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const orbRef = useRef<HTMLButtonElement>(null)
  const pressTimer = useRef<number | null>(null)

  useEffect(() => () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current)
  }, [])

  const trigger = () => {
    setPressed(true)
    if (pressTimer.current) window.clearTimeout(pressTimer.current)
    pressTimer.current = window.setTimeout(() => setPressed(false), 520)
    if (onPhone) onPhone()
    else window.dispatchEvent(new CustomEvent('portfolio:phone-request'))
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    orbRef.current?.focus()
  }

  return (
    <div ref={rootRef} className={`mascot-dock mascot-dock--phone${pressed ? ' is-launching' : ''}`} onKeyDown={onKeyDown}>
      <button
        ref={orbRef}
        type="button"
        className="mascot-orb mascot-orb--phone"
        data-glass-host=""
        aria-label="Открыть меню телефона"
        title="Телефон: игры и чат"
        onClick={trigger}
      >
        {glass && <GlassLayer material="clear" tint={0.04} pull={false} swell={false} optics={SOFT_OPTICS} except="#stage" />}
        <span className="mascot-orb__glow" aria-hidden="true" />
        <img className="mascot-orb__icon" src={phoneIcon} alt="" draggable={false} width={256} height={256} />
        <span className="mascot-orb__glint" aria-hidden="true" />
      </button>
    </div>
  )
}
