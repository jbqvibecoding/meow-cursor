// A pet that eats files: what one drops on it goes to the Recycle Bin or the Trash. The main process does that, and decides
// what it must not touch ('grip:fed' in src/main/index.js); here one sees it.
(function (globalScope) {
  class Files {
    constructor(world) {
      this.world = world;
      this.eater = null; // who got the last one
      this.next = ''; // what it does about it as soon as it stands on something: 'eat', 'shake' its head
      this.busy = false;
      this.paper = null; // { who, left } while one is being eaten
      this.refused = false;
      this.why = ''; // what it says about that
    }
    hear(ev) {
      if (ev.kind !== 'grip') return;
      if (ev.type === 'fed') Object.assign(this, { eater: this.guest(), next: ev.nothing ? 'shake' : 'eat', refused: !!ev.nothing, why: ev.why || '' });
      if (ev.type === 'refused') {
        this.refused = true;
        if (!this.busy && !this.next) this.next = 'shake'; // the system took longer than the meal
      }
    }
    // The one in front where the file was dropped. Should all have run away meanwhile, the nearest: somebody has to show that
    // the file is gone.
    guest() {
      const w = this.world, p = w.pointer, far = (r) => Math.hypot(r.x - p.x, r.y - r.tall / 2 - p.y);
      const all = w.residents.filter((r) => r.pet && !r.covered && !r.held);
      return all.filter((r) => r.under(p.x, p.y, 2)).pop() || all.sort((a, b) => far(a) - far(b))[0];
    }
    step() {
      const { eater, next, world, why } = this;
      if (!next && why && !this.busy) {
        this.why = '';
        if (world.residents.includes(eater) && eater.mode === 'floor') world.part('Notes').say(why, 8, eater);
      }
      if (!next || (world.residents.includes(eater) && eater.mode !== 'floor')) return;
      this.next = '';
      if (world.residents.includes(eater)) eater.mind.begin(this.feast(eater.mind, next === 'eat'), 'feast');
    }
    *feast(mind, hungry) {
      const b = mind.body;
      this.busy = true;
      try {
        if (b.asleep) yield* mind.wakeUp();
        b.touched();
        if (hungry) yield* this.eat(mind);
        if (this.refused) yield* this.shake(mind);
      } finally {
        this.busy = false;
      }
    }
    *eat(mind) {
      const b = mind.body, paper = { who: b, left: 1 }, files = this;
      const at = {
        crumbs: '#a9b9d6',
        get x() {
          return files.place(paper).x;
        },
        get y() {
          return files.place(paper).y;
        }
      };
      this.paper = paper;
      try {
        yield* this.world.part('Toys').eat(mind, 1.7, (k) => {
          paper.left = 1 - k;
          return !this.refused;
        }, at);
      } finally {
        this.paper = null;
      }
      if (this.refused) return;
      b.touched();
      b.squashV += 3;
      b.says('click');
      mind.heart();
      yield* mind.wait(1.2);
    }
    // It does not go down: the file stays where it was.
    *shake(mind) {
      const b = mind.body;
      mind.sign('ask');
      try {
        for (let i = 0; i < 5; i++) {
          b.swayTo = (i % 2 ? 5 : -5) * this.world.scale;
          yield* mind.wait(0.13);
        }
      } finally {
        b.swayTo = 0;
      }
      yield* mind.wait(1);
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
