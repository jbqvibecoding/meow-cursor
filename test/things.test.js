// What else there is on the Dock: windows to stand on, each other, toys, a bowl and a bed, music.
const test = require('node:test');
const assert = require('node:assert/strict');
const { dice } = require('./load');
const { world, sound, rect, card, W, H, MAC } = require('./dock-world');

const win = (id, x, y, width, height) => ({ ...rect(x, y, width, height), id, solid: true });
const alone = { friends: false, music: false };
// Nothing but what the test asks for.
const still = (w) => w.residents.forEach((r) => r.mind.begin(r.mind.wait(1e9), 'rest'));
const TOYS = (more) => ({ ball: 'none', bowl: { on: false, at: 0.1, times: [] }, bed: { on: false, at: 0.9, from: '22:30', to: '07:00' }, ...more });

test('on a window they go where it goes, duck when it is covered, and fall when it is closed', async () => {
  const w = await world(['puwpet:orange'], { dock: alone }), [cat] = w.residents;
  let at = win(7, 400, 500, 500, 200);
  w.hear({ kind: 'windows', windows: [at] });
  w.run(3);
  cat.jump(0, 0);
  Object.assign(cat, { x: 600, y: 420 });
  w.until(() => cat.mode === 'floor', 3, 'it lands');
  assert.equal(cat.floor.win, 7);
  still(w);
  w.run(1);
  assert.deepEqual(w.said.filter((s) => s[0] === 'track').pop(), ['track', [7]], 'the helper is asked to watch it');

  // It is moved about, and the slow list of all windows tells old news in between.
  const old = { ...at }, off = cat.x - at.x;
  for (let i = 0; i < 90; i++) {
    at = { ...at, x: 400 + 120 * Math.sin(i / 15), y: 500 - 60 * Math.sin(i / 20) };
    w.hear({ kind: 'track', at: { ...rect(at.x, at.y, 500, 200), id: 7 } });
    if (i % 20 === 7) w.hear({ kind: 'windows', windows: [{ ...old }] });
    w.run(1 / 60, () => sound(w));
    assert.ok(Math.abs(cat.y - at.y) < 0.01 && Math.abs(cat.x - at.x - off) < 2, `it stays where it stands: ${cat.x - at.x - off}, ${cat.y - at.y}`);
  }

  const cover = win(8, 300, 300, 800, 380);
  w.hear({ kind: 'windows', windows: [cover, at] });
  w.run(1);
  assert.ok(cat.covered && cat.alpha < 0.01 && cat.floor.win === 7, 'it ducks');
  assert.equal(w.under(cat.x, cat.y - 20), null, 'nobody can touch it there');
  w.hear({ kind: 'windows', windows: [at] });
  w.run(1);
  assert.ok(!cat.covered && cat.alpha > 0.9 && cat.floor.win === 7, 'and is there again');

  w.hear({ kind: 'track', at: { id: 7, lost: true } });
  assert.equal(cat.mode, 'air');
  w.until(() => cat.mode === 'floor', 3, 'it comes down');
  assert.equal(cat.floor.kind, 'bar');
  w.run(0.1);
  assert.deepEqual(w.said.filter((s) => s[0] === 'track').pop(), ['track', []]);

  // Covered for long it comes home by itself.
  w.hear({ kind: 'windows', windows: [at] });
  Object.assign(cat, { x: at.x + 200, y: at.y - 80 });
  cat.jump(0, 0);
  w.until(() => cat.mode === 'floor', 3, 'it lands again');
  assert.equal(cat.floor.win, 7);
  w.hear({ kind: 'windows', windows: [cover, at] });
  w.run(36);
  assert.ok(cat.floor && cat.floor.kind === 'bar' && cat.alpha > 0.9, `it is at home: ${cat.mode}`);
  w.free();
});

