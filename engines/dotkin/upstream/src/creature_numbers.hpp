#pragma once

// Reads one animal from a list of numbers, in the order in which skills/dotkin-creature/make.mjs writes them. The page on
// which an animal is designed and the app read the same list, so an animal looks the same in both.

#include "creature_moves.hpp"

namespace cat {
namespace creature {

// own = whose own moves it has: 0 = only the ones that all animals share, 1 = Miko's.
inline void ReadNumbers(const float* p, Animal& a, moves::Temper& temper, int& own) {
    const auto f = [&] { return *p++; };
    const auto v2 = [&] { const float a = f(), b = f(); return Vec2{a, b}; };
    const auto v3 = [&] { const float a = f(), b = f(), c = f(); return Vec3{a, b, c}; };
    const auto rgb = [&] { const Vec3 c = v3(); return Rgb{static_cast<uint8_t>(c.x), static_cast<uint8_t>(c.y), static_cast<uint8_t>(c.z)}; };
    a = Animal{};
    FourLeg& c = a.body;
    c.name = "";
    c.size = f();
    for (Ring& r : c.body) { r.z = f(); r.y = f(); r.tall = f(); r.wide = f(); }
    for (LegPlan* l : {&c.front, &c.back}) {
        for (Vec2& j : l->joint) j = v2();
        for (float& t : l->thick) t = f();
        l->topSide = f(); l->footSide = f(); l->paw = v3(); l->crease = f();
    }
    HeadPlan& h = c.head;
    h.at = v3(); h.size = v3(); h.neck = f(); h.cheekAt = v3(); h.cheek = f(); h.noseFrom = v3(); h.noseFromSize = v3(); h.noseTo = v3(); h.noseToSize = v3(); h.melt = f();
    c.ear.at = v3(); c.ear.dir = v3(); c.ear.bend = v3(); c.ear.face = v3(); c.ear.length = f();
    for (Vec2& r : c.ear.ring) r = v2();
    for (Vec3& t : c.tail.path) t = v3();
    c.tail.root = f(); c.tail.tip = f();
    c.step = v2();
    a.earsTogether = f();
    a.look.fill = rgb(); a.look.line = rgb(); a.look.edge = rgb();
    a.look.shadeFar = false; a.look.firm = 1.0f; a.look.lineWidth = 1.25f;
    for (int n = static_cast<int>(f()); n > 0; --n) { Marking m{}; m.at = v3(); m.size = v3(); m.color = rgb(); m.where = static_cast<int>(f()); const int how = static_cast<int>(f()); m.both = how & 1; m.strokes = how & 2; a.markings.push_back(m); }
    for (int n = static_cast<int>(f()); n > 0; --n) { Spot s{}; s.at = v3(); s.out = f(); s.up = f(); s.size = v2(); s.color = rgb(); s.both = f() > 0.5f; const float kind = f(); s.eye = kind > 0.5f; s.shine = kind > 1.5f; s.bow = f(); a.face.push_back(s); }
    for (const Spot& s : a.face) if (s.bow != 0.0f) c.head.oneFace = true;
    for (float* x : {&temper.pace, &temper.step, &temper.bounce, &temper.sway, &temper.ears, &temper.tail, &temper.wag, &temper.hop}) *x = f();
    a.look.outlineWidth = f(); const float rr = f(), rg = f(), rb = f(); a.look.outline = {static_cast<uint8_t>(rr), static_cast<uint8_t>(rg), static_cast<uint8_t>(rb)};
    a.sleepy = f(); a.body.tail.bush = f(); a.hair = f(); a.hollow = f(); a.inside = rgb(); a.deep = rgb(); own = static_cast<int>(f());
}

}  // namespace creature
}  // namespace cat
