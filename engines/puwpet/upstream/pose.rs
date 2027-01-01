//! Dáng của thú cưng.
//!
//! Lưng và đuôi là hai chuỗi khớp cong đều, tả bằng góc và độ dài nên đổi dáng không làm chúng co giãn.
//! Mỗi động tác là một bảng mốc: từ giây nào tới giây nào thì chuyển sang dáng gì.
//! Đổi động tác giữa chừng thì phần lệch với động tác mới tắt dần, không giật.
use crate::math::{settle, smooth, wrap, V3};
use std::f32::consts::{FRAC_PI_2, PI, TAU};

pub const SPINE: usize = 5;
pub const TAIL: usize = 17;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    Idle,
    Walk,
    Run,
    Sit,
    Wait,
    Sleep,
    Wake,
    Stretch,
    LeftPaw,
    RightPaw,
    BothPaws,
    Drag,
    Purr,
    Roll,
    Fall,
    Type,
    /// Đứng cho vuốt ve.
    Pet,
    /// Khoái quá, nằm ngửa cho xoa bụng.
    Bliss,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Eyes {
    Open = 0,
    Closed = 1,
    Happy = 2,
    Dizzy = 3,
}

/// Các dáng gốc để ghép thành động tác.
#[derive(Clone, Copy)]
enum Figure {
    Stand,
    /// Bốn chân choãi ra cho khỏi ngã.
    Brace,
    Sit,
    Curl,
    /// Chổng mông, duỗi hai tay.
    Bow,
    /// Rướn người tới trước, duỗi hai chân sau.
    Reach,
    /// Giơ tay lên trước khi vỗ, thân không nhổm theo.
    Raise,
    Slap,
    Leap,
    Grab,
    /// Hạ thấp người để nhào hai tay.
    Knead,
    Ball,
    /// Nằm ngửa phơi bụng.
    Belly,
    /// Ngồi chồm tới, hai tay đặt trên bàn phím.
    Desk,
}

/// Trong khoảng `from..to` giây thì chuyển sang dáng `figure`; mắt đổi khi đi được nửa đường.
struct Key {
    from: f32,
    to: f32,
    figure: Figure,
    eyes: Eyes,
}
const fn key(from: f32, to: f32, figure: Figure, eyes: Eyes) -> Key {
    Key { from, to, figure, eyes }
}

/// Lúc bàn chân chạm chuột và lúc rút về; giữ nút thì dừng ở giữa.
const SLAPPED: f32 = 0.1;
const HELD: f32 = 0.2;
const LET_GO: f32 = 0.28;
/// Bao lâu sau khi bật nhảy thì chụp trúng con mồi.
const CAUGHT: f32 = 0.14;

impl Act {
    fn keys(self) -> &'static [Key] {
        use Eyes::*;
        use Figure::*;
        match self {
            Act::Idle | Act::Walk | Act::Run => const { &[key(0.0, 0.0, Stand, Open)] },
            Act::Sit | Act::Wait => const { &[key(0.0, 0.0, Sit, Open)] },
            Act::Sleep => const { &[key(0.0, 0.0, Sit, Open), key(0.3, 1.1, Curl, Closed)] },
            Act::Wake => const { &[key(0.0, 0.0, Curl, Closed), key(0.1, 0.45, Sit, Open), key(0.6, 0.85, Stand, Open)] },
            Act::Stretch => const {
                &[key(0.0, 0.0, Stand, Open), key(0.05, 0.4, Bow, Closed), key(0.8, 1.05, Reach, Happy), key(1.35, 1.6, Stand, Open)]
            },
            Act::LeftPaw | Act::RightPaw | Act::BothPaws => const {
                &[key(0.0, 0.0, Stand, Open), key(0.0, 0.05, Raise, Open), key(0.055, SLAPPED, Slap, Open), key(LET_GO, 0.42, Stand, Open)]
            },
            Act::Drag => const { &[key(0.0, 0.0, Stand, Open), key(0.0, 0.07, Leap, Open), key(0.08, CAUGHT, Grab, Open)] },
            Act::Purr => const { &[key(0.0, 0.0, Knead, Happy), key(1.9, 2.15, Stand, Open)] },
            Act::Roll => const { &[key(0.0, 0.0, Ball, Open)] },
            Act::Type => const { &[key(0.0, 0.0, Desk, Open)] },
            Act::Pet => const { &[key(0.0, 0.0, Stand, Open)] },
            Act::Bliss => const { &[key(0.0, 0.0, Brace, Happy), key(0.05, 0.65, Belly, Happy)] },
            Act::Fall => const {
                &[key(0.0, 0.0, Brace, Dizzy), key(0.85, 1.15, Belly, Dizzy), key(2.3, 2.7, Sit, Open)]
            },
        }
    }
    /// Động tác tự hết sau bao lâu; không có thì diễn mãi.
    pub fn duration(self) -> Option<f32> {
        match self {
            Act::Idle | Act::Walk | Act::Run | Act::Sit | Act::Wait | Act::Sleep | Act::Drag | Act::Roll | Act::Type | Act::Pet | Act::Bliss => None,
            Act::Fall => Some(3.1),
            _ => self.keys().last().map(|k| k.to),
        }
    }
    pub fn is_paw(self) -> bool {
        matches!(self, Act::LeftPaw | Act::RightPaw | Act::BothPaws)
    }
    /// Đổi sang động tác này nhanh cỡ nào và có nảy không.
    fn entry(self) -> (f32, f32) {
        match self {
            Act::LeftPaw | Act::RightPaw | Act::BothPaws | Act::Drag => (42.0, 1.0),
            Act::Walk | Act::Run | Act::Roll => (18.0, 0.9),
            Act::Sit | Act::Wait | Act::Sleep | Act::Type => (12.0, 0.8),
            _ => (14.0, 0.75),
        }
    }
}

/// Thứ tự và thời gian chạm đất của bốn chân trong một nhịp.
struct Gait {
    /// Trễ của chân trước trái, trước phải, sau trái, sau phải.
    beat: [f32; 4],
    /// Phần nhịp mà bàn chân còn đứng trên đất.
    ground: f32,
    reach: f32,
    lift: f32,
    /// Số nhịp mỗi giây khi rất nhanh, và tốc độ mà ở đó đạt một nửa.
    top: f32,
    half: f32,
}
/// Mèo đi từng chân một: sau trái, trước trái, sau phải, trước phải.
const WALK: Gait = Gait { beat: [0.75, 0.25, 0.0, 0.5], ground: 0.6, reach: 19.0, lift: 7.0, top: 3.4, half: 55.0 };
/// Phi: hai chân sau đạp gần như cùng lúc, bay lên, rồi hai chân trước tiếp đất.
const GALLOP: Gait = Gait { beat: [0.78, 0.68, 0.13, 0.03], ground: 0.38, reach: 35.0, lift: 9.0, top: 4.0, half: 150.0 };
/// Hai chân sau bước đều khi hai tay đang giữ con mồi.
const TOW: Gait = Gait { beat: [0.0, 0.0, 0.0, 0.5], ground: 0.55, reach: 25.0, lift: 8.0, top: 4.2, half: 75.0 };