test('a window that becomes narrower pushes them along, and one that grows over the screen lets them fall', async () => {
  const w = await world(['tabby'], { dock: alone }), [cat] = w.residents;
  w.hear({ kind: 'windows', windows: [win(3, 200, 400, 700, 300)] });
  w.run(3);
  Object.assign(cat, { x: 860, y: 330 });
  cat.jump(0, 0);
  w.until(() => cat.mode === 'floor' && cat.floor.win === 3, 3, 'it stands on it');
  still(w);
  w.run(0.5);
  for (let wide = 700; wide >= 300; wide -= 10) {
    w.hear({ kind: 'track', at: { ...rect(200, 400, wide, 300), id: 3 } });
    w.run(1 / 60, () => sound(w));
  }
  assert.ok(cat.floor && cat.floor.win === 3 && cat.x < 500, `it stands at ${cat.x}`);
  w.hear({ kind: 'track', at: { ...rect(0, 25, W, H - 25), id: 3 } });
  w.hear({ kind: 'windows', windows: [win(3, 0, 25, W, H - 25)] });
  w.until(() => cat.mode === 'floor' && cat.floor.kind !== 'window', 3, 'it comes down');
  w.free();
});

test('by themselves they climb up to windows and come down again', async () => {
  const w = await world(['puwpet:orange', 'dotkin:fox', 'corgi'], { dock: { ...alone, energy: 'lively' } }), been = new Set(), back = new Set();
  w.hear({ kind: 'windows', windows: [win(1, 420, 700, 500, 110)] });
  w.run(900, () => {
    sound(w);
    for (const r of w.residents) {
      if (r.mode !== 'floor') continue;
      if (r.floor.kind === 'window') been.add(r);
      else if (been.has(r)) back.add(r);
    }
  }, 1 / 30);
  assert.ok(been.size >= 2 && back.size >= 2, `${been.size} were up there, ${back.size} came back`);
  w.free();
});

test('every meeting of two comes to an end, even if one of them is taken away', async () => {
  const pairs = [['puwpet:orange', 'dotkin:fox'], ['duck', 'schnauzer:schnauzer'], ['tabby', 'dotkin:hamster']];
  for (const pair of pairs) {
    for (const name of ['hello', 'wash', 'catch', 'quarrel', 'walk']) {
      for (const disturbed of [false, true]) {
        const w = await world(pair), [a, b] = w.residents, social = w.part('Social'), label = `${pair.join(' + ')}: ${name}`;
        w.run(3);
        w.put(a, 560);
        w.put(b, 760);
        social.next = 1e9;
        const m = social.meet(a, b, name);
        if (disturbed) {
          w.run(1 + 3 * w.dice(), () => sound(w));
          w.pointerTo(b.x, b.y - 20);
          b.grab(w.pointer);
          w.run(0.5, () => sound(w));
          b.release();
          w.until(() => a.mind.doing !== name, 12, `${label} without the other`);
        } else {
          w.until(() => m.done === 2, 45, label);
          if (name === 'hello') assert.ok(m.met, `${label}: nose to nose`);
        }
        w.until(() => !a.nod && Math.abs(a.sway) < 0.5 && a.mode === 'floor', 30, `${label}: everything is as before`);
        w.free();
      }
    }
  }
});

test('five of them have a life together', async (t) => {
  const w = await world(['puwpet:orange', 'dotkin:fox', 'corgi', 'schnauzer:schnauzer', 'duck'], { dock: { toys: TOYS({ ball: 'yarn', bowl: { on: true, at: 0.1, times: ['12:05'] } }) } });
  const seen = {}, was = new Map(), from = Date.now();
  w.now = () => new Date(2026, 5, 10, 12, 0, w.time);
  w.run(900, () => {
    sound(w);
    for (const r of w.residents) {
      if (was.get(r) !== r.mind.doing) seen[r.mind.doing] = (seen[r.mind.doing] || 0) + 1;
      was.set(r, r.mind.doing);
    }
  }, 1 / 30);
  t.diagnostic(JSON.stringify(seen) + ` in ${Date.now() - from} ms`);
  for (const k of ['stroll', 'rest', 'nap', 'icon', 'ball', 'dine']) assert.ok(seen[k], `somebody does ${k}`);
  const meetings = ['hello', 'wash', 'catch', 'quarrel', 'walk'].reduce((n, k) => n + (seen[k] || 0), 0);
  assert.ok(meetings >= 10 && meetings <= 150, `${meetings} times somebody met somebody`);
  w.free();
});

