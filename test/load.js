// The parts of the app that need no window, for tests: the same scripts the pages load, in the same order.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const script = (name) => require(path.join(SRC, name));

let loading = null;
// Resolves to Pets with every engine loaded. The plush pets move here, but are not drawn: that takes WebGL.
function loadPets() {
  if (!loading) {
    for (const f of ['shared/interactions.js', 'shared/stateMachine.js', 'pets/engine.js']) script(f);
    globalThis.MeowPets = script('shared/pets.js');
    const { Pets } = globalThis;
    Pets.useFetch(async (name) => fs.readFileSync(path.join(SRC, 'pets', 'wasm', `${name}.wasm`)));
    for (const name of ['clay', 'puwpet', 'dotkin', 'schnauzer', 'catalog']) script(`pets/${name}.js`);
    globalThis.DeskModel = script('shared/deskModel.js');
    globalThis.Almanac = script('shared/almanac.js');
    for (const name of ['effects', 'brain', 'resident', 'world', 'windows', 'social', 'prey', 'toys', 'home', 'music', 'notes', 'files', 'season']) script(`dock/${name}.js`);
    loading = (async () => {
      for (const name of Pets.ORDER) await Pets.load(name);
      return Pets;
    })();
  }
  return loading;
}

// The same numbers on every run.
function dice(seed = 7) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

module.exports = { loadPets, script, dice, SRC };
