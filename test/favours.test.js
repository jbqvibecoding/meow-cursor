// What the pets on the Dock do for the user: say something, eat files, keep quiet, keep out of sight. And their menus.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, sound } = require('./dock-world');
const { Reminders } = require('../src/main/reminders');
const { thingsMenu, peaceMenu, petMenu, beside } = require('../src/main/dockMenu');
const { complete, patched, dockTexts, I18N } = require('../src/shared/config');

const alone = { friends: false, music: false, season: false };

test('a reminder comes after so many minutes at the computer, not of absence', () => {
  let idle = 0, can = true;
  const said = [], all = complete({ dock: { reminders: { water: { on: true, every: 60 }, eyes: { on: true, every: 20 }, own: { on: true, every: 30 } } } }).dock.reminders;
  const r = new Reminders({ settings: () => all, idle: () => idle, remind: (what) => (can ? void said.push(what) : false) });
  const work = (minutes) => {
    for (let i = 0; i < minutes * 3; i++) r.pass(20);
  };
  work(19.5);
  assert.deepEqual(said, []);
  work(1);
  assert.deepEqual(said, ['eyes'], 'the one that has no text stays silent');
  work(15);
  idle = 400;
  work(3);
  idle = 0;
  work(19.5);
  assert.deepEqual(said, ['eyes'], 'a break counts');
  can = false; // a film
  work(5);
  assert.deepEqual(said, ['eyes']);
  can = true;
  work(0.4);
  assert.deepEqual(said, ['eyes', 'eyes'], 'it is said as soon as one can');
  work(60);
  assert.ok(said.includes('water') && said.filter((w) => w === 'eyes').length === 5, said.join());
  all.own.text = 'call mum';
  work(31);
  assert.ok(said.includes('own'));
  all.eyes.on = all.water.on = all.own.on = false;
  said.length = 0;
  work(200);
  assert.deepEqual(said, []);
});

test('late in the evening one of them says so, until somebody goes to bed', () => {
  let time = new Date(2026, 0, 1, 20, 0).getTime(), idle = 0;
  const said = [], all = complete({ dock: { reminders: { late: { on: true, at: '23:00' } } } }).dock.reminders;
  const clock = () => `${new Date(time).getHours()}:${String(new Date(time).getMinutes()).padStart(2, '0')}`;
  const r = new Reminders({ settings: () => all, idle: () => idle, remind: (what) => void said.push(`${what} ${clock()}`), now: () => new Date(time) });
  const until = (h) => {
    do {
      time += 20000;
      r.pass(20);
    } while (new Date(time).getHours() !== h);
  };
  until(1);
  assert.deepEqual(said, ['late 23:00', 'late 23:30', 'late 0:00', 'late 0:30', 'late 1:00']);
  idle = 1000;
  until(2);
  assert.equal(said.length, 5, 'nobody is there');
  idle = 0;
  until(3);
  assert.deepEqual(said.slice(5), ['late 2:00', 'late 2:30'], 'whoever comes back is told at once');
  until(22);
  assert.equal(said.pop(), 'late 4:30', 'then it is early');
  until(0);
  assert.equal(said.pop(), 'late 0:00');
  assert.equal(said.pop(), 'late 23:30');
  assert.equal(said.pop(), 'late 23:00', 'the next evening again');
});

test('one of them says it, and whoever strokes it has read it', async () => {
  const w = await world(['puwpet:orange', 'dotkin:fox', 'duck'], { dock: alone }), notes = w.part('Notes');
  w.run(4);
  w.residents[0].nap();
  w.hear({ kind: 'say', text: '看看远处，歇歇眼睛', seconds: 10 });
  const { who } = notes.note;
  assert.ok(who !== w.residents[0], 'somebody who is awake');
  w.run(3, () => sound(w));
  const b = notes.bounds();
  assert.ok(b.bottom < who.y - 20 && b.left > 0 && b.right < 1440, JSON.stringify(b));
  assert.equal(who.mind.doing, 'say');
  w.run(8);
  assert.ok(!notes.note && who.mind.doing !== 'say' && !who.nod, 'time is up');

  w.hear({ kind: 'say', text: 'again', seconds: 60 });
  const again = notes.note.who;
  w.run(2);
  w.until(() => {
    w.pointerTo(again.x, again.y - again.tall * 0.5);
    return !notes.note;
  }, 6, 'it is read');
  // Everybody sleeps: one gets up.
  w.pointerTo(20, 20);
  w.residents.forEach((r) => (r.mind.begin(null), r.mode === 'floor' && r.nap()));
  w.hear({ kind: 'say', text: 'wake up', seconds: 8 });
  assert.ok(notes.note);
  w.run(4);
  assert.ok(!notes.note.who.asleep);
  // Nobody is there: nothing is said, and nothing breaks.
  w.event({ type: 'hidden', on: true });
  w.run(12);
  w.hear({ kind: 'say', text: 'hello?' });
  assert.equal(notes.note, null);
  w.free();
});

