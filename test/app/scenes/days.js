// What a day brings: a reminder, an hour of quiet, everything out of sight and back, the settings closed and opened, snow, and
// fireworks at midnight.
const { BrowserWindow, Menu, powerMonitor, globalShortcut } = require('electron');

module.exports = async ({ W, H, mouse, desk, shot, wait, until, check, in: page }) => {
  const n = 14, wide = n * 54 + 16, left = Math.round((W - wide) / 2), bar = [left, H - 66, wide, 62];
  const icons = Array.from({ length: n }, (_, i) => [left + 8 + i * 54, H - 60, 50, 50]);
  const low = { x: left - 60, y: H - 360, width: Math.min(W - left + 60, wide + 120), height: 360 };
  const pets = () => page('overlay.dock.residents.map((r) => ({ mode: r.mode, x: r.x, y: r.y, tall: r.tall, doing: r.mind.doing, sleeps: r.asleep, scarf: !!r.pet && !!(r.pet.style.wears || {}).neck }))');
  const clock = (...at) => page(`overlay.dock.now = () => new Date(${at}); overlay.dock.part('Season').look = 0`);
  const choose = (label) => {
    const item = menus.flatMap((m) => m.items).filter((i) => i.label.startsWith(label)).pop();
    check(!!item, `the tray has: ${item ? item.label : label}`);
    if (item) item.click();
  };
  // How much of the overlay there is to see.
  const ink = () => page(`(() => { const d = seen().data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 30) n++; return n; })()`);

  await clock(2026, 11, 22, 16);
  desk([{ at: [0, 0, W, H], work: [0, 25, W, H - 25 - 70], bar, edge: 'bottom', autohide: false, icons, exact: true, full: false }], []);
  await mouse.go(W / 2, 200, 0.2);
  await until(async () => (await pets()).length === 3 && (await pets()).every((p) => p.mode === 'floor'), 30, 'the pets to stand on the Dock');

  const note = () => page(`(() => { const { note } = overlay.dock.part('Notes'); return note && note.age > 0.8 && note.lines.join(' '); })()`);
  await until(note, 15, 'a reminder');
  check((await note()) === '喝口水吧', `one of them reminds: ${await note()}`);
  await wait(0.3);
  await shot('reminder', low);

  choose('安静一小时');
  await until(async () => (await pets()).every((p) => p.sleeps), 45, 'everybody to sleep');
  await wait(1.5);
  await shot('quiet', low);
  choose('安静到');

  choose('全部隐藏');
  await until(async () => (await ink()) === 0, 4, 'everything to be gone');
  check((await ink()) === 0, 'hidden means nothing is there');
  check(globalShortcut.isRegistered('Alt+Shift+H') && globalShortcut.isRegistered('Alt+Shift+C'), 'both hotkeys work');
  choose('全部显示');
  await until(async () => (await ink()) > 3000, 4, 'everything to be back');
  check((await ink()) > 3000, 'and everything is back');

  const panel = () => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('settings/'));
  panel().setPosition(20, 40); // (a Mac with a small screen does not let it hang over the edge)
  await wait(0.3);
  await panel().webContents.executeJavaScript("setTimeout(() => document.getElementById('btnClose').click(), 50); 0"); // (a page that is gone does not answer)
  await until(() => !panel(), 5, 'the settings to be gone, not only out of sight');
  choose('打开 MeowCursor 面板');
  await until(() => panel() && panel().isVisible(), 5, 'the settings to come back');
  check(panel() && panel().getPosition().join() === '20,40', `the settings are where they were: ${panel() && panel().getPosition()}`);

  // An afternoon of snow in a second, then the last minute of the year.
  await page(`(() => {
    const season = overlay.dock.part('Season'), f = overlay.dock.floors[0];
    season.next = 0;
    for (let i = 0; i < 900; i++) season.pile({ x: f.x0 + Math.random() * (f.x1 - f.x0), size: 1 });
  })()`);
  await wait(5);
  check((await page(`Math.max(...overlay.dock.part('Season').drift.h)`)) > 4, 'snow lies on the Dock');
  check((await pets())[1].scarf, 'and the fox has a scarf');
  await shot('snow', low);
  await clock(2026, 11, 31, 23, 59);
  await page(`overlay.dock.part('Season').volley = 0; 0`);
  await until(() => page(`overlay.dock.part('Season').sparks.length > 60`), 8, 'fireworks');
  await wait(0.25);
  await shot('fireworks', low);
};
const menus = [];
// Twenty seconds go by in one.
module.exports.before = () => {
  const every = global.setInterval, build = Menu.buildFromTemplate;
  global.setInterval = (f, ms, ...more) => every(f, ms === 20000 ? 1000 : ms, ...more);
  powerMonitor.getSystemIdleTime = () => 0;
  Menu.buildFromTemplate = (template) => {
    menus.push(build.call(Menu, template));
    return menus[menus.length - 1];
  };
};
const today = new Date();
module.exports.settings = {
  enabled: false,
  greeted: `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`,
  dock: {
    season: true,
    pets: [{ id: 'puwpet:orange', presetId: null, wears: null }, { id: 'dotkin:fox', presetId: null, wears: null }, { id: 'corgi', presetId: null, wears: null }],
    reminders: { water: { on: true, every: 3 }, stand: { on: false, every: 45 }, eyes: { on: false, every: 20 }, own: { on: false, every: 30, text: '' } }
  }
};
