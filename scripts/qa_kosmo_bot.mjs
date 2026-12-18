#!/usr/bin/env node
// Full bot playthrough of «Космобаг»: real flight controls + real fire through all
// 5 stages and all 3 bosses until the victory screen (no level skip / boss-damage hooks).
// Usage: node scripts/qa_kosmo_bot.mjs [--base=http://localhost:8765/kosmo/]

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
const REPORT = resolve(ROOT, argOf('report', 'docs/kosmo/qa-bot-last-run.json'))

function loadPlaywright() {
  const require = createRequire(import.meta.url)
  try { return require('playwright') } catch {}
  for (const dir of [process.env.PLAYWRIGHT_PKG, '/Users/user/.dsh/mcp/playwright/node_modules/playwright', '/Users/user/.npm/_npx/9833c18b2d85bc59/node_modules/playwright', join(ROOT, 'node_modules/playwright')].filter(Boolean)) {
    if (!existsSync(dir)) continue
    try { return require(dir) } catch {}
  }
  throw new Error('Playwright not found. Set PLAYWRIGHT_PKG to its package dir.')
}
const { chromium } = loadPlaywright()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

mkdirSync(SHOTS, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()))

const t0 = Date.now()
await page.goto(BASE + '?test=1&nointro=1', { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__kosmoGame && window.__kosmoGame.state === 'menu', null, { timeout: 8000 })
await sleep(300)
await page.locator('[data-action="start"]').click()
await sleep(350)

// God mode keeps the bot alive while it still flies, aims, shoots and takes boss bullets.
await page.evaluate(() => { window.__kosmoGame.setGod(true); window.__kosmoGame.timeScale = 2 })
const held = { ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false }
async function setKey(code, want) {
  if (held[code] === want) return
  held[code] = want
  if (want) await page.keyboard.down(code)
  else await page.keyboard.up(code)
}
await page.keyboard.down('Space')

const seenLevels = new Set([0])
const phaseLog = []
let lastLevel = -1, lastBossKey = '', lastPhase = ''
let lastShotAt = 0, shots = 0, lastBuyAt = 0
let outcome = null
const visitedBosses = { core: false, hydra: false, nullbrain: false }
const bossPhaseMax = { core: 0, hydra: 0, nullbrain: 0 }
const maxTime = 240000

while (Date.now() - t0 < maxTime) {
  const st = await page.evaluate(() => {
    const g = window.__kosmoGame
    const b = g.boss
    return {
      state: g.state, levelIndex: g.levelIndex, level: g.level, stagePhase: g.stagePhase,
      player: g.player, power: g.power, upgrades: g.upgrades, score: g.score, lives: g.lives, W: g.W,
      targets: g.targets, shots: g.counts.shots, ebullets: g.counts.ebullets,
      boss: b ? {
        type: b.type, state: b.state, phase: b.phase, x: b.x, y: b.y, w: b.w, h: b.h,
        armor: b.armor, coreHp: b.coreHp, hp: b.hp,
        headL: b.headL ? { hp: b.headL.hp, alive: b.headL.alive } : null,
        headR: b.headR ? { hp: b.headR.hp, alive: b.headR.alive } : null,
        chest: b.chest ? { hp: b.chest.hp } : null,
        orbs: b.orbs ? b.orbs.map((o) => ({ hp: o.hp, alive: o.alive })) : null,
      } : null,
    }
  })
  if (st.state === 'gameover') { outcome = 'gameover'; break }
  if (st.state === 'victory') { outcome = 'victory'; break }
  if (st.state !== 'playing') { await sleep(100); continue }

  if (st.levelIndex !== lastLevel) {
    lastLevel = st.levelIndex
    seenLevels.add(st.levelIndex)
    console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] STAGE ${st.level.index} — ${st.level.title} (${st.level.scene}${st.level.reverse ? ', reverse' : ''}) score=${st.score} lives=${st.lives}`)
    await page.screenshot({ path: join(SHOTS, `bot-stage-${st.level.index}.png`) })
  }
  const bp = st.boss && st.boss.state === 'active' ? `${st.boss.type}:${st.levelIndex}` : ''
  if (bp && bp !== lastBossKey) {
    lastBossKey = bp
    visitedBosses[st.boss.type] = true
    console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] BOSS ${st.boss.type} appeared on stage ${st.levelIndex + 1}`)
    await page.screenshot({ path: join(SHOTS, `bot-boss-${st.boss.type}.png`) })
  }
  if (st.stagePhase !== lastPhase) { lastPhase = st.stagePhase; phaseLog.push({ t: Date.now() - t0, phase: st.stagePhase, stage: st.levelIndex + 1 }) }
  if (st.boss && st.boss.state === 'active') {
    if (st.boss.phase > (bossPhaseMax[st.boss.type] || 0)) {
      bossPhaseMax[st.boss.type] = st.boss.phase
      if (st.boss.type === 'nullbrain' || st.boss.type === 'hydra') {
        console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${st.boss.type} entered phase ${st.boss.phase} (hp=${st.boss.hp} chest=${st.boss.chest ? st.boss.chest.hp : '-'})`)
        await page.screenshot({ path: join(SHOTS, `bot-${st.boss.type}-phase${st.boss.phase}.png`) })
      }
    }
  }

  // Buy any highlighted upgrade through the real key binding.
  if (st.power > 0 && Date.now() - lastBuyAt > 260) {
    lastBuyAt = Date.now()
    await page.keyboard.press('KeyE')
    console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] bought upgrade → ${JSON.stringify(st.upgrades)}`)
  }

  // Choose aim height.
  let targetY = 360
  const b = st.boss
  if (b && b.state === 'active') {
    if (b.type === 'core') targetY = b.y
    else if (b.type === 'hydra') {
      if (b.phase === 1) {
        if (b.headL && b.headL.alive) targetY = b.y + (0.33 - 0.5) * b.h
        else if (b.headR && b.headR.alive) targetY = b.y + (0.24 - 0.5) * b.h
        else targetY = b.y
      } else targetY = b.y + (0.73 - 0.5) * b.h
    } else if (b.type === 'nullbrain') {
      targetY = b.y + (0.22 - 0.5) * b.h
    }
  } else if (st.targets.length) {
    const rev = !!st.level.reverse
    const visible = st.targets.filter((e) => e.x > 20 && e.x < st.W - 20 && e.y > 80 && e.y < 630)
    const pool = visible.length ? visible : st.targets.filter((e) => e.x > -40 && e.x < st.W + 120)
    if (pool.length) {
      // за носителями капсул охотимся в первую очередь, иначе — ближайший по x
      const carriers = pool.filter((e) => e.carrier)
      const list = carriers.length ? carriers : pool
      list.sort((a, c) => rev ? c.x - a.x : a.x - c.x)
      targetY = list[0].y
    }
  }
  targetY = Math.max(100, Math.min(600, targetY))
  const p = st.player
  // Aim: keep the ship on the left (or right in reverse) and track targetY with real arrow keys.
  const wantX = st.level.reverse ? st.W - 300 : 300
  const dx = wantX - p.x
  await setKey('ArrowRight', dx > 30)
  await setKey('ArrowLeft', dx < -30)
  const dy = targetY - p.y
  await setKey('ArrowDown', dy > 10)
  await setKey('ArrowUp', dy < -10)

  // periodic heartbeat
  if (Date.now() - lastShotAt > 5000) {
    lastShotAt = Date.now()
    console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] t=${((Date.now() - t0) / 1000).toFixed(0)}s stage=${st.levelIndex + 1} phase=${st.stagePhase} boss=${b ? `${b.type}:${b.state}:${b.armor !== undefined ? 'armor' + b.armor + '/core' + b.coreHp : (b.type === 'hydra' ? 'p' + b.phase + '/hp' + (b.headL ? b.headL.hp + '/' + b.headR.hp : (b.chest ? b.chest.hp : '-')) : 'hp' + b.hp)}` : '-'} p=(${Math.round(p.x)},${Math.round(p.y)}) up=${JSON.stringify(st.upgrades)} score=${st.score} ebul=${st.ebullets}`)
  }
  await sleep(65)
}

await page.keyboard.up('Space').catch(() => {})
await page.evaluate(() => { window.__kosmoGame.timeScale = 1 }).catch(() => {})
await sleep(300)
const final = await page.evaluate(() => ({ state: window.__kosmoGame.state, levelIndex: window.__kosmoGame.levelIndex, score: window.__kosmoGame.score, best: window.__kosmoGame.best, lives: window.__kosmoGame.lives, upgrades: window.__kosmoGame.upgrades, victoryTitle: document.querySelector('.ov-card__title')?.textContent || '' }))
await page.screenshot({ path: join(SHOTS, 'bot-final.png') })
const ok = outcome === 'victory' && final.state === 'victory' && /Прод очищен/.test(final.victoryTitle) && seenLevels.size === 5 && visitedBosses.core && visitedBosses.hydra && visitedBosses.nullbrain && bossPhaseMax.hydra >= 2 && bossPhaseMax.nullbrain === 3 && errors.length === 0
console.log('\nFINAL', JSON.stringify({ ok, outcome, seconds: Math.round((Date.now() - t0) / 1000), levelsSeen: [...seenLevels].map((i) => i + 1), visitedBosses, bossPhaseMax, final, errors: errors.slice(0, 5) }, null, 2))
writeFileSync(REPORT, JSON.stringify({ when: new Date().toISOString(), ok, outcome, seconds: Math.round((Date.now() - t0) / 1000), levelsSeen: [...seenLevels], visitedBosses, bossPhaseMax, final, phaseLog, errors }, null, 2))
await browser.close()
process.exit(ok ? 0 : 1)
