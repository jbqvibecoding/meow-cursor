// What the scenes look at.
exports.near = (a, b, far) => Math.hypot(a.x - b.x, a.y - b.y) < far;
exports.screens = (W, H, full = false, more = {}) => [
  { at: [0, 0, W, H], work: [0, 0, W, H - 48], bar: [0, H - 48, W, 48], edge: 'bottom', autohide: false, icons: [], exact: true, full, ...more }
];
// When what was there, in seconds since `begun`: the app leaves marks when it starts.
exports.timeline = async (page, begun) => {
  const [origin, marks] = await page('[performance.timeOrigin, performance.getEntriesByType("mark").map((m) => [m.name, m.startTime])]');
  return [['the page', 0], ...marks].map(([what, ms]) => `${what} ${((origin + ms - begun) / 1000).toFixed(1)}`).join(', ');
};
exports.look = (page) => {
  // What can be seen on the overlay: how much, in solid pixels, and where.
  const ink = () =>
    page(`(() => {
      const { width: w, data: d } = seen();
      let sum = 0, l = 1e9, t = 1e9, r = -1, b = -1;
      for (let i = 3, n = 0; i < d.length; i += 4, n++) if (d[i]) {
        const x = n % w, y = (n / w) | 0;
        sum += d[i];
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
      return { much: Math.round(sum / 255), box: r < 0 ? null : [l, t, r, b] };
    })()`);
  // Waits until what is drawn passes the test. A busy computer may take seconds for a picture; `meanwhile` is done between
  // two looks.
  async function comes(test, meanwhile, seconds = 10) {
    let now = null;
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) {
      now = await ink();
      if (test(now)) return true;
      if (meanwhile) await meanwhile();
    }
    console.log('      what is there instead:', JSON.stringify(now));
    return false;
  }
  return {
    pet: () => page('(() => { const p = overlay.pointerPet.pet; return p && { x: p.x, y: p.y, act: p.act, id: p.spec.id }; })()'),
    inked: async () => (await ink()).much,
    gone: () => comes((now) => !now.box),
    shows: (more) => comes((now) => now.much > more),
    fades: (to, meanwhile) => comes((now) => now.much < to, meanwhile)
  };
};
