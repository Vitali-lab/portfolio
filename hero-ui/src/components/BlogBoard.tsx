import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, Languages, LoaderCircle, RefreshCw } from 'lucide-react'
import {
  ensureRadarLoaded,
  getRadarState,
  refreshRadar,
  setRadarCategory,
  subscribeRadar,
  type RadarCategory,
  type RadarItem,
} from '../lib/radar'
import { isEnglishText, translateText } from '../lib/translate'

type BlogFilter = 'all' | 'ai' | 'dev'

type TranslatedEntry =
  | { status: 'loading' }
  | { status: 'done'; title: string; summary: string }
  | { status: 'error'; error: string }

const FILTERS: Array<{ id: BlogFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'ai', label: 'AI' },
  { id: 'dev', label: 'Разработка' },
]

const CATEGORY_LABEL: Record<RadarItem['category'], string> = {
  frontend: 'Frontend',
  react: 'React',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  ai: 'AI',
  tools: 'Инструменты',
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(new Date(iso)).replace('.', '')
  } catch {
    return ''
  }
}

function matchesFilter(item: RadarItem, filter: BlogFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'ai') return item.category === 'ai'
  return item.category !== 'ai'
}

function readingMinutes(item: RadarItem, text: string): number {
  if (item.readingMinutes && item.readingMinutes > 0) return item.readingMinutes
  const words = `${item.title} ${text}`.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 160))
}

