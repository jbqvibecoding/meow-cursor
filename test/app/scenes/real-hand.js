// On the real desktop with the real mouse: a hand picks a pet up and throws it. A window below the pet must not notice, and
// gets every click beside the pet.
const { BrowserWindow, screen } = require('electron');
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

  const start = Date.now();
  await move([[...P(up), '', 0.2], ...line(P(up), P(on), 0.3), [...P(on), '', 0.1]]);
  await until(() => grip() && grip().isVisible(), 5, 'the grip');
  console.log(`      the grip is there after ${Date.now() - start} ms`, JSON.stringify(grip() && grip().getBounds()), 'the pointer is at', P(on).join());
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
  stop();
  below.destroy();
};
module.exports.settings = { enabled: false, dock: { pets: [{ id: 'puwpet:orange', presetId: null, wears: null }] } };
