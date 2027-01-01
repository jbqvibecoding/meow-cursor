use std::f32::consts::TAU;
use std::path::Path;

use tiny_skia::{
    Color, FillRule, LineCap, LineJoin, Mask, Paint, PathBuilder, Pixmap, Stroke, Transform,
};

use crate::controller::MouseButton;

const SE: f32 = 0.374_606_6; // sin(22°)
const CE: f32 = 0.927_183_87; // cos(22°)

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToyKind {
    Yarn,
    HoleyBall,
    TennisBall,
}

/// 3D rolling ball physics & sticker renderer (Yarn for cats, HoleyBall for Schnauzer).
pub struct YarnBall {
    pub x: f32,
    pub z: f32,
    pub y: f32,
    pub vx: f32,
    pub vz: f32,
    pub vy: f32,
    pub r: f32,
    scale: f32,
    pub rot_m: [f32; 9],
    pub tail: Vec<(f32, f32)>,
    pub bounds: (f32, f32, f32, f32), // x0, x1, z0, z1
    pub kind: ToyKind,
    strands: Vec<Vec<[f32; 3]>>,
    seam: Vec<[f32; 3]>,
    holes: [[f32; 3]; 12],
    placed: bool,
    mask: Option<Mask>,
}

impl YarnBall {
    pub fn new(work_left: f32, work_top: f32, work_w: f32, work_h: f32, scale: f32) -> Self {
        let mut strands = Vec::with_capacity(30);
        for t in 0..3 {
            for q in [1.0f32, -1.0f32] {
                for m in -2..=2 {
                    let p = (t + 1) % 3;
                    let j = m as f32 * 0.27;
                    let u = (1.0 - j * j).sqrt();
                    let mut arc = Vec::new();
                    for k_i in -9..=9 {
                        let k = k_i as f32 / 9.0 * 0.86;
                        let mut n = [0.0f32; 3];
                        n[p] = j;
                        n[t] = q * u * k.cos();
                        n[3 - t - p] = u * k.sin();
                        if n[t].abs() >= n[p].abs().max(n[3 - t - p].abs()) - 0.03 {
                            arc.push(n);
                        }
                    }
                    if arc.len() > 1 {
                        strands.push(arc);
                    }
                }
            }
        }
        // Closed 3D tennis ball saddle seam curve (normalized unit sphere).
        let (a, b) = (0.56f32, 0.44f32);
        let c = 2.0 * (a * b).sqrt();
        let seam: Vec<[f32; 3]> = (0..96)
            .map(|i| {
                let t = i as f32 / 96.0 * TAU;
                let x = a * t.cos() + b * (3.0 * t).cos();
                let y = a * t.sin() - b * (3.0 * t).sin();
                let z = c * (2.0 * t).sin();
                let len = (x * x + y * y + z * z).sqrt().max(1e-5);
                [x / len, y / len, z / len]
            })
            .collect();
        // 12 normalized icosahedron vertex directions for the coral-orange purple-hole ball.
        let phi = (1.0 + 5.0f32.sqrt()) * 0.5;
        let inv_n = 1.0 / (1.0 + phi * phi).sqrt();
        let holes: [[f32; 3]; 12] = [
            [0.0, inv_n, phi * inv_n],
            [0.0, inv_n, -phi * inv_n],
            [0.0, -inv_n, phi * inv_n],
            [0.0, -inv_n, -phi * inv_n],
            [inv_n, phi * inv_n, 0.0],
            [inv_n, -phi * inv_n, 0.0],
            [-inv_n, phi * inv_n, 0.0],
            [-inv_n, -phi * inv_n, 0.0],
            [phi * inv_n, 0.0, inv_n],
            [phi * inv_n, 0.0, -inv_n],
            [-phi * inv_n, 0.0, inv_n],
            [-phi * inv_n, 0.0, -inv_n],
        ];
        let mut yb = Self {
            x: 0.0,
            z: 0.0,
            y: 0.0,
            vx: 0.0,
            vz: 0.0,
            vy: 0.0,
            r: 17.0 * scale,
            scale,
            rot_m: [0.8, 0.36, 0.48, -0.6, 0.48, 0.64, 0.0, -0.8, 0.6],
            tail: Vec::with_capacity(15),
            bounds: (0.0, 1.0, 0.0, 1.0),
            kind: ToyKind::Yarn,
            strands,
            seam,
            holes,
            placed: false,
            mask: None,
        };
        yb.set_bounds(work_left, work_top, work_w, work_h, scale, true);
        yb
    }

    fn radius_for_kind(kind: ToyKind, scale: f32) -> f32 {
        match kind {
            ToyKind::Yarn => 17.0 * scale,
            ToyKind::TennisBall => 14.5 * scale,
            ToyKind::HoleyBall => 12.5 * scale,
        }
    }

    pub fn set_kind(&mut self, kind: ToyKind) {
        self.kind = kind;
        let old_r = self.r;
        self.r = Self::radius_for_kind(kind, self.scale);
        let dr = self.r - old_r;
        self.bounds = (
            self.bounds.0 + dr,
            self.bounds.1 - dr * 1.4,
            self.bounds.2 + dr * 1.2 / SE,
            self.bounds.3 - dr * 0.6 / SE,
        );
        self.x = self.x.clamp(self.bounds.0, self.bounds.1.max(self.bounds.0));
        self.z = self.z.clamp(self.bounds.2, self.bounds.3.max(self.bounds.2));
    }

