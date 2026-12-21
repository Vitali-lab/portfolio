#!/usr/bin/env node
// Browser QA for the Виталий portfolio hero (desktop + mobile, WebGL + UI).
// Usage: node scripts/qa_hero.mjs [--suite=load,intro,menu,pages,tv,sofa,prank,responsive,reduced,perf] [--base=http://localhost:8765/hero.html]
// Requires Playwright + installed Google Chrome. The static server starts automatically.

import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}
const BASE = argOf('base', process.env.HERO_URL || 'http://localhost:8765/hero.html')
const ALL_SUITES = ['load', 'intro', 'menu', 'dock', 'pages', 'tv', 'sofa', 'prank', 'responsive', 'reduced', 'perf']
const requested = argOf('suite', process.env.QA_SUITES || 'all')
const SUITES = requested === 'all' ? ALL_SUITES : requested.split(',').map((s) => s.trim()).filter(Boolean)
const SHOTS = args.includes('--shots')
const REPORT_PATH = argOf('report', join(ROOT, 'docs/qa/last-run.json'))
const SHOT_DIR = join(ROOT, 'docs/qa/shots')
const URL_ORIGIN = new URL(BASE).origin
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function loadPlaywright() {
  const require = createRequire(import.meta.url)
  try {
    return require('playwright')
  } catch {}
  const candidates = [
    process.env.PLAYWRIGHT_PKG,
    '/Users/user/.dsh/mcp/playwright/node_modules/playwright',
    join(ROOT, 'node_modules/playwright'),
  ].filter(Boolean)
  for (const dir of candidates) {
    if (!existsSync(dir)) continue
    try {
      return require(dir)
    } catch {}
  }
  throw new Error('Playwright not found. Install it (`npm i -D playwright`) or set PLAYWRIGHT_PKG to its package directory.')
}
const { chromium } = loadPlaywright()

let serverProc = null
async function ensureServer() {
  for (let i = 0; i < 5; i++) {
    try {
      const res = await fetch(BASE, { method: 'HEAD' })
      if (res.ok) return
    } catch {}
    await sleep(150)
  }
  serverProc = spawn('python3', [join(ROOT, 'scripts/hero_server.py')], { cwd: ROOT, stdio: 'ignore' })
  for (let i = 0; i < 60; i++) {
    await sleep(150)
    try {
      const res = await fetch(BASE, { method: 'HEAD' })
      if (res.ok) return
    } catch {}
  }
  throw new Error(`Local server did not start at ${BASE}`)
}

const results = []
const metrics = {}
let currentSuite = 'setup'

function record(name, ok, details = '') {
  results.push({ suite: currentSuite, name, ok: !!ok, details: typeof details === 'string' ? details : JSON.stringify(details) })
  const mark = ok ? '✓' : '✗'
  console.log(`${mark} [${currentSuite}] ${name}${details && !ok ? ` — ${typeof details === 'string' ? details : JSON.stringify(details)}` : ''}`)
}
/** Phone clock is minute-granular; tolerate the minute rolling over mid-check. */
function clockNear(shown, expected) {
  if (shown === expected) return true
  const toM = (v) => { const [h, m] = String(v || '').split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN }
  const a = toM(shown), b = toM(expected)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false
  const diff = Math.abs(a - b)
  return diff === 1 || diff === 1439
}

const expect = (name, cond, details = '') => {
  record(name, !!cond, cond ? '' : details || 'condition failed')
}
const expectEq = (name, actual, expected) => expect(name, actual === expected, `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)

const WEATHER_FIXTURES = {
  clear: {
    current: {
      temperature_2m: 21.4, apparent_temperature: 21.0, relative_humidity_2m: 54,
      precipitation: 0, rain: 0, snowfall: 0, weather_code: 0, cloud_cover: 5,
      wind_speed_10m: 3.2, is_day: 1,
    },
    daily: { temperature_2m_max: [24.2], temperature_2m_min: [14.1] },
  },
  snow: {
    current: {
      temperature_2m: -4.2, apparent_temperature: -8.1, relative_humidity_2m: 91,
      precipitation: 1.4, rain: 0, snowfall: 1.4, weather_code: 73, cloud_cover: 100,
      wind_speed_10m: 14.8, is_day: 1,
    },
    daily: { temperature_2m_max: [-2.4], temperature_2m_min: [-7.3] },
  },
  rain: {
    current: {
      temperature_2m: 9.6, apparent_temperature: 7.2, relative_humidity_2m: 86,
      precipitation: 2.1, rain: 2.1, snowfall: 0, weather_code: 63, cloud_cover: 95,
      wind_speed_10m: 16.4, is_day: 0,
    },
    daily: { temperature_2m_max: [11.0], temperature_2m_min: [6.1] },
  },
}
const WEATHER_GEOCODE = {
  'Гомель': [{
    id: 1, name: 'Гомель', admin1: 'Гомельская область', country: 'Беларусь',
    country_code: 'BY', latitude: 52.4345, longitude: 30.9754, timezone: 'Europe/Minsk',
  }],
}

async function withPage(options, fn) {
  const {
    mobile = false, width = 1280, height = 800, dpr, reducedMotion = 'no-preference',
    cpuThrottle = 1, userAgent, weatherFixture = 'clear', geolocation,
  } = options
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr ?? (mobile ? 3 : 1),
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion,
    ...(geolocation ? { geolocation, permissions: ['geolocation'] } : {}),
    userAgent: userAgent ?? (mobile
      ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      : undefined),
  })
  const page = await context.newPage()
  // Runtime configs are stubbed by default so QA is deterministic and never
  // depends on the owner's live SoundCloud playlist / YouTube key. Individual
  // tests register their own route afterwards to override (Playwright LIFO).
  await page.route('**/music-config.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.MUSIC_CONFIG = { provider: 'soundcloud', soundcloudPlaylistUrl: '', soundcloudPlaylistTitle: '', soundcloudPlaylistAuthor: '' };`,
  }))
  await page.route('**/feed-config.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.FEED_CONFIG = { apiKey: '', regionCode: 'BY', relevanceLanguage: 'ru', maxResults: 12 };`,
  }))
  // Weather requests are stubbed by default so QA never depends on Open-Meteo
  // availability and every page gets deterministic clear weather unless a test
  // asks for snow/rain/error. Real network weather is checked separately live.
  const weatherApi = { forecast: [], geocode: [] }
  if (weatherFixture !== 'off') {
    const fixture = WEATHER_FIXTURES[weatherFixture] || WEATHER_FIXTURES.clear
    await page.route(/^https:\/\/api\.open-meteo\.com\/v1\/forecast/, (route) => {
      const url = new URL(route.request().url())
      weatherApi.forecast.push({
        latitude: Number(url.searchParams.get('latitude')),
        longitude: Number(url.searchParams.get('longitude')),
        timezone: url.searchParams.get('timezone'),
        current: url.searchParams.get('current'),
      })
      if (weatherFixture === 'error') {
        return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":true}' })
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          latitude: Number(url.searchParams.get('latitude')),
          longitude: Number(url.searchParams.get('longitude')),
          timezone: 'Europe/Minsk',
          current_units: { temperature_2m: '°C' },
          ...fixture,
        }),
      })
    })
    await page.route(/^https:\/\/geocoding-api\.open-meteo\.com\/v1\/search/, (route) => {
      const url = new URL(route.request().url())
      const name = url.searchParams.get('name') || ''
      weatherApi.geocode.push(name)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ results: WEATHER_GEOCODE[name] || [] }),
      })
    })
  }
  const errors = []
  const failedRequests = []
  const requests = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`))
  page.on('response', (r) => {
    requests.push({ url: r.url(), status: r.status(), type: r.request().resourceType() })
    if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`)
  })
  page.on('requestfailed', (r) => failedRequests.push(`FAILED ${r.url()} ${r.failure()?.errorText || ''}`))
  let cdp = null
  if (cpuThrottle > 1) {
    cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle })
  }
  const meta = { page, context, requests, errors, failedRequests, weatherApi }
  try {
    return await fn(meta)
  } finally {
    await context.close().catch(() => {})
  }
}

const stageData = (page) => page.evaluate(() => {
  const s = document.getElementById('stage')
  if (!s) return {}
  const quote = document.getElementById('quote')
  const quoteText = document.getElementById('quoteText')
  return {
    ...s.dataset,
    innerWidth: window.innerWidth,
    visualWidth: Math.round(window.visualViewport?.width || 0),
    quoteDone: !!quote?.classList.contains('show') && quote.classList.contains('done'),
    quoteText: quote?.classList.contains('show') && quote.classList.contains('done') ? (quoteText?.textContent || '').replace(/▍$/g, '') : '',
  }
})
const waitStage = (page, states, timeout = 30000) => {
  const list = Array.isArray(states) ? states : [states]
  return page.waitForFunction((list) => list.includes(document.getElementById('stage')?.dataset.state), list, { timeout })
}
const waitLoaderDone = (page, timeout = 60000) => page.waitForFunction(
  () => document.getElementById('loader')?.classList.contains('is-done'), null, { timeout },
)
const waitMenuReady = (page, timeout = 30000) => page.waitForFunction(
  () => document.getElementById('portfolio-ui')?.classList.contains('is-open') && document.querySelectorAll('.portfolio-dot').length === 5,
  null, { timeout },
)
const currentTitle = (page) => page.locator('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title').innerText()
const overflowInfo = (page) => page.evaluate(() => {
  const de = document.documentElement
  const vw = window.innerWidth
  const bad = []
  for (const el of document.querySelectorAll('.portfolio-panel, .portfolio-socials:not(.is-away), .portfolio-dots-nav, .menu-arrows, .portfolio-page-layer.is-open, .portfolio-page, .portfolio-page__title, .portfolio-page__body, .glass-card, .lg-button, .mascot-dock, .mascot-dock__actions, .mascot-bubble, .mascot-dock__toast, .project-item__head')) {
    const r = el.getBoundingClientRect()
    if (r.width > 1 && (r.left < -2 || r.right > vw + 2)) bad.push({ el: el.className.toString().slice(0, 40), left: Math.round(r.left), right: Math.round(r.right) })
  }
  const q = document.querySelector('#quote.show')?.getBoundingClientRect()
  if (q && (q.left < -1 || q.right > vw + 1)) bad.push({ el: '#quote.show', left: Math.round(q.left), right: Math.round(q.right) })
  return { innerWidth: vw, visualWidth: Math.round(window.visualViewport?.width || 0), scrollWidth: de.scrollWidth, bodyScrollWidth: document.body.scrollWidth, bad }
})
const expectNoOverflow = async (page, name, expectedWidth) => {
  const o = await overflowInfo(page)
  expect(`${name}: layout width stays ${expectedWidth}px`, o.innerWidth === expectedWidth && o.visualWidth === expectedWidth, o)
  expect(`${name}: no horizontal overflow`, o.scrollWidth <= o.innerWidth + 1 && o.bad.length === 0, o)
}
const screenshot = async (page, name) => {
  if (!SHOTS) return
  mkdirSync(SHOT_DIR, { recursive: true })
  await page.screenshot({ path: join(SHOT_DIR, `${name}.png`) })
}
async function sampleStates(page, maxMs, stopFn, interval = 30) {
  const seq = []
  const rootYs = []
  const quotes = []
  const gaze = {}
  const t0 = Date.now()
  let last
  while (Date.now() - t0 < maxMs) {
    last = await stageData(page).catch(() => null)
    if (last) {
      if (seq[seq.length - 1] !== last.state) seq.push(last.state)
      if (last.rootY !== undefined) rootYs.push(parseFloat(last.rootY))
      if (last.quoteDone && last.quoteText && quotes[quotes.length - 1] !== last.quoteText) quotes.push(last.quoteText)
      if (last.look && parseFloat(last.aim) > 0.5) {
        const yaw = parseFloat(last.yaw)
        const pitch = parseFloat(last.pitch)
        if (Number.isFinite(yaw) && Number.isFinite(pitch)) gaze[last.look] = { yaw, pitch }
      }
    }
    if (await stopFn(last)) break
    await sleep(interval)
  }
  return { seq, rootYs, quotes, gaze, last, elapsed: Date.now() - t0 }
}
async function openHero(page, query) {
  await page.goto(`${BASE}${query}`, { waitUntil: 'domcontentloaded' })
}

const suites = {}

// ------------------------------------------------------------------ load & loader
suites.load = async () => {
  for (const profile of [
    { label: 'desktop', mobile: false, width: 1440, height: 900, dpr: 1 },
    { label: 'mobile', mobile: true, width: 390, height: 844, dpr: 3 },
  ]) {
    currentSuite = 'load'
    await withPage(profile, async ({ page, requests, errors, failedRequests }) => {
      await page.addInitScript(() => {
        window.__qa = { fcp: 0, lt: [] }
        new PerformanceObserver((l) => { const e = l.getEntries(); window.__qa.fcp = e[e.length - 1].startTime }).observe({ entryTypes: ['paint'] })
        new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__qa.lt.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }) }).observe({ entryTypes: ['longtask'] })
      })
      const t0 = Date.now()
      await openHero(page, '?nodevtools=1&intro=1')
      const atDcl = await page.evaluate(() => {
        const l = document.getElementById('loader')
        const cs = l ? getComputedStyle(l) : null
        return {
          exists: !!l,
          display: cs?.display,
          done: l?.classList.contains('is-done'),
          brand: l?.querySelector('.loader__brand')?.textContent || null,
          text: l?.querySelector('#loaderText')?.textContent,
          pct: l?.querySelector('#loaderPct')?.textContent,
          font: cs?.fontFamily || '',
          pacImgs: l?.querySelectorAll('.loader__pac img').length || 0,
          foodImgs: l?.querySelectorAll('.loader__food').length || 0,
          chompAnim: l?.querySelector('.loader__pac-open') ? getComputedStyle(l.querySelector('.loader__pac-open')).animationName : '',
          feedAnim: l?.querySelector('.loader__food') ? getComputedStyle(l.querySelector('.loader__food')).animationName : '',
          pacZ: l?.querySelector('.loader__pac') ? parseInt(getComputedStyle(l.querySelector('.loader__pac')).zIndex, 10) || 0 : 0,
          laneZ: l?.querySelector('.loader__lane') ? parseInt(getComputedStyle(l.querySelector('.loader__lane')).zIndex, 10) || 0 : 0,
          rect: l?.querySelector('.loader__slab')?.getBoundingClientRect().toJSON(),
          gameRect: l?.querySelector('.loader__game')?.getBoundingClientRect().toJSON(),
        }
      })
      expect(`${profile.label}: loader is visible on first paint`, atDcl.exists && atDcl.display !== 'none' && !atDcl.done, atDcl)
      expect(`${profile.label}: loader no longer shows the owner name`, atDcl.brand === null && !/Виталий/i.test(await page.evaluate(() => document.getElementById('loader')?.innerText || '')), atDcl)
      expect(`${profile.label}: loader shows Pac-Man eating tech logos (icons pass behind the mascot)`, atDcl.pacImgs === 3 && atDcl.foodImgs >= 6 && atDcl.chompAnim.includes('loader-chomp') && atDcl.feedAnim.includes('loader-feed') && atDcl.pacZ > atDcl.laneZ && (atDcl.gameRect?.width || 0) > 180 && (atDcl.gameRect?.height || 0) > 40, atDcl)
      expect(`${profile.label}: loader status text says загрузка with percent`, /загрузка/i.test(atDcl.text || '') && /^\d+%$/.test(atDcl.pct || ''), { text: atDcl.text, pct: atDcl.pct })
      expect(`${profile.label}: loader uses the local Onest font`, (atDcl.font || '').includes('Onest'), atDcl.font)
      expect(`${profile.label}: loader slab is painted on screen`, (atDcl.rect?.width || 0) > 200 && (atDcl.rect?.height || 0) > 100, atDcl.rect)
      expectEq(`${profile.label}: page title names Виталий`, await page.title(), 'Виталий — портфолио')
      expect(`${profile.label}: no Чиби/Chibi branding on load`, !/чиби|chibi/i.test(await page.evaluate(() => document.title + ' ' + (document.getElementById('loader')?.innerText || ''))))
      await screenshot(page, `loader-${profile.label}`)
      await waitLoaderDone(page)
      const loaderMs = Date.now() - t0
      await page.waitForFunction(() => getComputedStyle(document.getElementById('loader')).display === 'none', null, { timeout: 5000 })
      const timing = await page.evaluate(() => ({
        fcp: Math.round(window.__qa.fcp),
        lt: window.__qa.lt,
        nav: (() => { const n = performance.getEntriesByType('navigation')[0]; return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) } })(),
        resources: performance.getEntriesByType('resource').map((r) => ({ name: r.name.split('/').pop().split('?')[0], size: r.transferSize, duration: Math.round(r.duration) })),
        canvas: (() => { const c = document.querySelector('#stage canvas'); return c ? [c.width, c.height] : null })(),
        dpr: window.devicePixelRatio,
      }))
      metrics[`load-${profile.label}`] = { ...timing, loaderMs }
      expect(`${profile.label}: first contentful paint under 2.5s (local)`, timing.fcp > 0 && timing.fcp < 2500, timing.fcp)
      expect(`${profile.label}: loader finished within 15s (local)`, loaderMs < 15000, loaderMs)
      const names = timing.resources.map((r) => r.name)
      const beforeLaunch = names.slice()
      const expectedMascot = profile.mobile ? 'mascot-mobile.glb' : 'mascot.glb'
      expect(`${profile.label}: loads ${expectedMascot}`, beforeLaunch.includes(expectedMascot), beforeLaunch)
      expect(`${profile.label}: does not load the explosion sheet before the prank`, !beforeLaunch.includes('explosion-sheet.webp'), beforeLaunch)
      expect(`${profile.label}: does not block first paint with portfolio.js`, !beforeLaunch.includes('portfolio.js'), beforeLaunch)
      expect(`${profile.label}: portal entry preloads portal + gun props`, beforeLaunch.includes('portal.glb') && beforeLaunch.includes('portal_gun.glb'), beforeLaunch)
      expect(`${profile.label}: no third-party origins requested`, timing.resources.every((r) => !/^https?:/.test(r.name)), timing.resources)
      const foreign = requests.filter((r) => r.url.startsWith('http') && !r.url.startsWith(URL_ORIGIN) && !r.url.startsWith('data:') && !r.url.startsWith('blob:'))
      expect(`${profile.label}: all requests stay same-origin`, foreign.length === 0, foreign)
      if (profile.mobile) {
        expect('mobile: canvas renders at 2x DPR (crisp mascot on a 3x screen)', timing.canvas && timing.canvas[0] === profile.width * 2 && timing.canvas[1] === profile.height * 2, timing.canvas)
      } else {
        expect('desktop: canvas renders at device DPR', timing.canvas && timing.canvas[0] === profile.width && timing.canvas[1] === profile.height, timing.canvas)
      }
      await expectNoOverflow(page, `${profile.label} loader`, profile.width)
      expect(`${profile.label}: zero console/page errors during load`, errors.length === 0, errors)
      expect(`${profile.label}: zero failed requests`, failedRequests.length === 0, failedRequests)
    })
  }
}

// ------------------------------------------------------------------ intro sequence + replay
suites.intro = async () => {
  currentSuite = 'intro'
  await withPage({ width: 1100, height: 760 }, async ({ page, errors, failedRequests }) => {
    await openHero(page, '?nodevtools=1&intro=1&speed=4')
    await waitLoaderDone(page)
    const t0 = Date.now()
    const run = await sampleStates(page, 45000, async (d) => {
      const menuOpen = await page.evaluate(() => document.getElementById('portfolio-ui')?.classList.contains('is-open') && document.querySelectorAll('.portfolio-dot').length === 5)
      return menuOpen && d?.state === 'idle'
    }, 25)
    metrics['intro-portal'] = { elapsedMs: run.elapsed, states: run.seq, quotes: run.quotes }
    const seq = run.seq
    for (const st of ['portal_opening', 'portal_emerge', 'portal_closing', 'portal_stow', 'talking', 'intro_phone', 'intro_hold', 'intro_tap', 'intro_put', 'idle']) {
      expect(`portal intro reaches state "${st}"`, seq.includes(st), seq)
    }
    const order = ['portal_opening', 'portal_emerge', 'portal_closing', 'portal_stow', 'talking', 'intro_phone', 'intro_hold', 'intro_tap', 'intro_put', 'idle']
    const positions = order.map((s) => seq.indexOf(s))
    expect('portal intro states arrive in order', positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1])), { seq, positions })
    expect('portal-only intro never uses the removed fall entrance', !['falling', 'recovering', 'dusting', 'waving'].some((s) => seq.includes(s)), seq)
    for (const line of [
      'Привет, я Виталий.',
      'Внедряю интерфейсы и делаю 3D-модели — от идеи до готового сайта.',
      'Люблю живое движение, чистый код и скорость.',
      'Давай покажу подробнее.',
      'Сверху — меню: листай стрелками или свайпом.',
      'А слева — способы связи, выбирай удобный.',
      'А внизу справа — телефон: там игры и чат.',
    ]) {
      expect(`intro line "${line.slice(0, 28)}…" is shown`, run.quotes.includes(line), run.quotes)
    }
    const g = run.gaze
    expect('desktop explanation: head looks up at menu, left at contacts, down-right at phone', !!(g.menu && g.menu.pitch < -0.2 && g.contacts && g.contacts.yaw < -0.18 && Math.abs(g.contacts.pitch) < 0.15 && g.phone && g.phone.yaw > 0.2 && g.phone.pitch > 0.15), g)
    const afterMenu = await page.evaluate(() => ({
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
      dots: document.querySelectorAll('.portfolio-dot').length,
      socials: document.querySelectorAll('.portfolio-social').length,
      socialHrefs: [...document.querySelectorAll('.portfolio-social')].map((a) => a.getAttribute('href')),
      title: document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')?.textContent,
      quoteShown: document.getElementById('quote')?.classList.contains('show'),
      loaderDisplay: getComputedStyle(document.getElementById('loader')).display,
      state: document.getElementById('stage')?.dataset.state,
      outfit: document.getElementById('stage')?.dataset.outfit,
      entry: document.getElementById('stage')?.dataset.entry,
      branding: /чиби|chibi/i.test(document.body.innerText),
    }))
    expect('intro opens the menu with 5 slides', afterMenu.menuOpen && afterMenu.dots === 5, afterMenu)
    expect('intro reveals the 3 contact cards', afterMenu.socials === 3 && afterMenu.socialHrefs.some((h) => h?.startsWith('https://t.me/')) && afterMenu.socialHrefs.some((h) => h?.startsWith('mailto:')), afterMenu)
    expect('intro ends in idle jersey state with portal entry', afterMenu.state === 'idle' && afterMenu.outfit === 'jersey' && afterMenu.entry === 'portal', afterMenu)
    expect('no Чиби/Chibi branding is visible after intro', !afterMenu.branding, afterMenu)
    expectEq('loader is removed after launch', afterMenu.loaderDisplay, 'none')
    await screenshot(page, 'intro-idle-menu')
    await expectNoOverflow(page, 'intro menu', 1100)

    // Head look-at: only in calm idle. The aim uses a bounded time step so a
    // busy host needs more wall-clock frames to settle; wait for it, then assert.
    await page.mouse.move(1000, 380)
    await page.waitForFunction(() => {
      const d = document.getElementById('stage')?.dataset || {}
      return parseFloat(d.aim) > 0.8 && parseFloat(d.yaw) > 0.05
    }, null, { timeout: 5000 }).catch(() => {})
    const aimR = await stageData(page)
    await page.mouse.move(100, 380)
    await page.waitForFunction(() => {
      const d = document.getElementById('stage')?.dataset || {}
      return parseFloat(d.aim) > 0.8 && parseFloat(d.yaw) < -0.05
    }, null, { timeout: 5000 }).catch(() => {})
    const aimL = await stageData(page)
    expect('idle mascot follows the cursor with his head', parseFloat(aimR.aim) > 0.8 && parseFloat(aimR.yaw) > 0.05 && parseFloat(aimL.yaw) < -0.05, { aimR: { aim: aimR.aim, yaw: aimR.yaw }, aimL: { aim: aimL.aim, yaw: aimL.yaw } })

    // While a breathing clip repeats identical keyframe values, Three's PropertyMixer can
    // skip rewriting a bone for a frame. Track the actual head world rotation to prove
    // the look-at offset no longer doubles for a one-frame twitch.
    await page.mouse.move(1000, 380)
    await page.waitForTimeout(900)
    const headTrace = await page.evaluate(() => new Promise((resolve) => {
      const samples = []
      const t0 = performance.now()
      const loop = () => {
        const q = window.__heroSim?.headQuat?.()
        if (q) samples.push(q)
        const elapsed = performance.now() - t0
        // At least 1.4 s AND 24 frames so a busy host still yields enough samples.
        if (elapsed < 1400 || (samples.length < 24 && elapsed < 5000)) requestAnimationFrame(loop)
        else resolve(samples)
      }
      requestAnimationFrame(loop)
    }))
    const quatAngle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])))
    let maxHeadStep = 0
    for (let i = 1; i < headTrace.length; i++) maxHeadStep = Math.max(maxHeadStep, quatAngle(headTrace[i - 1], headTrace[i]))
    metrics['head-tracking'] = { samples: headTrace.length, maxStepRad: +maxHeadStep.toFixed(4) }
    expect('idle head tracking stays steady (no one-frame twitch when clip keys repeat)', headTrace.length > 20 && maxHeadStep < 0.032, { samples: headTrace.length, maxHeadStep })

    // Replay: still uses the portal entrance (no fall), then returns to the idle menu.
    await page.locator('#replay').click()
    await waitStage(page, 'portal_opening', 30000)
    const runPortal = await sampleStates(page, 30000, async (d) => {
      const open = await page.evaluate(() => document.getElementById('portfolio-ui')?.classList.contains('is-open'))
      return open && d?.state === 'idle'
    }, 30)
    metrics['intro-replay'] = { elapsedMs: runPortal.elapsed, states: runPortal.seq }
    for (const st of ['portal_opening', 'portal_emerge', 'portal_closing', 'portal_stow', 'talking', 'intro_phone', 'intro_tap', 'intro_put', 'idle']) {
      expect(`replay portal intro reaches state "${st}"`, runPortal.seq.includes(st), runPortal.seq)
    }
    expect('replay never uses the removed fall entrance', !['falling', 'recovering', 'dusting', 'waving'].some((s) => runPortal.seq.includes(s)), runPortal.seq)
    const pAfter = await page.evaluate(() => ({
      entry: document.getElementById('stage')?.dataset.entry,
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
      outfit: document.getElementById('stage')?.dataset.outfit,
      canvasCount: document.querySelectorAll('#stage canvas').length,
    }))
    expect('replay keeps the portal entry and returns to idle menu', pAfter.entry === 'portal' && pAfter.menuOpen && pAfter.outfit === 'jersey', pAfter)
    expect('only one WebGL canvas belongs to the stage', pAfter.canvasCount === 1, pAfter.canvasCount)
    await expectNoOverflow(page, 'portal menu', 1100)
    expect('intro flow has zero console errors', errors.length === 0, errors)
    expect('intro flow has zero failed requests', failedRequests.length === 0, failedRequests)
  })

  // Mobile intro: the explanation says contacts are below (not left) and the
  // mascot looks up at the top menu, down at contacts and down-right at the phone.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors, failedRequests }) => {
    await openHero(page, '?nodevtools=1&intro=1&speed=4')
    await waitLoaderDone(page)
    const run = await sampleStates(page, 45000, async (d) => {
      const menuOpen = await page.evaluate(() => document.getElementById('portfolio-ui')?.classList.contains('is-open') && document.querySelectorAll('.portfolio-dot').length === 5)
      return menuOpen && d?.state === 'idle'
    }, 25)
    metrics['intro-portal-mobile'] = { elapsedMs: run.elapsed, quotes: run.quotes, gaze: run.gaze }
    expect('mobile explanation says contacts are below, not left', run.quotes.includes('Сверху — меню: листай стрелками или свайпом.') && run.quotes.includes('А снизу — способы связи, выбирай удобный.') && !run.quotes.includes('А слева — способы связи, выбирай удобный.'), run.quotes)
    expect('mobile explanation mentions the phone', run.quotes.includes('А внизу справа — телефон: там игры и чат.'), run.quotes)
    const g = run.gaze
    expect('mobile explanation: head looks up at menu, down at contacts, down-right at phone', !!(g.menu && g.menu.pitch < -0.15 && g.contacts && g.contacts.pitch > 0.18 && Math.abs(g.contacts.yaw) < 0.12 && g.phone && g.phone.yaw > 0.2 && g.phone.pitch > 0.25), g)
    await expectNoOverflow(page, 'mobile explanation menu', 390)
    expect('mobile intro has zero console errors', errors.length === 0, errors)
    expect('mobile intro has zero failed requests', failedRequests.length === 0, failedRequests)
  })

  // Short phone viewport (≈Safari with toolbars): the mascot's explanation
  // quote must stay readable above the menu panel instead of slipping under it.
  await withPage({ mobile: true, width: 390, height: 664, dpr: 2 }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&intro=1&speed=2')
    await waitLoaderDone(page)
    await page.waitForFunction(() => {
      const q = document.querySelector('#quote.show')
      const t = document.getElementById('quoteText')?.textContent || ''
      return !!q && t.length >= 8 && document.querySelector('#portfolio-ui')?.classList.contains('is-open')
    }, null, { timeout: 45000 })
    const quote = await page.evaluate(() => {
      const q = document.querySelector('#quote')
      const r = q.getBoundingClientRect()
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2
      const hit = document.elementFromPoint(cx, cy)
      const panel = document.querySelector('.portfolio-slab')?.getBoundingClientRect()
      return {
        text: document.getElementById('quoteText')?.textContent || '',
        shown: document.getElementById('quote')?.classList.contains('show') === true,
        top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right),
        withinViewport: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
        hitQuote: !!hit && !!hit.closest('#quote'),
        hitEl: hit ? (hit.id || hit.className || hit.tagName) : null,
        zIndex: getComputedStyle(document.getElementById('quoteAnchor')).zIndex,
        overPanel: !!panel && r.top < panel.bottom && r.bottom > panel.top,
      }
    })
    expect('short mobile intro: explanation quote stays on-screen and painted above the top menu panel (readable)', quote.shown && quote.text.length >= 8 && quote.withinViewport && quote.hitQuote && +quote.zIndex >= 60, quote)
    await screenshot(page, 'intro-mobile-quote')
    expect('short mobile intro has zero console errors', errors.length === 0, errors)
  })
}

