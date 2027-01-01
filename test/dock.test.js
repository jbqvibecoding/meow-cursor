// The pets on the Dock live through an hour here, in seconds.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPets, dice } = require('./load');
const { complete } = require('../src/shared/config');

const W = 1440, H = 900;
const rect = (x, y, width, height) => ({ x, y, width, height });
const icons = Array.from({ length: 14 }, (_, i) => rect(340 + i * 52, 842, 48, 48));
const MAC = { at: rect(0, 0, W, H), work: rect(0, 25, W, 805), bar: rect(330, 834, 740, 62), edge: 'bottom', autohide: false, icons, exact: true, full: false };
const IDS = ['tabby', 'duck', 'puwpet:orange', 'puwpet:husky', 'dotkin:void_eater', 'dotkin:miko', 'dotkin:fox', 'dotkin:hamster', 'schnauzer:schnauzer'];

async function world(ids, { screen = MAC, seed = 5, dock = {} } = {}) {
  await loadPets();
  const said = [], roll = dice(seed);
  const w = new globalThis.DockWorld({ x: 0, y: 0, width: W, height: H }, { dice: roll, tell: (what, more) => said.push([what, more]) });
  w.configure(complete({ sounds: false, dock: { pets: ids.map((id) => ({ id, presetId: null, wears: null })), ...dock } }));
  w.hear({ kind: 'screen', screen });
  w.said = said;
  w.run = (seconds, look, dt = 1 / 60) => {
    for (let t = 0; t < seconds; t += dt) {
      w.step(dt);
      if (look) look(t);
    }
  };
  return w;
}
// What must be true of every pet at any time.
function sound(w) {
  for (const r of w.residents) {
    const name = `${r.spec.id} ${r.mind.doing}`;
    assert.ok([r.x, r.y, r.vx, r.vy, r.squash, r.tilt, r.sway].every(Number.isFinite), `${name}: a number is broken`);
    assert.ok(r.x > -1 && r.x < W + 1, `${name}: is at ${r.x}`);
    if (r.mode !== 'floor') continue;
    assert.ok(w.floors.includes(r.floor) || r.floor.kind === 'window', `${name}: stands on a floor of the past`);
    assert.ok(Math.abs(r.y - r.floor.y) < 0.01, `${name}: floats at ${r.y}, its floor is at ${r.floor.y}`);
    assert.ok(r.x >= r.floor.x0 - 0.01 && r.x <= r.floor.x1 + 0.01, `${name}: ${r.x} is beside its floor`);
  }
}

test('every pet falls in, lands on the Dock and lives there by itself', async (t) => {
  for (const id of IDS) {
    const w = await world([id]), spent = {}, seconds = 900;
    let first = null, walked = 0, x = null;
    w.run(
      seconds,
      (at) => {
        sound(w);
        const r = w.residents[0];
        if (first == null && r.mode === 'floor') first = at;
        if (x != null && r.mode === 'floor') walked += Math.abs(r.x - x);
        x = r.x;
        const what = r.mode !== 'floor' ? r.mode : r.asleep ? 'asleep' : Math.abs(r.speed) > 15 ? 'walking' : 'there';
        spent[what] = (spent[what] || 0) + 1;
      },
      1 / 30
    );
    const part = (k) => Math.round(((spent[k] || 0) / (seconds * 30)) * 100);
    t.diagnostic(`${id}: ${['walking', 'there', 'asleep', 'air'].map((k) => `${part(k)} % ${k}`).join(', ')}, ${Math.round(walked)} pixels`);
    assert.ok(first < 2, 'it lands soon');
    assert.ok(part('walking') >= 3 && part('asleep') >= 5 && part('asleep') < 85, 'it walks and sleeps');
    w.free();
  }
});

test('whatever a hand does to them, they come down on a floor', async () => {
  const w = await world(['tabby', 'puwpet:orange', 'dotkin:fox', 'schnauzer:schnauzer', 'dotkin:capybara']), roll = dice(11);
  const p = { x: 700, y: 400 };
  const move = (x, y) => w.event({ type: 'move', x: (p.x = Math.min(W - 1, Math.max(0, x))), y: (p.y = Math.min(H - 1, Math.max(0, y))) });
  w.run(3);
  for (let n = 0; n < 60; n++) {
    const r = w.residents[n % 5];
    move(r.x, r.y - r.tall / 2);
    w.run(0.12, () => sound(w));
    w.gripped({ type: 'down', button: 0 });
    if (n % 3) {
      const vx = (roll() - 0.5) * 50, vy = (roll() - 0.8) * 40;
      w.run(0.2);
      if (w.residents.some((o) => o.mode === 'hand')) {
        for (let i = 0; i < 4 + 20 * roll(); i++) {
          move(p.x + vx, p.y + vy);
          w.run(1 / 60, () => sound(w));
        }
      }
    }
    w.event({ type: 'up', button: 0, x: p.x, y: p.y });
    assert.ok(w.residents.every((o) => o.mode !== 'hand'), 'nobody hangs in a hand that has let go');
    w.run(2.2, () => sound(w));
    const up = w.residents.filter((o) => o.mode !== 'floor' && !o.mind.plan);
    assert.deepEqual(up.map((o) => [o.spec.id, o.mode, o.x, o.y, o.vx, o.vy, o.mind.doing]), [], 'everybody has landed');
  }
  w.free();
});

