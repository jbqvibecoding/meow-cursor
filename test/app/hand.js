// A hand on the real mouse of this computer, for the scenes that use the real desktop. The whole movement is given to the
// system in one go, as a list of steps: [x, y, 'down' | 'up' | '', seconds to wait afterwards], x and y in its own pixels.
const { spawn } = require('child_process');

const WIN = `
Add-Type -Name M -Namespace H -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);'
[H.M]::SetProcessDPIAware() | Out-Null
'READY'
foreach ($s in ($env:STEPS | ConvertFrom-Json)) {
  [H.M]::SetCursorPos($s[0], $s[1]) | Out-Null
  [H.M]::mouse_event(1, 0, 0, 0, 0)
  if ($s[2] -eq 'down') { [H.M]::mouse_event(2, 0, 0, 0, 0) }
  if ($s[2] -eq 'up') { [H.M]::mouse_event(4, 0, 0, 0, 0) }
  Start-Sleep -Milliseconds ([int]($s[3] * 1000))
}`;
const MAC = `
ObjC.import('CoreGraphics'); ObjC.import('Foundation');
var steps = JSON.parse(ObjC.unwrap($.NSProcessInfo.processInfo.environment.objectForKey('STEPS'))), held = false;
steps.forEach(function (s) {
  var kind = s[2] === 'down' ? $.kCGEventLeftMouseDown : s[2] === 'up' ? $.kCGEventLeftMouseUp : held ? $.kCGEventLeftMouseDragged : $.kCGEventMouseMoved;
  if (s[2]) held = s[2] === 'down';
  var e = $.CGEventCreateMouseEvent(null, kind, { x: s[0], y: s[1] }, $.kCGMouseButtonLeft);
  $.CGEventPost($.kCGHIDEventTap, e);
  $.NSThread.sleepForTimeInterval(s[3]);
});`;

// Resolves when the hand is done.
exports.move = (steps) =>
  new Promise((resolve, reject) => {
    const env = { ...process.env, STEPS: JSON.stringify(steps) };
    const p =
      process.platform === 'win32'
        ? spawn('powershell', ['-NoProfile', '-Command', WIN], { env })
        : spawn('osascript', ['-l', 'JavaScript', '-e', MAC], { env });
    let said = '';
    p.stderr.on('data', (d) => (said += d));
    p.on('error', reject);
    p.on('exit', (code) => (code ? reject(new Error(`the hand: ${said || code}`)) : resolve()));
  });

// From one place to another in so many steps.
exports.line = (from, to, seconds) => {
  const n = Math.max(2, Math.round(seconds * 50));
  return Array.from({ length: n }, (_, i) => [Math.round(from[0] + ((to[0] - from[0]) * (i + 1)) / n), Math.round(from[1] + ((to[1] - from[1]) * (i + 1)) / n), '', seconds / n]);
};
