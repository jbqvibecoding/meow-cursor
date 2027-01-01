// What both pointer scenes look at.
exports.near = (a, b, far) => Math.hypot(a.x - b.x, a.y - b.y) < far;
exports.screens = (W, H, full = false) => [
  { at: [0, 0, W, H], work: [0, 0, W, H - 48], bar: [0, H - 48, W, 48], edge: 'bottom', autohide: false, icons: [], exact: true, full }
];
exports.look = (page) => ({
  pet: () => page('(() => { const p = overlay.pointerPet.pet; return p && { x: p.x, y: p.y, act: p.act, id: p.spec.id }; })()'),
  // How much of the overlay one can see, in solid pixels.
  inked: () =>
    page(`(() => { const c = document.getElementById('overlayCanvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; return Math.round(n / 255); })()`)
});
