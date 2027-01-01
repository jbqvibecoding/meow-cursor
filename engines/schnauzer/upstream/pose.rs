use std::f32::consts::{PI, TAU};
use std::sync::OnceLock;

use crate::pet::PetId;

pub const DEG: f32 = PI / 180.0;
pub const PAW_HIT: f32 = 0.4;
pub const PAW_REACH_X: f32 = 5.0;
pub const PAW_REACH_Z: f32 = 40.0;
pub const WALK_STRIDE: f32 = 40.0;
pub const DOG_WALK_STRIDE: f32 = 26.0;
pub const WALK_DUTY: f32 = 0.62;
pub const RUN_STRIDE: f32 = 100.0;
pub const RUN_DUTY: f32 = 0.27;
pub const MEOW_UP: f32 = 0.17;
pub const MEOW_DOWN: f32 = 0.72;
pub const MEOW_END: f32 = 0.95;

#[inline]
pub fn wrap_angle(a: f32) -> f32 {
    let (s, c) = a.sin_cos();
    s.atan2(c)
}

#[inline]
pub fn clamp01(x: f32) -> f32 {
    x.clamp(0.0, 1.0)
}

#[inline]
pub fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

#[inline]
pub fn ss(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = clamp01((x - edge0) / (edge1 - edge0));
    t * t * (3.0 - 2.0 * t)
}

#[inline]
pub fn frac(x: f32) -> f32 {
    x - x.floor()
}

#[inline]
fn sin_t(t: f32) -> f32 {
    (t * TAU).sin()
}

#[inline]
fn cos_t(t: f32) -> f32 {
    (t * TAU).cos()
}

#[inline]
pub fn bump(t: f32, center: f32, width: f32) -> f32 {
    let d = (t - center).abs() / width;
    if d >= 1.0 {
        0.0
    } else {
        (1.0 + (d * PI).cos()) * 0.5
    }
}

