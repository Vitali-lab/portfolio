# Redesign v2 — Liquid Glass 2.0 + mobile smoothness

## Goal
Rework the Chibi portfolio UI into a tactile Apple-style liquid-glass experience:
- smooth opening/carousel/page animations and character motion on phones
- liquid-glass mascot dock in the bottom-right corner (face orb → Игра / Чат)
- full-screen liquid-glass page transitions that hide the 3D hero instead of stretching the slab
- premium Projects index (glass panel + cover thumbnails), consistent editorial pages
- clear mobile layout: no overlapping blocks, reserved bottom dock strip
- current scope decision (owner): character side-stories are temporarily off — rope mission on
  Projects, restored couch/TV scene and idle phone/armchair story are disabled behind feature
  flags (`MISSION_ENABLED`, `TV_SCENE_ENABLED`, `SOFA_STORY_ENABLED` in `viewer/hero.html`),
  code kept for later.

## Done
1. **Real liquid-glass surfaces restored**: desktop keeps the local Liquid Glass WebGL library on
   the menu slab, dock orb/bubbles, arrows, social pills, next/back buttons and project links
   (17 canvases on section pages, 9 on the menu). Phones keep one WebGL lens on the hero slab and
   use tuned CSS glass for small controls (lighter boot, smoother frames). Optics in
   `hero-ui/src/components/glass-optics.ts` (soft refraction `0.72`, bright rim line, tighter
   bevel, no muddy inner band). Pearl aurora backdrop + rich milky page gradient make refraction
   visible on the white monochrome canvas.
2. **Mobile smoothness**: `MAX_RENDER_DPR = 2` (was 1.25 — softened the mascot on 3× screens),
   adaptive step-down floor 1.25 (was 0.7) (0.6 s window, 22 ms threshold), shadow map off on phones (contact blob kept), `animate()` paused while an
   opaque section sheet covers the stage, no `backdrop-filter`/`filter` transitions.
3. **Mascot dock**: `MascotDock.tsx` — real mascot face crop orb (`mascot-face.webp`), upward
   Игра/Чат bubbles on the menu; the dock slides away while any section page is open (so it never
   covers page content/footer) and returns on the menu; labels, toast, Escape, outside click,
   ARIA/inert, reduced-motion.
4. **Page transitions**:
   - open: sheet unfolds from the slab with `clip-path` (680 ms); top bar and content cards
     stagger in while the heading/intro fade at their final position (no moving/jumping title);
     desktop morphs a fixed title across to the exact final page-title rect (measured with the
     intro transform removed), then hands off without a pixel shift;
   - close: the menu slab stays rendered under the sheet, page content fades out quickly, sheet
     opacity crossfades into the real glass slab while it folds back — no blank panel / text jump;
   - next-section ("следующий раздел"): old page eases out (`170 ms`), new page rises in with a
     staggered entrance and a glass sheen sweep; reduced motion swaps instantly.
5. **Pages redesign**: About statement + 3 trait cards; Background path card; Stack cards with
   captions; Projects is six always-open glass cards with all info up front (no accordion):
   desktop 2×3 grid fits one 1440×900 screen with no scroll; mobile stacks full-width cards
   «photo → title → description → stack → host + open button», left aligned; tablet/1366-height
   cards fall to one horizontal-card column so text stays complete; next-section footer.
6. **Mobile layout**: the dock is hidden on section pages, so content uses the full height and the
   floating button no longer covers the footer; menu toast floats above the orb; at ≤360 px social
   icons shrink and the toast drops its icon. Overlap audits at 390/360/320 are clean. Mobile
   project cards and section intro are left aligned with the page grid.
7. **Character side-stories disabled** (temporarily, behind flags):
   - Projects rope mission (`MISSION_ENABLED = false`): no rope/swing/quote; projects page behaves
     like other sections, stage stays hidden and paused;
   - restored TV/couch scene (`TV_SCENE_ENABLED = false`): `?restored=tv` and the stored scene
     fall back to calm idle;
   - idle phone/armchair story (`SOFA_STORY_ENABLED = false`).
8. **Head snap fix**: `updateAim()` now eases the look-at weight out (`aimWeight -= dt * 7`) and
   keeps yaw/pitch tracking updated while the weight fades, instead of zeroing it in one frame
   when a dialogue/gesture/state change starts. No bone spikes at transitions in frame traces.
9. **QA**: `scripts/qa_hero.mjs` updated for WebGL slab/desktop controls + mobile CSS controls,
   six always-open project cards, disabled mission/TV/sofa guards, reduced-motion entrance check,
   carousel settle wait and perf sample (projects page). Full run: see `docs/qa/last-run.json`.
10. **Startup smoothness**: loader-time scene warm-up is chunked across tasks (props, then each
    model mesh) so phones don't get a ~350–400 ms main-thread spike; desktop pages reserve bottom
    room for the glass button canvas so `scrollHeight === clientHeight` on all four sections.

## Design tokens
- Surfaces: white `#ffffff`, ink `#0c0e10`, muted ink `rgba(12,14,16,.62)`, line `rgba(12,14,16,.09)`.
- Backdrop: dot grid `rgba(14,16,18,.13–.15)` 22 px, pearl aurora fields (cool blue, rose, mint, lilac at 0.4–0.6 alpha radial gradients) behind glass.
- Glass: clear WebGL lens with white rim (`borderAlpha .78–.85`), soft slab shadow on `.portfolio-slab`;
  CSS `.glass-card` gradient + inner highlight for cards; pill buttons `border-radius: 999px`.
- Type: Unbounded 500 display, tight -0.05em / 0.86–0.98 line-height; Onest 400–600 UI/body.
- Layout: fixed top slab; centered editorial page max-width 1380; page content ends 100 px above the
  bottom on phones for the dock strip.

## Review screenshots
`docs/qa/v2/` — desktop and mobile: menu, dock, toast, about/background/stack/projects (+ expanded),
dock/toast variants.


## Final polish (owner review round)
- **Projects heading** keeps the same `.portfolio-page__title` clamp as every section on desktop and
  phone (no per-section font override); extra breathing room added under the heading and above
  the next-section footer so the giant heading/cards/button do not visually merge.
- **Mobile background** restored to clean white: the pearl aurora backdrop and tinted page-sheet
  gradients are hidden under 760px; only the neutral dot field and white glass remain.
- **Loader** simplified to a minimalist white screen: «Виталий» in Unbounded, status +
  percent in Onest, one 2px hairline progress bar; no aurora/monogram/ring/slab blur.

## DevTools prank off + in-app game sheet
- **DevTools prank disabled**: `DEVTOOLS_PRANK_ENABLED = false` in `viewer/hero.html`; opening
  DevTools (or `?button=1`, or `__heroSim.devtools()`) no longer pulls out the red button or
  plays the explosion/404. `red_button.glb` and `explosion-sheet.webp` are not requested;
  code/animations stay in place behind the flag for later.