// ------------------------------------------------------------------ menu (carousel, links, autoplay, swipe)
suites.menu = async () => {
  currentSuite = 'menu'
  await withPage({ width: 1200, height: 800 }, async ({ page, errors, failedRequests }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(400)
    const glassDesk = await page.evaluate(() => ({
      canvases: document.querySelectorAll('#portfolio-ui canvas').length,
      hosts: document.querySelectorAll('#portfolio-ui [data-glass-host]').length,
      ready: document.querySelectorAll('#portfolio-ui [data-glass-host][data-glass-ready]').length,
      lite: document.querySelector('.portfolio-ui').classList.contains('is-lite-glass'),
      panelReady: document.querySelector('.portfolio-panel').hasAttribute('data-glass-ready'),
    }))
    expect('desktop: liquid-glass layer renders on the slab and every menu control', glassDesk.panelReady && glassDesk.canvases === glassDesk.hosts && glassDesk.ready === glassDesk.hosts && glassDesk.hosts >= 7 && glassDesk.lite === false, glassDesk)
    expectEq('menu starts on the first slide', await currentTitle(page), 'о себе')
    const counter = await page.locator('.portfolio-counter__value').innerText()
    expectEq('menu counter starts at 01', counter, '01')
    const socials = await page.evaluate(() => [...document.querySelectorAll('.portfolio-social')].map((a) => ({ href: a.getAttribute('href'), label: a.getAttribute('aria-label'), svg: !!a.querySelector('svg') })))
    expect('contact cards have links, labels and icons', socials.length === 3 && socials.every((s) => s.href && s.label && s.svg), socials)
    expect('contact cards keep Telegram / Instagram / email targets', socials.some((s) => s.href.startsWith('https://t.me/')) && socials.some((s) => s.href.startsWith('https://instagram.com/')) && socials.some((s) => s.href.startsWith('mailto:')), socials)
    await screenshot(page, 'menu-desktop')

    // Arrows
    await page.locator('.menu-arrow').nth(1).click()
    await page.waitForTimeout(750)
    expectEq('next arrow advances the carousel', await currentTitle(page), 'Проекты')
    expectEq('counter follows the active slide', await page.locator('.portfolio-counter__value').innerText(), '02')
    await page.locator('.menu-arrow').nth(0).click()
    await page.waitForTimeout(750)
    expectEq('previous arrow goes back', await currentTitle(page), 'о себе')

    // Dots
    await page.locator('.portfolio-dot').nth(2).click()
    await page.waitForTimeout(750)
    expectEq('dot selects the third section', await currentTitle(page), 'бэграунд')
    await page.locator('.portfolio-dot').nth(3).click()
    await page.waitForTimeout(750)
    expectEq('dot selects the fourth section', await currentTitle(page), 'Стэк')
    await page.locator('.portfolio-dot').nth(4).click()
    await page.waitForTimeout(750)
    expectEq('dot selects the fifth section (Блог)', await currentTitle(page), 'Блог')

    // Keyboard
    await page.locator('.portfolio-panel').focus()
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(750)
    expectEq('ArrowRight advances the carousel (wrap-around)', await currentTitle(page), 'о себе')
    await page.keyboard.press('ArrowLeft')
    await page.waitForTimeout(750)
    expectEq('ArrowLeft goes to the previous slide (wrap-around)', await currentTitle(page), 'Блог')

    // Swipe / drag
    const box = await page.locator('.portfolio-panel').boundingBox()
    const sx = box.x + box.width * 0.62
    const sy = box.y + box.height * 0.5
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    await page.mouse.move(sx - 170, sy, { steps: 10 })
    const midDrag = await page.evaluate(() => {
      const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
      const vp = getComputedStyle(document.querySelector('.portfolio-viewport'))
      const content = document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__content')
      const slides = [...document.querySelectorAll('.portfolio-slide')].map((slide) => {
        const c = slide.querySelector('.portfolio-slide__content')
        const t = c.querySelector('.portfolio-slide__title').getBoundingClientRect()
        return { opacity: +getComputedStyle(c).opacity, left: Math.round(t.left), right: Math.round(t.right) }
      })
      return {
        mask: vp.maskImage || vp.webkitMaskImage,
        panelLeft: Math.round(panel.left),
        panelRight: Math.round(panel.right),
        activeOpacity: +getComputedStyle(content).opacity,
        visible: slides.filter((s) => s.opacity > 0.04),
      }
    })
    expect('mid-swipe: slide text fades in place and never crosses the panel borders', /linear-gradient/.test(midDrag.mask) && midDrag.activeOpacity < 0.95 && midDrag.visible.length >= 1 && midDrag.visible.every((s) => s.left >= midDrag.panelLeft + 8 && s.right <= midDrag.panelRight - 8), midDrag)
    await page.mouse.up()
    await page.waitForTimeout(850)
    const afterSwipe = await currentTitle(page)
    expect('left swipe advances to the next slide', afterSwipe !== 'Стэк', afterSwipe)
    expect('swipe does not accidentally open a section page', (await page.locator('.portfolio-page-layer').count()) === 0 && !(await page.locator('.portfolio-ui').evaluate((el) => el.classList.contains('is-page-mode'))), afterSwipe)

    // Autoplay
    const beforeAuto = await currentTitle(page)
    await page.waitForTimeout(5900)
    const afterAuto = await currentTitle(page)
    expect('carousel auto-advances after ~5.2s of quiet', afterAuto !== beforeAuto, { beforeAuto, afterAuto })

    await expectNoOverflow(page, 'menu desktop', 1200)
    expect('menu suite has zero console errors', errors.length === 0, errors)
    expect('menu suite has zero failed requests', failedRequests.length === 0, failedRequests)
  })

  // Mobile menu + touch swipe
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(500)
    await screenshot(page, 'menu-mobile')
    const mob = await page.evaluate(() => ({
      dots: document.querySelectorAll('.portfolio-dot').length,
      socials: [...document.querySelectorAll('.portfolio-social')].map((a) => a.getBoundingClientRect().toJSON()),
      arrows: [...document.querySelectorAll('.menu-arrow')].map((a) => a.getBoundingClientRect().toJSON()),
      panel: document.querySelector('.portfolio-panel').getBoundingClientRect().toJSON(),
      title: document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title').getBoundingClientRect().toJSON(),
      socialsAtBottom: getComputedStyle(document.querySelector('.portfolio-socials')).bottom,
    }))
    const glassMob = await page.evaluate(() => ({
      canvases: document.querySelectorAll('#portfolio-ui.canvas, #portfolio-ui canvas').length,
      hosts: document.querySelectorAll('#portfolio-ui [data-glass-host]').length,
      ready: document.querySelectorAll('#portfolio-ui [data-glass-host][data-glass-ready]').length,
      lite: document.querySelector('.portfolio-ui').classList.contains('is-lite-glass'),
      panelReady: document.querySelector('.portfolio-panel').hasAttribute('data-glass-ready'),
      panelBg: getComputedStyle(document.querySelector('.portfolio-panel')).backgroundImage,
    }))
    expect('mobile: one WebGL glass layer on the slab, CSS glass on small controls (lighter boot)', glassMob.panelReady && glassMob.canvases === 1 && glassMob.ready === 1 && glassMob.hosts >= 7 && glassMob.lite === false && glassMob.panelBg === 'none', glassMob)
    expect('mobile: 5 dots, 3 contact icons and 2 arrows are shown', mob.dots === 5 && mob.socials.length === 3 && mob.arrows.length === 2, mob)
    expect('mobile: contacts sit at the bottom inside the viewport', mob.socials.every((r) => r.left >= 0 && r.right <= 390 && r.bottom <= 844 && r.top > 500), mob.socials)
    expect('mobile: arrows stay inside the panel', mob.arrows.every((r) => r.left >= mob.panel.left && r.right <= mob.panel.right && r.top >= mob.panel.top && r.bottom <= mob.panel.bottom), { arrows: mob.arrows, panel: mob.panel })
    expect('mobile: slide title fits inside the panel', mob.title.left >= mob.panel.left && mob.title.right <= mob.panel.right, { title: mob.title, panel: mob.panel })
    const mascotMob = await page.evaluate(() => {
      const unit = window.__heroSim.unitPixels()
      const pt = window.__heroSim.characterPoint()
      const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
      const socials = document.querySelector('.portfolio-socials').getBoundingClientRect()
      const h = unit * 1.045 // model bbox height in world units
      return { unit: +unit.toFixed(1), cx: +pt.x.toFixed(1), cy: +pt.y.toFixed(1), h: +h.toFixed(0), top: +(pt.y - h / 2).toFixed(0), bottom: +(pt.y + h / 2).toFixed(0), panelBottom: Math.round(panel.bottom), socialsTop: Math.round(socials.top) }
    })
    expect('mobile: mascot is ~2x larger and centred between the menu panel and contacts', mascotMob.unit >= 190 && mascotMob.unit <= 230 && mascotMob.cx === 195 && mascotMob.top > mascotMob.panelBottom + 12 && mascotMob.bottom < mascotMob.socialsTop - 12, mascotMob)
    await expectNoOverflow(page, 'menu mobile', 390)

    // Touch/pointer swipe on the panel
    const box = await page.locator('.portfolio-panel').boundingBox()
    const sx = box.x + box.width * 0.75
    const sy = box.y + box.height * 0.45
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    await page.mouse.move(sx - 120, sy, { steps: 8 })
    const midDragMob = await page.evaluate(() => {
      const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
      const vp = getComputedStyle(document.querySelector('.portfolio-viewport'))
      const slides = [...document.querySelectorAll('.portfolio-slide')].map((slide) => {
        const c = slide.querySelector('.portfolio-slide__content')
        const t = c.querySelector('.portfolio-slide__title').getBoundingClientRect()
        return { opacity: +getComputedStyle(c).opacity, left: Math.round(t.left), right: Math.round(t.right) }
      })
      const active = document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__content')
      return {
        mask: vp.maskImage || vp.webkitMaskImage,
        panelLeft: Math.round(panel.left),
        panelRight: Math.round(panel.right),
        activeOpacity: +getComputedStyle(active).opacity,
        visible: slides.filter((s) => s.opacity > 0.04),
      }
    })
    expect('mobile mid-swipe: slide text fades in place and stays inside the panel borders', /linear-gradient/.test(midDragMob.mask) && midDragMob.activeOpacity < 0.8 && midDragMob.visible.every((s) => s.left >= midDragMob.panelLeft + 8 && s.right <= midDragMob.panelRight - 8), midDragMob)
    await page.mouse.up()
    await page.waitForTimeout(850)
    const after = await currentTitle(page)
    expect('mobile: horizontal swipe advances the carousel', after === 'Проекты', after)
    await expectNoOverflow(page, 'menu mobile after swipe', 390)
    expect('mobile menu has zero console errors', errors.length === 0, errors)
  })
}

