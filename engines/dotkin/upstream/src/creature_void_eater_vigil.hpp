#pragma once

// VOID EATER's own way of resting. He does not fall asleep: something that old does not nod off.
// He lets his back end down first, walks his front paws out, and sinks between them like a sphinx, his head coming last.
// Then he shuts his eyes. Bit by bit his head sinks, as if he slept after all. One eye opens, looks at you, his head
// rises to where it was, and the eye shuts again.

#include "creature_void_eater_swat.hpp"

namespace cat {
namespace creature {
namespace void_eater {

inline constexpr float kLieSeconds = 2.9f, kRiseSeconds = 3.0f;   // from sitting to lying with his eyes shut, and back; he sits again after 1.5, his tail takes longer

// One of his front paws takes a step on its way out or back; the last one that began decides where it is.
inline void Pace(Rest& m, size_t n, float t, float at, float seconds, float from, float to) {
    if (t < at) return;
    const float u = Clamp((t - at) / seconds, 0.0f, 1.0f);
    m.reach[n] = Lerp(from, to, Smoothstep(0.0f, 1.0f, u));
    m.step[n] += 3.4f * std::sin(kPi * u);
}

// From sitting (or while he still sits down) to lying.
inline void LieDown(Rest& m, float t) {
    Pace(m, 0, t, 0.10f, 0.36f, 0.0f, 0.50f);
    Pace(m, 1, t, 0.42f, 0.60f, 0.0f, 1.00f);
    Pace(m, 0, t, 1.04f, 0.40f, 0.50f, 1.00f);
    m.lie = Smoothstep(0.12f, 1.60f, t);
    m.lieHead = Smoothstep(0.38f, 2.05f, t);   // his head comes last, and level
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].lie = Smoothstep(0.45f, 1.70f, TailTime(t, AlongTail(i)));
    const float settle = Glide(t, 1.60f, 1.90f, 0.30f, 0.55f);
    m.body.y -= 0.9f * settle;
    m.pitch += (-5.0f * Glide(t, 0.15f, 1.45f, 0.45f, 0.70f) + 2.5f * settle) * kDegToRad;   // chin up all the way down
    for (Vec2& e : m.ear) e = e + Vec2{0.10f, 0.10f} * settle;
    const float shut = Smoothstep(1.75f, 2.80f, t);
    m.face.eyeOpen *= Lerp(1.0f, 0.55f, Smoothstep(0.10f, 0.60f, t));
    for (float& lid : m.lid) lid = 1.0f - shut;
}

// Back to sitting: his eyes open first, then his chest rises and his paws come home under it.
inline void Rise(Rest& m, float t) {
    const auto back = [&](size_t n, float at, float seconds, float from, float to) { Pace(m, n, t, at, seconds, from, to); };
    m.reach = {1.0f, 1.0f};
    back(1, 0.52f, 0.30f, 1.0f, 0.45f);
    back(0, 0.84f, 0.34f, 1.0f, 0.0f);
    back(1, 1.20f, 0.28f, 0.45f, 0.0f);
    m.lie = 1.0f - Smoothstep(0.35f, 1.45f, t);
    m.lieHead = 1.0f - Smoothstep(0.25f, 1.35f, t);
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].lie = 1.0f - Smoothstep(0.35f, 2.60f, TailTime(t, 0.7f * AlongTail(i)));
    m.pitch -= 6.0f * Glide(t, 0.15f, 1.00f, 0.40f, 0.60f) * kDegToRad;
    m.lid = {Smoothstep(0.0f, 0.40f, t), Smoothstep(0.12f, 0.52f, t)};
    m.face.eyeOpen *= Lerp(0.6f, 1.0f, Smoothstep(0.6f, 1.5f, t));
}

// Lying, eyes shut, for as long as you like.
inline constexpr float kWatch = 9.0f;   // seconds from one look to the next
inline void Vigil(Rest& m, float t) {
    m.lie = m.lieHead = 1.0f;
    m.reach = {1.0f, 1.0f};
    m.lid = {0.0f, 0.0f};
    for (TailBit& b : m.tail) b.lie = 1.0f;
    const int beat = static_cast<int>(std::floor(t / kWatch));
    const float at = t - static_cast<float>(beat) * kWatch;
    // his head sinks a little at a time, and comes back up in one go
    const float up = Smoothstep(6.55f, 7.45f, at);
    const float sunk = (0.40f * Smoothstep(1.2f, 2.4f, at) + 0.30f * Smoothstep(3.0f, 4.0f, at) + 0.30f * Smoothstep(4.5f, 5.4f, at)) * (1.0f - up);
    m.head.y -= 5.0f * sunk;
    m.head.z += 1.6f * sunk;
    m.pitch += 13.0f * sunk * kDegToRad;
    // One eye. It opens without hurry, looks at you, looks you over, and shuts.
    const size_t eye = static_cast<size_t>(((beat % 2) + 2) % 2);
    const float side = eye == 0 ? 1.0f : -1.0f;
    m.lid[eye] = 0.62f * Glide(at, 5.75f, 7.70f, 0.30f, 0.65f);
    m.face.eyeLookX += 0.75f * side * (Smoothstep(6.55f, 6.70f, at) - 2.0f * Smoothstep(7.05f, 7.20f, at)) * (1.0f - Smoothstep(8.3f, 8.6f, at));
    m.roll -= side * 2.5f * Glide(at, 5.85f, 7.60f, 0.35f, 0.70f) * kDegToRad;
    // An ear turns to a sound now and then; that is all it gets.
    const float hear = 2.1f + 2.0f * Chance(beat + 3100);
    m.ear[Chance(beat + 3200) < 0.5f ? 0 : 1] = Vec2{0.05f, 0.42f} * (Glide(at, hear, hear + 0.55f, 0.12f, 0.30f));
}

// His tail while he lies: curled round the side of him that faces us, so it never hides behind him; as he is turned it
// sweeps across behind him. The tip lifts and falls by itself, and comes up when he looks.
inline TailBit TailLaid(float t, float s, float yaw) {
    const float at = t - std::floor(t / kWatch) * kWatch - 0.25f * s;
    TailBit b{};
    b.side = 2.0f * Smoothstep(-0.32f, -0.08f, -std::sin(yaw)) - 1.0f;
    b.hook = 0.08f + 0.40f * std::pow(0.5f + 0.5f * std::sin(kTau * t / 3.4f - 1.5f * s), 2.0f) + 0.55f * Glide(at, 5.70f, 7.40f, 0.35f, 0.70f);
    b.lie = 1.0f;
    return b;
}
// Lays his tail down as far as he lies. Call it last.
inline void LayTail(Rest& m, float t, float yaw) {
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float lie = m.tail[i].lie, down = m.tail[i].down;
        if (lie <= 0.0f) continue;
        m.tail[i] = Mix(m.tail[i], TailLaid(t, AlongTail(i), yaw), lie);
        m.tail[i].lie = lie;
        m.tail[i].down = down;
    }
}

