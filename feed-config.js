// DEV FEED — вертикальная видеолента о технологиях (YouTube Data API v3).
//
// Ключ нужен только для живого поиска роликов. Создайте ключ YouTube Data API v3
// в Google Cloud и ОБЯЗАТЕЛЬНО ограничьте его:
//   - HTTP referrers: https://vitali-lab.github.io/* и http://localhost:8765/*
//   - API restrictions: только YouTube Data API v3
//   - дневные квоты / budget alerts
// Ключ в статическом файле виден посетителям — это нормально только с такими
// ограничениями (это не секрет backend-уровня). Не коммитьте ключи с правами
// на другие API и не используйте биллинговый аккаунт без лимитов.
//
// Пока apiKey пустой, приложение DEV FEED показывает понятное состояние
// «не настроено» и не делает сетевых запросов, не ломая сайт.
// Результаты поиска кэшируются в localStorage на 6 часов (экономия квоты).
window.FEED_CONFIG = {
  apiKey: 'AIzaSyCuncFonLDtngDyzb6u0iQ6F9y0NMdA1yw',
  regionCode: 'BY',
  relevanceLanguage: 'ru',
  maxResults: 12,
}
