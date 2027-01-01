// electron test/sheet/run.js out.png [query]   draws the contact sheet with the app's own Electron and saves it.
// Ends with 1 when a pet cannot be drawn. In CI this is what shows whether the graphics driver there takes the shaders.
const { app, BrowserWindow, session } = require('electron');
const fs = require('fs');
const path = require('path');
const { inLog } = require('../log-picture');
const { NO_PLUSH, NO_GRAPHICS } = require('../app/look');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--') && !a.endsWith('run.js'));
const out = path.resolve(args[0] || 'sheet.png');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
if (process.env.SOFTWARE_GL) app.commandLine.appendSwitch('use-angle', 'swiftshader');
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-unsafe-swiftshader'); // as the app does
for (const k of NO_GRAPHICS) app.commandLine.appendSwitch(k);
const fail = (text) => {
  console.error(text);
  app.exit(1);
};
setTimeout(() => fail('The sheet was not finished after 4 minutes.'), 240000);

app.whenReady().then(async () => {
  session.defaultSession.setSpellCheckerLanguages([]); // it would fetch a dictionary
  const win = new BrowserWindow({ width: 1200, height: 900, show: false, webPreferences: { offscreen: false, backgroundThrottling: false } });
  win.webContents.on('console-message', ({ message }) => {
    if (!/GPU stall due to ReadPixels/.test(message)) console.log('page:', message);
  });
  await win.loadFile(path.join(__dirname, 'sheet.html'), { search: args[1] || '' });
  for (;;) {
    const r = await win.webContents.executeJavaScript('window.sheetResult || null');
    if (r) {
      const url = await win.webContents.executeJavaScript("document.getElementById('sheet').toDataURL('image/png')");
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
      const gpu = await win.webContents.executeJavaScript(`(() => {
        const g = document.createElement('canvas').getContext('webgl2'), e = g && g.getExtension('WEBGL_debug_renderer_info');
        return g ? g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) : 'no WebGL2';
      })()`);
      console.log(JSON.stringify({ ...r, gpu, out }, null, 1));
      inLog(out);
      await new Promise((done) => process.stdout.write('', done));
      const problems = r.problems.filter((p) => !(NO_PLUSH && p === 'puwpet: no WebGL2'));
      if (problems.length) fail(`${problems.length} problems`);
      else app.exit(0);
      return;
    }
    await new Promise((d) => setTimeout(d, 200));
  }
});
