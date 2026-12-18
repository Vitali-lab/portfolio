#!/usr/bin/env node
// Browser QA for «Багмен» (viewer/game).
// Usage: node scripts/qa_game.mjs [--base=http://localhost:8765/game/] [--shots=docs/game/shots]
// Requires Playwright + Google Chrome. The static hero server is expected on :8765.

import { createRequire } from 'node:module'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}
const BASE = argOf('base', 'http://localhost:8765/game/')
const SHOTS = resolve(ROOT, argOf('shots', 'docs/game/shots'))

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

const snap = (page) => page.evaluate(() => {
  const g = window.__vitalyGame
  return {
    state: g.state, score: g.score, lives: g.lives, level: g.level,
    remaining: g.remaining, power: g.power, bonus: g.bonus,
    effects: g.effects, invuln: g.invuln, flash: g.flash,
    pac: g.pac, ghosts: g.ghosts, mapId: g.mapId, mapName: g.mapName,
    info: g.levelInfo,
  }
})

async function openGame(page, path = BASE) {
  await page.goto(path + '?test=1', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__vitalyGame && window.__vitalyGame.state === 'menu', null, { timeout: 8000 })
}

async function desktopSuite(browser) {
  mkdirSync(SHOTS, { recursive: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  watch(page, 'desktop')
  await openGame(page)
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(SHOTS, 'desktop-menu.png') })

  let s = await snap(page)
  check('loads into menu with the Багмен title', s.state === 'menu' && await page.locator('.ov-title').innerText().then((t) => /Багмен/.test(t)))
  check('5 distinct 23x27 maps are exposed', s.info.maps.length === 5 && new Set(s.info.maps).size === 5 && s.info.cols === 23 && s.info.rows === 27, s.info.maps)
  check('menu fills the board with food for the current map', s.remaining === s.info.totalFood && s.remaining >= 230, { remaining: s.remaining, total: s.info.totalFood })
  check('pause button disabled in menu', await page.locator('#pause').isDisabled())
  check('lives HUD shows 3 heroes', await page.locator('#lives img').count() === 3)

  // Start via button, ready state, then auto-move left and eat.
  await page.locator('[data-action="start"]').click()
  await sleep(150)
  s = await snap(page)
  check('play click enters ready state and hides overlay', s.state === 'ready' && await page.locator('#overlay').isHidden(), s.state)
  const firstMap = s.mapId
  const firstTotal = s.info.totalFood
  await page.waitForFunction(() => window.__vitalyGame.state === 'playing', null, { timeout: 5000 })
  await page.evaluate(() => window.__vitalyGame.parkGhosts())
  await sleep(600)
  s = await snap(page)
  check('hero starts moving left, faces left upright and eats food', s.pac.x < 10.5 && s.pac.dir === 'left' && s.pac.facing === -1 && s.score >= 10 && s.remaining < firstTotal, { pac: s.pac, score: s.score, remaining: s.remaining })

  // Chomp frames cycle while moving.
  const frames = new Set()
  for (let i = 0; i < 18; i++) {
    const p = await page.evaluate(() => window.__vitalyGame.pac)
    frames.add(p.frame)
    await sleep(25)
  }
  check('chomp animation cycles closed/half/open frames', frames.has(1) && frames.has(2), [...frames])

  // Steering: arrow key reverses & flips facing, WASD steers back.
  await page.locator('#board').click({ position: { x: 20, y: 20 } }).catch(() => {})
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => window.__vitalyGame.pac && window.__vitalyGame.pac.dir === 'right', null, { timeout: 2000 })
  const right1 = (await snap(page)).pac
  await sleep(280)
  const right2 = (await snap(page)).pac
  check('arrow key steers right, sprite flips without rotating', right2.dir === 'right' && right2.facing === 1 && right2.x > right1.x, { right1, right2 })
  await page.keyboard.press('KeyA')
  await page.waitForFunction(() => window.__vitalyGame.pac && window.__vitalyGame.pac.dir === 'left', null, { timeout: 2000 })
  const left1 = (await snap(page)).pac
  await sleep(260)
  const left2 = (await snap(page)).pac
  check('WASD steers left, sprite mirrors upright', left2.dir === 'left' && left2.facing === -1 && left2.x < left1.x, { left1, left2 })

  // Pause with keyboard and button; frozen while paused.
  await page.keyboard.press('KeyP')
  await sleep(120)
  const paused1 = await snap(page)
  await sleep(350)
  const paused2 = await snap(page)
  check('P pauses the game and freezes movement', paused1.state === 'paused' && paused2.pac.x === paused1.pac.x && await page.locator('.ov-title').isVisible())
  await page.keyboard.press('KeyP')
  await sleep(120)
  check('P resumes the game', (await snap(page)).state === 'playing' && await page.locator('#overlay').isHidden())
  await page.locator('#pause').click()
  check('pause button pauses', (await snap(page)).state === 'paused')
  const pauseCopy = await page.locator('.ov-copy').innerText()
  check('pause overlay shows current map name', /карта «/.test(pauseCopy), pauseCopy)
  await page.locator('[data-action="resume"]').click()
  await sleep(100)
  check('resume button continues', (await snap(page)).state === 'playing')
  await page.evaluate(() => window.__vitalyGame.parkGhosts())

  // Power pellet via deterministic teleport to the map's own power tile.
  s = await snap(page)
  const powerTiles = s.info.powerTiles
  check('map has 4 power logos', powerTiles.length === 4, powerTiles)
  const scoreBefore = s.score
  await page.evaluate((t) => window.__vitalyGame.teleport(t.x, t.y, 'left'), powerTiles[0])
  await page.waitForFunction(() => window.__vitalyGame.power > 0, null, { timeout: 2000 })
  await sleep(60)
  s = await snap(page)
  check('power pellet activates energy mode', s.power > 2.5 && s.power <= 7.4, s.power)
  check('power pellet gives 50 points', s.score === scoreBefore + 50, { before: scoreBefore, after: s.score })
  check('ghosts turn frightened on power pellet', s.ghosts.every((g) => g.state === 'eaten' || g.frightened), s.ghosts)
  await page.screenshot({ path: join(SHOTS, 'desktop-power.png') })

  // Eat a frightened ghost -> +200 and eaten state.
  const scoreBeforeGhost = (await snap(page)).score
  await page.evaluate(() => {
    const g = window.__vitalyGame
    const p = g.pac
    g.parkGhosts()
    g.setPower(0)
    g.teleport(p.x, p.y, 'left')
    g.setGhost('bug', p.x, p.y, 'normal')
    g.setPower(5)
  })
  await page.waitForFunction(() => window.__vitalyGame.ghosts.find((g) => g.id === 'bug').state === 'eaten', null, { timeout: 2000 })
  s = await snap(page)
  check('eating a frightened ghost gives 200 points', s.score === scoreBeforeGhost + 200, { before: scoreBeforeGhost, after: s.score })
  check('eaten ghost disappears from the board', s.ghosts.find((g) => g.id === 'bug').state === 'eaten')
  await page.screenshot({ path: join(SHOTS, 'desktop-eat-ghost.png') })
  await page.waitForFunction(() => {
    const g = window.__vitalyGame.ghosts.find((g) => g.id === 'bug')
    return g.state !== 'eaten' && (g.state === 'house' || g.state === 'leaving' || g.state === 'normal')
  }, null, { timeout: 8000 })

  // Regression: when energy runs out, all energy visuals must disappear.
  await page.evaluate(() => window.__vitalyGame.setPower(0.35))
  await sleep(850)
  s = await snap(page)
  check('energy mode ends cleanly: no blue ghosts and no leftover flash overlay', s.state === 'playing' && s.power === 0 && s.flash < 0.05 && s.ghosts.every((g) => !g.frightened), { power: s.power, flash: s.flash, ghosts: s.ghosts.map((g) => ({ id: g.id, f: g.frightened })) })

  // Power-up effect: turbo (+38% speed).
  await page.evaluate(() => {
    const g = window.__vitalyGame
    g.parkGhosts(); g.clearEffects(); g.setPower(0)
    g.teleport(20, 19, 'left')
  })
  await sleep(80)
  const turboStart = (await snap(page)).pac
  await page.evaluate(() => window.__vitalyGame.grantEffect('turbo', 6))
  await sleep(420)
  const turboEnd = (await snap(page)).pac
  const turboDist = turboStart.x - turboEnd.x
  check('turbo effect speeds the hero up', turboEnd.dir === 'left' && turboDist > 3.0 && turboDist < 4.6, { turboStart, turboEnd, turboDist })

  // Power-up effect: debug (ghosts slowed to 55%).
  await page.evaluate(() => {
    const g = window.__vitalyGame
    g.parkGhosts(); g.clearEffects(); g.setPower(0)
    g.teleport(2, 19, 'left')
    g.setGhost('bug', 16, 19, 'normal')
    g.grantEffect('slow', 5)
  })
  await sleep(420)
  let bug = (await snap(page)).ghosts.find((g) => g.id === 'bug')
  const slowDist = 16 - bug.x
  check('debug effect slows ghosts down', slowDist > 0.55 && slowDist < 1.65, { slowDist, bug })
  await page.evaluate(() => {
    const g = window.__vitalyGame
    g.clearEffects()
    g.setGhost('bug', 16, 19, 'normal')
  })
  await sleep(420)
  bug = (await snap(page)).ghosts.find((g) => g.id === 'bug')
  const fastDist = 16 - bug.x
  check('ghosts run at normal speed without debug', fastDist > 1.7 && fastDist > slowDist * 1.35, { slowDist, fastDist, bug })

  // Power-up effect: ×2 score doubles food points.
  const kept = await page.evaluate(() => window.__vitalyGame.leaveOnlyFood(2))
  const beforeDouble = (await snap(page)).score
  await page.evaluate((tile) => {
    const g = window.__vitalyGame
    g.clearEffects(); g.parkGhosts(); g.setPower(0)
    g.grantEffect('double', 10)
    g.eatAt(tile.x, tile.y)
  }, kept[0])
  s = await snap(page)
  check('×2 score effect doubles food points', s.score === beforeDouble + 20 && s.effects.double > 0, { before: beforeDouble, after: s.score, effects: s.effects })

  // Power-up effect: shield absorbs one hit and leaves the hero alive.
  await page.evaluate(() => {
    const g = window.__vitalyGame
    g.clearEffects(); g.parkGhosts(); g.setPower(0)
    g.teleport(11, 19, 'right')
    g.grantEffect('shield', 12); g.grantEffect('turbo', 6); g.grantEffect('double', 10)
  })
  await sleep(160)
  await page.screenshot({ path: join(SHOTS, 'desktop-effects.png') })
  const shieldBefore = await snap(page)
  await page.evaluate(() => {
    const g = window.__vitalyGame
    const p = g.pac
    g.setGhost('merge', p.x, p.y, 'normal')
  })
  await page.waitForFunction(() => window.__vitalyGame.effects.shield === 0 && window.__vitalyGame.invuln > 0, null, { timeout: 2000 })
  s = await snap(page)
  check('shield absorbs one hit and keeps the life', s.lives === shieldBefore.lives && s.state === 'playing' && s.effects.shield === 0 && s.ghosts.find((g) => g.id === 'merge').state === 'house', { livesBefore: shieldBefore.lives, lives: s.lives, state: s.state, effects: s.effects, ghosts: s.ghosts })

  // Bonus logo spawns at 45 eaten under the house, grants points + a random effect.
  await page.evaluate(() => {
    const g = window.__vitalyGame
    g.parkGhosts(); g.clearEffects(); g.setPower(0); g.setEaten(45)
  })
  await sleep(80)
  s = await snap(page)
  check('bonus logo appears at the map bonus tile after 45 foods', !!s.bonus && s.bonus.x === s.info.bonus.x && s.bonus.y === s.info.bonus.y && typeof s.bonus.effect === 'string', { bonus: s.bonus, expected: s.info.bonus })
  const bonusFx = s.bonus.effect
  const bonusValue = s.bonus.value
  const bonusScore = s.score
  await page.evaluate((b) => {
    const g = window.__vitalyGame
    g.parkGhosts()
    g.setPower(0)
    g.teleport(b.x, b.y, 'right')
  }, s.info.bonus)
  await page.waitForFunction(() => window.__vitalyGame.bonus === null, null, { timeout: 2000 })
  s = await snap(page)
  check('bonus logo grants points and its power-up effect', s.score >= bonusScore + bonusValue && s.effects[bonusFx] > 0, { fx: bonusFx, before: bonusScore, after: s.score, value: bonusValue, effects: s.effects })

  // Death: normal ghost collision -> dying -> respawn with one less life.
  await page.evaluate(() => {
    const g = window.__vitalyGame
    g.parkGhosts()
    g.clearEffects()
    g.setPower(0)
    const p = g.pac
    g.setGhost('merge', p.x, p.y, 'normal')
  })
  await page.waitForFunction(() => window.__vitalyGame.state === 'dying', null, { timeout: 1500 })
  await sleep(250)
  await page.screenshot({ path: join(SHOTS, 'desktop-dying.png') })
  await page.waitForFunction(() => window.__vitalyGame.state === 'playing' || window.__vitalyGame.state === 'ready', null, { timeout: 5000 })
  s = await snap(page)
  check('collision costs a life and respawns', s.lives === 2 && (s.state === 'ready' || s.state === 'playing'), { lives: s.lives, state: s.state })
  await page.waitForFunction(() => window.__vitalyGame.state === 'playing', null, { timeout: 4000 })
  await page.evaluate(() => window.__vitalyGame.parkGhosts())

  // Level clear: leave one food, eat it, level increments with a DIFFERENT random map.
  const prevMap = (await snap(page)).mapId
  const left = await page.evaluate(() => window.__vitalyGame.leaveOnlyFood(1))
  await page.evaluate((tile) => window.__vitalyGame.eatAt(tile.x, tile.y), left[0])
  await sleep(150)
  s = await snap(page)
  check('last food triggers level clear overlay with map name', s.state === 'levelclear' && s.remaining === 0 && /«/.test(await page.locator('.ov-kicker').innerText()), { state: s.state, kicker: await page.locator('.ov-kicker').innerText() })
  await page.waitForFunction(() => window.__vitalyGame.level === 2, null, { timeout: 4000 })
  s = await snap(page)
  check('level 2 loads a different random map with fresh food', s.level === 2 && s.mapId !== prevMap && s.remaining === s.info.totalFood && s.remaining >= 230 && s.state === 'ready', { level: s.level, prevMap, mapId: s.mapId, remaining: s.remaining, total: s.info.totalFood, state: s.state })
  await page.waitForFunction(() => window.__vitalyGame.state === 'playing', null, { timeout: 4000 })
  await page.evaluate(() => window.__vitalyGame.parkGhosts())

  // Game over: one life left -> death -> overlay -> restart.
  await page.evaluate(() => {
    const g = window.__vitalyGame
    g.parkGhosts()
    g.clearEffects()
    g.setLives(1)
    g.setPower(0)
    const p = g.pac
    g.setGhost('null', p.x, p.y, 'normal')
  })
  await page.waitForFunction(() => window.__vitalyGame.state === 'dying', null, { timeout: 1500 })
  await page.waitForFunction(() => window.__vitalyGame.state === 'gameover', null, { timeout: 5000 })
  await sleep(500)
  await page.screenshot({ path: join(SHOTS, 'desktop-gameover.png') })
  s = await snap(page)
  check('game over overlay shows final stats', s.state === 'gameover' && await page.locator('.ov-stat').count() === 3 && /Баги/.test(await page.locator('.ov-title').innerText()))
  const bestText = await page.locator('#best').innerText()
  check('best score is kept in HUD', bestText.replace(/\s/g, '') === String(Math.max(s.score, 0)))
  await page.locator('[data-action="restart"]').click()
  await sleep(200)
  s = await snap(page)
  check('restart resets score, lives and level', s.state === 'ready' && s.score === 0 && s.lives === 3 && s.level === 1, { state: s.state, score: s.score, lives: s.lives, level: s.level })

  // Final desktop play screenshot.
  await page.waitForFunction(() => window.__vitalyGame.state === 'playing', null, { timeout: 4000 })
  await page.evaluate(() => window.__vitalyGame.parkGhosts(2))
  await sleep(650)
  await page.screenshot({ path: join(SHOTS, 'desktop-play.png') })
  await page.close()
}

