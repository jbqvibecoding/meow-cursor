#pragma once

// Miko, a friend's cat: big, heavy and always sleepy. Every move is Miko's own. Timed after films of real cats that nod off sitting: the head sinks for five to ten seconds,
// comes up again within one, and no two times are the same.

#include "creature_moves.hpp"

namespace cat {
namespace creature {
namespace miko {

using void_eater::AlongTail;
using void_eater::Chance;
using void_eater::Glide;
using void_eater::Rest;
using void_eater::Spring;
using void_eater::TailBit;

// Sitting as in the drawing: a wide, heavy pear, the front legs straight and close together, the back feet peeping out
// beside them, and the thick tail laid along the floor round to the front.
inline Stance Seat(const FourLeg& c, const Rest& m) {
    const float z = c.size;
    const Stance rest = Standing(c);
    Stance st = rest;
    const Vec3 left{1.0f, 0.0f, 0.0f}, up{0.0f, 1.0f, 0.0f};
    const Vec3 rump = Vec3{0.0f, 18.6f, -11.0f} + m.body * 0.15f, chest = Vec3{0.0f, 38.5f + 1.3f * m.breath, 6.0f + 0.4f * m.breath} + m.body;
    for (size_t i = 0; i < st.body.size(); ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(st.body.size() - 1);
        st.body[i] = QuadBezier(rump, Vec3{0.0f, 26.5f, -5.5f} + m.body * 0.4f, chest, t) * z;
        st.plump[i] = Lerp(1.10f, 0.90f, t) + 0.035f * m.breath * (1.0f - 0.4f * t);
    }
    st.spine = motion::Facing(Normalize(chest - rump), left);
    st.head = (Vec3{0.0f, 60.5f, 12.5f} + m.body + m.head) * z;
    for (size_t n = 0; n < 2; ++n) {
        const float side = n == 0 ? 1.0f : -1.0f;
        const std::array<Vec3, 4>& j0 = rest.leg[n].joint;
        Stance::Leg& leg = st.leg[n];
        leg.joint[0] = (Vec3{side * 7.8f, 29.5f, 8.5f} + m.body * 0.8f) * z;
        leg.joint[3] = (Vec3{side * 7.0f, c.front.joint[3].y, 15.6f} + m.paw[n]) * z;
        leg.paw = motion::Facing(Normalize(Lerp(Vec3{0.0f, 0.0f, 1.0f}, Vec3{0.0f, -0.7f, 0.7f}, Smoothstep(1.0f, 9.0f, m.paw[n].y))), left);   // a lifted paw hangs a little
        if (m.point[n] != 0.0f) leg.paw = motion::Facing(RotateAxis(leg.paw.z, left, m.point[n] * kDegToRad), left);
        const Vec3 wrist = leg.joint[3] + leg.paw * Vec3{0.0f, j0[2].y - j0[3].y, j0[2].z - j0[3].z};
        const float give = Length(wrist - leg.joint[0]) / Length(j0[2] - j0[0]);
        const IkResult ik = motion::BendLeg(leg.joint[0], wrist, Length(j0[1] - j0[0]) * give, Length(j0[2] - j0[1]) * give, Vec3{0.30f * side, 0.0f, -1.0f});
        leg.joint[1] = ik.knee;
        leg.joint[2] = ik.paw;
        Stance::Leg& back = st.leg[n + 2];   // folded: a round haunch, the foot flat beside the front paw
        back.joint = {Vec3{side * 12.5f, 17.5f, -7.0f} * z, Vec3{side * 17.0f, 16.0f, 3.0f} * z, Vec3{side * 18.6f, 6.0f, -2.0f} * z, Vec3{side * 19.0f, c.back.joint[3].y, 9.5f} * z};
        back.paw = motion::Facing(Normalize(Vec3{0.22f * side, 0.0f, 1.0f}), left);
    }
    const float step = 1.16f * void_eater::LengthOf(rest.tail) / static_cast<float>(rest.tail.size() - 1), low = 1.12f * c.tail.root * z;
    st.tail[0] = Vec3{0.0f, 10.0f, -26.0f} * z;
    for (size_t i = 1; i < st.tail.size(); ++i) {
        const TailBit& b = m.tail[i];
        const float s = AlongTail(i), turn = (62.0f + 132.0f * std::pow(std::max(0.0f, s), 0.85f)) * kDegToRad, rise = b.hook * 58.0f * Smoothstep(0.62f, 1.0f, s) * kDegToRad;
        const Vec3 dir = Vec3{std::sin(turn), 0.0f, -std::cos(turn)} * std::cos(rise) + up * (std::sin(rise) - 0.35f * (1.0f - Smoothstep(0.0f, 0.25f, s)));
        st.tail[i] = st.tail[i - 1] + dir * step;
        st.tail[i].y = std::max(st.tail[i].y, low);
    }
    return st;
}

inline constexpr float kStands = 4.2f, kDown = 1.9f;   // seconds on its feet, and for sitting down: nothing about Miko is quick

// Miko sits down the way heavy cats do: the body sinks slowly and lands all at once, the back feet slide in under it.
inline void SinkDown(Rest& m, float t) {
    const auto step = [&](size_t n, float at, float seconds, float high) {
        const float u = Clamp((t - at) / seconds, 0.0f, 1.0f);
        m.foot[n] = Smoothstep(0.0f, 1.0f, u);
        m.step[n] = high * std::sin(kPi * u);
    };
    step(2, 0.62f, 0.36f, 2.0f);
    step(3, 0.74f, 0.36f, 2.0f);
    step(0, 1.20f, 0.24f, 2.2f);
    step(1, 1.42f, 0.24f, 2.2f);
    const float u = Clamp((t - 0.18f) / 0.80f, 0.0f, 1.0f);
    m.down = 0.45f * Smoothstep(0.0f, 1.0f, u) + 0.55f * u * u * u;
    m.headDown = Clamp(Spring(t - 0.34f, 0.62f), 0.0f, 1.2f);
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].down = Spring(t - 0.42f - 0.55f * AlongTail(i), 0.70f);
    const float land = Glide(t, 0.90f, 1.00f, 0.12f, 0.45f), ready = Glide(t, 0.0f, 0.24f, 0.24f, 0.32f);
    m.body.y -= 3.6f * land + 0.8f * ready;
    m.head.y -= 3.4f * land;
    m.pitch += (5.0f * ready + 6.0f * land) * kDegToRad;
    for (Vec2& e : m.ear) e = e + Vec2{0.20f * land, 0.12f * land};
    m.face.eyeOpen *= 1.0f - Glide(t, 0.82f, 1.02f, 0.14f, 0.26f);
}

// Nodding off, t seconds after it began. How long the head sinks and how long Miko is awake after it is different every time.
inline float Sinks(int n) { return 5.0f + 4.5f * Chance(n + 70); }
inline float Awake(int n) { return 2.6f + 1.8f * Chance(n + 170); }
inline void Nod(Rest& m, int n, float t) {
    const float all = Sinks(n), u = Clamp(t / all, 0.0f, 1.0f), side = Chance(n + 270) < 0.5f ? 1.0f : -1.0f;
    // Slowly at first, a little hold half way as if Miko noticed, then the head just drops. That wakes it.
    const float sink = 0.62f * std::pow(u, 1.5f) - 0.07f * Glide(u, 0.52f, 0.58f, 0.05f, 0.14f) + 0.38f * Smoothstep(0.93f, 1.0f, u);
    const float up = Spring(t - all, 0.62f), much = sink * (1.0f - up), start = Glide(t - all, 0.02f, 0.75f, 0.12f, 1.1f);
    m.pitch += 27.0f * much * kDegToRad;
    m.roll += 11.0f * side * much * kDegToRad;
    m.yaw += 5.0f * side * much * kDegToRad;
    m.head = m.head + Vec3{-2.2f * side * much, -8.5f * much, 3.0f * much};
    m.body = m.body + Vec3{-1.3f * side * much, -1.5f * much, 0.8f * much};
    m.face.eyeOpen *= Lerp(1.0f - Smoothstep(0.06f, 0.50f, u), 1.0f, Smoothstep(all + 0.02f, all + 0.20f, t));
    m.face.eyeOpen *= 1.0f + 0.45f * start;   // "I was not asleep"
    for (Vec2& e : m.ear) e = e + Vec2{0.20f * much - 0.10f * start, 0.30f * much};
}

// How far Miko has curled up, part by part. All zero is sitting.
struct Curl {
    float head = 0.0f, front = 0.0f, back = 0.0f, tail = 0.0f;
    std::array<float, 2> paw{};
    float breath = 0.0f, tip = 0.0f;   // asleep: 0 = out, 1 = in; and the tip of the tail, 1 = lifted
};
struct Now {
    Rest m{};
    Curl curl{};
    float dream = -1.0f, pop = -1.0f;   // seconds since a dream began, and since it was disturbed; -1 = none
    float shade = 1.0f;   // 0 = without the shading of the chest and the inner legs, while that is out of sight
};

// Goes over from one moment to another.
inline Now Blend(const Now& a, const Now& b, float t) {
    Now n = b;
    n.m = void_eater::Blend(a.m, b.m, t);
    for (float Curl::* x : {&Curl::head, &Curl::front, &Curl::back, &Curl::tail, &Curl::breath, &Curl::tip}) n.curl.*x = Lerp(a.curl.*x, b.curl.*x, t);
    for (size_t i = 0; i < 2; ++i) n.curl.paw[i] = Lerp(a.curl.paw[i], b.curl.paw[i], t);
    n.shade = Lerp(a.shade, b.shade, t);
    return n;
}

// Curled up as in the drawing: the back a round dome, the big haunch in front of it, the head on the front paws, and the
// ringed tail laid round all of it like a blanket. Miko curls to the left.
inline void Curled(const FourLeg& c, const Curl& k, Stance& st) {
    if (k.head + k.front + k.back + k.tail + k.paw[0] + k.paw[1] <= 0.0f) return;
    const float z = c.size, rise = k.breath;
    const Vec3 left{1.0f, 0.0f, 0.0f};
    st.tucked = k.front;
    const auto to = [&](Vec3& from, const Vec3& at, float much) { from = Lerp(from, at * z, much); };
    for (size_t i = 0; i < st.body.size(); ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(st.body.size() - 1), turn = Lerp(-82.0f, 74.0f, t) * kDegToRad, much = Lerp(k.back, k.front, Smoothstep(0.10f, 0.90f, t));
        to(st.body[i], Vec3{2.0f - 14.0f * std::cos(turn), four_leg::Through(17.8f, 20.4f, 15.0f, t) + 0.9f * rise, -2.0f + 19.0f * std::sin(turn)}, much);
        st.plump[i] = Lerp(st.plump[i], four_leg::Through(1.06f, 1.11f, 0.90f, t) + 0.050f * rise, much);
    }
    to(st.head, Vec3{8.0f, 29.6f + 0.9f * rise, 27.5f}, k.head);
    const std::array<std::array<Vec3, 4>, 4> lie{{
        {{{3.0f, 12.5f, 13.0f}, {12.0f, 7.8f, 17.0f}, {17.5f, 5.8f, 29.5f}, {20.5f, c.front.joint[3].y, 38.0f}}},
        {{{-8.0f, 13.0f, 14.0f}, {-9.0f, 7.8f, 24.0f}, {0.0f, 5.8f, 38.0f}, {5.5f, c.front.joint[3].y, 45.5f}}},
        {{{10.0f, 16.5f + 0.5f * rise, -13.0f}, {18.5f, 12.5f, -4.0f}, {21.0f, 5.4f, -6.0f}, {21.5f, c.back.joint[3].y, 5.0f}}},
        {{{-6.0f, 14.0f, -13.0f}, {-2.0f, 11.0f, -2.0f}, {0.0f, 6.0f, -8.0f}, {4.0f, 6.0f, 2.0f}}}}};
    for (size_t n = 0; n < 4; ++n) {
        Stance::Leg& leg = st.leg[n];
        const float top = n < 2 ? k.front : k.back, foot = n < 2 ? k.paw[n] : k.back;
        to(leg.joint[0], lie[n][0], top);
        to(leg.joint[1], lie[n][1], 0.5f * (top + foot));
        to(leg.joint[2], lie[n][2], foot);
        to(leg.joint[3], lie[n][3], foot);
        const Vec3 way = Normalize(Vec3{lie[n][3].x - lie[n][2].x, 0.0f, lie[n][3].z - lie[n][2].z});
        leg.paw = motion::Facing(Normalize(Lerp(leg.paw.z, way, foot), way), left);
    }
    const std::array<Vec3, 4> path{{{9.0f, 9.5f, -28.0f}, {36.0f, 6.6f, -35.0f}, {45.5f, 6.6f, 1.0f}, {28.5f, 6.8f + 7.0f * k.tip, 21.5f}}};
    std::array<Vec3, Stance::kTailPoints> was = st.tail;
    to(st.tail[0], path[0], k.back);
    Vec3 last = path[0] * z;
    for (size_t i = 1; i < st.tail.size(); ++i) {
        const float s = static_cast<float>(i) / static_cast<float>(st.tail.size() - 1), much = Smoothstep(0.0f, 1.0f, Clamp(1.7f * k.tail - 0.7f * s, 0.0f, 1.0f));   // the tip gets there last
        const Vec3 next = four_leg::Cubic(path, s) * z, a = was[i] - was[i - 1], b = next - last;
        st.tail[i] = st.tail[i - 1] + Normalize(Lerp(a, b, much), b) * Lerp(Length(a), Length(b), much);
        st.tail[i].y = std::max(st.tail[i].y, 1.08f * c.tail.root * z);
        last = next;
    }
}

// Giving up, t seconds after it began. As in the film: the head goes down first and to the side, the shoulders fold after
// it, the back end settles last; the tail comes round, and the head snuggles in once more.
inline constexpr float kSlow = 1.35f;   // a big cat takes its time: about three seconds until it lies
inline constexpr float kDreamSeconds = 9.4f, kDreams = 0.02f;   // how long a dream is, and how rare: one in fifty turns of eleven seconds
inline void CurlUp(Now& n, float real, int luck) {
    const float t = std::min(real / kSlow, 5.0f) + std::max(0.0f, real - 5.0f * kSlow);
    Curl& k = n.curl;
    Rest& m = n.m;
    k.head = Smoothstep(0.0f, 1.25f, t);
    k.paw = {Smoothstep(0.45f, 1.15f, t), Smoothstep(0.65f, 1.40f, t)};
    k.front = Smoothstep(0.35f, 1.65f, t);
    k.back = Smoothstep(0.95f, 2.45f, t);
    k.tail = Clamp((t - 1.35f) / 1.90f, 0.0f, 1.0f);
    const float asleep = Smoothstep(2.6f, 4.2f, t);
    const float snuggle = Glide(t, 3.25f, 3.70f, 0.40f, 0.70f);
    m.yaw += (34.0f * k.head + 7.0f * snuggle) * kDegToRad;
    m.pitch += (4.0f * k.head + 9.0f * std::sin(kPi * k.head) - 6.0f * snuggle) * kDegToRad;
    m.roll += (13.0f * k.head + 5.0f * snuggle) * kDegToRad;
    m.face.eyeOpen *= 1.0f - Smoothstep(0.0f, 0.5f, t);
    for (Vec2& e : m.ear) e = e + Vec2{0.10f, 0.16f} * k.head;
    // Asleep: slow, deep breaths, a long one first. Now and then an ear, or the tip of the tail.
    const float w = std::max(0.0f, t - 3.0f) / 4.8f, one = w - std::floor(w), in = one < 0.42f ? Smoothstep(0.0f, 0.42f, one) : 1.0f - Smoothstep(0.50f, 0.96f, one);
    k.breath = (w < 1.0f ? 1.5f : 1.0f) * in * asleep;
    const float dream = std::max(0.0f, t - 9.0f) / 11.0f, at = 11.0f * (dream - std::floor(dream));
    if (t > 9.0f) {
        const auto snap = [&](float when) { return Glide(at, when, when + 0.05f, 0.05f, 0.14f); };
        Vec2& e = m.ear[Chance(static_cast<int>(dream) + 470) < 0.5f ? 0 : 1];
        e = e + Vec2{0.35f, 0.32f} * (snap(0.6f) + 0.8f * snap(0.85f));
        k.tip = Glide(at, 5.6f, 5.9f, 0.35f, 0.60f);
        if (at > 1.2f && at < 1.2f + kDreamSeconds && Chance(static_cast<int>(dream) * 5 + luck * 97 + 900) < kDreams) n.dream = at - 1.2f;
    }
}

inline constexpr int kNods = 5;   // so often Miko catches itself. After that it gives up and sleeps
inline float GivesUp() {
    float t = kStands + kDown + 0.9f;
    for (int n = 0; n < kNods; ++n) t += Sinks(n) + (n + 1 < kNods ? Awake(n) : 2.1f);
    return t;
}

// Everything Miko does while the mouse rests. t = seconds since it came to rest; luck = another number for every rest, so
// that nobody knows when Miko will dream.
inline Now Idle(const moves::Temper& p, float t, int luck = 0) {
    Now all{};
    Rest& m = all.m;
    const float sat = t - kStands;
    const auto breath = [&](float late) { return 0.5f - 0.5f * std::cos(kTau * (t / 3.9f - late)); };   // slow and deep
    const float down = Smoothstep(0.3f, 1.2f, sat);
    m.breath = 1.35f * breath(0.0f);
    m.head.y += 1.8f * breath(0.09f);
    m.pitch -= 1.6f * breath(0.13f) * kDegToRad;
    m.roll += 1.8f * std::sin(kTau * t / 8.3f) * kDegToRad;
    m.body.x += 1.3f * (1.0f - down) * std::sin(kTau * t / 6.1f);   // standing, the weight goes from foot to foot
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        m.tail[i].side += 1.0f - 0.45f * p.tail * (0.5f - 0.5f * std::sin(kTau * (0.20f * t - 0.30f * s)));
        m.tail[i].lift += 6.0f * p.tail * s * std::sin(kTau * (0.17f * t - 0.35f * s));
    }
    // On its feet: the lids get heavy, the head hangs lower and lower.
    const float heavy = Smoothstep(0.6f, 3.4f, t) * (1.0f - Smoothstep(0.0f, 0.5f, sat));
    m.pitch += 9.0f * heavy * kDegToRad;
    m.head.y -= 2.6f * heavy;
    m.face.eyeOpen *= (1.0f - 0.55f * heavy) * (1.0f - Glide(t, 1.7f, 2.3f, 0.45f, 0.45f));
    if (sat <= 0.0f) return all;

