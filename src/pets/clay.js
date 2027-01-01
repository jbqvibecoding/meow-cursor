// The 22 clay pets (and pictures people import) behind the common interface: PetStateMachine moves them, MeowRenderer
// draws them.
(function (globalScope) {
  const { Pets } = globalScope;
  const RENDER = 0.72; // what the app has always drawn them at: about 54 px tall at scale 1
  const FEET = 31; // their feet are so far below the middle of the sticker
  const ROOM = 236; // the sticker with its biggest gesture
  const ACTS = { idle: 'idle', click: 'swat', drag: 'drag', scroll: 'roll', shake: 'dizzy', rest: 'sleep', volume: 'meow', special: 'special' };
  let buffer = null;

  class ClayPet extends Pets.Pet {
    constructor(spec, options) {
      super(spec, options);
      this.ownSounds = true;
      this.clock = 1e4; // its own milliseconds: they stand still while nobody steps it
      const r = globalScope.MeowRenderer;
      if (r) r.preloadPetSprites(spec.id, r.resolveVariantPresetId(spec, this.style));
      const m = new globalScope.PetStateMachine({
        clock: () => this.clock,
        initialX: this.ex,
        initialY: this.ey,
        stopRadius: 44,
        restDelayMs: (options.awakeFor || 5.5) * 1000,
        petId: spec.id,
        petArchetype: spec.archetype,
        onSoundEvent: (e) => this.emit(e)
      });
      this.mind = m;
      m.setScale(this.scale);
      this.state = null;
      this.onStep(0.016);
    }
    configure(actions, specialActions) {
      if (actions) this.mind.setActions(actions);
      if (specialActions) this.mind.setSpecialActions(specialActions);
    }
    // A mouse reports up to a thousand times a second. Once a picture is enough, and measures speed and shaking evenly.
    onPointer(x, y) {
      this.next = { x, y };
    }
    catchUp() {
      if (this.next) this.mind.setCursor(this.next.x, this.next.y);
      this.next = null;
    }
    press(button) {
      this.catchUp();
      this.mind.onMouseDown(button, null, null);
    }
    release(button) {
      this.mind.onMouseUp(button);
    }
    wheel(amount) {
      this.mind.onWheel(amount);
    }
    volume(kind) {
      this.mind.triggerVolume(kind);
    }
    // It has a picture of its own for hanging from a hand.
    hold(on) {
      super.hold(on);
      const m = this.mind;
      if (!on && m.isDragging) m.landingSquash = 0.85;
      m.isMouseDown = m.isDragging = !!on;
      m.mouseDownX = m.cursorX;
      m.mouseDownY = m.cursorY;
      m.lastMoveMs = this.clock;
    }
    hang() {
      return { tilt: 0, tiltX: -0.18 * this.facing * this.tall(), tiltY: -0.42 * this.tall() };
    }
    setScale(scale) {
      super.setScale(scale);
      this.mind.setScale(scale);
    }
    onStep(dt) {
      this.clock += dt * 1000;
      this.catchUp();
      const s = this.mind.step(dt, this.clock);
      this.state = s;
      this.ex = s.petX;
      this.ey = s.petY + this.foot();
      this.facing = s.facing >= 0 ? -1 : 1;
      this.calm = (s.mode === 'idle' || s.mode === 'rest') && s.poseBlend >= 1 && s.turnBounce <= 0 && s.posePop <= 0;
      return s.mode === 'move' ? (s.walkSpeed > 0.5 ? 'run' : 'walk') : ACTS[s.mode];
    }
    foot() {
      return FEET * RENDER * this.scale;
    }
    styleNow() {
      const pet = this.spec, st = this.style;
      return {
        presetId: st.presetId || null,
        primaryColor: st.primaryColor || pet.defaultPrimary,
        secondaryColor: st.secondaryColor || pet.defaultSecondary,
        shading: st.shading !== false,
        artStyle: 'clay',
        outlineEnabled: st.outlineEnabled !== false,
        outlineWidth: st.outlineWidth == null ? 3.5 : st.outlineWidth,
        scale: this.scale,
        renderScale: RENDER,
        drawGroundShadow: this.shadow
      };
    }
    paint() {
      const r = globalScope.MeowRenderer;
      if (!this.state || !r.hasPetSprites(this.spec.id, r.resolveVariantPresetId(this.spec, this.style))) return null; // soon
      const k = this.dpr, room = Math.ceil(ROOM * this.scale * RENDER + 40), w = Math.round(room * k), pen = this.sheet(w, w);
      buffer = buffer || new r.StickerBuffer(240);
      pen.setTransform(k, 0, 0, k, 0, 0);
      r.renderPetSticker(pen, room / 2, room / 2, this.spec, this.styleNow(), this.state, buffer);
      pen.setTransform(1, 0, 0, 1, 0, 0);
      return { canvas: this.canvas, w, h: w, ox: w / 2, oy: w / 2 + this.foot() * k };
    }
    reach() {
      return 28 * this.scale + 8;
    }
    level() {
      return -this.foot();
    }
    pace() {
      return 46 + 16 * this.scale;
    }
    dash() {
      return 230;
    }
    sleepy() {
      return 5.5;
    }
  }

  Pets.add('clay', { make: (spec, options) => new ClayPet(spec, options) });
})(typeof window !== 'undefined' ? window : globalThis);
