// What a hand can give the pets on the Dock: the menu of a pet, treats, a full bowl, the wand.
const { Menu, BrowserWindow } = require('electron');

module.exports = async ({ W, H, mouse, desk, shot, wait, until, check, in: page }) => {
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
      return grip().isVisible();
    },
    15,
    'the grip'
  );
  menus.length = 0;
  for (const type of ['mouseDown', 'mouseUp']) grip().webContents.sendInputEvent({ type, x: 25, y: 25, button: 'right', clickCount: 1 });
  await until(() => menus.some((m) => m.items[0].label === '毛绒橘猫'), 5, 'the menu of the cat');
  const menu = menus.find((m) => m.items[0].label === '毛绒橘猫'), labels = menu.items.map((i) => i.label).filter(Boolean);
  check(labels.join(' ') === '毛绒橘猫 给零食 逗猫棒 添粮 球 食盆 小床 换一只、换配色…', `its menu: ${labels.join(' ')}`);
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
  for (let i = 0; i < 24; i++) await mouse.go(W / 2 + 110 * Math.sin(i / 3), H - 185 + 20 * Math.sin(i / 2), 0.15);
  await shot('wand', low);
  check((await pets()).some((p) => p.doing === 'wand'), 'somebody plays with the feather');
  await mouse.click();
  await until(() => toys('!toys.wand'), 3, 'the wand to go');
};
module.exports.settings = {
  enabled: false,
  dock: {
    pets: ['puwpet:orange', 'dotkin:fox', 'puwpet:husky'].map((id) => ({ id, presetId: null, wears: null })),
    friends: false,
    toys: { ball: 'yarn', bowl: { on: true, at: 0.1, times: [] }, bed: { on: true, at: 0.85, from: '01:00', to: '02:00' } }
  }
};
