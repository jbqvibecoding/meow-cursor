// Every pet of every engine in one list. The clay pets keep their own catalog (src/shared/pets.js); the others come from
// whichever engines are in this build.
(function (globalScope) {
  const { Pets, MeowPets } = globalScope;
  const ORDER = ['clay', 'puwpet', 'dotkin', 'schnauzer'];
  const STYLES = {
    clay: { labelZh: '软陶', labelEn: 'Clay' },
    puwpet: { labelZh: '3D 毛绒', labelEn: '3D plush' },
    dotkin: { labelZh: 'Dotkin', labelEn: 'Dotkin' },
    schnauzer: { labelZh: '雪纳瑞', labelEn: 'Schnauzer' }
  };
  const others = ORDER.flatMap((name) => (Pets.ENGINES[name] && Pets.ENGINES[name].specs) || []);
  const all = MeowPets.BUILTIN_PETS.concat(others);

  // Settings keep a pet by its id. An id of an engine that is not in this build falls back to the first pet.
  function find(id, customPets) {
    return others.find((p) => p.id === id) || MeowPets.getPetById(id, customPets);
  }

  Object.assign(Pets, { all, others, find, STYLES, ORDER: ORDER.filter((n) => n === 'clay' || others.some((p) => p.engine === n)) });
})(typeof window !== 'undefined' ? window : globalThis);
