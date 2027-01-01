// The plush pets are drawn by the graphics card, and how well depends on how fast it is.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPets, script } = require('./load');

// As much of WebGL2 as the painter uses. Every sample takes so many milliseconds; the clock tells a picture later. Without a
// clock one has to wait for the picture, and time goes by.
let now = 0;
function card({ sample, timed = true, renderer = 'ANGLE (Intel, Intel(R) UHD Graphics 620)' }) {
  const info = { UNMASKED_RENDERER_WEBGL: 'renderer' }, clock = { TIME_ELAPSED_EXT: 'elapsed', GPU_DISJOINT_EXT: 'disjoint' };
  let port = [0, 0], program = null, pass = 0, running = null, todo = 0;
  const done = [], texts = [], gl = new Proxy({
    texts,
    getExtension: (name) => (name === 'WEBGL_debug_renderer_info' ? info : timed && name === 'EXT_disjoint_timer_query_webgl2' ? clock : null),
    getParameter: (what) => (what === 'renderer' ? renderer : false),
    getProgramParameter: () => true,
    isContextLost: () => false,
    shaderSource: (_s, text) => texts.push(text),
    createProgram: () => ({ body: /vec4 body\(/.test(texts[texts.length - 1]) }),
    useProgram: (p) => (program = p),
    getUniformLocation: (_p, name) => name,
    uniform1i: (name, value) => name === 'pass' && (pass = value),
    viewport: (_x, _y, w, h) => (port = [w, h]),
    // The body is the work. The first sample is one for every pixel, two pixels of three need the other three as well.
    drawArrays: () => {
      const work = program.body ? port[0] * port[1] * sample * (pass ? 2 / 3 : 1) : 0;
      todo += work;
      if (running) running.ns += work * 1e6;
    },
    readPixels: () => ((now += todo), (todo = 0)),
    createQuery: () => ({ ns: 0 }),
    beginQuery: (_t, q) => (running = q),
    endQuery: () => (done.push(running), (running = null)),
    getQueryParameter: (q, what) => (what === 'QUERY_RESULT' ? q.ns : done.indexOf(q) < done.length - 1 || q.seen || !(q.seen = true))
  }, { get: (o, k) => (k in o ? o[k] : /^[A-Z0-9_]+$/.test(String(k)) ? k : () => ({})) });
  return gl;
}
function painter(how) {
  const gl = card(how), canvas = { width: 1, height: 1, getContext: () => gl, addEventListener() {} };
  const p = new globalThis.PlushPainter(() => canvas);
  p.check();
  // Draws it a few times as the plush pets do, and tells how the last time was.
  return (w, h) => {
    let m;
    for (let i = 0; i < 40; i++) {
      m = p.manner(w * h);
      p.draw(new Float32Array(166 * 4), Math.ceil(w * m.size), Math.ceil(h * m.size), m.simple);
    }
    return m;
  };
}

test('a fast graphics card draws every plush pet at its best, a slow one a simpler picture, none at all a smaller one', async () => {
  await loadPets();
  script('pets/puwpet-shader.js');
  const fast = painter({ sample: 2e-5 })(213, 202);
  assert.deepEqual([fast.simple, fast.size], [false, 1]);
  assert.ok(Math.abs(fast.work - 213 * 202 * 3 * 2e-5) < 0.1, `it takes ${fast.work} ms`);

  const slow = painter({ sample: 6e-5 }), m = slow(213, 202);
  assert.deepEqual([m.simple, m.size], [true, 1], 'with one sample there are no more than 4 ms');
  assert.ok(m.work < 4, `it takes ${m.work} ms`);
  assert.equal(slow(107, 101).simple, false, 'a small picture is no work for it');

  const none = painter({ sample: 1.5e-3, renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)' })(107, 101);
  assert.deepEqual([none.simple, none.size], [true, 0.7]);
  assert.ok(none.work > 2 * 7 && none.work < 2 * 9, `the processor does it, on several cores at once: ${none.work}`);
});

test('without a clock it finds out by waiting for a picture now and then', async (t) => {
  await loadPets();
  script('pets/puwpet-shader.js');
  t.mock.method(performance, 'now', () => now);
  const none = painter({ sample: 1.5e-3, timed: false, renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)' })(107, 101);
  assert.deepEqual([none.simple, none.size], [true, 0.7]);
  assert.ok(none.work > 2 * 7 && none.work < 2 * 9, `it takes ${none.work} ms`);
  const fast = painter({ sample: 2e-5, timed: false })(213, 202);
  assert.deepEqual([fast.simple, fast.size], [false, 1]);
});

test('the first picture is drawn before anybody waits for it, and says nothing about the speed of the card', async (t) => {
  await loadPets();
  script('pets/puwpet-shader.js');
  t.mock.method(performance, 'now', () => now);
  for (const timed of [true, false]) {
    const gl = card({ sample: 2e-5, timed }), drawn = [];
    const p = new globalThis.PlushPainter(() => ({ width: 1, height: 1, getContext: () => gl, addEventListener() {} }));
    p.check();
    // It takes a second, and the card is done only after a while.
    let left = 3;
    const pause = async () => (left -= 1);
    Object.assign(gl, { fenceSync: () => 'fence', getSyncParameter: () => (left ? 'UNSIGNALED' : 'SIGNALED'), drawArrays: () => (drawn.push(1), (now += 1000)) });
    await p.warm(new Float32Array(166 * 4), pause);
    assert.equal(drawn.length, 2 + 8, 'one sample for the simple picture, four for the fine one, and each in two parts');
    assert.equal(left, 0, 'it has waited until the card was done');
    assert.deepEqual([p.pace, p.waiting.length, p.manner(213 * 202).simple], [0, 0, false]);
  }
});

test('the shaders stay small: what is long is called from one place only, for every call is a copy', async () => {
  await loadPets();
  script('pets/puwpet-shader.js');
  const gl = card({ sample: 1 });
  new globalThis.PlushPainter(() => ({ getContext: () => gl, addEventListener() {} }));
  const [body, rest, more] = gl.texts.filter((t) => t.includes('uniform int pass;')).map((t) => t.replace(/\/\/.*/g, ''));
  assert.ok(body && rest && !more);
  for (const text of [body, rest]) assert.equal(text.match(/^(layout.*)?out /gm).length, 1, 'one thing to fill, or Direct3D compiles it once more at the first picture');
  const once = (text, names) => {
    for (const name of names) assert.equal(text.match(new RegExp(`\\b${name}\\(`, 'g')).length, 2, `${name}() itself and one call`);
  };
  once(body, ['begin', 'even', 'body', 'map', 'core', 'skull', 'ear', 'ear_hole', 'face_at', 'socket', 'muzzle', 'cheek_fur', 'chest_fur', 'jaw', 'hollow', 'tongue', 'limb', 'paint']);
  once(rest, ['begin', 'even', 'shade', 'pet', 'ground_shadow', 'eyes', 'snout_beads', 'keyboard', 'keyboard_at', 'star_at', 'heart_at']);
});

test('a picture that is much work for the graphics card comes less often', async () => {
  const Pets = await loadPets();
  const pet = { work: 20, paper: {}, age: 0, pictures: 0, due: () => pet.age * 60, repaint: () => (pet.pictures++, (pet.age = 0)) };
  const second = () => {
    pet.pictures = 0;
    for (let i = 0; i < 60; i++) {
      pet.age += 1 / 60;
      Pets.refresh([pet], 1 / 60);
    }
    return pet.pictures;
  };
  second();
  const few = second();
  assert.ok(few >= 17 && few <= 23, `${few} pictures a second of 20 ms each are two fifths of the time`);
  pet.work = 0;
  second();
  assert.ok(second() >= 59, 'without work there is one for each refresh');
});
