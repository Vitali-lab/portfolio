// Музыка в телефоне (MUSIC).
//
// По умолчанию играет встроенный WebAudio-синтез (4 плейлиста по 3 трека) —
// он работает без сети, ключей и лицензий.
//
// Чтобы подключить свой плейлист SoundCloud:
//   1. Создайте/откройте публичный плейлист в SoundCloud.
//   2. Скопируйте его ссылку вида https://soundcloud.com/username/sets/playlist-name
//   3. Вставьте её в soundcloudPlaylistUrl ниже. provider можно оставить 'auto' —
//      при заполненной ссылке SoundCloud станет источником по умолчанию,
//      а встроенный синтез останется переключателем «Встроенный синтез».
//   4. soundcloudPlaylistTitle / soundcloudPlaylistAuthor — необязательные подписи
//      (если пусто, название и автор подтянутся из SoundCloud oEmbed).
//
// API-ключ не нужен: используется официальный SoundCloud Widget API
// (iframe w.soundcloud.com/player + api.js); треки и права остаются в SoundCloud.
// Если SoundCloud недоступен или плейлист не загрузился, приложение показывает
// ошибку и не ломает сайт — можно переключиться на встроенный синтез.
window.MUSIC_CONFIG = {
  provider: 'auto', // 'auto' | 'synth' | 'soundcloud'
  soundcloudPlaylistUrl: '',
  soundcloudPlaylistTitle: '',
  soundcloudPlaylistAuthor: '',
}
