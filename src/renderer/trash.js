// Міні-гра «викинь стікер»: папірець зминається в м'ячик, вилазить кошик,
// кидаєш м'ячик мишкою. Чисто (без ободу) — +200, з ободу — +100, «сам упав» — 0.
(async function () {
  const api = window.trashApi;
  const P = window.Pixel;
  const S = window.Chip;
  const data = await api.get();
  if (!data) return api.done(0);
  try { await document.fonts.load("10px 'Pixelify Sans'"); } catch {}

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const theme = P.THEMES[data.color] || P.THEMES.parchment;
  const U = P.pixelUnit();
  const cv = document.getElementById('game');
  const LW = Math.floor(innerWidth / U);
  const LH = Math.floor(innerHeight / U);
  cv.width = LW;
  cv.height = LH;
  cv.style.width = LW * U + 'px';
  cv.style.height = LH * U + 'px';
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // ---------- знімок стікера в логічних пікселях ----------
  const rx = Math.round(data.rect.x / U);
  const ry = Math.round(data.rect.y / U);
  const pw = Math.max(10, Math.floor(data.rect.width / U));
  const ph = Math.max(10, Math.floor(data.rect.height / U));
  let paper = null;
  if (data.img) {
    try {
      const img = new Image();
      img.src = data.img;
      await img.decode();
      paper = document.createElement('canvas');
      paper.width = pw;
      paper.height = ph;
      const pc = paper.getContext('2d');
      pc.imageSmoothingEnabled = false;
      pc.drawImage(img, 0, 0, pw, ph);
      // якщо знімок без прозорості — обрізаємо за формою папірця
      if (pc.getImageData(0, 0, 1, 1).data[3] === 255) {
        const mask = document.createElement('canvas');
        P.drawPaper(mask, pw, ph, theme, 'mask');
        pc.globalCompositeOperation = 'destination-in';
        pc.drawImage(mask, 0, 0);
      }
    } catch {
      paper = null;
    }
  }
  if (!paper) {
    paper = document.createElement('canvas');
    P.drawPaper(paper, pw, ph, theme, String(data.stickerId));
  }

  // ---------- сцена ----------
  const R = 7;
  const G = 560; // гравітація, логічних пікселів / с²
  const balls = [0, 1, 2, 3].map((f) => P.ballCanvas(theme, f, R));
  const bball = P.basketballCanvas(R);
  let hoop = false; // м'ячик над кошиком — «баскетбольний режим»
  const bin = P.binCanvas(30, 34);
  const floorY = LH - 1;

  const ball = {
    x: clamp(rx + pw / 2, R + 2, LW - R - 2),
    y: clamp(ry + ph / 2, R + 2, floorY - R - 2),
    vx: 0,
    vy: 0,
    rot: 0,
  };
  const gap = Math.max(110, LW * 0.28);
  const bx = Math.round(clamp(ball.x < LW / 2 ? ball.x + gap : ball.x - gap - bin.W, 6, LW - bin.W - 6));
  const by = floorY - bin.H + 1;
  let binDrawY = LH + 2;
  const lipL = bx + 1;
  const lipR = bx + bin.W - 2;
  const rimLine = by + 3;
  const segs = [
    [bx + 1, by + 1, bx + 5, by + bin.H - 1],
    [bx + bin.W - 2, by + 1, bx + bin.W - 6, by + bin.H - 1],
    [bx + 5, by + bin.H - 3, bx + bin.W - 6, by + bin.H - 3],
  ];

  // Великі написи — піксельні (у логічній сітці), дрібні підказки — звичайним текстом з контуром.
  const T = {
    miss: P.pixelText('Промах!', 12, '#f3b08a'),
    perfect1: P.pixelText('ТОЧНО!', 13, '#ffe08a'),
    perfect2: P.pixelText('+200', 24, '#ffd25a'),
    dunk1: P.pixelText('СЛЕМ-ДАНК!', 13, '#ffb05a'),
    good1: P.pixelText('Влучив!', 12, '#fff3c4'),
    good2: P.pixelText('+100', 18, '#fff3c4'),
  };
  const hud = document.getElementById('hud');
  const label = (cls, text = '') => {
    const d = document.createElement('div');
    d.className = 'lbl ' + cls;
    d.textContent = text;
    d.hidden = true;
    hud.appendChild(d);
    return d;
  };
  const L = {
    hint: label('', 'Кидай у кошик!'),
    hint2: label('small', 'Esc або права кнопка — пропустити'),
    total: label(''),
    auto: label('', 'Сам упав… +0'),
    crowd: label('small', 'Трибуни шаленіють!'),
    dunkPts: label('big', '+50'),
  };
  function at(el, x, y) {
    el.hidden = false;
    const half = el.offsetWidth / 2 / U + 2;
    el.style.left = Math.round(clamp(x, half, LW - half) * U) + 'px';
    el.style.top = Math.round(clamp(y, 1, LH - 10) * U) + 'px';
  }

  let state = 'crumple';
  let stateT = 0;
  let inBin = false;
  let rimTouched = false;
  let auto = false;
  let wantAuto = false;
  let points = 0;
  let missT = -1;
  let restT = 0;
  let flyT = 0;
  let onFloor = false;
  let wobbleT = -1;
  let shakeT = -1;
  let dunked = false;
  let finished = false;
  let dim = 0;
  let totalText = null;
  const particles = [];
  const setState = (s) => { state = s; stateT = 0; };

  function burst(x, y, n, colors, speed = 120, up = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 120 * up,
        life: 0.6 + Math.random() * 0.7,
        color: colors[i % colors.length],
        size: Math.random() < 0.3 ? 2 : 1,
      });
    }
  }

  // ---------- фізика ----------
  function collide([ax, ay, bx2, by2]) {
    const ex = bx2 - ax, ey = by2 - ay;
    const t = clamp(((ball.x - ax) * ex + (ball.y - ay) * ey) / (ex * ex + ey * ey), 0, 1);
    const cx = ax + ex * t, cy = ay + ey * t;
    const dx = ball.x - cx, dy = ball.y - cy;
    const d = Math.hypot(dx, dy);
    if (d >= R || d === 0) return;
    const nx = dx / d, ny = dy / d;
    ball.x += nx * (R - d);
    ball.y += ny * (R - d);
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= 1.55 * vn * nx;
      ball.vy -= 1.55 * vn * ny;
      ball.vx *= 0.92;
      if (cy < by + 6 && !inBin) {
        rimTouched = true;
        if (-vn > 40) S.clank();
      } else if (-vn > 60) S.plop();
    }
  }

  function step(dt) {
    const prevY = ball.y;
    ball.vy += G * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.rot += ball.vx * dt * 0.12;
    if (ball.x < R) { ball.x = R; ball.vx = Math.abs(ball.vx) * 0.6; }
    if (ball.x > LW - R) { ball.x = LW - R; ball.vx = -Math.abs(ball.vx) * 0.6; }
    onFloor = false;
    if (ball.y > floorY - R) {
      ball.y = floorY - R;
      if (ball.vy > 70) S.thud();
      ball.vy = -ball.vy * 0.42;
      if (Math.abs(ball.vy) < 25) ball.vy = 0;
      ball.vx *= 0.8;
      onFloor = true;
    }
    if (onFloor && ball.vy === 0) ball.vx *= 1 - Math.min(1, 3 * dt);
    for (const s of segs) collide(s);
    if (inBin) {
      // у кошику м'ячик глухо падає на дно і вже не вистрибує
      ball.vx *= 1 - Math.min(1, 6 * dt);
      if (ball.vy < 0) ball.vy *= 0.3;
      if (ball.y < rimLine + R) ball.y = Math.max(ball.y, rimLine);
    }

    if (!inBin && prevY < rimLine && ball.y >= rimLine && ball.x > lipL && ball.x < lipR && ball.vy > 0) scored();
  }

  function scored(kind) {
    inBin = true;
    dunked = kind === 'dunk';
    points = dunked ? 50 : auto ? 0 : rimTouched ? 100 : 200;
    wobbleT = 0;
    if (dunked) {
      S.dunk();
      shakeT = 0;
      burst(bx + bin.W / 2, by, 40, ['#ff9a4a', '#ffd25a', '#fff7de', '#e8553d'], 200, 1.5);
      burst(bx + 2, by + 1, 8, ['#c9d3cf', '#fff7de'], 90, 0.5);
      burst(bx + bin.W - 2, by + 1, 8, ['#c9d3cf', '#fff7de'], 90, 0.5);
    } else if (points === 200) {
      S.perfect();
      burst(bx + bin.W / 2, by, 34, ['#ffd25a', '#fff7de', '#ffe08a', '#e88a5f', '#6fae4e'], 170, 1.4);
    } else if (points === 100) {
      S.score();
      burst(bx + bin.W / 2, by, 14, ['#fff3c4', '#ffd25a', theme.light], 120);
    } else {
      S.flop();
    }
    totalText = true;
    L.total.textContent = 'Разом: ' + (data.score + points) + ' очок';
    setState('in');
  }

  function throwBall(vx, vy) {
    ball.vx = vx;
    ball.vy = vy;
    rimTouched = false;
    flyT = 0;
    restT = 0;
    const sp = Math.hypot(vx, vy);
    if (sp > 180) S.whoosh(Math.min(1, sp / 900));
    setState('fly');
  }

  function autoThrow() {
    auto = true;
    const tx = bx + bin.W / 2, ty = by + 7;
    const dist = Math.hypot(tx - ball.x, ty - ball.y);
    const t = clamp(dist / 320, 0.6, 1.3);
    throwBall((tx - ball.x) / t, (ty - ball.y - 0.5 * G * t * t) / t);
    rimTouched = true;
  }

  function skip() {
    if (state === 'crumple' || state === 'binIn') wantAuto = true;
    else if (state === 'aim' || state === 'rest' || state === 'drag' || (state === 'fly' && !auto)) autoThrow();
    else if (state === 'in') setState('outro');
    else if (state === 'outro') finish();
  }

  function finish() {
    if (finished) return;
    finished = true;
    api.done(points);
  }

  // ---------- керування ----------
  const pt = (e) => ({ x: e.clientX / U, y: e.clientY / U, t: performance.now() });
  let hist = [];
  let grab = { x: 0, y: 0 };
  const nearBall = (p) => Math.hypot(p.x - ball.x, p.y - ball.y) < R + 8;

  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return skip();
    const p = pt(e);
    if (state === 'aim' && nearBall(p)) {
      try { cv.setPointerCapture(e.pointerId); } catch {}
      grab = { x: ball.x - p.x, y: ball.y - p.y };
      hist = [p];
      setState('drag');
      cv.className = 'grabbing';
    }
  });
  cv.addEventListener('pointermove', (e) => {
    const p = pt(e);
    if (state === 'drag') {
      const nx = clamp(p.x + grab.x, R, LW - R);
      let ny = clamp(p.y + grab.y, R, floorY - R);
      // Слем-данк: м'ячик затягнули в кошик згори, між краями ободу
      const overBin = nx > bx - R + 1 && nx < bx + bin.W + R - 1;
      hoop = nx > lipL - 4 && nx < lipR + 4 && ny < rimLine && ny > by - 70;
      if (overBin && ny > rimLine) {
        if (ball.y <= rimLine && nx > lipL + 2 && nx < lipR - 2) {
          ball.x = nx;
          ball.y = rimLine + 1;
          ball.vx = 0;
          ball.vy = 320; // вбиває вниз
          cv.className = '';
          scored('dunk');
          return;
        }
        ny = Math.min(ny, by - R); // крізь стінку кошика не протягнеш
      }
      ball.x = nx;
      ball.y = ny;
      ball.rot += 0.05;
      hist.push(p);
      while (hist.length > 2 && p.t - hist[0].t > 120) hist.shift();
    } else {
      cv.className = state === 'aim' && nearBall(p) ? 'grab' : '';
    }
  });
  cv.addEventListener('pointerup', (e) => {
    if (state !== 'drag') return;
    const now = performance.now();
    const first = hist.find((h) => now - h.t < 100) || hist[0];
    const lastP = hist[hist.length - 1];
    const dt = (lastP.t - first.t) / 1000;
    let vx = 0, vy = 0;
    if (dt > 0.008 && now - lastP.t < 80) {
      vx = (lastP.x - first.x) / dt;
      vy = (lastP.y - first.y) / dt;
      const sp = Math.hypot(vx, vy);
      if (sp > 950) { vx *= 950 / sp; vy *= 950 / sp; }
    }
    cv.className = '';
    hoop = false;
    throwBall(vx, vy);
  });
  window.addEventListener('keydown', (e) => e.key === 'Escape' && skip());

  // ---------- оновлення ----------
  function update(dt) {
    stateT += dt;
    switch (state) {
      case 'crumple':
        if (!data.simple) dim = Math.min(1, stateT / 0.3);
        if (stateT > 0.75 && data.simple) {
          // без гри: м'ячик «пуф» — і нема
          setState('poof');
          S.plop();
          burst(ball.x, ball.y, 14, [theme.light, theme.base, theme.shade, '#fff7de'], 80, 0.4);
        } else if (stateT > 0.75) {
          setState('binIn');
          S.pop();
          burst(ball.x, ball.y, 6, [theme.light, theme.base, theme.shade], 70, 0.6);
        }
        break;
      case 'poof':
        if (stateT > 0.45) finish();
        break;
      case 'binIn': {
        const p = Math.min(1, stateT / 0.35);
        const over = p > 0.6 && p < 0.9 ? 3 : 0; // невеликий «підскок» кошика
        binDrawY = Math.round(LH + 2 - (LH + 2 - by) * p) - over;
        if (p >= 1) {
          binDrawY = by;
          setState('aim');
          if (wantAuto) autoThrow();
        }
        break;
      }
      case 'aim':
        if (stateT > 15) autoThrow();
        break;
      case 'fly':
      case 'in': {
        const n = 4;
        for (let i = 0; i < n; i++) step(dt / n);
        if (state === 'fly') {
          flyT += dt;
          const slow = Math.hypot(ball.vx, ball.vy) < 8;
          restT = slow ? restT + dt : 0;
          if ((onFloor && slow) || restT > 0.8 || flyT > 6) {
            if (auto) {
              // автокидок завжди долітає: на всякий випадок кладемо в кошик
              ball.x = bx + bin.W / 2; ball.y = by + bin.H - 10;
              scored();
            } else {
              S.miss();
              missT = 0;
              setState('rest');
            }
          }
        } else if (stateT > 1.8) {
          setState('outro');
        }
        break;
      }
      case 'rest':
        if (stateT > 0.6) setState('aim');
        break;
      case 'outro':
        binDrawY = Math.round(by + (LH + 2 - by) * Math.min(1, stateT / 0.4));
        dim = Math.max(0, 1 - stateT / 0.4);
        if (stateT > 0.45) finish();
        break;
    }
    if (missT >= 0) { missT += dt; if (missT > 1.1) missT = -1; }
    if (wobbleT >= 0) { wobbleT += dt; if (wobbleT > (dunked ? 0.7 : 0.35)) wobbleT = -1; }
    if (shakeT >= 0) { shakeT += dt; if (shakeT > 0.45) shakeT = -1; }
    for (const q of particles) {
      q.vy += G * 0.6 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.life -= dt;
    }
    for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);
  }

  // ---------- малювання ----------
  function drawCrumple(t) {
    const f = Math.min(1, Math.floor((t / 0.75) * 8) / 8);
    if (f < 0.75) {
      const k = f / 0.75;
      const sc = 1 - 0.82 * k;
      const xs = [0, Math.round(pw / 3), Math.round((2 * pw) / 3), pw];
      const ys = [0, Math.round(ph / 3), Math.round((2 * ph) / 3), ph];
      const seed = Math.round(f * 100);
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          const sw = xs[i + 1] - xs[i], sh = ys[j + 1] - ys[j];
          const dw = Math.max(1, Math.round(sw * sc)), dh = Math.max(1, Math.round(sh * sc));
          const jx = (P.noise(i, j, seed) - 0.5) * 10 * k;
          const jy = (P.noise(j, i, seed + 5) - 0.5) * 10 * k;
          const dx = ball.x + (xs[i] + sw / 2 - pw / 2) * sc - dw / 2 + jx;
          const dy = ball.y + (ys[j] + sh / 2 - ph / 2) * sc - dh / 2 + jy;
          ctx.drawImage(paper, xs[i], ys[j], sw, sh, Math.round(dx), Math.round(dy), dw, dh);
        }
      }
      // складки
      ctx.fillStyle = theme.deep;
      const lines = Math.floor(22 * k);
      for (let m = 0; m < lines; m++) {
        let x = Math.round(ball.x + (P.noise(m, 1, seed) - 0.5) * pw * sc * 0.9);
        let y = Math.round(ball.y + (P.noise(m, 2, seed) - 0.5) * ph * sc * 0.9);
        const dir = P.noise(m, 3, seed) < 0.5 ? 1 : -1;
        const len = 2 + Math.floor(P.noise(m, 4, seed) * 4);
        for (let s = 0; s < len; s++) ctx.fillRect(x + s * dir, y + s, 1, 1);
      }
    } else {
      // «поп» — м'ячик на мить більший
      const big = f < 0.9 ? 1.4 : 1;
      const size = Math.round((R * 2 + 1) * big);
      ctx.drawImage(balls[0], Math.round(ball.x - size / 2), Math.round(ball.y - size / 2), size, size);
    }
  }

  function drawBall() {
    const off = state === 'outro' && inBin ? binDrawY - by : 0;
    const fr = ((Math.floor(ball.rot) % 4) + 4) % 4;
    const spr = (hoop && state === 'drag') || dunked ? bball : balls[fr];
    ctx.drawImage(spr, Math.round(ball.x - R), Math.round(ball.y - R + off));
  }

  function blit(c, cx, y) {
    ctx.drawImage(c, Math.round(clamp(cx - c.width / 2, 1, LW - c.width - 1)), Math.round(clamp(y, 1, LH - c.height - 1)));
  }

  function drawHoop(x, y) {
    // помаранчеве кільце на ободі + біла сітка, як у баскетболі
    ctx.fillStyle = '#e8702a';
    ctx.fillRect(x, y, bin.W, 1);
    ctx.fillRect(x, y + bin.rimH - 1, bin.W, 1);
    ctx.fillStyle = '#ffb05a';
    ctx.fillRect(x + 1, y + 1, bin.W - 2, 1);
    ctx.fillStyle = 'rgba(255, 247, 222, 0.85)';
    for (let yy = 0; yy < 9; yy++) {
      const inset = 3 + Math.floor(yy / 3);
      for (let xx = inset; xx < bin.W - inset; xx++) {
        if ((xx + yy) % 4 === 0 || (xx - yy + 400) % 4 === 0) ctx.fillRect(x + xx, y + bin.rimH + yy, 1, 1);
      }
    }
  }

  function draw(now) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, LW, LH);
    if (dim > 0) {
      ctx.fillStyle = `rgba(30, 16, 8, ${0.16 * dim})`;
      ctx.fillRect(0, 0, LW, LH);
    }
    if (shakeT >= 0 && shakeT < 0.4) {
      // трус «камери» після данку
      const k = 3 * (1 - shakeT / 0.4);
      ctx.setTransform(1, 0, 0, 1, Math.round((Math.random() - 0.5) * 2 * k), Math.round((Math.random() - 0.5) * 2 * k));
    }

    const ballBehind = inBin;
    if (state === 'poof') {
      const k = Math.max(0, 1 - Math.floor((stateT / 0.25) * 4) / 4); // зменшується кадрами
      const size = Math.round((R * 2 + 1) * k);
      if (size > 0) ctx.drawImage(balls[0], Math.round(ball.x - size / 2), Math.round(ball.y - size / 2), size, size);
      for (const q of particles) {
        ctx.fillStyle = q.color;
        ctx.fillRect(Math.round(q.x), Math.round(q.y), q.size, q.size);
      }
      return;
    }
    if (state === 'crumple') drawCrumple(stateT);
    else if (ballBehind) drawBall();

    if (state !== 'crumple') {
      const amp = dunked ? 2 : 1;
      const wob = wobbleT >= 0 ? (Math.floor(wobbleT * 20) % 2 ? amp : -amp) : 0;
      const dip = shakeT >= 0 && shakeT < 0.2 ? 2 : 0; // обід «прогинається» від данку
      ctx.drawImage(bin.canvas, bx + wob, binDrawY + dip);
      if ((hoop && state === 'drag') || (dunked && (state === 'in' || state === 'outro'))) drawHoop(bx + wob, binDrawY + dip);
    }
    if (state !== 'crumple' && !ballBehind) drawBall();

    for (const q of particles) {
      ctx.fillStyle = q.color;
      ctx.fillRect(Math.round(q.x), Math.round(q.y), q.size, q.size);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (shakeT >= 0 && shakeT < 0.09) {
      ctx.fillStyle = 'rgba(255, 247, 222, 0.35)'; // спалах
      ctx.fillRect(0, 0, LW, LH);
    }

    for (const el of Object.values(L)) el.hidden = true;

    if (state === 'aim') {
      const bob = Math.floor(now / 250) % 2;
      const ax = Math.round(ball.x), ay = Math.round(ball.y - R - 5 - bob);
      ctx.fillStyle = '#2b1a12';
      ctx.fillRect(ax - 3, ay - 1, 7, 1);
      ctx.fillRect(ax - 2, ay, 5, 1);
      ctx.fillRect(ax - 1, ay + 1, 3, 1);
      ctx.fillRect(ax, ay + 2, 1, 1);
      ctx.fillStyle = '#fff7de';
      ctx.fillRect(ax - 2, ay - 1, 5, 1);
      ctx.fillRect(ax - 1, ay, 3, 1);
      at(L.hint, ball.x, ay - 19);
      at(L.hint2, ball.x, ay - 10);
    }

    if (missT >= 0) blit(T.miss, ball.x, ball.y - R - 18 - Math.floor(missT * 10));

    if (state === 'in' || state === 'outro') {
      const rise = Math.floor(Math.min(stateT, 0.6) * 20);
      const y0 = by - 34 - rise;
      if (dunked) {
        blit(T.dunk1, bx + bin.W / 2, y0 - T.dunk1.height + 2);
        at(L.dunkPts, bx + bin.W / 2, y0 + 1);
        at(L.crowd, bx + bin.W / 2, y0 - T.dunk1.height - 8);
      } else if (points === 200) {
        blit(T.perfect1, bx + bin.W / 2, y0 - T.perfect1.height + 2);
        blit(T.perfect2, bx + bin.W / 2, y0);
      } else if (points === 100) {
        blit(T.good1, bx + bin.W / 2, y0 - T.good1.height + 2);
        blit(T.good2, bx + bin.W / 2, y0);
      } else {
        at(L.auto, bx + bin.W / 2, y0 + 6);
      }
      if (totalText) at(L.total, bx + bin.W / 2, by - 11 - rise / 2);
    }
  }

  // ---------- старт ----------
  S.crumple();
  burst(ball.x, ball.y, 10, [theme.light, theme.base, theme.shade, theme.deep], 90, 0.8);
  draw(performance.now());
  api.ready();
  window.__trash = { get state() { return state; }, get points() { return points; }, ball, bin: { bx, by, W: bin.W, H: bin.H }, G, throwBall, skip };

  // Цикл на таймері, а не на requestAnimationFrame: прозоре вікно поверх усього
  // Windows інколи вважає «закритим», і тоді rAF зупиняється.
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw(now);
    if (finished) clearInterval(timer);
  }, 1000 / 60);
})();
