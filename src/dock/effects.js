// The small things that fly around the pets: Z's, hearts, notes, dust, sparks. Drawn like stickers, with a white edge.
(function (globalScope) {
  const PINK = '#ff6f91', INK = '#3d4663';
  const pick = (list) => list[(Math.random() * list.length) | 0];
  const ease = (t) => 1 - (1 - t) * (1 - t);

  // How long each kind lives (seconds), how it moves (pixels a second, up = negative) and what it looks like at size 1
  // around 0, 0 when the part `t` of its life is over.
  const KINDS = {
    z: { life: 2.6, vx: 7, vy: -17, sway: 4 },
    heart: { life: 1.5, vx: 0, vy: -30, sway: 5 },
    note: { life: 2, vx: 6, vy: -24, sway: 7 },
    puff: { life: 0.5, vx: 0, vy: -8 },
    star: { life: 0.42, vx: 0, vy: 0 },
    bang: { life: 0.8, vx: 0, vy: -10 },
    ask: { life: 1.3, vx: 0, vy: -8 },
    crumb: { life: 0.7, vx: 0, vy: -60, fall: 420 },
    spark: { life: 0.9, vx: 0, vy: -12 },
    pop: { life: 0.28, vx: 0, vy: 0 }
  };

  function outlined(ctx, colour, path, edge = 3) {
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    path();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = edge;
    ctx.stroke();
    ctx.fillStyle = colour;
    ctx.fill();
  }
  // Lines instead of areas: white below, colour above.
  function drawn(ctx, colour, width, path) {
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const [c, w] of [['#fff', width + 2.6], [colour, width]]) {
      ctx.beginPath();
      path();
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }

  const SHAPES = {
    z(ctx) {
      drawn(ctx, INK, 2, () => {
        ctx.moveTo(-4, -4.5);
        ctx.lineTo(4, -4.5);
        ctx.lineTo(-4, 4.5);
        ctx.lineTo(4, 4.5);
      });
    },
    heart(ctx) {
      outlined(ctx, PINK, () => {
        ctx.moveTo(0, 5.6);
        ctx.bezierCurveTo(-9, -0.6, -6.4, -7.4, -2.8, -6);
        ctx.bezierCurveTo(-1.2, -5.5, -0.4, -4.4, 0, -3.2);
        ctx.bezierCurveTo(0.4, -4.4, 1.2, -5.5, 2.8, -6);
        ctx.bezierCurveTo(6.4, -7.4, 9, -0.6, 0, 5.6);
      });
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath();
      ctx.ellipse(-3.1, -3.2, 1.5, 1, -0.7, 0, 7);
      ctx.fill();
    },
    note(ctx, p) {
      const two = p.seed > 0.5;
      const stems = () => {
        ctx.moveTo(-1, 4);
        ctx.lineTo(-1, -5.5);
        if (two) {
          ctx.lineTo(5.5, -7);
          ctx.lineTo(5.5, 2.5);
        } else ctx.quadraticCurveTo(0, -2.5, 3.6, -1.6);
      };
      drawn(ctx, p.colour, 1.7, stems);
      outlined(ctx, p.colour, () => {
        ctx.ellipse(-3, 4.4, 2.6, 2, -0.35, 0, 7);
        if (two) {
          ctx.moveTo(6, 2.9);
          ctx.ellipse(3.5, 2.9, 2.6, 2, -0.35, 0, 7);
        }
      }, 2);
      ctx.beginPath();
      stems();
      ctx.strokeStyle = p.colour;
      ctx.lineWidth = 1.7;
      ctx.stroke();
    },
    puff(ctx, p, t) {
      ctx.globalAlpha *= 0.55 * (1 - t);
      ctx.fillStyle = '#f3efe8';
      ctx.strokeStyle = 'rgba(120,112,100,.35)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, 2.2 + 4.2 * ease(t), 0, 7);
      ctx.fill();
      ctx.stroke();
    },
    star(ctx, p, t) {
      const a = 4 + 9 * ease(t), b = a + 5 * (1 - t);
      drawn(ctx, '#ffb72b', 2, () => {
        for (let i = 0; i < 6; i++) {
          const w = p.turn + (i * Math.PI) / 3;
          ctx.moveTo(Math.cos(w) * a, Math.sin(w) * a);
          ctx.lineTo(Math.cos(w) * b, Math.sin(w) * b);
        }
      });
    },
    bang(ctx) {
      outlined(ctx, '#ff5a4f', () => {
        ctx.moveTo(-2.2, -8);
        ctx.lineTo(2.2, -8);
        ctx.lineTo(1.2, 1);
        ctx.lineTo(-1.2, 1);
        ctx.closePath();
        ctx.moveTo(1.9, 4.6);
        ctx.arc(0, 4.6, 1.9, 0, 7);
      });
    },
    ask(ctx) {
      drawn(ctx, '#4c8dff', 2.3, () => {
        ctx.arc(0, -4, 3.6, Math.PI * 1.1, Math.PI * 2.35);
        ctx.quadraticCurveTo(0, 0.2, 0, 2);
        ctx.moveTo(0, 5.8);
        ctx.lineTo(0, 5.9);
      });
    },
    crumb(ctx, p) {
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(0, 0, 1.5, 0, 7);
      ctx.fill();
    },
    spark(ctx, p, t) {
      const r = 5.5 * Math.sin(Math.PI * Math.min(1, t * 1.15));
      outlined(ctx, p.colour, () => {
        for (let i = 0; i < 8; i++) {
          const w = (i * Math.PI) / 4, q = i % 2 ? r * 0.3 : r;
          ctx[i ? 'lineTo' : 'moveTo'](Math.cos(w) * q, Math.sin(w) * q);
        }
        ctx.closePath();
      }, 1.6);
    },
    pop(ctx, p, t) {
      ctx.globalAlpha *= 1 - t;
      ctx.strokeStyle = '#9fd4ff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const w = (i * Math.PI * 2) / 7, a = 5 + 6 * ease(t);
        ctx.moveTo(Math.cos(w) * a, Math.sin(w) * a);
        ctx.lineTo(Math.cos(w) * (a + 3), Math.sin(w) * (a + 3));
      }
      ctx.stroke();
    }
  };
  const TUNES = ['#7b61ff', '#ff6f91', '#21b4a5', '#ff9f43', '#4c8dff'];

  class Effects {
    constructor() {
      this.all = [];
    }
    // how: size, side (-1 to the left, 1 to the right), vx, vy, colour, life; on = a pet: then x, y are from its head and it
    // goes where the head goes
    add(kind, x, y, how = {}) {
      const k = KINDS[kind], side = how.side || (Math.random() < 0.5 ? -1 : 1);
      this.all.push({
        kind, x, y,
        on: how.on || null,
        size: how.size || 1,
        vx: how.vx != null ? how.vx : k.vx * side,
        vy: how.vy != null ? how.vy : k.vy,
        sway: k.sway || 0,
        fall: k.fall || 0,
        life: how.life || k.life,
        age: 0,
        seed: Math.random(),
        turn: Math.random() * 6,
        colour: how.colour || (kind === 'note' ? pick(TUNES) : kind === 'spark' ? '#ffd257' : '#c98b4b')
      });
      if (this.all.length > 160) this.all.shift();
    }
    // Dust to both sides of something that lands or brakes.
    dust(x, y, size, much = 1) {
      for (const side of [-1, 1]) for (let i = 0; i < 2 * much; i++) this.add('puff', x + side * (7 + 5 * i) * size, y - 2, { vx: side * (30 + 26 * i), vy: -6 - 8 * Math.random(), size: size * (0.8 + Math.random() * 0.5) });
    }
    step(dt) {
      for (const p of this.all) {
        p.age += dt;
        p.vy += p.fall * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      this.all = this.all.filter((p) => p.age < p.life);
    }
    // Where one is now.
    placeOf(p) {
      if (!p.on || !p.on.pet) return p;
      const h = p.on.headAt();
      return { x: h.x + p.x, y: h.y + p.y };
    }
    get busy() {
      return this.all.length > 0;
    }
    draw(ctx) {
      for (const p of this.all) {
        const t = p.age / p.life, grown = Math.min(1, p.age / 0.16), at = this.placeOf(p);
        ctx.save();
        ctx.translate(at.x + p.sway * Math.sin(p.age * 3 + p.seed * 6), at.y);
        ctx.globalAlpha *= Math.min(1, (1 - t) * 3.2);
        const s = p.size * (p.kind === 'z' ? 0.6 + 0.55 * t : p.kind === 'puff' || p.kind === 'star' || p.kind === 'pop' ? 1 : 0.5 + 0.5 * ease(grown));
        ctx.scale(s, s);
        if (p.sway) ctx.rotate(0.18 * Math.sin(p.age * 2.4 + p.seed * 6));
        SHAPES[p.kind](ctx, p, t);
        ctx.restore();
      }
    }
    // Where they are, for wiping: { left, top, right, bottom } or null
    bounds() {
      if (!this.all.length) return null;
      const b = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      for (const p of this.all) {
        const r = 22 * p.size + p.sway, at = this.placeOf(p);
        b.left = Math.min(b.left, at.x - r);
        b.right = Math.max(b.right, at.x + r);
        b.top = Math.min(b.top, at.y - r);
        b.bottom = Math.max(b.bottom, at.y + r);
      }
      return b;
    }
  }

  // The bubble at the nose of one that sleeps deeply. breath 0..1
  function snoreBubble(ctx, x, y, breath, size, alpha) {
    const r = (2.4 + 4.2 * breath) * size;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y - r * 0.5);
    ctx.fillStyle = 'rgba(178,222,255,.55)';
    ctx.strokeStyle = 'rgba(92,150,205,.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, -r * 0.38, r * 0.24, r * 0.15, -0.7, 0, 7);
    ctx.fill();
    ctx.restore();
  }

  globalScope.DockEffects = { Effects, snoreBubble, outlined, drawn };
})(typeof window !== 'undefined' ? window : globalThis);
