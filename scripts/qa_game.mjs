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

async function settingsSuite(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  watch(page, 'settings')
  await openGame(page)
  await page.waitForTimeout(200)

  const shell = await page.evaluate(() => {
    const sc = document.getElementById('screen'), r = sc.getBoundingClientRect(), cs = getComputedStyle(sc)
    return {
      full: Math.abs(r.left) < 1 && Math.abs(r.top) < 1 && Math.abs(r.width - innerWidth) < 1 && Math.abs(r.height - innerHeight) < 1,
      border: parseFloat(cs.borderTopWidth), radius: parseFloat(cs.borderTopLeftRadius),
      bgVar: getComputedStyle(document.documentElement).getPropertyValue('--app-bg').trim(),
      title: document.querySelector('.ov-title')?.textContent || '',
      actions: [...document.querySelectorAll('#overlay [data-action]')].map((b) => b.dataset.action),
      badge: document.querySelector('.app-badge')?.textContent || '',
      pill: document.querySelector('.app-diff-pill')?.textContent || '',
      menuWidth: Math.round(document.querySelector('.ov-card.app-menu')?.getBoundingClientRect().width || 0),
      difficulty: window.__vitalyGame.difficulty, fx: window.__vitalyGame.fx,
    }
  })
  check('app shell fills the whole desktop viewport with no frame, dark theme and menu controls', shell.full && shell.border === 0 && shell.radius === 0 && shell.bgVar === '#070a13' && /Багмен/.test(shell.title) && /аркада/.test(shell.badge) && /Обычная/.test(shell.pill) && shell.actions.includes('start') && shell.actions.includes('settings') && shell.actions.includes('help') && shell.menuWidth >= 740 && shell.difficulty === 'normal' && shell.fx === true, shell)

  await page.locator('[data-action="settings"]').click()
  await page.waitForTimeout(150)
  const openSettings = await page.evaluate(() => ({
    screen: window.__vitalyGame.overlayScreen,
    title: document.querySelector('.app-panel__title')?.textContent || '',
    segs: [...document.querySelectorAll('.seg-btn b')].map((b) => b.textContent),
    switches: document.querySelectorAll('.switch').length,
    active: document.querySelector('.seg-btn.is-on b')?.textContent,
    fxOn: document.querySelector('[data-action="toggle-fx"]')?.getAttribute('aria-pressed'),
  }))
  check('menu «Настройки» opens the settings panel with three difficulty presets and sound/fx toggles', openSettings.screen === 'settings' && /Настрой/.test(openSettings.title) && openSettings.segs.join(',') === 'Лёгкая,Обычная,Сложная' && openSettings.switches === 2 && openSettings.active === 'Обычная' && openSettings.fxOn === 'true', openSettings)

  await page.keyboard.press('Escape')
  await page.waitForTimeout(120)
  check('Escape backs out of settings to the main menu', await page.evaluate(() => window.__vitalyGame.overlayScreen === 'menu' && !!document.querySelector('.ov-card.app-menu')))

  await page.locator('[data-action="help"]').click()
  await page.waitForTimeout(120)
  const help = await page.evaluate(() => ({ screen: window.__vitalyGame.overlayScreen, title: document.querySelector('.app-panel__title')?.textContent || '', cards: document.querySelectorAll('.help-card').length }))
  check('menu «Как играть» opens the rules panel', help.screen === 'help' && /Правила/.test(help.title) && help.cards === 4, help)
  await page.locator('[data-action="back-panel"]').click()
  await page.waitForTimeout(120)
  check('rules panel returns to the main menu', await page.evaluate(() => window.__vitalyGame.overlayScreen === 'menu' && !!document.querySelector('.ov-card.app-menu')))

  await page.locator('[data-action="settings"]').click()
  await page.waitForTimeout(120)
  await page.locator('[data-action="set-diff"][data-diff="hard"]').click()
  await page.waitForTimeout(100)
  const hard = await page.evaluate(() => {
    const g = window.__vitalyGame
    return {
      difficulty: g.difficulty, run: g.runDifficulty, tuning: g.tuning,
      active: document.querySelector('.seg-btn.is-on b')?.textContent,
      stored: JSON.parse(localStorage.getItem('vitalyPacmanSettings') || '{}'),
    }
  })
  check('choosing «Сложная» saves the preset and keeps the current run tuning until the next game', hard.difficulty === 'hard' && hard.run === 'normal' && hard.tuning.lives === 3 && hard.active === 'Сложная' && hard.stored.difficulty === 'hard', hard)

  await page.locator('[data-action="toggle-fx"]').click()
  await page.waitForTimeout(80)
  const fxOff = await page.evaluate(() => ({
    fx: window.__vitalyGame.fx,
    pressed: document.querySelector('[data-action="toggle-fx"]')?.getAttribute('aria-pressed'),
    label: document.querySelector('[data-action="toggle-fx"] b')?.textContent,
    stored: JSON.parse(localStorage.getItem('vitalyPacmanSettings') || '{}'),
  }))
  check('effects toggle turns fx off and persists', fxOff.fx === false && fxOff.pressed === 'false' && fxOff.label === 'выкл' && fxOff.stored.fx === false, fxOff)

  await page.locator('[data-action="toggle-sound"]').click()
  await page.waitForTimeout(80)
  const sndOff = await page.evaluate(() => ({ pressed: document.getElementById('sound')?.getAttribute('aria-pressed'), muted: localStorage.getItem('vitalyPacmanMuted'), sw: document.querySelector('[data-action="toggle-sound"]')?.getAttribute('aria-pressed') }))
  await page.locator('[data-action="toggle-sound"]').click()
  await page.waitForTimeout(80)
  const sndOn = await page.evaluate(() => ({ pressed: document.getElementById('sound')?.getAttribute('aria-pressed'), muted: localStorage.getItem('vitalyPacmanMuted') }))
  check('sound toggle mutes and unmutes with persisted state', sndOff.pressed === 'false' && sndOff.muted === '1' && sndOff.sw === 'false' && sndOn.pressed === 'true' && sndOn.muted === '0', { sndOff, sndOn })

  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__vitalyGame && window.__vitalyGame.state === 'menu', null, { timeout: 8000 })
  await page.waitForTimeout(150)
  const persisted = await page.evaluate(() => ({ difficulty: window.__vitalyGame.difficulty, fx: window.__vitalyGame.fx, pill: document.querySelector('.app-diff-pill')?.textContent || '' }))
  check('difficulty and fx persist across reload', persisted.difficulty === 'hard' && persisted.fx === false && /Сложная/.test(persisted.pill), persisted)

  await page.locator('[data-action="start"]').click()
  await page.waitForFunction(() => window.__vitalyGame.state === 'playing', null, { timeout: 6000 })
  await page.evaluate(() => window.__vitalyGame.parkGhosts())
  await page.waitForTimeout(120)
  const hardRun = await page.evaluate(() => {
    const g = window.__vitalyGame
    return { state: g.state, lives: g.lives, run: g.runDifficulty, tuning: g.tuning, hudLives: document.querySelectorAll('#lives img').length }
  })
  check('starting after choosing «Сложная» runs with 2 lives and hard tuning', hardRun.state === 'playing' && hardRun.lives === 2 && hardRun.run === 'hard' && hardRun.hudLives === 2 && hardRun.tuning.lives === 2 && hardRun.tuning.ghost === 1.13 && Math.abs(hardRun.tuning.power - 0.78) < 0.001, hardRun)

  const pt = await page.evaluate(() => window.__vitalyGame.levelInfo.powerTiles[0])
  await page.evaluate((t) => { const g = window.__vitalyGame; g.parkGhosts(); g.setPower(0); g.teleport(t.x, t.y, 'left') }, pt)
  await page.waitForFunction(() => window.__vitalyGame.power > 2, null, { timeout: 2000 })
  await page.waitForTimeout(60)
  const pelletOff = await page.evaluate(() => ({ power: window.__vitalyGame.power, particles: window.__vitalyGame.particleCount }))
  check('fx off suppresses power-pellet burst particles while the effect still works', pelletOff.power > 0 && pelletOff.particles === 0, pelletOff)

  await page.keyboard.press('KeyP')
  await page.waitForTimeout(120)
  await page.locator('[data-action="settings"]').click()
  await page.waitForTimeout(100)
  await page.locator('[data-action="set-diff"][data-diff="easy"]').click()
  await page.waitForTimeout(100)
  const pausedChange = await page.evaluate(() => ({
    screen: window.__vitalyGame.overlayScreen, difficulty: window.__vitalyGame.difficulty, run: window.__vitalyGame.runDifficulty, liveLives: window.__vitalyGame.lives,
    desc: document.querySelector('.setting-desc')?.textContent || '',
  }))
  check('in-game settings apply to the next run (hint shown, current run keeps hard lives)', pausedChange.screen === 'settings' && pausedChange.difficulty === 'easy' && pausedChange.run === 'hard' && pausedChange.liveLives === 2 && /следующей игры/.test(pausedChange.desc), pausedChange)
  await page.locator('[data-action="toggle-fx"]').click()
  await page.waitForTimeout(80)
  await page.locator('[data-action="back-panel"]').click()
  await page.waitForTimeout(120)
  const backPause = await page.evaluate(() => ({ state: window.__vitalyGame.state, screen: window.__vitalyGame.overlayScreen, title: document.querySelector('.ov-title')?.textContent || '', resume: !!document.querySelector('[data-action="resume"]') }))
  check('back from pause settings returns to the pause panel', backPause.state === 'paused' && backPause.screen === 'pause' && /Пауза/.test(backPause.title) && backPause.resume, backPause)
  await page.locator('[data-action="pause-restart"]').click()
  await page.waitForFunction(() => window.__vitalyGame.state === 'playing', null, { timeout: 6000 })
  await page.evaluate(() => window.__vitalyGame.parkGhosts())
  await page.waitForTimeout(120)
  const easyRun = await page.evaluate(() => { const g = window.__vitalyGame; return { state: g.state, lives: g.lives, run: g.runDifficulty, fx: g.fx, tuning: g.tuning, hudLives: document.querySelectorAll('#lives img').length } })
  check('restart locks the new easy preset and fx on into the next run', easyRun.state === 'playing' && easyRun.run === 'easy' && easyRun.lives === 4 && easyRun.hudLives === 4 && easyRun.fx === true && easyRun.tuning.lives === 4 && easyRun.tuning.ghost === 0.86 && Math.abs(easyRun.tuning.power - 1.3) < 0.001, easyRun)

  const pt2 = await page.evaluate(() => window.__vitalyGame.levelInfo.powerTiles[0])
  await page.evaluate((t) => { const g = window.__vitalyGame; g.parkGhosts(); g.setPower(0); g.teleport(t.x, t.y, 'left') }, pt2)
  await page.waitForFunction(() => window.__vitalyGame.power > 2, null, { timeout: 2000 })
  const pelletOn = await page.evaluate(() => ({ particles: window.__vitalyGame.particleCount, power: window.__vitalyGame.power }))
  check('fx on spawns burst particles on the power pellet', pelletOn.power > 0 && pelletOn.particles > 0, pelletOn)
  check('settings suite has zero console/page errors', errors.length === 0, errors.slice(0, 6))
  await page.close()
}

