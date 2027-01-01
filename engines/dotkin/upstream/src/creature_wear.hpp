#pragma once

// What a pet can wear. An accessory is a few soft round pieces that hang on a place every four-legged animal has: its neck,
// its head, its face. The places are measured on the animal itself at every moment, so one accessory fits all of them, in
// every pose, and turns with them. Same style as everything: flat, one line round it, a white edge.
//
// A new accessory: one function in the namespace wardrobe and one line in kWardrobe. The app and the island page read that list.

#include "creature_four_leg.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

namespace cat {
namespace creature {

enum Place : int { kAtNeck, kAtHead, kAtFace, kPlaces };

// What it has on: a number in kWardrobe for every place, -1 = nothing there. show: 0 = nothing to see, 1 = there.
struct Outfit {
    std::array<int, kPlaces> item{-1, -1, -1};
    float show = 1.0f;
    bool Any() const { return show > 0.02f && (item[0] >= 0 || item[1] >= 0 || item[2] >= 0); }
};

namespace wardrobe {

struct Ink { Rgb base, shade, line; };
inline constexpr Ink kRed{{232, 92, 88}, {198, 62, 70}, {112, 34, 48}}, kGold{{248, 203, 98}, {222, 162, 62}, {120, 78, 34}}, kDarkGold{{120, 78, 34}, {120, 78, 34}, {120, 78, 34}},
    kCream{{255, 246, 226}, {234, 214, 188}, {112, 34, 48}}, kViolet{{146, 122, 214}, {112, 90, 182}, {58, 42, 104}};

// Where things hang, in the animal's own space.
struct Body {
    const Shapes& s;
    const FourLeg& c;
    const Stance& st;
    Vec3 eye;                       // its left eye, from the middle of the head
    float eyeR = 6.0f, eyeOut = 0.4f;

    // The neck: a ring that lies on the skin all the way round, at any animal and in any pose. low: 0 = at the chest, 1 = in the head.
    static constexpr int kRound = 40;
    struct Ring {
        Vec3 middle, up, front, side;
        std::array<float, kRound> far{};
        Vec3 At(float turn, float out = 0.0f, float lift = 0.0f) const {   // turn: 0 = in front, 0.25 = its left
            const float a = (turn - std::floor(turn)) * kRound, f = a - std::floor(a);
            const size_t i = static_cast<size_t>(a) % kRound, n = (i + 1) % kRound;
            return middle + Out(turn) * (Lerp(far[i], far[n], f) + out) + up * lift;
        }
        Vec3 Out(float turn) const { return front * std::cos(kTau * turn) + side * std::sin(kTau * turn); }
    };
    Ring Neck(float low) const {
        const float z = c.size;
        const Vec3 chest = st.body[Stance::kBodyEggs - 1];
        Ring r;
        r.up = Normalize(st.head - chest);
        r.middle = Lerp(chest, st.head, low);
        r.side = Normalize(st.spine.x - r.up * Dot(st.spine.x, r.up));
        r.front = Cross(r.side, r.up);
        if (Dot(r.front, st.spine.z) < 0.0f) r.front = r.front * -1.0f;
        const auto leaves = [&](const Vec3& way, const Vec3& at, const Basis& b, const Vec3& half) {   // where a line from the middle leaves an egg
            const Vec3 o = r.middle - at;
            const auto in = [&](const Vec3& v) { return Vec3{Dot(v, b.x) / half.x, Dot(v, b.y) / half.y, Dot(v, b.z) / half.z}; };
            const Vec3 p = in(o), d = in(way);
            const float k = Dot(d, d), m = Dot(p, d), q = m * m - k * (Dot(p, p) - 1.0f);
            return q <= 0.0f ? 0.0f : (std::sqrt(q) - m) / k;
        };
        std::array<float, kRound> raw{};
        const float neck = c.head.neck * z, wide = c.body[2].wide * z;
        for (int n = 0; n < kRound; ++n) {
            const Vec3 way = r.Out(static_cast<float>(n) / kRound);
            float far = 0.0f;
            for (int i = 3; i < Stance::kBodyEggs; ++i) {
                const float t = static_cast<float>(i) / static_cast<float>(Stance::kBodyEggs - 1), plump = z * st.plump[static_cast<size_t>(i)];
                const float tall = plump * four_leg::Through(c.body[0].tall, c.body[1].tall, c.body[2].tall, t), broad = plump * four_leg::Through(c.body[0].wide, c.body[1].wide, c.body[2].wide, t);
                far = std::max(far, leaves(way, st.body[static_cast<size_t>(i)], st.spine, {broad, tall, 0.5f * (tall + broad)}));
            }
            for (int i = 0; neck > 0.0f && i <= 4; ++i) {
                const float t = static_cast<float>(i) / 4.0f, ball = Lerp(std::max(neck, 0.80f * wide), neck, t);
                far = std::max(far, leaves(way, Lerp(chest, st.head, Lerp(0.12f, 0.80f, t)), st.spine, {ball, ball, ball}));
            }
            raw[static_cast<size_t>(n)] = std::max(far, 0.5f * wide);
        }
        for (int n = 0; n < kRound; ++n) {   // cloth spans a hollow
            float sum = 0.0f;
            for (int k = -2; k <= 2; ++k) sum += raw[static_cast<size_t>((n + k + kRound) % kRound)];
            r.far[static_cast<size_t>(n)] = 0.2f * sum;
        }
        return r;
    }
    // A point on the head: ways from its middle, 1 = on the skin.
    Vec3 OnHead(float x, float y, float z) const { return st.head + st.headTurn * (Vec3{x * c.head.size.x, y * c.head.size.y, z * c.head.size.z} * c.size); }
    Vec3 Eye(float side) const { return st.head + st.headTurn * (Vec3{side * eye.x, eye.y, eye.z} * c.size); }
};

// Puts the pieces together. Everything that belongs to one piece melts into one shape with one line round it.
class Sewing {
public:
    struct Bead { base::EllipsoidSlice egg; int piece; };
    std::vector<Bead> beads;
    std::vector<Ink> inks;