    SinkDown(m, sat);

    float at = sat - kDown - 0.9f;
    for (int n = 0; n < kNods && at > 0.0f; ++n) {
        const float round = Sinks(n) + Awake(n);
        if (at < round || n + 1 == kNods) {
            Nod(m, n, at);
            const float free = at - Sinks(n) - 1.1f;   // awake again: an ear, a long blink, or only the tip of the tail
            if (n % 3 == 0) void_eater::Flick(m, free);
            if (n % 3 == 1) m.face.eyeOpen *= 1.0f - Glide(free, 0.1f, 0.9f, 0.4f, 0.4f);
            break;
        }
        at -= round;
    }
    if (t > GivesUp()) CurlUp(all, t - GivesUp(), luck);
    for (size_t i = 1; i < m.tail.size(); ++i) {   // the tip of the tail never quite sleeps
        const float w = (t - 0.35f * AlongTail(i)) / 5.3f, beat = w - std::floor(w);
        m.tail[i].hook = (0.30f + 0.70f * Chance(static_cast<int>(w) + 370)) * std::sin(kPi * Clamp(beat / 0.26f, 0.0f, 1.0f)) * Smoothstep(2.2f, 3.0f, sat) * (1.0f - Smoothstep(0.0f, 0.8f, t - GivesUp()));
    }
    return all;
}

// Is there only breathing to see at this point of the idle, and so little of it that half the pictures are enough?
inline bool Quiet(float t) {
    if (t < kStands) return t > 0.6f;
    float at = t - kStands - kDown - 0.9f;
    if (at < 0.0f) return false;
    for (int n = 0; n < kNods; ++n) {
        const bool last = n + 1 == kNods;
        const float all = Sinks(n), round = all + Awake(n);
        if (at < round || (last && t < GivesUp())) return at < 0.88f * all;
        at -= round;
    }
    const float asleep = t - GivesUp() - 5.0f * kSlow - 4.0f, beat = asleep - 11.0f * std::floor(asleep / 11.0f);   // the same times as in CurlUp
    return asleep > -1.0f && !(beat > 0.4f && beat < 1.3f) && !(beat > 5.4f && beat < 6.7f);
}

// Walking like the big old cat in the film: the head low and quite still, the back round, the weight going over from side
// to side, the front paws set down nearly on one line, and the tail trailing with its tip up. round = strides so far,
// on = how much of it, low = how far the head hangs: 0 while Miko is still startled.
inline constexpr float kStrides = 1.05f;   // a second
inline void Walk(Rest& m, const moves::Temper& p, float round, float on, float low, float clock) {
    constexpr float kFloor = 0.66f, kLong = 24.0f;   // the share of a stride a paw is on the floor, and how far it goes there
    static constexpr std::array<float, 4> kTouch{0.25f, 0.75f, 0.0f, 0.5f};
    for (size_t n = 0; n < 4; ++n) {
        const float at = round - kTouch[n] - std::floor(round - kTouch[n]), side = n % 2 == 0 ? 1.0f : -1.0f, in = n < 2 ? 3.3f : 1.8f;
        float along = 0.5f - at / kFloor, high = 0.0f, wide = -in, toes = 0.0f;
        if (at >= kFloor) {
            const float u = (at - kFloor) / (1.0f - kFloor);
            along = u * u * (3.0f - 2.0f * u) - 0.5f;
            high = (n < 2 ? 5.4f : 4.4f) * std::sin(kPi * std::pow(u, 0.85f));
            wide = -in + (in + 1.6f) * std::sin(kPi * u);   // round the leg that stands, never through it
            toes = 30.0f * std::sin(kPi * u) * (1.0f - u) - 9.0f * std::sin(kPi * u) * u;
        }
        m.tread[n] = m.tread[n] + Vec3{side * wide, high, kLong * along} * on;
        m.point[n] += toes * on;
        m.level[n] = std::max(m.level[n], on);
    }
    const auto wave = [&](float times, float peak) { return std::cos(kTau * times * (round - peak)); };
    const Vec3 chest{2.3f * wave(1.0f, 0.60f), 1.1f * wave(2.0f, 0.62f) - 1.2f, 0.0f}, rump{2.6f * wave(1.0f, 0.35f), 1.1f * wave(2.0f, 0.37f) - 0.6f, 0.0f};
    m.body = m.body + chest * on;
    m.hips = m.hips + (rump - chest * 0.6f) * on;
    m.tuck += 0.95f * low * on;
    m.head = m.head + Vec3{-0.70f * chest.x, -0.75f * chest.y - 11.5f * low + 0.5f * wave(2.0f, 0.70f), 4.5f * low} * on;
    m.pitch += (3.0f * low + 1.2f * wave(2.0f, 0.72f)) * on * kDegToRad;
    m.roll -= 2.6f * wave(1.0f, 0.66f) * on * kDegToRad;
    for (size_t i = 0; i < 2; ++i) m.ear[i] = m.ear[i] + Vec2{0.05f * wave(2.0f, 0.76f), 0.16f * low + 0.05f * wave(2.0f, 0.78f)} * on;
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        m.tail[i].side += (1.0f - 0.75f * (0.5f - 0.5f * std::sin(kTau * (round - 0.10f - 0.30f * s)))) * on;
        m.tail[i].lift += p.tail * (24.0f * s * low + 5.0f * s * std::sin(kTau * (2.0f * round - 0.4f * s))) * on;
        m.tail[i].flow += 0.30f * low * on;
    }
    // Half asleep while walking: heavy lids, and now and then a blink that takes too long.
    const int beat = static_cast<int>(std::floor(clock / 4.6f));
    const float since = clock - 4.6f * static_cast<float>(beat), at = 1.2f + 1.8f * Chance(beat + 570);
    m.face.eyeOpen *= Lerp(1.0f, Lerp(1.0f, 0.80f, low) * (1.0f - Glide(since, at, at + 0.35f, 0.22f, 0.30f)), on);
}

