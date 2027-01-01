// What the pets do with each other: say hello nose to nose, wash each other, play catch, quarrel, go for a walk, and sleep
// side by side. Two of them play a little scene then: each has a script of its own, and both know of a third thing, `m`:
// m.here = the one that comes has arrived, m.off = one of them has been called away. Called together they all do something.
(function (globalScope) {
  const { clamp } = globalScope.Pets;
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

  // All of them, side by side. What they know of each other: m.line = who stands where, from left to right; m.at = their
  // places; m.mid = the middle of it; m.start = when it begins; m.pace = how fast the slowest of them walks.
  const PARTIES = {
    // One after the other leaps up, there and back again.
    *wave(mind, m, i) {
      const b = mind.body, w = mind.world, n = m.line.length, round = 0.17 * n + 0.7;
      for (let k = 0; k < 4; k++) {
        yield* mind.until(() => w.time >= m.start + k * round + 0.17 * (k % 2 ? n - 1 - i : i), 6);
        b.touched();
        if (k < 2) b.says('click');
        b.leap(b.x, b.floor.y, 30 * w.scale);
        yield* mind.until(() => b.mode === 'floor', 2);
      }
    },
    // They sing, and each of them has its turn.
    *sing(mind, m, i) {
      const b = mind.body, w = mind.world, s = w.scale;
      for (let beat = 0, was = -1; beat < 16; yield) {
        beat = Math.max(0, w.time - m.start) * 1.9;
        b.swayTo = 5 * s * Math.sin(beat * Math.PI * 0.5);
        if (Math.floor(beat) === was) continue;
        was = Math.floor(beat);
        b.squashV += 0.7;
        if (was % m.line.length !== i) continue;
        const h = b.headAt();
        b.touched();
        b.says('click');
        b.squashV += 1.8;
        for (const side of [-1, 1]) w.effects.add('note', h.x + side * h.r, h.y - h.r, { side, size: s });
      }
      b.swayTo = 0;
    },
    // All in a row to one end of the Dock and back.
    *parade(mind, m, i) {
      const b = mind.body, w = mind.world, f = b.floor, n = m.line.length, last = m.line[n - 1];
      const right = f.x1 - m.at[n - 1] - last.half, left = m.at[0] - m.line[0].half - f.x0, far = Math.min(360 * w.scale, Math.max(left, right)) * (right >= left ? 1 : -1);
      for (const [to, way, k] of [[m.at[i] + far, Math.sign(far), 0], [m.at[i], -Math.sign(far), 1]]) {
        // Whoever is in front goes first.
        yield* mind.until(() => w.time >= m.start + k * (Math.abs(far) / m.pace + 1.5 + 0.28 * n) + 0.28 * (way > 0 ? n - 1 - i : i), 12);
        yield* mind.go(to, false, m.pace);
      }
      yield* mind.wait(0.4);
    },
    // A cloud of dust with everybody in it. Afterwards nobody knows what it was about.
    *brawl(mind, m, i) {
      const b = mind.body, w = mind.world, s = w.scale, roll = (a, c) => mind.between(a, c);
      yield* mind.until(() => w.time >= m.start, 3);
      yield* mind.go(m.mid + (i - (m.line.length - 1) / 2) * 16 * s, true);
      const end = (m.end = m.end || w.time + 2.8);
      for (let next = 0, k = i; w.time < end; yield) {
        if ((next -= mind.dt) > 0) continue;
        next = roll(0.09, 0.2);
        b.pet.press(k % 2);
        b.pet.release(++k % 2);
        b.swayTo = (k % 2 ? 7 : -7) * s;
        b.squashV += roll(-2, 3);
        for (let j = 0; j < 3; j++) w.effects.add('puff', m.mid + roll(-58, 58) * s, b.y - roll(2, 58) * s, { size: roll(1.8, 3) * s, vx: roll(-40, 40), vy: roll(-34, 4), life: roll(0.4, 0.75) });
        w.effects.add(mind.dice() < 0.5 ? 'star' : 'spark', m.mid + roll(-64, 64) * s, b.y - roll(20, 76) * s, { size: roll(0.8, 1.3) * s });
      }
      b.swayTo = 0;
      b.pet.release(0);
      b.pet.release(1);
      b.leap(m.at[i], b.floor.y, roll(36, 62) * s);
      yield* mind.until(() => b.mode === 'floor', 2);
      yield* mind.wait(0.5);
      mind.sign('ask');
      yield* mind.wait(0.9);
      b.squashV += 2.4; // it shakes itself
    }
  };

  class Social {
    constructor(world) {
      this.world = world;
      this.next = 5;
      this.met = new Map();
      this.last = ''; // what they did when they were called together
    }
    hear(ev) {
      if (ev.kind === 'play' && ev.what === 'party' && this.world.awake()) this.party();
    }
    // They all come running, and then something begins. One that is alone looks around for the others.
    party(name) {
      const w = this.world, f = w.floors[0], line = w.residents.filter((r) => r.pet && r.mode !== 'hand' && !r.covered).sort((a, b) => a.x - b.x);
      if (line.length < 2) return void (line.length && !line[0].inside && line[0].mind.begin(this.alone(line[0].mind), 'party'));
      const gap = 14 * w.scale, wide = line.reduce((sum, r) => sum + 2 * r.half + gap, -gap), half = Math.min(wide, f.x1 - f.x0) / 2;
      const mid = clamp(line.reduce((sum, r) => sum + r.x / line.length, 0), f.x0 + half, f.x1 - half), at = [];
      line.reduce((x, r) => {
        at.push(x + r.half);
        return x + 2 * r.half + gap;
      }, mid - wide / 2);
      const names = Object.keys(PARTIES).filter((k) => k !== this.last);
      const m = { line, at, mid, here: 0, start: 0, late: w.time + 9, pace: 1.15 * Math.min(...line.map((r) => r.pet.pace())), name: name || names[Math.floor(w.dice() * names.length) % names.length] };
      this.last = m.name;
      line.forEach((r, i) => r.mind.begin(this.join(r.mind, m, i), 'party'));
      return m;
    }
    *alone(mind) {
      if (mind.body.asleep) yield* mind.wakeUp();
      for (let i = 0; i < 3; i++) {
        yield* mind.face(-mind.body.facing);
        if (i === 1) mind.sign('ask');
        yield* mind.wait(0.7);
      }
    }
    *join(mind, m, i) {
      const b = mind.body, w = this.world, n = m.line.length;
      let away = true;
      const here = () => {
        if (away) m.here++;
        away = false;
      };
      try {
        yield* mind.until(() => b.mode === 'floor', 3); // it may be in the middle of a leap
        if (b.inside) yield* w.part('Home').getUp(mind);
        else if (b.asleep) yield* mind.wakeUp();
        mind.sign('bang');
        for (let k = 0; k < 2 && b.mode === 'floor' && b.floor !== w.floors[0]; k++) yield* b.floor.kind === 'window' ? w.part('Windows').down(mind) : mind.goHome();
        yield* mind.go(m.at[i], true);
        yield* mind.face(Math.sign((n - 1) / 2 - i));
        here();
        yield* mind.until(() => m.here >= n || w.time > m.late, 12);
        m.start = m.start || w.time + 0.5;
        if (b.floor !== w.floors[0]) return;
        yield* PARTIES[m.name](mind, m, i);
        mind.heart();
        yield* mind.wait(mind.between(0.6, 2));
      } finally {
        here(); // nobody waits for one that has been called away
        if (b.pet) for (const button of [0, 1]) b.pet.release(button);
      }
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
