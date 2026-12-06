// Модель справ, придатна для синхронізації:
//  - кожна справа має позицію pos (дробове число) замість індексу в масиві;
//  - видалені справи лишаються «надгробками» (deleted: true), щоб видалення теж синхронізувалось;
//  - конфлікти вирішуються за правилом «перемагає новіша зміна» (updatedAt).

const MAX_ITEMS = 1000;
const MAX_TEXT = 2000;
const COLORS = ['parchment', 'butter', 'peach', 'rose', 'mint', 'sky'];

const now = () => Date.now();

function cleanItem(it) {
  if (!it || typeof it.id !== 'string' || it.id.length > 64) return null;
  const pos = Number(it.pos);
  return {
    id: it.id,
    text: String(it.text ?? '').replace(/\n/g, ' ').slice(0, MAX_TEXT),
    done: !!it.done,
    deleted: !!it.deleted,
    pos: Number.isFinite(pos) ? pos : 0,
    updatedAt: Number(it.updatedAt) || 0,
  };
}

// Приводить стікер зі старого формату (без pos) до нового.
function normalizeSticker(s) {
  if (!Array.isArray(s.items)) s.items = [];
  s.items = s.items
    .map((it, i) => cleanItem({ pos: i + 1, ...it }))
    .filter(Boolean);
  if (!COLORS.includes(s.color)) s.color = 'parchment';
  if (typeof s.colorAt !== 'number') s.colorAt = 0;
  if (!s.shared) s.items = s.items.filter((i) => !i.deleted);
  return s;
}

function visibleItems(s) {
  return s.items
    .filter((i) => !i.deleted)
    .sort((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1))
    .map(({ id, text, done }) => ({ id, text, done }));
}

// Застосовує список справ з вікна (у порядку показу). Повертає true, якщо щось змінилось.
function applyLocal(s, incoming) {
  const t = now();
  const byId = new Map(s.items.map((i) => [i.id, i]));
  const list = (Array.isArray(incoming) ? incoming : [])
    .slice(0, MAX_ITEMS)
    .map(cleanItem)
    .filter(Boolean);

  // позиції існуючих справ зберігаємо; нові вставляємо між сусідами
  const pos = list.map((it) => {
    const ex = byId.get(it.id);
    return ex && !ex.deleted ? ex.pos : null;
  });
  let last = -Infinity;
  for (let i = 0; i < pos.length; i++) {
    if (pos[i] == null) continue;
    if (pos[i] <= last) pos[i] = null;
    else last = pos[i];
  }
  for (let i = 0; i < pos.length; ) {
    if (pos[i] != null) { i++; continue; }
    let j = i;
    while (j < pos.length && pos[j] == null) j++;
    const p = i > 0 ? pos[i - 1] : null;
    const q = j < pos.length ? pos[j] : null;
    const k = j - i;
    for (let m = 0; m < k; m++) {
      if (p == null && q == null) pos[i + m] = m + 1;
      else if (q == null) pos[i + m] = p + m + 1;
      else if (p == null) pos[i + m] = q - (k - m);
      else pos[i + m] = p + ((q - p) * (m + 1)) / (k + 1);
    }
    i = j;
  }

  let changed = false;
  const seen = new Set();
  list.forEach((it, idx) => {
    seen.add(it.id);
    const ex = byId.get(it.id);
    if (!ex) {
      s.items.push({ id: it.id, text: it.text, done: it.done, deleted: false, pos: pos[idx], updatedAt: t });
      changed = true;
    } else if (ex.deleted || ex.text !== it.text || ex.done !== it.done || ex.pos !== pos[idx]) {
      Object.assign(ex, { text: it.text, done: it.done, deleted: false, pos: pos[idx], updatedAt: Math.max(t, ex.updatedAt + 1) });
      changed = true;
    }
  });
  for (const ex of s.items) {
    if (!ex.deleted && !seen.has(ex.id)) {
      Object.assign(ex, { deleted: true, text: '', done: false, updatedAt: Math.max(t, ex.updatedAt + 1) });
      changed = true;
    }
  }
  if (!s.shared) s.items = s.items.filter((i) => !i.deleted);
  if (changed) s.updatedAt = t;
  return changed;
}

function setColor(s, color) {
  if (!COLORS.includes(color) || s.color === color) return false;
  s.color = color;
  s.colorAt = Math.max(now(), (s.colorAt || 0) + 1);
  return true;
}

const key = (i) => JSON.stringify([i.deleted, i.done, i.text, i.pos]);
const newer = (a, b) => a.updatedAt > b.updatedAt || (a.updatedAt === b.updatedAt && key(a) > key(b));

// Зливає стан від друга. Повертає true, якщо щось змінилось.
function mergeRemote(s, remote) {
  if (!remote || typeof remote !== 'object') return false;
  let changed = false;
  const byId = new Map(s.items.map((i) => [i.id, i]));
  const items = Array.isArray(remote.items) ? remote.items.slice(0, MAX_ITEMS * 2) : [];
  for (const raw of items) {
    const r = cleanItem(raw);
    if (!r) continue;
    const ex = byId.get(r.id);
    if (!ex) {
      if (s.items.length >= MAX_ITEMS * 2) continue;
      s.items.push(r);
      byId.set(r.id, r);
      changed = true;
    } else if (newer(r, ex)) {
      Object.assign(ex, r);
      changed = true;
    }
  }
  const colorAt = Number(remote.colorAt) || 0;
  if (COLORS.includes(remote.color) && colorAt > (s.colorAt || 0)) {
    s.color = remote.color;
    s.colorAt = colorAt;
    changed = true;
  }
  if (changed) s.updatedAt = now();
  return changed;
}

const exportState = (s) => ({ items: s.items, color: s.color, colorAt: s.colorAt || 0 });

module.exports = { COLORS, normalizeSticker, visibleItems, applyLocal, setColor, mergeRemote, exportState };