    pub fn set_bounds(&mut self, left: f32, top: f32, width: f32, height: f32, scale: f32, reset: bool) {
        self.scale = scale;
        self.r = Self::radius_for_kind(self.kind, scale);
        if reset {
            self.placed = false;
            self.tail.clear();
            self.vx = 0.0;
            self.vz = 0.0;
            self.vy = 0.0;
            self.y = 0.0;
        }
        let d = self.r + 8.0;
        self.bounds = (
            left + d,
            left + width - d - self.r * 0.4,
            (top + d * 1.2) / SE,
            (top + height - self.r * 0.6) / SE,
        );
        if !self.placed {
            self.placed = true;
            self.x = left + width * 0.72;
            self.z = (top + height * 0.72) / SE;
            self.tail.clear();
            for u in 0..15 {
                let uf = u as f32;
                self.tail.push((
                    self.x + self.r * 0.2 + uf * self.r * 0.2,
                    self.z + self.r * 0.5 + (uf * 0.62).sin() * self.r * 0.42,
                ));
            }
        }
        self.x = self.x.clamp(self.bounds.0, self.bounds.1.max(self.bounds.0));
        self.z = self.z.clamp(self.bounds.2, self.bounds.3.max(self.bounds.2));
    }

    #[inline]
    pub fn center_screen(&self) -> (f32, f32) {
        (self.x, self.z * SE - (self.y + self.r) * CE)
    }

    #[inline]
    pub fn depth_y(&self) -> f32 {
        self.z * SE
    }

    pub fn opaque_hit_test(&self, sx: f32, sy: f32) -> bool {
        let (cx, cy) = self.center_screen();
        let d = (sx - cx).hypot(sy - cy);
        if d <= self.r + 3.6 {
            return true;
        }
        if self.kind != ToyKind::Yarn {
            return false;
        }
        let tail_r = self.r * 0.07 + 3.0;
        self.tail.iter().any(|&(tx, tz)| (sx - tx).hypot(sy - tz * SE) <= tail_r)
    }

    fn spin(&mut self, dx: f32, dz: f32) {
        let m = dx.hypot(dz);
        if m < 1e-4 {
            return;
        }
        let p = m / self.r.max(1.0);
        let j = dz / m;
        let u = -dx / m;
        let (sd, cd) = p.sin_cos();
        let k = 1.0 - cd;
        let n = [
            k * j * j + cd,
            -sd * u,
            k * j * u,
            sd * u,
            cd,
            -sd * j,
            k * j * u,
            sd * j,
            k * u * u + cd,
        ];
        let v = self.rot_m;
        let mut o = [0.0f32; 9];
        for r in 0..3 {
            for c in 0..3 {
                o[r * 3 + c] = n[r * 3] * v[c] + n[r * 3 + 1] * v[3 + c] + n[r * 3 + 2] * v[6 + c];
            }
        }
        self.rot_m = o;
    }

    pub fn push(&mut self, dvx: f32, dvz: f32, vy: f32) {
        self.vx += dvx;
        self.vz += dvz;
        self.vy = self.vy.max(vy);
        let sp = self.vx.hypot(self.vz);
        if sp > 1500.0 {
            self.vx *= 1500.0 / sp;
            self.vz *= 1500.0 / sp;
        }
    }

    pub fn carry(&mut self, tx: f32, tz: f32, dt: f32) {
        let dx = tx - self.x;
        let dz = tz - self.z;
        let k = 1.0 - (-dt / 0.06).exp();
        let inv_dt = 1.0 / dt.max(0.004);
        self.x = tx;
        self.z = tz;
        self.y = 0.0;
        self.vy = 0.0;
        self.spin(dx, dz);
        self.vx += (dx * inv_dt - self.vx) * k;
        self.vz += (dz * inv_dt - self.vz) * k;
    }

    pub fn carry_air(&mut self, tx: f32, tz: f32, lift_y: f32, dt: f32) {
        let tx = tx.clamp(self.bounds.0, self.bounds.1.max(self.bounds.0));
        let tz = tz.clamp(self.bounds.2, self.bounds.3.max(self.bounds.2));
        let dx = tx - self.x;
        let dz = tz - self.z;
        let k = 1.0 - (-dt / 0.06).exp();
        let inv_dt = 1.0 / dt.max(0.004);
        self.x = tx;
        self.z = tz;
        self.y = lift_y.max(0.0);
        self.vy = 0.0;
        self.spin(dx * 0.65, dz * 0.65);
        self.vx += (dx * inv_dt - self.vx) * k;
        self.vz += (dz * inv_dt - self.vz) * k;
    }

    pub fn throw_with_vel(&mut self, vx: f32, vz: f32, vy: f32) {
        let sp = vx.hypot(vz);
        if sp > 1250.0 {
            let s = 1250.0 / sp;
            self.vx = vx * s;
            self.vz = vz * s;
        } else {
            self.vx = vx;
            self.vz = vz;
        }
        self.vy = vy.clamp(210.0, 640.0);
    }

