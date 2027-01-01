// The pet that follows the mouse, and what takes the place of the system's arrow.
(function (globalScope) {
  const { Pets, MeowRenderer, MeowPets, MeowSound } = globalScope;

  // What a prop on the pointer does when you click or the pet nudges it. For the clay pets their state machine does this.
  class PropMotion {
    constructor() {
      Object.assign(this, { clickPulse: 0, propSpin: 0, spinning: 0, propWiggle: 0, walkPhase: 0, time: 0 });
    }
    press(side) {
      this.clickPulse = 1;
      this.propWiggle = 1;
      this.spinning = side * 16;
    }
    step(dt, speed) {
      this.time += dt;
      this.clickPulse = Math.max(0, this.clickPulse - dt * 4.4);
      this.propWiggle = Math.max(0, this.propWiggle - dt * 2.6);
      this.propSpin += this.spinning * dt;
      this.spinning *= Math.pow(0.03, dt);
      if (speed > 18) this.walkPhase += (7.4 + Math.min(5.6, speed * 0.013)) * dt;
    }
  }

  // Pointers of the system that say something ours cannot: they stay as they are, and nothing of ours covers them.
  const THEIRS = new Set(['resize', 'cross', 'custom']);
  const ASIDE = 14; // pixels: so far from a text it steps back

  class PointerPet {
    // display = { x, y, width, height } of this page's screen in the coordinates of all screens; loud = this page may
    // make sounds (only one of them does, or everything would be heard once per screen)
    constructor(display, loud) {
      this.display = display;
      this.loud = loud;
      this.at = { x: display.x + display.width / 2, y: display.y + display.height / 2 };
      this.prop = new PropMotion();
      this.kind = 'normal';
      this.settings = null;
      this.pet = null;
      this.moved = true; // since the last picture
      this.typedFor = Infinity; // seconds since a key was last pressed, until the mouse moves again
      this.faded = 0;
      this.aside = false; // the hand is busy with another pet
      this.gone = 0;
      this.fullscreen = false;
      this.away = false; // everything is hidden for the moment
      this.quiet = false;
    }

    configure(settings) {
      const s = (this.settings = settings);
      let spec = Pets.find(s.animalId, s.customPets);
      // An engine that does not run on this computer: the clay pet with the same prop takes its place.
      if (!Pets.has(Pets.engineOf(spec))) spec = MeowPets.getPetById(spec.prop || 'shorthair');
      const style = {
        presetId: s.presetId,
        primaryColor: s.primaryColor,
        secondaryColor: s.secondaryColor,
        shading: s.shading,
        outlineEnabled: s.outlineEnabled,
        outlineWidth: s.outlineWidth,
        wears: s.wears
      };
      const key = JSON.stringify([spec.id, spec.imageDataUrl ? spec.imageDataUrl.length : 0, style]);
      if (key !== this.key || !this.pet) {
        this.key = key;
        this.spec = spec;
        this.style = style;
        if (this.pet) this.pet.free();
        this.pet = null;
        if (!spec.engine && MeowRenderer.preloadPresetSprites) {
          const look = MeowRenderer.resolveVariantPresetId(spec, style);
          if (look) MeowRenderer.preloadPresetSprites(spec.id, look);
        }
      }
      if (this.pet) {
        this.pet.setScale(s.scale || 1);
        if (this.pet.configure) this.pet.configure(s.actions, s.specialActions);
      }
      const holder = spec.engine ? MeowPets.getPetById(spec.prop) : spec;
      this.theme = holder.pointerTheme || 'yarn';
      this.propOf = holder.id;
      this.moved = true;
    }

    // The engine may still be loading when the settings come: then the pet appears as soon as it can.
    arrive() {
      if (this.pet || !this.settings || !this.settings.enabled) return;
      if (!Pets.has(Pets.engineOf(this.spec))) return this.configure(this.settings);
      const s = this.settings;
      this.pet = Pets.make(this.spec, {
        x: this.at.x,
        y: this.at.y,
        scale: s.scale || 1,
        dpr: globalScope.devicePixelRatio || 1,
        style: this.style,
        onSound: (event) => this.sound(event)
      });
      if (this.pet && this.pet.configure) this.pet.configure(s.actions, s.specialActions);
    }

    sound(event) {
      const s = this.settings;
      if (!this.loud || !s.enabled || !s.sounds || this.quiet || this.hidden()) return;
      MeowSound.play(this.spec.voice || 'cat', event, s.volume, s.pointerMode === 'themed' ? this.theme : null);
    }

    event(ev) {
      const s = this.settings, pet = this.pet, may = (s && s.actions) || {};
      if (!s) return;
      if (ev.x != null && ev.y != null && (ev.x !== this.at.x || ev.y !== this.at.y)) {
        this.at = { x: ev.x, y: ev.y };
        this.moved = true;
        this.typedFor = Infinity;
        if (pet && may.move !== false) pet.pointer(ev.x, ev.y);
      }
      switch (ev.type) {
        case 'down':
          this.moved = true;
          this.prop.press(pet && pet.facing > 0 ? 1 : -1);
          if (pet && may.click !== false) {
            pet.press(ev.button);
            if (may.drag === false && !pet.state) pet.release(ev.button); // it swats, but does not hold on (clay: see configure)
          }
          break;
        case 'up':
          if (pet) pet.release(ev.button);
          break;
        case 'wheel':
          if (pet && may.scroll !== false) pet.wheel(ev.delta);
          break;
        case 'volume':
          if (pet && may.volume !== false) pet.volume(ev.kind, ev.level);
          break;
        case 'typed':
          this.typedFor = 0;
          if (pet) pet.typed();
          break;
        case 'cursorKind':
          this.kind = ev.kind || 'normal';
          this.moved = true;
          if (pet) {
            pet.busy(this.kind === 'wait');
            pet.small(this.kind === 'ibeam');
          }
          break;
        case 'fullscreen':
          this.fullscreen = !!ev.on;
          this.moved = true;
          break;
        case 'hidden':
          this.away = ev.on;
          this.moved = true;
          break;
        case 'quiet':
          this.quiet = ev.on;
          break;
      }
    }

    // Is there nothing to see of it at the moment?
    hidden() {
      const s = this.settings;
      if (!s || !s.enabled || this.away || this.kind === 'hidden' || (this.fullscreen && s.hideInFullscreen)) return true;
      return this.kind === 'ibeam' && !s.showEverywhere; // over text it stays out of the way
    }

    step(dt) {
      this.arrive();
      const pet = this.pet;
      if (!pet) return this.prop.step(dt, 0);
      const was = { x: pet.x, y: pet.y };
      pet.step(dt);
      const speed = Math.hypot(pet.x - was.x, pet.y - was.y) / dt;
      if (speed > 2) this.moved = true;
      this.prop.step(dt, speed);
      // While you type it makes way, except for those that type along; and while you hold or stroke a pet of the Dock.
      this.typedFor += dt;
      const towards = (now, on) => {
        const next = now + ((on ? 1 : 0) - now) * (1 - Math.exp(-dt / 0.12));
        if (Math.abs(next - now) > 0.002) this.moved = true;
        return next;
      };
      this.faded = towards(this.faded, this.settings.yieldWhenTyping && this.typedFor < 1.6 && pet.act !== 'type');
      this.gone = towards(this.gone, this.aside);
    }

    near() {
      const d = this.display, far = 190 * ((this.settings && this.settings.scale) || 1);
      const inside = (x, y) => x > d.x - far && x < d.x + d.width + far && y > d.y - far && y < d.y + d.height + far;
      return inside(this.at.x, this.at.y) || (this.pet && inside(this.pet.x, this.pet.y));
    }

    // Seconds after which another picture is worth it.
    patience() {
      if (this.moved || this.prop.clickPulse > 0 || this.prop.propWiggle > 0.02) return 0;
      if (!this.pet) return 0.03;
      return this.pet.patience();
    }

    // Where it draws, in this page's pixels.
    bounds() {
      const s = this.settings, pad = 70 * (s.pointerSize || 1), x = this.at.x - this.display.x, y = this.at.y - this.display.y;
      let l = x - pad, t = y - pad, r = x + pad, b = y + pad;
      if (this.pet) {
        const a = this.pet.bounds(this.pet.x - this.display.x, this.pet.y - this.display.y), aside = this.kind === 'ibeam' ? ASIDE : 0;
        l = Math.min(l, a.left - aside);
        t = Math.min(t, a.top);
        r = Math.max(r, a.right + aside);
        b = Math.max(b, a.bottom);
      }
      return { left: l, top: t, right: r, bottom: b };
    }

    draw(ctx) {
      const s = this.settings, pet = this.pet, d = this.display;
      const overText = this.kind === 'ibeam', special = THEIRS.has(this.kind);
      const x = this.at.x - d.x, y = this.at.y - d.y;
      const clay = pet && pet.state; // the clay pets' own story about their prop
      const marks = s.pointerMode !== 'own' && !overText && !special;

      const marker = () => {
        if (!marks) return;
        const m = clay || this.prop;
        ctx.save();
        ctx.globalAlpha = 1 - this.faded;
        MeowRenderer.renderClickMarker(ctx, x, y, {
          pointerMode: s.pointerMode,
          pointerTheme: this.theme,
          petId: this.propOf,
          pointerColor: s.pointerColor,
          pointerSize: s.pointerSize,
          clickPulse: m.clickPulse,
          propSpin: m.propSpin,
          propWiggle: m.propWiggle,
          time: m.time,
          walkPhase: m.walkPhase
        });
        ctx.restore();
      };
      const between = () => {
        if (!clay || overText || special || this.faded > 0.3 || this.gone > 0.3 || (s.pointerMode !== 'themed' && !clay.specialActive)) return;
        MeowRenderer.renderPropInteraction(ctx, clay.petX - d.x, clay.petY - d.y, x, y, {
          pointerMode: s.pointerMode,
          pointerTheme: this.theme,
          petId: this.propOf,
          pointerColor: s.pointerColor,
          pointerSize: s.pointerSize,
          petScale: (s.scale || 1) * 0.72,
          mode: clay.mode,
          facing: clay.facing,
          time: clay.time,
          propInteractActive: clay.propInteractActive,
          propInteractProgress: clay.propInteractProgress,
          specialActive: clay.specialActive,
          specialEffect: clay.specialEffect,
          specialProgress: clay.specialProgress
        });
      };
      const body = () => {
        if (!pet) return;
        const aside = overText ? -pet.facing * ASIDE : 0, alpha = (1 - 0.82 * this.faded) * (1 - 0.94 * this.gone);
        pet.draw(ctx, pet.x - d.x + aside, pet.y - d.y, alpha < 0.99 ? { alpha } : undefined);
      };
      const order = s.alwaysInFront ? [body, between, marker] : [marker, between, body];
      for (const draw of order) draw();
      this.moved = false;
    }
  }

  globalScope.PointerPet = PointerPet;
})(window);
