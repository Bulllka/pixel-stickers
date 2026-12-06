const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen, clipboard } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const iconArt = require('./icon-art');
const model = require('./model');
const zorder = require('./zorder');
const { P2P, newCode, newFriendCode, parseCode, normalizeCode, prettyCode, topicHex } = require('./p2p');
const updater = require('./updater');

const DEFAULT_SIZE = { width: 270, height: 300 };
const MIN_SIZE = { width: 180, height: 150 };
const LOGIN_ITEM_NAME = 'PixelStickers';
const FONT_SIZES = ['s', 'm', 'l'];

// ---------- сховище ----------

const DEFAULT_SETTINGS = {
  autostart: null,
  layer: 'top',
  fontSize: 'm',
  defaultColor: 'parchment',
  name: '',
  score: 0,
  toolbar: { hover: false, hide: [] },
  checks: 'always', // always | hover | never
  trashGame: true,
};
const CHECK_MODES = ['always', 'hover', 'never'];
const TOOL_KEYS = ['new', 'color', 'share', 'settings', 'del'];

let store = { version: 2, settings: { ...DEFAULT_SETTINGS }, stickers: [] };
const storeFile = () => path.join(app.getPath('userData'), 'stickers.json');

function loadStore() {
  try {
    const data = JSON.parse(fs.readFileSync(storeFile(), 'utf8'));
    if (Array.isArray(data.stickers)) {
      store = { ...store, ...data, version: 2, settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) } };
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      try { fs.copyFileSync(storeFile(), storeFile() + '.broken-' + Date.now()); } catch {}
    }
  }
  store.stickers.forEach(model.normalizeSticker);
  if (!Array.isArray(store.friends)) store.friends = [];
  if (!Array.isArray(store.mail)) store.mail = [];
  if (!Array.isArray(store.ignored)) store.ignored = [];
  const tb = store.settings.toolbar;
  if (!tb || typeof tb !== 'object' || !Array.isArray(tb.hide)) store.settings.toolbar = { hover: false, hide: [] };
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const file = storeFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(file + '.tmp', file);
}

const findSticker = (id) => store.stickers.find((s) => s.id === id);
const stickerByTopic = (hex) => store.stickers.find((s) => s.shared && topicHex(s.shared.code) === hex);

// ---------- мережа ----------

const p2p = new P2P();
const broadcastTimers = new Map();

function broadcastSoon(s) {
  if (!s.shared) return;
  const hex = topicHex(s.shared.code);
  clearTimeout(broadcastTimers.get(hex));
  broadcastTimers.set(hex, setTimeout(() => p2p.broadcast(hex, model.exportState(s)), 150));
}

p2p.on('authed', (hex, peer) => {
  const s = stickerByTopic(hex);
  if (s) p2p.sendTo(peer, hex, model.exportState(s));
  // друг з'явився онлайн — надсилаємо йому всі стікери, якими з ним поділились
  const f = friendByTopic(hex);
  if (f) {
    for (const st of store.stickers) {
      if (st.shared && (st.shared.with || []).includes(f.code)) p2p.sendMsg(peer, hex, inviteFor(st));
    }
  }
});
p2p.on('msg', (hex, msg) => {
  const f = friendByTopic(hex);
  if (!f || msg.kind !== 'invite') return;
  const code = normalizeCode(msg.code);
  if (!code) return;
  if (store.stickers.some((s) => s.shared && s.shared.code === code)) return;
  if (store.ignored.includes(code) || store.mail.some((m) => m.code === code)) return;
  store.mail.push({
    code,
    from: String(msg.from || '').trim().slice(0, 24) || f.name || 'Друг',
    color: model.COLORS.includes(msg.color) ? msg.color : 'parchment',
    at: Date.now(),
  });
  if (store.mail.length > 50) store.mail = store.mail.slice(-50);
  save();
  showMail();
  buildTrayMenu();
});
p2p.on('state', (hex, state) => {
  const s = stickerByTopic(hex);
  if (!s || !model.mergeRemote(s, state)) return;
  save();
  sendToSticker(s.id, 'sticker:data', viewOf(s));
});
p2p.on('peers', (hex) => {
  const s = stickerByTopic(hex);
  if (s) sendToSticker(s.id, 'sticker:share', shareInfo(s));
  const f = friendByTopic(hex);
  if (f) {
    const names = p2p.peerNames(hex);
    if (names[0] && f.name !== names[0]) {
      f.name = names[0];
      save();
    }
    refreshFriendsUI();
  }
});

