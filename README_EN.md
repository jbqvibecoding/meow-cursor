# MeowCursor 🐾

<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

Desktop pets, two kinds in one app. One **runs after your mouse pointer** and can take its place. The other **lives on your Dock** (on Windows, your taskbar), where it strolls, naps and plays with the icons. For Windows and macOS. Free, open source, never online.

<p align="center"><img src="docs/dock-en.webp" alt="A schnauzer, the Void Eater, a plush orange cat and a corgi live on the Dock, a fox stands on a window, and a black cat follows the pointer" width="860" /></p>
<p align="center"><sub>The desktop is an illustration. The pets and their things are what the app really draws.</sub></p>

## The pet on your pointer

- **It follows**: you move, it runs. When you stop it sits down, stretches, and after a while falls asleep.
- **It reacts**: it swats when you click, dangles when you drag, rolls when you scroll, and gets dizzy when you shake the mouse. Each of the 22 clay pets also has a trick of its own: the shiba pounces with airplane ears, the frog catches the pointer with its tongue.
- **It can replace the arrow** with the pet's own toy, a paw print or a small dot. Or keep your arrow and let the pet walk beside it.
- **It stays out of the way**: it fades while you type, leaves during games, films and presentations, and by default does not appear in screenshots and recordings.

`Alt + Shift + C` switches it on and off.

## The pets on your Dock or taskbar

- **Up to 5** stroll and nap along its top edge, pat the icons, sniff at them and hop over them.
- **Touch them**: move the pointer back and forth over one to stroke it. Hold it to pick it up; throw it and it tumbles before it lands.
- **They climb windows**: up to the top edge of one nearby. They ride along when it moves, and fall when it closes. You can also put them there.
- **They know each other**: they touch noses, wash and chase each other, quarrel, go for walks together, and sleep side by side. Or call them together: they hop in turn, sing, march in a line, or end up in a brawl.
- **Toys**: a feather on a string, a ball of yarn, a rubber ball, a tennis ball, a red dot, a clockwork mouse, catnip, treats. On some days a butterfly comes by and settles on somebody's head.
- **Furniture**: a bowl that is filled on time and a bed for the night. Drag them wherever you like.
- **Sounds**: they sit and sway while your computer plays music, and prick up their ears at a sudden ping.
- **Seasons**: snow in winter, petals in spring, fireflies on summer nights, leaves in autumn, fireworks at New Year. On solar terms and festivals one of them says so.
- **Reminders** (off by default): drink, get up, rest your eyes, or one of your own; only time at the computer counts. And when you are still there late at night, one of them sends you to bed.
- **Feed them files** (off by default): drop a file on a pet and it goes to the Recycle Bin or the Trash, where you can get it back. What matters, such as system folders or the whole desktop, it does not eat.

A right click on a pet opens its menu. `Alt + Shift + H` hides everything, and brings it back. The two kinds have separate switches, so you can have just one.

## 36 pets in 4 styles

Any of them can follow your pointer, and any of them can live on your Dock.

<p align="center"><img src="docs/pets-en.webp" alt="36 pets: 22 of clay, 6 of 3D plush, 7 from Dotkin, 1 schnauzer" width="860" /></p>

The clay pets come in 32 more colours ([see them](docs/preview-variants.png)), and you can add pictures or `.catcursor` files of your own.

<p align="center">
  <img src="docs/settings-pets-en.webp" alt="Settings: choose a pet" width="425" />
  <img src="docs/settings-dock-en.webp" alt="Settings: pets on the taskbar" width="425" />
</p>

## Download

