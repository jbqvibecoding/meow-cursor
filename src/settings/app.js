// MeowCursor Studio — Redesigned 3-Column Tactile Clay Atelier UI

(function () {
  const { complete, patched, I18N } = window.MeowConfig;
  const { Pets, StagePet } = window;
  const { PET_CATEGORIES, BUILTIN_PETS, getPetById } = window.MeowPets;
  const { StickerBuffer, renderPetSticker, renderClickMarker, renderPropInteraction } = window.MeowRenderer;

  let settings = complete({});
  let activeView = 'pets'; // 'pets' | 'dock' | 'actions' | 'cursor' | 'general'
  let activeCategory = 'all'; // 'all' | 'cats' | 'dogs' | 'spiders' | 'small' | 'wild' | 'custom'
  let activeStyle = 'all'; // 'all' | one of Pets.ORDER: what they are drawn like
  let isAllStatesOpen = false;
  const HOTKEYS = { hotkey: 'btnHotkey', hideHotkey: 'btnHideHotkey' };
  let recording = null; // which of them waits for its keys

  // Interactive demo state for the persistent 3D clay diorama stage
  let forcedStageMode = null;
  let forcedStageUntil = 0;
  let stagePointerX = 0;
  let stagePointerY = 0;
  let stageHovering = false;
  let stageLastX = 0;
  let stageLastDxSign = 0;
  let stageReversals = [];
  let stageClickPulse = 0;
  let stagePropTimer = 0;
  let stagePropSpin = 0;
  let stagePropSpinVel = 0;
  let stagePropWiggle = 0;
  let stageRollAngle = 0;
  let stageWalkPhase = 0;
  let stagePetX = 0;
  let stagePetY = 0;
  let stagePetVx = 0;
  let stageFacing = 1;
  let stageVisualFacing = 1;
  let stageTurnBounce = 0;
  let stageLandingSquash = 0;
  let stageMode = 'idle';
  let stagePrevMode = 'idle';
  let stagePoseBlend = 1;
  let stagePosePop = 0;
  let stageBodyBendX = 0;
  let stageBodyBendVelX = 0;
  let stageDragSwing = 0;
  let stageDragSwingVel = 0;
  let stageWalkBlend = 0;
  let stageRestBlend = 0;
  let stageIsDown = false;
  let stageDownX = 0;
  let stageDownY = 0;
  let stageIsDragging = false;
  let stageVolumeKind = 'up';

  // The stage of the pets that are not made of clay, and one little stage for each of their cards.
  let live = null;
  const liveCards = new Map();
  function liveStage(pet) {
    const style = { presetId: settings.presetId, wears: settings.wears }, scale = Math.max(0.75, Math.min(1.24, settings.scale || 1)) * 1.7;
    const key = JSON.stringify([pet.id, style, scale]);
    if (live && live.key === key) return live;
    dropLive();
    live = new StagePet(pet, { scale, dpr: window.devicePixelRatio, style });
    live.key = key;
    return live;
  }
  function liveCard(pet, mode) {
    if (!liveCards.has(mode)) liveCards.set(mode, new StagePet(pet, { scale: 1, dpr: 1.25, style: { presetId: settings.presetId, wears: settings.wears }, loop: mode }));
    return liveCards.get(mode);
  }
  function dropLive() {
    if (live) live.free();
    live = null;
    for (const c of liveCards.values()) c.free();
    liveCards.clear();
  }

  const stageBuffer = new StickerBuffer(280);
  const thumbBuffers = new Map();

  const STAGE_PREVIEW_BUTTONS = [
    { mode: 'move', emoji: '🐾', zh: '小跑', en: 'Walk' },
    { mode: 'click', emoji: '🖐️', zh: '拍打', en: 'Swat' },
    { mode: 'scroll', emoji: '🌀', zh: '翻滚', en: 'Roll' },
    { mode: 'shake', emoji: '💫', zh: '头晕', en: 'Dizzy' },
    { mode: 'special', emoji: '✨', zh: '专属', en: 'Special' }
  ];
  const PETTING = { mode: 'special', emoji: '💗', zh: '抚摸', en: 'Stroke' }; // instead, for those without a move of their own
  const ALL_STATES = ['move', 'click', 'drag', 'scroll', 'shake', 'rest', 'volume', 'play', 'special'];

  const POINTER_COLOR_SWATCHES = ['#16161a', '#ef7d3b', '#e5544d', '#3b82f6', '#10b981', '#ffffff'];

  const $ = (id) => document.getElementById(id);

  function t() {
    return I18N[settings.language] || I18N.zh;
  }

  function isZh() {
    return settings.language !== 'en';
  }

  const petNow = () => Pets.find(settings.animalId, settings.customPets);
  const isClay = (pet) => !pet.engine;
  // The clay pet whose toy is on the pointer: every clay pet has its own, the others borrow one.
  const toyOf = (pet) => (isClay(pet) ? pet : getPetById(pet.prop));
  const specialOf = (pet) =>
    isClay(pet) && window.MeowInteractions ? window.MeowInteractions.getSpecialInteraction(pet.id, pet.archetype) : null;
  // What can be switched off for those of the other engines: the rest is part of them.
  const LIVE_SWITCHES = new Set(['move', 'click', 'drag', 'scroll', 'volume']);

  function petDisplayName(pet) {
    return isZh() ? pet.nameZh || pet.nameEn : pet.nameEn || pet.nameZh;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function patchSettings(partial) {
    settings = complete(patched(settings, partial));
    if (window.meowAPI) {
      window.meowAPI.updateSettings(partial);
    }
    syncUI();
  }

  // ==================== NAVIGATION & MODAL ====================
  function setView(viewName) {
    activeView = viewName;
    document.querySelectorAll('#railNav .rail-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    const map = { pets: 'viewPets', dock: 'viewDock', actions: 'viewActions', cursor: 'viewCursor', general: 'viewGeneral' };
    Object.keys(map).forEach((k) => {
      const pane = $(map[k]);
      if (pane) pane.classList.toggle('active', k === viewName);
    });
    document.querySelector('.workspace-body').scrollTop = 0; // a new page begins at its top
    updateWorkspaceHeader();
    if (viewName === 'dock') dockPage.sync();
    else dockPage.close();
    if (viewName === 'pets') {
      renderAnimalGrid();
      renderColorPresets();
    } else if (viewName === 'actions') {
      renderActionsView();
    }
  }

  function updateWorkspaceHeader() {
    const zh = isZh();
    const count = Pets.all.length + (settings.customPets ? settings.customPets.length : 0);
    const meta = {
      pets: {
        title: zh ? '宠物工坊' : 'Pet Atelier',
        sub: zh ? `${count} 只宠物，${Pets.ORDER.length} 种画风，都能跟着指针走` : `${count} pets in ${Pets.ORDER.length} styles to follow your pointer`
      },
      dock: { title: dockPage.say('heading'), sub: dockPage.say('sub') },
      actions: {
        title: zh ? '动作与专属互动' : 'Actions & Signature Moves',
        sub: zh ? '9 种桌面状态，软陶宠物另有 22 套专属互动' : '9 desktop states, and a signature move for each of the 22 clay pets'
      },
      cursor: {
        title: zh ? '指针与显示' : 'Cursor & Display',
        sub: zh ? '自定义点击标记、层级置顶与截屏隐私' : 'Pointer charm style, stacking order & capture privacy'
      },
      general: {
        title: zh ? '系统设置' : 'General & System',
        sub: zh ? '音效音量、开机自启、快捷键与语言' : 'Sound effects, startup, global hotkey & language'
      }
    };
    const m = meta[activeView] || meta.pets;
    $('workspaceTitle').textContent = m.title;
    $('workspaceSub').textContent = m.sub;
  }

  function setAllStatesModal(open) {
    isAllStatesOpen = open;
    $('allStatesModal').classList.toggle('open', open);
    if (open) buildAllStatesModal();
  }

  // ==================== BUILD DYNAMIC SECTIONS ====================
  function buildStagePreviewRow() {
    const row = $('stagePreviewRow');
    if (!row) return;
    row.innerHTML = '';
    const zh = isZh();
    STAGE_PREVIEW_BUTTONS.map((item) => (item.mode === 'special' && !isClay(petNow()) ? PETTING : item)).forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preview-chip' + (forcedStageMode === item.mode && performance.now() < forcedStageUntil ? ' active' : '');
      btn.dataset.previewMode = item.mode;
      btn.innerHTML = `<span class="preview-chip-emoji">${item.emoji}</span><span class="preview-chip-label">${zh ? item.zh : item.en}</span>`;
      btn.addEventListener('click', () => triggerStagePreview(item.mode));
      row.appendChild(btn);
    });
  }

  // Label and description of an action, for this pet.
  function actionText(mode, pet) {
    const dict = t(), zh = isZh(), sp = specialOf(pet);
    if (mode === 'special' && sp) {
      return { label: zh ? `专属 · ${sp.labelZh}` : `Special · ${sp.labelEn}`, desc: zh ? sp.descZh : sp.descEn };
    }
    return (!isClay(pet) && dict.liveStates[mode]) || dict.states[mode];
  }

  function buildAllStatesModal() {
    const grid = $('allStatesGrid');
    grid.innerHTML = '';
    const curPet = petNow();

    ALL_STATES.forEach((mode) => {
      const card = document.createElement('div');
      card.className = 'modal-state-card';
      card.dataset.modalState = mode;

      const c = document.createElement('canvas');
      c.width = 192;
      c.height = 156;
      card.appendChild(c);

      const name = document.createElement('div');
      name.className = 'modal-state-name';
      name.textContent = actionText(mode, curPet).label;
      card.appendChild(name);

      const desc = document.createElement('div');
      desc.className = 'modal-state-desc';
      desc.textContent = actionText(mode, curPet).desc;
      card.appendChild(desc);

      card.addEventListener('click', () => {
        triggerStagePreview(mode === 'play' ? 'click' : mode);
      });

      grid.appendChild(card);
    });
  }

  function renderCategoryTabs() {
    const wrap = $('categoryTabs');
    if (!wrap) return;
    wrap.innerHTML = '';
    const dict = t(), zh = isZh(), own = settings.customPets || [];
    const styleKeys = Pets.ORDER.filter(Pets.has);
    const inStyle = (style) => Pets.all.filter((p) => (style === 'all' ? Pets.has(Pets.engineOf(p)) : Pets.engineOf(p) === style));
    const chip = (label, on, pick, cls) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = (cls || 'cat-tab') + (on ? ' active' : '');
      btn.textContent = label;
      btn.addEventListener('click', () => {
        pick();
        renderCategoryTabs();
        renderAnimalGrid();
      });
      return btn;
    };

    const styles = $('styleTabs');
    styles.innerHTML = '';
    for (const key of ['all', ...styleKeys]) {
      const name = key === 'all' ? (zh ? '全部画风' : 'All styles') : zh ? Pets.STYLES[key].labelZh : Pets.STYLES[key].labelEn;
      styles.appendChild(
        chip(`${name} ${inStyle(key).length}`, activeStyle === key, () => {
          activeStyle = key;
          if (activeCategory !== 'all' && !inStyle(key).some((p) => p.category === activeCategory)) activeCategory = 'all';
        }, 'style-tab')
      );
    }

    const cats = PET_CATEGORIES.filter((c) => inStyle(activeStyle).some((p) => p.category === c.id));
    wrap.appendChild(chip(zh ? '全部' : 'All', activeCategory === 'all', () => (activeCategory = 'all')));
    for (const c of cats) wrap.appendChild(chip(dict.categories[c.id] || c.labelEn, activeCategory === c.id, () => (activeCategory = c.id)));
    if (own.length) {
      wrap.appendChild(
        chip(dict.categories.custom, activeCategory === 'custom', () => {
          activeCategory = 'custom';
          activeStyle = 'all';
        })
      );
    }
  }

  // Pictures of the other engines' pets for the cards, made once for each look. Without a graphics card one takes a third of a
  // second, so they are made one after the other while everything else goes on. draw() is called when the picture is there.
  const portraits = new Map(), wanted = new Map();
  function withPortrait(pet, { presetId = null, wears = null }, draw) {
    const look = { presetId, wears }, key = JSON.stringify([pet.id, look]);
    if (portraits.has(key)) return draw(portraits.get(key));
    if (!Pets.ENGINES[Pets.engineOf(pet)].ready) return; // everything is painted again when it is
    if (!wanted.size) setTimeout(nextPortrait, 20);
    if (!wanted.has(key)) wanted.set(key, { pet, look, places: [] });
    wanted.get(key).places.push(draw);
  }
  function nextPortrait() {
    if (live && !live.pet && Pets.has(Pets.engineOf(live.spec))) return setTimeout(nextPortrait, 50); // the one on the stage comes first
    const [key, { pet, look, places }] = wanted.entries().next().value, big = pet.temper.room && pet.temper.room[0] >= 100;
    wanted.delete(key);
    const p = Pets.portrait(pet, { scale: big ? 0.78 : 0.95, dpr: 2, style: look });
    if (p) {
      portraits.set(key, p);
      for (const draw of places) draw(p);
    }
    if (wanted.size) setTimeout(nextPortrait, 20);
  }

  // A still picture of any pet, its feet at x, y. look = { presetId, wears, primaryColor, secondaryColor }
  const thumbBuffer = new StickerBuffer(136);
  function paintPet(ctx, pet, look, x, y, size = 1) {
    if (!isClay(pet)) {
      const k = size / 2;
      return withPortrait(pet, look, (p) => {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-over'; // its toy may be there already
        ctx.drawImage(p.canvas, x - p.ox * k, y - p.oy * k, p.w * k, p.h * k);
        ctx.restore();
      });
    }
    renderPetSticker(
      ctx,
      x,
      y - 26 * size,
      pet,
      {
        presetId: look.presetId || null,
        primaryColor: look.primaryColor || pet.defaultPrimary,
        secondaryColor: look.secondaryColor || pet.defaultSecondary,
        shading: settings.shading,
        artStyle: 'clay',
        outlineEnabled: true,
        outlineWidth: 2.8,
        scale: size,
        renderScale: 0.72,
        drawGroundShadow: true
      },
      { mode: 'idle', time: 0.4, facing: 1, visualFacing: 1, lookX: -0.2, lookY: 0 },
      thumbBuffer
    );
  }

  function renderAnimalGrid() {
    const grid = $('animalGrid');
    if (!grid) return;
    grid.innerHTML = '';
    const dict = t();

    const own = settings.customPets || [];
    const list =
      activeCategory === 'custom'
        ? own
        : Pets.all
            .concat(activeCategory === 'all' ? own : [])
            .filter((p) => Pets.has(Pets.engineOf(p)))
            .filter((p) => (activeStyle === 'all' || Pets.engineOf(p) === activeStyle) && (activeCategory === 'all' || p.category === activeCategory));

    list.forEach((pet) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'animal-card' + (settings.animalId === pet.id ? ' active' : '');
      card.dataset.petId = pet.id;

      const c = document.createElement('canvas');
      c.width = 168;
      c.height = 140;
      const cctx = c.getContext('2d');
      cctx.setTransform(2, 0, 0, 2, 0, 0);

      // Render crisp 3D clay pet slightly offset right, with its miniature 3D clay prop charm tucked neatly on the left!
      paintPet(cctx, pet, settings.animalId === pet.id ? settings : {}, 48, 62);

      renderClickMarker(cctx, 18, 46, {
        pointerMode: 'themed',
        pointerTheme: toyOf(pet).pointerTheme || 'yarn',
        petId: toyOf(pet).id,
        pointerColor: '#16161a',
        pointerSize: 0.62,
        clickPulse: 0,
        time: 0.4,
        walkPhase: 0
      });

      const name = document.createElement('span');
      name.className = 'animal-card-name';
      name.textContent = petDisplayName(pet);

      const propTag = document.createElement('span');
      propTag.className = 'animal-card-prop';
      const thKey = toyOf(pet).pointerTheme || 'yarn';
      propTag.textContent = (dict.pointerThemes && dict.pointerThemes[thKey]) || '';

      card.appendChild(c);
      card.appendChild(name);
      card.appendChild(propTag);

      card.addEventListener('click', () => {
        const first = (pet.presets || pet.colours || [])[0], defaultPresetId = (first && first.id) || null;
        if (window.MeowRenderer && window.MeowRenderer.preloadPresetSprites && Array.isArray(pet.presets)) {
          pet.presets.forEach((pr) => window.MeowRenderer.preloadPresetSprites(pet.id, pr.id));
        }
        patchSettings({
          animalId: pet.id,
          presetId: defaultPresetId,
          primaryColor: pet.defaultPrimary || null,
          secondaryColor: pet.defaultSecondary || null
        });
        stagePropTimer = 0.58;
        stagePropSpinVel = -12;
        stagePropWiggle = 0.9;
        renderAnimalGrid();
        renderColorPresets();
        if (settings.sounds) {
          const theme = settings.pointerMode === 'themed' ? toyOf(pet).pointerTheme || 'yarn' : null;
          window.MeowSound.play(pet.voice || 'cat', 'click', settings.volume, theme);
        }
      });

      grid.appendChild(card);
    });
  }

  function renderColorPresets() {
    const pet = petNow();
    const dict = t();
    const wrap = $('colorPresets');
    const colorsCard = $('colorsWrap');
    const presets = pet.presets || pet.colours || [];
    renderWardrobe(pet);
    if (colorsCard) {
      colorsCard.style.display = presets.length > 0 ? 'flex' : 'none';
    }
    if (!wrap) return;

    $('coloursSectionLabel').textContent = isZh()
      ? `${petDisplayName(pet)} · ${dict.coloursSuffix}`
      : `${petDisplayName(pet)} ${dict.coloursSuffix}`;

    // Preload all official 3D clay color variants for the active pet so switching is zero-latency!
    if (isClay(pet)) presets.forEach((pr) => window.MeowRenderer.preloadPresetSprites(pet.id, pr.id));

    const activeVariant = isClay(pet)
      ? window.MeowRenderer.resolveVariantPresetId(pet, settings)
      : presets.some((pr) => pr.id === settings.presetId) ? settings.presetId : null;

    wrap.innerHTML = '';
    presets.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = activeVariant ? p.id === activeVariant : idx === 0;
      btn.className = 'preset-pill' + (isActive ? ' active' : '');
      btn.dataset.presetId = p.id;
      const dot = document.createElement('span');
      dot.className = 'preset-dot';
      dot.style.background = p.primary;
      const lbl = document.createElement('span');
      lbl.textContent = isZh() ? p.labelZh || p.labelEn : p.labelEn;
      btn.appendChild(dot);
      btn.appendChild(lbl);
      btn.addEventListener('click', () => {
        if (isClay(pet)) window.MeowRenderer.preloadPresetSprites(pet.id, p.id);
        patchSettings({
          presetId: p.id,
          primaryColor: p.primary,
          secondaryColor: p.secondary || null
        });
        renderAnimalGrid();
        renderColorPresets();
        if (settings.sounds) {
          const theme = settings.pointerMode === 'themed' ? toyOf(pet).pointerTheme || 'yarn' : null;
          window.MeowSound.play(pet.voice || 'cat', 'click', settings.volume, theme);
        }
      });
      wrap.appendChild(btn);
    });
  }

  // Bell, bow, scarf, crown, glasses: dotkin's animals can wear one thing at each place.
  function renderWardrobe(pet) {
    const bar = $('wardrobeBar'), wrap = $('wardrobePills'), items = pet.engine === 'dotkin' ? Pets.ENGINES.dotkin.wardrobe : [];
    bar.style.display = items.length ? 'flex' : 'none';
    $('wardrobeLabel').textContent = isZh() ? '穿戴' : 'Wears';
    wrap.innerHTML = '';
    for (const item of items) {
      const on = settings.wears[item.place] === item.key, btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-pill plain' + (on ? ' active' : '');
      btn.textContent = isZh() ? item.labelZh : item.labelEn;
      btn.addEventListener('click', () => patchSettings({ wears: Object.assign({}, settings.wears, { [item.place]: on ? null : item.key }) }));
      wrap.appendChild(btn);
    }
  }

  function renderSwatchRow(containerId, colors, currentColor, onPick) {
    const wrap = $(containerId);
    if (!wrap) return;
    wrap.innerHTML = '';
    colors.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn' + ((currentColor || '').toLowerCase() === hex.toLowerCase() ? ' active' : '');
      btn.style.background = hex;
      btn.addEventListener('click', () => onPick(hex));
      wrap.appendChild(btn);
    });
  }

  function renderActionsView() {
    const coreGrid = $('coreActionsGrid');
    const spGrid = $('specialPetsGrid');
    if (!coreGrid || !spGrid) return;

    const dict = t();
    const curPet = petNow();

    coreGrid.innerHTML = '';
    ALL_STATES.forEach((key) => {
      const fixed = !isClay(curPet) && !LIVE_SWITCHES.has(key);
      const isOn = fixed || settings.actions[key] !== false;
      const card = document.createElement('div');
      card.className = 'action-bento-card' + (isOn ? '' : ' off');
      card.dataset.actionCard = key;

      const top = document.createElement('div');
      top.className = 'action-bento-top';

      const c = document.createElement('canvas');
      c.width = 132;
      c.height = 108;
      top.appendChild(c);

      const sw = document.createElement('label');
      sw.className = 'switch switch-sm';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = isOn;
      cb.addEventListener('click', (e) => e.stopPropagation());
      cb.addEventListener('change', () => {
        const nextActions = Object.assign({}, settings.actions, { [key]: cb.checked });
        patchSettings({ actions: nextActions });
      });
      const sl = document.createElement('span');
      sl.className = 'slider';
      sw.appendChild(cb);
      sw.appendChild(sl);
      if (!fixed) top.appendChild(sw);

      const name = document.createElement('div');
      name.className = 'action-bento-name';
      name.textContent = actionText(key, curPet).label;

      const desc = document.createElement('div');
      desc.className = 'action-bento-desc';
      desc.textContent = actionText(key, curPet).desc;

      card.appendChild(top);
      card.appendChild(name);
      card.appendChild(desc);

      card.addEventListener('click', () => {
        triggerStagePreview(key === 'play' ? 'click' : key);
      });

      coreGrid.appendChild(card);
    });

    // Signature moves with the pointer: only the clay pets have them.
    spGrid.innerHTML = '';
    $('specialSectionHead').style.display = spGrid.style.display = isClay(curPet) ? '' : 'none';
    if (!isClay(curPet)) return;
    const interactions = window.MeowInteractions;
    const specialMasterOn = settings.actions.special !== false;
    $('specialSectionHead').style.opacity = specialMasterOn ? '1' : '0.45';
    $('specialPerPetTitle').textContent = isZh()
      ? `${BUILTIN_PETS.length} 只动物专属光标互动`
      : `Per-pet signature moves (${BUILTIN_PETS.length})`;
    $('specialPerPetDesc').textContent = dict.specialPerPetDesc;

    BUILTIN_PETS.forEach((pet) => {
      const def = interactions ? interactions.getSpecialInteraction(pet.id, pet.archetype) : null;
      const card = document.createElement('div');
      card.className = 'special-pet-card';
      card.style.opacity = specialMasterOn ? '1' : '0.45';

      const info = document.createElement('div');
      info.className = 'special-pet-info';
      const title = document.createElement('div');
      title.className = 'special-pet-title';
      title.textContent =
        petDisplayName(pet) + ' · ' + (def ? (isZh() ? def.labelZh : def.labelEn) : '');
      const desc = document.createElement('div');
      desc.className = 'special-pet-desc';
      desc.textContent = def ? (isZh() ? def.descZh : def.descEn) : '';
      info.appendChild(title);
      info.appendChild(desc);

      const sw = document.createElement('label');
      sw.className = 'switch switch-sm';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !settings.specialActions || settings.specialActions[pet.id] !== false;
      cb.addEventListener('change', () => {
        patchSettings({ specialActions: { [pet.id]: cb.checked } });
      });
      const sl = document.createElement('span');
      sl.className = 'slider';
      sw.appendChild(cb);
      sw.appendChild(sl);

      card.appendChild(info);
      card.appendChild(sw);
      spGrid.appendChild(card);
    });
  }

  // ==================== SYNC ALL UI FROM SETTINGS ====================
  function syncUI() {
    const dict = t();
    const zh = isZh();
    const pet = petNow();
    const pName = petDisplayName(pet);
    const spDef = specialOf(pet);
    const hostPlatform = (window.meowAPI && window.meowAPI.platform) || 'win32';

    // Nav rail labels
    $('navLabelPets').textContent = zh ? '宠物' : 'Pets';
    dockPage.sync();
    $('navLabelActions').textContent = zh ? '动作' : 'Actions';
    $('navLabelCursor').textContent = zh ? '指针' : 'Cursor';
    $('navLabelGeneral').textContent = zh ? '设置' : 'System';
    $('btnLang').textContent = zh ? 'EN' : '中文';
    $('btnQuit').title = dict.quitApp;
    updateWorkspaceHeader();

    // Persistent stage column
    const keysOf = (which) => (settings[which] || '').replace(/\+/g, ' + ');
    const hotkeyText = keysOf('hotkey');
    $('statusPill').classList.toggle('paused', !settings.enabled);
    $('statusPillText').textContent = settings.enabled
      ? zh
        ? `运行中 · ${hotkeyText}`
        : `Active · ${hotkeyText}`
      : zh
      ? `已暂停 · ${hotkeyText}`
      : `Paused · ${hotkeyText}`;

    $('toggleMaster').checked = !!settings.enabled;
    $('heroTitle').textContent = pName;
    if (spDef) {
      $('stageSpecialPill').style.display = 'inline-flex';
      $('stageSpecialPill').textContent = zh ? `✨ ${spDef.labelZh}` : `✨ ${spDef.labelEn}`;
    } else {
      $('stageSpecialPill').style.display = 'none';
    }

    const activeThemeKey = toyOf(pet).pointerTheme || 'yarn';
    const activeThemeName = (dict.pointerThemes && dict.pointerThemes[activeThemeKey]) || dict.modeThemed;
    const pointerChipText =
      settings.pointerMode === 'themed'
        ? zh
          ? `专属 · ${activeThemeName}`
          : activeThemeName
        : settings.pointerMode === 'paw'
        ? dict.modePaw
        : settings.pointerMode === 'dot'
        ? dict.modeDot
        : dict.modeOwn;

    $('masterCardSub').textContent = !settings.enabled
      ? dict.togglePaused
      : settings.pointerMode === 'own'
      ? dict.toggleActiveOwn
      : `${dict.toggleActiveReplace} · ${pointerChipText}`;

    $('stageToyChipLabel').textContent = pointerChipText;
    $('stageToyChip').style.display = settings.pointerMode === 'own' ? 'none' : 'inline-flex';
    drawStageToyChipIcon(pet);

    $('stageHint').textContent = dict.stageHint;
    $('quickPreviewTitle').textContent = zh ? '动作试玩' : 'Quick preview';
    $('btnAllStates').textContent = zh ? '全部 9 种 ›' : 'All 9 states ›';
    buildStagePreviewRow();

    $('trayHint').textContent =
      hostPlatform === 'darwin'
        ? dict.trayHintMac || dict.trayHint
        : hostPlatform === 'linux'
        ? dict.trayHintLinux || dict.trayHint
        : dict.trayHint;

    // View 1: Pets appearance controls
    $('dropHint').textContent = dict.dropHint;
    $('btnAddFile').textContent = dict.addFile;
    $('btnExportFile').textContent = zh ? '导出' : 'Export';
    $('shadingTitle').textContent = dict.shadingTitle;
    $('shadingDesc').textContent = zh ? '立体软陶质感' : 'Soft studio light';
    $('toggleShading').checked = settings.shading !== false;
    for (const id of ['outlineWidthSection', 'clayToggles']) $(id).style.display = isClay(pet) ? '' : 'none'; // only stickers have an edge
    $('outlineTitle').textContent = dict.outlineTitle;
    $('outlineDesc').textContent = zh ? '模切轮廓与投影' : 'Die-cut white border';
    $('toggleOutline').checked = settings.outlineEnabled !== false;
    $('outlineWidthLabel').textContent = dict.outlineWidthTitle;
    const ow = settings.outlineWidth == null ? 3.5 : settings.outlineWidth;
    $('rangeOutlineWidth').value = Math.round(ow * 10);
    $('outlineWidthValue').textContent = `${ow.toFixed(1)}px`;
    $('outlineWidthSection').style.opacity = settings.outlineEnabled !== false ? '1' : '0.42';
    $('sizeLabel').textContent = dict.sizeTitle;
    $('rangeScale').value = Math.round((settings.scale || 1) * 100);
    $('sizeValue').textContent = `${Math.round((settings.scale || 1) * 100)}%`;

    // View 2: Actions headings
    $('actionsCoreTitle').textContent = zh ? '基础与招牌动作（点击卡片实时试玩）' : 'Core & signature moves (click to preview)';
    $('actionsIntro').textContent = dict.actionsIntro;

    // View 3: Cursor
    $('cursorModeHeading').textContent = zh ? '指针标记样式' : 'Pointer marker style';
    $('cursorIntro').textContent = dict.cursorIntro;
    $('alwaysInFrontTitle').textContent = dict.alwaysInFrontTitle;
    $('alwaysInFrontDesc').textContent = dict.alwaysInFrontDesc;
    $('toggleAlwaysInFront').checked = settings.alwaysInFront !== false;
    $('showEverywhereTitle').textContent = dict.showEverywhereTitle;
    $('showEverywhereDesc').textContent = dict.showEverywhereDesc;
    $('toggleShowEverywhere').checked = !!settings.showEverywhere;
    $('showInScreenshotsTitle').textContent = dict.showInScreenshotsTitle;
    $('showInScreenshotsDesc').textContent = dict.showInScreenshotsDesc;
    $('toggleShowInScreenshots').checked = !!settings.showInScreenshots;
    $('hideInFullscreenTitle').textContent = dict.hideInFullscreenTitle;
    $('hideInFullscreenDesc').textContent = dict.hideInFullscreenDesc;
    $('toggleHideInFullscreen').checked = settings.hideInFullscreen;
    $('yieldWhenTypingTitle').textContent = dict.yieldWhenTypingTitle;
    $('yieldWhenTypingDesc').textContent = dict.yieldWhenTypingDesc;
    $('toggleYieldWhenTyping').checked = settings.yieldWhenTyping;

    $('modeThemedLabel').textContent = zh ? `专属 · ${activeThemeName}` : activeThemeName;
    $('modeThemedSub').textContent = zh ? '3D 软陶专属互动挂件' : '3D clay themed charm';
    $('modePawLabel').textContent = dict.modePaw;
    $('modePawSub').textContent = zh ? '简约可爱肉垫标记' : 'Crisp paw click mark';
    $('modeDotLabel').textContent = dict.modeDot;
    $('modeDotSub').textContent = zh ? '极致轻量精准定位' : 'Minimal precision dot';
    $('modeOwnLabel').textContent = dict.modeOwn;
    $('modeOwnSub').textContent = zh ? '保留箭头，宠物伴飞' : 'Keep OS arrow cursor';

    document.querySelectorAll('.pointer-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.mode === settings.pointerMode);
    });
    drawThemedPointerPreviewIcon(pet);
    $('pointerStyleControls').style.display = settings.pointerMode === 'own' ? 'none' : 'block';
    $('pointerColorLabel').textContent = dict.pointerColour;
    $('pointerSizeLabel').textContent = dict.pointerSize;
    $('rangePointerSize').value = Math.round((settings.pointerSize || 1) * 100);
    $('pointerSizeVal').textContent = `${Math.round((settings.pointerSize || 1) * 100)}%`;

    // View 4: General
    $('soundsTitle').textContent = dict.soundsTitle;
    $('soundsDesc').textContent = dict.soundsDesc;
    $('toggleSounds').checked = settings.sounds !== false;
    $('volumeTitle').textContent = dict.volumeTitle;
    $('rangeVolume').value = Math.round((settings.volume == null ? 0.6 : settings.volume) * 100);
    $('volumeVal').textContent = `${Math.round((settings.volume == null ? 0.6 : settings.volume) * 100)}%`;
    $('startWithWinTitle').textContent =
      hostPlatform === 'darwin'
        ? dict.startWithMacTitle || dict.startWithWinTitle
        : hostPlatform === 'linux'
        ? dict.startWithLinuxTitle || dict.startWithWinTitle
        : dict.startWithWinTitle;
    $('startWithWinDesc').textContent =
      hostPlatform === 'darwin'
        ? dict.startWithMacDesc || dict.startWithWinDesc
        : hostPlatform === 'linux'
        ? dict.startWithLinuxDesc || dict.startWithWinDesc
        : dict.startWithWinDesc;
    $('toggleStartWithWin').checked = !!settings.startWithWindows;
    $('hotkeyTitle').textContent = dict.hotkeyTitle;
    $('hotkeyDesc').textContent = dict.hotkeyDesc;
    $('hideHotkeyTitle').textContent = dict.hideHotkeyTitle;
    $('hideHotkeyDesc').textContent = dict.hideHotkeyDesc;
    for (const [which, button] of Object.entries(HOTKEYS)) {
      $(button).textContent = recording === which ? dict.hotkeyRecording : keysOf(which);
      $(button).classList.toggle('recording', recording === which);
    }
    $('languageTitle').textContent = dict.languageTitle;
    $('languageDesc').textContent = dict.languageDesc;
    $('safetyTitle').textContent = zh ? '系统指针应急保护' : 'System cursor safety';
    $('safetyDesc').textContent = zh ? '如果原生指针异常隐藏，点击按钮可立即还原' : 'Instantly restore your native OS cursor anytime';
    $('btnRestoreCursor').textContent = dict.restoreCursorBtn;
    const version = new URLSearchParams(location.search).get('version') || '';
    $('brandVersion').textContent = version.replace(/\.\d+$/, '');
    $('aboutVersion').textContent = `v${version}`;
    $('aboutSub').textContent = zh
      ? `100% 本地离线 · 免费开源 · ${Pets.all.length} 只宠物 · Win / macOS / Linux`
      : `100% offline · Open source · ${Pets.all.length} pets · Win / macOS / Linux`;
    const from = { puwpet: 'puwpet (erikpuw)', dotkin: 'dotkin', schnauzer: 'pet-cursor-win (awu5425)' };
    $('aboutFrom').textContent = [`${zh ? '软陶宠物与应用' : 'Clay pets and the app'}: MeowCursor (Lergo55)`]
      .concat(Pets.ORDER.filter((e) => from[e]).map((e) => `${zh ? Pets.STYLES[e].labelZh : Pets.STYLES[e].labelEn}: ${from[e]}`))
      .join(' · ');
    $('btnNotice').textContent = zh ? '来源与许可证' : 'Credits and licences';

    $('allStatesModalTitle').textContent = dict.allStates;
    $('allStatesModalSub').textContent = zh
      ? '点击任意卡片即可试听音效并在舞台演示'
      : 'Click any card to preview on the stage with sound';

    document.querySelectorAll('.lang-opt').forEach((el) => {
      el.classList.toggle('active', el.dataset.lang === settings.language);
    });

    renderSwatchRow('pointerColorSwatches', POINTER_COLOR_SWATCHES, settings.pointerColor || '#16161a', (hex) => {
      patchSettings({ pointerColor: hex });
    });

    renderCategoryTabs();
    if (activeView === 'pets') {
      renderAnimalGrid();
      renderColorPresets();
    } else if (activeView === 'actions') {
      renderActionsView();
    }
    if (isAllStatesOpen) buildAllStatesModal();
    syncSliderFills();
  }

  function syncSliderFills() {
    document.querySelectorAll('.range-input').forEach((input) => {
      const min = Number(input.min || 0);
      const max = Number(input.max || 100);
      const val = Number(input.value || 0);
      const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
      input.style.setProperty('--pct', `${pct.toFixed(1)}%`);
    });
  }

  function drawStageToyChipIcon(pet) {
    const c = $('stageToyChipCanvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 22, 22);
    renderClickMarker(ctx, 11, 11, {
      pointerMode: settings.pointerMode === 'own' ? 'themed' : settings.pointerMode,
      pointerTheme: toyOf(pet).pointerTheme || 'yarn',
      petId: toyOf(pet).id,
      pointerColor: settings.pointerColor,
      pointerSize: settings.pointerMode === 'dot' ? 1.2 : settings.pointerMode === 'paw' ? 0.85 : 0.50,
      clickPulse: 0,
      time: 0.4,
      walkPhase: 0
    });
  }

  function drawThemedPointerPreviewIcon(pet) {
    const c = $('themedPointerIcon');
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 38, 38);
    renderClickMarker(ctx, 19, 19, {
      pointerMode: 'themed',
      pointerTheme: toyOf(pet).pointerTheme || 'yarn',
      petId: toyOf(pet).id,
      pointerColor: settings.pointerColor,
      pointerSize: 0.82,
      clickPulse: 0,
      time: 0.4,
      walkPhase: 0
    });
  }

  // ==================== INTERACTIVE STAGE PREVIEW ====================
  function triggerStagePreview(mode) {
    forcedStageMode = mode;
    forcedStageUntil = performance.now() + (mode === 'rest' || mode === 'shake' ? 3200 : 1900);
    if (live) live.play(mode);
    if (mode === 'click' || mode === 'special') {
      stageClickPulse = 1.0;
      stagePropTimer = 0.62;
      stagePropSpinVel = -14;
      stagePropWiggle = 1.0;
    }
    if (mode === 'volume') {
      const kinds = ['up', 'down', 'mute'];
      stageVolumeKind = kinds[(kinds.indexOf(stageVolumeKind) + 1) % kinds.length];
    }
    if (settings.sounds) {
      const pet = petNow();
      const theme = settings.pointerMode === 'themed' ? toyOf(pet).pointerTheme || 'yarn' : null;
      window.MeowSound.play(pet.voice || 'cat', mode, settings.volume, theme);
    }
    buildStagePreviewRow();
  }

  function setupStageInteractions() {
    const stage = $('stageContainer');
    const getRel = (e) => {
      const r = stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    };

    stage.addEventListener('mousemove', (e) => {
      const p = getRel(e);
      stageHovering = true;
      stagePointerX = p.x;
      stagePointerY = p.y;

      const dx = p.x - stageLastX;
      stageLastX = p.x;

      if (stageIsDown && Math.hypot(p.x - stageDownX, p.y - stageDownY) > 10) {
        stageIsDragging = true;
      }

      if (Math.abs(dx) > 10 && !live) {
        const sign = dx > 0 ? 1 : -1;
        const now = performance.now();
        if (stageLastDxSign !== 0 && sign !== stageLastDxSign) {
          stageReversals.push(now);
          while (stageReversals.length && now - stageReversals[0] > 480) stageReversals.shift();
          if (stageReversals.length >= 4) {
            stageReversals = [];
            triggerStagePreview('shake');
          }
        }
        stageLastDxSign = sign;
      }
    });

    stage.addEventListener('mouseleave', () => {
      stageHovering = false;
      stageIsDown = false;
      stageIsDragging = false;
    });

    stage.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      const p = getRel(e);
      if (live && live.pet) {
        live.stop();
        live.pet.press(e.button === 2 ? 1 : e.button === 1 ? 2 : 0);
        stageClickPulse = 1;
        stagePropWiggle = 1;
        return;
      }
      stageIsDown = true;
      stageIsDragging = false;
      stageDownX = p.x;
      stageDownY = p.y;
      const petCenterX = p.w * 0.5 + stagePetX;
      const petCenterY = p.h * 0.44 + stagePetY;
      const hitPet = Math.hypot(p.x - petCenterX, p.y - petCenterY) < 62;
      triggerStagePreview(hitPet ? 'special' : 'click');
    });

    window.addEventListener('mouseup', (e) => {
      if (live && live.pet) live.pet.release(e.button === 2 ? 1 : e.button === 1 ? 2 : 0);
      stageIsDown = false;
      stageIsDragging = false;
    });

    stage.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (live && live.pet) return live.pet.wheel(-e.deltaY);
        stageRollAngle += (e.deltaY > 0 ? 1 : -1) * 0.7;
        forcedStageMode = 'scroll';
        forcedStageUntil = performance.now() + 800;
        buildStagePreviewRow();
      },
      { passive: false }
    );
  }

  // ==================== IMPORT / EXPORT .catcursor & CUSTOM IMAGES ====================
  async function handleImportedFile(file) {
    if (!file) return;
    const dict = t();
    const lower = file.name.toLowerCase();

    try {
      if (lower.endsWith('.catcursor') || lower.endsWith('.json')) {
        const text = await file.text();
        const data = JSON.parse(text);
        const id = 'custom_' + Date.now();
        const newPet = {
          id,
          category: 'custom',
          archetype: data.archetype || 'cat',
          pattern: data.pattern || 'solid',
          voice: data.voice || 'cat',
          pointerTheme: data.pointerTheme || 'yarn',
          nameEn: data.nameEn || data.name || file.name.replace(/\.(catcursor|json)$/i, ''),
          nameZh: data.nameZh || data.name || file.name.replace(/\.(catcursor|json)$/i, ''),
          defaultPrimary: data.primaryColor || '#151519',
          defaultSecondary: data.secondaryColor || '#2d2d35',
          defaultEyeRing: data.eyeRingColor || '#f2c144',
          customImage: !!data.imageDataUrl,
          imageDataUrl: data.imageDataUrl || null
        };
        const nextCustom = (settings.customPets || []).concat([newPet]);
        activeCategory = 'custom';
        setView('pets');
        patchSettings({
          customPets: nextCustom,
          animalId: newPet.id,
          primaryColor: newPet.defaultPrimary,
          secondaryColor: newPet.defaultSecondary,
          eyeRingColor: newPet.defaultEyeRing
        });
        showToast(`${dict.importSuccess}: ${petDisplayName(newPet)}`);
      } else if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          const id = 'custom_img_' + Date.now();
          const cleanName = file.name.replace(/\.[^.]+$/, '');
          const newPet = {
            id,
            category: 'custom',
            archetype: 'cat',
            pattern: 'solid',
            voice: 'cat',
            nameEn: cleanName,
            nameZh: cleanName,
            defaultPrimary: '#151519',
            defaultSecondary: '#2d2d35',
            defaultEyeRing: '#f2c144',
            customImage: true,
            imageDataUrl: reader.result
          };
          const nextCustom = (settings.customPets || []).concat([newPet]);
          activeCategory = 'custom';
          setView('pets');
          patchSettings({
            customPets: nextCustom,
            animalId: newPet.id
          });
          showToast(`${dict.importSuccess}: ${cleanName}`);
        };
        reader.readAsDataURL(file);
      } else {
        showToast(dict.importError);
      }
    } catch (_err) {
      showToast(dict.importError);
    }
  }

  function exportCurrentPet() {
    const pet = petNow();
    const payload = {
      format: 'meow-cursor-pet-v1',
      nameEn: pet.nameEn,
      nameZh: pet.nameZh,
      archetype: pet.archetype,
      pattern: pet.pattern,
      voice: pet.voice,
      pointerTheme: pet.pointerTheme || 'yarn',
      petId: pet.id,
      primaryColor: settings.primaryColor,
      secondaryColor: settings.secondaryColor,
      eyeRingColor: settings.eyeRingColor,
      shading: settings.shading,
      outlineEnabled: settings.outlineEnabled,
      imageDataUrl: pet.imageDataUrl || null
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(pet.id || 'pet').replace(/[^a-z0-9_-]/gi, '_')}.catcursor`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(t().exportSuccess);
  }

  // ==================== ANIMATION LOOP ====================
  let lastAnimMs = performance.now();
  const clampTo = (v, most) => Math.max(-most, Math.min(most, v));

  function renderFrame(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastAnimMs) / 1000));
    lastAnimMs = nowMs;
    if (activeView === 'dock') dockPage.frame(dt);
    const tSec = nowMs / 1000;

    const pet = petNow();
    const baseStyle = {
      presetId: settings.presetId || null,
      primaryColor: settings.primaryColor || pet.defaultPrimary,
      secondaryColor: settings.secondaryColor || pet.defaultSecondary,
      shading: settings.shading,
      artStyle: 'clay',
      outlineEnabled: settings.outlineEnabled,
      outlineWidth: settings.outlineWidth
    };

    // 1. Main Interactive 3D Ceramic Plinth Diorama
    const stageCanvas = $('stageCanvas');
    const stageRect = stageCanvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (stageRect.width > 0 && stageRect.height > 0) {
      const targetW = Math.round(stageRect.width * dpr);
      const targetH = Math.round(stageRect.height * dpr);
      if (stageCanvas.width !== targetW || stageCanvas.height !== targetH) {
        stageCanvas.width = targetW;
        stageCanvas.height = targetH;
      }
      const sctx = stageCanvas.getContext('2d');
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sctx.clearRect(0, 0, stageRect.width, stageRect.height);

      const cx = stageRect.width * 0.5;
      const cy = stageRect.height * 0.44;

      // Sculpted 3D Studio Ceramic/Clay Pedestal (replaces flat yellow oval)
      const matRx = Math.min(118, stageRect.width * 0.38);
      const matRy = 34;
      const py = cy + 36;

      // Soft warm floor bounce shadow beneath plinth
      sctx.save();
      sctx.fillStyle = 'rgba(182, 102, 54, 0.14)';
      sctx.beginPath();
      sctx.ellipse(cx, py + 11, matRx * 1.02, matRy * 0.92, 0, 0, Math.PI * 2);
      sctx.fill();

      // Plinth extruded ceramic bevel rim
      const rimGrad = sctx.createLinearGradient(cx - matRx, py, cx + matRx, py + 14);
      rimGrad.addColorStop(0, '#f3cfb4');
      rimGrad.addColorStop(0.5, '#f9dfca');
      rimGrad.addColorStop(1, '#e8bc9b');
      sctx.fillStyle = rimGrad;
      sctx.beginPath();
      sctx.ellipse(cx, py + 6, matRx, matRy, 0, 0, Math.PI * 2);
      sctx.fill();

      // Plinth top porcelain surface
      const topGrad = sctx.createRadialGradient(cx - 18, py - 10, 8, cx, py, matRx);
      topGrad.addColorStop(0, '#fffdf9');
      topGrad.addColorStop(0.65, '#fff1e4');
      topGrad.addColorStop(1, '#f8d9be');
      sctx.fillStyle = topGrad;
      sctx.beginPath();
      sctx.ellipse(cx, py, matRx, matRy, 0, 0, Math.PI * 2);
      sctx.fill();
      sctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      sctx.lineWidth = 1.5;
      sctx.stroke();

      // Soft recessed tangerine ring accent on plinth
      sctx.strokeStyle = 'rgba(239, 125, 59, 0.18)';
      sctx.lineWidth = 1.2;
      sctx.beginPath();
      sctx.ellipse(cx, py, matRx * 0.82, matRy * 0.78, 0, 0, Math.PI * 2);
      sctx.stroke();
      sctx.restore();

      if (!isClay(pet)) {
        const s = liveStage(pet), feetY = py + 2;
        // It may walk about on the plinth, no further.
        s.hand = stageHovering ? { x: clampTo(stagePointerX - cx, 92), y: clampTo(stagePointerY - feetY, 30) } : null;
        if (s.step(dt)) Pets.refresh([s.pet], dt);
        if (stageClickPulse > 0) stageClickPulse = Math.max(0, stageClickPulse - dt * 3.5);
        if (stagePropWiggle > 0) stagePropWiggle = Math.max(0, stagePropWiggle - dt * 2.5);
        if (forcedStageMode && nowMs > forcedStageUntil) {
          forcedStageMode = null;
          buildStagePreviewRow();
        }
        s.draw(sctx, cx, feetY);
        if (settings.pointerMode !== 'own') {
          renderClickMarker(sctx, stageHovering ? stagePointerX : cx - 72, stageHovering ? stagePointerY : cy + 32, {
            pointerMode: settings.pointerMode,
            pointerTheme: toyOf(pet).pointerTheme || 'yarn',
            petId: toyOf(pet).id,
            pointerColor: settings.pointerColor,
            pointerSize: (settings.pointerSize || 1) * 1.18,
            clickPulse: stageClickPulse,
            propSpin: 0,
            propWiggle: stagePropWiggle,
            time: tSec,
            walkPhase: 0
          });
        }
      } else {
      if (live) dropLive();
      const prevStagePetX = stagePetX;
      let mode = 'idle';
      let actionProgress = 0;
      if (stageIsDragging) {
        mode = 'drag';
        const targetDragX = Math.max(-72, Math.min(72, stagePointerX - cx));
        const targetDragY = Math.max(-34, Math.min(24, stagePointerY - cy + 10));
        const df = 1 - Math.exp(-22 * dt);
        stagePetX += (targetDragX - stagePetX) * df;
        stagePetY += (targetDragY - stagePetY) * df;
      } else if (forcedStageMode && nowMs < forcedStageUntil) {
        mode = forcedStageMode;
        if (mode === 'click') {
          actionProgress = (nowMs % 580) / 580;
        } else if (mode === 'special') {
          const def = window.MeowInteractions
            ? window.MeowInteractions.getSpecialInteraction(pet.id, pet.archetype)
            : null;
          const cycleMs = Math.round(((def && def.duration) || 1) * 1000) + 450;
          actionProgress = Math.min(1, (nowMs % cycleMs) / (((def && def.duration) || 1) * 1000));
        } else if (mode === 'volume') {
          actionProgress = (nowMs % 820) / 820;
        } else if (mode === 'scroll') {
          stageRollAngle += dt * 7.5;
        } else if (mode === 'move') {
          const pace = Math.sin(tSec * 2.4);
          const nextX = pace * 40;
          const dxPace = nextX - stagePetX;
          if (Math.abs(dxPace) > 0.2) {
            const nf = dxPace < 0 ? 1 : -1;
            if (nf !== stageFacing) { stageFacing = nf; stageTurnBounce = 1.0; }
          }
          stagePetX = nextX;
          stagePetY = 0;
          stageWalkPhase += Math.min(dt * 11.5, Math.max(dt * 7.4, Math.abs(dxPace) * 0.065));
        }
      } else {
        if (forcedStageMode) {
          forcedStageMode = null;
          buildStagePreviewRow();
        }
        if (stageHovering) {
          const relCursorX = Math.max(-76, Math.min(76, stagePointerX - cx));
          const relCursorY = Math.max(-34, Math.min(26, stagePointerY - cy));
          const toX = relCursorX - stagePetX;
          const toY = relCursorY - stagePetY;
          const dist = Math.hypot(toX, toY);
          const stopR = 36;
          if (dist > stopR) {
            const excess = dist - stopR;
            const step = Math.min(excess, Math.max(90, excess * 6.5) * dt);
            const sxStep = (toX / dist) * step;
            const syStep = (toY / dist) * step;
            stagePetX = Math.max(-62, Math.min(62, stagePetX + sxStep));
            stagePetY = Math.max(-20, Math.min(20, stagePetY + syStep));
            if (Math.abs(sxStep) > 0.35) {
              const nf = sxStep < 0 ? 1 : -1;
              if (nf !== stageFacing) { stageFacing = nf; stageTurnBounce = 1.0; }
            }
            mode = 'move';
            stageWalkPhase += Math.min(dt * 12.2, Math.max(dt * 7.0, step * 0.065));
          } else if (Math.abs(toX) > 12) {
            const nf = toX < 0 ? 1 : -1;
            if (nf !== stageFacing) { stageFacing = nf; stageTurnBounce = 1.0; }
          }
        } else {
          const backDx = 0 - stagePetX;
          const backDy = 0 - stagePetY;
          const backDist = Math.hypot(backDx, backDy);
          if (backDist > 2) {
            const step = Math.min(backDist, Math.max(70, backDist * 5) * dt);
            stagePetX += (backDx / backDist) * step;
            stagePetY += (backDy / backDist) * step;
            if (Math.abs(backDx) > 3) {
              const nf = backDx < 0 ? 1 : -1;
              if (nf !== stageFacing) { stageFacing = nf; stageTurnBounce = 1.0; }
            }
            mode = 'move';
            stageWalkPhase += Math.min(dt * 12.2, Math.max(dt * 7.0, step * 0.065));
          } else {
            stagePetX = 0;
            stagePetY = 0;
            stageFacing = 1;
          }
        }
      }

      const newStageVx = (stagePetX - prevStagePetX) / dt;
      const stageAx = (newStageVx - stagePetVx) / dt;
      stagePetVx = newStageVx;

      if (mode !== stageMode) {
        if ((stageMode === 'move' || stageMode === 'drag') && mode === 'idle') {
          stageLandingSquash = 0.78;
        }
        stagePrevMode = stageMode;
        stageMode = mode;
        stagePoseBlend = 0;
        stagePosePop = 1.0;
      }
      if (stagePoseBlend < 1) stagePoseBlend = Math.min(1, stagePoseBlend + dt * 11.5);
      if (stagePosePop > 0) stagePosePop = Math.max(0, stagePosePop - dt * 5.2);
      if (stageTurnBounce > 0) stageTurnBounce = Math.max(0, stageTurnBounce - dt * 9.5);
      if (stageLandingSquash > 0) stageLandingSquash = Math.max(0, stageLandingSquash - dt * 5.8);

      if (stageVisualFacing !== stageFacing) {
        const diff = stageFacing - stageVisualFacing;
        const stepF = Math.sign(diff) * 18.5 * dt;
        stageVisualFacing = Math.abs(stepF) >= Math.abs(diff) ? stageFacing : stageVisualFacing + stepF;
      }

      const bendTarget = Math.max(-5.5, Math.min(5.5, -stageAx * stageFacing * 0.0012 + -stagePetVx * stageFacing * 0.008));
      stageBodyBendVelX += ((bendTarget - stageBodyBendX) * 155 - stageBodyBendVelX * 14.5) * dt;
      stageBodyBendX += stageBodyBendVelX * dt;

      const swingTarget = mode === 'drag' ? Math.max(-0.42, Math.min(0.42, stagePetVx * stageFacing * 0.0012)) : 0;
      stageDragSwingVel += ((swingTarget - stageDragSwing) * 130 - stageDragSwingVel * 11.5) * dt;
      stageDragSwing += stageDragSwingVel * dt;

      if (stageClickPulse > 0) stageClickPulse = Math.max(0, stageClickPulse - dt * 3.5);
      if (stagePropTimer > 0) stagePropTimer = Math.max(0, stagePropTimer - dt);
      if (stagePropWiggle > 0) stagePropWiggle = Math.max(0, stagePropWiggle - dt * 2.5);
      stagePropSpin += stagePropSpinVel * dt;
      stagePropSpinVel *= Math.pow(0.03, dt);

      const petDrawX = cx + stagePetX;
      const petDrawY = cy - 4 + stagePetY;
      const specialDef =
        mode === 'special' && window.MeowInteractions
          ? window.MeowInteractions.getSpecialInteraction(pet.id, pet.archetype)
          : null;
      const markerX = specialDef ? petDrawX - stageFacing * 56 : stageHovering ? stagePointerX : cx - 56;
      const markerY = specialDef ? petDrawY + 20 : stageHovering ? stagePointerY : cy + 32;

      const lookDx = markerX - petDrawX;
      const lookDy = markerY - petDrawY;
      const lookDist = Math.max(1, Math.hypot(lookDx, lookDy));

      const targetWB = mode === 'move' ? 1 : 0;
      const targetRB = mode === 'rest' ? 1 : 0;
      stageWalkBlend += (targetWB - stageWalkBlend) * (1 - Math.exp(-(targetWB ? 16 : 11) * dt));
      stageRestBlend += (targetRB - stageRestBlend) * (1 - Math.exp(-(targetRB ? 5 : 14) * dt));

      const stageState = {
        mode,
        prevMode: stagePrevMode,
        poseBlend: stagePoseBlend,
        posePop: stagePosePop,
        time: tSec,
        walkPhase: stageWalkPhase,
        walkBlend: stageWalkBlend,
        restBlend: stageRestBlend,
        rollAngle: stageRollAngle,
        facing: stageFacing,
        visualFacing: stageVisualFacing,
        turnBounce: stageTurnBounce,
        landingSquash: stageLandingSquash,
        bodyBendX: stageBodyBendX,
        dragTilt: mode === 'drag' ? stageDragSwing : 0,
        lookX: (lookDx / lookDist) * stageFacing,
        lookY: lookDy / lookDist,
        actionProgress,
        volumeKind: stageVolumeKind,
        specialActive: mode === 'special',
        specialKind: specialDef ? specialDef.kind : null,
        specialMotion: specialDef ? specialDef.motion : null,
        specialEffect: specialDef ? specialDef.effect : null,
        specialPose: specialDef ? specialDef.pose : null,
        specialProgress: mode === 'special' ? actionProgress : 0
      };

      const drawStageMarker = () => {
        if (settings.pointerMode === 'own') return;
        renderClickMarker(sctx, markerX, markerY, {
          pointerMode: settings.pointerMode,
          pointerTheme: toyOf(pet).pointerTheme || 'yarn',
          petId: toyOf(pet).id,
          pointerColor: settings.pointerColor,
          pointerSize: (settings.pointerSize || 1) * 1.18,
          clickPulse: stageClickPulse,
          propSpin: stagePropSpin,
          propWiggle: stagePropWiggle,
          time: tSec,
          walkPhase: stageWalkPhase
        });
      };

      const drawStageInteraction = () => {
        if (settings.pointerMode !== 'themed' && mode !== 'special') return;
        renderPropInteraction(sctx, petDrawX, petDrawY, markerX, markerY, {
          pointerMode: settings.pointerMode,
          pointerTheme: toyOf(pet).pointerTheme || 'yarn',
          petId: toyOf(pet).id,
          pointerColor: settings.pointerColor,
          pointerSize: (settings.pointerSize || 1) * 1.18,
          petScale: Math.max(0.75, Math.min(1.24, settings.scale || 1)) * 1.56,
          mode,
          facing: stageFacing,
          time: tSec,
          propInteractActive: stagePropTimer > 0,
          propInteractProgress: stagePropTimer > 0 ? 1 - stagePropTimer / 0.62 : 0,
          specialActive: mode === 'special',
          specialEffect: specialDef ? specialDef.effect : null,
          specialProgress: mode === 'special' ? actionProgress : 0
        });
      };

      const drawStagePet = () => {
        renderPetSticker(
          sctx,
          petDrawX,
          petDrawY,
          pet,
          Object.assign({}, baseStyle, {
            scale: Math.max(0.75, Math.min(1.24, settings.scale || 1)),
            renderScale: 1.56,
            drawGroundShadow: true
          }),
          stageState,
          stageBuffer
        );
      };

      if (settings.alwaysInFront) {
        drawStagePet();
        drawStageInteraction();
        drawStageMarker();
      } else {
        drawStageMarker();
        drawStageInteraction();
        drawStagePet();
      }
      }
    }

    // 2. Helper to render mini animated previews (used by Actions View 9 cards & All States Modal)
    const renderMiniState = (canvas, mode, renderScale) => {
      if (!canvas) return;
      const cctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      cctx.clearRect(0, 0, w, h);
      if (!isClay(pet)) {
        const s = liveCard(pet, mode), k = w / (renderScale > 1 ? 118 : 104);
        s.step(dt);
        cctx.save();
        cctx.scale(k, k);
        s.draw(cctx, w / k / 2, (h / k) * 0.84, true);
        cctx.restore();
        return;
      }

      let buf = thumbBuffers.get(mode);
      if (!buf) {
        buf = new StickerBuffer(140);
        thumbBuffers.set(mode, buf);
      }

      const isPlay = mode === 'play';
      const isSpecial = mode === 'special';
      const specialDef =
        isSpecial && window.MeowInteractions
          ? window.MeowInteractions.getSpecialInteraction(pet.id, pet.archetype)
          : null;
      const cycle = (tSec * 1.15) % 1;
      const specialCycle = specialDef
        ? Math.min(1, ((tSec * 1000) % (specialDef.duration * 1000 + 450)) / (specialDef.duration * 1000))
        : cycle;
      const miniState = {
        mode: isPlay ? 'click' : mode,
        time: tSec,
        walkPhase: tSec * 8.6,
        rollAngle: tSec * 6.0,
        facing: 1,
        lookX: isPlay || isSpecial ? -0.4 : -0.25,
        lookY: isPlay || isSpecial ? 0.15 : 0,
        actionProgress: isSpecial ? specialCycle : isPlay ? cycle : (tSec * 1.35) % 1,
        volumeKind: 'up',
        specialActive: isSpecial,
        specialKind: specialDef ? specialDef.kind : null,
        specialMotion: specialDef ? specialDef.motion : null,
        specialEffect: specialDef ? specialDef.effect : null,
        specialPose: specialDef ? specialDef.pose : null,
        specialProgress: isSpecial ? specialCycle : 0
      };

      const petX = isPlay || isSpecial ? w * 0.62 : w / 2;
      const petY = h * 0.56;
      renderPetSticker(
        cctx,
        petX,
        petY,
        pet,
        Object.assign({}, baseStyle, {
          scale: 1,
          renderScale: isPlay || isSpecial ? renderScale * 0.92 : renderScale,
          drawGroundShadow: true
        }),
        miniState,
        buf
      );

      if (isPlay || isSpecial) {
        const propX = w * 0.25;
        const propY = h * 0.66;
        renderPropInteraction(cctx, petX, petY, propX, propY, {
          pointerMode: 'themed',
          pointerTheme: toyOf(pet).pointerTheme || 'yarn',
          petId: toyOf(pet).id,
          pointerColor: settings.pointerColor,
          pointerSize: 1.05,
          petScale: renderScale * 0.92,
          mode: isSpecial ? 'special' : 'click',
          facing: 1,
          time: tSec,
          propInteractActive: true,
          propInteractProgress: cycle,
          specialActive: isSpecial,
          specialEffect: specialDef ? specialDef.effect : null,
          specialProgress: isSpecial ? specialCycle : 0
        });
        renderClickMarker(cctx, propX, propY, {
          pointerMode: 'themed',
          pointerTheme: toyOf(pet).pointerTheme || 'yarn',
          petId: toyOf(pet).id,
          pointerColor: settings.pointerColor,
          pointerSize: 1.1,
          clickPulse: Math.max(0, 1 - cycle * 1.5),
          propSpin: -cycle * 6,
          propWiggle: Math.sin(cycle * Math.PI),
          time: tSec,
          walkPhase: 0
        });
      }
    };

    if (activeView === 'actions') {
      document.querySelectorAll('.action-bento-card').forEach((card) => {
        renderMiniState(card.querySelector('canvas'), card.dataset.actionCard, 0.92);
      });
    }

    if (isAllStatesOpen) {
      document.querySelectorAll('.modal-state-card').forEach((card) => {
        renderMiniState(card.querySelector('canvas'), card.dataset.modalState, 1.2);
      });
    }

    if (liveCards.size) {
      if (activeView !== 'actions' && !isAllStatesOpen) {
        for (const c of liveCards.values()) c.free();
        liveCards.clear();
      } else {
        Pets.refresh([...liveCards.values()].map((c) => c.pet).filter(Boolean), dt);
      }
    }

    requestAnimationFrame(renderFrame);
  }

  // ==================== WIRE EVENTS ====================
  function bindEvents() {
    document.querySelectorAll('#railNav .rail-btn').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.view));
    });

    $('statusPill').addEventListener('click', () => patchSettings({ enabled: !settings.enabled }));
    $('stageToyChip').addEventListener('click', (e) => {
      e.stopPropagation();
      triggerStagePreview('special');
    });
    $('stageSpecialPill').addEventListener('click', (e) => {
      e.stopPropagation();
      triggerStagePreview('special');
    });

    $('btnAllStates').addEventListener('click', () => setAllStatesModal(true));
    $('btnCloseModal').addEventListener('click', () => setAllStatesModal(false));
    $('allStatesModal').addEventListener('click', (e) => {
      if (e.target === $('allStatesModal')) setAllStatesModal(false);
    });

    $('btnLang').addEventListener('click', () => {
      patchSettings({ language: settings.language === 'zh' ? 'en' : 'zh' });
    });
    document.querySelectorAll('.lang-opt').forEach((btn) => {
      btn.addEventListener('click', () => patchSettings({ language: btn.dataset.lang }));
    });

    $('btnMinimize').addEventListener('click', () => window.meowAPI && window.meowAPI.minimizeWindow());
    $('btnClose').addEventListener('click', () => window.meowAPI && window.meowAPI.closeWindow());
    $('btnQuit').addEventListener('click', () => window.meowAPI && window.meowAPI.quitApp());
    $('btnNotice').addEventListener('click', () => window.meowAPI && window.meowAPI.openNotice());
    $('btnRestoreCursor').addEventListener('click', () => {
      if (window.meowAPI) window.meowAPI.restoreCursor();
      showToast(isZh() ? '已恢复系统原生指针' : 'System cursor restored');
    });

    // Master & appearance toggles
    $('toggleMaster').addEventListener('change', (e) => patchSettings({ enabled: e.target.checked }));
    $('toggleShading').addEventListener('change', (e) => patchSettings({ shading: e.target.checked }));
    $('toggleOutline').addEventListener('change', (e) => patchSettings({ outlineEnabled: e.target.checked }));
    $('rangeOutlineWidth').addEventListener('input', (e) => {
      patchSettings({ outlineWidth: Number(e.target.value) / 10 });
    });
    $('rangeScale').addEventListener('input', (e) => {
      patchSettings({ scale: Number(e.target.value) / 100 });
    });

    // Cursor settings
    $('toggleAlwaysInFront').addEventListener('change', (e) => patchSettings({ alwaysInFront: e.target.checked }));
    $('toggleShowEverywhere').addEventListener('change', (e) => patchSettings({ showEverywhere: e.target.checked }));
    $('toggleShowInScreenshots').addEventListener('change', (e) =>
      patchSettings({ showInScreenshots: e.target.checked })
    );
    $('toggleHideInFullscreen').addEventListener('change', (e) => patchSettings({ hideInFullscreen: e.target.checked }));
    $('toggleYieldWhenTyping').addEventListener('change', (e) => patchSettings({ yieldWhenTyping: e.target.checked }));
    document.querySelectorAll('.pointer-card').forEach((card) => {
      card.addEventListener('click', () => patchSettings({ pointerMode: card.dataset.mode }));
    });
    $('rangePointerSize').addEventListener('input', (e) => {
      patchSettings({ pointerSize: Number(e.target.value) / 100 });
    });

    // General settings
    $('toggleSounds').addEventListener('change', (e) => {
      patchSettings({ sounds: e.target.checked });
      if (e.target.checked) {
        const pet = petNow();
        window.MeowSound.play(pet.voice || 'cat', 'click', settings.volume);
      }
    });
    $('rangeVolume').addEventListener('input', (e) => {
      patchSettings({ volume: Number(e.target.value) / 100 });
    });
    $('rangeVolume').addEventListener('change', () => {
      if (settings.sounds) {
        const pet = petNow();
        window.MeowSound.play(pet.voice || 'cat', 'click', settings.volume);
      }
    });
    $('toggleStartWithWin').addEventListener('change', (e) =>
      patchSettings({ startWithWindows: e.target.checked })
    );

    // Hotkey recorder
    for (const [which, button] of Object.entries(HOTKEYS)) {
      $(button).addEventListener('click', () => {
        recording = recording === which ? null : which;
        syncUI();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (!recording) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        recording = null;
        syncUI();
        return;
      }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;

      const parts = [];
      if (e.ctrlKey) parts.push('Control');
      if (e.metaKey) parts.push(window.meowAPI && window.meowAPI.platform === 'darwin' ? 'Command' : 'Super');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      if (parts.length === 0) parts.push('Alt');
      // By the place on the keyboard: on a Mac, Alt and C type a Ç.
      const letter = /^(?:Key|Digit)(.)$/.exec(e.code), arrow = /^Arrow(\w+)$/.exec(e.key);
      parts.push(letter ? letter[1] : arrow ? arrow[1] : e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key);

      const which = recording;
      recording = null;
      patchSettings({ [which]: parts.join('+') });
    });

    // File import / drag-and-drop
    $('btnAddFile').addEventListener('click', () => $('fileInput').click());
    $('btnExportFile').addEventListener('click', exportCurrentPet);
    $('fileInput').addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleImportedFile(e.target.files[0]);
        e.target.value = '';
      }
    });

    const dz = $('dropzone');
    ['dragenter', 'dragover'].forEach((evName) => {
      window.addEventListener(evName, (e) => {
        e.preventDefault();
        dz.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evName) => {
      window.addEventListener(evName, (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
      });
    });
    window.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleImportedFile(e.dataTransfer.files[0]);
      }
    });
  }

  // ==================== BOOTSTRAP ====================
  const dockPage = new window.DockPage(
    { settings: () => settings, patch: patchSettings, text: t, zh: isZh, nameOf: petDisplayName, paint: paintPet },
    (window.meowAPI && window.meowAPI.platform) || 'win32'
  );
  buildStagePreviewRow();
  setupStageInteractions();
  bindEvents();
  syncUI();

  // Their cards show a picture as soon as their engine is there.
  for (const name of Pets.ORDER) {
    Pets.load(name).then(
      () => {
        if (activeView === 'pets') renderAnimalGrid();
        dockPage.sync();
      },
      () => {
        portraits.clear();
        syncUI(); // without those this computer cannot draw
      }
    );
  }

  if (window.MeowRenderer && window.MeowRenderer.onSpriteLoaded) {
    window.MeowRenderer.onSpriteLoaded(() => {
      const pet = petNow();
      drawStageToyChipIcon(pet);
      drawThemedPointerPreviewIcon(pet);
      if (activeView === 'pets') renderAnimalGrid();
      dockPage.repaint();
      if (activeView === 'dock') dockPage.sync();
    });
    window.MeowRenderer.preloadAllSprites();
  }

  if (window.meowAPI) {
    const take = (next) => {
      settings = complete(next);
      syncUI();
    };
    window.meowAPI.getSettings().then((loaded) => loaded && take(loaded));
    window.meowAPI.onSettingsUpdated(take);
    // Opened from the menu of a pet on the Dock.
    window.meowAPI.onView(({ dock }) => {
      setView('dock');
      dockPage.choose(dock);
    });
  } else {
    syncUI();
  }

  requestAnimationFrame(renderFrame);
})();