impl Gait {
    fn cadence(&self, travel: f32) -> f32 {
        self.top * travel / (travel + self.half)
    }
    /// Bàn chân lệch khỏi chỗ đứng bao nhiêu: trên đất thì trôi đều ra sau, trên không thì vòng êm về trước.
    fn paw(&self, leg: usize, phase: f32) -> V3 {
        let q = (phase + self.beat[leg]).fract();
        if q < self.ground {
            return V3(self.reach * (0.5 - q / self.ground), 0.0, 0.0);
        }
        let air = (q - self.ground) / (1.0 - self.ground);
        let up = (PI * air).sin();
        V3(self.reach * (air - (TAU * air).sin() / TAU - 0.5), 0.0, self.lift * up * up)
    }
}

/// Nhịp lắc đuôi của mèo và nhịp quẩy đuôi của chó, tính bằng radian mỗi giây.
const SWAY: f32 = 4.5;
const WAG: f32 = 10.0;

/// Chỗ bàn chân trước bên trái đặt xuống khi vồ con mồi và khi vỗ chuột bằng hai tay.
const HOLD: V3 = V3(37.0, 4.6, 7.5);
const SLAP: V3 = V3(HOLD.0, HOLD.1, 5.7);
/// Từ cổ tay tới giữa bàn chân.
const TOE: f32 = 1.9;
/// Từ thân tới chỗ chuột khi đứng yên. Đúng tầm tay với, nên vỗ hay buông con mồi thì thân cũng không phải xê dịch.
pub const REST: V3 = V3(HOLD.0 + TOE, 0.0, 0.0);

/// Tâm bàn phím nằm trước thân bao xa, và một lần nhấc tay gõ kéo dài bao lâu.
pub const DESK: f32 = 25.0;
const KEYSTROKE: f32 = 0.16;
/// Ngồi bao lâu thì kêu, và tiếng kêu kéo dài bao lâu.
const CALL_AFTER: f32 = 4.0;
const CALL: f32 = 1.8;
/// Nhịp chó thở khi thè lưỡi, tính bằng radian mỗi giây.
const PANT: f32 = 13.0;
/// Các phím mà một tay lần lượt với tới: lên hàng trên (+) hay xuống hàng dưới (-), và ra ngoài (+) hay vào giữa (-).
const KEYS: [(f32, f32); 7] = [(5.0, 1.0), (-3.0, 6.0), (1.5, -2.5), (6.0, 7.5), (-3.5, 0.0), (3.0, 4.0), (-0.5, 8.5)];

/// Chuỗi khớp cong đều: hướng ở gốc, và từ gốc tới ngọn đổi hướng thêm bao nhiêu.
#[derive(Clone, Copy, Debug)]
struct Chain {
    at: V3,
    pitch: f32,
    yaw: f32,
    bend: f32,
    coil: f32,
    length: f32,
}
impl Chain {
    fn trace<const N: usize>(&self, root: V3, extra: impl Fn(f32, V3) -> V3) -> [V3; N] {
        let mut points = [root; N];
        for i in 1..N {
            let t = (i - 1) as f32 / (N - 2) as f32;
            let ((sp, cp), (sy, cy)) = ((self.pitch + self.bend * t).sin_cos(), (self.yaw + self.coil * t).sin_cos());
            points[i] = points[i - 1] + extra(t, V3(cp * cy, cp * sy, sp) * (self.length / (N - 1) as f32));
        }
        points
    }
}

/// Mọi thứ làm nên một dáng.
#[derive(Clone, Copy, Debug)]
struct Stance {
    /// Từ hông tới ngực.
    back: Chain,
    girth: [f32; SPINE],
    /// Từ ngực tới đầu.
    neck: V3,
    paws: [V3; 4],
    /// Khuỷu trước và khuỷu sau đưa ra bao nhiêu.
    knees: [f32; 2],
    /// Gốc tính từ hông.
    tail: Chain,
    /// Đuôi dựng thì lắc ngang bao nhiêu, đuôi nằm thì quét bao nhiêu.
    swing: f32,
    sweep: f32,
    yaw: f32,
    pitch: f32,
    roll: f32,
    ears: f32,
    lift: f32,
    squash: f32,
    tip: f32,
    tumble: f32,
}

impl Stance {
    /// Ghép hai dáng theo từng con số.
    fn zip(&self, o: &Stance, f: impl Fn(f32, f32) -> f32) -> Stance {
        let v = |a: V3, b: V3| V3(f(a.0, b.0), f(a.1, b.1), f(a.2, b.2));
        let chain = |a: &Chain, b: &Chain| Chain {
            at: v(a.at, b.at),
            pitch: f(a.pitch, b.pitch),
            yaw: f(a.yaw, b.yaw),
            bend: f(a.bend, b.bend),
            coil: f(a.coil, b.coil),
            length: f(a.length, b.length),
        };
        Stance {
            back: chain(&self.back, &o.back),
            girth: std::array::from_fn(|i| f(self.girth[i], o.girth[i])),
            neck: v(self.neck, o.neck),
            paws: std::array::from_fn(|i| v(self.paws[i], o.paws[i])),
            knees: std::array::from_fn(|i| f(self.knees[i], o.knees[i])),
            tail: chain(&self.tail, &o.tail),
            swing: f(self.swing, o.swing),
            sweep: f(self.sweep, o.sweep),
            yaw: f(self.yaw, o.yaw),
            pitch: f(self.pitch, o.pitch),
            roll: f(self.roll, o.roll),
            ears: f(self.ears, o.ears),
            lift: f(self.lift, o.lift),
            squash: f(self.squash, o.squash),
            tip: f(self.tip, o.tip),
            tumble: f(self.tumble, o.tumble),
        }
    }
}

