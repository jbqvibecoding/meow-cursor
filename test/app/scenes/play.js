// What one can play with the pets on the Dock: a red dot, a clockwork mouse, a butterfly, catnip, and all of them together.
const { grip, menuOf, CAT } = require('../look');

module.exports = async (api) => {
  const { W, H, mouse, desk, shot, wait, until, check, in: page } = api;
  const n = 14, size = 50, wide = n * 54 + 16, left = Math.round((W - wide) / 2), bar = [left, H - 66, wide, 62];
  const icons = Array.from({ length: n }, (_, i) => [left + 8 + i * 54, H - 60, size, size]);
  const low = { x: left - 60, y: H - 330, width: Math.min(W - left + 60, wide + 120), height: 330 };
  const pets = () => page('overlay.dock.residents.map((r) => ({ mode: r.mode, x: r.x, doing: r.mind.plan ? r.mind.doing : "" }))');
  const toys = (code) => page(`(() => { const toys = overlay.dock.part('Toys'), social = overlay.dock.part('Social'); return ${code}; })()`);
  const doing = async (what) => (await pets()).filter((p) => p.doing === what).length;

  desk([{ at: [0, 0, W, H], work: [0, 25, W, H - 25 - 70], bar, edge: 'bottom', autohide: false, icons, exact: true, full: false }], []);
  await until(async () => (await pets()).length === 5 && (await pets()).every((p) => p.mode === 'floor'), 30, 'the pets to stand on the Dock');
  const { choose } = await menuOf(api, 0, CAT);

  // The red dot lies on the Dock below the hand.
  await mouse.go(W / 2, H - 200, 0.2);
  choose('红点');
  await until(() => toys('!!toys.wand && toys.wand.name === "dot"'), 3, 'the red dot');
  let turn = 0;
  const draw = async () => void (await mouse.go(W / 2 + 200 * Math.sin(++turn / 8), H - 200 + 30 * Math.sin(turn / 5), 0.1));
  const hunted = await until(async () => (await draw(), turn > 15 && (await toys('overlay.dock.residents.some((r) => r.mind.doing === "dot" && Math.abs(r.x - toys.wand.x) < 70)'))), 20, 'somebody to run after the dot');
  await shot('dot', low);
  check(hunted && (await toys('Math.abs(toys.wand.x - overlay.dock.pointer.x) < 40 && toys.wand.y === overlay.dock.floors[0].y')), 'they run after the dot, which lies on the Dock below the hand');
  await mouse.click();
  await until(() => toys('!toys.wand'), 3, 'the dot to go out');

  // The mouse runs by itself. When it has run down, a real click winds it up again.
  choose('发条老鼠');
  await until(() => toys('!!toys.mouse'), 3, 'the mouse');
  await until(() => toys('toys.mouse.floor && toys.mouse.pinned > 0.2'), 25, 'somebody to catch the mouse');
  await shot('mouse', low);
  await toys('(toys.mouse.spring = 0.001, 0)');
  await until(() => toys('toys.mouse.rests'), 8, 'the mouse to run down');
  await until(
    async () => {
      const at = await toys('({ x: toys.mouse.x, y: toys.mouse.y })');
      await mouse.go(at.x, at.y - 9, 0.1);
      await wait(0.25);
      return grip().isVisible() && toys('overlay.dock.over === toys.mouse');
    },
    10,
    'the grip to lie on the mouse'
  );
  for (const type of ['mouseDown', 'mouseUp']) grip().webContents.sendInputEvent({ type, x: 25, y: 25, button: 'left', clickCount: 1 });
  const wound = await until(() => toys('toys.mouse.spring > 0.8'), 3, 'the mouse to be wound up');
  check(wound, 'the mouse runs, is caught, runs down, and a click winds it up again');
  await toys('(toys.mouse.still = 99, 0)');
  await mouse.go(W / 2, H - 320, 0.2);

  // The butterfly sits down on one that holds still, and here the cat does. (When they hit at it too often it leaves: not now.)
  choose('蝴蝶');
  await until(() => toys('!!toys.fly'), 3, 'the butterfly');
  await page('(({ mind }) => (mind.begin(mind.wait(60), "still"), 0))(overlay.dock.residents[0])');
  const sits = await until(() => toys('(() => { const f = toys.fly; f.hits = 0; f.age = Math.min(Math.max(f.age, 7), 20); if (!f.seat && !f.want) f.next = 0; return !!f.seat && f.age; })()'), 60, 'the butterfly to sit down');
  await wait(0.6);
  await shot('butterfly', low);
  check(sits, 'the butterfly has sat down on a head');
  await toys('(toys.fly && (toys.fly.age = 999), 0)');
  await until(() => toys('!toys.fly'), 6, 'the butterfly to fly away');
  check(!(await toys('toys.fly')), 'and flies away');

  choose('给猫薄荷');
  await until(() => toys('toys.treats.length === 1 && toys.treats[0].herb'), 3, 'the catnip');
  await until(() => toys('toys.treats.some((t) => t.left < 1)'), 20, 'the cat to get at it');
  await shot('catnip', low);
  check(await doing('snack'), 'the cat is at the catnip');
  await toys('(toys.treats.length = 0)');

  // All of them together: first what comes, then everything there is.
  choose('开大会');
  const called = await until(async () => (await doing('party')) === 5, 3, 'all of them to come');
  check(called, 'called together, they all come');
  for (const name of ['wave', 'sing', 'parade', 'brawl']) {
    await toys(`(window.party = social.party('${name}'), 0)`);
    await until(() => page('party.start > 0 && overlay.dock.time > party.start + 1.6'), 14, `them to begin: ${name}`);
    await shot(name, low);
  }
  const over = await until(async () => !(await doing('party')), 20, 'it to be over');
  check(over, 'and go their ways again');
};
module.exports.seconds = 220;
module.exports.settings = {
  enabled: false,
  dock: {
    pets: ['puwpet:orange', 'dotkin:fox', 'corgi', 'schnauzer:schnauzer', 'duck'].map((id) => ({ id, presetId: null, wears: null })),
    friends: false
  }
};
