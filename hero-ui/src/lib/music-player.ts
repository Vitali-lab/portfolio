/*
 * MUSIC — one session-wide WebAudio player synthesized entirely in the browser.
 *
 * No external audio files, keys or licenses: each track is rendered offline
 * from oscillators/noise (four playlists × three short loops) and cached as an
 * AudioBuffer. The module owns the only AudioContext/AudioBufferSourceNode, so
 * reopening the phone app reuses the same playback state; music keeps playing
 * when the app or the whole phone is closed.
 */
export type MusicPlaylistId = 'focus' | 'chill' | 'arcade' | 'nightdrive'
export type MusicStyle = MusicPlaylistId
export type MusicStatus = 'paused' | 'loading' | 'playing' | 'error'

export type MusicTrack = {
  id: string
  title: string
  artist: string
  duration: number
  bpm: number
  bars: number
  style: MusicStyle
  root: number
  progression: number[]
  variant: number
  coverShift: number
}

export type MusicPlaylist = {
  id: MusicPlaylistId
  name: string
  tagline: string
  description: string
  cover: [string, string, string]
  tracks: MusicTrack[]
}

export type MusicState = {
  instanceId: string
  playlistId: MusicPlaylistId
  playlist: MusicPlaylist
  trackIndex: number
  track: MusicTrack
  status: MusicStatus
  isPlaying: boolean
  currentTime: number
  duration: number
  volume: number
  error: string | null
}

type TrackInput = Omit<MusicTrack, 'duration' | 'style'> & { style?: MusicStyle }

function makeTrack(style: MusicStyle, input: TrackInput): MusicTrack {
  const duration = input.bars * 4 * (60 / input.bpm)
  return { ...input, style, duration }
}

export const MUSIC_PLAYLISTS: MusicPlaylist[] = [
  {
    id: 'focus',
    name: 'Focus',
    tagline: 'спокойная электроника',
    description: 'Мягкие пэды и ровный арпеджио для концентрации.',
    cover: ['#0b2239', '#155e75', '#7de2d1'],
    tracks: [
      makeTrack('focus', { id: 'focus-1', title: 'Тихий фокус', artist: 'Vitali.LAB Synth', bpm: 72, bars: 6, root: 48, progression: [0, -3, 5, 2], variant: 0, coverShift: 0 }),
      makeTrack('focus', { id: 'focus-2', title: 'Глубина', artist: 'Vitali.LAB Synth', bpm: 68, bars: 6, root: 50, progression: [0, 3, -2, 5], variant: 1, coverShift: 38 }),
      makeTrack('focus', { id: 'focus-3', title: 'Ровный пульс', artist: 'Vitali.LAB Synth', bpm: 76, bars: 6, root: 47, progression: [0, -5, 3, 0], variant: 2, coverShift: -34 }),
    ],
  },
  {
    id: 'chill',
    name: 'Chill',
    tagline: 'lo-fi и тёплый ламповый бит',
    description: 'Приглушённые аккорды, мягкий бит и немного уюта.',
    cover: ['#2e173f', '#9d4b73', '#ffc6a8'],
    tracks: [
      makeTrack('chill', { id: 'chill-1', title: 'Лоу-фай вечер', artist: 'Vitali.LAB Synth', bpm: 80, bars: 6, root: 50, progression: [0, -4, 3, -2], variant: 0, coverShift: 0 }),
      makeTrack('chill', { id: 'chill-2', title: 'Тёплый шум', artist: 'Vitali.LAB Synth', bpm: 76, bars: 6, root: 53, progression: [0, 5, 3, -2], variant: 1, coverShift: 42 }),
      makeTrack('chill', { id: 'chill-3', title: 'Кофе и дождь', artist: 'Vitali.LAB Synth', bpm: 82, bars: 6, root: 48, progression: [0, -2, 5, 3], variant: 2, coverShift: -30 }),
    ],
  },
  {
    id: 'arcade',
    name: 'Arcade',
    tagline: 'ретро и 8-бит',
    description: 'Быстрые квадратные арпеджио и бит из детства.',
    cover: ['#140a3a', '#5127c9', '#23e3ff'],
    tracks: [
      makeTrack('arcade', { id: 'arcade-1', title: 'Восемь бит', artist: 'Vitali.LAB Synth', bpm: 120, bars: 8, root: 60, progression: [0, 0, 5, 7], variant: 0, coverShift: 0 }),
      makeTrack('arcade', { id: 'arcade-2', title: 'Пиксельный рывок', artist: 'Vitali.LAB Synth', bpm: 140, bars: 8, root: 62, progression: [0, 3, 5, -2], variant: 1, coverShift: 36 }),
      makeTrack('arcade', { id: 'arcade-3', title: 'Бонус-жизнь', artist: 'Vitali.LAB Synth', bpm: 128, bars: 8, root: 57, progression: [0, 7, 5, 3], variant: 2, coverShift: -32 }),
    ],
  },
  {
    id: 'nightdrive',
    name: 'Night Drive',
    tagline: 'synthwave для ночной трассы',
    description: 'Неоновые басы, пэды и ровный пульс ночного города.',
    cover: ['#130626', '#7b2cbf', '#ff2e93'],
    tracks: [
      makeTrack('nightdrive', { id: 'nightdrive-1', title: 'Ночная трасса', artist: 'Vitali.LAB Synth', bpm: 100, bars: 5, root: 45, progression: [0, -2, -4, -5, 0], variant: 0, coverShift: 0 }),
      makeTrack('nightdrive', { id: 'nightdrive-2', title: 'Неон в зеркале', artist: 'Vitali.LAB Synth', bpm: 104, bars: 5, root: 47, progression: [0, 3, 0, -2, -5], variant: 1, coverShift: 44 }),
      makeTrack('nightdrive', { id: 'nightdrive-3', title: 'Городские огни', artist: 'Vitali.LAB Synth', bpm: 96, bars: 5, root: 43, progression: [0, -3, -5, -2, 0], variant: 2, coverShift: -36 }),
    ],
  },
]