inline Now Walking(const moves::Temper& p, float t) {
    Now all{};
    Walk(all.m, p, kStrides * t, Smoothstep(0.0f, 0.35f, t), 1.0f, t);
    return all;
}

// Running: a heavy gallop. The back feet push, the body stretches out long, the front feet catch all that weight with a
// thump, and the back rounds up while the back feet come under it. Hardly any air under Miko, and the lids stay heavy.
inline constexpr float kLeaps = 1.8f;   // a second
inline void Run(Rest& m, const moves::Temper& p, float round, float on) {
    constexpr float kFloor = 0.37f;
    static constexpr std::array<float, 4> kTouch{0.50f, 0.42f, 0.0f, 0.07f};
    const auto part = [](float x) { return x - std::floor(x); };
    const auto wave = [&](float peak) { return std::cos(kTau * (round - peak)); };
    for (size_t n = 0; n < 4; ++n) {
        const float at = part(round - kTouch[n]), side = n % 2 == 0 ? 1.0f : -1.0f, far = n < 2 ? 35.0f : 34.0f;
        float along = 0.5f - at / kFloor, high = 0.0f, toes = 0.0f;
        if (at >= kFloor) {
            const float u = (at - kFloor) / (1.0f - kFloor);
            along = u * u * (3.0f - 2.0f * u) - 0.5f;
            high = n < 2 ? 10.0f * std::sin(kPi * std::pow(u, 0.65f)) : 7.0f * std::sin(kPi * u);
            toes = 42.0f * std::sin(kPi * u) * (1.0f - u) - 10.0f * std::sin(kPi * u) * u;
        }
        m.tread[n] = m.tread[n] + Vec3{side * (n < 2 ? -2.4f : 2.2f), high, far * along + (n < 2 ? 4.0f : -3.0f)} * on;
        m.point[n] += toes * on;
        m.level[n] = std::max(m.level[n], on);
    }
    const auto hop = [&](float from, float to) { return std::sin(kPi * Clamp((part(round) - from) / (to - from), 0.0f, 1.0f)); };
    m.aloft += (3.4f * hop(0.87f, 1.0f) + 1.6f * hop(0.44f - 0.07f, 0.44f)) * on;   // only while no paw stands
    const float thump = Glide(part(round - 0.44f), 0.10f, 0.13f, 0.10f, 0.24f);
    const float chest = 2.0f * wave(0.28f) - 3.0f * thump - 1.0f, rump = 2.6f * wave(0.80f) - 1.0f;
    m.body = m.body + Vec3{0.7f * wave(0.55f), chest, 1.5f} * on;
    m.hips = m.hips + Vec3{0.0f, rump - 0.6f * chest, 0.0f} * on;
    m.tuck += (0.15f + 0.75f * wave(0.93f)) * on;
    m.head = m.head + Vec3{0.0f, -7.5f - 0.45f * chest - 1.6f * Glide(part(round - 0.50f), 0.10f, 0.13f, 0.10f, 0.26f), 5.5f + 1.2f * wave(0.42f)} * on;
    m.pitch += (1.5f + 4.0f * wave(0.66f)) * on * kDegToRad;
    m.roll += 1.8f * wave(0.55f) * on * kDegToRad;
    for (Vec2& e : m.ear) e = e + Vec2{0.30f + 0.12f * wave(0.36f), 0.14f} * on;
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        m.tail[i].side += (0.55f + 0.25f * wave(0.20f + 0.35f * s)) * on;
        m.tail[i].flow += 0.55f * on;
        m.tail[i].lift += p.tail * (6.0f + 13.0f * std::cos(kTau * (round - 0.85f - 0.40f * s))) * on;
    }
    m.face.eyeOpen *= Lerp(1.0f, 0.92f, on);
}

