// What a pet on the Dock wants. Every whim is a little script (a generator) that is played frame by frame and can be broken
// off at any moment: when somebody strokes the pet, lifts it, or something more interesting comes along.
(function (globalScope) {
  const { Pets } = globalScope;
  const { clamp } = Pets;

  const HELD = new Set(['attend', 'boop', 'wake', 'startle', 'feast', 'snack']); // a hand on it changes nothing about these
  const IDLE = new Set(['', 'rest', 'stroll', 'watch', 'icon', 'recover', 'listen']); // and these it leaves for something better

  class Mind {
    constructor(body) {
      this.body = body;
      this.plan = null;
      this.doing = '';
      this.dt = 0.016;
      this.energy = 0.55 + 0.45 * this.dice();
      const t = body.spec.temper || {};
      this.keen = t.keen == null ? 0.7 : t.keen; // how readily it goes after things
      this.slow = t.slow == null ? 0.2 : t.slow; // seconds it thinks first
      this.lazy = !!t.lazy;
      this.hoverFor = 0; // a hand has been on it for so many seconds
      this.sinceHover = Infinity;
      this.strokes = 0; // pixels a hand has moved over it lately
      this.loved = 0; // seconds of being stroked
      this.nextHeart = 0;
      this.sleeping = 0; // seconds
      this.nextZ = 0;
      this.bubble = 0;
      this.hunger = 0.3 + 0.3 * this.dice();
      this.ready = {}; // what has to wait, until when
    }
    get world() {
      return this.body.world;
    }
    dice() {
      return this.body.world.dice();
    }
    between(a, b) {
      return a + (b - a) * this.dice();
    }
    // At most once in so many seconds.
    may(what, seconds) {
      const now = this.world.time;
      if (now < (this.ready[what] || 0)) return false;
      this.ready[what] = now + seconds;
      return true;
    }

    // Would it come along if somebody had a better idea?
    get free() {
      const b = this.body;
      return !!b.pet && b.seen && !b.covered && b.mode === 'floor' && !b.asleep && !this.hoverFor && (!this.plan || IDLE.has(this.doing));
    }

    // ---- time
    begin(plan, name = '') {
      const old = this.plan;
      this.plan = null;
      if (old) {
        old.return(); // its `finally` puts everything back...
        this.body.nod = this.body.swayTo = 0; // ...and it stands straight
      }
      this.plan = plan;
      this.doing = name;
      if (!HELD.has(name)) this.hoverFor = 0; // it may go, even if the hand stays where it is
    }
    step(dt) {
      this.dt = dt;
      const b = this.body;
      this.feel(dt);
      if (b.mode === 'hand' || (b.mode === 'air' && !this.plan)) return;
      if (!this.plan) {
        const [name, plan] = this.choose();
        this.begin(plan, name);
      }
      const plan = this.plan;
      if (plan.next().done && this.plan === plan) this.plan = null;
    }

    feel(dt) {
      const b = this.body, w = this.world, p = w.pointer;
      // A hand that comes to it, until that has been still for long. A pointer that only rests in its way does not stop it.
      const over = b.mode === 'floor' && w.over === b && p.idle < (this.hoverFor ? 12 : 0.3);
      this.hoverFor = over ? this.hoverFor + dt : 0;
      this.sinceHover = over ? 0 : this.sinceHover + dt;
      this.strokes *= Math.exp(-1.5 * dt);
      this.hunger = Math.min(1, this.hunger + dt / 14400); // four hours
      if (this.hoverFor > 0.16 && !(this.plan && HELD.has(this.doing))) this.begin(this.attend(), 'attend');

      if (b.asleep) this.dream(dt);
      else {
        this.sleeping = this.bubble = 0;
        this.energy = Math.max(0, this.energy - (dt / 420) * (Math.abs(b.speed || 0) > 20 ? 2.2 : 1) * (this.lazy ? 1.7 : 1));
      }
    }
    // First it only breathes, then come the Z's, and when it sleeps deeply a bubble grows at its nose and there are fewer Z's.
    dream(dt) {
      const b = this.body, w = this.world;
      this.sleeping += dt;
      this.energy = Math.min(1, this.energy + dt / 100);
      this.nextZ -= dt;
      if (this.sleeping > 3 && this.nextZ <= 0) {
        this.nextZ = this.sleeping < 22 ? 1.5 : 5;
        const h = b.headAt();
        if (!b.pet.ownDreams) w.effects.add('z', h.x + b.facing * h.r * 0.5, h.y - h.r * 0.9, { side: b.facing, size: w.scale });
      }
      this.bubble = this.sleeping > 22 ? 0.5 - 0.5 * Math.cos(((this.sleeping - 22) * Math.PI * 2) / 3.4) : 0;
    }

    // ---- what happens to it
    grabbed() {
      this.begin(null);
      this.hoverFor = this.strokes = 0;
      this.body.pet.stroke(0);
    }
    released() {}
    landed(hit, floor) {
      if (this.plan) return; // it meant to
      this.begin(this.recover(hit, floor), 'recover');
    }
    lostFloor() {
      this.begin(null);
    }
    strokedBy(pixels) {
      if (this.hoverFor > 0) this.strokes = Math.min(260, this.strokes + pixels);
    }
    // Somebody has clicked on it.
    poked() {
      const b = this.body;
      b.touched();
      b.squashV += 7;
      if (b.asleep) {
        this.sign('bang');
        b.says('click');
        return this.begin(this.wakeUp(), 'wake');
      }
      this.heart();
      this.begin(this.boop(), 'boop');
    }
    // The pointer shot past it, coming from that side.
    rushed(side) {
      const b = this.body;
      if (b.mode !== 'floor' || b.asleep || b.world.quiet || this.hoverFor > 0.3 || this.doing === 'attend' || !this.may('startle', 14)) return;
      if (this.dice() < 0.35 + 0.5 * this.keen) this.begin(this.startle(side), 'startle');
    }
    // Somebody turns the wheel near it.
    wheeled(amount) {
      const b = this.body;
      if (b.mode !== 'floor' || b.asleep || b.world.quiet || this.doing === 'attend') return;
      if (this.doing === 'orbit') {
        this.more = 1.2;
        return;
      }
      if (this.may('wheel', 9) && this.dice() < 0.25 + 0.7 * this.keen) this.begin(this.orbit(amount), 'orbit');
    }

    // ---- what it chooses by itself
    choose() {
      if (this.world.quiet) return ['nap', this.nap(this.between(60, 200))];
      const b = this.body, w = this.world, zest = w.zest, tired = 1 - this.energy, p = w.pointer;
      const above = b.floor.y - p.y, near = Math.abs(p.x - b.x) < 300 * w.scale && above > -20 && above < 240 * w.scale && p.idle < 2;
      const icons = b.floor.kind === 'bar' && w.settings.icons ? w.icons : [];
      const whims = [
        ['home', b.floor.kind === 'ground' && w.hasBar ? 6 : 0, () => this.goHome()],
        ['stroll', 2.6 * zest * this.energy, () => this.stroll()],
        ['dash', 0.25 * zest * this.energy * this.keen * (this.lazy ? 0.2 : 1), () => this.dashAbout()],
        ['rest', 2.2, () => this.rest(this.between(7, 20) / zest)],
        ['nap', tired > 0.75 ? 9 : tired > 0.45 ? 2.5 * tired : 0.15, () => this.nap((this.between(35, 100) / zest) * (this.lazy ? 1.6 : 1))],
        ['icon', icons.length ? 1.3 * zest * this.energy : 0, () => this.visit(this.pick(icons))],
        ['watch', near ? 4 * this.keen : 0, () => this.watch(this.between(3, 7))]
      ].concat(w.whims(this));
      let sum = 0;
      for (const x of whims) sum += Math.max(0, x[1]);
      let at = this.dice() * sum;
      for (const [name, much, plan] of whims) if (much > 0 && (at -= much) < 0) return [name, plan()];
      return ['rest', this.rest(8)];
    }
    pick(list) {
      return list[Math.min(list.length - 1, Math.floor(this.dice() * list.length))];
    }

    // ---- what scripts are made of
    *wait(seconds) {
      for (let t = 0; t < seconds; t += this.dt) yield;
    }
    *until(test, seconds) {
      for (let t = 0; t < seconds; t += this.dt) {
        if (test()) return true;
        yield;
      }
      return false;
    }
    // Walks (or runs, or goes as fast as it is told) to x and comes to a stop there. True when it has arrived.
    *go(x, fast = false, speed = fast ? this.body.pet.dash() * 0.95 : this.body.pet.pace()) {
      const b = this.body;
      const goal = b.lead(x, speed), far = Math.abs(goal - b.x);
      let still = 0;
      for (let t = 0; t < far / (speed * 0.55) + 2.5 && still < 0.12; t += this.dt) {
        yield;
        still = b.led === b.to && Math.abs(b.speed) < 4 ? still + this.dt : 0;
      }
      if (fast && far > 90) this.world.effects.dust(b.x, b.y, this.world.scale);
      return Math.abs(goal - b.x) < 40 * this.world.scale;
    }
    *face(side) {
      if (side && side !== this.body.facing) {
        this.body.face(side);
        yield* this.wait(0.3);
      }
    }
    *paw(button = 0) {
      const p = this.body.pet;
      p.press(button);
      yield* this.wait(0.08);
      p.release(button);
    }
    // A sign over its head that goes where it goes: 'bang' or 'ask'.
    sign(kind) {
      const b = this.body, h = b.headAt();
      this.world.effects.add(kind, h.r * 0.2 * b.facing, -h.r * 1.9, { size: this.world.scale, on: b });
    }
    heart() {
      const b = this.body, h = b.headAt(), s = this.world.scale;
      this.nextHeart = 0.45 + 0.25 * this.dice();
      if (!b.pet.ownHearts) this.world.effects.add('heart', h.x + this.between(-0.8, 0.8) * h.r, h.y - h.r * 1.1, { size: s * this.between(0.8, 1.15) });
    }

    // ---- the whims
    *stroll() {
      const b = this.body, f = b.floor, w = this.world;
      yield* this.wait(this.slow * this.dice());
      // Somewhere with room, not right next to another one.
      let best = b.x, most = -1;
      for (let i = 0; i < 4; i++) {
        const x = clamp(b.x + (this.dice() < 0.5 ? -1 : 1) * this.between(70, 420) * w.scale, f.x0 + b.half, f.x1 - b.half);
        const room = Math.min(160, w.roomAt(x, b)) + Math.min(120, Math.abs(x - b.x)) + 60 * this.dice();
        if (room > most) [best, most] = [x, room];
      }
      yield* this.go(best);
      yield* this.wait(this.between(0.3, 1.4));
    }
    // A mad minute: up and down as fast as it can.
    *dashAbout() {
      const b = this.body, f = b.floor;
      b.pet.press(0);
      yield* this.wait(0.06);
      b.pet.release(0);
      yield* this.wait(0.25);
      const times = 1 + Math.floor(3 * this.dice());
      for (let i = 0; i < times; i++) {
        const side = b.x - f.x0 > f.x1 - b.x ? -1 : 1;
        yield* this.go(b.x + side * this.between(220, 700) * this.world.scale, true);
        yield* this.wait(this.between(0.1, 0.5));
      }
    }
    // Stays; the engine lets it sit, stretch and wash itself. Now and then it looks around.
    *rest(seconds) {
      const b = this.body, w = this.world;
      if (w.roomAt(b.x, b) < b.half * 1.6) yield* this.stroll(); // not on somebody's tail
      for (let t = 0; t < seconds; ) {
        const part = this.between(3, 8), r = this.dice();
        yield* this.wait(part);
        t += part;
        if (r < 0.25) yield* this.face(-b.facing);
        else if (r < 0.5 && w.pointer.idle < 20) yield* this.face(Math.sign(w.pointer.x - b.x));
      }
    }
    *nap(seconds) {
      const b = this.body;
      yield* this.until(() => b.pet.calm, 10);
      // It nods off: the head sinks and jerks up again.
      for (let i = 0; i < 2 && !b.pet.dozing(); i++) {
        yield* this.wait(0.7);
        for (let t = 0; t < 1.1; t += this.dt) {
          b.nod = Math.sin((Math.min(1, t / 0.9) * Math.PI) / 2) * 0.09;
          yield;
        }
        b.nod = 0;
        b.squashV -= 0.9;
      }
      b.nap();
      yield* this.wait(seconds);
      yield* this.wakeUp();
    }
    *wakeUp() {
      const b = this.body;
      b.lead(b.x + b.facing * 9, 60); // that much moves every one of them to look up
      yield* this.wait(1.5);
      b.squashV += 2.2;
      yield* this.wait(1);
    }
    *goHome() {
      const b = this.body, bar = this.world.floors[0], side = b.x < bar.x0 ? 1 : -1;
      const edge = side > 0 ? bar.x0 : bar.x1;
      yield* this.go(edge - side * (b.half + 26 * this.world.scale));
      yield* this.face(side);
      yield* this.wait(0.25);
      b.squashV += 3; // it ducks before the leap
      yield* this.wait(0.16);
      b.leap(edge + side * (b.half + 14), bar.y, 26 * this.world.scale);
      yield* this.until(() => b.mode === 'floor', 3);
      yield* this.wait(0.3);
    }
    // Somebody calls: it gets up, climbs out of its bed or down from a window, and comes back onto the Dock.
    *come() {
      const b = this.body, w = this.world;
      yield* this.until(() => b.mode === 'floor', 3); // it may be in the middle of a leap
      if (b.inside) yield* w.part('Home').getUp(this);
      else if (b.asleep) yield* this.wakeUp();
      this.sign('bang');
      for (let k = 0; k < 2 && b.mode === 'floor' && b.floor !== w.floors[0]; k++) yield* b.floor.kind === 'window' ? w.part('Windows').down(this) : this.goHome();
    }
    // Something to do with one of the icons under it.
    *visit(icon) {
      const b = this.body, p = b.pet, s = this.world.scale, mid = icon.x + icon.width / 2, side = Math.sign(mid - b.x) || 1, r = this.dice();
      yield* this.go(mid - side * (p.reach() * 0.8 + 6 * s));
      if (Math.abs(mid - b.x) > 110 * s) return;
      yield* this.face(Math.sign(mid - b.x) || side);
      yield* this.wait(0.3 + this.slow);
      if (r < 0.45) yield* this.slap(icon, 1 + Math.floor(3 * this.dice()));
      else if (r < 0.72) yield* this.sniff(mid);
      else yield* this.hopAlong(icon);
      yield* this.wait(this.between(0.4, 1.2));
    }
    *slap(icon, times) {
      const b = this.body, w = this.world;
      for (let i = 0; i < times; i++) {
        b.dip = 7 * w.scale;
        b.squashV += 1.6;
        yield* this.paw(i % 2);
        w.knock(icon);
        yield* this.wait(this.between(0.28, 0.7));
      }
      b.dip = 0;
    }
    *sniff(x) {
      const b = this.body, p = b.pet, w = this.world, long = this.between(1.4, 2.6);
      try {
        for (let t = 0; t < long; t += this.dt) {
          const k = Math.min(1, t / 0.35, (long - t) / 0.3);
          p.eat(Math.max(0, 0.5 * k + 0.07 * Math.sin(t * 19)), 1);
          b.nod = p.bows ? 0 : 0.2 * k + 0.03 * Math.sin(t * 19);
          yield;
        }
      } finally {
        p.eat(0);
        b.nod = 0;
      }
      if (this.dice() < 0.4) {
        this.sign('ask');
        yield* this.wait(0.8);
      }
    }
    // From icon to icon.
    *hopAlong(icon) {
      const b = this.body, w = this.world, icons = w.icons, side = this.dice() < 0.5 ? -1 : 1, times = 2 + Math.floor(3 * this.dice());
      let at = icons.indexOf(icon);
      for (let i = 0; i < times && icons[at]; i++, at += side) {
        const to = icons[at].x + icons[at].width / 2;
        if (b.mode !== 'floor' || Math.abs(to - b.x) > 200 * w.scale) return;
        b.leap(to, b.floor.y, 30 * w.scale);
        yield* this.until(() => b.mode === 'floor', 2);
        w.knock(icons[at]);
        yield* this.wait(0.14);
      }
    }
    // The pointer interests it, or whatever else `p` is (see prey.js). Near enough to the floor it is prey.
    *watch(seconds, p = this.world.pointer) {
      const b = this.body, w = this.world;
      try {
        for (let t = 0; t < seconds && b.mode === 'floor' && !p.gone; t += this.dt) {
          const dx = p.x - b.x, above = b.floor.y - p.y;
          if (Math.abs(dx) > 14 && Math.sign(dx) !== b.facing) yield* this.face(Math.sign(dx));
          b.swayTo = clamp(dx / 30, -1, 1) * 4 * w.scale;
          if (above > -10 && above < 130 * w.scale && p.idle < 0.6 && Math.abs(dx) < 420 * w.scale && this.dice() < this.dt * (p.caught ? 3 : 1.1) * this.keen * w.zest) {
            b.swayTo = 0;
            return yield* this.chase(p);
          }
          yield;
        }
      } finally {
        b.swayTo = 0;
      }
    }
    *chase(p = this.world.pointer) {
      const b = this.body, w = this.world, s = w.scale;
      // Something on the floor is caught with the paws, anything else with the head.
      const got = () => {
        if (!p.caught) return false;
        const at = p.low ? { x: b.x + b.facing * b.reach * 0.6, y: b.y } : b.headAt();
        return Math.hypot(at.x - p.x, at.y - p.y) < 34 * s && p.caught(b);
      };
      // It crouches and wiggles first.
      for (let i = 0; i < 3; i++) {
        b.nod = 0.1;
        b.swayTo = (i % 2 ? 2.5 : -2.5) * s;
        yield* this.wait(0.13);
      }
      b.nod = b.swayTo = 0;
      const long = this.between(4, 9) * (this.lazy ? 0.5 : 1);
      for (let t = 0, next = 0; t < long && b.mode === 'floor'; t += this.dt) {
        const dx = p.x - b.x, above = b.floor.y - p.y, far = Math.abs(dx);
        if (p.gone || above > 260 * s || above < -60 || p.x < b.floor.x0 - 60 || p.x > b.floor.x1 + 60) break;
        next -= this.dt;
        if (p.low && next <= 0 && far > 48 * s && far < 150 * s && Math.sign(dx) === b.facing && this.dice() < 4 * this.dt) {
          // A leap, and it lands on it with all its paws. Or not.
          b.squashV += 2.5;
          yield* this.wait(0.1);
          if (b.mode !== 'floor') break;
          b.leap(clamp(p.x, b.floor.x0 + b.half, b.floor.x1 - b.half), b.floor.y, 24 * s);
          yield* this.until(() => b.mode === 'floor', 2);
          if (got()) yield* this.pin();
          next = this.between(0.4, 0.9);
        } else if (far > b.pet.reach() + 16 * s) b.lead(p.x - Math.sign(dx) * b.pet.reach() * 0.6, b.pet.dash());
        else if (next <= 0) {
          next = this.between(0.5, 1);
          if (Math.sign(dx) && Math.sign(dx) !== b.facing) yield* this.face(Math.sign(dx));
          if (above > b.tall * 0.9 && above < 190 * s) {
            // Too high for its paw: it jumps for it.
            b.squashV += 2.5;
            yield* this.wait(0.12);
            b.jump(clamp(dx * 2, -160, 160), -Math.sqrt(2 * 2300 * Math.min(above, 120 * s)));
            yield* this.until(() => got() || b.mode === 'floor', 2);
            yield* this.until(() => b.mode === 'floor', 2);
          } else {
            yield* this.paw(this.dice() < 0.5 ? 0 : 1);
            const hit = got();
            if (hit && p.low) yield* this.pin();
            if (!hit && p.low && this.may('puzzled', 9)) this.sign('ask'); // wasn't it here?
          }
        }
        yield;
      }
      yield* this.wait(0.4);
    }
    // It has it below its paws, for a moment.
    *pin() {
      const b = this.body;
      b.nod = 0.12;
      yield* this.wait(this.between(0.5, 1));
      b.nod = 0;
    }
    // Somebody scrolls: it comes running and goes round and round the pointer.
    *orbit(amount) {
      const b = this.body, w = this.world, p = w.pointer, s = w.scale;
      this.more = 1.2;
      let side = Math.sign(b.x - p.x) || 1;
      if (Math.abs(b.x - p.x) > 60 * s) yield* this.go(p.x + side * 44 * s, true);
      for (let i = 0; i < 8 && this.more > 0; i++) {
        side = -side;
        b.pet.wheel(amount);
        yield* this.go(p.x + side * 44 * s, true);
        this.more -= 0.5;
      }
      yield* this.wait(0.3);
    }
    *startle(side) {
      const b = this.body, w = this.world;
      this.sign('bang');
      b.jump(-side * 60, -430 * Math.sqrt(w.scale));
      yield* this.until(() => b.mode === 'floor', 2);
      yield* this.go(b.x - side * this.between(90, 210) * w.scale, true);
      yield* this.face(side);
      yield* this.wait(this.between(0.8, 1.8));
    }
    // A hand is on it: it holds still, and the longer it is stroked the more it likes it. In the end it falls asleep.
    *attend() {
      const b = this.body, w = this.world, p = w.pointer;
      let asleep = b.pet.dozing();
      if (!asleep) b.halt();
      b.still = true;
      this.nextHeart = 0.5;
      try {
        while (this.sinceHover < 0.9) {
          asleep = b.pet.dozing();
          const h = b.headAt(), much = clamp((this.strokes - 14) / 55, 0, 1), lean = clamp((p.x - h.x) / (h.r * 1.5), -1, 1);
          b.pet.stroke(asleep ? 0 : much, lean, p.x, p.y); // one that sleeps sleeps on
          b.swayTo = asleep ? 0 : lean * much * 5 * w.scale;
          this.nextHeart -= this.dt;
          if (much > 0.3) {
            this.loved += this.dt;
            b.touched();
            w.purr(this);
            if (this.nextHeart <= 0) this.heart();
          }
          if (!asleep && this.loved > 7) {
            b.pet.stroke(0);
            b.nap();
          }
          yield;
        }
      } finally {
        b.pet.stroke(0);
        b.still = false;
        b.swayTo = 0;
        this.loved = 0;
      }
      if (asleep) yield* this.wait(this.between(15, 40));
      else yield* this.watch(this.between(1, 3));
    }
    *boop() {
      const b = this.body;
      b.says('click');
      yield* this.face(Math.sign(this.world.pointer.x - b.x));
      yield* this.paw(0);
      yield* this.wait(0.7);
    }
    *recover(hit, floor) {
      const b = this.body, w = this.world;
      if (b.thrown || hit > 1500) {
        const h = b.headAt();
        for (let i = 0; i < 4; i++) w.effects.add('spark', h.x + this.between(-1, 1) * h.r * 1.4, h.y - h.r * this.between(0.7, 1.6), { size: w.scale * 0.9 });
        yield* this.wait(0.7);
        b.squashV += 2.4; // it shakes itself
        yield* this.wait(0.3);
      }
      yield* this.wait(0.5 + this.slow);
      yield* this.face(Math.sign(w.pointer.x - b.x));
      yield* this.wait(this.between(1, 2.5));
    }
  }

  globalScope.DockMind = Mind;
})(typeof window !== 'undefined' ? window : globalThis);
