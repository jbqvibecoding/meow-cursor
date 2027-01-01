// One transparent, click-through page per screen. Everything the app shows on the desktop is drawn here: the pets on the
// Dock, and the one that follows the mouse in front of them.
(function () {
  const params = new URLSearchParams(window.location.search);
  const display = {
    x: Number(params.get('x') || 0),
    y: Number(params.get('y') || 0),
    width: Number(params.get('w') || window.innerWidth),
    height: Number(params.get('h') || window.innerHeight),
    isPrimary: params.get('primary') === '1'
  };
  const { Pets, PointerPet, DockWorld, Layer, MeowConfig, MeowRenderer, meowAPI } = window;

  const pointerPet = new PointerPet(display, display.isPrimary);
  const dock = new DockWorld(display, { tell: (what, more) => meowAPI && meowAPI.tellDock(what, more) });
  let settings = null;

  // Each of the two has a canvas of its own and a new picture when it needs one. patience = seconds until that is worth it:
  // 0 is with every refresh of the screen, which is meant for the pointer. On the Dock 60 a second are enough on any screen.
  const parts = [
    { layer: new Layer(dock), shown: 0, there: () => true, patience: () => Math.max(1 / 62, dock.patience()), pets: () => dock.pets() },
    { layer: new Layer(pointerPet), shown: 0, there: () => !pointerPet.hidden() && pointerPet.near(), patience: () => pointerPet.patience(), pets: () => (pointerPet.pet ? [pointerPet.pet] : []) }
  ];
  for (const { layer } of parts) document.body.appendChild(layer.canvas);

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    for (const { layer } of parts) layer.page(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight), dpr);
    if (pointerPet.pet) pointerPet.pet.setDpr(dpr);
    dock.setDpr(dpr);
    wake();
  }

  function applySettings(next) {
    settings = MeowConfig.complete(next);
    pointerPet.configure(settings);
    dock.configure(settings);
    wake();
  }

  // ---- the clock. While something happens there is a picture for every refresh of the screen; while everything sleeps
  // the page does too, and wakes up as soon as the mouse moves.
  let frame = 0, timer = 0, last = performance.now(), fresh = 0, dark = false;
  function wake() {
    if (dark) return;
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (!frame) {
      frame = requestAnimationFrame(tick);
      asked = performance.now();
    }
    if (!guard && smooth > enough) guard = setTimeout(watch, OVERDUE);
  }

  // A mistake in one of them must not stop the clock: the system's arrow may be hidden.
  function tick(now) {
    frame = 0;
    try {
      live(now);
    } catch (e) {
      console.error(e);
      wake();
    }
  }

  // The system's arrow goes when there is something in its place that moves without a hitch. The first pictures can keep a
  // computer busy for a second or more, and so can an engine that is being loaded.
  let smooth = 0, enough = 8; // pictures in a row
  function settle(seconds, now) {
    const there = parts[1].layer.on && pointerPet.pet && pointerPet.pet.paper && (!Pets.loading() || now > 6000);
    smooth = there && seconds < 0.3 ? smooth + 1 : 0;
    if (smooth <= enough) return;
    performance.mark('the arrow may go');
    if (meowAPI) meowAPI.drawn(true);
  }
  // It comes back at once when a picture is overdue, because the computer is too busy or the graphics card starts anew. The
  // more often that happens, the longer it stays.
  const OVERDUE = 350; // milliseconds
  let asked = 0, guard = 0;
  function watch() {
    guard = 0;
    if (!frame || dark || smooth <= enough) return;
    const late = performance.now() - asked;
    if (late < OVERDUE) {
      guard = setTimeout(watch, OVERDUE - late + 5);
      return;
    }
    smooth = 0;
    enough = Math.min(120, enough * 2);
    performance.mark('the arrow is back');
    if (meowAPI) meowAPI.drawn(false);
  }

  function live(now) {
    let dt = Math.min(0.5, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (!settings) return wake();
    const long = dt;
    while (dt > 0) {
      const d = Math.min(dt, 1 / 30);
      dock.step(d);
      pointerPet.aside = dock.handling;
      pointerPet.step(d);
      dt -= d;
    }

    let patience = 0.25;
    const due = [];
    for (const p of parts) {
      p.shown += long;
      if (!p.there()) {
        if (p.layer.on) p.layer.hide();
        continue;
      }
      const wants = p.patience();
      if (p.shown >= wants - 0.004) due.push(p);
      patience = Math.min(patience, wants);
    }
    fresh += long;
    if (due.length) {
      Pets.refresh(due.flatMap((p) => p.pets()), fresh);
      fresh = 0;
      for (const p of due) {
        p.layer.show(p.shown);
        p.shown = 0;
      }
    }
    if (smooth <= enough) settle(long, now);
    if (patience >= 0.05) timer = setTimeout(wake, patience * 1000 - 8);
    else wake();
  }

  resize();
  window.addEventListener('resize', resize);
  MeowRenderer.onSpriteLoaded(() => {
    for (const p of dock.pets().concat(pointerPet.pet || [])) p.paperAge = Infinity;
    pointerPet.moved = true;
    wake();
  });

  if (meowAPI) {
    meowAPI.onSettingsUpdated(applySettings);
    meowAPI.onHookEvent((ev) => {
      if (!ev) return;
      if (ev.type === 'dark') {
        // The screen is locked or the computer goes to sleep: nobody is looking.
        dark = ev.on;
        last = performance.now();
        return wake();
      }
      if (ev.type === 'down') dark = false; // whoever clicks is there, whatever we have been told
      pointerPet.event(ev);
      dock.event(ev);
      if (pointerPet.near() || dock.residents.length) wake();
    });
    meowAPI.onDesk((ev) => {
      dock.hear(ev);
      wake();
    });
    meowAPI.getSettings().then((initial) => {
      if (initial) applySettings(initial);
      meowAPI.tellDock('hello');
    });
  } else {
    applySettings({}); // opened as a plain page, to try something
    dock.hear({ kind: 'screen', screen: window.DeskModel.bareScreen(display) });
  }
  window.overlay = { pointerPet, dock, display, layers: parts.map((p) => p.layer) };
})();
