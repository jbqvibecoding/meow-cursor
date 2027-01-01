// When the pointer pet has to make way, and when the system's arrow has to be there.
const { screens, look } = require('../look');

module.exports = async ({ W, H, mouse, desk, shot, wait, until, check, settings, crash, fakes, in: page }) => {
  const last = () => fakes.mouse.sent.filter((l) => l.startsWith('CURSOR')).pop();
  const { pet, inked, gone, shows, fades } = look(page);
  const box = { x: Math.round(W / 2 - 260), y: Math.round(H / 2 - 170), width: 520, height: 300 };
  desk(screens(W, H), []);
  await until(pet, 20, 'the pet');
  await mouse.go(W / 2 + 60, H / 2, 0.4);
  const replaced = () => until(() => last() === 'CURSOR_HIDE', 10, "the system's arrow to go");
  check((await shows(500)) && (await replaced()), "the system's arrow is hidden");

  // The computer is so busy that no more pictures come.
  await page('window.next = window.requestAnimationFrame; window.requestAnimationFrame = (f) => ((window.held = f), 1); 0');
  await mouse.go(mouse.x + 20, mouse.y, 0.3);
  await until(() => page('!!window.held'), 5, 'the page to ask for the next one');
  await until(() => last() === 'CURSOR_RESTORE', 3, "the system's arrow");
  check(last() === 'CURSOR_RESTORE', 'when the picture stands still the arrow is back');
  await page('window.requestAnimationFrame = window.next; window.next(window.held); 0');
  check(await replaced(), 'and goes again when it moves');

  mouse.say('C ibeam');
  check(await gone(), 'over text nothing is in the way');
  await settings({ showEverywhere: true });
  check(await shows(100), 'unless one wants it to be');
  await shot('over-text', box);
  await settings({ showEverywhere: false });
  mouse.say('C normal');
  await shows(500);
  await wait(0.5);

  const before = await inked();
  const type = async () => {
    mouse.say('K');
    await wait(0.03);
  };
  check(await fades(before * 0.5, type), 'it fades while one types');
  await shot('typing', box);
  await mouse.go(mouse.x + 30, mouse.y, 0.2);
  check(await shows(before * 0.5), 'and is back when the mouse moves');

  desk(screens(W, H, true));
  check((await gone()) && last() === 'CURSOR_RESTORE', 'a full screen gets its own arrow and nothing else');
  desk(screens(W, H));
  check((await shows(100)) && last() === 'CURSOR_HIDE', 'afterwards it is there again');

  const said = fakes.mouse.sent.length;
  await crash();
  check(fakes.mouse.sent.slice(said).find((l) => l.startsWith('CURSOR')) === 'CURSOR_RESTORE', 'when the page that draws it dies, the arrow is back at once');
  check((await shows(100)) && (await replaced()), 'and then there is a new page');

  await settings({ pointerMode: 'own' });
  await until(() => last() === 'CURSOR_RESTORE', 5, "the system's arrow");
  check(last() === 'CURSOR_RESTORE', "with the system's arrow chosen that one stays");
  await settings({ enabled: false });
  check(await gone(), 'switched off means gone');
};
module.exports.settings = { animalId: 'dotkin:fox', dock: { enabled: false } };
