// See src/main/grip.js.
(function () {
  const api = window.meowAPI, BUTTON = [0, 2, 1]; // the web counts left, middle, right; the app left, right, middle
  const say = (type) => (e) => {
    e.preventDefault();
    if (type === 'menu') api.felt({ type });
    else if (!(api.platform === 'darwin' && e.ctrlKey && e.button === 0)) api.felt({ type, button: BUTTON[e.button] }); // there that is a right click
  };
  window.addEventListener('mousedown', say('down'));
  window.addEventListener('mouseup', say('up'));
  window.addEventListener('contextmenu', say('menu')); // when the system thinks that it is time for one

  // Where the system's arrow is gone the pet on the pointer shows what there is to show; otherwise it becomes a hand.
  const dress = (s) => document.body.classList.toggle('hand', !s.enabled || s.pointerMode === 'own');
  api.getSettings().then(dress);
  api.onSettingsUpdated(dress);
})();
