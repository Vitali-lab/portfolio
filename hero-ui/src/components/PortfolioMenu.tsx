import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { GlassLayer } from '@/components/liquid-glass'
import { PANEL_OPTICS, SOFT_OPTICS } from './glass-optics'
import { MascotDock } from './MascotDock'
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

const DURATION = 580
const SWIPE_THRESHOLD = 56
const AUTOPLAY_MS = 5200
const PAGE_OPEN_MS = 700
const PAGE_LEAVE_MS = 720
const MORPH_OPEN_MS = 720
const MORPH_CLOSE_MS = 680

function sectionFromHash(): SectionId | null {
  if (typeof window === 'undefined') return null
  const match = window.location.hash.match(/^#\/([a-z]+)$/)
  if (!match) return null
  return SECTIONS.some((section) => section.id === match[1]) ? (match[1] as SectionId) : null
}

function useCoarsePointer() {
  const [coarse, setCoarse] = useState(() => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches)
  useEffect(() => {
    const query = window.matchMedia('(pointer: coarse)')
    const sync = () => setCoarse(query.matches)
    sync()
    query.addEventListener?.('change', sync)
    return () => query.removeEventListener?.('change', sync)
  }, [])
  return coarse
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Phones and narrow screens: the sheet itself carries the transition (no flying title over text). */
function simpleSheetTransition() {
  return typeof window !== 'undefined' &&
    (window.matchMedia('(max-width: 760px)').matches || window.matchMedia('(pointer: coarse)').matches)
}

/** 0 = active, 1 = next, -1 = previous, 2 = far side of the ring. */
function ringOffset(slideIndex: number, activeIndex: number) {
  const offset = (slideIndex - activeIndex + COUNT) % COUNT
  return offset > COUNT / 2 ? offset - COUNT : offset
}

function pointOf(el: Element | null) {
  if (!el) return null
  const rect = el.getBoundingClientRect()
  return { x: rect.left, y: rect.top }
}

/** The page sheet starts as the exact menu slab and unfolds to the full viewport. */
function slabClip(panel: HTMLElement | null) {
  if (!panel) return 'inset(0 0 0 0 round 0px)'
  const rect = panel.getBoundingClientRect()
  const radius = getComputedStyle(panel).borderTopLeftRadius || '32px'
  const top = Math.max(0, rect.top)
  const left = Math.max(0, rect.left)
  const right = Math.max(0, window.innerWidth - rect.right)
  const bottom = Math.max(0, window.innerHeight - rect.bottom)
  return `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px round ${radius})`
}

export function PortfolioMenu() {
  const initialPage = useRef<SectionId | null>(sectionFromHash())
  const coarsePointer = useCoarsePointer()
  const [index, setIndex] = useState(0)
  // Track position: 0 = cloned last slide, 1..4 = real slides, 5 = cloned first slide.
  const [pos, setPos] = useState(1)
  const [snap, setSnap] = useState(false)
  const [drag, setDrag] = useState({ active: false, x: 0 })
  const [pageVisible, setPageVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState === 'visible',
  )
  const [menuOpen, setMenuOpen] = useState(() => {
    if (typeof document === 'undefined') return true
    const host = document.getElementById('portfolio-ui')
    return host ? host.classList.contains('is-open') : true
  })
  const [page, setPage] = useState<SectionId | null>(initialPage.current)
  const [pageShown, setPageShown] = useState<SectionId | null>(initialPage.current)
  const [settled, setSettled] = useState(!!initialPage.current)
  const [morphText, setMorphText] = useState<string | null>(null)
  // Section → section (next button) transition: old page eases out, new page rises in.
  const [switchPhase, setSwitchPhase] = useState<'idle' | 'out' | 'in'>('idle')
  // In-app arcade («Игра» in the dock) opens in the same kind of liquid-glass sheet.
  const [gameOpen, setGameOpen] = useState(false)
  const [gameShown, setGameShown] = useState(false)
  const [gameSettled, setGameSettled] = useState(false)

  const animating = useRef(false)
  const suppressClick = useRef(false)
  const timer = useRef<number | null>(null)
  const settleTimer = useRef<number | null>(null)
  const leaveTimer = useRef<number | null>(null)
  const morphTimer = useRef<number | null>(null)
  const switchTimer = useRef<number | null>(null)
  const raf = useRef<number | null>(null)
  const pointer = useRef<{ id: number; x: number; dragged: boolean } | null>(null)
  const panelRef = useRef<HTMLElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const morphRef = useRef<HTMLHeadingElement>(null)
  // Morph positions are viewport coordinates: fixed title glides over panel + page sheet.
  const morphFrom = useRef<{ x: number; y: number } | null>(null)
  const morphTo = useRef<{ x: number; y: number } | null>(null)
  const morphPhase = useRef<'idle' | 'open' | 'close'>('idle')
  const initialLayerMount = useRef(!!initialPage.current)
  const layerAnimated = useRef(false)
  const gameLayerRef = useRef<HTMLDivElement>(null)
  const gameFrameRef = useRef<HTMLIFrameElement>(null)
  const gameRaf = useRef<number | null>(null)
  const gameOpenTimer = useRef<number | null>(null)
  const gameLeaveTimer = useRef<number | null>(null)

  const clearTimers = () => {
    if (settleTimer.current) { window.clearTimeout(settleTimer.current); settleTimer.current = null }
    if (leaveTimer.current) { window.clearTimeout(leaveTimer.current); leaveTimer.current = null }
    if (morphTimer.current) { window.clearTimeout(morphTimer.current); morphTimer.current = null }
    if (switchTimer.current) { window.clearTimeout(switchTimer.current); switchTimer.current = null }
  }

  const clearGameTimers = () => {
    if (gameOpenTimer.current) { window.clearTimeout(gameOpenTimer.current); gameOpenTimer.current = null }
    if (gameLeaveTimer.current) { window.clearTimeout(gameLeaveTimer.current); gameLeaveTimer.current = null }
  }

  useEffect(() => {
    const onVisibility = () => setPageVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      if (timer.current) window.clearTimeout(timer.current)
      if (settleTimer.current) window.clearTimeout(settleTimer.current)
      if (leaveTimer.current) window.clearTimeout(leaveTimer.current)
      if (morphTimer.current) window.clearTimeout(morphTimer.current)
      if (switchTimer.current) window.clearTimeout(switchTimer.current)
      if (gameOpenTimer.current) window.clearTimeout(gameOpenTimer.current)
      if (gameLeaveTimer.current) window.clearTimeout(gameLeaveTimer.current)
      if (gameRaf.current) window.cancelAnimationFrame(gameRaf.current)
      if (raf.current) window.cancelAnimationFrame(raf.current)
    }
  }, [])

  // React → hero.html: the 3D hero hides while a sheet covers it and the mission
  // starts only once the projects sheet has settled.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('portfolio:page', { detail: { id: page, settled } }))
  }, [page, settled])

  // The arcade overlay also covers the 3D stage: reuse the same hide/pause event.
  useEffect(() => {
    if (!gameShown) return
    window.dispatchEvent(new CustomEvent('portfolio:page', { detail: { id: gameOpen ? 'game' : null, settled: gameSettled } }))
  }, [gameOpen, gameShown, gameSettled])

  // Animate the page sheet: unfold from the slab rect on open, fold back on close.
  useLayoutEffect(() => {
    const layer = layerRef.current
    if (!layer) return
    const reduce = prefersReducedMotion()
    if (page && pageShown) {
      if (initialLayerMount.current) {
        initialLayerMount.current = false
        layerAnimated.current = true
        layer.style.transition = 'none'
        layer.style.clipPath = ''
        raf.current = window.requestAnimationFrame(() => { layer.style.transition = '' })
        return
      }
      if (layerAnimated.current) return
      layerAnimated.current = true
      if (reduce) { layer.style.clipPath = ''; return }
      layer.style.transition = 'none'
      layer.style.clipPath = slabClip(panelRef.current)
      void layer.offsetWidth
      raf.current = window.requestAnimationFrame(() => {
        layer.style.transition = ''
        layer.style.clipPath = ''
      })
    } else if (!page && pageShown) {
      layerAnimated.current = false
      if (reduce) return
      layer.style.clipPath = slabClip(panelRef.current)
    }
  }, [page, pageShown])

  // The arcade page reuses the exact section-sheet motion: unfold from the slab
  // rect on open, fold back into it on close (same clip-path + sheen as pages).
  useLayoutEffect(() => {
    const layer = gameLayerRef.current
    if (!layer) return
    if (gameRaf.current) { window.cancelAnimationFrame(gameRaf.current); gameRaf.current = null }
    const reduce = prefersReducedMotion()
    if (gameOpen && gameShown) {
      if (reduce) { layer.style.clipPath = ''; return }
      layer.style.transition = 'none'
      layer.style.clipPath = slabClip(panelRef.current)
      void layer.offsetWidth
      gameRaf.current = window.requestAnimationFrame(() => {
        gameRaf.current = null
        layer.style.transition = ''
        layer.style.clipPath = ''
      })
      return () => {
        if (gameRaf.current) { window.cancelAnimationFrame(gameRaf.current); gameRaf.current = null }
      }
    }
    if (!gameOpen && gameShown) {
      layer.style.transition = ''
      if (reduce) return
      layer.style.clipPath = slabClip(panelRef.current)
    }
  }, [gameOpen, gameShown])

  // Morph one title across the transition (menu slide ↔ page heading).
  useLayoutEffect(() => {
    const title = morphRef.current
    if (!title || !morphText) return
    const reduce = prefersReducedMotion()
    if (reduce) { setMorphText(null); morphPhase.current = 'idle'; return }
    const phase = morphPhase.current
    if (phase === 'open' && !morphTo.current) {
      morphTo.current = pointOf(layerRef.current?.querySelector('.portfolio-page__title') ?? null)
    }
    const from = phase === 'open' ? morphFrom.current : morphTo.current
    const to = phase === 'open' ? morphTo.current : morphFrom.current
    if (!from || !to) return
    title.style.transition = 'none'
    title.style.transform = `translate3d(${from.x.toFixed(1)}px, ${from.y.toFixed(1)}px, 0)`
    void title.offsetWidth
    title.style.transition = phase === 'open'
      ? 'transform 660ms cubic-bezier(0.22, 1, 0.36, 1)'
      : 'transform 680ms cubic-bezier(0.2, 1.03, 0.3, 1)'
    title.style.transform = `translate3d(${to.x.toFixed(1)}px, ${to.y.toFixed(1)}px, 0)`
    morphPhase.current = 'idle'
  }, [morphText, page, pageShown])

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
      clearTimers()
      layerAnimated.current = false
      setPage(null)
      setPageShown(null)
      setSettled(false)
      setMorphText(null)
      setSwitchPhase('idle')
      morphPhase.current = 'idle'
      window.history.replaceState({}, '', window.location.pathname + window.location.search)
      window.dispatchEvent(new CustomEvent('portfolio:section', { detail: { id: null } }))
    }
    wasOpen.current = menuOpen
  }, [menuOpen, page])

  useEffect(() => {
    const sync = () => {
      const next = sectionFromHash()
      clearTimers()
      layerAnimated.current = false
      setPage(next)
      setPageShown(next)
      setSettled(!!next)
      setMorphText(null)
      setSwitchPhase('idle')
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
      raf.current = window.requestAnimationFrame(() => setSnap(false))
      return
    }
    animating.current = true
    setSnap(false)
    setPos(nextPos)
    setIndex(nextIndex)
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
      if (forward === 1 && index === COUNT - 1) goNext()
      else if (backward === 1 && index === 0) goPrev()
      else moveTo(target + 1, target)
    },
    [goNext, goPrev, index, moveTo],
  )

  const openSection = useCallback(
    (id: SectionId) => {
      if (page || pageShown || gameOpen || gameShown) return
      const reduce = prefersReducedMotion()
      const simple = reduce || simpleSheetTransition()
      const panel = panelRef.current
      const section = SECTIONS.find((item) => item.id === id)
      if (!simple) {
        const titleEl = panel?.querySelector<HTMLElement>('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')
        const from = pointOf(titleEl ?? null)
        if (from && section) {
          morphFrom.current = from
          morphTo.current = null
          morphPhase.current = 'open'
          setMorphText(section.label)
        }
      } else {
        setMorphText(null)
        morphPhase.current = 'idle'
      }
      clearTimers()
      layerAnimated.current = false
      setSwitchPhase('idle')
      setSettled(false)
      setPage(id)
      setPageShown(id)
      window.history.pushState({ portfolioSection: id }, '', `#/${id}`)
      window.dispatchEvent(new CustomEvent('portfolio:section', { detail: { id } }))
      if (reduce) {
        setSettled(true)
      } else {
        settleTimer.current = window.setTimeout(() => {
          settleTimer.current = null
          setSettled(true)
        }, PAGE_OPEN_MS)
        morphTimer.current = window.setTimeout(() => {
          morphTimer.current = null
          morphPhase.current = 'idle'
          setMorphText(null)
        }, MORPH_OPEN_MS)
      }
    },
    [gameOpen, gameShown, page, pageShown],
  )

  const switchSection = useCallback(
    (id: SectionId) => {
      if (!page || page === id || switchPhase !== 'idle') return
      const reduce = prefersReducedMotion()
      clearTimers()
      setMorphText(null)
      morphPhase.current = 'idle'
      morphFrom.current = null
      morphTo.current = null
      const targetIndex = SECTIONS.findIndex((section) => section.id === id)
      if (targetIndex >= 0) {
        animating.current = false
        setSnap(true)
        setIndex(targetIndex)
        setPos(targetIndex + 1)
        raf.current = window.requestAnimationFrame(() => setSnap(false))
      }
      window.history.pushState({ portfolioSection: id }, '', `#/${id}`)
      window.dispatchEvent(new CustomEvent('portfolio:section', { detail: { id } }))
      setPage(id)
      if (reduce) {
        setPageShown(id)
        setSettled(true)
        setSwitchPhase('idle')
        return
      }
      // Let the current page ease out first, then swap in the new one with its entrance rise.
      setSwitchPhase('out')
      switchTimer.current = window.setTimeout(() => {
        switchTimer.current = null
        setPageShown(id)
        setSettled(true)
        setSwitchPhase('in')
        switchTimer.current = window.setTimeout(() => {
          switchTimer.current = null
          setSwitchPhase('idle')
        }, 660)
      }, 170)
    },
    [page, switchPhase],
  )

  const closeSection = useCallback(() => {
    if (!page) return
    const reduce = prefersReducedMotion()
    const simple = reduce || simpleSheetTransition()
    const section = SECTIONS.find((item) => item.id === page)
    const pageTitle = layerRef.current?.querySelector<HTMLElement>('.portfolio-page__title')
    const menuTitle = panelRef.current?.querySelector<HTMLElement>('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')
    clearTimers()
    const to = pointOf(pageTitle ?? null)
    const dest = pointOf(menuTitle ?? null)
    const titleVisible = !!to && to.y > -12 && to.y < window.innerHeight - 12
    setSwitchPhase('idle')
    if (!simple && section && titleVisible && dest) {
      // Fly the title from the open page back into the menu slab, ending on the
      // real menu title's current position so the hand-off has no jump.
      morphTo.current = to
      morphFrom.current = dest
      morphPhase.current = 'close'
      setMorphText(section.label)
      morphTimer.current = window.setTimeout(() => {
        morphTimer.current = null
        morphPhase.current = 'idle'
        setMorphText(null)
      }, MORPH_CLOSE_MS)
    } else {
      setMorphText(null)
      morphPhase.current = 'idle'
    }
    setSettled(false)
    setPage(null)
    window.history.replaceState({}, '', window.location.pathname + window.location.search)
    window.dispatchEvent(new CustomEvent('portfolio:section', { detail: { id: null } }))
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = null
      setPageShown(null)
      setMorphText(null)
      morphPhase.current = 'idle'
    }, reduce ? 60 : PAGE_LEAVE_MS)
  }, [page])

  const openGame = useCallback(() => {
    if (page || pageShown || gameOpen) return
    clearGameTimers()
    const reduce = prefersReducedMotion()
    setGameSettled(false)
    setGameShown(true)
    setGameOpen(true)
    gameOpenTimer.current = window.setTimeout(() => {
      gameOpenTimer.current = null
      setGameSettled(true)
      try {
        gameFrameRef.current?.focus()
        gameFrameRef.current?.contentWindow?.focus()
      } catch (e) {}
    }, reduce ? 0 : PAGE_OPEN_MS)
  }, [page, pageShown, gameOpen])

  const closeGame = useCallback(() => {
    if (!gameOpen) return
    if (gameOpenTimer.current) { window.clearTimeout(gameOpenTimer.current); gameOpenTimer.current = null }
    setGameOpen(false)
    if (gameLeaveTimer.current) window.clearTimeout(gameLeaveTimer.current)
    gameLeaveTimer.current = window.setTimeout(() => {
      gameLeaveTimer.current = null
      setGameShown(false)
      setGameSettled(false)
    }, prefersReducedMotion() ? 60 : PAGE_LEAVE_MS)
  }, [gameOpen])

  // The dock's game button first asks the hero to tap the phone; the hero fires
  // portfolio:game-open at the tap moment and the arcade unfolds as a full sheet.
  const requestGame = useCallback(() => {
    if (page || pageShown || gameOpen || gameShown) return
    window.dispatchEvent(new CustomEvent('portfolio:game-request'))
  }, [page, pageShown, gameOpen, gameShown])

  useEffect(() => {
    const onGameOpen = () => openGame()
    window.addEventListener('portfolio:game-open', onGameOpen)
    return () => window.removeEventListener('portfolio:game-open', onGameOpen)
  }, [openGame])

  useEffect(() => {
    if (!gameOpen) return
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      const data = event.data
      if (data && typeof data === 'object' && data.type === 'vitaly-game:close') closeGame()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [gameOpen, closeGame])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (gameOpen) {
        if (event.key === 'Escape') {
          event.preventDefault()
          closeGame()
        }
        return
      }
      if (gameShown) return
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
  }, [closeGame, closeSection, gameOpen, gameShown, goNext, goPrev, page])

  // Auto-advance the carousel while the menu is open; pause while dragging, on a hidden tab or with reduced motion.
  useEffect(() => {
    if (page || gameShown || !menuOpen || !pageVisible || drag.active) return
    if (prefersReducedMotion()) return
    const autoplay = window.setTimeout(() => {
      if (document.visibilityState !== 'visible') return
      if (animating.current || pointer.current || drag.active) return
      goNext()
    }, AUTOPLAY_MS)
    return () => window.clearTimeout(autoplay)
  }, [page, gameShown, menuOpen, pageVisible, drag.active, goNext, index, pos])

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
  const overlayCovering = isPage || isClosing || gameShown

  return (
    <div className={`portfolio-ui${morphText ? ' is-morphing' : ''}${overlayCovering ? ' is-page-mode' : ''}`}>
      <div aria-hidden="true" className="portfolio-backdrop">
        <span className="portfolio-dots" />
        <span className="portfolio-social-dots" />
      </div>

      <div className="portfolio-slab">
        <section
          ref={panelRef}
          className={`portfolio-panel${drag.active ? ' is-dragging' : ''}`}
          data-glass-host=""
          aria-roledescription={overlayCovering ? undefined : 'карусель'}
          aria-label={overlayCovering ? undefined : 'Меню портфолио'}
          tabIndex={overlayCovering ? -1 : 0}
          inert={overlayCovering ? true : undefined}
          onClick={overlayCovering ? undefined : onPanelClick}
          onKeyDown={overlayCovering ? undefined : onPanelKeyDown}
          onPointerDown={overlayCovering ? undefined : onPointerDown}
          onPointerMove={overlayCovering ? undefined : onPointerMove}
          onPointerUp={overlayCovering ? undefined : endPointer}
          onPointerCancel={overlayCovering ? undefined : endPointer}
        >
          <GlassLayer
            material="clear"
            tint={0.04}
            pull={false}
            swell={false}
            optics={PANEL_OPTICS}
            except="#stage"
          />

          <div
            className="portfolio-menu-layer"
            aria-hidden={overlayCovering ? 'true' : undefined}
            inert={overlayCovering ? true : undefined}
          >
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
              <button type="button" className="menu-arrow" data-glass-host="" aria-label="Предыдущий пункт" onClick={goPrev}>
                {!coarsePointer && <GlassLayer material="clear" tint={0.06} pull={false} swell={false} optics={SOFT_OPTICS} except="#stage" />}
                {prevIcon}
              </button>
              <button type="button" className="menu-arrow" data-glass-host="" aria-label="Следующий пункт" onClick={goNext}>
                {!coarsePointer && <GlassLayer material="clear" tint={0.06} pull={false} swell={false} optics={SOFT_OPTICS} except="#stage" />}
                {nextIcon}
              </button>
            </div>
          </div>
        </section>
      </div>

      <div
        className={`portfolio-socials${isPage || gameShown ? ' is-away' : ''}`}
        aria-hidden={overlayCovering ? 'true' : undefined}
        inert={overlayCovering ? true : undefined}
      >
        {SOCIALS.map((social, i) => (
          <div key={social.id} className="portfolio-social-item" style={{ '--i': i } as CSSProperties}>
            <a
              className="portfolio-social"
              data-glass-host=""
              href={social.href}
              target={social.external ? '_blank' : undefined}
              rel={social.external ? 'noreferrer noopener' : undefined}
              aria-label={`${social.title}: ${social.handle}`}
            >
              {!coarsePointer && <GlassLayer material="clear" tint={0.035} pull={false} swell={false} optics={SOFT_OPTICS} except="#stage" />}
              <span className="portfolio-social__badge" aria-hidden="true">
                {social.icon}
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

      {pageShownSection && (
        <div
          ref={layerRef}
          className={`portfolio-page-layer${isPage ? ' is-open' : ' is-closing'}${settled ? ' is-settled' : ''}${switchPhase === 'out' ? ' is-switching-out' : switchPhase === 'in' ? ' is-switching-in' : ''}`}
          data-section={pageShownSection.id}
        >
          <PortfolioPage
            key={pageShownSection.id}
            section={pageShownSection}
            index={pageShownIndex}
            open={isPage}
            glassControls={!coarsePointer}
            onBack={closeSection}
            onNavigate={switchSection}
          />
        </div>
      )}

      {gameShown && (
        <div
          ref={gameLayerRef}
          className={`portfolio-page-layer game-page-layer${gameOpen ? ' is-open' : ' is-closing'}${gameSettled ? ' is-settled' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label="Игра «Багмен»"
        >
          <iframe
            ref={gameFrameRef}
            className="game-page__frame"
            src="./game/?embed=1"
            title="Багмен — классическая аркада"
            allow="autoplay; fullscreen"
            onLoad={() => { try { gameFrameRef.current?.contentWindow?.focus() } catch (e) {} }}
          />
        </div>
      )}

      <h2 ref={morphRef} className="portfolio-morph-title" aria-hidden="true">{morphText}</h2>

      <MascotDock glass={!coarsePointer} onGame={requestGame} />
    </div>
  )
}
