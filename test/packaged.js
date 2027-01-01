// The packed app the way somebody gets it: installed, started, set to start with the computer, closed, removed again.
//   CI=1 electron test/packaged.js <folder with the packages> <folder for the pictures>
// PACKS=mit: the package is the one without dotkin's animals, and somebody who had some of them gets others.
// It uses the real folder for the settings and, on Windows and macOS, really installs. So it is for a computer that is thrown
// away afterwards, and refuses to run where somebody has the app already.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync, spawnSync } = require('child_process');
const { app, desktopCapturer, screen } = require('electron');
const { inLog } = require('./log-picture');
const { timeline, NO_PLUSH, NO_GRAPHICS } = require('./app/look');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [from, out] = args.slice(-2).map((d) => path.resolve(d));
const WIN = process.platform === 'win32', MAC = process.platform === 'darwin', PORT = 9333;
const home = path.join(app.getPath('appData'), 'meow-cursor'); // where the packed app keeps its settings
const ALL = process.env.PACKS !== 'mit';
const AT_LOGIN = '--at-login', RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

const problems = [];
const wait = (seconds) => new Promise((r) => setTimeout(r, seconds * 1000));
function check(ok, what) {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}`);
  if (!ok) problems.push(what);
  return ok;
}
async function until(test, seconds, what) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(0.25)) {
    const v = await test();
    if (v) return v;
  }
  return check(false, `waited ${seconds} s in vain for ${what}`);
}
const say = (text) => console.log(String(text).trim().split('\n').map((l) => '      ' + l).join('\n'));
const run = (file, ...more) => {
  const r = spawnSync(file, more, { encoding: 'utf8', timeout: 120000, windowsHide: true });
  return { ok: r.status === 0, text: `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}` };
};
const found = (ending) => fs.readdirSync(from).filter((f) => f.endsWith(ending)).map((f) => path.join(from, f))[0];

// ---- talking to the pages of the running app
const pages = async () => {
  try {
    return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((t) => t.type === 'page');
  } catch (_) {
    return [];
  }
};
async function ask(part, code) {
  const page = (await pages()).find((p) => p.url.includes(part));
  if (!page) return undefined;
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  try {
    await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: () => reject(new Error('the page does not answer')) }));
    const answer = new Promise((resolve) => (socket.onmessage = (m) => resolve(JSON.parse(m.data))));
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } }));
    const { result } = await Promise.race([answer, wait(5).then(() => ({}))]);
    return result && result.result && result.result.value;
  } catch (_) {
    return undefined;
  } finally {
    socket.close();
  }
}
const helpers = () => {
  if (WIN) return (run('tasklist', '/fi', 'imagename eq win-hook.exe', '/nh').text.match(/win-hook\.exe/g) || []).length;
  return run('pgrep', '-f', MAC ? 'native/bin/mac-hook' : 'native/bin/linux-hook').text.split('\n').filter(Boolean).length;
};

async function picture(title) {
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, `packaged-${title}.png`);
  if (MAC) execFileSync('screencapture', ['-x', file]);
  else {
    const d = screen.getPrimaryDisplay(), size = { width: d.bounds.width * d.scaleFactor, height: d.bounds.height * d.scaleFactor };
    const all = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    if (!all.length) return;
    fs.writeFileSync(file, all[0].thumbnail.toPNG());
  }
  inLog(file);
}

// ---- what is asked of every package
const DEBUG = [`--remote-debugging-port=${PORT}`, '--remote-allow-origins=*', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...NO_GRAPHICS.map((k) => '--' + k)];
const launch = (file, more = []) => spawn(file, [...DEBUG, ...more], { stdio: 'ignore', detached: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } }).unref();
const PETS = ['puwpet:orange', 'dotkin:fox', 'corgi', 'schnauzer:schnauzer'];

function prepare() {
  fs.rmSync(home, { recursive: true, force: true });
  fs.mkdirSync(home, { recursive: true });
  const dock = { season: false, pets: PETS.map((id) => ({ id, presetId: null, wears: null })) };
  fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ showInScreenshots: true, sounds: false, animalId: 'dotkin:void_eater', dock }));
}

async function isAlive(name) {
  const begun = Date.now();
  if (!(await until(async () => (await pages()).some((p) => p.url.includes('overlay.html')), 90, `${name} to start`))) return false;
  console.log(`      ${name}: there after ${((Date.now() - begun) / 1000).toFixed(1)} s`);
  // Only those are loaded that somebody needs. On Linux that is the pet on the pointer alone.
  const engines = process.platform === 'linux' ? [ALL ? 'dotkin' : 'clay'] : ['clay', ...(ALL ? ['dotkin'] : []), ...(NO_PLUSH ? [] : ['puwpet']), 'schnauzer'];
  const patience = /Intel/.test(name) ? 120 : 30; // on Apple chips everything of it is translated first
  const ready = await until(() => ask('overlay.html', `!!overlay.pointerPet.pet && ${JSON.stringify(engines)}.every((e) => Pets.ENGINES[e].ready)`), patience, `these engines: ${engines.join(', ')}`);
  if (ready) check(true, `${name}: the pet on the pointer is there, and these engines: ${engines.join(', ')}`);
  const who = JSON.parse((await ask('overlay.html', 'JSON.stringify([Pets.all.length, overlay.pointerPet.spec.id, !!Pets.ENGINES.dotkin])')) || '[]');
  check(String(who) === String(ALL ? [36, 'dotkin:void_eater', true] : [29, 'shorthair', false]), `${name}: ${who[0]} pets to choose from, on the pointer is ${who[1]}`);
  if (process.platform === 'linux') return true; // there nobody tells where the pointer is before it moves
  const gone = await until(() => ask('overlay.html', "performance.getEntriesByName('the arrow may go').length"), patience, 'the pet to take the place of the arrow');
  if (gone) check(true, `${name}: the pet has taken the place of the arrow`);
  say(`(${await timeline((code) => ask('overlay.html', code), begun)})`);
  const landed = `overlay.dock.residents.length === ${PETS.length} && overlay.dock.residents.every((r) => r.pet && r.mode === 'floor')`;
  await until(() => ask('overlay.html', landed), 40, 'the pets to stand');
  const d = JSON.parse((await ask('overlay.html', 'JSON.stringify({ kind: overlay.dock.floors[0].kind, icons: overlay.dock.icons.length, full: overlay.dock.screen.full })')) || '{}');
  check(d.kind === 'bar' && d.icons > 0, `${name}: they live on the ${MAC ? 'Dock' : 'taskbar'}, with ${d.icons} icons`);
  return true;
}
async function quit(name) {
  await ask('overlay.html', 'meowAPI.quitApp()');
  const gone = await until(async () => !(await pages()).length && !helpers(), 20, `${name} and its helpers to end`);
  if (gone) check(true, `${name}: closed, and nothing of it is left running`);
  await wait(1.5);
}
const startsWithComputer = async (on) => {
  await ask('overlay.html', `meowAPI.updateSettings({ startWithWindows: ${on} }).then(() => true)`);
  await wait(1);
};
const settingsShown = async () => (await pages()).some((p) => p.url.includes('settings/index.html'));

// ---- Windows
const registered = () => {
  const { ok, text } = run('reg', 'query', RUN, '/v', 'com.meowcursor.app');
  return ok ? text.match(/REG_SZ\s+(.*)/)[1].trim() : '';
};
// Windows starts what is written there, word for word.
async function asAtLogin(name, file) {
  await startsWithComputer(true);
  const command = registered();
  say(command);
  check(command.toLowerCase() === `"${file}" ${AT_LOGIN}`.toLowerCase(), `${name}: this is what starts with the computer`);
  await quit(name);
  spawn(`start "" ${command} ${DEBUG.join(' ')}`, { shell: true, stdio: 'ignore', windowsHide: true });
  if (!(await isAlive(name))) return;
  check(!(await settingsShown()), `${name}: started by the computer it shows pets and no window`);
}

async function windows() {
  const portable = found('-Portable.exe'), setup = found('-Setup.exe');
  launch(portable);
  if (await isAlive('the single file')) {
    check(await settingsShown(), 'its window opens');
    await wait(2);
    await picture('single-file');
    await asAtLogin('the single file', portable);
    await startsWithComputer(false);
    check(!registered(), 'switched off it no longer starts with the computer');
    await quit('the single file');
  }

  check(run(setup, '/S').ok, 'the installer is done');
  const programs = path.join(process.env.LOCALAPPDATA, 'Programs');
  const folder = fs.readdirSync(programs).map((d) => path.join(programs, d)).find((d) => fs.existsSync(path.join(d, 'MeowCursor.exe')));
  if (!check(!!folder, `it is installed in ${folder}`)) return;
  const exe = path.join(folder, 'MeowCursor.exe'), link = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'MeowCursor.lnk');
  check(fs.existsSync(link), 'it is in the start menu');
  say(run('powershell', '-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo | Format-List FileDescription, ProductName, CompanyName, ProductVersion`).text);
  launch(exe);
  if (await isAlive('the installed app')) {
    await asAtLogin('the installed app', exe);
    await wait(3);
    await picture('installed');
  }
  const uninstaller = fs.readdirSync(folder).find((f) => /^Uninstall.*\.exe$/i.test(f));
  run(path.join(folder, uninstaller), '/S'); // while it runs
  // (It goes on working after the command is done.)
  const left = () => Object.entries({ 'the program': fs.existsSync(folder), 'the shortcut': fs.existsSync(link), 'what starts with the computer': !!registered(), 'a helper': !!helpers() }).filter(([, there]) => there).map(([what]) => what);
  await until(() => !left().length, 60, 'it to be removed');
  check(!left().length, `removed while it was running${left().length ? `, but this is left: ${left().join(', ')}` : ''}`);
}

