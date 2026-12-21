# Mascot animation system — audit, sources, clips, Three.js integration

> **Current scope (portfolio v2):** character side-stories and the DevTools prank are
> temporarily disabled behind flags at the top of the `viewer/hero.html` script —
> `MISSION_ENABLED = false` (Projects rope mission), `TV_SCENE_ENABLED = false` (restored couch +
> TV watching scene), `SOFA_STORY_ENABLED = false` (idle phone + armchair story),
> `DEVTOOLS_PRANK_ENABLED = false` (red-button gag + explosion/404 prank; its assets are not
> loaded). The code and clips below stay in place for when they are re-enabled;
> `?restored=tv` currently falls back to calm idle and `?button=1` is ignored.

## Stage 1 — rig & source audit

### Our rig (unchanged)

- Model: `viewer/mascot.glb` (source `exports/mascot_rigged.glb`), 1.0 m tall in glTF units,
  Y-up, **forward +Z**, feet on Y = 0.
- Mesh: 247k tris, 2K WebP textures in the source `exports/mascot_rigged.glb`; the shipped
  `viewer/mascot.glb` is built by `scripts/optimize_viewer.sh` and keeps the full
  **247 405 tris + original 2K WebP maps** (meshopt only, 3.68 MB). The phone copy
  `viewer/mascot-mobile.glb` keeps the original maps with 167 121 tris (50% simplify,
  2.95 MB); the earlier 51k + 1K WebP variant was reverted after a visible quality loss.
  Same rig/skin/32 clips/materials. See `docs/QA.md`.
- Skeleton: 25 bones, root of the body chain `hips` (rest translation Y = 0.300):
  `hips, spine, chest, neck, head, shoulder.L/R, upper_arm.L/R, forearm.L/R, hand.L/R,
  fingers.L/R, palm.L/R, thigh.L/R, shin.L/R, foot.L/R, toe.L/R`.
- Rest pose: T-pose, head/neck/spine local axes aligned with world at rest (X right, Y up,
  Z forward); arms and legs use bone-local rolls handled by `local_quat()` in
  `scripts/15_animations_v2.py`.
- Animated channels: 21 rotation bones + `hips` location + `hand.L/R` scale (hidden palms).
  Face/eyes are rigid; no blink / no eyelid bones.
- Feet: sole is rigidly skinned to `foot.*`; flat-foot rule is `foot_rx = -(hips_rx + thigh_rx + shin_rx)`.
  Ground pass (`clamp_to_ground`) lifts any key that sinks below 0 and, for keys marked
  `_ground=True` (landing/recovery/shake/brush/button), plants the mesh minimum exactly at Y = 0
  (lifts or lowers).
- Fall root motion is **not** baked into the new fall clip: `characterRoot.position.y` in
  Three.js owns the vertical fall, `Fall_Landing` owns only the pose (air → contact → squash).
  No double vertical motion.

### Source library audit (Quaternius UAL Standard, CC0 1.0)

Downloaded only the free Standard glTF (46 clips) for inspection — see `assets/ual/SOURCES.md`
for links, license, and the full clip table. Selected candidates: `Idle_Loop`,
`Idle_Talking_Loop`, `Jump_Land`, `Sitting_Exit`.

### Stage 2–4 — retarget test on the original mascot (rejected for production)

Reference harness: `scripts/24_ual_retarget_test.py` (uses the Blender skill's world-rotation
delta retargeter + explicit 21-bone map).

Result: `mapped: 21, hips_scale: 0.3273, max_error_deg: 0.0`, no unmapped key parts.
**Visual check on the original mascot** showed proportion artifacts:

- `UAL_Idle` — head pitches down (big chibi head + short torso), legs take a wide stance,
  hands hover slightly away from the hips.
- `UAL_Talk` — hands slide to the chest with stiff fingers, wide stance; looks more robotic
  than the authored talk gestures.
- `UAL_Land` — deep human crouch folds the oversized head into the knees and twists the
  torso; unusable without re-authoring the take.

Ruling: **do not ship retargeted UAL takes on this rig**; keep the original skeleton and
author the target clips directly on it (same idea/rhythm, no proportion breakage). This follows
the brief's rule not to proceed with retargeting if the rig test shows serious problems.
Mixamo needs an interactive Adobe login, so no Mixamo files were fetched.

## Stage 5–6 — target clip set (all on the same 25-bone rig, 30 fps)

| Clip | Frames / sec | Type | Start → end pose | Root motion | Notes |
|---|---|---|---|---|---|
| `Idle_Breathing` | 0–120 / 4.0 s | loop | breathing neutral → same | none | gentle breath + weight shift; used after dialogue |
| `Idle_Friendly` | 0–120 / 4.0 s | loop | friendly neutral → same | none | more sway/head tilt, micro arm swing; used during dialogue pauses |
| `Fall_Landing` | 0–32 / 1.07 s | one-shot | air pose → landing squat | **external** `characterRoot` | contact at frame 24 (0.8 s); squash planted at 28–32; ends in `D_SQUASH` |
| `Get_Up` | 0–43 / 1.43 s | one-shot | `D_SQUASH` → base | none | weight shift, rise, small balance overshoot, settle; first key equals `Fall_Landing` last key |
| `Dust_Off` | 0–60 / 2.0 s | one-shot | base → base | none | 4-beat shake off + left/right chest brush, all grounded |
| `Wave_Greeting` | 0–78 / 2.6 s | one-shot | base → base | none | slower two-beat wave, wrist lead/lag, body counter-sway, soft return |
| `Talk1` | 0–84 / 2.8 s | one-shot | base → base | none | right-hand lead, elbow close to body, relaxed fingers |
| `Talk2` | 0–86 / 2.87 s | one-shot | base → base | none | left-hand lead, mirrored weight shift |
| `Talk3` | 0–88 / 2.93 s | one-shot | base → base | none | two-hand open explanation, both hands in front of torso |
| `ButtonGag` | 0–134 / 4.47 s | one-shot | base → base | none | reaches behind right hip (back pocket), pulls red button out, presents, left hand presses, stows back |

Legacy/demo clips (`Idle, Walk, Walk2, Walk3, Run, Jump, Wave, Dance, Fall, Drop, HeroDrop,
SitDrop`) remain in the GLB for `viewer/index.html`. Contact sheets:
`renders/anim_<Clip>.png` (8 frames each). Ground pass output:
`Idle_Breathing 6 mm, Idle_Friendly 6 mm, Fall_Landing 73 mm (air poses lifted for clearance),
Get_Up 6 mm, Dust_Off 13 mm, Wave_Greeting 0 mm, Talk* 0 mm, ButtonGag 4 mm`.

## Stage 7–8 — Three.js integration (`viewer/hero.html`)

- **`characterRoot` group** — owns world Y. `Fall_Landing` action time drives
  `y = 2.25 * (1 - (t/0.8)^2)`; frame 0 is above the camera frustum (hidden), contact at 0.8 s
  matches clip frame 24, then root stays at 0.
- **Central animation controller** — `playClip(name, {loop, fade})` does reset/weight/loop/
  clamp/crossfade. Current entrance is portal-only (the old `Fall_Landing` → `Get_Up` →
  `Dust_Off` → `Wave_Greeting` path was removed): `startPortalSequence()` plays
  `portal_opening` → `portal_emerge` (`WalkPhone`) → `portal_closing` (`Idle_Friendly`) →
  `portal_stow` (`PhonePutAway`) → `talking` with the intro dialogue (`Talk1/2/3`) →
  `startPhoneIntro()` (`PhoneTake` → `PhoneHold` → `PhoneButtonTap` → menu bloom →
  `PhonePutAway` → `Idle_Breathing`), then the short menu explanation.
- **Head look-at is disabled whenever a clip/gesture/dialogue sequence is playing**
  (`aimWeight` eases to 0; only allowed in final calm `Idle_Breathing` when
  `dlg.phase === 'done'`, or during the menu explanation where each line carries a `look`
  target). `updateAim(dt)` uses a bounded time step (`min(dt, 1/40)`),
  two exponential low-pass stages (mouse → smooth → yaw/pitch) and exponential
  weight easing in/out, so a 60–80 ms frame stall never produces a head snap. The aim offset
  (split 68% head / 32% neck, clamped ±24° yaw / ±15° pitch) rotates un-animated pivot groups
  inserted at `chest → __aim_neck → neck` and `neck → __aim_head → head`; it never mutates the
  animated bones directly, because Three's `PropertyMixer.apply` skips writing an unchanged
  animation value (`accu0 === accu1`), which previously left the prior aim offset on the neck
  and doubled it for one frame on repeated breathing keys (visible head twitch). Off outside
  calm `idle`.
