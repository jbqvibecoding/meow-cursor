#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#if defined(_M_X64) || defined(__SSE2__)
#include <emmintrin.h>
#endif

namespace cat {

constexpr float kPi = 3.14159265358979323846f;
constexpr float kTau = 6.28318530717958647692f;
constexpr float kDegToRad = kPi / 180.0f;

// True isometric camera elevation (22 degrees)
constexpr float kElevDeg = 22.0f;
constexpr float kElevRad = kElevDeg * kDegToRad;
constexpr float kSinE = 0.3746065934f;  // sin(22 deg)
constexpr float kCosE = 0.9271838546f;  // cos(22 deg)

struct Vec2 {
    float x = 0.0f;
    float y = 0.0f;

    constexpr Vec2 operator+(const Vec2& o) const { return {x + o.x, y + o.y}; }
    constexpr Vec2 operator-(const Vec2& o) const { return {x - o.x, y - o.y}; }
    constexpr Vec2 operator*(float s) const { return {x * s, y * s}; }
};

struct Vec3 {
    float x = 0.0f;  // +X = cat's left
    float y = 0.0f;  // +Y = up
    float z = 0.0f;  // +Z = cat's forward

    constexpr Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
    constexpr Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
    constexpr Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
    constexpr Vec3 operator-() const { return {-x, -y, -z}; }
};

inline float Clamp(float v, float lo, float hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

inline float Lerp(float a, float b, float t) {
    return a + (b - a) * t;
}

inline float Frac(float x) {
    return x - std::floor(x);
}

inline float Smoothstep(float edge0, float edge1, float x) {
    float denom = edge1 - edge0;
    if (std::abs(denom) < 1e-6f) return x < edge0 ? 0.0f : 1.0f;
    float t = Clamp((x - edge0) / denom, 0.0f, 1.0f);
    return t * t * (3.0f - 2.0f * t);
}

inline float SmoothBump(float t, float center, float halfWidth) {
    float d = std::abs(t - center) / std::max(halfWidth, 1e-5f);
    if (d >= 1.0f) return 0.0f;
    return 0.5f * (1.0f + std::cos(d * kPi));
}

inline float SmoothWindow(float t, float a, float b, float fade) {
    return Smoothstep(a, a + fade, t) * (1.0f - Smoothstep(b - fade, b, t));
}

inline float WrapAngle(float a) {
    return std::atan2(std::sin(a), std::cos(a));
}

inline float LerpAngle(float a, float b, float t) {
    return WrapAngle(a + WrapAngle(b - a) * t);
}

inline float FastHypot(float x, float y) {
    return std::sqrt(x * x + y * y);
}

inline float Dot(const Vec2& a, const Vec2& b) {
    return a.x * b.x + a.y * b.y;
}

inline float Length(const Vec2& v) {
    return FastHypot(v.x, v.y);
}

inline float Dot(const Vec3& a, const Vec3& b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

inline Vec3 Cross(const Vec3& a, const Vec3& b) {
    return {
        a.y * b.z - a.z * b.y,
        a.z * b.x - a.x * b.z,
        a.x * b.y - a.y * b.x,
    };
}

inline float Length(const Vec3& v) {
    return std::sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

inline Vec3 Normalize(const Vec3& v, const Vec3& fallback = {0.0f, 0.0f, 1.0f}) {
    float l = Length(v);
    if (l <= 1e-6f) return fallback;
    float inv = 1.0f / l;
    return {v.x * inv, v.y * inv, v.z * inv};
}

inline Vec3 Lerp(const Vec3& a, const Vec3& b, float t) {
    return {Lerp(a.x, b.x, t), Lerp(a.y, b.y, t), Lerp(a.z, b.z, t)};
}

inline Vec3 QuadBezier(const Vec3& a, const Vec3& b, const Vec3& c, float t) {
    float u = 1.0f - t;
    float w0 = u * u;
    float w1 = 2.0f * u * t;
    float w2 = t * t;
    return {
        a.x * w0 + b.x * w1 + c.x * w2,
        a.y * w0 + b.y * w1 + c.y * w2,
        a.z * w0 + b.z * w1 + c.z * w2,
    };
}

// Rotate v around unit axis k by angle a (Rodrigues formula)
inline Vec3 RotateAxis(const Vec3& v, const Vec3& k, float a) {
    float c = std::cos(a);
    float s = std::sin(a);
    float d = Dot(v, k) * (1.0f - c);
    Vec3 x = Cross(k, v);
    return {
        v.x * c + x.x * s + k.x * d,
        v.y * c + x.y * s + k.y * d,
        v.z * c + x.z * s + k.z * d,
    };
}

// Roll (Z), then Pitch (X), then Yaw (Y)
inline Vec3 RotateRPY(float x, float y, float z, float roll, float pitch, float yaw) {
    float cr = std::cos(roll), sr = std::sin(roll);
    float cp = std::cos(pitch), sp = std::sin(pitch);
    float cy = std::cos(yaw), sy = std::sin(yaw);

    float x1 = x * cr - y * sr;
    float y1 = x * sr + y * cr;
    float y2 = y1 * cp - z * sp;
    float z2 = y1 * sp + z * cp;
    return {
        x1 * cy + z2 * sy,
        y2,
        -x1 * sy + z2 * cy,
    };
}

struct ProjPoint {
    float u = 0.0f;
    float v = 0.0f;
    float depth = 0.0f;
};

inline ProjPoint ProjectIso(const Vec3& p) {
    return {
        p.x,
        p.z * kSinE - p.y * kCosE,
        p.z * kCosE + p.y * kSinE,
    };
}

// Polynomial smooth minimum
inline float Smin(float a, float b, float k) {
    if (k <= 0.0f) return std::min(a, b);
    float h = std::max(k - std::abs(a - b), 0.0f);
    return std::min(a, b) - (h * h) / (4.0f * k);
}

// Two-bone IK with soft cartoon stretch up to 1.7x reach
struct IkResult {
    Vec3 knee;
    Vec3 paw;
};

inline IkResult SolveTwoBoneIK(
    const Vec3& hip,
    const Vec3& target,
    float l1,
    float l2,
    const Vec3& poleHint) {
    Vec3 d = target - hip;
    float L = Length(d);
    const float reach = (l1 + l2) * 0.985f;
    Vec3 paw = target;
    if (L > reach && L > 1e-5f) {
        float stretch = std::min(L / reach, 1.7f);
        l1 *= stretch;
        l2 *= stretch;
        if (L > reach * 1.7f) {
            paw = hip + d * ((reach * 1.7f) / L);
            d = paw - hip;
            L = reach * 1.7f;
        }
    }
    Vec3 n = Normalize(d, {0.0f, -1.0f, 0.0f});
    float Lc = std::max(L, std::abs(l1 - l2) + 0.5f);
    Vec3 p = poleHint - n * Dot(poleHint, n);
    if (Length(p) < 0.05f) {
        p = Vec3{0.0f, 1.0f, 0.0f} - n * n.y;
    }
    p = Normalize(p, {0.0f, 1.0f, 0.0f});
    float a = Clamp((l1 * l1 - l2 * l2 + Lc * Lc) / (2.0f * Lc), -l1, l1);
    float h = std::sqrt(std::max(0.0f, l1 * l1 - a * a));
    return {hip + n * a + p * h, paw};
}

inline float SdUnevenCapsule(
    float px, float py,
    float ax, float ay, float ra,
    float bx, float by, float rb) {
    float pax = px - ax, pay = py - ay;
    float bax = bx - ax, bay = by - ay;
    float ba2 = bax * bax + bay * bay;
    if (ba2 < 1e-6f) {
        return FastHypot(pax, pay) - std::max(ra, rb);
    }
    float h = Clamp((pax * bax + pay * bay) / ba2, 0.0f, 1.0f);
    float dx = pax - bax * h;
    float dy = pay - bay * h;
    float r = ra + (rb - ra) * h;
    return FastHypot(dx, dy) - r;
}

// Premultiplied BGRA alpha-over blend
inline void BlendPremul(uint32_t& dst, uint8_t r, uint8_t g, uint8_t b, float alpha) {
    if (alpha <= 0.001f) return;
    alpha = Clamp(alpha, 0.0f, 1.0f);
#if defined(_M_X64) || defined(__SSE2__)   // the same sums as below, all four numbers of the pixel at once
    const __m128i none = _mm_setzero_si128();
    const __m128 full = _mm_set1_ps(255.0f);
    const __m128 on = _mm_mul_ps(_mm_div_ps(_mm_setr_ps(b, g, r, 255.0f), full), _mm_set1_ps(alpha));
    const __m128 under = _mm_div_ps(_mm_cvtepi32_ps(_mm_unpacklo_epi16(_mm_unpacklo_epi8(_mm_cvtsi32_si128(static_cast<int>(dst)), none), none)), full);
    const __m128 sum = _mm_mul_ps(_mm_add_ps(on, _mm_mul_ps(under, _mm_set1_ps(1.0f - alpha))), full);
    const __m128i whole = _mm_cvttps_epi32(_mm_add_ps(sum, _mm_set1_ps(0.5f)));
    dst = static_cast<uint32_t>(_mm_cvtsi128_si32(_mm_packus_epi16(_mm_packs_epi32(whole, whole), none)));
#else
    float sa = alpha;
    float sr = (r / 255.0f) * sa;
    float sg = (g / 255.0f) * sa;
    float sb = (b / 255.0f) * sa;

    float da = ((dst >> 24) & 0xFF) / 255.0f;
    float dr = ((dst >> 16) & 0xFF) / 255.0f;
    float dg = ((dst >> 8) & 0xFF) / 255.0f;
    float db = (dst & 0xFF) / 255.0f;

    float inv = 1.0f - sa;
    float oa = sa + da * inv;
    float or_ = sr + dr * inv;
    float og = sg + dg * inv;
    float ob = sb + db * inv;

    uint32_t A = static_cast<uint32_t>(std::clamp(std::lround(oa * 255.0f), 0L, 255L));
    uint32_t R = static_cast<uint32_t>(std::clamp(std::lround(or_ * 255.0f), 0L, 255L));
    uint32_t G = static_cast<uint32_t>(std::clamp(std::lround(og * 255.0f), 0L, 255L));
    uint32_t B = static_cast<uint32_t>(std::clamp(std::lround(ob * 255.0f), 0L, 255L));
    dst = (A << 24) | (R << 16) | (G << 8) | B;
#endif
}

}  // namespace cat
