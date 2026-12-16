#!/usr/bin/env node
// Browser QA for the Chibi portfolio hero (desktop + mobile, WebGL + UI).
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
const ALL_SUITES = ['load', 'intro', 'menu', 'pages', 'tv', 'sofa', 'prank', 'responsive', 'reduced', 'perf']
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
  return { ...s.dataset, innerWidth: window.innerWidth, visualWidth: Math.round(window.visualViewport?.width || 0) }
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
  for (const el of document.querySelectorAll('.portfolio-panel, .portfolio-socials:not(.is-away), .portfolio-dots-nav, .portfolio-arrows, .portfolio-page, .portfolio-page__title, .portfolio-page__body, .project-item__head')) {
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
  const t0 = Date.now()
  let last
  while (Date.now() - t0 < maxMs) {
    last = await stageData(page).catch(() => null)
    if (last) {
      if (seq[seq.length - 1] !== last.state) seq.push(last.state)
      if (last.rootY !== undefined) rootYs.push(parseFloat(last.rootY))
    }
    if (await stopFn(last)) break
    await sleep(interval)
  }
  return { seq, rootYs, last, elapsed: Date.now() - t0 }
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
      await openHero(page, '?nodevtools=1&intro=1&entry=fall')
      const atDcl = await page.evaluate(() => {
        const l = document.getElementById('loader')
        const cs = l ? getComputedStyle(l) : null
        return {
          exists: !!l,
          display: cs?.display,
          done: l?.classList.contains('is-done'),
          brand: l?.querySelector('.loader__brand')?.textContent,
          text: l?.querySelector('#loaderText')?.textContent,
          pct: l?.querySelector('#loaderPct')?.textContent,
          brandFont: l?.querySelector('.loader__brand') ? getComputedStyle(l.querySelector('.loader__brand')).fontFamily : '',
          rect: l?.querySelector('.loader__slab')?.getBoundingClientRect().toJSON(),
        }
      })
      expect(`${profile.label}: loader is visible on first paint`, atDcl.exists && atDcl.display !== 'none' && !atDcl.done, atDcl)
      expectEq(`${profile.label}: loader brand`, atDcl.brand, 'Чиби')
      expect(`${profile.label}: loader status text`, (atDcl.text || '').includes('Загружаю Чиби'), atDcl.text)
      expect(`${profile.label}: loader uses the inlined display font`, (atDcl.brandFont || '').includes('LoaderDisplay'), atDcl.brandFont)
      expect(`${profile.label}: loader slab is painted on screen`, (atDcl.rect?.width || 0) > 200 && (atDcl.rect?.height || 0) > 100, atDcl.rect)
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
      expect(`${profile.label}: fall entry does not preload the portal`, !beforeLaunch.includes('portal.glb') && !beforeLaunch.includes('portal_gun.glb'), beforeLaunch)
      expect(`${profile.label}: no third-party origins requested`, timing.resources.every((r) => !/^https?:/.test(r.name)), timing.resources)
      const foreign = requests.filter((r) => r.url.startsWith('http') && !r.url.startsWith(URL_ORIGIN) && !r.url.startsWith('data:') && !r.url.startsWith('blob:'))
      expect(`${profile.label}: all requests stay same-origin`, foreign.length === 0, foreign)
      if (profile.mobile) {
        expect('mobile: canvas is capped at 1.5x DPR', timing.canvas && timing.canvas[0] <= Math.ceil(profile.width * 1.5) + 1 && timing.canvas[1] <= Math.ceil(profile.height * 1.5) + 1, timing.canvas)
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
    await openHero(page, '?nodevtools=1&intro=1&entry=fall&speed=4')
    await waitLoaderDone(page)
    const t0 = Date.now()
    const run = await sampleStates(page, 45000, async (d) => {
      const menuOpen = await page.evaluate(() => document.getElementById('portfolio-ui')?.classList.contains('is-open') && document.querySelectorAll('.portfolio-dot').length === 4)
      return menuOpen && d?.state === 'idle'
    }, 25)
    metrics['intro-fall'] = { elapsedMs: run.elapsed, states: run.seq, rootYspan: [Math.min(...run.rootYs), Math.max(...run.rootYs)] }
    const seq = run.seq
    for (const st of ['falling', 'recovering', 'dusting', 'waving', 'talking', 'intro_phone', 'intro_hold', 'intro_tap', 'intro_put', 'idle']) {
      expect(`fall intro reaches state "${st}"`, seq.includes(st), seq)
    }
    const order = ['falling', 'recovering', 'dusting', 'waving', 'talking', 'intro_phone', 'intro_hold', 'intro_tap', 'intro_put', 'idle']
    const positions = order.map((s) => seq.indexOf(s))
    expect('fall intro states arrive in order', positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1])), { seq, positions })
    expect('fall intro drops the mascot from above (rootY > 0.5)', Math.max(...run.rootYs) > 0.5, run.rootYs.slice(0, 20))
    expect('fall intro lands the mascot on the floor (rootY back to 0)', Math.min(...run.rootYs) <= 0.01, run.rootYs.slice(-10))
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
    }))
    expect('fall intro opens the menu with 4 slides', afterMenu.menuOpen && afterMenu.dots === 4, afterMenu)
    expect('fall intro reveals the 3 contact cards', afterMenu.socials === 3 && afterMenu.socialHrefs.some((h) => h?.startsWith('https://t.me/')) && afterMenu.socialHrefs.some((h) => h?.startsWith('mailto:')), afterMenu)
    expect('fall intro ends in idle jersey state', afterMenu.state === 'idle' && afterMenu.outfit === 'jersey', afterMenu)
    expectEq('loader is removed after launch', afterMenu.loaderDisplay, 'none')
    await screenshot(page, 'intro-idle-menu')
    await expectNoOverflow(page, 'intro menu', 1100)

    // Head look-at: only in calm idle.
    await page.mouse.move(1000, 380)
    await page.waitForTimeout(700)
    const aimR = await stageData(page)
    await page.mouse.move(100, 380)
    await page.waitForTimeout(700)
    const aimL = await stageData(page)
    expect('idle mascot follows the cursor with his head', parseFloat(aimR.aim) > 0.8 && parseFloat(aimR.yaw) > 0.05 && parseFloat(aimL.yaw) < -0.05, { aimR: { aim: aimR.aim, yaw: aimR.yaw }, aimL: { aim: aimL.aim, yaw: aimL.yaw } })

    // Replay: switches to the portal entrance (deferred GLBs must be ready or awaited).
    await page.locator('#replay').click()
    await waitStage(page, 'portal_opening', 30000)
    const runPortal = await sampleStates(page, 30000, async (d) => {
      const open = await page.evaluate(() => document.getElementById('portfolio-ui')?.classList.contains('is-open'))
      return open && d?.state === 'idle'
    }, 30)
    metrics['intro-portal'] = { elapsedMs: runPortal.elapsed, states: runPortal.seq }
    for (const st of ['portal_opening', 'portal_emerge', 'portal_closing', 'portal_stow', 'talking', 'idle']) {
      expect(`portal intro reaches state "${st}"`, runPortal.seq.includes(st), runPortal.seq)
    }
    const pAfter = await page.evaluate(() => ({
      entry: document.getElementById('stage')?.dataset.entry,
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
      outfit: document.getElementById('stage')?.dataset.outfit,
      canvasCount: document.querySelectorAll('#stage canvas').length,
    }))
    expect('replay switches entry to portal and returns to idle menu', pAfter.entry === 'portal' && pAfter.menuOpen && pAfter.outfit === 'jersey', pAfter)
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
    expectEq('menu starts on the first slide', await currentTitle(page), 'о себе')
    const counter = await page.locator('.portfolio-counter__value').innerText()
    expectEq('menu counter starts at 01', counter, '01')
    const socials = await page.evaluate(() => [...document.querySelectorAll('.portfolio-social')].map((a) => ({ href: a.getAttribute('href'), label: a.getAttribute('aria-label'), svg: !!a.querySelector('svg') })))
    expect('contact cards have links, labels and icons', socials.length === 3 && socials.every((s) => s.href && s.label && s.svg), socials)
    expect('contact cards keep Telegram / Instagram / email targets', socials.some((s) => s.href.startsWith('https://t.me/')) && socials.some((s) => s.href.startsWith('https://instagram.com/')) && socials.some((s) => s.href.startsWith('mailto:')), socials)
    await screenshot(page, 'menu-desktop')

    // Arrows
    await page.locator('.portfolio-arrow').nth(1).click()
    await page.waitForTimeout(750)
    expectEq('next arrow advances the carousel', await currentTitle(page), 'Проекты')
    expectEq('counter follows the active slide', await page.locator('.portfolio-counter__value').innerText(), '02')
    await page.locator('.portfolio-arrow').nth(0).click()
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
    expect('swipe does not accidentally open a section page', !(await page.locator('.portfolio-panel').evaluate((el) => el.classList.contains('is-page'))), afterSwipe)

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
      arrows: [...document.querySelectorAll('.portfolio-arrow')].map((a) => a.getBoundingClientRect().toJSON()),
      panel: document.querySelector('.portfolio-panel').getBoundingClientRect().toJSON(),
      title: document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title').getBoundingClientRect().toJSON(),
      socialsAtBottom: getComputedStyle(document.querySelector('.portfolio-socials')).bottom,
    }))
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