- **Typed dialogue bubble** — fixed width/height measured from the full line, text revealed
  character by character at 30 cps with extra pauses on punctuation, blinking cursor, Russian
  lines:
  1. «Привет, я Виталий.» (`Talk1`)
  2. «Внедряю интерфейсы и делаю 3D-модели — от идеи до готового сайта.» (`Talk2`)
  3. «Люблю живое движение, чистый код и скорость.» (`Talk3`)
  4. «Давай покажу подробнее.» (`Talk1`, hold 1.0 s) — after it finishes (or is clicked
     through) the phone intro starts instead of settling into idle.
  After the phone is stowed and the menu + contacts are visible, the mascot explains the UI:
  6. «Сверху — меню: листай стрелками или свайпом.» (`Talk3`, hold 1.6 s, `look: menu`)
  7. Desktop: «А слева — способы связи, выбирай удобный.» (`Talk1`, hold 1.8 s, `look: contacts`);
     mobile (`≤760 px`, contacts row at the bottom): «А снизу — способы связи, выбирай удобный.»
  8. «А внизу справа — телефон: там игры и чат.» (`Talk2`, hold 2.0 s, `look: phone`)
  While a line is being typed or held, `updateAim(dt)` turns the head toward the block it
  describes: `explainLookAngles(look)` takes the block's live DOM rect centre
  (`.portfolio-slab` / `.portfolio-socials` / `.mascot-dock`) relative to the mascot's head
  screen point (`characterScreenPoint(0, 0.98, 0)`) and maps it to yaw (±0.48 rad, right +)
  and pitch (±0.42 rad, down +). So the mascot looks up at the top menu, left at contacts on
  desktop / down at them on mobile, and down-right at the phone launcher. When the line
  ends the look target switches (smoothly panned) or returns to the idle cursor follow.
  `stage.dataset.look` exposes the active target for QA.
- **Red button / DevTools prank** — `red_button.glb` copied from `~/Downloads` to
  `viewer/red_button.glb`; normalized to bottom-center pivot, ~15 cm wide, follows the
  `palm.R` bone during `ButtonGag` (visible 0.60–2.76 s, cap squash around press at 1.90 s).
  Docked DevTools increases the viewport gap by >180 px over the baseline → opens the gag;
  during the opening sequence it is queued and fires after the wave. On press the same
  character portrait is printed to Console; the page visuals and DOM stay untouched (see
  Stage 9 — the portrait also lives as an HTML comment at the top of `hero.html`).
  - `?button=1` plays the gag on load (visual QA); `?nodevtools=1` disables detection.
  - `?speed=0.25` slows simulation for frame inspection.

### Browser verification (headless-free real Chrome)

- Opening sequence states observed via `#stage.dataset`: `falling` (rootY 2.10 → 0.61 → 0) →
  `recovering` → `dusting` → `waving` (`Wave_Greeting`, line 0 types «Привет, как дела?»:
  shown 7/17 → 17/17) → `talking` (`Talk1` line 1 shown 0→43, `Talk2` 0→49, `Talk3` 0→53) →
  `idle` (`Idle_Breathing`, aim 1.00). Console has no page errors.
- Head tracking gate: `aim: "0.00"` throughout falling/recovering/dusting/waving/talking
  and button states; in final idle `aim: "1.00"`, yaw +0.342 (mouse right) / −0.350 (left).
- Button gag close-up frames at t = 0.74, 1.19, 1.55, 1.89, 2.10, 2.53, 2.96 s show
  pocket reach → button reveal → press with left hand → stow; `buttonVisible` true only in
  0.60–2.76 s; replay resets `line`, quote, button and `rootY`.
- Real DevTools test: opening Chrome DevTools on the hero tab triggers the button gag; the
  current implementation finishes with the picture prank (Stage 9) and no OS helper.
- Rapid dialogue skipping test (`?speed=4`, 24 clicks on the bubble in ~1 s): transitions
  `waving → talking Talk1 → Talk2 → Talk3 → idle Idle_Breathing`, no stale `finished` events
  hijack the mixer (`a === current` guard), arms return to the normal relaxed idle pose.

### Phone cinema dive → iOS/iPadOS home screen → iOS app zoom

- **Phone launcher:** `.mascot-orb--phone` (bottom-right) uses the authored vector icon
  `hero-ui/src/assets/phone-dock.svg` (black iPhone body, glass display with two mini-app
  tiles, soft translucent shadow; `generate_image` failed with "Invalid credential", so the
  icon is SVG). Floating dock bubbles / chat toast / open state are gone; the single glass
  button dispatches `portfolio:phone-request`.
- **Dive in:** `requestPhoneMenu()` in `viewer/hero.html` plays `PhoneTake` in `dock_phone`
  and sets `phoneMenuPending`; at `PHONE_MENU_TAKE_AT` (0.8 s, once the phone is out)
  `startPhoneDive()` runs. `phoneDive.phase = 'in'` over `PHONE_ZOOM_DELAY` 0.06 +
  `PHONE_ZOOM_TIME` 0.72 s: phone quaternion slerps from `PHONE_TILT` (back to camera) to
  camera-facing upright (`local -Z` = screen, `Euler(pitch, yaw, roll, 'YXZ')`), lifts
  toward the viewer; camera `easeInOutQuart` pushes to the phone screen normal with
  endpoint distance `min(halfH/tan(fov/2), halfW/(tan·aspect))·0.88` (display overfills
  viewport). `window.__heroSim.phoneDive()` returns `{ phase, t, screenVisible,
  screenOverlay, face }`; `stage.dataset.phoneDive` = `in → inside` (→ `out → idle` on
  exit), `stage.dataset.phoneFace` = `back → edge → front`.
- **3D screen UI:** `initPhoneScreen()` draws a 512×1060 `CanvasTexture` sprite on the phone
  front glass: iOS-style pastel wallpaper (no dots/name/portfolio text), status bar/island,
  two glass widgets (live clock + date, calendar day/month; the top status-bar clock is also live local HH:MM and redrawn on dive start), 4-column app grid with «Багмен»
  (hero sprite) and «Чат» (bubble), page dots and home indicator. `updatePhoneScreen()` fades
  it in as `local -Z` faces the camera. The sprite uses `depthTest:false`, `renderOrder:10`
  so it stays above the phone's baked dark wallpaper while the body rotates during pull-out
  (fixes the dark blob/intersection bug in `pasted-image-1.png`).
- **iOS/iPadOS home (`PhoneHome.tsx` / `.phone-menu-layer`):** at `phoneDive=inside` hero fires
  `portfolio:phone-menu-open`; React mounts a full-viewport pastel wallpaper layer (z-index 6,
  `phone-layer-in 150ms`) with `.phone-home`: status bar (live local HH:MM updating every 30s via `useClock`, Dynamic Island on phones;
  left date and no island on ≥761px), glass «назад» pill, two live glass widgets (time +
  calendar, real `Intl` date/time, matching the status-bar clock), 4-col app grid on phone / 5-col on iPadOS desktop, app
  tiles with squircle radius (~22%) 62–72 px phone and 84–98 px desktop, page dots and home
  indicator. **No owner name, no «портфолио» chip/badge.** Site menu/socials/dock/replay
  stay hidden via `body.is-phone-diving`; panel inert. Chat no longer shows a toast.
- **Seamless handoff (no seam, no end shift):** `PortfolioMenu.requestPhone()` mounts the
  phone menu layer early in `.phone-menu-layer.is-preload` (hidden/inert) during the dive so
  fonts/images/layout are already painted; the `<GlassLayer>` WebGL lens is not used on the
  phone back button (pure CSS `.lg-button`). The 3D phone screen itself is **blank pastel
  wallpaper** matching the phone-menu gradient (`drawPhoneScreen()` only draws the same
  `#f9fcff → #e9f2fb → #f3f8fd → #fdfbff` gradient + four radial blobs; no mini icons or
  widgets, so there is nothing to mismatch the DOM home while zooming). A full-screen
  screen-coloured veil (`#phoneVeil`, z-index 40, exact phone-layer background) fades in
  over the last 0.30 s of the 0.78 s camera push (`PHONE_VEIL_IN`), reaches opacity 1 before
  `phone-menu-open`, completely hiding the 3D-canvas → DOM-home swap; once the real layer is
  mounted the veil dissolves over it in 0.36 s (`PHONE_VEIL_OUT`, easeOutCubic) from
  `updatePhoneVeil()` even while the opaque phone layer pauses the 3D scene. `.phone-home`
  itself has no settle/scale animation — widgets/apps are already in final position; the
  home content appears like an iPhone unlock: `.phone-home__main` runs
  `phone-unlock-home 560ms` (opacity 0→1, scale 1.12→1, blur 10px→0) and status/bar/footer
  run `phone-unlock-fade 380ms` (60 ms delay), both `backwards` so they never fight the
  later app-open blur. Verified with CDP screencast at 1440×900: mascot with blank phone →
  camera fills screen with clean pastel → DOM home unlocks in place, zero double icons,
  no seam, no end shift; reduced motion skips dive/veil/unlock entirely.
