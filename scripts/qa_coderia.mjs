#!/usr/bin/env node
// Browser QA for «За пределами кода» (viewer/coderia).
// Usage: node scripts/qa_coderia.mjs [--base=http://localhost:8765/coderia/] [--shots=docs/coderia/shots] [--report=docs/coderia/qa-last-run.json]
// Requires Playwright + Google Chrome and the static hero server on :8765.

import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}
const BASE = argOf('base', 'http://localhost:8765/coderia/')
const SHOTS = resolve(ROOT, argOf('shots', 'docs/coderia/shots'))
const REPORT = resolve(ROOT, argOf('report', 'docs/coderia/qa-last-run.json'))
mkdirSync(SHOTS, { recursive: true })
mkdirSync(dirname(REPORT), { recursive: true })

function loadPlaywright() {
  const require = createRequire(import.meta.url)
  try { return require('playwright') } catch {}
  const candidates = [
    process.env.PLAYWRIGHT_PKG,
    '/Users/user/.dsh/mcp/playwright/node_modules/playwright',
    '/Users/user/.npm/_npx/9833c18b2d85bc59/node_modules/playwright',
    join(ROOT, 'node_modules/playwright'),
  ].filter(Boolean)
  for (const c of candidates) {
    try { return require(c) } catch {}
  }
  console.error('Playwright not found. Set PLAYWRIGHT_PKG.')
  process.exit(2)
}
const { chromium } = loadPlaywright()

const results = []
let currentSection = 'general'
function check(name, cond, detail) {
  const full = `[${currentSection}] ${name}`
  results.push({ name: full, ok: !!cond, detail: cond ? undefined : detail })
  if (cond) console.log('  ✓', name)
  else console.log('  ✗', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 600))
}
function section(name) { currentSection = name; console.log('\n== ' + name + ' ==') }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let P = null
let pageErrors = []
let consoleErrors = []
let failed404 = []

function attach(page) {
  P = page
  pageErrors = []; consoleErrors = []; failed404 = []
  page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const t = m.text()
    if (/AudioContext was not allowed to start/i.test(t)) return
    if (/Failed to load resource.*404/.test(t)) return // tracked via responses
    consoleErrors.push(t)
  })
  page.on('response', (r) => { if (r.status() === 404) failed404.push(r.url()) })
}
async function shot(name) {
  await P.screenshot({ path: join(SHOTS, `qa-${name}.png`) })
}
const st = () => P.evaluate(() => window.__coderia.state)
const flags = () => P.evaluate(() => window.__coderia.flags)
const inv = () => P.evaluate(() => window.__coderia.inventory)
const boss = () => P.evaluate(() => window.__coderia.boss)
const pos = () => P.evaluate(() => window.__coderia.pos)
const ready = (timeout = 20000) => P.waitForFunction(() => window.__coderia && window.__coderia.ready, null, { timeout })
const waitFor = (fn, timeout = 7000, arg = null) => P.waitForFunction(fn, arg, { timeout })
const waitOverlay = (name, timeout = 7000) => P.waitForFunction((n) => {
  const s = window.__coderia && window.__coderia.state
  return !!s && (n === null ? !s.overlay : s.overlay === n)
}, name, { timeout })
const waitArea = (area, timeout = 7000) => P.waitForFunction((a) => window.__coderia.state.area === a && window.__coderia.state.screen === 'play', area, { timeout })

async function tp(area, tx, ty, wait = 140) {
  await P.evaluate(([a, x, y]) => window.__coderia.teleport(a, x, y), [area, tx, ty])
  await sleep(wait)
}
async function key(code) { await P.keyboard.press(code) }
async function promptInfo() {
  return P.evaluate(() => {
    const el = document.getElementById('prompt')
    return el.hidden ? null : document.getElementById('promptText').textContent
  })
}
async function toastText() {
  return P.evaluate(() => { const el = document.getElementById('toast'); return el.hidden ? '' : el.textContent })
}
async function dlgInfo() {
  return P.evaluate(() => {
    const q = (id) => document.getElementById(id)
    const choices = [...document.querySelectorAll('#dlgChoices:not([hidden]) .choice')].map((e) => e.textContent.trim())
    return {
      name: q('dlgName').textContent,
      text: q('dlgText').textContent,
      ready: q('dlgBox').classList.contains('is-ready'),
      src: q('dlgPortrait').getAttribute('src'),
      choices,
    }
  })
}
async function collectDialogue(max = 90) {
  const out = []
  for (let i = 0; i < max; i++) {
    const s = await st()
    if (s.screen !== 'play' || (s.overlay !== 'dialogue' && s.overlay !== 'terminal')) break
    if (s.overlay === 'terminal') { out.push({ terminal: true }); break }
    let info = await dlgInfo()
    if (!info.choices.length && !info.ready) {
      await key('KeyE'); await sleep(35)
      info = await dlgInfo()
    }
    if (info.choices.length) { out.push({ choices: info.choices }); break }
    out.push({ name: info.name, text: info.text, src: info.src })
    await key('KeyE'); await sleep(35)
  }
  return out
}
async function completeDialogue() {
  // presses E until dialogue/terminal flow ends; returns collected lines
  return collectDialogue()
}
async function interact(lambdaKey = 'KeyE') {
  await key(lambdaKey)
  await sleep(70)
}
async function advanceToChoices(max = 40) {
  for (let i = 0; i < max; i++) {
    const s = await st()
    if (s.overlay !== 'dialogue') return false
    const info = await dlgInfo()
    if (info.choices.length) return true
    if (!info.ready) { await key('KeyE'); await sleep(35); continue }
    await key('KeyE'); await sleep(35)
  }
  return false
}
async function termInfo() {
  return P.evaluate(() => ({
    title: document.getElementById('terminalTitle').textContent,
    lines: [...document.querySelectorAll('#terminalLines .t-line')].map((e) => e.textContent),
    text: document.getElementById('terminalLines').innerText,
    hidden: document.getElementById('terminal').hidden,
  }))
}
async function readTerminal(expectedTitle) {
  await waitOverlay('terminal', 6000)
  const t = await P.evaluate(() => window.__coderia.term)
  if (!t || !t.done) { await key('KeyE'); await sleep(45) }
  let data = await termInfo()
  if (expectedTitle) check(`terminal title «${expectedTitle}»`, data.title === expectedTitle, data)
  return data
}
async function closeTerminalKey() {
  const t = await P.evaluate(() => window.__coderia.term)
  if (t && !t.done) { await key('KeyE'); await sleep(40) }
  await key('KeyE'); await sleep(70)
}
async function ensureVision(on) {
  const s = await st()
  if (s.visionOn === on) return
  if (on === false) { await key('KeyQ'); await sleep(60); return }
  await P.evaluate(() => window.__coderia.setVision(100))
  await key('KeyQ'); await sleep(60)
  const s2 = await st()
  if (!s2.visionOn) { await P.evaluate(() => window.__coderia.setVision(100)); await key('KeyQ'); await sleep(60) }
}
async function checkNoPageErrors(label) {
  check(`${label}: no page/console errors`, pageErrors.length === 0 && consoleErrors.length === 0, { pageErrors, consoleErrors })
}
async function expectPrompt(text, label) {
  const pr = await promptInfo()
  check(`${label || text}: prompt «${text}»`, pr === text, { got: pr })
  return pr
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })

