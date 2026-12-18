/* Космобаг — 5 уровней, 4 сцены, 3 босса. Волны заданы детерминированно. */
(function () {
  'use strict';

  var GROUND = 636;

  function line(list, t, type, ys, gap, extra) {
    for (var i = 0; i < ys.length; i++) {
      var s = { t: +(t + i * gap).toFixed(2), type: type, y: ys[i] };
      if (extra) for (var k in extra) s[k] = extra[k];
      list.push(s);
    }
  }

  function level1() {
    var w = [];
    line(w, 0.7, 'bug', [190, 255, 320, 385], 0.34, { amp: 36, speed: 150 });
    w.push({ t: 2.5, type: 'glitch404', y: 190 }, { t: 2.9, type: 'glitch404', y: 480 });
    line(w, 4.1, 'bug', [250, 355, 460], 0.3, { amp: 64, speed: 170 });
    w.push({ t: 5.0, type: 'bug', y: 420, carrier: true, amp: 42, speed: 145 });
    w.push({ t: 6.2, type: 'merge', y: 230 }, { t: 6.85, type: 'merge', y: 470 });
    w.push({ t: 8.0, type: 'overflow', y: GROUND - 38, ground: true });
    line(w, 8.4, 'bug', [150, 205], 0.26, { amp: 22, speed: 150 });
    w.push({ t: 10.35, type: 'glitch404', y: 300, carrier: true });
    line(w, 11.5, 'null', [170, 290, 410, 520], 0.31, { amp: 100, speed: 205 });
    w.push({ t: 13.1, type: 'merge', y: 250 }, { t: 13.55, type: 'leak', y: 430 });
    w.push({ t: 14.8, type: 'overflow', y: GROUND - 38, ground: true });
    w.push({ t: 15.15, type: 'glitch404', y: 200 }, { t: 15.55, type: 'glitch404', y: 445 });
    w.push({ t: 16.75, type: 'null', y: 240, carrier: true, amp: 90, speed: 215 });
    line(w, 18.1, 'bug', [200, 300, 400, 500], 0.26, { amp: 52, speed: 160 });
    w.push({ t: 19.75, type: 'merge', y: 400, carrier: true });
    w.push({ t: 20.55, type: 'glitch404', y: 230 }, { t: 20.85, type: 'glitch404', y: 460 });
    return w;
  }

  function level2() {
    var w = [];
    line(w, 0.7, 'bug', [180, 180, 470, 470], 0.42, { amp: 70, speed: 140 });
    w.push({ t: 2.4, type: 'leak', y: 270 }, { t: 2.85, type: 'leak', y: 420 });
    line(w, 4.0, 'null', [160, 300, 440, 540], 0.34, { amp: 95, speed: 195 });
    w.push({ t: 5.4, type: 'glitch404', y: 250, carrier: true });
    w.push({ t: 6.9, type: 'overflow', y: GROUND - 38, ground: true });
    line(w, 7.3, 'bug', [220, 340, 460], 0.32, { amp: 58, speed: 158 });
    w.push({ t: 9.2, type: 'merge', y: 200 }, { t: 9.7, type: 'merge', y: 450 });
    w.push({ t: 10.7, type: 'leak', y: 330, carrier: true });
    line(w, 12.0, 'bug', [150, 250, 350, 450, 540], 0.3, { amp: 46, speed: 165 });
    w.push({ t: 13.7, type: 'overflow', y: GROUND - 38, ground: true });
    w.push({ t: 14.1, type: 'glitch404', y: 190 }, { t: 14.45, type: 'glitch404', y: 410 });
    w.push({ t: 15.5, type: 'null', y: 280, carrier: true, amp: 110, speed: 205 });
    line(w, 16.9, 'leak', [220, 340, 460], 0.36, {});
    w.push({ t: 18.4, type: 'merge', y: 260 }, { t: 18.85, type: 'merge', y: 500 });
    w.push({ t: 19.8, type: 'glitch404', y: 320, carrier: true });
    line(w, 21.0, 'bug', [200, 300, 400], 0.3, { amp: 52, speed: 165 });
    w.push({ t: 22.1, type: 'overflow', y: GROUND - 38, ground: true });
    return w;
  }

  function level3() {
    var w = [];
    line(w, 0.6, 'leak', [200, 300, 400, 500], 0.34, {});
    w.push({ t: 2.4, type: 'merge', y: 250 }, { t: 2.9, type: 'merge', y: 470 });
    w.push({ t: 4.0, type: 'glitch404', y: 190 }, { t: 4.35, type: 'glitch404', y: 430 });
    w.push({ t: 5.1, type: 'leak', y: 340, carrier: true });
    line(w, 6.4, 'null', [150, 280, 410, 520], 0.3, { amp: 105, speed: 215 });
    w.push({ t: 7.9, type: 'overflow', y: GROUND - 38, ground: true });
    w.push({ t: 8.4, type: 'glitch404', y: 240, carrier: true });
    line(w, 9.7, 'bug', [180, 280, 380, 480], 0.28, { amp: 62, speed: 170 });
    w.push({ t: 11.3, type: 'merge', y: 200 }, { t: 11.75, type: 'merge', y: 420 }, { t: 12.15, type: 'merge', y: 540 });
    w.push({ t: 13.2, type: 'leak', y: 330, carrier: true });
    line(w, 14.4, 'leak', [160, 260, 360, 460], 0.32, {});
    w.push({ t: 16.0, type: 'overflow', y: GROUND - 38, ground: true }, { t: 16.5, type: 'overflow', y: GROUND - 38, ground: true });
    w.push({ t: 17.1, type: 'null', y: 220, carrier: true, amp: 90, speed: 220 });
    line(w, 18.4, 'glitch404', [200, 360, 500], 0.36, {});
    w.push({ t: 19.8, type: 'merge', y: 330, carrier: true });
    line(w, 21.0, 'null', [180, 330, 480], 0.32, { amp: 100, speed: 220 });
    w.push({ t: 22.3, type: 'leak', y: 260 }, { t: 22.7, type: 'leak', y: 440 });
    return w;
  }

  function level4() {
    // Обратный поток: враги летят слева направо, корабль развёрнут влево.
    var w = [];
    line(w, 0.6, 'bug', [200, 300, 400, 500], 0.33, { amp: 48, speed: 160 });
    w.push({ t: 2.2, type: 'null', y: 240, carrier: true, amp: 100, speed: 220 });
    w.push({ t: 3.5, type: 'merge', y: 200 }, { t: 3.95, type: 'merge', y: 460 });
    w.push({ t: 5.0, type: 'glitch404', y: 320 }, { t: 5.4, type: 'leak', y: 440 });
    line(w, 6.5, 'bug', [160, 270, 380, 490, 560], 0.26, { amp: 55, speed: 175 });
    w.push({ t: 8.0, type: 'overflow', y: GROUND - 38, ground: true });
    w.push({ t: 8.6, type: 'glitch404', y: 240, carrier: true });
    w.push({ t: 9.9, type: 'leak', y: 200 }, { t: 10.25, type: 'leak', y: 340 }, { t: 10.6, type: 'leak', y: 480 });
    line(w, 11.8, 'null', [150, 290, 430, 540], 0.29, { amp: 100, speed: 225 });
    w.push({ t: 13.4, type: 'merge', y: 300, carrier: true });
    w.push({ t: 14.5, type: 'overflow', y: GROUND - 38, ground: true }, { t: 15.0, type: 'glitch404', y: 450 });
    line(w, 15.9, 'bug', [180, 300, 420, 540], 0.27, { amp: 50, speed: 175 });
    w.push({ t: 17.4, type: 'glitch404', y: 210, carrier: true });
    w.push({ t: 18.6, type: 'merge', y: 220 }, { t: 19.0, type: 'merge', y: 470 });
    w.push({ t: 20.0, type: 'null', y: 350, carrier: true, amp: 110, speed: 225 });
    line(w, 21.1, 'bug', [220, 320, 420], 0.28, { amp: 48, speed: 170 });
    w.push({ t: 22.3, type: 'glitch404', y: 300 }, { t: 22.6, type: 'glitch404', y: 480 });
    return w;
  }

  function level5() {
    var w = [];
    line(w, 0.6, 'null', [160, 280, 400, 520], 0.3, { amp: 105, speed: 220 });
    w.push({ t: 2.0, type: 'glitch404', y: 220 }, { t: 2.35, type: 'glitch404', y: 470 });
    w.push({ t: 3.2, type: 'merge', y: 250, carrier: true });
    line(w, 4.4, 'bug', [170, 270, 370, 470, 550], 0.25, { amp: 56, speed: 180 });
    w.push({ t: 6.0, type: 'overflow', y: GROUND - 38, ground: true }, { t: 6.45, type: 'overflow', y: GROUND - 38, ground: true });
    w.push({ t: 7.1, type: 'leak', y: 300, carrier: true });
    line(w, 8.2, 'glitch404', [190, 340, 490], 0.35, {});
    w.push({ t: 9.6, type: 'merge', y: 220 }, { t: 10.0, type: 'merge', y: 460 });
    w.push({ t: 10.9, type: 'null', y: 260, carrier: true, amp: 95, speed: 230 });
    line(w, 12.0, 'leak', [180, 300, 420, 530], 0.3, {});
    w.push({ t: 13.6, type: 'overflow', y: GROUND - 38, ground: true });
    w.push({ t: 14.1, type: 'merge', y: 200 }, { t: 14.4, type: 'merge', y: 470 });
    line(w, 15.7, 'bug', [160, 260, 360, 460, 550], 0.23, { amp: 50, speed: 185 });
    w.push({ t: 17.3, type: 'glitch404', y: 280, carrier: true });
    line(w, 18.4, 'null', [180, 330, 480], 0.28, { amp: 105, speed: 230 });
    w.push({ t: 19.8, type: 'merge', y: 250 }, { t: 20.15, type: 'merge', y: 450 });
    w.push({ t: 21.0, type: 'leak', y: 350, carrier: true });
    line(w, 22.2, 'glitch404', [200, 360, 510], 0.32, {});
    line(w, 23.4, 'bug', [220, 330, 440], 0.26, { amp: 55, speed: 185 });
    w.push({ t: 24.4, type: 'overflow', y: GROUND - 38, ground: true });
    w.push({ t: 25.0, type: 'null', y: 250, carrier: true, amp: 100, speed: 235 });
    return w;
  }

  var LEVELS = [
    {
      id: 1, title: 'ДАТА-ВУЛКАН', kicker: 'уровень 1 · дата-вулкан',
      scene: 'volcano', bg: 'assets/bg/volcano.webp', music: 'volcano',
      scroll: 105, duration: 22.2, boss: 'core',
      bossName: 'ЯДРО', bossKicker: 'босс 1 · хранитель ядра',
      reverse: false, waves: level1(),
    },
    {
      id: 2, title: 'МЕГАЛИТЫ НАСЛЕДИЯ', kicker: 'уровень 2 · мегалиты наследия',
      scene: 'megalith', bg: 'assets/bg/megalith.webp', music: 'megalith',
      scroll: 72, duration: 24.0, boss: null,
      bossName: null, bossKicker: null,
      reverse: false, drift: true, waves: level2(),
    },
    {
      id: 3, title: 'ОКЕАН УТЕЧЕК', kicker: 'уровень 3 · океан утечек',
      scene: 'ocean', bg: 'assets/bg/ocean.webp', music: 'ocean',
      scroll: 118, duration: 24.8, boss: 'hydra',
      bossName: 'ГИДРА КОНФЛИКТОВ', bossKicker: 'босс 2 · две головы, один баг',
      reverse: false, waves: level3(),
    },
    {
      id: 4, title: 'ОБРАТНЫЙ ПОТОК', kicker: 'уровень 4 · обратный поток',
      scene: 'volcano', bg: 'assets/bg/volcano.webp', music: 'reverse',
      scroll: 112, duration: 24.0, boss: null,
      bossName: null, bossKicker: null,
      reverse: true, glitch: true, waves: level4(),
    },
    {
      id: 5, title: 'ПРОД-ЯДРО', kicker: 'уровень 5 · прод-ядро',
      scene: 'core', bg: 'assets/bg/core.webp', music: 'core',
      scroll: 126, duration: 27.2, boss: 'nullbrain',
      bossName: 'NULL BRAIN', bossKicker: 'финальный босс · ядро всех багов',
      reverse: false, waves: level5(),
    },
  ];

  LEVELS.forEach(function (lvl) {
    lvl.waves.sort(function (a, b) { return a.t - b.t; });
  });

  window.KOSMO_LEVELS = LEVELS;
  window.KOSMO_GROUND = GROUND;
})();
