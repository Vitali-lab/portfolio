# «За пределами кода» — план реализации

Цель: полноэкранная уютная HD-пиксельная RPG «За пределами кода» (Глава I: Кодерия) в `viewer/coderia/`,
доступная с домашнего экрана телефона портфолио (иконка «Кодерия»), с живым миром, сюжетом, боссом и финалом.

| # | Шаг | Статус / проверка |
|---|---|---|
| 1 | Оригинальный арт-пак: 32×32 тайлы, 2x-объекты, новые пропсы; персонажи и портреты — Gemini | `scripts/rpg_art/hd_tiles.py`, `hd_objects.py`, `process_gemini.py`, `npc_variants.py`, `npc_portraits.py`, `hero_outfits.py`; превью в `docs/coderia/` |
| 2 | Костюмы героя: офисный (из Gemini-листа + бейдж/толстовка) и костюм Кодерии — Gemini-лист `heroes_coderia_v3.png` + портрет `portrait_hero_coderia_v3.png`, сгенерированы с прикреплёнными референсами | `docs/coderia/ASSETS.md`; файлы в `viewer/coderia/assets/gemini/hero/hero_coderia_*` и `portraits/portrait_hero_coderia.png` |
| 3 | `audio.js`: WebAudio-сцены (офис, лес, деревня, искажённый лес, шахта, лаборатория, босс, финал) и SFX | `node --check viewer/coderia/audio.js` |
| 4 | `levels.js` + `maps.js`: 7 локаций, живые NPC (Соня, Ника, Марта, кот Кузя), офисные и деревенские мини-истории, 5 осколков памяти, журнал, босс, финал; без магии/мечей/зелий | `node --check viewer/coderia/levels.js viewer/coderia/maps.js` |
| 5 | `game.js`: рендер 2x (864×540), костюмы по мирам, пиксель-арт 1:1, атмосферные частицы, блуждающие NPC, «импульс отладки», журнал (J), сохранение/автосейв, тач-управление | `node --check viewer/coderia/game.js` |
| 6 | `index.html` + `style.css`: читаемые Onest/Unbounded, яркая палитра, крупные диалоги, HUD, журнал, карта, настройки, финальная карточка | скриншоты `docs/coderia/shots/qa-*.png` |
| 7 | Сквозной сценарий Главы I (офис → лес → деревня → Изумрудная кромка → шахта → лаборатория → босс → финал → пост-игра) | `node scripts/qa_coderia.mjs` — 271/271 проверок, отчёт `docs/coderia/qa-last-run.json` |
| 8 | Интеграция приложением в `PhoneHome.tsx` / `PortfolioMenu.tsx` / `styles.css`, сборка `hero-ui`, iframe `./coderia/?embed=1`, `vitaly-game:close` | `qa_coderia` (embed) + `npm run build` в `hero-ui` |
| 9 | Регрессии: `qa_game`, `qa_kosmo`, `qa_kosmo_bot`, `qa_hero --suite=dock` | прогон перед отчётом |

Ограничения: без коммитов/пушей. Генерация картинок — только Gemini в браузере пользователя (`browse` CLI); при лимите/сбое веб-генерации персонажи не перерисовываются процедурно — используются только производные от Gemini-арта (палитра/аксессуары). Референсы обязательно прикреплять к чату Gemini перед генерацией.