const SESSION_KEY = 'vitaly-music-session-v1'
const SAMPLE_RATE = 44100
const INSTANCE_ID = `music-${Math.random().toString(36).slice(2, 10)}`

export function findPlaylist(id: string): MusicPlaylist | undefined {
  return MUSIC_PLAYLISTS.find((playlist) => playlist.id === id)
}

export function formatMusicTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

/* ── session storage (state survives a page reload, paused) ─────────────── */

type SavedSession = { playlistId: MusicPlaylistId; trackIndex: number; currentTime: number; volume: number }

function loadSession(): Partial<SavedSession> {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return {}
    const playlist = findPlaylist(raw.playlistId)
    if (!playlist) return {}
    const index = Number(raw.trackIndex)
    const trackIndex = Number.isInteger(index) && index >= 0 && index < playlist.tracks.length ? index : 0
    const volume = Number(raw.volume)
    const time = Number(raw.currentTime)
    return {
      playlistId: playlist.id,
      trackIndex,
      currentTime: Number.isFinite(time) ? Math.max(0, Math.min(playlist.tracks[trackIndex].duration - 0.05, time)) : 0,
      volume: Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.72,
    }
  } catch {
    return {}
  }
}

function createInitialState(): MusicState {
  const saved = loadSession()
  const playlist = (saved.playlistId && findPlaylist(saved.playlistId)) || MUSIC_PLAYLISTS[0]
  const trackIndex = saved.trackIndex && saved.trackIndex < playlist.tracks.length ? saved.trackIndex : 0
  const track = playlist.tracks[trackIndex]
  return {
    instanceId: INSTANCE_ID,
    playlistId: playlist.id,
    playlist,
    trackIndex,
    track,
    status: 'paused',
    isPlaying: false,
    currentTime: saved.currentTime ?? 0,
    duration: track.duration,
    volume: saved.volume ?? 0.72,
    error: null,
  }
}

/* ── offline synthesis ──────────────────────────────────────────────────── */

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

const CHORD_MIN7 = [0, 3, 7, 10]
const CHORD_MAJ7 = [0, 4, 7, 11]
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10]
const ARP_PATTERNS = [
  [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 6, 5, 4, 3, 2],
  [0, 3, 2, 4, 1, 3, 5, 4, 0, 2, 4, 3, 6, 5, 4, 2],
  [4, 2, 0, 2, 3, 5, 4, 2, 6, 4, 2, 3, 5, 4, 2, 0],
]

