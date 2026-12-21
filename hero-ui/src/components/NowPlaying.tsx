import { useSyncExternalStore, type CSSProperties } from 'react'
import { Music2, SkipBack, SkipForward, Square } from 'lucide-react'
import {
  formatMusicTime,
  getMusicState,
  nextTrack,
  prevTrack,
  seekTo,
  stopMusic,
  subscribeMusic,
} from '../lib/music-player'

type NowPlayingProps = {
  /** Hidden while the main menu is covered by a page/game/phone sheet. */
  hidden?: boolean
}

/**
 * Compact liquid-glass Now Playing capsule for the main portfolio screen
 * (not the phone home). Appears only while music is actually playing; holds
 * artwork, track, prev/next, a clear stop button and a thin scrubber.
 */
export function NowPlaying({ hidden = false }: NowPlayingProps) {
  const state = useSyncExternalStore(subscribeMusic, getMusicState, getMusicState)
  const sc = state.soundcloud
  const playing = sc.available && sc.ready && sc.isPlaying && !sc.error
  if (hidden || !playing) return null

  const track = sc.tracks[sc.currentIndex]
  const artwork = track?.artwork || sc.artwork || null
  const duration = sc.duration || 0
  const progress = duration > 0 ? Math.min(1, Math.max(0, sc.currentTime / duration)) : 0
  const title = track?.title || 'Без названия'
  const artist = track?.artist || 'Автор'

  return (
    <aside className="main-now-playing" data-main-now-playing aria-label="Сейчас играет">
      <div className="main-now-playing__glass">
        <div className="main-now-playing__art" aria-hidden="true">
          {artwork ? (
            <img src={artwork} alt="" draggable={false} />
          ) : (
            <Music2 size={17} strokeWidth={1.8} />
          )}
        </div>

        <div className="main-now-playing__meta">
          <b>{title}</b>
          <small>{artist}</small>
        </div>

        <div className="main-now-playing__controls">
          <button type="button" className="main-now-playing__btn" aria-label="Предыдущий трек" onClick={() => { void prevTrack() }}>
            <SkipBack size={15} strokeWidth={2} fill="currentColor" />
          </button>
          <button type="button" className="main-now-playing__btn" aria-label="Следующий трек" onClick={() => { void nextTrack() }}>
            <SkipForward size={15} strokeWidth={2} fill="currentColor" />
          </button>
          <button
            type="button"
            className="main-now-playing__btn main-now-playing__btn--stop"
            aria-label="Остановить музыку"
            title="Стоп"
            onClick={stopMusic}
          >
            <Square size={10} strokeWidth={1.6} fill="currentColor" />
          </button>
        </div>

        <input
          type="range"
          className="main-now-playing__range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(progress * 1000)}
          onChange={(event) => { void seekTo(Number(event.target.value) / 1000) }}
          aria-label="Позиция трека"
          aria-valuetext={`${formatMusicTime(sc.currentTime)} из ${formatMusicTime(duration)}`}
          style={{ '--fill': `${(progress * 100).toFixed(2)}%` } as CSSProperties}
        />
      </div>
    </aside>
  )
}
