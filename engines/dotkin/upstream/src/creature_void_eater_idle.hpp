#pragma once

// VOID EATER's own idle, made for him and not taken from the black cat's animations.
// He stands for a while, sits down, sits like in his drawing, and gets up again. He breathes all the time; every few
// seconds he does one small thing, never the same one twice in a row, and his tail joins in.

#include "creature_void_eater.hpp"

#include <cstddef>
#include <cstring>

namespace cat {
namespace creature {
namespace void_eater {

// One piece of his tail. All zero is straight behind him.
struct TailBit {
    float side = 0.0f;   // -1 = over to his right, 1 = to his left
    float lift = 0.0f;   // degrees, up and forward
    float hook = 0.0f;   // 1 = the tip folds over like a question mark
    float tall = 0.0f;   // 1 = straight up
    float down = 0.0f;   // 0 = as when standing, 1 = as when sitting
    float flow = 0.0f;   // 1 = streaming out behind him
    float lie = 0.0f;    // 1 = laid along the floor
};

// How he is at one moment. Everything zero is standing still with his tail straight behind him.
struct Rest {
    float down = 0.0f, headDown = 0.0f;   // body and head: 0 = standing, 1 = sitting
    std::array<float, 4> foot{};          // the same for each foot, front left, front right, back left, back right
    std::array<float, 4> step{};          // how high each foot is lifted on its way
    float lie = 0.0f, lieHead = 0.0f;     // from sitting to lying like a sphinx: his body and his head
    std::array<float, 2> reach{};         // the same for his front paws, left and right
    std::array<float, 2> lid{1.0f, 1.0f}; // each eye on its own: 0 = shut
    float load = 0.0f, loadTurn = 0.0f;   // 1 = his eyes are loading rings; how far round the gap is, 0 to 1
    float breath = 0.0f;                  // 0 = out, 1 = in
    Vec3 body{}, head{};                  // how far they have moved
    Vec3 hips{};                          // how much further his back end has moved than it does with his body
    float aloft = 0.0f;                   // how high all of him is above the floor
    float loaf = 0.0f;                    // 1 = his body is a loaf, hovering at the height he stands at
    std::array<float, 4> fold{};          // 1 = this leg is folded away under him
    float squash = 0.0f;                  // a loaf that lands: lower and wider
    float plain = 0.0f;                   // 1 = without his inner lines
    float tuck = 0.0f;                    // his back: 1 = arched up, his body gathered, -1 = stretched out
    std::array<Vec3, 4> tread{};          // walking: how far each paw is from its place on the floor
    std::array<float, 4> level{};         // walking: 1 = left and right stand level, without the small step he stands in
    std::array<float, 4> point{};         // walking: degrees, toes down
    float yaw = 0.0f, pitch = 0.0f, roll = 0.0f;   // of his head; pitch is down, roll is toward his right
    std::array<Vec2, 2> ear{};            // left, right: laid back, folded out
    std::array<Vec3, 2> paw{};            // front paws, left and right: how far from their place on the floor
    std::array<float, 2> hang{};          // 1 = the lifted paw is held flatter, to lick it
    float yawn = 0.0f, glad = 0.0f;       // only for animals with a painted mouth: how far it is open; and shut eyes squeezed
    float firm = 0.0f;                    // 1 = the bones of the legs keep their length: elbows and knees bend instead
    float straight = 0.0f;                // 1 = a lifted front leg reaches out and does not fold up
    std::array<TailBit, Stance::kTailPoints> tail{};   // from the root to the tip
    Pose face{};                          // only the eyes are used
};

// Goes over from one moment to another. Every number of a Rest but his face is a plain float.
inline Rest Blend(const Rest& a, const Rest& b, float t) {
    constexpr size_t kFloats = offsetof(Rest, face) / sizeof(float);
    std::array<float, kFloats> x, y;
    std::memcpy(x.data(), &a, sizeof x);
    std::memcpy(y.data(), &b, sizeof y);
    for (size_t i = 0; i < kFloats; ++i) y[i] = Lerp(x[i], y[i], t);
    Rest m = b;
    std::memcpy(&m, y.data(), sizeof y);
    m.face.eyeOpen = Lerp(a.face.eyeOpen, b.face.eyeOpen, t);
    m.face.eyeHappy = Lerp(a.face.eyeHappy, b.face.eyeHappy, t);
    m.face.eyeLookX = Lerp(a.face.eyeLookX, b.face.eyeLookX, t);
    m.face.eyeLookY = Lerp(a.face.eyeLookY, b.face.eyeLookY, t);
    return m;
}

inline float AlongTail(size_t i) { return (static_cast<float>(i) - 0.5f) / static_cast<float>(Stance::kTailPoints - 1); }   // 0 = root, 1 = tip

inline float LengthOf(const std::array<Vec3, Stance::kTailPoints>& tail) {
    float length = 0.0f;
    for (size_t i = 1; i < tail.size(); ++i) length += Length(tail[i] - tail[i - 1]);
    return length;
}

// Standing: his approved shape, moved a little.
inline Stance OnFeet(const FourLeg& c, const Rest& m) {
    const float z = c.size;
    const Stance rest = Standing(c);
    Stance st = rest;
    const Vec3 left{1.0f, 0.0f, 0.0f}, ahead{0.0f, 0.0f, 1.0f};
    const Vec3 chest = (m.body + Vec3{0.0f, 1.0f * m.breath, 0.0f}) * z, rump = (m.body * 0.6f + m.hips + Vec3{0.0f, 0.4f * m.breath, 0.0f}) * z;
    for (size_t i = 0; i < st.body.size(); ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(st.body.size() - 1);
        st.body[i] = st.body[i] + Lerp(rump, chest, t) + Vec3{0.0f, (m.tuck > 0.0f ? 5.5f : 1.6f) * m.tuck * 4.0f * t * (1.0f - t) * z, 0.0f};
        st.plump[i] += 0.03f * m.breath + 0.03f * m.tuck;
    }
    st.head = rest.head + (m.body + m.head) * z;
    for (size_t n = 0; n < 4; ++n) {
        const std::array<Vec3, 4>& j0 = rest.leg[n].joint;
        Stance::Leg& leg = st.leg[n];
        leg.joint[0] = j0[0] + (n < 2 ? chest : rump);
        if (n < 2) {   // a lifted paw hangs a little
            leg.paw = motion::Facing(Normalize(Lerp(ahead, Vec3{0.0f, -0.7f, 0.7f}, Smoothstep(1.0f, 9.0f, m.paw[n].y))), left);
            leg.joint[3] = j0[3] + m.paw[n] * z;
        }
        if (m.point[n] != 0.0f) leg.paw = motion::Facing(RotateAxis(leg.paw.z, left, m.point[n] * kDegToRad), left);
        const float step = (n % 2 == 0 ? 1.0f : -1.0f) * (n < 2 ? c.step.x : c.step.y);
        leg.joint[3] = leg.joint[3] + (m.tread[n] + Vec3{0.0f, 0.0f, step * m.level[n]}) * z;
        const Vec3 ankle = leg.joint[3] + leg.paw * (j0[2] - j0[3]);
        const Vec3 line = Normalize(j0[2] - j0[0]), knee = j0[1] - j0[0];
        // The knee keeps its bend while he sways, and bends more as the paw goes up. The bones give a little for that.
        const float high = std::min(1.7f, ((n < 2 ? m.paw[n].y : 0.0f) + m.tread[n].y) / 8.0f), upper = Length(j0[1] - j0[0]), lower = Length(j0[2] - j0[1]);
        const float raised = Smoothstep(13.0f, 20.0f, m.tread[n].y);   // held out in front of him: a nearly straight arm, the elbow under it
        const float loose = (1.0f / Length(j0[2] - j0[0]) + 0.3f * (1.0f - 0.88f * raised) * (n < 2 ? 1.0f - m.straight : 1.0f) * high * high / (upper + lower)) * Length(ankle - leg.joint[0]);
        const float give = m.firm > 0.0f ? Lerp(loose, std::max(1.0f, 1.001f * Length(ankle - leg.joint[0]) / (upper + lower)), m.firm) : loose;
        const IkResult ik = motion::BendLeg(leg.joint[0], ankle, upper * give, lower * give, knee - line * Dot(knee, line) + Vec3{0.0f, -12.0f * raised, 0.0f});
        leg.joint[1] = ik.knee;
        leg.joint[2] = ik.paw;
    }
    // Tail up behind him. With side at 1 it leans to his left as in his standing drawing, at -1 just as far to his right.
    st.tail[0] = rest.tail[0] + rump;
    for (size_t i = 1; i < st.tail.size(); ++i) {
        const TailBit& b = m.tail[i];
        const float s = AlongTail(i), tip = b.hook * Smoothstep(0.55f, 1.0f, s), middle = b.hook * Smoothstep(0.15f, 0.45f, s) * (1.0f - Smoothstep(0.45f, 0.75f, s));
        const Vec3 part = rest.tail[i] - rest.tail[i - 1];
        Vec3 dir = Normalize(Vec3{part.x * b.side, part.y, part.z});
        dir = Normalize(Lerp(dir, Vec3{0.0f, 1.0f, -0.05f}, 0.8f * b.tall * Smoothstep(0.0f, 0.25f, s)));
        dir = Normalize(Lerp(dir, Vec3{0.25f * b.side, 0.30f, -1.0f}, b.flow * Smoothstep(-0.05f, 0.20f, s)));
        // An S as in his drawings: forward in the middle, and the tip folds back and to the side it leans to.
        dir = RotateAxis(dir, left, (b.lift + 20.0f * middle - 52.0f * tip) * kDegToRad);
        dir = RotateAxis(dir, ahead, -34.0f * tip * b.side * kDegToRad);
        st.tail[i] = st.tail[i - 1] + dir * Length(part);
    }
    return st;
}

inline Stance Seated(const FourLeg& c, const Rest& m) {
    const float z = c.size;
    const Stance rest = Standing(c);
    Stance st = rest;
    const Vec3 left{1.0f, 0.0f, 0.0f}, up{0.0f, 1.0f, 0.0f}, ahead{0.0f, 0.0f, 1.0f};
    const Vec3 at{0.0f, 0.0f, 1.8f};   // so his front feet stay where they stood

    // A pear: wide and low at the back, narrow under his head.
    const Vec3 rump = Vec3{0.0f, 13.6f, -8.5f} + at + m.body * 0.15f;
    const Vec3 chest = Vec3{0.0f, 29.5f + 1.2f * m.breath, 4.0f + 0.3f * m.breath} + at + m.body;
    for (size_t i = 0; i < st.body.size(); ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(st.body.size() - 1);
        st.body[i] = QuadBezier(rump, Vec3{0.0f, 20.0f, -4.5f} + at + m.body * 0.4f, chest, t) * z;
        st.plump[i] = Lerp(1.12f, 0.86f, t) + 0.035f * m.breath * (1.0f - 0.5f * t);
    }
    st.spine = motion::Facing(Normalize(chest - rump), left);
    st.head = (Vec3{0.0f, 52.0f, 9.8f} + at + m.body + m.head) * z;

    for (size_t n = 0; n < 2; ++n) {
        const float side = n == 0 ? 1.0f : -1.0f;
        // front leg, straight down; a lifted paw bends in at the wrist
        const std::array<Vec3, 4>& j0 = rest.leg[n].joint;
        Stance::Leg& leg = st.leg[n];
        leg.joint[0] = Vec3{side * 5.4f + m.body.x, chest.y - 3.0f, chest.z + 1.5f} * z;
        const float lift = Smoothstep(1.0f, 16.0f, m.paw[n].y);
        const Vec3 point = Normalize(Lerp(ahead, Vec3{-0.5f * side, 0.75f, 0.1f}, lift * (1.0f - 0.55f * m.hang[n])), ahead);
        leg.paw = motion::Facing(point, left);
        leg.joint[3] = (Vec3{side * 4.9f, c.front.joint[3].y, 12.4f} + at + m.paw[n]) * z;
        const Vec3 wrist = leg.joint[3] + leg.paw * Vec3{0.0f, j0[2].y - j0[3].y, -0.6f * z};
        // Lifted, the elbow comes forward and the short leg grows a little, so it reaches his face without going stiff.
        const float raised = Smoothstep(0.0f, 34.0f, m.paw[n].y), grow = 1.0f + 0.75f * raised;
        const IkResult ik = motion::BendLeg(leg.joint[0], wrist, Length(j0[1] - j0[0]) * grow, Length(j0[2] - j0[1]) * grow,
                                            Lerp(Vec3{0.35f * side, 0.0f, -1.0f}, Vec3{0.7f * side, -0.5f, 0.7f}, raised));
        leg.joint[1] = ik.knee;
        leg.joint[2] = ik.paw;
        // back leg, folded: a round haunch, the foot flat beside the front paw
        Stance::Leg& back = st.leg[n + 2];
        back.joint = {(Vec3{side * 8.6f, 13.8f, -5.0f} + at) * z, (Vec3{side * 11.8f, 13.0f, 4.0f} + at) * z,
                      (Vec3{side * 12.6f, 4.4f, -1.7f} + at) * z, (Vec3{side * 12.9f, c.back.joint[3].y, 6.3f} + at) * z};
        back.paw = motion::Facing(Normalize(Vec3{0.18f * side, 0.0f, 1.0f}), left);
    }

    // Tail: along the floor behind him or beside him, up, and over at the tip.
    const float step = 1.12f * LengthOf(rest.tail) / static_cast<float>(rest.tail.size() - 1);
    st.tail[0] = (Vec3{0.0f, 7.0f, -15.0f} + at) * z;
    for (size_t i = 1; i < st.tail.size(); ++i) {
        const TailBit& b = m.tail[i];
        const float s = AlongTail(i), over = Smoothstep(0.66f, 1.0f, s);
        const float rise = Lerp(2.0f + 104.0f * Smoothstep(0.26f, 0.58f, s) - (74.0f + 44.0f * b.hook) * over, 90.0f * Smoothstep(0.05f, 0.35f, s), 0.7f * b.tall) * kDegToRad
                           + b.lift * kDegToRad;
        const float turn = -(74.0f + 10.0f * s) * b.side * kDegToRad;
        const Vec3 dir = RotateAxis({0.0f, 0.0f, -1.0f}, up, turn) * std::cos(rise) + up * std::sin(rise);
        st.tail[i] = st.tail[i - 1] + dir * step;
        st.tail[i].y = std::max(st.tail[i].y, c.tail.root * z);
    }
    return st;
}

// Lying like a sphinx, or on the way there from sitting: chest down between his front legs, elbows on the floor, paws
// laid out in front, his back legs folded where they were, his head high.
inline Stance Lowered(const FourLeg& c, const Rest& m, const Stance& sit) {
    const float z = c.size;
    const Vec3 left{1.0f, 0.0f, 0.0f}, up{0.0f, 1.0f, 0.0f}, ahead{0.0f, 0.0f, 1.0f};
    const std::array<Vec3, 4> j0 = Standing(c).leg[0].joint;
    Stance st = sit;
    const Vec3 rump{0.0f, 13.0f, -8.6f}, chest = Vec3{0.0f, 15.0f + 1.0f * m.breath, 14.6f} + m.body;
    for (size_t i = 0; i < st.body.size(); ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(st.body.size() - 1);
        st.body[i] = Lerp(sit.body[i], QuadBezier(rump, Vec3{0.0f, 12.6f, 3.0f} + m.body * 0.4f, chest, t) * z, m.lie);
        st.plump[i] = Lerp(sit.plump[i], Lerp(1.06f, 0.95f, t) + 0.035f * m.breath * (1.0f - 0.5f * t), m.lie);
    }
    st.spine = motion::Facing(Normalize(Lerp(sit.spine.z, Normalize(chest - rump), m.lie)), left);
    st.head = Lerp(sit.head, (Vec3{0.0f, 41.5f, 21.0f} + m.body + m.head) * z, m.lieHead);
    for (size_t n = 0; n < 2; ++n) {
        const float side = n == 0 ? 1.0f : -1.0f;
        Stance::Leg& leg = st.leg[n];
        leg.joint[0] = Lerp(leg.joint[0], Vec3{side * 6.2f + m.body.x, chest.y + 0.6f, 14.4f} * z, m.lie);
        leg.joint[3] = Lerp(leg.joint[3], Vec3{side * 6.6f, c.front.joint[3].y, 30.5f} * z, m.reach[n]);
        leg.paw = motion::Facing(Normalize(Lerp(leg.paw.z, ahead, m.reach[n]), ahead), left);
        const Vec3 wrist = leg.joint[3] + leg.paw * Vec3{0.0f, Lerp(j0[2].y - j0[3].y, 0.9f * z, m.lie), Lerp(-0.6f, -4.4f, m.lie) * z};
        const IkResult ik = motion::BendLeg(leg.joint[0], wrist, Length(j0[1] - j0[0]), Length(j0[2] - j0[1]),
                                            Lerp(Vec3{0.35f * side, 0.0f, -1.0f}, Vec3{0.30f * side, -1.0f, -0.6f}, m.lie));
        leg.joint[1] = ik.knee;
        leg.joint[2] = ik.paw;
        Stance::Leg& back = st.leg[n + 2];
        back.joint[0] = Lerp(back.joint[0], Vec3{side * 8.4f, 13.4f, -5.4f} * z, m.lie);
        back.joint[1] = Lerp(back.joint[1], Vec3{side * 12.2f, 11.8f, 4.2f} * z, m.lie);
    }
    // Tail: along the floor in a curl round his side, toward his paws; only the tip comes up.
    const float step = 1.12f * LengthOf(Standing(c).tail) / static_cast<float>(st.tail.size() - 1);
    st.tail[0] = Lerp(sit.tail[0], Vec3{0.0f, 7.5f, -19.0f} * z, m.lie);
    for (size_t i = 1; i < st.tail.size(); ++i) {
        const TailBit& b = m.tail[i];
        const float s = AlongTail(i), rise = (-10.0f * (1.0f - Smoothstep(0.0f, 0.3f, s)) + 62.0f * b.hook * Smoothstep(0.66f, 0.96f, s)) * kDegToRad;
        const float turn = -(28.0f + 156.0f * std::pow(s, 0.8f)) * b.side * kDegToRad;
        const Vec3 dir = RotateAxis({0.0f, 0.0f, -1.0f}, up, turn) * std::cos(rise) + up * std::sin(rise), was = sit.tail[i] - sit.tail[i - 1];
        st.tail[i] = st.tail[i - 1] + Normalize(Lerp(Normalize(was), dir, b.lie), dir) * step;
        st.tail[i].y = std::max(st.tail[i].y, c.tail.root * z);
    }
    return st;
}

// A loaf: his body level and full, his head a little lower between his shoulders, his legs folded away inside, so that
// his underside is one flat line. Every leg folds by itself.
inline void Loaf(const FourLeg& c, const Rest& m, Stance& st) {
    const float z = c.size;
    const Vec3 left{1.0f, 0.0f, 0.0f}, rump{0.0f, 26.8f, -11.5f}, chest{0.0f, 27.2f + 0.8f * m.breath, 12.0f};
    for (size_t i = 0; i < st.body.size(); ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(st.body.size() - 1);
        st.body[i] = Lerp(st.body[i], QuadBezier(rump, Vec3{0.0f, 26.2f, 0.0f}, chest, t) * z, m.loaf);
        st.plump[i] = Lerp(st.plump[i], Lerp(1.07f, 1.18f, t) + 0.03f * m.breath + 0.13f * m.squash, m.loaf);
    }
    st.head = st.head + Vec3{0.0f, -7.0f, 1.5f} * (m.loaf * z);
    for (size_t n = 0; n < 4; ++n) {
        if (m.fold[n] <= 0.0f) continue;
        const float side = n % 2 == 0 ? 1.0f : -1.0f;
        const std::array<Vec3, 4> in = n < 2 ? std::array<Vec3, 4>{{{6.5f * side, 24.0f, 12.0f}, {9.0f * side, 18.6f, 8.0f}, {8.0f * side, 16.9f, 17.0f}, {6.0f * side, 16.4f, 13.0f}}}
                                             : std::array<Vec3, 4>{{{6.8f * side, 23.2f, -11.5f}, {9.0f * side, 19.4f, -3.5f}, {8.0f * side, 16.4f, -13.5f}, {7.0f * side, 16.2f, -8.0f}}};
        Stance::Leg& leg = st.leg[n];
        for (size_t i = 0; i < 4; ++i) leg.joint[i] = Lerp(leg.joint[i], in[i] * z, m.fold[n]);
        leg.paw = motion::Facing(RotateAxis(leg.paw.z, left, 100.0f * m.fold[n] * kDegToRad), left);
    }
}

// Standing, sitting, lying, or on the way from one to the other.
inline Stance StanceOf(const FourLeg& c, const Rest& m, const Stance* seat = nullptr) {   // seat: another animal's own way of sitting
    const bool standing = m.down <= 0.0f && m.headDown <= 0.0f && m.foot[0] + m.foot[1] + m.foot[2] + m.foot[3] <= 0.0f;
    const Stance a = OnFeet(c, m), sit = standing ? a : seat ? *seat : Seated(c, m);
    const Stance b = m.lie + m.lieHead + m.reach[0] + m.reach[1] + m.tail[1].lie + m.tail.back().lie > 0.0f ? Lowered(c, m, sit) : sit;
    Stance st = a;
    const Vec3 left{1.0f, 0.0f, 0.0f};
    if (!standing) {
        const auto turned = [&](const Basis& x, const Basis& y, float t) { return motion::Facing(Normalize(Lerp(x.z, y.z, t), x.z), left); };
        for (size_t i = 0; i < st.body.size(); ++i) {
            st.body[i] = Lerp(a.body[i], b.body[i], m.down);
            st.plump[i] = Lerp(a.plump[i], b.plump[i], m.down);
        }
        st.spine = turned(a.spine, b.spine, m.down);
        st.head = Lerp(a.head, b.head, m.headDown);
        for (size_t n = 0; n < 4; ++n) {
            const float foot = m.foot[n];
            const Vec3 lift = Vec3{n < 2 ? 0.0f : (n == 2 ? 1.0f : -1.0f) * m.step[n], m.step[n], 0.0f} * c.size;   // the back feet step in around the front ones
            const std::array<Vec3, 4>&p = a.leg[n].joint, &q = b.leg[n].joint;
            st.leg[n].joint = {Lerp(p[0], q[0], m.down), Lerp(p[1], q[1], 0.5f * (m.down + foot)) + lift * 0.5f,
                               Lerp(p[2], q[2], foot) + lift, Lerp(p[3], q[3], foot) + lift};
            st.leg[n].paw = turned(a.leg[n].paw, b.leg[n].paw, foot);
        }
        st.tail[0] = Lerp(a.tail[0], b.tail[0], m.down);
        for (size_t i = 1; i < st.tail.size(); ++i) {
            const Vec3 x = a.tail[i] - a.tail[i - 1], y = b.tail[i] - b.tail[i - 1];
            const float down = m.tail[i].down;   // the tip gets there last
            st.tail[i] = st.tail[i - 1] + Normalize(Lerp(x, y, down), x) * Lerp(Length(x), Length(y), down);
            st.tail[i].y = std::max(st.tail[i].y, c.tail.root * c.size);
        }
    }
    if (m.loaf + m.fold[0] + m.fold[1] + m.fold[2] + m.fold[3] > 0.0f) Loaf(c, m, st);
    st.aloft = std::max(m.aloft, 8.0f * m.loaf);
    if (m.aloft != 0.0f) {
        const Vec3 up{0.0f, m.aloft * c.size, 0.0f};
        for (Vec3& p : st.body) p = p + up;
        for (Vec3& p : st.tail) p = p + up;
        for (Stance::Leg& leg : st.leg) for (Vec3& p : leg.joint) p = p + up;
        st.head = st.head + up;
    }
    st.plain = m.plain;
    st.yawn = m.yawn;
    st.glad = m.glad;
    st.lid = m.lid;
    st.load = m.load;
    st.loadTurn = m.loadTurn;
    st.headTurn = motion::Turned(m.roll, m.pitch, m.yaw);
    st.ear[0] = motion::Turned(-m.ear[0].y, -m.ear[0].x, 0.0f);
    st.ear[1] = motion::Turned(m.ear[1].y, -m.ear[1].x, 0.0f);
    return st;
}

// ---- The movement. Times are in seconds.

// Goes from 0 to 1, a little too far and then settling, the way soft things move.
inline float Spring(float t, float speed) {
    return t <= 0.0f ? 0.0f : 1.0f - std::exp(-7.0f * speed * t) * (std::cos(10.0f * speed * t) + 0.7f * std::sin(10.0f * speed * t));
}
inline float Hold(float t, float a, float b, float speed = 1.0f) { return Spring(t - a, speed) - Spring(t - b, speed); }
// Up at a, down again at b, without going too far: for eyelids and paws.
inline float Glide(float t, float a, float b, float in, float out) { return Smoothstep(a, a + in, t) * (1.0f - Smoothstep(b, b + out, t)); }
inline float Blink(float t, float at) { return Glide(t, at, at + 0.11f, 0.07f, 0.12f); }

inline float Chance(int n) {   // 0 to 1, always the same for the same n
    uint32_t h = static_cast<uint32_t>(n) * 2654435761u + 0x9E3779B9u;
    h = (h ^ (h >> 15)) * 2246822519u;
    return static_cast<float>((h ^ (h >> 13)) & 0xFFFFu) / 65535.0f;
}

enum Act : int { kTilt, kFlick, kSmile, kLook, kWash, kDance, kActCount };
inline constexpr std::array<float, kActCount> kActSeconds{3.0f, 1.5f, 2.8f, 3.4f, 5.0f, 2.5f};

// ---- His tail. The root moves first and every piece after it a little later, so it bends and trails like a real one.
inline constexpr float kTailLate = 0.5f;     // seconds from root to tip
inline constexpr float kTailAfter = 1.0f;    // it settles this long after the thing he did is over

// What his tail does along with one of the small things: t is the time at this piece, s how far along the tail it is.
inline TailBit TailOf(int act, float t, float s) {
    const auto snap = [&](float at) { return Glide(t, at, at + 0.05f, 0.06f, 0.16f); };
    const float tip = Smoothstep(0.50f, 1.0f, s);
    TailBit b{};
    if (act == kTilt) { b.hook = 0.9f * Hold(t, 0.10f, 2.10f, 0.8f); b.tall = 0.5f * Hold(t, 0.0f, 2.10f, 0.8f); }   // a question mark
    if (act == kFlick) b.lift = 46.0f * tip * (snap(0.0f) + 0.7f * snap(0.24f));      // the tip flicks too
    if (act == kSmile) { b.tall = 0.45f * Glide(t, 0.30f, 1.80f, 0.55f, 0.55f); b.hook = 0.5f * b.tall; }
    if (act == kLook) b.side = 0.30f * Hold(t, 0.10f, 1.30f, 0.8f) - 0.30f * Hold(t, 1.35f, 2.50f, 0.8f);   // against his head, for balance
    if (act == kWash) b.hook = 0.55f * Glide(t, 0.30f, 3.60f, 0.60f, 0.70f) * std::sin(kTau * (t - 0.30f) / 1.65f);   // the tip curls slowly in time
    if (act == kDance) {                                                              // straight up, and it quivers
        b.tall = Glide(t, 0.05f, 1.55f, 0.30f, 0.50f);
        b.lift = 6.5f * s * b.tall * std::sin(kTau * 6.5f * t * 0.5f + 5.0f * s);
    }
    return b;
}

// What his tail does by itself: it rests, then goes somewhere else in one lazy swish, never on a fixed beat. It rests on
// his left, behind him, on his right, behind him, so it is as much on one side as on the other.
inline TailBit TailAlone(float t, float s, float sitting) {
    constexpr float kBeat = 3.9f;
    const int beat = static_cast<int>(std::floor(t / kBeat));
    const auto place = [](int n) {
        const int turn = ((n % 4) + 4) % 4;
        const float side = turn < 2 ? 1.0f : -1.0f;
        return side * (turn % 2 == 0 ? 0.85f + 0.25f * Chance(n + 2000) : 0.10f * Chance(n + 2000));
    };
    const float u = std::max(0.0f, t - static_cast<float>(beat) * kBeat - 0.8f * Chance(beat + 2500));
    const float swish = 1.0f - std::exp(-2.6f * u) * (std::cos(2.6f * u) + std::sin(2.6f * u));   // eases in, goes a little too far, settles
    TailBit b{};
    b.side = Lerp(place(beat - 1), place(beat), swish);
    b.hook = 0.55f + 0.30f * std::sin(kTau * t / 5.3f);
    b.tall = 0.30f * (1.0f - Clamp(sitting, 0.0f, 1.0f));   // standing, he carries it higher
    b.lift = (2.0f + 5.0f * s) * std::sin(kTau * t / 3.3f);   // with his breath
    return b;
}

inline float TailTime(float t, float s) { return t - kTailLate * s; }

// "Hm?": the head tips one way, then the other. The ears follow a moment later and the tip of the tail curls.
inline void Tilt(Rest& m, float t) {
    const float a = Hold(t, 0.10f, 1.20f), b = Hold(t, 1.25f, 2.25f), late = Hold(t, 0.18f, 1.28f) - Hold(t, 1.33f, 2.33f);
    m.roll += (17.0f * a - 14.0f * b) * kDegToRad;
    m.pitch -= 4.0f * (a + b) * kDegToRad;
    m.head = m.head + Vec3{-2.4f * a + 2.0f * b, 0.7f * (a + b), 0.8f * (a + b)};
    m.body = m.body + Vec3{-0.7f * a + 0.6f * b, 0.0f, 0.0f};
    m.ear[0] = m.ear[0] + Vec2{0.0f, 0.13f * late};
    m.ear[1] = m.ear[1] + Vec2{0.0f, -0.13f * late};
    m.face.eyeOpen *= 1.0f - Blink(t, 1.19f);
}

// One ear flicks twice, as if a fly sat on it, and he shakes it off.
inline void Flick(Rest& m, float t) {
    const auto snap = [&](float at) { return Glide(t, at, at + 0.05f, 0.05f, 0.13f); };
    const float f = snap(0.10f) + 0.8f * snap(0.32f);
    m.ear[0] = m.ear[0] + Vec2{0.40f, 0.40f} * f;
    m.ear[1] = m.ear[1] + Vec2{0.12f, 0.0f} * Hold(t, 0.55f, 0.80f, 1.6f);
    m.roll -= 4.0f * Hold(t, 0.12f, 0.62f, 1.4f) * kDegToRad;
    m.face.eyeOpen *= 1.0f - 0.45f * Glide(t, 0.10f, 0.45f, 0.08f, 0.20f);
}

// The slow blink cats give someone they trust, with his happy eyes.
inline void Smile(Rest& m, float t) {
    const float a = Glide(t, 0.55f, 1.90f, 0.40f, 0.45f);
    m.face.eyeOpen *= 1.0f - 0.45f * Glide(t, 0.05f, 0.22f, 0.14f, 0.16f);
    m.face.eyeHappy = a;
    m.pitch -= 7.0f * a * kDegToRad;
    m.roll += 5.0f * a * kDegToRad;
    m.head.y += 1.0f * a;
    m.body.y += 0.6f * a;
    m.ear[0] = m.ear[0] + Vec2{0.16f, 0.12f} * a;
    m.ear[1] = m.ear[1] + Vec2{0.16f, 0.12f} * a;
}

// Something over there? The eyes go first, then the head; then he looks up the other way and comes back.
inline void Look(Rest& m, float t) {
    const float ea = Hold(t, 0.05f, 1.30f, 1.8f), a = Hold(t, 0.15f, 1.38f), eb = Hold(t, 1.32f, 2.55f, 1.8f), b = Hold(t, 1.42f, 2.62f);
    m.face.eyeLookX += -0.9f * ea + 0.8f * eb;
    m.face.eyeLookY += 0.7f * eb;
    m.yaw += (-24.0f * a + 20.0f * b) * kDegToRad;
    m.pitch += (3.0f * a - 9.0f * b) * kDegToRad;
    m.head.x += -1.2f * a + 1.0f * b;
    m.head.y += 1.2f * b;
    m.ear[1] = m.ear[1] + Vec2{-0.10f, 0.10f} * a;
    m.ear[0] = m.ear[0] + Vec2{-0.10f, 0.10f} * b;
    m.face.eyeOpen *= (1.0f - Blink(t, 1.36f)) * (1.0f - Blink(t, 2.62f));
}

// Washing his face: a few licks on the paw, then the paw goes round over his cheek twice.
inline void Wash(Rest& m, float t) {
    const float up = Glide(t, 0.10f, 4.10f, 0.45f, 0.45f), rub = Glide(t, 2.05f, 3.90f, 0.30f, 0.30f);
    const float lick = Glide(t, 0.55f, 1.90f, 0.15f, 0.15f) * std::sin(kTau * 3.0f * (t - 0.55f));
    const float round = kTau * Clamp((t - 2.15f) / 0.90f, 0.0f, 2.0f);
    const Vec3 mouth{-2.5f, 40.5f + 1.2f * lick, 22.5f}, cheek{14.5f + 2.0f * std::sin(round), 41.0f + 6.0f * std::cos(round), 17.0f};
    m.paw[0] = m.paw[0] + Lerp(mouth, cheek, rub) * up;
    m.hang[0] = up * (1.0f - rub);
    m.pitch += (13.0f * up - 3.5f * lick) * kDegToRad;
    m.yaw += (9.0f * (up - rub) - 6.0f * rub) * kDegToRad;
    m.roll += (-6.0f * (up - rub) - (13.0f + 4.0f * std::cos(round)) * rub) * kDegToRad;
    m.head = m.head + Vec3{1.4f * up, -3.2f * up - 0.6f * lick, 1.6f * up};
    m.body = m.body + Vec3{-0.9f, -0.6f, 0.0f} * up;
    m.ear[0] = m.ear[0] + Vec2{0.18f, 0.34f} * (rub * (0.6f + 0.4f * std::cos(round)));
    m.face.eyeHappy = Glide(t, 0.35f, 4.05f, 0.20f, 0.25f);
    m.face.eyeOpen *= 1.0f - Blink(t, 4.55f);
}

// Happy feet: a little dance on the front paws, only while he stands.
inline void Dance(Rest& m, float t) {
    float rock = 0.0f, up = 0.0f;
    for (int i = 0; i < 6; ++i) {
        const float at = 0.15f + 0.27f * static_cast<float>(i), lift = Glide(t, at, at + 0.13f, 0.13f, 0.13f);
        const size_t n = static_cast<size_t>(i % 2);
        m.paw[n] = m.paw[n] + Vec3{0.0f, 8.0f, 2.2f} * lift;
        rock += (n == 0 ? -1.0f : 1.0f) * lift;
        up += lift;
    }
    const float glad = Glide(t, 0.25f, 1.70f, 0.20f, 0.25f);
    m.body = m.body + Vec3{0.9f * rock, 0.7f * up, 0.0f};
    m.roll -= 5.0f * rock * kDegToRad;
    m.pitch -= 6.0f * glad * kDegToRad;
    m.head.y += 1.0f * glad;
    m.face.eyeHappy = glad;
}

inline constexpr float kDownSeconds = 1.3f, kUpSeconds = 1.15f;

// Sitting down: the back feet step in one after the other, he lowers himself and lands softly, then tidies his front paws.
inline void SitDown(Rest& m, float t) {
    const auto step = [&](size_t n, float at, float seconds, float high) {
        const float u = Clamp((t - at) / seconds, 0.0f, 1.0f);
        m.foot[n] = Smoothstep(0.0f, 1.0f, u);
        m.step[n] = high * std::sin(kPi * u);
    };
    step(2, 0.12f, 0.26f, 4.0f);
    step(3, 0.30f, 0.26f, 4.0f);
    step(0, 0.68f, 0.18f, 2.4f);
    step(1, 0.82f, 0.18f, 2.4f);
    m.down = Smoothstep(0.14f, 0.62f, t);
    m.headDown = Clamp(Spring(t - 0.16f, 0.85f), 0.0f, 1.2f);
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].down = Spring(TailTime(t, 0.8f * AlongTail(i)) - 0.16f, 1.05f);
    const float land = Glide(t, 0.52f, 0.60f, 0.10f, 0.28f), ready = Glide(t, 0.0f, 0.16f, 0.16f, 0.22f);
    m.body.y -= 1.7f * land + 0.8f * ready;
    m.head.y -= 1.4f * land;
    m.pitch += (5.0f * ready + 5.0f * land) * kDegToRad;
    for (Vec2& e : m.ear) e = e + Vec2{0.20f * land, 0.12f * land};
    m.face.eyeOpen *= 1.0f - Blink(t, 0.50f);
}

// Getting up: the front paws go out, he leans forward, and the back feet step back one after the other.
inline void StandUp(Rest& m, float t) {
    const auto step = [&](size_t n, float at, float seconds, float high) {
        const float u = Clamp((t - at) / seconds, 0.0f, 1.0f);
        m.foot[n] = 1.0f - Smoothstep(0.0f, 1.0f, u);
        m.step[n] = high * std::sin(kPi * u);
    };
    step(0, 0.06f, 0.17f, 2.4f);
    step(1, 0.18f, 0.17f, 2.4f);
    step(2, 0.32f, 0.25f, 4.0f);
    step(3, 0.49f, 0.25f, 4.0f);
    m.down = 1.0f - Smoothstep(0.24f, 0.72f, t);
    m.headDown = 1.0f - Clamp(Spring(t - 0.18f, 0.85f), 0.0f, 1.2f);
    for (size_t i = 1; i < m.tail.size(); ++i) m.tail[i].down = 1.0f - Spring(TailTime(t, 0.7f * AlongTail(i)) - 0.14f, 1.20f);
    const float lean = Glide(t, 0.05f, 0.34f, 0.26f, 0.34f), stretch = Glide(t, 0.62f, 0.78f, 0.16f, 0.28f);
    m.body = m.body + Vec3{0.0f, 1.0f * stretch - 0.6f * lean, 2.2f * lean};
    m.pitch += (6.0f * lean - 4.0f * stretch) * kDegToRad;
    m.face.eyeOpen *= 1.0f - Blink(t, 0.10f);
}

inline void Seat(Rest& m) {
    m.down = m.headDown = 1.0f;
    m.foot.fill(1.0f);
    for (TailBit& b : m.tail) b.down = 1.0f;
}

// Adds one small thing, t seconds after it began.
inline void Do(Rest& m, int act, float t) {
    if (act == kTilt) Tilt(m, t);
    if (act == kFlick) Flick(m, t);
    if (act == kSmile) Smile(m, t);
    if (act == kLook) Look(m, t);
    if (act == kWash) Wash(m, t);
    if (act == kDance) Dance(m, t);
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        const TailBit b = TailOf(act, TailTime(t, s), s);
        m.tail[i].side += b.side;
        m.tail[i].lift += b.lift;
        m.tail[i].hook += b.hook;
        m.tail[i].tall += b.tall;
    }
}

// What never stops: breathing, the tail and little blinks.
inline void Alive(Rest& m, float t) {
    // Breathing starts low in his body and reaches his head a moment later.
    const auto breath = [&](float late) { return 0.5f - 0.5f * std::cos(kTau * (t / 3.3f - late)); };
    m.breath = breath(0.0f);
    m.head.y += 2.0f * breath(0.09f);
    m.pitch -= 1.6f * breath(0.13f) * kDegToRad;
    m.head.x += 0.5f * std::sin(kTau * t / 7.1f);
    m.roll += 1.4f * std::sin(kTau * t / 7.1f - 0.5f) * kDegToRad;
    m.body.x += 0.9f * (1.0f - Clamp(m.down, 0.0f, 1.0f)) * std::sin(kTau * t / 7.1f + 0.6f);   // standing, his weight goes from foot to foot
    for (size_t i = 1; i < m.tail.size(); ++i) {
        const float s = AlongTail(i);
        const TailBit b = TailAlone(TailTime(t, s), s, m.tail[i].down);
        m.tail[i].side += b.side;
        m.tail[i].lift += b.lift;
        m.tail[i].hook += b.hook;
        m.tail[i].tall += b.tall;
    }
    // Little blinks in between, when his eyes are not busy; sometimes two.
    const int beat = static_cast<int>(std::floor(t / 3.7f));
    const float when = 0.6f + 2.0f * Chance(beat + 500), now = t - static_cast<float>(beat) * 3.7f;
    float shut = Blink(now, when);
    if (Chance(beat + 900) < 0.25f) shut = std::max(shut, Blink(now, when + 0.30f));
    m.face.eyeOpen *= 1.0f - shut * (1.0f - m.face.eyeHappy);
}

// The five small things he does standing, and the five he does sitting, in the order of this round.
using Round = std::array<int, 5>;
inline Round OrderOf(bool sitting, int round) {
    const auto mixed = [&](int n) {
        Round o = sitting ? Round{kTilt, kFlick, kSmile, kLook, kWash} : Round{kLook, kDance, kTilt, kFlick, kSmile};
        for (int i = 4; i > 0 && n > 0; --i) {
            const int j = std::min(i, static_cast<int>(Chance(n * 8 + i + (sitting ? 0 : 4000)) * static_cast<float>(i + 1)));
            std::swap(o[static_cast<size_t>(i)], o[static_cast<size_t>(j)]);
        }
        return o;
    };
    Round o = mixed(round);
    if (round > 0 && o.front() == mixed(round - 1).back()) std::swap(o[0], o[1]);   // not the same one twice
    return o;
}
inline constexpr float kPause = 2.6f;   // the usual pause between two things
inline float RoundSeconds(bool sitting) {
    float all = 5.0f * kPause + kTailAfter;
    for (const int act : OrderOf(sitting, 0)) all += kActSeconds[static_cast<size_t>(act)];
    return all;
}

// The small things of one round, t seconds after the round began; only those that are over before end.
inline void Things(Rest& m, bool sitting, int round, float t, float end = 1e9f) {
    float from = 0.0f;
    const Round order = OrderOf(sitting, round);
    for (size_t i = 0; i < order.size(); ++i) {
        const float wait = from + kPause * (0.55f + 0.45f * Chance(round * 8 + static_cast<int>(i) + 1000)), length = kActSeconds[static_cast<size_t>(order[i])];
        if (t >= wait && t < wait + length + kTailAfter && wait + length + kTailAfter <= end) Do(m, order[i], t - wait);
        from += length + kPause;
    }
}

// Standing, or sitting, for as long as you like, t seconds after he began.
inline Rest Stay(bool sitting, float t) {
    Rest m{};
    if (sitting) Seat(m);
    const float all = RoundSeconds(sitting);
    const int round = static_cast<int>(std::floor(t / all));
    Things(m, sitting, round, t - static_cast<float>(round) * all);
    Alive(m, t);
    return m;
}

// His whole idle: he stands for a while, sits down, sits for a good while, gets up, and so on. It never stops and never jumps.
inline Rest Idle(float t) {
    constexpr float kStand = 12.0f;
    const float sit = RoundSeconds(true), all = kStand + kDownSeconds + sit + kUpSeconds;
    const int round = static_cast<int>(std::floor(t / all));
    float at = t - static_cast<float>(round) * all;
    Rest m{};
    if (at < kStand) {
        Things(m, false, round, at, kStand);
    } else if ((at -= kStand) < kDownSeconds) {
        SitDown(m, at);
    } else if ((at -= kDownSeconds) < sit) {
        Seat(m);
        Things(m, true, round, at);
    } else {
        StandUp(m, at - sit);
    }
    Alive(m, t);
    return m;
}

// Hovering, nothing of him touches the floor: one soft shadow lies there alone.
inline void ShadeUnderLoaf(uint32_t* pixels, int w, int h, float yaw, const Rest& m, const RenderOpts& o) {
    if (m.loaf <= 0.0f || !o.drawShadow) return;
    const float inv = 1.0f / std::max(o.scale, 1e-4f), small = 1.0f - 0.012f * m.aloft, sn = std::sin(yaw), cs = std::cos(yaw);
    for (int y = 0; y < h; ++y) for (int x = 0; x < w; ++x) {
        const float u = (static_cast<float>(x) + 0.5f - o.originX) * inv, v = (static_cast<float>(y) + 0.5f - o.originY) * inv / kSinE;
        const float d = FastHypot((u * cs - v * sn) / (14.0f * small), (u * sn + v * cs) / (23.0f * small));
        if (d < 1.2f) BlendPremul(pixels[y * w + x], 0, 0, 0, 0.17f * m.loaf * (1.0f - Smoothstep(0.55f, 1.2f, d)));
    }
}

inline void RenderRest(uint32_t* pixels, int w, int h, float yaw, const Rest& m, const RenderOpts& opts) {
    thread_local Shapes shapes;
    FourLeg c = Shape(yaw, yaw + m.yaw);
    c.head.melt *= 1.0f - 0.5f * Clamp(m.down, 0.0f, 1.0f);   // sitting, his chin is right above his chest: keep its line whole
    shapes.Begin(yaw);
    shapes.Lifted(kLegFL, m.paw[0].y > 9.0f || m.tread[0].y > 15.0f);
    shapes.Lifted(kLegFR, m.paw[1].y > 9.0f || m.tread[1].y > 15.0f);
    ShadeUnderLoaf(pixels, w, h, yaw, m, opts);
    Draw(pixels, w, h, shapes, c, StanceOf(c, m), m.face, opts);
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
