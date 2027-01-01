// The app as it is, with the real helpers on the real desktop of this computer: do they start, and what does it look like?
module.exports = async ({ W, H, shot, wait, until, check, in: page }) => {
  await until(() => page('!!(overlay.pointerPet && overlay.pointerPet.pet)'), 20, 'the pet');
  await wait(3);
  const p = await page('({ x: overlay.pointerPet.at.x, y: overlay.pointerPet.at.y, kind: overlay.pointerPet.kind })');
  check(p.x >= -W && p.x <= 2 * W && p.y >= -H && p.y <= 2 * H, `the pointer is at ${Math.round(p.x)}, ${Math.round(p.y)} (${p.kind})`);
  await shot('desktop');
};
module.exports.settings = { animalId: 'puwpet:orange', scale: 1.4 };