- **«Игра» opens in-app**: clicking the dock rocket no longer navigates to `./game/`; it opens
  `.game-page-layer` inside `#portfolio-ui` with the same clip-path unfold/fold + glass sheen
  as section pages, loading `./game/?embed=1` in a transparent iframe. The stage pauses and
  hides, dock hides; the game's topbar back button becomes «назад» and posts
  `vitaly-game:close` to fold the sheet back to the menu without reload. Game embed mode hides
  its own aurora so the app's white/dot sheet shows through.


## Dock orb → phone animation
- Opening the dock orb dispatches `portfolio:dock { open: true }` from `MascotDock.tsx`; the hero
  (`viewer/hero.html`) starts `PhoneTake` from calm idle (or interrupts the short menu
  explanation talking state) and switches to looping `PhoneHold`, with the existing `phoneRoot`
  prop tracking the palm — the mascot takes the phone out and looks at it.
- Closing the dock (orb again, choosing an action, outside click, Escape) dispatches
  `{ open: false }`: hero plays `PhonePutAway`, hides the phone prop and returns to
  `Idle_Breathing` (`state: idle`). Re-opening during the stow resumes `PhoneHold`; if an opaque
  section/game sheet covers the stage, `abortDockPhone()` puts the phone away and resets to idle.
- QA dock suite checks: open → `state === 'dock_phone'`, `clip === 'PhoneHold'`,
  `window.__heroSim.phoneVisible() === true`; close/Чат → `idle`, `Idle_Breathing`,
  phone hidden; game overlay close also returns phone hidden.


## Game pop-up from the phone + app skin
- Dock «Игра»: `MascotDock` → `requestGame` → `portfolio:game-request`; while holding the
  phone from the open dock, the hero plays `PhoneButtonTap` (`state: dock_tap`) and at
  `MENU_TAP_TIME` fires `portfolio:game-open`; `PortfolioMenu` mounts `.game-page-layer`
  with `.game-popup` (iframe `./game/?embed=1`).
- `.game-popup`: desktop 1020×860 centered rounded white liquid-glass window over a
  translucent scrim; phones inset 8px radius 28px; grows from the phone location
  (`transform-origin` bottom-centre, scale .12 → 1) and folds back on close; stage pauses,
  dock hides, menu sits behind inert.
- Game UI restyled monochrome under the app: white glass topbar/overlays/stat cards/ghost
  buttons/back/dpad, ink primary «Играть», grey title accent, white glass face hubs,
  black pressed dpad, white mobile background; direct `/game/` works too.
- QA dock covers `dock_tap / PhoneButtonTap / phoneVisible`, popup inset/radius/embed,
  back/close returning to menu with phone hidden.


## Final pass: arcade inside the same section sheet
- Owner review rejected the phone pop-up as «блок в блоке» with no open animation:
  the game now mounts `.portfolio-page-layer.game-page-layer` with the *same* full-viewport
  glass sheet, dot field, sheen and clip-path unfold/fold as section pages (layout effect
  sets the slab clip before paint, then rAF releases it; iframe gets `game-frame-in` rise).
  `.game-popup` and its scrim/nested card rules are removed.
- Game iframe is transparent and fills the sheet; `viewer/game` was rebuilt as a transparent
  site page: flat topbar chrome mirroring section navigation (site glass back pill, face+name,
  bare stats / glass stats pill on phones, round glass sound/pause), desktop editorial rail
  «как играть» with bonus chips + key caps, dark rounded arcade screen, white glass overlays,
  black CTA, white glass ghost buttons and D-pad. No inner card around the topbar.
- Embedded back label uses `.back__label` (game.js init no longer overwrites the icon span);
  mobile keeps edge-to-edge white sheet with 16px tile size at 390px and readable tiles at
  360/375px. QA dock checks full-viewport sheet, transparent iframe, bare topbar, rail
  visibility, clip-path transition + frame animation, no `.game-popup`, back to menu.


## Owner follow-up: bigger game, no side rail
- Removed the desktop «как играть» side rail entirely so the arcade screen is centered
  and fills the sheet height (690×808 at 1440×900, 378×442 on 390×844; 16px tiles on
  mobile). Topbar is the only chrome; the old external hint line is gone.
- Mini-instructions now live inside the in-game menu overlay under «Играть»/«Закрыть»:
  compact key caps `WASD` `←↑↓→` движение, `P` пауза, `M` звук on desktop; «свайп по
  полю или крестовина» on phones/coarse pointers. Menu copy trimmed to two lines;
  standalone game gets «На сайт» next to «Играть».
- QA dock checks no rail + visible inline menu instructions; game QA 45/45, dock 47/47.


## Pac-Man loader + deploy
- Loader no longer shows «Виталий» and is no longer a name slab: `#loader` now paints the
  game hero (closed/half/open sprites) standing still with a stepped chomp animation while
  game food icons (JS, TS, React, Figma, Node, Python) travel right→left through a dotted
  lane and vanish at the mouth. Below: «загрузка», percent and the 2px progress bar driven
  by real bytes; replay resets to «загрузка». Reduced motion shows one static icon.
  QA load checks no name, 3 pac frames + ≥6 food icons, chomp/feed animation names,
  «загрузка» + numeric %, Onest font and painted scene.


## Mobile d-pad fix
- Touch controls were 44 px (38–46 px on short phones) with per-button pointerdown and
  `pointerleave` release, which made taps feel unreliable. `.dpad` is now 54–64 px per
  button (50–58 px on ≤720px height), 26 px radius, 27 px arrows; `game.js` listens on the
  whole `#dpad` container with pointer capture, 14 px dead-zone, nearest-direction mapping
  for gaps/corners, slide-to-change-direction while held, and clean release on
  pointerup/cancel/lostpointercapture. Keyboard/assistive click fallback keeps working.
- QA mobile checks real `tap()` on the right button, button size ≥56 px, and synthetic
  down→slide→left→release; qa_game 46/46, hero dock suite rechecked.


## Cinema dive into the mascot's phone + in-phone home screen
- Owner asked for a cinematic transition: turn the phone front-to-camera, fly the camera
  into the display like a movie, and snap back out quickly on exit; visualise the game/chat
  menu as apps living in his phone.
- Hero: phone back faces camera while dock is open (as before). On «Багмен» tap:
  `PhoneButtonTap` → `startPhoneDive()`; phone slerps to camera-facing upright orientation
  (`local -Z` screen toward camera, slight handheld roll) and lifts toward the viewer;
  camera `easeInOutQuart` push to cover the viewport with the phone display (distance from
  FOV/aspect). A custom `CanvasTexture` sprite attached in front of the phone front glass
  shows a milky in-phone home screen: status bar/island, chip «портфолио · 2026», «Виталий»,
  live Russian date, app tiles «Багмен» (hero icon) and «Чат» (bubble), active ring on the
  chosen app, home indicator. `body.is-phone-diving` fades menu slab, socials, dock,
  replay; stage stays alive until sheet settles with `keepPhone`.
