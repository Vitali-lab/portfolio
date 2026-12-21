/* «За пределами кода» — процедурный WebAudio-саундтрек и SFX. */
(function () {
  'use strict'

  const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 }
  const n = (name) => {
    if (!name) return 0
    const m = /^([A-G]#?)(-?\d)$/.exec(name)
    if (!m) return 0
    return 440 * Math.pow(2, (NOTE[m[1]] + (parseInt(m[2], 10) + 1) * 12 - 69) / 12)
  }

  // 16-шаговые паттерны: 0 — пауза. Мелодии намеренно короткие и зацикленные.
  const SCENES = {
    title: {
      stepMs: 190,
      lead: ['E4', 0, 'G4', 'B4', 0, 'A4', 'G4', 0, 'D4', 0, 'G4', 'A4', 0, 'B4', 0, 0],
      bass: ['E2', 0, 0, 0, 'C2', 0, 0, 0, 'G2', 0, 0, 0, 'D2', 0, 0, 0],
      leadType: 'triangle', leadGain: 0.17, bassGain: 0.22, pad: ['E3', 'B3', 'E4'], padGain: 0.04,
    },
    office: {
      stepMs: 170,
      lead: ['A4', 0, 'C5', 0, 'E5', 0, 'D5', 'C5', 0, 'A4', 0, 'G4', 'A4', 0, 0, 0],
      bass: ['A2', 0, 0, 'A2', 0, 0, 'F2', 0, 0, 0, 'C3', 0, 0, 0, 'G2', 0],
      leadType: 'square', leadGain: 0.06, bassGain: 0.16,
      keys: [1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0], pad: ['A2', 'E3', 'C4'], padGain: 0.035,
    },
    forest: {
      stepMs: 230,
      lead: ['E4', 0, 0, 'G4', 'B4', 0, 'A4', 0, 0, 'G4', 'E4', 0, 'D4', 0, 0, 0],
      bass: ['E2', 0, 0, 0, 0, 0, 'G2', 0, 'C3', 0, 0, 0, 'D3', 0, 0, 0],
      leadType: 'sine', leadGain: 0.19, bassGain: 0.14, bird: [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
      pad: ['E3', 'B3', 'D4'], padGain: 0.045,
    },
    village: {
      stepMs: 205,
      lead: ['G4', 'A4', 'B4', 0, 'D5', 0, 'B4', 'A4', 'G4', 0, 'E4', 'G4', 'A4', 0, 0, 0],
      bass: ['G2', 0, 0, 'D3', 0, 0, 'C3', 0, 0, 'G2', 0, 0, 'D3', 0, 'C3', 0],
      leadType: 'triangle', leadGain: 0.18, bassGain: 0.13, bird: [1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
      pad: ['G3', 'B3', 'D4'], padGain: 0.04, softDrum: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    },
    corrupted: {
      stepMs: 175,
      lead: ['E4', 0, 'F4', 0, 'E4', 'D#4', 0, 'A3', 0, 'C4', 'D#4', 0, 'E4', 0, 0, 0],
      bass: ['E2', 0, 'E2', 0, 0, 'F2', 0, 0, 'E2', 0, 0, 'C2', 0, 'D2', 0, 0],
      leadType: 'sawtooth', leadGain: 0.08, bassGain: 0.19, detune: 18, glitch: [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      pad: ['E2', 'B2', 'F3'], padGain: 0.055, softDrum: [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1],
    },
    mine: {
      stepMs: 245,
      lead: ['D4', 0, 0, 'A4', 0, 0, 'F4', 0, 'E4', 0, 0, 'D4', 0, 'C4', 0, 0],
      bass: ['D2', 0, 0, 0, 0, 0, 'D2', 0, 'A#1', 0, 0, 0, 'C2', 0, 0, 0],
      leadType: 'sine', leadGain: 0.18, bassGain: 0.18, echo: true, chime: [0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1],
      pad: ['D3', 'A3', 'F4'], padGain: 0.04, softDrum: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0],
    },
    lab: {
      stepMs: 160,
      lead: ['C5', 0, 'G4', 'D#5', 0, 'A#4', 'F4', 0, 'C5', 0, 'G4', 'D#5', 0, 'D5', 0, 0],
      bass: ['C2', 0, 0, 0, 'G2', 0, 0, 0, 'C2', 0, 0, 0, 'D#2', 0, 0, 0],
      leadType: 'square', leadGain: 0.055, bassGain: 0.17, drone: ['C2', 'G2'], droneGain: 0.06,
      pad: ['C3', 'G3', 'D#4'], padGain: 0.04, softDrum: [1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0],
    },
    boss: {
      stepMs: 120,
      lead: ['E4', 'F4', 'E4', 'D#4', 'E4', 0, 'B4', 0, 'A4', 'G4', 'A4', 'A#4', 'A4', 0, 'E4', 0],
      bass: ['E2', 0, 'E2', 0, 'F2', 0, 'E2', 0, 'E2', 0, 'E2', 0, 'C2', 0, 'D2', 0],
      leadType: 'sawtooth', leadGain: 0.085, bassGain: 0.24, detune: 10, fastDrum: [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0],
      pad: ['E2', 'B2', 'F3'], padGain: 0.06,
    },
    ending: {
      stepMs: 210,
      lead: ['C5', 0, 'E5', 'G5', 0, 'E5', 'D5', 0, 'C5', 0, 'G4', 'A4', 'B4', 0, 'C5', 0],
      bass: ['C2', 0, 0, 0, 'A2', 0, 0, 0, 'F2', 0, 0, 0, 'G2', 0, 0, 0],
      leadType: 'triangle', leadGain: 0.17, bassGain: 0.14, pad: ['C3', 'G3', 'E4'], padGain: 0.05,
    },
  }

  class CoderiaAudio {
    constructor() {
      this.ctx = null
      this.master = null
      this.music = null
      this.sfxBus = null
      this.enabled = true
      this.scene = null
      this.sceneDef = null
      this.step = 0
      this.timer = null
      this.bossPhase = 1
      this.padTimer = null
    }

    ensure() {
      if (this.ctx) return this.ctx
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      try {
        this.ctx = new AC()
        this.master = this.ctx.createGain()
        this.master.gain.value = this.enabled ? 0.55 : 0
        this.master.connect(this.ctx.destination)
        this.music = this.ctx.createGain()
        this.music.gain.value = 0.85
        this.music.connect(this.master)
        this.sfxBus = this.ctx.createGain()
        this.sfxBus.gain.value = 0.9
        this.sfxBus.connect(this.master)
        // мягкая задержка для шахты и финала
        this.delay = this.ctx.createDelay(0.6)
        this.delay.delayTime.value = 0.24
        this.delayFb = this.ctx.createGain()
        this.delayFb.gain.value = 0.28
        this.delayWet = this.ctx.createGain()
        this.delayWet.gain.value = 0
        this.delay.connect(this.delayFb)
        this.delayFb.connect(this.delay)
        this.delay.connect(this.delayWet)
        this.delayWet.connect(this.music)
      } catch (e) {
        this.ctx = null
      }
      return this.ctx
    }

    unlock() {
      const ctx = this.ensure()
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {})
      if (ctx && this.enabled && !this.timer && this.scene) this.startLoop()
    }

    setEnabled(on) {
      this.enabled = !!on
      if (this.master && this.ctx) {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime)
        this.master.gain.setTargetAtTime(this.enabled ? 0.55 : 0, this.ctx.currentTime, 0.04)
      }
      if (this.enabled) this.unlock()
      else if (this.timer) {
        window.clearInterval(this.timer)
        this.timer = null
      }
    }

    setScene(name) {
      if (this.scene === name) return
      this.scene = name
      this.sceneDef = SCENES[name] || null
      this.step = 0
      this.bossPhase = 1
      if (this.padTimer) {
        window.clearInterval(this.padTimer)
        this.padTimer = null
      }
      if (this.timer) {
        window.clearInterval(this.timer)
        this.timer = null
      }
      if (!this.sceneDef) return
      if (this.delayWet && this.ctx) {
        this.delayWet.gain.setTargetAtTime(this.sceneDef.echo ? 0.5 : 0, this.ctx.currentTime, 0.1)
      }
      if (this.enabled && this.ctx) {
        this.startLoop()
        if (this.sceneDef.pad) this.playPad()
      }
    }

    setBossPhase(p) {
      this.bossPhase = Math.max(1, Math.min(3, p || 1))
      if (this.scene === 'boss' && this.timer && this.enabled) {
        window.clearInterval(this.timer)
        this.timer = null
        this.startLoop()
      }
    }

    startLoop() {
      if (this.timer || !this.enabled || !this.ctx || !this.sceneDef) return
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
      const def = this.sceneDef
      let ms = def.stepMs
      if (this.scene === 'boss') ms = Math.round(ms / (0.9 + this.bossPhase * 0.12))
      if (this.scene === 'corrupted' && this.bossPhase > 1) ms = Math.round(ms * 0.88)
      this.timer = window.setInterval(() => this.tick(), ms)
      this.tick()
      if (def.pad && !this.padTimer) {
        this.padTimer = window.setInterval(() => this.playPad(), 4200)
      }
    }

    tick() {
      const def = this.sceneDef
      if (!def || !this.ctx || !this.enabled) return
      const s = this.step++ % 16
      const now = this.ctx.currentTime + 0.02
      const lead = def.lead && def.lead[s]
      if (lead) {
        const f = n(lead)
        this.note(f, def.leadType || 'triangle', def.stepMs / 1000 * 1.9, def.leadGain || 0.12, this.music, now, def.detune)
      }
      const bass = def.bass && def.bass[s]
      if (bass) this.note(n(bass), 'triangle', def.stepMs / 1000 * 2.4, def.bassGain || 0.16, this.music, now)
      if (def.keys && def.keys[s]) this.keyClick(now)
      if (def.bird && def.bird[s]) this.bird(now)
      if (def.chime && def.chime[s]) this.chime(now)
      if (def.glitch && def.glitch[s]) this.glitch(now, 0.03)
      if (def.softDrum && def.softDrum[s]) this.kick(now, 0.035)
      if (def.fastDrum && def.fastDrum[s]) this.kick(now, 0.075)
      if (this.scene === 'boss' && s % 4 === 0) this.hihat(now, 0.022)
      if (this.scene === 'corrupted' && s % 8 === 4) this.glitch(now, 0.04)
    }

    playPad() {
      const def = this.sceneDef
      if (!def || !def.pad || !this.ctx || !this.enabled) return
      const now = this.ctx.currentTime + 0.03
      def.pad.forEach((name, i) => {
        const f = n(name)
        if (!f) return
        const osc = this.ctx.createOscillator()
        const g = this.ctx.createGain()
        osc.type = i === 0 ? 'sine' : 'triangle'
        osc.frequency.value = f
        osc.detune.value = (i - 1) * 6
        g.gain.setValueAtTime(0.0001, now)
        g.gain.linearRampToValueAtTime(def.padGain || 0.04, now + 1.2)
        g.gain.linearRampToValueAtTime(0.0001, now + 4.4)
        osc.connect(g)
        g.connect(this.music)
        osc.start(now)
        osc.stop(now + 4.5)
      })
    }

    note(freq, type, dur, gain, dest, when, detune) {
      if (!freq || !this.ctx) return
      const t = when == null ? this.ctx.currentTime : when
      const osc = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      osc.type = type || 'triangle'
      osc.frequency.setValueAtTime(freq, t)
      if (detune) osc.detune.value = detune
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(gain, t + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      osc.connect(g)
      g.connect(dest || this.music)
      if (this.delayWet && this.sceneDef && this.sceneDef.echo) g.connect(this.delay)
      osc.start(t)
      osc.stop(t + dur + 0.03)
    }

    sweep(f1, f2, dur, type, gain) {
      if (!this.ctx || !this.enabled) return
      const t = this.ctx.currentTime
      const osc = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      osc.type = type || 'square'
      osc.frequency.setValueAtTime(f1, t)
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur)
      g.gain.setValueAtTime(gain || 0.08, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      osc.connect(g)
      g.connect(this.sfxBus)
      osc.start(t)
      osc.stop(t + dur + 0.02)
    }

    noiseBuf(dur) {
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur))
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
      return buf
    }

    noise(dur, gain, freq, q, type) {
      if (!this.ctx || !this.enabled) return
      const t = this.ctx.currentTime
      const src = this.ctx.createBufferSource()
      src.buffer = this.noiseBuf(dur)
      const filter = this.ctx.createBiquadFilter()
      filter.type = type || 'bandpass'
      filter.frequency.value = freq || 1000
      filter.Q.value = q || 0.8
      const g = this.ctx.createGain()
      g.gain.setValueAtTime(gain || 0.08, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      src.connect(filter)
      filter.connect(g)
      g.connect(this.sfxBus)
      src.start(t)
    }

    keyClick(when) {
      if (!this.ctx) return
      const t = when + Math.random() * 0.02
      const osc = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      osc.type = 'square'
      osc.frequency.value = 1100 + Math.random() * 500
      g.gain.setValueAtTime(0.018, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.025)
      osc.connect(g)
      g.connect(this.music)
      osc.start(t)
      osc.stop(t + 0.035)
    }

    bird(when) {
      if (!this.ctx) return
      const t = when + 0.02
      const f = 2100 + Math.random() * 700
      const osc = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, t)
      osc.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.07)
      osc.frequency.exponentialRampToValueAtTime(f * 0.95, t + 0.16)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(this.scene === 'village' ? 0.035 : 0.03, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
      osc.connect(g)
      g.connect(this.music)
      osc.start(t)
      osc.stop(t + 0.2)
    }

    chime(when) {
      if (!this.ctx) return
      const t = when + 0.02
      const f = [1320, 1760, 990, 1480][Math.floor(Math.random() * 4)]
      const osc = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = f
      g.gain.setValueAtTime(0.045, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
      osc.connect(g)
      g.connect(this.music)
      if (this.delayWet) g.connect(this.delay)
      osc.start(t)
      osc.stop(t + 0.6)
    }

    glitch(when, gain) {
      if (!this.ctx) return
      const t = when + 0.01
      for (let i = 0; i < 3; i++) {
        const osc = this.ctx.createOscillator()
        const g = this.ctx.createGain()
        osc.type = 'square'
        osc.frequency.value = 80 + Math.random() * 900
        const st = t + i * 0.028
        g.gain.setValueAtTime(gain || 0.03, st)
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.025)
        osc.connect(g)
        g.connect(this.music)
        osc.start(st)
        osc.stop(st + 0.03)
      }
    }

    kick(when, gain) {
      if (!this.ctx) return
      const t = when + 0.01
      const osc = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(130, t)
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.11)
      g.gain.setValueAtTime(gain || 0.06, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13)
      osc.connect(g)
      g.connect(this.music)
      osc.start(t)
      osc.stop(t + 0.15)
    }

    hihat(when, gain) {
      if (!this.ctx) return
      const t = when + 0.01
      const src = this.ctx.createBufferSource()
      src.buffer = this.noiseBuf(0.035)
      const hp = this.ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 5000
      const g = this.ctx.createGain()
      g.gain.setValueAtTime(gain || 0.025, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035)
      src.connect(hp)
      hp.connect(g)
      g.connect(this.music)
      src.start(t)
    }

    sfx(name) {
      if (!this.enabled) return
      const ctx = this.ensure()
      if (!ctx) return
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      const t = ctx.currentTime
      switch (name) {
        case 'ui':
          this.sweep(620, 880, 0.07, 'square', 0.045)
          break
        case 'confirm':
          this.note(660, 'square', 0.08, 0.06, this.sfxBus, t)
          this.note(990, 'square', 0.12, 0.06, this.sfxBus, t + 0.07)
          break
        case 'cancel':
          this.note(440, 'square', 0.08, 0.05, this.sfxBus, t)
          this.note(330, 'square', 0.12, 0.05, this.sfxBus, t + 0.06)
          break
        case 'blip':
          this.note(520 + Math.random() * 80, 'square', 0.025, 0.022, this.sfxBus, t)
          break
        case 'talk':
          this.sweep(300, 420, 0.08, 'triangle', 0.05)
          break
        case 'step':
          this.noise(0.04, 0.025, 320, 1.2, 'lowpass')
          break
        case 'attack':
          this.sweep(700, 180, 0.12, 'sawtooth', 0.075)
          this.noise(0.08, 0.05, 1800, 1)
          break
        case 'hit':
          this.sweep(240, 70, 0.14, 'square', 0.085)
          this.noise(0.1, 0.07, 600, 0.8, 'lowpass')
          break
        case 'hurt':
          this.sweep(170, 60, 0.24, 'sawtooth', 0.1)
          break
        case 'dodge':
          this.sweep(1100, 300, 0.16, 'sine', 0.06)
          this.noise(0.12, 0.035, 2400, 2)
          break
        case 'special':
          this.sweep(180, 1400, 0.22, 'sawtooth', 0.08)
          this.sweep(1400, 320, 0.28, 'triangle', 0.07)
          this.noise(0.3, 0.06, 900, 0.6)
          break
        case 'debug':
          this.note(880, 'sine', 0.16, 0.07, this.sfxBus, t)
          this.note(1320, 'sine', 0.22, 0.06, this.sfxBus, t + 0.08)
          this.sweep(400, 1500, 0.2, 'sine', 0.035)
          break
        case 'pickup':
          this.note(880, 'triangle', 0.09, 0.08, this.sfxBus, t)
          this.note(1320, 'triangle', 0.14, 0.08, this.sfxBus, t + 0.07)
          break
        case 'shard':
          this.note(1100, 'sine', 0.06, 0.05, this.sfxBus, t)
          this.note(1540, 'sine', 0.1, 0.045, this.sfxBus, t + 0.04)
          break
        case 'potion':
          for (let i = 0; i < 3; i++) this.sweep(380 + i * 140, 620 + i * 160, 0.09, 'sine', 0.055)
          break
        case 'portal':
          this.sweep(120, 900, 0.55, 'sawtooth', 0.06)
          this.sweep(900, 220, 0.5, 'sine', 0.06)
          break
        case 'glitch':
          if (this.sceneDef === null) {
            this.glitch(t, 0.08)
            this.glitch(t + 0.15, 0.06)
          }
          for (let i = 0; i < 5; i++) {
            const osc = ctx.createOscillator()
            const g = ctx.createGain()
            osc.type = 'square'
            osc.frequency.value = 90 + Math.random() * 1500
            const st = t + i * 0.055
            g.gain.setValueAtTime(0.07, st)
            g.gain.exponentialRampToValueAtTime(0.0001, st + 0.05)
            osc.connect(g)
            g.connect(this.sfxBus)
            osc.start(st)
            osc.stop(st + 0.055)
          }
          break
        case 'lever':
          this.noise(0.06, 0.1, 500, 1.5, 'lowpass')
          this.sweep(180, 110, 0.11, 'square', 0.07)
          break
        case 'gate':
          this.noise(0.25, 0.08, 240, 0.8, 'lowpass')
          this.sweep(310, 140, 0.28, 'square', 0.06)
          this.sweep(140, 90, 0.36, 'triangle', 0.08)
          break
        case 'chest':
          this.sweep(220, 520, 0.15, 'triangle', 0.07)
          this.note(880, 'sine', 0.14, 0.06, this.sfxBus, t + 0.1)
          break
        case 'bosshit':
          this.sweep(160, 55, 0.2, 'sawtooth', 0.11)
          this.noise(0.12, 0.08, 320, 0.7, 'lowpass')
          break
        case 'phase':
          this.sweep(90, 700, 0.45, 'sawtooth', 0.1)
          this.noise(0.5, 0.1, 700, 0.5)
          this.sweep(1200, 120, 0.6, 'square', 0.06)
          break
        case 'explosion':
          this.noise(0.7, 0.18, 420, 0.4, 'lowpass')
          this.sweep(180, 35, 0.65, 'sawtooth', 0.13)
          break
        case 'error':
          this.sweep(320, 110, 0.2, 'square', 0.08)
          this.sweep(110, 320, 0.2, 'square', 0.06)
          break
        default:
          break
      }
    }
  }

  window.CoderiaAudio = new CoderiaAudio()
})()
