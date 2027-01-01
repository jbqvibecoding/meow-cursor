#pragma once

// VOID EATER's own swat, made for him and not taken from the black cat's animations.
// It answers a click, so the paw is down almost at once: in fast, out slow. He does not crouch and he does not reach.
// He stays tall, looks down past his chin, and the paw falls like a verdict. It stays there, heavy, for as long as he
// likes, and then he takes it back as slowly as he walks. A new click takes over from whatever he is doing.

#include "creature_void_eater_run.hpp"

namespace cat {
namespace creature {
namespace void_eater {

// One click: when, in seconds, and which paw. 1 = left, -1 = right, 0 = both.
struct Blow { float at; int side; };

struct SwatTiming { float raised, struck, sunk, settled, letGo, home; };
inline constexpr SwatTiming kOnePaw{0.055f, 0.100f, 0.150f, 0.36f, 0.62f, 1.40f}, kBothPaws{0.070f, 0.125f, 0.185f, 0.44f, 0.78f, 1.32f};
inline constexpr float kTakeOver = 0.05f;   // seconds in which a new click of the same paw takes over
inline constexpr float kHandOver = 0.15f;   // seconds in which his weight goes from one paw to the other
inline constexpr float kFollow = 0.50f;     // seconds the first paw takes to come home once the other one is down

// What one front paw is up to: it struck at at, stands, and is taken back between back and home.
struct PawPlan {
    float at = -1e9f, back = -1e9f, home = -1e9f;
    float begun = 0.0f;                        // how far on its way back it already was at back
    bool both = false;
    float from = -1e9f, over = kTakeOver;      // when this plan took over from the one before, and how quickly
    float Back(float t) const { return t <= back ? begun : Clamp(begun + (1.0f - begun) * (t - back) / std::max(home - back, 1e-3f), 0.0f, 1.0f); }
};

// Where a front paw is. x is toward its own side: outward from his middle.
struct PawNow {
    Vec3 at{};               // from its place on the floor
    float point = 0.0f;      // degrees, toes down
    float hang = 0.0f;       // 1 = in the air on its way back
};
inline PawNow Mix(const PawNow& a, const PawNow& b, float t) { return {Lerp(a.at, b.at, t), Lerp(a.point, b.point, t), Lerp(a.hang, b.hang, t)}; }

inline PawNow PawAt(const PawPlan& plan, float t) {
    const float u = t - plan.at;
    if (u <= 0.0f || t >= plan.home) return {};
    const SwatTiming& at = plan.both ? kBothPaws : kOnePaw;
    // Up and out in front of him, where it shows against the background and not against his black chest; then straight
    // down, and it stays where it lands.
    const Vec3 top = plan.both ? Vec3{0.4f, 36.0f, 19.0f} : Vec3{0.6f, 29.0f, 25.0f}, down{-1.7f, 0.0f, 20.0f};
    const float r = 1.0f - Clamp(u / at.raised, 0.0f, 1.0f), rise = 1.0f - r * r;
    const float f = Clamp((u - at.raised) / (at.struck - at.raised), 0.0f, 1.0f), fall = f * f;
    const float back = plan.Back(t), go = Smoothstep(0.12f, 0.92f, back);
    const float hang = Smoothstep(0.0f, 0.36f, back) * (1.0f - Smoothstep(0.55f, 1.0f, back));   // as in his walk
    PawNow k;
    k.at = {Lerp(top.x * rise, down.x, fall) * (1.0f - go), top.y * rise * (1.0f - fall) + 11.0f * hang, Lerp(top.z * rise, down.z, f) * (1.0f - go)};
    // the wrist hangs as the paw goes up, opens at the top, and is flat when it lands
    k.point = 46.0f * rise * (1.0f - Smoothstep(0.45f, 1.0f, u / at.raised)) - 24.0f * Smoothstep(0.5f, 1.0f, u / at.raised) * (1.0f - Smoothstep(0.55f, 1.0f, f))
            + 40.0f * hang * (1.0f - Smoothstep(0.40f, 0.75f, back));
    k.hang = hang;
    return k;
}

// How he carries himself because of one click.
struct Poise {
    Bearing body{};
    float turn = 0.0f;       // of his head, degrees toward his left
    float weight = 0.0f;     // how much of this there is; 0 = he just stands
};
inline Poise Mix(const Poise& a, const Poise& b, float t) {
    const float all = Lerp(a.weight, b.weight, t), share = all > 1e-4f ? Clamp(t * b.weight / all, 0.0f, 1.0f) : t;   // without weight it has no say
    return {Mix(a.body, b.body, share), Lerp(a.turn, b.turn, share), all};
}
struct Answer { float at = -1e9f; int side = 0; float back = -1e9f, second = -1e9f, home = -1e9f; };   // second: when the other paw goes, after both struck

inline Poise PoiseAt(const Answer& act, float t) {
    Poise k{};
    const float u = t - act.at;
    if (u <= 0.0f || t >= act.home) return k;
    const bool both = act.side == 0;
    const SwatTiming& at = both ? kBothPaws : kOnePaw;
    // He draws himself up, his weight drops onto the paw a moment after it lands, then he is still.
    Bearing up, sunk, still, lift;
    if (both) {
        up.chest = {0.0f, 14.0f, -3.0f};    up.rump = {0.0f, -1.8f, -1.0f};   up.head = {0.0f, 1.5f, 0.5f};    up.pitch = -9.0f;    up.open = 0.80f;
        sunk.chest = {0.0f, -4.4f, 6.8f};   sunk.rump = {0.0f, 1.0f, 2.6f};   sunk.head = {0.0f, 1.0f, 0.6f};  sunk.pitch = 1.0f;   sunk.open = 0.40f;
        still.chest = {0.0f, 0.2f, 5.6f};   still.rump = {0.0f, 0.2f, 2.0f};  still.head = {0.0f, 2.6f, -0.6f};
    } else {   // the left paw; the other side is its mirror image
        up.chest = {-2.4f, 5.5f, 0.0f};     up.rump = {-1.2f, 0.0f, -0.4f};   up.head = {0.8f, 1.0f, -0.6f};   up.pitch = -10.0f;   up.open = 0.80f;   up.roll = 3.0f;
        sunk.chest = {0.8f, -2.8f, 5.6f};   sunk.rump = {0.2f, -0.6f, 1.4f};  sunk.head = {-0.2f, 1.0f, 0.4f}; sunk.pitch = -1.0f;  sunk.open = 0.40f; sunk.roll = -3.0f;
        still.chest = {0.4f, 1.0f, 4.6f};   still.rump = {0.0f, 0.0f, 1.2f};  still.head = {-0.2f, 2.0f, -0.8f};                                       still.roll = -1.5f;
    }
    sunk.ear = {0.26f, 0.12f};
    still.pitch = -11.0f;
    still.open = 0.50f;
    still.ear = {0.04f, 0.05f};
    // A paw comes back: he leans over the one that stays.
    lift = still;
    lift.chest = {both ? -1.9f : -1.5f, 1.0f, both ? 3.6f : 1.6f};
    lift.rump = {both ? -1.2f : -1.0f, 0.2f, both ? 1.2f : 0.4f};
    lift.head.x += both ? 0.7f : 0.0f;
    lift.open = 0.58f;
    k.body = Mix(Mix(up, sunk, Smoothstep(at.raised, at.sunk, u)), still, Smoothstep(at.sunk, at.settled, u));
    const float last = both ? act.second : act.back, half = Lerp(last, act.home, 0.45f);
    if (both) {
        Bearing other = lift;
        for (Vec3* v : {&other.chest, &other.rump, &other.head}) v->x = -v->x;
        other.chest.z = 1.8f;
        other.rump.z = 0.4f;
        k.body = Mix(k.body, lift, Smoothstep(act.back - 0.10f, Lerp(act.back, act.second, 0.45f), t));
        k.body = Mix(k.body, other, Smoothstep(act.second - 0.16f, half, t));
    } else {
        k.body = Mix(k.body, lift, Smoothstep(act.back, half, t));
    }
    if (act.side < 0) {
        for (Vec3* v : {&k.body.chest, &k.body.rump, &k.body.head}) v->x = -v->x;
        k.body.roll = -k.body.roll;
    }
    k.turn = 5.0f * static_cast<float>(act.side);
    k.weight = Smoothstep(0.0f, 0.8f * at.raised, u) * (1.0f - Smoothstep(half, act.home, t));
    return k;
}

// His front paws through any number of clicks. Except for the moment when both strike, one of them always stands: a paw
// waits until the other one is down before it is taken back.
class FrontPaws {
public:
    void Click(const Blow& b) {
        const float t = b.at;
        Answer act{t, b.side};
        if (b.side == 0) {
            PawPlan left{t, t + kBothPaws.letGo, t + kBothPaws.home, 0.0f, true, t}, right = left;
            right.back = left.home - 0.02f;
            right.home = right.back + (left.home - left.back);
            Push(0, left);
            Push(1, right);
            act.back = left.back;
            act.second = right.back;
            act.home = right.home;
        } else {
            const size_t mine = b.side > 0 ? 0 : 1, other = 1 - mine;
            PawPlan plan{t, t + kOnePaw.letGo, t + kOnePaw.home, 0.0f, false, t};
            PawPlan& first = plans_[other][0];
            if (t < first.home) {
                if (const float gone = first.Back(t); gone < 0.3f) {   // it stands, or has hardly left: it comes home as soon as this one is down
                    PawPlan next = first;
                    next.back = t + kOnePaw.struck + 0.01f;
                    next.home = next.back + kFollow;
                    next.begun = 0.0f;
                    if (gone > 0.0f) {
                        next.from = t;
                        next.over = 0.08f;
                        Push(other, next);
                    } else {
                        first = next;
                    }
                } else {   // it is nearly home: quickly down with it
                    first.begun = gone;
                    first.back = t;
                    first.home = t + 0.12f;
                }
                plan.back = std::max(plan.back, plans_[other][0].home - 0.02f);
                plan.home = plan.back + (kOnePaw.home - kOnePaw.letGo);
            }
            Push(mine, plan);
            act.back = act.second = plan.back;
            act.home = plan.home;
        }
        for (size_t i = acts_.size() - 1; i > 0; --i) acts_[i] = acts_[i - 1];
        acts_[0] = act;
    }

