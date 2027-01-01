// Compiles the three pet engines that come from other repositories to WebAssembly, into src/pets/wasm/.
// The results are in the repository, so the app runs without this. You need it only after changing something in engines/.
//
//   npm run build:engines              all of them
//   npm run build:engines -- puwpet    only this one
//
// Needed: Rust with the wasm32-unknown-unknown target (schnauzer, puwpet); Python 3, clang++ and wasm-ld (dotkin).
const { execFileSync } = require('child_process');
const fs = require('fs');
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

const ENGINES = {
  dotkin: () =>
    run(process.platform === 'win32' ? 'python' : 'python3', [
      path.join('engines', 'dotkin', 'upstream', 'src', 'home', 'wasm', 'build.py'),
      path.join('engines', 'dotkin', 'bridge.cpp'),
      path.join(OUT, 'dotkin.wasm')
    ]),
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
