//! Thú cưng quyết định làm gì theo chuột. Tọa độ là điểm ảnh màn hình, trục y hướng xuống.
//!
//! Mọi điều nó biết về chuột đều là trí nhớ phai dần (`Memory`), không lưu lại đường đi.
use crate::math::{settle, smooth, wrap, V3};
use crate::pose::{Act, Animator, Heart, HEARTS, REST};
use crate::rig;
use std::f32::consts::{FRAC_PI_2, TAU};

/// Những gì chuột đã làm từ khung hình trước.
#[derive(Clone, Copy, Debug, Default)]
pub struct Mouse {
    pub x: f32,
    pub y: f32,
    pub left_clicks: u32,
    pub right_clicks: u32,
    pub middle_clicks: u32,
    pub left_down: bool,
    pub any_down: bool,
    /// Số nấc con lăn, dương là cuộn lên.
    pub scroll: f32,
    pub busy: bool,
    /// Vừa có gõ phím. Phím nào thì không ai biết.
    pub typed: bool,
    /// Đang giữ phím Ctrl để vuốt ve.
    pub ctrl: bool,
}

/// Độ dẹt của mặt đất khi nhìn từ trên xuống.
pub const GROUND: f32 = 0.3335;
/// Hướng đứng nghỉ, mặt hơi quay về phía người xem.
pub const REST_LEFT: f32 = -FRAC_PI_2 - 0.95;
const REST_RIGHT: f32 = -FRAC_PI_2 + 0.95;
/// Hướng nằm ngửa, gần như nằm ngang để thấy rõ cả thân.
const LYING_LEFT: f32 = -2.8;
const LYING_RIGHT: f32 = -0.35;

/// Để chuột yên bao nhiêu giây thì làm gì.
const RESTING: [(f32, Act); 5] = [(0.0, Act::Idle), (3.0, Act::Sit), (13.0, Act::Stretch), (14.5, Act::Sit), (25.0, Act::Sleep)];

/// Gõ ngớt chừng này giây thì cất bàn phím.
const TYPING: f32 = 2.5;
/// Gõ liền mấy cái mới lấy bàn phím ra, để phím tắt lẻ không làm phiền. Mỗi phím có lúc nhấn và lúc nhả.
const WARMED_UP: f32 = 4.0;

/// Giữ Ctrl quá chừng này giây mới là muốn vuốt, để phím tắt không làm con thú khựng lại.
const HOLD_CTRL: f32 = 0.2;
/// Vuốt liền bao nhiêu giây thì mèo rừ, và bao nhiêu giây thì khoái quá nằm ngửa ra.
const PURR_AFTER: f32 = 2.2;
const BLISS_AFTER: f32 = 4.0;
/// Ngừng tay bao lâu thì thôi nằm ngửa, ngồi dậy chờ.
const MISSED: f32 = 3.0;

/// Trí nhớ về chuột. Độ dài tính theo đơn vị khung xương, trục y hướng lên.
#[derive(Default)]
struct Memory {
    last: Option<(f32, f32)>,
    /// Quãng đường gần đây, dùng để biết đang đi hướng nào.
    drift: (f32, f32),
    /// Đoạn đang đi dở, đủ dài mới tính là một bước để bỏ qua rung tay.
    stretch: (f32, f32),
    direction: Option<f32>,
    /// Đã quay cùng một chiều bao nhiêu, tính bằng vòng.
    whirl: f32,
    /// Đã đổi chiều đột ngột bao nhiêu lần.
    flips: f32,
    /// Đi nhanh cỡ nào.
    haste: f32,
}

impl Memory {
    /// Quay hay lắc quá mức này thì ngã hoặc rù.
    const DIZZY: f32 = 1.9;
    const SHAKEN: f32 = 3.2;
    const HARD: f32 = 1200.0;

