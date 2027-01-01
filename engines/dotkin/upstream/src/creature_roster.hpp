#pragma once

// Every pet of Dotkin. The tray menu, the settings and the island page all read this list, so a new pet is one line here.
// A new animal from skills/dotkin-creature: `node make.mjs app animals/fox.json` writes src/creature_fox_numbers.hpp. Include
// that here and add the line
//     {"fox", "Fox", [](int luck) -> OnScreen* { return new common::Live{fox::kNumbers, fox::kColours, fox::kColourCount, luck}; }, fox::kColours, fox::kColourCount},
// How it lives on the island (its bed, its temper, the colours of the controls) is in src/home/pets.js; without an entry
// there it gets plain ones.

#include "creature_common_live.hpp"
#include "creature_miko_live.hpp"
#include "creature_fox_numbers.hpp"
#include "creature_dog_numbers.hpp"
#include "creature_rabbit_numbers.hpp"
#include "creature_hamster_numbers.hpp"
#include "creature_capybara_numbers.hpp"
#include "creature_void_eater_live.hpp"

namespace cat {
namespace creature {

struct Kind {
    const char* key;                        // in the settings, never changes
    const char* name;                       // what people read
    OnScreen* (*make)(int luck);            // luck: another number at every start
    const ColourSet* colours = nullptr;     // only for a creature that comes in several colours; the first is its own
    int colourCount = 0;
};

inline constexpr Kind kRoster[] = {
    {"void_eater", "VOID EATER", [](int) -> OnScreen* { return new void_eater::Live{}; }},
    {"miko", "Miko", [](int luck) -> OnScreen* { return new miko::Live{luck}; }},
    {"fox", "Fox", [](int luck) -> OnScreen* { return new common::Live{fox::kNumbers, fox::kColours, fox::kColourCount, luck}; }, fox::kColours, fox::kColourCount},
    {"dog", "Dog", [](int luck) -> OnScreen* { return new common::Live{dog::kNumbers, dog::kColours, dog::kColourCount, luck}; }, dog::kColours, dog::kColourCount},
    {"rabbit", "Rabbit", [](int luck) -> OnScreen* { return new common::Live{rabbit::kNumbers, rabbit::kColours, rabbit::kColourCount, luck}; }, rabbit::kColours, rabbit::kColourCount},
    {"hamster", "Hamster", [](int luck) -> OnScreen* { return new common::Live{hamster::kNumbers, hamster::kColours, hamster::kColourCount, luck}; }, hamster::kColours, hamster::kColourCount},
    {"capybara", "Capybara", [](int luck) -> OnScreen* { return new common::Live{capybara::kNumbers, capybara::kColours, capybara::kColourCount, luck}; }, capybara::kColours, capybara::kColourCount},
#ifdef DOTKIN_STAND_INS
    DOTKIN_STAND_INS
#endif
};
inline constexpr int kRosterCount = static_cast<int>(sizeof(kRoster) / sizeof(kRoster[0]));

}  // namespace creature
}  // namespace cat