test('a stroked pet stays below the hand and likes it, and in the end it falls asleep', async () => {
  for (const id of IDS) {
    for (let seed = 1; seed <= 6; seed++) {
      const w = await world([id], { seed }), r = w.residents[0], at = { x: 700, y: 300 };
      const to = (x, y, seconds) => {
        const from = { ...at }, n = Math.round(seconds * 60);
        for (let i = 1; i <= n; i++) {
          Object.assign(at, { x: from.x + ((x - from.x) * i) / n, y: from.y + ((y - from.y) * i) / n });
          w.event({ type: 'move', ...at });
          w.run(1 / 60);
        }
      };
      w.run(4 + seed);
      for (let i = 0; i < 20 && r.mind.doing !== 'attend'; i++) {
        to(r.x, r.y - r.tall * 0.6, 0.15);
        w.run(0.25);
      }
      assert.equal(r.mind.doing, 'attend', `${id}: it notices the hand`);
      w.run(0.2);
      const x = r.x, from = at.x;
      for (let i = 0; i < 80; i++) to(from + (i % 2 ? -13 : 13), at.y, 0.1);
      assert.ok(Math.abs(r.x - x) < 3, `${id}: it slips away by ${Math.round(r.x - x)}`);
      assert.ok(r.mind.loved > 5 && r.asleep, `${id}: ${r.mind.loved} s, ${r.pet.act}`);
      w.free();
    }
  }
});

test('a hand is felt in whatever order the mouse and the grip tell of it', async () => {
  const w = await world(['puwpet:orange']), [cat] = w.residents, at = () => ({ x: cat.x, y: cat.y - cat.tall / 2 });
  w.run(4);
  const hook = (type) => w.event({ type, button: 0, ...at() }), grip = (type) => w.gripped({ type, button: 0 });
  const orders = [
    [() => hook('down'), () => grip('down'), () => hook('up'), () => grip('up')],
    [() => grip('down'), () => hook('down'), () => grip('up'), () => hook('up')],
    [() => hook('down'), () => hook('up'), () => grip('down'), () => grip('up')]
  ];
  for (const pause of [0, 0.03, 0.3]) {
    for (const [n, order] of orders.entries()) {
      if (n === 2 && pause > 0.1) continue;
      w.event({ type: 'move', ...at() });
      w.run(0.3);
      cat.mind.begin(null);
      const was = [];
      for (const say of order) {
        say();
        w.run(pause, () => was.push(cat.mode));
      }
      assert.equal(w.pressed, null, `${n}: it has let go`);
      if (pause < 0.1) assert.equal(cat.mind.doing, 'boop', `${n}, ${pause} s: a click`);
      else assert.ok(was.includes('hand'), `${n}: it was picked up`);
      w.run(3);
      assert.equal(cat.mode, 'floor');
    }
  }
  w.free();
});

test('the Dock may change under them', async () => {
  const w = await world(['tabby', 'puwpet:corgi', 'dotkin:dog']);
  w.run(3);
  const show = (screen) => {
    w.hear({ kind: 'screen', screen });
    w.run(1.5, () => sound(w));
  };
  for (const screen of [
    { ...MAC, bar: rect(400, 834, 600, 62) },
    { ...MAC, autohide: true },
    MAC,
    { ...MAC, bar: rect(300, 800, 800, 96) },
    { ...MAC, edge: 'left', bar: rect(0, 200, 70, 500), work: rect(74, 25, W - 74, H - 25) },
    { ...MAC, full: true },
    MAC
  ]) {
    show(screen);
    assert.ok(w.residents.every((r) => r.mode === 'floor'), JSON.stringify(screen.bar));
  }
  w.free();
});

test('the settings decide who lives there', async () => {
  const w = await world(['tabby', 'puwpet:corgi']);
  w.run(3);
  const [cat, dog] = w.residents, at = dog.x;
  const say = (dock) => w.configure(complete({ sounds: false, dock }));
  const card = (id) => ({ id, presetId: null, wears: null });
  say({ pets: [card('tabby'), card('dotkin:fox')] });
  assert.deepEqual(w.residents.map((r) => r.spec.id), ['tabby', 'dotkin:fox']);
  assert.equal(w.residents[0], cat, 'the first one is still the same');
  assert.equal(w.residents[1].x, at, 'the new one comes where the old one was');
  say({ pets: [card('dotkin:fox')] });
  assert.deepEqual(w.residents.map((r) => r.spec.id), ['dotkin:fox']);
  w.hear({ kind: 'who', who: [] });
  assert.equal(w.residents.length, 0, 'it lives on another screen');
  w.hear({ kind: 'who', who: [0] });
  assert.equal(w.residents.length, 1);
  say({ enabled: false, pets: [card('dotkin:fox')] });
  assert.equal(w.residents.length, 0);
  w.free();
});
