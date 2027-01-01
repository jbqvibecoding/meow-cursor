#pragma once

// What every animal that is the mouse cursor has in common: the calls the app makes, where the animal stands, which way it
// looks, and whether it stands, walks or runs. What it does then is its own: see creature_void_eater_live.hpp and
// creature_miko_live.hpp.

#include "creature_colours.hpp"
#include "creature_wear.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace cat {
namespace creature {

class OnScreen {
public:
    OnScreen() = default;
    OnScreen(const OnScreen&) = default;
    OnScreen& operator=(const OnScreen&) = default;
    virtual ~OnScreen() = default;

    // ---- The mouse. Call these as things happen, then Update once for every picture or movement.
    virtual void Reset(float x, float y) = 0;
    virtual void LeftDown(float x, float y) = 0;
    virtual void LeftUp() = 0;
    virtual void RightDown(float x, float y) = 0;
    virtual void MiddleDown(float x, float y) = 0;
    // notches: 1 = one turn of the wheel up, -1 = down. A touchpad sends many small ones.
    virtual void Wheel(float notches) = 0;
    virtual void SetBusy(bool busy) = 0;           // Windows shows its waiting cursor
    // What the mouse itself reports, in its own steps. At the edge of the screen the pointer stops, but the hand goes on,
    // and the animal looks where the hand goes. Without this it takes the pointer.
    void Hand(float dx, float dy) {
        handX_ += dx;
        handY_ += dy;
    }
    void ForgetHand() { handX_ = handY_ = 0.0f; }   // while it is hidden nobody asks it to follow
    void SetSmall(bool small) { small_ = small; }  // over text, menus and so on it makes itself small

    // dt = seconds since the last call, x and y = the pointer in pixels, size = pixels for one unit of the animal,
    // dpi = screen scaling (1 = 100 %).
    virtual void Update(float dt, float x, float y, float size, float dpi) = 0;
    virtual void Render(uint32_t* pixels, int w, int h, float originX, float originY) const = 0;
    virtual void Icon(uint32_t* pixels, int size) const = 0;   // its face for the tray

    // Only for the page where the animals are at home: the ground there can be turned, and the picture is bigger.
    void Seen(float turned, float bigger) {
        turned_ = turned;
        bigger_ = bigger;
    }

    // And there a hand can stroke it: much = 0 to 1, lean = to which side its head leans, -1 to 1.
    void Stroke(float much, float lean) {
        stroked_ = much;
        leans_ = lean;
    }

    // It eats: much = 0 to 1, low = how far down the food is, 1 = on the floor, below 0 = held up to it.
    void Eat(float much, float low) {
        eats_ = much;
        low_ = low;
    }

    // The middle of its head while it stands, how far in front that is, and half of how wide it is. For small pictures.
    virtual Vec3 Head() const = 0;
    // Its head alone, from the front, for the controls of the island page: with the white edge or without. half = pixels for
    // half the head. VOID EATER and Miko have drawn ones there.
    virtual void Face(uint32_t*, int, int, float, float, float, bool) const {}

    // What it has on, and its colours if it is one that comes in several (VOID EATER and Miko do not).
    void Wear(const std::array<int, kPlaces>& items) { outfit_.item = items; }
    virtual void Colour(int) {}

    float X() const { return catX_; }      // where its middle stands on the screen
    float Y() const { return catY_; }
    float Scale() const { return scale_; }
    float Yaw() const { return yaw_; }
    float StillFor() const { return idle_; }   // seconds since the mouse last did something
    // Nothing but its breath, its tail and a blink: a picture 30 times a second shows all of it.
    virtual bool Calm() const = 0;
    virtual const char* DoingNow() const = 0;   // for the log and the test program

protected:
    Outfit outfit_{};
    const Outfit* Worn() const { return outfit_.Any() ? &outfit_ : nullptr; }
    // Something swallows what it wears, and gives it back.
    void Shows(bool on, float dt) { outfit_.show += ((on ? 1.0f : 0.0f) - outfit_.show) * (1.0f - std::exp(-dt / (on ? 0.12f : 0.045f))); }

    // Speeds are in units of the animal a second (it is about 90 tall), so they are the same at every size.
    static constexpr float kGoes = 20.0f, kStops = 9.0f;      // the mouse is faster than this: it walks; slower: it stops
    static constexpr float kRunsFrom = 160.0f, kRunsTo = 110.0f;
    static constexpr float kPawAhead = 18.0f;                 // the pointer is so far in front of its middle: at its toes

    double now_ = 0.0;            // seconds; starts again now and then while it rests, so that floats stay exact
    float x_ = 0.0f, y_ = 0.0f;   // the pointer
    float velX_ = 0.0f, velY_ = 0.0f;
    float catX_ = 0.0f, catY_ = 0.0f, speed_ = 0.0f;
    float yaw_ = -0.785398f, toYaw_ = -0.785398f;
    float handX_ = 0.0f, handY_ = 0.0f;     // steps of the mouse since the last time
    float steps_ = 0.0f, pixels_ = 0.0f;    // how many steps make how many pixels
    double handAt_ = -1e9;
    float wayX_ = 0.0f, wayY_ = 0.0f;       // the last bit of the hand's way, in pixels
    float stillX_ = 0.0f, stillY_ = 0.0f;   // where the pointer rests
    bool turns_ = false;                    // it takes its direction from the hand
    double stirredAt_ = -1e9;
    float idle_ = 0.0f;
    bool small_ = false;
    float smallness_ = 0.0f, scale_ = 0.65f;
    bool goes_ = false, runs_ = false;
    float turned_ = 0.0f, bigger_ = 1.0f, faces_ = 0.0f;   // faces_ = how the ground was turned when it began to rest

