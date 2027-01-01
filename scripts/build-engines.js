// Compiles the three pet engines that come from other repositories to WebAssembly, into src/pets/wasm/.
// The results are in the repository, so the app runs without this. You need it only after changing something in engines/.
//
//   npm run build:engines              all of them
//   npm run build:engines -- puwpet    only this one
//
// Needed: Rust with the wasm32-unknown-unknown target (schnauzer, puwpet); Python 3, clang++ and wasm-ld (dotkin).
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'src', 'pets', 'wasm');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });

function rust(name) {
  const dir = path.join(ROOT, 'engines', name);
  run('cargo', ['build', '--release', '--target', 'wasm32-unknown-unknown'], {
    cwd: dir,
    env: { ...process.env, RUSTFLAGS: '-C target-feature=+simd128,+bulk-memory' }
  });
  fs.copyFileSync(path.join(dir, 'target', 'wasm32-unknown-unknown', 'release', `${name}.wasm`), path.join(OUT, `${name}.wasm`));
}

// dotkin's animals always cast a shadow on the ground, and have no switch for it. A pet that is carried or falls needs one,
// so one default in a copy of the sources becomes a variable. The sources in the repository stay as they came.
function dotkin() {
  const src = path.join(ROOT, 'engines', 'dotkin', 'upstream', 'src');
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'dotkin-src-'));
  try {
    fs.cpSync(src, copy, { recursive: true });
    const core = path.join(copy, 'creature_core.hpp');
    const was = fs.readFileSync(core, 'utf8');
    const now = was
      .replace('struct RenderOpts {', 'inline bool gShadows = true;\nstruct RenderOpts {')
      .replace('bool drawShadow = true;', 'bool drawShadow = gShadows;');
    if (now.length !== was.length + 'inline bool gShadows = true;\n'.length + 'gShadows'.length - 'true'.length) {
      throw new Error('dotkin/creature_core.hpp does not look as expected, the shadow switch cannot be put in');
    }
    fs.writeFileSync(core, now);
    run(
      process.platform === 'win32' ? 'python' : 'python3',
      [path.join(src, 'home', 'wasm', 'build.py'), path.join(ROOT, 'engines', 'dotkin', 'bridge.cpp'), path.join(OUT, 'dotkin.wasm')],
      { env: { ...process.env, DOTKIN_SRC: copy } }
    );
  } finally {
    fs.rmSync(copy, { recursive: true, force: true });
  }
}

const ENGINES = {
  dotkin,
  schnauzer: () => rust('schnauzer'),
  puwpet: () => rust('puwpet')
};

fs.mkdirSync(OUT, { recursive: true });
const wanted = process.argv.slice(2);
for (const name of wanted.length ? wanted : Object.keys(ENGINES)) {
  if (!ENGINES[name]) throw new Error(`No engine called ${name}. There are: ${Object.keys(ENGINES).join(', ')}`);
  console.log(`== ${name}`);
  ENGINES[name]();
  console.log(`   ${(fs.statSync(path.join(OUT, `${name}.wasm`)).size / 1024).toFixed(0)} KB`);
}
