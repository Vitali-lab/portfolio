/*
 * DEV FEED — a TikTok-style full-screen vertical feed of technology Shorts:
 * YouTube Data API v3 search.list (videoDuration=short, #shorts queries) feeds
 * the official YouTube IFrame Player (muted autoplay, looped, chrome hidden).
 * The API key is a public runtime config (viewer/feed-config.js) that must be
 * restricted in Google Cloud; without it the app shows a clear "not configured"
 * state and makes no network requests. Search results are cached per category
 * for 6 hours to save quota.
 */
export type DevFeedCategoryId = 'ai-trends' | 'ai-experiments' | 'tech-news' | 'coding'

export type DevFeedCategory = {
  id: DevFeedCategoryId
  label: string
  shortLabel: string
  query: string
  tagline: string
  /** Shorts are noisy: keep clips whose title/description/channel fits the topic. */
  relevant: RegExp
}

export const DEV_FEED_CATEGORIES: DevFeedCategory[] = [
  { id: 'ai-trends', label: 'AI Trends', shortLabel: 'AI Trends', query: 'AI technology trends 2026 #shorts', tagline: 'тренды AI и технологий', relevant: /(^|[^a-z])(ai|ии|нейросет|искусственн|machine.?learning|ml|tech|техно|trend|тренд|2026|2027|future|будущ|gpt|llm|openai|agent|агент)/i },
  { id: 'ai-experiments', label: 'AI Experiments', shortLabel: 'Experiments', query: 'AI experiment demo #shorts', tagline: 'эксперименты и демо с AI', relevant: /(^|[^a-z])(ai|ии|нейросет|experiment|эксперимент|exp|demo|демо|robot|робот|gpt|llm|neural|ml|agent|агент)/i },
  { id: 'tech-news', label: 'Tech News', shortLabel: 'Tech News', query: 'tech news this week #shorts', tagline: 'новости технологий за неделю', relevant: /(^|[^a-z])(tech|техно|news|новост|gadget|гаджет|ai|ии|smartphone|смартфон|apple|google|samsung|nvidia|openai|robot|робот|chip|чип|инновац)/i },
  { id: 'coding', label: 'Coding & Development', shortLabel: 'Coding', query: 'coding development tutorial #shorts', tagline: 'разработка и код', relevant: /(^|[^a-z])(cod(e|ing)|код|программ|developer|разработ|javascript|typescript|python|java|react|frontend|backend|web|html|css|scratch|алгоритм|tutorial|туториал|dev)/i },
]

export type DevFeedVideo = {
  id: string
  title: string
  description: string
  channelTitle: string
  publishedAt: string
  thumbnail: string
  url: string
}

export type DevFeedStatus = 'unconfigured' | 'idle' | 'loading' | 'ready' | 'error'

export type DevFeedState = {
  configured: boolean
  selected: DevFeedCategoryId
  category: DevFeedCategory
  status: DevFeedStatus
  items: DevFeedVideo[]
  error: string | null
  fetchedAt: number | null
  stale: boolean
  fromCache: boolean
  refreshing: boolean
}

type RawFeedConfig = {
  apiKey?: string
  regionCode?: string
  relevanceLanguage?: string
  maxResults?: number
}

type FeedConfig = {
  apiKey: string
  regionCode: string
  relevanceLanguage: string
  maxResults: number
}

function readConfig(): FeedConfig {
  const raw: RawFeedConfig = (typeof window !== 'undefined' && (window as unknown as { FEED_CONFIG?: RawFeedConfig }).FEED_CONFIG) || {}
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : ''
  const max = Number(raw.maxResults)
  return {
    apiKey,
    regionCode: typeof raw.regionCode === 'string' && /^[A-Z]{2}$/i.test(raw.regionCode) ? raw.regionCode.toUpperCase() : 'BY',
    relevanceLanguage: typeof raw.relevanceLanguage === 'string' && /^[a-z]{2}$/i.test(raw.relevanceLanguage) ? raw.relevanceLanguage.toLowerCase() : 'ru',
    maxResults: Number.isFinite(max) ? Math.max(4, Math.min(32, Math.round(max))) : 24,
  }
}

