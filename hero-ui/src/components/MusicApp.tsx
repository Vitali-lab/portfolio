import { useEffect, useSyncExternalStore } from 'react'
import {
  ChevronLeft,
  Music2,
  Pause,
  Play,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  WifiOff,
} from 'lucide-react'
import {
  ensureSoundCloud,
  formatMusicTime,
  getMusicState,
  nextTrack,
  prevTrack,
  retrySoundCloud,
  seekTo,
  setVolume,
  subscribeMusic,
  togglePlay,
} from '../lib/music-player'

type MusicAppProps = {
  onBack: () => void
}

/**
 * MUSIC — the phone's music player. One playlist, one screen: artwork, track,
 * transport, progress and volume. Playback/API state stays in the singleton
 * `music-player.ts`; unavailable/offline simply says «Нет сети» with a retry.
 */
export function MusicApp({ onBack }: MusicAppProps) {
  const state = useSyncExternalStore(subscribeMusic, getMusicState, getMusicState)
  const sc = state.soundcloud

  useEffect(() => {
    if (!sc.ready && !sc.loading && !sc.error && sc.available) void ensureSoundCloud()
  }, [sc.ready, sc.loading, sc.error, sc.available])

  const loading = sc.available && !sc.ready && !sc.error
  const offline = !sc.available || !!sc.error || sc.status === 'error'
  const currentTrack = sc.tracks[sc.currentIndex]
  const artwork = currentTrack?.artwork || sc.artwork || null
  const duration = sc.duration || 0
  const progress = duration > 0 ? Math.min(1, Math.max(0, sc.currentTime / duration)) : 0
  const hasTracks = sc.ready && sc.tracks.length > 0
  const statusLabel =
    loading ? 'загрузка' :
    offline ? 'нет сети' :
    sc.isPlaying ? 'играет' : 'пауза'

  return (
    <section
      className="music-app music-app--player"
      aria-label="MUSIC"
      data-source="soundcloud"
      data-playing={sc.isPlaying ? 'true' : 'false'}
      data-status={loading ? 'loading' : offline ? 'error' : sc.status}
      data-track={hasTracks ? currentTrack?.id || '' : ''}
    >
      <nav className="music-app__nav">
        <button type="button" className="music-app__back" onClick={onBack} aria-label="Назад в телефон">
          <ChevronLeft size={22} strokeWidth={1.8} />
          <span>назад</span>
        </button>
        <div className="music-app__heading">
          <h1 className="music-app__title">MUSIC</h1>
          <span className="music-app__status" data-status={loading ? 'loading' : offline ? 'error' : sc.status} role="status" aria-live="polite">
            <i aria-hidden="true" />
            {statusLabel}
          </span>
        </div>
        <span className="music-app__badge" aria-hidden="true">
          <Music2 size={17} strokeWidth={1.8} />
        </span>
      </nav>

      <div className="music-app__body">
        {loading && (
          <div className="music-state music-state--loading" data-music-loading role="status" aria-label="Загрузка музыки">
            <span className="music-spinner" aria-hidden="true" />
          </div>
        )}

        {!loading && offline && (
          <div className="music-state music-state--offline" data-music-offline role="alert">
            <span className="music-state__icon" aria-hidden="true">
              <WifiOff size={28} strokeWidth={1.6} />
            </span>
            <b>Нет сети</b>
            <button type="button" className="music-state__retry" data-music-retry onClick={() => { void retrySoundCloud() }}>
              <RotateCw size={14} strokeWidth={1.9} />
              Попробовать снова
            </button>
          </div>
        )}

        {!loading && !offline && hasTracks && (
          <>
            <div className="music-stage">
              <div className={`music-cover${artwork ? ' has-artwork' : ''}`}>
                {artwork ? (
                  <img className="music-cover__img" src={artwork} alt="" draggable={false} />
                ) : (
                  <span className="music-cover__fallback" aria-hidden="true">
                    <Music2 size={44} strokeWidth={1.5} />
                  </span>
                )}
              </div>

              <div className="music-meta">
                <h2 className="music-track__title">{currentTrack?.title || 'Без названия'}</h2>
                <p className="music-track__artist">{currentTrack?.artist || 'Автор'}</p>
                <div className="music-eq" data-playing={sc.isPlaying ? 'true' : 'false'} aria-label="Эквалайзер" role="img">
                  <i /><i /><i /><i /><i /><i /><i />
                </div>
              </div>
            </div>

            <div className="music-controls">
              <div className="music-seek">
                <span className="music-time" data-current>{formatMusicTime(sc.currentTime)}</span>
                <span className="music-range-wrap">
                  <span className="music-range-fill" style={{ width: `${(progress * 100).toFixed(2)}%` }} aria-hidden="true" />
                  <input
                    type="range"
                    className="music-range music-range--seek"
                    min={0}
                    max={1000}
                    step={1}
                    value={Math.round(progress * 1000)}
                    onChange={(event) => { void seekTo(Number(event.target.value) / 1000) }}
                    aria-label="Позиция трека"
                    aria-valuetext={`${formatMusicTime(sc.currentTime)} из ${formatMusicTime(duration)}`}
                  />
                </span>
                <span className="music-time" data-duration>{formatMusicTime(duration)}</span>
              </div>

              <div className="music-transport">
                <button type="button" className="music-btn music-btn--skip" onClick={() => { void prevTrack() }} aria-label="Предыдущий трек">
                  <SkipBack size={19} strokeWidth={2} fill="currentColor" />
                </button>
                <button
                  type="button"
                  className="music-btn music-btn--play"
                  onClick={() => { void togglePlay() }}
                  aria-label={sc.isPlaying ? 'Пауза' : 'Воспроизвести'}
                  aria-pressed={sc.isPlaying}
                >
                  {sc.isPlaying ? <Pause size={25} strokeWidth={2} fill="currentColor" /> : <Play size={25} strokeWidth={2} fill="currentColor" />}
                </button>
                <button type="button" className="music-btn music-btn--skip" onClick={() => { void nextTrack() }} aria-label="Следующий трек">
                  <SkipForward size={19} strokeWidth={2} fill="currentColor" />
                </button>
              </div>

              <label className="music-volume">
                <Volume2 className="music-volume__icon" size={17} strokeWidth={1.8} aria-hidden="true" />
                <span className="music-range-wrap music-range-wrap--volume">
                  <span className="music-range-fill" style={{ width: `${Math.round(state.volume * 100)}%` }} aria-hidden="true" />
                  <input
                    type="range"
                    className="music-range music-range--volume"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(state.volume * 100)}
                    onChange={(event) => setVolume(Number(event.target.value) / 100)}
                    aria-label="Громкость"
                  />
                </span>
              </label>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
