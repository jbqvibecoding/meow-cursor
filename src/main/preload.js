const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('meowAPI', {
  platform: process.platform,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  onSettingsUpdated: (cb) => {
    const handler = (_event, next) => cb(next);
    ipcRenderer.on('settings:updated', handler);
    return () => ipcRenderer.removeListener('settings:updated', handler);
  },
  onHookEvent: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('hook:event', handler);
    return () => ipcRenderer.removeListener('hook:event', handler);
  },
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  hideWindow: () => ipcRenderer.send('window:hide'),
  quitApp: () => ipcRenderer.send('app:quit'),
  restoreCursor: () => ipcRenderer.send('cursor:restore')
});