test('long words of ones own are broken into lines', () => {
  const { linesOf } = globalThis.DockNotes;
  assert.deepEqual(linesOf('喝口水吧'), ['喝口水吧']);
  assert.deepEqual(linesOf('   '), ['']);
  const long = linesOf('该去接孩子了，顺便买点牛奶和面包，别忘了带伞，今天下午可能会下雨');
  assert.ok(long.length >= 2 && long.every((l) => l.length <= 17), JSON.stringify(long));
  const words = linesOf('remember to call the dentist about the appointment next week');
  assert.ok(words.length >= 3 && words.every((l) => !/^\s|\s$/.test(l)) && words.join(' ').startsWith('remember to call the dentist'), JSON.stringify(words));
});

test('in a quiet hour everybody sleeps and nobody makes a sound', async () => {
  const w = await world(['puwpet:orange', 'dotkin:fox', 'corgi', 'schnauzer:schnauzer', 'duck'], { dock: {} });
  const heard = [];
  globalThis.MeowSound = { play: (...a) => heard.push(a), purr: () => heard.push('purr') };
  w.configure(complete({ ...w.all, sounds: true }));
  w.run(20);
  w.event({ type: 'quiet', on: true });
  heard.length = 0;
  w.until(() => w.residents.every((r) => r.asleep), 60, 'all sleep');
  w.hear({ kind: 'sound', level: 0.5 });
  w.event({ type: 'wheel', delta: 120, x: w.residents[0].x, y: w.residents[0].y });
  let awake = 0, all = 0;
  w.run(300, () => {
    sound(w);
    for (const r of w.residents) {
      all++;
      if (!r.asleep) awake++;
    }
  }, 1 / 30);
  assert.ok(awake / all < 0.15, `${Math.round((100 * awake) / all)} % of the time somebody is up`);
  // A hand may still stroke one: whoever lies in front.
  const front = w.residents.find((r) => w.under(r.x, r.y - 20) === r);
  w.until(() => {
    w.pointerTo(front.x + (Math.floor(w.time * 8) % 2 ? 8 : -8), front.y - 20);
    return front.mind.loved > 1;
  }, 20, 'it is stroked');
  assert.deepEqual(heard, []);
  w.pointerTo(20, 20);
  w.event({ type: 'quiet', on: false });
  w.until(() => w.residents.some((r) => !r.asleep), 5, 'somebody gets up');
  delete globalThis.MeowSound;
  w.free();
});

test('hidden means that nothing is drawn and nothing can be touched', async () => {
  const w = await world(['puwpet:orange', 'duck'], { dock: { ...alone, toys: { ball: 'yarn' } } });
  w.run(6);
  const [cat] = w.residents, at = cat.x;
  for (const kind of ['z', 'heart', 'note']) w.effects.add(kind, cat.x, cat.y - 60);
  w.event({ type: 'hidden', on: true });
  w.run(0.2);
  assert.ok(w.effects.busy && w.there > 0.05 && w.there < 0.3, 'it goes softly');
  w.run(0.5);
  assert.ok(!w.pets().length && !w.bounds().length && !w.effects.busy, 'and what flies around the pets goes with them');
  w.run(2);
  w.pointerTo(cat.x, cat.y - 20);
  w.run(0.5);
  assert.equal(w.over, null);
  assert.deepEqual(w.said.filter((s) => s[0] === 'grip').pop() || ['grip', null], ['grip', null]);
  w.event({ type: 'hidden', on: false });
  w.run(1);
  assert.ok(w.pets().length === 2 && Math.abs(cat.x - at) < 60, 'they are where they were');

  // In the middle of something: it stands still meanwhile, and the page has nothing to do. Then it goes on.
  w.hear({ kind: 'play', what: 'mouse' });
  w.hear({ kind: 'play', what: 'treat', index: 1 });
  const toys = w.part('Toys');
  w.until(() => toys.mouse.floor && toys.treats[0].eater, 20, 'a mouse runs, somebody eats');
  assert.equal(w.patience(), 0);
  w.event({ type: 'hidden', on: true });
  w.run(1);
  assert.equal(w.patience(), 0.25);
  w.event({ type: 'hidden', on: false });
  w.until(() => !toys.treats.length && !toys.mouse, 80, 'it is eaten, and the mouse has run down');
  w.free();
});