// ---------- друзі й пошта ----------
// store.friends: [{ code, name, mine, addedAt }] — канал дружби відкривається кодом один раз;
// store.mail: запрошення від друзів, які ще не відкриті; store.ignored: викинуті спільні стікери.

const friendByTopic = (hex) => store.friends.find((f) => topicHex(f.code) === hex);
const friendIdOf = (code) => topicHex(code).slice(0, 16);

function friendsView() {
  return store.friends.map((f) => {
    const online = p2p.peerNames(topicHex(f.code));
    return {
      id: friendIdOf(f.code),
      name: online[0] || f.name || (f.mine ? 'Чекаю, поки друг введе код…' : 'Друг'),
      online: online.length > 0,
      waiting: !!f.mine && !f.name && !online.length,
      code: prettyCode(f.code),
    };
  });
}

function refreshFriendsUI() {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('settings:data', settingsView());
  for (const s of store.stickers) sendToSticker(s.id, 'sticker:share', shareInfo(s));
}

function addFriend(code, mine = false) {
  if (store.friends.some((f) => f.code === code)) return false;
  store.friends.push({ code, name: mine ? '' : 'Друг', mine, addedAt: Date.now() });
  p2p.join(code);
  save();
  refreshFriendsUI();
  return true;
}

function removeFriend(id) {
  const f = store.friends.find((x) => friendIdOf(x.code) === id);
  if (!f) return;
  p2p.leave(topicHex(f.code));
  store.friends = store.friends.filter((x) => x !== f);
  for (const s of store.stickers) if (s.shared && s.shared.with) s.shared.with = s.shared.with.filter((c) => c !== f.code);
  save();
  refreshFriendsUI();
}

const inviteFor = (s) => ({ kind: 'invite', code: s.shared.code, color: s.color, from: store.settings.name || '' });

function ensureShared(s) {
  if (s.shared) return;
  s.shared = { code: newCode(), createdAt: Date.now() };
  if (!s.colorAt) s.colorAt = Date.now(); // друг отримає колір автора
  p2p.join(s.shared.code);
}

function shareWithFriend(s, f) {
  ensureShared(s);
  s.shared.with = [...new Set([...(s.shared.with || []), f.code])];
  save();
  p2p.broadcastMsg(topicHex(f.code), inviteFor(s));
}

function shareInfo(s) {
  const with_ = new Set(((s.shared && s.shared.with) || []).map(friendIdOf));
  const friends = friendsView().map((f) => ({ id: f.id, name: f.name, online: f.online, waiting: f.waiting, sharedWith: with_.has(f.id) }));
  if (!s.shared) return { shared: false, friends };
  return { shared: true, code: prettyCode(s.shared.code), peers: p2p.peerNames(topicHex(s.shared.code)), friends };
}

let mailWin = null;
const mailView = () => ({
  count: store.mail.length,
  from: [...new Set(store.mail.map((m) => m.from))].join(', '),
  colors: store.mail.map((m) => m.color),
});

function showMail() {
  if (!store.mail.length) {
    if (mailWin && !mailWin.isDestroyed()) mailWin.close();
    return;
  }
  if (mailWin && !mailWin.isDestroyed()) {
    mailWin.webContents.send('mail:data', mailView());
    mailWin.showInactive();
    return;
  }
  const wa = screen.getPrimaryDisplay().workArea;
  const w = 260, h = 230;
  mailWin = new BrowserWindow({
    x: wa.x + wa.width - w - 12,
    y: wa.y + wa.height - h - 4,
    width: w,
    height: h,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    title: 'Пошта',
    webPreferences: { ...webPrefs(), backgroundThrottling: false },
  });
  mailWin.setAlwaysOnTop(true, 'floating');
  mailWin.loadFile(path.join(__dirname, 'renderer', 'mail.html'));
  mailWin.once('ready-to-show', () => mailWin && !mailWin.isDestroyed() && mailWin.showInactive());
  mailWin.on('closed', () => (mailWin = null));
}

