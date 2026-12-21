import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ChevronLeft,
  ExternalLink,
  Heart,
  Play,
  RefreshCw,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  DEV_FEED_CATEGORIES,
  ensureDevFeedLoaded,
  getDevFeedState,
  refreshDevFeed,
  selectDevFeedCategory,
  subscribeDevFeed,
  type DevFeedVideo,
} from '../lib/dev-feed'

type DevFeedAppProps = {
  onBack: () => void
}

const LIKES_KEY = 'vitaly-devfeed-likes-v1'
const MUTED_KEY = 'vitaly-devfeed-muted-v1'

function readLikes(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = JSON.parse(window.localStorage.getItem(LIKES_KEY) || '[]') as unknown
    return new Set(Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

function saveLikes(likes: Set<string>) {
  try {
    window.localStorage.setItem(LIKES_KEY, JSON.stringify([...likes]))
  } catch {}
}

function readMuted(): boolean {
  if (typeof window === 'undefined') return true
  try {
    // Autoplay-safe default is muted; an explicit un-mute is remembered.
    return window.localStorage.getItem(MUTED_KEY) !== '0'
  } catch {
    return true
  }
}

function saveMuted(muted: boolean) {
  try {
    window.localStorage.setItem(MUTED_KEY, muted ? '1' : '0')
  } catch {}
}

function formatFeedDate(iso: string): string {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return ''
  const days = Math.max(0, Math.floor((Date.now() - ms) / 86400000))
  if (days === 0) return 'сегодня'
  if (days === 1) return 'вчера'
  if (days < 7) return `${days} дн. назад`
  try {
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(new Date(ms)).replace('.', '')
  } catch {
    return ''
  }
}

/** Full-screen Shorts embed: muted autoplay + loop, YouTube chrome stripped. */
function embedUrl(id: string, active: boolean): string {
  const params = new URLSearchParams({
    enablejsapi: '1',
    playsinline: '1',
    rel: '0',
    modestbranding: '1',
    controls: '0',
    iv_load_policy: '3',
    disablekb: '1',
    fs: '0',
    cc_load_policy: '0',
    loop: '1',
    playlist: id,
  })
  if (active) {
    params.set('autoplay', '1')
    params.set('mute', '1')
  }
  return `https://www.youtube.com/embed/${encodeURIComponent(id)}?${params.toString()}`
}

function postFrameCommand(frame: HTMLIFrameElement | null, func: string) {
  try {
    frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), '*')
  } catch {}
}

