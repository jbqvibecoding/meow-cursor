// How the app is packed for each system. electron-builder finds this file by its name. (It must not end in .js: Windows would run
// that instead of the tool of the same name.)
//   PACKS=mit  leaves out what may not be sold, which is dotkin's animals. The app works the same with 29 pets.
const path = require('path');
const { execFileSync } = require('child_process');

const mit = process.env.PACKS === 'mit', tail = mit ? '-MIT' : '';
const helper = (file) => [{ from: 'native/bin', to: 'native/bin', filter: [file] }];
const named = (system) => 'MeowCursor-${version}' + tail + '-' + system + '.${ext}';

// Without a certificate the app still needs a seal of its own: on a Mac with Apple's chip a download without any is called
// damaged, and there is no button to open it all the same. This seal names nobody and costs nothing.
function seal({ electronPlatformName, appOutDir, packager }) {
  if (electronPlatformName !== 'darwin' || process.platform !== 'darwin') return;
  const bundle = path.join(appOutDir, `${packager.appInfo.productFilename}.app`);
  const sign = (...what) => execFileSync('codesign', ['--force', '--sign', '-', ...what], { stdio: 'inherit' });
  sign('--identifier', 'com.meowcursor.helper', path.join(bundle, 'Contents', 'Resources', 'native', 'bin', 'mac-hook'));
  sign('--deep', bundle);
}

module.exports = {
  appId: 'com.meowcursor.app',
  productName: 'MeowCursor',
  copyright: 'Copyright © 2026 MeowCursor contributors',
  directories: { output: 'dist', buildResources: 'build' },
  extraMetadata: { author: 'MeowCursor contributors' }, // the "company" in the properties of the program on Windows
  files: ['src/**/*', 'package.json', ...(mit ? ['!src/pets/dotkin.js', '!src/pets/wasm/dotkin.wasm'] : [])],
  extraResources: ['presets', 'NOTICE.txt'],
  afterPack: seal,
  publish: null,

  win: {
    icon: 'build/icon.ico',
    extraResources: helper('win-hook.exe'),
    target: [
      { target: 'nsis', arch: ['x64'] },
      { target: 'portable', arch: ['x64'] }
    ]
  },
  // One click, no questions, no administrator. What is to go when it is removed: build/installer.nsh
  nsis: { oneClick: true, perMachine: false, packElevateHelper: false, artifactName: named('Windows-Setup') },
  portable: { artifactName: named('Windows-Portable') },

  mac: {
    icon: 'build/icon.icns',
    category: 'public.app-category.utilities',
    identity: null, // see seal()
    hardenedRuntime: false,
    extraResources: helper('mac-hook'),
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    artifactName: named('macOS-${arch}')
  },

  linux: {
    icon: 'build/icons',
    category: 'Utility',
    maintainer: 'MeowCursor contributors <https://github.com/jbqvibecoding/meow-cursor>',
    description: 'A pet on your mouse pointer. Free, open source, offline.',
    extraResources: helper('linux-hook'),
    target: [
      { target: 'AppImage', arch: ['x64'] },
      { target: 'deb', arch: ['x64'] }
    ],
    artifactName: named('Linux-${arch}')
  }
};
