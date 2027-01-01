// A canvas that is only as large as what is on it. A new picture on a transparent window costs as much as its canvas is large,
// whatever is on it: with one as large as the screen that would be most of the work of the app.
(function (globalScope) {
  // In pixels of the screen: as much is free on each side of what is on it, so that it need not follow every step, and its
  // size changes in such steps. After so many seconds of being far too large it shrinks.
  const ROOM = 96, STEP = 64, LOOSE = 3;
  const up = (v) => Math.ceil(v / STEP) * STEP;

  class Layer {
    // thing.bounds() = where it will draw, in pixels of the page: one place, several or none. thing.draw(ctx)
    constructor(thing, canvas = document.createElement('canvas')) {
      Object.assign(this, { thing, canvas, ctx: canvas.getContext('2d'), on: true });
      this.page(1, 1, 1);
    }
    // The page has this size now, and a pixel of it is dpr pixels of the screen. Those are what everything here is in.
    page(width, height, dpr) {
      this.hide();
      Object.assign(this, { dpr, W: Math.round(width * dpr), H: Math.round(height * dpr) });
    }
    hide() {
      if (!this.on) return;
      Object.assign(this, { on: false, x: 0, y: 0, dirty: [], loose: 0 });
      this.canvas.width = this.canvas.height = 0;
      this.canvas.style.display = 'none';
    }

    // A new picture, so many seconds after the last one. Only what was drawn on is wiped.
    show(seconds) {
      const { dpr, W, H, ctx } = this;
      if (this.on) ctx.setTransform(1, 0, 0, 1, -this.x, -this.y);
      for (const [l, t, r, b] of this.dirty) ctx.clearRect(l, t, r - l, b - t);
      this.dirty = [this.thing.bounds()]
        .flat()
        .filter(Boolean)
        .map((b) => [Math.max(0, Math.floor(b.left * dpr)), Math.max(0, Math.floor(b.top * dpr)), Math.min(W, Math.ceil(b.right * dpr)), Math.min(H, Math.ceil(b.bottom * dpr))])
        .filter(([l, t, r, b]) => r > l && b > t);
      if (!this.dirty.length) return this.hide();
      this.cover(seconds);
      ctx.setTransform(dpr, 0, 0, dpr, -this.x, -this.y);
      this.thing.draw(ctx);
    }
    // The canvas comes to lie over all these places. It is empty now.
    cover(seconds) {
      const c = this.canvas, { W, H, dpr } = this, all = (i) => this.dirty.map((place) => place[i]);
      const l = Math.min(...all(0)), t = Math.min(...all(1)), r = Math.max(...all(2)), b = Math.max(...all(3));
      const wide = Math.min(W, up(r - l + 2 * ROOM)), high = Math.min(H, up(b - t + 2 * ROOM));
      this.loose = c.width * c.height > 2.5 * wide * high ? this.loose + seconds : 0;
      const shrink = this.loose > LOOSE;
      if (this.on && !shrink && l >= this.x && t >= this.y && r <= this.x + c.width && b <= this.y + c.height) return;
      // While something runs away it grows by half each time.
      const size = (now, need, most) => (shrink || !now ? need : need <= now ? now : Math.min(most, Math.max(need, up(now * 1.5))));
      const w = size(c.width, wide, W), h = size(c.height, high, H), middle = (from, to, size, most) => Math.min(most - size, Math.max(0, Math.round((from + to - size) / 2)));
      if (w !== c.width || h !== c.height) {
        c.width = w;
        c.height = h;
        c.style.width = w / dpr + 'px';
        c.style.height = h / dpr + 'px';
      }
      this.x = middle(l, r, w, W);
      this.y = middle(t, b, h, H);
      c.style.transform = `translate(${this.x / dpr}px, ${this.y / dpr}px)`;
      c.style.display = 'block';
      this.on = true;
      this.loose = 0;
    }
  }

  globalScope.Layer = Layer;
})(typeof window !== 'undefined' ? window : globalThis);
