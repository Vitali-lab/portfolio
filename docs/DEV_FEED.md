# DEV FEED — видеолента о технологиях (VITALI.LAB · этап 5b)

Отдельное приложение телефона: вертикальная лента роликов YouTube по тематическим
запросам через **YouTube Data API v3** и официальный **YouTube IFrame Player**. Без ключа
показывает понятное состояние «не настроено» и не делает сетевых запросов.

## Конфигурация и безопасность

`viewer/feed-config.js`:

```js
window.FEED_CONFIG = {
  apiKey: '',              // ключ YouTube Data API v3 (пусто = «не настроено»)
  regionCode: 'BY',
  relevanceLanguage: 'ru',
  maxResults: 12,
}
```

Ключ в статическом файле виден посетителям, поэтому его **обязательно ограничить** в
Google Cloud:

1. HTTP referrers: `https://vitali-lab.github.io/*`, `http://localhost:8765/*`;
2. API restrictions: только **YouTube Data API v3**;
3. дневные квоты/budget alerts; не использовать ключ с правами на другие API.

Ключ не логируется и не попадает в `debug()`/DOM; при 403/`keyInvalid`/`quotaExceeded`
показывается понятная ошибка.

## Модули

- `hero-ui/src/lib/dev-feed.ts`:
  - 4 категории с запросами: **AI Trends** (`AI technology trends 2026`), **AI Experiments**
    (`AI experiment demo`), **Tech News** (`tech news this week`), **Coding & Development**
    (`coding development tutorial`);
  - запрос `search.list`: `part=snippet`, `type=video`, `q`, `maxResults`,
    `order=relevance`, `videoEmbeddable=true`, `safeSearch=moderate`, `regionCode`,
    `relevanceLanguage`, `key`;
  - фильтрация: только `youtube#video` с валидным `videoId`, пропуск `Private/deleted video`
    и пустых сниппетов, дедупликация по `videoId` и паре `title+channel`, чистка HTML в
    названии/описании;
  - кэш в `localStorage` (`vitaly-devfeed-cache-v1`) по категориям на **6 часов**, чтобы не
    тратить квоту; `refreshDevFeed()` — принудительное обновление с перезаписью кэша;
  - состояния `unconfigured | idle | loading | ready | error` (+ `refreshing`, `stale`,
    `fromCache`), при сбое с кэшем показывается кэш и предупреждение;
  - `window.__vitaliDevFeed` (`getState/debug/refresh/selectCategory`) для QA.
- `hero-ui/src/components/DevFeedApp.tsx`:
  - плоская тёмная тема; шапка «DEV FEED» со статусом и обновлением; 4 категории;
  - вертикальная `.devfeed-stack` с `scroll-snap-type: y mandatory`, каждый слайд —
    16:9 официальный iframe (`youtube.com/embed/{id}?enablejsapi=1&playsinline=1&rel=0&
    modestbranding=1`, активный — `autoplay=1&mute=1`) + карточка: категория, дата, название,
    канал, описание, счётчик `1 / N`, ссылка «Смотреть на YouTube» в новой вкладке;
  - ленивая загрузка: рендерятся iframe только для активного и следующего слайда,
    остальные — постер-обложка; `IntersectionObserver` обновляет активный слайд при свайпе —
    следующий ролик подгружается автоматически;
  - состояние «не настроено» с инструкцией и упоминанием `viewer/feed-config.js`,
    загрузка/ошибка/пусто/повтор.
- `PhoneHome.tsx` + `PortfolioMenu.tsx` — иконка `DEV FEED` (оранжевая плитка с
  play-рамкой) в сетке 3×2 из 6 приложений, лист `.phone-devfeed-app` с iOS-зумом,
  Escape/«назад», запись в память маскота (`app:devfeed`). RADAR в телефоне убран —
  новости живут пятым разделом сайта (`docs/BLOG.md`).

## QA

Блоки `dev feed` в `scripts/qa_hero.mjs` (набор `dock`, мобильный 390×844):
- без ключа: статус `unconfigured`, заголовок «DEV FEED пока не настроен», ссылка на
  `viewer/feed-config.js`, перечислены 4 категории, 0 iframe и 0 запросов к YouTube API;
- с замоканным ключом/API: параметры `search.list`, фильтрация дублей/private/без id
  (3 слайда из 6 записей), 4 категории, первый слайд активен с `autoplay=1&mute=1`,
  второй предзагружен, третий — постер; чистый текст названия/описания; ссылка на YouTube;
  скролл на второй слайд активирует его и подгружает iframe третьего (индексы `1|2`);
  смена категории делает новый запрос и сбрасывает ленту; возврат в прошлую категорию
  читает кэш без запроса; ручное обновление форсирует запрос и перезаписывает кэш;
  повторное открытие приложения не делает запрос; нет overflow/ошибок консоли.