// ------------------------------------------------------------------ phone launcher → in-phone menu → game
suites.dock = async () => {
  currentSuite = 'dock'
  const expectPhoneFlow = async (page, label, mobile) => {
    const width = mobile ? 390 : 1440
    const height = mobile ? 844 : 900
    const press = async (selector) => {
      if (mobile) await page.locator(selector).tap()
      else await page.locator(selector).click()
    }
    await page.waitForSelector('.mascot-orb', { timeout: 8000 })
    const launcher = await page.evaluate(() => {
      const orb = document.querySelector('.mascot-orb')
      const img = document.querySelector('.mascot-orb__icon')
      const r = orb.getBoundingClientRect()
      const ir = img?.getBoundingClientRect()
      return {
        rect: r.toJSON(), imgOk: !!img && img.complete && img.naturalWidth > 0,
        imgSrc: img?.getAttribute('src') || '', imgRect: ir ? ir.toJSON() : null,
        label: orb.getAttribute('aria-label') || '', title: orb.getAttribute('title') || '',
        legacyFace: !!document.querySelector('.mascot-orb__face'),
        bubbles: document.querySelectorAll('.mascot-bubble').length,
        actions: !!document.querySelector('.mascot-dock__actions'),
        oldToast: !!document.querySelector('.mascot-dock__toast'),
      }
    })
    expect(`${label}: bottom-right launcher is a single phone-icon orb (no face, no floating bubbles)`, launcher.rect.width >= 56 && launcher.rect.height >= 56 && launcher.rect.right <= width - 8 && launcher.rect.bottom <= height - 8 && launcher.rect.left > width * 0.7 && launcher.rect.top > height * 0.7 && launcher.imgOk && /phone-dock/.test(launcher.imgSrc) && launcher.imgRect && launcher.imgRect.width > 20 && !launcher.legacyFace && launcher.bubbles === 0 && !launcher.actions && !launcher.oldToast && /меню телефона/i.test(launcher.label), launcher)

    // Press the phone button: mascot takes the phone out, turns the screen to us, camera dives in.
    await page.evaluate(() => {
      window.__qaHandoff = null
      const obs = new MutationObserver(() => {
        const layer = document.querySelector('.phone-menu-layer.is-open')
        if (!layer || window.__qaHandoff) return
        const veil = document.getElementById('phoneVeil')
        const home = document.querySelector('.phone-home')
        const main = document.querySelector('.phone-home__main')
        window.__qaHandoff = {
          veilAtOpen: veil ? +getComputedStyle(veil).opacity : null,
          homeAnim: home ? getComputedStyle(home).animationName : '',
          homeTransform: home ? getComputedStyle(home).transform : '',
          mainAnim: main ? getComputedStyle(main).animationName : '',
          layerAfterAnim: getComputedStyle(layer, '::after').animationName,
        }
        obs.disconnect()
      })
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    })
    const tPress = Date.now()
    await press('.mascot-orb')
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.phoneDive === 'in', null, { timeout: 4000 }).catch(() => {})
    await page.waitForFunction(() => {
      const st = document.getElementById('stage')
      const sim = window.__heroSim?.phoneDive?.() || {}
      return st?.dataset.phoneDive === 'in' && st?.dataset.phoneFace === 'front' && sim.screenVisible === true && sim.screenOverlay === true
    }, null, { timeout: 4000 }).catch(() => {})
    await page.waitForFunction(() => +getComputedStyle(document.querySelector('.portfolio-slab')).opacity < 0.12, null, { timeout: 2000 }).catch(() => {})
    const diveMid = await page.evaluate(() => {
      const st = document.getElementById('stage')
      const slab = document.querySelector('.portfolio-slab')
      const dock = document.querySelector('.mascot-dock')
      const sim = window.__heroSim?.phoneDive?.() || {}
      return {
        state: st?.dataset.state, dive: st?.dataset.phoneDive, face: st?.dataset.phoneFace,
        phone: window.__heroSim?.phoneVisible?.() === true, clip: st?.dataset.clip,
        phase: sim.phase, screen: sim.screenVisible === true, overlay: sim.screenOverlay === true,
        layer: !!document.querySelector('.phone-menu-layer.is-open'),
        preloaded: !!document.querySelector('.phone-menu-layer.is-preload'),
        preloadHidden: (() => { const el = document.querySelector('.phone-menu-layer.is-preload'); return !el || (getComputedStyle(el).visibility === 'hidden' && +getComputedStyle(el).opacity === 0) })(),
        slabOpacity: +getComputedStyle(slab).opacity,
        dockHidden: getComputedStyle(dock).visibility === 'hidden' || +getComputedStyle(dock).opacity < 0.1,
        stageHidden: st?.classList.contains('is-page-hidden'), bodyCls: document.body.className,
        phoneClock: st?.dataset.phoneClock || '',
        expectedClock: (() => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') })(),
      }
    })
    expect(`${label}: pressing the phone icon flips the phone screen to us and dives the camera in`, ['dock_phone', 'dock_tap'].includes(diveMid.state) && diveMid.dive === 'in' && diveMid.phase === 'in' && diveMid.face === 'front' && diveMid.phone && diveMid.screen && diveMid.overlay && !diveMid.layer && diveMid.preloaded && diveMid.preloadHidden && diveMid.slabOpacity < 0.12 && diveMid.dockHidden && !diveMid.stageHidden && /is-phone-diving/.test(diveMid.bodyCls) && clockNear(diveMid.phoneClock, diveMid.expectedClock), diveMid)

    // At the screen-filling peak the interactive in-phone menu opens.
    await page.waitForSelector('.phone-menu-layer.is-open', { timeout: 8000 })
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 4000 })
    // Let the unlock reveal (text scale/blur + status fades) finish even on a busy host.
    await page.waitForFunction(() => {
      const main = document.querySelector('.phone-home__main')
      if (!main) return true
      const anims = typeof main.getAnimations === 'function' ? main.getAnimations({ subtree: true }) : []
      return anims.every((anim) => anim.playState === 'finished')
    }, null, { timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(80)
    const menu = await page.evaluate(() => {
      const layer = document.querySelector('.phone-menu-layer')
      const home = document.querySelector('.phone-home')
      if (!layer || !home) return null
      const lr = layer.getBoundingClientRect()
      const hr = home.getBoundingClientRect()
      const back = document.querySelector('.phone-home__back')
      const apps = [...document.querySelectorAll('.phone-app')].map((b) => ({
        label: b.querySelector('.phone-app__label')?.textContent?.trim() || '',
        rect: b.getBoundingClientRect().toJSON(),
        tile: b.querySelector('.phone-app__tile')?.getBoundingClientRect().toJSON(),
      }))
      const stageEl = document.getElementById('stage')
      const slab = document.querySelector('.portfolio-slab')
      const dock = document.querySelector('.mascot-dock')
      const replay = document.getElementById('replay')
      const sim = window.__heroSim?.phoneDive?.() || {}
      const widgets = [...document.querySelectorAll('.phone-widget')].map((w) => w.getBoundingClientRect().toJSON())
      return {
        cls: layer.className, layerAnim: getComputedStyle(layer).animationName, z: +getComputedStyle(layer).zIndex,
        glowAnim: getComputedStyle(layer, '::after').animationName,
        homeAnim: getComputedStyle(home).animationName, homeTransform: getComputedStyle(home).transform, homeCanvases: home.querySelectorAll('canvas').length,
        mainAnim: getComputedStyle(home.querySelector('.phone-home__main')).animationName,
        mainTransform: getComputedStyle(home.querySelector('.phone-home__main')).transform,
        mainOpacity: getComputedStyle(home.querySelector('.phone-home__main')).opacity,
        veil: document.getElementById('phoneVeil') ? +getComputedStyle(document.getElementById('phoneVeil')).opacity : null,
        rect: lr.toJSON(), home: hr.toJSON(), backLabel: back?.textContent?.trim() || '',
        homeText: home.innerText || '', widgets,
        clockText: document.querySelector('.phone-widget__time')?.textContent?.trim() || '',
        statusClock: document.querySelector('.phone-home__clock')?.textContent?.trim() || '',
        expectedClock: (() => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') })(),
        dayText: document.querySelector('.phone-widget__day')?.textContent?.trim() || '',
        apps, status: !!document.querySelector('.phone-home__status'),
        island: getComputedStyle(document.querySelector('.phone-home__island')).display,
        statusDate: getComputedStyle(document.querySelector('.phone-home__status-date')).display,
        dots: document.querySelectorAll('.phone-home__dots i').length,
        homebar: !!document.querySelector('.phone-home__homebar'),
        dive: stageEl?.dataset.phoneDive, face: stageEl?.dataset.phoneFace, screen: sim.screenVisible === true,
        uiCls: document.querySelector('.portfolio-ui')?.className || '', bodyCls: document.body.className,
        slabOpacity: +getComputedStyle(slab).opacity, dockHidden: getComputedStyle(dock).visibility === 'hidden' || +getComputedStyle(dock).opacity < 0.1,
        replayHidden: getComputedStyle(replay).visibility === 'hidden' || +getComputedStyle(replay).opacity < 0.05,
        panelInert: document.querySelector('.portfolio-panel')?.hasAttribute('inert') === true,
        oldGameLayer: !!document.querySelector('.game-page-layer'),
      }
    })
    const tileMin = mobile ? 58 : 80
    const tileMax = mobile ? 78 : 104
    const layoutOk = mobile
      ? menu?.home.width === width && menu?.island === 'block' && menu?.statusDate === 'none'
      : !!menu && menu.home.width <= 1180 && menu.home.width >= 900 && menu.island === 'none' && menu.statusDate !== 'none'
    expect(`${label}: phone opens an iOS/iPadOS-style home screen without owner name or portfolio labels`, !!menu && menu.layerAnim === 'none' && menu.glowAnim === 'none' && menu.homeAnim === 'none' && menu.homeTransform === 'none' && menu.mainAnim === 'phone-unlock-home' && menu.mainTransform === 'none' && menu.mainOpacity === '1' && menu.veil === 0 && menu.homeCanvases === 0 && menu.z === 6 && menu.rect.width === width && menu.rect.height === height && menu.home.height === height && layoutOk && menu.backLabel === 'назад' && menu.status && menu.widgets.length === 2 && menu.widgets.every((w) => w.width >= 150 && w.left >= 0 && w.right <= width + 1) && clockNear(menu.clockText, menu.expectedClock) && clockNear(menu.statusClock, menu.expectedClock) && /\d/.test(menu.dayText) && menu.dots === 2 && menu.homebar && !/Виталий/i.test(menu.homeText) && !/портфолио/i.test(menu.homeText) && menu.apps.length === 6 && menu.apps[0].label === 'Багмен' && menu.apps[1].label === 'Космобаг' && menu.apps[2].label === 'Кодерия' && menu.apps[3].label === 'Чат' && menu.apps[4].label === 'MUSIC' && menu.apps[5].label === 'DEV FEED' && menu.apps.every((a) => a.tile.width >= tileMin && a.tile.width <= tileMax && a.rect.left >= 0 && a.rect.right <= width + 1) && menu.dive === 'inside' && menu.face === 'front' && menu.screen && /is-phone-menu-mode/.test(menu.uiCls) && /is-phone-diving/.test(menu.bodyCls) && menu.slabOpacity < 0.05 && menu.dockHidden && menu.replayHidden && menu.panelInert && !menu.oldGameLayer, menu)
    const handoff = await page.evaluate(() => window.__qaHandoff)
    expect(`${label}: phone handoff is hidden behind the opaque veil and the home screen unlocks in place (no flash, no late shift)`, !!handoff && handoff.veilAtOpen !== null && handoff.veilAtOpen >= 0.95 && handoff.homeAnim === 'none' && handoff.homeTransform === 'none' && handoff.mainAnim === 'phone-unlock-home' && handoff.layerAfterAnim === 'none', handoff)
    await screenshot(page, `phone-menu-${label}`)

    // Chat app: opens from the icon with an iOS zoom, returns to the home screen on «Домой».
    const chatOrigin = await page.locator('.phone-app--chat .phone-app__tile').boundingBox()
    await press('.phone-app--chat')
    await page.waitForSelector('.phone-chat-app.is-open', { timeout: 2500 })
    const chatEarly = await page.evaluate(() => {
      const l = document.querySelector('.phone-chat-app')
      const layer = document.querySelector('.phone-menu-layer')
      return { cls: l?.className || '', inlineClip: l?.style.clipPath || '', transition: l?.style.transition || '', homeCls: layer?.className || '' }
    })
    expect(`${label}: Чат icon zooms into a full-screen iOS-style chat app from the tapped tile`, /is-open/.test(chatEarly.cls) && /inset\(/.test(chatEarly.inlineClip) && (/clip-path/.test(chatEarly.transition) || chatEarly.transition === 'none') && /is-app-open/.test(chatEarly.homeCls), chatEarly)
    await page.waitForTimeout(620)
    const chatOpen = await page.evaluate(() => {
      const l = document.querySelector('.phone-chat-app')
      const home = document.querySelector('.phone-home')
      const layer = document.querySelector('.phone-menu-layer')
      const nums = (getComputedStyle(l).clipPath.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) || []).map(Number)
      const status = document.querySelector('.chat-app__status')
      return {
        clip: getComputedStyle(l).clipPath, clipSum: nums.reduce((a, b) => a + Math.abs(b), 0),
        title: document.querySelector('.chat-app__title')?.textContent?.trim() || '',
        notice: document.querySelector('.chat-app__notice')?.textContent?.trim() || '',
        back: document.querySelector('.chat-app__back')?.textContent?.trim() || '',
        statusText: status?.textContent?.trim() || '',
        statusKind: status?.getAttribute('data-status') || '',
        oldWelcome: !!document.querySelector('.chat-app__welcome, .chat-app__icon, .chat-app__hello, .chat-app__copy, .chat-app__suggestion'),
        oldPrompts: document.querySelectorAll('.chat-app__suggestion').length,
        messages: document.querySelectorAll('.chat-msg').length,
        fieldDisabled: !!document.querySelector('.chat-app__field')?.disabled,
        placeholder: document.querySelector('.chat-app__field')?.getAttribute('placeholder') || '',
        sendDisabled: !!document.querySelector('.chat-app__send')?.disabled,
        clearDisabled: !!document.querySelector('.chat-app__clear')?.disabled,
        statusClock: document.querySelector('.chat-app .phone-home__clock')?.textContent?.trim() || '',
        expectedClock: (() => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') })(),
        homeBlur: getComputedStyle(home).filter, homeTransform: getComputedStyle(home).transform,
        homeCls: layer?.className || '', z: +getComputedStyle(l).zIndex,
      }
    })
    expect(`${label}: chat app fills the phone with a plain chat (no welcome block or prompts) blurred over the home screen`, chatOpen.clipSum < 4 && chatOpen.title === 'Чат' && !chatOpen.oldWelcome && chatOpen.oldPrompts === 0 && chatOpen.messages === 0 && chatOpen.statusKind === 'offline' && chatOpen.statusText === 'не в сети' && /viewer\/chat-config\.js/.test(chatOpen.notice) && chatOpen.fieldDisabled && /не настроен/.test(chatOpen.placeholder) && chatOpen.sendDisabled && chatOpen.clearDisabled && /Домой/.test(chatOpen.back) && /blur\(/.test(chatOpen.homeBlur) && chatOpen.homeTransform !== 'none' && clockNear(chatOpen.statusClock, chatOpen.expectedClock) && /is-app-open/.test(chatOpen.homeCls) && chatOpen.z >= 5 && !!chatOrigin, { ...chatOpen, chatOrigin })
    await screenshot(page, `phone-chat-${label}`)
    await page.locator('.chat-app__back').click()
    await page.waitForFunction(() => document.querySelector('.phone-chat-app.is-closing'), null, { timeout: 1500 }).catch(() => {})
    const chatClosing = await page.evaluate(() => {
      const l = document.querySelector('.phone-chat-app')
      const layer = document.querySelector('.phone-menu-layer')
      return { cls: l?.className || '', transition: l?.style.transition || '', clip: l?.style.clipPath || '', homeCls: layer?.className || '' }
    })
    expect(`${label}: closing the chat app shrinks it back into its icon and restores the home screen`, /is-closing/.test(chatClosing.cls) && /clip-path/.test(chatClosing.transition) && /inset\(/.test(chatClosing.clip) && !/is-app-open/.test(chatClosing.homeCls), chatClosing)
    await page.waitForFunction(() => !document.querySelector('.phone-chat-app'), null, { timeout: 2000 })
    expect(`${label}: chat app unmounts back on the home screen`, await page.evaluate(() => !!document.querySelector('.phone-menu-layer.is-open') && !!document.querySelector('.phone-home') && !document.querySelector('.phone-app-sheet')), 'chat sheet still present')

    // Game app: iOS zoom from the home-screen icon to a full-screen arcade app.
    const gameOrigin = await page.locator('.phone-app--game .phone-app__tile').boundingBox()
    await press('.phone-app--game')
    await page.waitForSelector('.game-page-layer.is-open', { timeout: 5000 })
    const gameEarly = await page.evaluate(() => {
      const l = document.querySelector('.game-page-layer')
      const phoneLayer = document.querySelector('.phone-menu-layer')
      return { inlineClip: l?.style.clipPath || '', transition: l?.style.transition || '', homeCls: phoneLayer?.className || '' }
    })
    expect(`${label}: Багмен icon expands into the full-screen game app with an iOS zoom`, /inset\(/.test(gameEarly.inlineClip) && (/clip-path/.test(gameEarly.transition) || gameEarly.transition === 'none') && /is-app-open/.test(gameEarly.homeCls) && !!gameOrigin, { ...gameEarly, gameOrigin })
    await page.waitForSelector('.game-page-layer.is-settled', { timeout: 6000 })
    const gameHandoff = await page.evaluate(() => {
      const phoneLayer = document.querySelector('.phone-menu-layer')
      const gameLayer = document.querySelector('.game-page-layer')
      const stageEl = document.getElementById('stage')
      const sim = window.__heroSim?.phoneDive?.() || {}
      return {
        phoneCls: phoneLayer?.className || '', gameCls: gameLayer?.className || '',
        phoneZ: phoneLayer ? +getComputedStyle(phoneLayer).zIndex : 0,
        gameZ: gameLayer ? +getComputedStyle(gameLayer).zIndex : 0,
        dive: stageEl?.dataset.phoneDive, face: stageEl?.dataset.phoneFace,
        uiCls: document.querySelector('.portfolio-ui')?.className || '', bodyCls: document.body.className,
        stageHidden: stageEl?.classList.contains('is-page-hidden'), phone: window.__heroSim?.phoneVisible?.() === true,
      }
    })
    expect(`${label}: choosing Багмен opens the arcade full-screen over the phone menu without leaving the site`, /is-open/.test(gameHandoff.phoneCls) && /is-app-open/.test(gameHandoff.phoneCls) && /is-open/.test(gameHandoff.gameCls) && /is-settled/.test(gameHandoff.gameCls) && gameHandoff.gameZ > gameHandoff.phoneZ && gameHandoff.dive === 'inside' && gameHandoff.face === 'front' && gameHandoff.phone && /is-game-mode/.test(gameHandoff.uiCls) && /is-game-open/.test(gameHandoff.bodyCls) && gameHandoff.stageHidden && /\/hero\.html$/.test(new URL(page.url()).pathname), gameHandoff)
    const frame = await (async () => {
      const deadline = Date.now() + 9000
      while (Date.now() < deadline) {
        const f = page.frames().find((item) => /\/game\/\?embed=1$/.test(item.url()))
        if (f) return f
        await page.waitForTimeout(120)
      }
      return null
    })()
    expect(`${label}: game iframe loads ./game/?embed=1`, !!frame, page.frames().map((f) => f.url()))
    if (frame) {
      await frame.waitForSelector('.ov-title', { timeout: 8000 })
      await frame.waitForSelector('[data-action="start"]', { timeout: 8000 })
      await page.waitForTimeout(350)
      const gameInfo = await frame.evaluate(() => {
        const canvas = document.getElementById('board')
        const r = canvas.getBoundingClientRect()
        return {
          title: document.title,
          overlayTitle: document.querySelector('.ov-title')?.textContent || '',
          playButton: !!document.querySelector('[data-action="start"]'),
          backLabel: document.querySelector('.back__label')?.textContent?.trim() || '',
          embedClass: document.documentElement.classList.contains('is-embed'),
          bodyBg: getComputedStyle(document.body).backgroundColor,
          canvas: { w: canvas.width, h: canvas.height, cssW: r.width, cssH: r.height },
          screenFits: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1,
        }
      })
      expect(`${label}: arcade renders in embed mode with back label, dark app theme and fits its sheet`, gameInfo.overlayTitle.trim().length > 0 && gameInfo.playButton && gameInfo.embedClass && gameInfo.backLabel === 'назад' && gameInfo.bodyBg === 'rgb(7, 10, 19)' && gameInfo.canvas.w > 100 && gameInfo.canvas.h > 100 && gameInfo.screenFits, gameInfo)
    }
    const overlay = await page.evaluate(() => {
      const layer = document.querySelector('.game-page-layer')
      const r = layer.getBoundingClientRect()
      const sheet = document.querySelector('.game-page')
      const sr = sheet.getBoundingClientRect()
      const ss = getComputedStyle(sheet)
      const ls = getComputedStyle(layer)
      const frame = document.querySelector('.game-page__frame')
      const fr = frame.getBoundingClientRect()
      const fs = getComputedStyle(frame)
      const stageEl = document.getElementById('stage')
      const dock = document.querySelector('.mascot-dock')
      const slab = document.querySelector('.portfolio-slab')
      const replay = document.getElementById('replay')
      const hitTest = document.elementFromPoint(Math.floor(innerWidth / 2), Math.floor(innerHeight / 2))
      return {
        rect: r.toJSON(), sheetRect: sr.toJSON(), frameRect: fr.toJSON(),
        sheetBg: ss.backgroundImage, sheetRadius: parseFloat(ss.borderTopLeftRadius) || 0,
        layerTransition: ls.transitionProperty, frameAnim: fs.animationName,
        clipPath: getComputedStyle(layer).clipPath,
        topHit: hitTest?.className || hitTest?.tagName || '',
        slabOpacity: +getComputedStyle(slab).opacity, dockHidden: getComputedStyle(dock).visibility === 'hidden' || +getComputedStyle(dock).opacity < 0.05,
        stageHidden: stageEl.classList.contains('is-page-hidden'), stageVisibility: getComputedStyle(stageEl).visibility,
        quoteVisibility: getComputedStyle(document.querySelector('.quote')).visibility,
        replayHidden: getComputedStyle(replay).visibility === 'hidden' || +getComputedStyle(replay).opacity < 0.05,
      }
    })
    expect(`${label}: full-screen game app covers the viewport over the phone home and hidden stage`, overlay.rect.width === width && overlay.rect.height === height && overlay.sheetRect.width === width && overlay.sheetRect.height === height && overlay.sheetRect.left === 0 && overlay.sheetRect.top === 0 && overlay.frameRect.width === width && overlay.frameRect.height === height && /radial-gradient/.test(overlay.sheetBg) && overlay.sheetRadius === 0 && overlay.layerTransition === 'clip-path' && overlay.frameAnim === 'game-app-content-in' && /inset\(/.test(overlay.clipPath) && /game-page__frame|game-page|iframe/i.test(overlay.topHit) && overlay.slabOpacity < 0.05 && overlay.dockHidden && overlay.stageHidden && overlay.stageVisibility === 'hidden' && overlay.quoteVisibility === 'hidden' && overlay.replayHidden, overlay)
    await screenshot(page, `game-overlay-${label}`)

    if (frame) {
      // Game back → returns to the in-phone menu (camera is still inside the phone).
      const tBack = Date.now()
      await frame.evaluate(() => document.querySelector('.back').click())
      await page.waitForSelector('.game-page-layer.is-closing', { timeout: 1500 }).catch(() => {})
      const gameClosing = await page.evaluate(() => {
        const l = document.querySelector('.game-page-layer')
        return l ? { cls: l.className, transition: l.style.transition, clip: l.style.clipPath, homeCls: document.querySelector('.phone-menu-layer')?.className || '' } : null
      })
      await page.waitForFunction(() => !document.querySelector('.game-page-layer'), null, { timeout: 3000 })
      const backMs = Date.now() - tBack
      expect(`${label}: closing the game zooms it back down into its icon on the home screen`, !!gameClosing && /is-closing/.test(gameClosing.cls) && /clip-path/.test(gameClosing.transition) && /inset\(/.test(gameClosing.clip) && !/is-app-open/.test(gameClosing.homeCls), gameClosing)
      await page.waitForTimeout(180)
      const backToPhone = await page.evaluate(() => {
        const st = document.getElementById('stage')
        const phoneLayer = document.querySelector('.phone-menu-layer')
        const sim = window.__heroSim?.phoneDive?.() || {}
        return {
          phoneOpen: !!phoneLayer && /is-open/.test(phoneLayer.className),
          phoneCls: phoneLayer?.className || '',
          gameGone: !document.querySelector('.game-page-layer'),
          dive: st?.dataset.phoneDive, phone: window.__heroSim?.phoneVisible?.() === true,
          stageHidden: st?.classList.contains('is-page-hidden'), state: st?.dataset.state,
          bodyCls: document.body.className, uiCls: document.querySelector('.portfolio-ui')?.className || '',
          screen: sim.screenVisible === true,
        }
      })
      expect(`${label}: closing the game quickly returns to the phone home screen inside the phone`, backToPhone.phoneOpen && backToPhone.gameGone && backToPhone.dive === 'inside' && backToPhone.phone && backToPhone.screen && !backToPhone.stageHidden && backToPhone.state === 'dock_phone' && /is-phone-diving/.test(backToPhone.bodyCls) && !/is-game-open/.test(backToPhone.bodyCls) && !/is-game-mode/.test(backToPhone.uiCls) && !/is-app-open/.test(backToPhone.phoneCls) && backMs < 1500, { ...backToPhone, backMs })
    }

    // Космобаг: третий значок открывает свой iframe ./kosmo/?embed=1 в том же iOS-зуме.
    const kosmoOrigin = await page.locator('.phone-app--kosmo .phone-app__tile').boundingBox()
    await press('.phone-app--kosmo')
    await page.waitForSelector('.game-page-layer.is-open', { timeout: 5000 })
    const kosmoEarly = await page.evaluate(() => {
      const l = document.querySelector('.game-page-layer')
      const sheet = document.querySelector('.game-page')
      const phoneLayer = document.querySelector('.phone-menu-layer')
      const frame = document.querySelector('.game-page__frame')
      return { inlineClip: l?.style.clipPath || '', transition: l?.style.transition || '', homeCls: phoneLayer?.className || '', sheetCls: sheet?.className || '', src: frame?.getAttribute('src') || '', aria: l?.getAttribute('aria-label') || '' }
    })
    expect(`${label}: Космобаг icon expands into the full-screen game app with an iOS zoom`, /inset\(/.test(kosmoEarly.inlineClip) && (/clip-path/.test(kosmoEarly.transition) || kosmoEarly.transition === 'none') && /is-app-open/.test(kosmoEarly.homeCls) && /game-page--kosmo/.test(kosmoEarly.sheetCls) && /\/kosmo\/\?embed=1$/.test(kosmoEarly.src) && /Космобаг/.test(kosmoEarly.aria) && !!kosmoOrigin, { ...kosmoEarly, kosmoOrigin })
    await page.waitForSelector('.game-page-layer.is-settled', { timeout: 6000 })
    const kosmoFrame = await (async () => {
      const deadline = Date.now() + 9000
      while (Date.now() < deadline) {
        const f = page.frames().find((item) => /\/kosmo\/\?embed=1$/.test(item.url()))
        if (f) return f
        await page.waitForTimeout(120)
      }
      return null
    })()
    expect(`${label}: Космобаг iframe loads ./kosmo/?embed=1`, !!kosmoFrame, page.frames().map((f) => f.url()))
    if (kosmoFrame) {
      await kosmoFrame.waitForSelector('.menu__title', { timeout: 8000 })
      await kosmoFrame.waitForSelector('[data-action="start"]', { timeout: 8000 })
      const introEmbed = await kosmoFrame.evaluate(() => {
        const intro = document.getElementById('intro'), skip = document.getElementById('introSkip')
        return { active: !!window.__kosmoGame?.introActive, on: !!intro && intro.classList.contains('is-on') && !intro.hidden, skip: !!skip }
      })
      expect(`${label}: Космобаг starts with the preview video splash and Skip button inside the site`, introEmbed.active && introEmbed.on && introEmbed.skip, introEmbed)
      if (introEmbed.active) {
        await kosmoFrame.evaluate(() => { const s = document.getElementById('introSkip'); if (s) s.click() })
        await kosmoFrame.waitForFunction(() => { const i = document.getElementById('intro'); return !window.__kosmoGame?.introActive && (!i || i.hidden) }, null, { timeout: 3000 }).catch(() => {})
        await sleep(250)
      }
      await page.waitForTimeout(250)
      const kosmoInfo = await kosmoFrame.evaluate(() => {
        const canvas = document.getElementById('game')
        const r = canvas.getBoundingClientRect()
        const overlay = document.getElementById('overlay')
        return {
          title: document.title,
          overlayTitle: document.querySelector('.menu__title')?.textContent || '',
          playButton: !!document.querySelector('[data-action="start"]'),
          backLabel: document.querySelector('.back__label')?.textContent?.trim() || '',
          embedClass: document.documentElement.classList.contains('is-embed'),
          bodyBg: getComputedStyle(document.body).backgroundColor,
          canvas: { w: canvas.width, h: canvas.height, cssW: r.width, cssH: r.height },
          screenFits: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1,
          state: window.__kosmoGame?.state,
          bubble: document.querySelector('.menu__bubble')?.innerText || '',
          noVito: !/VITO|помощник|Виталий/i.test(overlay?.innerText || ''),
          noKicker: !overlay?.querySelector('.kicker') && !overlay?.querySelector('.menu__keys'),
          W: window.__kosmoGame?.W,
          introActive: window.__kosmoGame?.introActive,
          rotateGate: (() => { const g = document.getElementById('rotateGate'); return !!g && g.classList.contains('is-on') })(),
          needsRotate: !!window.__kosmoGame?.needsRotate,
        }
      })
      expect(`${label}: Космобаг renders its menu in embed mode (dark cosmic app theme, no VITO assistant, no owner name)`, /Космобаг/i.test(kosmoInfo.overlayTitle) && kosmoInfo.playButton && kosmoInfo.embedClass && kosmoInfo.backLabel === 'назад' && kosmoInfo.bodyBg === 'rgb(5, 7, 18)' && kosmoInfo.canvas.w > 100 && kosmoInfo.canvas.h > 100 && kosmoInfo.screenFits && kosmoInfo.state === 'menu' && /Давай отправим тебя в приключение по убийству багов/.test(kosmoInfo.bubble) && kosmoInfo.noVito && kosmoInfo.noKicker && kosmoInfo.introActive === false && kosmoInfo.W > 100 && kosmoInfo.W <= 1280 && (!mobile || kosmoInfo.W < 520), kosmoInfo)
      await kosmoFrame.locator('[data-action="start"]').click()
      await sleep(420)
      const kosmoPlay = await kosmoFrame.evaluate(() => {
        const sc = document.getElementById('screen').getBoundingClientRect()
        const pb = document.getElementById('powerbar').getBoundingClientRect()
        return {
          state: window.__kosmoGame?.state, level: window.__kosmoGame?.level?.title,
          overlayOpen: document.getElementById('overlay')?.classList.contains('is-open'),
          gate: !!document.getElementById('rotateGate'), needs: !!window.__kosmoGame?.needsRotate,
          screen: { w: Math.round(sc.width), h: Math.round(sc.height), fits: sc.left >= 0 && sc.top >= 0 && sc.right <= innerWidth + 1 && sc.bottom <= innerHeight + 1 },
          powerbarFits: pb.left >= 0 && pb.right <= innerWidth + 1 && pb.bottom <= innerHeight + 1,
          upgradeInView: (() => { const b = document.getElementById('upgrade').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1 })(),
        }
      })
      expect(`${label}: Космобаг starts playing inside the site overlay (playable in portrait without rotating)`, kosmoPlay.state === 'playing' && kosmoPlay.level === 'ДАТА-ВУЛКАН' && kosmoPlay.overlayOpen === false && !kosmoPlay.gate && !kosmoPlay.needs && kosmoPlay.screen.fits && kosmoPlay.powerbarFits && kosmoPlay.upgradeInView, kosmoPlay)
      await screenshot(page, `game-kosmo-playing-${label}`)
      await kosmoFrame.evaluate(() => { const b = document.getElementById('back'); if (b) b.click() })
      await page.waitForSelector('.game-page-layer.is-closing', { timeout: 1500 }).catch(() => {})
      await page.waitForFunction(() => !document.querySelector('.game-page-layer'), null, { timeout: 3000 })
      const kosmoBack = await page.evaluate(() => ({ phoneOpen: /is-open/.test(document.querySelector('.phone-menu-layer')?.className || ''), gameGone: !document.querySelector('.game-page-layer'), home: !!document.querySelector('.phone-home'), state: document.getElementById('stage')?.dataset.state }))
      expect(`${label}: closing Космобаг zooms back to the phone home screen`, kosmoBack.phoneOpen && kosmoBack.gameGone && kosmoBack.home && kosmoBack.state === 'dock_phone', kosmoBack)
    }

    // Phone menu back → camera snaps out of the phone; DOM screen fades fast over the 3D phone screen.
    const tExit = Date.now()
    // Record the mid-exit snapshot on the first animation frame where the layer is
    // closing and mostly faded, so a busy host cannot unmount it between polls.
    await page.evaluate(() => {
      window.__qaExitMid = null
      const tick = () => {
        if (window.__qaExitMid) return
        const st = document.getElementById('stage')
        const layer = document.querySelector('.phone-menu-layer')
        if (st && layer && st.dataset.phoneDive === 'out') {
          const opacity = +getComputedStyle(layer).opacity
          if (/is-closing/.test(layer.className) && opacity < 0.5) {
            const sim = window.__heroSim?.phoneDive?.() || {}
            window.__qaExitMid = {
              dive: st.dataset.phoneDive, phase: sim.phase, phone: window.__heroSim?.phoneVisible?.() === true,
              screen: sim.screenVisible === true, overlay: sim.screenOverlay === true, face: st.dataset.phoneFace,
              layerClosing: true, layerOpacity: opacity, layerAnim: getComputedStyle(layer).animationName,
              stageHidden: st.classList.contains('is-page-hidden'), state: st.dataset.state,
            }
            return
          }
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await page.evaluate(() => document.querySelector('.phone-home__back').click())
    await page.waitForFunction(() => window.__qaExitMid !== null, null, { timeout: 1800 }).catch(() => {})
    const exitMid = await page.evaluate(() => window.__qaExitMid || (() => {
      const st = document.getElementById('stage')
      const layer = document.querySelector('.phone-menu-layer')
      const sim = window.__heroSim?.phoneDive?.() || {}
      return {
        dive: st?.dataset.phoneDive, phase: sim.phase, phone: window.__heroSim?.phoneVisible?.() === true,
        screen: sim.screenVisible === true, overlay: sim.screenOverlay === true, face: st?.dataset.phoneFace,
        layerClosing: !!layer && /is-closing/.test(layer.className), layerOpacity: layer ? +getComputedStyle(layer).opacity : 0,
        layerAnim: layer ? getComputedStyle(layer).animationName : '',
        stageHidden: st?.classList.contains('is-page-hidden'), state: st?.dataset.state,
      }
    })())
    expect(`${label}: leaving the phone menu snaps the camera back with the clean 3D phone screen on top`, exitMid.dive === 'out' && exitMid.phase === 'out' && exitMid.phone && exitMid.screen && exitMid.overlay && (exitMid.face === 'front' || exitMid.face === 'edge') && exitMid.layerClosing && exitMid.layerOpacity < 0.5 && /phone-layer-out/.test(exitMid.layerAnim) && !exitMid.stageHidden && exitMid.state === 'dock_phone', exitMid)
    await page.waitForFunction(() => !document.querySelector('.phone-menu-layer'), null, { timeout: 2500 })
    const layerGoneMs = Date.now() - tExit
    await page.waitForFunction(() => {
      const st = document.getElementById('stage')
      const dock = document.querySelector('.mascot-dock')
      return st?.dataset.phoneDive === 'idle' && st?.dataset.state === 'idle' && window.__heroSim?.phoneVisible?.() === false && getComputedStyle(dock).visibility === 'visible' && +getComputedStyle(dock).opacity > 0.9
    }, null, { timeout: 2500 }).catch(() => {})
    await page.waitForTimeout(300)
    const afterExit = await page.evaluate(() => {
      const stageEl = document.getElementById('stage')
      const dock = document.querySelector('.mascot-dock')
      const slab = document.querySelector('.portfolio-slab')
      return {
        menuOpen: document.getElementById('portfolio-ui').classList.contains('is-open'),
        layerGone: !document.querySelector('.phone-menu-layer'), gameGone: !document.querySelector('.game-page-layer'),
        dockVisible: getComputedStyle(dock).visibility === 'visible' && +getComputedStyle(dock).opacity > 0.9 && document.querySelectorAll('.mascot-orb').length === 1,
        slabOpacity: +getComputedStyle(slab).opacity,
        stageCovered: stageEl.classList.contains('is-page-hidden'), state: stageEl.dataset.state, dive: stageEl.dataset.phoneDive,
        phone: window.__heroSim?.phoneVisible?.() === true, bodyCls: document.body.className,
        uiCls: document.querySelector('.portfolio-ui')?.className || '', url: location.pathname, hash: location.hash,
        exitMs: Date.now() - 0,
      }
    })
    const exitTotal = Date.now() - tExit
    expect(`${label}: leaving the phone menu snaps back to the site menu and stows the phone`, afterExit.menuOpen && afterExit.layerGone && afterExit.gameGone && afterExit.dockVisible && afterExit.slabOpacity > 0.9 && !afterExit.stageCovered && afterExit.state === 'idle' && afterExit.dive === 'idle' && !afterExit.phone && !/is-game-open|is-phone-diving|is-phone-exiting/.test(afterExit.bodyCls) && !/is-game-mode|is-phone-menu-mode/.test(afterExit.uiCls) && /\/hero\.html$/.test(afterExit.url) && afterExit.hash === '' && layerGoneMs < 1200 && exitTotal < 2400, { ...afterExit, layerGoneMs, exitTotal })
    await screenshot(page, `phone-after-${label}`)
  }

  // The dock flow checks the unconfigured chat state (notice + disabled input);
  // stub the runtime config so a local viewer/chat-config.js with a real key
  // cannot change what this flow sees.
  const stubChatUnconfigured = (page) => page.route('**/chat-config.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: "window.CHAT_CONFIG = { provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openrouter/free', apiKey: '', proxyUrl: '' };",
  }))

  await withPage({ width: 1440, height: 900 }, async ({ page, errors }) => {
    await stubChatUnconfigured(page)
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    await expectPhoneFlow(page, 'desktop', false)
    await expectNoOverflow(page, 'desktop phone menu', 1440)
    expect('phone desktop has zero console errors', errors.length === 0, errors)
  })

  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    await stubChatUnconfigured(page)
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    const contactGap = await page.evaluate(() => {
      const orb = document.querySelector('.mascot-orb').getBoundingClientRect()
      const socials = [...document.querySelectorAll('.portfolio-social')].map((a) => a.getBoundingClientRect())
      return { orb: orb.toJSON(), overlap: socials.some((r) => !(r.right < orb.left || r.left > orb.right || r.bottom < orb.top || r.top > orb.bottom)) }
    })
    expect('mobile: phone orb does not overlap the contact icons', !contactGap.overlap, contactGap)
    await expectNoOverflow(page, 'mobile phone launcher', 390)
    await expectPhoneFlow(page, 'mobile', true)
    expect('mobile phone menu has zero console errors', errors.length === 0, errors)
  })

  // Real chat: mocked OpenAI-compatible SSE (direct key), typewriter, avatar,
  // offline note, history and clear.
  const CHAT_CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization,content-type',
  }
  const CHAT_REPLY = 'Привет! Я Виталий — делаю интерфейсы на стыке дизайна и кода, а здесь отвечаю на вопросы о работе и проектах 🙂'
  const chatConfigRoute = (page, config) => page.route('**/chat-config.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.CHAT_CONFIG = ${JSON.stringify(config)};`,
  }))
  const openPhoneChatForTest = async (page, mobile = false) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(500)
    if (mobile) await page.locator('.mascot-orb').tap()
    else await page.locator('.mascot-orb').click()
    await page.waitForSelector('.phone-menu-layer.is-open', { timeout: 8000 })
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 5000 })
    await page.waitForTimeout(160)
    if (mobile) await page.locator('.phone-app--chat').tap()
    else await page.locator('.phone-app--chat').click()
    await page.waitForSelector('.phone-chat-app.is-open', { timeout: 4000 })
    await page.waitForTimeout(620)
  }
  const chatSse = [
    'data: {"choices":[{"delta":{"role":"assistant"}}]}',
    '',
    `data: ${JSON.stringify({ choices: [{ delta: { content: CHAT_REPLY.slice(0, 24) } }] })}`,
    '',
    `data: ${JSON.stringify({ choices: [{ delta: { content: CHAT_REPLY.slice(24) } }] })}`,
    '',
    'data: [DONE]',
    '',
  ].join('\n')

  // Phone home extras: swipeable pages, widget gallery, jiggle/edit mode,
  // icon reordering with persistence, and the shake easter egg.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(500)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 8000 })
    await page.waitForTimeout(700)

    const pages0 = await page.evaluate(() => {
      const el = document.querySelector('.phone-pages')
      return {
        scrollLeft: el.scrollLeft, clientW: el.clientWidth, scrollW: el.scrollWidth,
        dots: [...document.querySelectorAll('.phone-home__dots i')].map((i) => i.className),
        widgets: document.querySelectorAll('.phone-home__widgets .phone-widget').length,
        apps: [...document.querySelectorAll('.phone-app__label')].map((e) => e.textContent.trim()),
      }
    })
    expect('phone home: two horizontally swipeable pages (home + widgets) with page dots', pages0.scrollLeft === 0 && Math.abs(pages0.scrollW - pages0.clientW * 2) <= 2 && pages0.dots[0] === 'is-active' && pages0.dots[1] === '' && pages0.widgets === 2 && pages0.apps.join('|') === 'Багмен|Космобаг|Кодерия|Чат|MUSIC|DEV FEED', pages0)
    await expectNoOverflow(page, 'phone home pages', 390)

    // Native horizontal touch swipe to the widget gallery page.
    const pagesBox = await page.locator('.phone-pages').boundingBox()
    const cdp = await page.context().newCDPSession(page)
    const swipeY = pagesBox.y + pagesBox.height * 0.5
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pagesBox.x + pagesBox.width * 0.85, y: swipeY, id: 1 }] })
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pagesBox.x + pagesBox.width * (0.85 - i * 0.075), y: swipeY, id: 1 }] })
      await page.waitForTimeout(16)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(750)
    const pages1 = await page.evaluate(() => {
      const el = document.querySelector('.phone-pages')
      const g = document.querySelector('.widget-gallery')?.getBoundingClientRect()
      return {
        scrollLeft: Math.round(el.scrollLeft), clientW: el.clientWidth,
        dots: [...document.querySelectorAll('.phone-home__dots i')].map((i) => i.className),
        galleryInView: !!g && g.left >= -1 && g.left < innerWidth,
        picks: [...document.querySelectorAll('.widget-pick')].map((p) => ({
          id: p.getAttribute('data-widget'), title: p.querySelector('b')?.textContent || '',
          pressed: p.querySelector('button')?.getAttribute('aria-pressed') || '',
        })),
      }
    })
    expect('phone home: swiping sideways turns to the widget gallery page and updates the dots', Math.abs(pages1.scrollLeft - pages1.clientW) <= 2 && pages1.dots[1] === 'is-active' && pages1.galleryInView && pages1.picks.length === 3 && pages1.picks.map((p) => p.id).join('|') === 'weather|battery|note' && pages1.picks.every((p) => p.pressed === 'false'), pages1)

    // Add weather + battery widgets, go back home; remove weather via the gallery.
    await page.locator('[data-widget-toggle="weather"]').tap()
    await page.locator('[data-widget-toggle="battery"]').tap()
    await page.waitForTimeout(150)
    await page.locator('.phone-home__dot').nth(0).tap()
    await page.waitForTimeout(650)
    const added = await page.evaluate(() => ({
      scrollLeft: Math.round(document.querySelector('.phone-pages').scrollLeft),
      widgets: [...document.querySelectorAll('.phone-home__widgets .phone-widget')].map((w) => w.className),
      stored: (() => { try { return JSON.parse(localStorage.getItem('vitaly-phone-widgets-v1') || '[]') } catch { return null } })(),
      batteryPct: document.querySelector('.phone-widget--battery .phone-widget__pct')?.textContent || '',
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }))
    expect('phone home: widgets added from the gallery appear on the home page and persist (Погода, Батарея)', added.scrollLeft === 0 && added.widgets.length === 4 && /phone-widget--weather/.test(added.widgets.join(' ')) && /phone-widget--battery/.test(added.widgets.join(' ')) && added.stored.join('|') === 'weather|battery' && /\d+%/.test(added.batteryPct) && !added.overflow, added)
    await page.locator('.phone-home__dot').nth(1).tap()
    await page.waitForTimeout(650)
    await page.locator('[data-widget-toggle="weather"]').tap()
    await page.waitForTimeout(150)
    const removed = await page.evaluate(() => ({
      pressed: document.querySelector('[data-widget-toggle="weather"]')?.getAttribute('aria-pressed'),
      stored: (() => { try { return JSON.parse(localStorage.getItem('vitaly-phone-widgets-v1') || '[]') } catch { return null } })(),
    }))
    expect('phone home: tapping the check removes a widget from the gallery list', removed.pressed === 'false' && removed.stored.join('|') === 'battery', removed)
    await page.locator('.phone-home__dot').nth(0).tap()
    await page.waitForTimeout(650)

    // Long-press an icon → iOS jiggle/edit mode; shake → playful toast; drag to reorder.
    const appCenter = async (id) => { const b = await page.locator(`[data-app="${id}"]`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
    const bag = await appCenter('bagmen')
    const kos = await appCenter('kosmo')
    await page.mouse.move(bag.x, bag.y)
    await page.mouse.down()
    await page.waitForTimeout(560)
    const editOn = await page.evaluate(() => ({
      editing: document.querySelector('.phone-home').classList.contains('is-editing'),
      jiggle: getComputedStyle(document.querySelector('[data-app="bagmen"]')).animationName,
      done: !!document.querySelector('.phone-home__done'),
      pagesOverflow: getComputedStyle(document.querySelector('.phone-pages')).overflowX,
    }))
    expect('phone home: long-press on an icon enters iOS jiggle/edit mode with a Готово button', editOn.editing && editOn.jiggle === 'phone-jiggle' && editOn.done && editOn.pagesOverflow === 'hidden', editOn)
    for (const dx of [-14, 14, -14, 14, -14]) await page.mouse.move(bag.x + dx, bag.y, { steps: 2 })
    await page.waitForTimeout(120)
    const shook = await page.evaluate(() => ({ visible: !!document.querySelector('.phone-home__toast'), text: document.querySelector('.phone-home__toast')?.textContent?.trim() || '' }))
    expect('phone home: shaking a jiggling icon triggers a playful toast for that app', shook.visible && /не тряси|баги посыпятся/.test(shook.text), shook)
    await page.mouse.move(kos.x, kos.y, { steps: 8 })
    await page.waitForTimeout(120)
    const dragState = await page.evaluate(() => ({
      dragging: document.querySelector('.phone-app.is-dragging')?.getAttribute('data-app') || null,
      target: document.querySelector('.phone-app.is-drop-target')?.getAttribute('data-app') || null,
    }))
    await page.mouse.up()
    await page.waitForTimeout(220)
    const reordered = await page.evaluate(() => ({
      editing: document.querySelector('.phone-home').classList.contains('is-editing'),
      apps: [...document.querySelectorAll('.phone-app__label')].map((e) => e.textContent.trim()),
      stored: (() => { try { return JSON.parse(localStorage.getItem('vitaly-phone-apps-v1') || '[]') } catch { return null } })(),
    }))
    expect('phone home: dragging an icon onto another swaps their places and persists the new order', dragState.dragging === 'bagmen' && dragState.target === 'kosmo' && reordered.editing && reordered.apps.join('|') === 'Космобаг|Багмен|Кодерия|Чат|MUSIC|DEV FEED' && reordered.stored.join('|') === 'kosmo|bagmen|coderia|chat|music|devfeed', { dragState, reordered })
    await page.locator('.phone-home__done').tap()
    await page.waitForTimeout(160)
    const doneState = await page.evaluate(() => ({
      editing: document.querySelector('.phone-home').classList.contains('is-editing'),
      anim: getComputedStyle(document.querySelector('[data-app="bagmen"]')).animationName,
    }))
    expect('phone home: Готово exits edit mode and stops the jiggle', !doneState.editing && doneState.anim === 'none', doneState)

    // Close and reopen the phone: icon order and added widget are restored from localStorage.
    await page.locator('.phone-home__back').tap()
    await page.waitForFunction(() => !document.querySelector('.phone-menu-layer'), null, { timeout: 3000 })
    await page.waitForTimeout(350)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 8000 })
    await page.waitForTimeout(700)
    const restored = await page.evaluate(() => ({
      apps: [...document.querySelectorAll('.phone-app__label')].map((e) => e.textContent.trim()),
      widgets: [...document.querySelectorAll('.phone-widget')].map((w) => w.className),
      editing: document.querySelector('.phone-home').classList.contains('is-editing'),
    }))
    expect('phone home: closing and reopening the phone restores the icon order and added widgets', restored.apps.join('|') === 'Космобаг|Багмен|Кодерия|Чат|MUSIC|DEV FEED' && restored.widgets.length === 3 && /phone-widget--battery/.test(restored.widgets.join(' ')) && !/phone-widget--weather/.test(restored.widgets.join(' ')) && !restored.editing, restored)
    await expectNoOverflow(page, 'phone home after edits', 390)
    expect('phone home interactions have zero console errors', errors.length === 0, errors)
  })

  // Weather system (Stage 1): Open-Meteo forecast/cache, manual city search,
  // explicit geolocation, error fallback and the single snow/rain canvas.
  const sampleWeatherFx = (page) => page.evaluate(() => {
    const canvas = document.querySelector('.weather-fx')
    if (!canvas) return null
    const ctx = canvas.getContext('2d')
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let lit = 0
    for (let i = 3; i < data.length; i += 4 * 7) if (data[i] > 0) lit++
    return {
      kind: canvas.getAttribute('data-weather-fx'), lit,
      width: canvas.width, height: canvas.height,
      pointerEvents: getComputedStyle(canvas).pointerEvents,
      count: document.querySelectorAll('.weather-fx').length,
    }
  })
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2, weatherFixture: 'snow' }, async ({ page, errors, failedRequests, weatherApi }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(750)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 8000 })
    await page.waitForTimeout(700)
    await page.waitForFunction(() => document.documentElement.dataset.weather === 'snow' && /Минск/.test(document.querySelector('.widget-pick[data-widget="weather"] small')?.textContent || ''), null, { timeout: 5000 }).catch(() => {})
    await page.locator('.phone-home__dot').nth(1).tap()
    await page.waitForTimeout(650)
    const ready = await page.evaluate(() => ({
      kind: document.documentElement.dataset.weather || '',
      temp: document.documentElement.dataset.weatherTemp || '',
      current: document.querySelector('.city-picker__current')?.textContent?.trim() || '',
      desc: document.querySelector('.widget-pick[data-widget="weather"] small')?.textContent?.trim() || '',
      preview: document.querySelector('.widget-pick[data-widget="weather"] .widget-pick__preview')?.textContent?.trim() || '',
      cityInput: document.querySelector('.city-picker__input')?.getAttribute('aria-label') || '',
      geoBtn: document.querySelector('.city-picker__geo')?.textContent?.trim() || '',
    }))
    expect('weather: Open-Meteo forecast loads once into the gallery/city picker with temperature, condition and icon', weatherApi.forecast.length === 1 && Math.abs(weatherApi.forecast[0].latitude - 53.9006) < 0.01 && ready.kind === 'snow' && ready.temp === '-4' && /Минск, Беларусь/.test(ready.current) && /-4°/.test(ready.current) && ready.desc === 'Минск · -4°, снег' && ready.preview === '❄️' && ready.cityInput === 'Город для погоды' && ready.geoBtn === 'Определить моё местоположение', { forecastCalls: weatherApi.forecast.length, ready })

    // Manual city search through the Open-Meteo geocoding endpoint.
    await page.locator('.city-picker__input').fill('Гомель')
    await page.locator('.city-picker__search').tap()
    await page.waitForSelector('.city-picker__result', { timeout: 4000 })
    const found = await page.evaluate(() => ({
      results: [...document.querySelectorAll('.city-picker__result')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()),
    }))
    expect('weather: manual city search lists Open-Meteo geocoding results (city + region/country)', weatherApi.geocode.includes('Гомель') && found.results.length === 1 && /Гомель/.test(found.results[0]) && /Гомельская область, Беларусь/.test(found.results[0]), { geocodeCalls: weatherApi.geocode, found })
    await page.locator('.city-picker__result').first().tap()
    await page.waitForFunction(() => /Гомель, Беларусь/.test(document.querySelector('.city-picker__current')?.textContent || '') && /Гомель · -4°, снег/.test(document.querySelector('.widget-pick[data-widget="weather"] small')?.textContent || ''), null, { timeout: 5000 })
    await page.waitForTimeout(80)
    const picked = await page.evaluate(() => ({
      storedCity: (() => { try { return JSON.parse(localStorage.getItem('vitaly-weather-city-v1') || 'null') } catch { return null } })(),
      current: document.querySelector('.city-picker__current')?.textContent?.trim() || '',
      desc: document.querySelector('.widget-pick[data-widget="weather"] small')?.textContent?.trim() || '',
      input: document.querySelector('.city-picker__input')?.value || '',
    }))
    const lastCall = weatherApi.forecast[weatherApi.forecast.length - 1] || {}
    expect('weather: picking a city refetches Open-Meteo for its coordinates and persists the choice', weatherApi.forecast.length === 2 && Math.abs(lastCall.latitude - 52.4345) < 0.01 && Math.abs(lastCall.longitude - 30.9754) < 0.01 && lastCall.timezone === 'Europe/Minsk' && picked.storedCity?.name === 'Гомель' && /Гомель, Беларусь/.test(picked.current) && picked.desc === 'Гомель · -4°, снег' && picked.input === '', { calls: weatherApi.forecast, picked })

    // Add the live weather widget to the home page.
    await page.locator('[data-widget-toggle="weather"]').tap()
    await page.locator('.phone-home__dot').nth(0).tap()
    await page.waitForTimeout(650)
    const widgetOnHome = await page.evaluate(() => {
      const w = document.querySelector('.phone-widget--weather')
      return {
        text: w?.innerText.replace(/\s+/g, ' ').trim() || '',
        state: w?.getAttribute('data-weather-state') || '',
        stored: (() => { try { return JSON.parse(localStorage.getItem('vitaly-phone-widgets-v1') || '[]') } catch { return null } })(),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      }
    })
    expect('weather: added Погода widget shows the live city, temperature and condition on the home page', /-4°/.test(widgetOnHome.text) && /Гомель/.test(widgetOnHome.text) && /снег/i.test(widgetOnHome.text) && widgetOnHome.state === 'ready' && widgetOnHome.stored.includes('weather') && !widgetOnHome.overflow, widgetOnHome)

    // Reload: cached forecast/city/widget render without another API request; snow canvas still works.
    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForSelector('.weather-fx[data-weather-fx="snow"]', { timeout: 4500 })
    await page.waitForTimeout(280)
    const snowOn = await sampleWeatherFx(page)
    const cached = await page.evaluate(() => ({
      kind: document.documentElement.dataset.weather || '',
      storedWeather: localStorage.getItem('vitaly-weather-cache-v1') ? 'yes' : '',
      canvasCount: document.querySelectorAll('.weather-fx').length,
    }))
    expect('weather: cached city/forecast survive reload and do not spend another API request, cache stored in localStorage', weatherApi.forecast.length === 2 && cached.kind === 'snow' && cached.storedWeather === 'yes' && cached.canvasCount === 1, { forecastCalls: weatherApi.forecast.length, cached })
    expect('weather: snow renders in one lightweight pointer-transparent canvas behind the glass UI (34 particles on mobile)', !!snowOn && snowOn.kind === 'snow' && snowOn.lit > 0 && snowOn.pointerEvents === 'none' && snowOn.count === 1, snowOn)

    // Opening the phone pauses/clears the effect and restores the cached widget without a new fetch.
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 8000 })
    await page.waitForTimeout(350)
    const snowPaused = await sampleWeatherFx(page)
    expect('weather: snow canvas pauses and clears while the phone overlay is open', !!snowPaused && snowPaused.lit === 0, snowPaused)
    await page.waitForTimeout(450)
    const reopened = await page.evaluate(() => {
      const w = document.querySelector('.phone-widget--weather')
      return {
        text: w?.innerText.replace(/\s+/g, ' ').trim() || '',
        state: w?.getAttribute('data-weather-state') || '',
        city: document.querySelector('.city-picker__current')?.textContent?.trim() || '',
      }
    })
    expect('weather: reopened phone renders the cached city/forecast widget immediately with no extra request', weatherApi.forecast.length === 2 && /-4°/.test(reopened.text) && /Гомель/.test(reopened.text) && reopened.state === 'ready' && /Гомель, Беларусь/.test(reopened.city), { ...reopened, calls: weatherApi.forecast.length })
    await expectNoOverflow(page, 'weather phone home', 390)
    expect('weather integration test has zero console errors or failed requests', errors.length === 0 && failedRequests.length === 0, { errors, failedRequests })
  })

  // API failure: gallery and widget show a clear fallback, the rest of the phone works.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2, weatherFixture: 'error' }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 8000 })
    await page.waitForTimeout(650)
    await page.waitForFunction(() => /Погода недоступна/.test(document.querySelector('.widget-pick[data-widget="weather"] small')?.textContent || ''), null, { timeout: 5000 }).catch(() => {})
    await page.locator('.phone-home__dot').nth(1).tap()
    await page.waitForTimeout(650)
    const fallback = await page.evaluate(() => ({
      desc: document.querySelector('.widget-pick[data-widget="weather"] small')?.textContent?.trim() || '',
      current: document.querySelector('.city-picker__current')?.textContent?.trim() || '',
      weatherAttr: document.documentElement.dataset.weather || '',
      fx: !!document.querySelector('.weather-fx'),
    }))
    expect('weather: API failure shows a clear fallback in the gallery and sets no weather kind', fallback.desc === 'Погода недоступна' && /Минск, Беларусь/.test(fallback.current) && fallback.weatherAttr === '' && !fallback.fx, fallback)
    await page.locator('[data-widget-toggle="weather"]').tap()
    await page.locator('.phone-home__dot').nth(0).tap()
    await page.waitForTimeout(650)
    const errorWidget = await page.evaluate(() => {
      const w = document.querySelector('.phone-widget--weather')
      return {
        text: w?.innerText.replace(/\s+/g, ' ').trim() || '',
        state: w?.getAttribute('data-weather-state') || '',
        apps: document.querySelectorAll('.phone-app').length,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      }
    })
    expect('weather: failed API still allows adding the widget, which shows a fallback instead of fake data', /…/.test(errorWidget.text) && /Погода недоступна/.test(errorWidget.text) && errorWidget.state === 'error' && errorWidget.apps === 6 && !errorWidget.overflow, errorWidget)
    const pageErrors = errors.filter((e) => /PAGEERROR/.test(e))
    expect('weather: API failure causes no uncaught page errors', pageErrors.length === 0, pageErrors)
  })

  // Explicit geolocation button: browser coordinates drive a new forecast.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2, geolocation: { latitude: 53.9006, longitude: 27.559 } }, async ({ page, errors, weatherApi }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 8000 })
    await page.waitForTimeout(650)
    await page.locator('.phone-home__dot').nth(1).tap()
    await page.waitForTimeout(650)
    await page.locator('.city-picker__geo').tap()
    await page.waitForFunction(() => /Моё местоположение/.test(document.querySelector('.city-picker__current')?.textContent || ''), null, { timeout: 5000 })
    await page.waitForTimeout(220)
    const geo = await page.evaluate(() => ({
      storedCity: (() => { try { return JSON.parse(localStorage.getItem('vitaly-weather-city-v1') || 'null') } catch { return null } })(),
      current: document.querySelector('.city-picker__current')?.textContent?.trim() || '',
      desc: document.querySelector('.widget-pick[data-widget="weather"] small')?.textContent?.trim() || '',
      msg: document.querySelector('.city-picker__msg')?.textContent?.trim() || '',
    }))
    const lastCall = weatherApi.forecast[weatherApi.forecast.length - 1] || {}
    expect('weather: explicit geolocation button uses browser coordinates, refetches and persists «Моё местоположение»', weatherApi.forecast.length === 2 && Math.abs(lastCall.latitude - 53.9006) < 0.001 && Math.abs(lastCall.longitude - 27.559) < 0.001 && geo.storedCity?.name === 'Моё местоположение' && /Моё местоположение/.test(geo.current) && /21°/.test(geo.current) && geo.desc === 'Рядом с вами · 21°, ясно' && geo.msg === '', { calls: weatherApi.forecast, geo })
    expect('weather: geolocation flow has zero console errors', errors.length === 0, errors)
  })

  // Rain uses the same single canvas (never alongside snow); reduced-motion disables effects.
  await withPage({ width: 900, height: 700, weatherFixture: 'rain' }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await page.waitForSelector('.weather-fx[data-weather-fx="rain"]', { timeout: 4500 })
    await page.waitForTimeout(240)
    const rain = await sampleWeatherFx(page)
    const meta = await page.evaluate(() => ({ kind: document.documentElement.dataset.weather || '', canvases: document.querySelectorAll('.weather-fx').length }))
    expect('weather: rain renders as streaks in the same single canvas (only one effect at a time)', !!rain && rain.kind === 'rain' && rain.lit > 0 && rain.pointerEvents === 'none' && rain.count === 1 && meta.kind === 'rain' && meta.canvases === 1, { rain, meta })
    expect('weather: rain flow has zero console errors', errors.length === 0, errors)
  })

  // Stage 3: mascot memory + contextual dialogue (greeting, action reactions, no repeats).
  await withPage({ width: 1200, height: 800 }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForFunction(() => !!document.getElementById('stage')?.dataset.mascotLine && document.getElementById('quote')?.classList.contains('show'), null, { timeout: 6000 })
    await page.waitForTimeout(260)
    const greeting = await page.evaluate(() => {
      const stage = document.getElementById('stage')
      const quote = document.getElementById('quote')
      const memory = JSON.parse(localStorage.getItem('vitaly-mascot-memory-v1') || 'null')
      return {
        lineId: stage?.dataset.mascotLine || '',
        category: stage?.dataset.mascotCategory || '',
        state: stage?.dataset.state || '',
        quoteShown: quote?.classList.contains('show') || false,
        quoteText: document.getElementById('quoteText')?.textContent || '',
        memory,
        zIndex: getComputedStyle(document.getElementById('quoteAnchor')).zIndex,
      }
    })
    expect('memory: restored visit shows a contextual mascot greeting in the existing quote bubble (no intro replay)', greeting.state === 'idle' && greeting.quoteShown && greeting.lineId.length > 0 && ['weather', 'time', 'weekday', 'action', 'returning'].includes(greeting.category) && greeting.quoteText.length > 0 && greeting.zIndex === '60' && greeting.memory?.visits === 1 && !!greeting.memory.firstVisitAt && greeting.memory.lastVisitAt >= greeting.memory.firstVisitAt && greeting.memory.lastLineId === greeting.lineId && greeting.memory.recentLines.includes(greeting.lineId) && typeof greeting.memory.openedApps === 'object' && typeof greeting.memory.launchedGames === 'object' && (greeting.lineId !== 'action:music-not-heard' || greeting.memory.seenMessages.includes(greeting.lineId)), greeting)
    await expectNoOverflow(page, 'mascot greeting', 1200)

    // Interrupting the transient greeting with the phone button must not block the phone.
    await page.locator('.mascot-orb').click()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 10000 })
    await page.waitForTimeout(600)
    const interrupted = await page.evaluate(() => ({
      phoneOpen: !!document.querySelector('.phone-menu-layer.is-open'),
      quoteShown: document.getElementById('quote')?.classList.contains('show'),
      apps: [...document.querySelectorAll('.phone-app__label')].map((e) => e.textContent.trim()),
    }))
    expect('memory: opening the phone dismisses the transient greeting without blocking or duplicating apps', interrupted.phoneOpen && !interrupted.quoteShown && interrupted.apps.join('|') === 'Багмен|Космобаг|Кодерия|Чат|MUSIC|DEV FEED', interrupted)

    // Open Chat, close it and the phone: memory records the app and the mascot reacts to the action.
    await page.locator('.phone-app--chat').click()
    await page.waitForSelector('.phone-chat-app.is-open', { timeout: 3000 })
    await page.waitForTimeout(500)
    const chatMemory = await page.evaluate(() => JSON.parse(localStorage.getItem('vitaly-mascot-memory-v1') || 'null'))
    expect('memory: opening an app records it in localStorage (openedApps + lastActionAt)', chatMemory?.openedApps?.chat === 1 && chatMemory.lastActionAt > 0, chatMemory)
    await page.locator('.chat-app__back').click()
    await page.waitForFunction(() => !document.querySelector('.phone-chat-app'), null, { timeout: 3000 })
    await page.waitForTimeout(450)
    await page.locator('.phone-home__back').click()
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.phoneDive === 'idle' && document.getElementById('stage')?.dataset.state === 'idle', null, { timeout: 6000 })
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.mascotLine === 'after:chat' && document.getElementById('quote')?.classList.contains('show'), null, { timeout: 5000 })
    await page.waitForTimeout(220)
    const reacted = await page.evaluate(() => ({
      lineId: document.getElementById('stage')?.dataset.mascotLine || '',
      category: document.getElementById('stage')?.dataset.mascotCategory || '',
      quoteText: document.getElementById('quoteText')?.textContent || '',
      memory: JSON.parse(localStorage.getItem('vitaly-mascot-memory-v1') || 'null'),
    }))
    expect('memory: closing the phone after opening Чат triggers a one-off action reaction and remembers it as seen', reacted.lineId === 'after:chat' && reacted.category === 'after-action' && /Чат/.test(reacted.memory?.lastLineText || '') && reacted.quoteText.length > 0 && reacted.memory.seenMessages.includes('after:chat') && reacted.memory.recentLines.includes('after:chat'), reacted)

    // Reload: returning visit increments visits, keeps history, avoids imitating the last bubble.
    const prevLine = reacted.lineId
    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForFunction((previous) => {
      const stage = document.getElementById('stage')
      return !!stage?.dataset.mascotLine && stage.dataset.mascotLine !== previous && document.getElementById('quote')?.classList.contains('show')
    }, prevLine, { timeout: 6500 })
    const returned = await page.evaluate(() => ({
      lineId: document.getElementById('stage')?.dataset.mascotLine || '',
      category: document.getElementById('stage')?.dataset.mascotCategory || '',
      memory: JSON.parse(localStorage.getItem('vitaly-mascot-memory-v1') || 'null'),
      quoteShown: document.getElementById('quote')?.classList.contains('show') || false,
    }))
    expect('memory: returning reload counts a new visit, preserves opened apps/games and picks a fresh line', returned.quoteShown && returned.memory?.visits === 2 && returned.memory.openedApps?.chat === 1 && returned.memory.lastVisitAt >= returned.memory.firstVisitAt && returned.memory.recentLines.includes(prevLine) && returned.memory.recentLines.includes(returned.lineId) && returned.lineId !== prevLine && ['weather', 'time', 'weekday', 'action', 'returning'].includes(returned.category), returned)

    // Deterministic catalogue checks (weather thresholds, time slots, weekdays, action rules) without touching saved state.
    const unit = await page.evaluate(() => {
      const brain = window.VitaliMascotBrain
      const saved = localStorage.getItem(brain.MEMORY_KEY)
      const t = (kind, temperature) => brain.composeGreeting({ weather: { kind, temperature }, now: Date.UTC(2026, 0, 5, 10, 0), isReturning: false, random: () => 0 })
      brain.resetMemory(); const snow = t('snow', -4)
      brain.resetMemory(); const rain = t('rain', 3)
      brain.resetMemory(); const cold = t('cloud', 2)
      brain.resetMemory(); const hot = t('clear', 27)
      brain.resetMemory()
      const repeatA = brain.composeGreeting({ weather: { kind: 'snow', temperature: -4 }, now: Date.UTC(2026, 0, 5, 10, 0), isReturning: false, random: () => 0 })
      const repeatB = brain.composeGreeting({ weather: { kind: 'snow', temperature: -4 }, now: Date.UTC(2026, 0, 5, 10, 0), isReturning: false, random: () => 0 })
      // Returning + history: cycle through enough lines to hit returning and action categories.
      brain.resetMemory()
      brain.recordAppOpen('chat'); brain.recordGameLaunch('bagmen')
      const seenCats = {}
      let lines = []
      for (let i = 0; i < 18; i++) {
        const line = brain.composeGreeting({ weather: null, now: Date.UTC(2026, 0, 5, 23, 0), isReturning: true, daysAway: 9, random: () => ((i * 37) % 100) / 100 })
        if (line) { seenCats[line.category] = (seenCats[line.category] || 0) + 1; lines.push(line.id) }
      }
      const afterHistory = brain.loadMemory()
      const actionAfter = brain.composeActionReaction(['app:music', 'game:kosmo'])
      const actionAfterAgain = brain.composeActionReaction(['game:kosmo'])
      if (saved) localStorage.setItem(brain.MEMORY_KEY, saved); else brain.resetMemory()
      return {
        snow, rain, cold, hot, repeatA, repeatB, seenCats, lines,
        returningLong: lines.filter((id) => id.indexOf('returning:long:') === 0).length,
        afterHistory, actionAfter, actionAfterAgain,
        slots: {
          snow: brain.weatherSlot({ kind: 'snow', temperature: 0 }), rain: brain.weatherSlot({ kind: 'storm', temperature: 15 }),
          cold: brain.weatherSlot({ kind: 'cloud', temperature: 4 }), hot: brain.weatherSlot({ kind: 'clear', temperature: 25 }),
          morning: brain.timeSlot(new Date(2026, 0, 5, 8, 0)), day: brain.timeSlot(new Date(2026, 0, 5, 13, 0)),
          evening: brain.timeSlot(new Date(2026, 0, 5, 19, 0)), night: brain.timeSlot(new Date(2026, 0, 5, 2, 0)),
          monday: brain.weekdaySlot(new Date(2026, 0, 5, 13, 0)), friday: brain.weekdaySlot(new Date(2026, 0, 2, 13, 0)),
          weekend: brain.weekdaySlot(new Date(2026, 0, 3, 13, 0)), wednesday: brain.weekdaySlot(new Date(2026, 0, 7, 13, 0)),
        },
      }
    })
    const slots = unit.slots
    expect('dialogue: weather/time/weekday slots map context to the right line categories', slots.snow === 'snow' && slots.rain === 'rain' && slots.cold === 'cold' && slots.hot === 'hot' && slots.morning === 'morning' && slots.day === 'day' && slots.evening === 'evening' && slots.night === 'night' && slots.monday === 'monday' && slots.friday === 'friday' && slots.weekend === 'weekend' && slots.wednesday === 'other', slots)
    expect('dialogue: weather picks snow/rain/cold/hot phrases from the brief (variants without repeats)', /Слушай, сегодня холодно/.test(unit.snow?.text || '') && unit.snow.category === 'weather' && /зонтик/i.test(unit.rain?.text || '') && unit.rain.subcategory === 'rain' && unit.cold.subcategory === 'cold' && unit.hot.subcategory === 'hot' && unit.repeatA && unit.repeatB && unit.repeatA.id !== unit.repeatB.id, { snow: unit.snow, rain: unit.rain, cold: unit.cold, hot: unit.hot, repeatA: unit.repeatA?.id, repeatB: unit.repeatB?.id })
    expect('dialogue: returning visitor with history gets returning/action lines and never repeats music-not-heard twice', (unit.seenCats.returning || 0) > 0 && (unit.seenCats.action || 0) > 0 && (unit.seenCats.time || 0) > 0 && unit.returningLong > 0 && unit.afterHistory.seenMessages.filter((id) => id === 'action:music-not-heard').length <= 1, { seenCats: unit.seenCats, returningLong: unit.returningLong, seen: unit.afterHistory.seenMessages })
    expect('dialogue: after-music/after-game reactions are one-off, saved and not repeated', unit.actionAfter?.id === 'after:game' && unit.actionAfterAgain === null && unit.actionAfter?.category === 'after-action', { first: unit.actionAfter, second: unit.actionAfterAgain })
    expect('memory/dialogue test has zero console errors', errors.length === 0, errors)
  })

  const setupSoundCloud = async (page, opts = {}) => {
    const readyDelay = opts.readyDelay ?? 20
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=', 'base64')
    await page.route('**/music-config.js', (route) => route.fulfill({
      contentType: 'application/javascript',
      body: `window.MUSIC_CONFIG = { provider: 'soundcloud', soundcloudPlaylistUrl: 'https://soundcloud.com/demo/sets/user-playlist' };`,
    }))
    await page.route('https://i1.sndcdn.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: png }))
    await page.route(/^https:\/\/soundcloud\.com\/oembed/, (route) => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ title: 'Плейлист', author_name: 'Автор', thumbnail_url: 'https://i1.sndcdn.com/artworks-cover-t500x500.jpg' }) }))
    await page.route(/^https:\/\/w\.soundcloud\.com\/player\//, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>SC stub</title>' }))
    await page.addInitScript(({ delay }) => {
      const fixture = [
        { id: 101, title: 'Северный ветер', user: { username: 'Первый артист' }, artwork_url: 'https://i1.sndcdn.com/artworks-one-large.jpg', duration: 180000, permalink_url: 'https://soundcloud.com/demo/one' },
        { id: 102, title: 'Тихий вечер', user: { username: 'Второй артист' }, artwork_url: null, duration: 210000, permalink_url: 'https://soundcloud.com/demo/two' },
        { id: 103, title: 'Третий трек', user: { username: 'Третий артист' }, artwork_url: null, duration: 150000, permalink_url: 'https://soundcloud.com/demo/three' },
      ]
      const listeners = {}
      const st = { sounds: fixture, current: 0, position: 0, playing: false, volume: 72 }
      const emit = (name, data) => { for (const cb of listeners[name] || []) { try { cb(data) } catch (err) { window.__scErrors = (window.__scErrors || []).concat(String(err)) } } }
      const widget = {
        bind(name, cb) { (listeners[name] = listeners[name] || []).push(cb) },
        play() { st.playing = true; emit('PLAY') },
        pause() { st.playing = false; emit('PAUSE') },
        next() { st.current = (st.current + 1) % st.sounds.length; st.position = 0; st.playing = true; emit('PLAY') },
        prev() { st.current = (st.current - 1 + st.sounds.length) % st.sounds.length; st.position = 0; st.playing = true; emit('PLAY') },
        skip(i) { if (i >= 0 && i < st.sounds.length) { st.current = i; st.position = 0; st.playing = true; emit('PLAY') } },
        seekTo(ms) { st.position = Math.max(0, Math.min(st.sounds[st.current].duration - 100, Number(ms) || 0)); emit('PLAY_PROGRESS', { currentPosition: st.position }) },
        setVolume(v) { st.volume = Number(v); window.__scVolume = st.volume },
        getSounds(cb) { setTimeout(() => cb(st.sounds), 0) },
        getCurrentSound(cb) { setTimeout(() => cb(st.sounds[st.current]), 0) },
        getCurrentSoundIndex(cb) { setTimeout(() => cb(st.current), 0) },
        getDuration(cb) { setTimeout(() => cb(st.sounds[st.current].duration), 0) },
        getPosition(cb) { setTimeout(() => cb(st.position), 0) },
        getVolume(cb) { setTimeout(() => cb(st.volume), 0) },
        isPaused(cb) { setTimeout(() => cb(!st.playing), 0) },
      }
      function SCWidget() { setTimeout(() => emit('READY'), delay); return widget }
      SCWidget.Events = { READY: 'READY', PLAY: 'PLAY', PAUSE: 'PAUSE', PLAY_PROGRESS: 'PLAY_PROGRESS', FINISH: 'FINISH', ERROR: 'ERROR' }
      window.SC = { Widget: SCWidget }
      window.__scStub = { state: st, listeners }
      setInterval(() => {
        if (!st.playing) return
        st.position += 200
        if (st.position >= st.sounds[st.current].duration) { st.position = 0; st.current = (st.current + 1) % st.sounds.length; emit('PLAY') }
        emit('PLAY_PROGRESS', { currentPosition: st.position })
      }, 200)
    }, { delay: readyDelay })
  }

  // MUSIC app: one clean SoundCloud player, mini loader, no SoundCloud/synth text.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    await setupSoundCloud(page, { readyDelay: 700 })
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(450)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 10000 })
    await page.waitForTimeout(650)
    await page.locator('[data-app="music"] .phone-app__tile').tap()
    await page.waitForSelector('.phone-music-app.is-open', { timeout: 4000 })
    await page.waitForSelector('[data-music-loading]', { timeout: 1500 })
    const loading = await page.evaluate(() => ({
      spinner: !!document.querySelector('[data-music-loading] .music-spinner'),
      status: document.querySelector('.music-app')?.getAttribute('data-status'),
      statusText: document.querySelector('.music-app__status')?.textContent?.trim() || '',
      title: document.querySelector('.music-app__title')?.textContent?.trim() || '',
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }))
    expect('music: opening shows a mini loader while the playlist connects (no extra text)', loading.spinner && loading.status === 'loading' && /загрузка/i.test(loading.statusText) && loading.title === 'MUSIC' && !loading.overflow, loading)
    await page.waitForFunction(() => window.__vitaliMusic?.debug()?.soundcloud?.ready === true, null, { timeout: 5000 })
    await page.waitForTimeout(450)
    const opened = await page.evaluate(() => ({
      status: document.querySelector('.music-app')?.getAttribute('data-status'),
      title: document.querySelector('.music-track__title')?.textContent?.trim(),
      artist: document.querySelector('.music-track__artist')?.textContent?.trim(),
      text: document.querySelector('.music-app')?.innerText.replace(/\s+/g, ' ').trim() || '',
      cover: document.querySelector('.music-cover__img')?.getAttribute('src') || '',
      coverLoaded: (() => { const i = document.querySelector('.music-cover__img'); return !!i && i.complete && i.naturalWidth > 0 })(),
      playlists: document.querySelectorAll('.music-playlist').length,
      queue: document.querySelectorAll('.music-queue__item').length,
      tabs: document.querySelectorAll('.music-source').length,
      sourceBlocks: document.querySelectorAll('.music-sc-source, .music-sc-link, .music-playlists__desc').length,
      loader: !!document.querySelector('[data-music-loading]'),
      gradients: [...document.querySelectorAll('.music-app, .music-app *')].filter((el) => /gradient/.test(getComputedStyle(el).backgroundImage)).length,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }))
    expect('music: player shows only cover, track, artist, progress, transport and volume (no SoundCloud/playlist/source/queue text)', opened.status === 'paused' && opened.title === 'Северный ветер' && opened.artist === 'Первый артист' && opened.cover.includes('artworks-one-t500x500.jpg') && opened.coverLoaded && opened.playlists === 0 && opened.queue === 0 && opened.tabs === 0 && opened.sourceBlocks === 0 && !opened.loader && !/soundcloud|мой плейлист|виталик|встроен|плейлист|dev community/i.test(opened.text) && opened.gradients === 0 && !opened.overflow, opened)
    const btn = await page.evaluate(() => ({ play: document.querySelector('.music-btn--play')?.getAttribute('aria-label'), prev: document.querySelector('.music-btn--skip')?.getAttribute('aria-label'), ranges: [...document.querySelectorAll('.music-range')].map((i) => i.getAttribute('aria-label')), eq: document.querySelectorAll('.music-eq i').length }))
    expect('music: transport has prev/play/next, seek and volume controls and the equalizer', btn.play === 'Воспроизвести' && btn.prev === 'Предыдущий трек' && btn.ranges.join('|') === 'Позиция трека|Громкость' && btn.eq === 7, btn)
    await screenshot(page, 'phone-music-clean')
    await page.locator('.music-app .music-btn--play').tap()
    await page.waitForFunction(() => document.querySelector('.music-app')?.getAttribute('data-status') === 'playing', null, { timeout: 4000 })
    await page.waitForTimeout(850)
    const playing = await page.evaluate(() => ({ status: document.querySelector('.music-app')?.getAttribute('data-status'), pressed: document.querySelector('.music-btn--play')?.getAttribute('aria-pressed'), label: document.querySelector('.music-btn--play')?.getAttribute('aria-label'), time: window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0, isPlaying: window.__vitaliMusic?.getState()?.soundcloud?.isPlaying, eq: getComputedStyle(document.querySelector('.music-eq i')).animationName, debug: window.__vitaliMusic?.debug() }))
    expect('music: Play starts the widget, time advances, equalizer animates and status flips to Пауза', playing.status === 'playing' && playing.pressed === 'true' && playing.label === 'Пауза' && playing.isPlaying === true && playing.time > 0.35 && playing.eq === 'music-eq-bounce' && playing.debug?.contextsCreated === 0 && playing.debug?.soundcloud?.widgetInstances === 1, playing)
    await page.locator('.music-range--seek').fill('300')
    await page.waitForTimeout(450)
    await page.locator('.music-range--volume').fill('35')
    await page.waitForTimeout(150)
    const av = await page.evaluate(() => ({ time: window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0, duration: window.__vitaliMusic?.getState()?.soundcloud?.duration || 0, volume: window.__vitaliMusic?.getState()?.volume || 0, stubVolume: window.__scVolume, volumeLabel: document.querySelector('.music-volume .music-range--volume')?.value }))
    expect('music: seek and volume sliders control the SoundCloud widget (flat custom rails)', Math.abs(av.time - av.duration * 0.3) < 7 && Math.abs(av.volume - 0.35) < 0.001 && Math.abs((av.stubVolume || 0) - 35) <= 1 && av.volumeLabel === '35', av)
    await page.locator('.music-btn--skip').nth(1).tap()
    await page.waitForFunction(() => document.querySelector('.music-app')?.getAttribute('data-track') === '102', null, { timeout: 4000 })
    await page.waitForTimeout(250)
    const next = await page.evaluate(() => ({ title: document.querySelector('.music-track__title')?.textContent?.trim(), artist: document.querySelector('.music-track__artist')?.textContent?.trim(), cover: document.querySelector('.music-cover__img')?.getAttribute('src') || '', duration: document.querySelector('.music-seek [data-duration]')?.textContent?.trim() }))
    expect('music: next switches track, artist, artwork fallback and duration', next.title === 'Тихий вечер' && next.artist === 'Второй артист' && next.cover.includes('artworks-cover-t500x500.jpg') && next.duration === '3:30', next)
    await page.locator('.music-app .music-btn--play').tap()
    await page.waitForFunction(() => window.__vitaliMusic?.getState()?.soundcloud?.isPlaying === false, null, { timeout: 3000 })
    // Let the widget's async getPosition callback settle before sampling the frozen time.
    await page.waitForTimeout(120)
    const paused = await page.evaluate(() => ({ status: document.querySelector('.music-app')?.getAttribute('data-status'), label: document.querySelector('.music-btn--play')?.getAttribute('aria-label'), pulse: getComputedStyle(document.querySelector('.music-eq i')).animationName, time: window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0 }))
    await page.waitForTimeout(400)
    const still = await page.evaluate(() => window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0)
    expect('music: Pause freezes time and the equalizer', paused.status === 'paused' && paused.label === 'Воспроизвести' && paused.pulse === 'none' && Math.abs(still - paused.time) < 0.03, { paused, still })
    await page.locator('.music-app .music-btn--play').tap()
    await page.waitForFunction(() => document.querySelector('.music-app')?.getAttribute('data-status') === 'playing', null, { timeout: 3000 })
    await page.locator('.music-app__back').tap()
    await page.waitForFunction(() => !document.querySelector('.music-app'), null, { timeout: 3000 })
    await page.waitForTimeout(450)
    const onPhoneHome = await page.evaluate(() => ({ widget: !!document.querySelector('.now-playing') || !!document.querySelector('.phone-home__now'), apps: [...document.querySelectorAll('.phone-app__label')].map((e) => e.textContent.trim()) }))
    expect('music: closing the app keeps playing and puts no widget on the phone home (6 apps)', onPhoneHome.widget === false && onPhoneHome.apps.join('|') === 'Багмен|Космобаг|Кодерия|Чат|MUSIC|DEV FEED', onPhoneHome)
    await page.locator('[data-app="music"] .phone-app__tile').tap()
    await page.waitForSelector('.phone-music-app.is-open', { timeout: 4000 })
    await page.waitForTimeout(450)
    const reopened = await page.evaluate(() => ({ title: document.querySelector('.music-track__title')?.textContent?.trim(), status: document.querySelector('.music-app')?.getAttribute('data-status'), widgetInstances: window.__vitaliMusic?.debug()?.soundcloud?.widgetInstances, iframes: document.querySelectorAll('.sc-player-frame').length }))
    expect('music: reopening reuses the same widget and keeps the selected track playing', reopened.title === 'Тихий вечер' && reopened.status === 'playing' && reopened.widgetInstances === 1 && reopened.iframes === 1, reopened)
    await expectNoOverflow(page, 'music app', 390)
    expect('music app test has zero console errors', errors.length === 0, errors)
  })

  // MUSIC offline: unavailable API → «Нет сети» + retry.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    await page.route('**/music-config.js', (route) => route.fulfill({ contentType: 'application/javascript', body: `window.MUSIC_CONFIG = { provider: 'soundcloud', soundcloudPlaylistUrl: 'https://soundcloud.com/demo/sets/user-playlist' };` }))
    // Offline fixture: block any SoundCloud host traffic (API, oEmbed, iframe)
    // so the test never depends on the network — only the broken API is served.
    await page.route(/^https:\/\/soundcloud\.com\//, (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }))
    await page.route(/^https:\/\/w\.soundcloud\.com\//, (route) => route.fulfill({ status: 503, contentType: 'text/html', body: '<!doctype html><title>offline</title>' }))
    await page.route('**/w.soundcloud.com/player/api.js', (route) => route.fulfill({ contentType: 'application/javascript', body: 'window.SC = {};' }))
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(450)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 10000 })
    await page.waitForTimeout(650)
    await page.locator('[data-app="music"] .phone-app__tile').tap()
    await page.waitForSelector('.phone-music-app.is-open', { timeout: 4000 })
    await page.waitForSelector('[data-music-offline]', { timeout: 4000 })
    const offline = await page.evaluate(() => ({ status: document.querySelector('.music-app')?.getAttribute('data-status'), text: document.querySelector('[data-music-offline]')?.textContent?.replace(/\s+/g, ' ').trim(), retry: !!document.querySelector('[data-music-retry]'), spinner: !!document.querySelector('.music-spinner'), overflow: document.documentElement.scrollWidth > innerWidth + 1 }))
    expect('music: unavailable music shows «Нет сети» with retry and no clutter', offline.status === 'error' && /Нет сети/.test(offline.text || '') && offline.retry && !offline.spinner && !offline.overflow, offline)
    await screenshot(page, 'phone-music-offline')
    expect('music offline test has zero console errors', errors.length === 0, errors)
  })

  // Main-screen music player widget: flat white glass card with cover, title,
  // seek + times, shuffle / prev / play-pause / next / repeat and stop; draggable
  // anywhere on screen (pointer/touch, clamped, position remembered) and adapted
  // to mobile. Pausing keeps it (play resumes); stop removes it.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    await setupSoundCloud(page)
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(550)
    const initial = await page.evaluate(() => ({ widget: !!document.querySelector('[data-main-player]'), overflow: document.documentElement.scrollWidth > innerWidth + 1 }))
    expect('main player: hidden on the main screen until music starts', initial.widget === false && !initial.overflow, initial)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 10000 })
    await page.waitForTimeout(650)
    await page.locator('[data-app="music"] .phone-app__tile').tap()
    await page.waitForSelector('.phone-music-app.is-open', { timeout: 4000 })
    await page.waitForFunction(() => window.__vitaliMusic?.debug()?.soundcloud?.ready === true, null, { timeout: 5000 })
    await page.waitForTimeout(300)
    await page.locator('.music-app .music-btn--play').tap()
    await page.waitForFunction(() => document.querySelector('.music-app')?.getAttribute('data-status') === 'playing', null, { timeout: 4000 })
    await page.waitForTimeout(750)
    expect('main player: stays hidden while the phone menu is open', await page.evaluate(() => !document.querySelector('[data-main-player]') && !document.querySelector('.phone-home__now')), await page.evaluate(() => ({ main: !!document.querySelector('[data-main-player]'), phone: !!document.querySelector('.phone-home__now') })))
    await page.locator('.music-app__back').tap()
    await page.waitForFunction(() => !document.querySelector('.music-app'), null, { timeout: 3000 })
    await page.waitForTimeout(350)
    expect('main player: no widget on the phone home screen', await page.evaluate(() => !document.querySelector('.phone-home__now') && !document.querySelector('.now-playing') && !document.querySelector('[data-main-player]')), await page.evaluate(() => document.querySelector('.phone-home')?.innerText || ''))
    await page.locator('.phone-home__back').tap()
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.phoneDive === 'idle' && document.getElementById('stage')?.dataset.state === 'idle', null, { timeout: 6000 })
    await page.waitForSelector('[data-main-player]', { timeout: 3000 })
    await page.waitForTimeout(600)
    const widget = await page.evaluate(() => {
      const root = document.querySelector('[data-main-player]')
      const surface = root?.querySelector('.main-player__surface')
      const cs = surface ? getComputedStyle(surface) : null
      const r = root?.getBoundingClientRect()
      const art = root?.querySelector('.main-player__cover img')
      const gradients = []
      for (const el of [root, ...root.querySelectorAll('*')].filter(Boolean)) {
        for (const pseudo of [null, '::before', '::after']) {
          const style = getComputedStyle(el, pseudo)
          if (/gradient/.test(style.backgroundImage)) gradients.push(`${el.className || el.tagName}${pseudo || ''}`)
        }
      }
      const orb = document.querySelector('.mascot-orb')?.getBoundingClientRect()
      return {
        title: root?.querySelector('.main-player__title')?.textContent?.trim(),
        artist: root?.querySelector('.main-player__artist')?.textContent?.trim(),
        art: art?.getAttribute('src') || '',
        artLoaded: !!art && art.complete && art.naturalWidth > 0,
        buttons: [...(root?.querySelectorAll('.main-player__btn') || [])].map((b) => b.getAttribute('aria-label')),
        shufflePressed: root?.querySelector('.main-player__btn--shuffle')?.getAttribute('aria-pressed'),
        repeatPressed: root?.querySelector('.main-player__btn--repeat')?.getAttribute('aria-pressed'),
        stopLabel: root?.querySelector('.main-player__stop')?.getAttribute('aria-label'),
        stopTitle: root?.querySelector('.main-player__stop')?.getAttribute('title'),
        ranges: [...(root?.querySelectorAll('.main-player__range') || [])].map((i) => i.getAttribute('aria-label')),
        rangeCount: root?.querySelectorAll('input[type="range"]').length ?? 0,
        times: [...(root?.querySelectorAll('.main-player__time') || [])].map((t) => t.textContent?.trim()),
        coverH: Math.round(root?.querySelector('.main-player__cover')?.getBoundingClientRect().height || 0),
        backdrop: cs?.backdropFilter || cs?.webkitBackdropFilter || '',
        bgImage: cs?.backgroundImage || '',
        bgColor: cs?.backgroundColor || '',
        border: cs?.borderTopWidth || '',
        radius: cs?.borderRadius || '',
        shadow: cs?.boxShadow || '',
        playing: root?.getAttribute('data-playing'),
        dragging: root?.getAttribute('data-dragging'),
        gradients,
        rect: r?.toJSON(),
        orb: orb?.toJSON(),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      }
    })
    expect('main player: flat white liquid-glass card with cover, title, artist and no CSS gradients', widget.title === 'Северный ветер' && widget.artist === 'Первый артист' && widget.art.includes('artworks-one-t500x500.jpg') && widget.artLoaded && /blur\(/.test(widget.backdrop) && widget.bgImage === 'none' && /^rgba?\(255, 255, 255/.test(widget.bgColor || '') && /saturate/.test(widget.backdrop) && widget.border === '1px' && parseFloat(widget.radius) >= 20 && widget.shadow.length > 10 && widget.gradients.length === 0 && widget.playing === 'true' && widget.dragging === 'false', widget)
    expect('main player: mobile layout fits the 390px screen above contacts, centred and inside viewport', !!widget.rect && widget.rect.width >= 220 && widget.rect.width <= 280 && widget.rect.height >= 220 && widget.rect.height <= 400 && widget.rect.left >= 0 && widget.rect.right <= 390 && widget.rect.top >= 0 && widget.rect.bottom <= 844 && Math.abs((widget.rect.left + widget.rect.right) / 2 - 195) <= 2 && widget.rect.bottom <= (widget.orb?.top || 772) - 8 && widget.coverH >= 100 && !widget.overflow, widget)
    expect('main player: controls are shuffle, prev, play/pause, next, repeat + stop and one seek range with times', widget.buttons.join('|') === 'Перемешать треки|Предыдущий трек|Пауза|Следующий трек|Повтор трека' && widget.stopLabel === 'Остановить музыку' && widget.stopTitle === 'Стоп' && widget.ranges.join('|') === 'Позиция трека' && widget.rangeCount === 1 && widget.times.length === 2 && widget.times.every((t) => /^\d+:\d{2}$/.test(t || '')) && widget.times[1] === '3:00' && widget.shufflePressed === 'false' && widget.repeatPressed === 'false', widget)
    await screenshot(page, 'main-player')

    // Live progress + seek + times.
    const beforeTime = await page.evaluate(() => ({
      time: window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0,
      fill: parseFloat(document.querySelector('.main-player__seek-fill')?.style.width || '0'),
    }))
    await page.waitForTimeout(650)
    const ticking = await page.evaluate((b) => ({
      time: window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0,
      before: b,
      fill: parseFloat(document.querySelector('.main-player__seek-fill')?.style.width || '0'),
      currentLabel: document.querySelector('.main-player__time--current')?.textContent?.trim() || '',
    }), beforeTime)
    expect('main player: progress fill and current time track live playback', ticking.time > ticking.before.time + 0.25 && ticking.fill > ticking.before.fill && /^\d+:\d{2}$/.test(ticking.currentLabel), ticking)
    await page.locator('.main-player__range').fill('500')
    await page.waitForTimeout(450)
    const sought = await page.evaluate(() => ({
      time: window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0,
      duration: window.__vitaliMusic?.getState()?.soundcloud?.duration || 0,
      fill: parseFloat(document.querySelector('.main-player__seek-fill')?.style.width || '0'),
      currentLabel: document.querySelector('.main-player__time--current')?.textContent?.trim() || '',
    }))
    expect('main player: seek range jumps to about 50% and updates fill + label', Math.abs(sought.time - sought.duration * 0.5) < 7 && Math.abs(sought.fill - 50) < 3 && /^1:3\d$/.test(sought.currentLabel), sought)

    // Pause keeps the widget (resume works); play resumes.
    await page.locator('.main-player__btn--play').tap()
    await page.waitForFunction(() => document.querySelector('[data-main-player]')?.getAttribute('data-playing') === 'false', null, { timeout: 4000 })
    await page.waitForTimeout(350)
    const paused = await page.evaluate(() => ({
      visible: !!document.querySelector('[data-main-player]'),
      label: document.querySelector('.main-player__btn--play')?.getAttribute('aria-label'),
      pressed: document.querySelector('.main-player__btn--play')?.getAttribute('aria-pressed'),
      time: window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0,
      stubPlaying: window.__scStub?.state?.playing,
    }))
    expect('main player: pausing keeps the card visible with time preserved and a play button', paused.visible && paused.label === 'Воспроизвести' && paused.pressed === 'false' && paused.time > 5 && paused.stubPlaying === false, paused)
    await screenshot(page, 'main-player-paused')
    await page.locator('.main-player__btn--play').tap()
    await page.waitForFunction(() => document.querySelector('[data-main-player]')?.getAttribute('data-playing') === 'true', null, { timeout: 4000 })
    await page.waitForTimeout(500)
    const resumed = await page.evaluate((pausedTime) => ({
      time: window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0,
      label: document.querySelector('.main-player__btn--play')?.getAttribute('aria-label'),
      stubPlaying: window.__scStub?.state?.playing,
      pausedTime,
    }), paused.time)
    expect('main player: play resumes from the paused position and flips the button back to pause', resumed.label === 'Пауза' && resumed.stubPlaying === true && resumed.time > resumed.pausedTime + 0.2, resumed)

    // Next / previous switch track, artist and cover in place.
    await page.locator('.main-player__btn[aria-label="Следующий трек"]').tap()
    await page.waitForFunction(() => document.querySelector('.main-player__title')?.textContent?.trim() === 'Тихий вечер', null, { timeout: 4000 })
    const next = await page.evaluate(() => ({
      title: document.querySelector('.main-player__title')?.textContent?.trim(),
      artist: document.querySelector('.main-player__artist')?.textContent?.trim(),
      art: document.querySelector('.main-player__cover img')?.getAttribute('src') || '',
      artLoaded: (() => { const art = document.querySelector('.main-player__cover img'); return !!art && art.complete && art.naturalWidth > 0 })(),
    }))
    expect('main player: next switches track, artist and cover in place', next.title === 'Тихий вечер' && next.artist === 'Второй артист' && next.art.includes('artworks-cover-t500x500.jpg') && next.artLoaded, next)
    await page.locator('.main-player__btn[aria-label="Предыдущий трек"]').tap()
    await page.waitForFunction(() => document.querySelector('.main-player__title')?.textContent?.trim() === 'Северный ветер', null, { timeout: 4000 })

    // Shuffle toggle changes next-track selection; repeat toggle loops on FINISH.
    await page.locator('.main-player__btn--shuffle').tap()
    await page.waitForFunction(() => document.querySelector('.main-player__btn--shuffle')?.getAttribute('aria-pressed') === 'true', null, { timeout: 2000 })
    const shuffleOn = await page.evaluate(() => ({ pressed: document.querySelector('.main-player__btn--shuffle')?.getAttribute('aria-pressed'), active: document.querySelector('.main-player__btn--shuffle')?.classList.contains('is-active'), state: window.__vitaliMusic?.getState()?.shuffle }))
    expect('main player: shuffle toggles on with pressed state', shuffleOn.pressed === 'true' && shuffleOn.active && shuffleOn.state === true, shuffleOn)
    await page.locator('.main-player__btn[aria-label="Следующий трек"]').tap()
    await page.waitForFunction(() => { const t = document.querySelector('.main-player__title')?.textContent?.trim(); return t === 'Тихий вечер' || t === 'Третий трек' }, null, { timeout: 4000 })
    const shuffled = await page.evaluate(() => document.querySelector('.main-player__title')?.textContent?.trim())
    expect('main player: shuffle skips to a different track (not the current one)', shuffled === 'Тихий вечер' || shuffled === 'Третий трек', shuffled)
    await page.locator('.main-player__btn--shuffle').tap()
    await page.waitForFunction(() => document.querySelector('.main-player__btn--shuffle')?.getAttribute('aria-pressed') === 'false', null, { timeout: 2000 })
    await page.locator('.main-player__btn--repeat').tap()
    await page.waitForFunction(() => document.querySelector('.main-player__btn--repeat')?.getAttribute('aria-pressed') === 'true', null, { timeout: 2000 })
    const repeatOn = await page.evaluate(() => ({ pressed: document.querySelector('.main-player__btn--repeat')?.getAttribute('aria-pressed'), active: document.querySelector('.main-player__btn--repeat')?.classList.contains('is-active'), state: window.__vitaliMusic?.getState()?.repeat }))
    expect('main player: repeat toggles on with pressed state', repeatOn.pressed === 'true' && repeatOn.active && repeatOn.state === true, repeatOn)
    await page.waitForTimeout(350)
    await page.evaluate(() => { window.__scStub.state.playing = false; (window.__scStub?.listeners?.FINISH || []).forEach((fn) => fn()) })
    await page.waitForTimeout(150)
    const looped = await page.evaluate(() => ({ playing: window.__vitaliMusic?.getState()?.soundcloud?.isPlaying, stubPlaying: window.__scStub?.state?.playing, visible: !!document.querySelector('[data-main-player]'), pressed: document.querySelector('.main-player__btn--play')?.getAttribute('aria-pressed') }))
    expect('main player: with repeat on, FINISH restarts the track and keeps playing', looped.playing === true && looped.stubPlaying === true && looped.visible && looped.pressed === 'true', looped)
    await page.locator('.main-player__btn--repeat').tap()
    await page.waitForFunction(() => document.querySelector('.main-player__btn--repeat')?.getAttribute('aria-pressed') === 'false', null, { timeout: 2000 })
    await page.waitForTimeout(350)
    await page.evaluate(() => { window.__scStub.state.playing = false; (window.__scStub?.listeners?.FINISH || []).forEach((fn) => fn()) })
    await page.waitForTimeout(150)
    const stoppedLoop = await page.evaluate(() => ({ playing: window.__vitaliMusic?.getState()?.soundcloud?.isPlaying, stubPlaying: window.__scStub?.state?.playing, pressed: document.querySelector('.main-player__btn--play')?.getAttribute('aria-pressed') }))
    expect('main player: with repeat off, FINISH pauses instead of looping', stoppedLoop.playing === false && stoppedLoop.stubPlaying === false && stoppedLoop.pressed === 'false', stoppedLoop)
    // Resume so the card stays active for the remaining checks.
    await page.locator('.main-player__btn--play').tap()
    await page.waitForFunction(() => document.querySelector('[data-main-player]')?.getAttribute('data-playing') === 'true', null, { timeout: 4000 })

    // Opening the phone hides the card; closing returns it at the same place.
    const beforePhone = await page.evaluate(() => { const r = document.querySelector('[data-main-player]')?.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top) } })
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 10000 })
    await page.waitForTimeout(350)
    expect('main player: hidden while the phone is open', await page.evaluate(() => !document.querySelector('[data-main-player]')), await page.evaluate(() => !!document.querySelector('[data-main-player]')))
    await page.locator('.phone-home__back').tap()
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.phoneDive === 'idle' && document.getElementById('stage')?.dataset.state === 'idle', null, { timeout: 6000 })
    await page.waitForSelector('[data-main-player]', { timeout: 3000 })
    await page.waitForTimeout(350)
    const afterPhone = await page.evaluate(() => { const r = document.querySelector('[data-main-player]')?.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), visible: !!r } })
    expect('main player: returns after the phone at the same default spot', afterPhone.visible && Math.abs(afterPhone.left - beforePhone.left) <= 1 && Math.abs(afterPhone.top - beforePhone.top) <= 1, { beforePhone, afterPhone })

    // Drag & drop anywhere: pointer drag moves the card, clamps to the viewport, persists.
    const startRect = await page.evaluate(() => document.querySelector('[data-main-player]')?.getBoundingClientRect().toJSON())
    const dragBox = await page.locator('.main-player__title').boundingBox()
    await page.mouse.move(dragBox.x + dragBox.width / 2, dragBox.y + dragBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(dragBox.x + dragBox.width / 2 + 40, dragBox.y + dragBox.height / 2 + 40, { steps: 6 })
    const dragged = await page.evaluate(() => { const el = document.querySelector('[data-main-player]'); const r = el.getBoundingClientRect(); return { drag: el.getAttribute('data-dragging'), x: r.left, y: r.top } })
    await page.mouse.up()
    const dropped = await page.evaluate(() => { const el = document.querySelector('[data-main-player]'); const r = el.getBoundingClientRect(); return { drag: el.getAttribute('data-dragging'), x: r.left, y: r.top, saved: JSON.parse(localStorage.getItem('vitaly-player-widget-pos-v1') || 'null') } })
    expect('main player: dragging moves the card with the pointer and stops on release', dragged.drag === 'true' && dropped.drag === 'false' && Math.abs((dropped.x - startRect.left) - 40) <= 1.5 && Math.abs((dropped.y - startRect.top) - 40) <= 1.5 && dropped.saved && Math.abs(dropped.saved.left - dropped.x) <= 1 && Math.abs(dropped.saved.top - dropped.y) <= 1, { startRect, dragged, dropped })

    // Drag far past the top-left corner: stays inside the viewport with an 8px edge.
    const boxLeft = await page.locator('.main-player__title').boundingBox()
    await page.mouse.move(boxLeft.x + boxLeft.width / 2, boxLeft.y + boxLeft.height / 2)
    await page.mouse.down()
    await page.mouse.move(2, 2, { steps: 5 })
    await page.mouse.up()
    const clampedTopLeft = await page.evaluate(() => { const r = document.querySelector('[data-main-player]').getBoundingClientRect(); return { left: r.left, top: r.top } })
    expect('main player: dragging past top-left clamps to the viewport edge', Math.abs(clampedTopLeft.left - 8) <= 0.6 && Math.abs(clampedTopLeft.top - 8) <= 0.6, clampedTopLeft)

    // Drag far past the bottom-right corner: clamped inside and saved.
    const boxRight = await page.locator('.main-player__title').boundingBox()
    await page.mouse.move(boxRight.x + boxRight.width / 2, boxRight.y + boxRight.height / 2)
    await page.mouse.down()
    await page.mouse.move(388, 842, { steps: 5 })
    await page.mouse.up()
    const clampedBottomRight = await page.evaluate(() => { const el = document.querySelector('[data-main-player]'); const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, saved: JSON.parse(localStorage.getItem('vitaly-player-widget-pos-v1') || 'null'), overflow: document.documentElement.scrollWidth > innerWidth + 1 } })
    expect('main player: dragging past bottom-right clamps on screen (8px margin), saves position, no overflow', Math.abs(clampedBottomRight.right - (390 - 8)) <= 0.6 && Math.abs(clampedBottomRight.bottom - (844 - 8)) <= 0.6 && clampedBottomRight.left >= 8 && clampedBottomRight.top >= 8 && clampedBottomRight.saved && Math.abs(clampedBottomRight.saved.left - clampedBottomRight.left) <= 1 && Math.abs(clampedBottomRight.saved.top - clampedBottomRight.top) <= 1 && !clampedBottomRight.overflow, clampedBottomRight)

    // Stop turns music off, rewinds and removes the widget (still hidden afterwards).
    await page.locator('.main-player__stop').tap()
    await page.waitForFunction(() => !document.querySelector('[data-main-player]'), null, { timeout: 3000 })
    const off = await page.evaluate(() => ({ widget: !!document.querySelector('[data-main-player]'), playing: window.__vitaliMusic?.getState()?.soundcloud?.isPlaying, time: window.__vitaliMusic?.getState()?.soundcloud?.currentTime || 0, stub: window.__scStub?.state?.playing }))
    expect('main player: stop button stops the music, rewinds and removes the card', !off.widget && off.playing === false && off.stub === false && off.time < 0.4, off)
    await page.waitForTimeout(500)
    const staysHidden = await page.evaluate(() => ({ widget: !!document.querySelector('[data-main-player]'), playing: window.__vitaliMusic?.getState()?.soundcloud?.isPlaying }))
    expect('main player: remains hidden after stop', !staysHidden.widget && staysHidden.playing === false, staysHidden)
    await expectNoOverflow(page, 'main screen with music player', 390)
    expect('main player test has zero console errors', errors.length === 0, errors)
  })

  // Desktop: default spot on the right clear of menu/mascot/dock; drag anywhere.
  await withPage({ width: 1440, height: 900 }, async ({ page, errors }) => {
    await setupSoundCloud(page)
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(500)
    await page.locator('.mascot-orb').click()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 10000 })
    await page.waitForTimeout(600)
    await page.locator('[data-app="music"] .phone-app__tile').click()
    await page.waitForSelector('.phone-music-app.is-open', { timeout: 4000 })
    await page.waitForFunction(() => window.__vitaliMusic?.debug()?.soundcloud?.ready === true, null, { timeout: 5000 })
    await page.waitForTimeout(250)
    await page.locator('.music-app .music-btn--play').click()
    await page.waitForFunction(() => document.querySelector('.music-app')?.getAttribute('data-status') === 'playing', null, { timeout: 4000 })
    await page.waitForTimeout(400)
    await page.locator('.music-app__back').click()
    await page.waitForFunction(() => !document.querySelector('.music-app'), null, { timeout: 3000 })
    await page.waitForTimeout(300)
    await page.locator('.phone-home__back').click()
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.phoneDive === 'idle' && document.getElementById('stage')?.dataset.state === 'idle', null, { timeout: 6000 })
    await page.waitForSelector('[data-main-player]', { timeout: 3000 })
    await page.waitForTimeout(600)
    const desktop = await page.evaluate(() => {
      const r = document.querySelector('[data-main-player]').getBoundingClientRect().toJSON()
      const slab = document.querySelector('.portfolio-panel').getBoundingClientRect().toJSON()
      const orb = document.querySelector('.mascot-orb').getBoundingClientRect().toJSON()
      const overlap = (a, b) => !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom)
      return { r, slab, orb, overlapsSlab: overlap(r, slab), overlapsOrb: overlap(r, orb), overflow: document.documentElement.scrollWidth > innerWidth + 1 }
    })
    expect('main player desktop: card sits on the right below the menu, clear of slab/dock, inside the viewport', desktop.r.width >= 250 && desktop.r.width <= 300 && desktop.r.right <= 1440 && desktop.r.bottom <= 900 && desktop.r.left > 720 && !desktop.overlapsSlab && !desktop.overlapsOrb && !desktop.overflow, desktop)
    await screenshot(page, 'main-player-desktop')
    // Drag to the middle of the screen with the mouse.
    const box = await page.locator('.main-player__title').boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(760, 470, { steps: 7 })
    await page.mouse.up()
    const moved = await page.evaluate(() => { const el = document.querySelector('[data-main-player]'); const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, right: r.right, bottom: r.bottom, saved: JSON.parse(localStorage.getItem('vitaly-player-widget-pos-v1') || 'null') } })
    expect('main player desktop: drag & drop moves the card to the cursor anywhere on screen and remembers it', moved.x > 400 && moved.x < 1000 && moved.y > 200 && moved.y < 700 && moved.right <= 1440 && moved.bottom <= 900 && moved.saved && Math.abs(moved.saved.left - moved.x) <= 1 && Math.abs(moved.saved.top - moved.y) <= 1, moved)
    // Drag far right: clamps on the desktop viewport too.
    const box2 = await page.locator('.main-player__title').boundingBox()
    await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2)
    await page.mouse.down()
    await page.mouse.move(1430, 300, { steps: 5 })
    await page.mouse.up()
    const clamped = await page.evaluate(() => { const r = document.querySelector('[data-main-player]').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, overflow: document.documentElement.scrollWidth > innerWidth + 1 } })
    expect('main player desktop: right-edge clamp keeps the whole card on screen (8px margin)', Math.abs(clamped.right - (1440 - 8)) <= 0.6 && clamped.left >= 8 && clamped.top >= 8 && !clamped.overflow, clamped)
    expect('main player desktop test has zero console errors', errors.length === 0, errors)
  })

  // Blog section on the main site: only the best readable articles, one article
  // per row (no filters, categories, source names, authors or external links),
  // in-site full-article reader and English → Russian translation.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    let habrCalls = 0
    let devListCalls = 0
    let devArticleCalls = 0
    let hnTopCalls = 0
    let translateCalls = 0
    const translateQueries = []
    await page.route('**/radar-habr.json', (route) => {
      habrCalls++
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [
        { id: 'habr:1', title: 'React 20: что нового', summary: 'Привет, Хабр! Обзор релиза React и новых хуков.', content: 'Обзор релиза React и новых хуков.\n\nВ новой версии ускорили рендер списков и обновили документацию по хукам. Разбираем, что изменилось для повседневной разработки.', author: 'HabrAuthor', publishedAt: '2026-12-20T10:00:00Z', url: 'https://habr.com/ru/articles/1/', tags: ['react', 'frontend'] },
        { id: 'habr:2', title: 'Короткая заметка', summary: 'Без текста.', author: 'HabrAuthor', publishedAt: '2026-12-20T09:00:00Z', url: 'https://habr.com/ru/articles/3/', tags: ['ai'] },
        { id: 'habr:3', title: 'Нейросети в браузере', summary: 'Запускаем LLM локально.', content: 'Запускаем LLM прямо в браузере.\n\nМодель квантуется до нескольких мегабайт и отвечает без сервера — показываем замеры скорости на ноутбуке.', author: 'AI Автор', publishedAt: '2026-12-19T10:00:00Z', url: 'https://habr.com/ru/articles/2/', tags: ['ai'] },
      ] }) })
    })
    await page.route(/^https:\/\/dev\.to\/api\/articles\?/, (route) => {
      devListCalls++
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([
        { id: 11, title: 'TypeScript tips', description: 'Five <b>typed</b> tricks &amp; patterns for large apps', url: 'https://dev.to/u/ts-tips', published_at: '2026-12-21T08:00:00Z', reading_time_minutes: 4, tag_list: 'typescript,webdev', user: { name: 'Dev Author' } },
        { id: 12, title: 'CSS container queries', description: 'Frontend layout without media queries', url: 'https://dev.to/u/css-cq', published_at: '2026-12-17T08:00:00Z', reading_time_minutes: 3, tag_list: 'css,frontend', user: { name: 'CSS Person' } },
        { id: 13, title: 'Duplicate link', description: 'dup', url: 'https://habr.com/ru/articles/1/', published_at: '2026-12-21T08:00:00Z', reading_time_minutes: 2, tag_list: 'react', user: { name: 'Dup' } },
      ]) })
    })
    await page.route(/^https:\/\/dev\.to\/api\/articles\/11$/, (route) => {
      devArticleCalls++
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: 11, body_html: '<p>First paragraph about typed tricks and patterns for large applications.</p><p>Second paragraph with practical examples and benchmarks for big projects.</p>' }) })
    })
    await page.route(/^https:\/\/hacker-news\.firebaseio\.com\/v0\/topstories\.json/, (route) => {
      hnTopCalls++
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([1, 2, 3]) })
    })
    await page.route(/^https:\/\/hacker-news\.firebaseio\.com\/v0\/item\/1\.json/, (route) => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: 1, type: 'story', title: 'Show HN: tiny JS runtime', text: 'A tiny JavaScript runtime written in Rust, with examples and benchmarks.', url: 'https://example.com/runtime', by: 'hnuser', time: 1797800000, score: 120, descendants: 45 }) }))
    await page.route(/^https:\/\/hacker-news\.firebaseio\.com\/v0\/item\/2\.json/, (route) => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: 2, type: 'story', title: 'Ask HN: tools you love', by: 'asker', time: 1797810000, score: 50, descendants: 80 }) }))
    await page.route(/^https:\/\/hacker-news\.firebaseio\.com\/v0\/item\/3\.json/, (route) => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: 3, type: 'comment', deleted: true }) }))
    await page.route(/^https:\/\/api\.mymemory\.translated\.net\/get/, (route) => {
      translateCalls++
      const q = new URL(route.request().url()).searchParams.get('q') || ''
      translateQueries.push(q)
      if (q.includes('tiny JS runtime') || q.includes('Rust')) {
        // Simulated API-level quota warning (HTTP 200, non-200 status inside the payload).
        return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ responseStatus: 429, responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY' } }) })
      }
      const translatedText = q.includes('TypeScript tips') ? 'Приёмы TypeScript'
        : q.includes('Five') ? 'Пять приёмов для больших приложений'
        : q.includes('First paragraph') ? 'Первый абзац о типизированных приёмах для больших приложений.'
        : q.includes('Second paragraph') ? 'Второй абзац с примерами и замерами для крупных проектов.'
        : q.includes('CSS container') ? 'Контейнерные запросы CSS'
        : q.includes('layout') ? 'Вёрстка без медиазапросов'
        : `Перевод: ${q}`
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ responseStatus: 200, responseData: { translatedText } }) })
    })
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(500)
    const menu = await page.evaluate(() => ({ dots: document.querySelectorAll('.portfolio-dot').length, apps: [...document.querySelectorAll('.label')].length }))
    expect('blog: main menu has 5 sections including Блог (no RADAR phone app)', menu.dots === 5, menu)
    await page.locator('.portfolio-dot').nth(4).tap()
    await page.waitForTimeout(950)
    const slide = await page.evaluate(() => {
      const title = document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')
      const panel = document.querySelector('.portfolio-panel')
      const tr = title?.getBoundingClientRect()
      const pr = panel?.getBoundingClientRect()
      return { universe: document.querySelector('.portfolio-ui')?.getAttribute('data-universe'), title: title?.textContent?.trim(), fits: !!tr && !!pr && tr.left >= pr.left + 8 && tr.right <= pr.right - 8, activeDot: [...document.querySelectorAll('.portfolio-dot')].findIndex((d) => d.classList.contains('is-active')), counter: document.querySelector('.portfolio-counter__value')?.textContent?.trim(), glyph: document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .universe-glyph') ? 'present' : '' }
    })
    expect('blog: fifth menu slide is «Блог» with its own universe tint and fitted title (no glyph badge)', slide.universe === 'blog' && slide.title === 'Блог' && slide.fits && slide.activeDot === 4 && slide.counter === '05' && slide.glyph === '', slide)
    await page.locator('.portfolio-panel').tap({ position: { x: 150, y: 90 } })
    await page.waitForSelector('.portfolio-page-layer.is-open.is-settled', { timeout: 6000 })
    await page.waitForFunction(() => window.__vitaliRadar?.debug()?.status === 'ready' && document.querySelectorAll('.blog-card').length === 5, null, { timeout: 8000 })
    await page.waitForTimeout(600)
    const blog = await page.evaluate(() => {
      const layer = document.querySelector('.portfolio-page-layer')
      const pageEl = document.querySelector('.portfolio-page')
      const board = document.querySelector('[data-blog-board]')
      const grid = document.querySelector('.blog-grid')
      const gridRect = grid?.getBoundingClientRect()
      const cards = [...document.querySelectorAll('.blog-card')].map((card) => {
        const r = card.getBoundingClientRect()
        const time = card.querySelector('.blog-card__meta time')
        return {
          id: card.getAttribute('data-blog-item'),
          lang: card.getAttribute('data-lang'),
          translated: card.getAttribute('data-translated'),
          title: card.querySelector('.blog-card__open')?.textContent?.trim(),
          summary: card.querySelector('.blog-card__summary')?.textContent?.trim() || '',
          datetime: time?.getAttribute('datetime') || '',
          date: time?.textContent?.trim() || '',
          read: card.querySelector('.blog-card__read')?.textContent?.trim() || '',
          hasTranslate: !!card.querySelector('[data-blog-translate]'),
          hasCat: !!card.querySelector('.blog-card__cat'),
          links: card.querySelectorAll('a[href]').length,
          actions: [...card.querySelectorAll('.blog-card__actions button')].map((b) => b.textContent?.trim() || ''),
          top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width,
        }
      })
      return {
        section: layer?.getAttribute('data-section'),
        title: document.querySelector('.portfolio-page__title')?.textContent?.trim(),
        pageAnim: pageEl ? getComputedStyle(pageEl).animationName : '',
        glyph: document.querySelector('.universe-glyph--page') ? 'present' : '',
        filters: document.querySelectorAll('.blog-filter, [data-blog-filter]').length,
        refresh: document.querySelectorAll('[data-blog-refresh]').length,
        more: document.querySelectorAll('.blog-more, [data-blog-more]').length,
        cards,
        gridWidth: gridRect?.width || 0,
        links: board?.querySelectorAll('a[href]').length ?? -1,
        mentionsSource: /хабр|habr|dev community|hacker news|dev\.to|news\.ycombinator/i.test(board?.innerText || ''),
        mentionsAuthor: /HabrAuthor|Dev Author|CSS Person|AI Автор/.test(board?.innerText || ''),
        debug: window.__vitaliRadar?.debug(),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      }
    })
    const byId = Object.fromEntries(blog.cards.map((c) => [c.id, c]))
    const sortedIds = blog.cards.map((c) => c.id).slice().sort().join('|')
    expect('blog: opens with the unified page-enter animation, curated to 5 best articles and no filters/categories/refresh/more', blog.section === 'blog' && blog.title === 'Блог' && /page-enter/.test(blog.pageAnim || '') && blog.glyph === '' && blog.filters === 0 && blog.refresh === 0 && blog.more === 0 && sortedIds === 'devto:11|devto:12|habr:1|habr:3|hn:1' && blog.cards.every((c) => c.title && c.summary && c.date && /^\d+ мин чтения$/.test(c.read)), blog)
    const rowsOk = blog.cards.every((c, i) => c.width >= blog.gridWidth - 1 && c.left >= 0 && c.right <= 390 && (i === 0 || c.top >= blog.cards[i - 1].bottom - 1))
    const newestFirst = blog.cards.every((c, i) => i === 0 || Date.parse(blog.cards[i - 1].datetime) >= Date.parse(c.datetime))
    expect('blog: articles are full-width rows — one per line, newest first, readable excerpt on every card', rowsOk && newestFirst && !blog.overflow, { rowsOk, newestFirst, gridWidth: blog.gridWidth, rects: blog.cards.map((c) => ({ id: c.id, top: Math.round(c.top), bottom: Math.round(c.bottom), width: Math.round(c.width) })) })
    expect('blog: reads like own notes — no source badges/names/authors, categories, external links or source attrs', blog.links === 0 && !blog.mentionsSource && !blog.mentionsAuthor && blog.cards.every((c) => c.links === 0 && !c.hasCat), blog)
    expect('blog: cards show clean title + excerpt + reading time; cards translated only when English', byId['habr:1'].title === 'React 20: что нового' && byId['habr:1'].summary === 'Обзор релиза React и новых хуков.' && byId['habr:1'].actions.join('|') === 'Читать' && byId['devto:11'].title === 'TypeScript tips' && byId['devto:11'].summary === 'Five typed tricks & patterns for large apps' && byId['devto:11'].read === '4 мин чтения' && byId['devto:11'].actions.join('|') === 'Перевести|Читать' && byId['hn:1'].title === 'tiny JS runtime' && byId['hn:1'].summary === 'A tiny JavaScript runtime written in Rust, with examples and benchmarks.' && byId['devto:12'].actions.join('|') === 'Перевести|Читать', { habr1: byId['habr:1'], devto11: byId['devto:11'], hn1: byId['hn:1'] })
    expect('blog: English notes are marked EN with a translate action; Russian notes have none', byId['devto:11'].lang === 'en' && byId['devto:11'].hasTranslate && byId['devto:12'].lang === 'en' && byId['devto:12'].hasTranslate && byId['hn:1'].lang === 'en' && byId['hn:1'].hasTranslate && byId['habr:1'].lang === 'ru' && !byId['habr:1'].hasTranslate && byId['habr:3'].lang === 'ru' && !byId['habr:3'].hasTranslate, byId)
    expect('blog: feed sources load once each and results are cached in localStorage', habrCalls === 1 && devListCalls === 1 && hnTopCalls === 1 && blog.debug?.fetches === 1 && blog.debug?.cache === true, { habrCalls, devListCalls, hnTopCalls, debug: blog.debug })
    expect('blog: no horizontal overflow', !blog.overflow, blog.overflow)
    await screenshot(page, 'blog-section')

    // In-site reader: a Russian article opens with its real paragraphs.
    await page.locator('.blog-card[data-blog-item="habr:1"] .blog-card__open').tap()
    await page.waitForSelector('[data-blog-reader]', { timeout: 3000 })
    await page.waitForTimeout(350)
    const readerRu = await page.evaluate(() => {
      const r = document.querySelector('[data-blog-reader]')
      return {
        id: r?.getAttribute('data-blog-article'),
        title: r?.querySelector('.blog-reader__title')?.textContent?.trim(),
        paragraphs: [...(r?.querySelectorAll('.blog-reader__body p') || [])].map((p) => p.textContent?.trim()),
        links: r?.querySelectorAll('a[href]').length ?? -1,
        hasBack: !!r?.querySelector('[data-blog-reader-back]'),
        hasTranslate: !!r?.querySelector('[data-blog-translate]'),
        gridGone: !document.querySelector('.blog-grid'),
        bodyText: r?.innerText || '',
      }
    })
    expect('blog: reader opens a full Russian article in-site with its paragraphs, back button and no external links', readerRu.id === 'habr:1' && readerRu.title === 'React 20: что нового' && readerRu.paragraphs.length === 2 && readerRu.paragraphs[0] === 'Обзор релиза React и новых хуков.' && /ускорили рендер списков/.test(readerRu.paragraphs[1] || '') && readerRu.links === 0 && readerRu.hasBack && !readerRu.hasTranslate && readerRu.gridGone && !/хабр|habr|dev\.to/i.test(readerRu.bodyText), readerRu)
    await screenshot(page, 'blog-reader')
    await page.locator('[data-blog-reader-back]').tap()
    await page.waitForSelector('.blog-grid', { timeout: 3000 })

    // Translation: EN → RU inline, cached, toggles back to the original.
    await page.locator('.blog-card[data-blog-item="devto:11"] [data-blog-translate]').tap()
    await page.waitForFunction(() => document.querySelector('.blog-card[data-blog-item="devto:11"]')?.getAttribute('data-translated') === 'true', null, { timeout: 4000 })
    const translated = await page.evaluate(() => {
      const card = document.querySelector('.blog-card[data-blog-item="devto:11"]')
      const btn = card?.querySelector('[data-blog-translate]')
      return {
        title: card?.querySelector('.blog-card__open')?.textContent?.trim(),
        summary: card?.querySelector('.blog-card__summary')?.textContent?.trim(),
        btn: btn?.textContent?.trim(),
        pressed: btn?.getAttribute('aria-pressed'),
        stored: Object.keys(JSON.parse(localStorage.getItem('vitaly-blog-translations-v1') || '{}')),
      }
    })
    expect('blog: «Перевести» replaces the English title and excerpt with Russian and caches the translation', translated.title === 'Приёмы TypeScript' && translated.summary === 'Пять приёмов для больших приложений' && /Оригинал/.test(translated.btn || '') && translated.pressed === 'true' && translated.stored.includes('TypeScript tips') && translated.stored.includes('Five typed tricks & patterns for large apps') && translateCalls === 2, { translated, translateCalls, translateQueries })
    await screenshot(page, 'blog-translated')
    await page.locator('.blog-card[data-blog-item="devto:11"] [data-blog-translate]').tap()
    await page.waitForFunction(() => document.querySelector('.blog-card[data-blog-item="devto:11"]')?.getAttribute('data-translated') === 'false', null, { timeout: 3000 })
    const restored = await page.evaluate(() => {
      const card = document.querySelector('.blog-card[data-blog-item="devto:11"]')
      return { title: card?.querySelector('.blog-card__open')?.textContent?.trim(), summary: card?.querySelector('.blog-card__summary')?.textContent?.trim(), btn: card?.querySelector('[data-blog-translate]')?.textContent?.trim() }
    })
    expect('blog: toggling back shows the original text instantly without a new request', restored.title === 'TypeScript tips' && restored.summary === 'Five typed tricks & patterns for large apps' && /Перевести/.test(restored.btn || '') && translateCalls === 2, { restored, translateCalls })

    // English article reader loads the full DEV.to body lazily, then translates cached title + paragraphs.
    await page.locator('.blog-card[data-blog-item="devto:11"] .blog-card__open').tap()
    await page.waitForSelector('[data-blog-reader]', { timeout: 3000 })
    await page.waitForFunction(() => document.querySelectorAll('[data-blog-reader] .blog-reader__body p').length === 2, null, { timeout: 4000 })
    const readerEn = await page.evaluate(() => {
      const r = document.querySelector('[data-blog-reader]')
      return {
        title: r?.querySelector('.blog-reader__title')?.textContent?.trim(),
        paragraphs: [...(r?.querySelectorAll('.blog-reader__body p') || [])].map((p) => p.textContent?.trim()),
        hasTranslate: !!r?.querySelector('[data-blog-translate="devto:11"]'),
        cachedArticle: !!JSON.parse(localStorage.getItem('vitaly-blog-articles-v1') || '{}')['devto:11'],
      }
    })
    expect('blog: reader loads the full English article body (2 paragraphs) from the DEV article endpoint and caches it', readerEn.title === 'TypeScript tips' && readerEn.paragraphs.join('|') === 'First paragraph about typed tricks and patterns for large applications.|Second paragraph with practical examples and benchmarks for big projects.' && readerEn.hasTranslate && readerEn.cachedArticle && devArticleCalls === 1, { readerEn, devArticleCalls })
    await page.locator('[data-blog-reader] [data-blog-translate="devto:11"]').tap()
    await page.waitForFunction(() => document.querySelector('.blog-reader__title')?.textContent?.trim() === 'Приёмы TypeScript' && document.querySelector('[data-blog-reader]')?.getAttribute('data-translated') === 'true', null, { timeout: 4000 })
    const readerTranslated = await page.evaluate(() => ({
      title: document.querySelector('.blog-reader__title')?.textContent?.trim(),
      paragraphs: [...document.querySelectorAll('.blog-reader__body p')].map((p) => p.textContent?.trim()),
      btn: document.querySelector('[data-blog-reader] [data-blog-translate="devto:11"]')?.textContent?.trim(),
    }))
    expect('blog: reader translates the cached title/excerpt and each English paragraph to Russian', readerTranslated.title === 'Приёмы TypeScript' && readerTranslated.paragraphs.join(' ') === 'Первый абзац о типизированных приёмах для больших приложений. Второй абзац с примерами и замерами для крупных проектов.' && /Оригинал/.test(readerTranslated.btn || '') && translateCalls === 4, { readerTranslated, translateCalls, translateQueries })
    await screenshot(page, 'blog-reader-translated')
    await page.locator('[data-blog-reader] [data-blog-translate="devto:11"]').tap()
    await page.waitForFunction(() => document.querySelector('.blog-reader__title')?.textContent?.trim() === 'TypeScript tips', null, { timeout: 3000 })
    const readerBack = await page.evaluate(() => ({ paragraphs: [...document.querySelectorAll('.blog-reader__body p')].map((p) => p.textContent?.trim()), btn: document.querySelector('[data-blog-reader] [data-blog-translate="devto:11"]')?.textContent?.trim() }))
    expect('blog: reader can flip back to the original paragraphs instantly without new requests', readerBack.paragraphs.join('|').startsWith('First paragraph about typed tricks') && /Перевести/.test(readerBack.btn || '') && translateCalls === 4, { readerBack, translateCalls })
    await page.locator('[data-blog-reader-back]').tap()
    await page.waitForSelector('.blog-grid', { timeout: 3000 })

    // Reopening the cached article body does not hit the DEV article endpoint again.
    await page.locator('.blog-card[data-blog-item="devto:11"] .blog-card__open').tap()
    await page.waitForFunction(() => document.querySelectorAll('[data-blog-reader] .blog-reader__body p').length === 2, null, { timeout: 3000 })
    expect('blog: cached article body reopens without a second article request', devArticleCalls === 1 && devListCalls === 1, { devArticleCalls, devListCalls })
    await page.locator('[data-blog-reader-back]').tap()
    await page.waitForSelector('.blog-grid', { timeout: 3000 })

    // Translation API warning (200 with non-200 payload status): friendly error, original title kept.
    await page.locator('.blog-card[data-blog-item="hn:1"] [data-blog-translate]').tap()
    await page.waitForFunction(() => !!document.querySelector('.blog-card[data-blog-item="hn:1"] .blog-translate__error'), null, { timeout: 4000 })
    const trError = await page.evaluate(() => {
      const card = document.querySelector('.blog-card[data-blog-item="hn:1"]')
      return { title: card?.querySelector('.blog-card__open')?.textContent?.trim(), translated: card?.getAttribute('data-translated'), error: card?.querySelector('.blog-translate__error')?.textContent?.trim(), btn: card?.querySelector('[data-blog-translate]')?.textContent?.trim(), disabled: card?.querySelector('[data-blog-translate]')?.disabled }
    })
    expect('blog: failed translation keeps the original and shows a retryable message', trError.title === 'tiny JS runtime' && trError.translated === 'false' && /Перевод временно недоступен/.test(trError.error || '') && /Перевести/.test(trError.btn || '') && trError.disabled === false, trError)

    await page.locator('.portfolio-page__back').tap()
    await page.waitForFunction(() => !document.querySelector('.portfolio-page-layer'), null, { timeout: 5000 })
    await expectNoOverflow(page, 'blog section back to menu', 390)
    expect('blog section test has zero console errors', errors.length === 0, errors)
  })

  // DEV FEED: TikTok-style full-screen vertical Shorts feed. Unconfigured state
  // makes no requests; configured state uses YouTube search.list (short videos,
  // #shorts queries, relevance filter), full-bleed swipe feed with custom overlay
  // controls and 6-hour cache.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors, requests }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(450)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 10000 })
    await page.waitForTimeout(650)
    await page.locator('[data-app="devfeed"] .phone-app__tile').tap()
    await page.waitForSelector('.phone-devfeed-app.is-open', { timeout: 4000 })
    await page.waitForTimeout(350)
    const unconfigured = await page.evaluate(() => ({
      status: document.querySelector('.devfeed-app')?.getAttribute('data-status'),
      configured: document.querySelector('.devfeed-app')?.getAttribute('data-configured'),
      heading: document.querySelector('.devfeed-unconfigured h2')?.textContent?.trim(),
      mentionsConfig: /viewer\/feed-config\.js/.test(document.querySelector('.devfeed-unconfigured')?.textContent || ''),
      mentionsKey: /YouTube Data API v3/.test(document.querySelector('.devfeed-unconfigured')?.textContent || ''),
      categoriesNote: /AI Trends/.test(document.querySelector('.devfeed-unconfigured')?.textContent || '') && /AI Experiments/.test(document.querySelector('.devfeed-unconfigured')?.textContent || '') && /Tech News/.test(document.querySelector('.devfeed-unconfigured')?.textContent || '') && /Coding & Development/.test(document.querySelector('.devfeed-unconfigured')?.textContent || ''),
      iframes: document.querySelectorAll('.devfeed-app iframe').length,
      debug: window.__vitaliDevFeed?.debug(),
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }))
    expect('dev feed: without an API key shows a clear «не настроено» state, lists categories and makes no YouTube requests', unconfigured.status === 'unconfigured' && unconfigured.configured === 'false' && unconfigured.heading === 'DEV FEED пока не настроен' && unconfigured.mentionsConfig && unconfigured.mentionsKey && unconfigured.categoriesNote && unconfigured.iframes === 0 && unconfigured.debug?.fetches === 0 && unconfigured.debug?.keyPresent === false && !unconfigured.overflow && !requests.some((r) => /googleapis\.com\/youtube/.test(r.url)), unconfigured)
    await screenshot(page, 'phone-devfeed-unconfigured')
    expect('dev feed unconfigured test has zero console errors', errors.length === 0, errors)
  })

  await withPage({ mobile: true, width: 390, height: 844, dpr: 1 }, async ({ page, errors }) => {
    const ytCalls = []
    await page.route('**/feed-config.js', (route) => route.fulfill({
      contentType: 'application/javascript',
      body: `window.FEED_CONFIG={apiKey:'TEST_YOUTUBE_KEY',regionCode:'BY',relevanceLanguage:'ru',maxResults:6};`,
    }))
    await page.route(/^https:\/\/www\.youtube\.com\/embed\//, (route) => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>YT stub</title><body style="background:#000"><script>
        window.addEventListener('message', function (event) {
          try {
            var data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
            if (data && data.event === 'command' && data.func) {
              parent.postMessage({ __ytCommand: data.func, videoId: location.pathname.split('/').pop() }, '*');
            }
          } catch (e) {}
        });
      </script></body>`,
    }))
    await page.addInitScript(() => {
      window.__ytCommands = []
      window.addEventListener('message', (event) => {
        const data = event.data
        if (data && typeof data === 'object' && data.__ytCommand) {
          window.__ytCommands.push({ cmd: data.__ytCommand, videoId: data.videoId || '' })
        }
      })
      try {
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: async (data) => { window.__shared = data },
        })
      } catch {}
    })
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=', 'base64')
    await page.route(/^https:\/\/i\.ytimg\.com\//, (route) => route.fulfill({ contentType: 'image/png', body: png }))
    await page.route(/^https:\/\/www\.googleapis\.com\/youtube\/v3\/search/, (route) => {
      const url = new URL(route.request().url())
      ytCalls.push({
        q: url.searchParams.get('q'),
        key: url.searchParams.get('key'),
        maxResults: url.searchParams.get('maxResults'),
        type: url.searchParams.get('type'),
        videoEmbeddable: url.searchParams.get('videoEmbeddable'),
        videoDuration: url.searchParams.get('videoDuration'),
      })
      const q = url.searchParams.get('q') || ''
      const base = q.includes('experiment') ? 'exp' : q.includes('news') ? 'news' : q.includes('tutorial') ? 'code' : 'trend'
      const items = [
        { id: { kind: 'youtube#video', videoId: `${base}vid000001` }, snippet: { title: `Видео ${base} 1: <b>обзор</b> &amp; демо`, description: `Описание ${base} первого ролика`, channelTitle: `Канал ${base}`, publishedAt: '2026-12-20T10:00:00Z', thumbnails: { high: { url: 'https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg' } } } },
        { id: { kind: 'youtube#video', videoId: `${base}vid000002` }, snippet: { title: `Видео ${base} 2`, description: 'Второй ролик', channelTitle: 'Канал два', publishedAt: '2026-12-19T10:00:00Z', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/bbbbbbbbbbb/hqdefault.jpg' } } } },
        { id: { kind: 'youtube#video', videoId: `${base}vid000002` }, snippet: { title: 'Дубликат id', description: 'dup', channelTitle: 'Dup', publishedAt: '2026-12-18T10:00:00Z', thumbnails: {} } },
        { id: { kind: 'youtube#video', videoId: `${base}vid000003` }, snippet: { title: `Видео ${base} 3`, description: 'Третий ролик', channelTitle: 'Канал три', publishedAt: '2026-12-18T10:00:00Z', thumbnails: { default: { url: 'https://i.ytimg.com/vi/ccccccccccc/hqdefault.jpg' } } } },
        { id: { kind: 'youtube#video' }, snippet: { title: 'Без id', description: '', channelTitle: 'X', publishedAt: '2026-12-17T10:00:00Z' } },
        { id: { kind: 'youtube#video', videoId: 'dxxxxxxxxxx' }, snippet: { title: 'Private video', channelTitle: 'X', publishedAt: '2026-12-17T10:00:00Z' } },
      ]
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ items }) })
    })
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(450)
    await page.locator('.mascot-orb').tap()
    await page.waitForSelector('.phone-menu-layer.is-settled', { timeout: 10000 })
    await page.waitForTimeout(650)
    await page.locator('[data-app="devfeed"] .phone-app__tile').tap()
    await page.waitForSelector('.phone-devfeed-app.is-open', { timeout: 4000 })
    await page.waitForFunction(() => window.__vitaliDevFeed?.debug()?.status === 'ready' && document.querySelectorAll('[data-devfeed-slide]').length === 3, null, { timeout: 6000 })
    await page.waitForTimeout(700)
    const feed = await page.evaluate(() => {
      const root = document.querySelector('.devfeed-app')
      const stack = document.querySelector('.devfeed-stack')
      const slides = [...document.querySelectorAll('[data-devfeed-slide]')]
      const rectOf = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) } }
      const first = slides[0]
      return {
        status: root?.getAttribute('data-status'),
        configured: root?.getAttribute('data-configured'),
        paused: root?.getAttribute('data-paused'),
        muted: root?.getAttribute('data-muted'),
        cats: [...document.querySelectorAll('.devfeed-cat')].map((b) => ({ id: b.getAttribute('data-devfeed-category'), text: b.textContent?.trim(), active: b.classList.contains('is-active'), pressed: b.getAttribute('aria-pressed') })),
        appRect: rectOf(root),
        stackRect: rectOf(stack),
        navRect: rectOf(document.querySelector('.devfeed-app__nav')),
        infoRect: rectOf(document.querySelector('.devfeed-info')),
        railRect: rectOf(document.querySelector('.devfeed-rail')),
        hasHeading: !!document.querySelector('.devfeed-app__heading'),
        hasBack: !!document.querySelector('.devfeed-app__back[aria-label="Назад в телефон"]'),
        hasRefresh: !!document.querySelector('[data-devfeed-refresh]'),
        slides: slides.map((slide) => {
          const iframe = slide.querySelector('iframe')
          const frameSrc = iframe?.getAttribute('src') || ''
          const link = slide.querySelector('[data-devfeed-link]')
          return {
            id: slide.getAttribute('data-video-id'),
            active: slide.getAttribute('data-active'),
            rect: rectOf(slide),
            playerRect: rectOf(slide.querySelector('.devfeed-player')),
            frameRect: rectOf(iframe),
            iframe: !!iframe,
            src: frameSrc,
            hasPoster: !!slide.querySelector('.devfeed-player__poster'),
            posterImg: !!slide.querySelector('.devfeed-player__poster img'),
            title: slide.querySelector('.devfeed-info__title')?.textContent?.trim(),
            channel: slide.querySelector('.devfeed-info__channel b')?.textContent?.trim(),
            desc: slide.querySelector('.devfeed-info__desc')?.textContent?.trim() || '',
            count: slide.querySelector('.devfeed-info__count')?.textContent?.trim() || '',
            link: link?.getAttribute('href'),
            target: link?.getAttribute('target'),
            linkText: (link?.textContent || '').trim(),
            linkLabel: link?.getAttribute('aria-label'),
            likePressed: slide.querySelector('[data-devfeed-like]')?.getAttribute('aria-pressed'),
            muteLabel: slide.querySelector('[data-devfeed-mute]')?.getAttribute('aria-label'),
            shareLabel: slide.querySelector('[data-devfeed-share]')?.getAttribute('aria-label'),
            tapLabel: slide.querySelector('[data-devfeed-tap]')?.getAttribute('aria-label'),
            hasAvatar: !!slide.querySelector('.devfeed-rail__avatar'),
          }
        }),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      }
    })
    expect('dev feed: short-video search queries YouTube API with videoDuration=short, #shorts and filters duplicates/private/missing ids', ytCalls.length === 1 && ytCalls[0].key === 'TEST_YOUTUBE_KEY' && ytCalls[0].q === 'AI technology trends 2026 #shorts' && ytCalls[0].maxResults === '6' && ytCalls[0].type === 'video' && ytCalls[0].videoEmbeddable === 'true' && ytCalls[0].videoDuration === 'short' && feed.status === 'ready' && feed.configured === 'true' && feed.slides.length === 3 && feed.slides.map((s) => s.id).join('|') === 'trendvid000001|trendvid000002|trendvid000003', { ytCalls, ids: feed.slides.map((s) => s.id) })
    expect('dev feed: TikTok layout — full-bleed 390×844 slide, video fills the screen (no 16:9 player card), no YouTube heading', feed.appRect?.w === 390 && feed.appRect.h >= 840 && feed.stackRect.h >= 840 && feed.slides[0].rect.h >= 840 && feed.slides[0].rect.w === 390 && feed.slides[0].playerRect.x === 0 && feed.slides[0].playerRect.y === 0 && feed.slides[0].playerRect.w === 390 && feed.slides[0].playerRect.h >= 840 && feed.slides[0].frameRect.w === 390 && feed.slides[0].frameRect.h >= 840 && !feed.hasHeading && feed.navRect.h <= 70 && feed.hasBack && feed.hasRefresh && !feed.overflow, { app: feed.appRect, stack: feed.stackRect, slide: feed.slides[0].rect, player: feed.slides[0].playerRect, frame: feed.slides[0].frameRect, hasHeading: feed.hasHeading })
    expect('dev feed: categories are minimal top tabs (AI Trends active); overlay has bottom caption bar and right action rail', feed.cats.map((c) => c.id).join('|') === 'ai-trends|ai-experiments|tech-news|coding' && feed.cats.map((c) => c.text).join('|') === 'AI Trends|AI Experiments|Tech News|Coding & Development' && feed.cats[0].active && feed.cats[0].pressed === 'true' && feed.infoRect.y >= 650 && feed.infoRect.w === 390 && feed.infoRect.bottom === 844 && feed.railRect.x >= 320 && feed.railRect.y < feed.infoRect.y && feed.slides[0].hasAvatar, { cats: feed.cats, info: feed.infoRect, rail: feed.railRect })
    expect('dev feed: active Short is muted autoplay + loop + chrome stripped; next preloads, rest use full-bleed posters', feed.slides[0].active === 'true' && feed.slides[0].iframe && /youtube\.com\/embed\/trendvid000001/.test(feed.slides[0].src) && /autoplay=1&mute=1/.test(feed.slides[0].src) && /loop=1&playlist=trendvid000001/.test(feed.slides[0].src) && /controls=0/.test(feed.slides[0].src) && /playsinline=1/.test(feed.slides[0].src) && feed.slides[1].active === 'false' && feed.slides[1].iframe && /embed\/trendvid000002/.test(feed.slides[1].src) && !/autoplay=1/.test(feed.slides[1].src) && feed.slides[2].active === 'false' && !feed.slides[2].iframe && feed.slides[2].hasPoster && feed.slides[2].posterImg, { active: feed.slides[0].src.slice(0, 180), next: feed.slides[1].src.slice(0, 140) })
    expect('dev feed: overlay shows clean caption/channel/description/count and icon-only actions (like, mute, share, original)', feed.slides[0].title === 'Видео trend 1: обзор & демо' && feed.slides[0].channel === 'Канал trend' && feed.slides[0].desc === 'Описание trend первого ролика' && feed.slides[0].count === '1 / 3' && feed.slides[0].link === 'https://www.youtube.com/watch?v=trendvid000001' && feed.slides[0].target === '_blank' && feed.slides[0].linkText === '' && feed.slides[0].linkLabel === 'Открыть оригинал на YouTube' && feed.slides[0].likePressed === 'false' && feed.slides[0].muteLabel === 'Включить звук' && feed.slides[0].shareLabel === 'Поделиться' && feed.slides[0].tapLabel === 'Пауза' && feed.muted === 'true' && feed.paused === 'false', feed.slides[0])
    await screenshot(page, 'phone-devfeed-configured')

    // Tap-to-pause / play sends YouTube commands and shows the center pause cue.
    await page.locator('[data-devfeed-slide][data-active="true"] [data-devfeed-tap]').tap()
    await page.waitForFunction(() => document.querySelector('.devfeed-app')?.getAttribute('data-paused') === 'true', null, { timeout: 2000 })
    await page.waitForFunction(() => (window.__ytCommands || []).some((c) => c.cmd === 'pauseVideo' && c.videoId === 'trendvid000001'), null, { timeout: 2000 })
    const paused = await page.evaluate(() => ({ paused: document.querySelector('.devfeed-app')?.getAttribute('data-paused'), cue: !!document.querySelector('[data-devfeed-paused]'), label: document.querySelector('[data-devfeed-slide][data-active="true"] [data-devfeed-tap]')?.getAttribute('aria-label'), cmds: window.__ytCommands.map((c) => c.cmd).slice(-4) }))
    expect('dev feed: tap pauses the Short (play cue + pauseVideo command)', paused.paused === 'true' && paused.cue && paused.label === 'Продолжить видео' && paused.cmds.includes('pauseVideo'), paused)
    await page.locator('[data-devfeed-slide][data-active="true"] [data-devfeed-tap]').tap()
    await page.waitForFunction(() => document.querySelector('.devfeed-app')?.getAttribute('data-paused') === 'false', null, { timeout: 2000 })
    await page.waitForFunction(() => (window.__ytCommands || []).some((c) => c.cmd === 'playVideo' && c.videoId === 'trendvid000001'), null, { timeout: 2000 })
    const resumed = await page.evaluate(() => ({ paused: document.querySelector('.devfeed-app')?.getAttribute('data-paused'), cue: !!document.querySelector('[data-devfeed-paused]'), label: document.querySelector('[data-devfeed-slide][data-active="true"] [data-devfeed-tap]')?.getAttribute('aria-label') }))
    expect('dev feed: second tap resumes playback (playVideo command, cue hidden)', resumed.paused === 'false' && !resumed.cue && resumed.label === 'Пауза', resumed)

    // Mute toggle (autoplay starts muted) sends mute/unMute to the player.
    await page.locator('[data-devfeed-slide][data-active="true"] [data-devfeed-mute]').tap()
    await page.waitForFunction(() => document.querySelector('.devfeed-app')?.getAttribute('data-muted') === 'false', null, { timeout: 2000 })
    await page.waitForFunction(() => (window.__ytCommands || []).some((c) => c.cmd === 'unMute'), null, { timeout: 2000 })
    const unmuted = await page.evaluate(() => ({ muted: document.querySelector('.devfeed-app')?.getAttribute('data-muted'), label: document.querySelector('[data-devfeed-slide][data-active="true"] [data-devfeed-mute]')?.getAttribute('aria-label'), pressed: document.querySelector('[data-devfeed-slide][data-active="true"] [data-devfeed-mute]')?.getAttribute('aria-pressed') }))
    expect('dev feed: sound starts muted and the mute button unmutes via unMute command', unmuted.muted === 'false' && unmuted.label === 'Выключить звук' && unmuted.pressed === 'true', unmuted)
    await page.locator('[data-devfeed-slide][data-active="true"] [data-devfeed-mute]').tap()
    await page.waitForFunction(() => document.querySelector('.devfeed-app')?.getAttribute('data-muted') === 'true', null, { timeout: 2000 })

    // Like is persisted locally; share uses the Web Share API (mocked here).
    await page.locator('[data-devfeed-slide][data-active="true"] [data-devfeed-like]').tap()
    await page.waitForFunction(() => document.querySelector('[data-devfeed-slide][data-active="true"] [data-devfeed-like]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 2000 })
    const liked = await page.evaluate(() => ({ pressed: document.querySelector('[data-devfeed-slide][data-active="true"] [data-devfeed-like]')?.getAttribute('aria-pressed'), active: document.querySelector('[data-devfeed-slide][data-active="true"] [data-devfeed-like]')?.classList.contains('is-active'), stored: JSON.parse(localStorage.getItem('vitaly-devfeed-likes-v1') || '[]') }))
    expect('dev feed: like toggles and persists in localStorage', liked.pressed === 'true' && liked.active && liked.stored.includes('trendvid000001'), liked)
    await page.locator('[data-devfeed-slide][data-active="true"] [data-devfeed-share]').tap()
    await page.waitForFunction(() => window.__shared?.url === 'https://www.youtube.com/watch?v=trendvid000001', null, { timeout: 2000 })
    const shared = await page.evaluate(() => ({ title: window.__shared?.title, text: window.__shared?.text, url: window.__shared?.url }))
    expect('dev feed: share passes the title/channel/url to the share sheet', shared.title === 'Видео trend 1: обзор & демо' && /Канал trend/.test(shared.text || '') && shared.url === 'https://www.youtube.com/watch?v=trendvid000001', shared)

    // Vertical swipe/scroll activates the second Short and preloads the third iframe.
    await page.evaluate(() => { const stack = document.querySelector('.devfeed-stack'); stack.scrollTo({ top: stack.clientHeight, behavior: 'instant' }) })
    await page.waitForFunction(() => document.querySelector('[data-devfeed-slide][data-active="true"]')?.getAttribute('data-video-id') === 'trendvid000002', null, { timeout: 2500 })
    await page.waitForTimeout(450)
    const swiped = await page.evaluate(() => ({
      active: document.querySelector('[data-devfeed-slide][data-active="true"]')?.getAttribute('data-video-id'),
      activeIndex: document.querySelector('[data-devfeed-slide][data-active="true"]')?.getAttribute('data-index'),
      iframeIndexes: [...document.querySelectorAll('[data-devfeed-slide] iframe')].map((f) => f.closest('[data-devfeed-slide]')?.getAttribute('data-index')),
      scrollTop: Math.round(document.querySelector('.devfeed-stack')?.scrollTop || 0),
      stackHeight: document.querySelector('.devfeed-stack')?.clientHeight || 0,
      activeSrc: document.querySelector('[data-devfeed-slide][data-active="true"] iframe')?.getAttribute('src') || '',
      activeTitle: document.querySelector('[data-devfeed-slide][data-active="true"] .devfeed-info__title')?.textContent?.trim(),
      paused: document.querySelector('.devfeed-app')?.getAttribute('data-paused'),
    }))
    expect('dev feed: vertical swipe activates the second Short, resets pause and preloads the next iframe', swiped.active === 'trendvid000002' && swiped.activeIndex === '1' && swiped.iframeIndexes.join('|') === '1|2' && swiped.scrollTop > 100 && swiped.scrollTop >= swiped.stackHeight - 2 && /embed\/trendvid000002/.test(swiped.activeSrc) && /autoplay=1&mute=1/.test(swiped.activeSrc) && swiped.activeTitle === 'Видео trend 2' && swiped.paused === 'false', swiped)

    // Category switch queries new Shorts and resets to the first video; switching back reads cache.
    const callsBefore = ytCalls.length
    await page.locator('[data-devfeed-category="tech-news"]').tap()
    await page.waitForFunction(() => window.__vitaliDevFeed?.getState()?.selected === 'tech-news' && window.__vitaliDevFeed?.debug()?.status === 'ready' && document.querySelector('[data-devfeed-slide]')?.getAttribute('data-video-id')?.startsWith('news'), null, { timeout: 6000 })
    await page.waitForTimeout(350)
    const category = await page.evaluate(() => ({
      selected: window.__vitaliDevFeed?.getState()?.selected,
      slides: [...document.querySelectorAll('[data-devfeed-slide]')].map((s) => s.getAttribute('data-video-id')),
      active: document.querySelector('[data-devfeed-slide][data-active="true"]')?.getAttribute('data-index'),
      scrollTop: Math.round(document.querySelector('.devfeed-stack')?.scrollTop || 0),
      activeCat: document.querySelector('.devfeed-cat.is-active')?.getAttribute('data-devfeed-category'),
      debug: window.__vitaliDevFeed?.debug(),
    }))
    const fetchesAfterNews = category.debug?.fetches || 0
    expect('dev feed: choosing Tech News queries that Shorts category and resets the feed to its first video', category.selected === 'tech-news' && ytCalls.length === callsBefore + 1 && ytCalls[ytCalls.length - 1].q === 'tech news this week #shorts' && ytCalls[ytCalls.length - 1].videoDuration === 'short' && category.slides.join('|') === 'newsvid000001|newsvid000002|newsvid000003' && category.active === '0' && category.scrollTop === 0 && category.activeCat === 'tech-news' && fetchesAfterNews === callsBefore + 1 && category.debug?.cache.includes('tech-news'), { category, ytCalls })
    await page.locator('[data-devfeed-category="ai-trends"]').tap()
    await page.waitForFunction(() => window.__vitaliDevFeed?.getState()?.selected === 'ai-trends' && window.__vitaliDevFeed?.getState()?.fromCache === true && document.querySelector('[data-devfeed-slide]')?.getAttribute('data-video-id') === 'trendvid000001', null, { timeout: 4000 })
    const backCache = await page.evaluate((calls) => ({ fetches: window.__vitaliDevFeed?.debug()?.fetches, fromCache: window.__vitaliDevFeed?.getState()?.fromCache, slides: document.querySelectorAll('[data-devfeed-slide]').length }), callsBefore)
    expect('dev feed: returning to a previously loaded category reads the 6-hour cache without spending API quota', backCache.fetches === fetchesAfterNews && ytCalls.length === callsBefore + 1 && backCache.fromCache === true && backCache.slides === 3, { backCache, calls: ytCalls.length })
    await page.locator('[data-devfeed-refresh]').tap()
    await page.waitForFunction((n) => window.__vitaliDevFeed?.debug()?.fetches === n + 1 && window.__vitaliDevFeed?.debug()?.refreshing === false && window.__vitaliDevFeed?.debug()?.status === 'ready', fetchesAfterNews, { timeout: 6000 })
    const refreshed = await page.evaluate(() => ({ fetches: window.__vitaliDevFeed?.debug()?.fetches, fromCache: window.__vitaliDevFeed?.getState()?.fromCache, slides: document.querySelectorAll('[data-devfeed-slide]').length }))
    expect('dev feed: manual refresh forces a fresh Shorts request and rewrites the cache', refreshed.fetches === fetchesAfterNews + 1 && ytCalls.length === callsBefore + 2 && refreshed.fromCache === false && refreshed.slides === 3, { refreshed, calls: ytCalls.length })
    await page.locator('.devfeed-app__back').tap()
    await page.waitForFunction(() => !document.querySelector('.phone-devfeed-app'), null, { timeout: 3000 })
    await page.waitForTimeout(450)
    await page.locator('[data-app="devfeed"] .phone-app__tile').tap()
    await page.waitForSelector('.phone-devfeed-app.is-open', { timeout: 4000 })
    await page.waitForFunction(() => document.querySelectorAll('[data-devfeed-slide]').length === 3, null, { timeout: 4000 })
    const reopenedFeed = await page.evaluate(() => ({ fetches: window.__vitaliDevFeed?.debug()?.fetches, fromCache: window.__vitaliDevFeed?.getState()?.fromCache, slides: document.querySelectorAll('[data-devfeed-slide]').length }))
    expect('dev feed: reopening the app reuses the cached feed without another API request', reopenedFeed.slides === 3 && reopenedFeed.fromCache === true && reopenedFeed.fetches === refreshed.fetches && ytCalls.length === callsBefore + 2, { reopenedFeed, calls: ytCalls.length })
    await expectNoOverflow(page, 'dev feed app', 390)
    expect('dev feed configured test has zero console errors', errors.length === 0, errors)
  })

  await withPage({ width: 1440, height: 900 }, async ({ page, errors }) => {
    const groqRequests = []
    let groqMode = 'sse'
    await chatConfigRoute(page, {
      provider: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'openai/gpt-oss-120b',
      apiKey: 'gsk_test_key',
      proxyUrl: '',
    })
    await page.route(/^https:\/\/api\.groq\.com\//, (route) => {
      const req = route.request()
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CHAT_CORS })
      let body = null
      try { body = req.postDataJSON() } catch {}
      groqRequests.push({ url: req.url(), method: req.method(), headers: req.headers(), body })
      if (groqMode === '429') {
        return route.fulfill({
          status: 429,
          headers: { ...CHAT_CORS, 'content-type': 'application/json' },
          body: JSON.stringify({ error: { message: 'Rate limit reached' } }),
        })
      }
      return route.fulfill({
        status: 200,
        headers: { ...CHAT_CORS, 'content-type': 'text/event-stream; charset=utf-8' },
        body: chatSse,
      })
    })

    await openPhoneChatForTest(page)
    const chatReady = await page.evaluate(() => {
      const status = document.querySelector('.chat-app__status')
      return {
        title: document.querySelector('.chat-app__title')?.textContent?.trim() || '',
        notice: !!document.querySelector('.chat-app__notice'),
        oldWelcome: !!document.querySelector('.chat-app__welcome, .chat-app__icon, .chat-app__hello, .chat-app__copy, .chat-app__suggestion'),
        messages: document.querySelectorAll('.chat-msg').length,
        statusKind: status?.getAttribute('data-status') || '',
        statusText: status?.textContent?.trim() || '',
        fieldDisabled: !!document.querySelector('.chat-app__field')?.disabled,
        placeholder: document.querySelector('.chat-app__field')?.getAttribute('placeholder') || '',
      }
    })
    expect('chat: configured key opens a plain empty chat marked «в сети» (no welcome block, hero or prompt chips)', chatReady.title === 'Чат' && !chatReady.notice && !chatReady.oldWelcome && chatReady.messages === 0 && chatReady.statusKind === 'online' && chatReady.statusText === 'в сети' && !chatReady.fieldDisabled && /Сообщение/.test(chatReady.placeholder), chatReady)
    await screenshot(page, 'phone-chat-ready-desktop')

    await page.locator('.chat-app__field').fill('Кто такой Виталий?')
    const sendReady = await page.evaluate(() => ({
      sendDisabled: !!document.querySelector('.chat-app__send')?.disabled,
      clearDisabled: !!document.querySelector('.chat-app__clear')?.disabled,
    }))
    expect('chat: typing enables send while clear stays disabled until a message exists', !sendReady.sendDisabled && sendReady.clearDisabled, sendReady)
    await page.locator('.chat-app__field').press('Enter')
    await page.waitForSelector('.chat-msg--user', { timeout: 2500 })
    // Typewriter: the reply is revealed gradually with a caret while the status says «печатает…».
    await page.waitForSelector('.chat-msg--assistant .chat-msg__bubble.is-typing', { timeout: 3000 })
    const typingMid = await page.evaluate(() => {
      const bubble = document.querySelector('.chat-msg--assistant .chat-msg__bubble')
      const caret = bubble?.querySelector('.chat-typing-caret')
      const status = document.querySelector('.chat-app__status')
      const avatar = document.querySelector('.chat-msg--assistant .chat-msg__avatar')
      return {
        textLen: bubble?.textContent?.length || 0,
        caret: !!caret,
        caretAnim: caret ? getComputedStyle(caret).animationName : '',
        statusKind: status?.getAttribute('data-status') || '',
        statusText: status?.textContent?.trim() || '',
        avatar: !!avatar,
        avatarLoaded: !!avatar && avatar.complete && avatar.naturalWidth > 0,
      }
    })
    expect('chat: reply is typed out character by character with a caret, avatars beside the assistant and «печатает…» status', typingMid.textLen > 0 && typingMid.textLen < CHAT_REPLY.length && typingMid.caret && typingMid.caretAnim !== 'none' && typingMid.statusKind === 'typing' && typingMid.statusText === 'печатает…' && typingMid.avatar && typingMid.avatarLoaded, typingMid)
    await page.waitForSelector('.chat-msg--assistant .chat-msg__bubble.is-typing', { state: 'detached', timeout: 8000 }).catch(() => {})
    await page.waitForFunction((expected) => {
      const bubble = document.querySelector('.chat-msg--assistant .chat-msg__bubble')
      const status = document.querySelector('.chat-app__status')
      return !!bubble && bubble.textContent === expected && !bubble.classList.contains('is-typing') && !document.querySelector('.chat-typing-caret') && status?.getAttribute('data-status') === 'online'
    }, CHAT_REPLY, { timeout: 10000 })
    const afterSend = await page.evaluate(() => {
      let history = []
      try { history = JSON.parse(localStorage.getItem('vitaly-phone-chat-v1') || '[]') } catch {}
      const body = document.querySelector('.chat-app__body').getBoundingClientRect()
      const bubbles = [...document.querySelectorAll('.chat-msg__bubble')].map((b) => {
        const r = b.getBoundingClientRect()
        return { text: b.textContent || '', role: b.closest('.chat-msg')?.className || '', left: r.left, right: r.right, top: r.top, bottom: r.bottom }
      })
      const status = document.querySelector('.chat-app__status')
      const avatar = document.querySelector('.chat-msg--assistant .chat-msg__avatar')
      const ab = avatar?.getBoundingClientRect()
      const assistantBubble = document.querySelector('.chat-msg--assistant .chat-msg__bubble')?.getBoundingClientRect()
      return {
        user: document.querySelector('.chat-msg--user .chat-msg__bubble')?.textContent || '',
        assistant: document.querySelector('.chat-msg--assistant .chat-msg__bubble')?.textContent || '',
        history: history.map((m) => ({ role: m.role, content: m.content })),
        bubbles, body: body.toJSON(),
        sendDisabled: !!document.querySelector('.chat-app__send')?.disabled,
        fieldValue: document.querySelector('.chat-app__field')?.value,
        typing: !!document.querySelector('.chat-typing, .chat-typing-caret'),
        offline: !!document.querySelector('.chat-app__offline'),
        statusKind: status?.getAttribute('data-status') || '',
        statusText: status?.textContent?.trim() || '',
        avatarCount: document.querySelectorAll('.chat-msg__avatar').length,
        userAvatar: !!document.querySelector('.chat-msg--user .chat-msg__avatar'),
        avatarSrc: avatar?.getAttribute('src') || '',
        avatarLoaded: !!avatar && avatar.complete && avatar.naturalWidth > 0,
        avatarBesideBubble: !!ab && !!assistantBubble && ab.left >= body.left - 1 && ab.right <= assistantBubble.left + 1 && ab.bottom <= assistantBubble.bottom + 4,
        scrollBottomGap: Math.abs(document.querySelector('.chat-app__body').scrollHeight - document.querySelector('.chat-app__body').scrollTop - document.querySelector('.chat-app__body').clientHeight),
      }
    })
    expect('chat: typed reply lands in user/assistant bubbles with the character photo on the side, scrolls and persists history', afterSend.user === 'Кто такой Виталий?' && afterSend.assistant === CHAT_REPLY && afterSend.history.length === 2 && afterSend.history[0].role === 'user' && afterSend.history[0].content === 'Кто такой Виталий?' && afterSend.history[1].role === 'assistant' && afterSend.history[1].content === CHAT_REPLY && afterSend.fieldValue === '' && afterSend.sendDisabled && !afterSend.typing && !afterSend.offline && afterSend.statusKind === 'online' && afterSend.statusText === 'в сети' && afterSend.avatarCount === 1 && !afterSend.userAvatar && /mascot-face/.test(afterSend.avatarSrc) && afterSend.avatarLoaded && afterSend.avatarBesideBubble && afterSend.bubbles.length === 2 && afterSend.bubbles[0].role.includes('user') && afterSend.bubbles[1].role.includes('assistant') && afterSend.bubbles.every((b) => b.left >= afterSend.body.left - 1 && b.right <= afterSend.body.right + 1) && afterSend.scrollBottomGap < 2, afterSend)
    const req = groqRequests[0] || {}
    const reqBody = req.body || {}
    const reqMessages = Array.isArray(reqBody.messages) ? reqBody.messages : []
    const sys = reqMessages.find((m) => m.role === 'system')?.content || ''
    expect('chat: direct mode posts an OpenAI-compatible streaming request with Bearer key, human persona prompt and user message', groqRequests.length === 1 && req.method === 'POST' && req.url === 'https://api.groq.com/openai/v1/chat/completions' && req.headers?.authorization === 'Bearer gsk_test_key' && reqBody.model === 'openai/gpt-oss-120b' && reqBody.stream === true && reqBody.max_completion_tokens === 900 && reqBody.reasoning_effort === 'low' && /Виталий/.test(sys) && /BigFoodMarket/.test(sys) && /Golden Motors/.test(sys) && /не (языковая )?модель/i.test(sys) && /человек/i.test(sys) && /эмодзи|смайлик/i.test(sys) && /пошутить|шути/i.test(sys) && /преувелич/i.test(sys) && /без markdown/i.test(sys) && reqMessages.length === 2 && reqMessages[1].role === 'user' && reqMessages[1].content === 'Кто такой Виталий?', { req, reqMessageCount: reqMessages.length, sysHead: sys.slice(0, 140) })
    await page.waitForTimeout(280)
    await screenshot(page, 'phone-chat-reply-desktop')

    // Close and reopen: conversation comes back from localStorage.
    await page.locator('.chat-app__back').click()
    await page.waitForFunction(() => !document.querySelector('.phone-chat-app'), null, { timeout: 2500 })
    await page.locator('.phone-app--chat').click()
    await page.waitForSelector('.phone-chat-app.is-open', { timeout: 4000 })
    await page.waitForTimeout(620)
    const reopened = await page.evaluate(() => ({
      bubbles: [...document.querySelectorAll('.chat-msg__bubble')].map((b) => b.textContent || ''),
      welcome: !!document.querySelector('.chat-app__welcome'),
      avatars: document.querySelectorAll('.chat-msg__avatar').length,
      statusKind: document.querySelector('.chat-app__status')?.getAttribute('data-status') || '',
    }))
    expect('chat: closing and reopening the app restores the conversation and avatar from localStorage', !reopened.welcome && reopened.bubbles.length === 2 && reopened.bubbles[0] === 'Кто такой Виталий?' && reopened.bubbles[1] === CHAT_REPLY && reopened.avatars === 1 && reopened.statusKind === 'online', reopened)

    // Failure: mark the person as offline («не в сети»), roll back the bubble and restore the text.
    groqMode = '429'
    await page.locator('.chat-app__field').fill('Расскажи ещё')
    await page.locator('.chat-app__send').click()
    await page.waitForFunction(() => !!document.querySelector('.chat-app__offline') && !document.querySelector('.chat-app__send')?.disabled, null, { timeout: 5000 })
    const errored = await page.evaluate(() => ({
      offline: document.querySelector('.chat-app__offline')?.textContent?.trim() || '',
      offlineTitle: document.querySelector('.chat-app__offline')?.getAttribute('title') || '',
      statusKind: document.querySelector('.chat-app__status')?.getAttribute('data-status') || '',
      statusText: document.querySelector('.chat-app__status')?.textContent?.trim() || '',
      bubbles: [...document.querySelectorAll('.chat-msg__bubble')].map((b) => b.textContent || ''),
      avatarCount: document.querySelectorAll('.chat-msg__avatar').length,
      field: document.querySelector('.chat-app__field')?.value || '',
      typing: !!document.querySelector('.chat-typing, .chat-typing-caret, .is-typing'),
      historyLength: (() => { try { return JSON.parse(localStorage.getItem('vitaly-phone-chat-v1') || '[]').length } catch { return -1 } })(),
      clearDisabled: !!document.querySelector('.chat-app__clear')?.disabled,
    }))
    expect('chat: failed reply marks «Пользователь не в сети», rolls back the failed bubble, keeps history and restores the text', /Пользователь не в сети/.test(errored.offline) && /Лимит запросов исчерпан/.test(errored.offlineTitle) && errored.statusKind === 'offline' && errored.statusText === 'не в сети' && errored.bubbles.length === 2 && errored.bubbles[0] === 'Кто такой Виталий?' && errored.bubbles[1] === CHAT_REPLY && errored.avatarCount === 1 && errored.field === 'Расскажи ещё' && !errored.typing && errored.historyLength === 2 && !errored.clearDisabled, errored)
    await screenshot(page, 'phone-chat-offline-desktop')

    // Retry with the restored text once the mock recovers.
    groqMode = 'sse'
    await page.locator('.chat-app__send').click()
    await page.waitForFunction((expected) => {
      const bubbles = [...document.querySelectorAll('.chat-msg--assistant .chat-msg__bubble')]
      const status = document.querySelector('.chat-app__status')
      return bubbles.length === 2 && bubbles[1].textContent === expected && !bubbles[1].classList.contains('is-typing') && !document.querySelector('.chat-app__offline') && status?.getAttribute('data-status') === 'online'
    }, CHAT_REPLY, { timeout: 10000 })
    const recovered = await page.evaluate(() => ({
      offline: !!document.querySelector('.chat-app__offline'),
      statusKind: document.querySelector('.chat-app__status')?.getAttribute('data-status') || '',
      statusText: document.querySelector('.chat-app__status')?.textContent?.trim() || '',
      field: document.querySelector('.chat-app__field')?.value || '',
      bubbles: document.querySelectorAll('.chat-msg').length,
      avatars: document.querySelectorAll('.chat-msg__avatar').length,
      historyLength: (() => { try { return JSON.parse(localStorage.getItem('vitaly-phone-chat-v1') || '[]').length } catch { return -1 } })(),
      sendDisabled: !!document.querySelector('.chat-app__send')?.disabled,
    }))
    expect('chat: pressing send again after going offline recovers, returns «в сети» and finishes the reply', !recovered.offline && recovered.statusKind === 'online' && recovered.statusText === 'в сети' && recovered.field === '' && recovered.bubbles === 4 && recovered.avatars === 2 && recovered.historyLength === 4 && recovered.sendDisabled && groqRequests.length === 3, { ...recovered, requests: groqRequests.length })

    // Clear removes messages + storage and returns to the plain empty chat.
    await page.locator('.chat-app__clear').click()
    await page.waitForFunction(() => !document.querySelector('.chat-msg') && !document.querySelector('.chat-app__offline'), null, { timeout: 2000 })
    const cleared = await page.evaluate(() => ({
      messages: document.querySelectorAll('.chat-msg').length,
      oldWelcome: !!document.querySelector('.chat-app__welcome, .chat-app__hello, .chat-app__copy, .chat-app__suggestion'),
      notice: !!document.querySelector('.chat-app__notice'),
      stored: localStorage.getItem('vitaly-phone-chat-v1'),
      clearDisabled: !!document.querySelector('.chat-app__clear')?.disabled,
      offline: !!document.querySelector('.chat-app__offline'),
      statusKind: document.querySelector('.chat-app__status')?.getAttribute('data-status') || '',
    }))
    expect('chat: Очистить deletes the conversation and storage, leaving the plain empty chat', cleared.messages === 0 && !cleared.oldWelcome && !cleared.notice && cleared.stored === null && cleared.clearDisabled && !cleared.offline && cleared.statusKind === 'online', cleared)
    await expectNoOverflow(page, 'desktop chat', 1440)
    const unexpectedChatErrors = errors.filter((e) => !/429|Too Many Requests|Failed to load resource/i.test(e))
    expect('chat direct-key test has zero unexpected console errors', unexpectedChatErrors.length === 0, unexpectedChatErrors)
  })

  // Mobile chat via proxyUrl: no key in the page, JSON fallback from a proxy.
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    const proxyRequests = []
    const proxyReply = 'Через прокси: Виталий делает интерфейсы на стыке дизайна и кода.'
    await chatConfigRoute(page, {
      provider: 'groq',
      model: 'qwen/qwen3.8-27b',
      proxyUrl: 'https://chat-proxy.example/chat',
    })
    await page.route('https://chat-proxy.example/chat', (route) => {
      const req = route.request()
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CHAT_CORS })
      let body = null
      try { body = req.postDataJSON() } catch {}
      proxyRequests.push({ url: req.url(), method: req.method(), headers: req.headers(), body })
      return route.fulfill({
        status: 200,
        headers: { ...CHAT_CORS, 'content-type': 'application/json' },
        body: JSON.stringify({ choices: [{ message: { role: 'assistant', content: proxyReply } }] }),
      })
    })

    await openPhoneChatForTest(page, true)
    const mobileReady = await page.evaluate(() => {
      const composer = document.querySelector('.chat-app__composer').getBoundingClientRect()
      const body = document.querySelector('.chat-app__body').getBoundingClientRect()
      const status = document.querySelector('.chat-app__status')
      return {
        notice: !!document.querySelector('.chat-app__notice'),
        oldWelcome: !!document.querySelector('.chat-app__welcome, .chat-app__hello, .chat-app__copy, .chat-app__suggestion'),
        oldPrompts: document.querySelectorAll('.chat-app__suggestion').length,
        statusKind: status?.getAttribute('data-status') || '',
        composer: composer.toJSON(), body: body.toJSON(),
        composerInView: composer.left >= 0 && composer.right <= innerWidth && composer.bottom <= innerHeight,
        bodyInView: body.left >= 0 && body.right <= innerWidth && body.top >= 0 && body.bottom <= innerHeight,
      }
    })
    expect('mobile chat: proxy config opens a plain chat in «в сети» with the composer inside the phone viewport', !mobileReady.notice && !mobileReady.oldWelcome && mobileReady.oldPrompts === 0 && mobileReady.statusKind === 'online' && mobileReady.composerInView && mobileReady.bodyInView && mobileReady.body.height > 240, mobileReady)

    await page.locator('.chat-app__field').tap()
    await page.locator('.chat-app__field').fill('Кто такой Виталий?')
    await page.locator('.chat-app__send').tap()
    await page.waitForFunction((expected) => {
      const bubble = document.querySelector('.chat-msg--assistant .chat-msg__bubble')
      const status = document.querySelector('.chat-app__status')
      return !!bubble && bubble.textContent === expected && !bubble.classList.contains('is-typing') && !document.querySelector('.chat-typing, .chat-typing-caret') && status?.getAttribute('data-status') === 'online'
    }, proxyReply, { timeout: 10000 })
    const mobileReply = await page.evaluate(() => {
      const body = document.querySelector('.chat-app__body').getBoundingClientRect()
      const composer = document.querySelector('.chat-app__composer').getBoundingClientRect()
      const bubbles = [...document.querySelectorAll('.chat-msg__bubble')].map((b) => {
        const r = b.getBoundingClientRect()
        return { text: b.textContent || '', role: b.closest('.chat-msg')?.className || '', left: r.left, right: r.right, top: r.top, bottom: r.bottom }
      })
      const avatar = document.querySelector('.chat-msg--assistant .chat-msg__avatar')
      return {
        user: bubbles[0]?.text || '', assistant: bubbles[1]?.text || '', bubbles, body: body.toJSON(), composer: composer.toJSON(),
        stored: (() => { try { return JSON.parse(localStorage.getItem('vitaly-phone-chat-v1') || '[]').length } catch { return -1 } })(),
        sendDisabled: !!document.querySelector('.chat-app__send')?.disabled,
        composerInView: composer.left >= 0 && composer.right <= innerWidth && composer.bottom <= innerHeight,
        avatarCount: document.querySelectorAll('.chat-msg__avatar').length,
        avatarLoaded: !!avatar && avatar.complete && avatar.naturalWidth > 0 && /mascot-face/.test(avatar.getAttribute('src') || ''),
        avatarInView: !!avatar && (() => { const r = avatar.getBoundingClientRect(); return r.left >= body.left - 1 && r.right <= body.right + 1 })(),
        userAvatar: !!document.querySelector('.chat-msg--user .chat-msg__avatar'),
        statusKind: document.querySelector('.chat-app__status')?.getAttribute('data-status') || '',
      }
    })
    expect('mobile chat: sending through the proxy types out the reply beside the character photo inside the phone', mobileReply.user === 'Кто такой Виталий?' && mobileReply.assistant === proxyReply && mobileReply.bubbles.length === 2 && mobileReply.bubbles.every((b) => b.left >= mobileReply.body.left - 1 && b.right <= mobileReply.body.right + 1 && b.top >= mobileReply.body.top - 1) && mobileReply.composerInView && mobileReply.stored === 2 && mobileReply.sendDisabled && mobileReply.avatarCount === 1 && mobileReply.avatarLoaded && mobileReply.avatarInView && !mobileReply.userAvatar && mobileReply.statusKind === 'online', mobileReply)
    await page.waitForTimeout(280)
    await screenshot(page, 'phone-chat-mobile-reply')
    const proxyReq = proxyRequests[0] || {}
    const proxyBody = proxyReq.body || {}
    expect('mobile chat: proxy mode sends no Authorization header and passes the configured model/messages to proxyUrl', proxyRequests.length === 1 && proxyReq.method === 'POST' && proxyReq.url === 'https://chat-proxy.example/chat' && !proxyReq.headers?.authorization && proxyBody.model === 'qwen/qwen3.8-27b' && proxyBody.stream === true && !('reasoning_effort' in proxyBody) && Array.isArray(proxyBody.messages) && proxyBody.messages.length === 2 && proxyBody.messages[1].content === 'Кто такой Виталий?', proxyRequests)
    await expectNoOverflow(page, 'mobile chat', 390)
    expect('mobile chat has zero console errors', errors.length === 0, errors)
  })
}

// ------------------------------------------------------------------ section pages + projects mission
suites.pages = async () => {
  currentSuite = 'pages'
  await withPage({ width: 1440, height: 900 }, async ({ page, errors, failedRequests }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)

    // Non-project sections open as full-screen liquid-glass pages (not by stretching the slab) and close with "назад".
    const sectionContent = { about: { statement: 'дизайн', traits: 3, steps: 0, pills: 0 }, background: { statement: '', traits: 0, steps: 4, pills: 0 }, stack: { statement: '', traits: 0, steps: 0, pills: 9 } }
    for (const [i, id, label] of [[0, 'about', 'о себе'], [2, 'background', 'бэграунд'], [3, 'stack', 'Стэк']]) {
      await page.locator('.portfolio-dot').nth(i).click()
      await page.waitForTimeout(750)
      await page.locator('.portfolio-panel').click({ position: { x: 110, y: 90 } })
      await page.waitForSelector('.portfolio-page-layer.is-open', { timeout: 5000 })
      await page.waitForSelector('.portfolio-page-layer.is-settled', { timeout: 5000 })
      await page.waitForTimeout(350)
      const info = await page.evaluate(() => {
        const layer = document.querySelector('.portfolio-page-layer')
        const layerRect = layer.getBoundingClientRect()
        const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
        const stageEl = document.getElementById('stage')
        return {
          hash: location.hash,
          title: document.querySelector('.portfolio-page__title')?.textContent,
          section: layer.getAttribute('data-section'),
          layer: { left: layerRect.left, top: layerRect.top, right: layerRect.right, bottom: layerRect.bottom, width: layerRect.width, height: layerRect.height },
          panelH: panel.height,
          socialsAway: document.querySelector('.portfolio-socials')?.classList.contains('is-away'),
          socialsInert: document.querySelector('.portfolio-socials')?.inert,
          stageCovered: stageEl.classList.contains('is-page-hidden'),
          stageVisibility: getComputedStyle(stageEl).visibility,
          stageOpacity: getComputedStyle(stageEl).opacity,
          state: stageEl.dataset.state,
          mission: stageEl.dataset.mission || '',
          statement: document.querySelector('.about-statement__line')?.textContent || '',
          traits: document.querySelectorAll('.trait-card').length,
          steps: document.querySelectorAll('.path-step').length,
          pills: document.querySelectorAll('.stack-pill').length,
          body: document.querySelector('.portfolio-page__body')?.textContent || '',
          scroll: (() => { const c = document.querySelector('.portfolio-page__content'); return [c.scrollHeight, c.clientHeight] })(),
        }
      })
      const cc = sectionContent[id]
      expect(`section "${id}": full-screen sheet opens with its title in place of the slab`, info.hash === `#/${id}` && info.title === label && info.section === id && info.layer.width === 1440 && info.layer.height === 900 && info.layer.left === 0 && info.panelH < 400, info)
      expect(`section "${id}": slab is not stretched and the 3D hero is covered`, info.panelH < 400 && info.stageCovered && info.stageVisibility === 'hidden' && +info.stageOpacity < 0.05, info)
      expect(`section "${id}": contacts slide away and become inert`, info.socialsAway && info.socialsInert, info)
      expect(`section "${id}": editorial content is rendered`, (id !== 'about' || (info.statement.includes('дизайн') && info.traits === 3)) && (id !== 'background' || info.steps === 4) && (id !== 'stack' || info.pills >= 9), info)
      expect(`section "${id}": does not enter the projects mission`, info.state === 'idle' && !info.mission, info.state)
      await expectNoOverflow(page, `section ${id} page`, 1440)
      await page.locator('.portfolio-page__back').click()
      await page.waitForFunction(() => !document.querySelector('.portfolio-page-layer'), null, { timeout: 5000 })
      await page.waitForTimeout(300)
      const afterBack = await page.evaluate(() => ({
        open: document.getElementById('portfolio-ui').classList.contains('is-open'),
        layer: !!document.querySelector('.portfolio-page-layer'),
        covered: document.getElementById('stage').classList.contains('is-page-hidden'),
        state: document.getElementById('stage').dataset.state,
      }))
      expect(`section "${id}": back returns to the menu with the mascot visible`, afterBack.open && !afterBack.layer && !afterBack.covered && afterBack.state === 'idle', afterBack)
    }

    // Next-section button switches the page inside the already-open sheet.
    await page.locator('.portfolio-dot').nth(2).click()
    await page.waitForTimeout(750)
    await page.locator('.portfolio-panel').click({ position: { x: 110, y: 90 } })
    await page.waitForSelector('.portfolio-page-layer.is-open.is-settled', { timeout: 5000 })
    await page.waitForTimeout(350)
    await page.locator('.lg-button--next').click()
    const sawSwitching = await page.waitForSelector('.portfolio-page-layer.is-switching-out', { timeout: 1500 }).then(() => true).catch(() => false)
    expect('next-section button starts the liquid page-swap animation', sawSwitching, 'no .is-switching-out phase observed')
    await page.waitForFunction(() => document.querySelector('.portfolio-page-layer')?.getAttribute('data-section') === 'stack', null, { timeout: 4000 })
    await page.waitForTimeout(750)
    const switched = await page.evaluate(() => ({
      section: document.querySelector('.portfolio-page-layer')?.getAttribute('data-section'),
      title: document.querySelector('.portfolio-page__title')?.textContent,
      hash: location.hash,
      covered: document.getElementById('stage').classList.contains('is-page-hidden'),
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      switching: document.querySelector('.portfolio-page-layer')?.classList.contains('is-switching-out') || false,
    }))
    expect('next-section button switches background → stack in place', switched.section === 'stack' && switched.title === 'Стэк' && switched.hash === '#/stack' && switched.covered && switched.scrollWidth <= switched.width + 1 && !switched.switching, switched)
    await page.locator('.portfolio-page__back').click()
    await page.waitForFunction(() => !document.querySelector('.portfolio-page-layer'), null, { timeout: 5000 })
    await page.waitForTimeout(300)

    // Projects page: six always-open glass cards, rope mission disabled, fits one desktop screen.
    await page.locator('.portfolio-dot').nth(1).click()
    await page.waitForTimeout(750)
    await page.locator('.portfolio-panel').click({ position: { x: 110, y: 90 } })
    await page.waitForSelector('.portfolio-page-layer.is-open.is-settled', { timeout: 6000 })
    await page.waitForTimeout(1100)
    await page.waitForFunction(() => [...document.querySelectorAll('.project-card__cover img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 8000 }).catch(() => {})
    const projOpen = await page.evaluate(() => {
      const layer = document.querySelector('.portfolio-page-layer').getBoundingClientRect()
      const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
      const stageEl = document.getElementById('stage')
      const content = document.querySelector('.portfolio-page__content')
      const cards = [...document.querySelectorAll('.project-card')].map((card) => {
        const img = card.querySelector('.project-card__cover img')
        const link = card.querySelector('.project-card__link')
        const title = card.querySelector('.project-card__title')
        const summary = card.querySelector('.project-card__summary')
        const stack = card.querySelector('.project-card__stack')
        const host = card.querySelector('.project-card__host')
        const r = card.getBoundingClientRect()
        return {
          title: title?.textContent || '', tag: card.querySelector('.project-card__tag')?.textContent || '',
          summary: summary?.textContent || '', stack: stack?.textContent || '', host: host?.textContent || '',
          href: link?.getAttribute('href'), rel: link?.getAttribute('rel'), target: link?.getAttribute('target'),
          hrefOk: link?.getAttribute('href')?.startsWith('https://') || false,
          imgOk: !!img && img.complete && img.naturalWidth > 0,
          glassCard: card.classList.contains('glass-card'),
          titleClip: title ? title.scrollWidth - title.clientWidth : 99,
          summaryClip: summary ? summary.scrollHeight - summary.clientHeight : 99,
          stackClip: stack ? stack.scrollHeight - stack.clientHeight : 99,
          hostClip: host ? host.scrollWidth - host.clientWidth : 99,
          box: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) },
        }
      })
      const nextBtn = document.querySelector('.page-next .lg-button--next')
      const nextRect = nextBtn?.getBoundingClientRect()
      return {
        layer: layer.toJSON(), panelH: panel.height,
        stageCovered: stageEl.classList.contains('is-page-hidden'),
        stageVisibility: getComputedStyle(stageEl).visibility,
        state: stageEl.dataset.state, mission: stageEl.dataset.mission || '',
        quoteShown: document.querySelector('.quote')?.classList.contains('show'),
        title: document.querySelector('.portfolio-page__title')?.textContent,
        cards,
        scroll: [content.scrollHeight, content.clientHeight, content.scrollTop],
        nextLabel: nextBtn?.getAttribute('aria-label') || '',
        nextVisible: !!nextRect && nextRect.top >= 0 && nextRect.bottom <= window.innerHeight && nextRect.left >= 0 && nextRect.right <= window.innerWidth,
        linksWithGlass: document.querySelectorAll('.project-card__link[data-glass-ready]').length,
      }
    })
    expect('projects: full-screen sheet, slab not grown, 3D stage stays covered', projOpen.layer.width === 1440 && projOpen.layer.height === 900 && projOpen.panelH < 400 && projOpen.stageCovered && projOpen.stageVisibility === 'hidden' && projOpen.state === 'idle' && !projOpen.mission && projOpen.title === 'Проекты', projOpen)
    expect('projects: rope mission is disabled (no mission state, no speech bubble)', projOpen.state === 'idle' && !projOpen.mission && !projOpen.quoteShown, projOpen)
    expectEq('projects: all 6 always-open cards are listed', projOpen.cards.length, 6)
    expectEq('projects: card titles and order', projOpen.cards.map((c) => c.title).join('|'), 'BigFoodMarket|Golden Motors|Karma Studio|Holly|Hush|Автобус 1')
    expect('projects: all data is visible on every card (no accordion, no clipped text)', projOpen.cards.every((c) => c.glassCard && c.imgOk && c.tag.length > 2 && c.summary.length > 20 && c.stack.length > 5 && c.host.length > 3 && c.titleClip <= 1 && c.summaryClip <= 1 && c.stackClip <= 1 && c.hostClip <= 1), projOpen.cards)
    const expected = [
      { host: 'bigfoodmarket.by', href: 'https://bigfoodmarket.by/' },
      { host: 'vitali-lab.github.io/golden-motors', href: 'https://vitali-lab.github.io/golden-motors/' },
      { host: 'vitali-lab.github.io/karma-studio', href: 'https://vitali-lab.github.io/karma-studio/' },
      { host: 'vitali-lab.github.io/Holly', href: 'https://vitali-lab.github.io/Holly/' },
      { host: 'vitali-lab.github.io/hush-landing', href: 'https://vitali-lab.github.io/hush-landing/ru/' },
      { host: 'avtobus1.ru', href: 'https://avtobus1.ru/' },
    ]
    expect('projects: every card links safely to its live site', projOpen.cards.every((c, i) => c.host === expected[i].host && c.href === expected[i].href && c.rel === 'noopener noreferrer' && c.target === '_blank' && c.hrefOk), projOpen.cards.map((c) => [c.host, c.href]))
    expect('projects: six refractive glass links are ready', projOpen.linksWithGlass === 6, projOpen.linksWithGlass)
    expect('projects: six cards fit one 1440×900 screen without vertical scroll', projOpen.scroll[0] <= projOpen.scroll[1] + 1 && projOpen.scroll[2] === 0, projOpen.scroll)
    expect('projects: next-section button is visible on screen and points to background', projOpen.nextVisible && projOpen.nextLabel === 'Следующий раздел: бэграунд', { nextLabel: projOpen.nextLabel, nextVisible: projOpen.nextVisible })
    await expectNoOverflow(page, 'projects cards page', 1440)
    await screenshot(page, 'projects-cards')

    // Close via "назад": page sheet folds back directly, stage and menu return.
    await page.locator('.portfolio-page__back').click()
    await page.waitForFunction(() => !document.querySelector('.portfolio-page-layer'), null, { timeout: 6000 })
    await page.waitForTimeout(400)
    const returned = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      mission: document.getElementById('stage')?.dataset.mission || '',
      missionClosing: document.getElementById('stage')?.dataset.missionClosing || '',
      outfit: document.getElementById('stage')?.dataset.outfit,
      quote: document.querySelector('.quote')?.classList.contains('show'),
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
      title: document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')?.textContent,
      covered: document.getElementById('stage').classList.contains('is-page-hidden'),
      hash: location.hash,
    }))
    expect('projects: back closes directly to the menu with the mascot visible in jersey', returned.state === 'idle' && !returned.mission && !returned.missionClosing && returned.outfit === 'jersey' && !returned.quote && returned.menuOpen && !returned.covered && returned.hash === '', returned)
    expect('projects: menu is back with a valid slide', returned.menuOpen && ['о себе', 'Проекты', 'бэграунд', 'Стэк', 'Блог'].includes(returned.title), returned)
    expect('pages suite has zero console errors', errors.length === 0, errors)
    expect('pages suite has zero failed requests', failedRequests.length === 0, failedRequests)
  })

  // Mobile projects page: photo → title → description cards, left aligned, dock hidden on the page.
  currentSuite = 'pages'
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    await page.locator('.portfolio-dot').nth(1).click()
    await page.waitForTimeout(750)
    await page.locator('.portfolio-panel').tap({ position: { x: 100, y: 70 } })
    await page.waitForSelector('.portfolio-page-layer.is-open.is-settled', { timeout: 6000 })
    await page.waitForTimeout(900)
    // scroll each card through the viewport so lazy cover images load, ending at the footer
    for (let i = 0; i < 6; i++) {
      await page.locator('.project-card').nth(i).scrollIntoViewIfNeeded()
      await page.waitForTimeout(180)
    }
    await page.evaluate(() => document.querySelector('.portfolio-page__content').scrollTo(0, 99999))
    await page.waitForTimeout(500)
    await page.waitForFunction(() => [...document.querySelectorAll('.project-card__cover img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 8000 }).catch(() => {})
    const mobileOpen = await page.evaluate(() => {
      const stageEl = document.getElementById('stage')
      const content = document.querySelector('.portfolio-page__content')
      const layer = document.querySelector('.portfolio-page-layer').getBoundingClientRect()
      const dock = document.querySelector('.mascot-dock')
      const dockStyle = getComputedStyle(dock)
      const introTitle = document.querySelector('.portfolio-page__title').getBoundingClientRect()
      const introBody = document.querySelector('.portfolio-page__body').getBoundingClientRect()
      const cards = [...document.querySelectorAll('.project-card')].map((card) => {
        const r = card.getBoundingClientRect()
        const cover = card.querySelector('.project-card__cover').getBoundingClientRect()
        const title = card.querySelector('.project-card__title')
        const tr = title.getBoundingClientRect()
        const summary = card.querySelector('.project-card__summary')
        const sr = summary.getBoundingClientRect()
        const stack = card.querySelector('.project-card__stack')
        const str = stack.getBoundingClientRect()
        const foot = card.querySelector('.project-card__foot').getBoundingClientRect()
        const link = card.querySelector('.project-card__link')
        const img = card.querySelector('.project-card__cover img')
        const host = card.querySelector('.project-card__host')
        return {
          title: title.textContent, left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width),
          titleLeft: Math.round(tr.left),
          vertical: cover.bottom <= tr.top + 1 && tr.bottom <= sr.top + 1 && sr.bottom <= str.top + 1 && str.bottom <= foot.top + 1,
          imgOk: !!img && img.complete && img.naturalWidth > 0,
          titleClip: title.scrollWidth - title.clientWidth,
          summaryClip: summary.scrollHeight - summary.clientHeight,
          stackClip: stack.scrollHeight - stack.clientHeight,
          hostClip: host.scrollWidth - host.clientWidth,
          summary: summary.textContent, stack: stack.textContent, host: host.textContent,
          href: link.getAttribute('href'), rel: link.getAttribute('rel'), target: link.getAttribute('target'),
        }
      })
      const nextBtn = document.querySelector('.page-next .lg-button--next').getBoundingClientRect()
      return {
        state: stageEl.dataset.state, mission: stageEl.dataset.mission || '',
        covered: stageEl.classList.contains('is-page-hidden'), visibility: getComputedStyle(stageEl).visibility,
        quote: document.querySelector('.quote')?.classList.contains('show'),
        dockHidden: dockStyle.visibility === 'hidden' || +dockStyle.opacity < 0.05,
        layerLeft: Math.round(layer.left), layerRight: Math.round(layer.right), layerWidth: Math.round(layer.width),
        scroll: [content.scrollHeight, content.clientHeight, Math.round(content.scrollTop)],
        scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, visualWidth: Math.round(window.visualViewport.width),
        introTitleLeft: Math.round(introTitle.left), introBodyLeft: Math.round(introBody.left),
        cards,
        nextVisible: nextBtn.top >= 0 && nextBtn.bottom <= window.innerHeight && nextBtn.left >= 0 && nextBtn.right <= window.innerWidth,
        contentSW: content.scrollWidth, contentCW: content.clientWidth,
      }
    })
    expect('mobile projects: mission stays off and the stage stays hidden behind the sheet', mobileOpen.state === 'idle' && !mobileOpen.mission && mobileOpen.covered && mobileOpen.visibility === 'hidden' && !mobileOpen.quote, mobileOpen)
    expect('mobile projects: floating dock is hidden on section pages', mobileOpen.dockHidden, mobileOpen.dockHidden)
    expect('mobile projects: heading and cards are left aligned with the page grid', mobileOpen.introTitleLeft <= 20 && mobileOpen.introTitleLeft === mobileOpen.introBodyLeft && mobileOpen.cards.every((c) => c.left <= 20 && c.right <= mobileOpen.layerRight + 1 && c.left >= mobileOpen.layerLeft), { titleLeft: mobileOpen.introTitleLeft, cards: mobileOpen.cards.map((c) => [c.left, c.right]) })
    expect('mobile projects: six always-open photo → title → description cards fit the 390px sheet', mobileOpen.cards.length === 6 && mobileOpen.cards.every((c, i, arr) => c.vertical && c.imgOk && c.titleClip <= 1 && c.summaryClip <= 1 && c.stackClip <= 1 && c.hostClip <= 1 && c.summary.length > 20 && c.stack.length > 5 && c.rel === 'noopener noreferrer' && c.target === '_blank' && c.href.startsWith('https://') && (i === 0 || (c.left === arr[0].left && c.width === arr[0].width))), mobileOpen.cards)
    expect('mobile projects: page is scrollable with next section visible at the end', mobileOpen.innerWidth === 390 && mobileOpen.visualWidth === 390 && mobileOpen.scrollWidth <= 391 && mobileOpen.contentSW <= mobileOpen.contentCW + 1 && mobileOpen.scroll[0] > mobileOpen.scroll[1] && mobileOpen.scroll[2] > 0 && mobileOpen.nextVisible && mobileOpen.nextVisible, mobileOpen)
    await expectNoOverflow(page, 'mobile projects page', 390)
    await page.screenshot({ path: `${SHOT_DIR}/qa-projects-mobile.png` }).catch(() => {})
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('.portfolio-page-layer'), null, { timeout: 6000 })
    await page.waitForTimeout(450)
    const afterEscape = await page.evaluate(() => {
      const dock = document.querySelector('.mascot-dock')
      const cs = getComputedStyle(dock)
      return { menuOpen: document.getElementById('portfolio-ui').classList.contains('is-open'), covered: document.getElementById('stage').classList.contains('is-page-hidden'), state: document.getElementById('stage').dataset.state, missionClosing: document.getElementById('stage').dataset.missionClosing || '', dockVisible: cs.visibility === 'visible' && +cs.opacity > 0.9 }
    })
    expect('mobile: Escape closes the page directly back to the menu and returns the dock', afterEscape.menuOpen && !afterEscape.covered && afterEscape.state === 'idle' && !afterEscape.missionClosing && afterEscape.dockVisible, afterEscape)
    expect('mobile pages suite has zero console errors', errors.length === 0, errors)
  })

  // Section heading hand-off: the flying title lands exactly on the page
  // heading / menu slide heading with matching font styling, and the page
  // sheet fades without transforming its text (no jump/jitter on open/close).
  await withPage({ width: 1440, height: 900 }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(550)
    await page.locator('.portfolio-dot').nth(3).click()
    await page.waitForTimeout(900)
    const slideRest = await page.evaluate(() => {
      const el = document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')
      const r = el?.getBoundingClientRect()
      const cs = el ? getComputedStyle(el) : null
      return { title: el?.textContent?.trim(), x: r?.left || 0, y: r?.top || 0, weight: cs?.fontWeight || '', tracking: cs?.letterSpacing || '' }
    })
    await page.locator('.portfolio-panel').click({ position: { x: 600, y: 70 } })
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.portfolio-morph-title') || document.body).visibility === 'visible', null, { timeout: 2500 })
    const openMid = await page.evaluate(() => {
      const morph = document.querySelector('.portfolio-morph-title')
      const ms = morph ? getComputedStyle(morph) : null
      const target = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px/.exec(morph?.style.transform || '')
      const pageEl = document.querySelector('.portfolio-page.is-open')
      const ps = pageEl ? getComputedStyle(pageEl) : null
      return {
        visible: ms?.visibility === 'visible',
        section: morph?.getAttribute('data-section') || '',
        weight: ms?.fontWeight || '',
        tracking: ms?.letterSpacing || '',
        targetX: target ? parseFloat(target[1]) : null,
        targetY: target ? parseFloat(target[2]) : null,
        pageAnim: ps?.animationName || '',
        pageTransform: ps?.transform || '',
      }
    })
    await page.waitForFunction(() => {
      const morph = document.querySelector('.portfolio-morph-title')
      const layer = document.querySelector('.portfolio-page-layer')
      return (!morph || getComputedStyle(morph).visibility === 'hidden') && layer?.classList.contains('is-settled')
    }, null, { timeout: 4000 })
    await page.waitForTimeout(220)
    const opened = await page.evaluate(() => {
      const title = document.querySelector('.portfolio-page__title')
      const r = title?.getBoundingClientRect()
      const ts = title ? getComputedStyle(title) : null
      const morph = document.querySelector('.portfolio-morph-title')
      const pageEl = document.querySelector('.portfolio-page.is-open')
      const ps = pageEl ? getComputedStyle(pageEl) : null
      return { title: title?.textContent?.trim(), x: r?.left || 0, y: r?.top || 0, weight: ts?.fontWeight || '', tracking: ts?.letterSpacing || '', opacity: ts?.opacity || '', morphVisible: morph ? getComputedStyle(morph).visibility : 'hidden', pageTransform: ps?.transform || '' }
    })
    expect('section title open: morph title carries the section style and lands pixel-exactly on the page heading', openMid.visible && openMid.section === 'stack' && openMid.weight === opened.weight && openMid.tracking === opened.tracking && opened.opacity === '1' && opened.morphVisible === 'hidden' && openMid.targetX !== null && Math.abs(openMid.targetX - opened.x) <= 1 && Math.abs(openMid.targetY - opened.y) <= 1, { slideRest, openMid, opened })
    expect('section title open: page sheet uses page-enter fade without transforming its text', /page-enter/.test(openMid.pageAnim) && openMid.pageTransform === 'none' && opened.pageTransform === 'none', { openMid, opened })

    await page.locator('.portfolio-page__back').click()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.portfolio-morph-title') || document.body).visibility === 'visible', null, { timeout: 2500 })
    const closeMid = await page.evaluate(() => {
      const morph = document.querySelector('.portfolio-morph-title')
      const ms = morph ? getComputedStyle(morph) : null
      const target = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px/.exec(morph?.style.transform || '')
      const layer = document.querySelector('.portfolio-page-layer.is-closing')
      const pageEl = layer?.querySelector('.portfolio-page')
      return {
        visible: ms?.visibility === 'visible',
        section: morph?.getAttribute('data-section') || '',
        weight: ms?.fontWeight || '',
        tracking: ms?.letterSpacing || '',
        targetX: target ? parseFloat(target[1]) : null,
        targetY: target ? parseFloat(target[2]) : null,
        closing: !!layer,
        pageTransform: pageEl ? getComputedStyle(pageEl).transform : '',
      }
    })
    await page.waitForFunction(() => !document.querySelector('.portfolio-page-layer') && getComputedStyle(document.querySelector('.portfolio-morph-title') || document.body).visibility === 'hidden', null, { timeout: 4000 })
    await page.waitForTimeout(180)
    const closed = await page.evaluate(() => {
      const el = document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')
      const r = el?.getBoundingClientRect()
      const cs = el ? getComputedStyle(el) : null
      return { title: el?.textContent?.trim(), x: r?.left || 0, y: r?.top || 0, weight: cs?.fontWeight || '', tracking: cs?.letterSpacing || '', visible: el ? getComputedStyle(el).visibility === 'visible' : false }
    })
    expect('section title close: morph title carries the section style and lands pixel-exactly on the menu heading', closeMid.visible && closeMid.section === 'stack' && closeMid.closing && closeMid.weight === closed.weight && closeMid.tracking === closed.tracking && closed.visible && closeMid.targetX !== null && Math.abs(closeMid.targetX - closed.x) <= 1 && Math.abs(closeMid.targetY - closed.y) <= 1 && Math.abs(closed.x - slideRest.x) <= 1 && Math.abs(closed.y - slideRest.y) <= 1, { slideRest, closeMid, closed })
    expect('section title close: closing sheet fades without transforming the text', closeMid.pageTransform === 'none', closeMid)
    expect('section title continuity test has zero console errors', errors.length === 0, errors)
  })
}