    // The button stays down: after a click with this paw, it is not taken back before until.
    void Hold(size_t n, float until) {
        PawPlan& plan = plans_[n][0];
        const float back = std::max(plan.back, until), home = back + (plan.home - plan.back);
        plan.back = acts_[0].back = acts_[0].second = back;
        plan.home = acts_[0].home = home;
    }
    float Home(size_t n) const { return plans_[n][0].home; }

    PawNow Paw(size_t n, float t, size_t i = 0) const {
        const PawPlan& plan = plans_[n][i];
        const PawNow now = PawAt(plan, t);
        const float u = t - plan.from;
        return u >= plan.over || i + 1 >= plans_[n].size() ? now : Mix(Paw(n, t, i + 1), now, Smoothstep(0.0f, plan.over, u));
    }

    Poise Body(float t, size_t i = 0) const {
        const Answer& act = acts_[i];
        Poise now = PoiseAt(act, t);
        if (act.side != 0) {   // while the other paw is on its way home he leans over the one that stands
            const float lean = static_cast<float>(act.side) * Paw(act.side > 0 ? 1 : 0, t).hang;
            now.body.chest.x += 1.3f * lean;
            now.body.rump.x += 0.8f * lean;
        }
        if (i + 1 >= acts_.size()) return now;
        const Answer& before = acts_[i + 1];
        const float over = before.side != act.side && before.home > act.at ? kHandOver : kTakeOver, u = t - act.at;
        return u >= over ? now : Mix(Body(t, i + 1), now, Smoothstep(0.0f, over, u));
    }

private:
    std::array<std::array<PawPlan, 4>, 2> plans_{};   // the newest first
    std::array<Answer, 6> acts_{};

