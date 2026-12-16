# Mascot animation system — audit, sources, clips, Three.js integration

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
  clamp/crossfade. Sequence:
  `Fall_Landing` → `Get_Up` (0.12 s) → `Dust_Off` (0.20 s) → `Wave_Greeting` (0.28 s) →
  `Idle_Friendly` (0.45 s); conversation lines run `Talk1/2/3` (0.28 s in, 0.40 s back to
  `Idle_Friendly`); after «Начинаем?» → phone intro (Stage 10: `PhoneTake` → `PhoneHold` →
  `PhoneButtonTap` → menu bloom → `PhonePutAway` → `Idle_Breathing`). No re-triggering of Wave.
- **Head look-at is disabled whenever a clip/gesture/dialogue sequence is playing**
  (`aimWeight` stays 0; only allowed in final calm `Idle_Breathing` when `dlg.phase === 'done'`).
  Implemented as a quaternion layer multiplied after `mixer.update`, split 68% head / 32% neck,
  clamped ±24° yaw / ±15° pitch, smooth exponential follow; fully disabled in `falling`,
  `recovering`, `dusting`, `waving`, `talking` and `button` states.
- **Typed dialogue bubble** — fixed width/height measured from the full line, text revealed
  character by character at 30 cps with extra pauses on punctuation, blinking cursor, Russian
  lines:
  1. «Привет, как дела?» (starts during `Wave_Greeting` when the hand is up)
  2. «Я Чиби — маленький помощник на твоём сайте.» (`Talk1`)
  3. «Люблю, когда интерфейсы живые, тёплые и понятные.» (`Talk2`)
  4. «Могу показать проекты или просто поболтать о дизайне.» (`Talk3`)
  5. «Начинаем?» (`Talk1`, hold 1.15 s) — after it finishes (or is clicked through) the phone
     intro starts instead of settling into idle.
  After the phone is stowed and the menu + contacts are visible, the mascot explains the UI:
  6. «Сверху — меню: листай стрелками или свайпом.» (`Talk3`, hold 1.6 s)
  7. «А слева — способы связи, выбирай удобный.» (`Talk1`, hold 1.8 s)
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
  hidden. Explanation line 2 says «А слева — способы связи…».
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

## Stage 11 — second entrance: green portal + portal gun

- Assets: `green_portal.glb` and `ricks_portal_gun.glb` from `~/Downloads` copied to
  `viewer/portal.glb`, `viewer/portal_gun.glb` (and `assets/` copies). Portal: 14 meshes,
  286k tris, 512 px swirl texture, no animations; gun: 3 meshes, 6.2k tris, 1024 px palette
  texture, glass + blob materials, no animations.
- Both entrances live on one page and alternate every run: `pickEntry()` reads the last entry
  from the `chibi_entry` cookie and picks the other one (random on the first ever visit);
  «ещё раз» calls `startSequence(true)` which flips `fall ↔ portal`. `?entry=portal` /
  `?entry=fall` (or `?portal=1`) force the initial entry for QA and also force the full intro.
  `stage.dataset.entry` exposes the active one. All six assets (mascot, button, phone, sofa,
  portal, gun) are loaded together behind the loader before starting so any replay/entry
  switch is instant.
- Cookies / returning visitor skip (`chibi_seen=1`, `chibi_seen_at=<ms>`, `chibi_entry=fall|
  portal`, `chibi_rest=idle|tv`; `max-age=31536000`, `path=/`, `SameSite=Lax` written
  through `readCookie`/`writeCookie`): on the first visit the chosen entrance runs and
  `chibi_seen=1` is written as it launches, so a reload never replays the whole intro.
  `maybeStart()` detects `hasSeenIntro()` and picks a restored scene via
  `pickRestoredScene()` (alternates `idle ↔ tv` across reloads, random on the first reload;
  `?restored=idle|tv` forces one for QA, also on a fresh browser):
  - `idle` → `startRestoredState()`: no entrance, monologue, phone or menu bloom — instantly
    `idle / Idle_Breathing` at centre, `stage.dataset.restored = '1'`,
    `restoredScene = 'idle'`, menu + left contacts open;
  - `tv` → `startRestoredTvScene()` (Stage 12): the mascot sits on the big sofa watching the
    wall-mounted TV, `state = rest_tv`, menu + contacts open, no quote.
  «ещё раз» plays the opposite full entrance; `?intro=1` (or an entry override) forces the
  full intro even with the cookie. `localStorage`/`sessionStorage` are no longer used.
