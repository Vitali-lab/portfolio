import { useSyncExternalStore, type CSSProperties } from 'react'
import {
  MUSIC_PLAYLISTS,
  formatMusicTime,
  getMusicState,
  nextTrack,
  prevTrack,
  seekTo,
  selectPlaylist,
  selectTrack,
  setVolume,
  subscribeMusic,
  togglePlay,
} from '../lib/music-player'

type MusicAppProps = {
  onBack: () => void
}

const backIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
)

const prevIcon = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 5.5a1 1 0 0 1 1 1v11a1 1 0 1 1-2 0v-11a1 1 0 0 1 1-1Zm11.45.48a1 1 0 0 0-1.5-.86l-8.2 5.02a1 1 0 0 0 0 1.72l8.2 5.02a1 1 0 0 0 1.5-.86V5.98Z" />
  </svg>
)

const nextIcon = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M17 5.5a1 1 0 0 1 1 1v11a1 1 0 1 1-2 0v-11a1 1 0 0 1 1-1ZM5.55 5.98a1 1 0 0 1 1.5-.86l8.2 5.02a1 1 0 0 1 0 1.72l-8.2 5.02a1 1 0 0 1-1.5-.86V5.98Z" />
  </svg>
)

const playIcon = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8.2 5.2v13.6a1 1 0 0 0 1.53.85l10.8-6.8a1 1 0 0 0 0-1.7L9.73 4.35A1 1 0 0 0 8.2 5.2Z" />
  </svg>
)

const pauseIcon = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6.4" y="5" width="4.2" height="14" rx="1.3" />
    <rect x="13.4" y="5" width="4.2" height="14" rx="1.3" />
  </svg>
)

const volumeIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 9.5v5h3.1L12 18.4V5.6L7.1 9.5H4Z" fill="currentColor" stroke="none" />
    <path d="M15.2 9.2a4 4 0 0 1 0 5.6M17.9 6.8a7.5 7.5 0 0 1 0 10.4" />
  </svg>
)

const noteIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18V6.5l9-2v11" />
    <circle cx="6.7" cy="18" r="2.6" fill="currentColor" stroke="none" />
    <circle cx="15.7" cy="15.5" r="2.6" fill="currentColor" stroke="none" />
  </svg>
)

