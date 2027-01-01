// The animals at home, for home.html. Each one is the same as in the app: it follows a pointer. Only that at home nobody
// holds the mouse; the page moves an invisible pointer for each of them, and it goes for a walk.
#include "creature_roster.hpp"
#include "page.hpp"

namespace {
using cat::creature::kRoster;
constexpr int kHere = 5;                   // three on the island, one in the mirror, one for small pictures
cat::creature::OnScreen* gWho[kHere]{};
float gAt[kHere][2]{};                     // the pointer of each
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
}  // namespace

extern "C" {
// Every pet there is, one a line:  key|name|colour key:colour name:RRGGBB,...      (no colours: it has one look only)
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
// Places are in units on the ground, x to the right and z toward us. kind = its line in the roster, rested = it has been
// lying around there for so long.
EXPORT("arrive") void Arrive(int who, int kind, float x, float z, float rested, int luck) {
    delete gWho[who];
    gWho[who] = kRoster[kind].make(luck);
    gWho[who]->Reset(x, z * cat::kSinE);
    for (float t = 0.0f; t < rested; t += 0.05f) gWho[who]->Update(0.05f, x, z * cat::kSinE, 1.0f, 1.0f);
}
// What it has on (numbers in the wardrobe, -1 = nothing), and which of its colours
EXPORT("dress") void Dress(int who, int neck, int head, int face, int colour) {
    gWho[who]->Wear({neck, head, face});
    gWho[who]->Colour(colour);
}
EXPORT("lead") void Lead(int who, float dt, float x, float z) {
    gAt[who][0] = x;
    gAt[who][1] = z * cat::kSinE;
    gWho[who]->Update(dt, x, z * cat::kSinE, 1.0f, 1.0f);
}
// What the mouse does in the app: 0 = a click (left paw), 1 = the right button (right paw), 2 = the wheel button (both paws),
// 3 and 4 = the wheel down and up, 5 and 6 = the computer is busy and done, 7 and 8 = the left button goes down and comes up
EXPORT("touch") void Touch(int who, int what) {
    cat::creature::OnScreen& it = *gWho[who];
    const float x = gAt[who][0], y = gAt[who][1];
    if (what == 1) it.RightDown(x, y);
    else if (what == 2) it.MiddleDown(x, y);
    else if (what == 3 || what == 4) it.Wheel(what == 3 ? -1.0f : 1.0f);
    else if (what == 5 || what == 6) it.SetBusy(what == 5);
    else if (what == 7) it.LeftDown(x, y);
    else if (what == 8) it.LeftUp();
    else {
        it.LeftDown(x, y);
        it.LeftUp();
    }
}
// Its head alone from the front, its middle at x, y; half = pixels for half of it
EXPORT("face") const uint32_t* Face(int who, int w, int h, float x, float y, float half, int edge) {
    px.assign(static_cast<size_t>(w) * static_cast<size_t>(h), 0u);
    gWho[who]->Face(px.data(), w, h, x, y, half, edge != 0);
    return Out();
}
// 0 = half of how wide its head is, 1 = how high, 2 = how far in front its middle is
EXPORT("head") float Head(int who, int what) {
    const cat::Vec3 at = gWho[who]->Head();
    return what == 0 ? at.x : what == 1 ? at.y : at.z;
}
EXPORT("eat") void Eat(int who, float much, float low) { gWho[who]->Eat(much, low); }
EXPORT("stroke") void Stroke(int who, float much, float lean) { gWho[who]->Stroke(much, lean); }
// 0 and 1: where its middle stands, 2: nothing but breathing to see, 3: which way it looks
EXPORT("tell") float Tell(int who, int what) { return what == 0 ? gWho[who]->X() : what == 1 ? gWho[who]->Y() / cat::kSinE : what == 3 ? gWho[who]->Yaw() : gWho[who]->Calm() ? 1.0f : 0.0f; }
EXPORT("picture") const uint32_t* Picture(int who, int w, int h, float ox, float oy, float scale, float turned) {
    px.assign(static_cast<size_t>(w) * static_cast<size_t>(h), 0u);
    gWho[who]->Seen(turned, scale);
    gWho[who]->Render(px.data(), w, h, ox, oy);
    return Out();
}
}  // extern "C"