inline Now Running(const moves::Temper& p, float t) {
    Now all{};
    Run(all.m, p, kLeaps * t, Smoothstep(0.0f, 0.30f, t));
    return all;
}

// A click, t seconds after the button went down: one big paw comes up and drops, and all of Miko drops with it. The paw
// moves at once and is down after a tenth of a second; only what follows is slow. held = how long the button stayed down:
// so long the paw lies there with the weight on it. paw: 1 = left, for a left click, -1 = right, for a right click, 0 = both,
// for the second press of a double click: the whole front end comes up and falls down. much = 0 once a new click took over.
inline void Press(Rest& m, const moves::Temper& p, int paw, float real, float held, float much = 1.0f) {
    if (real <= 0.0f || much <= 0.0f) return;
    const bool both = paw == 0;
    const float slow = both ? 1.25f : 1.0f, t = real / slow, big = both ? 1.45f : 1.0f, lean = static_cast<float>(paw) * much;
    const float let = std::max(0.24f, held / slow), back = Smoothstep(let, let + 0.42f, t);
    const float up = much * Smoothstep(0.0f, 0.05f, t) * (1.0f - Smoothstep(0.06f, 0.10f, t)), lies = Smoothstep(0.055f, 0.10f, t) * (1.0f - back) * much;
    const auto drop = [&](float at, float rise) { return much * Smoothstep(at, at + 0.06f, t) * (1.0f - Smoothstep(at + 0.09f, at + 0.09f + rise, t)); };   // down fast, up slowly, no bounce
    const float thump = drop(0.075f, 0.42f) * big, after = drop(0.125f, 0.46f), home = much * std::sin(kPi * Clamp((t - let) / 0.42f, 0.0f, 1.0f));
    for (size_t n = 0; n < 2; ++n) {
        const float side = n == 0 ? 1.0f : -1.0f;
        if (both || side * static_cast<float>(paw) > 0.0f) m.paw[n] = m.paw[n] + Vec3{-2.0f * side * (up + lies), 13.0f * up + 2.4f * home, 4.0f * up + 9.5f * lies};
    }
    m.body = m.body + Vec3{lean * (1.5f * Smoothstep(0.055f, 0.10f, t) * (1.0f - back) - 1.8f * up), (both ? 5.0f : 0.9f) * up - 4.4f * thump - 0.9f * lies, 2.6f * lies - 0.8f * up};
    m.hips = m.hips + Vec3{-0.8f * lies * lean, 2.6f * thump + 0.8f * lies - (both ? 3.5f : 0.0f) * up, 0.0f};
    m.breath += 1.1f * big * after;   // the belly goes out when the rest of Miko has already stopped
    m.head = m.head + Vec3{-0.6f * lies * lean, 1.0f * up - 3.4f * big * after - 1.0f * lies, 1.4f * lies};
    m.pitch += (1.0f * after - 2.0f * lies - (both ? 6.0f : 3.0f) * up) * kDegToRad;
    m.roll -= 3.0f * lies * lean * kDegToRad;
    m.face.eyeOpen *= 1.0f - (both ? 0.95f : 0.75f) * after;
    for (Vec2& e : m.ear) e = e + Vec2{-0.12f * thump + 0.26f * drop(0.20f, 0.40f), 0.22f * after} * big;
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        m.tail[i].lift += 22.0f * big * p.tail * s * drop(0.10f + 0.07f * s, 0.55f);
    }
}
// Two presses, one soon after the other: the first one is a click like any other, so nothing waits to see whether a second
// one comes. When it does, it takes over.
inline void PressTwice(Rest& m, const moves::Temper& p, float t, float apart, float held) {
    Press(m, p, 1, t, 0.08f, 1.0f - Smoothstep(0.0f, 0.06f, t - apart));
    Press(m, p, 0, t - apart, held);
}
inline Now Clicking(const moves::Temper& p, float t) {   // standing sleepily: a left click, a right click, a double click
    Now all = Idle(p, 3.5f + 0.6f * std::sin(kTau * t / 5.2f));
    const float at = t - 6.0f * std::floor(t / 6.0f);
    Press(all.m, p, 1, at - 0.35f, 0.10f);
    Press(all.m, p, -1, at - 2.15f, 0.10f);
    PressTwice(all.m, p, at - 3.95f, 0.18f, 0.10f);
    return all;
}