- **Swipable home pages & widgets:** `.phone-pages` is a native horizontal scroll-snap
  strip with two `.phone-page` slides (346 px wide on a 390 phone, 1-page width each):
  page 1 = widgets grid + apps, page 2 = `.widget-gallery` with three addable iOS-style
  widgets (Погода −1° Минск, Батарея with live `navigator.getBattery` fallback 84%, Заметка).
  Added widgets are stored in `localStorage` (`vitaly-phone-widgets-v1`) and render as
  `.phone-widget--*` cards on page 1; gallery `+`/`✓` buttons (`[data-widget-toggle]`)
  add/remove them. Page dots are two `role="tab"` buttons (`.phone-home__dot` with inner
  `<i>`), updated from native `onScroll` (`round(scrollLeft / clientWidth)`) and clickable
  (`scrollTo` smooth, instant under reduced motion). Horizontal swipe works by native
  touch panning (`.phone-page` only contains vertical overscroll, so pan chains to the
  pages strip).
- **iOS icon edit mode:** long-press (~460 ms) on a `.phone-app` enters `is-editing` on
  `.phone-home`: icons get `phone-jiggle 300ms infinite` (alternating rotation, staggered by
  `nth-child`), pages lock horizontal scroll, and a dark glass «Готово» pill appears in the
  bar (Escape also exits edit mode instead of leaving the phone). While held/edited, the
  app follows the pointer via `translate3d + scale(1.06)` with pointer capture; the nearest
  other app gets `.is-drop-target`; releasing reorders `vitaly-phone-apps-v1` (persisted to
  `localStorage`, restored on reopening the phone) and blocks the synthetic click. Holding
  and wiggling an icon (3 horizontal reversals within 1.6 s) triggers a playful toast
  (`#/ .phone-home__toast`) with an app-specific joke: Багмен «Эй, не тряси! У Багмена
  сейчас баги посыпятся 🤢», Космобаг «Осторожно, турбулентность! Корабль просит ремни 🚀»,
  Чат «Сообщения перемешались… но я всё видел 🙂» (+ optional `navigator.vibrate(12)`).
  Clicking an app in normal mode still opens the games/chat via `tileRect`; touch callout
  and selection are disabled on icons. Reduced motion disables jiggle/toast animation and
  page scroll stays instant.
- **iOS app opening:** `PhoneHome` passes the tapped `.phone-app__tile` rect to `openGame` /
  `openChat`. Their layers get inline `clip-path: appClip(rect, w*0.24)` (frame 1) then
  transition to `inset(0 0 0 0 round 0px)` (`clip-path 560ms cubic-bezier(0.32,0.72,0,1)` for
  game, 520ms chat). `.phone-menu-layer.is-app-open .phone-home` scales to .93, opacity .62,
  `filter: blur(6px)` — iOS home zoom behind the app. Closing the game (`frame back`/Escape)
  or chat (`Домой`/Escape) transitions clip-path back to the origin tile (430ms/380ms
  `cubic-bezier(0.32,0,0.67,0)`), removes `is-app-open`, and unmounts after
  `GAME_LEAVE_MS=460` / `CHAT_LEAVE_MS=420`. Game layer z-index 7 > phone layer 6.
- **Game full-screen app:** `.game-page` is now full-bleed (`inset:0`, radius 0, opaque milky
  gradient, no glass bezel/keyframes) over the phone home; iframe `./game/?embed=1` fades in
  (`game-app-content-in 300ms 90ms`); stage hidden after settle (`keepPhone`). Closing the
  game returns to the still-open home screen inside the phone (camera unchanged).
- **Chat app (`ChatApp` in PhoneHome.tsx + `chat-client.ts`):** full-screen
  `.phone-app-sheet.phone-chat-app` inside the phone layer with status bar, iOS-style
  «‹ Домой», centered «Чат» with a status line («в сети» green dot / «печатает…» blue
  pulsing dot / «не в сети» grey), glass «Очистить» pill, scrollable `.chat-app__body`
  (plain empty chat — no welcome screen or prompt chips; user blue bubbles on the right,
  assistant white-glass bubbles on the left with a round `mascot-face.webp` avatar on
  the side; `chat-msg-in 220ms`, auto-scroll, `role="log"` live region), and a glass
  pill composer with auto-growing textarea (34–104 px) + blue 36 px send circle.
  Assistant replies are typed out character by character (18 ms reveal loop, caret
  `.chat-typing-caret`, typing dots before the first token; instant under reduced
  motion). The persona prompt casts the model as Vitaly himself: human messenger tone,
  honest with no exaggeration, occasional light jokes and one emoji; if asked what
  model it is, it says it is a human (not a model). Real OpenAI-compatible streaming
  via OpenRouter (free models, reachable without VPN; Groq as fallback with VPN):
  `viewer/chat-config.js` (`proxyUrl` has priority; otherwise direct
  `https://openrouter.ai/api/v1/chat/completions` with `Bearer apiKey`) is loaded by
  a classic `<script>` before the hero module; `streamChatReply()` parses SSE `data:`
  chunks or a JSON fallback, with 35 s request / 30 s idle timeouts, abort on close or
  «Очистить», Russian error mapping (401/403 key, 404 model, 429 limit, network hint).
  When the model fails to answer, the failed bubble is rolled back, the text returns
  to the composer, the status flips to «не в сети» and an inline note «Пользователь не
  в сети» (`chat-app__offline`) appears; the next successful retry returns «в сети».
  With neither key nor proxy a setup notice shows and the composer is disabled.
  `localStorage` history (`vitaly-phone-chat-v1`, last 30 messages). Input: `Enter`
  sends, `Shift+Enter` newline. Reduced motion disables chat bubble/typing/button
  transitions and the app still opens without a clip-path zoom. Proxy example:
  `scripts/chat_proxy_worker.js`; docs: `docs/CHAT.md`.
- **Snap out:** phone home «назад»/Escape calls `closePhoneMenu()` → `phone-layer-out 90ms`
  + `portfolio:phone-exit`; `startPhoneExit()` resumes loop and over `PHONE_EXIT_TIME=0.42s`
  with `p³` easing pulls camera/phone from stored inside pose to menu camera + back-facing
  palm pose. `finishPhoneDive()` removes body classes and calls `abortDockPhone()` (idle +
  `Idle_Breathing`, phone hidden), site menu/dock return. Reduced motion skips dive/app clips
  and opens layers visible with `animation:none` (explicit `opacity:1` open states).
- **QA:** `qa_hero.mjs --suite=dock` = 69 checks (launcher, dive states/front overlay, iOS
  home content/no name/no portfolio text, widget/layout desktop vs mobile, chat zoom open/
  close, unconfigured plain chat notice, mocked SSE direct-key chat with Bearer header /
  persona prompt / typewriter + caret + «печатает…» / avatar side photo / persistence /
  offline note + rollback + retry / clear, mobile proxyUrl chat with JSON fallback and
  CORS/body checks, game zoom open/close, full-screen game, return to home, snap-out
  timing/cleanup).
  `--suite=menu,reduced` covers reduced phone home + chat without animation. Screenshots:
  `docs/qa/v2/desktop-phone-*.png`, `mobile-phone-*.png`, `ios-home-*.png`, `ios-chat-*.png`,
  `ios-game-*.png`.

## Stage 9 — DevTools picture prank, phone + sofa idle story, dialogue polish

### DevTools prank (ASCII comment + Console art + explosion → 404)
- Static DevTools art: an ASCII/shade portrait of the mascot (42 rows × max 54 cols made of
  `░▒▓█`, caption «код превратился в символы 😄») is a real HTML comment at the very top of
  `viewer/hero.html`, right after `<!doctype html>` and before `<html>`. In DevTools →
  Elements it appears as a top-level `#comment` node above `<html>` (no `--`, `-->`, `--!>`
  inside; plain static HTML so no minifier strips it). Before the gag triggers the rendered
  page stays exactly the same.
- Opening docked DevTools (window-size gap grows by >180 px over baseline; `?nodevtools=1`
  disables for QA) plays `ButtonGag`. 280 ms after the red-button press,
  `triggerPicturePrank()` prints the same ASCII comment text into Console
  (`console.log('%c' + commentText, monospace...)`) and calls `triggerBoomPrank()`.
- Explosion prank (`#boom-prank`, z-index 500, pure client-side): lazy-loaded sprite
  `viewer/explosion-sheet.webp` (fetched on the first trigger, not during page load) — 36 frames (6×6 grid, 384 px cells, 665 KB WebP) made from
  the CC0 512×512 explosion animation at
  <https://opengameart.org/content/512x512-explosion> (frames `0001..0036`, original PNGs
  512×512, CC0 license). Canvas full-viewport loop (`triggerBoomPrank`) plays all 36 frames
  in **900 ms** (one big fast fireball, scaled to `1.48 × max(viewport)`, with radial
  white/orange flash, random screen shake decaying over 0.4 s and a bright glow overlay);
  CSS `.boom-flash` adds a quick white-orange radial flash. Canvas ends on solid black.
