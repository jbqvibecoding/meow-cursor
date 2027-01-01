// Now and then a pet reminds you of something: to drink, to get up, to look out of the window. Only time at the computer
// counts: whoever was away for five minutes has had a break, and everything starts anew. That it is late is said at the time
// that is set for it, and then every half an hour until five in the morning, with or without a break.
const { within } = require('../shared/almanac');
const AWAY = 300; // seconds without mouse and keys
const ORDER = ['late', 'water', 'stand', 'eyes', 'own'];

class Reminders {
  // settings() = dock.reminders; idle() = seconds since the last key or movement; remind(what) says it, and returns false if
  // nobody could just now (then it is tried again); now() = what time it is
  constructor({ settings, idle, remind, now = () => new Date() }) {
    Object.assign(this, { settings, idle, remind, now });
    this.worked = {}; // what -> seconds at the computer since it was last said
  }
  // `seconds` have gone by.
  pass(seconds) {
    const all = this.settings(), away = this.idle() >= AWAY, late = within(all.late.at, '05:00', this.now());
    for (const what of ORDER) this.worked[what] = all[what].on && (!away || what === 'late') ? (this.worked[what] || 0) + seconds : 0;
    if (!late || !all.late.on) this.worked.late = Infinity; // the first time there is nothing to wait for
    if (away) return;
    // One at a time. The others wait for the next time.
    const due = ORDER.find((what) => all[what].on && this.worked[what] >= Math.max(1, all[what].every) * 60 && (what !== 'own' || all.own.text.trim()) && (what !== 'late' || late));
    if (due && this.remind(due) !== false) this.worked[due] = 0;
  }
}

module.exports = { Reminders };