ipcMain.handle('mail:get', () => mailView());
ipcMain.on('mail:open', () => {
  const list = store.mail;
  store.mail = [];
  save();
  const b = mailWin && !mailWin.isDestroyed() ? mailWin.getBounds() : screen.getPrimaryDisplay().workArea;
  list.forEach((m, i) => {
    const s = createSticker(null, {
      color: m.color,
      shared: { code: m.code, joinedAt: Date.now() },
      at: { x: b.x - DEFAULT_SIZE.width + 40 - i * 34, y: b.y - DEFAULT_SIZE.height + 60 - i * 26 },
    });
    p2p.join(m.code);
    sendToSticker(s.id, 'sticker:share', shareInfo(s));
  });
  buildTrayMenu();
  setTimeout(() => mailWin && !mailWin.isDestroyed() && mailWin.close(), 300);
});
ipcMain.on('mail:later', () => mailWin && !mailWin.isDestroyed() && mailWin.hide());

// ---------- вікна стікерів ----------

const windows = new Map(); // stickerId -> BrowserWindow
let settingsWin = null;
let trashWin = null;

function appIcon() {
  const img = nativeImage.createFromBitmap(iconArt.toBGRA(16), { width: 16, height: 16, scaleFactor: 1 });
  for (const [scale, size] of [[1.25, 20], [1.5, 24], [2, 32], [3, 48]]) {
    const rep = nativeImage.createFromBitmap(iconArt.toBGRA(size), { width: size, height: size });
    img.addRepresentation({ scaleFactor: scale, buffer: rep.toPNG() });
  }
  return img;
}

const webPrefs = () => ({
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  spellcheck: false,
});

function sendToSticker(id, channel, data) {
  const win = windows.get(id);
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

function viewOf(s) {
  return { id: s.id, color: s.color, items: model.visibleItems(s) };
}

function intersects(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function placeNew(sticker, from) {
  const wa = screen.getPrimaryDisplay().workArea;
  if (from) {
    sticker.x = from.x + 36;
    sticker.y = from.y + 36;
  } else {
    const n = store.stickers.length % 8;
    sticker.x = wa.x + wa.width - sticker.width - 60 - n * 30;
    sticker.y = wa.y + 60 + n * 30;
  }
  keepOnScreen(sticker);
}

function keepOnScreen(s) {
  const probe = { x: (s.x ?? 0) + 20, y: (s.y ?? 0) + 10, width: Math.max(40, s.width - 40), height: 40 };
  const ok = s.x != null && screen.getAllDisplays().some((d) => intersects(d.workArea, probe));
  if (!ok) {
    const wa = screen.getPrimaryDisplay().workArea;
    s.x = wa.x + Math.round((wa.width - s.width) / 2);
    s.y = wa.y + Math.round((wa.height - s.height) / 3);
  }
}

function openWindow(sticker, { focus = false } = {}) {
  keepOnScreen(sticker);
  const win = new BrowserWindow({
    x: sticker.x,
    y: sticker.y,
    width: sticker.width,
    height: sticker.height,
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: true,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: store.settings.layer === 'top',
    show: false,
    title: 'Pixel Sticker',
    icon: appIcon(),
    webPreferences: webPrefs(),
  });
  win.stickerId = sticker.id;
  windows.set(sticker.id, win);

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    focus ? win.show() : win.showInactive();
    zorder.applyLayer(win, store.settings.layer);
  });

  const syncBounds = () => {
    const s = findSticker(sticker.id);
    if (!s || win.isDestroyed()) return;
    Object.assign(s, win.getBounds());
    save();
  };
  win.on('move', syncBounds);
  win.on('resize', syncBounds);
  win.on('blur', () => {
    if (store.settings.layer === 'desktop') zorder.sendToBottom(win);
  });
  win.on('system-context-menu', (e) => {
    e.preventDefault();
    showStickerMenu(win);
  });
  win.on('closed', () => windows.delete(sticker.id));
  return win;
}

