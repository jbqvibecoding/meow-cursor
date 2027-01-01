// What the app takes: processor and memory, for a few seconds of everything a day with it consists of. With MINUTES=30 it only
// lets five pets live on and looks whether the memory grows.
const os = require('os');
const { execFileSync } = require('child_process');
const { BrowserWindow } = require('electron');

const FIVE = ['puwpet:orange', 'dotkin:fox', 'corgi', 'schnauzer:schnauzer', 'dotkin:void_eater'];
const MINUTES = +process.env.MINUTES || 0;

module.exports = async ({ W, H, real, app, desk, mouse, wait, until, check, settings, in: page }) => {
  // ---- processor time in seconds and memory in MB, by kind of process. The system tells about those that are not Electron's:
  // our helpers, and the one that puts the windows of everybody on the screen.
  const WIN = process.platform === 'win32';
  const others = () => {
    const list = { helpers: [0, 0], screen: [0, 0] };
    if (!real) return list;
    const text = WIN
      ? execFileSync('powershell', ['-NoProfile', '-Command', "Get-Process win-hook, dwm -ErrorAction SilentlyContinue | % { '{0} {1} {2}' -f $_.TotalProcessorTime.TotalSeconds.ToString([cultureinfo]::InvariantCulture), ($_.PrivateMemorySize64 / 1KB), $_.ProcessName }"], { encoding: 'utf8' })
      : execFileSync('sh', ['-c', "ps -axo time=,rss=,comm= | grep 'mac-hook$\\|WindowServer$'"], { encoding: 'utf8' });
    for (const line of text.trim().split(/\r?\n/)) {
      const [time, kb, name] = line.trim().split(/\s+/), sum = /hook/.test(name) ? list.helpers : list.screen;
      sum[0] += time.split(':').reduce((s, v) => s * 60 + +v, 0);
      sum[1] += kb / 1024;
    }
    return list;
  };
  const look = async () => {
    const all = app.getAppMetrics(), part = (test) => all.filter(test);
    const seconds = (list) => list.reduce((s, m) => s + m.cpu.cumulativeCPUUsage, 0), much = (list) => list.reduce((s, m) => s + (m.memory.privateBytes || m.memory.workingSetSize) / 1024, 0);
    const is = { main: (m) => m.type === 'Browser', graphics: (m) => m.type === 'GPU', pages: (m) => m.type === 'Tab', rest: (m) => !['Browser', 'GPU', 'Tab'].includes(m.type) };
    const row = { ...others(), at: Date.now(), drawn: await page('window.drawn || 0') };
    for (const k of Object.keys(is)) row[k] = [seconds(part(is[k])), much(part(is[k]))];
    return row;
  };
  for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().includes('desktop.html')) w.destroy(); // not of the app
  const PARTS = ['main', 'graphics', 'pages', 'rest', 'helpers'], rows = [];
  async function measure(title, during = wait, seconds = 6) {
    const a = await look();
    await during(seconds);
    const b = await look(), t = (b.at - a.at) / 1000, sum = (i, x) => PARTS.reduce((s, k) => s + x[k][i], 0);
    const row = { title, cpu: (100 * (sum(0, b) - sum(0, a))) / t, memory: sum(1, b), pictures: (b.drawn - a.drawn) / t, parts: [...PARTS, 'screen'].map((k) => `${k} ${((100 * (b[k][0] - a[k][0])) / t).toFixed(1)} % ${b[k][1].toFixed(0)} MB`) };
    rows.push(row);
    console.log(`      ${title.padEnd(44)} ${row.cpu.toFixed(1).padStart(6)} % of a core ${row.memory.toFixed(0).padStart(5)} MB ${row.pictures.toFixed(0).padStart(4)} pictures/s   (${row.parts.join(', ')})`);
    return row;
  }

  console.log(`      ${os.cpus()[0].model}, ${os.cpus().length} cores; graphics: ${await page(`(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g && g.getExtension('WEBGL_debug_renderer_info'); return g ? g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) : 'none'; })()`)}`);
  await page('(() => { const { dock } = overlay, draw = dock.draw; window.drawn = 0; dock.draw = function (ctx) { window.drawn++; return draw.call(this, ctx); }; })()');
  const card = (id) => ({ id, presetId: null, wears: null }), pets = () => page('overlay.dock.residents.map((r) => ({ there: !!r.pet, mode: r.mode, asleep: r.asleep }))');
  const n = 14, wide = n * 54 + 16, left = Math.round((W - wide) / 2);
  const screens = (full) => [{ at: [0, 0, W, H], work: [0, 25, W, H - 95], bar: [left, H - 66, wide, 62], edge: 'bottom', autohide: false, icons: Array.from({ length: n }, (_, i) => [left + 8 + i * 54, H - 60, 50, 50]), exact: true, full }];
  if (!real) desk(screens(false), []);
  const live = async (ids) => {
    await settings({ enabled: false, dock: { pets: ids.map(card) } });
    await until(async () => (await pets()).length === ids.length && (await pets()).every((p) => p.there && p.mode === 'floor'), 40, 'the pets to come');
    await wait(4);
  };

  if (MINUTES) {
    await live(FIVE);
    const begin = await look(), total = (x) => PARTS.reduce((s, k) => s + x[k][1], 0);
    for (let m = 1; m <= MINUTES; m++) {
      await wait(60);
      const now = await look();
      console.log(`      after ${m} min: ${total(now).toFixed(0)} MB (${PARTS.map((k) => `${k} ${now[k][1].toFixed(0)}`).join(', ')}), ${await page('(performance.memory.usedJSHeapSize / 1048576).toFixed(1)')} MB of it scripts`);
    }
    return check(total(await look()) < total(begin) * 1.25 + 30, 'the memory does not grow');
  }

  // ---- the pet on the pointer
  const { move, stop } = real ? await require('../hand').hand() : { stop() {} };
  const circle = async (seconds) => {
    const at = (t) => [Math.round(W / 2 + 260 * Math.cos(t * 1.6)), Math.round(H / 2 + 150 * Math.sin(t * 1.6))];
    if (real) return move(Array.from({ length: Math.round(seconds * 60) }, (_, i) => [...at(i / 60), '', 1 / 60]));
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(1 / 60)) await mouse.go(...at(Date.now() / 1000));
  };
  await settings({ enabled: true, dock: { enabled: false } });
  await wait(2);
  await measure('the settings are open');
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.webContents.getURL().includes('settings/')) w.close();
  await wait(2);
  await measure('only the pet on the pointer, which moves', circle);
  await measure('only the pet on the pointer, which is still');

  // ---- the pets on the Dock
  await settings({ enabled: false, dock: { enabled: true } });
  for (const many of [1, 3, 5]) {
    await live(FIVE.slice(0, many));
    await measure(`${many} on the ${process.platform === 'darwin' ? 'Dock' : 'taskbar'}`, wait, 10);
  }
  const lieDown = "overlay.dock.residents.forEach((r) => r.mode === 'floor' && !r.asleep && r.mind.doing !== 'nap' && r.mind.begin(r.mind.nap(600), 'nap')); 0";
  await until(async () => (await page(lieDown), await pets()).every((p) => p.asleep), 40, 'everybody to fall asleep');
  await wait(2);
  const asleep = await measure('the same five asleep');
  let game = null;
  if (real) {
    game = new BrowserWindow({ fullscreen: true, frame: false, backgroundColor: '#203040' });
    await game.loadURL('data:text/html,<body style="background:%23203040">');
  } else desk(screens(true));
  await wait(4);
  const hidden = await measure('hidden, something fills the screen');
  if (game) game.destroy();
  stop();

  check(asleep.pictures < 24, `while they sleep there are ${asleep.pictures.toFixed(0)} pictures a second`);
  check(hidden.pictures < 6, `while they are hidden there are ${hidden.pictures.toFixed(0)}`);
  console.log('      ' + JSON.stringify(rows.map(({ title, cpu, memory, pictures }) => [title, +cpu.toFixed(1), Math.round(memory), Math.round(pictures)])));
};
module.exports.seconds = MINUTES ? MINUTES * 60 + 90 : 170;
module.exports.settings = { animalId: 'puwpet:orange', dock: { pets: [] } };
