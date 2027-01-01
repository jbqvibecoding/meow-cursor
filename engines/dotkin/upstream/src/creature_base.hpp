#pragma once

// Shared base for every Dotkin creature: turns simple 3D shapes into the flat, white-edged
// look the app uses. It knows nothing about cats, legs or ears; a body type (for example
// creature_four_leg.hpp) hands it shapes and says where each part is joined on.
//
// It uses the same method and the same maths as the black cat (ellipsoids seen by the 22 degree
// camera and fused as distance fields), with three differences:
//   1. every join has its own softness, so a thigh can melt into the body while a paw stays crisp
//   2. parts only blend near the place they are joined, never where they merely overlap on screen
//   3. any number of eggs, wrapped twice as finely, so long curves have no flat spots
//
// It has to be quick: he is drawn anew for every refresh of the screen, also on a slow computer. So the long sums go four
// at a time (F4), and nothing is worked out where it cannot be seen. skills/dotkin-app/check compares every picture with
// the plain, slow version this began as.

#include "creature_core.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

namespace cat {
namespace creature {

namespace base = cat::detail;
using base::F4;
using base::Load;
using base::Store;
using base::Bits;
using base::Pick;
using base::Steps;

struct Rgb { uint8_t r, g, b; };

struct Look {
    Rgb fill{158, 161, 170};
    Rgb farFill{136, 139, 149};   // limbs on the far side
    Rgb line{98, 101, 112};       // inner lines, where one part passes in front of another
    Rgb edge{255, 255, 255};      // sticker edge
    bool shadeFar = true;         // false: every limb has the same colour and only the lines tell them apart
    float lineWidth = 1.0f;       // of the inner lines
    float firm = 0.0f;            // 1 = cel lines: whole and even, also where two parts lie close together
    float belly = 1.0f;           // how clearly the lines between the belly and a back leg behind it show
    Rgb rim{0, 0, 0};             // a crisp light along the edge that faces up and to the left
    float rimWidth = 0.0f;        // 0 = none
    Rgb outline{0, 0, 0};         // a thin line between coat and edge, for animals so light that they vanish on a white page
    float outlineWidth = 0.0f;    // 0 = none
};

enum Part : int {
    kBody = base::kPartBody,
    kLegFL = base::kPartLegFL,
    kLegFR = base::kPartLegFR,
    kLegBL = base::kPartLegBL,
    kLegBR = base::kPartLegBR,
    kTail = base::kPartTail,
    kHead = base::kPartSkull,
    kEarL = base::kPartEarL,
    kEarR = base::kPartEarR,
    kMuzzle = base::kNumParts,
    kPartCount
};

inline bool IsLimb(int part) { return part >= kLegFL && part <= kLegBR; }

class Shapes {
public:
    base::Grid core;

    void Begin(float yaw) {
        RootTransform standing{};
        standing.yaw = yaw;
        Begin(standing);
    }
    // frame: where the whole creature is and how it is turned, tipped and squashed (the app's own root).
    void Begin(const RootTransform& frame) {
        frame_ = frame;
        eggs_.clear();
        links_.clear();
        joins_.fill({});
        used_.fill(false);
        lifted_.fill(false);
    }

    Vec3 Turn(const Vec3& direction) const { return frame_.Vec(direction); }
    Vec3 Place(const Vec3& point) const { return frame_.Pt(point); }

    // An egg with its own three axes. Returns its number, for Link.
    int Egg(int part, const Vec3& at, const Vec3& ax, const Vec3& ay, const Vec3& az, const Vec3& radius,
            bool standsOnFloor = false) {
        const Vec3 c = Place(at), a = Turn(ax), b = Turn(ay), d = Turn(az);
        const float x = radius.x * radius.x, y = radius.y * radius.y, z = radius.z * radius.z;
        used_[static_cast<size_t>(part)] = true;
        eggs_.push_back(base::MakeSlice(
            static_cast<uint8_t>(part), c,
            a.x * a.x * x + b.x * b.x * y + d.x * d.x * z,
            a.x * a.y * x + b.x * b.y * y + d.x * d.y * z,
            a.x * a.z * x + b.x * b.z * y + d.x * d.z * z,
            a.y * a.y * x + b.y * b.y * y + d.y * d.y * z,
            a.y * a.z * x + b.y * b.z * y + d.y * d.z * z,
            a.z * a.z * x + b.z * b.z * y + d.z * d.z * z,
            standsOnFloor, frame_.origin.y));
        return Count() - 1;
    }
    int Egg(int part, const Vec3& at, const Vec3& radius, bool standsOnFloor = false) {
        return Egg(part, at, {1.0f, 0.0f, 0.0f}, {0.0f, 1.0f, 0.0f}, {0.0f, 0.0f, 1.0f}, radius, standsOnFloor);
    }
    int Ball(int part, const Vec3& at, float r, bool standsOnFloor = false) {
        return Egg(part, at, {r, r, r}, standsOnFloor);
    }

    // Wraps a tight skin around two eggs. soft = how far it melts into what the part already has.
    void Link(int part, int a, int b, float soft = 0.0f) { links_.push_back({part, a, b, soft}); }

    // A bone: thick at one end, thin at the other. from = the egg it carries on from, if there is one.
    // Returns the egg at its far end.
    int Bone(int part, const Vec3& a, float ra, const Vec3& b, float rb, float soft, int from = -1) {
        constexpr int kSteps = 4;   // the ones between only tell the inner lines how near the bone is
        const int first = from >= 0 ? from : Ball(part, a, ra);
        int last = first;
        for (int i = 1; i <= kSteps; ++i) {
            const float t = static_cast<float>(i) / static_cast<float>(kSteps);
            last = Ball(part, Lerp(a, b, t), Lerp(ra, rb, t));
        }
        Link(part, first, last, soft);
        return last;
    }

    // Where a part grows out of another one. It melts in within reach of that point, and nowhere else.
    // crease = how clearly a limb's bulk is drawn on the body (a rabbit's haunch: 1, a cat's shoulder: 0).
    void Join(int part, int onto, const Vec3& at, float reach, float soft, float crease = 0.0f) {
        const ProjPoint p = ProjectIso(Place(at));
        joins_[static_cast<size_t>(part)] = {onto, p.u, p.v, reach, soft, crease, p.depth};
    }

    // The whole picture in one go. A creature with its own extras calls the steps below itself.
    void Prepare(float scale) {
        Reach();
        Fuse(scale);
    }

    void Render(uint32_t* pixels, int w, int h, const RenderOpts& opts, const Look& look) {
        Prepare(opts.scale);
        if (opts.drawShadow) Shadow(pixels, w, h, opts);
        Fill(pixels, w, h, opts, look);
        ShadeFarLimbs(pixels, w, h, opts, look);
        if (look.rimWidth > 0.0f) DrawRim(pixels, w, h, opts, look);
        if (opts.drawRims) DrawInnerLines(pixels, w, h, opts, look);
    }

    // The light edge of cel painting: flat and crisp, widest where the outline faces the light, gone where it turns away.
    void DrawRim(uint32_t* pixels, int w, int h, const RenderOpts& o, const Look& look) const {
        const float inv = 1.0f / std::max(o.scale, 1e-4f);
        const float du = -0.62f * look.rimWidth, dv = -0.78f * look.rimWidth, inside = 0.9f;   // a thin black line stays outside it
        for (int y = 0; y < h; ++y) {
            const float v = (static_cast<float>(y) + 0.5f - o.originY) * inv;
            for (int x = 0; x < w; ++x) {
                const float u = (static_cast<float>(x) + 0.5f - o.originX) * inv;
                const float d = Sample(core.sum.data(), u, v);
                if (d > -inside + inv || d < -look.rimWidth - inside - inv) continue;
                const float lit = Clamp((Sample(core.sum.data(), u + du, v + dv) + inside) * o.scale + 0.5f, 0.0f, 1.0f);
                BlendPremul(pixels[y * w + x], look.rim.r, look.rim.g, look.rim.b, lit * Clamp((-inside - d) * o.scale + 0.5f, 0.0f, 1.0f));
            }
        }
    }

