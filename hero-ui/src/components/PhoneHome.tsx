import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import mascotFace from '@/assets/mascot-face.webp'
import {
  ensureWeatherLoaded,
  getWeatherState,
  locateWeatherCity,
  searchCities,
  setWeatherCity,
  subscribeWeather,
  weatherCityLabel,
  type WeatherCity,
  type WeatherState,
} from '../lib/weather'
import {
  CHAT_MAX_HISTORY,
  CHAT_MAX_MESSAGE_CHARS,
  ChatRequestError,
  chatErrorMessage,
  createMessage,
  loadChatHistory,
  readChatConfig,
  saveChatHistory,
  streamChatReply,
  type ChatMessage,
} from './chat-client'

const backIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
)

const chevronIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
)

const chatIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 4.2c4.6 0 8.2 3.1 8.2 7 0 3.9-3.6 7-8.2 7-1 0-2-.2-2.9-.5L5 19.6c-.4.2-.9-.1-.8-.6l.6-2.6C3.8 15.2 3.4 13.7 3.4 12c0-3.9 3.6-7.8 8.6-7.8Z" />
    <path d="M8.2 12h.01M12 12h.01M15.8 12h.01" strokeWidth="2.2" />
  </svg>
)

const musicIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18V6.5l9-2v11" />
    <circle cx="6.7" cy="18" r="2.6" fill="currentColor" stroke="none" />
    <circle cx="15.7" cy="15.5" r="2.6" fill="currentColor" stroke="none" />
  </svg>
)

const devFeedIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.2" y="5" width="17.6" height="14" rx="4" />
    <path d="M10.2 9.3v5.4l4.8-2.7-4.8-2.7Z" fill="currentColor" stroke="none" />
  </svg>
)

type HomeAppId = 'bagmen' | 'kosmo' | 'coderia' | 'chat' | 'music' | 'devfeed'
type ExtraWidgetId = 'weather' | 'battery' | 'note'

const HOME_APPS: HomeAppId[] = ['bagmen', 'kosmo', 'coderia', 'chat', 'music', 'devfeed']
const EXTRA_WIDGET_IDS: ExtraWidgetId[] = ['weather', 'battery', 'note']
const HOME_ORDER_KEY = 'vitaly-phone-apps-v1'
const HOME_WIDGETS_KEY = 'vitaly-phone-widgets-v1'
const HOME_LONG_PRESS_MS = 460

const EXTRA_WIDGET_META: Record<ExtraWidgetId, { title: string; desc: string; preview: string }> = {
  weather: { title: 'Погода', desc: 'Минск · загрузка…', preview: '🌤️' },
  battery: { title: 'Батарея', desc: 'Заряд телефона', preview: '🔋' },
  note: { title: 'Заметка', desc: 'Короткая запись', preview: '📝' },
}

const SHAKE_LINES: Record<HomeAppId, string> = {
  bagmen: 'Эй, не тряси! У Багмена сейчас баги посыпятся 🤢',
  kosmo: 'Осторожно, турбулентность! Корабль просит ремни 🚀',
  coderia: 'Тише! Пиксели рассыпаются, а Бит ещё не проснулся 🕹️',
  chat: 'Сообщения перемешались… но я всё видел 🙂',
  music: 'Тише! Пластинка сейчас поедет, а я ещё не допел 🎧',
  devfeed: 'Осторожно! Лента сейчас перемотается на случайный ролик 🎬',
}

function loadHomeOrder(): HomeAppId[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(HOME_ORDER_KEY) || '[]')
    if (Array.isArray(raw)) {
      const seen = new Set<HomeAppId>()
      const out: HomeAppId[] = []
      for (const item of raw) {
        if (typeof item === 'string' && (HOME_APPS as string[]).includes(item) && !seen.has(item as HomeAppId)) {
          seen.add(item as HomeAppId)
          out.push(item as HomeAppId)
        }
      }
      for (const id of HOME_APPS) if (!seen.has(id)) out.push(id)
      if (out.length === HOME_APPS.length) return out
    }
  } catch {}
  return [...HOME_APPS]
}

function saveHomeOrder(order: HomeAppId[]) {
  try {
    window.localStorage.setItem(HOME_ORDER_KEY, JSON.stringify(order))
  } catch {}
}

