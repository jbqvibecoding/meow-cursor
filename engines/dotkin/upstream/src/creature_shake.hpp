#pragma once

// Is the mouse being shaken on purpose? It counts swings: quick, long and nearly straight, each one straight back along
// the one before. Pointing, scrolling, circling, dragging and drawing do not look like that for long enough.
// Starting is strict. Once he is shaken, any back and forth keeps it going, and it is over as soon as the mouse stops.

#include <algorithm>
#include <cmath>

namespace cat {
namespace creature {

// After a shake the hand comes to rest first: only from so many pixels on (at 100% screen scaling) has the mouse gone on.
inline constexpr float kSettle = 48.0f;

class ShakeCounter {
public:
    int need = 6;              // so many swings in a row: three times there and back
    float longEnough = 90.0f;  // pixels at 100% screen scaling, for one swing
    float quick = 0.26f;       // seconds one swing may take at most
    float calm = 1.2f;         // seconds without a shake before the next one counts

    // Call it with every new place of the mouse. scale = screen scaling, held = a button is down. True while he is shaken.
    bool Move(float t, float x, float y, bool held = false, float scale = 1.0f) {
        if (held) {
            Forget(x, y, t);
            shaken_ = false;
            return false;
        }
        Rest(t);
        const float dx = x - x_, dy = y - y_, step = std::sqrt(dx * dx + dy * dy);
        if (t - last_ > 0.12f) {   // it stood still
            Forget(x, y, t);
        } else if (step > 0.0f) {
            path_ += step;
            const float fx = x - fromX_, fy = y - fromY_, far = std::sqrt(fx * fx + fy * fy);
            if (far >= far_) {
                far_ = far; farX_ = x; farY_ = y; farAt_ = t; farPath_ = path_;
            } else if (std::sqrt((x - farX_) * (x - farX_) + (y - farY_) * (y - farY_)) > std::max(8.0f * scale, 0.12f * far_)) {
                Turn(scale);   // it is on its way back
                fromX_ = farX_; fromY_ = farY_; fromAt_ = farAt_;
                path_ -= farPath_;
                far_ = std::sqrt((x - fromX_) * (x - fromX_) + (y - fromY_) * (y - fromY_));
                farX_ = x; farY_ = y; farAt_ = t; farPath_ = path_;
            }
        }
        if (step > 0.0f) last_ = t;
        x_ = x; y_ = y;
        if (swings_ > 0 && t - swingAt_ > quick + 0.06f) swings_ = 0;
        if (!shaken_ && swings_ >= need && t - over_ > calm) { shaken_ = true; turnAt_ = t; }
        return shaken_;
    }
    // The mouse stands still: call it now and then so that a shake can end.
    bool Rest(float t) {
        if (shaken_ && (t - last_ > 0.10f || t - turnAt_ > 0.36f)) { shaken_ = false; over_ = t; swings_ = 0; }
        return shaken_;
    }
    int Swings() const { return swings_; }

private:
    float x_ = 0.0f, y_ = 0.0f, last_ = -1e9f, fromX_ = 0.0f, fromY_ = 0.0f, fromAt_ = 0.0f;
    float far_ = 0.0f, farX_ = 0.0f, farY_ = 0.0f, farAt_ = 0.0f, path_ = 0.0f, farPath_ = 0.0f;
    float wayX_ = 0.0f, wayY_ = 0.0f, swingAt_ = -1e9f, turnAt_ = -1e9f, over_ = -1e9f;
    int swings_ = 0;
    bool shaken_ = false;

    void Forget(float x, float y, float t) {
        swings_ = 0;
        fromX_ = farX_ = x; fromY_ = farY_ = y;
        fromAt_ = farAt_ = last_ = t;
        far_ = path_ = farPath_ = 0.0f;
        x_ = x; y_ = y;
    }
    void Turn(float scale) {
        const float wx = (farX_ - fromX_) / std::max(far_, 1e-3f), wy = (farY_ - fromY_) / std::max(far_, 1e-3f);
        const bool good = far_ >= longEnough * scale && farAt_ - fromAt_ <= quick && farPath_ <= 1.15f * far_;
        if (!good) {
            swings_ = 0;
        } else {
            swings_ = swings_ > 0 && wx * wayX_ + wy * wayY_ < -0.85f ? swings_ + 1 : 1;
            swingAt_ = farAt_;
        }
        if (far_ >= 0.4f * longEnough * scale && wx * wayX_ + wy * wayY_ < -0.4f) turnAt_ = farAt_;
        wayX_ = wx;
        wayY_ = wy;
    }
};

}  // namespace creature
}  // namespace cat