    /// Predict where an airborne ball will first touch the ground (accounting for air drag & one wall bounce).
    pub fn predict_landing(&self) -> (f32, f32, f32) {
        if self.y <= 0.5 && self.vy <= 10.0 {
            return (self.x, self.depth_y(), 0.0);
        }
        const GRAV: f32 = 980.0;
        const AIR_DRAG: f32 = 0.35;
        let t_air = (self.vy + (self.vy * self.vy + 2.0 * GRAV * self.y.max(0.0)).sqrt()) / GRAV;
        let drag_int = (1.0 - (-AIR_DRAG * t_air).exp()) / AIR_DRAG;
        let (x0, x1, z0, z1) = self.bounds;
        let wall_rest = match self.kind {
            ToyKind::HoleyBall => 0.82,
            ToyKind::TennisBall => 0.80,
            ToyKind::Yarn => 0.72,
        };
        let mut lx = self.x + self.vx * drag_int;
        let mut lz = self.z + self.vz * drag_int;
        if lx < x0 {
            lx = x0 + (x0 - lx) * wall_rest;
        } else if lx > x1 {
            lx = x1 - (lx - x1) * wall_rest;
        }
        if lz < z0 {
            lz = z0 + (z0 - lz) * wall_rest;
        } else if lz > z1 {
            lz = z1 - (lz - z1) * wall_rest;
        }
        (lx.clamp(x0, x1.max(x0)), lz.clamp(z0, z1.max(z0)) * SE, t_air)
    }

    pub fn set_held_in_mouth(&mut self, x: f32, depth_y: f32, lift_y: f32) {
        let tz = depth_y / SE;
        let dx = x - self.x;
        let dz = tz - self.z;
        self.x = x;
        self.z = tz;
        self.y = lift_y.max(0.0);
        self.vx = 0.0;
        self.vz = 0.0;
        self.vy = 0.0;
        if dx.hypot(dz) < 120.0 {
            self.spin(dx * 0.4, dz * 0.4);
        }
    }

    pub fn on_paw_hit(&mut self, side: MouseButton, hit_x: f32, hit_y: f32, yaw: f32, scale: f32) -> bool {
        let (cx, cy) = self.center_screen();
        let d_scr = (hit_x - cx).hypot(hit_y - cy);
        let gx = self.x - hit_x;
        let gz = self.z - (hit_y + self.r * CE) / SE;
        let w = gx.hypot(gz);
        let gz_raw = self.z - hit_y / SE;
        let w_raw = gx.hypot(gz_raw);
        if d_scr > self.r + 36.0 * scale && w > self.r + 28.0 * scale && w_raw > self.r + 26.0 * scale {
            return false;
        }
        let t = match side {
            MouseButton::Middle => 0.0,
            MouseButton::Left => -0.22,
            MouseButton::Right => 0.22,
        };
        let ma = yaw + t;
        let x_fac = if w > 4.0 { 0.45 / w } else { 0.0 };
        let bx = ma.sin() + gx * x_fac;
        let bz = ma.cos() + gz * x_fac;
        let bl = bx.hypot(bz).max(1.0);
        let q = (820.0 + 180.0 * scale) * if side == MouseButton::Middle { 1.4 } else { 1.0 };
        let kick_vy = match self.kind {
            ToyKind::HoleyBall => 320.0,
            ToyKind::TennisBall => 310.0,
            ToyKind::Yarn => 240.0,
        };
        self.vx *= 0.2;
        self.vz *= 0.2;
        self.push(bx / bl * q, bz / bl * q, kick_vy);
        true
    }

    pub fn step(&mut self, dt: f32, grabbed: bool) {
        let (x0, x1, z0, z1) = self.bounds;
        let m = if grabbed { 0.0 } else { self.vx.hypot(self.vz) };
        let p = 1.0 - (-dt / 0.09).exp();
        if !grabbed {
            if self.x < x0 {
                let v = x0 - self.x;
                self.x += if v.abs() < 0.5 { v } else { v * p };
                self.vx = 0.0;
            } else if self.x > x1 {
                let v = x1 - self.x;
                self.x += if v.abs() < 0.5 { v } else { v * p };
                self.vx = 0.0;
            }
            if self.z < z0 {
                let v = z0 - self.z;
                self.z += if v.abs() < 0.5 { v } else { v * p };
                self.vz = 0.0;
            } else if self.z > z1 {
                let v = z1 - self.z;
                self.z += if v.abs() < 0.5 { v } else { v * p };
                self.vz = 0.0;
            }
        }
        let airborne = self.y > 0.0 || self.vy > 0.0;
        if m > 0.0 {
            let u = if airborne {
                (m * (-0.35 * dt).exp()).max(0.0)
            } else {
                (m * (-2.00 * dt).exp() - 75.0 * dt).max(0.0)
            };
            let k = u / m;
            self.vx *= k;
            self.vz *= k;
            let dx = self.vx * dt;
            let dz = self.vz * dt;
            self.x += dx;
            self.z += dz;
            self.spin(dx, dz);
            let wall_rest = match self.kind {
                ToyKind::HoleyBall => 0.82,
                ToyKind::TennisBall => 0.80,
                ToyKind::Yarn => 0.72,
            };
            if self.x < x0 && self.vx < 0.0 {
                self.x = x0;
                self.vx = self.vx.abs() * wall_rest;
            }
            if self.x > x1 && self.vx > 0.0 {
                self.x = x1;
                self.vx = -self.vx.abs() * wall_rest;
            }
            if self.z < z0 && self.vz < 0.0 {
                self.z = z0;
                self.vz = self.vz.abs() * wall_rest;
            }
            if self.z > z1 && self.vz > 0.0 {
                self.z = z1;
                self.vz = -self.vz.abs() * wall_rest;
            }
        }
        if airborne {
            const GRAV: f32 = 980.0;
            self.vy -= GRAV * dt;
            self.y += self.vy * dt;
            if self.y <= 0.0 {
                let ground_rest = match self.kind {
                    ToyKind::HoleyBall => 0.52,
                    ToyKind::TennisBall => 0.60,
                    ToyKind::Yarn => 0.42,
                };
                self.y = 0.0;
                self.vx *= 0.78;
                self.vz *= 0.78;
                self.vy = if self.vy < -85.0 { -self.vy * ground_rest } else { 0.0 };
            }
        }
        // Constrain 15-segment trailing yarn string with natural wiggle.
        let mut jx = self.x;
        let mut jz = self.z;
        let mut max_d = self.r * 0.55;
        for u in 0..self.tail.len() {
            let (mut kx, mut kz) = self.tail[u];
            let dx = kx - jx;
            let dz = kz - jz;
            let len = dx.hypot(dz).max(1.0);
            if len > max_d {
                let ox = dx / len;
                let oz = dz / len;
                let qa = (len - max_d).min(max_d) * 0.5 * (u as f32 * 0.75).sin();
                kx = jx + ox * max_d - oz * qa;
                kz = jz + oz * max_d + ox * qa;
                self.tail[u] = (kx, kz);
            }
            jx = kx;
            jz = kz;
            max_d = self.r * 0.24;
        }
    }