const STAND: Stance = Stance {
    back: Chain { at: V3(-15.0, 0.0, 28.0), pitch: 0.12, yaw: 0.0, bend: -0.16, coil: 0.0, length: 28.0 },
    girth: [12.4, 12.5, 12.0, 12.0, 12.2],
    neck: V3(10.0, 0.0, 22.0),
    paws: [V3(14.0, 6.0, 5.8), V3(14.0, -6.0, 5.8), V3(-16.0, 6.6, 5.8), V3(-16.0, -6.6, 5.8)],
    knees: [-1.4, 3.2],
    tail: Chain { at: V3(-10.0, 0.0, 6.0), pitch: 0.55, yaw: PI, bend: 1.45, coil: 0.0, length: 48.0 },
    swing: 0.95,
    sweep: 0.0,
    yaw: 0.0,
    pitch: 0.02,
    roll: 0.0,
    ears: 0.0,
    lift: 0.0,
    squash: 0.0,
    tip: 0.0,
    tumble: 0.0,
};

/// Trái tim bay lên khi được vuốt: chỗ mọc ra trong khung vẽ, và đã bay bao nhiêu giây.
#[derive(Clone, Copy, Debug)]
pub struct Heart {
    pub x: f32,
    pub y: f32,
    pub age: f32,
    pub size: f32,
}
impl Heart {
    pub const LIFE: f32 = 1.7;
}
pub const HEARTS: usize = 6;

/// Dáng đã dựng thành từng khớp để đem vẽ.
#[derive(Clone, Copy, Debug)]
pub struct Pose {
    pub spine: [V3; SPINE],
    pub radius: [f32; SPINE],
    pub head: V3,
    pub paws: [V3; 4],
    pub bend: [f32; 4],
    pub tail: [V3; TAIL],
    pub yaw: f32,
    pub pitch: f32,
    pub roll: f32,
    pub ears: f32,
    pub open: f32,
    pub lift: f32,
    pub squash: f32,
    pub tip: f32,
    pub tumble: f32,
}

impl Stance {
    /// `beat` là nhịp đuôi, `jelly` là độ nhún của thân.
    fn build(&self, beat: f32, jelly: f32, open: f32) -> Pose {
        let spine: [V3; SPINE] = self.back.trace(self.back.at, |_, step| step);
        let mut waved = self.tail;
        waved.yaw += self.sweep * 0.3 * beat.sin();
        waved.coil += self.sweep * (beat - 0.6).sin();
        let mut tail: [V3; TAIL] = waved.trace(self.back.at + self.tail.at, |t, step| {
            // Ngọn vung rộng và trễ hơn gốc.
            let (s, c) = (self.swing * smooth(0.0, 0.6, t) * (beat - t * 0.9).sin()).sin_cos();
            V3(step.0, step.1 * c - step.2 * s, step.1 * s + step.2 * c)
        });
        for v in &mut tail {
            v.2 = v.2.max(4.6);
        }
        let [elbow, hock] = self.knees;
        Pose {
            spine,
            radius: self.girth,
            head: spine[SPINE - 1] + self.neck,
            paws: self.paws,
            bend: [elbow, elbow, hock, hock],
            tail,
            yaw: self.yaw,
            pitch: self.pitch,
            roll: self.roll,
            ears: self.ears,
            open,
            lift: self.lift,
            squash: (self.squash + jelly).clamp(-0.18, 0.16),
            tip: self.tip,
            tumble: self.tumble,
        }
    }
}

pub struct Animator {
    act: Act,
    /// Thời gian đã ở trong động tác hiện tại.
    pub t: f32,
    pub time: f32,
    /// Đã bao lâu từ lúc vung chân, vẫn chạy tiếp khi giữ chuột.
    pub swung: f32,
    pub pose: Pose,
    /// Dáng đang hiện, và tốc độ đổi của nó.
    shown: Stance,
    speed: Stance,
    /// Phần còn lệch với động tác đang diễn, tắt dần về không.
    gap: Stance,
    gap_speed: Stance,
    /// Hướng mèo quay mặt trên mặt đất: 0 là phải, -PI/2 là về phía người xem.
    pub heading: f32,
    pub turn_rate: f32,
    /// Tăng tốc (+) hay hãm lại (-).
    pub push: f32,
    /// Đang đi nhanh bao nhiêu, đơn vị khung xương mỗi giây.
    pub travel: f32,
    /// Bước dài bao nhiêu so với hết cỡ, 0..1.
    stride: f32,
    phase: f32,
    beat: f32,
    pub held: bool,
    /// Bàn phím nhỏ đã hiện ra bao nhiêu, 0..1.
    pub desk: f32,
    /// Lưỡi chó đã thè ra bao nhiêu, và miệng đã há bao nhiêu, 0..1.
    pub tongue: f32,
    pub gape: f32,
    /// Mỗi tay đã nhấc lên gõ bao lâu, và tay nào gõ tiếp.
    strokes: [f32; 2],
    next_hand: usize,
    /// Đã gõ bao nhiêu cái, để biết mỗi tay đang ở phím nào trong `KEYS`.
    struck: usize,
    pub roll_speed: f32,
    /// Đang được vuốt sướng cỡ nào, 0..1.
    pub joy: f32,
    /// Đầu ngoảnh theo tay (ngang, dọc) và ngả sang bên có tay, -1..1.
    pub gaze: (f32, f32),
    pub lean: f32,
    /// Mèo bắt đầu rừ được bao lâu.
    pub purred: f32,
    pub hearts: [Heart; HEARTS],
    roll_angle: f32,
    /// Mèo đang choáng dần khi chuột quay vòng, 0..1.
    pub daze: f32,
    /// Chó thì quẩy đuôi cả khi ngồi, mèo thì xếp đuôi lại.
    pub dog: bool,
    /// Người xem đang thấy bên nào của thân: 1 là bên trái, -1 là bên phải.
    side: f32,
    /// Độ nhún của thân và tốc độ của nó, cùng độ cao và tốc độ lên xuống ở khung trước.
    jelly: (f32, f32),
    height: (f32, f32),
}

fn viewer_side(heading: f32) -> f32 {
    if heading.cos() <= 0.0 { 1.0 } else { -1.0 }
}

impl Animator {
    pub fn new(heading: f32) -> Self {
        let still = STAND.zip(&STAND, |_, _| 0.0);
        let mut a = Animator {
            act: Act::Idle,
            t: 0.0,
            time: 0.0,
            swung: 0.0,
            pose: STAND.build(0.0, 0.0, 1.0),
            shown: STAND,
            speed: still,
            gap: still,
            gap_speed: still,
            heading,
            turn_rate: 0.0,
            push: 0.0,
            travel: 0.0,
            stride: 0.0,
            phase: 0.0,
            beat: 0.0,
            held: false,
            desk: 0.0,
            tongue: 0.0,
            gape: 0.0,
            strokes: [KEYSTROKE; 2],
            next_hand: 0,
            struck: 0,
            roll_speed: 0.0,
            joy: 0.0,
            gaze: (0.0, 0.0),
            lean: 0.0,
            purred: CALL,
            hearts: [Heart { x: 0.0, y: 0.0, age: Heart::LIFE, size: 0.0 }; HEARTS],
            roll_angle: 0.0,
            daze: 0.0,
            dog: false,
            side: viewer_side(heading),
            jelly: (0.0, 0.0),
            height: (STAND.back.at.2, 0.0),
        };
        a.shown = a.target();
        a.pose = a.shown.build(0.0, 0.0, 1.0);
        a
    }