async function renderTrack(track: MusicTrack): Promise<AudioBuffer> {
  if (typeof OfflineAudioContext === 'undefined') throw new Error('WebAudio недоступен')
  const duration = track.duration
  const length = Math.max(1, Math.ceil(duration * SAMPLE_RATE))
  const ctx = new OfflineAudioContext(2, length, SAMPLE_RATE)
  const master = ctx.createGain()
  master.gain.setValueAtTime(0.0001, 0)
  master.gain.linearRampToValueAtTime(0.82, 0.035)
  master.gain.setValueAtTime(0.82, Math.max(0.04, duration - 0.08))
  master.gain.linearRampToValueAtTime(0.0001, duration)
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -16
  comp.knee.value = 20
  comp.ratio.value = 3
  comp.attack.value = 0.006
  comp.release.value = 0.2
  master.connect(comp)
  comp.connect(ctx.destination)

  const noise = ctx.createBuffer(1, SAMPLE_RATE * 2, SAMPLE_RATE)
  const noiseData = noise.getChannelData(0)
  let seed = 1337 + track.variant * 977
  for (let i = 0; i < noiseData.length; i++) {
    seed = (seed * 16807) % 2147483647
    noiseData[i] = (seed / 2147483647) * 2 - 1
  }

  const route = (node: AudioNode, pan: number) => {
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner()
      panner.pan.value = Math.max(-1, Math.min(1, pan))
      node.connect(panner)
      panner.connect(master)
    } else {
      node.connect(master)
    }
  }

  type ToneOptions = {
    wave?: OscillatorType
    midi: number
    start: number
    dur: number
    gain: number
    attack?: number
    decay?: number
    release?: number
    detune?: number
    pan?: number
    filter?: number
    filterType?: BiquadFilterType
    filterEnd?: number
    q?: number
  }
  const tone = (opts: ToneOptions) => {
    const start = Math.max(0, opts.start)
    const dur = Math.max(0.03, Math.min(opts.dur, duration - start))
    if (dur <= 0.03) return
    const end = start + dur
    const attack = Math.min(opts.attack ?? 0.012, dur * 0.3)
    const release = Math.min(opts.release ?? 0.12, dur * 0.3)
    const holdEnd = end - release
    const sustain = opts.decay ? Math.max(0.0002, opts.gain * 0.42) : Math.max(0.0002, opts.gain)
    const osc = ctx.createOscillator()
    osc.type = opts.wave || 'sine'
    osc.frequency.setValueAtTime(midiToHz(opts.midi), start)
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, start)
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, start)
    env.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), start + attack)
    let releaseStart = Math.max(start + attack, holdEnd)
    if (opts.decay) {
      const decayEnd = Math.min(holdEnd, start + attack + opts.decay)
      if (decayEnd > start + attack + 0.001) {
        env.gain.exponentialRampToValueAtTime(sustain, decayEnd)
        releaseStart = decayEnd
      }
    }
    if (holdEnd > releaseStart + 0.001) {
      env.gain.setValueAtTime(sustain, holdEnd)
      releaseStart = holdEnd
    }
    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(end, releaseStart + 0.01))
    let tail: AudioNode = osc
    if (opts.filter) {
      const filter = ctx.createBiquadFilter()
      filter.type = opts.filterType || 'lowpass'
      filter.frequency.setValueAtTime(opts.filter, start)
      if (opts.filterEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(80, opts.filterEnd), end)
      filter.Q.value = opts.q ?? 0.8
      tail.connect(filter)
      tail = filter
    }
    tail.connect(env)
    route(env, opts.pan || 0)
    osc.start(start)
    osc.stop(end + 0.02)
  }

  const noiseHit = (start: number, dur: number, gain: number, filterType: BiquadFilterType, freq: number, pan = 0) => {
    const t = Math.max(0, start)
    const d = Math.max(0.02, Math.min(dur, duration - t))
    if (d <= 0.02) return
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = filterType
    filter.frequency.value = freq
    filter.Q.value = 0.7
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(gain, t + 0.004)
    env.gain.exponentialRampToValueAtTime(0.0001, t + d)
    src.connect(filter)
    filter.connect(env)
    route(env, pan)
    src.start(t, Math.random() * 1.2, d + 0.02)
    src.stop(t + d + 0.02)
  }

  const kick = (start: number, gain = 0.42) => {
    const t = Math.max(0, start)
    if (t >= duration - 0.1) return
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(148, t)
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.13)
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(gain, t + 0.006)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
    osc.connect(env)
    env.connect(master)
    osc.start(t)
    osc.stop(t + 0.32)
  }

  const snare = (start: number, gain = 0.16) => {
    noiseHit(start, 0.16, gain, 'highpass', 1200)
    tone({ wave: 'triangle', midi: 55, start, dur: 0.11, gain: gain * 0.55, attack: 0.003, release: 0.08, filter: 900 })
  }

  const hat = (start: number, gain = 0.06, open = false) => {
    noiseHit(start, open ? 0.14 : 0.045, gain, 'highpass', 6200, (Math.random() - 0.5) * 0.5)
  }

  const pad = (start: number, rootMidi: number, intervals: number[], dur: number, gain: number, wave: OscillatorType, cutoff: number) => {
    intervals.forEach((interval, i) => {
      tone({ wave, midi: rootMidi + interval, start, dur, gain, attack: Math.min(0.5, dur * 0.35), release: Math.min(0.8, dur * 0.45), filter: cutoff, pan: (i - 1.5) * 0.14 })
      tone({ wave, midi: rootMidi + interval, start, dur, gain: gain * 0.55, attack: Math.min(0.5, dur * 0.35), release: Math.min(0.8, dur * 0.45), detune: 7, filter: cutoff, pan: (1.5 - i) * 0.12 })
    })
  }

  const beat = 60 / track.bpm
  const bar = beat * 4
  const bars = Math.round(duration / bar)
  const root = track.root
  const prog = track.progression
  const shift = track.variant * 2

  for (let b = 0; b < bars; b++) {
    const t0 = b * bar
    const chordRoot = root + prog[b % prog.length]

    if (track.style === 'focus') {
      pad(t0, chordRoot + 12, CHORD_MIN7, bar * 0.97, 0.034, 'triangle', 900)
      // soft pulse
      kick(t0, 0.11)
      if (b % 2 === 1) kick(t0 + beat * 2, 0.07)
      // gentle arpeggio 8ths
      const arp = ARP_PATTERNS[track.variant % ARP_PATTERNS.length]
      for (let s = 0; s < 8; s++) {
        const idx = arp[(s + shift) % arp.length] % MINOR_SCALE.length
        const note = chordRoot + 24 + MINOR_SCALE[idx] + (s % 4 === 3 ? 12 : 0)
        tone({ wave: 'triangle', midi: note, start: t0 + s * beat * 0.5, dur: beat * 0.46, gain: 0.055, attack: 0.015, release: 0.18, filter: 1900, pan: s % 2 ? 0.28 : -0.28 })
      }
      // long bass notes
      tone({ wave: 'sine', midi: chordRoot - 12, start: t0, dur: beat * 2.2, gain: 0.13, attack: 0.05, release: 0.35 })
      tone({ wave: 'sine', midi: chordRoot - 12, start: t0 + beat * 2.5, dur: beat * 1.35, gain: 0.085, attack: 0.05, release: 0.25 })
    } else if (track.style === 'chill') {
      const chord = b % 2 === 0 ? CHORD_MAJ7 : CHORD_MIN7
      pad(t0, chordRoot + 12, chord, bar * 0.98, 0.032, 'sine', 1050)
      // lazy electric-piano stabs on 1 and the "and" of 2
      ;[0, 1.5, 2.5].forEach((offset, i) => {
        const note = chordRoot + 24 + chord[(i + track.variant) % chord.length] + (i === 2 ? 12 : 0)
        tone({ wave: 'triangle', midi: note, start: t0 + offset * beat, dur: beat * 0.85, gain: 0.07, attack: 0.02, decay: 0.3, release: 0.3, filter: 1500, pan: i === 1 ? 0.25 : -0.18 })
      })
      // lo-fi drums
      kick(t0, 0.25)
      snare(t0 + beat, 0.075)
      kick(t0 + beat * 2.5, 0.17)
      snare(t0 + beat * 3, 0.085)
      hat(t0, 0.035)
      hat(t0 + beat * 0.75, 0.027)
      hat(t0 + beat * 1.5, 0.033)
      hat(t0 + beat * 2.25, 0.026)
      hat(t0 + beat * 3.25, 0.032)
      // warm bass
      tone({ wave: 'triangle', midi: chordRoot - 12, start: t0, dur: beat * 1.7, gain: 0.125, attack: 0.025, release: 0.25, filter: 420 })
      tone({ wave: 'triangle', midi: chordRoot - 12, start: t0 + beat * 2.5, dur: beat * 1.3, gain: 0.095, attack: 0.03, release: 0.22, filter: 380 })
    } else if (track.style === 'arcade') {
      const arp = ARP_PATTERNS[track.variant % ARP_PATTERNS.length]
      // fast square arpeggio (16ths)
      for (let s = 0; s < 16; s++) {
        const idx = arp[(s + b * 2 + shift) % arp.length] % MINOR_SCALE.length
        const octave = s % 8 >= 4 ? 12 : 0
        const note = chordRoot + 12 + MINOR_SCALE[idx] + octave
        tone({ wave: 'square', midi: note, start: t0 + s * beat * 0.25, dur: beat * 0.22, gain: 0.042, attack: 0.004, release: 0.05, filter: 2400, pan: s % 2 ? 0.36 : -0.36 })
      }
      // bassline 8ths
      for (let s = 0; s < 8; s++) {
        const note = chordRoot - 12 + (s % 4 === 2 ? 7 : 0)
        tone({ wave: 'triangle', midi: note, start: t0 + s * beat * 0.5, dur: beat * 0.42, gain: 0.115, attack: 0.004, release: 0.06 })
      }
      // drums
      for (let q = 0; q < 4; q++) kick(t0 + q * beat, q % 2 === 0 ? 0.3 : 0.24)
      snare(t0 + beat, 0.11)
      snare(t0 + beat * 3, 0.11)
      for (let s = 0; s < 8; s++) hat(t0 + s * beat * 0.5, s % 2 ? 0.03 : 0.045)
    } else {
      // nightdrive: synthwave pads + driving bass + four-on-the-floor
      pad(t0, chordRoot + 12, CHORD_MIN7, bar * 0.98, 0.04, 'sawtooth', 1250)
      const arp = ARP_PATTERNS[track.variant % ARP_PATTERNS.length]
      for (let s = 0; s < 16; s++) {
        const idx = arp[(s + b + shift) % arp.length] % MINOR_SCALE.length
        tone({ wave: 'sawtooth', midi: chordRoot + 24 + MINOR_SCALE[idx], start: t0 + s * beat * 0.25, dur: beat * 0.22, gain: 0.035, attack: 0.006, release: 0.09, filter: 2200, filterEnd: 900, pan: s % 2 ? 0.3 : -0.3 })
      }
      for (let s = 0; s < 8; s++) {
        const note = chordRoot - 12 + (s % 4 === 3 ? 12 : 0)
        tone({ wave: 'sawtooth', midi: note, start: t0 + s * beat * 0.5, dur: beat * 0.42, gain: 0.11, attack: 0.006, release: 0.08, filter: 520, q: 1.4 })
      }
      for (let q = 0; q < 4; q++) kick(t0 + q * beat, 0.36)
      snare(t0 + beat, 0.14)
      snare(t0 + beat * 3, 0.14)
      for (let s = 0; s < 8; s++) hat(t0 + s * beat * 0.5, s % 2 ? 0.04 : 0.055)
      // sparse lead motif on every second bar
      if (b % 2 === 1) {
        const motif = [0, 4, 2, 5, 3]
        motif.forEach((idx, i) => {
          tone({ wave: 'triangle', midi: chordRoot + 24 + MINOR_SCALE[idx % MINOR_SCALE.length], start: t0 + i * beat * 0.75, dur: beat * 0.7, gain: 0.06, attack: 0.02, release: 0.25, filter: 2600, pan: -0.12 })
        })
      }
    }
  }

  return ctx.startRendering()
}

