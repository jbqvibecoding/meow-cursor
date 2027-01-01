// How long does the plush pets' shader take to compile here, and which part of it? (Only for finding that out.)
//   electron test/lab/run.js parts            every variant, one after the other
//   electron test/lab/run.js cache <folder> <seconds>   the whole shader in that profile, so many seconds after the start
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { app, BrowserWindow } = require('electron');
const [what, folder, delay = 0] = process.argv.slice(2).filter((a) => !a.startsWith('--') && !a.endsWith('run.js'));
if (process.env.SOFTWARE_GL) for (const [k, v] of [['use-gl', 'angle'], ['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader'], ['ignore-gpu-blocklist']]) app.commandLine.appendSwitch(k, v);
if (folder) app.setPath('userData', path.resolve(folder));
const begun = Date.now();

const text = fs.readFileSync(path.join(__dirname, '../../src/pets/puwpet-shader.js'), 'utf8');
const scope = {};
new Function('globalThis', text.replace(/typeof window !== 'undefined' \? window : globalThis/, 'globalThis'))(scope);
const { VERTEX, FRAGMENT } = scope.PLUSH_SHADER;

const swap = (s, a, b) => {
  if (!s.includes(a)) throw new Error('missing: ' + a);
  return s.replace(a, b);
};
// The text of a function: from its name to the next closing brace at the beginning of a line.
const within = (s, name, change) => {
  const m = new RegExp(`\\n\\w+ ${name}\\([^{]*\\{[^]*?\\n\\}`).exec(s);
  if (!m) throw new Error('no function ' + name);
  return s.slice(0, m.index) + change(m[0]) + s.slice(m.index + m[0].length);
};
const empty = (s, name, body) => within(s, name, (f) => f.slice(0, f.indexOf('{') + 1) + ` ${body} }`);
const loops = (f) => f.replace(/for \(int (\w+) = (\w+); /g, 'for (int $1 = $2 + zero; ');
const zero = (s, but = []) => {
  const kept = but.map((name) => {
    let all;
    s = within(s, name, (f) => ((all = f), `\n@${name}@`));
    return [name, all];
  });
  s = swap(loops(s), 'uniform int pass; ', 'uniform int zero;\nuniform int pass; ');
  for (const [name, f] of kept) s = s.replace(`\n@${name}@`, () => f);
  return s;
};
const only = (s, names) => {
  s = swap(s, 'uniform int pass; ', 'uniform int zero;\nuniform int pass; ');
  for (const name of names) s = within(s, name, loops);
  return s;
};
const bare = (s) => {
  for (const [name, body] of [['keyboard', 'return pixel;'], ['eyes', 'return pixel;'], ['snout_beads', 'return pixel;'], ['paint', 'return n * .5 + .5;'], ['ground_shadow', 'return 0.;']]) s = empty(s, name, body);
  s = within(s, 'pet', (f) => f.replace(/  if \(in_cat && all\([^]*\n  \}\n  return/, '  return'));
  return within(s, 'shade', (f) => f.replace(/  for \(int n = 0;[^]*\n  return pixel;/, '  return pixel;'));
};
const F = FRAGMENT, variants = {
  'as it is': F,
  'no loop can be unrolled': zero(F),
  'only the walk along the ray cannot be unrolled': only(F, ['body']),
  'everything but map cannot be unrolled': zero(F, ['core', 'map']),
  'everything but map and the walk cannot be unrolled': zero(F, ['core', 'map', 'body']),
  'without the keyboard': empty(F, 'keyboard', 'return pixel;'),
  'without the eyes': empty(F, 'eyes', 'return pixel;'),
  'without the paint': empty(F, 'paint', 'return n * .5 + .5;'),
  'without the shadow': empty(F, 'ground_shadow', 'return 0.;'),
  'without hair, hearts and signs': within(within(F, 'pet', (f) => f.replace(/  if \(in_cat && all\([^]*\n  \}\n  return/, '  return')), 'shade', (f) => f.replace(/  for \(int n = 0;[^]*\n  return pixel;/, '  return pixel;')),
  'the walk and the map alone': bare(F),
  'the walk and the map alone, not unrolled': zero(bare(F)),
  'a ball in place of the map': empty(F, 'map', 'return length(p - vec3(0, 0, 30)) - 20.;'),
  'nothing': empty(F, 'main', 'colour = texelFetch(Cat, ivec2(0), 0) + texelFetch(First, ivec2(0), 0) + float(pass);'),
  'as it is, again': F.replace('precision highp int;', 'precision highp int; ')
};

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } });
  await win.loadURL('data:text/html,<p>lab</p>');
  const ask = (code) => win.webContents.executeJavaScript(code);
  const compile = (fragment) => ask(`(async () => {
    const gl = window.gl = window.gl || document.createElement('canvas').getContext('webgl2');
    const later = gl.getExtension('KHR_parallel_shader_compile'), begun = performance.now(), program = gl.createProgram(), parts = [];
    for (const [type, text] of [[gl.VERTEX_SHADER, ${JSON.stringify(VERTEX)}], [gl.FRAGMENT_SHADER, ${JSON.stringify(fragment)}]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(program, s);
      parts.push(s);
    }
    gl.linkProgram(program);
    while (later && !gl.getProgramParameter(program, later.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 5));
    const ok = gl.getProgramParameter(program, gl.LINK_STATUS), took = performance.now() - begun;
    window.parts = parts;
    return { ok, took, why: ok ? '' : gl.getProgramInfoLog(program) + gl.getShaderInfoLog(parts[1]) };
  })()`);
  const say = (name, { ok, took, why }) => console.log(`${(took / 1000).toFixed(2).padStart(7)} s  ${name}${ok ? '' : '  FAILED ' + why.slice(0, 600)}`);
  console.log(await ask(`(() => { const gl = document.createElement('canvas').getContext('webgl2'), i = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(i.UNMASKED_RENDERER_WEBGL) + ', ' + navigator.hardwareConcurrency + ' cores'; })()`));
  if (what === 'cache') {
    await new Promise((r) => setTimeout(r, Number(delay) * 1000));
    say(`${((Date.now() - begun) / 1000).toFixed(1)} s after the start, in ${folder}`, await compile(F));
    await new Promise((r) => setTimeout(r, 3000));
  } else {
    for (const [name, fragment] of Object.entries(variants)) {
      say(name, await compile(fragment));
      if (process.env.HLSL && (name === 'as it is' || name === 'no loop can be unrolled')) {
        const made = await ask(`(() => { const e = gl.getExtension('WEBGL_debug_shaders'); return e ? e.getTranslatedShaderSource(window.parts[1]) : ''; })()`);
        const packed = zlib.gzipSync(made).toString('base64');
        for (let i = 0; i < packed.length; i += 4000) console.log(`@text ${name.replace(/ /g, '-')} ${packed.slice(i, i + 4000)}`);
      }
    }
  }
  process.stdout.write('', () => app.quit());
});
