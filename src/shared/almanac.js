// What day it is: the 24 solar terms by the place of the sun, festivals, and what flies through the air at that time of the
// year; and whether it is time for something. The main process asks it what the pets may say (src/main/index.js), the Dock
// what there is to see (src/dock/season.js).
(function (globalScope) {
  const DAY = 864e5, RAD = Math.PI / 180;

  // '22:30' as minutes of the day
  const minutes = (text) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(text || '');
    return m ? (Number(m[1]) % 24) * 60 + Number(m[2]) : null;
  };
  // Is it now between these two times, over midnight too?
  function within(from, to, now) {
    const a = minutes(from), b = minutes(to), n = now.getHours() * 60 + now.getMinutes();
    if (a == null || b == null || a === b) return false;
    return a < b ? n >= a && n < b : n >= a || n < b;
  }

  // Where the sun stands, in degrees from the spring equinox. Right to about a hundredth of a degree, a quarter of an hour.
  function sunAt(date) {
    const n = date.getTime() / DAY - 10957.5; // days since noon (UTC) on 1 January 2000
    const g = (357.528 + 0.9856003 * n) * RAD, l = 280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g);
    return ((l % 360) + 360) % 360;
  }
  const midnight = (date, later = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + later);

  // The solar term that begins today, from 0 = 春分, the spring equinox, to 23 = 惊蛰; or -1.
  function termOn(date) {
    const [now, then] = [0, 1].map((later) => Math.floor(sunAt(midnight(date, later)) / 15));
    return now === then ? -1 : then;
  }

  // Month and day in the Chinese calendar, such as '8-15'. (A leap month reads '6bis': it has no festivals.) In two years the
  // new moon that begins the year comes within minutes of midnight in Beijing, and ICU, which knows the calendar, puts it on
  // the wrong day.
  const FIRST = { 2027: 6, 2030: 3 }; // of February
  let moon = null;
  function lunar(date) {
    const first = FIRST[date.getFullYear()], day = first && Math.round((midnight(date) - new Date(date.getFullYear(), 1, first)) / DAY) + 1;
    if (day >= 0 && day <= 29) return day ? `1-${day}` : '12-30';
    moon = moon || new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' });
    const part = Object.fromEntries(moon.formatToParts(date).map((p) => [p.type, p.value]));
    return `${part.month}-${part.day}`;
  }
  const BY_SUN = { '1-1': 'newYear', '12-25': 'christmas', '12-31': 'newYearEve' };
  const BY_MOON = { '1-1': 'springFestival', '1-15': 'lanterns', '5-5': 'dragonBoat', '7-7': 'qixi', '8-15': 'midAutumn' };
  function festivalOn(date) {
    if (lunar(midnight(date, 1)) === '1-1') return 'springEve';
    return BY_MOON[lunar(date)] || BY_SUN[`${date.getMonth() + 1}-${date.getDate()}`] || null;
  }

  // What the pets say today, if anything. texts = `days` of the Dock texts in config.js
  function greetingOn(date, texts) {
    return texts[festivalOn(date)] || texts.terms[termOn(date)] || '';
  }

  function weatherAt(date) {
    const sun = sunAt(date), hour = date.getHours();
    if (sun >= 240 && sun < 330) return 'snow';
    if (sun >= 345 || sun < 45) return 'petals';
    if (sun >= 180 && sun < 240) return 'leaves';
    return sun >= 60 && sun < 165 && (hour >= 19 || hour < 5) ? 'fireflies' : null;
  }

  // How busy the sky is, 0..1: fireworks on the eve and on the evening of a new year, and most of all at midnight.
  function fireworksAt(date) {
    const today = festivalOn(date), hour = date.getHours() + date.getMinutes() / 60;
    if ((today === 'newYear' || today === 'springFestival') && hour < 1) return hour < 0.2 ? 1 : 0.3;
    return hour >= 18 && ['newYearEve', 'newYear', 'springEve', 'springFestival', 'lanterns'].includes(today) ? 0.3 : 0;
  }

  // Around both new years there are scarves.
  function scarfOn(date) {
    const month = date.getMonth(), day = date.getDate(), [m, d] = lunar(date).split('-');
    return (month === 11 && day >= 20) || (month === 0 && day <= 3) || (m === '1' && d <= 15) || festivalOn(date) === 'springEve';
  }

  const api = { minutes, within, sunAt, termOn, lunar, festivalOn, greetingOn, weatherAt, fireworksAt, scarfOn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalScope.Almanac = api;
})(typeof window !== 'undefined' ? window : globalThis);
