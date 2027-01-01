const path = require('path');
const fs = require('fs');
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  screen,
  globalShortcut,
  nativeImage,
  powerMonitor,
  session,
  shell
} = require('electron');

const { complete, patched, dockTexts } = require('../shared/config');
const { createCatIconPng } = require('./trayIcon');
const { Helper, Mouse } = require('./hook');
const { Desk } = require('./desk');
const { Overlays } = require('./overlays');
const { Grip } = require('./grip');
const { DockPets } = require('./dockPets');
const { thingsMenu, peaceMenu, petMenu, beside } = require('./dockMenu');
const { Reminders } = require('./reminders');
const { Autostart, NAME } = require('./autostart');
const { greetingOn } = require('../shared/almanac');
const { eatable } = require('./eatable');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const IS_LINUX = process.platform === 'linux';

// Our windows show our pages and nothing else, whatever somebody drops on them.
app.on('web-contents-created', (_ev, contents) => {
  contents.on('will-navigate', (ev) => ev.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

// Linux X11/compositor requires transparent visuals enabled before app.whenReady()
if (IS_LINUX) {
  app.commandLine.appendSwitch('enable-transparent-visuals');
  // Without a graphics card that can be used, in a virtual machine for instance, the processor draws the plush pets. Chromium
  // calls it unsafe for pages from the internet; here are only ours. (Windows has something of its own for that. What Electron
  // brings along for it on a Mac does not start there: clay pets take the place of the plush ones.)
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}
// What a page throws away is swept up every second or so; 2 MB are enough for that. Without a limit this space doubles again
// and again in the first half hour, up to 16 MB and more.
app.commandLine.appendSwitch('js-flags', '--max-semi-space-size=2');

// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

const autostart = new Autostart({ app });
if (IS_WIN) app.setAppUserModelId(NAME); // the same as the shortcut in the start menu has

let settings = complete({});
let settingsWindow = null; // only while it is open: it takes more memory than all the pets
let settingsPlace = null; // where the user has put it
let tray = null;
let isQuitting = false;
let hotkeys = {}; // which setting -> what is registered for it
let topmostInterval = null;

// For a while. Neither is remembered: after a start everything is as the settings say.
let hidden = false; // nothing of ours is to be seen
const dark = new Set(); // why nobody is looking: the screen is locked, the computer sleeps
let quietUntil = 0; // until then nobody makes a sound

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const file = getSettingsPath();
    if (fs.existsSync(file)) {
      settings = complete(JSON.parse(fs.readFileSync(file, 'utf8')));
    }
  } catch (err) {
    console.error('[MeowCursor] Failed to load settings:', err);
  }
}

function saveSettings() {
  try {
    const file = getSettingsPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(settings, null, 2), 'utf8');
  } catch (err) {
    console.error('[MeowCursor] Failed to save settings:', err);
  }
}

// ==================== THE MOUSE, THE DESKTOP, AND THE PAGES THAT DRAW ON IT ====================
const helperFolder = app.isPackaged ? path.join(process.resourcesPath, 'native', 'bin') : path.join(__dirname, '..', '..', 'native', 'bin');

// On macOS the helper counts in the same points as Electron; on Windows and Linux in real pixels.
const pointToDip = (p) => (IS_WIN ? screen.screenToDipPoint(p) : IS_LINUX && screen.screenToDipPoint ? screen.screenToDipPoint(p) : p);
const rectToDip = (r) => (IS_WIN ? screen.screenToDipRect(null, r) : r);

const mouse = new Mouse(new Helper(helperFolder), { toDip: pointToDip, pointer: () => screen.getCursorScreenPoint() });
const desk = Helper.canDesk ? new Desk(new Helper(helperFolder, ['--desk']), { toDip: rectToDip }) : null;
const overlays = new Overlays({
  inScreenshots: () => settings.showInScreenshots,
  onShown: (overlay) => {
    // What it has missed while it was loading.
    if (mouse.at) overlay.win.webContents.send('hook:event', { type: 'move', x: mouse.at.x, y: mouse.at.y });
    for (const [type, on] of [['hidden', hidden], ['quiet', !!quietUntil], ['dark', dark.size > 0]]) overlay.win.webContents.send('hook:event', { type, on });
    tellFull(overlay);
    tellHelper();
  },
  onLost: () => settleArrow(true)
});

