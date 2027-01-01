#pragma once

// VOID EATER's own run, made for him and not taken from the black cat's animations.
// He gallops like a big cat: back left, back right, front right, front left. Twice in every stride he is off the floor,
// once stretched out long and once with all his paws gathered under him. His back does the work; his head stays at one
// height and his face shows nothing, as if the running happened to somebody else.

#include "creature_void_eater_walk.hpp"

namespace cat {
namespace creature {
namespace void_eater {

inline constexpr float kRunStride = 104.0f, kRunPace = 2.0f;   // how far one stride goes, and strides a second
inline constexpr float kRunPlanted = 0.21f;                    // each paw only touches the floor for a moment
inline constexpr std::array<float, 4> kRunLands{0.57f, 0.50f, 0.00f, 0.07f};   // front left, front right, back left, back right
inline constexpr float kHurry = 1.3f;                          // rounds a second while he is still walking up to a run

// How far a smooth ramp from 0 to 1 between a and b has added up to by t.
inline float Added(float a, float b, float t) {
    const float u = Clamp((t - a) / (b - a), 0.0f, 1.0f);
    return (b - a) * u * u * u * (1.0f - 0.5f * u) + std::max(0.0f, t - b);
}

// One run from standing: he walks off at 0, is in full gallop after about a second, and begins to slow down at stop.
struct Dash {
    float stop = 1e9f;

