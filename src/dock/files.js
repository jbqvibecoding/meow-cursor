// A pet that eats files: what one drops on it goes to the Recycle Bin or the Trash. The main process does that
// ('grip:fed' in src/main/index.js); here one sees it.
(function (globalScope) {
  class Files {
    constructor(world) {
      this.world = world;
      this.paper = null; // { who, left } while one is being eaten
      this.refused = false;
    }
    hear(ev) {
      if (ev.kind !== 'grip') return;
      if (ev.type === 'refused') this.refused = true;
      if (ev.type !== 'fed') return;
      const w = this.world, p = w.pointer, who = [w.over, w.under(p.x, p.y)].find((r) => r && r.mind);
      this.refused = false;
      if (who && who.pet && who.mode === 'floor') who.mind.begin(this.feast(who.mind), 'feast');
    }
    *feast(mind) {
      const b = mind.body, paper = { who: b, left: 1 }, { scale } = this.world, files = this;
      const at = {
        crumbs: '#a9b9d6',
        get x() {
          return files.place(paper).x;
        },
        get y() {
          return files.place(paper).y;
        }
      };
      if (b.asleep) yield* mind.wakeUp();
      b.touched();
      this.paper = paper;
      try {
        yield* this.world.part('Toys').eat(mind, 1.7, (k) => {
          paper.left = 1 - k;
          return !this.refused;
        }, at);
      } finally {
        this.paper = null;
      }
      if (this.refused) {
        // It does not go down: the file stays where it was.
        mind.sign('ask');
        for (let i = 0; i < 5; i++) {
          b.swayTo = (i % 2 ? 5 : -5) * scale;
          yield* mind.wait(0.13);
        }
        b.swayTo = 0;
        return yield* mind.wait(1);
      }
      b.touched();
      b.squashV += 3;
      b.says('click');
      mind.heart();
      yield* mind.wait(1.2);
    }
    // Before its mouth.
    place(paper) {
      const b = paper.who, h = b.headAt();
      return { x: h.x + b.facing * h.r * 0.85, y: h.y + h.r * 0.95 };
    }
    patience() {
      return this.paper ? 0 : 0.25;
    }
    bounds() {
      if (!this.paper || !this.paper.who.pet) return null;
      const { x, y } = this.place(this.paper), r = 16 * this.world.scale;
      return { left: x - r, right: x + r, top: y - r, bottom: y + r };
    }
    // A sheet with lines and a dog-ear; what has been eaten is missing from the top.
    draw(ctx) {
      const { paper, world } = this;
      if (!paper || !paper.who.pet) return;
      const { x, y } = this.place(paper), eaten = 22 * (1 - paper.left);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(world.scale * 0.95, world.scale * 0.95);
      ctx.rotate(0.12 * paper.who.facing);
      ctx.beginPath();
      ctx.moveTo(-12, -14);
      ctx.lineTo(-12, 14);
      ctx.lineTo(12, 14);
      for (let i = 4; i >= 0; i--) ctx.lineTo(-12 + 6 * i, -11 + eaten + (i % 2 ? 3 : 0) * Math.min(1, eaten));
      ctx.closePath();
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(-8, -11);
      ctx.lineTo(3, -11);
      ctx.lineTo(8, -6);
      ctx.lineTo(8, 11);
      ctx.lineTo(-8, 11);
      ctx.closePath();
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.strokeStyle = '#8fa3c4';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      for (const row of [-3, 1, 5]) {
        ctx.moveTo(-5, row);
        ctx.lineTo(5, row);
      }
      ctx.strokeStyle = '#b7c5dd';
      ctx.stroke();
      ctx.restore();
    }
  }

  globalScope.DockWorld.PARTS.push(Files);
})(typeof window !== 'undefined' ? window : globalThis);
