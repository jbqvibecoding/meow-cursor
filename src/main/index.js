const path = require('path');
const fs = require('fs');
const os = require('os');
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  screen,
  globalShortcut,
  nativeImage,
  shell
} = require('electron');

const { complete, patched, dockTexts } = require('../shared/config');
const { createCatIconPng } = require('./trayIcon');
const { Helper, Mouse } = require('./hook');
const { Desk } = require('./desk');
const { Overlays } = require('./overlays');
const { Grip } = require('./grip');
const { DockPets } = require('./dockPets');
const { thingsMenu, petMenu, beside } = require('./dockMenu');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const IS_LINUX = process.platform === 'linux';

// Linux X11/compositor requires transparent visuals enabled before app.whenReady()
if (IS_LINUX) {
  app.commandLine.appendSwitch('enable-transparent-visuals');
}

// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let settings = complete({});
let settingsWindow = null;
let tray = null;
let isQuitting = false;
let currentHotkey = null;
let topmostInterval = null;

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
    tellFull(overlay);
    tellHelper();
  }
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
  const replaced =
    mouse.helper.running && overlays.ready() && settings.enabled && settings.pointerMode !== 'own' && !(settings.hideInFullscreen && here && here.full);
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
const lend = { settings: () => settings, patch: applySettingsPatch, play: (what, index) => dockPets.play(what, index), open: (index) => createSettingsWindow({ dock: index || 0 }) };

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
    if (kind === 'allowed' && settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.webContents.send('icons:allowed', desk.allowed);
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
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    if (view) settingsWindow.webContents.send('settings:view', view);
    return;
  }

  const iconImg = buildWindowIcon();

  settingsWindow = new BrowserWindow({
    width: 980,
    height: 650,
    minWidth: 920,
    minHeight: 600,
    frame: false,
    transparent: true,
    resizable: false,
    center: true,
    icon: iconImg,
    title: 'MeowCursor',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  settingsWindow.loadFile(path.join(__dirname, '..', 'settings', 'index.html'));
  if (view) settingsWindow.webContents.once('did-finish-load', () => settingsWindow.webContents.send('settings:view', view));

  settingsWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      settingsWindow.hide();
      if (IS_MAC && app.dock) {
        app.dock.hide();
      }
    }
  });
}

// ==================== TRAY & HOTKEY & AUTO-START ====================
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
    tray.on('click', () => {
      if (settingsWindow && !settingsWindow.isDestroyed() && settingsWindow.isVisible()) {
        settingsWindow.focus();
      } else {
        createSettingsWindow();
      }
    });
  }
  updateTrayMenu();
}

function registerAppHotkey() {
  if (currentHotkey) {
    try {
      globalShortcut.unregister(currentHotkey);
    } catch (_) {}
    currentHotkey = null;
  }
  const accel = settings.hotkey || 'Alt+Shift+C';
  try {
    const ok = globalShortcut.register(accel, () => {
      applySettingsPatch({ enabled: !settings.enabled });
    });
    if (ok) currentHotkey = accel;
  } catch (err) {
    console.error('[MeowCursor] Failed to register hotkey:', accel, err);
  }
}

function applyLinuxAutoLaunch(enabled) {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  const autoDir = path.join(configHome, 'autostart');
  const desktopFile = path.join(autoDir, 'meowcursor.desktop');

  if (!enabled) {
    if (fs.existsSync(desktopFile)) fs.unlinkSync(desktopFile);
    return;
  }

  fs.mkdirSync(autoDir, { recursive: true });
  const execCmd = process.env.APPIMAGE
    ? `"${process.env.APPIMAGE}"`
    : app.isPackaged
    ? `"${process.execPath}"`
    : `"${process.execPath}" "${path.resolve(__dirname, '..', '..')}"`;

  const content = [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.0',
    'Name=MeowCursor',
    'Comment=3D Polymer-Clay Desktop Pet Cursor Companion',
    `Exec=${execCmd}`,
    'Terminal=false',
    'Categories=Utility;',
    'X-GNOME-Autostart-enabled=true'
  ].join('\n') + '\n';

  fs.writeFileSync(desktopFile, content, 'utf8');
}

function applyAutoLaunch() {
  try {
    if (IS_LINUX) {
      applyLinuxAutoLaunch(!!settings.startWithWindows);
      return;
    }
    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: !!settings.startWithWindows });
    } else {
      app.setLoginItemSettings({
        openAtLogin: !!settings.startWithWindows,
        path: process.execPath,
        args: [path.resolve(__dirname, '..', '..')]
      });
    }
  } catch (err) {
    console.error('[MeowCursor] Auto-launch toggle error:', err);
  }
}

function broadcastSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('settings:updated', settings);
  }
  overlays.send('settings:updated', settings);
}

function applySettingsPatch(partial) {
  const prevHotkey = settings.hotkey;
  const prevScreenshots = settings.showInScreenshots;
  const prevAutoLaunch = settings.startWithWindows;

  settings = complete(patched(settings, partial));

  saveSettings();
  broadcastSettings();
  tellHelper();
  if (dockPets) dockPets.settle();
  updateTrayMenu();

  if (settings.hotkey !== prevHotkey) registerAppHotkey();
  if (settings.showInScreenshots !== prevScreenshots) overlays.protect();
  if (settings.startWithWindows !== prevAutoLaunch) applyAutoLaunch();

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
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.destroy();
  }
  app.quit();
}

// ==================== IPC HANDLERS ====================
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:update', (_ev, partial) => applySettingsPatch(partial));
ipcMain.on('window:minimize', () => {
  if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.minimize();
});
ipcMain.on('window:hide', () => {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.hide();
    if (IS_MAC && app.dock) app.dock.hide();
  }
});
ipcMain.on('app:quit', () => quitCleanly());
ipcMain.on('cursor:restore', () => mouse.helper.send('CURSOR_FORCE_RESTORE'));
ipcMain.on('dock:tell', (ev, what, more) => dockPets && dockPets.told(overlays.of(ev.sender), what, more));
ipcMain.on('grip:felt', (_ev, felt) => grip.felt(felt));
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

  const initWindows = () => {
    overlays.build();
    createSettingsWindow();
    createTray();
    registerAppHotkey();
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
process.on('uncaughtException', (err) => {
  console.error('[MeowCursor] Uncaught exception:', err);
  stopHelpers();
});
