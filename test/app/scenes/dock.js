// The pets on the Dock: they come, live there, and a hand can stroke them, pick them up and drop them.
const { look } = require('../look');

module.exports = async ({ W, H, mouse, desk, shot, wait, until, check, settings, problems, in: page }) => {
  const { gone } = look(page);
  const n = 14, size = 50, wide = n * 54 + 16, left = Math.round((W - wide) / 2), bar = [left, H - 66, wide, 62];
  const icons = Array.from({ length: n }, (_, i) => [left + 8 + i * 54, H - 60, size, size]);
  const dock = (more) => [{ at: [0, 0, W, H], work: [0, 25, W, H - 25 - 70], bar, edge: 'bottom', autohide: false, icons, exact: true, full: false, ...more }];
  const pets = () => page('overlay.dock.residents.map((r) => ({ id: r.spec.id, mode: r.mode, x: r.x, y: r.y, tall: r.tall, half: r.half, act: r.pet && r.pet.act, doing: r.mind.doing, asleep: r.asleep, loved: r.mind.loved }))');
  const low = { x: left - 60, y: H - 250, width: Math.min(W - left + 60, wide + 120), height: 250 };
  const grip = () => require('electron').BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('grip.html'));

  desk(dock(), []);
  const landed = async () => (await pets()).every((p) => p.mode === 'floor');
  await until(async () => (await pets()).length === 5 && (await pets()).every((p) => p.act), 30, 'the pets');
  await shot('they-come', low);
  const stood = new Set(); // at some time: one may have hopped down beside it before the last one has come
  await until(async () => (await pets()).filter((p) => p.mode === 'floor' && p.y === H - 66).forEach((p) => stood.add(p.id)) || stood.size === 5, 12, 'everybody to come down on the Dock');
  check(stood.size === 5, `they come down on the Dock: ${[...stood].join(', ')}`);
  await wait(2);
  await shot('there', low);

  // A hand comes near. The others are sent away first: one could walk in front.
  const card = (id) => ({ id, presetId: null, wears: null });
  await settings({ dock: { pets: [card('puwpet:orange')] } });
  await until(async () => (await pets()).length === 1, 5, 'the others to go');
  const cat = async () => (await pets())[0];
  // The hand goes where it is until it has noticed: it may walk away below the hand. And no hand is ever quite still.
  let side = 2;
  const reach = () =>
    until(
      async () => {
        const p = await cat();
        await mouse.go(p.x + (side = -side), p.y - p.tall * 0.6, 0.15);
        await wait(0.25);
        return grip() && grip().isVisible() && (await cat()).doing === 'attend' && page('!!overlay.dock.over');
      },
      15,
      'the cat to notice the hand, and the grip'
    );
  await reach();
  const g = grip().getBounds();
  check(mouse.x > g.x && mouse.x < g.x + g.width && mouse.y > g.y && mouse.y < g.y + g.height && g.width < 140 && g.height < 140, `the grip lies under the pointer: ${g.x},${g.y} ${g.width} x ${g.height}`);
  const from = mouse.x;
  for (let i = 0; i < 26; i++) await mouse.go(from + (i % 2 ? -13 : 13), mouse.y, 0.1);
  check((await cat()).loved > 1, 'it likes to be stroked');
  await shot('stroked', low);

  // It is picked up. The window feels the press, the rest comes from the mouse hook.
  const felt = (type) => grip().webContents.sendInputEvent({ type, x: 30, y: 30, button: 'left', clickCount: 1 });
  const press = async () => {
    await reach();
    felt('mouseDown');
    mouse.down();
  };
  await press();
  await until(async () => (await cat()).mode === 'hand', 4, 'it to be picked up');
  check((await cat()).mode === 'hand', 'one can pick it up');
  await mouse.go(W / 2 - 200, H - 320, 0.5);
  await mouse.go(W / 2 + 60, H - 300, 0.35);
  await shot('carried', { ...low, y: H - 420, height: 420 });
  mouse.up();
  felt('mouseUp');
  await until(async () => (await cat()).mode === 'air', 2, 'it to fall');
  await until(landed, 5, 'it to land again');
  check((await cat()).mode === 'floor', 'and drop it');
  await mouse.go(W / 2, 200, 0.2);
  await until(() => !grip().isVisible(), 3, 'the grip to go');
  check(!grip().isVisible(), 'nothing is left in the way');

  // A click only pokes it. (On a very busy computer a click may last so long that it is picked up instead: then again.)
  await until(
    async () => {
      await press();
      await wait(0.03);
      mouse.up();
      felt('mouseUp');
      for (let i = 0; i < 12; i++) {
        if ((await cat()).doing === 'boop') return true;
        await wait(0.05);
      }
      await until(landed, 5, 'it to land');
    },
    15,
    'it to feel the click'
  );
  await wait(0.25);
  await shot('poked', low);

  await mouse.go(W / 2, 150, 0.2);
  desk(dock({ full: true }));
  await wait(0.2);
  await settings({ enabled: false });
  check(await gone(), 'in full screen they are gone');
  desk(dock());
  await until(async () => (await page('overlay.dock.residents[0].alpha')) > 0.9, 4, 'them to come back');
  await settings({ dock: { enabled: false } });
  check(await gone(), 'switched off means gone');
};
module.exports.settings = {
  animalId: 'tabby',
  dock: { pets: ['puwpet:orange', 'dotkin:fox', 'corgi', 'schnauzer:schnauzer', 'dotkin:void_eater'].map((id) => ({ id, presetId: null, wears: null })) }
};
