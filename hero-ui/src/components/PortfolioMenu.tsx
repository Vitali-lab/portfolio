import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { GlassButton, GlassLayer, followGlass } from '@/components/liquid-glass'

type Section = {
  id: string
  label: string
  body: string
}

const SECTIONS: Section[] = [
  {
    id: 'about',
    label: 'о себе',
    body: 'Я занимаюсь интерфейсами на стыке дизайна и кода. Люблю, когда страница отвечает на движение, говорит простым языком и не тормозит.',
  },
  {
    id: 'projects',
    label: 'проекты',
    body: 'Сайты, промо-страницы и продуктовые интерфейсы. Здесь — избранные работы с задачами, решениями и результатом.',
  },
  {
    id: 'background',
    label: 'бэграунд',
    body: 'Продуктовый дизайн и фронтенд: от исследования и прототипа до вёрстки и запуска. Работал с небольшими и большими командами.',
  },
  {
    id: 'stack',
    label: 'Стэк',
    body: 'React, TypeScript, Vite, Tailwind, three.js, GSAP и Blender. Для 3D-сцен и анимаций — WebGL и шейдеры.',
  },
]

const COUNT = SECTIONS.length

type Social = {
  id: string
  icon: ReactNode
  title: string
  handle: string
  href: string
  external: boolean
  online?: boolean
}

const telegramIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 3 3 10.5l5.4 1.9L10.2 20l3.4-4.2L18.5 19 21 3Z" />
    <path d="m8.4 12.4 8.1-5.9" />
  </svg>
)

const instagramIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
  </svg>
)

const mailIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m4 7.5 8 5.5 8-5.5" />
  </svg>
)

const SOCIALS: Social[] = [
  {
    id: 'telegram',
    icon: telegramIcon,
    title: 'Написать в Telegram',
    handle: '@username',
    href: 'https://t.me/username',
    external: true,
    online: true,
  },
  {
    id: 'instagram',
    icon: instagramIcon,
    title: 'Написать в Instagram',
    handle: '@username',
    href: 'https://instagram.com/username',
    external: true,
  },
  {
    id: 'email',
    icon: mailIcon,
    title: 'Написать на почту',
    handle: 'hello@example.com',
    href: 'mailto:hello@example.com',
    external: false,
  },
]

const socialArrowIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 12h15M13 6l6 6-6 6" />
  </svg>
)

const DURATION = 850
const SWIPE_THRESHOLD = 56

const prevIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
)

const nextIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9.5 5.5 16 12l-6.5 6.5" />
  </svg>
)

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 0 = active, 1 = next, -1 = previous, 2 = far side of the ring. */
function ringOffset(slideIndex: number, activeIndex: number) {
  const offset = (slideIndex - activeIndex + COUNT) % COUNT
  return offset > COUNT / 2 ? offset - COUNT : offset
}