    int Count() const { return static_cast<int>(eggs_.size()); }

    // How far a point of the picture is from the creature's outline; below zero is inside.
    float Skin(float u, float v) const { return Sample(core.sum.data(), u, v); }
    // The same for its head and ears alone.
    float HeadSkin(float u, float v) {
        return std::min(Sample(Field(kHead), u, v), std::min(Sample(Field(kEarL), u, v), Sample(Field(kEarR), u, v)));
    }
    // The same two for four points at once, and the part of the picture outside which both are simply far away.
    F4 Skin(F4 u, F4 v) const { return Take(core.sum.data(), Spots(u, v)); }
    F4 HeadSkin(F4 u, F4 v) {
        const Four s = Spots(u, v);
        return base::Min(Take(Field(kHead), s), base::Min(Take(Field(kEarL), s), Take(Field(kEarR), s)));
    }
    std::array<float, 4> Extent() const {
        return {core.gx, core.gy, core.gx + static_cast<float>(core.gw - 1) * core.gs, core.gy + static_cast<float>(core.gh - 1) * core.gs};
    }
    // Which part is in front at a point of the picture, and which place on the standing creature that is. For markings.
    bool Front(float u, float v, int& part, Vec3& at, int* egg = nullptr) const {
        float best = -1e9f, near = 1e9f, w = 0.0f;
        int which = 0;
        bool hit = false;
        for (const base::EllipsoidSlice& e : eggs_) {
            const float dx = u - e.cu, dy = v - e.cv, m = 1.0f - (dx * dx * e.ia + 2.0f * dx * dy * e.ib + dy * dy * e.ic);
            if (m > 0.0f) {
                const float d = e.cw + e.gu * dx + e.gv * dy + std::sqrt(m * e.sg);
                if (!hit || d > best) { best = d; w = d; part = e.part; which = static_cast<int>(&e - eggs_.data()); }
                hit = true;
            } else if (!hit && -m < near) {   // where two parts melt together the skin lies a little outside both
                near = -m; w = e.cw + e.gu * dx + e.gv * dy; part = e.part; which = static_cast<int>(&e - eggs_.data());
            }
        }
        if (!hit && near > 1.5f) return false;
        at = Spot(u, v, w);
        if (egg) *egg = which;
        return true;
    }
    // The place on the standing creature that belongs to a point of the picture and how near it is.
    Vec3 Spot(float u, float v, float w) const {
        const Vec3 p = Vec3{u, -v * kCosE + w * kSinE, v * kSinE + w * kCosE} - Place({});
        return {Dot(p, Turn({1.0f, 0.0f, 0.0f})), Dot(p, Turn({0.0f, 1.0f, 0.0f})), Dot(p, Turn({0.0f, 0.0f, 1.0f}))};
    }
    int PartOf(int egg) const { return eggs_[static_cast<size_t>(egg)].part; }
    int Eggs() const { return static_cast<int>(eggs_.size()); }
    // Does this one egg cover the point, and how far toward us is it there?
    bool Covers(int egg, float u, float v, float& w) const {
        const base::EllipsoidSlice& e = eggs_[static_cast<size_t>(egg)];
        const float dx = u - e.cu, dy = v - e.cv, m = 1.0f - (dx * dx * e.ia + 2.0f * dx * dy * e.ib + dy * dy * e.ic);
        if (m <= 0.0f) return false;
        w = e.cw + e.gu * dx + e.gv * dy + std::sqrt(m * e.sg);
        return true;
    }
    // Front for a whole picture: every egg is drawn once, the nearest stays. egg = -1 where there is none.
    void SeeAll(int w, int h, const RenderOpts& o, std::vector<float>& depth, std::vector<int16_t>& egg,
                const int* from = nullptr, const int* to_ = nullptr) const {   // for each row, the only columns anybody asks about
        depth.assign(static_cast<size_t>(w) * static_cast<size_t>(h), -1e9f);
        egg.assign(depth.size(), int16_t{-1});
        const float inv = 1.0f / std::max(o.scale, 1e-4f);
        for (size_t n = 0; n < eggs_.size(); ++n) {
            const base::EllipsoidSlice& e = eggs_[n];
            const float tall = std::sqrt(std::max(0.0f, e.qvv));
            const int y0 = std::max(0, static_cast<int>(o.originY + (e.cv - tall) * o.scale - 0.5f)), y1 = std::min(h - 1, static_cast<int>(o.originY + (e.cv + tall) * o.scale + 0.5f));
            for (int y = y0; y <= y1; ++y) {
                const float dy = (static_cast<float>(y) + 0.5f - o.originY) * inv - e.cv, b = e.ib * dy, d = b * b - e.ia * (e.ic * dy * dy - 1.0f);
                if (d <= 0.0f) continue;
                const float half = std::sqrt(d) / e.ia, mid = e.cu - b / e.ia;
                int x0 = std::max(0, static_cast<int>(std::ceil(o.originX + (mid - half) * o.scale - 0.5f))), x1 = std::min(w - 1, static_cast<int>(std::floor(o.originX + (mid + half) * o.scale - 0.5f)));
                if (from) { x0 = std::max(x0, from[y]); x1 = std::min(x1, to_[y]); }
                float* const to = depth.data() + static_cast<size_t>(y) * static_cast<size_t>(w);
                int16_t* const who = egg.data() + static_cast<size_t>(y) * static_cast<size_t>(w);
                for (int x = x0; x <= x1; ++x) {
                    const float dx = (static_cast<float>(x) + 0.5f - o.originX) * inv - e.cu, m = 1.0f - (dx * dx * e.ia + 2.0f * dx * dy * e.ib + dy * dy * e.ic);
                    const float at = e.cw + e.gu * dx + e.gv * dy + std::sqrt(std::max(0.0f, m) * e.sg);
                    if (at > to[x]) { to[x] = at; who[x] = static_cast<int16_t>(n); }
                }
            }
        }
    }
    Vec3 PointAt(float u, float v, float w) const { return Spot(u, v, w); }
    Vec3 Middle(int egg) const { const base::EllipsoidSlice& e = eggs_[static_cast<size_t>(egg)]; return Spot(e.cu, e.cv, e.cw); }
    // Says that a leg is lifted and may come before his face.
    void Lifted(int leg, bool yes) { lifted_[static_cast<size_t>(leg)] = yes; }
    // How much of this spot on his head is covered by a lifted paw. For eyes, which are drawn last.
    float PawOver(float u, float v, float scale) {
        Depths d{};
        float cover = 0.0f;
        for (const int leg : {kLegFL, kLegFR}) {
            if (!lifted_[static_cast<size_t>(leg)] || Sample(Field(leg), u, v) * scale > 0.5f) continue;
            DepthsAt(u, v, d);
            if (d[static_cast<size_t>(leg)] < -1e8f) continue;
            cover = std::max(cover, Smoothstep(-1.5f, 1.0f, d[static_cast<size_t>(leg)] - d[kHead]) * Clamp(0.5f - Sample(Field(leg), u, v) * scale, 0.0f, 1.0f));
        }
        return cover;
    }

private:
    struct LinkInfo { int part, a, b; float soft; };
    struct JoinInfo { int onto = kBody; float u = 0.0f, v = 0.0f, reach = 0.0f, soft = 0.0f, crease = 0.0f, depth = 0.0f; };
    using Depths = std::array<float, kPartCount>;