    pub fn render_into(&mut self, pixmap: &mut Pixmap, origin_x: f32, origin_y: f32) {
        let r = self.r;
        let (cx_w, cy_w) = self.center_screen();
        let ox = origin_x - self.x;
        let oy = origin_y - self.z * SE;
        let mx = cx_w + ox;
        let my = cy_w + oy;

        let mut p = Paint::default();
        p.anti_alias = true;
        let xf = Transform::identity();
        let stroke = |w: f32| Stroke {
            width: w.max(0.5),
            line_cap: LineCap::Round,
            line_join: LineJoin::Round,
            ..Stroke::default()
        };

        // 6-layer soft elliptical shadow
        p.set_color(Color::from_rgba8(0, 0, 0, 8));
        let sh_x = self.x + r * 0.5 + self.y * 0.34 + ox;
        let sh_y = self.z * SE + r * 0.1 + self.y * 0.08 + oy;
        for j in 0..6 {
            let u = r * (1.22 - j as f32 * 0.12);
            let ry = u * SE;
            let mut pb = PathBuilder::new();
            for s in 0..24 {
                let a = s as f32 / 24.0 * TAU;
                let px = sh_x + a.cos() * u;
                let py = sh_y + a.sin() * ry;
                if s == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
            }
            pb.close();
            if let Some(ep) = pb.finish() {
                pixmap.fill_path(&ep, &p, FillRule::Winding, xf, None);
            }
        }

        // White sticker border (+ tail only for yarn ball)
        p.set_color(Color::from_rgba8(246, 246, 243, 255));
        let tail_path = if self.kind == ToyKind::Yarn {
            let mut pts = Vec::with_capacity(self.tail.len() + 1);
            pts.push((self.x + ox, self.z * SE - 2.0 + oy));
            for &(tx, tz) in &self.tail {
                pts.push((tx + ox, tz * SE - 1.5 + oy));
            }
            let mut pb = PathBuilder::new();
            pb.move_to(pts[0].0, pts[0].1);
            for i in 1..pts.len().saturating_sub(1) {
                pb.quad_to(
                    pts[i].0,
                    pts[i].1,
                    (pts[i].0 + pts[i + 1].0) * 0.5,
                    (pts[i].1 + pts[i + 1].1) * 0.5,
                );
            }
            let last = pts[pts.len() - 1];
            pb.line_to(last.0, last.1);
            pb.finish()
        } else {
            None
        };
        if let Some(ref tp) = tail_path {
            pixmap.stroke_path(tp, &p, &stroke(r * 0.135 + 5.0), xf, None);
        }
        let mut ball_out = PathBuilder::new();
        ball_out.push_circle(mx, my, r + 3.4);
        if let Some(bo) = ball_out.finish() {
            pixmap.fill_path(&bo, &p, FillRule::Winding, xf, None);
        }

        // Fill base ball color
        let mut ball_pb = PathBuilder::new();
        ball_pb.push_circle(mx, my, r);
        let ball_path = ball_pb.finish();
        if self.kind == ToyKind::Yarn {
            p.set_color(Color::from_rgba8(233, 181, 58, 255));
            if let Some(ref tp) = tail_path {
                pixmap.stroke_path(tp, &p, &stroke(r * 0.135), xf, None);
            }
            if let Some(ref bp) = ball_path {
                pixmap.fill_path(bp, &p, FillRule::Winding, xf, None);
            }
        } else if let Some(ref bp) = ball_path {
            match self.kind {
                ToyKind::HoleyBall => p.set_color(Color::from_rgba8(242, 84, 53, 255)),
                ToyKind::TennisBall => p.set_color(Color::from_rgba8(203, 232, 59, 255)),
                ToyKind::Yarn => {}
            }
            pixmap.fill_path(bp, &p, FillRule::Winding, xf, None);
        }

        // Clipped 3D details (reusing Mask buffer)
        let (pw, ph) = (pixmap.width(), pixmap.height());
        let needs_mask = self
            .mask
            .as_ref()
            .is_none_or(|m| m.width() != pw || m.height() != ph);
        if needs_mask {
            self.mask = Mask::new(pw, ph);
        }
        if let (Some(ref bp), Some(ref mut mask)) = (&ball_path, &mut self.mask) {
            mask.clear();
            mask.fill_path(bp, FillRule::Winding, true, xf);
            let m = self.rot_m;
            if self.kind == ToyKind::Yarn {
                let mut sb = PathBuilder::new();
                for arc in &self.strands {
                    let mut pen = false;
                    for u in arc {
                        let k = m[0] * u[0] + m[1] * u[1] + m[2] * u[2];
                        let n = m[3] * u[0] + m[4] * u[1] + m[5] * u[2];
                        let v = m[6] * u[0] + m[7] * u[1] + m[8] * u[2];
                        if v * CE + n * SE < 0.0 {
                            pen = false;
                            continue;
                        }
                        let px = mx + k * r;
                        let py = my + (v * SE - n * CE) * r;
                        if pen {
                            sb.line_to(px, py);
                        } else {
                            sb.move_to(px, py);
                            pen = true;
                        }
                    }
                }
                if let Some(sp) = sb.finish() {
                    p.set_color(Color::from_rgba8(185, 135, 23, 255));
                    pixmap.stroke_path(&sp, &p, &stroke((r * 0.085).max(1.3)), xf, Some(mask));
                }
            } else if self.kind == ToyKind::HoleyBall {
                // Warm lower-right shading & glossy top-left rubber highlight
                let mut sh_b = PathBuilder::new();
                sh_b.push_circle(mx + r * 0.24, my + r * 0.28, r * 0.96);
                if let Some(sp) = sh_b.finish() {
                    p.set_color(Color::from_rgba8(204, 57, 31, 115));
                    pixmap.fill_path(&sp, &p, FillRule::Winding, xf, Some(mask));
                }
                let mut lit_b = PathBuilder::new();
                lit_b.push_circle(mx - r * 0.28, my - r * 0.30, r * 0.58);
                if let Some(lp) = lit_b.finish() {
                    p.set_color(Color::from_rgba8(255, 140, 110, 125));
                    pixmap.fill_path(&lp, &p, FillRule::Winding, xf, Some(mask));
                }
                // 12 3D-rotated foreshortened indigo-purple rings + deep craters
                let mut draw_hole = |pixmap: &mut Pixmap, hx: f32, hy: f32, rad_x: f32, rad_y: f32, ux: f32, uy: f32, col: Color| {
                    let mut pb = PathBuilder::new();
                    let tx = -uy;
                    let ty = ux;
                    for s in 0..20 {
                        let a = s as f32 / 20.0 * TAU;
                        let ex = a.cos() * rad_x;
                        let ey = a.sin() * rad_y;
                        let px = hx + tx * ex + ux * ey;
                        let py = hy + ty * ex + uy * ey;
                        if s == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
                    }
                    pb.close();
                    if let Some(fp) = pb.finish() {
                        p.set_color(col);
                        pixmap.fill_path(&fp, &p, FillRule::Winding, xf, Some(mask));
                    }
                };
                for u in &self.holes {
                    let k = m[0] * u[0] + m[1] * u[1] + m[2] * u[2];
                    let n = m[3] * u[0] + m[4] * u[1] + m[5] * u[2];
                    let v = m[6] * u[0] + m[7] * u[1] + m[8] * u[2];
                    let facing = v * CE + n * SE;
                    if facing <= 0.06 {
                        continue;
                    }
                    let hx = mx + k * r * 0.96;
                    let hy = my + (v * SE - n * CE) * r * 0.96;
                    let dx = hx - mx;
                    let dy = hy - my;
                    let dl = dx.hypot(dy);
                    let (ux, uy) = if dl > 1e-3 { (dx / dl, dy / dl) } else { (1.0, 0.0) };
                    let fs = facing.max(0.18);
                    draw_hole(pixmap, hx, hy, r * 0.36, r * 0.36 * fs, ux, uy, Color::from_rgba8(74, 72, 162, 255));
                    draw_hole(pixmap, hx, hy, r * 0.23, r * 0.23 * fs, ux, uy, Color::from_rgba8(20, 18, 46, 255));
                }
            } else {
                // Subtle lower-right shading crescent & top-left fuzzy highlight
                let mut sh_b = PathBuilder::new();
                sh_b.push_circle(mx + r * 0.24, my + r * 0.28, r * 0.96);
                if let Some(sp) = sh_b.finish() {
                    p.set_color(Color::from_rgba8(169, 204, 38, 120));
                    pixmap.fill_path(&sp, &p, FillRule::Winding, xf, Some(mask));
                }
                let mut lit_b = PathBuilder::new();
                lit_b.push_circle(mx - r * 0.26, my - r * 0.30, r * 0.62);
                if let Some(lp) = lit_b.finish() {
                    p.set_color(Color::from_rgba8(225, 245, 108, 110));
                    pixmap.fill_path(&lp, &p, FillRule::Winding, xf, Some(mask));
                }
                // Crisp 3D-rotated white saddle seam
                let mut sb = PathBuilder::new();
                let mut pen = false;
                let n_pts = self.seam.len();
                for i in 0..=n_pts {
                    let u = self.seam[i % n_pts];
                    let k = m[0] * u[0] + m[1] * u[1] + m[2] * u[2];
                    let n = m[3] * u[0] + m[4] * u[1] + m[5] * u[2];
                    let v = m[6] * u[0] + m[7] * u[1] + m[8] * u[2];
                    if v * CE + n * SE < -0.02 {
                        pen = false;
                        continue;
                    }
                    let px = mx + k * r;
                    let py = my + (v * SE - n * CE) * r;
                    if pen {
                        sb.line_to(px, py);
                    } else {
                        sb.move_to(px, py);
                        pen = true;
                    }
                }
                if let Some(sp) = sb.finish() {
                    p.set_color(Color::from_rgba8(246, 248, 242, 255));
                    pixmap.stroke_path(&sp, &p, &stroke((r * 0.135).max(2.0)), xf, Some(mask));
                }
            }
        }
    }