const isFull = (overlay) => !!desk && desk.isFull(overlay.display.bounds);
function tellFull(overlay) {
  overlay.full = isFull(overlay);
  overlay.win.webContents.send('hook:event', { type: 'fullscreen', on: overlay.full });
}

// The system's arrow goes away only while something of ours is there in its place.
let arrow = null;
function settleArrow(again) {
  const here = mouse.at && overlays.at(mouse.at);
  const replaced = mouse.helper.running && here && here.draws && settings.enabled && !hidden && settings.pointerMode !== 'own' && !(settings.hideInFullscreen && here.full);
  const say = replaced ? 'CURSOR_HIDE' : 'CURSOR_RESTORE';
  if (say !== arrow || again) mouse.helper.send(say);
  arrow = say;
}

// The pets on the Dock, where there is somebody to tell about the desktop.
const onDock = () => !!desk && settings.dock.enabled;
const grip = new Grip({
  tell: (overlay, ev) => overlay.win.webContents.send('desk:event', { kind: 'grip', ...ev }),
  made: (handle) => IS_WIN && mouse.helper.send('GRIP_HWND ' + handle)
});
const dockPets = desk && new DockPets({ desk, overlays, mouse, grip, settings: () => settings, patch: applySettingsPatch, menu: openPetMenu });
const lend = {
  settings: () => settings,
  patch: applySettingsPatch,
  play: (what, index) => dockPets.play(what, index),
  open: (index) => createSettingsWindow({ dock: index || 0 }),
  quiet: beQuiet,
  quietUntil: () => quietUntil,
  hide: hideAll,
  hidden: () => hidden
};
const reminders = new Reminders({
  settings: () => settings.dock.reminders,
  idle: () => powerMonitor.getSystemIdleTime(),
  remind: (what) => !hidden && !quietUntil && !!dockPets && dockPets.tellUser(what === 'own' ? settings.dock.reminders.own.text : dockTexts(settings.language, process.platform)(what)[1], 18)
});

// On some days one of them says what day it is, once: a solar term, a festival.
function greet() {
  const now = new Date(), day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  if (!settings.dock.season || settings.greeted === day || hidden || quietUntil || !dockPets || powerMonitor.getSystemIdleTime() > 60) return;
  const text = greetingOn(now, dockTexts(settings.language, process.platform)('days'));
  if (text && dockPets.tellUser(text, 14)) applySettingsPatch({ greeted: day });
}

function hideAll(on) {
  hidden = on;
  overlays.send('hook:event', { type: 'hidden', on });
  settleArrow(true);
  updateTrayMenu();
}
function beQuiet(minutes) {
  quietUntil = minutes ? Date.now() + minutes * 60000 : 0;
  overlays.send('hook:event', { type: 'quiet', on: !!minutes });
  updateTrayMenu();
}

let menuOfPet = null;
function openPetMenu(who, rect, bounds) {
  const at = beside(rect, bounds);
  menuOfPet = Menu.buildFromTemplate(petMenu(lend, who));
  menuOfPet.on('menu-will-show', () => grip.keep(true));
  menuOfPet.on('menu-will-close', () => grip.keep(false));
  // Windows closes a menu on a click elsewhere only if its owner is the foreground window. The tray sees to that.
  if (IS_WIN) tray.popUpContextMenu(menuOfPet, at);
  else menuOfPet.popup({ window: grip.win, x: at.x - rect.x, y: at.y - rect.y });
}

// Everything the helper has to know, whenever it starts or something changes.
function tellHelper() {
  if (IS_WIN) mouse.helper.send('OVERLAY_HWNDS ' + overlays.handles().join(','));
  if (IS_WIN && grip.handle) mouse.helper.send('GRIP_HWND ' + grip.handle);
  mouse.helper.send(settings.enabled || onDock() ? 'OVERLAY_ACTIVE' : 'OVERLAY_PAUSED');
  settleArrow(true);
}

mouse.on('ready', tellHelper);
mouse.on('event', (ev) => {
  overlays.send('hook:event', ev);
  if (ev.type !== 'move') return;
  settleArrow(false);
  grip.moved(ev);
});
if (desk) {
  desk.on('change', (kind) => {
    if (kind === 'allowed' && settingsWindow) settingsWindow.webContents.send('icons:allowed', desk.allowed);
    if (kind !== 'screens') return;
    for (const o of overlays.alive()) if (o.full !== isFull(o)) tellFull(o);
    settleArrow(false);
  });
}

