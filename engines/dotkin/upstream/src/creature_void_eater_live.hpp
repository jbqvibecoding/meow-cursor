#pragma once

// VOID EATER in the app. What the mouse does goes in; where he stands and which of his moves he is in comes out. The moves
// themselves are in the other creature_void_eater files; here they only follow each other.
//
// One thing holds it all together: whenever he changes from one move to another, the last picture of him melts into the
// new move within about a tenth of a second (Change). So the mouse can end anything he does at once, and nothing jumps.

#include "creature_on_screen.hpp"
#include "creature_void_eater_liquid.hpp"

namespace cat {
namespace creature {
namespace void_eater {

// ---- What he does while the mouse rests, in this order. Any movement of the mouse, click or scroll starts it again.
inline constexpr float kStandFor = 12.0f;                  // stands, with his small things
//                                                            sits down, and does his five small sitting things once
inline constexpr float kBallWait = 1.0f, kAfterBall = 2.5f;   // the void ball, and a while after it
//                                                            lies down and keeps watch for as long as the mouse rests

inline constexpr float kPawDragging = 34.0f;   // the pointer is so far in front of his middle when it is under the paw that drags

void DrawIcon(uint32_t* pixels, int size);

class Live : public OnScreen {
public:
    void Reset(float x, float y) override {
        const Outfit has = outfit_;
        *this = Live{};
        outfit_ = has;
        StartAt(x, y);
    }
    void LeftDown(float x, float y) override {
        held_ = true;
        heldFor_ = 0.0f;
        Click(1, x, y);
    }
    void LeftUp() override {
        held_ = false;
        if (doing_ == Doing::kDrag && letGo_ > dragT_) letGo_ = dragT_;
    }
    void RightDown(float x, float y) override { Click(-1, x, y); }
    void MiddleDown(float x, float y) override { Click(0, x, y); }
    void Wheel(float notches) override {
        if (notches == 0.0f || (doing_ == Doing::kDrag && letGo_ >= kNever) || Melted()) return;
        if (goes_ && now_ - stirredAt_ < 0.12) return;   // the mouse is on its way, that goes first
        const float t = Now();
        if (movedOn_ < kNever) {
            if (t - movedOn_ < 0.12f) return;
            scrolls_ = 0;
            movedOn_ = kNever;
        }
        if (scrolls_ == 0) {
            scrollX_ = x_;
            scrollY_ = y_;
            movedOn_ = kNever;
            Disturbed();
            if (blows_ > 0 || doing_ != Doing::kRest) Stand(0.10f);
        }
        notches = Clamp(notches, -4.0f, 4.0f);
        if (scrolls_ > 0 && t - scroll_[scrolls_ - 1].at < 0.015f && scroll_[scrolls_ - 1].by * notches > 0.0f) {
            scroll_[scrolls_ - 1].by += notches;
            return;
        }
        if (scrolls_ == static_cast<int>(scroll_.size())) {
            std::copy(scroll_.begin() + 1, scroll_.end(), scroll_.begin());
            --scrolls_;
        }
        scroll_[scrolls_++] = {t, notches};
    }
    void SetBusy(bool busy) override { busy_ = busy; }

    void Update(float dt, float x, float y, float size, float dpi) override {
        dt = Clamp(dt, 0.0005f, 0.05f);
        Shows(!liquid_.on, dt);
        const auto [dx, dy] = Comes(dt, x, y, size);
        Shake(dx, dy, dpi);
        Stir(dt);
        Way(dx, dy, dpi, Melted(), (scrolls_ > 0 && movedOn_ >= kNever) || Trembles(dpi));
        Goes(dt);
        Decide(dt, size, dpi);
        Compose();
    }

    void Render(uint32_t* pixels, int w, int h, float originX, float originY) const override {
        RenderOpts o{};
        o.originX = originX;
        o.originY = originY;
        o.scale = scale_ * bigger_;
        o.wear = Worn();
        Rest m = m_;
        if (stroked_ > 0.0f) {   // glad eyes, and his head leans into the hand
            const float open = std::min(m.lid[0], m.lid[1]);
            m.face.eyeHappy = Lerp(m.face.eyeHappy, 1.0f, stroked_ * open);
            m.face.eyeOpen = Lerp(m.face.eyeOpen, 1.0f, stroked_);
            m.roll -= 9.0f * kDegToRad * leans_ * stroked_;
            m.pitch -= 5.0f * kDegToRad * stroked_;
        }
        if (eats_ > 0.0f) {   // the head goes to the food, eyes half shut
            m.pitch += 34.0f * kDegToRad * low_ * eats_;
            m.head.y -= 15.0f * low_ * eats_;
            m.head.z += 8.0f * std::abs(low_) * eats_;
            m.face.eyeHappy = std::max(m.face.eyeHappy, eats_);
        }
        if (liquid_.on) RenderLiquid(pixels, w, h, yaw_ + turned_, m, liquid_, o);
        else RenderFeast(pixels, w, h, yaw_ + turned_, m, ball_, o);
    }

