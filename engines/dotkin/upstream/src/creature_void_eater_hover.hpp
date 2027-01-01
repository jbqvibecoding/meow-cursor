#pragma once

// VOID EATER while you scroll. When it starts he pops up off all four feet, folds them away under him in the air and
// lands as a loaf on a throne that is not there. The page rushes past and he does not care; only his tail takes part,
// the rushing page blows it up or down. When you stop he puts his feet down and stands again.
// He is the cursor, so all of it is short: he leaves the floor at once, is a loaf after a quarter of a second, stands
// again 0.64 seconds after the last scroll, and stops right away when the mouse moves.

#include "creature_void_eater_float.hpp"

namespace cat {
namespace creature {
namespace void_eater {

inline constexpr float kPop = 0.25f;     // the jump: from the floor to landing on his throne
inline constexpr float kStay = 0.50f;    // after the last scroll he waits this long, so a short pause while reading does not end it
inline constexpr float kStand = 0.64f;   // and by then he stands again

// Adds it to whatever he is doing on his feet. The scrolls are in order, oldest first. yaw = how he is turned to us,
// moved = when the mouse moved. Call it last.
inline void Hover(Rest& m, const Scroll* scrolls, int count, float t, float yaw, float moved = 1e9f) {
    // How far he is into it, as if his legs came out `late` seconds after the first one, counting the scrolls from one to
    // another; and the wind of the page.
    const auto part = [&](float at, float late, int from, int to) {
        float rest = 1.0f;
        for (int i = from; i < to; ++i) {
            const float past = at - scrolls[i].at;
            if (past > 0.0f && past < kStand) {
                rest *= 1.0f - (1.0f - std::exp(-7.0f * std::abs(scrolls[i].by))) * Smoothstep(0.0f, 0.07f, past) * (1.0f - Smoothstep(kStay + late, kStay + 0.12f + late, past));
            }
        }
        return (1.0f - rest) * (1.0f - Smoothstep(0.0f, 0.10f, at - moved));
    };
    const auto held = [&](float at, float late) { return part(at, late, 0, count); };
    const auto wind = [&](float at) {
        Vec2 sum{};   // which way, how much
        for (int i = 0; i < count; ++i) {
            const float past = at - scrolls[i].at;
            if (past <= 0.0f || past >= 0.75f) continue;
            const float push = Smoothstep(0.0f, 0.10f, past) * std::exp(-std::max(0.0f, past - 0.10f) / 0.32f) * (1.0f - Smoothstep(0.45f, 0.75f, past));
            sum = sum + Vec2{-scrolls[i].by, std::abs(scrolls[i].by)} * push;
        }
        return Vec2{Soften(1.1f * sum.x), Soften(0.28f * sum.y)};
    };
    constexpr float kTailBehind = 0.14f, kLast = 0.02f;   // seconds the tip of his tail is behind the root, and his last leg behind the first
    const float w = held(t, kLast), before = held(t - 0.08f, kLast);
    if (w <= 0.0f && before <= 0.0f && held(t - kTailBehind, kLast) <= 0.0f) return;

    // Every scroll after a longer pause is a new start, with a new jump: u = seconds since then. What came before it is
    // brought to its end all the same. So his legs are never pulled back in when they are half out.
    float began = -1e9f, last = -1e9f;
    int first = 0;
    for (int i = 0; i < count && scrolls[i].at < t; ++i) {
        if (scrolls[i].at - last > kStay) { began = scrolls[i].at; first = i; }
        last = scrolls[i].at;
    }
    const auto both = [](float a, float b) { return 1.0f - (1.0f - a) * (1.0f - b); };
    const float u = t - began, x = Clamp(u / kPop, 0.0f, 1.0f), after = std::max(0.0f, u - kPop);
    const float give = std::exp(-12.0f * after) * std::sin(kTau * 3.4f * after);   // his throne is soft: it gives and settles
    const float mine = part(t, kLast, first, count), old = part(t, kLast, 0, first), mineOn = Smoothstep(0.05f, 0.75f, mine), oldOn = Smoothstep(0.05f, 0.75f, old);
    const float speed = wind(t).y, on = both(mineOn, oldOn);
    const float high = (mineOn * Smoothstep(0.0f, kPop, u) + oldOn) * (8.0f + 3.0f * speed + 0.8f * std::sin(kTau * t / 3.1f)) + mine * (15.0f * 4.0f * x * (1.0f - x) - 5.0f * give);
    m.aloft += high;
    m.loaf = both(mineOn * Smoothstep(0.09f, kPop, u), oldOn);
    m.squash = mine * give;
    m.body.x *= 1.0f - on;

    // His legs: straight down off the floor, all four, then folded away before he lands. They come out nearly together,
    // and reach for the floor.
    constexpr std::array<float, 4> kLate{0.0f, kLast, 0.015f, 0.005f};
    for (size_t n = 0; n < 4; ++n) {
        m.fold[n] = both(Smoothstep(0.05f, 0.80f, part(t, kLate[n], first, count)) * Smoothstep(0.10f, 0.22f, u), Smoothstep(0.05f, 0.80f, part(t, kLate[n], 0, first)));
        const float air = Smoothstep(1.0f, 9.0f, high) * (1.0f - m.fold[n]);
        m.tread[n].y -= 3.6f * (1.0f - std::exp(-std::max(0.0f, high) / 3.6f));
        m.tread[n].z += (n < 2 ? 4.0f : -4.0f) * air;
        m.point[n] += (n < 2 ? 34.0f : 40.0f) * air;
    }

    // Wide eyes for the jump; on his throne chin up, eyes half closed, ears back a little in the wind.
    const float calm = both(mine * Smoothstep(0.18f, 0.36f, u), old);
    m.pitch = Lerp(m.pitch, -9.0f * kDegToRad, on);
    m.roll *= 1.0f - 0.7f * on;
    m.face.eyeOpen *= Lerp(1.0f, 0.52f, calm);
    m.face.eyeLookX *= 1.0f - w;
    m.face.eyeLookY *= 1.0f - w;
    m.head.y -= 2.2f * m.squash;
    m.face.eyeOpen *= 1.0f - mine * Glide(u, 0.21f, 0.30f, 0.05f, 0.11f);   // he shuts his eyes as he sinks into it
    for (Vec2& e : m.ear) e = e + Vec2{0.05f + 0.26f * speed, 0.05f} * calm + Vec2{0.16f, 0.10f} * std::max(0.0f, m.squash);

    // Back on his feet, his legs give a little.
    const float landing = 2.6f * std::max(0.0f, before - w) * (1.0f - Smoothstep(0.02f, 0.45f, w));
    m.body.y -= landing;
    m.head.y -= 0.5f * landing;

    // His tail is a flag in the wind of the page: up when it goes down, down when it goes up, a lazy curve in between.
    // The jump drags it along a moment late. The more he faces us, the more it leans to one side, so it never stands
    // straight up behind his head; hanging down it stays behind him.
    const float lean = (2.0f * Smoothstep(-0.32f, -0.08f, -std::sin(yaw)) - 1.0f) * Lerp(0.35f, 1.0f, Smoothstep(0.60f, 0.95f, std::cos(yaw)));
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i), wave = std::sin(kTau * (1.7f * t - 1.0f * s)), at = t - kTailBehind * s, j = u - 0.10f * s;
        const Vec2 blow = wind(at);
        const float way = blow.x, still = 1.0f - std::abs(way);
        const float drag = Smoothstep(0.0f, 0.05f, j) * (1.0f - Smoothstep(0.06f, 0.15f, j)) - Smoothstep(0.12f, 0.19f, j) * (1.0f - Smoothstep(0.24f, 0.40f, j));
        TailBit f{};
        f.flow = 1.0f;
        f.side = lean * Lerp(1.0f, 0.1f, Smoothstep(0.35f, 0.9f, -way)) * (1.5f + 1.5f * s + 0.5f * std::sin(kTau * (t / 2.9f - 0.5f * s)));
        f.lift = way * (way > 0.0f ? 24.0f + 46.0f * s : 26.0f + 43.0f * s) + still * (24.0f * s * s + 13.0f * Smoothstep(0.0f, 0.4f, s) * std::sin(kTau * (t / 2.6f - 0.75f * s)))
                 + (9.0f + 17.0f * blow.y) * std::abs(way) * Smoothstep(0.0f, 0.5f, s) * wave;
        m.tail[i] = Mix(m.tail[i], f, both(Smoothstep(0.0f, 0.75f, part(at, kLast, first, count)) * Smoothstep(0.02f, 0.26f, j), Smoothstep(0.0f, 0.75f, part(at, kLast, 0, first))));
        m.tail[i].lift -= 30.0f * s * drag * mine;
    }
}

// For looking at him: 0 = one turn of the wheel down, then one up; 1 = reading: a few flicks down a page, then back up;
// 2 = the mouse moves while he is on his throne.
inline constexpr std::array<float, 3> kHoverAll{4.4f, 7.6f, 3.4f};
inline constexpr std::array<Scroll, 2> kTwoSteps{{{1.0f, -1.0f}, {2.8f, 1.0f}}};
inline constexpr float kMouseMoves = 2.0f;
inline std::array<Scroll, 36> Flicks() {
    std::array<Scroll, 36> s{};
    for (size_t i = 0; i < 36; ++i) {
        const size_t flick = i / 6;
        s[i] = {1.0f + 0.80f * static_cast<float>(flick) + (flick > 3 ? 1.2f : 0.0f) + 0.07f * static_cast<float>(i % 6), flick > 3 ? 1.0f : -1.0f};
    }
    return s;
}
struct Scrolling { const Scroll* at; int count; float t, moved; };
inline Scrolling HoverShow(int which, float t) {
    static const std::array<Scroll, 36> flicks = Flicks();
    const float all = kHoverAll[static_cast<size_t>(which)], now = t - std::floor(t / all) * all;
    if (which == 0) return {kTwoSteps.data(), 2, now, 1e9f};
    return which == 1 ? Scrolling{flicks.data(), 36, now, 1e9f} : Scrolling{flicks.data(), 12, now, kMouseMoves};
}
inline Rest Hovers(int which, float t, float yaw) {
    const Scrolling s = HoverShow(which, t);
    Rest m{};
    Alive(m, t);
    Hover(m, s.at, s.count, s.t, yaw, s.moved);
    return m;
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
