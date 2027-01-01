//! One dog with its ball: what upstream's src/win32/app.rs does between the mouse and the picture, without Windows.
use crate::controller::{ControllerFrame, IconRect, MouseButton, MouseEvent, PetController, ScreenBounds};
use crate::pet::PetId;
use crate::pose::ClipId;
use crate::renderer::RigRenderer;
use crate::yarn::{ToyKind, YarnBall};
use crate::TOLD;
use std::collections::VecDeque;
use tiny_skia::Pixmap;

const SE: f32 = 0.374_606_6; // sin(22°)
const CE: f32 = 0.927_183_87; // cos(22°)

/// Every clip, in the order the page knows them by number.
pub const CLIPS: [ClipId; 27] = [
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
];
fn number(clip: ClipId) -> f32 {
    CLIPS.iter().position(|&c| c == clip).unwrap_or(0) as f32
}

/// A hand on the ball.
struct Press {
    x0: f32,
    y0: f32,
    px: f32,
    py: f32,
    since: f64,
    dragging: bool,
}

pub struct Dog {
    mind: PetController,
    ball: YarnBall,
    scale: f32,
    at: (f32, f32),
    moves: Vec<(f32, f32)>,
    events: Vec<MouseEvent>,
    left_down: bool,
    /// 0 none, 1 lies around, 2 play ball
    play: u32,
    press: Option<Press>,
    way: VecDeque<(f32, f32, f64)>,
    clock: f64,
    wall: (f32, f32, f32, f32),
    frame: Option<ControllerFrame>,
    in_mouth: bool,
}

impl Dog {
    pub fn new(x: f32, y: f32, scale: f32) -> Self {
        let wall = (0.0, 0.0, 1920.0, 1080.0);
        let mut ball = YarnBall::new(wall.0, wall.1, wall.2, wall.3, scale);
        ball.set_kind(ToyKind::HoleyBall);
        let mut mind = PetController::new(x, y, scale);
        mind.set_pet(PetId::Schnauzer);
        mind.set_icon_interact_enabled(false);
        Self {
            mind,
            ball,
            scale,
            at: (x, y),
            moves: Vec::new(),
            events: Vec::new(),
            left_down: false,
            play: 0,
            press: None,
            way: VecDeque::new(),
            clock: 0.0,
            wall,
            frame: None,
            in_mouth: false,
        }
    }

    pub fn resize(&mut self, scale: f32) {
        self.scale = scale;
        self.mind.set_scale(scale);
        let (l, t, w, h) = self.wall;
        self.ball.set_bounds(l, t, w, h, scale, false);
    }

    pub fn area(&mut self, l: f32, t: f32, w: f32, h: f32) {
        self.wall = (l, t, w, h);
        self.mind.set_work_area(l, t, w, h);
        self.mind.set_screen_bounds(ScreenBounds {
            left: l,
            top: t,
            right: l + w,
            bottom: t + h,
            clamp_left: true,
            clamp_top: true,
            clamp_right: true,
            clamp_bottom: true,
        });
        self.ball.set_bounds(l, t, w, h, self.scale, false);
    }

    pub fn icons(&mut self, list: Vec<IconRect>) {
        self.mind.set_icon_interact_enabled(!list.is_empty());
        self.mind.set_desktop_icons(list);
    }

    pub fn ball_mode(&mut self, mode: u32) {
        if mode == self.play {
            return;
        }
        let (l, t, w, h) = self.wall;
        if self.play == 0 {
            self.ball.set_bounds(l, t, w, h, self.scale, true);
        }
        self.play = mode;
        self.mind.set_ball_play_mode(mode == 2);
        if mode == 0 {
            self.press = None;
            self.mind.set_mouse_holding_ball(false);
        }
    }

    pub fn pointer(&mut self, x: f32, y: f32) {
        self.at = (x, y);
        self.moves.push((x, y));
    }

    pub fn press(&mut self, which: MouseButton, down: bool) {
        if which == MouseButton::Left {
            self.left_down = down;
        }
        self.events.push(if down { MouseEvent::Down(which) } else { MouseEvent::Up(which) });
    }

    pub fn event(&mut self, e: MouseEvent) {
        self.events.push(e);
    }

    fn on_ball(&self, x: f32, y: f32) -> bool {
        let (cx, cy) = self.ball.center_screen();
        let extra = if self.play == 2 { 18.0 } else { 10.0 };
        (x - cx).hypot(y - cy) <= self.ball.r + extra
    }

    fn tell_ball(&mut self) {
        let b = &self.ball;
        self.mind.update_ball_state(b.x, b.depth_y(), b.y, b.vx, b.vz);
        let (lx, ldy, ta) = b.predict_landing();
        self.mind.update_ball_landing(lx, ldy, ta, b.vy);
    }