- Loading screen + warm-up (fixes the hitch when the character first appears from the
  portal): `#loader` is an opaque white overlay (spinner, «Загружаю Чиби…», progress bar fed
  by `THREE.LoadingManager` via the shared `loadingManager`). `maybeStart()` waits for all seven
  flags, then `warmUpScene()` temporarily makes every prop (model, button, phone, portal,
  halo, gun, sofa, tv, tv shadow) visible behind the loader, sets portal scale to full size, calls
  `renderer.compile(scene, camera)` and renders two frames so all buffers, textures, shadow
  maps and material shader programs (including portal light + transparent gun glass) are
  uploaded/compiled before reveal; then props are reset/hidden. Loader fades out (300 ms) and
  the chosen entrance starts after 340 ms.
- Portal prop (`portalRoot → tilt → portalSpin → norm`): source portal lies flat in XZ;
  normalized to disc diameter 1 and tilted `rotation.x = Math.PI/2` so it stands vertically
  in XY facing the camera (+Z); placed at `(0, 0.67, −0.52)`; `PORTAL_DIAMETER = 1.34` (a
  little taller than the 1.0 m mascot). It spins continuously around its normal at
  `PORTAL_SPIN_SPEED = 2.4 rad/s` while visible. Texture gets SRGB + anisotropy + green
  emissive; a radial green halo sprite behind it and a green PointLight in front add glow.
- Entrance sequence (`startPortalSequence`, states via `#stage.dataset.state`):
  1. `portal_opening` (0.86 s): portal scales `0 → 1` with ease-out cubic (`1 − (1−k)³`),
     character hidden.
  2. `portal_emerge` (1.55 s): character appears behind the portal plane at z = −0.98 and
     walks toward the camera to screen centre z = 0 using `WalkPhone` (right arm holding the
     prop at chest), while the portal keeps spinning.
  3. `portal_closing` (0.72 s): at centre the portal scales back `1 → 0` using the
     time-reversed curve `1 − k³`, halo/light fade (`Idle_Friendly` body pose).
  4. `portal_stow` (2.0 s): `PhonePutAway` — right hand reaches behind the back; the gun
     hides at clip time 0.55 s (same stow cut-off as the phone).
  5. `talking`: at `PhonePutAway` finished the exact same `DIALOGUE` (lines 0–4 incl.
     «Начинаем?») starts via `startScript(DIALOGUE, startPhoneIntro)`, so the phone tap →
     menu bloom → contact cards → explanation flow is identical.
- Portal gun prop: normalized to `GUN_LENGTH = 0.24` (compact, fits the chibi hand);
  pivot moved to the **middle of the handle grip** — measured from the GLB bounds: grip
  ≈ `(0, −1.06, −2.44)` from the box centre, so `obj.position = (-cx, -cy + 0.367·h,
  -cz + 0.472·len)` places the handle in the palm, not the barrel/base. Follows `palm.R`
  every frame like the phone with `GUN_OFFSET (0.030, 0.028, 0.030)` and `GUN_TILT
  Euler(−0.12, −1.12, −0.36)` in character space; shown only during `portal_emerge`,
  `portal_closing` and `portal_stow` before 0.55 s; castShadow enabled; glass material
  softened (opacity 0.46, depthWrite false) and blob gets green emissive.