function createSticker(fromWin, extra = {}) {
  const sticker = model.normalizeSticker({
    id: crypto.randomUUID(),
    color: store.settings.defaultColor,
    colorAt: 0,
    ...DEFAULT_SIZE,
    x: null,
    y: null,
    items: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...extra,
  });
  if (sticker.at) {
    sticker.x = sticker.at.x;
    sticker.y = sticker.at.y;
    delete sticker.at;
    keepOnScreen(sticker);
  } else {
    placeNew(sticker, fromWin && !fromWin.isDestroyed() ? fromWin.getBounds() : null);
  }
  store.stickers.push(sticker);
  save();
  openWindow(sticker, { focus: true });
  return sticker;
}

function forgetSticker(id) {
  const s = findSticker(id);
  if (s && s.shared) {
    p2p.leave(topicHex(s.shared.code));
    if (!store.ignored.includes(s.shared.code)) store.ignored = [...store.ignored, s.shared.code].slice(-300);
  }
  store.stickers = store.stickers.filter((x) => x.id !== id);
  save();
}

function showAll() {
  if (!store.stickers.length) return createSticker();
  for (const win of windows.values()) {
    win.showInactive();
    zorder.applyLayer(win, store.settings.layer);
  }
}
function hideAll() {
  for (const win of windows.values()) win.hide();
}

// ---------- викидання в кошик (міні-гра) ----------

let trashPayload = null;

async function throwAway(win) {
  const id = win.stickerId;
  const s = findSticker(id);
  if (!s) return;
  const bounds = win.getBounds();
  let img = null;
  try { img = (await win.webContents.capturePage()).toDataURL(); } catch {}

  forgetSticker(id);
  const simple = !store.settings.trashGame;
  // з грою — вікно на весь екран; без гри — лише навколо стікера, щоб нічого не перекривати
  const M = 40;
  const area = simple
    ? { x: bounds.x - M, y: bounds.y - M, width: bounds.width + 2 * M, height: bounds.height + 2 * M }
    : screen.getDisplayMatching(bounds).workArea;

  if (trashWin && !trashWin.isDestroyed()) trashWin.destroy();
  trashPayload = {
    img,
    simple,
    color: s.color,
    rect: { x: bounds.x - area.x, y: bounds.y - area.y, width: bounds.width, height: bounds.height },
    score: store.settings.score,
    stickerId: id,
  };
  trashWin = new BrowserWindow({
    ...area,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: { ...webPrefs(), backgroundThrottling: false },
  });
  trashWin.setAlwaysOnTop(true, 'screen-saver');
  trashWin.loadFile(path.join(__dirname, 'renderer', 'trash.html'));
  trashWin.once('ready-to-show', () => trashWin && !trashWin.isDestroyed() && trashWin.show());
  trashWin.on('closed', () => (trashWin = null));
}

ipcMain.handle('trash:get', () => trashPayload);
ipcMain.on('trash:ready', () => {
  // ігрове вікно вже намалювало стікер — тепер прибираємо справжній
  const win = trashPayload && windows.get(trashPayload.stickerId);
  if (win && !win.isDestroyed()) win.destroy();
});
ipcMain.on('trash:done', (e, points) => {
  const p = Math.max(0, Math.min(200, Math.round(Number(points) || 0)));
  store.settings.score += p;
  save();
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('settings:data', settingsView());
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && !w.isDestroyed()) w.destroy();
});

// ---------- налаштування ----------

function stickerSettings() {
  return { fontSize: store.settings.fontSize, toolbar: store.settings.toolbar, checks: store.settings.checks };
}

function settingsView() {
  const st = store.settings;
  return {
    layer: st.layer,
    autostart: !!st.autostart,
    fontSize: st.fontSize,
    defaultColor: st.defaultColor,
    name: st.name,
    score: st.score,
    canDesktop: zorder.canDesktop(),
    toolbar: st.toolbar,
    checks: st.checks,
    trashGame: !!st.trashGame,
    friends: friendsView(),
    update: updater.view,
  };
}

