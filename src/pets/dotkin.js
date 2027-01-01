// The seven animals of dotkin behind the common interface. They are drawn by engines/dotkin (WebAssembly).
//
// This file and src/pets/wasm/dotkin.wasm are under dotkin's own licence, not MIT: free to use, change and share, but never
// sold or part of something that is sold. See engines/dotkin/LICENSE. Without the two files the app works the same, only
// without these animals.
(function (globalScope) {
  const { Pets } = globalScope;
  const UNIT = 0.65; // pixels for one unit of the animal at scale 1: dotkin's own medium size
  const SIN_E = 0.5, COS_E = 0.8660254;
  let wasm = null, memory = null;
  const names = new Map();

  // How each one is, from dotkin's src/home/pets.js: pace and fast = units a second it strolls and runs, keen = how
  // readily it goes after things, slow = seconds it thinks first, heavy = one big paw at a time, lazy = it soon has enough. room = how far its picture ever
  // reaches from its feet, in units: to the sides, up, down (measured, with everything it can wear)
  const ANIMALS = [
    { key: 'void_eater', nameEn: 'Void Eater', nameZh: '噬空猫', voice: 'cat', category: 'cats', prop: 'shorthair', pace: 46, fast: 205, keen: 1, slow: 0, sleepy: 43, room: [100, 140, 30] },
    { key: 'miko', nameEn: 'Miko', nameZh: '大懒猫 Miko', voice: 'cat', category: 'cats', prop: 'siamese', pace: 38, fast: 96, keen: 0.4, slow: 0.6, heavy: true, lazy: true, sleepy: 60, room: [100, 126, 38] },
    { key: 'fox', nameEn: 'Fox', nameZh: '狐狸', voice: 'cat_high', category: 'wild', prop: 'fox', pace: 42, fast: 150, keen: 0.7, slow: 0.25, sleepy: 14, room: [80, 124, 30] },
    { key: 'dog', nameEn: 'Dog', nameZh: '小狗', voice: 'dog', category: 'dogs', prop: 'corgi', pace: 42, fast: 150, keen: 0.9, slow: 0.25, sleepy: 14, room: [70, 110, 27] },
    { key: 'rabbit', nameEn: 'Rabbit', nameZh: '兔子', voice: 'squeak', category: 'small', prop: 'bunny', pace: 42, fast: 150, keen: 0.7, slow: 0.25, sleepy: 14, room: [56, 118, 22] },
    { key: 'hamster', nameEn: 'Hamster', nameZh: '仓鼠', voice: 'squeak', category: 'small', prop: 'hamster', pace: 42, fast: 150, keen: 0.7, slow: 0.25, sleepy: 14, room: [50, 78, 21] },
    { key: 'capybara', nameEn: 'Capybara', nameZh: '水豚', voice: 'squeak', category: 'small', prop: 'capybara', pace: 36, fast: 120, keen: 0.35, slow: 0.6, lazy: true, sleepy: 14, room: [70, 92, 25] }
  ];
  const ACTS = {
    rest: 'idle', walk: 'walk', run: 'run', click: 'swat', drag: 'drag', wheel: 'roll', wait: 'busy', sleep: 'sleep', shaken: 'dizzy',
    stretches: 'stretch', pushes: 'drag', biscuits: 'busy', woken: 'wake', stands: 'idle', nods: 'sit', dreams: 'sleep', sleeps: 'sleep',
    stops: 'idle', 'sits down': 'sit', sits: 'sit', 'void ball': 'loaf', 'on watch': 'loaf'
  };
  const text = (at) => {
    const b = new Uint8Array(memory.buffer, at);
    return new TextDecoder().decode(b.slice(0, b.indexOf(0)));
  };
  const word = (at) => {
    if (!names.has(at)) names.set(at, text(at));
    return names.get(at);
  };

  class DotkinPet extends Pets.Pet {
    constructor(spec, options) {
      super(spec, options);
      this.me = wasm.room();
      if (this.me < 0) throw new Error('too many dotkin animals at once');
      this.bows = true;
      wasm.arrive(this.me, spec.number, this.ex, this.ey, (Math.random() * 1e6) | 0);
      this.h = [0, 1, 2].map((i) => wasm.head(this.me, i));
      this.dress();
      this.onPointer(this.ex, this.ey);
      this.step(0.016);
    }
    dress() {
      const st = this.style, items = Pets.ENGINES.dotkin.wardrobe;
      const has = (place) => items.findIndex((i) => st.wears && i.place === place && i.key === st.wears[place]); // -1 = nothing
      const colour = (this.spec.colours || []).findIndex((c) => c.id === st.presetId);
      wasm.dress(this.me, has('neck'), has('head'), has('face'), Math.max(0, colour));
      this.paperAge = Infinity;
    }
    onPointer(x, y) {
      this.px = x;
      this.py = y;
    }
    press(button) {
      wasm.touch(this.me, button === 1 ? 1 : button === 2 ? 2 : 7);
    }
    release(button) {
      if (button === 0) wasm.touch(this.me, 8);
    }
    wheel(amount) {
      wasm.wheel(this.me, amount / 120);
    }
    busy(on) {
      wasm.touch(this.me, on ? 5 : 6);
    }
    small(on) {
      wasm.small(this.me, on ? 1 : 0); // it does that itself
    }
    stroke(much, lean) {
      super.stroke(much);
      wasm.stroke(this.me, much, lean || 0);
    }
    eat(much, low) {
      super.eat(much);
      wasm.eat(this.me, much, low == null ? 1 : low);
    }
    onStep(dt) {
      wasm.lead(this.me, dt, this.px, this.py, UNIT * this.scale, 1);
      this.ex = wasm.tell(this.me, 0);
      this.ey = wasm.tell(this.me, 1);
      this.calm = wasm.tell(this.me, 2) > 0;
      this.yaw = wasm.tell(this.me, 3);
      this.unit = wasm.tell(this.me, 4);
      if (Math.abs(Math.sin(this.yaw)) > 0.12) this.facing = Math.sin(this.yaw) > 0 ? 1 : -1;
      return ACTS[word(wasm.doing(this.me))] || 'idle';
    }
    paint() {
      const u = UNIT * this.scale * this.dpr, [side, up, down] = this.spec.temper.room;
      const ox = Math.ceil(side * u), oy = Math.ceil(up * u), w = ox * 2, h = oy + Math.ceil(down * u);
      const at = wasm.picture(this.me, w, h, ox, oy, this.dpr, 0, this.shadow ? 1 : 0);
      return { canvas: Pets.putPixels(this, memory, at, w, h), w, h, ox, oy };
    }
    tall() {
      return (this.h[1] + this.h[0]) * 1.02 * UNIT * this.scale;
    }
    wide() {
      return Math.max(58, this.h[1]) * UNIT * this.scale;
    }
    reach() {
      return 18 * UNIT * this.scale;
    }
    pace() {
      return this.spec.temper.pace * UNIT * this.scale;
    }
    dash() {
      return Math.max(175, this.spec.temper.fast) * UNIT * this.scale;
    }
    sleepy() {
      return this.spec.temper.sleepy;
    }
    head() {
      const u = this.unit || UNIT * this.scale, [half, high, ahead] = this.h, low = this.lying() ? 0.45 : 1;
      return { x: Math.sin(this.yaw) * ahead * u, y: -(high * low * COS_E - Math.cos(this.yaw) * ahead * SIN_E) * u, r: half * u };
    }
    free() {
      wasm.leave(this.me);
      this.me = -1;
    }
  }

  const specs = ANIMALS.map((a, number) => ({
    id: `dotkin:${a.key}`,
    engine: 'dotkin',
    number,
    category: a.category,
    voice: a.voice,
    prop: a.prop,
    nameEn: a.nameEn,
    nameZh: a.nameZh,
    colours: a.key === 'fox' ? [
      { id: 'own', labelEn: 'Natural', labelZh: '本色', primary: '#E06B2A' },
      { id: 'snow', labelEn: 'Snow', labelZh: '雪色', primary: '#EDEAF0' },
      { id: 'night', labelEn: 'Night', labelZh: '夜色', primary: '#4C4A63' }
    ] : [],
    temper: a
  }));

  Pets.add('dotkin', {
    specs,
    // What they can wear, in the order of the engine's wardrobe
    wardrobe: [
      { place: 'neck', key: 'bell', labelEn: 'Bell collar', labelZh: '铃铛项圈' },
      { place: 'neck', key: 'bow', labelEn: 'Bow', labelZh: '蝴蝶结' },
      { place: 'neck', key: 'scarf', labelEn: 'Scarf', labelZh: '围巾' },
      { place: 'head', key: 'crown', labelEn: 'Little crown', labelZh: '小皇冠' },
      { place: 'face', key: 'glasses', labelEn: 'Round glasses', labelZh: '圆眼镜' }
    ],
    async load() {
      wasm = await Pets.instantiate('dotkin', { env: { expf: Math.exp, atan2f: Math.atan2, powf: Math.pow } });
      memory = wasm.memory;
      wasm.__wasm_call_ctors();
      const there = text(wasm.roster()).trim().split('\n').map((l) => l.split('|')[0]);
      specs.forEach((s, i) => {
        if (there[i] !== s.temper.key) throw new Error(`dotkin's roster has changed: ${there.join(' ')}`);
      });
    },
    make: (spec, options) => new DotkinPet(spec, options),
    portrait(spec, options) {
      const pet = new DotkinPet(spec, { ...options, x: 0, y: 0 });
      for (let i = 0; i < 90; i++) pet.step(0.03);
      const p = pet.paint();
      pet.free();
      return p;
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
