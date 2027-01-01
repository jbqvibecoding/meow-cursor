// Every pet in every pose on one picture, to look at. Each pose comes about the way it does in the app: by what the pointer does.
// ?pets=dotkin,tabby  only these engines or ids   ?scale=1.5   ?dpr=2   ?dark
PlushPainter.easy = Infinity; // all of them at their best, however slow this computer is

(async () => {
  const q = new URLSearchParams(location.search), only = (q.get('pets') || '').split(',').filter(Boolean);
  const scale = +(q.get('scale') || 1), dpr = +(q.get('dpr') || 1), dark = q.has('dark');
  const { Pets, MeowRenderer } = window;
  MeowRenderer.setSpriteBaseUrl('../../src/assets/sprites');

  const until = (pet, test, most) => {
    for (let t = 0; t < most; t += 1 / 60) {
      pet.step(1 / 60);
      if (test(pet)) return true;
    }
    return false;
  };
  const wait = (pet, seconds) => until(pet, () => false, seconds);
  const here = (pet) => ({ x: pet.pointerX, y: pet.pointerY });
  // Moves the pointer on for a while at so many pixels a second.
  const go = (pet, vx, vy, seconds) => {
    const p = here(pet);
    for (let t = 0; t < seconds; t += 1 / 60) {
      p.x += vx / 60;
      p.y += vy / 60;
      pet.pointer(p.x, p.y);
      pet.step(1 / 60);
    }
  };
  const settle = (pet) => until(pet, (p) => p.act === 'idle', 6);

  const POSES = {
    stand: (p) => { go(p, -p.pace(), 0, 0.6); settle(p); wait(p, 0.6); },
    'walk left': (p) => go(p, -p.pace(), 0, 1.3),
    'walk right': (p) => go(p, p.pace(), 0, 1.45),
    run: (p) => go(p, p.dash() * 1.25, 0, 0.9),
    sit: (p) => { settle(p); until(p, (x) => x.act === 'sit' || x.act === 'loaf', 12); wait(p, 1); },
    sleep: (p) => { until(p, (x) => x.act === 'sleep', 140); wait(p, 3); },
    swat: (p) => { settle(p); wait(p, 0.3); p.press(0); wait(p, 0.06); p.release(0); wait(p, 0.07); },
    roll: (p) => { settle(p); for (let i = 0; i < 5; i++) { p.wheel(120); wait(p, 0.06); } },
    dizzy: (p) => {
      settle(p);
      const at = here(p);
      for (let i = 0; i < 90 && p.act !== 'dizzy'; i++) {
        p.pointer(at.x + 150 * Math.sin(i * 0.75), at.y);
        p.step(1 / 60);
      }
      for (let i = 0; i < 20; i++) {
        p.pointer(at.x + 150 * Math.sin(i * 0.75), at.y);
        p.step(1 / 60);
      }
    },
    drag: (p) => { settle(p); p.press(0); go(p, 90, -20, 1); },
    stroked: (p) => {
      settle(p);
      for (let i = 0; i < 200; i++) {
        const h = p.head();
        p.stroke(1, Math.sin(i / 20), p.x + h.x + 8 * Math.sin(i / 7), p.y + h.y);
        p.step(1 / 60);
      }
    },
    carried: (p) => { go(p, -p.pace(), 0, 0.8); settle(p); },
    'carried, run': (p) => { go(p, -p.dash() * 1.25, 0, 0.9); },
    'carried, drag': (p) => { settle(p); p.press(0); go(p, -90, -20, 1); }
  };

  const pets = Pets.all.filter((s) => !only.length || only.includes(s.engine || 'clay') || only.includes(s.id));
  const names = Object.keys(POSES), W = Math.round(112 * scale), H = Math.round(112 * scale), LEFT = 118, TOP = 22;
  const sheet = document.getElementById('sheet'), ctx = sheet.getContext('2d');
  sheet.width = (LEFT + names.length * W) * dpr;
  sheet.height = (TOP + pets.length * H) * dpr;
  sheet.style.width = sheet.width / dpr + 'px';
  ctx.scale(dpr, dpr);
  ctx.fillStyle = dark ? '#22262e' : '#e9edf2';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.font = '12px sans-serif';
  const ink = dark ? '#cfd6e2' : '#333a45';
  names.forEach((n, i) => { ctx.fillStyle = ink; ctx.fillText(n, LEFT + i * W + 6, 15); });

  // All of a picture has to lie inside the bounds of the pet: the app wipes nothing else, and the rest would stay on the screen.
  const WIDE = Math.round(360 * scale), probe = Object.assign(document.createElement('canvas'), { width: WIDE, height: WIDE }).getContext('2d', { willReadFrequently: true });
  const sticksOut = (pet) => {
    const x = WIDE / 2, y = WIDE * 0.65;
    probe.clearRect(0, 0, WIDE, WIDE);
    pet.draw(probe, x, y);
    const b = pet.bounds(x, y), { data } = probe.getImageData(0, 0, WIDE, WIDE);
    let most = 0;
    for (let i = 3, n = 0; i < data.length; i += 4, n++) {
      if (data[i]) most = Math.max(most, Math.floor(b.left) - (n % WIDE), (n % WIDE) + 1 - Math.ceil(b.right), Math.floor(b.top) - ((n / WIDE) | 0), ((n / WIDE) | 0) + 1 - Math.ceil(b.bottom));
    }
    return most;
  };

  const problems = [], took = {};
  for (const e of new Set(pets.map(Pets.engineOf))) {
    try {
      const t = performance.now();
      await Pets.load(e);
      took[e] = [Math.round(performance.now() - t) + ' ms to load'];
    } catch (error) {
      problems.push(`${e}: ${error.message}`);
    }
  }
  // The clay pets are pictures: they are there when nothing new has come for a moment.
  if (pets.some((s) => Pets.engineOf(s) === 'clay')) {
    let last = performance.now();
    MeowRenderer.preloadAllSprites();
    MeowRenderer.onSpriteLoaded(() => { last = performance.now(); });
    while (performance.now() - last < 1200) await new Promise((r) => setTimeout(r, 100));
  }

  for (const [row, spec] of pets.entries()) {
    const top = TOP + row * H, floor = top + H * 0.79, cost = [];
    ctx.fillStyle = dark ? '#2c313b' : '#dfe4eb';
    if (row % 2) ctx.fillRect(0, top, sheet.width, H);
    ctx.fillStyle = ink;
    ctx.fillText(spec.nameEn, 6, top + H / 2);
    ctx.fillText(spec.id, 6, top + H / 2 + 15);
    for (const [column, name] of names.entries()) {
      let pet = null;
      try {
        pet = Pets.make(spec, { scale, dpr, x: 300, y: 300 });
        if (!pet) continue;
        wait(pet, 0.2);
        POSES[name](pet);
        const x = LEFT + (column + 0.5) * W, t = performance.now(), h = pet.head();
        const fx = name.startsWith('carried') ? { tilt: pet.facing * -1.15, tiltX: h.x * 0.7, tiltY: h.y * 0.9 } : undefined;
        if (fx) pet.shadow = false;
        pet.repaint();
        if (!pet.draw(ctx, x, floor, fx)) problems.push(`${spec.id} ${name}: nothing drawn`);
        cost.push(performance.now() - t);
        const out = sticksOut(pet);
        if (out) problems.push(`${spec.id} ${name}: ${out} pixels outside of its bounds`);
        if (q.has('boxes')) {
          const b = pet.box();
          ctx.strokeStyle = '#d33';
          ctx.strokeRect(x + b.left, floor + b.top, b.right - b.left, b.bottom - b.top);
          ctx.strokeStyle = '#27c';
          ctx.beginPath();
          ctx.arc(x + h.x, floor + h.y, h.r, 0, 7);
          ctx.stroke();
        }
        ctx.fillStyle = dark ? '#8f9bb0' : '#76808f';
        ctx.fillText(pet.act, x - W / 2 + 5, top + H - 4);
      } catch (error) {
        problems.push(`${spec.id} ${name}: ${error.message}`);
      }
      if (pet) pet.free();
    }
    (took[Pets.engineOf(spec)] = took[Pets.engineOf(spec)] || []).push(+(cost.reduce((a, b) => a + b, 0) / cost.length).toFixed(1));
    await new Promise((r) => setTimeout(r, 0));
  }
  window.sheetResult = { pets: pets.length, problems, took };
  document.title = `${problems.length ? 'FAILED' : 'OK'} ${JSON.stringify(window.sheetResult)}`;
})().catch((error) => {
  window.sheetResult = { problems: [String(error.stack || error)] };
  document.title = `FAILED ${error.stack || error}`;
});
