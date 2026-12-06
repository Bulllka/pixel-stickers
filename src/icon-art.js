// Піксельна іконка застосунку (16x16): папірець із загнутим кутом і галочкою.
// Використовується і в трей-іконці (main.js), і для генерації build/icon.png.

const ROWS = [
  '................',
  '.kkkkkkkkkkkkkk.',
  '.kllllllllllllk.',
  '.klbbbbbbbbbbsk.',
  '.klbddddddbbbsk.',
  '.klbbbbbbbbbbsk.',
  '.klbdddddddbbsk.',
  '.klbbbbbbbbbbsk.',
  '.klbbbbbbbbgbsk.',
  '.klbbbbbbbggbsk.',
  '.klbgbbbbggbkkk.',
  '.klbggbbggbkffk.',
  '.klbbggggbkffk..',
  '.klbbbggbkffk...',
  '.kssssssskkk....',
  '................',
];

const COLORS = {
  k: [43, 26, 18],
  l: [246, 231, 193],
  b: [236, 214, 163],
  s: [217, 187, 127],
  d: [138, 106, 69],
  g: [79, 138, 60],
  f: [249, 237, 208],
};

// RGBA-буфер потрібного розміру (масштабування «найближчим сусідом», без розмиття).
function toRGBA(size) {
  const n = ROWS.length;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ch = ROWS[Math.floor((y * n) / size)][Math.floor((x * n) / size)];
      const c = COLORS[ch];
      const i = (y * size + x) * 4;
      if (c) {
        buf[i] = c[0];
        buf[i + 1] = c[1];
        buf[i + 2] = c[2];
        buf[i + 3] = 255;
      }
    }
  }
  return buf;
}

// Те саме, але в порядку BGRA (так хоче nativeImage.createFromBitmap на Windows).
function toBGRA(size) {
  const buf = toRGBA(size);
  for (let i = 0; i < buf.length; i += 4) {
    const r = buf[i];
    buf[i] = buf[i + 2];
    buf[i + 2] = r;
  }
  return buf;
}

module.exports = { ROWS, COLORS, toRGBA, toBGRA };
