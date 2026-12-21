/*
 * RADAR — a small, cache-first technology feed: Habr (static RSS cache),
 * DEV Community API and Hacker News API. Articles are never reproduced in
 * full: cards carry title, short excerpt, source, author, date, reading time
 * and a link to the original. All requests are optional and partial failures
 * keep whatever sources answered.
 */
export type RadarCategory = 'all' | 'frontend' | 'react' | 'javascript' | 'typescript' | 'ai' | 'tools'
export type RadarSource = 'habr' | 'devto' | 'hn'
export type RadarLang = 'ru' | 'en'

export type RadarItem = {
  id: string
  title: string
  summary: string
  source: RadarSource
  sourceLabel: string
  author: string
  /** Language of the original title/excerpt, used for the Blog translate toggle. */
  lang: RadarLang
  publishedAt: string
  readingMinutes: number | null
  url: string
  category: Exclude<RadarCategory, 'all'>
  tags: string[]
}

export type RadarState = {
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: RadarItem[]
  category: RadarCategory
  error: string | null
  fetchedAt: number | null
  stale: boolean
  refreshing: boolean
  sourceErrors: Partial<Record<RadarSource, string>>
}

export const RADAR_CATEGORIES: Array<{ id: RadarCategory; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'frontend', label: 'Frontend' },
  { id: 'react', label: 'React' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'ai', label: 'AI' },
  { id: 'tools', label: 'Инструменты' },
]

const CACHE_KEY = 'vitaly-radar-cache-v2'
export const RADAR_CACHE_TTL_MS = 30 * 60 * 1000
const MAX_ITEMS = 96
const DEVTO_URL = 'https://dev.to/api/articles?top=7&per_page=30'
const HN_TOP_URL = 'https://hacker-news.firebaseio.com/v0/topstories.json'
const HN_ITEM_URL = 'https://hacker-news.firebaseio.com/v0/item/'
const HABR_CACHE_URL = './radar-habr.json'

function detectLang(title: string, summary: string): RadarLang {
  const text = `${title} ${summary}`
  const cyr = (text.match(/[А-Яа-яЁё]/g) || []).length
  return cyr >= 3 ? 'ru' : 'en'
}

/** The Blog reads as the owner's own notes: scrub greetings/source names from feed copy. */
function neutralize(text: string): string {
  return text
    .replace(/(?:^|\s)привет,?\s*хабр[!.,:]?\s*/gi, ' ')
    .replace(/на\s+хабре/gi, 'в блоге')
    .replace(/хабре/gi, 'блоге')
    .replace(/хабра/gi, 'блога')
    .replace(/хабр(?:ом)?/gi, 'блог')
    .replace(/\bhabr\b/gi, 'blog')
    .replace(/\bdev\.to\b/gi, 'blog')
    .replace(/\bhacker news\b/gi, 'сообщество')
    .replace(/\s+/g, ' ')
    .replace(/^[\s!.,:;—-]+/, '')
    .trim()
}

function cleanHtml(raw: unknown, max: number): string {
  if (typeof raw !== 'string' || !raw.trim()) return ''
  let text = raw
  try {
    const doc = new DOMParser().parseFromString(raw, 'text/html')
    text = doc.body.textContent || ''
  } catch {
    text = raw.replace(/<[^>]+>/g, ' ')
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, max)
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

function classify(text: string, source: RadarSource): Exclude<RadarCategory, 'all'> {
  const value = text.toLowerCase()
  if (/(^|[^a-z])(ai|ml|llm|gpt|нейросет|ии|искусственн|machine.?learning|neural|openai|anthropic|gemini|transformer|chatgpt|deepseek|diffusion)/i.test(value)) return 'ai'
  if (/(^|[^a-z])(typescript|ts|tsx)([^a-z]|$)|тайпскрипт/i.test(value)) return 'typescript'
  if (/(^|[^a-z])(react|next\.?js|nextjs|jsx|hooks?)([^a-z]|$)|реакт/i.test(value)) return 'react'
  if (/(^|[^a-z])(javascript|js|node\.?js|ecmascript|deno|bun)([^a-z]|$)|джаваскрипт/i.test(value)) return 'javascript'
  if (/(^|[^a-z])(tools?|devops|docker|kubernetes|k8s|cli|git|linux|terminal|vscode|ide|nginx|bash|regex|инструмент|разработчик[а-я]* окруж)/i.test(value)) return 'tools'
  if (/(^|[^a-z])(frontend|front-end|css|html|web|browser|ui|ux|верстк|браузер|фронтенд)/i.test(value)) return 'frontend'
  if (source === 'hn') return 'tools'
  if (source === 'devto') return 'frontend'
  return 'frontend'
}

function parseDate(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000
    return new Date(ms).toISOString()
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value)
    if (Number.isFinite(ms)) return new Date(ms).toISOString()
  }
  return new Date().toISOString()
}

