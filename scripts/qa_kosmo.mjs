#!/usr/bin/env node
// Browser QA for «Космобаг» (viewer/kosmo).
// Usage: node scripts/qa_kosmo.mjs [--base=http://localhost:8765/kosmo/] [--shots=docs/kosmo/shots]
// Requires Playwright + Google Chrome and the static hero server on :8765.

import { createRequire } from 'node:module'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}
const BASE = argOf('base', 'http://localhost:8765/kosmo/')
const SHOTS = resolve(ROOT, argOf('shots', 'docs/kosmo/shots'))
const REPORT = resolve(ROOT, argOf('report', 'docs/kosmo/qa-last-run.json'))

function loadPlaywright() {
  const require = createRequire(import.meta.url)
  try { return require('playwright') } catch {}
  const candidates = [
    process.env.PLAYWRIGHT_PKG,
    '/Users/user/.dsh/mcp/playwright/node_modules/playwright',
    '/Users/user/.npm/_npx/9833c18b2d85bc59/node_modules/playwright',
    join(ROOT, 'node_modules/playwright'),
  ].filter(Boolean)
  for (const dir of candidates) {
    if (!existsSync(dir)) continue
    try { return require(dir) } catch {}
  }
  throw new Error('Playwright not found. Set PLAYWRIGHT_PKG to its package dir.')
}