const CONFIG = readConfig()
const CACHE_KEY = 'vitaly-devfeed-cache-v2'
export const DEV_FEED_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const MAX_ITEMS = 24

function categoryById(id: DevFeedCategoryId): DevFeedCategory {
  return DEV_FEED_CATEGORIES.find((category) => category.id === id) || DEV_FEED_CATEGORIES[0]
}

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return ''
  let text = raw
  try {
    const doc = new DOMParser().parseFromString(raw, 'text/html')
    text = doc.body.textContent || ''
  } catch {
    text = raw.replace(/<[^>]+>/g, ' ')
  }
  return text.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim().slice(0, max)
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

function parseDate(value: unknown): string {
  if (typeof value === 'string') {
    const ms = Date.parse(value)
    if (Number.isFinite(ms)) return new Date(ms).toISOString()
  }
  return new Date().toISOString()
}

function normalizeVideos(rawItems: unknown): DevFeedVideo[] {
  if (!Array.isArray(rawItems)) return []
  const seenIds = new Set<string>()
  const seenTitles = new Set<string>()
  const videos: DevFeedVideo[] = []
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue
    const row = raw as Record<string, unknown>
    const idRow = row.id && typeof row.id === 'object' ? row.id as Record<string, unknown> : {}
    const videoId = typeof idRow.videoId === 'string' ? idRow.videoId.trim() : ''
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId) || seenIds.has(videoId)) continue
    const snippet = row.snippet && typeof row.snippet === 'object' ? row.snippet as Record<string, unknown> : null
    if (!snippet) continue
    const title = cleanText(snippet.title, 180)
    if (!title || /^(private video|deleted video|\[private video\]|\[deleted video\])/i.test(title)) continue
    const channelTitle = cleanText(snippet.channelTitle, 80) || 'YouTube'
    const titleKey = `${title.toLowerCase().replace(/\s+/g, ' ')}|${channelTitle.toLowerCase()}`
    if (seenTitles.has(titleKey)) continue
    seenIds.add(videoId)
    seenTitles.add(titleKey)
    const thumbs = snippet.thumbnails && typeof snippet.thumbnails === 'object' ? snippet.thumbnails as Record<string, unknown> : {}
    const pickThumb = (name: string) => {
      const t = thumbs[name]
      if (!t || typeof t !== 'object') return ''
      const url = (t as Record<string, unknown>).url
      return isHttpUrl(url) ? url : ''
    }
    const thumbnail = pickThumb('high') || pickThumb('medium') || pickThumb('default') || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    videos.push({
      id: videoId,
      title,
      description: cleanText(snippet.description, 260),
      channelTitle,
      publishedAt: parseDate(snippet.publishedAt),
      thumbnail,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
    })
    if (videos.length >= MAX_ITEMS) break
  }
  return videos
}

type FeedCacheEntry = { fetchedAt: number; items: DevFeedVideo[] }
type FeedCache = { entries: Record<string, FeedCacheEntry> }

function validEntry(value: unknown): FeedCacheEntry | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const fetchedAt = Number(row.fetchedAt)
  if (!Number.isFinite(fetchedAt) || !Array.isArray(row.items)) return null
  const items: DevFeedVideo[] = []
  for (const raw of row.items) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    if (typeof item.id !== 'string' || typeof item.title !== 'string' || typeof item.channelTitle !== 'string' || !isHttpUrl(item.thumbnail) || !isHttpUrl(item.url)) continue
    items.push({
      id: item.id,
      title: item.title,
      description: typeof item.description === 'string' ? item.description : '',
      channelTitle: item.channelTitle,
      publishedAt: parseDate(item.publishedAt),
      thumbnail: item.thumbnail,
      url: item.url,
    })
  }
  return { fetchedAt, items }
}

