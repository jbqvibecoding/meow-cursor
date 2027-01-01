#pragma once

// The moves every four-legged animal shares. They measure the animal's own legs, so the same move fits a hamster and a
// deer; how it feels comes from its Temper. What is VOID EATER's alone (the void ball, the drops, the floating throne, the
// watch with one eye) is not here. Every move starts and ends in standing, so the mouse can end it at any moment.
// t = seconds since the move began, clock = the time that never stops.

#include "creature_animal.hpp"
#include "creature_void_eater_idle.hpp"

namespace cat {
namespace creature {
namespace moves {

using void_eater::Blink;
using void_eater::Chance;
using void_eater::Rest;

enum Move : int { kStand, kWalk, kRun, kClick, kDrag, kScroll, kWait, kSleep, kShakeOff, kMoveCount };

struct Temper {
    float pace = 1.0f;     // how quick its steps are
    float step = 1.0f;     // how high it lifts its paws
    float bounce = 1.0f;   // how much its body goes up and down
    float sway = 1.0f;     // how much it rocks from side to side
    float ears = 1.0f;     // how loosely its ears swing
    float tail = 1.0f;     // how far its tail swings
    float wag = 1.0f;      // how fast it does
    float hop = 0.0f;      // 1 = it hops instead of walking
};

// How long its legs are, next to a cat's.
inline float Legs(const FourLeg& c) { return Clamp(c.front.joint[0].y / 28.0f, 0.42f, 1.7f); }

// What never stops: breathing, little blinks, the tail.
inline void Alive(Rest& m, const Temper& p, float clock, float calm = 1.0f) {
    const auto breath = [&](float late) { return 0.5f - 0.5f * std::cos(kTau * (clock / 3.0f - late)); };
    m.breath += breath(0.0f);
    m.head.y += 1.5f * breath(0.10f) * calm;
    m.pitch -= 1.4f * breath(0.14f) * kDegToRad;
    m.roll += 1.6f * p.sway * std::sin(kTau * clock / 6.3f) * calm * kDegToRad;
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = void_eater::AlongTail(i);
        m.tail[i].side += 1.0f - (0.35f * p.tail) * (0.5f - 0.5f * std::sin(kTau * (0.42f * p.wag * clock - 0.35f * s))) * calm;
        m.tail[i].lift += 7.0f * p.tail * s * std::sin(kTau * (0.36f * p.wag * clock - 0.4f * s)) * calm;
    }
    const int beat = static_cast<int>(std::floor(clock / 3.4f));
    m.face.eyeOpen *= 1.0f - Blink(clock - 3.4f * static_cast<float>(beat), 0.5f + 2.2f * Chance(beat + 40));
}

// Now and then a small thing: it tips its head, or an ear twitches.
inline void Stand(Rest& m, const Temper& p, float clock) {
    Alive(m, p, clock);
    const float round = 7.5f;
    const int n = static_cast<int>(std::floor(clock / round));
    const float at = clock - round * static_cast<float>(n), side = Chance(n) < 0.5f ? 1.0f : -1.0f;
    const float tip = Smoothstep(1.0f, 1.35f, at) * (1.0f - Smoothstep(2.7f, 3.2f, at));
    m.roll += 11.0f * side * tip * kDegToRad;
    m.yaw += 8.0f * side * tip * kDegToRad;
    for (const float when : {4.6f, 4.95f}) m.ear[side > 0.0f ? 0 : 1].x += 0.45f * p.ears * Smoothstep(when, when + 0.06f, at) * (1.0f - Smoothstep(when + 0.09f, when + 0.24f, at));
}

// Going somewhere. fast: 0 = its walk, 1 = as fast as it can. held = a front paw that is busy with something else.
inline void Go(Rest& m, const FourLeg& c, const Temper& p, float fast, float t, float clock, int held = -1) {
    const float k = Legs(c), on = Smoothstep(0.0f, 0.30f, t), bound = std::max(fast, p.hop);
    const float rate = p.pace * Lerp(Lerp(1.05f, 2.35f, fast), Lerp(1.55f, 2.25f, fast), p.hop) / std::sqrt(k);
    const float round = rate * t, stride = Lerp(Lerp(25.0f, 50.0f, fast), Lerp(31.0f, 52.0f, fast), p.hop) * k * on;
    const float down = Lerp(Lerp(0.62f, 0.40f, bound), 0.32f, p.hop);
    static constexpr std::array<float, 4> kSteps{0.25f, 0.75f, 0.0f, 0.5f}, kLeaps{0.56f, 0.50f, 0.0f, 0.06f};
    Alive(m, p, clock, 1.0f - 0.6f * on);
    for (size_t n = 0; n < 4; ++n) {
        if (static_cast<int>(n) == held) continue;
        const float leap = p.hop > 0.5f ? (n < 2 ? 0.62f : 0.0f) : kLeaps[n];   // a hop pushes off with both feet at once
        const float at = Frac(round - (bound > 0.5f ? leap : kSteps[n]));
        if (at < down) {
            m.tread[n].z += stride * (0.5f - at / down);
        } else {
            const float u = (at - down) / (1.0f - down), s = u * u * (3.0f - 2.0f * u);
            m.tread[n].z += stride * (s - 0.5f);
            m.tread[n].y += Lerp(6.0f, 9.5f, bound) * p.step * k * on * std::sin(kPi * u);
            m.point[n] += Lerp(26.0f, 40.0f, bound) * on * std::sin(kPi * u) * (1.0f - u);
        }
        m.level[n] = on;
    }
    if (bound < 0.5f) {
        const float two = std::cos(2.0f * kTau * (round - 0.06f)), one = std::sin(kTau * (round + 0.10f));
        m.body.y += 1.1f * p.bounce * k * two * on;
        m.head.y += 0.9f * p.bounce * k * std::cos(2.0f * kTau * (round - 0.16f)) * on;
        m.body.x += 1.5f * p.sway * k * one * on;
        m.hips.x -= 1.1f * p.sway * k * one * on;
        m.roll += 3.6f * p.sway * std::sin(kTau * (round - 0.02f)) * on * kDegToRad;
        for (size_t i = 0; i < 2; ++i) m.ear[i].x += 0.10f * p.ears * std::cos(2.0f * kTau * (round - 0.24f)) * on;
    } else {   // back feet push, he flies, front feet catch him
        const float fly = std::sin(kTau * (round - 0.27f)), rock = std::sin(kTau * (round - 0.10f));
        const float air = Clamp((Frac(round) - 0.27f) / 0.42f, 0.0f, 1.0f);   // a hop: up when the back feet leave the floor, down when the front feet meet it
        m.aloft += Lerp(std::max(0.0f, 3.6f * k * (fly + 0.25f)), Lerp(9.0f, 12.0f, fast) * std::sqrt(k) * std::sin(kPi * air), p.hop) * p.bounce * on;
        m.body.y += 2.2f * p.bounce * k * rock * on;
        m.hips.y -= 3.2f * p.bounce * k * rock * on;
        m.body.z += 1.6f * k * on;
        m.tuck += -0.55f * std::sin(kTau * (round - 0.22f)) * on;
        m.head.y -= 1.6f * p.bounce * k * rock * on;
        m.pitch += (2.0f + 5.0f * std::sin(kTau * (round - 0.36f))) * on * kDegToRad;
        for (size_t i = 0; i < 2; ++i) m.ear[i].x += (0.24f * fast + 0.30f * p.ears * (0.5f - 0.5f * std::sin(kTau * (round - 0.44f)))) * on;
    }
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = void_eater::AlongTail(i);
        m.tail[i].flow += 0.45f * fast * on;
        m.tail[i].lift += Lerp(6.0f, 13.0f, bound) * p.tail * on * std::sin(kTau * (Lerp(2.0f, 1.0f, bound) * round - 0.45f * s));
        m.tail[i].side -= 0.55f * p.tail * p.sway * on * (0.5f - 0.5f * std::sin(kTau * (p.wag * round - 0.3f * s))) * (1.0f - fast);
    }
}

// A tap with a front paw: side 1 = left button, -1 = right button, 0 = both.
inline constexpr float kTapSeconds = 0.62f;
inline void Tap(Rest& m, const FourLeg& c, const Temper& p, int side, float t) {
    if (t <= 0.0f || t >= kTapSeconds) return;
    const float k = Legs(c), up = Smoothstep(0.0f, 0.055f, t) * (1.0f - Smoothstep(0.065f, 0.11f, t)), hit = Smoothstep(0.06f, 0.11f, t) * (1.0f - Smoothstep(0.30f, kTapSeconds, t));
    const float after = t > 0.11f ? std::exp(-9.0f * (t - 0.11f)) * std::sin(34.0f * (t - 0.11f)) : 0.0f;
    const float home = std::sin(kPi * Clamp((t - 0.30f) / (kTapSeconds - 0.30f), 0.0f, 1.0f));
    for (size_t n = 0; n < 2; ++n) {
        if (side == (n == 0 ? -1 : 1)) continue;
        m.paw[n] = m.paw[n] + Vec3{0.0f, (12.0f * up + 2.6f * home) * k, (4.0f * up + 8.5f * hit) * k};
    }
    m.body = m.body + Vec3{-1.3f * static_cast<float>(side) * (up + hit) * k, (0.8f * up - 1.7f * hit + 1.0f * after) * k * p.bounce, (1.8f * hit - 1.0f * up) * k};
    m.head = m.head + Vec3{0.0f, (-1.4f * hit - 1.2f * after) * k, 1.0f * hit * k};
    m.pitch += (9.0f * hit - 4.0f * up) * kDegToRad;
    m.face.eyeOpen *= 1.0f - 0.45f * void_eater::Glide(t, 0.06f, 0.22f, 0.05f, 0.15f);
    for (size_t i = 0; i < 2; ++i) m.ear[i].x += p.ears * (0.22f * up - 0.28f * after);
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].lift += 16.0f * p.tail * void_eater::AlongTail(i) * (up + after);
}

