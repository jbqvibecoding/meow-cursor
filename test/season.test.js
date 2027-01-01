// The time of the year: which day is special, and what one sees of it near the Dock.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, sound, MAC, rect } = require('./dock-world');
const almanac = require('../src/shared/almanac');
const { I18N } = require('../src/shared/config');

const day = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

test('the solar terms begin when the calendar says so', () => {
  // The moments in which the sun passes, in Beijing time, from the tables of the observatories.
  const terms = { 0: '2026-03-20T22:46', 1: '2026-04-05T02:40', 6: '2026-06-21T16:25', 9: '2026-08-07T19:43', 12: '2026-09-23T08:05', 18: '2026-12-22T04:50', 21: '2026-02-04T04:02', 23: '2026-03-05T21:59' };
  for (const [term, at] of Object.entries(terms)) {
    const moment = new Date(`${at}:00+08:00`).getTime(), sun = (ms) => almanac.sunAt(new Date(ms));
    const off = ((sun(moment) - term * 15 + 540) % 360) - 180;
    assert.ok(Math.abs(off) < 0.02, `term ${term}: the sun is ${off.toFixed(3)}° away`);
  }
  let found = 0;
  for (let i = 0; i < 365; i++) if (almanac.termOn(day(2026, 1, 1 + i)) >= 0) found++;
  assert.equal(found, 24);
});

test('festivals of both calendars', () => {
  const on = (y, m, d) => almanac.festivalOn(day(y, m, d));
  assert.deepEqual([on(2026, 12, 31), on(2027, 1, 1), on(2026, 12, 25), on(2026, 12, 26)], ['newYearEve', 'newYear', 'christmas', null]);
  // New year's day of the Chinese calendar, as it was announced; 2027 and 2030 are the ones ICU gets wrong.
  for (const [y, m, d] of [[2026, 2, 17], [2027, 2, 6], [2028, 1, 26], [2029, 2, 13], [2030, 2, 3], [2031, 1, 23]]) {
    const first = day(y, m, d), next = (n) => almanac.festivalOn(new Date(y, m - 1, d + n, 12));
    assert.deepEqual([next(-2), next(-1), almanac.festivalOn(first), next(1), next(14)], [null, 'springEve', 'springFestival', null, 'lanterns'], String(y));
  }
  assert.deepEqual([on(2026, 9, 25), on(2026, 6, 19), on(2027, 9, 15)], ['midAutumn', 'dragonBoat', 'midAutumn']);
});

test('on such a day they have something to say, in both languages', () => {
  for (const language of ['zh', 'en']) {
    const { days } = I18N[language].dock;
    assert.equal(days.terms.length, 24);
    assert.match(almanac.greetingOn(day(2026, 6, 21), days), /夏至|Summer solstice/);
    assert.match(almanac.greetingOn(day(2027, 2, 6), days), /过年好|Lunar New Year/);
    assert.equal(almanac.greetingOn(day(2026, 6, 23), days), '');
    for (let i = 0; i < 800; i++) {
      const at = day(2026, 1, 1 + i), festival = almanac.festivalOn(at);
      assert.ok(!festival || days[festival], festival);
    }
  }
});

test('what flies through the air', () => {
  const at = (...a) => almanac.weatherAt(day(...a));
  assert.deepEqual([at(2026, 1, 10), at(2026, 3, 28), at(2026, 10, 20), at(2026, 7, 10, 22), at(2026, 7, 10, 12), at(2026, 9, 10)], ['snow', 'petals', 'leaves', 'fireflies', null, null]);
  const sky = (...a) => almanac.fireworksAt(day(...a));
  assert.deepEqual([sky(2026, 12, 31, 12), sky(2026, 12, 31, 20), sky(2027, 1, 1, 0, 5), sky(2027, 1, 1, 0, 40), sky(2027, 1, 1, 9), sky(2027, 2, 5, 23), sky(2027, 1, 20, 23)], [0, 0.3, 1, 0.3, 0, 0.3, 0]);
  const scarf = (...a) => almanac.scarfOn(day(...a));
  assert.deepEqual([scarf(2026, 12, 25), scarf(2027, 1, 2), scarf(2027, 1, 10), scarf(2027, 2, 5), scarf(2027, 2, 15), scarf(2026, 7, 1)], [true, true, false, true, true, false]);
});

const quick = { friends: false, music: false, climb: false };
async function at(date, ids, dock) {
  const w = await world(ids, { dock: { ...quick, ...dock } }), season = w.part('Season');
  w.now = () => date;
  season.look = 0;
  w.run(3);
  w.pointerTo(700, 300);
  season.next = 0;
  return { w, season };
}

