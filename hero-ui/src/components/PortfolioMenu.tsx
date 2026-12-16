import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { GlassButton, GlassLayer, followGlass } from '@/components/liquid-glass'
import { PortfolioPage } from './PortfolioPage'
import { COUNT, SECTIONS, type SectionId } from './portfolio-data'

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

const DURATION = 600
const SWIPE_THRESHOLD = 56
const AUTOPLAY_MS = 5200
const PAGE_LEAVE_MS = 820
const MORPH_OPEN_MS = 720
const PANEL_OPTICS = { dispersion: 0 }

function sectionFromHash(): SectionId | null {
  if (typeof window === 'undefined') return null
  const match = window.location.hash.match(/^#\/([a-z]+)$/)
  if (!match) return null
  return SECTIONS.some((section) => section.id === match[1]) ? (match[1] as SectionId) : null
}

/** Where an element sits inside the panel, in the panel's own CSS pixels. */
function localPoint(el: HTMLElement, panel: HTMLElement) {
  const rect = el.getBoundingClientRect()
  const box = panel.getBoundingClientRect()
  const scaleX = box.width / Math.max(1, panel.offsetWidth)
  const scaleY = box.height / Math.max(1, panel.offsetHeight)
  return {
    x: (rect.left - box.left - panel.clientLeft) / scaleX,
    y: (rect.top - box.top - panel.clientTop) / scaleY,
  }
}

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
  const [pageVisible, setPageVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState === 'visible',
  )
  const [menuOpen, setMenuOpen] = useState(() => {
    if (typeof document === 'undefined') return true
    const host = document.getElementById('portfolio-ui')
    return host ? host.classList.contains('is-open') : true
  })
  const [page, setPage] = useState<SectionId | null>(() => sectionFromHash())
  const [pageShown, setPageShown] = useState<SectionId | null>(() => sectionFromHash())
  const [morphText, setMorphText] = useState<string | null>(null)

  const animating = useRef(false)
  const suppressClick = useRef(false)
  const timer = useRef<number | null>(null)
  const closeTimer = useRef<number | null>(null)
  const morphTimer = useRef<number | null>(null)
  const raf = useRef<number | null>(null)
  const pointer = useRef<{ id: number; x: number; dragged: boolean } | null>(null)
  const panelRef = useRef<HTMLElement>(null)
  const morphRef = useRef<HTMLHeadingElement>(null)
  const morphFrom = useRef<{ x: number; y: number } | null>(null)
  const morphTo = useRef<{ x: number; y: number } | null>(null)
  const morphPhase = useRef<'idle' | 'open' | 'close'>('idle')

  useEffect(() => {
    const onVisibility = () => setPageVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      if (timer.current) window.clearTimeout(timer.current)
      if (closeTimer.current) window.clearTimeout(closeTimer.current)
      if (morphTimer.current) window.clearTimeout(morphTimer.current)
      if (raf.current) window.cancelAnimationFrame(raf.current)
    }
  }, [])

  // Follow the glass while the panel stretches into a page.
  useEffect(() => {
    if (panelRef.current) followGlass(panelRef.current)
  }, [page, menuOpen])

  // Keep one title alive while the slab grows: it glides from the menu slide to the page header.
  useLayoutEffect(() => {
    const panel = panelRef.current
    const title = morphRef.current
    if (!panel || !title) return
    const reduce = prefersReducedMotion()
    if (page && pageShown && morphPhase.current === 'open') {
      const pageEl = panel.querySelector<HTMLElement>('.portfolio-page')
      const pageTitle = panel.querySelector<HTMLElement>('.portfolio-page__title')
      const from = morphFrom.current
      if (!from || !pageEl || !pageTitle) return
      // Measure against the page box so its own entrance transform cancels out.
      const pageRect = pageEl.getBoundingClientRect()
      const titleRect = pageTitle.getBoundingClientRect()
      const scaleX = pageRect.width / Math.max(1, pageEl.offsetWidth)
      const scaleY = pageRect.height / Math.max(1, pageEl.offsetHeight)
      const to = {
        x: (titleRect.left - pageRect.left) / scaleX,
        y: (titleRect.top - pageRect.top) / scaleY,
      }
      morphTo.current = to
      title.style.transition = 'none'
      title.style.transform = `translate3d(${from.x}px, ${from.y}px, 0)`
      void title.offsetWidth
      title.style.transition = reduce ? 'none' : 'transform 640ms cubic-bezier(0.22, 1, 0.36, 1) 30ms'
      title.style.transform = `translate3d(${to.x}px, ${to.y}px, 0)`
      morphPhase.current = 'idle'
    } else if (!page && pageShown && morphPhase.current === 'close') {
      const from = morphTo.current ?? morphFrom.current
      const to = morphFrom.current
      if (!from || !to) return
      title.style.transition = 'none'
      title.style.transform = `translate3d(${from.x}px, ${from.y}px, 0)`
      void title.offsetWidth
      title.style.transition = reduce ? 'none' : 'transform 760ms cubic-bezier(0.2, 1.03, 0.3, 1)'
      title.style.transform = `translate3d(${to.x}px, ${to.y}px, 0)`
      morphPhase.current = 'idle'
    }
  }, [page, pageShown])


  // The hero host toggles `.is-open` on #portfolio-ui after the phone tap.
  useEffect(() => {
    const host = document.getElementById('portfolio-ui')
    if (!host) return
    const sync = () => setMenuOpen(host.classList.contains('is-open'))
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(host, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  // Returning to the hero menu (the host takes `.is-open` off) closes an open section.
  const wasOpen = useRef(menuOpen)
  useEffect(() => {
    if (wasOpen.current && !menuOpen && page) {
      if (closeTimer.current) {
        window.clearTimeout(closeTimer.current)
        closeTimer.current = null
      }
      if (morphTimer.current) {
        window.clearTimeout(morphTimer.current)
        morphTimer.current = null
      }
      setPage(null)
      setPageShown(null)
      setMorphText(null)
      morphPhase.current = 'idle'
      window.history.replaceState({}, '', window.location.pathname + window.location.search)
      window.dispatchEvent(new CustomEvent('portfolio:section', { detail: { id: null } }))
    }
    wasOpen.current = menuOpen
  }, [menuOpen, page])

  useEffect(() => {
    const sync = () => {
      const next = sectionFromHash()
      if (closeTimer.current) {
        window.clearTimeout(closeTimer.current)
        closeTimer.current = null
      }
      if (morphTimer.current) {
        window.clearTimeout(morphTimer.current)
        morphTimer.current = null
      }
      setPage(next)
      setPageShown(next)
      setMorphText(null)
      morphPhase.current = 'idle'
    }
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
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

  const openSection = useCallback(
    (id: SectionId) => {
      if (page || pageShown) return
      if (closeTimer.current) {
        window.clearTimeout(closeTimer.current)
        closeTimer.current = null
      }
      const panel = panelRef.current
      const titleEl = panel?.querySelector<HTMLElement>('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')
      const section = SECTIONS.find((item) => item.id === id)
      if (panel && titleEl && section) {
        morphFrom.current = localPoint(titleEl, panel)
        morphTo.current = null
        morphPhase.current = 'open'
        setMorphText(section.label)
      } else {
        setMorphText(null)
        morphPhase.current = 'idle'
      }
      setPage(id)
      setPageShown(id)
      window.history.pushState({ portfolioSection: id }, '', `#/${id}`)
      window.dispatchEvent(new CustomEvent('portfolio:section', { detail: { id } }))
      if (morphTimer.current) window.clearTimeout(morphTimer.current)
      // Once the title has reached the page, hand it back to the real heading so content can scroll.
      morphTimer.current = window.setTimeout(() => {
        morphTimer.current = null
        morphPhase.current = 'idle'
        setMorphText(null)
      }, MORPH_OPEN_MS)
    },
    [page, pageShown],
  )

  const closeSection = useCallback(() => {
    if (!page) return
    const panel = panelRef.current
    const pageTitle = panel?.querySelector<HTMLElement>('.portfolio-page__title')
    const section = SECTIONS.find((item) => item.id === page)
    if (panel && pageTitle && section && morphFrom.current) {
      if (morphTimer.current) {
        window.clearTimeout(morphTimer.current)
        morphTimer.current = null
      }
      morphTo.current = localPoint(pageTitle, panel)
      morphPhase.current = 'close'
      setMorphText(section.label)
    }
    setPage(null)
    window.history.replaceState({}, '', window.location.pathname + window.location.search)
    window.dispatchEvent(new CustomEvent('portfolio:section', { detail: { id: null } }))
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null
      setPageShown(null)
      setMorphText(null)
      morphPhase.current = 'idle'
    }, PAGE_LEAVE_MS)
  }, [page])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && page) {
        event.preventDefault()
        closeSection()
        return
      }
      if (page) return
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
  }, [closeSection, goNext, goPrev, page])

  // Auto-advance the carousel while the menu is open; pause while dragging, on a hidden tab or with reduced motion.
  useEffect(() => {
    if (page || !menuOpen || !pageVisible || drag.active) return
    if (prefersReducedMotion()) return
    const autoplay = window.setTimeout(() => {
      if (document.visibilityState !== 'visible') return
      if (animating.current || pointer.current || drag.active) return
      goNext()
    }, AUTOPLAY_MS)
    return () => window.clearTimeout(autoplay)
  }, [page, menuOpen, pageVisible, drag.active, goNext, index, pos])

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (page || pageShown) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if ((event.target as Element).closest('button, a')) return
    if (animating.current) return
    suppressClick.current = false
    pointer.current = { id: event.pointerId, x: event.clientX, dragged: false }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ active: true, x: 0 })
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (!pointer.current || pointer.current.id !== event.pointerId) return
    const dx = event.clientX - pointer.current.x
    if (Math.abs(dx) > 5) pointer.current.dragged = true
    setDrag({ active: true, x: dx })
  }

  const endPointer = (event: ReactPointerEvent<HTMLElement>) => {
    if (!pointer.current || pointer.current.id !== event.pointerId) return
    const dx = event.clientX - pointer.current.x
    const wasDragged = pointer.current.dragged
    pointer.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setDrag({ active: false, x: 0 })
    if (!wasDragged || page || pageShown) return
    suppressClick.current = true
    if (dx <= -SWIPE_THRESHOLD) goNext()
    else if (dx >= SWIPE_THRESHOLD) goPrev()
  }

  // Six slots: [prev clone of last, ...slides, next clone of first].
  const slots = [SECTIONS[COUNT - 1], ...SECTIONS, SECTIONS[0]]
  const step = 100 / slots.length
  const trackTransform = `translate3d(calc(${-pos * step}% + ${drag.active ? drag.x : 0}px), 0, 0)`

  const onPanelClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (page || pageShown) return
    if ((event.target as Element).closest('button, a')) return
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    openSection(SECTIONS[index].id)
  }

  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (page || pageShown || event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openSection(SECTIONS[index].id)
    }
  }

  const pageShownSection = pageShown ? SECTIONS.find((section) => section.id === pageShown) ?? null : null
  const pageShownIndex = pageShown ? SECTIONS.findIndex((section) => section.id === pageShown) : 0
  const isPage = page !== null
  const isClosing = !isPage && pageShown !== null

  return (
    <div className="portfolio-ui">
      <div aria-hidden="true" className="portfolio-backdrop">
        <span className="portfolio-dots" />
        <span className="portfolio-social-dots" />
      </div>

      <section
        ref={panelRef}
        className={`portfolio-panel${drag.active ? ' is-dragging' : ''}${isPage ? ' is-page' : ''}${isClosing ? ' is-closing' : ''}${morphText ? ' is-morphing' : ''}`}
        data-glass-host=""
        aria-roledescription={isPage ? undefined : 'карусель'}
        aria-label={isPage ? undefined : 'Меню портфолио'}
        tabIndex={isPage ? -1 : 0}
        onClick={isPage ? undefined : onPanelClick}
        onKeyDown={isPage ? undefined : onPanelKeyDown}
        onPointerDown={isPage ? undefined : onPointerDown}
        onPointerMove={isPage ? undefined : onPointerMove}
        onPointerUp={isPage ? undefined : endPointer}
        onPointerCancel={isPage ? undefined : endPointer}
      >
        <GlassLayer material="clear" tint={0.04} pull={false} swell={false} pulse={pulse} optics={PANEL_OPTICS} except="#stage" />
        <div className="portfolio-morph-clip" aria-hidden="true">
          <h2 ref={morphRef} className="portfolio-morph-title">{morphText}</h2>
        </div>

        <div className="portfolio-menu-layer" aria-hidden={isPage ? 'true' : undefined} inert={isPage || isClosing ? true : undefined}>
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
        </div>

        {pageShownSection && (
          <PortfolioPage
            section={pageShownSection}
            index={pageShownIndex}
            open={page === pageShownSection.id}
            onBack={closeSection}
          />
        )}
      </section>

      <div
        className={`portfolio-socials${isPage ? ' is-away' : ''}`}
        aria-hidden={isPage ? 'true' : undefined}
        inert={isPage ? true : undefined}
      >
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
              <GlassLayer material="clear" tint={0.04} pull={false} except="#stage" />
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