    fn watch(&mut self, x: f32, y: f32, scale: f32, dt: f32) {
        let last = self.last.replace((x, y)).unwrap_or((x, y));
        let (dx, dy) = ((x - last.0) / scale, (last.1 - y) / scale);
        let fade = |span: f32| (-dt / span).exp();
        self.drift = (self.drift.0 * fade(0.1) + dx, self.drift.1 * fade(0.1) + dy);
        self.whirl *= fade(2.0);
        self.flips *= fade(0.9);
        self.haste += (dx.hypot(dy) / dt - self.haste) * (1.0 - fade(0.4));

        self.stretch = (self.stretch.0 + dx, self.stretch.1 + dy);
        if self.stretch.0.hypot(self.stretch.1) < 9.0 {
            return;
        }
        let direction = self.stretch.1.atan2(self.stretch.0);
        self.stretch = (0.0, 0.0);
        if let Some(before) = self.direction.replace(direction) {
            let turn = wrap(direction - before);
            // Quay ngoắt gần nửa vòng là lắc qua lại, không phải đi vòng.
            if turn.abs() > 2.3 {
                self.flips += 1.0;
            } else {
                self.whirl += turn / TAU;
            }
        }
    }
    fn dizziness(&self) -> f32 {
        (self.whirl.abs() / Self::DIZZY).min(1.0)
    }
    fn shaken(&self) -> bool {
        self.flips > Self::SHAKEN && self.dizziness() < 0.4
    }
    /// Quên chuyện quay và lắc, vẫn nhớ chuột đang ở đâu.
    fn calm(&mut self) {
        (self.whirl, self.flips, self.direction, self.stretch) = (0.0, 0.0, None, (0.0, 0.0));
    }
}

/// Từ một điểm tới đoạn thẳng nối `a` và `b` còn bao xa.
fn near(p: (f32, f32), a: (f32, f32), b: (f32, f32)) -> f32 {
    let (ex, ey, px, py) = (b.0 - a.0, b.1 - a.1, p.0 - a.0, p.1 - a.1);
    let along = ((px * ex + py * ey) / (ex * ex + ey * ey).max(1e-4)).clamp(0.0, 1.0);
    (px - ex * along).hypot(py - ey * along)
}

pub struct Follower {
    pub anim: Animator,
    /// Điểm mặt đất ngay dưới thân mèo.
    pub x: f32,
    pub y: f32,
    vx: f32,
    vy: f32,
    /// Điểm ảnh trên mỗi đơn vị khung xương.
    pub scale: f32,
    memory: Memory,
    /// Điểm trên khung xương đang được đưa tới chỗ chuột.
    touch: V3,
    wanted: f32,
    idle: f32,
    since_scroll: f32,
    since_key: f32,
    /// Gần đây gõ bao nhiêu cái, phai dần.
    keys: f32,
    /// Chỗ bấm chuột trái xuống, và đã kéo đi hay chưa.
    pressed: Option<(f32, f32)>,
    dragging: bool,
    /// Vừa ngã hay rù xong thì một lúc nữa mới choáng lại.
    steady: f32,
    /// Đã giữ Ctrl bao lâu.
    ctrl: f32,
    /// Đã vuốt được bao nhiêu giây, ngừng tay thì vơi dần; và ngừng tay bao lâu rồi.
    stroked: f32,
    since_stroke: f32,
    /// Nằm ngửa chán rồi, ngồi chờ vuốt tiếp.
    waiting: bool,
    /// Còn bao lâu nữa thì tới trái tim kế tiếp, và đã có bao nhiêu trái.
    next_heart: f32,
    hearts: usize,
}

impl Follower {
    pub fn new(x: f32, y: f32, scale: f32) -> Self {
        let mut f = Follower {
            anim: Animator::new(REST_LEFT),
            x,
            y,
            vx: 0.0,
            vy: 0.0,
            scale,
            memory: Memory::default(),
            touch: REST,
            wanted: REST_LEFT,
            idle: 0.0,
            since_scroll: f32::MAX,
            since_key: f32::MAX,
            keys: 0.0,
            pressed: None,
            dragging: false,
            steady: 0.0,
            ctrl: 0.0,
            stroked: 0.0,
            since_stroke: f32::MAX,
            waiting: false,
            next_heart: 0.0,
            hearts: 0,
        };
        (f.x, f.y) = f.spot(x, y);
        f
    }

    /// Thân phải đứng đâu để điểm chạm rơi đúng chỗ chuột.
    fn spot(&self, x: f32, y: f32) -> (f32, f32) {
        let (s, c) = self.anim.heading.sin_cos();
        let at = self.touch;
        let up = (at.0 * s + at.1 * c) * GROUND + at.2 * (1.0 - GROUND * GROUND).sqrt();
        (x - (at.0 * c - at.1 * s) * self.scale, y + up * self.scale)
    }