// ------------------------------------------------------------------ restored TV scene
suites.tv = async () => {
  currentSuite = 'tv'
  await withPage({ width: 1200, height: 800 }, async ({ page, errors, failedRequests }) => {
    await openHero(page, '?nodevtools=1&restored=tv')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    const start = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      restored: document.getElementById('stage')?.dataset.restored,
      scene: document.getElementById('stage')?.dataset.restoredScene,
      outfit: document.getElementById('stage')?.dataset.outfit,
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
      canvas: document.querySelectorAll('#stage canvas').length,
    }))
    expect('tv scene disabled: restored=tv falls back to calm idle with the menu', start.state === 'idle' && start.restored === '1' && start.scene === 'idle' && start.menuOpen && start.outfit === 'jersey', start)
    await page.waitForTimeout(900)
    await screenshot(page, 'tv-disabled-idle')
    await expectNoOverflow(page, 'restored idle fallback', 1200)
    const pt = await page.evaluate(() => window.__heroSim.characterPoint())
    await page.mouse.click(pt.x, pt.y)
    await page.waitForTimeout(900)
    const after = await page.evaluate(() => ({ state: document.getElementById('stage')?.dataset.state, scene: document.getElementById('stage')?.dataset.restoredScene, menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open') }))
    expect('tv scene disabled: clicking the mascot does not start couch/TV watching', after.state === 'idle' && after.scene === 'idle' && after.menuOpen, after)
    expect('tv suite has zero console errors', errors.length === 0, errors)
    expect('tv suite has zero failed requests', failedRequests.length === 0, failedRequests)
  })
}