// For looking at him: he stands, lies down, keeps watch for two looks, gets up and stands again.
inline constexpr float kVigilWait = 1.4f, kVigilFor = 2.0f * kWatch, kSitFirst = 0.72f, kStandAfter = 1.42f;
inline constexpr float kVigilAll = kVigilWait + kSitFirst + kLieSeconds + kVigilFor + kStandAfter + kUpSeconds + 1.8f;
inline Rest VigilAndRise(float t, float yaw) {
    float at = t - std::floor(t / kVigilAll) * kVigilAll - kVigilWait;
    const float lying = at - kSitFirst - kLieSeconds;
    Rest m{};
    if (at > 0.0f) {
        if (at < kSitFirst + kLieSeconds) {   // he does not stop at sitting: it is one long way down
            if (at < kDownSeconds) SitDown(m, at); else Seat(m);
            if (at > kSitFirst) LieDown(m, at - kSitFirst);
        } else if ((at -= kSitFirst + kLieSeconds) < kVigilFor) {
            Seat(m);
            Vigil(m, at);
        } else {
            at -= kVigilFor;
            if (at < kStandAfter) Seat(m); else if (at < kStandAfter + kUpSeconds) StandUp(m, at - kStandAfter);
            if (at < kRiseSeconds) Rise(m, at);
        }
    }
    Alive(m, t);
    LayTail(m, lying, yaw);
    return m;
}
inline Rest KeepWatch(float t, float yaw) {
    Rest m{};
    Seat(m);
    Vigil(m, t);
    Alive(m, t);
    LayTail(m, t, yaw);
    return m;
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
