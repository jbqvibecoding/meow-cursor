#pragma once

// What every Dotkin creature is built on: the numbers of a pose, how the camera sees an egg, the grid of distances, and the
// strokes everything is drawn with. creature_base.hpp makes the flat look out of it.

#include "cat_math.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

#if defined(_M_X64) || defined(__SSE2__)
#include <emmintrin.h>
#endif

namespace cat {

struct LimbTarget {
    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;
    float curl = 0.0f;
};

struct Pose {
    Vec3 rootPos{0.0f, 0.0f, 0.0f};
    float rootYaw = -0.785398f;  // -45 deg hero angle
    float rootPitch = 0.0f;
    float rootRoll = 0.0f;
    float rootPivotY = 0.0f;
    float squashY = 1.0f;

    Vec3 pelvis{0.0f, 27.5f, -16.0f};
    float pelvisRoll = 0.0f;
    Vec3 chest{0.0f, 29.0f, 14.0f};
    float chestRoll = 0.0f;

    Vec3 head{0.0f, 52.5f, 23.0f};
    float headYaw = 0.0f;
    float headPitch = 0.0f;
    float headRoll = 0.0f;

    float earPitchL = 0.0f, earSplayL = 0.0f;
    float earPitchR = 0.0f, earSplayR = 0.0f;

    LimbTarget legFL{9.6f, 0.0f, 16.8f, 0.0f};
    LimbTarget legFR{-9.6f, 0.0f, 16.8f, 0.0f};
    LimbTarget legBL{9.6f, 0.0f, -16.8f, 0.0f};
    LimbTarget legBR{-9.6f, 0.0f, -16.8f, 0.0f};

    float tailLift = 48.0f * kDegToRad;
    float tailSide = 0.0f;
    float tailCurlUp = 54.0f * kDegToRad;
    float tailCurlSide = 0.0f;
    float tailWave = 0.0f;
    float tailPhase = 0.0f;
    float tailGround = 1.0f;

    float eyeOpen = 1.0f;
    float eyeHappy = 0.0f;
    float eyeDizzy = 0.0f;
    float eyeLookX = 0.0f;
    float eyeLookY = 0.0f;
    float eyePhase = 0.0f;

    float spinnerAlpha = 0.0f;
    float spinnerPhase = 0.0f;

    float shadowAlpha = 1.0f;
    float shadowScale = 1.0f;

    float fxZzz = 0.0f;
    float fxHearts = 0.0f;
    float fxStars = 0.0f;
    float fxPurr = 0.0f;
    float fxImpactL = 0.0f;
    float fxImpactR = 0.0f;
    float fxPhase = 0.0f;
};

namespace rig {

// Proportions (cat-local units; standing cat ~100 units tall including ears)
constexpr float kHeadScale = 0.80f;
constexpr float kHeadPull = 0.85f;
constexpr float kSkullRx = 26.0f;
constexpr float kSkullRy = 20.0f;
constexpr float kSkullRz = 21.5f;

constexpr float kUpperArm = 10.6f;
constexpr float kForeArm = 10.6f;
constexpr float kThigh = 11.6f;
constexpr float kShin = 11.2f;

constexpr int kTailSegs = 12;
constexpr float kTailLen = 52.0f;
constexpr float kTailR0 = 4.5f;
constexpr float kTailR1 = 1.75f;

constexpr float kEarTipX = 15.4f;
constexpr float kEarTipY = 40.8f;
constexpr float kEarTipZ = -2.4f;
constexpr float kEarHeight = 25.0f;

inline float TailRadius(float idx) {
    float u = Clamp(idx / static_cast<float>(kTailSegs), 0.0f, 1.0f);
    return Lerp(kTailR0, kTailR1, std::pow(u, 0.9f));
}

struct EarSliceLocal {
    float x, y, z;
    float hw, th;
    float pitchRad, rollRad;
};

inline EarSliceLocal EvalEarLocal(float side, float pitch, float splay, float d) {
    auto leaf = [](float dist, float amp, float power) -> float {
        float u = std::min(dist / 34.0f, 1.0f);
        return amp * std::pow(std::max(0.0f, 1.0f - std::pow(1.0f - u, power)), 0.86f);
    };
    float outerW = 1.0f + leaf(d, 10.3f, 1.9f);
    float innerW = 1.0f + leaf(d, 12.4f, 1.6f);
    float thick = 1.0f + leaf(d, 9.4f, 1.5f);

    float w = Smoothstep(-34.0f, -10.0f, -d);
    float x = kEarTipX + 0.5f * (outerW - innerW);
    float y = kEarTipY - d;
    float z = kEarTipZ + 0.06f * d;

    constexpr float kPx = 15.0f;
    constexpr float kPy = 13.0f;
    constexpr float kPz = -2.0f;
    float a = -pitch * w;
    float b = -splay * w;

    float dx = x - kPx;
    float dy = y - kPy;
    float dz = z - kPz;
    float ca = std::cos(a), sa = std::sin(a);
    float dy1 = dy * ca - dz * sa;
    float dz1 = dy * sa + dz * ca;
    dy = dy1;
    dz = dz1;

    float cb = std::cos(b), sb = std::sin(b);
    float dx2 = dx * cb - dy * sb;
    float dy2 = dx * sb + dy * cb;
    dx = dx2;
    dy = dy2;

    return {side * (kPx + dx), kPy + dy, kPz + dz, 0.5f * (outerW + innerW), thick, a, side * b};
}

}  // namespace rig

struct RootTransform {
    Vec3 origin{};
    float yaw = 0.0f;
    float pitch = 0.0f;
    float roll = 0.0f;
    float pivotY = 0.0f;
    float sq = 1.0f;
    float kx = 1.0f;
    float lift = 0.0f;

    Vec3 Dir(const Vec3& d) const {
        return RotateRPY(d.x, d.y, d.z, roll, pitch, yaw);
    }
    Vec3 Vec(const Vec3& d) const {
        return RotateRPY(d.x * kx, d.y * sq, d.z * kx, roll, pitch, yaw);
    }
    Vec3 Pt(const Vec3& p) const {
        Vec3 q = RotateRPY(p.x * kx, p.y * sq - pivotY, p.z * kx, roll, pitch, yaw);
        return {q.x + origin.x, q.y + pivotY + origin.y + lift, q.z + origin.z};
    }
};

struct SolvedLeg {
    Vec3 hip;
    Vec3 knee;
    Vec3 paw;
    Vec3 foot;
    Vec3 localDir;
    float side = 1.0f;
    bool front = true;
};

struct SolvedSkeleton {
    RootTransform frame;
    Vec3 root;
    Vec3 pelvis;
    Vec3 midCtrl;
    Vec3 chest;
    Vec3 neckCtrl;
    Vec3 head;
    Vec3 headAxisX;
    Vec3 headAxisY;
    Vec3 headAxisZ;
    Vec3 backDir;
    float spineLen = 28.0f;
    float upright = 0.0f;

