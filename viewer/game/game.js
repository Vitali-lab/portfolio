/* «Багмен» — classic Pac-Man-style arcade. Vanilla canvas, no deps. */
(function () {
  'use strict';

  var L = window.GameLevels;
  var COLS = L.COLS, ROWS = L.ROWS, TUNNEL_ROW = L.TUNNEL_ROW;

  var DIRS = {
    right: { x: 1, y: 0, angle: 0 },
    down: { x: 0, y: 1, angle: Math.PI / 2 },
    left: { x: -1, y: 0, angle: Math.PI },
    up: { x: 0, y: -1, angle: -Math.PI / 2 }
  };
  var OPPOSITE = { right: 'left', left: 'right', up: 'down', down: 'up' };
  var DIR_ORDER = ['up', 'left', 'down', 'right'];
  var DIRECTION_KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right'
  };

  var GHOST_META = {
    bug: { name: 'Bug', color: '#ff6262', img: 'bug.webp', crew: 'Bug' },
    merge: { name: 'Merge Conflict', color: '#f067a6', img: 'merge-conflict.webp', crew: 'Merge' },
    leak: { name: 'Memory Leak', color: '#57c9eb', img: 'memory-leak.webp', crew: 'Leak' },
    null: { name: 'Null', color: '#f5a23d', img: 'null.webp', crew: 'Null' }
  };

  // Sprite boxes are in tiles; anchors are the visual body centre in the 512px sprite.
  var PAC_BOX = 1.52, PAC_ANCHOR_X = 0.54, PAC_ANCHOR_Y = 0.615;
  var GHOST_BOX = 1.5, GHOST_ANCHOR_Y = 0.53;

  var PAC_SPEED = 6.5;
  var MODE_PLAN = [['scatter', 5], ['chase', 20], ['scatter', 5], ['chase', 22], ['scatter', 4], ['chase', Infinity]];
  var STORAGE = { best: 'vitalyPacmanBest', muted: 'vitalyPacmanMuted', settings: 'vitalyPacmanSettings' };
  var DIFFS = {
    easy: { key: 'easy', label: 'Лёгкая', short: 'ЛЕГКО', lives: 4, ghost: 0.86, release: 1.18, power: 1.3, desc: '4 жизни, призраки медленнее, энергия действует дольше.' },
    normal: { key: 'normal', label: 'Обычная', short: 'НОРМА', lives: 3, ghost: 1, release: 1, power: 1, desc: 'Классический баланс: 3 жизни и привычная скорость призраков.' },
    hard: { key: 'hard', label: 'Сложная', short: 'ХАРД', lives: 2, ghost: 1.13, release: 0.82, power: 0.78, desc: '2 жизни, призраки быстрее и выходят раньше, энергия короче.' }
  };
  var settings = { difficulty: 'normal', fx: true };
  var runDifficulty = 'normal';
  var appScreen = 'menu';
  var PARAMS = new URLSearchParams(location.search);
  var TEST = PARAMS.has('test');
  var EMBED = PARAMS.has('embed');

  function closeGame() {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'vitaly-game:close' }, window.location.origin);
        return;
      }
    } catch (e) {}
    window.location.href = '../hero.html';
  }

  var ICONS = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.53.85l10.2-6.5a1 1 0 0 0 0-1.7L9.53 4.65A1 1 0 0 0 8 5.5Z"/></svg>',
    restart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06-2.83 2.83-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21h-4v-.09A1.7 1.7 0 0 0 8.6 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H3v-4h.09A1.7 1.7 0 0 0 4.6 8.6a1.7 1.7 0 0 0-.34-1.87l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V3h4v.09A1.7 1.7 0 0 0 15.4 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.4 9c.14.37.35.7.6 1 .3.27.7.42 1.1.4H21v4h-.09a1.7 1.7 0 0 0-1.51.6Z"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.4 9.2a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.2-2.6 4"/><circle cx="12" cy="17.3" r=".8" fill="currentColor" stroke="none"/></svg>'
  };

  function byId(id) { return document.getElementById(id); }
  var canvas = byId('board');
  var ctx = canvas.getContext('2d');
  var ui = {
    score: byId('score'), best: byId('best'), level: byId('level'), lives: byId('lives'),
    overlay: byId('overlay'), stage: byId('stage'), screen: byId('screen'),
    sound: byId('sound'), pause: byId('pause'), touch: byId('touch')
  };

  var sfx = new window.GameAudio();
  var view = { w: 0, h: 0, unit: 1, ox: 0, oy: 0 };
  var wallLayer = null;
  var art = { vitaly: {}, ghosts: {}, food: {}, tintBlue: {}, tintPale: {}, tintSlow: {} };

  var FX_LABEL = { turbo: 'турбо', shield: 'щит', double: '×2 очки', slow: 'дебаг' };
  var FX_COLOR = { turbo: '#ffd86b', shield: '#7fdcff', double: '#ffcf5a', slow: '#8ef0c8' };
  var FX_DURATION = { turbo: 6, shield: 12, double: 10, slow: 5 };
  var FX_ORDER = ['turbo', 'shield', 'double', 'slow'];

  var state = 'loading';
  var prevState = 'playing';
  var score = 0, best = 0, level = 1, lives = 3, nextExtraLife = 10000;
  var grid = [], dots = [], dotIcon = [];
  var activeMap = null, mapBag = [], lastMapIndex = -1;
  var totalFood = 0, remainingFood = 0, eatenFood = 0;
  var pac = null;
  var ghosts = [];
  var particles = [], floaters = [];
  var powerTimer = 0, powerDuration = 7, ghostCombo = 0;
  var effects = { turbo: 0, shield: 0, double: 0, slow: 0 };
  var invuln = 0, trailT = 0, fxBag = [], lastFx = null;
  var mode = 'scatter', modeIndex = 0, modeTimer = MODE_PLAN[0][1];
  var bonus = null, bonusSpawned = 0;
  var stateTimer = 0, hitStop = 0, flash = 0;
  var clock = 0, lastTime = 0;
  var lastLivesRendered = -1;
  var orientationBlocked = false, orientationResume = false, rotateCtrl = null;

  /* ── storage & helpers ─────────────────────────────────────────────────── */

  function readNumber(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      var value = parseInt(raw, 10);
      return isFinite(value) ? value : fallback;
    } catch (e) { return fallback; }
  }
  function readFlag(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeStore(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (e) {}
  }
  function loadSettings() {
    try {
      var raw = readFlag(STORAGE.settings);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && DIFFS[o.difficulty]) settings.difficulty = o.difficulty;
        if (o && typeof o.fx === 'boolean') settings.fx = o.fx;
      }
    } catch (e) {}
    runDifficulty = settings.difficulty;
  }
  function saveSettings() { writeStore(STORAGE.settings, JSON.stringify(settings)); }
  function diff() { return DIFFS[runDifficulty] || DIFFS.normal; }
  function diffCurrent() { return DIFFS[settings.difficulty] || DIFFS.normal; }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function hexA(hex, alpha) {
    var h = String(hex || '#7eebc2').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ', ' + alpha + ')';
  }

  /* ── overlays ──────────────────────────────────────────────────────────── */

  function showOverlay(html) {
    ui.overlay.innerHTML = html;
    ui.overlay.hidden = false;
  }
  function hideOverlay() {
    ui.overlay.hidden = true;
    ui.overlay.innerHTML = '';
  }

  function loadingMarkup() {
    return '<div class="ov-card">' +
      '<span class="ov-kicker"><i></i>загрузка</span>' +
      '<h1 class="ov-title">Баг<em>мен</em></h1>' +
      '<div class="ov-dots" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '</div>';
  }
  function menuMarkup() {
    var d = diffCurrent();
    var crew = Object.keys(GHOST_META).map(function (id) {
      return '<span><img src="assets/enemies/' + GHOST_META[id].img + '" alt="" width="38" height="38" draggable="false">' + GHOST_META[id].crew + '</span>';
    }).join('');
    return '<div class="ov-card app-menu">' +
      '<div class="app-menu__copy">' +
        '<div class="app-menu__top"><span class="app-badge"><i></i>аркада · 5 карт</span><span class="app-diff-pill">Сложность: <b>' + d.label + '</b></span></div>' +
        '<h1 class="ov-title app-logo">Баг<em>мен</em></h1>' +
        '<p class="ov-copy app-tagline">Собери все логотипы и не попадись призракам. Большие значки включают <b>энергорежим</b> — тогда едят уже они.</p>' +
        '<div class="app-menu__actions">' +
          '<button class="btn btn--play" type="button" data-action="start"><span class="btn__ico btn__ico--play">' + ICONS.play + '</span><span>Играть</span></button>' +
          '<button class="btn btn--ghost" type="button" data-action="settings"><span class="btn__ico">' + ICONS.gear + '</span><span>Настройки</span></button>' +
          '<button class="btn btn--ghost" type="button" data-action="help"><span class="btn__ico">' + ICONS.help + '</span><span>Как играть</span></button>' +
        '</div>' +
        '<div class="app-menu__meta"><span>Рекорд <b>' + fmt(Math.max(best, score)) + '</b></span><span>Жизни <b>' + d.lives + '</b></span><span class="app-menu__meta-diff">' + d.short + '</span></div>' +
      '</div>' +
      '<div class="app-menu__art" aria-hidden="true">' +
        '<img class="app-menu__hero" src="assets/vitaly/open.webp" alt="" width="220" height="220" draggable="false">' +
        '<div class="ov-crew">' + crew + '</div>' +
        '<span class="app-menu__art-label">код чистый — можно играть</span>' +
      '</div>' +
      '</div>';
  }

  function settingsMarkup() {
    var cur = settings.difficulty;
    var seg = Object.keys(DIFFS).map(function (k) {
      var d = DIFFS[k];
      return '<button type="button" class="seg-btn' + (cur === k ? ' is-on' : '') + '" data-action="set-diff" data-diff="' + k + '" aria-pressed="' + (cur === k ? 'true' : 'false') + '"><b>' + d.label + '</b><small>' + d.short + '</small></button>';
    }).join('');
    var muted = sfx.muted;
    return '<div class="ov-card app-panel">' +
      '<div class="app-panel__head"><span class="app-badge"><i></i>настройки</span><span class="app-hint">сохраняются автоматически</span></div>' +
      '<h2 class="ov-title app-panel__title">Настрой<em>ки</em></h2>' +
      '<div class="setting-block">' +
        '<div class="setting-head"><span class="setting-label">Сложность</span><span class="setting-value">' + DIFFS[cur].label + '</span></div>' +
        '<div class="seg" role="group" aria-label="Сложность">' + seg + '</div>' +
        '<p class="setting-desc">' + DIFFS[cur].desc + (state === 'paused' && cur !== runDifficulty ? ' Применится со следующей игры.' : '') + '</p>' +
      '</div>' +
      '<div class="setting-row"><div><span class="setting-label">Звук</span><small class="setting-sub">музыка и эффекты</small></div><button type="button" class="switch' + (muted ? '' : ' is-on') + '" data-action="toggle-sound" aria-pressed="' + (!muted ? 'true' : 'false') + '"><i></i><b>' + (muted ? 'выкл' : 'вкл') + '</b></button></div>' +
      '<div class="setting-row"><div><span class="setting-label">Эффекты</span><small class="setting-sub">частицы, тряска и вспышки</small></div><button type="button" class="switch' + (settings.fx ? ' is-on' : '') + '" data-action="toggle-fx" aria-pressed="' + (settings.fx ? 'true' : 'false') + '"><i></i><b>' + (settings.fx ? 'вкл' : 'выкл') + '</b></button></div>' +
      '<div class="ov-actions app-panel__actions">' +
        '<button class="btn btn--play" type="button" data-action="back-panel"><span>Готово</span></button>' +
        '<button class="btn btn--ghost btn--danger" type="button" data-action="reset-best"><span class="btn__ico">' + ICONS.restart + '</span><span>Сбросить рекорд</span></button>' +
      '</div>' +
      '</div>';
  }

  function helpMarkup() {
    return '<div class="ov-card app-panel app-help">' +
      '<div class="app-panel__head"><span class="app-badge"><i></i>как играть</span><span class="app-hint">5 карт · 4 призрака</span></div>' +
      '<h2 class="ov-title app-panel__title">Правила <em>поля</em></h2>' +
      '<div class="help-grid">' +
        '<div class="help-card"><b>Цель</b><p>Съешь все логотипы на карте — откроется следующий уровень. Карты меняются случайно.</p></div>' +
        '<div class="help-card"><b>Призраки</b><p>Bug гонится напрямую, Merge Conflict режет путь вперёд, Memory Leak обходит с фланга, Null трусит и убегает.</p></div>' +
        '<div class="help-card"><b>Энергия</b><p>Большой логотип делает призраков уязвимыми. Ешь их подряд — очки растут с каждым.</p></div>' +
        '<div class="help-card"><b>Бонусы</b><p>Турбо, щит, ×2 очки и дебаг выпадают на поле и помогают пережить раунд.</p></div>' +
      '</div>' +
      '<div class="help-keys"><span><kbd>WASD</kbd><kbd>←↑↓→</kbd> движение</span><span><kbd>P</kbd> пауза</span><span><kbd>M</kbd> звук</span><span class="ov-key--touch">свайп или джойстик</span></div>' +
      '<div class="ov-actions app-panel__actions"><button class="btn btn--play" type="button" data-action="back-panel"><span>Понятно</span></button></div>' +
      '</div>';
  }

  function pauseMarkup() {
    return '<div class="ov-card app-panel app-pause">' +
      '<span class="ov-kicker"><i></i>пауза</span>' +
      '<h2 class="ov-title">Пауза</h2>' +
      '<p class="ov-copy">Очки: <b>' + fmt(score) + '</b> · уровень ' + level + (activeMap ? ' · карта «' + activeMap.name + '»' : '') + '</p>' +
      '<div class="ov-actions app-pause__actions">' +
      '<button class="btn btn--play" type="button" data-action="resume"><span>Продолжить</span></button>' +
      '<button class="btn btn--ghost" type="button" data-action="settings"><span class="btn__ico">' + ICONS.gear + '</span><span>Настройки</span></button>' +
      '<button class="btn btn--ghost" type="button" data-action="help"><span class="btn__ico">' + ICONS.help + '</span><span>Как играть</span></button>' +
      '<button class="btn btn--ghost" type="button" data-action="pause-restart"><span class="btn__ico">' + ICONS.restart + '</span><span>Заново</span></button>' +
      '<button class="btn btn--ghost" type="button" data-action="menu">В меню</button>' +
      '</div>' +
      '<span class="ov-hint">P или Esc — продолжить</span>' +
      '</div>';
  }
  function levelClearMarkup() {
    return '<div class="ov-card">' +
      '<span class="ov-kicker"><i></i>уровень ' + level + (activeMap ? ' · «' + activeMap.name + '»' : '') + ' пройден</span>' +
      '<h2 class="ov-title">Поле <em>чистое!</em></h2>' +
      '<p class="ov-copy">Весь код съеден. Очки: <b>' + fmt(score) + '</b></p>' +
      '<div class="ov-dots" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '<span class="ov-hint">Следующий уровень…</span>' +
      '</div>';
  }
  function gameOverMarkup() {
    return '<div class="ov-card">' +
      '<span class="ov-kicker"><i></i>игра окончена</span>' +
      '<h2 class="ov-title">Баги <em>победили</em></h2>' +
      '<div class="ov-score">' +
      '<div class="ov-stat"><span>Очки</span><b>' + fmt(score) + '</b></div>' +
      '<div class="ov-stat"><span>Рекорд</span><b>' + fmt(Math.max(best, score)) + '</b></div>' +
      '<div class="ov-stat"><span>Уровень</span><b>' + level + '</b></div>' +
      '</div>' +
      '<div class="ov-actions app-over__actions">' +
      '<button class="btn btn--play" type="button" data-action="restart">' + ICONS.restart + 'Играть снова</button>' +
      '<button class="btn btn--ghost" type="button" data-action="menu">В меню</button>' +
      (EMBED ? '<button class="btn btn--ghost" type="button" data-action="close">Закрыть</button>' : '<a class="btn btn--ghost" href="../hero.html">На сайт</a>') +
      '</div>' +
      '</div>';
  }

  /* ── HUD ───────────────────────────────────────────────────────────────── */

  function syncHud(bump) {
    ui.score.textContent = fmt(score);
    ui.best.textContent = fmt(Math.max(best, score));
    ui.level.textContent = String(level);

    if (lastLivesRendered !== lives) {
      lastLivesRendered = lives;
      var html = '';
      for (var i = 0; i < Math.max(0, Math.min(5, lives)); i++) {
        html += '<img src="assets/vitaly/closed.webp" alt="" width="20" height="20" draggable="false">';
      }
      ui.lives.innerHTML = html;
      ui.lives.setAttribute('aria-label', 'Жизни: ' + lives);
    }

    var canPause = state === 'playing' || state === 'ready' || state === 'paused';
    ui.pause.disabled = !canPause;
    ui.pause.classList.toggle('is-resume', state === 'paused');
    ui.pause.setAttribute('aria-label', state === 'paused' ? 'Продолжить' : 'Пауза');

    if (bump === 'score') {
      ui.score.classList.remove('is-bumped');
      void ui.score.offsetWidth;
      ui.score.classList.add('is-bumped');
    }
  }
  function syncSoundButton() {
    ui.sound.classList.toggle('is-muted', sfx.muted);
    ui.sound.setAttribute('aria-pressed', String(!sfx.muted));
    ui.sound.setAttribute('aria-label', sfx.muted ? 'Включить звук' : 'Выключить звук');
  }

  function addScore(points) {
    if (!points) return 0;
    var gained = points * (effects.double > 0 ? 2 : 1);
    score += gained;
    if (score > best) {
      best = score;
      writeStore(STORAGE.best, best);
    }
    if (score >= nextExtraLife) {
      nextExtraLife += 10000;
      if (lives < 5) {
        lives++;
        sfx.extraLife();
        if (pac) addFloater(pac.x, pac.y - 0.9, '+1 жизнь', '#9ff3c9');
      }
    }
    syncHud('score');
    return gained;
  }
  function addFloater(x, y, text, color) {
    floaters.push({ x: x, y: y, text: text, color: color, life: 1.05, max: 1.05 });
  }
  function spawnBurst(x, y, count, color, speed) {
    if (!settings.fx) return;
    for (var i = 0; i < count; i++) {
      var angle = Math.random() * Math.PI * 2;
      var v = (0.35 + Math.random() * 0.65) * speed;
      particles.push({
        x: x, y: y,
        vx: Math.cos(angle) * v, vy: Math.sin(angle) * v,
        gravity: 1.4,
        life: 0.35 + Math.random() * 0.35,
        max: 0.7,
        size: 0.07 + Math.random() * 0.09,
        color: color
      });
    }
  }
  function updateEffects(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.6 * dt;
      p.vy *= 1 - 2.6 * dt;
      p.vy += p.gravity * dt;
    }
    for (var j = floaters.length - 1; j >= 0; j--) {
      var f = floaters[j];
      f.life -= dt;
      f.y -= dt * 0.9;
      if (f.life <= 0) floaters.splice(j, 1);
    }
  }

  /* ── movement ──────────────────────────────────────────────────────────── */

  function distToNextCenter(ent) {
    var d = DIRS[ent.dir];
    var eps = 1e-6;
    var frac;
    if (d.x !== 0) frac = d.x > 0 ? ent.x - Math.floor(ent.x + eps) : Math.ceil(ent.x - eps) - ent.x;
    else frac = d.y > 0 ? ent.y - Math.floor(ent.y + eps) : Math.ceil(ent.y - eps) - ent.y;
    frac = ((frac % 1) + 1) % 1;
    return frac < eps ? 1 : 1 - frac;
  }

  function canWalk(cx, cy, dirName, isGhost, ent) {
    var d = DIRS[dirName];
    if (!d) return false;
    var tx = cx + d.x, ty = cy + d.y;
    if (ty === TUNNEL_ROW) {
      if (tx < 0) tx = COLS - 1;
      else if (tx >= COLS) tx = 0;
    }
    if (tx < 0 || tx >= COLS || ty < 0 || ty >= ROWS) return false;
    var ch = grid[ty][tx];
    if (ch === '#') return false;
    if (ch === '-') return !!(isGhost && ent && ent.state === 'leaving');
    return true;
  }

  function advance(ent, dist, isGhost, onCenter) {
    var guard = 0;
    while (dist > 1e-9 && guard++ < 20) {
      var cx = Math.round(ent.x), cy = Math.round(ent.y);
      if (Math.abs(ent.x - cx) < 1e-6 && Math.abs(ent.y - cy) < 1e-6) {
        ent.x = cx;
        ent.y = cy;
        if (ent.x < 0) ent.x += COLS;
        else if (ent.x >= COLS) ent.x -= COLS;
        cx = Math.round(ent.x);
        cy = Math.round(ent.y);
        onCenter(ent, cx, cy);
        if (!ent.dir || !canWalk(cx, cy, ent.dir, isGhost, ent)) {
          ent.stopped = true;
          break;
        }
        ent.stopped = false;
      }
      var d = DIRS[ent.dir];
      var step = distToNextCenter(ent);
      if (dist < step - 1e-9) {
        ent.x += d.x * dist;
        ent.y += d.y * dist;
        dist = 0;
      } else {
        ent.x += d.x * step;
        ent.y += d.y * step;
        dist -= step;
      }
    }
  }

  /* ── level lifecycle ───────────────────────────────────────────────────── */

  function currentPowerDuration() {
    return Math.max(2.2, (7.4 - (level - 1) * 0.75) * diff().power);
  }
  function ghostBaseSpeed() {
    return Math.min(7.8, (5.35 + (level - 1) * 0.3) * diff().ghost);
  }

  function resetMapBag() {
    mapBag = [];
    lastMapIndex = -1;
  }
  function resetFxBag() {
    fxBag = [];
    lastFx = null;
  }
  function drawEffectIndex() {
    if (!fxBag.length) {
      fxBag = FX_ORDER.slice();
      for (var i = fxBag.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = fxBag[i];
        fxBag[i] = fxBag[j];
        fxBag[j] = tmp;
      }
      if (fxBag.length > 1 && fxBag[fxBag.length - 1] === lastFx) {
        var k = Math.floor(Math.random() * (fxBag.length - 1));
        var swap = fxBag[k];
        fxBag[k] = fxBag[fxBag.length - 1];
        fxBag[fxBag.length - 1] = swap;
      }
    }
    var fx = fxBag.pop();
    lastFx = fx;
    return fx;
  }
  function grantEffect(name, seconds) {
    if (!(name in effects)) return;
    var value = seconds == null ? (FX_DURATION[name] || 5) : seconds;
    effects[name] = Math.max(effects[name] || 0, value);
  }
  function clearEffects() {
    effects.turbo = 0;
    effects.shield = 0;
    effects.double = 0;
    effects.slow = 0;
    invuln = 0;
  }
  function drawMapIndex() {
    if (!mapBag.length) {
      mapBag = L.MAPS.map(function (_, i) { return i; });
      for (var i = mapBag.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = mapBag[i];
        mapBag[i] = mapBag[j];
        mapBag[j] = tmp;
      }
      if (mapBag.length > 1 && mapBag[mapBag.length - 1] === lastMapIndex) {
        var k = Math.floor(Math.random() * (mapBag.length - 1));
        var swap = mapBag[k];
        mapBag[k] = mapBag[mapBag.length - 1];
        mapBag[mapBag.length - 1] = swap;
      }
    }
    var index = mapBag.pop();
    lastMapIndex = index;
    return index;
  }

  function resetActors() {
    pac = {
      x: L.START.x, y: L.START.y,
      dir: L.START.dir, want: L.START.dir,
      facing: L.START.dir === 'left' ? -1 : 1,
      chompT: 0, chompFrame: 0,
      deathT: 0, stopped: false
    };
    powerTimer = 0;
    ghostCombo = 0;
    hitStop = 0;
    flash = 0;
    clearEffects();
    trailT = 0;
    mode = 'scatter';
    modeIndex = 0;
    modeTimer = MODE_PLAN[0][1];

    var releaseScale = Math.max(0.45, 1 - (level - 1) * 0.1) * diff().release;
    ghosts = Object.keys(GHOST_META).map(function (id) {
      var home = L.GHOST_HOMES[id];
      return {
        id: id,
        x: home.x, y: home.y,
        homeX: home.x, homeY: home.y,
        dir: home.outside ? 'left' : 'up',
        state: home.outside ? 'normal' : 'house',
        frightened: false,
        respawn: 0,
        houseTimer: (home.release || 0) * releaseScale,
        bob: Math.random() * Math.PI * 2,
        stopped: false
      };
    });
  }

  function startLevel(fresh, silent) {
    var mapIndex = drawMapIndex();
    var built = L.buildLevel(mapIndex);
    activeMap = { id: built.mapId, name: built.mapName, index: mapIndex, rows: L.MAPS[mapIndex].rows };
    if (view.w) buildWalls();
    grid = built.tiles;
    dots = built.dots;
    dotIcon = built.icons;
    totalFood = built.totalFood;
    remainingFood = totalFood;
    eatenFood = 0;
    bonus = null;
    bonusSpawned = 0;
    particles = [];
    floaters = [];
    resetActors();
    state = 'ready';
    stateTimer = fresh ? 1.7 : 1.35;
    hideOverlay();
    syncHud();
    if (!silent) sfx.ready();
  }

  function newGame() {
    runDifficulty = settings.difficulty;
    score = 0;
    level = 1;
    lives = diff().lives;
    nextExtraLife = 10000;
    lastLivesRendered = -1;
    resetMapBag();
    resetFxBag();
    appScreen = '';
    sfx.unlock();
    startLevel(true, false);
  }

  function goMenu() {
    runDifficulty = settings.difficulty;
    score = 0;
    level = 1;
    lives = diff().lives;
    nextExtraLife = 10000;
    lastLivesRendered = -1;
    resetMapBag();
    resetFxBag();
    hideOverlay();
    startLevel(true, true);
    state = 'menu';
    appScreen = 'menu';
    showOverlay(menuMarkup());
    syncHud();
  }

  function togglePause() {
    if (state === 'playing' || state === 'ready') {
      prevState = state;
      state = 'paused';
      appScreen = 'pause';
      showOverlay(pauseMarkup());
      syncHud();
    } else if (state === 'paused') {
      state = prevState || 'playing';
      appScreen = '';
      hideOverlay();
      syncHud();
    }
  }

  /* ── eating & rules ────────────────────────────────────────────────────── */

  function pacOnCenter(ent, cx, cy) {
    if (ent.want && canWalk(cx, cy, ent.want, false)) ent.dir = ent.want;
    eatAt(cx, cy);
  }

  function updatePac(dt) {
    if (pac.want && pac.dir && pac.want === OPPOSITE[pac.dir] && !pac.stopped) {
      pac.dir = pac.want;
    }
    var startX = pac.x, startY = pac.y;
    var speed = PAC_SPEED * (effects.turbo > 0 ? 1.38 : 1);
    advance(pac, speed * dt, false, pacOnCenter);
    if (pac.dir === 'left') pac.facing = -1;
    else if (pac.dir === 'right') pac.facing = 1;
    var moved = pac.x !== startX || pac.y !== startY;
    if (moved && !pac.stopped) {
      pac.chompT += dt * (effects.turbo > 0 ? 1.35 : 1);
      var seq = [0, 1, 2, 1];
      pac.chompFrame = seq[Math.floor(pac.chompT / 0.085) % 4];
      if (effects.turbo > 0) {
        trailT -= dt;
        if (trailT <= 0) {
          trailT = 0.032;
          var td = DIRS[pac.dir] || { x: 0, y: 0 };
          particles.push({
            x: pac.x - td.x * 0.32,
            y: pac.y - td.y * 0.32,
            vx: -td.x * 1.1 + (Math.random() - 0.5) * 0.6,
            vy: -td.y * 1.1 + (Math.random() - 0.5) * 0.6,
            gravity: 0,
            life: 0.22 + Math.random() * 0.1,
            max: 0.32,
            size: 0.06 + Math.random() * 0.05,
            color: Math.random() < 0.5 ? '#ffd86b' : '#8ef0c8'
          });
        }
      }
    } else {
      pac.chompT = 0;
      pac.chompFrame = 0;
    }
  }

  function eatAt(cx, cy) {
    if (cy < 0 || cy >= ROWS || cx < 0 || cx >= COLS) return;
    var val = dots[cy][cx];
    if (!val) return;
    dots[cy][cx] = 0;
    remainingFood--;
    eatenFood++;

    if (val === 1) {
      addScore(10);
      sfx.chomp();
    } else {
      addScore(50);
      powerDuration = currentPowerDuration();
      powerTimer = powerDuration;
      ghostCombo = 0;
      flash = 1;
      ghosts.forEach(function (g) {
        if (g.state === 'eaten') return;
        g.frightened = true;
        if (g.state === 'normal' && g.dir) g.dir = OPPOSITE[g.dir];
      });
      sfx.power();
      spawnBurst(pac.x, pac.y, 18, '#ffd86b', 2.6);
      addFloater(pac.x, pac.y - 0.8, 'энергия!', '#ffd86b');
    }

    maybeSpawnBonus();
    if (remainingFood <= 0) levelCleared();
  }

  function maybeSpawnBonus() {
    if (bonusSpawned >= L.BONUS_SPOTS.length) return;
    if (eatenFood < L.BONUS_SPOTS[bonusSpawned]) return;
    var idx = bonusSpawned;
    bonusSpawned++;
    var fx = drawEffectIndex();
    bonus = {
      x: L.HOUSE.bonusX, y: L.HOUSE.bonusY,
      icon: L.BONUS_ICONS[idx % L.BONUS_ICONS.length],
      effect: fx,
      color: FX_COLOR[fx],
      label: FX_LABEL[fx],
      value: (100 + idx * 50) * Math.min(level, 4),
      time: 9,
      maxTime: 9
    };
  }

  function checkBonus(dt) {
    if (!bonus) return;
    bonus.time -= dt;
    if (bonus.time <= 0) { bonus = null; return; }
    var dx = wrapDx(pac.x - bonus.x);
    var dy = pac.y - bonus.y;
    if (dx * dx + dy * dy < 0.5) {
      var fx = bonus.effect;
      var color = FX_COLOR[fx] || '#9ff3c9';
      var gained = addScore(bonus.value);
      grantEffect(fx);
      addFloater(bonus.x, bonus.y - 0.85, '+' + gained + ' ' + FX_LABEL[fx], color);
      spawnBurst(bonus.x, bonus.y, 26, color, 3.2);
      sfx.bonus();
      bonus = null;
    }
  }

  function updatePower(dt) {
    if (powerTimer <= 0) return;
    powerTimer -= dt;
    if (powerTimer <= 0) {
      powerTimer = 0;
      ghostCombo = 0;
      ghosts.forEach(function (g) { g.frightened = false; });
    }
  }

  /* ── ghost AI ──────────────────────────────────────────────────────────── */

  function ghostOptions(g, cx, cy) {
    var back = OPPOSITE[g.dir];
    var opts = [];
    for (var i = 0; i < DIR_ORDER.length; i++) {
      var name = DIR_ORDER[i];
      if (name === back) continue;
      if (canWalk(cx, cy, name, true, g)) opts.push(name);
    }
    return opts;
  }

  function ghostTarget(g) {
    var p = { x: Math.round(pac.x), y: Math.round(pac.y) };
    if (mode === 'scatter') return L.SCATTER[g.id];
    var pd = DIRS[pac.dir] || DIRS.left;
    if (g.id === 'bug') return p;
    if (g.id === 'merge') return { x: p.x + pd.x * 4, y: p.y + pd.y * 4 };
    if (g.id === 'leak') {
      var bug = ghosts[0];
      var bx = Math.round(bug.x), by = Math.round(bug.y);
      var ax = p.x + pd.x * 2, ay = p.y + pd.y * 2;
      return { x: ax * 2 - bx, y: ay * 2 - by };
    }
    var dx = wrapDx(g.x - pac.x);
    var dy = g.y - pac.y;
    return dx * dx + dy * dy > 64 ? p : L.SCATTER[g.id];
  }

  function decideGhost(g, cx, cy) {
    if (g.state === 'leaving') {
      if (cy === L.HOUSE.exitRow && Math.abs(cx - L.HOUSE.centerX) <= 1) {
        g.state = 'normal';
      } else {
        if (cy === L.HOUSE.homeRow && cx !== L.HOUSE.centerX) {
          g.dir = cx < L.HOUSE.centerX ? 'right' : 'left';
        } else {
          g.dir = 'up';
        }
        return;
      }
    }
    if (g.state === 'eaten') return;

    var opts = ghostOptions(g, cx, cy);
    var list = opts.length ? opts : [OPPOSITE[g.dir]];
    if (g.frightened) {
      g.dir = list[Math.floor(Math.random() * list.length)];
      return;
    }
    var target = ghostTarget(g);
    var best = list[0], bestDist = Infinity;
    for (var i = 0; i < list.length; i++) {
      var d = DIRS[list[i]];
      var tx = cx + d.x, ty = cy + d.y;
      var dist = (tx - target.x) * (tx - target.x) + (ty - target.y) * (ty - target.y);
      if (dist < bestDist - 1e-9) {
        bestDist = dist;
        best = list[i];
      }
    }
    g.dir = best;
  }

  function respawnGhost(g) {
    g.state = 'house';
    g.frightened = false;
    g.x = g.homeX;
    g.y = g.homeY;
    g.dir = 'up';
    g.houseTimer = 0.9;
  }

  function inTunnel(g) {
    var cx = Math.round(g.x), cy = Math.round(g.y);
    return cy === TUNNEL_ROW && (cx <= 4 || cx >= COLS - 5);
  }

  function ghostSpeed(g) {
    if (g.state === 'house') return 0;
    var slowFactor = effects.slow > 0 ? 0.55 : 1;
    if (g.state === 'leaving') return 4.6 * slowFactor;
    var speed = ghostBaseSpeed();
    if (g.frightened) speed = 3.35 + Math.min(0.35, (level - 1) * 0.04);
    else if (inTunnel(g)) speed *= 0.55;
    return speed * slowFactor;
  }

  function modeScheduleTick(dt) {
    if (modeTimer === Infinity) return;
    modeTimer -= dt;
    if (modeTimer > 0) return;
    modeIndex = Math.min(modeIndex + 1, MODE_PLAN.length - 1);
    mode = MODE_PLAN[modeIndex][0];
    modeTimer = MODE_PLAN[modeIndex][1];
    ghosts.forEach(function (g) {
      if (g.state === 'normal' && !g.frightened && g.dir) g.dir = OPPOSITE[g.dir];
    });
  }

  function updateGhosts(dt) {
    if (powerTimer <= 0) modeScheduleTick(dt);
    for (var i = 0; i < ghosts.length; i++) {
      var g = ghosts[i];
      g.bob += dt;
      if (g.state === 'eaten') {
        g.respawn -= dt;
        if (g.respawn <= 0) respawnGhost(g);
        continue;
      }
      if (g.state === 'house') {
        g.houseTimer -= dt;
        if (g.houseTimer <= 0) {
          g.state = 'leaving';
          g.x = g.homeX;
          g.y = g.homeY;
        }
        continue;
      }
      advance(g, ghostSpeed(g) * dt, true, decideGhost);
    }
  }

  /* ── collisions & death ────────────────────────────────────────────────── */

  function wrapDx(dx) {
    if (dx > COLS / 2) return dx - COLS;
    if (dx < -COLS / 2) return dx + COLS;
    return dx;
  }

  function eatGhost(g) {
    g.state = 'eaten';
    g.frightened = false;
    g.respawn = Math.max(2.2, 4.6 - (level - 1) * 0.15);
    ghostCombo++;
    var pts = 200 * Math.pow(2, Math.min(ghostCombo - 1, 3));
    var gained = addScore(pts);
    addFloater(g.x, g.y - 0.7, '+' + gained, '#9fe8ff');
    spawnBurst(g.x, g.y, 22, GHOST_META[g.id].color, 3.1);
    sfx.eatGhost();
    hitStop = 0.26;
  }

  function killPac() {
    lives--;
    state = 'dying';
    stateTimer = 1.55;
    pac.deathT = 0;
    powerTimer = 0;
    ghostCombo = 0;
    flash = 0;
    clearEffects();
    sfx.death();
    syncHud();
  }

  function absorbHit(g) {
    effects.shield = 0;
    invuln = 1.4;
    g.state = 'house';
    g.frightened = false;
    g.x = g.homeX;
    g.y = g.homeY;
    g.dir = 'up';
    g.respawn = 0;
    g.houseTimer = 1.3;
    addFloater(pac.x, pac.y - 0.9, 'щит спас!', '#7fdcff');
    spawnBurst(pac.x, pac.y, 28, '#7fdcff', 3.3);
    sfx.shieldBreak();
    hitStop = 0.26;
  }

  function checkCollisions() {
    for (var i = 0; i < ghosts.length; i++) {
      var g = ghosts[i];
      if (g.state === 'eaten' || g.state === 'house') continue;
      var dx = wrapDx(g.x - pac.x);
      var dy = g.y - pac.y;
      if (dx * dx + dy * dy > 0.44) continue;
      if (g.frightened) { eatGhost(g); continue; }
      if (invuln > 0) continue;
      if (effects.shield > 0) { absorbHit(g); continue; }
      killPac();
      return;
    }
  }

  function levelCleared() {
    state = 'levelclear';
    stateTimer = 1.9;
    appScreen = 'levelclear';
    sfx.levelClear();
    writeStore(STORAGE.best, best);
    showOverlay(levelClearMarkup());
    syncHud();
  }

  function updateEffectTimers(dt) {
    if (effects.turbo > 0) effects.turbo = Math.max(0, effects.turbo - dt);
    if (effects.shield > 0) effects.shield = Math.max(0, effects.shield - dt);
    if (effects.double > 0) effects.double = Math.max(0, effects.double - dt);
    if (effects.slow > 0) effects.slow = Math.max(0, effects.slow - dt);
    if (invuln > 0) invuln = Math.max(0, invuln - dt);
  }

  function updatePlaying(dt) {
    flash = Math.max(0, flash - dt * 2.6);
    if (hitStop > 0) {
      hitStop -= dt;
      updateEffects(dt);
      return;
    }
    updateEffectTimers(dt);
    updatePower(dt);
    updatePac(dt);
    if (state !== 'playing') { updateEffects(dt); return; }
    updateGhosts(dt);
    checkBonus(dt);
    checkCollisions();
    if (state !== 'playing') { updateEffects(dt); return; }
    updateEffects(dt);
  }

  /* ── update dispatcher ─────────────────────────────────────────────────── */

  function update(dt) {
    if (orientationBlocked) return;
    if (state === 'loading' || state === 'paused' || state === 'gameover') {
      if (state === 'gameover') updateEffects(dt);
      return;
    }
    if (state === 'menu') {
      for (var i = 0; i < ghosts.length; i++) ghosts[i].bob += dt;
      return;
    }
    if (state === 'ready') {
      stateTimer -= dt;
      for (var j = 0; j < ghosts.length; j++) ghosts[j].bob += dt;
      if (stateTimer <= 0) {
        state = 'playing';
        hideOverlay();
        syncHud();
      }
      return;
    }
    if (state === 'dying') {
      stateTimer -= dt;
      pac.deathT += dt;
      updateEffects(dt);
      if (stateTimer <= 0) {
        if (lives > 0) {
          resetActors();
          state = 'ready';
          stateTimer = 1.25;
          hideOverlay();
          syncHud();
          sfx.ready();
        } else {
          state = 'gameover';
          appScreen = 'gameover';
          writeStore(STORAGE.best, best);
          showOverlay(gameOverMarkup());
          syncHud();
        }
      }
      return;
    }
    if (state === 'levelclear') {
      stateTimer -= dt;
      updateEffects(dt);
      if (stateTimer <= 0) {
        level++;
        startLevel(false, false);
      }
      return;
    }
    if (state === 'playing') updatePlaying(dt);
  }

  /* ── render ────────────────────────────────────────────────────────────── */

  function px(x) { return view.ox + (x + 0.5) * view.unit; }
  function py(y) { return view.oy + (y + 0.5) * view.unit; }

  function fitStage() {
    var rect = ui.stage.getBoundingClientRect();
    var aw = Math.max(140, rect.width);
    var ah = Math.max(180, rect.height);
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var bw = Math.max(1, Math.round(aw * dpr));
    var bh = Math.max(1, Math.round(ah * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    if (ui.screen) { ui.screen.style.width = ''; ui.screen.style.height = ''; }
    var coarse = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth <= 760;
    var portrait = window.innerHeight >= window.innerWidth * 0.9;
    var topPad = coarse ? 48 : 54;
    var bottomPad = (coarse && portrait) ? 144 : 0;
    var availH = Math.max(120, ah - topPad - bottomPad);
    var unit = Math.min(bw / (COLS + 0.5), (availH * dpr) / (ROWS + 0.5));
    view = {
      w: bw, h: bh, unit: unit,
      ox: (bw - COLS * unit) / 2,
      oy: topPad * dpr + ((availH * dpr) - ROWS * unit) / 2
    };
    buildWalls();
  }

  function buildWalls() {
    var w = view.w, h = view.h, u = view.unit, ox = view.ox, oy = view.oy;
    if (!w || !h) return;
    var layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    var g = layer.getContext('2d');

    var rows = activeMap ? activeMap.rows : [];
    g.fillStyle = 'rgba(104, 140, 255, 0.075)';
    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) {
        if (rows[y] && rows[y].charAt(x) === '#') {
          g.fillRect(ox + x * u - 0.5, oy + y * u - 0.5, u + 1, u + 1);
        }
      }
    }

    function isWall(x, y) {
      if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return false;
      return !!(rows[y] && rows[y].charAt(x) === '#');
    }
    var edges = [];
    for (var yy = 0; yy < ROWS; yy++) {
      for (var xx = 0; xx < COLS; xx++) {
        if (!rows[yy] || rows[yy].charAt(xx) !== '#') continue;
        var lx = ox + xx * u, top = oy + yy * u, rx = lx + u, bottom = top + u;
        if (!isWall(xx, yy - 1)) edges.push([lx, top, rx, top]);
        if (!isWall(xx, yy + 1)) edges.push([lx, bottom, rx, bottom]);
        if (!isWall(xx - 1, yy)) edges.push([lx, top, lx, bottom]);
        if (!isWall(xx + 1, yy)) edges.push([rx, top, rx, bottom]);
      }
    }
    function strokeEdges(width, color) {
      g.lineWidth = width;
      g.strokeStyle = color;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      for (var i = 0; i < edges.length; i++) {
        var e = edges[i];
        g.moveTo(e[0], e[1]);
        g.lineTo(e[2], e[3]);
      }
      g.stroke();
    }

    g.save();
    g.shadowColor = 'rgba(98, 138, 255, 0.6)';
    g.shadowBlur = u * 0.55;
    strokeEdges(Math.max(1.4, u * 0.11), '#5f7fff');
    g.restore();
    strokeEdges(Math.max(0.8, u * 0.045), '#b6c8ff');

    var doorY = oy + 10 * u;
    g.save();
    g.lineCap = 'round';
    g.shadowColor = 'rgba(255, 140, 195, 0.7)';
    g.shadowBlur = u * 0.45;
    g.lineWidth = Math.max(2, u * 0.16);
    g.strokeStyle = '#ff9fcd';
    g.beginPath();
    g.moveTo(ox + 10.05 * u, doorY);
    g.lineTo(ox + 12.95 * u, doorY);
    g.stroke();
    g.restore();

    wallLayer = layer;
  }

  function drawIcon(img, cx, cy, size) {
    if (!img) {
      ctx.fillStyle = '#ffd86b';
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.22, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size);
  }

  function renderFood() {
    var u = view.unit;
    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) {
        var val = dots[y][x];
        if (!val) continue;
        var icon = art.food[dotIcon[y][x]];
        var cx = px(x), cy = py(y);
        if (val === 2) {
          var pulse = 1 + Math.sin(clock * 5 + x * 0.6 + y * 0.4) * 0.07;
          var r = u * 0.62 * pulse;
          var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
          grad.addColorStop(0, 'rgba(255, 214, 90, 0.42)');
          grad.addColorStop(0.55, 'rgba(255, 196, 64, 0.18)');
          grad.addColorStop(1, 'rgba(255, 196, 64, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 216, 107, ' + (0.5 + 0.3 * Math.sin(clock * 6)).toFixed(3) + ')';
          ctx.lineWidth = Math.max(1, u * 0.055);
          ctx.beginPath();
          ctx.arc(cx, cy, u * 0.54 * pulse, 0, Math.PI * 2);
          ctx.stroke();
          drawIcon(icon, cx, cy, u * 1.05 * pulse);
        } else {
          drawIcon(icon, cx, cy, u * 0.78);
        }
      }
    }
  }

  function renderBonus() {
    if (!bonus) return;
    var u = view.unit;
    var cx = px(bonus.x), cy = py(bonus.y);
    var color = bonus.color || '#7eebc2';
    var pulse = 1 + Math.sin(clock * 7) * 0.06;
    var blink = bonus.time < 3 ? (0.45 + 0.55 * Math.abs(Math.sin(clock * 6))) : 1;
    var r = u * 0.9 * pulse;
    var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, hexA(color, 0.4));
    grad.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexA(color, 0.72);
    ctx.lineWidth = Math.max(1, u * 0.06);
    ctx.beginPath();
    ctx.arc(cx, cy, u * 0.64 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = blink;
    drawIcon(art.food[bonus.icon], cx, cy, u * 1.14 * pulse);
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.globalAlpha = blink;
    var fontPx = Math.max(9, u * 0.42);
    ctx.font = '600 ' + fontPx.toFixed(1) + 'px Onest, Unbounded, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, u * 0.12);
    ctx.strokeStyle = 'rgba(5, 9, 14, 0.9)';
    var labelY = cy - u * 0.8;
    ctx.strokeText(bonus.label, cx, labelY);
    ctx.fillStyle = color;
    ctx.fillText(bonus.label, cx, labelY);
    ctx.restore();
  }

  function drawGhost(g) {
    if (g.state === 'eaten') return;
    var u = view.unit;
    var size = u * GHOST_BOX;
    var gx = g.x, gy = g.y, bobOffset = 0;
    if (g.state === 'house') {
      gx = g.homeX;
      gy = g.homeY + Math.sin(g.bob * 4.6) * 0.2;
      bobOffset = Math.sin(g.bob * 6) * u * 0.025;
    } else if (g.state !== 'leaving') {
      bobOffset = Math.sin(g.bob * 9 + 1) * u * 0.02;
    }
    var img = art.ghosts[g.id];
    if (g.frightened) {
      var flashing = powerTimer < 2.1;
      var pale = flashing && Math.floor(clock * 9) % 2 === 0;
      img = pale ? art.tintPale[g.id] : art.tintBlue[g.id];
      gx += Math.sin(clock * 30 + g.bob * 5) * u * 0.01;
    } else if (effects.slow > 0) {
      img = art.tintSlow[g.id] || img;
    }
    if (!img) return;
    var cx = px(gx), cy = py(gy) + bobOffset;
    ctx.drawImage(img, cx - size / 2, cy - size * GHOST_ANCHOR_Y, size, size);
  }

  function drawPac() {
    if (!pac) return;
    var u = view.unit;
    var flip = pac.facing < 0 ? -1 : 1;
    if (state === 'dying') {
      var progress = Math.min(1, pac.deathT / 1.5);
      var shrinkImg = art.vitaly.open;
      if (!shrinkImg) return;
      var baseBox = u * PAC_BOX;
      var shrinkSize = baseBox * (1 - 0.55 * progress);
      var alpha = progress < 0.55 ? 1 : Math.max(0, 1 - (progress - 0.55) / 0.45);
      var wobble = Math.sin(progress * 16) * u * 0.07 * (1 - progress);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(px(pac.x) + wobble, py(pac.y));
      ctx.scale(flip, 1);
      ctx.drawImage(shrinkImg, -PAC_ANCHOR_X * shrinkSize, -PAC_ANCHOR_Y * shrinkSize, shrinkSize, shrinkSize);
      ctx.restore();
      return;
    }
    var frame = pac.chompFrame;
    var img = frame === 0 ? art.vitaly.closed : frame === 1 ? art.vitaly.half : art.vitaly.open;
    if (!img) return;
    var box = u * PAC_BOX;
    var cx = px(pac.x), cy = py(pac.y);

    if (powerTimer > 0 && state === 'playing') {
      var gr = u * 0.95 + Math.sin(clock * 7) * u * 0.08;
      var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, gr);
      grad.addColorStop(0, 'rgba(255, 214, 90, 0.32)');
      grad.addColorStop(1, 'rgba(255, 214, 90, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, gr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    if (invuln > 0 && effects.shield <= 0) ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(clock * 16));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + u * 0.42, u * 0.34, u * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(cx, cy);
    ctx.scale(flip, 1);
    ctx.drawImage(img, -PAC_ANCHOR_X * box, -PAC_ANCHOR_Y * box, box, box);
    ctx.restore();

    if (state === 'playing' && effects.shield > 0) {
      var bubbleR = u * (1.02 + Math.sin(clock * 5) * 0.035);
      var fade = effects.shield < 2 ? (0.55 + 0.45 * Math.abs(Math.sin(clock * 10))) : 1;
      ctx.save();
      ctx.globalAlpha = fade;
      var bg = ctx.createRadialGradient(cx, cy, bubbleR * 0.35, cx, cy, bubbleR);
      bg.addColorStop(0, 'rgba(127, 220, 255, 0.04)');
      bg.addColorStop(0.72, 'rgba(127, 220, 255, 0.14)');
      bg.addColorStop(1, 'rgba(127, 220, 255, 0.02)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(cx, cy, bubbleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1.4, u * 0.075);
      ctx.strokeStyle = 'rgba(160, 232, 255, 0.85)';
      ctx.shadowColor = 'rgba(127, 220, 255, 0.8)';
      ctx.shadowBlur = u * 0.35;
      ctx.beginPath();
      ctx.arc(cx, cy, bubbleR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1, u * 0.045);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(cx, cy, bubbleR * 0.86, -Math.PI * 0.78, -Math.PI * 0.42);
      ctx.stroke();
      ctx.restore();
    }
  }

  function renderEffects() {
    var u = view.unit;
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px(p.x), py(p.y), u * p.size * (0.6 + 0.4 * a), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (var j = 0; j < floaters.length; j++) {
      var f = floaters[j];
      var t = Math.max(0, f.life / f.max);
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.font = '600 ' + (u * 0.52).toFixed(1) + 'px Unbounded, Onest, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2, u * 0.12);
      ctx.strokeStyle = 'rgba(5, 9, 14, 0.85)';
      ctx.strokeText(f.text, px(f.x), py(f.y));
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, px(f.x), py(f.y));
      ctx.restore();
    }
  }

  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function renderPowerMeter() {
    if (powerTimer <= 0 || state !== 'playing') return;
    var u = view.unit, w = view.w, h = view.h;
    var ratio = Math.max(0, Math.min(1, powerTimer / powerDuration));
    var pulse = 0.5 + 0.5 * Math.sin(clock * 9);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 214, 90, ' + (0.2 + 0.16 * pulse).toFixed(3) + ')';
    ctx.lineWidth = Math.max(2, u * 0.16);
    ctx.strokeRect(u * 0.1, u * 0.1, w - u * 0.2, h - u * 0.2);
    var bw = Math.min(w * 0.44, u * 12);
    var bh = Math.max(3, u * 0.13);
    var bx = (w - bw) / 2;
    var by = h - u * 0.34;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
    roundRect(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = powerTimer < 2.1 ? '#ffffff' : '#ffd86b';
    roundRect(ctx, bx, by, Math.min(bw, Math.max(bh, bw * ratio)), bh, bh / 2);
    ctx.fill();
    ctx.restore();
  }

  function renderEffectsHud() {
    if (state !== 'playing' && state !== 'ready' && state !== 'paused') return;
    var items = [];
    if (effects.turbo > 0) items.push({ label: 'турбо', time: effects.turbo, color: FX_COLOR.turbo });
    if (effects.shield > 0) items.push({ label: 'щит', time: effects.shield, color: FX_COLOR.shield });
    if (effects.double > 0) items.push({ label: '×2 очки', time: effects.double, color: FX_COLOR.double });
    if (effects.slow > 0) items.push({ label: 'дебаг', time: effects.slow, color: FX_COLOR.slow });
    if (!items.length) return;

    var u = view.unit;
    var fontPx = Math.max(9.5, u * 0.42);
    var pillH = Math.max(12, u * 0.62);
    var gap = Math.max(3, u * 0.2);
    ctx.save();
    ctx.font = '600 ' + fontPx.toFixed(1) + 'px Onest, Unbounded, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    var padX = Math.max(6, u * 0.22);
    var dotR = Math.max(2.2, fontPx * 0.22);
    var total = 0;
    for (var i = 0; i < items.length; i++) {
      var text = items[i].label + ' ' + Math.max(1, Math.ceil(items[i].time)) + 'с';
      items[i].text = text;
      items[i].w = padX * 2 + dotR * 2 + 6 + ctx.measureText(text).width;
      total += items[i].w;
    }
    total += gap * (items.length - 1);
    var maxW = view.w - u * 0.8;
    if (total > maxW && items.length > 1) {
      gap = Math.max(2, gap * 0.5);
      total = items.length * 0 + gap * (items.length - 1);
      for (var k = 0; k < items.length; k++) total += items[k].w;
    }
    var x = (view.w - total) / 2;
    var yCenter = view.oy + u * 0.5;
    for (var n = 0; n < items.length; n++) {
      var it = items[n];
      var y = yCenter - pillH / 2;
      roundRect(ctx, x, y, it.w, pillH, pillH / 2);
      ctx.fillStyle = 'rgba(7, 13, 21, 0.82)';
      ctx.fill();
      ctx.lineWidth = Math.max(1, u * 0.045);
      ctx.strokeStyle = hexA(it.color, 0.72);
      ctx.stroke();
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.arc(x + padX + dotR, yCenter, dotR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4f8ff';
      ctx.fillText(it.text, x + padX + dotR * 2 + 6, yCenter + 0.5);
      x += it.w + gap;
    }
    ctx.restore();
  }

  function renderReadyText() {
    if (state !== 'ready') return;
    var u = view.unit;
    var fontPx = Math.max(11, u * 0.78);
    ctx.save();
    ctx.font = '600 ' + fontPx.toFixed(1) + 'px Unbounded, Onest, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, u * 0.16);
    ctx.strokeStyle = 'rgba(5, 9, 14, 0.86)';
    ctx.strokeText('Готов?', px(L.HOUSE.centerX), py(17.1));
    ctx.fillStyle = '#ffd86b';
    ctx.fillText('Готов?', px(L.HOUSE.centerX), py(17.1));
    ctx.restore();
  }

  function render() {
    if (!view.w) return;
    var w = view.w, h = view.h;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var bg = ctx.createRadialGradient(w * 0.5, h * 0.36, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    bg.addColorStop(0, '#0d1826');
    bg.addColorStop(0.55, '#08111b');
    bg.addColorStop(1, '#04080d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (wallLayer) ctx.drawImage(wallLayer, 0, 0);
    if (dots.length) {
      renderFood();
      for (var i = 0; i < ghosts.length; i++) drawGhost(ghosts[i]);
      drawPac();
    }
    renderBonus();
    renderEffects();
    renderEffectsHud();
    renderReadyText();
    renderPowerMeter();
    if (flash > 0.01 && settings.fx) {
      ctx.fillStyle = 'rgba(255, 226, 150, ' + (flash * 0.16).toFixed(3) + ')';
      ctx.fillRect(0, 0, w, h);
    }
  }

  /* ── input ─────────────────────────────────────────────────────────────── */

  function steer(dir) {
    if (!pac) return;
    if (state === 'playing' || state === 'ready' || state === 'paused') {
      pac.want = dir;
      if (state === 'playing' && OPPOSITE[dir] === pac.dir && !pac.stopped) {
        pac.dir = dir;
        if (dir === 'left') pac.facing = -1;
        else if (dir === 'right') pac.facing = 1;
      }
    }
  }

  function primaryAction() {
    if (state === 'menu' || state === 'gameover') {
      if (state === 'menu' && appScreen !== 'menu') return;
      sfx.unlock();
      newGame();
    } else if (state === 'paused') {
      if (appScreen === 'pause' || !appScreen) togglePause();
    }
  }

  function openPanel(name) {
    appScreen = name;
    sfx.unlock();
    showOverlay(name === 'settings' ? settingsMarkup() : helpMarkup());
  }
  function backPanel() {
    if (state === 'paused') {
      appScreen = 'pause';
      showOverlay(pauseMarkup());
      syncHud();
    } else {
      appScreen = 'menu';
      showOverlay(menuMarkup());
    }
  }
  function setDifficulty(key) {
    if (!DIFFS[key] || settings.difficulty === key) return;
    settings.difficulty = key;
    saveSettings();
    showOverlay(appScreen === 'help' ? helpMarkup() : settingsMarkup());
  }
  function toggleFx() {
    settings.fx = !settings.fx;
    saveSettings();
    showOverlay(settingsMarkup());
  }

  function toggleSound() {
    sfx.setMuted(!sfx.muted);
    writeStore(STORAGE.muted, sfx.muted ? 1 : 0);
    syncSoundButton();
    if (appScreen === 'settings') showOverlay(settingsMarkup());
    if (!sfx.muted) {
      sfx.unlock();
      sfx.chomp();
    }
  }

  function bindInput() {
    window.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (orientationBlocked) return;
      var dir = DIRECTION_KEYS[e.code];
      if (dir) {
        e.preventDefault();
        steer(dir);
        return;
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (e.code === 'Escape' && (state === 'paused' || state === 'menu') && (appScreen === 'settings' || appScreen === 'help')) {
          e.preventDefault();
          backPanel();
          return;
        }
        if (state === 'playing' || state === 'ready' || state === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }
      if (e.code === 'KeyM') {
        toggleSound();
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        if (state === 'menu' && appScreen !== 'menu') return;
        if (state === 'paused' && appScreen !== 'pause' && appScreen) return;
        if (state === 'menu' || state === 'gameover' || state === 'paused') {
          if (e.target && e.target.closest && e.target.closest('a, button')) return;
          e.preventDefault();
          primaryAction();
        }
      }
    });

    ui.overlay.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      if (action === 'start' || action === 'restart' || action === 'pause-restart') {
        sfx.unlock();
        newGame();
      } else if (action === 'resume') {
        togglePause();
      } else if (action === 'close') {
        closeGame();
      } else if (action === 'menu') {
        goMenu();
      } else if (action === 'settings') {
        openPanel('settings');
      } else if (action === 'help') {
        openPanel('help');
      } else if (action === 'back-panel') {
        backPanel();
      } else if (action === 'set-diff') {
        setDifficulty(btn.getAttribute('data-diff'));
      } else if (action === 'toggle-sound') {
        toggleSound();
        showOverlay(appScreen === 'settings' ? settingsMarkup() : appScreen === 'help' ? helpMarkup() : appScreen === 'pause' ? pauseMarkup() : appScreen === 'menu' ? menuMarkup() : '');
      } else if (action === 'toggle-fx') {
        toggleFx();
      } else if (action === 'reset-best') {
        best = 0;
        writeStore(STORAGE.best, 0);
        syncHud();
        showOverlay(settingsMarkup());
      }
    });

    ui.sound.addEventListener('click', toggleSound);
    ui.pause.addEventListener('click', function () {
      sfx.unlock();
      togglePause();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && (state === 'playing' || state === 'ready')) togglePause();
    });

    // Analog-style joystick: press/drag on the base, the knob follows the thumb
    // (clamped to the ring) and the dominant axis picks one of four directions,
    // with a small dead zone around the centre. Pointer capture keeps tracking
    // the gesture even if the thumb slides outside the ring.
    var joystick = document.getElementById('joystick');
    var joyBase = document.getElementById('joystickBase') || (joystick && joystick.querySelector('.joystick__base'));
    var joyKnob = document.getElementById('joystickKnob') || (joystick && joystick.querySelector('.joystick__knob'));
    if (joystick && joyBase && joyKnob) {
      var joyPointer = null, joyDir = null;
      var setJoyKnob = function (dx, dy) {
        joyKnob.style.transform = 'translate(-50%, -50%) translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)';
      };
      var resetJoy = function () {
        joyDir = null;
        joyBase.classList.remove('is-active');
        setJoyKnob(0, 0);
      };
      var joyFromPoint = function (x, y) {
        var r = joyBase.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var maxR = Math.max(28, r.width * 0.29);
        var dead = Math.max(10, maxR * 0.26);
        var dx = x - cx, dy = y - cy;
        var len = Math.sqrt(dx * dx + dy * dy);
        if (len < dead) {
          joyDir = null;
          setJoyKnob(0, 0);
          joyBase.classList.remove('is-active');
          return;
        }
        if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
        joyBase.classList.add('is-active');
        setJoyKnob(dx, dy);
        var dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        if (dir !== joyDir) {
          joyDir = dir;
          sfx.unlock();
          steer(dir);
        }
      };
      var endJoy = function (e) {
        if (joyPointer === null) return;
        if (e && e.pointerId !== undefined && e.pointerId !== joyPointer) return;
        joyPointer = null;
        resetJoy();
        try {
          if (e && joyBase.hasPointerCapture && joyBase.hasPointerCapture(e.pointerId)) joyBase.releasePointerCapture(e.pointerId);
        } catch (err) {}
      };
      joyBase.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (joyPointer !== null) return;
        e.preventDefault();
        joyPointer = e.pointerId;
        joyBase.classList.add('is-active');
        try { joyBase.setPointerCapture(e.pointerId); } catch (err) {}
        joyFromPoint(e.clientX, e.clientY);
      });
      joyBase.addEventListener('pointermove', function (e) {
        if (joyPointer !== e.pointerId) return;
        e.preventDefault();
        joyFromPoint(e.clientX, e.clientY);
      });
      joyBase.addEventListener('pointerup', endJoy);
      joyBase.addEventListener('pointercancel', endJoy);
      joyBase.addEventListener('lostpointercapture', endJoy);
      joyBase.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }

    var sx = 0, sy = 0, tracking = false;
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      tracking = true;
      sx = e.clientX;
      sy = e.clientY;
    });
    canvas.addEventListener('pointerup', function (e) {
      if (!tracking) return;
      tracking = false;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
      if (Math.abs(dx) > Math.abs(dy)) steer(dx > 0 ? 'right' : 'left');
      else steer(dy > 0 ? 'down' : 'up');
    });
    canvas.addEventListener('pointercancel', function () { tracking = false; });

    window.addEventListener('resize', fitStage);
    if (window.ResizeObserver) new ResizeObserver(fitStage).observe(ui.stage);
  }

  /* ── assets & boot ─────────────────────────────────────────────────────── */

  function loadImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function tintSprite(img, color, filter) {
    if (!img) return null;
    var c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    var g = c.getContext('2d');
    try { g.filter = filter || 'none'; } catch (e) {}
    g.drawImage(img, 0, 0);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function preload() {
    var jobs = [];
    ['closed', 'half', 'open'].forEach(function (key) {
      jobs.push(loadImage('assets/vitaly/' + key + '.webp').then(function (img) { art.vitaly[key] = img; }));
    });
    Object.keys(GHOST_META).forEach(function (id) {
      jobs.push(loadImage('assets/enemies/' + GHOST_META[id].img).then(function (img) {
        art.ghosts[id] = img;
        art.tintBlue[id] = tintSprite(img, 'rgba(58, 126, 255, 0.46)', 'grayscale(1) brightness(1.52) contrast(1.09)');
        art.tintPale[id] = tintSprite(img, 'rgba(238, 245, 255, 0.62)', 'grayscale(1) brightness(1.45) contrast(1.05)');
        art.tintSlow[id] = tintSprite(img, 'rgba(126, 238, 200, 0.4)', 'grayscale(1) brightness(1.34) contrast(1.05)');
      }));
    });
    var foodIds = {};
    L.FOOD_ICONS.concat(L.POWER_ICONS, L.BONUS_ICONS).forEach(function (id) { foodIds[id] = true; });
    Object.keys(foodIds).forEach(function (id) {
      jobs.push(loadImage('assets/food/' + id + '.webp').then(function (img) { art.food[id] = img; }));
    });
    return Promise.all(jobs);
  }

  function frame(now) {
    if (!lastTime) lastTime = now;
    var dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    clock += dt;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  function exposeTestApi() {
    if (!TEST) return;
    window.__vitalyGame = {
      get state() { return state; },
      get needsRotate() { return orientationBlocked; },
      get rotateGateVisible() { var g = document.getElementById('rotateGate'); return !!g && g.classList.contains('is-on'); },
      get difficulty() { return settings.difficulty; },
      get runDifficulty() { return runDifficulty; },
      get fx() { return settings.fx; },
      get overlayScreen() { return appScreen; },
      get tuning() { var d = diff(); return { lives: d.lives, ghost: d.ghost, release: d.release, power: d.power }; },
      get score() { return score; },
      get lives() { return lives; },
      get level() { return level; },
      get remaining() { return remainingFood; },
      get totalFood() { return totalFood; },
      get mapId() { return activeMap ? activeMap.id : ''; },
      get mapName() { return activeMap ? activeMap.name : ''; },
      get power() { return powerTimer; },
      get bonus() { return bonus; },
      get effects() { return { turbo: effects.turbo, shield: effects.shield, double: effects.double, slow: effects.slow }; },
      get invuln() { return invuln; },
      get flash() { return flash; },
      get particleCount() { return particles.length; },
      get cellPx() { return view && view.w && ui.screen.clientWidth ? view.unit / (view.w / ui.screen.clientWidth) : 0; },
      get pac() { return pac ? { x: pac.x, y: pac.y, dir: pac.dir, want: pac.want, facing: pac.facing, frame: pac.chompFrame } : null; },
      get ghosts() {
        return ghosts.map(function (g) {
          return { id: g.id, x: g.x, y: g.y, state: g.state, frightened: g.frightened };
        });
      },
      get levelInfo() {
        var powerTiles = [];
        for (var y = 0; y < ROWS; y++) {
          for (var x = 0; x < COLS; x++) {
            if (dots[y][x] === 2) powerTiles.push({ x: x, y: y });
          }
        }
        return {
          mapId: activeMap ? activeMap.id : '',
          mapName: activeMap ? activeMap.name : '',
          maps: L.MAPS.map(function (m) { return m.id; }),
          totalFood: totalFood,
          powerTiles: powerTiles,
          bonus: { x: L.HOUSE.bonusX, y: L.HOUSE.bonusY },
          start: { x: L.START.x, y: L.START.y },
          cols: COLS,
          rows: ROWS
        };
      },
      teleport: function (x, y, dir) {
        if (!pac) return;
        pac.x = x;
        pac.y = y;
        pac.stopped = false;
        if (dir) {
          pac.dir = dir;
          pac.want = dir;
          if (dir === 'left') pac.facing = -1;
          else if (dir === 'right') pac.facing = 1;
        }
      },
      leaveOnlyFood: function (count) {
        var all = [];
        for (var y = 0; y < ROWS; y++) {
          for (var x = 0; x < COLS; x++) {
            if (dots[y][x]) all.push({ x: x, y: y, val: dots[y][x] });
          }
        }
        var keep = all.slice(-count);
        for (var yy = 0; yy < ROWS; yy++) {
          for (var xx = 0; xx < COLS; xx++) dots[yy][xx] = 0;
        }
        keep.forEach(function (c) { dots[c.y][c.x] = c.val; });
        remainingFood = keep.length;
        return keep;
      },
      eatAt: function (x, y) { eatAt(x, y); },
      setGhost: function (id, x, y, gstate) {
        var g = ghosts.filter(function (it) { return it.id === id; })[0];
        if (!g) return;
        g.x = x;
        g.y = y;
        g.state = gstate || 'normal';
        g.frightened = false;
        if (g.state === 'normal') g.dir = 'left';
      },
      setPower: function (seconds) {
        if (seconds <= 0) {
          powerTimer = 0;
          ghosts.forEach(function (g) { g.frightened = false; });
          return;
        }
        powerDuration = Math.max(seconds, 1);
        powerTimer = seconds;
        ghosts.forEach(function (g) { if (g.state !== 'eaten') g.frightened = true; });
      },
      setLives: function (n) { lives = n; syncHud(); },
      setEaten: function (n) { eatenFood = n; maybeSpawnBonus(); },
      grantEffect: function (name, seconds) { grantEffect(name, seconds); },
      clearEffects: function () { clearEffects(); },
      setDifficulty: function (key) {
        if (!DIFFS[key]) return false;
        settings.difficulty = key; saveSettings(); runDifficulty = settings.difficulty;
        return true;
      },
      setFx: function (v) { settings.fx = !!v; saveSettings(); return settings.fx; },
      openPanel: function (name) { openPanel(name === 'help' ? 'help' : 'settings'); },
      parkGhosts: function (seconds) {
        ghosts.forEach(function (g) {
          g.state = 'house';
          g.frightened = false;
          g.x = g.homeX;
          g.y = g.homeY;
          g.dir = 'up';
          g.respawn = 0;
          g.houseTimer = seconds || 999;
        });
      }
    };
  }

  function init() {
    if (EMBED) {
      document.documentElement.classList.add('is-embed');
      var back = document.querySelector('.back');
      if (back) {
        var backLabel = back.querySelector('.back__label');
        if (backLabel) backLabel.textContent = 'назад';
        back.setAttribute('aria-label', 'Назад');
        back.setAttribute('title', 'Назад');
        back.addEventListener('click', function (e) {
          e.preventDefault();
          closeGame();
        });
      }
    }
    best = readNumber(STORAGE.best, 0);
    loadSettings();
    sfx.setMuted(readFlag(STORAGE.muted) === '1');
    syncSoundButton();
    bindInput();
    if (window.initRotateGate) {
      rotateCtrl = window.initRotateGate({
        onChange: function (blocked) {
          orientationBlocked = blocked;
          if (blocked) {
            if (state === 'playing' || state === 'ready') {
              orientationResume = true;
              togglePause();
            }
          } else if (orientationResume) {
            orientationResume = false;
            if (state === 'paused') togglePause();
          }
        }
      });
    }
    exposeTestApi();
    state = 'loading';
    appScreen = 'loading';
    showOverlay(loadingMarkup());
    fitStage();
    requestAnimationFrame(frame);
    preload().then(function () { goMenu(); });
  }

  init();
})();