// ------------------------------------------------------------------ section pages + projects mission
suites.pages = async () => {
  currentSuite = 'pages'
  await withPage({ width: 1440, height: 900 }, async ({ page, errors, failedRequests }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)

    // Non-project sections open as stretched glass pages and close with "назад".
    for (const [i, id, label] of [[0, 'about', 'о себе'], [2, 'background', 'бэграунд'], [3, 'stack', 'Стэк']]) {
      await page.locator('.portfolio-dot').nth(i).click()
      await page.waitForTimeout(750)
      await page.locator('.portfolio-panel').click({ position: { x: 110, y: 90 } })
      await page.waitForSelector('.portfolio-panel.is-page', { timeout: 5000 })
      await page.waitForTimeout(650)
      const info = await page.evaluate(() => {
        const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
        const pageEl = document.querySelector('.portfolio-page')
        return {
          hash: location.hash,
          title: document.querySelector('.portfolio-page__title')?.textContent,
          panelH: panel.height,
          panelW: panel.width,
          socialsAway: document.querySelector('.portfolio-socials')?.classList.contains('is-away'),
          socialsInert: document.querySelector('.portfolio-socials')?.inert,
          slots: document.querySelectorAll('.portfolio-slot').length,
          state: document.getElementById('stage')?.dataset.state,
          body: document.querySelector('.portfolio-page__body')?.textContent || '',
        }
      })
      expect(`section "${id}": page opens full-height with its title`, info.hash === `#/${id}` && info.title === label && info.panelH >= 900 * 0.75 && info.slots === 3, info)
      expect(`section "${id}": contacts slide away and become inert`, info.socialsAway && info.socialsInert, info)
      expect(`section "${id}": does not enter the projects mission`, info.state === 'idle' && !(await page.evaluate(() => document.getElementById('stage').dataset.mission)), info.state)
      await expectNoOverflow(page, `section ${id} page`, 1440)
      await page.locator('.portfolio-page__back').click()
      await page.waitForFunction(() => !document.querySelector('.portfolio-panel.is-page'), null, { timeout: 6000 })
      await page.waitForFunction(() => !document.querySelector('.portfolio-page'), null, { timeout: 3000 }).catch(() => {})
      await page.waitForTimeout(250)
      expect(`section "${id}": back returns to the menu`, await page.evaluate(() => document.getElementById('portfolio-ui').classList.contains('is-open') && !document.querySelector('.portfolio-page') && !document.querySelector('.portfolio-panel.is-page')), id)
    }

    // Projects page: mission begins, accordion closed by default.
    await page.locator('.portfolio-dot').nth(1).click()
    await page.waitForTimeout(750)
    await page.locator('.portfolio-panel').click({ position: { x: 110, y: 90 } })
    await page.waitForSelector('.portfolio-panel.is-page', { timeout: 6000 })
    await waitStage(page, 'mission', 6000)
    expect('projects: mission mode starts with the rope scene', await page.evaluate(() => document.getElementById('stage').dataset.state === 'mission'), '')
    expect('projects: mascot wears the black sweater', (await stageData(page)).outfit === 'sweater', (await stageData(page)).outfit)
    await page.waitForFunction(() => parseFloat(document.getElementById('stage')?.dataset.mission || '0') > 0.85, null, { timeout: 8000 }).catch(() => {})
    const mission = await stageData(page)
    expect('projects: rope descent auto-progresses', parseFloat(mission.mission || '0') > 0.85, mission.mission)
    await page.waitForTimeout(500)
    await screenshot(page, 'projects-mission')

    const catalog = await page.evaluate(() => [...document.querySelectorAll('.project-item')].map((item) => ({
      title: item.querySelector('.project-item__name')?.textContent,
      expanded: item.querySelector('.project-item__head')?.getAttribute('aria-expanded'),
      open: item.classList.contains('is-open'),
    })))
    expectEq('projects: all 6 projects are listed', catalog.length, 6)
    expectEq('projects: project names and order', catalog.map((p) => p.title).join('|'), 'BigFoodMarket|Golden Motors|Karma Studio|Holly|Hush|Автобус 1')
    expect('projects: all tabs start closed', catalog.every((p) => p.expanded === 'false' && !p.open), catalog)

    const expected = [
      { host: 'bigfoodmarket.by', href: 'https://bigfoodmarket.by/' },
      { host: 'vitali-lab.github.io/golden-motors', href: 'https://vitali-lab.github.io/golden-motors/' },
      { host: 'vitali-lab.github.io/karma-studio', href: 'https://vitali-lab.github.io/karma-studio/' },
      { host: 'vitali-lab.github.io/Holly', href: 'https://vitali-lab.github.io/Holly/' },
      { host: 'vitali-lab.github.io/hush-landing', href: 'https://vitali-lab.github.io/hush-landing/ru/' },
      { host: 'avtobus1.ru', href: 'https://avtobus1.ru/' },
    ]
    for (let i = 0; i < 6; i++) {
      await page.locator('.project-item__head').nth(i).click()
      await page.waitForTimeout(750)
      const openInfo = await page.evaluate(() => {
        const opened = [...document.querySelectorAll('.project-item.is-open')]
        const item = opened[0]
        const img = item?.querySelector('.project-item__cover img')
        const a = item?.querySelector('.project-item__link')
        const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
        const quote = document.getElementById('quote')
        return {
          openCount: opened.length,
          name: item?.querySelector('.project-item__name')?.textContent,
          host: item?.querySelector('.project-item__host')?.textContent,
          href: a?.getAttribute('href'),
          rel: a?.getAttribute('rel'),
          target: a?.getAttribute('target'),
          scope: item?.querySelector('.project-item__scope')?.textContent,
          summary: item?.querySelector('.project-item__summary')?.textContent,
          stack: item?.querySelector('.project-item__stack')?.textContent,
          imgOk: !!img && img.complete && img.naturalWidth > 0,
          expanded: [...document.querySelectorAll('.project-item__head')].map((h) => h.getAttribute('aria-expanded')),
          quoteShown: quote?.classList.contains('show'),
          quoteText: document.getElementById('quoteText')?.textContent || '',
          innerWidth: window.innerWidth,
          panelRight: panel.right,
        }
      })
      const exp = expected[i]
      expect(`project ${i + 1}: expands and collapses the others`, openInfo.openCount === 1 && openInfo.expanded.filter((v) => v === 'true').length === 1 && openInfo.expanded[i] === 'true' && openInfo.name === catalog[i].title, openInfo)
      expect(`project ${i + 1}: cover image loads`, openInfo.imgOk, openInfo)
      expect(`project ${i + 1}: host, link and safety attributes are correct`, openInfo.host === exp.host && openInfo.href === exp.href && openInfo.rel === 'noopener noreferrer' && openInfo.target === '_blank', openInfo)
      expect(`project ${i + 1}: scope, summary and stack are filled`, openInfo.scope === 'сайт с нуля · разработка под ключ' && openInfo.summary.length > 20 && openInfo.stack.length > 5, openInfo)
      expect(`project ${i + 1}: mission bubble appears inside the viewport`, openInfo.quoteShown && openInfo.quoteText.length > 0, openInfo.quoteText)
      await expectNoOverflow(page, `project ${i + 1} expanded`, 1440)
      if (i === 2) await screenshot(page, 'projects-karma-expanded')
    }

    // Close via "назад": quote -> climb -> page closes -> return walk -> idle.
    await page.locator('.portfolio-page__back').click()
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.missionClosing === 'speak', null, { timeout: 4000 })
    expect('projects: back triggers the mission-done climb', true)
    await page.waitForFunction(() => !document.querySelector('.portfolio-panel.is-page'), null, { timeout: 15000 })
    const duringClose = await page.evaluate(() => ({ closing: document.getElementById('stage')?.dataset.missionClosing, state: document.getElementById('stage')?.dataset.state, hash: location.hash }))
    expect('projects: page closes after the climb', duringClose.hash === '', duringClose)
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.state === 'mission_return' || document.getElementById('stage')?.dataset.state === 'idle', null, { timeout: 8000 })
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.state === 'idle', null, { timeout: 15000 })
    await page.waitForFunction(() => (document.getElementById('quoteText')?.textContent || '').includes('Ухх'), null, { timeout: 8000 }).catch(() => {})
    const returned = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      outfit: document.getElementById('stage')?.dataset.outfit,
      quote: document.getElementById('quoteText')?.textContent || '',
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
      title: document.querySelector('.portfolio-slide:not([aria-hidden="true"]) .portfolio-slide__title')?.textContent,
    }))
    expect('projects: mascot returns in jersey and says the return line', returned.state === 'idle' && returned.outfit === 'jersey' && returned.quote.includes('Ухх') && returned.menuOpen, returned)
    expect('projects: menu is back with a valid slide', returned.menuOpen && ['о себе', 'Проекты', 'бэграунд', 'Стэк'].includes(returned.title), returned)
    expect('pages suite has zero console errors', errors.length === 0, errors)
    expect('pages suite has zero failed requests', failedRequests.length === 0, failedRequests)
  })

  // Mobile projects page: layout must stay 390px wide when a project expands; Escape triggers mission close.
  currentSuite = 'pages'
  await withPage({ mobile: true, width: 390, height: 844, dpr: 2 }, async ({ page, errors }) => {
    await openHero(page, '?nodevtools=1&restored=idle')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'idle', 15000)
    await page.waitForTimeout(700)
    const menuUnit = await page.evaluate(() => window.__heroSim.unitPixels())
    await page.locator('.portfolio-dot').nth(1).click()
    await page.waitForTimeout(750)
    await page.locator('.portfolio-panel').tap({ position: { x: 100, y: 70 } })
    await page.waitForSelector('.portfolio-panel.is-page', { timeout: 6000 })
    await waitStage(page, 'mission', 6000)
    await page.waitForFunction(() => parseFloat(document.getElementById('stage')?.dataset.mission || '0') > 0.9, null, { timeout: 12000 }).catch(() => {})
    const missionUnit = await page.evaluate(() => window.__heroSim.unitPixels())
    expect('mobile: mascot keeps the same small size in the projects mission as in the menu', Math.abs(missionUnit / menuUnit - 1) < 0.05, { menuUnit, missionUnit, ratio: missionUnit / menuUnit })
    await page.waitForTimeout(900)
    await expectNoOverflow(page, 'mobile projects page (closed tabs)', 390)
    for (const [i, name] of [[1, 'Golden Motors'], [5, 'Автобус 1']]) {
      await page.locator('.project-item__head').nth(i).click()
      await page.waitForTimeout(750)
      const info = await page.evaluate(() => {
        const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
        const item = document.querySelector('.project-item.is-open')
        const cover = item?.querySelector('.project-item__cover')?.getBoundingClientRect()
        const summary = item?.querySelector('.project-item__summary')?.getBoundingClientRect()
        const foot = item?.querySelector('.project-item__foot')?.getBoundingClientRect()
        const content = document.querySelector('.portfolio-page__content')
        return {
          innerWidth: window.innerWidth,
          visualWidth: Math.round(window.visualViewport.width),
          scrollWidth: document.documentElement.scrollWidth,
          panel: { left: panel.left, right: panel.right, width: panel.width },
          name: item?.querySelector('.project-item__name')?.textContent,
          cover: cover?.toJSON(), summary: summary?.toJSON(), foot: foot?.toJSON(),
          img: item?.querySelector('img')?.naturalWidth || 0,
          contentScrollable: content ? content.scrollHeight > content.clientHeight : false,
          contentSW: content?.scrollWidth, contentCW: content?.clientWidth,
        }
      })
      expect(`mobile project ${name}: expands with its screenshot`, info.name === name && info.img > 0, info)
      expect(`mobile project ${name}: stays inside the 390px panel`, info.innerWidth === 390 && info.visualWidth === 390 && info.scrollWidth <= 391 && info.cover.right <= info.panel.right + 1 && info.summary.right <= info.panel.right + 1 && info.foot.right <= info.panel.right + 1 && info.contentSW <= info.contentCW + 1, info)
      await expectNoOverflow(page, `mobile project ${name} expanded`, 390)
    }
    await page.locator('.project-item__head').nth(1).click().catch(() => {})
    await page.waitForTimeout(500)
    await screenshot(page, 'projects-mobile')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.missionClosing === 'speak', null, { timeout: 4000 })
    expect('mobile: Escape starts the mission climb', true)
    expect('mobile pages suite has zero console errors', errors.length === 0, errors)
  })
}

