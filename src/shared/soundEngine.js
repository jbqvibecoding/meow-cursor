// Procedural Web Audio API sound synthesizer — cute animal noises with zero external audio dependencies.

(function (globalScope) {
  const HERE = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';

  // What happens on the Dock sounds the same whoever it happens to: soft pops, each [from Hz, to Hz, how loud, seconds later].
  const HAPPENINGS = {
    boop: [[620, 900, 0.5, 0], [780, 1120, 0.4, 0.075]], // two noses meet
    land: [[230, 88, 1.1, 0]],
    bounce: [[330, 200, 0.6, 0]],
    munch: [[420, 260, 0.6, 0], [380, 240, 0.5, 0.13], [440, 250, 0.55, 0.27]],
    squeal: [[900, 1500, 0.5, 0], [1100, 800, 0.35, 0.09]]
  };

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.lastPlayTime = 0;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      // An open context keeps the speakers awake, and to others it looks as if something were playing all the time.
      clearTimeout(this.rest);
      this.rest = setTimeout(() => this.ctx.suspend().catch(() => {}), 4000);
      return this.ctx;
    }

    play(voiceType, eventType, volume, pointerTheme) {
      const vol = Math.max(0, Math.min(1, volume == null ? 0.6 : volume));
      if (vol <= 0.01) return;

      const nowMs = performance.now();
      if (nowMs - this.lastPlayTime < 130) return; // Prevent audio spam
      this.lastPlayTime = nowMs;

      const ctx = this.ensureContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const gainScale = vol * 0.24;

      if (HAPPENINGS[eventType]) {
        for (const [from, to, loud, later] of HAPPENINGS[eventType]) this.playSoftPop(ctx, t + later, gainScale * loud, from, to);
        return;
      }
      if ((eventType === 'click' || eventType === 'special') && pointerTheme) {
        this.playPropAccent(ctx, t, gainScale * 0.58, pointerTheme);
      }

      if (eventType === 'scroll') {
        this.playSoftPop(ctx, t, gainScale * 0.45, 520, 740);
        return;
      }
      if (eventType === 'shake') {
        this.playDizzy(ctx, t, gainScale * 0.85);
        return;
      }
      if (eventType === 'rest') {
        this.playSoftPop(ctx, t, gainScale * 0.35, 360, 250);
        return;
      }

      switch (voiceType) {
        case 'cat':
          this.playMeow(ctx, t, gainScale, eventType === 'volume' ? 1.15 : 1.0);
          break;
        case 'cat_high':
          this.playMeow(ctx, t, gainScale, eventType === 'volume' ? 1.32 : 1.18);
          break;
        case 'schnauzer':
          this.playBark(ctx, t, gainScale, eventType === 'volume' || eventType === 'special');
          break;
        case 'dog':
          this.playYip(ctx, t, gainScale, eventType === 'volume' ? 1.12 : 1.0);
          break;
        case 'duck':
          this.playQuack(ctx, t, gainScale);
          break;
        case 'spider':
          this.playSpiderChirp(ctx, t, gainScale);
          break;
        case 'crab':
          this.playCrabSnap(ctx, t, gainScale);
          break;
        case 'squeak':
        default:
          this.playSqueak(ctx, t, gainScale, eventType === 'volume' ? 1.18 : 1.0);
          break;
      }
    }

    // A cat purrs as long as somebody keeps saying so; a moment later it fades out.
    purr(volume) {
      const vol = Math.max(0, Math.min(1, volume == null ? 0.6 : volume)), now = performance.now();
      if (vol <= 0.01 || now - (this.purredAt || 0) < 100) return;
      this.purredAt = now;
      const ctx = this.ensureContext();
      if (!ctx) return;
      if (!this.purring) {
        const from = ctx.createBufferSource(), gain = ctx.createGain();
        from.buffer = this.breath || (this.breath = makePurr(ctx));
        from.loop = true;
        gain.gain.value = 0;
        from.connect(gain);
        gain.connect(ctx.destination);
        from.start();
        this.purring = { from, gain };
      }
      const g = this.purring.gain.gain, t = ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(vol * 0.3, t, 0.3);
      g.setTargetAtTime(0, t + 0.3, 0.25);
      clearTimeout(this.still);
      this.still = setTimeout(() => {
        this.purring.from.stop();
        this.purring = null;
      }, 2000);
    }

    playMeow(ctx, t, vol, pitchMult) {
      // Expressive cute formant-filtered cat meow!
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc2.type = 'sawtooth';

      const base = (540 + (Math.random() - 0.5) * 70) * pitchMult;
      osc.frequency.setValueAtTime(base * 0.82, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.26, t + 0.08);
      osc.frequency.exponentialRampToValueAtTime(base * 0.72, t + 0.28);

      osc2.frequency.setValueAtTime(base * 0.82 * 2, t);
      osc2.frequency.exponentialRampToValueAtTime(base * 1.26 * 2, t + 0.08);
      osc2.frequency.exponentialRampToValueAtTime(base * 0.72 * 2, t + 0.28);

      filter.type = 'bandpass';
      filter.Q.value = 3.2;
      filter.frequency.setValueAtTime(900 * pitchMult, t);
      filter.frequency.exponentialRampToValueAtTime(2100 * pitchMult, t + 0.09);
      filter.frequency.exponentialRampToValueAtTime(1100 * pitchMult, t + 0.28);

      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.22;

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.035);
      gain.gain.exponentialRampToValueAtTime(vol * 0.65, t + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.30);

      osc.connect(filter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t);
      osc2.start(t);
      osc.stop(t + 0.32);
      osc2.stop(t + 0.32);
    }

    playYip(ctx, t, vol, pitchMult) {
      // Playful puppy yip
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      const base = (360 + (Math.random() - 0.5) * 40) * pitchMult;
      osc.frequency.setValueAtTime(base * 0.85, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.48, t + 0.045);
      osc.frequency.exponentialRampToValueAtTime(base * 0.65, t + 0.14);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1700, t);
      filter.frequency.exponentialRampToValueAtTime(650, t + 0.14);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol * 0.9, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t);
      osc.stop(t + 0.16);
    }

    // The schnauzer's own voice: three recordings that pet-cursor-win synthesized (MIT, see src/assets/sounds).
    playBark(ctx, t, vol, loud) {
      const names = loud ? ['bark1', 'bark2'] : ['yip1', 'bark1'], name = names[(Math.random() * names.length) | 0];
      this.samples = this.samples || {};
      if (!this.samples[name]) {
        this.samples[name] = fetch(new URL(`../assets/sounds/${name}.wav`, HERE))
          .then((r) => r.arrayBuffer())
          .then((b) => ctx.decodeAudioData(b))
          .catch(() => null);
      }
      this.samples[name].then((sample) => {
        if (!sample) return this.playYip(ctx, ctx.currentTime, vol, 0.9);
        const from = ctx.createBufferSource(), gain = ctx.createGain();
        from.buffer = sample;
        from.playbackRate.value = 0.96 + Math.random() * 0.1;
        gain.gain.value = vol * 1.6;
        from.connect(gain);
        gain.connect(ctx.destination);
        from.start();
      });
    }

    playQuack(ctx, t, vol) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      const base = 290 + Math.random() * 35;
      osc.frequency.setValueAtTime(base * 1.15, t);
      osc.frequency.exponentialRampToValueAtTime(base * 0.82, t + 0.15);

      filter.type = 'bandpass';
      filter.Q.value = 4.5;
      filter.frequency.setValueAtTime(1450, t);
      filter.frequency.exponentialRampToValueAtTime(820, t + 0.15);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol * 0.95, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t);
      osc.stop(t + 0.18);
    }

    playSqueak(ctx, t, vol, pitchMult) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';

      const base = (1150 + Math.random() * 180) * pitchMult;
      osc.frequency.setValueAtTime(base * 0.85, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.38, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(base * 0.95, t + 0.11);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol * 0.72, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    }

    playSpiderChirp(ctx, t, vol) {
      // Cute rapid double micro-chirp
      [0, 0.065].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const f = idx === 0 ? 1500 : 1950;
        osc.frequency.setValueAtTime(f, t + offset);
        osc.frequency.exponentialRampToValueAtTime(f * 1.25, t + offset + 0.045);

        gain.gain.setValueAtTime(0.0001, t + offset);
        gain.gain.linearRampToValueAtTime(vol * 0.55, t + offset + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.05);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + offset);
        osc.stop(t + offset + 0.055);
      });
    }

    playCrabSnap(ctx, t, vol) {
      // Crisp wooden clack snap
      [0, 0.07].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(920, t + offset);
        osc.frequency.exponentialRampToValueAtTime(280, t + offset + 0.035);

        gain.gain.setValueAtTime(0.0001, t + offset);
        gain.gain.linearRampToValueAtTime(vol * 0.75, t + offset + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.04);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + offset);
        osc.stop(t + offset + 0.045);
      });
    }

    playDizzy(ctx, t, vol) {
      // Cartoon wobbly dizzy trill
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.36);

      lfo.frequency.value = 18;
      lfoGain.gain.value = 55;

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol * 0.65, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t);
      lfo.start(t);
      osc.stop(t + 0.4);
      lfo.stop(t + 0.4);
    }

    playSoftPop(ctx, t, vol, startFreq, endFreq) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.07);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol * 0.55, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.09);
    }

    playPropAccent(ctx, t, vol, theme) {
      if (theme === 'bell' || theme === 'moon_bell' || theme === 'gold_coin' || theme === 'sapphire' || theme === 'star') {
        // Crystalline bell / treasure coin / gemstone / starlight harmonic chime!
        const freqs =
          theme === 'gold_coin'
            ? [1568, 2349]
            : theme === 'sapphire'
            ? [2093, 3136]
            : theme === 'star'
            ? [1975, 2960]
            : [1760, 2637];
        freqs.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t + idx * 0.025);
          gain.gain.setValueAtTime(0.0001, t + idx * 0.025);
          gain.gain.linearRampToValueAtTime(vol * (idx === 0 ? 0.58 : 0.36), t + idx * 0.025 + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.025 + 0.24);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t + idx * 0.025);
          osc.stop(t + idx * 0.025 + 0.25);
        });
      } else if (theme === 'droplet' || theme === 'shell' || theme === 'swim_ring' || theme === 'pearl' || theme === 'lotus_leaf') {
        // Cute water bloop!
        this.playSoftPop(ctx, t, vol * 0.85, 420, 1080);
      } else if (theme === 'onsen_towel' || theme === 'maple_leaf' || theme === 'red_scarf' || theme === 'snowball') {
        // Cozy warm chime / crisp snow pop
        this.playSoftPop(ctx, t, vol * 0.62, theme === 'snowball' ? 760 : 540, theme === 'snowball' ? 460 : 820);
      } else if (theme === 'magnifier') {
        // Crisp glass ping
        this.playSoftPop(ctx, t, vol * 0.65, 1180, 1650);
      } else if (
        theme === 'bone' || theme === 'carrot' || theme === 'seed' ||
        theme === 'fish' || theme === 'fish_treat' || theme === 'heart_bread' ||
        theme === 'bamboo' || theme === 'bamboo_shoot' || theme === 'berry' ||
        theme === 'yuzu' || theme === 'apple' || theme === 'meat'
      ) {
        // Soft happy nibble pop
        this.playSoftPop(ctx, t + 0.03, vol * 0.65, 620, 380);
      } else if (theme === 'yarn' || theme === 'web') {
        // Playful elastic string twang
        this.playSoftPop(ctx, t, vol * 0.5, 320, 560);
      }
    }
  }

  // One breath of a cat that purrs, in and out: 27 and then 24 soft pushes a second of a deep hum with some air in it.
  function makePurr(ctx) {
    const rate = ctx.sampleRate, half = 1.25, n = Math.round(rate * half * 2), sheet = ctx.createBuffer(1, n, rate), out = sheet.getChannelData(0);
    let air = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, into = t < half, s = into ? t : t - half, push = (s * (into ? 27.2 : 24)) % 1;
      const breath = Math.sin(Math.PI * Math.min(1, s / half)) ** 0.5, beat = (1 - Math.exp(-push * 45)) * Math.exp(-push * 5.5);
      air += (Math.random() * 2 - 1 - air) * 0.028;
      out[i] = breath * beat * (into ? 1 : 0.78) * (0.55 * Math.sin(2 * Math.PI * (into ? 92 : 78) * t) + 0.3 * Math.sin(2 * Math.PI * (into ? 184 : 156) * t) + 2.2 * air);
    }
    return sheet;
  }

  globalScope.MeowSound = new SoundEngine();
})(typeof window !== 'undefined' ? window : globalThis);
