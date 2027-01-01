// The little world on top of the Dock or the taskbar: one on each screen, drawn by that screen's overlay. It knows the floors,
// who lives there, what the mouse does, and passes on what a hand does to a pet. Its places are pixels of its own page;
// what it hears and says (hear, event, tell) is in the coordinates of all screens.
(function (globalScope) {
  const { Pets, DeskModel } = globalScope;
  const MOST = 5; // pets
  const ZEST = { calm: 0.55, normal: 1, lively: 1.8 };
  const PARTS = []; // what else there is (toys, friends, music, ...), each in a file of its own: made once for every world

  class DockWorld {
    // display = { x, y, width, height }; loud = this page may make sounds (only one may); tell(what, more) says something to
    // the main process; dice() = a number from 0 to 1
    constructor(display, { loud = true, tell = () => {}, dice = Math.random } = {}) {
      Object.assign(this, { display, loud, tell, dice });
      this.left = this.top = 0;
      this.right = display.width;
      this.bottom = display.height;
      this.screen = null; // until somebody tells
      this.windows = [];
      this.floors = [];
      this.icons = [];
      this.who = null; // which of the pets in the settings live on this screen
      this.residents = [];
      this.effects = new globalScope.DockEffects.Effects();
      this.pointer = { x: -1e5, y: -1e5, idle: Infinity, vx: 0, vy: 0, down: 0 };
      this.was = { x: -1e5, y: -1e5 };
      this.pressed = null; // { who, x, y, for } while a hand holds on to one
      this.clicked = -1; // when somebody last clicked somewhere
      this.over = null;
      this.overFor = 0;
      this.asked = ''; // the grip we have asked for
      this.tracked = new Map(); // windows that pets stand on, and where the helper has seen them last
      this.tracking = '';
      this.time = 0;
      this.away = false; // everything is hidden for the moment
      this.quiet = false; // they sleep and make no sound
      this.there = 0; // 0..1, how much one sees of the things: they come and go as softly as the pets
      this.parts = PARTS.map((Part) => new Part(this));
    }
    // One of the other things in this world, by the name of its class.
    part(name) {
      return this.parts.find((p) => p.constructor.name === name);
    }
    now() {
      return new Date();
    }

    // ---- what it is told
    configure(all) {
      this.all = all;
      this.settings = all.dock;
      this.scale = this.settings.scale;
      this.zest = ZEST[this.settings.energy] || 1;
      this.dpr = globalScope.devicePixelRatio || 1;
      this.style = { shading: all.shading, outlineEnabled: all.outlineEnabled, outlineWidth: all.outlineWidth };
      for (const r of this.residents) if (r.pet) r.pet.setScale(this.scale);
      for (const p of this.parts) if (p.configure) p.configure(this.settings);
      this.refloor();
      this.gather();
    }
    setDpr(dpr) {
      this.dpr = dpr;
      for (const r of this.residents) if (r.pet) r.pet.setDpr(dpr);
    }
    // About the desktop (screen, windows, track, sound), who lives here (who, arrive, gone), and the hand (grip)
    hear(ev) {
      const { x, y } = this.display, here = (r) => r && { ...r, x: r.x - x, y: r.y - y };
      switch (ev.kind) {
        case 'screen': {
          const s = ev.screen;
          this.screen = { ...s, at: here(s.at), work: here(s.work), bar: here(s.bar), icons: s.icons.map(here) };
          this.refloor();
          this.gather();
          break;
        }
        case 'windows':
          this.windows = ev.windows.map(here);
          // The list takes its time. Where somebody looks at a window all the time, that is newer.
          for (const w of this.windows) {
            const t = this.tracked.get(w.id);
            if (t && this.time - t.seen < 0.5) Object.assign(w, t.at);
          }
          this.refloor();
          break;
        case 'track':
          this.follow(ev.at.lost ? ev.at : here(ev.at));
          break;
        case 'who':
          this.who = ev.who;
          this.gather();
          break;
        case 'arrive':
          this.welcome(ev);
          break;
        case 'gone':
          for (const r of this.residents.filter((o) => o.index === ev.index)) this.gone(r);
          break;
        case 'grip':
          this.gripped(ev);
          break;
      }
      for (const p of this.parts) if (p.hear) p.hear(ev);
    }
    // What the mouse does, wherever it is.
    event(ev) {
      const p = this.pointer;
      if (ev.type === 'hidden') this.away = ev.on;
      if (ev.type === 'quiet') this.hush(ev.on);
      if (ev.x != null) {
        const x = ev.x - this.display.x, y = ev.y - this.display.y, far = Math.hypot(x - p.x, y - p.y);
        if (far > 0) {
          this.seenMouse = true;
          if (far < 400) for (const r of this.residents) r.mind.strokedBy(far);
          p.x = x;
          p.y = y;
          p.idle = 0;
        }
      }
      if (ev.type === 'down') {
        if (!p.down) p.since = this.time;
        p.down |= 1 << ev.button;
      }
      if (ev.type === 'up') {
        if (ev.button === 0) {
          if (this.pressed) this.letGo();
          else if (p.down & 1) this.clicked = this.time; // perhaps on a pet: the grip may be slower to tell
        }
        p.down &= ~(1 << ev.button);
      }
      if (ev.type === 'wheel' && this.awake()) for (const r of this.residents) if (Math.hypot(r.x - p.x, r.y - p.y) < 420 * this.scale) r.mind.wheeled(ev.delta);
      for (const part of this.parts) if (part.event) part.event(ev, p);
    }
    // The grip under the pointer has felt something: that is meant for the pet.
    gripped(ev) {
      const p = this.pointer, who = this.under(p.x, p.y) || this.over;
      if (ev.type === 'up' && ev.button === 0 && this.pressed) return this.letGo();
      if (!who || !this.awake()) return;
      if (ev.type === 'menu') this.tell('menu', { index: who.index, name: who.spec && this.nameOf(who.spec) });
      if (ev.type !== 'down' || ev.button !== 0) return;
      this.pressed = { who, x: p.x, y: p.y, for: 0 };
      if (!(p.down & 1) && this.time - this.clicked < 0.3) this.letGo(); // it is up again already
    }
    letGo() {
      const { who } = this.pressed;
      this.pressed = null;
      this.clicked = -1;
      if (who.held) who.release();
      else who.poke();
    }

    // ---- floors
    refloor() {
      if (!this.screen || !this.settings) return;
      this.floors = DeskModel.floorsOf(this.screen, this.windows, { tall: 60 * this.scale, climb: !!this.settings.climb });
      this.icons = DeskModel.iconsOf(this.screen);
      this.hasBar = this.floors[0].kind === 'bar';
      for (const r of this.residents) if (r.mode === 'floor') this.keep(r);
    }
    // The floors have changed: what does one stand on now?
    keep(r) {
      const was = r.floor, near = (f) => Math.max(f.x0 - r.x, r.x - f.x1, 0);
      const same = this.floors.filter((f) => (was.kind === 'window' ? f.win === was.win && near(f) < r.half : f.kind !== 'window'));
      const f = same.sort((a, b) => near(a) - near(b))[0];
      r.covered = !f && this.lidOver(r);
      if (r.covered) return;
      if (!f || f.y > was.y + 1) return r.drop(); // gone, or further down
      r.rise += was.y - f.y;
      r.floor = f;
      r.squeeze();
    }
    // Is its window still there, only with another one in front of this place?
    lidOver(r) {
      const f = r.floor, w = f.kind === 'window' && this.windows.find((v) => v.id === f.win);
      return !!w && Math.abs(w.y - f.y) < 2 && r.x > w.x - r.half && r.x < w.x + w.width + r.half && DeskModel.hasRoom(this.screen, w, 60 * this.scale);
    }
    // Windows that pets stand on are watched closely.
    watchWindows() {
      const on = [...new Set(this.residents.filter((r) => r.floor && r.floor.kind === 'window').map((r) => r.floor.win))].sort().join(' ');
      if (on === this.tracking) return;
      this.tracking = on;
      this.tracked.clear();
      this.tell('track', on ? on.split(' ').map(Number) : []);
    }
    // A window that pets stand on has moved, or is gone.
    follow(at) {
      const { id, ...place } = at;
      if (at.lost) this.tracked.delete(id);
      else this.tracked.set(id, { at: place, seen: this.time });
      for (const r of this.residents) {
        const f = r.floor;
        if (!f || f.kind !== 'window' || f.win !== at.id) continue;
        if (at.lost) r.drop();
        else r.ride(at);
      }
      const w = this.windows.find((v) => v.id === at.id);
      if (!w) return;
      if (at.lost) this.windows = this.windows.filter((v) => v !== w);
      else Object.assign(w, at);
      this.refloor();
    }
    // What something can land on. One that jumps down from a window does not stop at its edge.
    floorsFor(r) {
      return r && r.through ? this.floors.filter((f) => f.win !== r.through) : this.floors;
    }
    // How far down something at x, y would fall.
    landing(x, y) {
      const f = DeskModel.floorBelow(this.floors, x, y, Infinity);
      return f ? f.y : this.bottom;
    }
    bump(x, y) {
      this.effects.add('star', x, y, { size: this.scale });
    }
    // How far it is from x to the next other pet on the same floor.
    roomAt(x, me) {
      let room = 1e4;
      for (const r of this.residents) if (r !== me && r.floor && me.floor && r.floor.y === me.floor.y) room = Math.min(room, Math.abs(r.x - x));
      return room;
    }

    // ---- who lives here
    specOf(id) {
      return Pets.find(id, this.all.customPets);
    }
    nameOf(spec) {
      return this.all.language === 'en' ? spec.nameEn || spec.nameZh : spec.nameZh || spec.nameEn;
    }
    // What one has on: as it says in the settings, and what the time of the year adds to that.
    wearsOf(r) {
      return this.parts.reduce((wears, p) => (p.clothes ? p.clothes(r.spec, wears) : wears), r.card.wears);
    }
    hidden() {
      return this.away || !this.settings.enabled || (this.screen && this.screen.full && this.all.hideInFullscreen);
    }
    awake() {
      return !!this.settings && !this.hidden();
    }
    // Everybody lies down where it is, or may get up again.
    hush(on) {
      this.quiet = on;
      for (const { mind, asleep } of this.residents) {
        if (on && mind.free) mind.begin(mind.nap(mind.between(60, 200)), 'nap');
        if (!on && asleep && mind.doing === 'nap') mind.begin(mind.wakeUp(), 'wake');
      }
    }
    // Everybody in the settings is here, nobody else.
    gather() {
      if (!this.settings || !this.screen) return;
      const cards = this.settings.enabled ? this.settings.pets.slice(0, MOST).map((card, index) => ({ card, index })) : [];
      const want = cards.filter((c) => !this.who || this.who.includes(c.index));
      const left = this.residents.slice(), stay = [];
      for (const w of want) {
        const key = JSON.stringify(w.card), at = left.findIndex((r) => r.key === key);
        if (at >= 0) [stay[want.indexOf(w)]] = left.splice(at, 1);
      }
      want.forEach((w, i) => {
        if (!stay[i]) {
          // A new one comes where the one was whose place it takes.
          const old = left.find((r) => r.index === w.index);
          stay[i] = new globalScope.DockResident(this, w.card, old ? { x: old.x, y: old.y - 30 * this.scale } : this.entrance(stay.filter(Boolean)));
          stay[i].seen = !this.hidden();
        }
        stay[i].index = w.index;
      });
      for (const r of left) this.leave(r);
      this.residents = stay;
    }
    // Somewhere above their home, where there is room. The later they come the longer they fall.
    entrance(others) {
      const f = this.floors[0], wide = f.x1 - f.x0;
      let best = (f.x0 + f.x1) / 2, most = -1;
      for (let i = 0; i < 12; i++) {
        const x = f.x0 + wide * (0.08 + 0.84 * this.dice()), room = Math.min(...others.map((r) => Math.abs(r.x - x)), 200) + 30 * this.dice();
        if (room > most) [best, most] = [x, room];
      }
      return { x: best, y: f.y - (170 + 130 * others.length) * this.scale };
    }
    leave(r) {
      if (this.pressed && this.pressed.who === r) this.pressed = null;
      if (this.over === r) this.over = null;
      if (r.pet && r.alpha > 0.3) for (let i = 0; i < 7; i++) this.effects.add('puff', r.x + (this.dice() - 0.5) * r.half * 2, r.y - this.dice() * r.tall, { size: this.scale * (1 + this.dice()) });
      r.free();
    }
    // One that was carried over from another screen.
    welcome({ index, x, y, energy }) {
      if (this.residents.some((r) => r.index === index)) return;
      const card = this.settings.pets[index];
      if (!card) return;
      const r = new globalScope.DockResident(this, card, { x: x - this.display.x, y: y - this.display.y });
      Object.assign(r, { index, alpha: 1 });
      r.mind.energy = energy;
      this.residents.push(r);
      this.residents.sort((a, b) => a.index - b.index);
      const p = this.pointer;
      if (!(p.down & 1) || !r.arrive()) return; // it has been let go of meanwhile
      this.pressed = { who: r, x: p.x, y: p.y, for: 1 };
      r.grab(p);
      r.lift = 1;
    }

    // ---- the hand. What it can take, a pet or a toy, has: spot() = where it is, held, grab(pointer), release(), poke()
    get touchable() {
      return !!this.settings.touch && !this.hidden();
    }
    // What is at this place, the one in front if there are several. (A part has under() for what is drawn in front of the pets,
    // underBelow() for what is drawn behind them.)
    under(x, y) {
      const thing = (how) => this.parts.reduce((found, p) => found || (p[how] && p[how](x, y)) || null, null);
      return thing('under') || this.residents.filter((r) => r.under(x, y, 2)).pop() || thing('underBelow');
    }
    // Does a hand hold or stroke one right now?
    get handling() {
      return !!this.pressed || this.overFor > 0.25;
    }
    // The one the pointer is on. With a button down it is somebody else's business, unless it went down right here: then the
    // grip will tell in a moment. Or something is dragged along, and that may be a file for a pet that eats them.
    reached() {
      const p = this.pointer, drags = p.down && this.time - p.since > 0.3;
      if (this.pressed) return this.pressed.who;
      if (drags && this.settings.eats && !this.hidden()) return this.residents.filter((r) => r.under(p.x, p.y, 2)).pop() || null;
      if (!this.touchable || drags) return null;
      return p.down ? this.over : this.under(p.x, p.y);
    }
    // While the pointer rests on a pet a small window of its size lies under it and catches the click (src/main/grip.js):
    // the page itself lets everything through.
    askForGrip(dt) {
      const now = this.reached();
      this.overFor = now && now === this.over ? this.overFor + dt : 0;
      this.over = now;
      let say = '', rect = null;
      if (now && (this.pressed || this.overFor > 0.06)) {
        if (this.pressed && this.asked) return; // it stays where it was pressed
        const b = now.spot(), even = (v) => Math.round(v / 4) * 4;
        rect = { x: even(b.left) + this.display.x, y: even(b.top) + this.display.y, width: even(b.right - b.left) + 4, height: even(b.bottom - b.top) + 4 };
        say = JSON.stringify(rect);
      }
      if (say === this.asked) return;
      this.asked = say;
      this.tell('grip', rect);
    }
    hold(dt) {
      const h = this.pressed, p = this.pointer;
      if (!h) return;
      h.for += dt;
      const r = h.who;
      if (!r.held) {
        if (h.for > 0.16 || Math.hypot(p.x - h.x, p.y - h.y) > 5) r.grab(p);
      } else if (r.mind && (p.x < this.left || p.x >= this.right || p.y < this.top || p.y >= this.bottom) && this.time > (h.asked || 0)) {
        // Over the edge: to the next screen, if the main process knows one there.
        h.asked = this.time + 0.1;
        this.tell('handover', { index: r.index, x: r.x + this.display.x, y: r.y + this.display.y, energy: r.mind.energy });
      }
    }
    // It has moved to another screen.
    gone(r) {
      if (this.pressed && this.pressed.who === r) this.pressed = null;
      this.residents = this.residents.filter((o) => o !== r);
      r.free();
    }

    // ---- time
    step(dt) {
      if (!this.settings || !this.screen) return;
      this.time += dt;
      const p = this.pointer, soft = 1 - Math.exp(-dt / 0.03), awake = this.awake();
      p.idle += dt;
      if (this.was.x < -9e4) this.was = { x: p.x, y: p.y };
      p.vx += ((p.x - this.was.x) / dt - p.vx) * soft;
      p.vy += ((p.y - this.was.y) / dt - p.vy) * soft;
      this.was = { x: p.x, y: p.y };
      if (!awake && this.pressed) this.letGo();
      this.hold(dt);
      if (awake && !p.down && Math.hypot(p.vx, p.vy) > 2400) {
        for (const r of this.residents) if (Math.hypot(p.x - r.x, p.y - r.y + r.tall / 2) < 140 * this.scale) r.mind.rushed(Math.sign(p.vx) || 1);
      }
      for (const r of this.residents) {
        r.seen = awake;
        if (awake || r.alpha > 0.01) r.step(dt);
      }
      for (const part of this.parts) if (part.step) part.step(dt);
      const shown = awake && this.residents.length ? 1 : 0;
      this.there = Math.abs(shown - this.there) < 0.01 ? shown : this.there + (shown - this.there) * (1 - Math.exp(-dt / 0.12));
      this.effects.step(dt);
      if (!awake && !this.there) this.effects.all = [];
      this.askForGrip(dt);
      this.watchWindows();
    }
    // What else a pet could do just now, as in DockMind.choose: [name, how much it would like to, () => the script]
    whims(mind) {
      return this.parts.flatMap((p) => (p.whims ? p.whims(mind) : []));
    }
    // What a pet says, or what one hears of something that happens to it.
    play(voice, event) {
      const a = this.all;
      if (!this.loud || !a.sounds || !this.awake() || this.quiet || !globalScope.MeowSound) return;
      this.saidAt = this.time;
      globalScope.MeowSound.play(voice, event, a.volume);
    }
    purr(mind) {
      const a = this.all, cat = /^cat/.test(mind.body.spec.voice || 'cat');
      if (!cat || !this.loud || !a.sounds || this.quiet || !globalScope.MeowSound) return;
      this.saidAt = this.time;
      globalScope.MeowSound.purr(a.volume);
    }
    // A paw hits an icon.
    knock(icon) {
      const f = this.floors[0], x = icon.x + icon.width / 2, s = this.scale;
      this.effects.add('star', x + (this.dice() - 0.5) * 12 * s, f.y + 5, { size: s });
      this.effects.dust(x, f.y + 2, s * 0.6);
    }

    // ---- the picture
    pets() {
      return this.residents.filter((r) => r.pet && r.alpha > 0.01).map((r) => r.pet);
    }
    // Seconds until another picture is worth it.
    patience() {
      if (!this.settings || !this.screen) return 0.25;
      let most = this.there % 1 ? 0 : 0.25;
      if (this.effects.busy) most = this.effects.all.every((e) => e.kind === 'z') ? 1 / 12 : 0;
      for (const r of this.residents) most = Math.min(most, r.patience());
      if (this.there) for (const part of this.parts) if (part.patience) most = Math.min(most, part.patience());
      return most;
    }
    // Every place it draws on, to be wiped before the next picture.
    bounds() {
      return [...this.residents, this.effects, ...(this.there ? this.parts : [])].map((t) => t.bounds && t.bounds()).flat().filter(Boolean);
    }
    draw(ctx) {
      const held = (r) => (r.mode === 'hand' ? 2 : r.mode === 'air' ? 1 : 0);
      this.drawThings(ctx, 'drawBelow');
      for (const r of this.residents.filter((o) => !o.inside).sort((a, b) => held(a) - held(b))) r.draw(ctx);
      this.drawThings(ctx, 'draw');
      ctx.save();
      if (!this.awake()) ctx.globalAlpha = this.there; // what flies around the pets goes when they are hidden
      this.effects.draw(ctx);
      ctx.restore();
    }
    drawThings(ctx, how) {
      if (!this.there) return;
      ctx.save();
      ctx.globalAlpha = this.there;
      for (const part of this.parts) if (part[how]) part[how](ctx);
      ctx.restore();
    }
    free() {
      for (const r of this.residents) r.free();
      this.residents = [];
    }
  }
  DockWorld.PARTS = PARTS;
  DockWorld.MOST = MOST;

  globalScope.DockWorld = DockWorld;
})(typeof window !== 'undefined' ? window : globalThis);