    Vec3 Head() const override {
        const FourLeg c = Shape(0.0f, 0.0f);
        return Vec3{c.head.size.x, c.head.at.y, c.head.at.z} * c.size;
    }
    void Icon(uint32_t* pixels, int size) const override { DrawIcon(pixels, size); }
    bool Calm() const override {
        return doing_ == Doing::kRest && now_ - changedAt_ > changeFor_ && blows_ == 0 && scrolls_ == 0 && loadAt_ >= kNever && !busy_ &&
               !Shaken() && Quiet(rest_) && speed_ < kStops && std::abs(smallness_ - (small_ ? 1.0f : 0.0f)) < 0.01f;
    }
    const char* DoingNow() const override {
        if (Melted()) return "shaken";
        if (scrolls_ > 0) return "wheel";
        if (blows_ > 0) return "click";
        switch (doing_) {
            case Doing::kWalk: return steady_ ? "walk" : "stops";
            case Doing::kRun: return "run";
            case Doing::kDrag: return "drag";
            default: break;
        }
        return rest_ < kStandFor ? "stands" : (rest_ < SitsFrom() ? "sits down" : (rest_ < BallFrom() ? "sits" : (rest_ < LiesFrom() ? "void ball" : "on watch")));
    }
    const Rest& Moment() const { return m_; }

private:
    enum class Doing { kRest, kWalk, kRun, kDrag };

    Doing doing_ = Doing::kRest;
    float rest_ = 0.0f;           // how far he is in what he does while the mouse rests
    int round_ = 0;               // so that his small things come in another order each time

    // His steps. While he goes, the walk is always one that has been going for a while; only where he is in a round changes.
    Trip trip_{};
    float walkT_ = 0.0f, stepRound_ = 0.65f, pace_ = kMajestic, runT_ = 10.0f;
    bool steady_ = false;

    bool held_ = false;
    float heldFor_ = 0.0f, downX_ = 0.0f, downY_ = 0.0f;
    float dragT_ = 0.0f, letGo_ = kNever, reach_ = 0.0f;   // seconds since the button went down, and when it came up
    bool hauls_ = false;                                  // the mouse has really moved with it

    std::array<Blow, 40> blow_{};
    int blows_ = 0;
    std::array<Scroll, 80> scroll_{};
    int scrolls_ = 0;
    float scrollX_ = 0.0f, scrollY_ = 0.0f, movedOn_ = kNever;

    bool busy_ = false;
    float busyFor_ = 0.0f, loadAt_ = kNever, loaded_ = kNever;

    ShakeCounter counter_;
    bool shaking_ = false;
    void_eater::Shaken shaken_{-1e9f, -1e9f};
    float onWay_ = kNever, endX_ = 0.0f, endY_ = 0.0f;
    Vec2 push_{};

    Rest shown_{}, from_{}, m_{};
    PieceOfVoid ball_{}, fromBall_{};
    Liquid liquid_{};
    double changedAt_ = -1e9;
    float changeFor_ = 0.0f;

    float Now() const { return static_cast<float>(now_); }
    bool Trembles(float dpi) const { return blows_ > 0 && FastHypot(x_ - downX_, y_ - downY_) < 6.0f * dpi; }
    bool Shaken() const { return shaken_.on > -1e8f; }
    bool Melted() const { return Shaken() && onWay_ >= kNever && (shaking_ || liquid_.on); }

    static float SitsFrom() { return kStandFor + kDownSeconds; }
    static float BallFrom() { static const float all = RoundSeconds(true); return SitsFrom() + all; }
    static float LiesFrom() { return BallFrom() + kBallWait + kFeastSeconds + kAfterBall; }

    // What he shows now melts into what comes next.
    void Change(float seconds) {
        from_ = shown_;
        fromBall_ = ball_;
        changedAt_ = now_;
        changeFor_ = seconds;
    }

