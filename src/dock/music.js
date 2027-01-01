// Something plays: the pets sit down and listen, sway with it, and notes come out of them. Nobody tells us the tune, only
// whether there is one; so all of them keep the time of a leisurely song together.
(function (globalScope) {
  const BEATS = 108 / 60; // a second

  class Music {
    constructor(world) {
      this.world = world;
      this.level = 0;
      this.plays = false;
      this.heard = 0; // seconds of sound, or of silence while it plays
      this.beat = 0;
    }
    hear(ev) {
      if (ev.kind === 'sound') this.level = ev.level;
    }
    step(dt) {
      const w = this.world;
      this.beat += dt * BEATS;
      // A ping or a word is no music, a pause between two songs does not end it, and our own voices do not count.
      const sound = this.level > 0 && !(w.time - w.saidAt < 1.5);
      this.heard = sound !== this.plays ? this.heard + dt : 0;
      if (this.heard > (this.plays ? 4 : 3)) {
        this.plays = !this.plays;
        this.heard = 0;
        if (this.plays && this.on()) for (const r of w.residents) if (r.mind.free) r.mind.begin(this.listen(r.mind), 'listen');
      }
    }
    on() {
      return !!this.world.settings.music && this.world.awake() && !this.world.quiet;
    }
    whims(mind) {
      return this.plays && this.on() ? [['listen', 9, () => this.listen(mind)]] : [];
    }
    *listen(mind) {
      const b = mind.body, w = this.world, s = w.scale, late = 0.3 * mind.dice(), much = mind.between(3.5, 6) * s;
      yield* mind.wait(mind.between(0, 1.2));
      yield* mind.until(() => b.pet.calm, 5);
      let next = mind.between(0.3, 1), was = 0;
      try {
        for (let t = 0, long = mind.between(18, 30); t < long && this.plays && this.on(); t += mind.dt) {
          const beat = this.beat - late, k = Math.min(1, t / 0.8);
          b.swayTo = much * k * Math.sin(beat * Math.PI * 0.5);
          if (Math.floor(beat) !== was) {
            was = Math.floor(beat);
            b.squashV += 0.55 * k;
          }
          if ((next -= mind.dt) <= 0) {
            next = mind.between(1, 2.2);
            const h = b.headAt(), side = mind.dice() < 0.5 ? -1 : 1;
            w.effects.add('note', h.x + side * h.r * 1.2, h.y - h.r * 0.9, { side, size: s });
          }
          yield;
        }
      } finally {
        b.swayTo = 0;
      }
      b.lead(b.x + b.facing * 9, 60); // or it would fall asleep over it
      yield* mind.wait(0.8);
    }
  }

  globalScope.DockWorld.PARTS.push(Music);
})(typeof window !== 'undefined' ? window : globalThis);