export function MusicApp({ onBack }: MusicAppProps) {
  const state = useSyncExternalStore(subscribeMusic, getMusicState, getMusicState)
  const { playlist, track } = state
  const progress = state.duration > 0 ? Math.min(1, Math.max(0, state.currentTime / state.duration)) : 0
  const statusLabel =
    state.status === 'loading' ? 'загрузка…' :
    state.status === 'error' ? 'ошибка' :
    state.isPlaying ? 'играет' : 'пауза'
  const rootStyle = {
    '--music-a': playlist.cover[0],
    '--music-b': playlist.cover[1],
    '--music-c': playlist.cover[2],
    '--music-progress': `${(progress * 100).toFixed(2)}%`,
    '--music-volume': `${Math.round(state.volume * 100)}%`,
    '--music-shift': `${track.coverShift}deg`,
  } as CSSProperties

  return (
    <section
      className="music-app"
      style={rootStyle}
      aria-label="MUSIC"
      data-playing={state.isPlaying ? 'true' : 'false'}
      data-status={state.status}
      data-playlist={playlist.id}
      data-track={track.id}
    >
      <nav className="music-app__nav">
        <button type="button" className="music-app__back" onClick={onBack} aria-label="Назад в телефон">
          {backIcon}
          <span>назад</span>
        </button>
        <div className="music-app__heading">
          <h1 className="music-app__title">MUSIC</h1>
          <span className="music-app__status" data-status={state.status} role="status" aria-live="polite">
            <i aria-hidden="true" />
            {statusLabel}
          </span>
        </div>
        <span className="music-app__badge" aria-hidden="true">{noteIcon}</span>
      </nav>

      <div className="music-app__body">
        <div className="music-now">
          <div className="music-cover" aria-hidden="true">
            <span className="music-cover__glow" />
            <span className="music-cover__disc">
              <span className="music-cover__label">
                <b>{playlist.name.slice(0, 1)}</b>
                <small>{String(state.trackIndex + 1).padStart(2, '0')}</small>
              </span>
            </span>
            <span className="music-cover__tag">{playlist.name}</span>
            {state.isPlaying && (
              <span className="music-eq music-eq--cover">
                <i /><i /><i /><i /><i />
              </span>
            )}
          </div>

          <div className="music-meta">
            <span className="music-meta__kicker">{playlist.name} · {playlist.tagline}</span>
            <h2 className="music-track__title">{track.title}</h2>
            <p className="music-track__artist">{track.artist}</p>
            <div className="music-eq" data-playing={state.isPlaying ? 'true' : 'false'} aria-label="Эквалайзер" role="img">
              <i /><i /><i /><i /><i /><i /><i />
            </div>
          </div>
        </div>

        <div className="music-controls">
          <div className="music-seek">
            <span className="music-time" data-current>{formatMusicTime(state.currentTime)}</span>
            <input
              type="range"
              className="music-range music-range--seek"
              min={0}
              max={1000}
              step={1}
              value={Math.round(progress * 1000)}
              onChange={(event) => { void seekTo(Number(event.target.value) / 1000) }}
              aria-label="Позиция трека"
              aria-valuetext={`${formatMusicTime(state.currentTime)} из ${formatMusicTime(state.duration)}`}
            />
            <span className="music-time" data-duration>{formatMusicTime(state.duration)}</span>
          </div>

          <div className="music-transport">
            <button type="button" className="music-btn music-btn--skip" onClick={() => { void prevTrack() }} aria-label="Предыдущий трек">
              {prevIcon}
            </button>
            <button
              type="button"
              className="music-btn music-btn--play"
              onClick={() => { void togglePlay() }}
              aria-label={state.isPlaying ? 'Пауза' : state.status === 'loading' ? 'Загрузка трека' : 'Воспроизвести'}
              aria-pressed={state.isPlaying}
            >
              {state.isPlaying ? pauseIcon : playIcon}
            </button>
            <button type="button" className="music-btn music-btn--skip" onClick={() => { void nextTrack() }} aria-label="Следующий трек">
              {nextIcon}
            </button>
          </div>

          <label className="music-volume">
            <span className="music-volume__icon" aria-hidden="true">{volumeIcon}</span>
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
            <span className="music-volume__value">{Math.round(state.volume * 100)}%</span>
          </label>
          {state.error && <p className="music-app__error" role="alert">{state.error}</p>}
        </div>

        <section className="music-playlists" aria-label="Плейлисты">
          <div className="music-section__head">
            <h3>Плейлисты</h3>
            <span>{MUSIC_PLAYLISTS.length}</span>
          </div>
          <div className="music-playlists__grid">
            {MUSIC_PLAYLISTS.map((item) => {
              const active = item.id === playlist.id
              const style = {
                '--p-a': item.cover[0],
                '--p-b': item.cover[1],
                '--p-c': item.cover[2],
              } as CSSProperties
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`music-playlist${active ? ' is-active' : ''}`}
                  data-playlist={item.id}
                  style={style}
                  onClick={() => { void selectPlaylist(item.id) }}
                  aria-pressed={active}
                >
                  <span className="music-playlist__dot" aria-hidden="true" />
                  <span className="music-playlist__text">
                    <b>{item.name}</b>
                    <small>{item.tagline}</small>
                  </span>
                </button>
              )
            })}
          </div>
          <p className="music-playlists__desc">{playlist.description}</p>
        </section>

        <section className="music-queue" aria-label={`Треки плейлиста ${playlist.name}`}>
          <div className="music-section__head">
            <h3>Треки · {playlist.name}</h3>
            <span>{playlist.tracks.length}</span>
          </div>
          <div className="music-queue__list">
            {playlist.tracks.map((item, index) => {
              const current = index === state.trackIndex
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`music-queue__item${current ? ' is-current' : ''}`}
                  data-track-index={index}
                  aria-current={current ? 'true' : undefined}
                  onClick={() => { void selectTrack(index) }}
                >
                  <span className="music-queue__num" aria-hidden="true">
                    {current && state.isPlaying ? <span className="music-queue__pulse"><i /><i /><i /></span> : String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="music-queue__text">
                    <b>{item.title}</b>
                    <small>{item.artist} · {item.bpm} BPM</small>
                  </span>
                  <span className="music-queue__dur">{formatMusicTime(item.duration)}</span>
                </button>
              )
            })}
          </div>
        </section>
      </div>
    </section>
  )
}