// Pulling a file along: one paw stays on it, the head looks after it.
inline void Drag(Rest& m, const FourLeg& c, const Temper& p, float t, float clock) {
    const float k = Legs(c), on = Smoothstep(0.0f, 0.18f, t);
    Temper q = p;
    q.hop = 0.0f;
    Go(m, c, q, 0.0f, t, clock, 0);
    m.paw[0] = m.paw[0] + Vec3{-1.5f, 0.3f, 7.5f * k} * on;
    m.body = m.body + Vec3{-1.0f, -1.2f, 0.6f} * (k * on);
    m.head = m.head + Vec3{0.0f, -2.2f, 1.6f} * (k * on);
    m.pitch += 9.0f * on * kDegToRad;
}

// The page runs under it: it crouches and rides it like a wave. way: 1 = scrolling down, -1 = up; much: 0 to 1.
inline void Ride(Rest& m, const FourLeg& c, const Temper& p, float way, float much, float clock) {
    const float k = Legs(c), rock = std::sin(kTau * 1.9f * clock), late = std::sin(kTau * (1.9f * clock - 0.18f));
    Alive(m, p, clock, 1.0f - much);
    m.body.y += (-5.2f + 0.9f * rock) * k * much;
    m.hips.y += (-1.6f - 0.8f * rock) * k * much;
    m.head.y += (1.0f - 0.8f * late) * k * much;
    m.roll += 5.0f * p.sway * rock * much * kDegToRad;
    m.pitch += (4.0f * way) * much * kDegToRad;
    for (size_t n = 0; n < 4; ++n) m.tread[n] = m.tread[n] + Vec3{(n % 2 ? -1.0f : 1.0f) * 1.6f * k * much, 0.0f, (n < 2 ? 2.6f : -2.0f) * k * much};
    for (size_t i = 0; i < 2; ++i) m.ear[i].x += (0.20f + 0.30f * way + 0.10f * late) * p.ears * much;
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = void_eater::AlongTail(i);
        m.tail[i].lift += 16.0f * std::max(way, 0.0f) * much * s;
        m.tail[i].lift += (12.0f * p.tail * std::sin(kTau * (1.9f * clock - 0.5f * s)) - 14.0f * std::max(-way, 0.0f)) * much;
    }
}

