#pragma once

// Miko in the app. What the mouse does goes in; where Miko stands and which move it is in comes out. The moves themselves
// are in creature_miko.hpp.
//
// Two layers. Below is what Miko does by itself: it rests, it was woken, or it stretches; from one to another it melts.
// On top comes what the mouse asks for, each with an amount from 0 to 1 that grows and shrinks quickly: walking, running,
// pushing, scrolling, making biscuits, and the presses of its paws. So the mouse can end anything at once and nothing jumps.

#include "creature_miko.hpp"
#include "creature_miko_numbers.hpp"
#include "creature_numbers.hpp"
#include "creature_on_screen.hpp"
#include "creature_shake.hpp"

namespace cat {
namespace creature {
namespace miko {

class Live : public OnScreen {
public:
    explicit Live(int luck = 0) : luck_(luck) {}   // another number at every start: nobody knows when Miko will dream

    void Reset(float x, float y) override {
        const Outfit has = outfit_;
        *this = Live{luck_ + 1};
        outfit_ = has;
        StartAt(x, y);
    }
    void LeftDown(float x, float y) override {
        held_ = true;
        Click(1, x, y);
    }
    void LeftUp() override { held_ = pushing_ = false; }
    void RightDown(float x, float y) override { Click(-1, x, y); }
    void MiddleDown(float x, float y) override { Click(0, x, y); }
    void Wheel(float notches) override {
        if (notches == 0.0f || shaking_ || held_) return;
        if (goes_ && now_ - stirredAt_ < 0.12) return;   // the mouse is on its way, that goes first
        if (!scrolls_) {
            scrolls_ = true;
            stillX_ = x_;
            stillY_ = y_;
            GetsReady();
        }
        const float by = -kStroke * Clamp(notches, -3.0f, 3.0f);   // down the page, the paw pulls down
        if (by * toScroll_ < 0.0f) toScroll_ = 0.0f;
        toScroll_ = Clamp(toScroll_ + by, -kBehind, kBehind);      // it never works through more than that: it is Miko
        sinceWheel_ = idle_ = 0.0f;
    }
    void SetBusy(bool busy) override { busy_ = busy; }

    void Update(float dt, float x, float y, float size, float dpi) override {
        dt = Clamp(dt, 0.0005f, 0.05f);
        const auto [dx, dy] = Comes(dt, x, y, size);
        Shake(dx, dy, dt, dpi);
        const bool rests = base_ == Base::kRests;
        if (Stirs(scrolls_ ? 12.0f * dpi : (rests && rest_ > GivesUp() ? 5.0f : (rests && rest_ > kStands ? 3.5f : 2.5f)))) {
            idle_ = 0.0f;
            scrolls_ = false;
            if (base_ != Base::kStretches) Wakes();
        } else if (pushing_) {
            idle_ = 0.0f;
        } else {
            idle_ += dt;
        }
        const bool still = shaking_ || base_ == Base::kStretches, trembles = scrolls_ || (Pressing() && FastHypot(x_ - downX_, y_ - downY_) < 6.0f * dpi);
        Way(dx, dy, dpi, still, trembles);
        Turn(dt, !shaking_ && !held_ && !Pressing(), busy_ || still ? 0.10f : (std::cos(yaw_) < 0.0f ? 1.20f : 0.50f), Lerp(1.0f, 0.55f, push_));   // with its head on a thing it turns heavily
        Pushes(dt, size);
        Follow(dt, Lerp(kPawAhead, kThingAhead, Smoothstep(0.0f, 1.0f, reach_)), kThingHigh * Smoothstep(0.0f, 1.0f, reach_));
        Decide(dt, still || trembles);
        Compose(dt);
    }

