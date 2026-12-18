/* Космобаг — синтезированные звуки и оригинальные чиптюн-лупы на WebAudio. */
(function () {
  'use strict';

  var ctx = null, master = null, musicGain = null, sfxGain = null, noiseBuf = null;
  var enabled = true, current = null, seqTimer = null, step = 0, nextTime = 0;
  var paused = false, lastShot = 0;

  function ensure() {
    try {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = enabled ? 0.42 : 0;
        var comp = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;
        if (comp) { comp.threshold.value = -18; comp.ratio.value = 6; master.connect(comp); comp.connect(ctx.destination); }
        else master.connect(ctx.destination);
        musicGain = ctx.createGain(); musicGain.gain.value = 0.34; musicGain.connect(master);
        sfxGain = ctx.createGain(); sfxGain.gain.value = 0.62; sfxGain.connect(master);
        var len = Math.floor(ctx.sampleRate * 1.2);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended' && !paused) ctx.resume().catch(function () {});
      return true;
    } catch (e) { return false; }
  }

  function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  function tone(dest, freq, start, dur, type, vol, slideTo) {
    if (!ctx) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(dest);
    o.start(start); o.stop(start + dur + 0.03);
  }

  function noise(dest, start, dur, vol, filterFrom, filterTo, q) {
    if (!ctx || !noiseBuf) return;
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(filterFrom || 1800, start);
    if (filterTo) f.frequency.exponentialRampToValueAtTime(Math.max(60, filterTo), start + dur);
    f.Q.value = q || 0.7;
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(start, Math.random() * 0.3); src.stop(start + dur + 0.03);
  }

  function sfx(name, arg) {
    if (!enabled || !ensure() || !ctx) return;
    var t = ctx.currentTime + 0.001;
    switch (name) {
      case 'shoot':
        if (t - lastShot < 0.055) return;
        lastShot = t;
        tone(sfxGain, 920, t, 0.055, 'square', 0.065, 480);
        break;
      case 'laser':
        if (t - lastShot < 0.07) return;
        lastShot = t;
        tone(sfxGain, 1500, t, 0.11, 'sawtooth', 0.075, 420);
        tone(sfxGain, 760, t, 0.08, 'square', 0.045, 280);
        break;
      case 'missile':
        noise(sfxGain, t, 0.16, 0.09, 900, 200);
        break;
      case 'hit':
        tone(sfxGain, 320, t, 0.045, 'square', 0.05, 150);
        break;
      case 'enemyDie':
        noise(sfxGain, t, 0.2, 0.16, 1400, 180);
        tone(sfxGain, 190, t, 0.16, 'square', 0.06, 70);
        break;
      case 'bigExplosion':
        noise(sfxGain, t, 0.55, 0.34, 2200, 70);
        tone(sfxGain, 110, t, 0.4, 'sawtooth', 0.15, 36);
        noise(sfxGain, t + 0.18, 0.35, 0.2, 1200, 80);
        break;
      case 'capsule':
        tone(sfxGain, 660, t, 0.07, 'triangle', 0.13);
        tone(sfxGain, 990, t + 0.06, 0.11, 'triangle', 0.13);
        break;
      case 'upgrade':
        [523, 659, 784, 1046].forEach(function (f, i) { tone(sfxGain, f, t + i * 0.065, 0.1, 'square', 0.1); });
        tone(sfxGain, 1568, t + 0.28, 0.18, 'triangle', 0.1);
        break;
      case 'deny':
        tone(sfxGain, 160, t, 0.12, 'square', 0.07, 110);
        break;
      case 'shieldHit':
        tone(sfxGain, 880, t, 0.18, 'triangle', 0.14, 260);
        noise(sfxGain, t, 0.18, 0.1, 3000, 500);
        break;
      case 'playerHit':
        noise(sfxGain, t, 0.4, 0.3, 1600, 90);
        tone(sfxGain, 420, t, 0.4, 'sawtooth', 0.14, 55);
        break;
      case 'warning':
        for (var i = 0; i < 3; i++) {
          var st = t + i * 0.8;
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(440, st);
          o.frequency.linearRampToValueAtTime(780, st + 0.36);
          o.frequency.linearRampToValueAtTime(440, st + 0.72);
          g.gain.setValueAtTime(0.0001, st);
          g.gain.linearRampToValueAtTime(0.08, st + 0.05);
          g.gain.setValueAtTime(0.08, st + 0.65);
          g.gain.exponentialRampToValueAtTime(0.0001, st + 0.76);
          o.connect(g); g.connect(sfxGain);
          o.start(st); o.stop(st + 0.78);
        }
        break;
      case 'bossExplosion':
        noise(sfxGain, t, 1.1, 0.4, 2400, 50);
        tone(sfxGain, 90, t, 0.8, 'sawtooth', 0.18, 28);
        for (var k = 0; k < 5; k++) noise(sfxGain, t + 0.15 + k * 0.18, 0.35, 0.2, 1500, 60);
        break;
      case 'victory':
        [523, 659, 784, 1046, 1318, 1568, 2093].forEach(function (f, i) { tone(sfxGain, f, t + i * 0.11, 0.28, i < 4 ? 'square' : 'triangle', 0.11); });
        tone(sfxGain, 1046, t + 0.85, 0.55, 'triangle', 0.12);
        break;
      case 'gameOver':
        [392, 330, 262, 196, 131].forEach(function (f, i) { tone(sfxGain, f, t + i * 0.22, 0.32, 'sawtooth', 0.11); });
        break;
    }
  }

  /* ── Оригинальные чиптюн-лупы (32 шага, восьмые) ───────────────────────── */
  var SONGS = {
    menu: {
      bpm: 100, bassType: 'triangle', leadType: 'sine', bassVol: 0.2, leadVol: 0.1, drums: false,
      bass: [45, 0, 45, 0, 52, 0, 45, 0, 43, 0, 43, 0, 50, 0, 43, 0, 41, 0, 41, 0, 48, 0, 41, 0, 43, 0, 43, 0, 45, 0, 47, 0],
      lead: [69, 0, 72, 0, 76, 0, 72, 0, 67, 0, 71, 0, 74, 0, 71, 0, 65, 0, 69, 0, 72, 0, 69, 0, 67, 0, 71, 0, 74, 0, 76, 0],
    },
    volcano: {
      bpm: 132, bassType: 'square', leadType: 'square', bassVol: 0.17, leadVol: 0.085, drums: true,
      bass: [45, 0, 45, 0, 48, 0, 45, 0, 50, 0, 48, 0, 45, 0, 43, 0, 41, 0, 41, 0, 45, 0, 48, 0, 50, 0, 52, 0, 50, 0, 48, 0],
      lead: [69, 72, 76, 72, 74, 72, 71, 69, 67, 71, 74, 71, 72, 69, 67, 65, 69, 72, 76, 79, 76, 74, 72, 71, 74, 72, 69, 67, 65, 64, 67, 69],
    },
    megalith: {
      bpm: 104, bassType: 'triangle', leadType: 'triangle', bassVol: 0.21, leadVol: 0.1, drums: false,
      bass: [50, 0, 50, 0, 57, 0, 50, 0, 48, 0, 48, 0, 55, 0, 48, 0, 46, 0, 46, 0, 53, 0, 46, 0, 48, 0, 48, 0, 55, 0, 57, 0],
      lead: [74, 0, 77, 76, 74, 0, 69, 0, 72, 0, 76, 74, 72, 0, 67, 0, 70, 0, 74, 72, 70, 0, 65, 0, 67, 0, 72, 74, 76, 0, 79, 0],
    },
    ocean: {
      bpm: 116, bassType: 'sine', leadType: 'triangle', bassVol: 0.2, leadVol: 0.105, drums: false,
      bass: [48, 0, 0, 48, 0, 0, 55, 0, 46, 0, 0, 46, 0, 0, 53, 0, 48, 0, 0, 48, 0, 0, 55, 0, 50, 0, 0, 50, 0, 0, 57, 0],
      lead: [72, 0, 75, 72, 76, 0, 79, 0, 70, 0, 74, 70, 77, 0, 81, 0, 72, 0, 76, 79, 84, 0, 79, 0, 77, 76, 74, 0, 72, 0, 70, 72],
    },
    reverse: {
      bpm: 128, bassType: 'sawtooth', leadType: 'square', bassVol: 0.15, leadVol: 0.075, drums: true,
      bass: [43, 0, 43, 46, 0, 43, 0, 50, 43, 0, 41, 0, 43, 0, 46, 0, 45, 0, 45, 48, 0, 45, 0, 52, 45, 0, 43, 0, 45, 0, 48, 0],
      lead: [79, 0, 78, 79, 0, 74, 0, 71, 79, 0, 77, 79, 0, 82, 0, 79, 81, 0, 79, 81, 0, 76, 0, 72, 81, 0, 79, 81, 0, 84, 0, 81],
    },
    core: {
      bpm: 138, bassType: 'square', leadType: 'sawtooth', bassVol: 0.17, leadVol: 0.075, drums: true,
      bass: [45, 45, 0, 45, 52, 0, 50, 0, 48, 48, 0, 48, 55, 0, 53, 0, 45, 45, 0, 45, 52, 0, 55, 0, 50, 0, 48, 0, 45, 0, 43, 0],
      lead: [81, 0, 76, 0, 81, 79, 76, 0, 79, 0, 74, 0, 79, 76, 72, 0, 81, 0, 84, 81, 79, 0, 76, 0, 77, 0, 81, 79, 76, 0, 74, 76],
    },
    boss: {
      bpm: 152, bassType: 'square', leadType: 'sawtooth', bassVol: 0.18, leadVol: 0.08, drums: true,
      bass: [40, 0, 40, 43, 0, 40, 0, 45, 40, 0, 40, 43, 0, 46, 45, 43, 41, 0, 41, 44, 0, 41, 0, 46, 41, 0, 41, 44, 0, 47, 46, 44],
      lead: [76, 79, 83, 79, 76, 79, 84, 83, 76, 79, 83, 86, 84, 83, 79, 76, 77, 81, 84, 81, 77, 81, 86, 84, 77, 81, 84, 88, 86, 84, 81, 79],
    },
  };

  function scheduleStep(song, idx, when) {
    var bassLen = song.bass.length, leadLen = song.lead.length;
    var b = song.bass[idx % bassLen];
    if (b) tone(musicGain, midi(b), when, 0.22, song.bassType, song.bassVol);
    var l = song.lead[idx % leadLen];
    if (l) tone(musicGain, midi(l), when, 0.19, song.leadType, song.leadVol);
    if (song.drums) {
      if (idx % 2 === 0) noise(musicGain, when, 0.05, 0.055, 5200, 5000, 1.2);
      if (idx % 8 === 0) tone(musicGain, 130, when, 0.11, 'sine', 0.13, 48);
    }
  }

  function tick() {
    if (!ctx || !current || paused || !SONGS[current]) return;
    var song = SONGS[current];
    var stepDur = 60 / song.bpm / 2;
    if (nextTime < ctx.currentTime - 0.5) nextTime = ctx.currentTime + 0.05;
    while (nextTime < ctx.currentTime + 0.22) {
      scheduleStep(song, step, nextTime);
      step++;
      nextTime += stepDur;
    }
  }

  function playMusic(name) {
    if (current === name && seqTimer) return;
    stopMusic();
    current = name;
    paused = false;
    if (!enabled) return;
    if (!ensure() || !ctx) return;
    step = 0;
    nextTime = ctx.currentTime + 0.06;
    seqTimer = window.setInterval(tick, 90);
  }

  function stopMusic() {
    if (seqTimer) { window.clearInterval(seqTimer); seqTimer = null; }
    current = null;
    paused = false;
  }

  function pauseMusic() {
    paused = true;
    if (ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) {} }
  }

  function resumeMusic() {
    paused = false;
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    if (current && enabled) {
      if (!seqTimer) seqTimer = window.setInterval(tick, 90);
      if (ctx) nextTime = ctx.currentTime + 0.06;
    }
  }

  function setEnabled(v) {
    enabled = !!v;
    try { localStorage.setItem('kosmobag-sound', enabled ? '1' : '0'); } catch (e) {}
    if (!ensure() || !ctx) return;
    master.gain.setTargetAtTime(enabled ? 0.42 : 0, ctx.currentTime, 0.03);
    if (enabled) {
      if (current && !seqTimer) { nextTime = ctx.currentTime + 0.06; seqTimer = window.setInterval(tick, 90); }
      resumeMusic();
    } else {
      if (seqTimer) { window.clearInterval(seqTimer); seqTimer = null; }
    }
  }

  try {
    if (localStorage.getItem('kosmobag-sound') === '0') enabled = false;
  } catch (e) {}

  window.KosmoAudio = {
    ensure: ensure,
    playMusic: playMusic,
    stopMusic: stopMusic,
    pauseMusic: pauseMusic,
    resumeMusic: resumeMusic,
    setEnabled: setEnabled,
    isEnabled: function () { return enabled; },
    get currentSong() { return current; },
    get isPaused() { return paused; },
    get contextState() { return ctx ? ctx.state : 'none'; },
    sfx: sfx,
  };
  ['shoot', 'laser', 'missile', 'hit', 'enemyDie', 'bigExplosion', 'capsule', 'upgrade', 'deny', 'shieldHit', 'playerHit', 'warning', 'bossExplosion', 'victory', 'gameOver'].forEach(function (n) {
    window.KosmoAudio[n] = function () { sfx(n); };
  });
})();
