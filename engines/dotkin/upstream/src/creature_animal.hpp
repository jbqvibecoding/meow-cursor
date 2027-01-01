#pragma once

// Any four-legged animal with its own colours: a FourLeg, a flat coat, markings and a face.
// Markings are eggs in space: whatever part of the skin lies inside one gets its colour, so they turn with the body.
// The face is round spots that sit on the head: eyes, shine, nose, blush.

#include "creature_wear.hpp"

namespace cat {
namespace creature {

enum Where : int { kEverywhere, kOnBody, kOnHead, kOnEars, kOnLegs, kOnTail, kOnHeadAndEars, kRingOnTail };   // a ring goes from at.x to at.y, 0 = root, 1 = tip

struct Marking {
    Vec3 at, size;               // for the head and ears measured from the middle of the head, else from the floor
    Rgb color;
    int where = kEverywhere;
    bool both = false;           // the same again on the other side
    bool strokes = false;        // not a patch but a few groups of short hairs inside it
};

struct Spot {
    Vec3 at;                     // from the middle of the head
    float out = 0.0f, up = 0.0f; // degrees: how far it faces to the side, and up
    Vec2 size;                   // half width, half height
    Rgb color;
    bool both = false;
    bool eye = false, shine = false;   // an eye can shut; its shine goes first
    float bow = 0.0f;            // not 0: a curved line, size.y is half its thickness; its middle is so much higher than its ends
};

struct Animal {
    FourLeg body;
    Look look;
    std::vector<Marking> markings;
    std::vector<Spot> face;
    float earsTogether = 0.0f;   // 1 = seen from the side both ears stay in view, as on VOID EATER
    float hair = 0.0f;           // how long the hairs are at the edge of every marking, 0 = a clean edge
    float hollow = 0.0f;         // ears that are really hollow: how wide the opening is, 1 = as wide as the ear, 0 = no opening
    Rgb inside{242, 184, 172}, deep{224, 150, 140};   // the colour inside the ear, and far down in it
    float sleepy = 0.0f;         // how far its upper eyelids hang down, 0 = no eyelids at all
};

namespace animal {

inline bool Fits(int where, int part) {
    switch (where) {
        case kOnBody: return part == kBody;
        case kOnHead: return part == kHead || part == kMuzzle;
        case kOnEars: return part == kEarL || part == kEarR;
        case kOnLegs: return IsLimb(part);
        case kOnTail: case kRingOnTail: return part == kTail;
        case kOnHeadAndEars: return part == kHead || part == kMuzzle || part == kEarL || part == kEarR;
        default: return true;
    }
}

// Hair as a texture, baked once: seen along the way the hair grows. across and along are in the animal's units.
// Tooth: how far each little point of a combed edge sticks out, 0 to 1. Stroke: short thin hairs in groups of three or four.
class HairTexture {
public:
    static const HairTexture& Get() { static const HairTexture t; return t; }
    float Tooth(float across, float along) const {
        const float x = across + 0.6f * std::sin(0.23f * along);
        return 0.66f * Point(x / 3.1f, 0) + 0.34f * Point(x / 1.35f + 0.37f, 1);
    }
    float ToothRound(float turn) const {   // the same round a tail: turn goes from 0 to 1 and closes
        const float a = turn * 11.0f, b = turn * 25.0f;
        return 0.66f * Point(a - 11.0f * std::floor(turn), 0) + 0.34f * Point(b - 25.0f * std::floor(turn), 1);
    }
    bool Stroke(float across, float along) const {
        const auto at = [](float v) { return static_cast<int>(std::floor(v * kFine)) & (kSide - 1); };
        return stroke_[static_cast<size_t>(at(along) * kSide + at(across))] != 0;
    }

private:
    static constexpr int kSide = 256, kTeeth = 64;
    static constexpr float kFine = 6.0f;   // points per unit: the pattern comes again after 43 units
    std::array<std::array<float, kTeeth>, 2> tooth_{};
    std::vector<uint8_t> stroke_;

