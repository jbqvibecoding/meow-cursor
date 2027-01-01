#pragma once

// A new creature on the screen from its first day: any animal that comes as a list of numbers, with the moves that all of
// them share (creature_moves.hpp). A main character gets a Live of its own later, like creature_miko_live.hpp; nothing else
// changes for the app. Used in creature_roster.hpp.

#include "creature_numbers.hpp"
#include "creature_on_screen.hpp"
#include "creature_shake.hpp"

namespace cat {
namespace creature {
namespace common {

using void_eater::Rest;

class Live : public OnScreen {
public:
    Live(const float* numbers, const ColourSet* colours, int colourCount, int luck = 0) : colours_(colours), colourCount_(colourCount) {
        int own = 0;
        ReadNumbers(numbers, plain_, temper_, own);
        animal_ = plain_;
        clock_ = static_cast<double>(luck % 60);   // two of a kind do not blink together
    }
    void Colour(int n) override { animal_ = n > 0 && n < colourCount_ ? Dyed(plain_, colours_[n]) : plain_; }

    void Reset(float x, float y) override {
        idle_ = rides_ = 0.0f;
        doing_ = moves::kStand;
        held_ = busy_ = false;
        tapAt_ = 1e6f;
        sinceWheel_ = 1e6f;
        since_ = 1e3f;
        velX_ = velY_ = speed_ = 0.0f;
        StartAt(x, y);
    }
    void LeftDown(float x, float y) override {
        held_ = true;
        Tap(1, x, y);
    }
    void LeftUp() override { held_ = false; }
    void RightDown(float x, float y) override { Tap(-1, x, y); }
    void MiddleDown(float x, float y) override { Tap(0, x, y); }
    void Wheel(float notches) override {
        if (notches == 0.0f || held_) return;
        way_ = notches < 0.0f ? 1.0f : -1.0f;
        sinceWheel_ = idle_ = 0.0f;
    }
    void SetBusy(bool busy) override { busy_ = busy; }

    void Update(float dt, float x, float y, float size, float dpi) override {
        dt = Clamp(dt, 0.0005f, 0.05f);
        const auto [dx, dy] = Comes(dt, x, y, size);
        const float t = static_cast<float>(now_);
        const bool shaken = dx != 0.0f || dy != 0.0f ? counter_.Move(t, x_, y_, held_, dpi) : counter_.Rest(t);
        if (Stirs(idle_ > kSleepy ? 5.0f : 2.5f)) idle_ = 0.0f;
        else idle_ += dt;
        clock_ += static_cast<double>(dt);
        if (clock_ >= 14400.0) clock_ -= 14400.0;
        const float clk = static_cast<float>(clock_);
        since_ += dt;
        tapAt_ += dt;
        sinceWheel_ += dt;
        const bool scrolls = sinceWheel_ < 0.6f, taps = tapAt_ < moves::kTapSeconds, drags = held_ && FastHypot(x_ - downX_, y_ - downY_) > 9.0f * dpi;
        Way(dx, dy, dpi, shaken, scrolls || (taps && !drags));
        Turn(dt, !shaken && !held_ && !taps, std::cos(yaw_) < 0.0f ? 1.2f : 0.5f);
        Follow(dt, kPawAhead * Clamp(moves::Legs(animal_.body), 0.7f, 1.2f));

        moves::Move now = moves::kStand;
        if (shaken || (doing_ == moves::kShakeOff && since_ < moves::kShakeSeconds && !goes_)) now = moves::kShakeOff;
        else if (drags) now = moves::kDrag;
        else if (taps && tapAt_ < 0.3f) now = moves::kClick;
        else if (goes_) now = runs_ ? moves::kRun : moves::kWalk;
        else if (taps) now = moves::kClick;
        else if (scrolls) now = moves::kScroll;
        else if (busy_) now = moves::kWait;
        else if (idle_ > kSleepy) now = moves::kSleep;
        const bool onward = (now == moves::kRun && doing_ == moves::kWalk) || (now == moves::kWalk && doing_ == moves::kRun);
        if (now != doing_ && !onward) {
            old_ = pose_;
            since_ = 0.0f;
        }
        if (shaken && doing_ == moves::kShakeOff) since_ = std::min(since_, 0.35f);   // it goes on for as long as it is shaken
        doing_ = now;
        fast_ += ((runs_ ? 1.0f : 0.0f) - fast_) * (1.0f - std::exp(-dt / 0.12f));
        rides_ += ((scrolls ? 1.0f : 0.0f) - rides_) * (1.0f - std::exp(-dt / 0.10f));

        Rest m{};
        const FourLeg& c = animal_.body;
        switch (doing_) {
            case moves::kWalk:
            case moves::kRun: moves::Go(m, c, temper_, fast_, since_, clk); break;
            case moves::kClick:
                moves::Alive(m, temper_, clk);
                moves::Tap(m, c, temper_, paw_, tapAt_);
                break;
            case moves::kDrag: moves::Drag(m, c, temper_, since_, clk); break;
            case moves::kScroll: moves::Ride(m, c, temper_, way_, rides_, clk); break;
            case moves::kWait: moves::Wait(m, c, temper_, since_, clk); break;
            case moves::kSleep: moves::Sleep(m, c, temper_, since_, clk); break;
            case moves::kShakeOff: moves::ShakeOff(m, c, temper_, since_, clk); break;
            default: moves::Stand(m, temper_, clk);
        }
        const float over = doing_ == moves::kClick ? 0.05f : (doing_ == moves::kStand || doing_ == moves::kSleep ? 0.28f : 0.14f);
        pose_ = since_ < over ? void_eater::Blend(old_, m, Smoothstep(0.0f, 1.0f, since_ / over)) : m;
        if (idle_ > 1800.0f) {   // so that the numbers stay exact
            idle_ = kSleepy + 10.0f;
            now_ = 0.0;
            stirredAt_ = handAt_ = -1e9;
            counter_ = {};
            clock_ = 0.0;
        }
    }