- React: removed orb clip-path effect; game sheet mounts exactly at screen-fill peak and
  uses keyframe entry (`game-layer-in 220ms`, `game-sheet-in 760ms`, `game-frame-in 640ms`
  + glass sheen) inside the glass `.game-page`; fixed `.is-game-mode` selector to
  `#portfolio-ui.is-open .portfolio-ui.is-game-mode ...` (was targeting host instead of
  child, so the menu slab never hid). `closeGame()` dispatches `portfolio:game-exit`,
  keeps sheet for 460ms with fast 170/210ms fade-out.
- Exit: `p³` over 0.42 s from the stored inside pose to menu camera + held phone; brief beat
  on the phone home screen as the sheet fades, then rapid pull-out, `finishPhoneDive()`
  stows phone/idle and restores menu + dock. Reduced-motion skips dive.
- Docs/QA updated: dock suite now 55 checks (labels «Багмен/Чат», `phoneDive in/inside/out`,
  `phoneFace front`, screen sprite visible, slab/dock fade, glass sheet rect/animations,
  in-game embed chrome, measured exit <0.9 s, post-exit idle/menu/dock); qa_game 47/47.


## Phone launcher redesign (latest owner direction)
- Replaced the face orb + floating Багмен/Чат bubbles with one liquid-glass bottom-right
  phone button using a new hand-authored vector icon `hero-ui/src/assets/phone-dock.svg`
  (generate_image returned "Invalid credential", so the icon was drawn as SVG with matching
  dark body + glass screen). MascotDock is now a single button dispatching
  `portfolio:phone-request`; dock bubbles/toast/open state removed.
- New flow: press → `PhoneTake` → cinematic dive (`phoneDive in → inside`, phone front to
  camera, canvas home screen sprite) → interactive DOM `.phone-menu-layer` (`PhoneHome.tsx`)
  with status bar/island, back pill, «Виталий» + live date, app tiles «Багмен»/«Чат»,
  in-phone chat toast. «Багмен» opens the game layer over the phone menu; game back returns
  to the phone menu; phone back/Escape fires `portfolio:phone-exit` (p³ 0.42s snap out,
  DOM phone-layer-out 90ms, GAR phone sprite depthTest:false fixes the dark blob from
  pasted-image-1.png). Site menu/socials/dock/replay hide during the whole phone session.
- QA dock rewritten to 31 checks covering the phone launcher/menu/game-over-phone/snap-out
  flow; docs README/game/ANIMATION_SYSTEM/QA updated with new screenshots.


## iOS / iPadOS phone home + iOS app zoom (latest)
- Owner feedback: make the in-phone menu iOS-style: desktop = iPadOS, phone = iOS; remove
  «портфолио» labels and the owner name; apps open like on iPhone (zoom from icon into
  full-screen app, close back into icon); also fix dark blob from pasted-image-1.png.
- `PhoneHome.tsx` rewritten: blue/pink iOS wallpaper, status bar (Dynamic Island on phone,
  date without island on desktop), glass «назад» pill, live clock + calendar widgets,
  squircle app grid «Багмен»/«Чат», page dots, home indicator. No owner name, no portfolio
  chip, no dock toast. `ChatApp` full-screen iOS-style chat placeholder added.
- 3D CanvasTexture home screen redrawn to match (pastel wallpaper, widgets, small app
  grid, no name/portfolio). Phone screen sprite `depthTest:false`, renderOrder 10 fixes
  the dark intersection blob seen on pull-out.
- iOS app transitions: `openGame(origin)/openChat(origin)` capture tile rect; layers clip
  from `appClip(rect, w*.24)` to full viewport (`560ms/520ms cubic-bezier(.32,.72,0,1)`),
  home scales .93/blur 6px via `.phone-menu-layer.is-app-open`; closing animates clip back
  to icon (`430ms/380ms`) and unmounts after 460/420ms. Game `.game-page` now full-bleed
  (no inset glass sheet), z-index 7 over phone layer 6; game back returns to phone home.
- Reduced motion: explicit opacity 1 open states so layers visible with animation:none;
  own app clips skipped; QA dock 39/39, menu+reduced 42/42.


## Live clock in status bar
- `StatusBar` in `PhoneHome.tsx` now uses `useClock()` for the top-left time (shared by the iOS/iPadOS home and Chat app), matching the clock widget; updates every 30 s.
- `drawPhoneScreen()` in `viewer/hero.html` draws the real local HH:MM in the 3D canvas status bar (redrawn on `startPhoneDive()`/exit), exposed as `stage.dataset.phoneClock`; QA dock checks the canvas clock, home status clock and chat status clock against the browser's local HH:MM.


## Smooth phone handoff (remove last-second jump)
- Screencast of the old handoff showed a ~300 ms frame gap (82 → 382 ms) and doubled 3D/DOM
  home icons. Cause: phone menu mounted only at the peak while `PhoneHome` created a WebGL
  `GlassLayer` canvas + backdrop filters, and the layer faded transparent over the still
  visible 3D canvas.
- Fix: `MascotDock`/`requestPhone` sets `phonePreload` so `.phone-menu-layer.is-preload`
  mounts hidden during the dive; removed `GlassLayer` + `glassControls` from PhoneHome and
  `backdrop-filter` from `.phone-widget`. `.phone-menu-layer.is-open` is opaque immediately;
  `::after` radial `phone-handoff-glow` (560 ms) masks the swap; `.phone-home` settles via
  `phone-home-settle-mobile` (1.045→1, 520 ms) / `phone-home-settle-ipad` (1.09→1, 600 ms).
  QA dock updated for preloaded layer (`is-open` absent, `is-preload` hidden), glow animation,
  no phone-home canvas; dock+reduced 51/51.


## Mobile mascot crispness
- Owner noticed the 3D mascot looked low quality on mobile. Root cause was render resolution, not the
  model/textures: `MAX_RENDER_DPR = MOBILE_PROFILE ? 1.25 : 2` rendered the whole canvas at 487×1055 on
  a 390×844 DPR-3 phone, upscaled 2.4× to 1170×2532 while DOM UI stayed native; adaptive step-down
  could push it to 0.7× (273 px wide). `mascot-mobile.glb` keeps the original 2K WebP maps and looked
  visually identical to `mascot.glb` at the same DPR (mean abs diff ~0.24/255), so simplifying geometry
  is not the cause.
- Fix: `MAX_RENDER_DPR = 2` on all profiles and `MIN_RENDER_DPR = 1.25` on phones. Canvas is now
  780×1688 on 3× phones (2× CSS), matching desktop sharpness; adaptive quality remains as a safety net
  down to the old 1.25× baseline. QA load test checks the 2× canvas; perf mobile rAF stays 60 fps.