    static constexpr int kDirs = 64;   // a power of two

    RootTransform frame_{};
    std::vector<base::EllipsoidSlice> eggs_;
    std::vector<std::array<float, kDirs>> reach_;
    std::array<float, kDirs> cos_{}, sin_{};
    struct FourEggs { float cu[4], cv[4], r2[4], ia[4], ib[4], ic[4], cw[4], gu[4], gv[4], sg[4], rad[4]; };
    struct Bunch { std::vector<FourEggs> eggs; float x0, y0, x1, y1; };
    std::array<Bunch, kPartCount> bunch_;                    // the same eggs, four side by side, for each part, and where they are
    std::array<std::vector<int>, kPartCount> eggsOf_;        // which eggs a part has
    std::array<std::array<int, 4>, kPartCount> touched_{};   // the part of the grid it has written to
    std::vector<LinkInfo> links_;
    std::array<JoinInfo, kPartCount> joins_{};
    std::array<bool, kPartCount> used_{};
    std::array<bool, kPartCount> lifted_{};
    std::vector<float> showing_, shade_;
    std::vector<float> lineR_, lineX_, lineY_, lineBuf_;     // only there so that no memory is asked for in every picture
    std::vector<std::vector<Vec2>> loops_;
    std::vector<int> column_;
    std::vector<float> near_;
    std::vector<float> between_, rowA_, rowB_;
    std::vector<float> muzzle_;   // the black cat has nine parts; a muzzle is the tenth

    float* Field(int part) {
        return part == kMuzzle ? muzzle_.data() : core.fields[static_cast<size_t>(part)].data();
    }

    // How far every egg reaches in each direction of the picture.
    void Reach() {
        if (cos_[0] == 0.0f) {
            for (int j = 0; j < kDirs; ++j) {
                const float a = kTau * static_cast<float>(j) / static_cast<float>(kDirs);
                cos_[static_cast<size_t>(j)] = std::cos(a);
                sin_[static_cast<size_t>(j)] = std::sin(a);
            }
        }
        reach_.resize(eggs_.size());
        for (size_t i = 0; i < eggs_.size(); ++i) {
            const base::EllipsoidSlice& e = eggs_[i];
            for (size_t j = 0; j < kDirs; j += 4) {
                const F4 c = Load(&cos_[j]), s = Load(&sin_[j]);
                const F4 q = F4(e.quu) * c * c + F4(2.0f * e.quv) * c * s + F4(e.qvv) * s * s;
                Store(&reach_[i][j], F4(e.cu) * c + F4(e.cv) * s + base::Root(base::Max(q, F4(1e-6f))));
            }
        }
        for (std::vector<int>& list : eggsOf_) list.clear();
        for (int i = 0; i < Count(); ++i) eggsOf_[eggs_[static_cast<size_t>(i)].part].push_back(i);
        for (int p = 0; p < kPartCount; ++p) SideBySide(p);
    }

    void SideBySide(int part) {
        Bunch& b = bunch_[static_cast<size_t>(part)];
        b.eggs.clear();
        b.x0 = b.y0 = 1e9f;
        b.x1 = b.y1 = -1e9f;
        int n = 0;
        for (const int one : eggsOf_[static_cast<size_t>(part)]) {
            const base::EllipsoidSlice& e = eggs_[static_cast<size_t>(one)];
            if (n % 4 == 0) b.eggs.push_back({});
            FourEggs& f = b.eggs.back();
            const int i = n++ % 4;
            f.cu[i] = e.cu; f.cv[i] = e.cv; f.r2[i] = e.r2; f.ia[i] = e.ia; f.ib[i] = e.ib; f.ic[i] = e.ic;
            f.cw[i] = e.cw; f.gu[i] = e.gu; f.gv[i] = e.gv; f.sg[i] = e.sg; f.rad[i] = e.rad;
            const float r = std::sqrt(e.r2) + 0.01f;
            b.x0 = std::min(b.x0, e.cu - r);
            b.x1 = std::max(b.x1, e.cu + r);
            b.y0 = std::min(b.y0, e.cv - r);
            b.y1 = std::max(b.y1, e.cv + r);
        }
        for (int i = n % 4; i > 0 && i < 4; ++i) { b.eggs.back().r2[i] = -1.0f; b.eggs.back().rad[i] = -1e9f; }   // an empty place: nothing ever hits it
    }

    // How near the front of a part is under a point; far below zero where there is nothing of it.
    float Front(int part, float u, float v) const {
        const Bunch& b = bunch_[static_cast<size_t>(part)];
        if (u < b.x0 || u > b.x1 || v < b.y0 || v > b.y1) return -1e9f;
        const F4 pu(u), pv(v), one(1.0f), two(2.0f), zero(0.0f);
        F4 best(-1e9f);
        for (const FourEggs& e : b.eggs) {
            const F4 dx = pu - Load(e.cu), dy = pv - Load(e.cv), xx = dx * dx, yy = dy * dy;
            const F4 far = xx + yy > Load(e.r2);
            if (Bits(far) == 15) continue;
            const F4 m = one - (xx * Load(e.ia) + two * dx * dy * Load(e.ib) + yy * Load(e.ic));
            const F4 d = Load(e.cw) + Load(e.gu) * dx + Load(e.gv) * dy + base::Root(base::Max(m, zero) * Load(e.sg));
            best = base::Max(best, Pick(base::Not(far, m > zero), d, F4(-1e9f)));
        }
        float d[4];
        Store(d, best);
        return std::max(std::max(d[0], d[1]), std::max(d[2], d[3]));
    }