// ------------------------------------------------------------------ restored TV scene
suites.tv = async () => {
  currentSuite = 'tv'
  await withPage({ width: 1200, height: 800 }, async ({ page, errors, failedRequests }) => {
    await openHero(page, '?nodevtools=1&restored=tv&speed=2')
    await waitLoaderDone(page)
    await waitMenuReady(page)
    await waitStage(page, 'rest_tv', 15000)
    const start = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      restored: document.getElementById('stage')?.dataset.restored,
      scene: document.getElementById('stage')?.dataset.restoredScene,
      outfit: document.getElementById('stage')?.dataset.outfit,
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
      canvas: document.querySelectorAll('#stage canvas').length,
      resources: performance.getEntriesByType('resource').map((r) => r.name.split('/').pop().split('?')[0]),
    }))
    expect('tv: restored visitor starts straight in the couch + TV scene', start.state === 'rest_tv' && start.restored === '1' && start.scene === 'tv' && start.menuOpen, start)
    expect('tv: couch and TV assets are loaded before the scene starts', start.resources.includes('sofa.glb') && start.resources.includes('tv.glb'), start.resources)
    await page.waitForTimeout(700)
    await screenshot(page, 'tv-restored')
    await expectNoOverflow(page, 'tv scene', 1200)
    const pt = await page.evaluate(() => window.__heroSim.characterPoint())
    await page.mouse.click(pt.x, pt.y)
    const run = await sampleStates(page, 30000, async (d) => d?.state === 'idle', 35)
    metrics['tv-wake'] = { elapsedMs: run.elapsed, states: run.seq }
    for (const st of ['tv_stand', 'tv_return', 'idle']) expect(`tv: waking sequence reaches "${st}"`, run.seq.includes(st), run.seq)
    await page.waitForFunction(() => (document.getElementById('quoteText')?.textContent || '').includes('Я думал'), null, { timeout: 6000 }).catch(() => {})
    const end = await page.evaluate(() => ({
      state: document.getElementById('stage')?.dataset.state,
      outfit: document.getElementById('stage')?.dataset.outfit,
      quote: document.getElementById('quoteText')?.textContent || '',
      menuOpen: document.getElementById('portfolio-ui')?.classList.contains('is-open'),
    }))
    expect('tv: mascot gets up, returns to centre and says the wake line', end.state === 'idle' && end.outfit === 'jersey' && end.quote.includes('Я думал') && end.menuOpen, end)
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
    const run = await sampleStates(page, 40000, async (d) => d?.state === 'sofa_sit', 40)
    metrics['sofa-story'] = { elapsedMs: run.elapsed, states: run.seq.slice(0, 30) }
    for (const st of ['sofa_phone', 'sofa_react', 'sofa_walk', 'sofa_sitdown', 'sofa_sit']) {
      expect(`sofa: idle story reaches "${st}"`, run.seq.includes(st), run.seq)
    }
    await page.waitForTimeout(900)
    await screenshot(page, 'sofa-story')
    await expectNoOverflow(page, 'sofa story', 1200)
    const pt = await page.evaluate(() => window.__heroSim.characterPoint())
    await page.mouse.click(pt.x, pt.y)
    const wake = await sampleStates(page, 30000, async (d) => d?.state === 'idle', 35)
    metrics['sofa-wake'] = { elapsedMs: wake.elapsed, states: wake.seq }
    for (const st of ['sofa_stand', 'sofa_tap', 'sofa_put', 'sofa_return', 'idle']) {
      expect(`sofa: poke wakes him through "${st}"`, wake.seq.includes(st), wake.seq)
    }
    await page.waitForFunction(() => (document.getElementById('quoteText')?.textContent || '').includes('Я думал'), null, { timeout: 6000 }).catch(() => {})
    const end = await page.evaluate(() => ({ state: document.getElementById('stage')?.dataset.state, quote: document.getElementById('quoteText')?.textContent || '', outfit: document.getElementById('stage')?.dataset.outfit }))
    expect('sofa: he returns to centre in jersey with the wake line', end.state === 'idle' && end.outfit === 'jersey' && end.quote.includes('Я думал'), end)
    expect('sofa suite has zero console errors', errors.length === 0, errors)
    expect('sofa suite has zero failed requests', failedRequests.length === 0, failedRequests)
  })
}