test('the same two always get on in the same way, and who is switched off stays alone', async () => {
  const w = await world(['puwpet:orange', 'dotkin:fox', 'schnauzer:schnauzer'], { dock: { friends: false } }), s = w.part('Social'), [a, b, c] = w.residents;
  assert.equal(s.like(a, b), s.like(b, a));
  assert.ok([s.like(a, b), s.like(a, c), s.like(b, c)].every((v) => v > 0 && v <= 1));
  const doing = new Set();
  w.run(400, () => w.residents.forEach((r) => doing.add(r.mind.doing)), 1 / 30);
  for (const k of ['hello', 'wash', 'catch', 'quarrel', 'walk', 'huddle']) assert.ok(!doing.has(k), k);
  w.free();
});

test('a ball is thrown about and always comes back to where they live', async () => {
  for (const kind of ['yarn', 'rubber', 'tennis']) {
    const w = await world(['puwpet:orange', 'dotkin:dog'], { dock: { ...alone, toys: TOYS({ ball: kind }) } }), toys = w.part('Toys'), roll = dice(3);
    w.until(() => toys.ball && toys.ball.rests, 8, 'it falls in and lies still');
    still(w);
    w.run(0.5);
    for (let n = 0; n < 15; n++) {
      const { ball } = toys, p = { x: ball.x, y: ball.y - ball.r };
      w.pointerTo(p.x, p.y);
      w.run(0.15);
      assert.equal(w.under(p.x, p.y), ball, 'the hand is on it');
      w.gripped({ type: 'down', button: 0 });
      w.event({ type: 'down', button: 0, ...p });
      const vx = (roll() - 0.5) * 60, vy = (roll() - 0.9) * 30;
      w.run(0.2);
      assert.ok(ball.held, 'the hand has it');
      for (let i = 0; i < 12; i++) {
        p.x = Math.max(0, Math.min(W, p.x + vx));
        p.y = Math.max(0, Math.min(H, p.y + vy));
        w.pointerTo(p.x, p.y);
        w.run(1 / 60);
      }
      w.event({ type: 'up', button: 0, ...p });
      assert.ok(!ball.held && !w.pressed);
      w.pointerTo(20, 20);
      const t = w.until(() => {
        assert.ok([ball.x, ball.y, ball.vx, ball.vy, ...ball.turn].every(Number.isFinite), 'a number is broken');
        assert.ok(ball.x > -1 && ball.x < W + 1, `it is at ${ball.x}`);
        return ball.rests && ball.floor.kind === 'bar';
      }, 25, 'it lies on the Dock again');
      assert.ok(t > 0.1);
    }
    w.free();
  }
});

test('a dog brings back what one throws, a cat plays with it', async () => {
  const play = async (id, seed) => {
    const w = await world([id], { seed, dock: { ...alone, toys: TOYS({ ball: 'tennis' }) } }), [r] = w.residents, { ball } = (w.run(5), w.part('Toys'));
    Object.assign(ball, { x: 500, y: 834, vx: 0, floor: w.floors[0] });
    w.put(r, 460);
    still(w);
    w.pointerTo(470, 760);
    ball.grab(w.pointer);
    w.run(0.1);
    Object.assign(ball, { vx: 600, vy: -300 });
    ball.release();
    r.mind.begin(w.part('Toys').playBall(r.mind), 'ball');
    let had = false, back = null, moved = 0, x = ball.x;
    w.run(14, () => {
      sound(w);
      if (had && !ball.holder && back == null) back = Math.abs(ball.x - 470);
      had = had || ball.holder === r;
      moved += Math.abs(ball.x - x);
      x = ball.x;
    });
    w.free();
    return { had, back, moved };
  };
  for (const seed of [1, 2, 3, 4]) {
    for (const dog of ['dotkin:dog', 'puwpet:corgi', 'schnauzer:schnauzer', 'shiba']) {
      const r = await play(dog, seed);
      assert.ok(r.had && r.back < 110, `${dog} ${seed}: ${JSON.stringify(r)}`);
    }
    for (const cat of ['puwpet:orange', 'dotkin:miko', 'tabby']) {
      const r = await play(cat, seed);
      assert.ok(!r.had && r.moved > 150, `${cat} ${seed}: ${JSON.stringify(r)}`);
    }
  }
});

