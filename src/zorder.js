// Шари вікон: поверх усіх / звичайні / на робочому столі (під усіма вікнами).
// Для «на робочому столі» потрібен Win32 SetWindowPos(HWND_BOTTOM) — через koffi.

let SetWindowPos = null;
if (process.platform === 'win32') {
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    SetWindowPos = user32.func('__stdcall', 'SetWindowPos', 'bool', ['intptr', 'intptr', 'int', 'int', 'int', 'int', 'uint']);
  } catch (err) {
    console.warn('zorder: koffi unavailable', err.message);
  }
}

const HWND_BOTTOM = 1;
const SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10;

function sendToBottom(win) {
  if (!SetWindowPos || win.isDestroyed()) return;
  const h = win.getNativeWindowHandle();
  const hwnd = h.length >= 8 ? Number(h.readBigUInt64LE(0)) : h.readUInt32LE(0);
  SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
}

const LAYERS = ['top', 'normal', 'desktop'];

function applyLayer(win, layer) {
  if (win.isDestroyed()) return;
  if (layer === 'top') {
    win.setAlwaysOnTop(true, 'floating');
  } else {
    win.setAlwaysOnTop(false);
    if (layer === 'desktop') sendToBottom(win);
  }
}

module.exports = { LAYERS, applyLayer, sendToBottom, canDesktop: () => !!SetWindowPos };
