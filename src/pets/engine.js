// What every pet has in common, whichever engine draws it. An engine only ever learns what a mouse does: where the pointer
// is, which button goes down, how the wheel turns. So the same pet can follow the real mouse (src/overlay) or live on the
// Dock, where src/dock moves a pointer nobody sees.
//
// Places are CSS pixels of the page. A pet has a place of its own inside its engine; `place()` shifts that place, so a pet
// can be carried or dropped without its engine noticing.
(function (globalScope) {
  const ENGINES = {}; // name -> { load(), make(spec, options), portrait(spec, options) }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const makeCanvas = (w = 1, h = 1) => {
    const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(w, h);
    c.width = w;
    c.height = h;
    return c;
  };

  // Acts every engine speaks of in the same words:
  //   idle walk run sit loaf stretch groom sleep wake swat drag roll dizzy purr meow type busy play special petted
  const LYING = new Set(['sleep', 'loaf']);
  const SLOW = new Set(['idle', 'sit', 'sleep', 'loaf', 'wake', 'stretch', 'purr', 'petted']); // nothing quick happens then
  const SOUND_OF = { swat: 'click', roll: 'scroll', dizzy: 'shake', sleep: 'rest', meow: 'volume', special: 'special' };

  class Pet {
    // options: scale (1 = about 56 px tall), dpr, x, y (where the pointer is), onSound(event), awakeFor = seconds until it
    // falls asleep by itself (an engine with a habit of its own keeps that)
    constructor(spec, options = {}) {
      this.spec = spec;
      this.scale = options.scale || 1;
      this.dpr = options.dpr || 1;
      this.onSound = options.onSound || null;
      this.style = options.style || {};
      this.offX = 0;
      this.offY = 0;
      this.ex = options.x || 0; // its feet, inside the engine
      this.ey = options.y || 0;
      this.pointerX = this.ex;
      this.pointerY = this.ey;
      this.act = 'idle';
      this.actFor = 0;
      this.facing = -1; // -1 it looks left, 1 right
      this.calm = false; // nothing but breathing to see
      this.shadow = true;
      this.paper = null; // the last picture: { canvas, w, h, ox, oy } in device pixels, its feet at ox, oy
      this.paperAge = Infinity;
      this.maxRate = 60;
      this.unhurried = false; // it only strolls about: half as many pictures will do
      this.work = 0; // milliseconds the graphics card spends on a picture of it
      this.time = 0;
      this.stroked = 0;
      this.eats = 0;
      this.smallness = 0;
    }

    // ---- where it is
    get x() {
      return this.ex + this.offX;
    }
    get y() {
      return this.ey + this.offY;
    }
    place(x, y) {
      this.offX = x - this.ex;
      this.offY = y - this.ey;
    }

    // ---- what the mouse does. Engines override the ones they know.
    pointer(x, y) {
      this.pointerX = x;
      this.pointerY = y;
      this.onPointer(x - this.offX, y - this.offY);
    }
    // For one that lives on a floor: the pointer is at x, and dy below the height it is led along. How an engine steps up and
    // down while it turns stays its own affair; on the floor only x counts (see place).
    lead(x, dy = 0) {
      if (this.track == null) this.track = this.ey + this.level();
      this.pointerX = x;
      this.pointerY = this.y + this.level() + dy;
      this.onPointer(x - this.offX, this.track + dy);
    }
    onPointer() {}
    press(/* button: 0 left, 1 right, 2 middle */) {}
    release() {}
    wheel(/* amount, 120 = one notch up */) {}
    volume(/* 'up' | 'down' | 'mute', loudness 0..1 */) {
      this.emit('volume');
    }
    typed() {}
    // The computer works on something (the system shows its waiting pointer).
    busy(on) {
      this.isBusy = !!on;
    }
    // Over text and menus it makes itself small.
    small(on) {
      this.wantsSmall = !!on;
    }
    // A hand strokes it. much = 0..1, lean = to which side, -1..1, x and y = where the hand is
    stroke(much /* , lean, x, y */) {
      this.stroked = much;
    }
    // It eats. much = 0..1, low = how far down the food is: 1 on the floor, below 0 held up to it. Only some can bow their
    // head (`bows`); the others are leaned forward as a whole by whoever draws them.
    eat(much /* , low */) {
      this.eats = much;
    }
    // Somebody lifts it by the scruff, or puts it down again. hang() says how it is turned meanwhile when it looks to that
    // side, and where the hand has it, from its feet.
    hold(on) {
      this.held = !!on;
    }
    hang(side = this.facing) {
      const h = this.head();
      return { tilt: -0.7 * side, tiltX: h.x * 0.7, tiltY: h.y * 0.9 };
    }
    // Lies down to sleep now, not only when nothing has happened for a while: that while goes by in no time.
    nap() {
      for (let t = 0; t < 130 && !this.dozing(); t += 0.05) this.step(0.05);
    }
    // Is it really asleep? Some lie down for other reasons too.
    dozing() {
      return this.lying();
    }
    setScale(scale) {
      this.scale = scale;
      this.paperAge = Infinity;
    }
    setDpr(dpr) {
      if (dpr === this.dpr) return;
      this.dpr = dpr;
      this.paperAge = Infinity;
    }

    // ---- time
    step(dt) {
      const d = clamp(dt, 0.001, 0.05);
      this.time += d;
      this.paperAge += d;
      this.actFor += d;
      this.smallness += ((this.wantsSmall ? 1 : 0) - this.smallness) * (1 - Math.exp(-d / 0.09));
      const act = this.onStep(d) || this.act;
      if (act !== this.act) {
        this.act = act;
        this.actFor = 0;
        if (SOUND_OF[act] && !this.ownSounds) this.emit(SOUND_OF[act]);
      }
    }
    emit(event) {
      if (this.onSound) this.onSound(event, this);
    }

    // ---- what it looks like
    // Pictures a second that are worth it just now.
    rate() {
      const few = Math.min(30, this.maxRate);
      if (this.stroked > 0.02 || this.eats > 0.02) return few;
      if (this.calm) return this.dozing() ? 10 : 20;
      return this.unhurried || SLOW.has(this.act) ? few : this.maxRate;
    }
    // Seconds until another one is worth it, as long as it stays where it is. 0 = with every refresh of the screen
    patience() {
      const rate = this.rate();
      return rate > 30 ? 0 : 1 / rate;
    }
    // How overdue a new picture is: from 1 on it should get one.
    due() {
      return this.paper ? (this.paperAge + 0.002) * this.rate() : Infinity;
    }
    repaint() {
      const p = this.paint();
      if (!p) return;
      this.paper = p;
      this.paperAge = 0;
    }
    // Draws the pet with its feet at x, y. fx, all optional:
    //   tilt (radians) around the point tiltX, tiltY from its feet; squash -0.5..0.5 (above 0 = flatter); swayX = how
    //   many pixels the top of it leans; alpha; grow = drawn larger than it is
    draw(ctx, x, y, fx) {
      if (!this.paper) this.repaint();
      const p = this.paper;
      if (!p) return false;
      const k = this.dpr, w = p.w / k, h = p.h / k, ox = p.ox / k, oy = p.oy / k;
      const f = fx || {}, g = (f.grow || 1) * (1 - 0.48 * this.smallness), q = f.squash || 0;
      const plain = !f.tilt && !q && !f.swayX && Math.abs(g - 1) < 0.004;
      if (plain && f.alpha == null) {
        ctx.drawImage(p.canvas, 0, 0, p.w, p.h, Math.round((x - ox) * k) / k, Math.round((y - oy) * k) / k, w, h);
        return true;
      }
      ctx.save();
      if (f.alpha != null) ctx.globalAlpha *= f.alpha;
      ctx.translate(x, y);
      if (f.tilt) {
        ctx.translate(f.tiltX || 0, f.tiltY || 0);
        ctx.rotate(f.tilt);
        ctx.translate(-(f.tiltX || 0), -(f.tiltY || 0));
      }
      if (q || g !== 1) ctx.scale((1 + q * 0.55) * g, (1 - q) * g);
      if (!f.swayX) {
        ctx.drawImage(p.canvas, 0, 0, p.w, p.h, -ox, -oy, w, h);
      } else {
        // The feet stay, the higher the further it leans: in thin slices, each a little more to the side.
        const step = Math.max(1, Math.round(2 * k)), tall = Math.max(1, this.tall() * k);
        for (let top = 0; top < p.h; top += step) {
          const up = clamp((p.oy - top) / tall, 0, 1.3), s = Math.min(step, p.h - top);
          ctx.drawImage(p.canvas, 0, top, p.w, s, -ox + f.swayX * up * up, top / k - oy, w, s / k + 0.25);
        }
      }
      ctx.restore();
      return true;
    }
    // Everything a picture of it at x, y can touch.
    bounds(x, y) {
      const p = this.paper, k = this.dpr;
      if (!p) return { left: x, right: x, top: y, bottom: y };
      return { left: x - p.ox / k - 2, right: x + (p.w - p.ox) / k + 2, top: y - p.oy / k - 2, bottom: y + (p.h - p.oy) / k + 2 };
    }
    // Engines fill a canvas of their own here.
    paint() {
      return null;
    }
    sheet(w, h) {
      if (!this.canvas) {
        this.canvas = makeCanvas();
        this.pen = this.canvas.getContext('2d', { willReadFrequently: this.readsBack === true });
      }
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      } else {
        this.pen.clearRect(0, 0, w, h);
      }
      return this.pen;
    }

    // ---- sizes, in CSS pixels
    tall() {
      return 56 * this.scale;
    }
    wide() {
      return 52 * this.scale;
    }
    // Where the pointer is, from its feet, when it has come as near as it wants: so far to the side it looks to, so far
    // down. A pointer kept at that height leads it along a straight floor.
    reach() {
      return 24 * this.scale;
    }
    level() {
      return 0;
    }
    // Speeds of the pointer at which it strolls and at which it runs.
    pace() {
      return 52 * this.scale;
    }
    dash() {
      return 210 * this.scale;
    }
    lying() {
      return LYING.has(this.act);
    }
    // What a hand can touch, from its feet.
    box() {
      const h = this.tall() * (this.lying() ? 0.62 : 1), w = this.wide();
      return { left: -w / 2, right: w / 2, top: -h, bottom: 5 * this.scale };
    }
    // The middle of its head, from its feet, and half of how wide it is.
    head() {
      const h = this.tall() * (this.lying() ? 0.34 : 0.68);
      return { x: this.facing * 0.24 * this.wide(), y: -h, r: 0.24 * this.tall() };
    }
    // Seconds until it lies down when nothing happens.
    sleepy() {
      return 20;
    }
    free() {}
  }

  // An engine whose pictures come out of WebAssembly memory as plain RGBA.
  function putPixels(pet, memory, at, w, h) {
    const pen = pet.sheet(w, h);
    pen.putImageData(new ImageData(new Uint8ClampedArray(memory.buffer, at, w * h * 4), w, h), 0, 0);
    return pet.canvas;
  }

  // The .wasm files lie beside this script. Tests bring their own way to read them.
  const HERE = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';
  let fetchWasm = async (name) => {
    const r = await fetch(new URL(`wasm/${name}.wasm`, HERE));
    if (!r.ok) throw new Error(`${name}.wasm: ${r.status}`);
    return r.arrayBuffer();
  };
  async function instantiate(name, imports = {}) {
    const { instance } = await WebAssembly.instantiate(await fetchWasm(name), imports);
    return instance.exports;
  }

  // Drawing is the expensive part. New pictures may take only so much of the time, so a slow computer shows fewer of them
  // and everything still moves with every frame (the same idea as in dotkin's home.html).
  const SHARE = 0.4, MOST = 24; // of the time; milliseconds it can save up
  let purse = MOST;

  const Pets = {
    // New pictures for those that are due, for the one that has waited longest first. To be called once a frame. One that has
    // no picture at all gets it in any case: without it nobody knows where it will be drawn (see bounds).
    refresh(pets, dt) {
      purse = Math.min(MOST, purse + dt * 1000 * SHARE);
      const due = (p) => Math.min(1e6, p.paper ? p.due() : 1e9), waiting = pets.filter((p) => p.due() >= 1).sort((a, b) => !b.paper - !a.paper || due(b) - due(a));
      for (const p of waiting) {
        if (purse <= 0 && p.paper) break;
        const t = performance.now();
        p.repaint();
        purse -= performance.now() - t + p.work;
      }
      return waiting.length;
    },
    Pet,
    ENGINES,
    clamp,
    makeCanvas,
    putPixels,
    instantiate,
    useFetch(fn) {
      fetchWasm = fn;
    },
    add(name, engine) {
      engine.ready = false;
      ENGINES[name] = engine;
    },
    has(name) {
      return !!ENGINES[name] && !ENGINES[name].failed;
    },
    // Loads an engine once; later calls get the same promise. (The marks tell the tests how long a start takes.)
    load(name) {
      const e = ENGINES[name];
      if (!e) return Promise.reject(new Error(`no pet engine "${name}"`));
      if (!e.loading) {
        performance.mark(`${name} wanted`);
        e.loading = Promise.resolve(e.load ? e.load() : null).then(
          () => {
            e.ready = true;
            performance.mark(`${name} there`);
          },
          (error) => {
            e.failed = true;
            e.why = String((error && error.message) || error);
            console.error(`The ${name} pets cannot be loaded:`, e.why);
            throw error;
          }
        );
      }
      return e.loading;
    },
    // Is one of them being loaded just now?
    loading: () => Object.values(ENGINES).some((e) => e.loading && !e.ready && !e.failed),
    engineOf(spec) {
      return spec.engine || 'clay';
    },
    // A pet, or null as long as its engine is not loaded (it starts loading then).
    make(spec, options) {
      const name = Pets.engineOf(spec), e = ENGINES[name];
      if (!e) return null;
      if (!e.ready) {
        Pets.load(name).catch(() => {});
        return null;
      }
      return e.make(spec, options || {});
    },
    // A still picture for lists: { canvas, w, h }. Null until the engine is there.
    portrait(spec, options) {
      const e = ENGINES[Pets.engineOf(spec)];
      return e && e.ready && e.portrait ? e.portrait(spec, options || {}) : null;
    }
  };

  globalScope.Pets = Pets;
})(typeof window !== 'undefined' ? window : globalThis);
