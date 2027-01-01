// What the pets say in words: a bubble over the head of one of them, for a reminder or a festival.
(function (globalScope) {
  const { clamp } = globalScope.Pets;
  const FONT = '500 13px system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
  const LINE = 18, WIDE = 210, PAD = 11;
  let pen = null;

  function widthOf(text) {
    if (!pen && globalScope.document) {
      pen = document.createElement('canvas').getContext('2d');
      pen.font = FONT;
    }
    return pen ? pen.measureText(text).width : text.length * 13;
  }
  // Broken where a word ends; Chinese may be broken anywhere but before a comma.
  function linesOf(text) {
    let best = broken(text, WIDE);
    // All of them about equally long: no single word at the end.
    for (let wide = WIDE - 12; best.length > 1 && wide > 60; wide -= 12) {
      const lines = broken(text, wide);
      if (lines.length > best.length) break;
      best = lines;
    }
    return best.slice(0, 4);
  }
  function broken(text, wide) {
    const lines = [''];
    for (const word of text.trim().match(/(?:[\u2e80-\u9fff\uff00-\uffef]|[^\s\u2e80-\u9fff\uff00-\uffef]+)[，。、！？；：）」』》…～]*|\s+/g) || []) {
      const now = lines[lines.length - 1];
      if (now && word.trim() && widthOf(now + word) > wide) lines.push(word);
      else lines[lines.length - 1] = now + word;
    }
    return lines.map((l) => l.trim());
  }

  class Notes {
    constructor(world) {
      this.world = world;
      this.note = null; // { who, lines, width, height, age, life }
    }
    hear(ev) {
      if (ev.kind === 'say') this.say(ev.text, ev.seconds);
    }
    // One that is awake says it if there is one; otherwise somebody has to get up, but not from under a hand. Returns who.
    say(text, seconds = 14, who = null) {
      const w = this.world, can = w.awake() ? w.residents.filter((r) => r.pet && r.mode === 'floor' && !r.covered) : [];
      const alone = can.filter((r) => !r.mind.hoverFor), list = [...can.filter((r) => r.mind.free), ...alone.filter((r) => !r.asleep), ...alone, ...can];
      who = who || list[0];
      if (!who) return null;
      const lines = linesOf(text);
      this.note = { who, lines, width: Math.max(...lines.map(widthOf)) + 2 * PAD, height: lines.length * LINE + 2 * PAD - 4, age: 0, life: seconds };
      who.mind.begin(this.announce(who.mind), 'say');
      return who;
    }
    // It hops, calls, and nods while you read.
    *announce(mind) {
      const b = mind.body, { note } = this, { pointer } = this.world;
      if (b.asleep || b.inside) yield* mind.wakeUp();
      yield* mind.face(Math.sign(pointer.x - b.x));
      b.touched();
      b.says('click');
      for (let i = 0; i < 2 && b.mode === 'floor'; i++) {
        b.leap(b.x, b.floor.y, 16 * this.world.scale);
        yield* mind.until(() => b.mode === 'floor', 2);
        yield* mind.wait(0.12);
      }
      try {
        for (let t = 0; this.note === note; t += mind.dt) {
          b.nod = t % 4 < 0.9 ? 0.07 * Math.sin((t % 4) * 3.5) ** 2 : 0;
          yield;
        }
      } finally {
        b.nod = 0;
      }
    }
    // Understood: whoever strokes or pokes it has read it.
    step(dt) {
      const n = this.note;
      if (!n) return;
      n.age += dt;
      const read = n.age > 1 && (this.world.pressed && this.world.pressed.who === n.who ? true : n.who.mind.hoverFor > 1.2);
      if (read) n.life = Math.min(n.life, n.age + 0.4);
      if (n.age > n.life || !this.world.residents.includes(n.who)) this.note = null;
    }
    patience() {
      const n = this.note;
      return !n ? 0.25 : n.age < 0.4 || n.life - n.age < 0.4 ? 0 : 0.05;
    }
    // Over the head, but never over the edge of the screen.
    place() {
      const n = this.note, w = this.world, h = n.who.headAt(), s = w.scale;
      const tip = { x: h.x, y: Math.max(n.height + 12, h.y - h.r - 7 * s) };
      return { tip, left: clamp(tip.x - n.width / 2, w.left + 4, w.right - n.width - 4), top: tip.y - 8 - n.height };
    }
    bounds() {
      if (!this.note || !this.note.who.pet) return null;
      const { left, top, tip } = this.place();
      return { left: left - 18, top: top - 16, right: left + this.note.width + 18, bottom: tip.y + 20 }; // with its shadow
    }
    draw(ctx) {
      const n = this.note;
      if (!n || !n.who.pet) return;
      const { tip, left, top } = this.place(), t = Math.min(1, n.age / 0.22, Math.max(0, (n.life - n.age) / 0.22)), grown = 1 - (1 - t) * (1 - t) * (1 + 1.6 * t);
      ctx.save();
      ctx.globalAlpha *= Math.min(1, t * 1.6);
      ctx.translate(tip.x, tip.y);
      ctx.scale(grown, grown);
      ctx.translate(-tip.x, -tip.y);
      const x = clamp(tip.x, left + 16, left + n.width - 16), base = top + n.height;
      ctx.beginPath();
      ctx.roundRect(left, top, n.width, n.height, 13);
      ctx.moveTo(x + 7, base - 1);
      ctx.quadraticCurveTo(x + 4, base + 4, tip.x, tip.y);
      ctx.quadraticCurveTo(x - 2, base + 3, x - 7, base - 1);
      ctx.shadowColor = 'rgba(40, 30, 20, .28)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#fffdf9';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#33291f';
      ctx.font = FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      n.lines.forEach((line, i) => ctx.fillText(line, left + n.width / 2, top + PAD - 2 + LINE * (i + 0.5)));
      ctx.restore();
    }
  }

  globalScope.DockNotes = { linesOf };
  globalScope.DockWorld.PARTS.push(Notes);
})(typeof window !== 'undefined' ? window : globalThis);
