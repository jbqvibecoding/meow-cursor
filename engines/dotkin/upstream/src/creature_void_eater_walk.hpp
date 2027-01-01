#pragma once

// VOID EATER's own walk, made for him and not taken from the black cat's animations.
// He is something old and huge in a small body: slow, long steps, chin up, half-closed eyes, his head gliding along
// level while the rest of him rolls underneath. A paw rises, hangs for a moment as if nothing pulled it down, and is
// set down softly. Like a real cat he puts each back paw exactly into the print of the front paw.

#include "creature_void_eater_idle.hpp"

namespace cat {
namespace creature {
namespace void_eater {

inline constexpr float kApart = 30.8f;                    // from a back paw to the front paw, standing
inline constexpr float kStep = 0.25f;                     // back left, front left, back right, front right: a quarter apart
inline constexpr float kStrideLength = kApart / (1.0f - kStep);   // how far he gets in one round of four steps; this puts paw into print
inline constexpr std::array<float, 4> kPlanted{0.60f, 0.60f, 0.66f, 0.66f};   // how much of a round each paw is on the floor
inline constexpr float kMajestic = 0.62f;                 // rounds a second when nothing hurries him
inline constexpr float kSetOff = 0.8f, kSlowDown = 1.0f;  // seconds to reach his pace and to come to a stop
// When each paw lands: front left, front right, back left, back right. A front paw is gone just before the back paw comes.
inline constexpr std::array<float, 4> kLands{0.26f, 0.76f, 0.00f, 0.50f};
inline constexpr float kShort = 3.4f;                     // the back paw stops this much short of the print, so it never treads on the front paw

// One walk: he sets off at 0 and begins to stop at stop.
struct Trip {
    float stop = 1e9f;
    float pace = kMajestic;   // rounds a second