// Dragging: Miko pushes the thing along. The forehead is pressed against it and stays there; the chest is down, the rump up,
// the back legs reach far back and shove, one after the other, and at every shove the whole body runs up behind the head.
// go = 1 while the thing moves, 0 while it is only held: then Miko leans on it, paws where they are, and catches its breath.
inline constexpr Vec3 kBrow{0.0f, 31.5f, 39.5f};   // where the middle of the head is while it pushes
inline constexpr float kShoves = 1.3f;             // strides a second; every stride has two shoves
inline void Push(Rest& m, const moves::Temper& p, float round, float on, float go, float clock) {
    if (on <= 0.0f) return;
    constexpr float kFloor = 0.70f;
    static constexpr std::array<float, 4> kTouch{0.25f, 0.75f, 0.0f, 0.5f};
    const auto wave = [&](float times, float peak) { return std::cos(kTau * times * (round - peak)); };
    const float shove = go * (0.5f + 0.5f * wave(2.0f, 0.38f)), breath = (1.0f - go) * (0.5f - 0.5f * std::cos(kTau * clock / 1.5f));
    for (size_t n = 0; n < 4; ++n) {
        const float at = round - kTouch[n] - std::floor(round - kTouch[n]), side = n % 2 == 0 ? 1.0f : -1.0f, far = n < 2 ? 17.0f : 26.0f;
        float along = 0.5f - at / kFloor, high = 0.0f, toes = 0.0f;
        if (at >= kFloor) {
            const float u = (at - kFloor) / (1.0f - kFloor);
            along = u * u * (3.0f - 2.0f * u) - 0.5f;
            high = (n < 2 ? 3.6f : 5.0f) * std::sin(kPi * u) * go;
            toes = 26.0f * std::sin(kPi * u) * (1.0f - u) * go;
        } else if (n >= 2) {
            toes = 20.0f * Smoothstep(0.45f, 1.0f, at / kFloor) * go;   // the last of the shove comes from the toes
        }
        m.tread[n] = m.tread[n] + Vec3{side * (n < 2 ? 0.6f : 1.6f), high, far * along - (n < 2 ? 1.0f : 9.0f)} * on;
        m.point[n] += toes * on;
        m.level[n] = std::max(m.level[n], on);
    }
    const Vec3 chest{2.0f * wave(1.0f, 0.60f), -11.0f - 1.8f * shove + 0.8f * breath, 4.5f + 2.6f * shove}, rump{2.6f * wave(1.0f, 0.35f), 1.6f - 1.6f * shove, 0.5f + 3.6f * shove};
    m.body = m.body + chest * on;
    m.hips = m.hips + (rump - chest * 0.6f) * on;
    m.tuck += (0.30f + 0.55f * shove) * on;
    m.breath += (0.9f * shove + 1.2f * breath) * on;
    m.head = m.head + (kBrow - Vec3{0.0f, 60.5f, 24.5f} - chest + Vec3{0.0f, -0.9f * shove, 0.5f * shove}) * on;
    const float strain = go * shove * std::sin(kTau * 8.0f * clock);
    m.pitch += (25.0f + 5.0f * shove) * on * kDegToRad;
    m.roll += (3.0f * wave(1.0f, 0.62f) + 0.7f * strain) * on * kDegToRad;
    for (Vec2& e : m.ear) e = e + Vec2{0.58f + 0.10f * shove, 0.26f} * on;
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        m.tail[i].side += (0.75f + 0.25f * wave(1.0f, 0.25f + 0.3f * s)) * on;
        m.tail[i].flow += 0.35f * on;
        m.tail[i].lift += p.tail * (8.0f + 26.0f * s + 10.0f * s * shove + 3.0f * s * strain) * on;
    }
    m.face.eyeOpen *= Lerp(1.0f, Lerp(0.85f, 0.45f * (1.0f - Smoothstep(0.10f, 0.55f, shove)), go), on);   // squeezed shut at every shove
}
inline Now Pushing(const moves::Temper& p, float t) {   // the button goes down, the thing is pushed, held for a moment, pushed again
    constexpr float kMoves = 4.0f, kAgain = 6.0f, kSoft = 0.4f;
    const float turn = std::floor(t / kAgain), at = t - kAgain * turn, a = Clamp(at / kSoft, 0.0f, 1.0f), z = Clamp((at - kMoves) / kSoft, 0.0f, 1.0f);
    const float gone = 0.5f * kSoft * a * a + std::max(0.0f, std::min(at, kMoves) - kSoft) + 0.5f * kSoft * (1.0f - (1.0f - z) * (1.0f - z));
    const float on = Smoothstep(0.10f, 0.42f, t);
    Now all{};
    Press(all.m, p, 1, t, 9.0f, 1.0f - on);
    Push(all.m, p, kShoves * (turn * kMoves + gone), on, Smoothstep(0.0f, 1.0f, a) * (1.0f - Smoothstep(0.0f, 1.0f, z)), t);
    return all;
}