## Mobile mascot 2x larger
- Owner: на телефоне маскот сильно маленький. Added `PHONE_PORTRAIT_ZOOM = 2` and
  `MASCOT_FOCUS_Y = 0.555` in `viewer/hero.html`: for portrait phone widths (`w < 600`) the
  portrait camera distance is halved and `portraitLookY` moves toward the mascot so he stays
  centred in the free band between `.portfolio-panel` and `.portfolio-socials/.mascot-dock`
  while doubling in size (unitPixels ~104 → ~210, ~109 px → ~218 px tall on 390×844).
  Tablets (768×1024) keep the original needW=3.8 portrait framing for TV+sofa.
- Verified 390×844: mascot spans ~y 450–668, panel bottom 363 / contacts top 772 (87/104 px
  clearance); 360×740 fits too; phone dive/menu/game flow and responsive matrix pass.
- QA: new menu check `mobile: mascot is ~2x larger and centred between the menu panel and
  contacts`; screenshot `docs/qa/v2/mobile-mascot-2x.png`.


## Menu explanation text + gaze
- Owner feedback: on mobile the contact panel is below, not left; add a line about the phone;
  make the mascot look at the block he is talking about.
- `viewer/hero.html`: split explanation into `MENU_EXPLANATION_DESKTOP` / `MENU_EXPLANATION_MOBILE`
  (≤760 px uses «А снизу — способы связи, выбирай удобный.»), added third line «А внизу справа —
  телефон: там игры и чат.» (`Talk2`, hold 2.0 s). Each line has `look: menu|contacts|phone`;
  `explainLookAngles()` maps the live DOM rect centre of `.portfolio-slab` / `.portfolio-socials` /
  `.mascot-dock` relative to the head screen point into yaw/pitch, active while the line is
  typing or holding; `stage.dataset.look` exposes it. `updateAim` keeps mouse-follow in idle.
- QA `intro`: desktop + mobile (390×844) explanation texts, gaze directions (`gaze.menu` up,
  `gaze.contacts` left/down, `gaze.phone` down-right), overflow/console/requests → intro 52/52.


## Carousel titles no longer cross the panel border
- Owner screenshot: while swiping/transitioning to a block the large slide title ran into the
  panel borders and was hard-clipped mid-glyph.
- `hero-ui/src/components/PortfolioMenu.tsx` + `styles.css`: `.portfolio-slide__content` now
  gets a live displacement-based `opacity` (smoothstep 0.05→0.46) and a 94% counter-parallax
  (`translate3d(-d * 94%)`), so text fades in place with only ~6% travel and never reaches the
  edge; `.portfolio-viewport` adds a horizontal `mask-image` fade (18–38 px). On snap, leaving
  text fades 160 ms, entering text fades 220 ms after a 150 ms beat (no double text overlap);
  drag has no transition. Rebuilt `viewer/ui/portfolio.{js,css}`.
- QA `menu`: added mid-drag assertions (desktop 1200 and mobile 390): mask gradient present,
  active content opacity dropped, every visible title inside the panel bounds → menu 33/33.
- QA stability: phone clock checks tolerate the minute roll-over (`clockNear`, ±1 min), the chat
  clip-path parser handles scientific-notation `round` values, phone-exit timing allows 2400 ms
  under load. Clean full run after all work: **312/312** (`docs/qa/last-run.json`).


## Чат в телефоне (Groq)
- Owner: «теперь давай сделаем чат в телефоне». Заглушка «Скоро здесь появится чат» заменена
  настоящим чатом на Groq (OpenAI-совместимый API), с двумя режимами конфига: прямой `apiKey`
  в `viewer/chat-config.js` или `proxyUrl` Cloudflare Worker (приоритет), чтобы ключ можно было
  держать на сервере.
- `hero-ui/src/components/chat-client.ts`: чтение `window.CHAT_CONFIG` (классический `<script>`
  перед модулем в `viewer/hero.html`), системный промпт с реальными фактами портфолио (проекты,
  стэк, приложения телефона, контакты, без выдуманных данных), `streamChatReply()` —
  `POST {baseUrl}/chat/completions` с `stream:true`, `max_completion_tokens:900`,
  `reasoning_effort:'low'` для `gpt-oss`, `Authorization` только без прокси; SSE-парсер
  `delta.content` + JSON-fallback, таймауты 35 с/30 с idle, AbortController, русские сообщения
  об ошибках 400/401/403/404/413/429/5xx, история в `localStorage` (`vitaly-phone-chat-v1`,
  последние 30 сообщений, в модель — 12).
- `PhoneHome.tsx` (`ChatApp`): iOS-навигация «‹ Домой / Чат / Очистить», приветствие с 4
  подсказками, notice с путём к конфигу и отключённым вводом без ключа, пузыри user/assistant,
  индикатор набора, автоскролл, composer с растущим textarea (`Enter` — отправить,
  `Shift+Enter` — перенос, IME-guard), очистка переписки и `localStorage`; при ошибке пузырь
  откатывается, текст возвращается в поле для повтора; ответ рендерится только текстом.
- `styles.css`: вместо placeholder-блока — стеклянный чат (шапка, welcome, notice, чипы,
  пузыри, typing, composer, send), адаптив 390×844 и десктоп, focus-visible, reduced-motion
  отключает анимации пузырей/набора/кнопок; приложение всё равно открывается без clip-zoom.
- `scripts/chat_proxy_worker.js`: пример Cloudflare Worker (секрет `GROQ_API_KEY`, CORS/OPTIONS,
  whitelist полей, лимиты сообщений и токенов, стриминг SSE). `docs/CHAT.md`: быстрый старт с
  ключом, деплой воркера, лимиты Groq и предупреждение, что ключ в статическом JS виден всем.
- QA `dock` (68/68): без ключа — notice/disabled; mock Groq SSE — заголовки, тело, системный
  промпт, стриминг в пузыри, персистентность, 429 с откатом и повтором, «Очистить»; мобильный
  `proxyUrl` — без `Authorization`, JSON-fallback, композер в вьюпорте; overflow/console чисто.
  Полный прогон: **329/329** (`docs/qa/last-run.json`), скриншоты `docs/qa/shots/phone-chat-*.png`.


## Чат: переезд на OpenRouter (без VPN)
- Groq из РФ/РБ отдаёт `403 Forbidden` на `console.groq.com` и `api.groq.com`;
  через VPN-Лондон был `Access denied` (Clouvider), через VPN-Франкфурт (GTHost)
  заработало, и ключ Groq был выпущен. Но для посетителей без VPN чат не работал.
