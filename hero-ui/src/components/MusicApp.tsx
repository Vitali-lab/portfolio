import { useEffect, useSyncExternalStore, type CSSProperties } from 'react'
import {
  MUSIC_PLAYLISTS,
  ensureSoundCloud,
  formatMusicTime,
  getMusicState,
  nextTrack,
  prevTrack,
  seekTo,
  selectPlaylist,
  selectSource,
  selectTrack,
  setVolume,
  subscribeMusic,
  togglePlay,
  type MusicSource,
  type MusicState,
  type SoundCloudState,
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

const externalIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 5h5v5M19 5l-8 8" />
    <path d="M18 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
)

function SourceTabs({ current, soundcloud }: { current: MusicSource; soundcloud: SoundCloudState }) {
  if (!soundcloud.available) return null
  return (
    <div className="music-sources" role="tablist" aria-label="Источник музыки">
      <button
        type="button"
        role="tab"
        aria-selected={current === 'soundcloud'}
        className={`music-source${current === 'soundcloud' ? ' is-active' : ''}`}
        data-music-source="soundcloud"
        onClick={() => selectSource('soundcloud')}
      >
        <i aria-hidden="true" />
        SoundCloud
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={current === 'synth'}
        className={`music-source${current === 'synth' ? ' is-active' : ''}`}
        data-music-source="synth"
        onClick={() => selectSource('synth')}
      >
        <i aria-hidden="true" />
        Встроенный синтез
      </button>
    </div>
  )
}