/* ── singleton player ───────────────────────────────────────────────────── */

const listeners = new Set<(next: MusicState) => void>()
let state: MusicState = createInitialState()
let audioCtx: AudioContext | null = null
let masterGain: GainNode | null = null
let sourceNode: AudioBufferSourceNode | null = null
let startedAt = 0
let offsetAtStart = 0
let playToken = 0
let desiredPlaying = false
let tickTimer: number | null = null
let tickCount = 0
let contextsCreated = 0
const bufferCache = new Map<string, AudioBuffer>()
const bufferPromises = new Map<string, Promise<AudioBuffer>>()

function emit() {
  for (const listener of listeners) {
    try { listener(state) } catch {}
  }
}

function update(patch: Partial<MusicState>) {
  state = { ...state, ...patch }
  emit()
}

function saveSession() {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      playlistId: state.playlistId,
      trackIndex: state.trackIndex,
      currentTime: state.currentTime,
      volume: state.volume,
    }))
  } catch {}
}

function ensureContext(): AudioContext {
  if (audioCtx) return audioCtx
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) throw new Error('WebAudio недоступен')
  audioCtx = new Ctor()
  contextsCreated++
  masterGain = audioCtx.createGain()
  masterGain.gain.value = state.volume
  masterGain.connect(audioCtx.destination)
  return audioCtx
}

