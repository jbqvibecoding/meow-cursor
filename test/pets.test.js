const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPets, dice } = require('./load.js');

// Pets made in a test that fails must not take the places of those in the next one.
const made = [];
test.afterEach(() => {
  for (const p of made.splice(0)) if (p.me == null || p.me >= 0) p.free();
});
const make = (Pets, spec, options) => {
  const p = Pets.make(spec, options);
  made.push(p);
  return p;
};

const ACTS = new Set('idle walk run sit loaf stretch groom sleep wake swat drag roll dizzy purr meow type busy play special petted'.split(' '));
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not within ${by} of ${b}`);

test('36 pets, each with its own id, names, a voice and something to hold', async () => {
  const Pets = await loadPets();
  const clay = globalThis.MeowPets.BUILTIN_PETS, themes = new Set(clay.map((p) => p.id));
  assert.equal(Pets.all.length, 36);
  assert.equal(new Set(Pets.all.map((p) => p.id)).size, 36);
  for (const p of Pets.all) {
    assert.ok(p.nameEn && p.nameZh, p.id);
    assert.ok(globalThis.MeowPets.PET_CATEGORIES.some((c) => c.id === p.category), `${p.id}: category ${p.category}`);
    assert.ok(['cat', 'cat_high', 'dog', 'duck', 'spider', 'crab', 'squeak', 'schnauzer'].includes(p.voice), `${p.id}: voice ${p.voice}`);
    if (p.engine) assert.ok(themes.has(p.prop), `${p.id}: prop ${p.prop}`);
    assert.equal(Pets.find(p.id).id, p.id);
  }
  assert.equal(Pets.find('dotkin:nobody').id, clay[0].id, 'an unknown pet becomes the first one');
});

test('the clay pet with the same prop takes the place of one that this computer cannot draw', async () => {
  const Pets = await loadPets(), { puwpet } = Pets.ENGINES;
  puwpet.failed = true;
  try {
    for (const p of puwpet.specs) assert.ok(Pets.find(p.id).id === p.prop && !Pets.find(p.id).engine, p.id);
    assert.equal(Pets.find('schnauzer:schnauzer').engine, 'schnauzer', 'nobody else is replaced');
  } finally {
    puwpet.failed = false;
  }
  assert.equal(Pets.find('puwpet:orange').engine, 'puwpet');
});

test('every pet comes to the pointer and then stands still', async () => {
  const Pets = await loadPets();
  for (const spec of Pets.all) {
    const p = make(Pets, spec, { x: 100, y: 100 });
    p.pointer(640, 420);
    for (let i = 0; i < 240; i++) p.step(1 / 60);
    const far = Math.hypot(p.x - 640, p.y - 420), before = [p.x, p.y];
    assert.ok(far < 75, `${spec.id} stays ${far.toFixed(0)} px away`);
    for (let i = 0; i < 30; i++) p.step(1 / 60);
    near(p.x, before[0], 2, `${spec.id} x`);
    near(p.y, before[1], 2, `${spec.id} y`);
    p.free();
  }
});

test('led along a floor it walks, runs and keeps level', async () => {
  const Pets = await loadPets();
  for (const spec of Pets.all) {
    for (const [gait, dir] of [['walk', 1], ['walk', -1], ['run', 1]]) {
      const p = make(Pets, spec, { x: 0, y: 300 }), v = gait === 'walk' ? p.pace() : p.dash() * 1.1;
      p.place(0, 500);
      let at = dir * p.reach(), from = 0, down = 0;
      const acts = new Map();
      for (let i = 0; i < 180; i++) {
        at += (dir * v) / 60;
        p.pointer(at, 500 + p.level());
        p.step(1 / 60);
        if (i === 60) from = p.x;
        if (i > 60) {
          down += p.y - 500;
          acts.set(p.act, (acts.get(p.act) || 0) + 1);
        }
        p.place(p.x, 500);
      }
      near(Math.abs(p.x - from) / (119 / 60), v, v * 0.05, `${spec.id} ${gait} speed`);
      near(down, 0, 3, `${spec.id} ${gait}: it leaves the floor by`);
      assert.ok((acts.get(gait) || 0) > 110, `${spec.id} should ${gait}: ${JSON.stringify([...acts])}`);
      assert.equal(p.facing, dir, `${spec.id} looks where it goes`);
      p.free();
    }
  }
});

test('left alone it falls asleep, and it wakes up', async () => {
  const Pets = await loadPets();
  for (const spec of Pets.all) {
    const p = make(Pets, spec, { x: 0, y: 0 });
    // The void eater never quite sleeps: it lies down and keeps one eye open.
    const asleep = () => p.act === 'sleep' || (spec.id === 'dotkin:void_eater' && p.act === 'loaf');
    let t = 0;
    while (!asleep() && t < 150) {
      p.step(1 / 30);
      t += 1 / 30;
    }
    assert.ok(asleep(), `${spec.id} is still awake after ${t.toFixed(0)} s (${p.act})`);
    near(t, p.sleepy(), 2, `${spec.id} falls asleep after`);
    assert.ok(p.lying());
    for (let i = 0; i < 90; i++) {
      p.pointer(i * 6, 0);
      p.step(1 / 60);
    }
    assert.ok(!asleep(), `${spec.id} does not wake up`);
    p.free();
  }
});

test('whatever the mouse does, the numbers stay sane', async () => {
  const Pets = await loadPets(), rnd = dice(11);
  for (const spec of Pets.all) {
    const p = make(Pets, spec, { x: 400, y: 400 });
    let x = 400, y = 400, vx = 0, vy = 0;
    for (let i = 0; i < 1500; i++) {
      if (i % 30 === 0) {
        const v = [0, 60, 300, 2500][(rnd() * 4) | 0], a = rnd() * 6.3;
        vx = v * Math.cos(a);
        vy = v * Math.sin(a);
      }
      const dt = rnd() < 0.02 ? 0.4 : 1 / 60;
      x = Math.max(0, Math.min(3000, x + vx * dt));
      y = Math.max(0, Math.min(2000, y + vy * dt));
      p.pointer(x, y);
      const dice6 = rnd();
      if (dice6 < 0.03) p.press((rnd() * 3) | 0);
      else if (dice6 < 0.08) for (const b of [0, 1, 2]) p.release(b);
      else if (dice6 < 0.11) p.wheel(rnd() < 0.5 ? 120 : -240);
      else if (dice6 < 0.12) p.volume('up', 0.5);
      else if (dice6 < 0.13) p.typed();
      else if (dice6 < 0.14) p.busy(rnd() < 0.5);
      else if (dice6 < 0.15) p.small(rnd() < 0.5);
      else if (dice6 < 0.17) p.stroke(rnd(), rnd() * 2 - 1, x, y);
      else if (dice6 < 0.18) p.stroke(0);
      else if (dice6 < 0.19) p.eat(rnd(), 1);
      else if (dice6 < 0.2) p.hold(rnd() < 0.5);
      else if (dice6 < 0.21) p.place(rnd() * 3000, rnd() * 2000);
      p.step(dt);
      const h = p.head(), b = p.box();
      for (const [what, v] of Object.entries({ x: p.x, y: p.y, hx: h.x, hy: h.y, r: h.r, left: b.left, top: b.top, facing: p.facing })) {
        assert.ok(Number.isFinite(v), `${spec.id}: ${what} is ${v} in step ${i}`);
      }
      assert.ok(ACTS.has(p.act), `${spec.id}: unknown act "${p.act}"`);
      assert.ok(Math.abs(p.facing) === 1);
      assert.ok(Math.hypot(p.ex, p.ey) < 60000, `${spec.id} ran away to ${p.ex}, ${p.ey}`);
    }
    p.free();
  }
});

test('carrying a pet to another place does not disturb it', async () => {
  const Pets = await loadPets();
  for (const spec of Pets.all) {
    const p = make(Pets, spec, { x: 200, y: 200 });
    for (let i = 0; i < 120; i++) p.step(1 / 60);
    const at = { x: p.pointerX - p.x, y: p.pointerY - p.y };
    for (let i = 0; i < 60; i++) {
      p.place(200 + i * 20, 200 - i * 3);
      p.pointer(p.x + at.x, p.y + at.y);
      p.step(1 / 60);
      assert.ok(!['walk', 'run', 'dizzy', 'drag'].includes(p.act), `${spec.id} begins to ${p.act} while it is carried`);
    }
    near(p.x, 200 + 59 * 20, 2, `${spec.id} x`);
    near(p.y, 200 - 59 * 3, 2, `${spec.id} y`);
    p.free();
  }
});

test('there is room for 16 of each engine, and places are given back', async () => {
  const Pets = await loadPets();
  for (const name of ['dotkin', 'schnauzer', 'puwpet']) {
    const spec = Pets.all.find((p) => p.engine === name);
    for (let round = 0; round < 3; round++) {
      const many = Array.from({ length: 16 }, () => make(Pets, spec, { x: 0, y: 0 }));
      assert.throws(() => Pets.make(spec, { x: 0, y: 0 }), /too many/);
      many.forEach((p) => p.step(1 / 60));
      many.forEach((p) => p.free());
    }
  }
});

test('no animal is cut off at the edge of its picture', async () => {
  const Pets = await loadPets(), rnd = dice(3);
  globalThis.ImageData = class {
    constructor(data, width, height) {
      Object.assign(this, { data, width, height });
    }
  };
  for (const spec of Pets.all.filter((p) => p.engine === 'dotkin' || p.engine === 'schnauzer')) {
    // With a scarf, a crown and glasses on, when there are any
    const p = make(Pets, spec, { x: 300, y: 300, style: { wears: { neck: 'scarf', head: 'crown', face: 'glasses' } } });
    let picture = null;
    p.sheet = () => ({ putImageData: (i) => (picture = i) });
    p.canvas = {};
    let vx = 0, x = 300;
    for (let i = 0; i < 900; i++) {
      if (i % 45 === 0) vx = [0, 50, -60, 400, -900][(rnd() * 5) | 0];
      x += vx / 60;
      p.pointer(x + (i % 300 > 270 ? 140 * Math.sin(i * 0.8) : 0), 300);
      if (rnd() < 0.02) p.press((rnd() * 3) | 0);
      if (rnd() < 0.05) p.release(0);
      if (rnd() < 0.02) p.wheel(rnd() < 0.5 ? 120 : -120);
      if (i % 200 === 199) p.volume('up', 1);
      p.step(1 / 60);
      if (i % 6) continue;
      const { w, h } = p.paint(), px = new Uint32Array(picture.data.buffer, picture.data.byteOffset, w * h);
      let edge = 0;
      for (let c = 0; c < w; c++) edge |= px[c] | px[(h - 1) * w + c];
      for (let r = 0; r < h; r++) edge |= px[r * w] | px[r * w + w - 1];
      assert.equal(edge >>> 24, 0, `${spec.id} is cut off while it does "${p.act}"`);
    }
    p.free();
  }
});