function splitParagraphs(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const sentences = clean.match(/[^.!?…]+[.!?…]+["»)]?|[^.!?…]+$/g) || [clean]
  if (sentences.length <= 2) return [clean]
  const paragraphs: string[] = []
  for (let i = 0; i < sentences.length; i += 2) {
    const chunk = sentences.slice(i, i + 2).join(' ').trim()
    if (chunk) paragraphs.push(chunk)
  }
  return paragraphs
}

export function BlogBoard() {
  const state = useSyncExternalStore(subscribeRadar, getRadarState, getRadarState)
  const [entries, setEntries] = useState<Record<string, TranslatedEntry>>({})
  const [translatedView, setTranslatedView] = useState<Record<string, boolean>>({})
  const [readerId, setReaderId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(6)
  const [introDone, setIntroDone] = useState(false)

  useEffect(() => {
    void ensureRadarLoaded()
  }, [])

  // Stagger the cards only on the first entrance; returning from the reader
  // brings the list back instantly without replaying the entrance.
  useEffect(() => {
    const timer = window.setTimeout(() => setIntroDone(true), 1100)
    return () => window.clearTimeout(timer)
  }, [])

  // `category` in the shared feed store is reused as the active blog filter.
  const filter = (['all', 'ai', 'dev'].includes(state.category) ? state.category : 'all') as BlogFilter
  const setFilter = (id: BlogFilter) => {
    if (id === filter) return
    setRadarCategory(id as unknown as RadarCategory)
  }

  const items = useMemo(
    () => state.items.filter((item) => matchesFilter(item, filter) && item.summary.trim().length > 0),
    [state.items, filter],
  )
  const visibleItems = items.slice(0, visibleCount)
  const remaining = items.length - visibleItems.length
  const loading = state.status === 'loading' && state.items.length === 0
  const fatalError = state.status === 'error' && state.items.length === 0
  const readerItem = readerId ? state.items.find((item) => item.id === readerId) || null : null

  useEffect(() => {
    if (readerId && !readerItem) setReaderId(null)
  }, [readerId, readerItem])

  useEffect(() => {
    setVisibleCount(6)
  }, [filter])

  const requestTranslation = async (item: RadarItem) => {
    setEntries((prev) => ({ ...prev, [item.id]: { status: 'loading' } }))
    try {
      const translateTitle = item.lang === 'en' || isEnglishText(item.title)
      const translateSummary = isEnglishText(item.summary)
      const [title, summary] = await Promise.all([
        translateTitle ? translateText(item.title) : Promise.resolve(item.title),
        translateSummary ? translateText(item.summary) : Promise.resolve(item.summary),
      ])
      setEntries((prev) => ({ ...prev, [item.id]: { status: 'done', title, summary } }))
      setTranslatedView((prev) => ({ ...prev, [item.id]: true }))
    } catch (err) {
      setEntries((prev) => ({
        ...prev,
        [item.id]: { status: 'error', error: err instanceof Error ? err.message : 'Не удалось перевести' },
      }))
    }
  }

  const toggleTranslation = (item: RadarItem) => {
    const entry = entries[item.id]
    if (entry?.status === 'done') {
      setTranslatedView((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
      return
    }
    if (entry?.status === 'loading') return
    void requestTranslation(item)
  }

  const display = (item: RadarItem) => {
    const entry = entries[item.id]
    const showTranslated = !!translatedView[item.id] && entry?.status === 'done'
    return {
      entry,
      showTranslated,
      title: showTranslated && entry ? entry.title : item.title,
      summary: showTranslated && entry ? entry.summary : item.summary,
    }
  }

  const translateButton = (item: RadarItem, compact: boolean) => {
    if (item.lang !== 'en') return null
    const entry = entries[item.id]
    const showTranslated = !!translatedView[item.id] && entry?.status === 'done'
    const busy = entry?.status === 'loading'
    return (
      <button
        type="button"
        className={`blog-translate${compact ? ' blog-translate--compact' : ''}${showTranslated ? ' is-active' : ''}`}
        data-blog-translate={item.id}
        onClick={() => toggleTranslation(item)}
        disabled={busy}
        aria-pressed={showTranslated}
        aria-label={showTranslated ? 'Показать оригинал статьи' : 'Перевести статью на русский'}
      >
        {busy ? <LoaderCircle size={13} className="is-spinning" aria-hidden="true" /> : <Languages size={13} aria-hidden="true" />}
        <span>{busy ? 'Переводим…' : showTranslated ? 'Оригинал' : 'Перевести'}</span>
      </button>
    )
  }

  const openReader = (id: string) => setReaderId(id)

  if (readerItem) {
    const view = display(readerItem)
    const minutes = readingMinutes(readerItem, view.summary)
    const paragraphs = splitParagraphs(view.summary)
    return (
      <div className="blog-board" data-blog-board data-blog-reader-open data-category={filter} data-status={state.status}>
        <article
          className="blog-reader"
          data-blog-reader
          data-blog-article={readerItem.id}
          data-lang={readerItem.lang}
          data-translated={view.showTranslated ? 'true' : 'false'}
          style={{ '--brand': 'var(--universe-accent, #cc4b2b)' } as CSSProperties}
        >
          <div className="blog-reader__bar">
            <button
              type="button"
              className="blog-reader__back"
              data-blog-reader-back
              onClick={() => setReaderId(null)}
              aria-label="Вернуться к списку заметок"
            >
              <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
              <span>К списку</span>
            </button>
            <span className="blog-reader__cat">{CATEGORY_LABEL[readerItem.category]}</span>
            <time dateTime={readerItem.publishedAt}>{formatDate(readerItem.publishedAt)}</time>
            <span className="blog-reader__read">{minutes} мин чтения</span>
            {translateButton(readerItem, false)}
          </div>
          {view.entry?.status === 'error' && (
            <p className="blog-translate__error" role="alert">{view.entry.error}</p>
          )}
          <h2 className="blog-reader__title">{view.title}</h2>
          <div className="blog-reader__body">
            {paragraphs.length > 0 ? (
              paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)
            ) : (
              <p>Короткая заметка.</p>
            )}
          </div>
          <footer className="blog-reader__foot">
            <span>{view.showTranslated ? 'Перевод' : 'Заметка'} · {minutes} мин</span>
            <button type="button" className="blog-card__more" onClick={() => setReaderId(null)}>
              К списку <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          </footer>
        </article>
      </div>
    )
  }

  return (
    <div className="blog-board" data-blog-board data-category={filter} data-status={state.status}>
      <div className="blog-board__bar">
        <div className="blog-filters" role="group" aria-label="Фильтр заметок">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`blog-filter${filter === item.id ? ' is-active' : ''}`}
              data-blog-filter={item.id}
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="blog-board__meta">
          {state.items.length > 0 ? `${items.length} из ${state.items.length}` : 'Заметки'}
        </span>
        <button
          type="button"
          className="blog-refresh"
          data-blog-refresh
          onClick={() => { void refreshRadar() }}
          disabled={state.refreshing || loading}
          aria-label="Обновить заметки"
        >
          <RefreshCw size={15} strokeWidth={1.9} className={state.refreshing ? 'is-spinning' : undefined} />
          <span>Обновить</span>
        </button>
      </div>

      {state.error && state.items.length > 0 && (
        <p className="blog-notice" role="status">{state.error}</p>
      )}
      {state.stale && state.items.length > 0 && (
        <p className="blog-notice blog-notice--muted" role="status">Показаны сохранённые заметки — обновите, когда появится сеть.</p>
      )}

      {loading && (
        <div className="blog-state" role="status" data-blog-loading>
          <span className="blog-spinner" aria-hidden="true" />
          <b>Собираем заметки…</b>
        </div>
      )}

      {fatalError && (
        <div className="blog-state" role="alert">
          <b>Заметки не загрузились</b>
          <small>{state.error}</small>
          <button type="button" className="blog-retry" onClick={() => { void refreshRadar() }}>Попробовать ещё</button>
        </div>
      )}

      {!loading && !fatalError && items.length === 0 && (
        <div className="blog-state" role="status">
          <b>В этой подборке пока пусто</b>
          <small>Попробуйте «Все» или обновите ленту.</small>
        </div>
      )}

      {!loading && !fatalError && items.length > 0 && (
        <div className={`blog-grid${introDone ? '' : ' is-entering'}`} data-blog-list>
          {visibleItems.map((item, index) => {
            const view = display(item)
            const minutes = readingMinutes(item, view.summary)
            return (
              <article
                className="blog-card glass-card"
                key={item.id}
                data-blog-item={item.id}
                data-lang={item.lang}
                data-translated={view.showTranslated ? 'true' : 'false'}
                style={{ '--i': Math.min(index, 7) } as CSSProperties}
              >
                <div className="blog-card__top">
                  <span className="blog-card__cat">{CATEGORY_LABEL[item.category]}</span>
                  {item.lang === 'en' && <span className="blog-card__lang">{view.showTranslated ? 'RU' : 'EN'}</span>}
                  <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
                </div>
                <h3 className="blog-card__title">
                  <button
                    type="button"
                    className="blog-card__open"
                    data-blog-open={item.id}
                    onClick={() => openReader(item.id)}
                  >
                    {view.title}
                  </button>
                </h3>
                {view.summary && <p className="blog-card__summary">{view.summary}</p>}
                {view.entry?.status === 'error' && (
                  <p className="blog-translate__error" role="alert">{view.entry.error}</p>
                )}
                <div className="blog-card__foot">
                  <span className="blog-card__read">{minutes} мин</span>
                  <div className="blog-card__actions">
                    {translateButton(item, true)}
                    <button
                      type="button"
                      className="blog-card__more"
                      data-blog-open={item.id}
                      onClick={() => openReader(item.id)}
                      aria-label={`Читать: ${view.title}`}
                    >
                      Читать <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {!loading && !fatalError && remaining > 0 && (
        <button
          type="button"
          className="blog-more"
          data-blog-more
          onClick={() => setVisibleCount((count) => count + 6)}
        >
          Показать ещё <span>+{Math.min(6, remaining)}</span>
        </button>
      )}
    </div>
  )
}
