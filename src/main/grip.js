// The hold for the hand. The pages that draw the pets let every click through to what lies below them. So while the pointer
// rests on a pet, a small window of the size of that pet lies under it and catches the click; nothing else on the desktop is
// ever covered.
const path = require('path');
const { BrowserWindow } = require('electron');
const { keepOnTop, onEveryDesktop, nativeHandle } = require('./overlays');

const IS_MAC = process.platform === 'darwin';

class Grip {
  // tell(overlay, event): what the hand does, for the page that has asked for the grip. made(handle): the window is new.
  constructor({ tell, made }) {
    Object.assign(this, { tell, made, win: null, handle: null, rect: null, overlay: null, down: false, kept: false, missed: null });
  }

  // Loading the page takes a moment: whoever clicks the very first time must not have to wait for it.
  prepare() {
    if (!this.win || this.win.isDestroyed()) this.open();
  }

  open() {
    const win = new BrowserWindow({
      width: 60,
      height: 60,
      transparent: true,
      frame: false,
      thickFrame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      focusable: false, // whatever the user works in keeps the keyboard
      acceptFirstMouse: true,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      alwaysOnTop: true,
      enableLargerThanScreen: true, // or macOS moves it up, away from a pet that stands beside the Dock
      title: 'MeowCursor',
      ...(IS_MAC ? { type: 'panel', hiddenInMissionControl: true } : {}),
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false }
    });
    win.setIgnoreMouseEvents(false);
    win.setContentProtection(true); // it is nothing to look at
    onEveryDesktop(win);
    keepOnTop(win);
    win.loadFile(path.join(__dirname, '..', 'overlay', 'grip.html'));
    win.webContents.on('render-process-gone', () => win.isDestroyed() || win.destroy());
    this.win = win;
    this.handle = nativeHandle(win);
    this.made(this.handle);
  }

  // A page wants the hold at this place, or none any more.
  ask(overlay, rect) {
    if (this.kept) {
      this.missed = [overlay, rect];
      return;
    }
    if (!rect) {
      if (overlay === this.overlay) this.away();
      return;
    }
    this.prepare();
    this.overlay = overlay;
    this.rect = rect;
    this.win.setBounds(rect);
    if (!this.win.isVisible()) this.win.showInactive();
    keepOnTop(this.win);
  }

  // Should the page that asked for it have got stuck: the pointer is elsewhere, so nothing may be in the way there.
  moved(p) {
    const r = this.rect;
    if (!r || this.down || this.kept) return;
    if (p.x < r.x - 8 || p.x > r.x + r.width + 8 || p.y < r.y - 8 || p.y > r.y + r.height + 8) this.away();
  }

  // What the page in the window has felt.
  felt(ev) {
    if (ev.type === 'down') this.down = true;
    if (ev.type === 'up') this.down = false;
    if (this.overlay && !this.overlay.win.isDestroyed()) this.tell(this.overlay, ev);
  }

  // While a menu is open that belongs to it, it stays where it is.
  keep(on) {
    const { missed } = this;
    this.kept = on;
    this.missed = null;
    if (!on) this.down = false;
    if (missed) this.ask(...missed);
  }

  away() {
    this.rect = this.overlay = null;
    this.down = false;
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) this.win.hide();
  }
  close() {
    this.kept = false;
    this.away();
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = this.handle = null;
  }
}

module.exports = { Grip };
