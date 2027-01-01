#pragma once

// VOID EATER when you shake him. He is a piece of void that only pretends to be a cat, and shaken hard enough he forgets
// to: he wobbles, and his body splashes into black drops. His head stays whole and looks down at what was inside him: the
// old mouse pointer he once ate. When you stop, he is a melted cat, a puddle with a head and two ears; the pointer drops
// on his head and sinks in, and he flows up into a cat again. creature_shake.hpp decides what counts as a shake.
//
// His head, ears and eyes always stay together: he is all black, so eyes on loose drops turn into a face of their own,
// and a scary one.
//
// How it works: his own outline is a field of distances. Making that field thinner melts his legs and tail away first
// and his belly last; drops are circles in the same field, so they run together and pull apart like liquid. His head is
// a second field, his real head seen from the same side, that can be moved, tilted and squashed.

#include "creature_shake.hpp"
#include "creature_void_eater_hover.hpp"

namespace cat {
namespace creature {
namespace void_eater {

// He is being shaken, from on to off. While it still goes on, off is 1e9. There is at least a second between two.
struct Shaken { float on, off; };

inline constexpr float kMeltAt = 0.06f;      // seconds after the shake is noticed: from here he is liquid
inline constexpr float kInPieces = 0.50f;       // at least so long he stays in pieces
inline constexpr float kLandAt = 0.25f, kSinkAt = 0.38f, kRiseAt = 0.62f, kWholeAt = 1.10f;   // after the shaking: the pointer lands on his head, sinks in, he rises, he is a cat

// Places are on the picture, in his units: x to our right, y up from the floor.
struct Drop { Vec2 at{}, r{}; };
struct Liquid {
    static constexpr int kDrops = 12;
    bool on = false;
    std::array<Drop, kDrops> drop{};
    std::array<float, kDrops> out{};   // 0 = still in the part of him it comes from, 1 = at its place
    float thin = 0.0f;                 // how much is melted off his outline
    float grown = 1e3f, bud = 0.0f;    // he grows from the middle outwards: farther out than this, so much more is melted off
    float wide = 1.0f, tall = 1.0f;    // his outline squashed: a puddle is 1.6 wide and 0.12 tall
    float whole = 0.0f;                // 1 = exactly his own outline again
    float jelly = 0.0f, wave = 0.0f;   // his outline wobbles sideways by so much
    float loose = 0.0f;                // 1 = his head has left his body: then this is where its middle is, and how it is tilted and squashed
    Vec2 head{};
    float tilt = 0.0f, headWide = 1.0f, headTall = 1.0f;
    float face = 0.0f;                 // 1 = his face is turned to you, as far as a neck would let him
    Vec2 look{};
    float cross = 0.0f;                // both eyes look at what is between them
    float open = 1.0f;
    Vec2 pointer{};                    // the old mouse pointer
    float pointerTurn = 0.0f, pointerSize = 0.0f;
    float floor = 0.0f;                // how much of him lies on the floor
    float pool = 0.0f;                 // 0 = his own shadow, 1 = one for something round
};

inline Vec2 Mid(Vec2 a, Vec2 b, float t) { return a * (1.0f - t) + b * t; }
// From 0 to 1, a little too far, and back: how soft things arrive. x = 1 is about when it gets there.
inline float Wobbly(float x, float loose = 1.0f) {
    return x <= 0.0f ? 0.0f : 1.0f - std::exp(-4.2f * x / loose) * (std::cos(4.6f * x) + 0.9f / loose * std::sin(4.6f * x));
}

// push: how the mouse throws him about right now, in his units. moved = when the mouse went on its way after the shaking;
// then he is a cat again at once. Call it last; draw with RenderLiquid.
inline Liquid Splash(Rest& m, const Shaken* shaken, int count, float t, Vec2 push = {}, float moved = 1e9f) {
    Liquid q;
    int now = -1;
    for (int i = 0; i < count && shaken[i].on <= t; ++i) now = i;
    if (now < 0) return q;
    const Shaken& k = shaken[now];
    const float end = std::max(k.off + 0.05f, k.on + kInPieces), u = t - k.on, v = t - end;
    const float back = Smoothstep(0.0f, 0.17f, t - std::max(moved, k.on + kMeltAt)), stay = 1.0f - back;

    // Before he melts and after he is whole his inner lines fade. Then nothing happened: chin up, half closed eyes.
    const float whole = std::min(end + kWholeAt, std::max(moved, k.on + kMeltAt) + 0.17f);
    m.plain = Smoothstep(0.0f, 0.9f * kMeltAt, u) * (1.0f - Smoothstep(0.0f, 0.14f, t - whole));
    const float proud = Glide(t - whole, -0.10f, 0.45f, 0.20f, 0.45f) * stay;
    m.pitch -= 9.0f * kDegToRad * proud;
    m.head.y += 1.5f * proud;
    m.face.eyeOpen *= 1.0f - 0.45f * proud;
    if (u < kMeltAt || t >= whole) return q;
    q.on = true;

    // Where each drop comes from is set when he is drawn; here: where it floats, how big it is, where it lands. They are
    // all uneven on purpose, and none make a row under his head: that would be a mouth.
    struct Plan { float x, y, r, land; };
    static constexpr std::array<Plan, Liquid::kDrops> kPlan{{{-33.0f, 40.0f, 12.5f, -20.0f}, {31.0f, 47.0f, 10.5f, 24.0f}, {-20.0f, 11.0f, 13.0f, -32.0f}, {9.0f, 9.0f, 10.0f, 0.0f}, {37.0f, 19.0f, 13.5f, 33.0f},
        {-51.0f, 62.0f, 8.0f, -42.0f}, {47.0f, 72.0f, 9.0f, 43.0f}, {-47.0f, 20.0f, 6.0f, -45.0f}, {-41.0f, 92.0f, 5.6f, -38.0f}, {38.0f, 101.0f, 5.2f, 36.0f}, {-62.0f, 38.0f, 5.8f, -61.0f}, {61.0f, 42.0f, 6.4f, 63.0f}}};
    const float rise = Smoothstep(kRiseAt, kRiseAt + 0.16f, v), gulp = Glide(v, kSinkAt + 0.10f, kSinkAt + 0.17f, 0.05f, 0.09f);
    for (size_t i = 0; i < kPlan.size(); ++i) {
        const Plan& p = kPlan[i];
        const float n = static_cast<float>(i), late = 0.10f + 0.006f * n, out = Wobbly((u - late) / 0.16f, 1.25f) * stay;
        // It floats and is thrown about, the small ones more.
        const float light = 1.6f - 0.05f * p.r;
        Vec2 at = Vec2{p.x, p.y} + Vec2{2.6f * std::sin(5.3f * t + 2.1f * n), 2.8f * std::sin(6.1f * t + 1.3f * n)} + push * light;
        // It falls, spreads on the floor, and runs back into the middle when he rises.
        const float fall = 0.10f + 0.0011f * p.y, f = Clamp(v / fall, 0.0f, 1.0f), flat = Smoothstep(fall - 0.02f, fall + 0.05f, v);
        const float ripple = flat * std::exp(-9.0f * std::max(0.0f, v - fall)) * std::sin(30.0f * std::max(0.0f, v - fall));
        const float gone = i == 3 ? Smoothstep(kRiseAt + 0.16f, kRiseAt + 0.36f, v) : i < 10 ? Smoothstep(kRiseAt + 0.004f * n, kRiseAt + 0.24f, v) : Smoothstep(kRiseAt + 0.16f, kRiseAt + 0.38f, v);
        at = {Lerp(at.x, p.land * (1.0f - 0.85f * gone), Smoothstep(0.0f, 1.0f, f)), Lerp(at.y, 5.0f, f * f)};
        Vec2 r = Vec2{p.r, p.r} * (1.0f + 0.05f * std::sin(7.0f * t + 1.7f * n));
        r = Mid(r, i < 10 ? Vec2{0.8f * p.r + 9.0f, 0.18f * p.r + 5.0f} : Vec2{1.2f * p.r, 0.72f * p.r}, flat);
        r = {r.x * (1.0f + 0.30f * ripple), r.y * (1.0f - 0.35f * ripple)};
        if (i == 3) {   // the middle one holds him up until his legs are there
            const float hump = Smoothstep(kRiseAt, kRiseAt + 0.12f, v);
            at.y += 6.6f * hump;
            r = Mid(r, Vec2{20.0f, 17.0f}, hump);
        }
        const float size = std::max(0.0f, i < 10 ? 1.0f - gone : (1.0f - Smoothstep(0.75f, 1.0f, gone))) * Clamp(out * 1.4f, 0.0f, 1.0f);
        q.drop[i] = {at, r * size};
        q.out[i] = Smoothstep(0.0f, 0.95f, Clamp(out, 0.0f, 1.0f));
    }

    // His own shape: it wobbles and melts away; after the shaking it comes back as a puddle and flows up.
    const float up = Wobbly((v - kRiseAt) / 0.20f, 1.15f), melted = Smoothstep(0.10f, 0.25f, u) * (1.0f - Smoothstep(kRiseAt - 0.10f, kRiseAt, v));
    q.thin = 26.0f * melted * stay;
    q.bud = 11.0f * Smoothstep(kRiseAt - 0.12f, kRiseAt, v) * stay;
    q.grown = Lerp(14.0f, 135.0f, Smoothstep(kRiseAt, kRiseAt + 0.42f, v));
    const float landed = Smoothstep(0.0f, 0.14f, v);
    q.tall = Lerp(1.0f, 0.12f + 0.88f * up, landed * stay);
    q.wide = Lerp(1.0f, 1.0f + 0.62f * (1.0f - up), landed * stay);
    q.whole = std::max({1.0f - Smoothstep(kMeltAt, kMeltAt + 0.04f, u), Smoothstep(kWholeAt - 0.08f, kWholeAt, v), Smoothstep(0.93f, 1.0f, back)});
    q.jelly = (9.0f * Smoothstep(kMeltAt, 0.13f, u) * (1.0f - landed) + 5.0f * Smoothstep(kRiseAt, kRiseAt + 0.10f, v) * (1.0f - Smoothstep(kRiseAt + 0.12f, kWholeAt, v))) * stay;
    q.wave = kTau * 5.0f * t;

    // His head pops up and bobs like a balloon on a string. It drops, squashes, and gives when the pointer lands on it.
    const float pop = Wobbly((u - 0.09f) / 0.17f, 1.3f), drop = Clamp(v / 0.17f, 0.0f, 1.0f), down = Smoothstep(0.13f, 0.21f, v);
    const auto bounce = [&](float at, float quick) { const float x = std::max(0.0f, v - at); return std::exp(-11.0f * x) * std::sin(quick * x); };
    const float squash = 0.55f * bounce(0.15f, 24.0f) + 0.60f * bounce(kLandAt, 26.0f) - 0.10f * gulp;
    q.loose = Smoothstep(0.09f, 0.18f, u) * (1.0f - rise) * stay;
    q.face = Smoothstep(0.08f, 0.24f, u) * (1.0f - Smoothstep(kRiseAt + 0.08f, kWholeAt, v)) * stay;
    q.head = {Lerp(1.8f * std::sin(4.1f * t) + 0.8f * push.x, 0.0f, drop), Lerp(66.0f + 12.0f * pop + 2.6f * std::sin(5.2f * t) + 0.6f * push.y, 19.0f - 5.0f * squash, drop * drop)};
    q.tilt = (9.0f * std::sin(3.7f * t) - 0.9f * push.x) * (1.0f - drop) * kDegToRad;
    q.headWide = Lerp(1.0f, 1.10f + 0.22f * squash, down);
    q.headTall = Lerp(1.0f, 0.86f - 0.30f * squash, down);

    // He looks down at where his body was, up at the pointer that comes down on him, and then at you, with a blink.
    const float you = Smoothstep(kSinkAt + 0.17f, kSinkAt + 0.23f, v), there = Smoothstep(0.05f, 0.15f, v);
    q.look = {0.0f, Lerp(Lerp(-1.0f, 1.0f, there), 0.2f, you)};
    q.cross = Lerp(Lerp(0.35f, 0.7f, there), 0.0f, you);
    q.open = 1.0f - Glide(v, kLandAt - 0.01f, kLandAt + 0.04f, 0.03f, 0.06f) - Glide(v, kSinkAt + 0.11f, kSinkAt + 0.20f, 0.07f, 0.07f);

    // The old pointer hangs where his belly was and turns slowly. When he falls it hops up, lands between his ears and goes under.
    const float hop = Clamp(v / kLandAt, 0.0f, 1.0f), sink = Smoothstep(kSinkAt, kSinkAt + 0.17f, v);
    q.pointer = {Lerp(1.5f * std::sin(4.0f * t) + 0.7f * push.x, 0.0f, hop), Lerp(33.0f + 2.0f * std::sin(5.0f * t) + 0.5f * push.y, 57.0f, hop) + 150.0f * hop * (1.0f - hop) - 5.0f * bounce(kLandAt, 26.0f) - 63.0f * sink};
    q.pointer = Mid(q.pointer, {0.0f, 32.0f}, back);
    q.pointerTurn = (Lerp(-14.0f + 24.0f * std::sin(3.1f * t), 16.0f, Smoothstep(0.0f, 0.22f, v)) - 14.0f * sink) * kDegToRad;
    q.pointerSize = Wobbly((u - 0.10f) / 0.14f) * (1.0f - Smoothstep(kSinkAt + 0.17f, kSinkAt + 0.20f, v)) * stay;
    q.floor = Smoothstep(0.08f, 0.22f, v);
    q.pool = Smoothstep(kMeltAt, 0.22f, u) * (1.0f - Smoothstep(kRiseAt + 0.10f, kRiseAt + 0.40f, v)) * stay;
    return q;
}

// How far a point is from the outline of the old mouse pointer, as Windows has always drawn it. One pixel of it is one
// pixel at his usual size.
inline float PointerSkin(Vec2 p) {
    constexpr float k = 1.0f / 0.65f;
    constexpr std::array<Vec2, 7> c{{{0.0f, 0.0f}, {0.0f, 17.0f}, {4.0f, 13.2f}, {6.7f, 19.3f}, {9.3f, 18.2f}, {6.7f, 12.2f}, {12.0f, 12.2f}}};
    float d = 1e9f, sign = 1.0f;
    for (size_t i = 0, j = c.size() - 1; i < c.size(); j = i++) {
        const Vec2 a = (c[i] + Vec2{-4.6f, -9.4f}) * k, b = (c[j] + Vec2{-4.6f, -9.4f}) * k, e = b + a * -1.0f, w = p + a * -1.0f;
        const float along = Clamp((w.x * e.x + w.y * e.y) / (e.x * e.x + e.y * e.y), 0.0f, 1.0f);
        d = std::min(d, FastHypot(w.x - e.x * along, w.y - e.y * along));
        const bool c1 = p.y >= a.y, c2 = p.y < b.y, c3 = e.x * w.y > e.y * w.x;
        if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) sign = -sign;
    }
    return sign * d;
}

// His shape as numbers instead of a picture, so that a graphics card can draw him at any size.
struct Measured {
    struct Eye { Vec2 at{}, right{}, up{}; float open = 0.0f, happy = 0.0f, lookX = 0.0f, lookY = 0.0f; bool seen = false; };
    int w = 0, h = 0;             // one number per unit
    float x0 = 0.0f, y0 = 0.0f;   // where the first one is; y goes down from the floor
    std::vector<float> far;       // how far from his outline, below zero is inside; exact up to 6 units outside
    std::array<Eye, 2> eye{};     // his left and his right one; places have y up from the floor
};

// out: only measures him, nothing is painted.
inline void RenderLiquid(uint32_t* pixels, int w, int h, float yaw, Rest m, const Liquid& q, const RenderOpts& o, Measured* out = nullptr) {
    if (!q.on && !out) {
        RenderRest(pixels, w, h, yaw, m, o);
        return;
    }
    // From behind he does not look round.
    const float seen = yaw - kTau * std::floor(yaw / kTau + 0.5f);
    m.yaw -= 0.85f * q.face * Clamp(seen, -48.0f * kDegToRad, 48.0f * kDegToRad) * (1.0f - Smoothstep(100.0f * kDegToRad, 150.0f * kDegToRad, std::abs(seen)));
    // his own shape, only to measure it
    static thread_local Shapes s;
    const FourLeg c = Shape(yaw, yaw + m.yaw);
    const Stance st = StanceOf(c, m);
    s.Begin(yaw);
    Build(s, c, st);
    RenderOpts dot = o;
    dot.drawShadow = dot.drawRims = false;
    uint32_t none = 0;
    s.Render(&none, 1, 1, dot, Coat());
    const auto on = [&](const Vec3& p) { const ProjPoint a = ProjectIso(s.Place(p)); return Vec2{a.u, -a.v}; };
    const auto sway = [&](float y) { return q.jelly * std::sin(y / 11.0f - q.wave) * Clamp(y / 60.0f, 0.0f, 1.3f); };
    const auto bent = [&](Vec2 p) { return Vec2{p.x * q.wide + sway(p.y * q.tall), p.y * q.tall}; };

    // His head: between where the rest of him puts it and where it floats on its own.
    const Vec2 nape = on(st.head);
    const float ct = std::cos(q.tilt), sn = std::sin(q.tilt), bend = 1.0f - q.loose;
    const Vec2 hx = Mid({q.wide, 0.0f}, {ct * q.headWide, sn * q.headWide}, q.loose), hy = Mid({0.0f, q.tall}, {-sn * q.headTall, ct * q.headTall}, q.loose);
    const Vec2 hm = Mid({nape.x * q.wide, nape.y * q.tall}, q.head, q.loose);
    const float hdet = hx.x * hy.y - hx.y * hy.x, hsmall = std::min(FastHypot(hx.x, hx.y), FastHypot(hy.x, hy.y));
    const auto onHead = [&](Vec2 p) { const Vec2 a = p - nape, b = hm + hx * a.x + hy * a.y; return Vec2{b.x + bend * sway(b.y), b.y}; };

    // Every drop comes out of a part of him: his body, a leg, a paw, his tail.
    const std::array<Vec3, Liquid::kDrops> from{st.body[6], st.body[1], st.leg[0].joint[1], st.body[3], st.body[0], st.leg[1].joint[2], st.tail[11],
        st.leg[1].joint[3], st.body[5], st.tail[18], st.leg[0].joint[3], st.leg[2].joint[3]};
    std::array<Drop, Liquid::kDrops> drop = q.drop;
    for (size_t i = 0; i < drop.size(); ++i) drop[i].at = Mid(bent(on(from[i])), drop[i].at, q.out[i]);

    // The field of distances: his thinned outline and the drops, melted together, one point per unit.
    const float inv = 1.0f / std::max(o.scale, 1e-4f), x0 = -o.originX * inv - 2.0f, y0 = -o.originY * inv - 2.0f;
    const int gw = static_cast<int>(static_cast<float>(w) * inv) + 6, gh = static_cast<int>(static_cast<float>(h) * inv) + 6;
    static thread_local std::vector<float> field, clean;
    field.assign(static_cast<size_t>(gw) * static_cast<size_t>(gh) + 8, 1e3f);
    const Vec2 heart = on(st.body[3]);

    // Only this part of it can hold any of him; everywhere else there is nothing for sure. A drop pulls at what is less
    // than 12 units from it, so 18 units away from all of them nothing is left of their pull.
    float bx0 = 1e9f, by0 = 1e9f, bx1 = -1e9f, by1 = -1e9f;
    const auto reaches = [&](Vec2 p, float rx, float ry) {
        bx0 = std::min(bx0, p.x - rx); bx1 = std::max(bx1, p.x + rx);
        by0 = std::min(by0, -p.y - ry); by1 = std::max(by1, -p.y + ry);
    };
    const std::array<float, 4> ext = s.Extent();
    const float swing = 1.3f * std::abs(q.jelly);
    for (int i = 0; i < 4; ++i) {
        const Vec2 corner{ext[i & 1 ? 2 : 0], -ext[i & 2 ? 3 : 1]};
        if (q.thin < 25.5f) reaches({corner.x * q.wide, corner.y * q.tall}, swing, 0.0f);
        const Vec2 a = corner - nape;
        reaches(hm + hx * a.x + hy * a.y, bend * swing, 0.0f);
    }
    struct Near { Vec2 at; float rx, ry, rx2, ry2, middle, k; };
    std::array<Near, Liquid::kDrops> nears{};
    size_t some = 0;
    for (const Drop& b : drop) {
        if (b.r.x < 0.4f || b.r.y < 0.4f) continue;
        nears[some++] = {b.at, 1.0f / b.r.x, 1.0f / b.r.y, 1.0f / (b.r.x * b.r.x), 1.0f / (b.r.y * b.r.y), -std::min(b.r.x, b.r.y), std::min(12.0f, 0.9f * b.r.x + 2.0f)};
        const float r = std::max(b.r.x, b.r.y) + 9.0f * (b.r.x / b.r.y + b.r.y / b.r.x);
        reaches(b.at, r, r);
    }
    const auto cell = [](float z, int most) { return static_cast<int>(Clamp(z, 0.0f, static_cast<float>(most))); };
    const int cx0 = cell(bx0 - x0 - 2.0f, gw - 1), cx1 = cell(bx1 - x0 + 3.0f, gw - 1), cy0 = cell(by0 - y0 - 2.0f, gh - 1), cy1 = cell(by1 - y0 + 3.0f, gh - 1);

    const F4 zero(0.0f), one(1.0f), quarter(0.25f);
    const auto melt = [&](F4 a, F4 b, float k) {
        const F4 t = base::Max(zero, F4(k) - base::Abs(a - b)) * F4(1.0f / k);
        return base::Min(a, b) - quarter * F4(k) * t * t;
    };
    const float flat = std::min(q.wide, q.tall), lost = std::min(1.0f, q.tall * 1.4f), gone = 16.0f * Smoothstep(12.0f, 25.0f, q.thin);
    for (int y = cy0; y <= cy1; ++y) for (int x = cx0; x <= cx1; x += 4) {
        const F4 px = F4(x0) + Steps(x);
        const float py = -(y0 + static_cast<float>(y)), aside = sway(py);
        F4 d(1e3f);
        if (q.thin < 25.5f) {
            const F4 ownX = (px - F4(aside)) / F4(q.wide), ownY(py / q.tall);
            const F4 fx = ownX - F4(heart.x), fy = ownY - F4(heart.y), far = base::Root(fx * fx + fy * fy);   // from his middle: his ends melt first and come back last
            const F4 less = F4(q.thin) * (F4(0.4f) + F4(0.9f) * base::Min(far * F4(1.0f / 90.0f), one)) + F4(q.bud) * base::Smooth4(q.grown - 22.0f, q.grown + 10.0f, far);
            const F4 skin = s.Skin(ownX, zero - ownY);
            d = skin * F4(flat) + less * F4(lost) + F4(gone);
            if (q.loose > 0.0f) d = d + F4(16.0f * q.loose) * (one - base::Smooth4(0.0f, 5.0f, s.HeadSkin(ownX, zero - ownY) - skin));   // his head is not here now
        }
        for (size_t i = 0; i < some; ++i) {
            const Near& b = nears[i];
            const F4 ex = px - F4(b.at.x), ax = ex * F4(b.rx), bx = ex * F4(b.rx2);
            const float ey = py - b.at.y, ay = ey * b.ry, by = ey * b.ry2;
            const F4 a1 = base::Root(ax * ax + F4(ay * ay)), a2 = base::Root(bx * bx + F4(by * by));
            d = melt(d, Pick(a1 < F4(1e-3f), F4(b.middle), a1 * (a1 - one) / base::Max(a2, F4(1e-12f))), b.k);
        }
        {   // his head is always all there, also while the rest of him still grows
            const F4 ax = px - F4(bend * aside + hm.x), ay(py - hm.y);
            const F4 ownX = F4(nape.x) + (ax * F4(hy.y) - ay * F4(hy.x)) / F4(hdet), ownY = F4(nape.y) + (ay * F4(hx.x) - ax * F4(hx.y)) / F4(hdet);
            d = melt(d, s.HeadSkin(ownX, zero - ownY) * F4(hsmall), 0.1f + 5.0f * q.loose);
        }
        float four[4];
        Store(four, d);
        for (int i = 0; i < 4 && x + i <= cx1; ++i) field[static_cast<size_t>(y * gw + x + i)] = four[i];
    }
    // Squashed, bent and thinned, only the outline itself is still right. So the distances are measured again from there:
    // his white edge is even everywhere, and there is none where no black is left.
    const float edge = std::max(2.0f, base::kOutlineCatUnits * o.scale);
    constexpr int kMost = 12, kWide = 2 * kMost + 4;
    const int kFar = std::clamp(static_cast<int>(std::ceil((edge + 1.0f) * inv)), 6, kMost);   // past his white edge, also when he is small
    std::array<std::array<float, kWide>, kMost + 1> away;   // how far the places round a point are; what is past kFar does not count
    for (int b = 0; b <= kMost; ++b) for (int a = 0; a < kWide; ++a)
        away[static_cast<size_t>(b)][static_cast<size_t>(a)] = a > 2 * kFar ? 1e6f : std::sqrt(static_cast<float>((a - kFar) * (a - kFar) + b * b));
    clean.assign(field.size(), static_cast<float>(kFar));
    int tx0 = gw, ty0 = gh, tx1 = -1, ty1 = -1;   // where anything of him was found
    const size_t row = static_cast<size_t>(gw);
    for (int y = std::max(kFar, cy0); y + kFar < gh && y <= cy1; ++y) for (int x = std::max(kFar, cx0); x + kFar < gw && x <= cx1; ++x) {
        const size_t i = static_cast<size_t>(y * gw + x);
        if (x + 4 + kFar < gw) {   // four in a row, and all round them on the same side: no outline here
            const int here = Bits(Load(&field[i]) < zero);
            if ((here == 0 || here == 15) && Bits(Load(&field[i - 1]) < zero) == here && Bits(Load(&field[i + 1]) < zero) == here &&
                Bits(Load(&field[i - row]) < zero) == here && Bits(Load(&field[i + row]) < zero) == here) { x += 3; continue; }
        }
        const bool in = field[i] < 0.0f;
        if (in == (field[i - 1] < 0.0f) && in == (field[i + 1] < 0.0f) && in == (field[i - row] < 0.0f) && in == (field[i + row] < 0.0f)) continue;
        // steepest toward the neighbour on the other side of the outline
        const auto slope = [&](float a, float b) { return ((a < 0.0f) != in ? ((b < 0.0f) != in ? std::max(std::abs(a - field[i]), std::abs(b - field[i])) : std::abs(a - field[i])) : (b < 0.0f) != in ? std::abs(b - field[i]) : 0.5f * std::abs(a - b)); };
        const float near = std::min(1.0f, std::abs(field[i]) / std::max(1e-3f, FastHypot(slope(field[i - 1], field[i + 1]), slope(field[i - row], field[i + row]))));
        const float own = in ? -near : near;
        const F4 plus(own), minus(-own);
        for (int b = -kFar; b <= kFar; ++b) {
            const float* far = away[static_cast<size_t>(std::abs(b))].data();
            const size_t k = static_cast<size_t>((y + b) * gw + x - kFar);
            for (size_t a = 0; a <= static_cast<size_t>(2 * kFar); a += 4) {
                const F4 d = Load(far + a) + Pick(Load(&field[k + a]) < zero, minus, plus);
                Store(&clean[k + a], base::Min(Load(&clean[k + a]), base::Max(zero, d)));
            }
        }
        tx0 = std::min(tx0, x - kFar); tx1 = std::max(tx1, x + kFar);
        ty0 = std::min(ty0, y - kFar); ty1 = std::max(ty1, y + kFar);
    }
    for (int y = cy0; y <= cy1; ++y) for (int x = cx0; x <= cx1; ++x) {
        const size_t i = static_cast<size_t>(y * gw + x);
        if (field[i] >= 0.0f) continue;
        clean[i] = -clean[i];
        tx0 = std::min(tx0, x); tx1 = std::max(tx1, x);
        ty0 = std::min(ty0, y); ty1 = std::max(ty1, y);
    }
    const auto at = [&](float u, float v) {
        const float gx = Clamp(u - x0, 0.0f, static_cast<float>(gw) - 1.01f), gy = Clamp(v - y0, 0.0f, static_cast<float>(gh) - 1.01f);
        const int ix = static_cast<int>(gx), iy = static_cast<int>(gy);
        const float fx = gx - static_cast<float>(ix), fy = gy - static_cast<float>(iy);
        const float* a = &clean[static_cast<size_t>(iy * gw + ix)];
        return Lerp(Lerp(a[0], a[1], fx), Lerp(a[gw], a[gw + 1], fx), fy);
    };

    if (out) {
        out->w = gw;
        out->h = gh;
        out->x0 = x0;
        out->y0 = y0;
        out->far.assign(clean.begin(), clean.begin() + static_cast<ptrdiff_t>(gw) * gh);
        const float whole = q.on ? q.whole : 1.0f;
        if (whole > 0.0f) for (int y = 0; y < gh; ++y) for (int x = 0; x < gw; ++x) {
            float& d = out->far[static_cast<size_t>(y * gw + x)];
            d = Lerp(d, std::min(6.0f, s.Skin(x0 + static_cast<float>(x), y0 + static_cast<float>(y))), whole);
        }
        out->eye = {};
    }
    const float pc = std::cos(q.pointerTurn), ps = std::sin(q.pointerTurn);
    if (o.drawShadow && !out && q.pool < 1.0f) s.Shadow(pixels, w, h, o, 1.0f - q.pool);
    const float shade = q.pool * Lerp(0.10f, 0.15f, q.floor), broad = Lerp(34.0f, 58.0f, q.floor * (1.0f - Smoothstep(0.3f, 1.0f, q.tall)));
    // Everything lies in a box of its own: paint(pixel, u, v) for each pixel of it.
    const auto each = [&](float u0, float v0, float u1, float v1, auto paint) {
        const int left = std::max(0, static_cast<int>(std::floor(o.originX + u0 * o.scale)) - 1), right = std::min(w - 1, static_cast<int>(std::ceil(o.originX + u1 * o.scale)) + 1);
        const int top = std::max(0, static_cast<int>(std::floor(o.originY + v0 * o.scale)) - 1), low = std::min(h - 1, static_cast<int>(std::ceil(o.originY + v1 * o.scale)) + 1);
        for (int y = top; y <= low; ++y) for (int x = left; x <= right; ++x)
            paint(pixels[y * w + x], (static_cast<float>(x) + 0.5f - o.originX) * inv, (static_cast<float>(y) + 0.5f - o.originY) * inv);
    };
    if (!out && o.drawShadow && shade > 0.0f) each(-broad, 1.0f - 0.30f * broad, broad, 1.0f + 0.30f * broad, [&](uint32_t& px, float u, float v) {
        const float d = FastHypot(u / broad, (v - 1.0f) / (0.30f * broad));
        if (d < 1.0f) BlendPremul(px, 0, 0, 0, shade * (1.0f - Smoothstep(0.35f, 1.0f, d)));
    });
    // the old pointer: white with a thin black line; what is under the floor is gone
    if (!out && q.pointerSize > 0.02f) each(q.pointer.x - 24.0f, -q.pointer.y - 24.0f, q.pointer.x + 24.0f, -q.pointer.y + 24.0f, [&](uint32_t& px, float u, float v) {
        const Vec2 e{u - q.pointer.x, v + q.pointer.y};
        if (std::abs(e.x) >= 24.0f || std::abs(e.y) >= 24.0f) return;
        const float d = PointerSkin(Vec2{e.x * pc + e.y * ps, e.y * pc - e.x * ps} * (1.0f / q.pointerSize)) * q.pointerSize;
        const float dry = Lerp(1.0f, Clamp((2.0f - v) * o.scale + 0.5f, 0.0f, 1.0f), Smoothstep(0.0f, 0.3f, q.floor));
        const float line = std::max(1.5f, 1.15f * inv);
        BlendPremul(px, 0, 0, 0, Clamp((line - d) * o.scale + 0.5f, 0.0f, 1.0f) * dry);
        BlendPremul(px, 255, 255, 255, Clamp(-d * o.scale + 0.5f, 0.0f, 1.0f) * dry);
    });
    float u0 = x0 + static_cast<float>(tx0 - 1), v0 = y0 + static_cast<float>(ty0 - 1), u1 = x0 + static_cast<float>(tx1 + 1), v1 = y0 + static_cast<float>(ty1 + 1);
    if (q.whole > 0.0f) { u0 = std::min(u0, ext[0]); v0 = std::min(v0, ext[1]); u1 = std::max(u1, ext[2]); v1 = std::max(v1, ext[3]); }
    uint32_t black = 0;
    BlendPremul(black, 5, 5, 7, 1.0f);
    if (!out) each(u0, v0, u1, v1, [&](uint32_t& px, float u, float v) {
        const float d = (q.whole > 0.0f ? Lerp(at(u, v), s.Skin(u, v), q.whole) : at(u, v)) * o.scale;
        if (d > edge + 1.0f) return;
        if (d < -0.5f) { px = black; return; }
        BlendPremul(px, 255, 255, 255, Clamp(edge + 0.5f - d, 0.0f, 1.0f));
        BlendPremul(px, 5, 5, 7, Clamp(0.5f - d, 0.0f, 1.0f));
    });

    // His eyes go wherever his head goes, and stay round when it is squashed.
    const float pupil = std::min(kPupilR, kEyeR - 1.25f * inv), line = std::max(1.9f, 1.25f * inv);
    const Vec2 ex = Mid(hx, {ct, sn}, 0.7f * q.loose), ey = Mid(hy, {-sn, ct}, 0.7f * q.loose);
    for (const float side : {1.0f, -1.0f}) {
        const auto turned = [&](const Vec3& p) { return s.Turn(st.headTurn * p); };
        const Vec3 right = turned({std::cos(kEyeOut), 0.0f, -side * std::sin(kEyeOut)}), up = turned({0.0f, 1.0f, 0.0f});
        if (Normalize(turned({side * std::sin(kEyeOut), 0.0f, std::cos(kEyeOut)})).z < 0.10f) continue;   // facing away
        const Vec2 ax = ex * right.x + ey * right.y, ay = ex * up.x + ey * up.y;
        const float det = ax.x * ay.y - ax.y * ay.x;
        if (std::abs(det) < 0.04f) continue;
        const Vec2 mid = onHead(on(st.head + st.headTurn * (Vec3{side * kEyeAt.x, kEyeAt.y, kEyeAt.z} * c.size)));
        Pose own = m.face;
        own.eyeOpen = Lerp(own.eyeOpen, q.open, q.loose) * st.lid[side > 0.0f ? 0 : 1];
        own.eyeLookX = Lerp(own.eyeLookX, q.look.x - side * q.cross, q.loose);
        own.eyeLookY = Lerp(own.eyeLookY, q.look.y, q.loose);
        if (out) {
            out->eye[side > 0.0f ? 0 : 1] = {mid, ax, ay, own.eyeOpen, own.eyeHappy, own.eyeLookX, own.eyeLookY, true};
            continue;
        }
        const float reach = 1.25f * kEyeR + inv;
        const int ax0 = std::max(0, static_cast<int>(o.originX + (mid.x - reach) * o.scale)), ax1 = std::min(w - 1, static_cast<int>(o.originX + (mid.x + reach) * o.scale) + 1);
        const int ay0 = std::max(0, static_cast<int>(o.originY + (-mid.y - reach) * o.scale)), ay1 = std::min(h - 1, static_cast<int>(o.originY + (-mid.y + reach) * o.scale) + 1);
        for (int y = ay0; y <= ay1; ++y) for (int x = ax0; x <= ax1; ++x) {
            constexpr int kN = 4;
            int hits = 0;
            for (int k = 0; k < kN * kN; ++k) {
                const float du = (static_cast<float>(x) + (static_cast<float>(k % kN) + 0.5f) / kN - o.originX) * inv - mid.x;
                const float dv = -(static_cast<float>(y) + (static_cast<float>(k / kN) + 0.5f) / kN - o.originY) * inv - mid.y;
                if (EyeWhite((du * ay.y - dv * ay.x) / det, (dv * ax.x - du * ax.y) / det, side, own, pupil, line)) ++hits;
            }
            if (!hits) continue;
            const float d = at((static_cast<float>(x) + 0.5f - o.originX) * inv, (static_cast<float>(y) + 0.5f - o.originY) * inv);
            BlendPremul(pixels[y * w + x], 255, 255, 255, static_cast<float>(hits) / (kN * kN) * Clamp((-1.1f - d) * o.scale + 0.5f, 0.0f, 1.0f));
        }
    }
    Wear(pixels, w, h, s, c, st, o);   // it is gone in a moment, see Live
}

// For looking at him: 0 = shaken once; 1 = shaken for longer; 2 = the mouse goes on right after the shaking.
inline constexpr std::array<float, 3> kLiquidAll{4.6f, 5.6f, 3.6f};
inline Rest Splashes(int which, float t, Liquid& q) {
    static constexpr std::array<Shaken, 3> kShaken{{{1.0f, 1.5f}, {1.0f, 2.6f}, {1.0f, 1.5f}}};
    const size_t n = static_cast<size_t>(which);
    const float at = t - std::floor(t / kLiquidAll[n]) * kLiquidAll[n];
    Rest m{};
    Alive(m, t);
    const float still = Smoothstep(0.0f, 0.12f, at - kShaken[n].on) * (1.0f - Smoothstep(-0.05f, 0.05f, at - kShaken[n].off));
    q = Splash(m, &kShaken[n], 1, at, Vec2{11.0f * std::sin(kTau * 4.0f * at), 2.0f * std::cos(kTau * 4.0f * at)} * still, which == 2 ? 1.62f : 1e9f);
    return m;
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
