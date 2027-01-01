// The native helper and what it tells. It is one program that runs twice: once for the mouse, and once (--desk) for the
// desktop around it.
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PROGRAM = { win32: 'win-hook.exe', darwin: 'mac-hook', linux: 'linux-hook' }[process.platform];

// Emits 'lines' (an array of lines), 'missing' (there is no helper here, or it cannot work) and 'gone' (it has ended and
// will be started again).
class Helper extends EventEmitter {
  constructor(folder, args = []) {
    super();
    this.file = PROGRAM ? path.join(folder, PROGRAM) : null;
    this.args = args;
    this.proc = null;
    this.over = false;
    this.wait = 1500;
  }
  get running() {
    return !!this.proc;
  }

  start() {
    if (this.proc || this.over) return;
    if (!this.file || !fs.existsSync(this.file)) return this.emit('missing', 'no helper at ' + this.file);
    if (process.platform !== 'win32') {
      try {
        fs.chmodSync(this.file, 0o755);
      } catch (_) {}
    }
    const proc = (this.proc = spawn(this.file, [String(process.pid), ...this.args], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }));
    const since = Date.now();
    let rest = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      const full = lines.map((l) => l.trim()).filter(Boolean);
      if (full.length) this.emit('lines', full);
    });
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (text) => console.error('[helper]', text.trim()));
    proc.stdin.on('error', () => {}); // it went away while we wrote
    proc.on('error', (err) => {
      if (this.proc !== proc) return;
      this.proc = null;
      this.emit('missing', err.message);
    });
    proc.on('exit', (code) => {
      if (this.proc !== proc) return;
      this.proc = null;
      if (this.over) return;
      // Linux without X11: there is nothing it could hear, now or later.
      if (process.platform === 'linux' && code >= 2 && code <= 4) return this.emit('missing', 'exit code ' + code);
      this.emit('gone', code);
      this.wait = Date.now() - since > 60000 ? 1500 : Math.min(60000, this.wait * 2);
      this.timer = setTimeout(() => this.start(), this.wait);
    });
  }

  send(line) {
    if (this.proc && this.proc.stdin.writable) this.proc.stdin.write(line + '\n');
  }

  stop() {
    this.over = true;
    clearTimeout(this.timer);
    const proc = this.proc;
    if (!proc) return;
    this.proc = null;
    for (const last of ['CURSOR_RESTORE', 'QUIT']) if (proc.stdin.writable) proc.stdin.write(last + '\n');
    setTimeout(() => proc.exitCode === null && proc.kill(), 350);
  }
}

Helper.canDesk = process.platform === 'win32' || process.platform === 'darwin';

// One line about the mouse, as an event for the pages. Buttons: 0 left, 1 right, 2 middle. toDip turns the helper's
// coordinates into the app's.
function parseLine(line, toDip) {
  const p = line.split(' '), n = (i) => Number(p[i]);
  const at = (i) => (p.length > i + 1 && isFinite(n(i)) && isFinite(n(i + 1)) ? toDip({ x: n(i), y: n(i + 1) }) : null);
  const where = (type, i, more) => {
    const a = at(i);
    return a && Object.assign({ type, x: a.x, y: a.y }, more);
  };
  switch (p[0]) {
    case 'M': return where('move', 1);
    case 'D': return where('down', 2, { button: n(1) });
    case 'U': return where('up', 2, { button: n(1) });
    case 'W': return where('wheel', 2, { delta: n(1) });
    case 'V': return p[1] ? { type: 'volume', kind: p[1], level: p[2] === undefined ? undefined : n(2) } : null;
    case 'C': return p[1] ? { type: 'cursorKind', kind: p[1] } : null;
    case 'K': return { type: 'typed' };
  }
  return null;
}

// Emits 'event' for everything the mouse does, and 'ready' whenever the helper has (again) started to listen.
class Mouse extends EventEmitter {
  constructor(helper, { toDip, pointer }) {
    super();
    Object.assign(this, { helper, toDip, pointer, at: null });
    let waiting = null, timer = null, sent = 0;
    const pass = (line) => {
      if (line === 'READY') return this.emit('ready');
      const ev = parseLine(line, toDip);
      if (!ev) return;
      if (ev.x !== undefined) this.at = { x: ev.x, y: ev.y };
      if (ev.type === 'move') this.poll(false);
      this.emit('event', ev);
    };
    const flush = () => {
      clearTimeout(timer);
      timer = null;
      if (!waiting) return;
      const line = waiting;
      waiting = null;
      sent = Date.now();
      pass(line);
    };
    // A mouse with 1000 Hz says far more than a screen can show: of several places only the last one counts, and nothing
    // overtakes a click.
    helper.on('lines', (lines) => {
      for (const line of lines) {
        if (line.startsWith('M ')) waiting = line;
        else {
          flush();
          pass(line);
        }
      }
      const due = sent + 6 - Date.now();
      if (!waiting) return;
      if (due <= 0) flush();
      else if (!timer) timer = setTimeout(flush, due);
    });
    helper.on('missing', (why) => {
      console.warn('[MeowCursor] No native helper, asking Electron for the pointer instead:', why);
      this.poll(true);
    });
    helper.on('gone', () => this.poll(true)); // until it is back
  }

  // Without a helper (Wayland, a build without it) only the place of the pointer is known, no clicks.
  poll(on) {
    if (!!this.timer === on) return;
    clearInterval(this.timer);
    this.timer = on
      ? setInterval(() => {
          const p = this.pointer();
          if (this.at && p.x === this.at.x && p.y === this.at.y) return;
          this.at = { x: p.x, y: p.y };
          this.emit('event', { type: 'move', x: p.x, y: p.y });
        }, 16)
      : null;
  }

  stop() {
    this.poll(false);
    this.helper.stop();
  }
}

module.exports = { Helper, Mouse, parseLine };
