(async function () {
  const api = window.settingsApi;
  const { TOP, SH, THEMES, drawPaper, iconSprites, checkSprites, swatchSprite, pixelUnit } = window.Pixel;
  const $ = (s) => document.querySelector(s);
  const root = document.documentElement;

  const { settings: initial, focus } = await api.get();
  let s = initial;

  const icons = iconSprites();
  $('#btn-close').style.backgroundImage = `url(${icons.cross})`;
  $('#btn-close').addEventListener('click', () => api.close());
  const cb = checkSprites();
  root.style.setProperty('--cb-off', `url(${cb.off})`);
  root.style.setProperty('--cb-on', `url(${cb.on})`);

  const theme = THEMES.parchment;
  for (const k of ['light', 'base', 'shade', 'deep']) root.style.setProperty('--' + k, theme[k]);

  let U = 3;
  const place = (el, x, y, w, h) => {
    el.style.left = x * U + 'px';
    el.style.top = y * U + 'px';
    if (w != null) el.style.width = w * U + 'px';
    if (h != null) el.style.height = h * U + 'px';
  };
  function layout() {
    U = pixelUnit();
    root.style.setProperty('--u', U + 'px');
    const canvas = $('#paper');
    const lw = Math.floor(innerWidth / U), lh = Math.floor(innerHeight / U);
    canvas.style.width = lw * U + 'px';
    canvas.style.height = lh * U + 'px';
    const { pw, ph } = drawPaper(canvas, lw, lh, theme, 'settings-sheet');
    place($('#drag'), 0, 0, pw, TOP + 13);
    place($('#tools'), pw - 4 - 9, TOP + 3);
    place($('#head'), 7, TOP + 5);
    // вміст і смуга прокрутки — під смугою з хрестиком, щоб нічого не накладалось
    place($('#content'), 7, TOP + 16, pw - 12, ph - 16 - 13);
  }

  // ---------- кольори ----------
  for (const [key, t] of Object.entries(THEMES)) {
    const b = document.createElement('button');
    b.className = 'swatch';
    b.title = t.name;
    b.dataset.key = key;
    b.style.backgroundImage = `url(${swatchSprite(t)})`;
    b.addEventListener('click', () => set({ defaultColor: key }));
    $('#colors').appendChild(b);
  }

  // ---------- перемикачі ----------
  document.querySelectorAll('.opts[data-key] .opt').forEach((b) =>
    b.addEventListener('click', () => set({ [b.parentElement.dataset.key]: b.dataset.value }))
  );
  document.querySelectorAll('.seg[data-key] .pbtn').forEach((b) =>
    b.addEventListener('click', () => set({ [b.parentElement.dataset.key]: b.dataset.value }))
  );
  $('#autostart').addEventListener('click', () => set({ autostart: !s.autostart }));
  $('#trash-game').addEventListener('click', () => set({ trashGame: !s.trashGame }));

  // ---------- друзі ----------
  function renderFriends() {
    const box = $('#friends');
    box.textContent = '';
    for (const f of s.friends || []) {
      const row = document.createElement('div');
      row.className = 'friend' + (f.online ? ' online' : '');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.title = f.online ? 'онлайн' : 'офлайн';
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = f.name;
      const copy = document.createElement('button');
      copy.textContent = 'код';
      copy.title = 'Скопіювати код друга ще раз';
      copy.addEventListener('click', () => {
        api.copyFriend(f.id);
        friendMsg('ok', 'Код скопійовано: ' + f.code);
      });
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = 'Прибрати друга';
      del.addEventListener('click', () => {
        if (del.dataset.sure) api.removeFriend(f.id);
        else { del.dataset.sure = '1'; del.textContent = 'точно?'; }
      });
      row.append(dot, nm, copy, del);
      box.appendChild(row);
    }
  }
  function friendMsg(kind, text) {
    $('#friend-msg').className = 'msg ' + kind;
    $('#friend-msg').textContent = text;
  }
  $('#friend-new').addEventListener('click', async () => {
    const code = await api.createFriend();
    friendMsg('ok', `Код скопійовано: ${code} — надішли його другу. Він вводить його в поле «Код від друга».`);
  });
  const tb = () => s.toolbar || { hover: false, hide: [] };
  document.querySelectorAll('#tools-opts .opt').forEach((b) =>
    b.addEventListener('click', () => {
      const hide = new Set(tb().hide);
      hide.has(b.dataset.tool) ? hide.delete(b.dataset.tool) : hide.add(b.dataset.tool);
      set({ toolbar: { ...tb(), hide: [...hide] } });
    })
  );
  $('#tools-hover').addEventListener('click', () => set({ toolbar: { ...tb(), hover: !tb().hover } }));

  let nameTimer;
  $('#name').addEventListener('input', (e) => {
    clearTimeout(nameTimer);
    nameTimer = setTimeout(() => set({ name: e.target.value }, false), 400);
  });

  function set(patch, rerender = true) {
    s = { ...s, ...patch };
    api.set(patch);
    if (rerender) render();
  }

  function render() {
    document.querySelectorAll('.opts[data-key="layer"] .opt').forEach((b) => {
      b.classList.toggle('on', b.dataset.value === s.layer);
      if (b.dataset.value === 'desktop' && !s.canDesktop) b.disabled = true;
    });
    $('#autostart').classList.toggle('on', s.autostart);
    document.querySelectorAll('#tools-opts .opt').forEach((b) => b.classList.toggle('on', !tb().hide.includes(b.dataset.tool)));
    $('#tools-hover').classList.toggle('on', !!tb().hover);
    document.querySelectorAll('.seg[data-key="fontSize"] .pbtn').forEach((b) =>
      b.classList.toggle('on', b.dataset.value === s.fontSize)
    );
    for (const b of $('#colors').children) b.setAttribute('aria-pressed', String(b.dataset.key === s.defaultColor));
    if (document.activeElement !== $('#name')) $('#name').value = s.name || '';
    $('#score').textContent = s.score;
    $('#trash-game').classList.toggle('on', !!s.trashGame);
    document.querySelectorAll('.opts[data-key="checks"] .opt').forEach((b) => b.classList.toggle('on', b.dataset.value === s.checks));
    renderFriends();
  }

  // ---------- приєднання за кодом ----------
  async function join() {
    const msg = $('#join-msg');
    const code = $('#code').value;
    if (!code.trim()) {
      msg.className = 'msg err';
      msg.textContent = 'Встав код, який надіслав друг.';
      return;
    }
    const res = await api.join(code);
    if (res.ok) {
      msg.className = 'msg ok';
      msg.textContent = res.friend
        ? res.already ? 'Цей друг уже в списку.' : 'Друга додано! Тепер діліться стікерами кнопкою «Поділитися з …».'
        : res.already ? 'Цей стікер у тебе вже є.' : 'Готово! Стікер з’явиться, щойно друг буде онлайн.';
      $('#code').value = '';
    } else {
      msg.className = 'msg err';
      msg.textContent = res.error;
    }
  }
  $('#join').addEventListener('click', join);
  $('#code').addEventListener('keydown', (e) => e.key === 'Enter' && join());

  function focusField(f) {
    if (f === 'code') {
      $('#code').scrollIntoView({ block: 'center' });
      $('#code').focus();
    }
  }

  // ---------- оновлення ----------
  const UPD = {
    dev: 'Режим розробки — оновлення працюють лише у встановленій програмі.',
    idle: 'Ще не перевіряли.',
    checking: 'Перевіряю, чи є нова версія…',
    latest: 'У тебе найновіша версія.',
    downloading: 'Качаю нову версію',
    ready: 'Нова версія готова!',
    error: 'Не вдалося перевірити оновлення',
  };
  function renderUpdate(u) {
    if (!u) return;
    let text = `Версія ${u.current}. ${UPD[u.status] || ''}`;
    if (u.status === 'downloading') text += ` ${u.version}… ${u.progress}%`;
    if (u.status === 'ready') text += ` (${u.version})`;
    if (u.status === 'error' && u.error) text += `: ${u.error}`;
    $('#upd-text').textContent = text;
    $('#upd-text').className = 'msg' + (u.status === 'error' ? ' err' : u.status === 'ready' ? ' ok' : '');
    $('#upd-fill').style.width = (u.progress || 0) + '%';
    $('.upd-bar').classList.toggle('on', u.status === 'downloading');
    const btn = $('#upd-btn');
    btn.textContent = u.status === 'ready' ? 'Перезапустити й оновити' : 'Перевірити';
    btn.disabled = u.status === 'dev' || u.status === 'checking' || u.status === 'downloading';
    btn.dataset.action = u.status === 'ready' ? 'install' : 'check';
  }
  $('#upd-btn').addEventListener('click', (e) =>
    e.currentTarget.dataset.action === 'install' ? api.installUpdate() : api.checkUpdate()
  );
  renderUpdate(s.update);
  api.onUpdate(renderUpdate);

  api.onData((d) => {
    s = d;
    render();
  });
  api.onFocus(focusField);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && api.close());

  window.addEventListener('resize', layout);
  layout();
  render();
  document.fonts.ready.then(layout);
  focusField(focus);
})();