    // How fast he goes, 0 to 1.
    float Speed(float t) const { return Smoothstep(0.0f, kSetOff, t) * (1.0f - Smoothstep(stop, stop + kSlowDown, t)); }
    // How far he has come.
    float Way(float t) const {
        const auto ramp = [](float x, float seconds) {
            const float u = Clamp(x / seconds, 0.0f, 1.0f);
            return seconds * u * u * u * (1.0f - 0.5f * u) + std::max(0.0f, x - seconds);
        };
        return kStrideLength * pace * (ramp(t, kSetOff) - ramp(t - stop, kSlowDown));
    }
    float Round(float t) const { return 0.65f + pace * t; }   // the left back paw is the first to leave the floor
    float When(float round) const { return (round - 0.65f) / pace; }
};

// One paw: where it is, and what it is doing. It stays on its print until it lifts, so it never slides.
inline void Tread(Rest& m, const Trip& trip, size_t n, float t) {
    const float side = n % 2 == 0 ? 1.0f : -1.0f, u = trip.Round(t) - kLands[n], round = std::floor(u), part = u - round;
    // Each print lies where the paw will be right under him half way through the time it stands there.
    struct Print { float way, walking; };
    const auto print = [&](float k) {
        const float middle = trip.When(k + kLands[n] + 0.5f * kPlanted[n]), walking = trip.Speed(middle);
        return Print{trip.Way(middle) - (n < 2 ? 0.0f : kShort) * walking, walking};
    };
    const Print from = print(round), to = print(round + 1.0f);
    const float up = Clamp((part - kPlanted[n]) / (1.0f - kPlanted[n]), 0.0f, 1.0f), length = to.way - from.way;
    const float big = Clamp(length / (0.7f * kStrideLength), 0.0f, 1.0f);   // a short step is a low step
    const float on = Smoothstep(0.0f, 1.0f, n < 2 ? std::pow(up, 0.85f) : up);   // a front paw leaves early and arrives slowly
    const float walking = Lerp(from.walking, to.walking, on);
    const float quick = Smoothstep(1.0f, 2.2f, trip.pace);
    // up fast, then it hangs in the air, then it comes down
    const float hang = Smoothstep(0.0f, 0.42f, up) * (1.0f - Smoothstep(Lerp(0.55f, 0.45f, quick), 1.0f, up));
    const float high = (n < 2 ? Lerp(12.5f, 9.0f, quick) : 7.0f) * big * hang;
    // His prints lie nearly on one line, so a paw in the air goes around the leg that stands there.
    const float narrow = (n < 2 ? 2.8f : 2.4f) * walking, around = (n < 2 ? 3.4f : 4.8f) * std::sin(kPi * up) * std::sin(kPi * up) * big;
    m.tread[n] = {side * (around - narrow), high, Lerp(from.way, to.way, on) - trip.Way(t)};
    m.level[n] = walking;
    // The heel leaves first, the paw hangs from the wrist, and the toes reach out before it lands.
    const float leave = Smoothstep(0.80f, 1.0f, part / kPlanted[n]) * (1.0f - Smoothstep(0.0f, 0.75f, up)), reach = Smoothstep(0.60f, 0.85f, up) * (1.0f - Smoothstep(0.85f, 1.0f, up));
    m.point[n] = big * ((n < 2 ? 14.0f : 22.0f) * leave + (n < 2 ? 38.0f : 20.0f) * hang * (1.0f - Smoothstep(0.45f, 0.75f, up)) - 14.0f * reach);
}

// How he carries himself while he is on his way. Mixed with standing by how fast he goes.
struct Bearing {
    Vec3 chest{}, rump{}, head{};    // how far they have moved; his head on top of what his chest does
    float pitch = 0.0f, roll = 0.0f; // of his head, in degrees
    float open = 1.0f, tuck = 0.0f;  // his eyes; his back
    Vec2 ear{};
};
inline Bearing Mix(const Bearing& a, const Bearing& b, float t) {
    return {Lerp(a.chest, b.chest, t), Lerp(a.rump, b.rump, t), Lerp(a.head, b.head, t), Lerp(a.pitch, b.pitch, t), Lerp(a.roll, b.roll, t),
            Lerp(a.open, b.open, t), Lerp(a.tuck, b.tuck, t), a.ear * (1.0f - t) + b.ear * t};
}
inline TailBit Mix(const TailBit& a, const TailBit& b, float t) {
    return {Lerp(a.side, b.side, t), Lerp(a.lift, b.lift, t), Lerp(a.hook, b.hook, t), Lerp(a.tall, b.tall, t), Lerp(a.down, b.down, t), Lerp(a.flow, b.flow, t), Lerp(a.lie, b.lie, t)};
}

inline void Carry(Rest& m, const Bearing& b, float w) {
    const float calm = 1.0f - w;
    m.breath *= 1.0f - 0.6f * w;
    m.body = m.body * calm + b.chest * w;
    m.hips = (b.rump - b.chest * 0.6f) * w;
    m.head = m.head * calm + b.head * w;
    m.pitch = m.pitch * calm + b.pitch * w * kDegToRad;
    m.roll = m.roll * calm + b.roll * w * kDegToRad;
    m.tuck = b.tuck * w;
    m.face.eyeOpen *= Lerp(1.0f, b.open, w);
    for (Vec2& e : m.ear) e = e + b.ear * w;
}

// Walking. round counts his rounds of four steps; ease below 1 makes everything smaller.
inline Bearing Stroll(float round, float ease) {
    const auto wave = [&](float times, float at) { return std::cos(kTau * times * (round - at)); };
    Bearing b;
    // His weight rolls through him: over each back leg first, a quarter of a round later over the front leg. He sinks
    // into every step and rises again.
    b.chest = {1.7f * wave(1.0f, 0.58f), 1.8f - ease * wave(2.0f, 0.31f), 0.6f};
    b.rump = {2.2f * wave(1.0f, 0.33f), -ease * wave(2.0f, 0.06f), 0.0f};
    // His head glides: it hardly takes part in any of that. Chin up, eyes half closed.
    b.head = {-0.75f * b.chest.x, 1.2f - 0.80f * (b.chest.y - 1.8f), 0.4f};
    b.pitch = -(11.5f + 0.9f * wave(2.0f, 0.42f));
    b.roll = 1.2f * wave(1.0f, 0.66f);
    b.open = 0.58f;
    b.ear = {0.05f, 0.05f};
    return b;
}
// His tail stands like a banner, and one long slow wave runs up it, as if he were walking under water.
inline TailBit StrollTail(float round, float ease, float s) {
    const auto wave = [&](float times, float at) { return std::cos(kTau * times * (round - at)); };
    TailBit b{};
    b.side = (0.40f + 0.55f * s) * ease * wave(1.0f, 0.10f + 0.55f * s);
    b.lift = 6.0f * s * ease * wave(2.0f, 0.20f + 0.35f * s);
    b.hook = 0.95f;
    b.tall = 0.62f;
    return b;
}

// t seconds after he set off; clock is the time that never stops, for his breath and his resting tail.
inline Rest Walk(const Trip& trip, float t, float clock) {
    Rest m{};
    Alive(m, clock);
    for (size_t n = 0; n < 4; ++n) Tread(m, trip, n, t);
    const float round = trip.Round(t), ease = 1.0f - 0.45f * Smoothstep(1.0f, 2.2f, trip.pace);   // in a hurry he does everything smaller
    Carry(m, Stroll(round, ease), trip.Speed(t));
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        m.tail[i] = Mix(m.tail[i], StrollTail(round, ease, s), trip.Speed(TailTime(t, s)));
    }
    return m;
}

// For looking at him: he stands, walks for a few rounds, stops and stands again, over and over.
inline constexpr float kWalkWait = 1.6f, kWalkFor = 7.2f, kWalkAll = kWalkWait + kWalkFor + kSlowDown + 2.6f;
inline Rest WalkAndStop(float t) {
    const float at = t - std::floor(t / kWalkAll) * kWalkAll;
    return Walk(Trip{kWalkFor}, at - kWalkWait, t);
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
