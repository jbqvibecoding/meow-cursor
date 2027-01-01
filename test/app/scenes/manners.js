// When the pointer pet has to make way, and when the system's arrow has to be there.
const { screens, look } = require('../look');

module.exports = async ({ W, H, mouse, desk, shot, wait, until, check, settings, fakes, in: page }) => {
  const last = () => fakes.mouse.sent.filter((l) => l.startsWith('CURSOR')).pop();
  const { pet, inked } = look(page);
  const box = { x: Math.round(W / 2 - 260), y: Math.round(H / 2 - 170), width: 520, height: 300 };
  desk(screens(W, H), []);
  await until(pet, 20, 'the pet');
  await mouse.go(W / 2 + 60, H / 2, 0.4);
  await wait(0.8);
  check(last() === 'CURSOR_HIDE', "the system's arrow is hidden");

  const gone = async () => (await inked()) === 0;
  mouse.say('C ibeam');
  check(await until(gone, 3, 'the pet to go'), 'over text nothing is in the way');
  await settings({ showEverywhere: true });
  await wait(0.6);
  check((await inked()) > 100, 'unless one wants it to be');
  await shot('over-text', box);
  await settings({ showEverywhere: false });
  mouse.say('C normal');
  await wait(0.3);

  const before = await inked();
  for (let i = 0; i < 12; i++) {
    mouse.say('K');
    await wait(0.08);
  }
  check((await inked()) < before * 0.5, 'it fades while one types');
  await shot('typing', box);
  await mouse.go(mouse.x + 30, mouse.y, 0.2);
  await wait(0.6);
  check((await inked()) > before * 0.5, 'and is back when the mouse moves');

  desk(screens(W, H, true));
  check((await until(gone, 3, 'the pet to go')) && last() === 'CURSOR_RESTORE', 'a full screen gets its own arrow and nothing else');
  desk(screens(W, H));
  await wait(0.5);
  check((await inked()) > 100 && last() === 'CURSOR_HIDE', 'afterwards it is there again');

  await settings({ pointerMode: 'own' });
  await wait(0.3);
  check(last() === 'CURSOR_RESTORE', "with the system's arrow chosen that one stays");
  await settings({ enabled: false });
  check(await until(gone, 3, 'the pet to go'), 'switched off means gone');
};
module.exports.settings = { animalId: 'dotkin:fox' };
