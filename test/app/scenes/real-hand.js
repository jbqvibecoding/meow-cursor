// On the real desktop with the real mouse: a hand picks a pet up and throws it. A window below the pet must not notice, and
// gets every click beside the pet.
const { BrowserWindow, Menu, screen } = require('electron');
const { hand, line } = require('../hand');

module.exports = async ({ W, shot, wait, until, check, in: page }) => {
  const cat = () => page('(() => { const r = overlay.dock.residents[0]; return r && r.pet && { mode: r.mode, x: r.x, y: r.y, tall: r.tall, doing: r.mind.doing, floor: r.floor && r.floor.kind }; })()');
  const grip = () => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('grip.html'));
  // Something to click on, as large as a window can be without filling the screen: then the pets would hide.
  const { workArea: work } = screen.getPrimaryDisplay();
  const below = new BrowserWindow({ x: work.x, y: work.y + 30, width: work.width, height: work.height - 30, frame: false, title: 'below' });
  await below.loadURL('data:text/html,<body style="margin:0;height:100vh;background:%23dfe8f0"><script>n=0;addEventListener("mousedown",()=>n++)</script>');
  const clicks = () => below.webContents.executeJavaScript('n');

  await until(async () => ((await cat()) || {}).mode === 'floor', 30, 'the pet to land');
  await page("overlay.dock.residents[0].mind.choose = () => ['rest', overlay.dock.residents[0].mind.rest(60)]; 0"); // it stays where it is
  const { move, stop } = await hand();
  await wait(6);
  const p = await cat(), px = (x, y) => (process.platform === 'win32' ? screen.dipToScreenPoint({ x: Math.round(x), y: Math.round(y) }) : { x, y }), on = px(p.x, p.y - p.tall * 0.5), up = px(p.x - 160, p.y - 260), to = px(p.x + 60, p.y - 300);
  const P = (q) => [Math.round(q.x), Math.round(q.y)];

  check(grip() && !grip().isVisible(), 'the grip is ready, and in nobody\'s way');
  await move([[...P(up), '', 0.2], ...line(P(up), P(on), 0.3), [...P(on), '', 0.1]]);
  const start = Date.now();
  await until(() => grip().isVisible(), 5, 'the grip');
  const covers = (what) => {
    const g = grip().getBounds(), at = screen.getCursorScreenPoint();
    check(at.x >= g.x && at.x < g.x + g.width && at.y >= g.y && at.y < g.y + g.height, `${what} (${at.x}, ${at.y}): ${JSON.stringify(g)}`);
  };
  covers(`after ${Date.now() - start} ms it is under the pointer`);
  await move([[...P(on), '', 0.4], [...P(on), 'down', 0.3], ...line(P(on), P(up), 0.5), [...P(up), '', 0.3]]);
  await until(async () => (await cat()).mode === 'hand', 3, 'the hand to have it');
  await shot('carried');
  const shown = await cat();
  check(shown.mode === 'hand' && Math.hypot(shown.x - p.x, shown.y - p.y) > 100, `a real hand picks it up (${Math.round(shown.x)}, ${Math.round(shown.y)})`);
  await move([...line(P(up), P(to), 0.12), [...P(to), 'up', 0.1]]);
  await until(async () => (await cat()).mode === 'floor', 6, 'it to land');
  const after = await cat();
  check(after.mode === 'floor', `thrown, it lands again (${Math.round(after.x)}, on the ${after.floor})`);
  check((await clicks()) === 0, 'the window below has not noticed');
  await shot('landed');
  const aside = px(Math.round(W / 2), 200);
  await move([[...P(aside), '', 0.5], [...P(aside), 'down', 0.08], [...P(aside), 'up', 0.3]]);
  check((await clicks()) === 1, 'beside the pet clicks reach the window below');

  // A right click opens its menu, a click elsewhere closes it: on the Dock, and on a Mac beside it too.
  const seen = [], build = Menu.buildFromTemplate;
  Menu.buildFromTemplate = (template) => {
    const menu = build.call(Menu, template);
    for (const what of ['show', 'close']) menu.on('menu-will-' + what, () => seen.push(what));
    return menu;
  };
  const places = await page("overlay.dock.floors.filter((f) => f.kind !== 'window' && f.x1 - f.x0 > 100).map((f) => ({ kind: f.kind, x: (f.x0 + f.x1) / 2, y: f.y }))");
  for (const { kind, x, y } of places) {
    await page(`(() => { const r = overlay.dock.residents[0]; r.drop(); Object.assign(r, { x: ${x}, y: ${y - 30} }); r.pet.place(r.x, r.y); })()`);
    await until(async () => (await cat()).doing === 'rest', 20, 'it to rest there');
    const c = await cat(), body = px(c.x, c.y - c.tall * 0.5);
    check(c.floor === kind && Math.abs(c.x - x) < 30, `it rests on the ${c.floor}, at ${Math.round(c.x)}`);
    seen.length = 0;
    await move([...line(P(aside), P(body), 0.4), [...P(body), '', 0.4]]);
    await until(() => grip().isVisible(), 5, 'the grip');
    covers('the grip is under the pointer');
    if (process.platform === 'darwin') await probe(grip().getBounds(), wait); // TEMPORARY
    const picture = shot(`menu-${kind}`, { later: 1 });
    await move([[...P(body), 'down1', 0.06], [...P(body), 'up1', 2.2], ...line(P(body), P(aside), 0.3), [...P(aside), 'down', 0.06], [...P(aside), 'up', 0.5]]);
    await picture;
    await until(() => seen.includes('close'), 4, 'the menu to open and to close');
    check(seen[0] === 'show' && seen[1] === 'close', `a right click opens its menu, a click elsewhere closes it: ${seen.join()}`);
    await until(() => !grip().isVisible(), 4, 'the grip to go');
    check(!grip().isVisible(), 'and nothing is left in the way');
  }
  stop();
  below.destroy();
};
// TEMPORARY: where does the system put such a window without enableLargerThanScreen?
async function probe(asked, wait) {
  const old = new BrowserWindow({ width: 60, height: 60, transparent: true, frame: false, thickFrame: false, resizable: false, movable: false, minimizable: false, maximizable: false, focusable: false, skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true, type: 'panel', hiddenInMissionControl: true });
  old.setIgnoreMouseEvents(true);
  old.setAlwaysOnTop(true, 'screen-saver', 1);
  old.setBounds(asked);
  const before = old.getBounds();
  old.showInactive();
  await wait(0.3);
  const shown = old.getBounds();
  old.setBounds(asked);
  await wait(0.2);
  console.log(`      PROBE asked for ${JSON.stringify(asked)}; without enableLargerThanScreen: ${JSON.stringify(before)}, shown ${JSON.stringify(shown)}, set again ${JSON.stringify(old.getBounds())}`);
  old.destroy();
}
module.exports.settings = { enabled: false, dock: { pets: [{ id: 'puwpet:orange', presetId: null, wears: null }] } };