    // Four places at a time. The best of eight tells which places the skin can matter for at all; for these the
    // direction is then narrowed down in steps of four, two and one.
    void Wrap(float* f, const LinkInfo& l) {
        const std::array<float, kDirs>& ra = reach_[static_cast<size_t>(l.a)];
        const std::array<float, kDirs>& rb = reach_[static_cast<size_t>(l.b)];
        alignas(16) float dir[kDirs][4];   // cosine, sine, reach
        for (size_t j = 0; j < kDirs; ++j) {
            dir[j][0] = cos_[j];
            dir[j][1] = sin_[j];
            dir[j][2] = std::max(ra[j], rb[j]);
            dir[j][3] = 0.0f;
        }
        constexpr int kEighth = kDirs / 8;
        constexpr float kPad = base::kGridPad;
        const int x0 = std::max(0, static_cast<int>(std::floor((-dir[kDirs / 2][2] - kPad - core.gx) / core.gs)));
        const int x1 = std::min(core.gw - 1, static_cast<int>(std::ceil((dir[0][2] + kPad - core.gx) / core.gs)));
        const int y0 = std::max(0, static_cast<int>(std::floor((-dir[kDirs * 3 / 4][2] - kPad - core.gy) / core.gs)));
        const int y1 = std::min(core.gh - 1, static_cast<int>(std::ceil((dir[kDirs / 4][2] + kPad - core.gy) / core.gs)));
        std::array<int, 4>& all = touched_[static_cast<size_t>(l.part)];
        all = {std::min(all[0], x0), std::min(all[1], y0), std::max(all[2], x1), std::max(all[3], y1)};
        const base::EllipsoidSlice& ea = eggs_[static_cast<size_t>(l.a)];
        const base::EllipsoidSlice& eb = eggs_[static_cast<size_t>(l.b)];
        const float mu = 0.5f * (ea.cu + eb.cu), mv = 0.5f * (ea.cv + eb.cv);
        const auto size = [](const base::EllipsoidSlice& e) { return std::sqrt(std::max(e.quu, e.qvv) + std::abs(e.quv)); };
        const float far = std::max(size(ea), size(eb)) + 0.5f * FastHypot(ea.cu - eb.cu, ea.cv - eb.cv);
        const F4 soft(l.soft), pad(kPad), deep(-7.0f), zero(0.0f), gx(core.gx), gs(core.gs), reach(far);
        near_.resize(static_cast<size_t>(core.gw) + 8);
        int nearFrom = 1 << 20, nearTo = -1;   // for which places of the row above near_ knows the direction
        for (int y = y0; y <= y1; ++y) {
            const float v = core.gy + static_cast<float>(y) * core.gs, dv2 = (v - mv) * (v - mv);
            // The eight directions make an octagon round the skin: where it begins and ends in this row.
            float from = -1e9f, to = 1e9f;
            for (int k = 0; k < 8; ++k) {
                const float c = dir[k * kEighth][0], room = kPad + dir[k * kEighth][2] - v * dir[k * kEighth][1];
                if (c > 0.1f) to = std::min(to, room / c);
                else if (c < -0.1f) from = std::max(from, room / c);
            }
            if (from > to + 2.0f * core.gs) continue;
            const int xa = std::max(x0, static_cast<int>((std::max(from, core.gx) - core.gx) / core.gs) - 1) & ~3;   // the same four in every row
            const int xb = std::min(x1, static_cast<int>((std::max(to, core.gx) - core.gx) / core.gs) + 2);
            float* const row = f + static_cast<size_t>(y) * static_cast<size_t>(core.gw);
            const F4 pv(v);
            const int knownFrom = nearFrom, knownTo = nearTo;
            nearFrom = 1 << 20;
            // Of the eight directions two do not change along the row, and the others are the same two numbers with a sign.
            F4 r8[8];
            for (int k = 0; k < 8; ++k) r8[k] = F4(v * dir[k * kEighth][1] - dir[k * kEighth][2]);
            const F4 slant(dir[kEighth][0]), upright = base::Max(r8[2], r8[6]);
            for (int x = xa; x <= xb; x += 4) {   // what lies past the end is too far away and stays as it is
                const F4 old = Load(row + x), u = gx + Steps(x) * gs;
                const F4 lim = reach + base::Min(old + soft, pad), du = u - F4(mu);
                int on = 15 & ~Bits((old < deep) | (lim < zero) | (du * du + F4(dv2) > lim * lim));
                if (!on) continue;
                const F4 su = u * slant;
                const F4 d0 = r8[0] + u, d4 = r8[4] - u, d1 = r8[1] + su, d3 = r8[3] - su, d5 = r8[5] - su, d7 = r8[7] + su;
                F4 best = base::Max(base::Max(base::Max(d0, d4), upright), base::Max(base::Max(d1, d3), base::Max(d5, d7)));
                on &= ~Bits((best > old + soft) | (best > pad));
                if (!on) continue;
                const F4 e(static_cast<float>(kEighth));   // which of the eight it was
                F4 at = base::Not(d0 >= best, Pick(d1 >= best, e, Pick(r8[2] >= best, F4(2.0f) * e, Pick(d3 >= best, F4(3.0f) * e,
                        Pick(d4 >= best, F4(4.0f) * e, Pick(d5 >= best, F4(5.0f) * e, Pick(r8[6] >= best, F4(6.0f) * e, F4(7.0f) * e)))))));
                F4 c, s, h, right, left;
                int j0 = 0, j1 = 0, j2 = 0, j3 = 0;
                const auto aim = [&](F4 to) {
                    float a[4];
                    Store(a, to);
                    j0 = static_cast<int>(a[0]); j1 = static_cast<int>(a[1]); j2 = static_cast<int>(a[2]); j3 = static_cast<int>(a[3]);
                };
                const auto over = [&](int step) {   // how far outside, in the direction so many steps on
                    base::Three(dir[(j0 + step) & (kDirs - 1)], dir[(j1 + step) & (kDirs - 1)], dir[(j2 + step) & (kDirs - 1)], dir[(j3 + step) & (kDirs - 1)], c, s, h);
                    return u * c + pv * s - h;
                };
                // The row above mostly knows the direction already. It counts if it is as good as the best of the eight.
                F4 was;
                bool known = x >= knownFrom && x + 3 <= knownTo;
                if (known) {
                    was = Load(&near_[static_cast<size_t>(x)]);
                    aim(was);
                    const F4 d = over(0);
                    const F4 turned = base::Abs(was - at), off = base::Min(turned, base::Abs(turned - F4(static_cast<float>(kDirs))));
                    known = !(Bits((d < best) | (off > F4(4.5f))) & on);   // and near that one, or it is the other side of him
                    if (known) { best = d; at = was; }
                }
                if (!known) {
                    aim(at);
                    for (int step = kEighth / 2; step > 1; step /= 2) {
                        const F4 r = over(step), n = over(-step), isR = r > best, isL = base::Not(isR, n > best), by(static_cast<float>(step));
                        best = Pick(isR, r, Pick(isL, n, best));
                        at = at + (isR & by) - (isL & by);
                        aim(at);
                    }
                }
                right = over(1);
                left = over(-1);
                for (;;) {
                    const F4 isR = right > best, isL = base::Not(isR, left > best);
                    if (!(Bits(isR | isL) & on)) break;
                    const F4 before = best, one(1.0f);
                    best = Pick(isR, right, Pick(isL, left, best));
                    at = at + (isR & one) - (isL & one);
                    aim(at);
                    const F4 r = over(1), n = over(-1);
                    right = Pick(isL, before, Pick(isR, r, right));
                    left = Pick(isR, before, Pick(isL, n, left));
                }
                Store(&near_[static_cast<size_t>(x)], at);
                if (nearFrom == 1 << 20) nearFrom = x;
                else if (nearTo != x - 1) nearFrom = x;   // only the last unbroken run counts
                nearTo = x + 3;
                const F4 bend = F4(2.0f) * best - left - right, side = right - left;
                best = Pick(bend > F4(1e-5f), best + side * side / (F4(8.0f) * bend), best);   // round off between directions
                F4 cell = base::Min(old, best);
                if (l.soft > 0.0f) {
                    const F4 pull = base::Max(soft - base::Abs(old - best), zero);
                    cell = cell - pull * pull / F4(4.0f * l.soft);
                }
                if (on != 15) cell = Pick(F4(on & 1 ? 1.0f : 0.0f, on & 2 ? 1.0f : 0.0f, on & 4 ? 1.0f : 0.0f, on & 8 ? 1.0f : 0.0f) > zero, cell, old);
                Store(row + x, cell);
            }
        }
    }

    // The part of the grid a part can touch.
    std::array<int, 4> PartBox(int part) const {
        float x0 = 1e9f, y0 = 1e9f, x1 = -1e9f, y1 = -1e9f;
        for (const base::EllipsoidSlice& e : eggs_) {
            if (e.part != part) continue;
            const float r = e.rad * 1.5f + 4.0f;
            x0 = std::min(x0, e.cu - r);
            x1 = std::max(x1, e.cu + r);
            y0 = std::min(y0, e.cv - r);
            y1 = std::max(y1, e.cv + r);
        }
        return {std::max(0, static_cast<int>(std::floor((x0 - core.gx) / core.gs))),
                std::max(0, static_cast<int>(std::floor((y0 - core.gy) / core.gs))),
                std::min(core.gw - 1, static_cast<int>(std::ceil((x1 - core.gx) / core.gs))),
                std::min(core.gh - 1, static_cast<int>(std::ceil((y1 - core.gy) / core.gs)))};
    }