test('a treat falls down and is eaten by the one it is for', async () => {
  const w = await world(['puwpet:orange', 'dotkin:fox', 'duck'], { dock: alone }), toys = w.part('Toys');
  w.run(4);
  still(w);
  for (const index of [1, 0, 2, 2]) {
    const r = w.residents[index], energy = (r.mind.energy = 0.4);
    w.hear({ kind: 'play', what: 'treat', index });
    assert.equal(toys.treats.length, 1);
    w.until(() => !toys.treats.length, 20, 'it is eaten');
    assert.ok(w.residents.some((o) => o.mind.energy > 0.45), 'and did somebody good');
    assert.ok(r.mind.energy >= energy - 0.05);
    still(w);
    w.run(0.5);
    assert.ok(w.residents.every((o) => !o.nod && !o.pet.eats), 'nobody goes on eating');
  }
  // As many as one likes, but not without end.
  for (let i = 0; i < 40; i++) w.hear({ kind: 'play', what: 'treat' });
  assert.ok(toys.treats.length <= 12);
  w.residents.forEach((r) => r.mind.begin(null));
  w.until(() => !toys.treats.length, 100, 'all are gone');
  w.free();
});

test('nobody has to be asked twice to play with the feather', async () => {
  const w = await world(['puwpet:orange', 'dotkin:miko', 'corgi'], { dock: alone }), toys = w.part('Toys'), [cat, other, dog] = w.residents;
  w.run(4);
  w.residents.forEach((r, i) => w.put(r, 500 + i * 160));
  w.pointerTo(700, 600);
  // One plays with a ball, one sleeps, and it is the wand of the third one, which sleeps too.
  w.settle({ toys: { ball: 'yarn' } });
  w.run(0.1);
  cat.mind.begin(toys.playBall(cat.mind), 'ball');
  for (const r of [other, dog]) r.mind.begin(r.mind.nap(60), 'nap');
  w.until(() => other.asleep && dog.asleep, 10, 'two to fall asleep');
  if (cat.mind.doing !== 'ball') cat.mind.begin(toys.playBall(cat.mind), 'ball');
  w.hear({ kind: 'play', what: 'wand', index: dog.index });
  w.run(0.1);
  assert.deepEqual([cat, other, dog].map((r) => r.mind.doing), ['wand', 'nap', 'wand']);
  w.until(() => !dog.asleep, 3, 'the dog to wake up');
  assert.ok(other.asleep, 'nobody wakes the third one');
  // Each of them stops for a while and comes again.
  let breaks = 0, was = 'wand';
  w.run(80, () => {
    if (cat.mind.doing !== was && was === 'wand') breaks++;
    was = cat.mind.doing;
  });
  assert.ok(breaks >= 2 && breaks < 9, `${breaks} breaks in 80 seconds`);
  w.free();
});

test('the feather is caught, and a click puts it away', async () => {
  const w = await world(['puwpet:orange', 'dotkin:miko'], { dock: alone }), toys = w.part('Toys');
  w.run(4);
  w.pointerTo(700, 740);
  w.hear({ kind: 'play', what: 'wand' });
  assert.ok(toys.wand && w.patience() === 0);
  let hits = 0;
  const { caught } = toys.wand.prey;
  toys.wand.prey.caught = (b) => {
    const got = caught(b);
    hits += got ? 1 : 0;
    return got;
  };
  w.run(45, (t) => {
    w.pointerTo(700 + 130 * Math.sin(t * 1.1), 740 + 25 * Math.sin(t * 2.3));
    sound(w);
    assert.ok(toys.wand.rope.p.every((q) => Number.isFinite(q.x + q.y)));
  });
  assert.ok(hits >= 2, `they caught it ${hits} times`);
  w.event({ type: 'down', button: 0, x: 700, y: 740 });
  w.event({ type: 'up', button: 0, x: 700, y: 740 });
  assert.equal(toys.wand, null);
  w.run(20, () => sound(w));
  w.free();
});

