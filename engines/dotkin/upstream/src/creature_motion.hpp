#pragma once

// Lets any four-legged creature play the app's animations. An animation is a Pose (creature_core.hpp), made
// for one plain skeleton; here the same movement is given to a creature of another build. What counts is how far each
// joint moves away from standing, so a creature that stands still keeps exactly its own shape.

#include "creature_four_leg.hpp"

namespace cat {
namespace creature {

namespace motion {

inline Basis Turned(float roll, float pitch, float yaw) {
    return {RotateRPY(1.0f, 0.0f, 0.0f, roll, pitch, yaw), RotateRPY(0.0f, 1.0f, 0.0f, roll, pitch, yaw),
            RotateRPY(0.0f, 0.0f, 1.0f, roll, pitch, yaw)};
}

// Looks along forward, with its left side as near to left as that allows.
inline Basis Facing(const Vec3& forward, const Vec3& left) {
    const Vec3 x = Normalize(left - forward * Dot(left, forward), {1.0f, 0.0f, 0.0f});
    return {x, Cross(forward, x), forward};
}

// The turn that takes one basis to another.
inline Basis Between(const Basis& from, const Basis& to) {
    const auto map = [&](const Vec3& v) { return to * Vec3{Dot(from.x, v), Dot(from.y, v), Dot(from.z, v)}; };
    return {map({1.0f, 0.0f, 0.0f}), map({0.0f, 1.0f, 0.0f}), map({0.0f, 0.0f, 1.0f})};
}

// Bends a leg between hip and foot. bend = which way the knee goes. A leg that is asked too far stretches a little.
// Unlike the app's own solver it leaves a nearly straight standing leg alone.
inline IkResult BendLeg(const Vec3& hip, const Vec3& foot, float upper, float lower, const Vec3& bend) {
    const Vec3 d = foot - hip;
    const float reach = upper + lower, far = Clamp(Length(d), std::abs(upper - lower) + 0.5f, 1.7f * reach);
    const Vec3 n = Normalize(d, {0.0f, -1.0f, 0.0f});
    const float stretch = std::max(1.0f, far / reach);
    const float a = Clamp((upper * upper * stretch * stretch - lower * lower * stretch * stretch + far * far) / (2.0f * far), -upper * stretch, upper * stretch);
    const float h = std::sqrt(std::max(0.0f, upper * upper * stretch * stretch - a * a));
    return {hip + n * a + Normalize(bend - n * Dot(bend, n), {0.0f, 0.0f, 1.0f}) * h, hip + n * std::min(Length(d), far)};
}

}  // namespace motion

inline Stance Posed(const FourLeg& c, const Pose& p) {
    const Pose s = clips::StandBase();
    const Stance rest = Standing(c);
    Stance st = rest;
    const float z = c.size;
    constexpr size_t kChest = Stance::kBodyEggs - 1;

    // Which way the body points: along the floor when standing, up when sitting.
    const Vec3 line = p.chest - p.pelvis;
    const float upright = Smoothstep(0.05f, 0.85f, Normalize(line).y);
    const Vec3 ahead = Normalize({line.x, 0.0f, std::max(line.z, -6.0f) + 9.0f + 6.0f * upright});
    const Vec3 left{ahead.z, 0.0f, -ahead.x};

    // Body
    const Vec3 rump0 = rest.body[0], chest0 = rest.body[kChest];
    const Vec3 rump = rump0 + (p.pelvis - s.pelvis) * z, chest = chest0 + (p.chest - s.chest) * z;
    const Vec3 along0 = Normalize(chest0 - rump0), along = Normalize(chest - rump);
    st.spine = motion::Between(motion::Facing(along0, {1.0f, 0.0f, 0.0f}), motion::Facing(along, left));
    const auto arch = [](const Pose& q) { return Clamp(1.5f + (28.0f - Length(q.chest - q.pelvis)) * 0.35f, -2.0f, 7.0f); };
    const float flat = 1.0f - Smoothstep(13.0f, 22.0f, std::max(p.pelvis.y, p.chest.y));   // lying down, he spreads over his paws
    const float hump = (arch(p) - arch(s)) * z, length0 = Length(chest0 - rump0);
    for (size_t i = 0; i <= kChest; ++i) {
        const Vec3 d = rest.body[i] - rump0;
        const float t = Dot(d, along0) / length0;
        st.body[i] = Lerp(rump, chest, t) + st.spine * (d - along0 * (t * length0)) + st.spine.y * (hump * 4.0f * t * (1.0f - t));
        st.plump[i] = 1.0f + 0.16f * flat + upright * Lerp(0.16f, 0.0f, t);   // sitting, his weight settles down
    }

    // Head: turned on its own, and never through the floor
    const auto headOf = [](const Pose& q) { return Lerp(q.chest, q.head, rig::kHeadPull); };
    st.head = rest.head + (headOf(p) - headOf(s)) * z;
    st.headTurn = motion::Turned(p.headRoll, p.headPitch, p.headYaw);
    const Vec3 r = c.head.size * z;
    const float drop = Length(Vec3{st.headTurn.x.y * r.x, st.headTurn.y.y * r.y, st.headTurn.z.y * r.z});
    st.head.y = std::max(st.head.y, 0.97f * drop);
    st.ear[0] = motion::Turned(-p.earSplayL, -p.earPitchL, 0.0f);
    st.ear[1] = motion::Turned(p.earSplayR, -p.earPitchR, 0.0f);

    // Legs: the feet go where the animation puts them, the knees follow
    const std::array<LimbTarget, 4> to{p.legFL, p.legFR, p.legBL, p.legBR}, from{s.legFL, s.legFR, s.legBL, s.legBR};
    for (size_t n = 0; n < 4; ++n) {
        const bool front = n < 2;
        const LegPlan& leg = front ? c.front : c.back;
        const std::array<Vec3, 4>& j0 = rest.leg[n].joint;
        std::array<Vec3, 4>& j = st.leg[n].joint;

        const Vec3 hang = RotateAxis(st.spine * (j0[0] - (front ? chest0 : rump0)), along, front ? p.chestRoll : p.pelvisRoll);
        j[0] = (front ? chest : rump) + hang;

        // Feet as wide apart as his own, not the black cat's; only a real spread goes wider.
        const float out = std::abs(to[n].x), wide = std::abs(from[n].x);
        const float apart = out < wide ? leg.footSide * out / wide : leg.footSide + (out - wide);
        const Vec3 toes{(to[n].x < 0.0f ? -apart : apart) * z, j0[3].y + to[n].y * z, j0[3].z + (to[n].z - from[n].z) * z};

        // Crouched or sitting, the heel of a back foot comes down to the floor.
        const float low = front ? 0.0f : 1.0f - Smoothstep(12.0f, 21.0f, j[0].y / z);
        const Vec3 heel = RotateAxis(j0[2] - j0[3], left, -1.15f * low);
        const Vec3 ankle = toes + heel;

        // The knee bends the way it does standing, measured across the leg.
        const auto bendOf = [](const Vec3& hip, const Vec3& foot, const Vec3& side) { return Cross(Normalize(foot - hip, {0.0f, -1.0f, 0.0f}), side); };
        const Vec3 fold0 = bendOf(j0[0], j0[2], {1.0f, 0.0f, 0.0f}), fold = bendOf(j[0], ankle, left);
        const Vec3 knee0 = j0[1] - j0[0];
        const Vec3 pole = fold * Dot(knee0, fold0) + left * Dot(knee0 - Normalize(j0[2] - j0[0]) * Dot(knee0, Normalize(j0[2] - j0[0])), {1.0f, 0.0f, 0.0f});
        const IkResult ik = motion::BendLeg(j[0], ankle, Length(j0[1] - j0[0]), Length(j0[2] - j0[1]), pole);
        j[1] = ik.knee;
        j[2] = ik.paw;

        // The paw lies flat, follows the leg when it is lifted, and folds back when it curls.
        const Vec3 shin = Normalize(j[2] - j[1], {0.0f, -1.0f, 0.0f});
        Vec3 point = Normalize(Lerp(ahead, Normalize(shin + ahead * (front ? 0.9f : 0.0f), ahead), 0.85f * Smoothstep(4.0f, 16.0f, to[n].y)), ahead);
        point = Normalize(Lerp(point, {0.0f, -1.0f, -0.25f}, 0.8f * Clamp(to[n].curl, 0.0f, 1.0f)), ahead);
        st.leg[n].paw = motion::Facing(point, left);
        j[3] = j[2] - motion::Between(motion::Facing(ahead, left), st.leg[n].paw) * heel;
    }

    // Tail: held up it keeps his own curve and sways with the animation; laid down or streaming behind, it follows
    // the animation's tail.
    Pose level = p;
    level.rootPos = {};
    level.rootYaw = level.rootPitch = level.rootRoll = level.rootPivotY = 0.0f;
    level.squashY = 1.0f;
    const std::array<Vec3, rig::kTailSegs + 1> lead = SolveSkeleton(level).tail;
    const float follow = 1.0f - Smoothstep(12.0f * kDegToRad, 38.0f * kDegToRad, p.tailLift);
    const Vec3 up{0.0f, 1.0f, 0.0f};
    st.tail[0] = rump + st.spine * (rest.tail[0] - rump0);
    for (size_t i = 1; i < Stance::kTailPoints; ++i) {
        const float k = (static_cast<float>(i) - 0.5f) / static_cast<float>(Stance::kTailPoints - 1);
        const Vec3 step = rest.tail[i] - rest.tail[i - 1];
        const float sway = p.tailSide + p.tailCurlSide * k + p.tailWave * std::sin(p.tailPhase - 3.6f * k) * (0.15f + 0.85f * k);
        const float lift = (p.tailLift - s.tailLift) + (p.tailCurlUp - s.tailCurlUp) * k;
        const Vec3 own = RotateAxis(RotateAxis(Normalize(step), left, lift), up, -sway);
        const size_t a = std::min<size_t>(static_cast<size_t>(k * rig::kTailSegs), rig::kTailSegs - 1);
        const Vec3 dir = Normalize(Lerp(own, Normalize(lead[a + 1] - lead[a], own), follow), own);
        st.tail[i] = st.tail[i - 1] + dir * Length(step);
        const float floor = c.tail.root * z;
        if (p.tailGround > 0.0f && st.tail[i].y < floor) st.tail[i].y = Lerp(st.tail[i].y, floor, Clamp(p.tailGround, 0.0f, 1.0f));
    }
    // Rolled into a ball, the tail is held in close.
    const float tucked = Smoothstep(60.0f * kDegToRad, 105.0f * kDegToRad, -p.tailLift);
    if (tucked > 0.0f) {
        const Vec3 middle = Lerp(Lerp(rump, chest, 0.5f), st.head, 0.35f);
        for (Vec3& at : st.tail) at = Lerp(at, middle + (at - middle) * std::min(1.0f, 15.0f * z / std::max(Length(at - middle), 1.0f)), tucked);
    }
    return st;
}

// Fallen or rolling, a creature rests on the floor with its own body, not with the black cat's.
inline RootTransform Grounded(const FourLeg& c, const Stance& st, RootTransform frame) {
    const float z = c.size;
    frame.lift = 0.0f;
    float low = 0.0f;
    const auto rest = [&](const Vec3& at, float tall) { low = std::min(low, frame.Pt(at).y - frame.origin.y - tall); };
    const auto down = [&](const Basis& b, const Vec3& r) {
        return Length(Vec3{frame.Dir(b.x).y * r.x, frame.Dir(b.y).y * r.y, frame.Dir(b.z).y * r.z});
    };
    rest(st.head, down(st.headTurn, c.head.size * z));
    for (size_t i = 0; i < st.body.size(); ++i) rest(st.body[i], c.body[1].wide * z * st.plump[i] * 0.9f);
    frame.lift = -low;
    return frame;
}

}  // namespace creature
}  // namespace cat
