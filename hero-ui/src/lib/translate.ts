/*
 * Blog translation helper: turns English article titles/excerpts into Russian
 * through the keyless MyMemory public API (CORS-enabled) with a localStorage
 * cache so repeat views and reader opens never hit the network twice.
 */
const CACHE_KEY = 'vitaly-blog-translations-v1'
const MAX_CACHE = 120
const CHUNK_LIMIT = 450
const API_URL = 'https://api.mymemory.translated.net/get'

let cache: Record<string, string> | null = null
let persistQueued = false

function loadCache(): Record<string, string> {
  if (cache) return cache
  cache = {}
  if (typeof window === 'undefined') return cache
  try {
    const raw = JSON.parse(window.localStorage.getItem(CACHE_KEY) || '{}') as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return cache
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim()) cache[key] = value
    }
  } catch {}
  return cache
}

function persistCache() {
  if (persistQueued || !cache) return
  persistQueued = true
  queueMicrotask(() => {
    persistQueued = false
    if (!cache || typeof window === 'undefined') return
    try {
      // Trim in place: concurrent translateText calls keep a reference to the
      // same cache object, so reassigning here would drop their fresh entries.
      const keys = Object.keys(cache)
      for (const key of keys.slice(0, Math.max(0, keys.length - MAX_CACHE))) delete cache[key]
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
    } catch {}
  })
}

export function isEnglishText(text: string): boolean {
  if (!text) return false
  const cyr = (text.match(/[А-Яа-яЁё]/g) || []).length
  const lat = (text.match(/[A-Za-z]/g) || []).length
  return lat >= 12 && cyr * 3 < lat
}

function decodeEntities(text: string): string {
  if (typeof document === 'undefined') return text
  const el = document.createElement('textarea')
  el.innerHTML = text
  return el.value
}

function chunkText(text: string, limit = CHUNK_LIMIT): string[] {
  if (text.length <= limit) return [text]
  const sentences = text.split(/(?<=[.!?…])\s+/).filter(Boolean)
  const chunks: string[] = []
  let current = ''
  const pushWords = (part: string) => {
    let line = ''
    for (const word of part.split(/\s+/)) {
      if (!line) line = word
      else if (line.length + 1 + word.length <= limit) line += ` ${word}`
      else {
        if (line) chunks.push(line)
        line = word.slice(0, limit)
      }
    }
    if (line) chunks.push(line)
  }
  for (const sentence of sentences) {
    if (sentence.length > limit) {
      if (current) { chunks.push(current); current = '' }
      pushWords(sentence)
    } else if (!current) current = sentence
    else if (current.length + 1 + sentence.length <= limit) current += ` ${sentence}`
    else { chunks.push(current); current = sentence }
  }
  if (current) chunks.push(current)
  return chunks.filter(Boolean)
}

export function getCachedTranslation(text: string): string | null {
  const key = text.trim()
  if (!key) return ''
  return loadCache()[key] || null
}

export async function translateText(raw: string, signal?: AbortSignal): Promise<string> {
  const text = raw.trim()
  if (!text) return ''
  const store = loadCache()
  if (store[text]) return store[text]
  const parts = chunkText(text)
  const translated: string[] = []
  for (const part of parts) {
    const url = `${API_URL}?q=${encodeURIComponent(part)}&langpair=${encodeURIComponent('en|ru')}`
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error(`Перевод недоступен (${res.status})`)
    const json = await res.json() as {
      responseData?: { translatedText?: unknown }
      responseStatus?: unknown
    }
    const out = json?.responseData?.translatedText
    const status = Number(json?.responseStatus)
    if (typeof out !== 'string' || !out.trim() || (Number.isFinite(status) && status !== 200) || /MYMEMORY WARNING/i.test(out)) {
      throw new Error('Перевод временно недоступен')
    }
    translated.push(decodeEntities(out).trim())
  }
  const joined = translated.join(' ').replace(/\s+/g, ' ').trim()
  if (joined) {
    store[text] = joined
    persistCache()
  }
  return joined
}