// ---- macOS. Everything is asked of the package for this kind of Mac. The other one is only opened, or, for Apple chips on an
// Intel Mac, not even that.
async function mac() {
  const bundle = '/Applications/MeowCursor.app', disk = '/tmp/meow-disk', own = os.arch();
  for (const [arch, dmg] of [['x64', found('-x64.dmg')], ['arm64', found('-arm64.dmg')]]) {
    const name = arch === 'arm64' ? 'for Apple chips' : 'for Intel';
    run('rm', '-rf', bundle);
    check(run('hdiutil', 'attach', '-nobrowse', '-readonly', '-mountpoint', disk, dmg).ok, `${name}: the disk opens`);
    say(fs.readdirSync(disk).join('  '));
    run('ditto', path.join(disk, 'MeowCursor.app'), bundle);
    run('hdiutil', 'detach', disk, '-force');
    const seal = run('codesign', '--verify', '--deep', '--strict', '--verbose=2', bundle);
    say(seal.text);
    check(seal.ok, `${name}: its seal is whole`);
    say(run('lipo', '-archs', path.join(bundle, 'Contents/MacOS/MeowCursor')).text + run('lipo', '-archs', path.join(bundle, 'Contents/Resources/native/bin/mac-hook')).text);
    if (arch !== own && !(own === 'arm64' && run('arch', '-x86_64', '/usr/bin/true').ok)) {
      say(`this Mac cannot run programs ${name}`);
      continue;
    }
    if (arch === own) {
      // As if it came from the internet: what does the Mac say, and can one open it all the same?
      run('xattr', '-r', '-w', 'com.apple.quarantine', `0081;${Math.floor(Date.now() / 1000).toString(16)};Safari;`, bundle);
      say(run('spctl', '--assess', '--type', 'execute', '--verbose=4', bundle).text);
      run('open', bundle);
      await wait(8);
      await picture('from-the-internet');
      run('pkill', '-f', 'CoreServicesUIAgent');
      run('xattr', '-cr', bundle);
      await wait(2);
    }
    run('open', '-n', bundle, '--args', ...DEBUG);
    if (!(await isAlive(name))) continue;
    check(await settingsShown(), 'its window opens');
    await wait(2);
    await picture(arch);
    if (arch === own) {
      await startsWithComputer(true);
      say(run('sudo', '-n', 'sfltool', 'dumpbtm').text.split('\n').filter((l) => /meow/i.test(l)).join('\n') || 'not in the list of what starts with the computer');
    }
    await quit(name);
    if (arch !== own) continue;
    run('open', '-n', bundle, '--args', ...DEBUG, AT_LOGIN);
    if (!(await isAlive(`${name}, at login`))) continue;
    check(!(await settingsShown()), 'started by the computer it shows pets and no window');
    check(await ask('overlay.html', 'meowAPI.getSettings().then((s) => s.startWithWindows)'), 'and it knows that it starts with the computer');
    await picture('at-login');
    await startsWithComputer(false);
    await quit(`${name}, at login`);
  }
}