    void Render(uint32_t* pixels, int w, int h, float originX, float originY) const override {
        RenderOpts o{};
        o.originX = originX;
        o.originY = originY;
        o.scale = scale_ * bigger_;
        o.wear = Worn();
        Rest m = pose_;
        if (stroked_ > 0.0f) {   // glad eyes, and the head leans into the hand
            m.face.eyeOpen *= 1.0f - Smoothstep(0.25f, 1.0f, stroked_);
            m.glad = std::max(m.glad, std::min(1.0f, stroked_ * 4.0f));
            m.roll -= 8.0f * kDegToRad * leans_ * stroked_;
        }
        if (eats_ > 0.0f) {
            const float k = moves::Legs(animal_.body);
            m.pitch += 34.0f * kDegToRad * low_ * eats_;
            m.head.y -= 15.0f * k * low_ * eats_;
            m.head.z += 8.0f * k * std::abs(low_) * eats_;
            m.glad = std::max(m.glad, eats_);
            m.face.eyeOpen *= 1.0f - Smoothstep(0.25f, 1.0f, eats_);
        }
        moves::Render(pixels, w, h, animal_, m, yaw_ + turned_, o, doing_ == moves::kWait ? since_ : -1.0f);
    }
    Vec3 Head() const override {
        const FourLeg& c = animal_.body;
        return Vec3{c.head.size.x, c.head.at.y, c.head.at.z} * c.size;
    }
    void Icon(uint32_t* pixels, int size) const override {
        const float s = static_cast<float>(size);
        Face(pixels, size, size, 0.5f * s, 0.62f * s, s / 2.9f, true);
    }
    void Face(uint32_t* pixels, int w, int h, float x, float y, float half, bool edge) const override {
        Animal a = animal_;   // the rest of it shrinks to a crumb inside the head
        FourLeg& c = a.body;
        for (Ring& r : c.body) r = {c.head.at.z, c.head.at.y, 1.0f, 1.0f};
        for (LegPlan* l : {&c.front, &c.back}) {
            for (Vec2& j : l->joint) j = {c.head.at.z, c.head.at.y};
            for (float& t : l->thick) t = 0.5f;
            l->topSide = l->footSide = 0.0f;
            l->paw = {0.5f, 0.5f, 0.5f};
            l->crease = 0.0f;
        }
        c.head.neck = 0.0f;
        c.tail.root = c.tail.tip = 0.0f;
        const Vec3 at = c.head.at * c.size;
        Outfit has = outfit_;
        has.item[kAtNeck] = -1;
        RenderOpts o{};
        o.drawShadow = false;
        o.drawOutline = edge;
        o.scale = half / (c.head.size.x * c.size);
        o.originX = x;
        o.originY = y + (at.y * kCosE - at.z * kSinE) * o.scale;
        o.wear = has.Any() ? &has : nullptr;
        moves::Render(pixels, w, h, a, Rest{}, 0.0f, o);
    }
    bool Calm() const override {
        return (doing_ == moves::kStand || doing_ == moves::kSleep) && since_ > 1.6f && !busy_ && speed_ < kStops && stroked_ <= 0.0f &&
               std::abs(smallness_ - (small_ ? 1.0f : 0.0f)) < 0.01f;
    }
    const char* DoingNow() const override {
        static constexpr const char* kNames[] = {"rest", "walk", "run", "click", "drag", "wheel", "wait", "sleep", "shaken"};
        return kNames[doing_];
    }

private:
    static constexpr float kSleepy = 14.0f;   // seconds without the mouse until it lies down

    Animal plain_{}, animal_{};
    moves::Temper temper_{};
    const ColourSet* colours_ = nullptr;
    int colourCount_ = 0;
    moves::Move doing_ = moves::kStand;
    Rest pose_{}, old_{};
    double clock_ = 0.0;
    float since_ = 1e3f, fast_ = 0.0f, rides_ = 0.0f, way_ = 1.0f, sinceWheel_ = 1e6f, tapAt_ = 1e6f;
    float downX_ = 0.0f, downY_ = 0.0f;
    int paw_ = 1;
    bool held_ = false, busy_ = false;
    ShakeCounter counter_{};

    void Tap(int paw, float x, float y) {
        paw_ = tapAt_ < 0.05f && paw != paw_ ? 0 : paw;   // both buttons together: both paws
        tapAt_ = idle_ = since_ = 0.0f;
        downX_ = stillX_ = x;
        downY_ = stillY_ = y;
        old_ = pose_;
        doing_ = moves::kClick;
    }
};

}  // namespace common
}  // namespace creature
}  // namespace cat