function stopSource() {
  if (!sourceNode) return
  try { sourceNode.onended = null } catch {}
  try { sourceNode.stop() } catch {}
  try { sourceNode.disconnect() } catch {}
  sourceNode = null
}

function stopTicker() {
  if (tickTimer !== null) {
    window.clearInterval(tickTimer)
    tickTimer = null
  }
}

function currentPosition(): number {
  if (state.status === 'playing' && sourceNode && audioCtx) {
    return Math.max(0, Math.min(state.duration, offsetAtStart + Math.max(0, audioCtx.currentTime - startedAt)))
  }
  return state.currentTime
}

function startTicker() {
  stopTicker()
  tickCount = 0
  tickTimer = window.setInterval(() => {
    if (!state.isPlaying || state.status !== 'playing' || !audioCtx || !sourceNode) return
    const pos = currentPosition()
    if (pos >= state.duration - 0.04) {
      void advanceTrack(1)
      return
    }
    update({ currentTime: pos })
    tickCount++
    if (tickCount % 5 === 0) saveSession()
  }, 200)
}

function getBuffer(track: MusicTrack): Promise<AudioBuffer> {
  const cached = bufferCache.get(track.id)
  if (cached) return Promise.resolve(cached)
  let pending = bufferPromises.get(track.id)
  if (!pending) {
    pending = renderTrack(track)
      .then((buffer) => {
        bufferCache.set(track.id, buffer)
        bufferPromises.delete(track.id)
        return buffer
      })
      .catch((err) => {
        bufferPromises.delete(track.id)
        throw err
      })
    bufferPromises.set(track.id, pending)
  }
  return pending
}