- After 860 ms `#boom-prank.is-404` reveals the dark 404 screen: huge «404», heading
  «Страница не найдена», text «Кажется, что-то взорвалось. Нажми «Возобновить» три раза,
  чтобы всё починить.», pill button **«Возобновить»**, progress «нажатий: 0 / 3» and three
  dots. Each click increments the counter/dots; only the **third click** calls
  `restoreAfterBoom()` — cancels rAF/timers, removes the overlay and returns to the live
  page (ButtonGag underneath has finished to `idle / Idle_Breathing`), no reload. Works on
  desktop and mobile (404 typography uses clamp / 88vw).
- Verification (`?button=1&nodevtools=1&speed=20`, headless Chromium): Console received the
  ASCII art log; `#boom-prank` appeared with 1280×860 canvas and black background; after
  860 ms `is-404` set, button text «Возобновить», progress «нажатий: 0 / 3»; click 1 →
  «1 / 3» + 1 dot; click 2 → «2 / 3» + 2 dots; click 3 → overlay removed, state `idle /
  Idle_Breathing`, zero console errors.
- `scripts/hero_server.py` is now a plain static preview server (no AppleScript, no POST
  endpoint). The earlier menu/shortcut closing experiment was removed entirely because web
  pages cannot close DevTools on visitors' devices.

### Phone + sofa (60 s idle story, updated)
Hand skeleton already exists and is reused: `hand.L/R → fingers.L/R + palm.L/R` (6 hand bones
on 2 hands; `palm.*` are non-deforming markers, `fingers.*` deform the finger fan). No new
bones were needed for gripping/tapping.

New clips (30 fps, same rig, in `exports/mascot_rigged.glb` & `viewer/mascot.glb`):

| Clip | Frames / sec | Type | Purpose |
|---|---|---|---|
| `PhoneTake` | 0–56 / 1.87 s | one-shot | reaches into back pocket, pulls out phone, holds it at chest |
| `PhoneHold` | 0–90 / 3.0 s | loop | standing breathing while looking at phone |
| `PhoneSurprise` | 0–28 / 0.93 s | one-shot | looks up, surprised as the sofa drives in from the right |
| `WalkPhone` | 0–32 / 1.07 s | loop | walk cycle with phone held in right hand |
| `SitDown` | 0–38 / 1.27 s | one-shot | crouch → backwards hop → land butt-first on cushion |
| `SitPhone` | 0–90 / 3.0 s | loop | seated: taps phone, swings legs, breathes |
| `StandUpPhone` | 0–40 / 1.33 s | one-shot | gets up from the sofa, phone still in hand |
| `PhoneButtonTap` | 0–44 / 1.47 s | one-shot | deliberately taps the phone button twice |
| `PhonePutAway` | 0–60 / 2.0 s | one-shot | reaches behind, stows phone in back pocket, returns to base |

Story & scene facts:
- Trigger: no pointer/keyboard/wheel/touch activity for **60 s** while in calm idle
  (`?idle=<sec>` overrides for QA; `?sofa=1` plays the story immediately on load).
- Character pacing: `CHARACTER_SPEED = 1.22` multiplies character animation/root-motion dt
  (mixer, walk/stand/hop story, sofa drive-in, emojis) so the whole performance is ~22% snappier;
  typing and the 3 s bubble timeout stay in real time.
- Approach/return path (armchair scene): short cubic Bezier around the armchair's front-
  left corner (`WALK_P0 (0,0)`, `WALK_P1 (-0.18, 0.54)`, `WALK_P2 (0.38, 0.42)`,
  `WALK_P3 = STAND_POS ≈ (0.431, 0.549)`), 0.84 m long with 0.19 m clearance; it replaces
  the old 1.28 m waypoint hook. `WALK_TIME = 1.3 s` / `WALK_BACK_TIME = 1.25 s`; the
  character moves and turns simultaneously (`dampAngle`) and blends into `SOFA_YAW = -0.32`
  near arrival / camera `0` near origin — no stop-and-turn phases. The **whole sitting /
  standing-up / phone-tapping phase uses the same yaw as the armchair**, keeping knees, arms
  and shoes clear of armrests/cushion.
- Phone hold: height 0.15 m, tilted back (`Euler(0.62, 0.14, -0.08)`) in the right palm,
  offset `(0.028, 0.030, 0.025)` rotated with `characterRoot`; screen faces the character,
  camera sees the back, hands wrap the edges without intersecting the body.
- Props: `iphone_14_pro.glb` → `viewer/phone.glb` (material `alphaMode:BLEND` +
  doubleSided is converted to opaque, `FrontSide`, `depthWrite:true`, 8× anisotropy —
  removes checkerboard/transparent sorting artifacts). Phone is flipped so the screen faces
  the character (tilted up to his eyes); the camera sees the iPhone back. The hands hold it
  at the sides/back; phone offset is tuned so fingers don't pass through the body
  (`palm.R + (0.025, 0.062, 0.008)`).
- Armchair scene model: `sofa_chair.glb` → `viewer/sofa_chair.glb` (restored from the
  original `viewer/sofa.glb` before the big sofa arrived; raw 1.69 × 1.60 × 1.39);
  `SOFA_SCALE = 0.44` (0.74 m wide × 0.63 m tall, seat top 0.333 m), placed at
  `x = 0.62, z = -0.02`, yaw −0.32 rad; shadow `1.15 × 0.38`. It drives in from the right
  (`SOFA_ENTER_FROM_X = SOFA_X + 5.2`, `SOFA_ENTER_TIME = 1.2 s`, ease-out + bob): states
  `hidden → entering → rest → sliding → gone`. `bringSofaIn()` starts at the end of
  `PhoneTake` (with `PhoneSurprise`) and parks before the walk arrives.
- Armchair sitting geometry: `SIT_DZ = 0.150` onto the 0.333 m cushion; `SEAT_POS =
  sofaWorld(0, 0.175) ≈ (0.582, 0.094)`, `STAND_POS = sofaWorld(0, 0.60) ≈ (0.431, 0.549)`.
  Phone/emojis/SitPhone and the poke-only wake flow above all use this armchair.
- Root flow: walk from origin to the stand spot → turn his back to the sofa (face camera) →
  `SitDown` backwards hop (root moves from stand spot to seat with a 9.5 cm arc during frames
  8–25) → `SitPhone` with emoji sprites spawning from the phone every 0.42 s (8 canvas-drawn
  emojis, drifting up/out, `depthTest:false` so they never clip into props).
- Interrupting the sit: **only a direct poke/tap on the mascot** (`pointerdown` on the
  canvas while `state === 'sofa_sit'`, tested with the screen-space character ellipse
  `isPokeOnCharacter`; cursor becomes `pointer` on hover) or navigating to another page
  (planned later) interrupts him. Other clicks anywhere, keys and touches no longer wake
  him — `noteActivity` only resets the idle timer. Wake-up flow: `StandUpPhone` with root
  moving from seat to stand spot → `PhoneButtonTap` (at 0.42 s the sofa slides right with
  accelerating translation and disappears; phone stays in hand) → `PhonePutAway` → `Walk`
  back to `(0, 0, 0)` → turn to camera → `Idle_Breathing` and the typed line «Я думал, ты
  уже ушёл.» appears centered above him.
- Dialogue window:
  - moved into a zero-size `.quote-anchor`; per-frame positioning is a single
    `translate3d(...)` compositor transform (`will-change: transform`) instead of
    `left/top` layout writes — no freezing/jitter while the character moves;
  - width/height are measured from the full line (`width: max-content`) and frozen during
    typing so wrapped lines don't reflow;
  - it closes itself **3 seconds** after the last typed character / idle quiet
    (`QUOTE_IDLE_HIDE = 3.0`), and cursor stops blinking;
  - clicking the bubble finishes the current line instantly; a second click advances to the
    next reply (or hides a single-line bubble). Bubble clicks don't reach the canvas, so they
    never count as a wake poke in the sofa scene.
- DevTools closing: browser security gives a web page no API to close DevTools, so closing
  was replaced by the pure-client picture prank above (works everywhere). Undocked DevTools
  does not change the viewport and therefore doesn't trigger detection; docked DevTools does.
- Sitting polish on the new sofa: `SEAT_POS` at local z = 0.15 so knees/shins clear the
  cushion front edge and feet dangle; sitting spine/head lean (`hips -4, spine 6, chest 2,
  neck 2, head 8`) stays open and friendly; phone height 0.145 m, tilt
  `Euler(0.95, 0.10, -0.10)`, offset `(0.020, 0.038, 0.018)` rotates with `characterRoot`.

