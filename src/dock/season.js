// The time of the year, near the Dock: now and then a minute of snow that stays lying on it, blossoms or leaves to play
// with, fireflies on summer nights, fireworks at both new years, and a scarf for those who can wear one.
(function (globalScope) {
  const { Pets, DeskModel, DockEffects, Almanac } = globalScope;
  const { clamp } = Pets;
  const TURN = Math.PI * 2;
  const CELL = 5; // pixels for one heap of snow
  const PAUSE = [12, 25], LONG = [50, 80]; // minutes between two showers, seconds of one
  // How many come in a second (of fireflies: how many there are), and how high above the Dock it begins.
  const SKY = { snow: [15, 250], petals: [1.2, 230], leaves: [0.8, 230], fireflies: [7, 130] };
  const LYING = 16; // petals and leaves at a time
  const COLOURS = { snow: ['#ffffff'], petals: ['#ffc2d4', '#ffd7e3', '#f7a6c1'], leaves: ['#e0702f', '#d4452a', '#efa63a', '#b9572c'], fireflies: ['#f6ff8a'] };
  const ROCKETS = ['#ff5d6c', '#ffc53d', '#5fd4ff', '#8f7bff', '#62e08a', '#ff8fd0'];
  const PAW = [[0, 0.32, 0.46], [-0.66, -0.16, 0.2], [-0.25, -0.6, 0.22], [0.25, -0.6, 0.22], [0.66, -0.16, 0.2]]; // x, y and size of its pads

  let glow = null;
  function glowing() {
    if (glow) return glow;
    glow = document.createElement('canvas');
    glow.width = glow.height = 64;
    const g = glow.getContext('2d'), light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, c] of [[0, 'rgba(255,255,225,1)'], [0.16, 'rgba(250,255,150,.95)'], [0.42, 'rgba(225,245,80,.35)'], [1, 'rgba(215,240,60,0)']]) light.addColorStop(at, c);
    g.fillStyle = light;
    g.fillRect(0, 0, 64, 64);
    return glow;
  }

  // What they look like at size 1, around 0, 0.
  const SHAPES = {
    snow(ctx) {
      ctx.beginPath();
      ctx.arc(0, 0, 2.3, 0, 7);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.strokeStyle = 'rgba(104,138,188,.6)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    },
    petals(ctx, f) {
      DockEffects.outlined(ctx, f.colour, () => {
        ctx.moveTo(0, 5);
        ctx.bezierCurveTo(-5.4, 1.4, -4.4, -5, -0.9, -4.6);
        ctx.lineTo(0, -3.2);
        ctx.lineTo(0.9, -4.6);
        ctx.bezierCurveTo(4.4, -5, 5.4, 1.4, 0, 5);
      }, 1.5);
    },
    leaves(ctx, f) {
      DockEffects.outlined(ctx, f.colour, () => {
        ctx.moveTo(0, -7.5);
        ctx.bezierCurveTo(5.6, -3.4, 4.8, 3, 0, 6.5);
        ctx.bezierCurveTo(-4.8, 3, -5.6, -3.4, 0, -7.5);
      }, 2);
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(0, 9);
      for (const y of [-1.5, 2]) {
        ctx.moveTo(-2.4, y - 1.8);
        ctx.lineTo(0, y);
        ctx.lineTo(2.4, y - 1.8);
      }
      ctx.strokeStyle = 'rgba(90,40,15,.5)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  };

  class Season {
    constructor(world) {
      this.world = world;
      this.next = 60 * this.between(0.7, 2); // seconds to the next shower
      this.volley = 10;
      this.shower = null; // { kind, left }
      this.flakes = []; // all that flies or lies: snow, petals, leaves, fireflies
      this.drift = null; // { x0, x1, y, h } = how high the snow lies, cell by cell
      this.rockets = [];
      this.sparks = [];
      this.scarf = false;
      this.look = 0;
      this.wind = 0;
    }
    between(a, b) {
      return a + (b - a) * this.world.dice();
    }
    pick(list) {
      return list[Math.floor(this.world.dice() * list.length) % list.length];
    }
    // Whoever has just switched it on wants to see it.
    configure({ season }) {
      if (season && this.was === false) this.next = this.volley = 0.6;
      this.was = !!season;
      this.look = 0;
    }
    get on() {
      const w = this.world;
      return !!w.settings.season && w.awake() && w.residents.length > 0;
    }

    // ---- clothes: only dotkin's animals have some, and what one has chosen for them stays
    clothes(spec, wears) {
      return this.scarf && spec.engine === 'dotkin' && !(wears && wears.neck) ? { ...wears, neck: 'scarf' } : wears;
    }
    dress() {
      const scarf = !!this.world.settings.season && Almanac.scarfOn(this.world.now());
      if (scarf === this.scarf) return;
      this.scarf = scarf;
      for (const r of this.world.residents) if (r.pet && r.spec.engine === 'dotkin') r.dress();
    }

    // ---- time
    step(dt) {
      const w = this.world, now = w.now();
      if ((this.look -= dt) <= 0) {
        this.look = 20;
        this.dress();
        this.kind = Almanac.weatherAt(now);
        this.fireworks = Almanac.fireworksAt(now);
      }
      if (!this.on) {
        this.shower = this.drift = null;
        this.flakes = [];
        this.rockets = [];
        this.sparks = [];
        return;
      }
      // While nobody is there nothing falls.
      const watched = !w.quiet && w.pointer.idle < 120;
      if (!this.shower && watched && (this.next -= dt) <= 0) {
        this.next = 60 * this.between(...PAUSE);
        if (this.kind) this.shower = { kind: this.kind, left: this.between(...LONG) };
      }
      if (this.fireworks && watched && (this.volley -= dt) <= 0) this.shoot();
      this.wind = 13 * Math.sin(w.time * 0.23) + 8 * Math.sin(w.time * 0.61);
      if (this.shower) this.fall(dt);
      for (const f of this.flakes) this.fly(f, dt);
      this.flakes = this.flakes.filter((f) => f.life > 0);
      this.stir(dt);
      this.melt(dt);
      this.burn(dt);
    }
    // Where it comes down: over the Dock, around the pets if that is long.
    sky() {
      const w = this.world, f = w.floors[0], home = w.residents.filter((r) => r.floor === f), wide = Math.min(460 * w.scale, (f.x1 - f.x0) / 2);
      const mid = home.length ? home.reduce((sum, r) => sum + r.x, 0) / home.length : (f.x0 + f.x1) / 2, x = clamp(mid, f.x0 + wide, f.x1 - wide);
      return { x0: x - wide, x1: x + wide, y: f.y };
    }
    fall(dt) {
      const { shower, world: w } = this, s = w.scale, [much, high] = SKY[shower.kind], { x0, x1, y } = this.sky();
      shower.left -= dt;
      const glows = shower.kind === 'fireflies', often = glows ? (this.flakes.length < much ? 2 : 0) : (much * (x1 - x0)) / 740;
      if (shower.left > 0 && w.dice() < often * dt) {
        const top = Math.max(w.top + 8, y - high * s);
        this.flakes.push({
          kind: shower.kind, x: this.between(x0, x1), y: glows ? this.between(top, y - 20 * s) : top + this.between(0, 30),
          size: s * (shower.kind === 'snow' ? 0.65 + w.dice() ** 2 : this.between(0.85, 1.15)), colour: this.pick(COLOURS[shower.kind]),
          vx: 0, vy: 0, seed: w.dice() * 9, turn: w.dice() * TURN, age: 0, lies: false, life: glows ? this.between(10, 18) : 60
        });
      }
      if (shower.left <= 0) this.shower = null;
    }
    fly(f, dt) {
      const w = this.world, s = w.scale, t = (f.age += dt) + f.seed;
      if (f.lies) return void (f.life -= dt);
      if (f.kind === 'fireflies') {
        f.life -= dt;
        f.x += (16 * Math.sin(t * 0.7) + 11 * Math.sin(t * 1.9)) * s * dt;
        f.y += (9 * Math.cos(t * 0.9) + 7 * Math.sin(t * 1.6)) * s * dt;
        return;
      }
      const snow = f.kind === 'snow', y0 = f.y;
      // A leaf swings from side to side like a cradle; its own push (from a paw or a passer-by) soon wears off.
      const cradle = Math.sin(t * 2.3), fade = Math.exp(-dt / 0.35);
      f.vx *= fade;
      f.vy *= fade;
      f.x += (this.wind + (snow ? 9 * Math.sin(t * 1.7) : 34 * Math.cos(t * 2.3)) * s + f.vx) * dt;
      f.y += ((snow ? 34 + 26 * f.size : 30 + 22 * Math.abs(cradle)) * s + f.vy) * dt;
      f.turn = snow ? 0 : 0.95 * cradle + Math.sin(f.seed * 7);
      const floor = DeskModel.floorBelow(w.floors, f.x, y0, f.y);
      if (floor) {
        f.y = floor.y;
        if (snow && floor === w.floors[0]) this.pile(f);
        else {
          f.lies = true;
          f.life = snow ? 0.5 : this.between(25, 45);
          f.floor = floor;
        }
      } else if (f.y > w.bottom + 20) f.life = 0;
    }

    // Who runs through the leaves takes some of them along; the oldest go when there are too many.
    stir(dt) {
      const w = this.world, lying = this.flakes.filter((f) => f.lies && f.kind !== 'snow');
      if (lying.length > LYING) lying[0].life = Math.min(lying[0].life, 1.5);
      for (const r of w.residents) {
        if (r.mode !== 'floor' || Math.abs(r.speed) < 80 * w.scale) continue;
        for (const f of lying) if (f.floor === r.floor && Math.abs(f.x - r.x) < 10 * w.scale && w.dice() < 7 * dt) this.whirl(f, Math.sign(r.speed), 0.6);
      }
    }

    // ---- snow on the Dock
    pile(f) {
      const at = this.world.floors[0], s = this.world.scale;
      f.life = 0;
      let d = this.drift;
      if (!d || d.x0 !== at.x0 || d.x1 !== at.x1) d = this.drift = { x0: at.x0, x1: at.x1, h: new Float32Array(Math.max(2, Math.ceil((at.x1 - at.x0) / CELL) + 1)) };
      const i = Math.round((f.x - d.x0) / CELL), n = d.h.length;
      for (const [k, part] of [[-2, 0.1], [-1, 0.22], [0, 0.36], [1, 0.22], [2, 0.1]]) {
        const j = i + k;
        if (j < 0 || j >= n) continue;
        // Less towards both ends, here a little more and there a little less, and never above their knees.
        const most = (7.5 + 1.6 * Math.sin(j * 0.23) + 1.1 * Math.sin(j * 0.61 + 1)) * s * Math.min(1, (j + 0.3) / 5, (n - 0.7 - j) / 5);
        d.h[j] = Math.min(Math.max(most, 0), d.h[j] + 2.1 * f.size * part);
      }
    }
    melt(dt) {
      const d = this.drift, w = this.world;
      if (!d) return;
      const floor = w.floors[0];
      if (floor.x0 !== d.x0 || floor.x1 !== d.x1) {
        this.drift = null; // the Dock has another size now: it has slid off
        return;
      }
      let most = 0;
      for (let i = 0; i < d.h.length; i++) most = Math.max(most, (d.h[i] = Math.max(0, d.h[i] - 0.016 * w.scale * dt)));
      if (!most) this.drift = null;
      // Feet press it down, one that lies has a hollow, and those who run through it whirl it up.
      const press = 1 - Math.exp(-dt / 0.07);
      for (const r of w.residents) {
        if (r.floor !== floor || r.mode !== 'floor') continue;
        const low = r.asleep ? 0 : 2.4 * w.scale, wide = r.half * (r.asleep ? 1.3 : 0.85);
        const a = Math.round((r.x - wide - d.x0) / CELL), b = Math.round((r.x + wide - d.x0) / CELL);
        let deep = 0;
        for (let i = Math.max(0, a); i <= Math.min(d.h.length - 1, b); i++) {
          deep = Math.max(deep, d.h[i]);
          if (d.h[i] > low) d.h[i] += (low - d.h[i]) * press;
        }
        if (deep > 4 * w.scale && Math.abs(r.speed) > 45 * w.scale && w.dice() < 9 * dt) w.effects.add('puff', r.x + r.facing * r.half * 0.7, floor.y - 3, { vx: r.speed * 0.35, vy: -30 - 30 * w.dice(), size: w.scale * 0.6 });
      }
    }

    // ---- something to play with
    whims(mind) {
      if (!this.on || this.world.quiet) return [];
      const b = mind.body, toys = this.flakes.filter((f) => f.lies && f.floor === b.floor && f.kind !== 'snow' && Math.abs(f.x - b.x) > 40 * this.world.scale);
      return toys.length ? [['pounce', (mind.lazy ? 0.8 : 2.4) * mind.keen, () => this.pounce(mind, mind.pick(toys))]] : [];
    }
    // Oh, a leaf. It creeps up, wiggles, leaps, and off it flies again.
    *pounce(mind, f) {
      const b = mind.body, s = this.world.scale, side = Math.sign(f.x - b.x) || 1;
      yield* mind.go(f.x - side * 44 * s, Math.abs(f.x - b.x) > 130 * s);
      if (!f.lies || f.life < 1 || b.mode !== 'floor') return;
      yield* mind.face(Math.sign(f.x - b.x));
      for (let i = 0; i < 6; i++) {
        b.swayTo = (i % 2 ? 2.4 : -2.4) * s;
        yield* mind.wait(0.09);
      }
      b.swayTo = 0;
      b.leap(f.x, b.floor.y, 22 * s);
      if (!(yield* mind.until(() => b.mode === 'floor', 2))) return;
      for (const o of this.flakes) if (o === f || (o.kind === f.kind && Math.abs(o.x - b.x) < 20 * s)) this.whirl(o, side);
      for (let i = 0; i < 4 && !f.lies; i++) {
        yield* mind.wait(0.3);
        yield* mind.face(Math.sign(f.x - b.x));
      }
      if (mind.dice() < 0.6) mind.heart();
      yield* mind.wait(mind.between(0.5, 1.5));
    }
    whirl(f, side, much = 1) {
      if (!f.lies) return;
      const s = this.world.scale * much;
      Object.assign(f, { lies: false, life: 60, y: f.y - 2, vx: side * this.between(140, 260) * s, vy: -this.between(260, 400) * s });
    }

    // ---- fireworks
    shoot() {
      const { x0, x1, y } = this.sky(), w = this.world, s = w.scale;
      this.volley = this.fireworks === 1 ? this.between(5, 10) : this.between(100, 220);
      const many = 2 + Math.floor(w.dice() * 3), top = w.top + 70 * s;
      for (let i = 0; i < many; i++) {
        const far = (x1 - x0) * 0.1, to = Math.max(top, y - this.between(150, 250) * s);
        this.rockets.push({ x: this.between(x0 + far, x1 - far), y, from: y, to, wait: i * this.between(0.4, 0.8), for: this.between(0.65, 0.85), age: 0, colour: this.pick(ROCKETS), lean: this.between(-14, 14) * s });
      }
    }
    burn(dt) {
      const s = this.world.scale;
      for (const r of this.rockets) {
        if ((r.wait -= dt) > 0) continue;
        r.age += dt;
        const k = Math.min(1, r.age / r.for);
        r.x += (r.lean / r.for) * dt;
        r.y = r.from + (r.to - r.from) * (1 - (1 - k) * (1 - k));
        if (k >= 1) this.burst(r);
      }
      this.rockets = this.rockets.filter((r) => r.age < r.for);
      for (const p of this.sparks) {
        p.age += dt;
        const slow = Math.exp(-dt / p.drag);
        p.vx *= slow;
        p.vy = p.vy * slow + 46 * s * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      this.sparks = this.sparks.filter((p) => p.age < p.life);
    }
    // A flower, a ring, or the print of a paw.
    burst(r) {
      const w = this.world, s = w.scale, how = w.dice(), wide = this.between(150, 210) * s, other = this.pick(ROCKETS);
      const add = (x, y, colour, size = 1, life = 1.5) => this.sparks.push({ x: r.x, y: r.y, vx: x * wide, vy: y * wide, colour, size: size * s, age: 0, life: life * this.between(0.85, 1.1), drag: 0.5 });
      if (how < 0.3) {
        for (const [x, y, much] of PAW) {
          const n = Math.round(44 * much);
          for (let i = 0; i < n; i++) add(x + much * Math.cos((i / n) * TURN), y + much * (much > 0.4 ? 0.78 : 1.15) * Math.sin((i / n) * TURN), r.colour, 1, 1.9);
        }
      } else if (how < 0.5) {
        for (let i = 0; i < 26; i++) add(Math.cos((i / 26) * TURN), 0.34 * Math.sin((i / 26) * TURN), other);
        for (let i = 0; i < 14; i++) add(0.5 * Math.cos((i / 14) * TURN), 0.5 * Math.sin((i / 14) * TURN), r.colour);
      } else {
        for (const [n, far, colour] of [[22, 1, r.colour], [14, 0.62, other], [7, 0.28, '#fff3c4']]) for (let i = 0; i < n; i++) add(far * Math.cos(((i + 0.5 * far) / n) * TURN), far * Math.sin(((i + 0.5 * far) / n) * TURN), colour);
      }
      for (const { mind } of w.residents) if (mind.free && mind.doing !== 'marvel' && w.dice() < 0.7) mind.begin(this.marvel(mind, r.x), 'marvel');
    }
    *marvel(mind, x) {
      const b = mind.body;
      yield* mind.wait(mind.between(0, 0.3));
      if (mind.may('ooh', 20)) mind.sign('bang');
      yield* mind.face(Math.sign(x - b.x));
      try {
        for (let t = 0, long = mind.between(1.6, 2.6); t < long; t += mind.dt) {
          b.nod = -0.1 * Math.min(1, t / 0.3, (long - t) / 0.3); // it looks up
          yield;
        }
      } finally {
        b.nod = 0;
      }
    }

    // ---- the picture
    patience() {
      if (this.rockets.length || this.sparks.length) return 0;
      return this.shower || this.flakes.some((f) => !f.lies || f.life < 2) ? 1 / 30 : Infinity;
    }
    bounds() {
      const s = this.world.scale, around = (p, r) => ({ left: p.x - r, right: p.x + r, top: p.y - r, bottom: p.y + r }), { drift } = this;
      const list = this.flakes.map((f) => around(f, (f.kind === 'fireflies' ? 15 : f.kind === 'snow' ? 4 : 12) * f.size));
      if (drift) list.push({ left: drift.x0 - CELL, right: drift.x1 + 2 * CELL, top: this.world.floors[0].y - 13 * s, bottom: this.world.floors[0].y + 4 });
      for (const r of this.rockets) if (r.wait <= 0) list.push({ left: r.x - 8 * s, right: r.x + 8 * s, top: r.y - 6, bottom: r.y + 66 * s });
      if (this.sparks.length) {
        const xs = this.sparks.map((p) => p.x), ys = this.sparks.map((p) => p.y), r = 44 * s;
        list.push({ left: Math.min(...xs) - r, right: Math.max(...xs) + r, top: Math.min(...ys) - r, bottom: Math.max(...ys) + r });
      }
      return list;
    }
    drawBelow(ctx) {
      const s = this.world.scale;
      ctx.lineCap = 'round';
      for (const r of this.rockets) {
        if (r.wait > 0) continue;
        const long = 60 * s * (1 - 0.7 * (r.age / r.for)), tail = ctx.createLinearGradient(0, r.y, 0, r.y + long + 1);
        tail.addColorStop(0, '#fff3c0');
        tail.addColorStop(0.25, r.colour);
        tail.addColorStop(1, 'rgba(255,190,90,0)');
        ctx.strokeStyle = tail;
        ctx.lineWidth = 3.2 * s;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x, r.y + long);
        ctx.stroke();
      }
      ctx.save();
      for (const p of this.sparks) {
        // A bright head and a tail that gets thinner and paler.
        const t = p.age / p.life, out = Math.min(1, (1 - t) * 2.6) * (t > 0.55 && Math.sin(p.age * 50 + p.vx) > 0.3 ? 0.35 : 1); // it glitters as it goes out
        ctx.strokeStyle = p.colour;
        for (const [from, to, pale, wide] of [[0.16, 0.09, 0.25, 1.4], [0.1, 0.04, 0.55, 2.2], [0.045, 0, 1, 3.2]]) {
          ctx.globalAlpha = this.world.there * out * pale;
          ctx.lineWidth = wide * p.size * (1 - 0.35 * t);
          ctx.beginPath();
          ctx.moveTo(p.x - p.vx * from, p.y - p.vy * from);
          ctx.lineTo(p.x - p.vx * to, p.y - p.vy * to);
          ctx.stroke();
        }
        ctx.fillStyle = '#fffbe8';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.1 * p.size, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    }
    draw(ctx) {
      this.drawDrift(ctx);
      for (const f of this.flakes) {
        ctx.save();
        ctx.globalAlpha *= Math.min(1, f.age / 0.7, f.life / (f.kind === 'snow' ? 0.5 : 1.5));
        ctx.translate(f.x, f.y);
        if (f.kind === 'fireflies') {
          const t = f.age + f.seed, r = 13 * f.size;
          ctx.globalAlpha *= 0.15 + 0.85 * Math.max(0, Math.sin(t * 1.5)) ** 2;
          ctx.drawImage(glowing(), -r, -r, 2 * r, 2 * r);
        } else {
          if (f.lies && f.kind !== 'snow') {
            ctx.translate(0, -2.2 * f.size);
            ctx.scale(1, 0.55);
          }
          ctx.rotate(f.turn);
          ctx.scale(f.size, f.size);
          SHAPES[f.kind](ctx, f);
        }
        ctx.restore();
      }
    }
    drawDrift(ctx) {
      const d = this.drift;
      if (!d) return;
      const y = this.world.floors[0].y, n = d.h.length, s = this.world.scale, LEAST = 0.3;
      const white = ctx.createLinearGradient(0, y - 9 * s, 0, y + 2);
      white.addColorStop(0, '#ffffff');
      white.addColorStop(1, '#cfdff2');
      for (let i = 0; i < n; i++) {
        if (d.h[i] <= LEAST) continue;
        let j = i;
        while (j + 1 < n && d.h[j + 1] > LEAST) j++;
        // One heap from cell i to cell j, its back as smooth as snow is.
        const at = (k) => [d.x0 + k * CELL, y - d.h[k]];
        const back = () => {
          ctx.moveTo(d.x0 + (i - 0.8) * CELL, y + 1);
          for (let k = i; k < j; k++) {
            const [x, h] = at(k), [x2, h2] = at(k + 1);
            ctx.quadraticCurveTo(x, h, (x + x2) / 2, (h + h2) / 2);
          }
          ctx.quadraticCurveTo(...at(j), d.x0 + (j + 0.8) * CELL, y + 1);
        };
        ctx.beginPath();
        back();
        ctx.lineTo(d.x0 + (j + 0.8) * CELL, y + 2);
        ctx.lineTo(d.x0 + (i - 0.8) * CELL, y + 2);
        ctx.closePath();
        ctx.fillStyle = white;
        ctx.fill();
        ctx.beginPath();
        back();
        ctx.strokeStyle = 'rgba(112,146,194,.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
        i = j;
      }
    }
  }

  globalScope.DockWorld.PARTS.push(Season);
})(typeof window !== 'undefined' ? window : globalThis);
