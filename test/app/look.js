// What the scenes look at.
const { Menu, BrowserWindow } = require('electron');

// NO_PLUSH=1: this computer has no graphics card that can be used, as the virtual Macs with an Intel chip at GitHub, or is to
// behave like one. Clay pets have to take the place of the plush ones then. These are the ones the scenes meet by name:
const NO_PLUSH = (exports.NO_PLUSH = !!process.env.NO_PLUSH), INSTEAD = { 'puwpet:orange': 'tabby', 'puwpet:corgi': 'corgi' };
exports.NO_GRAPHICS = NO_PLUSH ? ['disable-gpu', 'disable-software-rasterizer'] : []; // switches
exports.seenAs = (id) => (NO_PLUSH && INSTEAD[id]) || id;
exports.CAT = NO_PLUSH ? '大橘猫' : '毛绒橘猫';

exports.grip = () => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('grip.html'));
// The menu of a pet on the Dock. The hand follows it until it has noticed the hand and stands still below it, with the grip
// between them, and clicks with the right button. Where another one stands in front the hand takes what looks out behind it,
// and if nothing does it goes away for a moment: a pet with a hand on it does not leave.
exports.menuOf = async ({ W, mouse, wait, until, in: page }, index, name) => {
  const menus = [], build = Menu.buildFromTemplate;
  Menu.buildFromTemplate = (template) => {
    const menu = build.call(Menu, template);
    menus.push(menu);
    return menu;
  };
  await until(
    async () => {
      const at = await page(`(() => {
        const w = overlay.dock, r = w.residents[${index}], { left, right } = r.spot(), y = r.y - r.tall * 0.6;
        return [0.5, 0.35, 0.65, 0.2, 0.8].map((k) => ({ x: left + (right - left) * k, y })).find((p) => w.under(p.x, p.y) === r);
      })()`);
      if (!at) return void (await mouse.go(W / 2, 150, 0.3), await wait(1));
      await mouse.go(at.x, at.y, 0.15);
      await wait(0.25);
      return exports.grip().isVisible() && page(`overlay.dock.over === overlay.dock.residents[${index}] && overlay.dock.overFor > 0.3`);
    },
    25,
    'the grip'
  );
  menus.length = 0;
  for (const type of ['mouseDown', 'mouseUp']) exports.grip().webContents.sendInputEvent({ type, x: 25, y: 25, button: 'right', clickCount: 1 });
  const menu = await until(() => menus.find((m) => m.items[0].label === name), 5, `the menu of ${name}`);
  Menu.buildFromTemplate = build;
  await wait(0.5);
  for (const m of menus) m.closePopup(); // on a Mac an app does not end while one is open
  if (!menu) throw new Error(`the menu that came instead: ${menus.map((m) => m.items[0].label)}`);
  const all = (items) => items.flatMap((i) => [i, ...(i.submenu ? all(i.submenu.items) : [])]);
  return { labels: (from = menu) => from.items.map((i) => i.label).filter(Boolean), item: (label) => all(menu.items).find((i) => i.label === label), choose: (label) => all(menu.items).find((i) => i.label === label).click() };
};
exports.near = (a, b, far) => Math.hypot(a.x - b.x, a.y - b.y) < far;
exports.screens = (W, H, full = false, more = {}) => [
  { at: [0, 0, W, H], work: [0, 0, W, H - 48], bar: [0, H - 48, W, 48], edge: 'bottom', autohide: false, icons: [], exact: true, full, ...more }
];
// When what was there, in seconds since `begun`: the app leaves marks when it starts.
exports.timeline = async (page, begun) => {
  const [origin, marks] = await page('[performance.timeOrigin, performance.getEntriesByType("mark").map((m) => [m.name, m.startTime])]');
  return [['the page', 0], ...marks].map(([what, ms]) => `${what} ${((origin + ms - begun) / 1000).toFixed(1)}`).join(', ');
};
exports.look = (page) => {
  // What can be seen on the overlay: how much, in solid pixels, and where.
  const ink = () =>
    page(`(() => {
      const { width: w, data: d } = seen();
      let sum = 0, l = 1e9, t = 1e9, r = -1, b = -1;
      for (let i = 3, n = 0; i < d.length; i += 4, n++) if (d[i]) {
        const x = n % w, y = (n / w) | 0;
        sum += d[i];
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
      return { much: Math.round(sum / 255), box: r < 0 ? null : [l, t, r, b] };
    })()`);
  // Waits until what is drawn passes the test. A busy computer may take seconds for a picture; `meanwhile` is done between
  // two looks.
  async function comes(test, meanwhile, seconds = 10) {
    let now = null;
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) {
      now = await ink();
      if (test(now)) return true;
      if (meanwhile) await meanwhile();
    }
    console.log('      what is there instead:', JSON.stringify(now));
    return false;
  }
  return {
    pet: () => page('(() => { const p = overlay.pointerPet.pet; return p && { x: p.x, y: p.y, act: p.act, id: p.spec.id }; })()'),
    inked: async () => (await ink()).much,
    gone: () => comes((now) => !now.box),
    shows: (more) => comes((now) => now.much > more),
    fades: (to, meanwhile) => comes((now) => now.much < to, meanwhile)
  };
};