test('a file that is dragged onto one is caught, if they eat files', async () => {
  for (const eats of [true, false]) {
    for (const touch of [true, false]) {
      const w = await world(['puwpet:orange'], { dock: { ...alone, eats, touch } }), [cat] = w.residents;
      w.run(4);
      cat.mind.begin(cat.mind.wait(1e9), 'rest');
      w.pointerTo(400, 300);
      w.event({ type: 'down', button: 0, x: 400, y: 300 });
      w.run(0.6);
      w.pointerTo(cat.x, cat.y - cat.tall * 0.5);
      w.run(0.5);
      const grip = w.said.filter((s) => s[0] === 'grip').pop();
      assert.equal(!!(grip && grip[1]), eats, `eats: ${eats}, touch: ${touch}`);
      if (eats) {
        w.event({ type: 'up', button: 0, x: cat.x, y: cat.y - cat.tall * 0.5 });
        w.hear({ kind: 'grip', type: 'fed' });
        const files = w.part('Files');
        w.run(0.5);
        assert.equal(cat.mind.doing, 'feast');
        assert.ok(files.paper && files.paper.left < 0.9 && files.bounds());
        w.run(4, () => sound(w));
        assert.ok(!files.paper && cat.mind.doing !== 'feast');
        // One that cannot go there
        w.hear({ kind: 'grip', type: 'fed' });
        w.run(0.4);
        w.hear({ kind: 'grip', type: 'refused' });
        w.run(0.2);
        assert.ok(!files.paper && w.effects.all.some((e) => e.kind === 'ask'), 'it spits it out');
        w.run(4);
        assert.ok(!cat.swayTo && !cat.nod);
        // The system says so only after the meal
        w.hear({ kind: 'grip', type: 'fed' });
        w.until(() => files.eater === cat && !files.busy && !files.next, 6, 'the meal is over');
        w.hear({ kind: 'grip', type: 'refused' });
        w.run(0.2);
        assert.ok(files.busy && !files.paper && w.effects.all.some((e) => e.kind === 'ask'), 'it still says so');
        // What it must not touch it does not even taste, and says why
        w.until(() => !files.busy, 6, 'it has shaken its head');
        w.hear({ kind: 'grip', type: 'fed', nothing: true, why: 'not this one' });
        w.until(() => w.part('Notes').note, 6, 'it says why');
        assert.deepEqual([w.part('Notes').note.lines, w.part('Notes').note.who, files.paper], [['not this one'], cat, null]);
        w.run(12, () => sound(w));
        assert.ok(!files.why && !files.next && !files.busy);
        // One of two files: it eats that one and says why the other stays
        w.hear({ kind: 'grip', type: 'fed', nothing: false, why: 'not that one' });
        w.until(() => files.paper, 2, 'it eats');
        w.until(() => w.part('Notes').note, 9, 'it says why after the meal');
      }
      w.free();
    }
  }
});

test('somebody always eats it: whoever is in front, in the air, behind a ball, or only near by', async () => {
  const feed = (w, x, y) => {
    w.pointerTo(x, y);
    w.hear({ kind: 'grip', type: 'fed' });
    w.until(() => w.part('Files').paper, 4, 'somebody eats it');
    return w.part('Files').paper.who;
  };
  const w = await world(['puwpet:orange', 'puwpet:husky'], { dock: { ...alone, eats: true, toys: { ball: 'yarn' } } }), [cat, husky] = w.residents;
  w.run(5);
  for (const r of w.residents) r.mind.begin(r.mind.wait(1e9), 'rest');
  const middle = (r) => [r.x, r.y - r.tall / 2];
  husky.x = cat.x + 4;
  assert.equal(feed(w, ...middle(cat)), husky, 'the one in front');
  w.run(4);
  husky.x = cat.x + 300;
  const { ball } = w.part('Toys');
  Object.assign(ball, { x: cat.x, y: cat.y - 4, vx: 0, vy: 0 });
  assert.equal(w.under(cat.x, cat.y - 8), ball);
  assert.equal(feed(w, cat.x, cat.y - 8), cat, 'not the ball');
  w.run(4);
  husky.mind.begin(husky.mind.wait(1e9), 'rest');
  husky.drop();
  husky.y -= 120;
  assert.equal(husky.mode, 'air');
  assert.equal(feed(w, ...middle(husky)), husky, 'when it has landed');
  w.run(4);
  assert.equal(feed(w, husky.x + 90, husky.y - 160), husky, 'the nearest');
  w.settle({ pets: [] });
  w.hear({ kind: 'grip', type: 'fed' });
  w.run(1);
  assert.equal(w.part('Files').next, '');
  w.free();
});