    /// Mèo đang nằm yên thì vẽ thưa lại cho nhẹ máy. Chờ ngồi xuống, cuộn ngủ và kêu xong mới hạ nhịp.
    pub fn resting(&self) -> bool {
        if self.idle <= 1.0 || self.anim.travel >= 1.0 || self.anim.voice().is_some() {
            return false;
        }
        match self.anim.act() {
            Act::Idle | Act::Wait => true,
            Act::Sit => self.anim.t > 0.9,
            Act::Sleep => self.anim.t > 1.8,
            _ => false,
        }
    }
    pub fn asleep(&self) -> bool {
        self.anim.act() == Act::Sleep && self.anim.t > 2.0
    }
    fn down(&self) -> bool {
        self.anim.act() == Act::Fall && !self.anim.finished()
    }

    pub fn step(&mut self, dt: f32, m: Mouse) {
        let moved = self.memory.last.map_or(0.0, |l| (m.x - l.0).hypot(m.y - l.1));
        let touched = moved > 0.5 || m.scroll != 0.0 || m.left_clicks + m.right_clicks + m.middle_clicks > 0;
        self.idle = if touched { 0.0 } else { self.idle + dt };
        self.since_scroll = if m.scroll != 0.0 { 0.0 } else { self.since_scroll + dt };
        self.steady -= dt;
        self.keys *= (-dt / 1.5).exp();
        if touched {
            self.keys = 0.0;
        }
        if m.typed {
            self.keys += 1.0;
            // Còn gõ thì còn thức: gõ xong ngồi lại, rồi mới tính giờ đi ngủ.
            self.idle = self.idle.min(RESTING[1].0);
            self.anim.strike();
        }
        let typing = self.anim.act() == Act::Type || self.keys >= WARMED_UP;
        self.since_key = if m.typed && typing { 0.0 } else { self.since_key + dt };

        self.memory.watch(m.x, m.y, self.scale, dt);
        if self.down() || self.steady > 0.0 {
            self.memory.calm();
        }
        self.anim.daze += (self.memory.dizziness() - self.anim.daze) * (1.0 - (-6.0 * dt).exp());

        if m.left_clicks > 0 {
            self.pressed = Some((m.x, m.y));
        }
        if !m.left_down {
            (self.pressed, self.dragging) = (None, false);
        }
        self.dragging |= self.pressed.is_some_and(|p| (m.x - p.0).hypot(m.y - p.1) > 6.0 * self.scale);
        self.anim.held = m.any_down;

        self.ctrl = if m.ctrl { self.ctrl + dt } else { 0.0 };
        if self.ctrl > HOLD_CTRL && !self.down() && !self.dragging {
            self.enjoy(dt, &m, moved / self.scale);
            self.anim.step(dt);
            return;
        }
        (self.stroked, self.since_stroke, self.waiting) = (0.0, f32::MAX, false);

        if !self.down() {
            self.face(dt, m.left_down);
            self.go(dt, &m);
            let (act, again) = self.decide(&m);
            self.anim.play(act, again);
        }
        self.tumble(dt, m.scroll);
        self.anim.step(dt);
    }

    /// Quay mặt theo hướng chuột đang đi; đứng lâu thì hơi quay về phía người xem.
    fn face(&mut self, dt: f32, holding: bool) {
        let (dx, dy) = self.memory.drift;
        // Đang rù thì không ngoảnh theo tay lắc mà quay mặt về phía người xem.
        let purring = self.anim.act() == Act::Purr && !self.anim.finished();
        if !purring && dx.hypot(dy) > 5.0 {
            // Mặt đất nhìn nghiêng nên đi lên đi xuống thật ra xa hơn ta thấy.
            self.wanted = (dy / GROUND.sqrt()).atan2(dx);
        } else if purring || (self.idle > 0.4 && !holding) {
            self.wanted = if self.anim.heading.cos() <= 0.0 { REST_LEFT } else { REST_RIGHT };
        }
        self.turn(dt, 19.0);
    }
    fn turn(&mut self, dt: f32, pace: f32) {
        let off = wrap(self.anim.heading - self.wanted);
        let (off, rate) = settle(off, self.anim.turn_rate, pace, 1.0, dt);
        self.anim.heading = wrap(self.wanted + off);
        self.anim.turn_rate = rate;
    }

