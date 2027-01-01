use std::collections::VecDeque;
use std::f32::consts::{PI, TAU};

use crate::pet::PetId;
use crate::pose::{
    clamp01, frac, meow_at, mix, rise_phase_in_wake, sample_clip, sample_clip_for, scream,
    sit_transition_in_lie_down, ss, stretch_at_for, wrap_angle, ClipId, PetPose, DEG, MEOW_DOWN,
    MEOW_UP, N_CHANNELS, PAW_HIT, PAW_REACH_Z, ROOT_YAW_CH,
};

const W_ELEV: f32 = 0.374_606_6; // sin(22°)
const JQ: f32 = 0.544_439_55; // sin(22°)^0.62
const REACH: f32 = PAW_REACH_Z + 1.8; // 41.8 exact ground distance from cat origin to dot
const IDLE_HEADING: f32 = -PI * 0.25;

// Procedural follow & gait tuning constants
const TOW: f32 = 0.026;
const TOW_MAX: f32 = 34.0;
const BACK: f32 = 200.0;
const BACK_LAG: f32 = 0.06;
const LEAD_0: f32 = 0.045;
const LEAD_1: f32 = 0.115;
const LOOK: f32 = 0.12;
const TURN: f32 = 21.0;
const TURN_MAX: f32 = 17.0;
const DASH: f32 = 0.3;
const JUMP_PX: f32 = 150.0;
const WALK_ON: f32 = 20.0;
const WALK_OFF: f32 = 9.0;
const RUN_ON: f32 = 185.0;
const RUN_OFF: f32 = 130.0;
const WALK_RATE: f32 = 3.5;
const RUN_RATE: f32 = 4.6;
const STRETCH_0: f32 = 1.32;
const STRETCH_1: f32 = 1.8;
const EASE_WALK: f32 = 2.4;
const EASE_RUN: f32 = 2.9;
const STEP_AT: f32 = 9.0;
const STEP_MAX: f32 = 17.0;
const SETTLE_AT: f32 = 2.2;
const SIT_AFTER: f32 = 1.0;
const SLEEP_AFTER: f32 = 2.2;
const FACE_AFTER: f32 = 0.5;
const WAKE_PX: f32 = 5.0;
const RUN_WAKE_PX: f32 = 26.0;
const FAST_WAKE: f32 = 0.26;
const STRAIGHT: f32 = 1.58;
const COOLDOWN_MS: f64 = 1200.0;
const QUIET_MS: f64 = 350.0;
const TIRED_COOLDOWN_S: f32 = 16.0;
const TIRED_SIT_BEFORE_SPLOOT_S: f32 = 5.5;
const FETCH_BASE_FATIGUE: f32 = 0.090;
const FETCH_LEAP_FATIGUE: f32 = 0.020;
const FETCH_DIST_FATIGUE_PER_PX: f32 = 0.000145;
const FETCH_MAX_TRIP_DIST_FATIGUE: f32 = 0.28;
const FETCH_PASSIVE_RECOVERY_PER_S: f32 = 0.012;

#[inline]
fn soft_cap(x: f32, lim: f32) -> f32 {
    lim * (x / lim).tanh()
}

