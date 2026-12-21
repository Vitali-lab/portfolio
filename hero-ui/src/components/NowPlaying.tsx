import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Music2, Pause, Play, Repeat, Shuffle, SkipBack, SkipForward, Square } from 'lucide-react'
import {
  formatMusicTime,
  getMusicState,
  nextTrack,
  prevTrack,
  seekTo,
  stopMusic,
  subscribeMusic,
  togglePlay,
  toggleRepeat,
  toggleShuffle,
} from '../lib/music-player'

type NowPlayingProps = {
  /** Hidden while the main menu is covered by a page/game/phone sheet. */
  hidden?: boolean
}

type WidgetPos = { left: number; top: number }

const POS_KEY = 'vitaly-player-widget-pos-v1'
const EDGE = 8

function readPos(): WidgetPos | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = JSON.parse(window.localStorage.getItem(POS_KEY) || 'null') as Partial<WidgetPos> | null
    if (raw && Number.isFinite(raw.left) && Number.isFinite(raw.top)) {
      return { left: Number(raw.left), top: Number(raw.top) }
    }
  } catch {}
  return null
}

function savePos(pos: WidgetPos) {
  try {
    window.localStorage.setItem(POS_KEY, JSON.stringify({ left: Math.round(pos.left), top: Math.round(pos.top) }))
  } catch {}
}

function clampPos(pos: WidgetPos, width: number, height: number): WidgetPos {
  if (typeof window === 'undefined') return pos
  const maxLeft = Math.max(EDGE, window.innerWidth - width - EDGE)
  const maxTop = Math.max(EDGE, window.innerHeight - height - EDGE)
  return {
    left: Math.min(Math.max(EDGE, pos.left), maxLeft),
    top: Math.min(Math.max(EDGE, pos.top), maxTop),
  }
}

/**
 * Main-screen music widget (not the phone app): cover, track, seek bar with
 * times and shuffle / prev / play-pause / next / repeat, plus a stop button.
 * Flat white liquid-glass in the portfolio palette; draggable anywhere on
 * screen (pointer/touch, clamped to the viewport, position remembered) and
 * visible while a track is active or paused mid-track. Hidden under sheets.
 */