// The computer is busy: it looks up at three dots and beats time with its tail.
inline void Wait(Rest& m, const FourLeg& c, const Temper& p, float t, float clock) {
    const float on = Smoothstep(0.0f, 0.25f, t), k = Legs(c);
    Alive(m, p, clock, 1.0f - on);
    m.pitch -= 9.0f * on * kDegToRad;
    m.roll += 5.0f * std::sin(kTau * t / 2.7f) * on * kDegToRad;
    m.head.y -= 0.7f * k * on * (0.5f + 0.5f * std::cos(kTau * t / 0.45f));
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].side -= 0.6f * p.tail * on * (0.5f - 0.5f * std::cos(kTau * (t / 0.9f - 0.2f * void_eater::AlongTail(i))));
}

// Nobody needs it: it lies down where it stands and really sleeps (VOID EATER never does).
inline void Sleep(Rest& m, const FourLeg& c, const Temper& p, float t, float clock) {
    const float drop = Smoothstep(0.35f, 1.35f, t), nod = Smoothstep(0.9f, 2.0f, t), k = Legs(c);
    const float belly = std::min(c.body[1].y - c.body[1].tall, c.body[2].y - c.body[2].tall), low = -(belly - 0.4f) * drop;
    const float slow = 0.5f - 0.5f * std::cos(kTau * clock / 4.6f);
    m.breath += Lerp(0.5f - 0.5f * std::cos(kTau * clock / 3.0f), 1.7f * slow, drop);
    m.body.y += low;
    m.hips.y += 0.4f * low;
    const float chin = c.head.at.y - c.head.size.y + low;
    m.head.y += -std::max(0.0f, chin - 1.5f) * 0.80f * nod + 0.8f * slow * nod;
    m.head.z += 3.0f * k * nod;
    m.pitch += 7.0f * nod * kDegToRad;
    m.roll += 6.0f * nod * kDegToRad;
    for (size_t n = 0; n < 4; ++n) m.tread[n] = m.tread[n] + Vec3{(n % 2 ? -1.0f : 1.0f) * 1.2f, 0.0f, n < 2 ? 5.0f : 6.0f} * (k * drop);
    m.face.eyeOpen *= 1.0f - Smoothstep(0.5f, 1.5f, t);
    for (size_t i = 0; i < 2; ++i) m.ear[i] = m.ear[i] + Vec2{0.26f, 0.16f} * (p.ears * nod);
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = void_eater::AlongTail(i);
        m.tail[i].side += 1.0f + 0.9f * drop;
        m.tail[i].lift -= (30.0f - 5.0f * slow) * drop * (1.0f - 0.5f * s);
    }
}