async function mobileSuite(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  watch(page, 'mobile')
  await openGame(page)
  await page.waitForTimeout(250)

  // ── Portrait: играется сразу, без поворота экрана и без rotate-gate ─────
  await page.screenshot({ path: join(SHOTS, 'mobile-portrait-menu.png') })
  const portrait = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height } }
    const screen = r('#screen'), touch = r('#touch'), joy = r('.joystick__base'), card = r('.ov-card'), board = r('#board')
    const L = window.GameLevels
    return {
      gate: !!document.getElementById('rotateGate'), needsRotate: !!window.__vitalyGame.needsRotate,
      dpadGone: !document.querySelector('.dpad__btn'),
      screen, touch, joy, card, board,
      state: window.__vitalyGame.state,
      screenFits: screen.left >= 0 && screen.top >= 0 && screen.right <= innerWidth + 1 && screen.bottom <= innerHeight + 1,
      joyFits: !!joy && joy.left >= 0 && joy.right <= innerWidth + 1 && joy.top >= 0 && joy.bottom <= innerHeight + 1,
      joySize: joy ? joy.w : 0,
      overlayFits: card.top >= screen.top - 1 && card.bottom <= screen.bottom + 1,
      tile: board.w / (L.COLS + 0.5),
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      startH: document.querySelector('[data-action="start"]')?.getBoundingClientRect().height || 0,
    }
  })
  check('mobile portrait: opens playable without rotating (no gate), board + joystick + menu fit the screen', !portrait.gate && !portrait.needsRotate && portrait.dpadGone && portrait.state === 'menu' && portrait.screenFits && portrait.joyFits && portrait.joySize >= 110 && portrait.joySize <= 162 && portrait.overlayFits && !portrait.overflow && portrait.tile >= 12 && portrait.startH >= 44, portrait)

  await page.locator('[data-action="start"]').tap()
  await page.waitForFunction(() => window.__vitalyGame.state === 'playing', null, { timeout: 6000 })
  await page.evaluate(() => window.__vitalyGame.parkGhosts())
  await page.waitForTimeout(350)
  const portraitPlay = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height } }
    const screen = r('#screen'), joy = r('.joystick__base')
    return {
      state: window.__vitalyGame.state, screen, joy, vw: innerWidth, vh: innerHeight,
      fullScreen: screen.left >= -1 && screen.top >= -1 && screen.right >= innerWidth - 1 && screen.bottom >= innerHeight - 1 && screen.w >= innerWidth - 1 && screen.h >= innerHeight - 1,
      fits: joy.left >= 0 && joy.right <= innerWidth + 1 && joy.top >= innerHeight * 0.6 && joy.bottom <= innerHeight + 1,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }
  })
  check('mobile portrait: full-screen gameplay fills the viewport with the joystick docked inside the bottom edge', portraitPlay.state === 'playing' && portraitPlay.fullScreen && portraitPlay.fits && !portraitPlay.overflow, portraitPlay)

  // Joystick: drag right → right + knob follows; drag up → up; dead zone returns knob; release resets.
  const joyInfo = await page.evaluate(() => {
    const r = document.getElementById('joystickBase').getBoundingClientRect()
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, rad: Math.max(30, r.width * 0.32) }
  })
  const fireJoy = (type, dx, dy) => page.evaluate(({ type, cx, cy, dx, dy }) => {
    const base = document.getElementById('joystickBase')
    base.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 9, clientX: cx + dx, clientY: cy + dy, bubbles: true, cancelable: true }))
  }, { type, cx: joyInfo.cx, cy: joyInfo.cy, dx, dy })
  await fireJoy('pointerdown', 0, 0)
  await fireJoy('pointermove', joyInfo.rad, 0)
  await page.waitForFunction(() => window.__vitalyGame.pac?.dir === 'right', null, { timeout: 1500 })
  const joyRight = await page.evaluate(() => ({ dir: window.__vitalyGame.pac.dir, facing: window.__vitalyGame.pac.facing, active: document.getElementById('joystickBase').classList.contains('is-active'), knob: document.getElementById('joystickKnob').style.transform }))
  await fireJoy('pointermove', 0, -joyInfo.rad)
  await page.waitForTimeout(120)
  const joyUp = await page.evaluate(() => ({ dir: window.__vitalyGame.pac?.dir, want: window.__vitalyGame.pac?.want, knob: document.getElementById('joystickKnob').style.transform, active: document.getElementById('joystickBase').classList.contains('is-active') }))
  await fireJoy('pointermove', joyInfo.rad * 0.12, joyInfo.rad * 0.08)
  const joyDead = await page.evaluate(() => ({ active: document.getElementById('joystickBase').classList.contains('is-active'), knob: document.getElementById('joystickKnob').style.transform }))
  await fireJoy('pointerup', 0, 0)
  const joyEnd = await page.evaluate(() => ({ active: document.getElementById('joystickBase').classList.contains('is-active'), knob: document.getElementById('joystickKnob').style.transform }))
  const centered = (t) => /translate3d\(0(?:\.0)?px,\s*0(?:\.0)?px/.test(t || '')
  check('mobile portrait: joystick steers by drag (right/up), follows the thumb, has a dead zone and resets on release', joyRight.dir === 'right' && joyRight.facing === 1 && joyRight.active && /translate3d\([1-9]/.test(joyRight.knob) && (joyUp.dir === 'up' || joyUp.want === 'up') && /translate3d\([^)]*-[1-9]/.test(joyUp.knob) && joyUp.active && !joyDead.active && centered(joyDead.knob) && !joyEnd.active && centered(joyEnd.knob), { joyRight, joyUp, joyDead, joyEnd })

  // Swipe across the board still steers left.
  const box = await page.locator('#board').boundingBox()
  await page.evaluate(({ x, y }) => {
    const c = document.getElementById('board')
    c.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }))
    c.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', clientX: x - 80, clientY: y + 4, bubbles: true }))
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
  await page.waitForFunction(() => window.__vitalyGame.pac && window.__vitalyGame.pac.dir === 'left', null, { timeout: 2000 })
  let s = await snap(page)
  check('mobile portrait: swipe across the board steers left and flips facing', s.pac.dir === 'left' && s.pac.facing === -1, s.pac)
  await page.screenshot({ path: join(SHOTS, 'mobile-portrait-play.png') })

  // ── Rotate to landscape while playing: keeps playing, board + joystick beside ──
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForTimeout(420)
  const layout = await page.evaluate(() => {
    const screen = document.getElementById('screen').getBoundingClientRect()
    const board = document.getElementById('board').getBoundingClientRect()
    const touch = document.getElementById('touch').getBoundingClientRect()
    const joy = document.querySelector('.joystick__base').getBoundingClientRect()
    const L = window.GameLevels
    const backLabel = document.querySelector('.back__label')
    return {
      vw: innerWidth, vh: innerHeight, scrollW: document.documentElement.scrollWidth,
      state: window.__vitalyGame.state,
      screen: { top: screen.top, bottom: screen.bottom, left: screen.left, right: screen.right, w: screen.width, h: screen.height },
      board: { w: board.width, h: board.height },
      touch: { top: touch.top, bottom: touch.bottom, left: touch.left, right: touch.right, h: touch.height, w: touch.width, display: getComputedStyle(document.getElementById('touch')).display },
      joy: { left: joy.left, right: joy.right, top: joy.top, bottom: joy.bottom, w: joy.width, h: joy.height },
      overlap: !(touch.left >= screen.right - 1 || screen.left >= touch.right - 1),
      tileCss: board.width / (L.COLS + 0.5),
      iconBtn: document.querySelector('.icon-btn').getBoundingClientRect().width,
      backLabelHidden: getComputedStyle(backLabel).display === 'none',
      joySize: joy.width,
    }
  })
  check('mobile landscape: rotating keeps the game playing and nothing overflows', layout.state === 'playing' && layout.scrollW <= layout.vw, layout)
  check('mobile landscape: full-screen playfield fills the viewport edge to edge', layout.state === 'playing' && layout.screen.left >= -1 && layout.screen.top >= -1 && layout.screen.right >= layout.vw - 1 && layout.screen.bottom >= layout.vh - 1 && layout.screen.w >= layout.vw - 1 && layout.screen.h >= layout.vh - 1, layout.screen)
  check('mobile landscape: joystick replaces the d-pad, sits on the right of the full-screen play area, thumb-sized, back label hidden', layout.touch.display === 'flex' && layout.joy.left > layout.vw * 0.55 && layout.joy.left >= 0 && layout.joy.right <= layout.vw + 1 && layout.joy.top >= 0 && layout.joy.bottom <= layout.vh + 1 && layout.joySize >= 100 && layout.joySize <= 150 && layout.iconBtn >= 32 && layout.backLabelHidden, { touch: layout.touch, joy: layout.joy, iconBtn: layout.iconBtn, backLabelHidden: layout.backLabelHidden })
  check('mobile landscape: cells stay readable on shared height', layout.tileCss >= 10.2, { tileCss: layout.tileCss })

  // Joystick in landscape: slide left → left + facing -1; release resets.
  const joyL = await page.evaluate(() => { const r = document.getElementById('joystickBase').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, rad: Math.max(30, r.width * 0.32) } })
  await page.evaluate(({ cx, cy, rad }) => {
    const base = document.getElementById('joystickBase')
    base.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 11, clientX: cx, clientY: cy, bubbles: true, cancelable: true }))
    base.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', pointerId: 11, clientX: cx - rad, clientY: cy, bubbles: true, cancelable: true }))
  }, joyL)
  await page.waitForFunction(() => window.__vitalyGame.pac && window.__vitalyGame.pac.dir === 'left', null, { timeout: 2000 })
  s = await snap(page)
  const joyActive = await page.evaluate(() => document.getElementById('joystickBase').classList.contains('is-active'))
  await page.evaluate(() => { document.getElementById('joystickBase').dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 11, bubbles: true })) })
  const joyReleased = await page.evaluate(() => ({ active: document.getElementById('joystickBase').classList.contains('is-active'), knob: document.getElementById('joystickKnob').style.transform }))
  check('mobile landscape: dragging the joystick left steers left and release resets the knob', s.pac.dir === 'left' && s.pac.facing === -1 && joyActive && !joyReleased.active && centered(joyReleased.knob), { pac: s.pac, joyActive, joyReleased })
  await page.screenshot({ path: join(SHOTS, 'mobile-play.png') })

  // Back to portrait: still playing, layout reflows without a gate.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(420)
  const back = await page.evaluate(() => {
    const screen = document.getElementById('screen').getBoundingClientRect()
    const joy = document.querySelector('.joystick__base').getBoundingClientRect()
    return {
      state: window.__vitalyGame.state, gate: !!document.getElementById('rotateGate'), needs: !!window.__vitalyGame.needsRotate,
      screenFits: screen.left >= 0 && screen.top >= 0 && screen.right <= innerWidth + 1 && screen.bottom <= innerHeight + 1,
      joyFits: joy.left >= 0 && joy.right <= innerWidth + 1 && joy.top >= 0 && joy.bottom <= innerHeight + 1,
      joyBottom: joy.top >= innerHeight * 0.6,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }
  })
  check('mobile: rotating back to portrait keeps playing full-screen in the portrait layout (no warning/pause)', back.state === 'playing' && !back.gate && !back.needs && back.screenFits && back.joyFits && back.joyBottom && !back.overflow, back)
  await page.screenshot({ path: join(SHOTS, 'mobile-portrait-again.png') })
  await ctx.close()

  // Small screens: portrait 360×640 and landscape 740×360 / 667×375 keep board, joystick and menu on screen.
  for (const [w, h] of [[360, 640], [740, 360], [667, 375]]) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const p = await c.newPage()
    watch(p, `mobile-${w}x${h}`)
    await openGame(p)
    await p.waitForTimeout(220)
    const m = await p.evaluate(() => {
      const screen = document.getElementById('screen').getBoundingClientRect()
      const joy = document.querySelector('.joystick__base').getBoundingClientRect()
      const card = document.querySelector('.ov-card').getBoundingClientRect()
      const portrait = innerHeight > innerWidth
      const inside = (r) => r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1
      return {
        portrait,
        cell: window.__vitalyGame.cellPx,
        screen: { width: screen.width, height: screen.height },
        full: inside(screen) && screen.width >= innerWidth - 1 && screen.height >= innerHeight - 1,
        noFrame: parseFloat(getComputedStyle(document.getElementById('screen')).borderTopWidth) === 0,
        joyFits: inside(joy),
        joySize: joy.width,
        joyInside: inside(joy) && (portrait ? joy.top >= innerHeight * 0.6 : joy.left >= innerWidth * 0.5),
        overlayFits: card.top >= -1 && card.bottom <= innerHeight + 1 && card.left >= -1 && card.right <= innerWidth + 1,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        gate: !!document.getElementById('rotateGate'),
      }
    })
    check(`mobile ${w}x${h}: full-screen board, joystick and menu fit without rotating`, !m.gate && m.full && m.noFrame && m.joyFits && m.joyInside && m.joySize >= 100 && m.overlayFits && !m.overflow && m.cell >= (m.portrait ? 11 : 10.2), m)
    await c.close()
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
for (const [name, suite] of [['desktop', desktopSuite], ['settings', settingsSuite], ['mobile', mobileSuite]]) {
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
