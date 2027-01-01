// Something else on this computer that fills the screen, like a film or a game. It is over when nobody listens to it any more.
const { app, BrowserWindow } = require('electron');
app.whenReady().then(async () => {
  // (Windows lets nobody in front of the program that is in use, so there it says that it belongs on top.)
  const w = new BrowserWindow({ fullscreen: true, frame: false, alwaysOnTop: process.platform === 'win32', title: 'film', backgroundColor: '#203040' });
  await w.loadURL('data:text/html,<body style="background:%23203040">');
  app.focus({ steal: true });
  w.focus();
  process.stdout.on('error', () => app.exit());
  setInterval(() => process.stdout.write('.'), 300);
  process.stdin.on('end', () => app.exit());
  process.stdin.resume();
});
