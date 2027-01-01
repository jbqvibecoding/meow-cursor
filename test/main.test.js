// The parts of the main process that need no window: what the helpers say, and old settings.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { Mouse, parseLine } = require('../src/main/hook');
const { Desk } = require('../src/main/desk');
const { Autostart, NAME } = require('../src/main/autostart');
const { eatable } = require('../src/main/eatable');
const { complete, DEFAULT_SETTINGS } = require('../src/shared/config');

const same = (p) => p;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
class Told extends EventEmitter {
  say(...lines) {
    this.emit('lines', lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))));
  }
  stop() {}
}

test('every line of the mouse becomes an event', () => {
  const half = (p) => ({ x: p.x / 2, y: p.y / 2 });
  assert.deepEqual(parseLine('M 10 -20', half), { type: 'move', x: 5, y: -10 });
  assert.deepEqual(parseLine('D 1 10 20', half), { type: 'down', button: 1, x: 5, y: 10 });
  assert.deepEqual(parseLine('U 2 10 20', same), { type: 'up', button: 2, x: 10, y: 20 });
  assert.deepEqual(parseLine('W -120 3 4', same), { type: 'wheel', delta: -120, x: 3, y: 4 });
  assert.deepEqual(parseLine('V up 0.50', same), { type: 'volume', kind: 'up', level: 0.5 });
  assert.deepEqual(parseLine('V mute', same), { type: 'volume', kind: 'mute', level: undefined });
  assert.deepEqual(parseLine('C ibeam', same), { type: 'cursorKind', kind: 'ibeam' });
  assert.deepEqual(parseLine('K', same), { type: 'typed' });
  for (const odd of ['', 'M', 'M 1', 'M x y', 'D 0 1', 'PONG', 'V', 'C']) assert.ok(!parseLine(odd, same), odd);
});

test('a fast mouse is thinned out, but no click is lost or overtaken', async () => {
  const helper = new Told(), mouse = new Mouse(helper, { toDip: same, pointer: () => ({ x: 0, y: 0 }) }), heard = [];
  mouse.on('event', (e) => heard.push(e));
  for (let i = 0; i < 200; i++) helper.say(`M ${i} 0`);
  helper.say('M 500 1', 'M 501 1', 'D 0 501 1', 'M 502 1', 'U 0 502 1', 'M 600 5');
  await wait(30);
  const moves = heard.filter((e) => e.type === 'move');
  assert.ok(moves.length < 40, `${moves.length} moves`);
  const kinds = heard.map((e) => e.type).join(' ');
  assert.match(kinds, /move down move up move$/);
  assert.equal(heard[heard.length - 1].x, 600, 'the last place always arrives');
  const down = heard.findIndex((e) => e.type === 'down');
  assert.equal(heard[down - 1].x, 501, 'the pointer is there before it clicks');
  assert.deepEqual(mouse.at, { x: 600, y: 5 });
});

test('without a helper the pointer is asked for', async () => {
  const helper = new Told(), at = { x: 1, y: 1 }, heard = [];
  const warn = console.warn;
  console.warn = () => {};
  const mouse = new Mouse(helper, { toDip: same, pointer: () => at });
  mouse.on('event', (e) => heard.push(e));
  helper.emit('missing', 'test');
  console.warn = warn;
  await wait(50);
  at.x = 9;
  await wait(50);
  assert.deepEqual(heard.map((e) => e.x), [1, 9]);
  mouse.stop();
});

test('until a helper that has ended is back the pointer is asked for', async () => {
  const helper = new Told(), at = { x: 1, y: 1 }, heard = [];
  const mouse = new Mouse(helper, { toDip: same, pointer: () => at });
  mouse.on('event', (e) => heard.push(e.x));
  helper.say('M 5 5');
  helper.emit('gone', 1);
  await wait(50);
  helper.say('READY', 'M 7 7');
  await wait(50);
  assert.deepEqual(heard, [5, 1, 7], 'and not any more as soon as it speaks');
  mouse.stop();
});