async function mobileSuite(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  watch(page, 'mobile')
  await openGame(page)
  await page.waitForTimeout(250)

  // ── Portrait: предупреждение «поверни телефон горизонтально» ─────────────
  await page.screenshot({ path: join(SHOTS, 'mobile-portrait-warning.png') })
  const gate = await page.evaluate(() => {
    const g = document.getElementById('rotateGate')
    const r = g ? g.getBoundingClientRect() : null
    const btn = document.getElementById('rotateGateBtn')
    const br = btn ? btn.getBoundingClientRect() : null
    return {
      visible: !!g && getComputedStyle(g).display !== 'none' && r.width >= 380 && r.height >= 840,
      blocked: !!window.__vitalyGame?.needsRotate, gateVisible: !!window.__vitalyGame?.rotateGateVisible,
      title: g?.querySelector('.rotate-gate__title')?.textContent || '',
      text: g?.querySelector('.rotate-gate__text')?.textContent || '',
      btn: br ? { w: Math.round(br.width), h: Math.round(br.height) } : null,
      state: window.__vitalyGame?.state,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }
  })
  check('mobile portrait: rotate-screen warning blocks portrait play', gate.visible && gate.blocked && gate.gateVisible && /Поверни телефон горизонтально/.test(gate.title) && /широкого экрана/.test(gate.text) && gate.btn && gate.btn.h >= 40 && gate.btn.w >= 120 && gate.state === 'menu' && !gate.overflow, gate)

  // ── Rotate to landscape: warning hides, board + dpad fit side by side ────
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForFunction(() => !window.__vitalyGame.needsRotate, null, { timeout: 3000 })
  await page.waitForTimeout(380)
  await page.screenshot({ path: join(SHOTS, 'mobile-landscape-menu.png') })
  const layout = await page.evaluate(() => {
    const screen = document.getElementById('screen').getBoundingClientRect()
    const board = document.getElementById('board').getBoundingClientRect()
    const touch = document.getElementById('touch').getBoundingClientRect()
    const overlay = document.querySelector('.ov-card').getBoundingClientRect()
    const L = window.GameLevels
    const gateEl = document.getElementById('rotateGate')
    return {
      vw: innerWidth, vh: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      gateHidden: getComputedStyle(gateEl).display === 'none',
      screen: { top: screen.top, bottom: screen.bottom, left: screen.left, right: screen.right, w: screen.width, h: screen.height },
      board: { w: board.width, h: board.height },
      touch: { top: touch.top, bottom: touch.bottom, left: touch.left, right: touch.right, h: touch.height, w: touch.width, display: getComputedStyle(document.getElementById('touch')).display },
      overlap: !(touch.left >= screen.right - 1 || screen.left >= touch.right - 1),
      overlayFits: overlay.top >= screen.top - 1 && overlay.bottom <= screen.bottom + 1,
      tileCss: board.width / (L.COLS + 0.5),
      dpadBtn: document.querySelector('.dpad__btn').getBoundingClientRect().width,
      dpad: document.getElementById('dpad').getBoundingClientRect().toJSON(),
      iconBtn: document.querySelector('.icon-btn').getBoundingClientRect().width,
      playBtnH: document.querySelector('[data-action="start"]').getBoundingClientRect().height,
    }
  })
  check('mobile landscape: rotate warning hides and nothing overflows', layout.gateHidden && layout.scrollW <= layout.vw, layout)
  check('mobile landscape: board fits the screen and sits beside the dpad', layout.screen.left >= 0 && layout.screen.right <= layout.vw && layout.screen.top >= 0 && layout.screen.bottom <= layout.vh && layout.screen.w >= 250 && layout.screen.h >= 300 && layout.screen.h > layout.screen.w, layout.screen)
  check('mobile landscape: dpad is visible, right of the board and thumb-sized', layout.touch.display === 'flex' && !layout.overlap && layout.touch.left >= layout.screen.right - 1 && layout.touch.right <= layout.vw && layout.touch.bottom <= layout.vh && layout.touch.h > 120 && layout.dpadBtn >= 40 && layout.dpadBtn <= 62, { touch: layout.touch, dpadBtn: layout.dpadBtn })
  check('mobile landscape: game tile stays readable and menu overlay fits', layout.tileCss >= 11 && layout.overlayFits, { tile: layout.tileCss, overlayFits: layout.overlayFits })
  check('mobile landscape: HUD buttons and CTA are touch-sized', layout.iconBtn >= 32 && layout.playBtnH >= 40, { iconBtn: layout.iconBtn, playBtnH: layout.playBtnH })

  await page.locator('[data-action="start"]').tap()
  await page.waitForFunction(() => window.__vitalyGame.state === 'playing', null, { timeout: 6000 })
  await page.evaluate(() => window.__vitalyGame.parkGhosts())
  await page.waitForTimeout(450)
  await page.locator('.dpad__btn--right').tap()
  await page.waitForFunction(() => window.__vitalyGame.pac && window.__vitalyGame.pac.dir === 'right', null, { timeout: 2000 })
  let s = await snap(page)
  check('mobile landscape: tapping the right dpad button steers right and flips facing', s.pac.dir === 'right' && s.pac.facing === 1, s.pac)

  // Whole-pad pointer handling: press down, slide thumb to left without lifting.
  const padCenters = await page.evaluate(() => {
    const center = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
    return { down: center('.dpad__btn--down'), left: center('.dpad__btn--left') }
  })
  await page.evaluate(({ down, left }) => {
    const dpad = document.getElementById('dpad')
    dpad.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 7, clientX: down.x, clientY: down.y, bubbles: true, cancelable: true }))
    dpad.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', pointerId: 7, clientX: left.x, clientY: left.y, bubbles: true, cancelable: true }))
  }, padCenters)
  await page.waitForFunction(() => window.__vitalyGame.pac?.dir === 'left', null, { timeout: 1500 }).catch(() => {})
  const slideHeld = await page.evaluate(() => ({
    dir: window.__vitalyGame.pac?.dir,
    leftPressed: document.querySelector('.dpad__btn--left').classList.contains('is-pressed'),
    downPressed: document.querySelector('.dpad__btn--down').classList.contains('is-pressed'),
  }))
  await page.evaluate(() => {
    document.getElementById('dpad').dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 7, bubbles: true }))
  })
  const slideReleased = await page.evaluate(() => document.querySelectorAll('.dpad__btn.is-pressed').length === 0)
  check('mobile landscape: dpad captures the press, slides between directions and releases cleanly', slideHeld.dir === 'left' && slideHeld.leftPressed && !slideHeld.downPressed && slideReleased, { slideHeld, slideReleased })

  // Swipe left on the canvas -> hero reverses to the left.
  const box = await page.locator('#board').boundingBox()
  await page.evaluate(({ x, y }) => {
    const c = document.getElementById('board')
    c.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }))
    c.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', clientX: x - 80, clientY: y + 4, bubbles: true }))
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
  await page.waitForFunction(() => window.__vitalyGame.pac && window.__vitalyGame.pac.dir === 'left', null, { timeout: 2000 })
  s = await snap(page)
  check('mobile landscape: swipe steers left and flips facing', s.pac.dir === 'left' && s.pac.facing === -1, s.pac)
  await page.screenshot({ path: join(SHOTS, 'mobile-play.png') })

  // Rotating back to portrait during play pauses and shows the warning; rotating back resumes.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => window.__vitalyGame.needsRotate, null, { timeout: 3000 })
  await page.waitForTimeout(220)
  const gateBack = await page.evaluate(() => ({ state: window.__vitalyGame.state, gate: window.__vitalyGame.rotateGateVisible, needs: window.__vitalyGame.needsRotate }))
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForFunction(() => !window.__vitalyGame.needsRotate, null, { timeout: 3000 })
  await page.waitForTimeout(320)
  const resumed = await page.evaluate(() => ({ state: window.__vitalyGame.state, gate: window.__vitalyGame.rotateGateVisible }))
  check('mobile: rotating to portrait pauses with warning, rotating back to landscape auto-resumes', gateBack.gate && gateBack.state === 'paused' && !resumed.gate && resumed.state === 'playing', { gateBack, resumed })
  await ctx.close()

  // Smaller phones in landscape keep everything on screen with a readable tile.
  for (const [w, h] of [[740, 360], [667, 375]]) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const p = await c.newPage()
    watch(p, `mobile-${w}x${h}`)
    await openGame(p)
    await p.waitForTimeout(220)
    const m = await p.evaluate(() => {
      const screen = document.getElementById('screen').getBoundingClientRect()
      const board = document.getElementById('board').getBoundingClientRect()
      const touch = document.getElementById('touch').getBoundingClientRect()
      const card = document.querySelector('.ov-card').getBoundingClientRect()
      const L = window.GameLevels
      const gateEl = document.getElementById('rotateGate')
      return {
        tile: board.width / (L.COLS + 0.5),
        fits: screen.left >= 0 && screen.right <= innerWidth + 1 && screen.top >= 0 && screen.bottom <= innerHeight + 1,
        touchFits: touch.right <= innerWidth + 1 && touch.bottom <= innerHeight + 1 && !(touch.left >= screen.right ? false : screen.left <= touch.right),
        overlayFits: card.top >= screen.top - 1 && card.bottom <= screen.bottom + 1,
        overflow: document.documentElement.scrollWidth > innerWidth,
        gateHidden: getComputedStyle(gateEl).display === 'none',
      }
    })
    check(`mobile ${w}x${h} landscape: board fits beside dpad and tile stays readable`, m.gateHidden && m.fits && m.touchFits && m.overlayFits && !m.overflow && m.tile >= 10.5, m)
    await c.close()
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
for (const [name, suite] of [['desktop', desktopSuite], ['mobile', mobileSuite]]) {
  try {
    await suite(browser)
  } catch (err) {
    check(`${name}: suite runs to the end`, false, err.message)
  }
}
await browser.close()
check('no console / page / network errors', errors.length === 0, errors)
const passed = results.filter((r) => r.ok).length
console.log(`\n${passed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
