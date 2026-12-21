#!/usr/bin/env node
// Fetch the public Habr RSS feed and write a small same-origin JSON cache
// (viewer/radar-habr.json) for the RADAR app. Habr RSS has no CORS headers,
// so the browser reads this static file; run via cron / GitHub Actions.
// Usage: node scripts/update_radar.mjs [feedUrl] [outFile]
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FEED = process.argv[2] || 'https://habr.com/ru/rss/best/daily/?fl=ru'
const OUT = resolve(ROOT, process.argv[3] || 'viewer/radar-habr.json')

const decode = (text) =>
  String(text || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")

const stripHtml = (html) =>
  decode(String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()

const pick = (block, tag) => {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  return m ? decode(m[1]).trim() : ''
}

const res = await fetch(FEED, { headers: { 'User-Agent': 'VITALI.LAB radar cache/1.0' }, signal: AbortSignal.timeout(20000) })
if (!res.ok) throw new Error(`Habr RSS HTTP ${res.status}`)
const xml = await res.text()
const items = []
for (const block of xml.match(/<item>[\s\S]*?<\/item>/gi) || []) {
  const title = stripHtml(pick(block, 'title'))
  const url = pick(block, 'link').replace(/&amp;/g, '&').replace(/[?&]utm_[^&]+/g, '').replace(/\?$/, '')
  if (!title || !/^https?:\/\/habr\.com\//.test(url)) continue
  const pubDate = pick(block, 'pubDate')
  const publishedAt = Number.isFinite(Date.parse(pubDate)) ? new Date(pubDate).toISOString() : new Date().toISOString()
  const summaryRaw = pick(block, 'description')
  const summary = stripHtml(summaryRaw.replace(/<a[^>]*>Читать далее<\/a>/gi, '')).slice(0, 260)
  const tags = [...block.matchAll(/<category>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/category>/gi)]
    .map((m) => decode(m[1]).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 8)
  const idMatch = url.match(/articles\/(\d+)/)
  items.push({
    id: `habr:${idMatch ? idMatch[1] : Buffer.from(url).toString('base64url').slice(0, 16)}`,
    title,
    summary,
    author: stripHtml(pick(block, 'dc:creator')) || 'Хабр',
    publishedAt,
    url,
    tags,
  })
  if (items.length >= 24) break
}
const payload = {
  generatedAt: new Date().toISOString(),
  source: FEED,
  items,
}
writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`)
console.log(`wrote ${items.length} Habr items to ${OUT}`)