#[inline]
pub fn win(t: f32, a: f32, b: f32, fade: f32) -> f32 {
    ss(a, a + fade, t) * (1.0 - ss(b - fade, b, t))
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Vec3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Vec3 {
    pub const fn new(x: f32, y: f32, z: f32) -> Self {
        Self { x, y, z }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct RootPose {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub yaw: f32,
    pub pitch: f32,
    pub roll: f32,
    pub pivot_y: f32,
    pub squash: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct TorsoPose {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub roll: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct HeadPose {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub yaw: f32,
    pub pitch: f32,
    pub roll: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct EarPose {
    pub pitch: f32,
    pub splay: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct LegPose {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub curl: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct TailPose {
    pub lift: f32,
    pub side: f32,
    pub curl_up: f32,
    pub curl_side: f32,
    pub wave: f32,
    pub phase: f32,
    pub ground: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct EyePose {
    pub open: f32,
    pub look_x: f32,
    pub look_y: f32,
    pub happy: f32,
    pub dizzy: f32,
    pub phase: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct FxPose {
    pub zzz: f32,
    pub hearts: f32,
    pub stars: f32,
    pub impact_l: f32,
    pub impact_r: f32,
    pub purr: f32,
    pub meow: f32,
    pub loud: f32,
    pub boil: f32,
    pub phase: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct PetPose {
    pub root: RootPose,
    pub pelvis: TorsoPose,
    pub chest: TorsoPose,
    pub head: HeadPose,
    pub ear_l: EarPose,
    pub ear_r: EarPose,
    pub leg_fl: LegPose,
    pub leg_fr: LegPose,
    pub leg_bl: LegPose,
    pub leg_br: LegPose,
    pub tail: TailPose,
    pub eyes: EyePose,
    pub mouth_open: f32,
    pub tongue: f32,
    pub spinner_alpha: f32,
    pub spinner_phase: f32,
    pub shadow_alpha: f32,
    pub shadow_scale: f32,
    pub fx: FxPose,
}

pub const N_CHANNELS: usize = 66;

impl PetPose {
    pub const fn rest() -> Self {
        Self {
            root: RootPose {
                x: 0.0,
                y: 0.0,
                z: 0.0,
                yaw: 0.0,
                pitch: 0.0,
                roll: 0.0,
                pivot_y: 0.0,
                squash: 1.0,
            },
            pelvis: TorsoPose { x: 0.0, y: 25.0, z: -15.0, roll: 0.0 },
            chest: TorsoPose { x: 0.0, y: 27.0, z: 13.0, roll: 0.0 },
            head: HeadPose { x: 0.0, y: 50.0, z: 22.0, yaw: 0.0, pitch: 0.0, roll: 0.0 },
            ear_l: EarPose { pitch: 0.0, splay: 0.0 },
            ear_r: EarPose { pitch: 0.0, splay: 0.0 },
            leg_fl: LegPose { x: 10.0, y: 0.0, z: 17.0, curl: 0.0 },
            leg_fr: LegPose { x: -10.0, y: 0.0, z: 17.0, curl: 0.0 },
            leg_bl: LegPose { x: 10.0, y: 0.0, z: -17.0, curl: 0.0 },
            leg_br: LegPose { x: -10.0, y: 0.0, z: -17.0, curl: 0.0 },
            tail: TailPose {
                lift: 35.0 * DEG,
                side: 0.0,
                curl_up: 40.0 * DEG,
                curl_side: 0.0,
                wave: 0.0,
                phase: 0.0,
                ground: 1.0,
            },
            eyes: EyePose {
                open: 1.0,
                look_x: 0.0,
                look_y: 0.0,
                happy: 0.0,
                dizzy: 0.0,
                phase: 0.0,
            },
            mouth_open: 0.0,
            tongue: 0.0,
            spinner_alpha: 0.0,
            spinner_phase: 0.0,
            shadow_alpha: 1.0,
            shadow_scale: 1.0,
            fx: FxPose {
                zzz: 0.0,
                hearts: 0.0,
                stars: 0.0,
                impact_l: 0.0,
                impact_r: 0.0,
                purr: 0.0,
                meow: 0.0,
                loud: 1.0,
                boil: 0.0,
                phase: 0.0,
            },
        }
    }

    pub fn to_array(&self) -> [f32; N_CHANNELS] {
        [
            self.root.x, self.root.y, self.root.z, self.root.yaw, self.root.pitch, self.root.roll, self.root.pivot_y, self.root.squash,
            self.pelvis.x, self.pelvis.y, self.pelvis.z, self.pelvis.roll,
            self.chest.x, self.chest.y, self.chest.z, self.chest.roll,
            self.head.x, self.head.y, self.head.z, self.head.yaw, self.head.pitch, self.head.roll,
            self.ear_l.pitch, self.ear_l.splay,
            self.ear_r.pitch, self.ear_r.splay,
            self.leg_fl.x, self.leg_fl.y, self.leg_fl.z, self.leg_fl.curl,
            self.leg_fr.x, self.leg_fr.y, self.leg_fr.z, self.leg_fr.curl,
            self.leg_bl.x, self.leg_bl.y, self.leg_bl.z, self.leg_bl.curl,
            self.leg_br.x, self.leg_br.y, self.leg_br.z, self.leg_br.curl,
            self.tail.lift, self.tail.side, self.tail.curl_up, self.tail.curl_side, self.tail.wave, self.tail.phase, self.tail.ground,
            self.eyes.open, self.eyes.look_x, self.eyes.look_y, self.eyes.happy, self.eyes.dizzy,
            self.mouth_open,
            self.shadow_alpha, self.shadow_scale,
            self.fx.zzz, self.fx.hearts, self.fx.stars, self.fx.impact_l, self.fx.impact_r, self.fx.purr, self.fx.meow, self.fx.loud,
            self.tongue,
        ]
    }

    pub fn apply_array(&mut self, a: &[f32; N_CHANNELS]) {
        self.root.x = a[0]; self.root.y = a[1]; self.root.z = a[2]; self.root.yaw = a[3];
        self.root.pitch = a[4]; self.root.roll = a[5]; self.root.pivot_y = a[6]; self.root.squash = a[7];
        self.pelvis.x = a[8]; self.pelvis.y = a[9]; self.pelvis.z = a[10]; self.pelvis.roll = a[11];
        self.chest.x = a[12]; self.chest.y = a[13]; self.chest.z = a[14]; self.chest.roll = a[15];
        self.head.x = a[16]; self.head.y = a[17]; self.head.z = a[18]; self.head.yaw = a[19];
        self.head.pitch = a[20]; self.head.roll = a[21];
        self.ear_l.pitch = a[22]; self.ear_l.splay = a[23];
        self.ear_r.pitch = a[24]; self.ear_r.splay = a[25];
        self.leg_fl = LegPose { x: a[26], y: a[27], z: a[28], curl: a[29] };
        self.leg_fr = LegPose { x: a[30], y: a[31], z: a[32], curl: a[33] };
        self.leg_bl = LegPose { x: a[34], y: a[35], z: a[36], curl: a[37] };
        self.leg_br = LegPose { x: a[38], y: a[39], z: a[40], curl: a[41] };
        self.tail = TailPose {
            lift: a[42], side: a[43], curl_up: a[44], curl_side: a[45], wave: a[46], phase: a[47], ground: a[48],
        };
        self.eyes.open = a[49]; self.eyes.look_x = a[50]; self.eyes.look_y = a[51];
        self.eyes.happy = a[52]; self.eyes.dizzy = a[53];
        self.mouth_open = a[54];
        self.shadow_alpha = a[55]; self.shadow_scale = a[56];
        self.fx.zzz = a[57]; self.fx.hearts = a[58]; self.fx.stars = a[59];
        self.fx.impact_l = a[60]; self.fx.impact_r = a[61]; self.fx.purr = a[62];
        self.fx.meow = a[63]; self.fx.loud = a[64];
        self.tongue = a[65];
    }

    pub fn part_of_channel(ch: usize) -> PartLag {
        match ch {
            16..=21 => PartLag::Head,
            22..=23 => PartLag::EarL,
            24..=25 => PartLag::EarR,
            42..=48 => PartLag::Tail,
            _ => PartLag::None,
        }
    }

    pub fn is_angle_channel(ch: usize) -> bool {
        matches!(ch, 3 | 4 | 5 | 19 | 47)
    }

    pub fn lerp(&self, other: &Self, t: f32) -> Self {
        let a = self.to_array();
        let b = other.to_array();
        let mut out = [0.0f32; N_CHANNELS];
        for i in 0..N_CHANNELS {
            out[i] = if Self::is_angle_channel(i) {
                a[i] + wrap_angle(b[i] - a[i]) * t
            } else {
                a[i] + (b[i] - a[i]) * t
            };
        }
        let mut p = *other;
        p.apply_array(&out);
        p.eyes.phase = mix(self.eyes.phase, other.eyes.phase, t);
        p.spinner_alpha = mix(self.spinner_alpha, other.spinner_alpha, t);
        p.spinner_phase = mix(self.spinner_phase, other.spinner_phase, t);
        p.fx.boil = mix(self.fx.boil, other.fx.boil, t);
        p.fx.phase = mix(self.fx.phase, other.fx.phase, t);
        p
    }

    pub fn leg_mut(&mut self, idx: usize) -> &mut LegPose {
        match idx {
            0 => &mut self.leg_fl,
            1 => &mut self.leg_fr,
            2 => &mut self.leg_bl,
            _ => &mut self.leg_br,
        }
    }

    pub fn leg(&self, idx: usize) -> LegPose {
        match idx {
            0 => self.leg_fl,
            1 => self.leg_fr,
            2 => self.leg_bl,
            _ => self.leg_br,
        }
    }
}

#[derive(Clone, Copy)]
pub enum PartLag {
    None,
    Head,
    EarL,
    EarR,
    Tail,
}

#[derive(Clone, Copy, Default)]
struct LagCfg {
    head: f32,
    ear_l: f32,
    ear_r: f32,
    tail: f32,
}

impl LagCfg {
    fn for_ch(&self, ch: usize) -> f32 {
        match PetPose::part_of_channel(ch) {
            PartLag::Head => self.head,
            PartLag::EarL => self.ear_l,
            PartLag::EarR => self.ear_r,
            PartLag::Tail => self.tail,
            PartLag::None => 0.0,
        }
    }
}

struct KeyChannel {
    v: Vec<f32>,
    mi: Vec<f32>,
    mo: Vec<f32>,
}

/// Fritsch-Carlson monotonic cubic-Hermite keyframe sequence.
struct KeySeq {
    times: Vec<f32>,
    channels: Vec<KeyChannel>,
    lag: LagCfg,
}

impl KeySeq {
    fn build(keys: &[(f32, PetPose, bool)], lag: LagCfg) -> Self {
        let c = keys.len();
        let times: Vec<f32> = keys.iter().map(|k| k.0).collect();
        let arrays: Vec<[f32; N_CHANNELS]> = keys.iter().map(|k| k.1.to_array()).collect();
        let mut channels = Vec::with_capacity(N_CHANNELS);
        for ch in 0..N_CHANNELS {
            let v: Vec<f32> = arrays.iter().map(|a| a[ch]).collect();
            let mut s = Vec::with_capacity(c.saturating_sub(1));
            for i in 0..c - 1 {
                s.push((v[i + 1] - v[i]) / (times[i + 1] - times[i]));
            }
            let mut mi = vec![0.0f32; c];
            let mut mo = vec![0.0f32; c];
            for i in 1..c - 1 {
                if keys[i].2 {
                    // "hit" keyframe
                    mi[i] = 2.0 * s[i - 1];
                    mo[i] = 0.0;
                    continue;
                }
                if s[i - 1] * s[i] > 0.0 {
                    let h0 = times[i] - times[i - 1];
                    let h1 = times[i + 1] - times[i];
                    let w0 = 2.0 * h1 + h0;
                    let w1 = h1 + 2.0 * h0;
                    let m = (w0 + w1) / (w0 / s[i - 1] + w1 / s[i]);
                    mi[i] = m;
                    mo[i] = m;
                }
            }
            channels.push(KeyChannel { v, mi, mo });
        }
        Self { times, channels, lag }
    }

    fn sample(&self, t: f32) -> PetPose {
        let c = self.times.len();
        let mut out = [0.0f32; N_CHANNELS];
        for ch in 0..N_CHANNELS {
            let lag = self.lag.for_ch(ch);
            let ft = if lag > 0.0 {
                (t - lag * ss(0.0, 3.0 * lag, t) * (1.0 - ss(1.0 - 3.0 * lag, 1.0, t))).clamp(0.0, 1.0)
            } else {
                t
            };
            let mut z = 0;
            while z < c - 2 && ft >= self.times[z + 1] {
                z += 1;
            }
            let dt = self.times[z + 1] - self.times[z];
            let u = ((ft - self.times[z]) / dt).clamp(0.0, 1.0);
            let u2 = u * u;
            let u3 = u2 * u;
            let kc = &self.channels[ch];
            out[ch] = (2.0 * u3 - 3.0 * u2 + 1.0) * kc.v[z]
                + (u3 - 2.0 * u2 + u) * dt * kc.mo[z]
                + (3.0 * u2 - 2.0 * u3) * kc.v[z + 1]
                + (u3 - u2) * dt * kc.mi[z + 1];
        }
        let mut p = PetPose::rest();
        p.apply_array(&out);
        p
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClipId {
    Idle,
    Walk,
    Run,
    Sit,
    Loading,
    LieDown,
    Sleep,
    Wake,
    PawLeft,
    PawRight,
    PawBoth,
    SpinFall,
    Purr360,
    Stretch,
    Meow,
    Roll,
    Sploot,
    BellyUp,
    ScratchBeg,
    Pant,
    EarScratch,
    HeadTilt,
    DogStretch,
    PlayBow,
    MidAirCatch,
    IconLeap,
    IconPawStretch,
}

pub const ROOT_YAW_CH: usize = 3;

#[cfg(test)]
impl ClipId {
    pub const fn all() -> &'static [ClipId] {
        &[
            ClipId::Idle,
            ClipId::Walk,
            ClipId::Run,
            ClipId::Sit,
            ClipId::Loading,
            ClipId::LieDown,
            ClipId::Sleep,
            ClipId::Wake,
            ClipId::PawLeft,
            ClipId::PawRight,
            ClipId::PawBoth,
            ClipId::SpinFall,
            ClipId::Purr360,
            ClipId::Stretch,
            ClipId::Meow,
            ClipId::Roll,
            ClipId::Sploot,
            ClipId::BellyUp,
            ClipId::ScratchBeg,
            ClipId::Pant,
            ClipId::EarScratch,
            ClipId::HeadTilt,
            ClipId::DogStretch,
            ClipId::PlayBow,
            ClipId::MidAirCatch,
            ClipId::IconLeap,
            ClipId::IconPawStretch,
        ]
    }
}

impl ClipId {

    pub const fn duration(self) -> f32 {
        match self {
            ClipId::Idle => 4.0,
            ClipId::Walk => 0.72,
            ClipId::Run => 0.44,
            ClipId::Sit => 4.0,
            ClipId::Loading => 3.2,
            ClipId::LieDown => 2.1,
            ClipId::Sleep => 3.6,
            ClipId::Wake => 2.8,
            ClipId::PawLeft | ClipId::PawRight => 0.42,
            ClipId::PawBoth => 0.52,
            ClipId::SpinFall => 3.6,
            ClipId::Purr360 => 2.6,
            ClipId::Stretch => 2.8,
            ClipId::Meow => 1.1,
            ClipId::Roll => 0.64,
            ClipId::Sploot => 3.8,
            ClipId::BellyUp => 3.2,
            ClipId::ScratchBeg => 1.5,
            ClipId::Pant => 1.2,
            ClipId::EarScratch => 1.8,
            ClipId::HeadTilt => 2.8,
            ClipId::DogStretch => 3.0,
            ClipId::PlayBow => 1.8,
            ClipId::MidAirCatch => 0.72,
            ClipId::IconLeap => 0.72,
            ClipId::IconPawStretch => 2.80,
        }
    }

    pub const fn loops(self) -> bool {
        matches!(
            self,
            ClipId::Idle
                | ClipId::Walk
                | ClipId::Run
                | ClipId::Sit
                | ClipId::Loading
                | ClipId::Sleep
                | ClipId::Stretch
                | ClipId::Roll
                | ClipId::Sploot
                | ClipId::BellyUp
                | ClipId::ScratchBeg
                | ClipId::Pant
                | ClipId::EarScratch
                | ClipId::HeadTilt
                | ClipId::PlayBow
        )
    }

    pub const fn stride_length(self) -> f32 {
        match self {
            ClipId::Walk => WALK_STRIDE,
            ClipId::Run => RUN_STRIDE,
            _ => 60.0,
        }
    }
}

fn stand_base() -> PetPose {
    let mut p = PetPose::rest();
    p.pelvis.y = 28.0;
    p.pelvis.z = -16.5;
    p.chest.y = 29.5;
    p.chest.z = 14.0;
    p.head.y = 53.0;
    p.head.z = 23.0;
    p
}

fn idle_base() -> PetPose {
    let mut p = stand_base();
    p.tail.lift = 50.0 * DEG;
    p.tail.curl_up = 55.0 * DEG;
    p.tail.side = 0.0;
    p.tail.curl_side = 0.0;
    p
}

fn sit_base() -> PetPose {
    let mut p = PetPose::rest();
    p.pelvis.y = 14.0;
    p.pelvis.z = -6.0;
    p.chest.y = 33.0;
    p.chest.z = 3.5;
    p.head.y = 62.5;
    p.head.z = 12.0;
    p.head.yaw = 0.47;
    p.head.roll = 0.15;
    p.head.pitch = -0.04;
    p.leg_fl = LegPose { x: 7.5, y: 0.0, z: 18.0, curl: 0.0 };
    p.leg_fr = LegPose { x: -7.5, y: 0.0, z: 18.0, curl: 0.0 };
    p.leg_bl = LegPose { x: 16.0, y: 0.0, z: 8.0, curl: 0.0 };
    p.leg_br = LegPose { x: -16.0, y: 0.0, z: 8.0, curl: 0.0 };
    p.tail.lift = 0.0;
    p.tail.side = 2.35;
    p.tail.curl_up = 0.0;
    p.tail.curl_side = -2.1;
    p
}

fn sleep_base() -> PetPose {
    let mut p = PetPose::rest();
    p.pelvis.x = 6.0;
    p.pelvis.y = 12.0;
    p.pelvis.z = -15.0;
    p.chest.x = -2.0;
    p.chest.y = 12.0;
    p.chest.z = 5.0;
    p.head.x = 4.0;
    p.head.y = 14.0;
    p.head.z = 22.0;
    p.head.yaw = 52.0 * DEG;
    p.head.pitch = 10.0 * DEG;
    p.head.roll = 14.0 * DEG;
    p.ear_l = EarPose { pitch: 8.0 * DEG, splay: 6.0 * DEG };
    p.ear_r = EarPose { pitch: 8.0 * DEG, splay: 4.0 * DEG };
    p.leg_fl = LegPose { x: 13.0, y: 0.0, z: 9.0, curl: 1.0 };
    p.leg_fr = LegPose { x: -4.0, y: 0.0, z: 16.0, curl: 1.0 };
    p.leg_bl = LegPose { x: 17.0, y: 0.0, z: 1.0, curl: 0.6 };
    p.leg_br = LegPose { x: -9.0, y: 0.0, z: -10.0, curl: 0.6 };
    p.tail.lift = -10.0 * DEG;
    p.tail.side = 84.0 * DEG;
    p.tail.curl_up = 0.0;
    p.tail.curl_side = 140.0 * DEG;
    p.eyes.open = 0.0;
    p.shadow_scale = 1.05;
    p
}

fn roll_base() -> PetPose {
    let mut p = PetPose::rest();
    p.root.pivot_y = 22.0;
    p.pelvis.y = 18.0;
    p.pelvis.z = -10.0;
    p.chest.y = 26.0;
    p.chest.z = 0.0;
    p.head.y = 21.0;
    p.head.z = 14.0;
    p.head.pitch = 32.0 * DEG;
    p.leg_fl = LegPose { x: 7.0, y: 3.0, z: 6.0, curl: 1.0 };
    p.leg_fr = LegPose { x: -7.0, y: 3.0, z: 6.0, curl: 1.0 };
    p.leg_bl = LegPose { x: 9.0, y: 2.0, z: -2.0, curl: 1.0 };
    p.leg_br = LegPose { x: -9.0, y: 2.0, z: -2.0, curl: 1.0 };
    p.tail.lift = -115.0 * DEG;
    p.tail.curl_up = -120.0 * DEG;
    p.tail.ground = 0.0;
    p
}

fn mirror_x(p: &PetPose) -> PetPose {
    let mut v = *p;
    std::mem::swap(&mut v.ear_l, &mut v.ear_r);
    std::mem::swap(&mut v.leg_fl, &mut v.leg_fr);
    std::mem::swap(&mut v.leg_bl, &mut v.leg_br);
    v.root.x = -v.root.x;
    v.root.yaw = -v.root.yaw;
    v.root.roll = -v.root.roll;
    v.pelvis.x = -v.pelvis.x;
    v.pelvis.roll = -v.pelvis.roll;
    v.chest.x = -v.chest.x;
    v.chest.roll = -v.chest.roll;
    v.head.x = -v.head.x;
    v.head.yaw = -v.head.yaw;
    v.head.roll = -v.head.roll;
    v.leg_fl.x = -v.leg_fl.x;
    v.leg_fr.x = -v.leg_fr.x;
    v.leg_bl.x = -v.leg_bl.x;
    v.leg_br.x = -v.leg_br.x;
    v.tail.side = -v.tail.side;
    v.tail.curl_side = -v.tail.curl_side;
    v.eyes.look_x = -v.eyes.look_x;
    std::mem::swap(&mut v.fx.impact_l, &mut v.fx.impact_r);
    v
}

struct ClipTables {
    lie_down: KeySeq,
    wake: KeySeq,
    paw_l_hi: KeySeq,
    paw_l_lo: KeySeq,
    paw_r_hi: KeySeq,
    paw_r_lo: KeySeq,
    paw_both: KeySeq,
    purr360: KeySeq,
    spin_fall: KeySeq,
    spin_curve: [f32; 201],
}

fn build_paw_seq(base: PetPose, high: bool) -> KeySeq {
    let mut c = base;
    if high {
        c.root.yaw = 24.0 * DEG;
        c.pelvis.x = 0.0; c.pelvis.y = 21.0; c.pelvis.z = -13.0;
        c.chest.x = -4.0; c.chest.y = 36.0; c.chest.z = 7.0; c.chest.roll = 10.0 * DEG;
        c.head.x = -9.0; c.head.y = 57.0; c.head.z = 14.0; c.head.yaw = 2.0 * DEG; c.head.pitch = 2.0 * DEG; c.head.roll = -16.0 * DEG;
        c.leg_fl = LegPose { x: 38.0, y: 55.0, z: 10.0, curl: 0.1 };
    } else {
        c.root.yaw = 0.0;
        c.pelvis.x = 0.0; c.pelvis.y = 21.0; c.pelvis.z = -15.0;
        c.chest.x = -4.0; c.chest.y = 36.0; c.chest.z = 2.0; c.chest.roll = 10.0 * DEG;
        c.head.x = -9.0; c.head.y = 57.0; c.head.z = 6.0; c.head.yaw = 4.0 * DEG; c.head.pitch = 2.0 * DEG; c.head.roll = -14.0 * DEG;
        c.leg_fl = LegPose { x: 27.0, y: 47.0, z: 26.0, curl: 0.15 };
    }
    c.leg_fr.z = 16.0;
    c.ear_l.pitch = 10.0 * DEG;
    c.ear_r.pitch = 10.0 * DEG;
    c.tail.side = -10.0 * DEG;
    c.tail.curl_side = -24.0 * DEG;

    let mut a = base;
    a.pelvis.x = 0.0; a.pelvis.y = 26.5; a.pelvis.z = -12.0;
    a.chest.x = 2.0; a.chest.y = 20.5; a.chest.z = 18.0; a.chest.roll = 7.0 * DEG;
    a.head.x = 0.0; a.head.y = 39.0; a.head.z = 25.0; a.head.yaw = 6.0 * DEG; a.head.pitch = 14.0 * DEG; a.head.roll = 5.0 * DEG;
    a.leg_fl = LegPose { x: PAW_REACH_X, y: 0.0, z: PAW_REACH_Z, curl: 0.0 };
    a.leg_fr.z = 16.0;
    a.ear_l = EarPose { pitch: 24.0 * DEG, splay: 6.0 * DEG };
    a.ear_r = EarPose { pitch: 24.0 * DEG, splay: 6.0 * DEG };
    a.tail.lift = 60.0 * DEG;
    a.tail.side = 4.0 * DEG;
    a.tail.curl_side = 4.0 * DEG;

    let mut hold = a;
    hold.chest.y = 19.8;
    hold.head.y = 38.0;
    hold.leg_fl.z = PAW_REACH_Z + 0.6;

    let mut rec = base;
    rec.chest.y = 28.0; rec.chest.z = 14.5;
    rec.head.y = 50.0; rec.head.z = 23.5; rec.head.pitch = 4.0 * DEG;
    rec.leg_fl = LegPose { x: 9.0, y: 7.0, z: 25.0, curl: 0.5 };

    KeySeq::build(
        &[(0.0, base, false), (0.24, c, false), (PAW_HIT, a, true), (0.55, hold, false), (0.76, rec, false), (1.0, base, false)],
        LagCfg { tail: 0.07, ear_l: 0.03, ear_r: 0.03, head: 0.0 },
    )
}

fn tables() -> &'static ClipTables {
    static T: OnceLock<ClipTables> = OnceLock::new();
    T.get_or_init(|| {
        let jq = idle_base();
        let ev = sleep_base();
        let bq = sit_base();

        // Lie down
        let mut ld_q = bq;
        ld_q.eyes.open = 1.0;
        ld_q.head.pitch = 3.0 * DEG;
        let mut ld_q2 = ld_q;
        ld_q2.head.y = 61.0;
        let mut ld_v = bq;
        ld_v.pelvis.y = 11.0; ld_v.pelvis.z = -12.0;
        ld_v.chest.y = 12.0; ld_v.chest.z = 6.0;
        ld_v.head.y = 32.0; ld_v.head.z = 16.0; ld_v.head.pitch = 6.0 * DEG; ld_v.head.yaw = 8.0 * DEG;
        ld_v.leg_fl.x = 8.0; ld_v.leg_fl.z = 24.0;
        ld_v.leg_fr.x = -8.0; ld_v.leg_fr.z = 24.0;
        ld_v.leg_bl.x = 13.0; ld_v.leg_bl.z = -5.0;
        ld_v.leg_br.x = -12.0; ld_v.leg_br.z = -6.0;
        ld_v.tail.side = 112.0 * DEG; ld_v.tail.curl_side = 0.0;
        ld_v.eyes.open = 0.78;
        let mut ld_c = sleep_base();
        ld_c.pelvis.y = 13.0;
        ld_c.head.y = 22.0; ld_c.head.x = 5.0; ld_c.head.z = 21.0;
        ld_c.head.yaw = 36.0 * DEG; ld_c.head.roll = 5.0 * DEG; ld_c.head.pitch = 2.0 * DEG;
        ld_c.chest.y = 13.0;
        ld_c.leg_fl.z = 19.0; ld_c.leg_fl.curl = 0.6;
        ld_c.leg_fr.z = 19.0; ld_c.leg_fr.curl = 0.6;
        ld_c.tail.curl_side = 100.0 * DEG;
        ld_c.eyes.open = 0.08;
        let mut ld_a = ev;
        ld_a.root.squash = 0.95;
        ld_a.head.y = 13.2;
        ld_a.fx.zzz = 0.0;
        let lie_down = KeySeq::build(
            &[(0.0, jq, false), (0.26, ld_q, false), (0.36, ld_q2, false), (0.58, ld_v, false), (0.78, ld_c, false), (0.9, ld_a, false), (1.0, ev, false)],
            LagCfg { tail: 0.05, ear_l: 0.03, ear_r: 0.03, head: 0.02 },
        );

        // Wake
        let mut wk_q = sleep_base();
        wk_q.head.y = 24.0; wk_q.head.x = 8.0; wk_q.head.yaw = 26.0 * DEG; wk_q.head.roll = 4.0 * DEG; wk_q.head.pitch = 0.0;
        wk_q.eyes.open = 0.55; wk_q.fx.zzz = 0.0;
        let mut wk_q2 = wk_q; wk_q2.head.y = 24.6;
        let mut wk_v = jq;
        wk_v.pelvis.y = 21.0; wk_v.pelvis.z = -14.0;
        wk_v.chest.y = 19.0; wk_v.chest.z = 7.0;
        wk_v.head.y = 40.0; wk_v.head.z = 18.0; wk_v.head.pitch = 4.0 * DEG;
        wk_v.leg_fl.z = 20.0; wk_v.leg_fr.z = 20.0;
        wk_v.tail.lift = 30.0 * DEG; wk_v.tail.side = 20.0 * DEG; wk_v.tail.curl_side = 30.0 * DEG;
        wk_v.eyes.open = 0.6;
        let mut wk_c = jq;
        wk_c.pelvis.y = 32.0; wk_c.pelvis.z = -18.0;
        wk_c.chest.y = 13.0; wk_c.chest.z = 7.0;
        wk_c.head.y = 27.0; wk_c.head.z = 21.0; wk_c.head.pitch = -8.0 * DEG;
        wk_c.leg_fl.x = 11.0; wk_c.leg_fl.z = 38.0; wk_c.leg_fr.x = -11.0; wk_c.leg_fr.z = 38.0;
        wk_c.leg_bl.x = 11.0; wk_c.leg_bl.z = -18.0; wk_c.leg_br.x = -11.0; wk_c.leg_br.z = -18.0;
        wk_c.ear_l = EarPose { pitch: 13.0 * DEG, splay: 10.0 * DEG };
        wk_c.ear_r = EarPose { pitch: 13.0 * DEG, splay: 10.0 * DEG };
        wk_c.tail.lift = 88.0 * DEG; wk_c.tail.curl_up = 55.0 * DEG;
        wk_c.eyes.open = 0.0;
        let mut wk_a = wk_c;
        wk_a.pelvis.y = 33.5; wk_a.pelvis.z = -19.0; wk_a.chest.y = 11.5; wk_a.head.y = 25.0; wk_a.head.pitch = -14.0 * DEG;
        wk_a.leg_fl.z = 40.0; wk_a.leg_fr.z = 40.0; wk_a.tail.lift = 96.0 * DEG; wk_a.tail.curl_up = 40.0 * DEG;
        let mut wk_u = jq;
        wk_u.pelvis.y = 27.0; wk_u.chest.y = 31.0; wk_u.chest.z = 15.0; wk_u.head.y = 55.0; wk_u.head.z = 24.0;
        wk_u.head.pitch = -3.0 * DEG; wk_u.eyes.open = 0.35;
        let wake = KeySeq::build(
            &[(0.0, ev, false), (0.13, wk_q, false), (0.2, wk_q2, false), (0.34, wk_v, false), (0.46, wk_c, false), (0.6, wk_a, false), (0.74, wk_u, false), (0.9, jq, false), (1.0, jq, false)],
            LagCfg { tail: 0.035, ear_l: 0.025, ear_r: 0.025, head: 0.0 },
        );

        let jq_m = mirror_x(&jq);
        let paw_l_hi = build_paw_seq(jq, true);
        let paw_l_lo = build_paw_seq(jq, false);
        let paw_r_hi = build_paw_seq(jq_m, true);
        let paw_r_lo = build_paw_seq(jq_m, false);

        // Paw both
        let mut pb_v = jq;
        pb_v.pelvis.y = 22.0; pb_v.pelvis.z = -15.0; pb_v.chest.y = 25.0; pb_v.chest.z = 9.0;
        pb_v.head.x = 0.0; pb_v.head.y = 46.0; pb_v.head.z = 19.0; pb_v.head.pitch = 6.0 * DEG;
        pb_v.ear_l.pitch = 8.0 * DEG; pb_v.ear_r.pitch = 8.0 * DEG;
        pb_v.leg_fl = LegPose { x: 11.0, y: 4.0, z: 19.0, curl: 0.5 };
        pb_v.leg_fr = LegPose { x: -11.0, y: 4.0, z: 19.0, curl: 0.5 };
        let mut pb_c = jq;
        pb_c.pelvis.x = 0.0; pb_c.pelvis.y = 21.0; pb_c.pelvis.z = -13.0;
        pb_c.chest.x = 0.0; pb_c.chest.y = 43.0; pb_c.chest.z = 0.0;
        pb_c.head.x = 0.0; pb_c.head.y = 65.0; pb_c.head.z = 6.0; pb_c.head.yaw = 0.0; pb_c.head.pitch = -4.0 * DEG; pb_c.head.roll = 0.0;
        pb_c.ear_l = EarPose { pitch: 10.0 * DEG, splay: 8.0 * DEG };
        pb_c.ear_r = EarPose { pitch: 10.0 * DEG, splay: 8.0 * DEG };
        pb_c.tail.lift = 25.0 * DEG; pb_c.tail.curl_up = 50.0 * DEG; pb_c.tail.side = 0.0; pb_c.tail.curl_side = 0.0;
        pb_c.eyes.open = 1.12;
        pb_c.leg_fl = LegPose { x: 39.0, y: 58.0, z: 9.0, curl: 0.1 };
        pb_c.leg_fr = LegPose { x: -39.0, y: 58.0, z: 9.0, curl: 0.1 };
        let mut pb_a = jq;
        pb_a.pelvis.y = 28.0; pb_a.pelvis.z = -11.0; pb_a.chest.y = 19.5; pb_a.chest.z = 18.0;
        pb_a.head.x = 0.0; pb_a.head.y = 37.0; pb_a.head.z = 26.0; pb_a.head.yaw = 0.0; pb_a.head.pitch = 16.0 * DEG; pb_a.head.roll = 0.0;
        pb_a.ear_l = EarPose { pitch: 28.0 * DEG, splay: 10.0 * DEG };
        pb_a.ear_r = EarPose { pitch: 28.0 * DEG, splay: 10.0 * DEG };
        pb_a.tail.lift = 72.0 * DEG; pb_a.tail.side = 0.0; pb_a.tail.curl_side = 0.0;
        pb_a.leg_fl = LegPose { x: 7.5, y: 0.0, z: PAW_REACH_Z, curl: 0.0 };
        pb_a.leg_fr = LegPose { x: -7.5, y: 0.0, z: PAW_REACH_Z, curl: 0.0 };
        let mut pb_h = pb_a; pb_h.chest.y = 18.6; pb_h.head.y = 35.5;
        let mut pb_r = jq;
        pb_r.chest.y = 28.0; pb_r.chest.z = 14.5; pb_r.head.x = 0.0; pb_r.head.y = 50.0; pb_r.head.z = 23.5; pb_r.head.pitch = 4.0 * DEG;
        pb_r.leg_fl = LegPose { x: 9.5, y: 6.0, z: 25.0, curl: 0.5 };
        pb_r.leg_fr = LegPose { x: -9.5, y: 6.0, z: 25.0, curl: 0.5 };
        let paw_both = KeySeq::build(
            &[(0.0, jq, false), (0.07, pb_v, false), (0.27, pb_c, false), (PAW_HIT, pb_a, true), (0.56, pb_h, false), (0.78, pb_r, false), (1.0, jq, false)],
            LagCfg { tail: 0.07, ear_l: 0.03, ear_r: 0.03, head: 0.0 },
        );

        // Purr360
        let mut pr_q = jq; pr_q.chest.y = 27.0; pr_q.head.y = 49.0; pr_q.head.pitch = 6.0 * DEG; pr_q.pelvis.y = 26.0; pr_q.tail.lift = 60.0 * DEG;
        let mut pr_v = jq; pr_v.chest.y = 32.0; pr_v.chest.z = 14.0; pr_v.pelvis.y = 29.5; pr_v.head.y = 57.0; pr_v.head.z = 22.0; pr_v.head.pitch = -7.0 * DEG; pr_v.tail.lift = 90.0 * DEG; pr_v.tail.curl_up = 6.0 * DEG;
        let mut pr_r = jq; pr_r.chest.y = 28.5; pr_r.head.y = 51.0;
        let purr360 = KeySeq::build(
            &[(0.0, jq, false), (0.07, pr_q, false), (0.17, pr_v, false), (0.84, pr_v, false), (0.93, pr_r, false), (1.0, jq, false)],
            LagCfg { tail: 0.03, ear_l: 0.02, ear_r: 0.02, head: 0.0 },
        );

        // SpinFall
        let wide = |mut p: PetPose| {
            p.leg_fl.x = 14.0; p.leg_fl.z = 19.0;
            p.leg_fr.x = -14.0; p.leg_fr.z = 19.0;
            p.leg_bl.x = 14.0; p.leg_bl.z = -19.0;
            p.leg_br.x = -14.0; p.leg_br.z = -19.0;
            p
        };
        let mut sf_v = jq;
        sf_v.root.yaw = -26.0 * DEG; sf_v.chest.y = 22.0; sf_v.pelvis.y = 21.0; sf_v.head.y = 42.0; sf_v.head.yaw = -14.0 * DEG;
        sf_v.tail.side = 20.0 * DEG; sf_v.tail.curl_side = 40.0 * DEG; sf_v.ear_l.pitch = 8.0 * DEG; sf_v.ear_r.pitch = 8.0 * DEG;
        let mut sf_c = wide(jq);
        sf_c.chest.y = 26.0; sf_c.pelvis.y = 24.0; sf_c.head.y = 48.0; sf_c.head.pitch = -2.0 * DEG;
        sf_c.ear_l = EarPose { pitch: 8.0 * DEG, splay: 14.0 * DEG }; sf_c.ear_r = EarPose { pitch: 8.0 * DEG, splay: 14.0 * DEG };
        sf_c.tail.lift = 30.0 * DEG; sf_c.tail.curl_up = 10.0 * DEG; sf_c.tail.side = -25.0 * DEG; sf_c.tail.curl_side = -95.0 * DEG;
        sf_c.eyes.dizzy = 0.7;
        let mut sf_a = wide(jq);
        sf_a.root.roll = -10.0 * DEG; sf_a.chest.x = 6.0; sf_a.chest.y = 24.0; sf_a.pelvis.x = 3.0; sf_a.pelvis.y = 22.0;
        sf_a.head.x = 12.0; sf_a.head.y = 44.0; sf_a.head.roll = -18.0 * DEG; sf_a.head.pitch = 4.0 * DEG;
        sf_a.tail.lift = 45.0 * DEG; sf_a.tail.side = 25.0 * DEG; sf_a.tail.curl_side = 60.0 * DEG;
        sf_a.eyes.dizzy = 1.0; sf_a.leg_fr = LegPose { x: -14.0, y: 9.0, z: 21.0, curl: 0.3 }; sf_a.leg_br.y = 4.0;
        let mut sf_c2 = wide(jq);
        sf_c2.root.roll = 13.0 * DEG; sf_c2.root.yaw = -10.0 * DEG; sf_c2.chest.x = -6.0; sf_c2.chest.y = 25.0; sf_c2.pelvis.x = -4.0; sf_c2.pelvis.y = 22.0;
        sf_c2.head.x = -14.0; sf_c2.head.y = 45.0; sf_c2.head.roll = 20.0 * DEG; sf_c2.head.pitch = -6.0 * DEG;
        sf_c2.tail.lift = 60.0 * DEG; sf_c2.tail.side = -20.0 * DEG; sf_c2.tail.curl_side = -50.0 * DEG;
        sf_c2.eyes.dizzy = 1.0; sf_c2.leg_fl = LegPose { x: 18.0, y: 17.0, z: 22.0, curl: 0.2 }; sf_c2.leg_bl.x = 17.0; sf_c2.leg_bl.y = 9.0;
        let mut sf_i = jq;
        sf_i.root.roll = 90.0 * DEG; sf_i.root.yaw = -30.0 * DEG; sf_i.root.x = 24.0; sf_i.root.z = 6.0; sf_i.root.y = 7.0;
        sf_i.chest.y = 25.0; sf_i.chest.z = 11.0; sf_i.pelvis.y = 25.0;
        sf_i.head.x = -2.0; sf_i.head.y = 38.0; sf_i.head.z = 27.0; sf_i.head.yaw = 8.0 * DEG; sf_i.head.pitch = 40.0 * DEG;
        sf_i.leg_fl = LegPose { x: 12.0, y: -6.0, z: 18.0, curl: 0.0 };
        sf_i.leg_fr = LegPose { x: -6.0, y: -8.0, z: 23.0, curl: 0.0 };
        sf_i.leg_bl = LegPose { x: 12.0, y: -6.0, z: -18.0, curl: 0.0 };
        sf_i.leg_br = LegPose { x: -6.0, y: -8.0, z: -23.0, curl: 0.0 };
        sf_i.tail.lift = 25.0 * DEG; sf_i.tail.side = -10.0 * DEG; sf_i.tail.curl_up = 25.0 * DEG; sf_i.tail.curl_side = 0.0;
        sf_i.eyes.dizzy = 1.0;
        let mut sf_l = sf_i;
        sf_l.root.roll = 150.0 * DEG; sf_l.root.yaw = -35.0 * DEG; sf_l.root.x = 12.0; sf_l.root.z = 9.0; sf_l.root.y = 9.0;
        sf_l.head.y = 34.0; sf_l.head.yaw = -25.0 * DEG; sf_l.head.pitch = 62.0 * DEG;
        sf_l.leg_fl = LegPose { x: 24.0, y: -13.0, z: 13.0, curl: 0.0 };
        sf_l.leg_fr = LegPose { x: -24.0, y: -9.0, z: 12.0, curl: 0.0 };
        sf_l.leg_bl = LegPose { x: 26.0, y: -8.0, z: -22.0, curl: 0.0 };
        sf_l.leg_br = LegPose { x: -18.0, y: -13.0, z: -22.0, curl: 0.0 };
        sf_l.tail.side = 0.0; sf_l.tail.curl_up = -20.0 * DEG; sf_l.tail.curl_side = -55.0 * DEG;
        let mut sf_j = sf_l;
        sf_j.root.roll = 162.0 * DEG; sf_j.root.y = 13.0; sf_j.head.pitch = 50.0 * DEG;
        sf_j.leg_fl.x = 28.0; sf_j.leg_fl.y = -14.0; sf_j.leg_fl.z = 18.0;
        sf_j.leg_bl.x = 30.0; sf_j.leg_bl.y = -8.0; sf_j.leg_bl.z = -28.0;
        sf_j.leg_fr.x = -23.0; sf_j.leg_fr.y = -10.0;
        sf_j.leg_br.x = -21.0; sf_j.leg_br.y = -14.0; sf_j.tail.curl_up = 20.0 * DEG;
        let mut sf_ea = jq;
        sf_ea.root.roll = 34.0 * DEG; sf_ea.root.yaw = -14.0 * DEG; sf_ea.root.x = 8.0; sf_ea.root.y = 3.0;
        sf_ea.chest.y = 18.0; sf_ea.pelvis.y = 17.0;
        sf_ea.head.x = 5.0; sf_ea.head.y = 37.0; sf_ea.head.z = 21.0; sf_ea.head.pitch = 14.0 * DEG; sf_ea.head.roll = -16.0 * DEG;
        sf_ea.eyes.dizzy = 0.5;
        sf_ea.leg_fl.x = 15.0; sf_ea.leg_fl.z = 20.0; sf_ea.leg_fr.x = -6.0; sf_ea.leg_fr.z = 17.0;
        sf_ea.leg_bl.x = 14.0; sf_ea.leg_br.x = -7.0;
        let mut sf_z = wide(jq);
        sf_z.chest.y = 25.0; sf_z.pelvis.y = 23.5; sf_z.head.y = 46.0; sf_z.head.pitch = 5.0 * DEG;
        let spin_fall = KeySeq::build(
            &[
                (0.0, jq, false), (0.05, sf_v, false), (0.13, sf_c, false), (0.34, sf_c, false),
                (0.43, sf_a, false), (0.51, sf_c2, false), (0.57, sf_i, true), (0.61, sf_j, false),
                (0.65, sf_l, false), (0.82, sf_l, false), (0.885, sf_ea, false), (0.925, sf_z, false), (1.0, jq, false),
            ],
            LagCfg { tail: 0.02, ear_l: 0.012, ear_r: 0.012, head: 0.0 },
        );

        let mut spin_curve = [0.0f32; 201];
        for i in 0..200 {
            let a = (i as f32 + 0.5) / 200.0;
            let vel = (a / 0.14).min(1.0) * (1.0 - a).powf(0.75);
            spin_curve[i + 1] = spin_curve[i] + vel;
        }

        ClipTables { lie_down, wake, paw_l_hi, paw_l_lo, paw_r_hi, paw_r_lo, paw_both, purr360, spin_fall, spin_curve }
    })
}

fn gait_step(mut q: f32, stride: f32, duty: f32, lift: f32) -> (f32, f32, f32, f32) {
    q = frac(q);
    let c = stride * duty * 0.5;
    if q < duty {
        return (c - stride * q, 0.0, 0.0, 0.0);
    }
    let i = (q - duty) / (1.0 - duty);
    let l = 1.0 - duty;
    let j = -stride * l;
    let i2 = i * i;
    let i3 = i2 * i;
    let z = (2.0 * i3 - 3.0 * i2 + 1.0) * -c + (i3 - 2.0 * i2 + i) * j + (3.0 * i2 - 2.0 * i3) * c + (i3 - i2) * j;
    let y = lift * (PI * i.powf(0.85)).sin().powf(1.25);
    let curl = (PI * i.powf(0.7)).sin().powi(2);
    let swing = (PI * i).sin();
    (z, y, curl, swing)
}

fn head_shake(p: &mut PetPose, t: f32, a: f32, b: f32, reps: f32) {
    if t <= a || t >= b {
        return;
    }
    let i = (t - a) / (b - a);
    let l = (PI * i).sin().powf(1.2);
    let j = sin_t(reps * i);
    let ea = sin_t(reps * i - 0.16);
    p.head.roll += 15.0 * DEG * l * j;
    p.head.yaw += 13.0 * DEG * l * j;
    p.ear_l.splay += 20.0 * DEG * l * (0.6 - ea);
    p.ear_r.splay += 20.0 * DEG * l * (0.6 + ea);
    p.chest.roll += 4.0 * DEG * l * sin_t(reps * i - 0.1);
    p.tail.curl_side -= 14.0 * DEG * l * sin_t(reps * i - 0.3);
    p.eyes.open *= 1.0 - 0.95 * ss(0.0, 0.2, i) * (1.0 - ss(0.8, 1.0, i));
}

fn paw_spin_weight(yaw: f32, side: f32) -> f32 {
    ss(-0.6, 0.6, -side * yaw.sin()).max(ss(-0.1, 0.6, -yaw.cos()))
}

fn turn_legs(p: &mut PetPose, angle: f32, period: f32, duty: f32, lift: f32, w: f32, phases: [(usize, f32); 4]) {
    for (idx, off) in phases {
        let ea = frac(angle / period - off);
        let leg = p.leg_mut(idx);
        let (qa_init, mut fa, mut qq) = (0.0f32, 0.0, 0.0);
        let mut qa = qa_init;
        let _ = qa;
        if ea < duty {
            qa = period * (duty * 0.5 - ea);
        } else {
            let pp = (ea - duty) / (1.0 - duty);
            qa = period * duty * (ss(0.0, 1.0, pp) - 0.5);
            fa = (PI * pp).sin();
            qq = fa * fa;
        }
        qa *= w;
        let (sq, cq) = qa.sin_cos();
        let lx = leg.x;
        let lz = leg.z;
        leg.x = lx * cq + lz * sq;
        leg.z = lz * cq - lx * sq;
        leg.y += lift * w * fa;
        leg.curl = leg.curl.max(0.9 * w * qq);
    }
}

pub fn meow_at(t: f32) -> f32 {
    ss(0.03, MEOW_UP, t) * (1.0 - ss(MEOW_DOWN, MEOW_END, t)) - 0.16 * bump(t, 0.03, 0.05)
}

pub fn scream(p: &mut PetPose, v: f32, loud: f32, clock: f32) {
    let c = v * (0.6 + 0.4 * loud);
    let i = clamp01(v);
    let l = v.max(0.0) * loud;
    p.pelvis.y += -1.5 * c;
    p.chest.y += 3.0 * c;
    p.chest.z += 1.5 * c;
    p.head.y += 6.0 * c;
    p.head.z += 3.0 * c;
    p.head.pitch += -19.0 * DEG * c;
    p.ear_l.pitch += 20.0 * DEG * c;
    p.ear_l.splay += 16.0 * DEG * c;
    p.ear_r.pitch += 20.0 * DEG * c;
    p.ear_r.splay += 16.0 * DEG * c;
    p.tail.lift += 16.0 * DEG * c;
    p.tail.curl_up += -22.0 * DEG * c;
    p.mouth_open = p.mouth_open.max(i * (0.62 + 0.38 * loud) * (1.0 + 0.07 * (clock * 41.0).sin()));
    p.head.x += 0.5 * l * (clock * 67.0).sin();
    p.head.roll += 1.6 * DEG * l * (clock * 53.0).sin();
    p.eyes.happy = p.eyes.happy.max(ss(0.3, 0.7, v));
    p.fx.meow = p.fx.meow.max(i);
    p.fx.loud = loud;
    p.fx.boil = ((clock * 7.0).floor() as i32).rem_euclid(3) as f32;
}

pub fn stretch_at(q: f32, h: f32) -> PetPose {
    let c = clamp01(h / 34.0);
    let a = 0.5 - 0.5 * cos_t(2.0 * q);
    let cc = 0.5 - 0.5 * cos_t(q);
    let mut p = idle_base();
    p.pelvis.x = 0.0; p.pelvis.y = 32.0 - 2.0 * c; p.pelvis.z = -20.0 - 1.5 * cc;
    p.chest.x = 0.0; p.chest.y = 15.5 + 8.0 * c + 0.6 * a; p.chest.z = 11.0 - cc;
    p.head.x = 0.0; p.head.y = 32.0 + 27.0 * c + 0.8 * a; p.head.z = 21.0 - 9.0 * c - cc;
    p.head.yaw = 0.0; p.head.roll = 3.0 * DEG * sin_t(q); p.head.pitch = (4.0 - 2.0 * c) * DEG;
    p.ear_l = EarPose { pitch: 14.0 * DEG, splay: 8.0 * DEG };
    p.ear_r = EarPose { pitch: 14.0 * DEG, splay: 8.0 * DEG };
    p.tail.lift = 74.0 * DEG; p.tail.curl_up = 34.0 * DEG;
    p.tail.side = 12.0 * DEG * sin_t(q); p.tail.curl_side = 34.0 * DEG * sin_t(q - 0.14);
    for side in [1.0f32, -1.0f32] {
        let fl = if side > 0.0 { &mut p.leg_fl } else { &mut p.leg_fr };
        fl.x = side * (6.5 - c);
        fl.y = h;
        fl.z = PAW_REACH_Z;
        fl.curl = 0.0;
        let bl = if side > 0.0 { &mut p.leg_bl } else { &mut p.leg_br };
        bl.z = -22.0;
    }
    p.eyes.open = 1.0 - bump(q, 0.5, 0.05);
    p
}

pub fn stretch_at_for(pet: PetId, q: f32, h: f32) -> PetPose {
    if !pet.is_dog() {
        return stretch_at(q, h);
    }
    let c = clamp01(h / 34.0);
    let a = 0.5 - 0.5 * cos_t(2.0 * q);
    let mut p = idle_base();
    // Downward Dog / Play Bow (下犬式): rump high, chest dropped low, eager pom-pom wag.
    p.pelvis.x = 1.4 * sin_t(6.0 * q);
    p.pelvis.y = 33.5 - 1.5 * c;
    p.pelvis.z = -18.5;
    p.chest.x = 0.0;
    p.chest.y = 12.0 + 7.5 * c + 0.5 * a;
    p.chest.z = 14.5;
    p.head.x = 0.0;
    p.head.y = 28.5 + 24.0 * c + 0.8 * a;
    p.head.z = 23.0 - 7.0 * c;
    p.head.yaw = 0.0;
    p.head.roll = 5.0 * DEG * sin_t(q);
    p.head.pitch = (4.0 - 2.0 * c) * DEG;
    p.ear_l = EarPose { pitch: 18.0 * DEG, splay: 10.0 * DEG };
    p.ear_r = EarPose { pitch: 18.0 * DEG, splay: 10.0 * DEG };
    p.tail.lift = 82.0 * DEG;
    p.tail.curl_up = 10.0 * DEG;
    p.tail.side = 62.0 * DEG * sin_t(6.0 * q);
    p.tail.curl_side = 28.0 * DEG * sin_t(6.0 * q - 0.1);
    for side in [1.0f32, -1.0f32] {
        let fl = if side > 0.0 { &mut p.leg_fl } else { &mut p.leg_fr };
        fl.x = side * (7.2 - c);
        fl.y = h;
        fl.z = PAW_REACH_Z;
        fl.curl = 0.0;
        let bl = if side > 0.0 { &mut p.leg_bl } else { &mut p.leg_br };
        bl.z = -21.0;
    }
    p.eyes.open = 1.0 - bump(q, 0.5, 0.05);
    p.tongue = 0.35;
    p
}

/// Sample clip with breed-specific habits (Schnauzer head-tilt, proud terrier carriage, downward-dog, sploot, happy wag).
pub fn sample_clip_for(pet: PetId, clip: ClipId, raw_t: f32, heading_yaw: f32) -> PetPose {
    if !pet.is_dog() {
        return sample_clip(clip, raw_t, heading_yaw);
    }
    let q = if clip.loops() { frac(raw_t) } else { clamp01(raw_t) };
    let mut p = if clip == ClipId::Stretch {
        stretch_at_for(pet, q, 0.0)
    } else {
        sample_clip(clip, raw_t, heading_yaw)
    };
    match clip {
        ClipId::Idle => {
            p.head.roll += 14.0 * DEG * bump(q, 0.56, 0.28);
            p.tongue = 0.0;
            p.tail.lift = 68.0 * DEG;
            p.tail.curl_up = 12.0 * DEG;
            p.tail.side = 52.0 * DEG * sin_t(5.0 * q);
            p.tail.curl_side = 26.0 * DEG * sin_t(5.0 * q - 0.1);
            p.pelvis.x += 1.5 * sin_t(5.0 * q);
        }
        ClipId::Sit => {
            p.head.yaw *= 0.45;
            p.head.roll += 15.0 * DEG * bump(q, 0.50, 0.30);
            p.tongue = 0.0;
            p.tail.lift = 28.0 * DEG;
            p.tail.curl_up = 14.0 * DEG;
            p.tail.side = 72.0 * DEG * sin_t(5.0 * q);
            p.tail.curl_side = 32.0 * DEG * sin_t(5.0 * q - 0.1);
        }
        ClipId::Walk => {
            let phases = [(2usize, 0.0f32, false, 1.0f32), (0, 0.25, true, 1.0), (3, 0.5, false, -1.0), (1, 0.75, true, -1.0)];
            for (idx, off, front, side) in phases {
                let (z, y, curl, swing) = gait_step(q - off, DOG_WALK_STRIDE, WALK_DUTY, if front { 9.5 } else { 8.0 });
                let leg = p.leg_mut(idx);
                leg.z = (if front { 18.5 } else { -18.0 }) + z;
                leg.y = y;
                leg.curl = 0.75 * curl;
                leg.x = side * (10.2 - 1.0 * swing);
            }
            p.root.y += 1.6 * sin_t(2.0 * q).abs();
            p.tail.lift = 74.0 * DEG;
            p.tail.curl_up = 10.0 * DEG;
            p.tail.side = 64.0 * DEG * sin_t(4.0 * q);
            p.pelvis.x += 1.4 * sin_t(4.0 * q);
            p.tongue = 0.0;
            p.ear_l.pitch += 14.0 * DEG * (0.5 + 0.5 * cos_t(2.0 * q - 0.55));
            p.ear_r.pitch += 14.0 * DEG * (0.5 + 0.5 * cos_t(2.0 * q - 0.62));
        }
        ClipId::Run => {
            p.root.y += 1.6 * sin_t(2.0 * q).abs();
            p.tail.lift = 74.0 * DEG;
            p.tail.curl_up = 10.0 * DEG;
            p.tail.side = 64.0 * DEG * sin_t(4.0 * q);
            p.pelvis.x += 1.4 * sin_t(4.0 * q);
            p.tongue = 0.45;
            p.ear_l.pitch = 4.0 * DEG + 34.0 * DEG * (0.5 + 0.5 * cos_t(q - 0.58));
            p.ear_r.pitch = 4.0 * DEG + 34.0 * DEG * (0.5 + 0.5 * cos_t(q - 0.64));
        }
        ClipId::Purr360 => {
            p.tail.lift = 78.0 * DEG;
            p.tail.curl_up = 12.0 * DEG;
            p.tail.side = 70.0 * DEG * sin_t(6.0 * q);
            p.tongue = 0.65;
        }
        ClipId::Meow => {
            p.ear_l.pitch += 16.0 * DEG;
            p.ear_r.pitch += 16.0 * DEG;
            p.tail.lift = 78.0 * DEG;
            p.tail.curl_up = 10.0 * DEG;
            p.tail.side = 58.0 * DEG * sin_t(5.0 * q);
        }
        ClipId::Sploot => {
            let br = 0.5 - 0.5 * cos_t(q);
            p.chest.y += 0.9 * br;
            p.pelvis.y += 0.6 * br;
            p.tail.lift = 42.0 * DEG + 4.0 * DEG * br;
            p.tail.curl_up = 8.0 * DEG;
            p.tail.curl_side = 10.0 * DEG;
            p.tail.side = 18.0 * DEG * sin_t(2.0 * q);
            p.tongue = 0.0;
        }
        ClipId::Sleep => {
            let br = 0.5 - 0.5 * cos_t(q);
            p.root.squash = 1.0 + 0.025 * br;
            p.chest.y += 1.2 * br;
            p.pelvis.y += 0.8 * br;
            let tw = bump(q, 0.70, 0.035) + 0.7 * bump(q, 0.77, 0.035);
            p.ear_l.splay += 14.0 * DEG * tw;
            p.ear_l.pitch += 8.0 * DEG * tw;
            p.tail.lift = 52.0 * DEG + 5.0 * DEG * br;
            p.tail.curl_up = 8.0 * DEG;
            p.tail.curl_side = 10.0 * DEG;
            p.tail.side = 18.0 * DEG + 8.0 * DEG * sin_t(q);
        }
        ClipId::ScratchBeg => {
            p.tail.lift = 78.0 * DEG;
            p.tail.curl_up = 10.0 * DEG;
            p.tail.side = 66.0 * DEG * sin_t(5.0 * q);
            p.tongue = 0.0;
        }
        ClipId::BellyUp => {
            p.tail.lift = 44.0 * DEG;
            p.tail.curl_up = 12.0 * DEG;
            p.tail.side = 52.0 * DEG * sin_t(4.0 * q);
        }
        ClipId::SpinFall => {
            if p.root.roll.abs() > 1.2 {
                p.head.pitch = p.head.pitch.min(26.0 * DEG);
                p.head.y = p.head.y.min(24.0);
                p.head.z += 4.5;
                p.leg_fl.z -= 4.5;
                p.leg_fr.z -= 4.5;
            }
        }
        ClipId::Pant => {
            p.head.yaw *= 0.45;
            p.tail.lift = 28.0 * DEG;
            p.tail.curl_up = 14.0 * DEG;
            p.tail.side = 56.0 * DEG * sin_t(3.0 * q);
        }
        ClipId::HeadTilt => {
            p.tail.lift = 30.0 * DEG;
            p.tail.curl_up = 14.0 * DEG;
            p.tail.side = 60.0 * DEG * sin_t(3.0 * q);
            p.tongue = 0.0;
            p.leg_fl.x += 2.2;
            p.leg_fr.x -= 2.2;
            p.ear_l.pitch += 10.0 * DEG * bump(q, 0.50, 0.35);
        }
        ClipId::EarScratch => {
            p.tail.lift = 46.0 * DEG;
            p.tail.curl_up = 10.0 * DEG;
            p.tail.side = 28.0 * DEG * sin_t(3.0 * q);
            p.tongue = 0.0;
        }
        ClipId::DogStretch => {
            p.tail.lift = 86.0 * DEG;
            p.tail.curl_up = 12.0 * DEG;
            p.tail.side = 38.0 * DEG * sin_t(4.0 * q);
        }
        ClipId::PlayBow => {
            p.tail.lift = 88.0 * DEG;
            p.tail.curl_up = 10.0 * DEG;
            p.tail.side = 78.0 * DEG * sin_t(6.0 * q);
            p.tongue = 0.45;
        }
        ClipId::IconLeap => {
            let air = (PI * q).sin().max(0.0);
            p.ear_l.pitch += 34.0 * DEG * air;
            p.ear_r.pitch += 34.0 * DEG * air;
            p.tail.lift = 82.0 * DEG;
            p.tail.curl_up = 12.0 * DEG;
            p.tail.side = 46.0 * DEG * sin_t(3.0 * q);
        }
        ClipId::IconPawStretch => {
            p.ear_l.pitch += 10.0 * DEG;
            p.ear_r.pitch += 10.0 * DEG;
            p.tail.lift = 78.0 * DEG;
            p.tail.curl_up = 12.0 * DEG;
            p.tail.side = 48.0 * DEG * sin_t(4.0 * q);
        }
        ClipId::MidAirCatch => {
            let air = (PI * q).sin().max(0.0).powf(0.8);
            p.ear_l.pitch += 32.0 * DEG * air;
            p.ear_r.pitch += 32.0 * DEG * air;
        }
        ClipId::LieDown => {
            p.tail.lift = mix(62.0 * DEG, 52.0 * DEG, q);
            p.tail.curl_up = 8.0 * DEG;
            p.tail.curl_side = 10.0 * DEG;
            p.tail.side = mix(0.0, 18.0 * DEG, q);
        }
        _ => {}
    }
    // Proud upright terrier head carriage & compact square "墩墩" stance.
    if matches!(
        clip,
        ClipId::Idle | ClipId::Sit | ClipId::Walk | ClipId::Run | ClipId::Meow | ClipId::Loading | ClipId::Pant
    ) {
        p.head.y += 4.0;
        p.head.z -= 1.0;
        p.head.pitch -= 4.0 * DEG;
        p.pelvis.z += 2.2;
        p.chest.z -= 1.0;
        let fw = if matches!(clip, ClipId::Sit | ClipId::Pant) { 2.2 } else { 1.2 };
        p.leg_fl.x += fw;
        p.leg_fr.x -= fw;
        if clip == ClipId::Walk {
            p.leg_bl.x += 1.6;
            p.leg_br.x -= 1.6;
        }
    } else if matches!(
        clip,
        ClipId::PawLeft | ClipId::PawRight | ClipId::PawBoth | ClipId::Purr360 | ClipId::Stretch
    ) {
        p.leg_fl.x += if clip == ClipId::PawRight { 2.8 } else { 1.4 };
        p.leg_fr.x -= if clip == ClipId::PawLeft { 2.8 } else { 1.4 };
        p.leg_bl.x += 1.6;
        p.leg_br.x -= 1.6;
    }
    p
}

/// Sample any of the 16 exact procedural CatClips at phase `raw_t` and heading `yaw`.
pub fn sample_clip(clip: ClipId, raw_t: f32, heading_yaw: f32) -> PetPose {
    let q = if clip.loops() { frac(raw_t) } else { clamp01(raw_t) };
    let tbl = tables();
    match clip {
        ClipId::Idle => {
            let mut p = idle_base();
            let c = 0.5 - 0.5 * cos_t(2.0 * q);
            p.chest.y += 0.9 * c;
            p.pelvis.y += 0.5 * c;
            p.head.y += 1.4 * (0.5 - 0.5 * cos_t(2.0 * q - 0.08));
            p.head.x += 0.9 * sin_t(q);
            p.head.yaw += 6.0 * DEG * bump(q, 0.62, 0.2);
            p.head.roll += 4.0 * DEG * bump(q, 0.62, 0.22);
            p.pelvis.x += 0.7 * sin_t(q);
            p.chest.x += 0.7 * sin_t(q);
            p.tail.side += 14.0 * DEG * sin_t(q);
            p.tail.curl_side += 30.0 * DEG * sin_t(q - 0.14);
            p.tail.curl_up += 8.0 * DEG * sin_t(2.0 * q - 0.2);
            p.eyes.open = 1.0 - bump(q, 0.3, 0.035);
            let a = bump(q, 0.545, 0.022) + 0.7 * bump(q, 0.6, 0.022);
            p.ear_l.splay += 24.0 * DEG * a;
            p.ear_l.pitch += 14.0 * DEG * a;
            p
        }
        ClipId::Walk => {
            let mut p = stand_base();
            let phases = [(2usize, 0.0f32, false, 1.0f32), (0, 0.25, true, 1.0), (3, 0.5, false, -1.0), (1, 0.75, true, -1.0)];
            for (idx, off, front, side) in phases {
                let (z, y, curl, swing) = gait_step(q - off, WALK_STRIDE, WALK_DUTY, if front { 10.5 } else { 9.0 });
                let leg = p.leg_mut(idx);
                leg.z += z;
                leg.y = y;
                leg.curl = 0.8 * curl;
                leg.x = side * (8.6 - 1.4 * swing);
            }
            p.pelvis.y = 27.4 + 1.3 * cos_t(2.0 * q - 0.62);
            p.chest.y = 29.0 + 1.3 * cos_t(2.0 * q - 0.62 - 0.5);
            p.pelvis.x = 1.6 * cos_t(q - 0.31);
            p.chest.x = 1.4 * cos_t(q - 0.56);
            p.pelvis.roll = 6.0 * DEG * cos_t(q - 0.31);
            p.chest.roll = 5.0 * DEG * cos_t(q - 0.56);
            p.head.y = 52.0 + 1.2 * cos_t(2.0 * q - 1.28);
            p.head.z = 24.5 + 0.8 * cos_t(2.0 * q - 0.3);
            p.head.x = 1.0 * cos_t(q - 0.62);
            p.head.pitch = 3.0 * DEG + 2.2 * DEG * cos_t(2.0 * q - 0.2);
            p.head.roll = -2.0 * DEG * cos_t(q - 0.6);
            let ep = 5.0 * DEG + 3.0 * DEG * cos_t(2.0 * q - 0.45);
            p.ear_l.pitch = ep;
            p.ear_r.pitch = ep;
            p.tail.lift = 48.0 * DEG + 4.0 * DEG * cos_t(2.0 * q - 0.8);
            p.tail.curl_up = 62.0 * DEG + 9.0 * DEG * cos_t(2.0 * q - 1.05);
            p.tail.side = 12.0 * DEG * cos_t(q - 0.45);
            p.tail.curl_side = 30.0 * DEG * cos_t(q - 0.68);
            p
        }
        ClipId::Run => {
            let mut p = stand_base();
            let c = cos_t(q - 0.36);
            let a = 0.5 + 0.5 * cos_t(2.0 * q - 0.74);
            let phases = [(2usize, 0.0f32, false, 1.0f32), (3, 0.07, false, -1.0), (1, 0.43, true, -1.0), (0, 0.51, true, 1.0)];
            for (idx, off, front, side) in phases {
                let (z, y, curl, _) = gait_step(q - off, RUN_STRIDE, RUN_DUTY, if front { 13.0 } else { 12.0 });
                let leg = p.leg_mut(idx);
                leg.z = (if front { 22.0 } else { -16.0 }) + z;
                leg.y = y;
                leg.curl = 0.9 * curl;
                leg.x = side * if front { 7.5 } else { 9.0 };
            }
            p.pelvis.y = 26.0 + 4.0 * a + 4.5 * cos_t(q - 0.86);
            p.chest.y = 27.0 + 4.0 * a + 4.0 * cos_t(q - 0.3);
            p.pelvis.z = -16.0 - 4.5 * c;
            p.chest.z = 14.0 + 5.0 * c;
            p.head.y = 47.0 + 4.0 * a + 2.6 * cos_t(q - 0.36);
            p.head.z = 27.0 + 5.0 * c;
            p.head.pitch = 7.0 * DEG - 6.0 * DEG * cos_t(q - 0.42);
            let ep = 18.0 * DEG + 7.0 * DEG * cos_t(q - 0.62);
            p.ear_l = EarPose { pitch: ep, splay: 6.0 * DEG };
            p.ear_r = EarPose { pitch: ep, splay: 6.0 * DEG };
            p.tail.lift = 20.0 * DEG + 13.0 * DEG * cos_t(q - 0.16);
            p.tail.curl_up = 12.0 * DEG + 28.0 * DEG * cos_t(q - 0.42);
            p.tail.side = 5.0 * DEG * sin_t(q);
            p.tail.curl_side = 10.0 * DEG * sin_t(q - 0.15);
            p.tail.wave = 0.1;
            p.tail.phase = -TAU * q;
            p.shadow_scale = 1.0 - 0.1 * a;
            p.shadow_alpha = 1.0 - 0.15 * a;
            p
        }
        ClipId::Sit => {
            let mut p = sit_base();
            let c = 0.5 - 0.5 * cos_t(2.0 * q);
            p.chest.y += 0.9 * c;
            p.head.y += 1.3 * (0.5 - 0.5 * cos_t(2.0 * q - 0.08));
            p.head.x += 0.5 * sin_t(q);
            p.head.roll += 3.0 * DEG * sin_t(q);
            p.tail.curl_side += 16.0 * DEG * sin_t(q - 0.1);
            p.tail.side += 4.0 * DEG * sin_t(q);
            p.tail.curl_up += 14.0 * DEG * bump(q, 0.55, 0.13);
            p.eyes.open = 1.0 - bump(q, 0.4, 0.035);
            let a = bump(q, 0.7, 0.025);
            p.ear_r.splay += 22.0 * DEG * a;
            p.ear_r.pitch += 12.0 * DEG * a;
            p
        }
        ClipId::Loading => {
            let mut p = sit_base();
            let c = 0.5 - 0.5 * cos_t(2.0 * q);
            p.chest.y += 0.8 * c;
            p.head.y += 1.3 * (0.5 - 0.5 * cos_t(2.0 * q - 0.08));
            let a = win(q, 0.12, 0.46, 0.09);
            let cc = win(q, 0.58, 0.92, 0.09);
            p.head.roll += 9.0 * DEG * a - 8.0 * DEG * cc;
            p.head.x += 1.6 * a - 1.4 * cc;
            p.ear_l.splay += 5.0 * DEG * a;
            p.ear_r.splay += 5.0 * DEG * cc;
            p.eyes.look_x = 0.0;
            p.eyes.open = 1.0 - bump(q, 0.53, 0.03);
            p.tail.curl_side += 16.0 * DEG * sin_t(q - 0.1);
            p.tail.side += 4.0 * DEG * sin_t(q);
            p.spinner_alpha = 1.0;
            p.spinner_phase = frac(0.75 + 4.0 * q);
            p
        }
        ClipId::LieDown => {
            let mut p = tbl.lie_down.sample(q);
            p.eyes.open *= 1.0 - bump(q, 0.33, 0.045);
            p.leg_bl.y += 3.5 * bump(q, 0.12, 0.07);
            p.leg_br.y += 3.5 * bump(q, 0.19, 0.07);
            p.leg_fl.y += 3.0 * bump(q, 0.43, 0.05);
            p.leg_fr.y += 3.0 * bump(q, 0.5, 0.05);
            p.fx.zzz = ss(0.92, 1.0, q);
            p.fx.phase = 0.0;
            p
        }
        ClipId::Sleep => {
            let mut p = sleep_base();
            let c = 0.5 - 0.5 * cos_t(q);
            p.root.squash = 1.0 + 0.035 * c;
            p.chest.y += 1.3 * c;
            p.pelvis.y += 1.0 * c;
            p.head.y += 0.7 * (0.5 - 0.5 * cos_t(q - 0.08));
            p.tail.curl_side += 5.0 * DEG * c;
            let a = bump(q, 0.72, 0.03) + 0.6 * bump(q, 0.79, 0.03);
            p.ear_l.splay += 14.0 * DEG * a;
            p.fx.zzz = 1.0;
            p.fx.phase = q;
            p
        }
        ClipId::Wake => {
            let mut p = tbl.wake.sample(q);
            p.fx.zzz = 1.0 - ss(0.0, 0.09, q);
            p.fx.phase = 0.0;
            p.leg_fl.y += 4.0 * bump(q, 0.27, 0.05) + 3.0 * bump(q, 0.4, 0.05) + 5.0 * bump(q, 0.66, 0.05);
            p.leg_fr.y += 4.0 * bump(q, 0.31, 0.05) + 3.0 * bump(q, 0.43, 0.05) + 5.0 * bump(q, 0.7, 0.05);
            let c = win(q, 0.44, 0.62, 0.05) * (q * 230.0).sin();
            p.tail.curl_side += 8.0 * DEG * c;
            head_shake(&mut p, q, 0.76, 0.93, 3.5);
            p.eyes.open *= 1.0 - bump(q, 0.17, 0.03);
            p
        }
        ClipId::PawLeft | ClipId::PawRight => {
            let side = if clip == ClipId::PawLeft { 1.0 } else { -1.0 };
            let w = paw_spin_weight(heading_yaw, side);
            let (lo, hi) = if side > 0.0 { (&tbl.paw_l_lo, &tbl.paw_l_hi) } else { (&tbl.paw_r_lo, &tbl.paw_r_hi) };
            let mut a = lo.sample(q).lerp(&hi.sample(q), w);
            let (sa, ca) = a.root.yaw.sin_cos();
            for idx in [1usize, 2, 3] {
                let leg = a.leg_mut(idx);
                let (lx, lz) = (leg.x, leg.z);
                leg.x = lx * ca - lz * sa;
                leg.z = lz * ca + lx * sa;
            }
            a.fx.impact_l = if q < PAW_HIT { 0.0 } else { clamp01(1.0 - (q - PAW_HIT) / 0.36).powf(1.4) };
            if q >= PAW_HIT {
                a.fx.phase = if q < 1.0 { clamp01((q - PAW_HIT) / 0.36) } else { 0.0 };
            }
            if side > 0.0 { a } else { mirror_x(&a) }
        }
        ClipId::PawBoth => {
            let mut c = tbl.paw_both.sample(q);
            let a = -38.0 * DEG * heading_yaw.sin() * ss(0.04, 0.24, q) * (1.0 - ss(0.28, PAW_HIT, q));
            c.root.yaw += a;
            let (sa, ca) = a.sin_cos();
            for idx in [2usize, 3] {
                let leg = c.leg_mut(idx);
                let (lx, lz) = (leg.x, leg.z);
                leg.x = lx * ca - lz * sa;
                leg.z = lz * ca + lx * sa;
            }
            let imp = if q < PAW_HIT { 0.0 } else { clamp01(1.0 - (q - PAW_HIT) / 0.36).powf(1.4) };
            c.fx.impact_l = imp;
            c.fx.impact_r = imp;
            if q >= PAW_HIT {
                c.fx.phase = if q < 1.0 { clamp01((q - PAW_HIT) / 0.36) } else { 0.0 };
            }
            c
        }
        ClipId::Purr360 => {
            let mut p = tbl.purr360.sample(q);
            let c = win(q, 0.07, 0.95, 0.1);
            let a = clamp01((q - 0.09) / 0.8);
            let cc = 0.16;
            let yaw = TAU
                * (if a < cc {
                    a * a / (2.0 * cc)
                } else if a > 1.0 - cc {
                    1.0 - cc - (1.0 - a) * (1.0 - a) / (2.0 * cc)
                } else {
                    a - cc * 0.5
                })
                / (1.0 - cc);
            p.root.yaw = if q >= 0.89 { TAU } else { yaw };
            let j = p.root.yaw / TAU * 6.0;
            let pyaw = p.root.yaw;
            turn_legs(&mut p, pyaw, TAU / 6.0, 0.56, 12.0, win(q, 0.08, 0.92, 0.07), [(0, 0.0), (3, 0.04), (1, 0.5), (2, 0.54)]);
            let ea = 0.5 - 0.5 * cos_t(2.0 * j - 0.05);
            p.chest.y += 1.9 * c * ea;
            p.pelvis.y += 1.6 * c * (0.5 - 0.5 * cos_t(2.0 * j - 0.12));
            p.head.y += 2.0 * c * (0.5 - 0.5 * cos_t(2.0 * j - 0.16));
            p.head.roll += 7.0 * DEG * c * sin_t(j - 0.1);
            p.head.yaw += 14.0 * DEG * c;
            p.chest.roll += 4.0 * DEG * c * sin_t(j);
            p.pelvis.roll -= 4.0 * DEG * c * sin_t(j);
            p.tail.wave += 0.1 * c;
            p.tail.phase = -TAU * 9.0 * q;
            p.tail.curl_side += 9.0 * DEG * c * (TAU * 17.0 * q).sin() - 10.0 * DEG * c * win(q, 0.1, 0.9, 0.15);
            p.eyes.happy = ss(0.09, 0.14, q) * (1.0 - ss(0.9, 0.95, q));
            p.fx.purr = c;
            p.fx.hearts = win(q, 0.16, 0.97, 0.1);
            p.fx.phase = if q < 1.0 { frac(q * 2.0) } else { 0.0 };
            p
        }
        ClipId::SpinFall => {
            let mut p = tbl.spin_fall.sample(q);
            // Flatten root.x/z translation into body and legs.
            let rx = p.root.x;
            let rz = p.root.z;
            let (sr, cr) = p.root.roll.sin_cos();
            p.root.x = 0.0;
            p.root.z = 0.0;
            p.pelvis.x += rx * cr; p.pelvis.y -= rx * sr; p.pelvis.z += rz;
            p.chest.x += rx * cr; p.chest.y -= rx * sr; p.chest.z += rz;
            p.head.x += rx * cr; p.head.y -= rx * sr; p.head.z += rz;
            for idx in 0..4 {
                let leg = p.leg_mut(idx);
                leg.x += rx * cr; leg.y -= rx * sr; leg.z += rz;
            }
            let c = clamp01((q - 0.05) / 0.35);
            let idx_f = c * 200.0;
            let ii = (idx_f.floor() as usize).min(199);
            let spin_a = 3.0 * TAU * mix(tbl.spin_curve[ii], tbl.spin_curve[ii + 1], idx_f - ii as f32) / tbl.spin_curve[200];
            let cw = win(q, 0.07, 0.43, 0.05);
            p.root.yaw += spin_a;
            turn_legs(&mut p, spin_a, TAU * 0.42, 0.5, 12.0, cw, [(0, 0.0), (3, 0.04), (1, 0.5), (2, 0.54)]);
            p.root.x += 3.5 * cw * sin_t(spin_a / TAU);
            p.root.z += 3.5 * cw * cos_t(spin_a / TAU);
            p.root.roll += 6.0 * DEG * cw * sin_t(c * 3.0);
            p.head.roll += 9.0 * DEG * cw * sin_t(c * 3.0 - 0.12);
            let iw = win(q, 0.64, 0.85, 0.05);
            let l = (q - 0.64) / 0.115;
            p.leg_fl.z += 3.5 * iw * sin_t(l);
            p.leg_bl.z += 3.0 * iw * sin_t(l - 0.3);
            p.leg_fr.z += 2.0 * iw * sin_t(l - 0.5);
            p.leg_br.y += 2.0 * iw * sin_t(l - 0.2);
            p.head.roll += 7.0 * DEG * iw * sin_t(l * 0.5);
            p.tail.curl_up += 40.0 * DEG * bump(q, 0.745, 0.05);
            p.eyes.dizzy = ss(0.12, 0.2, q) * (1.0 - ss(0.885, 0.9, q));
            head_shake(&mut p, q, 0.885, 0.985, 3.0);
            p.eyes.phase = if q < 0.92 { 3.0 * q * TAU } else { 0.0 };
            p.fx.stars = ss(0.52, 0.6, q) * (1.0 - ss(0.85, 0.9, q));
            p.fx.phase = if q < 0.95 { frac(q * 3.0) } else { 0.0 };
            p
        }
        ClipId::Stretch => stretch_at(q, 0.0),
        ClipId::Meow => {
            let mut p = idle_base();
            scream(&mut p, meow_at(q), 1.0, q * 1.1);
            p
        }
        ClipId::Roll => {
            let mut p = roll_base();
            let c = TAU * q;
            p.root.pitch = c;
            let a = (0.5 + 0.5 * (c - 130.0 * DEG).cos()).powf(1.5);
            p.ear_l.pitch = (10.0 + 85.0 * a) * DEG;
            p.ear_r.pitch = (10.0 + 85.0 * a) * DEG;
            p.root.y = 2.0 * a;
            p.shadow_scale = 1.0 - 0.06 * a;
            p
        }
        ClipId::Sploot => {
            let mut p = PetPose::rest();
            let breath = 0.5 - 0.5 * cos_t(q);
            p.pelvis = TorsoPose { x: 0.0, y: 12.0 + 0.5 * breath, z: -14.0, roll: 0.0 };
            p.chest = TorsoPose { x: 0.0, y: 12.0 + 0.8 * breath, z: 12.5, roll: 0.0 };
            p.head = HeadPose { x: 0.0, y: 22.0 + 0.6 * breath, z: 25.0, yaw: 6.0 * DEG * sin_t(q), pitch: 8.0 * DEG, roll: 4.0 * DEG };
            p.ear_l = EarPose { pitch: -10.0 * DEG, splay: 12.0 * DEG };
            p.ear_r = EarPose { pitch: -10.0 * DEG, splay: 12.0 * DEG };
            p.leg_fl = LegPose { x: 13.8, y: 0.0, z: 35.0, curl: 0.0 };
            p.leg_fr = LegPose { x: -13.8, y: 0.0, z: 35.0, curl: 0.0 };
            p.leg_bl = LegPose { x: 15.0, y: 0.0, z: -31.0, curl: 0.0 };
            p.leg_br = LegPose { x: -15.0, y: 0.0, z: -31.0, curl: 0.0 };
            p.tail.lift = 22.0 * DEG;
            p.tail.curl_up = 10.0 * DEG;
            p.tail.ground = 1.0;
            p.eyes.open = 0.0;
            p.eyes.happy = 0.35;
            p.fx.zzz = 0.35;
            p.fx.phase = q;
            p.shadow_scale = 1.24;
            p.shadow_alpha = 0.92;
            p
        }
        ClipId::ScratchBeg => {
            let mut p = sit_base();
            let sub = frac(q * 2.0);
            let lift = (PI * clamp01((sub - 0.05) / 0.72)).sin();
            let reach = ss(0.0, 0.35, sub) * (1.0 - ss(0.65, 1.0, sub));
            p.pelvis = TorsoPose { x: 0.0, y: 18.0, z: -9.5, roll: 0.0 };
            p.chest = TorsoPose { x: 0.0, y: 30.0 + 1.4 * lift, z: 7.5 + 3.0 * reach, roll: 5.0 * DEG * reach };
            p.head = HeadPose {
                x: 0.0,
                y: 58.0 + 1.2 * lift,
                z: 16.0 + 2.5 * reach,
                yaw: 0.25,
                pitch: -6.0 * DEG,
                roll: 12.0 * DEG * sin_t(q),
            };
            p.leg_fl = LegPose {
                x: 13.0,
                y: 28.0 * lift,
                z: mix(19.0, 34.0, reach),
                curl: 0.35 * lift,
            };
            p.leg_fr = LegPose { x: -9.5, y: 0.0, z: 18.0, curl: 0.0 };
            p.leg_bl = LegPose { x: 14.0, y: 0.0, z: 2.0, curl: 0.0 };
            p.leg_br = LegPose { x: -14.0, y: 0.0, z: 2.0, curl: 0.0 };
            p.ear_l = EarPose { pitch: 12.0 * DEG, splay: 6.0 * DEG };
            p.ear_r = EarPose { pitch: 12.0 * DEG, splay: 6.0 * DEG };
            p.eyes.open = 1.0;
            p.fx.impact_l = 0.0;
            p.fx.phase = sub;
            p
        }
        ClipId::BellyUp => {
            let mut p = PetPose::rest();
            let bob = sin_t(2.0 * q);
            let flut = sin_t(3.0 * q);
            p.root.roll = 172.0 * DEG;
            p.root.y = 8.0;
            p.root.pivot_y = 18.0;
            p.pelvis = TorsoPose { x: 0.0, y: 24.0, z: -15.0, roll: 0.0 };
            p.chest = TorsoPose { x: 0.0, y: 24.0, z: 10.0, roll: 0.0 };
            p.head = HeadPose {
                x: 0.0,
                y: 20.0,
                z: 29.0,
                yaw: -14.0 * DEG,
                pitch: 18.0 * DEG,
                roll: 8.0 * DEG * bob,
            };
            p.ear_l = EarPose { pitch: -6.0 * DEG, splay: 14.0 * DEG };
            p.ear_r = EarPose { pitch: -6.0 * DEG, splay: 14.0 * DEG };
            // Negative local Y lifts all four paws UP into the air under ~172° roll.
            // Front paws stay cleanly over the chest (z=8.5, well behind head z=29) and narrower than hind paws so 0° never stacks.
            p.leg_fl = LegPose { x: 15.5, y: -13.0 - 2.2 * bob, z: 8.5, curl: 0.35 };
            p.leg_fr = LegPose { x: -15.5, y: -13.0 + 2.2 * bob, z: 8.5, curl: 0.35 };
            p.leg_bl = LegPose { x: 22.0, y: -10.5 - 2.2 * flut, z: -17.0, curl: 0.35 };
            p.leg_br = LegPose { x: -22.0, y: -10.5 + 2.2 * flut, z: -17.0, curl: 0.35 };
            p.tail.lift = 44.0 * DEG;
            p.tail.curl_up = 12.0 * DEG;
            p.tail.side = 52.0 * DEG * sin_t(4.0 * q);
            p.tail.ground = 0.0;
            p.eyes.open = 1.0;
            p.eyes.dizzy = 0.0;
            p.eyes.happy = 0.3;
            p.shadow_scale = 1.18;
            p.shadow_alpha = 0.90;
            p
        }
        ClipId::Pant => {
            let mut p = sit_base();
            let heave = sin_t(4.0 * q);
            let h01 = 0.5 + 0.5 * heave;
            p.chest.y += 2.2 * h01;
            p.head.y += 2.6 * h01;
            p.head.pitch -= 4.0 * DEG * h01;
            p.ear_l = EarPose { pitch: -8.0 * DEG, splay: 10.0 * DEG };
            p.ear_r = EarPose { pitch: -8.0 * DEG, splay: 10.0 * DEG };
            p.mouth_open = 0.0;
            p.tongue = 0.82 + 0.18 * h01;
            p.eyes.happy = 0.55;
            p.eyes.open = 0.92;
            p
        }
        ClipId::EarScratch => {
            let mut p = sit_base();
            let sc = sin_t(6.0 * q);
            let sc_c = cos_t(6.0 * q);
            p.pelvis = TorsoPose { x: -3.5, y: 15.0, z: -6.5, roll: -14.0 * DEG };
            p.chest = TorsoPose { x: -1.0, y: 31.0, z: 4.5, roll: -6.0 * DEG };
            p.head = HeadPose {
                x: 4.0,
                y: 49.0,
                z: 13.5,
                yaw: 18.0 * DEG,
                pitch: 16.0 * DEG,
                roll: 22.0 * DEG,
            };
            p.ear_l = EarPose { pitch: 18.0 * DEG, splay: 22.0 * DEG + 10.0 * DEG * sc };
            p.ear_r = EarPose { pitch: 4.0 * DEG, splay: 4.0 * DEG };
            p.leg_fl = LegPose { x: 8.5, y: 0.0, z: 18.5, curl: 0.0 };
            p.leg_fr = LegPose { x: -10.0, y: 0.0, z: 18.0, curl: 0.0 };
            p.leg_bl = LegPose {
                x: 24.5,
                y: 38.0 + 5.0 * sc,
                z: 6.5 + 3.5 * sc_c,
                curl: 0.60,
            };
            p.leg_br = LegPose { x: -16.0, y: 0.0, z: 7.0, curl: 0.0 };
            p.eyes.happy = 0.72;
            p.eyes.open = 0.25;
            p
        }
        ClipId::HeadTilt => {
            let mut p = sit_base();
            let tilt = win(q, 0.06, 0.46, 0.12) - 0.93 * win(q, 0.54, 0.94, 0.12);
            p.chest.roll = 4.0 * DEG * tilt;
            p.head.x = 3.5 * tilt;
            p.head.yaw = 0.12;
            p.head.pitch = -3.0 * DEG;
            p.head.roll = 28.0 * DEG * tilt;
            p.ear_l = EarPose { pitch: 16.0 * DEG, splay: 6.0 * DEG };
            p.ear_r = EarPose { pitch: -6.0 * DEG, splay: 6.0 * DEG };
            p.eyes.open = 1.12 - bump(q, 0.5, 0.04);
            p.eyes.happy = 0.1;
            p
        }
        ClipId::DogStretch => {
            let mut p = stand_base();
            let w = win(q, 0.08, 0.90, 0.18);
            p.pelvis.y = mix(28.0, 35.5, w);
            p.pelvis.z = mix(-16.5, -21.0, w);
            p.chest.y = mix(29.5, 10.5, w);
            p.chest.z = mix(14.0, 15.0, w);
            p.head.y = mix(53.0, 27.5, w);
            p.head.z = mix(23.0, 24.0, w);
            p.head.pitch = mix(0.0, -8.0 * DEG, w);
            p.ear_l = EarPose { pitch: 12.0 * DEG * w, splay: 8.0 * DEG * w };
            p.ear_r = EarPose { pitch: 12.0 * DEG * w, splay: 8.0 * DEG * w };
            p.leg_fl = LegPose { x: 10.5, y: 0.0, z: mix(17.0, 42.0, w), curl: 0.0 };
            p.leg_fr = LegPose { x: -10.5, y: 0.0, z: mix(17.0, 42.0, w), curl: 0.0 };
            p.leg_bl = LegPose { x: 10.0, y: 0.0, z: mix(-17.0, -21.5, w), curl: 0.0 };
            p.leg_br = LegPose { x: -10.0, y: 0.0, z: mix(-17.0, -21.5, w), curl: 0.0 };
            p.tail.lift = mix(50.0 * DEG, 86.0 * DEG, w);
            p.tail.curl_up = 12.0 * DEG;
            p.eyes.open = 1.0 - 0.80 * w;
            p.eyes.happy = 0.90 * w;
            p.tongue = 0.35 * bump(q, 0.55, 0.25);
            p
        }
        ClipId::PlayBow => {
            let mut p = stand_base();
            let wag = sin_t(4.0 * q);
            let sub = frac(2.0 * q);
            p.pelvis = TorsoPose {
                x: 3.8 * wag,
                y: 35.5,
                z: -19.5,
                roll: 10.0 * DEG * wag,
            };
            p.chest = TorsoPose { x: 0.0, y: 12.5, z: 14.5, roll: 0.0 };
            p.head = HeadPose {
                x: 0.0,
                y: 32.0,
                z: 23.0,
                yaw: 0.0,
                pitch: -18.0 * DEG,
                roll: 10.0 * DEG * sin_t(2.0 * q),
            };
            p.ear_l = EarPose { pitch: 18.0 * DEG, splay: 10.0 * DEG };
            p.ear_r = EarPose { pitch: 18.0 * DEG, splay: 10.0 * DEG };
            p.leg_fl = LegPose {
                x: 10.5,
                y: 4.5 * bump(sub, 0.25, 0.12),
                z: 36.0,
                curl: 0.0,
            };
            p.leg_fr = LegPose {
                x: -10.5,
                y: 4.5 * bump(sub, 0.75, 0.12),
                z: 36.0,
                curl: 0.0,
            };
            p.leg_bl = LegPose { x: 10.5, y: 0.0, z: -20.5, curl: 0.0 };
            p.leg_br = LegPose { x: -10.5, y: 0.0, z: -20.5, curl: 0.0 };
            p.tail.lift = 88.0 * DEG;
            p.tail.curl_up = 10.0 * DEG;
            p.tail.side = 78.0 * DEG * sin_t(6.0 * q);
            p.eyes.open = 1.15;
            p.tongue = 0.45;
            p
        }
        ClipId::MidAirCatch => {
            let mut p = stand_base();
            let up = ss(0.0, 0.32, q) * (1.0 - ss(0.58, 0.96, q));
            let leap = (PI * clamp01((q - 0.14) / 0.56)).sin();
            p.root.y = 18.0 * leap;
            p.pelvis = TorsoPose { x: 0.0, y: mix(24.0, 20.0, up), z: -15.0, roll: 0.0 };
            p.chest = TorsoPose { x: 0.0, y: mix(29.5, 45.0, up), z: mix(14.0, 6.0, up), roll: 0.0 };
            p.head = HeadPose {
                x: 0.0,
                y: mix(53.0, 69.0, up),
                z: mix(23.0, 17.0, up),
                yaw: 0.0,
                pitch: mix(0.0, -24.0 * DEG, up),
                roll: 0.0,
            };
            p.leg_fl = LegPose { x: 11.0, y: mix(0.0, 34.0, up), z: mix(17.0, 23.0, up), curl: 0.55 * up };
            p.leg_fr = LegPose { x: -11.0, y: mix(0.0, 34.0, up), z: mix(17.0, 23.0, up), curl: 0.55 * up };
            p.leg_bl = LegPose { x: 11.5, y: 10.0 * leap, z: mix(-17.0, -14.0, up), curl: 0.25 * leap };
            p.leg_br = LegPose { x: -11.5, y: 10.0 * leap, z: mix(-17.0, -14.0, up), curl: 0.25 * leap };
            p.ear_l = EarPose { pitch: 18.0 * DEG * up, splay: 12.0 * DEG * up };
            p.ear_r = EarPose { pitch: 18.0 * DEG * up, splay: 12.0 * DEG * up };
            p.tail.lift = 78.0 * DEG;
            p.tail.curl_up = 10.0 * DEG;
            p.tail.side = 55.0 * DEG * sin_t(4.0 * q);
            p.eyes.open = 1.15;
            p.mouth_open = 0.42 * ss(0.12, 0.34, q) * (1.0 - ss(0.45, 0.62, q));
            p.shadow_scale = 1.0 - 0.22 * leap;
            p.shadow_alpha = 1.0 - 0.35 * leap;
            p
        }
        ClipId::IconLeap => {
            let mut p = stand_base();
            let crouch = win(q, 0.0, 0.26, 0.12);
            let air_u = clamp01((q - 0.24) / 0.54);
            let air = if (0.24..=0.78).contains(&q) {
                (PI * air_u).sin()
            } else {
                0.0
            };
            let land = win(q, 0.78, 0.98, 0.10) * (1.0 - ss(0.86, 1.0, q));
            let squash = (crouch * 0.9 + land * 0.65).min(1.0);
            p.root.y = 34.0 * air - 3.5 * squash;
            p.pelvis = TorsoPose {
                x: 0.0,
                y: 26.0 - 5.0 * squash + 4.0 * air,
                z: -16.5 - 3.0 * air,
                roll: 0.0,
            };
            p.chest = TorsoPose {
                x: 0.0,
                y: 29.5 - 6.0 * squash + 9.0 * air,
                z: 14.0 + 3.0 * air,
                roll: 0.0,
            };
            p.head = HeadPose {
                x: 0.0,
                y: 53.0 - 6.0 * squash + 10.0 * air,
                z: 23.0 + 3.5 * air,
                yaw: 0.0,
                pitch: mix(0.0, -16.0 * DEG, air) - 10.0 * DEG * crouch,
                roll: 0.0,
            };
            p.leg_fl = LegPose {
                x: 10.5,
                y: mix(0.0, 14.0, air),
                z: mix(17.0, 31.0, air) - 3.0 * crouch,
                curl: 0.35 * air,
            };
            p.leg_fr = LegPose {
                x: -10.5,
                y: mix(0.0, 14.0, air),
                z: mix(17.0, 31.0, air) - 3.0 * crouch,
                curl: 0.35 * air,
            };
            p.leg_bl = LegPose {
                x: 10.5,
                y: mix(0.0, 6.0, air),
                z: mix(-17.0, -29.0, air),
                curl: 0.25 * air,
            };
            p.leg_br = LegPose {
                x: -10.5,
                y: mix(0.0, 6.0, air),
                z: mix(-17.0, -29.0, air),
                curl: 0.25 * air,
            };
            p.ear_l = EarPose { pitch: 16.0 * DEG * air, splay: 10.0 * DEG * air };
            p.ear_r = EarPose { pitch: 16.0 * DEG * air, splay: 10.0 * DEG * air };
            p.tail.lift = mix(56.0 * DEG, 84.0 * DEG, air);
            p.tail.curl_up = 12.0 * DEG;
            p.eyes.open = 1.12;
            p.eyes.happy = 0.35 * air;
            p.shadow_scale = 1.0 - 0.30 * air;
            p.shadow_alpha = 1.0 - 0.45 * air;
            p
        }
        ClipId::IconPawStretch => {
            let mut p = stand_base();
            let w = win(q, 0.14, 0.80, 0.16);
            p.pelvis = TorsoPose {
                x: 0.0,
                y: mix(28.0, 24.5, w),
                z: mix(-16.5, -18.5, w),
                roll: 0.0,
            };
            p.chest = TorsoPose {
                x: 0.0,
                y: mix(29.5, 35.5, w),
                z: mix(14.0, 18.0, w),
                roll: 0.0,
            };
            p.head = HeadPose {
                x: 0.0,
                y: mix(53.0, 54.0, w),
                z: mix(23.0, 26.5, w),
                yaw: 0.0,
                pitch: -10.0 * DEG * w,
                roll: 4.0 * DEG * sin_t(2.0 * q) * w,
            };
            p.leg_fl = LegPose {
                x: 11.5,
                y: mix(0.0, 25.5, w),
                z: mix(17.0, 45.5, w),
                curl: 0.0,
            };
            p.leg_fr = LegPose {
                x: -11.5,
                y: mix(0.0, 25.5, w),
                z: mix(17.0, 45.5, w),
                curl: 0.0,
            };
            p.leg_bl = LegPose {
                x: 11.5,
                y: 0.0,
                z: mix(-17.0, -16.0, w),
                curl: 0.0,
            };
            p.leg_br = LegPose {
                x: -11.5,
                y: 0.0,
                z: mix(-17.0, -16.0, w),
                curl: 0.0,
            };
            p.ear_l = EarPose { pitch: 12.0 * DEG * w, splay: 6.0 * DEG * w };
            p.ear_r = EarPose { pitch: 12.0 * DEG * w, splay: 6.0 * DEG * w };
            p.tail.lift = mix(50.0 * DEG, 78.0 * DEG, w);
            p.tail.curl_up = 12.0 * DEG;
            p.tail.side = 48.0 * DEG * sin_t(4.0 * q) * w;
            p.eyes.open = mix(1.0, 0.24, w);
            p.eyes.happy = 0.72 * w;
            p.tongue = 0.34 * bump(q, 0.50, 0.22);
            p
        }
    }
}

/// Find the phase of `walk` or `run` where the cat transitions cleanly from `sit`.
pub fn sit_transition_in_lie_down() -> f32 {
    let sit0 = sample_clip(ClipId::Sit, 0.0, 0.0);
    let mut best_t = 0.0f32;
    let mut best_err = f32::INFINITY;
    for i in 0..=80 {
        let t = i as f32 / 80.0 * 0.6;
        let p = sample_clip(ClipId::LieDown, t, 0.0);
        let err = (p.pelvis.x - sit0.pelvis.x).powi(2)
            + (p.pelvis.y - sit0.pelvis.y).powi(2)
            + (p.pelvis.z - sit0.pelvis.z).powi(2)
            + (p.chest.x - sit0.chest.x).powi(2)
            + (p.chest.y - sit0.chest.y).powi(2)
            + (p.chest.z - sit0.chest.z).powi(2)
            + (p.head.x - sit0.head.x).powi(2)
            + (p.head.y - sit0.head.y).powi(2)
            + (p.head.z - sit0.head.z).powi(2);
        if err < best_err {
            best_err = err;
            best_t = t;
        }
    }
    best_t
}

pub fn rise_phase_in_wake() -> f32 {
    let idle_py = sample_clip(ClipId::Idle, 0.0, 0.0).pelvis.y;
    for i in 0..=100 {
        let t = i as f32 / 100.0;
        if sample_clip(ClipId::Wake, t, 0.0).pelvis.y > 0.8 * idle_py {
            return t;
        }
    }
    0.35
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wrap_angle_keeps_shortest_arc() {
        let w = wrap_angle(3.0 * PI);
        assert!(w.abs() - PI < 1e-4 && (w.abs() - PI).abs() < 1e-4);
    }

    #[test]
    fn all_16_clips_produce_finite_poses() {
        for &clip in ClipId::all() {
            for i in 0..10 {
                let p = sample_clip(clip, i as f32 / 10.0, -45.0 * DEG);
                assert!(
                    p.root.y.is_finite() && p.head.y.is_finite() && p.pelvis.y.is_finite() && p.tail.lift.is_finite(),
                    "non-finite pose in {clip:?} at {i}"
                );
            }
        }
    }

    #[test]
    fn schnauzer_run_ear_flaps_bounce_across_stride() {
        let mut min_p = f32::INFINITY;
        let mut max_p = f32::NEG_INFINITY;
        for i in 0..=20 {
            let q = i as f32 / 20.0;
            let p = sample_clip_for(PetId::Schnauzer, ClipId::Run, q, -25.0 * DEG);
            assert!(p.ear_l.pitch.is_finite() && p.ear_r.pitch.is_finite());
            min_p = min_p.min(p.ear_l.pitch);
            max_p = max_p.max(p.ear_l.pitch);
        }
        assert!(
            max_p - min_p > 20.0 * DEG,
            "expected > 20 deg ear bounce during Run, got {:.2} deg",
            (max_p - min_p) / DEG
        );
    }

    #[test]
    fn schnauzer_sleep_tail_stays_visible_not_tucked() {
        for clip in [ClipId::Sleep, ClipId::Sploot] {
            for i in 0..=8 {
                let q = i as f32 / 8.0;
                let p = sample_clip_for(PetId::Schnauzer, clip, q, -45.0 * DEG);
                assert!(
                    p.tail.lift >= 38.0 * DEG,
                    "{clip:?} at {q} tail.lift too low: {:.1} deg",
                    p.tail.lift / DEG
                );
                assert!(
                    p.tail.curl_side.abs() < 30.0 * DEG,
                    "{clip:?} at {q} tail curled away: {:.1} deg",
                    p.tail.curl_side / DEG
                );
            }
        }
        let mut min_side = f32::INFINITY;
        let mut max_side = f32::NEG_INFINITY;
        for i in 0..=20 {
            let q = i as f32 / 20.0;
            let p = sample_clip_for(PetId::Schnauzer, ClipId::Sit, q, -45.0 * DEG);
            assert!(
                (15.0 * DEG..=45.0 * DEG).contains(&p.tail.lift),
                "Sit at {q} tail.lift out of visible backward arc: {:.1} deg",
                p.tail.lift / DEG
            );
            min_side = min_side.min(p.tail.side);
            max_side = max_side.max(p.tail.side);
        }
        assert!(
            max_side - min_side > 100.0 * DEG,
            "expected > 100 deg Sit tail wag span, got {:.1} deg",
            (max_side - min_side) / DEG
        );
    }

    #[test]
    fn schnauzer_walk_front_and_hind_legs_never_crossover_even_at_max_stretch() {
        let mids = [18.5f32, 18.5, -18.0, -18.0];
        for i in 0..72 {
            let q = i as f32 / 72.0;
            let p = sample_clip_for(PetId::Schnauzer, ClipId::Walk, q, -45.0 * DEG);
            let gap_l = p.leg_fl.z - p.leg_bl.z;
            let gap_r = p.leg_fr.z - p.leg_br.z;
            assert!(gap_l >= 19.5, "phase {q:.3} stretch=1.0 FL-BL gap too small: {gap_l:.2}");
            assert!(gap_r >= 19.5, "phase {q:.3} stretch=1.0 FR-BR gap too small: {gap_r:.2}");

            let mut ps = p;
            for leg in 0..4 {
                let lp = ps.leg_mut(leg);
                lp.z = mids[leg] + (lp.z - mids[leg]) * 1.18;
            }
            let sgap_l = ps.leg_fl.z - ps.leg_bl.z;
            let sgap_r = ps.leg_fr.z - ps.leg_br.z;
            assert!(sgap_l >= 17.0, "phase {q:.3} stretch=1.18 FL-BL gap too small: {sgap_l:.2}");
            assert!(sgap_r >= 17.0, "phase {q:.3} stretch=1.18 FR-BR gap too small: {sgap_r:.2}");
        }
    }
}