function loadExtraWidgets(): ExtraWidgetId[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(HOME_WIDGETS_KEY) || '[]')
    if (Array.isArray(raw)) {
      const seen = new Set<ExtraWidgetId>()
      const out: ExtraWidgetId[] = []
      for (const item of raw) {
        if (typeof item === 'string' && (EXTRA_WIDGET_IDS as string[]).includes(item) && !seen.has(item as ExtraWidgetId)) {
          seen.add(item as ExtraWidgetId)
          out.push(item as ExtraWidgetId)
        }
      }
      return out
    }
  } catch {}
  return []
}

function saveExtraWidgets(widgets: ExtraWidgetId[]) {
  try {
    window.localStorage.setItem(HOME_WIDGETS_KEY, JSON.stringify(widgets))
  } catch {}
}

function prefersReducedMotionPref() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

function formatDate(now: Date) {
  let weekday = 'пятница'
  let day = '18'
  let month = 'декабря'
  let monthUp = 'ДЕКАБРЬ'
  try {
    weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(now)
    day = new Intl.DateTimeFormat('ru-RU', { day: 'numeric' }).format(now)
    month = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(now)
    monthUp = month.toLocaleUpperCase('ru-RU')
  } catch (e) {}
  return { weekday, day, month, monthUp }
}

function StatusBar() {
  const now = useClock()
  const date = formatDate(now)
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return (
    <header className="phone-home__status" aria-hidden="true">
      <span className="phone-home__status-left">
        <span className="phone-home__clock">{time}</span>
        <span className="phone-home__status-date">{date.weekday}, {date.day} {date.month}</span>
      </span>
      <span className="phone-home__island" />
      <span className="phone-home__sys">
        <svg viewBox="0 0 18 12" width="18" height="12" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0.5" width="3" height="11.5" rx="1" />
        </svg>
        <svg viewBox="0 0 20 15" width="20" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M2.2 5.6a11.2 11.2 0 0 1 15.6 0" />
          <path d="M5.2 8.6a7 7 0 0 1 9.6 0" />
          <circle cx="10" cy="12" r="1.3" fill="currentColor" stroke="none" />
        </svg>
        <svg viewBox="0 0 27 14" width="27" height="14" fill="none">
          <rect x="0.8" y="0.8" width="22" height="12.4" rx="4" stroke="currentColor" strokeWidth="1.6" opacity="0.55" />
          <rect x="3" y="3" width="15" height="8" rx="2.2" fill="currentColor" />
          <rect x="24.4" y="4.6" width="2.2" height="4.8" rx="1.1" fill="currentColor" opacity="0.55" />
        </svg>
      </span>
    </header>
  )
}

function tileRect(event: ReactMouseEvent<HTMLButtonElement>) {
  const tile = event.currentTarget.querySelector<HTMLElement>('.phone-app__tile')
  return tile ? tile.getBoundingClientRect() : event.currentTarget.getBoundingClientRect()
}

export type GameId = 'bagmen' | 'kosmo' | 'coderia'

type PhoneHomeProps = {
  onBack: () => void
  onGame: (gameId: GameId, origin: DOMRect) => void
  onChat: (origin: DOMRect) => void
  onMusic: (origin: DOMRect) => void
  onDevFeed: (origin: DOMRect) => void
}

type DragState = {
  id: HomeAppId
  pointerId: number
  el: HTMLButtonElement
  startX: number
  startY: number
  dragging: boolean
  moved: boolean
  suppressClick: boolean
  lastX: number
  lastDir: number
  reversals: number
  lastReversalAt: number
  shaken: boolean
}

/**
 * iOS / iPadOS-style home screen inside the mascot's phone: swipeable pages
 * (home + widget gallery), live clock/calendar widgets, addable extra widgets,
 * long-press icon jiggle/reorder with a playful shake reaction.
 */