    // The same, but only as far as anything was written.
    std::array<int, 4> LineBox(int part) const {
        const std::array<int, 4> b = PartBox(part), &w = touched_[static_cast<size_t>(part)];
        return {std::max(b[0], w[0]), std::max(b[1], w[1]), std::min(b[2], w[2]), std::min(b[3], w[3])};
    }

    void Fuse(float scale) {
        float x0 = 1e9f, y0 = 1e9f, x1 = -1e9f, y1 = -1e9f;
        for (const base::EllipsoidSlice& e : eggs_) {
            const float rx = std::sqrt(std::max(e.quu, 0.0f)), ry = std::sqrt(std::max(e.qvv, 0.0f));
            x0 = std::min(x0, e.cu - rx);
            x1 = std::max(x1, e.cu + rx);
            y0 = std::min(y0, e.cv - ry);
            y1 = std::max(y1, e.cv + ry);
        }
        core.gs = Clamp(1.0f / std::max(scale, 0.1f), 0.5f, 1.2f);
        core.gx = std::floor((x0 - base::kGridPad) / core.gs) * core.gs;
        core.gy = std::floor((y0 - base::kGridPad) / core.gs) * core.gs;
        core.EnsureGrid(std::max(4, static_cast<int>(std::ceil((x1 + base::kGridPad - core.gx) / core.gs)) + 1),
                        std::max(4, static_cast<int>(std::ceil((y1 + base::kGridPad - core.gy) / core.gs)) + 1));
        const size_t n = static_cast<size_t>(core.gw) * static_cast<size_t>(core.gh);
        if (muzzle_.size() < static_cast<size_t>(core.cap)) muzzle_.resize(static_cast<size_t>(core.cap));

        for (int p = 0; p < kPartCount; ++p) {
            std::fill(Field(p), Field(p) + n, base::kFarDist);
            touched_[static_cast<size_t>(p)] = {core.gw, core.gh, -1, -1};
        }
        for (const LinkInfo& l : links_) Wrap(Field(l.part), l);

        std::memcpy(core.sum.data(), Field(kBody), n * sizeof(float));
        for (int p = 0; p < kPartCount; ++p) {
            if (p == kBody || !used_[static_cast<size_t>(p)]) continue;
            const JoinInfo& j = joins_[static_cast<size_t>(p)];
            const float* mine = Field(p);
            const float* onto = Field(j.onto);
            const std::array<int, 4>& b = touched_[static_cast<size_t>(p)];
            const F4 none(base::kFarDist), one(1.0f), zero(0.0f), soft(j.soft), gx(core.gx), gs(core.gs), ju(j.u);
            for (int y = b[1]; y <= b[3]; ++y) {
                const float dv = core.gy + static_cast<float>(y) * core.gs - j.v;
                const F4 dv2(dv * dv);
                const size_t row = static_cast<size_t>(y) * static_cast<size_t>(core.gw);
                for (int x = b[0]; x <= b[2]; x += 4) {   // past the end there is either nothing or something that only gets its own number again
                    const size_t q = row + static_cast<size_t>(x);
                    const F4 m = Load(mine + q), here = m < none;
                    if (!Bits(here)) continue;
                    const F4 o = Load(onto + q), apart = base::Abs(o - m), near = apart < soft;
                    F4 d = base::Min(o, m);
                    if (Bits(near)) {
                        const F4 du = gx + Steps(x) * gs - ju;
                        const F4 k = soft * (one - base::Smooth4(j.reach, 1.8f * j.reach, base::Root(du * du + dv2)));
                        const F4 h = base::Max(k - apart, zero);
                        d = Pick(near & (k > zero), d - h * h / (F4(4.0f) * k), d);
                    }
                    const F4 was = Load(&core.sum[q]);
                    Store(&core.sum[q], Pick(here, base::Min(was, d), was));
                }
            }
        }
        core.SoftenField(core.sum.data(), 1, {0, 0, core.gw - 1, core.gh - 1});
    }

    float Sample(const float* f, float u, float v) const {
        const float fx = (u - core.gx) / core.gs, fy = (v - core.gy) / core.gs;
        const int x = static_cast<int>(std::floor(fx)), y = static_cast<int>(std::floor(fy));
        if (x < 0 || y < 0 || x >= core.gw - 1 || y >= core.gh - 1) return base::kFarDist;
        const float tx = fx - static_cast<float>(x), ty = fy - static_cast<float>(y);
        const float* a = f + static_cast<size_t>(y) * static_cast<size_t>(core.gw) + x;
        const float* b = a + core.gw;
        return Lerp(Lerp(a[0], a[1], tx), Lerp(b[0], b[1], tx), ty);
    }

    struct Four { size_t q[4]; F4 tx, ty, in; };   // four places on the grid
    Four Spots(F4 u, F4 v) const {
        const F4 fx = (u - F4(core.gx)) / F4(core.gs), fy = (v - F4(core.gy)) / F4(core.gs), zero(0.0f);
        const F4 w(static_cast<float>(core.gw - 1)), h(static_cast<float>(core.gh - 1));
        Four s;
        s.in = base::Not((fx < zero) | (fy < zero), (fx < w) & (fy < h));
        float x[4], y[4], cx[4], cy[4];
        Store(x, s.in & fx);
        Store(y, s.in & fy);
        for (int i = 0; i < 4; ++i) {
            const int ix = static_cast<int>(x[i]), iy = static_cast<int>(y[i]);
            s.q[i] = static_cast<size_t>(iy) * static_cast<size_t>(core.gw) + static_cast<size_t>(ix);
            cx[i] = static_cast<float>(ix);
            cy[i] = static_cast<float>(iy);
        }
        s.tx = fx - Load(cx);
        s.ty = fy - Load(cy);
        return s;
    }
    F4 Take(const float* f, const Four& s) const {
        if (!Bits(s.in)) return F4(base::kFarDist);
        const float *a = f + s.q[0], *b = f + s.q[1], *c = f + s.q[2], *d = f + s.q[3];
        const int g = core.gw;
        const F4 p(a[0], b[0], c[0], d[0]), q(a[1], b[1], c[1], d[1]), r(a[g], b[g], c[g], d[g]), z(a[g + 1], b[g + 1], c[g + 1], d[g + 1]);
        const F4 up = p + (q - p) * s.tx, low = r + (z - r) * s.tx;
        return Pick(s.in, up + (low - up) * s.ty, F4(base::kFarDist));
    }

    // How near the front of each part is, under one point of the picture.
    void DepthsAt(float u, float v, Depths& out) const {
        for (int p = 0; p < kPartCount; ++p) out[static_cast<size_t>(p)] = Front(p, u, v);
    }

    static float NearestExcept(const Depths& d, int skip) {
        float best = -1e9f;
        for (int p = 0; p < kPartCount; ++p) {
            if (p != skip) best = std::max(best, d[static_cast<size_t>(p)]);
        }
        return best;
    }