### Verification log (headless Chrome QA, `?speed=...` for fast-forward)
- Full automatic path with `?idle=1&speed=20`: `Fall_Landing → Get_Up → Dust_Off →
  Wave_Greeting → Talk1/2/3/Talk1 («Начинаем?») → intro_phone → intro_hold → intro_tap →
  menu open → intro_put → idle`; after the idle delay → `sofa_phone → sofa_react → sofa_walk
  → sofa_sitdown → sofa_sit (click) → sofa_stand → sofa_tap → sofa_put → sofa_return
  (rootX/Z back to 0) → idle` with the wake line typed (21/21 chars) and auto-hidden
  (`q:false` after 3 s sim).
- Phone visibility and seating frames captured: phone held while the sofa drives in from the
  right (frame early in `sofa_react` has it still off-screen right, next frame at rest),
  walk to sofa, mid-air hop (`rootY 0.05` between stand and seat), seated on the bigger sofa
  with dangling legs + emoji, standing up/tapping, sofa gone, return to center.
- ASCII prank test (`?button=1&nodevtools=1`): `document.childNodes` has a top-level
  `#comment` with the 42-line `░▒▓█` portrait (no `--` inside); the page DOM/visuals stay
  untouched (`#stage` canvas + `#portfolio-ui`, title unchanged); at the press beat Console
  receives one log entry with the full portrait; after the gag state is `idle / Idle_Breathing`
  with zero console errors.
- `scripts/hero_server.py` is now a plain static preview server (no OS automation).

## Stage 10 — portfolio menu reveal after the phone intro

- The portfolio carousel (`viewer/ui/portfolio.css` + `portfolio.js`, built from `hero-ui/`)
  mounts in `#portfolio-ui`, but the host starts hidden (`visibility: hidden`, inner
  `.portfolio-ui` opacity 0, `aria-hidden="true"`, `stage.dataset.menu = "hidden"`). CSS lives
  inline in `viewer/hero.html` after `portfolio.css`, so no rebuild of `hero-ui/` is needed.
- New dialogue line «Начинаем?» ends the conversation. `nextLine()` calls `startPhoneIntro()`
  instead of entering idle: state `intro_phone` plays `PhoneTake` (phone appears in the right
  palm from 0.72 s), `intro_hold` plays `PhoneHold` for `INTRO_HOLD_TIME = 0.55 s`, then
  `intro_tap` plays `PhoneButtonTap`; at `MENU_TAP_TIME = 0.42 s` (first tap beat) the phone
  press calls `setMenuOpen(true)`. After the tap clip, `intro_put` plays `PhonePutAway`, then
  `startMenuExplanation()` runs the two explanation lines with `Talk3`/`Talk1` gestures and
  returns to `Idle_Breathing` when done; `phoneShouldShow()` covers `intro_phone/hold/tap/put`.
  The menu and the contact cards stay open.
- Left-side contact cards (`viewer/ui/portfolio.js` / `hero-ui/src/components/PortfolioMenu.tsx`):
  three liquid-glass pills — Telegram, Instagram, Почта — in `.portfolio-socials`, moved to
  the **left** below the panel by inline overrides in `viewer/hero.html`
  (`left: max(4vw, calc(50% - 690px)); right: auto`, mobile keeps row at bottom; backing
  `.portfolio-social-dots` moved left with mask at 28% 48%). Each has its own `GlassLayer`
  (`data-glass-host`) and icon/arrow. Since they live inside `#portfolio-ui`, they are hidden
  with the menu at first; the mount-time `.portfolio-social-item` animation is overridden to
  `animation: none` and re-triggered on `#portfolio-ui.is-open` (`portfolio-social-in-left`,
  720 ms, delay 300 ms + `var(--i) * 120ms`, slide from x−46 px / blur 8 px with backing dots
  fading in), so they enter together with the menu instead of having already finished while
  hidden. Explanation line 2 says «А слева — способы связи…» on desktop and «А снизу —
  способы связи…» on phones, while the mascot looks toward contacts (left / down).
- Carousel slide transition (`PortfolioMenu.tsx` + `hero-ui/src/styles.css`): the track still
  slides 580 ms, but each slide's `.portfolio-slide__content` is driven by its live
  displacement `d = slot - pos + drag.x / panelWidth`: `opacity` is a smoothstep that reaches 1
  at |d| ≤ 0.05 and 0 at |d| ≥ 0.46, while `transform: translate3d(-d * 94%)` holds the text
  nearly in place (6% of panel travel) so large titles never run into or get clipped by the
  glass border. `.portfolio-viewport` also carries a horizontal `mask-image` edge fade
  (`clamp(18px, 2.8vw, 38px)`) as a second guard. During drag the content tracks the pointer
  without transition; on release/arrow/dot navigation the outgoing text fades first (160 ms),
  then the incoming text fades in after a 150 ms beat (220 ms) with the same 580 ms easing as
  the track, so both never overlap in the centre. Reduced motion disables the content
  transition together with the track.
- Liquid-glass reveal (CSS animation on `#portfolio-ui.is-open`, 720 ms strong ease-out
  `cubic-bezier(0.23, 1, 0.32, 1)`): the panel blooms from `translateY(26px) scale(0.94)` with
  a soft overshoot to `scale(1.008)` and settles at 1; active slide title/body stagger in
  (+140/180 ms, 480 ms, 10 px rise); backdrop and dot field fade and glide down from −14 px.
  Reduced-motion drops the transforms/animations and keeps a plain fade.
- After opening, `setMenuOpen(true)` dispatches `glass-measure` to every `[data-glass-host]`
  (next frame and after 760 ms) so the WebGL liquid-glass layers (panel + two arrow buttons +
  three social pills) recalculate against the new geometry. Replay calls `setMenuOpen(false)`
  and the whole intro repeats (contacts hide too because the host is hidden).
- QA run (`?nodevtools=1&speed=10/20`, headless Chromium): initial `#portfolio-ui`
  `visibility: hidden`, `aria-hidden="true"`, no socials visible; states logged:
  `waving Wave_Greeting(line 0) → talking Talk1/2/3 → talking Talk1(line 4 «Начинаем?») →
  intro_phone PhoneTake → intro_hold PhoneHold → intro_tap PhoneButtonTap (menu opens) →
  intro_put PhonePutAway → talking Talk3(line 0 «Сверху — меню…») → talking Talk1(line 1
  «А слева — способы связи…») → idle Idle_Breathing`. Opened DOM: `.portfolio-social-item`
  animation `portfolio-social-in-left`, all 3 social links `data-glass-ready` with labels
  Telegram/Instagram/Почта and glass rects on the left (x≈51–397, 346×71 px at 1280×860);
  panel `opacity: 1`, 6 glass canvases, zero console errors. Screenshots confirm menu on
  top, contacts on the left, and the explanation bubble above the mascot.

## Stage 11 — entrance: green portal + portal gun

- Assets: `green_portal.glb` and `ricks_portal_gun.glb` copied to `viewer/portal.glb`,
  `viewer/portal_gun.glb` (and `assets/` copies). Portal: 14 meshes, ~23k tris after
  optimization, 512 px swirl texture; gun: 3 meshes, glass + blob materials.
- **Portal-only entrance**: `pickEntry()` returns `portal`, `entryMode` is always `portal`
  (`stage.dataset.entry = 'portal'`), and the old ceiling-fall path/branches are removed.
  «ещё раз» (`replaySequence()`) runs the same portal entrance; if portal/gun assets were
  deferred it shows the loader until they are ready. `stage.dataset.entry` remains for
  diagnostics. The initial plan loads mascot, phone, button, TV, portal and gun behind the
  loader so the first entrance is instant.
- Cookies / returning visitor skip (`chibi_seen=1`, `chibi_seen_at=<ms>`, `chibi_entry=portal`,
  `chibi_rest=idle|tv`; `max-age=31536000`, `path=/`, `SameSite=Lax` written through
  `readCookie()`/`writeCookie()`): on the first visit the portal entrance runs and
  `chibi_seen=1` is written as it launches, so a reload never replays the whole intro.
  `maybeStart()` detects `hasSeenIntro()` and picks a restored scene via
  `pickRestoredScene()`: `idle` opens the calm centre mascot with menu and left contacts
  (`startRestoredState()`); `tv` is temporarily disabled by `TV_SCENE_ENABLED=false` and
  falls back to calm idle. `?intro=1` forces the full intro even with the cookie.
  `localStorage`/`sessionStorage` are not used.
