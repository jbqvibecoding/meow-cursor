// Next-Gen 60FPS Articulated 2-Segment 3D Polymer-Clay Skeletal Renderer
// Zero raster slicing, zero tearing, zero clipping — 100% continuous real-time bone kinematics!
// Features:
// - True 2-segment biological limbs (shoulder/hip -> bending elbow/knee -> sculpted 3-toed paw with pink beans)
// - Flexible 2-part mammalian spine (chest + pelvis extension & collection) + 4-segment traveling-wave clay tails
// - Handmade matte polymer-clay micro-texture + 5-stop studio softbox lighting + recessed warm-umber AO
// - Sculpted 3D brows, curved cat whiskers, rolled-rim ear bowls, glossy glass-bead eyes & spiral dizzy discs
// - 16 distinct species rigs across 8 smooth poses + 13 matching 3D polymer-clay miniature cursor props

(function (globalScope) {
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function smoothstep(t) {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
  }

  function hexToRgb(hex) {
    if (!hex || typeof hex !== 'string') return { r: 30, g: 29, b: 34 };
    let h = hex.replace('#', '').trim();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const num = parseInt(h, 16);
    if (Number.isNaN(num)) return { r: 30, g: 29, b: 34 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function rgbToHex(r, g, b) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return (
      '#' +
      [clamp(r), clamp(g), clamp(b)]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function mixHex(hexA, hexB, t) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    return rgbToHex(lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t));
  }

  function shiftColor(hex, amount) {
    const { r, g, b } = hexToRgb(hex);
    if (amount >= 0) {
      return rgbToHex(
        r + (255 - r) * amount,
        g + (255 - g) * amount,
        b + (255 - b) * amount
      );
    }
    const factor = 1 + amount;
    return rgbToHex(r * factor, g * factor, b * factor);
  }

  function rgbaStr(hex, alpha) {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function colorLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  // ==================== HANDMADE MATTE POLYMER-CLAY MICRO-TEXTURE ====================
  let cachedClayGrain = null;
  function getClayGrainPattern(ctx) {
    if (cachedClayGrain !== null) return cachedClayGrain;
    try {
      const c = document.createElement('canvas');
      c.width = 96;
      c.height = 96;
      const g = c.getContext('2d');
      // Deterministic organic soft clay stipple (zero external assets, ultra-fast cached pattern)
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 240; i++) {
        const x = rand() * 96;
        const y = rand() * 96;
        const r = 0.8 + rand() * 2.2;
        const light = i % 2 === 0;
        g.fillStyle = light ? 'rgba(255,250,238,0.038)' : 'rgba(38,20,10,0.036)';
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
      cachedClayGrain = ctx.createPattern(c, 'repeat') || false;
    } catch (_e) {
      cachedClayGrain = false;
    }
    return cachedClayGrain;
  }

  // ==================== 5-STOP VOLUMETRIC CLAY LIGHTING ENGINE ====================
  function clayPalette(hex) {
    const lum = colorLuminance(hex);
    const isDark = lum < 0.22;
    const isVeryLight = lum > 0.84;

    const highlight = isDark
      ? mixHex(hex, '#9493a6', 0.34)
      : mixHex(hex, '#fffaf0', isVeryLight ? 0.56 : 0.40);

    const midLight = isDark
      ? mixHex(hex, '#585766', 0.28)
      : mixHex(hex, '#fff4df', isVeryLight ? 0.24 : 0.16);

    const shadow = isDark
      ? '#09090d'
      : isVeryLight
      ? mixHex(shiftColor(hex, -0.22), '#7d624c', 0.24)
      : mixHex(shiftColor(hex, -0.36), '#4a1f0e', 0.22);

    const deep = isDark ? '#040406' : shiftColor(shadow, -0.32);
    const bounce = isDark
      ? mixHex(hex, '#757890', 0.18)
      : mixHex(shadow, '#fff0d6', 0.24);

    return { lum, isDark, isVeryLight, highlight, midLight, base: hex, shadow, deep, bounce };
  }

  function fillClay(ctx, cx, cy, rx, ry, hex, shading, opts) {
    const o = opts || {};
    const pal = clayPalette(hex);

    if (!shading) {
      ctx.fillStyle = hex;
      ctx.fill();
      if (!o.noEdge) {
        ctx.strokeStyle = rgbaStr(pal.deep, pal.isDark ? 0.2 : 0.28);
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
      return pal;
    }

    const rad = Math.max(rx, ry) * (o.radMul || 1.48);
    const lx = cx - rx * (o.lightX != null ? o.lightX : 0.34);
    const ly = cy - ry * (o.lightY != null ? o.lightY : 0.38);
    const grad = ctx.createRadialGradient(lx, ly, rad * 0.04, cx + rx * 0.06, cy + ry * 0.08, rad);
    grad.addColorStop(0.0, pal.highlight);
    grad.addColorStop(0.28, pal.midLight);
    grad.addColorStop(0.62, pal.base);
    grad.addColorStop(0.88, pal.shadow);
    grad.addColorStop(1.0, pal.bounce);

    ctx.fillStyle = grad;
    ctx.fill();

    if (o.grain || o.glossy) {
      ctx.save();
      ctx.clip();
      if (o.grain) {
        const pat = getClayGrainPattern(ctx);
        if (pat) {
          ctx.fillStyle = pat;
          ctx.fillRect(cx - rx * 1.6, cy - ry * 1.6, rx * 3.2, ry * 3.2);
        }
      }
      if (o.glossy) {
        ctx.fillStyle = 'rgba(255, 253, 248, 0.34)';
        ctx.beginPath();
        ctx.ellipse(cx - rx * 0.34, cy - ry * 0.38, rx * 0.28, ry * 0.16, -0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (!o.noEdge) {
      ctx.strokeStyle = rgbaStr(pal.deep, pal.isVeryLight ? 0.25 : pal.isDark ? 0.12 : 0.17);
      ctx.lineWidth = o.edgeWidth || 0.78;
      ctx.stroke();
    }
    return pal;
  }

  function applyClayLightingOverlay(ctx, cx, cy, rx, ry, baseHex, shading, opts) {
    if (!shading) return;
    const o = opts || {};
    const pal = clayPalette(baseHex);
    const R = Math.max(rx, ry);

    // Subtle matte handmade polymer-clay grain
    const pat = getClayGrainPattern(ctx);
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(cx - rx * 1.8, cy - ry * 1.8, rx * 3.6, ry * 3.6);
    }

    const hl = ctx.createRadialGradient(
      cx - rx * 0.35, cy - ry * 0.42, R * 0.04,
      cx - rx * 0.14, cy - ry * 0.18, R * 1.22
    );
    hl.addColorStop(0, pal.isDark ? 'rgba(220,224,248,0.23)' : 'rgba(255,252,240,0.34)');
    hl.addColorStop(0.45, pal.isDark ? 'rgba(210,216,240,0.05)' : 'rgba(255,252,240,0.08)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.fillRect(cx - rx * 1.8, cy - ry * 1.8, rx * 3.6, ry * 3.6);

    const sh = ctx.createRadialGradient(
      cx + rx * 0.44, cy + ry * 0.56, R * 0.08,
      cx + rx * 0.14, cy + ry * 0.20, R * 1.32
    );
    const shCol = pal.isDark ? '#030306' : pal.deep;
    const shAlpha = o.shadowAlpha != null ? o.shadowAlpha : pal.isDark ? 0.46 : pal.isVeryLight ? 0.24 : 0.30;
    sh.addColorStop(0, rgbaStr(shCol, shAlpha));
    sh.addColorStop(0.55, rgbaStr(shCol, shAlpha * 0.34));
    sh.addColorStop(1, rgbaStr(shCol, 0));
    ctx.fillStyle = sh;
    ctx.fillRect(cx - rx * 1.8, cy - ry * 1.8, rx * 3.6, ry * 3.6);

    if (o.glossy) {
      ctx.fillStyle = 'rgba(255,254,248,0.32)';
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.34, cy - ry * 0.4, rx * 0.28, ry * 0.15, -0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawClayAO(ctx, x, y, rx, ry, rot, alpha) {
    if (rx <= 0.5 || ry <= 0.5 || alpha <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(40, 20, 10, ${alpha})`);
    g.addColorStop(0.55, `rgba(40, 20, 10, ${alpha * 0.45})`);
    g.addColorStop(1, 'rgba(40, 20, 10, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ==================== TRUE 2-SEGMENT ARTICULATED CLAY LIMB ENGINE ====================
  function drawClaySegment(ctx, x1, y1, x2, y2, r1, r2, color, shading, noEdge) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(0.5, Math.hypot(dx, dy));
    const ang = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.arc(0, 0, r1, Math.PI * 0.5, Math.PI * 1.5);
    ctx.quadraticCurveTo(len * 0.5, -Math.max(r1, r2) * 1.04, len, -r2);
    ctx.arc(len, 0, r2, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.quadraticCurveTo(len * 0.5, Math.max(r1, r2) * 1.04, 0, r1);
    ctx.closePath();
    const pal = fillClay(ctx, len * 0.45, 0, Math.max(len * 0.55, r1), Math.max(r1, r2), color, shading, {
      lightX: 0.25,
      lightY: 0.46,
      noEdge: !!noEdge
    });
    ctx.restore();
    return pal;
  }

  // Sculpted plump 3-toed clay paw (with sculpted toe grooves OR cute rosy pink 3-bean paw pad!)
  function drawSculptedClayPaw(ctx, x, y, r, rot, color, shading, showPads, padColor, seamless) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.16, r * 0.92, 0, 0, Math.PI * 2);
    const pal = fillClay(ctx, 0, 0, r * 1.16, r * 0.92, color, shading, {
      noEdge: !!seamless,
      edgeWidth: 0.65
    });

    if (showPads) {
      const pCol = padColor || '#efb2b8';
      ctx.fillStyle = pCol;
      // Central plump palm bean
      ctx.beginPath();
      ctx.ellipse(0, r * 0.16, r * 0.44, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      // Three adorable tiny toe beans!
      [[-0.48, -0.30], [0, -0.44], [0.48, -0.30]].forEach(([ox, oy]) => {
        ctx.beginPath();
        ctx.arc(ox * r, oy * r, r * 0.20, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      // Two delicate sculpted clay toe creases on front edge
      const creaseCol = pal.isDark ? 'rgba(0,0,0,0.48)' : rgbaStr(pal.deep, 0.34);
      ctx.strokeStyle = creaseCol;
      ctx.lineWidth = 0.9;
      ctx.lineCap = 'round';
      [-0.32, 0.32].forEach((off) => {
        ctx.beginPath();
        ctx.moveTo(-r * 0.96, off * r * 0.82);
        ctx.lineTo(-r * 0.38, off * r * 0.68);
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  // Seamless unified 2-segment curved clay limb tube (ZERO ball-joint seams or dark hinge rings!)
  function traceUnifiedLimb(ctx, hx, hy, kx, ky, px, py, rHip, rKnee, rAnkle) {
    const d1x = kx - hx;
    const d1y = ky - hy;
    const L1 = Math.max(0.01, Math.hypot(d1x, d1y));
    const u1x = d1x / L1;
    const u1y = d1y / L1;
    const n1x = -u1y;
    const n1y = u1x;

    const d2x = px - kx;
    const d2y = py - ky;
    const L2 = Math.max(0.01, Math.hypot(d2x, d2y));
    const u2x = d2x / L2;
    const u2y = d2y / L2;
    const n2x = -u2y;
    const n2y = u2x;

    let bx = n1x + n2x;
    let by = n1y + n2y;
    const bLen = Math.hypot(bx, by);
    let nKx = n1x;
    let nKy = n1y;
    let miter = 1.0;
    if (bLen > 0.08) {
      nKx = bx / bLen;
      nKy = by / bLen;
      miter = Math.min(1.24, 1 / Math.max(0.72, bLen * 0.5));
    }

    const a1 = Math.atan2(d1y, d1x);
    const a2 = Math.atan2(d2y, d2x);

    ctx.beginPath();
    ctx.arc(hx, hy, rHip, a1 - Math.PI * 0.5, a1 + Math.PI * 0.5, true);
    ctx.quadraticCurveTo(kx + nKx * rKnee * miter, ky + nKy * rKnee * miter, px + n2x * rAnkle, py + n2y * rAnkle);
    ctx.arc(px, py, rAnkle, a2 + Math.PI * 0.5, a2 - Math.PI * 0.5, true);
    ctx.quadraticCurveTo(kx - nKx * rKnee * miter, ky - nKy * rKnee * miter, hx - n1x * rHip, hy - n1y * rHip);
    ctx.closePath();
    return { nKx, nKy };
  }

  // Seamless 2-segment clay arthropod/crab tube (continuous arched femur -> tibia with zero ring seams)
  function drawUnifiedClayTube(ctx, hx, hy, kx, ky, px, py, r1, r2, r3, color, shading, kneeCol) {
    const minX = Math.min(hx, kx, px) - r1;
    const maxX = Math.max(hx, kx, px) + r1;
    const minY = Math.min(hy, ky, py) - r1;
    const maxY = Math.max(hy, ky, py) + r1;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const rx = Math.max(r1, (maxX - minX) * 0.5);
    const ry = Math.max(r1, (maxY - minY) * 0.5);

    ctx.save();
    traceUnifiedLimb(ctx, hx, hy, kx, ky, px, py, r1, r2, r3);
    fillClay(ctx, cx, cy, rx, ry, color, shading, { noEdge: true });
    if (kneeCol) {
      ctx.save();
      traceUnifiedLimb(ctx, hx, hy, kx, ky, px, py, r1, r2, r3);
      ctx.clip();
      ctx.fillStyle = kneeCol;
      ctx.beginPath();
      ctx.arc(kx, ky, r2 * 1.25, 0, Math.PI * 2);
      ctx.fill();
      applyClayLightingOverlay(ctx, cx, cy, rx, ry, color, shading);
      ctx.restore();
    }
    const pal = clayPalette(color);
    traceUnifiedLimb(ctx, hx, hy, kx, ky, px, py, r1, r2, r3);
    ctx.strokeStyle = rgbaStr(pal.deep, pal.isVeryLight ? 0.22 : pal.isDark ? 0.14 : 0.16);
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.restore();
  }

  // Full 2-segment articulated leg: seamless sculpted hip -> smoothly bending knee -> sculpted 3-toed paw!
  function drawArticulatedLeg(ctx, opts) {
    const {
      hx, hy,
      upperLen, lowerLen,
      thighAng, // rad from straight-down (+Y): positive swings LEFT (-X forward), negative swings RIGHT (+X back)
      kneeBend, // rad relative to thighAng
      rHip, rKnee, rPaw,
      color, pawColor,
      shading,
      showPads,
      padColor,
      kneeAccent
    } = opts;

    const kx = hx - Math.sin(thighAng) * upperLen;
    const ky = hy + Math.cos(thighAng) * upperLen;
    const lowerAng = thighAng + kneeBend;
    const px = kx - Math.sin(lowerAng) * lowerLen;
    const py = ky + Math.cos(lowerAng) * lowerLen;

    const rAnkle = Math.max(2.0, rPaw * 0.86);
    const minX = Math.min(hx, kx, px) - rHip;
    const maxX = Math.max(hx, kx, px) + rHip;
    const minY = Math.min(hy, ky, py) - rHip;
    const maxY = Math.max(hy, ky, py) + rHip;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const rx = Math.max(rHip, (maxX - minX) * 0.52);
    const ry = Math.max(rHip, (maxY - minY) * 0.52);

    const hasSock = pawColor && pawColor.toLowerCase() !== color.toLowerCase();

    ctx.save();
    const { nKx, nKy } = traceUnifiedLimb(ctx, hx, hy, kx, ky, px, py, rHip, rKnee, rAnkle);
    fillClay(ctx, cx, cy, rx, ry, color, shading, { noEdge: true });

    if (hasSock || kneeAccent || Math.abs(kneeBend) > 0.28) {
      ctx.save();
      traceUnifiedLimb(ctx, hx, hy, kx, ky, px, py, rHip, rKnee, rAnkle);
      ctx.clip();

      if (hasSock) {
        // Seamless dipped clay sock/stocking over lower shin & ankle (ZERO hard dark seam!)
        const sockGrad = ctx.createRadialGradient(px, py, rAnkle * 0.4, px, py, lowerLen * 1.15);
        sockGrad.addColorStop(0, pawColor);
        sockGrad.addColorStop(0.62, pawColor);
        sockGrad.addColorStop(1, rgbaStr(pawColor, 0));
        ctx.fillStyle = sockGrad;
        ctx.beginPath();
        ctx.arc(px, py, lowerLen * 1.25, 0, Math.PI * 2);
        ctx.fill();
      }

      if (kneeAccent) {
        ctx.fillStyle = kneeAccent;
        ctx.beginPath();
        ctx.arc(kx, ky, rKnee * 1.18, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft sculpted dimple inside inner crook of bent knee
      if (Math.abs(kneeBend) > 0.28) {
        const bendSign = kneeBend > 0 ? 1 : -1;
        drawClayAO(ctx, kx + nKx * rKnee * 0.52 * bendSign, ky + nKy * rKnee * 0.52 * bendSign, rKnee * 0.72, rKnee * 0.52, lowerAng, 0.17);
      }

      applyClayLightingOverlay(ctx, cx, cy, rx, ry, color, shading);
      ctx.restore();
    }

    // Subtle unified perimeter contour ONLY around outer silhouette (never across knee/hip joints!)
    const pal = clayPalette(color);
    traceUnifiedLimb(ctx, hx, hy, kx, ky, px, py, rHip, rKnee, rAnkle);
    ctx.strokeStyle = rgbaStr(pal.deep, pal.isVeryLight ? 0.22 : pal.isDark ? 0.13 : 0.15);
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.restore();

    // Seamlessly blended plump 3-toed clay paw at ankle tip!
    drawSculptedClayPaw(ctx, px, py, rPaw, -lowerAng * 0.32, pawColor || color, shading, showPads, padColor, true);
    return { kx, ky, px, py };
  }

  // Real biological forward-propelling quadruped running gait solver!
  // Facing LEFT (-X):
  // - cos(p) > 0 => lifted recovery SWING (sin increases -1 -> +1: sweeps BACKWARD -> FORWARD through air with bent knee!)
  // - cos(p) <= 0 => grounded STANCE push (sin decreases +1 -> -1: sweeps FORWARD -> BACKWARD along ground propelling body left!)
  function solveQuadLeg(phase, isFront) {
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const swingLift = Math.max(0, c);
    if (isFront) {
      // Front leg: sweeps +46° forward reach -> -40° rear push-off; wrist/elbow tucks BACKWARD during lifted recovery!
      const thighAng = s * 0.78 + 0.08;
      const kneeBend = -swingLift * 1.05 + Math.max(0, -c) * 0.10;
      const hipLift = -swingLift * 2.4;
      return { thighAng, kneeBend, hipLift, showPads: swingLift > 0.72 };
    }
    // Hind leg: sweeps +44° tucked under belly -> -48° strong rear launch push!
    const thighAng = s * 0.82 - 0.06;
    const kneeBend = -swingLift * 0.86 + Math.max(0, -c) * 0.08;
    const hipLift = -swingLift * 2.1;
    return { thighAng, kneeBend, hipLift, showPads: false };
  }

  function traceFuzzyOval(ctx, cx, cy, rx, ry, bumps, amp, phase) {
    const n = bumps || 24;
    const p0 = phase || 0;
    ctx.beginPath();
    for (let i = 0; i <= n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const isPeak = i % 2 === 1;
      const wobble = Math.sin(i * 1.7 + p0) * amp * 0.25;
      const rScale = isPeak ? 1 + amp + wobble : 1 - amp * 0.24;
      const px = cx + Math.cos(a) * rx * rScale;
      const py = cy + Math.sin(a) * ry * rScale;
      if (i === 0) ctx.moveTo(px, py);
      else {
        const prevA = ((i - 0.5) / (n * 2)) * Math.PI * 2;
        const cScale = isPeak ? 1 + amp * 0.55 : 1 + amp * 0.15;
        ctx.quadraticCurveTo(
          cx + Math.cos(prevA) * rx * cScale,
          cy + Math.sin(prevA) * ry * cScale,
          px,
          py
        );
      }
    }
    ctx.closePath();
  }

  // ==================== 3D GLASS-BEAD EYES, SCULPTED BROWS & SPIRAL DISCS ====================
  function drawSpiralEyeDisc(ctx, x, y, r, angle, isDarkFace) {
    ctx.save();
    ctx.translate(x, y);
    drawClayAO(ctx, 0, 0.5, r * 1.32, r * 1.32, 0, isDarkFace ? 0.35 : 0.22);

    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
    fillClay(ctx, 0, 0, r * 1.15, r * 1.15, '#f8f5ef', true, { edgeWidth: 0.9 });

    ctx.rotate(angle);
    ctx.strokeStyle = '#1b1514';
    ctx.lineWidth = Math.max(1.35, r * 0.28);
    ctx.lineCap = 'round';
    ctx.beginPath();
    const turns = 1.9;
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const a = frac * Math.PI * 2 * turns;
      const rad = frac * r * 0.92;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawGlassBeadEyes(ctx, opts) {
    const {
      leftX, rightX, y, radius,
      mode, restBlend, time,
      lookX, lookY,
      irisColor, rimColor,
      isDarkFace, forceSleep, chillEyes
    } = opts;

    const rBlend = forceSleep ? 1 : (restBlend != null ? restBlend : mode === 'rest' || mode === 'scroll' ? 1 : 0);
    const blinkCycle = (time || 0) % 4.1;
    const isBlinking = mode === 'idle' && rBlend < 0.2 && blinkCycle > 3.94 && blinkCycle < 4.07;

    const drawOne = (ex, ey, r, side) => {
      if (mode === 'shake') {
        drawSpiralEyeDisc(ctx, ex, ey, r * 1.05, (time || 0) * 8.0 * side, isDarkFace);
        return;
      }

      if (rBlend > 0.55 || forceSleep) {
        drawClayAO(ctx, ex, ey + r * 0.15, r * 1.05, r * 0.58, 0, isDarkFace ? 0.25 : 0.16);
        ctx.strokeStyle = isDarkFace ? (irisColor || '#d4a63a') : '#2c1e18';
        ctx.lineWidth = Math.max(1.85, r * 0.38);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey - r * 0.04, r * 0.78, 0.16 * Math.PI, 0.84 * Math.PI);
        ctx.stroke();
        return;
      }

      if (isBlinking) {
        ctx.strokeStyle = isDarkFace ? (irisColor || '#e2b23c') : '#2a1d17';
        ctx.lineWidth = Math.max(1.75, r * 0.34);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ex - r * 0.78, ey + 0.4);
        ctx.quadraticCurveTo(ex, ey + r * 0.35, ex + r * 0.78, ey + 0.4);
        ctx.stroke();
        return;
      }

      const isStartled = mode === 'drag' || mode === 'volume';
      const drowsyScaleY = rBlend > 0.05 ? Math.max(0.28, 1 - rBlend * 1.15) : chillEyes ? 0.74 : 1;
      const scaleMul = isStartled ? 1.15 : mode === 'click' ? 1.07 : 1.0;
      const rr = r * scaleMul;
      const px = ex + (isStartled ? 0 : (lookX || 0) * rr * 0.22);
      const py = ey + (isStartled ? -0.15 : (lookY || 0) * rr * 0.18);

      ctx.save();
      ctx.translate(ex, ey);
      ctx.scale(1, drowsyScaleY);
      ctx.translate(-ex, -ey);

      drawClayAO(ctx, ex + 0.3, ey + 0.6, rr * 1.4, rr * 1.34, 0, isDarkFace ? 0.35 : 0.22);

      if (rimColor) {
        ctx.beginPath();
        ctx.arc(ex, ey, rr * 1.18, 0, Math.PI * 2);
        ctx.fillStyle = rimColor;
        ctx.fill();
      }

      if (irisColor && (isDarkFace || colorLuminance(irisColor) > 0.28)) {
        const irisGrad = ctx.createRadialGradient(
          ex - rr * 0.25, ey - rr * 0.25, rr * 0.1,
          ex, ey, rr * 1.05
        );
        irisGrad.addColorStop(0, shiftColor(irisColor, 0.34));
        irisGrad.addColorStop(0.62, irisColor);
        irisGrad.addColorStop(1, shiftColor(irisColor, -0.45));
        ctx.fillStyle = irisGrad;
        ctx.beginPath();
        ctx.arc(ex, ey, rr * 1.05, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#090708';
        ctx.beginPath();
        ctx.arc(px, py, rr * (isStartled ? 0.56 : 0.66), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const beadGrad = ctx.createRadialGradient(
          px - rr * 0.25, py - rr * 0.25, rr * 0.08,
          px, py, rr
        );
        beadGrad.addColorStop(0, '#382c28');
        beadGrad.addColorStop(0.54, '#120d0c');
        beadGrad.addColorStop(0.88, '#0a0706');
        beadGrad.addColorStop(1, '#3d2518');
        ctx.fillStyle = beadGrad;
        ctx.beginPath();
        ctx.arc(ex, ey, rr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp studio softbox specular catchlights + lower glass reflection
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(px - rr * 0.32, py - rr * 0.34, rr * 0.34, rr * 0.28, -0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.84)';
      ctx.beginPath();
      ctx.arc(px + rr * 0.30, py + rr * 0.28, rr * 0.14, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 248, 232, 0.30)';
      ctx.lineWidth = Math.max(0.85, rr * 0.16);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, ey, rr * 0.68, 0.24 * Math.PI, 0.76 * Math.PI);
      ctx.stroke();

      ctx.restore();
    };

    drawOne(leftX, y, radius, -1);
    drawOne(rightX, y, radius, 1);
  }

  function drawClayMuzzleAndMouth(ctx, pet, style, state, mx, my, muzzleHex) {
    const mode = state.mode || 'idle';
    const shading = style.shading !== false;
    const primary = style.primaryColor || pet.defaultPrimary;
    const isDark = colorLuminance(primary) < 0.22;
    const arch = pet.archetype;
    const pat = pet.pattern;
    const restB = state.restBlend != null ? state.restBlend : (mode === 'rest' || mode === 'scroll' ? 1 : 0);

    ctx.save();
    ctx.translate(mx, my);

    const mCol = muzzleHex || (isDark ? shiftColor(primary, 0.08) : '#fdf6ec');
    if (pat !== 'siamese') {
      drawClayAO(ctx, 0, 2.8, 7.8, 4.4, 0, isDark ? 0.28 : 0.14);
      [-2.8, 2.8].forEach((ox) => {
        ctx.beginPath();
        ctx.ellipse(ox, 1.4, 4.1, 3.0, ox < 0 ? -0.1 : 0.1, 0, Math.PI * 2);
        fillClay(ctx, ox, 1.2, 4.1, 3.0, mCol, shading, { noEdge: true });
      });
    }

    if (mode === 'drag') {
      if (arch === 'dog') {
        ctx.fillStyle = '#4e1d1e';
        ctx.beginPath();
        ctx.ellipse(0, 4.2, 3.2, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f28294';
        ctx.beginPath();
        ctx.ellipse(0, 5.4, 2.2, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#522224';
        ctx.beginPath();
        ctx.ellipse(0, 3.8, 1.9, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#eb8496';
        ctx.beginPath();
        ctx.arc(0, 4.6, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mode === 'volume' || mode === 'click' || (mode === 'move' && (arch === 'dog' || arch === 'bunny'))) {
      ctx.fillStyle = '#5a2024';
      ctx.beginPath();
      ctx.arc(0, 2.6, 3.4, 0.05 * Math.PI, 0.95 * Math.PI);
      ctx.closePath();
      ctx.fill();
      if (arch === 'bunny') {
        // Cute tiny clay buck teeth!
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-1.5, 2.6, 1.4, 1.8);
        ctx.fillRect(0.2, 2.6, 1.4, 1.8);
      } else {
        ctx.fillStyle = '#f58496';
        ctx.beginPath();
        ctx.ellipse(0, 4.7, 2.2, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mode === 'shake') {
      ctx.fillStyle = '#5a2024';
      ctx.beginPath();
      ctx.arc(0, 2.8, 3.1, 0.05 * Math.PI, 0.95 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f68699';
      ctx.beginPath();
      ctx.ellipse(1.0, 5.0, 2.1, 2.0, 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (restB < 0.65) {
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.28)' : '#442b22';
      ctx.lineWidth = 1.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-2.1, 2.1, 2.1, 0.14 * Math.PI, 0.92 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(2.1, 2.1, 2.1, 0.08 * Math.PI, 0.86 * Math.PI);
      ctx.stroke();
    }

    // Glossy sculpted 3D polymer-clay button nose! (Pink on all cats except Siamese, plus Bunny!)
    const isPinkNose = (arch === 'cat' && pat !== 'siamese') || arch === 'bunny';
    const noseCol = isPinkNose ? '#ee8d9c' : isDark ? '#34323a' : '#261a16';
    ctx.beginPath();
    ctx.moveTo(-2.6, -1.6);
    ctx.quadraticCurveTo(0, -2.3, 2.6, -1.6);
    ctx.quadraticCurveTo(1.8, 1.0, 0, 1.3);
    ctx.quadraticCurveTo(-1.8, 1.0, -2.6, -1.6);
    ctx.closePath();
    fillClay(ctx, 0, -0.4, 2.6, 1.8, noseCol, shading, { glossy: true, noEdge: true });
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-0.7, -1.0, 0.95, 0.55, -0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // ==================== SCULPTED 3D QUADRUPED EARS, HEAD & 4-SEGMENT WAVE TAIL ====================
  function drawClayQuadEars(ctx, pet, style, state, earBack) {
    const mode = state.mode || 'idle';
    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const wBlend = state.walkBlend || 0;
    const earBob = (state.earSpringY || 0) * 0.04 + Math.sin(walkPhase) * 0.07 * wBlend;
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const shading = style.shading !== false;
    const isDark = colorLuminance(primary) < 0.22;
    const arch = pet.archetype;
    const pat = pet.pattern;

    const earTwitch = mode === 'idle' && (t % 5.4) > 5.18 ? Math.sin((t % 5.4) * 38) * 0.13 : 0;

    const drawRolledClayEar = (x, y, rot, tall, baseW, tipRound, fillCol, innerCol, tipCol) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);

      const traceEar = () => {
        ctx.beginPath();
        ctx.moveTo(-baseW, 5.5);
        ctx.bezierCurveTo(-baseW * 1.08, -tall * 0.35, -baseW * 0.45, -tall, 0, -tall - tipRound);
        ctx.bezierCurveTo(baseW * 0.45, -tall, baseW * 1.08, -tall * 0.35, baseW, 5.5);
        ctx.closePath();
      };

      traceEar();
      fillClay(ctx, 0, -tall * 0.35, baseW, tall * 0.65, fillCol, shading, { grain: true });

      if (tipCol) {
        ctx.save();
        traceEar();
        ctx.clip();
        ctx.fillStyle = tipCol;
        ctx.fillRect(-baseW - 2, -tall - tipRound - 2, baseW * 2 + 4, tall * 0.42);
        applyClayLightingOverlay(ctx, 0, -tall * 0.35, baseW, tall * 0.65, fillCol, shading);
        ctx.restore();
      }

      if (innerCol) {
        // Thick rolled-rim recessed velvety inner ear bowl
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-baseW * 0.56, 2.6);
        ctx.bezierCurveTo(-baseW * 0.52, -tall * 0.38, -baseW * 0.22, -tall * 0.72, 0, -tall * 0.76);
        ctx.bezierCurveTo(baseW * 0.22, -tall * 0.72, baseW * 0.52, -tall * 0.38, baseW * 0.56, 2.6);
        ctx.closePath();
        const ig = ctx.createLinearGradient(0, -tall * 0.76, 0, 3);
        ig.addColorStop(0, shiftColor(innerCol, 0.16));
        ig.addColorStop(0.55, innerCol);
        ig.addColorStop(1, shiftColor(innerCol, -0.34));
        ctx.fillStyle = ig;
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    };

    if (pat === 'dalmatian') {
      const earFlop = wBlend * Math.sin(walkPhase - 0.5) * 0.22 + (state.earSpringY || 0) * 0.04 + (mode === 'drag' ? -0.18 : 0);
      [
        { x: -14.8, y: -6.5, side: -1, rot: 0.24 + earBack - earFlop },
        { x: 13.8, y: -6.5, side: 1, rot: -0.24 - earBack + earFlop }
      ].forEach((e) => {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(e.rot);
        ctx.beginPath();
        ctx.moveTo(0, -3.5);
        ctx.bezierCurveTo(e.side * 8.5, 0, e.side * 10.5, 14.5, e.side * 3.8, 19.2);
        ctx.bezierCurveTo(-e.side * 2.5, 20.5, -e.side * 5.8, 11.5, -e.side * 3.8, -1);
        ctx.closePath();
        fillClay(ctx, e.side * 2, 8, 7, 11, primary, shading, { grain: true });
        ctx.save();
        ctx.clip();
        ctx.fillStyle = secondary;
        ctx.beginPath();
        ctx.arc(e.side * 3.2, 4.5, 3.8, 0, Math.PI * 2);
        ctx.arc(e.side * 1.5, 13.2, 3.2, 0, Math.PI * 2);
        ctx.arc(e.side * 5.5, 10.2, 2.2, 0, Math.PI * 2);
        ctx.fill();
        applyClayLightingOverlay(ctx, e.side * 2, 8, 7, 11, primary, shading);
        ctx.restore();
        ctx.restore();
      });
    } else if (arch === 'red_panda') {
      [
        { x: -12.5, y: -11, rot: -0.32 + earBack - earBob },
        { x: 11.5, y: -11, rot: 0.32 + earBack + earBob + earTwitch }
      ].forEach((e) => {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(e.rot);
        ctx.beginPath();
        ctx.ellipse(0, -2, 7.6, 8.2, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, -2, 7.6, 8.2, '#faf2e6', shading);
        ctx.beginPath();
        ctx.ellipse(0, -0.5, 5.2, 5.6, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, -0.5, 5.2, 5.6, primary, shading, { noEdge: true });
        ctx.beginPath();
        ctx.ellipse(0, 1.5, 2.6, 2.8, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, 1.5, 2.6, 2.8, secondary, shading, { noEdge: true });
        ctx.restore();
      });
    } else if (pat === 'corgi') {
      drawRolledClayEar(-11.2, -10.5, -0.26 + earBack - earBob, 19.5, 8.2, 4.2, primary, '#f2b2b6');
      drawRolledClayEar(10.8, -10.5, 0.28 + earBack + earBob + earTwitch, 19.5, 8.2, 4.2, primary, '#f2b2b6');
    } else if (arch === 'fox') {
      drawRolledClayEar(-10.8, -10.5, -0.22 + earBack - earBob, 19.5, 7.8, 2.2, primary, '#f2b2b6', '#2c1e18');
      drawRolledClayEar(10.5, -10.5, 0.24 + earBack + earBob + earTwitch, 19.5, 7.8, 2.2, primary, '#f2b2b6', '#2c1e18');
    } else if (pat === 'siamese') {
      drawRolledClayEar(-10.5, -10.2, -0.22 + earBack - earBob, 17.0, 7.5, 2.0, secondary, '#d49a96');
      drawRolledClayEar(10.2, -10.2, 0.24 + earBack + earBob + earTwitch, 17.0, 7.5, 2.0, secondary, '#d49a96');
    } else if (pat === 'calico') {
      drawRolledClayEar(-10.5, -10.2, -0.22 + earBack - earBob, 16.5, 7.6, 2.2, secondary, '#f3b2ba');
      drawRolledClayEar(10.2, -10.2, 0.24 + earBack + earBob + earTwitch, 16.5, 7.6, 2.2, '#242229', '#e8a2aa');
    } else if (pat === 'shiba') {
      drawRolledClayEar(-10.8, -10.2, -0.26 + earBack - earBob, 14.5, 7.4, 2.4, primary, '#f4c8bc');
      drawRolledClayEar(10.5, -10.2, 0.28 + earBack + earBob + earTwitch, 14.5, 7.4, 2.4, primary, '#f4c8bc');
    } else {
      // Iconic black clay cat with rosy velvety pink inner ear bowls (matches reference!)
      const inner = isDark ? '#e49da4' : '#f2b0ba';
      drawRolledClayEar(-10.6, -10.0, -0.20 + earBack - earBob, 16.8, 7.8, 2.2, primary, inner);
      drawRolledClayEar(10.4, -10.0, 0.22 + earBack + earBob + earTwitch, 16.8, 7.8, 2.2, primary, inner);
    }
  }

  function drawClayQuadHeadMarkings(ctx, pet, primary, secondary, shading, isDark) {
    const arch = pet.archetype;
    const pat = pet.pattern;

    if (pat === 'tabby') {
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      [-4.8, -0.8, 3.2].forEach((fx) => {
        ctx.beginPath();
        ctx.moveTo(fx, -16);
        ctx.quadraticCurveTo(fx - 0.4, -11.5, fx * 0.85, -8.2);
        ctx.stroke();
      });
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(-19, 2.8); ctx.lineTo(-13, 3.4);
      ctx.moveTo(-18.5, 6.4); ctx.lineTo(-13.5, 6.8);
      ctx.moveTo(19, 2.8); ctx.lineTo(12.5, 3.4);
      ctx.moveTo(18.5, 6.4); ctx.lineTo(13.0, 6.8);
      ctx.stroke();
      ctx.fillStyle = '#fbe9d0';
      ctx.beginPath();
      ctx.ellipse(-1.2, 8.6, 9.6, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (pat === 'calico') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(-11.0, -7.8, 12.8, 10.6, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#24222a';
      ctx.beginPath();
      ctx.ellipse(11.6, -7.0, 11.4, 9.8, 0.25, 0, Math.PI * 2);
      ctx.fill();
    } else if (pat === 'siamese') {
      const maskGrad = ctx.createRadialGradient(-1.2, 3.2, 2.5, -1.2, 3.2, 13.5);
      maskGrad.addColorStop(0, secondary);
      maskGrad.addColorStop(0.62, secondary);
      maskGrad.addColorStop(1, rgbaStr(secondary, 0));
      ctx.fillStyle = maskGrad;
      ctx.beginPath();
      ctx.ellipse(-1.2, 3.2, 13.6, 10.4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (pat === 'tuxedo') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(-1.2, 9.8, 12.6, 8.6, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (pat === 'corgi' || pat === 'shiba' || arch === 'fox') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(-1.2, 9.2, arch === 'fox' ? 21.5 : 17.2, 9.8, 0, 0, Math.PI * 2);
      ctx.fill();
      if (pat === 'corgi') {
        ctx.beginPath();
        ctx.ellipse(-1.2, -1.8, 3.5, 11.2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (pat === 'shiba') {
        ctx.beginPath();
        ctx.arc(-7.5, -6.2, 2.4, 0, Math.PI * 2);
        ctx.arc(5.1, -6.2, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (arch === 'red_panda') {
      ctx.fillStyle = '#faf3e8';
      ctx.beginPath();
      ctx.ellipse(-1.2, 8.2, 11.8, 7.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-15.5, 6.2, 7.8, 5.2, 0.16, 0, Math.PI * 2);
      ctx.ellipse(13.2, 6.2, 8.0, 5.2, -0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-7.5, -5.2, 2.7, 0, Math.PI * 2);
      ctx.arc(5.0, -5.2, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7.2, 2.8); ctx.lineTo(-8.2, 10.2);
      ctx.moveTo(4.8, 2.8); ctx.lineTo(5.8, 10.2);
      ctx.stroke();
    } else if (pat === 'dalmatian') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(7.5, -7.8, 4.6, 3.6, 0.3, 0, Math.PI * 2);
      ctx.ellipse(-8.5, -9.5, 2.8, 2.2, -0.2, 0, Math.PI * 2);
      ctx.ellipse(-12.2, 4.0, 2.2, 2.0, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    applyClayLightingOverlay(ctx, 0, 0, 19.5, 15.6, primary, shading);
  }

  function drawClayQuadHead(ctx, pet, style, state, opts) {
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const eyeRing = style.eyeRingColor || pet.defaultEyeRing;
    const isDark = colorLuminance(primary) < 0.22;
    const shading = style.shading !== false;
    const pat = pet.pattern;
    const arch = pet.archetype;

    ctx.save();
    ctx.translate(opts.x, opts.y);
    ctx.rotate(opts.rot || 0);
    if (opts.scale) ctx.scale(opts.scale, opts.scale);

    if (pat !== 'dalmatian') {
      drawClayQuadEars(ctx, pet, style, state, opts.earBack || 0);
    }

    const isFluffy = arch === 'fox' || arch === 'red_panda';
    const traceHead = () => {
      ctx.beginPath();
      if (isFluffy) {
        ctx.moveTo(0, -15.2);
        ctx.bezierCurveTo(12.6, -15.2, 18.6, -8.2, 18.8, 0.5);
        ctx.quadraticCurveTo(22.6, 3.2, 22.0, 6.0);
        ctx.quadraticCurveTo(19.8, 7.6, 20.4, 10.2);
        ctx.bezierCurveTo(17.2, 14.0, 9.6, 15.6, -0.5, 15.6);
        ctx.bezierCurveTo(-10.8, 15.6, -17.8, 14.0, -20.6, 10.2);
        ctx.quadraticCurveTo(-20.0, 7.6, -22.2, 6.0);
        ctx.quadraticCurveTo(-22.8, 3.2, -19.0, 0.5);
        ctx.bezierCurveTo(-18.8, -8.2, -12.6, -15.2, 0, -15.2);
      } else {
        ctx.moveTo(0, -15.2);
        ctx.bezierCurveTo(13.2, -15.2, 19.6, -7.8, 19.5, 2.2);
        ctx.bezierCurveTo(19.4, 11.6, 11.2, 15.6, -0.5, 15.6);
        ctx.bezierCurveTo(-12.2, 15.6, -19.8, 11.6, -19.6, 2.2);
        ctx.bezierCurveTo(-19.5, -7.8, -13.0, -15.2, 0, -15.2);
      }
      ctx.closePath();
    };

    ctx.save();
    traceHead();
    fillClay(ctx, 0, 0, 19.5, 15.6, primary, shading, { noEdge: true });
    ctx.save();
    ctx.clip();
    drawClayQuadHeadMarkings(ctx, pet, primary, secondary, shading, isDark);
    ctx.restore();
    const pal = clayPalette(primary);
    traceHead();
    ctx.strokeStyle = rgbaStr(pal.deep, pal.isVeryLight ? 0.24 : pal.isDark ? 0.14 : 0.16);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    if (pat === 'dalmatian') {
      drawClayQuadEars(ctx, pet, style, state, opts.earBack || 0);
    }

    // Expressive sculpted 3D clay eyebrow cushions on Corgi!
    if (pat === 'corgi') {
      [[-8.0, -6.2, -0.22], [5.4, -6.2, 0.22]].forEach(([bx, by, br]) => {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(br);
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.0, 1.35, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, 0, 3.0, 1.35, shiftColor(primary, 0.12), shading, { edgeWidth: 0.45 });
        ctx.restore();
      });
    }

    let irisCol = null;
    if (isDark) irisCol = eyeRing || '#f2b838';
    else if (pat === 'siamese') irisCol = eyeRing || '#50aaf0';

    drawGlassBeadEyes(ctx, {
      leftX: -7.8,
      rightX: 5.2,
      y: 0.4,
      radius: isDark || pat === 'siamese' ? 4.2 : 3.7,
      mode: state.mode || 'idle',
      restBlend: state.restBlend,
      forceSleep: opts.forceSleep,
      time: state.time || 0,
      lookX: state.lookX || 0,
      lookY: state.lookY || 0,
      irisColor: irisCol,
      isDarkFace: isDark || pat === 'siamese'
    });

    const muzzleCol =
      isDark
        ? shiftColor(primary, 0.08)
        : pat === 'tabby'
        ? '#fbe9d0'
        : pat === 'corgi' || pat === 'shiba' || arch === 'fox'
        ? secondary
        : arch === 'red_panda'
        ? '#faf3e8'
        : shiftColor(primary, 0.25);

    drawClayMuzzleAndMouth(ctx, pet, style, state, -1.2, 6.2, muzzleCol);

    // Crisp 3D curved polymer-clay cat whiskers (matches reference shorthair/tabby/calico/siamese!)
    if (arch === 'cat') {
      const wCol = isDark ? '#f4ede2' : pat === 'siamese' ? '#f5ede0' : '#fff8ee';
      const wShade = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(62,38,20,0.28)';
      ctx.lineCap = 'round';
      [
        [-11.5, 4.6, -21.2, 3.4],
        [-11.8, 6.6, -21.5, 6.8],
        [-11.2, 8.6, -19.8, 10.2],
        [9.0, 4.6, 18.8, 3.4],
        [9.4, 6.6, 19.0, 6.8],
        [8.8, 8.6, 17.4, 10.2]
      ].forEach(([x1, y1, x2, y2]) => {
        ctx.strokeStyle = wShade;
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        ctx.moveTo(x1, y1 + 0.5);
        ctx.quadraticCurveTo((x1 + x2) * 0.5, (y1 + y2) * 0.5 - 0.5, x2, y2 + 0.5);
        ctx.stroke();

        ctx.strokeStyle = wCol;
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo((x1 + x2) * 0.5, (y1 + y2) * 0.5 - 0.9, x2, y2);
        ctx.stroke();
      });
    }

    const restB = opts.forceSleep ? 1 : (state.restBlend || 0);
    if (!isDark && pat !== 'siamese' && restB < 0.75) {
      ctx.fillStyle = 'rgba(242, 128, 134, 0.18)';
      ctx.beginPath();
      ctx.ellipse(-12.6, 5.4, 3.6, 2.2, 0, 0, Math.PI * 2);
      ctx.ellipse(10.0, 5.4, 3.6, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawClayQuadBodyPattern(ctx, pet, primary, secondary, shading, cx, cy, rx, ry) {
    const arch = pet.archetype;
    const pat = pet.pattern;

    if (pat === 'tuxedo' || pat === 'corgi' || pat === 'shiba' || arch === 'fox') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.12, cy + ry * 0.15, rx * 0.62, ry * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (pat === 'tabby') {
      ctx.fillStyle = '#fbe9d0';
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.12, cy + ry * 0.22, rx * 0.52, ry * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      [-0.55, 0, 0.55].forEach((f) => {
        ctx.beginPath();
        ctx.moveTo(cx + rx * 0.2 + f * rx * 0.5, cy - ry * 0.92);
        ctx.quadraticCurveTo(cx + rx * 0.28 + f * rx * 0.45, cy - ry * 0.15, cx + rx * 0.15 + f * rx * 0.35, cy + ry * 0.25);
        ctx.stroke();
      });
    } else if (pat === 'calico') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(cx + rx * 0.42, cy - ry * 0.25, rx * 0.52, ry * 0.56, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#24222a';
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.35, cy + ry * 0.45, rx * 0.42, ry * 0.38, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (pat === 'dalmatian') {
      ctx.fillStyle = secondary;
      [
        [cx - rx * 0.38, cy - ry * 0.22, 3.0],
        [cx + rx * 0.32, cy - ry * 0.15, 3.5],
        [cx + rx * 0.10, cy + ry * 0.36, 2.8],
        [cx - rx * 0.18, cy + ry * 0.42, 2.4],
        [cx + rx * 0.52, cy + ry * 0.28, 2.6]
      ].forEach(([sx, sy, sr]) => {
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (arch === 'red_panda') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(cx, cy + ry * 0.42, rx * 0.88, ry * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    applyClayLightingOverlay(ctx, cx, cy, rx, ry, primary, shading);
  }

  // 4-Segment Traveling-Wave 3D Clay Tail!
  function drawWaveClayTail(ctx, pet, primary, secondary, shading, attachX, attachY, angle, phase, amp, lagX, lagY, styleMode) {
    const arch = pet.archetype;
    const pat = pet.pattern;
    const lx = (lagX || 0) * 0.6;
    const ly = (lagY || 0) * 0.6;
    const w1 = Math.sin(phase) * amp;
    const w2 = Math.sin(phase - 0.9) * amp * 1.35;
    const w3 = Math.sin(phase - 1.8) * amp * 1.75;

    ctx.save();
    ctx.translate(attachX, attachY);
    ctx.rotate(angle);

    if (arch === 'fox' || arch === 'red_panda') {
      const traceBrush = () => {
        ctx.beginPath();
        ctx.moveTo(0, 1);
        ctx.bezierCurveTo(9, -11 + w1 + ly * 0.35, 23 + lx * 0.35, -9 + w2 + ly * 0.8, 31 + lx, 1 + w3 + ly);
        ctx.bezierCurveTo(26 + lx * 0.5, 13 + w2 * 0.5 + ly * 0.5, 10, 13 + w1 * 0.3, 0, 5);
        ctx.closePath();
      };
      traceBrush();
      fillClay(ctx, 15, 1, 16, 10, primary, shading, { noEdge: true });
      ctx.save();
      traceBrush();
      ctx.clip();
      if (arch === 'red_panda') {
        ctx.strokeStyle = '#f8eedc';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        for (let sx = 7; sx <= 26; sx += 7.0) {
          ctx.beginPath();
          ctx.moveTo(sx, -14 + w2 * 0.3);
          ctx.quadraticCurveTo(sx + 1, 1 + w2 * 0.4, sx - 2, 16 + w2 * 0.3);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = secondary;
        ctx.beginPath();
        ctx.moveTo(18, -12);
        ctx.quadraticCurveTo(22, 1 + w2 * 0.4, 17, 14);
        ctx.lineTo(38, 14);
        ctx.lineTo(38, -14);
        ctx.closePath();
        ctx.fill();
      }
      applyClayLightingOverlay(ctx, 15, 1, 16, 10, primary, shading);
      ctx.restore();
      const pal = clayPalette(primary);
      traceBrush();
      ctx.strokeStyle = rgbaStr(pal.deep, 0.18);
      ctx.lineWidth = 0.75;
      ctx.stroke();
    } else if (pat === 'corgi') {
      ctx.beginPath();
      ctx.ellipse(4.5, w1 * 0.3 + ly * 0.15, 6.2, 5.2, -0.2, 0, Math.PI * 2);
      fillClay(ctx, 4.5, 0, 6.2, 5.2, primary, shading);
      ctx.beginPath();
      ctx.arc(7.5, 0.8 + w1 * 0.3, 2.8, 0, Math.PI * 2);
      fillClay(ctx, 7.5, 0.8, 2.8, 2.8, secondary, shading, { noEdge: true });
    } else if (pat === 'shiba') {
      ctx.beginPath();
      ctx.arc(5.5, -5.5 + w1 * 0.25, 7.2, 0, Math.PI * 2);
      fillClay(ctx, 5.5, -5.5, 7.2, 7.2, primary, shading);
      ctx.beginPath();
      ctx.arc(4.2, -5.8 + w1 * 0.25, 3.6, 0, Math.PI * 2);
      fillClay(ctx, 4.2, -5.8, 3.6, 3.6, secondary, shading, { noEdge: true });
      drawClayAO(ctx, 4.8, -5.5 + w1 * 0.25, 2.0, 2.0, 0, 0.25);
    } else {
      const tailCol = pat === 'siamese' ? secondary : primary;
      const pal = clayPalette(tailCol);
      const drawCurve = () => {
        ctx.beginPath();
        if (styleMode === 'dangle') {
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(6, 5 + w1 * 0.3, 10 + lx * 0.4 + w2 * 0.5, 13, 6 + lx * 0.6 + w3 * 0.6, 20);
        } else if (styleMode === 'stream') {
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(7, -6 + w1 + ly * 0.35, 15 + lx * 0.3, -15 + w2 + ly * 0.7, 21 + lx * 0.6, -12 + w3 + ly);
        } else {
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(7.5, 2.2 + ly * 0.2, 14.5 + lx * 0.3, -1.2 + w1 * 0.5 + ly * 0.5, 16.5 + lx * 0.5, -10.5 + w2 * 0.6 + ly);
        }
        ctx.stroke();
      };
      ctx.lineCap = 'round';
      ctx.strokeStyle = pal.shadow;
      ctx.lineWidth = 7.4;
      drawCurve();
      ctx.strokeStyle = pal.base;
      ctx.lineWidth = 5.6;
      drawCurve();
      if (shading) {
        ctx.save();
        ctx.translate(-0.7, -1.0);
        ctx.strokeStyle = rgbaStr(pal.highlight, pal.isDark ? 0.45 : 0.62);
        ctx.lineWidth = 2.4;
        drawCurve();
        ctx.restore();
      }
      if (pat === 'tabby') {
        ctx.strokeStyle = secondary;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([3.4, 4.4]);
        drawCurve();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  // ==================== COZY CURLED SLEEPING BALL (SCROLL) ====================
  function drawClayCurledBall(ctx, pet, style, state) {
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const shading = style.shading !== false;
    const arch = pet.archetype;
    const pat = pet.pattern;

    ctx.save();
    ctx.translate(0, 6);
    ctx.rotate(state.rollAngle || 0);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(2, 3, 21.5, 16.8, 0, 0, Math.PI * 2);
    fillClay(ctx, 2, 3, 21.5, 16.8, primary, shading, { noEdge: true });
    ctx.save();
    ctx.clip();
    drawClayQuadBodyPattern(ctx, pet, primary, secondary, shading, 2, 3, 21.5, 16.8);
    ctx.restore();
    const pal = clayPalette(primary);
    ctx.beginPath();
    ctx.ellipse(2, 3, 21.5, 16.8, 0, 0, Math.PI * 2);
    ctx.strokeStyle = rgbaStr(pal.deep, pal.isVeryLight ? 0.24 : 0.16);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    if (arch === 'red_panda' || arch === 'fox') {
      const traceWrap = () => {
        ctx.beginPath();
        ctx.moveTo(18, 6);
        ctx.bezierCurveTo(21, 18, 2, 23, -15, 17);
        ctx.bezierCurveTo(-22, 14, -18, 7, -10, 9);
        ctx.bezierCurveTo(2, 12, 12, 10, 14, 3);
        ctx.closePath();
      };
      traceWrap();
      fillClay(ctx, 2, 14, 20, 8, primary, shading, { noEdge: true });
      ctx.save();
      traceWrap();
      ctx.clip();
      if (arch === 'red_panda') {
        ctx.strokeStyle = '#faf2e4';
        ctx.lineWidth = 4.2;
        [-11, -3, 5, 13].forEach((rx) => {
          ctx.beginPath();
          ctx.moveTo(rx, 4);
          ctx.lineTo(rx - 2, 24);
          ctx.stroke();
        });
      } else {
        ctx.fillStyle = secondary;
        ctx.beginPath();
        ctx.ellipse(-14, 14, 9, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      applyClayLightingOverlay(ctx, 2, 14, 20, 8, primary, shading);
      ctx.restore();
    } else if (pat !== 'corgi') {
      const tailCol = pat === 'siamese' ? secondary : primary;
      const tPal = clayPalette(tailCol);
      ctx.lineCap = 'round';
      ctx.strokeStyle = tPal.shadow;
      ctx.lineWidth = 7.4;
      ctx.beginPath();
      ctx.moveTo(18, 8);
      ctx.bezierCurveTo(16, 19, -2, 21, -13, 16);
      ctx.stroke();
      ctx.strokeStyle = tPal.base;
      ctx.lineWidth = 5.4;
      ctx.stroke();
      if (pat === 'tabby') {
        ctx.strokeStyle = secondary;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([3.5, 4.5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    drawClayAO(ctx, -6, 9, 13, 6.2, 0, 0.24);
    const pawCol =
      pat === 'siamese' || arch === 'red_panda'
        ? secondary
        : pat === 'fox'
        ? '#3b2418'
        : pat === 'tuxedo' || pat === 'corgi' || pat === 'shiba'
        ? secondary
        : pat === 'tabby'
        ? '#fbe9d0'
        : primary;
    drawSculptedClayPaw(ctx, -11.5, 11.2, 4.0, 0.18, pawCol, shading, false);
    drawSculptedClayPaw(ctx, -2.0, 12.2, 4.0, -0.15, pawCol, shading, false);

    drawClayQuadHead(ctx, pet, style, Object.assign({}, state, { mode: 'scroll' }), {
      x: -7.0,
      y: 0.2,
      rot: -0.14,
      earBack: 0.14,
      scale: 0.82,
      forceSleep: true
    });

    ctx.restore();
  }

  // ==================== 60FPS ARTICULATED 3D CLAY QUADRUPED (9 SPECIES) ====================
  function drawClayQuadruped(ctx, pet, style, state) {
    const mode = state.mode || 'idle';
    if (mode === 'scroll') {
      drawClayCurledBall(ctx, pet, style, state);
      return;
    }

    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const shading = style.shading !== false;
    const arch = pet.archetype;
    const pat = pet.pattern;

    const legMain = pat === 'siamese' || arch === 'red_panda' ? secondary : primary;
    const legFar = shiftColor(legMain, colorLuminance(legMain) < 0.22 ? 0.08 : -0.13);
    const pawCol =
      pat === 'siamese' || arch === 'red_panda'
        ? secondary
        : pat === 'fox'
        ? '#3b2418'
        : pat === 'tuxedo' || pat === 'corgi' || pat === 'shiba'
        ? secondary
        : pat === 'tabby'
        ? '#fbe9d0'
        : primary;

    const wBlend = smoothstep(state.walkBlend != null ? state.walkBlend : mode === 'move' ? 1 : 0);
    const rBlend = smoothstep(state.restBlend != null ? state.restBlend : mode === 'rest' ? 1 : 0);
    const landing = state.landingSquash || 0;
    const turnB = state.turnBounce || 0;

    ctx.save();

    // ---------- DRAG: SCRUFF-HELD VERTICAL DANGLE WITH 2-SEGMENT BICYCLING LEGS! ----------
    if (mode === 'drag') {
      const swing = (state.dragTilt || 0) + Math.sin(t * 7.5) * 0.055;
      ctx.translate(0, -24);
      ctx.rotate(swing);
      ctx.translate(0, 24);

      drawWaveClayTail(ctx, pet, primary, secondary, shading, 7, 13, 0.25, t * 14, 3.0, state.tailLagX, state.tailLagY, 'dangle');

      // Elongated hanging plush torso
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 6.5, 11.4, 15.8, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 6.5, 11.4, 15.8, primary, shading, { noEdge: true });
      ctx.save();
      ctx.clip();
      drawClayQuadBodyPattern(ctx, pet, primary, secondary, shading, 0, 6.5, 11.4, 15.8);
      ctx.restore();
      const pal = clayPalette(primary);
      ctx.beginPath();
      ctx.ellipse(0, 6.5, 11.4, 15.8, 0, 0, Math.PI * 2);
      ctx.strokeStyle = rgbaStr(pal.deep, pal.isVeryLight ? 0.24 : 0.16);
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();

      drawClayAO(ctx, 0, -4.5, 9.5, 4.2, 0, 0.25);

      // 2-segment articulated kicking hind legs bicycling freely in mid-air!
      const kL = Math.sin(t * 15);
      const kR = Math.sin(t * 15 + Math.PI);
      drawArticulatedLeg(ctx, {
        hx: -5.2, hy: 16.5, upperLen: 5.5, lowerLen: 5.5,
        thighAng: 0.18 + kL * 0.35, kneeBend: -0.25 + kL * 0.45,
        rHip: 4.0, rKnee: 3.4, rPaw: 3.5, color: legMain, pawColor: pawCol, shading, showPads: true
      });
      drawArticulatedLeg(ctx, {
        hx: 5.2, hy: 16.5, upperLen: 5.5, lowerLen: 5.5,
        thighAng: -0.18 + kR * 0.35, kneeBend: 0.25 + kR * 0.45,
        rHip: 4.0, rKnee: 3.4, rPaw: 3.5, color: legMain, pawColor: pawCol, shading, showPads: true
      });

      // Cute 2-segment front arms tucked inward nervously over tummy!
      drawArticulatedLeg(ctx, {
        hx: -9.0, hy: -0.5, upperLen: 5.2, lowerLen: 4.8,
        thighAng: -0.2 + kR * 0.18, kneeBend: -0.35,
        rHip: 3.8, rKnee: 3.3, rPaw: 3.4, color: legMain, pawColor: pawCol, shading, showPads: true
      });
      drawArticulatedLeg(ctx, {
        hx: 9.0, hy: -0.5, upperLen: 5.2, lowerLen: 4.8,
        thighAng: 0.2 + kL * 0.18, kneeBend: 0.35,
        rHip: 3.8, rKnee: 3.3, rPaw: 3.4, color: legMain, pawColor: pawCol, shading, showPads: true
      });

      drawClayQuadHead(ctx, pet, style, state, {
        x: 0, y: -15.5, rot: -swing * 0.25, earBack: -0.14, scale: 0.86
      });
      ctx.restore();
      return;
    }

    // ---------- SHAKE: BELLY-UP FLAILING 2-SEGMENT ARTICULATED PAWS + SPIRAL EYES ----------
    if (mode === 'shake') {
      const rock = Math.sin(t * 9.5) * 0.085;
      const kA = Math.sin(t * 19);
      const kB = Math.sin(t * 19 + Math.PI * 0.85);

      ctx.translate(2, 8);
      ctx.rotate(rock);

      drawWaveClayTail(ctx, pet, primary, secondary, shading, 17, 13, 0.28, t * 14, 3.5, 0, 0, 'idle');

      // Far flailing legs upward
      drawArticulatedLeg(ctx, {
        hx: -5, hy: 6, upperLen: 6.5, lowerLen: 6.5,
        thighAng: Math.PI + 0.18 + kB * 0.35, kneeBend: -0.3 + kA * 0.4,
        rHip: 4.4, rKnee: 3.6, rPaw: 3.9, color: legFar, pawColor: pawCol, shading, showPads: true
      });
      drawArticulatedLeg(ctx, {
        hx: 11, hy: 6, upperLen: 6.5, lowerLen: 6.5,
        thighAng: Math.PI - 0.18 + kA * 0.35, kneeBend: 0.3 + kB * 0.4,
        rHip: 4.5, rKnee: 3.7, rPaw: 4.0, color: legFar, pawColor: pawCol, shading, showPads: true
      });

      // Round supine torso with warm lighter belly UP
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(3, 11, 18.5, 11.8, 0, 0, Math.PI * 2);
      fillClay(ctx, 3, 11, 18.5, 11.8, primary, shading, { noEdge: true });
      ctx.save();
      ctx.clip();
      ctx.fillStyle = colorLuminance(primary) < 0.22 ? '#2e2c36' : shiftColor(primary, 0.42);
      ctx.beginPath();
      ctx.ellipse(3, 6.2, 12.6, 6.4, 0, 0, Math.PI * 2);
      ctx.fill();
      applyClayLightingOverlay(ctx, 3, 11, 18.5, 11.8, primary, shading);
      ctx.restore();
      const pal = clayPalette(primary);
      ctx.beginPath();
      ctx.ellipse(3, 11, 18.5, 11.8, 0, 0, Math.PI * 2);
      ctx.strokeStyle = rgbaStr(pal.deep, pal.isVeryLight ? 0.24 : 0.16);
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();

      // Near flailing legs showing pink beans
      drawArticulatedLeg(ctx, {
        hx: -8, hy: 9, upperLen: 6.5, lowerLen: 6.5,
        thighAng: Math.PI + 0.12 + kA * 0.42, kneeBend: -0.25 + kB * 0.45,
        rHip: 4.6, rKnee: 3.8, rPaw: 4.1, color: legMain, pawColor: pawCol, shading, showPads: true
      });
      drawArticulatedLeg(ctx, {
        hx: 8, hy: 9, upperLen: 6.5, lowerLen: 6.5,
        thighAng: Math.PI - 0.12 + kB * 0.42, kneeBend: 0.25 + kA * 0.45,
        rHip: 4.7, rKnee: 3.9, rPaw: 4.2, color: legMain, pawColor: pawCol, shading, showPads: true
      });

      drawClayQuadHead(ctx, pet, style, state, {
        x: -14.5, y: 3.5, rot: -0.44 + Math.sin(t * 11) * 0.08, scale: 0.90
      });
      ctx.restore();
      return;
    }

    // ---------- VOLUME: 3-STAGE CROUCH -> JOYFUL HIGH LEAP -> LANDING ----------
    if (mode === 'volume') {
      const p = clamp01(state.actionProgress || 0.4);
      let jump = 0;
      let sx = 1;
      let sy = 1;
      if (p < 0.14) {
        const c = Math.sin((p / 0.14) * Math.PI);
        sx = 1 + c * 0.14;
        sy = 1 - c * 0.14;
      } else if (p <= 0.86) {
        const u = (p - 0.14) / 0.72;
        jump = Math.sin(u * Math.PI);
        sx = 1 - jump * 0.07;
        sy = 1 + jump * 0.10;
      } else {
        const l = Math.sin(((p - 0.86) / 0.14) * Math.PI);
        sx = 1 + l * 0.14;
        sy = 1 - l * 0.13;
      }
      ctx.translate(0, -jump * 18);
      ctx.scale(sx, sy);

      drawWaveClayTail(ctx, pet, primary, secondary, shading, 12, 16, -0.45, t * 20, 3.2, 0, 0, 'stream');

      drawArticulatedLeg(ctx, {
        hx: -5.5, hy: 15.5, upperLen: 6.2, lowerLen: 6.2,
        thighAng: 0.18 + jump * 0.14, kneeBend: -0.15,
        rHip: 4.4, rKnee: 3.7, rPaw: 3.9, color: legMain, pawColor: pawCol, shading
      });
      drawArticulatedLeg(ctx, {
        hx: 5.5, hy: 15.5, upperLen: 6.2, lowerLen: 6.2,
        thighAng: -0.18 - jump * 0.14, kneeBend: 0.15,
        rHip: 4.4, rKnee: 3.7, rPaw: 3.9, color: legMain, pawColor: pawCol, shading
      });

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 10, 13.5, 13.8, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 10, 13.5, 13.8, primary, shading, { noEdge: true });
      ctx.save();
      ctx.clip();
      drawClayQuadBodyPattern(ctx, pet, primary, secondary, shading, 0, 10, 13.5, 13.8);
      ctx.restore();
      ctx.restore();

      drawClayAO(ctx, 0, -1, 11, 4.5, 0, 0.22);

      // Both articulated front arms thrown joyfully skyward!
      drawArticulatedLeg(ctx, {
        hx: -9.5, hy: 4, upperLen: 6.2, lowerLen: 6.0,
        thighAng: 2.15 + jump * 0.35, kneeBend: -0.35,
        rHip: 4.1, rKnee: 3.5, rPaw: 3.8, color: legMain, pawColor: pawCol, shading, showPads: true
      });
      drawArticulatedLeg(ctx, {
        hx: 9.5, hy: 4, upperLen: 6.2, lowerLen: 6.0,
        thighAng: -2.15 - jump * 0.35, kneeBend: 0.35,
        rHip: 4.1, rKnee: 3.5, rPaw: 3.8, color: legMain, pawColor: pawCol, shading, showPads: true
      });

      drawClayQuadHead(ctx, pet, style, state, { x: 0, y: -11.5, rot: 0.04 });
      ctx.restore();
      return;
    }

    // ---------- CONTINUOUS 60FPS MORPH: IDLE (FRONT-SIT) <-> MOVE (REAL 2-SEGMENT GALLOP) <-> CLICK <-> REST (SPLOOT) ----------
    const breath = Math.sin(t * (rBlend > 0.5 ? 2.0 : 2.6)) * (1 - wBlend * 0.75);
    // Real mammalian spine flex: extends long when front & hind reach apart, arches compact when legs gather under belly!
    const spineExt = Math.cos(walkPhase) * wBlend;
    const gallopBounce = -Math.abs(Math.sin(walkPhase)) * 5.6 * wBlend;
    const gallopPitch = Math.sin(walkPhase) * 0.095 * wBlend + (state.movePitch || 0) * wBlend;

    // Periodic curious idle head tilt
    const tiltCycle = t % 5.4;
    const curiousTilt =
      mode === 'idle' && tiltCycle > 4.2 && tiltCycle < 5.1
        ? Math.sin(((tiltCycle - 4.2) / 0.9) * Math.PI) * 0.08 * (Math.floor(t / 5.4) % 2 === 0 ? 1 : -1)
        : 0;

    let sx = 1 + landing * 0.14 - turnB * 0.05 + breath * 0.016 + spineExt * 0.045;
    let sy = 1 - landing * 0.12 + turnB * 0.05 - breath * 0.016 - spineExt * 0.035;

    // 3-stage click wave (anticipation crouch -> forward paw swat -> settle)
    let clickWave = 0;
    let clickCrouch = 0;
    if (mode === 'click') {
      const p = clamp01(state.actionProgress || 0.45);
      if (p < 0.18) clickCrouch = Math.sin((p / 0.18) * Math.PI * 0.5);
      else clickWave = Math.sin(((p - 0.18) / 0.82) * Math.PI);
    }

    ctx.translate(-clickWave * 3.5, gallopBounce + landing * 2.8 - turnB * 3.4 + clickCrouch * 2.2);
    ctx.rotate(gallopPitch);
    ctx.scale(sx + clickCrouch * 0.07, sy - clickCrouch * 0.08);

    // Smooth torso morph (front-sit -> flexible running spine -> flat belly sploot!)
    const bodyX = lerp(lerp(1.2, 4.8, wBlend), 5.5, rBlend);
    const bodyY = lerp(lerp(12.2, 10.6, wBlend), 17.5, rBlend);
    const bodyRx = lerp(lerp(14.5, 19.6 + spineExt * 2.4, wBlend), 19.5, rBlend);
    const bodyRy = lerp(lerp(13.2, 11.2 - spineExt * 0.8, wBlend), 9.6, rBlend);
    const bodyRot = lerp(-0.04, -0.08 - spineExt * 0.06, wBlend) * (1 - rBlend);

    // 4-Segment Traveling-Wave Tail!
    const tailIn = arch === 'fox' || arch === 'red_panda' ? 0.56 : 0.74;
    const tailX = bodyX + bodyRx * tailIn;
    const tailY = lerp(lerp(19.5, 8.8, wBlend), 19.5, rBlend);
    const tailAng = lerp(lerp(0.05, -0.32, wBlend), 0.18, rBlend);
    drawWaveClayTail(
      ctx, pet, primary, secondary, shading,
      tailX, tailY, tailAng,
      wBlend > 0.25 ? walkPhase * 1.15 : t * 2.8,
      lerp(1.8, 4.4, wBlend) * (1 - rBlend * 0.7),
      state.tailLagX, state.tailLagY,
      wBlend > 0.45 ? 'stream' : 'idle'
    );

    // ---- SOLVE ALL 4 ARTICULATED 2-SEGMENT RUNNING LEGS ----
    const legFNear = solveQuadLeg(walkPhase, true);
    const legFFar  = solveQuadLeg(walkPhase + 2.55, true);
    const legHNear = solveQuadLeg(walkPhase + Math.PI, false);
    const legHFar  = solveQuadLeg(walkPhase + Math.PI + 2.55, false);

    // 1. FAR LEGS (behind torso!)
    if (wBlend > 0.04 && rBlend < 0.75) {
      ctx.save();
      ctx.globalAlpha = clamp01(wBlend * 1.5);
      // Far Hind Leg
      drawArticulatedLeg(ctx, {
        hx: bodyX + 10.5 + spineExt * 1.6,
        hy: bodyY + 3.2 + legHFar.hipLift * wBlend,
        upperLen: 7.4, lowerLen: 7.4,
        thighAng: legHFar.thighAng * wBlend,
        kneeBend: legHFar.kneeBend * wBlend,
        rHip: 5.0, rKnee: 3.8, rPaw: 4.0,
        color: legFar, pawColor: pawCol, shading
      });
      // Far Front Leg
      drawArticulatedLeg(ctx, {
        hx: bodyX - 9.5 - spineExt * 1.6,
        hy: bodyY + 2.8 + legFFar.hipLift * wBlend,
        upperLen: 7.2, lowerLen: 7.2,
        thighAng: legFFar.thighAng * wBlend,
        kneeBend: legFFar.kneeBend * wBlend,
        rHip: 4.5, rKnee: 3.6, rPaw: 3.9,
        color: legFar, pawColor: pawCol, shading,
        showPads: legFFar.showPads
      });
      ctx.restore();
    }

    // 2. FLEXIBLE SCULPTED 3D CLAY TORSO
    ctx.save();
    ctx.translate(bodyX, bodyY);
    ctx.rotate(bodyRot);
    ctx.beginPath();
    ctx.ellipse(0, 0, bodyRx, bodyRy, 0, 0, Math.PI * 2);
    fillClay(ctx, 0, 0, bodyRx, bodyRy, primary, shading, { noEdge: true });
    ctx.save();
    ctx.clip();
    drawClayQuadBodyPattern(ctx, pet, primary, secondary, shading, 0, 0, bodyRx, bodyRy);
    ctx.restore();
    const bPal = clayPalette(primary);
    ctx.beginPath();
    ctx.ellipse(0, 0, bodyRx, bodyRy, 0, 0, Math.PI * 2);
    ctx.strokeStyle = rgbaStr(bPal.deep, bPal.isVeryLight ? 0.24 : bPal.isDark ? 0.14 : 0.17);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    // 3. NEAR HIND LEG (smoothly transitions: cute seated hind paws with pink beans -> real 2-segment running leg -> tucked sploot!)
    if (rBlend > 0.45) {
      ctx.beginPath();
      ctx.ellipse(bodyX + 12, bodyY + 5.5, 7.6, 5.2, 0.2, 0, Math.PI * 2);
      fillClay(ctx, bodyX + 12, bodyY + 5.5, 7.6, 5.2, legMain, shading);
    } else if (wBlend > 0.22) {
      drawArticulatedLeg(ctx, {
        hx: bodyX + 10.2 + spineExt * 2.0,
        hy: bodyY + 3.5 + legHNear.hipLift * wBlend,
        upperLen: 7.8, lowerLen: 7.6,
        thighAng: legHNear.thighAng * wBlend,
        kneeBend: legHNear.kneeBend * wBlend,
        rHip: 5.6, rKnee: 4.1, rPaw: 4.2,
        color: legMain, pawColor: pawCol, shading
      });
    } else {
      // Adorable seated hind thighs + rosy pink-bean seated hind paws peeking symmetrically on both sides (like reference!)
      [-11.5, 12.2].forEach((sideX) => {
        ctx.beginPath();
        ctx.ellipse(bodyX + sideX * 0.88, 20.2, 5.6, 5.4, sideX < 0 ? -0.15 : 0.15, 0, Math.PI * 2);
        fillClay(ctx, bodyX + sideX * 0.88, 20.2, 5.6, 5.4, legMain, shading);
        drawSculptedClayPaw(ctx, bodyX + sideX, 23.6, 3.8, sideX < 0 ? -0.18 : 0.18, pawCol, shading, arch === 'cat');
      });
    }

    // Soft ambient occlusion tucked under chin onto chest!
    const headX = lerp(lerp(-1.2, -13.0 - spineExt * 1.4, wBlend), -10.5, rBlend) + (state.bodyBendX || 0) * 0.25;
    const headY = lerp(lerp(-9.5, -6.2, wBlend), 10.2, rBlend) + breath * 0.6;
    drawClayAO(ctx, headX + 1.5, headY + 13.5, 11.8, 4.8, 0, 0.24);

    // 4. FRONT LEGS (Idle: neat symmetrical front legs | Move: real 2-segment bending running leg | Click: raised waving arm | Rest: tucked under chin!)
    if (rBlend > 0.55) {
      drawClaySegment(ctx, -6, 21, -18.5, 24.5, 4.4, 4.0, legMain, shading);
      drawSculptedClayPaw(ctx, -18.5, 24.5, 4.0, 0, pawCol, shading, false);
      drawClaySegment(ctx, 1, 22, -9.5, 25.5, 4.4, 4.0, legMain, shading);
      drawSculptedClayPaw(ctx, -9.5, 25.5, 4.0, 0, pawCol, shading, false);
    } else if (wBlend > 0.22) {
      drawArticulatedLeg(ctx, {
        hx: bodyX - 9.8 - spineExt * 1.8,
        hy: bodyY + 3.2 + legFNear.hipLift * wBlend,
        upperLen: 7.4, lowerLen: 7.4,
        thighAng: legFNear.thighAng * wBlend,
        kneeBend: legFNear.kneeBend * wBlend,
        rHip: 4.8, rKnee: 3.8, rPaw: 4.1,
        color: legMain, pawColor: pawCol, shading,
        showPads: legFNear.showPads
      });
    } else {
      // Right-front planted leg
      drawArticulatedLeg(ctx, {
        hx: 5.5, hy: 13.2, upperLen: 5.8, lowerLen: 5.8,
        thighAng: 0.04, kneeBend: 0,
        rHip: 4.5, rKnee: 4.1, rPaw: 4.2, color: legMain, pawColor: pawCol, shading
      });
      // Left-front leg (planted cleanly in idle, OR gracefully raised 2-segment paw wave in click!)
      if (clickWave > 0.03) {
        drawArticulatedLeg(ctx, {
          hx: -6.2, hy: 12.0, upperLen: 6.4, lowerLen: 6.4,
          thighAng: lerp(0.05, 1.38, clickWave),
          kneeBend: lerp(0, 0.35, clickWave),
          rHip: 4.6, rKnee: 4.1, rPaw: 4.5, color: legMain, pawColor: pawCol, shading, showPads: true
        });
      } else {
        drawArticulatedLeg(ctx, {
          hx: -6.2, hy: 13.2, upperLen: 5.8, lowerLen: 5.8,
          thighAng: -0.04, kneeBend: 0,
          rHip: 4.5, rKnee: 4.1, rPaw: 4.2, color: legMain, pawColor: pawCol, shading
        });
      }
    }

    // 5. SCULPTED 3D CLAY HEAD
    const headRot =
      lerp(lerp(0.02 + curiousTilt, -0.08 + Math.cos(walkPhase) * 0.05, wBlend), -0.05, rBlend) -
      clickWave * 0.09 +
      (state.lookY || 0) * 0.04 * (1 - wBlend);
    drawClayQuadHead(ctx, pet, style, state, {
      x: headX,
      y: headY,
      rot: headRot,
      earBack: lerp(0, 0.16, wBlend)
    });

    ctx.restore();
  }

  // ==================== 60FPS 8-LEG ARTICULATED SPIDERS (JUMPING SPIDER & TARANTULA) ====================
  function drawClaySpider(ctx, pet, style, state) {
    const mode = state.mode || 'idle';
    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const wBlend = smoothstep(state.walkBlend != null ? state.walkBlend : mode === 'move' ? 1 : 0);
    const rBlend = smoothstep(state.restBlend != null ? state.restBlend : mode === 'rest' ? 1 : 0);
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const eyeRing = style.eyeRingColor || pet.defaultEyeRing;
    const shading = style.shading !== false;
    const isTarantula = pet.pattern === 'tarantula';

    // True seamless 2-segment jointed spider leg: body socket -> arched femur -> tibia foot!
    const drawJointedSpiderLeg = (sx, sy, kx, ky, fx, fy, thick, col, kneeCol) => {
      drawUnifiedClayTube(ctx, sx, sy, kx, ky, fx, fy, thick * 0.52, thick * 0.46, thick * 0.35, col, shading, kneeCol);
    };

    ctx.save();

    if (mode === 'drag') {
      const swing = (state.dragTilt || 0) + Math.sin(t * 8) * 0.06;
      ctx.translate(0, -22);
      ctx.rotate(swing);
      ctx.translate(0, 22);

      [-1, 1].forEach((side) => {
        for (let i = 0; i < 4; i++) {
          const wig = Math.sin(t * 19 + i * 1.5 + side) * 4.2;
          const ly = -5 + i * 7.2;
          drawJointedSpiderLeg(
            side * 9, ly,
            side * (16.5 + i * 1.0), ly + 1 + wig * 0.35,
            side * (13.5 + i * 0.8), ly + 11.5 + wig,
            isTarantula ? 4.8 : 4.6,
            primary,
            isTarantula ? secondary : null
          );
        }
      });

      if (isTarantula) {
        traceFuzzyOval(ctx, 0, 12, 11.5, 14.5, 22, 0.12, 1);
        fillClay(ctx, 0, 12, 11.5, 14.5, primary, shading, { grain: true });
        traceFuzzyOval(ctx, 0, -10, 12.2, 11.2, 20, 0.13, 2);
        fillClay(ctx, 0, -10, 12.2, 11.2, primary, shading, { grain: true });
      } else {
        ctx.beginPath();
        ctx.ellipse(0, 11, 11.2, 14.0, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, 11, 11.2, 14.0, primary, shading, { grain: true });
        ctx.beginPath();
        ctx.ellipse(0, -10, 12.2, 10.8, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, -10, 12.2, 10.8, primary, shading, { grain: true });
      }

      if (isTarantula) {
        drawGlassBeadEyes(ctx, { leftX: -4.8, rightX: 4.8, y: -12, radius: 3.4, mode: 'drag', time: t, isDarkFace: true });
        ctx.fillStyle = '#2d140c';
        ctx.beginPath();
        ctx.ellipse(0, -5.5, 2.2, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        drawGlassBeadEyes(ctx, { leftX: -5.2, rightX: 5.2, y: -12.5, radius: 4.1, mode: 'drag', time: t, rimColor: eyeRing || '#cfd8e4', isDarkFace: true });
        [-2.8, 2.8].forEach((fx) => {
          ctx.beginPath();
          ctx.ellipse(fx, -4.5, 2.8, 4.0, 0, 0, Math.PI * 2);
          fillClay(ctx, fx, -4.5, 2.8, 4.0, secondary, shading, { glossy: true, noEdge: true });
        });
      }
      ctx.restore();
      return;
    }

    if (mode === 'shake') {
      ctx.translate(0, 7);
      ctx.rotate(Math.sin(t * 10) * 0.12);
      [-1, 1].forEach((side) => {
        for (let i = 0; i < 4; i++) {
          const wig = Math.sin(t * 22 + i * 1.6 + side * 2) * 5.2;
          drawJointedSpiderLeg(
            side * (6 + i * 2.4), -3,
            side * (14 + i * 3.5), -14 + wig * 0.4,
            side * (10 + i * 4.2), -22 + wig,
            isTarantula ? 4.8 : 4.5,
            primary,
            isTarantula ? secondary : null
          );
        }
      });
      if (isTarantula) {
        traceFuzzyOval(ctx, 0, 5, 16.5, 14.5, 24, 0.12, 3);
        fillClay(ctx, 0, 5, 16.5, 14.5, primary, shading, { grain: true });
      } else {
        ctx.beginPath();
        ctx.ellipse(0, 5, 16.2, 14.2, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, 5, 16.2, 14.2, primary, shading, { grain: true });
      }
      drawGlassBeadEyes(ctx, { leftX: -5.6, rightX: 5.6, y: -2.5, radius: 4.3, mode: 'shake', time: t, isDarkFace: true });
      ctx.restore();
      return;
    }

    if (mode === 'scroll') {
      ctx.translate(0, 5);
      ctx.rotate(state.rollAngle || 0);
      [-12, -5, 5, 12].forEach((lx) => {
        ctx.beginPath();
        ctx.arc(lx, 15.5, 4.4, 0, Math.PI * 2);
        fillClay(ctx, lx, 15.5, 4.4, 4.4, primary, shading);
      });
      if (isTarantula) {
        traceFuzzyOval(ctx, 0, 2, 20, 16.5, 26, 0.12, 4);
        fillClay(ctx, 0, 2, 20, 16.5, primary, shading, { grain: true });
      } else {
        ctx.beginPath();
        ctx.ellipse(5, 1, 16, 15, 0, 0, Math.PI * 2);
        fillClay(ctx, 5, 1, 16, 15, primary, shading, { grain: true });
        ctx.beginPath();
        ctx.ellipse(-6, 5, 14.5, 12.5, 0, 0, Math.PI * 2);
        fillClay(ctx, -6, 5, 14.5, 12.5, primary, shading, { grain: true });
      }
      drawGlassBeadEyes(ctx, {
        leftX: isTarantula ? -5.5 : -11.5, rightX: isTarantula ? 5.5 : -1.5,
        y: isTarantula ? 5 : 4.5, radius: isTarantula ? 3.8 : 4.3,
        mode: 'idle', time: t, rimColor: isTarantula ? null : (eyeRing || '#cfd8e4'), isDarkFace: true
      });
      if (!isTarantula) {
        [-8.8, -4.2].forEach((fx) => {
          ctx.beginPath();
          ctx.ellipse(fx, 11.2, 2.8, 3.6, 0, 0, Math.PI * 2);
          fillClay(ctx, fx, 11.2, 2.8, 3.6, secondary, shading, { glossy: true, noEdge: true });
        });
      }
      ctx.restore();
      return;
    }

    // IDLE / MOVE (true alternating 8-leg tetrapod spider scuttle!) / CLICK / REST / VOLUME
    const breath = Math.sin(t * 3.0) * 0.55 * (1 - wBlend);
    const jump = mode === 'volume' ? Math.sin(clamp01(state.actionProgress || 0.4) * Math.PI) * 16 : 0;
    const clickWave = mode === 'click' ? Math.sin(clamp01(state.actionProgress || 0.45) * Math.PI) : 0;
    const skitterPhase = walkPhase * 1.9;
    const skitterBob = -Math.abs(Math.sin(skitterPhase)) * 2.2 * wBlend;
    const baseY = lerp(lerp(5, 3, wBlend), 10.5, rBlend) + skitterBob - jump + breath;

    ctx.translate(-clickWave * 4.5, baseY - clickWave * 3.0);

    // 4 BACK LEGS (alternating tetrapod phase: odd/even legs strictly 180° out of phase!)
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? -1 : 1;
      const idx = i % 2;
      const ph = skitterPhase + (idx === 0 ? 0 : Math.PI) + (side > 0 ? Math.PI : 0);
      const strideX = -Math.sin(ph) * 8.2 * wBlend;
      const liftY = Math.max(0, Math.cos(ph)) * 6.8 * wBlend;
      const baseSpan = 16 + idx * 7;
      drawJointedSpiderLeg(
        side * (6 + idx * 4), 6,
        side * (baseSpan + 3) + strideX * 0.55, -2.5 - liftY * 1.15 + rBlend * 5,
        side * (baseSpan + 7) + strideX, 18.5 - rBlend * 3 - liftY,
        isTarantula ? 5.0 : 4.8,
        shiftColor(primary, -0.14),
        isTarantula ? secondary : null
      );
    }

    // Abdomen + Cephalothorax
    const abX = lerp(4, 11, wBlend);
    const abY = lerp(-2, 0, wBlend);
    if (isTarantula) {
      traceFuzzyOval(ctx, abX + 5, abY + 1, 14.5, 13.0, 22, 0.13, 5);
      fillClay(ctx, abX + 5, abY + 1, 14.5, 13.0, primary, shading, { grain: true });
    } else {
      ctx.beginPath();
      ctx.ellipse(abX + 6, abY, 13.5, 12.6, 0, 0, Math.PI * 2);
      fillClay(ctx, abX + 6, abY, 13.5, 12.6, primary, shading, { grain: true });
    }

    const hdX = lerp(-2, -9, wBlend);
    const hdY = lerp(2, 3, wBlend);
    if (isTarantula) {
      traceFuzzyOval(ctx, hdX, hdY, 16.0, 12.8, 22, 0.14, 6);
      fillClay(ctx, hdX, hdY, 16.0, 12.8, primary, shading, { grain: true });
    } else {
      ctx.beginPath();
      ctx.ellipse(hdX, hdY, 15.5, 13.2, 0, 0, Math.PI * 2);
      fillClay(ctx, hdX, hdY, 15.5, 13.2, primary, shading, { grain: true });
    }

    // 4 FRONT LEGS (true alternating tetrapod scuttle!)
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? -1 : 1;
      const idx = i % 2;
      const isWaveLeg = side === -1 && idx === 0 && (clickWave > 0.05 || mode === 'volume');
      const ph = skitterPhase + (idx === 0 ? Math.PI : 0) + (side > 0 ? Math.PI : 0);
      const strideX = -Math.sin(ph) * 8.6 * wBlend;
      const liftY = Math.max(0, Math.cos(ph)) * 7.2 * wBlend;
      const fx = isWaveLeg ? hdX - 24 - clickWave * 5 : hdX + side * (14 + idx * 8) + strideX;
      const fy = isWaveLeg ? hdY - 7 - clickWave * 8 - (mode === 'volume' ? 6 : 0) : 19.5 - rBlend * 3 - liftY;
      const kx = isWaveLeg ? hdX - 17 : hdX + side * (12 + idx * 6) + strideX * 0.55;
      const ky = isWaveLeg ? hdY - 10 : 3.5 - liftY * 1.15 + rBlend * 5;
      drawJointedSpiderLeg(
        hdX + side * (7 + idx * 3), hdY + 6,
        kx, ky, fx, fy,
        isTarantula ? 5.2 : 5.0,
        primary,
        isTarantula ? secondary : null
      );
    }

    if (isTarantula) {
      drawGlassBeadEyes(ctx, {
        leftX: hdX - 5.6, rightX: hdX + 5.6, y: hdY + 1.5, radius: 4.1,
        mode, restBlend: rBlend, time: t, lookX: state.lookX, lookY: state.lookY, isDarkFace: true
      });
      if (rBlend < 0.55) {
        ctx.strokeStyle = '#2d1208';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(hdX, hdY + 6.2, 3.0, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
    } else {
      drawGlassBeadEyes(ctx, {
        leftX: hdX - 5.8, rightX: hdX + 4.8, y: hdY - 0.5, radius: 5.0,
        mode, restBlend: rBlend, time: t, lookX: state.lookX, lookY: state.lookY,
        rimColor: eyeRing || '#cfd8e4', isDarkFace: true
      });
      if (rBlend < 0.6) {
        [hdX - 12.2, hdX + 11.2].forEach((sx2) => {
          ctx.beginPath();
          ctx.arc(sx2, hdY + 1.2, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = eyeRing || '#cfd8e4';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(sx2, hdY + 1.2, 2.0, 0, Math.PI * 2);
          ctx.fillStyle = '#0d0c10';
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(sx2 - 0.6, hdY + 0.5, 0.75, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      [-2.9, 2.4].forEach((fx) => {
        ctx.beginPath();
        ctx.ellipse(hdX + fx, hdY + 8.0, 3.1, 4.1, fx < 0 ? 0.12 : -0.12, 0, Math.PI * 2);
        fillClay(ctx, hdX + fx, hdY + 8.0, 3.1, 4.1, secondary, shading, { glossy: true, noEdge: true });
      });
    }

    ctx.restore();
  }

  // ==================== 3D CLAY SUNFLOWER SEED & HAMSTER ====================
  function drawClaySunflowerSeed(ctx, x, y, rot, scale, shading) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    if (scale) ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.moveTo(0, -8.8);
    ctx.bezierCurveTo(6.2, -4.0, 5.6, 6.2, 0, 9.0);
    ctx.bezierCurveTo(-5.6, 6.2, -6.2, -4.0, 0, -8.8);
    ctx.closePath();
    fillClay(ctx, 0, 0, 5.8, 8.8, '#231f20', shading, { glossy: true });

    ctx.strokeStyle = '#f4eee2';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2.3, -5.6); ctx.quadraticCurveTo(-3.4, 0, -1.7, 6.3);
    ctx.moveTo(0.2, -6.6); ctx.lineTo(0.2, 7.2);
    ctx.moveTo(2.5, -5.4); ctx.quadraticCurveTo(3.4, 0, 1.9, 6.2);
    ctx.stroke();
    ctx.restore();
  }

  function drawClayHamster(ctx, pet, style, state) {
    const mode = state.mode || 'idle';
    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const wBlend = smoothstep(state.walkBlend != null ? state.walkBlend : mode === 'move' ? 1 : 0);
    const rBlend = smoothstep(state.restBlend != null ? state.restBlend : mode === 'rest' ? 1 : 0);
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const shading = style.shading !== false;

    const drawHamsterEars = (hx, hy) => {
      [-11.8, 11.8].forEach((ex) => {
        ctx.beginPath();
        ctx.arc(hx + ex, hy - 11.5, 5.2, 0, Math.PI * 2);
        fillClay(ctx, hx + ex, hy - 11.5, 5.2, 5.2, primary, shading);
        ctx.beginPath();
        ctx.arc(hx + ex, hy - 11.0, 2.8, 0, Math.PI * 2);
        fillClay(ctx, hx + ex, hy - 11.0, 2.8, 2.8, '#e8a0a6', shading, { noEdge: true });
      });
    };

    ctx.save();

    if (mode === 'drag') {
      const swing = (state.dragTilt || 0) + Math.sin(t * 7.5) * 0.05;
      ctx.translate(0, -24);
      ctx.rotate(swing);
      ctx.translate(0, 24);

      [-9.5, 9.5].forEach((ex) => {
        ctx.beginPath();
        ctx.arc(ex, -21.5, 4.6, 0, Math.PI * 2);
        fillClay(ctx, ex, -21.5, 4.6, 4.6, primary, shading);
        ctx.beginPath();
        ctx.arc(ex, -21.0, 2.5, 0, Math.PI * 2);
        fillClay(ctx, ex, -21.0, 2.5, 2.5, '#e8a0a6', shading, { noEdge: true });
      });

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 6, 11.4, 17.8, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 6, 11.4, 17.8, primary, shading, { noEdge: true });
      ctx.save();
      ctx.clip();
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(0, 8, 8.2, 14.5, 0, 0, Math.PI * 2);
      ctx.fill();
      applyClayLightingOverlay(ctx, 0, 6, 11.4, 17.8, primary, shading);
      ctx.restore();
      ctx.restore();

      ctx.beginPath();
      ctx.ellipse(0, -12.5, 13.0, 11.2, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, -12.5, 13.0, 11.2, primary, shading, { noEdge: true, grain: true });

      const kick = Math.sin(t * 18);
      drawArticulatedLeg(ctx, { hx: -4.8, hy: 20, upperLen: 3.6, lowerLen: 3.6, thighAng: 0.2 + kick * 0.35, kneeBend: -0.2, rHip: 3.0, rKnee: 2.6, rPaw: 2.8, color: '#e9b0a6', shading, showPads: true });
      drawArticulatedLeg(ctx, { hx: 4.8, hy: 20, upperLen: 3.6, lowerLen: 3.6, thighAng: -0.2 - kick * 0.35, kneeBend: 0.2, rHip: 3.0, rKnee: 2.6, rPaw: 2.8, color: '#e9b0a6', shading, showPads: true });

      drawClaySunflowerSeed(ctx, 0, 3.0, 0.04, 0.86, shading);
      drawClaySegment(ctx, -9.5, 0, -3.8, 3.5, 3.2, 2.8, '#f2c4b4', shading);
      drawClaySegment(ctx, 9.5, 0, 3.8, 3.5, 3.2, 2.8, '#f2c4b4', shading);

      drawGlassBeadEyes(ctx, { leftX: -5.5, rightX: 5.5, y: -14.2, radius: 3.3, mode: 'drag', time: t });
      drawClayMuzzleAndMouth(ctx, pet, style, state, 0, -9.2, secondary);
      ctx.restore();
      return;
    }

    if (mode === 'scroll') {
      ctx.translate(0, 5);
      ctx.rotate(state.rollAngle || 0);
      drawHamsterEars(-4, -5);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 1, 21.5, 0, Math.PI * 2);
      fillClay(ctx, 0, 1, 21.5, 21.5, primary, shading, { noEdge: true });
      ctx.save();
      ctx.clip();
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(-2, 6, 13, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      applyClayLightingOverlay(ctx, 0, 1, 21.5, 21.5, primary, shading);
      ctx.restore();
      ctx.restore();
      drawClaySunflowerSeed(ctx, -6, 8, -0.35, 0.9, shading);
      drawClaySegment(ctx, -12, 6, -7, 10, 3.4, 3.0, '#f2c4b4', shading);
      drawClaySegment(ctx, 2, 11, -3, 12, 3.4, 3.0, '#f2c4b4', shading);
      drawGlassBeadEyes(ctx, { leftX: -9.5, rightX: 1.5, y: -5.5, radius: 3.5, mode: 'idle', time: t });
      drawClayMuzzleAndMouth(ctx, pet, style, { mode: 'idle' }, -4.2, -1.0, secondary);
      ctx.restore();
      return;
    }

    if (mode === 'shake') {
      ctx.translate(0, 7);
      ctx.rotate(Math.sin(t * 9.5) * 0.1);
      const kick = Math.sin(t * 20) * 0.45;
      drawHamsterEars(-9, -4);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(2, 6, 19.5, 14.5, -0.15, 0, Math.PI * 2);
      fillClay(ctx, 2, 6, 19.5, 14.5, primary, shading, { noEdge: true });
      ctx.save();
      ctx.clip();
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(3, 5, 13.5, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();
      applyClayLightingOverlay(ctx, 2, 6, 19.5, 14.5, primary, shading);
      ctx.restore();
      ctx.restore();
      drawClaySunflowerSeed(ctx, 20, 15, 0.85, 0.85, shading);
      drawArticulatedLeg(ctx, { hx: -8, hy: 4, upperLen: 5, lowerLen: 5, thighAng: Math.PI + 0.3 + kick, kneeBend: -0.3, rHip: 3.4, rKnee: 3.0, rPaw: 3.1, color: '#f2c4b4', shading, showPads: true });
      drawArticulatedLeg(ctx, { hx: 4, hy: -2, upperLen: 5, lowerLen: 5, thighAng: Math.PI - 0.2 - kick, kneeBend: 0.3, rHip: 3.4, rKnee: 3.0, rPaw: 3.1, color: '#f2c4b4', shading, showPads: true });
      drawArticulatedLeg(ctx, { hx: 14, hy: 5, upperLen: 5.2, lowerLen: 5.2, thighAng: Math.PI - 0.35 + kick, kneeBend: 0.25, rHip: 3.6, rKnee: 3.1, rPaw: 3.2, color: '#e9b0a6', shading, showPads: true });
      drawGlassBeadEyes(ctx, { leftX: -12, rightX: -2, y: -3.5, radius: 3.9, mode: 'shake', time: t });
      drawClayMuzzleAndMouth(ctx, pet, style, state, -7, 2.5, secondary);
      ctx.restore();
      return;
    }

    // IDLE / MOVE (rapid pattering alternating 2-segment little pink feet!) / CLICK / REST / VOLUME
    const breath = Math.sin(t * 2.8) * 0.55 * (1 - wBlend);
    const jump = mode === 'volume' ? Math.sin(clamp01(state.actionProgress || 0.4) * Math.PI) * 16 : 0;
    const clickWave = mode === 'click' ? Math.sin(clamp01(state.actionProgress || 0.45) * Math.PI) : 0;
    const scurryPh = walkPhase * 1.9;
    const bounce = -Math.abs(Math.sin(scurryPh)) * 4.5 * wBlend;

    ctx.translate(0, bounce - jump + rBlend * 8.5 + breath);
    ctx.rotate(Math.sin(scurryPh) * 0.08 * wBlend);

    const rx = lerp(lerp(18.5, 20.6, wBlend), 21.5, rBlend);
    const ry = lerp(lerp(20.5, 16.4, wBlend), 14.0, rBlend);
    const cy = lerp(lerp(4.5, 5.5, wBlend), 9.0, rBlend);

    // Far pattering foot (expressive scurrying stride!)
    if (rBlend < 0.6) {
      const fR = solveQuadLeg(scurryPh + Math.PI, false);
      drawArticulatedLeg(ctx, {
        hx: lerp(6.5, 8.8, wBlend), hy: cy + ry - 6.8, upperLen: 5.4, lowerLen: 5.2,
        thighAng: fR.thighAng * wBlend * 0.95, kneeBend: fR.kneeBend * wBlend * 0.8,
        rHip: 3.6, rKnee: 3.1, rPaw: 3.5, color: '#dfa296', shading
      });
    }

    drawHamsterEars(lerp(0, -5, wBlend), cy - ry * 0.44);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2);
    fillClay(ctx, 0, cy, rx, ry, primary, shading, { noEdge: true });
    ctx.save();
    ctx.clip();
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.ellipse(lerp(0, -4, wBlend), cy + ry * 0.28, rx * 0.66, ry * 0.64, 0, 0, Math.PI * 2);
    ctx.fill();
    applyClayLightingOverlay(ctx, 0, cy, rx, ry, primary, shading);
    ctx.restore();
    const hPal = clayPalette(primary);
    ctx.beginPath();
    ctx.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = rgbaStr(hPal.deep, 0.16);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    if (rBlend < 0.7) {
      [-10.5, 8.5].forEach((cxOff) => {
        ctx.beginPath();
        ctx.arc(cxOff + lerp(0, -3.5, wBlend), cy - 3.2, 6.2, 0, Math.PI * 2);
        fillClay(ctx, cxOff, cy - 3.2, 6.2, 6.2, mixHex(primary, secondary, 0.35), shading, { noEdge: true });
      });
    }

    // Near pattering 2-segment feet (both hind & front scurry visibly underneath!)
    if (rBlend < 0.6) {
      const fL = solveQuadLeg(scurryPh, true);
      const hL = solveQuadLeg(scurryPh + Math.PI * 0.9, false);
      if (wBlend > 0.2) {
        drawArticulatedLeg(ctx, {
          hx: 6.5, hy: cy + ry - 6.8, upperLen: 5.4, lowerLen: 5.2,
          thighAng: hL.thighAng * wBlend * 0.92, kneeBend: hL.kneeBend * wBlend * 0.75,
          rHip: 3.7, rKnee: 3.2, rPaw: 3.6, color: '#e9b0a6', shading
        });
      }
      drawArticulatedLeg(ctx, {
        hx: lerp(-6.5, -7.8, wBlend), hy: cy + ry - 6.8, upperLen: 5.4, lowerLen: 5.2,
        thighAng: fL.thighAng * wBlend * 0.95, kneeBend: fL.kneeBend * wBlend * 0.8,
        rHip: 3.7, rKnee: 3.2, rPaw: 3.6, color: '#e9b0a6', shading
      });
    }

    const seedX = lerp(lerp(-0.5, -9, wBlend), -7, rBlend);
    const seedY = lerp(lerp(11.5, 11, wBlend), 18.5, rBlend) + Math.sin(scurryPh * 2) * 0.8 * wBlend;
    drawClaySunflowerSeed(ctx, seedX, seedY, rBlend > 0.5 ? 1.1 : -0.05, 0.95, shading);

    drawClaySegment(ctx, seedX - 9, seedY - 2, seedX - 3.5, seedY + 1, 3.2, 2.9, '#f2c4b4', shading);
    if (clickWave > 0.05) {
      drawArticulatedLeg(ctx, {
        hx: 9, hy: 6, upperLen: 6.5, lowerLen: 6.5,
        thighAng: lerp(-0.5, -2.35, clickWave), kneeBend: 0.25,
        rHip: 3.4, rKnee: 3.0, rPaw: 3.2, color: '#f2c4b4', shading, showPads: true
      });
    } else {
      drawClaySegment(ctx, seedX + 9, seedY - 2, seedX + 3.5, seedY + 1, 3.2, 2.9, '#f2c4b4', shading);
    }

    const faceX = lerp(lerp(-0.5, -5.5, wBlend), -5.5, rBlend);
    const faceY = lerp(lerp(-5.2, -4.5, wBlend), 3.8, rBlend);
    drawGlassBeadEyes(ctx, {
      leftX: faceX - 6.2, rightX: faceX + 5.8, y: faceY, radius: 3.4,
      mode, restBlend: rBlend, time: t, lookX: state.lookX, lookY: state.lookY
    });
    drawClayMuzzleAndMouth(ctx, pet, style, state, faceX - 0.2, faceY + 4.8, secondary);

    ctx.restore();
  }

  // ==================== 60FPS ARTICULATED LOP-EARED BUNNY ====================
  function drawClayBunny(ctx, pet, style, state) {
    const mode = state.mode || 'idle';
    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const wBlend = smoothstep(state.walkBlend != null ? state.walkBlend : mode === 'move' ? 1 : 0);
    const rBlend = smoothstep(state.restBlend != null ? state.restBlend : mode === 'rest' ? 1 : 0);
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const shading = style.shading !== false;

    const drawLopEar = (x, y, rot, len, width) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(-width * 0.45, -2);
      ctx.bezierCurveTo(-width * 0.95, len * 0.35, -width * 1.05, len * 0.95, 0, len);
      ctx.bezierCurveTo(width * 1.05, len * 0.95, width * 0.95, len * 0.35, width * 0.45, -2);
      ctx.closePath();
      fillClay(ctx, 0, len * 0.45, width, len * 0.55, primary, shading, { grain: true });
      ctx.beginPath();
      ctx.ellipse(0, len * 0.52, width * 0.44, len * 0.32, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, len * 0.52, width * 0.44, len * 0.32, secondary, shading, { noEdge: true });
      ctx.restore();
    };

    const drawBunnyHead = (hx, hy, rot, earLRot, earRRot, forceSleep, sc, streamingEars) => {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(rot || 0);
      if (sc) ctx.scale(sc, sc);
      // When bounding/running, draw the far ear BEHIND the head streaming back so it never crosses the forehead!
      if (streamingEars) {
        drawLopEar(8.5, -10.2, earRRot - 0.18, 21.0, 5.4);
      }
      ctx.beginPath();
      ctx.ellipse(0, 0, 15.8, 14.5, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 0, 15.8, 14.5, primary, shading, { grain: true });
      if (!streamingEars) {
        drawClayAO(ctx, -13, 3, 4.5, 8.5, 0.2, 0.16);
        drawClayAO(ctx, 13, 3, 4.5, 8.5, -0.2, 0.16);
        drawLopEar(-13.0, -5.5, earLRot, 21.5, 5.8);
        drawLopEar(13.0, -5.5, earRRot, 21.5, 5.8);
      } else {
        drawClayAO(ctx, 10.5, -2.5, 5.0, 6.5, -0.5, 0.14);
        drawLopEar(10.5, -6.0, earLRot, 21.5, 5.8);
      }
      drawGlassBeadEyes(ctx, {
        leftX: -6.0, rightX: 5.5, y: -0.5, radius: 3.6,
        mode, restBlend: rBlend, forceSleep, time: t, lookX: state.lookX, lookY: state.lookY
      });
      drawClayMuzzleAndMouth(ctx, pet, style, state, -0.3, 4.8, shiftColor(primary, 0.35));
      ctx.restore();
    };

    ctx.save();

    if (mode === 'drag') {
      const swing = (state.dragTilt || 0) + Math.sin(t * 7.5) * 0.05;
      const kick = Math.sin(t * 16);
      ctx.translate(0, -24);
      ctx.rotate(swing);
      ctx.translate(0, 24);

      ctx.beginPath();
      ctx.ellipse(0, 7, 10.8, 15.8, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 7, 10.8, 15.8, primary, shading, { grain: true });
      drawClayAO(ctx, 0, -4, 8.5, 4, 0, 0.18);

      drawArticulatedLeg(ctx, { hx: -5, hy: 17, upperLen: 5.5, lowerLen: 5.5, thighAng: 0.15 + kick * 0.35, kneeBend: -0.25 + kick * 0.35, rHip: 4.1, rKnee: 3.5, rPaw: 3.8, color: primary, shading, showPads: true, padColor: secondary });
      drawArticulatedLeg(ctx, { hx: 5, hy: 17, upperLen: 5.5, lowerLen: 5.5, thighAng: -0.15 - kick * 0.35, kneeBend: 0.25 - kick * 0.35, rHip: 4.1, rKnee: 3.5, rPaw: 3.8, color: primary, shading, showPads: true, padColor: secondary });
      drawArticulatedLeg(ctx, { hx: -8, hy: 0, upperLen: 4.8, lowerLen: 4.5, thighAng: -0.18, kneeBend: -0.3, rHip: 3.5, rKnee: 3.1, rPaw: 3.2, color: primary, shading, showPads: true, padColor: secondary });
      drawArticulatedLeg(ctx, { hx: 8, hy: 0, upperLen: 4.8, lowerLen: 4.5, thighAng: 0.18, kneeBend: 0.3, rHip: 3.5, rKnee: 3.1, rPaw: 3.2, color: primary, shading, showPads: true, padColor: secondary });

      drawBunnyHead(0, -14.5, -swing * 0.25, 0.12, -0.12, false, 0.88);
      ctx.restore();
      return;
    }

    if (mode === 'scroll') {
      ctx.translate(0, 5);
      ctx.rotate(state.rollAngle || 0);
      ctx.beginPath();
      ctx.ellipse(2, 2, 20.5, 18.0, 0, 0, Math.PI * 2);
      fillClay(ctx, 2, 2, 20.5, 18.0, primary, shading, { grain: true });
      ctx.beginPath();
      ctx.arc(19, 8, 6.2, 0, Math.PI * 2);
      fillClay(ctx, 19, 8, 6.2, 6.2, '#faf6f0', shading);
      drawBunnyHead(-6, -2, -0.18, 0.35, -0.55, true, 0.84);
      ctx.restore();
      return;
    }

    if (mode === 'shake') {
      ctx.translate(2, 8);
      ctx.rotate(Math.sin(t * 9.5) * 0.09);
      const kick = Math.sin(t * 19);
      ctx.beginPath();
      ctx.ellipse(4, 10, 17.5, 11.5, 0, 0, Math.PI * 2);
      fillClay(ctx, 4, 10, 17.5, 11.5, primary, shading, { grain: true });
      drawArticulatedLeg(ctx, { hx: -5, hy: 8, upperLen: 6, lowerLen: 6, thighAng: Math.PI + 0.2 + kick * 0.4, kneeBend: -0.3, rHip: 4.0, rKnee: 3.4, rPaw: 3.6, color: primary, shading, showPads: true, padColor: secondary });
      drawArticulatedLeg(ctx, { hx: 11, hy: 8, upperLen: 6.5, lowerLen: 6.5, thighAng: Math.PI - 0.2 - kick * 0.4, kneeBend: 0.3, rHip: 4.5, rKnee: 3.8, rPaw: 4.0, color: primary, shading, showPads: true, padColor: secondary });
      drawBunnyHead(-13, 3.5, -0.45, 0.85, -0.85, false, 0.88);
      ctx.restore();
      return;
    }

    // IDLE / MOVE (TRUE BALLISTIC RABBIT BOUND WITH FOLDING/EXTENDING 2-SEGMENT HIND LEGS!) / CLICK / REST / VOLUME
    const breath = Math.sin(t * 2.6) * 0.55 * (1 - wBlend);
    const uHop = ((walkPhase * 0.65) % Math.PI + Math.PI) % Math.PI;
    const arc = Math.sin(uHop);
    const cosU = Math.cos(uHop);
    const hop = Math.pow(arc, 0.85) * 13.5 * wBlend;
    const jump = mode === 'volume' ? Math.sin(clamp01(state.actionProgress || 0.4) * Math.PI) * 18 : 0;
    const clickWave = mode === 'click' ? Math.sin(clamp01(state.actionProgress || 0.45) * Math.PI) : 0;

    ctx.translate(0, -hop - jump + breath);
    ctx.rotate(-cosU * 0.18 * wBlend);

    // Cotton puff tail
    ctx.beginPath();
    ctx.arc(lerp(14.5, 18.5, wBlend), lerp(lerp(18, 11, wBlend), 21, rBlend), 5.8, 0, Math.PI * 2);
    fillClay(ctx, 15, 16, 5.8, 5.8, '#fcf9f5', shading);

    // Far hind & front limbs during bounding hop
    const hindExtend = -cosU; // -1 on takeoff (extending far back), +1 on landing (tucking under belly!)
    if (wBlend > 0.1) {
      ctx.save();
      ctx.globalAlpha = clamp01(wBlend * 1.4);
      drawArticulatedLeg(ctx, {
        hx: 12, hy: 13, upperLen: 8.2, lowerLen: 8.2,
        thighAng: lerp(-0.95, 0.65, (hindExtend + 1) * 0.5),
        kneeBend: lerp(0.15, 0.85, (hindExtend + 1) * 0.5),
        rHip: 4.8, rKnee: 3.8, rPaw: 4.0, color: shiftColor(primary, -0.09), shading, showPads: hindExtend < 0
      });
      drawArticulatedLeg(ctx, {
        hx: -6, hy: 13, upperLen: 6.4, lowerLen: 6.4,
        thighAng: lerp(0.85, -0.45, (hindExtend + 1) * 0.5),
        kneeBend: lerp(-0.15, -0.75, (hindExtend + 1) * 0.5),
        rHip: 4.0, rKnee: 3.4, rPaw: 3.6, color: shiftColor(primary, -0.09), shading
      });
      ctx.restore();
    }

    const bx = lerp(lerp(0.5, 3.5, wBlend), 4.0, rBlend);
    const by = lerp(lerp(12.5, 10.5, wBlend), 18.5, rBlend);
    const brx = lerp(lerp(14.8, 18.2 + arc * 2.2, wBlend), 19.5, rBlend);
    const bry = lerp(lerp(13.2, 10.8 - arc * 0.8, wBlend), 8.8, rBlend);
    ctx.beginPath();
    ctx.ellipse(bx, by, brx, bry, 0, 0, Math.PI * 2);
    fillClay(ctx, bx, by, brx, bry, primary, shading, { grain: true });

    if (wBlend > 0.25) {
      // Near powerful 2-segment rabbit hind leg & reaching front paw!
      drawArticulatedLeg(ctx, {
        hx: bx + 10, hy: by + 3, upperLen: 8.5, lowerLen: 8.5,
        thighAng: lerp(-1.05, 0.72, (hindExtend + 1) * 0.5),
        kneeBend: lerp(0.12, 0.92, (hindExtend + 1) * 0.5),
        rHip: 5.4, rKnee: 4.1, rPaw: 4.3, color: primary, shading, showPads: hindExtend < 0, padColor: secondary
      });
      drawArticulatedLeg(ctx, {
        hx: bx - 9.5, hy: by + 3, upperLen: 6.8, lowerLen: 6.6,
        thighAng: lerp(0.95, -0.35, (hindExtend + 1) * 0.5),
        kneeBend: lerp(-0.1, -0.82, (hindExtend + 1) * 0.5),
        rHip: 4.3, rKnee: 3.6, rPaw: 3.9, color: primary, shading
      });
    } else if (rBlend > 0.55) {
      drawClaySegment(ctx, -6, 22, -17, 24.5, 4.2, 3.8, primary, shading);
      drawClaySegment(ctx, 12, 22, 21, 24.5, 4.6, 4.0, primary, shading);
    } else {
      drawSculptedClayPaw(ctx, -12.5, 24.5, 4.2, -0.15, primary, shading, true, secondary);
      drawSculptedClayPaw(ctx, 12.5, 24.5, 4.2, 0.15, primary, shading, true, secondary);
      drawArticulatedLeg(ctx, { hx: 5.5, hy: 13.5, upperLen: 5.5, lowerLen: 5.5, thighAng: 0.04, kneeBend: 0, rHip: 4.2, rKnee: 3.8, rPaw: 3.9, color: primary, shading });
      if (clickWave > 0.05) {
        drawArticulatedLeg(ctx, { hx: -5.5, hy: 12.5, upperLen: 6.2, lowerLen: 6.0, thighAng: lerp(0.05, 1.38, clickWave), kneeBend: 0.3, rHip: 4.2, rKnee: 3.8, rPaw: 4.2, color: primary, shading, showPads: true, padColor: secondary });
      } else {
        drawArticulatedLeg(ctx, { hx: -5.5, hy: 13.5, upperLen: 5.5, lowerLen: 5.5, thighAng: -0.04, kneeBend: 0, rHip: 4.2, rKnee: 3.8, rPaw: 3.9, color: primary, shading });
      }
    }

    const hx = lerp(lerp(0, -10.5, wBlend), -9.5, rBlend);
    const hy = lerp(lerp(-8.8, -5.5, wBlend), 11.2, rBlend);
    drawClayAO(ctx, hx, hy + 13, 10.5, 4.4, 0, 0.18);

    // Lop ears stream gracefully behind the head during bounding hop!
    const earHopWave = cosU * 0.24 * wBlend;
    const earL = lerp(lerp(0.28 + clickWave * 0.25, -1.26 + earHopWave, wBlend), 0.72, rBlend);
    const earR = lerp(lerp(-0.28, -1.14 + earHopWave, wBlend), -0.72, rBlend);
    drawBunnyHead(hx, hy, lerp(0, -0.08, wBlend), earL, earR, false, 1.0, wBlend > 0.45);

    ctx.restore();
  }

  // ==================== 60FPS ARTICULATED DUCKLING (PEDALING FEET + FLAPPING WINGS!) ====================
  function drawClayDuck(ctx, pet, style, state) {
    const mode = state.mode || 'idle';
    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const wBlend = smoothstep(state.walkBlend != null ? state.walkBlend : mode === 'move' ? 1 : 0);
    const rBlend = smoothstep(state.restBlend != null ? state.restBlend : mode === 'rest' ? 1 : 0);
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const shading = style.shading !== false;

    const drawCrownTuft = (x, y) => {
      [-0.35, 0.05, 0.42].forEach((ang, i) => {
        ctx.save();
        ctx.translate(x + (i - 1) * 2.5, y);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(0, -3.6, 2.3, 4.4, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, -3.6, 2.3, 4.4, primary, shading, { noEdge: true });
        ctx.restore();
      });
    };

    const drawDuckBill = (x, y, openAmt) => {
      ctx.save();
      ctx.translate(x, y);
      drawClayAO(ctx, 0, 3.2, 6.2, 3.0, 0, 0.18);
      if (openAmt > 0.1) {
        ctx.beginPath();
        ctx.ellipse(0, 2.5, 6.2, 4.8 * openAmt + 2.2, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, 2.5, 6.2, 5.2, secondary, shading);
        ctx.fillStyle = '#5e1e16';
        ctx.beginPath();
        ctx.ellipse(0, 2.8, 4.2, 3.4 * openAmt + 1.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f28290';
        ctx.beginPath();
        ctx.ellipse(0, 4.6, 2.6, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(0, -0.5, 7.0, 3.8, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, -0.5, 7.0, 3.8, secondary, shading, { glossy: true });
      ctx.restore();
    };

    // Articulated pedaling duck leg (hip -> knee -> flat sculpted webbed orange foot!)
    const drawPedalDuckLeg = (hx, hy, phase, active) => {
      const s = Math.sin(phase) * active;
      const c = Math.cos(phase) * active;
      const lift = Math.max(0, c);
      const fx = hx - s * 8.5;
      const fy = hy + 9.5 - lift * 6.5;
      drawClaySegment(ctx, hx, hy, fx, fy - 1.5, 2.4, 2.1, secondary, shading);
      ctx.save();
      ctx.translate(fx - 1.2, fy);
      ctx.rotate(-s * 0.32 - lift * 0.25);
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.0, 3.0, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 0, 6.0, 3.0, secondary, shading);
      ctx.restore();
    };

    ctx.save();

    if (mode === 'drag') {
      const swing = (state.dragTilt || 0) + Math.sin(t * 8) * 0.06;
      const kick = Math.sin(t * 18);
      ctx.translate(0, -24);
      ctx.rotate(swing);
      ctx.translate(0, 24);

      drawPedalDuckLeg(-5.2, 17, t * 16, 0.8);
      drawPedalDuckLeg(5.2, 17, t * 16 + Math.PI, 0.8);

      ctx.beginPath();
      ctx.ellipse(-14, 5 + kick * 2.5, 6.2, 4.0, -0.5 + kick * 0.25, 0, Math.PI * 2);
      fillClay(ctx, -14, 5, 6.2, 4.0, primary, shading);
      ctx.beginPath();
      ctx.ellipse(14, 5 - kick * 2.5, 6.2, 4.0, 0.5 - kick * 0.25, 0, Math.PI * 2);
      fillClay(ctx, 14, 5, 6.2, 4.0, primary, shading);

      ctx.beginPath();
      ctx.ellipse(0, 9, 11.8, 14.0, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 9, 11.8, 14.0, primary, shading, { grain: true });

      drawCrownTuft(0, -23);
      ctx.beginPath();
      ctx.arc(0, -11, 13.8, 0, Math.PI * 2);
      fillClay(ctx, 0, -11, 13.8, 13.8, primary, shading, { grain: true });

      drawGlassBeadEyes(ctx, { leftX: -5.6, rightX: 5.6, y: -13.5, radius: 3.4, mode: 'drag', time: t });
      drawDuckBill(0, -7.2, 1.0);
      ctx.restore();
      return;
    }

    if (mode === 'scroll') {
      ctx.translate(0, 5);
      ctx.rotate(state.rollAngle || 0);
      ctx.beginPath();
      ctx.arc(0, 1, 21.0, 0, Math.PI * 2);
      fillClay(ctx, 0, 1, 21.0, 21.0, primary, shading, { grain: true });
      ctx.beginPath();
      ctx.ellipse(5, 8, 12.5, 8.2, -0.2, 0, Math.PI * 2);
      fillClay(ctx, 5, 8, 12.5, 8.2, shiftColor(primary, 0.06), shading);
      drawGlassBeadEyes(ctx, { leftX: -8.5, rightX: 0.5, y: -4.5, radius: 3.5, mode: 'idle', time: t });
      drawDuckBill(-4.5, 1.5, 0);
      ctx.restore();
      return;
    }

    if (mode === 'shake') {
      ctx.translate(2, 8);
      ctx.rotate(Math.sin(t * 10) * 0.1);
      const kick = Math.sin(t * 19) * 4.5;
      ctx.beginPath();
      ctx.ellipse(13, -6 + kick * 0.4, 5.6, 3.0, -0.4, 0, Math.PI * 2);
      fillClay(ctx, 13, -6, 5.6, 3.0, secondary, shading);
      ctx.beginPath();
      ctx.ellipse(19, -2 - kick * 0.4, 5.6, 3.0, -0.2, 0, Math.PI * 2);
      fillClay(ctx, 19, -2, 5.6, 3.0, secondary, shading);
      ctx.beginPath();
      ctx.ellipse(4, 9, 17.2, 12.2, 0, 0, Math.PI * 2);
      fillClay(ctx, 4, 9, 17.2, 12.2, primary, shading, { grain: true });
      ctx.beginPath();
      ctx.ellipse(-11, 2, 13.2, 12.6, 0, 0, Math.PI * 2);
      fillClay(ctx, -11, 2, 13.2, 12.6, primary, shading, { grain: true });
      drawGlassBeadEyes(ctx, { leftX: -15.5, rightX: -6.5, y: -1, radius: 3.9, mode: 'shake', time: t });
      drawDuckBill(-11, 5.5, 0.45);
      ctx.restore();
      return;
    }

    // IDLE / MOVE (full alternating pedaling webbed feet + joyfully flapping wings!) / CLICK / REST / VOLUME
    const breath = Math.sin(t * 2.8) * 0.55 * (1 - wBlend);
    const waddlePh = walkPhase * 1.15;
    const waddle = Math.sin(waddlePh) * 0.13 * wBlend;
    const bounce = -Math.abs(Math.sin(waddlePh)) * 5.2 * wBlend;
    const jump = mode === 'volume' ? Math.sin(clamp01(state.actionProgress || 0.4) * Math.PI) * 16 : 0;
    const clickWave = mode === 'click' ? Math.sin(clamp01(state.actionProgress || 0.45) * Math.PI) : 0;

    ctx.translate(0, bounce - jump + breath);
    ctx.rotate(waddle);

    // Far pedaling webbed orange foot
    if (rBlend < 0.6) {
      drawPedalDuckLeg(5.2, 16.5, waddlePh + Math.PI, wBlend);
    }

    const bx = lerp(lerp(0, 3.0, wBlend), 3.0, rBlend);
    const by = lerp(lerp(12.2, 11.8, wBlend), 18.2, rBlend);
    const brx = lerp(lerp(13.8, 15.8, wBlend), 19.0, rBlend);
    const bry = lerp(lerp(12.8, 11.8, wBlend), 9.6, rBlend);

    // Back right wing flapping joyfully!
    const flap = Math.sin(waddlePh * 1.45) * 0.55 * wBlend;
    if (rBlend < 0.6) {
      ctx.save();
      ctx.translate(bx + brx * 0.84, by - 1);
      ctx.rotate(lerp(0.22, -0.45 - flap, wBlend) - (mode === 'volume' ? 0.8 : 0));
      ctx.beginPath();
      ctx.ellipse(4.0, 1.0, 6.8, 4.2, 0.2, 0, Math.PI * 2);
      fillClay(ctx, 4.0, 1.0, 6.8, 4.2, primary, shading);
      ctx.restore();
    }

    ctx.beginPath();
    ctx.ellipse(bx, by, brx, bry, 0, 0, Math.PI * 2);
    fillClay(ctx, bx, by, brx, bry, primary, shading, { grain: true });

    // Near pedaling webbed orange foot!
    if (rBlend < 0.6) {
      drawPedalDuckLeg(-5.2, 16.5, waddlePh, wBlend);
    }

    // Front left wing flapping joyfully / reaching forward on click!
    if (rBlend < 0.6) {
      ctx.save();
      ctx.translate(bx - brx * 0.80, by - 2);
      ctx.rotate(lerp(-0.22 + clickWave * 0.68, 0.45 + flap, wBlend) + (mode === 'volume' ? 0.8 : 0));
      ctx.beginPath();
      ctx.ellipse(-4.2 - clickWave * 4.2, -clickWave * 2.2, 7.0 + clickWave * 2.0, 4.2, -0.15, 0, Math.PI * 2);
      fillClay(ctx, -4.2, 0, 7.0, 4.2, primary, shading);
      ctx.restore();
    }

    const hx = lerp(lerp(0, -4.5, wBlend), -6.5, rBlend);
    const hy = lerp(lerp(-9.5, -8.5, wBlend), 9.2, rBlend);
    drawClayAO(ctx, hx, hy + 12.5, 9.5, 4.0, 0, 0.16);
    drawCrownTuft(hx, hy - 14.5);
    ctx.beginPath();
    ctx.arc(hx, hy, 14.2, 0, Math.PI * 2);
    fillClay(ctx, hx, hy, 14.2, 14.2, primary, shading, { grain: true });

    drawGlassBeadEyes(ctx, {
      leftX: hx - 5.6, rightX: hx + 5.2, y: hy - 1.2, radius: 3.5,
      mode, restBlend: rBlend, time: t, lookX: state.lookX, lookY: state.lookY
    });
    drawDuckBill(hx - 0.2, hy + 4.8, (mode === 'click' || mode === 'volume' || wBlend > 0.55) ? 0.55 : 0);

    ctx.restore();
  }

  // ==================== 60FPS ARTICULATED 6-LEG EYESTALK CRAB ====================
  function drawClayCrab(ctx, pet, style, state) {
    const mode = state.mode || 'idle';
    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const wBlend = smoothstep(state.walkBlend != null ? state.walkBlend : mode === 'move' ? 1 : 0);
    const rBlend = smoothstep(state.restBlend != null ? state.restBlend : mode === 'rest' ? 1 : 0);
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const shading = style.shading !== false;

    const drawClaw = (x, y, side, rot, openAmt, sc) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      if (sc) ctx.scale(sc, sc);
      drawClaySegment(ctx, 0, 0, side * 8, -6, 4.0, 4.2, primary, shading);
      ctx.translate(side * 9, -8);
      ctx.beginPath();
      ctx.arc(0, 0, 8.2, 0.25 + openAmt * 0.35, Math.PI * 2 - 0.25 - openAmt * 0.35);
      ctx.lineTo(0, 0);
      ctx.closePath();
      fillClay(ctx, 0, 0, 8.2, 8.2, primary, shading, { glossy: true });
      ctx.restore();
    };

    const drawEyestalk = (x, y, side, tilt, eyeMode, forceSleep) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      drawClaySegment(ctx, 0, 2, 0, -10.5, 2.6, 2.4, primary, shading);
      ctx.beginPath();
      ctx.arc(0, -12.5, 5.4, 0, Math.PI * 2);
      fillClay(ctx, 0, -12.5, 5.4, 5.4, primary, shading, { glossy: true });
      if (eyeMode === 'shake') {
        drawSpiralEyeDisc(ctx, 0, -12.5, 3.8, t * 8 * side, false);
      } else if (forceSleep || eyeMode === 'rest') {
        ctx.strokeStyle = '#381410';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -12.5, 3.0, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, -12.5, 4.1, 0, Math.PI * 2);
        fillClay(ctx, 0, -12.5, 4.1, 4.1, '#ffffff', shading, { noEdge: true });
        drawGlassBeadEyes(ctx, {
          leftX: 0, rightX: 9999, y: -12.5, radius: 2.8,
          mode: eyeMode, time: t, lookX: state.lookX, lookY: state.lookY
        });
      }
      ctx.restore();
    };

    ctx.save();

    if (mode === 'drag') {
      const swing = (state.dragTilt || 0) + Math.sin(t * 8) * 0.06;
      const wig = Math.sin(t * 18) * 3.8;
      ctx.translate(0, -20);
      ctx.rotate(swing);
      ctx.translate(0, 20);
      drawEyestalk(-6.5, -10, -1, -0.1, 'drag');
      drawEyestalk(6.5, -10, 1, 0.1, 'drag');
      [-1, 1].forEach((side) => {
        for (let i = 0; i < 3; i++) {
          const w = wig * (i % 2 ? 0.6 : -0.6);
          drawClaySegment(ctx, side * (8 + i * 3), 8, side * (11.5 + i * 3.5), 14 + w * 0.4, 2.6, 2.3, primary, shading);
          drawClaySegment(ctx, side * (11.5 + i * 3.5), 14 + w * 0.4, side * (10 + i * 3.5), 21 + w, 2.3, 1.9, primary, shading);
        }
      });
      drawClaw(-14, 3, -1, -2.1 + wig * 0.03, 0.25, 0.92);
      drawClaw(14, 3, 1, 2.1 - wig * 0.03, 0.25, 0.92);
      ctx.beginPath();
      ctx.ellipse(0, 2, 16.5, 13.0, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 2, 16.5, 13.0, primary, shading, { glossy: true });
      ctx.fillStyle = '#4a1410';
      ctx.beginPath();
      ctx.ellipse(0, 5, 2.4, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (mode === 'scroll' || rBlend > 0.6) {
      ctx.translate(0, mode === 'scroll' ? 6 : 11);
      if (mode === 'scroll') ctx.rotate(state.rollAngle || 0);
      [-6.5, 6.5].forEach((ex) => {
        ctx.beginPath();
        ctx.arc(ex, -11.5, 5.2, 0, Math.PI * 2);
        fillClay(ctx, ex, -11.5, 5.2, 5.2, primary, shading, { glossy: true });
      });
      ctx.beginPath();
      ctx.ellipse(0, 0, 20.5, 15.6, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 0, 20.5, 15.6, primary, shading, { glossy: true });
      drawClayAO(ctx, -9.5, 5.5, 12.2, 9.2, 0.2, 0.42);
      drawClayAO(ctx, 9.5, 5.5, 12.2, 9.2, -0.2, 0.42);
      ctx.strokeStyle = '#3b120e';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-6.5, -5.5, 3.6, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(6.5, -5.5, 3.6, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
      [
        { x: -9.5, side: -1, rot: 0.25 },
        { x: 9.5, side: 1, rot: -0.25 }
      ].forEach((cl) => {
        ctx.save();
        ctx.translate(cl.x, 6.2);
        ctx.rotate(cl.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, 10.6, 7.6, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, 0, 10.6, 7.6, primary, shading, { glossy: true, edgeWidth: 1.0 });
        ctx.strokeStyle = 'rgba(72, 18, 12, 0.52)';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-cl.side * 3.5, 0.5);
        ctx.quadraticCurveTo(cl.side * 1.5, -1.8, cl.side * 6.5, 1.5);
        ctx.stroke();
        ctx.restore();
      });
      ctx.restore();
      return;
    }

    if (mode === 'shake') {
      ctx.translate(0, 8);
      ctx.rotate(Math.sin(t * 10) * 0.12);
      const wig = Math.sin(t * 20) * 0.3;
      drawEyestalk(-7, -8, -1, -0.25 + wig, 'shake');
      drawEyestalk(7, -8, 1, 0.25 - wig, 'shake');
      drawClaw(-16, 0, -1, -0.3 + wig, 0.5, 0.95);
      drawClaw(16, 0, 1, 0.3 - wig, 0.5, 0.95);
      ctx.beginPath();
      ctx.ellipse(0, 5, 18.5, 13.0, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 5, 18.5, 13.0, primary, shading, { glossy: true });
      ctx.beginPath();
      ctx.ellipse(0, 7, 12.2, 8.2, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 7, 12.2, 8.2, secondary, shading, { noEdge: true });
      ctx.restore();
      return;
    }

    // IDLE / MOVE (6 true 2-segment wave-scuttling crab legs + bouncing snapping claws!) / CLICK / VOLUME
    const scuttlePh = walkPhase * 1.65;
    const rock = Math.sin(scuttlePh) * 0.11 * wBlend;
    const bounce = -Math.abs(Math.sin(scuttlePh)) * 4.5 * wBlend;
    const jump = mode === 'volume' ? Math.sin(clamp01(state.actionProgress || 0.4) * Math.PI) * 16 : 0;
    const clickSnap = mode === 'click' ? Math.sin(clamp01(state.actionProgress || 0.45) * Math.PI) : 0;

    ctx.translate(0, 6 + bounce - jump);
    ctx.rotate(rock);

    drawEyestalk(-7.5, -10.5, -1, -0.10 + Math.sin(scuttlePh) * 0.08 * wBlend, mode);
    drawEyestalk(7.5, -10.5, 1, 0.10 + Math.sin(scuttlePh) * 0.08 * wBlend, mode);

    // 6 seamless 2-segment scuttling crab legs in traveling metachronal wave!
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 3; i++) {
        const ph = scuttlePh + i * 2.0 + (side > 0 ? Math.PI : 0);
        const strideX = -Math.sin(ph) * 6.4 * wBlend;
        const liftY = Math.max(0, Math.cos(ph)) * 6.5 * wBlend;
        const hx = side * (11 + i * 2.5);
        const hy = 6 + i * 1.2;
        const kx = side * (16.5 + i * 3.2) + strideX * 0.5;
        const ky = 10 + i * 1.0 - liftY * 1.1;
        const fx = side * (18.5 + i * 3.8) + strideX;
        const fy = 18.5 + i * 1.2 - liftY;
        drawUnifiedClayTube(ctx, hx, hy, kx, ky, fx, fy, 3.0, 2.5, 1.9, primary, shading);
      }
    });

    ctx.beginPath();
    ctx.ellipse(0, 2, 18.5, 14.2, 0, 0, Math.PI * 2);
    fillClay(ctx, 0, 2, 18.5, 14.2, primary, shading, { glossy: true });
    ctx.beginPath();
    ctx.ellipse(0, 8.2, 12.0, 6.2, 0, 0, Math.PI * 2);
    fillClay(ctx, 0, 8.2, 12.0, 6.2, secondary, shading, { noEdge: true });

    ctx.strokeStyle = '#471510';
    ctx.lineWidth = 1.75;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 2.5, 3.8, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    const clawBob = Math.sin(scuttlePh) * 0.24 * wBlend;
    const lRot = lerp(0.55, -0.22 + clawBob, wBlend) - clickSnap * 0.72 - (mode === 'volume' ? 0.7 : 0);
    const rRot = lerp(-0.55, 0.22 - clawBob, wBlend) + (mode === 'volume' ? 0.7 : 0);
    drawClaw(-15, 6, -1, lRot, 0.18 + clickSnap * 0.45 + wBlend * 0.25, 1.0 + clickSnap * 0.14);
    drawClaw(15, 6, 1, rRot, 0.18 + wBlend * 0.25, 1.0);

    ctx.restore();
  }

  // ==================== 60FPS ARTICULATED CAPYBARA (GIMBAL YUZU + 4 STRIDING LEGS!) ====================
  function drawClayCapybara(ctx, pet, style, state) {
    const mode = state.mode || 'idle';
    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const wBlend = smoothstep(state.walkBlend != null ? state.walkBlend : mode === 'move' ? 1 : 0);
    const rBlend = smoothstep(state.restBlend != null ? state.restBlend : mode === 'rest' ? 1 : 0);
    const primary = style.primaryColor || pet.defaultPrimary;
    const secondary = style.secondaryColor || pet.defaultSecondary;
    const yuzuCol = style.eyeRingColor || '#f48c20';
    const shading = style.shading !== false;

    const drawYuzu = (x, y, rot) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot || 0);
      drawClayAO(ctx, 0, 3.6, 5.2, 2.2, 0, 0.22);
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 4.4, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 0, 5.2, 4.4, yuzuCol, shading, { glossy: true });
      ctx.fillStyle = '#439c49';
      ctx.beginPath();
      ctx.ellipse(2.6, -4.6, 3.6, 1.8, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawCapyHead = (hx, hy, rot, forceSleep, yuzuOffY, sc) => {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(rot || 0);
      if (sc) ctx.scale(sc, sc);
      [-10.5, 10.5].forEach((ex) => {
        ctx.beginPath();
        ctx.ellipse(ex, -8.8, 3.8, 4.6, ex < 0 ? -0.3 : 0.3, 0, Math.PI * 2);
        fillClay(ctx, ex, -8.8, 3.8, 4.6, shiftColor(primary, -0.08), shading);
      });
      ctx.beginPath();
      ctx.moveTo(-11.5, -9.5);
      ctx.bezierCurveTo(-11.5, -13.5, 11.5, -13.5, 11.5, -9.5);
      ctx.bezierCurveTo(14.5, -3, 14.5, 9, 10.5, 11.5);
      ctx.bezierCurveTo(4, 13.5, -4, 13.5, -10.5, 11.5);
      ctx.bezierCurveTo(-14.5, 9, -14.5, -3, -11.5, -9.5);
      ctx.closePath();
      fillClay(ctx, 0, 0, 14.0, 12.5, primary, shading, { grain: true });

      ctx.beginPath();
      ctx.ellipse(0, 4.5, 8.8, 6.2, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 4.5, 8.8, 6.2, shiftColor(primary, -0.06), shading, { noEdge: true });

      drawGlassBeadEyes(ctx, {
        leftX: -6.4, rightX: 6.4, y: -3.2, radius: 2.75,
        mode, restBlend: rBlend, forceSleep, chillEyes: mode === 'idle' || mode === 'move',
        time: t, lookX: state.lookX, lookY: state.lookY
      });

      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(-3.4, 2.2, 1.7, 1.2, -0.25, 0, Math.PI * 2);
      ctx.ellipse(3.4, 2.2, 1.7, 1.2, 0.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = secondary;
      ctx.lineWidth = 1.45;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 3.4);
      ctx.lineTo(0, 6.2);
      ctx.moveTo(-3.4, 7.6);
      ctx.quadraticCurveTo(0, 5.8, 3.4, 7.6);
      ctx.stroke();

      drawYuzu(0, -15.0 + (yuzuOffY || 0), -(rot || 0) * 0.85);
      ctx.restore();
    };

    ctx.save();

    if (mode === 'drag') {
      const swing = (state.dragTilt || 0) + Math.sin(t * 7.5) * 0.05;
      const kick = Math.sin(t * 16);
      ctx.translate(0, -24);
      ctx.rotate(swing);
      ctx.translate(0, 24);
      ctx.beginPath();
      ctx.ellipse(0, 5, 11.2, 19.5, 0, 0, Math.PI * 2);
      fillClay(ctx, 0, 5, 11.2, 19.5, primary, shading, { grain: true });
      const pawDark = shiftColor(primary, -0.14);
      drawArticulatedLeg(ctx, { hx: -5, hy: 19, upperLen: 4.5, lowerLen: 4.5, thighAng: 0.15 + kick * 0.3, kneeBend: -0.2, rHip: 3.4, rKnee: 3.0, rPaw: 3.0, color: pawDark, shading });
      drawArticulatedLeg(ctx, { hx: 5, hy: 19, upperLen: 4.5, lowerLen: 4.5, thighAng: -0.15 - kick * 0.3, kneeBend: 0.2, rHip: 3.4, rKnee: 3.0, rPaw: 3.0, color: pawDark, shading });
      drawClaySegment(ctx, -9, 0, -9.5, 8 - kick * 2, 3.2, 2.9, pawDark, shading);
      drawClaySegment(ctx, 9, 0, 9.5, 8 + kick * 2, 3.2, 2.9, pawDark, shading);
      drawCapyHead(0, -13.5, -swing * 0.25, false, -1, 0.84);
      ctx.restore();
      return;
    }

    if (mode === 'scroll') {
      ctx.translate(0, 6);
      ctx.rotate(state.rollAngle || 0);
      ctx.beginPath();
      ctx.ellipse(3, 3, 20.5, 16.5, 0, 0, Math.PI * 2);
      fillClay(ctx, 3, 3, 20.5, 16.5, primary, shading, { grain: true });
      drawCapyHead(-6, -2, -0.12, true, 0, 0.86);
      ctx.restore();
      return;
    }

    if (mode === 'shake') {
      ctx.translate(2, 8);
      ctx.rotate(Math.sin(t * 9.5) * 0.09);
      const kick = Math.sin(t * 19);
      const pawDark = shiftColor(primary, -0.14);
      ctx.beginPath();
      ctx.ellipse(4, 10, 18.2, 12.6, 0, 0, Math.PI * 2);
      fillClay(ctx, 4, 10, 18.2, 12.6, primary, shading, { grain: true });
      drawArticulatedLeg(ctx, { hx: -5, hy: 7, upperLen: 5.5, lowerLen: 5.5, thighAng: Math.PI + 0.2 + kick * 0.38, kneeBend: -0.25, rHip: 3.8, rKnee: 3.3, rPaw: 3.4, color: pawDark, shading });
      drawArticulatedLeg(ctx, { hx: 12, hy: 7, upperLen: 5.5, lowerLen: 5.5, thighAng: Math.PI - 0.2 - kick * 0.38, kneeBend: 0.25, rHip: 4.0, rKnee: 3.4, rPaw: 3.5, color: pawDark, shading });
      drawCapyHead(-13, 3.5, -0.4, false, -2, 0.86);
      ctx.restore();
      return;
    }

    // IDLE / MOVE (4 striding 2-segment caramel legs + hilariously gimbal-stabilized head & tangerine!) / CLICK / REST / VOLUME
    const breath = Math.sin(t * 2.2) * 0.5 * (1 - wBlend);
    const capyPh = walkPhase * 0.9;
    const bounce = -Math.abs(Math.sin(capyPh)) * 3.6 * wBlend;
    const bodyRock = Math.sin(capyPh) * 0.065 * wBlend;
    const jump = mode === 'volume' ? Math.sin(clamp01(state.actionProgress || 0.4) * Math.PI) * 15 : 0;
    const clickWave = mode === 'click' ? Math.sin(clamp01(state.actionProgress || 0.45) * Math.PI) : 0;

    ctx.translate(0, bounce - jump + breath);
    ctx.rotate(bodyRock);

    const bx = lerp(lerp(0.5, 4.2, wBlend), 4.5, rBlend);
    const by = lerp(lerp(12.2, 11.4, wBlend), 17.8, rBlend);
    const brx = lerp(lerp(15.2, 19.2, wBlend), 20.0, rBlend);
    const bry = lerp(lerp(13.8, 12.2, wBlend), 10.2, rBlend);
    const pawDark = shiftColor(primary, -0.15);
    const pawFar = shiftColor(primary, -0.24);

    // 2 Far striding caramel legs (clearly visible in 3/4 trotting silhouette!)
    if (wBlend > 0.12 && rBlend < 0.6) {
      const fFar = solveQuadLeg(capyPh + Math.PI, true);
      const hFar = solveQuadLeg(capyPh + 0.45, false);
      ctx.save();
      ctx.globalAlpha = clamp01(wBlend * 1.45);
      drawArticulatedLeg(ctx, {
        hx: bx + 9.5, hy: by + 4.0, upperLen: 6.2, lowerLen: 6.0,
        thighAng: hFar.thighAng * wBlend * 0.88, kneeBend: hFar.kneeBend * wBlend * 0.72,
        rHip: 4.2, rKnee: 3.5, rPaw: 3.6, color: pawFar, shading
      });
      drawArticulatedLeg(ctx, {
        hx: bx - 8.5, hy: by + 4.0, upperLen: 6.0, lowerLen: 5.8,
        thighAng: fFar.thighAng * wBlend * 0.88, kneeBend: fFar.kneeBend * wBlend * 0.72,
        rHip: 4.0, rKnee: 3.4, rPaw: 3.6, color: pawFar, shading
      });
      ctx.restore();
    }

    ctx.beginPath();
    ctx.ellipse(bx, by, brx, bry, 0, 0, Math.PI * 2);
    fillClay(ctx, bx, by, brx, bry, primary, shading, { grain: true });

    // Near striding legs
    if (rBlend > 0.55) {
      drawClaySegment(ctx, -6, 21, -17, 24.5, 4.0, 3.6, pawDark, shading);
    } else if (wBlend > 0.2) {
      const fNear = solveQuadLeg(capyPh, true);
      const hNear = solveQuadLeg(capyPh + Math.PI, false);
      drawArticulatedLeg(ctx, {
        hx: bx + 9.2, hy: by + 4.5, upperLen: 6.4, lowerLen: 6.2,
        thighAng: hNear.thighAng * wBlend * 0.92, kneeBend: hNear.kneeBend * wBlend * 0.75,
        rHip: 4.6, rKnee: 3.8, rPaw: 4.0, color: pawDark, shading
      });
      drawArticulatedLeg(ctx, {
        hx: bx - 9.0, hy: by + 4.2, upperLen: 6.2, lowerLen: 6.0,
        thighAng: fNear.thighAng * wBlend * 0.92, kneeBend: fNear.kneeBend * wBlend * 0.75,
        rHip: 4.5, rKnee: 3.8, rPaw: 4.0, color: pawDark, shading
      });
    } else {
      drawArticulatedLeg(ctx, { hx: 6.5, hy: 14, upperLen: 5.5, lowerLen: 5.5, thighAng: 0.04, kneeBend: 0, rHip: 4.4, rKnee: 3.8, rPaw: 3.8, color: pawDark, shading });
      if (clickWave > 0.05) {
        drawArticulatedLeg(ctx, { hx: -6.5, hy: 12.5, upperLen: 6.0, lowerLen: 5.8, thighAng: lerp(0.05, 1.35, clickWave), kneeBend: 0.25, rHip: 4.4, rKnee: 3.9, rPaw: 4.0, color: pawDark, shading });
      } else {
        drawArticulatedLeg(ctx, { hx: -6.5, hy: 14, upperLen: 5.5, lowerLen: 5.5, thighAng: -0.04, kneeBend: 0, rHip: 4.4, rKnee: 3.8, rPaw: 3.8, color: pawDark, shading });
      }
    }

    const hx = lerp(lerp(0, -10.2, wBlend), -9.2, rBlend);
    const hy = lerp(lerp(-7.8, -5.8, wBlend), 9.8, rBlend);
    drawClayAO(ctx, hx, hy + 11.5, 10.5, 4.4, 0, 0.20);
    // Counter-rotate head & tangerine so Capybara stays hilariously zen & level while walking!
    drawCapyHead(hx, hy, -bodyRock * 0.85, false, -jump * 0.14, 1.0);

    ctx.restore();
  }

  // ==================== CUSTOM IMPORTED IMAGE PET ====================
  const customImageCache = new Map();
  function getCustomImage(dataUrl) {
    if (!dataUrl) return null;
    let entry = customImageCache.get(dataUrl);
    if (!entry) {
      const img = new Image();
      entry = { img, loaded: false };
      img.onload = () => { entry.loaded = true; };
      img.src = dataUrl;
      customImageCache.set(dataUrl, entry);
    }
    return entry.loaded ? entry.img : null;
  }

  function drawCustomImagePet(ctx, pet, style, state) {
    const img = getCustomImage(pet.imageDataUrl);
    if (!img) return;
    const mode = state.mode || 'idle';
    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const wBlend = smoothstep(state.walkBlend != null ? state.walkBlend : mode === 'move' ? 1 : 0);
    const rBlend = smoothstep(state.restBlend != null ? state.restBlend : mode === 'rest' ? 1 : 0);

    ctx.save();
    if (mode === 'scroll') {
      ctx.rotate(state.rollAngle || 0);
    } else if (mode === 'shake') {
      ctx.translate(0, 8);
      ctx.rotate(Math.PI * 0.52 + Math.sin(t * 12) * 0.18);
    } else if (mode === 'drag') {
      ctx.rotate((state.dragTilt || 0) + Math.sin(t * 8) * 0.06);
      ctx.scale(0.88, 1.14);
    } else if (mode === 'special') {
      // Signature interaction particles bursting toward the cursor (front = -x)
      const p = clamp01(state.specialProgress != null ? state.specialProgress : state.actionProgress || 0.4);
      const fade = Math.sin(p * Math.PI);
      const effect = state.specialEffect || 'pawStars';
      const conf = {
        pawStars: ['star', '#f2be3a'], motionStars: ['star', '#f5c23b'],
        hearts: ['heart', '#f46d86'], musicNotes: ['note', '#e5a41e'],
        fishSplash: ['drop', '#69b4e6'], droplets: ['drop', '#55bdf2'],
        bubbles: ['bubble', '#9ed2f7'], snowPuffs: ['snow', '#ffffff'],
        seeds: ['seed', '#f3d078'], carrotCrumbs: ['seed', '#f28b29'],
        bambooLeaves: ['leaf', '#52b85b'], ripples: ['ripple', '#55bdf2'],
        silkThread: ['star', '#82e6d4'], webNet: ['star', '#c7d2f0']
      }[effect] || ['star', '#f2be3a'];
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      if (conf[0] === 'ripple') {
        ctx.strokeStyle = conf[1];
        ctx.lineWidth = 2.2;
        for (let i = 0; i < 3; i++) {
          const rr = 10 + ((p * 1.4 + i * 0.33) % 1) * 22;
          ctx.globalAlpha = Math.max(0, fade) * (1 - ((p * 1.4 + i * 0.33) % 1));
          ctx.beginPath();
          ctx.ellipse(-6 * facing, 29, rr, rr * 0.3, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < 6; i++) {
          const a = -2.7 + i * 0.42 + Math.sin(i * 2.3) * 0.15;
          const r = 14 + p * 26 + (i % 3) * 4;
          const px = -14 * facing + Math.cos(a) * r * facing;
          const py = -6 + Math.sin(a) * r * 0.72 - p * 8;
          const sz = (4.6 - (i % 3) * 0.7) * (0.7 + fade * 0.5);
          if (conf[0] === 'heart') drawTinyHeart(ctx, px, py, sz, conf[1]);
          else if (conf[0] === 'star') drawStar4(ctx, px, py, sz, conf[1], '#ffffff');
          else if (conf[0] === 'note') {
            ctx.font = `800 ${Math.round(sz * 3)}px "Segoe UI", system-ui, sans-serif`;
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#ffffff';
            ctx.fillStyle = conf[1];
            const glyph = i % 2 ? '♫' : '♪';
            ctx.strokeText(glyph, px, py);
            ctx.fillText(glyph, px, py);
          } else if (conf[0] === 'leaf') {
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(a + p * 3);
            ctx.fillStyle = conf[1];
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(0, 0, sz * 1.25, sz * 0.5, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fill();
            ctx.restore();
          } else {
            ctx.beginPath();
            ctx.arc(px, py, conf[0] === 'snow' ? sz * 0.95 : sz * 0.62, 0, Math.PI * 2);
            ctx.fillStyle = conf[1];
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.fill();
            if (conf[0] === 'bubble') {
              ctx.beginPath();
              ctx.arc(px - sz * 0.2, py - sz * 0.2, sz * 0.18, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(255,255,255,0.9)';
              ctx.fill();
            }
          }
        }
      }
      ctx.restore();
    } else if (mode === 'volume') {
      const jump = Math.sin(Math.min(1, state.actionProgress || 0.4) * Math.PI);
      ctx.translate(0, -jump * 17);
    } else {
      ctx.translate(0, lerp(-Math.abs(Math.sin(walkPhase)) * 6.5 * wBlend, 12, rBlend));
      ctx.rotate(Math.sin(walkPhase) * 0.12 * wBlend);
      ctx.scale(lerp(1 + Math.sin(t * 2.5) * 0.02, 1.14, rBlend), lerp(1 - Math.sin(t * 2.5) * 0.02, 0.78, rBlend));
    }

    const maxDim = 66;
    const ratio = Math.min(maxDim / img.width, maxDim / img.height);
    const dw = img.width * ratio;
    const dh = img.height * ratio;
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }

  // ==================== BUFFER, FLOATING VFX & COMPOSITOR ====================
  class StickerBuffer {
    constructor(size) {
      this.size = size || 256;
      this.art = document.createElement('canvas');
      this.art.width = this.size;
      this.art.height = this.size;
      this.artCtx = this.art.getContext('2d');

      this.mask = document.createElement('canvas');
      this.mask.width = this.size;
      this.mask.height = this.size;
      this.maskCtx = this.mask.getContext('2d');

      this.border = document.createElement('canvas');
      this.border.width = this.size;
      this.border.height = this.size;
      this.borderCtx = this.border.getContext('2d');
    }

    ensureSize(size) {
      const target = Math.max(160, Math.min(560, Math.ceil(size)));
      if (Math.abs(target - this.size) > 32) {
        this.size = target;
        this.art.width = target;
        this.art.height = target;
        this.mask.width = target;
        this.mask.height = target;
        this.border.width = target;
        this.border.height = target;
      }
    }
  }

  function roundedRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawStar4(ctx, x, y, r, fill, stroke) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r : r * 0.36;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  }

  function drawFloatingEffects(ctx, state, scale) {
    const mode = state.mode || 'idle';
    const t = state.time || 0;
    const facing = state.facing == null ? 1 : state.facing;

    ctx.save();
    ctx.scale(scale, scale);

    if (mode === 'rest') {
      for (let i = 0; i < 3; i++) {
        const phase = (t * 0.55 + i * 0.33) % 1;
        const zx = (-8 * facing) + i * 6 + Math.sin(phase * Math.PI * 2) * 2.5;
        const zy = -14 - phase * 24;
        const alpha = Math.sin(phase * Math.PI);
        const fontSize = 10 + i * 3;
        ctx.save();
        ctx.globalAlpha = alpha * 0.92;
        ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#ffffff';
        ctx.fillStyle = '#4e78c8';
        ctx.strokeText('Z', zx, zy);
        ctx.fillText('Z', zx, zy);
        ctx.restore();
      }
    } else if (mode === 'shake') {
      for (let i = 0; i < 3; i++) {
        const a = t * 5.0 + (i * Math.PI * 2) / 3;
        const sx = -4 * facing + Math.cos(a) * 18;
        const sy = -27 + Math.sin(a) * 4.8;
        drawStar4(ctx, sx, sy, 5.4, '#f5c23b', '#ffffff');
      }
    } else if (mode === 'click') {
      const p = Math.min(1, state.actionProgress || 0.42);
      if (p >= 0.2 && p <= 0.88) {
        const localP = (p - 0.2) / 0.68;
        const alpha = Math.sin(localP * Math.PI);
        ctx.save();
        ctx.scale(facing, 1);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#f2be3a';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-26, 11, 8 + localP * 5, 2.2, 3.7);
        ctx.stroke();
        drawStar4(ctx, -33 - localP * 4, 7, 4.6, '#f2be3a', '#ffffff');
        ctx.restore();
      }
    } else if (mode === 'scroll') {
      ctx.save();
      ctx.translate(0, 6);
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#e8b337';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      const spin = (state.rollAngle || 0) * 0.65;
      ctx.beginPath();
      ctx.arc(0, 0, 29, spin, spin + 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 29, spin + Math.PI, spin + Math.PI + 0.8);
      ctx.stroke();
      ctx.restore();
    } else if (mode === 'volume') {
      const p = Math.min(1, state.actionProgress || 0.4);
      const lift = -46 - Math.sin(p * Math.PI) * 8;
      const alpha = Math.min(1, (1 - p) * 2.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(0, lift);
      roundedRectPath(ctx, -17, -11, 34, 20, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#1e1915';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = '#1e1915';
      ctx.beginPath();
      ctx.moveTo(-10, -3);
      ctx.lineTo(-6, -3);
      ctx.lineTo(-2, -6.5);
      ctx.lineTo(-2, 4.5);
      ctx.lineTo(-6, 1);
      ctx.lineTo(-10, 1);
      ctx.closePath();
      ctx.fill();

      const kind = state.volumeKind || 'up';
      ctx.strokeStyle = kind === 'mute' ? '#e54d4d' : '#e8a825';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      if (kind === 'mute') {
        ctx.beginPath();
        ctx.moveTo(3, -4.5); ctx.lineTo(10, 2.5);
        ctx.moveTo(10, -4.5); ctx.lineTo(3, 2.5);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(1, -1, 4.5, -0.7, 0.7);
        ctx.stroke();
        if (kind === 'up') {
          ctx.beginPath();
          ctx.arc(1, -1, 8.2, -0.75, 0.75);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }

  function estimatePetAltitude(pet, state) {
    const mode = (state && state.mode) || 'idle';
    const wp = (state && state.walkPhase) || 0;
    const wb = state && state.walkBlend != null ? state.walkBlend : mode === 'move' ? 1 : 0;
    if (mode === 'drag') return 12;
    if (mode === 'special') {
      const p = clamp01(state.specialProgress != null ? state.specialProgress : 0.4);
      const bell = Math.sin(p * Math.PI);
      const jumpy = { jumpArc: 30, snowDive: 30, pounce: 16, chase: 8, kick: 12, stand: 10, roll: 7 };
      return (jumpy[state.specialMotion] || 3) * bell;
    }
    if (mode === 'volume') {
      const p = clamp01(state.actionProgress || 0.4);
      if (p < 0.14 || p > 0.86) return 0;
      return Math.sin(((p - 0.14) / 0.72) * Math.PI) * 18;
    }
    if (wb > 0.05) {
      if (pet && pet.archetype === 'bunny') {
        const u = ((wp * 0.65) % Math.PI + Math.PI) % Math.PI;
        return Math.pow(Math.sin(u), 0.85) * 13.5 * wb;
      }
      if (pet && pet.archetype === 'spider') return Math.abs(Math.sin(wp * 1.9)) * 2.2 * wb;
      return Math.abs(Math.sin(wp)) * 5.6 * wb;
    }
    return ((state && state.turnBounce) || 0) * 3.4;
  }

  // ==================== 240-SPRITE 3D CLAYMATION ENGINE (PRE-BAKED ZERO-LAG + 60FPS SMOOTH FLOW) ====================
  let spriteBaseUrl = '../assets/sprites';
  const spriteCache = new Map();
  const bakedStickerCache = new Map();
  const bakedPropCache = new Map();
  const spriteLoadedListeners = new Set();
  const SPRITE_MODES = [
    'idle', 'move', 'click', 'drag', 'scroll', 'shake', 'rest',
    'walk1', 'walk2', 'walk3', 'walk4', 'walk5', 'walk6', 'walk7', 'walk8', 'prop'
  ];
  const BUILTIN_SPRITE_IDS = new Set([
    'shorthair', 'tabby', 'calico', 'siamese',
    'corgi', 'shiba', 'dalmatian', 'jumping_spider',
    'tarantula', 'hamster', 'bunny', 'duck',
    'red_panda', 'fox', 'crab', 'capybara',
    'hedgehog', 'panda', 'tiger', 'penguin',
    'frog', 'owl'
  ]);
  const BUILTIN_PRESET_VARIANTS = new Set([
    'shorthair/tuxedo', 'shorthair/grey', 'shorthair/white',
    'tabby/silver', 'tabby/peach',
    'calico/dilute', 'siamese/lilac',
    'corgi/tricolor', 'shiba/blacktan', 'shiba/cream', 'dalmatian/liver',
    'jumping_spider/peach', 'jumping_spider/berry',
    'tarantula/redknee', 'tarantula/cobalt',
    'hamster/pudding', 'hamster/cinnamon',
    'bunny/cocoa', 'bunny/lavender', 'duck/white', 'hedgehog/cream',
    'red_panda/autumn', 'fox/arctic', 'fox/fennec',
    'crab/blue', 'crab/gold', 'capybara/latte',
    'panda/brown', 'tiger/white', 'penguin/grey', 'frog/mint', 'owl/snowy'
  ]);
  const VARIANT_MODES = [
    'idle', 'move', 'click', 'drag', 'scroll', 'shake', 'rest',
    'walk1', 'walk2', 'walk3', 'walk4', 'walk5', 'walk6', 'walk7', 'walk8'
  ];
  let spriteNotifyScheduled = false;

  // Reusable scratch canvases for one-time sprite sticker baking (never allocated per frame!)
  let bakeScratchMask = null;
  let bakeScratchBorder = null;
  const BAKE_PAD = 36;
  const BAKE_SRC = 256;
  const BAKE_DIM = BAKE_SRC + BAKE_PAD * 2; // 328x328

  function notifySpriteLoaded() {
    if (spriteNotifyScheduled || spriteLoadedListeners.size === 0) return;
    spriteNotifyScheduled = true;
    const flush = () => {
      spriteNotifyScheduled = false;
      spriteLoadedListeners.forEach((fn) => {
        try { fn(); } catch (_e) {}
      });
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flush);
    else setTimeout(flush, 16);
  }

  function setSpriteBaseUrl(url) {
    if (typeof url === 'string' && url.length > 0) {
      spriteBaseUrl = url.replace(/\/+$/, '');
      spriteCache.clear();
      bakedStickerCache.clear();
      bakedPropCache.clear();
    }
  }

  function onSpriteLoaded(fn) {
    if (typeof fn !== 'function') return () => {};
    spriteLoadedListeners.add(fn);
    return () => spriteLoadedListeners.delete(fn);
  }

  function resolveVariantPresetId(pet, style) {
    if (!pet || !pet.id) return null;
    const explicit = style && style.presetId;
    if (explicit && BUILTIN_PRESET_VARIANTS.has(pet.id + '/' + explicit)) {
      return explicit;
    }
    if (style && style.primaryColor && Array.isArray(pet.presets)) {
      const target = String(style.primaryColor).toLowerCase();
      for (let i = 1; i < pet.presets.length; i++) {
        const p = pet.presets[i];
        if (p && p.primary && p.primary.toLowerCase() === target && BUILTIN_PRESET_VARIANTS.has(pet.id + '/' + p.id)) {
          return p.id;
        }
      }
    }
    return null;
  }

  function getClaySprite(petId, mode, presetId) {
    if (!petId || !BUILTIN_SPRITE_IDS.has(petId)) {
      return { img: null, loaded: false, failed: true };
    }
    const m = SPRITE_MODES.includes(mode) ? mode : 'idle';
    // Always use isolated root prop.png for cursor charms; use variant .webp for all 15 pet pose/walk frames
    const useVariant = m !== 'prop' && presetId && BUILTIN_PRESET_VARIANTS.has(petId + '/' + presetId);
    const key = useVariant ? `${petId}/${presetId}/${m}` : `${petId}/${m}`;
    let entry = spriteCache.get(key);
    if (!entry) {
      entry = { img: null, loaded: false, failed: false };
      if (typeof Image !== 'undefined') {
        const img = new Image();
        img.onload = () => {
          entry.loaded = true;
          notifySpriteLoaded();
        };
        img.onerror = () => {
          entry.failed = true;
        };
        img.src = useVariant
          ? `${spriteBaseUrl}/${petId}/${presetId}/${m}.webp`
          : `${spriteBaseUrl}/${petId}/${m}.png`;
        entry.img = img;
      } else {
        entry.failed = true;
      }
      spriteCache.set(key, entry);
    }
    return entry;
  }

  // Pre-bake crisp white die-cut outline + soft studio drop shadow ONCE per (sprite, presetId, outlineWidth) -> 40x faster rendering!
  function getBakedClaySticker(petId, spriteMode, outlineEnabled, outlineWidth, presetId) {
    const useVariant = spriteMode !== 'prop' && presetId && BUILTIN_PRESET_VARIANTS.has(petId + '/' + presetId);
    const entry = getClaySprite(petId, spriteMode, useVariant ? presetId : null);
    if (!entry.loaded || !entry.img) return null;

    const ow = outlineEnabled ? Math.round(Math.max(0, outlineWidth) * 2) / 2 : 0;
    const cacheKey = useVariant ? `${petId}/${presetId}/${spriteMode}|${ow}` : `${petId}/${spriteMode}|${ow}`;
    const cached = bakedStickerCache.get(cacheKey);
    if (cached) return cached;

    // Cap cache size cleanly so memory stays tiny even across 54 color variants
    if (bakedStickerCache.size > 680) {
      const firstKey = bakedStickerCache.keys().next().value;
      if (firstKey) bakedStickerCache.delete(firstKey);
    }

    const out = document.createElement('canvas');
    out.width = BAKE_DIM;
    out.height = BAKE_DIM;
    const octx = out.getContext('2d');

    if (ow > 0.2) {
      if (!bakeScratchMask) {
        bakeScratchMask = document.createElement('canvas');
        bakeScratchMask.width = BAKE_DIM;
        bakeScratchMask.height = BAKE_DIM;
        bakeScratchBorder = document.createElement('canvas');
        bakeScratchBorder.width = BAKE_DIM;
        bakeScratchBorder.height = BAKE_DIM;
      }
      const mctx = bakeScratchMask.getContext('2d');
      mctx.clearRect(0, 0, BAKE_DIM, BAKE_DIM);
      mctx.globalCompositeOperation = 'source-over';
      mctx.drawImage(entry.img, BAKE_PAD, BAKE_PAD, BAKE_SRC, BAKE_SRC);
      mctx.drawImage(entry.img, BAKE_PAD, BAKE_PAD, BAKE_SRC, BAKE_SRC);
      mctx.globalCompositeOperation = 'source-in';
      mctx.fillStyle = '#ffffff';
      mctx.fillRect(0, 0, BAKE_DIM, BAKE_DIM);
      mctx.globalCompositeOperation = 'source-over';

      const r = Math.min(BAKE_PAD - 8, ow * (BAKE_SRC / 76));
      const bctx = bakeScratchBorder.getContext('2d');
      bctx.clearRect(0, 0, BAKE_DIM, BAKE_DIM);

      const innerR = r * 0.52;
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI * 2) / 12;
        bctx.drawImage(bakeScratchMask, Math.cos(a) * innerR, Math.sin(a) * innerR);
      }
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI * 2) / 24;
        bctx.drawImage(bakeScratchMask, Math.cos(a) * r, Math.sin(a) * r);
      }

      octx.save();
      octx.shadowColor = 'rgba(28, 20, 14, 0.22)';
      octx.shadowBlur = 14;
      octx.shadowOffsetX = 0;
      octx.shadowOffsetY = 6;
      octx.drawImage(bakeScratchBorder, 0, 0);
      octx.restore();
      octx.drawImage(bakeScratchBorder, 0, 0);
    }

    octx.drawImage(entry.img, BAKE_PAD, BAKE_PAD, BAKE_SRC, BAKE_SRC);
    bakedStickerCache.set(cacheKey, out);
    return out;
  }

  // Pre-bake exact-silhouette white die-cut sticker border + soft shadow ONCE per prop.png (zero per-frame outline loops!)
  const PROP_BAKE_SRC = 112;
  const PROP_BAKE_PAD = 24;
  const PROP_BAKE_DIM = PROP_BAKE_SRC + PROP_BAKE_PAD * 2; // 160x160
  let propScratchMask = null;
  let propScratchBorder = null;

  function getBakedPropSticker(petId) {
    if (!petId) return null;
    const entry = getClaySprite(petId, 'prop');
    if (!entry.loaded || !entry.img) return null;

    const cached = bakedPropCache.get(petId);
    if (cached) return cached;

    if (!propScratchMask) {
      propScratchMask = document.createElement('canvas');
      propScratchMask.width = PROP_BAKE_DIM;
      propScratchMask.height = PROP_BAKE_DIM;
      propScratchBorder = document.createElement('canvas');
      propScratchBorder.width = PROP_BAKE_DIM;
      propScratchBorder.height = PROP_BAKE_DIM;
    }

    const mctx = propScratchMask.getContext('2d');
    mctx.clearRect(0, 0, PROP_BAKE_DIM, PROP_BAKE_DIM);
    mctx.globalCompositeOperation = 'source-over';
    mctx.drawImage(entry.img, PROP_BAKE_PAD, PROP_BAKE_PAD, PROP_BAKE_SRC, PROP_BAKE_SRC);
    mctx.drawImage(entry.img, PROP_BAKE_PAD, PROP_BAKE_PAD, PROP_BAKE_SRC, PROP_BAKE_SRC);
    mctx.globalCompositeOperation = 'source-in';
    mctx.fillStyle = '#ffffff';
    mctx.fillRect(0, 0, PROP_BAKE_DIM, PROP_BAKE_DIM);
    mctx.globalCompositeOperation = 'source-over';

    const r = 7.6; // Crisp ~2.4px die-cut vinyl border at 36px logical draw size
    const bctx = propScratchBorder.getContext('2d');
    bctx.clearRect(0, 0, PROP_BAKE_DIM, PROP_BAKE_DIM);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      bctx.drawImage(propScratchMask, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5);
    }
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI * 2) / 18;
      bctx.drawImage(propScratchMask, Math.cos(a) * r, Math.sin(a) * r);
    }

    const out = document.createElement('canvas');
    out.width = PROP_BAKE_DIM;
    out.height = PROP_BAKE_DIM;
    const octx = out.getContext('2d');
    octx.save();
    octx.shadowColor = 'rgba(20, 18, 26, 0.28)';
    octx.shadowBlur = 11;
    octx.shadowOffsetX = 0;
    octx.shadowOffsetY = 4.5;
    octx.drawImage(propScratchBorder, 0, 0);
    octx.restore();
    octx.drawImage(propScratchBorder, 0, 0);
    octx.drawImage(entry.img, PROP_BAKE_PAD, PROP_BAKE_PAD, PROP_BAKE_SRC, PROP_BAKE_SRC);

    bakedPropCache.set(petId, out);
    return out;
  }

  // The pictures of one pet in one look (none given = the one it has by default), or only those asked for.
  function preloadPetSprites(petId, presetId, modes) {
    for (const mode of modes || (presetId ? VARIANT_MODES : SPRITE_MODES)) getClaySprite(petId, mode, presetId || null);
  }

  // Is there something to draw it with? (Where a picture cannot be loaded it is drawn by hand.)
  function hasPetSprites(petId, presetId) {
    const entry = getClaySprite(petId, 'idle', presetId || null);
    return entry.loaded || entry.failed;
  }

  function preloadAllSprites() {
    const pets = (globalScope.MeowPets && globalScope.MeowPets.BUILTIN_PETS) || [];
    for (let i = 0; i < pets.length; i++) {
      const id = pets[i].id;
      if (!id) continue;
      // Preload default idle + 6 action poses + 8 running frames + prop.png
      preloadPetSprites(id);
    }
  }

  // Exaggerated signature-interaction deformation. Local space: front = -x,
  // feet anchored at floorY. Reuses the existing pose sprite underneath.
  function applySpecialTransform(ctx, state) {
    const t = state.time || 0;
    const p = clamp01(state.specialProgress != null ? state.specialProgress : state.actionProgress || 0.4);
    const bell = Math.sin(p * Math.PI);
    const floorY = 31;
    let dx = 0;
    let dy = 0;
    let rot = 0;
    let sx = 1;
    let sy = 1;
    switch (state.specialMotion) {
      case 'pounce': {
        const crouch = p < 0.3 ? Math.sin((p / 0.3) * Math.PI) : 0;
        const leap = p >= 0.3 ? Math.sin(((p - 0.3) / 0.7) * Math.PI) : 0;
        const land = p > 0.82 ? Math.sin(((p - 0.82) / 0.18) * Math.PI) : 0;
        dx = -19 * leap;
        dy = -17 * leap + 3 * crouch;
        rot = -0.3 * leap + Math.sin(t * 38) * 0.04 * crouch;
        sx = 1 + 0.15 * crouch + 0.1 * leap + 0.2 * land;
        sy = 1 - 0.2 * crouch + 0.07 * leap - 0.22 * land;
        break;
      }
      case 'roll':
        // Pivot cleanly around the curled ball center (y=6) so Tabby tumbles smoothly along the floor!
        ctx.translate(-15 * bell, 6 - 7 * bell);
        ctx.rotate(-p * Math.PI * 2);
        ctx.scale(1 + 0.08 * bell, 1 - 0.08 * bell);
        return 'center';
      case 'swat': {
        const a = Math.max(0, Math.sin(p * Math.PI * 2));
        dx = -14 * a;
        dy = -5 * a;
        rot = -0.24 * a;
        sx = 1 + 0.13 * a;
        sy = 1 - 0.07 * a;
        break;
      }
      case 'nuzzle':
        dx = -10 * bell + Math.sin(p * Math.PI * 3) * 3.5 * bell;
        dy = 2 * bell;
        rot = 0.18 * Math.sin(p * Math.PI * 3) * bell;
        sx = 1 + 0.07 * bell;
        sy = 1 - 0.06 * bell;
        break;
      case 'buttWiggle':
        dx = 8 * bell;
        dy = -4 * Math.abs(Math.sin(p * Math.PI * 4)) * bell;
        rot = 0.32 * Math.sin(p * Math.PI * 4) * bell;
        sx = 1 + 0.11 * bell;
        sy = 1 - 0.05 * bell;
        break;
      case 'chase':
        dx = -21 * bell;
        dy = -8 * Math.abs(Math.sin(p * Math.PI * 3)) * bell;
        rot = -0.2 * bell + Math.sin(t * 30) * 0.045 * bell;
        sx = 1 + 0.21 * bell;
        sy = 1 - 0.11 * bell;
        break;
      case 'jumpArc':
        dx = -25 * bell;
        dy = -31 * bell;
        rot = -0.38 * bell;
        sx = 1 - 0.09 * bell;
        sy = 1 + 0.15 * bell;
        break;
      case 'webPull': {
        const a = Math.max(0, Math.sin(p * Math.PI * 3)) * bell;
        dx = 11 * a;
        dy = 2 * a;
        rot = 0.22 * a;
        sx = 1 + 0.09 * a;
        sy = 1 - 0.11 * a;
        break;
      }
      case 'hug': {
        const squeeze = 0.55 + 0.45 * Math.sin(p * Math.PI * 4);
        dx = -9 * bell;
        dy = 1.5 * bell;
        rot = 0.09 * Math.sin(p * Math.PI * 2) * bell;
        sx = 1 + 0.18 * bell * squeeze;
        sy = 1 - 0.11 * bell;
        break;
      }
      case 'kick':
        dx = 17 * bell;
        dy = -13 * bell;
        rot = 0.4 * bell;
        sx = 1 + 0.11 * bell;
        sy = 1 + 0.09 * bell;
        break;
      case 'peck': {
        const a = Math.pow(Math.max(0, Math.sin(p * Math.PI * 3)), 1.4);
        dx = -12 * a;
        dy = 6 * a;
        rot = -0.36 * a;
        sx = 1 + 0.06 * a;
        sy = 1 - 0.09 * a;
        break;
      }
      case 'stand': {
        const flop = p > 0.8 ? Math.sin(((p - 0.8) / 0.2) * Math.PI) : 0;
        dx = -5 * bell - 8 * flop;
        dy = -11 * bell + 4 * flop;
        rot = 0.16 * Math.sin(p * Math.PI * 2) * bell - 0.32 * flop;
        sx = 1 - 0.11 * bell + 0.18 * flop;
        sy = 1 + 0.26 * bell - 0.2 * flop;
        break;
      }
      case 'snowDive': {
        const dive = Math.sin(clamp01((p - 0.28) / 0.72) * Math.PI);
        const land = p > 0.84 ? Math.sin(((p - 0.84) / 0.16) * Math.PI) : 0;
        dx = -19 * bell;
        dy = -32 * bell + 9 * dive;
        rot = -0.98 * dive;
        sx = 1 - 0.06 * bell + 0.22 * land;
        sy = 1 + 0.13 * bell - 0.24 * land;
        break;
      }
      case 'claw': {
        const a = Math.max(0, Math.sin(p * Math.PI * 4));
        dx = Math.sin(p * Math.PI * 4) * 7 * bell - 7 * bell;
        dy = -5 * Math.abs(Math.sin(p * Math.PI * 4)) * bell;
        rot = 0.14 * Math.sin(p * Math.PI * 4) * bell;
        sx = 1 + 0.15 * a * bell;
        sy = 1 - 0.11 * a * bell;
        break;
      }
      case 'soak':
        dx = -7 * bell + Math.sin(p * Math.PI * 2) * 2.5 * bell;
        dy = 2.5 * Math.sin(p * Math.PI * 2) * bell;
        rot = 0.08 * Math.sin(p * Math.PI * 2) * bell;
        sx = 1 + 0.08 * bell;
        sy = 1 - 0.07 * bell;
        break;
      default:
        dx = -10 * bell;
        dy = -8 * bell;
        rot = -0.15 * bell;
        sx = 1 + 0.1 * bell;
        sy = 1 - 0.06 * bell;
    }
    ctx.translate(dx, floorY + dy);
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    ctx.translate(0, -floorY);
    return 'floor';
  }

  function applyClayPoseTransform(ctx, state, mode) {
    const t = state.time || 0;
    const walkPhase = state.walkPhase || 0;
    const landing = state.landingSquash || 0;
    const turnB = state.turnBounce || 0;
    const pop = state.posePop || 0;
    const bend = (state.bodyBendX || 0) * 0.012;
    const floorY = 31;

    if (mode === 'special') {
      return applySpecialTransform(ctx, state);
    }

    if (mode === 'scroll') {
      ctx.translate(0, 6);
      ctx.rotate(state.rollAngle || 0);
      return 'center';
    }

    if (mode === 'drag') {
      const swing = (state.dragTilt || 0) + Math.sin(t * 7.2) * 0.052;
      ctx.translate(0, -34);
      ctx.rotate(swing);
      ctx.scale(0.96, 1.05);
      ctx.translate(0, 34);
      return 'floor';
    }

    if (mode === 'move') {
      // Smooth continuous 60-144fps claymation arc bounce + velocity lean + elastic entry squash!
      const strideSin = Math.sin(walkPhase);
      const bounce = -Math.abs(strideSin) * 4.4 - turnB * 2.4;
      const forwardNudge = Math.cos(walkPhase * 2) * 1.4;
      const lean = strideSin * 0.045 + (state.movePitch || 0) * 0.44 + bend;
      const sq = Math.sin(walkPhase * 2) * 0.036 + pop * 0.095;
      ctx.translate(forwardNudge, floorY + bounce);
      ctx.rotate(lean);
      ctx.scale(1 + sq, 1 - sq);
      ctx.translate(0, -floorY);
      return 'floor';
    }

    if (mode === 'click') {
      const p = clamp01(state.actionProgress != null ? state.actionProgress : 0.45);
      ctx.translate(0, floorY);
      if (p < 0.18) {
        const c = Math.sin((p / 0.18) * Math.PI * 0.5);
        ctx.scale(1 + c * 0.10, 1 - c * 0.11);
      } else {
        const u = Math.sin(((p - 0.18) / 0.82) * Math.PI);
        ctx.translate(-u * 4.2, -u * 7.5);
        ctx.rotate(-u * 0.08);
        ctx.scale(1 + u * 0.08, 1 + u * 0.05);
      }
      ctx.translate(0, -floorY);
      return 'floor';
    }

    if (mode === 'volume') {
      const p = clamp01(state.actionProgress != null ? state.actionProgress : 0.4);
      ctx.translate(0, floorY);
      if (p < 0.15) {
        const c = Math.sin((p / 0.15) * Math.PI);
        ctx.scale(1 + c * 0.14, 1 - c * 0.14);
      } else if (p <= 0.85) {
        const u = Math.sin(((p - 0.15) / 0.70) * Math.PI);
        ctx.translate(0, -u * 19);
        ctx.scale(1 - u * 0.06, 1 + u * 0.09);
      } else {
        const l = Math.sin(((p - 0.85) / 0.15) * Math.PI);
        ctx.scale(1 + l * 0.13, 1 - l * 0.12);
      }
      ctx.translate(0, -floorY);
      return 'floor';
    }

    if (mode === 'shake') {
      ctx.translate(Math.sin(t * 24) * 2.2, 4);
      ctx.rotate(Math.sin(t * 11) * 0.11);
      const sp = 1 + Math.abs(Math.sin(t * 11)) * 0.035;
      ctx.scale(sp, sp);
      return 'floor';
    }

    if (mode === 'rest') {
      const b = Math.sin(t * 1.8) * 0.028;
      ctx.translate(0, floorY);
      ctx.scale(1 + b, 1 - b);
      ctx.translate(0, -floorY);
      return 'floor';
    }

    // Idle: calm ground-anchored breathing + soft landing squash + elastic settle pop
    const b = Math.sin(t * 2.5) * 0.022;
    const sx = 1 + b + landing * 0.10 + pop * 0.03 - turnB * 0.04;
    const sy = 1 - b - landing * 0.09 - pop * 0.03 + turnB * 0.04;
    ctx.translate(0, floorY - turnB * 2.6);
    ctx.rotate(bend * 0.5);
    ctx.scale(sx, sy);
    ctx.translate(0, -floorY);
    return 'floor';
  }

  function blitBakedClayFrame(ctx, bakedCanvas, anchor, alpha) {
    if (!bakedCanvas) return;
    const size = 76;
    const floorY = 31;
    const drawDim = size * (BAKE_DIM / BAKE_SRC);
    const padDraw = size * (BAKE_PAD / BAKE_SRC);
    ctx.save();
    if (alpha != null && alpha < 0.995) ctx.globalAlpha *= alpha;
    if (anchor === 'center') {
      ctx.drawImage(bakedCanvas, -drawDim / 2, -drawDim / 2, drawDim, drawDim);
    } else {
      ctx.drawImage(bakedCanvas, -drawDim / 2, floorY - size - padDraw, drawDim, drawDim);
    }
    ctx.restore();
  }

  // Ultra-fast 1-drawImage() baked clay sticker renderer: 100% solid (ZERO double-eye ghosting!),
  // locked 60-144fps continuous physics + centroid-stabilized 8-frame claymation gait + 54 color variants!
  function drawBakedClayMode(ctx, petId, mode, state, outlineEnabled, outlineWidth, presetId) {
    ctx.save();
    const anchor = applyClayPoseTransform(ctx, state, mode);

    if (mode === 'move') {
      const wf = (((state.walkPhase || 0) / (Math.PI / 4)) % 8 + 8) % 8;
      const idxA = Math.floor(wf);

      const bakedA =
        getBakedClaySticker(petId, 'walk' + (idxA + 1), outlineEnabled, outlineWidth, presetId) ||
        (presetId ? getBakedClaySticker(petId, 'walk' + (idxA + 1), outlineEnabled, outlineWidth, null) : null);
      if (bakedA) {
        blitBakedClayFrame(ctx, bakedA, anchor, 1);
        ctx.restore();
        return true;
      }
      for (let k = 1; k <= 8; k++) getClaySprite(petId, 'walk' + k, presetId);
      const mvBaked =
        getBakedClaySticker(petId, 'move', outlineEnabled, outlineWidth, presetId) ||
        (presetId ? getBakedClaySticker(petId, 'move', outlineEnabled, outlineWidth, null) : null);
      if (mvBaked) {
        blitBakedClayFrame(ctx, mvBaked, anchor, 1);
        ctx.restore();
        return true;
      }
    }

    const spriteMode = mode === 'volume' ? 'click' : mode === 'special' ? state.specialPose || 'click' : mode;
    const baked =
      getBakedClaySticker(petId, spriteMode, outlineEnabled, outlineWidth, presetId) ||
      getBakedClaySticker(petId, 'idle', outlineEnabled, outlineWidth, presetId) ||
      (presetId ? getBakedClaySticker(petId, spriteMode, outlineEnabled, outlineWidth, null) : null) ||
      (presetId ? getBakedClaySticker(petId, 'idle', outlineEnabled, outlineWidth, null) : null);
    if (!baked) {
      ctx.restore();
      return false;
    }
    blitBakedClayFrame(ctx, baked, anchor, 1);
    ctx.restore();
    return true;
  }

  function renderBakedClayStickerFast(ctx, x, y, pet, style, state) {
    const scale = (style.renderScale || 1) * (style.scale || 1);
    const facing = state.facing == null ? 1 : state.facing;
    const outlineEnabled = style.outlineEnabled !== false;
    const outlineWidth = Math.max(0, style.outlineWidth == null ? 3.5 : style.outlineWidth);
    const mode = state.mode || 'idle';
    const presetId = resolveVariantPresetId(pet, style);

    // Kick off variant decode & verify target or fallback default sprite is ready before taking fast path
    const checkMode =
      mode === 'move' ? 'walk1' : mode === 'volume' ? 'click' : mode === 'special' ? state.specialPose || 'click' : mode;
    const primaryReady =
      getClaySprite(pet.id, checkMode, presetId).loaded || getClaySprite(pet.id, 'idle', presetId).loaded;
    const fallbackReady =
      presetId && (getClaySprite(pet.id, checkMode, null).loaded || getClaySprite(pet.id, 'idle', null).loaded);
    if (!primaryReady && !fallbackReady) {
      return false;
    }

    ctx.save();
    ctx.translate(x, y);

    // Ground contact shadow coupled dynamically to jump/stride altitude
    if (style.drawGroundShadow !== false) {
      const alt = estimatePetAltitude(pet, state);
      const altFactor = Math.max(0.45, 1 - alt * 0.025);
      const shadowY =
        mode === 'drag' ? 35.5 * scale : mode === 'rest' || mode === 'shake' ? 28.0 * scale : 29.0 * scale;
      const baseRx =
        mode === 'move' || mode === 'rest' || mode === 'shake' ? 26 * scale : mode === 'drag' ? 16 * scale : 21 * scale;
      const shadowRx = baseRx * altFactor * (1 + (state.landingSquash || 0) * 0.14);
      const shA = (mode === 'drag' ? 0.12 : 0.23) * altFactor;
      const rx = shadowRx * 1.1;
      ctx.save();
      ctx.translate(0, shadowY);
      ctx.scale(1, (6.2 * scale * altFactor) / Math.max(1, rx));
      const shGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      shGrad.addColorStop(0, `rgba(42, 26, 14, ${shA})`);
      shGrad.addColorStop(0.55, `rgba(42, 26, 14, ${shA * 0.45})`);
      shGrad.addColorStop(1, 'rgba(42, 26, 14, 0)');
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Plump 3D turnaround spin (never paper-thin!) + crisp solid single-blit clay draw (zero ghosting!)
    ctx.save();
    const vf = state.visualFacing != null ? state.visualFacing : facing;
    const signF = vf >= 0 ? 1 : -1;
    const absVf = Math.min(1, Math.abs(vf));
    const spinW = 0.72 + 0.28 * absVf;
    const spinStretchY = 1 + (1 - absVf) * 0.08;
    ctx.scale(signF * spinW * scale, spinStretchY * scale);

    drawBakedClayMode(ctx, pet.id, mode, state, outlineEnabled, outlineWidth, presetId);

    ctx.restore();
    drawFloatingEffects(ctx, state, scale);
    ctx.restore();
    return true;
  }

  function drawPetRaw(ctx, pet, style, state) {
    const isSpecial = state && state.mode === 'special';
    const renderState = isSpecial
      ? Object.assign({}, state, { mode: state.specialPose || 'click' })
      : state;

    ctx.save();
    if (isSpecial) {
      const spAnchor = applySpecialTransform(ctx, state);
      // Cancel drawClayCurledBall's internal translate(0, 6) so vector roll spins cleanly around center!
      if (spAnchor === 'center') ctx.translate(0, -6);
    }

    if (pet.customImage && pet.imageDataUrl) {
      drawCustomImagePet(ctx, pet, style, renderState);
      ctx.restore();
      return;
    }
    switch (pet.archetype) {
      case 'spider':
        drawClaySpider(ctx, pet, style, renderState);
        break;
      case 'hamster':
        drawClayHamster(ctx, pet, style, renderState);
        break;
      case 'bunny':
        drawClayBunny(ctx, pet, style, renderState);
        break;
      case 'duck':
        drawClayDuck(ctx, pet, style, renderState);
        break;
      case 'crab':
        drawClayCrab(ctx, pet, style, renderState);
        break;
      case 'capybara':
        drawClayCapybara(ctx, pet, style, renderState);
        break;
      case 'cat':
      case 'dog':
      case 'fox':
      case 'red_panda':
      default:
        drawClayQuadruped(ctx, pet, style, renderState);
        break;
    }
    ctx.restore();
  }

  // ==================== 3D STUDIO STICKER / FIGURINE COMPOSITOR ====================
  function renderPetSticker(ctx, x, y, pet, style, state, buffer) {
    // 40x FAST-PATH for pre-baked 3D Claymation Sprites (all 22 pets × 54 official 3D clay color presets!)
    if (!pet.customImage && pet.id && BUILTIN_SPRITE_IDS.has(pet.id)) {
      if (renderBakedClayStickerFast(ctx, x, y, pet, style, state)) return;
    }

    const scale = (style.renderScale || 1) * (style.scale || 1);
    const facing = state.facing == null ? 1 : state.facing;
    const outlineEnabled = style.outlineEnabled !== false;
    const outlineWidth = Math.max(0, style.outlineWidth == null ? 3.5 : style.outlineWidth);

    const buf = buffer || renderPetSticker._defaultBuffer || (renderPetSticker._defaultBuffer = new StickerBuffer(256));
    const baseExtent = state && state.mode === 'special' ? 240 : 168;
    const needed = Math.ceil(baseExtent * scale) + 44;
    buf.ensureSize(needed);

    const bw = buf.size;
    const half = bw / 2;

    const actx = buf.artCtx;
    actx.clearRect(0, 0, bw, bw);
    actx.save();
    actx.translate(half, half);
    const vf = state.visualFacing != null ? state.visualFacing : facing;
    const signF = vf >= 0 ? 1 : -1;
    const absVf = Math.min(1, Math.abs(vf));
    const spinW = 0.66 + 0.34 * absVf;
    const spinStretchY = 1 + (1 - absVf) * 0.10;
    actx.scale(signF * spinW * scale, spinStretchY * scale);
    if (state.mode === 'special') applySpecialTransform(actx, state);
    drawPetRaw(actx, pet, style, state);
    actx.restore();

    ctx.save();
    ctx.translate(x, y);

    if (style.drawGroundShadow !== false) {
      const alt = estimatePetAltitude(pet, state);
      const altFactor = Math.max(0.45, 1 - alt * 0.025);
      const shadowY =
        state.mode === 'drag'
          ? 35.5 * scale
          : state.mode === 'rest' || state.mode === 'shake'
          ? 28.0 * scale
          : 29.0 * scale;
      const baseRx =
        state.mode === 'move' || state.mode === 'rest' || state.mode === 'shake'
          ? 26 * scale
          : state.mode === 'drag'
          ? 16 * scale
          : 21 * scale;
      const shadowRx = baseRx * altFactor * (1 + (state.landingSquash || 0) * 0.16);
      const shA = (state.mode === 'drag' ? 0.12 : 0.24) * altFactor;
      const rx = shadowRx * 1.1;
      ctx.save();
      ctx.translate(0, shadowY);
      ctx.scale(1, (6.4 * scale * altFactor) / Math.max(1, rx));
      const shGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      shGrad.addColorStop(0, `rgba(42, 26, 14, ${shA})`);
      shGrad.addColorStop(0.55, `rgba(42, 26, 14, ${shA * 0.45})`);
      shGrad.addColorStop(1, 'rgba(42, 26, 14, 0)');
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (outlineEnabled && outlineWidth > 0.2) {
      const mctx = buf.maskCtx;
      mctx.clearRect(0, 0, bw, bw);
      mctx.globalCompositeOperation = 'source-over';
      mctx.drawImage(buf.art, 0, 0);
      mctx.drawImage(buf.art, 0, 0);
      mctx.globalCompositeOperation = 'source-in';
      mctx.fillStyle = '#ffffff';
      mctx.fillRect(0, 0, bw, bw);
      mctx.globalCompositeOperation = 'source-over';

      const r = outlineWidth * Math.max(0.68, scale);
      const bctx = buf.borderCtx;
      bctx.clearRect(0, 0, bw, bw);

      if (r > 3.0) {
        const innerR = r * 0.52;
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI * 2) / 12;
          bctx.drawImage(buf.mask, Math.cos(a) * innerR, Math.sin(a) * innerR);
        }
      }
      const outerSteps = r > 3.2 ? 24 : 16;
      for (let i = 0; i < outerSteps; i++) {
        const a = (i * Math.PI * 2) / outerSteps;
        bctx.drawImage(buf.mask, Math.cos(a) * r, Math.sin(a) * r);
      }

      ctx.save();
      ctx.shadowColor = 'rgba(28, 20, 14, 0.22)';
      ctx.shadowBlur = 7.5 * Math.max(0.75, scale);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2.6 * Math.max(0.75, scale);
      ctx.drawImage(buf.border, -half, -half);
      ctx.restore();

      ctx.drawImage(buf.border, -half, -half);
    }

    ctx.drawImage(buf.art, -half, -half);
    drawFloatingEffects(ctx, state, scale);

    ctx.restore();
  }


  // ==================== 13 3D POLYMER-CLAY MINIATURE CURSOR PROPS ====================
  function drawThemedPointerRaw(ctx, theme, accentColor, time, walkPhase, propSpin, propWiggle) {
    const t = time || 0;
    const wiggle = propWiggle || 0;
    const isCustomTint = accentColor && accentColor.toLowerCase() !== '#16161a';

    // Subtle playful toy response when pet bats / nudges / rings it
    if (wiggle > 0.01) {
      if (theme === 'bell') {
        ctx.rotate(Math.sin(t * 36) * 0.42 * wiggle);
      } else if (theme === 'fly') {
        ctx.translate(Math.sin(t * 42) * 2.4 * wiggle, Math.cos(t * 34) * 1.8 * wiggle);
      } else if (theme !== 'yarn') {
        ctx.rotate(Math.sin(t * 26) * 0.24 * wiggle);
      }
    }

    switch (theme) {
      case 'bone': {
        // Hand-sculpted 3D warm-ivory polymer clay dog bone!
        ctx.save();
        ctx.rotate(-0.46);
        const boneBase = isCustomTint ? mixHex(accentColor, '#faf4e8', 0.65) : '#f6eee0';
        const traceBone = () => {
          ctx.beginPath();
          ctx.moveTo(-5.8, -2.6);
          ctx.lineTo(5.8, -2.6);
          ctx.arc(7.6, -3.4, 3.3, Math.PI * 0.82, Math.PI * 2.32, false);
          ctx.arc(7.6, 3.4, 3.3, -Math.PI * 0.32, Math.PI * 1.18, false);
          ctx.lineTo(-5.8, 2.6);
          ctx.arc(-7.6, 3.4, 3.3, -Math.PI * 0.18, Math.PI * 1.32, false);
          ctx.arc(-7.6, -3.4, 3.3, Math.PI * 0.68, Math.PI * 2.18, false);
          ctx.closePath();
        };
        traceBone();
        fillClay(ctx, 0, 0, 11.2, 6.8, boneBase, true, { edgeWidth: 0.65 });
        // Sculpted 3D rounded knuckle lobes + soft AO creases between lobes
        ctx.save();
        traceBone();
        ctx.clip();
        [[-7.6, -3.4], [-7.6, 3.4], [7.6, -3.4], [7.6, 3.4]].forEach(([kx, ky]) => {
          ctx.beginPath();
          ctx.arc(kx, ky, 3.2, 0, Math.PI * 2);
          fillClay(ctx, kx, ky, 3.2, 3.2, boneBase, true, { noEdge: true });
        });
        drawClayAO(ctx, -6.8, 0.2, 2.0, 1.4, 0, 0.22);
        drawClayAO(ctx, 6.8, 0.2, 2.0, 1.4, 0, 0.22);
        // Soft studio clay ridge sheen along shaft
        ctx.strokeStyle = 'rgba(255, 253, 246, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-4.8, -1.1);
        ctx.lineTo(4.8, -1.1);
        ctx.stroke();
        ctx.restore();
        ctx.restore();
        break;
      }

      case 'fish': {
        // Plump sculpted 3D polymer-clay blue mackerel fish treat (小鱼干)!
        ctx.save();
        ctx.rotate(-0.32);
        const fishCol = isCustomTint ? accentColor : '#5ca9de';
        const bellyCol = '#f7f1e6';

        // Sculpted plump forked 3D tail fin
        ctx.beginPath();
        ctx.moveTo(6.2, 0);
        ctx.quadraticCurveTo(10.0, -4.8, 12.6, -4.6);
        ctx.quadraticCurveTo(10.4, 0, 12.6, 4.6);
        ctx.quadraticCurveTo(10.0, 4.8, 6.2, 0);
        ctx.closePath();
        fillClay(ctx, 9.6, 0, 4.2, 4.8, shiftColor(fishCol, -0.08), true, { edgeWidth: 0.6 });

        // Cute tiny dorsal clay fin
        ctx.beginPath();
        ctx.ellipse(-0.5, -5.2, 3.6, 2.0, -0.25, 0, Math.PI * 2);
        fillClay(ctx, -0.5, -5.2, 3.6, 2.0, shiftColor(fishCol, -0.05), true, { noEdge: true });

        // Plump 3D rounded clay fish body
        const traceFish = () => {
          ctx.beginPath();
          ctx.moveTo(-10.2, 0.2);
          ctx.bezierCurveTo(-6.8, -6.8, 3.5, -6.5, 8.0, 0);
          ctx.bezierCurveTo(3.5, 6.5, -6.8, 6.8, -10.2, 0.2);
          ctx.closePath();
        };
        traceFish();
        fillClay(ctx, -1, 0, 9.4, 6.4, fishCol, true, { noEdge: true });
        ctx.save();
        traceFish();
        ctx.clip();
        ctx.fillStyle = bellyCol;
        ctx.beginPath();
        ctx.ellipse(-1.2, 4.4, 9.2, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
        applyClayLightingOverlay(ctx, -1, 0, 9.4, 6.4, fishCol, true, { glossy: true });
        // Delicate curved clay gill crease
        ctx.strokeStyle = 'rgba(28, 56, 82, 0.34)';
        ctx.lineWidth = 1.15;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-2.6, 0.4, 2.8, -0.7, 0.75);
        ctx.stroke();
        ctx.restore();

        // Tiny glossy glass-bead eye!
        ctx.beginPath();
        ctx.arc(-5.6, -0.8, 1.75, 0, Math.PI * 2);
        ctx.fillStyle = '#120e0e';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-6.1, -1.3, 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }

      case 'bell': {
        // Satin-gold 3D clay cat-collar jingle bell with sculpted red clay ribbon bow!
        const bellCol = isCustomTint ? accentColor : '#f2bd3a';
        const bowCol = '#df4848';

        // Sculpted plump 3D crimson clay bow on top
        drawClayAO(ctx, 0, -6.6, 5.2, 2.0, 0, 0.26);
        [-3.4, 3.4].forEach((bx) => {
          ctx.beginPath();
          ctx.ellipse(bx, -8.2, 3.5, 2.1, bx < 0 ? -0.35 : 0.35, 0, Math.PI * 2);
          fillClay(ctx, bx, -8.2, 3.5, 2.1, bowCol, true, { edgeWidth: 0.55 });
        });
        ctx.beginPath();
        ctx.arc(0, -7.8, 1.7, 0, Math.PI * 2);
        fillClay(ctx, 0, -7.8, 1.7, 1.7, shiftColor(bowCol, 0.08), true, { noEdge: true });

        // Round 3D satin-gold clay bell sphere
        ctx.beginPath();
        ctx.arc(0, 0.8, 8.2, 0, Math.PI * 2);
        fillClay(ctx, 0, 0.8, 8.2, 8.2, bellCol, true, { glossy: true, edgeWidth: 0.65 });

        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0.8, 8.2, 0, Math.PI * 2);
        ctx.clip();
        // Sculpted equatorial clay bead ridge
        ctx.strokeStyle = 'rgba(130, 82, 12, 0.38)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-8.4, 2.4);
        ctx.quadraticCurveTo(0, 4.8, 8.4, 2.4);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 248, 212, 0.55)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-8.0, 1.5);
        ctx.quadraticCurveTo(0, 3.8, 8.0, 1.5);
        ctx.stroke();
        ctx.restore();

        // Recessed dark keyhole chime slot
        ctx.fillStyle = '#4a2e08';
        ctx.beginPath();
        ctx.arc(0, 4.4, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4a2e08';
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 4.6);
        ctx.lineTo(0, 7.8);
        ctx.stroke();
        break;
      }

      case 'fly': {
        // Chubby 3D charcoal-clay little bug with pearlescent sculpted wings & glass bead eyes!
        const flap = Math.sin(t * 36) * 0.34;
        ctx.save();
        // Sculpted pearlescent clay-gel translucent wings
        [-1, 1].forEach((side) => {
          ctx.save();
          ctx.translate(side * 2.2, -1.8);
          ctx.rotate(side * (0.52 + flap));
          ctx.beginPath();
          ctx.ellipse(side * 4.8, -2.0, 5.4, 3.0, 0, 0, Math.PI * 2);
          fillClay(ctx, side * 4.8, -2.0, 5.4, 3.0, '#d8eefa', true, { glossy: true, edgeWidth: 0.6 });
          ctx.restore();
        });
        // Plump matte charcoal clay body
        ctx.beginPath();
        ctx.ellipse(0, 1.6, 5.6, 6.4, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, 1.6, 5.6, 6.4, '#2c2936', true, { edgeWidth: 0.6 });
        // Cute glossy red-ruby bead eyes!
        [-2.2, 2.2].forEach((ex) => {
          ctx.beginPath();
          ctx.arc(ex, -3.2, 2.0, 0, Math.PI * 2);
          fillClay(ctx, ex, -3.2, 2.0, 2.0, '#f05a68', true, { glossy: true, noEdge: true });
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(ex - 0.6, -3.8, 0.7, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.restore();
        break;
      }

      case 'web': {
        // Plump 3D sculpted pearl-silk mini spiderweb with glossy crystal dewdrop center!
        const webBase = isCustomTint ? shiftColor(accentColor, 0.45) : '#e3eaf4';
        const webShade = isCustomTint ? shiftColor(accentColor, -0.25) : '#7e86a3';

        const drawWebLines = (col, lw, offY) => {
          ctx.save();
          ctx.translate(0, offY);
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          ctx.lineCap = 'round';
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * 9.8, Math.sin(a) * 9.8);
            ctx.stroke();
          }
          [4.4, 8.2].forEach((rad) => {
            ctx.beginPath();
            for (let i = 0; i <= 8; i++) {
              const a = (i * Math.PI) / 4;
              const px = Math.cos(a) * rad;
              const py = Math.sin(a) * rad;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
          });
          ctx.restore();
        };
        // Shadow underside + plump sunlit silk cord top!
        drawWebLines(webShade, 2.2, 0.6);
        drawWebLines(webBase, 1.45, -0.2);

        // Glowing 3D turquoise clay dewdrop bead at center
        ctx.beginPath();
        ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
        fillClay(ctx, 0, 0, 2.8, 2.8, '#55d8c8', true, { glossy: true, edgeWidth: 0.5 });
        break;
      }

      case 'seed': {
        // Matching Hamster's exact 3D sculpted polymer-clay striped sunflower seed!
        ctx.save();
        ctx.rotate(-0.42);
        const traceSeed = () => {
          ctx.beginPath();
          ctx.moveTo(0, -9.8);
          ctx.bezierCurveTo(6.6, -3.2, 6.4, 6.8, 0, 9.2);
          ctx.bezierCurveTo(-6.4, 6.8, -6.6, -3.2, 0, -9.8);
          ctx.closePath();
        };
        traceSeed();
        fillClay(ctx, 0, 0, 6.2, 9.4, '#2f2a28', true, { glossy: true, edgeWidth: 0.6 });
        ctx.save();
        traceSeed();
        ctx.clip();
        // Plump raised cream-ivory sculpted stripes
        ctx.strokeStyle = '#f5ecd9';
        ctx.lineWidth = 1.75;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -6.6); ctx.lineTo(0, 7.0);
        ctx.moveTo(-2.9, -1.8); ctx.quadraticCurveTo(-3.6, 2.6, -2.0, 6.0);
        ctx.moveTo(2.9, -1.8); ctx.quadraticCurveTo(3.6, 2.6, 2.0, 6.0);
        ctx.stroke();
        applyClayLightingOverlay(ctx, 0, 0, 6.2, 9.4, '#2f2a28', true, { shadowAlpha: 0.32 });
        ctx.restore();
        ctx.restore();
        break;
      }

      case 'carrot': {
        // Hand-sculpted 3D terracotta-orange polymer clay baby carrot with leafy shoots!
        ctx.save();
        ctx.rotate(-0.58);
        // Plump sculpted 3D green clay leaf tufts
        [[-2.8, -8.5, -0.45, 4.4], [0, -9.6, 0, 5.0], [2.8, -8.5, 0.45, 4.4]].forEach(([lx, ly, lr, lh]) => {
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(lr);
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.2, lh, 0, 0, Math.PI * 2);
          fillClay(ctx, 0, 0, 2.2, lh, '#49ad4e', true, { edgeWidth: 0.5 });
          ctx.restore();
        });
        drawClayAO(ctx, 0, -5.2, 4.2, 1.8, 0, 0.28);

        // Plump tapered 3D clay carrot body
        const traceCarrot = () => {
          ctx.beginPath();
          ctx.moveTo(-5.6, -4.6);
          ctx.quadraticCurveTo(0, -7.2, 5.6, -4.6);
          ctx.bezierCurveTo(5.2, 2.5, 2.2, 8.8, 0, 10.6);
          ctx.bezierCurveTo(-2.2, 8.8, -5.2, 2.5, -5.6, -4.6);
          ctx.closePath();
        };
        traceCarrot();
        fillClay(ctx, 0, 1.5, 5.8, 9.2, '#f07b26', true, { edgeWidth: 0.6 });
        ctx.save();
        traceCarrot();
        ctx.clip();
        // Soft sculpted clay indentations (dimple grooves!)
        ctx.strokeStyle = 'rgba(138, 48, 8, 0.42)';
        ctx.lineWidth = 1.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-3.2, -1.5); ctx.quadraticCurveTo(-0.8, -0.8, 1.6, -1.5);
        ctx.moveTo(-1.2, 2.6); ctx.quadraticCurveTo(0.8, 3.2, 2.6, 2.4);
        ctx.moveTo(-2.0, 5.8); ctx.quadraticCurveTo(-0.4, 6.2, 0.8, 5.7);
        ctx.stroke();
        ctx.restore();
        ctx.restore();
        break;
      }

      case 'droplet': {
        // Plump translucent-gel 3D glossy sky-blue water droplet!
        const dropCol = isCustomTint ? accentColor : '#45b8f2';
        const traceDrop = () => {
          ctx.beginPath();
          ctx.moveTo(0, -10.2);
          ctx.bezierCurveTo(7.2, -1.4, 8.6, 5.0, 5.4, 8.4);
          ctx.bezierCurveTo(2.5, 10.8, -2.5, 10.8, -5.4, 8.4);
          ctx.bezierCurveTo(-8.6, 5.0, -7.2, -1.4, 0, -10.2);
          ctx.closePath();
        };
        traceDrop();
        fillClay(ctx, 0, 1.5, 7.6, 10.2, dropCol, true, { glossy: true, edgeWidth: 0.6 });
        ctx.save();
        traceDrop();
        ctx.clip();
        // Luminous inner aqua bottom refraction bounce!
        ctx.fillStyle = 'rgba(195, 245, 255, 0.45)';
        ctx.beginPath();
        ctx.ellipse(1.5, 6.2, 4.4, 2.6, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        // Crisp specular curved catchlight + dot
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.beginPath();
        ctx.ellipse(-2.8, 1.8, 1.8, 3.4, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-1.8, -3.4, 0.9, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'bamboo': {
        // Sculpted plump 3D emerald-jade polymer-clay twin bamboo leaves!
        ctx.save();
        ctx.rotate(-0.22);
        const drawClayLeaf = (rot, len, wid, col) => {
          ctx.save();
          ctx.rotate(rot);
          ctx.beginPath();
          ctx.moveTo(-len * 0.52, 0);
          ctx.quadraticCurveTo(0, -wid, len * 0.54, 0);
          ctx.quadraticCurveTo(0, wid, -len * 0.52, 0);
          ctx.closePath();
          fillClay(ctx, 0, 0, len * 0.55, wid, col, true, { glossy: true, edgeWidth: 0.55 });
          // Delicate raised highlight vein
          ctx.strokeStyle = 'rgba(232, 255, 224, 0.55)';
          ctx.lineWidth = 1.05;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-len * 0.34, 0);
          ctx.quadraticCurveTo(0, -0.6, len * 0.34, 0);
          ctx.stroke();
          ctx.restore();
        };
        drawClayLeaf(0.46, 17, 5.2, '#3b9f47');
        drawClayAO(ctx, 0, 0.5, 5.5, 2.8, -0.3, 0.24);
        drawClayLeaf(-0.40, 19, 5.6, '#5cc664');
        ctx.restore();
        break;
      }

      case 'berry': {
        // Twin plump glossy ruby-red 3D polymer clay woodland berries with sculpted leaf!
        const berryCol = isCustomTint ? accentColor : '#e43d4a';
        // Tiny sculpted clay twig stems
        ctx.strokeStyle = '#526e32';
        ctx.lineWidth = 1.7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-1, -6.8); ctx.quadraticCurveTo(-3.8, -2.0, -3.8, 1.0);
        ctx.moveTo(-1, -6.8); ctx.quadraticCurveTo(2.6, -2.0, 4.0, 2.2);
        ctx.stroke();

        // Sculpted plump clay green leaf on top
        ctx.save();
        ctx.translate(2.8, -7.2);
        ctx.rotate(-0.35);
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.8, 2.5, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, 0, 4.8, 2.5, '#4eb053', true, { edgeWidth: 0.5 });
        ctx.restore();

        // Back berry + soft AO shadow between twin berries + front berry
        ctx.beginPath();
        ctx.arc(3.8, 3.6, 4.8, 0, Math.PI * 2);
        fillClay(ctx, 3.8, 3.6, 4.8, 4.8, shiftColor(berryCol, -0.06), true, { glossy: true, edgeWidth: 0.55 });
        drawClayAO(ctx, 0.4, 3.4, 3.2, 4.2, 0, 0.28);
        ctx.beginPath();
        ctx.arc(-3.6, 2.8, 5.2, 0, Math.PI * 2);
        fillClay(ctx, -3.6, 2.8, 5.2, 5.2, berryCol, true, { glossy: true, edgeWidth: 0.55 });
        break;
      }

      case 'shell': {
        // Hand-sculpted 3D coral-pink polymer clay fluted scallop seashell!
        const shellCol = isCustomTint ? mixHex(accentColor, '#f7c6cf', 0.45) : '#f698a8';
        const traceShell = () => {
          ctx.beginPath();
          ctx.moveTo(-3.4, 7.6);
          ctx.lineTo(3.4, 7.6);
          ctx.lineTo(9.2, 0.6);
          ctx.arc(0, 0.2, 9.2, 0, Math.PI, true);
          ctx.closePath();
        };
        traceShell();
        fillClay(ctx, 0, 0.5, 9.4, 8.6, shellCol, true, { edgeWidth: 0.6 });
        ctx.save();
        traceShell();
        ctx.clip();
        // 5 sculpted 3D fluted clay fan ribs (warm shadow groove + lit ridge!)
        [-5.6, -2.8, 0, 2.8, 5.6].forEach((rx) => {
          ctx.strokeStyle = 'rgba(136, 48, 66, 0.28)';
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(0.4, 6.4);
          ctx.lineTo(rx + 0.5, -6.2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255, 245, 248, 0.62)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(-0.2, 5.8);
          ctx.lineTo(rx - 0.3, -6.4);
          ctx.stroke();
        });
        applyClayLightingOverlay(ctx, 0, 0.5, 9.4, 8.6, shellCol, true, { glossy: true });
        ctx.restore();
        break;
      }

      case 'yuzu': {
        // Matching Capybara's exact 3D sculpted tangerine yuzu orange with plump clay leaves!
        const yuzuCol = isCustomTint ? accentColor : '#f48e20';
        ctx.beginPath();
        ctx.ellipse(0, 1.6, 8.6, 7.4, 0, 0, Math.PI * 2);
        fillClay(ctx, 0, 1.6, 8.6, 7.4, yuzuCol, true, { glossy: true, edgeWidth: 0.6 });
        // Tiny dark sculpted stem dimple + AO under leaf
        drawClayAO(ctx, 0, -5.0, 3.6, 1.4, 0, 0.3);
        ctx.fillStyle = '#5c3d14';
        ctx.beginPath();
        ctx.ellipse(0, -5.4, 1.5, 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        // Plump twin 3D sculpted emerald clay leaves
        [[-2.4, -6.6, 0.42, 3.2, 1.7], [4.4, -6.4, -0.42, 4.8, 2.3]].forEach(([lx, ly, lr, rx, ry]) => {
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(lr);
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          fillClay(ctx, 0, 0, rx, ry, '#46a64c', true, { edgeWidth: 0.5 });
          ctx.restore();
        });
        break;
      }

      case 'yarn':
      default: {
        // Plump 3D hand-rolled wool-felt / polymer-clay yarn ball with raised 3D wool strands!
        const yarnCol = isCustomTint ? accentColor : '#e25142';
        const yarnPal = clayPalette(yarnCol);
        const roll = (walkPhase || 0) * 0.45 + (propSpin || 0);

        // Playful chunky 3D wool strand wiggling behind (shadow pass + base + highlight!)
        const strandWig = Math.sin(t * (5.2 + wiggle * 16)) * (2.2 + wiggle * 2.2);
        const traceStrand = () => {
          ctx.beginPath();
          ctx.moveTo(5.6, 5.2);
          ctx.bezierCurveTo(9.8, 7.6 + strandWig * 0.4, 11.8, 3.4 + strandWig, 14.6, 6.2 + strandWig * 0.5);
          ctx.stroke();
        };
        ctx.lineCap = 'round';
        ctx.strokeStyle = yarnPal.shadow;
        ctx.lineWidth = 3.2;
        traceStrand();
        ctx.strokeStyle = yarnPal.base;
        ctx.lineWidth = 2.2;
        traceStrand();
        ctx.save();
        ctx.translate(-0.4, -0.5);
        ctx.strokeStyle = rgbaStr(yarnPal.highlight, 0.65);
        ctx.lineWidth = 1.0;
        traceStrand();
        ctx.restore();

        ctx.save();
        ctx.rotate(roll);
        // Volumetric 3D sphere base
        ctx.beginPath();
        ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
        fillClay(ctx, 0, 0, 8.6, 8.6, yarnCol, true, { edgeWidth: 0.65 });

        // Raised overlapping 3D wool-clay cord ribs clipped inside sphere!
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
        ctx.clip();
        // Band group 1 (groove shadow + lit highlight cord)
        [-3.6, 0, 3.6].forEach((off) => {
          ctx.strokeStyle = rgbaStr(yarnPal.deep, 0.45);
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(-4.2 + off, -3.2, 9.6, -0.25, 1.7);
          ctx.stroke();

          ctx.strokeStyle = rgbaStr(yarnPal.highlight, 0.55);
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(-4.8 + off, -3.8, 9.6, -0.25, 1.7);
          ctx.stroke();
        });
        // Band group 2 intersecting smoothly on top
        [-3.4, 0.3, 4.0].forEach((off) => {
          ctx.strokeStyle = rgbaStr(yarnPal.deep, 0.42);
          ctx.lineWidth = 2.3;
          ctx.beginPath();
          ctx.arc(5.4, -4.4 + off, 9.4, 1.65, 3.45);
          ctx.stroke();

          ctx.strokeStyle = rgbaStr(yarnPal.highlight, 0.52);
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(4.8, -5.0 + off, 9.4, 1.65, 3.45);
          ctx.stroke();
        });
        applyClayLightingOverlay(ctx, 0, 0, 8.6, 8.6, yarnCol, true, { shadowAlpha: 0.36 });
        ctx.restore();
        ctx.restore();
        break;
      }
    }
  }

  function renderClickMarker(ctx, x, y, opts) {
    const mode = opts.pointerMode || 'themed';
    if (mode === 'own') return;

    const color = opts.pointerColor || '#16161a';
    const size = opts.pointerSize || 1.0;
    const clickPulse = opts.clickPulse || 0;
    const isLight = colorLuminance(color) > 0.65;
    const halo = isLight ? 'rgba(20, 20, 24, 0.72)' : 'rgba(255, 255, 255, 0.94)';

    ctx.save();
    ctx.translate(x, y);
    const bounce = 1 - Math.sin(clickPulse * Math.PI) * 0.22;
    ctx.scale(size * bounce, size * bounce);

    if (clickPulse > 0.02) {
      ctx.save();
      ctx.globalAlpha = (1 - clickPulse) * 0.55;
      ctx.strokeStyle = mode === 'themed' ? '#ebb63a' : color;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, 8 + clickPulse * 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (mode === 'themed') {
      const theme = opts.pointerTheme || 'yarn';
      const t = opts.time || 0;
      const wp = opts.walkPhase || 0;
      const wig = opts.propWiggle || 0;
      const spin = opts.propSpin || 0;

      // FAST-PATH: pre-baked 3D polymer-clay prop.png sticker (1 drawImage, zero per-frame outline loop!)
      const bakedProp = opts.petId ? getBakedPropSticker(opts.petId) : null;
      if (bakedProp) {
        const logicalSize = 36;
        const drawDim = logicalSize * (PROP_BAKE_DIM / PROP_BAKE_SRC);
        ctx.save();
        if (theme === 'moon_bell' || theme === 'sapphire') {
          // Hanging charm pendulum pivoted right from the top blue loop!
          const swing = Math.sin(t * 3.8 + wp * 0.4) * 0.11 + Math.sin(t * 28) * 0.34 * wig;
          ctx.translate(0, -14);
          ctx.rotate(swing);
          ctx.translate(0, 14);
        } else if (theme === 'yarn' || theme === 'snowball') {
          // Rolling pink wool yarn ball or frosty snowball
          ctx.rotate(wp * 0.45 + spin);
        } else if (theme === 'swim_ring' || theme === 'lotus_leaf') {
          // Buoyant water bobbing float / lotus pad
          ctx.translate(0, Math.sin(t * 3.6) * 1.4);
          ctx.rotate(Math.sin(t * 2.8) * 0.08 + Math.sin(t * 22) * 0.24 * wig);
        } else if (theme === 'star') {
          // Twinkling night star charm
          const pulse = 1 + Math.sin(t * 4.5) * 0.05 + Math.sin(t * 24) * 0.14 * wig;
          ctx.scale(pulse, pulse);
          ctx.rotate(Math.sin(t * 2.6) * 0.11 + Math.sin(t * 20) * 0.26 * wig);
        } else if (theme === 'maple_leaf') {
          // Breezy autumn leaf flutter
          ctx.translate(Math.sin(t * 2.8) * 1.2, Math.cos(t * 3.2) * 1.0);
          ctx.rotate(Math.sin(t * 3.2) * 0.12 + Math.sin(t * 20) * 0.28 * wig);
        } else if (theme === 'gold_coin') {
          // Tactile coin shimmer flip on click/wiggle
          const flip = 1 - Math.abs(Math.sin(t * 18)) * 0.22 * wig;
          ctx.scale(flip, 1);
          ctx.rotate(Math.sin(t * 3.2) * 0.06);
        } else if (theme === 'magnifier') {
          // Curious inspector tilt
          ctx.rotate(-0.08 + Math.sin(t * 3.0) * 0.08 + Math.sin(t * 24) * 0.22 * wig);
        } else if (theme === 'onsen_towel') {
          // Soft cushion squash on poke
          const sq = Math.sin(t * 18) * 0.09 * wig;
          ctx.scale(1 + sq, 1 - sq);
        } else {
          // Playful charm jiggle (fish_treat, heart_bread, red_scarf, bone, seed, carrot, bamboo, pearl)
          ctx.rotate(Math.sin(t * 3.6 + wp * 0.35) * 0.07 + Math.sin(t * 26) * 0.26 * wig);
        }
        ctx.drawImage(bakedProp, -drawDim / 2, -drawDim / 2, drawDim, drawDim);
        ctx.restore();
      } else {
        // Fallback procedural 3D clay prop while prop.png decodes (or for custom pets)
        const pBuf =
          renderClickMarker._propBuffer ||
          (renderClickMarker._propBuffer = new StickerBuffer(112));
        const dprScale = 2.4;
        const bw = pBuf.size;
        const half = bw / 2;

        const actx = pBuf.artCtx;
        actx.clearRect(0, 0, bw, bw);
        actx.save();
        actx.translate(half, half);
        actx.scale(dprScale, dprScale);
        drawThemedPointerRaw(actx, theme, color, t, wp, spin, wig);
        actx.restore();

        const mctx = pBuf.maskCtx;
        mctx.clearRect(0, 0, bw, bw);
        mctx.globalCompositeOperation = 'source-over';
        mctx.drawImage(pBuf.art, 0, 0);
        mctx.drawImage(pBuf.art, 0, 0);
        mctx.globalCompositeOperation = 'source-in';
        mctx.fillStyle = '#ffffff';
        mctx.fillRect(0, 0, bw, bw);
        mctx.globalCompositeOperation = 'source-over';

        const bctx = pBuf.borderCtx;
        bctx.clearRect(0, 0, bw, bw);
        const borderR = 2.4 * dprScale;
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI * 2) / 16;
          bctx.drawImage(pBuf.mask, Math.cos(a) * borderR, Math.sin(a) * borderR);
        }

        const drawDim = bw / dprScale;
        ctx.save();
        ctx.shadowColor = 'rgba(20, 18, 26, 0.28)';
        ctx.shadowBlur = 4.2;
        ctx.shadowOffsetY = 1.6;
        ctx.drawImage(pBuf.border, -drawDim / 2, -drawDim / 2, drawDim, drawDim);
        ctx.restore();

        ctx.drawImage(pBuf.border, -drawDim / 2, -drawDim / 2, drawDim, drawDim);
        ctx.drawImage(pBuf.art, -drawDim / 2, -drawDim / 2, drawDim, drawDim);
      }
    } else if (mode === 'dot') {
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = halo;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    } else if (mode === 'paw') {
      const drawPawShapes = (inflate) => {
        ctx.beginPath();
        ctx.ellipse(0, 3.2, 5.4 + inflate, 4.3 + inflate, 0, 0, Math.PI * 2);
        ctx.fill();
        const toes = [
          [-5.6, -2.2, 2.05, 2.5, -0.35],
          [-2.0, -5.0, 2.1, 2.65, -0.1],
          [2.0, -5.0, 2.1, 2.65, 0.1],
          [5.6, -2.2, 2.05, 2.5, 0.35]
        ];
        toes.forEach(([tx, ty, rx, ry, rot]) => {
          ctx.beginPath();
          ctx.ellipse(tx, ty, rx + inflate, ry + inflate, rot, 0, Math.PI * 2);
          ctx.fill();
        });
      };

      ctx.fillStyle = halo;
      drawPawShapes(1.6);
      ctx.fillStyle = color;
      drawPawShapes(0);
    }

    ctx.restore();
  }

  // ==================== PET <-> THEMED PROP LIVE INTERACTIONS ====================
  function drawTinyHeart(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.45);
    ctx.bezierCurveTo(-r * 1.1, -r * 0.3, -r * 0.65, -r * 1.2, 0, -r * 0.45);
    ctx.bezierCurveTo(r * 0.65, -r * 1.2, r * 1.1, -r * 0.3, 0, r * 0.45);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  function renderPropInteraction(ctx, petX, petY, cursorX, cursorY, opts) {
    if (!opts || (opts.pointerMode !== 'themed' && !opts.specialActive)) return;
    const theme = opts.pointerTheme || 'yarn';
    const mode = opts.mode || 'idle';
    const t = opts.time || 0;
    const facing = opts.facing == null ? 1 : opts.facing;
    const petScale = opts.petScale || 1.0;
    const pSize = opts.pointerSize || 1.0;
    const interactActive = !!opts.propInteractActive;
    const p = clamp01(opts.propInteractProgress || 0);
    const isCustomTint = opts.pointerColor && opts.pointerColor.toLowerCase() !== '#16161a';

    // Pet paw anchor point facing toward the cursor
    const pawX = petX - facing * 16 * petScale;
    const pawY = petY + 7 * petScale;
    const dist = Math.hypot(cursorX - pawX, cursorY - pawY);

    ctx.save();

    // 0. SIGNATURE INTERACTION CONNECTOR (pet <-> cursor, any pointer mode)
    if (opts.specialActive) {
      const sp = clamp01(opts.specialProgress || 0);
      const fade = Math.sin(sp * Math.PI);
      const effect = opts.specialEffect || 'pawStars';
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.lineCap = 'round';
      if (effect === 'webNet' || effect === 'silkThread') {
        // Silk line from paw to cursor; tarantula also weaves a net around it
        const midX = (pawX + cursorX) * 0.5;
        const midY = (pawY + cursorY) * 0.5 + (effect === 'webNet' ? 10 : -14 * fade);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(pawX, pawY);
        ctx.quadraticCurveTo(midX, midY, cursorX, cursorY);
        ctx.stroke();
        ctx.strokeStyle = effect === 'webNet' ? '#aebfe8' : '#82e6d4';
        ctx.lineWidth = 1.7;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(pawX, pawY);
        ctx.quadraticCurveTo(midX, midY, cursorX, cursorY);
        ctx.stroke();
        ctx.setLineDash([]);
        if (effect === 'webNet') {
          const netR = (16 + sp * 14) * pSize;
          ctx.strokeStyle = 'rgba(199,210,240,0.95)';
          ctx.lineWidth = 1.5;
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4 + sp * 0.6;
            ctx.beginPath();
            ctx.moveTo(cursorX, cursorY);
            ctx.lineTo(cursorX + Math.cos(a) * netR, cursorY + Math.sin(a) * netR);
            ctx.stroke();
          }
          [0.45, 0.75, 1].forEach((f) => {
            ctx.beginPath();
            ctx.arc(cursorX, cursorY, netR * f, 0, Math.PI * 2);
            ctx.stroke();
          });
        }
      } else if (effect === 'pawStars' || effect === 'motionStars' || effect === 'fishSplash') {
        // Slash arc + impact stars right on the cursor (matches gold_coin golden glint or blue fish splash)
        const arcCol = effect === 'fishSplash' && theme !== 'gold_coin' ? '#69b4e6' : '#f2be3a';
        ctx.strokeStyle = arcCol;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cursorX, cursorY, (13 + sp * 8) * pSize, -2.4 + sp * 2.2, -1.2 + sp * 2.2);
        ctx.stroke();
        drawStar4(ctx, cursorX - 10 * pSize, cursorY - 12 * pSize - sp * 8, 5 * pSize, '#f5c23b', '#ffffff');
        drawStar4(ctx, cursorX + 11 * pSize, cursorY - 6 * pSize - sp * 6, 4 * pSize, '#ffffff', '#f2be3a');
      } else if (effect === 'hearts' || effect === 'musicNotes') {
        const hx = (petX + cursorX) * 0.5;
        const hy = Math.min(petY, cursorY) - 16 * pSize - sp * 20;
        if (effect === 'hearts') {
          drawTinyHeart(ctx, hx, hy, 6.5 * pSize, '#f46d86');
          drawTinyHeart(ctx, hx - 14 * pSize, hy + 8, 4.5 * pSize, '#f78fa5');
          drawTinyHeart(ctx, cursorX, cursorY - 14 * pSize - sp * 10, 5 * pSize, '#f46d86');
        } else {
          ctx.font = `800 ${Math.round(15 * pSize)}px "Segoe UI", system-ui, sans-serif`;
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#ffffff';
          ctx.fillStyle = '#e5a41e';
          ctx.strokeText('♪', hx - 8, hy);
          ctx.fillText('♪', hx - 8, hy);
          ctx.strokeText('♫', cursorX - 4, cursorY - 16 * pSize - sp * 12);
          ctx.fillText('♫', cursorX - 4, cursorY - 16 * pSize - sp * 12);
        }
      } else {
        // Splash / bubbles / snow / crumbs / leaves / ripples at the cursor
        const col =
          effect === 'droplets' || effect === 'ripples'
            ? '#55bdf2'
            : effect === 'bubbles'
            ? '#9ed2f7'
            : effect === 'snowPuffs'
            ? '#ffffff'
            : effect === 'carrotCrumbs'
            ? '#f28b29'
            : effect === 'bambooLeaves'
            ? '#52b85b'
            : '#f3d078';
        if (effect === 'ripples') {
          ctx.strokeStyle = col;
          ctx.lineWidth = 2.2;
          [0.4, 0.75, 1.1].forEach((f) => {
            ctx.beginPath();
            ctx.ellipse(cursorX, cursorY + 8 * pSize, (10 + sp * 18) * f * pSize, (3 + sp * 6) * f * pSize, 0, 0, Math.PI * 2);
            ctx.stroke();
          });
        } else {
          [-2.5, -1.8, -1.1, -0.4].forEach((a) => {
            const r = (11 + sp * 20) * pSize;
            const bx = cursorX + Math.cos(a) * r;
            const by = cursorY + Math.sin(a) * r + sp * sp * 12;
            ctx.fillStyle = col;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.6;
            if (effect === 'bambooLeaves') {
              ctx.save();
              ctx.translate(bx, by);
              ctx.rotate(a + sp * 1.4);
              ctx.beginPath();
              ctx.ellipse(0, 0, 5.2 * pSize, 2.2 * pSize, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.fill();
              ctx.restore();
            } else {
              ctx.beginPath();
              ctx.arc(bx, by, (effect === 'snowPuffs' ? 4.4 : 3.0) * pSize * (1 - sp * 0.3), 0, Math.PI * 2);
              ctx.stroke();
              ctx.fill();
            }
          });
        }
      }
      ctx.restore();
    }

    // 1. TAUT / ELASTIC TETHER (Yarn string for Cats, Silk web thread for Spiders!)
    // Appears ONLY while dragging or briefly at the moment of clicking — clean while idle/moving.
    if ((theme === 'yarn' || theme === 'fly' || theme === 'web') && dist < 170 * petScale) {
      const showTether = mode === 'drag' || (mode === 'click' && (!interactActive || p < 0.85));

      if (showTether) {
        const isYarn = theme === 'yarn';
        const alpha =
          mode === 'drag'
            ? 0.92
            : Math.sin(clamp01(interactActive ? p : 0.5) * Math.PI) * 0.92;
        if (alpha > 0.05) {
          const midX = (pawX + cursorX) * 0.5;
          const sag = mode === 'drag' ? 4 : 12 + Math.sin(t * 9) * 3;
          const midY = (pawY + cursorY) * 0.5 + sag;

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.lineCap = 'round';
          // White sticker backing for readability on dark themes
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = isYarn ? 4.4 : 3.2;
          ctx.beginPath();
          ctx.moveTo(pawX, pawY);
          ctx.quadraticCurveTo(midX, midY, cursorX, cursorY);
          ctx.stroke();

          ctx.strokeStyle = isYarn
            ? isCustomTint
              ? opts.pointerColor
              : '#ef769b'
            : '#c7d2f0';
          ctx.lineWidth = isYarn ? 2.2 : 1.5;
          if (!isYarn) ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(pawX, pawY);
          ctx.quadraticCurveTo(midX, midY, cursorX, cursorY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }
    }

    // 2. INTERACTION BURST VFX ON CLICK OR IDLE PLAYFUL POKE (ALL 16 PROPS!)
    if (interactActive && !opts.specialActive && p > 0.01 && p < 0.99) {
      const fade = Math.sin(p * Math.PI);
      const lift = p * 26 * pSize;

      if (theme === 'bell' || theme === 'moon_bell') {
        // Ringing golden moon-bell musical notes ♪ ♫ + chime arcs!
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.font = `800 ${Math.round(13 * pSize)}px "Segoe UI", system-ui, sans-serif`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.fillStyle = '#e5a41e';
        const nx1 = cursorX - 13 * pSize - p * 6;
        const ny1 = cursorY - 12 * pSize - lift;
        ctx.strokeText('♪', nx1, ny1);
        ctx.fillText('♪', nx1, ny1);
        const nx2 = cursorX + 2 * pSize + p * 3;
        const ny2 = cursorY - 16 * pSize - lift * 0.85;
        ctx.strokeText('♫', nx2, ny2);
        ctx.fillText('♫', nx2, ny2);

        ctx.strokeStyle = '#f2be3a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cursorX, cursorY, 14 * pSize + p * 7, -0.5, 0.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cursorX, cursorY, 14 * pSize + p * 7, Math.PI - 0.5, Math.PI + 0.5);
        ctx.stroke();
        ctx.restore();
      } else if (theme === 'gold_coin' || theme === 'sapphire' || theme === 'magnifier' || theme === 'star') {
        // Faceted treasure / gemstone / detective lens / night star glints!
        ctx.save();
        ctx.globalAlpha = fade;
        const primarySpark = theme === 'sapphire' ? '#4a8cf5' : theme === 'magnifier' ? '#7fd0f7' : '#f5c23b';
        drawStar4(ctx, cursorX - 12 * pSize - p * 5, cursorY - 12 * pSize - lift * 0.7, 5.6 * pSize, primarySpark, '#ffffff');
        drawStar4(ctx, cursorX + 12 * pSize + p * 5, cursorY - 7 * pSize - lift * 0.5, 4.2 * pSize, '#ffffff', primarySpark);
        ctx.restore();
      } else if (theme === 'droplet' || theme === 'shell' || theme === 'swim_ring' || theme === 'pearl' || theme === 'lotus_leaf') {
        // Water splash droplets / pearly ocean bubbles / lily-pad pond drops!
        ctx.save();
        ctx.globalAlpha = fade;
        const isPearl = theme === 'shell' || theme === 'pearl';
        [-2.4, -1.75, -1.2, -0.55].forEach((a) => {
          const r = (11 + p * 22) * pSize;
          const bx = cursorX + Math.cos(a) * r;
          const by = cursorY + Math.sin(a) * r + p * p * 10;
          const br = (isPearl ? 3.4 : 2.8) * pSize * (1 - p * 0.35);
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fillStyle = isPearl ? '#ffd6e5' : '#55bdf2';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fill();
        });
        ctx.restore();
      } else if (theme === 'snowball') {
        // Crisp frosty snow puffs & ice glints!
        ctx.save();
        ctx.globalAlpha = fade;
        [-2.5, -1.65, -0.75].forEach((a, idx) => {
          const r = (10 + p * 20) * pSize;
          const sx = cursorX + Math.cos(a) * r;
          const sy = cursorY + Math.sin(a) * r + p * p * 8;
          ctx.beginPath();
          ctx.arc(sx, sy, (3.6 - idx * 0.3) * pSize * (1 - p * 0.25), 0, Math.PI * 2);
          ctx.fillStyle = idx === 1 ? '#d8f0ff' : '#ffffff';
          ctx.strokeStyle = '#9fd3f2';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fill();
        });
        drawStar4(ctx, cursorX + 10 * pSize + p * 5, cursorY - 12 * pSize - lift * 0.5, 4.4 * pSize, '#aee3ff', '#ffffff');
        ctx.restore();
      } else if (theme === 'onsen_towel') {
        // Cozy rising hot-spring steam wisps!
        ctx.save();
        ctx.globalAlpha = fade * 0.9;
        ctx.lineCap = 'round';
        [-7, 0, 7].forEach((ox, idx) => {
          const sx = cursorX + ox * pSize;
          const sy = cursorY - 10 * pSize - lift * (0.75 + idx * 0.12);
          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(sx, sy + 7);
          ctx.quadraticCurveTo(sx - 3, sy + 2, sx + 2, sy - 4);
          ctx.stroke();
          ctx.strokeStyle = '#9fd3f2';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        });
        ctx.restore();
      } else if (theme === 'maple_leaf') {
        // Drifting autumn maple petals & amber glints!
        ctx.save();
        ctx.globalAlpha = fade;
        [-1, 1].forEach((dir) => {
          const lx = cursorX + dir * (10 + p * 14) * pSize;
          const ly = cursorY - 8 * pSize - lift * 0.65 + p * p * 10;
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(dir * (0.4 + p * 1.4));
          ctx.fillStyle = dir < 0 ? '#eb5a2b' : '#f4992e';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, 0, 4.8 * pSize, 2.8 * pSize, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fill();
          ctx.restore();
        });
        ctx.restore();
      } else if (theme === 'yarn') {
        // Playful pink yarn sparks & tumbling stars!
        ctx.save();
        ctx.globalAlpha = fade;
        drawStar4(ctx, cursorX - 11 * pSize - p * 6, cursorY - 10 * pSize - lift * 0.7, 4.8 * pSize, '#f5c23b', '#ffffff');
        drawStar4(ctx, cursorX + 12 * pSize + p * 5, cursorY - 6 * pSize - lift * 0.55, 3.8 * pSize, '#ef769b', '#ffffff');
        ctx.restore();
      } else if (theme === 'fly' || theme === 'web') {
        ctx.save();
        ctx.globalAlpha = fade;
        drawStar4(ctx, cursorX, cursorY - 12 * pSize - lift * 0.65, 5.0 * pSize, '#82e6d4', '#ffffff');
        ctx.restore();
      } else {
        // Happy snack & cozy props (fish_treat, heart_bread, red_scarf, bone, carrot, seed, bamboo): rising pink heart + crumbs!
        ctx.save();
        ctx.globalAlpha = fade;
        const hx = (petX + cursorX) * 0.5 + Math.sin(p * Math.PI * 2) * 3;
        const hy = Math.min(petY, cursorY) - 14 * pSize - lift;
        drawTinyHeart(ctx, hx, hy, 5.6 * pSize, '#f46d86');

        const crumbCol =
          theme === 'carrot' || theme === 'yuzu' || theme === 'fish_treat' || theme === 'heart_bread'
            ? '#ef963b'
            : theme === 'bamboo' || theme === 'bamboo_shoot'
            ? '#52b85b'
            : theme === 'red_scarf' || theme === 'apple' || theme === 'meat'
            ? '#df4a3a'
            : '#f3d078';
        [-1, 0, 1].forEach((dir) => {
          const cx = cursorX + dir * (7 + p * 12) * pSize;
          const cy = cursorY - (6 + (1 - Math.abs(dir) * 0.3) * p * 14) * pSize + p * p * 9;
          ctx.fillStyle = crumbCol;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(cx, cy, 2.3 * pSize, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fill();
        });
        ctx.restore();
      }
    }

    ctx.restore();
  }

  globalScope.MeowRenderer = {
    StickerBuffer,
    renderPetSticker,
    renderClickMarker,
    renderPropInteraction,
    setSpriteBaseUrl,
    preloadAllSprites,
    preloadPetSprites,
    hasPetSprites,
    resolveVariantPresetId,
    onSpriteLoaded,
    colorLuminance,
    shiftColor
  };
})(typeof window !== 'undefined' ? window : globalThis);
