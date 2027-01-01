# Pet engines

Three pet engines from other repositories, compiled to WebAssembly for this app. `upstream/` holds their files **unmodified**;
everything written for this app is beside it.

| Engine | Pets | From | Commit | Licence |
|---|---|---|---|---|
| `dotkin/` | VOID EATER, Miko, fox, dog, rabbit, hamster, capybara | [dotkin](https://github.com/jbqvibecoding/dotkin) `src/` | `cd96fd84b30e9c0c994e70953b9bf510a6fc188f` | **No-Sale** – see `dotkin/LICENSE` |
| `schnauzer/` | the schnauzer with its ball | [pet-cursor-win](https://github.com/jbqvibecoding/pet-cursor-win) `src/` | `5a8266cdec25639a5c9ffb00c949f051dd09b778` | MIT |
| `puwpet/` | Siamese, black, orange and tuxedo cat, corgi, husky | [puwpet](https://github.com/jbqvibecoding/puwpet) `src/` | `ef73061ecabd4d45dc81c80ae17cd30c23d87c11` | MIT |

The clay pets are this app's own (`src/shared/petRenderer.js`).

- `dotkin/bridge.cpp` is derived from dotkin's `src/home/home.cpp` and is under dotkin's licence. dotkin may not be sold or
  be part of anything that is sold. `PACKS=mit` packages the app without it.
- `schnauzer/src/dog.rs` is the frame loop of pet-cursor-win's `src/win32/app.rs` without Windows.
- `puwpet/src/lib.rs` hands the skeleton to the page; `src/pets/puwpet-shader.js` is `upstream/cat.hlsl` in WebGL2's language.

`npm run build:engines` compiles them into `src/pets/wasm/`. The compiled files are in the repository.
`cargo test --release` in `schnauzer/` and `puwpet/` runs upstream's own tests.