    fn thrown(&mut self) {
        self.tell_ball();
        self.mind.on_ball_thrown(self.ball.x, self.ball.depth_y(), self.ball.vx, self.ball.vz);
    }

    pub fn throw_ball(&mut self, x: f32, y: f32, vx: f32, vy: f32, up: f32) {
        self.ball_mode(self.play.max(1));
        self.ball.set_held_in_mouth(x, y, 14.0 * self.scale);
        self.ball.throw_with_vel(vx, vy / SE, up);
        self.thrown();
    }

    fn hand_speed(&self) -> (f32, f32) {
        let Some(&(lx, ly, lt)) = self.way.back() else { return (0.0, 0.0) };
        let mut oldest = (lx, ly, lt);
        for &w in self.way.iter().rev() {
            oldest = w;
            if lt - w.2 >= 0.085 {
                break;
            }
        }
        let dt = (lt - oldest.2) as f32;
        if dt < 0.008 {
            return (0.0, 0.0);
        }
        let v = ((lx - oldest.0) / dt, (ly - oldest.1) / dt);
        if v.0.hypot(v.1) < 50.0 { (0.0, 0.0) } else { v }
    }

    /// The hand lets go of the ball.
    fn let_go(&mut self) {
        self.mind.set_mouse_holding_ball(false);
        let Some(p) = self.press.take() else {
            self.way.clear();
            return;
        };
        let dist = (p.px - p.x0).hypot(p.py - p.y0);
        if p.dragging || dist > 8.0 {
            let (mut svx, mut svy) = self.hand_speed();
            let mut fast = svx.hypot(svy);
            if fast < 60.0 {
                let own = self.ball.vx.hypot(self.ball.vz * SE);
                if own >= 60.0 {
                    svx = self.ball.vx;
                    svy = self.ball.vz * SE;
                    fast = own;
                } else if dist > 16.0 {
                    let (dx, dy) = (p.px - p.x0, p.py - p.y0);
                    let dl = dx.hypot(dy).max(1.0);
                    svx = dx / dl * 180.0;
                    svy = dy / dl * 180.0;
                    fast = 180.0;
                }
            }
            let soft = ((fast - 60.0) / 490.0).clamp(0.0, 1.0);
            let hard = ((fast - 550.0) / 1450.0).clamp(0.0, 1.0);
            let base = if fast < 550.0 {
                250.0 + 130.0 * soft * soft * (3.0 - 2.0 * soft)
            } else {
                380.0 + 220.0 * hard * hard * (3.0 - 2.0 * hard)
            };
            let up = (base + (-svy).max(0.0) * 0.08).clamp(240.0, 640.0);
            self.ball.throw_with_vel(svx * 0.50, (svy / SE) * 0.42, up);
            self.thrown();
        } else if self.play != 2 {
            self.mind.handle_event(MouseEvent::Down(MouseButton::Left));
        }
        self.way.clear();
    }

