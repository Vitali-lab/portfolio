/* Tiny WebAudio synth for «Багмен» — no audio files needed. */
(function () {
  'use strict';

  function GameAudio() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.chompFlip = false;
  }

  GameAudio.prototype.unlock = function () {
    if (this.muted) return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.2;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(function () {});
    }
    return this.ctx;
  };

  GameAudio.prototype.tone = function (freq, freq2, dur, type, gain, delay) {
    if (this.muted) return;
    var ctx = this.unlock();
    if (!ctx) return;
    var t0 = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var env = ctx.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freq2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t0 + dur);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, gain || 0.25), t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  };

  GameAudio.prototype.setMuted = function (muted) {
    this.muted = !!muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.2;
  };

  GameAudio.prototype.chomp = function () {
    this.chompFlip = !this.chompFlip;
    if (this.chompFlip) this.tone(190, 130, 0.055, 'square', 0.1);
    else this.tone(150, 105, 0.055, 'square', 0.1);
  };

  GameAudio.prototype.power = function () {
    var notes = [392, 523, 659, 784, 988];
    for (var i = 0; i < notes.length; i++) {
      this.tone(notes[i], null, 0.11, 'triangle', 0.22, i * 0.055);
    }
  };

  GameAudio.prototype.eatGhost = function () {
    this.tone(280, 920, 0.22, 'sawtooth', 0.16);
    this.tone(1100, 1500, 0.12, 'triangle', 0.18, 0.14);
  };

  GameAudio.prototype.bonus = function () {
    var notes = [659, 880, 1047, 1319];
    for (var i = 0; i < notes.length; i++) {
      this.tone(notes[i], null, 0.1, 'triangle', 0.2, i * 0.07);
    }
  };

  GameAudio.prototype.ready = function () {
    var notes = [392, 523, 659, 784, 659, 784, 988];
    var times = [0, 0.11, 0.22, 0.33, 0.48, 0.59, 0.7];
    for (var i = 0; i < notes.length; i++) {
      this.tone(notes[i], null, 0.12, 'triangle', 0.18, times[i]);
    }
  };

  GameAudio.prototype.levelClear = function () {
    var notes = [523, 659, 784, 1047, 1319, 1568];
    for (var i = 0; i < notes.length; i++) {
      this.tone(notes[i], null, 0.16, 'triangle', 0.2, i * 0.1);
    }
  };

  GameAudio.prototype.death = function () {
    var notes = [520, 430, 350, 280, 210, 150];
    for (var i = 0; i < notes.length; i++) {
      this.tone(notes[i], notes[i] * 0.8, 0.16, 'sawtooth', 0.14, i * 0.12);
    }
  };

  GameAudio.prototype.extraLife = function () {
    var notes = [784, 988, 1175, 1568];
    for (var i = 0; i < notes.length; i++) {
      this.tone(notes[i], null, 0.12, 'triangle', 0.2, i * 0.075);
    }
  };

  GameAudio.prototype.shieldBreak = function () {
    this.tone(660, 180, 0.28, 'sawtooth', 0.15);
    this.tone(990, 1380, 0.14, 'triangle', 0.17, 0.06);
  };

  window.GameAudio = GameAudio;
})();