    void Render(uint32_t* pixels, int w, int h, float originX, float originY) const override {
        RenderOpts o{};
        o.originX = originX;
        o.originY = originY;
        o.scale = scale_ * bigger_;
        o.wear = Worn();
        Now n = now;
        if (stroked_ > 0.0f) {   // eyes shut and squeezed, and the head leans into the hand
            const float awake = 1.0f - n.curl.head;
            n.m.glad = std::max(n.m.glad, std::min(1.0f, stroked_ * 4.0f));
            n.m.face.eyeOpen *= 1.0f - Smoothstep(0.25f, 1.0f, stroked_);
            n.m.roll -= 8.0f * kDegToRad * leans_ * stroked_ * awake;
            n.m.pitch -= 4.0f * kDegToRad * stroked_ * awake;
        }
        if (eats_ > 0.0f) {   // the head goes to the food, eyes half shut
            n.m.pitch += 34.0f * kDegToRad * low_ * eats_;
            n.m.head.y -= 15.0f * low_ * eats_;
            n.m.head.z += 8.0f * std::abs(low_) * eats_;
            n.m.glad = std::max(n.m.glad, eats_);
            n.m.face.eyeOpen *= 1.0f - Smoothstep(0.25f, 1.0f, eats_);
        }
        miko::Render(pixels, w, h, Self().animal, Self().temper, n, yaw_ + turned_, o);
    }
    Vec3 Head() const override {
        const FourLeg& c = Self().animal.body;
        return Vec3{c.head.size.x, c.head.at.y, c.head.at.z} * c.size;
    }
    void Icon(uint32_t* pixels, int size) const override { miko::Icon(pixels, size, Self().animal, Self().temper); }

    bool Calm() const override {
        return base_ == Base::kRests && melted_ >= 1.0f && Quiet(rest_) && !Pressing() && !scrolls_ && !busy_ && !held_ && speed_ < kStops && dream_ < 0.0f && std::abs(WrapAngle(toYaw_ - yaw_)) < 0.02f &&
               walk_ + run_ + push_ + scroll_ + knead_ + reach_ < 0.001f && std::abs(smallness_ - (small_ ? 1.0f : 0.0f)) < 0.01f;
    }
    const char* DoingNow() const override {
        if (shaking_) return "shaken";
        if (base_ == Base::kStretches) return "stretches";
        if (pushing_) return "pushes";
        if (Pressing()) return "click";
        if (scrolls_) return "wheel";
        if (kneads_) return "biscuits";
        if (goes_) return runs_ ? "run" : "walk";
        if (base_ == Base::kWoken) return "woken";
        return rest_ < kStands ? "stands" : (rest_ < GivesUp() ? "nods" : (dream_ >= 0.0f ? "dreams" : "sleeps"));
    }
    const Now& Moment() const { return now; }
    float Rested() const { return rest_; }
    void RestFor(float seconds) { rest_ = seconds; }   // for the test program

private:
    static constexpr float kStroke = 0.35f, kBehind = 1.3f, kLazy = 1.8f;   // strokes of the paw for one notch; so many at most still to do; so many a second at most
    static constexpr float kSits = kStands + kDown + 0.55f;                 // the moment of the idle in which it has just sat down and is still awake
    static constexpr float kThingAhead = 80.0f, kThingHigh = 19.0f;         // where the pointer is while Miko pushes: in the middle of the thing at its forehead
    static constexpr float kWalkLong = 36.0f, kRunLong = 150.0f;            // units of one stride

    struct Me {
        Animal animal{};
        moves::Temper temper{};
        int own = 0;
        Me() { ReadNumbers(kNumbers, animal, temper, own); }
    };
    static const Me& Self() {
        static const Me me;
        return me;
    }

    enum class Base { kRests, kWoken, kStretches };
    Base base_ = Base::kRests;
    int luck_ = 0;
    float rest_ = 0.0f;                       // how far it is in what it does while the mouse rests
    float rested_ = 0.0f, woken_ = 0.0f;      // woken so long ago, after so much rest
    float stretch_ = 0.0f, endX_ = 0.0f, endY_ = 0.0f;
    ShakeCounter counter_;
    bool shaking_ = false;