// Scrolling: Miko does not get up for that. Standing or sitting, whatever it was doing, it scrolls along with one lazy paw
// and lets the rest of itself hang. turn = strokes so far: it grows while the page is scrolled down, and the paw pulls down;
// it shrinks while the page is scrolled up, and the same way is gone backwards.
inline void Scroll(Rest& m, const moves::Temper& p, float turn, float on) {
    if (on <= 0.0f) return;
    constexpr float kPull = 0.60f;   // the share of a stroke in which the paw lies on the page
    const float stands = 1.0f - Clamp(m.down, 0.0f, 1.0f);   // then the paw has to come out from under the head
    const float q = turn - std::floor(turn), low = Lerp(11.0f, 5.0f, stands), top = Lerp(27.0f, 23.0f, stands);
    float high = 0.0f, ahead = 0.0f, toes = 0.0f;
    if (q < kPull) {
        const float u = Smoothstep(0.0f, 1.0f, q / kPull);
        high = Lerp(top, low, u);
        ahead = Lerp(15.5f, 13.5f, u) + 2.0f * std::sin(kPi * u);
        toes = Lerp(-88.0f, -40.0f, u);
    } else {
        const float u = Smoothstep(0.0f, 1.0f, (q - kPull) / (1.0f - kPull));
        high = Lerp(low, top, u);
        ahead = Lerp(13.5f, 15.5f, u) - 7.0f * std::sin(kPi * u);
        toes = Lerp(-40.0f, -88.0f, u) + 42.0f * std::sin(kPi * u);   // the paw goes limp on its way back
    }
    const float down = (top - high) / (top - low), late = 0.5f - 0.5f * std::cos(kTau * (turn - 0.12f));   // the head follows the paw, a little
    m.paw[0] = m.paw[0] + Vec3{Lerp(0.5f, 3.5f, stands), high, ahead + 10.5f * stands} * on;
    m.point[0] += toes * on;
    m.straight = std::max(m.straight, 0.95f * stands * on);
    m.body = m.body + Vec3{-2.2f, -1.4f - 0.7f * down, 0.6f * down - 1.5f * stands} * on;   // the weight is on the other side
    m.head = m.head + Vec3{-1.2f - 1.5f * stands, -1.6f - 1.0f * late + 3.0f * stands, 0.6f - 2.5f * stands} * on;
    m.roll += (6.5f - 1.2f * late) * on * kDegToRad;
    m.yaw += 5.0f * on * kDegToRad;
    m.pitch += (1.5f + 3.0f * late) * on * kDegToRad;
    for (Vec2& e : m.ear) e = e + Vec2{0.06f, 0.16f + 0.05f * late} * on;
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        m.tail[i].lift += p.tail * 9.0f * s * (0.5f - 0.5f * std::cos(kTau * (turn - 0.3f * s))) * on;
        m.tail[i].hook += 0.35f * Smoothstep(0.5f, 1.0f, s) * late * on * m.down;
    }
    m.face.eyeOpen = Lerp(m.face.eyeOpen, 0.72f - 0.14f * late, on);   // awake enough to read along, barely
}
inline Now Scrolling(const moves::Temper& p, float t) {   // first standing, then it has sat down and goes on like that
    constexpr float kSits = 4.9f, kAgain = 6.6f;
    const float sat = std::max(0.0f, t - 7.9f), at = sat - kAgain * std::floor(sat / kAgain);
    Now all = Idle(p, t < kSits ? 3.0f + 0.2f * t : std::min(3.0f + 0.2f * kSits + (t - kSits), 6.65f));
    float turn = 0.0f, on = 0.0f;
    const auto wheel = [&](float now, float from, float to, float strokes) {
        turn += strokes * Clamp((now - from) / (to - from), 0.0f, 1.0f);
        on = std::max(on, Glide(now, from, to, 0.16f, 0.45f));
    };
    wheel(t, 0.3f, 2.4f, 3.0f);
    wheel(t, 2.9f, 4.3f, -2.0f);
    if (t > 7.9f) {
        wheel(at, 0.2f, 3.0f, 4.0f);
        wheel(at, 3.6f, 5.7f, -3.0f);
    }
    Scroll(all.m, p, turn, on);
    return all;
}

// Waiting: Miko makes biscuits, as lazily as that can be done. It hangs over its paws, slumped, and lets its weight fall
// from one to the other. Every press takes longer than the one before, until Miko nearly
// falls asleep with one paw still in the air. Then it remembers, and starts again.
inline constexpr float kDough = 7.6f;   // seconds from one start to the next, three pairs of presses
inline void Knead(Rest& m, const moves::Temper& p, float t, float on) {
    const float turn = std::floor(t / kDough), u = t / kDough - turn, slow = 1.0f - u;
    const float round = 0.25f + 3.0f * (turn + 1.0f - std::pow(slow, 1.45f));
    const float again = turn > 0.0f ? 1.0f - Smoothstep(0.0f, 0.075f, u) : 0.0f, sleepy = Smoothstep(0.42f, 0.93f, u) + again;
    const float looks = Glide(u, 0.045f, 0.12f, 0.035f, 0.10f);   // "yes, yes, I am at it"
    // A paw goes slowly straight up, hangs there, and drops straight down, flat, with the weight on it. Never forward and
    // back: that is digging.
    float thump = 0.0f, after = 0.0f;
    for (size_t n = 0; n < 2; ++n) {
        const float side = n == 0 ? 1.0f : -1.0f, x = round - 0.25f - 0.5f * static_cast<float>(n), at = x - std::floor(x), since = x - 0.70f - std::floor(x - 0.70f);
        const float up = Smoothstep(0.20f, 0.50f, at) * (1.0f - Smoothstep(0.62f, 0.72f, at)) * (1.0f - 0.25f * sleepy);
        m.paw[n] = m.paw[n] + Vec3{side * 1.6f, 14.0f * up, 5.5f} * on;
        m.point[n] -= 38.0f * Smoothstep(1.0f, 9.0f, 14.0f * up) * on;   // held flat
        thump += Smoothstep(-0.02f, 0.03f, since) * (1.0f - Smoothstep(0.05f, 0.30f, since));
        after += Smoothstep(0.02f, 0.09f, since) * (1.0f - Smoothstep(0.11f, 0.38f, since));
    }
    m.straight = std::max(m.straight, 0.8f * on * (1.0f - Clamp(m.down, 0.0f, 1.0f)));
    const float over = std::cos(kTau * (round - 0.25f)), late = std::cos(kTau * (round - 0.33f));   // the head rolls after the body
    m.body = m.body + Vec3{4.4f * over, -4.4f - 3.6f * thump - 1.6f * sleepy, 4.6f} * on;
    m.hips = m.hips + Vec3{-0.8f * over, 0.0f, 0.0f} * on;
    m.breath += (0.4f + 0.9f * after) * on;   // all belly
    m.head = m.head + Vec3{0.8f * late, -3.8f - 2.2f * after - 4.0f * sleepy + 2.0f * looks, 2.2f + 1.0f * sleepy} * on;
    m.roll -= (9.0f * late + 3.0f * sleepy) * on * kDegToRad;
    m.pitch += (-6.0f + 3.0f * after + 8.0f * sleepy - 3.0f * looks) * on * kDegToRad;
    for (size_t i = 0; i < 2; ++i) m.ear[i] = m.ear[i] + Vec2{0.12f + 0.10f * sleepy - 0.10f * looks, 0.30f + 0.10f * sleepy - 0.16f * looks} * on;
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].hook += 0.35f * p.tail * Glide(u, 0.30f, 0.36f, 0.10f, 0.14f) * on * m.down;
    m.face.eyeOpen = Lerp(m.face.eyeOpen, 0.46f * looks, on);
}
inline Now Waiting(const moves::Temper& p, float t) {
    Now all = Idle(p, 3.5f + 0.6f * std::sin(kTau * t / 5.2f));
    SinkDown(all.m, 1.5f * t);
    Knead(all.m, p, t, Smoothstep(0.0f, 0.45f, t));
    return all;
}