- Проверка провайдеров без VPN (curl + headless Chrome из Минска): доступны
  OpenRouter (200, CORS `*`), Mistral (401/200, CORS `*`), HF Router (200, CORS `*`),
  Together/Novita (CORS `*`), DeepInfra/SambaNova/Yandex/DeepSeek (без CORS);
  Groq/OpenAI/Anthropic/Gemini/xAI — 403. Выбран **OpenRouter**.
- В Chrome уже был вход в OpenRouter; выпущен ключ `portfolio-chat` (без срока,
  без лимита; подтверждение по коду из почты), ключ записан в
  `viewer/chat-config.js`: `provider:'openrouter'`, `baseUrl:'https://openrouter.ai/api/v1'`,
  `model:'openrouter/free'`, `apiKey:'sk-or-v1-…'` (в чат не выводился).
- `chat-client.ts`: дефолты конфига → OpenRouter, тексты notice/ошибок без привязки
  к Groq («Ключ API», «провайдер»). `PhoneHome.tsx`: notice «ключ API или адрес прокси».
  `chat_proxy_worker.js`: по умолчанию секрет `OPENROUTER_API_KEY` → OpenRouter,
  фолбэк `GROQ_API_KEY` → Groq.
- Живой тест без VPN (headless Chrome, IP Минск): `POST https://openrouter.ai/api/v1/chat/completions`
  → 200 `text/event-stream`, ответ за ~3 с: «Виталий — это специалист, который создает
  интерфейсы, где дизайн и код работают вместе…», история сохраняется, ошибок консоли нет.
  Проверены бесплатные модели: `openrouter/free` (роутит на `nvidia/nemotron-3.5-ultra-550b-a55b:free`,
  ~3.4 с), `recursive/flint-v1.1:free` (~6.5 с); `z-ai/glm-5.3:free` и gemma временно
  429 у провайдера, `nvidia/nemotron-3.5-super-vl:free` завис на 180 с — поэтому
  `openrouter/free` как дефолт.
- Лимиты бесплатных моделей OpenRouter: 20 req/min, 50 req/day (<10 кредитов),
  1000/day после 10 кредитов. Документация обновлена: `docs/CHAT.md`, `README.md`,
  `docs/ANIMATION_SYSTEM.md`, `docs/QA.md`, `docs/game/README.md`.


## Чат-персонаж: фото, набор текста, «не в сети», без welcome-экрана
- Запрос: чат как общение с персонажем; убрать приветственный экран с иконкой/текстом/
  подсказками (`pasted-image-1.png`) — просто чат; добавить его фото сбоку, эффект
  набора текста, промпт «как человек, без преувеличений, иногда шутит и ставит смайлики»;
  на вопрос о модели отвечать, что он не модель, а человек; если модель не отвечает —
  пометка «Пользователь не в сети».
- `chat-client.ts`: `CHAT_SYSTEM_PROMPT` переписан под Виталия-человека (не модель/не ИИ,
  разговорный тон 1–3 предложения, без markdown, иногда шутка + один эмодзи, запрет
  превосходной степени и выдуманных фактов, факты портфолио сохранены);
  `CHAT_SUGGESTIONS` удалены.
- `PhoneHome.tsx`: `ChatApp` без welcome/подсказок; шапка с заголовком «Чат» и статусом
  «в сети» / «печатает…» / «не в сети» (`data-status`); аватар `mascot-face.webp` слева
  от каждого ответа ассистента; typewriter-цикл (тик 18 мс, шаг от backlog, курсор
  `.chat-typing-caret`; reduced-motion — сразу); при ошибке — откат пузыря, текст назад
  в поле, пометка «Пользователь не в сети» (`title` с технической ошибкой), статус
  «не в сети»; успешный повтор возвращает «в сети».
- `styles.css`: убраны стили welcome/icon/hello/copy/suggestions/suggestion/error;
  добавлены `.chat-app__heading`, `.chat-app__status` (цветные точки, pulse у typing),
  `.chat-app__empty`, `.chat-msg__avatar`, `.chat-typing-caret`, `.chat-app__offline*`;
  reduced-motion: `.chat-app__status i`, `.chat-typing-caret`, `.chat-msg`.
- Сборка `viewer/ui`: `mascot-face-C31udomp.webp` снова в бандле.
- Живой тест без VPN (Chrome из Минска, OpenRouter `openrouter/free`): на «какая у тебя
  модель?» ответил «Нет, я не нейросеть и не какая-то модель — я просто Виталий… 🙂»;
  на вопрос о BigFoodMarket — коротко и без пафоса; 200 SSE, ошибок консоли нет.
- QA: `dock` 69/69 (новые проверки person-промпта, typewriter/курсора/статуса,
  аватара у ответа и загрузки картинки, «Пользователь не в сети» + возврат «в сети»,
  очистка в пустой чат, мобильный ввод кнопкой через прокси); полный прогон — см.
  `docs/qa/last-run.json`.


## Деплой: GitHub Pages + прокси Netlify
- Публикация: `portfolio` main (исходники) + `gh-pages` (содержимое `viewer/`, `hero.html` дублируется в `index.html`).
- Ключ OpenRouter нельзя класть в статический `viewer/chat-config.js` на публичном GitHub Pages,
  поэтому поднят серверный прокси: Netlify Function `vitali-chat-proxy`
  (`https://vitali-chat-proxy.netlify.app/.netlify/functions/chat`), исходники —
  `scripts/netlify_chat_proxy/`, секрет `OPENROUTER_API_KEY` в Netlify env, CORS только для
  `https://vitali-lab.github.io` и `http://localhost:8765`.
- Пробовали Cloudflare Worker: залогинились в Cloudflare, зарегистрировали subdomain
  `vitalilab` и задеплоили `portfolio-chat-proxy`, но `*.workers.dev` из РФ/РБ режется по TLS
  (handshake failure), поэтому воркер удалён; скрипт остался как альтернатива для своего домена.
- `viewer/chat-config.js` переведён на `proxyUrl` (Netlify) с пустым `apiKey`; локальный живой
  тест без VPN: `POST .../.netlify/functions/chat` → 200, JSON-fallback, ответ «Нет, я не модель.
  Я Виталий, живой человек… 🙂», аватар и эффект набора работают, ошибок нет.
- QA: полный прогон 330/330 (после правок чата), скриншоты и отчёт в `docs/qa/`.


## Телефон без поворота: игры, джойстик и облачко над меню
- Баг репорта: на коротком мобильном вьюпорте (390×664 / 360×640, Safari с панелями)
  облачко-цитата маскота «Сверху — меню: листай стрелками или свайпом…» уезжало под
  верхнюю стеклянную плиту (`#portfolio-ui` z-index 20, у `#quoteAnchor` был auto) и текст
  не читался. Фикс в `viewer/hero.html`: `.quote-anchor { z-index: 60 }`, высота облачка
  запоминается в `formatQuote` (`quoteBoxH`) и `positionQuote()` прижимает его к вьюпорту
  (`anchorY = clamp(quoteBoxH+14 … viewH-12)`); тест в `qa_hero --suite=intro` на 390×664
  проверяет `elementFromPoint` в центре облачка, `zIndex >= 60` и попадание в экран.
