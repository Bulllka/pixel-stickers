(async function () {
  const api = window.stickerApi;
  const { TOP, SH, F, THEMES, drawPaper, iconSprites, checkSprites, swatchSprite, pixelUnit } = window.Pixel;

  const data = await api.get();
  if (!data) return;
  const st = { id: data.id, color: THEMES[data.color] ? data.color : 'parchment', items: data.items };
  if (!st.items.length) st.items = [newItem()];
  let share = data.share || { shared: false };

  const $ = (s) => document.querySelector(s);
  const root = document.documentElement;
  const canvas = $('#paper');
  const list = $('#list');
  const palette = $('#palette');
  const sharebox = $('#sharebox');
  const confirmBox = $('#confirm');

  function uid() {
    return (crypto.randomUUID && crypto.randomUUID()) || Date.now().toString(36) + Math.random().toString(36).slice(2);
  }
  function newItem(text = '') {
    return { id: uid(), text, done: false };
  }
  // Порожні рядки не зберігаємо й не надсилаємо другу — вони живуть лише у вікні.
  function save() {
    api.update({ items: st.items.filter((it) => it.text.trim() !== '' || it.done) });
  }

  // ---------- спрайти ----------

  const icons = iconSprites();
  $('#btn-new').style.backgroundImage = `url(${icons.plus})`;
  $('#btn-color').style.backgroundImage = `url(${icons.drop})`;
  $('#btn-del').style.backgroundImage = `url(${icons.cross})`;
  $('#btn-settings').style.backgroundImage = `url(${icons.gear})`;
  $('#btn-settings').addEventListener('click', () => api.openSettings());
  const cb = checkSprites();
  root.style.setProperty('--cb-off', `url(${cb.off})`);
  root.style.setProperty('--cb-on', `url(${cb.on})`);

  const FONT_PX = { s: 15, m: 18, l: 22 };
  function applySettings(s) {
    if (s && FONT_PX[s.fontSize]) root.style.setProperty('--fs', FONT_PX[s.fontSize] + 'px');
  }
  applySettings(data.settings);

  // ---------- розкладка та малювання ----------

  let U = 3;
  let PW = 0;
  function place(el, x, y, w, h) {
    el.style.left = x * U + 'px';
    el.style.top = y * U + 'px';
    if (w != null) el.style.width = w * U + 'px';
    if (h != null) el.style.height = h * U + 'px';
  }

  function applyTheme() {
    const t = THEMES[st.color];
    for (const k of ['light', 'base', 'shade', 'deep']) root.style.setProperty('--' + k, t[k]);
  }

  function layout() {
    U = pixelUnit();
    root.style.setProperty('--u', U + 'px');
    const lw = Math.floor(innerWidth / U);
    const lh = Math.floor(innerHeight / U);
    canvas.style.width = lw * U + 'px';
    canvas.style.height = lh * U + 'px';
    const { pw, ph } = drawPaper(canvas, lw, lh, THEMES[st.color], st.id);
    PW = pw;

    const toolsW = 5 * 9 + 4;
    place($('#drag'), 0, 0, pw, TOP + 13);
    place($('#tools'), pw - 4 - toolsW, TOP + 3);
    place(palette, Math.max(2, pw - 4 - 72), TOP + 13);
    place(sharebox, 4, TOP + 13, pw - 8);
    place(list, 5, TOP + 14, pw - 9, ph - 14 - 4);
    place($('#grip'), pw - F - 1, TOP + ph - F - 1, F + 1, F + 1);
    place(confirmBox, 0, TOP, pw, ph);
  }

  // ---------- робота з текстом ----------

  function caretOffset(el) {
    const sel = getSelection();
    if (!sel.rangeCount) return 0;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.startContainer)) return 0;
    const pre = r.cloneRange();
    pre.selectNodeContents(el);
    pre.setEnd(r.startContainer, r.startOffset);
    return pre.toString().length;
  }
  function selectionCollapsed() {
    const sel = getSelection();
    return sel.rangeCount && sel.getRangeAt(0).collapsed;
  }
  function setCaret(el, off) {
    el.focus();
    el.normalize();
    const r = document.createRange();
    const tn = el.firstChild;
    if (tn && tn.nodeType === Node.TEXT_NODE) r.setStart(tn, Math.max(0, Math.min(off, tn.textContent.length)));
    else r.setStart(el, 0);
    r.collapse(true);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  const textEl = (id) => list.querySelector(`.row[data-id="${CSS.escape(id)}"] .text`);
  const indexOf = (it) => st.items.indexOf(it);

  function focusItem(id, off = Infinity) {
    const el = textEl(id);
    if (el) {
      setCaret(el, off);
      el.scrollIntoView({ block: 'nearest' });
    }
  }

  function renderItems(focusId, caret) {
    const scroll = list.scrollTop;
    list.textContent = '';
    for (const it of st.items) list.appendChild(rowEl(it));
    list.scrollTop = scroll;
    if (focusId) focusItem(focusId, caret);
  }

  function rowEl(it) {
    const row = document.createElement('div');
    row.className = 'row' + (it.done ? ' done' : '');
    row.dataset.id = it.id;

    const check = document.createElement('button');
    check.className = 'check';
    check.title = it.done ? 'Повернути в роботу' : 'Зроблено!';
    check.addEventListener('mousedown', (e) => e.preventDefault());
    check.addEventListener('click', () => {
      it.done = !it.done;
      row.classList.toggle('done', it.done);
      check.title = it.done ? 'Повернути в роботу' : 'Зроблено!';
      row.classList.remove('pop');
      void row.offsetWidth;
      if (it.done) row.classList.add('pop');
      save();
    });

    const tx = document.createElement('div');
    tx.className = 'text';
    tx.contentEditable = 'plaintext-only';
    tx.spellcheck = false;
    tx.dataset.ph = 'нова справа…';
    tx.textContent = it.text;

    tx.addEventListener('input', () => {
      if (tx.textContent === '') tx.textContent = '';
      it.text = tx.textContent.replace(/\n/g, ' ');
      save();
    });
    tx.addEventListener('keydown', (e) => onKey(e, it, tx));
    tx.addEventListener('paste', (e) => onPaste(e, it, tx));
    tx.addEventListener('blur', () => {
      setTimeout(() => {
        if (it.text.trim() !== '' || it.done || st.items.length < 2 || document.activeElement === tx) return;
        if (indexOf(it) === st.items.length - 1 || indexOf(it) < 0) return;
        st.items.splice(indexOf(it), 1);
        row.remove();
        save();
      }, 0);
    });

    row.append(check, tx);
    return row;
  }

  function onKey(e, it, tx) {
    const i = indexOf(it);
    const len = tx.textContent.length;

    if (e.key === 'Enter') {
      e.preventDefault();
      const off = caretOffset(tx);
      const after = it.text.slice(off);
      it.text = it.text.slice(0, off);
      const ni = newItem(after);
      st.items.splice(i + 1, 0, ni);
      renderItems(ni.id, 0);
      save();
    } else if (e.key === 'Backspace' && i > 0 && selectionCollapsed() && caretOffset(tx) === 0) {
      e.preventDefault();
      const prev = st.items[i - 1];
      const join = prev.text.length;
      prev.text += it.text;
      st.items.splice(i, 1);
      renderItems(prev.id, join);
      save();
    } else if (e.key === 'Delete' && i < st.items.length - 1 && selectionCollapsed() && caretOffset(tx) === len) {
      e.preventDefault();
      const next = st.items[i + 1];
      it.text += next.text;
      st.items.splice(i + 1, 1);
      renderItems(it.id, len);
      save();
    } else if (e.key === 'ArrowUp' && i > 0 && caretOffset(tx) === 0) {
      e.preventDefault();
      focusItem(st.items[i - 1].id);
    } else if (e.key === 'ArrowDown' && i < st.items.length - 1 && caretOffset(tx) === len) {
      e.preventDefault();
      focusItem(st.items[i + 1].id, 0);
    } else if (e.key === 'Escape') {
      tx.blur();
    }
  }

  function onPaste(e, it, tx) {
    const text = (e.clipboardData.getData('text/plain') || '').replace(/\r/g, '');
    const lines = text.split('\n');
    e.preventDefault();
    if (lines.length < 2) {
      document.execCommand('insertText', false, text);
      return;
    }
    const off = caretOffset(tx);
    const head = it.text.slice(0, off);
    const tail = it.text.slice(off);
    it.text = head + lines[0];
    const added = lines.slice(1).map((l) => newItem(l));
    added[added.length - 1].text += tail;
    st.items.splice(indexOf(it) + 1, 0, ...added);
    const last = added[added.length - 1];
    renderItems(last.id, last.text.length - tail.length);
    save();
  }

  list.addEventListener('mousedown', (e) => {
    if (e.target !== list) return;
    e.preventDefault();
    const last = st.items[st.items.length - 1];
    if (last && last.text.trim() === '' && !last.done) return focusItem(last.id);
    const ni = newItem();
    st.items.push(ni);
    list.appendChild(rowEl(ni));
    focusItem(ni.id);
  });

  // ---------- оновлення від друга ----------

  api.onData((d) => {
    const active = document.activeElement;
    const focusRow = active && active.classList.contains('text') ? active.closest('.row') : null;
    const focusId = focusRow ? focusRow.dataset.id : null;
    const caret = focusRow ? caretOffset(active) : 0;
    const localDraft = focusId && !d.items.some((i) => i.id === focusId)
      ? st.items.find((i) => i.id === focusId && i.text.trim() === '')
      : null;

    st.items = d.items;
    if (localDraft) st.items.push(localDraft); // незбережений порожній рядок, у якому зараз курсор
    if (!st.items.length) st.items = [newItem()];
    if (THEMES[d.color] && d.color !== st.color) {
      st.color = d.color;
      applyTheme();
      layout();
      markSwatch();
    }
    renderItems(st.items.some((i) => i.id === focusId) ? focusId : null, caret);
  });

  api.onSettings(applySettings);

  // ---------- кнопки ----------

  $('#btn-new').addEventListener('click', () => api.create());

  for (const [key, theme] of Object.entries(THEMES)) {
    const b = document.createElement('button');
    b.className = 'swatch';
    b.title = theme.name;
    b.dataset.key = key;
    b.style.backgroundImage = `url(${swatchSprite(theme)})`;
    b.addEventListener('click', () => {
      st.color = key;
      applyTheme();
      layout();
      markSwatch();
      api.update({ color: key });
    });
    palette.appendChild(b);
  }
  function markSwatch() {
    for (const b of palette.children) b.setAttribute('aria-pressed', String(b.dataset.key === st.color));
  }

  const popups = [palette, sharebox];
  function togglePopup(p) {
    const open = !p.classList.contains('open');
    popups.forEach((x) => x.classList.remove('open'));
    if (open) p.classList.add('open');
  }
  $('#btn-color').addEventListener('click', () => togglePopup(palette));
  $('#btn-share').addEventListener('click', () => togglePopup(sharebox));
  document.addEventListener('mousedown', (e) => {
    for (const p of popups) {
      if (!p.contains(e.target) && !e.target.closest('#tools')) p.classList.remove('open');
    }
  });

  // ---------- спільний стікер ----------

  function renderShare() {
    sharebox.classList.toggle('shared', !!share.shared);
    const btn = $('#btn-share');
    if (!share.shared) {
      btn.style.backgroundImage = `url(${icons.people})`;
      btn.title = 'Зробити спільним з другом';
      return;
    }
    const peers = share.peers || [];
    btn.style.backgroundImage = `url(${peers.length ? icons.peopleOn : icons.peopleWait})`;
    btn.title = peers.length ? 'Спільний · онлайн: ' + peers.join(', ') : 'Спільний · друзі офлайн';
    $('#share-code').textContent = share.code;
    $('#share-peers').textContent = peers.length
      ? 'Онлайн: ' + peers.join(', ')
      : 'Друзі зараз не в мережі. Зміни прийдуть, коли ви обидва будете онлайн.';
  }
  renderShare();
  api.onShare((s) => {
    share = s;
    renderShare();
  });

  $('#share-on').addEventListener('click', async () => {
    share = await api.share();
    renderShare();
  });
  $('#share-stop').addEventListener('click', async () => {
    share = await api.unshare();
    renderShare();
  });
  $('#share-copy').addEventListener('click', () => {
    api.copyCode();
    const b = $('#share-copy');
    b.textContent = 'Скопійовано!';
    setTimeout(() => (b.textContent = 'Копіювати'), 1200);
  });
  $('#share-join').addEventListener('click', (e) => {
    e.preventDefault();
    sharebox.classList.remove('open');
    api.openSettings('code');
  });

  // ---------- викинути ----------

  $('#btn-del').addEventListener('click', () => {
    popups.forEach((x) => x.classList.remove('open'));
    $('#confirm-text').textContent = share.shared ? 'Викинути у себе? У друга лишиться.' : 'Викинути стікер?';
    confirmBox.classList.add('open');
    $('#no').focus();
  });
  $('#no').addEventListener('click', () => confirmBox.classList.remove('open'));
  $('#yes').addEventListener('click', () => {
    // спершу ховаємо діалог і курсор, щоб у «знімок» для анімації потрапив лише папірець
    confirmBox.classList.remove('open');
    document.activeElement && document.activeElement.blur();
    setTimeout(() => api.remove(), 60);
  });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && (e.key === 'n' || e.key === 'т' || e.code === 'KeyN')) {
      e.preventDefault();
      api.create();
    }
    if (e.key === 'Escape') {
      popups.forEach((x) => x.classList.remove('open'));
      confirmBox.classList.remove('open');
    }
  });

  // ---------- зміна розміру за загнутий кут ----------

  const grip = $('#grip');
  let drag = null;
  let pending = null;
  grip.addEventListener('pointerdown', (e) => {
    grip.setPointerCapture(e.pointerId);
    drag = { sx: e.screenX, sy: e.screenY, w: innerWidth, h: innerHeight };
  });
  grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const w = drag.w + (e.screenX - drag.sx);
    const h = drag.h + (e.screenY - drag.sy);
    if (!pending) {
      requestAnimationFrame(() => {
        api.resize(pending.w, pending.h);
        pending = null;
      });
    }
    pending = { w, h };
  });
  const endDrag = () => (drag = null);
  grip.addEventListener('pointerup', endDrag);
  grip.addEventListener('pointercancel', endDrag);

  window.addEventListener('resize', layout);

  // ---------- старт ----------

  applyTheme();
  markSwatch();
  layout();
  renderItems();
  document.fonts.ready.then(layout);

  if (st.items.length === 1 && st.items[0].text === '') focusItem(st.items[0].id);
})();
