// What there is for the pets on the Dock: the same entries in the menu of a pet (a right click on it) and in the tray's.
const { dockTexts } = require('../shared/config');

// lend = what src/main/index.js gives: settings(), patch(change), play(what, index), open() = the page about the Dock,
// quiet(minutes), quietUntil() = a time or 0, hide(). index = the pet that a treat is for; without one it is for anybody.
function thingsMenu(lend, index) {
  const s = lend.settings(), say = dockTexts(s.language, process.platform), { toys } = s.dock;
  const set = (change) => lend.patch({ dock: { toys: change } });
  const there = (kind) => ({ label: say(kind)[0], type: 'checkbox', checked: toys[kind].on, click: () => set({ [kind]: { on: !toys[kind].on } }) });
  return [
    { label: say('treat'), click: () => lend.play('treat', index) },
    { label: say('herb'), click: () => lend.play('herb', index) },
    {
      label: say('feed'),
      click: () => {
        if (!toys.bowl.on) set({ bowl: { on: true } });
        lend.play('feed', index);
      }
    },
    { label: say('play'), submenu: Object.entries(say('plays')).map(([what, label]) => ({ label, click: () => lend.play(what, index) })) },
    { label: say('party'), enabled: s.dock.pets.length > 1, click: () => lend.play('party', index) },
    { type: 'separator' },
    { label: say('ball'), submenu: Object.entries(say('balls')).map(([kind, label]) => ({ label, type: 'radio', checked: toys.ball === kind, click: () => set({ ball: kind }) })) },
    there('bowl'),
    there('bed')
  ];
}

// For a while: nobody makes a sound, or nobody is to be seen.
function peaceMenu(lend) {
  const s = lend.settings(), say = dockTexts(s.language, process.platform), until = lend.quietUntil();
  const time = new Date(until), two = (n) => String(n).padStart(2, '0');
  return [
    { label: until ? say('quietTill', { time: `${time.getHours()}:${two(time.getMinutes())}` }) : say('quiet'), type: 'checkbox', checked: !!until, click: () => lend.quiet(until ? 0 : 60) },
    { label: `${say(lend.hidden() ? 'show' : 'hide')}  (${s.hideHotkey})`, click: () => lend.hide(!lend.hidden()) }
  ];
}

// The menu of one pet; of one of its things if there is no name.
function petMenu(lend, { index, name }) {
  const say = dockTexts(lend.settings().language, process.platform);
  return [
    ...(name ? [{ label: name, enabled: false }, { type: 'separator' }] : []),
    ...thingsMenu(lend, index),
    { type: 'separator' },
    ...peaceMenu(lend),
    { type: 'separator' },
    { label: say('menuChange'), click: () => lend.open(index) }
  ];
}

// Where it opens: beside the pet, which is drawn in front of everything and would cover it. Its size is not known before.
const WIDE = 230;
const beside = (rect, bounds) => {
  const right = rect.x + rect.width;
  return { x: right + WIDE < bounds.x + bounds.width ? right + 4 : rect.x - WIDE, y: rect.y };
};

module.exports = { thingsMenu, peaceMenu, petMenu, beside };