// ------------------------------------------------------------------ idle sofa story (60s idle, forced via ?idle=1)
suites.sofa = async () => {
  currentSuite = 'sofa'
  await withPage({ width: 1200, height: 800 }, async ({ page, errors, failedRequests }) => {
    await openHero(page, '?nodevtools=1&restored=idle&idle=1&speed=3')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    const seen = await page.evaluate(async () => {
      const states = new Set([document.getElementById('stage')?.dataset.state])
      await new Promise((resolve) => {
        const t0 = performance.now()
        const tick = () => {
          states.add(document.getElementById('stage')?.dataset.state)
          if (performance.now() - t0 < 3200) requestAnimationFrame(tick)
          else resolve()
        }
        requestAnimationFrame(tick)
      })
      return [...states]
    })
    metrics['sofa-disabled'] = { states: seen }
    expect('sofa story disabled: idle timer never starts the phone/armchair sequence', seen.every((st) => st === 'idle'), seen)
    expect('sofa: menu stays open and calm', await page.evaluate(() => document.getElementById('portfolio-ui')?.classList.contains('is-open')), 'menu closed')
    await page.screenshot({ path: `${SHOT_DIR}/qa-sofa-disabled.png` }).catch(() => {})
    await expectNoOverflow(page, 'idle with sofa story disabled', 1200)
    expect('sofa suite has zero console errors', errors.length === 0, errors)
    expect('sofa suite has zero failed requests', failedRequests.length === 0, failedRequests)
  })
}

