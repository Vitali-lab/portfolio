/* «За пределами кода» — карты Главы I. Координаты объектов: tx, ty — «ноги» (низ по центру) в тайлах 16×16. */
(function () {
  'use strict'

  const grid = (w, h, ch) => Array.from({ length: h }, () => Array(w).fill(ch))
  const rect = (g, x0, y0, x1, y1, ch) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (g[y] && g[y][x] !== undefined) g[y][x] = ch
  }
  const set = (g, x, y, ch) => { if (g[y] && g[y][x] !== undefined) g[y][x] = ch }
  const rowsOf = (g) => g.map((r) => r.join(''))

  function rng(seed) {
    let s = seed >>> 0
    return () => {
      s += 0x6D2B79F5
      let t = s
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  const obj = (art, tx, ty, extra) => Object.assign({ art, tx, ty }, extra || {})
  const inRect = (x, y, r) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]

  // ── Офис «Вектор» ──────────────────────────────────────────────────────────
  function buildOffice() {
    const w = 30, h = 18
    const g = grid(w, h, '.')
    rect(g, 0, 0, w - 1, 0, '#')
    rect(g, 0, h - 1, w - 1, h - 1, '#')
    rect(g, 0, 0, 0, h - 1, '#')
    rect(g, w - 1, 0, w - 1, h - 1, '#')
    // Кабинет директора в правом верхнем углу
    rect(g, 16, 1, 28, 5, ',')
    rect(g, 15, 1, 15, 6, '#')
    rect(g, 15, 6, 28, 6, '#')
    rect(g, 20, 6, 21, 6, '.')
    // Ковровая зона ресепшена
    rect(g, 11, 11, 14, 13, ',')
    // Ковёр в кабинете директора
    rect(g, 20, 2, 24, 4, ',')

    const objects = [
      // Серверная стойка у левой стены
      obj('server', 2, 1, { solid: true }), obj('server', 3, 1, { solid: true }),
      obj('server', 2, 2, { solid: true }), obj('server', 2, 3, { solid: true }),
      // Шкафы
      obj('bookshelf', 12, 1, { solid: true }), obj('bookshelf', 13, 1, { solid: true }),
      // Рабочие места
      obj('office_chair', 5, 9, {}), obj('office_chair', 10, 8, {}), obj('office_chair', 15, 8, {}), obj('office_chair', 20, 8, {}),
      obj('desk_monitor', 5, 10, { solid: true, id: 'ownDesk', prompt: 'Осмотреть рабочий стол' }),
      obj('desk0', 10, 10, { solid: true }),
      obj('desk_monitor', 15, 10, { solid: true }),
      obj('desk1', 20, 10, { solid: true }),
      // Мелочи на столе Виталика
      obj('item_mug', 6, 10, { id: 'ownMug', prompt: 'Взять кружку', pickup: 'mug', hideIf: 'pickedMug' }),
      obj('item_dino', 4, 10, { id: 'ownDino', prompt: 'Взять динозаврика', pickup: 'dino', hideIf: 'pickedDino' }),
      // Кабинет директора
      obj('bookshelf', 17, 1, { solid: true }), obj('bookshelf', 18, 1, { solid: true }),
      obj('plant', 27, 2, { solid: true }),
      obj('desk_director', 22, 4, { solid: true, id: 'directorDesk' }),
      // Общая зона
      obj('printer', 25, 13, { solid: true, id: 'printer', prompt: 'Принтер' }),
      obj('couch', 25, 11, { solid: true }),
      obj('plant', 28, 15, { solid: true }), obj('plant', 1, 15, { solid: true }),
      obj('desk1', 9, 15, { solid: true }), obj('office_chair', 9, 14, {}),
      obj('item_file', 9, 15, { id: 'deskFile', prompt: 'Посмотреть бумаги', hideIf: 'fileRead' }),
      // Живой офис: кофемашина, доска задач, окно, кулер, шкафы, коробки, лампа
      obj('coffee_machine', 27, 13, { solid: true, id: 'coffeeMachine', prompt: 'Кофемашина' }),
      obj('whiteboard', 12, 7, { solid: true, id: 'whiteboard', prompt: 'Изучить доску задач' }),
      obj('office_window', 7, 1, { solid: true, id: 'officeWindow', prompt: 'Посмотреть в окно' }),
      obj('water_cooler', 28, 10, { solid: true, id: 'waterCooler', prompt: 'Кулер с водой' }),
      obj('filing_cabinet', 17, 15, { solid: true, id: 'filingCabinet', prompt: 'Шкаф с документами' }),
      obj('box_stack', 12, 4, { solid: true, id: 'boxStack', prompt: 'Коробки со старым релизом' }),
      obj('floor_lamp', 24, 9, { solid: true }),
      obj('item_shard', 2, 16, { id: 'shardOffice', prompt: 'Подобрать осколок памяти', hideIf: 'shardOffice' }),
      // Портал появляется после глюка
      obj('portal', 13, 9, { id: 'portal', showIf: 'portalOpen', prompt: 'Войти в портал', portal: true }),
    ]
    const npcs = [
      { id: 'artem', art: 'npc_artem', tx: 10, ty: 9, name: 'Артём' },
      { id: 'maxim', art: 'npc_maxim', tx: 15, ty: 9, name: 'Максим' },
      { id: 'igor', art: 'npc_igor', tx: 20, ty: 9, name: 'Игорь' },
      { id: 'director', art: 'npc_director', tx: 22, ty: 3, name: 'Александр Сергеевич' },
      { id: 'sonya', art: 'npc_sonya', tx: 26, ty: 10, name: 'Соня' },
    ]
    return {
      id: 'office', title: 'Офис «Вектор»', subtitle: 'Пятница · 18:47', scene: 'office', music: 'office',
      rows: rowsOf(g), legend: { '#': 'wall_dark', '.': 'office_floor', ',': 'office_carpet', ':': 'office_floor2' },
      solid: ['#'], objects, npcs, enemies: [], triggers: [],
      spawns: { default: [5, 13], start: [5, 13] },
      exits: {},
    }
  }

  // ── Неизвестный лес ────────────────────────────────────────────────────────
  function buildForest() {
    const w = 40, h = 26
    const g = grid(w, h, ',')
    // Лесная стена: колонна 31 делит карту; врата B в колонне 32? Делаем стену в колонке 31, врата в 32.
    rect(g, 31, 1, 31, 24, '#')
    rect(g, 0, 0, w - 1, 0, '#')
    rect(g, 0, h - 1, w - 1, h - 1, '#')
    rect(g, 0, 0, 0, h - 1, '#')
    rect(g, w - 1, 0, w - 1, h - 1, '#')
    // Врата-барьер в колонке 32? Стена в 31, проход в 32 будет в обход стены — ставим врата прямо в стене 31.
    // Разрез в стене 31 на y=11..13, барьер B
    set(g, 31, 11, 'B'); set(g, 31, 12, 'B'); set(g, 31, 13, 'B')
    // Тропинки
    rect(g, 5, 20, 5, 20, ':')
    rect(g, 5, 18, 12, 19, ':')
    rect(g, 12, 15, 13, 19, ':')
    rect(g, 12, 14, 18, 14, ':')
    rect(g, 17, 14, 18, 15, ':')
    // Площадь с тремя столбами
    rect(g, 16, 8, 27, 15, ':')
    rect(g, 18, 16, 21, 20, ':')
    rect(g, 21, 20, 24, 22, ':')
    // Дорога от врат на восток к деревне
    rect(g, 32, 12, 38, 12, ':')
    rect(g, 31, 12, 31, 12, 'B')
    // Небольшая поляна на востоке
    rect(g, 32, 9, 37, 15, ',')

    const r = rng(77)
    const used = new Set()
    const avoid = [
      [2, 16, 15, 23], [14, 6, 28, 17], [16, 14, 25, 23], [29, 8, 39, 16], [0, 0, 39, 1], [0, 25, 39, 25],
      [34, 21, 36, 24], [11, 22, 13, 24],
    ]
    const objects = []
    // Деревья вдоль внешних границ
    const borderArts = ['tree', 'tree2']
    for (let x = 1; x < w - 1; x += 2) {
      objects.push(obj(borderArts[(x / 2 | 0) % 2], x, 0.7, { flip: x % 4 === 0 }))
      if (x + 1 < w - 1 && x % 4 === 1) objects.push(obj('tree', x + 1, 0.4, {}))
      objects.push(obj(borderArts[(x / 2 + 1 | 0) % 2], x, h - 0.4, { flip: x % 3 === 0 }))
      if (x % 4 === 3) objects.push(obj('tree2', Math.min(w - 2, x + 1), h - 0.7, {}))
    }
    for (let y = 2; y < h - 1; y += 2) {
      objects.push(obj(borderArts[(y / 2 | 0) % 2], 0.3, y, {}))
      if (y % 4 === 1) objects.push(obj('tree', 0.4, y + 1, {}))
      objects.push(obj(borderArts[(y / 2 + 1 | 0) % 2], w - 0.7, y, { flip: y % 4 === 0 }))
      if (y % 4 === 3) objects.push(obj('tree', w - 0.7, y + 1, {}))
    }
    // Стена из деревьев в колонке 31 (кроме врат)
    for (let y = 1; y <= 24; y++) {
      if (y >= 11 && y <= 13) continue
      objects.push(obj(y % 3 === 0 ? 'tree2' : 'tree', 31, y + 0.1, {}))
      if (y % 2 === 1 && y < 24) objects.push(obj('tree', 31, y + 0.6, { flip: true }))
    }
    // Разбросанные деревья/кусты/камни
    const scatter = (count, chars, arts, solid) => {
      let made = 0, tries = 0
      while (made < count && tries < count * 120) {
        tries++
        const tx = 1 + Math.floor(r() * (w - 2)), ty = 1 + Math.floor(r() * (h - 2))
        const key = tx + ',' + ty
        if (used.has(key) || !chars.includes(g[ty][tx])) continue
        if (avoid.some((a) => inRect(tx, ty, a))) continue
        used.add(key)
        const art = arts[Math.floor(r() * arts.length)]
        objects.push(obj(art, tx, ty, { solid, flip: r() < 0.5 }))
        made++
      }
    }
    scatter(30, [','], ['tree', 'tree', 'tree2'], true)
    scatter(12, [','], ['bush', 'rock'], false)
    scatter(7, [','], ['bush'], false)

    // Столбы и табличка
    objects.push(obj('pillar', 19, 10, { id: 'pillar0', prompt: 'Осмотреть столб', pillar: 0, solid: true }))
    objects.push(obj('pillar', 22, 10, { id: 'pillar1', prompt: 'Осмотреть столб', pillar: 1, solid: true }))
    objects.push(obj('pillar', 25, 10, { id: 'pillar2', prompt: 'Осмотреть столб', pillar: 2, solid: true }))
    objects.push(obj('sign', 22, 12, { id: 'forestTablet', prompt: 'Прочитать табличку', solid: true }))
    // Камень-указатель и кустики у входа
    objects.push(obj('sign', 7, 19, { id: 'forestSign', prompt: 'Прочитать указатель' }))
    // Декор у входа/поляны
    objects.push(obj('bush', 3, 19, {}), obj('rock', 7, 21, {}), obj('bush', 13, 16, {}), obj('rock', 26, 16, {}), obj('bush', 17, 9, {}))
    // Трава-подсказка (необязательный декор)
    objects.push(obj('bush', 36, 10, {}), obj('rock', 36, 15, {}))
    // Живой лес: поваленное бревно, грибы и осколок памяти
    objects.push(obj('log', 34, 21, { solid: true }))
    objects.push(obj('mushrooms', 12, 23, { id: 'glowMushrooms', prompt: 'Рассмотреть грибы' }))
    objects.push(obj('item_shard', 35, 23, { id: 'shardForest', prompt: 'Подобрать осколок памяти', hideIf: 'shardForest' }))

    const npcs = [
      { id: 'bit', art: 'npc_bit', tx: 10, ty: 18, name: 'Бит' },
    ]
    return {
      id: 'forest', title: 'Неизвестный лес', subtitle: 'Где-то за пределами офиса', scene: 'forest', music: 'forest',
      rows: rowsOf(g),
      legend: { '#': ['deep', 'deep'], ',': ['forest', 'forest', 'forest2'], ':': ['path', 'path2'], 'B': 'barrier' },
      solid: ['#'],
      barrier: { flag: 'pillarsSolved', tile: 'path' },
      objects, npcs, enemies: [],
      spawns: { default: [5, 20], fromVillage: [37, 12], wake: [5, 20] },
      triggers: [
        { id: 'wake', rect: [4, 17, 8, 22], event: 'wake' },
        { id: 'meetBit', rect: [7, 16, 12, 20], event: 'meetBit' },
        { id: 'toVillage', rect: [38, 11, 39, 13], exit: { area: 'village', spawn: 'fromForest' } },
      ],
    }
  }

  // ── Деревня Кодерия ────────────────────────────────────────────────────────
  function buildVillage() {
    const w = 40, h = 28
    const g = grid(w, h, ',')
    rect(g, 0, 0, w - 1, 0, '#')
    rect(g, 0, h - 1, w - 1, h - 1, '#')
    rect(g, 0, 0, 0, h - 1, '#')
    rect(g, w - 1, 0, w - 1, h - 1, '#')
    // Река и мост
    rect(g, 1, 21, 38, 23, '~')
    rect(g, 19, 21, 20, 23, '=')
    // Западный выход из леса (проём в стене)
    rect(g, 0, 12, 18, 13, ':')
    // Центральная площадь и дороги
    rect(g, 17, 10, 23, 14, ':')
    rect(g, 19, 7, 20, 20, ':')
    rect(g, 19, 24, 20, 26, ':')
    rect(g, 19, 27, 20, 27, ':')
    // Ветка к Борису
    rect(g, 11, 12, 17, 13, ':')
    // Ветка к Грегору
    rect(g, 23, 13, 29, 14, ':')
    rect(g, 28, 12, 29, 14, ':')
    // Дорожка к таверне
    rect(g, 20, 18, 32, 18, ':')

    const r = rng(212)
    const used = new Set()
    const avoid = [
      [0, 10, 24, 15], [17, 6, 22, 27], [0, 20, 39, 27], [5, 4, 13, 13], [25, 3, 35, 15],
      [28, 12, 37, 20], [18, 16, 34, 20], [2, 4, 9, 10], [2, 14, 10, 20], [15, 1, 23, 7],
    ]
    const objects = []
    // Дома и лавки
    objects.push(obj('house_elder', 19, 6, { solid: true, id: 'elderHouse', prompt: 'Дом старейшины' }))
    objects.push(obj('shop_boris', 9, 9, { solid: true, id: 'borisShop', prompt: 'Лавка Бориса' }))
    objects.push(obj('workshop_gregor', 29, 8, { solid: true, id: 'gregorShop', prompt: 'Кузница Грегора' }))
    objects.push(obj('tavern', 32, 17, { solid: true, id: 'tavernHouse', prompt: 'Таверна «Тихий баг»' }))
    objects.push(obj('house_small0', 5, 8, { solid: true }))
    objects.push(obj('house_small1', 6, 18, { solid: true }))
    objects.push(obj('well', 22, 12, { solid: true, id: 'villageWell', prompt: 'Заглянуть в колодец' }))
    objects.push(obj('sign', 15, 11, { solid: true, id: 'villageSign', prompt: 'Прочитать указатель' }))
    objects.push(obj('plant', 22, 16, { solid: true }), obj('plant', 28, 16, { solid: true }))
    objects.push(obj('bush', 14, 18, {}), obj('bush', 24, 9, {}), obj('rock', 34, 11, {}), obj('bush', 35, 12, {}))
    // Живая деревня: доска объявлений, скамейка, фонари, клумба, прилавок, утварь и кот
    objects.push(obj('notice_board', 25, 10, { solid: true, id: 'noticeBoard', prompt: 'Прочитать объявления' }))
    objects.push(obj('bench', 12, 14, { solid: true, id: 'villageBench', prompt: 'Присесть на скамейку' }))
    objects.push(obj('street_lamp', 17, 15, { solid: true }), obj('street_lamp', 26, 13, { solid: true }))
    objects.push(obj('flowerbed', 15, 7, { solid: true, id: 'villageFlowerbed', prompt: 'Полюбоваться клумбой' }))
    objects.push(obj('market_stall', 25, 19, { solid: true, id: 'villageMarket', prompt: 'Осмотреть прилавок' }))
    objects.push(obj('barrel', 30, 15, { solid: true }), obj('crate', 10, 14, { solid: true }), obj('hay_bale', 33, 20, { solid: true }))
    objects.push(obj('cat', 14, 14, { id: 'catKuzia', prompt: 'Погладить кота Кузю' }))
    objects.push(obj('item_shard', 35, 6, { id: 'shardVillage', prompt: 'Подобрать осколок памяти', hideIf: 'shardVillage' }))

    // Деревья по краям и свободным местам
    const scatter = (count, arts, solid) => {
      let made = 0, tries = 0
      while (made < count && tries < count * 150) {
        tries++
        const tx = 1 + Math.floor(r() * (w - 2)), ty = 1 + Math.floor(r() * (h - 2))
        const key = tx + ',' + ty
        if (used.has(key) || g[ty][tx] !== ',') continue
        if (avoid.some((a) => inRect(tx, ty, a))) continue
        used.add(key)
        objects.push(obj(arts[Math.floor(r() * arts.length)], tx, ty, { solid, flip: r() < 0.5 }))
        made++
      }
    }
    // Вдоль верхней и боковых границ
    for (let x = 2; x < w - 1; x += 3) {
      objects.push(obj((x / 3 | 0) % 2 ? 'tree' : 'tree2', x, 0.8, { flip: x % 2 === 0 }))
      if (x % 5 === 2) objects.push(obj('bush', Math.min(w - 2, x + 1), 1.1, {}))
    }
    scatter(22, ['tree', 'tree', 'tree2', 'tree'], true)
    scatter(10, ['bush', 'bush', 'rock'], false)

    const npcs = [
      { id: 'edward', art: 'npc_edward', tx: 19, ty: 9, name: 'Старейшина Эдвард' },
      { id: 'boris', art: 'npc_boris', tx: 11, ty: 11, name: 'Борис' },
      { id: 'gregor', art: 'npc_gregor', tx: 29, ty: 11, name: 'Грегор' },
      { id: 'keeper', art: 'npc_villager2', tx: 32, ty: 19, name: 'Трактирщик Фома' },
      { id: 'mira', art: 'npc_villager1', tx: 17, ty: 9, name: 'Мира', showIf: 'miraRescued' },
      { id: 'nika', art: 'npc_nika', tx: 23, ty: 14, name: 'Ника', wander: 14 },
      { id: 'marta', art: 'npc_marta', tx: 27, ty: 15, name: 'Марта', wander: 12 },
    ]
    return {
      id: 'village', title: 'Деревня Кодерия', subtitle: 'Дом под открытым небом', scene: 'village', music: 'village',
      rows: rowsOf(g),
      legend: { '#': ['deep', 'forest'], ',': ['village', 'village', 'village2'], ':': ['path', 'path2'], '~': ['water0', 'water1'], '=': 'bridge' },
      solid: ['#', '~'],
      objects, npcs, enemies: [],
      spawns: { default: [19, 11], fromForest: [2, 12], fromCorrupted: [19, 25] },
      triggers: [
        { id: 'toForest', rect: [0, 11, 1, 14], exit: { area: 'forest', spawn: 'fromVillage' } },
        { id: 'toCorrupted', rect: [18, 26, 21, 27], exit: { area: 'corrupted', spawn: 'fromVillage' }, require: 'questSignal', blockText: 'Сначала поговори со старейшиной Эдвардом.' },
      ],
    }
  }

  // ── Изумрудная кромка и искажённый лес ────────────────────────────────────
  function buildCorrupted() {
    const w = 44, h = 28
    const g = grid(w, h, ',')
    for (let y = 8; y < h; y++) for (let x = 0; x < w; x++) g[y][x] = 'c'
    // Внешние стены
    rect(g, 0, 0, w - 1, 0, '#')
    rect(g, 0, h - 1, w - 1, h - 1, '#')
    rect(g, 0, 0, 0, h - 1, '#')
    rect(g, w - 1, 0, w - 1, h - 1, '#')
    // Проход наверх в деревню
    rect(g, 0, 0, w - 1, 0, '#')
    set(g, 21, 0, ':'); set(g, 22, 0, ':')
    // Стена-разлом в колонке 32; врата-глитч B на y=3..5
    rect(g, 32, 1, 32, 26, '#')
    set(g, 32, 3, 'B'); set(g, 32, 4, 'B'); set(g, 32, 5, 'B')
    // Тропы: вход и развилка
    rect(g, 21, 1, 22, 5, ':')
    rect(g, 21, 4, 31, 4, ':')
    rect(g, 21, 5, 22, 9, ':')
    rect(g, 13, 9, 22, 10, ':')
    rect(g, 13, 9, 14, 16, ':')
    rect(g, 8, 16, 14, 17, ':')
    rect(g, 8, 16, 9, 20, ':')
    // Восточная часть: шахта и сундук
    rect(g, 33, 4, 39, 4, ':')
    rect(g, 37, 5, 39, 6, ':')
    rect(g, 33, 4, 34, 20, ':')
    rect(g, 33, 20, 37, 21, ':')
    // Полянка у Миры
    rect(g, 8, 19, 13, 23, 'c')

    const r = rng(909)
    const used = new Set()
    const avoid = [
      [19, 0, 24, 8], [20, 3, 32, 6], [11, 8, 23, 11], [12, 8, 16, 18], [7, 15, 15, 18],
      [7, 15, 13, 24], [7, 18, 15, 24], [2, 1, 9, 6], [24, 16, 30, 21], [32, 2, 42, 8],
      [32, 3, 36, 22], [32, 18, 42, 23], [0, 0, 43, 1], [0, 27, 43, 27],
    ]
    const objects = []
    // Лес по периметру
    for (let x = 1; x < w - 1; x += 2) {
      const art = x < 20 ? (x % 4 === 1 ? 'tree' : 'tree2') : (x % 4 === 1 ? 'tree_corrupt' : 'tree_corrupt2')
      objects.push(obj(art, x, 0.7, { flip: x % 3 === 0 }))
      objects.push(obj(x % 4 === 1 ? 'tree_corrupt2' : 'tree_corrupt', x, h - 0.4, { flip: x % 2 === 0 }))
    }
    for (let y = 2; y < h - 1; y += 2) {
      objects.push(obj(y < 8 ? 'tree' : 'tree_corrupt', 0.4, y, {}))
      objects.push(obj(y < 8 ? 'tree2' : 'tree_corrupt2', w - 0.7, y, { flip: true }))
    }
    // Стена-разлом: плотные искажённые деревья
    for (let y = 1; y <= 26; y++) {
      if (y >= 3 && y <= 5) continue
      objects.push(obj(y % 2 ? 'tree_corrupt' : 'tree_corrupt2', 32, y + 0.1, { flip: y % 3 === 0 }))
      if (y % 2 === 1 && y < 26) objects.push(obj('tree_corrupt', 32, y + 0.6, {}))
    }
    const scatter = (count, chars, arts, solid) => {
      let made = 0, tries = 0
      while (made < count && tries < count * 160) {
        tries++
        const tx = 1 + Math.floor(r() * (w - 2)), ty = 1 + Math.floor(r() * (h - 2))
        const key = tx + ',' + ty
        if (used.has(key) || !chars.includes(g[ty][tx])) continue
        if (avoid.some((a) => inRect(tx, ty, a))) continue
        used.add(key)
        objects.push(obj(arts[Math.floor(r() * arts.length)], tx, ty, { solid, flip: r() < 0.5 }))
        made++
      }
    }
    // Зелёная кромка
    scatter(18, [','], ['tree', 'tree', 'tree2'], true)
    scatter(7, [','], ['bush', 'rock'], false)
    // Искажённая часть
    scatter(46, ['c'], ['tree_corrupt', 'tree_corrupt', 'tree_corrupt2'], true)
    scatter(18, ['c'], ['bush_corrupt', 'rock_corrupt'], false)

    // Ключевые объекты
    objects.push(obj('mine_entrance', 39, 5, { solid: true, id: 'mineEntrance', prompt: 'Войти в старую шахту' }))
    objects.push(obj('chest', 38, 20, { solid: true, id: 'gearChest', prompt: 'Открыть сундук' }))
    objects.push(obj('crystal_corrupt', 7, 21, { solid: true, id: 'corruptCrystal', prompt: 'Осмотреть кристалл' }))
    objects.push(obj('memory_rift', 6, 17, { id: 'memoryRift1' }))
    objects.push(obj('memory_rift', 39, 12, { id: 'memoryRift2' }))
    // Травы Бориса
    objects.push(obj('item_herb', 6, 3, { id: 'herb1', prompt: 'Сорвать светящуюся траву', pickup: 'herb', hideIf: 'pickedHerb1' }))
    objects.push(obj('item_herb', 27, 18, { id: 'herb2', prompt: 'Сорвать светящуюся траву', pickup: 'herb', hideIf: 'pickedHerb2' }))
    // Невидимая точка взаимодействия со стеной глитчей
    objects.push(obj(null, 31, 4, { id: 'corruptGate', prompt: 'Стена глитчей', noArt: true }))

    const npcs = [
      { id: 'mira', art: 'npc_villager1', tx: 11, ty: 21, name: 'Мира', hideIf: 'miraRescued' },
    ]
    const enemies = [
      { type: 'bugslime', tx: 17, ty: 5 }, { type: 'glitchbug', tx: 27, ty: 6 },
      { type: 'bugslime', tx: 16, ty: 13 }, { type: 'glitchbug', tx: 24, ty: 14 }, { type: 'pixel', tx: 20, ty: 17 },
      { type: 'bugslime', tx: 28, ty: 10 }, { type: 'pixel', tx: 30, ty: 15 }, { type: 'glitchbug', tx: 35, ty: 10 },
      { type: 'pixel', tx: 36, ty: 16 }, { type: 'wisp', tx: 18, ty: 22 }, { type: 'bugslime', tx: 36, ty: 22 },
      { type: 'glitchbug', tx: 30, ty: 22 },
    ]
    return {
      id: 'corrupted', title: 'Изумрудная кромка', subtitle: 'Искажённый лес', scene: 'corrupted', music: 'corrupted',
      rows: rowsOf(g),
      legend: { '#': ['corrupt2', 'corrupt2'], ',': ['forest', 'forest', 'forest2'], 'c': ['corrupt', 'corrupt', 'corrupt2'], ':': ['path', 'path2'], 'B': 'barrier' },
      solid: ['#'],
      barrier: { flag: 'corruptGateOpen', tile: 'corrupt' },
      objects, npcs, enemies,
      spawns: { default: [22, 2], fromVillage: [22, 2], fromMine: [37, 7] },
      triggers: [
        { id: 'toVillage', rect: [20, 0, 23, 1], exit: { area: 'village', spawn: 'fromCorrupted' } },
      ],
    }
  }

  // ── Старая шахта ──────────────────────────────────────────────────────────
  function buildMine() {
    const w = 40, h = 24
    const g = grid(w, h, '#')
    // Входная комната
    rect(g, 2, 14, 11, 21, 'n')
    // Главный зал
    rect(g, 10, 6, 24, 18, 'n')
    // Коридор к архиву
    rect(g, 24, 10, 33, 11, 'n')
    // Архив
    rect(g, 34, 6, 38, 13, 'c')
    // Рельсы
    rect(g, 10, 11, 25, 11, 'r')
    rect(g, 26, 11, 33, 11, 'r')
    // Врата-барьер в коридоре
    rect(g, 26, 10, 26, 11, 'B')
    // Выход в лес (проём слева)
    rect(g, 0, 19, 1, 20, 'n')
    // Акценты пола в главном зале
    for (let x = 12; x <= 22; x += 2) { set(g, x, 16, 'd'); set(g, x + 1, 16, 'n') }

    const objects = [
      obj('sign', 5, 16, { id: 'mineSign', prompt: 'Прочитать табличку', solid: true }),
      // Кристаллы и камни
      obj('crystal_glow', 11, 7, { solid: true }), obj('crystal', 23, 7, { solid: true }),
      obj('crystal', 11, 18, { solid: true }), obj('crystal_corrupt', 24, 17, { solid: true }),
      obj('crystal_glow', 19, 6, { solid: true }),
      obj('rock_corrupt', 22, 18, {}), obj('rock', 13, 18, {}), obj('rock', 24, 8, {}),
      // Рычаги
      obj('lever_off', 14, 8, { id: 'lever0', prompt: 'Рычаг 1', solid: true, lever: 0 }),
      obj('lever_off', 17, 8, { id: 'lever1', prompt: 'Рычаг 2', solid: true, lever: 1 }),
      obj('lever_off', 20, 8, { id: 'lever2', prompt: 'Рычаг 3', solid: true, lever: 2 }),
      obj('sign', 17, 10, { id: 'mineClue', prompt: 'Прочитать надпись', solid: true }),
      obj('minecart', 23, 11, { id: 'minecart', prompt: 'Сесть в вагонетку', solid: true }),
      // Архив
      obj('terminal', 36, 7, { id: 'archiveTerminal', prompt: 'Открыть архивный терминал', solid: true }),
      obj('chest', 34, 9, { id: 'archiveChest', prompt: 'Открыть архивный сундук', solid: true }),
      obj('terminal_on', 38, 10, { id: 'labDoor', prompt: 'Гермодверь лаборатории', solid: true }),
      obj('crystal_glow', 37, 12, { solid: true }),
      obj('lantern_mine', 12, 14, { solid: true }),
      obj('item_shard', 24, 14, { id: 'shardMine', prompt: 'Подобрать осколок памяти', hideIf: 'shardMine' }),
      obj('crate', 4, 15, { solid: true }),
    ]
    const enemies = [
      { type: 'bat', tx: 8, ty: 17 }, { type: 'wisp', tx: 15, ty: 14 }, { type: 'wisp', tx: 21, ty: 14 },
    ]
    return {
      id: 'mine', title: 'Старая шахта', subtitle: 'Эхо механизмов', scene: 'mine', music: 'mine',
      rows: rowsOf(g),
      legend: { '#': ['wall_dark', 'wall_stone'], 'n': ['mine_floor', 'mine_floor', 'mine_floor2'], 'r': 'rail', 'c': ['crystal_floor', 'crystal_floor', 'lab_floor'], 'B': 'barrier', 'd': 'mine_floor2' },
      solid: ['#'],
      barrier: { flag: 'mineGateOpen', tile: 'n' },
      objects, npcs: [], enemies,
      spawns: { default: [4, 19], fromForest: [4, 19], fromLab: [35, 12] },
      triggers: [
        { id: 'toForest', rect: [0, 18, 1, 21], exit: { area: 'corrupted', spawn: 'fromMine' } },
      ],
      minePuzzle: { levers: [false, false, false], target: [true, false, true] },
    }
  }

  // ── Заброшенная лаборатория ───────────────────────────────────────────────
  function buildLab() {
    const w = 38, h = 26
    const g = grid(w, h, '#')
    // Входная комната
    rect(g, 2, 18, 10, 23, 'l')
    // Главный зал
    rect(g, 9, 7, 26, 20, 'l')
    // Коридор к арене
    rect(g, 26, 11, 35, 13, 'l')
    // Акцентная плитка
    rect(g, 13, 10, 25, 13, 'p')
    // Выход в шахту
    rect(g, 0, 19, 1, 22, 'l')
    // Выход в арену
    set(g, 35, 12, 'p')

    const objects = [
      // Капсулы
      obj('lab_pod_glow', 13, 7, { solid: true, id: 'pod', prompt: 'Осмотреть капсулу' }),
      obj('lab_pod', 18, 7, { solid: true, id: 'pod', prompt: 'Осмотреть капсулу' }),
      obj('lab_pod_broken', 23, 7, { solid: true, id: 'pod', prompt: 'Осмотреть капсулу' }),
      obj('lab_pod_broken', 10, 11, { solid: true }),
      obj('lab_pod_broken', 10, 16, { solid: true }),
      obj('lab_pod', 25, 9, { solid: true, id: 'pod', prompt: 'Осмотреть капсулу' }),
      // Консоли и разломы
      obj('lab_console', 15, 19, { solid: true, id: 'labConsole1', prompt: 'Старая консоль' }),
      obj('lab_console', 22, 17, { solid: true, id: 'labConsole2', prompt: 'Старая консоль' }),
      obj('memory_rift', 25, 18, { id: 'labRift' }),
      obj('lab_window', 15, 6, {}), obj('lab_window', 20, 6, {}), obj('lab_window', 24, 6, {}),
      // Записи исследователей
      obj('item_note', 14, 10, { id: 'note1', prompt: 'Прочитать запись', hideIf: 'note1' }),
      obj('item_note', 21, 8, { id: 'note2', prompt: 'Прочитать запись', hideIf: 'note2' }),
      obj('item_note', 24, 15, { id: 'note3', prompt: 'Прочитать запись', hideIf: 'note3' }),
      obj('item_note', 12, 15, { id: 'note4', prompt: 'Прочитать запись', hideIf: 'note4' }),
      // Пульт гермодвери и сама дверь
      obj('lab_console', 31, 10, { id: 'arenaConsole', prompt: 'Пульт гермодвери' }),
      obj('terminal_on', 35, 12, { solid: true, id: 'arenaDoor', prompt: 'Гермодверь в ядро утечки' }),
      obj('lab_tank', 11, 9, { solid: true, id: 'labTank', prompt: 'Осмотреть колбу' }),
      obj('item_shard', 10, 17, { id: 'shardLab', prompt: 'Подобрать осколок памяти', hideIf: 'shardLab' }),
    ]
    const enemies = [
      { type: 'wisp', tx: 16, ty: 16 }, { type: 'wisp', tx: 22, ty: 14 }, { type: 'pixel', tx: 19, ty: 8 },
    ]
    return {
      id: 'lab', title: 'Заброшенная лаборатория', subtitle: 'Объект «Кодерия»', scene: 'lab', music: 'lab',
      rows: rowsOf(g),
      legend: { '#': ['lab_wall'], 'l': ['lab_floor', 'lab_floor', 'lab_floor2'], 'p': ['lab_floor2', 'lab_floor'], 'c': 'crystal_floor' },
      solid: ['#'],
      objects, npcs: [], enemies,
      spawns: { default: [4, 21], fromMine: [4, 21] },
      triggers: [
        { id: 'toMine', rect: [0, 19, 1, 23], exit: { area: 'mine', spawn: 'fromLab' } },
        { id: 'toArena', rect: [35, 11, 36, 13], exit: { area: 'arena', spawn: 'fromLab' }, require: 'arenaDoorOpen', blockText: 'Гермодверь заперта. Пульт — в главном зале.' },
      ],
    }
  }

  // ── Арена MEMORY LEAK ─────────────────────────────────────────────────────
  function buildArena() {
    const w = 24, h = 16
    const g = grid(w, h, 'a')
    rect(g, 0, 0, w - 1, 0, '#')
    rect(g, 0, h - 1, w - 1, h - 1, '#')
    rect(g, 0, 0, 0, h - 1, '#')
    rect(g, w - 1, 0, w - 1, h - 1, '#')
    // Узор на полу
    for (let x = 2; x < w - 2; x += 4) for (let y = 3; y < h - 2; y += 4) set(g, x, y, 'b')
    const objects = [
      obj('pillar', 2, 2, { solid: true }), obj('pillar', 21, 2, { solid: true }),
      obj('pillar', 2, 13, { solid: true }), obj('pillar', 21, 13, { solid: true }),
      obj('memory_rift', 12, 2, {}), obj('crystal_corrupt', 5, 2, {}), obj('crystal_corrupt', 18, 2, {}),
      obj('memory_rift', 3, 8, {}), obj('memory_rift', 20, 8, {}),
    ]
    return {
      id: 'arena', title: 'Ядро утечки', subtitle: 'MEMORY LEAK', scene: 'boss', music: 'boss',
      rows: rowsOf(g),
      legend: { '#': ['lab_wall'], 'a': ['arena_floor', 'arena_floor', 'arena_floor2', 'arena_floor2'], 'b': 'arena_floor2' },
      solid: ['#'],
      objects, npcs: [], enemies: [],
      spawns: { default: [12, 13], fromLab: [12, 13] },
      triggers: [],
      boss: { tx: 12, ty: 5, sources: [[5, 5], [19, 5], [6, 11]] },
    }
  }

  window.CODERIA_MAPS = {
    office: buildOffice(), forest: buildForest(), village: buildVillage(),
    corrupted: buildCorrupted(), mine: buildMine(), lab: buildLab(), arena: buildArena(),
  }
})()
