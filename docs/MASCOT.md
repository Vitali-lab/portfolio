# Маскот: память и контекстные реплики (VITALI.LAB · этап 3)

Маскот помнит визиты и действия посетителя (только локально, в `localStorage`) и иногда
сам начинает разговор через существующее облачко-цитату (`#quote` в `viewer/hero.html`).

## Модули

- `viewer/mascot-brain.js` — `window.VitaliMascotBrain` (чистый JS, без зависимостей):
  - `rememberVisit(now)` — читает/обновляет память при загрузке страницы, возвращает
    `{ firstVisit, isReturning, previousVisitAt, daysAway, memory }`.
  - `recordAppOpen(id)` / `recordGameLaunch(id)` — увеличивают счётчики `openedApps` /
    `launchedGames`, обновляют `lastActionAt`.
  - `composeGreeting({ weather, now, isReturning, daysAway, random })` — выбирает одну
    реплику из категорий с весами и без частых повторов:
    - **погода** (по `kind`/температуре из `WeatherService`): снег, дождь, холод (< +5°),
      жара (> +24°), ясно, облачно;
    - **время суток**: утро (5–11), день (12–16), вечер (17–22), ночь (23–4);
    - **день недели**: понедельник, пятница, выходные, остальные дни;
    - **возвращение**: «О, опять ты!» / «Ну что, продолжим исследовать?» или после
      перерыва ≥ 3 дней — «Давно не виделись» / «О, сколько лет, сколько зим!»;
    - **реакции на действия**: «Ты, кстати, мою музыку ещё не слушал» (если `music` ещё не
      открывали, один раз), «В прошлый раз мы с тобой в игру играли» (если запускали игры),
      «Загляни в мой телефон, там кое-что интересное».
    У каждой категории несколько вариантов; свежие реплики не повторяются (`recentLines`,
    до 10), по возможности не выбирается та же категория два раза подряд. Одноразовые
    реплики попадают в `seenMessages`. Каждый `composeGreeting` сохраняет `lastLine*`.
  - `composeActionReaction(actions)` — короткая реакция после закрытия телефона на действия
    из текущей сессии (`app:music`, `app:chat`, `game:bagmen` и т.д.), одноразово.
  - `weatherSlot`, `timeSlot`, `weekdaySlot`, `peekMemory`, `resetMemory`.
  - Ключ памяти: `vitaly-mascot-memory-v1` (`firstVisitAt`, `lastVisitAt`, `visits`,
    `lastLineId/Text/Category/At`, `recentLines`, `openedApps`, `launchedGames`,
    `seenMessages`, `lastActionAt`). Персональные данные не собираются.
- `viewer/hero.html`:
  - подключает `mascot-brain.js` и в начале сессии вызывает `rememberVisit()`;
  - слушает `vitali:weather` / читает `window.__vitaliWeatherState()` (погодный контекст) и
    `vitali:action` (`{ type: 'app' | 'game', id }` от React — запись в память);
  - после `startRestoredState()` (и восстановленного TV-сценария) через ~1.8 с показывает
    контекстное приветствие в существующем облачке (`startSingleLine(..., { transient: true })`),
    не меняя состояние 3D-сцены и не блокируя управление;
  - после выхода из телефона с действиями в сессии через ~1.5 с показывает реакцию
    (`composeActionReaction`);
  - `cancelTransientLine()` аккуратно снимает/отменяет такое облачко при открытии
    телефона, страницы/игры, нового интро или клике, поэтому он не мешает и не залипает;
  - `#stage.dataset.mascotLine / mascotCategory / mascotSubcategory / mascotGreeting` —
    наблюдаемые атрибуты для QA.
- `hero-ui/src/components/PortfolioMenu.tsx` — `reportVitaliAction()` шлёт
  `vitali:action` при открытии приложения/игры/музыки.
- Первый визит по-прежнему запускает портал/интро; повторный — `startRestoredState()` без
  телепорта и длинного интро, теперь с короткой контекстной репликой.

## QA

Блок `memory`/`dialogue` в `scripts/qa_hero.mjs` (набор `dock`): приветствие на
восстановленном экране (облачко, z-index 60, без overflow), отмена реплики при открытии
телефона, запись `openedApps.chat` и реакция `after:chat` после закрытия телефона,
сохранение истории при перезагрузке (`visits === 2`, новая реплика не повторяет прошлую),
детерминированные проверки слотов погоды/времени/недели, фраз из брифа, returning/action
категорий, одноразовость реакций.
