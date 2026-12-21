# DEV FEED — TikTok-стиль вертикальная видеолента (VITALI.LAB · этап 5b)

Приложение телефона: полноэкранная вертикальная лента коротких роликов (Shorts) по
тематическим запросам через **YouTube Data API v3** и официальный **YouTube IFrame
Player**. Работает как TikTok/Reels: один ролик на весь экран, свайп вверх/вниз, автоплей
в цикле, тап по видео — пауза, справа лента действий, снизу подпись; без карточки
YouTube-плеера, заголовка «как на ютубе» и кнопки «Смотреть на YouTube». Без ключа
показывает понятное состояние «не настроено» и не делает сетевых запросов.

## Конфигурация и безопасность

`viewer/feed-config.js`:

```js
window.FEED_CONFIG = {
  apiKey: '',              // ключ YouTube Data API v3 (пусто = «не настроено»)
  regionCode: 'BY',
  relevanceLanguage: 'ru',
  maxResults: 24,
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
  - 4 категории с «shorts»-запросами: **AI Trends** (`AI technology trends 2026 #shorts`),
    **AI Experiments** (`AI experiment demo #shorts`), **Tech News**
    (`tech news this week #shorts`), **Coding & Development**
    (`coding development tutorial #shorts`);
  - запрос `search.list`: `part=snippet`, `type=video`, `videoDuration=short`, `q`,
    `maxResults` (по умолчанию 24, до 32), `order=relevance`, `videoEmbeddable=true`,
    `safeSearch=moderate`, `regionCode`, `relevanceLanguage`, `key`;
  - фильтрация: только `youtube#video` с валидным `videoId`, пропуск `Private/deleted video`
    и пустых сниппетов, дедупликация по `videoId` и паре `title+channel`, чистка HTML в
    названии/описании; дополнительно Shorts-поиск шумный, поэтому ролик проходит по теме
    категории (`relevant`-regex по названию и каналу; если релевантных меньше 4 — используется
    сырой список, чтобы лента не осталась пустой);
  - кэш в `localStorage` (`vitaly-devfeed-cache-v2`) по категориям на **6 часов**, чтобы не
    тратить квоту; `refreshDevFeed()` — принудительное обновление с перезаписью кэша;
  - состояния `unconfigured | idle | loading | ready | error` (+ `refreshing`, `stale`,
    `fromCache`), при сбое с кэшем показывается кэш и предупреждение;
  - `window.__vitaliDevFeed` (`getState/debug/refresh/selectCategory`) для QA.
- `hero-ui/src/components/DevFeedApp.tsx` — TikTok-like интерфейс:
  - **полноэкранная лента**: `.devfeed-stack` занимает весь экран телефона
    (`scroll-snap-type: y mandatory`, `scroll-snap-stop: always`), каждый `.devfeed-slide`
    — ровно экран (390×844), видео/постер растянуты на весь слайд (без 16:9-карточки);
  - **верхняя панель** поверх ленты на чёрной подложке: круглая кнопка «назад», минимальные
    вкладки категорий (активная — белая с подчёркиванием), круглая кнопка обновления;
  - **нижняя подпись** на чёрной панели: категория, дата, счётчик `1 / N`, заголовок
    (до 2 строк), канал, описание (до 2 строк); **правая лента действий**: аватар канала,
    лайк (`Heart`, `aria-pressed`, хранится в `localStorage` `vitaly-devfeed-likes-v1`),
    звук (`Volume2/VolumeX`, по умолчанию muted, состояние в `vitaly-devfeed-muted-v1`),
    «Поделиться» (`navigator.share`, fallback — копирование ссылки с тостом
    «Ссылка скопирована»), иконка-ссылка на оригинал (`ExternalLink`, `target="_blank"`);
  - **видео**: официальный iframe `youtube.com/embed/{id}` с
    `enablejsapi=1&playsinline=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&fs=0&disablekb=1&loop=1&playlist={id}`;
    активный ролик — `autoplay=1&mute=1` и зациклен, следующий предзагружается без автоплея,
    остальные — полноэкранные постеры (`thumbnail`, `object-fit: cover`); внутренние
    touch-оверлеи YouTube перекрываются собственными верхней/нижней панелями и лентой;
    iframe с `pointer-events: none`, все жесты идут через слой `.devfeed-tap`;
  - **тап по видео** — пауза/продолжить: локальный `data-paused`, крупный Play в центре и
    postMessage-команды `pauseVideo` / `playVideo` в активный iframe; при свайпе на другой
    ролик пауза сбрасывается; переключение звука отправляет `mute` / `unMute`;
  - вертикальный свайп/скролл: `IntersectionObserver` (порог 0.55) обновляет активный
    слайд, следующий iframe подгружается автоматически;
  - состояние «не настроено» с инструкцией и упоминанием `viewer/feed-config.js`,
    загрузка/ошибка/пусто/повтор; в настройках нет отдельных экранов-заглушек YouTube.
- `PhoneHome.tsx` + `PortfolioMenu.tsx` — иконка `DEV FEED` (оранжевая плитка с
  play-рамкой) в сетке 3×2 из 6 приложений, лист `.phone-devfeed-app` с iOS-зумом,
  Escape/«назад», запись в память маскота (`app:devfeed`). RADAR в телефоне убран —
  новости живут пятым разделом сайта (`docs/BLOG.md`).

## QA

Блоки `dev feed` в `scripts/qa_hero.mjs` (набор `dock`, мобильный 390×844):
- без ключа: статус `unconfigured`, заголовок «DEV FEED пока не настроен», упоминание
  `viewer/feed-config.js` и YouTube Data API v3, перечислены 4 категории, 0 iframe и
  0 запросов к YouTube API;
- с замоканным ключом/API (dpr 1, чтобы cross-origin iframe в headless получал корректный
  вьюпорт): проверяются параметры `search.list` (`q` с `#shorts`, `videoDuration=short`,
  `maxResults`, `videoEmbeddable`, `key`), фильтрация дублей/private/без id (3 слайда из 6);
  полноэкранная раскладка 390×844 (slide/player/iframe на весь экран, без 16:9-карточки и
  заголовка YouTube), верхние вкладки категорий, нижняя подпись и правая лента действий;
  активный Short — `autoplay=1&mute=1`, `loop=1&playlist=…`, `controls=0`; следующий
  предзагружен, третий — постер; чистые title/channel/description/count, иконка-ссылка на
  оригинал; тап ставит паузу (`pauseVideo`, Play-подсказка), второй тап продолжает
  (`playVideo`); mute/unMute команды и `aria-pressed`; лайк сохраняется в `localStorage`;
  share получает title/text/url; вертикальный скролл активирует второй Short, сбрасывает
  паузу и подгружает iframe третьего (индексы `1|2`); смена категории Tech News делает
  новый запрос и сбрасывает ленту к первому ролику; возврат в AI Trends читает кэш без
  запроса; ручное обновление форсирует запрос; повторное открытие приложения не делает
  запрос; нет overflow/ошибок консоли.