function openSettings(focusField) {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    if (focusField) settingsWin.webContents.send('settings:focus', focusField);
    return;
  }
  const wa = screen.getPrimaryDisplay().workArea;
  const width = 372, height = Math.min(620, wa.height - 40);
  settingsWin = new BrowserWindow({
    x: wa.x + Math.round((wa.width - width) / 2),
    y: wa.y + Math.round((wa.height - height) / 2),
    width,
    height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: false,
    alwaysOnTop: true,
    show: false,
    title: 'Pixel Stickers — налаштування',
    icon: appIcon(),
    webPreferences: webPrefs(),
  });
  settingsWin.focusField = focusField;
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => (settingsWin = null));
}

ipcMain.handle('settings:get', (e) => ({
  settings: settingsView(),
  focus: BrowserWindow.fromWebContents(e.sender)?.focusField || null,
}));

ipcMain.on('settings:set', (e, patch) => {
  if (!patch || typeof patch !== 'object') return;
  const st = store.settings;
  if (zorder.LAYERS.includes(patch.layer)) {
    st.layer = patch.layer;
    for (const win of windows.values()) zorder.applyLayer(win, st.layer);
  }
  if (typeof patch.autostart === 'boolean') {
    st.autostart = patch.autostart;
    applyAutostart(st.autostart);
    buildTrayMenu();
  }
  if (FONT_SIZES.includes(patch.fontSize)) st.fontSize = patch.fontSize;
  if (patch.toolbar && typeof patch.toolbar === 'object') {
    st.toolbar = {
      hover: !!patch.toolbar.hover,
      hide: (Array.isArray(patch.toolbar.hide) ? patch.toolbar.hide : []).filter((k) => TOOL_KEYS.includes(k)),
    };
  }
  if (CHECK_MODES.includes(patch.checks)) st.checks = patch.checks;
  if (typeof patch.trashGame === 'boolean') st.trashGame = patch.trashGame;
  if (patch.fontSize || patch.toolbar || patch.checks) {
    for (const win of windows.values()) win.webContents.send('sticker:settings', stickerSettings());
  }
  if (model.COLORS.includes(patch.defaultColor)) st.defaultColor = patch.defaultColor;
  if (typeof patch.name === 'string') {
    st.name = patch.name.trim().slice(0, 24);
    p2p.setName(st.name);
  }
  save();
});

ipcMain.on('settings:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());

// ---------- оновлення ----------

ipcMain.on('update:check', () => updater.check());
ipcMain.on('update:install', () => updater.install());
updater.on('change', (view) => {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('settings:update', view);
  buildTrayMenu();
});

ipcMain.handle('share:join', (e, input) => {
  const parsed = parseCode(input);
  if (!parsed) return { ok: false, error: 'Код не схожий на справжній — перевір, чи скопійовано повністю.' };
  if (parsed.kind === 'friend') {
    const added = addFriend(parsed.code);
    return { ok: true, friend: true, already: !added };
  }
  const code = parsed.code;
  store.ignored = store.ignored.filter((c) => c !== code);
  const existing = store.stickers.find((s) => s.shared && s.shared.code === code);
  if (existing) {
    const win = windows.get(existing.id);
    if (win) { win.show(); win.focus(); }
    return { ok: true, already: true };
  }
  const s = createSticker(null, { shared: { code, joinedAt: Date.now() } });
  p2p.join(code);
  sendToSticker(s.id, 'sticker:share', shareInfo(s));
  return { ok: true };
});

// ---------- IPC стікера ----------

const stickerIdOf = (e) => BrowserWindow.fromWebContents(e.sender)?.stickerId;

ipcMain.handle('sticker:get', (e) => {
  const s = findSticker(stickerIdOf(e));
  if (!s) return null;
  return { ...viewOf(s), share: shareInfo(s), settings: stickerSettings() };
});

ipcMain.on('sticker:update', (e, patch) => {
  const s = findSticker(stickerIdOf(e));
  if (!s || !patch || typeof patch !== 'object') return;
  let changed = false;
  if (Array.isArray(patch.items)) changed = model.applyLocal(s, patch.items) || changed;
  if (typeof patch.color === 'string') changed = model.setColor(s, patch.color) || changed;
  if (!changed) return;
  save();
  broadcastSoon(s);
});

ipcMain.on('sticker:new', (e) => createSticker(BrowserWindow.fromWebContents(e.sender)));

ipcMain.on('sticker:delete', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win && win.stickerId) throwAway(win);
});