function readCache(): FeedCache {
  if (typeof window === 'undefined') return { entries: {} }
  try {
    const raw = JSON.parse(window.localStorage.getItem(CACHE_KEY) || 'null') as { entries?: unknown }
    const entries: Record<string, FeedCacheEntry> = {}
    if (raw && raw.entries && typeof raw.entries === 'object') {
      for (const category of DEV_FEED_CATEGORIES) {
        const entry = validEntry((raw.entries as Record<string, unknown>)[category.id])
        if (entry) entries[category.id] = entry
      }
    }
    return { entries }
  } catch {
    return { entries: {} }
  }
}

function writeCache(category: DevFeedCategoryId, entry: FeedCacheEntry) {
  try {
    const cache = readCache()
    cache.entries[category] = entry
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {}
}

function errorMessage(err: unknown, status?: number): string {
  if (typeof err === 'string' && err) return err
  if (status === 403) return 'YouTube API отклонил запрос — проверьте ограничения ключа и квоту.'
  if (status === 400) return 'YouTube API не принял запрос — проверьте ключ в viewer/feed-config.js.'
  if (status === 429) return 'Слишком много запросов к YouTube API — попробуйте позже.'
  return err instanceof Error ? err.message : 'Не удалось загрузить DEV FEED.'
}

async function fetchCategory(category: DevFeedCategory, force: boolean): Promise<DevFeedVideo[]> {
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoDuration: 'short',
    q: category.query,
    maxResults: String(CONFIG.maxResults),
    order: 'relevance',
    videoEmbeddable: 'true',
    safeSearch: 'moderate',
    regionCode: CONFIG.regionCode,
    relevanceLanguage: CONFIG.relevanceLanguage,
    key: CONFIG.apiKey,
  })
  if (force) params.set('_', String(Date.now()))
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, { cache: 'no-store' })
  let json: Record<string, unknown> | null = null
  try { json = (await res.json()) as Record<string, unknown> } catch {}
  if (!res.ok) {
    const errObj = json && json.error && typeof json.error === 'object' ? json.error as Record<string, unknown> : {}
    const list = Array.isArray(errObj.errors) ? errObj.errors : []
    const first = list[0] && typeof list[0] === 'object' ? list[0] as Record<string, unknown> : {}
    const reason = typeof first.reason === 'string' ? first.reason : ''
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') throw new Error('Квота YouTube API исчерпана — попробуйте позже или проверьте дневной лимит.')
    if (reason === 'keyInvalid' || reason === 'badRequest') throw new Error('Ключ YouTube API недействителен — проверьте viewer/feed-config.js.')
    if (reason === 'forbidden' || res.status === 403) throw new Error('Доступ к YouTube API запрещён — проверьте ограничения ключа (referrers, YouTube Data API v3).')
    const msg = typeof errObj.message === 'string' ? errObj.message.slice(0, 160) : ''
    throw new Error(msg || errorMessage(null, res.status))
  }
  const raw = normalizeVideos(json && json.items)
  if (!raw.length) throw new Error('По этому запросу не нашлось доступных роликов.')
  // Descriptions are often stuffed with hashtags — judge relevance by title + channel.
  const relevant = raw.filter((item) => category.relevant.test(`${item.title} ${item.channelTitle}`))
  // Never empty the feed because of a strict topic filter: fall back to the raw Shorts results.
  return relevant.length >= 4 ? relevant : raw
}

const initialCategory = categoryById('ai-trends')
const configured = !!CONFIG.apiKey
let state: DevFeedState = {
  configured,
  selected: 'ai-trends',
  category: initialCategory,
  status: configured ? 'idle' : 'unconfigured',
  items: [],
  error: null,
  fetchedAt: null,
  stale: false,
  fromCache: false,
  refreshing: false,
}
let inflight: Promise<DevFeedState> | null = null
let inflightCategory: DevFeedCategoryId | null = null
let loadToken = 0
let fetches = 0
const listeners = new Set<(next: DevFeedState) => void>()

function emit() {
  for (const listener of listeners) {
    try { listener(state) } catch {}
  }
}

function patch(next: Partial<DevFeedState>) {
  state = { ...state, ...next }
  emit()
}

export function getDevFeedState(): DevFeedState {
  return state
}

