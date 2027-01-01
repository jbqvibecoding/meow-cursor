// The six 3D plush pets of Puwpet behind the common interface: engines/puwpet (WebAssembly, MIT) moves their bones,
// src/pets/puwpet-shader.js draws them with WebGL2.
(function (globalScope) {
  const { Pets } = globalScope;
  const UNIT = 0.72; // pixels for one unit of the skeleton at scale 1: Puwpet's own medium size
  const W = 148, H = 140; // its picture, in units
  const pause = () => new Promise((r) => setTimeout(r, 30));
  let wasm = null, painter = null, feet = 32.05;

  const ACTS = [
    'idle', 'walk', 'run', 'sit', 'sleep', 'wake', 'stretch', 'swat', 'swat', 'swat', 'drag', 'purr', 'roll', 'dizzy', 'busy', 'type', 'petted', 'petted'
  ];
  const BLISS = 17, NUMBERS = 166 * 4, SHADOW = 105 * 4 + 3;

  // A picture of it with u pixels for each unit. skeleton(w, h, u) = where the engine has put its numbers
  function paintInto(pet, skeleton, u, shadow, manner) {
    const w = Math.ceil(W * u), h = Math.ceil(H * u), { simple, size } = manner, sw = Math.ceil(w * size), sh = Math.ceil(h * size);
    const numbers = new Float32Array(wasm.memory.buffer, skeleton(sw, sh, u * size), NUMBERS);
    if (!shadow) numbers[SHADOW] = -1e6; // "the shadow does not reach further back than this"
    const from = painter.draw(numbers, sw, sh, simple);
    if (!from) return null;
    pet.sheet(w, h).drawImage(from.canvas, from.x, from.y, sw, sh, 0, 0, w, h);
    return { canvas: pet.canvas, w, h, ox: w / 2, oy: h / 2 + feet * u };
  }

  class PlushPet extends Pets.Pet {
    constructor(spec, options) {
      super(spec, options);
      this.me = wasm.room();
      if (this.me < 0) throw new Error('too many plush pets at once');
      wasm.arrive(this.me, spec.number, this.ex, this.ey, UNIT * this.scale);
      this.told = new Float32Array(16);
      this.hand = null;
      this.onPointer(this.ex, this.ey);
      this.step(0.016);
    }
    onPointer(x, y) {
      this.px = x;
      this.py = y;
    }
    press(button) {
      wasm.press(this.me, button, 1);
    }
    release(button) {
      wasm.press(this.me, button, 0);
    }
    wheel(amount) {
      wasm.wheel(this.me, amount / 120);
    }
    typed() {
      wasm.typed(this.me);
    }
    // It knows hands by itself: it stands still, purrs, and after a while lies on its back.
    stroke(much, lean, x, y) {
      super.stroke(much);
      this.hand = much > 0.02 && x != null ? { x: x - this.offX, y: y - this.offY } : null;
    }
    setScale(scale) {
      super.setScale(scale);
      wasm.resize(this.me, UNIT * scale);
    }
    onStep(dt) {
      const at = this.hand || { x: this.px, y: this.py };
      wasm.pointer(this.me, at.x, at.y, this.hand ? 1 : 0);
      this.told.set(new Float32Array(wasm.memory.buffer, wasm.step(this.me, dt, this.isBusy ? 1 : 0), 16));
      const t = this.told;
      this.ex = t[0];
      this.ey = t[1];
      this.raw = t[2];
      this.calm = t[6] > 0;
      feet = t[13];
      const c = Math.cos(t[4]);
      if (Math.abs(c) > 0.12) this.facing = c > 0 ? 1 : -1;
      return ACTS[this.raw];
    }
    paint() {
      const u = UNIT * this.scale * this.dpr, manner = painter.manner(W * u * H * u);
      this.work = manner.work;
      return paintInto(this, (w, h, k) => wasm.picture(this.me, w, h, k, this.style.presetId === 'flat' ? 1 : 0), u, this.shadow, manner);
    }
    tall() {
      return 72 * UNIT * this.scale;
    }
    wide() {
      return 66 * UNIT * this.scale;
    }
    lying() {
      return this.act === 'sleep' || this.raw === BLISS;
    }
    dozing() {
      return this.act === 'sleep'; // on its back it is not asleep, only happy
    }
    reach() {
      return 26 * UNIT * this.scale;
    }
    pace() {
      return 74 * UNIT * this.scale;
    }
    dash() {
      return 290 * UNIT * this.scale;
    }
    sleepy() {
      return 25;
    }
    head() {
      const u = UNIT * this.scale, t = this.told;
      return { x: t[9] * u, y: -(t[10] + feet) * u, r: 18 * u };
    }
    free() {
      wasm.leave(this.me);
      this.me = -1;
    }
  }

  const spec = (number, key, nameEn, nameZh, category, voice, prop, primary) => ({
    id: `puwpet:${key}`,
    engine: 'puwpet',
    number,
    category,
    voice,
    prop,
    nameEn,
    nameZh,
    colours: [
      { id: 'soft', labelEn: 'Soft light', labelZh: '柔光', primary },
      { id: 'flat', labelEn: 'Cartoon light', labelZh: '卡通光', primary }
    ],
    temper: { keen: category === 'dogs' ? 0.9 : 0.7, slow: 0.25 }
  });
  const specs = [
    spec(0, 'siamese', 'Plush Siamese', '毛绒暹罗', 'cats', 'cat', 'siamese', '#E9DAC2'),
    spec(1, 'black', 'Plush black cat', '毛绒黑猫', 'cats', 'cat', 'shorthair', '#2E2A35'),
    spec(2, 'orange', 'Plush orange cat', '毛绒橘猫', 'cats', 'cat', 'tabby', '#F0A24B'),
    spec(3, 'tuxedo', 'Plush tuxedo cat', '毛绒奶牛猫', 'cats', 'cat', 'calico', '#2B2833'),
    spec(4, 'corgi', 'Plush corgi', '毛绒柯基', 'dogs', 'dog', 'corgi', '#EE9A48'),
    spec(5, 'husky', 'Plush husky', '毛绒哈士奇', 'dogs', 'dog', 'dalmatian', '#565B68')
  ];

  Pets.add('puwpet', {
    specs,
    async load() {
      wasm = await Pets.instantiate('puwpet');
      if (wasm.numbers() !== NUMBERS) throw new Error(`the skeleton has ${wasm.numbers()} numbers, the shader reads ${NUMBERS}`);
      if (!globalScope.PlushPainter) return; // tests move them without drawing them
      painter = new globalScope.PlushPainter(Pets.makeCanvas);
      // On Windows the shaders take a second or two to compile, and they do so at every start.
      while (!painter.check()) {
        if (painter.failed) throw new Error(painter.why || 'no WebGL2');
        await pause();
      }
      performance.mark('puwpet compiled');
      await painter.warm(new Float32Array(wasm.memory.buffer, wasm.pose_picture(0, 3, 2, -2.52, 32, 32, 0.22, 0), NUMBERS), pause);
    },
    make: (s, options) => new PlushPet(s, options),
    portrait(s, options) {
      const u = (options.dpr || 1) * (options.scale || 1) * UNIT, { simple } = painter.manner(W * u * H * u);
      const skeleton = (w, h, k) => wasm.pose_picture(s.number, 3, 2, -2.52, w, h, k, options.style && options.style.presetId === 'flat' ? 1 : 0);
      return paintInto({ sheet: Pets.Pet.prototype.sheet }, skeleton, u, true, { simple, size: 1 });
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