- Replay (`ещё раз`) switches the entrance (`fall ↔ portal`), hides menu/socials, resets
  portal/gun via `abortSofaSequence()` and starts the other entrance's full flow.
- Verified in headless Chromium (screenshots + state log): loader shown initially
  («Загружаю Чиби…»), hidden before start; entry sequence alternates
  `fall → portal → fall` across replays and reloads (`stage.dataset.entry`); forced
  `?entry=portal` runs `portal_opening → portal_emerge (WalkPhone, rootZ −0.98 → 0) →
  portal_closing (Idle_Friendly, portal shrinks) → portal_stow (PhonePutAway) → talking
  Idle_Friendly → Talk1/2/3 → Talk1 «Начинаем?» → intro_phone → intro_tap (menu opens) →
  intro_put → menu explanation → idle`; screenshots show the upright spinning green portal
  (~1.3× the mascot), the character walking out gripping the gun by its handle, portal
  closing behind him, gun stowed behind his back (absent during the monologue), then the
  same menu and left-side contacts; zero console errors. Cookie QA: first load wrote
  `chibi_seen=1` + `chibi_entry`; reload showed loader then directly restored
  `state: idle`, `restored: 1`, `menu: open`, socials `x≈51`, quote hidden, 6 glass canvases
  ready; «ещё раз» switched entry, set `restored: 0`, `menu: hidden`, and started the other
  entrance.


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
  teal screen, rotating green rings, «CHIBI TV» / «LIVE · ПОРТФОЛИО 24/7», scanlines and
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
  center-left with «CHIBI TV» screen, mascot seated on the new big couch right; no console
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
  `viewer/mascot-mobile.glb` (2.95 MB / 2.16 MB gzip) plus a lighter GL profile (DPR capped 1.5, 1K
  shadow map). Result: desktop mascot 3.68 MB, mobile mascot 2.95 MB, portal ~381 KB, phone ~97 KB,
  couch ~181 KB, chair ~119 KB, gun ~106 KB, button ~47 KB, TV ~13 KB (critical set ~2.5–3.2 MB gzip
  instead of ~36 MB).
- **Code-side changes:** `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`; local `viewer/vendor/hero3d.js`
  (single ~732 KB / 194 KB gzip bundle of three r170 + GLTFLoader + RoomEnvironment + MeshoptDecoder,
  with a linked sourcemap) replaces CDN module requests and is imported only after the loader's first
  paint (rAF + 30 ms), keeping FCP/LCP at ~0.9 s. Loader fonts are tiny inlined woff2 subsets
  (`LoaderDisplay` 1.3 KB, `LoaderUI` ~9 KB, data-URI, `font-display: block`); full Onest/Unbounded
  woff2 files live in `viewer/fonts/` and load only when the React menu mounts. `buildInitialPlan()`
  picks only the GLBs needed for the current entrance/restored scene (1.7–2.2 MB critical on mobile);
  `scheduleDeferredLoads()` fetches the remaining props after 420 ms / `requestIdleCallback` and
  compiles them off the critical path. The loader shows real byte progress via `fetchArrayBuffer` +
  `paintLoader` and offers click-to-retry on error; replay waits for portal/gun only when that entrance
  is requested. `portfolio.css` and `ui/portfolio.js` are inserted dynamically: on a first visit when the
  phone intro starts, on returning visits in parallel with the critical GLBs. `scripts/bundle_hero3d.sh`
  rebuilds the vendor bundle (use `--sourcemap=linked --sources-content=false`).
- **Rendering profile:** desktop DPR cap 2 / PCFSoftShadowMap 2048; phones DPR cap 1.5 / PCFShadowMap
  1024, shadow refresh every second frame, adaptive DPR step-down (min 0.8) when the smoothed frame time
  stays above ~35 fps; canvas paused in hidden tabs. Mission quote position is clamped to the visual
  viewport (it used to widen the mobile layout viewport to 506 px on a 390 px phone).

