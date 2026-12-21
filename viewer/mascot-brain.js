/*
 * VITALI.LAB — mascot memory + contextual dialogue.
 *
 * Pure local state (localStorage key `vitaly-mascot-memory-v1`): visit dates,
 * last/recent lines, which apps/games were opened and which one-off lines were
 * already shown. No personal data leaves the browser.
 *
 * Exposed as `window.VitaliMascotBrain` for viewer/hero.html and (optional)
 * imported in tests. The hero renders the chosen line through its existing
 * quote bubble; this module only picks text and remembers the interaction.
 */
(function initMascotBrain(global) {
  'use strict';

  var MEMORY_KEY = 'vitaly-mascot-memory-v1';
  var RECENT_MAX = 10;

  function emptyMemory() {
    return {
      firstVisitAt: 0,
      lastVisitAt: 0,
      visits: 0,
      lastLineId: null,
      lastLineText: null,
      lastLineCategory: null,
      lastLineAt: 0,
      recentLines: [],
      openedApps: {},
      launchedGames: {},
      seenMessages: [],
      lastActionAt: 0,
    };
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function int(value) {
    var n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  function uniqueStrings(value) {
    var out = [];
    if (!Array.isArray(value)) return out;
    for (var i = 0; i < value.length; i++) {
      var item = value[i];
      if (typeof item === 'string' && item && out.indexOf(item) === -1) out.push(item);
    }
    return out;
  }

  function countMap(value) {
    var out = {};
    if (!isObject(value)) return out;
    Object.keys(value).forEach(function (key) {
      var n = int(value[key]);
      if (n > 0 && /^[a-z0-9_-]{1,40}$/i.test(key)) out[key] = n;
    });
    return out;
  }

  function normalizeMemory(value) {
    var base = emptyMemory();
    if (!isObject(value)) return base;
    base.firstVisitAt = int(value.firstVisitAt);
    base.lastVisitAt = int(value.lastVisitAt);
    base.visits = int(value.visits);
    base.lastLineId = typeof value.lastLineId === 'string' && value.lastLineId ? value.lastLineId : null;
    base.lastLineText = typeof value.lastLineText === 'string' ? value.lastLineText : null;
    base.lastLineCategory = typeof value.lastLineCategory === 'string' && value.lastLineCategory ? value.lastLineCategory : null;
    base.lastLineAt = int(value.lastLineAt);
    base.recentLines = uniqueStrings(value.recentLines).slice(-RECENT_MAX);
    base.openedApps = countMap(value.openedApps);
    base.launchedGames = countMap(value.launchedGames);
    base.seenMessages = uniqueStrings(value.seenMessages);
    base.lastActionAt = int(value.lastActionAt);
    return base;
  }

  function getStorage() {
    try {
      return global && global.localStorage ? global.localStorage : null;
    } catch (e) {
      return null;
    }
  }

  function loadMemory() {
    var storage = getStorage();
    if (!storage) return emptyMemory();
    try {
      var raw = storage.getItem(MEMORY_KEY);
      return raw ? normalizeMemory(JSON.parse(raw)) : emptyMemory();
    } catch (e) {
      return emptyMemory();
    }
  }

  function saveMemory(mem) {
    var storage = getStorage();
    if (!storage) return mem;
    try {
      storage.setItem(MEMORY_KEY, JSON.stringify(normalizeMemory(mem)));
    } catch (e) {}
    return mem;
  }

  function peekMemory() {
    return loadMemory();
  }

  function resetMemory() {
    var storage = getStorage();
    if (storage) {
      try {
        storage.removeItem(MEMORY_KEY);
      } catch (e) {}
    }
    return emptyMemory();
  }

  /**
   * Count a page load as a visit. Returns the relation of *this* load to the
   * previous one so the hero can greet a returning visitor differently.
   */
  function rememberVisit(now) {
    var at = Number.isFinite(now) ? now : Date.now();
    var prev = loadMemory();
    var firstVisit = !prev.firstVisitAt || prev.visits === 0;
    var previousVisitAt = prev.lastVisitAt || 0;
    var daysAway = previousVisitAt > 0 ? Math.max(0, Math.floor((at - previousVisitAt) / 86400000)) : 0;
    var next = normalizeMemory(prev);
    if (!next.firstVisitAt) next.firstVisitAt = at;
    next.visits = Math.max(1, next.visits + 1);
    next.lastVisitAt = at;
    saveMemory(next);
    return {
      memory: next,
      firstVisit: firstVisit,
      isReturning: !firstVisit,
      previousVisitAt: previousVisitAt,
      daysAway: daysAway,
    };
  }

  function recordAppOpen(id, now) {
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(id)) return loadMemory();
    var at = Number.isFinite(now) ? now : Date.now();
    var mem = loadMemory();
    mem.openedApps[id] = (mem.openedApps[id] || 0) + 1;
    mem.lastActionAt = at;
    return saveMemory(mem);
  }

  function recordGameLaunch(id, now) {
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(id)) return loadMemory();
    var at = Number.isFinite(now) ? now : Date.now();
    var mem = loadMemory();
    mem.launchedGames[id] = (mem.launchedGames[id] || 0) + 1;
    mem.openedApps[id] = (mem.openedApps[id] || 0) + 1;
    mem.lastActionAt = at;
    return saveMemory(mem);
  }

  /* ── line catalogue ─────────────────────────────────────────────────── */

  var WEATHER_LINES = {
    snow: [
      'Слушай, сегодня холодно! Ты шапку-то надел?',
      'Снег за окном — красиво, но на дорогах скользко, аккуратнее.',
    ],
    rain: [
      'Не забудь зонтик, если куда-то собрался.',
      'Дождь за окном так и просит остаться дома с чаем.',
    ],
    cold: [
      'Слушай, сегодня холодно! Ты шапку-то надел?',
      'На улице холодно — шарф и перчатки сегодня не лишние.',
    ],
    hot: [
      'Жара сегодня! Не забудь воды и не сиди на солнце.',
      'Такая погода — повод для мороженого, а не для дедлайнов.',
    ],
    clear: [
      'Сегодня такая погода — грех сидеть дома.',
      'Солнце за окном — можно и проветриться.',
    ],
    cloud: [
      'Кажется, сегодня лучше остаться дома с чашкой кофе.',
      'Небо в облаках, зато дома уютно.',
    ],
    default: [
      'Кажется, сегодня лучше остаться дома с чашкой кофе.',
    ],
  };

  var TIME_LINES = {
    morning: ['О, доброе утро! Кофе уже был?', 'Утро доброе! Надеюсь, ты выспался.'],
    day: ['Ну что, как проходит день?', 'День в разгаре — как настроение?'],
    evening: ['День потихоньку подходит к концу.', 'Вечер — хорошее время, чтобы выдохнуть.'],
    night: ['Ты ещё не спишь? Ну ладно, я тоже.', 'Ночью тихо — самое время для идей.'],
  };

  var WEEKDAY_LINES = {
    friday: ['Ну что, дожили!', 'Пятница! Планы уже есть?'],
    monday: ['Ну что, снова за работу.', 'Понедельник — это просто начало новой недели.'],
    weekend: ['Наконец-то можно немного выдохнуть.', 'Выходной — законный повод ничего не делать.'],
    other: ['Середина недели — держимся.', 'Неделя идёт своим чередом.'],
  };

  var RETURNING_LINES = {
    long: ['Давно не виделись.', 'О, сколько лет, сколько зим!'],
    short: ['О, опять ты!', 'Ну что, продолжим исследовать?'],
  };

  // One-off / contextual reactions to what the visitor did in the phone.
  var ACTION_LINES = [
    {
      id: 'action:music-not-heard',
      text: 'Ты, кстати, мою музыку ещё не слушал.',
      once: true,
      when: function (ctx) { return !ctx.history.openedApps.music; },
    },
    {
      id: 'action:played-game',
      text: 'В прошлый раз мы с тобой в игру играли.',
      once: false,
      when: function (ctx) { return !!ctx.history.playedGames; },
    },
    {
      id: 'action:phone',
      text: 'Загляни в мой телефон, там кое-что интересное.',
      once: false,
      when: function () { return true; },
    },
  ];

  var AFTER_ACTION_LINES = [
    { match: /^app:music$/, id: 'after:music', text: 'Музыка — в телефоне. Надеюсь, я не оглушил тебя своим плейлистом 🙂' },
    { match: /^app:chat$/, id: 'after:chat', text: 'Чат — это тоже я. Отвечаю, когда могу.' },
    { match: /^app:radar$/, id: 'after:radar', text: 'Что-нибудь интересное нашёл в RADAR?' },
    { match: /^app:devfeed$/, id: 'after:devfeed', text: 'Лента DEV FEED затягивает, да?' },
    { match: /^game:(bagmen|kosmo)$/, id: 'after:game', text: 'Ну что, как тебе игра? Я старался не поддаваться.' },
  ];

  function weatherSlot(weather) {
    if (!weather || typeof weather !== 'object') return 'default';
    var kind = String(weather.kind || '').toLowerCase();
    var temp = Number(weather.temperature);
    if (kind === 'snow') return 'snow';
    if (kind === 'rain' || kind === 'storm') return 'rain';
    if (Number.isFinite(temp) && temp <= 5) return 'cold';
    if (Number.isFinite(temp) && temp >= 24) return 'hot';
    if (kind === 'clear') return 'clear';
    if (kind === 'cloud' || kind === 'fog') return 'cloud';
    return 'default';
  }

  function timeSlot(now) {
    var hour = now.getHours();
    if (hour >= 5 && hour < 12) return 'morning';
    if (hour >= 12 && hour < 17) return 'day';
    if (hour >= 17 && hour < 23) return 'evening';
    return 'night';
  }

  function weekdaySlot(now) {
    var day = now.getDay();
    if (day === 1) return 'monday';
    if (day === 5) return 'friday';
    if (day === 0 || day === 6) return 'weekend';
    return 'other';
  }

  function weightedPick(items, random) {
    var total = 0;
    for (var i = 0; i < items.length; i++) total += Math.max(0, items[i].weight);
    if (total <= 0) return items[0] || null;
    var r = (typeof random === 'function' ? random() : Math.random()) * total;
    for (var j = 0; j < items.length; j++) {
      r -= Math.max(0, items[j].weight);
      if (r < 0) return items[j];
    }
    return items[items.length - 1];
  }

  function collectCandidates(ctx) {
    var items = [];
    var seenMessages = ctx.seenMessages || [];
    var addLine = function (category, subcategory, id, text, weight, once) {
      items.push({ category: category, subcategory: subcategory, id: id, text: text, weight: weight, once: !!once });
    };

    var weatherKey = weatherSlot(ctx.weather);
    if (weatherKey !== 'default') {
      var weatherWeight = weatherKey === 'snow' || weatherKey === 'rain' || weatherKey === 'cold' || weatherKey === 'hot' ? 3 : 1;
      (WEATHER_LINES[weatherKey] || []).forEach(function (text, index) {
        addLine('weather', weatherKey, 'weather:' + weatherKey + ':' + index, text, weatherWeight, false);
      });
    }

    var tSlot = timeSlot(ctx.now);
    (TIME_LINES[tSlot] || []).forEach(function (text, index) {
      addLine('time', tSlot, 'time:' + tSlot + ':' + index, text, 1, false);
    });

    var wSlot = weekdaySlot(ctx.now);
    if (wSlot === 'friday' || wSlot === 'monday' || wSlot === 'weekend') {
      (WEEKDAY_LINES[wSlot] || []).forEach(function (text, index) {
        addLine('weekday', wSlot, 'weekday:' + wSlot + ':' + index, text, 2, false);
      });
    }

    if (ctx.isReturning) {
      var returnKey = ctx.daysAway >= 3 ? 'long' : 'short';
      (RETURNING_LINES[returnKey] || []).forEach(function (text, index) {
        addLine('returning', returnKey, 'returning:' + returnKey + ':' + index, text, returnKey === 'long' ? 4 : 3, false);
      });
    }

    var hasHistory = Object.keys(ctx.history.openedApps).length > 0 || ctx.history.playedGames;
    ACTION_LINES.forEach(function (line) {
      if (!line.when(ctx)) return;
      if (line.once && seenMessages.indexOf(line.id) !== -1) return;
      var weight = ctx.isReturning || hasHistory ? 2 : 1;
      addLine('action', line.id, line.id, line.text, weight, line.once);
    });

    return items;
  }

  function pickLine(items, memory, random) {
    if (!items.length) return null;
    var recent = memory.recentLines || [];
    var lastCategory = memory.lastLineCategory || '';
    var fresh = items.filter(function (item) { return recent.indexOf(item.id) === -1; });
    var pool = fresh.length ? fresh : items;
    // Prefer a different category than the previous bubble when possible.
    var different = pool.filter(function (item) { return item.category !== lastCategory; });
    if (different.length) pool = different;
    return weightedPick(pool, random);
  }

  function rememberLine(mem, item, now) {
    var at = Number.isFinite(now) ? now : Date.now();
    var recent = mem.recentLines.filter(function (id) { return id !== item.id; });
    recent.push(item.id);
    mem.recentLines = recent.slice(-RECENT_MAX);
    mem.lastLineId = item.id;
    mem.lastLineText = item.text;
    mem.lastLineCategory = item.category;
    mem.lastLineAt = at;
    if (item.once && mem.seenMessages.indexOf(item.id) === -1) mem.seenMessages.push(item.id);
  }

  /**
   * Choose the one contextual bubble for a restored/returning visit.
   * ctx: { weather?, now?, isReturning?, daysAway?, random? }
   */
  function composeGreeting(ctx) {
    var input = ctx && typeof ctx === 'object' ? ctx : {};
    var now = Number.isFinite(input.now) ? new Date(input.now) : new Date();
    var mem = loadMemory();
    var prepared = {
      weather: input.weather || null,
      now: now,
      isReturning: !!input.isReturning,
      daysAway: Math.max(0, Number(input.daysAway) || 0),
      history: {
        openedApps: mem.openedApps,
        playedGames: Object.keys(mem.launchedGames).length > 0,
      },
      seenMessages: mem.seenMessages,
    };
    var item = pickLine(collectCandidates(prepared), mem, input.random);
    if (!item) return null;
    rememberLine(mem, item, now.getTime());
    saveMemory(mem);
    return { id: item.id, category: item.category, subcategory: item.subcategory, text: item.text };
  }

  /**
   * Short reaction after the visitor closes the phone. `actions` is a list such
   * as ['app:music', 'game:bagmen']. Returns null if there is nothing new/fitting.
   */
  function composeActionReaction(actions, now) {
    var at = Number.isFinite(now) ? now : Date.now();
    if (!Array.isArray(actions) || !actions.length) return null;
    var mem = loadMemory();
    var line = null;
    for (var i = actions.length - 1; i >= 0 && !line; i--) {
      var action = String(actions[i] || '');
      for (var j = 0; j < AFTER_ACTION_LINES.length; j++) {
        var candidate = AFTER_ACTION_LINES[j];
        if (!candidate.match.test(action)) continue;
        if (mem.seenMessages.indexOf(candidate.id) !== -1) continue;
        if (mem.recentLines.indexOf(candidate.id) !== -1) continue;
        line = { id: candidate.id, category: 'after-action', subcategory: action, text: candidate.text, once: true };
        break;
      }
    }
    if (!line) return null;
    rememberLine(mem, line, at);
    if (mem.seenMessages.indexOf(line.id) === -1) mem.seenMessages.push(line.id);
    saveMemory(mem);
    return { id: line.id, category: line.category, subcategory: line.subcategory, text: line.text };
  }

  var api = {
    MEMORY_KEY: MEMORY_KEY,
    loadMemory: loadMemory,
    peekMemory: peekMemory,
    resetMemory: resetMemory,
    rememberVisit: rememberVisit,
    recordAppOpen: recordAppOpen,
    recordGameLaunch: recordGameLaunch,
    weatherSlot: weatherSlot,
    timeSlot: timeSlot,
    weekdaySlot: weekdaySlot,
    composeGreeting: composeGreeting,
    composeActionReaction: composeActionReaction,
    _lines: {
      weather: WEATHER_LINES,
      time: TIME_LINES,
      weekday: WEEKDAY_LINES,
      returning: RETURNING_LINES,
      actions: ACTION_LINES,
      afterAction: AFTER_ACTION_LINES,
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (global) global.VitaliMascotBrain = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