    /// Giữ Ctrl: thân đứng yên một chỗ, chuột thành bàn tay. Chỉ rê mới là vuốt, vì cú bấm rơi xuống cửa sổ bên dưới.
    fn enjoy(&mut self, dt: f32, m: &Mouse, moved: f32) {
        // Thả Ctrl ra thì mọi chuyện trước đó coi như chưa có.
        self.memory.calm();
        (self.idle, self.keys, self.since_scroll, self.since_key, self.pressed) = (0.0, 0.0, f32::MAX, f32::MAX, None);
        (self.vx, self.vy, self.touch, self.anim.push) = (0.0, 0.0, REST, 0.0);
        self.anim.travel *= (-9.0 * dt).exp();

        let hand = ((m.x - self.x) / self.scale, (self.y - m.y) / self.scale - rig::feet_below_center());
        let [hip, chest, head] = rig::body(&self.anim);
        let touching = near(hand, hip, chest) < 19.0 || near(hand, head, head) < 25.0;
        self.since_stroke = if touching && moved > 0.3 && !m.any_down { 0.0 } else { self.since_stroke + dt };
        let stroking = self.since_stroke < 0.35;
        let before = self.stroked;
        self.stroked = if stroking { before + dt } else { (before - dt * BLISS_AFTER / MISSED).max(0.0) };
        self.waiting &= !stroking;

        let act = if self.anim.act() == Act::Bliss {
            if self.since_stroke > MISSED {
                (self.waiting, self.stroked) = (true, 0.0);
                Act::Sit
            } else {
                Act::Bliss
            }
        } else if self.stroked >= BLISS_AFTER {
            Act::Bliss
        } else if self.waiting {
            Act::Sit
        } else {
            Act::Pet
        };
        self.anim.play(act, false);
        if act == Act::Pet && !self.anim.dog && before < PURR_AFTER && self.stroked >= PURR_AFTER {
            self.anim.purred = 0.0;
        }

        // Nằm ngửa thì xoay ngang để phơi cả bụng, không thì quay mặt về phía người xem.
        let left = self.anim.heading.cos() <= 0.0;
        self.wanted = match (act == Act::Bliss, left) {
            (true, true) => LYING_LEFT,
            (true, false) => LYING_RIGHT,
            (false, true) => REST_LEFT,
            (false, false) => REST_RIGHT,
        };
        self.turn(dt, 9.0);

        let a = &mut self.anim;
        a.joy = if act == Act::Bliss { 1.0 } else { smooth(0.4, 1.6, self.stroked) };
        let (dx, dy) = (hand.0 - head.0, hand.1 - head.1);
        let yaw = wrap((-46.0f32).atan2(dx) - a.heading).clamp(-0.65, 0.65);
        let follow = 1.0 - (-7.0 * dt).exp();
        a.gaze.0 += (yaw - a.gaze.0) * follow;
        a.gaze.1 += ((dy / 60.0).clamp(-0.35, 0.3) - a.gaze.1) * follow;
        a.lean += ((dx / 16.0).clamp(-1.0, 1.0) - a.lean) * follow;

        self.next_heart -= dt;
        let glad = if act == Act::Bliss { a.t > 0.7 } else { a.joy > 0.55 };
        if stroking && glad && self.next_heart <= 0.0 {
            self.next_heart = if act == Act::Bliss { 0.34 } else { 0.62 };
            // Mèo đứng thì tim bay về phía mặt, chừa phía lưng cho bong bóng thoại.
            let side = if act == Act::Pet && !a.dog { [1.1, 0.3, 0.75, 0.0] } else { [1.0, -0.15, -0.9, 0.4] }[self.hearts % 4];
            let up = if act == Act::Bliss { 28.0 } else { 19.0 };
            let x = head.0 + if left { -13.0 } else { 13.0 } * side;
            a.hearts[self.hearts % HEARTS] = Heart { x, y: head.1 + up, age: 0.0, size: [6.2, 5.0, 6.8, 5.4][self.hearts % 4] };
            self.hearts += 1;
        }
    }

