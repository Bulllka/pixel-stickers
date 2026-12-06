// Пошта від друзів: піксельний конверт підстрибує біля трею.
// Клік — клапан відкривається, з конверта вилітають стікери, і вони з'являються на столі.
(async function () {
  const api = window.mailApi;
  const P = window.Pixel;
  const S = window.Chip;
  let data = await api.get();
  try { await document.fonts.load("18px 'Pixelify Sans'"); } catch {}

  const OUT = '#2b1a12';
  const PAPER = { light: '#fbf0d2', base: '#f1deb0', shade: '#d9bb7f', inside: '#b9955c', flap: '#ead19a' };
  const SEAL = '#c8553d', SEAL_D = '#8e3324', SEAL_L = '#e88a5f';

  const U = P.pixelUnit();
  const cv = document.getElementById('game');
  const LW = Math.floor(innerWidth / U), LH = Math.floor(innerHeight / U);
  cv.width = LW;
  cv.height = LH;
  cv.style.width = LW * U + 'px';
  cv.style.height = LH * U + 'px';
  const ctx = cv.getContext('2d');

  const W = 44, H = 30;
  const ex = Math.floor((LW - W) / 2);
  const baseY = LH - H - 6;

  const px = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); };
  const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  function line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      px(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  // трикутник з горизонтальною основою (ax..bx на рівні y0) і вершиною (tx, ty)
  function tri(ax, bx, y0, tx, ty, fill) {
    const steps = Math.abs(ty - y0);
    for (let i = 0; i <= steps; i++) {
      const k = steps ? i / steps : 0;
      const y = y0 + Math.sign(ty - y0) * i;
      const l = ax + (tx - ax) * k, r = bx + (tx - bx) * k;
      rect(Math.round(l), y, Math.max(1, Math.round(r) - Math.round(l) + 1), 1, fill);
    }
  }

  function drawEnvelope(x, y, open, letters) {
    // open: 0 — закритий, 1 — клапан повністю відкинутий угору
    const cx = x + W / 2;
    // задня стінка
    rect(x, y, W, H, open > 0 ? PAPER.inside : PAPER.base);
    // відкинутий клапан (позаду листів)
    if (open > 0.5) {
      const k = (open - 0.5) / 0.5;
      const tipY = y - Math.round(H * 0.55 * k);
      tri(x, x + W - 1, y, cx, tipY, PAPER.flap);
      line(x, y, cx, tipY, OUT);
      line(x + W - 1, y, cx, tipY, OUT);
    }
    // листи-стікери, що вилітають
    for (const l of letters) {
      rect(l.x, l.y, l.w, l.h, OUT);
      rect(l.x + 1, l.y + 1, l.w - 2, l.h - 2, l.color.base);
      rect(l.x + 1, l.y + 1, l.w - 2, 1, l.color.light);
      for (let r = 3; r < l.h - 2; r += 3) rect(l.x + 3, l.y + r, l.w - 6, 1, l.color.shade);
    }
    // передня «кишеня» (нижні клапани)
    const midY = y + Math.round(H * 0.5);
    for (let yy = 0; yy < H; yy++) {
      const row = y + yy;
      if (row < midY - 2) continue;
      const k = (row - (midY - 2)) / (H - (midY - 2));
      const half = Math.round((W / 2) * Math.min(1, k * 1.15));
      rect(x, row, W, 1, PAPER.base);
      if (row < y + H - 1) {
        rect(x, row, Math.max(0, W / 2 - half), 1, PAPER.light);
        rect(x + W / 2 + half, row, Math.max(0, W / 2 - half), 1, PAPER.shade);
      }
    }
    line(x, y + H - 1, cx - 1, midY - 2, PAPER.shade);
    line(x + W - 1, y + H - 1, cx, midY - 2, '#c4a56a');
    // закритий/напіввідкритий клапан
    if (open <= 0.5) {
      const k = open / 0.5;
      const tipY = y + Math.round(H * 0.62 * (1 - k));
      tri(x, x + W - 1, y, cx, tipY, PAPER.flap);
      line(x, y, cx, tipY, OUT);
      line(x + W - 1, y, cx, tipY, OUT);
      rect(x + 1, y + 1, W - 2, 1, PAPER.light);
      if (open === 0) {
        // сургучна печатка з сердечком
        const sx = cx - 4, sy = tipY - 4;
        rect(sx + 1, sy, 7, 9, SEAL);
        rect(sx, sy + 1, 9, 7, SEAL);
        rect(sx + 1, sy + 1, 2, 2, SEAL_L);
        px(sx + 3, sy + 3, SEAL_D); px(sx + 5, sy + 3, SEAL_D);
        rect(sx + 2, sy + 4, 5, 1, SEAL_D);
        rect(sx + 3, sy + 5, 3, 1, SEAL_D);
        px(sx + 4, sy + 6, SEAL_D);
      }
    }
    // контур
    rect(x, y, W, 1, OUT);
    rect(x, y + H - 1, W, 1, OUT);
    rect(x, y, 1, H, OUT);
    rect(x + W - 1, y, 1, H, OUT);
    // тінь
    ctx.fillStyle = 'rgba(59, 36, 23, 0.25)';
    ctx.fillRect(x + 2, y + H, W, 2);
    ctx.fillRect(x + W, y + 2, 2, H - 1);
  }

  function drawBadge(x, y, n) {
    const t = String(n);
    const w = 5 + t.length * 4;
    rect(x - w + 1, y, w, 9, OUT);
    rect(x - w + 2, y + 1, w - 2, 7, '#e8553d');
    rect(x - w + 2, y + 1, w - 2, 1, '#ff8a6a');
    // піксельні цифри 3x5
    const DIG = {
      0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'],
      3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
      6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'],
      9: ['111', '101', '111', '001', '111'],
    };
    [...t].forEach((d, i) => {
      DIG[d].forEach((row, ry) => [...row].forEach((b, rx) => b === '1' && px(x - w + 4 + i * 4 + rx, y + 2 + ry, '#fff7de')));
    });
  }

  // ---------- стан ----------
  const $ = (s) => document.querySelector(s);
  function label() {
    $('#title').textContent = data.count > 1 ? `Пошта від ${data.from}: ${data.count}!` : `Пошта від ${data.from}!`;
  }
  label();
  api.onData((d) => {
    const more = d.count > data.count;
    data = d;
    label();
    if (more && state === 'idle') { S.mail(); t0 = performance.now(); }
  });

  let state = 'drop';
  let t0 = performance.now();
  let letters = [];
  const sparks = [];
  let opened = false;

  S.mail();

  cv.addEventListener('click', () => {
    if (state !== 'idle' && state !== 'drop') return;
    state = 'open';
    t0 = performance.now();
    document.body.classList.add('opening');
    $('#title').textContent = 'Відкриваю…';
    S.envelope();
  });
  $('#later').addEventListener('click', (e) => {
    e.stopPropagation();
    api.later();
  });

  function frame(now) {
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, LW, LH);
    let y = baseY, x = ex, open = 0;

    if (state === 'drop') {
      // падає згори з підскоком
      const k = Math.min(1, t / 0.45);
      y = Math.round(-H + (baseY + H) * k) - (k > 0.75 && k < 1 ? 3 : 0);
      if (t > 0.5) { state = 'idle'; t0 = now; }
    } else if (state === 'idle') {
      y = baseY - (Math.floor(t / 0.4) % 2);
      if (Math.floor(t) % 3 === 2 && (t % 1) < 0.3) x = ex + (Math.floor(t * 20) % 2 ? 1 : -1); // «трусить»
      if (Math.random() < 0.04) sparks.push({ x: ex + Math.random() * W, y: baseY - 2 + Math.random() * 6, life: 0.5 });
    } else if (state === 'open') {
      open = Math.min(1, Math.floor((t / 0.35) * 6) / 6); // по кадрах, як у піксельній грі
      if (t > 0.35 && !letters.length) {
        const cols = (data.colors && data.colors.length ? data.colors : ['parchment']).slice(0, 6);
        letters = cols.map((c, i) => ({
          x: ex + 6 + i * 3, y: baseY + 8, w: W - 12 - i * 2, h: 16,
          vx: -26 - i * 10, vy: -70 - i * 8, delay: i * 0.12,
          color: P.THEMES[c] || P.THEMES.parchment,
        }));
        S.whooshUp();
      }
      for (const l of letters) {
        const lt = t - 0.35 - l.delay;
        if (lt <= 0) continue;
        l.x = ex + 6 + l.vx * lt;
        l.y = baseY + 8 + l.vy * lt + 60 * lt * lt;
      }
      if (t > 1.3 && !opened) {
        opened = true;
        for (let i = 0; i < 14; i++) sparks.push({ x: ex + W / 2 + (Math.random() - 0.5) * 30, y: baseY - Math.random() * 30, life: 0.6 });
        api.open();
      }
    }

    drawEnvelope(x, y, open, letters.filter((l) => l.y < baseY + 8 || state === 'open'));
    if (state !== 'open') drawBadge(x + W + 2, y - 5, data.count);
    for (const s of sparks) {
      s.life -= 1 / 60;
      s.y -= 0.3;
      if (s.life > 0) {
        px(s.x, s.y, '#fff7de');
        if (s.life > 0.3) { px(s.x - 1, s.y, '#ffd25a'); px(s.x + 1, s.y, '#ffd25a'); px(s.x, s.y - 1, '#ffd25a'); px(s.x, s.y + 1, '#ffd25a'); }
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].life <= 0) sparks.splice(i, 1);
  }
  setInterval(() => frame(performance.now()), 1000 / 30);
})();