    /// Render the toy directly centered at `(mx, my)` with NO ground shadow or elevation offset,
    /// used for pixel-locked layered ball-in-mouth rendering inside the pet overlay pixmap.
    pub fn render_in_mouth(&mut self, pixmap: &mut Pixmap, mx: f32, my: f32) {
        let r = self.r * 0.90;
        let mut p = Paint::default();
        p.anti_alias = true;
        let xf = Transform::identity();
        let stroke = |w: f32| Stroke {
            width: w.max(0.5),
            line_cap: LineCap::Round,
            line_join: LineJoin::Round,
            ..Stroke::default()
        };

        // Soft white sticker border + crisp dark rim so the ball reads cleanly against white mustache/beard
        let mut out_pb = PathBuilder::new();
        out_pb.push_circle(mx, my, r + 2.6);
        if let Some(bo) = out_pb.finish() {
            p.set_color(Color::from_rgba8(246, 246, 243, 255));
            pixmap.fill_path(&bo, &p, FillRule::Winding, xf, None);
        }
        let mut ball_pb = PathBuilder::new();
        ball_pb.push_circle(mx, my, r);
        let ball_path = ball_pb.finish();
        if let Some(ref bp) = ball_path {
            let base = match self.kind {
                ToyKind::HoleyBall => Color::from_rgba8(242, 84, 53, 255),
                ToyKind::TennisBall => Color::from_rgba8(203, 232, 59, 255),
                ToyKind::Yarn => Color::from_rgba8(233, 181, 58, 255),
            };
            p.set_color(base);
            pixmap.fill_path(bp, &p, FillRule::Winding, xf, None);

            let (pw, ph) = (pixmap.width(), pixmap.height());
            if self.mask.as_ref().is_none_or(|m| m.width() != pw || m.height() != ph) {
                self.mask = Mask::new(pw, ph);
            }
            if let Some(ref mut mask) = self.mask {
                mask.clear();
                mask.fill_path(bp, FillRule::Winding, true, xf);
                let m = self.rot_m;
                if self.kind == ToyKind::HoleyBall {
                    let mut sh_b = PathBuilder::new();
                    sh_b.push_circle(mx + r * 0.24, my + r * 0.28, r * 0.96);
                    if let Some(sp) = sh_b.finish() {
                        p.set_color(Color::from_rgba8(204, 57, 31, 115));
                        pixmap.fill_path(&sp, &p, FillRule::Winding, xf, Some(mask));
                    }
                    let mut lit_b = PathBuilder::new();
                    lit_b.push_circle(mx - r * 0.28, my - r * 0.30, r * 0.58);
                    if let Some(lp) = lit_b.finish() {
                        p.set_color(Color::from_rgba8(255, 140, 110, 125));
                        pixmap.fill_path(&lp, &p, FillRule::Winding, xf, Some(mask));
                    }
                    let mut draw_hole = |pixmap: &mut Pixmap, hx: f32, hy: f32, rad_x: f32, rad_y: f32, ux: f32, uy: f32, col: Color| {
                        let mut pb = PathBuilder::new();
                        let tx = -uy;
                        let ty = ux;
                        for s in 0..20 {
                            let a = s as f32 / 20.0 * TAU;
                            let px = hx + tx * a.cos() * rad_x + ux * a.sin() * rad_y;
                            let py = hy + ty * a.cos() * rad_x + uy * a.sin() * rad_y;
                            if s == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
                        }
                        pb.close();
                        if let Some(fp) = pb.finish() {
                            p.set_color(col);
                            pixmap.fill_path(&fp, &p, FillRule::Winding, xf, Some(mask));
                        }
                    };
                    for u in &self.holes {
                        let k = m[0] * u[0] + m[1] * u[1] + m[2] * u[2];
                        let n = m[3] * u[0] + m[4] * u[1] + m[5] * u[2];
                        let v = m[6] * u[0] + m[7] * u[1] + m[8] * u[2];
                        let facing = v * CE + n * SE;
                        if facing <= 0.06 {
                            continue;
                        }
                        let hx = mx + k * r * 0.96;
                        let hy = my + (v * SE - n * CE) * r * 0.96;
                        let dl = (hx - mx).hypot(hy - my);
                        let (ux, uy) = if dl > 1e-3 { ((hx - mx) / dl, (hy - my) / dl) } else { (1.0, 0.0) };
                        let fs = facing.max(0.18);
                        draw_hole(pixmap, hx, hy, r * 0.36, r * 0.36 * fs, ux, uy, Color::from_rgba8(74, 72, 162, 255));
                        draw_hole(pixmap, hx, hy, r * 0.23, r * 0.23 * fs, ux, uy, Color::from_rgba8(20, 18, 46, 255));
                    }
                } else if self.kind == ToyKind::TennisBall {
                    let mut sb = PathBuilder::new();
                    let mut pen = false;
                    let n_pts = self.seam.len();
                    for i in 0..=n_pts {
                        let u = self.seam[i % n_pts];
                        let k = m[0] * u[0] + m[1] * u[1] + m[2] * u[2];
                        let n = m[3] * u[0] + m[4] * u[1] + m[5] * u[2];
                        let v = m[6] * u[0] + m[7] * u[1] + m[8] * u[2];
                        if v * CE + n * SE < -0.02 { pen = false; continue; }
                        let px = mx + k * r;
                        let py = my + (v * SE - n * CE) * r;
                        if pen { sb.line_to(px, py); } else { sb.move_to(px, py); pen = true; }
                    }
                    if let Some(sp) = sb.finish() {
                        p.set_color(Color::from_rgba8(246, 248, 242, 255));
                        pixmap.stroke_path(&sp, &p, &stroke((r * 0.135).max(1.8)), xf, Some(mask));
                    }
                }
            }
            // Crisp dark ink ring matching the Schnauzer's anime outline
            p.set_color(Color::from_rgba8(34, 34, 38, 235));
            pixmap.stroke_path(bp, &p, &stroke(1.4), xf, None);
        }
    }
}