// ------------------------------------------------------------------ DevTools prank disabled
suites.prank = async () => {
  currentSuite = 'prank'
  await withPage({ width: 1000, height: 700 }, async ({ page, errors, failedRequests }) => {
    const resourceNames = []
    page.on('request', (r) => resourceNames.push(r.url().split('/').pop().split('?')[0]))
    await openHero(page, '?nodevtools=1&restored=idle&button=1&speed=2.2')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(600)
    const before = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      buttonVisible: document.getElementById('stage')?.dataset.buttonVisible || '',
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
    }))
    const hook = await page.evaluate(() => {
      try { window.__heroSim?.devtools?.(); return 'ok' } catch (e) { return String(e) }
    })
    await page.waitForTimeout(1100)
    const after = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      buttonVisible: document.getElementById('stage')?.dataset.buttonVisible || '',
      boom: !!document.getElementById('boom-prank'),
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
    }))
    expect('prank disabled: ?button=1 and the DevTools hook do nothing (no button, no explosion/404)', before.state === 'idle' && after.state === 'idle' && after.buttonVisible !== 'true' && !after.boom && after.menuOpen && hook === 'ok', { before, after, hook })
    expect('prank disabled: red_button.glb and explosion-sheet.webp are never requested', !resourceNames.includes('red_button.glb') && !resourceNames.includes('explosion-sheet.webp'), resourceNames)
    await screenshot(page, 'prank-disabled')
    expect('prank-disabled suite has zero console errors', errors.length === 0, errors)
    expect('prank-disabled suite has zero failed requests', failedRequests.length === 0, failedRequests)
  })
}

