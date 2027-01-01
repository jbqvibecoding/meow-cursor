// What a hand can give the pets on the Dock: the menu of a pet, treats, a full bowl, the wand, a file.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Menu, BrowserWindow, shell } = require('electron');

module.exports = async ({ W, H, mouse, desk, shot, wait, until, check, settings, in: page }) => {
  const n = 14, size = 50, wide = n * 54 + 16, left = Math.round((W - wide) / 2), bar = [left, H - 66, wide, 62];
  const icons = Array.from({ length: n }, (_, i) => [left + 8 + i * 54, H - 60, size, size]);
  const low = { x: left - 60, y: H - 330, width: Math.min(W - left + 60, wide + 120), height: 330 };
  const pets = () => page('overlay.dock.residents.map((r) => ({ mode: r.mode, x: r.x, y: r.y, tall: r.tall, doing: r.mind.doing }))');
  const grip = () => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('grip.html'));
  const menus = [], build = Menu.buildFromTemplate;
  Menu.buildFromTemplate = (template) => {
    const menu = build.call(Menu, template);
    menus.push(menu);
    return menu;
  };

  await page('overlay.dock.now = () => new Date(2026, 5, 10, 12, 0); 0'); // nobody goes to bed
  desk([{ at: [0, 0, W, H], work: [0, 25, W, H - 25 - 70], bar, edge: 'bottom', autohide: false, icons, exact: true, full: false }], []);
  await until(async () => (await pets()).length === 3 && (await pets()).every((p) => p.mode === 'floor'), 30, 'the pets to stand on the Dock');
  await shot('home', low);

  // The menu. The hand follows the cat until the grip lies under it.
  const cat = async () => (await pets())[0];
  await until(
    async () => {
      const p = await cat();
      await mouse.go(p.x, p.y - p.tall * 0.6, 0.15);
      await wait(0.25);
      return grip().isVisible() && page('overlay.dock.over === overlay.dock.residents[0]'); // not somebody in front of it
    },
    15,
    'the grip'
  );
  menus.length = 0;
  for (const type of ['mouseDown', 'mouseUp']) grip().webContents.sendInputEvent({ type, x: 25, y: 25, button: 'right', clickCount: 1 });
  await until(() => menus.some((m) => m.items[0].label === '毛绒橘猫'), 5, 'the menu of the cat');
  const menu = menus.find((m) => m.items[0].label === '毛绒橘猫'), labels = menu.items.map((i) => i.label).filter(Boolean);
  check(labels.join(' ') === '毛绒橘猫 给零食 逗猫棒 添粮 球 食盆 小床 安静一小时 全部隐藏  (Alt+Shift+H) 换一只、换配色…', `its menu: ${labels.join(' ')}`);
  await wait(0.5);
  menu.closePopup();
  const choose = (label) => menu.items.find((i) => i.label === label).click();
  const toys = (code) => page(`(() => { const toys = overlay.dock.part('Toys'), home = overlay.dock.part('Home'); return ${code}; })()`);

  choose('给零食');
  await until(() => toys('toys.treats.length === 1'), 3, 'a treat');
  await until(() => toys('toys.treats.some((t) => t.left < 1)'), 15, 'somebody to eat it').then(() => shot('treat', low));
  await until(() => toys('!toys.treats.length'), 15, 'it to be gone');
  check(await toys('!toys.treats.length'), 'the treat is eaten');

  choose('添粮');
  await until(() => toys('home.bowl.level > 0.9'), 4, 'the bowl to be full');
  await until(async () => (await pets()).some((p) => p.doing === 'dine'), 8, 'somebody to eat');
  await wait(2);
  await shot('bowl', low);

  await mouse.go(W / 2, H - 190, 0.2);
  choose('逗猫棒');
  await until(() => toys('!!toys.wand'), 3, 'the wand');
  let plays = false, turn = 0;
  const wave = async () => {
    turn++;
    await mouse.go(W / 2 + 110 * Math.sin(turn / 3), H - 185 + 20 * Math.sin(turn / 2), 0.15);
    plays = plays || (await pets()).some((p) => p.doing === 'wand');
    return plays && turn > 20;
  };
  await until(wave, 15, 'somebody to play with the feather');
  await shot('wand', low);
  check(plays, 'somebody plays with the feather');
  await mouse.click();
  await until(() => toys('!toys.wand'), 3, 'the wand to go');

  // A file is dragged along and dropped on the cat. Where there is no Trash, as on a bare Linux, a stand-in takes it.
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'meow-')), 'old notes.txt');
  fs.writeFileSync(file, 'nobody needs this');
  if (process.platform === 'linux') shell.trashItem = async (f) => fs.renameSync(f, f + '.trashed');
  await settings({ dock: { eats: true } });
  await mouse.go(W / 2, H - 300, 0.1);
  mouse.down();
  await wait(0.4);
  await until(
    async () => {
      const p = await cat();
      await mouse.go(p.x, p.y - p.tall * 0.6, 0.15);
      await wait(0.25);
      return grip().isVisible();
    },
    15,
    'the grip to wait for a file'
  );
  const dbg = grip().webContents.debugger, data = { items: [], files: [file], dragOperationsMask: 1 };
  dbg.attach('1.3');
  for (const type of ['dragEnter', 'dragOver', 'drop']) await dbg.sendCommand('Input.dispatchDragEvent', { type, x: 25, y: 25, data });
  mouse.up();
  await until(async () => (await pets()).some((p) => p.doing === 'feast'), 4, 'somebody to eat the file'); // whoever is in front
  await until(() => toys("(() => { const { paper } = overlay.dock.part('Files'); return paper && paper.left < 0.7; })()"), 5, 'half of it to be gone');
  await shot('file', low);
  await until(() => !fs.existsSync(file), 5, 'the file to be gone');
  check(!fs.existsSync(file), 'the file has gone to the Trash');
  dbg.detach();
};
module.exports.settings = {
  enabled: false,
  dock: {
    pets: ['puwpet:orange', 'dotkin:fox', 'puwpet:husky'].map((id) => ({ id, presetId: null, wears: null })),
    friends: false,
    toys: { ball: 'yarn', bowl: { on: true, at: 0.1, times: [] }, bed: { on: true, at: 0.85, from: '01:00', to: '02:00' } }
  }
};
