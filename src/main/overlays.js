// One transparent window per screen that lies over everything and lets every click through.
const path = require('path');
const { BrowserWindow, screen } = require('electron');

const IS_WIN = process.platform === 'win32', IS_MAC = process.platform === 'darwin', IS_LINUX = process.platform === 'linux';
const PRELOAD = path.join(__dirname, 'preload.js');

// Above everything, and on every desktop, full-screen ones too.
function keepOnTop(win) {
  win.setAlwaysOnTop(true, 'screen-saver', IS_MAC ? 1 : 0);
  if (win.isVisible()) win.moveTop(); // it would show one that is hidden
}

function onEveryDesktop(win) {
  win.setVisibleOnAllWorkspaces(true, IS_MAC ? { visibleOnFullScreen: true, skipTransformProcessType: true } : { visibleOnFullScreen: true });
}

function nativeHandle(win) {
  try {
    const b = win.getNativeWindowHandle();
    return b.length >= 8 ? b.readBigUInt64LE(0).toString() : String(b.readUInt32LE(0));
  } catch (_) {
    return null;
  }
}

class Overlays {
  // onShown(overlay) is called when a window can be seen for the first time, and on Windows once more when it has settled;
  // onLost() when one of them has crashed.
  constructor({ inScreenshots, onShown, onLost }) {
    Object.assign(this, { inScreenshots, onShown, onLost, all: [], crashes: [] });
  }

  // One for every screen. A screen that is still the same keeps its window: the system reports a change as soon as the Dock
  // gets another icon, and the pets should not start anew because of that.
  build() {
    const primary = screen.getPrimaryDisplay().id, kept = [];
    const key = (d, isPrimary) => JSON.stringify([d.id, d.bounds, d.scaleFactor, d.rotation, isPrimary]);
    for (const d of screen.getAllDisplays()) {
      const same = this.alive().find((o) => o.key === key(d, d.id === primary));
      if (same) kept.push(Object.assign(same, { display: d }));
      else kept.push(Object.assign(this.open(d, d.id === primary), { key: key(d, d.id === primary) }));
    }
    for (const o of this.alive()) if (!kept.includes(o)) o.win.destroy();
    this.all = kept;
  }

  open(display, isPrimary) {
    const { x, y, width, height } = display.bounds;
    const options = {
      x, y, width, height,
      transparent: true,
      frame: false,
      thickFrame: false,
      // On Windows, resizable: false causes Chromium to clamp height to workArea (stopping right above the Taskbar!).
      // Keeping resizable: true + thickFrame: false + click-through allows covering 100% of d.bounds including the Taskbar.
      resizable: IS_WIN,
      movable: false,
      minimizable: false,
      maximizable: false,
      closable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      alwaysOnTop: true,
      enableLargerThanScreen: true,
      webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false }
    };
    if (IS_MAC) options.hiddenInMissionControl = true;
    if (IS_LINUX) options.type = 'toolbar';

    const win = new BrowserWindow(options);
    const overlay = { win, display, isPrimary, shown: false };
    win.setIgnoreMouseEvents(true, { forward: false });
    keepOnTop(win);
    onEveryDesktop(win);
    if (IS_WIN) win.setBounds(display.bounds);
    win.setContentProtection(!this.inScreenshots());
    win.loadFile(path.join(__dirname, '..', 'overlay', 'overlay.html'), {
      search: `?x=${x}&y=${y}&w=${width}&h=${height}&primary=${isPrimary ? 1 : 0}`
    });
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      if (IS_WIN) win.setBounds(display.bounds);
      win.showInactive();
      keepOnTop(win);
      overlay.shown = true;
      this.onShown(overlay);
      if (!IS_WIN) return;
      win.setBounds(display.bounds);
      setTimeout(() => {
        if (win.isDestroyed()) return;
        win.setBounds(display.bounds);
        keepOnTop(win);
        this.onShown(overlay);
      }, 180);
    });
    win.webContents.on('render-process-gone', (_ev, { reason }) => this.lost(win, reason));
    return overlay;
  }

  // The page of this one has crashed. Another one takes its place, unless that happens again and again.
  lost(win, reason) {
    if (win.isDestroyed()) return;
    console.error('[MeowCursor] An overlay has crashed:', reason);
    win.destroy();
    this.onLost();
    const now = Date.now();
    this.crashes = [...this.crashes.filter((t) => now - t < 600000), now];
    if (this.crashes.length <= 5) setTimeout(() => this.over || this.build(), 1000);
  }

  alive() {
    return this.all.filter((o) => !o.win.isDestroyed());
  }
  ready() {
    return this.alive().some((o) => o.isPrimary && o.shown);
  }
  // Which screen is this point on?
  at(p) {
    return this.all.find(({ display: { bounds: b } }) => p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height);
  }
  // The one this page is in.
  of(webContents) {
    return this.alive().find((o) => o.win.webContents === webContents);
  }
  send(channel, ...what) {
    for (const o of this.alive()) o.win.webContents.send(channel, ...what);
  }
  handles() {
    return this.alive().map((o) => nativeHandle(o.win)).filter(Boolean);
  }
  protect() {
    for (const o of this.alive()) o.win.setContentProtection(!this.inScreenshots());
  }

  // Other windows push in front now and then, and Windows likes to shrink a window to what the taskbar leaves over.
  settle() {
    for (const { win, display } of this.alive()) {
      if (IS_WIN) {
        const a = win.getBounds(), b = display.bounds;
        if (a.x !== b.x || a.y !== b.y || a.width !== b.width || a.height !== b.height) win.setBounds(b);
      }
      keepOnTop(win);
    }
  }

  destroy() {
    this.over = true;
    for (const o of this.alive()) o.win.destroy();
    this.all = [];
  }
}

module.exports = { Overlays, keepOnTop, onEveryDesktop, nativeHandle };