    pub fn act(&self) -> Act {
        self.act
    }
    pub fn finished(&self) -> bool {
        self.act.duration().is_some_and(|d| self.t >= d)
    }

    pub fn play(&mut self, act: Act, restart: bool) {
        if act == self.act && !restart {
            return;
        }
        // Bị ngắt giữa vòng xoay thì đi tiếp từ hướng đang thấy.
        self.heading = wrap(self.facing());
        self.act = act;
        self.t = 0.0;
        self.swung = 0.0;
        // Lăn mấy vòng thì cũng chỉ còn lệch chưa tới nửa vòng.
        self.shown.tumble = wrap(self.shown.tumble);
        self.roll_angle = self.shown.tumble;
        self.gap = self.shown.zip(&self.target(), |now, goal| now - goal);
        self.gap_speed = self.speed;
        if act == Act::Roll {
            self.gap_speed.tumble = 0.0;
        }
    }

    /// Gõ một cái, hai tay thay phiên. Tay chưa kịp hạ xuống thì bỏ qua.
    pub fn strike(&mut self) {
        if self.strokes[self.next_hand] >= KEYSTROKE {
            self.strokes[self.next_hand] = 0.0;
            self.next_hand = 1 - self.next_hand;
            self.struck += 1;
        }
    }

    pub fn step(&mut self, dt: f32) {
        self.time += dt;
        let desk = if self.act == Act::Type { 1.0 } else { 0.0 };
        self.desk += (desk - self.desk) * (1.0 - (-14.0 * dt).exp());
        self.purred = (self.purred + dt).min(CALL);
        for heart in &mut self.hearts {
            heart.age = (heart.age + dt).min(Heart::LIFE);
        }
        // Chó thè lưỡi thở khi ngồi và khi được vuốt, sắp sủa thì rụt vào; kêu thì con nào cũng há miệng, rừ thì không.
        let barks = self.act == Act::Sit && (CALL_AFTER - 0.25..CALL_AFTER + 0.7 * CALL).contains(&self.t);
        let pants = self.dog && !barks && (matches!(self.act, Act::Sit | Act::Wait | Act::Type) || self.delighted());
        self.tongue += (if pants { 1.0 } else { 0.0 } - self.tongue) * (1.0 - (-14.0 * dt).exp());
        let call = self.voice().filter(|_| self.act == Act::Sit).map_or(0.0, |said| smooth(0.0, 0.08, said) * smooth(0.6, 0.35, said));
        let breath = 0.42 + 0.13 * (self.time * PANT).sin();
        self.gape += (call.max(breath * self.tongue) - self.gape) * (1.0 - (-20.0 * dt).exp());
        for stroke in &mut self.strokes {
            *stroke = (*stroke + dt).min(KEYSTROKE);
        }
        self.t += dt;
        self.swung = (self.swung + dt).min(1.0);
        if self.held && self.act.is_paw() {
            self.t = self.t.min(HELD);
        }
        if let Some(d) = self.act.duration() {
            self.t = self.t.min(d);
        }
        self.beat = (self.beat + if self.dog { WAG } else { SWAY } * dt) % TAU;
        self.side += (viewer_side(self.heading) - self.side) * (1.0 - (-9.0 * dt).exp());
        self.stride += (self.travel / (self.travel + 18.0) - self.stride) * (1.0 - (-12.0 * dt).exp());
        if let Some(gait) = self.gait() {
            self.phase = (self.phase + gait.cadence(self.travel) * dt).fract();
        }
        if self.act == Act::Roll {
            self.roll_angle += self.roll_speed * dt;
        }

        let (pace, grip) = self.act.entry();
        let gap = self.gap.zip(&self.gap_speed, |off, speed| settle(off, speed, pace, grip, dt).0);
        self.gap_speed = self.gap.zip(&self.gap_speed, |off, speed| settle(off, speed, pace, grip, dt).1);
        self.gap = gap;
        let now = self.target().zip(&self.gap, |goal, off| goal + off);
        self.speed = now.zip(&self.shown, |new, old| (new - old) / dt);
        self.shown = now;
        self.wobble(dt);
        self.pose = now.build(self.beat, self.jelly.0, self.lids());
    }

    /// Thân mềm: đang rơi mà khựng lại thì bẹp xuống, bật lên thì dài ra.
    fn wobble(&mut self, dt: f32) {
        let height = self.shown.back.at.2 + self.shown.lift;
        let rise = (height - self.height.0) / dt;
        let kick = (rise - self.height.1).clamp(-160.0, 160.0) * 0.006;
        self.jelly = settle(self.jelly.0, self.jelly.1 + kick, 21.0, 0.45, dt);
        self.height = (height, rise);
    }

    /// Ngồi một lúc thì kêu, mèo được vuốt thì rừ; trả về tiếng kêu đã đi được bao nhiêu, 0..1.
    pub fn voice(&self) -> Option<f32> {
        let said = match self.act {
            Act::Sit => (self.t - CALL_AFTER) / CALL,
            Act::Pet => self.purred / CALL,
            _ => return None,
        };
        (0.0..1.0).contains(&said).then_some(said)
    }

    /// Được vuốt tới mức lim dim.
    fn delighted(&self) -> bool {
        self.act == Act::Bliss || self.act == Act::Pet && self.joy > 0.25
    }

    /// Bàn chân đang đè xuống chuột.
    pub fn pressing(&self) -> bool {
        match self.act {
            Act::Drag => self.t > CAUGHT,
            act => act.is_paw() && self.t > SLAPPED && self.t < LET_GO,
        }
    }

    /// Điểm phải nằm đúng chỗ chuột khi vỗ hoặc ôm. Chuột luôn nằm dưới bàn chân.
    pub fn touch(&self) -> Option<V3> {
        match self.act {
            Act::Drag => Some(REST + V3(0.0, 0.0, 2.5)),
            act => act.is_paw().then_some(REST),
        }
    }