    float stroked_ = 0.0f, leans_ = 0.0f, eats_ = 0.0f, low_ = 1.0f;

    void StartAt(float x, float y) {
        x_ = catX_ = stillX_ = x;
        y_ = catY_ = stillY_ = y;
    }

    // The pointer has come to x, y: how far is that, and how fast?
    Vec2 Comes(float dt, float x, float y, float size) {
        now_ += dt;
        smallness_ += ((small_ ? 1.0f : 0.0f) - smallness_) * (1.0f - std::exp(-dt / 0.07f));
        scale_ = size * (1.0f - 0.40f * smallness_);
        const float dx = x - x_, dy = y - y_;
        x_ = x;
        y_ = y;
        const float follow = 1.0f - std::exp(-dt / 0.035f);
        velX_ += (dx / dt - velX_) * follow;
        velY_ += (dy / dt - velY_) * follow;
        return {dx, dy};
    }

    // Did the mouse move, or does it only tremble? The deeper the animal rests, the more pixels it takes.
    bool Stirs(float need) {
        if (FastHypot(x_ - stillX_, y_ - stillY_) <= need) return false;
        stillX_ = x_;
        stillY_ = y_;
        stirredAt_ = now_;
        return true;
    }

    // Which way the hand goes. It is taken from the last bit of its way, not of the time, so a slow hand that trembles a
    // little goes just as straight as a quick one. stays = it does not turn now, trembles = the hand is on the wheel or
    // clicks: that is no direction.
    void Way(float dx, float dy, float dpi, bool stays, bool trembles) {
        const float along = std::max(std::abs(dx), std::abs(dy)), steps = std::abs(dx) > std::abs(dy) ? std::abs(handX_) : std::abs(handY_);
        if (along > 0.0f && steps > 0.0f) {
            pixels_ = 0.98f * pixels_ + along;
            steps_ = 0.98f * steps_ + steps;
        }
        if ((handX_ != 0.0f || handY_ != 0.0f) && steps_ > 0.0f) {
            dx = handX_ * pixels_ / steps_;
            dy = handY_ * pixels_ / steps_;
            handAt_ = now_;
        } else if (now_ - handAt_ < 0.1) {
            dx = dy = 0.0f;   // the mouse says it for itself
        }
        handX_ = handY_ = 0.0f;
        if (stays || trembles || idle_ > 0.40f) wayX_ = wayY_ = 0.0f;
        const float far = FastHypot(dx, dy), keep = std::exp(-far / (8.0f * dpi + 0.015f * FastHypot(velX_, velY_)));
        wayX_ = wayX_ * keep + dx;
        wayY_ = wayY_ * keep + dy;
        turns_ = !stays && !trembles && FastHypot(velX_, velY_) > 4.0f && FastHypot(wayX_, wayY_) > 4.0f * dpi;
        if (!turns_) return;
        // A really new direction it takes at once, a small difference only little by little.
        const float off = WrapAngle(std::atan2(wayX_, wayY_ / kSinE) - toYaw_);
        const float eager = Lerp(1.0f / 120.0f, 1.0f, Smoothstep(10.0f * kDegToRad, 28.0f * kDegToRad, std::abs(off)));
        toYaw_ = WrapAngle(toYaw_ + off * (1.0f - std::exp(-far / dpi * eager)));
    }

    // At rest it shows its face: it turns to the nearer end of the angles that do. When it has just walked away from us it
    // waits longer, because the hand often only pauses on its way. mayFace = nothing else is going on; quick = 1 for a cat.
    void Turn(float dt, bool mayFace, float faceAfter, float quick = 1.0f) {
        const float moveSpeed = FastHypot(velX_, velY_);
        if (idle_ <= faceAfter) faces_ = turned_;
        if (!turns_ && mayFace && speed_ < 12.0f && idle_ > faceAfter) {
            const float now = WrapAngle(yaw_ + faces_);
            toYaw_ = now >= -1.35f && now <= -0.50f ? now : (std::abs(WrapAngle(-1.10f - now)) < std::abs(WrapAngle(-0.75f - now)) ? -1.10f : -0.75f);
            toYaw_ -= faces_;
        }
        yaw_ = LerpAngle(yaw_, toYaw_, 1.0f - std::exp(-dt * quick * (turns_ ? (moveSpeed > 45.0f ? 16.0f : 11.0f) : 5.5f)));
    }

    // It stays behind the pointer: the pointer is `ahead` units in front of its middle and `high` units above the floor.
    void Follow(float dt, float ahead, float high = 0.0f) {
        const float toX = x_ - std::sin(yaw_) * (ahead * scale_), toY = y_ - std::cos(yaw_) * kSinE * (ahead * scale_) + high * kCosE * scale_;
        const float k = 1.0f - std::exp(-dt / 0.010f);
        catX_ += (toX - catX_) * k;
        catY_ += (toY - catY_) * k;
        const float ex = catX_ - toX, ey = catY_ - toY, behind = FastHypot(ex, ey), most = 14.0f * scale_;
        if (behind > most) {
            catX_ = toX + ex / behind * most;
            catY_ = toY + ey / behind * most;
        }
        const float speed = FastHypot(velX_, velY_ / kSinE) / std::max(scale_, 0.25f);   // of the mouse, so turning round on the spot is no walk
        speed_ += (speed - speed_) * (1.0f - std::exp(-dt / 0.045f));
        goes_ = speed_ > (goes_ ? kStops : kGoes) && now_ - stirredAt_ < 0.25;
        runs_ = goes_ && speed_ > (runs_ ? kRunsTo : kRunsFrom);
    }
};

}  // namespace creature
}  // namespace cat
