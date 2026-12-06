// Піксельна графіка стікера: палітра, малювання папірця, спрайти іконок.
// Усе малюється в «логічних пікселях», а CSS масштабує їх без згладжування.
(function () {
  const TOP = 2; // місце над папірцем під скотч
  const SH = 3; // місце під тінь справа і знизу
  const F = 11; // розмір загнутого кута

  // Спільні кольори (контур, чорнило, тінь, галочка)
  const OUTLINE = '#2b1a12';
  const INK = '#3a2618';
  const SHADOW = '#3b2417';
  const TAPE = '#fff7de';
  const TAPE_EDGE = '#cdbb8e';
  const CHECK = '#4f8a3c';
  const CHECK_DARK = '#2f5a24';
  const RED = '#c8553d';
  const RED_LIGHT = '#e88a5f';

  // Теплі теми папірців: light / base / shade / deep
  const THEMES = {
    parchment: { name: 'Пергамент', light: '#f6e7c1', base: '#ecd6a3', shade: '#d9bb7f', deep: '#b08a55' },
    butter:    { name: 'Масло',     light: '#fbefb4', base: '#f3dc84', shade: '#dcbd5c', deep: '#b18f3c' },
    peach:     { name: 'Персик',    light: '#fde0c2', base: '#f6c39a', shade: '#e09d70', deep: '#b9734a' },
    rose:      { name: 'Троянда',   light: '#f7d6cf', base: '#ebb3aa', shade: '#d08b83', deep: '#a8645f' },
    mint:      { name: "М'ята",     light: '#e1efc8', base: '#c6dea5', shade: '#9fc27e', deep: '#73985a' },
    sky:       { name: 'Небо',      light: '#dbe9ec', base: '#b9d3da', shade: '#90b0bd', deep: '#6a8899' },
  };

  const hexCache = new Map();
  function rgb(hex) {
    let v = hexCache.get(hex);
    if (!v) {
      v = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
      hexCache.set(hex, v);
    }
    return v;
  }

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  // Детермінований «шум» по координаті: текстура не стрибає при зміні розміру.
  function noise(x, y, seed) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function drawPaper(canvas, lw, lh, theme, seedStr) {
    const seed = hashStr(seedStr || 'x');
    canvas.width = lw;
    canvas.height = lh;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(lw, lh);
    const d = img.data;

    function put(x, y, hex, a = 255) {
      if (x < 0 || y < 0 || x >= lw || y >= lh) return;
      const c = rgb(hex);
      const i = (y * lw + x) * 4;
      if (a >= 255) {
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
        return;
      }
      const sa = a / 255, da = d[i + 3] / 255, oa = sa + da * (1 - sa);
      for (let k = 0; k < 3; k++) d[i + k] = (c[k] * sa + d[i + k] * da * (1 - sa)) / oa;
      d[i + 3] = oa * 255;
    }

    const pw = lw - SH;
    const ph = lh - SH - TOP;
    // (x, y) у координатах вікна; папірець — прямокутник без нижнього правого трикутника
    const inP = (x, y) => {
      const px = x, py = y - TOP;
      if (px < 0 || py < 0 || px >= pw || py >= ph) return false;
      return pw - 1 - px + (ph - 1 - py) >= F;
    };

    // 1. М'яка піксельна тінь: суцільна смуга + розріджений (дизеринг) край
    for (let y = 0; y < lh; y++) {
      for (let x = 0; x < lw; x++) {
        if (inP(x, y)) continue;
        if (inP(x - 2, y - 2)) put(x, y, SHADOW, 72);
        else if (inP(x - 3, y - 3) && ((x + y) & 1) === 0) put(x, y, SHADOW, 48);
      }
    }

    // 2. Плями старого паперу (позиції прив'язані до сіду, а не до розміру)
    const stains = [];
    for (let i = 0; i < 3; i++) {
      stains.push({
        x: 8 + noise(i, 1, seed) * 70,
        y: TOP + 14 + noise(i, 2, seed) * 70,
        r: 3 + noise(i, 3, seed) * 4,
      });
    }

    // 3. Сам папірець
    for (let y = TOP; y < TOP + ph; y++) {
      for (let x = 0; x < pw; x++) {
        if (!inP(x, y)) continue;
        if (!inP(x - 1, y) || !inP(x + 1, y) || !inP(x, y - 1) || !inP(x, y + 1)) {
          put(x, y, OUTLINE);
          continue;
        }
        const n = noise(x, y, seed);
        let c = theme.base;

        const ringTL = !inP(x - 2, y) || !inP(x, y - 2);
        const ringBR = !inP(x + 2, y) || !inP(x, y + 2);
        const ring2 = !inP(x - 3, y) || !inP(x, y - 3) || !inP(x + 3, y) || !inP(x, y + 3);

        if (ringBR) c = n < 0.3 ? theme.deep : theme.shade;
        else if (ringTL) c = theme.light;
        else if (ring2 && n < 0.35) c = theme.shade;
        else {
          // волокна пергаменту — короткі горизонтальні риски
          if (noise(Math.floor(x / 3), y, seed + 7) < 0.02) c = theme.shade;
          else if (n < 0.02) c = theme.shade;
          else if (n > 0.985) c = theme.light;
          for (const s of stains) {
            // розріджений дизеринг: пляма ледь проступає, а не «шахівниця»
            const dist = Math.hypot(x - s.x, y - s.y);
            if (dist < s.r && (x & 1) === 0 && (y & 1) === 0 && noise(x, y, seed + 11) < 0.7) c = theme.shade;
          }
        }
        put(x, y, c);
      }
    }

    // 4. Загнутий кут: трикутник лежить поверх папірця, вершиною вгору-вліво
    for (let dy = 0; dy <= F; dy++) {
      for (let dx = 0; dx <= F; dx++) {
        if (dx + dy < F) continue;
        const x = pw - 1 - dx, y = TOP + ph - 1 - dy;
        let c;
        if (dx === F || dy === F || dx + dy === F) c = OUTLINE;
        else if (dx + dy === F + 1) c = theme.shade; // залом
        else if (dx === F - 1 || dy === F - 1) c = theme.base;
        else c = theme.light;
        put(x, y, c);
      }
    }
    // тінь від загину на папір зліва та зверху
    for (let i = 0; i <= F; i++) {
      const lx = pw - 1 - (F + 1), ly = TOP + ph - 1 - i;
      if (inP(lx - 1, ly) && inP(lx, ly + 1)) put(lx, ly, theme.shade);
      const tx = pw - 1 - i, ty = TOP + ph - 1 - (F + 1);
      if (inP(tx + 1, ty) && inP(tx, ty - 1) && i > 0) put(tx, ty, theme.shade);
    }

    // 5. Шматок скотчу згори по центру (з рваними краями)
    const tw = Math.max(12, Math.min(26, Math.floor(pw * 0.3)));
    const tx0 = Math.floor((pw - tw) / 2);
    const th = 7;
    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        if (x === 0 && y % 2 === 1) continue;
        if (x === tw - 1 && y % 2 === 0) continue;
        const edge = y === 0 || y === th - 1 || x === 0 || x === tw - 1;
        if (edge) put(tx0 + x, y, TAPE_EDGE, 235);
        else put(tx0 + x, y, TAPE, y === 1 || noise(x, y, seed + 3) < 0.2 ? 235 : 200);
      }
    }

    ctx.putImageData(img, 0, 0);
    return { pw, ph };
  }

  // Спрайт із рядків-символів -> data URL
  function sprite(rows, pal) {
    const h = rows.length, w = rows[0].length;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    rows.forEach((r, y) =>
      [...r].forEach((ch, xx) => {
        if (pal[ch]) {
          x.fillStyle = pal[ch];
          x.fillRect(xx, y, 1, 1);
        }
      })
    );
    return c.toDataURL();
  }

  const ICONS = {
    plus: [
      '..kkk..',
      '..kwk..',
      'kkkwkkk',
      'kwwwwwk',
      'kkkwkkk',
      '..kwk..',
      '..kkk..',
    ],
    cross: [
      'kk...kk',
      'kwk.kwk',
      '.kwkwk.',
      '..kwk..',
      '.kwkwk.',
      'kwk.kwk',
      'kk...kk',
    ],
    drop: [
      '...k...',
      '..krk..',
      '.krrrk.',
      'krrrrrk',
      'krwrrrk',
      'kdrrrdk',
      '.kkkkk.',
    ],
  };

  ICONS.people = [
    '.kk.kk.',
    '.kk.kk.',
    '.......',
    'kkkkkkk',
    'kwwkwwk',
    'kwwkwwk',
    'kkkkkkk',
  ];

  ICONS.gear = [
    '..k.k..',
    '.kkwkk.',
    'kkwwwkk',
    '.wwkww.',
    'kkwwwkk',
    '.kkwkk.',
    '..k.k..',
  ];

  function iconSprites() {
    const pal = { k: OUTLINE, w: '#fbf3dc', r: RED, d: '#9c3f2c' };
    return {
      plus: sprite(ICONS.plus, pal),
      cross: sprite(ICONS.cross, pal),
      drop: sprite(ICONS.drop, { ...pal, w: RED_LIGHT }),
      gear: sprite(ICONS.gear, { ...pal, w: '#b9c6c9' }),
      people: sprite(ICONS.people, pal), // не спільний
      peopleWait: sprite(ICONS.people, { ...pal, w: '#e0a14a' }), // спільний, друга немає онлайн
      peopleOn: sprite(ICONS.people, { ...pal, w: '#6fae4e' }), // друг онлайн
    };
  }

  // Зім'ятий паперовий м'ячик. frame змінює візерунок складок (для обертання в польоті).
  function ballCanvas(theme, frame = 0, R = 7) {
    const size = R * 2 + 1;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const x = c.getContext('2d');
    const inside = (px, py) => {
      const dx = px - R, dy = py - R;
      // трохи нерівний край — папір же зім'ятий
      const wob = (noise(px, py, 99) - 0.5) * 1.2;
      return dx * dx + dy * dy <= (R + 0.3 + wob * 0.4) ** 2;
    };
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        if (!inside(px, py)) continue;
        let col;
        if (!inside(px - 1, py) || !inside(px + 1, py) || !inside(px, py - 1) || !inside(px, py + 1)) col = OUTLINE;
        else {
          const lx = px - R + 2, ly = py - R + 2; // світло зліва згори
          const n = noise(px + frame * 17, py + frame * 31, 7);
          if (lx * lx + ly * ly < 10) col = theme.light;
          else if ((px - R) + (py - R) > R - 1) col = theme.shade;
          else col = theme.base;
          // складки
          if (n < 0.16) col = theme.deep;
          else if (n < 0.3) col = theme.shade;
        }
        x.fillStyle = col;
        x.fillRect(px, py, 1, 1);
      }
    }
    return c;
  }

  // Баскетбольний м'яч (для слем-данку)
  function basketballCanvas(R = 7) {
    const size = R * 2 + 1;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const x = c.getContext('2d');
    const inside = (px, py) => (px - R) ** 2 + (py - R) ** 2 <= (R + 0.3) ** 2;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        if (!inside(px, py)) continue;
        const dx = px - R, dy = py - R;
        let col = '#e07a2c';
        if (!inside(px - 1, py) || !inside(px + 1, py) || !inside(px, py - 1) || !inside(px, py + 1)) col = OUTLINE;
        else if (dx === 0 || dy === 0) col = '#5a2a12'; // шви
        else if (Math.abs(Math.hypot(dx - R, dy) - R * 0.8) < 0.55 || Math.abs(Math.hypot(dx + R, dy) - R * 0.8) < 0.55) col = '#5a2a12';
        else if ((dx + 2) ** 2 + (dy + 2) ** 2 < 8) col = '#f6a65e';
        else if (dx + dy > R - 1) col = '#b5581c';
        x.fillStyle = col;
        x.fillRect(px, py, 1, 1);
      }
    }
    return c;
  }

  // Піксельне сміттєве відро, W x H логічних пікселів. Повертає canvas і геометрію ободу.
  function binCanvas(W = 30, H = 34) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d');
    const MET = { hi: '#c9d3cf', light: '#9fb1ad', base: '#7a8f8b', shade: '#56685f', deep: '#3b4a45' };
    const rimH = 4;
    const put = (px, py, col) => { x.fillStyle = col; x.fillRect(px, py, 1, 1); };
    // обід
    for (let py = 0; py < rimH; py++) {
      for (let px = 0; px < W; px++) {
        const edge = py === 0 || py === rimH - 1 || px === 0 || px === W - 1;
        put(px, py, edge ? OUTLINE : py === 1 ? MET.hi : MET.light);
      }
    }
    // темний отвір видно на верхньому рядку обода
    for (let px = 3; px < W - 3; px++) put(px, 1, MET.deep);
    // корпус-трапеція
    for (let py = rimH; py < H; py++) {
      const inset = 2 + Math.floor(((py - rimH) / (H - rimH)) * 3);
      for (let px = inset; px < W - inset; px++) {
        const edge = px === inset || px === W - inset - 1 || py === H - 1;
        let col = MET.base;
        if (edge) col = OUTLINE;
        else if (px <= inset + 2) col = MET.light;
        else if (px >= W - inset - 4) col = MET.shade;
        else if ((px - inset) % 6 === 0) col = MET.shade; // ребра
        else if ((px - inset) % 6 === 1) col = MET.hi;
        if (!edge && py === rimH) col = MET.deep; // тінь під ободом
        put(px, py, col);
      }
    }
    return { canvas: c, W, H, rimH, lipL: 1, lipR: W - 2 };
  }

  // Піксельний текст: малюємо шрифтом у малому розмірі, різко обрізаємо альфу, додаємо контур.
  function pixelText(text, px, fill, outline = OUTLINE) {
    const m = document.createElement('canvas').getContext('2d');
    m.font = `${px}px 'Pixelify Sans'`;
    const w = Math.ceil(m.measureText(text).width) + 4;
    const h = Math.ceil(px * 1.4) + 4;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    x.font = `${px}px 'Pixelify Sans'`;
    x.textBaseline = 'top';
    x.fillStyle = '#000';
    x.fillText(text, 2, 2);
    const src = x.getImageData(0, 0, w, h);
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) mask[i] = src.data[i * 4 + 3] > 110 ? 1 : 0;
    const out = x.createImageData(w, h);
    const f = rgb(fill), o = rgb(outline);
    for (let y = 0; y < h; y++) {
      for (let xx = 0; xx < w; xx++) {
        const i = y * w + xx;
        let col = null;
        if (mask[i]) col = f;
        else {
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = xx + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < w && ny < h && mask[ny * w + nx]) { col = o; break; }
          }
        }
        if (col) {
          out.data[i * 4] = col[0]; out.data[i * 4 + 1] = col[1]; out.data[i * 4 + 2] = col[2]; out.data[i * 4 + 3] = 255;
        }
      }
    }
    x.putImageData(out, 0, 0);
    return c;
  }

  // Галочка: квадратик 7x7 + зелена «пташка», що вилазить за край (9x8)
  function checkSprites() {
    const off = [
      '.........',
      'kkkkkkk..',
      'ksssssk..',
      'ksllllk..',
      'ksllllk..',
      'ksllllk..',
      'ksllllk..',
      'kkkkkkk..',
    ];
    const box = off.map((r) => r.split(''));

    const on = box.map((r) => r.slice());
    const top = [[1, 4], [2, 4], [3, 5], [4, 4], [5, 3], [6, 2], [7, 1], [8, 0]];
    const low = [[2, 5], [3, 6], [4, 5], [5, 4], [6, 3], [7, 2], [8, 1]];
    for (const [x, y] of top) on[y][x] = 'g';
    for (const [x, y] of low) on[y][x] = 'G';
    const pal = { k: OUTLINE, s: '#d8c39a', l: '#fbf3dc', g: CHECK, G: CHECK_DARK };
    return { off: sprite(off, pal), on: sprite(on.map((r) => r.join('')), pal) };
  }

  function swatchSprite(theme) {
    const rows = [
      '.kkkkkkk.',
      'kllllllbk',
      'klbbbbbsk',
      'klbbbbbsk',
      'klbbbbbsk',
      'klbbbbbsk',
      'klbbbbbsk',
      'kbsssssdk',
      '.kkkkkkk.',
    ];
    return sprite(rows, { k: OUTLINE, l: theme.light, b: theme.base, s: theme.shade, d: theme.deep });
  }

  window.Pixel = {
    TOP, SH, F, INK, OUTLINE, THEMES,
    drawPaper, iconSprites, checkSprites, swatchSprite,
    ballCanvas, basketballCanvas, binCanvas, pixelText, noise, hashStr,
    pixelUnit() {
      // логічний піксель = ціла кількість фізичних пікселів
      const dpr = window.devicePixelRatio || 1;
      return Math.max(2, Math.round(3 * dpr)) / dpr;
    },
  };
})();