// ------------------------------------------------------------------ responsive matrix
suites.responsive = async () => {
  currentSuite = 'responsive'
  const profiles = [
    { label: 'mobile-360', mobile: true, width: 360, height: 740, dpr: 2 },
    { label: 'mobile-390', mobile: true, width: 390, height: 844, dpr: 3 },
    { label: 'tablet-768', mobile: true, width: 768, height: 1024, dpr: 2 },
    { label: 'desktop-1024', mobile: false, width: 1024, height: 768, dpr: 1 },
    { label: 'desktop-1440', mobile: false, width: 1440, height: 900, dpr: 1 },
    { label: 'desktop-1920', mobile: false, width: 1920, height: 1080, dpr: 1 },
  ]
  for (const profile of profiles) {
    await withPage({ ...profile, userAgent: profile.mobile && profile.width === 768 ? 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' : undefined }, async ({ page, errors }) => {
      await openHero(page, '?nodevtools=1&restored=idle')
      await waitLoaderDone(page)
      await waitMenuReady(page)
      await waitStage(page, 'idle', 15000)
      // Longest title to verify it fits; wait until the carousel is settled on it.
      await page.locator('.portfolio-dot').nth(1).click()
      await page.waitForFunction(() => {
        const t = document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')
        const slide = document.querySelector('.portfolio-slide:not([aria-hidden="true"])')
        const panel = document.querySelector('.portfolio-panel')
        if (!t || !slide || !panel || t.textContent !== 'Проекты') return false
        return Math.abs(slide.getBoundingClientRect().left - panel.getBoundingClientRect().left) < 2
      }, null, { timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(250)
      await expectNoOverflow(page, `${profile.label} menu`, profile.width)
      const fit = await page.evaluate(() => {
        const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
        const title = document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')
        const tr = title.getBoundingClientRect()
        const body = document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__body').getBoundingClientRect()
        const socials = [...document.querySelectorAll('.portfolio-social')].map((a) => a.getBoundingClientRect())
        return {
          title: tr.toJSON(), body: body.toJSON(), panel: panel.toJSON(),
          titleOverflow: title.scrollWidth - title.clientWidth,
          socials: socials.map((r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })),
          innerWidth: window.innerWidth, visualWidth: Math.round(window.visualViewport.width),
        }
      })
      expect(`${profile.label}: slide title "Проекты" fits the panel`, fit.titleOverflow <= 1 && fit.title.left >= fit.panel.left && fit.title.right <= fit.panel.right + 1, fit)
      expect(`${profile.label}: menu body and contacts stay on screen`, fit.body.left >= fit.panel.left && fit.body.right <= fit.panel.right + 1 && fit.socials.every((r) => r.left >= -1 && r.right <= profile.width + 1 && r.bottom <= profile.height + 1 && r.top >= 0), fit)
      await screenshot(page, `responsive-${profile.label}-menu`)
      // Open projects, expand a project, check layout stays inside the panel.
      if (profile.mobile) await page.locator('.portfolio-panel').tap({ position: { x: Math.min(120, profile.width * 0.25), y: 80 } })
      else await page.locator('.portfolio-panel').click({ position: { x: 120, y: 90 } })
      await page.waitForSelector('.portfolio-page-layer.is-open.is-settled', { timeout: 6000 })
      await page.waitForTimeout(950)
      await expectNoOverflow(page, `${profile.label} projects page`, profile.width)
      const exp = await page.evaluate(() => {
        const layer = document.querySelector('.portfolio-page-layer').getBoundingClientRect()
        const c = document.querySelector('.portfolio-page__content')
        const cards = [...document.querySelectorAll('.project-card')].map((card) => {
          const r = card.getBoundingClientRect()
          const title = card.querySelector('.project-card__title')
          const summary = card.querySelector('.project-card__summary')
          const stack = card.querySelector('.project-card__stack')
          return { left: r.left, right: r.right, titleClip: title.scrollWidth - title.clientWidth, summaryClip: summary.scrollHeight - summary.clientHeight, stackClip: stack.scrollHeight - stack.clientHeight }
        })
        return { innerWidth: window.innerWidth, visualWidth: Math.round(window.visualViewport.width), scrollWidth: document.documentElement.scrollWidth, layer: layer.toJSON(), cards, pageScrollable: c.scrollHeight > c.clientHeight, contentOverflowX: c.scrollWidth - c.clientWidth }
      })
      expect(`${profile.label}: six project cards stay inside the page sheet with unclipped text`, exp.cards.length === 6 && exp.cards.every((c) => c.left >= exp.layer.left - 1 && c.right <= exp.layer.right + 1 && c.titleClip <= 1 && c.summaryClip <= 1 && c.stackClip <= 1) && exp.contentOverflowX <= 1 && exp.innerWidth === profile.width && exp.visualWidth === profile.width && exp.scrollWidth <= profile.width + 1, exp)
      await screenshot(page, `responsive-${profile.label}-project`)
      expect(`${profile.label}: zero console errors`, errors.length === 0, errors)
    })
  }
}

// ------------------------------------------------------------------ reduced motion
suites.reduced = async () => {
  currentSuite = 'reduced'
  await withPage({ width: 1200, height: 800, reducedMotion: 'reduce', weatherFixture: 'snow' }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    await page.waitForFunction(() => document.documentElement.dataset.weather === 'snow', null, { timeout: 3500 }).catch(() => {})
    const before = await currentTitle(page)
    const anim = await page.evaluate(() => ({
      social: getComputedStyle(document.querySelector('.portfolio-social-item')).animationName,
      dotTransition: getComputedStyle(document.querySelector('.portfolio-dot')).transitionDuration,
      orbTransition: getComputedStyle(document.querySelector('.mascot-orb')).transitionDuration,
      orbIcon: !!document.querySelector('.mascot-orb__icon'),
      weatherKind: document.documentElement.dataset.weather || '',
      weatherFx: document.querySelectorAll('.weather-fx').length,
    }))
    expect('reduced motion: social entrance animation is disabled', anim.social === 'none', anim)
    expect('reduced motion: phone orb transition is disabled', parseFloat(anim.orbTransition) <= 0.001 && anim.orbIcon, anim)
    expect('reduced motion: snow weather effect is not mounted even when the forecast says snow', anim.weatherKind === 'snow' && anim.weatherFx === 0, anim)
    await page.waitForTimeout(5800)
    expectEq('reduced motion: carousel does not auto-advance', await currentTitle(page), before)
    await page.locator('.portfolio-dot').nth(1).click()
    await page.waitForTimeout(750)
    await page.locator('.portfolio-panel').click({ position: { x: 120, y: 90 } })
    await page.waitForSelector('.portfolio-page-layer.is-open.is-settled', { timeout: 6000 })
    const pageTrans = await page.evaluate(() => {
      const layer = document.querySelector('.portfolio-page-layer')
      const title = document.querySelector('.portfolio-page__title')
      const content = document.querySelector('.projects-grid')
      return {
        layer: getComputedStyle(layer).transitionDuration,
        layerAnim: getComputedStyle(layer, '::after').animationName,
        titleAnim: title ? getComputedStyle(title).animationName : 'none',
        contentAnim: content ? getComputedStyle(content).animationName : 'none',
        state: document.getElementById('stage')?.dataset.state,
        mission: document.getElementById('stage')?.dataset.mission || '',
        covered: document.getElementById('stage')?.classList.contains('is-page-hidden'),
      }
    })
    expect('reduced motion: page sheet transition and entrance animations are disabled', parseFloat(pageTrans.layer) <= 0.01 && pageTrans.layerAnim === 'none' && pageTrans.titleAnim === 'none' && pageTrans.contentAnim === 'none', pageTrans)
    await page.waitForTimeout(250)
    const m = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state, mission: document.getElementById('stage')?.dataset.mission || '',
      covered: document.getElementById('stage')?.classList.contains('is-page-hidden'),
      title: document.querySelector('.portfolio-page__title')?.textContent,
    }))
    expect('reduced motion: projects page opens instantly without mission and stays covered', m.state === 'idle' && !m.mission && m.covered && m.title === 'Проекты', m)
    // Next-section switch is instant under reduced motion.
    await page.locator('.lg-button--next').click()
    await page.waitForFunction(() => document.querySelector('.portfolio-page-layer')?.getAttribute('data-section') === 'background', null, { timeout: 1500 })
    const reducedSwitch = await page.evaluate(() => ({
      section: document.querySelector('.portfolio-page-layer')?.dataset.section,
      switching: document.querySelector('.portfolio-page-layer')?.classList.contains('is-switching-out') || document.querySelector('.portfolio-page-layer')?.classList.contains('is-switching-in'),
    }))
    expect('reduced motion: next-section swaps immediately without the swap animation', reducedSwitch.section === 'background' && !reducedSwitch.switching, reducedSwitch)
    await expectNoOverflow(page, 'reduced motion projects page', 1200)
    // Close the page and open the phone menu: reduced motion skips the 3D camera dive.
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('.portfolio-page-layer'), null, { timeout: 2000 }).catch(() => {})
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.state === 'idle', null, { timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(300)
    await page.locator('.mascot-orb').click()
    await page.waitForSelector('.phone-menu-layer.is-open', { timeout: 2500 })
    await page.waitForTimeout(120)
    const reducedPhone = await page.evaluate(() => {
      const layer = document.querySelector('.phone-menu-layer')
      const tile = document.querySelector('.phone-app__tile')
      const stageEl = document.getElementById('stage')
      const home = document.querySelector('.phone-home')
      return {
        layerAnim: getComputedStyle(layer).animationName, layerOpacity: +getComputedStyle(layer).opacity,
        homeTransition: getComputedStyle(home).transitionDuration,
        tileTransition: getComputedStyle(tile).transitionDuration,
        widgets: document.querySelectorAll('.phone-widget').length,
        homeText: home?.innerText || '',
        apps: [...document.querySelectorAll('.phone-app__label')].map((e) => e.textContent?.trim()),
        dive: stageEl?.dataset.phoneDive || 'idle', phase: window.__heroSim?.phoneDive?.().phase,
        phone: window.__heroSim?.phoneVisible?.() === true,
        veil: document.getElementById('phoneVeil') ? +getComputedStyle(document.getElementById('phoneVeil')).opacity : null,
        mainAnim: getComputedStyle(document.querySelector('.phone-home__main')).animationName,
      }
    })
    expect('reduced motion: iOS phone home opens instantly (visible) without camera dive or transitions', reducedPhone.layerAnim === 'none' && reducedPhone.layerOpacity === 1 && parseFloat(reducedPhone.tileTransition) <= 0.001 && parseFloat(reducedPhone.homeTransition) <= 0.001 && reducedPhone.widgets === 2 && !/Виталий|портфолио/i.test(reducedPhone.homeText) && reducedPhone.apps.join('|') === 'Багмен|Космобаг|Кодерия|Чат|MUSIC|DEV FEED' && reducedPhone.dive === 'idle' && reducedPhone.phase === 'idle' && !reducedPhone.phone && reducedPhone.veil === 0 && reducedPhone.mainAnim === 'none', reducedPhone)
    // Reduced chat app: opens instantly full-screen with no clip-path animation.
    await page.locator('.phone-app--chat').click()
    await page.waitForSelector('.phone-chat-app.is-open', { timeout: 2000 })
    const reducedChat = await page.evaluate(() => {
      const l = document.querySelector('.phone-chat-app')
      return { clip: l.style.clipPath, transition: l.style.transition, title: document.querySelector('.chat-app__title')?.textContent?.trim(), homeCls: document.querySelector('.phone-menu-layer')?.className || '' }
    })
    expect('reduced motion: chat app opens instantly without zoom clip', reducedChat.clip === '' && reducedChat.transition === '' && reducedChat.title === 'Чат' && /is-app-open/.test(reducedChat.homeCls), reducedChat)
    await page.locator('.chat-app__back').click()
    await page.waitForFunction(() => !document.querySelector('.phone-chat-app'), null, { timeout: 2000 })
    await page.locator('.phone-app--music').click()
    await page.waitForSelector('.phone-music-app.is-open', { timeout: 2000 })
    const reducedMusic = await page.evaluate(() => {
      const layer = document.querySelector('.phone-music-app')
      const app = document.querySelector('.music-app')
      return {
        clip: layer?.style.clipPath || '',
        transition: layer?.style.transition || '',
        title: document.querySelector('.music-app__title')?.textContent?.trim() || '',
        status: app?.getAttribute('data-status') || '',
        offline: document.querySelector('[data-music-offline]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        loader: !!document.querySelector('[data-music-loading]'),
        spinnerAnim: document.querySelector('.music-spinner') ? getComputedStyle(document.querySelector('.music-spinner')).animationName : 'none',
        layerOpacity: layer ? +getComputedStyle(layer).opacity : 0,
        homeCls: document.querySelector('.phone-menu-layer')?.className || '',
      }
    })
    expect('reduced motion: MUSIC opens instantly (no clip/animations); unavailable state reads «Нет сети»', reducedMusic.clip === '' && reducedMusic.transition === '' && reducedMusic.title === 'MUSIC' && reducedMusic.status === 'error' && /Нет сети/.test(reducedMusic.offline) && !reducedMusic.loader && reducedMusic.layerOpacity === 1 && /is-app-open/.test(reducedMusic.homeCls), reducedMusic)
    await page.locator('.music-app__back').click()
    await page.waitForFunction(() => !document.querySelector('.phone-music-app'), null, { timeout: 2000 })
    await page.locator('.phone-home__back').click()
    await page.waitForFunction(() => !document.querySelector('.phone-menu-layer'), null, { timeout: 2500 })
    await page.waitForTimeout(150)
    const reducedExit = await page.evaluate(() => ({
      layerGone: !document.querySelector('.phone-menu-layer'), dive: document.getElementById('stage')?.dataset.phoneDive || 'idle',
      state: document.getElementById('stage')?.dataset.state, phone: window.__heroSim?.phoneVisible?.() === true,
      menuOpen: document.getElementById('portfolio-ui').classList.contains('is-open'),
      slabOpacity: +getComputedStyle(document.querySelector('.portfolio-slab')).opacity,
    }))
    expect('reduced motion: leaving the phone menu returns straight to the site menu', reducedExit.layerGone && reducedExit.dive === 'idle' && reducedExit.state === 'idle' && !reducedExit.phone && reducedExit.menuOpen && reducedExit.slabOpacity > 0.9, reducedExit)
    expect('reduced motion suite has zero console errors', errors.length === 0, errors)
  })
}