    pub fn eyes(&self) -> Eyes {
        if self.daze > 0.55 && matches!(self.act, Act::Idle | Act::Walk | Act::Run) {
            return Eyes::Dizzy;
        }
        if self.delighted() {
            return Eyes::Happy;
        }
        let keys = self.act.keys();
        keys.iter().rev().find(|k| self.t >= (k.from + k.to) / 2.0).map_or(Eyes::Open, |k| k.eyes)
    }

    /// Mí mắt: cứ một lúc thì chớp, thỉnh thoảng chớp hai cái liền.
    fn lids(&self) -> f32 {
        let at = self.time % 7.3;
        let shut = [2.4, 5.6, 5.9].iter().map(|blink| 1.0 - ((at - blink) / 0.09).abs()).fold(0.0, f32::max);
        1.0 - smooth(0.0, 0.7, shut)
    }

    /// Hướng thật khi vẽ: chóng mặt thì loạng choạng quay một vòng, khoái chí thì thong thả xoay một vòng.
    pub fn facing(&self) -> f32 {
        let turned = match self.act {
            Act::Fall => self.t.min(1.0).powf(0.8),
            Act::Purr => smooth(0.2, 1.8, self.t),
            _ => 0.0,
        };
        self.heading + TAU * turned
    }

    fn gait(&self) -> Option<&'static Gait> {
        match self.act {
            Act::Walk => Some(&WALK),
            Act::Run => Some(&GALLOP),
            Act::Drag => Some(&TOW),
            _ => None,
        }
    }

    /// Dáng của động tác đang diễn, chưa tính phần còn lệch.
    fn target(&self) -> Stance {
        let mut keys = self.act.keys().iter();
        let mut p = self.figure(keys.next().map_or(Figure::Stand, |k| k.figure));
        for k in keys.filter(|k| self.t > k.from) {
            let t = smooth(k.from, k.to, self.t);
            p = p.zip(&self.figure(k.figure), |a, b| a + (b - a) * t);
        }
        match self.act {
            Act::Walk => self.walk(&mut p),
            Act::Run => self.gallop(&mut p),
            Act::Drag => self.tow(&mut p),
            Act::Purr => self.knead(&mut p),
            Act::Wait => self.fidget(&mut p),
            Act::Fall => self.reel(&mut p),
            Act::Roll => p.tumble = self.roll_angle,
            Act::Type => self.type_away(&mut p),
            Act::Pet => self.nuzzle(&mut p),
            Act::Bliss => self.wriggle(&mut p),
            _ => {}
        }
        self.breathe(&mut p);
        self.look(&mut p);
        if !self.dog {
            // Mèo ngẩng đầu khi kêu, cằm rời khỏi cổ.
            p.pitch += 0.16 * self.gape;
            p.neck = p.neck + V3(1.0, 0.0, 1.6) * self.gape;
        }
        if matches!(self.act, Act::Idle | Act::Walk | Act::Run) {
            self.sway(&mut p);
        }
        p
    }

    fn walk(&self, p: &mut Stance) {
        let (s, c) = (self.phase * TAU).sin_cos();
        let (s2, c2) = (self.phase * 2.0 * TAU).sin_cos();
        for (i, paw) in p.paws.iter_mut().enumerate() {
            *paw = *paw + WALK.paw(i, self.phase) * self.stride;
        }
        // Lưng uốn qua uốn lại theo chân, còn đầu thì giữ yên.
        p.back.at = p.back.at + V3(0.0, c * 0.9, s2 * 0.8);
        p.back.yaw = -s * 0.05;
        p.back.coil = s * 0.11;
        p.neck = p.neck + V3(0.0, -c * 0.9, -s2 * 0.5 + c2 * 0.5);
        p.roll = s * 0.03;
        p.tail.pitch = 0.6 + s2 * 0.05;
        p.swing = 0.35;
    }

    fn gallop(&self, p: &mut Stance) {
        // `open` là 1 khi duỗi hết người trên không, 0 khi co người lấy đà.
        let open = 0.5 + 0.5 * (self.phase * TAU).sin();
        let tuck = 1.0 - open;
        for (i, paw) in p.paws.iter_mut().enumerate() {
            let root = if i < 2 { V3(2.0, 0.0, 0.0) } else { V3(1.0, 0.0, 0.0) };
            *paw = *paw + root + GALLOP.paw(i, self.phase) * (0.35 + 0.65 * self.stride);
        }
        // Co người thì lưng cong lên, duỗi người thì lưng thẳng và dài ra.
        p.back = Chain { at: V3(-11.5 - 5.0 * open, 0.0, 26.5 + 2.0 * tuck), pitch: 0.42 * tuck + 0.05, bend: -0.8 * tuck - 0.06, length: 27.5 + 5.0 * open, ..p.back };
        p.girth = [11.9, 11.9, 11.6, 11.6, 11.8];
        p.neck = V3(12.5, 0.0, 18.5 - 1.5 * open);
        p.pitch = 0.03 * open;
        p.ears = 0.55;
        p.lift = 5.0 * smooth(0.45, 1.0, open);
        p.tail = Chain { pitch: 0.2 + 0.25 * tuck, bend: 0.6 + 0.35 * open, length: 45.0, ..p.tail };
        p.swing = 0.25;
    }

    /// Hai tay giữ chặt, hai chân sau bước; ngừng kéo thì đứng lại.
    fn tow(&self, p: &mut Stance) {
        let going = self.stride * smooth(CAUGHT, CAUGHT + 0.12, self.t);
        for i in 2..4 {
            p.paws[i] = p.paws[i] + TOW.paw(i, self.phase) * going;
        }
        let (s, c) = (self.phase * TAU).sin_cos();
        p.back.at = p.back.at + V3(0.0, s * 1.4, (c * c - 0.5) * 2.2) * going;
        p.back.coil -= s * 0.08 * going;
    }

    /// Lim dim, hai tay thay nhau ấn xuống như nhào bột.
    fn knead(&self, p: &mut Stance) {
        let part = smooth(0.0, 0.2, self.t) * smooth(2.0, 1.8, self.t);
        let press = (self.t * 9.0).sin() * part;
        p.paws[0] = p.paws[0] + V3(1.5, 0.0, 6.0) * press.max(0.0);
        p.paws[1] = p.paws[1] + V3(1.5, 0.0, 6.0) * (-press).max(0.0);
        p.back.coil += press * 0.08;
        p.neck.1 -= press * 1.6;
        p.roll += press * 0.09;
    }

    /// Ngoảnh nhìn theo tay; đang sướng thì dụi đầu vào tay, chó quẩy đuôi.
    fn nuzzle(&self, p: &mut Stance) {
        p.yaw += self.gaze.0;
        p.pitch += self.gaze.1 + 0.12 * self.joy;
        p.roll -= self.lean * 0.16 * self.joy;
        p.neck.1 += self.lean * 1.6 * self.joy;
        p.back.at.2 -= 1.5 * self.joy;
        p.ears += 0.28 * self.joy;
        p.swing = if self.dog { 0.95 } else { 0.6 };
    }

    /// Nằm ngửa, bốn chân khua nhẹ, người uốn qua uốn lại.
    fn wriggle(&self, p: &mut Stance) {
        let part = smooth(0.5, 0.9, self.t);
        for (i, paw) in p.paws.iter_mut().enumerate() {
            let kick = (self.t * 6.5 + [0.0, PI, PI * 0.6, PI * 1.6][i]).sin() * part;
            *paw = *paw + V3(kick * 2.4, 0.0, kick.max(0.0) * 1.5);
        }
        let twist = (self.t * 3.2).sin() * part;
        p.back.coil += twist * 0.1;
        p.yaw += twist * 0.14;
        p.ears = 0.35;
        p.sweep = if self.dog { 0.6 } else { 0.25 } * part;
    }

    /// Ngồi chờ: nghiêng đầu bên này rồi bên kia, lâu lâu gõ gõ một tay.
    fn fidget(&self, p: &mut Stance) {
        let lean = ((self.t * 1.7).sin() * 3.0).tanh();
        p.roll += lean * 0.17;
        p.neck.1 -= lean * 2.0;
        let tap = self.t % 3.4;
        if tap > 1.9 && tap < 2.7 {
            p.paws[0].2 += 4.0 * ((tap - 1.9) / 0.4 * PI).sin().abs();
        }
    }

    /// Tay nào gõ thì nhấc lên, với sang phím khác rồi hạ xuống; vai và đầu ngả theo tay.
    fn type_away(&self, p: &mut Stance) {
        for (i, stroke) in self.strokes.iter().enumerate() {
            let side = if i == 0 { 1.0 } else { -1.0 };
            // Hai tay đi lệch nhau trong `KEYS` nên không múa giống nhau.
            let turn = (self.struck + 1 - i) / 2 + i * 3;
            let (from, to) = (KEYS[turn % KEYS.len()], KEYS[(turn + 1) % KEYS.len()]);
            let go = smooth(0.0, 0.85, stroke / KEYSTROKE);
            let (far, out) = (from.0 + (to.0 - from.0) * go, from.1 + (to.1 - from.1) * go);
            let up = (stroke / KEYSTROKE * PI).sin();
            // Mặt phím dốc xuống về phía xa.
            p.paws[i] = p.paws[i] + V3(far, out * side, 3.4 * up - far * 0.33);
            p.back.pitch -= far * 0.006;
            p.back.coil += out * side * 0.008;
            p.neck = p.neck + V3(far * 0.12, out * side * 0.16, -0.7 * up);
            p.roll -= side * (0.03 * up + out * 0.008);
            p.yaw += side * out * 0.012;
        }
    }

    /// Loạng choạng, ngã ngửa co giật chân, rồi ngồi dậy lắc đầu cho tỉnh.
    fn reel(&self, p: &mut Stance) {
        let drunk = smooth(1.1, 0.8, self.t);
        let (s, c) = (self.t * 11.0).sin_cos();
        p.neck = p.neck + V3(c * 2.0, s * 5.0, 0.0) * drunk;
        p.roll += s * 0.3 * drunk;
        p.back.coil += s * 0.16 * drunk;
        for (i, paw) in p.paws.iter_mut().enumerate() {
            let step = (self.t * 11.0 + [0.0, PI, PI, 0.0][i]).sin();
            *paw = *paw + V3(step * 3.0, 0.0, step.max(0.0) * 5.0) * drunk;
        }
        let limp = smooth(1.1, 1.25, self.t) * smooth(2.4, 1.5, self.t);
        for (i, paw) in p.paws.iter_mut().enumerate() {
            paw.0 += (self.t * 17.0 + i as f32 * 1.9).sin() * 1.8 * limp;
        }
        let clear = smooth(2.6, 2.7, self.t) * smooth(3.1, 2.95, self.t);
        p.yaw += (self.t * 24.0).sin() * 0.42 * clear;
        p.ears += 0.4 * clear;
    }

    fn breathe(&self, p: &mut Stance) {
        let (pace, depth) = if self.act == Act::Sleep { (1.2, 0.55) } else { (2.0, 0.3) };
        let air = (self.time * pace).sin() * depth;
        for r in &mut p.girth[1..4] {
            *r += air;
        }
        p.neck.2 += air * 0.9;
        // Lâu lâu vẩy tai.
        let flick = self.time % 5.3;
        if flick > 5.05 && self.act != Act::Sleep {
            p.ears += 0.25 * ((flick - 5.05) / 0.25 * PI).sin();
        }
    }

    /// Đứng yên thì ngoảnh về phía người xem, nhưng không quá một góc vừa phải.
    fn look(&self, p: &mut Stance) {
        let most = match self.act {
            Act::Sit | Act::Wait => 0.52,
            Act::Idle | Act::Walk => 0.26,
            // Vừa nhìn người xem vừa ngó bàn phím.
            Act::Type => 0.3,
            _ => return,
        };
        p.yaw += most * (wrap(-FRAC_PI_2 - self.heading) / most).tanh();
    }

    /// Rẽ thì cả sống lưng uốn theo, tăng tốc thì chúi tới, hãm lại thì ngửa ra; sắp ngã thì đầu lảo đảo.
    fn sway(&self, p: &mut Stance) {
        let bend = (self.turn_rate * 0.07).tanh();
        p.back.coil += bend * 0.5;
        p.back.yaw -= bend * 0.2;
        p.neck.1 += bend * 1.5;
        p.yaw += bend * 0.4;
        p.roll -= bend * 0.12;
        p.tail.coil += bend * 0.9;
        p.back.pitch -= self.push * 0.1;
        p.neck.0 += self.push * 2.5;
        p.tail.pitch -= self.push * 0.25;
        let (s, c) = (self.time * 8.0).sin_cos();
        p.roll += s * 0.28 * self.daze;
        p.neck = p.neck + V3(c * 1.5, c * 3.5, 0.0) * self.daze;
    }

    fn figure(&self, figure: Figure) -> Stance {
        let side = self.side;
        // Bên nào giơ tay. Một tay thì đưa vào giữa, chỗ có chuột.
        let (left, right) = (self.act != Act::RightPaw, self.act != Act::LeftPaw);
        let both = left && right;
        let hands = |p: &mut Stance, at: V3| {
            if left {
                p.paws[0] = at;
            }
            if right {
                p.paws[1] = V3(at.0, -at.1, at.2);
            }
        };
        let mut p = STAND;
        match figure {
            Figure::Stand => {}
            Figure::Brace => {
                p.back.at.2 = 25.0;
                p.neck = V3(9.0, 0.0, 21.0);
                p.paws = [V3(17.0, 10.0, 5.8), V3(17.0, -10.0, 5.8), V3(-18.0, 11.0, 5.8), V3(-18.0, -11.0, 5.8)];
                p.ears = 0.6;
            }
            Figure::Sit => {
                p.back = Chain { at: V3(-10.0, 0.0, 15.0), pitch: 1.08, yaw: 0.0, bend: -0.3, coil: 0.0, length: 20.8 };
                p.girth = [15.0, 15.0, 14.2, 13.0, 11.8];
                p.neck = V3(6.0, 0.0, 23.0);
                p.paws = [V3(12.0, 5.4, 5.6), V3(12.0, -5.4, 5.6), V3(5.0, 13.0, 5.6), V3(5.0, -13.0, 5.6)];
                p.knees = [0.6, 4.0];
                p.pitch = 0.03;
                p.swing = 0.0;
                // Đuôi vòng sang phía người xem thấy được: mèo xếp quanh chân, chó để ngắn mà quẩy.
                p.tail.at = V3(-17.9, 2.0 * side, -10.4);
                if self.dog {
                    p.tail = Chain { pitch: 0.12, yaw: PI - 0.85 * side, bend: 0.25, coil: -0.55 * side, length: 27.0, ..p.tail };
                    p.sweep = 0.95;
                } else {
                    p.tail = Chain { pitch: 0.0, yaw: PI - 1.67 * side, bend: 0.1, coil: -1.95 * side, length: 45.0, ..p.tail };
                }
            }
            Figure::Desk => {
                p = self.figure(Figure::Sit);
                p.back.pitch = 0.98;
                p.neck = V3(8.0, 0.0, 22.0);
                p.paws[0] = V3(DESK - 4.0, 8.5, 10.5);
                p.paws[1] = V3(DESK - 4.0, -8.5, 10.5);
                p.pitch = -0.12;
            }
            Figure::Curl => {
                // Cuộn tròn, dựng với mặt hướng -y rồi xoay cho mặt luôn về phía người xem.
                let turn = wrap(-FRAC_PI_2 - self.heading) * side + FRAC_PI_2;
                let (s, c) = turn.sin_cos();
                let place = |x: f32, y: f32, z: f32| V3(x * c - y * s, side * (x * s + y * c), z);
                p.back = Chain { at: place(-14.8, 7.3, 13.0), pitch: 0.0, yaw: side * (0.68 + turn), bend: 0.0, coil: -3.0 * side, length: 57.5 };
                p.girth = [14.0, 14.0, 13.6, 13.0, 11.6];
                let chest = p.back.trace::<SPINE>(p.back.at, |_, step| step)[SPINE - 1];
                p.neck = place(8.0, -15.0, 18.0) - chest;
                p.paws = [place(16.0, -19.0, 5.2), place(-2.0, -15.0, 5.2), place(-8.0, -6.0, 6.0), place(-10.0, -4.0, 6.0)];
                p.knees = [0.0, 0.0];
                p.tail = Chain { at: place(-9.2, 2.5, -6.8), pitch: -0.03, yaw: PI + side * (4.4 + turn - PI), bend: 0.0, coil: 1.5 * side, length: 41.0 };
                p.swing = 0.0;
                p.yaw = wrap(-FRAC_PI_2 - self.heading);
                p.pitch = -0.1;
                p.roll = 0.14 * side;
            }
            Figure::Bow => {
                p.back = Chain { at: V3(-14.0, 0.0, 33.0), pitch: -0.36, bend: -0.24, length: 32.5, ..p.back };
                p.neck = V3(11.0, 0.0, 16.0);
                p.paws[0] = V3(34.0, 6.5, 5.8);
                p.paws[1] = V3(34.0, -6.5, 5.8);
                p.knees = [0.0, 3.0];
                p.tail = Chain { at: V3(-9.0, 0.0, 7.0), pitch: 1.0, bend: 0.8, ..p.tail };
                p.swing = 0.3;
                p.pitch = 0.12;
                p.ears = 0.25;
            }
            Figure::Reach => {
                p.back = Chain { at: V3(-11.0, 0.0, 24.5), pitch: 0.3, bend: -0.1, length: 30.0, ..p.back };
                p.neck = V3(12.0, 0.0, 20.0);
                p.paws = [V3(18.0, 6.0, 5.8), V3(18.0, -6.0, 5.8), V3(-27.0, 7.0, 6.0), V3(-27.0, -7.0, 6.0)];
                p.knees = [0.0, 0.5];
                p.tail.pitch = 0.2;
                p.swing = 0.2;
                p.pitch = 0.2;
            }
            Figure::Raise => hands(&mut p, V3(27.0, if both { 6.0 } else { 3.0 }, 24.0)),
            Figure::Slap => {
                hands(&mut p, if both { SLAP } else { V3(SLAP.0, 0.0, SLAP.2) });
                p.back = Chain { at: V3(-14.0, 0.0, 28.0), pitch: -0.06, bend: -0.14, length: 30.2, ..p.back };
                p.neck = V3(11.0, 0.0, 19.0);
                p.pitch = -0.08;
                p.squash = if both { -0.08 } else { -0.04 };
            }
            Figure::Leap => {
                p.back = Chain { at: V3(-14.0, 0.0, 30.0), pitch: 0.36, bend: -0.24, length: 29.0, ..p.back };
                p.neck = V3(11.0, 0.0, 12.5);
                p.paws = [V3(31.0, 7.5, 36.0), V3(31.0, -7.5, 36.0), V3(-21.0, 6.6, 6.5), V3(-21.0, -6.6, 6.5)];
                p.tail = Chain { at: V3(-9.0, 0.0, 6.0), pitch: 0.1, bend: 0.5, ..p.tail };
                p.swing = 0.2;
                p.pitch = -0.15;
                p.ears = 0.4;
                p.lift = 5.5;
                p.squash = 0.06;
            }
            Figure::Grab => {
                p.back = Chain { at: V3(-13.0, 0.0, 30.0), pitch: -0.24, bend: -0.14, length: 29.4, ..p.back };
                p.neck = V3(9.0, 0.0, 18.0);
                p.paws = [HOLD, V3(HOLD.0, -HOLD.1, HOLD.2), V3(-14.0, 6.6, 5.8), V3(-14.0, -6.6, 5.8)];
                p.knees = [0.0, 3.0];
                p.tail = Chain { at: V3(-9.0, 0.0, 6.0), pitch: 0.9, bend: 0.8, ..p.tail };
                p.swing = 0.4;
                p.pitch = 0.0;
                p.ears = 0.4;
            }
            Figure::Knead => {
                p.back = Chain { at: V3(-15.0, 0.0, 26.0), pitch: -0.02, bend: -0.1, length: 29.0, ..p.back };
                p.neck = V3(10.0, 0.0, 19.5);
                p.paws[0].0 = 21.0;
                p.paws[1].0 = 21.0;
                p.tail.pitch = 0.75;
            }
            Figure::Ball => {
                p.back = Chain { at: V3(-7.2, 0.0, 17.5), pitch: 1.77, yaw: 0.0, bend: -2.16, coil: 0.0, length: 24.0 };
                p.girth = [13.5, 13.8, 13.8, 13.5, 12.0];
                p.neck = V3(6.2, 0.0, -8.2);
                p.paws = [V3(9.0, 7.0, 7.5), V3(9.0, -7.0, 7.5), V3(-1.0, 8.0, 5.5), V3(-1.0, -8.0, 5.5)];
                p.knees = [0.0, 0.0];
                // Đuôi quặp vòng xuống dưới bụng.
                p.tail = Chain { at: V3(-9.4, 0.0, -5.7), pitch: -2.12, yaw: PI, bend: -1.6, coil: 0.15, length: 31.0 };
                p.swing = 0.0;
                p.pitch = -0.75;
                p.ears = 0.9;
            }
            Figure::Belly => {
                p.back = Chain { at: V3(-16.0, 0.0, 29.0), pitch: 0.04, bend: 0.0, ..p.back };
                p.girth = [13.0, 13.2, 13.0, 12.6, 12.2];
                p.neck = V3(20.0, 0.0, 1.0);
                p.paws = [V3(16.0, 8.5, 4.0), V3(16.0, -8.5, 4.0), V3(-20.0, 10.0, 3.0), V3(-20.0, -10.0, 3.0)];
                p.knees = [2.0, -2.0];
                p.tail = Chain { pitch: 0.05, bend: 0.1, coil: -0.7, length: 40.0, ..p.tail };
                p.swing = 0.1;
                p.pitch = -0.75;
                p.ears = 0.9;
                p.lift = 4.0;
                p.tip = PI * 0.86 * side;
            }
        }
        p
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ngoi_lau_moi_keu_mot_tieng() {
        let mut cat = Animator::new(-2.52);
        cat.play(Act::Sit, true);
        let (mut calls, mut before) = (0, false);
        for i in 0..600 {
            cat.step(1.0 / 60.0);
            let now = cat.voice().is_some();
            assert!(!now || i > 200, "vừa ngồi đã kêu");
            calls += (now && !before) as i32;
            before = now;
        }
        assert_eq!(calls, 1);
        cat.play(Act::Idle, true);
        assert!(cat.voice().is_none(), "đứng dậy thì thôi kêu");
    }

    #[test]
    fn go_phim_thi_hai_tay_chay_khap_ban_phim_khong_giat() {
        let mut cat = Animator::new(-2.52);
        cat.play(Act::Type, true);
        for _ in 0..90 {
            cat.step(1.0 / 60.0);
        }
        let (mut low, mut high, mut before) = ([[f32::MAX; 2]; 2], [[f32::MIN; 2]; 2], cat.pose.paws);
        for i in 0..240 {
            if i % 6 == 0 {
                cat.strike();
            }
            cat.step(1.0 / 60.0);
            for hand in 0..2 {
                let at = cat.pose.paws[hand];
                assert!((at - before[hand]).len() < 4.5, "tay nhảy cóc: {:?} -> {at:?}", before[hand]);
                for (axis, value) in [at.0, at.1].into_iter().enumerate() {
                    low[hand][axis] = low[hand][axis].min(value);
                    high[hand][axis] = high[hand][axis].max(value);
                }
            }
            before = cat.pose.paws;
        }
        for hand in 0..2 {
            assert!(high[hand][0] - low[hand][0] > 7.0, "phải với lên xuống các hàng phím");
            assert!(high[hand][1] - low[hand][1] > 5.0, "phải với qua lại");
        }
    }

    #[test]
    fn cho_chi_the_luoi_khi_ngoi_keu_thi_ha_mieng() {
        for dog in [false, true] {
            let mut cat = Animator::new(-2.52);
            cat.dog = dog;
            for (act, sitting) in [(Act::Idle, false), (Act::Sit, true), (Act::Run, false), (Act::Type, true), (Act::Walk, false), (Act::Drag, false)] {
                cat.play(act, true);
                for _ in 0..60 {
                    cat.step(1.0 / 60.0);
                }
                assert_eq!(cat.tongue > 0.9, dog && sitting, "{act:?}");
                assert_eq!(cat.gape > 0.03, dog && sitting, "{act:?}");
            }
            cat.play(Act::Sit, true);
            let mut widest = 0.0f32;
            while cat.t < 6.0 {
                cat.step(1.0 / 60.0);
                widest = widest.max(cat.gape);
                assert!(cat.gape < 0.6 || cat.tongue < 0.03, "đang sủa thì không thè lưỡi");
            }
            assert!(widest > 0.9, "kêu thì phải há miệng");
            assert!(dog || cat.gape < 0.03, "kêu xong phải ngậm lại");
        }
    }

    #[test]
    fn dung_lai_thi_duoi_lac_deu_hai_ben() {
        for (act, dog) in [(Act::Idle, false), (Act::Idle, true), (Act::Sit, true)] {
            let mut cat = Animator::new(-2.52);
            cat.dog = dog;
            cat.play(act, true);
            for _ in 0..120 {
                cat.step(1.0 / 60.0);
            }
            let (mut low, mut high) = (f32::MAX, f32::MIN);
            for _ in 0..180 {
                cat.step(1.0 / 60.0);
                // Đứng thì ngọn đuôi vung ngang, chó ngồi thì quét dọc theo thân.
                let tip = cat.pose.tail[TAIL - 1];
                let at = if act == Act::Idle { tip.1 } else { tip.0 };
                (low, high) = (low.min(at), high.max(at));
            }
            assert!(high - low > 12.0, "{act:?} đuôi chỉ lắc {}", high - low);
            if act == Act::Idle {
                assert!((high + low).abs() < 4.0, "lắc lệch một bên: {low} {high}");
            }
        }
    }
}