test('the menus say and do what the settings are', () => {
  let s = complete({}), until = 0, hidden = false;
  const done = [];
  const lend = {
    settings: () => s,
    patch: (c) => (s = complete(patched(s, c))),
    play: (...a) => done.push(a),
    open: (i) => done.push(['open', i]),
    quiet: (m) => (until = m ? new Date(2026, 0, 1, 9, 5).getTime() : 0),
    quietUntil: () => until,
    hide: (on) => (hidden = on),
    hidden: () => hidden
  };
  const find = (menu, label) => menu.find((i) => i.label === label);
  const menu = () => petMenu(lend, { index: 2, name: '狐狸' });
  assert.equal(menu()[0].label, '狐狸');
  find(menu(), '给零食').click();
  find(menu(), '给猫薄荷').click();
  find(menu(), '添粮').click();
  const plays = find(menu(), '逗它玩').submenu;
  for (const what of ['逗猫棒', '红点', '发条老鼠', '蝴蝶']) find(plays, what).click();
  assert.deepEqual(done.splice(0), [['treat', 2], ['herb', 2], ['feed', 2], ['wand', 2], ['dot', 2], ['mouse', 2], ['butterfly', 2]]);
  assert.equal(find(menu(), '开大会').enabled, false, 'not for one alone');
  s.dock.pets.push({ id: 'duck' });
  find(menu(), '开大会').click();
  assert.deepEqual(done, [['party', 2]]);
  assert.ok(s.dock.toys.bowl.on, 'without a bowl there is nothing to fill');
  const ball = () => find(menu(), '球').submenu;
  assert.deepEqual(ball().filter((i) => i.checked).map((i) => i.label), ['不放']);
  find(ball(), '网球').click();
  assert.deepEqual(ball().filter((i) => i.checked).map((i) => i.label), ['网球']);
  find(menu(), '小床').click();
  assert.ok(find(menu(), '小床').checked && s.dock.toys.bowl.on && s.dock.toys.bed.from === '22:30', 'one change leaves the others alone');
  find(peaceMenu(lend), '安静一小时').click();
  assert.ok(find(peaceMenu(lend), '安静到 9:05').checked);
  find(peaceMenu(lend), '安静到 9:05').click();
  assert.equal(until, 0);
  find(peaceMenu(lend), '全部隐藏  (Alt+Shift+H)').click();
  assert.ok(hidden && find(peaceMenu(lend), '全部显示  (Alt+Shift+H)'));
  menu().pop().click();
  assert.deepEqual(done.pop(), ['open', 2]);
  s.language = 'en';
  assert.ok(find(petMenu(lend, {}), 'Treat') && !petMenu(lend, {})[0].type, 'a thing has no name');
  assert.equal(thingsMenu(lend).length, 9);

  const wide = { x: 0, y: 0, width: 1000, height: 700 };
  assert.ok(beside({ x: 100, y: 600, width: 60, height: 60 }, wide).x >= 160);
  assert.ok(beside({ x: 900, y: 600, width: 60, height: 60 }, wide).x < 700);
});

test('every text about the Dock is there in both languages and for both systems', () => {
  const { zh, en } = I18N;
  assert.deepEqual(Object.keys(en.dock), Object.keys(zh.dock));
  for (const language of ['zh', 'en'])
    for (const platform of ['win32', 'darwin'])
      for (const key of Object.keys(zh.dock)) {
        const text = JSON.stringify(dockTexts(language, platform)(key, { name: 'x', time: '1:00' }));
        assert.ok(!/\{\w+\}|undefined/.test(text), `${language} ${key}: ${text}`);
      }
  assert.match(dockTexts('zh', 'win32')('eats')[1], /回收站/);
  assert.match(dockTexts('en', 'darwin')('eats')[1], /Trash/);
});
