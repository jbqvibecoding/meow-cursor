const { contextBridge, ipcRenderer, webUtils } = require('electron');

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
  // The pet on the pointer can be seen and moves without a hitch, or no longer
  drawn: (yes) => ipcRenderer.send('overlay:drawn', yes),
  // What the pets on the Dock hear about the desktop, and what they have to say
  onDesk: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('desk:event', handler);
    return () => ipcRenderer.removeListener('desk:event', handler);
  },
  tellDock: (what, more) => ipcRenderer.send('dock:tell', what, more),
  felt: (ev) => ipcRenderer.send('grip:felt', ev),
  feed: (files) => ipcRenderer.send('grip:fed', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
  // macOS: may we know exactly where the icons of the Dock are? askForIcons shows the system's question.
  iconsAllowed: () => ipcRenderer.invoke('icons:allowed'),
  askForIcons: () => ipcRenderer.send('icons:ask'),
  onView: (cb) => ipcRenderer.on('settings:view', (_event, view) => cb(view)),
  onIconsAllowed: (cb) => ipcRenderer.on('icons:allowed', (_event, allowed) => cb(allowed)),
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  openNotice: () => ipcRenderer.send('notice:open'),
  quitApp: () => ipcRenderer.send('app:quit'),
  restoreCursor: () => ipcRenderer.send('cursor:restore')
});
