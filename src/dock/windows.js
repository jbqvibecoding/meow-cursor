// Windows as places to be: a pet may climb up to one that is near, and after a while it comes down again. One that somebody
// has put there stays. (That it moves along with the window, ducks when another one covers it and falls when it is closed is
// the business of world.js and resident.js.)
(function (globalScope) {
  const { clamp } = globalScope.Pets;

  class Windows {
    constructor(world) {
      this.world = world;
    }
    whims(mind) {
      const w = this.world, b = mind.body, zest = w.zest;
      if (!w.settings.climb) return [];
      if (b.floor.kind === 'window') return [['down', b.put ? 0.05 : 0.5 * zest, () => this.down(mind)]];
      const up = this.near(b);
      return up ? [['climb', 0.5 * zest * mind.energy * mind.keen, () => this.climb(mind, up)]] : [];
    }
    // An edge it can reach from its floor.
    near(b) {
      const w = this.world, s = w.scale, f = b.floor;
      return w.floors.find((u) => u.kind === 'window' && f.y - u.y > 30 * s && f.y - u.y < 230 * s && Math.min(u.x1, f.x1) - Math.max(u.x0, f.x0) > 50 * s && Math.max(u.x0 - b.x, b.x - u.x1, 0) < 500 * s);
    }
    *climb(mind, up) {
      const w = this.world, b = mind.body, s = w.scale, f = b.floor;
      const x0 = Math.max(up.x0, f.x0) + b.half, x1 = Math.min(up.x1, f.x1) - b.half;
      yield* mind.go(clamp(b.x, x0, x1));
      // It looks up, ducks, and there it goes, if the window is still there.
      yield* mind.wait(0.5);
      const now = w.floors.find((u) => u.win === up.win && u.y === up.y && b.x > u.x0 && b.x < u.x1);
      if (!now || b.mode !== 'floor') return;
      b.squashV += 4;
      yield* mind.wait(0.2);
      b.put = false;
      b.leap(b.x, now.y, 22 * s);
      yield* mind.until(() => b.mode === 'floor', 3);
      yield* mind.wait(mind.between(0.5, 1.5));
    }
    *down(mind) {
      const w = this.world, b = mind.body, s = w.scale, home = w.floors[0];
      yield* mind.go(clamp(b.x, home.x0 + b.half, home.x1 - b.half)); // as far as the window goes
      yield* mind.wait(0.3);
      if (b.mode !== 'floor' || b.floor.kind !== 'window') return;
      b.squashV += 3;
      yield* mind.wait(0.16);
      b.through = b.floor.win;
      b.jump(b.x < home.x0 ? 150 * s : b.x > home.x1 ? -150 * s : 0, -330 * Math.sqrt(s));
      yield* mind.until(() => b.mode === 'floor', 4);
      yield* mind.wait(0.5);
    }
  }

  globalScope.DockWorld.PARTS.push(Windows);
})(typeof window !== 'undefined' ? window : globalThis);