    struct Box { int x0, y0, x1, y1; };
    Box ScreenBox(const std::array<int, 4>& g, int w, int h, const RenderOpts& o) const {
        auto sx = [&](int x) { return o.originX + (core.gx + static_cast<float>(x) * core.gs) * o.scale; };
        auto sy = [&](int y) { return o.originY + (core.gy + static_cast<float>(y) * core.gs) * o.scale; };
        return {std::max(0, static_cast<int>(std::floor(sx(g[0])))), std::max(0, static_cast<int>(std::floor(sy(g[1])))),
                std::min(w - 1, static_cast<int>(std::ceil(sx(g[2])))),
                std::min(h - 1, static_cast<int>(std::ceil(sy(g[3]))))};
    }

public:
    void Fill(uint32_t* pixels, int w, int h, const RenderOpts& o, const Look& look) {
        const float inv = 1.0f / std::max(o.scale, 1e-4f);
        const float linePx = look.outlineWidth > 0.0f ? std::max(1.0f, look.outlineWidth * o.scale) : 0.0f;
        const float edgePx = std::max(2.0f, base::kOutlineCatUnits * o.scale) + 0.6f * linePx;
        Box b = ScreenBox({0, 0, core.gw - 1, core.gh - 1}, w, h, o);
        // Between which two numbers of the grid every column of pixels lies: the same for all rows.
        column_.resize(static_cast<size_t>(w) + 4);
        between_.resize(static_cast<size_t>(w) + 4);
        rowA_.resize(static_cast<size_t>(w) + 4);
        rowB_.resize(static_cast<size_t>(w) + 4);
        int first = w, last = -1;
        for (int x = b.x0; x <= b.x1; ++x) {
            const float fx = ((static_cast<float>(x) + 0.5f - o.originX) * inv - core.gx) / core.gs, whole = std::floor(fx);
            const int c = static_cast<int>(whole);
            if (c < 0 || c >= core.gw - 1) continue;
            first = std::min(first, x);
            last = x;
            column_[static_cast<size_t>(x)] = c;
            between_[static_cast<size_t>(x)] = fx - whole;
        }
        if (last < 0) return;
        for (int x = last + 1; x < last + 4; ++x) {
            column_[static_cast<size_t>(x)] = column_[static_cast<size_t>(last)];
            between_[static_cast<size_t>(x)] = between_[static_cast<size_t>(last)];
        }
        const auto across = [&](int y, std::vector<float>& out) {
            const float* f = core.sum.data() + static_cast<size_t>(y) * static_cast<size_t>(core.gw);
            for (int x = first; x <= last; x += 4) {
                const int* c = &column_[static_cast<size_t>(x)];
                const F4 a(f[c[0]], f[c[1]], f[c[2]], f[c[3]]), n(f[c[0] + 1], f[c[1] + 1], f[c[2] + 1], f[c[3] + 1]);
                Store(&out[static_cast<size_t>(x)], a + (n - a) * Load(&between_[static_cast<size_t>(x)]));
            }
        };
        uint32_t fill = 0;
        BlendPremul(fill, look.fill.r, look.fill.g, look.fill.b, 1.0f);
        const F4 scale(o.scale), outside(edgePx + 0.5f), inside(-0.5f);
        int ready = -9;   // which row of the grid rowA_ holds; rowB_ holds the next
        for (int y = b.y0; y <= b.y1; ++y) {
            const float fy = ((static_cast<float>(y) + 0.5f - o.originY) * inv - core.gy) / core.gs, whole = std::floor(fy);
            const int r = static_cast<int>(whole);
            if (r < 0 || r >= core.gh - 1) continue;
            if (r != ready) {
                if (r == ready + 1) rowA_.swap(rowB_);
                else across(r, rowA_);
                across(r + 1, rowB_);
                ready = r;
            }
            const F4 ty(fy - whole);
            uint32_t* const line = pixels + static_cast<size_t>(y) * static_cast<size_t>(w);
            for (int x = first; x <= last; x += 4) {
                const F4 a = Load(&rowA_[static_cast<size_t>(x)]), n = Load(&rowB_[static_cast<size_t>(x)]);
                const F4 far = (a + (n - a) * ty) * scale;
                const int on = Bits(far < outside);
                if (!on) continue;
                const int full = Bits(far < inside);
                float d[4];
                Store(d, far);
                for (int i = 0; i < 4 && x + i <= last; ++i) {
                    if (full >> i & 1) { line[x + i] = fill; continue; }
                    if (!(on >> i & 1)) continue;
                    if (o.drawOutline) BlendPremul(line[x + i], look.edge.r, look.edge.g, look.edge.b, Clamp(edgePx + 0.5f - d[i], 0.0f, 1.0f));
                    if (linePx > 0.0f) BlendPremul(line[x + i], look.outline.r, look.outline.g, look.outline.b, Clamp(linePx + 0.5f - d[i], 0.0f, 1.0f));
                    BlendPremul(line[x + i], look.fill.r, look.fill.g, look.fill.b, Clamp(0.5f - d[i], 0.0f, 1.0f));
                }
            }
        }
    }