- Loading screen + warm-up: `#loader` is a minimalist white screen with a Pac-Man scene —
  the yellow mascot head stands still (three frame sprites `closed/half/open.webp` stepped by
  `loader-chomp-*` animations) while tech food icons (`js/ts/react/figma/node/python.webp`)
  stream in from the right and vanish at the mouth (`loader-feed`), with a dotted lane
  behind them. Below sit «загрузка», the percentage and a 2px progress bar painted from
  real fetched bytes (`fetchArrayBuffer` + `paintLoader`, click-to-retry on error). No owner
  name/brand text. Assets come from `viewer/game/assets/`, are tiny webp and respect
  `prefers-reduced-motion` (static icon). Onest/Unbounded woff2 files live in
  `viewer/fonts/` and are preloaded in `<head>`; three.js is the local
  `viewer/vendor/hero3d.js`. `maybeStart()` waits for the staged asset plan, then
  `warmUpScene()` compiles/uploads in small tasks behind the loader, fades the loader out and
  starts the entrance.
- Portal prop (`portalRoot → tilt → portalSpin → norm`): source portal normalized to disc
  diameter 1 and tilted `rotation.x = Math.PI/2` so it stands vertically in XY facing the
  camera (+Z); placed at `(0, 0.67, −0.52)`; `PORTAL_DIAMETER = 1.34` (a little taller than
  the 1.0 m mascot). It spins around its normal at `PORTAL_SPIN_SPEED = 2.4 rad/s` while
  visible. Texture gets SRGB + anisotropy + green emissive; a radial green halo sprite
  behind it and a green PointLight in front add glow.
- Entrance sequence (`startPortalSequence`, states via `#stage.dataset.state`):
  1. `portal_opening` (0.86 s): portal scales `0 → 1` with ease-out cubic, character hidden.
  2. `portal_emerge` (1.55 s): character appears behind the portal plane at z = −0.98 and
     walks toward the camera to screen centre z = 0 using `WalkPhone`, while the portal
     keeps spinning.
  3. `portal_closing` (0.72 s): at centre the portal scales back `1 → 0` using the
     time-reversed curve `1 − k³`, halo/light fade (`Idle_Friendly` body pose).
  4. `portal_stow` (2.0 s): `PhonePutAway` — right hand reaches behind the back; the gun
     hides at clip time 0.55 s.
  5. `talking`: at `PhonePutAway` finished the intro `DIALOGUE` starts via
     `startScript(DIALOGUE, startPhoneIntro)`, so the phone tap → menu bloom → contact cards
     → menu explanation flow is identical.
- Portal gun prop: normalized to `GUN_LENGTH = 0.24`; pivot moved to the **middle of the
  handle grip** so the handle sits in `palm.R`. Follows `palm.R` every frame like the phone
  with `GUN_OFFSET (0.030, 0.028, 0.030)` and `GUN_TILT Euler(−0.12, −1.12, −0.36)` in
  character space; shown only during `portal_emerge`, `portal_closing` and `portal_stow`
  before 0.55 s; castShadow enabled; glass material softened (opacity 0.46, depthWrite
  false) and blob gets green emissive.
- Verified in real Chrome (GPU + Playwright QA): Pac-Man loader (no name, chomp/feed animations, «загрузка» + %), portal flow
  `portal_opening → portal_emerge → portal_closing → portal_stow → talking → intro_phone →
  intro_hold → intro_tap → intro_put → talking → idle`, four intro lines, menu with 4 slides
  and 3 contacts, replay stays portal-only (no fall states), zero console errors; cookies
  `chibi_seen=1` + `chibi_entry=portal`.

## Stage 12 — restored "sofa + TV" scene

- Two scenes, two different seats: the **old armchair** (`viewer/sofa_chair.glb`) stays
  in the 60 s idle phone story (Stage 9), while the **new big sofa** from
  `~/Downloads/sofa.glb` → `viewer/sofa.glb` is used **only in the restored TV scene**.
  Couch raw bounds 80 × 39 × 38; pre-rotated `rotation.y = Math.PI/2` so front faces +Z and
  width lies along X; `COUCH_SCALE = 0.016` → 1.28 m wide × 0.61 m tall × 0.62 m deep,
  seat top ≈ 0.326 m (1024 px textures, SRGB + anisotropy, 14k tris). Placed at
  `COUCH_X = 0.95, COUCH_Z = -0.02`, `COUCH_YAW = -0.95` rad (turned even further left),
  shadow `1.72 × 0.52`. `COUCH_SEAT_POS = couchWorld(0, 0.15) ≈ (0.828, 0.067)`,
  `COUCH_STAND_POS = couchWorld(0, 0.60) ≈ (0.462, 0.329)`. On wake `tv_stand` moves to
  `COUCH_STAND_POS`, then `slideCouchAway()` sends the couch off to the right
  (`updateCouch`, same accelerating slide/gone phases as the armchair), while `tv_return`
  walks the straight 0.57 m line back to origin.
- TV asset: `928c4eb3c875463bbde6fda85b7d8b3a.glb` → `viewer/tv.glb` (raw panel
  1.32 × 0.84 × 0.18; desk-stand mesh `Tv1_2` / `Tv1_Stand_Material` hidden so it is
  wall-mounted).
- Wall TV prop: normalized to `TV_WIDTH = 1.06`, centered, placed at
  `TV_POS = (-0.20, 1.16, 0.55)`, `TV_YAW = 0.36` rad (left edge turned toward the camera). Its glass
  mesh had no UVs, so planar UVs are generated from its geometry bounds and replaced with
  `MeshBasicMaterial` + a 512×288 animated `CanvasTexture`: `drawTvFrame(t)` paints dark
  teal screen, rotating green rings, «ВИТАЛИЙ TV» / «LIVE · ПОРТФОЛИО 24/7», scanlines and
  vignette; refreshed every 0.08 s while the TV is on. A soft blurred rounded-rect shadow
  sprite sits on the white wall behind; a cyan `PointLight` in front adds screen glow.
- Restored TV frame (`startRestoredTvScene`, chosen by `chibi_rest=tv` / `?restored=tv`):
  states `rest_tv`, `stage.dataset.restored = '1'`, `restoredScene = 'tv'`; the big couch is
  shown at rest (`showCouchAtRest` at `(COUCH_X, 0, COUCH_Z)` with yaw `COUCH_YAW`); mascot
  at `COUCH_SEAT_POS` with `rotation.y = COUCH_YAW`, clip `SitPhone` looped (phone hidden,
  emojis off), no dialogue.
  `applyTvGaze(dt)` layers a damped head/neck look-at on top of the seated pose
  (yaw −0.12 rad, pitch −0.36 rad + tiny wobble, 68% head / 32% neck) so he watches the
  TV almost straight ahead of the strongly left-turned couch; `tvGazeW` resets when the TV
  scene ends.
- Interrupting `rest_tv`: only a poke/tap on the mascot (`isPokeOnCharacter`, same
  screen-space ellipse as the sofa story; cursor `pointer` on hover). Any other click/key is
  ignored. `startTvWakeSequence()` calls `vanishTv()` and starts `tv_stand`
  (`StandUpPhone`, root moves `COUCH_SEAT_POS → COUCH_STAND_POS`). When `StandUpPhone`
  finishes, `tv_return` starts (`Walk`, straight line from `COUCH_STAND_POS` back to
  origin), `slideCouchAway()` sends the big couch off to the right via `updateCouch`, then
  `idle / Idle_Breathing` + wake line «Я думал, ты уже ушёл.».
- TV disappearance animation (`vanishTv`/`updateTv`, `TV_VANISH_TIME = 0.68 s`): screen
  brightness drops to near-black over 0.18 s, then the panel gives a tiny pop, lifts 10 cm,
  tilts slightly and collapses upward (`lift³`) while material opacities, wall shadow and
  cyan light fade out; then `resetTvProps()` hides it. Works when poked in `rest_tv` and
  resets on replay (`abortSofaSequence()` calls `resetTvProps()`).
- Verification: `?restored=tv&nodevtools=1` renders menu top, contacts left, angled TV
  center-left with «ВИТАЛИЙ TV» screen, mascot seated on the new big couch right; no console
  errors. Clicking empty space / Space leaves `rest_tv` unchanged; hovering mascot sets
  `cursor: pointer`; clicking him triggers `tv_stand StandUpPhone` → `tv_return Walk` →
  `idle Idle_Breathing` with wake line typed (`21/21`), TV and couch gone on the right,
  `rootX/Z = 0`. `?sofa=1` verified separately: the old armchair drives in from the right,
  curved 0.84 m walk, armchair sits with phone/emojis (root 0.56, 0.15).

### Mobile / responsive check

- `fitCameraToAspect()` (called from `resize()`) switches to a portrait camera when
  `aspect < 0.9`: pulls the camera back along the desktop view direction (`needW = 3.8 m`
  to fit TV left edge to couch right edge with margin) and aims at `y = 1.82` so the scene
  sits in the free vertical band between the menu panel and the bottom contact row.
