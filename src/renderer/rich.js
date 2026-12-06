// Міні-редактор: форматування всередині справи.
// Справа зберігає звичайний text і (якщо є форматування) rich — список шматків
// [{ t: 'текст', b, i, u, c: 'red', h: 'yellow' }], склеєні t дають рівно text.
(function () {
  const INKS = { red: '#b8432f', blue: '#2f5f9e', green: '#3f7a2c', purple: '#7a3f8a' };
  const MARKS = { yellow: 'rgba(255, 210, 80, 0.75)', pink: 'rgba(240, 130, 150, 0.55)', green: 'rgba(130, 200, 100, 0.55)' };
  const KEYS = ['b', 'i', 'u', 'c', 'h'];

  const styleOf = (r) => {
    const s = {};
    for (const k of KEYS) if (r[k]) s[k] = r[k];
    return s;
  };
  const sameStyle = (a, b) => KEYS.every((k) => (a[k] || null) === (b[k] || null));

  // Склеює сусідні шматки з однаковим стилем; якщо форматування немає — null.
  function norm(runs) {
    const out = [];
    for (const r of runs) {
      if (!r || !r.t) continue;
      const last = out[out.length - 1];
      if (last && sameStyle(last, r)) last.t += r.t;
      else out.push({ t: r.t, ...styleOf(r) });
    }
    return out.some((r) => KEYS.some((k) => r[k])) ? out : null;
  }

  const runsOf = (it) => (it.rich && it.rich.length ? it.rich.map((r) => ({ ...r })) : [{ t: it.text || '' }]);
  const plain = (runs) => runs.map((r) => r.t).join('');

  function slice(runs, s, e = Infinity) {
    const out = [];
    let pos = 0;
    for (const r of runs) {
      const a = pos, b = pos + r.t.length;
      pos = b;
      const from = Math.max(s, a), to = Math.min(e, b);
      if (to > from) out.push({ ...r, t: r.t.slice(from - a, to - a) });
    }
    return out;
  }

  const concat = (...parts) => [].concat(...parts);

  // Чи всі символи в [s, e) мають стиль key (=value)?
  function has(runs, s, e, key, value = true) {
    const part = slice(runs, s, e);
    return part.length > 0 && part.every((r) => (value === true ? !!r[key] : r[key] === value));
  }

  // Ставить/знімає стиль на [s, e). value === null — зняти.
  function apply(runs, s, e, key, value) {
    const mid = slice(runs, s, e).map((r) => {
      const n = { ...r };
      if (key === 'clear') KEYS.forEach((k) => delete n[k]);
      else if (value == null || value === false) delete n[key];
      else n[key] = value;
      return n;
    });
    return concat(slice(runs, 0, s), mid, slice(runs, e));
  }

  // DOM <-> шматки
  function render(el, runs) {
    el.textContent = '';
    for (const r of runs) {
      if (!KEYS.some((k) => r[k])) {
        el.appendChild(document.createTextNode(r.t));
        continue;
      }
      const sp = document.createElement('span');
      if (r.b) sp.classList.add('f-b');
      if (r.i) sp.classList.add('f-i');
      if (r.u) sp.classList.add('f-u');
      if (r.c && INKS[r.c]) sp.dataset.c = r.c;
      if (r.h && MARKS[r.h]) sp.dataset.h = r.h;
      sp.textContent = r.t;
      el.appendChild(sp);
    }
  }

  function read(el) {
    const runs = [];
    const walk = (node, style) => {
      for (const ch of node.childNodes) {
        if (ch.nodeType === Node.TEXT_NODE) {
          if (ch.textContent) runs.push({ t: ch.textContent.replace(/\n/g, ' '), ...style });
        } else if (ch.nodeType === Node.ELEMENT_NODE && ch.tagName !== 'BR') {
          const s = { ...style };
          if (ch.classList.contains('f-b') || ch.tagName === 'B' || ch.tagName === 'STRONG') s.b = true;
          if (ch.classList.contains('f-i') || ch.tagName === 'I' || ch.tagName === 'EM') s.i = true;
          if (ch.classList.contains('f-u') || ch.tagName === 'U') s.u = true;
          if (ch.dataset && INKS[ch.dataset.c]) s.c = ch.dataset.c;
          if (ch.dataset && MARKS[ch.dataset.h]) s.h = ch.dataset.h;
          walk(ch, s);
        }
      }
    };
    walk(el, {});
    return runs;
  }

  // Позиції виділення в символах тексту справи
  function textNodes(el) {
    const out = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }
  function offsetOf(el, node, off) {
    const r = document.createRange();
    r.selectNodeContents(el);
    r.setEnd(node, off);
    return r.toString().length;
  }
  function getSel(el) {
    const sel = getSelection();
    if (!sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
    return { s: offsetOf(el, r.startContainer, r.startOffset), e: offsetOf(el, r.endContainer, r.endOffset) };
  }
  function point(el, off) {
    const nodes = textNodes(el);
    let pos = 0;
    for (const n of nodes) {
      const len = n.textContent.length;
      if (off <= pos + len) return [n, off - pos];
      pos += len;
    }
    const last = nodes[nodes.length - 1];
    return last ? [last, last.textContent.length] : [el, 0];
  }
  function setSel(el, s, e = s) {
    el.focus();
    const r = document.createRange();
    const [sn, so] = point(el, Math.max(0, s));
    const [en, eo] = point(el, Math.max(0, e));
    r.setStart(sn, so);
    r.setEnd(en, eo);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  window.Rich = { INKS, MARKS, KEYS, norm, runsOf, plain, slice, concat, has, apply, render, read, getSel, setSel };
})();