test('what the helper says about the desktop is kept in the coordinates of the app', () => {
  const helper = new Told(), kinds = [];
  const desk = new Desk(helper, { toDip: (r) => ({ x: r.x / 2, y: r.y / 2, width: r.width / 2, height: r.height / 2 }) });
  desk.on('change', (k) => kinds.push(k));
  helper.say(
    { t: 'desk', screens: [{ at: [0, 0, 3840, 2160], work: [0, 0, 3840, 2064], bar: [0, 2064, 3840, 96], edge: 'bottom', autohide: false, icons: [[100, 2070, 80, 80]], exact: true, full: false }] },
    { t: 'windows', list: [[7, 100, 200, 800, 600, 1], [8, 0, 0, 90, 90, 0]] },
    'no JSON at all',
    { t: 'track', id: 7, at: [110, 200, 800, 600] },
    { t: 'lost', id: 7 },
    { t: 'sound', level: 0.4 },
    { t: 'ax', allowed: false }
  );
  assert.deepEqual(kinds, ['screens', 'windows', 'track', 'track', 'sound', 'allowed']);
  assert.deepEqual(desk.screens[0].bar, { x: 0, y: 1032, width: 1920, height: 48 });
  assert.deepEqual(desk.screens[0].icons, [{ x: 50, y: 1035, width: 40, height: 40 }]);
  assert.deepEqual(desk.windows[0], { x: 50, y: 100, width: 400, height: 300, id: 7, solid: true });
  assert.equal(desk.isFull({ x: 0, y: 0, width: 1920, height: 1080 }), false);
  helper.emit('gone', 1);
  assert.deepEqual([desk.screens, desk.windows, desk.sound], [[], [], 0], 'nothing stale is left when it has ended');
});

test('settings of an older version are completed, not thrown away', () => {
  const old = { animalId: 'tabby', actions: { scroll: false }, specialActions: { tabby: false }, customPets: [{ id: 'x' }], scale: 1.4 };
  const s = complete(old);
  assert.equal(s.animalId, 'tabby');
  assert.equal(s.actions.scroll, false);
  assert.equal(s.actions.click, true, 'an action it did not know yet is on');
  assert.deepEqual(s.specialActions.tabby, false);
  assert.equal(s.hideInFullscreen, DEFAULT_SETTINGS.hideInFullscreen);
  assert.deepEqual(s.wears, { neck: null, head: null, face: null });
  assert.notEqual(s.wears, DEFAULT_SETTINGS.wears, 'the defaults are not handed out themselves');
  for (const broken of [null, undefined, 7, 'x', [], { actions: null }, { actions: 3 }]) assert.equal(complete(broken).actions.move, true);
});

