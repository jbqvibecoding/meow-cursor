// What a user does on the real desktop of this computer.

// Starts a film that fills the screen. stop() ends it.
exports.film = () => {
  const p = require('child_process').spawn(process.execPath, [require('path').join(__dirname, 'film.js')], { stdio: ['pipe', 'pipe', 'ignore'] });
  p.stdout.resume();
  return { stop: () => p.kill() };
};

// A hand on the real mouse of this computer, for the scenes that use the real desktop. A movement is given to the system as
// a list of steps: [x, y, what, seconds to wait afterwards], x and y in its own pixels, what = '' | 'down' | 'up' (the left
// button) | 'down1' | 'up1' (the right one).
const { spawn } = require('child_process');

const WIN = `
$ErrorActionPreference = 'Stop'
Add-Type -Name M -Namespace H -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i); [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);'
[H.M]::SetProcessDPIAware() | Out-Null
$w = [H.M]::GetSystemMetrics(0); $h = [H.M]::GetSystemMetrics(1)
$flag = @{ 'down' = 2; 'up' = 4; 'down1' = 8; 'up1' = 16 }
[Console]::Out.WriteLine('done')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  foreach ($s in ($line | ConvertFrom-Json)) {
    [H.M]::mouse_event(0x8001, [Math]::Floor($s[0] * 65536 / $w) + 1, [Math]::Floor($s[1] * 65536 / $h) + 1, 0, 0)
    if ($s[2]) { [H.M]::mouse_event($flag[$s[2]], 0, 0, 0, 0) }
    Start-Sleep -Milliseconds ([int]($s[3] * 1000))
  }
  [Console]::Out.WriteLine('done')
}`;
const MAC = `
ObjC.import('CoreGraphics'); ObjC.import('Foundation');
var input = $.NSFileHandle.fileHandleWithStandardInput, output = $.NSFileHandle.fileHandleWithStandardOutput;
var say = function (s) { output.writeData($(s + '\\n').dataUsingEncoding(4)); };
var held = '', rest = '';
var KIND = { down: $.kCGEventLeftMouseDown, up: $.kCGEventLeftMouseUp, down1: $.kCGEventRightMouseDown, up1: $.kCGEventRightMouseUp };
var step = function (s) {
  var right = /1$/.test(s[2] || held), kind = s[2] ? KIND[s[2]] : held === 'down' ? $.kCGEventLeftMouseDragged : held ? $.kCGEventRightMouseDragged : $.kCGEventMouseMoved;
  if (s[2]) held = /^down/.test(s[2]) ? s[2] : '';
  $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, kind, { x: s[0], y: s[1] }, right ? $.kCGMouseButtonRight : $.kCGMouseButtonLeft));
  $.NSThread.sleepForTimeInterval(s[3]);
};
say('done');
for (;;) {
  var data = input.availableData;
  if (!data.length) break;
  rest += ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, 4));
  for (var end; (end = rest.indexOf('\\n')) >= 0; say('done')) {
    var line = rest.slice(0, end);
    rest = rest.slice(end + 1);
    JSON.parse(line).forEach(step);
  }
}`;

// Resolves with the hand when it can move. move(steps) resolves when they are done.
exports.hand = async () => {
  const p =
    process.platform === 'win32'
      ? spawn('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(WIN, 'utf16le').toString('base64')])
      : spawn('osascript', ['-l', 'JavaScript', '-e', MAC]);
  let said = '', waiting = [], over = null;
  const end = (why) => {
    over = new Error(`the hand: ${why} ${said}`);
    for (const w of waiting.splice(0)) w.reject(over);
  };
  const done = () => new Promise((resolve, reject) => (over ? reject(over) : waiting.push({ resolve, reject })));
  p.stderr.on('data', (d) => (said += d));
  p.stdout.on('data', (d) => {
    for (const line of String(d).split('\n')) if (line.trim() === 'done' && waiting.length) waiting.shift().resolve();
  });
  p.on('error', (e) => end(e.message));
  p.on('exit', (code) => end(`has ended (${code})`));
  await done();
  return {
    move(steps) {
      p.stdin.write(JSON.stringify(steps) + '\n');
      return done();
    },
    stop: () => p.stdin.end()
  };
};

// From one place to another in so many steps.
exports.line = (from, to, seconds) => {
  const n = Math.max(2, Math.round(seconds * 50));
  return Array.from({ length: n }, (_, i) => [Math.round(from[0] + ((to[0] - from[0]) * (i + 1)) / n), Math.round(from[1] + ((to[1] - from[1]) * (i + 1)) / n), '', seconds / n]);
};
