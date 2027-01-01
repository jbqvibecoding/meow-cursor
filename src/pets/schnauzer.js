// The schnauzer of pet-cursor-win behind the common interface. Drawn by engines/schnauzer (WebAssembly, MIT).
(function (globalScope) {
  const { Pets } = globalScope;
  const UNIT = 0.8; // pixels for one unit of the dog at scale 1
  const SIN_E = 0.3746066, COS_E = 0.9271839;
  // The picture, in units, and where in it the dog stands: room for its widest clip, and for the Z's above it
  const W = 188, H = 172, OX = 94, OY = 140;
  const LOW = 6; // one looks down on it, so its front paws come below the line it stands on: this much more than with others
  let wasm = null;

  const CLIPS = [
    'idle', 'walk', 'run', 'sit', 'busy', 'sleep', 'sleep', 'wake', 'swat', 'swat', 'swat', 'dizzy', 'purr', 'stretch', 'meow', 'roll',
    'loaf', 'loaf', 'groom', 'sit', 'groom', 'sit', 'stretch', 'play', 'play', 'play', 'play'
  ];
  const DOWN = new Set([5, 6, 16, 17]); // lies down, sleeps, sploots, belly up

  class SchnauzerPet extends Pets.Pet {
    constructor(spec, options) {
      super(spec, options);
      this.me = wasm.room();
      if (this.me < 0) throw new Error('too many schnauzers at once');
      wasm.arrive(this.me, this.ex, this.ey, UNIT * this.scale);
      this.maxRate = 40; // its picture is the most work of all
      this.told = new Float32Array(24);
      wasm.area(this.me, -1e5, -1e5, 2e5, 2e5); // it may go anywhere
      this.step(0.016);
    }
    onPointer(x, y) {
      this.seen = [x, y];
      wasm.pointer(this.me, x, y);
    }
    press(button) {
      wasm.press(this.me, button, 1);
    }
    release(button) {
      wasm.press(this.me, button, 0);
    }
    wheel(amount) {
      wasm.wheel(this.me, amount);
    }
    volume(kind, loud) {
      wasm.meow(this.me, loud == null ? 0.7 : loud);
    }
    setScale(scale) {
      super.setScale(scale);
      wasm.resize(this.me, UNIT * scale);
    }
    onStep(dt) {
      const at = wasm.step(this.me, dt, this.isBusy ? 1 : 0);
      this.told.set(new Float32Array(wasm.memory.buffer, at, 24));
      const t = this.told;
      this.ex = t[0];
      this.ey = t[1];
      this.yaw = t[3];
      this.clip = t[4];
      if (Math.abs(Math.sin(this.yaw)) > 0.12) this.facing = Math.sin(this.yaw) > 0 ? 1 : -1;
      const act = CLIPS[this.clip];
      this.calm = (act === 'idle' || act === 'sit' || act === 'sleep' || act === 'loaf') && this.actFor > 1.2 && t[13] === 0;
      return act;
    }
    paint() {
      const u = UNIT * this.scale * this.dpr, w = Math.ceil(W * u), h = Math.ceil(H * u), ox = OX * u, oy = OY * u;
      const at = wasm.picture(this.me, w, h, ox, oy, u, this.style.presetId === 'line' ? 1 : 0, this.shadow ? 1 : 0);
      return { canvas: Pets.putPixels(this, wasm.memory, at, w, h), w, h, ox, oy: oy + LOW * u };
    }
    tall() {
      return 68 * UNIT * this.scale;
    }
    wide() {
      return 62 * UNIT * this.scale;
    }
    lying() {
      return DOWN.has(this.clip);
    }
    dozing() {
      return this.clip === 6;
    }
    // It lies down in one of two ways. Flat on its belly it stays awake for ever, so a nudge makes it try again.
    nap() {
      const [x, y] = this.seen || [this.ex, this.ey];
      for (let t = 0; t < 400 && this.clip !== 6; t += 0.05) {
        if (this.clip === 16) wasm.pointer(this.me, x + 12, y);
        this.step(0.05);
        wasm.pointer(this.me, x, y);
      }
    }
    reach() {
      return 41.8 * UNIT * this.scale;
    }
    pace() {
      return 70 * UNIT * this.scale;
    }
    dash() {
      return 250 * UNIT * this.scale;
    }
    sleepy() {
      return 55;
    }
    head() {
      const u = UNIT * this.scale, ahead = 24, high = this.lying() ? 20 : 47, yaw = this.yaw || 0;
      return { x: Math.sin(yaw) * ahead * u, y: -(high * COS_E - Math.cos(yaw) * ahead * SIN_E + LOW) * u, r: 17 * u };
    }
    free() {
      wasm.leave(this.me);
      this.me = -1;
    }
  }

  const specs = [
    {
      id: 'schnauzer:schnauzer',
      engine: 'schnauzer',
      number: 0,
      category: 'dogs',
      voice: 'schnauzer',
      prop: 'dalmatian',
      nameEn: 'Schnauzer',
      nameZh: '雪纳瑞',
      colours: [
        { id: 'soft', labelEn: 'Soft 3D', labelZh: '软毛 3D', primary: '#7A7E86' },
        { id: 'line', labelEn: 'Line art', labelZh: '手绘线稿', primary: '#F6F6F3' }
      ],
      temper: { keen: 0.9, slow: 0.2 }
    }
  ];

  Pets.add('schnauzer', {
    specs,
    async load() {
      wasm = await Pets.instantiate('schnauzer');
    },
    make: (spec, options) => new SchnauzerPet(spec, options),
    portrait(spec, options) {
      const k = (options.dpr || 1) * (options.scale || 1) * UNIT, w = Math.ceil(W * k), h = Math.ceil(H * k);
      const at = wasm.pose_picture(3, 0.8, -0.6, w, h, OX * k, OY * k, k, options.style && options.style.presetId === 'line' ? 1 : 0);
      const holder = { sheet: Pets.Pet.prototype.sheet };
      return { canvas: Pets.putPixels(holder, wasm.memory, at, w, h), w, h, ox: OX * k, oy: OY * k };
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