- **Phone size:** on phone portrait (`w < 600`) `portraitDist = fitDist / PHONE_PORTRAIT_ZOOM`
  with `PHONE_PORTRAIT_ZOOM = 2` (390×844: 7.67 m instead of 15.35 m) and the look target
  moves toward the mascot: `portraitLookY = MASCOT_FOCUS_Y + (PORTRAIT_LOOK_Y - MASCOT_FOCUS_Y) / zoom`
  (`MASCOT_FOCUS_Y = 0.555`, so ~1.19 instead of 1.82). That makes the mascot ~2× larger
  (~210 `unitPixels` / ~218 px tall on 390×844) while keeping him centred in the free band
  between the panel (`bottom ≈ 363`) and contacts (`top ≈ 772`), with ~85 px clearance.
  Tablets (`w ≥ 600`, e.g. 768×1024) keep the original portrait fit for the TV + sofa scene.
  Horizontally it centres the **character**: `portraitLookTargetX()` returns `0` for
  idle/intro/armchair scenes (mascot exactly at screen centre) and `COUCH_SEAT_POS.x`
  (`≈ 0.828`) for `rest_tv`/`tv_stand` so the seated mascot is centred too while the TV
  stays fully visible on the left; `syncCamera` eases the pan on wake. Desktop keeps
  `HOME/LOOK`; idle camera bob uses `camHome/camLook`.
- At 390×844 headless Chromium: current character point in idle restored is `x = 195`
  (centre of 390), TV restored is centred on the seated mascot, full TV + couch + mascot
  visible between menu (`y 67.5..379.8`) and contacts (`y 772..828`), `scrollWidth = 390`,
  zero console errors. Old armchair scene (`?sofa=1`) renders the armchair (root at
  `0.56, 0.15`, SitPhone) while TV scene renders the big couch. TV scene character point in
  portrait is `x ≈ 194.8` of 390 (centred).

### Section page: suspended-agent mission mode + outfit swap

- Full-screen section page (external `hero-ui` / `viewer/ui`, `.portfolio-panel.is-page`) opens a dedicated
  overlay scene with the mascot in a **plain black sweater** on a **single rope**. The shirt faces are assigned
  to a second material slot `JerseyOutfit` (same atlas initially) in `scenes/mascot_rig.blend`; the other
  faces keep the untouched `Material.001` atlas/normal/roughness maps. `setMascotOutfit(true)` switches only
  `JerseyOutfit` to a plain charcoal material (maps removed, color `#25221f`, roughness 0.84, metalness 0)
  — no crest/lettering is possible because no texture is bound. Face/hair albedo and normal maps stay
  original; in mission mode only their noisy metallic/roughness maps are flattened (`metalness=0`,
  `roughness=0.86`) and `normalScale` zeroed, so the face renders clean without seam/acne lines at large size.
  Closing the page restores the green jersey and the prior restored scene (`idle` or TV).
- `JerseyOutfit` face assignment is computed from the baseColor atlas + 3D flood fill from teal jersey
  triangles inside the torso shell (yellow/cream logo faces included; skin excluded by hue), 26 397 faces;
  the shared atlas itself is not re-encoded, so the face texture is bit-identical to the original.
- Mission mode (`state = mission`, datasets `mission`, `missionSpin`, `missionReact`, `outfit`) plays the
  GLB clip `MissionFloat` (150 frames = 5 s loop at 30 fps): body horizontal and **face-down** (belly angled
  toward the floor, 25° tilt toward the camera), T-pose arms (relaxed elbows, open hands/fingers), legs
  spread wider than shoulders, soft knees and pointed feet, with gentle limb lag/sway. Root orientation is
  `qz(90°) * qy(-65°)`; the head/neck adds ~61° yaw to look at the viewer. Because the lower face/chin
  vertices were originally weighted to `neck`/`chest`, a large head turn broke half the face on this LBS rig;
  therefore every non-jersey vertex above rest `z = 0.50` (whole head, hair, chin/jaw and neck cap — 72 961
  vertices) is rigidified to `head = 1.0` in `scenes/mascot_rig.blend`. The entire head/face rotates as one
  rigid oval and stays symmetric while the body remains face-down. There is **no Y-axis spin** — he keeps facing the viewer. Runtime adds
  a slow vertical bob (~4.4 s / 7.3 s layers), tiny longitudinal roll (~6.2 s) and screen-space cursor
  tilt/kick (spring-damper) plus small additive bone head/arm/thigh reactions; desktop fine-pointer only,
  disabled on mobile/touch and under `prefers-reduced-motion: reduce`.
- Camera in mission mode looks straight at the mascot (no off-axis perspective skew on the face) and shifts
  the transparent canvas right by `(xFrac - 0.5) × width`, placing him at 80% desktop / 72% mobile. One rope
  cylinder hangs behind his back from above the viewport. On page open he slides in quickly from above the
  viewport (auto progress 0→1 at 0.5/s ≈ 2 s, smoothing `1 - exp(-dt·10)`) and rests **slightly above the
  vertical middle of the screen** (desktop `toY = 1.80`, mobile `2.06`). Wheel/touch scroll accelerates/
  contributes descent (`missionScroll`, 0..1). Reduced motion starts directly at the rest spot (no bob/roll,
  no cursor reaction); scroll still works. Closing via `.portfolio-page__back`, Escape or hash clear restores
  the green jersey, camera/canvas layer and scene.
- **Projects page only:** `isMissionPageOpen()` requires `.portfolio-panel.is-page` containing
  `.projects-grid` / `.projects-stack` / `.project-card` / `.project-item` (or hash `#/projects`). Other sections (`о себе`, `бэграунд`, `стэк`)
  keep the normal green-jersey hero behind the page, no rope/black sweater/mission dialog, and Back closes
  them immediately.
- **Dialog bubble** reuses the hero's original `#quote` speech bubble — identical white rounded card,
  tail, shadow, font, typing cursor and `startSingleLine` typewriter — positioned above the mascot's head
  by `positionMissionQuote()` (projects `headBone` through the mission camera plus the canvas x-shift,
  `quoteAnchor` z-index 60 while in mission). The intro line «Такс, что это у нас тут за бриллианты?»
  starts only after he has finished descending and rests slightly above the middle. Clicking any
  `.project-card` or `.project-item` (capture-phase delegate; links and accordion still work) retypes the
  bubble with a project story: current mock stories for BigFoodMarket and Golden Motors in
  `MISSION_PROJECT_STORIES`, other items fall back to their DOM title/summary/stack/host. Clicking the
  bubble only finishes the typing; the quote is hidden on exit and on non-project pages.
- **Mission completion:** clicking `.portfolio-page__back` or pressing Escape on the projects page is
  intercepted (`capture` + `stopImmediatePropagation`) while `missionMode` is active. First the quote bubble types
  «Миссия выполнена.», then after a 1.5 s pause once the line is spoken (`missionClimbPhase: speak` →
  `climb`) the mascot climbs back up the rope (`missionClosing`, `missionClimbT`, ~1.35 s; reduced motion
  0.4 s) with the quote hidden; only after the climb `finishMissionRise()` re-clicks the page's real Back
  button (`missionBackBypass`) so the UI closes. Non-project pages and non-mission states are untouched.
- **Return to main:** completed projects mission exits with the green jersey restored and calls
  `startMissionReturnWalk()` (state `mission_return`): as soon as the menu closes he starts walking in
  immediately from fully off-screen **behind the left edge** (`MISSION_RETURN_START_X = -3.60`, yaw +π/2)
  with the `Walk` clip over `MISSION_RETURN_WALK_TIME = 4.0 s` (smoothstep, ~0.9 m/s), turns to face the
  camera near the centre,
  settles at `(0, 0, 0)` into `idle / Idle_Breathing`, and types «Ухх, это было круто!» in the same quote
  bubble. This fixes the missing mascot after closing the menu. From the restored TV
  scene the TV view is restored and the same line is shown. If the UI closes the page without the
  completion climb, `startRestoredState()` still restores the visible green-jersey mascot at centre.
- Verified headless: intro quote stays hidden during descent and types only at rest; project clicks
  narrate both BigFoodMarket and Golden Motors in the original quote bubble; Back/Escape shows «Миссия
  выполнена.», waits 1.5 s after speaking, climbs up, closes page, then immediately walks in calmly from behind the left
  edge (no return delay) and types «Ухх, это было круто!»; `#/about` shows no mission/quote and closes immediately;
  zero console/page errors.

