// Now and then a pet reminds you of something: to drink, to get up, to look out of the window. Only time at the computer
// counts: whoever was away for five minutes has had a break, and everything starts anew.
const AWAY = 300; // seconds without mouse and keys
const ORDER = ['water', 'stand', 'eyes', 'own'];

class Reminders {
  // settings() = dock.reminders; idle() = seconds since the last key or movement; remind(what) says it, and returns false if
  // nobody could just now (then it is tried again)
  constructor({ settings, idle, remind }) {
    Object.assign(this, { settings, idle, remind });
    this.worked = {}; // what -> seconds at the computer since it was last said
  }
  // `seconds` have gone by.
  pass(seconds) {
    const all = this.settings();
    if (this.idle() >= AWAY) this.worked = {};
    else for (const what of ORDER) this.worked[what] = all[what].on ? (this.worked[what] || 0) + seconds : 0;
    // One at a time. The others wait for the next time.
    const due = ORDER.find((what) => all[what].on && this.worked[what] >= Math.max(1, all[what].every) * 60 && (what !== 'own' || all.own.text.trim()));
    if (due && this.remind(due) !== false) this.worked[due] = 0;
  }
}

module.exports = { Reminders };