    Vec3 earLTip;
    Vec3 earRTip;
    std::array<SolvedLeg, 4> legs;  // 0=FL, 1=FR, 2=BL, 3=BR
    std::array<Vec3, rig::kTailSegs + 1> tail;

    Vec3 HeadPt(float lx, float ly, float lz) const {
        return {
            head.x + headAxisX.x * lx + headAxisY.x * ly + headAxisZ.x * lz,
            head.y + headAxisX.y * lx + headAxisY.y * ly + headAxisZ.y * lz,
            head.z + headAxisX.z * lx + headAxisY.z * ly + headAxisZ.z * lz,
        };
    }
};

inline SolvedSkeleton SolveSkeleton(const Pose& p) {
    SolvedSkeleton sk{};
    sk.frame.origin = p.rootPos;
    sk.frame.yaw = p.rootYaw;
    sk.frame.pitch = p.rootPitch;
    sk.frame.roll = p.rootRoll;
    sk.frame.pivotY = p.rootPivotY;
    sk.frame.sq = Clamp(p.squashY, 0.45f, 1.85f);
    sk.frame.kx = 1.0f / std::sqrt(sk.frame.sq);
    sk.frame.lift = 0.0f;

    const Vec3 pel = p.pelvis;
    const Vec3 che = p.chest;
    const Vec3 sv = che - pel;
    const Vec3 sd = Normalize(sv, {0.0f, 0.0f, 1.0f});
    const float sl = Length(sv);
    const float up = Smoothstep(0.05f, 0.85f, sd.y);

    const Vec3 head2 = Normalize({sv.x, 0.0f, std::max(sv.z, -6.0f) + 9.0f + 6.0f * up}, {0.0f, 0.0f, 1.0f});
    const Vec3 lat{head2.z, 0.0f, -head2.x};

    auto placeJoint = [&](const Vec3& o, float side, float latDist, float downDist, float fwdDist, float roll) -> Vec3 {
        float c = std::cos(roll), s = std::sin(roll);
        float a = side * latDist;
        float b = -downDist;
        float rx = a * c - b * s;
        float ry = a * s + b * c;
        return Vec3{o.x, o.y + ry, o.z} + lat * rx + head2 * fwdDist;
    };

    Vec3 back{-head2.x * up, 1.0f - up, -head2.z * up};
    back = Normalize(back - sd * Dot(back, sd), {0.0f, 1.0f, 0.0f});
    const float arch = Clamp(1.5f + (28.0f - sl) * 0.35f, -2.0f, 7.0f);
    const Vec3 midLocal = Lerp(pel, che, 0.5f) + back * arch;

    // Keep torso clear of the floor even during deep roll/pitch
    const float minTorsoY = std::min(sk.frame.Pt(pel).y - p.rootPos.y, sk.frame.Pt(che).y - p.rootPos.y);
    sk.frame.lift = std::max(0.0f, 8.0f - minTorsoY);

    // Head basis in world space
    auto hTurn = [&](float x, float y, float z) -> Vec3 {
        return RotateRPY(x, y, z, p.headRoll, p.headPitch, p.headYaw);
    };
    sk.headAxisX = sk.frame.Vec(hTurn(rig::kHeadScale, 0.0f, 0.0f));
    sk.headAxisY = sk.frame.Vec(hTurn(0.0f, rig::kHeadScale, 0.0f));
    sk.headAxisZ = sk.frame.Vec(hTurn(0.0f, 0.0f, rig::kHeadScale));

    sk.head = sk.frame.Pt(Lerp(che, p.head, rig::kHeadPull));
    const float headDrop = std::sqrt(
        (sk.headAxisX.y * rig::kSkullRx) * (sk.headAxisX.y * rig::kSkullRx) +
        (sk.headAxisY.y * rig::kSkullRy) * (sk.headAxisY.y * rig::kSkullRy) +
        (sk.headAxisZ.y * rig::kSkullRz) * (sk.headAxisZ.y * rig::kSkullRz));
    sk.head.y += std::max(0.0f, headDrop - (sk.head.y - p.rootPos.y));

    // Solve 4 legs
    auto solveLeg = [&](int idx, float side, bool front, const LimbTarget& T) {
        Vec3 hip = front
            ? placeJoint(che, side, 8.6f, 5.0f + 1.0f * up, 1.0f + 9.5f * up, p.chestRoll)
            : placeJoint(pel, side, 9.2f + 2.0f * up, 5.0f - 4.0f * up, 2.5f * up, p.pelvisRoll);
        float lift = Smoothstep(4.0f, 16.0f, T.y);
        float curl = Clamp(T.curl, 0.0f, 1.0f);
        Vec3 flatDir = Normalize(Vec3{0.1f * side, 0.0f, 1.0f} + head2 * 0.6f, {0.0f, 0.0f, 1.0f});
        Vec3 ankleTarget{T.x, T.y + 4.6f, T.z};

        Vec3 nd = Normalize(ankleTarget - hip, {0.0f, -1.0f, 0.0f});
        Vec3 hinge = Cross(nd, lat);
        float g = front ? -1.0f : 1.0f;
        float sideDot = Dot(nd, lat);
        Vec3 pole = hinge * g + (front ? Vec3{0.0f, 1.0f, 0.0f} : head2) * (0.7f * g * sideDot * sideDot) + lat * (0.28f * side);

        IkResult ik = front
            ? SolveTwoBoneIK(hip, ankleTarget, rig::kUpperArm, rig::kForeArm, pole)
            : SolveTwoBoneIK(hip, ankleTarget, rig::kThigh, rig::kShin, pole);

        Vec3 lowerDir = Normalize(ik.paw - ik.knee, {0.0f, -1.0f, 0.0f});
        Vec3 reachDir = Normalize(lowerDir + head2 * (front ? 0.9f : 0.0f), flatDir);
        Vec3 dir = Normalize(Lerp(flatDir, reachDir, lift * 0.85f), flatDir);
        dir = Normalize(Lerp(dir, {0.0f, -1.0f, -0.25f}, curl * 0.8f), flatDir);
        Vec3 footLocal = ik.paw + dir * 1.8f;
        footLocal.y -= 0.2f;

        sk.legs[idx] = {
            sk.frame.Pt(hip),
            sk.frame.Pt(ik.knee),
            sk.frame.Pt(ik.paw),
            sk.frame.Pt(footLocal),
            dir,
            side,
            front,
        };
    };
    solveLeg(0, 1.0f, true, p.legFL);
    solveLeg(1, -1.0f, true, p.legFR);
    solveLeg(2, 1.0f, false, p.legBL);
    solveLeg(3, -1.0f, false, p.legBR);

    // Solve 12-segment parallel-transport tail with smooth ground clamp
    const float segLen = rig::kTailLen / static_cast<float>(rig::kTailSegs);
    Vec3 td{-head2.x * std::cos(p.tailLift), std::sin(p.tailLift), -head2.z * std::cos(p.tailLift)};
    Vec3 tu{head2.x * std::sin(p.tailLift), std::cos(p.tailLift), head2.z * std::sin(p.tailLift)};
    td = RotateAxis(td, {0.0f, 1.0f, 0.0f}, -p.tailSide);
    tu = RotateAxis(tu, {0.0f, 1.0f, 0.0f}, -p.tailSide);
    Vec3 tBase = pel - sd * (9.0f + up) - head2 * (3.0f + 7.0f * up) + back * (3.0f * (1.0f - up));
    td = sk.frame.Dir(td);
    tu = sk.frame.Dir(tu);

    const float flr = p.rootPos.y;
    const float gnd = Clamp(p.tailGround, 0.0f, 1.0f);
    sk.tail[0] = sk.frame.Pt(tBase);
    if (gnd > 0.0f) {
        sk.tail[0].y = std::max(sk.tail[0].y, Lerp(sk.tail[0].y, flr + rig::TailRadius(0.0f), gnd));
    }

    Vec3 initHoriz = sk.frame.Dir(RotateAxis({-head2.x, 0.0f, -head2.z}, {0.0f, 1.0f, 0.0f}, -p.tailSide));
    float ihLen = FastHypot(initHoriz.x, initHoriz.z);
    float phx = (ihLen > 0.05f) ? (initHoriz.x / ihLen) : 0.0f;
    float phz = (ihLen > 0.05f) ? (initHoriz.z / ihLen) : 1.0f;

    float wPrev = 0.0f;
    for (int i = 1; i <= rig::kTailSegs; ++i) {
        Vec3 ts = Cross(tu, td);
        float k = static_cast<float>(i) / static_cast<float>(rig::kTailSegs);
        float w = p.tailWave * std::sin(p.tailPhase - 3.6f * k) * (0.15f + 0.85f * k);
        float bs = p.tailCurlSide / static_cast<float>(rig::kTailSegs) + (w - wPrev);
        float bu = p.tailCurlUp / static_cast<float>(rig::kTailSegs);
        wPrev = w;

        Vec3 d1 = Normalize(td - ts * std::tan(Clamp(bs, -1.2f, 1.2f)), td);
        float cbu = std::cos(bu), sbu = std::sin(bu);
        Vec3 d2 = d1 * cbu + tu * sbu;
        tu = Normalize(tu - d1 * (sbu / std::max(0.2f, cbu)), {0.0f, 1.0f, 0.0f});
        td = Normalize(d2, td);
        tu = Normalize(tu - td * Dot(tu, td), {0.0f, 1.0f, 0.0f});

        Vec3 prevPt = sk.tail[i - 1];
        Vec3 q = prevPt + td * segLen;
        float fy = flr + rig::TailRadius(static_cast<float>(i));
        if (gnd > 0.0f && q.y < fy) {
            Vec3 q0 = q;
            Vec3 u0 = tu;
            float push = std::min(1.0f, (fy - q.y) / segLen);
            float ny = Lerp(q.y, fy, gnd);
            float dy = Clamp(ny - prevPt.y, -segLen, segLen);
            float want = std::sqrt(std::max(0.05f, segLen * segLen - dy * dy));
            float align = std::max(0.0f, 0.45f - (td.x * phx + td.z * phz));
            float hx = td.x + phx * align;
            float hz = td.z + phz * align;
            float hl = std::max(FastHypot(hx, hz), 1e-5f);
            hx /= hl;
            hz /= hl;
            q = {prevPt.x + hx * want, ny, prevPt.z + hz * want};
            td = Normalize(q - prevPt, td);
            tu = tu + Vec3{0.0f, 3.0f * push * gnd, 0.0f};
            tu = Normalize(tu - td * Dot(tu, td), {0.0f, 1.0f, 0.0f});
            if (gnd < 1.0f) {
                q = Lerp(q0, q, gnd);
                td = Normalize(q - prevPt, td);
                tu = Lerp(u0, tu, gnd);
                tu = Normalize(tu - td * Dot(tu, td), u0);
            }
        }
        float hl = FastHypot(td.x, td.z);
        float nx = phx * (1.0f - hl) + td.x;
        float nz = phz * (1.0f - hl) + td.z;
        float nm = std::max(FastHypot(nx, nz), 1e-5f);
        phx = nx / nm;
        phz = nz / nm;
        sk.tail[i] = q;
    }

    sk.root = p.rootPos;
    sk.pelvis = sk.frame.Pt(pel);
    sk.midCtrl = sk.frame.Pt(midLocal);
    sk.chest = sk.frame.Pt(che);
    sk.neckCtrl = sk.frame.Pt(che + sd * 6.0f);
    sk.backDir = sk.frame.Dir(back);
    sk.spineLen = sl;
    sk.upright = up;

    rig::EarSliceLocal eLT = rig::EvalEarLocal(1.0f, p.earPitchL, p.earSplayL, 0.0f);
    rig::EarSliceLocal eRT = rig::EvalEarLocal(-1.0f, p.earPitchR, p.earSplayR, 0.0f);
    sk.earLTip = sk.HeadPt(eLT.x, eLT.y, eLT.z);
    sk.earRTip = sk.HeadPt(eRT.x, eRT.y, eRT.z);
    return sk;
}

namespace clips {

// Standing: what every movement of a pose is measured from.
inline Pose StandBase() {
    Pose p{};
    p.rootYaw = 0.0f;
    p.pelvis = {0.0f, 28.0f, -16.5f};
    p.chest = {0.0f, 29.5f, 14.0f};
    p.head = {0.0f, 53.0f, 23.0f};
    p.legFL = {10.0f, 0.0f, 17.0f, 0.0f};
    p.legFR = {-10.0f, 0.0f, 17.0f, 0.0f};
    p.legBL = {10.0f, 0.0f, -17.0f, 0.0f};
    p.legBR = {-10.0f, 0.0f, -17.0f, 0.0f};
    p.tailLift = 50.0f * kDegToRad;
    p.tailCurlUp = 55.0f * kDegToRad;
    return p;
}

}  // namespace clips

namespace creature { struct Outfit; }

struct RenderOpts {
    float originX = 120.0f;
    float originY = 158.0f;
    float scale = 0.65f;
    bool drawShadow = true;
    bool drawOutline = true;
    bool drawRims = true;
    bool drawFx = true;
    const creature::Outfit* wear = nullptr;   // what it has on, see creature_wear.hpp
};

namespace detail {

constexpr int kPartBody = 0;
constexpr int kPartLegFL = 1;
constexpr int kPartLegFR = 2;
constexpr int kPartLegBL = 3;
constexpr int kPartLegBR = 4;
constexpr int kPartTail = 5;
constexpr int kPartSkull = 6;
constexpr int kPartEarL = 7;
constexpr int kPartEarR = 8;
constexpr int kNumParts = 9;

constexpr float kGridPad = 7.0f;
constexpr float kFarDist = 30.0f;
constexpr float kOutlineCatUnits = 3.1f;

// ---- Four numbers at once. Every 64-bit PC can do this (SSE2), so there is no slower way for old ones. The second half
// is the same for the web build. Each lane does exactly what the plain float code would do.
#if defined(_M_X64) || defined(__SSE2__)
#if defined(_MSC_VER)
#define F4_INLINE __forceinline
#else
#define F4_INLINE inline
#endif
struct F4 {
    __m128 v;
    F4() : v(_mm_setzero_ps()) {}
    F4(__m128 x) : v(x) {}
    F4(float x) : v(_mm_set1_ps(x)) {}
    F4(float a, float b, float c, float d) : v(_mm_setr_ps(a, b, c, d)) {}
};
F4_INLINE F4 Load(const float* p) { return _mm_loadu_ps(p); }
F4_INLINE void Store(float* p, F4 a) { _mm_storeu_ps(p, a.v); }
F4_INLINE F4 operator+(F4 a, F4 b) { return _mm_add_ps(a.v, b.v); }
F4_INLINE F4 operator-(F4 a, F4 b) { return _mm_sub_ps(a.v, b.v); }
F4_INLINE F4 operator*(F4 a, F4 b) { return _mm_mul_ps(a.v, b.v); }
F4_INLINE F4 operator/(F4 a, F4 b) { return _mm_div_ps(a.v, b.v); }
F4_INLINE F4 Min(F4 a, F4 b) { return _mm_min_ps(a.v, b.v); }
F4_INLINE F4 Max(F4 a, F4 b) { return _mm_max_ps(a.v, b.v); }
F4_INLINE F4 Root(F4 a) { return _mm_sqrt_ps(a.v); }
// Masks: every lane is all ones or all zeros.
F4_INLINE F4 operator<(F4 a, F4 b) { return _mm_cmplt_ps(a.v, b.v); }
F4_INLINE F4 operator>(F4 a, F4 b) { return _mm_cmpgt_ps(a.v, b.v); }
F4_INLINE F4 operator>=(F4 a, F4 b) { return _mm_cmpge_ps(a.v, b.v); }
F4_INLINE F4 operator&(F4 a, F4 b) { return _mm_and_ps(a.v, b.v); }
F4_INLINE F4 operator|(F4 a, F4 b) { return _mm_or_ps(a.v, b.v); }
F4_INLINE F4 Not(F4 mask, F4 a) { return _mm_andnot_ps(mask.v, a.v); }   // a, where mask is not
F4_INLINE int Bits(F4 mask) { return _mm_movemask_ps(mask.v); }          // one bit for each lane; also: which ones are below zero
// The first three numbers of four places in memory, as three times four.
F4_INLINE void Three(const float* a, const float* b, const float* c, const float* d, F4& x, F4& y, F4& z) {
    const __m128 p = _mm_load_ps(a), q = _mm_load_ps(b), r = _mm_load_ps(c), s = _mm_load_ps(d);
    const __m128 lo = _mm_unpacklo_ps(p, q), hi = _mm_unpacklo_ps(r, s);
    x = _mm_movelh_ps(lo, hi);
    y = _mm_movehl_ps(hi, lo);
    z = _mm_movelh_ps(_mm_unpackhi_ps(p, q), _mm_unpackhi_ps(r, s));
}
#else
#define F4_INLINE inline
typedef float Lanes __attribute__((vector_size(16)));
typedef int32_t Marks __attribute__((vector_size(16)));
struct F4 {
    Lanes v;
    F4() : v{0, 0, 0, 0} {}
    F4(Lanes x) : v(x) {}
    F4(float x) : v{x, x, x, x} {}
    F4(float a, float b, float c, float d) : v{a, b, c, d} {}
};
F4_INLINE F4 Load(const float* p) { return {p[0], p[1], p[2], p[3]}; }
F4_INLINE void Store(float* p, F4 a) { for (int i = 0; i < 4; ++i) p[i] = a.v[i]; }
F4_INLINE F4 operator+(F4 a, F4 b) { return a.v + b.v; }
F4_INLINE F4 operator-(F4 a, F4 b) { return a.v - b.v; }
F4_INLINE F4 operator*(F4 a, F4 b) { return a.v * b.v; }
F4_INLINE F4 operator/(F4 a, F4 b) { return a.v / b.v; }
F4_INLINE F4 operator<(F4 a, F4 b) { return F4((Lanes)(a.v < b.v)); }
F4_INLINE F4 operator>(F4 a, F4 b) { return F4((Lanes)(a.v > b.v)); }
F4_INLINE F4 operator>=(F4 a, F4 b) { return F4((Lanes)(a.v >= b.v)); }
F4_INLINE F4 operator&(F4 a, F4 b) { return F4((Lanes)((Marks)a.v & (Marks)b.v)); }
F4_INLINE F4 operator|(F4 a, F4 b) { return F4((Lanes)((Marks)a.v | (Marks)b.v)); }
F4_INLINE F4 Not(F4 mask, F4 a) { return F4((Lanes)(~(Marks)mask.v & (Marks)a.v)); }
F4_INLINE F4 Min(F4 a, F4 b) { const F4 m = a < b; return (m & a) | Not(m, b); }
F4_INLINE F4 Max(F4 a, F4 b) { const F4 m = a > b; return (m & a) | Not(m, b); }
F4_INLINE F4 Root(F4 a) { return {std::sqrt(a.v[0]), std::sqrt(a.v[1]), std::sqrt(a.v[2]), std::sqrt(a.v[3])}; }
F4_INLINE int Bits(F4 mask) {
    const Marks m = (Marks)mask.v;
    return (m[0] < 0 ? 1 : 0) | (m[1] < 0 ? 2 : 0) | (m[2] < 0 ? 4 : 0) | (m[3] < 0 ? 8 : 0);
}
F4_INLINE void Three(const float* a, const float* b, const float* c, const float* d, F4& x, F4& y, F4& z) {
    x = {a[0], b[0], c[0], d[0]};
    y = {a[1], b[1], c[1], d[1]};
    z = {a[2], b[2], c[2], d[2]};
}
#endif
F4_INLINE F4 Pick(F4 mask, F4 yes, F4 no) { return (mask & yes) | Not(mask, no); }
F4_INLINE F4 Abs(F4 a) { return Max(a, F4(0.0f) - a); }
F4_INLINE F4 Steps(int x) { return {static_cast<float>(x), static_cast<float>(x + 1), static_cast<float>(x + 2), static_cast<float>(x + 3)}; }
F4_INLINE F4 Smooth4(float a, float b, F4 x) {   // Smoothstep, a < b
    const F4 t = Max(Min((x - F4(a)) / F4(b - a), F4(1.0f)), F4(0.0f));
    return t * t * (F4(3.0f) - F4(2.0f) * t);
}

struct EllipsoidSlice {
    uint8_t part = 0;
    float wy = 0.0f;
    float cu = 0.0f, cv = 0.0f, cw = 0.0f;
    float quu = 1.0f, quv = 0.0f, qvv = 1.0f;
    float ia = 1.0f, ib = 0.0f, ic = 1.0f;
    float gu = 0.0f, gv = 0.0f, sg = 0.0f;
    float r2 = 1.0f, rad = 1.0f;
    // Floor-projected ellipse for soft ground shadow
    float fx = 0.0f, fz = 0.0f;
    float fia = 1.0f, fib = 0.0f, fic = 1.0f;
    float fMinR = 1.0f, fMaxR = 1.0f;
};

// An egg as the camera sees it, and its shadow on the floor.
inline EllipsoidSlice MakeSlice(
    uint8_t pt, const Vec3& c,
    float xx, float xy, float xz, float yy, float yz, float zz,
    bool hasFloor, float floorY) {
    if (hasFloor) {
        float ry = std::sqrt(std::max(yy, 1e-5f));
        float h = c.y - floorY;
        if (h < ry) {
            float f = std::max(0.30f, h / ry);
            float s = std::pow(f, -0.22f);
            xy *= f * s;
            yz *= f * s;
            yy *= f * f;
            xx *= s * s;
            xz *= s * s;
            zz *= s * s;
        }
    }
    EllipsoidSlice e;
    e.part = pt;
    e.wy = c.y;
    e.cu = c.x;
    e.cv = c.z * kSinE - c.y * kCosE;
    e.cw = c.z * kCosE + c.y * kSinE;

    float a = xx;
    float b = xz * kSinE - xy * kCosE;
    float d = zz * kSinE * kSinE - 2.0f * yz * kSinE * kCosE + yy * kCosE * kCosE;
    float ev = xz * kCosE + xy * kSinE;
    float fv = zz * kSinE * kCosE + yz * (kSinE * kSinE - kCosE * kCosE) - yy * kSinE * kCosE;
    float w = zz * kCosE * kCosE + 2.0f * yz * kSinE * kCosE + yy * kSinE * kSinE;

    e.quu = a;
    e.quv = b;
    e.qvv = d;
    float det = std::max(a * d - b * b, 1e-5f);
    e.ia = d / det;
    e.ib = -b / det;
    e.ic = a / det;
    e.gu = e.ia * ev + e.ib * fv;
    e.gv = e.ib * ev + e.ic * fv;
    e.sg = std::max(0.0f, w - (e.gu * ev + e.gv * fv));
    e.r2 = a + d;
    e.rad = std::sqrt(std::max(0.5f * (a + d), 1e-5f));

    // Shadow projection onto floor plane along upper-left soft light
    constexpr float kLx = 0.34f;
    constexpr float kLz = 0.13f;
    constexpr float kLh = 34.0f;
    float hq = std::exp(-std::max(0.0f, c.y) / kLh);
    float kx = kLx * hq;
    float kz = kLz * hq;
    float hs = kLh * (1.0f - hq);
    e.fx = c.x + kLx * hs;
    e.fz = c.z + kLz * hs;
    float fxx = xx + 2.0f * kx * xy + kx * kx * yy;
    float fxz = xz + kx * yz + kz * xy + kx * kz * yy;
    float fzz = zz + 2.0f * kz * yz + kz * kz * yy;
    float fdet = std::max(fxx * fzz - fxz * fxz, 1e-5f);
    e.fia = fzz / fdet;
    e.fib = -fxz / fdet;
    e.fic = fxx / fdet;
    float fp = 0.5f * (fxx + fzz);
    float fq = FastHypot(0.5f * (fxx - fzz), fxz);
    e.fMinR = std::sqrt(std::max(0.1f, fp - fq));
    e.fMaxR = std::sqrt(std::max(0.1f, fp + fq));
    return e;
}

// The grid all distances are kept on: one field for every part and one for all of them together.
struct Grid {
    int gw = 0, gh = 0;
    float gx = 0.0f, gy = 0.0f, gs = 1.0f;
    int cap = 0;
    std::array<std::vector<float>, kNumParts> fields;
    std::vector<float> sum;
    std::vector<float> tmp;
    std::vector<int32_t> link;