    struct Hit {
        int paw = 1;
        float t = 1e9f, held = 0.0f, much = 0.0f;
        bool down = false, last = false;
    };
    std::array<Hit, 3> hit_{};   // the newest first
    bool held_ = false, pushing_ = false;
    float downX_ = 0.0f, downY_ = 0.0f;

    bool scrolls_ = false, busy_ = false, kneads_ = false;
    float toScroll_ = 0.0f, scrolled_ = 0.0f, sinceWheel_ = 0.0f, busyFor_ = 0.0f, dough_ = 0.0f;

    // How much of each there is, 0 to 1, and how far it has come in it.
    float walk_ = 0.0f, run_ = 0.0f, push_ = 0.0f, go_ = 0.0f, scroll_ = 0.0f, knead_ = 0.0f, reach_ = 0.0f;
    float walked_ = 0.0f, ran_ = 0.0f, shoved_ = 0.0f;
    double clock_ = 0.0;

    Now now{}, below_{}, from_{};
    float melted_ = 1.0f, melts_ = 1.0f, fright_ = 0.0f, lands_ = 0.0f;
    float dream_ = -1.0f, pop_ = -1.0f;

    static void Move(float& amount, bool on, float dt, float up, float down) { amount = Clamp(amount + (on ? dt / up : -dt / down), 0.0f, 1.0f); }
    static float Soft(float amount) { return Smoothstep(0.0f, 1.0f, amount); }
    bool Pressing() const { return hit_[0].t < 0.70f || (hit_[0].down && !pushing_); }

    // What Miko does by itself melts into something else.
    void Change(float seconds) {
        from_ = below_;
        melted_ = 0.0f;
        melts_ = seconds;
    }
    void Rests(float from, float seconds) {
        Change(seconds);
        base_ = Base::kRests;
        rest_ = from;
        ++luck_;
    }
    // The mouse moved or clicked: up.
    void Wakes() {
        if (base_ == Base::kWoken) return;
        if (base_ == Base::kStretches) {
            Change(0.18f);
            rested_ = 0.0f;
        } else {
            if (melted_ < 1.0f) Change(0.22f);
            rested_ = rest_;
        }
        base_ = Base::kWoken;
        woken_ = 0.0f;
    }
    // Somebody scrolls or waits. Miko does that standing if it stands, and sitting if it sits. If it was asleep it sits up
    // for it, slowly and without a fright.
    void GetsReady() {
        if (base_ != Base::kRests) Rests(0.0f, 0.35f);
        if (rest_ <= kSits) return;
        const float asleep = below_.curl.front;
        Change(Lerp(0.45f, 1.15f, asleep));
        rest_ = kSits;
    }

    void Click(int paw, float x, float y) {
        downX_ = stillX_ = x;
        downY_ = stillY_ = y;
        if (shaking_) return;
        if (base_ == Base::kStretches || (base_ == Base::kRests && rest_ > kStands - 0.1f)) Wakes();
        scrolls_ = false;
        idle_ = 0.0f;
        const Hit was = hit_[0];
        if (paw != 0 && was.paw == (was.t < 0.14f ? -paw : paw) && was.t < 0.50f) paw = 0;   // the second press of a double click, or left and right together
        for (Hit& h : hit_) h.down = false;
        hit_[2] = hit_[1];
        hit_[1] = was;
        hit_[1].down = false;
        hit_[0] = {paw, 0.0f, 0.10f, 1.0f, held_, true};
        hit_[1].last = false;
    }

