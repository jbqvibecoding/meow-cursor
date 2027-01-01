// Where on a screen pets can stand: the top of the Dock or the taskbar, the bottom of the screen where there is none, and
// the top edges of windows as far as one sees them. Made from what the helper tells (native/*-desk.*), all places in the
// coordinates of all screens.
(function (globalScope) {
  const SHORTEST = 70; // a ledge shorter than this is no place to stand
  const right = (r) => r.x + r.width, bottom = (r) => r.y + r.height;

  // What is left of some stretches [from, to] when another one lies on top of them.
  function cut(stretches, from, to) {
    return stretches.flatMap(([a, b]) => (to <= a || from >= b ? [[a, b]] : [[a, from], [to, b]].filter(([c, d]) => d - c > 0)));
  }

  // The bar along the bottom that one can stand on, or null: not when it hides itself or sits at another edge.
  function bottomBar(screen) {
    return screen.bar && screen.edge === 'bottom' && !screen.autohide ? screen.bar : null;
  }

  // Is there room for a pet so tall on the upper edge of this window?
  function hasRoom(screen, w, tall) {
    const all = screen.work || screen.at;
    return w.solid && w.y - tall >= all.y && w.y <= bottom(all) - 40;
  }

  // The edges of windows from front to back. win0 = where the window was then.
  function ledges(screen, windows, tall) {
    const { at } = screen, found = [];
    windows.forEach((w, i) => {
      const y = w.y;
      if (!hasRoom(screen, w, tall)) return;
      let free = [[Math.max(w.x, at.x) + 6, Math.min(right(w), right(at)) - 6]];
      for (const front of windows.slice(0, i)) if (front.y <= y + 1 && bottom(front) > y - 2) free = cut(free, front.x, right(front));
      for (const [x0, x1] of free) if (x1 - x0 >= SHORTEST) found.push({ kind: 'window', win: w.id, x0, x1, y, win0: { x: w.x, y } });
    });
    return found;
  }

  // All floors, the one they live on first: { kind: 'bar' | 'ground' | 'window', x0, x1, y, win }
  // options: tall (see above), climb = windows count too
  function floorsOf(screen, windows, { tall = 60, climb = true } = {}) {
    const { at } = screen, bar = bottomBar(screen), floors = [], ground = bottom(at);
    if (bar) {
      const round = right(at) - right(bar) > 2 ? 10 : 0; // the Dock of macOS has round corners
      floors.push({ kind: 'bar', x0: Math.max(at.x, bar.x) + round, x1: Math.min(right(at), right(bar)) - round, y: bar.y });
      for (const [x0, x1] of cut([[at.x, right(at)]], bar.x, right(bar))) if (x1 - x0 >= SHORTEST) floors.push({ kind: 'ground', x0, x1, y: ground });
    } else {
      const side = screen.work || at; // next to a Dock on the left or right
      floors.push({ kind: 'ground', x0: Math.max(at.x, side.x), x1: Math.min(right(at), right(side)), y: ground });
    }
    return climb ? floors.concat(ledges(screen, windows, tall)) : floors;
  }

  // A screen nobody has told anything about yet.
  function bareScreen(at) {
    return { at, work: at, bar: null, edge: 'bottom', autohide: false, icons: [], exact: false, full: false };
  }

  // The icons one can reach from the top of the bar, from left to right.
  function iconsOf(screen) {
    const bar = bottomBar(screen);
    if (!bar) return [];
    return screen.icons.filter((i) => i.x + i.width / 2 > bar.x && i.x + i.width / 2 < right(bar) && i.width < bar.width / 2).sort((a, b) => a.x - b.x);
  }

  // The floor something falls onto that was at y0 and would be at y1 now; the highest one.
  function floorBelow(floors, x, y0, y1) {
    let best = null;
    for (const f of floors) if (x >= f.x0 - 6 && x <= f.x1 + 6 && f.y >= y0 - 0.5 && f.y <= y1 && (!best || f.y < best.y)) best = f;
    return best;
  }

  const api = { floorsOf, ledges, hasRoom, iconsOf, bareScreen, bottomBar, floorBelow, cut };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalScope.DeskModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