function cleanId(value: unknown, fallback: string): string {
  const text = String(value ?? '').trim()
  return text ? text.slice(0, 100) : fallback
}

async function fetchHabr(): Promise<RadarItem[]> {
  const res = await fetch(HABR_CACHE_URL, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Habr cache HTTP ${res.status}`)
  const json = (await res.json()) as { items?: unknown }
  if (!Array.isArray(json.items)) throw new Error('Habr cache: пустой ответ')
  const items: RadarItem[] = []
  for (const raw of json.items) {
    if (!raw || typeof raw !== 'object') continue
    const row = raw as Record<string, unknown>
    const title = neutralize(cleanHtml(row.title, 180))
    const url = typeof row.url === 'string' ? row.url : ''
    if (!title || !isHttpUrl(url)) continue
    const tags = Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 8) : []
    const summary = neutralize(cleanHtml(row.summary, 220))
    items.push({
      id: cleanId(row.id, `habr:${url}`),
      title,
      summary,
      source: 'habr',
      sourceLabel: 'Хабр',
      author: cleanHtml(row.author, 60) || 'Хабр',
      lang: detectLang(title, summary),
      publishedAt: parseDate(row.publishedAt),
      readingMinutes: null,
      url,
      category: classify(`${title} ${summary} ${tags.join(' ')}`, 'habr'),
      tags,
    })
  }
  return items
}

async function fetchDevTo(): Promise<RadarItem[]> {
  const res = await fetch(DEVTO_URL, { cache: 'no-store' })
  if (!res.ok) throw new Error(`DEV HTTP ${res.status}`)
  const json = (await res.json()) as unknown
  if (!Array.isArray(json)) throw new Error('DEV: неожиданный ответ')
  const items: RadarItem[] = []
  for (const raw of json) {
    if (!raw || typeof raw !== 'object') continue
    const row = raw as Record<string, unknown>
    const title = neutralize(cleanHtml(row.title, 180))
    const url = typeof row.url === 'string' ? row.url : ''
    if (!title || !isHttpUrl(url)) continue
    const tags = typeof row.tag_list === 'string'
      ? row.tag_list.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean).slice(0, 8)
      : []
    const summary = neutralize(cleanHtml(row.description || row.readable_publish_date, 220))
    const user = row.user && typeof row.user === 'object' ? row.user as Record<string, unknown> : {}
    const minutes = Number(row.reading_time_minutes)
    items.push({
      id: `devto:${cleanId(row.id, url)}`,
      title,
      summary,
      source: 'devto',
      sourceLabel: 'DEV Community',
      author: cleanHtml(user.name, 60) || 'DEV',
      lang: detectLang(title, summary),
      publishedAt: parseDate(row.published_at),
      readingMinutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null,
      url,
      category: classify(`${title} ${summary} ${tags.join(' ')}`, 'devto'),
      tags,
    })
  }
  return items
}

async function fetchHackerNews(): Promise<RadarItem[]> {
  const topRes = await fetch(HN_TOP_URL, { cache: 'no-store' })
  if (!topRes.ok) throw new Error(`HN HTTP ${topRes.status}`)
  const ids = (await topRes.json()) as unknown
  if (!Array.isArray(ids)) throw new Error('HN: неожиданный ответ')
  const chosen = ids.filter((id): id is number => typeof id === 'number').slice(0, 10)
  const settled = await Promise.allSettled(chosen.map(async (id) => {
    const res = await fetch(`${HN_ITEM_URL}${id}.json`, { cache: 'no-store' })
    if (!res.ok) throw new Error(`HN item HTTP ${res.status}`)
    return res.json() as Promise<unknown>
  }))
  const items: RadarItem[] = []
  settled.forEach((result, index) => {
    if (result.status !== 'fulfilled') return
    const raw = result.value
    if (!raw || typeof raw !== 'object') return
    const row = raw as Record<string, unknown>
    if (row.type !== 'story' || row.dead || row.deleted) return
    const title = neutralize(cleanHtml(row.title, 180).replace(/^(?:Show|Ask|Launch|Tell)\s+HN\s*:\s*/i, ''))
    if (!title) return
    // Link-only HN posts have no text to read — skip them; only self-posts with a real note stay.
    const selfText = neutralize(cleanHtml(row.text, 320))
    if (selfText.length < 24) return
    const id = chosen[index] ?? row.id
    const url = isHttpUrl(row.url) ? row.url : `https://news.ycombinator.com/item?id=${id}`
    items.push({
      id: `hn:${id}`,
      title,
      summary: selfText,
      source: 'hn',
      sourceLabel: 'Hacker News',
      author: cleanHtml(row.by, 60) || 'HN',
      lang: detectLang(title, selfText),
      publishedAt: parseDate(row.time),
      readingMinutes: null,
      url,
      category: classify(title, 'hn'),
      tags: ['hacker news'],
    })
  })
  return items
}

