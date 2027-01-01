// Things to play with: a ball that lies around and can be thrown, treats and catnip that fall from above, a feather on a
// string, and what moves by itself (prey.js).
(function (globalScope) {
  const { Pets, DeskModel, DockEffects, DockPrey } = globalScope;
  const { clamp } = Pets;
  const GRAVITY = 1700;

  // ---- the ball. Its physics and its looks are those of pet-cursor-win's src/yarn.rs (MIT License, see NOTICE.txt), here seen
  // from the side. One looks down on it a little: sine and cosine of 22 degrees.
  const SE = 0.3746066, CE = 0.9271839;
  const BALLS = {
    yarn: { r: 10.5, wall: 0.72, floor: 0.42 },
    rubber: { r: 8.5, wall: 0.82, floor: 0.6 },
    tennis: { r: 9, wall: 0.8, floor: 0.6 }
  };
  // The threads on a ball of yarn: arcs on a sphere, five on each of its six sides.
  const STRANDS = [];
  for (let t = 0; t < 3; t++) {
    for (const q of [1, -1]) {
      for (let m = -2; m <= 2; m++) {
        const p = (t + 1) % 3, o = 3 - t - p, j = m * 0.27, u = Math.sqrt(1 - j * j), arc = [];
        for (let i = -9; i <= 9; i++) {
          const k = (i / 9) * 0.86, n = [0, 0, 0];
          n[p] = j;
          n[t] = q * u * Math.cos(k);
          n[o] = u * Math.sin(k);
          if (Math.abs(n[t]) >= Math.max(Math.abs(n[p]), Math.abs(n[o])) - 0.03) arc.push(n);
        }
        if (arc.length > 1) STRANDS.push(arc);
      }
    }
  }
  // The seam of a tennis ball.
  const SEAM = Array.from({ length: 97 }, (_, i) => {
    const t = (i / 96) * Math.PI * 2, a = 0.56, b = 0.44;
    const n = [a * Math.cos(t) + b * Math.cos(3 * t), a * Math.sin(t) - b * Math.sin(3 * t), 2 * Math.sqrt(a * b) * Math.sin(2 * t)], l = Math.hypot(...n);
    return n.map((v) => v / l);
  });
  // The holes of the rubber ball: the corners of an icosahedron.
  const PHI = (1 + Math.sqrt(5)) / 2, UNIT = 1 / Math.hypot(1, PHI), HOLES = [];
  for (const a of [UNIT, -UNIT]) for (const b of [PHI * UNIT, -PHI * UNIT]) HOLES.push([0, a, b], [a, b, 0], [b, 0, a]);

  // A thread with weight, tied to one point.
  class Rope {
    constructor(x, y, parts, long) {
      this.long = long; // of one part
      this.p = Array.from({ length: parts }, (_, i) => ({ x: x + i * long * 0.6, y, px: x + i * long * 0.6, py: y }));
    }
    step(dt, x, y, floor, pull = GRAVITY) {
      for (const q of this.p) {
        const vx = (q.x - q.px) * 0.985, vy = (q.y - q.py) * 0.985;
        q.px = q.x;
        q.py = q.y;
        q.x += vx;
        q.y += vy + pull * dt * dt;
      }
      const tied = { x, y };
      for (let i = 0; i < 8; i++) {
        let a = tied;
        for (const q of this.p) {
          const dx = q.x - a.x, dy = q.y - a.y, d = Math.hypot(dx, dy) || 1, off = (d - this.long) / d;
          if (off > 0) {
            const k = a === tied ? 1 : 0.5; // the hand does not give way
            q.x -= dx * off * k;
            q.y -= dy * off * k;
            if (a !== tied) {
              a.x += dx * off * k;
              a.y += dy * off * k;
            }
          }
          a = q;
        }
      }
      for (const q of this.p) {
        if (q.y <= floor) continue;
        q.y = floor;
        q.px += (q.x - q.px) * 0.35; // it drags over the floor
      }
    }
    trace(ctx, x, y) {
      const p = this.p;
      ctx.moveTo(x, y);
      for (let i = 0; i < p.length - 1; i++) ctx.quadraticCurveTo(p[i].x, p[i].y, (p[i].x + p[i + 1].x) / 2, (p[i].y + p[i + 1].y) / 2);
      ctx.lineTo(p[p.length - 1].x, p[p.length - 1].y);
    }
  }

  class Ball {
    constructor(world, kind) {
      Object.assign(this, { world, kind, like: BALLS[kind], held: false, holder: null, fun: 0, byHand: false });
      this.turn = [0.8, 0.36, 0.48, -0.6, 0.48, 0.64, 0, -0.8, 0.6];
      this.home();
      this.tail = kind === 'yarn' ? new Rope(this.x, this.y, 13, this.r * 0.26) : null;
    }
    get r() {
      return this.like.r * this.world.scale;
    }
    // It comes from above, somewhere over the Dock.
    home() {
      const f = this.world.floors[0];
      Object.assign(this, { x: f.x0 + (f.x1 - f.x0) * (0.2 + 0.6 * this.world.dice()), y: f.y - 150 * this.world.scale, vx: 0, vy: 0, floor: null, lost: 0, alpha: 0 });
      if (this.tail) this.tail = new Rope(this.x, this.y, 13, this.r * 0.26);
    }
    // It rolls so far.
    spin(dx, dy = 0) {
      const m = Math.hypot(dx, dy);
      if (m < 1e-4) return;
      const a = m / Math.max(1, this.r), j = dy / m, u = -dx / m, s = Math.sin(a), c = Math.cos(a), k = 1 - c, v = this.turn;
      const n = [k * j * j + c, -s * u, k * j * u, s * u, c, -s * j, k * j * u, s * j, k * u * u + c];
      this.turn = v.map((_x, i) => n[i - (i % 3)] * v[i % 3] + n[i - (i % 3) + 1] * v[3 + (i % 3)] + n[i - (i % 3) + 2] * v[6 + (i % 3)]);
    }
    kick(vx, vy) {
      const s = Math.sqrt(this.world.scale);
      this.vx = clamp(this.vx * 0.2 + vx * s, -1500, 1500);
      this.vy = vy * s;
      this.floor = null;
    }

    // ---- the hand
    spot() {
      const r = this.r + 3;
      return { left: this.x - r, right: this.x + r, top: this.y - 2 * this.r - 3, bottom: this.y + 3 };
    }
    under(x, y) {
      return !this.holder && Math.hypot(x - this.x, y - this.y + this.r) < this.r + 4;
    }
    grab(p) {
      Object.assign(this, { held: true, holder: null, floor: null, hx: p.x, hy: p.y, vx: 0, vy: 0 });
      this.touchedAt = this.world.time;
    }
    release() {
      const much = Math.min(1, 1700 / (Math.hypot(this.vx, this.vy) || 1));
      Object.assign(this, { held: false, vx: this.vx * much, vy: this.vy * much, byHand: true, from: this.x });
      this.excite(14);
    }
    poke() {
      const p = this.world.pointer;
      this.kick((Math.sign(this.x - p.x) || 1) * (160 + 260 * this.world.dice()), -420);
      this.byHand = false;
      this.excite(10);
    }
    excite(seconds) {
      this.fun = seconds;
      this.touchedAt = this.world.time;
      const toys = this.world.part('Toys');
      for (const r of this.world.residents) if (r.mind.free && this.world.dice() < 0.45 + 0.5 * r.mind.keen) r.mind.begin(toys.playBall(r.mind), 'ball');
    }

    // ---- time
    step(dt) {
      const w = this.world, p = w.pointer, r = this.r;
      this.fun = Math.max(0, this.fun - dt);
      this.alpha += (1 - this.alpha) * (1 - Math.exp(-dt / 0.15));
      if (this.held) {
        const soft = 1 - Math.exp(-dt / 0.05), vx = (p.x - this.hx) / dt, vy = (p.y - this.hy) / dt, ease = 1 - Math.exp(-dt / 0.03), x = this.x, y = this.y;
        this.vx += (vx - this.vx) * soft;
        this.vy += (vy - this.vy) * soft;
        this.hx = p.x;
        this.hy = p.y;
        this.x += (p.x - this.x) * ease;
        this.y += (p.y + r - this.y) * ease;
        this.spin((this.x - x) * 0.65, (this.y - y) * 0.65);
      } else if (this.holder) {
        const b = this.holder;
        if (!b.pet || b.held) this.holder = null;
        else {
          const h = b.headAt(), x = this.x;
          this.x = h.x + b.facing * h.r * 0.8;
          this.y = h.y + h.r * 0.62 + r;
          this.vx = this.vy = 0;
          this.spin((this.x - x) * 0.4);
        }
      } else if (this.floor) this.roll(dt);
      else this.fly(dt);
      if (this.tail) this.tail.step(Math.min(dt, 1 / 30), this.x, this.y - r * (this.floor ? 0.2 : 0.6), this.floor ? this.y : w.landing(this.x, this.y - 1));
    }
    roll(dt) {
      const w = this.world, f = w.floors.find((o) => o.kind === this.floor.kind && o.win === this.floor.win && Math.abs(o.y - this.floor.y) < 1.5 && this.x > o.x0 - 20 && this.x < o.x1 + 20);
      if (!f) return void (this.floor = null);
      this.floor = f;
      this.y = f.y;
      const m = Math.abs(this.vx), now = Math.max(0, m * Math.exp(-1.6 * dt) - 60 * dt);
      this.vx = Math.sign(this.vx) * now;
      this.x += this.vx * dt;
      this.spin(this.vx * dt);
      for (const [end, side] of [[f.x0 + this.r, 1], [f.x1 - this.r, -1]]) {
        if ((end - this.x) * side <= 0) continue;
        // Over the edge of a window it falls; everywhere else something holds it up.
        if (f.kind === 'window') {
          if ((end - this.x) * side > this.r) this.floor = null;
        } else {
          this.x = end;
          this.vx *= -this.like.wall * 0.8;
        }
      }
      // Beside the Dock nobody plays with it: after a while it comes back.
      this.lost = f.kind === 'ground' && w.hasBar && now < 5 ? this.lost + dt : 0;
      if (this.lost > 3.5) {
        for (let i = 0; i < 4; i++) w.effects.add('puff', this.x + (w.dice() - 0.5) * 14, this.y - w.dice() * 14, { size: w.scale });
        this.home();
      }
    }
    fly(dt) {
      const w = this.world, y0 = this.y, r = this.r;
      this.vy = Math.min(2200, this.vy + GRAVITY * dt);
      this.vx *= Math.exp(-0.35 * dt);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.spin(this.vx * dt, this.vy * dt * 0.2);
      for (const [edge, side] of [[w.left + r, 1], [w.right - r, -1]]) {
        if ((edge - this.x) * side <= 0) continue;
        this.x = edge;
        this.vx = side * Math.abs(this.vx) * this.like.wall;
      }
      if (this.y > w.bottom + 300) return this.home();
      const f = this.vy > 0 && DeskModel.floorBelow(w.floors, this.x, y0, this.y);
      if (!f) return;
      this.y = f.y;
      if (this.vy > 420 && w.time - this.touchedAt < 4) w.play(null, 'bounce');
      this.vx *= 0.78;
      if (this.vy > 130) this.vy *= -this.like.floor;
      else {
        this.vy = 0;
        this.floor = f;
      }
    }
    get rests() {
      return !this.held && !this.holder && !!this.floor && Math.abs(this.vx) < 1 && this.alpha > 0.99;
    }

    // ---- the picture
    box() {
      const r = this.r + 6, b = { left: this.x - r, right: this.x + r, top: this.y - 2 * r, bottom: this.y + 8 };
      for (const q of this.tail ? this.tail.p : []) {
        b.left = Math.min(b.left, q.x - 5);
        b.right = Math.max(b.right, q.x + 5);
        b.top = Math.min(b.top, q.y - 5);
        b.bottom = Math.max(b.bottom, q.y + 5);
      }
      return b;
    }
    draw(ctx) {
      const r = this.r, mx = this.x, my = this.y - r, s = this.world.scale, m = this.turn;
      // where a point of the ball is on the picture, and whether one sees that side of it
      const at = (u) => {
        const k = m[0] * u[0] + m[1] * u[1] + m[2] * u[2], n = m[3] * u[0] + m[4] * u[1] + m[5] * u[2], v = m[6] * u[0] + m[7] * u[1] + m[8] * u[2];
        return [mx + k * r, my + (v * SE - n * CE) * r, v * CE + n * SE];
      };
      const disc = (x, y, size, colour) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, 7);
        ctx.fill();
      };
      const lines = (all, colour, width, behind) => {
        ctx.beginPath();
        for (const line of all) {
          let pen = false;
          for (const u of line) {
            const [x, y, front] = at(u);
            if (front < behind) pen = false;
            else if (pen) ctx.lineTo(x, y);
            else {
              ctx.moveTo(x, y);
              pen = true;
            }
          }
        }
        ctx.strokeStyle = colour;
        ctx.lineWidth = width;
        ctx.stroke();
      };
      ctx.save();
      ctx.globalAlpha *= this.alpha;
      ctx.lineCap = ctx.lineJoin = 'round';
      if (this.floor) {
        ctx.fillStyle = 'rgba(20,16,26,.2)';
        ctx.beginPath();
        ctx.ellipse(mx, this.y, r * 1.1, 2.6 * s, 0, 0, 7);
        ctx.fill();
      }
      const thread = (colour, width) => {
        ctx.beginPath();
        this.tail.trace(ctx, mx, my + r * (this.floor ? 0.8 : 0.4));
        ctx.strokeStyle = colour;
        ctx.lineWidth = width;
        ctx.stroke();
      };
      if (this.tail) thread('#f6f6f3', r * 0.17 + 2.6);
      disc(mx, my, r + 2, '#f6f6f3');
      if (this.tail) thread('#e9b53a', r * 0.17);
      disc(mx, my, r, this.kind === 'yarn' ? '#e9b53a' : this.kind === 'tennis' ? '#cbe83b' : '#f25435');
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, 7);
      ctx.clip();
      if (this.kind === 'yarn') lines(STRANDS, '#b98717', Math.max(0.9, r * 0.085), 0);
      else if (this.kind === 'tennis') {
        disc(mx + r * 0.24, my + r * 0.28, r * 0.96, 'rgba(169,204,38,.47)');
        disc(mx - r * 0.26, my - r * 0.3, r * 0.62, 'rgba(225,245,108,.43)');
        lines([SEAM], '#f6f8f2', Math.max(1.3, r * 0.135), -0.02);
      } else {
        disc(mx + r * 0.24, my + r * 0.28, r * 0.96, 'rgba(204,57,31,.45)');
        disc(mx - r * 0.28, my - r * 0.3, r * 0.58, 'rgba(255,140,110,.49)');
        for (const u of HOLES) {
          const [x, y, front] = at(u.map((v) => v * 0.96));
          if (front <= 0.06) continue;
          for (const [size, colour] of [[0.36, '#4a48a2'], [0.23, '#14122e']]) {
            ctx.fillStyle = colour;
            ctx.beginPath();
            ctx.ellipse(x, y, r * size * Math.max(0.18, front), r * size, Math.atan2(y - my, x - mx), 0, 7);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
  }

  // ---- what each of them likes best: whose prop it is among the clay pets (src/assets/sprites), and what that is
  const FISH = ['tabby', 'fish_treat'], BONE = ['dalmatian', 'bone'], MEAT = ['tiger', 'meat'], APPLE = ['hedgehog', 'apple'], BREAD = ['corgi', 'heart_bread'];
  const SEED = ['hamster', 'seed'], CARROT = ['bunny', 'carrot'];
  const FOOD = {
    hamster: SEED, 'dotkin:hamster': SEED, bunny: CARROT, 'dotkin:rabbit': CARROT, duck: BREAD, hedgehog: APPLE, capybara: APPLE, 'dotkin:capybara': APPLE,
    red_panda: ['red_panda', 'bamboo'], panda: ['panda', 'bamboo_shoot'], tiger: MEAT, owl: MEAT, frog: MEAT, jumping_spider: MEAT, tarantula: MEAT, fox: MEAT, 'dotkin:fox': MEAT, crab: FISH, penguin: FISH
  };
  const foodOf = (spec) => FOOD[spec.id] || (/^(dog|sch)/.test(spec.voice || '') ? BONE : FISH);

  class Treat {
    constructor(world, x, y, food) {
      Object.assign(this, { world, x, y, food, vx: 0, vy: 0, floor: null, left: 1, age: 0, tilt: (world.dice() - 0.5) * 2, eater: null });
    }
    get gone() {
      return this.left <= 0 || this.age > 90;
    }
    step(dt) {
      const w = this.world, y0 = this.y;
      this.age += dt;
      if (this.floor && !w.floors.some((f) => Math.abs(f.y - this.floor.y) < 1.5 && this.x > f.x0 - 8 && this.x < f.x1 + 8)) this.floor = null;
      if (this.floor) return;
      this.vy += GRAVITY * 0.7 * dt;
      this.y += this.vy * dt;
      this.tilt *= Math.exp(-dt / 0.5);
      const f = this.vy > 0 && DeskModel.floorBelow(w.floors, this.x, y0, this.y);
      if (this.y > w.bottom + 200) this.left = 0;
      if (!f) return;
      this.y = f.y;
      if (this.vy > 160) this.vy *= -0.35;
      else this.floor = f;
    }
    box() {
      const r = 20 * this.world.scale;
      return { left: this.x - r, right: this.x + r, top: this.y - 2 * r, bottom: this.y + r * 0.6 };
    }
    draw(ctx) {
      const s = this.world.scale, size = 0.62 * s * (0.4 + 0.6 * this.left);
      ctx.save();
      ctx.globalAlpha *= Math.min(1, this.age * 6, (90 - this.age) / 2);
      ctx.translate(this.x, this.y - 11 * size - 1);
      ctx.rotate(this.tilt);
      globalScope.MeowRenderer.renderClickMarker(ctx, 0, 0, { pointerMode: 'themed', pointerTheme: this.food[1], petId: this.food[0], pointerSize: size, time: 0 });
      ctx.restore();
    }
  }

  // ---- catnip: three leaves, good for three of them
  class Herb extends Treat {
    constructor(world, x, y) {
      super(world, x, y, null);
      this.herb = true;
      this.known = new Set(); // who has been at it
    }
    draw(ctx) {
      const s = this.world.scale * (0.72 + 0.28 * this.left);
      ctx.save();
      ctx.globalAlpha *= Math.min(1, this.age * 6, (90 - this.age) / 2);
      ctx.translate(this.x, this.y - 1);
      ctx.rotate(this.tilt);
      ctx.scale(s, s);
      const leaf = (turn, long, colour) => {
        ctx.save();
        ctx.translate(0, -3);
        ctx.rotate(turn);
        DockEffects.outlined(ctx, colour, () => {
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-8, -long * 0.25, -6.5, -long * 0.75, 0, -long);
          ctx.bezierCurveTo(6.5, -long * 0.75, 8, -long * 0.25, 0, 0);
        }, 2.8);
        ctx.strokeStyle = 'rgba(255,255,255,.55)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(0, -2);
        ctx.lineTo(0, -long * 0.8);
        ctx.stroke();
        ctx.restore();
      };
      const many = Math.ceil(this.left * 3 - 0.01);
      if (many > 1) leaf(-0.95, 14, '#4fa05c');
      if (many > 2) leaf(0.95, 14, '#4fa05c');
      leaf(0, 18, '#6cc069');
      ctx.restore();
    }
  }

  // ---- a feather on a string, at the end of a rod that the pointer holds
  class Wand {
    constructor(world) {
      const p = world.pointer, s = world.scale;
      Object.assign(this, { name: 'wand', world, age: 0, hitAt: -9 });
      this.tip = { x: p.x + 34 * s, y: p.y - 30 * s }; // the rod bends: its tip comes a little later
      this.rope = new Rope(this.tip.x, this.tip.y, 9, 8 * s);
      // What the pets see of it: something like a pointer.
      const end = this.rope.p[this.rope.p.length - 1];
      this.prey = {
        get x() { return end.x; },
        get y() { return end.y; },
        idle: 0,
        caught: (b) => this.caught(b)
      };
      this.end = end;
    }
    caught(b) {
      const w = this.world;
      if (w.time - this.hitAt < 0.5) return false;
      this.hitAt = w.time;
      w.effects.add('star', this.end.x, this.end.y, { size: w.scale });
      this.end.px = this.end.x - b.facing * 5 * w.scale;
      this.end.py = this.end.y + 3 * w.scale;
      if (w.dice() < 0.3) b.mind.heart();
      return true;
    }
    step(dt) {
      const w = this.world, p = w.pointer;
      const k = 1 - Math.exp(-dt / 0.05), { tip } = this;
      this.age += dt;
      this.prey.idle = p.idle;
      tip.x += (p.x + 34 * w.scale - tip.x) * k;
      tip.y += (p.y - 30 * w.scale - tip.y) * k;
      this.rope.step(Math.min(dt, 1 / 30), tip.x, tip.y, w.landing(this.end.x, p.y), 900);
    }
    box() {
      const s = this.world.scale, p = this.world.pointer, all = this.rope.p, r = 22 * s; // as long as the feather is
      return {
        left: Math.min(p.x, this.tip.x, ...all.map((q) => q.x)) - r, right: Math.max(p.x, this.tip.x, ...all.map((q) => q.x)) + r,
        top: Math.min(p.y, this.tip.y, ...all.map((q) => q.y)) - r, bottom: Math.max(p.y, this.tip.y, ...all.map((q) => q.y)) + r
      };
    }
    draw(ctx) {
      const s = this.world.scale, p = this.world.pointer, q = this.rope.p[this.rope.p.length - 2], { end: e, tip } = this;
      ctx.save();
      DockEffects.drawn(ctx, '#6b6f86', 1.1 * s, () => this.rope.trace(ctx, tip.x, tip.y));
      DockEffects.drawn(ctx, '#a9744a', 2.6 * s, () => {
        ctx.moveTo(p.x - 8 * s, p.y + 7 * s);
        ctx.quadraticCurveTo(p.x + 17 * s, p.y - 15 * s, tip.x, tip.y);
      });
      ctx.translate(e.x, e.y);
      ctx.rotate(Math.atan2(e.y - q.y, e.x - q.x) - Math.PI / 2);
      ctx.scale(s, s);
      for (const [turn, colour] of [[-0.42, '#ff8fab'], [0.42, '#7bc8f6'], [0, '#ffd166']]) {
        ctx.save();
        ctx.rotate(turn);
        DockEffects.outlined(ctx, colour, () => {
          ctx.moveTo(0, -2);
          ctx.quadraticCurveTo(6, 7, 0, 18);
          ctx.quadraticCurveTo(-6, 7, 0, -2);
        }, 2.4);
        ctx.restore();
      }
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, 7);
      ctx.fill();
      ctx.restore();
    }
  }

  const HELD = { wand: Wand, dot: DockPrey.Dot }; // what the pointer can hold
  class Toys {
    constructor(world) {
      this.world = world;
      this.ball = null;
      this.treats = [];
      this.wand = null; // or the light: one of HELD
      this.mouse = this.fly = null;
      this.tired = new Map(); // who has had enough of running after things, and until when
      this.soon = 200 + 500 * world.dice(); // seconds to the next butterfly
    }
    get all() {
      return [this.ball, ...this.treats, this.mouse, this.wand, this.fly].filter(Boolean);
    }
    hear(ev) {
      const w = this.world, { what, index } = ev;
      if (ev.kind !== 'play' || !w.awake() || !w.residents.length || !w.floors.length) return;
      if (what === 'treat' || what === 'herb') this.treat(index, what === 'herb');
      if (HELD[what]) this.wave(this.wand && this.wand.name === what ? null : what, index);
      if (what === 'mouse') {
        if (this.mouse) this.mouse.poke(); // there is one: wound up again
        else this.mouse = new DockPrey.Clockwork(w);
        this.tired.clear();
      }
      if (what === 'butterfly') this.flutter(true);
    }
    event(ev) {
      if (ev.type === 'down' && ev.button === 0 && this.wand && this.wand.age > 0.8) this.wave(null); // back to work
    }
    under(x, y) {
      return [this.mouse, this.ball].find((t) => t && t.under(x, y)) || null;
    }

    // Something good falls from above, near the one it is meant for.
    treat(index, herb = false) {
      const w = this.world, list = w.residents.filter((r) => r.pet && r.mode !== 'hand' && !r.covered);
      const r = list.find((o) => o.index === index) || list[Math.floor(w.dice() * list.length)];
      if (!r || this.treats.length > 11) return;
      const f = r.floor || DeskModel.floorBelow(w.floors, r.x, r.y - 1, w.bottom) || w.floors[0], side = r.x - f.x0 > f.x1 - r.x ? -1 : 1, far = (70 + 90 * w.dice()) * w.scale;
      const x = clamp(r.x + side * far, f.x0 + 14, f.x1 - 14), y = f.y - 190 * w.scale, t = herb ? new Herb(w, x, y) : new Treat(w, x, y, foodOf(r.spec));
      this.treats.push(t);
      r.mind.begin(this.snack(r.mind, t), 'snack');
      // Somebody who has a longer way may notice it too. (For catnip the others come by themselves.)
      const way = (o) => Math.abs(o.x - t.x), rival = !herb && w.residents.find((o) => o !== r && o.floor === f && o.mind.free && way(o) > way(r) && way(o) < 320 * w.scale);
      if (rival && w.dice() < 0.7) rival.mind.begin(this.snack(rival.mind, t), 'snack');
    }
    // Nobody has to be asked twice. Who plays with the ball leaves it, and the one whose menu the wand is out of wakes up for it.
    wave(what, index) {
      if (this.wand) this.wand.prey.gone = true;
      this.wand = what ? new HELD[what](this.world) : null;
      this.tired.clear();
      if (!what) return;
      for (const r of this.world.residents) {
        const { mind } = r;
        if (mind.doing === 'ball' || (r.index === index && r.pet && r.mode === 'floor' && !r.covered)) mind.begin(this.tease(mind, this.wand), what);
      }
    }
    // It comes closer and does not let it out of its eyes, until it has had enough for a while.
    *tease(mind, { prey }) {
      const b = mind.body, w = this.world, s = w.scale;
      if (b.asleep) yield* mind.wakeUp();
      yield* mind.wait(mind.slow);
      const dx = prey.x - b.x;
      if (Math.abs(dx) > 260 * s) yield* mind.go(prey.x - Math.sign(dx) * mind.between(70, 170) * s, true);
      yield* mind.watch(mind.between(8, 15), prey);
      this.tired.set(mind, w.time + mind.between(4, 10) * (mind.lazy ? 2 : 1));
    }
    // What is there to run after? The feather and the light come first; a butterfly is not noticed by all at once.
    get lures() {
      const { wand, mouse, fly } = this;
      return [wand, ...[mouse, fly].map((t) => (t && !t.prey.gone && !t.prey.idle ? t : null))].filter(Boolean);
    }
    // (When it gets quiet it flies away, unless somebody has asked for it.)
    flutter(asked = false) {
      if (this.fly) return;
      this.fly = Object.assign(new DockPrey.Butterfly(this.world), { asked });
      for (const { mind } of this.world.residents) this.tired.set(mind, this.world.time + 1.5 + (9 * this.world.dice()) / Math.max(0.2, mind.keen));
    }
    // It has sat down on the head of this one, who holds quite still if it is awake. Then it has to sneeze.
    visited(who, fly) {
      if (who.mind.free) who.mind.begin(this.host(who.mind, fly), 'butterfly');
    }
    *host(mind, fly) {
      const b = mind.body, w = this.world;
      for (let t = 0, long = mind.between(2, 5); t < long && fly.seat === b; t += mind.dt) {
        b.nod = -0.05 * Math.min(1, t / 0.5);
        yield;
      }
      b.nod = 0;
      if (fly.seat !== b) return yield* mind.wait(0.6);
      for (let i = 0; i < 2; i++) {
        b.squashV -= 1.2;
        yield* mind.wait(0.22);
      }
      const h = b.headAt();
      b.squashV += 6;
      b.says('click');
      for (const up of [-0.2, 0.1, 0.4]) w.effects.add('puff', h.x + b.facing * h.r, h.y + up * h.r, { vx: b.facing * (70 - 40 * up), vy: 26 * up, size: 0.7 * w.scale });
      fly.fright(b.facing);
      yield* mind.wait(0.5);
      mind.sign('ask');
      yield* mind.watch(mind.between(2, 4), fly.prey);
    }

    whims(mind) {
      const w = this.world, b = mind.body, { ball } = this, out = [];
      if (ball && !ball.held && ball.floor && Math.abs(ball.floor.y - b.floor.y) < 2) out.push(['ball', ball.fun ? 14 * mind.keen : 0.7 * w.zest * mind.energy * mind.keen, () => this.playBall(mind)]);
      const t = this.treats.find((o) => !o.eater && o.floor && Math.abs(o.floor.y - b.floor.y) < 2 && !(o.herb && o.known.has(mind)));
      if (t) out.push(['snack', 12, () => this.snack(mind, t)]);
      return out;
    }

    // Runs after the ball, hits it, runs on. A dog brings back what somebody has thrown.
    *playBall(mind) {
      const b = mind.body, w = this.world, s = w.scale, dog = /^(dog|sch)/.test(b.spec.voice || ''), long = mind.between(6, 12) * (mind.lazy ? 0.5 : 1);
      yield* mind.wait(mind.slow);
      for (let t = 0, next = 0; t < long && this.ball; t += mind.dt) {
        const { ball } = this, dx = ball.x - b.x, up = b.floor ? b.floor.y - ball.y : 0;
        next -= mind.dt;
        if (ball.holder && ball.holder !== b) break;
        if (ball.held || up > 46 * s) {
          // Out of reach. It does not let it out of its eyes.
          if (Math.abs(dx) > 12 && Math.sign(dx) !== b.facing) yield* mind.face(Math.sign(dx));
        } else if (up < -3 || (ball.floor && ball.floor.y !== b.floor.y)) break;
        else if (Math.abs(dx) > b.reach + ball.r * 0.7) b.lead(ball.x - Math.sign(dx) * b.reach * 0.85, b.pet.dash());
        else if (next <= 0) {
          if (Math.sign(dx) && Math.sign(dx) !== b.facing) yield* mind.face(Math.sign(dx));
          if (dog && ball.byHand) return yield* this.fetch(mind, ball);
          yield* mind.paw(mind.dice() < 0.5 ? 0 : 1);
          if (!ball.held && !ball.holder && Math.abs(ball.x - b.x) < b.reach + ball.r * 2 && Math.abs(ball.y - b.y) < 40 * s) ball.kick(b.facing * mind.between(200, 460), -mind.between(160, 400));
          next = mind.between(0.3, 0.8);
        }
        yield;
      }
      yield* mind.wait(mind.between(0.4, 1.4));
    }
    *fetch(mind, ball) {
      const b = mind.body, w = this.world, p = w.pointer, f = b.floor;
      ball.byHand = false;
      b.nod = 0.16;
      yield* mind.wait(0.16);
      b.nod = 0;
      if (ball.held || ball.holder) return;
      ball.holder = b;
      ball.floor = null;
      try {
        yield* mind.wait(0.25);
        const near = p.idle < 20 && p.x > f.x0 - 80 && p.x < f.x1 + 80 ? p.x : ball.from;
        yield* mind.go(near - Math.sign(near - b.x) * 50 * w.scale, true);
        yield* mind.wait(0.3);
      } finally {
        if (ball.holder === b) {
          ball.holder = null;
          ball.kick(b.facing * 70, -60);
        }
      }
      b.squashV += 1.6;
      mind.heart();
      yield* mind.wait(mind.between(1.5, 3)); // and now? Once more?
    }
    *snack(mind, t) {
      const b = mind.body, w = this.world, s = w.scale;
      yield* mind.until(() => b.mode === 'floor', 3); // it may be in the middle of a leap
      if (b.asleep) yield* mind.wakeUp();
      mind.sign('bang');
      yield* mind.face(Math.sign(t.x - b.x));
      yield* mind.until(() => t.gone || t.floor || b.floor.y - t.y < 30 * s, 4);
      if (t.gone || b.mode !== 'floor' || t.y > b.floor.y + 2) return;
      const side = Math.sign(t.x - b.x) || 1, near = t.x - side * b.reach * 0.9, take = () => !t.gone && !t.eater && !!(t.eater = b);
      let mine = false;
      try {
        if (t.herb) {
          // That is good for three: a step before it one stops, and waits for one's turn.
          if ((near - b.x) * side > 42 * s) yield* mind.go(near - side * 42 * s, true);
          mine = yield* mind.until(take, 20);
        }
        yield* mind.go(near, true);
        yield* mind.face(Math.sign(t.x - b.x));
        if (!(mine || take()) || Math.abs(t.x - b.x) > b.reach * 2.2) {
          // Somebody else was faster.
          mind.sign('ask');
          return yield* mind.wait(1.6);
        }
        if (t.herb) return yield* this.revel(mind, t);
        yield* this.eat(mind, 2.2, (k) => (t.left = Math.max(0.01, 1 - k)), t);
        t.left = 0;
      } finally {
        if (t.eater === b) t.eater = null;
      }
      mind.energy = Math.min(1, mind.energy + 0.12);
      mind.hunger = Math.max(0, mind.hunger - 0.25);
      mind.heart();
      yield* mind.wait(0.35);
      mind.heart();
      yield* mind.wait(mind.between(0.8, 2));
    }
    // Catnip. A cat sniffs at it, rolls over in it and then tears up and down; the others wonder what that is about.
    *revel(mind, t) {
      const b = mind.body, p = b.pet, w = this.world, s = w.scale, cat = /^cat/.test(b.spec.voice || 'cat');
      t.known.add(mind);
      try {
        yield* mind.sniff(t.x);
        if (!cat) {
          mind.sign('ask');
          return yield* mind.wait(1);
        }
        mind.nextHeart = 0.4;
        for (let i = 0; i < 7; i++) {
          p.wheel(i % 4 < 2 ? 120 : -120);
          b.swayTo = (i % 2 ? 4 : -4) * s;
          b.squashV += 1.2;
          if (i % 3 === 1) mind.heart();
          yield* mind.wait(0.34);
        }
        b.swayTo = 0;
        t.left -= 0.34;
      } finally {
        t.eater = null;
      }
      b.touched();
      b.says('click');
      yield* mind.wait(0.6);
      yield* mind.dashAbout();
    }
    // Eats for so many seconds with its head down; done(part) says how far it is.
    *eat(mind, seconds, done, at) {
      const b = mind.body, p = b.pet, w = this.world;
      let next = 0.3;
      try {
        for (let t = 0; t < seconds; t += mind.dt) {
          const k = Math.min(1, t / 0.25, (seconds - t) / 0.2), chew = Math.sin(t * 15);
          p.eat(0.5 * k + 0.12 * k * chew, 1);
          b.nod = (p.bows ? 0.02 : 0.2) * k + 0.035 * k * chew;
          if ((next -= mind.dt) <= 0) {
            next = 0.34;
            w.effects.add('crumb', at.x + (w.dice() - 0.5) * 10, at.y - 6 * w.scale, { vx: (w.dice() - 0.5) * 90, vy: -70 - 50 * w.dice(), size: w.scale, colour: at.crumbs });
            if (w.pointer.idle < 8) w.play(null, 'munch');
          }
          if (done(t / seconds) === false) break;
          yield;
        }
      } finally {
        p.eat(0);
        b.nod = 0;
      }
    }

    // ---- time and the picture
    step(dt) {
      const w = this.world, kind = w.settings.toys.ball, there = w.awake() && w.residents.length > 0;
      if (!BALLS[kind]) this.ball = null;
      else if ((!this.ball || this.ball.kind !== kind) && w.floors.length) this.ball = new Ball(w, kind);
      if (this.wand && (!there || this.wand.age > 90)) this.wave(null);
      if (!there) return void (this.fly = null);
      if (w.quiet && this.fly && !this.fly.asked) this.fly.stays = 0;
      if ((this.soon -= dt) <= 0) {
        this.soon = (500 + 1200 * w.dice()) / w.zest;
        const hour = w.now().getHours(), season = w.part('Season');
        if (w.settings.season && hour >= 7 && hour < 19 && !w.quiet && w.pointer.idle < 120 && !(season && season.kind === 'snow')) this.flutter();
      }
      for (const t of this.all) t.step(dt);
      this.treats = this.treats.filter((t) => !t.gone);
      for (const key of ['mouse', 'fly']) if (this[key] && this[key].gone) this[key] = null;
      const [toy] = this.lures;
      if (toy) for (const { mind } of w.residents) if (mind.free && w.time > (this.tired.get(mind) || 0)) mind.begin(this.tease(mind, toy), toy.name);
    }
    patience() {
      if (this.wand || this.treats.some((t) => !t.floor || t.eater) || [this.ball, this.mouse].some((t) => t && !t.rests)) return 0;
      return this.fly ? this.fly.patience() : Infinity;
    }
    bounds() {
      return this.all.map((t) => t.box());
    }
    draw(ctx) {
      for (const t of this.all) t.draw(ctx);
    }
  }

  globalScope.DockToys = { Ball, Rope, Treat, foodOf, BALLS };
  globalScope.DockWorld.PARTS.push(Toys);
})(typeof window !== 'undefined' ? window : globalThis);
