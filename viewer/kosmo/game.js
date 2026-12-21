/* Космобаг — неоновая космобитва. Canvas 2D, без внешних библиотек. */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var TAU = Math.PI * 2;
  var LEVELS = window.KOSMO_LEVELS;
  var GROUND = window.KOSMO_GROUND || 636;
  var audio = window.KosmoAudio;

  var canvas = $('#game');
  var ctx = canvas.getContext('2d');
  var screenEl = $('#screen');
  var cabinetEl = $('#cabinet');
  var overlayEl = $('#overlay');
  var introEl = $('#intro'), introVideo = $('#introVideo'), introSkip = $('#introSkip');
  var powerbarEl = $('#powerbar');
  var upgradeBtn = $('#upgrade');
  var stickEl = $('#stick');
  var stickKnobEl = $('#stickKnob');
  var scoreEl = $('#score'), bestEl = $('#best'), levelEl = $('#level'), livesEl = $('#lives');
  var soundBtn = $('#sound'), pauseBtn = $('#pause'), backLink = $('#back');

  var W = 1280, H = 720, compact = false, DPR = 1;
  var oldW = 0;
  var uid = 1;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* ── Ассеты ───────────────────────────────────────────────────────────── */
  var SPR = {};
  ['ship', 'bug', 'glitch404', 'merge', 'leak', 'null', 'overflow', 'boss-core', 'boss-hydra', 'boss-nullbrain'].forEach(function (n) {
    var img = new Image();
    var o = { img: img, ok: false, w: 100, h: 100 };
    img.onload = function () { o.ok = true; o.w = img.naturalWidth; o.h = img.naturalHeight; };
    img.src = 'assets/sprites/' + n + '.png';
    SPR[n] = o;
  });
  var BG = {};
  ['volcano', 'megalith', 'ocean', 'core'].forEach(function (s) {
    var img = new Image();
    var o = { img: img, ok: false };
    img.onload = function () { o.ok = true; };
    img.src = 'assets/bg/' + s + '.webp';
    BG[s] = o;
  });

  var tintCache = new Map();
  function getTinted(sprKey, color) {
    var key = sprKey + '|' + color;
    if (tintCache.has(key)) return tintCache.get(key);
    var spr = SPR[sprKey];
    if (!spr || !spr.ok) return null;
    var c = document.createElement('canvas');
    c.width = spr.img.naturalWidth; c.height = spr.img.naturalHeight;
    var g = c.getContext('2d');
    g.drawImage(spr.img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    tintCache.set(key, c);
    return c;
  }

  /* ── Константы прокачки ───────────────────────────────────────────────── */
  var POWER_ICONS = [
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 6 4 6-4 6"/><path d="m10 6 4 6-4 6"/><path d="m16 6 4 6-4 6"/></svg>',
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c3.2 2.2 5 5.4 5 9.4l-2.6 1.8H9.6L7 11.4C7 7.4 8.8 4.2 12 2Z"/><path d="M9.6 13.2 7.6 18l4.4-1.6 4.4 1.6-2-4.8"/><circle cx="12" cy="8.6" r="1.5"/></svg>',
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h6"/><path d="M13 6h6"/><path d="M13 18h6"/><path d="m8 10 2 2-2 2"/><circle cx="19" cy="6" r="1.4" fill="currentColor"/><circle cx="19" cy="18" r="1.4" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20 20 4"/><path d="M9.5 20 20 9.5"/><path d="M4 14.5 14.5 4"/></svg>',
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M5.5 8.5h2.2l1.4-2h5.8l1.4 2h2.2v7h-2.2l-1.4 2H9.1l-1.4-2H5.5z"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 19 6v5.5c0 4.4-2.8 7.6-7 9.5-4.2-1.9-7-5.1-7-9.5V6l7-3Z"/><path d="m9 12 2.2 2.2L15.2 10"/></svg>',
  ];
  var POWER_META = [
    { id: 'speed', name: 'SPEED UP', title: 'Speed Up ×5 — скорость корабля' },
    { id: 'missile', name: 'MISSILE', title: 'Missile — ракеты вниз по земле' },
    { id: 'double', name: 'DOUBLE', title: 'Double — три луча веером' },
    { id: 'laser', name: 'LASER', title: 'Laser — пробивающий луч' },
    { id: 'option', name: 'OPTION', title: 'Option ×4 — дроны повторяют полёт и огонь' },
    { id: 'shield', name: 'SHIELD', title: 'Shield — щит на один удар' },
  ];

  var pwrEls = [];
  function buildPowerbar() {
    powerbarEl.innerHTML = POWER_META.map(function (m, i) {
      return '<button class="pwr-slot" type="button" data-slot="' + i + '" title="' + m.title + '" tabindex="0">' +
        '<span class="pwr-slot__icon">' + POWER_ICONS[i] + '</span>' +
        '<span class="pwr-slot__text"><span class="pwr-slot__name">' + m.name + '</span>' +
        '<span class="pwr-slot__sub" data-sub></span><span class="pwr-slot__pips" data-pips></span></span></button>';
    }).join('');
    pwrEls = Array.prototype.slice.call(powerbarEl.querySelectorAll('.pwr-slot'));
  }

  function updatePowerbar() {
    if (!pwrEls.length) return;
    var subs = [
      'ур. ' + speedLv + '/5',
      hasMissile ? 'готов' : 'по земле',
      hasDouble ? 'вкл' : (hasLaser ? 'заменён' : '3 луча'),
      hasLaser ? 'пробьёт' : (hasDouble ? 'заменён' : 'насквозь'),
      '×' + optionCount + '/4',
      shield > 0 ? 'заряд' : '1 удар',
    ];
    var owned = [speedLv > 0, hasMissile, hasDouble, hasLaser, optionCount > 0, shield > 0];
    for (var i = 0; i < pwrEls.length; i++) {
      var el = pwrEls[i];
      var active = powerIndex === i + 1;
      el.classList.toggle('is-active', active);
      el.classList.toggle('is-owned', owned[i] && !active);
      el.setAttribute('aria-pressed', active ? 'true' : 'false');
      var sub = el.querySelector('[data-sub]');
      if (sub) sub.textContent = subs[i];
      var pips = el.querySelector('[data-pips]');
      if (pips) {
        if (i === 0) {
          var h = '';
          for (var k = 0; k < 5; k++) h += '<i class="' + (k < speedLv ? 'on' : '') + '"></i>';
          pips.innerHTML = h;
        } else if (i === 4) {
          var h2 = '';
          for (var k2 = 0; k2 < 4; k2++) h2 += '<i class="' + (k2 < optionCount ? 'on' : '') + '"></i>';
          pips.innerHTML = h2;
        } else if (pips.innerHTML) pips.innerHTML = '';
      }
    }
    var ready = state === 'playing' && player.alive && powerIndex > 0;
    upgradeBtn.classList.toggle('is-ready', ready);
    upgradeBtn.disabled = !ready;
    var meta = powerIndex > 0 ? POWER_META[powerIndex - 1] : null;
    upgradeBtn.setAttribute('aria-label', ready ? 'Купить апгрейд: ' + meta.name : 'Апгрейд недоступен — собери капсулу');
  }

  powerbarEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.pwr-slot') : null;
    if (!btn) return;
    if (state !== 'playing') return;
    var i = Number(btn.getAttribute('data-slot'));
    if (powerIndex === i + 1) buyUpgrade();
    else if (audio) audio.deny();
  });

  /* ── Состояние ────────────────────────────────────────────────────────── */
  var state = 'menu';
  var levelIndex = 0;
  var level = LEVELS[0];
  var score = 0, best = 0, lives = 3;
  var powerIndex = 0, speedLv = 0, hasMissile = false, hasDouble = false, hasLaser = false, optionCount = 0, shield = 0;
  var stagePhase = 'scroll', stageElapsed = 0, warningT = 0, clearT = 0;
  var waveIdx = 0;
  var banner = null;
  var enemies = [], shots = [], ebullets = [], capsules = [], fx = [], popups = [], ambient = [];
  var boss = null;
  var keys = { up: false, down: false, left: false, right: false, fire: false };
  var drag = { active: false, id: null, sx: 0, sy: 0, jx: 0, jy: 0 };
  var touchSeen = false, isTouchUi = false;
  var godMode = false;
  var timeScale = 1;
  var hitsTaken = 0, deaths = 0;
  var time = 0, bgOff = 0, shake = 0, flash = 0, flashColor = '#ffffff';
  var lastLivesRendered = -1;
  var gameOverScheduled = false;
  var introActive = false, introPlayed = false;
  var orientationBlocked = false, rotateGate = null;

  var player = {
    x: 170, y: 360, vx: 0, vy: 0, alive: true, respawnT: 0, invuln: 1.5,
    fireCd: 0, missileCd: 0.4, trail: [], trailAcc: 0, tilt: 0, hitFlash: 0,
  };
  var trail = [];

  try { best = parseInt(localStorage.getItem('kosmobag-best') || '0', 10) || 0; } catch (e) { best = 0; }

  var DIFFS = {
    easy: { key: 'easy', label: 'Лёгкая', short: 'ЛЕГКО', lives: 4, bulletSpeed: 0.84, bossHp: 0.8, enemyBonus: -1, desc: '4 жизни, вражеские пули медленнее, боссы слабее.' },
    normal: { key: 'normal', label: 'Обычная', short: 'НОРМА', lives: 3, bulletSpeed: 1, bossHp: 1, enemyBonus: 0, desc: 'Классический баланс: 3 жизни, полная скорость пуль.' },
    hard: { key: 'hard', label: 'Сложная', short: 'ХАРД', lives: 2, bulletSpeed: 1.16, bossHp: 1.18, enemyBonus: 1, desc: '2 жизни, пули быстрее, враги и боссы крепче.' }
  };
  var settings = { difficulty: 'normal', fx: true };
  var runDifficulty = 'normal';
  var overlayKind = '';
  var KICON = {
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06-2.83 2.83-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21h-4v-.09A1.7 1.7 0 0 0 8.6 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H3v-4h.09A1.7 1.7 0 0 0 4.6 8.6a1.7 1.7 0 0 0-.34-1.87l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V3h4v.09A1.7 1.7 0 0 0 15.4 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.4 9c.14.37.35.7.6 1 .3.27.7.42 1.1.4H21v4h-.09a1.7 1.7 0 0 0-1.51.6Z"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.4 9.2a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.2-2.6 4"/><circle cx="12" cy="17.3" r=".8" fill="currentColor" stroke="none"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/></svg>'
  };
  function loadSettings() {
    try {
      var raw = localStorage.getItem('kosmobag-settings');
      if (raw) {
        var o = JSON.parse(raw);
        if (o && DIFFS[o.difficulty]) settings.difficulty = o.difficulty;
        if (o && typeof o.fx === 'boolean') settings.fx = o.fx;
      }
    } catch (e) {}
    runDifficulty = settings.difficulty;
  }
  function saveSettings() {
    try { localStorage.setItem('kosmobag-settings', JSON.stringify(settings)); } catch (e) {}
  }
  function diff() { return DIFFS[runDifficulty] || DIFFS.normal; }
  function diffCurrent() { return DIFFS[settings.difficulty] || DIFFS.normal; }
  function restartAudioForState() {
    if (!audio) return;
    if (state === 'playing' && level) audio.playMusic(stagePhase === 'boss' ? 'boss' : level.music);
  }

  // Размер кабинета по фактической высоте .stage (а не по 100dvh минус
  // угаданные отступы): в ландшафте экран 16:9 + полоса прокачки всегда
  // помещаются в видимую область, даже когда мобильный браузер показывает
  // адресную строку/панель вкладок. В портрете раскладку задаёт CSS.
  function fitCabinet() {
    if (cabinetEl) cabinetEl.style.width = '';
  }

  /* ── Размеры и адаптивная ширина мира ─────────────────────────────────── */
  function resize() {
    var rect = screenEl.getBoundingClientRect();
    var cssW = Math.max(1, rect.width), cssH = Math.max(1, rect.height);
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * DPR);
    canvas.height = Math.round(cssH * DPR);
    var aspect = cssW / cssH;
    var newW = clamp(Math.round(H * aspect), 330, 1920);
    oldW = W;
    W = newW;
    compact = W < 900;
    if (oldW && oldW !== W && state === 'playing') {
      var ratio = W / oldW;
      player.x = clamp(player.x * ratio, 24, W - 24);
      player.trail.forEach(function (p) { p.x *= ratio; });
      enemies.forEach(function (e) { e.x *= ratio; e.baseY = e.baseY; });
      ebullets.forEach(function (b) { b.x *= ratio; });
      capsules.forEach(function (c) { c.x *= ratio; });
      boss && resetBossTarget();
    } else if (!oldW) {
      // первый расчёт — ничего не масштабируем
    }
  }
  window.addEventListener('resize', function () { fitCabinet(); resize(); });

  function shipWidth() { return W >= 1100 ? 104 : W >= 800 ? 96 : 84; }
  function shipHeight() { return shipWidth() * 182 / 300; }
  function enemyScale() { return W < 800 ? 0.86 : 1; }
  function bossScaleVal() { return W >= 1100 ? 0.72 : W >= 800 ? 0.6 : W >= 500 ? 0.56 : 0.46; }
  function bossTargetX() { var off = W >= 1100 ? 195 : W >= 800 ? 170 : W >= 500 ? 130 : 108; return Math.max(60, W - off); }
  function startPos() {
    var sx = compact ? Math.max(44, Math.min(82, W * 0.18)) : 170;
    return { x: level.reverse ? W - (compact ? Math.max(44, Math.min(88, W * 0.22)) : 170) : sx, y: H * 0.5 };
  }
  function uiScale() { return compact ? clamp(W / 640, 0.62, 0.9) : 1; }

  /* ── HUD / DOM ────────────────────────────────────────────────────────── */
  function updateHud(force) {
    scoreEl.textContent = String(score);
    bestEl.textContent = String(best);
    levelEl.textContent = String(levelIndex + 1);
    if (force || lives !== lastLivesRendered) {
      lastLivesRendered = lives;
      var h = '';
      for (var i = 0; i < lives; i++) h += '<img src="assets/sprites/ship.png" alt="" draggable="false">';
      livesEl.innerHTML = h;
      livesEl.setAttribute('aria-label', 'Жизни: ' + lives);
    }
  }
  function updateSoundBtn() {
    var on = audio.isEnabled();
    soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    soundBtn.setAttribute('aria-label', on ? 'Выключить звук' : 'Включить звук');
    soundBtn.title = on ? 'Звук (M)' : 'Звук выключен (M)';
  }
  function updatePauseBtn() {
    pauseBtn.disabled = !(state === 'playing' || state === 'paused');
    pauseBtn.setAttribute('aria-label', state === 'paused' ? 'Продолжить' : 'Пауза');
    pauseBtn.title = state === 'paused' ? 'Продолжить (P)' : 'Пауза (P)';
    document.body.classList.toggle('is-paused', state === 'paused');
    document.body.classList.toggle('is-playing', state === 'playing');
  }
  function updateBest() {
    if (score > best) {
      best = score;
      try { localStorage.setItem('kosmobag-best', String(best)); } catch (e) {}
      bestEl.textContent = String(best);
      return true;
    }
    return false;
  }

  /* ── Оверлеи ──────────────────────────────────────────────────────────── */
  var MENU_KEYS = '' +
    '<span><kbd>WASD</kbd> / <kbd>←↑↓→</kbd> полёт</span>' +
    '<span><kbd>Space</kbd> огонь</span>' +
    '<span><kbd>E</kbd> / <kbd>Enter</kbd> апгрейд</span>' +
    '<span><kbd>P</kbd> пауза</span>' +
    '<span><kbd>M</kbd> звук</span>';

  function renderOverlay(kind) {
    if (!kind) {
      overlayKind = '';
      overlayEl.className = 'overlay';
      overlayEl.innerHTML = '';
      mountPowerbar(false);
      if (powerbarEl) powerbarEl.hidden = false;
      return;
    }
    overlayKind = kind;
    var menuLike = kind === 'menu' || kind === 'menu-settings' || kind === 'menu-help';
    overlayEl.className = 'overlay is-open ' + (menuLike ? 'overlay--menu' : 'overlay--dim');
    if (kind === 'menu') {
      var dCur = diffCurrent();
      overlayEl.innerHTML =
        '<div class="menu app-menu">' +
          '<div class="menu__copy">' +
            '<div class="app-menu__top"><span class="app-badge"><i></i>5 уровней · 4 сцены · 3 босса</span><span class="app-diff-pill">Сложность: <b>' + dCur.label + '</b></span></div>' +
            '<h1 class="menu__title">Космо<em>баг</em></h1>' +
            '<p class="menu__sub">легендарный шутер в новом исполнении</p>' +
            '<p class="menu__lead">Садись за штурвал: впереди пять уровней, четыре неоновые сцены и три босса. Сбивай баги, собирай капсулы и прокачивай оружие как в Gradius — и очисти прод от ядра всех ошибок.</p>' +
            '<div class="app-menu__actions">' +
              '<button class="btn btn--primary" type="button" data-action="start"><span class="btn__play" aria-hidden="true"></span><span>Начать игру</span></button>' +
              '<button class="btn btn--ghost" type="button" data-action="settings"><span class="btn__ico">' + KICON.gear + '</span><span>Настройки</span></button>' +
              '<button class="btn btn--ghost" type="button" data-action="help"><span class="btn__ico">' + KICON.help + '</span><span>Как играть</span></button>' +
            '</div>' +
            '<div class="menu__meta"><span>Рекорд <b>' + best + '</b></span><span>Жизни <b>' + dCur.lives + '</b></span></div>' +
            '<div class="menu__power" id="menuPowerMount"></div>' +
          '</div>' +
          '<div class="menu__hero">' +
            '<div class="menu__bubble">Давай отправим тебя в приключение по убийству багов!</div>' +
            '<img class="menu__ship" src="assets/sprites/ship.png" alt="Истребитель «Космобаг»" draggable="false">' +
          '</div>' +
        '</div>';
      mountPowerbar(true);
    } else if (kind === 'menu-settings' || kind === 'pause-settings') {
      overlayEl.innerHTML = settingsMarkup();
    } else if (kind === 'menu-help' || kind === 'pause-help') {
      overlayEl.innerHTML = helpMarkup();
    } else if (kind === 'pause') {
      overlayEl.innerHTML =
        '<div class="ov-card app-panel app-pause">' +
          '<div class="app-panel__head"><span class="app-badge"><i></i>пауза</span><span class="app-hint">уровень ' + (levelIndex + 1) + '</span></div>' +
          '<h2 class="ov-card__title">Передышка</h2>' +
          '<p class="ov-card__text">Очки: <b>' + score + '</b> · ' + level.title + '. Баги терпеливо ждут.</p>' +
          '<div class="ov-card__actions app-pause__actions">' +
            '<button class="btn btn--primary" type="button" data-action="resume">Продолжить</button>' +
            '<button class="btn btn--ghost" type="button" data-action="settings">Настройки</button>' +
            '<button class="btn btn--ghost" type="button" data-action="help">Как играть</button>' +
            '<button class="btn btn--ghost" type="button" data-action="restart">Заново</button>' +
            '<button class="btn btn--ghost" type="button" data-action="menu">В меню</button>' +
          '</div>' +
        '</div>';
    } else if (kind === 'gameover') {
      overlayEl.innerHTML =
        '<div class="ov-card app-panel">' +
          '<div class="ov-card__kicker">игра окончена</div>' +
          '<h2 class="ov-card__title is-pink">Баги победили</h2>' +
          '<p class="ov-card__text">Не в этот раз. Собери больше капсул и отомсти!</p>' +
          '<div class="ov-stats">' +
            '<div class="ov-stat"><span>Очки</span><b>' + score + '</b></div>' +
            '<div class="ov-stat"><span>Рекорд</span><b>' + best + '</b></div>' +
            '<div class="ov-stat"><span>Уровень</span><b>' + (levelIndex + 1) + '</b></div>' +
          '</div>' +
          '<div class="ov-card__actions app-over__actions">' +
            '<button class="btn btn--primary" type="button" data-action="restart">Ещё раз</button>' +
            '<button class="btn btn--ghost" type="button" data-action="menu">В меню</button>' +
          '</div>' +
        '</div>';
    } else if (kind === 'victory') {
      overlayEl.innerHTML =
        '<div class="ov-card app-panel">' +
          '<div class="ov-card__kicker">победа</div>' +
          '<h2 class="ov-card__title is-gold">Прод очищен!</h2>' +
          '<p class="ov-card__text">Null Brain повержен, все пять уровней пройдены! Прод очищен от багов.</p>' +
          '<div class="ov-stats">' +
            '<div class="ov-stat"><span>Очки</span><b>' + score + '</b></div>' +
            '<div class="ov-stat"><span>Рекорд</span><b>' + best + '</b></div>' +
            '<div class="ov-stat"><span>Жизни</span><b>' + lives + '</b></div>' +
          '</div>' +
          '<div class="ov-card__actions app-over__actions">' +
            '<button class="btn btn--primary" type="button" data-action="restart">Играть снова</button>' +
            '<button class="btn btn--ghost" type="button" data-action="menu">В меню</button>' +
          '</div>' +
        '</div>';
    }
    if (kind !== 'menu') mountPowerbar(false);
    powerbarEl.hidden = (kind === 'menu-settings' || kind === 'menu-help' || kind === 'pause-settings' || kind === 'pause-help');
  }

  function settingsMarkup() {
    var cur = settings.difficulty;
    var seg = Object.keys(DIFFS).map(function (k) {
      var d = DIFFS[k];
      return '<button type="button" class="seg-btn' + (cur === k ? ' is-on' : '') + '" data-action="set-diff" data-diff="' + k + '" aria-pressed="' + (cur === k ? 'true' : 'false') + '"><b>' + d.label + '</b><small>' + d.short + '</small></button>';
    }).join('');
    var on = audio ? audio.isEnabled() : true;
    return '<div class="ov-card app-panel app-settings">' +
      '<div class="app-panel__head"><span class="app-badge"><i></i>настройки</span><span class="app-hint">сохраняются автоматически</span></div>' +
      '<h2 class="ov-card__title app-panel__title">Настрой<em>ки</em></h2>' +
      '<div class="setting-block">' +
        '<div class="setting-head"><span class="setting-label">Сложность</span><span class="setting-value">' + DIFFS[cur].label + '</span></div>' +
        '<div class="seg" role="group" aria-label="Сложность">' + seg + '</div>' +
        '<p class="setting-desc">' + DIFFS[cur].desc + (state === 'paused' && cur !== runDifficulty ? ' Применится со следующей игры.' : '') + '</p>' +
      '</div>' +
      '<div class="setting-row"><div><span class="setting-label">Звук</span><small class="setting-sub">музыка и эффекты</small></div><button type="button" class="switch' + (on ? ' is-on' : '') + '" data-action="toggle-sound" aria-pressed="' + (on ? 'true' : 'false') + '"><i></i><b>' + (on ? 'вкл' : 'выкл') + '</b></button></div>' +
      '<div class="setting-row"><div><span class="setting-label">Эффекты</span><small class="setting-sub">тряска, искры и вспышки</small></div><button type="button" class="switch' + (settings.fx ? ' is-on' : '') + '" data-action="toggle-fx" aria-pressed="' + (settings.fx ? 'true' : 'false') + '"><i></i><b>' + (settings.fx ? 'вкл' : 'выкл') + '</b></button></div>' +
      '<div class="ov-card__actions app-panel__actions">' +
        '<button class="btn btn--primary" type="button" data-action="back-panel"><span>Готово</span></button>' +
        '<button class="btn btn--ghost btn--danger" type="button" data-action="reset-best"><span class="btn__ico">' + KICON.reset + '</span><span>Сбросить рекорд</span></button>' +
      '</div>' +
      '</div>';
  }

  function helpMarkup() {
    return '<div class="ov-card app-panel app-help">' +
      '<div class="app-panel__head"><span class="app-badge"><i></i>как играть</span><span class="app-hint">5 уровней · 3 босса</span></div>' +
      '<h2 class="ov-card__title app-panel__title">Правила <em>полёта</em></h2>' +
      '<div class="help-grid">' +
        '<div class="help-card"><b>Цель</b><p>Веди истребитель сквозь пять уровней, сбивай баги и снеси трёх боссов — Ядро, Гидру и Null Brain.</p></div>' +
        '<div class="help-card"><b>Управление</b><p>WASD или стрелки — полёт во все стороны. Space — огонь, E / Enter — купить подсвеченный апгрейд, P — пауза, M — звук.</p></div>' +
        '<div class="help-card"><b>Прокачка</b><p>Капсулы с красных носителей двигают подсветку: Speed Up ×5, Missile, Double, Laser, Option ×4, Shield.</p></div>' +
        '<div class="help-card"><b>Совет</b><p>Твои пули сбивают вражеские. Лазер пробивает навылет, Option-дроны повторяют полёт и огонь.</p></div>' +
      '</div>' +
      '<div class="ov-card__actions app-panel__actions"><button class="btn btn--primary" type="button" data-action="back-panel"><span>Понятно</span></button></div>' +
      '</div>';
  }

  function openPanel(which) {
    if (state === 'paused') renderOverlay(which === 'help' ? 'pause-help' : 'pause-settings');
    else renderOverlay(which === 'help' ? 'menu-help' : 'menu-settings');
  }
  function backPanel() {
    renderOverlay(state === 'paused' ? 'pause' : 'menu');
  }
  function setDifficulty(key) {
    if (!DIFFS[key] || settings.difficulty === key) return;
    settings.difficulty = key;
    saveSettings();
    renderOverlay(overlayKind);
    if (audio) audio.ensure();
  }
  function toggleFx() {
    settings.fx = !settings.fx;
    saveSettings();
    renderOverlay(overlayKind);
  }

  // В меню полоса прокачки живёт под кнопкой «Начать игру»; в бою возвращается под экран.
  function mountPowerbar(inMenu) {
    if (!powerbarEl) return;
    powerbarEl.hidden = false;
    if (inMenu) {
      var slot = document.getElementById('menuPowerMount');
      if (slot) {
        slot.appendChild(powerbarEl);
        powerbarEl.classList.add('powerbar--menu');
      }
      fitCabinet();
      resize();
      return;
    }
    powerbarEl.classList.remove('powerbar--menu');
    if (cabinetEl && powerbarEl.parentNode !== cabinetEl) cabinetEl.appendChild(powerbarEl);
    fitCabinet();
    resize();
  }

  overlayEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!btn) return;
    var act = btn.getAttribute('data-action');
    if (act === 'start' || act === 'restart') startGame();
    else if (act === 'resume') setPaused(false);
    else if (act === 'menu') goMenu();
    else if (act === 'settings') openPanel('settings');
    else if (act === 'help') openPanel('help');
    else if (act === 'back-panel') backPanel();
    else if (act === 'set-diff') setDifficulty(btn.getAttribute('data-diff'));
    else if (act === 'toggle-sound') { toggleSound(); renderOverlay(overlayKind); }
    else if (act === 'toggle-fx') toggleFx();
    else if (act === 'reset-best') {
      best = 0;
      try { localStorage.setItem('kosmobag-best', '0'); } catch (e) {}
      updateHud(); renderOverlay(overlayKind);
    }
  });

  /* ── Частицы и эффекты ────────────────────────────────────────────────── */
  function addFx(o) { if (fx.length < 650) fx.push(o); }
  function spawnRing(x, y, color, maxR, life) {
    addFx({ type: 'ring', x: x, y: y, r: 4, maxR: maxR || 70, life: life || 0.42, max: life || 0.42, color: color || '#ffd23f' });
  }
  function addSparks(x, y, n, color, speed, size) {
    if (!settings.fx) return;
    for (var i = 0; i < n; i++) {
      var a = rand(0, TAU), s = rand(0.3, 1) * (speed || 260);
      addFx({ type: 'spark', x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.25, 0.6), max: 0.6, size: size || rand(2, 4), color: color || '#ffd23f' });
    }
  }
  function addSmoke(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      addFx({ type: 'smoke', x: x + rand(-10, 10), y: y + rand(-10, 10), vx: rand(-35, 35), vy: rand(-45, -10), life: rand(0.5, 1), max: 1, size: rand(10, 24), color: color || 'rgba(140,150,190,' });
    }
  }
  function spawnExplosion(x, y, scale, palette) {
    scale = scale || 1;
    var cols = palette === 'player' ? ['#ff4f6d', '#ffd23f', '#ffffff'] : palette === 'gold' ? ['#ffd23f', '#ff9d2e', '#fff6b0'] : palette === 'cyan' ? ['#5df3ff', '#9be9ff', '#ffffff'] : palette === 'pink' ? ['#ff4fd8', '#ff9de8', '#ffd23f'] : ['#ffb347', '#ff6a3d', '#fff1a8'];
    var col = cols[0];
    spawnRing(x, y, col, 52 * scale, 0.4);
    addSparks(x, y, Math.round(12 * scale), cols[1 % cols.length], 300 * scale, 2.5 + scale);
    addSparks(x, y, Math.round(7 * scale), cols[0], 240 * scale, 2);
    if (palette !== 'player') addSparks(x, y, 4, '#ffffff', 200 * scale, 2);
    addSmoke(x, y, Math.round(3 * scale), 'rgba(120,130,170,');
    addFx({ type: 'flash', x: x, y: y, r: 34 * scale, life: 0.14, max: 0.14, color: cols[2] || '#fff' });
  }
  function addPopup(text, x, y, color, size) {
    if (popups.length > 24) popups.shift();
    popups.push({ text: text, x: clamp(x, 50, W - 50), y: clamp(y, 70, 600), life: 1.15, max: 1.15, color: color || '#ffffff', size: size || (compact ? 12 : 15) });
  }

  /* ── Капсулы и апгрейды ───────────────────────────────────────────────── */
  function collectCapsule(c) {
    score += 100;
    powerIndex = Math.min(6, powerIndex + 1);
    updateHud();
    updatePowerbar();
    if (audio) audio.capsule();
    spawnRing(c.x, c.y, '#ffd23f', 34, 0.3);
    addSparks(c.x, c.y, 6, '#ffd23f', 150, 2);
    addPopup('POWER UP', c.x, c.y - 24, '#ffd23f', compact ? 12 : 15);
  }

  function buyUpgrade() {
    if (state !== 'playing' || !player.alive) return false;
    if (powerIndex <= 0) { if (audio) audio.deny(); return false; }
    var slot = powerIndex - 1;
    var label = '', ok = true;
    if (slot === 0) {
      if (speedLv < 5) { speedLv++; label = 'SPEED UP ' + speedLv; }
      else { score += 500; label = 'MAX +500'; }
    } else if (slot === 1) {
      if (!hasMissile) { hasMissile = true; label = 'MISSILE'; }
      else { score += 500; label = '+500'; }
    } else if (slot === 2) {
      if (!hasDouble) { hasDouble = true; hasLaser = false; label = 'DOUBLE'; }
      else { score += 500; label = '+500'; }
    } else if (slot === 3) {
      if (!hasLaser) { hasLaser = true; hasDouble = false; label = 'LASER'; }
      else { score += 500; label = '+500'; }
    } else if (slot === 4) {
      if (optionCount < 4) { optionCount++; label = 'OPTION ×' + optionCount; }
      else { score += 500; label = '+500'; }
    } else if (slot === 5) {
      if (shield < 1) { shield = 1; label = 'SHIELD'; }
      else { score += 500; label = '+500'; }
    }
    powerIndex = 0;
    score += 100;
    player.fireCd = Math.min(player.fireCd, 0.05);
    updateHud();
    updatePowerbar();
    if (audio) audio.upgrade();
    spawnRing(player.x, player.y, '#ffd23f', 74, 0.5);
    addSparks(player.x, player.y, 12, '#ffd23f', 180, 2.5);
    addPopup(label, player.x, player.y - 52, '#ffd23f', compact ? 15 : 18);
    return ok;
  }

  function spawnCapsule(x, y) {
    capsules.push({
      x: x, y: clamp(y, 110, 580), vx: (level.reverse ? 1 : -1) * 78 + rand(-14, 14),
      vy: rand(-18, 14), t: 0, r: 17,
    });
  }
  function updateCapsules(dt) {
    for (var i = capsules.length - 1; i >= 0; i--) {
      var c = capsules[i];
      c.t += dt;
      if (player.alive) {
        var dx = player.x - c.x, dy = player.y - c.y;
        var d = Math.max(1, Math.hypot(dx, dy));
        if (c.t > 0.45) {
          // капсула сама догоняет корабль, чтобы её не приходилось ждать полэкрана
          var sp = Math.min(330, 95 + (c.t - 0.45) * 230);
          var k = Math.min(1, dt * 3.4);
          c.vx = lerp(c.vx, dx / d * sp, k);
          c.vy = lerp(c.vy, dy / d * sp, k);
        } else if (d < 190) {
          var pull = (1 - d / 190) * 900 * dt;
          c.vx += (dx / d) * pull;
          c.vy += (dy / d) * pull;
        }
        if (d < 36) {
          capsules.splice(i, 1);
          collectCapsule(c);
          continue;
        }
      }
      c.x += c.vx * dt;
      c.y += (c.vy + Math.sin(c.t * 3) * 20) * dt;
      c.vx *= (1 - 0.25 * dt);
      c.y = clamp(c.y, 90, 610);
      if (c.x < -80 || c.x > W + 80) capsules.splice(i, 1);
    }
  }

  /* ── Враги ────────────────────────────────────────────────────────────── */
  var ENEMY_DEFS = {
    bug: { spr: 'bug', hp: 1, r: 25, w: 66, h: 63, score: 100, speed: 155, amp: 40, fire: 2.5 },
    glitch404: { spr: 'glitch404', hp: 2, r: 28, w: 62, h: 64, score: 180, speed: 190, fire: 2.2 },
    merge: { spr: 'merge', hp: 3, r: 29, w: 64, h: 65, score: 300, speed: 115, fire: 2.1 },
    leak: { spr: 'leak', hp: 2, r: 27, w: 58, h: 64, score: 200, speed: 75, fire: 1.6 },
    null: { spr: 'null', hp: 2, r: 26, w: 56, h: 64, score: 250, speed: 205, amp: 95, fire: 2.9 },
    overflow: { spr: 'overflow', hp: 5, r: 31, w: 68, h: 66, score: 400, speed: 0, fire: 2.3 },
  };

  function spawnEnemy(spec) {
    var def = ENEMY_DEFS[spec.type];
    if (!def) return;
    var dir = level.reverse ? 1 : -1;
    var isGround = !!spec.ground;
    var y = spec.y;
    if (isGround) y = GROUND - 34 * enemyScale();
    var hpBase = def.hp + (levelIndex >= 3 ? 1 : 0) + diff().enemyBonus;
    var ehp = Math.max(1, hpBase);
    var e = {
      id: uid++, type: spec.type, x: isGround ? (level.reverse ? -64 : W + 64) : (level.reverse ? -74 : W + 74),
      y: y, baseY: y, t: 0, phase: rand(0, TAU), hp: ehp, maxHp: ehp,
      r: def.r * enemyScale(), score: def.score, carrier: !!spec.carrier && !isGround, ground: isGround,
      speed: spec.speed || def.speed, amp: spec.amp !== undefined ? spec.amp : (def.amp !== undefined ? def.amp : 40),
      fireCd: rand(0.7, 1.8), state: 'enter', hoverT: 2.6 + rand(0, 0.7), burst: 0, burstT: 0,
      hitFlash: 0, dead: false, dir: dir,
    };
    if (spec.type === 'glitch404') { e.targetX = level.reverse ? W * 0.32 : W * 0.69; e.y = y; e.baseY = y; }
    if (e.carrier) e.score = def.score + 150;
    enemies.push(e);
  }

  function aimAt(x, y, tx, ty, speed, angleOffset, color, r) {
    if (ebullets.length > 420) return;
    var a = Math.atan2(ty - y, tx - x) + (angleOffset || 0);
    var bs = diff().bulletSpeed;
    ebullets.push({ x: x, y: y, vx: Math.cos(a) * speed * bs, vy: Math.sin(a) * speed * bs, r: r || 7, life: 10, color: color || '#ff6aa8' });
  }
  function rawBullet(x, y, vx, vy, color, r) {
    if (ebullets.length > 420) return;
    var bs = diff().bulletSpeed;
    ebullets.push({ x: x, y: y, vx: vx * bs, vy: vy * bs, r: r || 7, life: 10, color: color || '#ff6aa8' });
  }

  function damageEnemy(e, dmg, px, py) {
    if (e.dead) return;
    e.hp -= dmg;
    e.hitFlash = 0.09;
    if (e.hp <= 0) {
      e.dead = true;
      score += e.score;
      updateHud();
      spawnExplosion(e.x, e.y, e.carrier ? 1.25 : 0.85, e.carrier ? 'gold' : 'orange');
      addPopup('+' + e.score, e.x, e.y - 22, e.carrier ? '#ffd23f' : '#ffffff', compact ? 11 : 14);
      if (e.carrier) spawnCapsule(e.x, e.y);
      if (audio) { audio.enemyDie(); if (e.carrier) audio.capsule(); }
      if (shake < 4) shake = 4;
    } else if (audio) audio.hit();
  }

  function updateEnemies(dt) {
    var px = player.x, py = player.y;
    for (var i = enemies.length - 1; i >= 0; i--) {
      var e = enemies[i];
      if (e.dead) { enemies.splice(i, 1); continue; }
      e.t += dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      var dir = e.dir;
      var speed = e.speed;
      if (e.type === 'bug') {
        e.x += dir * speed * dt;
        e.y = e.baseY + Math.sin(e.t * 3.1 + e.phase) * e.amp;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && e.x > 60 && e.x < W - 40 && player.alive) {
          e.fireCd = 2.3 + rand(0, 0.8);
          aimAt(e.x, e.y, px, py, 205, 0, '#ff6aa8', 6);
        }
      } else if (e.type === 'glitch404') {
        if (e.state === 'enter') {
          var d = e.targetX - e.x;
          var step = dir * speed * dt;
          if ((dir < 0 && e.x + step <= e.targetX) || (dir > 0 && e.x + step >= e.targetX)) { e.x = e.targetX; e.state = 'hover'; }
          else e.x += step;
          e.y = e.baseY + Math.sin(e.t * 2.2 + e.phase) * 26;
        } else if (e.state === 'hover') {
          e.hoverT -= dt;
          e.x = e.targetX + Math.sin(e.t * 1.8 + e.phase) * 26;
          e.y = e.baseY + Math.sin(e.t * 2.4 + e.phase) * 32;
          e.fireCd -= dt;
          if (e.burst > 0) {
            e.burstT -= dt;
            if (e.burstT <= 0) { e.burst--; e.burstT = 0.19; if (player.alive) aimAt(e.x - dir * 20, e.y, px, py, 245, 0, '#ffb347', 7); }
          } else if (e.fireCd <= 0 && player.alive) {
            e.fireCd = 2.4 + rand(0, 0.6); e.burst = 2; e.burstT = 0;
          }
          if (e.hoverT <= 0) { e.state = 'leave'; e.vyLeave = 55 * Math.sign(rand(-1, 1) || 1); }
        } else {
          e.x += dir * speed * 1.35 * dt;
          e.y += e.vyLeave * dt;
        }
        if (e.x < -110 || e.x > W + 110 || e.y < -90 || e.y > H + 90) { enemies.splice(i, 1); continue; }
      } else if (e.type === 'merge') {
        e.x += dir * speed * dt;
        e.y = e.baseY + Math.sin(e.t * 2.3 + e.phase) * 48;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && e.x > 40 && e.x < W - 20 && player.alive) {
          e.fireCd = 2.2 + rand(0, 0.5);
          var base = Math.atan2(py - e.y, px - e.x);
          [-0.24, 0, 0.24].forEach(function (off) {
            rawBullet(e.x - dir * 22, e.y, Math.cos(base + off) * 230, Math.sin(base + off) * 230, '#ff5ad8', 7);
          });
        }
      } else if (e.type === 'leak') {
        e.x += dir * speed * dt;
        e.y = e.baseY + Math.sin(e.t * 1.9 + e.phase) * 30 + Math.min(40, e.t * 9);
        e.fireCd -= dt;
        if (e.fireCd <= 0 && e.x > 20 && e.x < W - 10) {
          e.fireCd = 1.55 + rand(0, 0.4);
          rawBullet(e.x, e.y + 18, dir * 26, 185, '#8dff5a', 6);
        }
      } else if (e.type === 'null') {
        e.x += dir * speed * dt;
        e.y = e.baseY + Math.sin(e.t * 5.1 + e.phase) * e.amp;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && e.x > 30 && e.x < W - 30 && player.alive) {
          e.fireCd = 2.9 + rand(0, 0.6);
          aimAt(e.x, e.y, px, py, 245, 0, '#a48bff', 6);
        }
      } else if (e.type === 'overflow') {
        e.x += dir * level.scroll * 1.05 * dt;
        e.y = GROUND - 34 * enemyScale();
        e.fireCd -= dt;
        if (e.fireCd <= 0 && e.x > 30 && e.x < W - 30 && player.alive) {
          e.fireCd = 2.3 + rand(0, 0.5);
          var a0 = Math.atan2(py - e.y, px - e.x);
          [-0.16, 0.06].forEach(function (off, idx) {
            rawBullet(e.x - dir * 20, e.y - 8, Math.cos(a0 + off) * 228, Math.sin(a0 + off) * 228, '#ffb347', 7);
          });
        }
      }

      // границы
      if (!e.ground && e.type !== 'glitch404' && (e.x < -140 || e.x > W + 140)) { enemies.splice(i, 1); continue; }
      if (e.ground && (e.x < -110 || e.x > W + 110)) { enemies.splice(i, 1); continue; }

      // столкновение с игроком
      if (player.alive && player.invuln <= 0) {
        var pr = 15 * (shipWidth() / 104);
        if (dist2(e.x, e.y, player.x, player.y) < Math.pow(e.r + pr - 4, 2)) {
          damageEnemy(e, 999, e.x, e.y);
          hitPlayer(false);
          if (e.dead) { enemies.splice(i, 1); }
        }
      }
    }
  }

  /* ── Боссы ────────────────────────────────────────────────────────────── */
  function resetBossTarget() {
    if (!boss) return;
    boss.tx = bossTargetX();
    if (boss.state === 'active') boss.x = boss.tx;
  }

  function spawnBoss(type) {
    var sprKey = 'boss-' + type;
    var spr = SPR[sprKey];
    var sc = bossScaleVal();
    var iw = spr.ok ? spr.w : (type === 'core' ? 460 : type === 'hydra' ? 460 : 438);
    var ih = spr.ok ? spr.h : (type === 'core' ? 360 : type === 'hydra' ? 437 : 460);
    var bw = iw * sc, bh = ih * sc;
    var tx = bossTargetX();
    boss = {
      type: type, sprKey: sprKey, x: W + bw * 0.55 + 30, y: H * 0.5, tx: tx, ty: 345,
      w: bw, h: bh, scale: sc, t: 0, state: 'enter', hitFlash: 0, tFire: 0, tPattern: 0, tSpawn: 0,
      spiralAngle: 0, name: level.bossName || '', dieT: 0, explosionAcc: 0,
    };
    var bossMul = diff().bossHp;
    if (type === 'core') {
      var aHp = Math.max(12, Math.round(34 * bossMul)), cHp = Math.max(20, Math.round(62 * bossMul));
      boss.armor = aHp; boss.maxArmor = aHp; boss.coreHp = cHp; boss.maxCoreHp = cHp; boss.phase = 0; boss.enraged = false;
    } else if (type === 'hydra') {
      var hHp = Math.max(16, Math.round(40 * bossMul)), chHp = Math.max(30, Math.round(90 * bossMul));
      boss.phase = 1; boss.headL = { hp: hHp, maxHp: hHp, alive: true, fireCd: 1.2 };
      boss.headR = { hp: hHp, maxHp: hHp, alive: true, fireCd: 2.0 };
      boss.chest = { hp: chHp, maxHp: chHp, alive: false };
      boss.maxHp = hHp * 2 + chHp; boss.phaseT = 0;
    } else {
      var nHp = Math.max(60, Math.round(185 * bossMul));
      boss.maxHp = nHp; boss.hp = nHp; boss.phase = 1;
      boss.orbs = [];
      for (var i = 0; i < 4; i++) boss.orbs.push({ angle: i * Math.PI / 2, hp: 12, maxHp: 12, alive: true });
    }
    stagePhase = 'boss';
  }

  function bossParts() {
    // возвращает активные части с координатами и радиусами
    if (!boss) return [];
    var b = boss, parts = [];
    if (b.type === 'core') {
      var rr = Math.min(b.w, b.h) * 0.44;
      if (b.armor > 0) parts.push({ part: 'armor', x: b.x, y: b.y, r: rr, kind: 'armor' });
      else parts.push({ part: 'core', x: b.x, y: b.y, r: rr * 0.86, kind: 'core' });
    } else if (b.type === 'hydra') {
      if (b.phase === 1) {
        if (b.headL.alive) parts.push({ part: 'headL', x: b.x + (0.25 - 0.5) * b.w, y: b.y + (0.33 - 0.5) * b.h, r: Math.min(b.w, b.h) * 0.135, kind: 'head' });
        if (b.headR.alive) parts.push({ part: 'headR', x: b.x + (0.63 - 0.5) * b.w, y: b.y + (0.24 - 0.5) * b.h, r: Math.min(b.w, b.h) * 0.125, kind: 'head' });
      } else if (b.phase === 2) {
        parts.push({ part: 'chest', x: b.x + (0.56 - 0.5) * b.w, y: b.y + (0.72 - 0.5) * b.h, r: Math.min(b.w, b.h) * 0.215, kind: 'core' });
      }
    } else {
      var br = Math.min(b.w, b.h) * 0.205;
      parts.push({ part: 'brain', x: b.x, y: b.y + (0.22 - 0.5) * b.h, r: br, kind: 'core' });
    }
    return parts;
  }

  function damageBoss(part, dmg, px, py) {
    if (!boss || boss.state === 'dying') return;
    var b = boss;
    b.hitFlash = 0.07;
    var done = false;
    if (b.type === 'core') {
      if (part === 'armor') {
        b.armor = Math.max(0, b.armor - dmg);
        if (audio) audio.hit();
        if (b.armor <= 0) {
          b.phase = 1;
          spawnExplosion(b.x, b.y, 1.6, 'cyan');
          addPopup('ЯДРО ОТКРЫТО!', b.x, b.y - b.h * 0.35, '#5df3ff', compact ? 14 : 18);
          shake = Math.max(shake, 9);
          if (audio) audio.bigExplosion();
        }
      } else if (part === 'core') {
        b.coreHp = Math.max(0, b.coreHp - dmg);
        if (audio) audio.hit();
        if (b.coreHp <= 0) done = true;
      }
    } else if (b.type === 'hydra') {
      if (part === 'headL' || part === 'headR') {
        var hd = b[part];
        if (hd.alive) {
          hd.hp = Math.max(0, hd.hp - dmg);
          if (audio) audio.hit();
          if (hd.hp <= 0) {
            hd.alive = false;
            spawnExplosion(b.x + (part === 'headL' ? -0.25 : 0.13) * b.w, b.y - b.h * 0.2, 1.5, 'pink');
            addPopup(part === 'headL' ? 'ЛЕВАЯ ГОЛОВА СБИТА' : 'ПРАВАЯ ГОЛОВА СБИТА', b.x - b.w * 0.2, b.y - b.h * 0.4, '#ff8be8', compact ? 12 : 16);
            shake = Math.max(shake, 8);
          }
          if (!b.headL.alive && !b.headR.alive && b.phase === 1) {
            b.phase = 2; b.phaseT = 0.9; b.chest.alive = true; b.tFire = 0.6; b.tPattern = 0.9;
            addPopup('ЯДРО ГИДРЫ ОТКРЫТО!', b.x, b.y - b.h * 0.3, '#ffd23f', compact ? 14 : 18);
            spawnExplosion(b.x + b.w * 0.06, b.y + b.h * 0.22, 1.5, 'orange');
            if (audio) audio.bigExplosion();
          }
        }
      } else if (part === 'chest') {
        b.chest.hp = Math.max(0, b.chest.hp - dmg);
        if (audio) audio.hit();
        if (b.chest.hp <= 0) done = true;
      } else if (audio) audio.hit();
    } else {
      if (part === 'brain') {
        b.hp = Math.max(0, b.hp - dmg);
        if (audio) audio.hit();
        if (b.hp <= 0) done = true;
        else {
          var next = b.hp / b.maxHp > 0.66 ? 1 : b.hp / b.maxHp > 0.33 ? 2 : 3;
          if (next !== b.phase) {
            b.phase = next;
            spawnExplosion(b.x, b.y, 1.7, 'pink');
            addPopup(next === 2 ? 'ФАЗА 2 · ЩИТЫ' : 'ФАЗА 3 · ЯРОСТЬ', b.x, b.y - b.h * 0.35, '#ff8be8', compact ? 14 : 18);
            shake = Math.max(shake, 10);
            if (audio) audio.bigExplosion();
          }
        }
      } else if (audio) audio.hit();
    }
    if (done) startBossDeath();
  }

  function startBossDeath() {
    if (!boss || boss.state === 'dying') return;
    boss.state = 'dying';
    boss.dieT = 2.1;
    boss.explosionAcc = 0;
    ebullets.length = 0;
    if (levelIndex === 0 || levelIndex === 2) score += 5000;
    else score += 10000;
    updateHud();
    addPopup('+' + (levelIndex === 4 ? 10000 : 5000), boss.x, boss.y - 60, '#ffd23f', compact ? 16 : 20);
    if (audio) { audio.stopMusic(); audio.bossExplosion(); }
    shake = 18;
    flash = 0.5; flashColor = '#ffffff';
  }

  function updateBoss(dt) {
    if (!boss) return;
    var b = boss, px = player.x, py = player.y;
    b.t += dt;
    if (b.hitFlash > 0) b.hitFlash -= dt;

    if (b.state === 'dying') {
      b.dieT -= dt;
      b.explosionAcc += dt;
      shake = Math.max(shake, 8 + Math.random() * 8);
      if (b.explosionAcc > 0.1) {
        b.explosionAcc = 0;
        var ex = b.x + rand(-0.42, 0.42) * b.w, ey = b.y + rand(-0.42, 0.42) * b.h;
        spawnExplosion(ex, ey, rand(0.8, 1.5), Math.random() < 0.5 ? 'orange' : 'pink');
      }
      if (b.dieT <= 0) {
        spawnExplosion(b.x, b.y, 2.6, 'gold');
        spawnExplosion(b.x, b.y, 2.1, 'pink');
        if (audio) audio.bigExplosion();
        boss = null;
        if (levelIndex >= LEVELS.length - 1) victory();
        else beginClear('ЗОНА ОЧИЩЕНА', 'готовься к следующему уровню');
      }
      return;
    }

    if (b.state === 'enter') {
      b.x = Math.max(b.tx, b.x - 300 * dt);
      b.y = b.ty;
      if (b.x <= b.tx + 0.5) { b.x = b.tx; b.state = 'active'; }
      return;
    }

    // активная фаза
    if (b.type === 'core') {
      b.y = 350 + Math.sin(b.t * 0.7) * (compact ? 65 : 82);
      if (b.armor <= 0) {
        var enraged = b.coreHp <= b.maxCoreHp * 0.5;
        b.enraged = enraged;
        b.tFire -= dt;
        if (b.tFire <= 0) {
          b.tFire = enraged ? 1.25 : 1.65;
          if (player.alive) {
            var n = enraged ? 5 : 3;
            var base = Math.atan2(py - b.y, px - b.x);
            for (var i = 0; i < n; i++) rawBullet(b.x - b.w * 0.2, b.y, Math.cos(base + (i - (n - 1) / 2) * 0.2) * 245, Math.sin(base + (i - (n - 1) / 2) * 0.2) * 245, enraged ? '#ff5a6e' : '#5df3ff', 7);
          }
        }
        b.tPattern -= dt;
        if (b.tPattern <= 0) {
          b.tPattern = enraged ? 2.6 : 3.8;
          var cnt = enraged ? 8 : 6, off = b.t * 0.7;
          for (var k = 0; k < cnt; k++) {
            var a = off + k * TAU / cnt;
            rawBullet(b.x - b.w * 0.18, b.y, Math.cos(a) * 205, Math.sin(a) * 205, '#ff8be8', 7);
          }
        }
        b.tSpawn -= dt;
        if (b.tSpawn <= 0) {
          b.tSpawn = enraged ? 5 : 6.5;
          if (enemies.length < 4) spawnEnemy({ t: 0, type: 'bug', y: rand(120, 560), amp: 44, speed: 150 });
        }
      }
    } else if (b.type === 'hydra') {
      if (b.phase === 1) {
        b.y = 345 + Math.sin(b.t * 0.8) * (compact ? 46 : 58);
        ['headL', 'headR'].forEach(function (key) {
          var hd = b[key];
          if (!hd.alive) return;
          hd.fireCd -= dt;
          if (hd.fireCd <= 0 && player.alive) {
            hd.fireCd = key === 'headL' ? 1.9 : 1.45;
            var hx = b.x + ((key === 'headL' ? 0.25 : 0.63) - 0.5) * b.w;
            var hy = b.y + ((key === 'headL' ? 0.33 : 0.24) - 0.5) * b.h;
            var ang = Math.atan2(py - hy, px - hx);
            if (key === 'headL') {
              [-0.2, 0, 0.2].forEach(function (o) { rawBullet(hx - b.w * 0.1, hy, Math.cos(ang + o) * 235, Math.sin(ang + o) * 235, '#ffb347', 7); });
            } else {
              [-0.12, 0.12].forEach(function (o) { rawBullet(hx - b.w * 0.1, hy, Math.cos(ang + o) * 255, Math.sin(ang + o) * 255, '#ff5ad8', 7); });
            }
          }
        });
        // одинокая голова злится — стреляет чаще
        if (b.headL.alive !== b.headR.alive) {
          var aliveKey = b.headL.alive ? 'headL' : 'headR';
          if (b[aliveKey].fireCd > 0.65) b[aliveKey].fireCd = 0.6;
        }
      } else if (b.phase === 2) {
        b.phaseT -= dt;
        if (b.phaseT > 0) return;
        b.y = 345 + Math.sin(b.t * 1.05) * (compact ? 56 : 72);
        b.tFire -= dt;
        if (b.tFire <= 0 && player.alive) {
          b.tFire = 1.5;
          var cx = b.x + (0.56 - 0.5) * b.w, cy = b.y + (0.73 - 0.5) * b.h;
          var a1 = Math.atan2(py - cy, px - cx);
          for (var j = -2; j <= 2; j++) rawBullet(cx - b.w * 0.08, cy, Math.cos(a1 + j * 0.19) * 240, Math.sin(a1 + j * 0.19) * 240, '#ff5a6e', 7);
        }
        b.tPattern -= dt;
        if (b.tPattern <= 0) {
          b.tPattern = 2.15;
          var c2 = 10, off2 = b.t;
          var cxx = b.x + (0.56 - 0.5) * b.w, cyy = b.y + (0.73 - 0.5) * b.h;
          for (var q = 0; q < c2; q++) {
            var aa = off2 + q * TAU / c2;
            rawBullet(cxx, cyy, Math.cos(aa) * 190, Math.sin(aa) * 190, '#ff8be8', 7);
          }
        }
        b.tSpawn -= dt;
        if (b.tSpawn <= 0) {
          b.tSpawn = 4.2;
          if (enemies.length < 3) spawnEnemy({ t: 0, type: 'leak', y: rand(140, 520) });
        }
      }
    } else if (b.type === 'nullbrain') {
      b.y = 345 + Math.sin(b.t * 0.7) * (compact ? 44 : 58);
      var brainX = b.x, brainY = b.y + (0.22 - 0.5) * b.h;
      if (b.phase >= 2) {
        // орбитальные щиты
        for (var oi = 0; oi < b.orbs.length; oi++) b.orbs[oi].angle += dt * (b.phase === 3 ? 1.35 : 0.95);
      }
      if (b.phase === 1) {
        b.tFire -= dt;
        if (b.tFire <= 0 && player.alive) {
          b.tFire = 1.55;
          var a2 = Math.atan2(py - brainY, px - brainX);
          for (var m = -1; m <= 1; m++) rawBullet(brainX, brainY, Math.cos(a2 + m * 0.21) * 245, Math.sin(a2 + m * 0.21) * 245, '#ff5ad8', 7);
        }
        b.tSpawn -= dt;
        if (b.tSpawn <= 0) {
          b.tSpawn = 4.8;
          if (enemies.length < 4) spawnEnemy({ t: 0, type: 'glitch404', y: rand(150, 520) });
        }
      } else if (b.phase === 2) {
        b.tPattern -= dt;
        if (b.tPattern <= 0) {
          b.tPattern = 0.15;
          b.spiralAngle += 0.3;
          for (var s = 0; s < 2; s++) {
            var sa = b.spiralAngle + s * Math.PI;
            rawBullet(brainX, brainY, Math.cos(sa) * 185, Math.sin(sa) * 185, s === 0 ? '#ff5ad8' : '#a48bff', 7);
          }
        }
        b.tFire -= dt;
        if (b.tFire <= 0 && player.alive) {
          b.tFire = 2.2;
          var a3 = Math.atan2(py - brainY, px - brainX);
          for (var m2 = -2; m2 <= 2; m2++) rawBullet(brainX, brainY, Math.cos(a3 + m2 * 0.17) * 235, Math.sin(a3 + m2 * 0.17) * 235, '#ffb347', 6);
        }
      } else {
        b.tPattern -= dt;
        if (b.tPattern <= 0) {
          b.tPattern = 0.115;
          b.spiralAngle += 0.24;
          for (var s2 = 0; s2 < 3; s2++) {
            var sb = b.spiralAngle + s2 * TAU / 3;
            rawBullet(brainX, brainY, Math.cos(sb) * 198, Math.sin(sb) * 198, s2 === 0 ? '#ff4f6d' : '#ff5ad8', 7);
          }
        }
        b.tFire -= dt;
        if (b.tFire <= 0 && player.alive) {
          b.tFire = 1.9;
          var a4 = Math.atan2(py - brainY, px - brainX);
          for (var m3 = -2; m3 <= 2; m3++) rawBullet(brainX, brainY, Math.cos(a4 + m3 * 0.16) * 250, Math.sin(a4 + m3 * 0.16) * 250, '#ffb347', 7);
        }
        b.tSpawn -= dt;
        if (b.tSpawn <= 0) {
          b.tSpawn = 6.0;
          if (enemies.length < 3) spawnEnemy({ t: 0, type: 'null', y: rand(150, 520), amp: 90, speed: 210 });
        }
      }
    }
  }

  /* ── Игрок и стрельба ─────────────────────────────────────────────────── */
  function getOptionsPositions() {
    var res = [];
    if (!player.trail.length) return res;
    for (var i = 0; i < optionCount; i++) {
      var idx = Math.min(player.trail.length - 1, (i + 1) * 8);
      var p = player.trail[idx];
      res.push({ x: p.x, y: p.y });
    }
    return res;
  }

  function spawnShot(x, y, vx, vy, type, damage, pierce, angle) {
    shots.push({
      x: x, y: y, px: x, py: y, vx: vx, vy: vy, type: type, damage: damage,
      pierce: !!pierce, hit: pierce ? new Set() : null, r: type === 'laser' ? 9 : type === 'double' ? 7 : 6,
      life: 2.6, angle: angle || 0,
    });
  }

  function fireWeapons() {
    var dir = level.reverse ? -1 : 1;
    var sources = [{ x: player.x, y: player.y }].concat(getOptionsPositions());
    var i;
    if (hasLaser) {
      for (i = 0; i < sources.length; i++) {
        spawnShot(sources[i].x + dir * 34, sources[i].y, dir * 1350, 0, 'laser', 2, true, 0);
      }
      player.fireCd = 0.22;
      if (audio) audio.laser();
    } else if (hasDouble) {
      for (i = 0; i < sources.length; i++) {
        var sx = sources[i].x + dir * 30, sy = sources[i].y;
        spawnShot(sx, sy, dir * 880, 0, 'double', 1, false, 0);
        spawnShot(sx, sy, dir * 860, -300, 'double', 1, false, -0.33);
        spawnShot(sx, sy, dir * 860, 300, 'double', 1, false, 0.33);
      }
      player.fireCd = 0.18;
      if (audio) audio.shoot();
    } else {
      for (i = 0; i < sources.length; i++) {
        spawnShot(sources[i].x + dir * 32, sources[i].y, dir * 950, 0, 'plasma', 1, false, 0);
      }
      player.fireCd = 0.16;
      if (audio) audio.shoot();
    }
  }

  function fireMissile() {
    var dir = level.reverse ? -1 : 1;
    shots.push({
      x: player.x - dir * 8, y: player.y + 12, px: player.x, py: player.y + 12,
      vx: dir * 280, vy: 150, type: 'missile', damage: 2, pierce: false, hit: null, r: 9, life: 3.2, grav: 430, angle: 0,
    });
    player.missileCd = 0.72;
    if (audio) audio.missile();
  }

  function respawnPlayer() {
    var p = startPos();
    player.x = p.x; player.y = p.y; player.vx = 0; player.vy = 0;
    player.alive = true; player.respawnT = 0; player.invuln = 2.6; player.fireCd = 0.2; player.missileCd = 0.5;
    player.trail = [{ x: p.x, y: p.y }]; player.trailAcc = 0; player.tilt = 0; player.hitFlash = 0;
    updatePowerbar();
  }

  function hitPlayer(force) {
    if (state !== 'playing' || godMode) return false;
    if (!player.alive) return false;
    if (!force && player.invuln > 0) return false;
    if (shield > 0) {
      shield = 0;
      player.invuln = Math.max(player.invuln, 1.1);
      if (audio) audio.shieldHit();
      spawnRing(player.x, player.y, '#5df3ff', 82, 0.45);
      addSparks(player.x, player.y, 14, '#5df3ff', 260, 2.5);
      addPopup('ЩИТ СНЯТ', player.x, player.y - 48, '#5df3ff', compact ? 12 : 15);
      shake = Math.max(shake, 7);
      updatePowerbar();
      return true;
    }
    lives--;
    hitsTaken++;
    if (lives <= 0) deaths++;
    shield = 0;
    optionCount = 0;
    player.alive = false;
    player.respawnT = 1.3;
    player.invuln = 0;
    spawnExplosion(player.x, player.y, 1.75, 'player');
    spawnExplosion(player.x + rand(-20, 20), player.y + rand(-14, 14), 1.1, 'orange');
    if (audio) { audio.playerHit(); audio.bigExplosion(); }
    shake = 15;
    flash = 0.55; flashColor = '#ff5a7a';
    updateHud();
    updatePowerbar();
    if (lives <= 0) gameOverScheduled = true;
    return true;
  }

  function updatePlayer(dt) {
    if (player.hitFlash > 0) player.hitFlash -= dt;
    if (!player.alive) {
      player.respawnT -= dt;
      if (player.respawnT <= 0) {
        if (lives > 0) respawnPlayer();
        else gameOver();
      }
      return;
    }
    var dx = 0, dy = 0;
    var usingDrag = drag.active && (Math.abs(drag.jx) > 0.12 || Math.abs(drag.jy) > 0.12);
    if (usingDrag) {
      dx = drag.jx; dy = drag.jy;
      if (Math.hypot(dx, dy) > 1) { var l = Math.hypot(dx, dy); dx /= l; dy /= l; }
    } else {
      if (keys.left) dx -= 1;
      if (keys.right) dx += 1;
      if (keys.up) dy -= 1;
      if (keys.down) dy += 1;
      if (dx && dy) { dx *= 0.7071; dy *= 0.7071; }
    }
    var speed = 300 + speedLv * 36;
    player.vx = dx * speed;
    player.vy = dy * speed;
    player.x = clamp(player.x + player.vx * dt, 24, W - 24);
    player.y = clamp(player.y + player.vy * dt, 86, GROUND - 34);
    player.tilt = lerp(player.tilt, dy * 0.16, Math.min(1, dt * 12));
    player.trailAcc += dt;
    if (player.trailAcc > 0.022) {
      player.trailAcc = 0;
      player.trail.unshift({ x: player.x, y: player.y });
      if (player.trail.length > 80) player.trail.length = 80;
    }
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (player.fireCd > 0) player.fireCd -= dt;
    if (player.missileCd > 0) player.missileCd -= dt;
    var autoFire = isTouchUi || touchSeen || compact;
    if (player.fireCd <= 0 && (keys.fire || autoFire || usingDrag)) fireWeapons();
    if (hasMissile && player.missileCd <= 0) fireMissile();
  }

  /* ── Пули, столкновения ───────────────────────────────────────────────── */
  function explodeMissile(s) {
    spawnExplosion(s.x, s.y, 1.1, 'gold');
    if (audio) audio.enemyDie();
    var R = 78;
    for (var i = enemies.length - 1; i >= 0; i--) {
      var e = enemies[i];
      if (e && !e.dead && dist2(e.x, e.y, s.x, s.y) < Math.pow(R + e.r, 2)) damageEnemy(e, 2, e.x, e.y);
    }
    // взрыв ракеты также сбивает вражеские пули рядом
    var cleared = false;
    for (var bi = ebullets.length - 1; bi >= 0; bi--) {
      var eb = ebullets[bi];
      if (dist2(eb.x, eb.y, s.x, s.y) < Math.pow(R + eb.r, 2)) {
        ebullets.splice(bi, 1);
        score += 5;
        cleared = true;
        spawnRing(eb.x, eb.y, '#ffd23f', 15, 0.16);
      }
    }
    if (cleared) updateHud();
    if (boss && boss.state !== 'dying') {
      var parts = bossParts();
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j];
        if (dist2(p.x, p.y, s.x, s.y) < Math.pow(R + p.r, 2)) { damageBoss(p.part, 2, s.x, s.y); break; }
      }
    }
    shake = Math.max(shake, 4);
  }

  function shotHitsBoss(s) {
    if (!boss || boss.state === 'enter' || boss.state === 'dying') return false;
    var parts = bossParts();
    var consumed = false;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (s.pierce && s.hit.has('boss:' + p.part)) continue;
      if (dist2(s.x, s.y, p.x, p.y) < Math.pow(p.r + s.r, 2)) {
        damageBoss(p.part, s.damage, s.x, s.y);
        addSparks(s.x, s.y, 3, '#ffe98a', 120, 2);
        if (s.pierce) { s.hit.add('boss:' + p.part); continue; }
        consumed = true;
        break;
      }
    }
    // щиты Null Brain
    if (boss && boss.type === 'nullbrain' && boss.phase >= 2 && !consumed) {
      for (var oi = 0; oi < boss.orbs.length; oi++) {
        var orb = boss.orbs[oi];
        if (!orb.alive) continue;
        var ox = boss.x + Math.cos(orb.angle) * Math.min(boss.w, boss.h) * 0.48;
        var oy = boss.y + Math.sin(orb.angle) * Math.min(boss.w, boss.h) * 0.48;
        if (dist2(s.x, s.y, ox, oy) < Math.pow(19 + s.r, 2)) {
          orb.hp -= s.damage;
          spawnSparksAt(s.x, s.y);
          if (orb.hp <= 0) {
            orb.alive = false;
            spawnExplosion(ox, oy, 0.9, 'cyan');
            if (audio) audio.enemyDie();
          } else if (audio) audio.hit();
          if (s.pierce) { s.hit.add('orb:' + oi); continue; }
          return true;
        }
      }
    }
    return consumed;
  }
  function spawnSparksAt(x, y) { addSparks(x, y, 3, '#ffe98a', 110, 2); }

  function updateShots(dt) {
    for (var i = shots.length - 1; i >= 0; i--) {
      var s = shots[i];
      s.px = s.x; s.py = s.y;
      if (s.type === 'missile') {
        s.vy += s.grav * dt;
        s.x += s.vx * dt; s.y += s.vy * dt;
        s.life -= dt;
        if (Math.random() < 0.5) addFx({ type: 'smoke', x: s.x, y: s.y, vx: rand(-15, 15), vy: rand(-20, 10), life: 0.35, max: 0.35, size: rand(4, 8), color: 'rgba(255,170,90,' });
        if (s.y >= GROUND - 8 || s.life <= 0 || s.x < -60 || s.x > W + 60) { explodeMissile(s); shots.splice(i, 1); continue; }
        var hitM = false;
        for (var ei = enemies.length - 1; ei >= 0; ei--) {
          var em = enemies[ei];
          if (em && !em.dead && dist2(em.x, em.y, s.x, s.y) < Math.pow(em.r + 12, 2)) { hitM = true; break; }
        }
        if (!hitM && boss && boss.state !== 'dying') {
          var partsM = bossParts();
          for (var pi = 0; pi < partsM.length; pi++) if (dist2(partsM[pi].x, partsM[pi].y, s.x, s.y) < Math.pow(partsM[pi].r + 10, 2)) { hitM = true; break; }
        }
        if (hitM) { explodeMissile(s); shots.splice(i, 1); continue; }
        continue;
      }
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0 || s.x < -80 || s.x > W + 80 || s.y < -60 || s.y > H + 60) { shots.splice(i, 1); continue; }
      // сегментная проверка по двум точкам
      var midX = (s.x + s.px) / 2, midY = (s.y + s.py) / 2;
      // выстрелы игрока сбивают пули соперников (лазер пробивает навылет)
      var ebHit = false, ebAny = false;
      for (var bi = ebullets.length - 1; bi >= 0; bi--) {
        var eb = ebullets[bi];
        var ersum = eb.r + s.r + 2;
        if (dist2(s.x, s.y, eb.x, eb.y) < ersum * ersum || dist2(midX, midY, eb.x, eb.y) < ersum * ersum) {
          ebullets.splice(bi, 1);
          score += 5;
          ebAny = true;
          spawnRing(eb.x, eb.y, '#9be9ff', 16, 0.18);
          addSparks(eb.x, eb.y, 3, '#9be9ff', 130, 2);
          if (!s.pierce) { ebHit = true; break; }
        }
      }
      if (ebAny) updateHud();
      if (ebHit) { shots.splice(i, 1); continue; }
      var killed = false;
      for (var j = enemies.length - 1; j >= 0 && !killed; j--) {
        var e = enemies[j];
        if (!e || e.dead) continue;
        if (s.pierce && s.hit.has(e.id)) continue;
        var rr = e.r + s.r;
        if (dist2(s.x, s.y, e.x, e.y) < rr * rr || dist2(midX, midY, e.x, e.y) < rr * rr) {
          if (s.pierce) { s.hit.add(e.id); damageEnemy(e, s.damage, s.x, s.y); addSparks(s.x, s.y, 3, '#9be9ff', 130, 2); }
          else { damageEnemy(e, s.damage, s.x, s.y); addSparks(s.x, s.y, 4, '#9be9ff', 140, 2); killed = true; }
        }
      }
      if (killed) { shots.splice(i, 1); continue; }
      // босс
      var prev = { x: s.x, y: s.y };
      var consumed = false;
      if (boss && boss.state !== 'dying' && boss.state !== 'enter') {
        consumed = shotHitsBoss({ x: s.x, y: s.y, r: s.r, damage: s.damage, pierce: s.pierce, hit: s.hit || new Set() });
        if (!consumed && s.pierce) {
          // у луча проверяем ещё среднюю точку
          consumed = shotHitsBoss({ x: midX, y: midY, r: s.r, damage: s.damage, pierce: s.pierce, hit: s.hit || new Set() });
        }
      }
      if (consumed) { shots.splice(i, 1); continue; }
    }
  }

  function updateEbullets(dt) {
    var pr = 12 * (shipWidth() / 104);
    for (var i = ebullets.length - 1; i >= 0; i--) {
      var b = ebullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0 || b.x < -60 || b.x > W + 60 || b.y < -60 || b.y > H + 60) { ebullets.splice(i, 1); continue; }
      if (player.alive && player.invuln <= 0 && dist2(b.x, b.y, player.x, player.y) < Math.pow(b.r + pr, 2)) {
        ebullets.splice(i, 1);
        hitPlayer(false);
      }
    }
  }

  function updateFx(dt) {
    for (var i = fx.length - 1; i >= 0; i--) {
      var f = fx[i];
      f.life -= dt;
      if (f.life <= 0) { fx.splice(i, 1); continue; }
      if (f.type === 'spark') { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= (1 - 2.2 * dt); f.vy *= (1 - 2.2 * dt); }
      else if (f.type === 'smoke') { f.x += f.vx * dt; f.y += f.vy * dt; f.size += 18 * dt; }
      else if (f.type === 'ring') { f.r = lerp(4, f.maxR, 1 - Math.pow(f.life / f.max, 2)); }
    }
    for (var j = popups.length - 1; j >= 0; j--) {
      var p = popups[j];
      p.life -= dt; p.y -= 34 * dt;
      if (p.life <= 0) popups.splice(j, 1);
    }
    if (!settings.fx) { shake = 0; flash = 0; }
    if (shake > 0) shake = Math.max(0, shake - 52 * dt);
    if (flash > 0) flash = Math.max(0, flash - 2.4 * dt);
  }

  function updateAmbient(dt) {
    var scene = level.scene;
    if (ambient.length < 32) {
      ambient.push({
        x: rand(0, W), y: rand(80, 640), vx: 0, vy: 0, size: rand(1.5, 4), phase: rand(0, TAU),
        scene: scene, life: rand(0.6, 1), max: 1, color: scene === 'volcano' ? '#ff9a4a' : scene === 'megalith' ? '#7ef7ff' : scene === 'ocean' ? '#a8f4ff' : '#ff6de0',
      });
      var a = ambient[ambient.length - 1];
      if (scene === 'volcano') { a.vy = rand(-65, -22); a.vx = rand(-90, -20); a.kind = 'ember'; }
      else if (scene === 'megalith') { a.vy = rand(-14, 14); a.vx = rand(-55, -10); a.kind = 'rune'; }
      else if (scene === 'ocean') { a.vy = rand(-70, -30); a.vx = rand(-55, -10); a.kind = 'bubble'; }
      else { a.vy = rand(-22, 22); a.vx = rand(-130, -60); a.kind = 'spark'; }
    }
    var scrollMul = state === 'menu' ? 0.3 : (stagePhase === 'boss' || stagePhase === 'warning' ? 0.35 : 1);
    for (var i = ambient.length - 1; i >= 0; i--) {
      var p = ambient[i];
      p.life -= dt * 0.28;
      p.x += (p.vx + (level.reverse ? 1 : -1) * level.scroll * 0.35 * scrollMul) * dt;
      p.y += (p.vy + Math.sin(time * 1.8 + p.phase) * 20) * dt;
      if (p.scene !== scene || p.life <= 0 || p.x < -30 || p.x > W + 30 || p.y < 60 || p.y > 660) ambient.splice(i, 1);
    }
  }

  /* ── Уровни и переходы ────────────────────────────────────────────────── */
  function clearEntities() {
    enemies.length = 0; shots.length = 0; ebullets.length = 0; capsules.length = 0;
    fx.length = 0; popups.length = 0; boss = null;
  }

  function resetRun() {
    runDifficulty = settings.difficulty;
    score = 0; lives = diff().lives; powerIndex = 0; speedLv = 0; hasMissile = false; hasDouble = false;
    hasLaser = false; optionCount = 0; shield = 0; hitsTaken = 0; deaths = 0; gameOverScheduled = false;
    levelIndex = 0; level = LEVELS[0];
    updateHud(true);
  }

  function beginStage(i, opts) {
    levelIndex = i;
    level = LEVELS[i];
    clearEntities();
    ambient.length = 0;
    stageElapsed = 0; waveIdx = 0; stagePhase = 'scroll'; warningT = 0; clearT = 0;
    bgOff = 0;
    var p = startPos();
    player.x = p.x; player.y = p.y; player.vx = 0; player.vy = 0;
    player.alive = true; player.respawnT = 0; player.invuln = opts && opts.keepInvuln ? 1.8 : 2.2;
    player.fireCd = 0; player.missileCd = 0.45; player.tilt = 0; player.hitFlash = 0;
    player.trail = [{ x: p.x, y: p.y }]; player.trailAcc = 0;
    gameOverScheduled = false;
    if (!opts || !opts.silent) showBanner(level.title, level.kicker, 2.0);
    if (audio) audio.playMusic(level.music);
    updateHud(true);
    updatePowerbar();
    updatePauseBtn();
  }

  function showBanner(title, kicker, dur, tone) {
    banner = { title: title, kicker: kicker || '', t: dur || 2.0, max: dur || 2.0, tone: tone || 'cyan' };
  }

  function triggerWarning() {
    if (stagePhase !== 'scroll') return;
    stagePhase = 'warning';
    warningT = 2.4;
    ebullets.length = 0;
    if (audio) audio.warning();
  }

  function beginClear(title, kicker) {
    stagePhase = 'clear';
    clearT = 2.0;
    ebullets.length = 0;
    showBanner(title || 'ЗОНА ОЧИЩЕНА', kicker || 'готовься к следующему уровню', 1.95, 'gold');
  }

  function updateStageFlow(dt) {
    if (stagePhase === 'scroll') {
      stageElapsed += dt;
      var waves = level.waves;
      while (waveIdx < waves.length && waves[waveIdx].t <= stageElapsed) {
        spawnEnemy(waves[waveIdx]);
        waveIdx++;
      }
      if (stageElapsed >= level.duration) {
        if (level.boss) triggerWarning();
        else beginClear('ЗОНА ОЧИЩЕНА', levelIndex === 3 ? 'обратный поток пройден' : 'готовься к следующему уровню');
      }
    } else if (stagePhase === 'warning') {
      warningT -= dt;
      if (warningT <= 0) spawnBoss(level.boss);
    } else if (stagePhase === 'clear') {
      clearT -= dt;
      if (clearT <= 0) {
        if (levelIndex + 1 >= LEVELS.length) victory();
        else beginStage(levelIndex + 1, { keepInvuln: true });
      }
    }
  }

  function startGame() {
    if (introActive) finishIntro(true);
    if (audio) audio.ensure();
    resetRun();
    state = 'playing';
    renderOverlay(null);
    document.body.classList.remove('is-paused');
    beginStage(0);
    updateHud(true); updatePauseBtn(); updatePowerbar();
  }

  function goMenu() {
    if (audio) audio.stopMusic();
    state = 'menu';
    resetRun();
    clearEntities();
    ambient.length = 0;
    level = LEVELS[0];
    stagePhase = 'scroll'; stageElapsed = 0; bgOff = 0;
    player.x = compact ? W * 0.32 : 230; player.y = H * 0.5; player.alive = true; player.invuln = 0;
    player.trail = []; optionCount = 0; shield = 0; speedLv = 0; powerIndex = 0;
    updatePowerbar(); updateHud(true); updatePauseBtn(); updateSoundBtn();
    renderOverlay('menu');
    if (audio && !introActive) audio.playMusic('menu');
  }

  function setPaused(p) {
    if (p) {
      if (state !== 'playing') return;
      state = 'paused';
      if (audio) audio.pauseMusic();
      renderOverlay('pause');
      updatePauseBtn();
      updatePowerbar();
    } else {
      if (state !== 'paused') return;
      state = 'playing';
      if (audio) audio.resumeMusic();
      renderOverlay(null);
      updatePauseBtn();
      updatePowerbar();
    }
  }

  function gameOver() {
    if (state !== 'playing') return;
    state = 'gameover';
    updateBest();
    if (audio) { audio.stopMusic(); audio.gameOver(); }
    renderOverlay('gameover');
    updatePauseBtn();
    updatePowerbar();
  }

  function victory() {
    if (state === 'victory') return;
    state = 'victory';
    boss = null;
    updateBest();
    if (audio) { audio.stopMusic(); audio.victory(); }
    flash = 0.6; flashColor = '#ffd23f';
    renderOverlay('victory');
    updatePauseBtn();
    updatePowerbar();
    updateHud(true);
  }

  function toggleSound() {
    if (audio) audio.ensure();
    var v = !audio.isEnabled();
    audio.setEnabled(v);
    restartAudioForState();
    updateSoundBtn();
  }

  /* ── Ввод ─────────────────────────────────────────────────────────────── */
  var KEYMAP = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  };
  window.addEventListener('keydown', function (e) {
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (introActive) {
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); finishIntro(false); }
      return;
    }
    if (orientationBlocked) return;
    if (e.code === 'KeyM') { toggleSound(); if (overlayKind === 'menu-settings' || overlayKind === 'pause-settings') renderOverlay(overlayKind); return; }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (e.code === 'Escape' && state === 'menu' && (overlayKind === 'menu-settings' || overlayKind === 'menu-help')) { e.preventDefault(); renderOverlay('menu'); return; }
      if (e.code === 'Escape' && state === 'paused' && (overlayKind === 'pause-settings' || overlayKind === 'pause-help')) { e.preventDefault(); renderOverlay('pause'); return; }
      if (state === 'playing' || state === 'paused') { e.preventDefault(); setPaused(state === 'playing'); }
      return;
    }
    if (state === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
      if (overlayKind !== 'menu' || tag === 'BUTTON') return;
      e.preventDefault(); startGame(); return;
    }
    if (state === 'paused' && (e.code === 'Enter' || e.code === 'Space')) {
      if (overlayKind !== 'pause' || tag === 'BUTTON') return;
      e.preventDefault(); setPaused(false); return;
    }
    if (state !== 'playing') return;
    if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = true; e.preventDefault(); }
    if (e.code === 'Space') { keys.fire = true; e.preventDefault(); }
    if (e.code === 'KeyE' || (e.code === 'Enter' && tag !== 'BUTTON')) { e.preventDefault(); buyUpgrade(); }
    if (e.code === 'Enter' && tag === 'BUTTON') return;
  });
  window.addEventListener('keyup', function (e) {
    if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false;
    if (e.code === 'Space') keys.fire = false;
  });
  window.addEventListener('blur', function () {
    keys.up = keys.down = keys.left = keys.right = keys.fire = false;
    endDrag();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') setPaused(true);
  });

  function setStickVisual(cx, cy, kx, ky) {
    var rect = screenEl.getBoundingClientRect();
    stickEl.style.left = (cx - rect.left) + 'px';
    stickEl.style.top = (cy - rect.top) + 'px';
    stickKnobEl.style.transform = 'translate(' + kx + 'px,' + ky + 'px)';
  }
  function endDrag() {
    if (!drag.active) return;
    drag.active = false; drag.jx = 0; drag.jy = 0; drag.id = null;
    stickEl.classList.remove('is-on');
  }
  screenEl.addEventListener('pointerdown', function (e) {
    if (e.target && e.target.closest && e.target.closest('button, .overlay')) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      touchSeen = true;
      document.body.classList.add('is-touch');
    }
    if (state !== 'playing') return;
    if (drag.active) return;
    e.preventDefault();
    drag.active = true; drag.id = e.pointerId; drag.sx = e.clientX; drag.sy = e.clientY; drag.jx = 0; drag.jy = 0;
    try { screenEl.setPointerCapture(e.pointerId); } catch (err) {}
    stickEl.classList.add('is-on');
    setStickVisual(e.clientX, e.clientY, 0, 0);
  });
  screenEl.addEventListener('pointermove', function (e) {
    if (!drag.active || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    var R = 46;
    var len = Math.hypot(dx, dy);
    if (len > R) { dx = dx / len * R; dy = dy / len * R; }
    drag.jx = dx / R; drag.jy = dy / R;
    setStickVisual(drag.sx, drag.sy, dx, dy);
  });
  function onPointerEnd(e) {
    if (!drag.active || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
    endDrag();
  }
  screenEl.addEventListener('pointerup', onPointerEnd);
  screenEl.addEventListener('pointercancel', onPointerEnd);

  upgradeBtn.addEventListener('click', function (e) { e.preventDefault(); buyUpgrade(); });
  soundBtn.addEventListener('click', toggleSound);
  pauseBtn.addEventListener('click', function () {
    if (state === 'playing') setPaused(true);
    else if (state === 'paused') setPaused(false);
  });

  /* ── Отрисовка ────────────────────────────────────────────────────────── */
  function drawFallbackBg(scene) {
    var grads = {
      volcano: ['#1a0b3d', '#5a1a4f', '#b93b25'],
      megalith: ['#0a1d3a', '#1c4a5c', '#4f8a6a'],
      ocean: ['#041a3d', '#0b3b6a', '#0d6a8a'],
      core: ['#11062e', '#34106a', '#7a1d9a'],
    };
    var g = grads[scene] || grads.volcano;
    var lg = ctx.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, g[0]); lg.addColorStop(0.55, g[1]); lg.addColorStop(1, g[2]);
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#070b1f';
    for (var i = 0; i < 6; i++) {
      var x = ((i * 260 - bgOff * 0.6) % (1280 + 300)) - 150;
      ctx.beginPath();
      ctx.moveTo(x - 180, H);
      ctx.lineTo(x, 420 + (i % 3) * 40);
      ctx.lineTo(x + 200, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBackground(dt) {
    var scene = level.scene;
    var bg = BG[scene];
    var scrollMul = state === 'menu' ? 0.28 : (stagePhase === 'boss' || stagePhase === 'warning' ? 0.3 : 1);
    var dir = level.reverse ? -1 : 1;
    if (state === 'playing') {
      bgOff = ((bgOff + dir * level.scroll * scrollMul * dt) % 1280 + 1280) % 1280;
    } else if (state === 'menu') {
      bgOff = ((bgOff + 34 * dt) % 1280 + 1280) % 1280;
    }
    ctx.save();
    if (level.reverse) {
      try { ctx.filter = 'hue-rotate(215deg) saturate(1.28) brightness(0.9)'; } catch (e) {}
    }
    if (bg && bg.ok) {
      var drift = level.drift ? Math.sin(time * 0.9) * 10 : 0;
      var drawH = level.drift ? H + 28 : H;
      var drawY = level.drift ? -14 + drift : 0;
      // Зеркальная укладка: края соседних плиток совпадают без шва.
      for (var n = -1; n <= 2; n++) {
        var tileX = -bgOff + n * 1280;
        if (tileX > W + 4 || tileX + 1280 < -4) continue;
        ctx.save();
        ctx.translate(tileX, 0);
        if (n & 1) { ctx.translate(1280, 0); ctx.scale(-1, 1); }
        ctx.drawImage(bg.img, 0, drawY, 1280, drawH);
        ctx.restore();
      }
    } else {
      drawFallbackBg(scene);
    }
    ctx.restore();
    // лёгкая вуаль контраста
    ctx.save();
    var veg = ctx.createLinearGradient(0, 0, 0, H);
    veg.addColorStop(0, 'rgba(5,8,26,0.32)');
    veg.addColorStop(0.25, 'rgba(5,8,26,0.02)');
    veg.addColorStop(0.8, 'rgba(5,8,26,0.04)');
    veg.addColorStop(1, 'rgba(5,8,26,0.42)');
    ctx.fillStyle = veg;
    ctx.fillRect(0, 0, W, H);
    if (level.reverse) {
      ctx.fillStyle = 'rgba(70,30,180,0.14)';
      ctx.fillRect(0, 0, W, H);
      // глитч-полосы
      for (var i = 0; i < 3; i++) {
        var gy = (time * (60 + i * 37) + i * 211) % H;
        var gx = (Math.sin(time * 3 + i * 2.1) * 0.5 + 0.5) * W;
        ctx.fillStyle = i % 2 ? 'rgba(93,243,255,0.14)' : 'rgba(255,79,216,0.12)';
        ctx.fillRect(gx - 90, gy, rand(80, 220), 2 + i);
      }
    }
    ctx.restore();
  }

  function drawAmbient() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < ambient.length; i++) {
      var p = ambient[i];
      var a = clamp(p.life, 0, 1) * 0.62;
      ctx.globalAlpha = a;
      if (p.kind === 'bubble') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size + 1.5, 0, TAU); ctx.stroke();
      } else if (p.kind === 'rune') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 1.3;
        ctx.strokeRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawShipSprite(x, y, scale, tilt, alpha, reverse) {
    var spr = SPR.ship;
    var sw = shipWidth() * scale, sh = shipHeight() * scale;
    if (alpha <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    // пламя двигателя
    var dir = reverse ? 1 : -1;
    var flick = 0.8 + Math.sin(time * 40 + x) * 0.2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var fx0 = dir * (sw * 0.44), fy0 = 2;
    var fg = ctx.createLinearGradient(fx0, 0, fx0 + dir * sw * 0.42 * flick, 0);
    fg.addColorStop(0, 'rgba(255,255,255,0.95)');
    fg.addColorStop(0.35, 'rgba(93,243,255,0.85)');
    fg.addColorStop(1, 'rgba(34,120,255,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(fx0, fy0 - sh * 0.11);
    ctx.lineTo(fx0 + dir * sw * 0.42 * flick, fy0);
    ctx.lineTo(fx0, fy0 + sh * 0.11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.rotate(reverse ? -tilt : tilt);
    if (reverse) ctx.scale(-1, 1);
    if (spr && spr.ok) ctx.drawImage(spr.img, -sw / 2, -sh / 2, sw, sh);
    else {
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath(); ctx.ellipse(0, 0, sw * 0.45, sh * 0.3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#5df3ff'; ctx.fillRect(-sw * 0.1, -sh * 0.2, sw * 0.35, sh * 0.16);
    }
    ctx.restore();
  }

  function drawOption(x, y, i) {
    var r = compact ? 11 : 13;
    var pulse = 1 + Math.sin(time * 6 + i) * 0.08;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';
    var g = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 2.1);
    g.addColorStop(0, 'rgba(255,238,130,0.7)');
    g.addColorStop(0.45, 'rgba(255,190,50,0.32)');
    g.addColorStop(1, 'rgba(255,150,30,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r * 2.1, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath(); ctx.arc(0, 0, r * pulse, 0, TAU);
    ctx.fillStyle = '#4a2a00'; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = '#ffd23f'; ctx.stroke();
    ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.1, r * 0.19, 0, TAU);
    ctx.arc(r * 0.32, -r * 0.1, r * 0.19, 0, TAU);
    ctx.fillStyle = '#fffbe0'; ctx.fill();
    ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.08, r * 0.09, 0, TAU); ctx.arc(r * 0.32, -r * 0.08, r * 0.09, 0, TAU);
    ctx.fillStyle = '#141428'; ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    if (state === 'menu') {
      var mx = compact ? W * 0.32 : 230, my = H * 0.5 + Math.sin(time * 1.5) * 10;
      drawShipSprite(mx, my, 1, Math.sin(time * 1.2) * 0.04, 1, false);
      return;
    }
    if (!player.alive) return;
    var opts = getOptionsPositions();
    for (var i = 0; i < opts.length; i++) drawOption(opts[i].x, opts[i].y, i);
    var blink = player.invuln > 0 ? (Math.floor(time * 14) % 2 === 0 ? 0.42 : 1) : 1;
    drawShipSprite(player.x, player.y, 1, player.tilt, blink, !!level.reverse);
    if (shield > 0) {
      var sr = (compact ? 42 : 52) + Math.sin(time * 4) * 2;
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(time * 1.4);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(93,243,255,0.85)';
      ctx.lineWidth = 2.6;
      for (var k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(0, 0, sr, k * TAU / 3 + 0.2, k * TAU / 3 + 1.55);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(93,243,255,0.28)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(0, 0, sr - 6, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  function drawEnemy(e) {
    var def = ENEMY_DEFS[e.type];
    var spr = SPR[def.spr];
    var sc = enemyScale();
    var w = def.w * sc, h = def.h * sc;
    if (e.carrier) {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.globalCompositeOperation = 'lighter';
      var pulse = 0.55 + Math.sin(time * 6 + e.id) * 0.25;
      ctx.strokeStyle = 'rgba(255,210,63,' + pulse.toFixed(2) + ')';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, e.r + 12, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,90,60,' + (pulse * 0.8).toFixed(2) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, e.r + 18, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (spr && spr.ok) {
      ctx.drawImage(spr.img, e.x - w / 2, e.y - h / 2, w, h);
      if (e.hitFlash > 0) {
        var tint = getTinted(def.spr, '#ffffff');
        if (tint) {
          ctx.save(); ctx.globalAlpha = clamp(e.hitFlash / 0.09, 0, 1) * 0.85;
          ctx.drawImage(tint, e.x - w / 2, e.y - h / 2, w, h);
          ctx.restore();
        }
      }
    } else {
      ctx.fillStyle = e.carrier ? '#ffd23f' : '#ff5a6e';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill();
    }
    if (e.carrier) {
      // маленькая капсула над носителем
      var cy = e.y - h * 0.5 - 14 + Math.sin(time * 6 + e.id) * 4;
      ctx.save();
      ctx.translate(e.x, cy);
      ctx.rotate(Math.sin(time * 2) * 0.3);
      ctx.fillStyle = '#ffd23f';
      ctx.strokeStyle = '#fff6c2';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-7, -9, 14, 18, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2a2140'; ctx.fillRect(-7, -2, 14, 4);
      ctx.restore();
    }
  }

  function drawBoss() {
    if (!boss) return;
    var b = boss;
    var spr = SPR[b.sprKey];
    ctx.save();
    ctx.translate(b.x, b.y);
    if (b.type === 'core' && b.armor <= 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var rg = ctx.createRadialGradient(0, 0, 4, 0, 0, b.w * 0.55);
      rg.addColorStop(0, b.enraged ? 'rgba(255,80,100,0.7)' : 'rgba(93,243,255,0.55)');
      rg.addColorStop(0.5, b.enraged ? 'rgba(255,70,90,0.25)' : 'rgba(93,243,255,0.18)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(0, 0, b.w * 0.55, 0, TAU); ctx.fill();
      ctx.restore();
    }
    if (b.type === 'nullbrain' && b.phase === 3) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var rn = ctx.createRadialGradient(0, 0, b.w * 0.25, 0, 0, b.w * 0.75);
      rn.addColorStop(0, 'rgba(255,70,110,0.3)');
      rn.addColorStop(1, 'rgba(255,70,110,0)');
      ctx.fillStyle = rn;
      ctx.beginPath(); ctx.arc(0, 0, b.w * 0.75, 0, TAU); ctx.fill();
      ctx.restore();
    }
    if (spr && spr.ok) ctx.drawImage(spr.img, -b.w / 2, -b.h / 2, b.w, b.h);
    else {
      ctx.fillStyle = '#8b6bff';
      ctx.beginPath(); ctx.arc(0, 0, b.w * 0.4, 0, TAU); ctx.fill();
    }
    // повреждения: белая вспышка
    if (b.hitFlash > 0) {
      var tint = getTinted(b.sprKey, '#ffffff');
      if (tint) {
        ctx.save(); ctx.globalAlpha = clamp(b.hitFlash / 0.07, 0, 1) * 0.55;
        ctx.drawImage(tint, -b.w / 2, -b.h / 2, b.w, b.h);
        ctx.restore();
      }
    }
    // визуальные маркеры уязвимых зон
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var parts = bossParts();
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var lx = p.x - b.x, ly = p.y - b.y;
      var pulse = 0.55 + Math.sin(time * 5 + i) * 0.25;
      if (p.kind === 'head') {
        ctx.strokeStyle = 'rgba(255,90,110,' + (pulse * 0.7).toFixed(2) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(lx, ly, p.r * 0.85, 0, TAU); ctx.stroke();
      } else {
        // микро-прицел на ядре
        ctx.strokeStyle = (b.type === 'core' && p.kind === 'armor') ? 'rgba(93,243,255,' + (pulse * 0.55).toFixed(2) + ')' : 'rgba(255,210,63,' + (pulse * 0.8).toFixed(2) + ')';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(lx, ly, p.r * 0.55, 0, TAU); ctx.stroke();
        for (var k = 0; k < 4; k++) {
          var a = time * 0.8 + k * Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(lx + Math.cos(a) * (p.r * 0.68), ly + Math.sin(a) * (p.r * 0.68));
          ctx.lineTo(lx + Math.cos(a) * (p.r * 0.88), ly + Math.sin(a) * (p.r * 0.88));
          ctx.stroke();
        }
      }
    }
    if (b.type === 'core' && b.armor > 0) {
      ctx.strokeStyle = 'rgba(93,243,255,' + (0.4 + Math.sin(time * 4) * 0.15).toFixed(2) + ')';
      ctx.lineWidth = 3;
      var r = Math.min(b.w, b.h) * 0.44;
      ctx.beginPath(); ctx.arc(0, 0, r, time * 0.7, time * 0.7 + 2.2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r, time * 0.7 + Math.PI, time * 0.7 + Math.PI + 2.2); ctx.stroke();
    }
    if (b.type === 'nullbrain' && b.phase >= 2) {
      var orbR = Math.min(b.w, b.h) * 0.48;
      for (var oi = 0; oi < b.orbs.length; oi++) {
        var orb = b.orbs[oi];
        if (!orb.alive) continue;
        var ox = Math.cos(orb.angle) * orbR, oy = Math.sin(orb.angle) * orbR;
        var og = ctx.createRadialGradient(ox, oy, 2, ox, oy, 24);
        og.addColorStop(0, 'rgba(255,255,255,0.95)');
        og.addColorStop(0.35, 'rgba(93,243,255,0.8)');
        og.addColorStop(1, 'rgba(93,243,255,0)');
        ctx.fillStyle = og;
        ctx.beginPath(); ctx.arc(ox, oy, 24, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(ox, oy, 9, 0, TAU); ctx.stroke();
      }
    }
    ctx.restore();

    // индикаторы голов Гидры
    if (b.type === 'hydra' && b.phase === 1) {
      ['headL', 'headR'].forEach(function (key, idx) {
        var hd = b[key];
        if (!hd.alive) return;
        var hx = b.x + ((key === 'headL' ? 0.25 : 0.63) - 0.5) * b.w;
        var hy = b.y + ((key === 'headL' ? 0.33 : 0.24) - 0.5) * b.h;
        var bw = compact ? 44 : 62;
        ctx.save();
        ctx.translate(hx, hy - 46 * b.scale);
        ctx.fillStyle = 'rgba(6,10,28,0.7)'; ctx.fillRect(-bw / 2, 0, bw, 5);
        ctx.fillStyle = '#ff6aa8'; ctx.fillRect(-bw / 2, 0, bw * (hd.hp / hd.maxHp), 5);
        ctx.restore();
      });
    }
    ctx.restore();
  }

  function drawShots() {
    for (var i = 0; i < shots.length; i++) {
      var s = shots[i];
      ctx.save();
      ctx.translate(s.x, s.y);
      if (s.type === 'laser') {
        var ang = Math.atan2(s.vy, s.vx);
        ctx.rotate(ang);
        ctx.globalCompositeOperation = 'lighter';
        var lg = ctx.createLinearGradient(-34, 0, 34, 0);
        lg.addColorStop(0, 'rgba(93,243,255,0)');
        lg.addColorStop(0.25, 'rgba(93,243,255,0.75)');
        lg.addColorStop(0.5, 'rgba(255,255,255,1)');
        lg.addColorStop(0.75, 'rgba(255,79,216,0.85)');
        lg.addColorStop(1, 'rgba(255,79,216,0)');
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.roundRect(-34, -4, 68, 8, 4); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath(); ctx.roundRect(-26, -1.5, 54, 3, 1.5); ctx.fill();
      } else if (s.type === 'double') {
        var a2 = Math.atan2(s.vy, s.vx);
        ctx.rotate(a2);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,210,63,0.55)';
        ctx.beginPath(); ctx.ellipse(0, 0, 14, 6, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff4b0';
        ctx.beginPath(); ctx.ellipse(2, 0, 8, 2.8, 0, 0, TAU); ctx.fill();
      } else if (s.type === 'missile') {
        var ma = Math.atan2(s.vy, s.vx);
        ctx.rotate(ma);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,150,60,0.65)';
        ctx.beginPath(); ctx.ellipse(-10, 0, 9, 4, 0, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.roundRect(-7, -4, 16, 8, 4); ctx.fill();
        ctx.fillStyle = '#ff7a3d'; ctx.beginPath(); ctx.moveTo(9, -4); ctx.lineTo(17, 0); ctx.lineTo(9, 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#eef4ff'; ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(-13, -7); ctx.lineTo(-13, 7); ctx.lineTo(-7, 4); ctx.closePath(); ctx.fill();
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(93,243,255,0.55)';
        ctx.beginPath(); ctx.ellipse(0, 0, 16, 5.5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#eaffff';
        ctx.beginPath(); ctx.ellipse(3, 0, 9, 2.4, 0, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawEbullets() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < ebullets.length; i++) {
      var b = ebullets[i];
      var r = b.r;
      var g = ctx.createRadialGradient(b.x, b.y, 0.5, b.x, b.y, r * 2.1);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.35, b.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(b.x, b.y, r * 2.1, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(b.x, b.y, r * 0.42, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawCapsules() {
    for (var i = 0; i < capsules.length; i++) {
      var c = capsules[i];
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(Math.sin(c.t * 2.4) * 0.25);
      ctx.globalCompositeOperation = 'lighter';
      var g = ctx.createRadialGradient(0, 0, 2, 0, 0, 32);
      g.addColorStop(0, 'rgba(255,235,150,0.75)');
      g.addColorStop(0.5, 'rgba(255,170,50,0.32)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, 32, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ff7a3d';
      ctx.strokeStyle = '#fff3b8';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.roundRect(-11, -14, 22, 28, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.roundRect(-11, -14, 22, 11, 8); ctx.fill();
      ctx.fillStyle = '#2a1a38'; ctx.fillRect(-11, -3, 22, 4);
      ctx.fillStyle = '#fff8d0'; ctx.beginPath(); ctx.arc(-3, -8, 2.2, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  function drawFx() {
    for (var i = 0; i < fx.length; i++) {
      var f = fx[i];
      var k = clamp(f.life / f.max, 0, 1);
      ctx.save();
      if (f.type === 'spark') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k;
        ctx.fillStyle = f.color;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.size * (0.5 + k * 0.5), 0, TAU); ctx.fill();
      } else if (f.type === 'smoke') {
        ctx.globalAlpha = k * 0.35;
        ctx.fillStyle = f.color + '0.5)';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.size, 0, TAU); ctx.fill();
      } else if (f.type === 'ring') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 2 + 3 * k;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.stroke();
      } else if (f.type === 'flash') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k;
        var fg = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, f.r * 2.4);
        fg.addColorStop(0, 'rgba(255,255,255,0.95)');
        fg.addColorStop(0.4, f.color);
        fg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = fg;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 2.4, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawPopups() {
    for (var i = 0; i < popups.length; i++) {
      var p = popups[i];
      var a = clamp(p.life / p.max * 1.6, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '700 ' + p.size + 'px Unbounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(5,8,24,0.75)';
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    }
  }

  function drawBossBar() {
    if (!boss || boss.state === 'enter') return;
    var b = boss;
    var name = level.bossName || '';
    var frac = 1, phaseTxt = '';
    var col = '#ff5a8a', col2 = '#ffd23f';
    if (b.type === 'core') {
      var total = b.maxArmor + b.maxCoreHp, left = b.armor + b.coreHp;
      frac = left / total;
      if (b.armor > 0) phaseTxt = 'БРОНЯ ' + Math.ceil(b.armor / b.maxArmor * 100) + '%';
      else { phaseTxt = b.enraged ? 'ЯДРО · ЯРОСТЬ' : 'ЯДРО ОТКРЫТО'; col = b.enraged ? '#ff4f5f' : '#ffd23f'; col2 = '#ff8a4f'; }
    } else if (b.type === 'hydra') {
      if (b.phase === 1) {
        var hleft = (b.headL.alive ? b.headL.hp : 0) + (b.headR.alive ? b.headR.hp : 0);
        frac = hleft / 80;
        phaseTxt = 'ГОЛОВЫ: ' + ((b.headL.alive ? 1 : 0) + (b.headR.alive ? 1 : 0)) + '/2';
        col = '#ff6aa8'; col2 = '#ffb347';
      } else {
        frac = b.chest.hp / b.chest.maxHp;
        phaseTxt = 'ЯДРО ГИДРЫ';
        col = '#ff5a5a'; col2 = '#ffd23f';
      }
    } else {
      frac = b.hp / b.maxHp;
      phaseTxt = 'ФАЗА ' + phaseNumText(b.phase);
      col = b.phase === 3 ? '#ff4f6d' : b.phase === 2 ? '#ff5ad8' : '#c46bff';
      col2 = '#ffb347';
    }
    var bw = Math.min(W - 44, compact ? W - 28 : 520);
    var x0 = (W - bw) / 2, y0 = compact ? 14 : 18;
    var us = uiScale();
    ctx.save();
    ctx.font = '700 ' + (compact ? 11 : 12).toFixed(0) + 'px Unbounded, sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(6,10,28,0.72)';
    ctx.beginPath(); ctx.roundRect(x0 - 12, y0 - 8, bw + 24, compact ? 44 : 46, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(140,170,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(name, x0, y0 + 9);
    ctx.textAlign = 'right';
    ctx.fillStyle = col2;
    ctx.fillText(phaseTxt, x0 + bw, y0 + 9);
    var by = y0 + 18, bh = compact ? 8 : 9;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.roundRect(x0, by, bw, bh, 5); ctx.fill();
    var g = ctx.createLinearGradient(x0, 0, x0 + bw, 0);
    g.addColorStop(0, col); g.addColorStop(1, col2);
    ctx.fillStyle = g;
    if (frac > 0.001) { ctx.beginPath(); ctx.roundRect(x0, by, Math.max(6, bw * frac), bh, 5); ctx.fill(); }
    ctx.restore();
  }
  // helper for phase text without relying on Math.phaseText (fix prototype below)
  function phaseNumText(p) { return p === 1 ? '1' : p === 2 ? '2' : '3'; }

  function drawBannerAndWarnings() {
    if (stagePhase === 'warning' && boss === null) {
      var blink = Math.floor(time * 8) % 2 === 0;
      ctx.save();
      ctx.fillStyle = 'rgba(10,4,18,0.55)';
      ctx.fillRect(0, H * 0.5 - 92, W, 184);
      // полосы
      ctx.save();
      ctx.beginPath(); ctx.rect(0, H * 0.5 - 92, W, 14); ctx.rect(0, H * 0.5 + 78, W, 14); ctx.clip();
      ctx.fillStyle = blink ? '#ffd23f' : '#ff5a4a';
      for (var i = -W; i < W * 2; i += 60) {
        ctx.beginPath();
        var sx = (i + (time * 70) % 60);
        ctx.moveTo(sx, H * 0.5 - 92); ctx.lineTo(sx + 26, H * 0.5 - 92);
        ctx.lineTo(sx + 6, H * 0.5 - 78); ctx.lineTo(sx - 20, H * 0.5 - 78); ctx.closePath(); ctx.fill();
        ctx.beginPath();
        var sy = H * 0.5 + 78;
        ctx.moveTo(sx, sy); ctx.lineTo(sx + 26, sy); ctx.lineTo(sx + 6, sy + 14); ctx.lineTo(sx - 20, sy + 14); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      var us = uiScale();
      ctx.textAlign = 'center';
      ctx.font = '800 ' + Math.round(66 * us) + 'px Unbounded, sans-serif';
      ctx.lineWidth = Math.max(4, 6 * us);
      ctx.strokeStyle = 'rgba(20,6,20,0.9)';
      ctx.fillStyle = blink ? '#ffd23f' : '#ff5a4a';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 26;
      ctx.strokeText('WARNING', W / 2, H * 0.5 + 4);
      ctx.fillText('WARNING', W / 2, H * 0.5 + 4);
      ctx.shadowBlur = 0;
      ctx.font = '700 ' + Math.round(17 * us) + 'px Unbounded, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText((level.bossKicker || '').toUpperCase(), W / 2, H * 0.5 + 44);
      ctx.font = '600 ' + Math.round(13 * us) + 'px Onest, sans-serif';
      ctx.fillStyle = '#ffd9a0';
      ctx.fillText('приближается ' + (level.bossName || ''), W / 2, H * 0.5 + 68);
      ctx.restore();
    }
    if (banner && banner.t > 0) {
      var p = 1 - banner.t / banner.max;
      var alpha = banner.t < 0.35 ? banner.t / 0.35 : (p < 0.12 ? p / 0.12 : 1);
      var us2 = uiScale();
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.textAlign = 'center';
      var titleSize = Math.round((compact ? 34 : 46) * us2);
      ctx.font = '800 ' + titleSize + 'px Unbounded, sans-serif';
      var grd = ctx.createLinearGradient(0, H * 0.25, 0, H * 0.42);
      grd.addColorStop(0, '#ffffff');
      grd.addColorStop(0.5, '#9be9ff');
      grd.addColorStop(1, banner.tone === 'gold' ? '#ffd23f' : '#6c8cff');
      ctx.lineWidth = Math.max(4, 7 * us2);
      ctx.strokeStyle = 'rgba(4,8,24,0.78)';
      var ty = compact ? H * 0.3 : H * 0.3 + 30;
      ctx.strokeText(banner.title, W / 2, ty);
      ctx.fillStyle = grd;
      ctx.shadowColor = 'rgba(60,150,255,0.55)'; ctx.shadowBlur = 24 * us2;
      ctx.fillText(banner.title, W / 2, ty);
      ctx.shadowBlur = 0;
      if (banner.kicker) {
        ctx.font = '700 ' + Math.round(13 * us2) + 'px Onest, sans-serif';
        ctx.fillStyle = '#dfeaff';
        ctx.fillText(banner.kicker.toUpperCase(), W / 2, ty + Math.round(30 * us2));
      }
      ctx.restore();
    }
  }

  function render(dt) {
    var cw = canvas.width, ch = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    var scX = cw / W, scY = ch / H;
    ctx.setTransform(scX, 0, 0, scY, 0, 0);

    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    drawBackground(dt);
    drawAmbient();
    drawCapsules();
    for (var i = 0; i < enemies.length; i++) drawEnemy(enemies[i]);
    drawBoss();
    drawPlayer();
    drawShots();
    drawFx();
    drawEbullets();
    drawPopups();
    ctx.restore();

    if (flash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(flash, 0, 1) * 0.55;
      ctx.fillStyle = flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    drawBossBar();
    drawBannerAndWarnings();
  }

  /* ── Главный цикл ─────────────────────────────────────────────────────── */
  var lastTs = 0;
  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var rawDt = (ts - lastTs) / 1000;
    lastTs = ts;
    var dt = Math.min(0.033, Math.max(0, rawDt));
    if (orientationBlocked) {
      // пока висит предупреждение «поверни телефон», игра стоит на паузе
      render(0);
      requestAnimationFrame(frame);
      return;
    }
    time += dt;

    if (state === 'playing') {
      var sdt = dt * timeScale;
      updateStageFlow(sdt);
      if (state === 'playing') {
        updatePlayer(sdt);
        updateEnemies(sdt);
        if (boss) updateBoss(sdt);
        updateShots(sdt);
        updateCapsules(sdt);
        updateEbullets(sdt);
      }
      updateFx(sdt);
      updateAmbient(dt);
      if (banner && banner.t > 0) banner.t = Math.max(0, banner.t - dt);
    } else if (state === 'paused') {
      // сцена заморожена
    } else {
      updateFx(dt);
      updateAmbient(dt);
      if (banner && banner.t > 0) banner.t = Math.max(0, banner.t - dt);
      if (state === 'menu') {
        level = LEVELS[0];
        // мягкое движение фона и частиц
      }
      if (state === 'gameover' || state === 'victory') {
        // даём пулям улетать/эффектам оседать
      }
    }
    render(dt);
    requestAnimationFrame(frame);
  }

  /* ── Тестовый API для QA ──────────────────────────────────────────────── */
  window.__kosmoGame = {
    get state() { return state; },
    get levelIndex() { return levelIndex; },
    get level() { return { index: levelIndex + 1, id: level.id, title: level.title, scene: level.scene, reverse: !!level.reverse, boss: level.boss || null }; },
    get levelsMeta() { return LEVELS.map(function (l) { return { id: l.id, title: l.title, scene: l.scene, boss: l.boss || null, reverse: !!l.reverse }; }); },
    get score() { return score; },
    get best() { return best; },
    get lives() { return lives; },
    get power() { return powerIndex; },
    get upgrades() { return { speed: speedLv, missile: hasMissile, double: hasDouble, laser: hasLaser, options: optionCount, shield: shield }; },
    get player() { return { x: player.x, y: player.y, alive: player.alive, invuln: player.invuln, respawnT: player.respawnT, trail: player.trail.length }; },
    get boss() {
      if (!boss) return null;
      return {
        type: boss.type, name: boss.name, state: boss.state, phase: boss.phase, x: boss.x, y: boss.y, w: boss.w, h: boss.h,
        hp: boss.type === 'core' ? boss.coreHp : boss.type === 'hydra' ? (boss.phase === 1 ? (boss.headL.hp + boss.headR.hp) : boss.chest.hp) : boss.hp,
        armor: boss.armor, coreHp: boss.coreHp, headL: boss.headL, headR: boss.headR, chest: boss.chest, orbs: boss.orbs || null,
      };
    },
    get stagePhase() { return stagePhase; },
    get elapsed() { return stageElapsed; },
    get counts() { return { enemies: enemies.length, shots: shots.length, ebullets: ebullets.length, capsules: capsules.length, fx: fx.length, options: optionCount }; },
    get shotTypes() { return shots.map(function (s) { return s.type; }); },
    get enemySample() { return enemies.length ? { type: enemies[0].type, x: enemies[0].x, y: enemies[0].y, carrier: enemies[0].carrier, hp: enemies[0].hp, maxHp: enemies[0].maxHp } : null; },
    get targets() { return enemies.map(function (e) { return { type: e.type, x: Math.round(e.x), y: Math.round(e.y), carrier: e.carrier, ground: e.ground }; }); },
    get bannerTitle() { return banner ? banner.title : null; },
    get optionsPositions() { return getOptionsPositions(); },
    get music() { return audio ? audio.currentSong : null; },
    get audioEnabled() { return audio ? audio.isEnabled() : false; },
    get introActive() { return introActive; },
    get difficulty() { return settings.difficulty; },
    get runDifficulty() { return runDifficulty; },
    get fx() { return settings.fx; },
    get overlayKind() { return overlayKind; },
    get tuning() { var d = diff(); return { lives: d.lives, bulletSpeed: d.bulletSpeed, bossHp: d.bossHp, enemyBonus: d.enemyBonus }; },
    get needsRotate() { return orientationBlocked; },
    get rotateGateVisible() { var g = document.getElementById('rotateGate'); return !!g && g.classList.contains('is-on'); },
    get audioState() { return audio ? audio.contextState : 'none'; },
    get shake() { return shake; },
    get flash() { return flash; },
    get hitsTaken() { return hitsTaken; },
    get W() { return W; },
    get compact() { return compact; },
    get timeScale() { return timeScale; },
    set timeScale(v) { timeScale = clamp(Number(v) || 1, 0.1, 5); },
    start: function () { startGame(); },
    menu: function () { goMenu(); },
    pause: function () { setPaused(state === 'playing'); },
    togglePause: function () { setPaused(state === 'playing'); },
    setLevel: function (i) {
      i = clamp(i | 0, 0, LEVELS.length - 1);
      clearEntities(); ambient.length = 0;
      if (state !== 'playing') { state = 'playing'; renderOverlay(null); }
      beginStage(i, { silent: true });
      banner = null;
      updatePauseBtn();
    },
    skipStageTimer: function () {
      if (state === 'playing' && stagePhase === 'scroll') {
        // перемотка к концу уровня не должна вываливать все оставшиеся волны разом
        waveIdx = level.waves.length;
        stageElapsed = level.duration + 0.01;
      }
    },
    startBoss: function () {
      if (state !== 'playing') return false;
      if (!level.boss) return false;
      if (stagePhase === 'boss' || stagePhase === 'clear') return true;
      enemies.length = 0; ebullets.length = 0; stagePhase = 'warning'; warningT = 0.05;
      return true;
    },
    addCapsules: function (n) {
      n = n === undefined ? 1 : Math.max(1, n | 0);
      for (var i = 0; i < n; i++) powerIndex = Math.min(6, powerIndex + 1);
      updatePowerbar();
      return powerIndex;
    },
    spawnCapsule: function (dx, dy) {
      spawnCapsule(player.x + (dx === undefined ? 46 : dx), player.y + (dy === undefined ? 0 : dy));
    },
    buy: function () { return buyUpgrade(); },
    forceHit: function () { return hitPlayer(true); },
    setGod: function (v) { godMode = !!v; },
    setPower: function (i) { powerIndex = clamp(i | 0, 0, 6); updatePowerbar(); },
    spawnEnemy: function (type, y, carrier) { spawnEnemy({ t: 0, type: type, y: y === undefined ? 320 : y, carrier: !!carrier }); },
    damageBoss: function (n) {
      if (!boss || boss.state === 'dying') return false;
      var parts = bossParts();
      if (!parts.length) return false;
      damageBoss(parts[0].part, n || 10, parts[0].x, parts[0].y);
      return true;
    },
    setPlayerPos: function (x, y) {
      if (state !== 'playing' || !player.alive) return false;
      player.x = clamp(Number(x) || 0, 24, W - 24);
      player.y = clamp(Number(y) || 0, 86, GROUND - 34);
      player.trail = [{ x: player.x, y: player.y }];
      return true;
    },
    clearEnemies: function () { enemies.length = 0; ebullets.length = 0; },
    clearBullets: function () { ebullets.length = 0; },
    clearPlayerShots: function () { shots.length = 0; },
    clearCapsules: function () { capsules.length = 0; },
    setDifficulty: function (key) {
      if (!DIFFS[key]) return false;
      settings.difficulty = key; saveSettings(); runDifficulty = settings.difficulty;
      return true;
    },
    setFx: function (v) { settings.fx = !!v; saveSettings(); return settings.fx; },
    openPanel: function (name) { openPanel(name === 'help' ? 'help' : 'settings'); },
    spawnEnemyBullet: function (x, y, vx, vy, color) { rawBullet(x, y, vx, vy, color || '#ff6aa8', 7); },
    skipIntro: function () { finishIntro(false); },
    get ebulletCount() { return ebullets.length; },
  };

  /* ── Заставка и предупреждение о горизонтальном экране ────────────────── */
  function initIntro() {
    var params = null;
    try { params = new URLSearchParams(window.location.search); } catch (e) {}
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!introEl || !introVideo || (params && params.get('nointro') === '1') || reduce) {
      if (introEl) introEl.hidden = true;
      return;
    }
    introActive = true;
    introEl.hidden = false;
    introEl.classList.add('is-on');
    introVideo.muted = true;
    introVideo.playsInline = true;
    try { introVideo.currentTime = 0; } catch (e) {}
    var p = null;
    try { p = introVideo.play(); } catch (e) {}
    if (p && p.catch) p.catch(function () {});
    introVideo.addEventListener('ended', function () { finishIntro(false); }, { once: true });
    introVideo.addEventListener('error', function () { finishIntro(false); }, { once: true });
    if (introEl) introEl.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('#introSkip')) return;
      finishIntro(false);
    });
    if (introSkip) introSkip.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); finishIntro(false); });
  }
  function finishIntro(instant) {
    if (!introActive) { if (introEl) introEl.hidden = true; return; }
    introActive = false; introPlayed = true;
    try { if (introVideo && !introVideo.paused) introVideo.pause(); } catch (e) {}
    if (introEl) {
      if (instant) {
        introEl.classList.remove('is-on', 'is-done');
        introEl.hidden = true;
      } else {
        introEl.classList.add('is-done');
        window.setTimeout(function () {
          if (!introActive) {
            introEl.classList.remove('is-on', 'is-done');
            introEl.hidden = true;
          }
        }, 560);
      }
    }
    if (state === 'menu' && audio) audio.playMusic('menu');
  }

  /* ── Старт ────────────────────────────────────────────────────────────── */
  loadSettings();
  buildPowerbar();
  fitCabinet();
  resize();
  if (window.matchMedia && (window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0)) { isTouchUi = true; document.body.classList.add('is-touch'); }
  if (window.initRotateGate) {
    rotateGate = window.initRotateGate({
      onChange: function (blocked) {
        orientationBlocked = blocked;
        if (blocked) { endDrag(); if (state === 'playing' && audio) audio.pauseMusic(); }
        else if (state === 'playing' && audio) audio.resumeMusic();
      }
    });
  }
  initIntro();
  updateSoundBtn();
  updatePauseBtn();
  goMenu();
  requestAnimationFrame(frame);
})();
