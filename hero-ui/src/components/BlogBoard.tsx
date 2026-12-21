import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { ArrowRight, ChevronLeft, Languages, LoaderCircle } from 'lucide-react'
import {
  curateBlogItems,
  ensureRadarLoaded,
  fetchDevArticleBody,
  getRadarState,
  paragraphsOf,
  subscribeRadar,
  type RadarItem,
} from '../lib/radar'
import { isEnglishText, translateText } from '../lib/translate'

type TranslatedEntry =
  | { status: 'loading' }
  | { status: 'done'; title: string; summary: string }
  | { status: 'error'; error: string }

type ParagraphEntry =
  | { status: 'loading' }
  | { status: 'done'; paragraphs: string[] }
  | { status: 'error'; error: string }

type ArticleBody =
  | { status: 'loading' }
  | { status: 'ready'; content: string }
  | { status: 'error'; error: string }

const CURATED_LIMIT = 8

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(new Date(iso)).replace('.', '')
  } catch {
    return ''
  }
}

function readingMinutes(item: RadarItem, text: string): number {
  if (item.readingMinutes && item.readingMinutes > 0) return item.readingMinutes
  const words = `${item.title} ${text}`.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 160))
}

export function BlogBoard() {
  const state = useSyncExternalStore(subscribeRadar, getRadarState, getRadarState)
  const [entries, setEntries] = useState<Record<string, TranslatedEntry>>({})
  const [translatedView, setTranslatedView] = useState<Record<string, boolean>>({})
  const [paragraphEntries, setParagraphEntries] = useState<Record<string, ParagraphEntry>>({})
  const [readerId, setReaderId] = useState<string | null>(null)
  const [bodies, setBodies] = useState<Record<string, ArticleBody>>({})
  const pending = useRef<Set<string>>(new Set())

  useEffect(() => {
    void ensureRadarLoaded()
  }, [])

  // “Only the best”: compact curated list, one article after another.
  const items = useMemo(() => curateBlogItems(state.items, CURATED_LIMIT), [state.items])
  const loading = state.status === 'loading' && state.items.length === 0
  const fatalError = state.status === 'error' && state.items.length === 0
  const readerItem = readerId ? state.items.find((item) => item.id === readerId) || null : null

  useEffect(() => {
    if (readerId && !readerItem) setReaderId(null)
  }, [readerId, readerItem])

  // Full article body for DEV Community notes is loaded lazily when the reader opens.
  // Keyed by id only: putting the whole `bodies` map in deps would cancel the
  // in-flight request as soon as the loading state is stored.
  const pendingDevId = readerItem && readerItem.source === 'devto' && !readerItem.content ? readerItem.id : null
  useEffect(() => {
    if (!pendingDevId) return
    const existing = bodies[pendingDevId]
    if (existing && existing.status !== 'error') return
    const item = state.items.find((entry) => entry.id === pendingDevId)
    if (!item) return
    let cancelled = false
    setBodies((prev) => ({ ...prev, [pendingDevId]: { status: 'loading' } }))
    void fetchDevArticleBody(item)
      .then((content) => {
        if (!cancelled) setBodies((prev) => ({ ...prev, [pendingDevId]: { status: 'ready', content } }))
      })
      .catch((err) => {
        if (!cancelled) {
          setBodies((prev) => ({
            ...prev,
            [pendingDevId]: { status: 'error', error: err instanceof Error ? err.message : 'Не удалось открыть статью' },
          }))
        }
      })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by article id; bodies is read at start only
  }, [pendingDevId])

  // If the card was already translated before opening the reader, translate the article body too.
  useEffect(() => {
    if (!readerItem || readerItem.lang !== 'en' || !translatedView[readerItem.id]) return
    if (paragraphEntries[readerItem.id] || pending.current.has(readerItem.id)) return
    const bodyState = bodies[readerItem.id]
    if (readerItem.source === 'devto' && !readerItem.content && (!bodyState || bodyState.status === 'loading')) return
    const baseContent = readerItem.content || (bodyState?.status === 'ready' ? bodyState.content : '') || readerItem.summary
    void requestTranslation(readerItem, paragraphsOf(baseContent))
  }, [readerItem, bodies, translatedView, paragraphEntries])

  const requestTranslation = async (item: RadarItem, paragraphTexts?: string[]) => {
    const id = item.id
    if (pending.current.has(id)) return
    pending.current.add(id)
    setEntries((prev) => ({ ...prev, [id]: { status: 'loading' } }))
    if (paragraphTexts && paragraphTexts.length) {
      setParagraphEntries((prev) => ({ ...prev, [id]: { status: 'loading' } }))
    }
    try {
      const translateTitle = item.lang === 'en' || isEnglishText(item.title)
      const translateSummary = isEnglishText(item.summary)
      const [title, summary] = await Promise.all([
        translateTitle ? translateText(item.title) : Promise.resolve(item.title),
        translateSummary ? translateText(item.summary) : Promise.resolve(item.summary),
      ])
      let translatedParagraphs: string[] | undefined
      if (paragraphTexts && paragraphTexts.length) {
        translatedParagraphs = await Promise.all(
          paragraphTexts.map((paragraph) => (isEnglishText(paragraph) ? translateText(paragraph) : Promise.resolve(paragraph))),
        )
        setParagraphEntries((prev) => ({ ...prev, [id]: { status: 'done', paragraphs: translatedParagraphs! } }))
      }
      setEntries((prev) => ({ ...prev, [id]: { status: 'done', title, summary } }))
      setTranslatedView((prev) => ({ ...prev, [id]: true }))
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Не удалось перевести'
      setEntries((prev) => ({ ...prev, [id]: { status: 'error', error: message } }))
      if (paragraphTexts && paragraphTexts.length) {
        setParagraphEntries((prev) => ({ ...prev, [id]: { status: 'error', error: message } }))
      }
    } finally {
      pending.current.delete(id)
    }
  }

  const toggleTranslation = (item: RadarItem) => {
    const entry = entries[item.id]
    if (entry?.status === 'done') {
      setTranslatedView((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
      return
    }
    if (entry?.status === 'loading' || pending.current.has(item.id)) return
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

  const translateButton = (item: RadarItem, label?: string) => {
    if (item.lang !== 'en') return null
    const entry = entries[item.id]
    const paraEntry = paragraphEntries[item.id]
    const showTranslated = !!translatedView[item.id] && entry?.status === 'done'
    const busy = entry?.status === 'loading' || pending.current.has(item.id) || paraEntry?.status === 'loading'
    return (
      <button
        type="button"
        className={`blog-translate${showTranslated ? ' is-active' : ''}`}
        data-blog-translate={item.id}
        onClick={() => toggleTranslation(item)}
        disabled={busy}
        aria-pressed={showTranslated}
        aria-label={label || (showTranslated ? 'Показать оригинал статьи' : 'Перевести статью на русский')}
      >
        {busy ? <LoaderCircle size={13} className="is-spinning" aria-hidden="true" /> : <Languages size={13} aria-hidden="true" />}
        <span>{busy ? 'Переводим…' : showTranslated ? 'Оригинал' : 'Перевести'}</span>
      </button>
    )
  }

  if (readerItem) {
    const view = display(readerItem)
    const itemId = readerItem.id
    const bodyState = bodies[itemId]
    const bodyLoading = readerItem.source === 'devto' && !readerItem.content && bodyState?.status === 'loading'
    const baseContent = readerItem.content || (bodyState?.status === 'ready' ? bodyState.content : '') || readerItem.summary
    const originalParagraphs = paragraphsOf(baseContent)
    const paraEntry = paragraphEntries[itemId]
    const translatedParagraphs = view.showTranslated && paraEntry?.status === 'done' ? paraEntry.paragraphs : null
    const paragraphs = translatedParagraphs || originalParagraphs
    const minutes = readingMinutes(readerItem, baseContent)
    const error = view.entry?.status === 'error'
      ? view.entry.error
      : paraEntry?.status === 'error'
        ? paraEntry.error
        : bodyState?.status === 'error'
          ? bodyState.error
          : null
    const busy = view.entry?.status === 'loading' || paraEntry?.status === 'loading' || pending.current.has(itemId)

    const onReaderTranslate = () => {
      if (readerItem.lang !== 'en' || busy) return
      if (view.showTranslated) {
        setTranslatedView((prev) => ({ ...prev, [itemId]: false }))
        return
      }
      if (view.entry?.status === 'done' && paraEntry?.status === 'done') {
        setTranslatedView((prev) => ({ ...prev, [itemId]: true }))
        return
      }
      void requestTranslation(readerItem, originalParagraphs)
    }

    return (
      <div className="blog-board" data-blog-board data-blog-reader-open data-status={state.status}>
        <article
          className="blog-reader"
          data-blog-reader
          data-blog-article={itemId}
          data-lang={readerItem.lang}
          data-translated={view.showTranslated ? 'true' : 'false'}
          style={{ '--i': 0 } as CSSProperties}
        >
          <div className="blog-reader__bar">
            <button
              type="button"
              className="blog-reader__back"
              data-blog-reader-back
              onClick={() => setReaderId(null)}
              aria-label="Вернуться к списку статей"
            >
              <ChevronLeft size={17} strokeWidth={1.9} aria-hidden="true" />
              <span>К списку</span>
            </button>
            {readerItem.lang === 'en' && (
              <button
                type="button"
                className={`blog-translate blog-translate--reader${view.showTranslated ? ' is-active' : ''}`}
                data-blog-translate={itemId}
                onClick={onReaderTranslate}
                disabled={busy}
                aria-pressed={view.showTranslated}
                aria-label={view.showTranslated ? 'Показать оригинал статьи' : 'Перевести статью на русский'}
              >
                {busy
                  ? <LoaderCircle size={13} className="is-spinning" aria-hidden="true" />
                  : <Languages size={13} aria-hidden="true" />}
                <span>{busy ? 'Переводим…' : view.showTranslated ? 'Оригинал' : 'Перевести'}</span>
              </button>
            )}
          </div>

          <h2 className="blog-reader__title">{view.title}</h2>
          <div className="blog-reader__meta">
            <time dateTime={readerItem.publishedAt}>{formatDate(readerItem.publishedAt)}</time>
            <span aria-hidden="true">·</span>
            <span>{minutes} мин чтения</span>
          </div>

          {error && <p className="blog-translate__error" role="alert">{error}</p>}

          {bodyLoading ? (
            <div className="blog-reader__loading" data-blog-article-loading role="status">
              <span className="blog-spinner" aria-hidden="true" />
              <span>Открываем статью…</span>
            </div>
          ) : (
            <div className="blog-reader__body">
              {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
            </div>
          )}
        </article>
      </div>
    )
  }

  return (
    <div className="blog-board" data-blog-board data-status={state.status}>
      {loading && (
        <div className="blog-state" role="status" data-blog-loading>
          <span className="blog-spinner" aria-hidden="true" />
          <b>Собираем статьи…</b>
        </div>
      )}

      {fatalError && (
        <div className="blog-state" role="alert">
          <b>Статьи не загрузились</b>
          <small>Проверьте соединение и попробуйте ещё раз.</small>
        </div>
      )}

      {!loading && !fatalError && items.length === 0 && (
        <div className="blog-state" role="status">
          <b>Статей пока нет</b>
          <small>Загляните чуть позже.</small>
        </div>
      )}

      {!loading && !fatalError && items.length > 0 && (
        <div className="blog-grid" data-blog-list>
          {items.map((item) => {
            const view = display(item)
            const minutes = readingMinutes(item, view.summary)
            return (
              <article
                className="blog-card"
                key={item.id}
                data-blog-item={item.id}
                data-lang={item.lang}
                data-translated={view.showTranslated ? 'true' : 'false'}
              >
                <div className="blog-card__meta">
                  <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
                  <span aria-hidden="true">·</span>
                  <span className="blog-card__read">{minutes} мин чтения</span>
                </div>
                <h3 className="blog-card__title">
                  <button
                    type="button"
                    className="blog-card__open"
                    data-blog-open={item.id}
                    onClick={() => setReaderId(item.id)}
                  >
                    {view.title}
                  </button>
                </h3>
                {view.summary && <p className="blog-card__summary">{view.summary}</p>}
                {view.entry?.status === 'error' && (
                  <p className="blog-translate__error" role="alert">{view.entry.error}</p>
                )}
                <div className="blog-card__actions">
                  {item.lang === 'en' && translateButton(item)}
                  <button
                    type="button"
                    className="blog-card__more"
                    data-blog-open={item.id}
                    onClick={() => setReaderId(item.id)}
                    aria-label={`Читать: ${view.title}`}
                  >
                    Читать <ArrowRight size={14} strokeWidth={1.9} aria-hidden="true" />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