    static constexpr float kFrom = 0.30f, kFull = 1.25f, kEase = 0.95f, kHalt = 0.50f, kStill = 1.35f;
    float Walking(float t) const { return Smoothstep(0.0f, 0.45f, t) * (1.0f - Smoothstep(stop + kHalt, stop + kStill, t)); }
    float Running(float t) const { return Smoothstep(kFrom, kFull, t) * (1.0f - Smoothstep(stop, stop + kEase, t)); }
    float Way(float t) const {
        return kStrideLength * kHurry * (Added(0.0f, 0.45f, t) - Added(stop + kHalt, stop + kStill, t))
             + (kRunStride * kRunPace - kStrideLength * kHurry) * (Added(kFrom, kFull, t) - Added(stop, stop + kEase, t));
    }
    float Round(float t) const { return 0.65f + kHurry * t + (kRunPace - kHurry) * (Added(kFrom, kFull, t) - Added(stop, stop + kEase, t)); }
    // The part of a round a paw stays on the floor. The faster he goes, the sooner it has to leave, or his leg would not reach.
    float Planted(size_t n, float t) const {
        const float speed = kStrideLength * kHurry * Walking(t) + (kRunStride * kRunPace - kStrideLength * kHurry) * Running(t);
        const float stride = speed / (kHurry + (kRunPace - kHurry) * Running(t));
        return std::min(Lerp(kPlanted[n], kRunPlanted, Running(t)), 25.0f / std::max(stride, 1.0f));
    }
    // Counts the steps of one paw: a whole number each time it lands.
    float Count(size_t n, float t) const { return Round(t) - Lerp(kLands[n], kRunLands[n], Running(t)); }
    float When(size_t n, float count, bool lifts, float near) const {
        float a = near - 3.0f, b = near + 3.0f;
        for (int i = 0; i < 22; ++i) {
            const float t = 0.5f * (a + b);
            (Count(n, t) - (lifts ? Planted(n, t) : 0.0f) < count ? a : b) = t;
        }
        return 0.5f * (a + b);
    }
};

// Keeps x between low and high, softly: it slows down before it gets there and may go a little further.
inline float Within(float x, float low, float high, float give) {
    if (x > high) return high + give * (1.0f - std::exp((high - x) / give));
    if (x < low) return low - give * (1.0f - std::exp((x - low) / give));
    return x;
}

// One paw. As in his walk it stays on its print until it lifts, also while the walk turns into a run and back.
inline void Tread(Rest& m, const Dash& dash, size_t n, float t) {
    const float side = n % 2 == 0 ? 1.0f : -1.0f, count = std::floor(dash.Count(n, t));
    struct Print { float land, lift, way, walking, running, apart; };
    const auto print = [&](float k) {
        Print p{dash.When(n, k, false, t), dash.When(n, k, true, t), 0.0f, 0.0f, 0.0f, 0.0f};
        const float middle = 0.5f * (p.land + p.lift);
        p.walking = dash.Walking(middle);
        p.running = dash.Running(middle);
        p.apart = Smoothstep(0.0f, 0.12f, std::max(dash.Running(p.land), p.running));   // as soon as he is faster than a walk
        p.way = dash.Way(middle) + (n < 2 ? 6.5f : -2.5f) * p.running - (n < 2 ? 0.0f : kShort) * p.walking * (1.0f - p.running);
        return p;
    };
    const Print from = print(count), to = print(count + 1.0f);
    const float up = Clamp((t - from.lift) / std::max(to.land - from.lift, 1e-3f), 0.0f, 1.0f), stood = Clamp((t - from.land) / std::max(from.lift - from.land, 1e-3f), 0.0f, 1.0f);
    const float big = Clamp((to.way - from.way) / (0.7f * kStrideLength), 0.0f, 1.0f), g = Lerp(from.running, to.running, up);
    const float on = Smoothstep(0.0f, 1.0f, Lerp(n < 2 ? std::pow(up, 0.85f) : up, up, g));
    const float walkHang = Smoothstep(0.0f, 0.42f, up) * (1.0f - Smoothstep(0.52f, 1.0f, up));
    const float runHang = Smoothstep(0.0f, 0.34f, up) * (1.0f - Smoothstep(0.80f, 1.0f, up));
    const float hang = Lerp(walkHang, runHang, g), walking = Lerp(from.walking, to.walking, on);
    const float high = Lerp(n < 2 ? 11.0f : 7.0f, n < 2 ? 12.0f : 10.0f, g) * big * hang;
    // Galloping, his front paws stay close together and his back paws go past them on the outside.
    const float narrow = Lerp(n < 2 ? 2.8f : 2.4f, n < 2 ? 0.9f : -3.8f, Lerp(from.apart, to.apart, on)) * walking;
    const float wide = Lerp((n < 2 ? 3.4f : 4.8f) * std::sin(kPi * up) * std::sin(kPi * up), n < 2 ? 0.0f : 3.0f * Smoothstep(0.30f, 0.65f, up) * (1.0f - Smoothstep(0.88f, 1.0f, up)), Lerp(from.apart, to.apart, up));
    // Off the floor his legs go further than any step: far apart while he is stretched out, across each other while he is gathered.
    const float early = Smoothstep(0.0f, 0.22f, up) * (1.0f - Smoothstep(0.30f, 0.62f, up)), late = Smoothstep(0.50f, 0.82f, up) * (1.0f - Smoothstep(0.86f, 1.0f, up));
    const float beyond = g * big * (n < 2 ? 8.0f * late : -9.5f * early);
    // In the air it goes no further than his leg can reach, and no further than the other leg on that side leaves room.
    const float free = Smoothstep(0.0f, 0.15f, up) * (1.0f - Smoothstep(0.85f, 1.0f, up)), at = Lerp(from.way, to.way, on) - dash.Way(t) + beyond;
    m.tread[n] = {side * (wide * big - narrow), high, Lerp(at, n < 2 ? Within(at, -10.0f, 24.0f, 5.0f) : Within(at, -22.0f, 8.0f, 5.0f), free)};
    m.level[n] = walking;
    // The toes push off last and trail, the paw folds as it swings through, and reaches out flat before it lands.
    const float leave = Smoothstep(0.75f, 1.0f, stood) * (1.0f - Smoothstep(0.0f, 0.75f, up)), fold = hang * (1.0f - Smoothstep(0.45f, 0.75f, up));
    const float reach = Smoothstep(0.60f, 0.85f, up) * (1.0f - Smoothstep(0.88f, 1.0f, up));
    m.point[n] = big * (Lerp(n < 2 ? 14.0f : 22.0f, 34.0f, g) * leave + Lerp(n < 2 ? 38.0f : 20.0f, n < 2 ? 58.0f : 52.0f, g) * fold - 14.0f * reach);
}

// How he carries himself in full gallop. round counts strides; a whole number is where his left back paw lands.
inline Bearing Gallop(float round) {
    const auto wave = [&](float times, float at) { return std::cos(kTau * times * (round - at)); };
    const float stretch = wave(1.0f, 0.40f), air = wave(2.0f, 0.40f);   // 1 = stretched out in the air, -1 = gathered in the air
    Bearing b;
    b.tuck = -stretch;
    b.chest = {0.0f, -0.6f + 2.6f * air + 2.2f * wave(1.0f, 0.24f), 3.1f + 5.3f * stretch};
    b.rump = {0.0f, -1.4f + 2.6f * air + 2.8f * wave(1.0f, 0.74f), -1.3f - 5.0f * stretch};
    // where his head is in the end hardly changes: his neck gives for everything his chest does
    const Vec3 head{0.0f, 0.4f + 0.7f * air, 5.0f + 2.6f * stretch};
    b.head = head - b.chest;
    b.pitch = -5.0f + 1.2f * stretch;
    b.open = 0.56f;
    b.ear = {0.34f + 0.05f * air, 0.10f};
    return b;
}
inline TailBit GallopTail(float round, float s) {   // it streams behind him in one long wave
    TailBit b{};
    b.flow = 0.84f;
    b.side = 0.45f * s * std::cos(kTau * 0.5f * (round - 0.7f * s));
    b.lift = (7.0f + 40.0f * s) * std::cos(kTau * (round - 0.34f - 0.72f * s)) + 14.0f * s;
    b.hook = 0.20f;
    return b;
}

// t seconds after he set off; clock is the time that never stops.
inline Rest Run(const Dash& dash, float t, float clock) {
    Rest m{};
    Alive(m, clock);
    for (size_t n = 0; n < 4; ++n) Tread(m, dash, n, t);
    const float round = dash.Round(t), ease = 0.85f;
    Carry(m, Mix(Stroll(round, ease), Gallop(round), dash.Running(t)), dash.Walking(t));
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i), then = t - 0.30f * s;
        m.tail[i] = Mix(m.tail[i], Mix(StrollTail(round, ease, s), GallopTail(round, s), dash.Running(then)), dash.Walking(then));
    }
    return m;
}

// For looking at him: he stands, runs, comes to a stop and stands again, over and over.
inline constexpr float kRunWait = 1.4f, kRunFor = 5.0f, kRunAll = kRunWait + kRunFor + Dash::kStill + 2.8f;
inline Rest RunAndStop(float t) {
    const float at = t - std::floor(t / kRunAll) * kRunAll;
    return Run(Dash{kRunFor}, at - kRunWait, t);
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
