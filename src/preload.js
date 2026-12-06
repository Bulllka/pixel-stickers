const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel) => (cb) => ipcRenderer.on(channel, (_e, data) => cb(data));

contextBridge.exposeInMainWorld('stickerApi', {
  get: () => ipcRenderer.invoke('sticker:get'),
  update: (patch) => ipcRenderer.send('sticker:update', patch),
  create: () => ipcRenderer.send('sticker:new'),
  remove: () => ipcRenderer.send('sticker:delete'),
  resize: (w, h) => ipcRenderer.send('sticker:resize', w, h),
  share: () => ipcRenderer.invoke('share:start'),
  unshare: () => ipcRenderer.invoke('share:stop'),
  shareFriend: (id) => ipcRenderer.invoke('share:friend', id),
  copyCode: () => ipcRenderer.send('share:copy'),
  openSettings: (field) => ipcRenderer.send('settings:open', field),
  menu: (info) => ipcRenderer.send('sticker:menu', info),
  onAction: listen('sticker:action'),
  onData: listen('sticker:data'),
  onShare: listen('sticker:share'),
  onSettings: listen('sticker:settings'),
});

contextBridge.exposeInMainWorld('settingsApi', {
  get: () => ipcRenderer.invoke('settings:get'),
  set: (patch) => ipcRenderer.send('settings:set', patch),
  join: (code) => ipcRenderer.invoke('share:join', code),
  close: () => ipcRenderer.send('settings:close'),
  onData: listen('settings:data'),
  onFocus: listen('settings:focus'),
  onUpdate: listen('settings:update'),
  checkUpdate: () => ipcRenderer.send('update:check'),
  installUpdate: () => ipcRenderer.send('update:install'),
  createFriend: () => ipcRenderer.invoke('friend:create'),
  removeFriend: (id) => ipcRenderer.send('friend:remove', id),
  copyFriend: (id) => ipcRenderer.send('friend:copy', id),
});

contextBridge.exposeInMainWorld('mailApi', {
  get: () => ipcRenderer.invoke('mail:get'),
  open: () => ipcRenderer.send('mail:open'),
  later: () => ipcRenderer.send('mail:later'),
  onData: listen('mail:data'),
});

contextBridge.exposeInMainWorld('trashApi', {
  get: () => ipcRenderer.invoke('trash:get'),
  ready: () => ipcRenderer.send('trash:ready'),
  done: (points) => ipcRenderer.send('trash:done', points),
});
