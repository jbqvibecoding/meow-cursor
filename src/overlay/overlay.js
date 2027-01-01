// One transparent, click-through page per screen. Everything the app shows on the desktop is drawn here.
(function () {
  const canvas = document.getElementById('overlayCanvas');
  const ctx = canvas.getContext('2d');

  const params = new URLSearchParams(window.location.search);
  const display = {
    x: Number(params.get('x') || 0),
    y: Number(params.get('y') || 0),
    width: Number(params.get('w') || window.innerWidth),
    height: Number(params.get('h') || window.innerHeight),
    isPrimary: params.get('primary') === '1'
  };
  const { Pets, PointerPet, MeowConfig, MeowRenderer } = window;
  Pets.load('clay'); // its props are on every pointer

  const pointerPet = new PointerPet(display, display.isPrimary);
  let settings = null;

  // Only what was drawn on is wiped again: a whole 4K screen in every frame would be most of the work.
  let wipe = null, wipeAll = false;

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(Math.max(1, window.innerWidth) * dpr);
    canvas.height = Math.round(Math.max(1, window.innerHeight) * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (pointerPet.pet) pointerPet.pet.setDpr(dpr);
    wipe = null;
    wipeAll = false;
    wake();
  }

  function applySettings(next) {
    settings = MeowConfig.complete(next);
    pointerPet.configure(settings);
    wake();
  }

  // ---- the clock. While something happens there is a picture for every refresh of the screen; while everything sleeps
  // the page does too, and wakes up as soon as the mouse moves.
  let frame = 0, timer = 0, last = performance.now(), shown = 0;
  function wake() {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    let dt = Math.min(0.5, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (!settings) return wake();
    const long = dt;
    while (dt > 0) {
      const d = Math.min(dt, 1 / 30);
      pointerPet.step(d);
      dt -= d;
    }

    const visible = !pointerPet.hidden() && pointerPet.near();
    const patience = visible ? pointerPet.patience() : 0.1;
    shown += long;
    if (visible ? shown >= patience - 0.004 : wipe || wipeAll) {
      const w = window.innerWidth, h = window.innerHeight;
      if (visible && pointerPet.pet) Pets.refresh([pointerPet.pet], shown);
      if (wipeAll) ctx.clearRect(0, 0, w, h);
      else if (wipe) ctx.clearRect(wipe.x, wipe.y, wipe.w, wipe.h);
      wipe = null;
      wipeAll = false;
      if (visible) {
        const a = pointerPet.bounds(), x = Math.max(0, Math.floor(a.left)), y = Math.max(0, Math.floor(a.top));
        wipe = { x, y, w: Math.max(1, Math.min(w, Math.ceil(a.right)) - x), h: Math.max(1, Math.min(h, Math.ceil(a.bottom)) - y) };
        pointerPet.draw(ctx);
      }
      shown = 0;
    }
    if (patience >= 0.05) timer = setTimeout(wake, patience * 1000 - 8);
    else wake();
  }

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  MeowRenderer.onSpriteLoaded(() => {
    if (pointerPet.pet) pointerPet.pet.paperAge = Infinity;
    pointerPet.moved = true;
    wake();
  });

  if (window.meowAPI) {
    window.meowAPI.getSettings().then((initial) => initial && applySettings(initial));
    window.meowAPI.onSettingsUpdated(applySettings);
    window.meowAPI.onHookEvent((ev) => {
      if (!ev) return;
      pointerPet.event(ev);
      if (wipe || (pointerPet.near() && !pointerPet.hidden())) wake();
    });
  } else {
    applySettings({}); // opened as a plain page, to try something
  }
  window.overlay = { pointerPet, display };
})();