ipcMain.on('sticker:resize', (e, w, h) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win) return;
  const b = win.getBounds();
  win.setBounds({
    x: b.x,
    y: b.y,
    width: Math.max(MIN_SIZE.width, Math.round(Number(w) || b.width)),
    height: Math.max(MIN_SIZE.height, Math.round(Number(h) || b.height)),
  });
});

ipcMain.handle('share:start', (e) => {
  const s = findSticker(stickerIdOf(e));
  if (!s) return { shared: false };
  if (!s.shared) {
    s.shared = { code: newCode(), createdAt: Date.now() };
    if (!s.colorAt) s.colorAt = Date.now(); // друг, що приєднається, отримає колір автора
    save();
    p2p.join(s.shared.code);
  }
  return shareInfo(s);
});

ipcMain.handle('share:friend', (e, id) => {
  const s = findSticker(stickerIdOf(e));
  const f = store.friends.find((x) => friendIdOf(x.code) === id);
  if (!s || !f) return shareInfo(s || {});
  shareWithFriend(s, f);
  return shareInfo(s);
});

ipcMain.handle('friend:create', () => {
  const code = newFriendCode();
  addFriend(code, true);
  clipboard.writeText(prettyCode(code));
  return prettyCode(code);
});
ipcMain.on('friend:remove', (e, id) => removeFriend(String(id)));
ipcMain.on('friend:copy', (e, id) => {
  const f = store.friends.find((x) => friendIdOf(x.code) === id);
  if (f) clipboard.writeText(prettyCode(f.code));
});

ipcMain.handle('share:stop', (e) => {
  const s = findSticker(stickerIdOf(e));
  if (!s || !s.shared) return { shared: false };
  p2p.leave(topicHex(s.shared.code));
  delete s.shared;
  model.normalizeSticker(s); // прибирає «надгробки»
  save();
  return shareInfo(s);
});

ipcMain.on('share:copy', (e) => {
  const s = findSticker(stickerIdOf(e));
  if (s && s.shared) clipboard.writeText(prettyCode(s.shared.code));
});

ipcMain.on('settings:open', (e, field) => openSettings(typeof field === 'string' ? field : null));

const COLOR_NAMES = { parchment: 'Пергамент', butter: 'Масло', peach: 'Персик', rose: 'Троянда', mint: "М'ята", sky: 'Небо' };

function showStickerMenu(win, info = {}) {
  const s = findSticker(win.stickerId);
  if (!s) return;
  const act = (a) => () => !win.isDestroyed() && win.webContents.send('sticker:action', a);
  const tpl = [];
  if (info.inText) {
    tpl.push(
      { label: 'Вирізати', role: 'cut', enabled: !!info.hasSelection },
      { label: 'Копіювати', role: 'copy', enabled: !!info.hasSelection },
      { label: 'Вставити', role: 'paste' },
      {
        label: 'Формат',
        submenu: [
          { label: 'Жирний', accelerator: 'CmdOrCtrl+B', click: act({ type: 'fmt', value: 'b' }) },
          { label: 'Курсив', accelerator: 'CmdOrCtrl+I', click: act({ type: 'fmt', value: 'i' }) },
          { label: 'Підкреслений', accelerator: 'CmdOrCtrl+U', click: act({ type: 'fmt', value: 'u' }) },
          { type: 'separator' },
          { label: 'Прибрати форматування', click: act({ type: 'fmt', value: 'clear' }) },
        ],
      },
      { type: 'separator' }
    );
  }
  tpl.push(
    { label: 'Новий стікер', click: () => createSticker(win) },
    {
      label: 'Колір',
      submenu: model.COLORS.map((c) => ({ label: COLOR_NAMES[c], type: 'radio', checked: s.color === c, click: act({ type: 'color', value: c }) })),
    },
    { label: s.shared ? 'Спільний стікер…' : 'Поділитися з другом…', click: act({ type: 'share' }) },
    { label: 'Налаштування…', click: () => openSettings() },
    { type: 'separator' },
    { label: 'Викинути стікер…', click: act({ type: 'delete' }) }
  );
  Menu.buildFromTemplate(tpl).popup({ window: win });
}