test('snow stays lying on the Dock, pets tread it down, and it melts', async () => {
  const { w, season } = await at(day(2026, 12, 22), ['puwpet:orange', 'corgi']), [cat] = w.residents;
  cat.mind.begin(cat.mind.rest(1e9), 'rest');
  cat.pet.nap = () => {};
  w.run(6);
  assert.ok(season.flakes.length > 20 && w.patience() <= 1 / 30);
  w.until(() => !season.shower, 90, 'it stops');
  w.run(8);
  const { h } = season.drift, most = Math.max(...h);
  assert.ok(most > 5 && most < 12, `${most} px high`);
  const under = h[Math.round((cat.x - season.drift.x0) / 5)], f = w.floors[0];
  assert.ok(under < 3, `and ${under} under its feet`);
  assert.ok(h[0] < 1.5 && h[h.length - 1] < 1.5, 'nothing hangs over the ends');
  assert.ok(h.filter((v) => v > 2).length > h.length * 0.6, 'nearly everywhere');
  assert.ok(season.bounds().some((b) => b.left < f.x0 && b.top < f.y - most), 'and it is wiped');
  w.run(60 * 12, null, 1 / 20);
  assert.ok(!season.drift || Math.max(...season.drift.h) < most * 0.4);
  // A Dock of another size has none.
  season.next = 0;
  w.pointerTo(720, 300);
  w.run(40);
  assert.ok(season.drift);
  w.hear({ kind: 'screen', screen: { ...MAC, bar: rect(400, 834, 600, 62) } });
  w.run(0.1);
  assert.ok(!season.drift || season.drift.x0 === w.floors[0].x0);
  w.free();
});

test('they play with leaves and blossoms', async () => {
  const { w, season } = await at(day(2026, 10, 20), ['puwpet:orange', 'dotkin:fox']);
  w.until(() => season.flakes.filter((f) => f.lies).length > 6, 60, 'leaves lie about');
  assert.ok(season.flakes.every((f) => f.kind === 'leaves'));
  for (const r of w.residents) {
    const f = season.flakes.filter((o) => o.lies && Math.abs(o.x - r.x) > 60).pop(); // the oldest fade when there are too many
    f.life = 99;
    r.mind.begin(season.pounce(r.mind, f), 'pounce');
    w.until(() => !f.lies, 15, 'it leaps on the leaf');
    assert.ok(f.vy < -100, 'which flies off');
    w.until(() => f.lies, 15, 'and comes down again');
  }
  w.run(150, () => sound(w), 1 / 30);
  assert.ok(season.flakes.filter((f) => f.lies).length <= 18, 'not a heap of them');
  w.free();
});

test('fireworks at the new year, and everybody looks up', async () => {
  const { w, season } = await at(day(2027, 1, 1, 0, 3), ['puwpet:orange', 'dotkin:dog', 'schnauzer:schnauzer']);
  let most = 0, looked = false;
  w.run(40, () => {
    sound(w);
    most = Math.max(most, season.sparks.length);
    looked = looked || w.residents.some((r) => r.mind.doing === 'marvel' && r.nod < -0.05);
    for (const b of season.bounds()) assert.ok(b.top > 0 && b.right > b.left);
  });
  assert.ok(most > 40 && looked, `${most} sparks`);
  w.free();
});

test('a scarf for those who can wear one, unless they have something else on', async () => {
  const { w } = await at(day(2026, 12, 25), ['dotkin:fox', 'tabby']), [fox, tabby] = w.residents;
  assert.equal(fox.pet.style.wears.neck, 'scarf');
  assert.ok(!(tabby.pet.style.wears || {}).neck);
  w.settle({ pets: [{ id: 'dotkin:fox', presetId: null, wears: { neck: 'bell' } }] });
  w.run(2);
  assert.equal(w.residents[0].pet.style.wears.neck, 'bell');
  w.now = () => day(2027, 1, 20);
  w.settle({ pets: [{ id: 'dotkin:fox', presetId: null, wears: null }] });
  w.run(25);
  assert.ok(!(w.residents[0].pet.style.wears || {}).neck, 'and off it goes');
  w.free();
});

test('nothing of it when one does not want it, in a quiet hour, or when nobody is there', async () => {
  for (const how of ['off', 'quiet', 'away', 'hidden']) {
    const { w, season } = await at(day(2026, 12, 31, 23), ['dotkin:fox'], { season: how !== 'off' });
    season.volley = 0;
    if (how === 'quiet') w.event({ type: 'quiet', on: true });
    if (how === 'away') w.pointer.idle = 1000;
    if (how === 'hidden') w.event({ type: 'hidden', on: true });
    w.run(30);
    assert.deepEqual([season.flakes.length, season.sparks.length, season.rockets.length, season.drift], [0, 0, 0, null], how);
    if (how === 'off') assert.ok(!(w.residents[0].pet.style.wears || {}).neck);
    w.free();
  }
  // Switching it on shows what it does.
  const { w, season } = await at(day(2026, 12, 22), ['corgi'], { season: false });
  w.settle({ season: true });
  w.run(3);
  assert.ok(season.flakes.length > 5);
  w.free();
});