try {
  // ═══════════════════════════════════════════════════════════════════════
  // 1. TITLE, ASSETS, SETTINGS, HELP, NEW GAME, FULL CHAPTER I WALKTHROUGH
  // ═══════════════════════════════════════════════════════════════════════
  const ctxMain = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctxMain.newPage()
  page.setDefaultTimeout(9000)
  attach(page)
  section('load/title')
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await ready()
  await sleep(350)
  let s = await st()
  check('title mode after boot', s.screen === 'title' && (await page.locator('#titleScreen').isVisible()), s)
  check('canvas uses 2x backing resolution', await page.evaluate(() => document.getElementById('game').width === 864 && document.getElementById('game').height === 540), await page.evaluate(() => [document.getElementById('game').width, document.getElementById('game').height]))
  check('game does NOT add is-embed standalone', await page.evaluate(() => !document.documentElement.classList.contains('is-embed')))
  check('title has New / Settings / How to play', await page.locator('#btnNew').isVisible() && await page.locator('#btnSettings').isVisible() && await page.locator('#btnControls').isVisible())
  check('no Continue without save', await page.locator('#btnContinue').isHidden())
  check('title back-to-phone button hidden standalone', await page.locator('#btnTitleBack').isHidden())
  check('readable fonts loaded (Onest, Unbounded)', await page.evaluate(() => {
    const fams = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family)
    return fams.some((f) => /Onest/.test(f)) && fams.some((f) => /Unbounded/.test(f))
  }))
  const titleStyle = await page.evaluate(() => {
    const el = document.querySelector('.title__logo')
    const sub = document.querySelector('.title__sub')
    const cs = getComputedStyle(el); const cs2 = getComputedStyle(sub)
    return { logoFont: cs.fontFamily, logoSize: parseFloat(cs.fontSize), subSize: parseFloat(cs2.fontSize), bodyFont: getComputedStyle(document.body).fontFamily }
  })
  check('title uses display font & readable sizes', /Unbounded/.test(titleStyle.logoFont) && titleStyle.logoSize >= 40 && titleStyle.subSize >= 15 && /Onest/.test(titleStyle.bodyFont), titleStyle)
  await shot('title')

  section('title modals & settings')
  await page.locator('#btnControls').click()
  await sleep(120)
  check('help modal opens', await page.locator('#helpModal').isVisible() && await page.evaluate(() => document.getElementById('app').classList.contains('is-modal')))
  const helpText = await page.locator('#helpModal').innerText()
  check('help updated (no sword/magic, mentions pulse/journal)', /импульс отладки/i.test(helpText) && /журнал/i.test(helpText) && !/удар/i.test(helpText) && !/зель/i.test(helpText) && !/меч/i.test(helpText), helpText.slice(0, 300))
  await key('Escape'); await sleep(80)
  check('help closes on Escape', await page.locator('#helpModal').isHidden())

  await page.locator('#btnSettings').click(); await sleep(120)
  check('settings modal opens from title', await page.locator('#settingsModal').isVisible())
  check('default settings UI: sound on, shake on, normal speed', await page.evaluate(() => {
    const q = (id) => document.getElementById(id)
    return q('setSound').getAttribute('aria-checked') === 'true' && q('setShake').getAttribute('aria-checked') === 'true' && q('setSpeed').querySelector('[data-speed="normal"]').getAttribute('aria-pressed') === 'true'
  }))
  await page.locator('#setSound').click(); await sleep(60)
  let ls = await page.evaluate(() => ({ s: JSON.parse(localStorage.getItem('coderia-settings-v1') || '{}'), audio: window.CoderiaAudio.enabled, aria: document.getElementById('setSound').getAttribute('aria-checked') }))
  check('sound toggle off persists & disables audio', ls.s.sound === false && ls.audio === false && ls.aria === 'false', ls)
  await page.locator('#setSound').click(); await sleep(60)
  ls = await page.evaluate(() => ({ s: JSON.parse(localStorage.getItem('coderia-settings-v1') || '{}'), audio: window.CoderiaAudio.enabled }))
  check('sound toggle back on', ls.s.sound === true && ls.audio === true, ls)
  await page.locator('#setShake').click(); await sleep(50)
  check('shake toggle persists off', await page.evaluate(() => JSON.parse(localStorage.getItem('coderia-settings-v1') || '{}').shake === false && document.getElementById('setShake').getAttribute('aria-checked') === 'false'))
  await page.locator('#setSpeed [data-speed="fast"]').click(); await sleep(50)
  check('speed fast selected & persisted', await page.evaluate(() => JSON.parse(localStorage.getItem('coderia-settings-v1') || '{}').speed === 'fast' && document.getElementById('setSpeed').querySelector('[data-speed="fast"]').getAttribute('aria-pressed') === 'true'))
  await page.locator('#settingsOk').click(); await sleep(80)
  check('settings closes via Готово', await page.locator('#settingsModal').isHidden())
  await page.reload({ waitUntil: 'networkidle' }); await ready(); await sleep(250)
  await page.locator('#btnSettings').click(); await sleep(100)
  check('settings persist after reload', await page.evaluate(() => {
    const q = (id) => document.getElementById(id)
    return q('setShake').getAttribute('aria-checked') === 'false' && q('setSpeed').querySelector('[data-speed="fast"]').getAttribute('aria-pressed') === 'true' && q('setSound').getAttribute('aria-checked') === 'true'
  }))
  await page.locator('#setShake').click(); await page.locator('#setSpeed [data-speed="normal"]').click(); await sleep(60)
  await key('Escape'); await sleep(80)
  check('settings closes on Escape', await page.locator('#settingsModal').isHidden())
  check('no 404/missing assets on boot', failed404.length === 0, failed404)

  section('new game / intro / start')
  await page.locator('#btnNew').click(); await sleep(200)
  check('intro mode + intro visible', await page.evaluate(() => document.getElementById('app').dataset.mode === 'intro' && !document.getElementById('introScreen').hidden))
  const introCount = await page.locator('#introLines p').count()
  const introExpected = await page.evaluate(() => window.CODERIA_STORY.intro.length)
  check('intro shows story lines', introCount === introExpected && introCount >= 4, { introCount, introExpected })
  check('office story expanded in intro', (await page.locator('#introLines').innerText()).includes('уйти вовремя'))
  await shot('intro')
  await key('Enter'); await waitOverlay('dialogue')
  let info = await dlgInfo()
  check('start dialogue opens with hero portrait', info.name === 'Виталик' && /portrait_hero\.png/.test(info.src), info)
  check('office outfit active', (await page.evaluate(() => window.__coderia.outfit)) === 'office')
  const startLines = await completeDialogue()
  check('start dialogue plays new office lines', startLines.some((l) => /прод/.test(l.text || '')) && startLines.length >= 3, startLines)
  check('started flag set after start dialogue', (await flags()).started === true)
  check('HUD readable: quest/big font', await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.quest__text strong')).fontSize) >= 15 && parseFloat(getComputedStyle(document.getElementById('locTitle')).fontSize) >= 18))

  section('office movement & visibility')
  let p0 = await pos()
  await page.keyboard.down('ArrowRight'); await sleep(280); await page.keyboard.up('ArrowRight'); await sleep(60)
  let p1 = await pos()
  check('hero moves right with keyboard', p1.x - p0.x > 8, { p0, p1 })
  await page.keyboard.down('ArrowLeft'); await sleep(280); await page.keyboard.up('ArrowLeft'); await sleep(80)
  p0 = await pos()
  check('movement returns near start', Math.abs(p0.x - p1.x) > 8, { p0, p1 })
  const vis = await page.evaluate(() => {
    const heroImgs = ['hero_office_down_0', 'hero_coderia_down_0'].map((n) => { const i = new Image(); i.src = `assets/gemini/hero/${n}.png`; return i.src })
    return { outfit: window.__coderia.outfit, heroImgsLength: heroImgs.length }
  })
  check('different outfits assets exist for both worlds', await page.evaluate(async () => {
    const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth); i.onerror = () => res(0); i.src = src })
    const [o, c] = await Promise.all([load('assets/gemini/hero/hero_office_down_0.png'), load('assets/gemini/hero/hero_coderia_down_0.png')])
    return o === 64 && c === 64
  }), vis)

  section('office side stories (Sonya, coffee, printer, office props)')
  // Sonya via real E
  await tp('office', 26, 11)
  await expectPrompt('Поговорить: Соня', 'Sonya prompt')
  await key('KeyE'); await waitOverlay('dialogue')
  await page.waitForFunction(() => { const i = document.getElementById('dlgPortrait'); return i.complete && i.naturalWidth > 0 }, null, { timeout: 4000 }).catch(() => {})
  info = await dlgInfo()
  check('Sonya portrait loads', /portrait_sonya\.png/.test(info.src) && await page.evaluate(() => { const i = document.getElementById('dlgPortrait'); return i.complete && i.naturalWidth > 0 }), info.src)
  let lines = await completeDialogue()
  check('Sonya dialogue reveals office story', lines.some((l) => /пиксельные цветы/.test(l.text || '')) && (await flags()).talkSonya === true, lines.map((l) => l.text).join(' | ').slice(0, 240))
  // Artem / Maxim / Director via debug talk
  await page.evaluate(() => window.__coderia.talk('artem')); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('Artem story mentions Sonya & pixel leaves', lines.some((l) => /Соня/.test(l.text || '')) && (await flags()).talkArtem === true, lines.length)
  await page.evaluate(() => window.__coderia.talk('maxim')); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('Maxim story expanded (pine smell)', lines.some((l) => /хвоей/.test(l.text || '')) && (await flags()).talkMaxim === true, lines.length)
  await page.evaluate(() => window.__coderia.talk('director')); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('Director dialogue works', lines.length >= 4 && (await flags()).talkDirector === true, lines.length)
  // Igor asks for coffee via real E
  await tp('office', 20, 11)
  await expectPrompt('Поговорить: Игорь', 'Igor prompt')
  await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('Igor first talk asks for coffee (side quest)', lines.some((l) => /кофемашине/.test(l.text || '')) && (await flags()).coffeeAsked === true && (await flags()).talkIgor === true, lines.map((l) => l.text).join(' | ').slice(0, 200))
  // quest tracker shows coffee hint
  check('quest hint points to coffee machine', /кофемашин/i.test(await page.locator('#sideText').textContent()), await page.locator('#sideText').textContent())
  // Journal before coffee
  await key('KeyJ'); await sleep(160)
  check('journal opens with J', await page.locator('#journalModal').isVisible() && await page.evaluate(() => window.__coderia.journalOpen))
  let jTxt = await page.locator('#journalModal').innerText()
  check('journal lists coffee task & 0/5 shards', /Кофе для Игоря/.test(jTxt) && /найдено 0 из 5/i.test(jTxt), jTxt.slice(0, 240))
  await key('Escape'); await sleep(100)
  check('journal closes with Escape', await page.locator('#journalModal').isHidden())
  // coffee machine
  await tp('office', 27, 14)
  await expectPrompt('Кофемашина', 'coffee machine prompt')
  await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('coffee brews (item + flag)', lines.some((l) => /кофе/i.test(l.text || '')) && (await flags()).coffeeMade === true && (await inv()).coffee === 1, { inv: await inv(), f: await flags() })
  // bring coffee to Igor
  await tp('office', 20, 11)
  await expectPrompt('Поговорить: Игорь', 'Igor prompt (deliver)')
  await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  let f = await flags(); let iv = await inv()
  check('Igor receives coffee and rewards energy drink', f.coffeeDone === true && (iv.coffee || 0) === 0 && iv.potion === 1, { f: { coffeeDone: f.coffeeDone }, iv })
  // printer
  await tp('office', 25, 14)
  await expectPrompt('Принтер', 'printer prompt')
  await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('printer jam side story fixed', (await flags()).printerFixed === true && lines.some((l) => /КОДЕРИЯ/.test(l.text || '')), lines.length)
  // office props
  for (const [tx, ty, prompt, flagName, label] of [
    [12, 8, 'Изучить доску задач', 'whiteboardRead', 'whiteboard'],
    [7, 2, 'Посмотреть в окно', 'windowRead', 'window'],
    [28, 11, 'Кулер с водой', null, 'water cooler'],
    [17, 16, 'Шкаф с документами', 'cabinetRead', 'filing cabinet'],
    [12, 5, 'Коробки со старым релизом', 'boxesRead', 'boxes'],
  ]) {
    await tp('office', tx, ty)
    await expectPrompt(prompt, `${label} prompt`)
    await key('KeyE'); await waitOverlay('dialogue', 4000)
    lines = await completeDialogue()
    check(`${label} dialogue works`, lines.length > 0 && (!flagName || (await flags())[flagName] === true), { flag: flagName && (await flags())[flagName], lines: lines.length })
  }
  // mug, dino, papers, office shard
  await tp('office', 6, 11); await expectPrompt('Взять кружку', 'mug prompt'); await interact(); await sleep(50)
  check('mug picked up', (await flags()).pickedMug === true && (await inv()).mug === 1)
  await tp('office', 4, 11); await expectPrompt('Взять динозаврика', 'dino prompt'); await interact(); await sleep(50)
  check('dino picked up', (await flags()).pickedDino === true && (await inv()).dino === 1)
  await tp('office', 9, 16); await expectPrompt('Посмотреть бумаги', 'papers prompt'); await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('desk papers read', (await flags()).fileRead === true && lines.some((l) => /КОДЕРИЯ/.test(l.text || '')))
  await tp('office', 2, 15); await expectPrompt('Подобрать осколок памяти', 'office shard prompt'); await interact(); await sleep(70)
  const toast1 = await toastText()
  check('office memory shard collected with lore toast', (await flags()).shardOffice === true && (await inv()).shard === 1 && /осколок памяти из офиса/i.test(toast1), { f: await flags(), inv: await inv(), toast1 })
  // journal after side tasks
  await key('KeyJ'); await sleep(150)
  jTxt = await page.locator('#journalModal').innerText()
  check('journal reflects completed tasks, shard & notes', /Готово: Игорь/.test(jTxt) && /Готово: принтер/.test(jTxt) && /Найдено 1 из 5/.test(jTxt) && /Лист на столе/.test(jTxt) && /Распечатка принтера/.test(jTxt), jTxt.slice(0, 500))
  await shot('journal')
  await key('KeyJ'); await sleep(100)
  check('journal closes with J', await page.locator('#journalModal').isHidden())

  section('office glitch & portal')
  await tp('office', 5, 11)
  await expectPrompt('Осмотреть рабочий стол', 'own desk prompt')
  await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  f = await flags()
  const toastPortal = await toastText()
  check('desk triggers glitch and opens UNKNOWN_PROCESS portal', f.glitch === true && f.portalOpen === true && /портал/i.test(toastPortal), { f: { glitch: f.glitch, portalOpen: f.portalOpen }, toastPortal })
  check('glitch story includes Sonya reaction', lines.some((l) => l.name === 'Соня' && /дерево/.test(l.text || '')), lines.map((l) => l.name).join(','))
  await sleep(150)
  await shot('office-portal')
  await tp('office', 13, 10)
  await expectPrompt('Войти в портал', 'portal prompt')
  await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('portal dialogue mentions outfit change', lines.some((l) => /куртка/i.test(l.text || '')), lines)
  await waitArea('forest', 6000)
  await waitOverlay('dialogue', 5000)
  check('arrived in forest and outfit changed to Coderia', await page.evaluate(() => window.__coderia.outfit === 'coderia' && window.__coderia.state.area === 'forest'))
  await page.waitForFunction(() => { const i = document.getElementById('dlgPortrait'); return i.complete && i.naturalWidth > 0 && /hero_coderia/.test(i.getAttribute('src') || '') }, null, { timeout: 4000 }).catch(() => {})
  info = await dlgInfo()
  check('Coderia hero portrait shown in digital world', /portrait_hero_coderia\.png/.test(info.src) && await page.evaluate(() => { const i = document.getElementById('dlgPortrait'); return i.complete && i.naturalWidth > 0 }), info.src)
  lines = await completeDialogue()
  check('forest wake acknowledges new outfit & lore', lines.some((l) => /куртк/i.test(l.text || '')) && (await flags()).wakeSeen === true, lines.map((l) => l.text).join(' | ').slice(0, 240))

  section('forest: Bit, signs, pillars, shard')
  await tp('forest', 9, 18)
  await waitOverlay('dialogue')
  check('meetBit triggers in forest', (await flags()).metBit === true)
  lines = await completeDialogue()
  check('Bit grants debug vision', lines.some((l) => /Зрение отладки/.test(l.text || '')) && await page.evaluate(() => !document.getElementById('visionGauge').classList.contains('is-locked')))
  await tp('forest', 10, 19, 180)
  const prBit = await promptInfo()
  check('Bit prompt no longer steals nearby objects', prBit === 'Поговорить: Бит' || prBit === null, prBit)
  await tp('forest', 7, 20); await expectPrompt('Прочитать указатель', 'forest sign prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('forest sign read', (await flags()).forestSignRead === true)
  await tp('forest', 22, 13); await expectPrompt('Прочитать табличку', 'forest tablet prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('forest tablet read', (await flags()).forestTabletRead === true && lines.some((l) => /Логика, Память, Сеть/.test(l.text || '')))
  // wrong pillar first
  await ensureVision(true)
  await tp('forest', 19, 11); await expectPrompt('Осмотреть столб', 'pillar prompt')
  await key('KeyE'); await sleep(60)
  await waitOverlay('dialogue', 2500)
  lines = await completeDialogue()
  check('wrong pillar order resets sequence with hint', (await st()).pillarSeq.length === 0 && (await flags()).pillarsSolved === false && lines.some((l) => /погасли/.test(l.text || '')), lines)
  // correct order [1,0,2]
  await ensureVision(true)
  await tp('forest', 22, 11); await key('KeyE'); await sleep(90)
  await ensureVision(true)
  await tp('forest', 19, 11); await key('KeyE'); await sleep(90)
  await ensureVision(true)
  await tp('forest', 25, 11); await key('KeyE')
  await waitOverlay('dialogue', 3000)
  lines = await completeDialogue()
  check('pillars solved in order [1,0,2] opens barrier', (await flags()).pillarsSolved === true && lines.some((l) => /Получилось/.test(l.text || '')), { f: await flags() })
  await tp('forest', 30, 12, 100)
  await page.keyboard.down('ArrowRight'); await sleep(520); await page.keyboard.up('ArrowRight'); await sleep(60)
  const cross = await pos()
  check('hero can walk through opened forest barrier', cross.x > 516, cross)
  await shot('forest-pillars')
  await ensureVision(false)
  await tp('forest', 12, 24); await expectPrompt('Рассмотреть грибы', 'glow mushrooms prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('glow mushrooms flavor discovered', lines.some((l) => /грибы/i.test(l.text || '')))
  await tp('forest', 35, 22); await expectPrompt('Подобрать осколок памяти', 'forest shard prompt'); await interact(); await sleep(60)
  check('forest shard collected', (await flags()).shardForest === true && (await inv()).shard === 2, { f: await flags(), inv: await inv() })
  await shot('forest')
  await tp('forest', 38, 12, 120)
  await waitArea('village', 6000)
  await sleep(500)
  check('village reached, outfit still Coderia', await page.evaluate(() => window.__coderia.outfit === 'coderia' && document.getElementById('locTitle').textContent === 'Деревня Кодерия'))

  section('village: living world, side characters, tavern, well')
  await tp('village', 19, 10); await expectPrompt('Поговорить: Старейшина Эдвард', 'Edward prompt'); await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('Edward quest «Тревожный сигнал» started', (await flags()).questSignal === true && lines.some((l) => /Мир/.test(l.text || '')), lines.length)
  await shot('village')
  for (const [id, flagName, expectText, label] of [
    ['nika', 'talkNika', /светящийся друг/, 'Nika'],
    ['marta', 'talkMarta', /пирожк/, 'Marta'],
  ]) {
    await page.evaluate((npcId) => window.__coderia.talk(npcId), id); await waitOverlay('dialogue')
    info = await dlgInfo()
    const linesNpc = await completeDialogue()
    check(`${label} new villager talks, portrait loads, flag set`, linesNpc.some((l) => expectText.test(l.text || '')) && (await flags())[flagName] === true && /portrait_/.test(info.src), { lines: linesNpc.length, src: info.src })
  }
  // wander check: Nika/Marta move around their home spot
  const n0 = await page.evaluate(() => window.__coderia.npcPos('nika'))
  let moved = false
  for (let i = 0; i < 24 && !moved; i++) {
    await sleep(250)
    const n1 = await page.evaluate(() => window.__coderia.npcPos('nika'))
    if (n1 && n0 && Math.hypot(n1.x - n0.x, n1.y - n0.y) > 1) moved = true
  }
  check('ambient villagers wander in real time', moved, n0)
  for (const [tx, ty, prompt, flagName, label] of [
    [25, 11, 'Прочитать объявления', 'noticeRead', 'notice board'],
    [12, 13, 'Присесть на скамейку', 'benchSat', 'bench'],
    [14, 13, 'Погладить кота Кузю', 'catPetted', 'cat Kuzia'],
    [15, 8, 'Полюбоваться клумбой', 'flowerSeen', 'flowerbed'],
    [25, 17, 'Осмотреть прилавок', 'marketSeen', 'market stall'],
  ]) {
    await tp('village', tx, ty)
    await expectPrompt(prompt, `${label} prompt`)
    await key('KeyE'); await waitOverlay('dialogue', 4000)
    lines = await completeDialogue()
    check(`${label} interaction works`, lines.length > 0 && (await flags())[flagName] === true, { lines: lines.length })
  }
  await tp('village', 15, 12); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('village sign readable', lines.some((l) => /старейшин/.test(l.text || '')))
  await ensureVision(false)
  await tp('village', 22, 13); await expectPrompt('Заглянуть в колодец', 'well prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('well normal read', (await flags()).wellRead === true && lines.some((l) => /мерцает/.test(l.text || '')))
  await ensureVision(true)
  await tp('village', 22, 13); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('well vision read (villageWell fix) reveals network', (await flags()).wellVisionSeen === true && lines.some((l) => /сеть светящихся нитей/.test(l.text || '')), lines)
  await ensureVision(false)

  // Tavern choices
  await tp('village', 32, 20); await expectPrompt('Поговорить: Трактирщик Фома', 'Foma prompt')
  await key('KeyE'); await waitOverlay('dialogue')
  let gotChoices = await advanceToChoices()
  let choiceInfo = await dlgInfo()
  check('Foma opens 3-choice menu', gotChoices && choiceInfo.choices.length === 3, choiceInfo.choices)
  await page.evaluate(() => window.__coderia.setHP(2))
  await key('Digit2'); await waitOverlay('dialogue')
  gotChoices = await advanceToChoices()
  choiceInfo = await dlgInfo()
  check('digit 2 picks «Расспросить о шахте» and returns to menu', gotChoices && choiceInfo.choices.length === 3, choiceInfo.choices)
  await page.locator('#dlgChoices .choice').nth(0).click(); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('tavern rest heals & restores vision (fomaRested)', (await st()).hp === 5 && (await flags()).fomaRested === true && lines.some((l) => /чай|кружк/i.test(l.text || '')), { st: await st(), lines: lines.map((l) => l.text).join(' ') })
  await tp('village', 32, 20); await key('KeyE'); await waitOverlay('dialogue')
  gotChoices = await advanceToChoices()
  choiceInfo = await dlgInfo()
  check('Foma menu re-opens directly on repeat talk', gotChoices && choiceInfo.choices.length === 3, choiceInfo.choices)
  await key('Digit3'); await sleep(120)
  check('digit 3 closes menu', (await st()).overlay === null)

  // First Boris / Gregor talks
  await tp('village', 11, 12); await expectPrompt('Поговорить: Борис', 'Boris prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('Boris asks for herbs for energy drink (no magic words)', (await flags()).borisMet === true && lines.some((l) => /энергетик «Ясность»/.test(l.text || '')) && !lines.some((l) => /зель|маги|меч/i.test(l.text || '')), lines.map((l) => l.text).join(' ').slice(0, 200))
  await tp('village', 29, 12); await expectPrompt('Поговорить: Грегор', 'Gregor prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('Gregor asks for gear', (await flags()).gregorMet === true && lines.some((l) => /шестерёнк/i.test(l.text || '')))
  await tp('village', 35, 7); await expectPrompt('Подобрать осколок памяти', 'village shard prompt'); await interact(); await sleep(60)
  check('village shard collected', (await flags()).shardVillage === true && (await inv()).shard === 3, { f: await flags(), inv: await inv() })
  await tp('village', 19, 26, 140)
  await waitArea('corrupted', 6000); await sleep(450)
  check('corrupted forest reached', await page.evaluate(() => window.__coderia.state.area === 'corrupted'))

  section('corrupted: Mira, herbs, gear, gate')
  await tp('corrupted', 11, 22); await expectPrompt('Поговорить: Мира', 'Mira prompt'); await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  f = await flags(); iv = await inv()
  check('Mira rescued: flag, energy drink reward, full hp', f.miraRescued === true && iv.potion === 2 && (await st()).hp === 5, { f: { miraRescued: f.miraRescued }, iv, hp: (await st()).hp })
  await tp('corrupted', 7, 22); await expectPrompt('Осмотреть кристалл', 'corrupt crystal prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('corruption crystal studied', (await flags()).corruptCrystalRead === true && lines.some((l) => /трещина/.test(l.text || '')))
  await tp('corrupted', 6, 4); await expectPrompt('Сорвать светящуюся траву', 'herb1 prompt'); await interact(); await sleep(60)
  await page.evaluate(() => window.__coderia.setHP(5))
  await tp('corrupted', 27, 19); await expectPrompt('Сорвать светящуюся траву', 'herb2 prompt'); await interact(); await sleep(60)
  check('two herbs collected', (await flags()).pickedHerb1 && (await flags()).pickedHerb2 && (await inv()).herb === 2, await inv())
  await tp('corrupted', 38, 21); await expectPrompt('Открыть сундук', 'gear chest prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('gear chest gives lift gear', (await flags()).gearTaken === true && (await inv()).gear === 1, await inv())

  // Corrupt gate: vision needed, 3 hits
  await ensureVision(false)
  await tp('corrupted', 31, 5, 90)
  await page.keyboard.down('ArrowUp'); await sleep(45); await page.keyboard.up('ArrowUp'); await sleep(40)
  await page.evaluate(() => window.__coderia.setHP(5))
  await key('Space'); await sleep(160)
  let toastGate = await toastText()
  check('corrupted gate needs debug vision first', (await st()).gateHits === 0 && (await flags()).corruptGateOpen === false && /Зрение отладки/.test(toastGate), toastGate)
  await sleep(380)
  for (let i = 1; i <= 3; i++) {
    let ok = false
    for (let attempt = 0; attempt < 4 && !ok; attempt++) {
      await ensureVision(true)
      await tp('corrupted', 31, 5, 60)
      await page.evaluate(() => { window.__coderia.setHP(5); window.__coderia.setVision(100) })
      await page.keyboard.down('ArrowUp'); await sleep(45); await page.keyboard.up('ArrowUp'); await sleep(30)
      const before = (await st()).gateHits
      await key('Space'); await sleep(460)
      const s2 = await st()
      if (s2.gateHits > before || (await flags()).corruptGateOpen) ok = true
      else await sleep(200)
    }
    if (i < 3) check(`gate hit ${i}/3 registered`, ok && (await st()).gateHits === i && !(await flags()).corruptGateOpen, { gateHits: (await st()).gateHits, ok })
  }
  await sleep(120)
  check('third hit breaks corrupt gate', (await flags()).corruptGateOpen === true && (await st()).gateHits === 3, { gateHits: (await st()).gateHits, open: (await flags()).corruptGateOpen })
  await ensureVision(false)
  await shot('corrupted-gate')
  // mine entrance locked before GregorDone
  await tp('corrupted', 39, 6); await expectPrompt('Войти в старую шахту', 'mine entrance prompt')
  await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('mine entrance locked until Gregor fixes lift', (await st()).area === 'corrupted' && lines.some((l) => /Грегор/.test(l.text || '')), lines)
  await tp('corrupted', 21, 1, 140)
  await waitArea('village', 6000); await sleep(450)

  section('village quest turn-ins')
  await tp('village', 11, 12); await expectPrompt('Поговорить: Борис', 'Boris prompt (turn in)'); await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  f = await flags(); iv = await inv()
  check('Boris turns herbs into energy drink', f.borisDone === true && (iv.herb || 0) === 0 && iv.potion === 3 && lines.some((l) => /энергетик «Ясность»/.test(l.text || '')), { f: f.borisDone, iv })
  await tp('village', 29, 12); await expectPrompt('Поговорить: Грегор', 'Gregor prompt (turn in)'); await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('Gregor repairs lift with gear', (await flags()).gregorDone === true && ((await inv()).gear || 0) === 0)
  await tp('village', 19, 10); await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('Edward points to old mine once lift is repaired', lines.some((l) => /Подъёмник починен/.test(l.text || '')), lines)
  await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('Edward mine hint repeats cleanly', lines.some((l) => /шахт/i.test(l.text || '')))
  await tp('village', 17, 10); await expectPrompt('Поговорить: Мира', 'Mira village prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('Mira back in village', lines.some((l) => /дома/.test(l.text || '')))
  await tp('village', 19, 26, 140); await waitArea('corrupted', 6000); await sleep(450)
  await tp('corrupted', 39, 6); await key('KeyE')
  await waitArea('mine', 6000); await sleep(450)
  check('entered old mine after lift repaired', await page.evaluate(() => window.__coderia.state.area === 'mine'))
  await shot('mine')

  section('mine: levers, archive terminal, chest, lab door')
  await tp('mine', 5, 17); await expectPrompt('Прочитать табличку', 'mine sign prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('mine sign read', (await flags()).mineSignRead === true)
  await tp('mine', 17, 11); await expectPrompt('Прочитать надпись', 'mine clue prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('mine clue gives lever order', (await flags()).mineClueRead === true && lines.some((l) => /Первый поднять/.test(l.text || '')))
  await tp('mine', 23, 12); await expectPrompt('Сесть в вагонетку', 'minecart prompt'); await interact(); await sleep(80)
  check('minecart flavor toast', /вагонетка/i.test(await toastText()), await toastText())
  await tp('mine', 24, 13); await expectPrompt('Подобрать осколок памяти', 'mine shard prompt'); await interact(); await sleep(70)
  check('mine shard collected', (await flags()).shardMine === true && (await inv()).shard === 4, { inv: await inv() })
  // levers target [true,false,true]
  await tp('mine', 14, 9); await expectPrompt('Рычаг 1', 'lever1 prompt'); await interact(); await sleep(60)
  check('lever 1 toggled on (not solved yet)', (await st()).levers[0] === true && (await flags()).mineGateOpen === false, (await st()).levers)
  await tp('mine', 17, 9); await expectPrompt('Рычаг 2', 'lever2 prompt'); await interact(); await sleep(60)
  check('wrong lever combination does not open gate', (await st()).levers[1] === true && (await flags()).mineGateOpen === false, (await st()).levers)
  await interact(); await sleep(80)
  check('toggling middle lever off keeps gate closed until lever 3', (await st()).levers.join(',') === 'true,false,false' && (await flags()).mineGateOpen === false, (await st()).levers)
  await tp('mine', 20, 9); await expectPrompt('Рычаг 3', 'lever3 prompt'); await interact(); await sleep(90)
  check('lever puzzle [true,false,true] opens archive passage', (await st()).levers.join(',') === 'true,false,true' && (await flags()).mineGateOpen === true, (await st()).levers)
  await tp('mine', 36, 8); await expectPrompt('Открыть архивный терминал', 'archive terminal prompt')
  await key('KeyE'); await waitOverlay('terminal')
  let term = await readTerminal('АРХИВ · ФРАГМЕНТ 01')
  const archiveRequired = ['ARCHIVE FRAGMENT: 01', 'WORLD INITIALIZED', 'CREATOR: UNKNOWN', 'OBSERVER: UNKNOWN', 'ACCESS: RESTRICTED']
  check('archive terminal shows all canon lines', archiveRequired.every((l) => term.lines.map((x) => x.trim()).includes(l)), term.lines)
  await shot('terminal-archive')
  await closeTerminalKey()
  check('archive terminal closed & archiveRead set', (await flags()).archiveRead === true && (await st()).overlay === null, await flags())
  await tp('mine', 34, 10); await expectPrompt('Открыть архивный сундук', 'archive chest prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('archive chest gives relic', (await flags()).relicTaken === true && (await inv()).relic === 1)
  await tp('mine', 38, 11); await expectPrompt('Гермодверь лаборатории', 'lab door prompt')
  await key('KeyE')
  await waitArea('lab', 6000); await sleep(450)
  check('lab reached through hermetic door', await page.evaluate(() => window.__coderia.state.area === 'lab'))

  section('lab: notes, consoles, pods, arena console, shard')
  const notePos = [[14, 11, 'note1'], [21, 9, 'note2'], [24, 16, 'note3'], [12, 16, 'note4']]
  for (const [tx, ty, flagName] of notePos) {
    await tp('lab', tx, ty); await expectPrompt('Прочитать запись', `${flagName} prompt`)
    await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
    check(`${flagName} read`, (await flags())[flagName] === true && lines.some((l) => /Запись исследователя/.test(l.name || '')), lines.length)
  }
  await tp('lab', 15, 20); await expectPrompt('Старая консоль', 'labConsole1 prompt'); await interact(); await sleep(90)
  check('lab console 1 flavor', /утечки памяти/.test(await toastText()) && (await flags()).labConsole1 === true, await toastText())
  await ensureVision(false)
  await tp('lab', 22, 18); await expectPrompt('Старая консоль', 'labConsole2 prompt'); await interact(); await sleep(150)
  check('lab console 2 flavor', /карту лаборатории/.test(await toastText()) && (await flags()).labConsole2 === true, await toastText())
  await tp('lab', 13, 8); await expectPrompt('Осмотреть капсулу', 'pod prompt'); await interact(); await sleep(150)
  check('lab pod flavor', /Капсула/.test(await toastText()) && (await flags()).pod === true, await toastText())
  await tp('lab', 11, 10); await expectPrompt('Осмотреть колбу', 'lab tank prompt'); await key('KeyE'); await waitOverlay('dialogue'); lines = await completeDialogue()
  check('lab tank readable', (await flags()).tankRead === true && lines.some((l) => /колб|ростк/i.test(l.text || '')))
  await tp('lab', 10, 16); await expectPrompt('Подобрать осколок памяти', 'lab shard prompt'); await interact(); await sleep(70)
  check('lab shard collected → all 5 shards', (await flags()).shardLab === true && (await inv()).shard === 5, { f: await flags(), inv: await inv() })
  await tp('lab', 31, 11); await expectPrompt('Пульт гермодвери', 'arena console prompt'); await key('KeyE'); await waitOverlay('dialogue')
  lines = await completeDialogue()
  check('arena console opens hermetic door', (await flags()).arenaDoorOpen === true && lines.some((l) => /MEMORY LEAK/.test(l.text || '')), lines.length)
  // journal completeness before reload
  await key('KeyJ'); await sleep(160)
  jTxt = await page.locator('#journalModal').innerText()
  check('journal shows all shards, notes and tasks before finale', /Найдено 5 из 5/.test(jTxt) && /Запись исследователя №4/.test(jTxt) && /Архив: WORLD INITIALIZED/.test(jTxt) && /Реликвия Кодерии/.test(jTxt), jTxt.slice(0, 600))
  await key('Escape'); await sleep(100)

  section('save/reload/continue (mid-game)')
  const saveBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('coderia-save-v1') || 'null'))
  check('save data includes new flags & inventory', saveBefore && saveBefore.v === 1 && saveBefore.area === 'lab' && saveBefore.flags.arenaDoorOpen && saveBefore.flags.shardLab && saveBefore.potions === 3, saveBefore && { area: saveBefore.area, potions: saveBefore.potions, flags: Object.keys(saveBefore.flags || {}).length })
  await page.reload({ waitUntil: 'networkidle' }); await ready(); await sleep(350)
  check('title after reload offers Continue', await page.locator('#btnContinue').isVisible() && await page.evaluate(() => document.getElementById('app').dataset.mode === 'title'))
  await page.locator('#btnContinue').click(); await sleep(350)
  s = await st()
  check('continue restores lab state, shards & potions', s.screen === 'play' && s.area === 'lab' && s.flags.arenaDoorOpen === true && s.flags.shardLab === true && s.inventory.shard === 5 && s.potions === 3 && s.overlay === null, { area: s.area, flags: ['arenaDoorOpen', 'shardLab'].map((k) => s.flags[k]), inv: s.inventory })
  await shot('lab')

  section('arena: boss fight (3 phases, debug vision)')
  await tp('lab', 36, 12, 150)
  await waitArea('arena', 6000)
  await waitOverlay('dialogue', 5000)
  s = await st()
  check('arena entry starts boss with intro & bossbar', s.area === 'arena' && !!s.boss && !(await page.locator('#bossbar').isHidden()))
  check('boss intro dialogue system style', (await page.locator('#bossbar').innerText()).includes('MEMORY LEAK'))
  await shot('boss-intro')
  lines = await completeDialogue()
  let b = await boss()
  check('boss intro finished, phase 1 ready', b && b.phase === 1 && b.hp === 100 && b.introDone === true, b)

  async function attackBossBodyAt(tx, ty) {
    await tp('arena', tx, ty, 60)
    await page.evaluate(() => window.__coderia.setHP(5))
    await page.keyboard.down('ArrowUp'); await sleep(45); await page.keyboard.up('ArrowUp'); await sleep(35)
    await key('Space'); await sleep(450)
  }
  async function advanceBossToPhase(target) {
    for (let i = 0; i < 60; i++) {
      s = await st()
      if (s.overlay === 'dialogue') { await completeDialogue(); await sleep(60); continue }
      b = await boss()
      if (!b || b.phase >= target || s.flags.bossDefeated) break
      await attackBossBodyAt(12, 9)
    }
    s = await st()
    if (s.overlay === 'dialogue') await completeDialogue()
    return boss()
  }
  b = await advanceBossToPhase(2)
  check('boss enters phase 2 (Перегрузка) at 66 HP', b && b.phase === 2, b)
  let bossHud = await page.locator('#bossbar').innerText()
  check('boss bar shows phase 2 & hints', /Фаза 2\/3/.test(bossHud) && /Перегрузка/.test(bossHud), bossHud)
  b = await advanceBossToPhase(3)
  check('boss enters phase 3 (Критическая ошибка) at 33 HP', b && b.phase === 3 && b.hp === 33, b)
  bossHud = await page.locator('#bossbar').innerText()
  check('boss bar shows phase 3 & 3 cores exist', /Фаза 3\/3/.test(bossHud) && b.cores.length === 3, { bossHud, cores: b.cores })
  await shot('boss-phase3')
  // phase 3 without vision = no damage
  await ensureVision(false)
  await tp('arena', 5, 6, 60)
  await page.evaluate(() => window.__coderia.setHP(5))
  await page.keyboard.down('ArrowUp'); await sleep(45); await page.keyboard.up('ArrowUp'); await sleep(35)
  await key('Space'); await sleep(480)
  b = await boss()
  const toastNoVision = await toastText()
  check('phase 3 cores require debug vision', b && b.hp === 33 && /Зрение отладки/.test(toastNoVision), { hp: b && b.hp, toastNoVision })
  // helper to hit core at standing tile
  async function hitCore(tx, ty, expectHp, label) {
    for (let attempt = 0; attempt < 5; attempt++) {
      await ensureVision(true)
      await P.evaluate(() => { window.__coderia.setVision(100); window.__coderia.setHP(5) })
      const sNow = await st()
      if (sNow.overlay === 'dialogue') { await completeDialogue(); await sleep(60); continue }
      await tp('arena', tx, ty, 55)
      await page.evaluate(() => { window.__coderia.setVision(100); window.__coderia.setHP(5) })
      const v = await P.evaluate(() => window.__coderia.state.visionOn)
      if (!v) { await ensureVision(true); continue }
      await page.keyboard.down('ArrowUp'); await sleep(45); await page.keyboard.up('ArrowUp'); await sleep(35)
      await key('Space'); await sleep(460)
      if (expectHp <= 0) {
        if ((await flags()).bossDefeated) return true
        continue
      }
      b = await boss()
      if (b && b.hp <= expectHp) return true
    }
    return false
  }
  check('hit core 1 with vision (33 → 26)', await hitCore(5, 6, 26, 'core1a'), await boss())
  await sleep(2450)
  check('hit core 1 again after cooldown (26 → 19)', await hitCore(5, 6, 19, 'core1b'), await boss())
  check('hit core 2 at east side (19 → 12)', await hitCore(19, 6, 12, 'core2'), await boss())
  check('hit core 3 at south side (12 → 5)', await hitCore(6, 12, 5, 'core3'), await boss())
  // final hit on any available core after cooldown
  await sleep(2450)
  const finalHit = await hitCore(5, 6, 0, 'coreFinal')
  check('final core hit defeats MEMORY LEAK', finalHit && (await flags()).bossDefeated === true, { finalHit, flags: (await flags()).bossDefeated })
  await waitOverlay('terminal', 5000)
  term = await readTerminal('MEMORY FRAGMENT 01')
  check('boss defeat terminal shows MEMORY FRAGMENT 01 / ACCESS GRANTED', term.lines.map((x) => x.trim()).includes('MEMORY FRAGMENT 01') && term.lines.map((x) => x.trim()).includes('ACCESS GRANTED'), term.lines)
  await shot('boss-terminal')
  await closeTerminalKey()
  await waitOverlay('dialogue', 5000)
  lines = await completeDialogue()
  check('post-boss dialogue plays', lines.some((l) => /успокоилось|Фрагмент/i.test(l.text || '')), lines.map((l) => l.text).join(' | ').slice(0, 200))
  await waitFor(() => window.__coderia.state.area === 'office' && window.__coderia.state.overlay === 'dialogue', 6000)
  check('epilogue returns to office in office outfit', await page.evaluate(() => window.__coderia.outfit === 'office' && window.__coderia.state.area === 'office'))
  await shot('epilogue')

  section('finale: epilogue, terminal, lines, complete card, post-game')
  const epiLines = await completeDialogue()
  check('epilogue includes Artem/Maxim/Sonya/Igor', ['Артём', 'Максим', 'Соня', 'Игорь'].every((n) => epiLines.some((l) => l.name === n)), epiLines.map((l) => l.name))
  await waitOverlay('terminal', 6000)
  term = await readTerminal('ТЕРМИНАЛ · ОФИС «ВЕКТОР»')
  const finaleReq = ['SECTOR 01 RESTORED', 'OBSERVER STATUS: ACTIVE', 'TARGET IDENTIFIED', 'VITALI', 'WELCOME BACK, DEVELOPER']
  check('finale terminal preserves all required lines', finaleReq.every((l) => term.lines.map((x) => x.trim()).includes(l)), term.lines)
  await shot('finale-terminal')
  await closeTerminalKey()
  await waitOverlay('dialogue', 5000)
  const finaleTexts = await completeDialogue()
  const joinedFinale = finaleTexts.map((l) => l.text || '').join('\n')
  check('finale lines include «Откуда здесь моё имя?» and Bit «Ты здесь уже был?»', joinedFinale.includes('Подожди. Откуда здесь моё имя?') && joinedFinale.includes('Ты здесь уже был?'), joinedFinale)
  await waitFor(() => window.__coderia.state.screen === 'complete', 5000)
  await sleep(350)
  check('chapter complete screen shown', await page.evaluate(() => document.getElementById('app').dataset.mode === 'complete' && !document.getElementById('chapterComplete').hidden), await page.evaluate(() => document.getElementById('app').dataset.mode))
  const completeTxt = await page.locator('#chapterComplete').innerText()
  check('complete card has CHAPTER I COMPLETE / TO BE CONTINUED...', completeTxt.includes('CHAPTER I COMPLETE') && completeTxt.includes('TO BE CONTINUED...'), completeTxt.slice(0, 200))
  check('chapterDone flag saved', (await flags()).chapterDone === true && await page.evaluate(() => !!(JSON.parse(localStorage.getItem('coderia-save-v1') || '{}').flags || {}).chapterDone))
  await shot('complete')
  await page.locator('#ccExplore').click(); await sleep(300)
  s = await st()
  check('explore office after chapter returns to play', s.screen === 'play' && s.area === 'office' && s.overlay === null && (await page.evaluate(() => window.__coderia.outfit === 'office')), s)
  await shot('postgame-office')
  // post-game NPCs
  for (const [id, re, label] of [['artem', /Релиз прошёл/, 'Artem'], ['maxim', /бэклог/, 'Maxim'], ['igor', /логах/, 'Igor']]) {
    await page.evaluate((npcId) => window.__coderia.talk(npcId), id); await waitOverlay('dialogue')
    const l = await completeDialogue()
    check(`post-game ${label} talks`, l.some((x) => re.test(x.text || '')), l)
  }
  // own desk reopens finale terminal
  await tp('office', 5, 11); await key('KeyE'); await waitOverlay('terminal')
  term = await readTerminal('ТЕРМИНАЛ · ОФИС «ВЕКТОР»')
  check('post-game desk reopens finale terminal', ['SECTOR 01 RESTORED', 'VITALI'].every((l) => term.lines.map((x) => x.trim()).includes(l)), term.lines)
  await closeTerminalKey()
  check('terminal closed after post-game read', (await st()).overlay === null)
  await key('KeyJ'); await sleep(160)
  jTxt = await page.locator('#journalModal').innerText()
  check('post-game journal shows chapter done & collected notes', /Глава I пройдена/.test(jTxt) && /MEMORY FRAGMENT 01/.test(jTxt) && /Найдено 5 из 5/.test(jTxt), jTxt.slice(0, 300))
  await key('Escape'); await sleep(100)

  section('post-game reload & continue')
  await page.reload({ waitUntil: 'networkidle' }); await ready(); await sleep(350)
  check('title after finale offers Continue', await page.locator('#btnContinue').isVisible())
  await page.locator('#btnContinue').click(); await sleep(350)
  s = await st()
  check('post-game continue restores chapterDone & visited 7 areas', s.screen === 'play' && s.flags.chapterDone === true && Object.keys(s.visited).length === 7 && s.inventory.shard === 5, { visited: Object.keys(s.visited), flags: s.flags.chapterDone })
  // movement in post-game
  p0 = await pos(); await page.keyboard.down('ArrowDown'); await sleep(200); await page.keyboard.up('ArrowDown'); await sleep(50); p1 = await pos()
  check('movement works after continue', p1.y - p0.y > 4, { p0, p1 })
  checkNoPageErrors('main flow')
  await ctxMain.close()

  // ═══════════════════════════════════════════════════════════════════════
  // 2. PAUSE / MAP / AUTOSAVE / GAMEOVER
  // ═══════════════════════════════════════════════════════════════════════
  const ctxUtil = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page2 = await ctxUtil.newPage(); page2.setDefaultTimeout(9000); attach(page2)
  section('pause / map / autosave')
  await page2.goto(BASE, { waitUntil: 'networkidle' }); await ready(); await sleep(250)
  await page2.locator('#btnNew').click(); await sleep(180)
  await page2.keyboard.press('Enter'); await waitOverlay('dialogue')
  await completeDialogue()
  check('new game started in utility context', (await flags()).started === true && (await st()).overlay === null, { f: await flags(), o: (await st()).overlay })
  const savedAt1 = await page2.evaluate(() => (JSON.parse(localStorage.getItem('coderia-save-v1') || '{}') || {}).savedAt || 0)
  await sleep(7200)
  const savedAt2 = await page2.evaluate(() => (JSON.parse(localStorage.getItem('coderia-save-v1') || '{}') || {}).savedAt || 0)
  check('autosave updates save after ~6s of play', savedAt2 > savedAt1 && savedAt1 > 0, { savedAt1, savedAt2 })
  // pause opens/closes
  await key('Escape'); await sleep(120)
  check('Escape opens pause modal', await page2.locator('#pauseModal').isVisible() && (await st()).overlay === 'pause')
  check('pause exit button hidden standalone', await page2.locator('#pauseExitBtn').isHidden())
  await page2.locator('#resumeBtn').click(); await sleep(100)
  check('Resume closes pause', await page2.locator('#pauseModal').isHidden() && (await st()).overlay === null)
  await key('Escape'); await sleep(100)
  await page2.locator('#pauseSettingsBtn').click(); await sleep(100)
  check('pause → settings opens', await page2.locator('#settingsModal').isVisible() && await page2.locator('#pauseModal').isHidden())
  await page2.locator('#setSpeed [data-speed="slow"]').click(); await sleep(50)
  await key('Escape'); await sleep(120)
  check('settings back returns to pause', await page2.locator('#pauseModal').isVisible() && (await st()).overlay === 'pause')
  await page2.locator('#resumeBtn').click(); await sleep(80)
  await page2.locator('#setSpeed [data-speed="normal"]').click().catch(() => {})
  await key('Escape'); await sleep(100)
  await page2.locator('#pauseMapBtn').click(); await sleep(120)
  const wmInfo = await page2.evaluate(() => ({
    visible: !document.getElementById('mapModal').hidden,
    nodes: document.querySelectorAll('#wmNodes .wm-node').length,
    current: document.querySelectorAll('#wmNodes .wm-node.is-current').length,
    visited: document.querySelectorAll('#wmNodes .wm-node.is-visited').length,
    caption: document.getElementById('wmCaption').textContent,
  }))
  check('pause → map shows 7 nodes, current & visited, caption', wmInfo.visible && wmInfo.nodes === 7 && wmInfo.visited === 1 && wmInfo.current === 1 && /Исследовано 1 из 7/.test(wmInfo.caption), wmInfo)
  await key('Escape'); await sleep(120)
  check('Escape closes map back to pause', await page2.locator('#mapModal').isHidden() && await page2.locator('#pauseModal').isVisible())
  await page2.locator('#toTitleBtn').click(); await sleep(200)
  check('pause → title returns to title screen, Continue offered', await page2.evaluate(() => document.getElementById('app').dataset.mode === 'title' && !document.getElementById('titleScreen').hidden) && await page2.locator('#btnContinue').isVisible())
  await page2.locator('#btnContinue').click(); await sleep(300)
  check('Continue from title resumes play', (await st()).screen === 'play' && (await st()).overlay === null)
  // HUD map & sound & journal buttons
  await page2.locator('#btnMap').click(); await sleep(120)
  check('HUD map button opens map', await page2.locator('#mapModal').isVisible())
  await page2.locator('#wmOk').click(); await sleep(100)
  check('map closes via Продолжить', await page2.locator('#mapModal').isHidden() && (await st()).overlay === null)
  await page2.locator('#btnSound').click(); await sleep(70)
  let snd = await page2.evaluate(() => ({ pressed: document.getElementById('btnSound').getAttribute('aria-pressed'), en: window.CoderiaAudio.enabled, storage: JSON.parse(localStorage.getItem('coderia-settings-v1') || '{}').sound }))
  check('HUD sound button toggles audio & persists', snd.pressed === 'false' && snd.en === false && snd.storage === false, snd)
  await page2.locator('#btnSound').click(); await sleep(70)
  await page2.locator('#btnJournal').click(); await sleep(120)
  check('HUD journal button opens journal', await page2.locator('#journalModal').isVisible())
  await page2.locator('#jmOk').click(); await sleep(100)
  check('journal closes via Продолжить', await page2.locator('#journalModal').isHidden())

  section('gameover & retry')
  await page2.evaluate(() => window.__coderia.setHP(1))
  await page2.evaluate(() => window.__coderia.teleport('arena', 12, 13))
  await waitOverlay('dialogue', 5000)
  await completeDialogue()
  await page2.waitForSelector('#gameover:not([hidden])', { timeout: 12000 })
  s = await st()
  check('player death opens game over modal', s.overlay === 'gameover' && await page2.locator('#gameover').isVisible() && s.hp === 0, { hp: s.hp, overlay: s.overlay })
  await page2.screenshot({ path: join(SHOTS, 'qa-gameover.png') })
  await page2.locator('#retryBtn').click(); await sleep(450)
  s = await st()
  check('retry restores play with full hearts & no overlay', s.screen === 'play' && s.hp === 5 && s.overlay === null, { screen: s.screen, hp: s.hp, overlay: s.overlay })
  checkNoPageErrors('pause/gameover')
  await ctxUtil.close()

  // ═══════════════════════════════════════════════════════════════════════
  // 3. EMBED MODE (postMessage back to phone home)
  // ═══════════════════════════════════════════════════════════════════════
  const ctxEmbed = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page3 = await ctxEmbed.newPage(); page3.setDefaultTimeout(9000)
  const embErrs = []
  page3.on('pageerror', (e) => embErrs.push(String(e && e.message || e)))
  section('embed mode')
  await page3.route('http://localhost:8765/__embed_host__.html', (route) => route.fulfill({
    status: 200,
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html><body style="margin:0;background:#111"><iframe id="f" src="./coderia/?embed=1" style="border:0;width:100vw;height:100vh;display:block"></iframe><script>window.__msgs=[];window.addEventListener('message',function(e){if(e.data&&e.data.type==='vitaly-game:close')window.__msgs.push(e.data.type)})</script></body></html>`,
  }))
  await page3.goto('http://localhost:8765/__embed_host__.html', { waitUntil: 'networkidle' })
  const frame3 = page3.frames().find((f) => f.url().includes('/coderia/'))
  check('embed iframe loads coderia/?embed=1', !!frame3 && /coderia\/\?embed=1/.test(frame3.url()), frame3 && frame3.url())
  await frame3.waitForFunction(() => window.__coderia && window.__coderia.ready, null, { timeout: 15000 })
  await sleep(250)
  check('is-embed class set in iframe', await frame3.evaluate(() => document.documentElement.classList.contains('is-embed')))
  check('embed title shows backToPhone button, non-embed exit hidden attribute false? (exit visible in pause)', await frame3.evaluate(() => !document.getElementById('btnTitleBack').hidden && !document.getElementById('pauseExitBtn').hidden))
  await frame3.click('#btnTitleBack'); await sleep(150)
  check('title back button posts vitaly-game:close', (await page3.evaluate(() => window.__msgs.length)) === 1, await page3.evaluate(() => window.__msgs))
  await frame3.click('#btnNew'); await sleep(200)
  await frame3.click('#introSkip'); await sleep(200)
  // advance start dialogue with E inside frame (keyboard on page goes to focused frame content)
  for (let i = 0; i < 20; i++) {
    const o = await frame3.evaluate(() => window.__coderia.state.overlay)
    if (o !== 'dialogue') break
    await page3.keyboard.press('KeyE'); await sleep(50)
  }
  check('new game playable inside embed', await frame3.evaluate(() => window.__coderia.state.screen === 'play' && !window.__coderia.state.overlay))
  await page3.keyboard.press('Escape'); await sleep(150)
  check('pause in embed shows exit button', await frame3.locator('#pauseExitBtn').isVisible())
  await frame3.click('#pauseExitBtn'); await sleep(150)
  check('pause exit posts vitaly-game:close to parent', (await page3.evaluate(() => window.__msgs.length)) === 2, await page3.evaluate(() => window.__msgs))
  check('embed mode has no page errors', embErrs.length === 0, embErrs)
  await ctxEmbed.close()

  // ═══════════════════════════════════════════════════════════════════════
  // 4. MOBILE / TOUCH
  // ═══════════════════════════════════════════════════════════════════════
  const ctxMob = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  const page4 = await ctxMob.newPage(); page4.setDefaultTimeout(9000); attach(page4)
  section('mobile 390×844')
  await page4.goto(BASE, { waitUntil: 'networkidle' }); await ready(); await sleep(350)
  check('touch class & touch controls enabled', await page4.evaluate(() => document.documentElement.classList.contains('is-touch') && getComputedStyle(document.getElementById('touch')).display === 'flex'))
  check('no horizontal overflow on mobile', await page4.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), await page4.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]))
  await page4.screenshot({ path: join(SHOTS, 'qa-mobile-title.png') })
  await page4.locator('#btnNew').tap(); await sleep(300)
  await page4.screenshot({ path: join(SHOTS, 'qa-mobile-intro.png') })
  await page4.locator('#introSkip').tap(); await sleep(300)
  for (let i = 0; i < 24; i++) {
    const o = await page4.evaluate(() => window.__coderia.state.overlay)
    if (o !== 'dialogue') break
    const box = await page4.locator('#dlgBox').boundingBox()
    if (box) await page4.locator('#dlgBox').tap({ position: { x: Math.min(60, box.width / 2), y: 30 } }).catch(() => {})
    await sleep(70)
  }
  check('mobile: intro skipped & start dialogue can be tapped through', await page4.evaluate(() => window.__coderia.state.screen === 'play' && !window.__coderia.state.overlay))
  const touchRects = await page4.evaluate(() => {
    const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } }
    return { stick: r('stick'), a: r('tA'), b: r('tB'), vision: r('tVision'), potion: r('tPotion'), vw: innerWidth, vh: innerHeight }
  })
  check('touch controls inside viewport', Object.entries(touchRects).filter(([k]) => k !== 'vw' && k !== 'vh').every(([, r]) => r.l >= 0 && r.t >= 0 && r.r <= touchRects.vw + 0.5 && r.b <= touchRects.vh + 0.5 && r.w > 20 && r.h > 20), touchRects)
  // joystick drag via pointer events
  await page4.evaluate(() => {
    const el = document.getElementById('stick')
    const r = el.getBoundingClientRect()
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2
    const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y })
    el.dispatchEvent(ev('pointerdown', cx, cy))
    el.dispatchEvent(ev('pointermove', cx + 40, cy))
  })
  const mp0 = await pos(); await sleep(350)
  await page4.evaluate(() => {
    const el = document.getElementById('stick')
    const r = el.getBoundingClientRect()
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }))
  })
  await sleep(80)
  const mp1 = await pos()
  check('touch joystick moves hero', mp1.x - mp0.x > 4, { mp0, mp1 })
  await page4.evaluate(() => window.__coderia.setFlag('metBit', true))
  await page4.locator('#tVision').tap(); await sleep(100)
  check('touch debug vision button toggles', (await st()).visionOn === true)
  await page4.locator('#tVision').tap(); await sleep(80)
  await page4.locator('#tB').tap(); await sleep(120)
  await page4.locator('#tPotion').tap(); await sleep(100)
  check('touch attack/potion buttons do not throw', pageErrors.length === 0, pageErrors)
  await page4.evaluate(() => window.__coderia.teleport('office', 5, 11)); await sleep(150)
  await page4.locator('#tA').tap(); await sleep(150)
  check('touch A interacts with nearby desk', (await st()).overlay === 'dialogue')
  // close dialogue via taps
  for (let i = 0; i < 24; i++) {
    const o = await page4.evaluate(() => window.__coderia.state.overlay)
    if (o !== 'dialogue') break
    await page4.locator('#dlgBox').tap({ position: { x: 50, y: 30 } }).catch(() => {})
    await sleep(70)
  }
  await page4.evaluate(() => window.__coderia.teleport('village', 20, 12)); await sleep(300)
  await page4.screenshot({ path: join(SHOTS, 'qa-mobile-play.png') })
  await page4.locator('#btnJournal').tap(); await sleep(200)
  check('mobile journal opens & fits width', await page4.locator('#journalModal').isVisible() && await page4.evaluate(() => { const s = document.querySelector('#journalModal .sheet').getBoundingClientRect(); return s.width <= innerWidth && s.left >= -1 && s.right <= innerWidth + 1 }))
  await page4.screenshot({ path: join(SHOTS, 'qa-mobile-journal.png') })
  await page4.locator('#jmOk').tap(); await sleep(120)
  check('mobile journal closes', await page4.locator('#journalModal').isHidden())
  check('mobile: no page/console errors & no 404', pageErrors.length === 0 && consoleErrors.length === 0 && failed404.length === 0, { pageErrors, consoleErrors, failed404 })
  await ctxMob.close()
} catch (err) {
  console.error('\nFATAL:', err)
  results.push({ name: '[fatal] ' + String(err && err.message || err), ok: false, detail: String(err && err.stack || err).slice(0, 1200) })
} finally {
  await browser.close()
}

const passed = results.filter((r) => r.ok).length
const failed = results.filter((r) => !r.ok)
const report = {
  ranAt: new Date().toISOString(),
  base: BASE,
  total: results.length,
  passed,
  failed: failed.length,
  failures: failed,
  results,
}
writeFileSync(REPORT, JSON.stringify(report, null, 2))
console.log(`\n${passed}/${results.length} checks passed${failed.length ? `, ${failed.length} failed` : ''}. Report: ${REPORT}`)
if (failed.length) {
  for (const f of failed) console.log('FAIL:', f.name, f.detail ? JSON.stringify(f.detail).slice(0, 400) : '')
  process.exit(1)
}