- Игры адаптированы под телефон без поворота экрана: из `viewer/game/index.html` и
  `viewer/kosmo/index.html` убраны `rotate-gate.css/js` (скрипт gate удалён, предупреждения
  «Поверни телефон горизонтально» больше нет). В портрете обе игры сразу играбельны.
- «Багмен»: D-pad заменён на круглый аналоговый джойстик (`#joystickBase` + рычажок
  `#joystickKnob` с маскотом, стрелки-подсказки): pointer capture, направление по
  доминирующей оси, мёртвая зона ~26% радиуса, рычажок едет за пальцем в пределах кольца,
  сброс в центр на отпускании; свайпы по полю сохранены. В ландшафтном `@media` скрыта
  подпись «назад» (чтобы не обрезалась), в оверлее спрятаны crew/copy (меню не режется на
  короткой высоте). QA `qa_game.mjs`: 49/49 (портрет 390×844 + 360×640, ландшафт 844×390,
  поворот туда-обратно во время игры без паузы, джойстик/мёртвая зона/свайп, 740×360, 667×375).
- «Космобаг»: портретный CSS уже растягивал `.screen` на высоту; после снятия gate портрет
  заработал (мир 390×720, полоса прокачки 6 слотов и «АПГРЕЙД» внизу). Для ландшафта добавлен
  `fitCabinet()` в `viewer/kosmo/game.js`: ширина `.cabinet` считается по фактическому
  `.stage` минус высота полосы прокачки (и пересчитывается при переносе полосы в меню/из меню),
  поэтому на 844×330/390, 740×360, 667×375 экран 16:9, слоты и кнопка не обрезаются.
  QA `qa_kosmo.mjs`: 83/83 (портрет: меню/старт/драг/апгрейд/пауза; ландшафт: 16:9 + слоты,
  драг, поворот во время боя без паузы; короткие ландшафты).
- `qa_hero` dock: портретный «Космобаг» теперь проверяется как играбельный (старт, экран и
  полоса в вьюпорте) вместо проверки rotate-gate; dock 69/69.
- Деплой: portfolio main + gh-pages пересобраны и запушены (коммиты после фикса);
  живой сайт проверен в headless Chrome на 390×664 (цитата поверх меню), портретных и
  ландшафтных экранах игр без VPN.


## Плавный вход в телефон (без склейки и сдвига) + прокачка домашнего экрана телефона
- Owner: вход «меню → телефон» должен быть плавным, без склейки и без смещения экрана в конце
  (выход «телефон → меню» уже устраивал). Дополнительно: страницы домашнего экрана листаются
  в бок, добавить виджеты как в iOS, иконки можно перемещать (долгое нажатие → jiggle), плюс
  шутка при потряхивании иконки; всё в духе iOS.
- Вход в телефон: 3D-экран телефона во время полёта теперь **пустой пастельный фон** в тон
  меню (`drawPhoneScreen()` рисует только градиент и 4 радиальных пятна, без мини-иконок и
  виджетов), камера влетает в этот фон; в конце дистанции (последние 0.30 с из 0.78 с)
  поверх канваса плавно проявляется полноэкранная `#phoneVeil` (z-index 40, тот же фон,
  `PHONE_VEIL_IN`), к моменту `phone-menu-open` opacity = 1 — подмена 3D-канваса на DOM
  полностью скрыта; затем вуаль растворяется 0.36 с (`PHONE_VEIL_OUT`, easeOutCubic) из
  `updatePhoneVeil()` (работает даже когда непрозрачный слой телефона ставит 3D-сцену на
  паузу). Убраны старые `phone-handoff-glow` и `phone-home-settle-mobile/ipad` — `.phone-home`
  больше не масштабируется/не смещается в конце. Контент домашнего экрана появляется как
  разблокировка iPhone: `.phone-home__main` — `phone-unlock-home` 560 мс (opacity 0→1,
  scale 1.12→1, blur 10→0), статус/бар/футер — `phone-unlock-fade` 380 мс с задержкой 60 мс,
  `animation-fill-mode: backwards`, чтобы не мешать `.is-app-open`; reduced motion — мгновенно.
- `PhoneHome.tsx`: две страницы в `.phone-pages` (native horizontal scroll-snap, свайп
  пальцем; `onScroll` обновляет активную точку; точки — кнопки `role=tab`):
  - стр. 1 — виджеты «время»/«календарь» + добавленные виджеты + сетка приложений;
  - стр. 2 — `.widget-gallery` «Добавь на экран»: Погода (Минск, −1°, снег), Батарея
    (`navigator.getBattery` с фолбэком 84%, полоса и процент), Заметка; кнопки `+`/`✓`
    (`data-widget-toggle`) добавляют/убирают виджет на главной, состояние — в
    `localStorage` (`vitaly-phone-widgets-v1`).
- Иконки: порядок в `vitaly-phone-apps-v1`; долгое нажатие ~460 мс → `is-editing`
  (`phone-jiggle 300ms` на иконках, блокировка горизонтального листания, кнопка «Готово»,
  Escape выходит из режима). В режиме редактирования иконка следует за пальцем/курсором
  (`translate3d + scale(1.06)`, pointer capture), ближайшая чужая иконка получает
  `.is-drop-target`, на отпускании порядок меняется и сохраняется; клик в обычном режиме
  по-прежнему открывает игры/чат. Потряхивание удерживаемой иконки (3 смены направления
  в пределах 1.6 с) показывает шутливый тост `.phone-home__toast` (Багмен «Эй, не тряси! У
  Багмена сейчас баги посыпятся 🤢», Космобаг про турбулентность 🚀, Чат «Сообщения
  перемешались… но я всё видел 🙂») и `navigator.vibrate(12)`, если доступно.
- QA `dock`: +2 проверки handoff (veil ≥0.95 в момент открытия слоя, home без transform/
  settle, `mainAnim === phone-unlock-home`) и +14 проверок домашнего экрана (2 страницы и
  свайп, галерея 3 виджетов, добавление Погоды/Батареи, удаление, long-press jiggle, тост за
  потряхивание, drag-reorder с сохранением, «Готово», восстановление после закрытия, overflow,
  ошибки). `reduced` — unlock/jiggle отключены, veil 0.


## VITALI.LAB · Этап 1 — погодная система (и снег/дождь)
- Добавлен `docs/VITALI_LAB_ROADMAP.md` — большой план развития (погода, сезонный маскот,
  реплики/память, MUSIC, RADAR, DEV FEED на YouTube Data API, статус, GitHub, время суток),
  с открытыми зависимостями (3D-образы, YouTube key, музыка, Habr RSS).
