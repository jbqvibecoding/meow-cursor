// What the pets run after, beside the pointer and the feather: a dot of light on the floor, a mouse with a spring, and a
// butterfly that also comes by itself on a fine day. Each of them has `prey`, and that is to a pet what the pointer is:
// { x, y, idle, low, gone, caught(who) }. low = it is on the floor; caught() says that a paw is on it, and gives back whether
// that was a hit.
(function (globalScope) {
  const { Pets, DeskModel, DockEffects } = globalScope;
  const { clamp } = Pets;
  const TURN = Math.PI * 2, GRAVITY = 1700;
  const around = (x, y, r) => ({ left: x - r, right: x + r, top: y - r, bottom: y + r });

  // ---- a red dot, as of a laser. It lies on the floor below the pointer, and nobody can catch it.
  class Dot {
    constructor(world) {
      const me = Object.assign(this, { name: 'dot', world, age: 0, x: world.pointer.x, y: 0 });
      this.prey = {
        low: true,
        idle: 0,
        gone: false,
        get x() { return me.x; },
        get y() { return me.y - 2; },
        caught: () => false
      };
      this.step(0);
    }
    step(dt) {
      const w = this.world, p = w.pointer, f = w.floors[0], t = (this.age += dt), s = w.scale;
      this.prey.idle = p.idle < 8 ? 0 : p.idle; // a hand is never quite still, and that is enough for a while
      const to = clamp(p.x + (1.7 * Math.sin(t * 7.3) + 1.1 * Math.sin(t * 17)) * s, w.left + 6, w.right - 6);
      this.x += (to - this.x) * (dt ? 1 - Math.exp(-dt / 0.035) : 1);
      // Over the Dock itself it lies on its upper edge.
      this.y = w.landing(this.x, this.x > f.x0 && this.x < f.x1 ? Math.min(p.y, f.y - 1) : p.y);
    }
    box() {
      return around(this.x, this.y, 17 * this.world.scale);
    }
    draw(ctx) {
      const s = this.world.scale, glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 15);
      glow.addColorStop(0, 'rgba(255,60,50,.75)');
      glow.addColorStop(0.35, 'rgba(255,45,40,.28)');
      glow.addColorStop(1, 'rgba(255,30,30,0)');
      ctx.save();
      ctx.globalAlpha *= Math.min(1, this.age * 8);
      ctx.translate(this.x, this.y - 1.5 * s);
      ctx.scale(s, s * 0.62);
      ctx.fillStyle = glow;
      ctx.fillRect(-15, -15, 30, 30);
      for (const [r, colour] of [[4.6, '#ff2b24'], [2, '#ffd9d4']]) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // ---- a mouse with a spring and a key. It runs until the spring has run down; a click winds it up again.
  const RUNS = 24, WAITS = 25; // seconds
  class Clockwork {
    constructor(world) {
      const me = Object.assign(this, { name: 'mouse', world, age: 0, alpha: 0, spring: 1, side: world.dice() < 0.5 ? -1 : 1, held: false, pinned: 0, slip: 0, still: 0, key: 0, turned: 0, lean: 0 });
      this.home();
      this.prey = {
        low: true,
        get idle() { return me.spring > 0 && !me.held ? 0 : 99; },
        get gone() { return me.gone; },
        get x() { return me.x; },
        get y() { return me.y - 6 * world.scale; },
        caught: (b) => this.caught(b)
      };
    }
    get gone() {
      return this.still > WAITS;
    }
    get half() {
      return 15 * this.world.scale;
    }
    home() {
      const f = this.world.floors[0];
      Object.assign(this, { x: f.x0 + (f.x1 - f.x0) * (0.2 + 0.6 * this.world.dice()), y: f.y - 120 * this.world.scale, vx: 0, vy: 0, floor: null });
    }
    wind() {
      Object.assign(this, { spring: 1, still: 0, pinned: 0 });
    }

    // ---- the hand
    spot() {
      const s = this.world.scale;
      return { left: this.x - 18 * s, right: this.x + 18 * s, top: this.y - 24 * s, bottom: this.y + 3 };
    }
    under(x, y) {
      const b = this.spot();
      return x > b.left && x < b.right && y > b.top && y < b.bottom;
    }
    grab() {
      Object.assign(this, { held: true, floor: null, pinned: 0, vx: 0, vy: 0 });
    }
    release() {
      const p = this.world.pointer;
      Object.assign(this, { held: false, vx: clamp(p.vx, -900, 900), vy: clamp(p.vy, -900, 900) });
      if (Math.abs(p.vx) > 60) this.side = Math.sign(p.vx);
      this.wind();
    }
    poke() {
      this.wind();
      Object.assign(this, { floor: null, vy: -220 });
    }

    // A paw lies on it: the wheels spin, and in a moment it gets away.
    caught(b) {
      const w = this.world;
      if (this.held || this.pinned > 0 || this.slip > 0 || this.spring <= 0 || !this.floor) return false;
      this.pinned = 0.6 + 0.7 * w.dice();
      this.slip = 1.6; // it gets away first
      this.side = b.facing;
      w.effects.add('star', this.x, this.y - 8 * w.scale, { size: w.scale });
      if (w.dice() < 0.35) b.mind.heart();
      return true;
    }
    step(dt) {
      const w = this.world, p = w.pointer, s = w.scale;
      this.age += dt;
      this.alpha += (1 - this.alpha) * (1 - Math.exp(-dt / 0.12));
      const goes = this.spring > 0 && !this.held;
      if (goes) this.key += dt * (2 + 9 * this.spring) * (this.pinned > 0 ? 2 : 1);
      if (this.held) {
        const k = 1 - Math.exp(-dt / 0.03);
        this.x += (p.x - this.x) * k;
        this.y += (p.y + 10 * s - this.y) * k;
      } else if (this.floor) this.run(dt);
      else this.fall(dt);
      this.lean += ((this.held ? -0.5 : this.pinned > 0 ? 0.12 * Math.sin(this.age * 70) : 0) - this.lean) * (1 - Math.exp(-dt / 0.05));
    }
    run(dt) {
      const w = this.world, s = w.scale, f = w.floors.find((o) => o.kind === this.floor.kind && o.win === this.floor.win && Math.abs(o.y - this.floor.y) < 1.5 && this.x > o.x0 - 10 && this.x < o.x1 + 10);
      if (!f) return void (this.floor = null);
      this.floor = f;
      this.y = f.y;
      this.turned -= dt;
      if (this.pinned > 0) {
        this.pinned -= dt;
        this.vx = 0;
      } else if (this.spring > 0) {
        this.slip -= dt;
        this.spring -= dt / RUNS;
        const here = (r) => r.pet && r.floor && r.floor.y === f.y && (r.x - this.x) * this.side > 0 && Math.abs(r.x - this.x) < 62 * s;
        if (this.turned <= 0 && ((w.residents.some(here) && w.dice() < 5 * dt) || w.dice() < 0.22 * dt)) this.turn();
        this.vx += (this.side * (95 + 145 * Math.max(0, this.spring)) * s - this.vx) * (1 - Math.exp(-dt / 0.14));
      } else {
        this.vx *= Math.exp(-dt / 0.12);
        this.still += dt;
        if (this.gone) for (let i = 0; i < 4; i++) w.effects.add('puff', this.x + (w.dice() - 0.5) * 20 * s, this.y - w.dice() * 14 * s, { size: s });
      }
      this.x += this.vx * dt;
      for (const [end, side] of [[f.x0 + this.half, 1], [f.x1 - this.half, -1]]) {
        if ((end - this.x) * side <= 0) continue;
        this.x = end;
        this.side = side;
        this.vx *= -0.3;
        this.turned = 0.8;
      }
    }
    turn() {
      this.side = -this.side;
      this.turned = 0.8;
    }
    fall(dt) {
      const w = this.world, y0 = this.y;
      this.vy = Math.min(2200, this.vy + GRAVITY * dt);
      this.x = clamp(this.x + this.vx * dt, w.left + this.half, w.right - this.half);
      this.y += this.vy * dt;
      if (this.y > w.bottom + 200) return this.home();
      const f = this.vy > 0 && DeskModel.floorBelow(w.floors, this.x, y0, this.y);
      if (!f) return;
      this.y = f.y;
      if (this.vy > 260) {
        this.vy *= -0.3;
        this.vx *= 0.6;
      } else Object.assign(this, { floor: f, vy: 0 });
    }
    get rests() {
      return !!this.floor && !this.held && this.spring <= 0 && Math.abs(this.vx) < 1;
    }
    box() {
      const s = this.world.scale;
      return { left: this.x - 30 * s, right: this.x + 30 * s, top: this.y - 30 * s, bottom: this.y + 9 * s };
    }
    draw(ctx) {
      const s = this.world.scale, { outlined, drawn } = DockEffects, hop = this.floor && this.spring > 0 && this.pinned <= 0 ? Math.abs(Math.sin(this.age * 21)) * 1.1 : 0;
      ctx.save();
      ctx.globalAlpha *= this.alpha * Math.min(1, (WAITS - this.still) / 0.5);
      ctx.translate(this.x, this.y);
      ctx.scale(s * this.side, s);
      if (this.floor) {
        ctx.fillStyle = 'rgba(20,16,26,.2)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 15, 2.4, 0, 0, 7);
        ctx.fill();
      }
      ctx.translate(0, -hop);
      ctx.rotate(this.lean);
      // the tail, the key (one sees it turn: it gets narrow and wide), the body, an ear, the eye, the nose
      drawn(ctx, '#c98a86', 1.5, () => {
        ctx.moveTo(-12, -4);
        ctx.bezierCurveTo(-19, -3, -19, -12 + 2 * Math.sin(this.age * 9), -25, -8 + 3 * Math.sin(this.age * 9 + 1));
      });
      drawn(ctx, '#d9a53a', 1.8, () => {
        ctx.moveTo(-3, -12);
        ctx.lineTo(-3, -18);
      });
      const wide = 0.25 + 0.75 * Math.abs(Math.cos(this.key));
      for (const side of [-1, 1]) outlined(ctx, '#eec052', () => ctx.ellipse(-3 + side * 3.3 * wide, -20, 3.4 * wide, 3, 0, 0, 7), 2);
      outlined(ctx, '#9aa3b5', () => {
        ctx.moveTo(15, -4.5);
        ctx.quadraticCurveTo(7, -14.5, -4, -13.5);
        ctx.quadraticCurveTo(-14, -12.5, -14, -4);
        ctx.quadraticCurveTo(-14, -1.5, -11, -1.5);
        ctx.lineTo(12, -1.5);
        ctx.quadraticCurveTo(15, -1.6, 15, -4.5);
      }, 2.8);
      outlined(ctx, '#f3b8c2', () => ctx.ellipse(3, -12.6, 3.4, 3.7, -0.3, 0, 7), 2);
      for (const [x, y, r, colour] of [[8.6, -7, 1.35, '#2b2f3d'], [9, -7.4, 0.45, '#fff'], [15, -4.6, 1.5, '#ef7f93'], [-8, -1.6, 2.3, '#555d70'], [7, -1.6, 2.3, '#555d70']]) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // ---- a butterfly. It looks around above the Dock, rests on the head of one that holds still, and flies on when its time
  // is over or when they have hit at it too often.
  const WINGS = [['#ffc53d', '#ff9a3d'], ['#7db8ff', '#4f83f1'], ['#ff9ec4', '#f0679e'], ['#fff6df', '#f3cf8a'], ['#b79bff', '#8d6af0']];
  class Butterfly {
    constructor(world) {
      const f = world.floors[0], s = world.scale, side = world.dice() < 0.5 ? -1 : 1, me = this;
      Object.assign(this, { name: 'butterfly', world, age: 0, alpha: 0, seed: world.dice() * 9, colours: WINGS[Math.floor(world.dice() * WINGS.length) % WINGS.length] });
      const from = side < 0 ? f.x0 : f.x1;
      Object.assign(this, { x: clamp(from + side * 60 * s, world.left + 20, world.right - 20), y: Math.max(world.top + 20, f.y - 190 * s), vx: 0, vy: 0, beat: 0, scared: 0, hits: 0, next: 0, seat: null, want: null, sitFor: 0 });
      this.stays = 45 + 35 * world.dice(); // seconds
      this.prey = {
        low: false,
        get idle() { return me.seat ? 99 : 0; },
        get gone() { return me.leaves; },
        get x() { return me.x; },
        get y() { return me.y; },
        caught: (b) => this.caught(b)
      };
    }
    get leaves() {
      return this.age > this.stays || this.hits > 3;
    }
    get gone() {
      return this.leaves && this.alpha < 0.02;
    }
    between(a, b) {
      return a + (b - a) * this.world.dice();
    }
    top(r) {
      const h = r.headAt();
      return { x: h.x + r.facing * h.r * 0.15, y: h.y - h.r * 0.98 };
    }
    // A paw has touched it: nothing has happened, but now it is careful.
    caught(b) {
      if (this.scared > 0) return false;
      this.hits++;
      this.fright(b.facing);
      this.world.effects.add('star', this.x, this.y, { size: this.world.scale });
      return true;
    }
    fright(side) {
      const s = this.world.scale;
      Object.assign(this, { seat: null, want: null, scared: 1.1, next: 1.1, vx: side * 170 * s, vy: -250 * s });
      this.goal = { x: this.x + side * 160 * s, y: Math.max(this.world.top + 20, this.y - 110 * s) };
    }
    choose() {
      const w = this.world, f = w.floors[0], s = w.scale;
      this.next = this.between(1.6, 3.6);
      this.want = null;
      if (this.leaves) return void (this.goal = { x: this.x + (this.vx < 0 ? -1 : 1) * 140 * s, y: this.y - 400 * s });
      const calm = w.residents.filter((r) => r.pet && r.mode === 'floor' && !r.covered && !r.inside && Math.abs(r.speed) < 2 && !r.mind.hoverFor && !['wand', 'butterfly', 'party'].includes(r.mind.doing));
      if (calm.length && this.age > 6 && w.dice() < 0.4) {
        this.want = calm[Math.floor(w.dice() * calm.length) % calm.length];
        this.next = 6;
      }
      this.goal = { x: clamp(this.x + this.between(-280, 280) * s, f.x0 + 20, f.x1 - 20), y: Math.max(w.top + 20, f.y - this.between(50, 150) * s) };
    }
    step(dt) {
      const w = this.world, s = w.scale;
      this.age += dt;
      this.scared = Math.max(0, this.scared - dt);
      if (this.leaves && this.goal && !this.going) {
        this.going = true;
        this.seat = null;
        this.choose();
      }
      this.alpha = clamp(this.alpha + (this.leaves && this.age > 1 ? -dt / 2.2 : dt / 0.5), 0, 1);
      if (this.seat) return this.sit(dt);
      if (!this.goal || (this.next -= dt) <= 0) this.choose();
      if (this.want && (!this.want.pet || this.want.mode !== 'floor' || Math.abs(this.want.speed) > 20)) this.choose();
      const to = this.want ? this.top(this.want) : this.goal, dx = to.x - this.x, dy = to.y - this.y, far = Math.hypot(dx, dy) || 1;
      if (this.want && far < 7 * s) {
        Object.assign(this, { seat: this.want, want: null, sitFor: this.between(4, 9), vx: 0, vy: 0 });
        return w.part('Toys').visited(this.seat, this);
      }
      // It never flies straight, except at the end, where it wants to sit down.
      const fast = (this.scared > 0 ? 210 : 88) * s * Math.min(1, far / (26 * s) + 0.25), stray = this.want ? Math.min(1, far / (70 * s)) : 1, t = this.age + this.seed, k = 1 - Math.exp(-dt / 0.22);
      this.vx += ((dx / far) * fast + 52 * s * stray * Math.sin(t * 2.3) - this.vx) * k;
      this.vy += ((dy / far) * fast + 74 * s * stray * Math.sin(t * 5.7) - this.vy) * k;
      this.x = clamp(this.x + this.vx * dt, w.left + 12, w.right - 12);
      this.y = Math.min(this.y + this.vy * dt, w.floors[0].y - 9 * s);
      this.beat += dt * (this.scared > 0 ? 34 : 21);
    }
    sit(dt) {
      const r = this.seat;
      if (!r.pet || r.mode !== 'floor' || r.covered || r.held || Math.abs(r.speed) > 30) return this.fright(this.world.dice() < 0.5 ? -1 : 1);
      Object.assign(this, this.top(r));
      this.beat += dt * 2.2;
      if ((this.sitFor -= dt) <= 0) this.fright(r.facing);
    }
    patience() {
      return this.seat ? 1 / 24 : 0;
    }
    box() {
      return around(this.x, this.y, 15 * this.world.scale);
    }
    draw(ctx) {
      const s = this.world.scale * 1.05, open = this.seat ? 0.25 + 0.7 * Math.sin(this.beat) ** 2 : 0.16 + 0.84 * Math.abs(Math.cos(this.beat));
      ctx.save();
      ctx.globalAlpha *= this.alpha;
      ctx.translate(this.x, this.y - (this.seat ? 4 * s : 0));
      ctx.rotate(clamp(this.vx / (260 * this.world.scale), -0.5, 0.5));
      ctx.scale(s, s);
      const wings = (colour, edge, parts) => {
        for (const side of [-1, 1]) for (const [x, y, rx, ry, turn] of parts) DockEffects.outlined(ctx, colour, () => ctx.ellipse(side * x * open, y, rx * open, ry, side * turn * open, 0, TURN), edge);
      };
      wings(this.colours[1], 2.4, [[4.2, 3.4, 3.4, 4, -0.5]]);
      wings(this.colours[0], 2.4, [[5.4, -2.6, 4.6, 5.4, 0.6]]);
      for (const side of [-1, 1]) {
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.beginPath();
        ctx.ellipse(side * 6.4 * open, -3.6, 1.5 * open, 1.8, 0, 0, 7);
        ctx.fill();
      }
      ctx.strokeStyle = ctx.fillStyle = '#4a3b46';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        ctx.moveTo(0, -4.5);
        ctx.quadraticCurveTo(side * 1.2, -8, side * 3, -8.6);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, 1.15, 5, 0, 0, 7);
      ctx.fill();
      ctx.restore();
    }
  }

  globalScope.DockPrey = { Dot, Clockwork, Butterfly };
})(typeof window !== 'undefined' ? window : globalThis);
