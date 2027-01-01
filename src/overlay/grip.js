// See src/main/grip.js.
(function () {
  const api = window.meowAPI, BUTTON = [0, 2, 1]; // the web counts left, middle, right; the app left, right, middle
  const say = (type) => (e) => {
    e.preventDefault();
    api.felt({ type, button: BUTTON[e.button] });
  };
  window.addEventListener('mousedown', say('down'));
  window.addEventListener('mouseup', say('up'));
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  // Where the system's arrow is gone the pet on the pointer shows what there is to show; otherwise it becomes a hand.
  const dress = (s) => document.body.classList.toggle('hand', !s.enabled || s.pointerMode === 'own');
  api.getSettings().then(dress);
  api.onSettingsUpdated(dress);
})();