**Погодная система (этап 1):** `hero-ui/src/lib/weather.ts` (Open-Meteo forecast + geocoding,
кэш 20 минут в `localStorage`, геолокация только по кнопке, состояние через подписку и событие
`vitali:weather`) и `WeatherEffects.tsx` — один canvas за стеклом (снег 34/64 частицы, дождь
44/84, пауза/очистка при скрытой вкладке, меню сайта, открытом телефоне/странице/игре,
`prefers-reduced-motion` отключает). Подробности — `docs/WEATHER.md`, проверки — `dock` 103 и
`reduced` 13. Вход в телефон дополнительно: `#phoneVeil` теперь растворяется по wall-clock
(`veilOutStart`), чтобы 0.36 с не растягивались при просадке первых кадров unlock-анимации.

**Маскот-диалог и MUSIC (этапы 3–4):** контекстные реплики живут в `viewer/mascot-brain.js`
и показываются тем же облачком `#quote` в transient-режиме (типографика без изменения 3D-состояния,
отменяются при открытии телефона/страницы); `MusicApp` — тёмный полноэкранный лист с
`clip-path`-зумом, CSS-анимациями пластинки/эквалайзера и WebAudio-плеером-синглтоном
(`hero-ui/src/lib/music-player.ts`), который не зависит от жизненного цикла React-листа.
Подробности — `docs/MASCOT.md`, `docs/MUSIC.md`.

**MUSIC + Now Playing (финальная версия):** MUSIC — плоский светлый плеер одного
SoundCloud-плейлиста (Widget API, ленивая загрузка, мини-спиннер, «Нет сети» с повтором,
prev/play/next, позиция, громкость, эквалайзер); без вкладок, очереди и синтеза.
`NowPlaying.tsx` — белый liquid-glass виджет плеера на главном экране сайта (не в
телефоне): карточка 276 px (256 px на мобилке) с обложкой, названием/исполнителем, рельсом
позиции со временем, контролами shuffle / prev / play-pause / next / repeat и кнопкой
«стоп» поверх обложки; плоская белая заливка без CSS-градиента, blur/saturate, светлая
кромка, мягкая тень. Вход — `main-player-in` (fade + подъём); при перетаскивании
(pointer events, `setPointerCapture`, `touch-action: none`) карточка следует за
указателем, прижимается к краям вьюпорта с отступом 8 px и сохраняет позицию в
`localStorage`. Видна, пока трек играет или стоит на паузе в середине, и скрыта под
телефоном/страницей/игрой, до старта и после «стоп». Подробности — `docs/MUSIC.md`.

**Меню и переходы: спокойный премиум-слой.** Трек карусели едет 560 мс
(`cubic-bezier(0.22, 1, 0.36, 1)`), текст растворяется раньше, чем доходит до края
стекла, и появляется на месте с лёгким подъёмом (`translateY`/масштаб по мере
проявления, маска-затухание у границ). Snap-reset (`is-snap-reset`) не даёт первому
слайду повторно влетать при закольцовке. Вместо точек — минимальные индикаторы: 6-пиксельные
метки, активная плавно растягивается в 24-пиксельную полоску (`width` transition 360 мс)
чёрного цвета `#0c0e10`. Блики-«биконы» и варп-оверлеи убраны.

**Финальный пасс — белое стекло, живые контролы и плавный заголовок.** Главная и все
страницы переведены в монохромное белое стекло: CSS-градиенты, цветные подсветки/
«вселенные», фоновые паттерны и пиксельные глифы (`UniverseGlyph.tsx` удалён) убраны;
остались белые поверхности, тонкие кромки, чёрная типографика и мягкие тени.
Интерактивные элементы существующего liquid-glass кита (`GlassLayer` в стрелках меню,
контактах, «назад»/«далее», ссылках проектов и орбе дока) получили пружинный `swell` на
hover/press; плита меню и карточки остаются неподвижными.

Страница раздела раскрывается `clip-path` из прямоугольника плиты меню (640 мс) и
получает единую анимацию входа `page-enter`: теперь это только мягкое проявление
opacity (560 мс), без `transform` на всём листе, чтобы заголовок не смещался и не
масштабировался во время полёта morph-заголовка. Сам morph-заголовок
(`.portfolio-morph-title`) летит из заголовка слайда в заголовок страницы и обратно
(660/680 мс) и **на телефоне тоже** (раньше на `max-width: 760px`/`pointer: coarse`
он отключался — теперь переход в разделы одинаков на ПК и мобилке); цель полёта
считается по финальной раскладке заголовка страницы, а переносной заголовок получает
`data-section` с теми же `font-weight`/`letter-spacing`, что и заголовок раздела, поэтому
в точке передачи (после 760 мс) позиция и начертание совпадают пиксель-в-пиксель без
рывка. На закрытии лист растворяется только по opacity (220 мс), без `scale`/`translate`
текста. Внутри страницы контент появляется коротким каскадом: `.about-statement`/`.trait-card`
(50/130/180/230 мс), `.path-card`/`.path-step` (50/120/170/220/270 мс),
`.stack-card`/`.stack-pill` (40/100 мс и шаг 28 мс), `.project-card` (70→270 мс),
`.blog-card` (70 мс + шаг 34 мс; только при первом входе, возврат из читалки мгновенный).
Все анимации и `swell` отключаются при `prefers-reduced-motion`.

### Startup / initial load optimization

- **What made the old start slow:** the hero awaited all eight original GLBs before hiding the loader
  (`model + button + phone + sofa + couch + portal + gun + tv`), totaling ~36 MB: `mascot.glb` 16 MB
  (247k triangles), `portal.glb` 9.8 MB, `phone.glb` 3.5 MB, `sofa.glb` 3.4 MB, `sofa_chair.glb` 1.3 MB,
  `red_button.glb` 1.1 MB, `portal_gun.glb` 0.5 MB and `tv.glb` 44 KB. Three.js was also fetched from
  jsDelivr and all requests competed for bandwidth before first launch.
- **Viewer assets pipeline:** `scripts/optimize_viewer.sh` derives lightweight `viewer/*.glb` from the
  source models (`exports/mascot_rigged.glb`, `assets/*.glb`) with `@gltf-transform/cli`:
  meshopt compression (`EXT_meshopt_compression` + `KHR_mesh_quantization`), triangle simplification
  for the phone mascot (50% → 167 121 tris; the desktop copy keeps the full 247 405 tris) and smaller
  WebP textures for phone/portal/gun/button/couch. Both mascot files keep the original 2K WebP maps
  untouched (no recompression) plus `Material.001` + `JerseyOutfit`, rig and 32 clips; phones use
  `viewer/mascot-mobile.glb` (2.95 MB / 2.16 MB gzip) plus a lighter GL profile (DPR 2×, shadows off).
  Note: the earlier 1.25× mobile DPR cap made the mascot visibly soft on 3× phones (487×1055 canvas
  upscaled to 1170×2532), so mobile renders at 2× like desktop; adaptive quality may step down but
  stops at 1.25×. Result: desktop mascot 3.68 MB, mobile mascot 2.95 MB, portal ~381 KB, phone ~97 KB,
  couch ~181 KB, chair ~119 KB, gun ~106 KB, button ~47 KB, TV ~13 KB (critical set ~2.5–3.2 MB gzip
  instead of ~36 MB).
- **Code-side changes:** `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`; local `viewer/vendor/hero3d.js`
  (single ~732 KB / 194 KB gzip bundle of three r170 + GLTFLoader + RoomEnvironment + MeshoptDecoder,
  with a linked sourcemap) replaces CDN module requests and is imported only after the loader's first
  paint (rAF + 30 ms), keeping FCP/LCP at ~0.9 s. Loader and site share locally preloaded
  Onest/Unbounded woff2 files in `viewer/fonts/` (no Google Fonts, no inline data-URI subsets).
  `buildInitialPlan()` picks only the GLBs needed for the current entrance/restored scene
  (portal entry loads mascot, phone, button, TV, portal and gun; ~2.3–3.2 MB critical);
  `scheduleDeferredLoads()` fetches the remaining props after 420 ms / `requestIdleCallback` and
  compiles them off the critical path. The loader shows real byte progress via `fetchArrayBuffer` +
  `paintLoader` and offers click-to-retry on error; replay waits for portal/gun only when that entrance
  is requested. `portfolio.css` and `ui/portfolio.js` are inserted dynamically: on a first visit when the
  phone intro starts, on returning visits in parallel with the critical GLBs. `scripts/bundle_hero3d.sh`
  rebuilds the vendor bundle (use `--sourcemap=linked --sources-content=false`).
- **Rendering profile:** desktop DPR cap 2 / PCFSoftShadowMap 2048; phones DPR cap 2 (crisp mascot; was
  1.25) / PCFShadowMap 1024 (shadows off on phones now), adaptive DPR step-down when smoothed frame time
  stays above 22 ms (~<45 fps), floor 1.25 on phones / 0.85 on desktop; canvas paused in hidden tabs. Mission quote position is clamped to the visual
  viewport (it used to widen the mobile layout viewport to 506 px on a 390 px phone).

