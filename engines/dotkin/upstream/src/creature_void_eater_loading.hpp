#pragma once

// VOID EATER while the computer is busy: he stays as he is and waits, and his ring eyes turn into loading rings.
// When it is done the rings close and he blinks once, slowly.

#include "creature_void_eater_vigil.hpp"

namespace cat {
namespace creature {
namespace void_eater {

inline constexpr float kLoadTurn = 1.4f;   // seconds for the gap to go round once
inline constexpr float kLoadedSeconds = 1.35f;   // from done to his eyes open again
inline constexpr float kStillBusy = 1e9f;

// t = seconds since the computer got busy, done = when it was done. Works standing or sitting. Call it after Alive.
inline void Loading(Rest& m, float t, float done = kStillBusy) {
    if (t <= 0.0f || t >= done + kLoadedSeconds) return;
    // his eyes open first, should they be shut or half shut; only then the gap opens
    const float load = Smoothstep(0.12f, 0.40f, t) * (1.0f - Smoothstep(done, done + 0.35f, t));
    const float blink = Glide(t, done + 0.42f, done + 0.80f, 0.20f, 0.35f), busy = Glide(t, 0.0f, done + 0.35f, 0.12f, 0.90f);
    m.load = load;
    m.loadTurn = Frac(t / kLoadTurn);
    m.face.eyeOpen = Lerp(m.face.eyeOpen, 1.0f, busy) * (1.0f - blink);   // no small blinks meanwhile
    m.pitch += (-2.5f * load + 3.5f * blink) * kDegToRad;
}

// For looking at him: he waits a moment, loads for a while, is done, and so on.
inline constexpr float kLoadWait = 1.0f, kLoadFor = 4.2f, kLoadAll = kLoadWait + kLoadFor + kLoadedSeconds + 0.6f;
inline Rest LoadAndDone(bool sitting, float t) {
    Rest m{};
    if (sitting) Seat(m);
    Alive(m, t);
    Loading(m, t - std::floor(t / kLoadAll) * kLoadAll - kLoadWait, kLoadFor);
    return m;
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
