/* «За пределами кода» — движок пиксельной RPG. Глава I: Кодерия. */
(function () {
  'use strict'

  const STORY = window.CODERIA_STORY
  const MAPS = window.CODERIA_MAPS
  const AUDIO = window.CoderiaAudio

  const TAU = Math.PI * 2
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by)
  const $ = (id) => document.getElementById(id)
  const pad2 = (n) => String(n).padStart(2, '0')

  const EMBED = window.parent !== window
  const HTML = document.documentElement
  const SAVE_KEY = 'coderia-save-v1'
  const SETTINGS_KEY = 'coderia-settings-v1'
  const VIEW_H = 270
  const TILE = 16
  const ZOOM = 2
  const SCALE = 0.5
  const FOOT = { hero: 83, npc: 83, enemy: 63, boss: 217 }
  const DIR_INDEX = { down: 0, up: 1, left: 2, right: 3 }
  const DIR_VEC = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }
  const PORTRAITS = ['hero', 'hero_coderia', 'artem', 'maxim', 'igor', 'director', 'sonya', 'edward', 'boris', 'gregor', 'mira', 'foma', 'nika', 'marta', 'bit', 'memory']
  const NPC_ALIAS = { npc_villager1: 'npc_mira', npc_villager2: 'npc_foma' }
  const TILE_FILES = ['arena_floor', 'arena_floor2', 'barrier', 'bridge', 'corrupt', 'corrupt2', 'crystal_floor', 'deep', 'deep2', 'fence', 'forest', 'forest2', 'grass', 'grass2', 'grass_flower', 'lab_floor', 'lab_floor2', 'lab_wall', 'mine_floor', 'mine_floor2', 'office_carpet', 'office_floor', 'office_floor2', 'path', 'path2', 'rail', 'village', 'village2', 'void', 'void2', 'wall_dark', 'wall_stone', 'water0', 'water1']
  const ENEMY_STATS = {
    bugslime: { hp: 2, speed: 24, aggro: 82, name: 'Баг-слизень' },
    glitchbug: { hp: 2, speed: 40, aggro: 92, name: 'Глитч-жук' },
    pixel: { hp: 2, speed: 34, aggro: 86, name: 'Сломанный пиксель' },
    bat: { hp: 1, speed: 52, aggro: 88, name: 'Нетопырь', fly: true },
    wisp: { hp: 2, speed: 30, aggro: 96, name: 'Блуждающий огонёк', fly: true },
    crawler: { hp: 3, speed: 44, aggro: 92, name: 'Кристальный ползун' },
  }
  const ITEM_ORDER = ['mug', 'dino', 'herb', 'potion', 'coffee', 'gear', 'relic', 'fragment', 'shard']
  const RARE_ITEMS = new Set(['relic', 'fragment', 'gear', 'shard'])
  const SHARD_LIST = [
    ['shardOffice', 'Офис «Вектор»'],
    ['shardForest', 'Неизвестный лес'],
    ['shardVillage', 'Деревня Кодерия'],
    ['shardMine', 'Старая шахта'],
    ['shardLab', 'Лаборатория'],
  ]
  const LAW = [
    { name: 'ПАМЯТЬ', color: '#ff6bcb' },
    { name: 'ЛОГИКА', color: '#ffd43b' },
    { name: 'СЕТЬ', color: '#6ee7ff' },
  ]
  const PILLAR_ORDER = [1, 0, 2]
  const PHASE_NAMES = { 1: 'Накопление', 2: 'Перегрузка', 3: 'Критическая ошибка' }
  const FLAVOR = {
    elderHouse: 'Дом старейшины. Пахнет травами и старыми книгами.',
    borisShop: 'Лавка Бориса. На полках — банки со светящимися травами и фирменные стаканы для энергетика.',
    gregorShop: 'Кузница Грегора. Слышен размеренный стук молота.',
    tavernHouse: 'Таверна «Тихий баг». Из-за двери доносится смех и звон кружек.',
  }
  const IS_TOUCH = HTML.classList.contains('is-touch')
  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  // ── DOM ──────────────────────────────────────────────────────────────────
  const app = $('app')
  const canvas = $('game')
  const ctx = canvas.getContext('2d')
  const ui = {
    backBtn: $('backBtn'), locTitle: $('locTitle'), locSub: $('locSub'), hearts: $('hearts'),
    vision: $('visionGauge'), visionFill: $('visionFill'), btnMap: $('btnMap'), btnSound: $('btnSound'),
    btnPause: $('btnPause'), questText: $('questText'), sideText: $('sideText'), items: $('itemsStrip'),
    bossbar: $('bossbar'), bossPhase: $('bossPhase'), bossFill: $('bossFill'), bossWeak: $('bossWeak'),
    prompt: $('prompt'), promptKey: $('promptKey'), promptText: $('promptText'),
    toast: $('toast'), touch: $('touch'), stick: $('stick'), knob: $('stickKnob'),
    dialogue: $('dialogue'), dlgPortraitWrap: $('dlgPortraitWrap'), dlgPortrait: $('dlgPortrait'),
    dlgBox: $('dlgBox'), dlgName: $('dlgName'), dlgText: $('dlgText'), dlgChoices: $('dlgChoices'), dlgNext: $('dlgNext'),
    terminal: $('terminal'), terminalTitle: $('terminalTitle'), terminalClose: $('terminalClose'),
    terminalLines: $('terminalLines'), terminalOk: $('terminalOk'),
    mapModal: $('mapModal'), wmStage: $('wmStage'), wmSvg: $('wmSvg'), wmNodes: $('wmNodes'), wmCaption: $('wmCaption'),
    wmClose: $('wmClose'), wmOk: $('wmOk'),
    settingsModal: $('settingsModal'), setSound: $('setSound'), setShake: $('setShake'), setSpeed: $('setSpeed'),
    settingsClose: $('settingsClose'), settingsOk: $('settingsOk'),
    pauseModal: $('pauseModal'), pauseLoc: $('pauseLoc'), resumeBtn: $('resumeBtn'), pauseMapBtn: $('pauseMapBtn'),
    pauseSettingsBtn: $('pauseSettingsBtn'), toTitleBtn: $('toTitleBtn'), pauseExitBtn: $('pauseExitBtn'), pauseX: $('pauseX'),
    gameover: $('gameover'), retryBtn: $('retryBtn'), goTitleBtn: $('goTitleBtn'),
    titleScreen: $('titleScreen'), btnContinue: $('btnContinue'), btnNew: $('btnNew'), btnSettings: $('btnSettings'),
    btnControls: $('btnControls'), btnTitleBack: $('btnTitleBack'),
    introScreen: $('introScreen'), introLines: $('introLines'), introSkip: $('introSkip'),
    chapterComplete: $('chapterComplete'), ccExplore: $('ccExplore'), ccMenu: $('ccMenu'),
    fader: $('fader'), helpModal: $('helpModal'), helpClose: $('helpClose'), helpOk: $('helpOk'),
    btnJournal: $('btnJournal'), journalModal: $('journalModal'), jmClose: $('jmClose'), jmOk: $('jmOk'),
    jMain: $('jMain'), jSide: $('jSide'), jTasks: $('jTasks'), jShards: $('jShards'), jNotes: $('jNotes'),
  }

  // ── Настройки и сохранение ──────────────────────────────────────────────
  const settings = { sound: true, shake: true, speed: 'normal' }
  const SPEED_MS = { slow: 38, normal: 20, fast: 10, instant: 0 }

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null')
      if (raw && typeof raw === 'object') {
        if (typeof raw.sound === 'boolean') settings.sound = raw.sound
        if (typeof raw.shake === 'boolean') settings.shake = raw.shake
        if (SPEED_MS[raw.speed] !== undefined) settings.speed = raw.speed
      }
    } catch (e) { /* ignore */ }
    AUDIO.setEnabled(settings.sound)
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)) } catch (e) { /* ignore */ }
  }
  function charMs() { return SPEED_MS[settings.speed] === undefined ? 20 : SPEED_MS[settings.speed] }

  function newFlags() {
    return {
      started: false, glitch: false, portalOpen: false, fileRead: false, pickedMug: false, pickedDino: false,
      talkArtem: false, talkMaxim: false, talkIgor: false, talkDirector: false,
      wakeSeen: false, metBit: false, forestSignRead: false, forestTabletRead: false,
      pillarsSolved: false, pillarsSeen: false,
      questSignal: false, miraRescued: false, edwardToldRescue: false,
      borisMet: false, borisDone: false, gregorMet: false, gregorDone: false,
      pickedHerb1: false, pickedHerb2: false, gearTaken: false, relicTaken: false,
      fomaMet: false, wellRead: false, wellVisionSeen: false,
      corruptGateOpen: false, corruptCrystalRead: false, mineLockedSeen: false,
      mineSignRead: false, mineClueRead: false, mineGateOpen: false,
      archiveRead: false, labDoorOpen: false,
      note1: false, note2: false, note3: false, note4: false,
      labConsole1: false, labConsole2: false, pod: false,
      arenaDoorOpen: false, bossDefeated: false, chapterDone: false,
      postArtem: false, postMaxim: false, postIgor: false,
      // Живой мир: дела в офисе, жители, секреты
      coffeeAsked: false, coffeeMade: false, coffeeDone: false, printerFixed: false,
      whiteboardRead: false, windowRead: false, cabinetRead: false, boxesRead: false,
      talkSonya: false, talkNika: false, talkMarta: false, catPetted: false,
      wellRead2: false, benchSat: false, flowerSeen: false, noticeRead: false,
      marketSeen: false, tankRead: false,
      shardOffice: false, shardForest: false, shardVillage: false, shardMine: false, shardLab: false,
    }
  }

  function newState() {
    return {
      screen: 'boot',          // boot | title | intro | play | complete
      overlay: null,           // null | dialogue | terminal | map | settings | pause | help | gameover
      area: 'office', x: 88, y: 216, dir: 'down',
      hp: 5, maxHp: 5, vision: 100, visionOn: false,
      flags: newFlags(),
      inventory: {},
      visited: {},
      levers: [false, false, false],
      pillarSeq: [],
      gateHits: 0,
      time: 0,
      // runtime
      map: null, enemies: [], particles: [], shots: [], zones: [],
      bossActive: false, boss: null, bossIntroPending: false,
      follower: { x: 0, y: 0, init: false },
      walkT: 0, moving: false, attackT: 0, attackCd: 0, attackId: 0, attackHit: null,
      iframes: 0, hurtT: 0, stepT: 0, visionLocked: false, travelCd: 0, msgCd: 0, attackFlavorCd: 0, gateCd: 0,
      idleT: 0, knockX: 0, knockY: 0,
      shakeT: 0, shakeMag: 0, shakeDur: 0.25,
      busy: false, suppressSave: false, opId: 0, dlg: null, term: null,
      flicker: 0, lastSaveAt: 0, saveDirty: false,
      npcAnim: {}, dustT: 0,
    }
  }
  let S = newState()

  function snapshot() {
    return {
      area: S.area, x: Math.round(S.x), y: Math.round(S.y), screen: S.screen, overlay: S.overlay,
      hp: S.hp, maxHp: S.maxHp, vision: S.vision, visionOn: S.visionOn, potions: S.inventory.potion || 0,
      flags: S.flags, inventory: S.inventory, levers: S.levers, pillarSeq: S.pillarSeq, gateHits: S.gateHits,
      enemies: S.enemies.filter((e) => !e.dead).length,
      boss: S.bossActive && S.boss ? { hp: S.boss.hp, phase: S.boss.phase, dead: S.boss.dead } : null,
      visited: S.visited,
    }
  }

  function hasSave() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null')
      return !!(d && d.v === 1 && MAPS[d.area] && typeof d.x === 'number')
    } catch (e) { return false }
  }

  function saveGame(force) {
    if (S.screen !== 'play' && S.screen !== 'complete') return
    if (S.suppressSave || S.bossActive) return
    if (!S.flags.started && !S.flags.chapterDone) return
    const data = {
      v: 1, area: S.area, x: Math.round(S.x), y: Math.round(S.y), dir: S.dir,
      hp: S.hp, maxHp: S.maxHp, vision: Math.round(S.vision), potions: S.inventory.potion || 0,
      inventory: S.inventory, flags: S.flags, visited: S.visited, levers: S.levers,
      pillarSeq: S.pillarSeq, gateHits: S.gateHits, time: Math.round(S.time), savedAt: Date.now(),
    }
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); S.lastSaveAt = Date.now() } catch (e) { /* ignore */ }
  }

  function loadSave() {
    let d = null
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') } catch (e) { d = null }
    if (!d || d.v !== 1 || !MAPS[d.area] || typeof d.x !== 'number') return false
    const st = newState()
    st.flags = Object.assign(newFlags(), d.flags || {})
    st.inventory = Object.assign({}, d.inventory || {})
    if (typeof d.potions === 'number') st.inventory.potion = Math.max(st.inventory.potion || 0, d.potions)
    st.visited = Object.assign({}, d.visited || {})
    st.levers = Array.isArray(d.levers) && d.levers.length === 3 ? d.levers.map(Boolean) : [false, false, false]
    st.pillarSeq = Array.isArray(d.pillarSeq) ? d.pillarSeq.slice() : []
    st.gateHits = typeof d.gateHits === 'number' ? d.gateHits : 0
    st.hp = clamp(Number(d.hp) || 5, 1, 5)
    st.maxHp = 5
    st.vision = clamp(Number(d.vision) || 100, 0, 100)
    st.area = d.area
    st.x = clamp(Number(d.x) || 88, 0, 6000)
    st.y = clamp(Number(d.y) || 216, 0, 6000)
    st.dir = DIR_VEC[d.dir] ? d.dir : 'down'
    st.time = Number(d.time) || 0
    st.flags.started = true
    S = st
    return true
  }

  // ── Ассеты ───────────────────────────────────────────────────────────────
  const IMG = { tiles: {}, objs: {}, hero: {}, heroOffice: {}, heroCoderia: {}, npcs: {}, enemies: {}, boss: {} }
  const ART_DIM = {}
  let assetsReady = false
  let assetsPromise = null

  function collectArtists() {
    const objs = new Set(['portal0', 'portal1', 'portal2', 'chest', 'chest_open', 'lever_off', 'lever_on', 'terminal', 'terminal_on'])
    const npcs = new Set([NPC_ALIAS.npc_villager1, NPC_ALIAS.npc_villager2])
    for (const m of Object.values(MAPS)) {
      for (const o of m.objects || []) if (o.art && o.art !== 'portal') objs.add(o.art)
      for (const n of m.npcs || []) npcs.add(NPC_ALIAS[n.art] || n.art)
    }
    return { objs: [...objs], npcs: [...npcs] }
  }

  function loadImage(list, src, group, name) {
    list.push(new Promise((resolve) => {
      const im = new Image()
      im.onload = () => { IMG[group][name] = im; resolve() }
      im.onerror = () => { console.warn('[coderia] не загружен ассет', src); resolve() }
      im.src = src
    }))
  }

  function loadAssets() {
    if (assetsPromise) return assetsPromise
    const list = []
    TILE_FILES.forEach((n) => loadImage(list, `assets/tiles/${n}.png`, 'tiles', n))
    const art = collectArtists()
    art.objs.forEach((n) => loadImage(list, `assets/objects/${n}.png`, 'objs', n))
    art.npcs.forEach((n) => loadImage(list, `assets/gemini/npcs/${n}.png`, 'npcs', n))
    for (const d of ['down', 'up', 'left', 'right']) {
      for (const f of [0, 1]) {
        loadImage(list, `assets/gemini/hero/hero_${d}_${f}.png`, 'hero', `${d}_${f}`)
        loadImage(list, `assets/gemini/hero/hero_office_${d}_${f}.png`, 'heroOffice', `${d}_${f}`)
        loadImage(list, `assets/gemini/hero/hero_coderia_${d}_${f}.png`, 'heroCoderia', `${d}_${f}`)
      }
    }
    for (const t of Object.keys(ENEMY_STATS)) loadImage(list, `assets/gemini/enemies/enemy_${t}.png`, 'enemies', t)
    for (const p of [1, 2, 3]) loadImage(list, `assets/gemini/boss/boss_phase_${p}.png`, 'boss', 'p' + p)
    PORTRAITS.forEach((n) => { const im = new Image(); im.src = `assets/gemini/portraits/portrait_${n}.png` })
    assetsPromise = Promise.all(list).then(() => {
      // объекты теперь в 2x-разрешении: логические размеры для теней/коллизий — половина
      for (const [n, im] of Object.entries(IMG.objs)) ART_DIM[n] = { w: im.naturalWidth / 2, h: im.naturalHeight / 2 }
      for (const [n, im] of Object.entries(IMG.npcs)) ART_DIM[n] = { w: im.naturalWidth / 2, h: im.naturalHeight / 2 }
      assetsReady = true
      layoutWorld()
      return true
    })
    return assetsPromise
  }

  // ── Канвас ───────────────────────────────────────────────────────────────
  const view = { w: 480, h: VIEW_H }
  function resizeCanvas() {
    const vw = Math.max(1, window.innerWidth)
    const vh = Math.max(1, window.innerHeight)
    const aspect = vw / vh
    const lw = clamp(Math.round(VIEW_H * aspect), 96, 900)
    const bw = lw * ZOOM, bh = VIEW_H * ZOOM
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw
      canvas.height = bh
    }
    view.w = lw
    view.h = VIEW_H
    if (ctx) ctx.imageSmoothingEnabled = false
  }
  function layoutWorld() { resizeCanvas() }

  // ── Звук ─────────────────────────────────────────────────────────────────
  function sfx(name) { try { AUDIO.sfx(name) } catch (e) { /* ignore */ } }
  function scene(name) { try { AUDIO.setScene(name) } catch (e) { /* ignore */ } }
  let audioUnlocked = false
  function unlockAudio() {
    if (audioUnlocked) return
    audioUnlocked = true
    try {
      AUDIO.setEnabled(settings.sound)
      AUDIO.unlock()
      if (S.screen === 'play' && S.map) AUDIO.setScene(S.map.scene)
      else if (S.screen === 'title') AUDIO.setScene('title')
    } catch (e) { /* ignore */ }
  }

  // ── Тосты и подсказки ───────────────────────────────────────────────────
  let toastTimer = 0
  const toastOnceAt = {}
  function showToast(text, ms) {
    if (!text) return
    ui.toast.textContent = text
    ui.toast.hidden = false
    ui.toast.style.animation = 'none'
    void ui.toast.offsetWidth
    ui.toast.style.animation = ''
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => { ui.toast.hidden = true }, ms || 2700)
  }
  function toastOnce(key, text, ms) {
    const now = performance.now()
    if (toastOnceAt[key] && now - toastOnceAt[key] < 1500) return
    toastOnceAt[key] = now
    showToast(text, ms)
  }
  function hideToast() { window.clearTimeout(toastTimer); ui.toast.hidden = true }

  let promptTarget = null
  function hidePrompt() { promptTarget = null; ui.prompt.hidden = true }
  function showPrompt(text) {
    ui.promptKey.textContent = IS_TOUCH ? 'A' : 'E'
    if (ui.promptText.textContent !== text) ui.promptText.textContent = text
    ui.prompt.hidden = false
  }

  // ── HUD ──────────────────────────────────────────────────────────────────
  const HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="%C%" d="M12 20.5 4.4 13a4.9 4.9 0 0 1 0-6.9 4.7 4.7 0 0 1 6.8 0l.8.8.8-.8a4.7 4.7 0 0 1 6.8 0 4.9 4.9 0 0 1 0 6.9Z"/></svg>'
  let lastHearts = -1
  function updateHearts() {
    if (lastHearts === S.hp) return
    lastHearts = S.hp
    let html = ''
    for (let i = 0; i < S.maxHp; i++) html += HEART_SVG.replace('%C%', i < S.hp ? 'heart-full' : 'heart-empty')
    ui.hearts.innerHTML = html
    ui.hearts.setAttribute('aria-label', `Здоровье: ${S.hp} из ${S.maxHp}`)
  }
  function updateVisionHud() {
    const v = clamp(Math.round(S.vision), 0, 100)
    ui.visionFill.style.width = v + '%'
    ui.vision.setAttribute('aria-valuenow', String(v))
    const can = !!S.flags.metBit
    ui.vision.classList.toggle('is-on', !!S.visionOn)
    ui.vision.classList.toggle('is-locked', !can)
    app.classList.toggle('is-vision', !!S.visionOn)
  }
  let lastItemsKey = ''
  function updateItems() {
    const parts = []
    for (const id of ITEM_ORDER) {
      const n = S.inventory[id] || 0
      if (n <= 0) continue
      const def = STORY.items[id]
      if (!def) continue
      parts.push({ id, n, def })
    }
    const key = parts.map((p) => p.id + ':' + p.n).join('|')
    if (key === lastItemsKey) return
    lastItemsKey = key
    ui.items.innerHTML = ''
    for (const p of parts) {
      const chip = document.createElement('span')
      chip.className = 'item-chip' + (RARE_ITEMS.has(p.id) ? ' item-chip--rare' : '')
      chip.dataset.item = p.id
      const ic = document.createElement('b')
      ic.textContent = p.def.icon
      chip.appendChild(ic)
      chip.appendChild(document.createTextNode(' ' + p.def.name + (p.n > 1 ? ' ×' + p.n : '')))
      ui.items.appendChild(chip)
    }
  }
  function setLocation() {
    if (!S.map) return
    ui.locTitle.textContent = S.map.title
    ui.locSub.textContent = S.map.subtitle
  }
  function updateHUD() {
    updateHearts()
    updateVisionHud()
    updateItems()
    setLocation()
    updateQuest()
  }
  function questInfo() {
    const F = S.flags
    let main = ''
    let side = ''
    if (!F.started) { main = 'Осмотреть свой рабочий стол'; side = 'Пятница, 18:47 · офис «Вектор»' }
    else if (F.chapterDone) { main = 'Глава I пройдена'; side = 'Сектор 01 восстановлен · можно исследовать офис и Кодерию' }
    else if (F.bossDefeated) { main = 'Память мира открывается...'; side = '' }
    else if (S.area === 'office') {
      if (!F.glitch) {
        main = 'Осмотреть свой рабочий стол'
        if (F.coffeeMade && !F.coffeeDone) side = 'Отнеси кофе Игорю — он ждёт у своего стола'
        else if (F.coffeeAsked && !F.coffeeMade) side = 'Свари кофе для Игоря в кофемашине у правой стены'
        else if (!F.talkSonya) side = 'Поговори с коллегами — Соня ждёт у окна'
        else side = 'Можно поговорить с коллегами и осмотреться в офисе'
      } else { main = 'Войти в портал «UNKNOWN_PROCESS.exe»'; side = 'Портал в центре офиса' }
    } else if (S.area === 'forest') {
      if (!F.metBit) { main = 'Осмотреться в Неизвестном лесу'; side = 'Кто-то мелькнул на полянке впереди' }
      else if (!F.pillarsSolved) { main = 'Разгадать загадку трёх столбов'; side = 'Q — Зрение отладки · табличка у столбов' }
      else { main = 'Найти деревню Кодерия'; side = 'Тропа на восток · в лесу спрятаны осколки памяти' }
    } else if (S.area === 'village') {
      if (!F.questSignal) { main = 'Найти старейшину Эдварда'; side = 'Дом старейшины к северу от площади · загляни на доску объявлений' }
      else if (!F.miraRescued) { main = 'Найти Миру в Изумрудной кромке'; side = 'Выход к реке на юге деревни' }
      else if (!F.gregorDone) { main = 'Поговорить с Грегором о подъёмнике'; side = 'Кузница на востоке деревни' }
      else { main = 'Вернуться к Эдварду'; side = 'Дом старейшины' }
    } else if (S.area === 'corrupted') {
      if (!F.miraRescued) { main = 'Найти Миру в искажённом лесу'; side = 'Она прячется на юго-западе' }
      else if (!F.corruptGateOpen) { main = 'Пробить стену глитчей на востоке'; side = 'Q — Зрение отладки, затем импульс или E (3 раза)' }
      else if (!F.gregorDone) { main = 'Рассказать Грегору о глитче'; side = 'Кузница в деревне' }
      else { main = 'Войти в старую шахту'; side = 'Вход на востоке за стеной глитчей' }
    } else if (S.area === 'mine') {
      if (!F.mineGateOpen) { main = 'Открыть проход в архив'; side = 'Рычаги в главном зале · надпись на камне' }
      else if (!F.archiveRead) { main = 'Прочитать архивный терминал'; side = 'Архив в восточном конце шахты' }
      else { main = 'Войти в заброшенную лабораторию'; side = 'Гермодверь в архиве' }
    } else if (S.area === 'lab') {
      if (!F.arenaDoorOpen) { main = 'Найти пульт гермодвери'; side = 'Главный зал лаборатории' }
      else { main = 'Войти в ядро утечки'; side = 'Проход на востоке' }
    } else if (S.area === 'arena') {
      main = 'Одолеть MEMORY LEAK'; side = 'Пробел — импульс отладки · Q — Зрение отладки'
    }
    return { main, side }
  }

  function updateQuest() {
    const q = questInfo()
    if (ui.questText.textContent !== q.main) ui.questText.textContent = q.main
    if (ui.sideText.textContent !== q.side) ui.sideText.textContent = q.side
    if (S.overlay === 'journal') refreshJournal()
  }

  // ── Журнал приключений ───────────────────────────────────────────────────
  function journalData() {
    const F = S.flags
    const q = questInfo()
    const tasks = []
    let coffeeTxt = 'Поговорить с Игорем в офисе'
    if (F.coffeeDone) coffeeTxt = 'Готово: Игорь получил кофе и поделился энергетиком'
    else if (F.coffeeMade) coffeeTxt = 'Отнести кофе Игорю в офис'
    else if (F.coffeeAsked) coffeeTxt = 'Сварить кофе в кофемашине у правой стены офиса'
    tasks.push({ title: 'Кофе для Игоря', text: coffeeTxt, done: !!F.coffeeDone, active: !F.coffeeDone })
    tasks.push({ title: 'Починить принтер', text: F.printerFixed ? 'Готово: принтер выдал распечатку о проекте «Кодерия»' : 'Принтер зажевал бумагу в юго-восточном углу офиса', done: !!F.printerFixed, active: !F.printerFixed })
    const found = SHARD_LIST.filter(([id]) => F[id]).length
    tasks.push({ title: 'Осколки памяти', text: `Найдено ${found} из 5${found === 5 ? ' — все осколки собраны!' : ' — ищи мерцание в офисах, лесах и лабораториях'}`, done: found === 5, active: found < 5 })
    const known = [F.talkArtem, F.talkMaxim, F.talkIgor, F.talkDirector, F.talkSonya, F.talkNika, F.talkMarta, F.catPetted, F.fomaMet].filter(Boolean).length
    tasks.push({ title: 'Знакомство с жителями', text: `Удалось пообщаться: ${known} из 9`, done: known >= 9, active: known < 9 })
    const shards = SHARD_LIST.map(([id, label]) => ({ label, found: !!F[id] }))
    const notes = []
    if (F.fileRead) notes.push('Лист на столе: проект «КОДЕРИЯ», Глава I')
    if (F.whiteboardRead) notes.push('Доска задач: «не кормить процесс после полуночи»')
    if (F.printerFixed) notes.push('Распечатка принтера: «сектор 01 · статус: активен»')
    if (F.archiveRead) notes.push('Архив: WORLD INITIALIZED · CREATOR: UNKNOWN · OBSERVER: UNKNOWN')
    for (let i = 1; i <= 4; i++) if (F['note' + i]) notes.push('Запись исследователя №' + i)
    if (F.relicTaken) notes.push('Реликвия Кодерии — тёплое пиксельное сердце')
    if (F.bossDefeated) notes.push('MEMORY FRAGMENT 01 · ACCESS GRANTED')
    if (F.catPetted) notes.push('Кот Кузя поглажен. Мур-р.')
    return { main: q.main, side: q.side, tasks, shards, notes }
  }

  function refreshJournal() {
    const d = journalData()
    if (ui.jMain) ui.jMain.textContent = d.main
    if (ui.jSide) ui.jSide.textContent = d.side || ''
    if (ui.jTasks) {
      ui.jTasks.innerHTML = ''
      for (const t of d.tasks) {
        const li = document.createElement('li')
        li.className = 'journal-task' + (t.done ? ' is-done' : t.active ? ' is-active' : '')
        const mark = document.createElement('span'); mark.className = 'journal-task__mark'; mark.textContent = t.done ? '✓' : '◆'
        const body = document.createElement('div')
        const b = document.createElement('strong'); b.textContent = t.title
        const sp = document.createElement('span'); sp.textContent = t.text
        body.appendChild(b); body.appendChild(sp)
        li.appendChild(mark); li.appendChild(body)
        ui.jTasks.appendChild(li)
      }
    }
    if (ui.jShards) {
      ui.jShards.innerHTML = ''
      for (const sh of d.shards) {
        const el = document.createElement('span')
        el.className = 'shard-chip' + (sh.found ? ' is-found' : '')
        el.textContent = (sh.found ? '✦ ' : '· ') + sh.label
        ui.jShards.appendChild(el)
      }
    }
    if (ui.jNotes) {
      ui.jNotes.innerHTML = ''
      if (!d.notes.length) {
        const li = document.createElement('li'); li.className = 'journal-note is-empty'; li.textContent = 'Пока пусто — читай записки, объявления и терминалы.'
        ui.jNotes.appendChild(li)
      } else {
        for (const n of d.notes) {
          const li = document.createElement('li'); li.className = 'journal-note'; li.textContent = n
          ui.jNotes.appendChild(li)
        }
      }
    }
  }

  function openJournal() {
    if (S.screen !== 'play' || S.overlay || S.bossActive) { if (S.bossActive) sfx('cancel'); return }
    S.overlay = 'journal'
    refreshJournal()
    ui.journalModal.hidden = false
    hidePrompt(); modalClass(); sfx('ui')
  }
  function closeJournal() {
    ui.journalModal.hidden = true
    if (S.overlay === 'journal') S.overlay = null
    modalClass(); saveGame()
  }

  // ── Слои/модалки: общие помощники ───────────────────────────────────────
  function setScreen(name) {
    S.screen = name
    app.dataset.mode = name === 'boot' ? 'title' : name
  }
  function modalClass() {
    const modal = !!S.overlay || S.screen === 'intro' || S.screen === 'complete'
    app.classList.toggle('is-modal', modal)
  }
  function closeAllModals() {
    ui.pauseModal.hidden = true
    ui.settingsModal.hidden = true
    ui.mapModal.hidden = true
    ui.helpModal.hidden = true
    if (ui.journalModal) ui.journalModal.hidden = true
    ui.gameover.hidden = true
    ui.terminal.hidden = true
    ui.dialogue.hidden = true
  }

  function fade(on) { ui.fader.classList.toggle('is-on', !!on) }

  // ── Карта мира ──────────────────────────────────────────────────────────
  const WM_NODES = [
    { id: 'office', label: 'Офис «Вектор»', x: 12, y: 72 },
    { id: 'forest', label: 'Неизвестный лес', x: 27, y: 49 },
    { id: 'village', label: 'Деревня Кодерия', x: 44, y: 63 },
    { id: 'corrupted', label: 'Изумрудная кромка', x: 60, y: 74 },
    { id: 'mine', label: 'Старая шахта', x: 74, y: 56 },
    { id: 'lab', label: 'Лаборатория', x: 82, y: 37 },
    { id: 'arena', label: 'Ядро утечки', x: 91, y: 19 },
  ]
  function buildMapModal() {
    ui.wmNodes.innerHTML = ''
    for (const n of WM_NODES) {
      const el = document.createElement('div')
      el.className = 'wm-node'
      el.dataset.node = n.id
      el.style.left = n.x + '%'
      el.style.top = n.y + '%'
      const dot = document.createElement('span'); dot.className = 'wm-node__dot'
      const lab = document.createElement('span'); lab.className = 'wm-node__label'; lab.textContent = n.label
      el.appendChild(dot); el.appendChild(lab)
      ui.wmNodes.appendChild(el)
    }
    let svg = ''
    for (let i = 0; i < WM_NODES.length - 1; i++) {
      const a = WM_NODES[i], b = WM_NODES[i + 1]
      svg += `<line data-line="${a.id}-${b.id}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`
    }
    ui.wmSvg.innerHTML = svg
  }
  function refreshMapModal() {
    const V = S.visited
    const done = !!S.flags.chapterDone
    let count = 0
    for (const n of WM_NODES) {
      const el = ui.wmNodes.querySelector(`[data-node="${n.id}"]`)
      if (!el) continue
      const visited = !!V[n.id]
      if (visited) count++
      el.classList.toggle('is-visited', visited)
      el.classList.toggle('is-current', n.id === S.area && !done)
      el.classList.toggle('is-restored', visited && (n.id === 'arena' || done))
    }
    for (let i = 0; i < WM_NODES.length - 1; i++) {
      const a = WM_NODES[i], b = WM_NODES[i + 1]
      const line = ui.wmSvg.querySelector(`[data-line="${a.id}-${b.id}"]`)
      if (line) line.classList.toggle('is-open', !!V[a.id] && !!V[b.id])
    }
    ui.mapModal.querySelector('.sheet--map').classList.toggle('is-restored', done)
    ui.wmCaption.textContent = done
      ? 'Сектор 01 восстановлен · Фрагмент памяти 01 получен'
      : `Исследовано ${count} из ${WM_NODES.length} · ${S.map ? S.map.title : ''}`
    ui.wmOk.textContent = done ? 'Продолжить' : 'Продолжить'
  }

  // ── Пауза, настройки, памятка ───────────────────────────────────────────
  function applySettingsUI() {
    ui.btnSound.setAttribute('aria-pressed', settings.sound ? 'true' : 'false')
    ui.btnSound.setAttribute('aria-label', settings.sound ? 'Выключить звук' : 'Включить звук')
    ui.setSound.setAttribute('aria-checked', settings.sound ? 'true' : 'false')
    ui.setShake.setAttribute('aria-checked', settings.shake ? 'true' : 'false')
    ui.setSpeed.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.speed === settings.speed ? 'true' : 'false')
    })
  }
  function toggleSound() {
    settings.sound = !settings.sound
    AUDIO.setEnabled(settings.sound)
    saveSettings()
    applySettingsUI()
    if (settings.sound) { AUDIO.unlock(); sfx('ui') }
  }
  function toggleShake() {
    settings.shake = !settings.shake
    saveSettings()
    applySettingsUI()
    sfx('ui')
  }
  function setSpeed(sp) {
    if (SPEED_MS[sp] === undefined) return
    settings.speed = sp
    saveSettings()
    applySettingsUI()
    sfx('ui')
  }

  function openPause() {
    if (S.screen !== 'play' || S.overlay === 'dialogue' || S.overlay === 'terminal' || S.overlay === 'gameover' || S.overlay === 'journal') return
    closeOverlaySilently()
    S.overlay = 'pause'
    ui.pauseLoc.textContent = S.map ? S.map.title : ''
    ui.pauseExitBtn.hidden = !EMBED
    ui.pauseModal.hidden = false
    hidePrompt()
    modalClass()
    sfx('ui')
  }
  function closeOverlaySilently() {
    ui.pauseModal.hidden = true
    ui.settingsModal.hidden = true
    ui.mapModal.hidden = true
    ui.helpModal.hidden = true
    if (ui.journalModal) ui.journalModal.hidden = true
    if (S.overlay === 'map' || S.overlay === 'journal') S.overlay = null
  }
  function resumeGame() {
    ui.pauseModal.hidden = true
    if (S.overlay === 'pause') S.overlay = null
    modalClass()
    saveGame()
  }
  function openMap(returnTo) {
    if (S.screen !== 'play' && S.screen !== 'complete') return
    if (S.bossActive) { sfx('cancel'); return }
    S.overlay = 'map'
    S.mapReturn = returnTo || 'play'
    ui.pauseModal.hidden = true
    refreshMapModal()
    ui.mapModal.hidden = false
    hidePrompt()
    modalClass()
    sfx('ui')
  }
  function closeMap() {
    ui.mapModal.hidden = true
    const ret = S.mapReturn || 'play'
    S.mapReturn = 'play'
    S.overlay = null
    modalClass()
    if (ret === 'pause') openPause()
    else saveGame()
  }
  function openSettings(returnTo) {
    S.overlay = 'settings'
    S.settingsReturn = returnTo || 'play'
    ui.pauseModal.hidden = true
    applySettingsUI()
    ui.settingsModal.hidden = false
    modalClass()
    sfx('ui')
  }
  function closeSettings() {
    ui.settingsModal.hidden = true
    const ret = S.settingsReturn || 'play'
    S.settingsReturn = 'play'
    S.overlay = null
    modalClass()
    if (ret === 'pause') openPause()
    else if (S.screen === 'title') { S.overlay = null; modalClass() }
    else saveGame()
  }
  function openHelp() {
    S.overlay = 'help'
    S.helpReturn = S.screen === 'title' ? 'title' : 'play'
    ui.helpModal.hidden = false
    modalClass()
    sfx('ui')
  }
  function closeHelp() {
    ui.helpModal.hidden = true
    if (S.overlay === 'help') S.overlay = null
    modalClass()
  }
  function openGameover() {
    S.overlay = 'gameover'
    ui.gameover.hidden = false
    hidePrompt()
    modalClass()
    sfx('error')
  }
  function closeGameover() {
    ui.gameover.hidden = true
    if (S.overlay === 'gameover') S.overlay = null
    modalClass()
  }

  // ── Титульный экран, интро, финал ───────────────────────────────────────
  function showTitle() {
    S.opId++
    S.busy = false; S.suppressSave = false
    S.overlay = null; S.dlg = null; S.term = null
    S.bossActive = false; S.boss = null
    closeAllModals()
    app.classList.remove('is-vision', 'is-boss', 'is-modal')
    ui.bossbar.hidden = true
    ui.bossbar.classList.remove('is-danger')
    hidePrompt(); hideToast()
    window.clearTimeout(toastTimer)
    fade(false)
    setScreen('title')
    ui.titleScreen.hidden = false
    ui.introScreen.hidden = true
    ui.chapterComplete.hidden = true
    ui.btnContinue.hidden = !hasSave()
    ui.btnNew.classList.add('btn--primary')
    ui.btnNew.textContent = hasSave() ? 'Новая игра' : 'Новая игра'
    ui.btnTitleBack.hidden = !EMBED
    modalClass()
    scene('title')
  }

  function startNewGame() {
    if (S.busy) return
    S.opId++
    S = newState()
    S.screen = 'intro'
    S.area = 'office'
    lastHearts = -1; lastItemsKey = ''
    setScreen('intro')
    ui.titleScreen.hidden = true
    ui.chapterComplete.hidden = true
    ui.introScreen.hidden = false
    ui.introLines.innerHTML = ''
    for (const line of STORY.intro) {
      const p = document.createElement('p')
      p.textContent = line
      ui.introLines.appendChild(p)
    }
    ui.introSkip.textContent = 'Начать смену ▸'
    modalClass()
    sfx('confirm')
    // прогреваем мир под интро
    enterArea('office', 'start', { silent: true })
    updateHUD()
  }

  function finishIntro() {
    if (S.screen !== 'intro' || S.busy) return
    S.screen = 'play'
    S.overlay = null
    ui.introScreen.hidden = true
    app.dataset.mode = 'play'
    modalClass()
    S.flags.started = true
    scene(S.map.scene)
    S.x = (S.map.spawns.start[0] + 0.5) * 16
    S.y = (S.map.spawns.start[1] + 0.5) * 16
    S.dir = 'down'
    updateHUD()
    openDialogue(STORY.start, { onDone: () => { S.flags.started = true; saveGame() } })
  }

  function continueGame() {
    if (S.busy) return
    if (!loadSave()) { showToast('Сохранение не найдено'); return }
    S.opId++
    S.screen = 'play'
    S.overlay = null
    S.suppressSave = false
    closeAllModals()
    ui.titleScreen.hidden = true
    ui.introScreen.hidden = true
    ui.chapterComplete.hidden = true
    app.dataset.mode = 'play'
    app.classList.remove('is-vision', 'is-boss', 'is-modal')
    ui.bossbar.hidden = true
    hidePrompt(); hideToast()
    lastHearts = -1; lastItemsKey = ''
    enterArea(S.area, null, { pos: [S.x, S.y], px: true, keepDir: true, silent: true })
    updateHUD()
    saveGame()
    fade(false)
  }

  function finishChapter() {
    const id = ++S.opId
    S.busy = true
    fade(true)
    window.setTimeout(() => {
      if (id !== S.opId) return
      const F = S.flags
      F.chapterDone = true
      S.suppressSave = false
      S.bossActive = false
      S.overlay = null
      S.dlg = null
      closeAllModals()
      app.classList.remove('is-boss', 'is-vision', 'is-modal')
      ui.bossbar.hidden = true
      hidePrompt()
      setScreen('complete')
      const cc = ui.chapterComplete.querySelector('.complete__title')
      const cs = ui.chapterComplete.querySelector('.complete__sub')
      if (cc) cc.textContent = STORY.chapterComplete.title
      if (cs) cs.textContent = STORY.chapterComplete.sub
      ui.chapterComplete.hidden = false
      modalClass()
      scene('ending')
      sfx('confirm')
      updateHUD()
      saveGame(true)
      window.setTimeout(() => { if (id === S.opId) { fade(false); S.busy = false } }, 180)
    }, 260)
  }

  function exploreAfterChapter() {
    if (S.screen !== 'complete') return
    ui.chapterComplete.hidden = true
    S.busy = false
    S.overlay = null
    S.screen = 'play'
    app.dataset.mode = 'play'
    modalClass()
    scene('office')
    updateHUD()
    saveGame(true)
  }

  function closeToPhone() {
    try { window.parent.postMessage({ type: 'vitaly-game:close' }, window.location.origin) } catch (e) { /* ignore */ }
  }

  // ── Диалоги ─────────────────────────────────────────────────────────────
  function openDialogue(lines, opts) {
    if (!lines || !lines.length) { if (opts && opts.onDone) opts.onDone(); return }
    opts = opts || {}
    S.dlg = { lines: lines.slice(), i: 0, full: '', shown: 0, acc: 0, typing: false, blip: 0, onDone: opts.onDone || null, choices: null }
    S.overlay = 'dialogue'
    ui.dialogue.hidden = false
    ui.dlgChoices.hidden = true
    ui.dlgChoices.innerHTML = ''
    modalClass(); hidePrompt()
    setDialogueLine()
    sfx('talk')
  }

  function openChoice(cfg) {
    S.dlg = { lines: [cfg.line], i: 0, full: '', shown: 0, acc: 0, typing: false, blip: 0, onDone: null, choices: cfg.choices || [] }
    S.overlay = 'dialogue'
    ui.dialogue.hidden = false
    ui.dlgChoices.hidden = true
    ui.dlgChoices.innerHTML = ''
    modalClass(); hidePrompt()
    setDialogueLine()
    sfx('talk')
  }

  function setDialogueLine() {
    const d = S.dlg
    if (!d) return
    const line = d.lines[d.i]
    const isSys = line.who === 'system'
    ui.dialogue.classList.toggle('is-system', isSys)
    const name = line.name || STORY.names[line.who] || ''
    ui.dlgName.textContent = name
    if (!isSys) {
      const who = line.portrait || line.who
      const portrait = who === 'hero' ? (S.area === 'office' ? 'hero' : 'hero_coderia') : who
      ui.dlgPortrait.src = `assets/gemini/portraits/portrait_${portrait}.png`
      ui.dlgPortrait.alt = name + (who === 'hero' && S.area !== 'office' ? ' (в костюме Кодерии)' : '')
    }
    d.full = line.text || ''
    d.shown = 0; d.acc = 0; d.typing = true; d.blip = 0
    ui.dlgText.textContent = ''
    ui.dlgBox.classList.remove('is-ready')
    ui.dlgChoices.hidden = true
    ui.dlgNext.textContent = d.i === d.lines.length - 1 ? 'E / Enter ✓' : 'E / Enter ▸'
    if (charMs() === 0) finishDialogueLine()
  }

  function finishDialogueLine() {
    const d = S.dlg
    if (!d) return
    d.shown = d.full.length
    ui.dlgText.textContent = d.full
    d.typing = false
    if (d.choices && d.choices.length) renderChoices()
    else ui.dlgBox.classList.add('is-ready')
  }

  function renderChoices() {
    const d = S.dlg
    if (!d || !d.choices) return
    ui.dlgNext.textContent = ''
    ui.dlgBox.classList.remove('is-ready')
    ui.dlgChoices.innerHTML = ''
    d.choices.forEach((ch, idx) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'choice'
      b.dataset.choice = String(idx)
      const label = document.createElement('span'); label.textContent = ch.label
      b.appendChild(label)
      if (ch.hint) { const sm = document.createElement('small'); sm.textContent = ch.hint; b.appendChild(sm) }
      b.addEventListener('click', (ev) => { ev.stopPropagation(); pickChoice(idx) })
      ui.dlgChoices.appendChild(b)
    })
    ui.dlgChoices.hidden = false
  }

  function pickChoice(idx) {
    const d = S.dlg
    if (!d || !d.choices || d.typing) return
    const ch = d.choices[idx]
    if (!ch) return
    const fn = ch.onPick
    sfx('ui')
    closeDialogue()
    if (fn) fn()
  }

  function updateDialogue(dt) {
    const d = S.dlg
    if (!d || S.overlay !== 'dialogue') return
    if (d.typing) {
      const ms = charMs()
      if (ms <= 0) { finishDialogueLine(); return }
      d.acc += dt * 1000
      const n = Math.min(d.full.length, Math.floor(d.acc / ms))
      if (n > d.shown) {
        const prev = d.shown
        d.shown = n
        ui.dlgText.textContent = d.full.slice(0, n)
        if (Math.floor(n / 7) > Math.floor(prev / 7)) { sfx('blip'); d.blip++ }
        if (n >= d.full.length) finishDialogueLine()
      }
    }
  }

  function advanceDialogue() {
    const d = S.dlg
    if (!d || S.overlay !== 'dialogue') return
    if (d.choices && d.choices.length) { if (!d.typing) return }
    if (d.typing) { finishDialogueLine(); return }
    if (d.i < d.lines.length - 1) {
      d.i++
      setDialogueLine()
      return
    }
    const cb = d.onDone
    closeDialogue()
    if (cb) cb()
  }

  function closeDialogue() {
    S.dlg = null
    ui.dialogue.hidden = true
    ui.dlgChoices.hidden = true
    ui.dlgChoices.innerHTML = ''
    ui.dlgBox.classList.remove('is-ready')
    if (S.overlay === 'dialogue') { S.overlay = null; modalClass() }
  }

  // ── Терминалы ───────────────────────────────────────────────────────────
  function termLineClass(line) {
    if (!line.trim()) return 't-line t-line--dim'
    if (/^(ACCESS|SECTOR|WELCOME|MEMORY FRAGMENT|FRAGMENT 01|WORLD|VITALI|TARGET|OBSERVER|ARCHIVE|CREATOR)/.test(line)) return 't-line t-line--accent'
    if (/^…/.test(line)) return 't-line t-line--dim'
    return 't-line'
  }
  function renderTerminal() {
    const t = S.term
    if (!t) return
    ui.terminalLines.innerHTML = ''
    for (let i = 0; i <= Math.min(t.idx, t.lines.length - 1); i++) {
      const line = t.lines[i]
      const span = document.createElement('span')
      span.className = termLineClass(line)
      span.textContent = i < t.idx ? line : line.slice(0, t.shown)
      if (span.textContent === '') span.textContent = ' '
      ui.terminalLines.appendChild(span)
    }
    ui.terminalLines.scrollTop = ui.terminalLines.scrollHeight
  }
  function showTerminal(lines, title, onClose) {
    if (!lines || !lines.length) { if (onClose) onClose(); return }
    S.term = { lines: lines.slice(), idx: 0, shown: 0, acc: 0, title: title || 'ТЕРМИНАЛ', onClose: onClose || null, done: false }
    if (S.overlay === 'dialogue') { S.dlg = null; ui.dialogue.hidden = true }
    S.overlay = 'terminal'
    ui.terminalTitle.textContent = S.term.title
    ui.terminal.hidden = false
    modalClass(); hidePrompt()
    sfx('confirm')
    if (charMs() === 0) {
      S.term.idx = S.term.lines.length
      S.term.done = true
      S.term.shown = 0
      renderTerminal()
    } else {
      renderTerminal()
    }
  }
  function updateTerminal(dt) {
    const t = S.term
    if (!t || S.overlay !== 'terminal' || t.done) return
    const ms = charMs()
    if (ms <= 0) { t.idx = t.lines.length; t.done = true; renderTerminal(); return }
    const line = t.lines[t.idx]
    t.acc += dt * 1000
    const n = Math.min(line.length, Math.floor(t.acc / ms))
    if (n !== t.shown) {
      t.shown = n
      renderTerminal()
    }
    if (t.shown >= line.length) {
      t.idx++
      t.shown = 0; t.acc = 0
      if (t.idx >= t.lines.length) { t.done = true }
      else sfx('blip')
      renderTerminal()
    }
  }
  function advanceTerminal() {
    const t = S.term
    if (!t || S.overlay !== 'terminal') return
    if (!t.done) {
      t.idx = t.lines.length; t.done = true; t.shown = 0
      renderTerminal()
      return
    }
    closeTerminal()
  }
  function closeTerminal() {
    const t = S.term
    if (!t) return
    const cb = t.onClose
    S.term = null
    ui.terminal.hidden = true
    if (S.overlay === 'terminal') { S.overlay = null; modalClass() }
    if (cb) cb()
  }

  // ── Мир: геометрия и коллизии ───────────────────────────────────────────
  function tileX() { return Math.floor(S.x / TILE) }
  function tileY() { return Math.floor(S.y / TILE) }
  function areaW() { return S.map ? S.map.rows[0].length * TILE : 0 }
  function areaH() { return S.map ? S.map.rows.length * TILE : 0 }
  function objBase(o) { return { x: (o.tx + 0.5) * TILE, y: (o.ty + 0.5) * TILE } }
  function npcBase(n) { return { x: (n.tx + 0.5) * TILE, y: (n.ty + 0.5) * TILE } }
  function npcArt(n) { return NPC_ALIAS[n.art] || n.art }
  function objBaseArt(o) {
    if (!o.art) return null
    if (o.art === 'portal') return 'portal0'
    if (o.lever !== undefined) return 'lever_off'
    if (o.art === 'chest') return 'chest'
    if (o.art === 'terminal' || o.art === 'terminal_on') return 'terminal'
    return o.art
  }
  function objVisible(o) {
    if (o.hideIf && S.flags[o.hideIf]) return false
    if (o.showIf && !S.flags[o.showIf]) return false
    if (o.id === 'corruptGate' && S.flags.corruptGateOpen) return false
    if (o.portal && !S.flags.portalOpen) return false
    return true
  }
  function npcVisible(n) {
    if (n.id === 'bit' && S.flags.metBit) return false
    if (n.hideIf && S.flags[n.hideIf]) return false
    if (n.showIf && !S.flags[n.showIf]) return false
    return true
  }
  function objCurrentArt(o) {
    if (o.lever !== undefined) return S.levers[o.lever] ? 'lever_on' : 'lever_off'
    if (o.art === 'chest') {
      if (o.id === 'gearChest' && S.flags.gearTaken) return 'chest_open'
      if (o.id === 'archiveChest' && S.flags.relicTaken) return 'chest_open'
    }
    if (o.id === 'labDoor') return S.flags.archiveRead ? 'terminal_on' : 'terminal'
    if (o.id === 'archiveTerminal') return S.flags.archiveRead ? 'terminal_on' : 'terminal'
    if (o.art === 'portal') return 'portal' + (Math.floor(S.time * 7) % 3)
    return o.art
  }
  function objectRect(o) {
    if (!o.solid) return null
    const base = objBaseArt(o)
    if (!base) return null
    const d = ART_DIM[base]
    if (!d) return null
    if (/^item_/.test(base)) return null
    const p = objBase(o)
    const rw = Math.min(d.w * 0.72, 58)
    const rh = clamp(d.h * 0.3, 8, 18)
    return { x: p.x - rw / 2, y: p.y - rh, w: rw, h: rh }
  }
  function isTileSolid(tx, ty) {
    const map = S.map
    if (!map) return true
    if (tx < 0 || ty < 0 || ty >= map.rows.length || tx >= map.rows[0].length) return true
    const ch = map.rows[ty][tx]
    if (ch === 'B') return map.barrier ? !S.flags[map.barrier.flag] : true
    return map.solid.indexOf(ch) >= 0
  }
  function rectHitsSolid(x0, y0, x1, y1) {
    const tx0 = Math.floor(x0 / TILE), tx1 = Math.floor(x1 / TILE)
    const ty0 = Math.floor(y0 / TILE), ty1 = Math.floor(y1 / TILE)
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (isTileSolid(tx, ty)) return true
    return false
  }
  function isBlockedAt(x, y, hw, top, bot) {
    hw = hw === undefined ? 5.5 : hw
    top = top === undefined ? 5 : top
    bot = bot === undefined ? 4 : bot
    const l = x - hw, r = x + hw, t = y - top, b = y + bot
    if (rectHitsSolid(l, t, r, b)) return true
    for (const o of S.map.objects) {
      if (!o.solid || !objVisible(o)) continue
      const rc = objectRect(o)
      if (!rc) continue
      if (r > rc.x && l < rc.x + rc.w && b > rc.y && t < rc.y + rc.h) {
        // маленькие объекты (травы, записки) не мешают
        if (Math.abs(x - (rc.x + rc.w / 2)) < 64 && Math.abs(y - (rc.y + rc.h)) < 64) return true
      }
    }
    for (const n of S.map.npcs) {
      if (!npcVisible(n)) continue
      const p = npcPos(n)
      if (r > p.x - 7 && l < p.x + 7 && b > p.y - 7 && t < p.y + 5) return true
    }
    return false
  }
  function moveWithCollisions(ent, dx, dy, hw, top, bot) {
    let moved = false
    if (dx) {
      const nx = ent.x + dx
      if (!isBlockedFor(ent, nx, ent.y, hw, top, bot)) { ent.x = nx; moved = true }
    }
    if (dy) {
      const ny = ent.y + dy
      if (!isBlockedFor(ent, ent.x, ny, hw, top, bot)) { ent.y = ny; moved = true }
    }
    return moved
  }
  function isBlockedFor(ent, x, y, hw, top, bot) {
    const l = x - hw, r = x + hw, t = y - top, b = y + bot
    if (rectHitsSolid(l, t, r, b)) return true
    for (const o of S.map.objects) {
      if (!o.solid || !objVisible(o)) continue
      const rc = objectRect(o)
      if (!rc) continue
      if (r > rc.x && l < rc.x + rc.w && b > rc.y && t < rc.y + rc.h) return true
    }
    return false
  }
  function findSafeSpot(px, py) {
    if (!isBlockedAt(px, py, 6, 6, 5)) return { x: px, y: py }
    const cx = Math.floor(px / TILE), cy = Math.floor(py / TILE)
    for (let rad = 1; rad <= 12; rad++) {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue
        const tx = cx + dx, ty = cy + dy
        if (tx < 1 || ty < 1 || tx >= S.map.rows[0].length - 1 || ty >= S.map.rows.length - 1) continue
        if (isTileSolid(tx, ty)) continue
        const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE
        if (!isBlockedAt(x, y, 6, 6, 5)) return { x, y }
      }
    }
    return { x: px, y: py }
  }

  // ── Частицы и тряска ────────────────────────────────────────────────────
  function spawnParticles(x, y, color, count, opt) {
    opt = opt || {}
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU
      const sp = (opt.speed || 34) * (0.4 + Math.random() * 0.8)
      S.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (opt.up || 10),
        life: (opt.life || 0.5) * (0.6 + Math.random() * 0.6), max: opt.life || 0.5,
        color: color || '#fff', size: opt.size || 2, g: opt.gravity === undefined ? 30 : opt.gravity,
      })
    }
    if (S.particles.length > 220) S.particles.splice(0, S.particles.length - 220)
  }
  function updateParticles(dt) {
    for (let i = S.particles.length - 1; i >= 0; i--) {
      const p = S.particles[i]
      p.life -= dt
      if (p.life <= 0) { S.particles.splice(i, 1); continue }
      p.x += p.vx * dt; p.y += p.vy * dt
      p.vy += p.g * dt
      p.vx *= 0.98
    }
  }
  function shake(mag, dur) {
    if (!settings.shake || REDUCED) return
    S.shakeMag = Math.max(S.shakeMag, mag)
    S.shakeDur = Math.max(S.shakeT, dur || 0.25)
    S.shakeT = Math.max(S.shakeT, dur || 0.25)
  }
  function flashHurt() {
    app.classList.remove('is-hurt')
    void app.offsetWidth
    app.classList.add('is-hurt')
    window.setTimeout(() => app.classList.remove('is-hurt'), 420)
  }

  // ── Вход в локацию ──────────────────────────────────────────────────────
  function makeEnemy(def) {
    const st = ENEMY_STATS[def.type] || ENEMY_STATS.bugslime
    return {
      type: def.type, x: (def.tx + 0.5) * TILE, y: (def.ty + 0.5) * TILE,
      hx: (def.tx + 0.5) * TILE, hy: (def.ty + 0.5) * TILE,
      hp: st.hp, maxHp: st.hp, speed: st.speed, aggro: st.aggro, fly: !!st.fly,
      dead: false, flash: 0, kbx: 0, kby: 0, phase: Math.random() * TAU, t: Math.random() * 2,
      hitId: -1,
    }
  }

  function enterArea(areaId, spawnKey, opts) {
    opts = opts || {}
    S.area = areaId
    S.map = MAPS[areaId]
    S.enemies = (S.map.enemies || []).map(makeEnemy)
    S.shots = []; S.zones = []; S.particles = []
    S.bossActive = false; S.boss = null
    S.visited[areaId] = true
    S.attackT = 0; S.attackCd = 0; S.iframes = 0; S.knockX = 0; S.knockY = 0
    S.attackHit = null
    app.classList.remove('is-boss')
    ui.bossbar.hidden = true
    ui.bossbar.classList.remove('is-danger')
    let px, py
    if (opts.px) { px = opts.pos[0]; py = opts.pos[1] }
    else if (opts.pos) { px = (opts.pos[0] + 0.5) * TILE; py = (opts.pos[1] + 0.5) * TILE }
    else {
      const sp = (spawnKey && S.map.spawns[spawnKey]) || S.map.spawns.default || [2, 2]
      px = (sp[0] + 0.5) * TILE; py = (sp[1] + 0.5) * TILE
    }
    const safe = findSafeSpot(px, py)
    S.x = safe.x; S.y = safe.y
    if (!opts.keepDir) S.dir = 'down'
    S.walkT = 0; S.moving = false
    S.follower.x = S.x - 12; S.follower.y = S.y - 14; S.follower.init = true
    initNpcAnim()
    setLocation()
    if (areaId === 'arena' && !S.flags.bossDefeated) startBoss()
    else scene(S.map.scene)
    updateHUD()
    if (!opts.noSave) saveGame()
  }

  // ── Переходы ────────────────────────────────────────────────────────────
  function travelExit(exit) {
    if (S.busy || S.screen !== 'play') return
    if (!exit || !MAPS[exit.area]) return
    S.busy = true
    saveGame()
    const id = S.opId
    hidePrompt()
    fade(true)
    window.setTimeout(() => {
      if (id !== S.opId) return
      enterArea(exit.area, exit.spawn || 'default')
      window.setTimeout(() => {
        if (id !== S.opId) return
        fade(false)
        S.busy = false
      }, 170)
    }, 220)
  }

  // ── Предметы и энергетики ────────────────────────────────────────────────────
  function pickupItem(item, flag) {
    S.flags[flag] = true
    S.inventory[item] = (S.inventory[item] || 0) + 1
    sfx(RARE_ITEMS.has(item) ? 'shard' : 'pickup')
    const def = STORY.items[item]
    showToast('Получено: ' + (def ? def.name : item), 2200)
    spawnParticles(S.x, S.y - 14, item === 'herb' ? '#8dffb0' : '#ffd43b', 8, { up: 16 })
    updateHUD(); saveGame()
  }
  function usePotion() {
    if (S.overlay || S.screen !== 'play' || S.busy) return
    const have = S.inventory.potion || 0
    if (have <= 0) { toastOnce('noPotion', 'Энергетика нет. Борис в деревне варит фирменный «Ясность» из светящихся трав.', 2200); return }
    if (S.hp >= S.maxHp) { toastOnce('hpFull', 'С силами всё в порядке — энергетик пока не нужен.', 1800); return }
    S.inventory.potion = have - 1
    S.hp = Math.min(S.maxHp, S.hp + 2)
    sfx('potion'); spawnParticles(S.x, S.y - 16, '#8dffb0', 12, { up: 18 })
    updateHUD(); saveGame()
    showToast('Энергетик «Ясность»: +2 сердца', 1600)
  }
  function toggleVision() {
    if (S.overlay || S.screen !== 'play' || S.busy) return
    if (!S.flags.metBit) { toastOnce('noVision', 'Зрение отладки ещё недоступно.', 1800); return }
    if (!S.visionOn) {
      if (S.vision < 10) { toastOnce('visionLow', 'Шкала зрения не восстановилась. Подожди немного.', 1800); return }
      S.visionOn = true
      sfx('debug')
      spawnParticles(S.x, S.y - 20, '#6ee7ff', 10, { speed: 28 })
    } else {
      S.visionOn = false
      sfx('cancel')
    }
    updateVisionHud()
  }
  function updateVision(dt) {
    if (!S.flags.metBit) { if (S.visionOn) { S.visionOn = false; updateVisionHud() } return }
    let changed = false
    if (S.visionOn) {
      S.vision = Math.max(0, S.vision - 13 * dt)
      changed = true
      if (S.vision <= 0) {
        S.vision = 0; S.visionOn = false
        sfx('cancel')
        toastOnce('visionOut', 'Зрение отладки погасло. Шкала восстанавливается.', 1700)
      }
    } else if (S.vision < 100) {
      S.vision = Math.min(100, S.vision + 8 * dt)
      changed = true
    }
    if (changed) updateVisionHud()
  }
  function hurtPlayer(n, srcX, srcY) {
    if (S.iframes > 0 || S.overlay === 'gameover' || S.screen !== 'play') return
    S.hp = Math.max(0, S.hp - n)
    S.iframes = 1.05
    sfx('hurt'); flashHurt(); shake(7, 0.32)
    if (srcX !== undefined) {
      const a = Math.atan2(S.y - srcY, S.x - srcX)
      S.knockX = Math.cos(a) * 150
      S.knockY = Math.sin(a) * 150
    }
    spawnParticles(S.x, S.y - 18, '#ff6b8a', 10, { up: 20 })
    updateHearts()
    if (S.hp <= 0) {
      S.visionOn = false; updateVisionHud()
      saveGame()
      openGameover()
    }
  }
  function retryGame() {
    closeGameover()
    S.busy = false; S.suppressSave = false
    const saved = hasSave() && loadSave()
    if (saved) {
      S.hp = S.maxHp; S.vision = 100; S.visionOn = false; S.iframes = 1.2
      S.screen = 'play'; S.overlay = null
      closeAllModals()
      app.dataset.mode = 'play'
      lastHearts = -1; lastItemsKey = ''
      enterArea(S.area, null, { pos: [S.x, S.y], px: true, keepDir: true, silent: true })
    } else {
      S.hp = S.maxHp; S.vision = 100; S.visionOn = false; S.iframes = 1.2
      S.screen = 'play'; S.overlay = null
      closeAllModals(); app.dataset.mode = 'play'
      enterArea(S.area, 'default', { silent: true })
    }
    modalClass()
    UI_SYNC_AFTER_RETRY: {
      // после возможной замены S
      updateHearts(); updateVisionHud(); updateQuest(); updateItems()
      scene(S.map.scene)
      fade(false)
    }
  }

  // ── Взаимодействие с объектами ──────────────────────────────────────────
  const GATE_POINT = { x: (31 + 0.5) * TILE, y: (4 + 0.5) * TILE }

  function pillarState() { return PILLAR_ORDER }

  function handlePillar(o) {
    const F = S.flags
    if (F.pillarsSolved) { toastOnce('pillarSolved', 'Столбы тихо светятся. Загадка уже решена.', 1800); return }
    if (!F.metBit || !S.visionOn) { openDialogue(STORY.pillarNeedVision); return }
    const idx = o.pillar
    if (S.pillarSeq.includes(idx)) { sfx('cancel'); toastOnce('pillarOn', 'Этот столб уже светится.', 1500); return }
    S.pillarSeq.push(idx)
    const law = STORY.pillarLaws[idx]
    if (law) showToast(law.text, 2100)
    const step = S.pillarSeq.length - 1
    if (S.pillarSeq[step] !== PILLAR_ORDER[step]) {
      S.pillarSeq = []
      sfx('cancel'); shake(4, 0.2)
      spawnParticles((o.tx + 0.5) * TILE, (o.ty + 0.5) * TILE - 26, '#8f9fd6', 10)
      const id = S.opId
      window.setTimeout(() => {
        if (id !== S.opId || S.flags.pillarsSolved) return
        if (S.overlay === null && S.screen === 'play') openDialogue(STORY.pillarWrong)
      }, 360)
      saveGame()
      return
    }
    sfx('shard')
    spawnParticles((o.tx + 0.5) * TILE, (o.ty + 0.5) * TILE - 28, LAW[idx].color, 10, { up: 22 })
    if (S.pillarSeq.length === 3) {
      F.pillarsSolved = true
      S.pillarSeq = []
      sfx('confirm'); shake(7, 0.35)
      openDialogue(STORY.pillarDone, { onDone: () => { updateQuest(); saveGame() } })
    }
    saveGame()
  }

  function hitCorruptGate() {
    const F = S.flags
    if (F.corruptGateOpen || S.gateCd > 0) return
    if (!S.visionOn) { toastOnce('gateNeedVision', STORY.gateNeedVision, 2400); return }
    S.gateCd = 0.3
    S.gateHits = Math.min(3, S.gateHits + 1)
    sfx('bosshit'); shake(5, 0.2)
    spawnParticles(GATE_POINT.x, GATE_POINT.y, '#ff6bcb', 12, { up: 14 })
    if (S.gateHits >= 3) {
      F.corruptGateOpen = true
      sfx('gate'); shake(8, 0.4)
      spawnParticles(GATE_POINT.x, GATE_POINT.y, '#6ee7ff', 24, { speed: 60, life: 0.7 })
      showToast(STORY.gateBroken, 3000)
      updateQuest()
    } else {
      showToast(`${STORY.gateHit} (${S.gateHits}/3)`, 1600)
    }
    saveGame()
  }

  function handleLever(o) {
    if (S.flags.mineGateOpen) { toastOnce('leverDone', STORY.leverDone, 2000); return }
    const i = o.lever
    S.levers[i] = !S.levers[i]
    sfx('lever')
    const target = (S.map.minePuzzle && S.map.minePuzzle.target) || [true, false, true]
    const ok = S.levers.every((v, k) => v === target[k])
    spawnParticles((o.tx + 0.5) * TILE, (o.ty + 0.5) * TILE - 10, S.levers[i] ? '#ffd43b' : '#8f9fd6', 6, { up: 14 })
    if (ok) {
      S.flags.mineGateOpen = true
      sfx('gate'); shake(6, 0.3)
      showToast(STORY.leverDone, 2800)
      updateQuest()
    } else {
      showToast(STORY.lever, 1300)
    }
    saveGame()
  }

  function openChest(o, item, flag, dialogueKey) {
    if (S.flags[flag]) { toastOnce('chestEmpty', 'Сундук пуст.', 1600); return }
    openDialogue(STORY[dialogueKey], {
      onDone: () => {
        S.flags[flag] = true
        S.inventory[item] = (S.inventory[item] || 0) + 1
        sfx('chest')
        const def = STORY.items[item]
        showToast('Получено: ' + (def ? def.name : item), 2400)
        spawnParticles(objBase(o).x, objBase(o).y - 12, '#ffd43b', 14, { up: 24 })
        updateHUD(); updateQuest(); saveGame()
      },
    })
  }

  function handleObject(o) {
    const F = S.flags
    const id = o.id
    switch (id) {
      case 'ownDesk':
        if (F.chapterDone) { showTerminal(STORY.finaleTerminal, 'ТЕРМИНАЛ · ОФИС «ВЕКТОР»', null); return }
        if (!F.glitch) {
          openDialogue(STORY.ownDesk, { onDone: () => triggerGlitch() })
        } else if (F.portalOpen) {
          showToast('Монитор тихо мерцает. Портал всё ещё открыт.', 2000)
        } else {
          showToast('Монитор в порядке... кажется.', 1800)
        }
        return
      case 'ownMug': pickupItem('mug', 'pickedMug'); return
      case 'ownDino': pickupItem('dino', 'pickedDino'); return
      case 'deskFile':
        if (F.fileRead) { toastOnce('fileRead', 'Бумаги уже прочитаны.', 1600); return }
        F.fileRead = true; sfx('pickup')
        openDialogue(STORY.deskFile, { onDone: () => { updateHUD(); saveGame() } })
        return
      case 'portal':
        if (!F.portalOpen) return
        sfx('portal')
        openDialogue(STORY.portalEnter, { onDone: () => travelExit({ area: 'forest', spawn: 'default' }) })
        return
      case 'forestTablet':
        openDialogue(STORY.forestTablet, { onDone: () => { F.forestTabletRead = true; saveGame() } }); return
      case 'forestSign':
        openDialogue(STORY.forestSign, { onDone: () => { F.forestSignRead = true; saveGame() } }); return
      case 'villageSign':
        openDialogue(STORY.villageSign); return
      case 'mineSign':
        openDialogue(STORY.mineSign, { onDone: () => { F.mineSignRead = true; saveGame() } }); return
      case 'mineClue':
        openDialogue(STORY.mineClue, { onDone: () => { F.mineClueRead = true; saveGame() } }); return
      case 'pillar0': case 'pillar1': case 'pillar2':
        handlePillar(o); return
      case 'corruptGate':
        hitCorruptGate(); return
      case 'corruptCrystal':
        if (!F.corruptCrystalRead) {
          F.corruptCrystalRead = true
          openDialogue(STORY.corruptCrystal, { onDone: saveGame })
        } else {
          toastOnce('crystalAgain', 'Осколок всё ещё шепчет обрывками чужой памяти.', 2200)
        }
        return
      case 'memoryRift1': case 'memoryRift2': case 'labRift':
        sfx('shard'); showToast(STORY.rift, 2800); return
      case 'villageWell': case 'well':
        if (S.visionOn) {
          F.wellVisionSeen = true
          openDialogue(STORY.wellVision, { onDone: saveGame })
        } else {
          F.wellRead = true
          openDialogue(STORY.well, { onDone: saveGame })
        }
        return
      case 'herb1': pickupItem('herb', 'pickedHerb1'); return
      case 'herb2': pickupItem('herb', 'pickedHerb2'); return
      case 'gearChest': openChest(o, 'gear', 'gearTaken', 'gearChest'); return
      case 'archiveChest': openChest(o, 'relic', 'relicTaken', 'archiveChest'); return
      case 'mineEntrance':
        if (!F.gregorDone) { openDialogue(STORY.mineLocked); return }
        sfx('gate')
        travelExit({ area: 'mine', spawn: 'fromForest' })
        return
      case 'lever0': case 'lever1': case 'lever2':
        handleLever(o); return
      case 'minecart':
        showToast(STORY.minecart, 2400); return
      case 'archiveTerminal':
        sfx('shard')
        showToast(STORY.archiveFirst, 1500)
        showTerminal(STORY.archiveLines, 'АРХИВ · ФРАГМЕНТ 01', () => {
          if (!S.flags.archiveRead) {
            S.flags.archiveRead = true
            sfx('confirm')
            showToast('Гермодверь лаборатории разблокирована', 2400)
            updateQuest(); saveGame()
          }
        })
        return
      case 'labDoor':
        if (!F.archiveRead) { toastOnce('labDoorLocked', STORY.labDoorLocked, 2800); return }
        sfx('gate')
        travelExit({ area: 'lab', spawn: 'fromMine' })
        return
      case 'note1': case 'note2': case 'note3': case 'note4': {
        const idx = parseInt(id.slice(4), 10) - 1
        if (F[id]) { toastOnce('noteRead', 'Запись уже прочитана.', 1500); return }
        F[id] = true; sfx('pickup')
        openDialogue(STORY.notes[idx], { onDone: () => { updateHUD(); saveGame() } })
        return
      }
      case 'labConsole1': case 'labConsole2': case 'pod':
        if (!F[id]) { F[id] = true; sfx('ui') }
        toastOnce('read:' + id, STORY[id], 3200)
        return
      case 'arenaConsole':
        if (F.arenaDoorOpen) { toastOnce('arenaConsoleDone', STORY.arenaConsoleDone, 2200); return }
        openDialogue(STORY.arenaConsole, {
          onDone: () => {
            S.flags.arenaDoorOpen = true
            sfx('gate'); shake(5, 0.3)
            showToast(STORY.arenaConsoleDone, 2600)
            updateQuest(); saveGame()
          },
        })
        return
      case 'arenaDoor':
        toastOnce('arenaDoorInfo', F.arenaDoorOpen ? STORY.arenaDoorOpen : STORY.arenaDoorLocked, 2100)
        return
      case 'printer':
        if (!F.printerFixed) {
          openDialogue(STORY.printerJam, { onDone: () => {
            S.flags.printerFixed = true; sfx('confirm')
            showToast('Принтер починен!', 2000)
            updateQuest(); saveGame()
          } })
        } else openDialogue(STORY.printerOk, { onDone: saveGame })
        return
      case 'coffeeMachine': {
        if (F.coffeeDone) { toastOnce('coffeeDone', STORY.coffeeAlready[0].text, 2000); return }
        if (!F.coffeeAsked) { openDialogue(STORY.coffeeNotYet, { onDone: saveGame }); return }
        if (F.coffeeMade) { openDialogue(STORY.coffeeAlready, { onDone: saveGame }); return }
        openDialogue(STORY.coffeeBrew, { onDone: () => {
          if (S.flags.coffeeMade) return
          S.flags.coffeeMade = true
          S.inventory.coffee = (S.inventory.coffee || 0) + 1
          sfx('confirm')
          showToast('Получено: Кофе для Игоря', 2400)
          updateHUD(); updateQuest(); saveGame()
        } })
        return
      }
      case 'whiteboard':
        openDialogue(STORY.whiteboard, { onDone: () => { S.flags.whiteboardRead = true; updateQuest(); saveGame() } }); return
      case 'officeWindow':
        openDialogue(STORY.officeWindow, { onDone: () => { S.flags.windowRead = true; updateQuest(); saveGame() } }); return
      case 'waterCooler':
        openDialogue(STORY.waterCooler, { onDone: saveGame }); return
      case 'filingCabinet':
        openDialogue(STORY.filingCabinet, { onDone: () => { S.flags.cabinetRead = true; updateQuest(); saveGame() } }); return
      case 'boxStack':
        openDialogue(STORY.boxStack, { onDone: () => { S.flags.boxesRead = true; updateQuest(); saveGame() } }); return
      case 'catKuzia':
        openDialogue(STORY.catTalk, { onDone: () => {
          S.flags.catPetted = true; sfx('confirm')
          spawnParticles(objBase(o).x, objBase(o).y - 16, '#ff9ecb', 10, { up: 18 })
          updateQuest(); saveGame()
        } }); return
      case 'noticeBoard':
        openDialogue(STORY.noticeBoard, { onDone: () => { S.flags.noticeRead = true; updateQuest(); saveGame() } }); return
      case 'villageBench':
        openDialogue(STORY.benchRest, { onDone: () => { S.flags.benchSat = true; updateQuest(); saveGame() } }); return
      case 'villageFlowerbed':
        openDialogue(STORY.flowerbed, { onDone: () => { S.flags.flowerSeen = true; updateQuest(); saveGame() } }); return
      case 'villageMarket':
        openDialogue(STORY.marketStall, { onDone: () => { S.flags.marketSeen = true; updateQuest(); saveGame() } }); return
      case 'glowMushrooms':
        openDialogue([{ who: 'system', name: 'Луговые грибы', text: STORY.glowMushrooms }], { onDone: saveGame }); return
      case 'labTank':
        openDialogue([{ who: 'system', name: 'Колба', text: STORY.labTank }], { onDone: () => { S.flags.tankRead = true; updateQuest(); saveGame() } }); return
      case 'shardOffice': case 'shardForest': case 'shardVillage': case 'shardMine': case 'shardLab': {
        if (F[id]) { toastOnce('shardGone', 'Осколок уже собран.', 1400); return }
        F[id] = true
        S.inventory.shard = (S.inventory.shard || 0) + 1
        sfx('shard')
        const msg = (STORY.shards && STORY.shards[id]) || 'Осколок памяти собран.'
        showToast(msg, 3800)
        spawnParticles(objBase(o).x, objBase(o).y - 14, '#9be8ff', 16, { up: 24 })
        updateHUD(); updateQuest(); saveGame()
        return
      }
      case 'elderHouse': case 'borisShop': case 'gregorShop': case 'tavernHouse':
        toastOnce('flavor:' + id, FLAVOR[id] || '', 2000); return
      default:
        if (o.pillar !== undefined) { handlePillar(o); return }
        if (o.lever !== undefined) { handleLever(o); return }
    }
  }

  function fomaMenu() {
    openChoice({
      line: { who: 'foma', text: 'С дороги — угостить? Отдых вернёт силы, а разговор — подсказку.' },
      choices: [
        { label: 'Отдохнуть у печи', hint: 'восстановить силы', onPick: () => restAtTavern() },
        { label: 'Расспросить о шахте', onPick: () => openDialogue(STORY.fomaTalk, { onDone: fomaMenu }) },
        { label: 'Поблагодарить и уйти', onPick: () => saveGame() },
      ],
    })
  }
  function restAtTavern() {
    const F = S.flags
    F.fomaRested = true
    const healed = S.hp < S.maxHp
    S.hp = S.maxHp; S.vision = 100
    sfx('potion')
    updateHUD()
    openDialogue(STORY.fomaRest, { onDone: () => { if (healed) showToast('Силы восстановлены!', 1700); saveGame() } })
  }

  function handleNpc(n) {
    const F = S.flags
    switch (n.id) {
      case 'artem':
        if (F.chapterDone) openDialogue(STORY.postGameArtem)
        else if (S.area === 'office' && F.portalOpen) openDialogue(STORY.talkArtemAfter)
        else if (!F.talkArtem) { F.talkArtem = true; openDialogue(STORY.talkArtem, { onDone: saveGame }) }
        else openDialogue(STORY.talkArtemAfter)
        return
      case 'maxim':
        if (F.chapterDone) openDialogue(STORY.postGameMaxim)
        else if (S.area === 'office' && F.portalOpen) openDialogue(STORY.talkMaximAfter)
        else if (!F.talkMaxim) { F.talkMaxim = true; openDialogue(STORY.talkMaxim, { onDone: saveGame }) }
        else openDialogue(STORY.talkMaximAfter)
        return
      case 'igor':
        if (F.chapterDone) openDialogue(STORY.postGameIgor)
        else if (S.area === 'office' && F.portalOpen) openDialogue(STORY.talkIgorAfter)
        else if (!F.talkIgor) {
          F.talkIgor = true; F.coffeeAsked = true
          openDialogue(STORY.talkIgor, { onDone: () => { updateQuest(); saveGame() } })
        } else if (!F.coffeeDone && F.coffeeMade && (S.inventory.coffee || 0) > 0) {
          openDialogue(STORY.coffeeGive, { onDone: () => {
            S.inventory.coffee = Math.max(0, (S.inventory.coffee || 0) - 1)
            F.coffeeDone = true
            S.inventory.potion = (S.inventory.potion || 0) + 1
            sfx('confirm')
            showToast('Кофе доставлен! Получено: энергетик «Ясность»', 2800)
            updateHUD(); updateQuest(); saveGame()
          } })
        } else if (!F.coffeeDone) openDialogue(STORY.talkIgorWaiting, { onDone: saveGame })
        else openDialogue(STORY.talkIgorAfter)
        return
      case 'sonya':
        if (F.chapterDone) openDialogue(STORY.sonyaAfter, { onDone: saveGame })
        else if (F.portalOpen) openDialogue(STORY.sonyaAfter, { onDone: saveGame })
        else if (!F.talkSonya) {
          F.talkSonya = true
          openDialogue(STORY.sonyaTalk, { onDone: () => { updateQuest(); saveGame() } })
        } else openDialogue([{ who: 'sonya', text: 'Я пока держусь подальше от подозрительных экранов. Если что — я за спиной Артёма. Он большой.' }], { onDone: saveGame })
        return
      case 'nika':
        if (!F.talkNika) {
          F.talkNika = true
          openDialogue(STORY.nikaTalk, { onDone: () => { updateQuest(); saveGame() } })
        } else openDialogue(F.miraRescued || F.chapterDone ? STORY.nikaAfter : STORY.nikaTalk, { onDone: saveGame })
        return
      case 'marta':
        if (!F.talkMarta) {
          F.talkMarta = true
          openDialogue(STORY.martaTalk, { onDone: () => { updateQuest(); saveGame() } })
        } else openDialogue(STORY.martaAfter, { onDone: saveGame })
        return
      case 'director':
        if (!F.talkDirector) { F.talkDirector = true; openDialogue(STORY.talkDirector, { onDone: saveGame }) }
        else openDialogue(STORY.talkDirectorAfter)
        return
      case 'edward':
        if (F.chapterDone) { openDialogue(STORY.edwardDone); return }
        if (!F.questSignal) {
          openDialogue(STORY.edwardQuest, {
            onDone: () => {
              F.questSignal = true
              sfx('confirm')
              showToast('Задание: «Тревожный сигнал»', 2600)
              updateQuest(); saveGame()
            },
          })
          return
        }
        if (!F.miraRescued) { openDialogue(STORY.edwardAfter); return }
        if (!F.gregorDone) {
          if (!F.edwardToldRescue) { F.edwardToldRescue = true; openDialogue(STORY.edwardRescued, { onDone: saveGame }) }
          else openDialogue(STORY.edwardAfterRescue)
          return
        }
        openDialogue(STORY.edwardMine)
        return
      case 'boris': {
        const herbs = S.inventory.herb || 0
        if (F.borisDone) { openDialogue(STORY.borisAfter); return }
        if (herbs >= 2) {
          openDialogue(STORY.borisDone, {
            onDone: () => {
              S.inventory.herb = herbs - 2
              F.borisDone = true
              S.inventory.potion = (S.inventory.potion || 0) + 1
              sfx('confirm')
              showToast('Получено: энергетик «Ясность» (H — выпить)', 2800)
              updateHUD(); updateQuest(); saveGame()
            },
          })
          return
        }
        if (herbs === 1) { openDialogue(STORY.borisOne); return }
        if (!F.borisMet) { F.borisMet = true; openDialogue(STORY.borisNeed, { onDone: saveGame }) }
        else openDialogue(STORY.borisNeedHerbs)
        return
      }
      case 'gregor':
        if (F.gregorDone) { openDialogue(STORY.gregorAfter); return }
        if ((S.inventory.gear || 0) >= 1) {
          openDialogue(STORY.gregorDone, {
            onDone: () => {
              S.inventory.gear = Math.max(0, (S.inventory.gear || 0) - 1)
              F.gregorDone = true
              sfx('confirm'); shake(4, 0.25)
              showToast('Подъёмник старой шахты починен!', 2600)
              updateHUD(); updateQuest(); saveGame()
            },
          })
          return
        }
        if (!F.gregorMet) { F.gregorMet = true; openDialogue(STORY.gregorNeed, { onDone: saveGame }) }
        else openDialogue(STORY.gregorNeedGear)
        return
      case 'keeper':
        if (!F.fomaMet) { F.fomaMet = true; saveGame(); openDialogue(STORY.fomaHello, { onDone: fomaMenu }) }
        else fomaMenu()
        return
      case 'mira':
        if (S.area === 'corrupted') {
          openDialogue(STORY.miraRescue, {
            onDone: () => {
              F.miraRescued = true
              S.inventory.potion = (S.inventory.potion || 0) + 1
              sfx('confirm'); sfx('potion')
              showToast('Мира спасена! Получено: энергетик «Ясность»', 3000)
              if (S.hp < S.maxHp) S.hp = S.maxHp
              spawnParticles(S.x, S.y - 16, '#8dffb0', 12, { up: 22 })
              updateHUD(); updateQuest(); saveGame()
            },
          })
        } else {
          openDialogue(STORY.miraVillage)
        }
        return
      default: return
    }
  }

  function bitTalk() {
    if (S.area === 'forest' && !S.flags.pillarsSolved) openDialogue(STORY.bitIdle)
    else {
      openDialogue([{ who: 'bit', text: 'Я рядом! Зрение отладки — на Q, импульс отладки — на Пробел. Если что — жми H, чтобы выпить энергетик.' }])
    }
  }

  // ── Сюжетные скрипты ────────────────────────────────────────────────────
  function triggerGlitch() {
    const F = S.flags
    if (F.glitch) return
    F.glitch = true; F.portalOpen = true
    sfx('glitch'); shake(9, 0.6)
    spawnParticles((5 + 0.5) * TILE, (10 + 0.5) * TILE - 14, '#ff6bcb', 22, { speed: 60, life: 0.8 })
    const id = S.opId
    openDialogue(STORY.glitch, {
      onDone: () => {
        if (id !== S.opId) return
        sfx('portal'); shake(6, 0.4)
        spawnParticles((13 + 0.5) * TILE, (9 + 0.5) * TILE - 22, '#6ee7ff', 26, { speed: 55, life: 0.9, gravity: -6 })
        showToast('В центре офиса открылся портал «UNKNOWN_PROCESS.exe»', 3000)
        updateQuest(); saveGame()
      },
    })
  }

  // ── Атака ───────────────────────────────────────────────────────────────
  function attackPoint() {
    const v = DIR_VEC[S.dir]
    return { x: S.x + v[0] * 20, y: S.y - 12 + v[1] * 18 }
  }
  function tryAttack() {
    if (S.overlay || S.screen !== 'play' || S.busy) return
    if (S.attackCd > 0) return
    S.attackCd = 0.38; S.attackT = 0.2; S.attackHit = new Set(); S.bossHitDone = false
    sfx('attack')
    resolveAttack()
  }
  function resolveAttack() {
    const ap = attackPoint()
    if (!S.attackHit) S.attackHit = new Set()
    for (const e of S.enemies) {
      if (e.dead || S.attackHit.has(e)) continue
      if (dist(ap.x, ap.y, e.x, e.y - 10) < 24) hitEnemy(e, ap)
    }
    if (S.map.id === 'corrupted' && !S.flags.corruptGateOpen && dist(ap.x, ap.y, GATE_POINT.x, GATE_POINT.y) < 28) hitCorruptGate()
    if (S.bossActive && S.boss && !S.boss.dead && !S.bossHitDone) {
      S.bossHitDone = true
      resolveBossHit(ap)
    }
  }
  function hitEnemy(e, ap) {
    S.attackHit.add(e)
    e.hp -= 1; e.flash = 0.16
    const a = Math.atan2(e.y - S.y, e.x - S.x)
    e.kbx = Math.cos(a) * 130; e.kby = Math.sin(a) * 130
    sfx('hit'); shake(3, 0.12)
    spawnParticles(e.x, e.y - 14, '#ffd43b', 6, { up: 16 })
    S.vision = Math.min(100, S.vision + 5)
    if (e.hp <= 0) {
      e.dead = true
      sfx('shard')
      spawnParticles(e.x, e.y - 12, '#ff6bcb', 14, { speed: 52, life: 0.5 })
    }
  }

  // ── Враги ───────────────────────────────────────────────────────────────
  function updateEnemies(dt) {
    for (const e of S.enemies) {
      if (e.dead) continue
      if (e.flash > 0) e.flash -= dt
      if (Math.abs(e.kbx) > 1 || Math.abs(e.kby) > 1) {
        if (!isBlockedFor(e, e.x + e.kbx * dt, e.y, 5, 5, 4)) e.x += e.kbx * dt
        if (!isBlockedFor(e, e.x, e.y + e.kby * dt, 5, 5, 4)) e.y += e.kby * dt
        e.kbx *= 0.86; e.kby *= 0.86
      } else { e.kbx = 0; e.kby = 0 }
      const dx = S.x - e.x, dy = S.y - e.y
      const d = Math.hypot(dx, dy) || 1
      e.t += dt
      if (d < e.aggro) {
        const wob = e.fly ? Math.sin(e.t * 6 + e.phase) * 0.4 : 0
        const vx = dx / d, vy = dy / d
        const nx = e.x + (vx - vy * wob) * e.speed * dt
        const ny = e.y + (vy + vx * wob) * e.speed * dt
        if (!isBlockedFor(e, nx, e.y, 5, 5, 4)) e.x = nx
        if (!isBlockedFor(e, e.x, ny, 5, 5, 4)) e.y = ny
      } else {
        const hx = e.hx + Math.cos(e.t * 0.7 + e.phase) * 18
        const hy = e.hy + Math.sin(e.t * 0.9 + e.phase) * 12
        const ddx = hx - e.x, ddy = hy - e.y
        const dd = Math.hypot(ddx, ddy) || 1
        if (dd > 4) {
          const nx = e.x + ddx / dd * e.speed * 0.35 * dt
          const ny = e.y + ddy / dd * e.speed * 0.35 * dt
          if (!isBlockedFor(e, nx, e.y, 5, 5, 4)) e.x = nx
          if (!isBlockedFor(e, e.x, ny, 5, 5, 4)) e.y = ny
        }
      }
      // контактный урон
      if (d < 15) hurtPlayer(1, e.x, e.y)
    }
  }

  // ── Босс: MEMORY LEAK ───────────────────────────────────────────────────
  function startBoss() {
    const map = S.map
    S.bossActive = true
    S.shots = []; S.zones = []
    const b = {
      hp: 100, maxHp: 100, phase: 1,
      cx: (map.boss.tx + 0.5) * TILE,
      baseY: (map.boss.ty + 0.5) * TILE + 46,
      t: 0, flash: 0, atkT: 0.9, zoneT: 1.4, hitCd: 0, dead: false, introDone: false, hudT: 0,
      cores: (map.boss.sources || []).map((s, i) => ({ i, x: (s[0] + 0.5) * TILE, y: (s[1] + 0.5) * TILE, cd: 0, pulse: i * 2.1 })),
    }
    S.boss = b
    app.classList.add('is-boss')
    ui.bossbar.hidden = false
    scene('boss')
    try { AUDIO.setBossPhase(1) } catch (e) { /* ignore */ }
    updateBossHud()
    const id = S.opId
    openDialogue(STORY.bossIntro, {
      onDone: () => {
        if (id !== S.opId || !S.boss) return
        S.boss.introDone = true
        S.boss.atkT = 0.9
        S.boss.zoneT = 1.2
      },
    })
  }
  function updateBossHud() {
    const b = S.boss
    if (!b) return
    ui.bossFill.style.width = clamp(b.hp / b.maxHp * 100, 0, 100) + '%'
    ui.bossPhase.textContent = `Фаза ${b.phase}/3 · ${PHASE_NAMES[b.phase]}`
    let hint = ''
    if (!b.dead) {
      if (b.phase === 1) hint = STORY.bossHintBody || 'Отправляй импульсы отладки в ядро MEMORY LEAK и уворачивайся от сгустков глитча!'
      else if (b.phase === 2) hint = STORY.bossHintZones || 'Берегись розовых зон перегрузки и продолжай слать импульсы в ядро!'
      else hint = S.visionOn ? STORY.bossHintAttack : STORY.bossHintVisionOff
    }
    if (ui.bossWeak.textContent !== hint) ui.bossWeak.textContent = hint
    ui.bossbar.classList.toggle('is-danger', b.phase >= 2 && !b.dead && S.bossActive)
  }
  function enterBossPhase(n) {
    const b = S.boss
    if (!b) return
    b.phase = n
    b.hp = n === 2 ? 66 : 33
    b.flash = 0.3
    b.atkT = 1.0
    b.zoneT = 1.3
    if (n === 3) for (const c of b.cores) c.cd = 0
    sfx('phase'); shake(n === 2 ? 9 : 11, 0.55)
    try { AUDIO.setBossPhase(n) } catch (e) { /* ignore */ }
    spawnParticles(b.cx, b.baseY - 50, n === 2 ? '#ff8fe0' : '#9b7bff', 28, { speed: 80, life: 0.8 })
    updateBossHud()
    openDialogue(n === 2 ? STORY.bossPhase2 : STORY.bossPhase3)
  }
  function resolveBossHit(ap) {
    const b = S.boss
    if (!b || b.dead) return
    if (b.phase < 3) {
      const nx = (ap.x - b.cx) / 64
      const ny = (ap.y - (b.baseY - 44)) / 56
      if (nx * nx + ny * ny > 1) return
      b.hp = Math.max(0, b.hp - 5)
      b.flash = 0.16
      sfx('bosshit'); shake(5, 0.2)
      spawnParticles(ap.x, ap.y, '#ff8fe0', 10, { up: 16, speed: 46 })
      if (b.phase === 1 && b.hp <= 66) enterBossPhase(2)
      else if (b.phase === 2 && b.hp <= 33) enterBossPhase(3)
      else if (b.hp <= 0) defeatBoss()
      updateBossHud()
      return
    }
    for (const c of b.cores) {
      if (c.cd > 0) continue
      if (dist(ap.x, ap.y, c.x, c.y) > 25) continue
      if (!S.visionOn) { toastOnce('coreVision', STORY.bossHintVisionOff, 1800); continue }
      c.cd = 2.4
      b.hp = Math.max(0, b.hp - 7)
      b.flash = 0.2
      sfx('bosshit'); shake(6, 0.25)
      spawnParticles(c.x, c.y, '#ff8fe0', 18, { speed: 62, life: 0.6 })
      sfx('shard')
      if (b.hp <= 0) { defeatBoss(); return }
      toastOnce('coreHit', 'Ядро нестабильно! Бей по следующему светящемуся ядру!', 1500)
      break
    }
    updateBossHud()
  }
  function updateBoss(dt) {
    const b = S.boss
    if (!b || b.dead || !S.bossActive) return
    b.t += dt
    if (b.flash > 0) b.flash -= dt
    if (b.hitCd > 0) b.hitCd -= dt
    for (const c of b.cores) { if (c.cd > 0) c.cd -= dt; c.pulse += dt }
    b.hudT -= dt
    if (b.hudT <= 0) { b.hudT = 0.15; updateBossHud() }
    if (!b.introDone || S.overlay !== null) return
    if (S.busy) return
    // контакт с телом
    const cxn = (S.x - b.cx) / 52
    const cyn = (S.y - (b.baseY - 50)) / 34
    if (cxn * cxn + cyn * cyn < 1) hurtPlayer(1, b.cx, b.baseY - 40)
    // сгустки глитча
    b.atkT -= dt
    if (b.atkT <= 0) {
      const interval = b.phase === 1 ? 1.45 : b.phase === 2 ? 1.05 : 0.82
      b.atkT = interval
      const n = b.phase === 1 ? 1 : b.phase === 2 ? 2 : 3
      const oy = b.baseY - 48
      const baseA = Math.atan2((S.y - 8) - oy, S.x - b.cx)
      const sp = b.phase === 1 ? 58 : b.phase === 2 ? 70 : 84
      for (let i = 0; i < n; i++) {
        const a = baseA + (i - (n - 1) / 2) * 0.24 + (Math.random() - 0.5) * 0.08
        S.shots.push({ x: b.cx + Math.cos(a) * 24, y: oy + Math.sin(a) * 12, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 5, r: 5 })
      }
      sfx('dodge')
    }
    // зоны перегрузки
    if (b.phase >= 2) {
      b.zoneT -= dt
      if (b.zoneT <= 0) {
        b.zoneT = b.phase === 2 ? 2.7 : 2.1
        const count = b.phase === 2 ? 3 : 4
        for (let i = 0; i < count; i++) {
          let zx, zy
          if (i === 0) { zx = S.x + (Math.random() - 0.5) * 28; zy = S.y + (Math.random() - 0.5) * 22 }
          else { zx = (2 + Math.random() * 20) * TILE; zy = (3 + Math.random() * 10.5) * TILE }
          zx = clamp(zx, 34, areaW() - 34); zy = clamp(zy, 52, areaH() - 34)
          S.zones.push({ x: zx, y: zy, r: b.phase === 2 ? 24 : 27, t: 0, tele: 0.95 })
        }
      }
    }
    // сгустки
    for (let i = S.shots.length - 1; i >= 0; i--) {
      const s = S.shots[i]
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt
      let kill = s.life <= 0
      if (!kill) {
        const tx = Math.floor(s.x / TILE), ty = Math.floor(s.y / TILE)
        if (isTileSolid(tx, ty)) kill = true
      }
      if (!kill && dist(s.x, s.y, S.x, S.y - 8) < 10) {
        hurtPlayer(1, s.x, s.y)
        kill = true
      }
      if (kill) {
        spawnParticles(s.x, s.y, '#9b7bff', 6, { speed: 34, life: 0.35, gravity: 0 })
        S.shots.splice(i, 1)
      }
    }
    // зоны
    for (let i = S.zones.length - 1; i >= 0; i--) {
      const z = S.zones[i]
      z.t += dt
      if (z.t >= z.tele) {
        sfx('hit'); shake(4, 0.18)
        spawnParticles(z.x, z.y, '#ff6bcb', 16, { speed: 66, life: 0.45, gravity: 0 })
        if (dist(S.x, S.y - 4, z.x, z.y) < z.r + 2) hurtPlayer(1, z.x, z.y)
        S.zones.splice(i, 1)
      }
    }
  }
  function defeatBoss() {
    const b = S.boss
    if (!b || b.dead) return
    b.dead = true; b.hp = 0
    S.shots = []; S.zones = []
    S.flags.bossDefeated = true
    S.bossActive = false
    S.suppressSave = true
    S.busy = true
    sfx('explosion'); sfx('phase'); sfx('bosshit'); shake(12, 0.7)
    spawnParticles(b.cx, b.baseY - 50, '#ff8fe0', 42, { speed: 95, life: 0.9 })
    spawnParticles(b.cx, b.baseY - 50, '#6ee7ff', 26, { speed: 70, life: 1.0 })
    updateBossHud(); updateQuest()
    const id = S.opId
    window.setTimeout(() => {
      if (id !== S.opId) return
      ui.bossbar.hidden = true
      app.classList.remove('is-boss')
      S.boss = null
      S.overlay = null; modalClass()
      showTerminal(STORY.bossDefeatTerminal, 'MEMORY FRAGMENT 01', () => {
        if (id !== S.opId) return
        openDialogue(STORY.bossAfter, { onDone: () => { if (id === S.opId) startEpilogue() } })
      })
    }, 1150)
  }
  function startEpilogue() {
    const id = S.opId
    S.busy = true; S.suppressSave = true
    fade(true)
    window.setTimeout(() => {
      if (id !== S.opId) return
      S.flags.portalOpen = false
      enterArea('office', 'default', { pos: [13, 11], keepDir: false, noSave: true })
      S.dir = 'up'
      scene('ending')
      window.setTimeout(() => {
        if (id !== S.opId) return
        fade(false)
        window.setTimeout(() => {
          if (id !== S.opId) return
          openDialogue(STORY.epilogue, {
            onDone: () => {
              if (id !== S.opId) return
              showTerminal(STORY.finaleTerminal, 'ТЕРМИНАЛ · ОФИС «ВЕКТОР»', () => {
                if (id !== S.opId) return
                openDialogue(STORY.finaleLines, { onDone: () => { if (id === S.opId) finishChapter() } })
              })
            },
          })
        }, 220)
      }, 200)
    }, 260)
  }

  // ── Взаимодействие: поиск цели ──────────────────────────────────────────
  function findInteractable() {
    if (!S.map || S.screen !== 'play' || S.overlay || S.busy || S.bossActive) return null
    let best = null
    const consider = (type, ref, bx, by, radius, text, priority) => {
      if (!text) return
      const d = dist(S.x, S.y, bx, by)
      if (d > radius) return
      const score = d - (priority || 0)
      if (!best || score < best.score) best = { type, ref, text, score }
    }
    for (const o of S.map.objects) {
      if (!objVisible(o) || !o.id) continue
      const txt = o.prompt || (/Rift/i.test(o.id) ? 'Осмотреть разлом' : '')
      if (!txt) continue
      const p = objBase(o)
      consider('obj', o, p.x, p.y, 34, txt, 5)
    }
    for (const n of S.map.npcs) {
      if (!npcVisible(n)) continue
      const p = npcPos(n)
      consider('npc', n, p.x, p.y, 34, 'Поговорить: ' + (n.name || ''), 0)
    }
    if (!best && S.flags.metBit && S.follower.init && (S.idleT || 0) > 0.45) {
      const p = { x: S.follower.x, y: S.follower.y }
      if (dist(S.x, S.y, p.x, p.y) <= 26) best = { type: 'bit', ref: null, text: 'Поговорить: Бит', score: 0 }
    }
    return best
  }
  function doInteract() {
    if (S.overlay || S.screen !== 'play' || S.busy) return
    const it = promptTarget || findInteractable()
    if (!it) return
    hidePrompt()
    if (it.type === 'obj') handleObject(it.ref)
    else if (it.type === 'npc') handleNpc(it.ref)
    else if (it.type === 'bit') bitTalk()
  }

  // ── Триггеры карты ──────────────────────────────────────────────────────
  function inRect(x, y, r) { return x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3] }
  function checkTriggers() {
    if (S.busy || S.overlay || S.screen !== 'play') return
    const tx = tileX(), ty = tileY()
    for (const t of S.map.triggers || []) {
      if (!inRect(tx, ty, t.rect)) continue
      if (t.exit) {
        if (t.require && !S.flags[t.require]) { toastOnce('trig:' + t.id, t.blockText || 'Путь закрыт.', 2000); continue }
        travelExit(t.exit)
        return
      }
      if (t.event === 'wake') {
        if (!S.flags.wakeSeen) {
          S.flags.wakeSeen = true
          const id = S.opId
          openDialogue(STORY.forestWake, { onDone: () => { if (id === S.opId) { updateQuest(); saveGame() } } })
        }
        return
      }
      if (t.event === 'meetBit') {
        if (!S.flags.metBit) {
          S.flags.metBit = true
          sfx('debug')
          const id = S.opId
          openDialogue(STORY.meetBit, {
            onDone: () => {
              if (id !== S.opId) return
              updateQuest(); updateVisionHud(); saveGame()
              showToast('Зрение отладки доступно — нажми Q', 2400)
            },
          })
        }
        return
      }
    }
  }

  // ── Игрок ───────────────────────────────────────────────────────────────
  const keys = new Set()
  const touchVec = { active: false, x: 0, y: 0 }

  function updateFollower(dt) {
    const f = S.follower
    if (!S.flags.metBit) return
    if (!f.init) { f.x = S.x - 12; f.y = S.y - 14; f.init = true }
    const side = S.dir === 'left' ? 14 : S.dir === 'right' ? -14 : (S.dir === 'up' ? -14 : 14)
    const tx = S.x + side
    const ty = S.y - 18 - Math.sin(S.time * 3) * 3
    const k = Math.min(1, dt * 4.5)
    f.x += (tx - f.x) * k
    f.y += (ty - f.y) * k
  }

  function updatePlayer(dt) {
    if (S.attackCd > 0) S.attackCd -= dt
    if (S.iframes > 0) S.iframes -= dt
    if (S.gateCd > 0) S.gateCd -= dt
    if (S.attackFlavorCd > 0) S.attackFlavorCd -= dt
    updateVision(dt)
    let ix = 0, iy = 0
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1
    if (touchVec.active) { ix += touchVec.x; iy += touchVec.y }
    const mag = Math.hypot(ix, iy)
    if (mag > 1) { ix /= mag; iy /= mag }
    S.moving = false
    if (mag > 0.18) {
      S.idleT = 0
      if (Math.abs(ix) > Math.abs(iy) * 1.15) S.dir = ix > 0 ? 'right' : 'left'
      else if (Math.abs(iy) > Math.abs(ix) * 1.15) S.dir = iy > 0 ? 'down' : 'up'
      const SPD = S.attackT > 0 ? 56 : 84
      const mx = moveWithCollisions(S, ix * SPD * dt, 0, 5.5, 5, 4)
      const my = moveWithCollisions(S, 0, iy * SPD * dt, 5.5, 5, 4)
      S.moving = mx || my
    } else {
      S.idleT = (S.idleT || 0) + dt
    }
    if (Math.abs(S.knockX || 0) > 1 || Math.abs(S.knockY || 0) > 1) {
      moveWithCollisions(S, S.knockX * dt, 0, 5.5, 5, 4)
      moveWithCollisions(S, 0, S.knockY * dt, 5.5, 5, 4)
      S.knockX *= 0.82; S.knockY *= 0.82
    } else { S.knockX = 0; S.knockY = 0 }
    S.x = clamp(S.x, 6, areaW() - 6)
    S.y = clamp(S.y, 8, areaH() - 4)
    if (S.moving) {
      S.walkT += dt
      S.stepT -= dt
      if (S.stepT <= 0) {
        S.stepT = 0.3; sfx('step')
        const dc = S.area === 'office' ? '#d8e2f4' : S.area === 'mine' ? '#cbb8d4' : S.area === 'corrupted' ? '#c59cff' : '#f4e6c2'
        spawnParticles(S.x + (Math.random() - 0.5) * 6, S.y + 1, dc, 2, { up: 5, speed: 12, life: 0.32, gravity: 8 })
      }
    } else { S.walkT = 0; S.stepT = 0 }
    updateFollower(dt)
    if (S.attackT > 0) {
      S.attackT -= dt
      if (S.attackT > 0.06) resolveAttack()
      if (S.attackT < 0) S.attackT = 0
    }
    const it = findInteractable()
    promptTarget = it
    if (it) showPrompt(it.text)
    else ui.prompt.hidden = true
  }

  function updatePlay(dt) {
    S.activeT = (S.activeT || 0) + dt
    updatePlayer(dt)
    if (S.busy) return
    updateNpcs(dt)
    updateEnemies(dt)
    if (S.bossActive) updateBoss(dt)
    checkTriggers()
    if (S.activeT - (S.lastAutoSave || 0) > 6) { S.lastAutoSave = S.activeT; saveGame() }
  }

  // ── Главный цикл обновления ─────────────────────────────────────────────
  function update(dt) {
    if (S.shakeT > 0) { S.shakeT -= dt; if (S.shakeT <= 0) { S.shakeT = 0; S.shakeMag = 0 } }
    if (S.screen === 'title' || S.screen === 'boot') return
    S.time += dt
    if (S.overlay === 'dialogue') { updateDialogue(dt); updateParticles(dt); return }
    if (S.overlay === 'terminal') { updateTerminal(dt); updateParticles(dt); return }
    updateParticles(dt)
    if (S.screen === 'play' && !S.overlay && !S.busy) updatePlay(dt)
  }
  let lastTs = 0
  function frame(ts) {
    window.requestAnimationFrame(frame)
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016
    lastTs = ts
    update(dt)
    render()
  }

  // ── Ввод ────────────────────────────────────────────────────────────────
  const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
  const PREVENT_CODES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'])

  function onKeyDown(e) {
    const code = e.code
    if (PREVENT_CODES.has(code) || code === 'Enter' || code === 'NumpadEnter') e.preventDefault()
    unlockAudio()
    if (MOVE_CODES.has(code)) keys.add(code)
    if (e.repeat) return
    const ov = S.overlay
    if (S.screen === 'title' || S.screen === 'boot') {
      if (ov === 'settings') { if (code === 'Escape' || code === 'Enter') closeSettings(); return }
      if (ov === 'help') { if (code === 'Escape' || code === 'Enter' || code === 'Space') closeHelp(); return }
      if (code === 'Enter' || code === 'NumpadEnter') {
        if (S.busy) return
        if (hasSave()) continueGame(); else startNewGame()
      }
      return
    }
    if (S.screen === 'intro') {
      if (code === 'Enter' || code === 'Space' || code === 'KeyE' || code === 'NumpadEnter') finishIntro()
      return
    }
    if (S.screen === 'complete') return
    if (ov === 'dialogue') {
      if (code === 'KeyE' || code === 'Enter' || code === 'Space' || code === 'NumpadEnter') { advanceDialogue(); return }
      if (/^Digit[1-9]$/.test(code) && S.dlg && S.dlg.choices && !S.dlg.typing) { pickChoice(parseInt(code.slice(5), 10) - 1); return }
      if (code === 'KeyQ' && S.dlg && S.dlg.typing) { /* none */ }
      return
    }
    if (ov === 'terminal') {
      if (code === 'KeyE' || code === 'Enter' || code === 'Space' || code === 'NumpadEnter') { advanceTerminal(); return }
      if (code === 'Escape') closeTerminal()
      return
    }
    if (ov === 'journal') { if (code === 'Escape' || code === 'KeyJ' || code === 'Enter' || code === 'Space') closeJournal(); return }
    if (ov === 'pause') { if (code === 'Escape' || code === 'KeyP' || code === 'Enter') resumeGame(); return }
    if (ov === 'map') { if (code === 'Escape' || code === 'KeyM' || code === 'Enter' || code === 'Space') closeMap(); return }
    if (ov === 'settings') { if (code === 'Escape' || code === 'Enter') closeSettings(); return }
    if (ov === 'help') { if (code === 'Escape' || code === 'Enter' || code === 'Space') closeHelp(); return }
    if (ov === 'gameover') { if (code === 'Enter') retryGame(); else if (code === 'Escape') showTitle(); return }
    if (S.screen === 'play') {
      if (S.busy) return
      if (code === 'Escape' || code === 'KeyP') { openPause(); return }
      if (code === 'KeyE' || code === 'KeyF') { doInteract(); return }
      if (code === 'Space') { tryAttack(); return }
      if (code === 'KeyQ') { toggleVision(); return }
      if (code === 'KeyH') { usePotion(); return }
      if (code === 'KeyJ') { openJournal(); return }
      if (code === 'KeyM') { openMap('play'); return }
      if (code === 'Enter' || code === 'NumpadEnter') { doInteract(); return }
    }
  }
  function onKeyUp(e) { keys.delete(e.code) }

  function bindTap(el, fn) {
    if (!el) return
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); unlockAudio(); fn(e) })
  }

  function setupTouch() {
    const stick = ui.stick
    let pid = null
    const setFromEvent = (e) => {
      const r = stick.getBoundingClientRect()
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2
      let dx = e.clientX - cx, dy = e.clientY - cy
      const max = r.width * 0.34
      const len = Math.hypot(dx, dy)
      if (len > max) { dx = dx / len * max; dy = dy / len * max }
      touchVec.active = true
      touchVec.x = dx / max
      touchVec.y = dy / max
      if (Math.hypot(touchVec.x, touchVec.y) < 0.15) { touchVec.x = 0; touchVec.y = 0 }
      ui.knob.style.transform = `translate(${dx}px, ${dy}px)`
    }
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault(); unlockAudio()
      pid = e.pointerId
      try { stick.setPointerCapture(pid) } catch (err) { /* ignore */ }
      setFromEvent(e)
    })
    stick.addEventListener('pointermove', (e) => { if (pid === e.pointerId) setFromEvent(e) })
    const endStick = (e) => {
      if (pid !== e.pointerId) return
      pid = null
      touchVec.active = false; touchVec.x = 0; touchVec.y = 0
      ui.knob.style.transform = ''
    }
    stick.addEventListener('pointerup', endStick)
    stick.addEventListener('pointercancel', endStick)
    bindTap($('tA'), () => doInteract())
    bindTap($('tB'), () => tryAttack())
    bindTap($('tVision'), () => toggleVision())
    bindTap($('tPotion'), () => usePotion())
  }

  function setupUI() {
    // титул
    ui.btnContinue.addEventListener('click', () => { unlockAudio(); continueGame() })
    ui.btnNew.addEventListener('click', () => { unlockAudio(); startNewGame() })
    ui.btnSettings.addEventListener('click', () => { unlockAudio(); openSettings('title') })
    ui.btnControls.addEventListener('click', () => { unlockAudio(); openHelp() })
    ui.btnTitleBack.addEventListener('click', () => { closeToPhone() })
    ui.introSkip.addEventListener('click', () => { unlockAudio(); finishIntro() })
    ui.ccExplore.addEventListener('click', () => { unlockAudio(); exploreAfterChapter() })
    ui.ccMenu.addEventListener('click', () => { unlockAudio(); showTitle() })
    // HUD
    ui.backBtn.addEventListener('click', () => {
      unlockAudio(); sfx('ui')
      if (EMBED) closeToPhone()
      else if (S.screen === 'play' && !S.overlay) openPause()
      else showTitle()
    })
    ui.btnSound.addEventListener('click', () => { unlockAudio(); toggleSound() })
    ui.btnJournal.addEventListener('click', () => { unlockAudio(); openJournal() })
    ui.jmClose.addEventListener('click', () => { sfx('ui'); closeJournal() })
    ui.jmOk.addEventListener('click', () => { sfx('confirm'); closeJournal() })
    ui.btnMap.addEventListener('click', () => { unlockAudio(); if (S.screen === 'play' && !S.bossActive) openMap('play') })
    ui.btnPause.addEventListener('click', () => { unlockAudio(); sfx('ui'); if (S.screen === 'play') openPause() })
    // пауза
    ui.resumeBtn.addEventListener('click', () => { sfx('ui'); resumeGame() })
    ui.pauseX.addEventListener('click', () => { sfx('ui'); resumeGame() })
    ui.pauseMapBtn.addEventListener('click', () => { if (S.bossActive) { sfx('cancel'); return } openMap('pause') })
    ui.pauseSettingsBtn.addEventListener('click', () => openSettings('pause'))
    ui.toTitleBtn.addEventListener('click', () => { sfx('confirm'); saveGame(); showTitle() })
    ui.pauseExitBtn.addEventListener('click', () => { saveGame(); closeToPhone() })
    // настройки
    ui.settingsClose.addEventListener('click', () => { sfx('ui'); closeSettings() })
    ui.settingsOk.addEventListener('click', () => { sfx('confirm'); closeSettings() })
    ui.setSound.addEventListener('click', () => toggleSound())
    ui.setShake.addEventListener('click', () => toggleShake())
    ui.setSpeed.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => setSpeed(b.dataset.speed)))
    // карта
    ui.wmClose.addEventListener('click', () => { sfx('ui'); closeMap() })
    ui.wmOk.addEventListener('click', () => { sfx('confirm'); closeMap() })
    // памятка
    ui.helpClose.addEventListener('click', () => { sfx('ui'); closeHelp() })
    ui.helpOk.addEventListener('click', () => { sfx('confirm'); closeHelp() })
    // терминал
    ui.terminalClose.addEventListener('click', () => { sfx('ui'); closeTerminal() })
    ui.terminalOk.addEventListener('click', () => { sfx('confirm'); closeTerminal() })
    ui.terminalLines.addEventListener('click', () => { advanceTerminal() })
    // диалог
    ui.dlgBox.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('.choice')) return
      if (S.overlay === 'dialogue') advanceDialogue()
    })
    // game over
    ui.retryBtn.addEventListener('click', () => { unlockAudio(); retryGame() })
    ui.goTitleBtn.addEventListener('click', () => showTitle())
    // встраивание
    if (EMBED) {
      ui.btnTitleBack.hidden = false
      ui.pauseExitBtn.hidden = false
    } else {
      ui.btnTitleBack.hidden = true
      ui.pauseExitBtn.hidden = true
    }
  }

  // ── Отрисовка: камера и тайлы ────────────────────────────────────────────
  const cam = { x: 0, y: 0 }
  const HERO_DW = 32, HERO_DH = 43
  const ENEMY_DW = 38, ENEMY_DH = 33
  const BOSS_DW = 125, BOSS_DH = 110

  function hash2(tx, ty) {
    let h = (tx * 374761393 + ty * 668265263) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return (h ^ (h >>> 16)) >>> 0
  }
  function resolveTile(key, tx, ty) {
    const legend = S.map.legend || {}
    let t = Object.prototype.hasOwnProperty.call(legend, key) ? legend[key] : key
    if (Array.isArray(t)) t = t[hash2(tx, ty) % t.length]
    return t
  }
  function tileNameAt(tx, ty) {
    const map = S.map
    const ch = map.rows[ty][tx]
    let name
    if (ch === 'B') {
      const b = map.barrier
      name = b && S.flags[b.flag] ? resolveTile(b.tile, tx, ty) : 'barrier'
    } else {
      name = resolveTile(ch, tx, ty)
    }
    if (name === 'water0' || name === 'water1') {
      return ((Math.floor(S.time * 2.4) + tx + ty) % 2 === 0) ? 'water0' : 'water1'
    }
    return name
  }
  function updateCamera() {
    const W = view.w, H = view.h
    const mw = areaW(), mh = areaH()
    let cx, cy
    if (mw <= W) cx = (mw - W) / 2
    else cx = clamp(S.x - W / 2, 0, mw - W)
    if (mh <= H) cy = (mh - H) / 2
    else cy = clamp(S.y - 12 - H / 2, 0, mh - H)
    if (cx < 0 && mw > W) cx = 0
    if (cy < 0 && mh > H) cy = 0
    cam.x = cx; cam.y = cy
    return cam
  }
  function drawTiles(g, ox, oy) {
    const W = view.w, H = view.h
    const cols = S.map.rows[0].length, rows = S.map.rows.length
    const tx0 = Math.max(0, Math.floor(ox / TILE))
    const ty0 = Math.max(0, Math.floor(oy / TILE))
    const tx1 = Math.min(cols - 1, Math.floor((ox + W) / TILE))
    const ty1 = Math.min(rows - 1, Math.floor((oy + H) / TILE))
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const name = tileNameAt(tx, ty)
        const im = IMG.tiles[name] || IMG.tiles.floor || IMG.tiles.grass || IMG.tiles.office_floor
        if (!im) continue
        g.drawImage(im, Math.round(tx * TILE - ox), Math.round(ty * TILE - oy), TILE, TILE)
      }
    }
  }

  // ── Отрисовка: помощники ─────────────────────────────────────────────────
  function shadow(g, x, y, rx, ry) {
    g.save()
    g.fillStyle = 'rgba(3, 6, 18, 0.38)'
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill()
    g.restore()
  }
  function glow(g, x, y, r, rgb, alpha) {
    if (r <= 0) return
    g.save()
    g.globalCompositeOperation = 'lighter'
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, `rgba(${rgb},${alpha})`)
    grd.addColorStop(0.55, `rgba(${rgb},${alpha * 0.35})`)
    grd.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = grd
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill()
    g.restore()
  }
  function roundRectPath(g, x, y, w, h, r) {
    g.beginPath()
    g.moveTo(x + r, y)
    g.arcTo(x + w, y, x + w, y + h, r)
    g.arcTo(x + w, y + h, x, y + h, r)
    g.arcTo(x, y + h, x, y, r)
    g.arcTo(x, y, x + w, y, r)
    g.closePath()
  }

  // ── Отрисовка: объекты ───────────────────────────────────────────────────
  function drawObjShadow(g, o, art, bx, by, ox, oy) {
    const dim = ART_DIM[art]
    if (!dim) return
    if (dim.h < 18 || /^item_/.test(art) || art === 'portal0' || art === 'crystal_glow' || art === 'memory_rift') return
    const rx = Math.min(16, dim.w * 0.32), ry = clamp(dim.w * 0.1, 3, 6)
    shadow(g, bx - ox, by - 2 - oy, rx, ry)
  }

  function drawCorruptGate(g, o, ox, oy) {
    if (S.flags.corruptGateOpen) return
    const t = S.time
    const gx = 32 * TILE - ox, gy = 3 * TILE - oy
    const gw = TILE, gh = 3 * TILE
    g.save()
    const strong = S.visionOn ? 1 : 0.72
    // пульсирующая аура
    glow(g, gx + gw / 2, gy + gh / 2, 46, '255,84,160', 0.22 * strong)
    // глитч-полосы поверх стены
    for (let i = 0; i < 14; i++) {
      const seed = hash2(i, 7 + Math.floor(t * (S.visionOn ? 9 : 5)))
      const yy = gy + (seed % gh)
      const ww = 5 + ((seed >>> 8) % (gw - 4))
      const xx = gx + ((seed >>> 5) % (gw - ww + 1)) + ((i % 2) ? 1 : -1) * Math.sin(t * 20 + i) * 1.2
      const pal = ['#ff6bcb', '#9b7bff', '#6ee7ff', '#ff5470']
      g.globalAlpha = strong * (0.35 + ((seed >>> 12) % 50) / 100)
      g.fillStyle = pal[seed % pal.length]
      g.fillRect(Math.round(xx), Math.round(yy), ww, 1 + (seed % 2))
    }
    g.globalAlpha = 1
    // прожилки
    g.strokeStyle = S.visionOn ? 'rgba(110,231,255,0.85)' : 'rgba(255,107,203,0.5)'
    g.lineWidth = 1
    for (let k = 0; k < 3; k++) {
      const yy = gy + 8 + k * 15
      g.beginPath()
      g.moveTo(gx, yy)
      g.lineTo(gx + 5, yy + 3); g.lineTo(gx + 9, yy - 2); g.lineTo(gx + 16, yy + 2)
      g.stroke()
    }
    // индикатор прочности (3 сегмента)
    const remain = Math.max(0, 3 - (S.gateHits || 0))
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i < remain ? '#ff6bcb' : 'rgba(60,70,120,0.8)'
      const dx = gx + 2 + i * 5
      g.fillRect(dx, gy - 7, 4, 3)
    }
    g.restore()
  }

  const SMOKE_ARTS = new Set(['house_elder', 'shop_boris', 'workshop_gregor', 'tavern', 'house_small0', 'house_small1'])
  const snapPx = (v) => Math.round(v * ZOOM) / ZOOM

  function objMarker(o) {
    const F = S.flags
    if (F.chapterDone || S.bossActive) return null
    if (o.id === 'coffeeMachine' && F.coffeeAsked && !F.coffeeMade && !F.coffeeDone) return '#8dffb0'
    if (o.id === 'printer' && !F.printerFixed) return '#ffd43b'
    if (o.id === 'coffeeMachine' && F.coffeeMade && !F.coffeeDone) return '#ffd43b'
    return null
  }

  function drawHouseSmoke(g, x, y, seed) {
    g.save()
    for (let i = 0; i < 4; i++) {
      const k = ((S.time * 0.22 + i * 0.25 + (seed % 7) * 0.13) % 1)
      g.globalAlpha = (1 - k) * 0.32
      g.fillStyle = '#f2f4ff'
      const px = x + Math.sin(k * 6 + seed) * 3 + k * 7
      const py = y - k * 24
      g.beginPath(); g.arc(px, py, 1.8 + k * 3.4, 0, TAU); g.fill()
    }
    g.restore()
  }

  function drawObj(g, o, ox, oy) {
    if (o.id === 'corruptGate') { drawCorruptGate(g, o, ox, oy); return }
    const art = objCurrentArt(o)
    if (!art) return
    const im = IMG.objs[art]
    if (!im) return
    const dw = im.width / 2, dh = im.height / 2
    const bx = (o.tx + 0.5) * TILE, by = (o.ty + 0.5) * TILE
    let bob = 0
    const t = S.time
    if (o.art === 'memory_rift') bob = Math.sin(t * 3 + o.tx) * 1.4
    else if (o.art === 'crystal_glow' || o.art === 'item_herb') bob = Math.sin(t * 2.6 + o.tx * 1.3) * 1
    else if (o.art === 'item_mug' || o.art === 'item_dino' || o.art === 'item_file') bob = Math.sin(t * 2.2 + o.tx) * 0.7
    else if (o.art === 'item_shard') bob = Math.sin(t * 3 + o.tx * 1.4) * 2.2
    else if (o.art === 'portal') bob = Math.sin(t * 2.2) * 1
    else if (o.art === 'cat') bob = Math.sin(t * 2.4 + 1) * 0.5
    const cx = bx - ox, cy = by - oy
    // свечения
    if (o.art === 'portal') glow(g, cx, cy - 28 + bob, 46, '110,231,255', 0.32 + Math.sin(t * 5) * 0.06)
    else if (o.art === 'memory_rift') glow(g, cx, cy - 18 + bob, 30, '155,123,255', S.visionOn ? 0.55 : 0.36)
    else if (o.art === 'crystal_glow' || o.art === 'item_herb') glow(g, cx, cy - 14 + bob, 22, '141,255,176', S.visionOn ? 0.5 : 0.32)
    else if (o.art === 'crystal_corrupt' && o.id === 'corruptCrystal') glow(g, cx, cy - 16, 24, '255,107,203', 0.28)
    else if (art === 'lab_pod_glow' || art === 'lab_tank') glow(g, cx, cy - dh * 0.55, 28, '110,231,255', 0.34)
    else if (o.art === 'item_shard') glow(g, cx, cy - 12 + bob, 18, '140,235,255', 0.42 + Math.sin(t * 5 + o.tx) * 0.08)
    else if (o.art === 'street_lamp' || o.art === 'floor_lamp') glow(g, cx, cy - dh + 14, 34, '255,214,120', 0.28 + Math.sin(t * 3 + o.tx) * 0.04)
    else if (o.art === 'lantern_mine') glow(g, cx, cy - dh + 16, 30, '255,200,110', 0.30 + Math.sin(t * 4 + o.tx) * 0.05)
    else if (o.art === 'mushrooms') glow(g, cx, cy - 8, 20, '120,255,170', 0.18 + Math.sin(t * 2.4 + o.tx) * 0.05)
    else if (o.art === 'water_cooler') glow(g, cx, cy - dh + 14, 16, '110,220,255', 0.16)
    else if (o.art === 'office_window') glow(g, cx, cy - dh * 0.5, 44, '255,210,140', 0.12)
    else if (o.id === 'coffeeMachine') glow(g, cx, cy - dh * 0.7, 12, '255,170,90', 0.14)
    drawObjShadow(g, o, art, bx, by, ox, oy)
    const dx = Math.round(cx - dw / 2), dy = Math.round(cy - dh + bob)
    if (o.flip) {
      g.save(); g.translate(dx + dw, dy); g.scale(-1, 1); g.drawImage(im, 0, 0, dw, dh); g.restore()
    } else {
      g.drawImage(im, dx, dy, dw, dh)
    }
    // дым из труб и жизнь деревни
    if (SMOKE_ARTS.has(o.art)) drawHouseSmoke(g, cx + dw * 0.26, cy - dh + 5, o.tx)
    if (o.id === 'villageWell') {
      g.save()
      g.strokeStyle = 'rgba(200,244,255,0.55)'
      for (let i = 0; i < 2; i++) {
        const k = (t * 0.55 + i * 0.5) % 1
        g.globalAlpha = (1 - k) * 0.55
        g.lineWidth = 1
        g.beginPath(); g.ellipse(cx, cy - dh * 0.52, 5 + k * 12, 2 + k * 4.4, 0, 0, TAU); g.stroke()
      }
      g.restore()
    }
    if (o.id === 'catKuzia') {
      // сердечко после того, как кота погладили
      if (S.flags.catPetted) {
        g.save(); g.globalAlpha = 0.7 + Math.sin(t * 3) * 0.2
        g.fillStyle = '#ff8fb8'
        const hy = cy - dh - 6 + Math.sin(t * 2.4 + o.tx) * 1.5
        g.beginPath(); g.arc(cx - 2.5, hy, 2.2, 0, TAU); g.arc(cx + 2.5, hy, 2.2, 0, TAU); g.fill()
        g.beginPath(); g.moveTo(cx - 4.8, hy + 1.2); g.lineTo(cx, hy + 7); g.lineTo(cx + 4.8, hy + 1.2); g.fill()
        g.restore()
      }
    }
    const mk = objMarker(o)
    if (mk) drawMarker(g, cx, cy - dh - 10, mk)
    // Столбы: цветные метки законов в режиме отладки
    if (o.pillar !== undefined && S.visionOn) {
      const law = LAW[o.pillar]
      const active = S.pillarSeq.includes(o.pillar)
      const px = Math.round(cx), py = Math.round(cy - dh - 9 + Math.sin(t * 4 + o.pillar) * 1.5)
      glow(g, px, py, 16, o.pillar === 0 ? '255,107,203' : o.pillar === 1 ? '255,212,59' : '110,231,255', active ? 0.75 : 0.5)
      g.save()
      g.translate(px, py); g.rotate(Math.PI / 4)
      g.fillStyle = law.color
      g.fillRect(-3.5, -3.5, 7, 7)
      g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1
      g.strokeRect(-3.5, -3.5, 7, 7)
      g.restore()
      if (active) {
        g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.5
        g.beginPath(); g.arc(cx, cy - 4, 14, 0, TAU); g.stroke()
      }
    }
  }

  // ── Отрисовка: персонажи ─────────────────────────────────────────────────
  function drawBit(g, ox, oy) {
    if (!S.flags.metBit || !S.follower.init) return
    const im = IMG.npcs.npc_bit
    if (!im) return
    const f = S.follower
    const cx = f.x - ox, cy = f.y - oy
    const bob = Math.sin(S.time * 4) * 1.5
    glow(g, cx, cy - 18 + bob, 22, '110,231,255', 0.3)
    shadow(g, cx, cy - 1, 9, 3)
    g.drawImage(im, Math.round(cx - 16), Math.round(cy - 41.5 + bob), HERO_DW, HERO_DH)
  }

  function npcMarker(n) {
    const F = S.flags
    if (F.chapterDone || S.bossActive) return null
    if (n.id === 'igor' && S.area === 'office' && !F.portalOpen && F.coffeeAsked && !F.coffeeDone && (F.coffeeMade ? (S.inventory.coffee || 0) > 0 : true)) return F.coffeeMade ? '#ffd43b' : '#8dffb0'
    if (n.id === 'sonya' && S.area === 'office' && !F.glitch && !F.talkSonya) return '#6ee7ff'
    if (n.id === 'edward') {
      if (!F.questSignal) return '#ffd43b'
      if (F.miraRescued && !F.gregorDone && !F.edwardToldRescue) return '#ffd43b'
    }
    if (n.id === 'boris' && !F.borisDone && (S.inventory.herb || 0) >= 2) return '#8dffb0'
    if (n.id === 'gregor' && !F.gregorDone && (S.inventory.gear || 0) >= 1) return '#ffd43b'
    if (n.id === 'mira' && S.area === 'corrupted' && !F.miraRescued) return '#ff8fe0'
    return null
  }
  function drawMarker(g, cx, topY, color) {
    const y = Math.round(topY + Math.sin(S.time * 4.5) * 2)
    g.save()
    glow(g, cx, y + 3, 14, '255,212,59', 0.25)
    g.fillStyle = 'rgba(8,12,34,0.9)'
    roundRectPath(g, Math.round(cx - 6), y - 9, 12, 15, 3); g.fill()
    g.strokeStyle = color; g.lineWidth = 1.2; g.stroke()
    g.fillStyle = color
    g.fillRect(Math.round(cx - 1), y - 6, 2, 6)
    g.fillRect(Math.round(cx - 1), y + 2, 2, 2)
    g.restore()
  }

  function npcPos(n) {
    const rt = S.npcAnim && S.npcAnim[n.id]
    if (rt) return rt
    return npcBase(n)
  }
  function initNpcAnim() {
    S.npcAnim = {}
    for (const n of S.map.npcs || []) {
      const b = npcBase(n)
      S.npcAnim[n.id] = { x: b.x, y: b.y, hx: b.x, hy: b.y, tx: b.x, ty: b.y, dir: 'down', wait: 0.8 + Math.random() * 2.2, moving: false, wander: n.wander || 0 }
    }
  }
  function updateNpcs(dt) {
    if (!S.map) return
    for (const n of S.map.npcs || []) {
      if (!n.wander || !npcVisible(n)) continue
      const rt = S.npcAnim[n.id]
      if (!rt) continue
      if (rt.moving) {
        const dx = rt.tx - rt.x, dy = rt.ty - rt.y
        const d = Math.hypot(dx, dy)
        const step = 17 * dt
        if (d <= step || d < 0.5) { rt.x = rt.tx; rt.y = rt.ty; rt.moving = false; rt.wait = 1.4 + Math.random() * 2.8 }
        else {
          rt.x += dx / d * step; rt.y += dy / d * step
          rt.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')
        }
      } else {
        rt.wait -= dt
        if (rt.wait <= 0) {
          const a = Math.random() * TAU, r = 7 + Math.random() * (n.wander || 12)
          const nx = rt.hx + Math.cos(a) * r, ny = rt.hy + Math.sin(a) * r * 0.7
          if (!rectHitsSolid(nx - 5, ny - 4, nx + 5, ny + 3)) { rt.tx = nx; rt.ty = ny; rt.moving = true }
          else rt.wait = 0.5
        }
      }
    }
  }

  function drawNpc(g, n, ox, oy) {
    const art = npcArt(n)
    const im = IMG.npcs[art]
    if (!im) return
    const p = npcPos(n)
    const rt = S.npcAnim && S.npcAnim[n.id]
    const cx = p.x - ox, cy = p.y - oy
    const bob = rt && rt.moving ? Math.abs(Math.sin(S.time * 9 + n.tx)) * 1.8 : Math.sin(S.time * 2.2 + n.tx * 1.7) * 0.6
    shadow(g, cx, cy - 2, 12, 4.4)
    const flip = rt && rt.dir === 'left'
    const dx = snapPx(cx - 16), dy = snapPx(cy - 41.5 + bob)
    if (flip) {
      g.save(); g.translate(snapPx(cx + 16), 0); g.scale(-1, 1); g.drawImage(im, 0, dy, HERO_DW, HERO_DH); g.restore()
    } else {
      g.drawImage(im, dx, dy, HERO_DW, HERO_DH)
    }
    const mark = npcMarker(n)
    if (mark) drawMarker(g, cx, cy - 52, mark)
  }

  function heroSet() { return S.area === 'office' ? IMG.heroOffice : IMG.heroCoderia }

  function drawHero(g, ox, oy) {
    const set = heroSet()
    const frame = S.moving ? (Math.floor(S.walkT * 8) % 2) : 0
    const key = `${S.dir}_${frame}`
    const im = set[key] || set[`${S.dir}_0`] || IMG.hero[key] || IMG.hero[`${S.dir}_0`]
    const cx = S.x - ox, cy = S.y - oy
    const ringPal = S.area === 'office' ? '255,214,110' : '110,232,255'
    // мягкий свет и заметное кольцо под ногами — героя всегда видно
    glow(g, cx, cy - 22, 28, S.area === 'office' ? '255,236,180' : '150,240,255', 0.16)
    g.save()
    const pulse = 0.5 + Math.sin(S.time * 4) * 0.1
    g.fillStyle = `rgba(${ringPal},0.10)`
    g.beginPath(); g.ellipse(cx, cy - 1, 13, 4.8, 0, 0, TAU); g.fill()
    g.strokeStyle = `rgba(${ringPal},${0.42 + 0.24 * pulse})`
    g.lineWidth = 1.4
    g.beginPath(); g.ellipse(cx, cy - 1, 14.5, 5.4, 0, 0, TAU); g.stroke()
    g.restore()
    if (S.visionOn) glow(g, cx, cy - 18, 34, '110,231,255', 0.24)
    shadow(g, cx, cy - 1, 12, 4.4)
    if (!im) return
    const lunge = S.attackT > 0 ? Math.sin((1 - clamp(S.attackT / 0.2, 0, 1)) * Math.PI) * 4 : 0
    const v = DIR_VEC[S.dir]
    const bob = S.moving ? 0 : Math.sin(S.time * 2.6) * 0.6
    const dx = snapPx(cx - 16 + v[0] * lunge)
    const dy = snapPx(cy - 41.5 + v[1] * lunge * 0.6 + bob)
    let alpha = 1
    if (S.iframes > 0 && S.overlay !== 'dialogue' && Math.floor(S.iframes * 18) % 2 === 0) alpha = 0.45
    g.save(); g.globalAlpha = alpha
    g.drawImage(im, dx, dy, HERO_DW, HERO_DH)
    g.restore()
    if (S.attackT > 0) drawPulse(g, ox, oy)
  }

  function drawPulse(g, ox, oy) {
    const k = clamp(S.attackT / 0.2, 0, 1)
    const p = 1 - k
    const v = DIR_VEC[S.dir]
    const cx = S.x + v[0] * 13 - ox
    const cy = S.y - 12 + v[1] * 11 - oy
    const r = 7 + p * 11
    g.save()
    g.globalCompositeOperation = 'lighter'
    glow(g, cx, cy, r + 10, '110,231,255', 0.32 * k)
    g.globalAlpha = 0.9 * k
    g.strokeStyle = '#c8f8ff'; g.lineWidth = 2.2
    g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke()
    g.globalAlpha = 0.55 * k
    g.strokeStyle = '#6ee7ff'; g.lineWidth = 1.4
    g.setLineDash([4, 4])
    g.beginPath(); g.arc(cx, cy, Math.max(2, r - 5), 0, TAU); g.stroke()
    g.setLineDash([])
    g.globalAlpha = 0.85 * k
    g.fillStyle = '#fff6c8'
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + p * 2.2 + (S.dir === 'left' || S.dir === 'up' ? Math.PI : 0)
      const rr = r + 2
      g.fillRect(Math.round(cx + Math.cos(a) * rr) - 1, Math.round(cy + Math.sin(a) * rr) - 1, 2, 2)
    }
    g.restore()
  }

  function drawShardsIndicator(g, ox, oy) {
    // тонкие лучики у ещё не собранных осколков, чтобы их было интересно искать
    for (const o of S.map.objects) {
      if (!/^shard/.test(o.id || '') || S.flags[o.id]) continue
      const bx = (o.tx + 0.5) * TILE - ox, by = (o.ty + 0.5) * TILE - oy
      g.save()
      g.globalCompositeOperation = 'lighter'
      glow(g, bx, by - 10, 14, '140,235,255', 0.16 + Math.sin(S.time * 3 + o.tx) * 0.05)
      g.restore()
    }
  }

  // ── Отрисовка: враги, босс, эффекты ──────────────────────────────────────
  function drawEnemy(g, e, ox, oy) {
    const im = IMG.enemies[e.type]
    if (!im) return
    const bob = e.fly ? Math.sin(e.t * 7 + e.phase) * 3 : 0
    const cx = e.x - ox, cy = e.y - oy
    shadow(g, cx, cy - 1, e.fly ? 7 : 11, e.fly ? 2.5 : 4)
    if (e.flash > 0) glow(g, cx, cy - 15 + bob, 22, '255,212,59', 0.35)
    g.save()
    if (e.flash > 0) {
      try { g.filter = 'brightness(2.6) saturate(0.7)' } catch (err) { /* ignore */ }
    }
    g.drawImage(im, Math.round(cx - ENEMY_DW / 2), Math.round(cy - 31.5 + bob), ENEMY_DW, ENEMY_DH)
    g.restore()
    if (e.hp < e.maxHp) {
      const bw = 16
      const bx = Math.round(cx - bw / 2), by = Math.round(cy - 40 + bob)
      g.fillStyle = 'rgba(5,8,24,0.85)'; g.fillRect(bx, by, bw, 3)
      g.fillStyle = '#ff5470'; g.fillRect(bx + 1, by + 1, Math.round((bw - 2) * clamp(e.hp / e.maxHp, 0, 1)), 1)
    }
  }

  function drawBoss(g, b, ox, oy) {
    const im = IMG.boss['p' + b.phase]
    const cx = b.cx - ox, cy = b.baseY - oy
    const bob = Math.sin(b.t * 2.2) * 3
    const rgb = b.phase === 1 ? '155,123,255' : b.phase === 2 ? '255,107,203' : '255,84,112'
    glow(g, cx, cy - 54 + bob, 86, rgb, 0.34 + Math.sin(b.t * 4) * 0.07)
    shadow(g, cx, cy - 2, 46, 12)
    if (!im) {
      g.save(); g.fillStyle = '#9b7bff'; g.beginPath(); g.ellipse(cx, cy - 50, 44, 42, 0, 0, TAU); g.fill(); g.restore()
      return
    }
    const jitter = b.phase === 3 ? Math.sin(b.t * 31) * 1.1 : 0
    g.save()
    if (b.flash > 0) {
      g.globalAlpha = 0.82
      try { g.filter = 'brightness(2.4) saturate(0.8)' } catch (err) { /* ignore */ }
    }
    g.drawImage(im, Math.round(cx - BOSS_DW / 2 + jitter), Math.round(cy - 108.5 + bob), BOSS_DW, BOSS_DH)
    g.restore()
  }

  function drawCores(g, b, ox, oy) {
    if (b.phase < 3 || b.dead) return
    g.save()
    for (const c of b.cores) {
      const ready = c.cd <= 0
      const x = c.x - ox, y = c.y - oy + Math.sin(S.time * 3 + c.pulse) * 2
      if (S.visionOn && ready) {
        const r = 5.5 + Math.sin(S.time * 8 + c.pulse) * 1.2
        glow(g, x, y, 24, '110,231,255', 0.65)
        glow(g, x, y, 12, '255,255,255', 0.5)
        g.fillStyle = '#eaffff'
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill()
        g.strokeStyle = '#6ee7ff'; g.lineWidth = 1.8
        g.beginPath(); g.arc(x, y, 9 + Math.sin(S.time * 6 + c.pulse) * 1.5, 0, TAU); g.stroke()
        g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2 + S.time * 1.5
          g.beginPath()
          g.moveTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11)
          g.lineTo(x + Math.cos(a) * 15, y + Math.sin(a) * 15)
          g.stroke()
        }
      } else if (ready) {
        g.fillStyle = 'rgba(255,143,224,0.34)'
        g.beginPath(); g.arc(x, y, 4.5, 0, TAU); g.fill()
      } else {
        g.strokeStyle = 'rgba(150,160,210,0.32)'; g.lineWidth = 1.5
        g.beginPath(); g.arc(x, y, 4, 0, TAU); g.stroke()
      }
    }
    g.restore()
  }

  function drawZones(g, ox, oy) {
    for (const z of S.zones) {
      const k = clamp(z.t / z.tele, 0, 1)
      const x = z.x - ox, y = z.y - oy
      g.save()
      g.fillStyle = `rgba(255,107,203,${0.08 + k * 0.2})`
      g.beginPath(); g.arc(x, y, z.r, 0, TAU); g.fill()
      g.strokeStyle = `rgba(255,84,112,${0.5 + k * 0.45})`
      g.lineWidth = 2
      g.beginPath(); g.arc(x, y, z.r, 0, TAU); g.stroke()
      g.strokeStyle = `rgba(255,143,224,${0.35 + k * 0.4})`
      g.lineWidth = 1.4
      g.setLineDash([4, 4])
      g.beginPath(); g.arc(x, y, z.r * (1.08 - k * 0.14), 0, TAU); g.stroke()
      g.setLineDash([])
      // перекрестие
      g.strokeStyle = `rgba(255,255,255,${0.25 + k * 0.45})`
      g.lineWidth = 1
      g.beginPath()
      g.moveTo(x - 5, y); g.lineTo(x + 5, y)
      g.moveTo(x, y - 5); g.lineTo(x, y + 5)
      g.stroke()
      g.restore()
    }
  }

  function drawShots(g, ox, oy) {
    if (!S.shots.length) return
    g.save()
    for (const s of S.shots) {
      const x = s.x - ox, y = s.y - oy
      glow(g, x, y, 12, '255,107,203', 0.6)
      g.fillStyle = '#ffd0f2'
      g.beginPath(); g.arc(x, y, s.r * 0.62, 0, TAU); g.fill()
      g.strokeStyle = '#ff6bcb'; g.lineWidth = 1.5
      g.beginPath(); g.arc(x, y, s.r, 0, TAU); g.stroke()
    }
    g.restore()
  }

  function drawParticles(g, ox, oy) {
    if (!S.particles.length) return
    g.save()
    for (const p of S.particles) {
      g.globalAlpha = clamp(p.life / p.max, 0, 1)
      g.fillStyle = p.color
      const sz = Math.max(1, p.size)
      g.fillRect(Math.round(p.x - ox - sz / 2), Math.round(p.y - oy), sz, sz)
    }
    g.restore()
  }

  // ── Живой мир: атмосфера и частицы по локациям ───────────────────────────
  function drawAmbient(g, ox, oy) {
    if (!S.map || S.screen === 'title' || S.screen === 'intro' || S.screen === 'boot') return
    const W = view.w, H = view.h, t = S.time, area = S.area
    const rand = (i, seed) => { const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v) }
    g.save()
    drawShardsIndicator(g, ox, oy)
    if (area === 'office') {
      const grd = g.createLinearGradient(0, 0, W * 0.55, H * 0.85)
      grd.addColorStop(0, 'rgba(255,222,156,0.12)'); grd.addColorStop(0.55, 'rgba(255,222,156,0.03)'); grd.addColorStop(1, 'rgba(255,222,156,0)')
      g.fillStyle = grd; g.fillRect(0, 0, W, H)
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 22; i++) {
        const sx = ((rand(i, 1) * W + t * (4 + rand(i, 2) * 6)) % W + W) % W
        const sy = ((rand(i, 3) * H + Math.sin(t * 0.7 + i) * 8 - t * 2) % H + H) % H
        g.globalAlpha = 0.14 + 0.12 * Math.sin(t * 1.3 + i * 2.1)
        g.fillStyle = i % 3 ? '#fff1c8' : '#ffe0a0'
        g.beginPath(); g.arc(sx, sy, 0.7 + rand(i, 4) * 0.8, 0, TAU); g.fill()
      }
    } else if (area === 'forest') {
      const grd = g.createLinearGradient(0, 0, 0, H)
      grd.addColorStop(0, 'rgba(255,246,170,0.09)'); grd.addColorStop(0.5, 'rgba(140,255,190,0.02)'); grd.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = grd; g.fillRect(0, 0, W, H)
      // светлячки
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 16; i++) {
        const sx = ((rand(i, 5) * W + Math.sin(t * 0.35 + i) * 28 + t * 4) % W + W) % W
        const sy = ((rand(i, 6) * H + Math.cos(t * 0.5 + i * 2) * 14) % H + H) % H
        const a = 0.35 + 0.35 * Math.sin(t * 2.2 + i * 1.9)
        glow(g, sx, sy, 8, '255,244,150', Math.max(0, a) * 0.7)
        g.globalAlpha = Math.max(0, a)
        g.fillStyle = '#fff8c8'
        g.beginPath(); g.arc(sx, sy, 1.1, 0, TAU); g.fill()
      }
      // падающие листья
      g.globalCompositeOperation = 'source-over'
      for (let i = 0; i < 9; i++) {
        const sx = ((rand(i, 7) * W + t * (6 + rand(i, 8) * 8)) % W + W) % W
        const sy = ((rand(i, 9) * H + t * (10 + rand(i, 10) * 10)) % H + H) % H
        g.save(); g.translate(sx, sy); g.rotate(t * 1.6 + i)
        g.globalAlpha = 0.6
        g.fillStyle = i % 2 ? '#a8e070' : '#ffd474'
        g.fillRect(-2, -1, 4, 2); g.fillRect(-1, -2, 2, 1)
        g.restore()
      }
    } else if (area === 'village') {
      const grd = g.createLinearGradient(0, 0, 0, H)
      grd.addColorStop(0, 'rgba(255,236,170,0.10)'); grd.addColorStop(0.6, 'rgba(255,236,170,0.01)'); grd.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = grd; g.fillRect(0, 0, W, H)
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 16; i++) {
        const sx = ((rand(i, 11) * W + Math.sin(t * 0.6 + i) * 12 + t * 5) % W + W) % W
        const sy = ((rand(i, 12) * H + Math.cos(t * 0.5 + i * 1.7) * 8) % H + H) % H
        g.globalAlpha = 0.25 + 0.2 * Math.sin(t * 1.8 + i)
        g.fillStyle = i % 2 ? '#fff4c2' : '#ffe08a'
        g.beginPath(); g.arc(sx, sy, 0.9, 0, TAU); g.fill()
      }
      g.globalCompositeOperation = 'source-over'
      // бабочки
      const cols = ['255,150,196', '255,220,110', '140,220,255', '190,150,255']
      for (let i = 0; i < 5; i++) {
        const sx = ((rand(i, 13) * W + Math.sin(t * 0.8 + i * 2) * 34 + t * 11) % W + W) % W
        const sy = ((rand(i, 14) * H * 0.8 + Math.cos(t * 1.1 + i) * 20 + Math.sin(t * 2.3 + i) * 6) % H + H) % H
        const flap = Math.abs(Math.sin(t * 9 + i * 1.4))
        g.save(); g.translate(sx, sy); g.rotate(Math.sin(t * 0.9 + i) * 0.4)
        g.fillStyle = `rgba(${cols[i % 4]},0.85)`
        g.beginPath(); g.ellipse(-3.2 * flap - 1, 0, 3.4 * flap + 1.2, 2.4, 0, 0, TAU); g.fill()
        g.beginPath(); g.ellipse(3.2 * flap + 1, 0, 3.4 * flap + 1.2, 2.4, 0, 0, TAU); g.fill()
        g.fillStyle = 'rgba(60,50,80,0.8)'
        g.fillRect(-0.7, -1.8, 1.4, 3.6)
        g.restore()
      }
    } else if (area === 'corrupted') {
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 16; i++) {
        const seed = Math.floor(t * (3 + i % 4)) + i * 31
        const sx = rand(seed, 21) * W, sy = rand(seed, 22) * H
        const len = 4 + rand(seed, 23) * 18
        g.globalAlpha = 0.18 + 0.28 * rand(seed, 24)
        g.fillStyle = i % 3 === 0 ? '#ff85d4' : i % 3 === 1 ? '#8fe6ff' : '#b89cff'
        if (i % 2) g.fillRect(sx, sy, len, 1.2)
        else g.fillRect(sx, sy, 1.2, len)
      }
    } else if (area === 'mine') {
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 20; i++) {
        const sx = ((rand(i, 31) * W + Math.sin(t * 0.4 + i) * 10 + t * 2) % W + W) % W
        const sy = ((rand(i, 32) * H - t * (2 + rand(i, 33) * 4)) % H + H) % H
        g.globalAlpha = 0.10 + 0.12 * Math.sin(t * 1.2 + i * 1.7)
        g.fillStyle = i % 4 === 0 ? '#ffd090' : '#cfd6f2'
        g.beginPath(); g.arc(sx, sy, 0.9 + rand(i, 34), 0, TAU); g.fill()
      }
    } else if (area === 'lab') {
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 16; i++) {
        const sx = ((rand(i, 41) * W + Math.sin(t * 0.5 + i) * 8) % W + W) % W
        const sy = ((rand(i, 42) * H - t * (7 + rand(i, 43) * 9)) % H + H) % H
        g.globalAlpha = 0.15 + 0.15 * Math.sin(t * 2 + i)
        g.strokeStyle = i % 3 === 0 ? '#c8a8ff' : '#8feaff'
        g.lineWidth = 1
        g.beginPath(); g.arc(sx, sy, 1.2 + rand(i, 44) * 2, 0, TAU); g.stroke()
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 0.05
      g.fillStyle = '#9fe8ff'
      for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 1)
    } else if (area === 'arena') {
      const grd = g.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.62)
      grd.addColorStop(0, 'rgba(255,120,210,0.05)'); grd.addColorStop(1, 'rgba(120,70,255,0.10)')
      g.fillStyle = grd; g.fillRect(0, 0, W, H)
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 22; i++) {
        const sx = ((rand(i, 51) * W + Math.sin(t * 0.7 + i) * 12) % W + W) % W
        const sy = ((rand(i, 52) * H - t * (5 + rand(i, 53) * 8)) % H + H) % H
        const a = 0.20 + 0.25 * Math.sin(t * 2.4 + i * 1.3)
        g.globalAlpha = Math.max(0, a)
        g.fillStyle = i % 2 ? '#ff8fe0' : '#9b7bff'
        g.beginPath(); g.arc(sx, sy, 1 + rand(i, 54) * 1.2, 0, TAU); g.fill()
      }
    }
    g.restore()
  }

  // ── Главный рендер ────────────────────────────────────────────────────────
  function render() {
    const g = ctx
    if (!g) return
    const W = view.w, H = view.h
    g.setTransform(ZOOM, 0, 0, ZOOM, 0, 0)
    g.globalAlpha = 1
    g.imageSmoothingEnabled = false
    g.fillStyle = '#0a1024'
    g.fillRect(0, 0, W, H)
    if (!S.map || !assetsReady) return
    updateCamera()
    let sx = 0, sy = 0
    if (S.shakeT > 0 && settings.shake && !REDUCED) {
      sx = (Math.random() * 2 - 1) * S.shakeMag
      sy = (Math.random() * 2 - 1) * S.shakeMag
    }
    const ox = cam.x + sx, oy = cam.y + sy
    drawTiles(g, ox, oy)
    if (S.screen === 'play') drawZones(g, ox, oy)

    const list = []
    for (const o of S.map.objects) {
      if (!objVisible(o)) continue
      if (o.id === 'corruptGate') { list.push({ y: (o.ty + 0.5) * TILE, fn: () => drawObj(g, o, ox, oy) }); continue }
      if (!objCurrentArt(o)) continue
      list.push({ y: (o.ty + 0.5) * TILE, fn: () => drawObj(g, o, ox, oy) })
    }
    for (const n of S.map.npcs) {
      if (!npcVisible(n)) continue
      list.push({ y: (n.ty + 0.5) * TILE, fn: () => drawNpc(g, n, ox, oy) })
    }
    for (const e of S.enemies) {
      if (e.dead) continue
      list.push({ y: e.y, fn: () => drawEnemy(g, e, ox, oy) })
    }
    if (S.flags.metBit && S.follower.init) list.push({ y: S.follower.y, fn: () => drawBit(g, ox, oy) })
    if (S.screen === 'play' || S.screen === 'complete') {
      list.push({ y: S.y, fn: () => drawHero(g, ox, oy) })
    }
    if (S.boss && S.bossActive) {
      const b = S.boss
      list.push({ y: b.baseY, fn: () => drawBoss(g, b, ox, oy) })
    }
    list.sort((a, b) => a.y - b.y)
    for (const d of list) d.fn()

    if (S.boss && S.bossActive) {
      drawCores(g, S.boss, ox, oy)
      drawShots(g, ox, oy)
    }
    drawParticles(g, ox, oy)
    drawAmbient(g, ox, oy)

    // лёгкая тонировка в режиме отладки
    if (S.visionOn && S.screen === 'play') {
      g.save()
      g.fillStyle = 'rgba(22, 84, 170, 0.10)'
      g.fillRect(0, 0, W, H)
      g.restore()
    }
  }

  // ── Запуск и отладочный API для QA ────────────────────────────────────────
  window.__coderia = {
    get state() { return snapshot() },
    get pos() { return { x: S.x, y: S.y, dir: S.dir } },
    get cam() { return { x: cam.x, y: cam.y, w: view.w, h: view.h, zoom: ZOOM } },
    get outfit() { return S.area === 'office' ? 'office' : 'coderia' },
    get journalOpen() { return S.overlay === 'journal' },
    get term() { return S.term ? { done: S.term.done, idx: S.term.idx, total: S.term.lines.length, title: S.term.title } : null },
    npcPos(id) { const rt = S.npcAnim && S.npcAnim[id]; return rt ? { x: Math.round(rt.x), y: Math.round(rt.y) } : null },
    get flags() { return Object.assign({}, S.flags) },
    get inventory() { return Object.assign({}, S.inventory) },
    get boss() { return S.boss ? { hp: S.boss.hp, phase: S.boss.phase, introDone: S.boss.introDone, cores: S.boss.cores.map((c) => ({ x: c.x, y: c.y, cd: c.cd })) } : null },
    get ready() { return assetsReady },
    teleport(area, tx, ty) {
      if (!MAPS[area]) return false
      closeOverlaySilently()
      if (S.overlay === 'dialogue' || S.overlay === 'terminal') { S.overlay = null; ui.dialogue.hidden = true; ui.terminal.hidden = true; S.dlg = null; S.term = null }
      S.busy = false
      if (S.screen !== 'play') { S.screen = 'play'; app.dataset.mode = 'play' }
      const px = (tx + 0.5) * TILE, py = (ty + 0.5) * TILE
      if (S.area !== area) {
        enterArea(area, null, { pos: [tx, ty], keepDir: true, noSave: true })
      } else {
        const p = findSafeSpot(px, py)
        S.x = p.x; S.y = p.y; S.follower.init = false; hidePrompt()
      }
      saveGame()
      return true
    },
    setPos(tx, ty) {
      const p = findSafeSpot((tx + 0.5) * TILE, (ty + 0.5) * TILE)
      S.x = p.x; S.y = p.y; S.follower.init = false; hidePrompt()
      return { x: S.x, y: S.y }
    },
    setFlag(k, v) {
      if (!(k in S.flags)) return false
      S.flags[k] = v === undefined ? true : !!v
      updateHUD(); saveGame(); return true
    },
    setHP(hp) { S.hp = clamp(Math.round(hp), 1, S.maxHp); updateHearts() },
    setPotion(n) { S.inventory.potion = Math.max(0, Math.round(n)); updateHUD() },
    give(item, n) { S.inventory[item] = Math.max(0, (S.inventory[item] || 0) + (n === undefined ? 1 : Math.round(n))); updateHUD() },
    setVision(v) { S.vision = clamp(v, 0, 100); updateVisionHud() },
    setBossHP(hp) { if (S.boss) { S.boss.hp = clamp(hp, 1, S.boss.maxHp); updateBossHud() } },
    useObject(id) {
      const o = S.map && S.map.objects.find((x) => x.id === id)
      if (!o) return false
      handleObject(o); return true
    },
    talk(npcId) {
      const n = S.map && S.map.npcs.find((x) => x.id === npcId)
      if (!n) return false
      handleNpc(n); return true
    },
    newGame() { showTitle(); startNewGame() },
  }

  function blurActive() {
    const el = document.activeElement
    if (el && el !== document.body && typeof el.blur === 'function') el.blur()
  }

  function boot() {
    loadSettings()
    resizeCanvas()
    buildMapModal()
    applySettingsUI()
    setupUI()
    setupTouch()
    window.addEventListener('resize', resizeCanvas)
    window.addEventListener('orientationchange', () => window.setTimeout(resizeCanvas, 80))
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', () => { keys.clear(); touchVec.active = false; touchVec.x = 0; touchVec.y = 0; ui.knob.style.transform = '' })
    document.addEventListener('visibilitychange', () => { if (document.hidden) { keys.clear(); if (S.screen === 'play' && !S.overlay && !S.busy) saveGame() } })
    app.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('button') : null
      if (b) window.setTimeout(() => { if (document.activeElement === b) b.blur() }, 0)
    })
    loadAssets().then(() => {
      resizeCanvas()
      showTitle()
      window.requestAnimationFrame(frame)
    }).catch((err) => {
      console.error('[coderia] ошибка загрузки ассетов', err)
      showTitle()
      window.requestAnimationFrame(frame)
    })
  }

  boot()

  // @@PART4@@
})()