    pub fn step(&mut self, dt: f32, busy: bool) {
        let dt = dt.clamp(0.001, 0.05);
        self.clock += dt as f64;
        let (x, y) = self.at;
        let has_ball = self.play > 0;
        let skip_left = has_ball && (self.press.is_some() || self.on_ball(x, y) || self.play == 2);

        // Every place the pointer was at since the last time, spread over that time: shaking is told from these.
        let base = self.mind.now_ms();
        let n = self.moves.len();
        for (i, (mx, my)) in std::mem::take(&mut self.moves).into_iter().enumerate() {
            let t = base + dt as f64 * 1000.0 * ((i + 1) as f64 / (n + 1) as f64);
            if let Some(p) = &mut self.press {
                p.px = mx;
                p.py = my;
                self.way.push_back((mx, my, self.clock));
            }
            self.mind.pointer_move(mx, my, t);
        }
        while self.way.len() > 24 {
            self.way.pop_front();
        }
        for e in std::mem::take(&mut self.events) {
            match e {
                MouseEvent::Down(MouseButton::Left) if has_ball && !self.mind.is_ball_in_mouth() && self.on_ball(x, y) => {
                    self.way.clear();
                    self.way.push_back((x, y, self.clock));
                    self.press = Some(Press { x0: x, y0: y, px: x, py: y, since: self.clock, dragging: self.play == 2 });
                    if self.play == 2 {
                        self.mind.set_mouse_holding_ball(true);
                    }
                }
                MouseEvent::Up(MouseButton::Left) if self.press.is_some() => self.let_go(),
                MouseEvent::Down(MouseButton::Left) if skip_left => {}
                e => self.mind.handle_event(e),
            }
        }
        if self.press.is_some() && !self.left_down {
            self.let_go();
        }
        if n == 0 {
            self.mind.sync_cursor_pos(x, y);
        }
        if has_ball {
            if self.mind.is_ball_in_mouth() {
                self.press = None;
                self.way.clear();
            } else if let Some(p) = &mut self.press {
                if !p.dragging && ((p.px - p.x0).hypot(p.py - p.y0) > 5.0 || self.clock - p.since >= 0.14) {
                    p.dragging = true;
                    self.mind.set_mouse_holding_ball(true);
                }
            }
            self.tell_ball();
        }

        let f = self.mind.step(dt, busy);
        self.in_mouth = false;
        if has_ball {
            if let Some((side, hx, hy)) = f.hit {
                let mut kicked = self.ball.on_paw_hit(side, hx, hy, f.yaw, f.scale);
                if !kicked {
                    let paw = (f.x + f.yaw.sin() * 41.8 * f.scale, f.y + f.yaw.cos() * 41.8 * f.scale * SE);
                    kicked = self.ball.on_paw_hit(side, paw.0, paw.1, f.yaw, f.scale);
                }
                if kicked {
                    self.mind.on_ball_thrown(self.ball.x, self.ball.depth_y(), self.ball.vx, self.ball.vz);
                }
            }
            if let Some((mx, depth, lift)) = f.mouth_ball {
                self.ball.set_held_in_mouth(mx, depth, lift);
                self.in_mouth = true;
            } else if let Some((dx, depth, vx, vz)) = f.ball_drop {
                self.ball.set_held_in_mouth(dx, depth, 14.0 * self.scale);
                self.ball.throw_with_vel(vx, vz, 120.0);
                self.ball.step(dt, false);
            } else {
                let held = self.press.as_ref().filter(|p| p.dragging).map(|p| (p.px, p.py));
                if let Some((px, py)) = held {
                    let lift = 26.0 * self.scale;
                    self.ball.carry_air(px, (py + lift * CE) / SE, lift, dt);
                }
                self.ball.step(dt, held.is_some());
            }
        }
        self.frame = Some(f);
    }

    /// 0 x, 1 y, 2 scale, 3 yaw, 4 clip, 5 clip before, 6 hit (0 none, 1 left, 2 right, 3 both), 7 and 8 where,
    /// 9 meow (-1 none, else how loud), 10 caught the ball, 11 pants, 12 scratches, 13 belly rub, 14 ball in its mouth,
    /// 15 ball x, 16 ball y on the floor, 17 ball radius, 18 ball shown, 19 ball in front of the dog, 20 how high the
    /// ball is, 21 and 22 the spot in front of its paws, 23 a hand holds the ball
    pub fn tell(&self) -> [f32; TOLD] {
        let mut o = [0.0; TOLD];
        let Some(f) = &self.frame else { return o };
        let yes = |b: bool| if b { 1.0 } else { 0.0 };
        o[0] = f.x;
        o[1] = f.y;
        o[2] = f.scale;
        o[3] = f.yaw;
        o[4] = number(f.clip);
        o[5] = number(f.prev_clip);
        if let Some((side, hx, hy)) = f.hit {
            o[6] = match side {
                MouseButton::Left => 1.0,
                MouseButton::Right => 2.0,
                MouseButton::Middle => 3.0,
            };
            o[7] = hx;
            o[8] = hy;
        }
        o[9] = f.meow_fired.unwrap_or(-1.0);
        o[10] = yes(f.catch_fired);
        o[11] = yes(f.pant_breath_fired);
        o[12] = yes(f.scratch_tap_fired);
        o[13] = yes(f.belly_rub_active);
        o[14] = yes(self.in_mouth);
        o[15] = self.ball.x;
        o[16] = self.ball.depth_y();
        o[17] = self.ball.r;
        o[18] = yes(self.play > 0 && !self.in_mouth);
        o[19] = yes(self.ball.depth_y() > f.y);
        o[20] = self.ball.y;
        o[21] = f.hotspot.0;
        o[22] = f.hotspot.1;
        o[23] = yes(self.press.as_ref().is_some_and(|p| p.dragging));
        o
    }

    /// shadow = on the ground below it. In the air, or carried, there is none.
    pub fn draw(&mut self, pen: &mut RigRenderer, p: &mut Pixmap, ox: f32, oy: f32, scale: f32, shadow: bool) {
        let Some(f) = &self.frame else { return };
        let mut pose = f.pose.clone();
        if !shadow {
            pose.shadow_alpha = 0.0;
        }
        let toy = if self.in_mouth { Some(&mut self.ball) } else { None };
        pen.render_at_with_toy(p, &pose, PetId::Schnauzer, ox, oy, scale, false, toy);
    }

    pub fn draw_ball(&mut self, p: &mut Pixmap, ox: f32, oy: f32) {
        self.ball.render_into(p, ox, oy);
    }
}