export function PortfolioMenu() {
  const [index, setIndex] = useState(0)
  // Track position: 0 = cloned last slide, 1..4 = real slides, 5 = cloned first slide.
  const [pos, setPos] = useState(1)
  const [snap, setSnap] = useState(false)
  const [pulse, setPulse] = useState(0)
  const [drag, setDrag] = useState({ active: false, x: 0 })

  const animating = useRef(false)
  const timer = useRef<number | null>(null)
  const raf = useRef<number | null>(null)
  const pointer = useRef<{ id: number; x: number; dragged: boolean } | null>(null)
  const socialsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (socialsRef.current) followGlass(socialsRef.current)
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
      if (raf.current) window.cancelAnimationFrame(raf.current)
    }
  }, [])

  const moveTo = useCallback((nextPos: number, nextIndex: number, normalizeTo?: number) => {
    if (animating.current) return
    if (prefersReducedMotion()) {
      setSnap(true)
      setIndex(nextIndex)
      setPos(normalizeTo ?? nextPos)
      setPulse((value) => value + 1)
      raf.current = window.requestAnimationFrame(() => setSnap(false))
      return
    }
    animating.current = true
    setSnap(false)
    setPos(nextPos)
    setIndex(nextIndex)
    setPulse((value) => value + 1)
    timer.current = window.setTimeout(() => {
      animating.current = false
      if (normalizeTo !== undefined) {
        setSnap(true)
        setPos(normalizeTo)
        raf.current = window.requestAnimationFrame(() => {
          raf.current = window.requestAnimationFrame(() => setSnap(false))
        })
      }
    }, DURATION)
  }, [])

  const goNext = useCallback(() => {
    if (animating.current) return
    const nextPos = pos + 1
    moveTo(nextPos, (index + 1) % COUNT, nextPos === COUNT + 1 ? 1 : undefined)
  }, [index, moveTo, pos])

  const goPrev = useCallback(() => {
    if (animating.current) return
    const prevPos = pos - 1
    moveTo(prevPos, (index - 1 + COUNT) % COUNT, prevPos === 0 ? COUNT : undefined)
  }, [index, moveTo, pos])

  const goTo = useCallback(
    (target: number) => {
      if (target === index || animating.current) return
      const forward = (target - index + COUNT) % COUNT
      const backward = (index - target + COUNT) % COUNT
      if (forward === 1 && index === COUNT - 1) {
        goNext()
      } else if (backward === 1 && index === 0) {
        goPrev()
      } else {
        moveTo(target + 1, target)
      }
    },
    [goNext, goPrev, index, moveTo],
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        goNext()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        goPrev()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [goNext, goPrev])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if ((event.target as Element).closest('button, a')) return
    if (animating.current) return
    pointer.current = { id: event.pointerId, x: event.clientX, dragged: false }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ active: true, x: 0 })
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointer.current || pointer.current.id !== event.pointerId) return
    const dx = event.clientX - pointer.current.x
    if (Math.abs(dx) > 5) pointer.current.dragged = true
    setDrag({ active: true, x: dx })
  }

  const endPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointer.current || pointer.current.id !== event.pointerId) return
    const dx = event.clientX - pointer.current.x
    const wasDragged = pointer.current.dragged
    pointer.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setDrag({ active: false, x: 0 })
    if (!wasDragged) return
    if (dx <= -SWIPE_THRESHOLD) goNext()
    else if (dx >= SWIPE_THRESHOLD) goPrev()
  }

  // Six slots: [prev clone of last, ...slides, next clone of first].
  const slots = [SECTIONS[COUNT - 1], ...SECTIONS, SECTIONS[0]]
  const step = 100 / slots.length
  const trackTransform = `translate3d(calc(${-pos * step}% + ${drag.active ? drag.x : 0}px), 0, 0)`

  return (
    <div className="portfolio-ui">
      <div aria-hidden="true" className="portfolio-backdrop">
        <span className="portfolio-dots" />
        <span className="portfolio-social-dots" />
      </div>

      <section
        className={`portfolio-panel${drag.active ? ' is-dragging' : ''}`}
        data-glass-host=""
        aria-roledescription="карусель"
        aria-label="Меню портфолио"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
      >
        <GlassLayer material="clear" tint={0.04} pull={false} pulse={pulse} />

        <div className="portfolio-counter" aria-hidden="true">
          <span key={index} className="portfolio-counter__value">
            {String(index + 1).padStart(2, '0')}
          </span>
          <span className="portfolio-counter__total">/ {String(COUNT).padStart(2, '0')}</span>
        </div>

        <div className="portfolio-viewport">
          <div
            className={`portfolio-track${snap ? ' is-snapping' : ''}`}
            style={{ width: `${slots.length * 100}%`, transform: trackTransform }}
          >
            {slots.map((section, slot) => {
              const slideIndex = slot === 0 ? COUNT - 1 : slot === COUNT + 1 ? 0 : slot - 1
              const offset = ringOffset(slideIndex, index)
              const clone = slot === 0 || slot === COUNT + 1
              const hidden = clone || offset !== 0
              return (
                <article
                  key={`${section.id}-${slot}`}
                  className="portfolio-slide"
                  data-offset={offset}
                  aria-hidden={hidden ? 'true' : undefined}
                  aria-label={clone ? undefined : `${section.label}, ${slideIndex + 1} из ${COUNT}`}
                  style={{ '--offset': offset } as CSSProperties}
                >
                  <div className="portfolio-slide__content">
                    <h2 className="portfolio-slide__title">{section.label}</h2>
                    <p className="portfolio-slide__body">{section.body}</p>
                  </div>
                </article>
              )
            })}
          </div>
        </div>

        <nav className="portfolio-dots-nav" aria-label="Пункты меню">
          {SECTIONS.map((section, i) => (
            <button
              key={section.id}
              type="button"
              aria-current={i === index ? 'true' : undefined}
              aria-label={section.label}
              className={`portfolio-dot${i === index ? ' is-active' : ''}`}
              onClick={() => goTo(i)}
            />
          ))}
        </nav>

        <div className="portfolio-arrows">
          <GlassButton
            material="clear"
            tint={0.08}
            size="lg"
            className="portfolio-arrow"
            icon={prevIcon}
            aria-label="Предыдущий пункт"
            pull={false}
            onClick={goPrev}
          />
          <GlassButton
            material="clear"
            tint={0.08}
            size="lg"
            className="portfolio-arrow"
            icon={nextIcon}
            aria-label="Следующий пункт"
            pull={false}
            onClick={goNext}
          />
        </div>
      </section>

      <div className="portfolio-socials" ref={socialsRef}>
        {SOCIALS.map((social, i) => (
          <div key={social.id} className="portfolio-social-item" style={{ '--i': i } as CSSProperties}>
            <a
              className="portfolio-social"
              href={social.href}
              target={social.external ? '_blank' : undefined}
              rel={social.external ? 'noreferrer noopener' : undefined}
              aria-label={`${social.title}: ${social.handle}`}
              data-glass-host=""
            >
              <GlassLayer material="clear" tint={0.04} pull={false} />
              <span className="portfolio-social__badge" aria-hidden="true">
                {social.icon}
                {social.online && <span className="portfolio-social__dot" />}
              </span>
              <span className="portfolio-social__text">
                <span className="portfolio-social__title">{social.title}</span>
                <span className="portfolio-social__handle">{social.handle}</span>
              </span>
              <span className="portfolio-social__arrow" aria-hidden="true">{socialArrowIcon}</span>
            </a>
          </div>
        ))}
      </div>
    </div>
  )
}