async function startCurrentTrack(fromTime: number) {
  const token = ++playToken
  stopSource()
  const track = state.track
  const startAt = Math.max(0, Math.min(track.duration - 0.05, fromTime))
  state = { ...state, status: 'loading', isPlaying: true, currentTime: startAt, duration: track.duration, error: null }
  emit()
  try {
    const ctx = ensureContext()
    if (ctx.state === 'suspended') {
      try { await ctx.resume() } catch {}
    }
    const buffer = await getBuffer(track)
    if (token !== playToken || !desiredPlaying) return
    if (!masterGain) throw new Error('WebAudio недоступен')
    masterGain.gain.setTargetAtTime(state.volume, ctx.currentTime, 0.02)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.connect(masterGain)
    const offset = Math.max(0, Math.min(buffer.duration - 0.03, startAt))
    src.start(0, offset)
    sourceNode = src
    startedAt = ctx.currentTime
    offsetAtStart = offset
    state = { ...state, status: 'playing', isPlaying: true, currentTime: offset, duration: track.duration, error: null }
    emit()
    saveSession()
    startTicker()
    // Gently warm the next track after playback starts so skipping feels instant.
    window.setTimeout(() => {
      if (!state.isPlaying) return
      const next = state.playlist.tracks[(state.trackIndex + 1) % state.playlist.tracks.length]
      if (!bufferCache.has(next.id) && !bufferPromises.has(next.id)) void getBuffer(next).catch(() => {})
    }, 1400)
  } catch (err) {
    if (token !== playToken) return
    stopTicker()
    sourceNode = null
    state = {
      ...state,
      status: 'error',
      isPlaying: false,
      error: err instanceof Error ? err.message : 'Не удалось запустить трек',
    }
    emit()
  }
}