async function linux() {
  launch(path.join(from, 'linux-unpacked', 'meow-cursor'));
  if (!(await isAlive('the app'))) return;
  check(await settingsShown(), 'its window opens');
  await wait(2);
  await picture('linux');
  await startsWithComputer(true);
  const file = path.join(app.getPath('appData'), 'autostart', 'meowcursor.desktop');
  say(fs.readFileSync(file, 'utf8').match(/^Exec=.*$/m)[0]);
  await quit('the app');
  launch(path.join(from, 'linux-unpacked', 'meow-cursor'), [AT_LOGIN]);
  if (!(await isAlive('the app, at login'))) return;
  check(!(await settingsShown()), 'started by the computer it shows pets and no window');
  await startsWithComputer(false);
  check(!fs.existsSync(file), 'switched off it no longer starts with the computer');
  await quit('the app, at login');
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  if (!process.env.CI || fs.existsSync(home)) {
    console.log(`Not here: ${process.env.CI ? `somebody uses the app already (${home})` : 'this is for a computer that is thrown away afterwards (CI=1)'}`);
    return app.exit(2);
  }
  try {
    prepare();
    await (WIN ? windows : MAC ? mac : linux)();
  } catch (err) {
    check(false, err.stack);
  }
  fs.rmSync(home, { recursive: true, force: true });
  console.log(problems.length ? `FAILED\n${problems.join('\n')}` : 'OK');
  app.exit(problems.length ? 1 : 0);
});