function SoundCloudMusicApp({ state, onBack }: { state: MusicState; onBack: () => void }) {
  const sc = state.soundcloud
  useEffect(() => {
    if (!sc.ready && !sc.loading && !sc.error) void ensureSoundCloud()
  }, [sc.ready, sc.loading, sc.error])
  const currentTrack = sc.tracks[sc.currentIndex]
  const artwork = currentTrack?.artwork || sc.artwork || null
  const total = sc.tracks.length
  const progress = sc.duration > 0 ? Math.min(1, Math.max(0, sc.currentTime / sc.duration)) : 0
  const readyControls = sc.ready && total > 0
  const retryable = sc.status === 'error' || !!sc.error
  const loading = !readyControls && !retryable
  const statusLabel =
    sc.status === 'error' || sc.error ? 'ошибка' :
    loading ? 'подключаем…' :
    sc.isPlaying ? 'играет' : 'пауза'
  const playLabel = sc.isPlaying ? 'Пауза' : loading ? 'Загрузка плейлиста' : 'Воспроизвести'
  const maxVisible = 30
  const windowStart = total > maxVisible ? Math.max(0, Math.min(sc.currentIndex - 5, total - maxVisible)) : 0
  const visibleTracks = sc.tracks.slice(windowStart, windowStart + maxVisible)
  const rootStyle = {
    '--music-a': '#150a2b',
    '--music-b': '#ff5500',
    '--music-c': '#ffb347',
    '--music-progress': `${(progress * 100).toFixed(2)}%`,
    '--music-volume': `${Math.round(state.volume * 100)}%`,
    '--music-shift': '18deg',
  } as CSSProperties

  return (
    <section
      className="music-app music-app--soundcloud"
      style={rootStyle}
      aria-label="MUSIC"
      data-source="soundcloud"
      data-playing={sc.isPlaying ? 'true' : 'false'}
      data-status={sc.status}
      data-playlist="soundcloud"
      data-track={currentTrack?.id || ''}
    >
      <nav className="music-app__nav">
        <button type="button" className="music-app__back" onClick={onBack} aria-label="Назад в телефон">
          {backIcon}
          <span>назад</span>
        </button>
        <div className="music-app__heading">
          <h1 className="music-app__title">MUSIC</h1>
          <span className="music-app__status" data-status={sc.status} role="status" aria-live="polite">
            <i aria-hidden="true" />
            {statusLabel}
          </span>
        </div>
        <span className="music-app__badge music-app__badge--sc" aria-hidden="true">{noteIcon}</span>
      </nav>

      <div className="music-app__body">
        <SourceTabs current="soundcloud" soundcloud={sc} />

        <div className="music-now">
          <div className={`music-cover${artwork ? ' has-artwork' : ''}`} aria-hidden="true">
            {artwork ? (
              <img className="music-cover__img" src={artwork} alt="" draggable={false} />
            ) : (
              <>
                <span className="music-cover__glow" />
                <span className="music-cover__disc">
                  <span className="music-cover__label">
                    <b>{sc.playlistTitle.slice(0, 1)}</b>
                    <small>SC</small>
                  </span>
                </span>
              </>
            )}
            <span className="music-cover__tag music-cover__tag--sc">SoundCloud</span>
            {sc.isPlaying && (
              <span className="music-eq music-eq--cover">
                <i /><i /><i /><i /><i />
              </span>
            )}
          </div>

          <div className="music-meta">
            <span className="music-meta__kicker">SoundCloud · {sc.playlistTitle || 'плейлист'}</span>
            <h2 className="music-track__title">{currentTrack?.title || (loading ? 'Подключаем плейлист…' : 'Плейлист не загружен')}</h2>
            <p className="music-track__artist">{currentTrack?.artist || sc.author || 'SoundCloud'}</p>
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
                disabled={!readyControls}
                onChange={(event) => { void seekTo(Number(event.target.value) / 1000) }}
                aria-label="Позиция трека"
                aria-valuetext={`${formatMusicTime(sc.currentTime)} из ${formatMusicTime(sc.duration)}`}
              />
            </span>
            <span className="music-time" data-duration>{formatMusicTime(sc.duration)}</span>
          </div>

          <div className="music-transport">
            <button type="button" className="music-btn music-btn--skip" disabled={!readyControls} onClick={() => { void prevTrack() }} aria-label="Предыдущий трек">
              {prevIcon}
            </button>
            <button
              type="button"
              className="music-btn music-btn--play"
              disabled={loading}
              onClick={() => { void togglePlay() }}
              aria-label={playLabel}
              aria-pressed={sc.isPlaying}
            >
              {sc.isPlaying ? pauseIcon : playIcon}
            </button>
            <button type="button" className="music-btn music-btn--skip" disabled={!readyControls} onClick={() => { void nextTrack() }} aria-label="Следующий трек">
              {nextIcon}
            </button>
          </div>

          <label className="music-volume">
            <span className="music-volume__icon" aria-hidden="true">{volumeIcon}</span>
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
            <span className="music-volume__value">{Math.round(state.volume * 100)}%</span>
          </label>
          {sc.error && <p className="music-app__error" role="alert">{sc.error} — можно переключиться на встроенный синтез.</p>}
        </div>

        <section className="music-sc-source" aria-label="Плейлист SoundCloud">
          <div className="music-section__head">
            <h3>SoundCloud плейлист</h3>
            <span>{total || '—'}</span>
          </div>
          <a className="music-sc-link" href={sc.playlistUrl} target="_blank" rel="noreferrer noopener" data-sc-link>
            <span className="music-sc-link__mark" aria-hidden="true">
              <i /><i /><i />
            </span>
            <span className="music-sc-link__text">
              <b>{sc.playlistTitle}</b>
              <small>{sc.author ? `${sc.author} · ` : ''}открыть плейлист в SoundCloud</small>
            </span>
            <span className="music-sc-link__icon" aria-hidden="true">{externalIcon}</span>
          </a>
          <p className="music-playlists__desc">Ваш плейлист живёт в аккаунте SoundCloud и воспроизводится через официальный SoundCloud Widget API. Если SoundCloud недоступен, всегда остаётся встроенный синтез.</p>
        </section>

        <section className="music-queue" aria-label="Треки плейлиста SoundCloud">
          <div className="music-section__head">
            <h3>Треки · {sc.playlistTitle}</h3>
            <span>{total}</span>
          </div>
          {total > 0 ? (
            <>
              <div className="music-queue__list">
                {visibleTracks.map((item, offset) => {
                  const index = windowStart + offset
                  const current = index === sc.currentIndex
                  return (
                    <button
                      key={`${item.id}-${index}`}
                      type="button"
                      className={`music-queue__item${current ? ' is-current' : ''}`}
                      data-track-index={index}
                      aria-current={current ? 'true' : undefined}
                      onClick={() => { void selectTrack(index) }}
                    >
                      <span className="music-queue__num" aria-hidden="true">
                        {current && sc.isPlaying ? <span className="music-queue__pulse"><i /><i /><i /></span> : String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="music-queue__text">
                        <b>{item.title}</b>
                        <small>{item.artist}</small>
                      </span>
                      <span className="music-queue__dur">{formatMusicTime(item.duration)}</span>
                    </button>
                  )
                })}
              </div>
              {total > maxVisible && (
                <p className="music-sc-window">Треки {windowStart + 1}–{windowStart + visibleTracks.length} из {total}</p>
              )}
            </>
          ) : (
            <p className="music-sc-window">
              {loading ? 'Подключаем плейлист SoundCloud…' : retryable ? 'Плейлист пока не загрузился — попробуйте воспроизвести ещё раз.' : 'В плейлисте нет доступных треков.'}
            </p>
          )}
        </section>
      </div>
    </section>
  )
}

export function MusicApp({ onBack }: MusicAppProps) {
  const state = useSyncExternalStore(subscribeMusic, getMusicState, getMusicState)
  if (state.source === 'soundcloud' && state.soundcloud.available) {
    return <SoundCloudMusicApp state={state} onBack={onBack} />
  }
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
      data-source="synth"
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
        <SourceTabs current="synth" soundcloud={state.soundcloud} />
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
                aria-valuetext={`${formatMusicTime(state.currentTime)} из ${formatMusicTime(state.duration)}`}
              />
            </span>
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