- `hero-ui/src/lib/weather.ts`: Open-Meteo forecast (`temperature_2m`, ощущаемая, влажность,
  осадки/дождь/снег, weather_code, облачность, ветер, is_day, min/max), геокодинг городов,
  `WeatherState` + `subscribeWeather` + событие `vitali:weather`, кэш 20 минут
  (`vitaly-weather-cache-v1`), выбранный город (`vitaly-weather-city-v1`, по умолчанию Минск),
  геолокация только по явному вызову, ошибки не затирают последний прогноз; `publish()`
  отдаёт новый объект состояния, чтобы React обновлялся после выбора города.
- `hero-ui/src/components/WeatherEffects.tsx`: один canvas `.weather-fx` за стеклянными
  панелями — снег (34 частицы моб. / 64 десктоп) или дождь/гроза (44/84), не одновременно;
  пауза и очистка при скрытой вкладке, меню сайта, открытом телефоне/странице/игре; DPR ≤ 2;
  при `prefers-reduced-motion` не монтируется; загрузка погоды отложена на 400 мс.
- `PhoneHome.tsx` + `styles.css`: галерея виджетов показывает живую Погоду (иконка, город,
  температура, состояние); блок «город для погоды» — текущий город, поиск через геокодинг
  со списком результатов, кнопка «Определить моё местоположение», сообщения; виджет
  `.phone-widget--weather` с `data-weather-state`; fallback «Погода недоступна»/«…» при сбое.
- QA `scripts/qa_hero.mjs`: Open-Meteo замокан по умолчанию (`clear`, а также `snow`, `rain`,
  `error`) для независимости от сети; +15 проверок в `dock` (прогноз, поиск «Гомель», выбор
  города и запрос по координатам, виджет, кэш после reload, снег в одном canvas, пауза под
  телефоном, ошибка API, геолокация, дождь) и проверка отсутствия эффекта в `reduced`.
  Полный прогон: **367/367**. `qa_game`: 65/65, `qa_kosmo`: 102/102 (тёмные темы игр).
- Документация: `docs/WEATHER.md`, обновлены `README.md`, `docs/QA.md`,
  `docs/ANIMATION_SYSTEM.md`, `docs/VITALI_LAB_ROADMAP.md`.


## VITALI.LAB · Этапы 3–4 — память/реплики маскота и MUSIC в телефоне
- Этап 3 (`viewer/mascot-brain.js`, `docs/MASCOT.md`): память в
  `vitaly-mascot-memory-v1` (firstVisitAt/lastVisitAt/visits, lastLine*, recentLines,
  openedApps, launchedGames, seenMessages, lastActionAt), без персональных данных.
  Категории реплик: погода (снег/дождь/холод/жара/ясно/облачно), время суток, день недели,
  возвращение (короткое/после перерыва), реакции на действия (music-not-heard один раз,
  played-game, phone) + одноразовые реакции после закрытия телефона (`after:music/chat/
  radar/devfeed/game`). Взвешенный выбор, избегание повторов (`recentLines` до 10) и той же
  категории подряд, сохранение `seenMessages`.
- `viewer/hero.html`: подключает `mascot-brain.js`, вызывает `rememberVisit()` при загрузке,
  слушает `vitali:weather`/`__vitaliWeatherState()` и `vitali:action` (события из
  `PortfolioMenu`), показывает контекстное приветствие в существующем облачке через ~1.8 с
  после restored-экрана (transient-режим, не меняет state 3D) и реакцию через ~1.5 с после
  выхода из телефона с действиями. `cancelTransientLine()` отменяет реплику при открытии
  телефона/страницы/игры/интро; `#stage.dataset.mascotLine/mascotCategory/mascotGreeting`
  для QA. Повторное интро/портал не запускаются.
- Этап 4 (`hero-ui/src/lib/music-player.ts`, `components/MusicApp.tsx`, `docs/MUSIC.md`):
  синглтон-плеер на WebAudio: 4 плейлиста × 3 трека (Focus, Chill, Arcade, Night Drive)
  синтезируются в `OfflineAudioContext` (осцилляторы/шум/фильтры/компрессор) и кэшируются
  как AudioBuffer; один AudioContext/AudioBufferSource, GainNode-громкость, пауза/seek/
  next/prev/автопереход, `sessionStorage` (`vitaly-music-session-v1`, после reload — пауза).
  UI: 4-я иконка MUSIC в сетке 4 приложений, полноэкранный лист с iOS-зумом, обложка с
  вращающейся пластинкой, название/исполнитель, 7-полосный эквалайзер, прогресс/время,
  кнопки, громкость, 4 плейлиста, очередь. Тёмная тема, десктоп/мобилка; reduced-motion
  отключает анимации; ошибка WebAudio показывается статусом, не ломая телефон.
- QA: в `dock` добавлены блоки `memory`/`dialogue` (11 проверок) и `music` (15 проверок),
  в `reduced` — MUSIC без анимаций/звука. Полный прогон: **396/396** (`dock` 131, `reduced` 14).
- Документация: `docs/MASCOT.md`, `docs/MUSIC.md`, обновлены `README.md`, `docs/QA.md`,
  `docs/VITALI_LAB_ROADMAP.md`.


## VITALI.LAB · MUSIC API (SoundCloud) + Now Playing (Bencho) + плоский стиль
- SoundCloud Widget API (`viewer/music-config.js`): `provider` (`auto|synth|soundcloud`),
  `soundcloudPlaylistUrl` (публичный плейлист), опциональные title/author. Без API-ключей:
  ленивая загрузка `w.soundcloud.com/player/api.js`, один скрытый iframe + `SC.Widget`,
  события READY/PLAY/PAUSE/PLAY_PROGRESS/FINISH/ERROR, `getSounds/getCurrentSound/index/
  duration`, `play/pause/next/prev/skip/seekTo/setVolume`, oEmbed для названия/автора/обложки,
  прогресс с троттлингом ~180мс, очередь окном до 30 треков, fallback на синтез.
- `MusicPlayer` получил `source` и состояние `soundcloud`; переключение источника через
  табы «SoundCloud / Встроенный синтез» ставит текущий источник на паузу, не создаёт второй
  виджет; один экземпляр сохраняется при закрытии приложения/телефона.
- `NowPlaying.tsx` (Bencho Sound, MIT · bencho.dev/licence): исходник/комментарии сохранены,
  название/исполнитель/обложка/прогресс/кнопки подключены к реальному плееру; на главной
  виджет `.phone-home__now` показывается при играющей или поставленной на паузу музыке,
  закрытая полоса 92px раскрывается в карточку 209px (сердце, время/остаток, prev/play/next/
  restart), пауза не скрывает виджет; токены Bencho замаплены локально на `.now-playing`
  (без глобальных объявлений), градиенты убраны.
