#pragma once

// VOID EATER while you drag something. It begins with the click he already answers: his paw is down on the thing before
// it moves. The paw simply stays there, as a stone lion keeps its paw on the world, and he walks on with the other three
// legs, chin up, the thing gliding along under it. Let go, and he takes the paw back as slowly as after any click.

#include "creature_void_eater_feast.hpp"

namespace cat {
namespace creature {
namespace void_eater {

// One drag, in seconds after the button went down: when it starts to move, when it stops, when the button comes up.
struct Haul {
    float go = 0.45f, stop = 1e9f, letGo = 1e9f;
    float pace = kMajestic;   // rounds of steps a second

    Trip Walked() const { return {stop - go, pace}; }
};

inline Rest Drag(const Haul& haul, float t, float clock) {
    const Trip trip = haul.Walked();
    const float speed = trip.Speed(t - haul.go), still = 1.0f - speed;
    Rest m = Walk(trip, t - haul.go, clock);
    const float moving = Smoothstep(0.0f, 0.15f, t - haul.go);   // nobody knows beforehand that it will move: until then his feet stand still
    for (size_t n = 0; n < 4; ++n) {
        m.tread[n] = m.tread[n] * moving;
        m.level[n] *= moving;
        m.point[n] *= moving;
    }
    FrontPaws paws;
    paws.Click({0.0f, 1});
    paws.Hold(0, haul.letGo);
    if (t <= 0.0f) return m;
    const float home = paws.Home(0);

    // The paw on the thing. It goes where he goes; only the other three make steps.
    const PawNow k = paws.Paw(0, t);
    const float freed = Smoothstep(0.12f, 0.92f, (t - (home - (kOnePaw.home - kOnePaw.letGo))) / (kOnePaw.home - kOnePaw.letGo));
    const float grip = Smoothstep(0.0f, 0.05f, t) * (1.0f - freed);
    m.tread[0] = m.tread[0] * (1.0f - grip) + k.at;
    m.level[0] *= 1.0f - grip;
    m.point[0] = m.point[0] * (1.0f - grip) + k.point;
    // The other front paw walks a little wider and further ahead, past the leg that stays out and under his chest. Like
    // every print this is settled before the paw lands, so it never slides, whenever you let go.
    const float step = trip.Round(t - haul.go) - kLands[1], round = std::floor(step), air = Clamp((step - round - kPlanted[1]) / (1.0f - kPlanted[1]), 0.0f, 1.0f);
    const auto aside = [&](float k) {
        const float middle = trip.When(k + kLands[1] + 0.5f * kPlanted[1]);
        return middle + haul.go < haul.letGo ? trip.Speed(middle) : 0.0f;
    };
    m.tread[1] = m.tread[1] + Vec3{-1.8f, 0.0f, 3.0f} * (moving * Lerp(aside(round), aside(round + 1.0f), Smoothstep(0.0f, 1.0f, air)));

    // Standing he is exactly as after a click. Walking, the roll of his steps goes through that.
    const Poise p = paws.Body(t);
    const float w = p.weight, calm = 1.0f - w * still;
    m.breath *= 1.0f - 0.6f * w * still;
    m.body = m.body * calm + p.body.chest * w;
    m.hips = m.hips * calm + (p.body.rump - p.body.chest * 0.6f) * w;
    m.head = m.head * calm + p.body.head * (w * Lerp(0.5f, 1.0f, still));
    m.pitch = m.pitch * calm + (p.body.pitch * still + 1.5f * speed) * w * kDegToRad;
    m.roll = m.roll * calm + p.body.roll * w * kDegToRad;
    m.tuck = m.tuck * calm + p.body.tuck * w;
    m.face.eyeOpen *= Lerp(1.0f, p.body.open, w * still);
    for (Vec2& e : m.ear) e = e + p.body.ear * w;
    m.yaw += p.turn * w * kDegToRad;
    m.face.eyeLookX *= 1.0f - w;
    m.face.eyeLookY = Lerp(m.face.eyeLookY, Lerp(-0.55f, -0.25f, speed), w);

    // His tail: up like a banner, away from the paw, swaying a little when he just stands there with it.
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i), on = Glide(t, 0.25f * s, haul.letGo + 0.30f * s, 0.30f, 0.90f), hit = t - kOnePaw.struck - 0.20f * s;
        TailBit up{};
        up.tall = 0.62f;
        up.hook = 0.95f;
        up.side = (0.4f + 0.6f * s) * (-0.55f + 0.30f * Smoothstep(0.8f, 2.0f, t) * std::sin(kTau * (t - 0.8f) / 4.6f - 1.4f * s));
        m.tail[i] = Mix(m.tail[i], up, on * (1.0f - trip.Speed(TailTime(t - haul.go, s))));
        if (hit > 0.0f) m.tail[i].lift += Within(34.0f * s * std::exp(-5.5f * hit) * std::sin(kTau * 2.1f * hit), -26.0f, 26.0f, 8.0f);
    }
    // Put down where it belongs: one slow blink.
    m.face.eyeOpen *= 1.0f - 0.9f * Glide(t, haul.letGo + 0.12f, haul.letGo + 0.42f, 0.22f, 0.32f);
    return m;
}

// For looking at him: he clicks on it, drags it, stops, keeps his paw on it for a while and lets go.
inline constexpr float kDragWait = 1.0f;
inline constexpr Haul kOneHaul{0.45f, 5.6f, 8.6f, kMajestic};
inline constexpr float kDragAll = kDragWait + kOneHaul.letGo + 2.4f;
inline float DragTime(float t) { return t - std::floor(t / kDragAll) * kDragAll - kDragWait; }

// The thing itself is drawn by Windows. This sheet of paper on the floor only stands in for it while looking at him.
inline void DrawPaper(uint32_t* pixels, int w, int h, float yaw, const RenderOpts& o, float show, const Vec3& at) {
    if (show <= 0.01f) return;
    const float sn = std::sin(yaw), cs = std::cos(yaw), inv = 1.0f / std::max(o.scale, 1e-4f);
    for (int y = 0; y < h; ++y) for (int x = 0; x < w; ++x) {
        const float u = (static_cast<float>(x) + 0.5f - o.originX) * inv, v = (static_cast<float>(y) + 0.5f - o.originY) * inv / kSinE;
        const float px = u * cs - v * sn - at.x, pz = u * sn + v * cs - at.z;   // the spot on the floor, seen from him
        const float d = std::max(std::abs(px) - 12.0f, std::abs(pz - 3.0f) - 15.0f);
        if (d > 3.0f) continue;
        const float soft = 0.7f * o.scale;
        BlendPremul(pixels[y * w + x], 58, 92, 168, show * Clamp(0.5f - (d - 1.4f) * soft, 0.0f, 1.0f));
        BlendPremul(pixels[y * w + x], 226, 236, 252, show * Clamp(0.5f - d * soft, 0.0f, 1.0f));
        for (const float row : {10.5f, 5.0f, -0.5f, -6.0f})
            if (d < -2.0f) BlendPremul(pixels[y * w + x], 130, 156, 210, show * Clamp(0.5f - (std::abs(pz - row) - 0.8f) * soft, 0.0f, 1.0f) * Clamp(0.5f - (std::abs(px) - 8.0f) * soft, 0.0f, 1.0f));
    }
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
