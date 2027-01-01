// A pet on a little stage, for the pets that are not made of clay (the clay ones have their own stage in app.js). It is a
// real pet with a pointer of its own: the mouse moves that pointer while it is over the stage, and the buttons under the
// stage play a short script with it.
(function (globalScope) {
  const { Pets } = globalScope;

  // What a script does at a time t (seconds) with the pet p, whose pointer is c.to(x, y). It is over after `long` seconds.
  const SCRIPTS = {
    move: { long: 3.2, at: (t, c, p) => c.to(Math.sin(t * 2) * Math.min(64, p.pace() * 1.1), 0) },
    click: { long: 1.8, at: (t, c) => c.press(0, t % 0.9 < 0.09) },
    drag: { long: 2.4, at: (t, c) => (c.press(0, t > 0.05 && t < 2.1), c.to(Math.sin(t * 2.6) * 52, t > 0.15 ? -12 : 0)) },
    scroll: { long: 1.9, at: (t, c) => t < 1.1 && c.every(0.08, t, () => c.pet.wheel(120)) },
    shake: { long: 3.4, at: (t, c) => c.to(t < 1.1 ? Math.sin(t * 46) * 110 : 0, 0) },
    rest: { long: 5, quick: (p) => p.act !== 'sleep' },
    volume: { long: 1.4, at: (t, c) => c.every(2, t, () => c.pet.volume('up', 0.8)) },
    // It is stroked: clay pets have a trick of their own here.
    special: {
      long: 2.8,
      at: (t, c, p) => {
        const h = p.head(), x = Math.sin(t * 7) * 8;
        p.stroke(t < 2.5 ? Math.min(1, t * 2) : 0, Math.cos(t * 7), p.x + h.x + x, p.y + h.y);
      },
      end: (p) => p.stroke(0, 0)
    },
    // A snack, held up to it at first and then on the floor.
    play: { long: 2.8, at: (t, c, p) => p.eat(t < 2.4 ? 1 : 0, t < 1.2 ? -0.4 : 1), end: (p) => p.eat(0) }
  };

  class StagePet {
    // where the feet stand when it is at home is 0, 0
    constructor(spec, { scale, dpr, style, onSound, loop }) {
      Object.assign(this, { spec, style, onSound, loop, scale: scale || 1, dpr: Math.min(1.5, dpr || 1), pet: null, held: {}, script: null, t: 0 });
      if (loop) this.play(loop);
    }

    // For a script: a pointer, its buttons, and something that happens every so many seconds.
    to(x, y) {
      this.pet.pointer(x + this.pet.reach() * (x < this.pet.x ? -1 : 1) * (this.script === SCRIPTS.move ? 1 : 0), y + this.pet.level());
    }
    press(button, down) {
      if (!!this.held[button] === !!down) return;
      this.held[button] = down;
      if (down) this.pet.press(button);
      else this.pet.release(button);
    }
    every(seconds, t, work) {
      const n = Math.floor(t / seconds);
      if (n !== this.beat) work();
      this.beat = n;
    }

    play(name) {
      this.stop();
      this.script = SCRIPTS[name] || null;
      this.t = 0;
      this.beat = -1;
    }
    stop() {
      if (this.script && this.script.end && this.pet) this.script.end(this.pet);
      if (this.pet) this.press(0, false);
      this.script = null;
    }

    step(dt) {
      if (!this.pet) {
        this.pet = Pets.make(this.spec, { x: 0, y: 0, scale: this.scale, dpr: this.dpr, style: this.style, onSound: this.onSound });
        if (!this.pet) return false;
        for (let i = 0; i < 40; i++) this.pet.step(0.03);
      }
      const p = this.pet, s = this.script;
      if (s) {
        this.t += dt;
        if (s.at) s.at(this.t, this, p);
        // Nobody wants to watch how it slowly grows tired.
        if (s.quick) for (let i = 0; i < 24 && s.quick(p); i++) p.step(0.05);
        if (this.t > s.long) {
          this.stop();
          if (this.loop) this.play(this.loop);
        }
      } else if (this.hand) {
        p.pointer(this.hand.x, this.hand.y);
      } else {
        this.home();
      }
      p.step(dt);
      return true;
    }
    // With nobody there it goes back to the middle and stays.
    home() {
      const p = this.pet, far = Math.hypot(p.x, p.y) > 9;
      if (far) this.to(0, 0);
    }

    // follow: it stays in the middle of the picture, wherever it goes.
    draw(ctx, x, y, follow) {
      const p = this.pet;
      if (p) p.draw(ctx, follow ? x : x + p.x, follow ? y : y + p.y);
    }
    free() {
      if (this.pet) this.pet.free();
      this.pet = null;
    }
  }

  globalScope.StagePet = StagePet;
})(window);
