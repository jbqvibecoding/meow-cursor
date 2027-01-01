// A Dock world for tests: no window, no helper, and time passes as fast as it can.
const assert = require('node:assert/strict');
const { loadPets, dice } = require('./load');
const { complete } = require('../src/shared/config');

const W = 1440, H = 900;
const rect = (x, y, width, height) => ({ x, y, width, height });
const icons = Array.from({ length: 14 }, (_, i) => rect(340 + i * 52, 842, 48, 48));
const MAC = { at: rect(0, 0, W, H), work: rect(0, 25, W, 805), bar: rect(330, 834, 740, 62), edge: 'bottom', autohide: false, icons, exact: true, full: false };
const IDS = ['tabby', 'duck', 'puwpet:orange', 'puwpet:husky', 'dotkin:void_eater', 'dotkin:miko', 'dotkin:fox', 'dotkin:hamster', 'schnauzer:schnauzer'];
const card = (id) => ({ id, presetId: null, wears: null });

// What it tells the main process is in w.said, as [what, more].
async function world(ids, { screen = MAC, seed = 5, dock = {} } = {}) {
  await loadPets();
  const said = [], roll = dice(seed);
  const w = new globalThis.DockWorld({ x: 0, y: 0, width: W, height: H }, { dice: roll, tell: (what, more) => said.push([what, more]) });
  w.settle = (more) => w.configure(complete({ sounds: false, dock: { pets: ids.map(card), ...dock, ...more } }));
  w.now = () => new Date(2026, 5, 10, 12, 0);
  w.settle();
  w.hear({ kind: 'screen', screen });
  w.said = said;
  w.run = (seconds, look, dt = 1 / 60) => {
    for (let t = 0; t < seconds; t += dt) {
      w.step(dt);
      if (look) look(t);
    }
  };
  // Until something is true, and that has to happen in time.
  w.until = (test, seconds, what) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      if (test()) return t;
      w.step(1 / 60);
      sound(w);
    }
    assert.fail(`${what}: not within ${seconds} s (${w.residents.map((r) => `${r.spec.id} ${r.mind.doing} ${r.mode} at ${Math.round(r.x)}`).join('; ')})`);
  };
  w.put = (r, x) => {
    r.shift(x - r.x);
    r.halt();
  };
  w.pointerTo = (x, y) => w.event({ type: 'move', x, y });
  return w;
}

// What must be true of every pet at any time.
function sound(w) {
  for (const r of w.residents) {
    const name = `${r.spec.id} ${r.mind.doing}`;
    assert.ok([r.x, r.y, r.vx, r.vy, r.squash, r.tilt, r.sway].every(Number.isFinite), `${name}: a number is broken`);
    const beyond = r.mode === 'floor' ? 1 : 60; // a hand at the edge of the screen holds it by the scruff, not by its feet
    assert.ok(r.x > -beyond && r.x < W + beyond, `${name}: is at ${r.x}`);
    if (r.mode !== 'floor') continue;
    assert.ok(w.floors.includes(r.floor) || r.floor.kind === 'window', `${name}: stands on a floor of the past`);
    assert.ok(Math.abs(r.y - r.floor.y) < 0.01, `${name}: floats at ${r.y}, its floor is at ${r.floor.y}`);
    assert.ok(r.x >= r.floor.x0 - 0.01 && r.x <= r.floor.x1 + 0.01, `${name}: ${r.x} is beside its floor`);
  }
}

module.exports = { world, sound, rect, card, W, H, MAC, IDS };