    void Shake(float dx, float dy, float dt, float dpi) {
        const float t = static_cast<float>(now_);
        const bool on = dx != 0.0f || dy != 0.0f ? counter_.Move(t, x_, y_, held_, dpi) : counter_.Rest(t);
        if (on && !shaking_) {
            Change(0.12f);
            base_ = Base::kStretches;
            stretch_ = 0.0f;
            scrolls_ = false;
            for (Hit& h : hit_) h.last = false;
        }
        if (shaking_ && !on) {
            endX_ = x_;
            endY_ = y_;
        }
        shaking_ = on;
        if (base_ != Base::kStretches) return;
        stretch_ = on ? std::min(stretch_ + dt, 0.30f) : stretch_ + dt;   // while it is shaken it only stares
        if (!on && FastHypot(x_ - endX_, y_ - endY_) > kSettle * dpi) Wakes();
        else if (stretch_ >= kShakenSeconds) Rests(kHalfAsleep, 0.50f);
    }
    static constexpr float kHalfAsleep = 3.5f;   // the moment of the idle from which the stretch begins and to which it goes back

    // The button is down and the mouse goes: Miko stays where it is until the thing has come to its forehead, then it pushes.
    // When the button comes up it walks the little way to the pointer.
    void Pushes(float dt, float size) {
        const float gone = FastHypot(x_ - downX_, y_ - downY_);
        if (held_ && !pushing_ && !shaking_ && gone >= std::max(8.0f, 11.0f * size)) pushing_ = true;
        if (pushing_) reach_ = std::min(std::max(reach_, gone / ((kThingAhead - kPawAhead) * scale_)), std::min(reach_ + dt / 0.18f, 1.0f));
        else reach_ = std::max(0.0f, reach_ - dt / 0.60f);
        Move(push_, pushing_ && reach_ > 0.35f, dt, 0.20f, 0.30f);
        Move(go_, pushing_ && speed_ > kStops, dt, 0.25f, 0.40f);
        shoved_ += kShoves * Clamp(speed_ / 60.0f, 0.8f, 1.7f) * Soft(go_) * dt;
    }

    void Decide(float dt, bool locked) {
        clock_ += static_cast<double>(dt);
        if (clock_ >= 14400.0) clock_ -= 14400.0;
        else if (walk_ <= 0.0f && push_ <= 0.0f && clock_ >= 1800.0) clock_ -= 1800.0;
        for (size_t i = 0; i < hit_.size(); ++i) {
            Hit& h = hit_[i];
            h.t = std::min(h.t + dt, 1e6f);
            h.down = h.down && held_;
            if (h.down) h.held = h.t + 0.05f;
            const bool lifted = goes_ && h.t > 0.17f && !h.down;   // the press is always seen, then the mouse may take over
            Move(h.much, h.last && !lifted, dt, 0.01f, i == 0 ? 0.16f : 0.06f);
            if (lifted) h.last = false;
        }

        // The wheel.
        sinceWheel_ += dt;
        if (scrolls_) {
            const float step = Clamp(toScroll_ * (1.0f - std::exp(-dt / 0.16f)), -kLazy * dt, kLazy * dt);
            if (scroll_ > 0.5f) {
                scrolled_ += step;
                toScroll_ -= step;
            }
            if (sinceWheel_ > 0.75f && std::abs(toScroll_) < 0.08f) scrolls_ = false;
        } else {
            toScroll_ = 0.0f;
        }
        Move(scroll_, scrolls_ && below_.curl.front < 0.5f, dt, 0.16f, 0.45f);

        // The waiting cursor. A short flash of it is not worth getting up for.
        busyFor_ = busy_ ? busyFor_ + dt : 0.0f;
        const bool kneads = busyFor_ > 0.15f && !goes_ && !held_ && !Pressing() && !scrolls_ && base_ != Base::kStretches && idle_ > 0.10f;
        if (kneads && !kneads_) {
            GetsReady();
            if (rest_ < kStands) {
                Change(0.25f);
                rest_ = kStands;
            }
        }
        kneads_ = kneads;
        Move(knead_, kneads_ && below_.curl.front < 0.5f, dt, 0.45f, 0.35f);
        dough_ = knead_ > 0.0f ? dough_ + dt : 0.0f;

        // Its feet.
        const bool free = !locked && !pushing_ && !(hit_[0].t < 0.17f) && !(base_ == Base::kWoken && woken_ < lands_);
        const bool runs = free && runs_, walks = free && !runs && (goes_ || reach_ > 0.02f);
        Move(run_, runs, dt, 0.18f, 0.28f);
        Move(walk_, walks, dt, run_ > 0.0f ? 0.28f : 0.20f, runs ? 0.18f : 0.40f);
        walked_ += Clamp(speed_ / kWalkLong, kStrides, 2.2f) * dt;
        ran_ += kLeaps * Clamp(speed_ / (kRunLong * kLeaps), 0.85f, 1.45f) * dt;
        if (walk_ <= 0.0f) walked_ = 0.0f;
        if (run_ <= 0.0f) ran_ = 0.0f;

        // What it does by itself.
        if (base_ == Base::kWoken) {
            woken_ += dt;
            const bool over = woken_ > (rested_ > kStands + kDown ? 2.4f : 0.85f);
            if (over && !goes_ && !held_ && !pushing_ && !Pressing() && walk_ + run_ + push_ + reach_ <= 0.0f) Rests(0.0f, 0.50f);
        } else if (base_ == Base::kRests) {
            const bool waits = scrolls_ || kneads_;
            if (waits && rest_ <= kSits) {
                if (rest_ >= kStands) rest_ = std::min(rest_ + (kneads_ ? 1.5f : 1.0f) * dt, kSits);   // it finishes sitting down
            } else if (!Pressing() && scroll_ < 0.3f && knead_ < 0.3f) {
                rest_ += dt;
            }
            if (rest_ > GivesUp() + 1800.0f && dream_ < 0.0f) StartAgain();
        }
    }
    // It has slept so long that the numbers get big: the same sleep, from its beginning.
    void StartAgain() {
        Rests(GivesUp() + 12.0f, 0.60f);
        now_ = 0.0;
        stirredAt_ = handAt_ = -1e9;
        counter_ = {};
        clock_ = 0.0;
    }

