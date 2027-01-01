#pragma once

// VOID EATER, the face of Dotkin: the four-legged cat in flat black, with white ring eyes.

#include "creature_motion.hpp"
#include "creature_recipes.hpp"
#include "creature_wear.hpp"

namespace cat {
namespace creature {
namespace void_eater {

// yaw = how his body is turned to us, headYaw = how his head is.
inline FourLeg Shape(float yaw, float headYaw) {
    FourLeg c = Recipes()[0];
    c.name = "VOID EATER";
    // His sizes are measured from the side, front and back drawings.
    const float turned = std::sin(yaw), headTurned = std::sin(headYaw), profile = headTurned * headTurned * headTurned * headTurned;
    // a full, round body with a low belly; the thighs stand out from it
    c.body = {{{-11.5f, 31.0f, 13.2f, 13.2f}, {-0.5f, 28.4f, 13.8f, 13.4f}, {12.0f, 32.2f, 12.0f, 11.6f}}};
    // front legs: full at the shoulder, slim at the ankle
    c.front.joint = {{{12.5f, 28.0f}, {12.0f, 18.0f}, {13.3f, 8.0f}, {14.2f, 3.8f}}};
    c.front.thick = {8.8f, 6.2f, 4.4f, 4.2f};
    c.front.topSide = 5.9f;
    c.front.paw = {5.0f, 3.8f, 5.3f};
    // back legs: a round thigh, then a slim lower leg from the heel down
    c.back.joint = {{{-13.5f, 26.8f}, {-13.2f, 18.2f}, {-18.2f, 10.6f}, {-16.6f, 3.7f}}};
    c.back.thick = {10.2f, 6.9f, 3.8f, 3.6f};
    c.back.topSide = 5.0f;
    c.back.crease *= 1.0f - Smoothstep(0.80f, 0.97f, -std::cos(yaw));   // from right behind, his thighs need no line
    if (std::cos(yaw) > 0.0f) c.back.crease *= Smoothstep(0.32f, 0.50f, std::abs(turned));   // nor nearly head-on, where the front leg covers it
    c.back.footSide = c.front.footSide - 0.3f;   // back feet stand straight behind the front ones, not beside them
    c.back.paw = {4.7f, 3.6f, 4.8f};
    // Feet stand level from the front; from the side the far ones step ahead, so each leg can be seen.
    c.step = {-1.9f * turned, -4.6f * turned * std::abs(turned)};
    c.head.melt = 0.72f + 0.6f * profile;   // no nose, just the plain round face; the line under his chin fades from the side
    // broad ears, measured from the drawings: they start near the middle of his head and run down its sides
    c.ear = {{12.0f, 8.5f, -0.5f}, {0.24f, 1.0f, -0.04f}, {}, {0.85f, 0.0f, 1.0f}, 24.0f,
             {{{11.8f, 8.5f}, {9.5f, 6.9f}, {1.7f, 1.5f}}}};
    // Seen from the side one ear would hide the other. As he turns they draw together on top of his head
    // and part a little front to back, so both show and the round of his skull stays in view.
    c.ear.at.x -= 5.0f * profile;
    c.ear.at.y -= 1.5f * profile;
    c.ear.dir = c.ear.dir + Vec3{-0.08f, 0.0f, 0.10f} * profile;
    for (size_t i = 0; i < 2; ++i) c.ear.ring[i] = c.ear.ring[i] * (1.0f - 0.19f * profile);
    c.ear.apart = {0.0f, -3.5f * headTurned * profile, 5.6f * headTurned * profile * (2.0f * Smoothstep(-0.45f, -0.12f, std::cos(headYaw)) - 1.0f)};
    return c;
}

// Flat black all over, limbs too. Where one part passes before another, a cel line a little lighter than the black
// shows its edge. The other styles are here only while the look is being chosen.
enum LineStyle : int { kGreyLine, kVioletLine, kWhiteLine, kLightEdge };
inline int gLineStyle = kGreyLine;
inline Look Coat() {
    Look look{{5, 5, 7}, {5, 5, 7}, {104, 106, 120}, {255, 255, 255}};
    look.shadeFar = false;
    look.firm = 1.0f;
    look.lineWidth = 1.25f;
    if (gLineStyle == kVioletLine) look.line = {112, 104, 158};
    if (gLineStyle == kWhiteLine) { look.line = {225, 225, 232}; look.lineWidth = 1.05f; }
    if (gLineStyle == kLightEdge) { look.rim = {84, 87, 104}; look.rimWidth = 2.1f; }
    return look;
}

inline constexpr float kEyeR = 7.1f, kPupilR = 5.0f, kPupilShift = 1.05f;

// Each eye is fixed to one spot on his head and faces a little outward. Nothing slides or shrinks it: it moves and
// narrows only because his head turns. It sits just under the skin, so the edge of his face never cuts it.
inline constexpr Vec3 kEyeAt{11.7f, 1.9f, 13.0f};
inline constexpr float kEyeOut = 0.46f;

// White drawn into one eye, at (x, y) from its middle, x toward his left and y up. open: 1 = open, 0 = shut.
inline bool EyeWhite(float x, float y, float side, const Pose& p, float pupil, float line) {
    const float across = 1.0f - (x * x) / (kEyeR * kEyeR);
    if (p.eyeDizzy > 0.5f) {   // a spiral
        const float radius = FastHypot(x, y), t = (radius / kEyeR - 0.06f) / 0.94f;
        const float turn = (std::atan2(y, x * side) - p.eyePhase * side) / kTau - 2.15f * t;
        return radius < kEyeR && std::abs(turn - std::floor(turn + 0.5f)) * kEyeR * 0.94f / 2.15f < 0.5f * line;
    }
    if (across <= 0.0f) return false;
    const float open = Clamp(p.eyeOpen, 0.0f, 1.0f), happy = Clamp(p.eyeHappy, 0.0f, 1.0f), arch = kEyeR * std::sqrt(across);
    // the lids: the upper one comes down past the middle, the lower one lifts a little; happy eyes arch up
    const float upper = Lerp(open > 0.12f ? Lerp(0.30f, 1.0f, (open - 0.12f) / 0.88f) : Lerp(-0.45f, 0.30f, open / 0.12f), 0.62f, happy);
    const float lower = Lerp(Lerp(-0.45f, -1.0f, std::min(1.0f, open / 0.30f)), 0.62f, happy);
    y -= Lerp(1.2f * (1.0f - open), -2.0f, happy);
    const float middle = 0.5f * (upper + lower) * arch, half = std::max(0.5f * (upper - lower) * arch, 0.5f * line);
    if (std::abs(y - middle) > half) return false;
    // the pupil sits a little toward the middle of his face; however far he looks, it never breaks out of the ring
    Vec2 to{p.eyeLookX * 1.4f - side * kPupilShift, p.eyeLookY * 1.4f};
    to = to * std::min(1.0f, 1.6f / std::max(FastHypot(to.x, to.y), 1e-3f));
    const float px = x - to.x, py = y - to.y;
    const bool lid = open < 1.0f || happy > 0.0f;   // half shut, the white runs along the lids too
    return px * px + py * py >= pupil * pupil || (lid && std::abs(y - middle) > half - std::max(1.6f, 0.9f * line));
}

// The same eye as a loading ring: an even, slightly bolder ring with a gap that runs round it, clockwise to us.
// load: 0 = his own eye, 1 = the gap is fully open.
inline bool LoadingWhite(float x, float y, float side, float pupil, float load, float turn) {
    pupil -= 0.45f * load;
    const float shift = -side * kPupilShift * (1.0f - load);   // the pupil moves to the middle, so the ring is even
    if (x * x + y * y > kEyeR * kEyeR || (x - shift) * (x - shift) + y * y < pupil * pupil) return false;
    const float length = 1.0f - 0.27f * load;
    if (Frac(turn - std::atan2(x, y) / kTau) <= length) return true;
    const float middle = 0.5f * (kEyeR + pupil), half = 0.5f * (kEyeR - pupil);
    for (const float end : {turn, turn - length})   // round ends
        if (FastHypot(x - middle * std::sin(kTau * end), y - middle * std::cos(kTau * end)) < half) return true;
    return false;
}

inline void DrawEyes(uint32_t* pixels, int w, int h, Shapes& s, const FourLeg& c, const Stance& st, const Pose& pose, const RenderOpts& o) {
    const float inv = 1.0f / std::max(o.scale, 1e-4f);
    const float pupil = std::min(kPupilR, kEyeR - 1.25f * inv);   // the ring never gets too thin to see
    const float line = std::max(1.9f, 1.25f * inv);
    for (const float side : {1.0f, -1.0f}) {
        Pose own = pose;
        own.eyeOpen *= st.lid[side > 0.0f ? 0 : 1];
        const auto turned = [&](const Vec3& v) { return s.Turn(st.headTurn * v); };
        const float sn = side * std::sin(kEyeOut), cs = std::cos(kEyeOut);
        if (Normalize(turned({sn, 0.0f, cs})).z < 0.10f) continue;   // facing away
        const Vec3 right = turned({cs, 0.0f, -sn}), up = turned({0.0f, 1.0f, 0.0f});
        const float det = right.x * up.y - right.y * up.x;
        if (std::abs(det) < 0.04f) continue;
        const ProjPoint at = ProjectIso(s.Place(st.head + st.headTurn * (Vec3{side * kEyeAt.x, kEyeAt.y, kEyeAt.z} * c.size)));
        const float reach = 1.2f * kEyeR + inv;
        const int x0 = std::max(0, static_cast<int>(o.originX + (at.u - reach) * o.scale)), x1 = std::min(w - 1, static_cast<int>(o.originX + (at.u + reach) * o.scale) + 1);
        const int y0 = std::max(0, static_cast<int>(o.originY + (at.v - reach) * o.scale)), y1 = std::min(h - 1, static_cast<int>(o.originY + (at.v + reach) * o.scale) + 1);
        // Wide open, his eye is a plain ring. Then only the pixels its two edges run through need a closer look.
        const bool ring = own.eyeOpen >= 1.0f && own.eyeHappy <= 0.0f && own.eyeDizzy <= 0.5f && st.load <= 0.0f;
        Vec2 to{own.eyeLookX * 1.4f - side * kPupilShift, own.eyeLookY * 1.4f};
        to = to * std::min(1.0f, 1.6f / std::max(FastHypot(to.x, to.y), 1e-3f));
        const float pixel = 0.38f * inv * FastHypot(std::abs(up.x) + std::abs(up.y), std::abs(right.x) + std::abs(right.y)) / std::abs(det);   // half of one
        for (int y = y0; y <= y1; ++y) for (int x = x0; x <= x1; ++x) {
            constexpr int kN = 4;
            int hits = 0, tests = kN * kN;
            if (ring) {
                const float du = (static_cast<float>(x) + 0.5f - o.originX) * inv - at.u, dv = at.v - (static_cast<float>(y) + 0.5f - o.originY) * inv;
                const float ex = (du * up.y - dv * up.x) / det, ey = (dv * right.x - du * right.y) / det;
                const float out = FastHypot(ex, ey), in = FastHypot(ex - to.x, ey - to.y);
                if (out > kEyeR + 0.1f + pixel || in < pupil - pixel) continue;
                if (out < kEyeR - pixel && in > pupil + pixel) { hits = kN * kN; tests = 0; }
            }
            for (int k = 0; k < tests; ++k) {
                const float du = (static_cast<float>(x) + (static_cast<float>(k % kN) + 0.5f) / kN - o.originX) * inv - at.u;
                const float dv = at.v - (static_cast<float>(y) + (static_cast<float>(k / kN) + 0.5f) / kN - o.originY) * inv;
                const float ex = (du * up.y - dv * up.x) / det, ey = (dv * right.x - du * right.y) / det;
                if (st.load > 0.0f ? LoadingWhite(ex, ey, side, pupil, st.load, st.loadTurn) : EyeWhite(ex, ey, side, own, pupil, line)) ++hits;
            }
            if (!hits) continue;
            const float u = (static_cast<float>(x) + 0.5f - o.originX) * inv, v = (static_cast<float>(y) + 0.5f - o.originY) * inv;
            const float cover = (1.0f - s.PawOver(u, v, o.scale)) * static_cast<float>(hits) / (kN * kN) * Clamp((-1.1f - s.Skin(u, v)) * o.scale + 0.5f, 0.0f, 1.0f);
            BlendPremul(pixels[y * w + x], 255, 255, 255, cover);
        }
    }
}

// The app's loading wheel, pinned to his forehead above the eyes.
inline void DrawSpinner(uint32_t* pixels, int w, int h, Shapes& s, const FourLeg& c, const Stance& st, const Pose& pose, const RenderOpts& o) {
    const float show = Clamp(pose.spinnerAlpha, 0.0f, 1.0f);
    if (show <= 0.01f) return;
    constexpr float kUp = 1.0f, kFrom = 3.4f, kTo = 6.0f, kThick = 1.25f;
    const float sn = std::sin(kUp), cs = std::cos(kUp);
    const Vec3 out = Normalize(s.Turn(st.headTurn * Vec3{0.0f, sn, cs}));
    const float facing = Smoothstep(0.16f, 0.42f, out.y * kSinE + out.z * kCosE);
    if (facing <= 0.01f) return;
    const Vec3 middle = Vec3{0.0f, sn * c.head.size.y, cs * c.head.size.z};
    const auto at = [&](float x, float y) { return ProjectIso(s.Place(st.head + st.headTurn * ((middle + Vec3{x, y * cs, -y * sn}) * c.size))); };
    for (int k = 0; k < 8; ++k) {
        const float a = static_cast<float>(k) / 8.0f * kTau, x = -std::sin(a), y = std::cos(a);
        const float age = Frac(Frac(pose.spinnerPhase) - static_cast<float>(k) / 8.0f);
        const uint8_t grey = static_cast<uint8_t>(std::lround(Lerp(255.0f, 62.0f, Smoothstep(0.12f, 0.98f, age))));
        const ProjPoint p0 = at(x * kFrom, y * kFrom), p1 = at(x * kTo, y * kTo);
        const float r = std::max(0.85f, kThick * o.scale);
        base::DrawCapsuleAA(pixels, w, h, o.originX + p0.u * o.scale, o.originY + p0.v * o.scale, r,
                            o.originX + p1.u * o.scale, o.originY + p1.v * o.scale, r, grey, grey, grey, show * facing);
    }
}

inline void Wear(uint32_t* pixels, int w, int h, const Shapes& s, const FourLeg& c, const Stance& st, const RenderOpts& o) {
    if (o.wear && o.wear->Any()) wardrobe::Draw(pixels, w, h, {s, c, st, kEyeAt, kEyeR, kEyeOut}, *o.wear, o);
}

inline void Draw(uint32_t* pixels, int w, int h, Shapes& s, const FourLeg& c, const Stance& st, const Pose& pose, const RenderOpts& opts) {
    Build(s, c, st);
    Look look = Coat();
    look.belly = 1.0f - Smoothstep(1.0f, 8.0f, st.aloft);   // floating, his legs hang apart and need no line across his belly
    if (st.plain > 0.0f) {
        const auto fade = [&](uint8_t from, uint8_t to) { return static_cast<uint8_t>(std::lround(Lerp(static_cast<float>(from), static_cast<float>(to), st.plain))); };
        look.line = {fade(look.line.r, look.fill.r), fade(look.line.g, look.fill.g), fade(look.line.b, look.fill.b)};
    }
    s.Render(pixels, w, h, opts, look);
    DrawEyes(pixels, w, h, s, c, st, pose, opts);
    DrawSpinner(pixels, w, h, s, c, st, pose, opts);
    Wear(pixels, w, h, s, c, st, opts);
}

// Draws VOID EATER standing, into premultiplied BGRA pixels. square = the plain pose for checking his shape.
inline void Render(uint32_t* pixels, int w, int h, float yaw, const RenderOpts& opts, bool square = false) {
    thread_local Shapes shapes;
    FourLeg c = Shape(yaw, yaw);
    if (square) {
        const Vec2 step = c.step;
        c = Square(c);
        c.step = {1.6f * step.x, step.y};   // level from the front; from the side the far feet still show, not just their edges
    }
    shapes.Begin(yaw);
    Draw(pixels, w, h, shapes, c, Standing(c), Pose{}, opts);
}

// Draws one moment of any of the app's animations.
inline void RenderPose(uint32_t* pixels, int w, int h, const Pose& pose, const RenderOpts& opts) {
    thread_local Shapes shapes;
    SolvedSkeleton sk = SolveSkeleton(pose);
    const FourLeg c = Shape(pose.rootYaw, pose.rootYaw + pose.headYaw);
    const Stance st = Posed(c, pose);
    shapes.Begin(Grounded(c, st, sk.frame));
    // the effects (hearts, stars, Zzz) hang on his own head and feet
    sk.head = shapes.Place(st.head);
    for (size_t i = 0; i < 4; ++i) sk.legs[i].foot = shapes.Place(st.leg[i].joint[3]);
    if (opts.drawFx) base::DrawFxLayer(pixels, w, h, sk, pose, opts, false);
    Draw(pixels, w, h, shapes, c, st, pose, opts);
    if (opts.drawFx) base::DrawFxLayer(pixels, w, h, sk, pose, opts, true);
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