Open [Actions](https://github.com/jbqvibecoding/meow-cursor/actions/workflows/ci.yml), choose the topmost run with a green tick, and take the file for your system from Artifacts at the bottom of the page. **You have to be signed in to GitHub.** Files are kept for 90 days.

| System | File | |
| --- | --- | --- |
| Windows 10 / 11 | `…-Windows-Setup.exe` | Recommended. One double click installs it; no administrator needed |
| | `…-Windows-Portable.exe` | Runs without being installed, but unpacks itself at every start, which takes about 10 seconds |
| macOS 13 or later | `…-macOS-arm64.dmg` | Apple chips (M1 and later) |
| | `…-macOS-x64.dmg` | Intel |
| Linux | `…-Linux-x86_64.AppImage` or `…-Linux-amd64.deb` | The pet on the pointer only, none on the Dock |

**Your system stops it the first time**, because there is no paid developer certificate:

- **Mac**: press Done, then open System Settings → Privacy & Security, scroll down and press Open Anyway.
- **Windows**: More info → Run anyway.

## What it costs your computer

Measured on real Windows and macOS desktops at GitHub, a few seconds for each line. 100% of the processor means **one core** is fully busy (Task Manager shows the average of all cores: divide by 4 on a computer with 4). The memory is the number you see in Task Manager and Activity Monitor.

| | Windows: processor | Memory | Mac (Intel): processor | Memory |
|---|---|---|---|---|
| Only the pet on the pointer, which keeps moving | 58% (drawing 48%) | 166 MB | 28% (drawing 5%) | 257 MB |
| Only the pet on the pointer, at rest | 36% (drawing 31%) | 161 MB | 12% (drawing 4%) | 208 MB |
| 1 on the Dock or taskbar | 45% (drawing 38%) | 179 MB | 17% (drawing 4%) | 224 MB |
| 3 | 58% (drawing 44%) | 177 MB | 38% (drawing 9%) | 292 MB |
| 5 | 62% (drawing 36%) | 184 MB | 56% (drawing 11%) | 286 MB |
| These 5 asleep | 20% (drawing 10%) | 183 MB | 21% (drawing 2%) | 235 MB |
| Hidden while something fills the screen | 1% (drawing 0%) | 176 MB | 4% (drawing 1%) | 220 MB |
| The settings window is open | 146% (drawing 121%) | 346 MB | 59% (drawing 36%) | 416 MB |

- **Both are virtual machines without a graphics card**, so the processor has to do the drawing: the part in brackets. On a computer with a graphics card, that card does most of it. How much is left there has not been measured.
- The Mac only manages about 30 pictures a second (the Windows machine about 60), and it cannot draw the 3D plush pets: similar clay ones took their place.
- A Mac with an Apple chip (a virtual M1) manages 60 pictures a second, plush pets included: 33% for the pet on the pointer while it keeps moving, 58% for 5 on the Dock, 19% while they sleep. Its memory has not been measured in the same way yet.
- The system itself puts all windows on the screen, and that is not in the table: while pets move it takes 2–18% more on the Windows machine and 7–12% more on the Mac.
- It does not take more and more. With 5 pets for 30 minutes, Windows went down from about 180 MB to 76 MB and stayed there; the Mac moved between 240 and 320 MB all the time, and its last ten minutes took as much on average as the first ten.

## Permissions and privacy

- **Never online**: no account, no statistics, no updates by itself. Every change to the code is checked for network requests.
- **A Mac needs no permission** to run it. One is optional: with Accessibility allowed, pets step exactly on your icons; without it the places of the icons are estimated.
- **Typing**: it only uses the fact that a key was pressed. Apart from the volume keys it neither looks at nor keeps which one.
- **Music**: it only looks whether something plays. It records nothing and does not know what it is.

Should the pointer ever be missing on Windows, double-click [`restore-cursor.bat`](restore-cursor.bat).

## Run it from source

You need Node.js 22.12 or later. On a Mac also `xcode-select --install`; on Linux `sudo apt install build-essential libx11-dev libxi-dev libxfixes-dev`.

```bash
git clone https://github.com/jbqvibecoding/meow-cursor.git
cd meow-cursor
npm install
npm run build:hook   # compiles this system's helper (mouse, windows, Dock)
npm start
```

To make a package: `npm run build:win`, `npm run build:mac` or `npm run build:linux`; it ends up in `dist/`. Tests: `npm test`. Push a tag that begins with `v`, such as `v3.0.0`, and GitHub tests and packs everything and publishes it as a release.

## Whose code this is

| Part | From | Licence |
| --- | --- | --- |
| The app, 22 clay pets, sounds | [Lergo55/meow-cursor](https://github.com/Lergo55/meow-cursor) | MIT |
| The schnauzer, how balls move, 3 barks | [awu5425/pet-cursor-win](https://github.com/awu5425/pet-cursor-win) | MIT |
| 6 plush pets | [erikpuw/puwpet](https://github.com/erikpuw/puwpet) | MIT |
| 7 Dotkin pets | [Abinanthan-CG/dotkin](https://github.com/Abinanthan-CG/dotkin) | Free to use, change and share, **never to be sold** |

This fork adds the life on the Dock and the taskbar, the layer that lets four kinds of pets live in one app, and what it knows about the desktop on both systems, also under the [MIT License](LICENSE).

Because of the Dotkin pets the packages made here **may not be sold**. For one without that restriction set `PACKS=mit` when you build: it leaves those 7 out and keeps the other 29. The full notices are in [NOTICE.txt](NOTICE.txt).

MeowCursor has nothing to do with Cat Cursor, DockCat, Boopden or PRRRT, and uses none of their code, pictures or sounds.