function FeedSlide({
  item,
  index,
  activeIndex,
  total,
  categoryLabel,
  paused,
  muted,
  liked,
  onTogglePause,
  onToggleMute,
  onToggleLike,
  onShare,
}: {
  item: DevFeedVideo
  index: number
  activeIndex: number
  total: number
  categoryLabel: string
  paused: boolean
  muted: boolean
  liked: boolean
  onTogglePause: (id: string) => void
  onToggleMute: () => void
  onToggleLike: (id: string) => void
  onShare: (item: DevFeedVideo) => void
}) {
  const active = index === activeIndex
  const preload = active || index === activeIndex + 1
  const frameRef = useRef<HTMLIFrameElement>(null)

  const syncFrame = () => {
    const frame = frameRef.current
    if (!frame || !active) return
    postFrameCommand(frame, muted ? 'mute' : 'unMute')
    postFrameCommand(frame, paused ? 'pauseVideo' : 'playVideo')
  }

  useEffect(() => {
    if (!active) return
    syncFrame()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync latest controls into the active iframe
  }, [active, muted, paused, item.id])

  return (
    <article
      className={`devfeed-slide${active ? ' is-active' : ''}${active && paused ? ' is-paused' : ''}`}
      data-devfeed-slide
      data-index={index}
      data-video-id={item.id}
      data-active={active ? 'true' : 'false'}
      aria-current={active ? 'true' : undefined}
    >
      <div className="devfeed-player">
        {preload ? (
          <iframe
            ref={frameRef}
            key={`${item.id}-${active ? 'active' : 'next'}`}
            className="devfeed-player__frame"
            src={embedUrl(item.id, active)}
            title={`Видео: ${item.title}`}
            loading={active ? 'eager' : 'lazy'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            tabIndex={-1}
            onLoad={syncFrame}
          />
        ) : (
          <div className="devfeed-player__poster" aria-hidden="true">
            <img src={item.thumbnail} alt="" loading="lazy" draggable={false} />
            <span className="devfeed-player__play">
              <Play size={26} strokeWidth={1.8} fill="currentColor" />
            </span>
          </div>
        )}
      </div>

      {active && (
        <button
          type="button"
          className="devfeed-tap"
          data-devfeed-tap
          aria-label={paused ? 'Продолжить видео' : 'Пауза'}
          onClick={() => onTogglePause(item.id)}
        />
      )}

      {active && paused && (
        <span className="devfeed-paused" data-devfeed-paused aria-hidden="true">
          <Play size={44} strokeWidth={1.7} fill="currentColor" />
        </span>
      )}

      <div className="devfeed-overlay">
        <div className="devfeed-info">
          <div className="devfeed-info__meta">
            <span className="devfeed-info__cat">{categoryLabel}</span>
            <time dateTime={item.publishedAt}>{formatFeedDate(item.publishedAt)}</time>
            <span className="devfeed-info__count">{index + 1} / {total}</span>
          </div>
          <h2 className="devfeed-info__title">{item.title}</h2>
          <div className="devfeed-info__channel">
            <b>{item.channelTitle}</b>
          </div>
          {item.description && <p className="devfeed-info__desc">{item.description}</p>}
        </div>

        <div className="devfeed-rail" aria-label="Действия с видео">
          <span className="devfeed-rail__avatar" aria-hidden="true">
            {(item.channelTitle || '?').slice(0, 1).toUpperCase()}
          </span>
          <button
            type="button"
            className={`devfeed-action devfeed-action--like${liked ? ' is-active' : ''}`}
            data-devfeed-like
            aria-label={liked ? 'Убрать лайк' : 'Нравится'}
            aria-pressed={liked}
            onClick={() => onToggleLike(item.id)}
          >
            <Heart size={25} strokeWidth={1.8} fill={liked ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className="devfeed-action devfeed-action--mute"
            data-devfeed-mute
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            aria-pressed={!muted}
            onClick={onToggleMute}
          >
            {muted
              ? <VolumeX size={24} strokeWidth={1.8} />
              : <Volume2 size={24} strokeWidth={1.8} />}
          </button>
          <button
            type="button"
            className="devfeed-action"
            data-devfeed-share
            aria-label="Поделиться"
            onClick={() => onShare(item)}
          >
            <Share2 size={23} strokeWidth={1.8} />
          </button>
          <a
            className="devfeed-action devfeed-info__link"
            href={item.url}
            target="_blank"
            rel="noreferrer noopener"
            data-devfeed-link
            aria-label="Открыть оригинал на YouTube"
            title="Оригинал"
          >
            <ExternalLink size={22} strokeWidth={1.8} />
          </a>
        </div>
      </div>
    </article>
  )
}

export function DevFeedApp({ onBack }: DevFeedAppProps) {
  const state = useSyncExternalStore(subscribeDevFeed, getDevFeedState, getDevFeedState)
  const [activeIndex, setActiveIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [muted, setMuted] = useState(() => readMuted())
  const [likes, setLikes] = useState(() => readLikes())
  const [notice, setNotice] = useState<string | null>(null)
  const stackRef = useRef<HTMLDivElement>(null)
  const noticeTimer = useRef<number | null>(null)

  const showNotice = (text: string) => {
    setNotice(text)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => {
      noticeTimer.current = null
      setNotice(null)
    }, 1800)
  }

  useEffect(() => {
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    }
  }, [])

  useEffect(() => {
    void ensureDevFeedLoaded()
  }, [])

  useEffect(() => {
    setPaused(false)
  }, [activeIndex, state.selected])

  useEffect(() => {
    setActiveIndex(0)
    const stack = stackRef.current
    if (!stack) return
    stack.scrollTop = 0
    if (typeof IntersectionObserver === 'undefined') return
    const slides = Array.from(stack.querySelectorAll<HTMLElement>('[data-devfeed-slide]'))
    if (!slides.length) return
    const observer = new IntersectionObserver((entries) => {
      let candidate: number | null = null
      let bestRatio = 0
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const idx = Number((entry.target as HTMLElement).dataset.index)
        if (!Number.isInteger(idx)) continue
        if (entry.intersectionRatio >= 0.55 && entry.intersectionRatio > bestRatio) {
          bestRatio = entry.intersectionRatio
          candidate = idx
        }
      }
      if (candidate !== null) setActiveIndex(candidate)
    }, { root: stack, threshold: [0.55, 0.75] })
    slides.forEach((slide) => observer.observe(slide))
    return () => observer.disconnect()
  }, [state.items, state.selected])

  const activeId = state.items[activeIndex]?.id || ''
  const togglePause = (id: string) => {
    if (id !== activeId) return
    setPaused((prev) => !prev)
  }
  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev
      saveMuted(next)
      return next
    })
  }
  const toggleLike = (id: string) => {
    setLikes((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      saveLikes(next)
      return next
    })
  }
  const copyLink = async (url: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(url)
      showNotice('Ссылка скопирована')
    } catch {
      showNotice('Не удалось скопировать ссылку')
    }
  }
  const shareItem = (item: DevFeedVideo) => {
    const data = { title: item.title, text: `${item.title} — ${item.channelTitle}`, url: item.url }
    try {
      if (typeof navigator.share === 'function') {
        void navigator.share(data).catch((err: unknown) => {
          if ((err as { name?: string } | null)?.name === 'AbortError') return
          void copyLink(item.url)
        })
        return
      }
    } catch {}
    void copyLink(item.url)
  }

  const loading = state.status === 'loading' && state.items.length === 0
  const fatalError = state.status === 'error' && state.items.length === 0
  const statusLabel =
    !state.configured ? 'не настроено' :
    loading ? 'загрузка…' :
    fatalError ? 'ошибка' :
    state.refreshing ? 'обновление…' :
    state.status === 'ready' ? 'онлайн' : 'ожидание'

  return (
    <section
      className="devfeed-app"
      aria-label="DEV FEED"
      data-status={state.status}
      data-configured={state.configured ? 'true' : 'false'}
      data-category={state.selected}
      data-refreshing={state.refreshing ? 'true' : 'false'}
      data-paused={paused ? 'true' : 'false'}
      data-muted={muted ? 'true' : 'false'}
    >
      <nav className="devfeed-app__nav" aria-label="DEV FEED">
        <button type="button" className="devfeed-app__back" onClick={onBack} aria-label="Назад в телефон">
          <ChevronLeft size={24} strokeWidth={1.9} />
        </button>
        {state.configured ? (
          <div className="devfeed-cats" role="group" aria-label="Категории DEV FEED">
            {DEV_FEED_CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                className={`devfeed-cat${state.selected === category.id ? ' is-active' : ''}`}
                data-devfeed-category={category.id}
                aria-pressed={state.selected === category.id}
                onClick={() => { void selectDevFeedCategory(category.id) }}
              >
                {category.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="devfeed-app__heading">
            <h1 className="devfeed-app__title">DEV FEED</h1>
          </div>
        )}
        <button
          type="button"
          className="devfeed-app__refresh"
          data-devfeed-refresh
          onClick={() => { void refreshDevFeed() }}
          disabled={!state.configured || loading || state.refreshing}
          aria-label="Обновить подборку"
        >
          <RefreshCw size={18} strokeWidth={1.9} />
        </button>
        <span className="devfeed-app__status devfeed-vh" data-status={state.status} role="status" aria-live="polite">
          <i aria-hidden="true" />
          {statusLabel}
        </span>
      </nav>

      {!state.configured ? (
        <div className="devfeed-body">
          <div className="devfeed-unconfigured" data-devfeed-unconfigured>
            <span className="devfeed-unconfigured__badge" aria-hidden="true">
              <Play size={26} strokeWidth={1.8} fill="currentColor" />
            </span>
            <span className="devfeed-unconfigured__kicker">автоматическая видеолента</span>
            <h2>DEV FEED пока не настроен</h2>
            <p>
              Чтобы лента искала свежие ролики про AI, эксперименты, технологии и разработку через
              YouTube Data API, добавьте ключ в <code>viewer/feed-config.js</code>.
            </p>
            <ul>
              <li>создайте ключ <b>YouTube Data API v3</b> в Google Cloud;</li>
              <li>ограничьте его HTTP referrer сайта и только этим API;</li>
              <li>задайте дневные квоты — результаты кэшируются на 6 часов.</li>
            </ul>
            <p className="devfeed-unconfigured__note">
              Без ключа приложение не делает сетевых запросов и не мешает остальному телефону. Включённые
              категории: AI Trends, AI Experiments, Tech News, Coding &amp; Development.
            </p>
          </div>
        </div>
      ) : (
        <div className="devfeed-body">
          {state.error && state.items.length > 0 && (
            <p className="devfeed-notice" role="status">{state.error}</p>
          )}

          {loading && (
            <div className="devfeed-state" role="status" data-devfeed-loading>
              <span className="devfeed-state__spinner" aria-hidden="true" />
              <b>Ищем ролики…</b>
              <small>{state.category.label} · {state.category.tagline}</small>
            </div>
          )}

          {fatalError && (
            <div className="devfeed-state devfeed-state--error" role="alert">
              <b>DEV FEED не загрузился</b>
              <small>{state.error}</small>
              <button type="button" className="devfeed-state__retry" onClick={() => { void refreshDevFeed() }}>
                Попробовать ещё
              </button>
            </div>
          )}

          {!loading && !fatalError && state.items.length > 0 && (
            <div className="devfeed-stack" ref={stackRef} data-devfeed-stack aria-label={`Лента ${state.category.label}`}>
              {state.items.map((item, index) => (
                <FeedSlide
                  key={item.id}
                  item={item}
                  index={index}
                  activeIndex={activeIndex}
                  total={state.items.length}
                  categoryLabel={state.category.label}
                  paused={paused}
                  muted={muted}
                  liked={likes.has(item.id)}
                  onTogglePause={togglePause}
                  onToggleMute={toggleMute}
                  onToggleLike={toggleLike}
                  onShare={shareItem}
                />
              ))}
            </div>
          )}

          {!loading && !fatalError && state.items.length === 0 && (
            <div className="devfeed-state" role="status">
              <b>Пока нет роликов</b>
              <small>Обновите подборку чуть позже.</small>
            </div>
          )}

          {notice && (
            <div className="devfeed-toast" role="status" data-devfeed-toast>{notice}</div>
          )}
        </div>
      )}
    </section>
  )
}