// Shaken: it shakes itself from head to tail like a wet dog, and blinks at you.
inline constexpr float kShakeSeconds = 1.15f;
inline void ShakeOff(Rest& m, const FourLeg& c, const Temper& p, float t, float clock) {
    Alive(m, p, clock);
    const float much = Smoothstep(0.0f, 0.10f, t) * (1.0f - Smoothstep(0.62f, 0.95f, t)), k = Legs(c), turn = kTau * 6.2f;
    m.roll += 19.0f * much * std::sin(turn * t) * kDegToRad;
    m.yaw += 9.0f * much * std::sin(turn * t + 0.6f) * kDegToRad;
    m.body.x += 1.9f * k * much * std::sin(turn * t - 0.9f);
    m.hips.x += 1.9f * k * much * std::sin(turn * t - 2.0f);
    m.body.y -= 1.8f * k * much;
    for (size_t i = 0; i < 2; ++i) m.ear[i].y += 0.55f * p.ears * much * std::sin(turn * t - 0.8f) * (i ? -1.0f : 1.0f);
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].side -= 1.0f * much * (0.5f - 0.5f * std::sin(turn * t - 2.6f - 1.2f * void_eater::AlongTail(i)));
    m.face.eyeOpen *= (1.0f - Smoothstep(0.0f, 0.07f, t) * (1.0f - Smoothstep(0.72f, 0.84f, t))) * (1.0f - Blink(t, 0.98f));
}

