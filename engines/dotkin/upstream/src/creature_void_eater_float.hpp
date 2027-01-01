#pragma once

// VOID EATER while you scroll. The page moves under him, so he stops bothering with the floor: he goes weightless, his
// paws hang loose, his tail drifts as if under water, and he tips the way the page goes. When you stop he sinks down
// slowly and lands one paw after the other. He stays where the pointer is.

#include "creature_void_eater_drag.hpp"

namespace cat {
namespace creature {
namespace void_eater {

// A turn of the wheel: when, and how many notches. Up is above 0, down below. A touchpad sends many small ones.
struct Scroll { float at, by; };

inline constexpr float kAloftFor = 1.40f;   // seconds after the last scroll until he stands again, at most

// What the scrolling does to him. Every turn of the wheel starts gently and fades away by itself, so whatever comes
// next, nothing jumps.
struct Aloft {
    float lift = 0.0f;    // 0 = on the floor, 1 = he floats
    float tip = 0.0f;     // -1 = leaning back, the page goes up, 1 = tipped forward, it goes down
    float speed = 0.0f;   // 0 to 1
};
// More and more scrolling adds less and less: never past -1 or 1.
inline float Soften(float x) { return 1.0f - 2.0f / (1.0f + std::exp(2.0f * Clamp(x, -20.0f, 20.0f))); }
inline Aloft AloftAt(const Scroll* scrolls, int count, float t) {
    float floor = 1.0f, way = 0.0f, much = 0.0f;
    for (int i = 0; i < count; ++i) {
        const float u = t - scrolls[i].at, by = std::abs(scrolls[i].by);
        if (u <= 0.0f || u >= kAloftFor) continue;
        floor *= 1.0f - (1.0f - std::exp(-1.7f * by)) * Smoothstep(0.0f, 0.20f, u) * (1.0f - Smoothstep(0.34f, kAloftFor, u));
        const float push = Smoothstep(0.0f, 0.17f, u) * std::exp(-std::max(0.0f, u - 0.10f) / 0.36f) * (1.0f - Smoothstep(0.9f, kAloftFor, u));
        way -= scrolls[i].by * push;
        much += by * push;
    }
    return {1.0f - floor, Soften(0.75f * way), Soften(0.28f * much)};
}

// Adds the floating to whatever he is doing on his feet. The scrolls are in order, oldest first. yaw = how he is turned to us.
// Call it last.
inline void Float(Rest& m, const Scroll* scrolls, int count, float t, float yaw) {
    const Aloft now = AloftAt(scrolls, count, t), late = AloftAt(scrolls, count, t - 0.16f);
    if (now.lift <= 0.0f && late.lift <= 0.0f && AloftAt(scrolls, count, t - 0.34f).lift <= 0.0f) return;   // the tip of his tail is the last
    const auto drift = [&](float seconds, float at) { return std::sin(kTau * (t / seconds + at)); };
    const float w = now.lift, high = w * (13.0f + 9.0f * now.speed + 1.6f * drift(2.7f, 0.0f));

    // His body. It turns the way the page goes, chin up all the same.
    Bearing b;
    b.chest = {1.1f * drift(3.7f, 0.1f), 1.0f - 4.6f * now.tip, 2.0f};
    b.rump = {1.1f * drift(3.7f, -0.05f), 1.0f + 4.2f * now.tip, -2.2f};
    b.head = {-0.5f * b.chest.x, 1.6f + 2.2f * now.tip, -0.4f + 1.6f * now.tip};
    b.pitch = -8.0f + 9.0f * now.tip + 1.5f * drift(3.1f, 0.4f);
    b.roll = 2.6f * drift(4.3f, 0.2f);
    b.open = 0.55f;
    b.tuck = 0.35f;   // his back is round and easy, his belly up from his legs
    b.ear = {0.07f + 0.12f * now.speed, 0.06f};
    Carry(m, b, w);
    m.aloft += high;
    m.face.eyeLookX *= 1.0f - w;
    m.face.eyeLookY = Lerp(m.face.eyeLookY, -0.45f * now.tip, w);

    // His paws. Each has its own slack, so they leave the floor and find it again one after the other. In the air one
    // front leg reaches ahead and one back leg trails far behind him, the other two hang down loosely. All black, he
    // shows only by his outline: so it is the far front leg that reaches and the near back leg that trails, and each
    // of the four has air around it.
    constexpr std::array<float, 4> kSlack{0.6f, 3.4f, 4.6f, 2.0f};
    const float facing = 2.0f * Smoothstep(-0.30f, 0.30f, -std::sin(yaw)) - 1.0f;   // 1 = he looks to our left, -1 = to our right
    const float under = Lerp(-3.5f, 5.0f, Smoothstep(0.50f, 0.88f, std::abs(std::sin(yaw))));   // the more he faces us, the further back a leg has to hang to be seen past the front ones
    for (size_t n = 0; n < 4; ++n) {
        const float side = n % 2 == 0 ? 1.0f : -1.0f, own = 0.27f * static_cast<float>(n), x = high - kSlack[n];
        const float over = x <= -1.5f ? 0.0f : (x >= 1.5f ? x : (x + 1.5f) * (x + 1.5f) / 6.0f);   // how high the paw is
        const float air = Smoothstep(0.0f, 7.0f, over), far = 0.5f + 0.5f * facing * (n < 2 ? -side : side);   // 1 = the leg that goes far out
        const Vec3 loose = n < 2 ? Lerp(Vec3{-0.4f, -1.0f, -3.5f}, Vec3{-1.2f, 3.8f, 14.5f}, far) : Lerp(Vec3{0.0f, -4.6f, under}, Vec3{-0.8f, 2.8f, -14.5f}, far);
        const Vec3 sway{0.8f * drift(3.3f, own), 1.1f * drift(3.6f, own + 0.3f), 1.7f * drift(2.9f, own + 0.1f) - 2.0f * now.tip};
        const Vec3 hang = loose + sway + (n < 2 ? b.chest : b.rump) * Lerp(0.55f, 0.85f, far) + Vec3{0.0f, kSlack[n], 0.0f};
        m.tread[n] = m.tread[n] * (1.0f - w) + Vec3{(side * (loose.x + sway.x) + (n < 2 ? b.chest.x : b.rump.x)) * air, over - high + hang.y * air, hang.z * air};
        m.level[n] = Lerp(m.level[n], 1.0f, air);
        m.point[n] += ((n < 2 ? Lerp(52.0f, 30.0f, far) : Lerp(40.0f, 66.0f, far)) + 8.0f * drift(2.9f, own - 0.1f)) * air;
    }
    // The floor catches him: he gives a little, after he has come down.
    const float landing = 5.0f * std::max(0.0f, late.lift - now.lift) * (1.0f - Smoothstep(0.04f, 0.42f, now.lift));
    m.body.y -= landing;
    m.head.y -= 0.5f * landing;

    // His tail drifts, one long slow wave from the root to the tip, and is the last to notice that he stands again.
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        const Aloft then = AloftAt(scrolls, count, t - 0.34f * s);
        TailBit f{};
        f.side = (0.30f + 0.75f * s) * std::sin(kTau * (t / 3.0f - 0.55f * s));
        f.lift = 24.0f * s * std::sin(kTau * (t / 2.6f - 0.75f * s)) + 6.0f * then.tip * s;
        f.hook = 0.15f;
        f.tall = 1.0f - 0.7f * s - 0.30f * then.speed * s;                                         // up from his back first, so it shows where he ends
        f.flow = (0.75f + 0.20f * then.speed) * Smoothstep(0.30f - 0.12f * then.speed, 0.95f - 0.25f * then.speed, s);   // and only then streaming behind him
        m.tail[i] = Mix(m.tail[i], f, then.lift);
    }
}

// For looking at him: 0 = one turn of the wheel down, then one up; 1 = scrolling down through a long page and back up.
inline constexpr std::array<float, 2> kFloatAll{7.0f, 9.0f};
inline constexpr std::array<Scroll, 2> kTwoTurns{{{1.0f, -1.0f}, {4.0f, 1.0f}}};
inline std::array<Scroll, 28> LongPage() {
    std::array<Scroll, 28> s{};
    for (size_t i = 0; i < 14; ++i) s[i] = {1.0f + 0.13f * static_cast<float>(i), -1.0f};
    for (size_t i = 14; i < 28; ++i) s[i] = {4.6f + 0.10f * static_cast<float>(i - 14), 1.0f};
    return s;
}
inline Rest Floats(int which, float t, float yaw) {
    static const std::array<Scroll, 28> page = LongPage();
    const float all = kFloatAll[static_cast<size_t>(which)], at = t - std::floor(t / all) * all;
    Rest m{};
    Alive(m, t);
    if (which == 0) Float(m, kTwoTurns.data(), 2, at, yaw); else Float(m, page.data(), 28, at, yaw);
    return m;
}

// The page he floats over is your own. These lines of text only stand in for it while looking at him.
inline float Scrolled(const Scroll* scrolls, int count, float t) {
    float way = 0.0f;
    for (int i = 0; i < count; ++i) way += 46.0f * scrolls[i].by * Smoothstep(0.0f, 0.22f, t - scrolls[i].at);
    return way;
}
inline void DrawPage(uint32_t* pixels, int w, int h, const RenderOpts& o, float way) {
    constexpr float kRow = 13.0f;
    const float inv = 1.0f / std::max(o.scale, 1e-4f);
    for (int y = 0; y < h; ++y) {
        const float v = (static_cast<float>(y) + 0.5f - o.originY) * inv - way, row = std::floor(v / kRow), in = std::abs(v - (row + 0.5f) * kRow);
        const int n = static_cast<int>(row);
        const float part = (static_cast<float>(y) + 0.5f) / static_cast<float>(h), high = Smoothstep(0.02f, 0.20f, part) * (1.0f - Smoothstep(0.80f, 0.98f, part));
        const float line = Clamp(0.5f - (in - 2.1f) * o.scale, 0.0f, 1.0f) * high;
        if (line <= 0.0f || ((n % 7) + 7) % 7 == 0) continue;   // a gap between two paragraphs
        const float end = ((n % 7) + 7) % 7 == 6 ? 0.45f : 0.78f + 0.20f * Chance(n + 700);
        for (int x = 0; x < w; ++x) {
            const float across = (static_cast<float>(x) + 0.5f) / static_cast<float>(w);
            BlendPremul(pixels[y * w + x], 152, 186, 226, 0.42f * line * Smoothstep(0.02f, 0.10f, across) * (1.0f - Smoothstep(end - 0.02f, end, across)));
        }
    }
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
