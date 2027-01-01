#pragma once

// What VOID EATER is named after. The mouse rests and he sits. A small piece of the void turns up in front of him: he
// watches it like prey, gives it one slow tap, waits until it has floated back, and swallows it in one go.
// The moment the mouse moves, the void is gone and he is ready.

#include "creature_void_eater_loading.hpp"

namespace cat {
namespace creature {
namespace void_eater {

// In his own space, like his paws: x to his left, y up, z ahead of him.
struct PieceOfVoid {
    Vec3 at{};
    float size = 0.0f;   // 0 = not there, 1 = whole
    float time = 0.0f;   // for its wobble: it is never quite round, like a drop with nothing holding it
    float hit = -1.0f;   // seconds since he tapped it, below 0 = not yet
};

inline constexpr float kVoidR = 7.4f;
inline constexpr float kTapAt = 2.60f, kEatAt = 5.35f, kFeastSeconds = 7.60f, kGoneSeconds = 0.14f;
inline constexpr size_t kTapPaw = 1;   // the far one in the way he rests, so its shape stays clear of his chest
inline constexpr float kNever = 1e9f;

// Where it floats, t seconds after it turned up. His tap sends it off; it comes back by itself, on a curve.
inline Vec3 Adrift(float t) {
    const float calm = 1.0f - Smoothstep(kEatAt - 0.5f, kEatAt - 0.1f, t), u = std::max(0.0f, t - kTapAt);
    const float away = (1.0f - std::exp(-u / 0.24f)) * (1.0f - Smoothstep(0.65f, 2.15f, u));
    const float swing = std::sin(kPi * Smoothstep(0.55f, 2.15f, u));
    return Vec3{1.5f * calm * std::sin(kTau * t / 4.3f), 34.0f + 1.6f * calm * std::sin(kTau * t / 2.7f), 47.0f} +
           Vec3{4.0f, 5.0f, 15.0f} * away + Vec3{5.0f, -3.5f, 0.0f} * swing;
}

// t = seconds since it turned up, moved = when the mouse moved. He has to be sitting. Call it after Alive.
inline PieceOfVoid Feast(Rest& m, float t, float moved = kNever) {
    if (t <= 0.0f || t >= std::min(kFeastSeconds, moved + kGoneSeconds)) return {};
    const Rest before = m;
    const Vec3 ahead = Adrift(t - 0.10f);   // his eyes and head follow it a moment late
    const float watch = Glide(t, 0.20f, kEatAt - 0.02f, 0.45f, 0.20f);

    // He watches: ears forward, a little lower and closer, and only the tip of his tail gives him away.
    const float toSide = std::atan2(ahead.x, ahead.z - 14.0f);
    m.yaw += 0.8f * toSide * watch;
    m.pitch += (7.0f - 0.5f * (ahead.y - 34.0f)) * watch * kDegToRad;
    m.head = m.head + Vec3{0.05f * ahead.x, -1.6f, 1.8f} * watch;
    m.face.eyeLookX += Clamp(1.5f * toSide, -0.6f, 0.6f) * watch;
    m.face.eyeLookY -= 0.55f * watch;
    for (Vec2& e : m.ear) e = e + Vec2{-0.13f, -0.08f} * watch;
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i), late = TailTime(t, s);
        m.tail[i].side += 0.55f * Smoothstep(0.55f, 1.0f, s) * watch * std::sin(kTau * 1.4f * late) * (0.25f + 0.75f * Smoothstep(-0.2f, 0.6f, std::sin(kTau * late / 1.9f)));
    }

    // One slow tap: the paw comes up, hangs there, and touches it.
    const float side = kTapPaw == 0 ? 1.0f : -1.0f;
    const float up = Glide(t, kTapAt - 0.95f, kTapAt + 0.32f, 0.55f, 0.60f), reach = Glide(t, kTapAt - 0.24f, kTapAt + 0.20f, 0.24f, 0.32f);
    const Vec3 rests{side * 4.9f, 3.8f, 14.2f}, ready = Vec3{side * 4.6f, 25.0f, 26.0f} - rests;
    const Vec3 touch = Adrift(kTapAt) - Vec3{-0.5f * side, 3.0f, kVoidR + 4.2f} - rests;
    m.paw[kTapPaw] = m.paw[kTapPaw] + Lerp(ready, touch, reach) * up;
    m.hang[kTapPaw] = std::max(m.hang[kTapPaw], up);
    m.body = m.body + Vec3{-1.1f * side * up, 0.0f, 2.6f * reach};
    m.roll += 3.0f * side * up * kDegToRad;

