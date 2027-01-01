// What the pets do with each other: say hello nose to nose, wash each other, play catch, quarrel, go for a walk, and sleep
// side by side. Two of them play a little scene then: each has a script of its own, and both know of a third thing, `m`:
// m.here = the one that comes has arrived, m.off = one of them has been called away.
(function (globalScope) {
  // So far apart their noses touch.
  const close = (a, b) => a.reach + b.reach;
  const toward = (a, b) => Math.sign(b.x - a.x) || a.facing;

  // The one goes to the other...
  function* comeTo(mind, you, m, gap = 1, fast = false) {
    const b = mind.body, side = toward(b, you);
    yield* mind.go(you.x - side * close(b, you) * gap, fast);
    yield* mind.face(toward(b, you));
    if (Math.abs(you.x - b.x) > close(b, you) * gap * 1.8 + 12) m.off = true;
    m.here = true;
  }
  // ...who sees it coming and turns round.
  function* expect(mind, you, m) {
    const b = mind.body;
    yield* mind.until(() => m.off || m.here || Math.abs(you.x - b.x) < 150 * mind.world.scale, 12);
    yield* mind.face(toward(b, you));
    yield* mind.until(() => m.off || m.here, 8);
    if (!m.here) m.off = true;
  }
  // Leans forward (or back) by `much`, at most for as long as the other is there.
  function* lean(mind, m, seconds, much) {
    for (let t = 0; t < seconds && !m.off; t += mind.dt) {
      mind.body.nod = much(t, t / seconds);
      yield;
    }
    mind.body.nod = 0;
  }
  const bow = (t, k) => 0.16 * Math.sin(Math.PI * k);

  // like = how well these two get on, 0..1
  const SCENES = {
    hello: {
      much: (like) => 1 + 2.5 * like,
      *first(mind, you, m) {
        yield* comeTo(mind, you, m);
        yield* mind.wait(0.35);
        yield* lean(mind, m, 0.28, (t, k) => 0.16 * k);
        if (m.off) return;
        const b = mind.body, w = mind.world, h = b.headAt();
        w.effects.add(m.like > 0.4 ? 'heart' : 'spark', h.x + b.facing * h.r, h.y - h.r * 1.2, { size: w.scale });
        b.says('boop');
        m.met = true;
        b.squashV += 1.5;
        yield* lean(mind, m, 0.35, (t, k) => 0.16 * (1 - k));
        yield* mind.wait(mind.between(0.5, 1.5));
      },
      *second(mind, you, m) {
        yield* expect(mind, you, m);
        yield* mind.wait(0.3);
        yield* lean(mind, m, 0.7, bow);
        mind.body.squashV += 1.5;
        yield* mind.wait(mind.between(0.8, 2.5));
      }
    },
    wash: {
      much: (like) => (like > 0.45 ? 2.6 * like : 0),
      *first(mind, you, m) {
        const b = mind.body;
        yield* comeTo(mind, you, m, 0.82);
        yield* mind.wait(0.5);
        try {
          yield* lean(mind, m, m.long, (t) => {
            b.pet.eat(0.22 + 0.16 * Math.sin(t * 9), -0.2);
            return 0.1 + 0.06 * Math.sin(t * 9);
          });
        } finally {
          b.pet.eat(0);
        }
        yield* mind.wait(mind.between(0.5, 2));
      },
      *second(mind, you, m) {
        const b = mind.body;
        yield* expect(mind, you, m);
        yield* mind.wait(0.5);
        mind.nextHeart = 0.9;
        for (let t = 0; t < m.long && !m.off; t += mind.dt) {
          b.pet.stroke(0.7, toward(b, you) * 0.6, you.x, b.y - b.tall);
          b.swayTo = toward(b, you) * 2.5 * mind.world.scale;
          if ((mind.nextHeart -= mind.dt) <= 0) mind.heart();
          yield;
        }
        b.pet.stroke(0);
        b.swayTo = 0;
        yield* mind.wait(mind.between(1, 3));
      }
    },
    catch: {
      much: (like, a, b) => 2 * Math.min(a.mind.energy * a.mind.keen, b.mind.energy),
      *first(mind, you, m) {
        const b = mind.body, w = mind.world, s = w.scale;
        yield* comeTo(mind, you, m, 1.7);
        // It crouches, wiggles, and off they go.
        for (let i = 0; i < 4 && !m.off; i++) {
          b.nod = 0.1;
          b.swayTo = (i % 2 ? 2.5 : -2.5) * s;
          yield* mind.wait(0.12);
        }
        b.nod = b.swayTo = 0;
        m.go = true;
        for (let t = 0; t < m.long && !m.off && (!you.floor || you.floor === b.floor); t += mind.dt) {
          const dx = you.x - b.x;
          if (Math.abs(dx) > close(b, you) * 1.2) b.lead(you.x - Math.sign(dx) * close(b, you), b.pet.dash() * 0.92);
          yield;
        }
        m.end = true;
        yield* mind.wait(0.6);
        b.squashV += 1.6; // out of breath
        yield* mind.wait(mind.between(1, 2));
      },
      *second(mind, you, m) {
        const b = mind.body, w = mind.world, f = b.floor;
        yield* expect(mind, you, m);
        yield* mind.until(() => m.off || m.go, 3);
        if (m.off) return;
        mind.sign('bang');
        let side = -toward(b, you);
        while (!m.end && !m.off) {
          const end = side > 0 ? f.x1 - b.half : f.x0 + b.half;
          yield* mind.go(end, true);
          if (m.end || m.off || b.mode !== 'floor') break;
          // At the end of the world it goes back over the other one.
          side = -side;
          yield* mind.until(() => m.end || m.off || Math.abs(you.x - b.x) < 110 * w.scale, 1.5);
          if (Math.abs(you.x - b.x) < 130 * w.scale) {
            const over = Math.max(f.x0 + b.half, Math.min(f.x1 - b.half, you.x + side * 90 * w.scale));
            b.leap(over, f.y, you.tall + 12 * w.scale);
            yield* mind.until(() => b.mode === 'floor', 2);
          }
        }
        yield* mind.wait(0.4);
        yield* mind.face(toward(b, you));
        b.squashV += 1.6;
        yield* mind.wait(mind.between(1, 2.5));
      }
    },
    quarrel: {
      much: (like) => 1.6 * (1 - like) ** 2,
      *first(mind, you, m) {
        yield* comeTo(mind, you, m, 1.35);
        yield* stare(mind, you, m);
        // Who has more in reserve stays.
        yield* (mind.energy >= you.mind.energy ? win : lose)(mind, you, m);
      },
      *second(mind, you, m) {
        yield* expect(mind, you, m);
        yield* stare(mind, you, m);
        yield* (mind.energy > you.mind.energy ? win : lose)(mind, you, m);
      }
    },
    walk: {
      much: (like) => 1 + like,
      *first(mind, you, m) {
        const b = mind.body;
        yield* comeTo(mind, you, m, 1.5);
        for (let t = 0; t < 14 && !m.off && !m.end; t += mind.dt) {
          const dx = you.x - b.x, gap = close(b, you) * 1.5;
          if (Math.abs(dx) > gap * 1.15) b.lead(you.x - Math.sign(dx) * gap, b.pet.pace() * 1.25);
          yield;
        }
        yield* mind.wait(mind.between(1, 2));
      },
      *second(mind, you, m) {
        const b = mind.body, f = b.floor, s = mind.world.scale;
        yield* expect(mind, you, m);
        if (m.off) return;
        // Away from the other one; where the way ends there, over it first.
        let side = -toward(b, you);
        if ((side > 0 ? f.x1 - b.x : b.x - f.x0) < 180 * s) {
          side = -side;
          b.leap(you.x + side * 80 * s, f.y, you.tall + 12 * s);
          yield* mind.until(() => b.mode === 'floor', 2);
          yield* mind.wait(0.3);
        }
        yield* mind.go(b.x + side * mind.between(160, 420) * s);
        m.end = true;
        yield* mind.face(toward(b, you));
        yield* mind.wait(mind.between(1, 3));
      }
    }
  };
  function* stare(mind, you, m) {
    const b = mind.body, slow = 2.6 + mind.dice();
    yield* mind.wait(0.3);
    yield* lean(mind, m, m.long * 0.6, (t) => {
      b.swayTo = -toward(b, you) * (2 + 1.5 * Math.sin(t * slow)) * mind.world.scale;
      return 0.05 + 0.05 * Math.sin(t * slow);
    });
    b.swayTo = 0;
  }
  function* win(mind, you, m) {
    const b = mind.body;
    if (m.off) return;
    yield* mind.paw(0);
    b.squashV += 2;
    yield* mind.wait(mind.between(1.5, 3));
  }
  function* lose(mind, you, m) {
    const b = mind.body, away = -toward(b, you), s = mind.world.scale;
    if (m.off) return;
    yield* mind.wait(0.12);
    mind.sign('bang');
    b.jump(away * 120 * s, -380 * Math.sqrt(s));
    yield* mind.until(() => b.mode === 'floor', 2);
    yield* mind.go(b.x + away * mind.between(120, 320) * s, true);
    yield* mind.wait(mind.between(1, 2));
  }

  class Social {
    constructor(world) {
      this.world = world;
      this.next = 5;
      this.met = new Map();
    }
    // How well two get on: it is always the same for the same two.
    like(a, b) {
      const [p, q] = [a.card.id, b.card.id].sort(), kind = (r) => String(r.spec.voice || '').slice(0, 3);
      let n = 7;
      for (const c of p + '&' + q) n = (n * 31 + c.charCodeAt(0)) % 9973;
      const catAndDog = ['cat', 'dog'].every((k) => [kind(a), kind(b)].some((v) => v === k || (k === 'dog' && v === 'sch')));
      return Math.min(1, 0.25 + 0.75 * (n / 9973)) * (catAndDog ? 0.6 : 1);
    }
    step(dt) {
      const w = this.world;
      if (!w.settings.friends || !w.awake() || w.quiet || w.residents.length < 2 || (this.next -= dt) > 0) return;
      this.next = 1.5;
      const free = w.residents.filter((r) => r.pet && r.mind.free), pairs = [];
      for (const a of free) for (const b of free) if (a !== b && a.floor === b.floor && Math.abs(a.x - b.x) < 800 * w.scale) pairs.push([a, b]);
      if (!pairs.length) return;
      const [a, b] = pairs[Math.min(pairs.length - 1, Math.floor(w.dice() * pairs.length))], key = [a.key, b.key].sort().join();
      const since = w.time - (this.met.has(key) ? this.met.get(key) : w.time - 60);
      if (w.dice() > 0.3 * w.zest * Math.min(1, since / 90)) return;
      this.met.set(key, w.time);
      this.next = (8 + 14 * w.dice()) / w.zest;
      this.meet(a, b);
    }
    meet(a, b, name) {
      const like = this.like(a, b), all = Object.entries(SCENES).map(([k, v]) => [k, v.much(like, a, b)]), dice = this.world.dice;
      if (!name) {
        let at = dice() * all.reduce((n, x) => n + x[1], 0);
        name = (all.find((x) => (at -= x[1]) < 0) || all[0])[0];
      }
      const m = { like, long: 3 + 4 * dice() }, play = function* (script, mind, you) {
        const me = mind.body;
        try {
          yield* script(mind, you, m);
          m.done = (m.done || 0) + 1;
        } finally {
          if (!m.done) m.off = true;
          me.nod = me.swayTo = 0;
          if (me.pet) me.pet.stroke(0);
        }
      };
      a.mind.begin(play(SCENES[name].first, a.mind, b), name);
      b.mind.begin(play(SCENES[name].second, b.mind, a), name);
      return m;
    }
    // Where one sleeps there is room for another.
    whims(mind) {
      const w = this.world, b = mind.body;
      if (!w.settings.friends || mind.energy > 0.8) return [];
      const r = w.residents.find((o) => o !== b && o.asleep && o.floor === b.floor && Math.abs(o.x - b.x) < 600 * w.scale && this.like(b, o) > 0.35 && !w.residents.some((x) => x !== b && x !== o && x.asleep && Math.abs(x.x - o.x) < close(x, o) * 1.3));
      return r ? [['huddle', 5 * (1 - mind.energy), () => this.huddle(mind, r)]] : [];
    }
    *huddle(mind, you) {
      const b = mind.body, side = toward(b, you);
      yield* mind.go(you.x - side * (b.half + you.half) * 1.1);
      yield* mind.face(dicey(mind) ? side : -side);
      if (you.asleep && Math.abs(you.x - b.x) < (b.half + you.half) * 1.6) yield* mind.nap(mind.between(40, 100));
    }
  }
  const dicey = (mind) => mind.dice() < 0.5;

  globalScope.DockSocial = Social;
  globalScope.DockWorld.PARTS.push(Social);
})(typeof window !== 'undefined' ? window : globalThis);