test('a meal is not missed when the computer has slept over its time', async () => {
  const w = await world(['puwpet:orange'], { dock: { ...alone, toys: TOYS({ bowl: { on: true, at: 0.3, times: ['8:00', '0:10'] } }) } }), { bowl } = w.part('Home');
  let now = new Date(2026, 5, 10, 7, 30);
  w.now = () => now;
  w.run(1);
  assert.equal(bowl.level, 0);
  now = new Date(2026, 5, 10, 9, 15);
  w.run(1);
  assert.ok(bowl.level > 0.9, 'breakfast, late');
  bowl.level = 0;
  now = new Date(2026, 5, 10, 23, 50);
  w.run(1);
  assert.equal(bowl.level, 0, 'nothing was due since');
  now = new Date(2026, 5, 11, 0, 20);
  w.run(1);
  assert.ok(bowl.level > 0.9, 'over midnight too');
  w.free();
});

test('the bowl is filled at the set time, and they eat from it', async () => {
  const w = await world(['puwpet:orange', 'dotkin:fox', 'capybara'], { dock: { ...alone, toys: TOYS({ bowl: { on: true, at: 0.3, times: ['8:00', '18:00'] } }) } }), home = w.part('Home');
  let minute = 7 * 60 + 58;
  w.now = () => new Date(2026, 5, 10, 0, minute);
  w.run(4);
  assert.equal(home.bowl.level, 0);
  minute = 8 * 60;
  w.run(1.5);
  assert.ok(home.bowl.level > 0.9, 'breakfast');
  w.until(() => home.bowl.level < 0.6, 40, 'they eat');
  w.until(() => w.residents.some((r) => r.mind.hunger < 0.2), 90, 'somebody is full');
  const at = home.bowl.x;
  w.run(60, () => sound(w));
  assert.ok(home.bowl.level >= 0 && home.bowl.x === at);
  // A click fills it too, and it can be moved.
  const x = home.bowl.x, y = home.bowl.y - 6;
  home.bowl.level = 0;
  w.residents.forEach((r) => w.put(r, 800));
  still(w);
  w.pointerTo(x, y);
  w.run(0.15);
  const press = () => (w.event({ type: 'down', button: 0, x, y }), w.gripped({ type: 'down', button: 0 }));
  press();
  w.event({ type: 'up', button: 0, x, y });
  w.run(1);
  assert.ok(home.bowl.level > 0.9);
  press();
  w.run(0.2);
  w.pointerTo(x + 200, y - 80);
  w.run(0.3);
  assert.ok(home.bowl.held && home.bowl.lift > 20);
  w.event({ type: 'up', button: 0, x: x + 200, y: y - 80 });
  w.run(1);
  assert.ok(Math.abs(home.bowl.x - x - 200) < 3 && home.bowl.lift === 0);
  const [what, more] = w.said.filter((s) => s[0] === 'toys').pop();
  assert.equal(what, 'toys');
  assert.ok(Math.abs(more.bowl.at - home.bowl.at) < 0.001, 'its place is remembered');
  w.free();
});

test('at bedtime one goes to bed and stays there till the morning', async () => {
  const bed = { on: true, at: 0.5, from: '22:30', to: '07:00' };
  for (const id of ['puwpet:orange', 'tabby', 'dotkin:hamster', 'schnauzer:schnauzer']) {
    const w = await world([id, 'puwpet:husky'], { dock: { ...alone, toys: TOYS({ bed }) } }), home = w.part('Home');
    let hour = 23;
    w.now = () => new Date(2026, 5, 10, hour, 0);
    w.until(() => home.bed.who && home.bed.who.asleep, 120, `${id}: somebody sleeps in the bed`);
    const r = home.bed.who;
    w.run(5);
    assert.ok(Math.abs(r.x - home.bed.x) < 4, `${id}: in the middle of it, not ${Math.round(r.x - home.bed.x)} beside`);
    w.run(300, () => assert.equal(r.inside, home.bed), 1 / 20);
    // The Dock gets another icon: the bed moves, and who is in it too.
    w.hear({ kind: 'screen', screen: { ...MAC, bar: rect(300, 834, 860, 62) } });
    w.run(0.5);
    assert.ok(Math.abs(r.x - home.bed.x) < 4, `${id}: it is taken along`);
    hour = 9;
    w.until(() => !home.bed.who, 2400, `${id}: it gets up`);
    w.until(() => r.mode === 'floor' && !r.perch && !r.still, 10, `${id}: and is up`);
    w.free();
  }
});