// ==================== MAIN SETTINGS WINDOW ====================
// view = { dock: index } opens the page about the pets on the Dock, with one of them chosen.
function createSettingsWindow(view) {
  if (IS_MAC && app.dock) {
    app.dock.show().catch(() => {});
  }
  if (settingsWindow) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.show();
    settingsWindow.focus();
    if (view) settingsWindow.webContents.send('settings:view', view);
    return;
  }

  const size = { width: 980, height: 650 };
  settingsWindow = new BrowserWindow({
    ...size,
    ...(settingsPlace && canBeReached({ ...settingsPlace, ...size }) ? settingsPlace : { center: true }),
    minWidth: 920,
    minHeight: 600,
    frame: false,
    transparent: true,
    resizable: false,
    icon: buildWindowIcon(),
    title: 'MeowCursor',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  settingsWindow.loadFile(path.join(__dirname, '..', 'settings', 'index.html'), { query: { version: app.getVersion() } });
  if (view) settingsWindow.webContents.once('did-finish-load', () => settingsWindow.webContents.send('settings:view', view));

  settingsWindow.on('close', () => {
    const [x, y] = settingsWindow.getPosition();
    settingsPlace = { x, y };
  });
  settingsWindow.on('closed', () => {
    settingsWindow = null;
    if (IS_MAC && app.dock && !isQuitting) app.dock.hide();
  });
}
// Is the upper edge, by which one moves it, on a screen?
function canBeReached(r) {
  const { workArea: a } = screen.getDisplayMatching(r);
  return r.x + r.width > a.x + 100 && r.x < a.x + a.width - 100 && r.y >= a.y && r.y < a.y + a.height - 40;
}

// ==================== TRAY & HOTKEYS ====================
function buildWindowIcon() {
  const p = path.join(__dirname, '..', 'assets', 'app-icon.png');
  if (fs.existsSync(p)) {
    const img = nativeImage.createFromPath(p);
    if (!img.isEmpty()) return img;
  }
  return nativeImage.createFromBuffer(createCatIconPng(64, false));
}

function buildTrayIcon(paused) {
  const fname = paused ? 'app-icon-paused.png' : 'app-icon.png';
  const p = path.join(__dirname, '..', 'assets', fname);
  if (fs.existsSync(p)) {
    const raw = nativeImage.createFromPath(p);
    if (!raw.isEmpty()) {
      if (IS_MAC) {
        const buf44 = raw.resize({ width: 44, height: 44, quality: 'best' }).toPNG();
        return nativeImage.createFromBuffer(buf44, { width: 22, height: 22, scaleFactor: 2 });
      }
      return raw.resize({ width: 32, height: 32, quality: 'best' });
    }
  }
  if (IS_MAC) {
    const buf = createCatIconPng(44, paused);
    return nativeImage.createFromBuffer(buf, { width: 22, height: 22, scaleFactor: 2 });
  }
  return nativeImage.createFromBuffer(createCatIconPng(32, paused));
}

function updateTrayMenu() {
  if (!tray) return;
  const zh = settings.language !== 'en';
  tray.setImage(buildTrayIcon(!settings.enabled));
  tray.setToolTip(
    zh
      ? `MeowCursor — ${settings.enabled ? '运行中' : '已暂停'} (${settings.hotkey})`
      : `MeowCursor — ${settings.enabled ? 'Active' : 'Paused'} (${settings.hotkey})`
  );

  const template = [
    {
      label: zh ? '打开 MeowCursor 面板' : 'Open MeowCursor',
      click: () => createSettingsWindow()
    },
    {
      label: zh
        ? `${settings.enabled ? '暂停' : '恢复'}宠物指针  (${settings.hotkey})`
        : `${settings.enabled ? 'Pause' : 'Resume'} Pet Cursor  (${settings.hotkey})`,
      click: () => applySettingsPatch({ enabled: !settings.enabled })
    },
    ...(desk
      ? [
          {
            label: zh ? `${settings.dock.enabled ? '收起' : '请出'} ${IS_MAC ? 'Dock' : '任务栏'}宠物` : `${settings.dock.enabled ? 'Hide' : 'Show'} the pets on the ${IS_MAC ? 'Dock' : 'taskbar'}`,
            click: () => applySettingsPatch({ dock: { enabled: !settings.dock.enabled } })
          },
          ...(settings.dock.enabled ? [{ label: dockTexts(settings.language, process.platform)('menuThings'), submenu: thingsMenu(lend) }] : [])
        ]
      : []),
    { type: 'separator' },
    ...peaceMenu(lend),
    { type: 'separator' },
    {
      label: zh ? '恢复系统原指针' : 'Restore System Cursor',
      click: () => mouse.helper.send('CURSOR_FORCE_RESTORE')
    },
    { type: 'separator' },
    {
      label: zh ? '退出 MeowCursor' : 'Quit MeowCursor',
      click: () => quitCleanly()
    }
  ];

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  tray = new Tray(buildTrayIcon(!settings.enabled));
  if (!IS_MAC) {
    tray.on('click', () => createSettingsWindow());
  }
  updateTrayMenu();
}

// What each of the hotkeys in the settings does.
const ON_HOTKEY = {
  hotkey: () => applySettingsPatch({ enabled: !settings.enabled }),
  hideHotkey: () => hideAll(!hidden)
};
function registerHotkeys() {
  for (const [key, act] of Object.entries(ON_HOTKEY)) {
    if (hotkeys[key] === settings[key]) continue;
    if (hotkeys[key]) globalShortcut.unregister(hotkeys[key]);
    hotkeys[key] = null;
    try {
      if (settings[key] && globalShortcut.register(settings[key], act)) hotkeys[key] = settings[key];
    } catch (err) {
      console.error('[MeowCursor] Failed to register hotkey:', settings[key], err);
    }
  }
}

function broadcastSettings() {
  if (settingsWindow) settingsWindow.webContents.send('settings:updated', settings);
  overlays.send('settings:updated', settings);
  if (grip.win && !grip.win.isDestroyed()) grip.win.webContents.send('settings:updated', settings);
}

function applySettingsPatch(partial) {
  const prevScreenshots = settings.showInScreenshots;
  const prevAutoLaunch = settings.startWithWindows;

  settings = complete(patched(settings, partial));
  // Whoever switches one on wants to see it.
  if (hidden && (partial.enabled || (partial.dock && partial.dock.enabled))) hideAll(false);

  saveSettings();
  broadcastSettings();
  tellHelper();
  if (dockPets) dockPets.settle();
  updateTrayMenu();

  registerHotkeys();
  if (settings.showInScreenshots !== prevScreenshots) overlays.protect();
  if (settings.startWithWindows !== prevAutoLaunch) autostart.set(!!settings.startWithWindows);

  return settings;
}

function stopHelpers() {
  mouse.stop();
  if (desk) desk.helper.stop();
}

function quitCleanly() {
  isQuitting = true;
  if (topmostInterval) {
    clearInterval(topmostInterval);
    topmostInterval = null;
  }
  globalShortcut.unregisterAll();
  stopHelpers();
  grip.close();
  overlays.destroy();
  if (settingsWindow) settingsWindow.destroy();
  app.quit();
}

// ==================== IPC HANDLERS ====================
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:update', (_ev, partial) => applySettingsPatch(partial));
ipcMain.on('window:minimize', () => {
  if (settingsWindow) settingsWindow.minimize();
});
ipcMain.on('window:close', () => {
  if (settingsWindow) settingsWindow.close();
});
ipcMain.on('notice:open', () => shell.openPath(path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..'), 'NOTICE.txt')));
ipcMain.on('app:quit', () => quitCleanly());
ipcMain.on('cursor:restore', () => mouse.helper.send('CURSOR_FORCE_RESTORE'));
ipcMain.on('overlay:drawn', (ev, yes) => {
  const overlay = overlays.of(ev.sender);
  if (overlay) overlay.draws = yes;
  settleArrow(false);
});
ipcMain.on('dock:tell', (ev, what, more) => dockPets && dockPets.told(overlays.of(ev.sender), what, more));
ipcMain.on('grip:felt', (_ev, felt) => grip.felt(felt));
// What they never eat, beside what src/main/eatable.js knows.
function precious() {
  const { env } = process, exe = app.getPath('exe');
  return {
    home: app.getPath('home'),
    kept: [...['desktop', 'documents', 'downloads', 'music', 'pictures', 'videos', 'appData', 'userData'].map((name) => app.getPath(name)), env.LOCALAPPDATA, env.OneDrive, env.OneDriveCommercial, env.OneDriveConsumer],
    whole: [env.SystemRoot, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.ProgramData, env.PORTABLE_EXECUTABLE_FILE, env.APPIMAGE, IS_MAC ? path.resolve(exe, '..', '..', '..') : path.dirname(exe)]
  };
}
// A file for a pet goes where deleted files go: one can put it back from there.
ipcMain.on('grip:fed', async (ev, files) => {
  const { win, overlay } = grip;
  if (!settings.dock.eats || !win || win.isDestroyed() || ev.sender !== win.webContents || !overlay || !Array.isArray(files)) return;
  const all = precious(), food = files.filter((f) => eatable(f, all));
  grip.tell(overlay, { type: 'fed', nothing: !food.length, why: food.length < files.length ? dockTexts(settings.language, process.platform)('eatsNot') : '' });
  for (const file of food) {
    try {
      await shell.trashItem(path.normalize(file));
    } catch (err) {
      console.warn('[MeowCursor] This file stays where it is:', err.message);
      if (!overlay.win.isDestroyed()) grip.tell(overlay, { type: 'refused' });
    }
  }
});
ipcMain.handle('icons:allowed', () => !!desk && desk.allowed);
ipcMain.on('icons:ask', () => desk && desk.helper.send('AX_REQUEST'));

// ==================== LIFECYCLE ====================
app.on('second-instance', () => {
  createSettingsWindow();
});

app.on('activate', () => {
  createSettingsWindow();
});

app.whenReady().then(() => {
  loadSettings();
  if (settings.startWithWindows && !autostart.still()) {
    settings.startWithWindows = false;
    saveSettings();
  }
  session.defaultSession.setSpellCheckerLanguages([]); // or it fetches a dictionary from the internet as soon as it has started

  const initWindows = () => {
    overlays.build();
    if (!autostart.byComputer) createSettingsWindow();
    else if (IS_MAC && app.dock) app.dock.hide();
    createTray();
    registerHotkeys();
    mouse.helper.start();
    if (desk) desk.helper.start();
  };

  // On Linux X11 compositors, waiting briefly after ready ensures RGBA transparency initializes cleanly
  if (IS_LINUX) {
    setTimeout(initWindows, 180);
  } else {
    initWindows();
  }

  // Keep overlays in sync when displays are plugged/unplugged or scaled
  let displayDebounce = null;
  const rebuildOverlays = () => {
    clearTimeout(displayDebounce);
    displayDebounce = setTimeout(() => {
      if (!isQuitting) overlays.build();
    }, 300);
  };
  screen.on('display-added', rebuildOverlays);
  screen.on('display-removed', rebuildOverlays);
  screen.on('display-metrics-changed', rebuildOverlays);

  // (A computer that wakes up may still be locked.)
  for (const [what, why, on] of [['lock-screen', 'locked', true], ['unlock-screen', 'locked', false], ['suspend', 'asleep', true], ['resume', 'asleep', false]]) {
    powerMonitor.on(what, () => {
      if (on) dark.add(why);
      else dark.delete(why);
      overlays.send('hook:event', { type: 'dark', on: dark.size > 0 });
    });
  }
  setInterval(() => {
    if (quietUntil && Date.now() >= quietUntil) beQuiet(0);
    reminders.pass(20);
    greet();
  }, 20000);

  topmostInterval = setInterval(() => {
    if ((settings.enabled || onDock()) && !isQuitting) overlays.settle();
  }, 1500);
});

app.on('before-quit', () => {
  isQuitting = true;
  stopHelpers();
});

app.on('window-all-closed', (e) => {
  // Keep running in system tray / menu bar unless explicitly quitting
  if (!isQuitting) {
    e.preventDefault();
  }
});

process.on('SIGINT', () => quitCleanly());
process.on('SIGTERM', () => quitCleanly());
// A mistake somewhere does not end everything. (EPIPE: whoever has started us no longer reads what we write.)
process.on('uncaughtException', (err) => {
  if (err.code !== 'EPIPE') console.error('[MeowCursor] Uncaught exception:', err);
});