export function PhoneHome({ onBack, onGame, onChat, onMusic, onDevFeed }: PhoneHomeProps) {
  const now = useClock()
  const date = formatDate(now)
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

  const [order, setOrder] = useState<HomeAppId[]>(loadHomeOrder)
  const orderRef = useRef(order)
  orderRef.current = order
  const [addedWidgets, setAddedWidgets] = useState<ExtraWidgetId[]>(loadExtraWidgets)
  const [page, setPage] = useState(0)
  const pageRef = useRef(0)
  const pagesRef = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState(false)
  const editingRef = useRef(false)
  const [dropTarget, setDropTarget] = useState<HomeAppId | null>(null)
  const dropTargetRef = useRef<HomeAppId | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const [battery, setBattery] = useState(84)
  const [weather, setWeather] = useState<WeatherState>(getWeatherState)
  const [cityQuery, setCityQuery] = useState('')
  const [cityResults, setCityResults] = useState<WeatherCity[]>([])
  const [cityBusy, setCityBusy] = useState(false)
  const [cityMessage, setCityMessage] = useState('')
  const citySearchAbortRef = useRef<AbortController | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const pressTimerRef = useRef<number | null>(null)
  const suppressClickRef = useRef(false)
  const suppressTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const unsubscribe = subscribeWeather(setWeather)
    void ensureWeatherLoaded()
    return () => {
      unsubscribe()
      citySearchAbortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    let mounted = true
    let batt: (EventTarget & { level: number }) | null = null
    const update = () => {
      if (mounted && batt) setBattery(Math.max(0, Math.min(100, Math.round(batt.level * 100))))
    }
    try {
      const getBattery = (navigator as Navigator & { getBattery?: () => Promise<EventTarget & { level: number }> }).getBattery
      if (typeof getBattery === 'function') {
        getBattery.call(navigator).then((b) => {
          if (!mounted) return
          batt = b
          update()
          b.addEventListener?.('levelchange', update)
        }).catch(() => {})
      }
    } catch {}
    return () => {
      mounted = false
      try {
        batt?.removeEventListener?.('levelchange', update)
      } catch {}
    }
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current)
      if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const onResize = () => {
      const el = pagesRef.current
      if (!el) return
      el.scrollLeft = pageRef.current * el.clientWidth
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const setEditMode = useCallback((on: boolean) => {
    editingRef.current = on
    setEditing(on)
    if (!on) {
      dropTargetRef.current = null
      setDropTarget(null)
    }
  }, [])

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToast(message)
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null
      setToast(null)
    }, 2600)
  }, [])

  const triggerShake = useCallback((id: HomeAppId) => {
    showToast(SHAKE_LINES[id])
    try {
      navigator.vibrate?.(12)
    } catch {}
  }, [showToast])

  const moveApp = useCallback((id: HomeAppId, targetId: HomeAppId) => {
    setOrder((prev) => {
      const from = prev.indexOf(id)
      const to = prev.indexOf(targetId)
      if (from < 0 || to < 0 || from === to) return prev
      const next = [...prev]
      next.splice(from, 1)
      next.splice(to, 0, id)
      saveHomeOrder(next)
      return next
    })
  }, [])

  const toggleWidget = useCallback((id: ExtraWidgetId) => {
    setAddedWidgets((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      saveExtraWidgets(next)
      return next
    })
  }, [])

  const runCitySearch = useCallback(async () => {
    const q = cityQuery.trim()
    if (q.length < 2) {
      setCityMessage('Введите название города')
      return
    }
    citySearchAbortRef.current?.abort()
    const controller = new AbortController()
    citySearchAbortRef.current = controller
    setCityBusy(true)
    setCityMessage('')
    try {
      const list = await searchCities(q, controller.signal)
      if (controller.signal.aborted) return
      setCityResults(list)
      if (!list.length) setCityMessage('Город не найден')
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') setCityMessage('Не удалось найти город')
    } finally {
      if (citySearchAbortRef.current === controller) citySearchAbortRef.current = null
      setCityBusy(false)
    }
  }, [cityQuery])

  const pickCity = useCallback(async (city: WeatherCity) => {
    setCityResults([])
    setCityMessage('')
    setCityQuery('')
    await setWeatherCity(city)
  }, [])

  const detectCity = useCallback(async () => {
    setCityBusy(true)
    setCityMessage('Определяем местоположение…')
    setCityResults([])
    try {
      const city = await locateWeatherCity()
      await setWeatherCity(city)
      setCityMessage('')
    } catch (err) {
      setCityMessage(err instanceof Error ? err.message : 'Не удалось определить местоположение')
    } finally {
      setCityBusy(false)
    }
  }, [])

  const weatherCityShort = weather.city.name === 'Моё местоположение' ? 'Рядом с вами' : weather.city.name
  const weatherLine = weather.data
    ? `${weatherCityShort} · ${Math.round(weather.data.temperature)}°, ${weather.conditionLabel.toLowerCase()}`
    : weather.status === 'error'
      ? 'Погода недоступна'
      : 'Загрузка погоды…'

  const onPagesScroll = useCallback(() => {
    const el = pagesRef.current
    if (!el) return
    const idx = Math.max(0, Math.min(1, Math.round(el.scrollLeft / Math.max(1, el.clientWidth))))
    if (idx !== pageRef.current) {
      pageRef.current = idx
      setPage(idx)
    }
  }, [])

  const goPage = useCallback((index: number) => {
    const el = pagesRef.current
    if (!el) return
    const idx = Math.max(0, Math.min(1, index))
    pageRef.current = idx
    setPage(idx)
    el.scrollTo({ left: idx * el.clientWidth, behavior: prefersReducedMotionPref() ? 'auto' : 'smooth' })
  }, [])

  const onAppPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, id: HomeAppId) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (dragRef.current) return
    if (pressTimerRef.current) {
      window.clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
    const el = event.currentTarget
    dragRef.current = {
      id,
      pointerId: event.pointerId,
      el,
      startX: event.clientX,
      startY: event.clientY,
      dragging: editingRef.current,
      moved: false,
      suppressClick: false,
      lastX: event.clientX,
      lastDir: 0,
      reversals: 0,
      lastReversalAt: 0,
      shaken: false,
    }
    try {
      el.setPointerCapture(event.pointerId)
    } catch {}
    if (!editingRef.current) {
      pressTimerRef.current = window.setTimeout(() => {
        pressTimerRef.current = null
        const d = dragRef.current
        if (!d || d.id !== id) return
        d.dragging = true
        d.suppressClick = true
        editingRef.current = true
        setEditing(true)
        try {
          navigator.vibrate?.(8)
        } catch {}
      }, HOME_LONG_PRESS_MS)
    }
  }

  const onAppPointerMove = (event: ReactPointerEvent<HTMLButtonElement>, id: HomeAppId) => {
    const d = dragRef.current
    if (!d || d.pointerId !== event.pointerId || d.id !== id) return
    const dx = event.clientX - d.startX
    const dy = event.clientY - d.startY
    if (!d.dragging) {
      // Moved before the long press completed: let the page swipe / cancel the press.
      if (Math.hypot(dx, dy) > 8) {
        if (pressTimerRef.current) {
          window.clearTimeout(pressTimerRef.current)
          pressTimerRef.current = null
        }
      }
      return
    }
    if (!d.moved && Math.hypot(dx, dy) > 4) d.moved = true
    if (!d.moved) return
    event.preventDefault()
    d.el.classList.add('is-dragging')
    d.el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.06)`

    const nowMs = performance.now()
    const step = event.clientX - d.lastX
    if (Math.abs(step) > 1.5) {
      const dir = Math.sign(step)
      if (d.lastDir && dir !== d.lastDir) {
        d.reversals += 1
        if (!d.shaken && d.reversals >= 3 && nowMs - d.lastReversalAt < 1600) {
          d.shaken = true
          triggerShake(d.id)
        }
        d.lastReversalAt = nowMs
      }
      if (dir !== d.lastDir) d.lastDir = dir
      d.lastX = event.clientX
    }

    const apps = Array.from(d.el.parentElement?.querySelectorAll<HTMLButtonElement>('.phone-app') || [])
    let nearest: HomeAppId | null = null
    let best = Infinity
    for (const el of apps) {
      const other = el.getAttribute('data-app') as HomeAppId | null
      if (!other || other === id) continue
      const r = el.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      const dist = Math.hypot(event.clientX - cx, event.clientY - cy)
      if (dist < Math.max(r.width, r.height) * 1.15 && dist < best) {
        best = dist
        nearest = other
      }
    }
    if (nearest !== dropTargetRef.current) {
      dropTargetRef.current = nearest
      setDropTarget(nearest)
    }
  }

  const finishAppDrag = (event: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const d = dragRef.current
    if (!d || d.pointerId !== event.pointerId) return
    if (pressTimerRef.current) {
      window.clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
    d.el.classList.remove('is-dragging')
    d.el.style.transform = ''
    if (!cancelled && d.dragging && d.moved && dropTargetRef.current) {
      moveApp(d.id, dropTargetRef.current)
    }
    if (d.dragging || d.moved || d.suppressClick) {
      suppressClickRef.current = true
      if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current)
      suppressTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = false
        suppressTimerRef.current = null
      }, 160)
    }
    dragRef.current = null
    dropTargetRef.current = null
    setDropTarget(null)
    try {
      if (d.el.hasPointerCapture(event.pointerId)) d.el.releasePointerCapture(event.pointerId)
    } catch {}
  }

  const onAppClick = (event: ReactMouseEvent<HTMLButtonElement>, id: HomeAppId) => {
    if (editingRef.current || suppressClickRef.current) {
      event.preventDefault()
      suppressClickRef.current = false
      return
    }
    if (id === 'bagmen') onGame('bagmen', tileRect(event))
    else if (id === 'kosmo') onGame('kosmo', tileRect(event))
    else if (id === 'coderia') onGame('coderia', tileRect(event))
    else if (id === 'music') onMusic(tileRect(event))
    else if (id === 'devfeed') onDevFeed(tileRect(event))
    else onChat(tileRect(event))
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      if (editingRef.current) {
        setEditMode(false)
        event.stopPropagation()
        return
      }
      event.stopPropagation()
      onBack()
    }
  }

  const renderApp = (id: HomeAppId, index: number) => {
    const className =
      `phone-app phone-app--${id === 'bagmen' ? 'game' : id}` +
      (editing ? ' is-jiggling' : '') +
      (dropTarget === id ? ' is-drop-target' : '')
    const label = id === 'bagmen' ? 'Багмен' : id === 'kosmo' ? 'Космобаг' : id === 'coderia' ? 'Кодерия' : id === 'music' ? 'MUSIC' : id === 'devfeed' ? 'DEV FEED' : 'Чат'
    const aria = id === 'bagmen' ? 'Багмен — открыть игру' : id === 'kosmo' ? 'Космобаг — открыть игру' : id === 'coderia' ? 'Кодерия — открыть игру «За пределами кода»' : id === 'music' ? 'MUSIC — открыть плеер' : id === 'devfeed' ? 'DEV FEED — открыть видеоленту' : 'Чат — открыть приложение'
    return (
      <button
        key={id}
        type="button"
        className={className}
        data-app={id}
        style={{ ['--i' as string]: index }}
        onPointerDown={(event) => onAppPointerDown(event, id)}
        onPointerMove={(event) => onAppPointerMove(event, id)}
        onPointerUp={(event) => finishAppDrag(event, false)}
        onPointerCancel={(event) => finishAppDrag(event, true)}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => onAppClick(event, id)}
        aria-label={aria}
      >
        <span className="phone-app__tile" aria-hidden="true">
          {id === 'bagmen' && <img src="./game/assets/vitaly/closed.webp" alt="" width={256} height={256} draggable={false} />}
          {id === 'kosmo' && <img src="./kosmo/assets/sprites/ship.png" alt="" width={300} height={182} draggable={false} />}
          {id === 'coderia' && <img src="./coderia/assets/gemini/ui/icon.png" alt="" width={256} height={256} draggable={false} />}
          {id === 'chat' && chatIcon}
          {id === 'music' && musicIcon}
          {id === 'devfeed' && devFeedIcon}
        </span>
        <span className="phone-app__label">{label}</span>
      </button>
    )
  }

  const renderExtraWidget = (id: ExtraWidgetId) => {
    if (id === 'weather') {
      const temp = weather.data ? `${Math.round(weather.data.temperature)}°` : '…'
      const sub = weather.data ? `${weatherCityShort} · ${weather.conditionLabel.toLowerCase()}` : weatherLine
      return (
        <div key={id} className="phone-widget phone-widget--weather" data-weather-state={weather.status} aria-hidden="true">
          <span className="phone-widget__label">погода <span className="phone-widget__weather-icon">{weather.data ? weather.icon : '🌤️'}</span></span>
          <strong className="phone-widget__weather">{temp}</strong>
          <span className="phone-widget__sub">{sub}</span>
        </div>
      )
    }
    if (id === 'battery') {
      return (
        <div key={id} className="phone-widget phone-widget--battery" aria-hidden="true">
          <span className="phone-widget__label">батарея</span>
          <div className="phone-widget__battery"><i style={{ width: `${battery}%` }} /></div>
          <strong className="phone-widget__pct">{battery}%</strong>
          <span className="phone-widget__sub">заряда хватит до вечера</span>
        </div>
      )
    }
    return (
      <div key={id} className="phone-widget phone-widget--note" aria-hidden="true">
        <span className="phone-widget__label">заметка</span>
        <p className="phone-widget__note">Не забыть: выложить кейсы и дописать «О себе».</p>
      </div>
    )
  }

  return (
    <section
      className={`phone-home${editing ? ' is-editing' : ''}`}
      aria-label="Домашний экран телефона"
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (editingRef.current && event.target === event.currentTarget) setEditMode(false)
      }}
    >
      <StatusBar />

      <div className="phone-home__bar">
        <button
          type="button"
          className="lg-button lg-button--back phone-home__back"
          data-glass-host=""
          aria-label="Вернуться в меню сайта"
          onClick={onBack}
        >
          <span className="lg-button__icon" aria-hidden="true">{backIcon}</span>
          <span>назад</span>
        </button>
        {editing && (
          <button type="button" className="phone-home__done" onClick={() => setEditMode(false)}>
            Готово
          </button>
        )}
      </div>

      <div
        className="phone-pages"
        ref={pagesRef}
        onScroll={onPagesScroll}
        aria-label="Страницы домашнего экрана"
      >
        <section className="phone-page phone-page--home" aria-label="Главная страница">
          <div className="phone-home__main">
            <div className="phone-home__widgets" aria-hidden="true">
              <div className="phone-widget phone-widget--clock">
                <span className="phone-widget__label">время</span>
                <strong className="phone-widget__time">{time}</strong>
                <span className="phone-widget__sub">{date.weekday}, {date.day} {date.month}</span>
              </div>
              <div className="phone-widget phone-widget--calendar">
                <span className="phone-widget__month">{date.monthUp}</span>
                <strong className="phone-widget__day">{date.day}</strong>
                <span className="phone-widget__sub">{date.weekday}</span>
              </div>
              {addedWidgets.map(renderExtraWidget)}
            </div>

            <div className={`phone-home__apps${editing ? ' is-editing' : ''}`} role="group" aria-label="Приложения">
              {order.map(renderApp)}
            </div>
          </div>
        </section>

        <section className="phone-page phone-page--widgets" aria-label="Виджеты">
          <div className="widget-gallery">
            <header className="widget-gallery__head">
              <span className="widget-gallery__kicker">виджеты</span>
              <h2 className="widget-gallery__title">Добавь на экран</h2>
              <p className="widget-gallery__sub">Свайпни влево-вправо, чтобы листать страницы. Нажми «+», и виджет появится на главной.</p>
            </header>
            <div className="widget-gallery__list">
              {EXTRA_WIDGET_IDS.map((id) => {
                const base = EXTRA_WIDGET_META[id]
                const meta = id === 'weather'
                  ? {
                      title: base.title,
                      desc: weather.data ? `${weatherCityShort} · ${Math.round(weather.data.temperature)}°, ${weather.conditionLabel.toLowerCase()}` : weatherLine,
                      preview: weather.data ? weather.icon : base.preview,
                    }
                  : base
                const added = addedWidgets.includes(id)
                return (
                  <div key={id} className={`widget-pick${added ? ' is-added' : ''}`} data-widget={id}>
                    <span className="widget-pick__preview" aria-hidden="true">{meta.preview}</span>
                    <span className="widget-pick__text">
                      <b>{meta.title}</b>
                      <small>{meta.desc}</small>
                    </span>
                    <button
                      type="button"
                      className="widget-pick__btn"
                      data-widget-toggle={id}
                      aria-pressed={added}
                      aria-label={added ? `Убрать виджет «${meta.title}»` : `Добавить виджет «${meta.title}»`}
                      onClick={() => toggleWidget(id)}
                    >
                      {added ? '✓' : '+'}
                    </button>
                  </div>
                )
              })}
            </div>

            <div className="city-picker" data-city-picker>
              <div className="city-picker__head">
                <span className="city-picker__kicker">город для погоды</span>
                <b className="city-picker__current">
                  {weather.data ? `${weather.icon} ${Math.round(weather.data.temperature)}° · ` : ''}{weatherCityLabel(weather.city)}
                </b>
              </div>
              <div className="city-picker__row">
                <input
                  className="city-picker__input"
                  value={cityQuery}
                  onChange={(event) => setCityQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void runCitySearch()
                    }
                  }}
                  placeholder="Город"
                  aria-label="Город для погоды"
                  maxLength={60}
                  enterKeyHint="search"
                  autoComplete="off"
                />
                <button type="button" className="city-picker__search" onClick={() => void runCitySearch()} disabled={cityBusy}>
                  Найти
                </button>
              </div>
              <button type="button" className="city-picker__geo" onClick={() => void detectCity()} disabled={cityBusy}>
                Определить моё местоположение
              </button>
              {cityMessage && <p className="city-picker__msg" role="status">{cityMessage}</p>}
              {cityResults.length > 0 && (
                <div className="city-picker__results" role="listbox" aria-label="Найденные города">
                  {cityResults.map((city, index) => (
                    <button
                      key={`${city.name}-${city.latitude}-${city.longitude}-${index}`}
                      type="button"
                      className="city-picker__result"
                      data-city-result
                      onClick={() => void pickCity(city)}
                    >
                      <b>{city.name}</b>
                      <span>{[city.admin1, city.country].filter(Boolean).join(', ')}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {toast && (
        <div className="phone-home__toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <div className="phone-home__dots" role="tablist" aria-label="Страницы">
        {[0, 1].map((i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={page === i}
            aria-label={i === 0 ? 'Главная страница' : 'Виджеты'}
            className="phone-home__dot"
            onClick={() => goPage(i)}
          >
            <i className={page === i ? 'is-active' : ''} />
          </button>
        ))}
      </div>
      <footer className="phone-home__footer" aria-hidden="true">
        <span className="phone-home__homebar" />
      </footer>
    </section>
  )
}

const TYPE_TICK_MS = 18
const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

/** iOS-style full-screen Chat app opened from the home screen icon. */
export function ChatApp({ onBack }: { onBack: () => void }) {
  const config = useMemo(readChatConfig, [])
  const [messages, setMessages] = useState<ChatMessage[]>(loadChatHistory)
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [typingId, setTypingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const streamingRef = useRef(false)
  const mountedRef = useRef(true)
  const messagesRef = useRef(messages)
  messagesRef.current = messages

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      abortRef.current?.abort()
      abortRef.current = null
      streamingRef.current = false
    }
  }, [])

  // Keep the newest message in view while the reply streams in.
  useEffect(() => {
    const el = bodyRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, streaming, error])

  // Grow the composer with multiline input up to a comfortable cap.
  useEffect(() => {
    const el = fieldRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 34), 104)}px`
  }, [input])

  const send = useCallback(async (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed || streamingRef.current || !config.configured) return
    if (trimmed.length > CHAT_MAX_MESSAGE_CHARS) return
    const userMessage = createMessage('user', trimmed)
    const previousHistory = messagesRef.current
    const nextHistory = [...previousHistory, userMessage].slice(-(CHAT_MAX_HISTORY - 1))
    messagesRef.current = nextHistory
    saveChatHistory(nextHistory)
    setMessages(nextHistory)
    setInput('')
    setError(null)
    streamingRef.current = true
    setStreaming(true)

    const assistantMessage = createMessage('assistant', '')
    setTypingId(assistantMessage.id)
    setMessages([...nextHistory, assistantMessage])
    const controller = new AbortController()
    abortRef.current = controller

    // Typewriter effect: streamed deltas fill the target text, while the reveal
    // loop types it out at a readable pace (catching up when a chunk is large).
    // With reduced motion the text updates instantly.
    let targetText = ''
    let revealed = ''
    let apiFinished = false
    let stopReveal = false
    const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const revealLoop = (async () => {
      if (reduceMotion) return
      while (!stopReveal) {
        if (!mountedRef.current || controller.signal.aborted || abortRef.current !== controller) return
        if (revealed.length < targetText.length) {
          const backlog = targetText.length - revealed.length
          const step = Math.max(1, Math.ceil(backlog / 20))
          revealed = targetText.slice(0, revealed.length + step)
          const snapshot = revealed
          setMessages((prev) => prev.map((message) => (message.id === assistantMessage.id ? { ...message, content: snapshot } : message)))
        } else if (apiFinished) {
          return
        }
        await sleep(TYPE_TICK_MS)
      }
    })()

    try {
      const full = await streamChatReply({
        config,
        history: nextHistory,
        signal: controller.signal,
        onDelta: (text) => {
          if (!mountedRef.current || controller.signal.aborted || abortRef.current !== controller) return
          targetText = text
          if (reduceMotion) {
            setMessages((prev) => prev.map((message) => (message.id === assistantMessage.id ? { ...message, content: text } : message)))
          }
        },
      })
      if (!mountedRef.current || controller.signal.aborted || abortRef.current !== controller) return
      const finalText = full.trim()
      if (!finalText) throw new ChatRequestError('Модель вернула пустой ответ. Попробуйте ещё раз.')
      targetText = finalText
      apiFinished = true
      if (!reduceMotion) {
        await revealLoop
        if (!mountedRef.current || controller.signal.aborted || abortRef.current !== controller) return
      }
      const finalMessages = [...nextHistory, { ...assistantMessage, content: finalText }]
      messagesRef.current = finalMessages
      saveChatHistory(finalMessages)
      setTypingId(null)
      setMessages(finalMessages)
    } catch (err) {
      stopReveal = true
      await revealLoop
      if (!mountedRef.current) return
      const message = chatErrorMessage(err)
      if (!message) return // aborted by clear/close — nothing to report
      // Model did not answer: roll back the failed bubble, put the text back into
      // the composer and mark the person as offline («не в сети»).
      messagesRef.current = previousHistory
      saveChatHistory(previousHistory)
      setTypingId(null)
      setMessages(previousHistory)
      setError(message)
      setInput((current) => current || trimmed)
    } finally {
      stopReveal = true
      if (abortRef.current === controller) {
        abortRef.current = null
        streamingRef.current = false
        if (mountedRef.current) {
          setStreaming(false)
          setTypingId(null)
          fieldRef.current?.focus()
        }
      }
    }
  }, [config])

  const clearChat = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    streamingRef.current = false
    setStreaming(false)
    setTypingId(null)
    setError(null)
    setInput('')
    messagesRef.current = []
    saveChatHistory([])
    setMessages([])
    fieldRef.current?.focus()
  }, [])

  const handleBack = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    streamingRef.current = false
    setTypingId(null)
    onBack()
  }, [onBack])

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void send(input)
  }

  const onFieldKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void send(input)
    }
  }

  const presence = streaming ? 'typing' : error || !config.configured ? 'offline' : 'online'
  const showSetupNotice = !config.configured && !messages.length

  return (
    <section className="chat-app" aria-label="Чат" data-presence={presence}>
      <StatusBar />
      <nav className="chat-app__nav">
        <button type="button" className="chat-app__back" onClick={handleBack} aria-label="Назад на домашний экран">
          {chevronIcon}
          <span>Домой</span>
        </button>
        <div className="chat-app__heading">
          <h1 className="chat-app__title">Чат</h1>
          <span className="chat-app__status" data-status={presence} role="status" aria-live="polite">
            <i aria-hidden="true" />
            {presence === 'typing' ? 'печатает…' : presence === 'online' ? 'в сети' : 'не в сети'}
          </span>
        </div>
        <button
          type="button"
          className="chat-app__clear"
          onClick={clearChat}
          disabled={!messages.length && !streaming}
          aria-label="Очистить переписку"
        >
          Очистить
        </button>
      </nav>

      <div className="chat-app__body" ref={bodyRef} role="log" aria-live="polite" aria-label="Сообщения чата">
        {showSetupNotice && (
          <div className="chat-app__empty">
            <p className="chat-app__notice" role="status">
              Чат пока не подключён. Добавьте ключ API или адрес прокси в <code>viewer/chat-config.js</code> — и он заработает.
            </p>
          </div>
        )}
        {messages.map((message) => {
          const pending = message.role === 'assistant' && !message.content
          const typingNow = message.role === 'assistant' && message.id === typingId
          return (
            <div key={message.id} className={`chat-msg chat-msg--${message.role}`}>
              {message.role === 'assistant' && (
                <img className="chat-msg__avatar" src={mascotFace} alt="" width={32} height={32} draggable={false} />
              )}
              {pending ? (
                <span className="chat-msg__bubble chat-typing" role="status" aria-label="Печатает…">
                  <i /><i /><i />
                </span>
              ) : (
                <p className={`chat-msg__bubble${typingNow ? ' is-typing' : ''}`}>
                  {message.content}
                  {typingNow && <span className="chat-typing-caret" aria-hidden="true" />}
                </p>
              )}
            </div>
          )
        })}
        {error && (
          <div className="chat-app__offline" role="alert" title={error}>
            <span className="chat-app__offline-main">
              <i aria-hidden="true" />
              Пользователь не в сети
            </span>
            <span className="chat-app__offline-hint">Попробуйте написать чуть позже</span>
          </div>
        )}
      </div>

      <form className="chat-app__composer" onSubmit={onSubmit}>
        <textarea
          ref={fieldRef}
          className="chat-app__field"
          rows={1}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onFieldKeyDown}
          placeholder={config.configured ? 'Сообщение…' : 'Чат не настроен'}
          aria-label="Сообщение"
          maxLength={CHAT_MAX_MESSAGE_CHARS}
          disabled={!config.configured}
          enterKeyHint="send"
          autoComplete="off"
        />
        <button
          type="submit"
          className="chat-app__send"
          disabled={!config.configured || streaming || !input.trim()}
          aria-label="Отправить сообщение"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
        </button>
      </form>

      <footer className="phone-home__footer" aria-hidden="true">
        <span className="phone-home__homebar" />
      </footer>
    </section>
  )
}
