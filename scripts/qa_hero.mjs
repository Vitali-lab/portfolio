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
const expect = (name, cond, details = '') => {
  record(name, !!cond, cond ? '' : details || 'condition failed')
}
const expectEq = (name, actual, expected) => expect(name, actual === expected, `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)

async function withPage(options, fn) {
  const { mobile = false, width = 1280, height = 800, dpr, reducedMotion = 'no-preference', cpuThrottle = 1, userAgent } = options
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr ?? (mobile ? 3 : 1),
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion,
    userAgent: userAgent ?? (mobile
      ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      : undefined),
  })
  const page = await context.newPage()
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
  const meta = { page, requests, errors, failedRequests }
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
  () => document.getElementById('portfolio-ui')?.classList.contains('is-open') && document.querySelectorAll('.portfolio-dot').length === 4,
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
  const t0 = Date.now()
  let last
  while (Date.now() - t0 < maxMs) {
    last = await stageData(page).catch(() => null)
    if (last) {
      if (seq[seq.length - 1] !== last.state) seq.push(last.state)
      if (last.rootY !== undefined) rootYs.push(parseFloat(last.rootY))
      if (last.quoteDone && last.quoteText && quotes[quotes.length - 1] !== last.quoteText) quotes.push(last.quoteText)
    }
    if (await stopFn(last)) break
    await sleep(interval)
  }
  return { seq, rootYs, quotes, last, elapsed: Date.now() - t0 }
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
        expect('mobile: canvas is capped at 1.25x DPR', timing.canvas && timing.canvas[0] <= Math.ceil(profile.width * 1.25) + 1 && timing.canvas[1] <= Math.ceil(profile.height * 1.25) + 1, timing.canvas)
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
      const menuOpen = await page.evaluate(() => document.getElementById('portfolio-ui')?.classList.contains('is-open') && document.querySelectorAll('.portfolio-dot').length === 4)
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
    ]) {
      expect(`intro line "${line.slice(0, 28)}…" is shown`, run.quotes.includes(line), run.quotes)
    }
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
    expect('intro opens the menu with 4 slides', afterMenu.menuOpen && afterMenu.dots === 4, afterMenu)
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
    expect('desktop: liquid-glass layer renders on the slab and every menu control', glassDesk.panelReady && glassDesk.canvases === glassDesk.hosts && glassDesk.ready === glassDesk.hosts && glassDesk.hosts >= 9 && glassDesk.lite === false, glassDesk)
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

    // Keyboard
    await page.locator('.portfolio-panel').focus()
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(750)
    expectEq('ArrowRight advances the carousel (wrap-around)', await currentTitle(page), 'о себе')
    await page.keyboard.press('ArrowLeft')
    await page.waitForTimeout(750)
    expectEq('ArrowLeft goes to the previous slide (wrap-around)', await currentTitle(page), 'Стэк')

    // Swipe / drag
    const box = await page.locator('.portfolio-panel').boundingBox()
    const sx = box.x + box.width * 0.62
    const sy = box.y + box.height * 0.5
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    await page.mouse.move(sx - 170, sy, { steps: 10 })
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
    expect('mobile: one WebGL glass layer on the slab, CSS glass on small controls (lighter boot)', glassMob.panelReady && glassMob.canvases === 1 && glassMob.ready === 1 && glassMob.hosts >= 9 && glassMob.lite === false && glassMob.panelBg === 'none', glassMob)
    expect('mobile: 4 dots, 3 contact icons and 2 arrows are shown', mob.dots === 4 && mob.socials.length === 3 && mob.arrows.length === 2, mob)
    expect('mobile: contacts sit at the bottom inside the viewport', mob.socials.every((r) => r.left >= 0 && r.right <= 390 && r.bottom <= 844 && r.top > 500), mob.socials)
    expect('mobile: arrows stay inside the panel', mob.arrows.every((r) => r.left >= mob.panel.left && r.right <= mob.panel.right && r.top >= mob.panel.top && r.bottom <= mob.panel.bottom), { arrows: mob.arrows, panel: mob.panel })
    expect('mobile: slide title fits inside the panel', mob.title.left >= mob.panel.left && mob.title.right <= mob.panel.right, { title: mob.title, panel: mob.panel })
    await expectNoOverflow(page, 'menu mobile', 390)

    // Touch/pointer swipe on the panel
    const box = await page.locator('.portfolio-panel').boundingBox()
    const sx = box.x + box.width * 0.75
    const sy = box.y + box.height * 0.45
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    await page.mouse.move(sx - 120, sy, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(850)
    const after = await currentTitle(page)
    expect('mobile: horizontal swipe advances the carousel', after === 'Проекты', after)
    await expectNoOverflow(page, 'menu mobile after swipe', 390)
    expect('mobile menu has zero console errors', errors.length === 0, errors)
  })
}

// ------------------------------------------------------------------ mascot dock (game / chat)
suites.dock = async () => {
  currentSuite = 'dock'
  const expectDock = async (page, label, mobile) => {
    const width = mobile ? 390 : 1440
    const height = mobile ? 844 : 900
    await page.waitForSelector('.mascot-orb', { timeout: 8000 })
    const closed = await page.evaluate(() => {
      const orb = document.querySelector('.mascot-orb')
      const img = document.querySelector('.mascot-orb__face')
      const r = orb.getBoundingClientRect()
      const actions = document.querySelector('.mascot-dock__actions')
      return {
        rect: r.toJSON(), expanded: orb.getAttribute('aria-expanded'), controls: orb.getAttribute('aria-controls'),
        actionsInert: actions.hasAttribute('inert'), actionsHidden: actions.getAttribute('aria-hidden'),
        imgOk: !!img && img.complete && img.naturalWidth > 0, imgSrc: img?.getAttribute('src') || '',
        bubbles: [...document.querySelectorAll('.mascot-bubble')].map((b) => b.getAttribute('aria-label')),
        labels: [...document.querySelectorAll('.mascot-bubble__label')].map((l) => l.textContent),
      }
    })
    expect(`${label}: face orb sits in the bottom-right corner with the mascot face`, closed.rect.width >= 56 && closed.rect.right <= width - 8 && closed.rect.bottom <= height - 8 && closed.rect.left > width * 0.72 && closed.rect.top > height * 0.7 && closed.imgOk && /mascot-face/.test(closed.imgSrc), closed)
    expect(`${label}: dock starts closed with Игра and Чат in the accessible list`, closed.expanded === 'false' && closed.controls === 'mascot-dock-actions' && closed.actionsInert && closed.actionsHidden === 'true' && closed.bubbles.length === 2 && /Игра/.test(closed.bubbles[0]) && /Чат/.test(closed.bubbles[1]), closed)
    expect(`${label}: bubble labels read Игра and Чат`, closed.labels.join('|') === 'Игра|Чат', closed.labels)

    if (mobile) await page.locator('.mascot-orb').tap()
    else await page.locator('.mascot-orb').click()
    await page.waitForTimeout(800)
    const open = await page.evaluate(() => {
      const orb = document.querySelector('.mascot-orb').getBoundingClientRect()
      const wraps = [...document.querySelectorAll('.mascot-bubble-wrap')].map((w) => w.getBoundingClientRect().toJSON())
      const bubbles = [...document.querySelectorAll('.mascot-bubble')].map((b) => b.getBoundingClientRect().toJSON())
      const labels = [...document.querySelectorAll('.mascot-bubble__label')].map((l) => ({ text: l.textContent, opacity: +getComputedStyle(l).opacity, rect: l.getBoundingClientRect().toJSON() }))
      const actions = document.querySelector('.mascot-dock__actions')
      return {
        expanded: document.querySelector('.mascot-orb').getAttribute('aria-expanded'),
        actionsInert: actions.hasAttribute('inert'), actionsHidden: actions.getAttribute('aria-hidden'),
        orb: orb.toJSON(), wraps, bubbles, labels,
      }
    })
    expect(`${label}: orb opens the action list upward`, open.expanded === 'true' && !open.actionsInert && open.actionsHidden !== 'true', open)
    expect(`${label}: two round glass bubbles stack above the orb`, open.bubbles.length === 2 && open.bubbles.every((b) => b.width >= 50 && Math.abs(b.width - b.height) < 1 && b.bottom <= open.orb.top - 8 && b.left >= 0 && b.right <= width + 1), open)
    expect(`${label}: game bubble sits above chat bubble`, open.bubbles[0].top < open.bubbles[1].top, open.bubbles)
    expect(`${label}: labels are visible beside the bubbles`, open.labels.every((l) => l.opacity > 0.9 && l.rect.left >= -1 && l.rect.top >= 0 && l.rect.bottom <= height + 1), open.labels)
    const wrapOrder = open.wraps.map((w) => w.top)
    expect(`${label}: action order is game then chat`, wrapOrder[0] < wrapOrder[1], wrapOrder)

    // While the dock is open the mascot takes out the phone and looks at it.
    await page.waitForFunction(() => {
      const st = document.getElementById('stage')
      return st?.dataset.state === 'dock_phone' && st?.dataset.clip === 'PhoneHold' && window.__heroSim?.phoneVisible?.() === true
    }, null, { timeout: 6000 }).catch(() => {})
    const phoneOpen = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      clip: document.getElementById('stage')?.dataset.clip,
      phone: window.__heroSim?.phoneVisible?.() === true,
    }))
    expect(`${label}: opening the dock makes the mascot take the phone and look at it`, phoneOpen.state === 'dock_phone' && phoneOpen.clip === 'PhoneHold' && phoneOpen.phone, phoneOpen)

    // Choose the chat bubble: closes and shows the tiny "soon" toast.
    if (mobile) await page.locator('.mascot-bubble').nth(1).tap()
    else await page.locator('.mascot-bubble').nth(1).click()
    await page.waitForSelector('.mascot-dock__toast', { timeout: 3000 })
    await page.waitForTimeout(400)
    const toast = await page.evaluate(() => {
      const t = document.querySelector('.mascot-dock__toast')
      const r = t.getBoundingClientRect()
      return { text: t.textContent || '', rect: r.toJSON(), expanded: document.querySelector('.mascot-orb').getAttribute('aria-expanded'), role: t.getAttribute('role'), live: t.getAttribute('aria-live') }
    })
    expect(`${label}: choosing Чат closes the stack and shows a toast`, toast.expanded === 'false' && /Чат/.test(toast.text) && /скоро появится/.test(toast.text) && toast.rect.left >= 0 && toast.rect.right <= width + 1 && toast.role === 'status', toast)
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.state === 'idle' && window.__heroSim?.phoneVisible?.() === false, null, { timeout: 6000 }).catch(() => {})
    const phoneClosed = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      clip: document.getElementById('stage')?.dataset.clip,
      phone: window.__heroSim?.phoneVisible?.() === true,
    }))
    expect(`${label}: closing the dock makes the mascot put the phone away`, phoneClosed.state === 'idle' && !phoneClosed.phone && phoneClosed.clip === 'Idle_Breathing', phoneClosed)
    await page.waitForTimeout(2600)
    expect(`${label}: toast fades away by itself`, (await page.locator('.mascot-dock__toast').count()) === 0, 'toast still present')

    // Escape closes; outside click closes.
    if (mobile) await page.locator('.mascot-orb').tap()
    else await page.locator('.mascot-orb').click()
    await page.waitForTimeout(300)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(120)
    expect(`${label}: Escape closes the dock`, (await page.locator('.mascot-dock.is-open').count()) === 0, 'dock still open')
    if (mobile) await page.locator('.mascot-orb').tap()
    else await page.locator('.mascot-orb').click()
    await page.waitForTimeout(250)
    await page.mouse.click(width * 0.2, height * 0.45)
    await page.waitForTimeout(150)
    expect(`${label}: clicking outside closes the dock`, (await page.locator('.mascot-dock.is-open').count()) === 0, 'dock still open')
    await screenshot(page, `dock-${label}`)

    // Choosing Игра opens the arcade inside a liquid-glass sheet (no page reload).
    if (mobile) await page.locator('.mascot-orb').tap()
    else await page.locator('.mascot-orb').click()
    await page.waitForTimeout(350)
    if (mobile) await page.locator('.mascot-bubble').nth(0).tap()
    else await page.locator('.mascot-bubble').nth(0).click()
    const tapInfo = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      clip: document.getElementById('stage')?.dataset.clip,
      phone: window.__heroSim?.phoneVisible?.() === true,
      layer: !!document.querySelector('.game-page-layer'),
    }))
    expect(`${label}: choosing Игра makes the mascot press the phone button before the game opens`, tapInfo.state === 'dock_tap' && tapInfo.clip === 'PhoneButtonTap' && tapInfo.phone && !tapInfo.layer, tapInfo)
    await page.waitForSelector('.game-page-layer.is-open', { timeout: 6000 })
    await page.waitForSelector('.game-page-layer.is-settled', { timeout: 6000 })
    expect(`${label}: choosing Игра opens the game in an in-app sheet without leaving the site`, /\/hero\.html$/.test(new URL(page.url()).pathname), page.url())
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
      await page.waitForTimeout(450)
      const gameInfo = await frame.evaluate(() => {
        const canvas = document.getElementById('board')
        const r = canvas.getBoundingClientRect()
        return {
          title: document.title,
          overlayTitle: document.querySelector('.ov-title')?.textContent || '',
          playButton: !!document.querySelector('[data-action="start"]'),
          backLabel: document.querySelector('.back__label')?.textContent?.trim() || '',
          embedClass: document.documentElement.classList.contains('is-embed'),
          topbarBg: getComputedStyle(document.querySelector('.topbar')).backgroundColor,
          noRail: !document.querySelector('.game-rail'),
          overlayKeys: Array.from(document.querySelectorAll('.ov-key')).filter((el) => getComputedStyle(el).display !== 'none').map((el) => el.textContent.trim()).join(' | '),
          bodyBg: getComputedStyle(document.body).backgroundColor,
          canvas: { w: canvas.width, h: canvas.height, cssW: r.width, cssH: r.height },
          screenFits: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1,
        }
      })
      const keysOk = mobile ? /свайп/.test(gameInfo.overlayKeys) : /WASD/.test(gameInfo.overlayKeys) && /пауза/.test(gameInfo.overlayKeys)
      expect(`${label}: arcade renders in embed mode with «назад», bare page chrome, inline controls hint and fits the sheet`, gameInfo.overlayTitle.trim().length > 0 && gameInfo.playButton && gameInfo.embedClass && gameInfo.backLabel === 'назад' && gameInfo.topbarBg === 'rgba(0, 0, 0, 0)' && gameInfo.noRail && keysOk && gameInfo.canvas.w > 100 && gameInfo.canvas.h > 100 && gameInfo.screenFits && gameInfo.bodyBg === 'rgba(0, 0, 0, 0)', gameInfo)
    }
    const overlay = await page.evaluate(() => {
      const layer = document.querySelector('.game-page-layer')
      const r = layer.getBoundingClientRect()
      const frame = document.querySelector('.game-page__frame')
      const fr = frame.getBoundingClientRect()
      const ls = getComputedStyle(layer)
      const fs = getComputedStyle(frame)
      const stageEl = document.getElementById('stage')
      const dock = document.querySelector('.mascot-dock')
      return {
        rect: r.toJSON(), frameRect: fr.toJSON(), cls: layer.className,
        bgImage: ls.backgroundImage, bgColor: ls.backgroundColor, transitionProperty: ls.transitionProperty,
        frameAnimation: fs.animationName,
        noPopup: !document.querySelector('.game-popup'),
        stageHidden: stageEl.classList.contains('is-page-hidden'), stageVisibility: getComputedStyle(stageEl).visibility,
        quoteVisibility: getComputedStyle(document.querySelector('.quote')).visibility,
        dockHidden: getComputedStyle(dock).visibility === 'hidden' || +getComputedStyle(dock).opacity < 0.05,
      }
    })
    const sheetBgOk = mobile ? overlay.bgColor === 'rgb(255, 255, 255)' : /radial-gradient/.test(overlay.bgImage)
    expect(`${label}: game unfolds as the same full-viewport liquid-glass sheet as sections (no nested pop-up)`, overlay.rect.width === width && overlay.rect.height === height && overlay.rect.left === 0 && overlay.rect.top === 0 && overlay.frameRect.width === width && overlay.frameRect.height === height && overlay.noPopup && sheetBgOk && /clip-path/.test(overlay.transitionProperty) && overlay.frameAnimation === 'game-frame-in' && overlay.stageHidden && overlay.stageVisibility === 'hidden' && overlay.quoteVisibility === 'hidden' && overlay.dockHidden, overlay)
    await screenshot(page, `game-overlay-${label}`)
    if (frame) {
      await frame.locator('.back').click()
      await page.waitForFunction(() => !document.querySelector('.game-page-layer'), null, { timeout: 6000 })
      await page.waitForTimeout(450)
      const afterGame = await page.evaluate(() => {
        const stageEl = document.getElementById('stage')
        const dock = document.querySelector('.mascot-dock')
        return {
          menuOpen: document.getElementById('portfolio-ui').classList.contains('is-open'),
          layerGone: !document.querySelector('.game-page-layer'),
          dockVisible: getComputedStyle(dock).visibility === 'visible' && +getComputedStyle(dock).opacity > 0.9,
          stageCovered: stageEl.classList.contains('is-page-hidden'),
          state: stageEl.dataset.state,
          phone: window.__heroSim?.phoneVisible?.() === true,
          url: location.pathname,
          hash: location.hash,
        }
      })
      await page.waitForTimeout(320)
      expect(`${label}: «назад» in the game folds the glass sheet back to the menu`, afterGame.menuOpen && afterGame.layerGone && afterGame.dockVisible && !afterGame.stageCovered && afterGame.state === 'idle' && !afterGame.phone && /\/hero\.html$/.test(afterGame.url) && afterGame.hash === '', afterGame)
    }
  }

  await withPage({ width: 1440, height: 900 }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    await expectDock(page, 'desktop', false)
    await expectNoOverflow(page, 'desktop dock', 1440)
    expect('dock desktop has zero console errors', errors.length === 0, errors)
  })

  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    await expectDock(page, 'mobile', true)
    const contactGap = await page.evaluate(() => {
      const orb = document.querySelector('.mascot-orb').getBoundingClientRect()
      const socials = [...document.querySelectorAll('.portfolio-social')].map((a) => a.getBoundingClientRect())
      return { orb: orb.toJSON(), overlap: socials.some((r) => !(r.right < orb.left || r.left > orb.right || r.bottom < orb.top || r.top > orb.bottom)) }
    })
    expect('mobile: dock orb does not overlap the contact icons', !contactGap.overlap, contactGap)
    await expectNoOverflow(page, 'mobile dock', 390)
    expect('dock mobile has zero console errors', errors.length === 0, errors)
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
    expect('projects: menu is back with a valid slide', returned.menuOpen && ['о себе', 'Проекты', 'бэграунд', 'Стэк'].includes(returned.title), returned)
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
  await withPage({ width: 1200, height: 800, reducedMotion: 'reduce' }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    const before = await currentTitle(page)
    const anim = await page.evaluate(() => ({
      social: getComputedStyle(document.querySelector('.portfolio-social-item')).animationName,
      dotTransition: getComputedStyle(document.querySelector('.portfolio-dot')).transitionDuration,
      dockTransition: getComputedStyle(document.querySelector('.mascot-bubble-wrap')).transitionDuration,
    }))
    expect('reduced motion: social entrance animation is disabled', anim.social === 'none', anim)
    expect('reduced motion: dock bubble transition is disabled', parseFloat(anim.dockTransition) <= 0.001, anim)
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