    // Something happened with the mouse: whatever he did while it rested is over.
    void Disturbed() {
        idle_ = 0.0f;
        if (doing_ == Doing::kRest && !(rest_ < kStandFor && Quiet(rest_))) Change(0.12f);
        if (rest_ > 2.0f) ++round_;
        rest_ = 0.0f;
    }
    // Whatever he does is over; he stands.
    void Stand(float seconds) {
        Change(seconds);
        doing_ = Doing::kRest;
        rest_ = walkT_ = 0.0f;
        steady_ = false;
        blows_ = 0;
    }

    void Click(int side, float x, float y) {
        downX_ = x;
        downY_ = y;
        if (Melted() || (doing_ == Doing::kDrag && letGo_ >= kNever)) return;
        const float t = Now();
        if (blows_ > 0 && side != 0 && blow_[blows_ - 1].side == -side && t - blow_[blows_ - 1].at < 0.14f) side = 0;   // left and right together
        Disturbed();
        if (doing_ != Doing::kRest) Stand(0.10f);
        scrolls_ = 0;
        movedOn_ = kNever;
        if (blows_ == static_cast<int>(blow_.size())) {
            std::copy(blow_.begin() + 1, blow_.end(), blow_.begin());
            --blows_;
        }
        blow_[blows_++] = {t, side};
        stillX_ = x;
        stillY_ = y;
    }

    void Shake(float dx, float dy, float dpi) {
        const float t = Now();
        const bool on = dx != 0.0f || dy != 0.0f ? counter_.Move(t, x_, y_, held_, dpi) : counter_.Rest(t);
        if (on && !shaking_) {
            shaken_ = {t, 1e9f};
            onWay_ = kNever;
            scrolls_ = 0;
            movedOn_ = kNever;
            Stand(0.10f);
        }
        if (!on && shaking_) {
            shaken_.off = t;
            endX_ = x_;
            endY_ = y_;
        }
        shaking_ = on;
        if (Shaken() && !on && onWay_ >= kNever && FastHypot(x_ - endX_, y_ - endY_) > kSettle * dpi) onWay_ = t;
        if (Shaken() && !on && t - shaken_.off > kWholeAt + kInPieces + 1.0f) shaken_ = {-1e9f, -1e9f};
        // his drops hang behind the mouse
        const float fade = std::exp(-9.0f * static_cast<float>(now_ - pushedAt_)), pull = 0.12f / std::max(dpi, 0.5f);
        pushedAt_ = now_;
        push_ = {Clamp(push_.x * fade - dx * pull, -16.0f, 16.0f), Clamp(push_.y * fade + dy * pull, -16.0f, 16.0f)};
    }
    double pushedAt_ = 0.0;

    // Did the mouse move, or does it only tremble? The deeper he rests, the more it takes.
    void Stir(float dt) {
        const float need = doing_ == Doing::kRest && rest_ > LiesFrom() ? 5.0f : (doing_ == Doing::kRest && rest_ > kStandFor ? 3.5f : 2.5f);
        if (Stirs(need)) {
            Disturbed();
        } else if (held_ && hauls_) {
            idle_ = 0.0f;
        } else {
            idle_ += dt;
        }
    }

    // Where he stands and which way he looks. The pointer is always right at his front paws.
    void Goes(float dt) {
        Turn(dt, blows_ == 0 && !(held_ && hauls_), busy_ ? 0.20f : (std::cos(yaw_) < 0.0f ? 1.20f : 0.50f));
        const bool drags = doing_ == Doing::kDrag && hauls_ && dragT_ < letGo_ + 0.20f;
        reach_ += ((drags ? 1.0f : 0.0f) - reach_) * (1.0f - std::exp(-dt / (drags ? 0.065f : 0.16f)));
        Follow(dt, Lerp(kPawAhead, kPawDragging, reach_));
    }

    // One moment of walking: on and on while he goes; then he slows down and puts his paws where they belong.
    void Step(float dt, bool goes) {
        const float pace = Clamp(speed_ / kStrideLength, kMajestic, 2.6f);   // so fast that his paws do not slide
        if (goes) {
            if (!steady_) {
                stepRound_ = walkT_ > 0.0f ? Frac(trip_.Round(walkT_)) : 0.65f;
                pace_ = pace;
                steady_ = true;
                Change(0.13f);
            }
            pace_ += (pace - pace_) * (1.0f - std::exp(-dt / 0.12f));
            stepRound_ = Frac(stepRound_ + pace_ * dt);
            GoOn(pace_);
        } else if (steady_) {
            steady_ = false;
            GoOn(pace_ / kStopsFaster);
            trip_.stop = walkT_;
            Change(0.13f);
        } else if (walkT_ > 0.0f) {
            walkT_ += kStopsFaster * dt;
        }
    }
    static constexpr float kStopsFaster = 1.6f;   // the mouse has already stopped, so he does not take his time
    // A walk that began long ago and has come to stepRound_.
    void GoOn(float pace) {
        trip_ = {1e9f, pace};
        walkT_ = (8.0f + stepRound_ - 0.65f) / pace;
    }
    bool Stopped() const { return !steady_ && (walkT_ <= 0.0f || walkT_ > trip_.stop + kSlowDown + kTailLate); }