    float Point(float x, size_t row) const {
        const float cell = std::floor(x), f = x - cell, tip = 0.62f;   // it leans to one side, like a combed hair
        return tooth_[row][static_cast<size_t>(static_cast<int>(cell) & (kTeeth - 1))] * (f < tip ? f / tip : (1.0f - f) / (1.0f - tip));
    }
    HairTexture() : stroke_(static_cast<size_t>(kSide) * kSide, 0) {
        uint32_t seed = 20261227u;
        const auto chance = [&]() { seed = seed * 1664525u + 1013904223u; return static_cast<float>(seed >> 8) / 16777216.0f; };
        for (auto& row : tooth_) for (float& t : row) t = 0.35f + 0.65f * chance();
        constexpr int kRows = 4;
        const float all = static_cast<float>(kSide) / kFine, step = all / kRows;
        for (int gy = 0; gy < kRows; ++gy) for (int gx = 0; gx < kRows; ++gx) {
            const float cx = (static_cast<float>(gx) + (gy % 2 ? 0.5f : 0.0f) + 0.25f * chance()) * step, cy = (static_cast<float>(gy) + 0.35f * chance()) * step;
            const int hairs = 3 + (chance() > 0.5f ? 1 : 0);
            for (int k = 0; k < hairs; ++k) {
                const float x0 = cx + 1.75f * static_cast<float>(k), y0 = cy + 1.1f * static_cast<float>(k % 2) + 0.8f * chance(), length = 4.2f + 2.6f * chance(), bend = 0.5f + 0.5f * chance();
                for (int i = 0; i < 90; ++i) {
                    const float t = static_cast<float>(i) / 89.0f, x = x0 + bend * t * t, y = y0 + length * t, r = 0.36f * std::sin(kPi * (0.12f + 0.88f * t));
                    for (int py = static_cast<int>((y - r) * kFine); py <= static_cast<int>((y + r) * kFine); ++py) for (int qx = static_cast<int>((x - r) * kFine); qx <= static_cast<int>((x + r) * kFine); ++qx) {
                        stroke_[static_cast<size_t>((py & (kSide - 1)) * kSide + (qx & (kSide - 1)))] = 1;
                    }
                }
            }
        }
    }
};

// atan2, quick and good to a hundredth of a degree or so.
inline float Turn(float y, float x) {
    const float ax = std::abs(x), ay = std::abs(y), most = std::max(ax, ay), q = most > 0.0f ? std::min(ax, ay) / most : 0.0f, k = q * q;
    float r = ((((-0.0464964749f * k + 0.15931422f) * k - 0.327622764f) * k) * q + q);
    if (ay > ax) r = 0.5f * kPi - r;
    if (x < 0.0f) r = kPi - r;
    return y < 0.0f ? -r : r;
}

// Which way the hair grows at a point of the standing animal: back and down over the body, away from the nose on the head.
struct HairAt { Vec3 way; float across, along; };
inline HairAt HairWay(int part, const Vec3& p, const Stance& rest) {
    if (part == kHead || part == kMuzzle) {
        const Vec3 nose = Normalize(Vec3{0.0f, -0.25f, 1.0f}), d = Normalize(p - rest.head, nose);
        const float c = Clamp(Dot(d, nose), -1.0f, 1.0f), far = Turn(std::sqrt(std::max(0.0f, 1.0f - c * c)), c);
        return {Normalize(d * c - nose, Vec3{0.0f, -1.0f, 0.0f}), 15.0f * Turn(d.x, d.y + 0.25f), 22.0f * far};
    }
    if (part == kEarL || part == kEarR) return {{0.0f, 1.0f, 0.0f}, p.x + p.z, p.y};
    if (part != kBody) return {{0.0f, -1.0f, 0.0f}, 0.7f * p.x + p.z, -p.y};
    const Vec3& chest = rest.body[rest.body.size() - 1];
    if (p.z > chest.z + 9.0f) return {Normalize(Vec3{0.02f * p.x, -1.0f, 0.0f}), p.x, -p.y};
    const float round = Turn(std::abs(p.x), p.y - chest.y), side = p.x < 0.0f ? -1.0f : 1.0f, s = 19.0f * round;   // 0 = along his back
    constexpr float kBack = 0.68f, kDown = 0.73f;
    return {Vec3{side * std::cos(round) * kDown, -std::sin(round) * kDown, -kBack}, p.z * kDown + s * kBack, -p.z * kBack + s * kDown};
}

// What lies in front at every pixel. Looked up once for each picture.
struct Seen {
    std::vector<float> depth;
    std::vector<int16_t> egg;
};

// The opening of an ear is a window with a shape of its own: a smooth leaf that lies a little inside the ear, with a smaller one
// for the deep part behind it. The look goes through both. The ear itself is a row of balls, and an edge drawn on those
// would wobble and change with every turn; the leaf only gets narrower, and there is always some ear left around it.
struct EarHole {
    Vec3 root, along, wide, thick, view;   // view: toward us. All as if the animal stood still
    float length = 1.0f, open = 0.0f;
    std::array<Vec2, 3> ring{};
    float from = -1.0f, to = 1.0f;   // which part of the opening is not covered, across it

