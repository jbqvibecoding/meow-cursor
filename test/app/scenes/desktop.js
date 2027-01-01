// What happens on the desktop and what the pets on the Dock make of it: a window to stand on is moved and closed, music plays,
// and it gets late.
module.exports = async ({ W, H, desk, fakes, shot, wait, until, check, settings, in: page }) => {
  const n = 14, size = 50, wide = n * 54 + 16, left = Math.round((W - wide) / 2), bar = [left, H - 66, wide, 62];
  const icons = Array.from({ length: n }, (_, i) => [left + 8 + i * 54, H - 60, size, size]);
  const low = { x: left - 60, y: H - 250, width: Math.min(W - left + 60, wide + 120), height: 250 };
  const pets = () => page('overlay.dock.residents.map((r) => ({ mode: r.mode, x: r.x, y: r.y, doing: r.mind.doing, win: r.floor && r.floor.win }))');

  await page('overlay.dock.now = () => new Date(2026, 5, 10, 12, 0); 0'); // nobody goes to bed yet
  desk([{ at: [0, 0, W, H], work: [0, 25, W, H - 25 - 70], bar, edge: 'bottom', autohide: false, icons, exact: true, full: false }], []);
  await until(async () => (await pets()).length === 3 && (await pets()).every((p) => p.mode === 'floor'), 30, 'the pets to stand on the Dock');

  // One of them is put on a window, has nothing else in mind, and goes where that goes. All of it above the Dock: in the end
  // it falls down there.
  const over = left + 246;
  let win = [7, over, H - 300, 420, 180, 1];
  desk(null, [win]);
  await page(`(() => { const r = overlay.dock.residents[1]; r.mind.begin(null); r.mind.choose = () => ['rest', r.mind.rest(60)]; r.shift(${over + 200} - r.x, ${H - 330} - r.y); r.jump(0, 0); })()`);
  await until(async () => (await pets())[1].win === 7, 6, 'the fox to stand on the window');
  check(fakes.desk.sent.includes('TRACK 7'), 'the helper watches that window');
  for (let i = 0; i < 40; i++) {
    win = [7, over - 4 * i, H - 300 - i, 420, 180, 1];
    fakes.desk.say({ t: 'track', id: 7, at: win.slice(1, 5) });
    await wait(0.016);
  }
  desk(null, [win]);
  await until(async () => Math.abs((await pets())[1].y - (H - 339)) < 1, 3, 'the fox to go along');
  await shot('window', { ...low, x: Math.max(0, low.x - 60), y: H - 430, height: 430 });
  fakes.desk.say({ t: 'lost', id: 7 });
  desk(null, []);
  await until(async () => (await pets())[1].y === H - 66, 6, 'the fox to fall home');
  check((await pets())[1].y === H - 66, 'the window is closed: it is back on the Dock');
  await page('delete overlay.dock.residents[1].mind.choose');

  fakes.desk.say({ t: 'sound', level: 0.4 });
  await until(async () => (await pets()).some((p) => p.doing === 'listen'), 15, 'somebody to listen');
  await wait(1.5);
  await shot('music', low);
  fakes.desk.say({ t: 'sound', level: 0 });
  await settings({ dock: { toys: { bed: { from: '00:00', to: '23:59' } } } });
  await page('overlay.dock.residents.forEach((r) => (r.mind.energy = 0.05))');
  await until(() => page("(() => { const { who } = overlay.dock.part('Home').bed; return !!who && who.asleep; })()"), 40, 'somebody to sleep in the bed');
  await wait(2);
  await shot('bed', low);
};
module.exports.settings = {
  enabled: false,
  dock: {
    pets: ['puwpet:orange', 'dotkin:fox', 'puwpet:husky'].map((id) => ({ id, presetId: null, wears: null })),
    friends: false,
    toys: { ball: 'rubber', bed: { on: true, at: 0.85, from: '01:00', to: '02:00' } }
  }
};