    void Decide(float dt, float size, float dpi) {
        const float t = Now();
        // The waiting cursor. Update before any early drag return so loading rings never freeze mid-drag.
        busyFor_ = busy_ ? busyFor_ + dt : 0.0f;
        if (loadAt_ >= kNever && busyFor_ > 0.15f) {
            loadAt_ = t;
            loaded_ = kNever;
        }
        if (loadAt_ < kNever && !busy_) loaded_ = std::min(loaded_, t - loadAt_);
        if (loadAt_ < kNever && loaded_ < kNever && t - loadAt_ > loaded_ + kLoadedSeconds) loadAt_ = kNever;

        // The wheel: over as soon as the mouse goes on its way.
        if (scrolls_ > 0) {
            if (movedOn_ >= kNever && FastHypot(x_ - scrollX_, y_ - scrollY_) > 12.0f * dpi) movedOn_ = t;
            if (t - scroll_[scrolls_ - 1].at > 1.0f || t - movedOn_ > 0.30f) {
                scrolls_ = 0;
                movedOn_ = kNever;
            }
        }
        // A click: the blow is always seen; then the mouse may take over.
        const bool struck = blows_ == 0 || t - blow_[blows_ - 1].at > 0.17f;
        if (blows_ > 0 && t - blow_[blows_ - 1].at > 2.6f) blows_ = 0;
        const bool locked = Melted() || held_ || Trembles(dpi) || !struck || (scrolls_ > 0 && movedOn_ >= kNever);

        if (held_) heldFor_ += dt;
        if (held_ && doing_ != Doing::kDrag && !Melted()) {
            const bool moved = FastHypot(x_ - downX_, y_ - downY_) >= std::max(8.0f, 11.0f * size);
            if (moved || heldFor_ > 0.50f) {   // held down: his paw stays on it, as if it were a click that does not end
                Change(0.10f);
                doing_ = Doing::kDrag;
                dragT_ = heldFor_ - dt;
                letGo_ = kNever;
                hauls_ = moved;
                blows_ = scrolls_ = 0;
                movedOn_ = kNever;
                walkT_ = 0.0f;
                steady_ = false;
                trip_ = {};
            }
        }
        if (doing_ == Doing::kDrag) {
            dragT_ += dt;
            hauls_ = hauls_ || (held_ && FastHypot(x_ - downX_, y_ - downY_) >= std::max(8.0f, 11.0f * size));
            if (letGo_ >= kNever || !goes_) {
                Step(dt, goes_ && hauls_);
                if (dragT_ < letGo_ + 2.0f || !Stopped()) return;
                doing_ = Doing::kRest;   // he stands again, exactly as before
                hauls_ = false;
                rest_ = 0.0f;
                return;
            }
            hauls_ = false;
        }

        if (goes_ && !locked) {
            const Doing next = runs_ ? Doing::kRun : Doing::kWalk;
            if (doing_ != next) {
                Change(0.14f);
                doing_ = next;
                blows_ = 0;
                steady_ = false;
                walkT_ = 0.0f;
            }
        } else if (doing_ == Doing::kRun) {   // out of a run he falls into a walk for a moment
            Change(0.14f);
            doing_ = Doing::kWalk;
            steady_ = true;
            pace_ = Clamp(speed_ / kStrideLength, kMajestic, 2.6f);
        }
        if (doing_ == Doing::kRun) {
            runT_ += Clamp(speed_ / (kRunStride * kRunPace), 0.8f, 1.7f) * dt;
            runT_ -= std::floor(runT_ - 10.0f);   // two strides are one second of it
        }
        if (doing_ == Doing::kWalk) {
            Step(dt, goes_ && !locked);
            if (Stopped()) {
                doing_ = Doing::kRest;
                rest_ = 0.0f;
            }
        }
        if (doing_ == Doing::kRest) {
            walkT_ = 0.0f;
            steady_ = false;
            if (blows_ == 0 && scrolls_ == 0 && !Shaken()) rest_ += dt;
            else rest_ = 0.0f;
            if (now_ > 1800.0 && Calm()) StartAgain();
        }
    }

