// The bridge between dotkin's animals and this app, compiled to src/pets/wasm/dotkin.wasm.
//
// It comes from upstream/src/home/home.cpp (the page where the animals are at home) and keeps its idea: an animal only
// knows a pointer, so whoever moves that pointer leads it. Changed from the original: more places for animals, places
// are screen pixels at any size instead of island units, the animal can be told that it is carried or small, and the
// wheel takes real notches. Everything under upstream/ is unmodified; only while compiling, scripts/build-engines.js turns
// one default in a copy of it (every animal casts a shadow) into the switch gShadows. See LICENSE: not for sale.
#include "creature_roster.hpp"
#include "page.hpp"

namespace {
using cat::creature::kRoster;
constexpr int kHere = 16;
cat::creature::OnScreen* gWho[kHere]{};
float gAt[kHere][2]{};
char gText[4096];

struct Writer {
    char* to = gText;
    void operator()(const char* s) {
        while (*s && to < gText + sizeof(gText) - 1) *to++ = *s++;
        *to = 0;
    }
    void Hex(cat::creature::Rgb c) {
        const char* const d = "0123456789ABCDEF";
        const char s[] = {d[c.r >> 4], d[c.r & 15], d[c.g >> 4], d[c.g & 15], d[c.b >> 4], d[c.b & 15], 0};
        (*this)(s);
    }
};
bool Here(int who) { return who >= 0 && who < kHere && gWho[who]; }
}  // namespace

extern "C" {
// Every animal there is, one a line:  key|name|colour key:colour name:RRGGBB,...      (no colours: it has one look only)
EXPORT("roster") const char* Roster() {
    Writer say;
    for (const auto& k : kRoster) {
        say(k.key), say("|"), say(k.name), say("|");
        for (int i = 0; i < k.colourCount; ++i) {
            if (i) say(",");
            say(k.colours[i].key), say(":"), say(k.colours[i].name), say(":"), say.Hex(k.colours[i].shown);
        }
        say("\n");
    }
    return gText;
}
// Everything there is to wear, one a line:  key|name|place
EXPORT("wardrobe") const char* Wardrobe() {
    static constexpr const char* kNames[] = {"neck", "head", "face"};
    Writer say;
    for (const auto& i : cat::creature::kWardrobe) say(i.key), say("|"), say(i.name), say("|"), say(kNames[i.place]), say("\n");
    return gText;
}
// A free place for one more animal, or -1.
EXPORT("room") int Room() {
    for (int i = 0; i < kHere; ++i)
        if (!gWho[i]) return i;
    return -1;
}
// x and y = the pointer in pixels, kind = its line in the roster.
EXPORT("arrive") void Arrive(int who, int kind, float x, float y, int luck) {
    if (who < 0 || who >= kHere || kind < 0 || kind >= cat::creature::kRosterCount) return;
    delete gWho[who];
    gWho[who] = kRoster[kind].make(luck);
    gWho[who]->Reset(x, y);
    gAt[who][0] = x;
    gAt[who][1] = y;
}
EXPORT("leave") void Leave(int who) {
    if (!Here(who)) return;
    delete gWho[who];
    gWho[who] = nullptr;
}
EXPORT("dress") void Dress(int who, int neck, int head, int face, int colour) {
    if (!Here(who)) return;
    gWho[who]->Wear({neck, head, face});
    gWho[who]->Colour(colour);
}
// size = pixels for one unit of the animal (it is about 90 tall), dpi = screen scaling
EXPORT("lead") void Lead(int who, float dt, float x, float y, float size, float dpi) {
    if (!Here(who)) return;
    gAt[who][0] = x;
    gAt[who][1] = y;
    gWho[who]->Update(dt, x, y, size, dpi);
}
// 1 = the right button (right paw), 2 = the wheel button (both paws), 5 and 6 = the computer is busy and done,
// 7 and 8 = the left button goes down and comes up
EXPORT("touch") void Touch(int who, int what) {
    if (!Here(who)) return;
    cat::creature::OnScreen& it = *gWho[who];
    const float x = gAt[who][0], y = gAt[who][1];
    if (what == 1) it.RightDown(x, y);
    else if (what == 2) it.MiddleDown(x, y);
    else if (what == 5 || what == 6) it.SetBusy(what == 5);
    else if (what == 7) it.LeftDown(x, y);
    else if (what == 8) it.LeftUp();
}
EXPORT("wheel") void Wheel(int who, float notches) { if (Here(who)) gWho[who]->Wheel(notches); }
EXPORT("small") void Small(int who, int on) { if (Here(who)) gWho[who]->SetSmall(on != 0); }
EXPORT("eat") void Eat(int who, float much, float low) { if (Here(who)) gWho[who]->Eat(much, low); }
EXPORT("stroke") void Stroke(int who, float much, float lean) { if (Here(who)) gWho[who]->Stroke(much, lean); }
// 0 = half of how wide its head is, 1 = how high, 2 = how far in front its middle is
EXPORT("head") float Head(int who, int what) {
    if (!Here(who)) return 0.0f;
    const cat::Vec3 at = gWho[who]->Head();
    return what == 0 ? at.x : what == 1 ? at.y : at.z;
}
// 0 and 1: where its middle stands on the screen, 2: nothing but breathing to see, 3: which way it looks,
// 4: pixels for one unit just now, 5: seconds since the pointer last did something
EXPORT("tell") float Tell(int who, int what) {
    if (!Here(who)) return 0.0f;
    const cat::creature::OnScreen& it = *gWho[who];
    return what == 0 ? it.X() : what == 1 ? it.Y() : what == 2 ? (it.Calm() ? 1.0f : 0.0f) : what == 3 ? it.Yaw() : what == 4 ? it.Scale() : it.StillFor();
}
// What it does right now, for tests.
EXPORT("doing") const char* Doing(int who) { return Here(who) ? gWho[who]->DoingNow() : ""; }
// A picture w by h with the animal's middle on the floor at ox, oy. bigger = drawn larger than it stands, turned = the
// ground is turned by so much, shadow = on the ground below it (in the air, or carried, there is none).
EXPORT("picture") const uint32_t* Picture(int who, int w, int h, float ox, float oy, float bigger, float turned, int shadow) {
    px.assign(static_cast<size_t>(w) * static_cast<size_t>(h), 0u);
    if (Here(who)) {
        cat::gShadows = shadow != 0;
        gWho[who]->Seen(turned, bigger);
        gWho[who]->Render(px.data(), w, h, ox, oy);
        cat::gShadows = true;
    }
    return Out();
}
// Its head alone from the front, its middle at x, y; half = pixels for half of it
EXPORT("face") const uint32_t* Face(int who, int w, int h, float x, float y, float half, int edge) {
    px.assign(static_cast<size_t>(w) * static_cast<size_t>(h), 0u);
    if (Here(who)) gWho[who]->Face(px.data(), w, h, x, y, half, edge != 0);
    return Out();
}
}  // extern "C"
