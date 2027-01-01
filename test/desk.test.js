// Where pets can stand.
const test = require('node:test');
const assert = require('node:assert/strict');
const { floorsOf, iconsOf, bareScreen, floorBelow, cut } = require('../src/shared/deskModel');

const rect = (x, y, width, height, more) => ({ x, y, width, height, ...more });
const win = (id, x, y, width, height, solid = true) => rect(x, y, width, height, { id, solid });
const WINDOWS = { at: rect(0, 0, 1920, 1080), work: rect(0, 0, 1920, 1032), bar: rect(0, 1032, 1920, 48), edge: 'bottom', autohide: false, icons: [], exact: true, full: false };
const MAC = { at: rect(0, 0, 1440, 900), work: rect(0, 25, 1440, 805), bar: rect(320, 834, 800, 62), edge: 'bottom', autohide: false, icons: [], exact: false, full: false };
const short = (f) => `${f.kind}${f.win || ''} ${f.x0}-${f.x1} @${f.y}`;

test('a taskbar is one floor from side to side', () => {
  assert.deepEqual(floorsOf(WINDOWS, []).map(short), ['bar 0-1920 @1032']);
});

test('the Dock stands in the middle, with the bottom of the screen on both sides', () => {
  assert.deepEqual(floorsOf(MAC, []).map(short), ['bar 330-1110 @834', 'ground 0-320 @900', 'ground 1120-1440 @900']);
});

test('without a bar at the bottom they live on the bottom of the screen', () => {
  assert.deepEqual(floorsOf({ ...WINDOWS, autohide: true }, []).map(short), ['ground 0-1920 @1080']);
  assert.deepEqual(floorsOf({ ...MAC, edge: 'left', bar: rect(0, 100, 70, 600), work: rect(74, 25, 1366, 875) }, []).map(short), ['ground 74-1440 @900']);
  assert.deepEqual(floorsOf(bareScreen(rect(-800, 0, 800, 600)), []).map(short), ['ground -800-0 @600']);
});

test('windows are floors where nothing lies in front of their upper edge', () => {
  const back = win(1, 200, 400, 800, 400), front = win(2, 500, 300, 200, 300), high = win(3, 0, 20, 300, 300), low = win(4, 0, 1010, 400, 300);
  const on = (windows) => floorsOf(WINDOWS, windows, { tall: 60 }).filter((f) => f.kind === 'window').map(short);
  assert.deepEqual(on([back]), ['window1 206-994 @400']);
  assert.deepEqual(on([front, back]), ['window2 506-694 @300', 'window1 206-500 @400', 'window1 700-994 @400']);
  assert.deepEqual(on([back, front]), ['window1 206-994 @400', 'window2 506-694 @300'], 'one behind it covers nothing');
  assert.deepEqual(on([high]), [], 'no room above');
  assert.deepEqual(on([low]), [], 'right above the taskbar');
  assert.deepEqual(on([win(5, 400, 300, 300, 200, false), back]), ['window1 206-400 @400', 'window1 700-994 @400'], 'nobody stands on a menu, but it covers');
  assert.deepEqual(floorsOf(WINDOWS, [back], { climb: false }).length, 1);
});

test('only icons on the bar count, from left to right', () => {
  const icons = [rect(900, 1036, 44, 40), rect(100, 1036, 44, 40), rect(5000, 1036, 44, 40)];
  assert.deepEqual(iconsOf({ ...WINDOWS, icons }).map((i) => i.x), [100, 900]);
  assert.deepEqual(iconsOf({ ...WINDOWS, icons, autohide: true }), []);
});

test('something that falls lands on the first floor in its way', () => {
  const floors = floorsOf(WINDOWS, [win(1, 200, 400, 800, 400)]);
  assert.equal(floorBelow(floors, 500, 300, 2000).y, 400);
  assert.equal(floorBelow(floors, 100, 300, 2000).y, 1032);
  assert.equal(floorBelow(floors, 500, 401, 2000).y, 1032);
  assert.equal(floorBelow(floors, 500, 300, 390), null);
  assert.deepEqual(cut([[0, 10], [20, 30]], 5, 25), [[0, 5], [25, 30]]);
});
