// Автооновлення з GitHub Releases (electron-updater).
// Перевіряє при запуску й кожні 3 години, качає у фоні. Готове оновлення ставиться
// або кнопкою «Перезапустити й оновити», або саме — коли закриваєш програму.
const { app, Notification } = require('electron');
const { EventEmitter } = require('node:events');

const CHECK_EVERY = 3 * 60 * 60 * 1000;

class Updater extends EventEmitter {
  constructor() {
    super();
    this.au = null;
    this.state = { status: 'idle', version: null, progress: 0, error: null };
  }

  get view() {
    return { ...this.state, current: app.getVersion() };
  }

  _set(patch) {
    Object.assign(this.state, patch);
    this.emit('change', this.view);
  }

  init() {
    if (!app.isPackaged) {
      this._set({ status: 'dev' });
      return;
    }
    const { autoUpdater } = require('electron-updater');
    this.au = autoUpdater;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('checking-for-update', () => this._set({ status: 'checking', error: null }));
    autoUpdater.on('update-not-available', () => this._set({ status: 'latest' }));
    autoUpdater.on('update-available', (info) => this._set({ status: 'downloading', version: info.version, progress: 0 }));
    autoUpdater.on('download-progress', (p) => this._set({ progress: Math.round(p.percent || 0) }));
    autoUpdater.on('update-downloaded', (info) => {
      this._set({ status: 'ready', version: info.version, progress: 100 });
      if (Notification.isSupported()) {
        const n = new Notification({
          title: 'Pixel Stickers',
          body: `Нова версія ${info.version} готова. Натисни, щоб перезапустити й оновити.`,
        });
        n.on('click', () => this.install());
        n.show();
      }
    });
    autoUpdater.on('error', (err) => this._set({ status: 'error', error: String((err && err.message) || err).slice(0, 200) }));

    setTimeout(() => this.check(), 10 * 1000);
    setInterval(() => this.check(), CHECK_EVERY);
  }

  check() {
    if (!this.au || this.state.status === 'downloading' || this.state.status === 'ready') return;
    this.au.checkForUpdates().catch((err) => this._set({ status: 'error', error: String(err.message || err).slice(0, 200) }));
  }

  install() {
    if (!this.au || this.state.status !== 'ready') return;
    this.emit('installing');
    // тихе встановлення і запуск нової версії після нього
    setImmediate(() => this.au.quitAndInstall(true, true));
  }
}

module.exports = new Updater();
