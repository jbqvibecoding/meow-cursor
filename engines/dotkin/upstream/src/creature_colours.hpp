#pragma once

// The same animal in other colours. Only for a creature that brings its own colour sets: VOID EATER and Miko have one look
// each, and it stays. A set says which colour of its recipe becomes which; whatever it does not name stays as it is.

#include "creature_animal.hpp"

namespace cat {
namespace creature {

struct Dye { Rgb from, to; };
struct ColourSet {
    const char* key;     // in the settings
    const char* name;    // in the app
    Rgb shown;           // the round spot in the app
    std::array<Dye, 8> dyes{};
    int count = 0;
};

// a = the recipe with its first colours; from another set always start from that one.
inline Animal Dyed(Animal a, const ColourSet& set) {
    const auto dye = [&](Rgb& c) {
        for (int i = 0; i < set.count; ++i) {
            const Dye& d = set.dyes[static_cast<size_t>(i)];
            if (d.from.r != c.r || d.from.g != c.g || d.from.b != c.b) continue;
            c = d.to;
            return;
        }
    };
    dye(a.look.fill);
    dye(a.look.line);
    dye(a.look.outline);
    dye(a.inside);
    dye(a.deep);
    for (Marking& m : a.markings) dye(m.color);
    for (Spot& s : a.face) dye(s.color);
    return a;
}

}  // namespace creature
}  // namespace cat
