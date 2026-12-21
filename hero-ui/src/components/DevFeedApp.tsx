import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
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

const backIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
)

const refreshIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 11a8 8 0 1 0-2.3 6.3" />
    <path d="M20 4.5V11h-6.5" />
  </svg>
)

const externalIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 5h5v5M19 5l-8 8" />
    <path d="M18 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
)

const playIcon = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8.2 5.2v13.6a1 1 0 0 0 1.53.85l10.8-6.8a1 1 0 0 0 0-1.7L9.73 4.35A1 1 0 0 0 8.2 5.2Z" />
  </svg>
)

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

function embedUrl(id: string, active: boolean): string {
  const base = `https://www.youtube.com/embed/${encodeURIComponent(id)}?enablejsapi=1&playsinline=1&rel=0&modestbranding=1`
  return active ? `${base}&autoplay=1&mute=1` : base
}

function FeedSlide({
  item,
  index,
  activeIndex,
  total,
  categoryLabel,
  tagline,
}: {
  item: DevFeedVideo
  index: number
  activeIndex: number
  total: number
  categoryLabel: string
  tagline: string
}) {
  const active = index === activeIndex
  const preload = index === activeIndex || index === activeIndex + 1
  return (
    <article
      className={`devfeed-slide${active ? ' is-active' : ''}`}
      data-devfeed-slide
      data-index={index}
      data-video-id={item.id}
      data-active={active ? 'true' : 'false'}
    >
      <div className="devfeed-player">
        {preload ? (
          <iframe
            key={`${item.id}-${active ? 'active' : 'next'}`}
            className="devfeed-player__frame"
            src={embedUrl(item.id, active)}
            title={`Видео: ${item.title}`}
            loading={active ? 'eager' : 'lazy'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <a
            className="devfeed-player__poster"
            href={item.url}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={`Открыть видео: ${item.title}`}
            tabIndex={-1}
          >
            <img src={item.thumbnail} alt="" loading="lazy" draggable={false} />
            <span className="devfeed-player__play" aria-hidden="true">{playIcon}</span>
          </a>
        )}
      </div>

      <div className="devfeed-info">
        <div className="devfeed-info__meta">
          <span className="devfeed-info__cat">{categoryLabel}</span>
          <span className="devfeed-info__tagline">{tagline}</span>
          <time dateTime={item.publishedAt}>{formatFeedDate(item.publishedAt)}</time>
        </div>
        <h2 className="devfeed-info__title">{item.title}</h2>
        <div className="devfeed-info__channel">
          <span className="devfeed-info__avatar" aria-hidden="true">{item.channelTitle.slice(0, 1).toUpperCase()}</span>
          <span>
            <b>{item.channelTitle}</b>
            <small>YouTube · автор ролика</small>
          </span>
        </div>
        {item.description && <p className="devfeed-info__desc">{item.description}</p>}
        <div className="devfeed-info__foot">
          <span className="devfeed-info__count">{index + 1} / {total}</span>
          <a className="devfeed-info__link" href={item.url} target="_blank" rel="noreferrer noopener" data-devfeed-link>
            Смотреть на YouTube
            {externalIcon}
          </a>
        </div>
      </div>
    </article>
  )
}

export function DevFeedApp({ onBack }: DevFeedAppProps) {
  const state = useSyncExternalStore(subscribeDevFeed, getDevFeedState, getDevFeedState)
  const [activeIndex, setActiveIndex] = useState(0)
  const stackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void ensureDevFeedLoaded()
  }, [])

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
    >
      <nav className="devfeed-app__nav">
        <button type="button" className="devfeed-app__back" onClick={onBack} aria-label="Назад в телефон">
          {backIcon}
          <span>назад</span>
        </button>
        <div className="devfeed-app__heading">
          <h1 className="devfeed-app__title">DEV FEED</h1>
          <span className="devfeed-app__status" data-status={state.status} role="status" aria-live="polite">
            <i aria-hidden="true" />
            {statusLabel}
          </span>
        </div>
        <button
          type="button"
          className="devfeed-app__refresh"
          data-devfeed-refresh
          onClick={() => { void refreshDevFeed() }}
          disabled={!state.configured || loading || state.refreshing}
          aria-label="Обновить подборку"
        >
          {refreshIcon}
        </button>
      </nav>

      {!state.configured ? (
        <div className="devfeed-unconfigured" data-devfeed-unconfigured>
          <span className="devfeed-unconfigured__badge" aria-hidden="true">{playIcon}</span>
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
      ) : (
        <div className="devfeed-body">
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

          {state.error && state.items.length > 0 && (
            <p className="devfeed-notice" role="status">{state.error}</p>
          )}

          {loading && (
            <div className="devfeed-state" role="status" data-devfeed-loading>
              <span className="devfeed-state__spinner" aria-hidden="true" />
              <b>Ищем ролики в YouTube…</b>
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
                  tagline={state.category.tagline}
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
        </div>
      )}
    </section>
  )
}
