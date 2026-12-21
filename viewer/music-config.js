// Музыка в телефоне (MUSIC) и капсула Now Playing на главном экране сайта.
//
// Источник один — публичный плейлист SoundCloud через официальный SoundCloud
// Widget API (iframe w.soundcloud.com/player + api.js). API-ключи и OAuth не
// нужны; права на треки остаются у SoundCloud и авторов.
//
// Чтобы подключить свой плейлист:
//   1. Создайте/откройте публичный плейлист в SoundCloud.
//   2. Скопируйте его ссылку вида https://soundcloud.com/username/sets/playlist-name
//      (короткая ссылка on.soundcloud.com тоже раскроется).
//   3. Вставьте её в soundcloudPlaylistUrl ниже и обновите страницу.
//   4. soundcloudPlaylistTitle / soundcloudPlaylistAuthor — необязательные подписи;
//      если пусто, название и автор подтянутся из SoundCloud oEmbed.
//
// Если SoundCloud недоступен или плейлист не загрузился, MUSIC показывает
// «Нет сети» с кнопкой «Попробовать снова» и не ломает остальной сайт.
// Мой плейлист SoundCloud (короткая ссылка от владельца:
// https://on.soundcloud.com/wqyIGZtygEwjdBeHaV → каноническая ниже).
window.MUSIC_CONFIG = {
  provider: 'soundcloud',
  soundcloudPlaylistUrl: 'https://soundcloud.com/user-188534013/sets/untitled-playlist',
  soundcloudPlaylistTitle: 'Мой плейлист',
  soundcloudPlaylistAuthor: 'Виталик',
}
