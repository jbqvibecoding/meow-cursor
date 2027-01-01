// The body of a pet that lives on the Dock: where it stands, how it falls, hangs in a hand and is drawn. What it wants is
// the business of its mind (brain.js).
(function (globalScope) {
  const { Pets, DeskModel, DockEffects } = globalScope;
  const { clamp } = Pets;
  const GRAVITY = 2300, FASTEST = 2400; // pixels a second (squared)
  const TURN = Math.PI * 2;

  class Resident {
    // card = { id, presetId, wears } as in the settings; at = { x, y } where it appears (it falls from there)
    constructor(world, card, at) {
      this.world = world;
      this.card = card;
      this.key = JSON.stringify(card);
      this.spec = world.specOf(card.id);
      this.x = at.x;
      this.y = at.y;
      this.vx = this.vy = 0;
      this.mode = 'air'; // floor | air | hand
      this.floor = null;
      this.led = this.to = at.x; // where the pointer it follows is, and where that is going
      this.pace = 0;
      this.dip = 0; // how far below its usual height the pointer is led
      this.squash = this.squashV = 0;
      this.side = 1; // where it looks while it is in the air
      this.nod = 0; // leans forward, towards what is in front of its feet
      this.slide = this.rise = 0; // it is drawn so far from x, y: what would be a jump becomes a quick movement
      this.speed = 0;
      this.still = false; // it does not leave this place, whatever its legs do
      this.tilt = 0; // how it is turned, around pivot (from its feet)
      this.pivot = { x: 0, y: 0 };
      this.flight = null;
      this.swing = this.swingV = 0; // it dangles from the hand like a pendulum
      this.lift = 0;
      this.sway = this.swayTo = 0;
      this.alpha = 0;
      this.seen = true;
      this.covered = false; // another window lies over the one it stands on
      this.coveredFor = 0;
      this.through = 0; // the window whose edge it falls past
      this.perch = 0; // so much higher than its floor it stands, on something soft
      this.inside = null; // what it lies in: that draws it then, between its back and its front
      this.pet = null;
      this.mind = new globalScope.DockMind(this);
      this.seed = Math.random() * 100;
    }

    // The engine may still be loading: then it appears as soon as it can.
    arrive() {
      const w = this.world;
      if (!Pets.has(Pets.engineOf(this.spec))) this.spec = globalScope.MeowPets.getPetById(this.spec.prop || 'shorthair');
      this.pet = Pets.make(this.spec, {
        x: this.x,
        y: this.y,
        scale: w.scale,
        dpr: w.dpr,
        style: { ...w.style, presetId: this.card.presetId, wears: w.wearsOf(this) },
        awakeFor: 40,
        onSound: (event) => this.says(event)
      });
      if (!this.pet) return false;
      this.pet.shadow = false;
      this.pet.place(this.x, this.y);
      this.halt();
      return true;
    }
    free() {
      if (this.pet) this.pet.free();
      this.pet = null;
    }
    dress() {
      this.pet.style.wears = this.world.wearsOf(this);
      this.pet.dress();
    }
    // Only what somebody does to it makes a sound; what it does by itself would soon be annoying.
    says(event) {
      if (this.world.time - this.touchedAt < 1.6) this.world.play(this.spec.voice || 'cat', event);
    }
    touched() {
      this.touchedAt = this.world.time;
    }

    get tall() {
      return this.pet ? this.pet.tall() : 56 * this.world.scale;
    }
    get half() {
      return this.pet ? this.pet.wide() * 0.36 : 18 * this.world.scale;
    }
    get asleep() {
      return !!this.pet && this.mode === 'floor' && this.pet.lying();
    }
    get facing() {
      return this.pet ? this.pet.facing : 1;
    }
    // Where its head is now.
    headAt() {
      const h = this.pet.head();
      return { x: this.x + this.slide + h.x, y: this.y + this.rise + h.y, r: h.r };
    }
    // How far its nose is from where it stands.
    get reach() {
      const h = this.pet.head();
      return Math.abs(h.x) + h.r * 0.85;
    }
    // What a hand can touch.
    spot() {
      const b = this.pet.box();
      return { left: this.x + b.left, top: this.y + b.top, right: this.x + b.right, bottom: this.y + b.bottom };
    }
    // Is this point on it? `more` = pixels around it that count too.
    under(x, y, more = 0) {
      if (!this.pet || !this.seen || this.covered) return false;
      const s = this.spot();
      return x > s.left - more && x < s.right + more && y > s.top - more && y < s.bottom + more;
    }
    get held() {
      return this.mode === 'hand';
    }
    poke() {
      if (this.mode === 'floor') this.mind.poked();
    }

    // ---- moving on the floor: the pointer it follows is led there, and it does the walking
    // The pointer stays where it is, right in front of it.
    halt() {
      this.led = this.to = this.pet.x + this.pet.facing * this.pet.reach();
      this.dip = 0;
    }
    // Leads it to x. `pace` in pixels a second.
    lead(x, pace) {
      const f = this.floor, p = this.pet;
      if (f) x = clamp(x, f.x0 + this.half, f.x1 - this.half);
      const side = Math.sign(x - this.x) || this.facing;
      this.to = x + side * p.reach();
      this.goal = x;
      this.pace = pace;
      return x;
    }
    // Lies down and sleeps, right here. (In the time that is skipped some engines would take a few steps.)
    nap() {
      const p = this.pet, x = p.x;
      if (p.dozing()) return; // or moving its pointer would wake it up
      this.halt();
      p.lead(this.led);
      p.nap();
      this.led = this.to = this.led + x - p.x;
      p.place(x, this.y);
    }
    // Looks to the other side without going anywhere.
    face(side) {
      if (side === this.facing) return;
      this.to = this.x + side * this.pet.reach();
      this.pace = 400;
    }

    // ---- leaving the floor
    loose() {
      this.side = this.facing;
      this.x += this.slide;
      this.y += this.rise;
      this.slide = this.rise = this.perch = 0;
      this.mode = 'air';
      this.floor = this.inside = null;
    }
    jump(vx, vy) {
      if (this.mode === 'hand') return;
      this.loose();
      this.vx = vx;
      this.vy = vy;
      this.squash = -0.16;
      this.flight = null;
    }
    // A leap that ends at x on a floor at height y, over a height of `over` pixels above the higher end.
    leap(x, y, over = 34) {
      const top = Math.min(this.y, y) - over, up = Math.sqrt(2 * GRAVITY * (this.y - top)), t = up / GRAVITY + Math.sqrt((2 * (y - top)) / GRAVITY);
      this.jump((x - this.x) / t, -up);
      return t;
    }
    // Nothing is below it, as in front of the Dock: then it leaps up to where it can stand.
    rescue() {
      const f = this.world.floors[0];
      this.leap(clamp(this.x, f.x0 + this.half, f.x1 - this.half), f.y);
    }
    // The floor went away below it.
    drop() {
      if (this.mode !== 'floor') return;
      this.loose();
      this.vx = this.vy = 0;
      this.flight = null;
      this.covered = false;
      this.mind.lostFloor();
    }
    // Off it goes, straight to the Dock. Nobody sees how.
    comeHome() {
      const w = this.world, at = w.entrance(w.residents.filter((r) => r !== this && r.mode === 'floor').slice(0, 1));
      this.drop();
      Object.assign(this, { x: at.x, y: at.y, alpha: 0 });
      this.pet.place(this.x, this.y);
    }
    // The floor may have become shorter: it has to stand where there still is one.
    squeeze() {
      const f = this.floor, room = Math.min(this.half, (f.x1 - f.x0) / 2), x = clamp(this.x, f.x0 + room, f.x1 - room), dx = x - this.x;
      if (!dx || !this.pet) return;
      this.slide -= dx;
      this.shift(dx);
    }
    // It is taken along, and the pointer it follows with it.
    shift(dx, dy = 0) {
      this.x += dx;
      this.y += dy;
      this.led += dx;
      this.to += dx;
      if (this.pet) this.pet.place(this.x, this.y);
    }
    // The window it stands on is somewhere else now.
    ride(at) {
      const f = this.floor, dx = at.x - f.win0.x, dy = at.y - f.win0.y;
      this.sway = clamp(this.sway - dx * 0.3, -8, 8); // it is taken along by its feet
      this.shift(dx, dy);
      this.floor = { ...f, x0: f.x0 + dx, x1: f.x1 + dx, y: f.y + dy, win0: { x: at.x, y: at.y } };
    }

    // ---- in a hand
    grab(hand) {
      this.touched();
      this.loose();
      this.mode = 'hand';
      this.lift = 0;
      this.from = { x: this.x, y: this.y };
      this.swing = this.swingV = 0;
      this.pet.hold(true);
      this.hung = this.pet.hang();
      this.turning = this.heldFor = 0;
      this.hand = { x: hand.x, y: hand.y, vx: 0, vy: 0, ax: 0 };
      this.mind.grabbed();
    }
    carry(dt) {
      const p = this.pet, h = this.hand, at = this.world.pointer, soft = 1 - Math.exp(-dt / 0.045);
      const vx = (at.x - h.x) / dt, vy = (at.y - h.y) / dt, was = h.vx;
      h.vx += (vx - h.vx) * soft;
      h.vy += (vy - h.vy) * soft;
      h.ax += ((h.vx - was) / dt - h.ax) * soft;
      h.x = at.x;
      h.y = at.y;
      const long = Math.max(26, this.tall * 0.8);
      this.swingV += ((-1900 / long) * Math.sin(this.swing) - 3.4 * this.swingV + (clamp(h.ax, -5000, 5000) / long) * 0.5) * dt;
      this.swing += this.swingV * dt;
      if (Math.abs(this.swing) > 0.85) {
        this.swing = Math.sign(this.swing) * 0.85;
        this.swingV *= -0.2;
      }
      // It looks where it is carried to.
      this.turning = h.vx * this.side < -240 ? this.turning + dt : 0;
      if (this.turning > 0.1) this.side = -this.side;
      const g = this.hung, now = p.hang(this.side), ease = 1 - Math.exp(-dt / 0.07);
      for (const k of ['tilt', 'tiltX', 'tiltY']) g[k] += (now[k] - g[k]) * ease;
      this.lift = Math.min(1, this.lift + dt / 0.14);
      const k = this.lift * this.lift * (3 - 2 * this.lift);
      if (this.lift < 1) {
        // the floor is still near: it follows the hand from there
        this.from.x += h.vx * dt;
        this.from.y += h.vy * dt;
      }
      this.x = this.from.x + (at.x - g.tiltX - this.from.x) * k;
      this.y = this.from.y + (at.y - g.tiltY - this.from.y) * k;
      this.tilt = clamp(g.tilt * k + this.swing, -1.25, 1.25);
      this.pivot = { x: g.tiltX, y: g.tiltY };
      // At first its legs still kick, as if it could run away.
      this.heldFor += dt;
      this.hover(dt, this.side * p.reach() * (this.heldFor < 0.8 ? 3 : 1));
    }
    // Time passes for the engine, which sees its pointer so far beside it, while the pet itself moves through the air.
    hover(dt, ahead) {
      const p = this.pet;
      p.place(this.x, this.y);
      p.lead(this.x + ahead);
      p.step(dt);
      p.place(this.x, this.y);
    }
    release() {
      if (this.mode !== 'hand') return;
      this.touched();
      const p = this.pet, h = this.hand, c = { x: 0, y: -this.tall * 0.5 };
      // From now on it turns around its middle, without a jump in the picture.
      const dx = c.x - this.pivot.x, dy = c.y - this.pivot.y, cos = Math.cos(this.tilt), sin = Math.sin(this.tilt);
      this.x += this.pivot.x + dx * cos - dy * sin - c.x;
      this.y += this.pivot.y + dx * sin + dy * cos - c.y;
      this.pivot = c;
      p.hold(false);
      this.hand = null;
      this.mode = 'air';
      const speed = Math.hypot(h.vx, h.vy), much = speed < 90 ? 0 : Math.min(1, 1700 / speed);
      this.vx = h.vx * much;
      this.vy = h.vy * much;
      // Thrown far enough it turns once in the air; either way it comes down on its feet.
      const floor = this.world.landing(this.x + this.vx * 0.3, this.y), down = Math.max(1, floor - this.y);
      const t = (-this.vy + Math.sqrt(this.vy * this.vy + 2 * GRAVITY * down)) / GRAVITY;
      const thrown = speed > 900 && t > 0.42;
      this.flight = { t: 0, for: Math.max(0.12, Math.min(t * 0.9, thrown ? 1.1 : 0.32)), from: this.tilt, to: thrown ? Math.sign(this.vx || 1) * TURN : 0 };
      this.thrown = speed > 900;
      this.fellFrom = this.y;
      this.put = true; // wherever it lands, that is where somebody wants it
      this.mind.released(speed);
    }

    // ---- time
    step(dt) {
      if (!this.pet && !this.arrive()) return;
      const p = this.pet;
      this.alpha += ((this.seen && !this.covered ? 1 : 0) - this.alpha) * (1 - Math.exp(-dt / 0.12));
      this.coveredFor = this.covered ? this.coveredFor + dt : 0;
      if (this.covered) {
        // It ducks and waits. But not for ever.
        if (this.coveredFor > 30) this.comeHome();
        return;
      }
      this.mind.step(dt);
      if (this.mode === 'hand') this.carry(dt);
      else if (this.mode === 'air') this.fly(dt);
      else this.stand(dt);
      // Landing and braking squeeze it like a cushion.
      this.squashV += (-620 * this.squash - 21 * this.squashV) * dt;
      this.squash = clamp(this.squash + this.squashV * dt, -0.3, 0.5);
      this.sway += (this.swayTo - this.sway) * (1 - Math.exp(-dt / 0.09));
      p.unhurried = this.mode === 'floor' && Math.abs(this.speed || 0) < 90 * this.world.scale;
      const grounded = this.mode === 'floor' && !this.inside;
      if (p.shadow !== grounded) {
        p.shadow = grounded;
        p.paperAge = Infinity;
      }
    }

    stand(dt) {
      const p = this.pet, f = this.floor, d = this.to - this.led, s = this.pace * dt;
      this.led = Math.abs(d) <= s ? this.to : this.led + Math.sign(d) * s;
      p.lead(this.led, this.dip);
      p.step(dt);
      const room = Math.min(this.half, (f.x1 - f.x0) / 2), most = this.still ? Math.abs(this.speed) * Math.exp(-dt / 0.05) * dt : Infinity;
      const x = clamp(clamp(p.x, this.x - most, this.x + most), f.x0 + room, f.x1 - room);
      // Where it cannot go on, the pointer comes back to it, or it would walk on the spot for ever.
      this.led += x - p.x;
      this.to += x - p.x;
      this.speed = (x - this.x) / dt;
      this.slide *= Math.exp(-dt / 0.06);
      this.rise += (-this.perch - this.rise) * (1 - Math.exp(-dt / 0.06));
      this.x = x;
      this.y = f.y;
      p.place(x, f.y);
      this.tilt *= Math.exp(-dt / 0.05);
    }

    fly(dt) {
      const p = this.pet, w = this.world, y0 = this.y;
      this.vy = Math.min(FASTEST, this.vy + GRAVITY * dt);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      for (const [edge, side] of [[w.left + this.half, 1], [w.right - this.half, -1]]) {
        if ((edge - this.x) * side <= 0) continue;
        this.x = edge;
        if (this.vx * side < -260) w.bump(this.x - side * this.half, this.y - this.tall / 2, side);
        this.vx *= -0.35;
      }
      if (this.flight) {
        const f = this.flight, k = Math.min(1, (f.t += dt) / f.for), e = k * k * (3 - 2 * k);
        this.tilt = f.from + (f.to - f.from) * e;
        if (k >= 1) this.flight = null;
      } else {
        this.pivot = { x: 0, y: -this.tall * 0.45 };
        // The nose goes up with it and down with it.
        const lean = Math.abs(this.vx) > 40 ? clamp(this.vy / 1500, -0.45, 0.45) * Math.sign(this.vx) : 0;
        this.tilt = Math.abs(this.tilt) > 3 ? 0 : this.tilt + (lean - this.tilt) * (1 - Math.exp(-dt / 0.06));
      }
      // Its legs run on in the air when it leaps somewhere.
      const leaps = Math.abs(this.vx) > 60 && !this.flight;
      if (leaps) this.side = Math.sign(this.vx);
      this.hover(dt, this.side * p.reach() * (leaps ? 3 : 1));
      if (this.vy <= 0) return;
      const f = DeskModel.floorBelow(w.floorsFor(this), this.x, y0, this.y);
      if (f) this.land(f);
      else if (!DeskModel.floorBelow(w.floorsFor(this), this.x, this.y, Infinity)) this.rescue();
    }

    land(f) {
      const hit = this.vy, w = this.world, p = this.pet;
      this.y = f.y;
      this.flight = null;
      if (Math.abs(this.tilt) > 3) this.tilt = 0;
      this.squash = Math.max(this.squash, clamp(hit / 3400, 0.05, 0.42));
      if (hit > 420) w.effects.dust(this.x, f.y, w.scale, hit > 1100 ? 2 : 1);
      if (hit > 700) this.says('land');
      if (hit > 1250 && !this.bounced) {
        this.bounced = true;
        this.vy = -hit * 0.24;
        this.vx *= 0.45;
        return;
      }
      this.bounced = false;
      this.through = 0;
      this.mode = 'floor';
      this.floor = f;
      this.vx = this.vy = this.rise = 0;
      const room = Math.min(this.half, (f.x1 - f.x0) / 2), x = clamp(this.x, f.x0 + room, f.x1 - room);
      this.slide = this.x - x; // it has only just caught the edge
      this.x = x;
      p.place(this.x, this.y);
      this.halt();
      this.mind.landed(hit, f);
      this.thrown = false;
    }

    // ---- drawing
    // Pictures a second that are worth it: 0 = every frame.
    patience() {
      if (!this.pet || this.alpha < 0.01) return 0.25;
      const still = this.mode === 'floor' && !this.nod && Math.abs(this.rise + this.perch) + Math.abs(this.slide) < 0.2 && Math.abs(this.squash) < 0.004 && Math.abs(this.squashV) < 0.05 && Math.abs(this.speed || 0) < 1 && Math.abs(this.sway - this.swayTo) < 0.3 && !this.swayTo;
      if (!still || this.alpha < 0.98 || this.to !== this.led) return 0;
      return this.pet.patience();
    }
    bounds() {
      if (!this.pet || this.alpha < 0.01) return null;
      const b = this.pet.bounds(this.x + this.slide, this.y + this.rise);
      const more = this.mode === 'floor' && Math.abs(this.squash) < 0.02 && Math.abs(this.tilt) < 0.01 ? 4 : this.tall * 0.75;
      const me = { left: b.left - more - Math.abs(this.sway) - 2, right: b.right + more + Math.abs(this.sway) + 2, top: b.top - more, bottom: b.bottom + more };
      const s = this.waiting();
      return s ? [me, { left: s.x - s.rx - 2, right: s.x + s.rx + 2, top: s.y - s.ry - 2, bottom: s.y + s.ry + 2 }] : me;
    }
    // While it is in the air its shadow waits for it below.
    waiting() {
      if (this.mode !== 'air') return null;
      const y = this.world.landing(this.x, this.y), far = y - this.y;
      return far > 2 && far < 260 ? { x: this.x, y: y - 1, rx: this.half * 1.3 * (1 - far / 520), ry: 3.2 * this.world.scale, dark: 0.2 * (1 - far / 260) } : null;
    }
    draw(ctx) {
      if (!this.pet || this.alpha < 0.01) return;
      const a = this.alpha, s = this.waiting();
      if (s) {
        ctx.save();
        ctx.globalAlpha = s.dark * a;
        ctx.fillStyle = '#1a1420';
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, 7);
        ctx.fill();
        ctx.restore();
      }
      const plain = Math.abs(this.squash) < 0.004 && Math.abs(this.tilt) < 0.004 && Math.abs(this.sway) < 0.2;
      // It nods over its front feet, and turns around whatever holds it.
      const nods = Math.abs(this.nod) > 0.004, tilt = nods ? this.nod * this.facing : this.tilt;
      const at = nods ? { x: this.facing * this.half * 0.5, y: 0 } : this.pivot;
      this.pet.draw(ctx, this.x + this.slide, this.y + this.rise, plain && !nods && a > 0.99 ? undefined : { squash: this.squash, tilt, tiltX: at.x, tiltY: at.y, swayX: Math.abs(this.sway) < 0.2 ? 0 : this.sway, alpha: a > 0.99 ? undefined : a });
      if (this.mind.bubble > 0) {
        const h = this.headAt();
        DockEffects.snoreBubble(ctx, h.x + this.facing * h.r * 0.75, h.y + h.r * 0.35, this.mind.bubble, this.world.scale);
      }
    }
  }

  Object.assign(globalScope, { DockResident: Resident });
})(typeof window !== 'undefined' ? window : globalThis);