export function subscribeDevFeed(listener: (next: DevFeedState) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function loadCategory(id: DevFeedCategoryId, force: boolean): Promise<DevFeedState> {
  const category = categoryById(id)
  if (!configured) {
    state = { ...state, configured: false, selected: id, category, status: 'unconfigured', items: [], error: null, fetchedAt: null, stale: false, fromCache: false, refreshing: false }
    emit()
    return Promise.resolve(state)
  }
  const cache = readCache()
  const entry = cache.entries[id]
  const fresh = !!entry && Date.now() - entry.fetchedAt <= DEV_FEED_CACHE_TTL_MS
  if (inflight && inflightCategory === id) return inflight
  if (!force && entry && fresh) {
    state = {
      ...state,
      configured: true,
      selected: id,
      category,
      status: 'ready',
      items: entry.items,
      error: null,
      fetchedAt: entry.fetchedAt,
      stale: false,
      fromCache: true,
      refreshing: false,
    }
    emit()
    return Promise.resolve(state)
  }
  const token = ++loadToken
  fetches++
  patch({
    configured: true,
    selected: id,
    category,
    status: entry ? 'ready' : 'loading',
    items: entry ? entry.items : [],
    error: null,
    fetchedAt: entry ? entry.fetchedAt : null,
    stale: entry ? Date.now() - entry.fetchedAt > DEV_FEED_CACHE_TTL_MS : false,
    fromCache: !!entry,
    refreshing: true,
  })
  const run = fetchCategory(category, force)
    .then((items) => {
      if (token !== loadToken) return state
      const fetchedAt = Date.now()
      writeCache(id, { fetchedAt, items })
      state = {
        ...state,
        configured: true,
        selected: id,
        category,
        status: 'ready',
        items,
        error: null,
        fetchedAt,
        stale: false,
        fromCache: false,
        refreshing: false,
      }
      emit()
      return state
    })
    .catch((err: unknown) => {
      if (token !== loadToken) return state
      const message = err instanceof Error ? err.message : 'Не удалось загрузить DEV FEED.'
      if (entry && entry.items.length) {
        state = {
          ...state,
          status: 'ready',
          selected: id,
          category,
          items: entry.items,
          error: message,
          fetchedAt: entry.fetchedAt,
          stale: true,
          fromCache: true,
          refreshing: false,
        }
      } else {
        state = {
          ...state,
          status: 'error',
          selected: id,
          category,
          items: [],
          error: message,
          fetchedAt: null,
          stale: false,
          fromCache: false,
          refreshing: false,
        }
      }
      emit()
      return state
    })
    .finally(() => {
      if (inflight === run) {
        inflight = null
        inflightCategory = null
      }
    })
  inflight = run
  inflightCategory = id
  return run
}

export function ensureDevFeedLoaded(): Promise<DevFeedState> {
  return loadCategory(state.selected, false)
}

export function selectDevFeedCategory(id: DevFeedCategoryId): Promise<DevFeedState> {
  if (!configured) {
    state = { ...state, selected: id, category: categoryById(id), status: 'unconfigured', refreshing: false }
    emit()
    return Promise.resolve(state)
  }
  const tokenBefore = loadToken
  state = { ...state, selected: id, category: categoryById(id) }
  // Abort/invalidate a fetch for a different category still in flight.
  if (inflight && inflightCategory !== id) {
    loadToken = Math.max(loadToken, tokenBefore + 1)
    inflight = null
    inflightCategory = null
  }
  return loadCategory(id, false)
}

export function refreshDevFeed(): Promise<DevFeedState> {
  return loadCategory(state.selected, true)
}

export function devFeedDebug() {
  return {
    configured,
    selected: state.selected,
    status: state.status,
    items: state.items.length,
    error: state.error,
    fetchedAt: state.fetchedAt,
    stale: state.stale,
    fromCache: state.fromCache,
    refreshing: state.refreshing,
    fetches,
    cache: Object.keys(readCache().entries),
    keyPresent: !!CONFIG.apiKey,
  }
}

if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__vitaliDevFeed = {
    getState: getDevFeedState,
    debug: devFeedDebug,
    refresh: refreshDevFeed,
    selectCategory: selectDevFeedCategory,
  }
}