// The mouse was shaken, t seconds ago. That half wakes Miko up: a look, a long stretch, a huge yawn, and it is as sleepy
// as before. Nothing slides and nothing grows: the front paws step out one after the other, the weight goes back, the chest
// sinks between the arms while the rump rises, and the tail comes after. The yawn begins while Miko is still getting up.
inline constexpr float kShakenSeconds = 5.0f;
inline void Shaken(Rest& m, float t) {
    if (t <= 0.0f || t >= kShakenSeconds) return;
    const auto span = [&](float in0, float in1, float out0, float out1) { return Smoothstep(in0, in1, t) * (1.0f - Smoothstep(out0, out1, t)); };
    m.firm = span(0.0f, 0.3f, 4.6f, 5.0f);

    // Woken up: a wobble, and one look.
    const float look = Glide(t, 0.10f, 0.42f, 0.10f, 0.30f), wobble = std::exp(-5.0f * t) * std::sin(kTau * 3.2f * t);
    m.face.eyeOpen = Lerp(m.face.eyeOpen, 1.15f, look) * (1.0f - span(0.48f, 0.80f, 4.48f, 4.95f));
    m.glad = span(0.20f, 0.45f, 4.58f, 4.86f);   // before they shut and until they are open again, so that the lid never turns over
    m.head = m.head + Vec3{1.6f * wobble, 3.0f * look, 0.0f};
    m.pitch -= 9.0f * look * kDegToRad;
    m.roll += 9.0f * wobble * kDegToRad;
    m.body.x += 2.4f * wobble;
    for (Vec2& e : m.ear) e = e + Vec2{-0.10f, -0.08f} * look;

    // The stretch.
    const auto step = [&](size_t n, float out, float home, float far) {
        const float there = Clamp((t - out) / 0.38f, 0.0f, 1.0f), back = Clamp((t - home) / 0.36f, 0.0f, 1.0f);
        m.tread[n] = m.tread[n] + Vec3{0.0f, 4.2f * (std::sin(kPi * there) + std::sin(kPi * back)), far * (Smoothstep(0.0f, 1.0f, there) - Smoothstep(0.0f, 1.0f, back))};
        m.point[n] += 16.0f * (std::sin(kPi * there) + std::sin(kPi * back));
    };
    step(0, 0.60f, 3.06f, 8.5f);
    step(1, 0.88f, 2.76f, 10.0f);
    const float rump = span(0.60f, 1.50f, 2.42f, 3.20f), chest = span(0.50f, 1.50f, 2.70f, 3.62f), deep = span(1.50f, 2.20f, 2.35f, 2.80f);
    const float shiver = span(1.75f, 1.95f, 2.25f, 2.45f) * std::sin(kTau * 7.5f * t);
    const Vec3 front{0.0f, -13.5f * chest - 1.5f * deep + 0.22f * shiver, -7.5f * rump - 1.2f * deep}, end{0.0f, 3.2f * rump + 0.8f * deep, -6.5f * rump - 0.8f * deep};
    m.body = m.body + front;
    m.hips = m.hips + end - front * 0.6f;
    m.tuck -= 0.40f * chest;
    m.head = m.head + Vec3{0.0f, -6.0f * chest, 3.5f * chest};
    m.pitch -= (13.0f * chest + 0.5f * shiver) * kDegToRad;
    for (Vec2& e : m.ear) e = e + Vec2{0.18f, 0.26f} * chest;
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i), late = 0.26f * s;
        m.tail[i].tall += 1.05f * span(0.70f + late, 1.55f + late, 2.75f + late, 3.55f + late);
        m.tail[i].lift += (88.0f * s * s + 2.0f * shiver * s) * span(1.05f, 1.95f, 2.40f, 3.05f);   // it uncurls before it comes down
    }

    // The yawn: a deep breath, and the head goes back.
    const float yawn = span(2.95f, 3.62f, 4.12f, 4.50f), breath = span(2.70f, 3.70f, 4.05f, 4.90f);
    m.yawn = yawn;
    m.breath += 1.5f * breath;
    m.body = m.body + Vec3{0.0f, -1.9f, -1.0f} * breath;   // the breath makes the chest rounder, not the legs longer
    m.head = m.head + Vec3{0.0f, 2.0f, -0.8f} * yawn + Vec3{0.0f, 2.2f, 0.0f} * breath;
    m.pitch -= 20.0f * yawn * kDegToRad;
    m.roll += 7.0f * yawn * kDegToRad;
    for (Vec2& e : m.ear) e = e + Vec2{0.24f, 0.32f} * yawn;
}
inline float ShadeWhile(float t) { return 1.0f - Smoothstep(0.55f, 1.05f, t) * (1.0f - Smoothstep(2.95f, 3.50f, t)); }   // the chest is out of sight then
inline Now Shaking(const moves::Temper& p, float t) {
    Now all = Idle(p, 3.5f + 0.6f * std::sin(kTau * t / 5.2f));
    const float again = kShakenSeconds + 1.6f;
    const float at = t - again * std::floor(t / again) - 0.5f;
    Shaken(all.m, at);
    all.shade = ShadeWhile(at);
    return all;
}

// The mouse moves, t seconds ago, after Miko had rested for so long. The head is up at once, all four feet a third of a
// second later, as in the film of the sleeping cat that is woken. The more asleep it was, the bigger the fright: "I was not
// asleep." fright, if asked for: how much of it is left; lands: when all feet are on the floor again and it can walk.
inline Now Rouse(const moves::Temper& p, float rested, float t, int luck = 0, float* fear = nullptr, float* lands = nullptr) {
    Now all = Idle(p, rested, luck);
    all.pop = t;   // a dream bursts like a soap bubble
    Rest& m = all.m;
    Curl& k = all.curl;
    const auto left = [&](float from, float to) { const float u = 1.0f - Clamp((t - from) / (to - from), 0.0f, 1.0f); return u * u * u; };   // quick at once, soft at the end
    const float head = left(0.0f, 0.26f), front = left(0.02f, 0.34f), back = left(0.05f, 0.42f), tail = left(0.06f, 0.80f);
    const float deep = std::max(k.front, Clamp(1.0f - m.face.eyeOpen, 0.0f, 1.0f) * m.down), fright = deep * (1.0f - Smoothstep(0.9f, 2.3f, t));
    k.head *= head;
    k.front *= front;
    k.paw = {k.paw[0] * front, k.paw[1] * front};
    k.back *= back;
    k.tail *= tail;
    k.breath *= head;
    k.tip *= head;
    m.down *= back;
    m.headDown *= head;
    for (size_t n = 0; n < 4; ++n) {
        m.foot[n] *= n < 2 ? front : back;
        m.step[n] *= n < 2 ? front : back;
    }
    m.breath *= head;
    m.body = m.body * back;
    m.head = m.head * head;
    m.yaw *= head;
    m.pitch *= head;
    m.roll *= head;
    for (Vec2& e : m.ear) e = e * head;
    for (TailBit& b : m.tail) {
        b.side *= tail;
        b.lift *= tail;
        b.hook *= tail;
        b.down *= tail;
    }
    m.face.eyeOpen = Lerp(1.0f, m.face.eyeOpen, left(0.0f, 0.16f)) * (1.0f + 0.45f * fright * Smoothstep(0.02f, 0.16f, t));
    // A little jump on the spot, all four feet at once, and a soft landing.
    const float land = deep * Glide(t, 0.40f, 0.44f, 0.07f, 0.26f);
    m.aloft += 8.5f * deep * std::sin(kPi * Clamp((t - 0.05f) / 0.34f, 0.0f, 1.0f));
    m.body.y -= 3.4f * land;
    m.head.y -= 2.4f * land;
    m.pitch -= 5.0f * fright * Smoothstep(0.05f, 0.25f, t) * kDegToRad;
    for (Vec2& e : m.ear) e = e + Vec2{-0.10f, -0.08f} * fright;
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].tall += 0.85f * fright * Smoothstep(0.10f + 0.12f * AlongTail(i), 0.42f + 0.12f * AlongTail(i), t);
    if (fear) *fear = fright;
    if (lands) *lands = 0.30f * deep;
    return all;
}
inline Now WakeUp(const moves::Temper& p, float rested, float t, int luck = 0) {   // and it is already walking when it lands
    float fright = 0.0f, set = 0.0f;
    Now all = Rouse(p, rested, t, luck, &fright, &set);
    const float going = std::max(0.0f, t - set);
    Walk(all.m, p, kStrides * going, Smoothstep(0.0f, 0.35f, going), 1.0f - fright, t + 2.0f);
    return all;
}