    void EnsureGrid(int w, int h) {
        gw = w;
        gh = h;
        const int n = gw * gh + 8;   // a little more, so that four at once may look past the end
        if (n <= cap) return;
        cap = static_cast<int>(static_cast<float>(n) * 1.3f) + 64;
        for (std::vector<float>& f : fields) f.resize(static_cast<size_t>(cap));
        sum.resize(static_cast<size_t>(cap));
        tmp.resize(static_cast<size_t>(cap));
        link.resize(static_cast<size_t>(cap) * 2);
    }

    void SoftenField(float* f, int times, const std::array<int, 4>& box) {
        const int x0 = box[0], y0 = box[1], x1 = box[2], y1 = box[3];
        if (x1 - x0 < 2 || y1 - y0 < 2) return;
        float* const t = tmp.data();
        const F4 two(2.0f), quarter(0.25f);
        for (int iter = 0; iter < times; ++iter) {
            for (int y = y0; y <= y1; ++y) {
                const int o = y * gw + x0, e = y * gw + x1;
                t[o] = f[o];
                t[e] = f[e];
                int q = o + 1;
                for (; q + 4 <= e; q += 4) Store(t + q, (Load(f + q - 1) + two * Load(f + q) + Load(f + q + 1)) * quarter);
                for (; q < e; ++q) t[q] = (f[q - 1] + 2.0f * f[q] + f[q + 1]) * 0.25f;
            }
            for (int y = y0 + 1; y < y1; ++y) {
                const int e = y * gw + x1;
                int q = y * gw + x0;
                for (; q + 4 <= e + 1; q += 4) Store(f + q, (Load(t + q - gw) + two * Load(t + q) + Load(t + q + gw)) * quarter);
                for (; q <= e; ++q) f[q] = (t[q - gw] + 2.0f * t[q] + t[q + gw]) * 0.25f;
            }
        }
    }

