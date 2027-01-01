// The canvas of the overlay that is only as large as what is on it.
const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/overlay/layer');

// A canvas that remembers which pixels have something on them, as rectangles.
function fake() {
  const canvas = { width: 300, height: 150, style: {}, getContext: () => ctx, sizes: 0 };
  let marks = [], off = [0, 0], k = 1;
  const ctx = {
    setTransform: (a, _b, _c, _d, e, f) => ((k = a), (off = [e, f])),
    clearRect(x, y, w, h) {
      const l = x * k + off[0], t = y * k + off[1];
      marks = marks.filter((m) => !(m[0] >= l && m[1] >= t && m[2] <= l + w * k && m[3] <= t + h * k));
    },
    fillRect(x, y, w, h) {
      const inside = (v, most) => Math.min(most, Math.max(0, v)), m = [[x, y], [x + w, y + h]].map(([a, b]) => [inside(a * k + off[0], canvas.width), inside(b * k + off[1], canvas.height)]).flat();
      if (m[2] > m[0] && m[3] > m[1]) marks.push(m);
    }
  };
  for (const side of ['width', 'height']) {
    let v = canvas[side];
    Object.defineProperty(canvas, side, { get: () => v, set: (n) => ((v = n), canvas.sizes++, (marks = []), (off = [0, 0]), (k = 1)) });
  }
  return { canvas, marks: () => marks };
}
function layer({ width = 2000, height = 1000, dpr = 1 } = {}) {
  const thing = { at: [], bounds: () => thing.at.map(([x, y, w, h]) => ({ left: x, top: y, right: x + w, bottom: y + h })), draw: (ctx) => thing.at.forEach((r) => ctx.fillRect(...r)) };
  const { canvas, marks } = fake(), l = new globalThis.Layer(thing, canvas);
  l.page(width, height, dpr);
  // Where the marks are on the screen.
  const seen = () => marks().map((m) => [m[0] + l.x, m[1] + l.y, m[2] + l.x, m[3] + l.y]);
  return { l, thing, canvas, seen };
}

test('it is only as large as what is on it, and everything is where it should be', () => {
  for (const dpr of [1, 1.25, 2]) {
    const { l, thing, canvas, seen } = layer({ dpr });
    thing.at = [[400, 700, 80, 60], [700, 720, 80, 40]];
    l.show(0.1);
    assert.deepEqual(seen(), thing.at.map(([x, y, w, h]) => [x * dpr, y * dpr, (x + w) * dpr, (y + h) * dpr]));
    assert.ok(canvas.width < 720 * dpr + 260 && canvas.height < 80 * dpr + 260, `${canvas.width} x ${canvas.height}`);
    assert.equal(canvas.style.width, canvas.width / dpr + 'px');
    assert.equal(canvas.style.transform, `translate(${l.x / dpr}px, ${l.y / dpr}px)`);
    for (const v of [l.x, l.y]) assert.equal(v, Math.round(v), 'whole pixels of the screen: nothing gets blurred');
  }
});

test('it follows what moves without leaving anything behind, and seldom has to', () => {
  const { l, thing, canvas, seen } = layer();
  let moves = 0, was = '', most = 0;
  for (let i = 0; i < 600; i++) {
    // from one corner to the other and back again, and somewhat over the edge
    const k = 1 - Math.abs(1 - i / 300);
    thing.at = [[-50 + 2000 * k, -50 + 1000 * k, 100, 90]];
    l.show(1 / 60);
    const [[x, y, w, h]] = thing.at;
    assert.deepEqual(seen(), [[Math.max(0, x), Math.max(0, y), Math.min(2000, x + w), Math.min(1000, y + h)]]);
    assert.ok(l.x >= 0 && l.y >= 0 && l.x + canvas.width <= 2000 && l.y + canvas.height <= 1000, 'it never lies outside the page');
    if (canvas.style.transform !== was) moves++;
    was = canvas.style.transform;
    most = Math.max(most, canvas.width * canvas.height);
  }
  assert.ok(moves < 90, `it has moved ${moves} times in 600 pictures`);
  assert.ok(most < 400 * 400, `it was ${most} pixels large at most`);
});

test('when something large is over it grows small again, but not at once', () => {
  const { l, thing, canvas } = layer(), small = [[900, 900, 60, 60]];
  thing.at = [[0, 0, 2000, 1000]];
  l.show(0.02);
  assert.deepEqual([canvas.width, canvas.height], [2000, 1000], 'as large as the page, and no larger');
  thing.at = small;
  for (let i = 0; i < 60; i++) l.show(1 / 60);
  assert.equal(canvas.width, 2000);
  for (let i = 0; i < 180; i++) l.show(1 / 60);
  assert.ok(canvas.width < 400 && canvas.height < 400, `${canvas.width} x ${canvas.height}`);
  const sizes = canvas.sizes;
  for (let i = 0; i < 600; i++) l.show(1 / 60);
  assert.equal(canvas.sizes, sizes, 'then it stays as it is');
});

test('with nothing to show it is gone, and comes back', () => {
  const { l, thing, canvas, seen } = layer();
  l.show(0.1);
  assert.equal(l.on, false);
  thing.at = [[10, 10, 50, 50], [5000, 10, 50, 50], [30, 2000, 10, 10]]; // the others are beside the page
  l.show(0.1);
  assert.equal(l.on, true);
  assert.equal(canvas.style.display, 'block');
  assert.ok(canvas.width < 400);
  thing.at = [];
  l.show(0.1);
  assert.deepEqual([l.on, canvas.width, canvas.height, canvas.style.display], [false, 0, 0, 'none']);
  thing.at = [[10, 10, 50, 50]];
  l.show(0.1);
  assert.deepEqual(seen(), [[10, 10, 60, 60]]);
  l.page(800, 600, 1);
  assert.equal(l.on, false, 'another size of the page: it begins again');
});