    // A soft patch on the floor under whatever is low enough to cast one. It is blurry,
    // so it is worked out on a coarse floor grid and smoothly enlarged.
    void Shadow(uint32_t* pixels, int w, int h, const RenderOpts& o, float dark = 1.0f) {
        constexpr float kBlur = 5.0f, kHigh = 34.0f, kCell = 1.6f;
        float u0 = 1e9f, u1 = -1e9f, z0 = 1e9f, z1 = -1e9f;
        for (const base::EllipsoidSlice& e : eggs_) {
            if (e.wy > kHigh) continue;
            const float pad = e.fMaxR + kBlur + kCell;
            u0 = std::min(u0, e.fx - pad);
            u1 = std::max(u1, e.fx + pad);
            z0 = std::min(z0, e.fz - pad);
            z1 = std::max(z1, e.fz + pad);
        }
        if (u1 <= u0) return;
        const int gw = static_cast<int>(std::ceil((u1 - u0) / kCell)) + 2, gh = static_cast<int>(std::ceil((z1 - z0) / kCell)) + 2;
        shade_.assign(static_cast<size_t>(gw) * static_cast<size_t>(gh), 0.0f);
        for (const base::EllipsoidSlice& e : eggs_) {
            if (e.wy > kHigh) continue;
            const float pad = e.fMaxR + kBlur, strong = 1.0f - Smoothstep(20.0f, kHigh, e.wy);
            const int x0 = std::max(0, static_cast<int>((e.fx - pad - u0) / kCell));
            const int x1 = std::min(gw - 1, static_cast<int>((e.fx + pad - u0) / kCell) + 1);
            const int y0 = std::max(0, static_cast<int>((e.fz - pad - z0) / kCell));
            const int y1 = std::min(gh - 1, static_cast<int>((e.fz + pad - z0) / kCell) + 1);
            for (int y = y0; y <= y1; ++y) {
                const float dz = z0 + static_cast<float>(y) * kCell - e.fz;
                float* const row = shade_.data() + static_cast<size_t>(y) * static_cast<size_t>(gw);
                const F4 zz(dz * dz * e.fic), dz4(dz);
                for (int x = x0; x <= x1; x += 4) {
                    const F4 dx = F4(u0) + Steps(x) * F4(kCell) - F4(e.fx);
                    const F4 q = dx * dx * F4(e.fia) + F4(2.0f) * dx * dz4 * F4(e.fib) + zz;
                    const F4 d = (base::Root(base::Max(q, F4(0.0f))) - F4(1.0f)) * F4(e.fMinR);
                    const F4 dark4 = F4(strong) * (F4(1.0f) - base::Smooth4(-kBlur, kBlur, d));
                    if (x + 3 <= x1) {
                        Store(row + x, base::Max(Load(row + x), dark4));
                    } else {
                        float s[4];
                        Store(s, dark4);
                        for (int i = 0; x + i <= x1; ++i) row[x + i] = std::max(row[x + i], s[i]);
                    }
                }
            }
        }
        const float inv = 1.0f / std::max(o.scale, 1e-4f);
        const int px0 = std::max(0, static_cast<int>(std::floor(o.originX + u0 * o.scale)));
        const int px1 = std::min(w - 1, static_cast<int>(std::ceil(o.originX + u1 * o.scale)));
        const int py0 = std::max(0, static_cast<int>(std::floor(o.originY + z0 * kSinE * o.scale)));
        const int py1 = std::min(h - 1, static_cast<int>(std::ceil(o.originY + z1 * kSinE * o.scale)));
        for (int y = py0; y <= py1; ++y) {
            const float gy = ((static_cast<float>(y) + 0.5f - o.originY) * inv / kSinE - z0) / kCell;
            const int iy = static_cast<int>(std::floor(gy));
            if (iy < 0 || iy >= gh - 1) continue;
            const float ty = gy - static_cast<float>(iy);
            const float* const row = shade_.data() + static_cast<size_t>(iy) * static_cast<size_t>(gw);
            for (int x = px0; x <= px1; ++x) {
                const float gx = ((static_cast<float>(x) + 0.5f - o.originX) * inv - u0) / kCell;
                const int ix = static_cast<int>(gx);
                if (gx < 0.0f || ix >= gw - 1) continue;
                const float* a = row + ix;
                if (a[0] + a[1] + a[gw] + a[gw + 1] <= 0.0f) continue;   // no shadow here
                const float tx = gx - static_cast<float>(ix);
                BlendPremul(pixels[y * w + x], 0, 0, 0,
                            dark * 0.18f * Lerp(Lerp(a[0], a[1], tx), Lerp(a[gw], a[gw + 1], tx), ty));
            }
        }
    }

private:
    // The part of a limb that is really visible: cut off where it sinks into the body.
    // Its edge gives the haunch line, the way a pencil drawing shows it.
    void ShowingLimb(int part) {
        const std::array<int, 4> b = LineBox(part);
        if (showing_.size() < static_cast<size_t>(core.cap)) showing_.resize(static_cast<size_t>(core.cap));   // only what is in b is ever looked at
        const float* f = Field(part);
        for (int y = b[1]; y <= b[3]; ++y) {
            const float v = core.gy + static_cast<float>(y) * core.gs;
            for (int x = b[0]; x <= b[2]; ++x) {
                const float u = core.gx + static_cast<float>(x) * core.gs;
                const size_t q = static_cast<size_t>(y) * static_cast<size_t>(core.gw) + static_cast<size_t>(x);
                float d = f[q];
                if (d < 1.0f) {
                    const float mine = Front(part, u, v), body = Front(kBody, u, v);
                    if (mine > -1e8f && body > -1e8f) d = std::max(d, 0.6f * (body - mine));
                }
                showing_[q] = d;
            }
        }
        core.SoftenField(showing_.data(), std::max(1, static_cast<int>(std::lround(2.0f / (core.gs * core.gs)))), b);
    }

public:
    // Limbs on the side turned away from us are a little darker, so they read as behind.
    void ShadeFarLimbs(uint32_t* pixels, int w, int h, const RenderOpts& o, const Look& look) {
        if (!look.shadeFar) return;
        const float inv = 1.0f / std::max(o.scale, 1e-4f);
        const float toViewer = Turn({1.0f, 0.0f, 0.0f}).z * kCosE;
        Depths depth{};
        for (int part = kLegFL; part <= kLegBR; ++part) {
            if (!used_[static_cast<size_t>(part)]) continue;
            const float side = (part == kLegFL || part == kLegBL) ? 1.0f : -1.0f;
            const float amount = Smoothstep(0.15f, 0.70f, -side * toViewer);
            if (amount <= 0.01f) continue;
            const Box b = ScreenBox(PartBox(part), w, h, o);
            for (int y = b.y0; y <= b.y1; ++y) {
                const float v = (static_cast<float>(y) + 0.5f - o.originY) * inv;
                for (int x = b.x0; x <= b.x1; ++x) {
                    const float u = (static_cast<float>(x) + 0.5f - o.originX) * inv;
                    float cover = Clamp(0.5f - Sample(Field(part), u, v) * o.scale, 0.0f, 1.0f) *
                                  Clamp(0.5f - Sample(core.sum.data(), u, v) * o.scale, 0.0f, 1.0f);
                    if (cover <= 0.0f) continue;
                    DepthsAt(u, v, depth);
                    const float mine = depth[static_cast<size_t>(part)];
                    for (int p = 0; p < kPartCount && cover > 0.0f; ++p) {
                        const float other = depth[static_cast<size_t>(p)];
                        const bool partner = IsLimb(p) && p == kLegFL + ((part - kLegFL) ^ 1);   // always the nearer one
                        if (p == part || (!partner && other < -1e8f)) continue;
                        const float over = partner || mine < -1e8f ? 1.0f : Smoothstep(-3.0f, 1.0f, other - mine);
                        cover *= 1.0f - over * Clamp(0.5f - Sample(Field(p), u, v) * o.scale, 0.0f, 1.0f);
                    }
                    BlendPremul(pixels[y * w + x], look.farFill.r, look.farFill.g, look.farFill.b, cover * amount);
                }
            }
        }
    }

