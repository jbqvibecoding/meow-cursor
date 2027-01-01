// Which pet of the Dock lives on which screen, and what each overlay has to know about its desktop. At first they all live
// where the Dock is; one that is carried to another screen stays there.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

class DockPets {
  static waits = 3000; // milliseconds, for the helper to say where the Dock is

  // patch(change) changes the settings; menu({ index, name }, rect) opens the menu of a pet beside that place.
  constructor({ desk, overlays, mouse, grip, settings, patch, menu }) {
    Object.assign(this, { desk, overlays, mouse, grip, settings, patch, menu });
    this.away = new Map(); // place in the settings -> id of the display it was carried to
    this.tracking = '';
    this.early = true; // nobody has said yet where the Dock is
    desk.on('change', (kind) => {
      if (kind === 'screens') this.early = false;
      for (const o of overlays.alive()) if (o.listens) this.tell(o, kind);
      if (kind === 'screens') this.settle();
    });
  }

  say(overlay, ev) {
    overlay.win.webContents.send('desk:event', ev);
  }
  tell(o, kind) {
    const { desk } = this;
    if (kind === 'screens' && !this.early) this.say(o, { kind: 'screen', screen: desk.screenAt(o.display.bounds) || bare(o.display) });
    if (kind === 'windows') this.say(o, { kind: 'windows', windows: desk.windows });
    if (kind === 'track' && desk.tracked) this.say(o, { kind: 'track', at: desk.tracked });
    if (kind === 'sound') this.say(o, { kind: 'sound', level: desk.sound });
  }

  // Somebody gives them something, out of the menu of this one. What the pointer holds goes with it to every screen, and the
  // bowl may stand on another one; everything else is for the screen where this one is.
  play(what, index) {
    const anywhere = index == null || ['wand', 'dot', 'feed'].includes(what);
    for (const o of this.overlays.alive()) if (o.listens && (anywhere || (o.who || []).includes(index))) this.say(o, { kind: 'play', what, index });
  }

  // One of them says something. False if nobody can: nobody lives there, or a full screen hides them.
  tellUser(text, seconds) {
    const o = this.overlays.alive().find((v) => v.listens && (v.who || []).length && !(this.settings().hideInFullscreen && this.desk.isFull(v.display.bounds)));
    if (!o || !this.settings().dock.enabled) return false;
    this.say(o, { kind: 'say', text, seconds });
    return true;
  }

  // The screen with the Dock. Where every screen has a taskbar, the main one.
  home() {
    const all = this.overlays.alive(), bar = (o) => {
      const s = this.desk.screenAt(o.display.bounds);
      return s && s.bar && s.edge === 'bottom';
    };
    const main = all.find((o) => o.isPrimary) || all[0];
    return main && bar(main) ? main : all.find(bar) || main;
  }
  // One has been sent away: those after it have moved up in the settings.
  renumber() {
    const ids = this.settings().dock.pets.map((p) => p.id), before = this.ids || ids;
    this.ids = ids;
    if (ids.length !== before.length - 1) return;
    const gap = before.findIndex((id, i) => id !== ids[i]);
    this.away = new Map([...this.away].filter(([i]) => i !== gap).map(([i, id]) => [i > gap ? i - 1 : i, id]));
  }
  // Everybody knows who lives on its screen.
  settle() {
    this.renumber();
    const home = this.home(), all = this.overlays.alive(), { enabled, touch, eats } = this.settings().dock;
    if (enabled && (touch || eats)) this.grip.prepare();
    else this.grip.close();
    for (const [i, id] of this.away) if (!all.some((o) => o.display.id === id) || (home && id === home.display.id)) this.away.delete(i);
    for (const o of all) {
      if (!o.listens) continue;
      const who = this.settings().dock.pets.map((_p, i) => i).filter((i) => (this.away.has(i) ? this.away.get(i) === o.display.id : o === home));
      if (same(who, o.who)) continue;
      o.who = who;
      this.say(o, { kind: 'who', who });
    }
  }

  // The helper keeps an eye on every window that a pet stands on.
  track() {
    const ids = [...new Set(this.overlays.alive().flatMap((o) => o.stands || []))].join(' ');
    if (ids === this.tracking) return;
    this.tracking = ids;
    this.desk.helper.send(ids ? 'TRACK ' + ids : 'UNTRACK');
  }

  // What the page of an overlay has to say.
  told(from, what, more) {
    if (!from) return;
    switch (what) {
      case 'hello': // it has just been loaded
        from.listens = true;
        from.who = null;
        from.stands = [];
        this.track();
        for (const kind of ['screens', 'windows', 'sound']) this.tell(from, kind);
        // They wait a moment for it, or they would come down beside the Dock. If nothing is heard they come all the same.
        if (this.early) setTimeout(() => this.early && this.desk.emit('change', 'screens'), DockPets.waits);
        return this.settle();
      case 'grip':
        return this.grip.ask(from, more);
      case 'menu':
        return this.grip.rect && this.menu(more, this.grip.rect, from.display.bounds);
      case 'toys': // somebody has put one to another place
        return this.patch({ dock: { toys: more } });
      case 'track': // the windows its pets stand on
        from.stands = more;
        return this.track();
      case 'handover': {
        const to = this.mouse.at && this.overlays.at(this.mouse.at);
        if (!to || to === from || !to.listens) return;
        this.away.set(more.index, to.display.id);
        from.who = null;
        to.who = null;
        this.say(from, { kind: 'gone', index: more.index });
        this.say(to, { kind: 'arrive', ...more });
        return this.settle();
      }
    }
  }
}

// As long as the helper has said nothing: what Electron knows. What a screen has less room than it is large is the taskbar.
function bare({ bounds: b, workArea: w }) {
  const low = b.y + b.height - (w.y + w.height);
  return {
    at: b,
    work: w,
    bar: low > 20 && process.platform === 'win32' ? { x: b.x, y: w.y + w.height, width: b.width, height: low } : null,
    edge: 'bottom',
    autohide: false,
    icons: [],
    exact: false,
    full: false
  };
}

module.exports = { DockPets };
