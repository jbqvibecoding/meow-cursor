// What there is for the pets on the Dock: the same entries in the menu of a pet (a right click on it) and in the tray's.
const { dockTexts } = require('../shared/config');

// lend = what src/main/index.js gives: settings(), patch(change), play(what, index), open() = the page about the Dock.
// index = the pet that a treat is for; without one it is for anybody.
function thingsMenu(lend, index) {
  const s = lend.settings(), say = dockTexts(s.language, process.platform), { toys } = s.dock;
  const set = (change) => lend.patch({ dock: { toys: change } });
  const there = (kind) => ({ label: say(kind)[0], type: 'checkbox', checked: toys[kind].on, click: () => set({ [kind]: { on: !toys[kind].on } }) });
  return [
    { label: say('treat'), click: () => lend.play('treat', index) },
    { label: say('wand'), click: () => lend.play('wand') },
    {
      label: say('feed'),
      click: () => {
        if (!toys.bowl.on) set({ bowl: { on: true } });
        lend.play('feed');
      }
    },
    { type: 'separator' },
    { label: say('ball'), submenu: Object.entries(say('balls')).map(([kind, label]) => ({ label, type: 'radio', checked: toys.ball === kind, click: () => set({ ball: kind }) })) },
    there('bowl'),
    there('bed')
  ];
}

// The menu of one pet; of one of its things if there is no name.
function petMenu(lend, { index, name }) {
  const say = dockTexts(lend.settings().language, process.platform);
  return [
    ...(name ? [{ label: name, enabled: false }, { type: 'separator' }] : []),
    ...thingsMenu(lend, index),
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

module.exports = { thingsMenu, petMenu, beside };