test('each pet of the Dock lives on one screen, and the helper watches the windows they stand on', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { DockPets } = require('../src/main/dockPets');
  const screenOf = (x, bar) => ({ at: { x, y: 0, width: 1000, height: 800 }, bar: bar && { x, y: 760, width: 1000, height: 40 }, edge: 'bottom' });
  const overlay = (id, x) => {
    const o = { said: [], isPrimary: id === 1, display: { id, bounds: { x, y: 0, width: 1000, height: 800 } }, win: { webContents: { send: (_channel, ev) => o.said.push(ev) } } };
    return o;
  };
  const one = overlay(1, 0), two = overlay(2, 1000), sent = [], grips = [], settings = complete({ dock: { pets: ['tabby', 'corgi', 'fox'].map((id) => ({ id })) } });
  const desk = Object.assign(new EventEmitter(), {
    helper: { send: (line) => sent.push(line) },
    screens: [screenOf(0, true), screenOf(1000, false)],
    windows: [],
    sound: 0,
    screenAt: (b) => desk.screens.find((s) => s.at.x === b.x)
  });
  const all = [one, two], overlays = { alive: () => all, at: (p) => all.find((o) => p.x >= o.display.bounds.x && p.x < o.display.bounds.x + 1000) };
  const mouse = { at: { x: 1200, y: 300 } }, grip = { ask: (_o, r) => grips.push(r), prepare: () => grips.push('ready'), close: () => grips.push('closed') };
  const pets = new DockPets({ desk, overlays, mouse, grip, settings: () => settings });
  const who = (o) => o.said.filter((e) => e.kind === 'who').pop().who, screens = (o) => o.said.filter((e) => e.kind === 'screen').length;
  pets.told(one, 'hello');
  t.mock.timers.tick(1000);
  assert.equal(screens(one), 0, 'nobody knows yet where the Dock is, so nobody comes down');
  desk.emit('change', 'screens');
  pets.told(two, 'hello');
  assert.deepEqual([screens(one), screens(two)], [1, 1]);
  t.mock.timers.tick(5000);
  assert.equal(screens(one), 1, 'and nobody has to guess any more');
  assert.deepEqual([who(one), who(two)], [[0, 1, 2], []], 'all live where the Dock is');
  assert.ok(one.said.some((e) => e.kind === 'screen') && grips.includes('ready'), 'the grip is there before anybody needs it');

  pets.told(one, 'handover', { index: 1, x: 1001, y: 300, energy: 0.5 });
  assert.deepEqual([who(one), who(two)], [[0, 2], [1]], 'one was carried over');
  assert.equal(two.said.find((e) => e.kind === 'arrive').index, 1);
  const [first] = settings.dock.pets.splice(0, 1);
  pets.settle();
  assert.deepEqual([who(one), who(two)], [[1], [0]], 'it stays there when one before it is sent away');
  settings.dock.pets.splice(1, 0, first);
  pets.settle();
  assert.deepEqual([who(one), who(two)], [[1, 2], [0]]);

  pets.told(one, 'track', [7, 9]);
  pets.told(two, 'track', [9, 12]);
  pets.told(two, 'track', [9, 12]);
  pets.told(one, 'track', []);
  pets.told(two, 'track', []);
  assert.deepEqual(sent, ['TRACK 7 9', 'TRACK 7 9 12', 'TRACK 9 12', 'UNTRACK']);
  pets.told(one, 'track', [7]);
  pets.told(one, 'hello'); // the page was loaded again: nobody stands there any more
  assert.equal(sent.pop(), 'UNTRACK');

  all.pop();
  pets.settle();
  assert.deepEqual(who(one), [0, 1, 2], 'its screen was unplugged');
  settings.dock.touch = false;
  pets.settle();
  assert.equal(grips.pop(), 'closed', 'nothing to catch a click where nobody may be touched');

  // A helper that says nothing: they come all the same.
  const late = overlay(1, 0), others = { alive: () => [late], at: () => late };
  desk.removeAllListeners();
  new DockPets({ desk, overlays: others, mouse, grip, settings: () => settings }).told(late, 'hello');
  t.mock.timers.tick(2900);
  assert.equal(screens(late), 0);
  t.mock.timers.tick(200);
  assert.equal(screens(late), 1);
});

// A system that remembers what starts with it.
class System {
  constructor(more) {
    Object.assign(this, { isPackaged: true, items: new Map() }, more);
  }
  getName() {
    return 'meow-cursor';
  }
  setLoginItemSettings({ openAtLogin, name = 'app', path: file, args, enabled = true }) {
    if (openAtLogin) this.items.set(name, { name, path: file, args, enabled });
    else this.items.delete(name);
  }
  getLoginItemSettings() {
    return { openAtLogin: this.items.size > 0, wasOpenedAtLogin: !!this.opened, launchItems: [...this.items.values()] };
  }
}

test('Windows starts the file one has clicked on, not the place it was unpacked to', () => {
  const app = new System(), env = { PORTABLE_EXECUTABLE_FILE: 'D:\\My Apps\\MeowCursor.exe' };
  app.items.set('electron.app.meow-cursor', { path: 'C:\\Temp\\1234\\MeowCursor.exe', enabled: true });
  const start = new Autostart({ app, platform: 'win32', env, argv: [] });
  start.set(true);
  assert.deepEqual([...app.items.keys()], [NAME]);
  assert.deepEqual([app.items.get(NAME).path, app.items.get(NAME).args], ['"D:\\My Apps\\MeowCursor.exe"', ['--at-login']]);
  assert.ok(!start.byComputer && new Autostart({ app, platform: 'win32', env, argv: ['x', '--at-login'] }).byComputer);

  // It was moved.
  env.PORTABLE_EXECUTABLE_FILE = 'E:\\MeowCursor.exe';
  assert.ok(start.still());
  assert.equal(app.items.get(NAME).path, '"E:\\MeowCursor.exe"');
  // Somebody has switched it off in the task manager: that counts.
  app.items.get(NAME).enabled = false;
  assert.ok(!start.still() && !app.items.get(NAME).enabled);
  start.set(true);
  assert.ok(app.items.get(NAME).enabled, 'until it is switched on again here');
  start.set(false);
  assert.equal(app.items.size, 0);
});