function dedupeAndSort(items: RadarItem[]): RadarItem[] {
  const seen = new Set<string>()
  const out: RadarItem[] = []
  for (const item of items) {
    let key = item.url
    try {
      const u = new URL(item.url)
      u.hash = ''
      u.search = ''
      key = `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase()
    } catch {}
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  out.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  return out.slice(0, MAX_ITEMS)
}

type RadarCache = { fetchedAt: number; items: RadarItem[] }

function validateItem(value: unknown): RadarItem | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (typeof row.id !== 'string' || typeof row.title !== 'string' || typeof row.url !== 'string') return null
  if (row.source !== 'habr' && row.source !== 'devto' && row.source !== 'hn') return null
  const category = row.category
  if (category !== 'frontend' && category !== 'react' && category !== 'javascript' && category !== 'typescript' && category !== 'ai' && category !== 'tools') return null
  return {
    id: row.id,
    title: row.title,
    summary: typeof row.summary === 'string' ? row.summary : '',
    source: row.source,
    sourceLabel: typeof row.sourceLabel === 'string' ? row.sourceLabel : row.source,
    author: typeof row.author === 'string' ? row.author : '',
    lang: row.lang === 'en' || row.lang === 'ru' ? row.lang : detectLang(row.title, typeof row.summary === 'string' ? row.summary : ''),
    publishedAt: parseDate(row.publishedAt),
    readingMinutes: typeof row.readingMinutes === 'number' && row.readingMinutes > 0 ? Math.round(row.readingMinutes) : null,
    url: row.url,
    category,
    tags: Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 8) : [],
  }
}

function readCache(): RadarCache | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = JSON.parse(window.localStorage.getItem(CACHE_KEY) || 'null') as { fetchedAt?: unknown; items?: unknown }
    const fetchedAt = Number(raw?.fetchedAt)
    if (!raw || !Number.isFinite(fetchedAt) || !Array.isArray(raw.items)) return null
    const items = raw.items.map(validateItem).filter((item): item is RadarItem => !!item)
    return items.length ? { fetchedAt, items } : null
  } catch {
    return null
  }
}

function writeCache(fetchedAt: number, items: RadarItem[]) {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ fetchedAt, items }))
  } catch {}
}

const cached = readCache()
let state: RadarState = {
  status: cached ? 'ready' : 'idle',
  items: cached ? cached.items : [],
  category: 'all',
  error: null,
  fetchedAt: cached ? cached.fetchedAt : null,
  stale: cached ? Date.now() - cached.fetchedAt > RADAR_CACHE_TTL_MS : false,
  refreshing: false,
  sourceErrors: {},
}
let inflight: Promise<RadarState> | null = null
let fetches = 0
const listeners = new Set<(next: RadarState) => void>()

function emit() {
  for (const listener of listeners) {
    try { listener(state) } catch {}
  }
}

function patch(next: Partial<RadarState>) {
  state = { ...state, ...next }
  emit()
}

export function getRadarState(): RadarState {
  return state
}

export function subscribeRadar(listener: (next: RadarState) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setRadarCategory(category: RadarCategory): void {
  if (category === state.category) return
  patch({ category })
}

export function radarItemsFor(stateValue: RadarState, category = stateValue.category): RadarItem[] {
  if (category === 'all') return stateValue.items
  return stateValue.items.filter((item) => item.category === category)
}

export async function refreshRadar(): Promise<RadarState> {
  if (typeof window === 'undefined') return state
  if (inflight) return inflight
  fetches++
  patch({
    status: state.items.length ? 'ready' : 'loading',
    refreshing: true,
    error: null,
    sourceErrors: {},
  })
  const run = (async () => {
    const results = await Promise.allSettled([fetchHabr(), fetchDevTo(), fetchHackerNews()])
    const sources: RadarSource[] = ['habr', 'devto', 'hn']
    const sourceErrors: Partial<Record<RadarSource, string>> = {}
    const collected: RadarItem[] = []
    let okCount = 0
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        okCount++
        collected.push(...result.value)
      } else {
        sourceErrors[sources[index]] = result.reason instanceof Error ? result.reason.message : 'Заметки недоступны'
      }
    })
    if (!okCount) {
      const message = 'Не удалось загрузить заметки. Проверьте соединение и попробуйте ещё раз.'
      patch({
        status: state.items.length ? 'ready' : 'error',
        refreshing: false,
        stale: state.items.length > 0,
        error: message,
        sourceErrors,
      })
      return state
    }
    const items = dedupeAndSort(collected)
    const fetchedAt = Date.now()
    writeCache(fetchedAt, items)
    state = {
      ...state,
      status: 'ready',
      items,
      fetchedAt,
      stale: false,
      refreshing: false,
      error: Object.keys(sourceErrors).length ? 'Часть заметок не загрузилась — показано то, что уже есть.' : null,
      sourceErrors,
    }
    emit()
    return state
  })().finally(() => {
    inflight = null
  })
  inflight = run
  return run
}

export function ensureRadarLoaded(): Promise<RadarState> {
  if (inflight) return inflight
  const cache = readCache()
  if (cache) {
    const fresh = Date.now() - cache.fetchedAt <= RADAR_CACHE_TTL_MS
    if (state.status !== 'ready' || state.items.length !== cache.items.length) {
      state = {
        ...state,
        status: 'ready',
        items: cache.items,
        fetchedAt: cache.fetchedAt,
        stale: !fresh,
      }
      emit()
    }
    if (fresh) return Promise.resolve(state)
  }
  return refreshRadar()
}

export function radarDebug() {
  return {
    status: state.status,
    items: state.items.length,
    category: state.category,
    fetchedAt: state.fetchedAt,
    stale: state.stale,
    refreshing: state.refreshing,
    sourceErrors: state.sourceErrors,
    fetches,
    cache: !!readCache(),
  }
}

if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__vitaliRadar = {
    getState: getRadarState,
    debug: radarDebug,
    refresh: refreshRadar,
    setCategory: setRadarCategory,
  }
}
