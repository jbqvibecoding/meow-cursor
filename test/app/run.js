// Runs the real app with a mouse and a desktop that are only told to it, plays a scene and takes pictures of what the
// overlay shows.
//   electron test/app/run.js <scene> <folder for the pictures>
// A scene (test/app/scenes/<scene>.js) is an async function; what it gets is described at `api` below. Scenes called real*
// use the real helpers and the real desktop of this computer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { execFile } = require('child_process');
const { app, BrowserWindow, screen, desktopCapturer } = require('electron');
const { inLog } = require('../log-picture');
const { NO_PLUSH, NO_GRAPHICS } = require('./look');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [name, out] = [args[args.length - 2], path.resolve(args[args.length - 1] || 'shots')];
const scene = require(`./scenes/${name}.js`), real = name.startsWith('real');
if (process.env.SOFTWARE_GL) for (const [k, v] of [['use-gl', 'angle'], ['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader'], ['ignore-gpu-blocklist']]) app.commandLine.appendSwitch(k, v);
for (const k of NO_GRAPHICS) app.commandLine.appendSwitch(k);
app.commandLine.appendSwitch('force-device-scale-factor', String(scene.dpr || 1));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Settings of its own, so nothing of the user's is touched.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'meow-'));
app.setPath('userData', home);
// (Nothing for the time of the year, unless a scene wants it: it would look different every day.)
const { dock, ...others } = scene.settings || {};
fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ showInScreenshots: true, sounds: false, ...others, dock: { season: false, ...dock } }));

// The app says that it never goes online. This is everything Chromium asks for, also of its own accord.
const asked = path.join(home, 'net.json');
app.commandLine.appendSwitch('log-net-log', asked);

const fakes = {};
if (!real) {
  class FakeHelper extends EventEmitter {
    constructor(folder, more = []) {
      super();
      this.kind = more[0] === '--desk' ? 'desk' : 'mouse';
      this.sent = [];
      this.running = false;
      fakes[this.kind] = this;
    }
    start() {
      this.running = true;
      if (this.kind === 'mouse') setImmediate(() => this.say('READY'));
    }
    send(line) {
      this.sent.push(line);
    }
    stop() {
      this.running = false;
    }
    say(...lines) {
      this.emit('lines', lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))));
    }
  }
  FakeHelper.canDesk = true;
  require('../../src/main/hook').Helper = FakeHelper;
  // The scene says where the Dock is as soon as the page is there. On a slow computer that takes longer than they wait for it.
  require('../../src/main/dockPets').DockPets.waits = 60000;
}
if (scene.before) app.whenReady().then(scene.before); // runs before the app is ready in its turn
require('../../src/main/index.js');

const wait = (seconds) => new Promise((r) => setTimeout(r, seconds * 1000));
const problems = [];
const finish = () => {
  const online = fs.existsSync(asked) ? fs.readFileSync(asked, 'utf8').match(/"url":"(http|ws)s?:[^"]*/g) || [] : [];
  problems.push(...online.map((u) => `it has gone online${u.slice(5)}`));
  console.log(problems.length ? 'FAILED\n' + [...new Set(problems)].join('\n') : 'OK');
  process.stdout.write('', () => app.exit(problems.length ? 1 : 0)); // not before everything is written
  setTimeout(() => process.kill(process.pid, 'SIGKILL'), 10000); // if something holds it back
};
setTimeout(() => {
  problems.push('it took too long');
  finish();
}, (scene.seconds || 75) * 1000);
// (In the page.) seen() = everything that is on the overlay, as one picture as large as the screen.
// A layer wipes only what it has drawn on. When it asks for the places of the next picture the last one is wiped, so nothing
// may be left: whatever is there stays on the screen of the user.
function watchLayers() {
  const { dock, pointerPet, layers } = window.overlay, sheet = new OffscreenCanvas(layers[0].W, layers[0].H).getContext('2d', { willReadFrequently: true });
  window.seen = () => {
    sheet.clearRect(0, 0, layers[0].W, layers[0].H);
    for (const { on, canvas, x, y } of layers) if (on) sheet.drawImage(canvas, x, y);
    return sheet.getImageData(0, 0, layers[0].W, layers[0].H);
  };
  window.leftovers = [];
  for (const layer of layers) {
    const { thing, canvas } = layer, ask = thing.bounds;
    let next = 0;
    thing.bounds = function () {
      if (layer.on && performance.now() > next && window.leftovers.length < 5) {
        next = performance.now() + 600;
        const w = canvas.width, d = layer.ctx.getImageData(0, 0, w, canvas.height).data, box = [1e9, 1e9, -1, -1];
        for (let i = 3, n = 0; i < d.length; i += 4, n++) if (d[i]) {
          const x = layer.x + (n % w), y = layer.y + ((n / w) | 0);
          box[0] = Math.min(box[0], x), box[1] = Math.min(box[1], y), box[2] = Math.max(box[2], x), box[3] = Math.max(box[3], y);
        }
        if (box[2] >= 0) {
          window.leftovers.push(`${box} beside ${dock.residents.map((r) => `${r.spec.id} ${r.mode} ${r.x | 0},${r.y | 0}`).concat(pointerPet.pet ? `the pointer ${pointerPet.at.x | 0},${pointerPet.at.y | 0}` : []).join('; ')}`);
          layer.ctx.setTransform(1, 0, 0, 1, 0, 0);
          layer.ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }
      return ask.call(this);
    };
  }
}
const pages = (part) => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.webContents.getURL().includes(part));
app.on('web-contents-created', (_e, c) => {
  c.on('console-message', (...a) => {
    const m = a[0] && a[0].message !== undefined ? a[0] : { level: a[1], message: a[2], lineNumber: a[3], sourceId: a[4] };
    if (NO_PLUSH && /puwpet pets cannot be loaded: no WebGL2/.test(m.message)) return;
    if (m.level === 'error' || m.level === 3) problems.push(`${path.basename(c.getURL().split('?')[0])}: ${m.message} (${path.basename(m.sourceId || '')}:${m.lineNumber})`);
  });
  c.on('render-process-gone', (_x, d) => c.dies || problems.push('a page has crashed: ' + d.reason));
});