// For looking at them: every move goes round and round. t in seconds.
inline Rest Show(const FourLeg& c, const Temper& p, int move, float t) {
    Rest m{};
    const auto turn = [&](float all) { return t - std::floor(t / all) * all; };
    switch (move) {
        case kWalk: Go(m, c, p, 0.0f, t + 5.0f, t); break;
        case kRun: Go(m, c, p, 1.0f, t + 5.0f, t); break;
        case kClick: {
            Alive(m, p, t);
            const float at = turn(2.8f);
            Tap(m, c, p, 1, at - 0.15f);
            Tap(m, c, p, -1, at - 0.85f);
            Tap(m, c, p, 0, at - 1.65f);
            break;
        }
        case kDrag: Drag(m, c, p, t + 5.0f, t); break;
        case kScroll: {
            const float at = turn(5.0f), one = Smoothstep(0.4f, 0.55f, at) * (1.0f - Smoothstep(2.0f, 2.35f, at)), two = Smoothstep(2.7f, 2.85f, at) * (1.0f - Smoothstep(4.2f, 4.55f, at));
            Ride(m, c, p, one > two ? 1.0f : -1.0f, std::max(one, two), t);
            break;
        }
        case kWait: Wait(m, c, p, t + 5.0f, t); break;
        case kSleep: {
            const float at = turn(9.0f);
            Sleep(m, c, p, at < 8.2f ? at : 2.2f * (1.0f - Smoothstep(8.2f, 8.8f, at)), t);
            break;
        }
        case kShakeOff: ShakeOff(m, c, p, turn(2.4f) - 0.4f, t); break;
        default: Stand(m, p, t);
    }
    return m;
}

inline void Render(uint32_t* pixels, int w, int h, const Animal& a, const Rest& m, float yaw, const RenderOpts& o, float waiting = -1.0f) {
    const FourLeg c = animal::Shown(a, yaw);
    animal::Draw(pixels, w, h, a, c, void_eater::StanceOf(c, m), m.face.eyeOpen, yaw, o);
    if (waiting < 0.0f) return;
    const Rgb dot = a.look.outlineWidth > 0.0f ? a.look.outline : a.look.fill;   // a white animal's dots would vanish on their white edge
    for (int i = 0; i < 3; ++i) {   // three dots over its head, one after the other
        const float at = Frac(waiting / 1.2f - 0.18f * static_cast<float>(i)), up = at < 0.4f ? std::sin(kPi * at / 0.4f) : 0.0f, z = c.size;
        const float top = c.head.at.y + std::max(c.head.size.y, c.ear.at.y + c.ear.length * std::max(0.0f, Normalize(c.ear.dir).y) + 3.0f);
        const float x = o.originX + (ProjectIso(RotateAxis(Vec3{0.0f, 0.0f, c.head.at.z}, Vec3{0.0f, 1.0f, 0.0f}, yaw) * z).u + (static_cast<float>(i) - 1.0f) * 8.5f) * o.scale, y = o.originY + ProjectIso(Vec3{0.0f, top + 9.0f + 3.4f * up, 0.0f} * z).v * o.scale;
        base::DrawCapsuleAA(pixels, w, h, x, y, 4.6f * o.scale, x + 0.01f, y, 4.6f * o.scale, 255, 255, 255, 1.0f);
        base::DrawCapsuleAA(pixels, w, h, x, y, 2.7f * o.scale, x + 0.01f, y, 2.7f * o.scale, dot.r, dot.g, dot.b, 1.0f);
    }
}

}  // namespace moves
}  // namespace creature
}  // namespace cat
