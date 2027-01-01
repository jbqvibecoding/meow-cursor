// The desktop as the pets see it: Dock or taskbar with its icons, windows, what fills a screen, whether music plays.
// The helper (--desk) tells it; here it becomes the app's coordinates and is remembered for pages that open later.
const { EventEmitter } = require('events');

const rect = (a) => ({ x: a[0], y: a[1], width: a[2], height: a[3] });

// Emits 'change' with one of: screens, windows, track, sound, allowed.
class Desk extends EventEmitter {
  constructor(helper, { toDip }) {
    super();
    this.helper = helper;
    this.toDip = toDip;
    this.clear();
    helper.on('lines', (lines) => lines.forEach((l) => this.hear(l)));
    helper.on('gone', () => this.clear());
    helper.on('missing', (why) => {
      console.warn('[MeowCursor] Nothing tells me about the desktop:', why);
      this.clear();
    });
  }

  clear() {
    Object.assign(this, { screens: [], windows: [], tracked: null, sound: 0, allowed: null });
    for (const kind of ['screens', 'windows', 'sound']) this.emit('change', kind);
  }

  hear(line) {
    let m;
    try {
      m = JSON.parse(line);
    } catch (_) {
      return;
    }
    const dip = (a) => (a ? this.toDip(rect(a)) : null);
    switch (m.t) {
      case 'desk':
        this.screens = m.screens.map((s) => ({
          at: dip(s.at),
          work: dip(s.work),
          bar: dip(s.bar),
          edge: s.edge,
          autohide: s.autohide,
          icons: s.icons.map(dip),
          exact: s.exact,
          full: s.full
        }));
        return this.emit('change', 'screens');
      case 'windows':
        this.windows = m.list.map((w) => Object.assign(dip(w.slice(1, 5)), { id: w[0], solid: !!w[5] }));
        return this.emit('change', 'windows');
      case 'track':
        this.tracked = Object.assign(dip(m.at), { id: m.id });
        return this.emit('change', 'track');
      case 'lost':
        this.tracked = { id: m.id, lost: true };
        return this.emit('change', 'track');
      case 'sound':
        this.sound = m.level;
        return this.emit('change', 'sound');
      case 'ax':
        this.allowed = m.allowed;
        return this.emit('change', 'allowed');
    }
  }

  // What is true of the screen with these bounds?
  screenAt(b) {
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    return this.screens.find(({ at: a }) => x >= a.x && x < a.x + a.width && y >= a.y && y < a.y + a.height);
  }
  isFull(bounds) {
    const s = this.screenAt(bounds);
    return !!s && s.full;
  }
}

module.exports = { Desk };