#[inline]
fn quintic(dur: f32, t: f32) -> (f32, f32) {
    let ca = (t / dur).min(1.0);
    let c3 = ca * ca * ca;
    let c4 = c3 * ca;
    let c5 = c4 * ca;
    (1.0 - 10.0 * c3 + 15.0 * c4 - 6.0 * c5, (ca - 6.0 * c3 + 8.0 * c4 - 3.0 * c5) * dur)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MouseButton {
    Left,
    Right,
    Middle,
}

#[derive(Debug, Clone, Copy)]
pub enum MouseEvent {
    Move(i32, i32),
    Down(MouseButton),
    Up(MouseButton),
    Wheel(i32),
    Meow(f32),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShakeKind {
    Soft,
    Hard,
}

#[derive(Clone, Copy)]
struct Stroke {
    len: f32,
    dur: f32,
    path: f32,
    ux: f32,
    uy: f32,
    t0: f64,
    t: f64,
    mx: f32,
    my: f32,
}

#[derive(Clone, Copy)]
struct StrokeCur {
    px: f32,
    py: f32,
    pt: f64,
    ex: f32,
    ey: f32,
    et: f64,
    path: f32,
    path_e: f32,
}

#[derive(Clone, Copy)]
pub struct ShakeRead {
    pub kind: Option<ShakeKind>,
    pub n: usize,
    pub x: f32,
    pub y: f32,
    pub len: f32,
}

/// Procedural shake gesture detector (soft / hard shake).
pub struct ShakeDetector {
    strokes: VecDeque<Stroke>,
    last: Option<(f32, f32, f64)>,
    k: StrokeCur,
}

impl ShakeDetector {
    pub fn new() -> Self {
        Self {
            strokes: VecDeque::with_capacity(24),
            last: None,
            k: StrokeCur { px: 0.0, py: 0.0, pt: 0.0, ex: 0.0, ey: 0.0, et: 0.0, path: 0.0, path_e: 0.0 },
        }
    }

    pub fn reset(&mut self) {
        self.strokes.clear();
        self.last = None;
    }

    pub fn add(&mut self, x: f32, y: f32, t: f64) -> bool {
        let Some((lx, ly, _)) = self.last else {
            self.last = Some((x, y, t));
            self.k = StrokeCur { px: x, py: y, pt: t, ex: x, ey: y, et: t, path: 0.0, path_e: 0.0 };
            return false;
        };
        let step = (x - lx).hypot(y - ly);
        if step < 2.5 {
            if (self.k.ex - self.k.px).hypot(self.k.ey - self.k.py) < 4.0 {
                self.k.pt = t;
            }
            return false;
        }
        self.last = Some((x, y, t));
        self.k.path += step;
        let dx = self.k.ex - self.k.px;
        let dy = self.k.ey - self.k.py;
        let m = dx.hypot(dy);
        if m < 4.0 {
            self.k.ex = x;
            self.k.ey = y;
            self.k.et = t;
            self.k.path_e = self.k.path;
            return false;
        }
        let vq = ((x - self.k.ex) * dx + (y - self.k.ey) * dy) / m;
        if vq >= 0.0 {
            self.k.ex = x;
            self.k.ey = y;
            self.k.et = t;
            self.k.path_e = self.k.path;
            return false;
        }
        if -vq < 5.0f32.max(0.1 * m) {
            return false;
        }
        self.strokes.push_back(Stroke {
            len: m,
            dur: ((self.k.et - self.k.pt) / 1000.0).max(0.004) as f32,
            path: self.k.path_e,
            ux: dx / m,
            uy: dy / m,
            t0: self.k.pt,
            t: self.k.et,
            mx: (self.k.ex + self.k.px) * 0.5,
            my: (self.k.ey + self.k.py) * 0.5,
        });
        while self.strokes.len() > 24 {
            self.strokes.pop_front();
        }
        let d_rem = (x - self.k.ex).hypot(y - self.k.ey);
        self.k = StrokeCur {
            px: self.k.ex,
            py: self.k.ey,
            pt: self.k.et,
            ex: x,
            ey: y,
            et: t,
            path: d_rem,
            path_e: d_rem,
        };
        true
    }

    fn chain(&self, min_len: f32, max_dur: f32) -> Vec<Stroke> {
        let mut out: Vec<Stroke> = Vec::new();
        for s in self.strokes.iter().rev() {
            let prev = out.last().copied();
            if s.len < min_len
                || s.dur > max_dur
                || s.path / s.len > STRAIGHT + if s.len < 32.0 { 4.5 } else { 1.5 } / s.len
            {
                break;
            }
            if let Some(m) = prev {
                if s.ux * m.ux + s.uy * m.uy > -0.62 || m.t0 - s.t > 120.0 {
                    break;
                }
            }
            out.push(*s);
        }
        out
    }

    pub fn read(&self, now_ms: f64) -> ShakeRead {
        let chain = self.chain(7.0, 0.65);
        let active: &[Stroke] = if !chain.is_empty() && now_ms - chain[0].t < 420.0 { &chain } else { &[] };
        let mut r = ShakeRead { kind: None, n: active.len(), x: 0.0, y: 0.0, len: 0.0 };
        if active.is_empty() {
            return r;
        }
        let first_n = active.len().min(2);
        for s in &active[..first_n] {
            r.x += s.mx / first_n as f32;
            r.y += s.my / first_n as f32;
            r.len = r.len.max(s.len);
        }
        let even = |sl: &[Stroke]| -> f32 {
            let mut mn = f32::INFINITY;
            let mut mx = 0.0f32;
            for s in sl {
                mn = mn.min(s.len);
                mx = mx.max(s.len);
            }
            if mx > 0.0 { mn / mx } else { 0.0 }
        };
        if active.len() >= 4 {
            let oq = &active[..4];
            let sum_l: f32 = oq.iter().map(|s| s.len).sum();
            let sum_d: f32 = oq.iter().map(|s| s.dur).sum();
            if sum_d <= 1.2
                && sum_l / 4.0 >= 38.0
                && sum_l / sum_d >= 780.0
                && oq.iter().all(|s| s.len / s.dur >= 300.0)
                && even(oq) >= 0.22
            {
                r.kind = Some(ShakeKind::Hard);
                return r;
            }
        }
        let pq: Vec<Stroke> = active
            .iter()
            .copied()
            .filter(|s| now_ms - s.t0 < 2600.0 && s.len <= 200.0 && s.dur >= 0.03)
            .collect();
        if pq.len() >= 3 && pq.len() == active.len().min(pq.len()) {
            let sum_l: f32 = pq.iter().map(|s| s.len).sum();
            let sum_d: f32 = pq.iter().map(|s| s.dur).sum();
            let avg_sp = sum_l / sum_d.max(0.004);
            let head2_l: f32 = pq[..2].iter().map(|s| s.len).sum();
            let head2_d: f32 = pq[..2].iter().map(|s| s.dur).sum();
            let head2_sp = head2_l / head2_d.max(0.004);
            let r3 = &pq[..3];
            let drift = (r3[0].mx - r3[2].mx).hypot(r3[0].my - r3[2].my);
            if (now_ms - pq[pq.len() - 1].t0) / 1000.0 >= 0.30
                && sum_d / pq.len() as f32 <= 0.42
                && avg_sp >= 35.0
                && avg_sp < 780.0
                && head2_sp < 950.0
                && even(r3) >= 0.22
                && drift < 1.3 * (sum_l / pq.len() as f32)
            {
                r.kind = Some(ShakeKind::Soft);
            }
        }
        r
    }
}

#[derive(Clone, Copy)]
struct GaitInfo {
    stride: f32,
    mid: [f32; 4],
    air: [f32; 72],
}

impl GaitInfo {
    fn build(clip: ClipId) -> Self {
        let stride = clip.stride_length();
        let mut lo = [1e9f32; 4];
        let mut hi = [-1e9f32; 4];
        let mut is_air = [false; 72];
        for i in 0..72 {
            let p = sample_clip(clip, i as f32 / 72.0, 0.0);
            let mut min_y = 1e9f32;
            for leg in 0..4 {
                let lp = p.leg(leg);
                min_y = min_y.min(lp.y);
                lo[leg] = lo[leg].min(lp.z);
                hi[leg] = hi[leg].max(lp.z);
            }
            is_air[i] = min_y > 0.4;
        }
        let mut mid = [0.0f32; 4];
        for leg in 0..4 {
            mid[leg] = (lo[leg] + hi[leg]) * 0.5;
        }
        let mut air = [-1.0f32; 72];
        for i in 0..72 {
            if !is_air[i] {
                continue;
            }
            let mut vq = 0;
            while vq < 72 && is_air[(i + 72 - vq - 1) % 72] {
                vq += 1;
            }
            let mut pq = 0;
            while pq < 72 && is_air[(i + pq + 1) % 72] {
                pq += 1;
            }
            air[i] = (vq as f32 + 0.5) / (vq + pq + 1) as f32;
        }
        Self { stride, mid, air }
    }

    fn air_at(&self, t: f32) -> f32 {
        let idx = ((frac(t) * 72.0).floor() as usize) % 72;
        self.air[idx]
    }
}

#[derive(Clone, Copy)]
struct FootState {
    x: f32,
    z: f32,
    y: f32,
    bx: f32,
    bz: f32,
    rx: f32,
    rz: f32,
    h: f32,
    curl: f32,
    down: bool,
    step_u: f32,
    step_dur: f32,
    step_x: f32,
    step_z: f32,
    step_h: f32,
    step_tx: Option<f32>,
    step_tz: Option<f32>,
    stepping: bool,
}

struct SwatState {
    side: MouseButton,
    t: f32,
    hit: bool,
    chained: bool,
    hx: f32,
    hz: f32,
    mv: Option<f32>,
}

struct MeowState {
    t: f32,
    clock: f32,
    loud: f32,
    to: f32,
}

struct Transition {
    dur: f32,
    t: f32,
    fresh: bool,
}

struct DashState {
    v: f32,
    max: f32,
}

struct GrabState {
    on: bool,
    g: f32,
    height: f32,
    dy: f32,
    off: f32,
    t: f32,
    x: f32,
    z: f32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FetchPhase {
    Idle,
    InterceptCatch,
    Chase,
    CatchHold,
    Return,
    DropWait,
    Pant,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct IconRect {
    pub left: f32,
    pub top: f32,
    pub right: f32,
    pub bottom: f32,
}

impl IconRect {
    pub fn width(self) -> f32 {
        (self.right - self.left).max(0.0)
    }

    pub fn height(self) -> f32 {
        (self.bottom - self.top).max(0.0)
    }

    pub fn center_x(self) -> f32 {
        0.5 * (self.left + self.right)
    }

    pub fn center_y(self) -> f32 {
        0.5 * (self.top + self.bottom)
    }

    pub fn top_perch_y(self) -> f32 {
        self.top + (self.height() * 0.14).clamp(10.0, 20.0)
    }

    pub fn paw_ledge_y(self) -> f32 {
        self.top + (self.height() * 0.28).clamp(18.0, 34.0)
    }

    fn matches(self, other: IconRect, tol: f32) -> bool {
        (self.center_x() - other.center_x()).hypot(self.center_y() - other.center_y()) <= tol
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IconTrick {
    Orbit,
    Hop,
    PawStretch,
}

#[derive(Debug, Clone, Copy)]
enum IconPhase {
    Approach {
        tx: f32,
        ty: f32,
        yaw: f32,
        elapsed: f32,
    },
    Orbit {
        dir: f32,
        angle: f32,
        traveled: f32,
        total_angle: f32,
        rx: f32,
        ry: f32,
    },
    HopUp {
        from_x: f32,
        from_y: f32,
        to_x: f32,
        to_y: f32,
    },
    Perch {
        elapsed: f32,
        hold_s: f32,
        tilted: bool,
    },
    HopDown {
        from_x: f32,
        from_y: f32,
        to_x: f32,
        to_y: f32,
        fast: bool,
    },
    PawStretch {
        yaw: f32,
    },
}

#[derive(Debug, Clone, Copy)]
struct IconActionState {
    icon: IconRect,
    trick: IconTrick,
    phase: IconPhase,
}

const ICON_COOLDOWN_MS: f64 = 3800.0;
const ICON_HOVER_TRIGGER_S: f32 = 1.0;
const ICON_HOVER_DIST_PX: f32 = 150.0;
const ICON_IDLE_RANGE_PX: f32 = 720.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ScreenBounds {
    pub left: f32,
    pub top: f32,
    pub right: f32,
    pub bottom: f32,
    pub clamp_left: bool,
    pub clamp_top: bool,
    pub clamp_right: bool,
    pub clamp_bottom: bool,
}

pub struct ControllerFrame {
    pub pose: PetPose,
    pub x: f32,
    pub y: f32,
    pub scale: f32,
    pub clip: ClipId,
    pub prev_clip: ClipId,
    pub hit: Option<(MouseButton, f32, f32)>,
    pub meow_fired: Option<f32>,
    pub grip: Option<(f32, f32, f32, bool)>,
    pub hotspot: (f32, f32),
    pub yaw: f32,
    pub mouth_ball: Option<(f32, f32, f32)>,
    pub ball_drop: Option<(f32, f32, f32, f32)>,
    pub belly_rub_active: bool,
    pub catch_fired: bool,
    pub pant_breath_fired: bool,
    pub scratch_tap_fired: bool,
}

/// Procedural ground-plane pet controller.
/// Maintains the grey pointer dot on the cat's exact ground plane (y = 0) at distance `REACH` in front of its paws.
pub struct PetController {
    scale: f32,
    sit_at: f32,
    rise_at: f32,
    gait_walk: GaitInfo,
    gait_run: GaitInfo,

    ptr_x: f32,
    ptr_y: f32,
    ptr_t: Option<f64>,
    ptr_seen: bool,
    ptr_hist: VecDeque<(f32, f32, f64)>,

    shake: ShakeDetector,
    shake_read: ShakeRead,
    shake_ready: bool,
    last_shake_t: f64,
    hard_cd_until: f64,
    soft_cd_until: f64,
    pending_shake: Option<ClipId>,
    did_shake_in_burst: bool,
    hold: f32,
    hold_x: f32,
    hold_z: f32,

    now_ms: f64,
    ox: f32,
    oz: f32,
    vel_x: f32,
    vel_z: f32,
    yaw: f32,
    yaw_v: f32,
    turn_dir: f32,
    target_yaw: f32,

    cx: f32,
    cz: f32,
    dash: Option<DashState>,
    back_l: f32,
    passing: bool,
    dodge_side: f32,
    turn_to: Option<(f32, f32)>,

    gait: ClipId, // Idle, Walk, Run
    idle_t: f32,
    gait_t: f32,
    walk_off_t: f32,
    run_on_t: f32,
    speed_sm: f32,
    gallop_y: f32,
    wake_hop: f32,
    still_s: f32,
    still_px: (f32, f32),
    still_deadzone: f32,

    clip: ClipId,
    clip_t: f32,
    clip_full: bool,
    pet: PetId,
    ball_play_mode: bool,
    dog_sploot_next: bool,
    dog_rng: u32,
    dog_next_idle_s: f32,
    dog_last_idle: Option<ClipId>,
    dog_active_tricks: u8,
    #[cfg(test)]
    forced_next_idle: Option<ClipId>,
    belly_rub: f32,
    belly_idle_s: f32,
    fetch_phase: FetchPhase,
    fetch_t: f32,
    fetch_count: u8,
    fetch_fatigue: f32,
    fetch_trip_dist_fatigue: f32,
    fetch_trip_leaped: bool,
    tired_sploot_direct: bool,
    lazy_until_ms: f64,
    ball_pos: (f32, f32, f32),
    ball_vel: (f32, f32),
    ball_vy: f32,
    ball_land: (f32, f32, f32),
    mouse_holding_ball: bool,
    ball_in_mouth: bool,
    intercept_min_d: f32,
    intercept_leaped: bool,
    pending_ball_drop: Option<(f32, f32, f32, f32)>,
    pending_catch_sfx: bool,
    pending_pant_sfx: bool,
    pending_scratch_tap: bool,
    pant_sfx_t: f32,
    scratch_sfx_t: f32,
    ear_scratch_sfx_t: f32,
    peekaboo_target: Option<(f32, f32)>,
    peekaboo_dodges: u8,
    peekaboo_t: f32,
    head_shake_t: f32,
    ear_bounce_y: f32,
    ear_bounce_v: f32,
    prev_head_y: f32,
    desktop_icons: Vec<IconRect>,
    icon_interact_enabled: bool,
    icon_action: Option<IconActionState>,
    last_icon_trick: Option<IconTrick>,
    icon_cooldown_until_ms: f64,
    work_area: (f32, f32, f32, f32),
    screen_bounds: Option<ScreenBounds>,
    #[cfg(test)]
    forced_next_icon_trick: Option<IconTrick>,
    purr_hx: f32,
    purr_hz: f32,
    purr_len: f32,
    purr_far: f32,
    roll_v: f32,
    roll_sum: f32,

    swat: Option<SwatState>,
    swat_q: VecDeque<MouseButton>,
    swat_after_dash: Option<VecDeque<MouseButton>>,
    grab: Option<GrabState>,
    meow: Option<MeowState>,
    pending_hit: Option<(MouseButton, f32, f32)>,
    pending_meow: Option<f32>,
    last_reported_clip: ClipId,

    roll_d: f32,
    roll_dir: f32,
    roll_rate: f32,
    roll_until_ms: f64,

    // Quintic transition buffers
    cur_ch: [f32; N_CHANNELS],
    prev_ch: [f32; N_CHANNELS],
    delta_ch: [f32; N_CHANNELS],
    vel_ch: [f32; N_CHANNELS],
    trans: Option<Transition>,
    last_dt: f32,
    fx_phase: f32,
    eye_phase: f32,

    // Spring inertia & look-at
    in_vx: f32,
    in_vz: f32,
    in_tx: f32,
    in_tz: f32,
    in_ax: f32,
    in_az: f32,
    tw_x: f32,
    tw_v: f32,
    lk_w: f32,
    lk_yaw: f32,
    lk_ex: f32,
    lk_ey: f32,

    feet: [Option<FootState>; 4],
}

impl PetController {
    pub fn new(start_x: f32, start_y: f32, scale: f32) -> Self {
        let sc = scale.max(0.2);
        let q = IDLE_HEADING;
        let ox = start_x / sc - REACH * q.sin();
        let oz = start_y / (sc * W_ELEV) - REACH * q.cos();
        let idle0 = sample_clip(ClipId::Idle, 0.0, 0.0).to_array();
        Self {
            scale: sc,
            sit_at: sit_transition_in_lie_down(),
            rise_at: rise_phase_in_wake(),
            gait_walk: GaitInfo::build(ClipId::Walk),
            gait_run: GaitInfo::build(ClipId::Run),
            ptr_x: start_x,
            ptr_y: start_y,
            ptr_t: None,
            ptr_seen: false,
            ptr_hist: VecDeque::with_capacity(64),
            shake: ShakeDetector::new(),
            shake_read: ShakeRead { kind: None, n: 0, x: 0.0, y: 0.0, len: 0.0 },
            shake_ready: true,
            last_shake_t: -1e9,
            hard_cd_until: -1e9,
            soft_cd_until: -1e9,
            pending_shake: None,
            did_shake_in_burst: false,
            hold: 0.0,
            hold_x: 0.0,
            hold_z: 0.0,
            now_ms: 0.0,
            ox,
            oz,
            vel_x: 0.0,
            vel_z: 0.0,
            yaw: q,
            yaw_v: 0.0,
            turn_dir: 0.0,
            target_yaw: q,
            cx: start_x / sc,
            cz: start_y / (sc * W_ELEV),
            dash: None,
            back_l: 0.0,
            passing: false,
            dodge_side: 0.0,
            turn_to: None,
            gait: ClipId::Idle,
            idle_t: 0.0,
            gait_t: 0.0,
            walk_off_t: 0.0,
            run_on_t: 0.0,
            speed_sm: 0.0,
            gallop_y: 0.0,
            wake_hop: 0.0,
            still_s: 0.0,
            still_px: (start_x, start_y),
            still_deadzone: 0.0,
            clip: ClipId::Idle,
            clip_t: 0.0,
            clip_full: false,
            pet: PetId::Schnauzer,
            ball_play_mode: false,
            dog_sploot_next: true,
            dog_rng: 0x51F1_5EED,
            dog_next_idle_s: 3.8,
            dog_last_idle: None,
            dog_active_tricks: 0,
            #[cfg(test)]
            forced_next_idle: None,
            belly_rub: 0.0,
            belly_idle_s: 0.0,
            fetch_phase: FetchPhase::Idle,
            fetch_t: 0.0,
            fetch_count: 0,
            fetch_fatigue: 0.0,
            fetch_trip_dist_fatigue: 0.0,
            fetch_trip_leaped: false,
            tired_sploot_direct: false,
            lazy_until_ms: -1e9,
            ball_pos: (start_x, start_y, 0.0),
            ball_vel: (0.0, 0.0),
            ball_vy: 0.0,
            ball_land: (start_x, start_y, 0.0),
            mouse_holding_ball: false,
            ball_in_mouth: false,
            intercept_min_d: 0.0,
            intercept_leaped: false,
            pending_ball_drop: None,
            pending_catch_sfx: false,
            pending_pant_sfx: false,
            pending_scratch_tap: false,
            pant_sfx_t: 0.0,
            scratch_sfx_t: 0.0,
            ear_scratch_sfx_t: 0.0,
            peekaboo_target: None,
            peekaboo_dodges: 0,
            peekaboo_t: 0.0,
            head_shake_t: 0.0,
            ear_bounce_y: 0.0,
            ear_bounce_v: 0.0,
            prev_head_y: 0.0,
            desktop_icons: Vec::new(),
            icon_interact_enabled: true,
            icon_action: None,
            last_icon_trick: None,
            icon_cooldown_until_ms: -1e9,
            work_area: (0.0, 0.0, 1920.0, 1040.0),
            screen_bounds: None,
            #[cfg(test)]
            forced_next_icon_trick: None,
            purr_hx: 0.0,
            purr_hz: 0.0,
            purr_len: 40.0,
            purr_far: 0.0,
            roll_v: 0.0,
            roll_sum: 0.0,
            swat: None,
            swat_q: VecDeque::new(),
            swat_after_dash: None,
            grab: None,
            meow: None,
            pending_hit: None,
            pending_meow: None,
            last_reported_clip: ClipId::Idle,
            roll_d: 0.0,
            roll_dir: 1.0,
            roll_rate: 0.0,
            roll_until_ms: -1e9,
            cur_ch: idle0,
            prev_ch: idle0,
            delta_ch: [0.0; N_CHANNELS],
            vel_ch: [0.0; N_CHANNELS],
            trans: None,
            last_dt: 1.0 / 60.0,
            fx_phase: 0.0,
            eye_phase: 0.0,
            in_vx: 0.0,
            in_vz: 0.0,
            in_tx: 0.0,
            in_tz: 0.0,
            in_ax: 0.0,
            in_az: 0.0,
            tw_x: 0.0,
            tw_v: 0.0,
            lk_w: 1.0,
            lk_yaw: 0.0,
            lk_ex: 0.0,
            lk_ey: 0.0,
            feet: [None; 4],
        }
    }

    fn next_dog_rand01(&mut self) -> f32 {
        let mut x = self.dog_rng;
        if x == 0 {
            x = 0x51F1_5EED;
        }
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.dog_rng = x;
        (x as f32) / (u32::MAX as f32)
    }

    fn schedule_next_dog_idle(&mut self) {
        let u = self.next_dog_rand01();
        self.dog_next_idle_s = mix(3.2, 7.8, u);
    }

    fn pick_next_dog_idle(&mut self) -> ClipId {
        #[cfg(test)]
        if let Some(c) = self.forced_next_idle.take() {
            self.dog_last_idle = Some(c);
            return c;
        }
        if self.now_ms < self.lazy_until_ms {
            let pick = if self.dog_sploot_next {
                self.dog_sploot_next = false;
                ClipId::Sploot
            } else {
                self.dog_sploot_next = true;
                ClipId::LieDown
            };
            self.dog_last_idle = Some(pick);
            self.dog_active_tricks = 0;
            return pick;
        }
        const POOL: &[(ClipId, f32)] = &[
            (ClipId::HeadTilt, 1.0),
            (ClipId::EarScratch, 1.0),
            (ClipId::DogStretch, 1.0),
            (ClipId::PlayBow, 1.0),
            (ClipId::ScratchBeg, 1.0),
            (ClipId::BellyUp, 0.9),
            (ClipId::Sploot, 0.8),
            (ClipId::LieDown, 0.8),
        ];
        let nap_boost = if self.dog_active_tricks >= 2 { 2.4 } else { 1.0 };
        let last_idle = self.dog_last_idle;
        let weight = |clip: ClipId, base: f32| -> f32 {
            if last_idle == Some(clip) {
                0.0
            } else if matches!(clip, ClipId::Sploot | ClipId::LieDown) {
                base * nap_boost
            } else {
                base
            }
        };
        let total: f32 = POOL.iter().map(|&(c, w)| weight(c, w)).sum();
        let mut r = self.next_dog_rand01() * total.max(1e-4);
        let mut pick = ClipId::HeadTilt;
        for &(c, w) in POOL {
            let ww = weight(c, w);
            if ww <= 0.0 {
                continue;
            }
            if r <= ww {
                pick = c;
                break;
            }
            r -= ww;
        }
        self.dog_last_idle = Some(pick);
        if matches!(pick, ClipId::Sploot | ClipId::LieDown) {
            self.dog_active_tricks = 0;
        } else {
            self.dog_active_tricks = self.dog_active_tricks.saturating_add(1);
        }
        pick
    }

    pub fn set_work_area(&mut self, wl: f32, wt: f32, ww: f32, wh: f32) {
        self.work_area = (wl, wt, ww.max(320.0), wh.max(240.0));
    }

    pub fn screen_pos(&self) -> (f32, f32) {
        (self.hq_x(self.ox), self.jq_y(self.oz))
    }

    pub fn set_screen_bounds(&mut self, bounds: ScreenBounds) {
        self.screen_bounds = Some(bounds);
        self.clamp_origin_in_screen();
    }

    fn clamp_screen_xy(&self, sx: f32, sy: f32) -> (f32, f32) {
        let Some(b) = self.screen_bounds else {
            return (sx, sy);
        };
        let pad_x = 40.0 * self.scale;
        let pad_top = 66.0 * self.scale;
        let pad_bottom = 26.0 * self.scale;
        let min_x = b.left + pad_x;
        let max_x = (b.right - pad_x).max(min_x);
        let min_y = b.top + pad_top;
        let max_y = (b.bottom - pad_bottom).max(min_y);
        let mut nx = sx;
        let mut ny = sy;
        if b.clamp_left && nx < min_x {
            nx = min_x;
        }
        if b.clamp_right && nx > max_x {
            nx = max_x;
        }
        if b.clamp_top && ny < min_y {
            ny = min_y;
        }
        if b.clamp_bottom && ny > max_y {
            ny = max_y;
        }
        (nx, ny)
    }

    fn clamp_origin_in_screen(&mut self) -> bool {
        if self.screen_bounds.is_none() {
            return false;
        }
        let sx = self.hq_x(self.ox);
        let sy = self.jq_y(self.oz);
        let (nx, ny) = self.clamp_screen_xy(sx, sy);
        if (nx - sx).abs() > 1e-3 || (ny - sy).abs() > 1e-3 {
            self.ox = self.pq(nx);
            self.oz = self.oq(ny);
            true
        } else {
            false
        }
    }

    pub fn set_icon_interact_enabled(&mut self, on: bool) {
        self.icon_interact_enabled = on;
        if !on {
            self.cancel_icon_action(true);
        }
    }

    pub fn set_desktop_icons(&mut self, icons: Vec<IconRect>) {
        if let Some(act) = self.icon_action {
            let still_visible = icons.iter().any(|ic| ic.matches(act.icon, 24.0));
            if !still_visible {
                self.cancel_icon_action(true);
            }
        }
        self.desktop_icons = icons;
    }

    fn clamp_in_work_area(&self, x: f32, y: f32, pad: f32) -> (f32, f32) {
        let (wl, wt, ww, wh) = self.work_area;
        let wr = wl + ww;
        let wb = wt + wh;
        (
            x.clamp(wl + pad, (wr - pad).max(wl + pad)),
            y.clamp(wt + pad, (wb - pad).max(wt + pad)),
        )
    }

    fn icon_entry_point(&self, icon: IconRect, trick: IconTrick) -> (f32, f32, f32) {
        let sc = self.scale;
        let (wl, wt, ww, _wh) = self.work_area;
        let wr = wl + ww;
        let dog_x = self.hq_x(self.ox);
        match trick {
            IconTrick::Orbit => {
                let rx = (icon.width() * 0.5 + 36.0 * sc).clamp(58.0 * sc, 130.0 * sc);
                let side = if dog_x >= icon.center_x() { 1.0 } else { -1.0 };
                let (tx, ty) = self.clamp_in_work_area(icon.center_x() + side * rx, icon.center_y(), 36.0);
                let yaw = (icon.center_x() - tx).atan2((icon.center_y() - ty) / W_ELEV);
                (tx, ty, yaw)
            }
            IconTrick::Hop => {
                let side = if icon.left < wl + 100.0 * sc { 1.0 } else { -1.0 };
                let (tx, ty) = self.clamp_in_work_area(
                    icon.center_x() + side * 38.0 * sc,
                    icon.bottom + 14.0 * sc,
                    28.0,
                );
                let perch_y = icon.top_perch_y().max(wt + 46.0 * sc);
                let yaw = (icon.center_x() - tx).atan2((perch_y - ty) / W_ELEV);
                (tx, ty, yaw)
            }
            IconTrick::PawStretch => {
                let use_right = if icon.left < wl + 145.0 * sc {
                    true
                } else if icon.right > wr - 145.0 * sc {
                    false
                } else {
                    dog_x >= icon.center_x()
                };
                let (raw_x, yaw) = if use_right {
                    (icon.right + 30.0 * sc, -75.0 * PI / 180.0)
                } else {
                    (icon.left - 30.0 * sc, 75.0 * PI / 180.0)
                };
                let (tx, ty) = self.clamp_in_work_area(raw_x, icon.paw_ledge_y() + 26.0 * sc, 28.0);
                (tx, ty, yaw)
            }
        }
    }

    fn pick_next_icon_trick(&mut self, icon: IconRect) -> IconTrick {
        #[cfg(test)]
        if let Some(t) = self.forced_next_icon_trick.take() {
            self.last_icon_trick = Some(t);
            return t;
        }
        let (_, wt, _, _) = self.work_area;
        let can_hop = icon.top >= wt + 42.0;
        let candidates: &[IconTrick] = if can_hop {
            &[IconTrick::Orbit, IconTrick::Hop, IconTrick::PawStretch]
        } else {
            &[IconTrick::Orbit, IconTrick::PawStretch]
        };
        let filtered: Vec<IconTrick> = candidates
            .iter()
            .copied()
            .filter(|&c| self.last_icon_trick != Some(c))
            .collect();
        let pool = if filtered.is_empty() { candidates } else { &filtered };
        let idx = (self.next_dog_rand01() * pool.len() as f32) as usize;
        let pick = pool[idx.min(pool.len() - 1)];
        self.last_icon_trick = Some(pick);
        pick
    }

    fn start_icon_action(&mut self, icon: IconRect, trick: IconTrick) {
        let (tx, ty, yaw) = self.icon_entry_point(icon, trick);
        self.dash = None;
        self.turn_to = None;
        self.peekaboo_target = None;
        self.swat = None;
        self.swat_q.clear();
        self.still_s = 0.0;
        self.icon_action = Some(IconActionState {
            icon,
            trick,
            phase: IconPhase::Approach {
                tx,
                ty,
                yaw,
                elapsed: 0.0,
            },
        });
        if !matches!(self.clip, ClipId::Idle) {
            self.switch_clip(ClipId::Idle, 0.16, 0.0);
        }
        self.gait = ClipId::Idle;
        self.idle_t = 0.0;
    }

    fn cancel_icon_action(&mut self, fast_hop_down: bool) {
        let Some(act) = self.icon_action else {
            return;
        };
        match act.phase {
            IconPhase::HopUp { from_x, from_y, .. } => {
                self.icon_action = Some(IconActionState {
                    icon: act.icon,
                    trick: act.trick,
                    phase: IconPhase::HopDown {
                        from_x: self.hq_x(self.ox),
                        from_y: self.jq_y(self.oz),
                        to_x: from_x,
                        to_y: from_y,
                        fast: fast_hop_down,
                    },
                });
                self.switch_clip(ClipId::IconLeap, 0.12, 0.0);
                self.clip_t = 0.24;
            }
            IconPhase::Perch { .. } => {
                let (to_x, to_y, _) = self.icon_entry_point(act.icon, IconTrick::Hop);
                self.icon_action = Some(IconActionState {
                    icon: act.icon,
                    trick: act.trick,
                    phase: IconPhase::HopDown {
                        from_x: self.hq_x(self.ox),
                        from_y: self.jq_y(self.oz),
                        to_x,
                        to_y,
                        fast: fast_hop_down,
                    },
                });
                self.switch_clip(ClipId::IconLeap, 0.12, 0.0);
                self.clip_t = 0.0;
            }
            IconPhase::HopDown { .. } => {
                // Let the current landing arc complete smoothly.
            }
            _ => {
                self.icon_action = None;
                self.icon_cooldown_until_ms = self.now_ms + 3500.0;
                if matches!(self.clip, ClipId::IconLeap | ClipId::IconPawStretch) {
                    self.switch_clip(ClipId::Idle, 0.16, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                }
            }
        }
    }

    pub fn set_pet(&mut self, pet: PetId) {
        self.icon_action = None;
        self.pet = pet;
        self.tired_sploot_direct = false;
        self.fetch_fatigue = 0.0;
        self.fetch_trip_dist_fatigue = 0.0;
        self.fetch_trip_leaped = false;
        if pet.is_dog() {
            self.dog_sploot_next = true;
            self.dog_last_idle = None;
            self.dog_active_tricks = 0;
            self.schedule_next_dog_idle();
        } else {
            self.ball_play_mode = false;
            self.fetch_phase = FetchPhase::Idle;
            self.fetch_t = 0.0;
            self.fetch_count = 0;
            self.lazy_until_ms = -1e9;
            self.mouse_holding_ball = false;
            self.ball_in_mouth = false;
            self.pending_ball_drop = None;
            self.pending_catch_sfx = false;
            self.pending_pant_sfx = false;
            self.pending_scratch_tap = false;
            self.belly_rub = 0.0;
            self.belly_idle_s = 0.0;
            self.peekaboo_target = None;
            self.peekaboo_dodges = 0;
            self.peekaboo_t = 0.0;
            match self.clip {
                ClipId::Sploot => self.switch_clip(ClipId::Sleep, 0.2, 0.0),
                ClipId::BellyUp
                | ClipId::ScratchBeg
                | ClipId::Pant
                | ClipId::EarScratch
                | ClipId::HeadTilt
                | ClipId::DogStretch
                | ClipId::PlayBow => {
                    self.switch_clip(ClipId::Idle, 0.2, 0.0);
                    self.gait = ClipId::Idle;
                }
                _ => {}
            }
        }
    }

    pub fn set_ball_play_mode(&mut self, on: bool) {
        if on && !self.pet.is_dog() {
            self.ball_play_mode = false;
            return;
        }
        self.ball_play_mode = on;
        if on {
            self.icon_action = None;
            self.dash = None;
            self.swat = None;
            self.swat_q.clear();
            self.swat_after_dash = None;
            self.turn_to = None;
            self.lazy_until_ms = -1e9;
            self.fetch_count = 0;
            self.fetch_fatigue = 0.0;
            self.fetch_trip_dist_fatigue = 0.0;
            self.fetch_trip_leaped = false;
            self.fetch_phase = FetchPhase::Idle;
            self.fetch_t = 0.0;
            self.still_s = 0.0;
            self.still_px = (self.ptr_x, self.ptr_y);
            if matches!(
                self.clip,
                ClipId::Sleep
                    | ClipId::LieDown
                    | ClipId::Sploot
                    | ClipId::Wake
                    | ClipId::EarScratch
                    | ClipId::HeadTilt
                    | ClipId::DogStretch
                    | ClipId::PlayBow
            ) {
                self.peekaboo_target = None;
                self.switch_clip(ClipId::Idle, 0.16, 0.0);
                self.gait = ClipId::Idle;
                self.idle_t = 0.0;
            }
        } else {
            self.fetch_phase = FetchPhase::Idle;
            self.ball_in_mouth = false;
            self.mouse_holding_ball = false;
        }
    }

    pub fn set_mouse_holding_ball(&mut self, holding: bool) {
        self.mouse_holding_ball = holding;
        if holding && self.pet.is_dog() && self.now_ms >= self.lazy_until_ms && self.fetch_phase == FetchPhase::Idle {
            self.still_s = 0.0;
            if matches!(
                self.clip,
                ClipId::Sit
                    | ClipId::Sleep
                    | ClipId::Sploot
                    | ClipId::ScratchBeg
                    | ClipId::BellyUp
                    | ClipId::LieDown
                    | ClipId::EarScratch
                    | ClipId::HeadTilt
                    | ClipId::DogStretch
                    | ClipId::PlayBow
            ) {
                self.belly_rub = 0.0;
                self.peekaboo_target = None;
                self.switch_clip(ClipId::Idle, 0.14, 0.0);
                self.gait = ClipId::Idle;
                self.idle_t = 0.0;
            }
        }
    }

    pub fn update_ball_state(&mut self, x: f32, depth_y: f32, lift_y: f32, vx: f32, vz: f32) {
        self.ball_pos = (x, depth_y, lift_y);
        self.ball_vel = (vx, vz);
    }

    pub fn update_ball_landing(&mut self, land_x: f32, land_depth_y: f32, t_air: f32, vy: f32) {
        self.ball_land = (land_x, land_depth_y, t_air);
        self.ball_vy = vy;
    }

    pub fn is_ball_in_mouth(&self) -> bool {
        self.ball_in_mouth
    }

    pub fn on_ball_thrown(&mut self, bx: f32, b_depth_y: f32, bvx: f32, bvz: f32) {
        if !self.pet.is_dog() || self.clip == ClipId::SpinFall {
            return;
        }
        self.ball_pos.0 = bx;
        self.ball_pos.1 = b_depth_y;
        self.ball_vel = (bvx, bvz);
        let dog_x = self.hq_x(self.ox);
        let dog_y = self.jq_y(self.oz);
        if self.now_ms < self.lazy_until_ms || self.fetch_phase == FetchPhase::Pant {
            self.still_s = 0.0;
            self.still_px = (self.ptr_x, self.ptr_y);
            if self.clip != ClipId::Sploot {
                self.turn_to = Some(((bx - dog_x).atan2((b_depth_y - dog_y) / W_ELEV), 140.0 / REACH));
            }
            return;
        }
        self.ball_in_mouth = false;
        self.fetch_trip_dist_fatigue = 0.0;
        self.fetch_trip_leaped = false;
        self.belly_rub = 0.0;
        self.peekaboo_target = None;
        self.still_s = 0.0;
        self.still_px = (self.ptr_x, self.ptr_y);
        self.still_deadzone = 0.0;
        self.dash = None;
        self.intercept_leaped = false;
        if self.clip != ClipId::Idle {
            self.switch_clip(ClipId::Idle, 0.14, 0.0);
            self.gait = ClipId::Idle;
            self.idle_t = 0.0;
        }
        let dx = dog_x - bx;
        let dz = (dog_y - b_depth_y) / W_ELEV;
        let dist = dx.hypot(dz);
        let sp = bvx.hypot(bvz);
        let align = if sp > 1.0 && dist > 1.0 {
            (bvx * dx + bvz * dz) / (sp * dist)
        } else {
            0.0
        };
        let airborne = self.ball_pos.2 > 6.0 || self.ball_vy > 120.0;
        if dist < 440.0 * self.scale && sp > 55.0 && sp < 620.0 && align > 0.36 && airborne {
            self.fetch_phase = FetchPhase::InterceptCatch;
            self.fetch_t = 0.0;
            self.intercept_min_d = dist;
            self.turn_to = Some(((bx - dog_x).atan2((b_depth_y - dog_y) / W_ELEV), 620.0 / REACH));
        } else {
            self.fetch_phase = FetchPhase::Chase;
            self.fetch_t = 0.0;
            self.turn_to = None;
        }
    }

    /// Physical zero-teleport running helper used exclusively for Fetch Chase & Return.
    fn step_fetch_run(&mut self, t: f32, target_x: f32, target_z: f32, max_speed: f32, stop_dist: f32) {
        let dx = target_x - self.ox;
        let dz = target_z - self.oz;
        let dist = dx.hypot(dz);
        if dist < 1e-4 {
            self.vel_x *= (-t / 0.06).exp();
            self.vel_z *= (-t / 0.06).exp();
            self.yaw_v *= (-t / 0.05).exp();
            return;
        }
        let want_yaw = dx.atan2(dz);
        let qa = wrap_angle(want_yaw - self.yaw);
        self.yaw = wrap_angle(self.yaw + qa.clamp(-12.0 * t, 12.0 * t));
        self.target_yaw = self.yaw;
        self.yaw_v = (qa / t.max(0.01)).clamp(-TURN_MAX, TURN_MAX);

        let align = (dx * self.yaw.sin() + dz * self.yaw.cos()) / dist;
        let facing_scale = 0.35 + 0.65 * align.max(0.0);
        let desired_sp = if dist > stop_dist {
            ((dist - stop_dist) * 6.0).clamp(0.0, max_speed) * facing_scale
        } else {
            0.0
        };
        let tvx = dx / dist * desired_sp;
        let tvz = dz / dist * desired_sp;
        let k = 1.0 - (-t / 0.08).exp();
        self.vel_x += (tvx - self.vel_x) * k;
        self.vel_z += (tvz - self.vel_z) * k;
        let sp = self.vel_x.hypot(self.vel_z);
        if sp > max_speed {
            let s = max_speed / sp;
            self.vel_x *= s;
            self.vel_z *= s;
        }
        let (rx0, rz0) = (self.ox, self.oz);
        self.ox += self.vel_x * t;
        self.oz += self.vel_z * t;
        if self.clamp_origin_in_screen() {
            self.vel_x = (self.ox - rx0) / t;
            self.vel_z = (self.oz - rz0) / t;
        }
        let step_px = (self.vel_x * t).hypot(self.vel_z * t * W_ELEV);
        self.fetch_trip_dist_fatigue =
            (self.fetch_trip_dist_fatigue + step_px * FETCH_DIST_FATIGUE_PER_PX)
                .min(FETCH_MAX_TRIP_DIST_FATIGUE);
        self.dash = None;
    }

    #[inline]
    fn pq(&self, sx: f32) -> f32 {
        sx / self.scale
    }

    #[inline]
    fn oq(&self, sy: f32) -> f32 {
        sy / (self.scale * W_ELEV)
    }

    #[inline]
    fn hq_x(&self, wx: f32) -> f32 {
        wx * self.scale
    }

    #[inline]
    fn jq_y(&self, wz: f32) -> f32 {
        wz * self.scale * W_ELEV
    }

    #[inline]
    pub fn ground_distance(&self) -> f32 {
        (self.pq(self.ptr_x) - self.ox).hypot(self.oq(self.ptr_y) - self.oz)
    }

    pub fn set_scale(&mut self, new_scale: f32) {
        if !(new_scale > 0.0) || (new_scale - self.scale).abs() < 1e-4 {
            return;
        }
        let qx = self.pq(self.ptr_x);
        let qz = self.oq(self.ptr_y);
        self.scale = new_scale;
        let dx = self.pq(self.ptr_x) - qx;
        let dz = self.oq(self.ptr_y) - qz;
        self.ox += dx;
        self.oz += dz;
        self.cx += dx;
        self.cz += dz;
        self.hold_x += dx;
        self.hold_z += dz;
        self.purr_hx += dx;
        self.purr_hz += dz;
        if let Some(ref mut g) = self.grab {
            g.x += dx;
            g.z += dz;
        }
        if let Some(ref mut s) = self.swat {
            s.hx += dx;
            s.hz += dz;
        }
        for f in self.feet.iter_mut().flatten() {
            f.x += dx;
            f.z += dz;
            f.step_x += dx;
            f.step_z += dz;
            if let Some(tx) = f.step_tx {
                f.step_tx = Some(tx + dx);
            }
            if let Some(tz) = f.step_tz {
                f.step_tz = Some(tz + dz);
            }
        }
        self.clamp_origin_in_screen();
    }

    fn set_trans(&mut self, dur: f32) {
        self.trans = Some(Transition { dur, t: 0.0, fresh: true });
    }

    fn switch_clip(&mut self, next: ClipId, dur: f32, start_t: f32) {
        if matches!(self.clip, ClipId::SpinFall | ClipId::Purr360 | ClipId::LieDown) {
            let p = self.cur_ch[ROOT_YAW_CH];
            self.yaw = wrap_angle(self.yaw + p);
            self.target_yaw = wrap_angle(self.target_yaw + p);
            self.prev_ch[ROOT_YAW_CH] -= p;
            self.cur_ch[ROOT_YAW_CH] = 0.0;
            self.yaw_v = 0.0;
        }
        self.clip = next;
        self.clip_t = start_t;
        self.clip_full = false;
        self.set_trans(dur);
    }

    fn start_dash(&mut self) {
        let d = (self.pq(self.ptr_x) - self.ox).hypot(self.oq(self.ptr_y) - self.oz) - REACH;
        self.dash = Some(DashState { v: 0.0, max: (d / DASH).clamp(500.0, 9000.0) });
    }

    fn wake(&mut self, fast: bool) {
        match self.clip {
            ClipId::Sit | ClipId::Loading | ClipId::Roll => {
                self.switch_clip(ClipId::Idle, 0.17, 0.0);
                self.gait = ClipId::Idle;
                self.idle_t = 0.0;
            }
            ClipId::LieDown if self.clip_t < self.sit_at + 0.12 => {
                self.switch_clip(ClipId::Idle, 0.17, 0.0);
                self.gait = ClipId::Idle;
                self.idle_t = 0.0;
            }
            ClipId::Purr360 => {
                self.switch_clip(ClipId::Idle, 0.14, 0.0);
                self.gait = ClipId::Idle;
                self.idle_t = 0.0;
            }
            ClipId::LieDown | ClipId::Sleep | ClipId::Sploot => {
                let d = if matches!(self.clip, ClipId::Sleep | ClipId::Sploot) { 0.05 } else { 0.12 };
                self.switch_clip(ClipId::Wake, d, 0.0);
                self.clip_full = !fast;
                if fast {
                    self.wake_hop = 1.0;
                }
            }
            ClipId::Wake if fast && self.clip_full => {
                if self.clip_t > self.rise_at {
                    self.switch_clip(ClipId::Idle, 0.16, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                } else {
                    self.clip_full = false;
                }
            }
            _ => {}
        }
    }

    fn queue_swat(&mut self, btn: MouseButton) {
        if self.clip == ClipId::Purr360 {
            self.switch_clip(ClipId::Idle, 0.12, 0.0);
        }
        if matches!(
            self.clip,
            ClipId::Sit
                | ClipId::LieDown
                | ClipId::Sleep
                | ClipId::Sploot
                | ClipId::Wake
                | ClipId::Loading
                | ClipId::Roll
                | ClipId::ScratchBeg
                | ClipId::BellyUp
                | ClipId::Pant
                | ClipId::EarScratch
                | ClipId::HeadTilt
                | ClipId::DogStretch
                | ClipId::PlayBow
        ) {
            self.belly_rub = 0.0;
            self.peekaboo_target = None;
            self.switch_clip(ClipId::Idle, 0.13, 0.0);
            self.idle_t = 0.0;
            self.gait = ClipId::Idle;
        }
        if self.swat.is_none() {
            self.swat = Some(SwatState { side: btn, t: 0.0, hit: false, chained: false, hx: 0.0, hz: 0.0, mv: None });
            self.swat_q.clear();
        } else if self.swat_q.len() < 3 {
            self.swat_q.push_back(btn);
        } else {
            self.swat_q[2] = btn;
        }
    }

    pub fn grab(&mut self, height: f32, dy: f32) -> bool {
        if self.clip == ClipId::SpinFall {
            return false;
        }
        self.turn_to = None;
        self.swat = None;
        self.swat_q.clear();
        self.swat_after_dash = None;
        self.still_deadzone = 0.0;
        if self.clip != ClipId::Idle {
            self.switch_clip(ClipId::Idle, 0.16, 0.0);
            self.idle_t = 0.0;
            self.gait = ClipId::Idle;
        }
        let (prev_g, prev_off, prev_t) = match self.grab {
            Some(ref q) => (q.g, q.off, q.t),
            None => (0.0, 0.0, 0.0),
        };
        self.grab = Some(GrabState {
            on: true,
            g: prev_g,
            height,
            dy,
            off: prev_off,
            t: prev_t,
            x: 0.0,
            z: 0.0,
        });
        true
    }

    pub fn drop_grab(&mut self) {
        if let Some(ref mut g) = self.grab {
            g.on = false;
        }
    }

    pub fn trigger_meow(&mut self, loud: f32) {
        if self.clip == ClipId::SpinFall {
            return;
        }
        let loud = loud.clamp(0.0, 1.0);
        self.still_s = 0.0;
        self.still_deadzone = 0.0;
        self.still_px = (self.ptr_x, self.ptr_y);
        self.pending_meow = Some(loud);
        if matches!(self.clip, ClipId::LieDown | ClipId::Sleep | ClipId::Sploot | ClipId::Wake) {
            self.switch_clip(ClipId::Idle, 0.16, 0.0);
            self.idle_t = 0.0;
            self.gait = ClipId::Idle;
        }
        if let Some(ref mut m) = self.meow {
            m.to = loud;
            if m.t > MEOW_DOWN {
                let target = meow_at(m.t);
                let (mut lo, mut hi) = (0.05f32, MEOW_UP);
                for _ in 0..12 {
                    let mid = (lo + hi) * 0.5;
                    if meow_at(mid) < target { lo = mid; } else { hi = mid; }
                }
                m.t = lo;
            } else if m.t > MEOW_UP {
                m.t = MEOW_UP;
            }
        } else {
            self.meow = Some(MeowState { t: 0.0, clock: 0.0, loud, to: loud });
        }
    }

    pub fn handle_event(&mut self, ev: MouseEvent) {
        let now = self.now_ms;
        match ev {
            MouseEvent::Move(x, y) => self.pointer_move(x as f32, y as f32, now),
            MouseEvent::Down(btn) => {
                self.still_s = 0.0;
                self.still_px = (self.ptr_x, self.ptr_y);
                self.still_deadzone = 0.0;
                self.turn_to = None;
                if self.clip == ClipId::SpinFall {
                    return;
                }
                if let Some(ref mut q) = self.swat_after_dash {
                    q.push_back(btn);
                    if q.len() > 3 {
                        q.pop_front();
                    }
                    return;
                }
                if self.dash.is_some() {
                    self.wake(true);
                    let mut q = VecDeque::new();
                    q.push_back(btn);
                    self.swat_after_dash = Some(q);
                    return;
                }
                self.queue_swat(btn);
            }
            MouseEvent::Wheel(delta) if delta != 0 => {
                let p = (delta as f32).clamp(-600.0, 600.0);
                self.roll_d += p;
                self.roll_dir = p.signum();
                self.roll_until_ms = self.roll_until_ms.max(now + 160.0);
            }
            MouseEvent::Wheel(_) | MouseEvent::Up(_) => {}
            MouseEvent::Meow(loud) => self.trigger_meow(loud),
        }
    }

    pub fn pointer_move(&mut self, x: f32, y: f32, mut t: f64) {
        if !x.is_finite() || !y.is_finite() {
            return;
        }
        let dist = (x - self.ptr_x).hypot(y - self.ptr_y);
        let dt_ms = self.ptr_t.map(|pt| t - pt).unwrap_or(1e9);
        if dt_ms < 0.0 {
            if let Some(pt) = self.ptr_t {
                t = pt;
            }
        }
        let jumped = dist > JUMP_PX && (dt_ms > 70.0 || !self.ptr_seen);
        self.ptr_x = x;
        self.ptr_y = y;
        self.ptr_t = Some(t);
        self.ptr_seen = true;
        self.dog_rng ^= x.to_bits().wrapping_mul(0x9E37_79B9) ^ y.to_bits();
        if jumped {
            if !(self.pet.is_dog() && (self.ball_play_mode || self.mouse_holding_ball)) {
                self.start_dash();
            }
            self.shake.reset();
            self.ptr_hist.clear();
        }
        self.ptr_hist.push_back((x, y, t));
        while self.ptr_hist.len() > 400 {
            self.ptr_hist.pop_front();
        }
        if !jumped {
            let mut fired_shake = false;
            if self.shake.add(x, y, t) {
                let sr = self.shake.read(t);
                self.shake_read = sr;
                if sr.n >= 2 {
                    self.last_shake_t = t;
                }
                if let Some(kind) = sr.kind {
                    let blocked = self.clip == ClipId::SpinFall
                        || !self.shake_ready
                        || t < self.hard_cd_until
                        || (kind == ShakeKind::Soft
                            && (self.did_shake_in_burst
                                || t < self.soft_cd_until
                                || self.clip == ClipId::Purr360
                                || self.clip == ClipId::BellyUp));
                    if !blocked {
                        self.pending_shake = Some(if kind == ShakeKind::Hard { ClipId::SpinFall } else { ClipId::Purr360 });
                        self.shake_ready = false;
                        fired_shake = true;
                    }
                }
            }
            if !fired_shake && !self.ball_play_mode && !self.mouse_holding_ball && self.shake_ready && t >= self.hard_cd_until && self.clip != ClipId::SpinFall {
                if let Some(circle_clip) = self.detect_circle_spin(t) {
                    let blocked = circle_clip == ClipId::Purr360
                        && (self.did_shake_in_burst
                            || t < self.soft_cd_until
                            || self.clip == ClipId::Purr360
                            || self.clip == ClipId::BellyUp);
                    if !blocked {
                        self.pending_shake = Some(circle_clip);
                        self.shake_ready = false;
                        self.ptr_hist.clear();
                    }
                }
            }
        }
    }

    pub fn now_ms(&self) -> f64 {
        self.now_ms
    }

    fn detect_circle_spin(&self, now_ms: f64) -> Option<ClipId> {
        let mut pts: Vec<(f32, f32, f64)> = Vec::new();
        for &(px, py, pt) in self.ptr_hist.iter().rev() {
            if now_ms - pt > 1100.0 {
                break;
            }
            pts.push((px, py, pt));
        }
        if pts.len() < 10 {
            return None;
        }
        pts.reverse();
        let (mut sx, mut sy) = (0.0f32, 0.0f32);
        let (mut min_x, mut max_x) = (f32::INFINITY, f32::NEG_INFINITY);
        let (mut min_y, mut max_y) = (f32::INFINITY, f32::NEG_INFINITY);
        for &(px, py, _) in &pts {
            sx += px;
            sy += py;
            min_x = min_x.min(px);
            max_x = max_x.max(px);
            min_y = min_y.min(py);
            max_y = max_y.max(py);
        }
        if max_x - min_x < 22.0 || max_y - min_y < 22.0 {
            return None;
        }
        let inv_n = 1.0 / pts.len() as f32;
        let cx = sx * inv_n;
        let cy = sy * inv_n;
        let avg_r = pts.iter().map(|&(px, py, _)| (px - cx).hypot(py - cy)).sum::<f32>() * inv_n;
        if !(16.0..=240.0).contains(&avg_r) {
            return None;
        }
        let mut path_len = 0.0f32;
        let mut ang_sum = 0.0f32;
        let mut prev = pts[0];
        let min_r = 0.25 * avg_r;
        for &cur in &pts[1..] {
            let step = (cur.0 - prev.0).hypot(cur.1 - prev.1);
            if step < 3.0 {
                continue;
            }
            path_len += step;
            let v0x = prev.0 - cx;
            let v0y = prev.1 - cy;
            let v1x = cur.0 - cx;
            let v1y = cur.1 - cy;
            if v0x.hypot(v0y) >= min_r && v1x.hypot(v1y) >= min_r {
                let cross = v0x * v1y - v0y * v1x;
                let dot = v0x * v1x + v0y * v1y;
                ang_sum += cross.atan2(dot);
            }
            prev = cur;
        }
        let turns = ang_sum.abs() / TAU;
        let dur_s = ((pts.last().unwrap().2 - pts[0].2) / 1000.0).max(0.05) as f32;
        let avg_speed = path_len / dur_s;
        if path_len < 1.8 * PI * avg_r {
            return None;
        }
        if turns >= 1.55 && avg_speed >= 820.0 && dur_s <= 1.15 {
            Some(ClipId::SpinFall)
        } else if turns >= 1.05 && dur_s <= 1.25 {
            Some(ClipId::Purr360)
        } else {
            None
        }
    }

    pub fn sync_cursor_pos(&mut self, x: f32, y: f32) {
        if (x - self.ptr_x).hypot(y - self.ptr_y) > 1.0 {
            self.pointer_move(x, y, self.now_ms);
        }
    }

    fn pointer_vel(&self) -> (f32, f32) {
        if self.ptr_hist.len() < 2 {
            return (0.0, 0.0);
        }
        let end_t = self.now_ms.max(self.ptr_hist.back().unwrap().2);
        let target_t = end_t - 50.0;
        let mut p = self.ptr_hist.len() - 1;
        while p > 0 && self.ptr_hist[p].2 > target_t {
            p -= 1;
        }
        let mut j = self.ptr_hist[p];
        if j.2 < target_t && p + 1 < self.ptr_hist.len() {
            let d = self.ptr_hist[p + 1];
            let u = ((target_t - j.2) / (d.2 - j.2).max(1.0)).clamp(0.0, 1.0) as f32;
            j = if d.2 - j.2 > 120.0 {
                d
            } else {
                (mix(j.0, d.0, u), mix(j.1, d.1, u), target_t)
            };
        }
        let last = self.ptr_hist.back().unwrap();
        ((last.0 - j.0) / 0.05, (last.1 - j.1) / 0.05)
    }

    fn comfy_idle_yaw(&self) -> f32 {
        let t = wrap_angle(self.yaw);
        let qx = self.pq(self.ptr_x);
        let qz = self.oq(self.ptr_y);
        let is_clear = |u: f32| -> bool {
            if self.screen_bounds.is_none() {
                return true;
            }
            let cx = self.hq_x(qx - REACH * u.sin());
            let cy = self.jq_y(qz - REACH * u.cos());
            let (nx, ny) = self.clamp_screen_xy(cx, cy);
            (nx - cx).abs() <= 0.5 && (ny - cy).abs() <= 0.5
        };

        // Fast path: already in canonical upper-right-of-cursor pose and unobstructed.
        if t > -1.35 && t < -0.5 && is_clear(t) {
            return t;
        }

        // Tier 1: canonical right-of-cursor range fits (open desktop & left edge).
        let canonical_fits = (-20..=20).any(|d| {
            let u = d as f32 * PI / 20.0;
            u >= -1.35 && u <= -0.5 && is_clear(u)
        });
        if canonical_fits {
            let mut best_y = t;
            let mut best_cost = 1e9f32;
            for d in -20..=20 {
                let u = d as f32 * PI / 20.0;
                if !is_clear(u) {
                    continue;
                }
                let cost = wrap_angle(u - t).abs() + 3.0 * wrap_angle(u - u.clamp(-1.1, -0.75)).abs();
                if cost < best_cost {
                    best_cost = cost;
                    best_y = u;
                }
            }
            return best_y;
        }

        // Tier 2: canonical right-of-cursor is blocked (e.g., right edge or near top/bottom).
        // Keep current front-ish clear angle to avoid fidgeting.
        if t > 0.45 && t < 1.65 && is_clear(t) {
            return t;
        }
        let mut best_y = None;
        let mut best_cost = 1e9f32;
        for d in -20..=20 {
            let u = d as f32 * PI / 20.0;
            if !is_clear(u) {
                continue;
            }
            let cost = wrap_angle(u - t).abs() + 3.0 * wrap_angle(u - u.clamp(0.75, 1.35)).abs();
            if cost < best_cost {
                best_cost = cost;
                best_y = Some(u);
            }
        }
        // Tier 3: no REACH spot around cursor fits (flush top/bottom/corner) -> stay facing cursor.
        best_y.unwrap_or(t)
    }

    /// Ground-plane follow + backward/sidestep avoidance.
    fn step_ground(&mut self, t: f32, qx: f32, qz: f32, mx: f32, mz: f32) {
        let mut px = qx - self.ox;
        let mut pz = qz - self.oz;
        let mut u = px.hypot(pz).max(1e-6);
        let dm = mx.hypot(mz * JQ);
        if !self.passing && self.back_l > 7.0 && dm > 110.0 && self.hold <= 0.0 && self.turn_to.is_none() {
            self.passing = true;
        }
        if self.passing && (dm < 70.0 || self.hold > 0.0 || px * mx + pz * mz > 0.3 * REACH * mx.hypot(mz)) {
            self.passing = false;
        }
        let lead = mix(LEAD_0, LEAD_1, ss(150.0, 420.0, dm)) * (1.0 - self.hold);
        let mut kx = mx * lead;
        let mut kz = mz * lead;
        let kl = kx.hypot(kz);
        let o_lim = 1.6 * REACH;
        if kl > o_lim {
            kx *= o_lim / kl;
            kz *= o_lim / kl;
        }
        let oax = px + kx;
        let oaz = pz + kz;
        if let Some((to, w)) = self.turn_to {
            self.target_yaw = wrap_angle(self.target_yaw + wrap_angle(to - self.target_yaw).clamp(-w * t, w * t));
        } else if self.passing {
            self.target_yaw = mx.atan2(mz);
        } else if self.hold < 0.3 && oax.hypot(oaz) > mix(0.45, 0.2, ss(150.0, 420.0, dm)) * REACH {
            self.target_yaw = oax.atan2(oaz);
        }

        let mut qa = wrap_angle(self.target_yaw - self.yaw);
        if qa.abs() > 2.6 && self.turn_dir == 0.0 {
            self.turn_dir = if self.yaw.sin() > 0.0 { -1.0 } else { 1.0 };
        }
        if qa.abs() > 2.4 && self.turn_dir != 0.0 && qa.signum() != self.turn_dir {
            qa += TAU * self.turn_dir;
        } else {
            self.turn_dir = if qa.abs() > 0.6 { qa.signum() } else { 0.0 };
        }
        let acc = TURN * TURN * qa - 2.0 * TURN * self.yaw_v;
        self.yaw_v = (self.yaw_v + acc * t).clamp(-TURN_MAX, TURN_MAX);
        self.yaw = wrap_angle(self.yaw + self.yaw_v * t);

        let rx0 = self.ox;
        let rz0 = self.oz;
        if self.turn_to.is_some() {
            let (sq, cq) = self.yaw.sin_cos();
            let dx = qx - REACH * sq - self.ox;
            let dz = qz - REACH * cq - self.oz;
            let wa = (700.0 * t / dx.hypot(dz).max(1.0)).min(1.0);
            self.ox += dx * wa;
            self.oz += dz * wa;
        } else if u > REACH {
            let d = u - REACH;
            let ba = if let Some(ref mut dash) = self.dash {
                dash.max = dash.max.max(d / 0.35);
                dash.v = (dash.v + dash.max / 0.07 * t).min(dash.max).min(d / 0.055 + 40.0);
                let rem = (d - dash.v * t).max(0.0);
                if rem < 5.0 {
                    self.dash = None;
                }
                rem
            } else {
                (d * (-t / TOW).exp()).min(TOW_MAX)
            };
            self.ox += px / u * (d - ba);
            self.oz += pz / u * (d - ba);
        } else {
            self.dash = None;
        }

        if self.turn_to.is_none() && self.dash.is_none() {
            px = qx - self.ox;
            pz = qz - self.oz;
            u = px.hypot(pz).max(1e-6);
            let (d, ba) = self.yaw.sin_cos();
            let wa = if u < 0.45 * REACH { 1.0 } else { ss(-0.1, 0.7, (px * d + pz * ba) / u) };
            let x = px - REACH * d;
            let ia = pz - REACH * ba;
            let na = x.hypot(ia);
            let sa = BACK
                * (na / x.hypot(ia * JQ).max(1.0))
                * wa
                * (1.0 - 0.92 * ss(260.0, 700.0, dm))
                * if u < REACH + 0.5 { 1.0 } else { 0.4 }
                * if self.passing { 0.15 } else { 1.0 };
            let cq = ss(4.0, 13.0, self.back_l) * (1.0 - ss(95.0, 125.0, dm));
            let va = mx * d + mz * ba;
            let sq = (1.0 - 0.85 * cq * ss(4.0, 25.0, -va)) * (na * (1.0 - (-t / BACK_LAG).exp())).min(sa * t);
            if na > 1e-6 {
                self.ox += x / na * sq;
                self.oz += ia / na * sq;
            }
            if va < -4.0 {
                self.back_l = (self.back_l - va * t * d.hypot(ba * JQ)).min(60.0);
                let ov = mx * ba - mz * d;
                if if ov.abs() > 0.3 * dm { self.back_l < 10.0 } else { self.dodge_side == 0.0 } {
                    self.dodge_side = if ov.abs() > 0.3 * dm {
                        if ov > 0.0 { -1.0 } else { 1.0 }
                    } else if d > 0.0 {
                        1.0
                    } else {
                        -1.0
                    };
                }
                let gv = (5.5 * cq * -va).min(430.0) * t;
                self.ox += ba * gv * self.dodge_side;
                self.oz -= d * gv * self.dodge_side;
            } else {
                self.back_l = (self.back_l - 40.0 * t - va.max(0.0) * t).max(0.0);
                if self.back_l == 0.0 {
                    self.dodge_side = 0.0;
                }
            }
        }
        let clamped = self.clamp_origin_in_screen();
        self.vel_x = (self.ox - rx0) / t;
        self.vel_z = (self.oz - rz0) / t;
        if clamped && self.vel_x.hypot(self.vel_z) < 15.0 {
            self.dash = None;
            self.turn_to = None;
        }
    }

    fn match_gait_phase(&self, gait: ClipId) -> f32 {
        let mut best_p = 0.0f32;
        let mut best_e = 1e9f32;
        let (sq, cq) = self.yaw.sin_cos();
        for u in 0..24 {
            let p = sample_clip_for(self.pet, gait, u as f32 / 24.0, 0.0);
            let mut err = 0.0f32;
            let mut ok = true;
            for leg in 0..4 {
                let Some(fs) = self.feet[leg] else {
                    ok = false;
                    break;
                };
                let vx = fs.x - self.ox;
                let vz = fs.z - self.oz;
                let oa = vx * sq + vz * cq;
                let lp = p.leg(leg);
                err += (oa - lp.z).powi(2) + 2.0 * (fs.y - lp.y).powi(2);
            }
            if !ok {
                return 0.0;
            }
            if err < best_e {
                best_e = err;
                best_p = u as f32 / 24.0;
            }
        }
        best_p
    }

    pub fn step(&mut self, dt_raw: f32, _system_busy: bool) -> ControllerFrame {
        let t = dt_raw.clamp(0.0001, 0.05);
        self.now_ms += t as f64 * 1000.0;
        let now = self.now_ms;

        let (mvx, mvy) = self.pointer_vel();
        let mp = mvx.hypot(mvy);
        let j_dist = (self.ptr_x - self.still_px.0).hypot(self.ptr_y - self.still_px.1);
        self.still_s += t;
        let dead = self.still_deadzone.max(match self.clip {
            ClipId::Sleep | ClipId::LieDown | ClipId::Sploot => WAKE_PX,
            ClipId::Sit => 3.5,
            _ => 2.5,
        });
        let moved = j_dist > dead;

        if self.shake_read.n > 0 && now - self.last_shake_t > QUIET_MS {
            self.shake_read.kind = None;
            self.shake_read.n = 0;
        }
        if now - self.last_shake_t > QUIET_MS && now > self.hard_cd_until && !matches!(self.clip, ClipId::SpinFall | ClipId::Purr360) {
            self.shake_ready = true;
            self.did_shake_in_burst = false;
        }

        if let Some(sh) = self.pending_shake.take() {
            if !(sh == ClipId::Purr360 && self.clip == ClipId::SpinFall) {
                if self.pet.is_dog() && (self.fetch_phase != FetchPhase::Idle || self.clip == ClipId::Pant) {
                    self.did_shake_in_burst = true;
                } else {
                    self.swat = None;
                    self.swat_q.clear();
                    self.swat_after_dash = None;
                    self.turn_to = None;
                    self.switch_clip(sh, 0.1, 0.0);
                    if self.hold > 0.0 {
                        self.purr_hx = self.hold_x;
                        self.purr_hz = self.hold_z;
                    } else {
                        self.purr_hx = self.cx;
                        self.purr_hz = self.cz;
                    }
                    self.purr_len = self.pq(self.shake_read.len.max(40.0));
                    if sh == ClipId::Purr360 {
                        self.shake_ready = true;
                        self.purr_far = 0.0;
                    }
                    self.did_shake_in_burst = true;
                }
            }
        }

        self.roll_rate += (self.roll_d.abs() / t - self.roll_rate) * (1.0 - (-t / 0.14).exp());
        self.roll_d = 0.0;
        let rolling = now < self.roll_until_ms;
        if rolling && !matches!(self.clip, ClipId::Roll | ClipId::SpinFall) && self.swat.is_none() && self.swat_after_dash.is_none() {
            self.turn_to = None;
            self.switch_clip(ClipId::Roll, 0.15, 0.0);
            self.roll_v = 0.0;
            self.roll_sum = 0.0;
            let xa = 65.0 * PI / 180.0 * if self.yaw.sin() > 0.0 { 1.0 } else { -1.0 };
            if self.dash.is_none() && self.speed_sm < WALK_ON {
                self.turn_to = Some((xa, 260.0 / REACH));
            }
        }

        let dur = self.clip.duration();
        match self.clip {
            ClipId::SpinFall => {
                self.clip_t += t / dur;
                self.still_s = 0.0;
                self.still_px = (self.ptr_x, self.ptr_y);
                if self.clip_t >= 1.0 {
                    self.switch_clip(ClipId::Idle, 0.12, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    self.hard_cd_until = now + COOLDOWN_MS;
                    self.shake_ready = false;
                    if self.ground_distance() > REACH + 30.0 {
                        self.start_dash();
                    }
                }
            }
            ClipId::Purr360 => {
                self.clip_t += t / dur;
                self.still_s = 0.0;
                self.still_px = (self.ptr_x, self.ptr_y);
                let far = (self.pq(self.ptr_x) - self.purr_hx).hypot(self.oq(self.ptr_y) - self.purr_hz) > 80.0f32.max(self.purr_len * 1.2);
                self.purr_far = if far { self.purr_far + t } else { 0.0 };
                let cancel = self.purr_far > 0.14;
                if self.clip_t >= 1.0 || cancel {
                    self.switch_clip(ClipId::Idle, if cancel { 0.14 } else { 0.1 }, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    self.soft_cd_until = now + COOLDOWN_MS;
                }
            }
            ClipId::Wake => {
                let fast = !self.clip_full;
                self.clip_t += t / if fast { FAST_WAKE / self.rise_at } else { dur };
                if self.clip_full && (j_dist > RUN_WAKE_PX.max(self.still_deadzone) || (mp > 260.0 && j_dist > self.still_deadzone + 8.0)) {
                    self.wake(true);
                }
                if if fast { self.clip_t >= self.rise_at } else { self.clip_t >= 1.0 } {
                    self.switch_clip(ClipId::Idle, if fast { 0.18 } else { 0.05 }, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    self.still_s = 0.0;
                    self.still_px = (self.ptr_x, self.ptr_y);
                    self.still_deadzone = 0.0;
                    if self.pet.is_dog() {
                        self.head_shake_t = 0.55;
                    }
                }
            }
            ClipId::Sit | ClipId::LieDown | ClipId::Sleep | ClipId::Sploot => {
                self.clip_t += t / dur;
                if self.clip == ClipId::Sploot && self.fetch_phase == FetchPhase::Pant {
                    self.still_s = 0.0;
                    self.pant_sfx_t += t;
                    if self.pant_sfx_t >= 0.32 {
                        self.pant_sfx_t = 0.0;
                        self.pending_pant_sfx = true;
                    }
                } else if moved && self.icon_action.is_none() {
                    self.wake(j_dist > RUN_WAKE_PX || mp > 260.0);
                } else if self.clip == ClipId::LieDown && self.clip_t >= 1.0 {
                    self.switch_clip(ClipId::Sleep, 0.05, 0.0);
                } else if self.clip == ClipId::Sit && self.pet.is_dog() && self.fetch_phase == FetchPhase::Idle && self.icon_action.is_none() {
                    if self.still_s > self.dog_next_idle_s {
                        let dog_x = self.hq_x(self.ox);
                        let dog_y = self.jq_y(self.oz);
                        let near_icon = if self.icon_interact_enabled && !self.ball_play_mode && now > self.icon_cooldown_until_ms && now >= self.lazy_until_ms {
                            self.desktop_icons
                                .iter()
                                .copied()
                                .filter(|ic| (ic.center_x() - dog_x).hypot(ic.center_y() - dog_y) <= ICON_IDLE_RANGE_PX * self.scale)
                                .min_by(|a, b| {
                                    let da = (a.center_x() - dog_x).hypot(a.center_y() - dog_y);
                                    let db = (b.center_x() - dog_x).hypot(b.center_y() - dog_y);
                                    da.total_cmp(&db)
                                })
                        } else {
                            None
                        };
                        if let Some(icon) = near_icon {
                            if self.next_dog_rand01() < 0.50 {
                                let trick = self.pick_next_icon_trick(icon);
                                self.schedule_next_dog_idle();
                                self.start_icon_action(icon, trick);
                            } else {
                                let next = self.pick_next_dog_idle();
                                self.schedule_next_dog_idle();
                                self.still_s = 0.0;
                                match next {
                                    ClipId::ScratchBeg => {
                                        self.scratch_sfx_t = 0.0;
                                        self.switch_clip(ClipId::ScratchBeg, 0.22, 0.0);
                                    }
                                    ClipId::EarScratch => {
                                        self.ear_scratch_sfx_t = 0.0;
                                        self.switch_clip(ClipId::EarScratch, 0.24, 0.0);
                                    }
                                    ClipId::HeadTilt => {
                                        self.switch_clip(ClipId::HeadTilt, 0.24, 0.0);
                                    }
                                    ClipId::DogStretch => {
                                        self.switch_clip(ClipId::DogStretch, 0.26, 0.0);
                                    }
                                    ClipId::PlayBow => {
                                        self.peekaboo_dodges = 0;
                                        self.peekaboo_t = 0.0;
                                        self.peekaboo_target = None;
                                        self.switch_clip(ClipId::PlayBow, 0.24, 0.0);
                                    }
                                    ClipId::BellyUp => {
                                        self.belly_rub = 0.0;
                                        self.belly_idle_s = 0.0;
                                        self.switch_clip(ClipId::BellyUp, 0.30, 0.0);
                                    }
                                    ClipId::Sploot => {
                                        self.switch_clip(ClipId::Sploot, 0.28, 0.0);
                                    }
                                    _ => {
                                        self.switch_clip(ClipId::LieDown, 0.12, self.sit_at);
                                    }
                                }
                            }
                        } else {
                            let next = self.pick_next_dog_idle();
                            self.schedule_next_dog_idle();
                            self.still_s = 0.0;
                            match next {
                                ClipId::ScratchBeg => {
                                    self.scratch_sfx_t = 0.0;
                                    self.switch_clip(ClipId::ScratchBeg, 0.22, 0.0);
                                }
                                ClipId::EarScratch => {
                                    self.ear_scratch_sfx_t = 0.0;
                                    self.switch_clip(ClipId::EarScratch, 0.24, 0.0);
                                }
                                ClipId::HeadTilt => {
                                    self.switch_clip(ClipId::HeadTilt, 0.24, 0.0);
                                }
                                ClipId::DogStretch => {
                                    self.switch_clip(ClipId::DogStretch, 0.26, 0.0);
                                }
                                ClipId::PlayBow => {
                                    self.peekaboo_dodges = 0;
                                    self.peekaboo_t = 0.0;
                                    self.peekaboo_target = None;
                                    self.switch_clip(ClipId::PlayBow, 0.24, 0.0);
                                }
                                ClipId::BellyUp => {
                                    self.belly_rub = 0.0;
                                    self.belly_idle_s = 0.0;
                                    self.switch_clip(ClipId::BellyUp, 0.30, 0.0);
                                }
                                ClipId::Sploot => {
                                    self.switch_clip(ClipId::Sploot, 0.28, 0.0);
                                }
                                _ => {
                                    self.switch_clip(ClipId::LieDown, 0.12, self.sit_at);
                                }
                            }
                        }
                    }
                } else if self.clip == ClipId::Sit && self.still_s > SLEEP_AFTER && self.icon_action.is_none() {
                    if self.pet.is_dog() && self.dog_sploot_next {
                        self.dog_sploot_next = false;
                        self.switch_clip(ClipId::Sploot, 0.28, 0.0);
                    } else {
                        if self.pet.is_dog() {
                            self.dog_sploot_next = true;
                        }
                        self.switch_clip(ClipId::LieDown, 0.12, self.sit_at);
                    }
                }
            }
            ClipId::ScratchBeg => {
                self.clip_t += t / dur;
                self.scratch_sfx_t += t;
                if self.scratch_sfx_t >= 0.65 {
                    self.scratch_sfx_t = 0.0;
                    self.pending_scratch_tap = true;
                }
                if moved {
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Idle, 0.14, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    self.still_s = 0.0;
                } else if self.clip_t >= 1.5 {
                    self.still_s = 0.0;
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Sit, 0.24, 0.0);
                }
            }
            ClipId::BellyUp => {
                self.clip_t += t / dur;
                let tx = self.hq_x(self.ox);
                let ty = self.jq_y(self.oz) - 16.0 * self.scale;
                let pdist = (self.ptr_x - tx).hypot(self.ptr_y - ty);
                if pdist < 74.0 * self.scale && mp > 12.0 && mp < 1100.0 {
                    self.belly_rub = (self.belly_rub + t * 2.4).min(1.0);
                    self.belly_idle_s = 0.0;
                    self.lazy_until_ms = -1e9;
                    self.still_s = 0.0;
                } else if pdist > 105.0 * self.scale && !self.ball_play_mode {
                    self.belly_rub = 0.0;
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Idle, 0.2, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    self.still_s = 0.0;
                } else {
                    self.belly_rub = (self.belly_rub - t * 0.55).max(0.0);
                    self.belly_idle_s += t;
                    if self.belly_idle_s > 6.5 {
                        self.belly_rub = 0.0;
                        self.still_s = 0.0;
                        self.schedule_next_dog_idle();
                        self.switch_clip(ClipId::Sit, 0.30, 0.0);
                    }
                }
            }
            ClipId::Pant => {
                self.clip_t += t / dur;
                self.still_s = 0.0;
                self.pant_sfx_t += t;
                if self.pant_sfx_t >= 0.28 {
                    self.pant_sfx_t = 0.0;
                    self.pending_pant_sfx = true;
                }
                if self.fetch_phase != FetchPhase::Pant {
                    let dog_x = self.hq_x(self.ox);
                    let dog_y = self.jq_y(self.oz);
                    if (self.ptr_x - dog_x).hypot(self.ptr_y - dog_y) > 140.0 * self.scale {
                        self.fetch_count = 0;
                        self.fetch_fatigue = 0.0;
                        self.fetch_trip_dist_fatigue = 0.0;
                        self.fetch_trip_leaped = false;
                        self.lazy_until_ms = now + (TIRED_COOLDOWN_S as f64) * 1000.0;
                        self.fetch_phase = FetchPhase::Idle;
                        self.switch_clip(ClipId::Idle, 0.18, 0.0);
                        self.gait = ClipId::Idle;
                        self.idle_t = 0.0;
                    }
                }
            }
            ClipId::HeadTilt => {
                self.clip_t += t / dur;
                if moved && self.icon_action.is_none() {
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Idle, 0.16, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    self.still_s = 0.0;
                } else if self.clip_t >= 1.05 {
                    self.still_s = 0.0;
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Sit, 0.24, 0.0);
                }
            }
            ClipId::EarScratch => {
                self.clip_t += t / dur;
                self.ear_scratch_sfx_t += t;
                if self.ear_scratch_sfx_t >= 0.26 {
                    self.ear_scratch_sfx_t = 0.0;
                    self.pending_scratch_tap = true;
                }
                if moved {
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Idle, 0.16, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    self.still_s = 0.0;
                } else if self.clip_t >= 1.35 {
                    self.still_s = 0.0;
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Sit, 0.26, 0.0);
                }
            }
            ClipId::DogStretch => {
                self.clip_t += t / dur;
                if moved {
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Idle, 0.16, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    self.still_s = 0.0;
                } else if self.clip_t >= 1.0 {
                    self.still_s = 0.0;
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Sit, 0.24, 0.0);
                }
            }
            ClipId::PlayBow => {
                self.clip_t += t / dur;
                self.peekaboo_t += t;
                self.still_s = 0.0;
                let dog_x = self.hq_x(self.ox);
                let dog_y = self.jq_y(self.oz);
                let want = (self.ptr_x - dog_x).atan2((self.ptr_y - dog_y) / W_ELEV);
                let qa = wrap_angle(want - self.yaw);
                self.yaw = wrap_angle(self.yaw + qa.clamp(-10.0 * t, 10.0 * t));
                self.target_yaw = self.yaw;
                let pdist = (self.ptr_x - dog_x).hypot(self.ptr_y - dog_y);
                if pdist < 90.0 * self.scale && mp > 25.0 {
                    if self.peekaboo_dodges < 2 {
                        let dodge_idx = self.peekaboo_dodges;
                        self.peekaboo_dodges += 1;
                        self.pending_meow = Some(0.0);
                        self.wake_hop = 0.75;
                        let mut ax = dog_x - self.ptr_x;
                        let mut ay = (dog_y - self.ptr_y) / W_ELEV;
                        if ax.hypot(ay) < 1.0 {
                            ax = if dodge_idx % 2 == 0 { 1.0 } else { -1.0 };
                            ay = 0.25;
                        }
                        let base_ang = ay.atan2(ax);
                        let ang = base_ang + if dodge_idx % 2 == 0 { 0.55 } else { -0.55 };
                        self.peekaboo_target = Some((
                            self.ox + ang.cos() * 200.0,
                            self.oz + ang.sin() * 200.0,
                        ));
                        self.peekaboo_t = 0.0;
                        self.switch_clip(ClipId::Idle, 0.14, 0.0);
                        self.gait = ClipId::Idle;
                        self.idle_t = 0.0;
                    } else {
                        self.peekaboo_target = None;
                        self.belly_rub = 0.85;
                        self.belly_idle_s = 0.0;
                        self.switch_clip(ClipId::BellyUp, 0.26, 0.0);
                    }
                } else if self.peekaboo_t > 4.5 {
                    self.peekaboo_target = None;
                    self.still_s = 0.0;
                    self.schedule_next_dog_idle();
                    self.switch_clip(ClipId::Sit, 0.26, 0.0);
                }
            }
            ClipId::MidAirCatch => {
                self.clip_t += t / dur;
                self.still_s = 0.0;
                if self.clip_t >= 1.0 {
                    self.switch_clip(ClipId::Idle, 0.12, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    if self.ball_in_mouth {
                        self.fetch_phase = FetchPhase::Return;
                        self.fetch_t = 0.0;
                    } else if self.fetch_phase == FetchPhase::InterceptCatch {
                        self.fetch_phase = FetchPhase::Chase;
                        self.fetch_t = 0.0;
                    }
                    self.intercept_leaped = false;
                }
            }
            ClipId::IconLeap | ClipId::IconPawStretch => {
                // Driven cleanly by `self.icon_action` state machine below.
                self.still_s = 0.0;
            }
            ClipId::Loading => {
                self.clip_t += t / dur;
            }
            ClipId::Roll => {
                self.still_s = 0.0;
                let target_v = if rolling {
                    self.roll_dir * mix(1.15, 3.0, ss(250.0, 4500.0, self.roll_rate))
                } else {
                    (if self.roll_v == 0.0 { 1.0 } else { self.roll_v.signum() }) * self.roll_v.abs().max(3.3)
                };
                self.roll_v += (target_v - self.roll_v) * (1.0 - (-t / 0.07).exp());
                let pa = self.clip_t - 0.9;
                self.clip_t += self.roll_v * t;
                self.roll_sum += self.roll_v.abs() * t;
                let cq = self.clip_t - 0.9;
                if !rolling && pa.floor() != cq.floor() && self.roll_sum > 0.6 {
                    self.clip_t = 0.9;
                    self.switch_clip(ClipId::Idle, 0.26, 0.0);
                    self.gait = ClipId::Idle;
                    self.idle_t = 0.0;
                    self.still_px = (self.ptr_x, self.ptr_y);
                    self.still_deadzone = 0.0;
                }
            }
            _ => {}
        }

        if moved && self.clip != ClipId::Wake {
            self.still_s = 0.0;
            self.still_px = (self.ptr_x, self.ptr_y);
            self.still_deadzone = 0.0;
            if j_dist > 0.0 {
                self.turn_to = None;
            }
            if self.icon_action.is_some() {
                self.cancel_icon_action(true);
            }
        }
        // Hover-near-icon fast trigger
        if self.icon_interact_enabled
            && !self.ball_play_mode
            && self.fetch_phase == FetchPhase::Idle
            && self.icon_action.is_none()
            && self.grab.is_none()
            && self.swat.is_none()
            && now >= self.lazy_until_ms
            && now > self.icon_cooldown_until_ms
            && self.still_s >= ICON_HOVER_TRIGGER_S
            && !matches!(
                self.clip,
                ClipId::SpinFall | ClipId::Purr360 | ClipId::Roll | ClipId::BellyUp | ClipId::Pant | ClipId::Wake
            )
        {
            let px = self.ptr_x;
            let py = self.ptr_y;
            let hovered = self
                .desktop_icons
                .iter()
                .copied()
                .filter(|ic| {
                    px >= ic.left - ICON_HOVER_DIST_PX
                        && px <= ic.right + ICON_HOVER_DIST_PX
                        && py >= ic.top - ICON_HOVER_DIST_PX
                        && py <= ic.bottom + ICON_HOVER_DIST_PX
                })
                .min_by(|a, b| {
                    let da = (a.center_x() - px).hypot(a.center_y() - py);
                    let db = (b.center_x() - px).hypot(b.center_y() - py);
                    da.total_cmp(&db)
                });
            if let Some(icon) = hovered {
                let trick = self.pick_next_icon_trick(icon);
                self.start_icon_action(icon, trick);
            }
        }
        if self.swat.is_some() || self.dash.is_some() {
            self.still_s = self.still_s.min(0.05);
        }

        let hold_active = self.grab.is_none() && self.shake_read.n >= 2 && !matches!(self.clip, ClipId::SpinFall | ClipId::Purr360);
        let grab_off = if let Some(ref mut g) = self.grab {
            let target_off = if g.on { g.dy } else { 0.0 };
            g.off += (target_off - g.off) * (1.0 - (-t / 0.06).exp());
            g.off
        } else {
            0.0
        };
        let qax = self.pq(self.ptr_x);
        let qaz = self.oq(self.ptr_y + grab_off);
        let mut sax = mvx / self.scale;
        let mut saz = mvy / (self.scale * W_ELEV);
        let (mut rax, mut raz) = (qax, qaz);
        if hold_active {
            let hx = self.pq(self.shake_read.x);
            let hz = self.oq(self.shake_read.y);
            if self.hold < 0.02 {
                self.hold_x = hx;
                self.hold_z = hz;
            }
            self.hold_x += (hx - self.hold_x) * (1.0 - (-t / 0.1).exp());
            self.hold_z += (hz - self.hold_z) * (1.0 - (-t / 0.1).exp());
            if (qax - self.hold_x).hypot(qaz - self.hold_z) > self.pq(self.shake_read.len) * 1.25 + 40.0 {
                self.shake_read.kind = None;
                self.shake_read.n = 0;
            }
        }
        self.hold += ((if hold_active { 1.0 } else { 0.0 }) - self.hold) * (1.0 - (-t / 0.05).exp());
        if self.hold < 0.003 {
            self.hold = 0.0;
        }
        if self.hold > 0.0 {
            rax = mix(rax, self.hold_x, self.hold);
            raz = mix(raz, self.hold_z, self.hold);
            sax *= 1.0 - self.hold;
            saz *= 1.0 - self.hold;
        }
        if self.clip == ClipId::Purr360 {
            rax = self.purr_hx;
            raz = self.purr_hz;
            sax = 0.0;
            saz = 0.0;
        }

        // Schnauzer ball-fetch, mid-air bite-catch, return & pant-lazy state machine.
        if self.pet.is_dog() {
            match self.fetch_phase {
                FetchPhase::Idle => {
                    if self.fetch_fatigue > 0.0 && now >= self.lazy_until_ms {
                        self.fetch_fatigue =
                            (self.fetch_fatigue - FETCH_PASSIVE_RECOVERY_PER_S * t).max(0.0);
                    }
                    if self.mouse_holding_ball && now >= self.lazy_until_ms {
                        self.still_s = 0.0;
                        rax = self.pq(self.ball_pos.0);
                        raz = self.oq(self.ball_pos.1);
                    }
                }
                FetchPhase::InterceptCatch => {
                    self.fetch_t += t;
                    self.still_s = 0.0;
                    self.dash = None;
                    let dog_x = self.hq_x(self.ox);
                    let dog_y = self.jq_y(self.oz);
                    let d_ball = (self.ball_pos.0 - dog_x).hypot((self.ball_pos.1 - dog_y) / W_ELEV);
                    if d_ball < self.intercept_min_d {
                        self.intercept_min_d = d_ball;
                    }
                    rax = self.ox + REACH * self.yaw.sin();
                    raz = self.oz + REACH * self.yaw.cos();
                    sax = 0.0;
                    saz = 0.0;
                    self.turn_to = Some(((self.ball_pos.0 - dog_x).atan2((self.ball_pos.1 - dog_y) / W_ELEV), 620.0 / REACH));
                    if !self.intercept_leaped
                        && (d_ball < 175.0 * self.scale || self.ball_land.2 < 0.45)
                        && self.ball_pos.2 > 10.0 * self.scale
                    {
                        self.intercept_leaped = true;
                        self.fetch_trip_leaped = true;
                        self.switch_clip(ClipId::MidAirCatch, 0.08, 0.0);
                    }
                    if self.clip == ClipId::MidAirCatch {
                        if !self.ball_in_mouth
                            && d_ball < 86.0 * self.scale
                            && self.ball_pos.2 < 130.0 * self.scale
                            && self.clip_t >= 0.12
                        {
                            self.ball_in_mouth = true;
                            self.pending_catch_sfx = true;
                        }
                    } else if !self.intercept_leaped
                        && (d_ball > self.intercept_min_d + 45.0 * self.scale || self.fetch_t > 1.3)
                    {
                        self.fetch_phase = FetchPhase::Chase;
                        self.fetch_t = 0.0;
                        self.turn_to = None;
                    }
                }
                FetchPhase::Chase => {
                    self.fetch_t += t;
                    self.still_s = 0.0;
                    self.dash = None;
                    let use_landing = self.ball_pos.2 > 24.0 * self.scale && self.ball_land.2 > 0.08;
                    let (tx_s, ty_s) = if use_landing {
                        (self.ball_land.0, self.ball_land.1)
                    } else {
                        (self.ball_pos.0, self.ball_pos.1)
                    };
                    rax = self.pq(tx_s);
                    raz = self.oq(ty_s);
                    sax = 0.0;
                    saz = 0.0;
                    let d_ball = (self.pq(self.ball_pos.0) - self.ox).hypot(self.oq(self.ball_pos.1) - self.oz);
                    // Wait >= 0.22s after launch so Schnauzer doesn't vacuum-catch a ball right out of the user's hand.
                    if self.fetch_t >= 0.22 && d_ball < REACH + 20.0 && self.ball_pos.2 < 48.0 * self.scale {
                        self.ball_in_mouth = true;
                        self.wake_hop = 0.45;
                        self.pending_catch_sfx = true;
                        self.fetch_phase = FetchPhase::CatchHold;
                        self.fetch_t = 0.0;
                    } else if self.fetch_t > 60.0 {
                        self.fetch_phase = FetchPhase::Idle;
                        self.fetch_t = 0.0;
                    }
                }
                FetchPhase::CatchHold => {
                    self.fetch_t += t;
                    self.still_s = 0.0;
                    rax = self.ox + REACH * self.yaw.sin();
                    raz = self.oz + REACH * self.yaw.cos();
                    sax = 0.0;
                    saz = 0.0;
                    if self.fetch_t >= 0.26 {
                        self.fetch_phase = FetchPhase::Return;
                        self.fetch_t = 0.0;
                    }
                }
                FetchPhase::Return => {
                    self.fetch_t += t;
                    self.still_s = 0.0;
                    self.dash = None;
                    rax = qax;
                    raz = qaz;
                    let d_cur = (qax - self.ox).hypot(qaz - self.oz);
                    if d_cur < REACH + 18.0 || self.fetch_t > 60.0 {
                        let dx = self.hq_x(self.ox + (REACH - 6.0) * self.yaw.sin());
                        let dy = self.jq_y(self.oz + (REACH - 6.0) * self.yaw.cos());
                        let dvx = self.yaw.sin() * 90.0;
                        let dvz = self.yaw.cos() * 90.0;
                        self.pending_ball_drop = Some((dx, dy, dvx, dvz));
                        self.ball_in_mouth = false;
                        let trip_cost = FETCH_BASE_FATIGUE
                            + self.fetch_trip_dist_fatigue
                            + if self.fetch_trip_leaped { FETCH_LEAP_FATIGUE } else { 0.0 };
                        self.fetch_fatigue += trip_cost;
                        self.fetch_trip_dist_fatigue = 0.0;
                        self.fetch_trip_leaped = false;
                        self.fetch_count = self.fetch_count.saturating_add(1);
                        self.fetch_t = 0.0;
                        if self.fetch_fatigue >= 1.0 {
                            self.fetch_phase = FetchPhase::Pant;
                            self.pant_sfx_t = 0.0;
                            self.lazy_until_ms = now + (TIRED_COOLDOWN_S as f64) * 1000.0;
                            if self.tired_sploot_direct {
                                self.tired_sploot_direct = false;
                                self.switch_clip(ClipId::Sploot, 0.28, 0.0);
                            } else {
                                self.tired_sploot_direct = true;
                                self.switch_clip(ClipId::Pant, 0.2, 0.0);
                            }
                        } else {
                            self.fetch_phase = FetchPhase::DropWait;
                        }
                    }
                }
                FetchPhase::DropWait => {
                    self.fetch_t += t;
                    self.still_s = 0.0;
                    if self.fetch_t >= 1.6 {
                        self.fetch_phase = FetchPhase::Idle;
                        self.fetch_t = 0.0;
                    }
                }
                FetchPhase::Pant => {
                    self.fetch_t += t;
                    self.still_s = 0.0;
                    if self.clip == ClipId::Pant && self.fetch_t >= TIRED_SIT_BEFORE_SPLOOT_S {
                        self.switch_clip(ClipId::Sploot, 0.34, 0.0);
                    }
                    if self.fetch_t >= TIRED_COOLDOWN_S {
                        self.fetch_count = 0;
                        self.fetch_fatigue = 0.0;
                        self.fetch_trip_dist_fatigue = 0.0;
                        self.fetch_trip_leaped = false;
                        self.lazy_until_ms = -1e9;
                        self.fetch_phase = FetchPhase::Idle;
                        self.fetch_t = 0.0;
                        self.switch_clip(ClipId::Idle, 0.28, 0.0);
                        self.gait = ClipId::Idle;
                        self.idle_t = 0.0;
                    }
                }
            }
        }

        let mut peeking_away = false;
        if self.pet.is_dog() && self.clip == ClipId::Idle {
            if let Some((tx, tz)) = self.peekaboo_target {
                peeking_away = true;
                self.peekaboo_t += t;
                self.still_s = 0.0;
                self.dash = None;
                rax = tx;
                raz = tz;
                if (tx - self.ox).hypot(tz - self.oz) < REACH + 16.0 || self.peekaboo_t > 1.8 {
                    self.peekaboo_target = None;
                    self.peekaboo_t = 0.0;
                    self.switch_clip(ClipId::PlayBow, 0.22, 0.0);
                }
            }
        }

        let icon_active = self.icon_action.is_some();
        let dog_stay_put = self.pet.is_dog()
            && !peeking_away
            && !icon_active
            && ((self.ball_play_mode
                && matches!(
                    self.fetch_phase,
                    FetchPhase::Idle
                        | FetchPhase::DropWait
                        | FetchPhase::CatchHold
                        | FetchPhase::Pant
                ))
                || (self.mouse_holding_ball && self.fetch_phase == FetchPhase::Idle));

        let calm_idle = self.clip == ClipId::Idle
            && self.grab.is_none()
            && self.swat.is_none()
            && self.dash.is_none()
            && self.hold == 0.0
            && self.gait == ClipId::Idle
            && self.fetch_phase == FetchPhase::Idle
            && !self.mouse_holding_ball
            && !dog_stay_put
            && !peeking_away
            && !icon_active;
        if calm_idle && self.turn_to.is_none() && self.still_s > FACE_AFTER {
            let cyaw = self.comfy_idle_yaw();
            if wrap_angle(cyaw - self.yaw).abs() > 0.25 {
                self.turn_to = Some((cyaw, 95.0 / REACH));
            }
        }
        if calm_idle && self.turn_to.is_none() && self.meow.as_ref().is_some_and(|m| m.t < 0.5) && self.yaw.cos() < 0.45 {
            let cyaw = self.comfy_idle_yaw();
            if wrap_angle(cyaw - self.yaw).abs() > 0.25 {
                self.turn_to = Some((cyaw, 330.0 / REACH));
            }
        }
        if let Some((to, _)) = self.turn_to {
            if wrap_angle(to - self.yaw).abs() < 0.03 || self.swat.is_some() {
                self.turn_to = None;
            }
        }
        if self.clip == ClipId::SpinFall && self.clip_t > 0.05 && self.clip_t < 0.4 {
            self.yaw = wrap_angle(self.yaw + wrap_angle(IDLE_HEADING - self.yaw) * (t / (0.4 - self.clip_t) / dur).min(1.0));
            self.target_yaw = self.yaw;
        }

        if let Some(mut act) = self.icon_action.take() {
            let mut keep_action = true;
            match act.phase {
                IconPhase::Approach { tx, ty, yaw, elapsed } => {
                    let tx_l = self.pq(tx);
                    let ty_l = self.oq(ty);
                    let dx = tx_l - self.ox;
                    let dz = ty_l - self.oz;
                    let dist = dx.hypot(dz);
                    let new_elapsed = elapsed + t;
                    if dist <= 10.0 || new_elapsed > 3.2 {
                        self.ox = tx_l;
                        self.oz = ty_l;
                        self.vel_x = 0.0;
                        self.vel_z = 0.0;
                        self.yaw_v = 0.0;
                        self.yaw = yaw;
                        self.target_yaw = yaw;
                        match act.trick {
                            IconTrick::Orbit => {
                                let rx = (act.icon.width() * 0.5 + 36.0 * self.scale)
                                    .clamp(58.0 * self.scale, 130.0 * self.scale);
                                let ry = (act.icon.height() * 0.5 + 24.0 * self.scale)
                                    .clamp(44.0 * self.scale, 96.0 * self.scale);
                                let start_a = ((self.jq_y(self.oz) - act.icon.center_y()) / ry)
                                    .atan2((self.hq_x(self.ox) - act.icon.center_x()) / rx);
                                let dir = if self.next_dog_rand01() < 0.5 { 1.0 } else { -1.0 };
                                act.phase = IconPhase::Orbit {
                                    dir,
                                    angle: start_a,
                                    traveled: 0.0,
                                    total_angle: 1.65 * 2.0 * PI,
                                    rx,
                                    ry,
                                };
                                self.gait = ClipId::Run;
                                self.gait_t = 0.0;
                            }
                            IconTrick::Hop => {
                                let (_, wt, _, _) = self.work_area;
                                let from_x = self.hq_x(self.ox);
                                let from_y = self.jq_y(self.oz);
                                let to_x = act.icon.center_x();
                                let to_y = act.icon.top_perch_y().max(wt + 46.0 * self.scale);
                                act.phase = IconPhase::HopUp { from_x, from_y, to_x, to_y };
                                self.switch_clip(ClipId::IconLeap, 0.12, 0.0);
                                self.clip_t = 0.0;
                            }
                            IconTrick::PawStretch => {
                                act.phase = IconPhase::PawStretch { yaw };
                                self.switch_clip(ClipId::IconPawStretch, 0.20, 0.0);
                                self.clip_t = 0.0;
                            }
                        }
                    } else {
                        let sp = 290.0;
                        let step_d = (sp * t).min(dist);
                        self.vel_x = (dx / dist) * (step_d / t);
                        self.vel_z = (dz / dist) * (step_d / t);
                        self.ox += self.vel_x * t;
                        self.oz += self.vel_z * t;
                        let want = dx.atan2(dz);
                        let qa = wrap_angle(want - self.yaw);
                        self.yaw = wrap_angle(self.yaw + qa.clamp(-12.0 * t, 12.0 * t));
                        self.target_yaw = self.yaw;
                        self.yaw_v = qa / t.max(1e-3);
                        act.phase = IconPhase::Approach { tx, ty, yaw, elapsed: new_elapsed };
                    }
                }
                IconPhase::Orbit { dir, angle, traveled, total_angle, rx, ry } => {
                    let omega = 3.05; // ~1.65 laps in ~3.4s
                    let d_ang = omega * t;
                    let new_angle = angle + dir * d_ang;
                    let new_traveled = traveled + d_ang;
                    let (nx_raw, ny_raw) = (
                        act.icon.center_x() + rx * new_angle.cos(),
                        act.icon.center_y() + ry * new_angle.sin(),
                    );
                    let (nx, ny) = self.clamp_in_work_area(nx_raw, ny_raw, 22.0);
                    let nx_l = self.pq(nx);
                    let ny_l = self.oq(ny);
                    self.vel_x = (nx_l - self.ox) / t;
                    self.vel_z = (ny_l - self.oz) / t;
                    self.ox = nx_l;
                    self.oz = ny_l;
                    if self.vel_x.hypot(self.vel_z) > 1.0 {
                        let want = self.vel_x.atan2(self.vel_z);
                        let qa = wrap_angle(want - self.yaw);
                        self.yaw = wrap_angle(self.yaw + qa.clamp(-14.0 * t, 14.0 * t));
                        self.target_yaw = self.yaw;
                        self.yaw_v = qa / t.max(1e-3);
                    }
                    if new_traveled >= total_angle {
                        keep_action = false;
                        self.icon_cooldown_until_ms = now + ICON_COOLDOWN_MS;
                        self.vel_x = 0.0;
                        self.vel_z = 0.0;
                        self.yaw_v = 0.0;
                        self.gait = ClipId::Idle;
                        self.switch_clip(ClipId::Sit, 0.24, 0.0);
                        self.still_s = 0.0;
                    } else {
                        act.phase = IconPhase::Orbit {
                            dir,
                            angle: new_angle,
                            traveled: new_traveled,
                            total_angle,
                            rx,
                            ry,
                        };
                    }
                }
                IconPhase::HopUp { from_x, from_y, to_x, to_y } => {
                    self.clip_t += t / ClipId::IconLeap.duration();
                    let u = ss(0.24, 0.78, self.clip_t);
                    self.ox = self.pq(mix(from_x, to_x, u));
                    self.oz = self.oq(mix(from_y, to_y, u));
                    self.vel_x = 0.0;
                    self.vel_z = 0.0;
                    self.yaw_v = 0.0;
                    if self.clip_t >= 1.0 {
                        self.ox = self.pq(to_x);
                        self.oz = self.oq(to_y);
                        let hold_s = mix(2.8, 3.8, self.next_dog_rand01());
                        act.phase = IconPhase::Perch { elapsed: 0.0, hold_s, tilted: false };
                        self.pending_meow = Some(0.0);
                        let cyaw = self.comfy_idle_yaw();
                        self.yaw = cyaw;
                        self.target_yaw = cyaw;
                        self.switch_clip(ClipId::Sit, 0.20, 0.0);
                    }
                }
                IconPhase::Perch { elapsed, hold_s, tilted } => {
                    let new_e = elapsed + t;
                    self.vel_x = 0.0;
                    self.vel_z = 0.0;
                    self.yaw_v = 0.0;
                    let mut new_tilted = tilted;
                    if !tilted && new_e >= 1.6 && self.pet.is_dog() {
                        new_tilted = true;
                        self.switch_clip(ClipId::HeadTilt, 0.24, 0.0);
                    }
                    if new_e >= hold_s {
                        let (to_x, to_y, _) = self.icon_entry_point(act.icon, IconTrick::Hop);
                        act.phase = IconPhase::HopDown {
                            from_x: self.hq_x(self.ox),
                            from_y: self.jq_y(self.oz),
                            to_x,
                            to_y,
                            fast: false,
                        };
                        self.switch_clip(ClipId::IconLeap, 0.14, 0.0);
                        self.clip_t = 0.0;
                    } else {
                        act.phase = IconPhase::Perch { elapsed: new_e, hold_s, tilted: new_tilted };
                    }
                }
                IconPhase::HopDown { from_x, from_y, to_x, to_y, fast } => {
                    let hd_dur = if fast { 0.45 } else { 0.62 };
                    self.clip_t += t / hd_dur;
                    let u = ss(0.20, 0.82, self.clip_t);
                    self.ox = self.pq(mix(from_x, to_x, u));
                    self.oz = self.oq(mix(from_y, to_y, u));
                    self.vel_x = 0.0;
                    self.vel_z = 0.0;
                    self.yaw_v = 0.0;
                    if self.clip_t >= 1.0 {
                        self.ox = self.pq(to_x);
                        self.oz = self.oq(to_y);
                        keep_action = false;
                        self.icon_cooldown_until_ms = now + ICON_COOLDOWN_MS;
                        self.switch_clip(ClipId::Idle, 0.14, 0.0);
                        self.gait = ClipId::Idle;
                        self.idle_t = 0.0;
                        self.still_s = 0.0;
                        if self.pet.is_dog() {
                            self.head_shake_t = 0.55;
                        }
                    }
                }
                IconPhase::PawStretch { yaw } => {
                    self.clip_t += t / ClipId::IconPawStretch.duration();
                    self.yaw = yaw;
                    self.target_yaw = yaw;
                    self.vel_x = 0.0;
                    self.vel_z = 0.0;
                    self.yaw_v = 0.0;
                    if self.clip_t >= 1.0 {
                        keep_action = false;
                        self.icon_cooldown_until_ms = now + ICON_COOLDOWN_MS;
                        self.switch_clip(ClipId::Idle, 0.22, 0.0);
                        self.gait = ClipId::Idle;
                        self.idle_t = 0.0;
                        self.still_s = 0.0;
                    }
                }
            }
            if keep_action {
                self.icon_action = Some(act);
            }
        } else if dog_stay_put && !matches!(self.clip, ClipId::SpinFall | ClipId::BellyUp | ClipId::Sploot | ClipId::Sleep | ClipId::LieDown | ClipId::ScratchBeg | ClipId::EarScratch | ClipId::HeadTilt | ClipId::DogStretch | ClipId::PlayBow | ClipId::MidAirCatch) {
            let dog_x = self.hq_x(self.ox);
            let dog_y = self.jq_y(self.oz);
            let ball_dist = (self.ball_pos.0 - dog_x).hypot(self.ball_pos.1 - dog_y);
            let (watch_x, watch_y) = if self.mouse_holding_ball || ball_dist > 70.0 * self.scale {
                (self.ball_pos.0, self.ball_pos.1)
            } else {
                (self.ptr_x, self.ptr_y)
            };
            let want = (watch_x - dog_x).atan2((watch_y - dog_y) / W_ELEV);
            let qa = wrap_angle(want - self.yaw);
            self.yaw = wrap_angle(self.yaw + qa.clamp(-9.0 * t, 9.0 * t));
            self.target_yaw = self.yaw;
            self.dash = None;
            self.gait = ClipId::Idle;
            self.vel_x = 0.0;
            self.vel_z = 0.0;
            self.yaw_v = 0.0;
        } else if self.pet.is_dog() && matches!(self.fetch_phase, FetchPhase::Chase | FetchPhase::Return) {
            let (max_sp, stop_d) = if self.fetch_phase == FetchPhase::Chase {
                (680.0, REACH - 6.0)
            } else {
                (520.0, REACH)
            };
            self.step_fetch_run(t, rax, raz, max_sp, stop_d);
        } else if self.clip != ClipId::SpinFall
            && !matches!(self.clip, ClipId::Sit | ClipId::LieDown | ClipId::Sleep | ClipId::Sploot | ClipId::ScratchBeg | ClipId::BellyUp | ClipId::Pant | ClipId::EarScratch | ClipId::HeadTilt | ClipId::DogStretch | ClipId::PlayBow | ClipId::MidAirCatch)
            && !(self.clip == ClipId::Wake && self.clip_full)
            && self.fetch_phase != FetchPhase::InterceptCatch
        {
            let subs = (t / 0.006).ceil().max(1.0) as usize;
            let sub_dt = t / subs as f32;
            let (mut vx_acc, mut vz_acc) = (0.0, 0.0);
            for i in 1..=subs {
                let f = i as f32 / subs as f32;
                self.step_ground(sub_dt, mix(self.cx, rax, f), mix(self.cz, raz, f), sax, saz);
                vx_acc += self.vel_x / subs as f32;
                vz_acc += self.vel_z / subs as f32;
            }
            self.vel_x = vx_acc;
            self.vel_z = vz_acc;
        } else if self.fetch_phase == FetchPhase::InterceptCatch {
            let dog_x = self.hq_x(self.ox);
            let dog_y = self.jq_y(self.oz);
            let want = (self.ball_pos.0 - dog_x).atan2((self.ball_pos.1 - dog_y) / W_ELEV);
            let qa = wrap_angle(want - self.yaw);
            self.yaw = wrap_angle(self.yaw + qa.clamp(-14.0 * t, 14.0 * t));
            self.target_yaw = self.yaw;
            self.vel_x = 0.0;
            self.vel_z = 0.0;
            self.yaw_v = 0.0;
        } else {
            self.vel_x = 0.0;
            self.vel_z = 0.0;
            self.yaw_v *= (-t / 0.05).exp();
        }
        self.clamp_origin_in_screen();
        self.cx = rax;
        self.cz = raz;

        let (ba, d) = self.yaw.sin_cos();
        let wa = ba.hypot(d * 0.72);
        let fwd_v = self.vel_x * ba + self.vel_z * d;
        let sp_mag = self.vel_x.hypot(self.vel_z);
        let eff = fwd_v.hypot(0.45 * (self.vel_x * d - self.vel_z * ba));
        self.speed_sm += (eff - self.speed_sm) * (1.0 - (-t / 0.045).exp());

        if let Some(q) = self.swat_after_dash.as_ref() {
            let rem = self.ground_distance() - REACH;
            let eta = self.dash.as_ref().map(|ds| rem / ds.v.max(1.0)).unwrap_or(0.0);
            if self.dash.is_none() || eta < 0.07 {
                let btns: Vec<MouseButton> = q.iter().copied().collect();
                self.swat_after_dash = None;
                for b in btns {
                    self.queue_swat(b);
                }
            }
        }

        let na = self.speed_sm * wa;
        if self.clip == ClipId::Idle {
            let prev_g = self.gait;
            if self.grab.is_some() && self.gait == ClipId::Run {
                self.gait = ClipId::Walk;
            }
            self.walk_off_t = if na < WALK_OFF { self.walk_off_t + t } else { 0.0 };
            if self.gait == ClipId::Run {
                if na < RUN_OFF {
                    self.gait = if na < WALK_ON { ClipId::Idle } else { ClipId::Walk };
                }
            } else if na > RUN_ON && self.grab.is_none() {
                self.run_on_t += t;
                if self.run_on_t > 0.07 * (1.0 - ss(190.0, 290.0, na)) {
                    self.gait = ClipId::Run;
                }
            } else if self.gait == ClipId::Walk {
                if self.walk_off_t > 0.05 {
                    self.gait = ClipId::Idle;
                }
            } else if na > WALK_ON && self.turn_to.is_none() {
                self.gait = ClipId::Walk;
            }
            if na <= RUN_ON {
                self.run_on_t = 0.0;
            }
            if self.gait != prev_g {
                if self.gait == ClipId::Idle {
                    self.idle_t = 0.0;
                    self.set_trans(0.17);
                } else {
                    self.gait_t = self.match_gait_phase(self.gait);
                    self.set_trans(if prev_g == ClipId::Idle { 0.13 } else { 0.11 });
                }
            }
            if self.gait == ClipId::Idle {
                self.idle_t += t / ClipId::Idle.duration();
            }
        }

        let mut stretch = 1.0f32;
        let mut cq_hop = 0.0f32;
        if self.clip == ClipId::Idle && self.gait != ClipId::Idle {
            let is_run = self.gait == ClipId::Run;
            let info = if is_run { &self.gait_run } else { &self.gait_walk };
            let eff_stride = if self.pet.is_dog() && !is_run {
                crate::pose::DOG_WALK_STRIDE
            } else {
                info.stride
            };
            let max_rate = if is_run { RUN_RATE } else { WALK_RATE };
            let ease = if is_run { EASE_RUN } else { EASE_WALK };
            let max_st = if self.pet.is_dog() && !is_run {
                1.18
            } else {
                mix(STRETCH_0, STRETCH_1, d.powi(4))
            };
            stretch = (self.speed_sm / (eff_stride * ease)).clamp(1.0, max_st);
            let mut rate = (if fwd_v.abs() > 0.4 * sp_mag { fwd_v } else { 0.0 }) / (eff_stride * stretch);
            let dq = max_rate * 1.02;
            let bq = if is_run { ss(1.0, 1.25, rate.abs() / dq) } else { 0.0 };
            if is_run && bq > 0.0 {
                let nq = (rate.abs() / dq).clamp(1.0, 4.0);
                let air = info.air_at(self.gait_t);
                rate = rate.signum() * if air >= 0.0 {
                    mix(dq, 2.7, ss(1.0, 2.0, nq))
                } else {
                    dq * mix(1.0, 1.45, ss(1.0, 2.0, nq))
                };
                cq_hop = if air >= 0.0 { (PI * air).sin() * 9.0 * ss(1.0, 2.4, nq) } else { 0.0 };
            } else {
                rate = rate.clamp(-dq, dq);
            }
            if is_run && rate.abs() < 1.6 {
                rate = if rate < -0.3 { rate } else { 1.6 };
            }
            self.gait_t = frac(self.gait_t + rate * t);
        }
        self.gallop_y += (cq_hop - self.gallop_y) * (1.0 - (-t / 0.03).exp());

        if self.clip == ClipId::Idle
            && self.swat.is_none()
            && self.swat_after_dash.is_none()
            && self.dash.is_none()
            && self.turn_to.is_none()
            && self.hold == 0.0
            && self.gait == ClipId::Idle
            && calm_idle
            && self.still_s > SIT_AFTER
        {
            self.switch_clip(ClipId::Sit, 0.34, 0.0);
        }

        let mut pose = if self.clip == ClipId::Idle {
            if self.gait == ClipId::Idle {
                sample_clip_for(self.pet, ClipId::Idle, frac(self.idle_t), self.yaw)
            } else {
                let mut p = sample_clip_for(self.pet, self.gait, self.gait_t, self.yaw);
                if stretch > 1.0 {
                    let dog_walk_mids = [18.5f32, 18.5, -18.0, -18.0];
                    let mid = if self.gait == ClipId::Run {
                        &self.gait_run.mid
                    } else if self.pet.is_dog() {
                        &dog_walk_mids
                    } else {
                        &self.gait_walk.mid
                    };
                    for leg in 0..4 {
                        let lp = p.leg_mut(leg);
                        lp.z = mid[leg] + (lp.z - mid[leg]) * stretch;
                    }
                }
                p
            }
        } else {
            let ph = if self.clip.loops() { frac(self.clip_t) } else { self.clip_t.min(1.0) };
            sample_clip_for(self.pet, self.clip, ph, self.yaw)
        };

        let mut active_paws = self.apply_swat(&mut pose, t);

        if self.pet.is_dog() {
            if self.fetch_phase == FetchPhase::Pant && self.clip == ClipId::Sploot {
                let heave = 0.5 + 0.5 * ((now as f32) * 0.022).sin();
                pose.fx.zzz = 0.0;
                pose.tongue = 0.84 + 0.16 * heave;
                pose.eyes.open = 0.72;
                pose.eyes.happy = 0.35;
                pose.chest.y += 1.8 * heave;
                pose.head.y += 1.6 * heave;
                pose.head.pitch = 6.0 * DEG - 5.0 * DEG * heave;
                pose.tail.side = 16.0 * DEG * ((now as f32) * 0.008).sin();
            }
            if self.fetch_phase == FetchPhase::CatchHold {
                pose.fx.hearts = 1.0;
                pose.tail.side = 70.0 * DEG * (self.fetch_t * 28.0).sin();
            } else if self.fetch_phase == FetchPhase::DropWait || (self.mouse_holding_ball && now >= self.lazy_until_ms) {
                pose.tail.lift = 82.0 * DEG;
                pose.tail.side = 76.0 * DEG * ((now as f32) * 0.020).sin();
                pose.eyes.open = 1.12;
            } else if self.ball_play_mode && self.fetch_phase == FetchPhase::Idle && now >= self.lazy_until_ms {
                pose.tail.lift = 74.0 * DEG;
                pose.tail.side = 48.0 * DEG * ((now as f32) * 0.014).sin();
            }
            if self.clip == ClipId::BellyUp && self.belly_rub > 0.02 {
                let br = self.belly_rub;
                pose.eyes.happy = mix(pose.eyes.happy, 1.0, br);
                pose.eyes.open *= 1.0 - 0.85 * br;
                pose.fx.hearts = br;
                pose.fx.purr = br;
                pose.tongue = pose.tongue.max(0.55 * br);
                let kick = ((now as f32) * 0.024).sin();
                pose.leg_bl.y += 4.5 * br * kick;
                pose.leg_br.y -= 4.5 * br * kick;
                pose.tail.side = 70.0 * DEG * ((now as f32) * 0.022).sin();
            }
        }

        // Blend `Stretch` yarn-grab pose smoothly while holding the yarn ball.
        if let Some(ref mut g) = self.grab {
            self.still_s = 0.0;
            let near = self.dash.is_none() && (qax - self.ox).hypot(qaz - self.oz) < REACH + 34.0;
            g.t += t;
            let tgt = if g.on && near && self.clip == ClipId::Idle { 1.0 } else { 0.0 };
            g.g += (tgt - g.g) * (1.0 - (-t / 0.075).exp());
            if self.clip == ClipId::SpinFall || (!g.on && g.g < 0.01) {
                self.grab = None;
            } else {
                let uq = stretch_at_for(self.pet, frac(g.t / ClipId::Stretch.duration()), g.height);
                let pa = g.g;
                pose.pelvis.x = mix(pose.pelvis.x, uq.pelvis.x, pa * 0.85);
                pose.pelvis.y = mix(pose.pelvis.y, uq.pelvis.y, pa * 0.85);
                pose.pelvis.z = mix(pose.pelvis.z, uq.pelvis.z, pa * 0.85);
                pose.pelvis.roll = mix(pose.pelvis.roll, uq.pelvis.roll, pa * 0.85);
                pose.chest.x = mix(pose.chest.x, uq.chest.x, pa * 0.9);
                pose.chest.y = mix(pose.chest.y, uq.chest.y, pa * 0.9);
                pose.chest.z = mix(pose.chest.z, uq.chest.z, pa * 0.9);
                pose.chest.roll = mix(pose.chest.roll, uq.chest.roll, pa * 0.9);
                pose.head.x = mix(pose.head.x, uq.head.x, pa * 0.9);
                pose.head.y = mix(pose.head.y, uq.head.y, pa * 0.9);
                pose.head.z = mix(pose.head.z, uq.head.z, pa * 0.9);
                pose.head.yaw = mix(pose.head.yaw, uq.head.yaw, pa * 0.9);
                pose.head.pitch = mix(pose.head.pitch, uq.head.pitch, pa * 0.9);
                pose.head.roll = mix(pose.head.roll, uq.head.roll, pa * 0.9);
                pose.ear_l.pitch = mix(pose.ear_l.pitch, uq.ear_l.pitch, pa);
                pose.ear_l.splay = mix(pose.ear_l.splay, uq.ear_l.splay, pa);
                pose.ear_r.pitch = mix(pose.ear_r.pitch, uq.ear_r.pitch, pa);
                pose.ear_r.splay = mix(pose.ear_r.splay, uq.ear_r.splay, pa);
                pose.tail.lift = mix(pose.tail.lift, uq.tail.lift, pa * 0.9);
                pose.tail.side = mix(pose.tail.side, uq.tail.side, pa * 0.9);
                pose.tail.curl_up = mix(pose.tail.curl_up, uq.tail.curl_up, pa * 0.9);
                pose.tail.curl_side = mix(pose.tail.curl_side, uq.tail.curl_side, pa * 0.9);
                pose.leg_bl.z -= 5.0 * pa;
                pose.leg_br.z -= 5.0 * pa;
                for li in [0usize, 1] {
                    let ul = uq.leg(li);
                    let pl = pose.leg_mut(li);
                    pl.x = mix(pl.x, ul.x, pa);
                    pl.y = mix(pl.y, ul.y, pa);
                    pl.z = mix(pl.z, ul.z, pa);
                    pl.curl = mix(pl.curl, ul.curl, pa);
                }
                if self.swat.is_none() && pa > 0.02 {
                    active_paws = [true, true, false, false];
                }
            }
        }

        if let Some(ref mut m) = self.meow {
            m.t += t / ClipId::Meow.duration();
            m.clock += t;
            m.loud += (m.to - m.loud) * (1.0 - (-t / 0.05).exp());
            self.still_s = self.still_s.min(0.1);
            if m.t >= 1.0 || self.clip == ClipId::SpinFall {
                self.meow = None;
            } else {
                scream(&mut pose, meow_at(m.t), m.loud, m.clock);
            }
        }

        // Quintic smooth transition across all pose channels.
        let mut xq = pose.to_array();
        if let Some(ref mut tr) = self.trans {
            if tr.fresh {
                tr.fresh = false;
                for i in 0..N_CHANNELS {
                    let mut cq = self.cur_ch[i] - xq[i];
                    let mut dq = self.cur_ch[i] - self.prev_ch[i];
                    if PetPose::is_angle_channel(i) {
                        cq = wrap_angle(cq);
                        dq = wrap_angle(dq);
                    }
                    dq /= self.last_dt.max(0.001);
                    let nq = 3.0 * cq.abs() / tr.dur;
                    self.delta_ch[i] = cq;
                    self.vel_ch[i] = if dq * cq > 0.0 {
                        dq.signum() * dq.abs().min(nq * 0.5)
                    } else {
                        dq.signum() * dq.abs().min(nq)
                    };
                }
            }
            tr.t += t;
            let (h0, h1) = quintic(tr.dur, tr.t);
            let (t0, t1) = quintic(tr.dur * 1.6, tr.t);
            for i in 0..N_CHANNELS {
                let (a, b) = if matches!(PetPose::part_of_channel(i), crate::pose::PartLag::Tail) { (t0, t1) } else { (h0, h1) };
                xq[i] += self.delta_ch[i] * a + self.vel_ch[i] * b;
            }
            pose.apply_array(&xq);
            pose.fx.zzz = clamp01(pose.fx.zzz);
            pose.fx.hearts = clamp01(pose.fx.hearts);
            pose.fx.stars = clamp01(pose.fx.stars);
            pose.fx.impact_l = clamp01(pose.fx.impact_l);
            pose.fx.impact_r = clamp01(pose.fx.impact_r);
            pose.fx.purr = clamp01(pose.fx.purr);
            pose.fx.meow = clamp01(pose.fx.meow);
            pose.fx.loud = clamp01(pose.fx.loud);
            pose.tongue = clamp01(pose.tongue);
            pose.eyes.open = clamp01(pose.eyes.open);
            pose.eyes.happy = clamp01(pose.eyes.happy);
            pose.eyes.dizzy = clamp01(pose.eyes.dizzy);
            let no_roll = pose.root.roll == 0.0;
            for leg in 0..4 {
                let lp = pose.leg_mut(leg);
                lp.curl = clamp01(lp.curl);
                if no_roll {
                    lp.y = lp.y.max(0.0);
                }
            }
            if tr.t >= tr.dur * 1.6 {
                self.trans = None;
            }
        }
        self.prev_ch = self.cur_ch;
        self.cur_ch = xq;
        self.last_dt = t;

        if matches!(self.clip, ClipId::Sleep | ClipId::Sploot | ClipId::SpinFall | ClipId::Purr360) {
            self.fx_phase = pose.fx.phase;
        } else {
            self.fx_phase = frac(self.fx_phase + t * 0.35);
            pose.fx.phase = self.fx_phase;
        }
        if self.clip == ClipId::SpinFall {
            self.eye_phase = pose.eyes.phase;
        } else {
            pose.eyes.phase = self.eye_phase;
        }

        pose.spinner_alpha = 0.0;
        pose.spinner_phase = 0.0;

        self.apply_inertia(&mut pose, t, sax, saz, qax, qaz);
        self.wake_hop = (self.wake_hop - t / 0.3).max(0.0);
        let turn_hop = 4.5 * ss(9.0, 15.0, self.yaw_v.abs()) * if self.clip == ClipId::Idle { 1.0 } else { 0.0 };
        let hop = self.gallop_y + 11.0 * (PI * self.wake_hop).sin() + turn_hop;
        if hop > 0.0 {
            pose.root.y += hop;
            pose.shadow_scale *= 1.0 - 0.012 * hop;
            pose.shadow_alpha *= 1.0 - 0.015 * hop;
        }
        if self.pet.is_dog() && self.head_shake_t > 0.0 {
            self.head_shake_t = (self.head_shake_t - t).max(0.0);
            let k = 1.0 - self.head_shake_t / 0.55;
            let env = (PI * k).sin().max(0.0).powf(1.2);
            let osc = (TAU * 3.0 * k).sin();
            pose.head.roll += 15.0 * DEG * env * osc;
            pose.head.yaw += 11.0 * DEG * env * osc;
            pose.chest.roll += 4.5 * DEG * env * (TAU * 3.0 * k - 0.5).sin();
            pose.ear_l.splay += 18.0 * DEG * env * (0.55 - 0.5 * osc);
            pose.ear_r.splay += 18.0 * DEG * env * (0.55 + 0.5 * osc);
            pose.ear_l.pitch += 16.0 * DEG * env * (0.45 - 0.55 * osc);
            pose.ear_r.pitch += 16.0 * DEG * env * (0.45 + 0.55 * osc);
            pose.eyes.open *= 1.0 - 0.75 * env;
        }
        if self.pet.is_dog() {
            let head_y_now = pose.root.y + pose.head.y;
            let vy = if self.prev_head_y == 0.0 {
                0.0
            } else {
                ((head_y_now - self.prev_head_y) / t.max(1e-3)).clamp(-220.0, 220.0)
            };
            self.prev_head_y = head_y_now;
            let target = (-vy * 0.0028 + hop * 0.025).clamp(-0.22, 0.72);
            let dt_sub = t.min(0.05) * 0.5;
            for _ in 0..2 {
                let acc = (target - self.ear_bounce_y) * 190.0 - self.ear_bounce_v * 14.0;
                self.ear_bounce_v += acc * dt_sub;
                self.ear_bounce_y = (self.ear_bounce_y + self.ear_bounce_v * dt_sub).clamp(-0.22, 0.75);
            }
            pose.ear_l.pitch += self.ear_bounce_y;
            pose.ear_r.pitch += self.ear_bounce_y;
        }
        self.apply_feet(&mut pose, t, active_paws, hop);
        pose.root.yaw += self.yaw;

        let active_clip = if self.clip == ClipId::SpinFall {
            ClipId::SpinFall
        } else if let Some(ref sw) = self.swat {
            match sw.side {
                MouseButton::Left => ClipId::PawLeft,
                MouseButton::Right => ClipId::PawRight,
                MouseButton::Middle => ClipId::PawBoth,
            }
        } else if self.grab.as_ref().is_some_and(|g| g.on) {
            ClipId::Stretch
        } else if self.meow.is_some() {
            ClipId::Meow
        } else if matches!(self.clip, ClipId::Purr360 | ClipId::Roll) {
            self.clip
        } else if self.clip == ClipId::Idle {
            if self.turn_to.is_some() { ClipId::Walk } else { self.gait }
        } else {
            self.clip
        };

        let prev_clip = self.last_reported_clip;
        self.last_reported_clip = active_clip;
        let hit = self.pending_hit.take();
        let meow_fired = self.pending_meow.take();
        let mouth_ball = if self.ball_in_mouth {
            let snout_fwd = pose.head.z * 0.85 + pose.chest.z * 0.15 + 20.0;
            let mx = self.hq_x(self.ox + pose.root.x + snout_fwd * self.yaw.sin());
            let m_depth_y = self.jq_y(self.oz + pose.root.z + snout_fwd * self.yaw.cos());
            let my = (pose.head.y - 22.0).max(6.0) * self.scale;
            Some((mx, m_depth_y, my))
        } else {
            None
        };
        let ball_drop = self.pending_ball_drop.take();
        let belly_rub_active = self.pet.is_dog() && self.clip == ClipId::BellyUp && self.belly_rub > 0.15;
        let catch_fired = std::mem::take(&mut self.pending_catch_sfx);
        let pant_breath_fired = std::mem::take(&mut self.pending_pant_sfx);
        let scratch_tap_fired = std::mem::take(&mut self.pending_scratch_tap);
        let grip = self.grab.as_ref().filter(|g| g.g > 0.02).map(|g| {
            (self.hq_x(g.x), self.jq_y(g.z), g.g, g.on)
        });

        ControllerFrame {
            pose,
            x: self.hq_x(self.ox),
            y: self.jq_y(self.oz),
            scale: self.scale,
            clip: active_clip,
            prev_clip,
            hit,
            meow_fired,
            grip,
            hotspot: (self.ptr_x, self.ptr_y),
            yaw: self.yaw,
            mouth_ball,
            ball_drop,
            belly_rub_active,
            catch_fired,
            pant_breath_fired,
            scratch_tap_fired,
        }
    }

    fn apply_swat(&mut self, pose: &mut PetPose, t: f32) -> [bool; 4] {
        let mut active = [false; 4];
        let Some(ref mut sw) = self.swat else {
            return active;
        };
        let sw_clip = match sw.side {
            MouseButton::Left => ClipId::PawLeft,
            MouseButton::Right => ClipId::PawRight,
            MouseButton::Middle => ClipId::PawBoth,
        };
        let spd = if !self.swat_q.is_empty() { 1.7 } else { 1.0 };
        sw.t += t / sw_clip.duration() * if sw.t < PAW_HIT { spd } else { spd * 1.25 };
        if sw.t >= PAW_HIT && !sw.hit {
            sw.hit = true;
            sw.hx = self.cx;
            sw.hz = self.cz;
            self.pending_hit = Some((sw.side, self.ptr_x, self.ptr_y));
        }
        if !self.swat_q.is_empty() && sw.hit && sw.t > PAW_HIT + 0.08 {
            let nxt = self.swat_q.pop_front().unwrap();
            *sw = SwatState { side: nxt, t: 0.1, hit: false, chained: true, hx: 0.0, hz: 0.0, mv: None };
            self.trans = Some(Transition { dur: 0.07, t: 0.0, fresh: true });
        }
        if sw.t >= 1.0 {
            self.swat = None;
            self.still_s = 0.0;
            return active;
        }
        let u = sample_clip_for(self.pet, sw_clip, sw.t, self.yaw);
        let d = sample_clip_for(self.pet, sw_clip, 0.0, self.yaw);
        let k = if self.gait == ClipId::Idle { 0.0 } else { 1.0 };
        let mv = match sw.mv {
            None => k,
            Some(prev) => prev + (k - prev) * (1.0 - (-t / 0.05).exp()),
        };
        sw.mv = Some(mv);
        let n = (if sw.chained { 1.0 } else { ss(0.0, 0.1, sw.t) }) * (1.0 - ss(0.76, 1.0, sw.t));
        match sw.side {
            MouseButton::Left => active[0] = true,
            MouseButton::Right => active[1] = true,
            MouseButton::Middle => { active[0] = true; active[1] = true; }
        }
        let ua = u.to_array();
        let da = d.to_array();
        let mut pa = pose.to_array();
        for ch in 0..N_CHANNELS {
            // Skip shadow channels
            if ch == 55 || ch == 56 {
                continue;
            }
            let leg_idx = match ch {
                26..=29 => Some(0usize),
                30..=33 => Some(1),
                34..=37 => Some(2),
                38..=41 => Some(3),
                _ => None,
            };
            if let Some(li) = leg_idx {
                if active[li] {
                    pa[ch] = mix(pa[ch], ua[ch], n);
                } else {
                    pa[ch] += (ua[ch] - da[ch]) * (1.0 - mv);
                }
            } else {
                let oa = match ch {
                    57..=64 => 1.0,
                    8..=11 => 1.0 - 0.55 * mv,
                    0..=7 => 1.0 - 0.6 * mv,
                    12..=15 => 1.0 - 0.3 * mv,
                    _ => 1.0 - 0.15 * mv,
                };
                pa[ch] += (ua[ch] - da[ch]) * oa;
            }
        }
        pose.apply_array(&pa);
        pose.fx.phase = u.fx.phase;
        active
    }

    fn apply_inertia(&mut self, pose: &mut PetPose, t: f32, sax: f32, saz: f32, qax: f32, qaz: f32) {
        let idle_now = self.clip == ClipId::Idle;
        let tw = if idle_now { 1.0 } else if matches!(self.clip, ClipId::Sit | ClipId::Loading) { 0.25 } else { 0.0 };
        self.lk_w += (tw - self.lk_w) * (1.0 - (-t / 0.09).exp());
        let n = t * 0.25;
        for _ in 0..4 {
            self.in_vx += (self.vel_x - self.in_vx) * (1.0 - (-n / 0.03).exp());
            self.in_vz += (self.vel_z - self.in_vz) * (1.0 - (-n / 0.03).exp());
            self.in_ax += ((self.in_vx - self.in_tx) * 300.0 - self.in_ax * 17.0) * n;
            self.in_az += ((self.in_vz - self.in_tz) * 300.0 - self.in_az * 17.0) * n;
            self.in_tx += self.in_ax * n;
            self.in_tz += self.in_az * n;
            self.tw_v += ((self.yaw_v.clamp(-9.0, 9.0) * 0.075 - self.tw_x) * 210.0 - self.tw_v * 13.0) * n;
            self.tw_x += self.tw_v * n;
        }
        let (sy, cy) = self.yaw.sin_cos();
        let ox = self.in_tx - self.in_vx;
        let oz = self.in_tz - self.in_vz;
        let qa = self.lk_w;
        let aa = soft_cap((ox * sy + oz * cy) * 0.02, 6.0) * qa;
        let sa = soft_cap((ox * cy - oz * sy) * 0.016, 4.0) * qa;
        pose.pelvis.z += aa * 0.4;
        pose.chest.z += aa * 0.8;
        pose.head.z += aa * 1.35;
        pose.head.y -= aa.abs() * 0.3;
        pose.chest.y -= aa.abs() * 0.15;
        pose.head.pitch += aa * 0.022;
        pose.pelvis.x += sa * 0.3;
        pose.chest.x += sa * 0.6;
        pose.head.x += sa * 1.1;
        pose.head.roll -= sa * 0.02;
        pose.ear_l.pitch += (-aa).max(0.0) * 0.02;
        pose.ear_r.pitch += (-aa).max(0.0) * 0.02;
        let ra = soft_cap(self.tw_x, 0.75) * qa;
        pose.tail.side -= ra * 0.6;
        pose.tail.curl_side -= ra * 1.5;
        pose.tail.curl_up += soft_cap(aa * 0.05, 0.3);

        let lx = qax + sax * LOOK - self.ox;
        let lz = qaz + saz * LOOK - self.oz;
        let ld = lx.hypot(lz);
        let (mut wy, mut ex, mut ey) = (0.0f32, 0.0f32, 0.0f32);
        if idle_now && ld > 0.5 * REACH {
            let sa = wrap_angle(lx.atan2(lz) - self.yaw);
            wy = sa.clamp(-0.85, 0.85) * if sa.abs() > 2.6 { 0.3 } else { 1.0 };
            ex = (sa * 1.4).clamp(-1.0, 1.0);
            ey = -((REACH - ld) / REACH).clamp(0.0, 0.6) - if self.swat.is_some() { 0.35 } else { 0.0 };
        }
        let na = 1.0 - (-t / 0.055).exp();
        self.lk_yaw += (wy * 0.8 - self.lk_yaw) * na;
        self.lk_ex += (ex - self.lk_ex) * na;
        self.lk_ey += (ey - self.lk_ey) * na;
        pose.head.yaw += self.lk_yaw * qa;
        pose.head.roll -= self.lk_yaw * 0.12 * qa;
        pose.eyes.look_x = (pose.eyes.look_x + self.lk_ex * qa).clamp(-1.0, 1.0);
        pose.eyes.look_y = (pose.eyes.look_y + self.lk_ey * qa).clamp(-1.0, 1.0);
    }

    fn apply_feet(&mut self, pose: &mut PetPose, t: f32, active: [bool; 4], hop: f32) {
        let u = self.yaw + pose.root.yaw;
        let (su, cu) = u.sin_cos();
        let kx = self.ox + pose.root.x;
        let kz = self.oz + pose.root.z;
        let grounded_clip = matches!(self.clip, ClipId::Idle | ClipId::Sit | ClipId::Loading);
        let free = hop > 1.2 || !grounded_clip;
        let quiet = self.speed_sm < 14.0 && self.yaw_v.abs() < 0.6;
        let sp = self.vel_x.hypot(self.vel_z * JQ) + self.yaw_v.abs() * 20.0;
        let aa = (0.17 - sp * 2e-4).clamp(0.09, 0.17);
        let mut stepping_cnt = 0usize;
        let mut errs: Vec<(f32, usize)> = Vec::with_capacity(4);

        for idx in 0..4 {
            let lp = pose.leg(idx);
            let ia = kx + lp.x * cu + lp.z * su;
            let na = kz - lp.x * su + lp.z * cu;
            let fs = self.feet[idx].get_or_insert(FootState {
                x: ia, z: na, y: lp.y, bx: ia, bz: na, rx: 0.0, rz: 0.0, h: 0.0, curl: lp.curl, down: true,
                step_u: 0.0, step_dur: aa, step_x: ia, step_z: na, step_h: 0.0, step_tx: None, step_tz: None, stepping: false,
            });
            fs.bx = ia;
            fs.bz = na;
            fs.curl = lp.curl;
            if free || lp.y > 0.9 || active[idx] {
                fs.stepping = false;
                fs.down = false;
                let va = (-t / if active[idx] { 0.03 } else if free { 0.05 } else { 0.04 }).exp();
                fs.rx *= va;
                fs.rz *= va;
                fs.h *= va;
            } else if fs.stepping {
                stepping_cnt += 1;
                fs.step_u = (fs.step_u + t / fs.step_dur).min(1.0);
                let sq = ss(0.0, 1.0, fs.step_u);
                let ov = if fs.step_tx.is_none() { 1.0 } else { 1.0 - ss(0.35, 0.7, fs.step_u) };
                let gv = ia + (self.vel_x * fs.step_dur * 0.6).clamp(-14.0, 14.0);
                let pv = na + (self.vel_z * fs.step_dur * 0.6).clamp(-14.0, 14.0);
                let tx = if ov == 1.0 { gv } else { mix(fs.step_tx.unwrap_or(gv), gv, ov) };
                let tz = if ov == 1.0 { pv } else { mix(fs.step_tz.unwrap_or(pv), pv, ov) };
                fs.step_tx = Some(tx);
                fs.step_tz = Some(tz);
                fs.rx = mix(fs.step_x, tx, sq) - ia;
                fs.rz = mix(fs.step_z, tz, sq) - na;
                fs.h = fs.step_h * (PI * fs.step_u).sin();
                fs.curl = fs.curl.max(0.5 * (PI * fs.step_u).sin());
                if fs.step_u >= 1.0 {
                    fs.stepping = false;
                    fs.down = true;
                    fs.h = 0.0;
                }
            } else {
                if fs.down {
                    fs.rx = fs.x - ia;
                    fs.rz = fs.z - na;
                } else {
                    fs.down = true;
                }
                fs.h *= (-t / 0.03).exp();
                errs.push((fs.rx.hypot(fs.rz * JQ), idx));
            }
        }
        errs.sort_by(|a, b| b.0.total_cmp(&a.0));
        let ca = if quiet && self.gait == ClipId::Idle { SETTLE_AT } else { STEP_AT };
        let d_lim = STEP_MAX * if self.gait == ClipId::Run { 1.4 } else { 1.0 };
        for (err, idx) in errs {
            let pair_idx = idx ^ 1;
            let pair_stepping = self.feet[pair_idx].is_some_and(|f| f.stepping);
            if err > d_lim || (err > ca && stepping_cnt < 2 && !pair_stepping) {
                if let Some(ref mut fs) = self.feet[idx] {
                    fs.stepping = true;
                    fs.step_u = 0.0;
                    fs.step_dur = if err > d_lim { aa * 0.75 } else { aa };
                    fs.step_x = fs.x;
                    fs.step_z = fs.z;
                    fs.step_h = (3.0 + err * 0.35).clamp(3.0, 9.0);
                    fs.step_tx = None;
                    fs.step_tz = None;
                    stepping_cnt += 1;
                }
            }
        }

        let active_cnt = active.iter().filter(|&&a| a).count() as f32;
        for idx in 0..4 {
            let Some(ref mut fs) = self.feet[idx] else { continue };
            let mut nx = fs.bx + fs.rx;
            let mut nz = fs.bz + fs.rz;
            if active[idx] {
                if let Some(ref mut g) = self.grab {
                    if self.swat.is_none() {
                        let (sa, ca) = self.yaw.sin_cos();
                        let pv = g.g;
                        let mut ex = self.cx - (self.ox + REACH * sa);
                        let mut ez = self.cz - (self.oz + REACH * ca);
                        let el = ex.hypot(ez);
                        if el > 26.0 {
                            ex *= 26.0 / el;
                            ez *= 26.0 / el;
                        }
                        g.x = self.ox + REACH * sa + ex;
                        g.z = self.oz + REACH * ca + ez;
                        nx += ex * pv;
                        nz += ez * pv;
                        pose.chest.x += (ex * ca - ez * sa) * 0.15 * pv;
                        pose.chest.z += (ex * sa + ez * ca) * 0.15 * pv;
                    }
                } else if let Some(ref sw) = self.swat {
                    let sw_clip = match sw.side {
                        MouseButton::Left => ClipId::PawLeft,
                        MouseButton::Right => ClipId::PawRight,
                        MouseButton::Middle => ClipId::PawBoth,
                    };
                    let gv = sample_clip_for(self.pet, sw_clip, PAW_HIT, self.yaw).leg(idx);
                    let pv_x = if active_cnt > 1.0 { 0.0 } else { gv.x };
                    let pv_z = gv.z + 1.8;
                    let ev = 0.25 / active_cnt.max(1.0);
                    let nq = ss(0.12, PAW_HIT, sw.t) * (1.0 - ss(0.56, 0.86, sw.t));
                    let (sa, ca) = self.yaw.sin_cos();
                    let cq = if sw.hit { sw.hx } else { self.cx };
                    let dq = if sw.hit { sw.hz } else { self.cz };
                    let mut nqx = cq - (self.ox + pv_x * ca + pv_z * sa);
                    let mut nqz = dq - (self.oz - pv_x * sa + pv_z * ca);
                    let kl = nqx.hypot(nqz);
                    if kl > 26.0 {
                        nqx *= 26.0 / kl;
                        nqz *= 26.0 / kl;
                    }
                    let rx_p = nqx * nq;
                    let rz_p = nqz * nq;
                    nx += rx_p;
                    nz += rz_p;
                    pose.chest.x += (rx_p * ca - rz_p * sa) * ev;
                    pose.chest.z += (rx_p * sa + rz_p * ca) * ev;
                }
            }
            fs.x = nx;
            fs.z = nz;
            let lp = pose.leg_mut(idx);
            fs.y = lp.y + fs.h;
            let vx = nx - kx;
            let vz = nz - kz;
            lp.x = vx * cu - vz * su;
            lp.z = vx * su + vz * cu;
            lp.y = fs.y;
            lp.curl = fs.curl;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ground_plane_keeps_dot_in_front_of_cat_even_when_pushed_back() {
        let mut ctrl = PetController::new(500.0, 400.0, 1.16);
        // Move dot backward straight through the cat's body!
        ctrl.pointer_move(430.0, 400.0, 100.0);
        for _ in 0..80 {
            ctrl.step(0.016, false);
        }
        let d = ctrl.ground_distance();
        assert!(d > REACH * 0.65 && d < REACH * 1.4, "expected ground dist near {REACH}, got {d}");
    }

    #[test]
    fn idle_progresses_to_sit_sleep_and_wakes_on_move() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.forced_next_idle = Some(ClipId::LieDown);
        ctrl.dog_next_idle_s = 2.2;
        for _ in 0..95 {
            ctrl.step(0.02, false);
        }
        assert_eq!(ctrl.clip, ClipId::Sit);
        for _ in 0..170 {
            ctrl.step(0.02, false);
        }
        assert!(matches!(ctrl.clip, ClipId::LieDown | ClipId::Sleep));
        ctrl.handle_event(MouseEvent::Move(460, 420));
        ctrl.step(0.02, false);
        assert!(matches!(ctrl.clip, ClipId::Wake | ClipId::Idle));
    }

    #[test]
    fn volume_meow_event_sets_loudness_and_clip() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.handle_event(MouseEvent::Meow(1.0));
        let frame_loud = ctrl.step(0.02, false);
        assert_eq!(frame_loud.meow_fired, Some(1.0));
        assert_eq!(frame_loud.clip, ClipId::Meow);
        assert!(frame_loud.pose.fx.loud > 0.5);

        let mut ctrl_soft = PetController::new(400.0, 400.0, 1.16);
        ctrl_soft.handle_event(MouseEvent::Meow(0.0));
        let frame_soft = ctrl_soft.step(0.02, false);
        assert_eq!(frame_soft.meow_fired, Some(0.0));
        assert_eq!(frame_soft.clip, ClipId::Meow);
        assert!(frame_soft.pose.fx.loud < 0.5);
    }

    #[test]
    fn schnauzer_sploot_wakes_cleanly_on_move() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.forced_next_idle = Some(ClipId::Sploot);
        ctrl.dog_next_idle_s = 2.2;
        for _ in 0..260 {
            ctrl.step(0.02, false);
        }
        assert_eq!(ctrl.clip, ClipId::Sploot);
        ctrl.handle_event(MouseEvent::Move(520, 440));
        let mut last = ctrl.step(0.02, false);
        assert!(matches!(ctrl.clip, ClipId::Wake | ClipId::Idle));
        for _ in 0..60 {
            last = ctrl.step(0.02, false);
        }
        assert_eq!(last.pose.tongue, 0.0);
    }

    #[test]
    fn schnauzer_fetch_loop_pants_after_three_and_becomes_lazy() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_ball_play_mode(true);
        let mut trips = 0u8;
        while ctrl.fetch_phase != FetchPhase::Pant && trips < 6 {
            let bx = 1600.0 + trips as f32 * 10.0;
            let by = 400.0;
            ctrl.update_ball_state(bx, by, 0.0, 0.0, 0.0);
            ctrl.update_ball_landing(bx, by, 0.0, 0.0);
            ctrl.on_ball_thrown(bx, by, 0.0, 0.0);
            assert_eq!(ctrl.fetch_phase, FetchPhase::Chase);
            let mut dropped = false;
            for _ in 0..800 {
                let f = ctrl.step(0.02, false);
                if f.ball_drop.is_some() {
                    dropped = true;
                    trips += 1;
                    break;
                }
            }
            assert!(dropped, "far trip {trips} should drop ball at cursor");
        }
        assert!(
            (3..=5).contains(&trips),
            "far throws (~1200px) should tire Schnauzer in 3..=5 trips, got {trips}"
        );
        assert_eq!(ctrl.fetch_phase, FetchPhase::Pant);
        assert_eq!(ctrl.clip, ClipId::Pant);
        let mut pant_sfx = false;
        let mut max_pant_tongue = 0.0f32;
        // Move mouse 300px away: must stay continuously panting during cooldown!
        ctrl.pointer_move(700.0, 400.0, ctrl.now_ms + 16.0);
        for _ in 0..20 {
            let f = ctrl.step(0.02, false);
            max_pant_tongue = max_pant_tongue.max(f.pose.tongue);
            if f.pant_breath_fired {
                pant_sfx = true;
            }
        }
        assert!(max_pant_tongue > 0.75, "expected panting tongue out, got {max_pant_tongue}");
        assert!(pant_sfx, "expected panting SFX while resting");
        assert_eq!(ctrl.fetch_phase, FetchPhase::Pant, "must stay panting even if cursor moves away");
        assert_eq!(ctrl.clip, ClipId::Pant);

        // Advance past TIRED_SIT_BEFORE_SPLOOT_S -> flops into sploot-panting with tongue out & no Zzz!
        let mut saw_sploot_pant = false;
        for _ in 0..280 {
            let f = ctrl.step(0.02, false);
            if ctrl.clip == ClipId::Sploot && ctrl.fetch_phase == FetchPhase::Pant && f.pose.tongue > 0.80 && f.pose.fx.zzz == 0.0 && f.pose.eyes.open > 0.4 {
                saw_sploot_pant = true;
                break;
            }
        }
        assert!(saw_sploot_pant, "expected Schnauzer to flop into sploot-panting with tongue out and no Zzz");
        assert!(ctrl.now_ms < ctrl.lazy_until_ms);
        ctrl.on_ball_thrown(800.0, 400.0, 0.0, 0.0);
        assert_eq!(ctrl.fetch_phase, FetchPhase::Pant, "tired Schnauzer should ignore throws");

        // Advance past TIRED_COOLDOWN_S -> fully recovered and ready to chase again!
        for _ in 0..600 {
            ctrl.step(0.02, false);
            if ctrl.fetch_phase == FetchPhase::Idle {
                break;
            }
        }
        assert_eq!(ctrl.fetch_phase, FetchPhase::Idle);
        assert_eq!(ctrl.fetch_count, 0);
        assert_eq!(ctrl.fetch_fatigue, 0.0);
        assert!(ctrl.now_ms >= ctrl.lazy_until_ms);
        ctrl.update_ball_state(800.0, 400.0, 0.0, 0.0, 0.0);
        ctrl.update_ball_landing(800.0, 400.0, 0.0, 0.0);
        ctrl.on_ball_thrown(800.0, 400.0, 0.0, 0.0);
        assert_eq!(ctrl.fetch_phase, FetchPhase::Chase, "recovered Schnauzer should chase throws again");
    }

    #[test]
    fn schnauzer_stamina_scales_with_fetch_distance() {
        let count_trips = |dist_px: f32| -> u8 {
            let mut ctrl = PetController::new(400.0, 400.0, 1.16);
            ctrl.set_pet(PetId::Schnauzer);
            ctrl.set_ball_play_mode(true);
            let mut trips = 0u8;
            while ctrl.fetch_phase != FetchPhase::Pant && trips < 15 {
                let bx = ctrl.hq_x(ctrl.ox) + dist_px;
                let by = ctrl.jq_y(ctrl.oz);
                ctrl.update_ball_state(bx, by, 0.0, 0.0, 0.0);
                ctrl.update_ball_landing(bx, by, 0.0, 0.0);
                ctrl.on_ball_thrown(bx, by, 0.0, 0.0);
                assert_eq!(ctrl.fetch_phase, FetchPhase::Chase);
                let mut dropped = false;
                for _ in 0..900 {
                    let f = ctrl.step(0.02, false);
                    if f.ball_drop.is_some() {
                        dropped = true;
                        trips += 1;
                        break;
                    }
                }
                assert!(dropped, "trip {trips} at dist={dist_px} should complete");
            }
            assert_eq!(ctrl.fetch_phase, FetchPhase::Pant, "should tire at dist={dist_px}");
            trips
        };

        let close_trips = count_trips(160.0);
        let far_trips = count_trips(1400.0);
        assert!(
            (7..=10).contains(&close_trips),
            "close throws (~160px) should allow 7..=10 trips, got {close_trips}"
        );
        assert!(
            (3..=5).contains(&far_trips),
            "far throws (~1400px) should tire in 3..=5 trips, got {far_trips}"
        );
        assert!(close_trips > far_trips);

        // Close-range mid-air bite catches should also last 7..=10 rounds!
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_ball_play_mode(true);
        let mut catches = 0u8;
        while ctrl.fetch_phase != FetchPhase::Pant && catches < 15 {
            let dog_x = ctrl.hq_x(ctrl.ox);
            let dog_y = ctrl.jq_y(ctrl.oz);
            let mut ball = crate::yarn::YarnBall::new(0.0, 0.0, 1800.0, 1000.0, 1.16);
            ball.set_kind(crate::yarn::ToyKind::HoleyBall);
            ball.x = dog_x + 150.0;
            ball.z = dog_y / 0.374_606_6;
            ball.y = 26.0 * 1.16;
            ball.throw_with_vel(-190.0, 0.0, 320.0);
            let (lx, ldy, ta) = ball.predict_landing();
            ctrl.update_ball_state(ball.x, ball.depth_y(), ball.y, ball.vx, ball.vz);
            ctrl.update_ball_landing(lx, ldy, ta, ball.vy);
            ctrl.on_ball_thrown(ball.x, ball.depth_y(), ball.vx, ball.vz);
            assert_eq!(ctrl.fetch_phase, FetchPhase::InterceptCatch);
            let mut dropped = false;
            for _ in 0..420 {
                let dt = 0.016;
                if !ctrl.is_ball_in_mouth() {
                    ball.step(dt, false);
                }
                let (lx, ldy, ta) = ball.predict_landing();
                ctrl.update_ball_state(ball.x, ball.depth_y(), ball.y, ball.vx, ball.vz);
                ctrl.update_ball_landing(lx, ldy, ta, ball.vy);
                let f = ctrl.step(dt, false);
                if f.ball_drop.is_some() {
                    dropped = true;
                    catches += 1;
                    break;
                }
            }
            assert!(dropped, "mid-air catch round {catches} should complete");
        }
        assert!(
            (7..=10).contains(&catches),
            "close mid-air catches should allow 7..=10 rounds, got {catches}"
        );
    }

    #[test]
    fn dog_ultra_far_throw_chases_across_wide_screen_without_giving_up() {
        let mut ctrl = PetController::new(300.0, 420.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_ball_play_mode(true);

        let mut ball = crate::yarn::YarnBall::new(0.0, 0.0, 3200.0, 1200.0, 1.16);
        ball.set_kind(crate::yarn::ToyKind::HoleyBall);
        ball.x = 2700.0;
        ball.z = 420.0 / 0.374_606_6;
        ball.y = 0.0;
        ctrl.update_ball_state(ball.x, ball.depth_y(), ball.y, 0.0, 0.0);
        ctrl.update_ball_landing(ball.x, ball.depth_y(), 0.0, 0.0);
        ctrl.on_ball_thrown(ball.x, ball.depth_y(), 0.0, 0.0);
        assert_eq!(ctrl.fetch_phase, FetchPhase::Chase);

        let mut prev_pos = (ctrl.hq_x(ctrl.ox), ctrl.jq_y(ctrl.oz));
        let mut max_step = 0.0f32;
        let mut dropped = false;
        for _ in 0..900 {
            let dt = 0.016;
            if !ctrl.is_ball_in_mouth() {
                ball.step(dt, false);
            }
            ctrl.update_ball_state(ball.x, ball.depth_y(), ball.y, ball.vx, ball.vz);
            let f = ctrl.step(dt, false);
            let step_d = (f.x - prev_pos.0).hypot(f.y - prev_pos.1);
            if matches!(ctrl.fetch_phase, FetchPhase::Chase | FetchPhase::Return) {
                max_step = max_step.max(step_d);
            }
            prev_pos = (f.x, f.y);
            if f.ball_drop.is_some() {
                dropped = true;
                break;
            }
        }
        assert!(dropped, "Schnauzer should chase ultra-far 2400px throw and return it");
        assert!(max_step <= 18.0, "detected teleport jump: max_step={max_step}");
    }

    #[test]
    fn schnauzer_close_range_throw_triggers_mid_air_bite_catch() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        let dog_x = ctrl.hq_x(ctrl.ox);
        let dog_y = ctrl.jq_y(ctrl.oz);
        let mut ball = crate::yarn::YarnBall::new(0.0, 0.0, 1800.0, 1000.0, 1.16);
        ball.set_kind(crate::yarn::ToyKind::HoleyBall);
        ball.x = dog_x + 150.0;
        ball.z = dog_y / 0.374_606_6;
        ball.y = 26.0 * 1.16;
        ball.throw_with_vel(-190.0, 0.0, 320.0);
        let (lx, ldy, ta) = ball.predict_landing();
        ctrl.update_ball_state(ball.x, ball.depth_y(), ball.y, ball.vx, ball.vz);
        ctrl.update_ball_landing(lx, ldy, ta, ball.vy);
        ctrl.on_ball_thrown(ball.x, ball.depth_y(), ball.vx, ball.vz);
        assert_eq!(ctrl.fetch_phase, FetchPhase::InterceptCatch);
        let mut reared_up = false;
        let mut caught_in_air = false;
        let mut dropped = false;
        for _ in 0..420 {
            let dt = 0.016;
            if !ctrl.is_ball_in_mouth() {
                ball.step(dt, false);
            }
            let (lx, ldy, ta) = ball.predict_landing();
            ctrl.update_ball_state(ball.x, ball.depth_y(), ball.y, ball.vx, ball.vz);
            ctrl.update_ball_landing(lx, ldy, ta, ball.vy);
            let f = ctrl.step(dt, false);
            if f.clip == ClipId::MidAirCatch && f.pose.leg_fl.y > 15.0 && f.pose.leg_fr.y > 15.0 {
                reared_up = true;
            }
            if f.catch_fired {
                assert!(ball.y > 15.0, "expected catch while ball still airborne, got y={}", ball.y);
                caught_in_air = true;
            }
            if f.ball_drop.is_some() {
                dropped = true;
                break;
            }
        }
        assert!(reared_up, "Schnauzer should rear up lifting both front paws in MidAirCatch");
        assert!(caught_in_air, "Schnauzer should bite the gentle lob in mid-air before it hits the ground");
        assert!(dropped, "Schnauzer should land, run back, and spit the ball to owner");
    }

    #[test]
    fn dog_far_throw_chases_landing_and_runs_back_without_teleport() {
        let mut ctrl = PetController::new(300.0, 420.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_ball_play_mode(true);

        let mut ball = crate::yarn::YarnBall::new(0.0, 0.0, 1800.0, 1000.0, 1.16);
        ball.set_kind(crate::yarn::ToyKind::HoleyBall);
        ball.x = 340.0;
        ball.z = 420.0 / 0.374_606_6;
        ball.y = 26.0 * 1.16;
        ball.throw_with_vel(720.0, 0.0, 620.0);
        let (lx, ldy, ta) = ball.predict_landing();
        ctrl.update_ball_state(ball.x, ball.depth_y(), ball.y, ball.vx, ball.vz);
        ctrl.update_ball_landing(lx, ldy, ta, ball.vy);
        ctrl.on_ball_thrown(ball.x, ball.depth_y(), ball.vx, ball.vz);
        assert_eq!(ctrl.fetch_phase, FetchPhase::Chase);

        let mut prev_pos = (ctrl.hq_x(ctrl.ox), ctrl.jq_y(ctrl.oz));
        let mut max_step = 0.0f32;
        let mut return_frames = 0usize;
        let mut dropped = false;
        for _ in 0..750 {
            let dt = 0.016;
            if !ctrl.is_ball_in_mouth() {
                ball.step(dt, false);
            }
            let (lx, ldy, ta) = ball.predict_landing();
            ctrl.update_ball_state(ball.x, ball.depth_y(), ball.y, ball.vx, ball.vz);
            ctrl.update_ball_landing(lx, ldy, ta, ball.vy);
            let f = ctrl.step(dt, false);
            let step_d = (f.x - prev_pos.0).hypot(f.y - prev_pos.1);
            if matches!(ctrl.fetch_phase, FetchPhase::Chase | FetchPhase::Return) {
                max_step = max_step.max(step_d);
            }
            if ctrl.fetch_phase == FetchPhase::Return {
                return_frames += 1;
            }
            prev_pos = (f.x, f.y);
            if f.ball_drop.is_some() {
                dropped = true;
                break;
            }
        }
        assert!(dropped, "Schnauzer should fetch far throw and return it to owner");
        assert!(max_step <= 18.0, "detected teleport jump: max_step={max_step}");
        assert!(return_frames >= 30, "return run should be visibly animated, frames={return_frames}");
        assert_eq!(ctrl.fetch_count, 1);
    }

    #[test]
    fn schnauzer_scratch_beg_returns_to_sit_and_belly_up_purrs_when_rubbed() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.forced_next_idle = Some(ClipId::ScratchBeg);
        ctrl.dog_next_idle_s = 2.2;
        // Idle -> Sit -> ScratchBeg -> Sit (non-chaining!)
        for _ in 0..220 {
            ctrl.step(0.02, false);
        }
        assert_eq!(ctrl.clip, ClipId::ScratchBeg);
        for _ in 0..140 {
            ctrl.step(0.02, false);
        }
        assert_eq!(ctrl.clip, ClipId::Sit, "ScratchBeg should return to Sit calmly instead of chaining");
        // Now trigger BellyUp directly and rub tummy
        ctrl.switch_clip(ClipId::BellyUp, 0.1, 0.0);
        let tx = ctrl.hq_x(ctrl.ox);
        let ty = ctrl.jq_y(ctrl.oz) - 16.0 * ctrl.scale;
        let mut purred = false;
        for i in 0..40 {
            let off = if i % 2 == 0 { -16.0 } else { 16.0 };
            ctrl.pointer_move(tx + off, ty, ctrl.now_ms + 16.0);
            let f = ctrl.step(0.02, false);
            if f.belly_rub_active {
                purred = true;
            }
        }
        assert!(purred, "rubbing tummy should activate belly_rub_active purr");
        // Move far away -> wake up to Idle
        ctrl.pointer_move(tx + 240.0, ty, ctrl.now_ms + 16.0);
        ctrl.step(0.02, false);
        assert_eq!(ctrl.clip, ClipId::Idle);
    }

    #[test]
    fn schnauzer_ball_play_mode_stays_put_while_cursor_moves_and_chases_when_thrown() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_ball_play_mode(true);
        let ox0 = ctrl.ox;
        let oz0 = ctrl.oz;
        // Move cursor 350px away; in Play Ball Mode Schnauzer stays put!
        ctrl.pointer_move(750.0, 420.0, ctrl.now_ms + 16.0);
        for _ in 0..60 {
            ctrl.step(0.02, false);
        }
        assert!(
            (ctrl.ox - ox0).hypot(ctrl.oz - oz0) < 2.0,
            "Schnauzer should stay put in ball_play_mode, moved {}",
            (ctrl.ox - ox0).hypot(ctrl.oz - oz0)
        );
        // Throw ball far away -> chases, catches, returns, drops, and stays put again!
        ctrl.update_ball_state(920.0, 420.0, 0.0, 0.0, 0.0);
        ctrl.on_ball_thrown(920.0, 420.0, 0.0, 0.0);
        assert_eq!(ctrl.fetch_phase, FetchPhase::Chase);
        let mut dropped = false;
        for _ in 0..450 {
            let f = ctrl.step(0.02, false);
            if f.ball_drop.is_some() {
                dropped = true;
                break;
            }
        }
        assert!(dropped, "Schnauzer should fetch and drop ball at cursor");
        let ox1 = ctrl.ox;
        let oz1 = ctrl.oz;
        ctrl.pointer_move(250.0, 380.0, ctrl.now_ms + 16.0);
        for _ in 0..40 {
            ctrl.step(0.02, false);
        }
        assert!(
            (ctrl.ox - ox1).hypot(ctrl.oz - oz1) < 2.0,
            "Schnauzer should stay put during DropWait in ball_play_mode"
        );
        // Close-range airborne throw toward Schnauzer triggers mid-air bite catch
        let dx = ctrl.hq_x(ctrl.ox);
        let dy = ctrl.jq_y(ctrl.oz);
        ctrl.update_ball_state(dx + 160.0, dy, 30.0, -480.0, 0.0);
        ctrl.update_ball_landing(dx + 20.0, dy, 0.55, 340.0);
        ctrl.on_ball_thrown(dx + 160.0, dy, -480.0, 0.0);
        assert_eq!(ctrl.fetch_phase, FetchPhase::InterceptCatch);
    }

    #[test]
    fn schnauzer_idle_actions_are_spaced_and_randomized() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        assert!(ctrl.dog_next_idle_s >= 3.2 && ctrl.dog_next_idle_s <= 7.8);
        let mut seen = Vec::new();
        let mut prev = None;
        for _ in 0..12 {
            let next = ctrl.pick_next_dog_idle();
            assert_ne!(prev, Some(next), "consecutive idle actions must not repeat");
            prev = Some(next);
            if !seen.contains(&next) {
                seen.push(next);
            }
            ctrl.schedule_next_dog_idle();
            assert!(ctrl.dog_next_idle_s >= 3.2 && ctrl.dog_next_idle_s <= 7.8);
        }
        assert!(seen.len() >= 4, "expected variety of idle actions, saw {seen:?}");

        // HeadTilt and DogStretch must return to Sit calmly instead of chaining back-to-back.
        ctrl.switch_clip(ClipId::HeadTilt, 0.1, 0.0);
        for _ in 0..170 {
            ctrl.step(0.02, false);
        }
        assert_eq!(ctrl.clip, ClipId::Sit, "HeadTilt should return to Sit");

        ctrl.switch_clip(ClipId::DogStretch, 0.1, 0.0);
        for _ in 0..170 {
            ctrl.step(0.02, false);
        }
        assert_eq!(ctrl.clip, ClipId::Sit, "DogStretch should return to Sit");
    }

    #[test]
    fn schnauzer_dog_stretch_leads_to_play_bow_hide_and_seek() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.forced_next_idle = Some(ClipId::PlayBow);
        ctrl.dog_next_idle_s = 2.2;
        for _ in 0..220 {
            ctrl.step(0.02, false);
        }
        assert_eq!(ctrl.clip, ClipId::PlayBow);

        // Two playful dodges, then caught -> BellyUp!
        for dodge in 0..2 {
            let dx = ctrl.hq_x(ctrl.ox);
            let dy = ctrl.jq_y(ctrl.oz);
            ctrl.pointer_move(dx + 120.0, dy + 24.0, ctrl.now_ms);
            ctrl.pointer_move(dx + 12.0, dy + 8.0, ctrl.now_ms + 16.0);
            let f = ctrl.step(0.02, false);
            assert_eq!(f.meow_fired, Some(0.0), "dodge {dodge} should play soft yip");
            assert!(ctrl.peekaboo_target.is_some(), "dodge {dodge} should pick scamper target");
            let mut back_to_bow = false;
            for _ in 0..180 {
                ctrl.step(0.02, false);
                if ctrl.clip == ClipId::PlayBow {
                    back_to_bow = true;
                    break;
                }
            }
            assert!(back_to_bow, "dodge {dodge} should return to PlayBow");
        }
        let dx = ctrl.hq_x(ctrl.ox);
        let dy = ctrl.jq_y(ctrl.oz);
        ctrl.pointer_move(dx + 120.0, dy + 24.0, ctrl.now_ms);
        ctrl.pointer_move(dx + 12.0, dy + 8.0, ctrl.now_ms + 16.0);
        ctrl.step(0.02, false);
        assert_eq!(ctrl.clip, ClipId::BellyUp, "3rd approach should catch Schnauzer into BellyUp");
    }

    #[test]
    fn idle_never_shows_forehead_spinner_even_when_system_busy() {
        for pet in [PetId::Schnauzer] {
            let mut ctrl = PetController::new(400.0, 400.0, 1.16);
            ctrl.set_pet(pet);
            for _ in 0..150 {
                let frame = ctrl.step(0.02, true);
                assert_eq!(frame.pose.spinner_alpha, 0.0, "{pet:?} showed forehead spinner");
                assert_ne!(frame.clip, ClipId::Loading, "{pet:?} entered Loading clip");
            }
        }
    }

    #[test]
    fn circle_gesture_triggers_purr360_and_fast_circle_triggers_spin_fall_for_both_pets() {
        for pet in [PetId::Schnauzer] {
            // Smooth 1.25-turn circle -> Purr360
            let mut ctrl = PetController::new(400.0, 400.0, 1.16);
            ctrl.set_pet(pet);
            let mut triggered = None;
            for i in 0..32 {
                let ang = i as f32 / 24.0 * TAU;
                let t = 100.0 + i as f64 * 25.0; // ~800ms
                ctrl.pointer_move(400.0 + ang.cos() * 48.0, 400.0 + ang.sin() * 48.0, t);
                let f = ctrl.step(0.025, false);
                if f.clip == ClipId::Purr360 {
                    triggered = Some(f.clip);
                    break;
                }
            }
            assert_eq!(triggered, Some(ClipId::Purr360), "{pet:?} smooth circle should trigger Purr360");

            // Fast 1.8-turn circle -> SpinFall
            let mut ctrl2 = PetController::new(400.0, 400.0, 1.16);
            ctrl2.set_pet(pet);
            let mut spun = None;
            for i in 0..38 {
                let ang = i as f32 / 18.0 * TAU;
                let t = 100.0 + i as f64 * 16.0; // ~600ms, fast angular speed
                ctrl2.pointer_move(400.0 + ang.cos() * 92.0, 400.0 + ang.sin() * 92.0, t);
                let f = ctrl2.step(0.016, false);
                if f.clip == ClipId::SpinFall {
                    spun = Some(f.clip);
                    break;
                }
            }
            assert_eq!(spun, Some(ClipId::SpinFall), "{pet:?} fast circle should trigger SpinFall");
        }
    }

    #[test]
    fn normal_mouse_paths_do_not_false_trigger_circle_spin() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        // Straight diagonal sweep
        for i in 0..20 {
            ctrl.pointer_move(400.0 + i as f32 * 8.0, 400.0 + i as f32 * 6.0, 100.0 + i as f64 * 20.0);
            let f = ctrl.step(0.02, false);
            assert!(!matches!(f.clip, ClipId::Purr360 | ClipId::SpinFall));
        }
        // 90-degree L-turn
        for i in 0..20 {
            let (x, y) = if i < 10 {
                (560.0 + i as f32 * 10.0, 520.0)
            } else {
                (650.0, 520.0 + (i - 10) as f32 * 10.0)
            };
            ctrl.pointer_move(x, y, 600.0 + i as f64 * 20.0);
            let f = ctrl.step(0.02, false);
            assert!(!matches!(f.clip, ClipId::Purr360 | ClipId::SpinFall));
        }
    }

    #[test]
    fn gentle_and_fast_shake_trigger_purr360_and_spin_fall_on_schnauzer() {
        // Gentle back-and-forth shake -> Purr360
        let mut ctrl = PetController::new(400.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        let mut gentle_ok = false;
        let pts = [(400.0, 400.0), (445.0, 400.0), (400.0, 400.0), (445.0, 400.0), (400.0, 400.0)];
        let mut t = 100.0;
        for w in pts.windows(2) {
            for s in 1..=6 {
                let u = s as f32 / 6.0;
                t += 22.0;
                ctrl.pointer_move(mix(w[0].0, w[1].0, u), w[0].1, t);
                let f = ctrl.step(0.022, false);
                if f.clip == ClipId::Purr360 {
                    gentle_ok = true;
                }
            }
        }
        assert!(gentle_ok, "gentle shake should trigger Purr360 on Schnauzer");

        // Fast hard shake -> SpinFall
        let mut ctrl2 = PetController::new(400.0, 400.0, 1.16);
        ctrl2.set_pet(PetId::Schnauzer);
        let mut hard_ok = false;
        let hpts = [(400.0, 400.0), (490.0, 400.0), (400.0, 400.0), (490.0, 400.0), (400.0, 400.0), (490.0, 400.0)];
        let mut t2 = 100.0;
        for w in hpts.windows(2) {
            for s in 1..=4 {
                let u = s as f32 / 4.0;
                t2 += 16.0;
                ctrl2.pointer_move(mix(w[0].0, w[1].0, u), w[0].1, t2);
                let f = ctrl2.step(0.016, false);
                if f.clip == ClipId::SpinFall {
                    hard_ok = true;
                }
            }
        }
        assert!(hard_ok, "fast hard shake should trigger SpinFall on Schnauzer");
    }

    #[test]
    fn dog_ball_throw_and_fetch_end_to_end() {
        let mut ctrl = PetController::new(300.0, 400.0, 1.16);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_ball_play_mode(true);

        let mut ball = crate::yarn::YarnBall::new(0.0, 0.0, 1600.0, 1000.0, 1.16);
        ball.set_kind(crate::yarn::ToyKind::HoleyBall);
        ball.x = 360.0;
        ball.z = 400.0 / 0.374_606_6;
        ball.y = 26.0 * 1.16;
        let x0 = ball.x;

        ctrl.set_mouse_holding_ball(true);
        ctrl.set_mouse_holding_ball(false);
        ball.throw_with_vel(650.0, 120.0, 260.0);
        ctrl.on_ball_thrown(ball.x, ball.depth_y(), ball.vx, ball.vz);
        assert_eq!(ctrl.fetch_phase, FetchPhase::Chase);

        let mut saw_mouth = false;
        let mut dropped = false;
        for _ in 0..420 {
            let dt = 0.016;
            if !ctrl.is_ball_in_mouth() {
                ball.step(dt, false);
            }
            ctrl.update_ball_state(ball.x, ball.depth_y(), ball.y, ball.vx, ball.vz);
            let f = ctrl.step(dt, false);
            if let Some((mx, mdy, my)) = f.mouth_ball {
                saw_mouth = true;
                ball.set_held_in_mouth(mx, mdy, my);
            }
            if let Some((dx, ddy, dvx, dvz)) = f.ball_drop {
                dropped = true;
                ball.set_held_in_mouth(dx, ddy, 14.0 * 1.16);
                ball.throw_with_vel(dvx, dvz, 120.0);
                break;
            }
        }
        assert!(ball.x - x0 > 120.0 || saw_mouth, "ball should travel far along throw");
        assert!(saw_mouth, "Schnauzer should chase and catch the ball in her mouth");
        assert!(dropped, "Schnauzer should return the ball and drop it at cursor");
        assert_eq!(ctrl.fetch_count, 1);
        assert!(!ctrl.is_ball_in_mouth());
    }

    #[test]
    fn icon_orbit_circles_target_icon_and_finishes() {
        let mut ctrl = PetController::new(400.0, 400.0, 1.0);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_work_area(0.0, 0.0, 1920.0, 1040.0);
        let icon = IconRect { left: 420.0, top: 360.0, right: 532.0, bottom: 463.0 };
        ctrl.set_desktop_icons(vec![icon]);
        ctrl.start_icon_action(icon, IconTrick::Orbit);

        let mut min_x = f32::INFINITY;
        let mut max_x = f32::NEG_INFINITY;
        let mut min_y = f32::INFINITY;
        let mut max_y = f32::NEG_INFINITY;
        let mut finished = false;
        for _ in 0..420 {
            let f = ctrl.step(0.016, false);
            if matches!(ctrl.icon_action.map(|a| a.phase), Some(IconPhase::Orbit { .. })) {
                min_x = min_x.min(f.x);
                max_x = max_x.max(f.x);
                min_y = min_y.min(f.y);
                max_y = max_y.max(f.y);
            }
            if ctrl.icon_action.is_none() {
                finished = true;
                break;
            }
        }
        assert!(finished, "orbit should complete naturally");
        assert!(min_x < icon.center_x() - 40.0 && max_x > icon.center_x() + 40.0, "should sweep left & right of icon");
        assert!(min_y < icon.center_y() - 25.0 && max_y > icon.center_y() + 25.0, "should sweep above & below icon");
    }

    #[test]
    fn icon_hop_leaps_onto_top_perches_and_hops_down_on_move() {
        let mut ctrl = PetController::new(400.0, 500.0, 1.0);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_work_area(0.0, 0.0, 1920.0, 1040.0);
        let icon = IconRect { left: 420.0, top: 360.0, right: 532.0, bottom: 463.0 };
        ctrl.set_desktop_icons(vec![icon]);
        ctrl.start_icon_action(icon, IconTrick::Hop);

        let mut perched = false;
        let mut perch_y = 0.0;
        for _ in 0..200 {
            let f = ctrl.step(0.016, false);
            if matches!(ctrl.icon_action.map(|a| a.phase), Some(IconPhase::Perch { .. })) {
                perched = true;
                perch_y = f.y;
                break;
            }
        }
        assert!(perched, "should leap up and perch on top of icon");
        assert!((perch_y - icon.top_perch_y()).abs() < 20.0, "perch_y={perch_y} expected near {}", icon.top_perch_y());

        // Move mouse far away to interrupt perch -> should hop down smoothly, never teleport off.
        ctrl.pointer_move(900.0, 700.0, ctrl.now_ms + 16.0);
        let _ = ctrl.step(0.016, false);
        assert!(
            matches!(ctrl.icon_action.map(|a| a.phase), Some(IconPhase::HopDown { fast: true, .. })),
            "moving mouse during perch should trigger fast HopDown"
        );
        let mut finished = false;
        for _ in 0..80 {
            let _ = ctrl.step(0.016, false);
            if ctrl.icon_action.is_none() {
                finished = true;
                break;
            }
        }
        assert!(finished, "HopDown should finish cleanly");
    }

    #[test]
    fn icon_paw_stretch_picks_open_side_and_raises_front_paws() {
        let mut ctrl = PetController::new(40.0, 420.0, 1.0);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_work_area(0.0, 0.0, 1920.0, 1040.0);
        // Left-edge desktop icon: must approach from RIGHT side facing LEFT (yaw < 0).
        let icon = IconRect { left: 0.0, top: 320.0, right: 112.0, bottom: 423.0 };
        ctrl.set_desktop_icons(vec![icon]);
        ctrl.start_icon_action(icon, IconTrick::PawStretch);

        let mut max_fl_y = 0.0f32;
        let mut stretch_x = 0.0f32;
        let mut stretch_yaw = 0.0f32;
        let mut saw_stretch = false;
        let mut finished = false;
        for _ in 0..320 {
            let f = ctrl.step(0.016, false);
            if matches!(ctrl.icon_action.map(|a| a.phase), Some(IconPhase::PawStretch { .. })) {
                saw_stretch = true;
                stretch_x = f.x;
                stretch_yaw = f.yaw;
                max_fl_y = max_fl_y.max(f.pose.leg_fl.y);
            }
            if ctrl.icon_action.is_none() {
                finished = true;
                break;
            }
        }
        assert!(saw_stretch && finished, "PawStretch should run and finish cleanly");
        assert!(
            stretch_x >= icon.right + 24.0 && stretch_x <= icon.right + 36.0,
            "front paws should rest cleanly on icon outer rim (x={stretch_x}, right={})",
            icon.right
        );
        assert!(stretch_yaw < -0.5, "should face left toward icon (yaw={stretch_yaw})");
        assert!(max_fl_y > 22.0, "front paws must stay elevated (max_fl_y={max_fl_y})");
    }

    #[test]
    fn icon_disappearing_mid_action_cancels_cleanly() {
        let mut ctrl = PetController::new(400.0, 500.0, 1.0);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.set_work_area(0.0, 0.0, 1920.0, 1040.0);
        let icon = IconRect { left: 420.0, top: 360.0, right: 532.0, bottom: 463.0 };
        ctrl.set_desktop_icons(vec![icon]);
        ctrl.start_icon_action(icon, IconTrick::Hop);
        for _ in 0..200 {
            let _ = ctrl.step(0.016, false);
            if matches!(ctrl.icon_action.map(|a| a.phase), Some(IconPhase::Perch { .. })) {
                break;
            }
        }
        // Simulate a window covering the icon.
        ctrl.set_desktop_icons(Vec::new());
        assert!(matches!(ctrl.icon_action.map(|a| a.phase), Some(IconPhase::HopDown { .. })));
        for _ in 0..80 {
            let _ = ctrl.step(0.016, false);
        }
        assert!(ctrl.icon_action.is_none());
    }

    #[test]
    fn schnauzer_head_shake_fires_after_wake_and_decays_cleanly() {
        let mut ctrl = PetController::new(500.0, 400.0, 1.0);
        ctrl.set_pet(PetId::Schnauzer);
        ctrl.switch_clip(ClipId::Sleep, 0.05, 0.0);
        ctrl.wake(true);
        let mut triggered = false;
        let mut max_roll = 0.0f32;
        for _ in 0..120 {
            let f = ctrl.step(0.016, false);
            if ctrl.head_shake_t > 0.0 {
                triggered = true;
                max_roll = max_roll.max(f.pose.head.roll.abs());
            }
        }
        assert!(triggered, "head shake should trigger after Wake finishes");
        assert!(max_roll > 0.08, "head shake should visibly roll the head (max_roll={max_roll})");
        assert!(ctrl.head_shake_t <= 0.001, "head shake should decay cleanly to 0");
    }

    #[test]
    fn pet_stays_inside_screen_bounds_at_all_edges_and_corners() {
        let bounds = ScreenBounds {
            left: 0.0,
            top: 0.0,
            right: 1920.0,
            bottom: 1080.0,
            clamp_left: true,
            clamp_top: true,
            clamp_right: true,
            clamp_bottom: true,
        };
        let mut ctrl = PetController::new(960.0, 540.0, 1.0);
        ctrl.set_screen_bounds(bounds);

        let targets = [
            (0.0, 540.0),
            (1919.0, 540.0),
            (960.0, 0.0),
            (960.0, 1079.0),
            (0.0, 0.0),
            (1919.0, 1079.0),
            (200.0, 540.0),
            (0.0, 540.0),
        ];
        for &(tx, ty) in &targets {
            ctrl.pointer_move(tx, ty, ctrl.now_ms());
            for _ in 0..80 {
                let f = ctrl.step(0.016, false);
                assert!(
                    f.x >= 40.0 - 0.5 && f.x <= 1920.0 - 40.0 + 0.5,
                    "pet x={} escaped horizontal bounds for cursor ({tx}, {ty})",
                    f.x
                );
                assert!(
                    f.y >= 66.0 - 0.5 && f.y <= 1080.0 - 26.0 + 0.5,
                    "pet y={} escaped vertical bounds for cursor ({tx}, {ty})",
                    f.y
                );
            }
        }

        // Verify pet settles calmly into a non-Idle rest pose (no turn_to/Walk loop) on every edge and corner.
        let settle_targets = [
            (0.0, 540.0),
            (1919.0, 540.0),
            (960.0, 0.0),
            (960.0, 1079.0),
            (0.0, 0.0),
            (1919.0, 0.0),
            (1919.0, 1079.0),
        ];
        for &(tx, ty) in &settle_targets {
            let mut c = PetController::new(960.0, 540.0, 1.0);
            c.set_screen_bounds(bounds);
            c.pointer_move(tx, ty, c.now_ms());
            let mut last = c.step(0.016, false);
            for _ in 0..220 {
                last = c.step(0.016, false);
                assert!(
                    last.x >= 40.0 - 0.5 && last.x <= 1920.0 - 40.0 + 0.5,
                    "pet x={} escaped horizontal bounds for edge ({tx}, {ty})",
                    last.x
                );
                assert!(
                    last.y >= 66.0 - 0.5 && last.y <= 1080.0 - 26.0 + 0.5,
                    "pet y={} escaped vertical bounds for edge ({tx}, {ty})",
                    last.y
                );
            }
            assert!(
                c.turn_to.is_none(),
                "turn_to should clear at edge ({tx}, {ty}) (x={}, y={}, yaw={})",
                last.x,
                last.y,
                last.yaw
            );
            assert_eq!(
                c.gait,
                ClipId::Idle,
                "gait should be Idle at edge ({tx}, {ty})"
            );
            assert_ne!(
                c.clip,
                ClipId::Idle,
                "pet should settle into Sit/Sleep instead of looping at edge ({tx}, {ty}) (yaw={})",
                last.yaw
            );
            if tx == 1919.0 && ty == 540.0 {
                assert!(
                    last.x <= 1920.0 - 40.0 + 0.5 && last.yaw > 0.3,
                    "at right edge pet should mirror to left of cursor facing right (x={}, yaw={})",
                    last.x,
                    last.yaw
                );
            }
        }

        // Keep cursor stationary at top-left corner and verify pet settles to Idle (no wall-running).
        ctrl.pointer_move(0.0, 0.0, ctrl.now_ms());
        for _ in 0..95 {
            let _ = ctrl.step(0.016, false);
        }
        assert_eq!(ctrl.gait, ClipId::Idle, "pet should settle to Idle against the screen edge");

        // Multi-monitor open right border allows smoothly crossing into adjacent monitor.
        ctrl.set_screen_bounds(ScreenBounds {
            left: 0.0,
            top: 0.0,
            right: 1920.0,
            bottom: 1080.0,
            clamp_left: true,
            clamp_top: true,
            clamp_right: false,
            clamp_bottom: true,
        });
        ctrl.pointer_move(2200.0, 540.0, ctrl.now_ms());
        let mut last = ctrl.step(0.016, false);
        for _ in 0..200 {
            last = ctrl.step(0.016, false);
        }
        assert!(
            last.x > 1920.0,
            "pet should cross open multi-monitor border (x={}, clip={:?}, gait={:?})",
            last.x,
            ctrl.clip,
            ctrl.gait
        );
    }
}
