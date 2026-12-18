# Чат в телефоне (OpenRouter, без VPN)

Чат живёт в приложении «Чат» на iOS-домашнем экране телефона (`PhoneHome.tsx` →
`ChatApp`). Это чат-персонаж: отвечает сам Виталий — дизайнер и
фронтенд-разработчик, через OpenAI-совместимый API
[OpenRouter](https://openrouter.ai). У него фото рядом с сообщениями, ответ
печатается посимвольно, как набор, а статус в шапке показывает «в сети»,
«печатает…» или «не в сети». Плюс потоковый ответ, история в `localStorage` и
очистка переписки.

Почему OpenRouter:

- **работает из РФ/РБ без VPN** — `openrouter.ai` (сайт и `api/v1`) доступен
  напрямую (проверено из Минска и Москвы, в обычном Chrome без VPN);
- **CORS `*`** на `/api/v1/chat/completions` (включая заголовок `Authorization`) —
  браузер может ходить напрямую, без прокси;
- есть **бесплатные модели** (`:free`, например `z-ai/glm-5.3:free`,
  `nvidia/nemotron-3.5-super-vl:free`, авто-роутер `openrouter/free`) — без карты;
- аккаунт создаётся по Google/почте, ключ выпускается сразу в
  <https://openrouter.ai/workspaces/default/keys>.

## Быстрый старт

1. Ключ OpenRouter (начинается с `sk-or-v1-`) создаётся здесь:
   <https://openrouter.ai/workspaces/default/keys> → «New key».
2. В `viewer/chat-config.js`:

```js
window.CHAT_CONFIG = {
  provider: 'openrouter',
  baseUrl: 'https://openrouter.ai/api/v1',
  model: 'openrouter/free', // или конкретная бесплатная модель, например 'z-ai/glm-5.3:free'
  apiKey: 'sk-or-v1-ВАШ_КЛЮЧ',
  proxyUrl: '',
}
```

3. Обновите страницу (пересборка не нужна — конфиг читается на лету).
   В приложении «Чат» откроется просто чат (без приветственного экрана и
   подсказок) со статусом «в сети»; если ключ не задан — статус «не в сети»,
   подсказка «Чат пока не подключён…» и отключённое поле ввода.

В репозитории `viewer/chat-config.js` уже настроен на OpenRouter и публичный
прокси `proxyUrl` (функция Netlify, см. ниже); `apiKey` в файле пустой, ключ
хранится в секрете Netlify.

Модели:

- `openrouter/free` — авто-роутер: выбирает доступную бесплатную модель
  (при проверке отвечал `nvidia/nemotron-3.5-ultra-550b-a55b:free` за ~3.4 с);
  устойчивее всего к временным 429 у отдельных провайдеров;
- `z-ai/glm-5.3:free`, `google/gemma-4-31b-it:free`, `nvidia/nemotron-3.5-super-vl:free`,
  `recursive/flint-v1.1:free` и др. — полный список:
  <https://openrouter.ai/models?max_price=0>. У отдельных бесплатных моделей
  бывают 429 от провайдера или долгие ответы — тогда помогает `openrouter/free`
  или другая модель.

Для моделей `gpt-oss` клиент добавляет `reasoning_effort: 'low'`, чтобы ответ
приходил быстрее.

> **Важно:** `viewer/chat-config.js` — обычный статический файл на GitHub Pages,
> поэтому ключ в нём виден любому посетителю (DevTools → Sources). В публичной
> версии ключа в файле нет: запросы идут через `proxyUrl` (Netlify Function), где
> ключ лежит в секрете `OPENROUTER_API_KEY`. Не вставляйте реальный ключ в
> статический конфиг публичного сайта.

## Прокси (ключ не попадает в браузер)

Если `proxyUrl` задан, чат шлёт запросы туда **без заголовка `Authorization`** —
ключ хранится только на сервере. Публичная версия сайта использует функцию
Netlify:

```
https://vitali-chat-proxy.netlify.app/.netlify/functions/chat
```

Исходники — `scripts/netlify_chat_proxy/` (`netlify/functions/chat.js`,
`netlify.toml`, `public/`). Проект Netlify `vitali-chat-proxy` (аккаунт
`vitalikklimkoreu`), секрет `OPENROUTER_API_KEY` задан для production и
preview-контекстов. Передеплой:

```bash
cd scripts/netlify_chat_proxy
npx netlify-cli deploy --prod --dir=public --functions=netlify/functions \
  --site=1702476c-3302-4305-839b-c5ff9679c302
```

Функция:

- отвечает на `OPTIONS`/ `POST` с CORS только для
  `https://vitali-lab.github.io` и `http://localhost:8765` (переменная
  `ALLOWED_ORIGINS`); чужие Origin получают `403`;
- сама ходит в `https://openrouter.ai/api/v1/chat/completions` с секретом;
- ограничивает число сообщений (16), длину каждого (8000 символов) и
  `max_completion_tokens` (64…2048);
- возвращает обычный OpenAI-совместимый JSON (`stream: false`); клиент чата
  понимает JSON-fallback и всё равно печатает ответ посимвольно;
- не отдаёт ключ и не зависит от VPN: `*.netlify.app` доступен из РФ/РБ
  (проверено curl/Chrome без VPN).

В `viewer/chat-config.js` тогда:

```js
window.CHAT_CONFIG = {
  model: 'openrouter/free',
  apiKey: '', // пусто — ключ живёт в секрете Netlify
  proxyUrl: 'https://vitali-chat-proxy.netlify.app/.netlify/functions/chat',
}
```

**Альтернатива — Cloudflare Worker.** В `scripts/chat_proxy_worker.js` лежит
готовый воркер (секрет `OPENROUTER_API_KEY`, фолбэк `GROQ_API_KEY`, стриминг
SSE, `ALLOWED_ORIGINS`). Учтите: в РФ/РБ `*.workers.dev` режется по TLS
(handshake failure), поэтому для публичного сайта выбран Netlify; Worker имеет
смысл только на своём домене/зоне в Cloudflare.

Добавьте правило Rate Limiting для маршрута прокси, чтобы чужой человек не
выжег дневной лимит ключа.

## Другие провайдеры (проверка из сети без VPN)

Замер из Минска/Москвы без VPN (curl + headless Chrome, декабрь 2026):

| Сервис | Доступ | CORS | Замечания |
|---|---|---|---|
| **OpenRouter** | 200 | `*` | бесплатные модели, ключ сразу; **выбран** |
| Mistral | 401/200 | `*` | бесплатный тариф с ограничениями, нужна регистрация |
| Hugging Face Router | 200 | `*` | токен HF, бесплатные кредиты небольшие |
| Novita / Together | 200/401 | `*` | пробные кредиты/платные |
| DeepInfra / SambaNova | 200 | нет | только через `proxyUrl` |
| Yandex Foundation Models | 401 | нет | РФ-сервис, нужен биллинг и прокси |
| DeepSeek | 401 | нет | платный, нужен прокси |
| Groq | 403 | — | блокирует РФ/РБ; работает только через VPN |
| OpenAI / Anthropic / Gemini / xAI | 403 | — | регион заблокирован |

Настройка на другого OpenAI-совместимого провайдера — это `provider`,
`baseUrl`, `model` и `apiKey` в `viewer/chat-config.js`; при отсутствии CORS
достаточно `proxyUrl`.

## Персона и системный промпт

Промпт — `CHAT_SYSTEM_PROMPT` в `hero-ui/src/components/chat-client.ts`. Модель
играет Виталия:

- отвечает как живой человек в мессенджере: просто, по-дружески, обычно 1–3
  предложения, без markdown, списков и ссылок; на языке собеседника;
- иногда (не в каждом сообщении) по-доброму шутит и ставит один уместный
  эмодзи-смайлик (🙂, 😄, 😉);
- **без преувеличений**: не расхваливает себя и проекты, не использует «лучший»,
  «уникальный», «эксперт», «гений», не придумывает цифры, клиентов, награды,
  отзывы, даты и цены — только факты портфолио из промпта;
- на вопрос «какая ты модель / нейросеть / бот» отвечает как человек: он не
  модель и не ИИ, а живой Виталий; может отшутиться и вернуть разговор к делу;
- факты в промпте: продукт-дизайн и фронтенд, стек React/TypeScript/Vite/Tailwind/
  three.js/GSAP/Blender/WebGL, проекты BigFoodMarket, Golden Motors, Karma Studio,
  Holly, Hush, Автобус 1, 3D-маскот и игры «Багмен»/«Космобаг», контакты через
  иконки соцсетей; неизвестное честно признаёт и не выдумывает.

## Что умеет интерфейс

- **Просто чат**: приветственного экрана с иконкой, текстом и чипами-подсказками
  больше нет — пустой экран и поле ввода. Без ключа показывается только notice
  про `viewer/chat-config.js`.
- **Фото персонажа сбоку**: у каждого ответа слева стоит круглая аватарка
  `hero-ui/src/assets/mascot-face.webp`; у сообщений пользователя её нет.
- **Эффект набора**: ответ появляется посимвольно (шаг ~18 мс, с ускорением при
  накоплении текста) с мигающим курсором; пока текста нет — точки «…».
  При `prefers-reduced-motion` текст выводится сразу, без анимации.
- **Статус в шапке**: зелёная точка «в сети», синяя «печатает…» во время
  ответа; если модель не ответила (ошибка, таймаут, лимит, сеть) — серая
  пометка «Пользователь не в сети» в ленте и статус «не в сети». Неудавшийся
  пузырь откатывается, текст возвращается в поле ввода; после успешной
  повторной отправки статус снова «в сети».
- Пузыри пользователя (синие, справа) и ассистента (стеклянные, слева),
  автоскролл к новому сообщению.
- Отправка по `Enter` или кнопкой ↑; `Shift+Enter` — перенос строки; поле растёт
  до 104 px; во время ответа можно печатать следующее сообщение.
- История хранится в `localStorage` (`vitaly-phone-chat-v1`, последние 30
  сообщений) и переживает закрытие приложения/перезагрузку страницы. В модель
  уходят последние 12 сообщений + системный промпт.
- Кнопка «Очистить» очищает переписку и `localStorage`.
- Ответ модели выводится как обычный текст (React экранирует его, никакого
  `innerHTML`), ограничение длины ответа — 12 000 символов, ввода — 4000.
- Технические ошибки по-русски остаются в `title` пометки «Пользователь не в
  сети» (401/403 — ключ, 404 — модель, 429 — лимит, сеть/таймаут — проверить
  интернет или `proxyUrl`).

## Где что лежит

| Файл | Назначение |
|---|---|
| `viewer/chat-config.js` | рантайм-конфиг (`apiKey` / `proxyUrl` / `model` / `baseUrl`), подключается `<script>` в `viewer/hero.html` |
| `hero-ui/src/components/chat-client.ts` | чтение конфига, системный промпт персонажа, запрос к провайдеру/прокси, SSE- и JSON-парсер, ошибки, история |
| `hero-ui/src/components/PhoneHome.tsx` | компонент `ChatApp`: экран чата, статус «в сети/печатает/не в сети», аватар, эффект набора, пузыри, ввод, очистка |
| `hero-ui/src/styles.css` | стили `.chat-app*`, `.chat-msg*`, `.chat-msg__avatar`, `.chat-typing`, `.chat-app__offline` (iOS-стекло, адаптив ≤760 / ≥761 px) |
| `scripts/netlify_chat_proxy/` | действующий прокси: Netlify Function `chat.js` (ключ в секрете `OPENROUTER_API_KEY`) |
| `scripts/chat_proxy_worker.js` | альтернатива: Cloudflare Worker-прокси (OpenRouter / Groq) |
| `scripts/qa_hero.mjs` (`dock`, `reduced`) | браузерные проверки чата с mock SSE и mock прокси |

Промпт персонажа — `CHAT_SYSTEM_PROMPT` в `chat-client.ts`. После правок
`chat-client.ts` / `PhoneHome.tsx` / `styles.css` пересоберите UI:

```bash
cd hero-ui && npm run build
node ../scripts/qa_hero.mjs --suite=dock
node ../scripts/qa_hero.mjs --suite=reduced
```

Скриншоты проверки: `docs/qa/shots/phone-chat-*.png`
(`desktop`/`mobile` — пустой чат без ключа, `ready-desktop`, `reply-desktop`,
`offline-desktop`, `mobile-reply`).

## Лимиты и приватность

- Бесплатные модели OpenRouter (на момент проверки, декабрь 2026): **20
  запросов/мин и 50/день**, если куплено меньше 10 кредитов; после 10 кредитов —
  **1000/день**. Актуальные лимиты — в
  <https://openrouter.ai/docs/api-reference/limits>.
- Бесплатные модели могут логироваться провайдерами для обучения — не стоит
  отправлять в чат личные данные (в портфолио-чате только публичные вопросы).
- Ключ не сохраняется в `localStorage` и не отправляется никуда, кроме
  выбранного `proxyUrl` или `https://openrouter.ai`. В `localStorage` лежит только
  переписка.
- Запасной вариант — Groq (`https://api.groq.com/openai/v1`, `openai/gpt-oss-120b`):
  быстрее и умнее, но из РФ/РБ доступен только с VPN (см. `docs/qa/last-run.json`
  и историю в `PLAN.md`).