#[allow(dead_code)]
pub fn render_yarn_preview(path: &Path) -> Result<(), String> {
    let mut pm = Pixmap::new(260, 220).ok_or_else(|| "alloc failed".to_string())?;
    pm.fill(Color::from_rgba8(234, 234, 234, 255));
    let mut yb = YarnBall::new(0.0, 0.0, 1000.0, 800.0, 1.5);
    yb.render_into(&mut pm, 110.0, 125.0);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    pm.save_png(path).map_err(|e| e.to_string())
}

pub fn render_tennis_preview(path: &Path) -> Result<(), String> {
    let mut pm = Pixmap::new(220, 220).ok_or_else(|| "alloc failed".to_string())?;
    pm.fill(Color::from_rgba8(234, 234, 234, 255));
    let mut yb = YarnBall::new(0.0, 0.0, 1000.0, 800.0, 1.8);
    yb.set_kind(ToyKind::TennisBall);
    yb.render_into(&mut pm, 110.0, 140.0);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    pm.save_png(path).map_err(|e| e.to_string())
}

pub fn render_holey_ball_preview(path: &Path) -> Result<(), String> {
    let mut pm = Pixmap::new(220, 220).ok_or_else(|| "alloc failed".to_string())?;
    pm.fill(Color::from_rgba8(234, 234, 234, 255));
    let mut yb = YarnBall::new(0.0, 0.0, 1000.0, 800.0, 1.8);
    yb.set_kind(ToyKind::HoleyBall);
    yb.render_into(&mut pm, 110.0, 140.0);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    pm.save_png(path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paw_hit_kicks_yarn_and_bounces_inside_bounds() {
        let mut yb = YarnBall::new(0.0, 0.0, 400.0, 300.0, 1.0);
        let (sx, sy) = yb.center_screen();
        assert!(!yb.on_paw_hit(MouseButton::Left, sx + 200.0, sy, 0.0, 1.0));
        // Clicking the visual center and upper edge must both launch the ball.
        assert!(yb.on_paw_hit(MouseButton::Left, sx, sy, 1.0, 1.0));
        assert!(yb.vx.hypot(yb.vz) > 500.0 && yb.vy > 100.0);
        yb.vx = 0.0;
        yb.vz = 0.0;
        yb.vy = 0.0;
        assert!(yb.on_paw_hit(MouseButton::Right, sx, sy - yb.r * 0.85, 0.5, 1.0));
        assert!(yb.vx.hypot(yb.vz) > 500.0 && yb.vy > 100.0);
        let prev_x = yb.x;
        for _ in 0..40 {
            yb.step(0.016, false);
        }
        assert!(yb.x != prev_x);
        assert!(yb.x >= yb.bounds.0 && yb.x <= yb.bounds.1);
        assert!(yb.z >= yb.bounds.2 && yb.z <= yb.bounds.3);
    }

    #[test]
    fn yarn_render_draws_sticker_and_gold_pixels() {
        let mut pm = Pixmap::new(260, 260).unwrap();
        let mut yb = YarnBall::new(0.0, 0.0, 1000.0, 800.0, 1.16);
        yb.render_into(&mut pm, 130.0, 130.0);
        let (mut white, mut gold, mut dark_gold) = (0usize, 0usize, 0usize);
        for px in pm.data().chunks_exact(4) {
            if px[3] > 200 {
                if px[0] > 235 && px[1] > 235 && px[2] > 230 {
                    white += 1;
                } else if px[0] > 215 && px[1] > 165 && px[2] < 80 {
                    gold += 1;
                } else if px[0] > 150 && px[0] < 210 && px[1] > 110 && px[2] < 50 {
                    dark_gold += 1;
                }
            }
        }
        assert!(white > 100, "white={white}");
        assert!(gold > 300, "gold={gold}");
        assert!(dark_gold > 40, "dark_gold={dark_gold}");
    }

    #[test]
    fn tennis_ball_renders_yellow_green_and_white_seam_and_bounces_higher() {
        let mut pm = Pixmap::new(220, 220).unwrap();
        let mut tb = YarnBall::new(0.0, 0.0, 600.0, 500.0, 1.5);
        tb.set_kind(ToyKind::TennisBall);
        tb.render_into(&mut pm, 110.0, 140.0);
        let (mut felt, mut white) = (0usize, 0usize);
        for px in pm.data().chunks_exact(4) {
            if px[3] > 200 {
                if px[0] > 235 && px[1] > 235 && px[2] > 230 {
                    white += 1;
                } else if px[1] > 180 && px[0] > 150 && px[2] < 120 {
                    felt += 1;
                }
            }
        }
        assert!(felt > 500, "felt={felt}");
        assert!(white > 120, "white={white}");
        let (sx, sy) = tb.center_screen();
        assert!(tb.on_paw_hit(MouseButton::Left, sx, sy, 0.5, 1.5));
        assert!(tb.vy >= 300.0);
    }

    #[test]
    fn holey_ball_renders_coral_orange_and_purple_holes() {
        let mut pm = Pixmap::new(220, 220).unwrap();
        let mut hb = YarnBall::new(0.0, 0.0, 600.0, 500.0, 1.6);
        hb.set_kind(ToyKind::HoleyBall);
        hb.render_into(&mut pm, 110.0, 140.0);
        let (mut orange, mut purple, mut crater) = (0usize, 0usize, 0usize);
        for px in pm.data().chunks_exact(4) {
            if px[3] > 200 {
                if px[0] > 200 && px[1] > 45 && px[1] < 155 && px[2] < 115 {
                    orange += 1;
                } else if px[2] > 100 && px[2] > px[1].saturating_add(20) && px[0] < 130 {
                    purple += 1;
                } else if px[0] < 55 && px[1] < 45 && px[2] > 25 && px[2] < 90 {
                    crater += 1;
                }
            }
        }
        assert!(orange > 140, "orange={orange}");
        assert!(purple > 65, "purple={purple}");
        assert!(crater > 30, "crater={crater}");
        let (sx, sy) = hb.center_screen();
        assert!(hb.on_paw_hit(MouseButton::Left, sx, sy, 0.5, 1.6));
        assert!(hb.vy >= 320.0);
    }

    #[test]
    fn holey_ball_is_smaller_than_yarn_and_supports_mouse_throw() {
        let mut b = YarnBall::new(0.0, 0.0, 800.0, 600.0, 1.16);
        let yarn_r = b.r;
        b.set_kind(ToyKind::HoleyBall);
        assert!(b.r < yarn_r * 0.80, "holey r={} vs yarn r={}", b.r, yarn_r);
        let x0 = b.x;
        let z0 = b.z;
        b.carry_air(x0 + 18.0, z0 + 10.0, 28.0, 0.016);
        assert!((b.y - 28.0).abs() < 1e-3);
        assert!(b.vx > 0.0 && b.vz > 0.0);
        b.throw_with_vel(2200.0, 0.0, 900.0);
        assert!(b.vx.hypot(b.vz) <= 1251.0);
        assert!(b.vy <= 640.0 && b.vy >= 210.0);
        b.set_held_in_mouth(123.0, 200.0, 19.0);
        assert!((b.x - 123.0).abs() < 1e-3 && (b.depth_y() - 200.0).abs() < 1e-2);
        assert_eq!(b.vx, 0.0);
        assert_eq!(b.vz, 0.0);
        assert_eq!(b.vy, 0.0);
    }

    #[test]
    fn parabolic_throw_scales_distance_and_arc_with_swipe_speed() {
        let sim = |vx: f32, vy: f32| -> (f32, f32, f32, f32) {
            let mut b = YarnBall::new(0.0, 0.0, 1800.0, 1000.0, 1.16);
            b.set_kind(ToyKind::HoleyBall);
            b.x = 200.0;
            b.z = 500.0 / SE;
            b.y = 26.0 * 1.16;
            b.throw_with_vel(vx, 0.0, vy);
            let (pred_x, pred_dy, pred_t) = b.predict_landing();
            let mut max_y = b.y;
            let mut land_x = b.x;
            let mut land_t = 0.0;
            let mut landed = false;
            for i in 1..=300 {
                b.step(0.01, false);
                max_y = max_y.max(b.y);
                if !landed && b.y <= 0.0 {
                    landed = true;
                    land_x = b.x;
                    land_t = i as f32 * 0.01;
                }
            }
            assert!((land_x - pred_x).abs() < 28.0, "land_x={land_x} pred_x={pred_x}");
            assert!((land_t - pred_t).abs() < 0.06, "land_t={land_t} pred_t={pred_t}");
            assert!((b.depth_y() - pred_dy).abs() < 5.0);
            (land_x - 200.0, max_y, land_t, pred_x)
        };
        let (d_soft, h_soft, t_soft, _) = sim(160.0, 290.0);
        let (d_hard, h_hard, t_hard, _) = sim(820.0, 580.0);
        assert!(d_hard > d_soft * 3.0, "hard={d_hard} vs soft={d_soft}");
        assert!(h_hard > h_soft * 1.8, "h_hard={h_hard} vs h_soft={h_soft}");
        assert!(t_hard > t_soft + 0.30, "t_hard={t_hard} vs t_soft={t_soft}");
    }
}