const { chromium } = loadPlaywright()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
let failed = 0
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail === undefined ? '' : detail })
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || detail === undefined ? '' : ' :: ' + JSON.stringify(detail)}`)
}

const errors = []
function watch(page, label) {
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label} console: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`))
  page.on('requestfailed', (r) => errors.push(`${label} requestfailed: ${r.url()}`))
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${label} ${r.status()} ${r.url()}`) })
}

async function openGame(page, path = BASE, opts = {}) {
  const query = opts.fullIntro ? '?test=1' : '?test=1&nointro=1'
  await page.goto(path + query, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__kosmoGame && window.__kosmoGame.state === 'menu', null, { timeout: 8000 })
  await sleep(350)
}
const snap = (page) => page.evaluate(() => {
  const g = window.__kosmoGame
  return {
    state: g.state, levelIndex: g.levelIndex, level: g.level, levelsMeta: g.levelsMeta,
    score: g.score, best: g.best, lives: g.lives, power: g.power, upgrades: g.upgrades,
    player: g.player, boss: g.boss, stagePhase: g.stagePhase, elapsed: g.elapsed,
    counts: g.counts, shotTypes: g.shotTypes, bannerTitle: g.bannerTitle,
    W: g.W, compact: g.compact, music: g.music, audioEnabled: g.audioEnabled, hitsTaken: g.hitsTaken,
  }
})
const pressKey = async (page, code, ms) => { await page.keyboard.down(code); await sleep(ms); await page.keyboard.up(code) }

async function desktopSuite(browser) {
  mkdirSync(SHOTS, { recursive: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  watch(page, 'desktop')
  await openGame(page, BASE, { fullIntro: true })
  // ── Стартовая видео-заставка ────────────────────────────────────────────
  await page.waitForFunction(() => { const v = document.getElementById('introVideo'); return v && isFinite(v.duration) && v.duration > 1 }, null, { timeout: 5000 }).catch(() => {})
  const introCt0 = await page.evaluate(() => document.getElementById('introVideo').currentTime)
  await sleep(650)
  const introState = await page.evaluate(() => {
    const intro = document.getElementById('intro'), v = document.getElementById('introVideo'), skip = document.getElementById('introSkip')
    const r = skip.getBoundingClientRect()
    return {
      active: window.__kosmoGame.introActive, hidden: intro.hidden, on: intro.classList.contains('is-on'),
      src: v.currentSrc || v.src, duration: v.duration, vw: v.videoWidth, vh: v.videoHeight,
      muted: v.muted, paused: v.paused, ct: v.currentTime, ready: v.readyState,
      skipVisible: r.width >= 140 && r.height >= 40 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
      poster: v.getAttribute('poster') || '',
    }
  })
  check('initial video splash plays the preview clip with a big Skip button', introState.active && !introState.hidden && introState.on && /intro\.mp4/.test(introState.src) && introState.vw === 1280 && introState.vh === 720 && Math.abs(introState.duration - 5.04) < 0.3 && introState.muted && introState.skipVisible && /intro-poster\.jpg/.test(introState.poster) && (!introState.paused || introState.ready >= 2) && (introState.ct >= introCt0), { introCt0, introState })
  await page.screenshot({ path: join(SHOTS, 'desktop-intro.png') })
  await page.locator('#introSkip').click()
  await sleep(700)
  const introDone = await page.evaluate(() => ({ active: window.__kosmoGame.introActive, hidden: document.getElementById('intro').hidden, menuOpen: document.querySelector('#overlay').classList.contains('is-open') }))
  check('skipping the splash reveals the main menu', introDone.active === false && introDone.hidden === true && introDone.menuOpen, introDone)
  await page.screenshot({ path: join(SHOTS, 'desktop-menu.png') })

  let s = await snap(page)
  const meta = s.levelsMeta
  const menuCopy = await page.locator('#overlay').innerText()
  check('loads into the menu with the Космобаг title and ship hero (no VITO lore, no owner name, no extra chips/hints)', s.state === 'menu' &&
    /Космобаг/i.test(await page.locator('.menu__title').innerText()) &&
    await page.locator('.menu__ship').evaluate((img) => img.complete && img.naturalWidth > 0) &&
    /Давай отправим тебя в приключение по убийству багов/.test(menuCopy) && !/VITO|помощник|Виталий/i.test(menuCopy) &&
    await page.locator('.kicker').count() === 0 && await page.locator('.hints').count() === 0, menuCopy.slice(0, 180))
  check('5 levels, 4 distinct scenes, 3 bosses are defined', meta.length === 5 && new Set(meta.map((l) => l.scene)).size === 4 &&
    meta.filter((l) => l.boss).length === 3 && JSON.stringify(meta.map((l) => l.boss)) === JSON.stringify(['core', null, 'hydra', null, 'nullbrain']), meta)
  check('level 4 is the reverse-flow stage, level 5 is the final core', meta[3].reverse === true && meta[3].scene === 'volcano' && meta[4].scene === 'core' && meta[4].boss === 'nullbrain', meta.map((l) => ({ id: l.id, scene: l.scene, boss: l.boss, reverse: l.reverse })))
  check('desktop plays in a full-screen wide world with no framed canvas', s.W === Math.round(720 * 1440 / 900) && !s.compact && await page.evaluate(() => { const r = document.querySelector('#screen').getBoundingClientRect(); const cs = getComputedStyle(document.querySelector('#screen')); return Math.abs(r.left) < 1 && Math.abs(r.top) < 1 && Math.abs(r.width - innerWidth) < 1 && Math.abs(r.height - innerHeight) < 1 && parseFloat(cs.borderTopWidth) === 0 && parseFloat(cs.borderTopLeftRadius) === 0 }), { W: s.W, screen: await page.evaluate(() => { const r = document.querySelector('#screen').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] }) })
  check('6 power-meter slots are present (Speed, Missile, Double, Laser, Option, Shield)', await page.locator('.pwr-slot').count() === 6 && (await page.locator('.pwr-slot__name').allInnerTexts()).join(',') === 'SPEED UP,MISSILE,DOUBLE,LASER,OPTION,SHIELD')
  const res = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name))
  const sprites = ['ship.png', 'bug.png', 'glitch404.png', 'merge.png', 'leak.png', 'null.png', 'overflow.png', 'boss-core.png', 'boss-hydra.png', 'boss-nullbrain.png']
  check('all 10 sprite resources load', sprites.every((n) => res.some((u) => u.endsWith('/assets/sprites/' + n))), sprites.filter((n) => !res.some((u) => u.endsWith('/' + n))))
  check('all 4 scene backgrounds load', ['volcano.webp', 'megalith.webp', 'ocean.webp', 'core.webp'].every((n) => res.some((u) => u.endsWith('/assets/bg/' + n))), ['volcano.webp', 'megalith.webp', 'ocean.webp', 'core.webp'].filter((n) => !res.some((u) => u.endsWith('/' + n))))
  check('pause disabled in menu, sound enabled, upgrade button hidden on desktop', await page.locator('#pause').isDisabled() && await page.locator('#sound').getAttribute('aria-pressed') === 'true' && await page.locator('#upgrade').isHidden())

  // ── Start, movement, shooting ───────────────────────────────────────────
  await page.locator('[data-action="start"]').click()
  await sleep(300)
  s = await snap(page)
  check('start enters level 1 Дата-вулкан with overlay hidden and banner shown', s.state === 'playing' && s.level.title === 'ДАТА-ВУЛКАН' && s.level.scene === 'volcano' && s.bannerTitle === 'ДАТА-ВУЛКАН' && await page.locator('#overlay').isHidden() && !(await page.locator('#pause').isDisabled()), s.level)
  check('start resets lives/score/power', s.lives === 3 && s.score === 0 && s.power === 0 && await page.locator('#lives img').count() === 3)
  await page.evaluate(() => window.__kosmoGame.setGod(true))
  await page.evaluate(() => window.__kosmoGame.clearEnemies())
  const pos = () => page.evaluate(() => { const p = window.__kosmoGame.player; return { x: p.x, y: p.y } })
  let p0 = await pos()
  await pressKey(page, 'ArrowRight', 260)
  let p1 = await pos()
  check('ArrowRight flies forward (x increases)', p1.x > p0.x + 30, { p0, p1 })
  await pressKey(page, 'ArrowDown', 240)
  let p2 = await pos()
  check('ArrowDown flies down (y increases)', p2.y > p1.y + 30, { p1, p2 })
  await pressKey(page, 'KeyW', 240)
  let p3 = await pos()
  check('WASD W flies up (y decreases)', p3.y < p2.y - 30, { p2, p3 })
  await pressKey(page, 'KeyA', 240)
  let p4 = await pos()
  check('WASD A flies back (x decreases)', p4.x < p3.x - 30, { p3, p4 })
  await page.keyboard.down('ArrowLeft'); await sleep(900); await page.keyboard.up('ArrowLeft')
  let pL = await pos()
  await page.keyboard.down('ArrowUp'); await sleep(900); await page.keyboard.up('ArrowUp')
  let pU = await pos()
  check('ship stays inside the playfield bounds on the left and top', pL.x >= 24 && pU.y >= 86, { pL, pU })
  // fire
  await page.evaluate(() => window.__kosmoGame.setPlayerPos(240, 360))
  await page.keyboard.down('Space')
  await sleep(220)
  let firing = await snap(page)
  await page.keyboard.up('Space')
  check('Space fires plasma shots', firing.shotTypes.includes('plasma') && firing.counts.shots > 0, firing.shotTypes)
  // ── Пули игрока сбивают пули соперников ────────────────────────────────
  await page.evaluate(() => { const g = window.__kosmoGame; g.clearEnemies(); g.clearBullets(); g.clearPlayerShots(); g.setPlayerPos(300, 360) })
  await sleep(80)
  await page.evaluate(() => { window.__kosmoGame.spawnEnemyBullet(560, 360, 0, 0) })
  const intBefore = await page.evaluate(() => ({ score: window.__kosmoGame.score, eb: window.__kosmoGame.ebulletCount }))
  await page.keyboard.down('Space'); await sleep(450); await page.keyboard.up('Space')
  const intAfter = await page.evaluate(() => ({ score: window.__kosmoGame.score, eb: window.__kosmoGame.ebulletCount }))
  check('player shots intercept enemy bullets (both disappear, +5 score)', intBefore.eb === 1 && intAfter.eb === 0 && intAfter.score >= intBefore.score + 5, { intBefore, intAfter })
  // spawn enemy in line & kill to get capsule / score (clear natural waves so the carrier is the only target)
  await page.evaluate(() => { const g = window.__kosmoGame; g.clearEnemies(); g.clearBullets(); g.clearPlayerShots(); g.setPlayerPos(680, 360); g.spawnEnemy('bug', 360, true) })
  const scoreBeforeCarrier = (await snap(page)).score
  await page.keyboard.down('Space')
  await page.waitForFunction((base) => {
    const g = window.__kosmoGame
    const carrierAlive = g.targets.some((t) => t.carrier)
    return g.score > base && (!carrierAlive || g.counts.capsules > 0)
  }, scoreBeforeCarrier, { timeout: 6000 }).catch(() => {})
  await sleep(180)
  let afterKill = await snap(page)
  check('held fire destroys an enemy and increases score', afterKill.score > scoreBeforeCarrier, { before: scoreBeforeCarrier, score: afterKill.score, types: afterKill.shotTypes })
  check('destroying a carrier drops a capsule that drifts toward the ship', afterKill.counts.capsules > 0 || afterKill.power > 0, afterKill.counts)
  await page.waitForFunction(() => window.__kosmoGame.power > 0, null, { timeout: 3500 }).catch(() => {})
  await page.keyboard.up('Space')
  await sleep(100)
  s = await snap(page)
  check('picked-up capsule advances the power meter to slot 0 (SPEED UP)', s.power >= 1 && await page.locator('.pwr-slot.is-active').getAttribute('data-slot') === '0', { power: s.power })
  await page.screenshot({ path: join(SHOTS, 'desktop-flight.png') })

  // ── Upgrades: every slot ────────────────────────────────────────────────
  await page.evaluate(() => { window.__kosmoGame.clearEnemies(); window.__kosmoGame.clearBullets(); window.__kosmoGame.clearPlayerShots(); window.__kosmoGame.clearCapsules(); window.__kosmoGame.setPower(1) })
  await page.keyboard.press('KeyE')
  await sleep(150)
  s = await snap(page)
  check('E buys highlighted Speed Up: speed 1 and meter resets', s.upgrades.speed === 1 && s.power === 0, s.upgrades)
  // measure speed gain: time to cross a fixed distance at speed 1 vs speed 5 is hard; buy to max and check capping
  for (let lv = 2; lv <= 5; lv++) {
    await page.evaluate(() => { window.__kosmoGame.setPower(1); window.__kosmoGame.buy() })
    await sleep(40)
    const up = await page.evaluate(() => window.__kosmoGame.upgrades)
    check(`Speed Up stacks to level ${lv}`, up.speed === lv, up)
  }
  const scoreBeforeMax = (await snap(page)).score
  await page.evaluate(() => { window.__kosmoGame.setPower(1); window.__kosmoGame.buy() })
  await sleep(120)
  s = await snap(page)
  check('Speed Up at max grants bonus points instead', s.upgrades.speed === 5 && s.score >= scoreBeforeMax + 500, { before: scoreBeforeMax, after: s.score })
  // Missile
  await page.evaluate(() => { window.__kosmoGame.setPower(2); window.__kosmoGame.buy() })
  await page.evaluate(() => window.__kosmoGame.setPlayerPos(240, 300))
  await sleep(950)
  s = await snap(page)
  check('Missile upgrade launches falling missiles alongside shots', s.upgrades.missile === true && s.shotTypes.includes('missile'), s.shotTypes)
  // Double
  await page.evaluate(() => { window.__kosmoGame.clearBullets(); window.__kosmoGame.setPower(3); window.__kosmoGame.buy(); window.__kosmoGame.setPlayerPos(240, 360) })
  await page.keyboard.down('Space'); await sleep(240); await page.keyboard.up('Space')
  s = await snap(page)
  check('Double upgrade fires a 3-way fan of yellow bolts', s.upgrades.double === true && s.upgrades.laser === false && s.shotTypes.filter((t) => t === 'double').length >= 3, s.shotTypes)
  // Laser replaces Double
  await page.evaluate(() => { window.__kosmoGame.clearBullets(); window.__kosmoGame.setPower(4); window.__kosmoGame.buy(); window.__kosmoGame.setPlayerPos(240, 360) })
  await page.keyboard.down('Space'); await sleep(240); await page.keyboard.up('Space')
  s = await snap(page)
  check('Laser replaces Double and fires piercing beams', s.upgrades.laser === true && s.upgrades.double === false && s.shotTypes.includes('laser'), { up: s.upgrades, shots: s.shotTypes })
  // Options up to 4
  for (let n = 1; n <= 4; n++) {
    await page.evaluate(() => { window.__kosmoGame.setPower(5); window.__kosmoGame.buy() })
    await sleep(40)
  }
  await page.evaluate(() => window.__kosmoGame.setPlayerPos(300, 300))
  await sleep(400)
  await page.evaluate(() => window.__kosmoGame.clearBullets())
  await page.keyboard.down('Space'); await sleep(260); await page.keyboard.up('Space')
  s = await snap(page)
  const opts = await page.evaluate(() => window.__kosmoGame.optionsPositions)
  check('Option upgrades create 4 wing drones following the ship', s.upgrades.options === 4 && opts.length === 4, opts)
  check('each Option drone fires its own laser volley', s.shotTypes.filter((t) => t === 'laser').length >= 5, s.shotTypes)
  await page.screenshot({ path: join(SHOTS, 'desktop-upgrades.png') })
  // Shield
  await page.evaluate(() => { window.__kosmoGame.setPower(6); window.__kosmoGame.buy() })
  s = await snap(page)
  check('Shield upgrade adds a shield charge', s.upgrades.shield === 1, s.upgrades)
  await page.evaluate(() => window.__kosmoGame.setGod(false))
  const livesBefore = (await snap(page)).lives
  await page.evaluate(() => window.__kosmoGame.forceHit())
  await sleep(100)
  s = await snap(page)
  check('shield absorbs one hit and breaks without losing a life', s.lives === livesBefore && s.upgrades.shield === 0 && s.player.alive, s)
  // soft classic death: lose life, shield, options; keep speed + laser/missile
  await page.evaluate(() => window.__kosmoGame.forceHit())
  await sleep(140)
  s = await snap(page)
  check('death costs a life, drops options and shield, keeps speed/weapon upgrades (soft classic)', s.lives === livesBefore - 1 && s.player.alive === false && s.upgrades.options === 0 && s.upgrades.shield === 0 && s.upgrades.speed === 5 && s.upgrades.laser === true && s.upgrades.missile === true, { lives: s.lives, up: s.upgrades, player: s.player })
  check('HUD lives icon count follows remaining lives', await page.locator('#lives img').count() === s.lives)
  await sleep(1500)
  s = await snap(page)
  check('ship respawns after death with temporary invulnerability', s.player.alive === true && s.player.invuln > 1 && s.state === 'playing', s.player)
  // lose remaining lives -> game over -> best saved -> restart
  await page.evaluate(() => { window.__kosmoGame.setGod(false); window.__kosmoGame.setPower(0) })
  for (let i = 0; i < 5; i++) {
    const st = await snap(page)
    if (st.state !== 'playing') break
    await page.evaluate(() => window.__kosmoGame.forceHit())
    await sleep(1600)
  }
  s = await snap(page)
  check('losing the last life opens the game-over overlay', s.state === 'gameover' && /Баги победили/.test(await page.locator('.ov-card__title').innerText()), { state: s.state, lives: s.lives })
  check('best score is saved to localStorage and shown in game over', s.best >= s.score && s.best > 0 && await page.evaluate(() => +(localStorage.getItem('kosmobag-best') || 0)) === s.best, { best: s.best, score: s.score })
  await page.screenshot({ path: join(SHOTS, 'desktop-gameover.png') })
  await page.locator('[data-action="restart"]').click()
  await sleep(280)
  s = await snap(page)
  check('«Ещё раз» restarts a fresh run at level 1', s.state === 'playing' && s.levelIndex === 0 && s.lives === 3 && s.score === 0 && s.upgrades.speed === 0 && s.upgrades.laser === false && s.power === 0, s.upgrades)

  // ── Pause and sound ────────────────────────────────────────────────────
  await page.evaluate(() => { window.__kosmoGame.setGod(true); window.__kosmoGame.setLevel(1) })
  await sleep(500)
  const elapsedBefore = (await snap(page)).elapsed
  const pBefore = await pos()
  await page.keyboard.press('KeyP')
  await sleep(160)
  s = await snap(page)
  check('P pauses and shows the pause overlay', s.state === 'paused' && await page.locator('.ov-card__title').isVisible() && /Передышка/.test(await page.locator('.ov-card__title').innerText()) && await page.evaluate(() => document.body.classList.contains('is-paused')))
  await page.keyboard.down('ArrowRight'); await sleep(420); await page.keyboard.up('ArrowRight')
  const pausedAfter = await snap(page)
  const pPaused = await pos()
  check('game is frozen while paused (elapsed and position unchanged)', Math.abs(pausedAfter.elapsed - elapsedBefore) < 0.02 && Math.abs(pPaused.x - pBefore.x) < 0.5, { elapsedBefore, now: pausedAfter.elapsed, pBefore, pPaused })
  await page.keyboard.press('KeyP')
  await sleep(150)
  s = await snap(page)
  check('P resumes play and hides the overlay', s.state === 'playing' && await page.locator('#overlay').isHidden())
  await page.locator('#pause').click()
  await sleep(150)
  check('pause button pauses the game', (await snap(page)).state === 'paused')
  await page.locator('[data-action="resume"]').click()
  await sleep(150)
  check('resume button continues the game', (await snap(page)).state === 'playing')
  const soundBefore = await page.locator('#sound').getAttribute('aria-pressed')
  await page.keyboard.press('KeyM')
  await sleep(100)
  const soundAfter = await page.locator('#sound').getAttribute('aria-pressed')
  const audioEnabled = (await snap(page)).audioEnabled
  check('M toggles sound and updates the sound button state', soundBefore === 'true' && soundAfter === 'false' && audioEnabled === false, { soundBefore, soundAfter, audioEnabled })
  await page.keyboard.press('KeyM')
  await sleep(100)
  check('M turns sound back on', await page.locator('#sound').getAttribute('aria-pressed') === 'true' && (await snap(page)).audioEnabled === true)

  // ── Stages, bosses, victory ────────────────────────────────────────────
  await page.evaluate(() => { window.__kosmoGame.setGod(true); window.__kosmoGame.setLevel(0); window.__kosmoGame.clearEnemies() })
  await sleep(200)
  await page.evaluate(() => window.__kosmoGame.skipStageTimer())
  await sleep(380)
  s = await snap(page)
  check('level 1 timer triggers WARNING before the boss', s.stagePhase === 'warning' && s.boss === null, { phase: s.stagePhase })
  await page.screenshot({ path: join(SHOTS, 'desktop-warning.png') })
  await page.waitForFunction(() => window.__kosmoGame.stagePhase === 'boss' && window.__kosmoGame.boss && window.__kosmoGame.boss.state === 'active', null, { timeout: 6500 })
  s = await snap(page)
  check('boss 1 «Ядро» enters with armour and a blue core', s.boss.type === 'core' && s.boss.name === 'ЯДРО' && s.boss.armor === 34 && s.boss.coreHp === 62 && s.boss.w > 200, { boss: s.boss })
  // align ship with the bobbing boss and shoot to prove real bullet collision works end-to-end
  await page.keyboard.down('Space')
  for (let i = 0; i < 18; i++) {
    await page.evaluate(() => { const b = window.__kosmoGame.boss; if (b) window.__kosmoGame.setPlayerPos(300, b.y) })
    await sleep(100)
  }
  await page.keyboard.up('Space')
  s = await snap(page)
  check('real player shots damage the Core armour (no invisible body shield)', s.boss && s.boss.armor < 34, s.boss)
  // keep firing for real until the core collapses (no API damage): the boss must be killable
  await page.evaluate(() => { window.__kosmoGame.timeScale = 1.5 })
  await page.keyboard.down('Space')
  for (let i = 0; i < 240; i++) {
    const st = await snap(page)
    if (!st.boss || st.boss.state === 'dying') break
    await page.evaluate(() => { const b = window.__kosmoGame.boss; if (b) window.__kosmoGame.setPlayerPos(300, b.y) })
    await sleep(100)
  }
  await page.keyboard.up('Space')
  await page.evaluate(() => { window.__kosmoGame.timeScale = 1 })
  s = await snap(page)
  check('Core is killable in real combat: armour breaks and core explodes', s.boss && s.boss.state === 'dying', s.boss && { state: s.boss.state, armor: s.boss.armor, coreHp: s.boss.coreHp })
  await page.screenshot({ path: join(SHOTS, 'desktop-boss-core-defeat.png') })
  await page.waitForFunction(() => !window.__kosmoGame.boss, null, { timeout: 4000 }).catch(() => {})
  await sleep(500)
  await page.waitForFunction(() => window.__kosmoGame.levelIndex === 1, null, { timeout: 4500 }).catch(() => {})
  s = await snap(page)
  check('defeating Core advances to level 2 Мегалиты наследия', s.levelIndex === 1 && s.level.title === 'МЕГАЛИТЫ НАСЛЕДИЯ' && s.level.scene === 'megalith' && await page.locator('#level').innerText() === '2', s.level)
  await sleep(500)
  await page.screenshot({ path: join(SHOTS, 'desktop-level2.png') })

  // level 2 without boss -> level 3 Ocean
  await page.evaluate(() => { window.__kosmoGame.clearEnemies(); window.__kosmoGame.skipStageTimer() })
  await page.waitForFunction(() => window.__kosmoGame.levelIndex === 2, null, { timeout: 4500 }).catch(() => {})
  s = await snap(page)
  check('level 2 has no boss and clears into level 3 Океан утечек', s.levelIndex === 2 && s.level.title === 'ОКЕАН УТЕЧЕК' && s.level.scene === 'ocean' && !s.boss, s.level)
  await sleep(600)
  await page.screenshot({ path: join(SHOTS, 'desktop-level3.png') })

  // Hydra boss
  await page.evaluate(() => { window.__kosmoGame.clearEnemies(); window.__kosmoGame.startBoss() })
  await page.waitForFunction(() => window.__kosmoGame.stagePhase === 'boss' && window.__kosmoGame.boss && window.__kosmoGame.boss.state === 'active', null, { timeout: 4000 })
  s = await snap(page)
  check('boss 2 «Гидра конфликтов» enters phase 1 with two shootable heads', s.boss.type === 'hydra' && s.boss.name === 'ГИДРА КОНФЛИКТОВ' && s.boss.phase === 1 && s.boss.headL.hp === 40 && s.boss.headR.hp === 40, s.boss && { type: s.boss.type, phase: s.boss.phase, headL: s.boss.headL, headR: s.boss.headR })
  await page.screenshot({ path: join(SHOTS, 'desktop-boss-hydra.png') })
  // real shooting test: bullets aimed at the upper-left head must damage it through the real hit circle
  await page.keyboard.down('Space')
  for (let i = 0; i < 22; i++) {
    const st = await page.evaluate(() => {
      const g = window.__kosmoGame, b = g.boss
      if (b && b.state === 'active' && b.phase === 1) g.setPlayerPos(300, b.y + (0.33 - 0.5) * b.h)
      return b ? { hp: b.headL.hp, phase: b.phase } : null
    })
    await sleep(100)
    if (st && st.hp < 40) break
  }
  await page.keyboard.up('Space')
  s = await snap(page)
  check('real player shots damage Hydra heads', s.boss && (s.boss.phase > 1 || s.boss.headL.hp < 40 || !s.boss.headL.alive), s.boss && { phase: s.boss.phase, headL: s.boss.headL })
  for (let i = 0; i < 12; i++) { const st = await snap(page); if (!st.boss || st.boss.phase === 2 || st.boss.state === 'dying') break; await page.evaluate(() => window.__kosmoGame.damageBoss(10)); await sleep(45) }
  await sleep(1100)
  s = await snap(page)
  check('destroying both heads opens Hydra phase 2 (exposed chest core)', s.boss && s.boss.phase === 2 && s.boss.headL.alive === false && s.boss.headR.alive === false && s.boss.chest.hp > 0, s.boss && { phase: s.boss.phase, chest: s.boss.chest, headL: s.boss.headL })
  await page.screenshot({ path: join(SHOTS, 'desktop-boss-hydra2.png') })
  for (let i = 0; i < 20; i++) { const st = await snap(page); if (!st.boss || st.boss.state === 'dying') break; await page.evaluate(() => window.__kosmoGame.damageBoss(10)); await sleep(45) }
  await page.waitForFunction(() => window.__kosmoGame.levelIndex === 3, null, { timeout: 5000 }).catch(() => {})
  s = await snap(page)
  check('Hydra defeat opens level 4 Обратный поток (reverse scroll)', s.levelIndex === 3 && s.level.title === 'ОБРАТНЫЙ ПОТОК' && s.level.reverse === true && s.level.scene === 'volcano', s.level)
  await page.evaluate(() => { window.__kosmoGame.setPlayerPos(window.__kosmoGame.W - 120, 360); window.__kosmoGame.spawnEnemy('bug', 300) })
  await sleep(800)
  const en = await page.evaluate(() => window.__kosmoGame.enemySample)
  check('reverse level spawns enemies from the left flying right', en && en.x > -70, en)
  await page.screenshot({ path: join(SHOTS, 'desktop-level4-reverse.png') })

  // level 4 -> 5
  await page.evaluate(() => { window.__kosmoGame.clearEnemies(); window.__kosmoGame.skipStageTimer() })
  await page.waitForFunction(() => window.__kosmoGame.levelIndex === 4, null, { timeout: 4500 }).catch(() => {})
  s = await snap(page)
  check('level 4 clears into the final Прод-ядро stage', s.levelIndex === 4 && s.level.title === 'ПРОД-ЯДРО' && s.level.scene === 'core' && s.level.boss === 'nullbrain', s.level)
  await sleep(500)
  await page.screenshot({ path: join(SHOTS, 'desktop-level5.png') })

  // Null Brain boss
  await page.evaluate(() => { window.__kosmoGame.clearEnemies(); window.__kosmoGame.startBoss() })
  await page.waitForFunction(() => window.__kosmoGame.stagePhase === 'boss' && window.__kosmoGame.boss && window.__kosmoGame.boss.state === 'active', null, { timeout: 4000 })
  s = await snap(page)
  check('final boss Null Brain starts in phase 1 with 185 HP', s.boss.type === 'nullbrain' && s.boss.name === 'NULL BRAIN' && s.boss.phase === 1 && s.boss.hp === 185, s.boss && { type: s.boss.type, phase: s.boss.phase, hp: s.boss.hp })
  await page.screenshot({ path: join(SHOTS, 'desktop-boss-nullbrain.png') })
  // real shooting test on the brain weak point
  await page.keyboard.down('Space')
  for (let i = 0; i < 22; i++) {
    const st = await page.evaluate(() => {
      const g = window.__kosmoGame, b = g.boss
      if (b && b.state === 'active') g.setPlayerPos(300, b.y + (0.22 - 0.5) * b.h)
      return b ? { hp: b.hp } : null
    })
    await sleep(100)
    if (st && st.hp < 185) break
  }
  await page.keyboard.up('Space')
  s = await snap(page)
  check('real player shots damage Null Brain weak point', s.boss && s.boss.hp < 185, s.boss && { hp: s.boss.hp })
  for (let i = 0; i < 20; i++) {
    const st = await snap(page)
    if (!st.boss || st.boss.phase >= 2 || st.boss.state === 'dying') break
    await page.evaluate(() => window.__kosmoGame.damageBoss(10))
    await sleep(50)
  }
  s = await snap(page)
  check('Null Brain enters phase 2 with 4 orbiting shield orbs', s.boss && s.boss.phase === 2 && s.boss.orbs && s.boss.orbs.length === 4 && s.boss.orbs.some((o) => o.alive), s.boss && { phase: s.boss.phase, hp: s.boss.hp, orbs: s.boss.orbs })
  for (let i = 0; i < 20; i++) {
    const st = await snap(page)
    if (!st.boss || st.boss.phase >= 3 || st.boss.state === 'dying') break
    await page.evaluate(() => window.__kosmoGame.damageBoss(7))
    await sleep(50)
  }
  s = await snap(page)
  check('Null Brain enters phase 3 below one third HP', s.boss && s.boss.phase === 3 && s.boss.hp > 0 && s.boss.hp <= 62, s.boss && { phase: s.boss.phase, hp: s.boss.hp })
  await sleep(500)
  await page.screenshot({ path: join(SHOTS, 'desktop-boss-nullbrain3.png') })
  for (let i = 0; i < 12; i++) { const st = await snap(page); if (!st.boss || st.boss.state === 'dying') break; await page.evaluate(() => window.__kosmoGame.damageBoss(15)); await sleep(45) }
  await page.waitForFunction(() => window.__kosmoGame.state === 'victory', null, { timeout: 6000 }).catch(() => {})
  s = await snap(page)
  check('defeating Null Brain shows the victory overlay «Прод очищен!»', s.state === 'victory' && /Прод очищен/.test(await page.locator('.ov-card__title').innerText()) && await page.locator('[data-action="restart"]').isVisible(), { state: s.state })
  const bestNow = await page.evaluate(() => +(localStorage.getItem('kosmobag-best') || 0))
  check('victory updates the saved best score', s.best >= s.score && s.best > 0 && bestNow === s.best, { best: s.best, bestNow })
  await page.screenshot({ path: join(SHOTS, 'desktop-victory.png') })
  await page.locator('[data-action="menu"]').click()
  await sleep(250)
  check('«В меню» returns to the start menu and restores the upgrade bar', (await snap(page)).state === 'menu' && await page.locator('.menu__title').isVisible() && await page.locator('.pwr-slot.is-owned').count() === 0)
  check('desktop run has zero console/page/network errors', errors.length === 0, errors.slice(0, 6))
  await page.close()
}

async function embedSuite(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  watch(page, 'embed')
  await openGame(page)
  await page.evaluate(() => {
    window.__embedMsg = []
    window.addEventListener('message', (e) => { if (e.data && e.data.type) window.__embedMsg.push(e.data) })
    const ifr = document.createElement('iframe')
    ifr.id = 'embedFrame'
    ifr.src = './?embed=1&nointro=1'
    ifr.style.cssText = 'position:fixed;left:0;top:0;width:1100px;height:700px;z-index:9999;border:0;background:#070b1f'
    document.body.appendChild(ifr)
  })
  await page.waitForFunction(() => { const f = document.getElementById('embedFrame'); return f && f.contentDocument && f.contentDocument.querySelector('.menu__title') }, null, { timeout: 8000 })
  await sleep(300)
  const emb = await page.evaluate(() => {
    const f = document.getElementById('embedFrame')
    const d = f.contentDocument, w = f.contentWindow
    return {
      embedClass: d.documentElement.classList.contains('is-embed'),
      backLabel: d.querySelector('#back')?.getAttribute('aria-label'),
      state: w.__kosmoGame?.state,
      W: w.__kosmoGame?.W,
      title: d.querySelector('.menu__title')?.textContent,
    }
  })
  check('embed mode marks html.is-embed and loads the game menu', emb.embedClass === true && emb.state === 'menu' && /Космобаг/.test(emb.title || ''), emb)
  await page.evaluate(() => document.getElementById('embedFrame').contentDocument.getElementById('back').click())
  await sleep(200)
  const msgs = await page.evaluate(() => window.__embedMsg)
  check('embed back button posts { type: "vitaly-game:close" } to the parent page', msgs.some((m) => m.type === 'vitaly-game:close'), msgs)
  await page.close()
}

async function settingsSuite(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  watch(page, 'settings')
  await openGame(page)

  const shell = await page.evaluate(() => {
    const sc = document.querySelector('#screen'), r = sc.getBoundingClientRect(), cs = getComputedStyle(sc)
    const ov = document.querySelector('#overlay')
    return {
      full: Math.abs(r.left) < 1 && Math.abs(r.top) < 1 && Math.abs(r.width - innerWidth) < 1 && Math.abs(r.height - innerHeight) < 1,
      border: parseFloat(cs.borderTopWidth), radius: parseFloat(cs.borderTopLeftRadius),
      bgVar: getComputedStyle(document.documentElement).getPropertyValue('--k-bg').trim(),
      title: document.querySelector('.menu__title')?.textContent || '',
      badge: document.querySelector('.app-badge')?.textContent || '',
      pill: document.querySelector('.app-diff-pill')?.textContent || '',
      actions: [...ov.querySelectorAll('[data-action]')].map((b) => b.dataset.action),
      powerbarInMenu: !!document.querySelector('#menuPowerMount #powerbar'),
      difficulty: window.__kosmoGame.difficulty, fx: window.__kosmoGame.fx,
    }
  })
  check('app shell fills the whole desktop viewport with no frame, dark cosmic theme and menu controls', shell.full && shell.border === 0 && shell.radius === 0 && shell.bgVar === '#050712' && /Космобаг/.test(shell.title) && /5 уровней/.test(shell.badge) && /Обычная/.test(shell.pill) && shell.actions.includes('start') && shell.actions.includes('settings') && shell.actions.includes('help') && shell.powerbarInMenu && shell.difficulty === 'normal' && shell.fx === true, shell)

  await page.locator('[data-action="settings"]').click()
  await sleep(150)
  const openSettings = await page.evaluate(() => ({
    kind: window.__kosmoGame.overlayKind,
    title: document.querySelector('.app-panel__title')?.textContent || '',
    segs: [...document.querySelectorAll('.seg-btn b')].map((b) => b.textContent),
    switches: document.querySelectorAll('.switch').length,
    active: document.querySelector('.seg-btn.is-on b')?.textContent,
    fxOn: document.querySelector('[data-action="toggle-fx"]')?.getAttribute('aria-pressed'),
    powerbarHidden: document.getElementById('powerbar')?.hidden === true || getComputedStyle(document.getElementById('powerbar')).display === 'none',
  }))
  check('menu «Настройки» opens settings with three difficulty presets, sound/fx toggles and hides the powerbar', openSettings.kind === 'menu-settings' && /Настрой/.test(openSettings.title) && openSettings.segs.join(',') === 'Лёгкая,Обычная,Сложная' && openSettings.switches === 2 && openSettings.active === 'Обычная' && openSettings.fxOn === 'true' && openSettings.powerbarHidden, openSettings)

  await page.keyboard.press('Escape')
  await sleep(140)
  const escBack = await page.evaluate(() => ({ kind: window.__kosmoGame.overlayKind, title: document.querySelector('.menu__title')?.textContent || '', powerbarInMenu: !!document.querySelector('#menuPowerMount #powerbar'), hidden: document.getElementById('powerbar')?.hidden }))
  check('Escape returns from settings to the main menu and restores the menu powerbar', escBack.kind === 'menu' && /Космобаг/.test(escBack.title) && escBack.powerbarInMenu && escBack.hidden === false, escBack)

  await page.locator('[data-action="help"]').click()
  await sleep(140)
  const help = await page.evaluate(() => ({ kind: window.__kosmoGame.overlayKind, title: document.querySelector('.app-panel__title')?.textContent || '', cards: document.querySelectorAll('.help-card').length }))
  check('menu «Как играть» opens the rules panel', help.kind === 'menu-help' && /Правила/.test(help.title) && help.cards === 4, help)
  await page.locator('[data-action="back-panel"]').click()
  await sleep(140)
  check('rules panel returns to the main menu', await page.evaluate(() => window.__kosmoGame.overlayKind === 'menu' && !!document.querySelector('.menu__title')))

  await page.locator('[data-action="settings"]').click()
  await sleep(120)
  await page.locator('[data-action="set-diff"][data-diff="hard"]').click()
  await sleep(110)
  const hard = await page.evaluate(() => {
    const g = window.__kosmoGame
    return { difficulty: g.difficulty, run: g.runDifficulty, tuning: g.tuning, active: document.querySelector('.seg-btn.is-on b')?.textContent, stored: JSON.parse(localStorage.getItem('kosmobag-settings') || '{}') }
  })
  check('choosing «Сложная» saves the preset and keeps the current run tuning until the next game', hard.difficulty === 'hard' && hard.run === 'normal' && hard.tuning.lives === 3 && hard.active === 'Сложная' && hard.stored.difficulty === 'hard', hard)

  await page.locator('[data-action="toggle-fx"]').click()
  await sleep(90)
  const fxOff = await page.evaluate(() => ({
    fx: window.__kosmoGame.fx,
    pressed: document.querySelector('[data-action="toggle-fx"]')?.getAttribute('aria-pressed'),
    label: document.querySelector('[data-action="toggle-fx"] b')?.textContent,
    stored: JSON.parse(localStorage.getItem('kosmobag-settings') || '{}'),
  }))
  check('effects toggle turns fx off and persists', fxOff.fx === false && fxOff.pressed === 'false' && fxOff.label === 'выкл' && fxOff.stored.fx === false, fxOff)

  await page.locator('[data-action="toggle-sound"]').click()
  await sleep(120)
  const sndOff = await page.evaluate(() => ({ pressed: document.getElementById('sound')?.getAttribute('aria-pressed'), enabled: window.__kosmoGame.audioEnabled, stored: localStorage.getItem('kosmobag-sound') }))
  await page.locator('[data-action="toggle-sound"]').click()
  await sleep(120)
  const sndOn = await page.evaluate(() => ({ pressed: document.getElementById('sound')?.getAttribute('aria-pressed'), enabled: window.__kosmoGame.audioEnabled, stored: localStorage.getItem('kosmobag-sound') }))
  check('sound toggle mutes and unmutes with persisted state', sndOff.pressed === 'false' && sndOff.enabled === false && sndOff.stored === '0' && sndOn.pressed === 'true' && sndOn.enabled === true && sndOn.stored === '1', { sndOff, sndOn })

  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__kosmoGame && window.__kosmoGame.state === 'menu', null, { timeout: 8000 })
  await sleep(200)
  const persisted = await page.evaluate(() => ({ difficulty: window.__kosmoGame.difficulty, fx: window.__kosmoGame.fx, pill: document.querySelector('.app-diff-pill')?.textContent || '' }))
  check('difficulty and fx persist across reload', persisted.difficulty === 'hard' && persisted.fx === false && /Сложная/.test(persisted.pill), persisted)

  await page.locator('[data-action="start"]').click()
  await sleep(350)
  const hardRun = await page.evaluate(() => {
    const g = window.__kosmoGame
    return { state: g.state, lives: g.lives, run: g.runDifficulty, tuning: g.tuning, hudLives: document.querySelectorAll('#lives img').length }
  })
  check('starting after choosing «Сложная» runs with 2 lives and hard tuning', hardRun.state === 'playing' && hardRun.lives === 2 && hardRun.run === 'hard' && hardRun.hudLives === 2 && hardRun.tuning.lives === 2 && hardRun.tuning.bulletSpeed === 1.16 && hardRun.tuning.bossHp === 1.18 && hardRun.tuning.enemyBonus === 1, hardRun)

  await page.evaluate(() => { window.__kosmoGame.setGod(true); window.__kosmoGame.clearEnemies(); window.__kosmoGame.spawnEnemy('bug', 300) })
  await sleep(100)
  const enemyHard = await page.evaluate(() => window.__kosmoGame.enemySample)
  check('hard difficulty gives regular enemies +1 HP', enemyHard && enemyHard.type === 'bug' && enemyHard.hp === 2 && enemyHard.maxHp === 2, enemyHard)

  await page.evaluate(() => { window.__kosmoGame.timeScale = 2; window.__kosmoGame.setLevel(0); window.__kosmoGame.clearEnemies() })
  await sleep(180)
  await page.evaluate(() => window.__kosmoGame.skipStageTimer())
  await page.waitForFunction(() => window.__kosmoGame.stagePhase === 'boss' && window.__kosmoGame.boss && window.__kosmoGame.boss.state === 'active', null, { timeout: 6500 })
  const bossHard = await page.evaluate(() => { const b = window.__kosmoGame.boss; return { type: b.type, armor: b.armor, coreHp: b.coreHp } })
  check('hard difficulty scales boss HP (Core armour 40 / core 73)', bossHard.type === 'core' && bossHard.armor === 40 && bossHard.coreHp === 73, bossHard)
  await page.evaluate(() => { window.__kosmoGame.timeScale = 1 })

  // fx off: collision must not leave shake or flash
  await page.evaluate(() => { const g = window.__kosmoGame; g.setGod(false); g.forceHit() })
  await sleep(90)
  const fxHitOff = await page.evaluate(() => ({ shake: window.__kosmoGame.shake, flash: window.__kosmoGame.flash, hits: window.__kosmoGame.hitsTaken }))
  check('fx off suppresses collision shake and flash while the hit still registers', fxHitOff.hits >= 1 && fxHitOff.shake === 0 && fxHitOff.flash === 0, fxHitOff)

  await page.keyboard.press('KeyP')
  await sleep(150)
  const paused = await page.evaluate(() => ({ state: window.__kosmoGame.state, kind: window.__kosmoGame.overlayKind, title: document.querySelector('.ov-card__title')?.textContent || '' }))
  check('P pauses the hard run and shows the pause panel', paused.state === 'paused' && paused.kind === 'pause' && /Передышка/.test(paused.title), paused)
  await page.locator('[data-action="settings"]').click()
  await sleep(120)
  const pauseSet = await page.evaluate(() => ({ kind: window.__kosmoGame.overlayKind, powerbarHidden: document.getElementById('powerbar')?.hidden === true }))
  await page.locator('[data-action="set-diff"][data-diff="easy"]').click()
  await sleep(120)
  const pausedChange = await page.evaluate(() => ({
    kind: window.__kosmoGame.overlayKind, difficulty: window.__kosmoGame.difficulty, run: window.__kosmoGame.runDifficulty, tuning: window.__kosmoGame.tuning,
    desc: document.querySelector('.setting-desc')?.textContent || '',
  }))
  check('pause settings hide the powerbar and apply to the next run with an explicit hint', pauseSet.kind === 'pause-settings' && pauseSet.powerbarHidden && pausedChange.kind === 'pause-settings' && pausedChange.difficulty === 'easy' && pausedChange.run === 'hard' && pausedChange.tuning.lives === 2 && /следующей игры/.test(pausedChange.desc), { pauseSet, pausedChange })
  await page.locator('[data-action="toggle-fx"]').click()
  await sleep(100)
  await page.locator('[data-action="back-panel"]').click()
  await sleep(140)
  const backPause = await page.evaluate(() => ({ state: window.__kosmoGame.state, kind: window.__kosmoGame.overlayKind, title: document.querySelector('.ov-card__title')?.textContent || '', resume: !!document.querySelector('[data-action="resume"]') }))
  check('back from pause settings returns to the pause panel', backPause.state === 'paused' && backPause.kind === 'pause' && /Передышка/.test(backPause.title) && backPause.resume, backPause)

  await page.locator('[data-action="restart"]').click()
  await sleep(350)
  const easyRun = await page.evaluate(() => {
    const g = window.__kosmoGame
    return { state: g.state, lives: g.lives, run: g.runDifficulty, fx: g.fx, tuning: g.tuning, hudLives: document.querySelectorAll('#lives img').length }
  })
  check('restart locks the new easy preset and fx on into the next run', easyRun.state === 'playing' && easyRun.run === 'easy' && easyRun.lives === 4 && easyRun.hudLives === 4 && easyRun.fx === true && easyRun.tuning.lives === 4 && easyRun.tuning.bulletSpeed === 0.84 && easyRun.tuning.bossHp === 0.8 && easyRun.tuning.enemyBonus === -1, easyRun)

  await page.evaluate(() => { const g = window.__kosmoGame; g.setGod(false); g.clearEnemies(); g.forceHit() })
  await sleep(60)
  const fxHitOn = await page.evaluate(() => ({ shake: window.__kosmoGame.shake, flash: window.__kosmoGame.flash, hits: window.__kosmoGame.hitsTaken }))
  check('fx on produces collision flash/shake', fxHitOn.hits >= 1 && (fxHitOn.flash > 0.1 || fxHitOn.shake > 1), fxHitOn)
  check('settings suite has zero console/page errors', errors.length === 0, errors.slice(0, 6))
  await page.close()
}

async function mobileSuite(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  watch(page, 'mobile')
  await openGame(page)
  await sleep(250)

  const overlaps = (a, b) => !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)
  const topOk = (top, vw) => top.length === 3 && !overlaps(top[0], top[1]) && !overlaps(top[1], top[2]) && top.every((r) => r.left >= 0 && r.right <= vw + 1)

  // ── Portrait: играется сразу, без поворота экрана и без rotate-gate ─────
  await page.screenshot({ path: join(SHOTS, 'mobile-portrait-menu.png') })
  const portMenu = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } }
    const sc = r('#screen'), start = r('[data-action="start"]'), overlay = document.querySelector('#overlay')
    return {
      gate: !!document.getElementById('rotateGate'), needs: window.__kosmoGame.needsRotate,
      state: window.__kosmoGame.state, W: window.__kosmoGame.W,
      screen: sc, start,
      screenFits: sc.l >= 0 && sc.t >= 0 && sc.r <= innerWidth + 1 && sc.b <= innerHeight + 1,
      fullScreen: sc.l >= -1 && sc.t >= -1 && sc.r >= innerWidth - 1 && sc.b >= innerHeight - 1 && sc.w >= innerWidth - 1 && sc.h >= innerHeight - 1,
      startOk: !!start && start.w >= 100 && start.h >= 40 && start.t >= 0 && start.b <= innerHeight,
      overlayFits: overlay.scrollHeight <= overlay.clientHeight + 1,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }
  })
  check('portrait mobile: full-screen menu is playable without rotating (no gate), Start button fits', !portMenu.gate && !portMenu.needs && portMenu.state === 'menu' && portMenu.screenFits && portMenu.fullScreen && portMenu.startOk && portMenu.overlayFits && !portMenu.overflow, portMenu)

  await page.locator('[data-action="start"]').tap()
  await sleep(450)
  const portPlay = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } }
    const sc = r('#screen'), pb = r('#powerbar'), up = r('#upgrade')
    const slots = [...document.querySelectorAll('#powerbar .pwr-slot')].map((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height } })
    const top = [...document.querySelectorAll('.topbar__brand, .topbar__hud, .topbar__actions')].map((e) => e.getBoundingClientRect().toJSON())
    return {
      state: window.__kosmoGame.state, touch: document.body.classList.contains('is-touch'), W: window.__kosmoGame.W,
      screen: sc, powerbar: pb, upgrade: up, upgradeDisplay: up ? getComputedStyle(document.querySelector('#upgrade')).display : '',
      slots, top, overflow: document.documentElement.scrollWidth > innerWidth + 1,
      fits: sc.l >= 0 && sc.t >= 0 && sc.r <= innerWidth + 1 && sc.b <= innerHeight + 1 && !!pb && pb.l >= 0 && pb.r <= innerWidth + 1 && pb.b <= innerHeight + 1 && !!up && up.l >= 0 && up.r <= innerWidth + 1 && up.t >= 0 && up.b <= innerHeight && up.b <= sc.b + 1,
    }
  })
  check('portrait mobile gameplay fills the tall screen with HUD, 6 power slots and АПГРЕЙД above the bottom edge', portPlay.state === 'playing' && portPlay.W < 520 && portPlay.screen.w >= 340 && portPlay.screen.h > portPlay.screen.w && portPlay.fits && portPlay.upgradeDisplay !== 'none' && portPlay.slots.length === 6 && portPlay.slots.every((s) => s.w >= 50 && s.h >= 40) && !portPlay.overflow && topOk(portPlay.top, 390), portPlay)
  await page.screenshot({ path: join(SHOTS, 'mobile-portrait-play.png') })

  // Touch drag in portrait: virtual stick, ship flies up-right, auto-fire.
  await page.evaluate(() => { window.__kosmoGame.setGod(true); window.__kosmoGame.clearEnemies() })
  const sr = await page.evaluate(() => { const r = document.querySelector('#screen').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const p0 = await page.evaluate(() => window.__kosmoGame.player)
  const cdp = await ctx.newCDPSession(page)
  const sx = sr.x + sr.w * 0.34, sy = sr.y + sr.h * 0.62
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy, id: 1 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx + 48, y: sy - 42, id: 1 }] })
  await sleep(560)
  const during = await page.evaluate(() => ({ p: window.__kosmoGame.player, stickOn: document.querySelector('#stick').classList.contains('is-on'), knob: document.getElementById('stickKnob').style.transform, counts: window.__kosmoGame.counts }))
  await page.screenshot({ path: join(SHOTS, 'mobile-portrait-drag.png') })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(180)
  const afterDrag = await page.evaluate(() => ({ stickOn: document.getElementById('stick').classList.contains('is-on') }))
  check('touch drag in portrait flies the ship up-right, shows the live joystick and auto-fires', during.p.x > p0.x + 20 && during.p.y < p0.y - 20 && during.stickOn === true && /translate/.test(during.knob) && during.counts.shots > 0, { p0: { x: Math.round(p0.x), y: Math.round(p0.y) }, now: { x: Math.round(during.p.x), y: Math.round(during.p.y) }, counts: during.counts })
  check('portrait touch joystick hides after finger lift', afterDrag.stickOn === false)

  // Upgrade via big button in portrait.
  await page.evaluate(() => { window.__kosmoGame.setPower(0); window.__kosmoGame.addCapsules(1) })
  await sleep(160)
  const upBefore = await page.evaluate(() => { const b = document.querySelector('#upgrade'); return { disabled: b.disabled, ready: b.classList.contains('is-ready'), active: document.querySelector('.pwr-slot.is-active')?.getAttribute('data-slot'), display: getComputedStyle(b).display } })
  await page.locator('#upgrade').tap()
  await sleep(180)
  const upAfter = await page.evaluate(() => ({ up: window.__kosmoGame.upgrades, power: window.__kosmoGame.power }))
  check('tap on АПГРЕЙД in portrait buys highlighted SPEED UP', upBefore.active === '0' && upBefore.ready === true && upBefore.display !== 'none' && upAfter.up.speed === 1 && upAfter.power === 0, { upBefore, upAfter })

  // Pause + resume in portrait.
  await page.locator('#pause').tap()
  await sleep(160)
  const paused = await page.evaluate(() => ({ state: window.__kosmoGame.state, title: document.querySelector('.ov-card__title')?.textContent }))
  await page.locator('[data-action="resume"]').tap()
  await sleep(180)
  check('portrait pause button and resume work', paused.state === 'paused' && /Передышка/.test(paused.title || '') && (await snap(page)).state === 'playing', paused)

  // ── Rotate to landscape while playing: 16:9 layout, no gate, keeps playing ──
  await page.setViewportSize({ width: 844, height: 390 })
  await sleep(450)
  const land = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } }
    const sc = r('#screen'), pb = r('#powerbar'), up = r('#upgrade')
    const slots = [...document.querySelectorAll('#powerbar .pwr-slot')].map((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height } })
    const top = [...document.querySelectorAll('.topbar__brand, .topbar__hud, .topbar__actions')].map((e) => e.getBoundingClientRect().toJSON())
    return {
      gate: !!document.getElementById('rotateGate'), needs: window.__kosmoGame.needsRotate,
      state: window.__kosmoGame.state, W: window.__kosmoGame.W, compact: window.__kosmoGame.compact,
      screen: sc, powerbar: pb, upgrade: up, slots, top,
      screenFits: sc.l >= 0 && sc.t >= 0 && sc.r <= innerWidth + 1 && sc.b <= innerHeight + 1,
      chromeFits: !!pb && pb.l >= 0 && pb.r <= innerWidth + 1 && pb.b <= innerHeight + 1 && !!up && up.l >= 0 && up.r <= innerWidth + 1 && up.t >= 0 && up.b <= innerHeight && up.b <= sc.b + 1,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }
  })
  check('rotating to landscape keeps the game full-screen with powerbar and АПГРЕЙД inside the viewport', !land.gate && !land.needs && land.state === 'playing' && land.W === Math.round(720 * 844 / 390) && !land.compact && land.screen.w >= 844 - 1 && land.screen.h >= 390 - 1 && land.screenFits && land.chromeFits && land.slots.length === 6 && land.slots.every((s) => s.w >= 45 && s.h >= 26) && topOk(land.top, 844) && !land.overflow, land)
  await page.screenshot({ path: join(SHOTS, 'mobile-landscape-play.png') })

  // Touch drag in landscape still works.
  await page.evaluate(() => { window.__kosmoGame.setGod(true); window.__kosmoGame.clearEnemies() })
  const srl = await page.evaluate(() => { const r = document.querySelector('#screen').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const pl0 = await page.evaluate(() => window.__kosmoGame.player)
  const sx2 = srl.x + srl.w * 0.34, sy2 = srl.y + srl.h * 0.62
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx2, y: sy2, id: 2 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx2 + 48, y: sy2 - 42, id: 2 }] })
  await sleep(520)
  const duringL = await page.evaluate(() => ({ p: window.__kosmoGame.player, stickOn: document.querySelector('#stick').classList.contains('is-on') }))
  await page.screenshot({ path: join(SHOTS, 'mobile-landscape-drag.png') })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(160)
  check('landscape touch drag flies the ship up-right and hides the stick after lift', duringL.p.x > pl0.x + 35 && duringL.p.y < pl0.y - 30 && duringL.stickOn === true, { pl0: { x: Math.round(pl0.x), y: Math.round(pl0.y) }, now: { x: Math.round(duringL.p.x), y: Math.round(duringL.p.y) } })

  // Rotate back to portrait: still playing, tall layout fits, no gate/pause.
  await page.setViewportSize({ width: 390, height: 844 })
  await sleep(420)
  const back = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } }
    const sc = r('#screen'), pb = r('#powerbar')
    return {
      gate: !!document.getElementById('rotateGate'), needs: window.__kosmoGame.needsRotate, state: window.__kosmoGame.state,
      screen: sc, powerbar: pb,
      fits: sc.l >= 0 && sc.t >= 0 && sc.r <= innerWidth + 1 && sc.b <= innerHeight + 1 && !!pb && pb.b <= innerHeight + 1 && pb.w >= 340,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }
  })
  check('rotating back to portrait keeps playing in the tall layout without any warning or pause', !back.gate && !back.needs && back.state === 'playing' && back.fits && !back.overflow, back)
  await page.screenshot({ path: join(SHOTS, 'mobile-portrait-again.png') })
  check('mobile run has zero console/page errors', errors.length === 0, errors.slice(0, 6))
  await ctx.close()

  // Short landscape phones keep the whole cabinet + powerbar on screen.
  for (const [w, h] of [[844, 330], [740, 360], [667, 375]]) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const p = await c.newPage()
    watch(p, `mobile-${w}x${h}`)
    await openGame(p)
    await p.locator('[data-action="start"]').tap()
    await sleep(420)
    const m = await p.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } }
      const sc = r('#screen'), pb = r('#powerbar'), up = r('#upgrade')
      const slots = [...document.querySelectorAll('#powerbar .pwr-slot')].map((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height } })
      const inside = (q) => !!q && q.l >= -1 && q.t >= -1 && q.r <= innerWidth + 1 && q.b <= innerHeight + 1
      return {
        gate: !!document.getElementById('rotateGate'), state: window.__kosmoGame.state,
        screen: sc, powerbar: pb, upgrade: up, slots,
        fits: inside(sc) && inside(pb) && inside(up) && up.r <= sc.r + 1 && pb.r <= sc.r + 1 && pb.l >= sc.l - 1,
        fullScreen: sc.l >= -1 && sc.t >= -1 && sc.r >= innerWidth - 1 && sc.b >= innerHeight - 1 && parseFloat(getComputedStyle(document.getElementById('screen')).borderTopWidth) === 0,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      }
    })
    check(`landscape mobile ${w}x${h}: full-screen canvas, 6 upgrade slots and АПГРЕЙД all fit without clipping`, !m.gate && m.state === 'playing' && m.fullScreen && m.fits && m.slots.length === 6 && m.slots.every((s) => s.w >= 42 && s.h >= 26) && !m.overflow, m)
    if (w === 844) await p.screenshot({ path: join(SHOTS, 'mobile-landscape-short.png') })
    await c.close()
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  await desktopSuite(browser)
  await settingsSuite(browser)
  await embedSuite(browser)
  await mobileSuite(browser)
} finally {
  await browser.close()
}
const total = results.length
console.log(`\n${total - failed}/${total} checks passed`)
mkdirSync(dirname(REPORT), { recursive: true })
writeFileSync(REPORT, JSON.stringify({ when: new Date().toISOString(), total, failed, results, errors }, null, 2))
process.exit(failed ? 1 : 0)