    /// Chạy tới chỗ chuột: nhanh dần rồi hãm lại êm, không vọt quá.
    fn go(&mut self, dt: f32, m: &Mouse) {
        // Buông con mồi ra thì rút về từ từ để không phải bước lùi.
        self.touch = self.anim.touch().unwrap_or(self.touch.mix(REST, 1.0 - (-4.0 * dt).exp()));
        let pace = match self.anim.act() {
            Act::Drag => 240.0,
            act if act.is_paw() => 45.0,
            _ if m.left_down => 26.0,
            _ => 15.0,
        };
        let (gx, gy) = self.spot(m.x, m.y);
        let (ox, vx) = settle(self.x - gx, self.vx, pace, 1.0, dt);
        let (oy, vy) = settle(self.y - gy, self.vy, pace, 1.0, dt);
        // Tim còn bay thì ở lại chỗ cũ, không chạy theo thân.
        for heart in &mut self.anim.hearts {
            heart.x += (self.x - gx - ox) / self.scale;
            heart.y -= (self.y - gy - oy) / self.scale;
        }
        (self.x, self.y, self.vx, self.vy) = (gx + ox, gy + oy, vx, vy);

        let before = self.anim.travel;
        let now = vx.hypot(vy) / self.scale;
        self.anim.travel += (now - before) * (1.0 - (-9.0 * dt).exp());
        self.anim.push = ((self.anim.travel - before) / dt / 2000.0).tanh();
    }

    /// Chọn động tác, kèm việc có diễn lại từ đầu hay không.
    fn decide(&mut self, m: &Mouse) -> (Act, bool) {
        let act = self.anim.act();
        let hard = self.memory.shaken() && self.memory.haste > Memory::HARD;
        if self.memory.dizziness() >= 1.0 || hard {
            // Ngã nằm ngang để thấy rõ cả thân.
            self.anim.heading = if self.anim.heading.cos() <= 0.0 { LYING_LEFT } else { LYING_RIGHT };
            self.wanted = self.anim.heading;
            (self.vx, self.vy, self.anim.travel, self.anim.turn_rate, self.steady) = (0.0, 0.0, 0.0, 0.0, 4.5);
            return (Act::Fall, true);
        }
        if self.memory.shaken() {
            self.steady = 3.0;
            return (Act::Purr, true);
        }
        for (clicks, paw) in [(m.left_clicks, Act::LeftPaw), (m.right_clicks, Act::RightPaw), (m.middle_clicks, Act::BothPaws)] {
            if clicks > 0 {
                return (paw, true);
            }
        }
        if self.since_scroll < 0.45 {
            return (Act::Roll, false);
        }
        if self.dragging {
            return (Act::Drag, false);
        }
        // Đang diễn dở thì diễn cho xong, trừ khi chuột đã bỏ đi xa.
        let going = matches!(act, Act::Walk | Act::Run);
        let moving = self.anim.travel > if going { 14.0 } else { 26.0 };
        let left_behind = moving && (m.x - self.x).hypot(m.y - self.y) > 75.0 * self.scale;
        if act.duration().is_some() && !self.anim.finished() && !left_behind {
            return (act, false);
        }
        if moving {
            let fast = self.anim.travel > if act == Act::Run { 165.0 } else { 235.0 };
            return (if fast { Act::Run } else { Act::Walk }, false);
        }
        let typing = self.since_key < TYPING;
        if act == Act::Sleep && (self.idle < 0.1 || typing) {
            return (Act::Wake, false);
        }
        if typing {
            return (Act::Type, false);
        }
        if m.busy {
            return (Act::Wait, false);
        }
        (RESTING.iter().rev().find(|r| self.idle >= r.0).map_or(Act::Idle, |r| r.1), false)
    }

    /// Mỗi nấc cuộn đẩy cho lăn thêm một chút rồi chậm dần: cuộn xuống lăn tới, cuộn lên lăn lui.
    fn tumble(&mut self, dt: f32, scroll: f32) {
        let spin = &mut self.anim.roll_speed;
        if scroll == 0.0 {
            *spin *= (-1.6 * dt).exp();
            return;
        }
        let way = -scroll.signum();
        let along = (*spin * way).max(0.0);
        *spin = way * (along + 3.0 * scroll.abs()).clamp(8.0, 15.0);
    }
}
