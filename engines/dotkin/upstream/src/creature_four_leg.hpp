#pragma once

// The four-legged body type: one skeleton and one set of parts for cats, hamsters, capybaras,
// dogs, rabbits and so on. A creature is only the numbers in a FourLeg; see creature_recipes.hpp.
//
// Units: the black cat is about 100 tall. x = the creature's left, y = up from the floor, z = forward.
// Everything is given for the left side and mirrored.

#include "creature_base.hpp"

namespace cat {
namespace creature {

// One cross-section of the body.
struct Ring { float z, y, tall, wide; };

// A leg, from the top down. joint = {forward, up}: hip, knee, ankle, toes (front: shoulder, elbow, wrist, toes).
struct LegPlan {
    std::array<Vec2, 4> joint;
    std::array<float, 4> thick;
    float topSide, footSide;   // how far from the middle the leg starts and stands
    Vec3 paw;                  // half width, half height, half length
    float crease;              // how clearly the thigh shows on the body, 0 to 1
};

struct HeadPlan {
    Vec3 at, size;
    float neck;                  // neck thickness; 0 = the head sits straight on the body
    Vec3 cheekAt; float cheek;   // round cheeks; 0 = none
    Vec3 noseFrom, noseFromSize; // the muzzle runs from here
    Vec3 noseTo, noseToSize;     // to here; size 0 = none
    float melt = 0.9f;           // how much of the head's underside melts into the neck
    bool oneFace = false;        // the muzzle is part of the head: no line round it, which would cross a painted mouth
};

// An ear grows from a point on the head, first along dir, then bending toward bend.
struct EarPlan {
    Vec3 at, dir, bend, face;
    float length;
    std::array<Vec2, 3> ring;    // {half width, half thickness} at the root, middle and tip
    Vec3 apart{};                // moves the left ear this way and the right one the opposite way
};

struct TailPlan {
    std::array<Vec3, 4> path;    // a smooth curve through space, root to tip
    float root, tip;             // thickness; 0 = no tail
    float bush = 0.0f;           // how much thicker it is in between, 0 = not at all
};

struct FourLeg {
    const char* name;
    float size;                  // overall
    std::array<Ring, 3> body;    // rump, middle, chest
    LegPlan front, back;
    HeadPlan head;
    EarPlan ear;
    TailPlan tail;
    Vec2 step{1.6f, 1.6f};       // {front, back} feet: the right one stands this much ahead, the left one behind,
                                 // so all four show from the side
};

namespace four_leg {

inline Vec3 Cubic(const std::array<Vec3, 4>& p, float t) {
    return Lerp(QuadBezier(p[0], p[1], p[2], t), QuadBezier(p[1], p[2], p[3], t), t);
}

// A smooth run from a to c that passes through b half way.
inline float Through(float a, float b, float c, float t) {
    const float k = 2.0f * b - 0.5f * (a + c), u = 1.0f - t;
    return a * u * u + 2.0f * k * u * t + c * t * t;
}

}  // namespace four_leg

// Three directions a part is turned to.
struct Basis {
    Vec3 x{1.0f, 0.0f, 0.0f}, y{0.0f, 1.0f, 0.0f}, z{0.0f, 0.0f, 1.0f};
    Vec3 operator*(const Vec3& v) const { return x * v.x + y * v.y + z * v.z; }
};

// Where every part of a creature is at one moment. Standing() gives its own shape; an animation moves these
// (creature_motion.hpp). Left first: legs are front left, front right, back left, back right.
struct Stance {
    static constexpr int kBodyEggs = 8, kTailPoints = 21;
    struct Leg {
        std::array<Vec3, 4> joint;   // hip, knee, ankle, toes
        Basis paw;
    };
    std::array<Vec3, kBodyEggs> body;    // rump to chest
    std::array<float, kBodyEggs> plump;  // 1 = its own size
    Basis spine;
    Vec3 head;
    Basis headTurn;
    std::array<Basis, 2> ear;
    std::array<float, 2> lid{1.0f, 1.0f};   // each eye on its own: 1 = as open as the face says, 0 = shut
    float load = 0.0f, loadTurn = 0.0f;     // 1 = his eyes are loading rings; how far round the gap is, 0 to 1
    float yawn = 0.0f, glad = 0.0f;         // the mouth: 1 = wide open; shut eyes: 1 = squeezed, curved upward
    float aloft = 0.0f;                     // how high he floats, 0 = he stands on the floor
    float plain = 0.0f;                     // 1 = without his inner lines
    float tucked = 0.0f;                    // 1 = curled up: the markings of its chest, belly and inner legs are out of sight
    std::array<Leg, 4> leg;
    std::array<Vec3, kTailPoints> tail;
};

inline Stance Standing(const FourLeg& c) {
    const float z = c.size;
    Stance st{};
    for (int i = 0; i < Stance::kBodyEggs; ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(Stance::kBodyEggs - 1);
        const auto through = [&](float Ring::*f) { return four_leg::Through(c.body[0].*f, c.body[1].*f, c.body[2].*f, t) * z; };
        st.body[static_cast<size_t>(i)] = {0.0f, through(&Ring::y), through(&Ring::z)};
        st.plump[static_cast<size_t>(i)] = 1.0f;
    }
    st.head = c.head.at * z;
    for (size_t n = 0; n < 4; ++n) {
        const LegPlan& leg = n < 2 ? c.front : c.back;
        const float side = n % 2 == 0 ? 1.0f : -1.0f, step = n < 2 ? c.step.x : c.step.y;
        const float top = leg.joint[0].y, foot = leg.joint[3].y;
        for (size_t i = 0; i < 4; ++i) {
            const float down = Clamp((top - leg.joint[i].y) / std::max(top - foot, 1.0f), 0.0f, 1.0f);
            st.leg[n].joint[i] = Vec3{side * Lerp(leg.topSide, leg.footSide, down), leg.joint[i].y, leg.joint[i].x - side * step * down} * z;
        }
    }
    for (int i = 0; i < Stance::kTailPoints; ++i) {
        st.tail[static_cast<size_t>(i)] = four_leg::Cubic(c.tail.path, static_cast<float>(i) / static_cast<float>(Stance::kTailPoints - 1)) * z;
    }
    return st;
}

namespace four_leg {

inline void AddLeg(Shapes& s, int part, const LegPlan& leg, const Stance::Leg& at, float z) {
    const std::array<Vec3, 4>& j = at.joint;
    const auto r = [&](size_t i) { return leg.thick[i] * z; };
    const int knee = s.Bone(part, j[0], r(0), j[1], r(1), 0.0f);
    const int ankle = s.Bone(part, j[1], r(1), j[2], r(2), 0.35f * r(1), knee);   // knee: a little give
    s.Bone(part, j[2], r(2), j[3], r(3), 0.45f * r(2), ankle);                    // ankle: tight, so it shows
    const Vec3 paw = leg.paw * z;
    const int p = s.Egg(part, j[3] + at.paw * Vec3{0.0f, 0.96f * paw.y - leg.joint[3].y * z, 0.15f * paw.z},
                        at.paw.x, at.paw.y, at.paw.z, paw, true);
    s.Link(part, p, p, 0.30f * r(3));
    s.Join(part, kBody, Lerp(j[0], j[1], 0.35f), 1.25f * r(0), 0.55f * r(0), leg.crease);
}

// turn = how the head is turned; own = how this ear is laid back or folded out on the head.
inline void AddEar(Shapes& s, int part, const EarPlan& e, const Vec3& head, const Basis& turn, const Basis& own, float side, float z) {
    const auto mirror = [&](const Vec3& v) { return Vec3{v.x * side, v.y, v.z}; };
    const Vec3 dir = turn * (own * Normalize(mirror(e.dir)));
    const Vec3 face = turn * (own * Normalize(mirror(e.face)));
    const Vec3 bend = turn * (own * mirror(e.bend));
    const Vec3 root = head + turn * ((mirror(e.at) + e.apart * side) * z);
    Vec3 at = root;
    constexpr int kSteps = 9;
    int last = -1;
    for (int i = 0; i <= kSteps; ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(kSteps);
        const Vec3 along = Normalize(dir + bend * t, dir);
        const Vec3 wide = Normalize(Cross(along, face), {1.0f, 0.0f, 0.0f});
        const Vec3 thick = Normalize(Cross(wide, along), {0.0f, 0.0f, 1.0f});
        const float hw = Through(e.ring[0].x, e.ring[1].x, e.ring[2].x, t) * z;
        const float ht = Through(e.ring[0].y, e.ring[1].y, e.ring[2].y, t) * z;
        const int now = s.Egg(part, at, wide, along, thick, {hw, std::min(hw, ht), ht});
        if (last >= 0) s.Link(part, last, now);
        last = now;
        at = at + along * (e.length * z / static_cast<float>(kSteps));
    }
    s.Join(part, kHead, root, 1.1f * e.ring[0].x * z, 1.6f * z);
}

}  // namespace four_leg

// The plain pose for checking a creature's shape, the four-legged T-pose: standing square, front legs
// straight down, feet apart, tail straight out behind. The back legs keep the bend they are built with.
inline FourLeg Square(FourLeg c) {
    c.step = {};
    for (Vec2& j : c.front.joint) j.x = c.front.joint[3].x;
    c.front.topSide += 1.0f;
    c.front.footSide += 1.6f;
    c.back.footSide = c.front.footSide - 1.2f;   // as on a real animal, the back feet stand straight behind the front ones
    if (c.tail.root > 0.0f) {
        float length = 0.0f;
        for (int i = 0; i < 16; ++i) {
            const Vec3 a = four_leg::Cubic(c.tail.path, static_cast<float>(i) / 16.0f), b = four_leg::Cubic(c.tail.path, static_cast<float>(i + 1) / 16.0f);
            length += Length(b - a);
        }
        const Vec3 root = c.tail.path[0], back = Normalize({0.0f, -0.14f, -1.0f});
        for (size_t i = 0; i < 4; ++i) c.tail.path[i] = root + back * (length * static_cast<float>(i) / 3.0f);
    }
    return c;
}

// Puts a creature together from where its parts are. Call s.Begin first.
inline void Build(Shapes& s, const FourLeg& c, const Stance& st) {
    const float z = c.size;

    // Body, then the neck up to the head.
    int last = -1;
    for (int i = 0; i < Stance::kBodyEggs; ++i) {
        const size_t n = static_cast<size_t>(i);
        const float t = static_cast<float>(i) / static_cast<float>(Stance::kBodyEggs - 1);
        const auto through = [&](float Ring::*f) { return four_leg::Through(c.body[0].*f, c.body[1].*f, c.body[2].*f, t) * z * st.plump[n]; };
        const float tall = through(&Ring::tall), wide = through(&Ring::wide);
        const int now = s.Egg(kBody, st.body[n], st.spine.x, st.spine.y, st.spine.z, {wide, tall, 0.5f * (tall + wide)}, true);
        s.Link(kBody, last < 0 ? now : last, now);
        last = now;
    }
    const Vec3 head = st.head, chest = st.body[Stance::kBodyEggs - 1];
    if (c.head.neck > 0.0f) {
        const float r = c.head.neck * z;
        s.Bone(kBody, Lerp(chest, head, 0.12f), std::max(r, 0.80f * c.body[2].wide * z), Lerp(chest, head, 0.8f), r, 5.0f * z);
    }

    four_leg::AddLeg(s, kLegFL, c.front, st.leg[0], z);
    four_leg::AddLeg(s, kLegFR, c.front, st.leg[1], z);
    four_leg::AddLeg(s, kLegBL, c.back, st.leg[2], z);
    four_leg::AddLeg(s, kLegBR, c.back, st.leg[3], z);

    // Head, cheeks and muzzle.
    const HeadPlan& h = c.head;
    const Basis& turn = st.headTurn;
    const auto egg = [&](int part, const Vec3& at, const Vec3& radius) { return s.Egg(part, at, turn.x, turn.y, turn.z, radius); };
    const int skull = egg(kHead, head, h.size * z);
    s.Link(kHead, skull, skull);
    if (h.cheek > 0.0f) {
        const Vec3 at = h.cheekAt * z;
        const int l = s.Ball(kHead, head + turn * at, h.cheek * z);
        const int r = s.Ball(kHead, head + turn * Vec3{-at.x, at.y, at.z}, h.cheek * z);
        s.Link(kHead, l, r, 5.0f * z);
    }
    s.Join(kHead, kBody, Lerp(chest, head, 0.6f), h.melt * h.size.y * z, 3.5f * z);
    if (h.noseToSize.x > 0.0f) {
        const Vec3 from = head + turn * (h.noseFrom * z), to = head + turn * (h.noseTo * z);
        const int part = h.oneFace ? kHead : kMuzzle;
        const int a = egg(part, from, h.noseFromSize * z);
        const int mid = egg(part, Lerp(from, to, 0.5f), Lerp(h.noseFromSize, h.noseToSize, 0.5f) * z);
        const int b = egg(part, to, h.noseToSize * z);
        s.Link(part, a, mid, h.oneFace ? 4.5f * z : 0.0f);
        s.Link(part, mid, b, h.oneFace ? 4.5f * z : 0.0f);
        if (!h.oneFace) s.Join(kMuzzle, kHead, from, 0.9f * h.noseFromSize.y * z, 4.5f * z);
    }
    four_leg::AddEar(s, kEarL, c.ear, head, turn, st.ear[0], 1.0f, z);
    four_leg::AddEar(s, kEarR, c.ear, head, turn, st.ear[1], -1.0f, z);

    if (c.tail.root > 0.0f) {
        last = -1;
        for (int i = 0; i < Stance::kTailPoints; ++i) {
            const float t = static_cast<float>(i) / static_cast<float>(Stance::kTailPoints - 1);
            const int now = s.Ball(kTail, st.tail[static_cast<size_t>(i)], Lerp(c.tail.root, c.tail.tip, t) * (1.0f + c.tail.bush * std::sin(kPi * Clamp(1.15f * t, 0.0f, 1.0f))) * z);
            s.Link(kTail, last < 0 ? now : last, now);
            last = now;
        }
        s.Join(kTail, kBody, st.tail[0], 1.6f * c.tail.root * z, 0.9f * c.tail.root * z);
    }
    if (st.yawn > 0.0f) {   // the jaw comes down out of the round of the head. Last of all: the other eggs keep their numbers
        const int jaw = egg(kHead, head + turn * (Vec3{0.0f, -8.0f - 5.5f * st.yawn, 8.5f + 0.8f * st.yawn} * z), Vec3{8.6f, 8.0f, 8.6f} * ((0.55f + 0.45f * Smoothstep(0.0f, 0.4f, st.yawn)) * z));
        s.Link(kHead, skull, jaw, 5.0f * z);
    }
}

inline void BuildFourLeg(Shapes& s, const FourLeg& c, float yaw) {
    s.Begin(yaw);
    Build(s, c, Standing(c));
}

// Draws a standing four-legged creature into premultiplied BGRA pixels.
inline void RenderFourLeg(uint32_t* pixels, int w, int h, const FourLeg& c, float yaw, const RenderOpts& opts,
                          const Look& look = {}) {
    thread_local Shapes shapes;
    BuildFourLeg(shapes, c, yaw);
    shapes.Render(pixels, w, h, opts, look);
}

}  // namespace creature
}  // namespace cat
