// The furniture: a bowl that fills itself at meal times, and a bed for the night. Both stand on the Dock where somebody has
// put them, and can be moved by hand.
(function (globalScope) {
  const { Pets, DockEffects } = globalScope;
  const { clamp } = Pets, { minutes, within } = globalScope.Almanac;

  // Does the minute t come after a, and not after b? Over midnight too.
  const between = (a, t, b) => t != null && (t - a + 1440) % 1440 > 0 && (t - a + 1440) % 1440 <= (b - a + 1440) % 1440;

  // Something that stands on the home floor. `key` is its name in the settings, wide and tall are its size.
  class Piece {
    constructor(world, key, wide, tall) {
      Object.assign(this, { world, key, size: [wide, tall], held: false, lift: 0, liftV: 0, squash: 0, squashV: 0, alpha: 0 });
      this.at = 0.5;
    }
    get wide() {
      return this.size[0] * this.world.scale;
    }
    get tall() {
      return this.size[1] * this.world.scale;
    }
    get floor() {
      return this.world.floors[0];
    }
    get x() {
      const f = this.floor, h = this.wide / 2;
      return clamp(f.x0 + (f.x1 - f.x0) * this.at, f.x0 + h, Math.max(f.x0 + h, f.x1 - h));
    }
    get y() {
      return this.floor.y - this.lift;
    }
    spot() {
      return { left: this.x - this.wide / 2, right: this.x + this.wide / 2, top: this.y - this.tall - 4, bottom: this.y + 4 };
    }
    under(x, y) {
      const s = this.spot();
      return x > s.left && x < s.right && y > s.top && y < s.bottom;
    }
    grab(p) {
      this.held = true;
      this.off = p.x - this.x;
    }
    release() {
      this.held = false;
      this.world.tell('toys', { [this.key]: { at: Math.round(this.at * 1000) / 1000 } });
    }
    poke() {
      this.squashV += 4;
    }
    step(dt) {
      const w = this.world, f = this.floor, p = w.pointer;
      this.alpha += (1 - this.alpha) * (1 - Math.exp(-dt / 0.15));
      if (this.held) {
        this.at = clamp((p.x - this.off - f.x0) / (f.x1 - f.x0), 0.01, 0.99);
        this.lift += (clamp(f.y - p.y - this.tall * 0.3, 4, 400) - this.lift) * (1 - Math.exp(-dt / 0.05));
        this.liftV = 0;
      } else if (this.lift > 0) {
        this.liftV += 2000 * dt;
        this.lift -= this.liftV * dt;
        if (this.lift <= 0) {
          this.squashV += Math.min(5, this.liftV / 160);
          this.lift = this.liftV = 0;
          w.effects.dust(this.x, f.y, w.scale * 0.8);
        }
      }
      this.squashV += (-620 * this.squash - 24 * this.squashV) * dt;
      this.squash = clamp(this.squash + this.squashV * dt, -0.2, 0.25);
    }
    get rests() {
      return !this.held && !this.lift && Math.abs(this.squash) < 0.004 && this.alpha > 0.99;
    }
    box() {
      const h = this.wide / 2 + 8;
      return { left: this.x - h, right: this.x + h, top: this.y - this.tall * 1.9 - 8, bottom: this.y + 8 };
    }
    shade(ctx) {
      const far = Math.min(1, this.lift / 90);
      ctx.fillStyle = `rgba(20,16,26,${0.2 * (1 - far) * this.alpha})`;
      ctx.beginPath();
      ctx.ellipse(this.x, this.floor.y, this.wide * 0.52 * (1 - 0.3 * far), 2.6 * this.world.scale, 0, 0, 7);
      ctx.fill();
    }
    // Draws with 0, 0 where it stands, at size 1.
    paint(ctx, how) {
      const s = this.world.scale;
      ctx.save();
      ctx.globalAlpha *= this.alpha;
      ctx.translate(this.x, this.y);
      ctx.scale(s * (1 + this.squash * 0.5), s * (1 - this.squash));
      how.call(this, ctx);
      ctx.restore();
    }
  }

  class Bowl extends Piece {
    constructor(world) {
      super(world, 'bowl', 36, 13);
      this.level = 0;
      this.seats = {}; // -1 and 1: who eats on that side
      this.rain = 0;
    }
    // A click fills it.
    poke() {
      super.poke();
      if (this.level < 0.9) this.fill();
    }
    fill() {
      this.rain = 0.7;
    }
    step(dt) {
      super.step(dt);
      if (this.rain <= 0) return;
      const w = this.world, s = w.scale;
      this.rain -= dt;
      this.level = Math.min(1, this.level + dt * 1.6);
      if (w.dice() < dt * 40) w.effects.add('crumb', this.x + (w.dice() - 0.5) * 16 * s, this.y - (40 + 20 * w.dice()) * s, { vx: 0, vy: 90, life: 0.25, size: s * 1.2, colour: '#a8703a' });
    }
    get rests() {
      return super.rests && this.rain <= 0;
    }
    draw(ctx) {
      this.shade(ctx);
      this.paint(ctx, this.front);
    }
    front(ctx) {
      const body = () => {
        ctx.moveTo(-17, -12);
        ctx.quadraticCurveTo(-16, -1.5, -12, -0.8);
        ctx.lineTo(12, -0.8);
        ctx.quadraticCurveTo(16, -1.5, 17, -12);
        ctx.ellipse(0, -12, 17, 3.6, 0, 0, Math.PI, true);
      };
      // what is in it looks over the edge
      if (this.level > 0.02) {
        DockEffects.outlined(ctx, '#a8703a', () => {
          ctx.ellipse(0, -12, 13.5, 2.6 + 6.5 * this.level, 0, Math.PI, 0);
          ctx.closePath();
        }, 3);
        ctx.fillStyle = '#c58a4d';
        for (const [x, k] of [[-7, 0.45], [-1, 0.85], [6, 0.5], [2, 0.3], [-4, 0.15]]) {
          ctx.beginPath();
          ctx.ellipse(x, -12.4 - 6 * this.level * k, 1.9, 1.3, x, 0, 7);
          ctx.fill();
        }
      }
      DockEffects.outlined(ctx, '#5aa9e6', body, 3.4);
      if (this.level <= 0.02) {
        ctx.fillStyle = '#3c7fb5';
        ctx.beginPath();
        ctx.ellipse(0, -12, 14.6, 2.5, 0, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath();
      ctx.ellipse(-10.5, -6.4, 1.6, 3.6, -0.25, 0, 7);
      ctx.fill();
      // a paw on its side
      ctx.fillStyle = '#ffffff';
      for (const [x, y, rx, ry] of [[1, -4.2, 2.5, 2], [-2.3, -6.6, 1, 1.25], [0, -7.8, 1, 1.3], [2.4, -7.7, 1, 1.3], [4.5, -6.3, 1, 1.25]]) {
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, 7);
        ctx.fill();
      }
    }
  }

  class Bed extends Piece {
    constructor(world) {
      super(world, 'bed', 84, 20);
      this.booked = null; // who is on its way
      this.wasAt = 0;
    }
    get who() {
      return this.world.residents.find((r) => r.inside === this) || null;
    }
    grab(p) {
      const { who } = this;
      if (who) {
        who.mind.begin(null);
        who.jump((this.world.dice() < 0.5 ? -1 : 1) * 130, -380); // out of it, quickly
      }
      super.grab(p);
    }
    step(dt) {
      super.step(dt);
      const { who, x } = this;
      if (who && who.mode === 'floor') {
        if (Math.abs(who.x - this.wasAt) > this.wide * 0.45) Object.assign(who, { inside: null, perch: 0 }); // it has walked out
        else if (x !== this.wasAt) who.shift(x - this.wasAt);
      }
      this.wasAt = x;
    }
    drawBelow(ctx) {
      this.shade(ctx);
      this.paint(ctx, this.back);
      const { who } = this;
      if (who) who.draw(ctx);
      this.paint(ctx, this.front);
    }
    back(ctx) {
      DockEffects.outlined(ctx, '#e58aa0', () => ctx.ellipse(0, -13, 40, 9, 0, 0, 7), 3.4);
      ctx.fillStyle = '#fbe3e8';
      ctx.beginPath();
      ctx.ellipse(0, -12, 32, 5.6, 0, 0, 7);
      ctx.fill();
    }
    front(ctx) {
      DockEffects.outlined(ctx, '#f2a3b5', () => {
        ctx.moveTo(-40, -13);
        ctx.quadraticCurveTo(-42, -0.5, -30, -0.5);
        ctx.lineTo(30, -0.5);
        ctx.quadraticCurveTo(42, -0.5, 40, -13);
        ctx.quadraticCurveTo(34, -5.5, 0, -5.5);
        ctx.quadraticCurveTo(-34, -5.5, -40, -13);
      }, 3.4);
      ctx.strokeStyle = 'rgba(255,255,255,.75)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2.4, 2.4]);
      ctx.beginPath();
      ctx.moveTo(-35, -6);
      ctx.quadraticCurveTo(0, 0.6, 35, -6);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  class Home {
    constructor(world) {
      this.world = world;
      this.bowl = this.bed = null;
      this.minute = null;
    }
    get toys() {
      return this.world.settings.toys;
    }
    configure() {
      for (const [key, Kind] of [['bowl', Bowl], ['bed', Bed]]) {
        const how = this.toys[key];
        if (!how.on) {
          if (key === 'bed' && this.bed && this.bed.who) this.bed.who.drop();
          this[key] = null;
        } else {
          if (!this[key]) this[key] = new Kind(this.world);
          if (!this[key].held) this[key].at = how.at;
        }
      }
    }
    hear(ev) {
      if (ev.kind !== 'play' || ev.what !== 'feed' || !this.bowl) return;
      // By hand, out of the menu of this one. Out of the menu of the tray it is for anybody, and somebody is always called.
      const w = this.world, can = w.residents.filter((r) => r.pet && r.mode !== 'hand' && !r.covered);
      this.serve(can.find((r) => r.index === ev.index) || can[Math.floor(w.dice() * can.length)]);
    }
    get all() {
      return this.world.floors.length ? [this.bed, this.bowl].filter(Boolean) : [];
    }
    under(x, y) {
      return this.bowl && this.bowl.under(x, y) ? this.bowl : null;
    }
    underBelow(x, y) {
      return this.bed && this.bed.under(x, y) ? this.bed : null;
    }
    get night() {
      const { bed } = this.toys;
      return bed.on && within(bed.from, bed.to, this.world.now());
    }

    // The bowl is filled, and everybody finds that it was about time. One that is called comes from wherever it is.
    serve(called) {
      const { bowl } = this, all = this.world.residents, seats = [-1, 1].filter((side) => !bowl.seats[side] || bowl.seats[side] === called);
      bowl.fill();
      for (const { mind } of all) mind.hunger = Math.max(mind.hunger, 0.85);
      const guests = all.filter((r) => r !== called && r.mind.free && r.floor === bowl.floor);
      for (const r of [called, ...guests].filter(Boolean).slice(0, seats.length)) r.mind.begin(this.dine(r.mind, r === called), 'dine');
    }
    // The side of the bowl one would eat at.
    seatFor(b) {
      const near = b.x < this.bowl.x ? -1 : 1, side = this.bowl.seats[near] && this.bowl.seats[near] !== b ? -near : near;
      return { side, taken: !!this.bowl.seats[side] && this.bowl.seats[side] !== b };
    }

    whims(mind) {
      const b = mind.body, { bowl, bed } = this, out = [], home = this.world.floors[0];
      if (b.floor !== home) return out;
      if (bowl) {
        if (bowl.level > 0.03 && mind.hunger > 0.15 && !this.seatFor(b).taken) out.push(['dine', 14 * mind.hunger, () => this.dine(mind)]);
        else if (bowl.level <= 0.03 && mind.hunger > 0.75) out.push(['beg', 1.4, () => this.beg(mind)]);
      }
      const night = this.night, free = bed && !bed.held && [null, b].includes(bed.who) && [null, b].includes(bed.booked);
      if (b.inside) return [night || mind.energy < 0.4 ? ['bed', 1e3, () => this.sleepInBed(mind, night)] : ['up', 1e3, () => this.getUp(mind)]];
      if (free) out.push(['bed', night ? 300 : mind.energy < 0.5 ? 9 * (1 - mind.energy) : 0.15, () => this.sleepInBed(mind, night)]);
      if (night && !free) out.push(['night', 14, () => mind.nap(mind.between(240, 600))]);
      return out;
    }
    *dine(mind, called = false) {
      const b = mind.body, w = this.world, { bowl } = this, { side, taken } = this.seatFor(b);
      if (taken) return;
      bowl.seats[side] = b;
      try {
        if (called) yield* mind.come();
        yield* mind.go(bowl.x + side * (b.reach * 0.95 + bowl.wide * 0.3), mind.hunger > 0.6);
        yield* mind.face(-side);
        yield* mind.until(() => bowl.rain <= 0, 2);
        if (Math.abs(b.x - bowl.x) > b.reach * 1.5 + bowl.wide * 0.6) return;
        yield* w.part('Toys').eat(mind, 9, () => {
          bowl.level = Math.max(0, bowl.level - mind.dt * 0.06);
          mind.hunger = Math.max(0, mind.hunger - mind.dt * 0.13);
          mind.energy = Math.min(1, mind.energy + mind.dt * 0.01);
          return bowl === this.bowl && !bowl.held && bowl.level > 0 && mind.hunger > 0;
        }, { x: bowl.x, get y() { return bowl.y - bowl.tall * 0.7; } });
      } finally {
        if (bowl.seats[side] === b) bowl.seats[side] = null;
      }
      if (mind.hunger < 0.3) mind.heart();
      yield* mind.wait(mind.between(0.8, 2.5));
    }
    // Sits by the empty bowl and looks at whoever could do something about it.
    *beg(mind) {
      const b = mind.body, w = this.world, { bowl } = this, { side } = this.seatFor(b);
      yield* mind.go(bowl.x + side * (b.reach + bowl.wide * 0.6));
      yield* mind.face(-side);
      b.nod = 0.14;
      yield* mind.wait(0.8);
      b.nod = 0;
      mind.sign('ask');
      yield* mind.face(Math.sign(w.pointer.x - b.x));
      yield* mind.wait(mind.between(4, 9));
    }
    *sleepInBed(mind, night) {
      const b = mind.body, w = this.world, { bed } = this, f = b.floor;
      bed.booked = b;
      try {
        if (b.inside !== bed) {
          const side = Math.sign(bed.x - b.x) || 1;
          yield* mind.go(bed.x - side * (bed.wide / 2 + b.half * 0.7));
          yield* mind.face(Math.sign(bed.x - b.x));
          if (bed !== this.bed || bed.held || bed.who || b.mode !== 'floor' || b.floor.y !== w.floors[0].y || Math.abs(b.x - bed.x) > bed.wide * 1.3) return;
          b.squashV += 2.5;
          yield* mind.wait(0.16);
          b.leap(bed.x, f.y, bed.tall + 8 * w.scale);
          b.inside = bed;
          yield* mind.until(() => b.mode === 'floor', 2);
          bed.squashV += 3;
          b.perch = 10 * w.scale;
          b.still = true;
          yield* mind.wait(0.5);
          yield* mind.face(-b.facing); // once round, as they do
          yield* mind.wait(0.4);
        }
        b.still = true;
        yield* mind.nap(night ? mind.between(900, 1800) : mind.between(60, 150));
      } finally {
        bed.booked = null;
        b.still = false;
      }
    }
    *getUp(mind) {
      const b = mind.body, { bed } = this, f = b.floor, side = bed.x - f.x0 > f.x1 - bed.x ? -1 : 1;
      if (b.asleep) yield* mind.wakeUp();
      yield* mind.face(side);
      b.squashV += 2.5;
      yield* mind.wait(0.16);
      b.leap(bed.x + side * (bed.wide / 2 + b.half * 1.1), f.y, bed.tall + 4 * this.world.scale);
      yield* mind.until(() => b.mode === 'floor', 2);
      yield* mind.wait(mind.between(0.5, 1.5));
    }

    // ---- time and the picture
    step(dt) {
      // Meal times that have come since the last look are not missed, even if the computer has slept over one.
      const w = this.world, now = w.now(), minute = now.getHours() * 60 + now.getMinutes(), last = this.minute;
      if (this.bowl && last != null && minute !== last && w.residents.length && this.toys.bowl.times.some((t) => between(last, minutes(t), minute))) this.serve();
      this.minute = minute;
      for (const p of this.all) p.step(dt);
    }
    patience() {
      return this.all.every((p) => p.rests) ? Infinity : 0;
    }
    bounds() {
      return this.all.map((p) => p.box());
    }
    drawBelow(ctx) {
      if (this.bed && this.all.length) this.bed.drawBelow(ctx);
    }
    draw(ctx) {
      if (this.bowl && this.all.length) this.bowl.draw(ctx);
    }
  }

  globalScope.DockWorld.PARTS.push(Home);
})(typeof window !== 'undefined' ? window : globalThis);