app.whenReady().then(async () => {
  const until = async (test, seconds, what) => {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(0.05)) {
      const v = await test();
      if (v) return v;
    }
    problems.push(`waited ${seconds} s in vain for ${what}`);
  };
  fs.mkdirSync(out, { recursive: true });
  const shown = () => pages('overlay.html').find((w) => w.isVisible());
  await until(shown, 15, 'the overlay');
  const d = screen.getPrimaryDisplay(), { width: W, height: H } = d.bounds;
  let desktop = null; // the last thing the app was told about the desktop, to draw it under the pictures

  // ---- what a scene can do
  const api = {
    W, H, real, wait, until, problems, app, fakes,
    in: (code) => shown().webContents.executeJavaScript(code, true),
    settings: (patch) => shown().webContents.executeJavaScript(`meowAPI.updateSettings(${JSON.stringify(patch)})`),
    check(ok, what) {
      console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}`);
      if (!ok) problems.push(what);
    },
    mouse: {
      x: W / 2, y: H / 2,
      say: (...lines) => fakes.mouse.say(...lines),
      // to a place, in a straight line, in so many seconds
      async go(x, y, seconds = 0) {
        const from = { x: this.x, y: this.y }, n = Math.max(1, Math.round(seconds * 60));
        for (let i = 1; i <= n; i++) {
          this.x = Math.round(from.x + ((x - from.x) * i) / n);
          this.y = Math.round(from.y + ((y - from.y) * i) / n);
          fakes.mouse.say(`M ${this.x} ${this.y}`);
          await wait(1 / 60);
        }
      },
      down: (button = 0) => fakes.mouse.say(`D ${button} ${api.mouse.x} ${api.mouse.y}`),
      up: (button = 0) => fakes.mouse.say(`U ${button} ${api.mouse.x} ${api.mouse.y}`),
      async click(button = 0) {
        this.down(button);
        await wait(0.07);
        this.up(button);
      },
      wheel: (amount) => fakes.mouse.say(`W ${amount} ${api.mouse.x} ${api.mouse.y}`)
    },
    // The page of the overlay dies, and there is another one.
    async crash() {
      const old = shown();
      old.webContents.dies = true;
      old.webContents.forcefullyCrashRenderer();
      await until(() => shown() && shown() !== old, 15, 'another overlay');
      if (!scene.unwatched) await api.in(`(${watchLayers})()`);
    },
    // Tells the app about the desktop. place = [x, y, width, height]
    desk(screens, windows) {
      if (screens) fakes.desk.say({ t: 'desk', screens: (desktop = { ...desktop, screens }).screens });
      if (windows) fakes.desk.say({ t: 'windows', list: (desktop = { ...desktop, windows }).windows });
    },
    // A picture of the overlay on a plain desktop; of the whole screen if it is the real one, in so many seconds from now.
    async shot(title, { later = 0, ...place } = {}) {
      const file = path.join(out, `${name}-${title}.png`);
      const crop = place.width ? place : null;
      if (real && process.platform === 'darwin') {
        await new Promise((resolve, reject) => execFile('screencapture', ['-x', '-T', String(later), file], { timeout: 20000 }, (e) => (e ? reject(e) : resolve())));
        return inLog(file);
      }
      await wait(later);
      if (real) {
        const size = { width: W * d.scaleFactor, height: H * d.scaleFactor };
        const all = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
        if (!all.length) return problems.push('this computer shows no screen to take a picture of');
        fs.writeFileSync(file, (crop ? all[0].thumbnail.crop(crop) : all[0].thumbnail).toPNG());
        return inLog(file);
      }
      const top = (await shown().webContents.capturePage()).toDataURL();
      const png = await painter.webContents.executeJavaScript(`paint(${JSON.stringify({ W, H, desktop, top, crop, dark: scene.dark, at: { x: api.mouse.x, y: api.mouse.y } })})`);
      fs.writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'));
      inLog(file);
    }
  };
  const painter = real ? null : new BrowserWindow({ show: false });
  if (!real) {
    await painter.loadFile(path.join(__dirname, 'desktop.html'));
    if (!scene.unwatched) await api.in(`(${watchLayers})()`);
  }

  try {
    await scene(api);
    if (!real && !scene.unwatched) problems.push(...(await api.in('leftovers')).map((l) => `drawn and never wiped: ${l}`));
  } catch (e) {
    problems.push(String(e.stack || e));
  }
  finish();
});