    void Start(const Shapes& s, float show) {
        s_ = &s;
        show_ = show;
        beads.clear();
        inks.clear();
    }
    void From(const Vec3& pivot) { pivot_ = pivot; }   // it grows out of here when it is put on
    void Piece(const Ink& ink) { inks.push_back(ink); }
    void Egg(const Vec3& at, const Basis& b, const Vec3& half) {
        const Vec3 c = s_->Place(pivot_ + (at - pivot_) * show_), x = s_->Turn(b.x) * (half.x * show_), y = s_->Turn(b.y) * (half.y * show_), z = s_->Turn(b.z) * (half.z * show_);
        beads.push_back({base::MakeSlice(0, c, x.x * x.x + y.x * y.x + z.x * z.x, x.x * x.y + y.x * y.y + z.x * z.y, x.x * x.z + y.x * y.z + z.x * z.z,
                                         x.y * x.y + y.y * y.y + z.y * z.y, x.y * x.z + y.y * y.z + z.y * z.z, x.z * x.z + y.z * y.z + z.z * z.z, false, 0.0f),
                         static_cast<int>(inks.size()) - 1});
    }
    void Ball(const Vec3& at, float r) { Egg(at, {}, {r, r, r}); }
    // A soft cord along a curve: at(t) and thick(t) for t from 0 to 1.
    template <class At, class Thick>
    void Cord(int n, const At& at, const Thick& thick) {
        for (int i = 0; i <= n; ++i) Ball(at(static_cast<float>(i) / static_cast<float>(n)), thick(static_cast<float>(i) / static_cast<float>(n)));
    }

private:
    const Shapes* s_ = nullptr;
    Vec3 pivot_{};
    float show_ = 1.0f;
};

// ---------- the accessories. z = how big this animal is, 1 = the black cat

inline void Bell(const Body& b, Sewing& w) {
    const float z = b.c.size;
    const Body::Ring r = b.Neck(0.34f);
    w.From(r.middle);
    w.Piece(kRed);
    w.Cord(72, [&](float t) { return r.At(t, 0.9f * z); }, [&](float) { return 2.5f * z; });
    const Vec3 at = r.At(0.0f, 3.6f * z, -3.4f * z);
    w.Piece(kGold);
    w.Ball(at, 4.7f * z);
    w.Piece(kDarkGold);
    const Vec3 slit = at + r.Out(0.0f) * (4.3f * z) - r.up * (1.3f * z);
    w.Cord(6, [&](float t) { return slit + r.side * ((t - 0.5f) * 3.4f * z); }, [&](float) { return 0.75f * z; });
}

inline void Bow(const Body& b, Sewing& w) {
    const float z = b.c.size;
    const Body::Ring r = b.Neck(0.34f);
    w.From(r.middle);
    w.Piece(kViolet);
    w.Cord(72, [&](float t) { return r.At(t, 0.6f * z); }, [&](float) { return 1.9f * z; });
    const Vec3 at = r.At(0.0f, 3.2f * z, -1.6f * z), out = r.Out(0.0f);
    for (const float side : {1.0f, -1.0f}) {   // a wing is wider at its end, and a little lower
        w.Piece(kViolet);
        w.Cord(8, [&](float t) { return at + r.side * (side * (1.5f + 8.2f * t) * z) + r.up * (1.1f * t * z) - out * (1.6f * t * z); }, [&](float t) { return Lerp(2.0f, 4.7f, Smoothstep(0.0f, 0.9f, t)) * z; });
    }
    w.Piece(kViolet);
    w.Egg(at + out * (0.9f * z), {r.side, r.up, out}, Vec3{2.7f, 3.2f, 2.6f} * z);
}

inline void Scarf(const Body& b, Sewing& w) {
    const float z = b.c.size;
    const Body::Ring r = b.Neck(0.36f);
    w.From(r.middle);
    const Vec3 knot = r.At(0.055f, 2.6f * z, -1.6f * z), out = r.Out(0.055f), down = r.up * -1.0f;
    const auto hang = [&](float way, float t, float across) {   // an end of it, from the knot down
        t *= 1.0f - 0.75f * b.st.tucked;   // curled up it lies on most of it
        Vec3 p = knot + down * ((3.0f + 15.5f * t) * z) + r.side * ((way * (1.0f + 4.4f * t) + across) * z) + out * ((0.4f + 1.6f * std::sin(kTau * 0.35f * t)) * z);
        const float under = std::max(0.0f, 2.6f * z - p.y);   // on the floor it lies in front of the animal
        p.y += under;
        return p + Normalize(Vec3{out.x, 0.0f, out.z}) * (0.8f * under);
    };
    for (const float way : {-0.75f, 1.0f}) {
        const float ends = way > 0.0f ? 1.0f : 0.78f;
        w.Piece(kRed);
        for (const float across : {-1.7f, 0.0f, 1.7f}) w.Cord(14, [&](float t) { return hang(way, t * ends, across); }, [&](float t) { return (2.0f + 0.5f * t) * z; });
        w.Piece({kCream.base, kCream.shade, kRed.line});   // two light stripes near its end
        for (const float across : {-2.0f, 0.0f, 2.0f}) w.Cord(1, [&](float t) { return hang(way, (0.70f + 0.03f * t) * ends, across) + out * (1.5f * z); }, [&](float) { return 1.8f * z; });
    }
    w.Piece(kRed);
    w.Cord(80, [&](float t) { return r.At(t, 1.1f * z, 0.9f * std::sin(kTau * (3.0f * t + 0.1f)) * z); }, [&](float t) { return (4.3f + 0.5f * std::sin(kTau * 5.0f * t)) * z; });
    w.Piece(kRed);
    w.Egg(knot + out * (0.8f * z), {r.side, r.up, out}, Vec3{4.4f, 4.8f, 3.8f} * z);
}

inline void Crown(const Body& b, Sewing& w) {
    const float z = b.c.size, wide = 0.29f * b.c.head.size.x * z, tall = 0.42f * b.c.head.size.x * z;
    const Vec3 foot = b.OnHead(0.0f, 0.95f, 0.16f), up = Normalize(b.st.headTurn * Vec3{0.12f, 1.0f, 0.10f});
    const Vec3 side = Normalize(b.st.headTurn.x - up * Dot(b.st.headTurn.x, up)), front = Cross(side, up);
    const auto round = [&](float t, float r) { return (front * std::cos(kTau * t) + side * std::sin(kTau * t)) * r; };
    w.From(foot);
    w.Piece(kGold);
    for (int row = 0; row < 3; ++row) w.Cord(26, [&](float t) { return foot + up * ((0.4f + 1.5f * static_cast<float>(row)) * z) + round(t, wide); }, [&](float) { return 1.55f * z; });
    for (int k = 0; k < 5; ++k) {   // five soft points, each with a pearl
        const float t = static_cast<float>(k) / 5.0f;
        w.Cord(7, [&](float h) { return foot + up * (Lerp(3.0f * z, tall, h)) + round(t, wide * (1.0f + 0.22f * h)); }, [&](float h) { return Lerp(2.7f, 1.0f, h) * z; });
    }
    for (int k = 0; k < 5; ++k) {
        const float t = static_cast<float>(k) / 5.0f;
        w.Piece(kGold);
        w.Ball(foot + up * (tall + 1.0f * z) + round(t, wide * 1.23f), 1.9f * z);
    }
    w.Piece(kRed);
    w.Ball(foot + up * (2.4f * z) + round(0.0f, wide + 1.1f * z), 1.75f * z);
}

inline void Glasses(const Body& b, Sewing& w) {
    const float z = b.c.size, r = std::max(1.24f * b.eyeR, 7.2f) * z, wire = 1.05f * z;
    const Basis& h = b.st.headTurn;
    w.From(b.OnHead(0.0f, 0.0f, 0.9f));
    w.Piece(kGold);
    std::array<Vec3, 2> inner{}, outer{};
    for (int n = 0; n < 2; ++n) {
        const float side = n == 0 ? 1.0f : -1.0f, turn = 0.72f * b.eyeOut;
        const Vec3 way = h * Vec3{side * std::sin(turn), 0.0f, std::cos(turn)}, right = h * Vec3{std::cos(turn), 0.0f, -side * std::sin(turn)}, at = b.Eye(side) + way * (2.0f * z);
        w.Cord(44, [&](float t) { return at + right * (r * std::cos(kTau * t)) + h.y * (r * std::sin(kTau * t)); }, [&](float) { return wire; });
        inner[static_cast<size_t>(n)] = at - right * (side * r) + h.y * (0.25f * r);
        outer[static_cast<size_t>(n)] = at + right * (side * r) + h.y * (0.25f * r);
        const Vec3 ear = b.OnHead(side * 1.03f, 0.30f, 0.05f);   // the arm runs back along the side of the head
        w.Cord(16, [&](float t) { return Lerp(outer[static_cast<size_t>(n)], ear, t) + right * (side * 1.6f * z * std::sin(3.14159f * t)); }, [&](float) { return 0.9f * wire; });
    }
    w.Cord(8, [&](float t) { return Lerp(inner[0], inner[1], t) + h.y * (1.3f * z * std::sin(3.14159f * t)); }, [&](float) { return wire; });
}

struct Item {
    const char* key;      // in the settings
    const char* name;     // in the app
    int place;
    void (*make)(const Body&, Sewing&);
};

}  // namespace wardrobe

inline constexpr std::array<wardrobe::Item, 5> kWardrobe{{
    {"bell", "Bell collar", kAtNeck, wardrobe::Bell},
    {"bow", "Bow", kAtNeck, wardrobe::Bow},
    {"scarf", "Scarf", kAtNeck, wardrobe::Scarf},
    {"crown", "Little crown", kAtHead, wardrobe::Crown},
    {"glasses", "Round glasses", kAtFace, wardrobe::Glasses},
}};

namespace wardrobe {

// Draws all of it over the finished animal: what lies behind the animal stays hidden, the white edge goes under it.
inline void Draw(uint32_t* pixels, int w, int h, const Body& b, const Outfit& outfit, const RenderOpts& o) {
    thread_local Sewing sewing;
    sewing.Start(b.s, outfit.show);
    for (int n = 0; n < kPlaces; ++n) {
        const int item = outfit.item[static_cast<size_t>(n)];
        if (item >= 0 && item < static_cast<int>(kWardrobe.size()) && kWardrobe[static_cast<size_t>(item)].place == n) kWardrobe[static_cast<size_t>(item)].make(b, sewing);
    }
    if (sewing.beads.empty()) return;

    // Only the piece of the picture it lies in, with several looks for every pixel.
    const float line = std::max(1.0f, 1.25f * o.scale), edge = std::max(2.0f, base::kOutlineCatUnits * o.scale), more = line + edge + 1.0f;
    float left = 1e9f, right = -1e9f, top = 1e9f, bottom = -1e9f;
    for (const Sewing::Bead& d : sewing.beads) {
        const float x = std::sqrt(std::max(0.0f, d.egg.quu)), y = std::sqrt(std::max(0.0f, d.egg.qvv));
        left = std::min(left, d.egg.cu - x); right = std::max(right, d.egg.cu + x);
        top = std::min(top, d.egg.cv - y); bottom = std::max(bottom, d.egg.cv + y);
    }
    const int x0 = std::max(0, static_cast<int>(std::floor(o.originX + left * o.scale - more))), x1 = std::min(w, static_cast<int>(std::ceil(o.originX + right * o.scale + more)));
    const int y0 = std::max(0, static_cast<int>(std::floor(o.originY + top * o.scale - more))), y1 = std::min(h, static_cast<int>(std::ceil(o.originY + bottom * o.scale + more)));
    if (x1 <= x0 || y1 <= y0) return;
    const int looks = o.scale > 1.7f ? 2 : 3, bw = (x1 - x0) * looks, bh = (y1 - y0) * looks;
    RenderOpts big = o;
    big.scale = o.scale * static_cast<float>(looks);
    big.originX = (o.originX - static_cast<float>(x0)) * static_cast<float>(looks);
    big.originY = (o.originY - static_cast<float>(y0)) * static_cast<float>(looks);

    // How near the animal is at every look, and the nearest piece with its tone.
    thread_local std::vector<float> animal, depth, away;
    thread_local std::vector<int16_t> egg;
    thread_local std::vector<uint8_t> what;   // 0 = nothing, else 1 + 2 * piece + (in the shade)
    // The animal matters only where a piece lies, so it is looked at only there: it is the dearest step.
    thread_local std::vector<int> from, till;
    from.assign(static_cast<size_t>(bh), bw);
    till.assign(static_cast<size_t>(bh), -1);
    for (const Sewing::Bead& d : sewing.beads) {
        const float wide = std::sqrt(std::max(1e-6f, d.egg.quu)), tall = std::sqrt(std::max(1e-6f, d.egg.qvv));
        const int r0 = std::max(0, static_cast<int>(big.originY + (d.egg.cv - tall) * big.scale - 0.5f)), r1 = std::min(bh - 1, static_cast<int>(big.originY + (d.egg.cv + tall) * big.scale + 0.5f));
        const int c0 = std::max(0, static_cast<int>(big.originX + (d.egg.cu - wide) * big.scale - 0.5f)), c1 = std::min(bw - 1, static_cast<int>(big.originX + (d.egg.cu + wide) * big.scale + 0.5f));
        for (int y = r0; y <= r1; ++y) {
            from[static_cast<size_t>(y)] = std::min(from[static_cast<size_t>(y)], c0);
            till[static_cast<size_t>(y)] = std::max(till[static_cast<size_t>(y)], c1);
        }
    }
    b.s.SeeAll(bw, bh, big, animal, egg, from.data(), till.data());
    const size_t all = static_cast<size_t>(bw) * static_cast<size_t>(bh);
    depth.assign(all, -1e9f);
    what.assign(all, uint8_t{0});
    const float inv = 1.0f / big.scale;
    for (const Sewing::Bead& d : sewing.beads) {
        const base::EllipsoidSlice& e = d.egg;
        const float wide = std::sqrt(std::max(1e-6f, e.quu)), tall = std::sqrt(std::max(1e-6f, e.qvv));
        const int r0 = std::max(0, static_cast<int>(big.originY + (e.cv - tall) * big.scale - 0.5f)), r1 = std::min(bh - 1, static_cast<int>(big.originY + (e.cv + tall) * big.scale + 0.5f));
        const int c0 = std::max(0, static_cast<int>(big.originX + (e.cu - wide) * big.scale - 0.5f)), c1 = std::min(bw - 1, static_cast<int>(big.originX + (e.cu + wide) * big.scale + 0.5f));
        for (int y = r0; y <= r1; ++y) {
            const float dy = (static_cast<float>(y) + 0.5f - big.originY) * inv - e.cv;
            for (int x = c0; x <= c1; ++x) {
                const float dx = (static_cast<float>(x) + 0.5f - big.originX) * inv - e.cu, m = 1.0f - (dx * dx * e.ia + 2.0f * dx * dy * e.ib + dy * dy * e.ic);
                if (m <= 0.0f) continue;
                const size_t i = static_cast<size_t>(y) * static_cast<size_t>(bw) + static_cast<size_t>(x);
                const float near = e.cw + e.gu * dx + e.gv * dy + std::sqrt(m * e.sg);
                if (near <= depth[i] || near <= animal[i]) continue;
                depth[i] = near;
                const float light = -0.42f * dx / wide - 0.74f * dy / tall + 0.52f * std::sqrt(m);
                what[i] = static_cast<uint8_t>(1 + 2 * d.piece + (light < 0.0f ? 1 : 0));
            }
        }
    }

    // How far every look is from what can be seen of it (in looks), for the line and the white edge round it.
    away.assign(all, 1e6f);
    for (size_t i = 0; i < all; ++i) if (what[i]) away[i] = 0.0f;
    const size_t bwide = static_cast<size_t>(bw);
    const auto closer = [&](size_t i, size_t from_, float step) { away[i] = std::min(away[i], away[from_] + step); };
    // Line and edge reach only so far round the pieces; nothing further out is ever drawn.
    const int reachOut = static_cast<int>((line + edge) * static_cast<float>(looks)) + 2;
    thread_local std::vector<int> lo, hi;
    lo.assign(static_cast<size_t>(bh), bw);
    hi.assign(static_cast<size_t>(bh), -1);
    for (int y = 0; y < bh; ++y) {
        if (till[static_cast<size_t>(y)] < 0) continue;
        for (int n = std::max(0, y - reachOut); n <= std::min(bh - 1, y + reachOut); ++n) {
            lo[static_cast<size_t>(n)] = std::min(lo[static_cast<size_t>(n)], std::max(0, from[static_cast<size_t>(y)] - reachOut));
            hi[static_cast<size_t>(n)] = std::max(hi[static_cast<size_t>(n)], std::min(bw - 1, till[static_cast<size_t>(y)] + reachOut));
        }
    }
    for (size_t y = 0; y < static_cast<size_t>(bh); ++y) for (size_t x = static_cast<size_t>(lo[y]), past = static_cast<size_t>(hi[y] + 1); x < past; ++x) {
        const size_t i = y * bwide + x;
        if (x > 0) closer(i, i - 1, 1.0f);
        if (y > 0) { closer(i, i - bwide, 1.0f); if (x > 0) closer(i, i - bwide - 1, 1.4142f); if (x + 1 < bwide) closer(i, i - bwide + 1, 1.4142f); }
    }
    for (size_t y = static_cast<size_t>(bh); y-- > 0;) for (size_t x = static_cast<size_t>(hi[y] + 1), first = static_cast<size_t>(lo[y]); x-- > first;) {
        const size_t i = y * bwide + x;
        if (x + 1 < bwide) closer(i, i + 1, 1.0f);
        if (y + 1 < static_cast<size_t>(bh)) { closer(i, i + bwide, 1.0f); if (x + 1 < bwide) closer(i, i + bwide + 1, 1.4142f); if (x > 0) closer(i, i + bwide - 1, 1.4142f); }
    }

    const float lineLooks = line * static_cast<float>(looks), edgeLooks = (line + edge) * static_cast<float>(looks), part = 1.0f / static_cast<float>(looks * looks);
    const int between = std::max(1, static_cast<int>(std::lround(0.62f * lineLooks)));
    const auto ink = [&](size_t i) -> const Ink& { return sewing.inks[static_cast<size_t>((what[i] - 1) / 2)]; };
    // The line takes its colour from the nearest piece; where two pieces meet, the one behind gives way.
    const auto lineAt = [&](int x, int y) -> const Ink* {
        const size_t i = static_cast<size_t>(y) * bwide + static_cast<size_t>(x);
        const int mine = what[i] ? (what[i] - 1) / 2 : -1, reach = mine < 0 ? static_cast<int>(lineLooks) + 1 : between;
        const Ink* found = nullptr;
        for (int way = 0; way < 9; ++way) {   // the eight ways round it
            const int ax = way % 3 - 1, ay = way / 3 - 1;
            if (!ax && !ay) continue;
            for (int k = mine < 0 ? 1 : reach; k <= reach; ++k) {
                const int far = ax && ay ? std::max(1, static_cast<int>(std::lround(0.72f * static_cast<float>(k)))) : k, px = x + ax * far, py = y + ay * far;
                if (px < 0 || py < 0 || px >= bw || py >= bh) break;
                const size_t n = static_cast<size_t>(py) * bwide + static_cast<size_t>(px);
                if (!what[n] || (what[n] - 1) / 2 == mine) continue;
                if (mine < 0 || depth[n] > depth[i]) { found = &ink(n); break; }
            }
            if (found) break;
        }
        return found;
    };
    for (int y = y0; y < y1; ++y) {
    int a = bw, z = -1;
    for (int k = (y - y0) * looks; k < (y - y0 + 1) * looks; ++k) {
        a = std::min(a, lo[static_cast<size_t>(k)]);
        z = std::max(z, hi[static_cast<size_t>(k)]);
    }
    for (int x = x0 + a / looks; z >= 0 && x <= x0 + z / looks; ++x) {
        float r = 0.0f, g = 0.0f, bl = 0.0f, over = 0.0f, under = 0.0f;
        for (int k = 0; k < looks * looks; ++k) {
            const int sx = (x - x0) * looks + k % looks, sy = (y - y0) * looks + k / looks;
            const size_t i = static_cast<size_t>(sy) * bwide + static_cast<size_t>(sx);
            if (away[i] > edgeLooks + 0.5f) continue;
            const Rgb* c = nullptr;
            if (away[i] <= lineLooks) {
                const Ink* round = lineAt(sx, sy);
                if (round) c = &round->line;
                else if (what[i]) c = (what[i] - 1) & 1 ? &ink(i).shade : &ink(i).base;
            }
            if (!c) { under += part; continue; }
            r += static_cast<float>(c->r); g += static_cast<float>(c->g); bl += static_cast<float>(c->b);
            over += part;
        }
        if (over + under <= 0.0f) continue;
        uint32_t& to = pixels[static_cast<size_t>(y) * static_cast<size_t>(w) + static_cast<size_t>(x)];
        const float left_ = 1.0f - static_cast<float>(to >> 24) / 255.0f;   // the edge fills only what is still empty there
        if (o.drawOutline && left_ > 0.0f) {
            const float white = std::min(1.0f, under + over) * left_ * 255.0f;
            uint32_t out = 0;
            for (int bit = 0; bit < 32; bit += 8) out |= static_cast<uint32_t>(std::min(255.0f, static_cast<float>((to >> bit) & 255u) + white + 0.5f)) << bit;
            to = out;
        }
        if (over > 0.0f) {
            const float n = part / over;
            BlendPremul(to, static_cast<uint8_t>(r * n + 0.5f), static_cast<uint8_t>(g * n + 0.5f), static_cast<uint8_t>(bl * n + 0.5f), std::min(1.0f, over));
        }
    }
    }
}

}  // namespace wardrobe
}  // namespace creature
}  // namespace cat