// ------------------------------------------------------------------ runtime smoothness (mobile CPU 4x + desktop hover)
suites.perf = async () => {
  currentSuite = 'perf'
  const measureFrames = (page, ms = 2400) => page.evaluate((ms) => new Promise((resolve) => {
    const arr = []
    let last = performance.now()
    const t0 = last
    const tick = (now) => {
      arr.push(now - last)
      last = now
      if (now - t0 < ms) requestAnimationFrame(tick)
      else {
        arr.shift()
        const sorted = [...arr].sort((a, b) => a - b)
        resolve({
          frames: arr.length,
          avg: +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1),
          p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1),
          max: +sorted[sorted.length - 1].toFixed(1),
        })
      }
    }
    requestAnimationFrame(tick)
  }), ms)

  await withPage({ mobile: true, width: 390, height: 844, dpr: 3, cpuThrottle: 4 }, async ({ page, errors, failedRequests }) => {
    await page.addInitScript(() => {
      window.__qa = { fcp: 0, lt: [] }
      new PerformanceObserver((l) => { const e = l.getEntries(); window.__qa.fcp = e[e.length - 1].startTime }).observe({ entryTypes: ['paint'] })
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__qa.lt.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }) }).observe({ entryTypes: ['longtask'] })
    })
    // Baseline rAF cadence on a blank page under the same CPU throttle: a busy
    // host (games, heavy apps) slows every compositor frame, so FPS assertions are
    // scaled relative to what the machine can actually deliver right now.
    await page.goto('data:text/html,<body style="background:%23fff"></body>')
    const baseline = await measureFrames(page, 1600)
    const hostBusy = baseline.avg > 22
    const hostScale = Math.max(1, baseline.avg / 16.7)
    const idleLimit = hostBusy ? baseline.avg * 1.8 : 1000 / 45
    const workLimit = hostBusy ? baseline.avg * 2.4 : 1000 / 40
    const taskLimit = 350 * hostScale
    const taskCountLimit = Math.max(10, Math.ceil(10 * hostScale))
    const t0 = Date.now()
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    const loaderMs = Date.now() - t0
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(900)
    const idle = await measureFrames(page)
    const perf = await page.evaluate(() => {
      const c = document.querySelector('#stage canvas')
      return { fcp: Math.round(window.__qa.fcp), lt: window.__qa.lt, canvas: [c.width, c.height], resources: performance.getEntriesByType('resource').filter((r) => r.name.includes(location.origin)).map((r) => ({ n: r.name.split('/').pop().split('?')[0], sz: r.transferSize, dur: Math.round(r.duration) })) }
    })
    await page.locator('.portfolio-dot').nth(1).click()
    await page.waitForTimeout(750)
    await page.locator('.portfolio-panel').tap({ position: { x: 100, y: 70 } })
    await page.waitForSelector('.portfolio-page-layer.is-open.is-settled', { timeout: 7000 })
    await page.waitForTimeout(700)
    const projectsPage = await measureFrames(page)
    metrics['perf-mobile'] = {
      loaderMs, fcp: perf.fcp, longTasks: perf.lt, idle, projectsPage, canvas: perf.canvas,
      totalTransfer: perf.resources.reduce((a, r) => a + (r.sz || 0), 0),
      host: { baselineAvgFrameMs: baseline.avg, hostBusy, idleLimitMs: +idleLimit.toFixed(1), workLimitMs: +workLimit.toFixed(1), taskLimitMs: Math.round(taskLimit), taskCountLimit },
    }
    const hostNote = hostBusy ? ` (host busy: blank page ${baseline.avg}ms/frame; limit scaled to ${idleLimit.toFixed(0)}ms)` : ''
    expect(`perf mobile (4x CPU): idle menu holds${hostBusy ? ' host-relative' : ''} ≥45 fps${hostNote}`, idle.avg <= idleLimit, { idle, baseline })
    expect(`perf mobile (4x CPU): projects page holds${hostBusy ? ' host-relative' : ''} ≥40 fps`, projectsPage.avg <= workLimit, { projectsPage, baseline })
    expect(`perf mobile (4x CPU): no long task over ${Math.round(taskLimit)}ms`, perf.lt.every((t) => t.d <= taskLimit), perf.lt)
    expect(`perf mobile (4x CPU): fewer than ${taskCountLimit} long tasks during load`, perf.lt.length < taskCountLimit, perf.lt)
    expect('perf suite mobile has zero console errors', errors.length === 0, errors)
    expect('perf suite mobile has zero failed requests', failedRequests.length === 0, failedRequests)
  })

  await withPage({ width: 1440, height: 900 }, async ({ page, errors }) => {
    await page.goto('data:text/html,<body style="background:%23fff"></body>')
    const baseline = await measureFrames(page, 1500)
    const hostBusy = baseline.avg > 22
    const hoverLimit = hostBusy ? baseline.avg * 2.2 : 1000 / 45
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    // Glass refraction wake-up: move the pointer across the panel while the liquid glass shader redraws.
    const box = await page.locator('.portfolio-panel').boundingBox()
    const perfPromise = measureFrames(page, 2400)
    const start = Date.now()
    while (Date.now() - start < 2200) {
      const phase = ((Date.now() - start) / 2200) * Math.PI * 2
      await page.mouse.move(box.x + box.width * (0.5 + 0.3 * Math.cos(phase)), box.y + box.height * (0.5 + 0.25 * Math.sin(phase)))
      await sleep(16)
    }
    const hover = await perfPromise
    metrics['perf-desktop'] = { hover, host: { baselineAvgFrameMs: baseline.avg, hostBusy, hoverLimitMs: +hoverLimit.toFixed(1) } }
    expect(`perf desktop: menu glass stays smooth under the pointer${hostBusy ? ' (host-relative)' : ' (≥45 fps)'}`, hover.avg <= hoverLimit, { hover, baseline })
    expect('perf suite desktop has zero console errors', errors.length === 0, errors)
  })
}

// ------------------------------------------------------------------ runner
let browser
async function main() {
  await ensureServer()
  browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] })
  for (const name of SUITES) {
    if (!suites[name]) {
      record(`unknown suite "${name}"`, false, `Available: ${ALL_SUITES.join(', ')}`)
      continue
    }
    console.log(`\n── ${name} ──`)
    currentSuite = name
    const started = Date.now()
    try {
      await suites[name]()
    } catch (err) {
      record(`${name}: suite completed`, false, err?.stack || String(err))
    }
    metrics[`suite-${name}-ms`] = Date.now() - started
  }
  await browser.close().catch(() => {})
  if (serverProc) serverProc.kill('SIGTERM')
  const failed = results.filter((r) => !r.ok)
  const report = {
    startedAt: new Date().toISOString(),
    base: BASE,
    suites: SUITES,
    summary: { total: results.length, passed: results.length - failed.length, failed: failed.length, durationMs: Object.values(metrics).filter((v) => typeof v === 'number').reduce((a, b) => a + b, 0) },
    metrics,
    failures: failed,
    results,
  }
  mkdirSync(dirname(REPORT_PATH), { recursive: true })
  writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2))
  console.log(`\nQA: ${report.summary.passed}/${report.summary.total} passed, ${failed.length} failed${failed.length ? ':' : ''}`)
  for (const f of failed) console.log(`  ✗ [${f.suite}] ${f.name} — ${f.details}`)
  console.log(`Report: ${REPORT_PATH}`)
  process.exitCode = failed.length ? 1 : 0
}

main().catch(async (err) => {
  console.error(err)
  await browser?.close().catch(() => {})
  if (serverProc) serverProc.kill('SIGTERM')
  process.exit(2)
})