    // A short wait first, so you see it coming. Then he has it, and his chin goes up.
    const float back = Glide(t, kEatAt - 0.50f, kEatAt - 0.04f, 0.28f, 0.12f), snap = Glide(t, kEatAt, kEatAt + 0.24f, 0.13f, 0.42f);
    const float proud = Glide(t, kEatAt + 0.32f, kEatAt + 1.50f, 0.36f, 0.65f), gulp = Glide(t, kEatAt + 0.62f, kEatAt + 0.74f, 0.12f, 0.20f);
    m.head = m.head + Vec3{0.0f, 1.4f, -3.0f} * back + Vec3{0.0f, -4.5f, 10.0f} * snap + Vec3{0.0f, 1.0f, -0.6f} * proud + Vec3{0.0f, -1.5f, 0.0f} * gulp;
    m.body = m.body + Vec3{0.0f, 0.4f, -1.0f} * back + Vec3{0.0f, -1.2f, 4.2f} * snap + Vec3{0.0f, 0.7f, 0.0f} * proud;
    m.pitch += (-4.0f * back + 4.0f * snap - 10.0f * proud - 2.5f * gulp) * kDegToRad;
    for (Vec2& e : m.ear) e = e + Vec2{0.14f, 0.10f} * (snap + 0.6f * proud);

    // Eyes wide open while there is something to watch; one slow blink when it is gone.
    const float busy = Glide(t, 0.0f, kEatAt + 0.45f, 0.20f, 0.90f), blink = Glide(t, kEatAt + 0.82f, kEatAt + 1.25f, 0.24f, 0.42f);
    m.face.eyeOpen = Lerp(m.face.eyeOpen, 1.0f, busy) * (1.0f - blink);

    PieceOfVoid v{Adrift(t), std::max(0.0f, Spring(t, 0.75f)), t, t - kTapAt};
    const Vec3 mouth = Vec3{0.0f, 52.0f, 11.6f} + m.body + m.head + motion::Turned(m.roll, m.pitch, m.yaw) * Vec3{0.0f, -12.0f, 15.0f};
    v.at = Lerp(v.at, mouth, Smoothstep(kEatAt + 0.02f, kEatAt + 0.14f, t));
    v.at.y -= 3.5f * std::sin(kPi * Smoothstep(kEatAt, kEatAt + 0.14f, t));   // in from below, clear of his eyes
    v.size *= 1.0f - Smoothstep(kEatAt + 0.03f, kEatAt + 0.14f, t);

    // The mouse moved: it is gone, and he is back as he was.
    const float off = Smoothstep(0.0f, kGoneSeconds, t - moved);
    if (off > 0.0f) {
        v.size *= 1.0f - off;
        m.body = Lerp(m.body, before.body, off);
        m.head = Lerp(m.head, before.head, off);
        m.yaw = Lerp(m.yaw, before.yaw, off);
        m.pitch = Lerp(m.pitch, before.pitch, off);
        m.roll = Lerp(m.roll, before.roll, off);
        for (size_t n = 0; n < 2; ++n) {
            m.paw[n] = Lerp(m.paw[n], before.paw[n], off);
            m.hang[n] = Lerp(m.hang[n], before.hang[n], off);
            m.ear[n] = m.ear[n] * (1.0f - off) + before.ear[n] * off;
        }
        for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i] = Mix(m.tail[i], before.tail[i], off);
        m.face.eyeOpen = Lerp(m.face.eyeOpen, before.face.eyeOpen, off);
        m.face.eyeLookX = Lerp(m.face.eyeLookX, before.face.eyeLookX, off);
        m.face.eyeLookY = Lerp(m.face.eyeLookY, before.face.eyeLookY, off);
    }
    return v;
}