    // A thin line wherever the edge of one part really is in front of another part.
    void DrawInnerLines(uint32_t* pixels, int w, int h, const RenderOpts& o, const Look& look) {
        const float width = std::max(look.lineWidth, look.lineWidth / std::max(o.scale, 0.35f));
        std::vector<std::vector<Vec2>>& loops = loops_;
        std::vector<float>&r = lineR_, &nx = lineX_, &ny = lineY_, &buf = lineBuf_;
        Depths outside{}, inside{};
        for (int part = 0; part < kPartCount; ++part) {
            if (!used_[static_cast<size_t>(part)]) continue;
            const JoinInfo& join = joins_[static_cast<size_t>(part)];
            // Only limbs on our side get a haunch line; the far ones are shaded instead.
            const float side = (part == kLegFL || part == kLegBL) ? 1.0f : -1.0f;
            const float crease = IsLimb(part) ? join.crease * (look.shadeFar ? Smoothstep(-0.45f, -0.10f, side * Turn({1.0f, 0.0f, 0.0f}).z) : 1.0f) : 0.0f;
            const bool creased = crease > 0.02f;
            const float shown = part == kLegBL || part == kLegBR ? Lerp(look.belly, 1.0f, Smoothstep(-0.05f, 0.15f, side * Turn({1.0f, 0.0f, 0.0f}).z)) : 1.0f;
            if (creased) ShowingLimb(part);
            core.TraceZeroLoops(creased ? showing_.data() : Field(part), 2, LineBox(part), loops);
            for (const std::vector<Vec2>& loop : loops) {
                const size_t m = loop.size();
                if (m < 8) continue;
                r.assign(m, 0.0f);
                nx.assign(m, 0.0f);
                ny.assign(m, 0.0f);
                bool any = false;
                for (size_t i = 0; i < m; ++i) {
                    const Vec2& a = loop[i < 2 ? i + m - 2 : i - 2];
                    const Vec2& b = loop[i + 2 < m ? i + 2 : i + 2 - m];
                    const float len = std::max(FastHypot(b.x - a.x, b.y - a.y), 1e-5f);
                    nx[i] = (b.y - a.y) / len;
                    ny[i] = -(b.x - a.x) / len;
                    const float u = loop[i].x, v = loop[i].y;
                    const float within = Smoothstep(0.6f, 2.2f, -Sample(core.sum.data(), u, v));
                    if (within <= 0.0f) continue;   // on his outline there is no line
                    if (creased && Sample(Field(part), u, v) < -0.8f) {   // where the limb sinks into the body
                        DepthsAt(u, v, inside);
                        inside[kBody] = -1e9f;
                        float value = crease * (1.0f - Smoothstep(0.5f, 3.5f, NearestExcept(inside, part) -
                                                                                      inside[static_cast<size_t>(part)]));
                        value *= Smoothstep(-0.9f * join.crease * join.reach, 0.3f * join.reach, v - join.v);   // open at the top
                        r[i] = shown * value * within;
                        any = any || r[i] > 0.0f;
                        continue;
                    }
                    float depthSum = 0.0f, weight = 0.0f, nearest = 1e9f, radius = 0.0f, front = -1e9f;
                    for (const FourEggs& e : bunch_[static_cast<size_t>(part)].eggs) {
                        const F4 ex4 = F4(u) - Load(e.cu), ey4 = F4(v) - Load(e.cv);
                        const F4 away = base::Root(ex4 * ex4 + ey4 * ey4) - Load(e.rad);
                        const int close = 15 & ~Bits(away > F4(std::max(12.0f, nearest)));
                        if (!close) continue;
                        float far4[4], depth4[4];
                        Store(far4, away);
                        Store(depth4, Load(e.cw) + Load(e.gu) * ex4 + Load(e.gv) * ey4);
                        for (int k = 0; k < 4; ++k) {
                            const float z = far4[k];
                            if (z > 1e8f) break;
                            if (z < nearest) { nearest = z; radius = e.rad[k]; }
                            if (z > 12.0f) continue;
                            const float g = z > 0.0f ? std::exp(-z / 1.5f) : 1.0f;
                            if (std::abs(z) < 1.2f) front = std::max(front, depth4[k]);
                            depthSum += g * depth4[k];
                            weight += g;
                        }
                    }
                    if (weight < 1e-6f) continue;
                    // Limbs count from a little nearer, so a thigh shows against the belly.
                    const float lift = IsLimb(part) ? 0.35f * radius : 0.0f;
                    // A limb's cel line goes by the edge that is nearest to us: a paw held up counts, not the shoulder far behind it.
                    const float mine = std::max(depthSum / weight, look.firm > 0.0f && IsLimb(part) ? front : -1e9f) + lift;
                    DepthsAt(u + nx[i] * 0.7f, v + ny[i] * 0.7f, outside);
                    DepthsAt(u - nx[i] * 0.7f, v - ny[i] * 0.7f, inside);
                    const float behind = NearestExcept(outside, part);
                    if (behind < -1e8f || behind > mine) continue;
                    float value = Smoothstep(Lerp(0.8f, 0.2f, look.firm), Lerp(3.6f, 1.4f, look.firm), mine - behind);
                    value *= 1.0f - Smoothstep(0.5f, 3.5f, NearestExcept(inside, part) - mine - lift);
                    if (part == kHead && look.firm > 0.0f) value *= 1.0f - look.firm * PawOver(u, v, 1.0f);   // the chin's stops at a paw held up in front
                    if (part == kBody && look.firm > 0.0f) {   // the belly's cel line stops right at a leg on our side
                        for (const int leg : {kLegFL, kLegFR, kLegBL, kLegBR}) {
                            const float toUs = Turn({leg == kLegFL || leg == kLegBL ? 1.0f : -1.0f, 0.0f, 0.0f}).z;
                            if (toUs <= 0.0f || !used_[static_cast<size_t>(leg)]) continue;
                            value *= 1.0f - look.firm * Smoothstep(0.0f, 0.25f, toUs) * Smoothstep(-0.9f, 0.1f, -Sample(Field(leg), u, v));
                        }
                    }
                    if (part == kBody && look.belly < 1.0f) {
                        for (const int leg : {kLegBL, kLegBR}) {
                            if (used_[static_cast<size_t>(leg)]) value *= 1.0f - (1.0f - look.belly) * Smoothstep(-0.9f, 0.1f, -Sample(Field(leg), u, v));
                        }
                    }
                    if (part != kBody) {
                        // no line where it grows out of the other part; a paw held well in front of its own shoulder keeps one
                        const float held = look.firm * Smoothstep(9.0f, 15.0f, mine - lift - join.depth);
                        value *= std::max(held, Smoothstep(0.5f * join.reach, join.reach, FastHypot(u - join.u, v - join.v)));
                    }
                    value *= within;
                    r[i] = shown * value;
                    any = any || value > 0.0f;
                }
                if (any) StrokeLoop(pixels, w, h, o, look, loop, nx, ny, r, buf, width);
            }
        }
    }

private:
    void StrokeLoop(uint32_t* pixels, int w, int h, const RenderOpts& o, const Look& look, const std::vector<Vec2>& loop,
                    const std::vector<float>& nx, const std::vector<float>& ny, std::vector<float>& r,
                    std::vector<float>& buf, float width) const {
        const int m = static_cast<int>(loop.size());
        const int span = std::max(1, static_cast<int>(std::lround(2.0f / core.gs)));
        auto at = [&](int i) { return r[static_cast<size_t>(((i % m) + m) % m)]; };
        // The line is a ring: a few numbers from its end are put before its beginning and the other way round.
        const size_t wrap = static_cast<size_t>(span), all = loop.size();
        buf.resize(all + 2 * wrap);
        auto pass = [&](int kind) {   // 0 grow, 1 shrink, 2 soften
            for (size_t i = 0; i < all + 2 * wrap; ++i) buf[i] = i >= wrap && i < all + wrap ? r[i - wrap] : r[(i + all * wrap - wrap) % all];
            const float* const from = buf.data() + wrap;
            for (int i = 0; i < m; ++i) {
                float z = kind == 2 ? 0.0f : from[i];
                for (int k = -span; k <= span; ++k) {
                    z = kind == 0 ? std::max(z, from[i + k]) : (kind == 1 ? std::min(z, from[i + k]) : z + from[i + k]);
                }
                r[static_cast<size_t>(i)] = kind == 2 ? z / static_cast<float>(2 * span + 1) : z;
            }
        };
        for (const int kind : {0, 1, 1, 0, 2, 2}) pass(kind);   // close gaps, drop specks, soften the ends
        for (float& z : r) z = Smoothstep(0.08f, 0.75f, z);

        int start = 0;
        while (start < m && at(start) > 0.04f) ++start;
        for (int i = 0; i < m;) {
            if (at(start + i) <= 0.04f) { ++i; continue; }
            int end = i;
            float run = 0.0f;
            while (end < m && at(start + end) > 0.04f) {
                const Vec2& a = loop[static_cast<size_t>((start + end) % m)];
                const Vec2& b = loop[static_cast<size_t>((start + end + 1) % m)];
                run += FastHypot(b.x - a.x, b.y - a.y);
                ++end;
            }
            const float fade = Smoothstep(5.0f + 3.0f * look.firm, 10.0f + 3.0f * look.firm, run);   // no stray specks
            for (int k = i; fade > 0.02f && k + 1 < end; ++k) {
                const size_t a = static_cast<size_t>((start + k) % m), b = static_cast<size_t>((start + k + 1) % m);
                const float wa = r[a] * width, wb = r[b] * width;
                base::DrawCapsuleAA(
                    pixels, w, h,
                    o.originX + (loop[a].x - nx[a] * 0.5f * wa) * o.scale,
                    o.originY + (loop[a].y - ny[a] * 0.5f * wa) * o.scale, std::max(0.3f, 0.5f * wa * o.scale),
                    o.originX + (loop[b].x - nx[b] * 0.5f * wb) * o.scale,
                    o.originY + (loop[b].y - ny[b] * 0.5f * wb) * o.scale, std::max(0.3f, 0.5f * wb * o.scale),
                    look.line.r, look.line.g, look.line.b, 0.95f * fade);
            }
            i = end;
        }
    }
};

}  // namespace creature
}  // namespace cat