    void Compose(float dt) {
        const moves::Temper& p = Self().temper;
        Now n{};
        fright_ = lands_ = 0.0f;
        if (base_ == Base::kRests) n = Idle(p, rest_, luck_);
        else if (base_ == Base::kWoken) n = Rouse(p, rested_, woken_, luck_, &fright_, &lands_);
        else {
            n = Idle(p, kHalfAsleep);
            Shaken(n.m, stretch_);
            n.shade = ShadeWhile(stretch_);
        }
        // A dream bursts when anything disturbs it.
        const bool dreams = base_ == Base::kRests && n.dream >= 0.0f;
        if (dreams) {
            dream_ = n.dream;
            pop_ = -1.0f;
        } else if (dream_ >= 0.0f) {
            pop_ = std::max(pop_, 0.0f) + dt;
            if (pop_ > 0.20f) dream_ = pop_ = -1.0f;
        }
        melted_ = std::min(1.0f, melted_ + dt / melts_);
        if (melted_ < 1.0f) n = Blend(from_, n, Soft(melted_));
        n.dream = dream_;
        n.pop = pop_;
        below_ = n;

        Rest& m = n.m;
        const float push = Soft(push_), sits = 1.0f - Smoothstep(0.0f, 0.8f, n.curl.front);
        Knead(m, p, dough_, Soft(knead_) * sits);
        Scroll(m, p, scrolled_, Soft(scroll_) * sits);
        const float clk = static_cast<float>(clock_);
        Walk(m, p, walked_, Soft(walk_), 1.0f - fright_, clk);
        Run(m, p, ran_, Soft(run_));
        for (size_t i = hit_.size(); i-- > 0;) Press(m, p, hit_[i].paw, hit_[i].t, hit_[i].held, Soft(hit_[i].much) * (1.0f - push));
        Push(m, p, shoved_, push, Soft(go_), clk);
        now = n;
    }
};

}  // namespace miko
}  // namespace creature
}  // namespace cat