export function NowPlaying({ hidden = false }: NowPlayingProps) {
  const state = useSyncExternalStore(subscribeMusic, getMusicState, getMusicState)
  const sc = state.soundcloud
  const visible = !hidden &&
    sc.available && sc.ready && !sc.error && sc.tracks.length > 0 &&
    (sc.isPlaying || sc.currentTime > 0 || sc.status === 'loading')

  const rootRef = useRef<HTMLElement>(null)
  const dragRef = useRef<{ id: number; startX: number; startY: number; left: number; top: number; moved: boolean } | null>(null)
  const posRef = useRef<WidgetPos | null>(null)
  const [pos, setPos] = useState<WidgetPos | null>(() => readPos())
  const [dragging, setDragging] = useState(false)
  posRef.current = pos

  const applyPos = (next: WidgetPos | null) => {
    posRef.current = next
    setPos(next)
  }

  // Keep a remembered position on screen when the widget appears after a
  // reload / rotation or the window is resized while it is visible.
  const hasPos = pos !== null
  useLayoutEffect(() => {
    if (!visible || !pos) return
    const el = rootRef.current
    if (!el) return
    const next = clampPos(pos, el.offsetWidth || 276, el.offsetHeight || 320)
    if (next.left !== pos.left || next.top !== pos.top) {
      applyPos(next)
      savePos(next)
    }
  }, [visible, pos])

  useEffect(() => {
    if (!hasPos) return
    const onResize = () => {
      const el = rootRef.current
      if (!el || !posRef.current) return
      const next = clampPos(posRef.current, el.offsetWidth || 276, el.offsetHeight || 320)
      if (next.left !== posRef.current.left || next.top !== posRef.current.top) {
        applyPos(next)
        savePos(next)
      }
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [hasPos])

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const target = event.target as Element | null
    if (target?.closest('button, input, a, select, textarea, [data-no-drag]')) return
    const el = rootRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const start = clampPos(posRef.current ?? { left: rect.left, top: rect.top }, rect.width, rect.height)
    dragRef.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, left: start.left, top: start.top, moved: false }
    setDragging(true)
    try { el.setPointerCapture(event.pointerId) } catch {}
    event.preventDefault()
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.id !== event.pointerId) return
    const el = rootRef.current
    if (!el) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (dx === 0 && dy === 0 && !drag.moved) return
    drag.moved = true
    const next = clampPos({
      left: drag.left + dx,
      top: drag.top + dy,
    }, el.offsetWidth || 276, el.offsetHeight || 320)
    applyPos(next)
  }

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.id !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
    const el = rootRef.current
    if (el) {
      try {
        if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId)
      } catch {}
    }
    if (drag.moved && posRef.current) savePos(posRef.current)
  }

  if (!visible) return null

  const track = sc.tracks[sc.currentIndex]
  const artwork = track?.artwork || sc.artwork || null
  const duration = sc.duration || track?.duration || 0
  const progress = duration > 0 ? Math.min(1, Math.max(0, sc.currentTime / duration)) : 0
  const progressPct = (progress * 100).toFixed(2)
  const title = track?.title || 'Без названия'
  const artist = track?.artist || 'Автор'

  return (
    <aside
      ref={rootRef}
      className={`main-player${pos ? ' has-pos' : ' main-player--default'}${dragging ? ' is-dragging' : ''}`}
      data-main-player
      data-source="soundcloud"
      data-playing={sc.isPlaying ? 'true' : 'false'}
      data-dragging={dragging ? 'true' : 'false'}
      style={pos ? { left: `${pos.left.toFixed(1)}px`, top: `${pos.top.toFixed(1)}px` } as CSSProperties : undefined}
      aria-label="Плеер"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div className="main-player__surface">
        <div className="main-player__cover">
          {artwork ? (
            <img src={artwork} alt="" draggable={false} />
          ) : (
            <span className="main-player__cover-fallback" aria-hidden="true">
              <Music2 size={34} strokeWidth={1.5} />
            </span>
          )}
          <button
            type="button"
            className="main-player__stop"
            data-no-drag
            aria-label="Остановить музыку"
            title="Стоп"
            onClick={stopMusic}
          >
            <Square size={10} strokeWidth={1.8} fill="currentColor" />
          </button>
        </div>

        <div className="main-player__meta">
          <b className="main-player__title">{title}</b>
          <small className="main-player__artist">{artist}</small>
        </div>

        <div className="main-player__progress">
          <div className="main-player__seek">
            <span className="main-player__seek-rail" aria-hidden="true">
              <span className="main-player__seek-fill" style={{ width: `${progressPct}%` }} />
            </span>
            <input
              type="range"
              className="main-player__range"
              data-no-drag
              min={0}
              max={1000}
              step={1}
              value={Math.round(progress * 1000)}
              onChange={(event) => { void seekTo(Number(event.target.value) / 1000) }}
              aria-label="Позиция трека"
              aria-valuetext={`${formatMusicTime(sc.currentTime)} из ${formatMusicTime(duration)}`}
              style={{ '--fill': `${progressPct}%` } as CSSProperties}
            />
          </div>
          <div className="main-player__times">
            <span className="main-player__time main-player__time--current">{formatMusicTime(sc.currentTime)}</span>
            <span className="main-player__time main-player__time--duration">{formatMusicTime(duration)}</span>
          </div>
        </div>

        <div className="main-player__controls">
          <button
            type="button"
            className={`main-player__btn main-player__btn--mode main-player__btn--shuffle${state.shuffle ? ' is-active' : ''}`}
            aria-label="Перемешать треки"
            title="Перемешать"
            aria-pressed={state.shuffle}
            onClick={toggleShuffle}
          >
            <Shuffle size={15} strokeWidth={2} />
          </button>
          <button
            type="button"
            className="main-player__btn main-player__btn--skip"
            aria-label="Предыдущий трек"
            onClick={() => { void prevTrack() }}
          >
            <SkipBack size={17} strokeWidth={2} fill="currentColor" />
          </button>
          <button
            type="button"
            className="main-player__btn main-player__btn--play"
            aria-label={sc.isPlaying ? 'Пауза' : 'Воспроизвести'}
            aria-pressed={sc.isPlaying}
            onClick={() => { void togglePlay() }}
          >
            {sc.isPlaying
              ? <Pause size={19} strokeWidth={2} fill="currentColor" />
              : <Play size={19} strokeWidth={2} fill="currentColor" />}
          </button>
          <button
            type="button"
            className="main-player__btn main-player__btn--skip"
            aria-label="Следующий трек"
            onClick={() => { void nextTrack() }}
          >
            <SkipForward size={17} strokeWidth={2} fill="currentColor" />
          </button>
          <button
            type="button"
            className={`main-player__btn main-player__btn--mode main-player__btn--repeat${state.repeat ? ' is-active' : ''}`}
            aria-label="Повтор трека"
            title="Повтор"
            aria-pressed={state.repeat}
            onClick={toggleRepeat}
          >
            <Repeat size={15} strokeWidth={2} />
          </button>
        </div>
      </div>
    </aside>
  )
}
