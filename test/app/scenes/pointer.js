// The pet that follows the mouse: one of each kind.
const { near, screens, look, timeline, seenAs } = require('../look');

module.exports = async ({ W, H, mouse, desk, shot, wait, until, check, settings, fakes, in: page }) => {
  const { pet } = look(page);
  desk(screens(W, H), []);
  // At first the system's arrow is there. It goes when there is something in its place.
  await mouse.go(W / 2 - 220, H / 2);
  const begun = Date.now() - process.uptime() * 1000, hidden = await until(() => fakes.mouse.sent.includes('CURSOR_HIDE'), 20, "the system's arrow to go");
  if (hidden) console.log(`      the pet has taken the place of the arrow ${process.uptime().toFixed(1)} s after the app was started\n      (${await timeline(page, begun)})`);
  const box = { x: Math.round(W / 2 - 260), y: Math.round(H / 2 - 170), width: 520, height: 300 };
  for (const id of ['tabby', 'dotkin:void_eater', 'puwpet:corgi', 'schnauzer:schnauzer']) {
    await settings({ animalId: id, presetId: null });
    await until(async () => ((await pet()) || {}).id === seenAs(id), 20, `${seenAs(id)} to appear`);
    await mouse.go(W / 2 - 220, H / 2, 0.1);
    await mouse.go(W / 2 + 120, H / 2 + 10, 0.9);
    await shot(id.replace(':', '-') + '-runs', box);
    await wait(1.2);
    const p = await pet();
    check(near(p, mouse, 90), `${id} has come to the pointer (${Math.round(p.x - mouse.x)}, ${Math.round(p.y - mouse.y)})`);
    await mouse.click();
    await wait(0.1);
    await shot(id.replace(':', '-') + '-swats', box);
    await wait(0.6);
  }
};
module.exports.settings = { animalId: 'tabby' };