- `MusicApp` переоформлен в плоскую светлую тему без градиентов (solid ink/paper, hairline,
  плоские рельсы прогресса/громкости, плоские обложки/точки плейлистов); иконка MUSIC —
  плоская тёмная плитка. `NowPlaying`/MUSIC прошли ревизию на отсутствие CSS-градиентов.
- QA: +29 проверок в `dock` (блоки `now playing` и `soundcloud`), всего **425/425**
  (`dock` 160, `reduced` 14). Обновлены `docs/MUSIC.md`, `README.md`, `docs/QA.md`,
  `docs/VITALI_LAB_ROADMAP.md`, `docs/ANIMATION_SYSTEM.md`.
- В сборку также вошла параллельная работа по игре «Кодерия» (5-я иконка на home); QA
  ожидания обновлены на 5 приложений. Реальный SoundCloud Widget API проверен вручную на
  публичном плейлисте (416 треков, play/next/seek работают).


## VITALI.LAB · Финальная итерация: чистый SoundCloud, капсула Now Playing, «Блог» и вселенные разделов
- **MUSIC / SoundCloud-only:** убраны синтез, вкладки источников, карточка плейлиста и
  очередь; `MusicApp.tsx` показывает один публичный плейлист через официальный Widget API
  (`viewer/music-config.js` — «Мой плейлист»), мини-спиннер при подключении и состояние
  «Нет сети» с кнопкой повтора. `music-player.ts`: ленивая загрузка API/iframe, один
  виджет, `stopMusic()` (пауза + перемотка + защита от запоздавших событий),
  `retrySoundCloud()`.
- **Now Playing на главной (компактная liquid-glass капсула):** `NowPlaying.tsx` перенесён
  с домашнего экрана телефона на основной экран сайта и виден только пока музыка реально
  играет. Вместо широкой двухрядной карточки — капсула ≤64px в высоту и ≤330px в ширину:
  blur/saturate + градиентный блик + светлая кромка, обложка 36px, название/исполнитель,
  prev/next, заметная тёмная кнопка «стоп» с квадратом и один тонкий рельс позиции
  (громкость и время остались в приложении MUSIC). На паузе/после «стоп»/под
  телефоном, страницей или игрой скрыта.
- **«Новости» → «Блог»:** раздел `news` переименован в `blog` («Блог»), RADAR в телефоне
  отсутствует (6 приложений: Багмен, Космобаг, Кодерия, Чат, MUSIC, DEV FEED). Карточки
  больше не показывают источники, авторов, бейджи и внешние ссылки — клик открывает
  встроенную читалку статьи. Английские материалы переводятся кнопкой «Перевести»
  (MyMemory API без ключей, кэш в `localStorage`, «Оригинал» возвращает исходник, при
  сбое/квоте — сообщение и оригинал). `lib/radar.ts` получил `lang`, `content` и
  нейтральные тексты ошибок/анонсов.
- **Монохромное белое стекло:** все цветные «вселенные», CSS-градиенты, фоновые паттерны и
  пиксельные глифы разделов убраны; главная и страницы — плоские белые стеклянные
  поверхности с чёрной типографикой, без цветных подсветок и значков справа. Интерактивные
  контролы стекла (стрелки меню, контакты, «назад»/«далее», ссылки проектов, орб дока)
  получили пружинный `swell` на hover/press, основная плита меню остаётся неподвижной.
  Всё отключается при `prefers-reduced-motion`.

## VITALI.LAB · Уточнённый премиум-пасс (после обратной связи: «нужна середина»)
- **Переходы и меню — спокойнее и дороже:** убраны варп-оверлеи, «пиксельные» стартовые
  `clip-path`, подписи-плашки на точках и лишние ореолы. Карусель едет 560 мс с мягким
  растворением текста на месте; точки стали минимальными индикаторами (6 px, активный
  растягивается в 24 px полоску цвета раздела). Страница любого раздела раскрывается единым
  `clip-path` из плиты и входит через `page-enter` (opacity + 12 px + scale 0.988),
  контент — коротким каскадом без пружин; сохранены цвета/глифы вселенных и морф-заголовок.
- **«Проекты»:** на широком десктопе (≥1321×821) — редакционная витрина: слева крупная
  featured-карточка BigFoodMarket с большой обложкой и полным описанием, справа индекс из
  5 компактных карточек с превью, названием, описанием, стеком, хостом и кнопкой; всё
  помещается в 1440×900 без скролла. Планшет/мобилка сохраняют одноколоночные карточки.
- **«Стэк»:** светлые изумрудные glass-панели (без тёмных неоновых карточек): метка-точка
  и трекинг у заголовков, стеклянные пилюли с квадратным маркером, мягкие emerald-тени.
- **«Блог»:** белая редакционная лента лучших статей по одной на строку (курирование
  `curateBlogItems`: 8 самых содержательных материалов, квоты Habr 4 / DEV 4 / HN 2,
  отбрасываются короткие заглушки, дубли и ссылочные HN-посты без текста, вычищаются
  «Привет, Хабр!» и `Show HN:`, срезаются голые URL). Без фильтров, категорий, счётчиков,
  обновления, «Показать ещё» и глифов. Каждая строка — дата, время чтения, крупный
  заголовок, анонс в 3 строки и действия «Перевести»/«Читать». Встроенная читалка
  показывает полный текст статьи по абзацам: Habr — из `content` RSS-кэша
  `viewer/radar-habr.json` (обновляется `scripts/update_radar.mjs`), Hacker News —
  self-пост, DEV — лениво через `GET /api/articles/{id}` с кэшем
  `vitaly-blog-articles-v1`. Английские статьи переводятся полностью (заголовок, анонс и
  каждый абзац) через MyMemory с кэшем; кэш ленты — `vitaly-radar-cache-v3`.
- **QA:** полный прогон после финального паса — см. `docs/QA.md` и
  `docs/qa/last-run.json`; проверки блога обновлены на курируемую ленту по одной статье
  на строку, полный текст в читалке и перевод абзацев.
- **DEV FEED — TikTok-стиль:** `DevFeedApp.tsx` переделан из YouTube-карточки в
  полноэкранную вертикальную ленту Shorts: ролик на весь экран, свайп вверх/вниз
  (`scroll-snap`), автоплей muted в цикле, тап — пауза/плей (postMessage `pauseVideo/playVideo`),
  `unMute/mute`, лайк в `localStorage`, Web Share/копирование ссылки, иконка оригинала;
  верхние вкладки категорий и нижняя подпись на чёрных панелях перекрывают нативные
  оверлеи YouTube. Запросы `search.list` получили `videoDuration=short` и `#shorts`,
  добавлен фильтр релевантности по названию/каналу, `maxResults` 24, кэш
  `vitaly-devfeed-cache-v2`. Ключ YouTube Data API v3 настроен в Google Cloud-проекте
  `vitali-lab-portfolio` с ограничениями HTTP referrers и только YouTube Data API v3.