    // Marching squares zero-contour tracer for clean interior rim strokes
    void TraceZeroLoops(const float* f, int smoothPasses, const std::array<int, 4>& box,
                        std::vector<std::vector<Vec2>>& outLoops) {
        outLoops.clear();
        const int n = gw * gh;
        const int x0 = box[0], y0 = box[1], x1 = box[2], y1 = box[3];
        if (y1 < y0) return;
        const int startIdx = y0 * gw * 2;
        const int endIdx = std::min(n, (y1 + 1) * gw) * 2;
        std::fill(link.begin() + startIdx, link.begin() + std::min(n + 4, (y1 + 2) * gw) * 2, -1);

        bool any = false;
        const F4 zero(0.0f);
        for (int y = y0; y < y1; ++y) {
            for (int x = x0; x < x1; ++x) {
                int q = y * gw + x;
                if (x + 4 <= x1) {   // nothing changes sign here: on to the next four
                    const F4 m0 = Load(f + q) < zero, m1 = Load(f + q + 1) < zero, m2 = Load(f + q + gw) < zero, m3 = Load(f + q + gw + 1) < zero;
                    const int a = Bits(m0 & m1 & m2 & m3), b = Bits(m0 | m1 | m2 | m3);
                    if (b == 0 || a == 15) { x += 3; continue; }
                }
                int m = (f[q] < 0.0f ? 1 : 0) |
                        (f[q + 1] < 0.0f ? 2 : 0) |
                        (f[q + gw + 1] < 0.0f ? 4 : 0) |
                        (f[q + gw] < 0.0f ? 8 : 0);
                if (m == 0 || m == 15) continue;
                any = true;
                int T = q * 2;
                int R = (q + 1) * 2 + 1;
                int B = (q + gw) * 2;
                int L = q * 2 + 1;
                switch (m) {
                    case 1: link[L] = T; break;
                    case 2: link[T] = R; break;
                    case 3: link[L] = R; break;
                    case 4: link[R] = B; break;
                    case 6: link[T] = B; break;
                    case 7: link[L] = B; break;
                    case 8: link[B] = L; break;
                    case 9: link[B] = T; break;
                    case 11: link[B] = R; break;
                    case 12: link[R] = L; break;
                    case 13: link[R] = T; break;
                    case 14: link[T] = L; break;
                    case 5: link[L] = T; link[R] = B; break;
                    case 10: link[T] = R; link[B] = L; break;
                }
            }
        }
        if (!any) return;
        for (int s = startIdx; s < endIdx; ++s) {
            if (link[s] < 0) continue;
            std::vector<Vec2> loop;
            loop.reserve(256);
            for (int e = s; e >= 0 && link[e] >= 0;) {
                int q = e >> 1;
                int dn = e & 1;
                float a = f[q];
                float b = f[dn ? (q + gw) : (q + 1)];
                float denom = b - a;
                float t = (std::abs(denom) > 1e-6f) ? Clamp(-a / denom, 0.0f, 1.0f) : 0.5f;
                int gxIdx = q % gw;
                int gyIdx = q / gw;
                loop.push_back({
                    gx + (static_cast<float>(gxIdx) + (dn ? 0.0f : t)) * gs,
                    gy + (static_cast<float>(gyIdx) + (dn ? t : 0.0f)) * gs,
                });
                int nx = link[e];
                link[e] = -1;
                e = nx;
            }
            if (loop.size() < 6) continue;
            std::vector<Vec2> nextLoop(loop.size());
            const size_t m = loop.size();
            for (int k = 0; k < smoothPasses; ++k) {
                for (size_t i = 0; i < m; ++i) {
                    const Vec2& prev = loop[i > 0 ? i - 1 : m - 1];
                    const Vec2& cur = loop[i];
                    const Vec2& nxt = loop[i + 1 < m ? i + 1 : 0];
                    nextLoop[i] = {
                        0.25f * (prev.x + 2.0f * cur.x + nxt.x),
                        0.25f * (prev.y + 2.0f * cur.y + nxt.y),
                    };
                }
                loop.swap(nextLoop);
            }
            outLoops.push_back(std::move(loop));
        }
    }
};

inline void DrawCapsuleAA(
    uint32_t* pixels, int w, int h,
    float x0, float y0, float r0,
    float x1, float y1, float r1,
    uint8_t r, uint8_t g, uint8_t b, float alpha) {
    if (alpha <= 0.005f) return;
    float pad = std::max(r0, r1) + 1.5f;
    int ix0 = std::max(0, static_cast<int>(std::floor(std::min(x0, x1) - pad)));
    int ix1 = std::min(w - 1, static_cast<int>(std::ceil(std::max(x0, x1) + pad)));
    int iy0 = std::max(0, static_cast<int>(std::floor(std::min(y0, y1) - pad)));
    int iy1 = std::min(h - 1, static_cast<int>(std::ceil(std::max(y0, y1) + pad)));

    // the same sums as SdUnevenCapsule, four pixels at a time
    const float bax = x1 - x0, bay = y1 - y0, ba2 = bax * bax + bay * bay;
    const bool dot = ba2 < 1e-6f;
    const float all = std::max(r0, r1);
    for (int y = iy0; y <= iy1; ++y) {
        const float py = static_cast<float>(y) + 0.5f, pay = py - y0;
        for (int x = ix0; x <= ix1; x += 4) {
            const F4 pax = Steps(x) + F4(0.5f) - F4(x0);
            F4 d;
            if (dot) {
                d = Root(pax * pax + F4(pay * pay)) - F4(all);
            } else {
                const F4 along = Max(Min((pax * F4(bax) + F4(pay * bay)) / F4(ba2), F4(1.0f)), F4(0.0f));
                const F4 dx = pax - F4(bax) * along, dy = F4(pay) - F4(bay) * along;
                d = Root(dx * dx + dy * dy) - (F4(r0) + F4(r1 - r0) * along);
            }
            const F4 cov = Min(F4(0.65f) - d, F4(1.0f));
            const int on = Bits(cov > F4(0.0f));
            if (!on) continue;
            float c[4];
            Store(c, cov);
            for (int i = 0; i < 4 && x + i <= ix1; ++i) if (on >> i & 1) BlendPremul(pixels[y * w + x + i], r, g, b, c[i] * alpha);
        }
    }
}

inline void DrawPolylineAA(
    uint32_t* pixels, int w, int h,
    const std::vector<Vec2>& pts, bool closed,
    float halfWidth, uint8_t r, uint8_t g, uint8_t b, float alpha) {
    if (pts.size() < 2 || alpha <= 0.005f) return;
    float minX = 1e9f, minY = 1e9f, maxX = -1e9f, maxY = -1e9f;
    for (const auto& p : pts) {
        minX = std::min(minX, p.x);
        minY = std::min(minY, p.y);
        maxX = std::max(maxX, p.x);
        maxY = std::max(maxY, p.y);
    }
    float pad = halfWidth + 1.5f;
    int ix0 = std::max(0, static_cast<int>(std::floor(minX - pad)));
    int ix1 = std::min(w - 1, static_cast<int>(std::ceil(maxX + pad)));
    int iy0 = std::max(0, static_cast<int>(std::floor(minY - pad)));
    int iy1 = std::min(h - 1, static_cast<int>(std::ceil(maxY + pad)));

    size_t segCount = closed ? pts.size() : (pts.size() - 1);
    for (int y = iy0; y <= iy1; ++y) {
        float py = static_cast<float>(y) + 0.5f;
        for (int x = ix0; x <= ix1; ++x) {
            float px = static_cast<float>(x) + 0.5f;
            float dMin = 1e9f;
            for (size_t i = 0; i < segCount; ++i) {
                const Vec2& pA = pts[i];
                const Vec2& pB = pts[(i + 1) % pts.size()];
                float d = SdUnevenCapsule(px, py, pA.x, pA.y, halfWidth, pB.x, pB.y, halfWidth);
                if (d < dMin) dMin = d;
            }
            float cov = Clamp(0.65f - dMin, 0.0f, 1.0f);
            if (cov > 0.0f) {
                BlendPremul(pixels[y * w + x], r, g, b, cov * alpha);
            }
        }
    }
}

inline void DrawStarSticker(
    uint32_t* pixels, int w, int h,
    float cx, float cy, float outerR, float haloW, float alpha) {
    if (alpha <= 0.01f || outerR < 0.5f) return;
    Vec2 v[10]{};
    for (int k = 0; k < 10; ++k) {
        float a = -kPi * 0.5f + static_cast<float>(k) * (kPi / 5.0f);
        float rr = (k & 1) ? (outerR * 0.52f) : outerR;
        v[k] = {cx + std::cos(a) * rr, cy + std::sin(a) * rr};
    }
    float pad = outerR + haloW + 1.5f;
    int ix0 = std::max(0, static_cast<int>(std::floor(cx - pad)));
    int ix1 = std::min(w - 1, static_cast<int>(std::ceil(cx + pad)));
    int iy0 = std::max(0, static_cast<int>(std::floor(cy - pad)));
    int iy1 = std::min(h - 1, static_cast<int>(std::ceil(cy + pad)));

    for (int y = iy0; y <= iy1; ++y) {
        float py = static_cast<float>(y) + 0.5f;
        for (int x = ix0; x <= ix1; ++x) {
            float px = static_cast<float>(x) + 0.5f;
            bool inside = false;
            float dEdge = 1e9f;
            for (int i = 0, j = 9; i < 10; j = i++) {
                const Vec2& a = v[j];
                const Vec2& b = v[i];
                if (((a.y > py) != (b.y > py)) &&
                    (px < (b.x - a.x) * (py - a.y) / (b.y - a.y + 1e-7f) + a.x)) {
                    inside = !inside;
                }
                float d = SdUnevenCapsule(px, py, a.x, a.y, 0.0f, b.x, b.y, 0.0f);
                if (d < dEdge) dEdge = d;
            }
            float sd = inside ? -dEdge : dEdge;
            if (sd > haloW + 1.0f) continue;
            float haloCov = Clamp(haloW + 0.5f - sd, 0.0f, 1.0f);
            float fillCov = Clamp(0.5f - sd, 0.0f, 1.0f);
            if (haloCov > 0.0f) BlendPremul(pixels[y * w + x], 246, 246, 243, haloCov * alpha);
            if (fillCov > 0.0f) BlendPremul(pixels[y * w + x], 234, 183, 60, fillCov * alpha);
        }
    }
}

inline void DrawHeartSticker(
    uint32_t* pixels, int w, int h,
    float cx, float cy, float sz, float rotRad, float haloW, float alpha) {
    if (alpha <= 0.01f || sz < 0.8f) return;
    float c = std::cos(-rotRad), s = std::sin(-rotRad);
    float pad = sz * 1.9f + haloW + 2.0f;
    int ix0 = std::max(0, static_cast<int>(std::floor(cx - pad)));
    int ix1 = std::min(w - 1, static_cast<int>(std::ceil(cx + pad)));
    int iy0 = std::max(0, static_cast<int>(std::floor(cy - pad)));
    int iy1 = std::min(h - 1, static_cast<int>(std::ceil(cy + pad)));

    for (int y = iy0; y <= iy1; ++y) {
        float dy = (static_cast<float>(y) + 0.5f) - cy;
        for (int x = ix0; x <= ix1; ++x) {
            float dx = (static_cast<float>(x) + 0.5f) - cx;
            float lx = (dx * c - dy * s) / sz;
            float ly = -(dx * s + dy * c) / sz + 0.15f;
            float ax = std::abs(lx);
            float sdUnit = 0.0f;
            if (ly + ax > 1.0f) {
                sdUnit = FastHypot(ax - 0.25f, ly - 0.75f) - 0.35355339f;
            } else {
                float d1 = FastHypot(ax, ly - 1.0f);
                float t = 0.5f * std::max(ax + ly, 0.0f);
                float d2 = FastHypot(ax - t, ly - t);
                float sgn = (ax - ly >= 0.0f) ? 1.0f : -1.0f;
                sdUnit = std::min(d1, d2) * sgn;
            }
            float sd = sdUnit * sz;
            if (sd > haloW + 1.0f) continue;
            float haloCov = Clamp(haloW + 0.5f - sd, 0.0f, 1.0f);
            float fillCov = Clamp(0.5f - sd, 0.0f, 1.0f);
            if (haloCov > 0.0f) BlendPremul(pixels[y * w + x], 246, 246, 243, haloCov * alpha);
            if (fillCov > 0.0f) BlendPremul(pixels[y * w + x], 234, 183, 60, fillCov * alpha);
        }
    }
}

inline void DrawFxLayer(
    uint32_t* pixels, int w, int h,
    const SolvedSkeleton& sk, const Pose& pose, const RenderOpts& opts, bool frontLayer) {
    const float ph = Frac(pose.fxPhase);
    const float s = opts.scale;
    const ProjPoint hPt = ProjectIso(sk.head);
    const float haloPx = std::max(1.2f, 1.3f * s);

    // 1. Orbiting dizzy stars (3D sorted against head depth)
    if (pose.fxStars > 0.01f) {
        constexpr int kStars = 5;
        float R = 24.0f * (0.7f + 0.3f * pose.fxStars);
        float cy = sk.head.y + 40.0f;
        struct StarPt { Vec3 p; };
        std::array<StarPt, kStars> stars{};
        for (int i = 0; i < kStars; ++i) {
            float a = (static_cast<float>(i) / static_cast<float>(kStars) + ph) * kTau;
            stars[i].p = {
                sk.head.x + std::cos(a) * R,
                cy + 1.5f * std::sin(a * 2.0f),
                sk.head.z + std::sin(a) * R,
            };
        }
        std::sort(stars.begin(), stars.end(), [](const StarPt& a, const StarPt& b) { return a.p.z < b.p.z; });
        for (const auto& st : stars) {
            bool isBehind = (st.p.z < sk.head.z);
            if (isBehind == frontLayer) continue;
            ProjPoint q = ProjectIso(st.p);
            float rad = 4.1f * (0.85f + 0.15f * (st.p.z - sk.head.z) / std::max(R, 1.0f)) * Lerp(0.4f, 1.0f, pose.fxStars) * s;
            float a = Clamp(pose.fxStars * 1.5f, 0.0f, 1.0f);
            DrawStarSticker(pixels, w, h, opts.originX + q.u * s, opts.originY + q.v * s, rad, haloPx, a);
        }
    }

    // 2. Floating Zzz (front only)
    if (frontLayer && pose.fxZzz > 0.01f) {
        for (int i = 0; i < 3; ++i) {
            float t = Frac(ph + static_cast<float>(i) / 3.0f);
            float a = Smoothstep(0.0f, 0.18f, t) * (1.0f - Smoothstep(0.72f, 1.0f, t)) * pose.fxZzz;
            if (a < 0.02f) continue;
            float sz = Lerp(2.4f, 5.4f, t) * s;
            float cx = opts.originX + (hPt.u + 17.0f + t * 17.0f + std::sin(t * 7.0f) * 2.2f) * s;
            float cy = opts.originY + (hPt.v - 20.0f - t * 30.0f) * s;
            float rot = -0.14f + 0.10f * std::sin(t * 6.0f);
            float cr = std::cos(rot), sr = std::sin(rot);
            auto xform = [&](float lx, float ly) -> Vec2 {
                return {cx + lx * cr - ly * sr, cy + lx * sr + ly * cr};
            };
            std::vector<Vec2> zPts = {
                xform(-sz * 0.8f, -sz),
                xform(sz * 0.8f, -sz),
                xform(-sz * 0.8f, sz),
                xform(sz * 0.8f, sz),
            };
            float strokeW = Lerp(1.5f, 2.2f, t) * s;
            DrawPolylineAA(pixels, w, h, zPts, false, 0.5f * strokeW + haloPx, 246, 246, 243, a);
            DrawPolylineAA(pixels, w, h, zPts, false, 0.5f * strokeW, 58, 58, 58, a);
        }
    }

    // 3. Floating amber hearts (front only)
    if (frontLayer && pose.fxHearts > 0.01f) {
        for (int i = 0; i < 3; ++i) {
            float t = Frac(ph + static_cast<float>(i) / 3.0f);
            float a = Smoothstep(0.0f, 0.15f, t) * (1.0f - Smoothstep(0.70f, 1.0f, t)) * pose.fxHearts;
            if (a < 0.02f) continue;
            float sd = (i == 1) ? -1.0f : 1.0f;
            float sz = Lerp(2.6f, 4.8f, Smoothstep(0.0f, 0.5f, t)) * s;
            float cx = opts.originX + (hPt.u + sd * (22.0f + 9.0f * t + 2.5f * std::sin(t * 9.0f + static_cast<float>(i)))) * s;
            float cy = opts.originY + (hPt.v - 14.0f - t * 32.0f) * s;
            float rot = 0.16f * std::sin(t * 8.0f + static_cast<float>(i));
            DrawHeartSticker(pixels, w, h, cx, cy, sz, rot, haloPx, a);
        }
    }

    // 4. Purr vibration arcs (back only)
    if (!frontLayer && pose.fxPurr > 0.01f) {
        ProjPoint c = ProjectIso(Lerp(sk.chest, sk.head, 0.15f));
        float eL = std::min({sk.pelvis.x - 17.0f, sk.chest.x - 18.0f, hPt.u - 24.0f});
        float eR = std::max({sk.pelvis.x + 17.0f, sk.chest.x + 18.0f, hPt.u + 24.0f});
        for (float sd : {-1.0f, 1.0f}) {
            for (int i = 0; i < 3; ++i) {
                float t = Frac(ph * 2.0f + static_cast<float>(i) / 3.0f);
                float a = Smoothstep(0.0f, 0.25f, t) * (1.0f - Smoothstep(0.55f, 1.0f, t)) * pose.fxPurr;
                if (a < 0.02f) continue;
                float r = (29.0f + t * 11.0f) * s;
                float ax = opts.originX + (sd > 0.0f ? (eR - 24.0f) : (eL + 24.0f)) * s;
                float ay = opts.originY + c.v * s;
                float a0 = (sd > 0.0f) ? -0.30f : (kPi - 0.30f);
                float a1 = (sd > 0.0f) ? 0.30f : (kPi + 0.30f);
                std::vector<Vec2> arc;
                constexpr int kSeg = 10;
                arc.reserve(kSeg + 1);
                for (int k = 0; k <= kSeg; ++k) {
                    float ang = Lerp(a0, a1, static_cast<float>(k) / static_cast<float>(kSeg));
                    arc.push_back({ax + std::cos(ang) * r, ay + std::sin(ang) * r});
                }
                DrawPolylineAA(pixels, w, h, arc, false, std::max(0.65f, 0.75f * s), 141, 141, 141, a);
            }
        }
    }

    // 5. Floor impact starburst on paw strike
    float il = pose.fxImpactL;
    float ir = pose.fxImpactR;
    if (il > 0.01f || ir > 0.01f) {
        Vec3 fw = sk.frame.Dir({0.0f, 0.0f, 1.0f});
        bool drawOnFront = (fw.z > 0.1f);
        if (drawOnFront == frontLayer) {
            bool both = (il > 0.01f && ir > 0.01f);
            struct Burst { float str; Vec3 pos; };
            Burst bursts[2]{};
            int nBurst = 0;
            if (both) {
                bursts[nBurst++] = {std::max(il, ir), Lerp(sk.legs[0].foot, sk.legs[1].foot, 0.5f)};
            } else {
                if (il > 0.01f) bursts[nBurst++] = {il, sk.legs[0].foot};
                if (ir > 0.01f) bursts[nBurst++] = {ir, sk.legs[1].foot};
            }
            float fy = pose.rootPos.y;
            float a0 = std::atan2(fw.x, fw.z);
            for (int bi = 0; bi < nBurst; ++bi) {
                float str = bursts[bi].str;
                const Vec3& p = bursts[bi].pos;
                float r0 = (both ? 17.0f : 11.0f) + (1.0f - str) * 7.0f;
                float len = (3.0f + 5.0f * str) * (both ? 1.15f : 1.0f);
                float al = Clamp(str * 1.8f, 0.0f, 1.0f);
                for (int pass = 0; pass < 2; ++pass) {
                    float halfW = (pass == 0 ? 2.2f : 1.0f) * s;
                    uint8_t cr = (pass == 0) ? 246 : 43;
                    uint8_t cg = (pass == 0) ? 246 : 43;
                    uint8_t cb = (pass == 0) ? 243 : 43;
                    for (int i = -2; i <= 2; ++i) {
                        float ang = a0 + static_cast<float>(i) * 0.62f;
                        float k = (i & 1) ? 0.6f : 1.0f;
                        float sa = std::sin(ang), ca = std::cos(ang);
                        float x0 = opts.originX + (p.x + sa * r0) * s;
                        float y0 = opts.originY + ((p.z + ca * r0) * kSinE - fy * kCosE) * s;
                        float x1 = opts.originX + (p.x + sa * (r0 + len * k)) * s;
                        float y1 = opts.originY + ((p.z + ca * (r0 + len * k)) * kSinE - fy * kCosE) * s;
                        DrawCapsuleAA(pixels, w, h, x0, y0, halfW, x1, y1, halfW, cr, cg, cb, al);
                    }
                }
            }
        }
    }
}

}  // namespace detail

}  // namespace cat