// Black with his own white edge, and a faint shadow on the floor under it.
inline void DrawVoid(uint32_t* pixels, int w, int h, const Shapes& s, const PieceOfVoid& v, const RenderOpts& o) {
    if (v.size <= 0.10f) return;
    const ProjPoint at = ProjectIso(s.Place(v.at));
    const float x0 = o.originX + at.u * o.scale, y0 = o.originY + at.v * o.scale, r = kVoidR * v.size * o.scale;
    const float edge = std::max(2.0f, base::kOutlineCatUnits * o.scale) * std::min(1.0f, 1.6f * v.size);
    const float squash = v.hit < 0.0f ? 0.0f : 0.20f * Smoothstep(0.0f, 0.07f, v.hit) * std::exp(-v.hit / 0.45f) * std::cos(kTau * 2.3f * v.hit);   // his tap makes it shiver
    const int reach = static_cast<int>(1.35f * r + edge) + 2, cx = static_cast<int>(x0), cy = static_cast<int>(y0);
    for (int y = std::max(0, cy - reach); y <= std::min(h - 1, cy + reach); ++y) for (int x = std::max(0, cx - reach); x <= std::min(w - 1, cx + reach); ++x) {
        const float dx = static_cast<float>(x) + 0.5f - x0, dy = static_cast<float>(y) + 0.5f - y0, a = std::atan2(dy, dx);
        const float round = 1.0f + 0.055f * std::sin(2.0f * a + 2.6f * v.time) + 0.04f * std::sin(3.0f * a - 3.7f * v.time) - squash * std::cos(2.0f * a);
        const float d = FastHypot(dx, dy) - r * round;
        BlendPremul(pixels[y * w + x], 255, 255, 255, Clamp(edge + 0.5f - d, 0.0f, 1.0f));
        BlendPremul(pixels[y * w + x], 5, 5, 7, Clamp(0.5f - d, 0.0f, 1.0f));
    }
}
inline void ShadeUnderVoid(uint32_t* pixels, int w, int h, const Shapes& s, const PieceOfVoid& v, const RenderOpts& o) {
    if (v.size <= 0.10f || !o.drawShadow) return;
    const ProjPoint at = ProjectIso(s.Place({v.at.x, 0.0f, v.at.z}));
    const float x0 = o.originX + at.u * o.scale, y0 = o.originY + at.v * o.scale, r = 1.25f * kVoidR * o.scale;
    for (int y = std::max(0, static_cast<int>(y0 - r * kSinE)); y <= std::min(h - 1, static_cast<int>(y0 + r * kSinE) + 1); ++y)
        for (int x = std::max(0, static_cast<int>(x0 - r)); x <= std::min(w - 1, static_cast<int>(x0 + r) + 1); ++x) {
            const float d = FastHypot((static_cast<float>(x) + 0.5f - x0) / r, (static_cast<float>(y) + 0.5f - y0) / (r * kSinE));
            BlendPremul(pixels[y * w + x], 0, 0, 0, 0.11f * std::min(1.0f, v.size) * (1.0f - Smoothstep(0.15f, 1.0f, d)));
        }
}

// Him and the piece of void, whichever is nearer to us in front.
inline void RenderFeast(uint32_t* pixels, int w, int h, float yaw, const Rest& m, const PieceOfVoid& v, const RenderOpts& opts) {
    thread_local Shapes place;
    place.Begin(yaw);
    const bool nearer = place.Turn(v.at - Vec3{0.0f, v.at.y, 11.6f}).z > 0.0f;
    ShadeUnderVoid(pixels, w, h, place, v, opts);
    if (!nearer) DrawVoid(pixels, w, h, place, v, opts);
    RenderRest(pixels, w, h, yaw, m, opts);
    if (nearer) DrawVoid(pixels, w, h, place, v, opts);
}

// For looking at him: he sits, it turns up, he eats it, and so on. interrupted: the mouse moves while he watches it.
inline constexpr float kFeastWait = 1.0f, kMovedAt = 3.1f;
inline constexpr float kFeastAll = kFeastWait + kFeastSeconds + 1.2f, kMovedAll = kFeastWait + kMovedAt + kGoneSeconds + kUpSeconds + 1.4f + kDownSeconds;
inline Rest FeastAndSit(float t, bool interrupted, PieceOfVoid& v) {
    const float all = interrupted ? kMovedAll : kFeastAll, at = t - std::floor(t / all) * all;
    const float up = at - kFeastWait - kMovedAt - 0.06f, down = at - (all - kDownSeconds);
    Rest m{};
    if (!interrupted || up <= 0.0f) Seat(m);
    else if (up < kUpSeconds) StandUp(m, up);
    else if (down > 0.0f) SitDown(m, down);
    Alive(m, t);
    v = Feast(m, at - kFeastWait, interrupted ? kMovedAt : kNever);
    return m;
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