    void StartAgain() {
        Change(0.6f);
        now_ = pushedAt_ = changedAt_ = 0.0;
        stirredAt_ = handAt_ = -1e9;
        movedOn_ = onWay_ = loadAt_ = loaded_ = kNever;
        counter_ = {};
        if (rest_ > LiesFrom() + kLieSeconds) rest_ = LiesFrom() + kLieSeconds;
    }

    // Is there only his breath and his tail to see at this point of his rest?
    bool Quiet(float r) const {
        const auto still = [&](bool sitting, float t) {   // the same times as in Things
            const Round order = OrderOf(sitting, round_);
            float from = 0.0f;
            for (size_t i = 0; i < order.size(); ++i) {
                const float wait = from + kPause * (0.55f + 0.45f * Chance(round_ * 8 + static_cast<int>(i) + 1000)), length = kActSeconds[static_cast<size_t>(order[i])];
                if (t >= wait && t < wait + length + 0.3f) return false;
                from += length + kPause;
            }
            return true;
        };
        if (r < kStandFor) return still(false, r);
        if (r < SitsFrom()) return false;
        if (r < BallFrom()) return r > SitsFrom() + 0.5f && still(true, r - SitsFrom());
        if (r < LiesFrom()) return r > LiesFrom() - kAfterBall + 0.5f;
        return r > LiesFrom() + kLieSeconds;
    }

    Rest AtRest(float t) {
        Rest m{};
        float r = rest_;
        if (r < kStandFor) {
            Things(m, false, round_, r, kStandFor);
        } else if (r < SitsFrom()) {
            SitDown(m, r - kStandFor);
        } else {
            Seat(m);
            if (r < BallFrom()) Things(m, true, round_, r - SitsFrom());
            else if ((r -= LiesFrom()) >= kLieSeconds) Vigil(m, r - kLieSeconds);
            else if (r > 0.0f) LieDown(m, r);
        }
        Alive(m, t);
        if (rest_ >= BallFrom()) ball_ = Feast(m, rest_ - BallFrom() - kBallWait);
        if (rest_ >= LiesFrom()) LayTail(m, rest_ - LiesFrom() - kLieSeconds, yaw_);
        return m;
    }

    void Compose() {
        const float t = Now();
        Rest m;
        ball_ = {};
        switch (doing_) {
            case Doing::kWalk: m = Walk(trip_, walkT_, t); break;
            case Doing::kRun: m = Run(Dash{}, runT_, t); break;
            case Doing::kDrag: m = Drag({dragT_ - walkT_, dragT_ - walkT_ + trip_.stop, letGo_, trip_.pace}, dragT_, t); break;
            default: m = AtRest(t); break;
        }
        const float u = changeFor_ > 0.0f ? static_cast<float>(now_ - changedAt_) / changeFor_ : 1.0f;
        if (u < 1.0f) {
            m = Blend(from_, m, Smoothstep(0.0f, 1.0f, u));
            if (ball_.size <= 0.0f) {   // the mouse moved: the void is gone
                ball_ = fromBall_;
                ball_.size *= 1.0f - Smoothstep(0.0f, 1.0f, u);
            }
        }
        if (blows_ > 0) Swat(m, blow_.data(), blows_, t);   // on top, so that a click always lands at once
        shown_ = m;
        if (scrolls_ > 0) Hover(m, scroll_.data(), scrolls_, t, yaw_, movedOn_);
        if (loadAt_ < kNever) Loading(m, t - loadAt_, loaded_);
        liquid_ = {};
        if (Shaken()) liquid_ = Splash(m, &shaken_, 1, t, push_, onWay_);
        m_ = m;
    }
};

// His face for the tray and the program file: straight to us, both ring eyes, no inner lines.
inline void DrawIcon(uint32_t* pixels, int size) {
    Rest m{};
    Seat(m);
    m.plain = 1.0f;
    for (TailBit& b : m.tail) b.lift = -80.0f;   // on the floor, not behind his ears
    RenderOpts o{};
    o.drawShadow = false;
    o.scale = 0.0175f * static_cast<float>(size);
    o.originX = 0.50f * static_cast<float>(size);
    o.originY = 1.42f * static_cast<float>(size);
    RenderRest(pixels, size, size, 0.0f, m, o);
}

}  // namespace void_eater
}  // namespace creature
}  // namespace cat