    void Push(size_t n, const PawPlan& plan) {
        for (size_t i = plans_[n].size() - 1; i > 0; --i) plans_[n][i] = plans_[n][i - 1];
        plans_[n][0] = plan;
    }
};

// Adds his answer to the clicks to whatever he is doing on his feet. The clicks are in order, oldest first.
inline void Swat(Rest& m, const Blow* blows, int count, float t) {
    FrontPaws paws;
    for (int i = 0; i < count && blows[i].at < t; ++i) paws.Click(blows[i]);
    for (size_t n = 0; n < 2; ++n) {
        const float side = n == 0 ? 1.0f : -1.0f;
        const PawNow k = paws.Paw(n, t);
        m.tread[n] = m.tread[n] + Vec3{side * k.at.x, k.at.y, k.at.z};
        m.point[n] += k.point;
    }
    const Poise k = paws.Body(t);
    if (k.weight > 0.0f) {
        Carry(m, k.body, k.weight);
        m.yaw += k.turn * k.weight * kDegToRad;
        m.face.eyeLookX *= 1.0f - k.weight;
        m.face.eyeLookY = Lerp(m.face.eyeLookY, -0.55f, k.weight);   // down at it, past his chin
    }
    // His tail rises like a banner. The blow runs through it from the root to the tip and dies away.
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        float calm = 1.0f, side = 0.0f, sum = 0.0f, crack = 0.0f;
        for (int j = std::max(0, count - 10); j < count; ++j) {
            const SwatTiming& at = blows[j].side == 0 ? kBothPaws : kOnePaw;
            const float u = t - blows[j].at, w = Glide(u, 0.25f * s, at.letGo + 0.30f * s, 0.30f, 0.90f), hit = u - at.struck - 0.20f * s;
            calm *= 1.0f - w;
            side += w * static_cast<float>(blows[j].side);
            sum += w;
            if (hit > 0.0f) crack += (blows[j].side == 0 ? 1.3f : 1.0f) * std::exp(-5.5f * hit) * std::sin(kTau * 2.1f * hit);
        }
        TailBit up{};
        up.tall = 0.62f;
        up.hook = 0.95f;
        up.side = sum > 0.0f ? -0.55f * (0.4f + 0.6f * s) * side / sum : 0.0f;   // away from the paw, for balance
        m.tail[i] = Mix(m.tail[i], up, 1.0f - calm);
        m.tail[i].lift += Within(34.0f * s * crack, -26.0f, 26.0f, 8.0f);
    }
}

// For looking at him: 0 = a left click and, later, a right click; 1 = both buttons; 2 = clicking fast, left and right; 3 = changing paws.
inline constexpr std::array<float, 4> kSwatAll{6.0f, 4.2f, 5.4f, 5.2f};
inline Rest Swats(int which, float t) {
    static constexpr std::array<Blow, 2> kSlow{{{1.0f, 1}, {4.0f, -1}}};
    static constexpr std::array<Blow, 1> kBoth{{{1.0f, 0}}};
    static constexpr std::array<Blow, 9> kFast{{{1.0f, 1}, {1.17f, 1}, {1.33f, 1}, {1.50f, 1}, {1.80f, -1}, {1.95f, 1}, {2.10f, -1}, {2.25f, 1}, {2.60f, 0}}};
    static constexpr std::array<Blow, 4> kChange{{{1.0f, 1}, {1.45f, -1}, {2.00f, 1}, {2.90f, -1}}};
    const float all = kSwatAll[static_cast<size_t>(which)], at = t - std::floor(t / all) * all;
    Rest m{};
    Alive(m, t);
    if (which == 0) Swat(m, kSlow.data(), 2, at);
    if (which == 1) Swat(m, kBoth.data(), 1, at);
    if (which == 2) Swat(m, kFast.data(), 9, at);
    if (which == 3) Swat(m, kChange.data(), 4, at);
    return m;
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