    // The wall of an ear wraps round its inside; checked on photos of real cats. Turned away, the near wall slides over the opening, and just past the side view
    // the outer wall has covered all of it: from there on there is only the back of the ear. out: 1 = wide points outward, -1 = inward.
    void Cover(float out, const Vec3& face) {
        const float turned = out * Turn(Dot(view, wide), Dot(view, thick)), side = turned > 0.0f ? out : -out;
        const float shut = turned > 0.0f ? std::min(1.43f, 1.76f - Turn(std::abs(face.x), face.z)) : 1.40f;
        const float t = std::max(0.0f, 1.0f - (shut - std::abs(turned)) / (turned > 0.0f ? 0.60f : 0.52f));
        (side > 0.0f ? to : from) = side * (1.0f - 2.0f * t * t);
    }
    int Look(const Vec3& p, const HairTexture* hair, float z) const {   // 0 = the outside of the ear, 1 = its inside, 2 = far down in it
        const Vec3 off = p - root;
        const float s = Dot(off, along), x = Dot(off, wide), t = Dot(off, thick), vs = Dot(view, along), vx = Dot(view, wide), vt = Dot(view, thick);
        const float slope = (ring[2].y - ring[0].y) / length, top = length + std::min(ring[2].x, ring[2].y);
        const float mid = 0.47f * top, half = 0.41f * top;
        // Where the look meets a leaf so deep in the ear (1 = on its front, 0 = in its middle), and how far out from the leaf's middle that is.
        const auto meet = [&](float depth, float& at, float& side) {
            const float facing = vt - depth * slope * vs;
            if (facing < 0.05f) return false;   // seen from behind or right along it
            const float far = (depth * (ring[0].y + slope * s) - t) / facing;
            at = s + far * vs;
            side = x + far * vx;
            return true;
        };
        const auto leaf = [&](float at, float side) {   // 1 = on its edge
            const float q = (at - mid) / half, w = four_leg::Through(ring[0].x, ring[1].x, ring[2].x, Clamp(at / length, 0.0f, 1.0f)) * open;
            return q * q + side * side / (w * w);
        };
        float at = 0.0f, side = 0.0f;
        if (from >= to || !meet(0.35f, at, side)) return 0;
        const float edge = leaf(at, side);
        if (edge >= 1.0f) return 0;
        const float up = (at - mid) / half, place = side / (four_leg::Through(ring[0].x, ring[1].x, ring[2].x, Clamp(at / length, 0.0f, 1.0f)) * open * std::sqrt(std::max(1e-4f, 1.0f - up * up)));
        if (place < from || place > to) return 0;
        if (hair && at < mid) {   // white hair stands up from the root, and only there: the other edges stay clean
            const float low = (mid - at) / half, across = side / (open * ring[0].x);
            if (low > 0.95f * std::sqrt(std::max(0.0f, 1.0f - across * across)) - 0.42f * hair->Tooth(side / z, 0.0f)) return 0;
        }
        if (edge > 0.74f || (from > -1.0f && place < from + 0.22f) || (to < 1.0f && place > to - 0.22f) || !meet(-0.15f, at, side)) return 1;   // a light border always stays round the deep part
        return leaf(mid + (at - 0.86f * mid) / 0.62f, side / 0.56f) < 1.0f ? 2 : 1;
    }
};

inline void Paint(uint32_t* pixels, int w, int h, const Shapes& s, const Animal& a, const FourLeg& c, const Shapes& still, const Stance& rest, const Stance& now, const Seen& seen, const RenderOpts& o) {
    if (a.markings.empty() && a.hollow <= 0.0f) return;
    const float inv = 1.0f / std::max(o.scale, 1e-4f), z = a.body.size;
    const HairTexture* const hair = a.hair > 0.0f ? &HairTexture::Get() : nullptr;
    const bool fine = o.scale > 0.9f;   // smaller than that a single hair is thinner than half a pixel
    const Vec3 origin = s.PointAt(0.0f, 0.0f, 0.0f), du1 = s.PointAt(1.0f, 0.0f, 0.0f) - origin, dv1 = s.PointAt(0.0f, 1.0f, 0.0f) - origin, dw1 = s.PointAt(0.0f, 0.0f, 1.0f) - origin;
    const auto place = [&](float u, float v, float d) { return origin + du1 * u + dv1 * v + dw1 * d; };

    // Markings belong to the standing animal: for every part, only the ones that can be on it.
    struct Patch { Vec3 at, by; float slack; int colour; bool strokes; };
    struct Ring { float from, to; int colour; };
    thread_local std::array<std::vector<Patch>, kPartCount> patches;
    thread_local std::vector<Ring> rings;
    thread_local std::vector<Rgb> colours;
    thread_local std::vector<Vec3> nowAt, restAt;
    colours.clear();
    rings.clear();
    for (std::vector<Patch>& list : patches) list.clear();
    // What is on its underside shrinks away while it sits down: between folded legs only specks of it would show.
    const float sits = Smoothstep(0.02f, 0.60f, Length(now.spine.z - rest.spine.z));
    for (const Marking& m : a.markings) {
        const int colour = static_cast<int>(colours.size());
        colours.push_back(m.color);
        if (m.where == kRingOnTail) { rings.push_back({m.at.x, m.at.y, colour}); continue; }
        if (m.strokes && (!fine || !hair)) continue;
        const bool onHead = m.where == kOnHead || m.where == kOnEars || m.where == kOnHeadAndEars;
        const Vec3 full{1.0f / (m.size.x * z), 1.0f / (m.size.y * z), 1.0f / (m.size.z * z)};
        for (const float side : {1.0f, -1.0f}) {
            if (side < 0.0f && !m.both) continue;
            for (int part = 0; part < kPartCount; ++part) {
                if (!Fits(m.where, part)) continue;
                const bool under = part == kBody ? m.at.y * z < 0.8f * rest.body[Stance::kBodyEggs / 2].y : (part == kLegBL || part == kLegBR) && m.at.x == 0.0f;
                const float gone = std::max(under ? sits : 0.0f, m.at.x == 0.0f && (part == kBody || IsLimb(part)) ? now.tucked : 0.0f);
                if (gone > 0.98f) continue;
                const Vec3 by = full * (1.0f / (1.0f - gone));
                patches[static_cast<size_t>(part)].push_back({Vec3{side * m.at.x, m.at.y, m.at.z} * z + (onHead ? rest.head : Vec3{}), by, a.hair * z * std::max(by.x, std::max(by.y, by.z)), colour, m.strokes});
            }
        }
    }
    const int inside = static_cast<int>(colours.size());
    colours.push_back(a.inside);
    colours.push_back(a.deep);
    const int eggs = s.Eggs();
    nowAt.resize(static_cast<size_t>(eggs));
    restAt.resize(static_cast<size_t>(eggs));
    int firstOfTail = -1, skull = -1;
    for (int i = 0; i < eggs; ++i) {
        nowAt[static_cast<size_t>(i)] = s.Middle(i);
        if (skull < 0 && s.PartOf(i) == kHead) skull = i;
        restAt[static_cast<size_t>(i)] = i < still.Eggs() ? still.Middle(i) : still.Middle(skull) + Vec3{0.0f, -8.0f, 8.5f} * a.body.size;   // an open jaw is not there at rest
        if (firstOfTail < 0 && s.PartOf(i) == kTail) firstOfTail = i;
    }
    const auto back = [](const Basis& b, const Vec3& v) { return Vec3{Dot(v, b.x), Dot(v, b.y), Dot(v, b.z)}; };
    // Sitting up, the body turns with its spine, and its markings with it: the belly to the front, the thighs to the floor. Toward the chest less and less.
    std::array<Basis, Stance::kBodyEggs> spine{};
    const bool upright = Length(now.spine.z - rest.spine.z) > 0.02f;
    if (upright) for (size_t i = 0; i < spine.size(); ++i) {
        spine[i].z = Normalize(Lerp(now.spine.z, rest.spine.z, Smoothstep(0.55f, 1.0f, static_cast<float>(i) / static_cast<float>(spine.size() - 1))));
        spine[i].x = Vec3{1.0f, 0.0f, 0.0f};
        spine[i].y = Cross(spine[i].z, spine[i].x);
    }
    const auto home = [&](int part, int egg, const Vec3& at) {   // where this point would be if the animal stood still
        Vec3 off = at - nowAt[static_cast<size_t>(egg)];
        if (upright && part == kBody && egg < Stance::kBodyEggs) off = back(spine[static_cast<size_t>(egg)], off);
        if (part == kHead || part == kMuzzle || part == kEarL || part == kEarR) off = back(now.headTurn, off);
        if (part == kEarL || part == kEarR) off = back(now.ear[part == kEarL ? 0 : 1], off);   // an ear also swings by itself
        return restAt[static_cast<size_t>(egg)] + off;
    };

    // The tail has its own way of measuring: how far along it, and how far round it. That turns and bends with it.
    constexpr size_t kPoints = Stance::kTailPoints;
    std::array<float, kPoints> far{};
    std::array<Vec3, kPoints> up{}, side{};
    if (!rings.empty()) {
        Vec3 n{1.0f, 0.0f, 0.0f};
        for (size_t i = 0; i < kPoints; ++i) {
            if (i) far[i] = far[i - 1] + Length(rest.tail[i] - rest.tail[i - 1]);
            const Vec3 way = Normalize(now.tail[std::min(i + 1, kPoints - 1)] - now.tail[i ? i - 1 : 0], Vec3{0.0f, 0.0f, -1.0f});
            n = Normalize(n - way * Dot(n, way), Vec3{1.0f, 0.0f, 0.0f});
            up[i] = n;
            side[i] = Cross(way, n);
        }
    }
    const auto ringAt = [&](int egg, const Vec3& at) {
        const size_t k = static_cast<size_t>(std::clamp(egg - firstOfTail, 0, static_cast<int>(kPoints) - 1));
        const Vec3 off = at - now.tail[k];
        float along = far[k];
        if (k + 1 < kPoints) {
            const Vec3 next = now.tail[k + 1] - now.tail[k];
            const float t = Dot(off, next) / std::max(Dot(next, next), 1e-4f);
            if (t >= 0.0f || k == 0) along += std::min(t, 1.0f) * (far[k + 1] - far[k]);
        }
        if (k > 0) {
            const Vec3 last = now.tail[k] - now.tail[k - 1];
            const float t = Dot(off, last) / std::max(Dot(last, last), 1e-4f);
            if (t < 0.0f || k + 1 == kPoints) along += std::max(t, -1.0f) * (far[k] - far[k - 1]);
        }
        if (hair) along -= hair->ToothRound(Turn(Dot(off, side[k]), Dot(off, up[k])) / kTau + 0.5f) * 0.8f * a.hair * z;
        along /= std::max(far[kPoints - 1], 1e-3f);
        for (size_t i = rings.size(); i-- > 0;) if (along >= rings[i].from && (along < rings[i].to || rings[i].to >= 1.0f)) return rings[i].colour;
        return -1;
    };

    std::array<EarHole, 2> hole{};
    if (a.hollow > 0.0f) for (size_t n = 0; n < 2; ++n) {
        const float sign = n == 0 ? 1.0f : -1.0f;
        const auto mirror = [&](const Vec3& v) { return Vec3{v.x * sign, v.y, v.z}; };
        EarHole& e = hole[n];
        e.along = Normalize(mirror(c.ear.dir + c.ear.bend * 0.5f));
        const Vec3 open{0.65f * c.ear.face.x, c.ear.face.y, c.ear.face.z};   // on a real cat the opening looks more to the front than the ear as a whole
        e.wide = Normalize(Cross(e.along, Normalize(mirror(open))), {1.0f, 0.0f, 0.0f});
        e.thick = Normalize(Cross(e.wide, e.along), {0.0f, 0.0f, 1.0f});
        e.root = rest.head + (mirror(c.ear.at) + c.ear.apart * sign) * z;
        e.view = back(now.ear[n], back(now.headTurn, Normalize(dw1)));
        e.length = c.ear.length * z;
        e.open = a.hollow;
        for (size_t i = 0; i < 3; ++i) e.ring[i] = c.ear.ring[i] * z;
        e.Cover(sign, open);
    }

    const auto colourAt = [&](int part, int egg, const Vec3& at) {   // which colour lies there, -1 = the plain coat. The later marking wins
        if (part == kTail && !rings.empty()) {
            const int found = ringAt(egg, at);
            if (found >= 0) return found;
        }
        const std::vector<Patch>& list = patches[static_cast<size_t>(part)];
        const bool ear = part == kEarL || part == kEarR;
        if (list.empty() && !(ear && a.hollow > 0.0f)) return -1;
        const Vec3 p = home(part, egg, at);
        HairAt grows{};
        float tooth = -1.0f;
        const auto comb = [&]() {   // every hair carries its colour a little further the way it grows
            if (tooth >= 0.0f) return;
            grows = HairWay(part, p, rest);
            tooth = hair->Tooth(grows.across / z, grows.along / z);
        };
        if (ear && a.hollow > 0.0f) {
            const int look = hole[part == kEarL ? 0 : 1].Look(p, hair, z);
            if (look) return inside + look - 1;
        }
        for (size_t i = list.size(); i-- > 0;) {
            const Patch& m = list[i];
            const auto off = [&](const Vec3& q) { const float x = (q.x - m.at.x) * m.by.x, y = (q.y - m.at.y) * m.by.y, k = (q.z - m.at.z) * m.by.z; return x * x + y * y + k * k; };
            const float d = off(p);
            if (m.strokes) {
                if (d >= 1.0f) continue;
                comb();
                if (hair->Stroke(grows.across / z, grows.along / z)) return m.colour;
                continue;
            }
            if (!hair) { if (d < 1.0f) return m.colour; continue; }
            const float low = std::max(0.0f, 1.0f - m.slack), high = 1.0f + m.slack;
            if (d >= high * high) continue;
            if (d < low * low) return m.colour;
            comb();
            if (off(p - grows.way * (tooth * a.hair * z)) < 1.0f) return m.colour;
        }
        return -1;
    };
    // Swaps the coat for the marking, instead of laying it on top: at the edge the coat would shine through as a light line.
    const auto recolour = [&](uint32_t& px, float r, float g, float b, float much) {
        const std::array<float, 3> by{(b - a.look.fill.b) * much, (g - a.look.fill.g) * much, (r - a.look.fill.r) * much};
        uint32_t out = px & 0xFF000000u;
        const float most = static_cast<float>(px >> 24);
        for (int k = 0; k < 3; ++k) out |= static_cast<uint32_t>(std::lround(Clamp(static_cast<float>((px >> (8 * k)) & 255) + by[static_cast<size_t>(k)], 0.0f, most))) << (8 * k);
        px = out;
    };
    // First one look per pixel. Only where two colours meet it is worth looking closer.
    constexpr int kOutside = -3, kNothing = -2;
    struct Look1 { Vec3 at, shift; int part, egg; };
    thread_local std::vector<int> found;
    thread_local std::vector<Look1> look;
    const size_t row = static_cast<size_t>(w);
    found.assign(row * static_cast<size_t>(h), kOutside);
    look.resize(found.size());
    int x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (int y = 0; y < h; ++y) for (int x = 0; x < w; ++x) {
        const size_t i = static_cast<size_t>(y) * row + static_cast<size_t>(x);
        if (!(pixels[i] >> 24)) continue;
        const float mu = (static_cast<float>(x) + 0.5f - o.originX) * inv, mv = (static_cast<float>(y) + 0.5f - o.originY) * inv;
        if (0.5f - s.Skin(mu, mv) * o.scale <= 0.0f) continue;
        x0 = std::min(x0, x); x1 = std::max(x1, x); y0 = std::min(y0, y); y1 = std::max(y1, y);
        Look1& here = look[i];
        here.shift = Vec3{};
        if (seen.egg[i] >= 0) {
            here.egg = seen.egg[i];
            here.part = s.PartOf(here.egg);
            here.at = place(mu, mv, seen.depth[i]);
            found[i] = -1;
        } else {
            found[i] = s.Front(mu, mv, here.part, here.at, &here.egg) ? -1 : kNothing;
        }
    }
    // An ear is a row of thin eggs: even out their bumps, or markings on it get a wavy edge.
    int ringX[6], ringY[6];
    for (int i = 0; i < 6; ++i) {
        const float wide = (i % 2 ? 3.4f : 1.9f) * o.scale, turn = kTau * static_cast<float>(i) / 12.0f;
        ringX[i] = static_cast<int>(std::lround(wide * std::cos(turn)));
        ringY[i] = static_cast<int>(std::lround(wide * std::sin(turn)));
    }
    const auto ear = [&](int x, int y, int part) -> const Look1* {
        if (x < 0 || y < 0 || x >= w || y >= h) return nullptr;
        const size_t i = static_cast<size_t>(y) * row + static_cast<size_t>(x);
        return found[i] >= -1 && look[i].part == part ? &look[i] : nullptr;
    };
    for (int y = y0; y <= y1; ++y) for (int x = x0; x <= x1; ++x) {
        const size_t i = static_cast<size_t>(y) * row + static_cast<size_t>(x);
        if (found[i] < -1) continue;
        Look1& here = look[i];
        if (here.part == kEarL || here.part == kEarR) {
            Vec3 sum = here.at;
            float n = 1.0f;
            for (int k = 0; k < 6; ++k) {   // always both sides of the point, so that the middle stays where it is
                const Look1 *p = ear(x + ringX[k], y + ringY[k], here.part), *q = ear(x - ringX[k], y - ringY[k], here.part);
                if (!p || !q) continue;
                sum = sum + p->at + q->at;
                n += 2.0f;
            }
            here.shift = sum * (1.0f / n) - here.at;
        }
        found[i] = colourAt(here.part, here.egg, here.at + here.shift);
    }
    const int kN = o.scale > 2.0f ? 2 : 3;
    for (int y = y0; y <= y1; ++y) for (int x = x0; x <= x1; ++x) {
        const size_t i = static_cast<size_t>(y) * row + static_cast<size_t>(x);
        if (found[i] == kOutside) continue;
        bool same = found[i] != kNothing;
        const int nx0 = std::max(0, x - 1), nx1 = std::min(w - 1, x + 1), ny0 = std::max(0, y - 1), ny1 = std::min(h - 1, y + 1);
        for (int ny = ny0; same && ny <= ny1; ++ny) for (int nx = nx0; nx <= nx1; ++nx) {
            const int there = found[static_cast<size_t>(ny) * row + static_cast<size_t>(nx)];
            if (there != found[i] && there != kOutside) { same = false; break; }
        }
        if (same && found[i] == -1) continue;
        const float mu = (static_cast<float>(x) + 0.5f - o.originX) * inv, mv = (static_cast<float>(y) + 0.5f - o.originY) * inv;
        const float skin = Clamp(0.5f - s.Skin(mu, mv) * o.scale, 0.0f, 1.0f);
        if (same) {
            const Rgb& to = colours[static_cast<size_t>(found[i])];
            recolour(pixels[i], to.r, to.g, to.b, skin);
            continue;
        }
        // Only the eggs that the pixels around it show can be seen in here.
        int near[9], count = 0;
        for (int ny = ny0; ny <= ny1; ++ny) for (int nx = nx0; nx <= nx1; ++nx) {
            const size_t j = static_cast<size_t>(ny) * row + static_cast<size_t>(nx);
            if (found[j] < -1) continue;
            bool known = false;
            for (int k = 0; k < count; ++k) known = known || near[k] == look[j].egg;
            if (!known) near[count++] = look[j].egg;
        }
        const Look1& here = look[i];
        float r = 0.0f, g = 0.0f, b = 0.0f;
        int hits = 0, looks = 0;
        for (int k = 0; k < kN * kN; ++k) {
            const float u = mu + ((static_cast<float>(k % kN) + 0.5f) / static_cast<float>(kN) - 0.5f) * inv, v = mv + ((static_cast<float>(k / kN) + 0.5f) / static_cast<float>(kN) - 0.5f) * inv;
            float best = -1e9f, d = 0.0f;
            int egg = -1;
            for (int e = 0; e < count; ++e) if (s.Covers(near[e], u, v, d) && d > best) { best = d; egg = near[e]; }
            if (egg < 0 && found[i] == kNothing) continue;
            ++looks;
            const int part = egg < 0 ? here.part : s.PartOf(egg);
            const Vec3 at = egg < 0 ? here.at : place(u, v, best);
            const int which = colourAt(part, egg < 0 ? here.egg : egg, found[i] > kNothing && part == here.part ? at + here.shift : at);
            if (which < 0) continue;
            const Rgb& to = colours[static_cast<size_t>(which)];
            r += to.r; g += to.g; b += to.b;
            ++hits;
        }
        if (!hits) continue;
        const float n = static_cast<float>(hits);
        recolour(pixels[i], r / n, g / n, b / n, skin * n / static_cast<float>(looks));
    }
}

// An open mouth under the two arcs of the smile: dark inside, the tongue at the bottom, a thin lip round it.
inline void Mouth(uint32_t* pixels, int w, int h, const Shapes& s, const Animal& a, const Stance& st, const Seen& seen, const RenderOpts& o) {
    const Spot* lip = nullptr;
    for (const Spot& f : a.face) if (f.bow != 0.0f && !lip) lip = &f;
    if (!lip || st.yawn <= 0.02f) return;
    const float inv = 1.0f / std::max(o.scale, 1e-4f), z = a.body.size, tall = 9.6f * st.yawn, wide = 4.6f * (0.62f + 0.38f * st.yawn), half = std::max(lip->size.x - lip->size.y, 0.1f);
    const Vec3 facing = s.Turn(st.headTurn * Vec3{0.0f, -0.10f, 0.995f}), right = s.Turn(st.headTurn * Vec3{1.0f, 0.0f, 0.0f}), up = s.Turn(st.headTurn * Vec3{0.0f, 0.995f, 0.10f});
    const float shows = Smoothstep(0.22f, 0.36f, facing.y * kSinE + facing.z * kCosE);
    if (shows <= 0.0f) return;
    const ProjPoint at = ProjectIso(s.Place(st.head + st.headTurn * (Vec3{0.0f, lip->at.y, lip->at.z} * z))), o0 = ProjectIso({}), r1 = ProjectIso(right), u1 = ProjectIso(up);
    const float ru = r1.u - o0.u, rv = r1.v - o0.v, uu = u1.u - o0.u, uv = u1.v - o0.v, det = ru * uv - rv * uu;
    if (std::abs(det) < 0.04f) return;
    const float reach = (tall + 3.0f) * z;
    const int x0 = std::max(0, static_cast<int>(o.originX + (at.u - reach) * o.scale)), x1 = std::min(w - 1, static_cast<int>(o.originX + (at.u + reach) * o.scale) + 1);
    const int y0 = std::max(0, static_cast<int>(o.originY + (at.v - reach) * o.scale)), y1 = std::min(h - 1, static_cast<int>(o.originY + (at.v + reach) * o.scale) + 1);
    for (int y = y0; y <= y1; ++y) for (int x = x0; x <= x1; ++x) {
        constexpr int kN = 4;
        int in = 0, tongue = 0, edge = 0;
        for (int k = 0; k < kN * kN; ++k) {
            const float du = (static_cast<float>(x) + (static_cast<float>(k % kN) + 0.5f) / kN - o.originX) * inv - at.u, dv = (static_cast<float>(y) + (static_cast<float>(k / kN) + 0.5f) / kN - o.originY) * inv - at.v;
            const float px = (du * uv - dv * uu) / det / z, py = (dv * ru - du * rv) / det / z;
            const float X = Clamp((std::abs(px) - lip->at.x) / half, -1.0f, 1.0f), top = lip->bow * (1.0f - X * X);
            const auto oval = [&](float cy, float rx, float ry) { const float ax = px / rx, ay = (py - cy) / ry; return ax * ax + ay * ay < 1.0f; };
            if (py > top || !oval(-0.47f * tall, wide + 0.5f, 0.60f * tall + 0.5f)) continue;
            if (!oval(-0.47f * tall, wide, 0.60f * tall)) ++edge;
            else if (oval(-0.90f * tall, 0.78f * wide, 0.42f * tall)) ++tongue;
            else ++in;
        }
        if (in + tongue + edge == 0) continue;
        const float u = (static_cast<float>(x) + 0.5f - o.originX) * inv, v = (static_cast<float>(y) + 0.5f - o.originY) * inv, n = static_cast<float>(in + tongue + edge);
        const int egg = seen.egg[static_cast<size_t>(y) * static_cast<size_t>(w) + static_cast<size_t>(x)];
        if (egg < 0 || !(s.PartOf(egg) == kHead || s.PartOf(egg) == kMuzzle)) continue;
        const auto mix = [&](uint8_t i, uint8_t t, uint8_t e) { return static_cast<uint8_t>((static_cast<float>(in) * i + static_cast<float>(tongue) * t + static_cast<float>(edge) * e) / n + 0.5f); };
        const Rgb deep{132, 72, 70}, soft{229, 143, 135};
        BlendPremul(pixels[y * w + x], mix(deep.r, soft.r, lip->color.r), mix(deep.g, soft.g, lip->color.g), mix(deep.b, soft.b, lip->color.b), shows * n / (kN * kN) * Clamp((-0.9f - s.Skin(u, v)) * o.scale + 0.5f, 0.0f, 1.0f));
    }
}

inline void Face(uint32_t* pixels, int w, int h, const Shapes& s, const Animal& a, const Stance& st, float open, const Seen& seen, const RenderOpts& o) {
    const float inv = 1.0f / std::max(o.scale, 1e-4f), z = a.body.size;
    // Eyelids: the upper one comes down over the eye like a curtain, instead of the eye getting flatter.
    const Spot* main = nullptr;
    if (a.sleepy > 0.0f) for (const Spot& f : a.face) if (f.eye && !main) main = &f;
    const float up01 = open * (1.0f - a.sleepy);
    const auto lid = [&](float x, float side) { return Lerp(-0.55f, 0.95f, up01) + Lerp(Lerp(-0.42f, 0.95f, st.glad), 0.62f, up01) * (1.0f - x * x) - 0.26f * side * x; };   // its edge, over the eye
    for (const bool lines : {false, true}) for (const Spot& f : a.face) for (const float side : {1.0f, -1.0f}) {
        if (lines && &f != main) continue;
        if (side < 0.0f && !f.both) continue;
        const bool under = main && (f.eye || f.shine);
        if (f.shine && open < 0.45f) continue;
        if (under && !lines && st.glad > 0.0f && open < 0.08f) continue;
        const float yaw = side * f.out * kDegToRad, tip = f.up * kDegToRad, sy = std::sin(yaw), cy = std::cos(yaw), sp = std::sin(tip), cp = std::cos(tip);
        const auto turned = [&](const Vec3& v) { return s.Turn(st.headTurn * v); };
        const Vec3 facing = turned({sy * cp, sp, cy * cp}), right = turned({cy, 0.0f, -sy}), up = turned({-sy * sp, cp, -cy * sp});
        const float toward = facing.y * kSinE + facing.z * kCosE, shows = f.bow != 0.0f ? Smoothstep(0.36f, 0.50f, toward) : 1.0f;   // a thin mouth would break into crumbs before it is out of sight
        if (toward < 0.10f || shows <= 0.0f) continue;
        const ProjPoint at = ProjectIso(s.Place(st.head + st.headTurn * (Vec3{side * f.at.x, f.at.y, f.at.z} * z)));
        const ProjPoint o0 = ProjectIso({}), r1 = ProjectIso(right), u1 = ProjectIso(up);
        const float ru = r1.u - o0.u, rv = r1.v - o0.v, uu = u1.u - o0.u, uv = u1.v - o0.v, det = ru * uv - rv * uu;
        if (std::abs(det) < 0.04f) continue;
        const float hw = f.size.x * z, hh = f.eye && !under ? std::max(f.size.y * open, std::min(0.85f, f.size.y)) * z : f.size.y * z, reach = std::max(hw, hh + std::abs(f.bow) * z) * (&f == main ? 1.25f : 1.0f) + 2.0f * inv;
        const float dx0 = under ? z * (side * (f.at.x - main->at.x) * cy - (f.at.z - main->at.z) * sy) : 0.0f, dy0 = under ? z * (f.at.y - main->at.y) : 0.0f;
        const int x0 = std::max(0, static_cast<int>(o.originX + (at.u - reach) * o.scale)), x1 = std::min(w - 1, static_cast<int>(o.originX + (at.u + reach) * o.scale) + 1);
        const int y0 = std::max(0, static_cast<int>(o.originY + (at.v - reach) * o.scale)), y1 = std::min(h - 1, static_cast<int>(o.originY + (at.v + reach) * o.scale) + 1);
        const auto paint = [&](bool line) {
        for (int y = y0; y <= y1; ++y) for (int x = x0; x <= x1; ++x) {
            constexpr int kN = 4;
            int hits = 0;
            for (int k = 0; k < kN * kN; ++k) {
                const float du = (static_cast<float>(x) + (static_cast<float>(k % kN) + 0.5f) / kN - o.originX) * inv - at.u;
                const float dv = (static_cast<float>(y) + (static_cast<float>(k / kN) + 0.5f) / kN - o.originY) * inv - at.v;
                const float ex = (du * uv - dv * uu) / det / hw, ey = (dv * ru - du * rv) / det / hh;
                if (line) {   // the edge of the eyelid itself
                    const float X = Clamp(ex, -1.06f, 1.06f), slope = (lid(X + 0.05f, side) - lid(X - 0.05f, side)) * 10.0f * hh / hw, ax = (ex - X) * hw, ay = (ey - lid(X, side)) * hh, thick = Lerp(0.55f, 0.40f, X * X) * z;
                    if (ax * ax + ay * ay / (1.0f + slope * slope) < thick * thick) ++hits;
                } else if (f.bow != 0.0f) {
                    const float half = std::max(hw - hh, 0.1f), X = Clamp(ex * hw, -half, half), bow = f.bow * z, slope = 2.0f * bow * X / (half * half);
                    const float dx = ex * hw - X, dy = ey * hh - bow * (1.0f - X * X / (half * half));
                    if (dx * dx + dy * dy / (1.0f + slope * slope) < hh * hh) ++hits;
                } else if (ex * ex + ey * ey < 1.0f) {
                    if (under) {
                        const float mx = (ex * hw + dx0) / (main->size.x * z);
                        if ((ey * hh + dy0) / (main->size.y * z) > lid(mx, side)) continue;
                    }
                    ++hits;
                }
            }
            if (!hits) continue;
            const float u = (static_cast<float>(x) + 0.5f - o.originX) * inv, v = (static_cast<float>(y) + 0.5f - o.originY) * inv;
            int part = 0;
            Vec3 place{};
            const int egg = seen.egg[static_cast<size_t>(y) * static_cast<size_t>(w) + static_cast<size_t>(x)];
            if (egg >= 0) part = s.PartOf(egg);
            else if (!s.Front(u, v, part, place)) continue;
            if (!(part == kHead || part == kMuzzle || part == kBody)) continue;   // an ear or a paw hangs in front of it
            const float cover = shows * static_cast<float>(hits) / (kN * kN) * Clamp((-0.9f - s.Skin(u, v)) * o.scale + 0.5f, 0.0f, 1.0f);
            BlendPremul(pixels[y * w + x], f.color.r, f.color.g, f.color.b, cover);
        }
        };
        paint(lines);
    }
}

// What changes a little with the side he shows, so that both ears and all four legs can be seen.
inline FourLeg Shown(const Animal& a, float yaw) {
    FourLeg c = a.body;
    const float turned = std::sin(yaw), profile = Smoothstep(0.55f, 1.0f, std::abs(turned)) * a.earsTogether;
    c.step = {-c.step.x * turned, -c.step.y * turned * std::abs(turned)};
    c.ear.at.x *= 1.0f - 0.40f * profile;
    c.ear.apart = {0.0f, -3.0f * turned * profile, 5.0f * turned * profile * (2.0f * Smoothstep(-0.45f, -0.12f, std::cos(yaw)) - 1.0f)};
    return c;
}

// c: from Shown. st: how it is at this moment. open: its eyes, 1 = open, 0 = shut.
inline void Draw(uint32_t* pixels, int w, int h, const Animal& a, const FourLeg& c, const Stance& st, float open, float yaw, const RenderOpts& o) {
    thread_local Shapes s, still;
    const Stance rest = Standing(c);
    still.Begin(yaw);
    Build(still, c, rest);
    s.Begin(yaw);
    Build(s, c, st);
    s.Prepare(o.scale);
    if (o.drawShadow) s.Shadow(pixels, w, h, o);
    s.Fill(pixels, w, h, o, a.look);
    thread_local Seen seen;
    s.SeeAll(w, h, o, seen.depth, seen.egg);
    Paint(pixels, w, h, s, a, c, still, rest, st, seen, o);
    if (o.drawRims) {
        const float light = 0.30f * a.look.fill.r + 0.59f * a.look.fill.g + 0.11f * a.look.fill.b;
        if (light < 70.0f) {
            s.DrawInnerLines(pixels, w, h, o, a.look);   // on a dark coat a line is a little lighter than the coat
        } else {   // on a light coat it is only a soft shade of whatever colour lies under it
            constexpr float kShade = 0.27f;
            thread_local std::vector<uint32_t> before;
            before.resize(static_cast<size_t>(w) * static_cast<size_t>(h));
            std::memcpy(before.data(), pixels, before.size() * sizeof(uint32_t));
            Look soft = a.look;
            soft.line = {static_cast<uint8_t>(0.42f * a.look.fill.r), static_cast<uint8_t>(0.36f * a.look.fill.g), static_cast<uint8_t>(0.33f * a.look.fill.b)};
            soft.lineWidth = 0.95f * a.look.lineWidth / 1.25f;
            s.DrawInnerLines(pixels, w, h, o, soft);
            for (size_t i = 0; i < before.size(); ++i) {
                if (before[i] == pixels[i]) continue;
                uint32_t out = before[i] & 0xFF000000u;
                for (int bit = 0; bit < 24; bit += 8) {
                    const float was = static_cast<float>((before[i] >> bit) & 255), now = static_cast<float>((pixels[i] >> bit) & 255);
                    out |= static_cast<uint32_t>(std::lround(Lerp(was, now, kShade))) << bit;
                }
                pixels[i] = out;
            }
        }
    }
    Mouth(pixels, w, h, s, a, st, seen, o);
    Face(pixels, w, h, s, a, st, open, seen, o);
    if (o.wear && o.wear->Any()) {
        wardrobe::Body b{s, c, st, {0.45f * c.head.size.x, 0.0f, 0.85f * c.head.size.z}};
        for (const Spot& f : a.face) if (f.eye) { b.eye = f.at; b.eyeR = std::max(f.size.x, f.size.y); b.eyeOut = f.out * kDegToRad; break; }
        wardrobe::Draw(pixels, w, h, b, *o.wear, o);
    }
}

inline void Render(uint32_t* pixels, int w, int h, const Animal& a, float yaw, const RenderOpts& o) {
    const FourLeg c = Shown(a, yaw);
    Draw(pixels, w, h, a, c, Standing(c), 1.0f, yaw, o);
}

}  // namespace animal
}  // namespace creature
}  // namespace cat