// ------------------------------------------------------------------ red button gag + 404 prank
suites.prank = async () => {
  currentSuite = 'prank'
  await withPage({ width: 1000, height: 700 }, async ({ page, errors, failedRequests }) => {
    const resourceNames = []
    page.on('request', (r) => resourceNames.push(r.url().split('/').pop().split('?')[0]))
    await openHero(page, '?nodevtools=1&restored=idle&button=1&speed=2.2')
    await waitLoaderDone(page)
    await waitStage(page, 'button', 8000)
    await page.waitForFunction(() => document.getElementById('stage')?.dataset.buttonVisible === 'true', null, { timeout: 8000 })
    expect('prank: ButtonGag shows the red button in the palm', true)
    expect('prank: explosion sheet is not fetched before the press', !resourceNames.includes('explosion-sheet.webp'), resourceNames)
    await page.waitForSelector('#boom-prank', { timeout: 12000 })
    expect('prank: explosion sheet loads lazily for the prank', resourceNames.includes('explosion-sheet.webp'), resourceNames.slice(-10))
    expectEq('prank: 404 screen appears', await page.locator('.boom-code').innerText(), '404')
    await page.waitForTimeout(1100)
    await screenshot(page, 'prank-404')
    const resume = page.locator('#boomResume')
    await resume.click()
    await page.waitForTimeout(180)
    const after1 = await page.locator('#boom-prank').count()
    const prog1 = await page.locator('#boomProgress').innerText().catch(() => '')
    await resume.click()
    await page.waitForTimeout(180)
    const after2 = await page.locator('#boom-prank').count()
    const prog2 = await page.locator('#boomProgress').innerText().catch(() => '')
    await resume.click()
    await page.waitForTimeout(450)
    const after3 = await page.locator('#boom-prank').count()
    expect('prank: 404 survives the first two "Возобновить" clicks', after1 === 1 && after2 === 1 && /1/.test(prog1) && /2/.test(prog2), { after1, after2, prog1, prog2 })
    expect('prank: third click restores the page', after3 === 0, after3)
    await page.waitForTimeout(300)
    expect('prank suite has zero console errors', errors.length === 0, errors)
    expect('prank suite has zero failed requests', failedRequests.length === 0, failedRequests)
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
      // Longest title to verify it fits.
      await page.locator('.portfolio-dot').nth(1).click()
      await page.waitForTimeout(800)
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
      await page.waitForSelector('.portfolio-panel.is-page', { timeout: 6000 })
      await waitStage(page, 'mission', 6000)
      await page.waitForTimeout(900)
      await expectNoOverflow(page, `${profile.label} projects page`, profile.width)
      await page.locator('.project-item__head').nth(1).click()
      await page.waitForTimeout(800)
      await expectNoOverflow(page, `${profile.label} expanded project`, profile.width)
      const exp = await page.evaluate(() => {
        const panel = document.querySelector('.portfolio-panel').getBoundingClientRect()
        const content = document.querySelector('.project-item.is-open .project-item__content').getBoundingClientRect()
        const c = document.querySelector('.portfolio-page__content')
        return { innerWidth: window.innerWidth, visualWidth: Math.round(window.visualViewport.width), scrollWidth: document.documentElement.scrollWidth, panel: panel.toJSON(), content: content.toJSON(), pageScrollable: c.scrollHeight > c.clientHeight, contentOverflowX: c.scrollWidth - c.clientWidth }
      })
      expect(`${profile.label}: expanded project stays inside the panel`, exp.content.left >= exp.panel.left - 1 && exp.content.right <= exp.panel.right + 1 && exp.contentOverflowX <= 1 && exp.innerWidth === profile.width && exp.visualWidth === profile.width && exp.scrollWidth <= profile.width + 1, exp)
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
    }))
    expect('reduced motion: social entrance animation is disabled', anim.social === 'none', anim)
    await page.waitForTimeout(5800)
    expectEq('reduced motion: carousel does not auto-advance', await currentTitle(page), before)
    await page.locator('.portfolio-dot').nth(1).click()
    await page.waitForTimeout(750)
    await page.locator('.portfolio-panel').click({ position: { x: 120, y: 90 } })
    await page.waitForSelector('.portfolio-panel.is-page', { timeout: 6000 })
    await waitStage(page, 'mission', 6000)
    const pageAnim = await page.evaluate(() => getComputedStyle(document.querySelector('.portfolio-page')).animationName)
    expect('reduced motion: page entrance animation is disabled', pageAnim === 'none', pageAnim)
    await page.waitForTimeout(400)
    const m = await stageData(page)
    expect('reduced motion: mission starts already in its final position', parseFloat(m.mission || '0') > 0.95, m.mission)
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
    await page.waitForSelector('.portfolio-panel.is-page', { timeout: 6000 })
    await waitStage(page, 'mission', 6000)
    await page.waitForTimeout(700)
    const mission = await measureFrames(page)
    await page.locator('.project-item__head').nth(1).click()
    await page.waitForTimeout(900)
    const expanded = await measureFrames(page)
    metrics['perf-mobile'] = {
      loaderMs, fcp: perf.fcp, longTasks: perf.lt, idle, mission, expanded, canvas: perf.canvas,
      totalTransfer: perf.resources.reduce((a, r) => a + (r.sz || 0), 0),
      host: { baselineAvgFrameMs: baseline.avg, hostBusy, idleLimitMs: +idleLimit.toFixed(1), workLimitMs: +workLimit.toFixed(1), taskLimitMs: Math.round(taskLimit), taskCountLimit },
    }
    const hostNote = hostBusy ? ` (host busy: blank page ${baseline.avg}ms/frame; limit scaled to ${idleLimit.toFixed(0)}ms)` : ''
    expect(`perf mobile (4x CPU): idle menu holds${hostBusy ? ' host-relative' : ''} ≥45 fps${hostNote}`, idle.avg <= idleLimit, { idle, baseline })
    expect(`perf mobile (4x CPU): mission page holds${hostBusy ? ' host-relative' : ''} ≥40 fps`, mission.avg <= workLimit, { mission, baseline })
    expect(`perf mobile (4x CPU): expanded project holds${hostBusy ? ' host-relative' : ''} ≥40 fps`, expanded.avg <= workLimit, { expanded, baseline })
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
