// The app as it is, with the real helpers on the real desktop of this computer: do they start, what does it look like, and do
// they make way for something that fills the screen?
const { film } = require('../hand');

module.exports = async ({ W, H, shot, wait, until, check, in: page }) => {
  await until(() => page('!!(overlay.pointerPet && overlay.pointerPet.pet)'), 20, 'the pet');
  const p = await page('({ x: overlay.pointerPet.at.x, y: overlay.pointerPet.at.y, kind: overlay.pointerPet.kind })');
  check(p.x >= -W && p.x <= 2 * W && p.y >= -H && p.y <= 2 * H, `the pointer is at ${Math.round(p.x)}, ${Math.round(p.y)} (${p.kind})`);
  const pets = () => page('overlay.dock.residents.map((r) => ({ id: r.spec.id, there: !!r.pet, mode: r.mode, x: Math.round(r.x), y: Math.round(r.y), floor: r.floor && r.floor.kind }))');
  await until(async () => (await pets()).length === 5 && (await pets()).every((r) => r.there && r.mode === 'floor'), 30, 'the pets to land');
  await wait(3);
  const now = await pets(), world = await page('({ floors: overlay.dock.floors, icons: overlay.dock.icons.length, exact: overlay.dock.screen.exact })');
  console.log('      ' + JSON.stringify(now));
  console.log('      ' + JSON.stringify(world));
  check(world.floors[0].kind === 'bar' && now.some((r) => r.floor === 'bar'), `they live on the ${process.platform === 'darwin' ? 'Dock' : 'taskbar'} at ${world.floors[0].x0}-${world.floors[0].x1}, ${world.floors[0].y}, with ${world.icons} icons`);
  await shot('desktop');

  const there = () => page('overlay.layers.some((l) => l.on)');
  const { stop } = film(), from = Date.now();
  if (await until(async () => !(await there()), 20, 'them to hide from a film that fills the screen')) check(true, `a film fills the screen: they have gone after ${((Date.now() - from) / 1000).toFixed(1)} s, its start included`);
  else {
    console.log('      ' + JSON.stringify(await page('({ screen: overlay.dock.screen, windows: overlay.dock.windows })')));
    await shot('film');
  }
  stop();
  if (await until(there, 10, 'them to come back after the film')) check(true, 'it is over: they are back');
  await wait(1);
};
module.exports.settings = {
  animalId: 'puwpet:orange',
  scale: 1.4,
  dock: { pets: ['puwpet:orange', 'dotkin:fox', 'corgi', 'schnauzer:schnauzer', 'dotkin:void_eater'].map((id) => ({ id, presetId: null, wears: null })) }
};