test('on a Mac the list of the system counts, and it is never Electron itself that starts', () => {
  const app = new System(), start = new Autostart({ app, platform: 'darwin', env: {}, argv: [] });
  start.set(true);
  assert.ok(start.still() && !start.byComputer);
  app.opened = true;
  assert.ok(start.byComputer);
  app.items.clear();
  assert.ok(!start.still());
  const source = new System({ isPackaged: false });
  new Autostart({ app: source, platform: 'darwin', env: {}, argv: [] }).set(true);
  assert.equal(source.items.size, 0);
});

test('on Linux it is a file, and what the desktop has written into it counts', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'meow-home-')), env = { APPIMAGE: '/home/me/my apps/MeowCursor.AppImage' };
  const start = new Autostart({ app: new System(), platform: 'linux', env, argv: [], home });
  start.set(true);
  const text = () => fs.readFileSync(start.linuxFile, 'utf8');
  assert.match(text(), /^Exec="\/home\/me\/my apps\/MeowCursor\.AppImage" --at-login$/m);
  assert.ok(start.still());
  fs.writeFileSync(start.linuxFile, text().replace('enabled=true', 'enabled=false'));
  assert.ok(!start.still());
  assert.match(text(), /enabled=false/);
  start.set(false);
  assert.ok(!fs.existsSync(start.linuxFile) && !start.still());
  start.set(false);
  fs.rmSync(home, { recursive: true });
});

test('what a pet must not eat', () => {
  const win = { home: 'C:\\Users\\me', kept: ['C:\\Users\\me\\Desktop', 'D:\\My Documents', undefined, ''], whole: ['E:\\Apps\\MeowCursor', undefined] };
  const mac = { home: '/Users/me', kept: ['/Users/me/Desktop', '/Users/me/Library/Application Support/MeowCursor'], whole: ['/Users/me/Apps/MeowCursor.app'] };
  const linux = { home: '/home/me', kept: ['/home/me/Documents'], whole: ['/home/me/apps/meow'] };
  const food = (list, places, platform) => list.filter((f) => eatable(f, places, platform));
  const never = {
    win32: [
      'C:\\', 'd:/', '\\\\server\\share', 'C:\\Users', 'C:\\Users\\me', 'c:\\users\\ME\\desktop\\', 'C:\\Users\\me\\x\\..\\Desktop', 'C:\\Users\\Public', 'D:\\My Documents',
      'C:\\Windows', 'C:\\WINDOWS\\System32\\a.dll', 'C:\\Program Files\\App\\app.exe', 'E:\\Apps', 'E:\\Apps\\MeowCursor\\resources\\app.asar', 'notes.txt', '\\\\?\\C:\\Windows', '', null, 7
    ],
    darwin: ['/', '/Users', '/Users/me', '/users/ME/desktop', '/Users/Shared', '/System/x', '/Library/Fonts/a.ttf', '/Applications/Mail.app', '/Volumes/Backup', '/Users/me/Library', '/Users/me/Library/CloudStorage/Dropbox', '/Users/me/Library/Mobile Documents/com~apple~CloudDocs', '/Users/me/Apps/MeowCursor.app/Contents', '/private'],
    linux: ['/', '/home', '/home/me', '/home/me/Documents', '/home/you', '/usr/bin/ls', '/mnt/disk', '/home/me/apps/meow/meow']
  };
  const fine = {
    win32: ['C:\\Users\\me\\Desktop\\a.txt', 'D:\\My Documents\\old', 'D:\\My Documents 2', 'E:\\Apps\\Other', '\\\\server\\share\\a.txt', 'C:\\temp\\x.zip', 'C:\\Windows.old'],
    darwin: ['/Users/me/Desktop/a.txt', '/Users/me/Desktop/folder/', '/Volumes/Backup/a.txt', '/Users/me/Library/Mobile Documents/com~apple~CloudDocs/a.txt', '/private/var/folders/xy/a.png', '/Users/me/Apps/Other.app'],
    linux: ['/home/me/Documents/a', '/home/me/documents', '/tmp/a', '/mnt/disk/a']
  };
  for (const [platform, places] of [['win32', win], ['darwin', mac], ['linux', linux]]) {
    assert.deepEqual(food(never[platform], places, platform), [], platform);
    assert.deepEqual(food(fine[platform], places, platform), fine[platform], platform);
  }
});
