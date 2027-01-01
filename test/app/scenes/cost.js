// What the app takes: processor and memory, for a few seconds of everything a day with it consists of. With MINUTES=30 it only
// lets five pets live on and looks whether the memory grows.
const os = require('os');
const { execFileSync } = require('child_process');
const { BrowserWindow } = require('electron');

const FIVE = ['puwpet:orange', 'dotkin:fox', 'corgi', 'schnauzer:schnauzer', 'dotkin:void_eater'];
const MINUTES = +process.env.MINUTES || 0;

module.exports = async ({ W, H, real, app, desk, mouse, wait, until, check, settings, in: page }) => {
  // ---- processor time in seconds and memory in MB, by kind of process. The system tells about those that are not Electron's:
  // our helpers, and the one that puts the windows of everybody on the screen. The memory is the number that one finds in the
  // Task Manager and in the Activity Monitor: what a process has for itself, without what it shares with others.
  const WIN = process.platform === 'win32';
  const ask = (...command) => execFileSync(command[0], command.slice(1), { encoding: 'utf8', maxBuffer: 1 << 24 }).trim().split(/\r?\n/).map((line) => line.trim().split(/\s+/));
  const memory = () => {
    const list = WIN
      ? ask('powershell', '-NoProfile', '-Command', "Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess, WorkingSetPrivate | % { '{0} {1}B' -f $_.IDProcess, $_.WorkingSetPrivate }")
      : ask('top', '-l', '1', '-stats', 'pid,mem');
    const of = new Map(), SIZE = { B: 1 / 1048576, K: 1 / 1024, M: 1, G: 1024 };
    for (const [pid, much] of list) {
      const m = /^([\d.]+)([BKMG])[+-]?$/.exec(much);
      if (m && /^\d+/.test(pid)) of.set(parseInt(pid, 10), m[1] * SIZE[m[2]]);
    }
    return of;
  };
  const others = (mb) => {
    const list = { helpers: [0, 0], screen: [0, 0] };
    if (!real) return list;
    const there = WIN
      ? ask('powershell', '-NoProfile', '-Command', "Get-Process win-hook, dwm -ErrorAction SilentlyContinue | % { '{0} {1} {2}' -f $_.Id, $_.TotalProcessorTime.TotalSeconds.ToString([cultureinfo]::InvariantCulture), $_.ProcessName }")
      : ask('sh', '-c', "ps -axo pid=,time=,comm= | grep -E 'mac-hook$|WindowServer$'");
    for (const [pid, time, name] of there) {
      const sum = /hook/.test(name) ? list.helpers : list.screen;
      sum[0] += time.split(':').reduce((s, v) => s * 60 + +v, 0);
      sum[1] += mb.get(+pid) || 0;
    }
    return list;
  };
  const look = async () => {
    const mb = real ? memory() : new Map(), all = app.getAppMetrics(), part = (test) => all.filter(test);
    const seconds = (list) => list.reduce((s, m) => s + m.cpu.cumulativeCPUUsage, 0), much = (list) => list.reduce((s, m) => s + (mb.get(m.pid) || (m.memory.privateBytes || m.memory.workingSetSize) / 1024), 0);
    const is = { main: (m) => m.type === 'Browser', graphics: (m) => m.type === 'GPU', pages: (m) => m.type === 'Tab', rest: (m) => !['Browser', 'GPU', 'Tab'].includes(m.type) };
    const row = { ...others(mb), at: Date.now(), drawn: await page('window.drawn || 0') };
    for (const k of Object.keys(is)) row[k] = [seconds(part(is[k])), much(part(is[k]))];
    return row;
  };
  for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().includes('desktop.html')) w.destroy(); // not of the app
  const overlay = () => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('overlay.html'));
  // ONLY=profile: in which functions of the overlay the time goes while five of them are on the Dock.
  async function profile(seconds) {
    const { debugger: d } = overlay().webContents;
    d.attach('1.3');
    await d.sendCommand('Profiler.enable');
    await d.sendCommand('Profiler.start');
    await wait(seconds);
    const { profile: p } = await d.sendCommand('Profiler.stop');
    d.detach();
    const took = {}, nodes = new Map(p.nodes.map((n) => [n.id, n])), of = (n) => `${n.callFrame.functionName || '(nameless)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
    p.samples.forEach((id, i) => (took[of(nodes.get(id))] = (took[of(nodes.get(id))] || 0) + p.timeDeltas[i] / 1000));
    for (const [what, ms] of Object.entries(took).sort((a, b) => b[1] - a[1]).slice(0, 28)) console.log(`      ${(ms / seconds / 10).toFixed(2).padStart(6)} %  ${what}`);
  }
  const PARTS = ['main', 'graphics', 'pages', 'rest', 'helpers'], rows = [];
  async function measure(title, during = wait, seconds = 5) {
    const a = await look();
    await page('window.asked = {}');
    await during(seconds);
    const b = await look(), t = (b.at - a.at) / 1000, sum = (i, x) => PARTS.reduce((s, k) => s + x[k][i], 0);
    const row = { title, cpu: (100 * (sum(0, b) - sum(0, a))) / t, memory: sum(1, b), pictures: (b.drawn - a.drawn) / t, parts: [...PARTS, 'screen'].map((k) => `${k} ${((100 * (b[k][0] - a[k][0])) / t).toFixed(1)} % ${b[k][1].toFixed(0)} MB`) };
    rows.push(row);
    const asked = Object.entries(await page('asked')).sort((p, q) => q[1] - p[1]).slice(0, 5);
    console.log(`      ${title.padEnd(44)} ${row.cpu.toFixed(1).padStart(6)} % of a core ${row.memory.toFixed(0).padStart(5)} MB ${row.pictures.toFixed(0).padStart(4)} pictures/s   (${row.parts.join(', ')})`);
    if (asked.length) console.log(`        pictures were asked for by ${asked.map(([who, n]) => `${who}: ${(n / t).toFixed(0)}/s`).join(', ')}`);
    return row;
  }

  console.log(`      ${os.cpus()[0].model}, ${os.cpus().length} cores; graphics: ${await page(`(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g && g.getExtension('WEBGL_debug_renderer_info'); return g ? g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) + (g.getExtension('EXT_disjoint_timer_query_webgl2') ? ', with a clock' : ', without a clock') : 'none'; })()`)}`);
  // Counts the pictures, and who wanted them so soon.
  await page(`(() => {
    const { layers, dock } = overlay, ask = (who, patience) => patience < 0.1 && (asked[who] = (asked[who] || 0) + 1);
    window.drawn = 0;
    window.asked = {};
    for (const { thing } of layers) {
      const draw = thing.draw;
      thing.draw = function (ctx) {
        window.drawn++;
        if (this !== dock) ask('the pointer', this.patience());
        else {
          for (const r of dock.residents) ask(r.spec.id + ' (' + [r.mode, r.mind.doing, r.pet && r.pet.act, r.to === r.led ? '' : 'led', r.alpha < 0.98 ? 'faint' : ''].filter(Boolean).join(' ') + ')', r.patience());
          for (const p of dock.parts) if (p.patience) ask(p.constructor.name, p.patience());
          for (const e of new Set(dock.effects.all.map((o) => o.kind))) ask('effect ' + e, 0);
        }
        return draw.call(this, ctx);
      };
    }
  })()`);
  // How long one picture takes, the work of the graphics card included.
  await settings({ enabled: false, dock: { enabled: false } });
  await wait(1);
  console.log('      one picture takes: ' + (await page(`(async () => {
    const list = [];
    for (const id of ${JSON.stringify(FIVE)}) {
      const spec = Pets.find(id);
      if (!(await Pets.load(Pets.engineOf(spec)).then(() => true, () => false))) continue; // no graphics card
      for (const dpr of [1, 2]) {
        const pet = Pets.make(spec, { x: 0, y: 0, scale: 1, dpr, style: {} }), times = [];
        while (pet.repaint(), !pet.paper) await new Promise((r) => setTimeout(r, 50)); // its pictures may still be on their way
        for (let i = 0; i < 6; i++) {
          const t = performance.now();
          for (let n = 0; n < 4; n++) pet.step(0.016), pet.repaint();
          if (pet.canvas) pet.canvas.getContext('2d').getImageData(0, 0, 1, 1);
          times.push((performance.now() - t) / 4);
        }
        list.push(id + ' ' + dpr + 'x ' + times.sort((a, b) => a - b)[2].toFixed(1) + ' ms');
        pet.free();
      }
    }
    return list.join(', ');
  })()`)));
  if (process.env.ONLY === 'pictures') return;
  if (process.env.ONLY === 'profile') {
    if (!real) desk([{ at: [0, 0, W, H], work: [0, 25, W, H - 95], bar: [200, H - 66, W - 400, 62], edge: 'bottom', autohide: false, icons: [], exact: true, full: false }], []);
    await settings({ dock: { enabled: true, pets: (process.env.PETS || FIVE.join()).split(',').map((id) => ({ id, presetId: null, wears: null })) } });
    await wait(6);
    return profile(6);
  }
  const card = (id) => ({ id, presetId: null, wears: null }), pets = () => page('overlay.dock.residents.map((r) => ({ there: !!r.pet, mode: r.mode, asleep: r.asleep }))');
  const n = 14, wide = n * 54 + 16, left = Math.round((W - wide) / 2);
  const screens = (full) => [{ at: [0, 0, W, H], work: [0, 25, W, H - 95], bar: [left, H - 66, wide, 62], edge: 'bottom', autohide: false, icons: Array.from({ length: n }, (_, i) => [left + 8 + i * 54, H - 60, 50, 50]), exact: true, full }];
  if (!real) desk(screens(false), []);
  const live = async (ids) => {
    await settings({ enabled: false, dock: { enabled: true, pets: ids.map(card) } });
    await until(async () => (await pets()).length === ids.length && (await pets()).every((p) => p.there && p.mode === 'floor'), 40, 'the pets to come');
    await wait(2);
  };
  const closeSettings = async () => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.webContents.getURL().includes('settings/')) w.close();
    await wait(2);
  };

  if (MINUTES) {
    await closeSettings();
    await live(FIVE);
    const begin = await look(), total = (x) => PARTS.reduce((s, k) => s + x[k][1], 0);
    // (performance.memory is rounded, and as old as twenty minutes: the debugger knows better.)
    const { debugger: d } = overlay().webContents, mb = (n) => (n / 1048576).toFixed(1);
    d.attach('1.3');
    const scripts = async (clean) => {
      if (clean) await d.sendCommand('HeapProfiler.collectGarbage');
      const { usedSize, backingStorageSize } = await d.sendCommand('Runtime.getHeapUsage'), { nodes } = await d.sendCommand('Memory.getDOMCounters');
      return { used: usedSize, text: `scripts ${mb(usedSize)} MB, their buffers ${mb(backingStorageSize || 0)} MB, ${nodes} nodes` };
    };
    const first = await scripts(true);
    console.log(`      at first: ${total(begin).toFixed(0)} MB, ${first.text}, all of it in use`);
    for (let m = 1; m <= MINUTES; m++) {
      await wait(60);
      const now = await look();
      console.log(`      after ${m} min: ${total(now).toFixed(0)} MB (${PARTS.map((k) => `${k} ${now[k][1].toFixed(0)}`).join(', ')}), ${(await scripts()).text}, ${(await pets()).length} pets, ${((now.drawn - begin.drawn) / m / 60).toFixed(0)} pictures/s`);
    }
    const end = await look(), last = await scripts(true);
    console.log(`      in the end: ${last.text}, all of it in use`);
    d.detach();
    check(last.used < first.used * 1.3 + 2 * 1048576, 'the scripts do not hold on to more and more');
    return check(total(end) < total(begin) * 1.25 + 30, 'the memory does not grow');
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
  await closeSettings();
  await measure('only the pet on the pointer, which moves', circle);
  await measure('only the pet on the pointer, which is still');

  // ---- the pets on the Dock
  for (const many of [1, 3, 5]) {
    await live(FIVE.slice(0, many));
    await measure(`${many} on the ${process.platform === 'darwin' ? 'Dock' : 'taskbar'}`, wait, 7);
  }
  // (Who sleeps already does not go on for long enough.)
  const lieDown = "overlay.dock.residents.forEach((r) => r.mode === 'floor' && !(r.long && r.mind.doing === 'nap') && ((r.long = true), r.mind.begin(r.mind.nap(600), 'nap'))); 0";
  await until(async () => (await page(lieDown), await pets()).every((p) => p.asleep), 40, 'everybody to fall asleep');
  await wait(16); // the Void Eater lies down and looks around for a while
  const asleep = await measure('the same five asleep');
  const film = real ? require('../hand').film() : desk(screens(true));
  await until(async () => !(await page('overlay.layers.some((l) => l.on)')), 20, 'them to hide');
  await wait(1);
  const hidden = await measure('hidden, something fills the screen');
  if (film) film.stop();
  stop();

  check(asleep.pictures < 20, `while they sleep there are ${asleep.pictures.toFixed(0)} pictures a second`);
  check(hidden.pictures < 6, `while they are hidden there are ${hidden.pictures.toFixed(0)}`);
  console.log('      ' + JSON.stringify(rows.map(({ title, cpu, memory, pictures }) => [title, +cpu.toFixed(1), Math.round(memory), Math.round(pictures)])));
};
module.exports.seconds = MINUTES ? MINUTES * 60 + 90 : 200;
module.exports.unwatched = true; // looking costs more than what is looked at
module.exports.settings = { animalId: 'puwpet:orange', dock: { pets: [] } };