ipcMain.on('sticker:menu', (e, info) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win && win.stickerId) showStickerMenu(win, info && typeof info === 'object' ? info : {});
});

// ---------- автозапуск ----------

function applyAutostart(on) {
  app.setLoginItemSettings({
    openAtLogin: on,
    name: LOGIN_ITEM_NAME,
    path: process.execPath,
    args: app.isPackaged ? [] : [path.resolve(app.getAppPath())],
  });
}

// ---------- трей ----------

let tray = null;

function buildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Новий стікер', click: () => createSticker() },
      ...(store.mail.length ? [{ label: `✉ Пошта: ${store.mail.length} — відкрити`, click: showMail }] : []),
      { label: 'Друзі й коди…', click: () => openSettings('code') },
      { type: 'separator' },
      { label: 'Показати всі', click: showAll },
      { label: 'Сховати всі', click: hideAll },
      { type: 'separator' },
      { label: 'Налаштування…', click: () => openSettings() },
      updater.state.status === 'ready'
        ? { label: `★ Перезапустити й оновити до ${updater.state.version}`, click: () => updater.install() }
        : { label: `Перевірити оновлення (зараз ${app.getVersion()})`, click: () => updater.check(), enabled: app.isPackaged },
      {
        label: 'Запускати разом з Windows',
        type: 'checkbox',
        checked: !!store.settings.autostart,
        click: (item) => {
          store.settings.autostart = item.checked;
          applyAutostart(item.checked);
          save();
          if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('settings:data', settingsView());
        },
      },
      { type: 'separator' },
      { label: 'Вийти', click: () => app.quit() },
    ])
  );
}

function createTray() {
  tray = new Tray(appIcon());
  tray.setToolTip(`Pixel Stickers ${app.getVersion()}`);
  tray.on('click', () => {
    const anyVisible = [...windows.values()].some((w) => w.isVisible());
    anyVisible ? hideAll() : showAll();
  });
  buildTrayMenu();
}

// ---------- старт ----------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showAll);

  app.whenReady().then(() => {
    app.setAppUserModelId('com.pixelstickers.app');
    loadStore();

    if (store.settings.autostart == null) store.settings.autostart = app.isPackaged;
    if (store.settings.autostart) applyAutostart(true);
    if (!zorder.LAYERS.includes(store.settings.layer)) store.settings.layer = 'top';
    save();

    p2p.setName(store.settings.name);
    updater.init();
    for (const s of store.stickers) if (s.shared) p2p.join(s.shared.code);
    for (const f of store.friends) p2p.join(f.code);
    if (store.mail.length) setTimeout(showMail, 2500);

    createTray();
    if (!store.stickers.length) createSticker();
    else store.stickers.forEach((s) => openWindow(s));
  });

  app.on('window-all-closed', () => {
    // застосунок живе в треї
  });

  let quitting = false;
  updater.on('installing', () => {
    // встановлювач сам закриє програму — без затримки на прощання з друзями
    quitting = true;
    if (saveTimer) saveNow();
  });
  app.on('before-quit', (e) => {
    if (saveTimer) saveNow();
    if (!quitting && p2p.swarm) {
      quitting = true;
      e.preventDefault();
      Promise.race([p2p.destroy(), new Promise((r) => setTimeout(r, 1500))]).finally(() => app.quit());
    }
  });
}

module.exports = { get store() { return store; }, p2p, windows, createSticker };
