// Cross-platform native input/cursor helper builder for Windows, macOS, and Linux.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..');
const binDir = path.join(projectRoot, 'native', 'bin');
fs.mkdirSync(binDir, { recursive: true });

const platform = process.platform;

if (platform === 'win32') {
  const psScript = path.join(__dirname, 'build-hook.ps1');
  execFileSync('powershell', ['-ExecutionPolicy', 'Bypass', '-File', psScript], {
    stdio: 'inherit'
  });
} else if (platform === 'darwin') {
  const src = ['mac-hook.m', 'mac-desk.m'].map((f) => path.join(projectRoot, 'native', f));
  const out = path.join(binDir, 'mac-hook');
  const frameworks = ['Cocoa', 'CoreGraphics', 'ApplicationServices', 'CoreAudio', 'AudioToolbox'].flatMap((f) => ['-framework', f]);
  const compile = (to, ...arch) =>
    execFileSync('clang', ['-O2', '-Wall', '-fobjc-arc', ...arch, '-mmacosx-version-min=13.0', ...src, '-o', to, ...frameworks], { stdio: 'inherit' });

  // One program for both kinds of Mac; only for this one if the tools cannot build the other.
  let both = process.env.MEOW_MAC_UNIVERSAL !== '0';
  if (both) {
    try {
      const parts = ['arm64', 'x86_64'].map((arch) => {
        compile(`${out}.${arch}`, '-arch', arch);
        return `${out}.${arch}`;
      });
      execFileSync('lipo', ['-create', ...parts, '-output', out], { stdio: 'inherit' });
      for (const p of parts) fs.unlinkSync(p);
    } catch (err) {
      console.warn('[build-hook] Universal build failed, falling back to native host arch:', err.message);
      both = false;
    }
  }
  if (!both) compile(out);
  fs.chmodSync(out, 0o755);
  console.log(`Built ${both ? 'universal ' : ''}macOS native helper:`, out);
} else if (platform === 'linux') {
  const src = path.join(projectRoot, 'native', 'linux-hook.c');
  const out = path.join(binDir, 'linux-hook');
  execFileSync('gcc', ['-O2', '-Wall', '-Wextra', src, '-o', out, '-lX11', '-lXi', '-lXfixes'], {
    stdio: 'inherit'
  });
  fs.chmodSync(out, 0o755);
  console.log('Built Linux native hook helper:', out);
} else {
  console.warn(`[build-hook] Unsupported platform "${platform}" — runtime will use Electron cursor polling fallback.`);
}