test('whoever takes the bed away throws out who is in it', async () => {
  const w = await world(['puwpet:orange'], { dock: { ...alone, toys: TOYS({ bed: { on: true, at: 0.5, from: '00:00', to: '23:59' } }) } }), home = w.part('Home'), [cat] = w.residents;
  w.until(() => home.bed.who === cat && cat.mode === 'floor', 60, 'it is in bed');
  w.run(2);
  const { bed } = home;
  assert.equal(w.under(bed.x, bed.y - 20), cat, 'one strokes the cat, not the bed');
  assert.equal(w.under(bed.x + 38, bed.y - 6), bed);
  bed.grab(w.pointer);
  assert.ok(cat.mode === 'air' && !cat.inside);
  bed.release();
  w.until(() => bed.who === cat && cat.asleep, 90, 'it goes back');
  w.settle({ toys: TOYS() });
  assert.ok(!home.bed && !cat.inside);
  w.run(5, () => sound(w));
  w.free();
});

test('times of the day go over midnight too', async () => {
  const { within, minutes } = (await world([]), globalThis.DockHome), at = (h, m = 0) => new Date(2026, 0, 1, h, m);
  assert.deepEqual([minutes('22:30'), minutes('7:05'), minutes('x'), minutes(null)], [1350, 425, null, null]);
  assert.deepEqual([22, 23, 0, 6, 7, 12].map((h) => within('22:30', '07:00', at(h))), [false, true, true, true, false, false]);
  assert.deepEqual([12, 13, 14, 15].map((h) => within('13:00', '14:30', at(h))), [false, true, true, false]);
  assert.equal(within('8:00', '8:00', at(8)), false);
});

test('they listen when music plays, not to a ping and not to themselves', async () => {
  const listening = async (script) => {
    const w = await world(['puwpet:orange', 'dotkin:fox'], { dock: { friends: false } }), heard = [];
    w.run(4);
    for (const r of w.residents) r.mind.begin(r.mind.rest(1e9), 'rest');
    for (const [level, seconds, own] of script) {
      w.hear({ kind: 'sound', level });
      w.run(seconds, () => own && (w.saidAt = w.time));
      heard.push(w.residents.filter((r) => r.mind.doing === 'listen').length);
    }
    const sways = w.residents.some((r) => r.swayTo);
    w.free();
    return [...heard, sways];
  };
  assert.deepEqual(await listening([[0.5, 1.5], [0, 5]]), [0, 0, false], 'a ping');
  assert.deepEqual(await listening([[0.5, 8, true]]), [0, false], 'their own voices');
  assert.deepEqual(await listening([[0.5, 10]]), [2, true], 'music');
  assert.deepEqual(await listening([[0.5, 5], [0, 2], [0.3, 5]]), [2, 2, 2, true], 'the next song');
  assert.deepEqual(await listening([[0.5, 5], [0, 7]]), [2, 0, false], 'silence');
});

test('when the pets go, their things go too', async () => {
  const w = await world(['tabby'], { dock: { ...alone, toys: TOYS({ ball: 'yarn', bowl: { on: true, at: 0.1, times: [] }, bed: { on: true, at: 0.9, from: '1:00', to: '2:00' } }) } });
  w.run(8);
  assert.ok(w.there === 1 && w.bounds().length >= 4);
  w.hear({ kind: 'screen', screen: { ...MAC, full: true } });
  w.run(2);
  assert.ok(w.there === 0 && !w.bounds().length && w.patience() >= 0.25, 'nothing is drawn in a game');
  assert.equal(w.touchable, false);
  w.hear({ kind: 'screen', screen: MAC });
  w.run(2);
  assert.equal(w.there, 1);
  w.settle({ pets: [card('tabby')], enabled: false });
  w.run(2);
  assert.equal(w.there, 0);
  w.free();
});
