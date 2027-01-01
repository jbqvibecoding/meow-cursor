// The page about the pets on the Dock: a little Dock to try everything on, who lives there, and how they behave.
(function (globalScope) {
  const { Pets, DockWorld, MeowConfig } = globalScope;
  const FIRST = ['puwpet:orange', 'dotkin:void_eater', 'corgi', 'schnauzer:schnauzer', 'dotkin:fox', 'duck']; // who comes when one more is invited
  const $ = (id) => document.getElementById(id);
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (tag === 'button') el.type = 'button';
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };

  class DockPage {
    // studio = what app.js lends: settings(), patch(change), text(), zh(), nameOf(pet), paint(ctx, pet, look, x, y, size)
    constructor(studio, platform) {
      this.studio = studio;
      this.platform = platform;
      this.mac = platform !== 'win32';
      this.chosen = 0;
      this.allowed = false; // what macOS says about exact icons
      this.canvas = $('dockPreview');
      this.pen = this.canvas.getContext('2d');
      this.world = null;
      $('navBtnDock').style.display = platform === 'linux' ? 'none' : ''; // nobody tells us about its panels yet
      $('dockExactRow').style.display = platform === 'darwin' ? '' : 'none';
      $('toggleDock').addEventListener('change', (e) => this.patch({ enabled: e.target.checked }));
      $('rangeDockScale').addEventListener('input', (e) => this.patch({ scale: Number(e.target.value) / 100 }));
      const api = globalScope.meowAPI, told = (allowed) => {
        this.allowed = allowed;
        this.sync();
      };
      if (api && platform === 'darwin') {
        $('btnDockExact').addEventListener('click', api.askForIcons);
        api.onIconsAllowed(told);
        api.iconsAllowed().then(told);
      }
      // The bowl and the bed have their times.
      const toys = () => this.studio.settings().dock.toys;
      $('toggleDockBowl').addEventListener('change', (e) => this.patch({ toys: { bowl: { on: e.target.checked } } }));
      $('toggleDockBed').addEventListener('change', (e) => this.patch({ toys: { bed: { on: e.target.checked } } }));
      [0, 1].forEach((i) => $('dockBowl' + i).addEventListener('change', (e) => this.patch({ toys: { bowl: { times: [0, 1].map((k) => (k === i ? e.target.value : toys().bowl.times[k] || '')) } } })));
      $('dockBedFrom').addEventListener('change', (e) => e.target.value && this.patch({ toys: { bed: { from: e.target.value } } }));
      $('dockBedTo').addEventListener('change', (e) => e.target.value && this.patch({ toys: { bed: { to: e.target.value } } }));
      this.reminders = Object.fromEntries(['water', 'stand', 'eyes', 'late', 'own'].map((what) => [what, this.reminder(what)]));
      // What leaves the desktop has to be wanted: one is asked before.
      $('toggleDockEats').addEventListener('change', (e) => {
        if (e.target.checked && !globalScope.confirm(this.say('eatsAsk'))) e.target.checked = false;
        this.patch({ eats: e.target.checked });
      });
      this.hand();
    }
    get cards() {
      return this.studio.settings().dock.pets;
    }
    patch(change) {
      this.studio.patch({ dock: change });
    }
    say(key, more) {
      return MeowConfig.dockTexts(this.studio.zh() ? 'zh' : 'en', this.platform)(key, more);
    }
    // One of them becomes another, or looks different.
    change(i, card) {
      this.patch({ pets: this.cards.map((c, k) => (k === i ? card : c)) });
    }
    specOf(card) {
      return Pets.find(card.id, this.studio.settings().customPets);
    }

    // ---- what it says
    sync() {
      const s = this.studio.settings().dock, zh = this.studio.zh();
      this.chosen = Math.max(0, Math.min(this.chosen, this.cards.length - 1));
      const nav = this.say('bar');
      $('navLabelDock').textContent = nav[0].toUpperCase() + nav.slice(1);
      $('dockTitle').textContent = this.say('title');
      $('dockDesc').textContent = this.say('desc');
      $('toggleDock').checked = s.enabled;
      this.canvas.classList.toggle('off', !s.enabled);
      $('dockSizeLabel').textContent = this.say('size');
      $('dockSizeValue').textContent = `${Math.round(s.scale * 100)}%`;
      $('rangeDockScale').value = Math.round(s.scale * 100);
      $('dockEnergyLabel').textContent = this.say('energy');
      this.tabs($('dockEnergy'), ['calm', 'normal', 'lively'].map((k) => [k, this.say(k)]), s.energy, (energy) => this.patch({ energy }));
      this.toggles($('dockToggles'), ['touch', 'icons', 'climb', 'friends', 'music', 'season'], s);
      this.things(s.toys);
      this.favours(s);
      const [title, desc] = this.say('exact');
      $('dockExactTitle').textContent = title;
      $('dockExactDesc').textContent = desc;
      $('btnDockExact').textContent = this.allowed ? this.say('exactDone') : this.say('exactAsk');
      $('btnDockExact').disabled = !!this.allowed;
      this.slots();
      this.looks(zh);
      this.picker();
      if (this.world) this.tell();
    }
    tabs(wrap, list, now, pick) {
      wrap.textContent = '';
      for (const [key, label] of list) {
        const b = make('button', 'seg-tab' + (key === now ? ' active' : ''), label);
        b.addEventListener('click', () => pick(key));
        wrap.appendChild(b);
      }
    }
    // What there is to play with, to eat from and to sleep in.
    things(toys) {
      const set = (id, v) => $(id) !== document.activeElement && ($(id).value = v || '');
      $('dockThingsTitle').textContent = this.say('things');
      $('dockThingsDesc').textContent = this.say('thingsDesc');
      $('dockBallLabel').textContent = this.say('ball');
      this.tabs($('dockBall'), Object.entries(this.say('balls')), toys.ball, (ball) => this.patch({ toys: { ball } }));
      [[$('dockBowlTitle'), $('dockBowlDesc')], [$('dockBedTitle'), $('dockBedDesc')]].forEach((where, i) => this.say(['bowl', 'bed'][i]).forEach((text, k) => (where[k].textContent = text)));
      $('toggleDockBowl').checked = toys.bowl.on;
      $('toggleDockBed').checked = toys.bed.on;
      [0, 1].forEach((i) => set('dockBowl' + i, toys.bowl.times[i]));
      set('dockBedFrom', toys.bed.from);
      set('dockBedTo', toys.bed.to);
      const gifts = $('dockGifts');
      gifts.title = this.say('tryOn');
      gifts.textContent = '';
      const all = { treat: this.say('treat'), herb: this.say('herb'), ...this.say('plays') };
      if (toys.bowl.on) all.feed = this.say('feed');
      if (this.cards.length > 1) all.party = this.say('party');
      for (const [what, label] of Object.entries(all)) {
        const b = make('button', '', label);
        b.addEventListener('click', () => this.world && this.world.hear({ kind: 'play', what, index: this.chosen }));
        gifts.appendChild(b);
      }
    }
    // One thing they may remind of: its switch, its minutes (or from when on), and what they say. The card stays, or typing
    // would be cut short.
    reminder(what) {
      const own = what === 'own', late = what === 'late', card = make('div', `mini-toggle-card tall${own ? ' wide' : ''}`), words = make('div'), sw = make('label', 'switch switch-sm'), box = make('input'), title = make('div', 'mini-toggle-title');
      const row = make('div', 'dock-times line'), before = make('span'), when = make('input'), after = make('span'), text = own ? make('input', 'dock-words') : make('div', 'mini-toggle-sub');
      const patch = (change) => this.patch({ reminders: { [what]: change } });
      box.type = 'checkbox';
      box.dataset.key = what;
      box.addEventListener('change', () => patch({ on: box.checked }));
      Object.assign(when, late ? { type: 'time' } : { type: 'number', min: 1, max: 480, step: 5 });
      when.addEventListener('change', () => {
        if (late) return void (when.value && patch({ at: when.value }));
        when.value = Math.max(1, Math.min(480, Math.round(Number(when.value)) || 30));
        patch({ every: Number(when.value) });
      });
      if (own) {
        text.type = 'text';
        text.maxLength = 60;
        text.addEventListener('change', () => patch(text.value.trim() ? { text: text.value.trim(), on: true } : { text: '', on: false }));
      }
      sw.append(box, make('span', 'slider'));
      words.append(title, ...(own ? [] : [text]));
      row.append(before, when, after);
      card.append(words, sw, ...(own ? [text] : []), row);
      $('dockReminders').appendChild(card);
      return { box, title, text, before, when, after };
    }
    favours(s) {
      const set = (el, v) => el !== document.activeElement && (el.value = v);
      $('dockRemindersTitle').textContent = this.say('reminders');
      $('dockRemindersDesc').textContent = this.say('remindersDesc');
      for (const [what, r] of Object.entries(this.reminders)) {
        const [title, text] = this.say(what), now = s.reminders[what], late = what === 'late';
        r.title.textContent = title;
        this.say(late ? 'from' : 'every').forEach((words, i) => ([r.before, r.after][i].textContent = words));
        r.box.checked = now.on;
        set(r.when, late ? now.at : now.every);
        if (what === 'own') {
          r.text.placeholder = text;
          set(r.text, now.text);
        } else r.text.textContent = text;
      }
      this.say('eats').forEach((text, i) => ($(['dockEatsTitle', 'dockEatsDesc'][i]).textContent = text));
      $('toggleDockEats').checked = s.eats;
    }
    toggles(wrap, keys, s) {
      wrap.textContent = '';
      for (const key of keys) {
        const [title, desc] = this.say(key), card = make('label', 'mini-toggle-card'), words = make('div'), sw = make('span', 'switch switch-sm'), box = make('input');
        words.append(make('div', 'mini-toggle-title', title), make('div', 'mini-toggle-sub', desc));
        box.type = 'checkbox';
        box.checked = !!s[key];
        box.dataset.key = key;
        box.addEventListener('change', () => this.patch({ [key]: box.checked }));
        sw.append(box, make('span', 'slider'));
        card.append(words, sw);
        wrap.appendChild(card);
      }
    }
    picture(card, w, h, size) {
      const c = make('canvas'), pen = c.getContext('2d');
      c.width = w * 2;
      c.height = h * 2;
      pen.scale(2, 2);
      this.studio.paint(pen, this.specOf(card), card, w / 2, h - 7 * size, size);
      return c;
    }
    slots() {
      const wrap = $('dockSlots');
      wrap.textContent = '';
      this.cards.forEach((card, i) => {
        const b = make('button', 'dock-slot' + (i === this.chosen ? ' active' : ''));
        b.append(this.picture(card, 72, 54, 0.82), make('span', 'name', this.studio.nameOf(this.specOf(card))));
        b.addEventListener('click', () => this.choose(i));
        if (this.cards.length > 1) {
          const off = make('span', 'off', '✕');
          off.title = this.say('remove');
          off.addEventListener('click', (e) => {
            e.stopPropagation();
            this.patch({ pets: this.cards.filter((_c, k) => k !== i) });
          });
          b.appendChild(off);
        }
        wrap.appendChild(b);
      });
      if (this.cards.length >= DockWorld.MOST) return;
      const add = make('button', 'dock-slot empty');
      add.append(make('span', 'plus', '+'), make('span', 'name', this.say('add')));
      add.addEventListener('click', () => {
        const here = new Set(this.cards.map((c) => c.id)), free = Pets.all.filter((p) => !here.has(p.id) && Pets.has(Pets.engineOf(p))).map((p) => p.id);
        const id = FIRST.find((f) => free.includes(f)) || free[0];
        this.chosen = this.cards.length;
        this.patch({ pets: [...this.cards, { id, presetId: null, wears: null }] });
      });
      wrap.appendChild(add);
    }
    choose(i) {
      this.chosen = i;
      this.sync();
    }
    pill(wrap, label, colour, on, pick) {
      const b = make('button', 'preset-pill' + (colour ? '' : ' plain') + (on ? ' active' : ''));
      if (colour) {
        const dot = make('span', 'preset-dot');
        dot.style.background = colour;
        b.appendChild(dot);
      }
      b.appendChild(make('span', '', label));
      b.addEventListener('click', pick);
      wrap.appendChild(b);
    }
    // The colours of the chosen one, and what it can wear.
    looks(zh) {
      const card = this.cards[this.chosen], pet = card && this.specOf(card);
      const colours = (pet && (pet.presets || pet.colours)) || [], clothes = pet && pet.engine === 'dotkin' ? Pets.ENGINES.dotkin.wardrobe : [];
      $('dockColoursBar').style.display = colours.length > 1 ? '' : 'none';
      $('dockWearsBar').style.display = clothes.length ? '' : 'none';
      $('dockColoursLabel').textContent = pet ? `${this.studio.nameOf(pet)}${zh ? ' · ' : ' '}${this.say('colours')}` : '';
      $('dockWearsLabel').textContent = this.say('wears');
      $('dockColours').textContent = $('dockWears').textContent = '';
      const now = colours.some((c) => c.id === card.presetId) ? card.presetId : (colours[0] || {}).id;
      for (const c of colours) this.pill($('dockColours'), zh ? c.labelZh || c.labelEn : c.labelEn, c.primary, c.id === now, () => this.change(this.chosen, { ...card, presetId: c.id }));
      for (const c of clothes) {
        const wears = card.wears || {}, on = wears[c.place] === c.key;
        this.pill($('dockWears'), zh ? c.labelZh : c.labelEn, null, on, () => this.change(this.chosen, { ...card, wears: { ...wears, [c.place]: on ? null : c.key } }));
      }
    }
    // Everybody who could live there. Painting them takes a while, so that happens only when something has changed.
    picker() {
      const wrap = $('dockPicker'), card = this.cards[this.chosen];
      $('dockPickerLabel').textContent = card ? this.say('picker', { name: this.studio.nameOf(this.specOf(card)) }) : '';
      const all = Pets.all.concat(this.studio.settings().customPets || []).filter((p) => Pets.has(Pets.engineOf(p)));
      const key = JSON.stringify([all.map((p) => p.id), Pets.ORDER.map((n) => Pets.ENGINES[n].ready), this.studio.zh(), this.fresh]);
      if (key !== this.painted) {
        this.painted = key;
        wrap.textContent = '';
        for (const pet of all) {
          const b = make('button');
          b.dataset.petId = pet.id;
          b.title = this.studio.nameOf(pet);
          b.appendChild(this.picture({ id: pet.id, presetId: null, wears: null }, 52, 44, 0.66));
          b.addEventListener('click', () => this.cards.length && this.change(this.chosen, { id: pet.id, presetId: null, wears: null }));
          wrap.appendChild(b);
        }
      }
      for (const b of wrap.children) b.classList.toggle('active', !!card && b.dataset.petId === this.specOf(card).id);
    }
    // New pictures have been loaded.
    repaint() {
      this.fresh = (this.fresh || 0) + 1;
    }

    // ---- the little Dock
    tell() {
      const all = this.studio.settings();
      this.world.configure({ ...all, hideInFullscreen: false, dock: { ...all.dock, enabled: true, scale: Math.min(1.25, all.dock.scale) * 0.82 } });
    }
    build(w, h) {
      if (this.world) this.world.free();
      const at = { x: 0, y: 0, width: w, height: h }, n = this.mac ? 9 : 7, size = 24, step = 31, wide = this.mac ? n * step + 12 : w, left = (w - wide) / 2;
      const bar = { x: left, y: h - (this.mac ? 40 : 34), width: wide, height: this.mac ? 35 : 34 };
      const icons = Array.from({ length: n }, (_, i) => ({ x: (w - n * step) / 2 + i * step + 3.5, y: bar.y + (bar.height - size) / 2, width: size, height: size }));
      this.screen = { at, work: at, bar, edge: 'bottom', autohide: false, icons, exact: true, full: false };
      this.windows = [{ id: 1, x: w * 0.7, y: 76, width: w * 0.24, height: h - 76 - (h - bar.y) - 8, solid: true }];
      this.world = new DockWorld(at, { loud: true, tell: (what, more) => what === 'toys' && this.patch({ toys: more }) });
      this.tell();
      this.world.hear({ kind: 'windows', windows: this.windows });
      this.world.hear({ kind: 'screen', screen: this.screen });
    }
    hand() {
      const c = this.canvas, where = (e) => {
        const r = c.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };
      window.addEventListener('mousemove', (e) => this.world && (this.awake || this.world.pressed) && this.world.event({ type: 'move', ...where(e) }));
      c.addEventListener('mousedown', (e) => {
        if (!this.world || e.button !== 0) return;
        const at = where(e);
        this.world.event({ type: 'down', button: 0, ...at });
        this.world.gripped({ type: 'down', button: 0 });
        const { pressed } = this.world;
        if (pressed && pressed.who.mind) this.choose(pressed.who.index);
      });
      window.addEventListener('mouseup', (e) => this.world && e.button === 0 && this.world.event({ type: 'up', button: 0, ...where(e) }));
      c.addEventListener('wheel', (e) => this.world && this.world.event({ type: 'wheel', delta: -Math.sign(e.deltaY) * 120, ...where(e) }), { passive: true });
    }
    // Called for every frame while this page is open.
    frame(dt) {
      const box = this.canvas.getBoundingClientRect(), k = globalScope.devicePixelRatio || 1, w = Math.round(box.width), h = Math.round(box.height);
      if (!w || !h) return;
      this.awake = true;
      if (this.canvas.width !== Math.round(w * k) || this.canvas.height !== Math.round(h * k) || !this.world) {
        this.canvas.width = Math.round(w * k);
        this.canvas.height = Math.round(h * k);
        this.build(w, h);
        this.backdrop = null;
      }
      this.world.step(Math.min(dt, 1 / 30));
      Pets.refresh(this.world.pets(), dt);
      const pen = this.pen;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.drawImage(this.backdrop || (this.backdrop = this.paper(w, h, k)), 0, 0);
      pen.setTransform(k, 0, 0, k, 0, 0);
      this.world.draw(pen);
    }
    close() {
      this.awake = false;
    }
    // Sky, a window and the bar with its icons.
    paper(w, h, k) {
      const c = make('canvas'), g = c.getContext('2d'), { bar, icons } = this.screen;
      c.width = w * k;
      c.height = h * k;
      g.scale(k, k);
      const sky = g.createLinearGradient(0, 0, w, h);
      for (const [at, colour] of [[0, '#9cc3e6'], [0.55, '#cfe3f2'], [1, '#f7dcc4']]) sky.addColorStop(at, colour);
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.5)';
      for (const [x, y, size] of [[0.17, 0.3, 1], [0.52, 0.2, 0.68]]) {
        g.beginPath();
        for (const [dx, dy, r] of [[-22, 3, 11], [-7, -5, 16], [12, -2, 13], [26, 4, 9]]) {
          g.moveTo(x * w + (dx + r) * size, y * h + dy * size);
          g.arc(x * w + dx * size, y * h + dy * size, r * size, 0, 7);
        }
        g.roundRect(x * w - 33 * size, y * h + 2 * size, 68 * size, 12 * size, 6 * size);
        g.fill();
      }
      for (const v of this.windows) {
        g.fillStyle = '#ffffff';
        g.strokeStyle = 'rgba(40,60,90,.22)';
        g.beginPath();
        g.roundRect(v.x, v.y, v.width, v.height, 7);
        g.fill();
        g.stroke();
        g.fillStyle = '#e9eef5';
        g.beginPath();
        g.roundRect(v.x + 0.5, v.y + 0.5, v.width - 1, 13, [7, 7, 0, 0]);
        g.fill();
        ['#ff6058', '#ffbd2e', '#28c940'].forEach((colour, i) => {
          g.fillStyle = colour;
          g.beginPath();
          g.arc(this.mac ? v.x + 10 + i * 9 : v.x + v.width - 10 - i * 9, v.y + 7, 2.4, 0, 7);
          g.fill();
        });
      }
      g.fillStyle = this.mac ? 'rgba(255,255,255,.62)' : 'rgba(243,246,251,.94)';
      g.strokeStyle = 'rgba(255,255,255,.8)';
      g.beginPath();
      g.roundRect(bar.x, bar.y, bar.width, bar.height, this.mac ? 11 : 0);
      g.fill();
      g.stroke();
      const colours = ['#5b8def', '#f2a65a', '#62c08b', '#e46a76', '#8d78e0', '#44b7c4', '#f0c04f', '#7f8ea3', '#df7fb4'];
      icons.forEach((r, i) => {
        g.fillStyle = colours[i % colours.length];
        g.beginPath();
        g.roundRect(r.x, r.y, r.width, r.height, this.mac ? 6.5 : 4);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,.3)';
        g.beginPath();
        g.roundRect(r.x + 2, r.y + 2, r.width - 4, r.height * 0.36, 4);
        g.fill();
      });
      return c;
    }
  }

  globalScope.DockPage = DockPage;
})(window);