async function advanceTrack(delta: number) {
  const wasPlaying = state.isPlaying || state.status === 'loading'
  desiredPlaying = wasPlaying
  playToken++
  stopSource()
  stopTicker()
  const playlist = state.playlist
  const trackIndex = (state.trackIndex + delta + playlist.tracks.length) % playlist.tracks.length
  const track = playlist.tracks[trackIndex]
  state = {
    ...state,
    trackIndex,
    track,
    currentTime: 0,
    duration: track.duration,
    status: wasPlaying ? 'loading' : 'paused',
    isPlaying: wasPlaying,
    error: null,
  }
  emit()
  saveSession()
  if (wasPlaying) await startCurrentTrack(0)
}

/* ── public API ─────────────────────────────────────────────────────────── */

export function getMusicState(): MusicState {
  return state
}

export function subscribeMusic(listener: (next: MusicState) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function playMusic(): Promise<void> {
  desiredPlaying = true
  const from = state.currentTime >= state.duration - 0.06 ? 0 : state.currentTime
  return startCurrentTrack(from)
}

export function pauseMusic(): void {
  if (!state.isPlaying && state.status !== 'loading') return
  desiredPlaying = false
  playToken++
  const position = Math.min(state.duration, currentPosition())
  stopSource()
  stopTicker()
  state = { ...state, isPlaying: false, status: 'paused', currentTime: position }
  emit()
  saveSession()
}

export function togglePlay(): Promise<void> | void {
  if (state.isPlaying || state.status === 'loading') {
    pauseMusic()
    return
  }
  return playMusic()
}

export function nextTrack(): Promise<void> | void {
  return advanceTrack(1)
}

export function prevTrack(): Promise<void> | void {
  return advanceTrack(-1)
}

export function selectPlaylist(id: MusicPlaylistId): Promise<void> | void {
  const playlist = findPlaylist(id)
  if (!playlist || playlist.id === state.playlistId) return
  const wasPlaying = state.isPlaying || state.status === 'loading'
  desiredPlaying = wasPlaying
  playToken++
  stopSource()
  stopTicker()
  const track = playlist.tracks[0]
  state = {
    ...state,
    playlistId: playlist.id,
    playlist,
    trackIndex: 0,
    track,
    currentTime: 0,
    duration: track.duration,
    status: wasPlaying ? 'loading' : 'paused',
    isPlaying: wasPlaying,
    error: null,
  }
  emit()
  saveSession()
  if (wasPlaying) return startCurrentTrack(0)
}

export function selectTrack(index: number): Promise<void> | void {
  const track = state.playlist.tracks[index]
  if (!track || index === state.trackIndex) return
  const wasPlaying = state.isPlaying || state.status === 'loading'
  desiredPlaying = wasPlaying
  playToken++
  stopSource()
  stopTicker()
  state = {
    ...state,
    trackIndex: index,
    track,
    currentTime: 0,
    duration: track.duration,
    status: wasPlaying ? 'loading' : 'paused',
    isPlaying: wasPlaying,
    error: null,
  }
  emit()
  saveSession()
  if (wasPlaying) return startCurrentTrack(0)
}

export function seekTo(ratio: number): Promise<void> | void {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0))
  const time = clamped * state.duration
  if (state.isPlaying || state.status === 'loading') {
    desiredPlaying = true
    return startCurrentTrack(time)
  }
  state = { ...state, currentTime: time, status: 'paused' }
  emit()
  saveSession()
}

export function setVolume(ratio: number): void {
  const volume = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0.72))
  state = { ...state, volume }
  if (audioCtx && masterGain) {
    masterGain.gain.setTargetAtTime(volume, audioCtx.currentTime, 0.02)
  }
  emit()
  saveSession()
}

export function musicDebug() {
  return {
    instanceId: INSTANCE_ID,
    contextsCreated,
    bufferCacheSize: bufferCache.size,
    pendingBuffers: bufferPromises.size,
    hasSource: !!sourceNode,
    tickerRunning: tickTimer !== null,
    status: state.status,
    currentTime: state.currentTime,
  }
}

if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__vitaliMusic = {
    getState: getMusicState,
    debug: musicDebug,
    playlists: MUSIC_PLAYLISTS,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    selectPlaylist,
    selectTrack,
  }
}