inline Stance Paint(uint32_t* pixels, int w, int h, const Animal& a, const Now& now, float yaw, const RenderOpts& o) {
    const FourLeg c = animal::Shown(a, yaw);
    const Stance seat = Seat(c, now.m);
    Stance st = void_eater::StanceOf(c, now.m, &seat);
    Curled(c, now.curl, st);
    st.tucked = std::max(st.tucked, 1.0f - now.shade);
    animal::Draw(pixels, w, h, a, c, st, now.m.face.eyeOpen, yaw, o);
    return st;
}

// What does somebody dream of who only wants to sleep? Of sleeping. A small cloud over the head of the sleeping Miko, two
// dots leading up to it, and in it Miko, asleep. Same style as everything: flat, one line round it, a white edge.
inline void Dream(uint32_t* pixels, int w, int h, const Animal& a, const moves::Temper& p, const Stance& st, float age, float pop, float yaw, const RenderOpts& o) {
    constexpr float kBursts = 0.14f;
    if (age < 0.0f || age > kDreamSeconds || pop >= kBursts) return;
    const float burst = Clamp(pop / kBursts, 0.0f, 1.0f), z = a.body.size, scale = o.scale * z, side = std::sin(yaw) <= 0.0f ? 1.0f : -1.0f;
    const auto grown = [&](float at, float gone) { return Clamp(Spring(age - at, 0.62f), 0.0f, 1.15f) * (1.0f - Smoothstep(gone, gone + 0.30f, age)) * (1.0f + 0.16f * burst); };
    const float all = grown(0.75f, 8.65f), one = grown(0.05f, 9.05f), two = grown(0.38f, 8.90f);
    const Vec3 head = st.head * (1.0f / z);
    const float hu = head.x * std::cos(yaw) + head.z * std::sin(yaw), hv = (head.z * std::cos(yaw) - head.x * std::sin(yaw)) * kSinE - head.y * kCosE, bob = 1.1f * std::sin(kTau * age / 4.6f);
    struct Round { float x, y, r; };
    std::array<Round, 14> cloud{};
    const float cu = hu + side * 33.0f, cv = hv - 70.0f + bob;
    for (size_t i = 0; i < 9; ++i) {
        const float turn = kTau * static_cast<float>(i) / 9.0f + 0.2f;
        cloud[i] = {cu + 28.0f * std::cos(turn) * all, cv + 17.0f * std::sin(turn) * all, (11.5f + 2.2f * Chance(static_cast<int>(i) + 640) + 0.5f * std::sin(kTau * (age / 5.0f + 0.31f * static_cast<float>(i)))) * all};
    }
    for (size_t i = 0; i < 3; ++i) cloud[9 + i] = {cu + 13.0f * (static_cast<float>(i) - 1.0f) * all, cv, 20.0f * all};
    cloud[12] = {hu + side * 7.5f, hv - 30.0f + 0.4f * bob, 2.3f * one};
    cloud[13] = {hu + side * 13.5f, hv - 38.0f + 0.7f * bob, 3.5f * two};
    const float half = 46.0f * 1.2f, inv = 1.0f / scale;
    const int x0 = std::max(0, static_cast<int>(o.originX + (std::min(cu, hu) - half) * scale)), x1 = std::min(w, static_cast<int>(o.originX + (std::max(cu, hu) + half) * scale) + 1);
    const int y0 = std::max(0, static_cast<int>(o.originY + (cv - half) * scale)), y1 = std::min(h, static_cast<int>(o.originY + hv * scale) + 1);
    if (x1 <= x0 || y1 <= y0) return;
    // The Miko in it, on a sheet of its own.
    const int tw = x1 - x0, th = y1 - y0;
    static thread_local std::vector<uint32_t> sheet;
    sheet.assign(static_cast<size_t>(tw) * static_cast<size_t>(th), 0u);
    constexpr float kSmall = 0.53f;
    if (all > 0.15f) {
        RenderOpts small = o;
        small.scale = o.scale * kSmall * all;
        small.originX = o.originX + (cu - 8.0f * kSmall * all) * scale - static_cast<float>(x0);
        small.originY = o.originY + (cv + 19.0f * kSmall * all) * scale - static_cast<float>(y0);
        Now asleep = Idle(p, GivesUp() + 7.0f + 0.8f * age);
        asleep.dream = -1.0f;
        Paint(sheet.data(), tw, th, a, asleep, -0.87f, small);
    }
    const Rgb line = a.look.outline;
    for (int y = y0; y < y1; ++y) for (int x = x0; x < x1; ++x) {
        const float u = (static_cast<float>(x) + 0.5f - o.originX) * inv, v = (static_cast<float>(y) + 0.5f - o.originY) * inv;
        float d = 1e6f;
        for (const Round& c : cloud) if (c.r > 0.05f) d = std::min(d, std::sqrt((u - c.x) * (u - c.x) + (v - c.y) * (v - c.y)) - c.r);
        if (d > 5.0f) continue;
        uint32_t& to = pixels[static_cast<size_t>(y) * static_cast<size_t>(w) + static_cast<size_t>(x)];
        const auto put = [&](float in, uint8_t r, uint8_t g, uint8_t b) { BlendPremul(to, r, g, b, (1.0f - burst) * Clamp(0.5f - in * scale, 0.0f, 1.0f)); };
        put(d - 3.7f, 255, 255, 255);
        put(d - 1.4f, line.r, line.g, line.b);
        put(d, 211, 227, 241);
        const uint32_t from = sheet[static_cast<size_t>(y - y0) * static_cast<size_t>(tw) + static_cast<size_t>(x - x0)];
        const float in = (1.0f - burst) * Clamp(0.5f - (d + 0.8f) * scale, 0.0f, 1.0f), alpha = static_cast<float>(from >> 24) / 255.0f;
        if (alpha * in <= 0.0f) continue;
        const auto part = [&](int shift) { return static_cast<uint8_t>(std::min(255.0f, static_cast<float>((from >> shift) & 255u) / alpha + 0.5f)); };
        BlendPremul(to, part(16), part(8), part(0), alpha * in);
    }
}

inline void Render(uint32_t* pixels, int w, int h, const Animal& a, const moves::Temper& p, const Now& now, float yaw, const RenderOpts& o) {
    const Stance st = Paint(pixels, w, h, a, now, yaw, o);
    Dream(pixels, w, h, a, p, st, now.dream, now.pop, yaw, o);
}

// Miko's face for the tray: straight to us, sitting.
inline void Icon(uint32_t* pixels, int size, const Animal& a, const moves::Temper& p) {
    Now now{};
    now.m.down = now.m.headDown = 1.0f;
    now.m.foot = {1.0f, 1.0f, 1.0f, 1.0f};
    for (TailBit& b : now.m.tail) b.down = 1.0f;
    RenderOpts o{};
    o.drawShadow = false;
    o.scale = 0.0165f * static_cast<float>(size);
    o.originX = 0.50f * static_cast<float>(size);
    o.originY = 1.46f * static_cast<float>(size);
    Render(pixels, size, size, a, p, now, 0.0f, o);
}

}  // namespace miko
}  // namespace creature
}  // namespace cat
