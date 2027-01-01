// Something else on this computer that fills the screen, like a film or a game. It ends with the program that has started it.
const { app, BrowserWindow } = require('electron');
app.whenReady().then(async () => {
  // (Windows lets nobody in front of the program that is in use, so there it says that it belongs on top.)
  const w = new BrowserWindow({ fullscreen: true, frame: false, alwaysOnTop: process.platform === 'win32', title: 'film', backgroundColor: '#203040' });
  await w.loadURL('data:text/html,<body style="background:%23203040">');
  app.focus({ steal: true });
  w.focus();
  const starter = process.ppid;
  setInterval(() => {
    try {
      process.kill(starter, 0); // is it still there?
    } catch (_) {
      app.exit();
    }
  }, 500);
});
