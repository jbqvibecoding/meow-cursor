use std::f32::consts::{PI, SQRT_2, TAU};
use std::path::Path;

use tiny_skia::{
    BlendMode, Color, FillRule, FilterQuality, GradientStop, LineCap, LineJoin, LinearGradient,
    Mask, Paint, Path as SkPath, PathBuilder, Pixmap, PixmapPaint, Point, RadialGradient,
    SpreadMode, Stroke, Transform,
};

use crate::pet::{PetId, PetProfile, RenderStyle};
use crate::pose::{clamp01, mix, ss, ClipId, PetPose, Vec3, DEG};

const SE: f32 = 0.374_606_6; // sin(22°)
const CE: f32 = 0.927_183_87; // cos(22°)

const MAX_ELLIPSOIDS: usize = 160;
const N_DIR: usize = 48;
const SDF_PAD: f32 = 7.0;
const SDF_FAR: f32 = 30.0;

const PART_BODY: usize = 0;
const PART_TAIL: usize = 5;
const PART_SKULL: usize = 6;
const PART_EAR_L: usize = 7;
const PART_EAR_R: usize = 8;

const SH_LX: f32 = 0.34;
const SH_LZ: f32 = 0.13;
const SH_H: f32 = 34.0;

const EAR_TIP_X: f32 = 15.5;
const EAR_TIP_Y: f32 = 41.0;
const EAR_TIP_Z: f32 = -2.5;
const EAR_H: f32 = 25.0;

const INV_SQRT2: f32 = 1.0 / SQRT_2;

// ---------------------------------------------------------------------------
// 3D math helpers
// ---------------------------------------------------------------------------
#[inline]
fn v_add(a: Vec3, b: Vec3, s: f32) -> Vec3 {
    Vec3::new(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s)
}

#[inline]
fn v_sub(a: Vec3, b: Vec3) -> Vec3 {
    Vec3::new(a.x - b.x, a.y - b.y, a.z - b.z)
}

#[inline]
fn v_dot(a: Vec3, b: Vec3) -> f32 {
    a.x * b.x + a.y * b.y + a.z * b.z
}

#[inline]
fn v_len(a: Vec3) -> f32 {
    (a.x * a.x + a.y * a.y + a.z * a.z).sqrt()
}

#[inline]
fn v_nrm(a: Vec3, fallback: Vec3) -> Vec3 {
    let l = v_len(a);
    if l > 1e-6 {
        Vec3::new(a.x / l, a.y / l, a.z / l)
    } else {
        fallback
    }
}

#[inline]
fn v_lerp(a: Vec3, b: Vec3, t: f32) -> Vec3 {
    Vec3::new(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t))
}

#[inline]
fn v_cross(a: Vec3, b: Vec3) -> Vec3 {
    Vec3::new(
        a.y * b.z - a.z * b.y,
        a.z * b.x - a.x * b.z,
        a.x * b.y - a.y * b.x,
    )
}

#[inline]
fn v_bez(a: Vec3, b: Vec3, c: Vec3, t: f32) -> Vec3 {
    let k = 1.0 - t;
    let w0 = k * k;
    let w1 = 2.0 * k * t;
    let w2 = t * t;
    Vec3::new(
        a.x * w0 + b.x * w1 + c.x * w2,
        a.y * w0 + b.y * w1 + c.y * w2,
        a.z * w0 + b.z * w1 + c.z * w2,
    )
}

#[inline]
fn v_rot(v: Vec3, axis: Vec3, angle: f32) -> Vec3 {
    let (s, c) = angle.sin_cos();
    let d = v_dot(v, axis) * (1.0 - c);
    let cr = v_cross(axis, v);
    Vec3::new(
        v.x * c + cr.x * s + axis.x * d,
        v.y * c + cr.y * s + axis.y * d,
        v.z * c + cr.z * s + axis.z * d,
    )
}

#[derive(Clone, Copy)]
struct Pt2d {
    x: f32,
    y: f32,
    depth: f32,
}

#[inline]
fn project(v: Vec3) -> Pt2d {
    Pt2d {
        x: v.x,
        y: v.z * SE - v.y * CE,
        depth: v.z * CE + v.y * SE,
    }
}

#[derive(Clone, Copy)]
struct RootFrame {
    tx: f32,
    ty: f32,
    tz: f32,
    lift: f32,
    pivot_y: f32,
    sq: f32,
    kx: f32,
    ky: f32,
    sy: f32,
    cp: f32,
    sp: f32,
    cr: f32,
    sr: f32,
}

impl RootFrame {
    fn from_pose(pose: &PetPose) -> Self {
        let sq = pose.root.squash.clamp(0.4, 2.0);
        let kx = 1.0 / sq.sqrt();
        let (sy, ky) = pose.root.yaw.sin_cos();
        let (sp, cp) = pose.root.pitch.sin_cos();
        let (sr, cr) = pose.root.roll.sin_cos();
        Self {
            tx: pose.root.x,
            ty: pose.root.y,
            tz: pose.root.z,
            lift: 0.0,
            pivot_y: pose.root.pivot_y,
            sq,
            kx,
            ky,
            sy,
            cp,
            sp,
            cr,
            sr,
        }
    }

    #[inline]
    fn rot_raw(&self, x: f32, y: f32, z: f32) -> Vec3 {
        let ma = x * self.cr - y * self.sr;
        let wx = x * self.sr + y * self.cr;
        let b = wx * self.cp - z * self.sp;
        let u = wx * self.sp + z * self.cp;
        Vec3::new(ma * self.ky + u * self.sy, b, -ma * self.sy + u * self.ky)
    }

    #[inline]
    fn dir(&self, v: Vec3) -> Vec3 {
        self.rot_raw(v.x, v.y, v.z)
    }

    #[inline]
    fn vec(&self, v: Vec3) -> Vec3 {
        self.rot_raw(v.x * self.kx, v.y * self.sq, v.z * self.kx)
    }

    #[inline]
    fn pt(&self, v: Vec3) -> Vec3 {
        let w = self.rot_raw(v.x * self.kx, v.y * self.sq - self.pivot_y, v.z * self.kx);
        Vec3::new(
            w.x + self.tx,
            w.y + self.pivot_y + self.ty + self.lift,
            w.z + self.tz,
        )
    }
}

fn solve_ik(hip: Vec3, target: Vec3, mut l1: f32, mut l2: f32, pole: Vec3) -> (Vec3, Vec3) {
    let mut a = v_sub(target, hip);
    let mut d = v_len(a);
    let max_reach = (l1 + l2) * 0.985;
    let mut paw = target;
    if d > max_reach {
        let t = (d / max_reach).min(1.7);
        l1 *= t;
        l2 *= t;
        if d > max_reach * 1.7 {
            paw = v_add(hip, a, max_reach * 1.7 / d);
            a = v_sub(paw, hip);
            d = max_reach * 1.7;
        }
    }
    let e = v_nrm(a, Vec3::new(0.0, -1.0, 0.0));
    let s = d.max((l1 - l2).abs() + 0.5);
    let mut g = v_add(pole, e, -v_dot(pole, e));
    if v_len(g) < 0.05 {
        g = v_add(Vec3::new(0.0, 1.0, 0.0), e, -e.y);
    }
    g = v_nrm(g, Vec3::new(0.0, 1.0, 0.0));
    let m = ((l1 * l1 - l2 * l2 + s * s) / (2.0 * s)).clamp(-l1, l1);
    let w = (l1 * l1 - m * m).max(0.0).sqrt();
    let knee = v_add(v_add(hip, e, m), g, w);
    (knee, paw)
}

#[derive(Clone, Copy)]
struct SolvedLeg {
    hip: Vec3,
    knee: Vec3,
    paw: Vec3,
    foot: Vec3,
    toe: Vec3,
    dir: Vec3,
    side: f32,
    front: bool,
}

#[derive(Clone, Copy)]
struct EarSlice {
    x: f32,
    y: f32,
    z: f32,
    hw: f32,
    th: f32,
    a: f32,
    b: f32,
}

fn ear_bump(e: f32, r: f32, y: f32) -> f32 {
    r * (1.0 - (1.0 - (e / 34.0).min(1.0)).powf(y)).powf(0.86)
}

fn ear_slice(side: f32, pitch: f32, splay: f32, y: f32) -> EarSlice {
    let o = 1.0 + ear_bump(y, 10.4, 1.9);
    let i = 1.0 + ear_bump(y, 12.5, 1.6);
    let th = 1.0 + ear_bump(y, 9.5, 1.5);
    let k = ss(-34.0, -10.0, -y);
    let ax = EAR_TIP_X + (o - i) * 0.5;
    let ay = EAR_TIP_Y - y;
    let az = EAR_TIP_Z + 0.06 * y;
    let (gx, gy, gz) = (15.0, 13.0, -2.0);
    let ga = -pitch * k;
    let gb = -splay * k;
    let mut wx = ax - gx;
    let mut wy = ay - gy;
    let mut wz = az - gz;
    let (sa, ca) = ga.sin_cos();
    let ny = wy * ca - wz * sa;
    wz = wy * sa + wz * ca;
    wy = ny;
    let (sb, cb) = gb.sin_cos();
    let nx = wx * cb - wy * sb;
    wy = wx * sb + wy * cb;
    wx = nx;
    EarSlice {
        x: side * (gx + wx),
        y: gy + wy,
        z: gz + wz,
        hw: (o + i) * 0.5,
        th,
        a: ga,
        b: side * gb,
    }
}

struct SolvedRig {
    frame: RootFrame,
    pelvis: Vec3,
    chest: Vec3,
    spine: Vec3,
    mid: Vec3,
    neck_ctl: Vec3,
    neck: Vec3,
    head: Vec3,
    head_x: Vec3,
    head_y: Vec3,
    head_z: Vec3,
    back: Vec3,
    up: f32,
    sl: f32,
    ear_l_base: Vec3,
    ear_l_tip: Vec3,
    ear_r_base: Vec3,
    ear_r_tip: Vec3,
    legs: [SolvedLeg; 4],
    tail: Vec<Vec3>,
    chest_at: usize,
    tail_n: usize,
    tail_r0: f32,
    tail_r1: f32,
}

impl SolvedRig {
    #[inline]
    fn hp(&self, x: f32, y: f32, z: f32) -> Vec3 {
        Vec3::new(
            self.head.x + self.head_x.x * x + self.head_y.x * y + self.head_z.x * z,
            self.head.y + self.head_x.y * x + self.head_y.y * y + self.head_z.y * z,
            self.head.z + self.head_x.z * x + self.head_y.z * y + self.head_z.z * z,
        )
    }

    #[inline]
    fn tr(&self, idx: f32) -> f32 {
        mix(self.tail_r0, self.tail_r1, (idx / self.tail_n as f32).powf(0.9))
    }
}

fn solve_rig(pose: &PetPose, profile: &PetProfile) -> SolvedRig {
    let mut f = RootFrame::from_pose(pose);
    let pelvis_l = Vec3::new(pose.pelvis.x, pose.pelvis.y, pose.pelvis.z);
    let chest_l = Vec3::new(pose.chest.x, pose.chest.y, pose.chest.z);
    let a = v_sub(chest_l, pelvis_l);
    let i = v_nrm(a, Vec3::new(0.0, 0.0, 1.0));
    let sl = v_len(a);
    let up = ss(0.05, 0.85, i.y);
    let e = v_nrm(Vec3::new(a.x, 0.0, a.z.max(-6.0) + 9.0 + 6.0 * up), Vec3::new(0.0, 0.0, 1.0));
    let s = Vec3::new(e.z, 0.0, -e.x);

    let hip_off = |base: Vec3, side: f32, uq: f32, pa: f32, cq: f32, dq: f32| {
        let (sd, cd) = dq.sin_cos();
        let kv = side * uq;
        let uv = -pa;
        let fv = kv * cd - uv * sd;
        let gv = kv * sd + uv * cd;
        v_add(v_add(Vec3::new(base.x, base.y + gv, base.z), s, fv), e, cq)
    };

    let mut back_l = Vec3::new(-e.x * up, 1.0 - up, -e.z * up);
    back_l = v_nrm(v_add(back_l, i, -v_dot(back_l, i)), Vec3::new(0.0, 1.0, 0.0));
    let w = (1.5 + (28.0 - sl) * 0.35).clamp(-2.0, 7.0);
    let mid_l = v_add(v_lerp(pelvis_l, chest_l, 0.5), back_l, w);

    let ma = 8.0 - (f.pt(pelvis_l).y - pose.root.y).min(f.pt(chest_l).y - pose.root.y);
    f.lift = ma.max(0.0);

    let (hy, chy) = pose.head.yaw.sin_cos();
    let (hp_s, hp_c) = pose.head.pitch.sin_cos();
    let (hr_s, hr_c) = pose.head.roll.sin_cos();
    let rot_head = |x: f32, y: f32, z: f32| {
        let pa = x * hr_c - y * hr_s;
        let cq = x * hr_s + y * hr_c;
        let dq = cq * hp_c - z * hp_s;
        let nq = cq * hp_s + z * hp_c;
        Vec3::new(pa * chy + nq * hy, dq, -pa * hy + nq * chy)
    };
    let hs = profile.head_scale;
    let head_x = f.vec(rot_head(hs, 0.0, 0.0));
    let head_y = f.vec(rot_head(0.0, hs, 0.0));
    let head_z = f.vec(rot_head(0.0, 0.0, hs));
    let mut head_w = f.pt(v_lerp(chest_l, Vec3::new(pose.head.x, pose.head.y, pose.head.z), profile.head_pull));
    let skull = profile.skull;
    let min_head_h = (head_x.y * skull[0]).hypot((head_y.y * skull[1]).hypot(head_z.y * skull[2]));
    head_w.y += (min_head_h - (head_w.y - pose.root.y)).max(0.0);

    let hp_fn = |x: f32, y: f32, z: f32| {
        Vec3::new(
            head_w.x + head_x.x * x + head_y.x * y + head_z.x * z,
            head_w.y + head_x.y * x + head_y.y * y + head_z.y * z,
            head_w.z + head_x.z * x + head_y.z * y + head_z.z * z,
        )
    };

    let leg_specs = [
        (0usize, 1.0f32, true, pose.leg_fl),
        (1, -1.0, true, pose.leg_fr),
        (2, 1.0, false, pose.leg_bl),
        (3, -1.0, false, pose.leg_br),
    ];
    let mut legs = [SolvedLeg {
        hip: Vec3::new(0.0, 0.0, 0.0),
        knee: Vec3::new(0.0, 0.0, 0.0),
        paw: Vec3::new(0.0, 0.0, 0.0),
        foot: Vec3::new(0.0, 0.0, 0.0),
        toe: Vec3::new(0.0, 0.0, 0.0),
        dir: Vec3::new(0.0, 0.0, 1.0),
        side: 1.0,
        front: true,
    }; 4];
    for (idx, side, front, lp) in leg_specs {
        let hip_l = if front {
            hip_off(chest_l, side, 8.6, 5.0 + up, 1.0 + 9.5 * up, pose.chest.roll)
        } else {
            hip_off(pelvis_l, side, 9.2 + 2.0 * up, 5.0 - 4.0 * up, 2.5 * up, pose.pelvis.roll)
        };
        let dq = ss(4.0, 16.0, lp.y);
        let nq = lp.curl.clamp(0.0, 1.0);
        let rv = v_nrm(v_add(Vec3::new(0.1 * side, 0.0, 1.0), e, 0.6), Vec3::new(0.0, 0.0, 1.0));
        let kv = Vec3::new(lp.x, lp.y + 4.6, lp.z);
        let uv = v_nrm(v_sub(kv, hip_l), Vec3::new(0.0, -1.0, 0.0));
        let fv = v_cross(uv, s);
        let gv = if front { -1.0 } else { 1.0 };
        let us = v_dot(uv, s);
        let pole = v_add(
            v_add(Vec3::new(fv.x * gv, fv.y * gv, fv.z * gv), if front { Vec3::new(0.0, 1.0, 0.0) } else { e }, 0.7 * gv * us * us),
            s,
            0.28 * side,
        );
        let (knee_l, paw_l) = if front {
            solve_ik(hip_l, kv, profile.upper, profile.fore, pole)
        } else {
            solve_ik(hip_l, kv, profile.thigh, profile.shin, pole)
        };
        let lv = v_nrm(
            v_add(v_nrm(v_sub(paw_l, knee_l), Vec3::new(0.0, -1.0, 0.0)), e, if front { 0.9 } else { 0.0 }),
            rv,
        );
        let mut dir = v_nrm(v_lerp(rv, lv, dq * 0.85), rv);
        dir = v_nrm(v_lerp(dir, Vec3::new(0.0, -1.0, -0.25), nq * 0.8), rv);
        let mut foot_l = v_add(paw_l, dir, 1.8);
        foot_l.y -= 0.2;
        legs[idx] = SolvedLeg {
            hip: f.pt(hip_l),
            knee: f.pt(knee_l),
            paw: f.pt(paw_l),
            foot: f.pt(foot_l),
            toe: f.pt(v_add(foot_l, dir, 6.5)),
            dir,
            side,
            front,
        };
    }

    // Ground-clamped 12-segment articulated tail.
    let aa = pose.tail;
    let sn = profile.tail_n;
    let ra = profile.tail_len / sn as f32;
    let (slift, clift) = aa.lift.sin_cos();
    let mut ca = Vec3::new(-e.x * clift, slift, -e.z * clift);
    let mut d = Vec3::new(e.x * slift, clift, e.z * slift);
    ca = v_rot(ca, Vec3::new(0.0, 1.0, 0.0), -aa.side);
    d = v_rot(d, Vec3::new(0.0, 1.0, 0.0), -aa.side);
    let mut base_t = v_add(v_add(v_add(pelvis_l, i, -9.0 - up), e, -3.0 - 7.0 * up), back_l, 3.0 * (1.0 - up));
    if profile.tail_pom_r > 0.0 && up > 0.05 {
        base_t = v_add(v_add(base_t, e, -2.8 * up), Vec3::new(0.0, 1.0, 0.0), 4.2 * up);
    }
    ca = f.dir(ca);
    d = f.dir(d);

    let tr = |k: f32| mix(profile.tail_r0, profile.tail_r1, (k / sn as f32).powf(0.9));
    let mut tail = Vec::with_capacity(sn + 1);
    let mut t0 = f.pt(base_t);
    let ia = aa.ground.clamp(0.0, 1.0);
    if ia > 0.0 {
        t0.y = t0.y.max(mix(t0.y, pose.root.y + tr(0.0), ia));
    }
    tail.push(t0);

    let mut sa_prev = 0.0f32;
    let cq_init = f.dir(v_rot(Vec3::new(-e.x, 0.0, -e.z), Vec3::new(0.0, 1.0, 0.0), -aa.side));
    let cql = cq_init.x.hypot(cq_init.z);
    let (mut cqx, mut cqz) = if cql > 0.05 { (cq_init.x / cql, cq_init.z / cql) } else { (0.0, 1.0) };

    for nq in 1..=sn {
        let xa = v_cross(d, ca);
        let uq = nq as f32 / sn as f32;
        let pa = aa.wave * (aa.phase - 3.6 * uq).sin() * (0.15 + 0.85 * uq);
        let cq = aa.curl_side / sn as f32 + (pa - sa_prev);
        let dq = aa.curl_up / sn as f32;
        sa_prev = pa;
        let nqv = v_nrm(v_add(ca, xa, -cq.clamp(-1.2, 1.2).tan()), Vec3::new(0.0, 0.0, 1.0));
        let (sdq, cdq) = dq.sin_cos();
        let rv = v_add(Vec3::new(nqv.x * cdq, nqv.y * cdq, nqv.z * cdq), d, sdq);
        d = v_nrm(v_add(d, nqv, -sdq / cdq.max(0.2)), Vec3::new(0.0, 1.0, 0.0));
        ca = v_nrm(rv, Vec3::new(0.0, 0.0, 1.0));
        d = v_nrm(v_add(d, ca, -v_dot(d, ca)), Vec3::new(0.0, 1.0, 0.0));
        let prev = tail[nq - 1];
        let mut uv = v_add(prev, ca, ra);
        let fv = pose.root.y + tr(nq as f32);
        if ia > 0.0 && uv.y < fv {
            let gv = uv;
            let dv = d;
            let kv = ((fv - uv.y) / ra).min(1.0);
            let lv = mix(uv.y, fv, ia);
            let fv2 = (lv - prev.y).clamp(-ra, ra);
            let tv = (ra * ra - fv2 * fv2).max(0.05).sqrt();
            let zv = (0.45 - (ca.x * cqx + ca.z * cqz)).max(0.0);
            let mut zvx = ca.x + cqx * zv;
            let mut wvz = ca.z + cqz * zv;
            let jv = zvx.hypot(wvz).max(1e-6);
            zvx /= jv;
            wvz /= jv;
            uv = Vec3::new(prev.x + zvx * tv, lv, prev.z + wvz * tv);
            ca = v_nrm(v_sub(uv, prev), ca);
            d = v_add(d, Vec3::new(0.0, 1.0, 0.0), 3.0 * kv * ia);
            d = v_nrm(v_add(d, ca, -v_dot(d, ca)), Vec3::new(0.0, 1.0, 0.0));
            if ia < 1.0 {
                uv = v_lerp(gv, uv, ia);
                ca = v_nrm(v_sub(uv, prev), ca);
                d = v_lerp(dv, d, ia);
                d = v_nrm(v_add(d, ca, -v_dot(d, ca)), dv);
            }
        }
        let gv = ca.x.hypot(ca.z);
        let dvx = cqx * (1.0 - gv) + ca.x;
        let dvz = cqz * (1.0 - gv) + ca.z;
        let lvv = dvx.hypot(dvz).max(1.0);
        cqx = dvx / lvv;
        cqz = dvz / lvv;
        tail.push(uv);
    }

    let neck_ctl_l = v_add(chest_l, i, 6.0);
    let pelvis_w = f.pt(pelvis_l);
    let chest_w = f.pt(chest_l);
    let mid_w = f.pt(mid_l);
    let neck_ctl_w = f.pt(neck_ctl_l);
    let neck_w = v_lerp(neck_ctl_w, head_w, 0.45);
    let spine_w = f.pt(v_lerp(v_lerp(pelvis_l, chest_l, 0.5), mid_l, 0.5));

    let (ear_l_base, ear_l_tip, ear_r_base, ear_r_tip) = if profile.folded_ears {
        let ll = (pose.ear_l.pitch * 1.45 + pose.ear_l.splay * 0.40).clamp(-0.18, 1.15);
        let lr = (pose.ear_r.pitch * 1.45 + pose.ear_r.splay * 0.40).clamp(-0.18, 1.15);
        (
            hp_fn(10.4, 18.0 + ll * 1.4, 2.2),
            hp_fn(14.2 + ll * 3.0, 12.2 + ll * 3.4, 7.6 + ll * 1.6),
            hp_fn(-10.4, 18.0 + lr * 1.4, 2.2),
            hp_fn(-(14.2 + lr * 3.0), 12.2 + lr * 3.4, 7.6 + lr * 1.6),
        )
    } else {
        let el_t = ear_slice(1.0, pose.ear_l.pitch, pose.ear_l.splay, 0.0);
        let el_b = ear_slice(1.0, pose.ear_l.pitch, pose.ear_l.splay, EAR_H);
        let er_t = ear_slice(-1.0, pose.ear_r.pitch, pose.ear_r.splay, 0.0);
        let er_b = ear_slice(-1.0, pose.ear_r.pitch, pose.ear_r.splay, EAR_H);
        (
            hp_fn(el_b.x, el_b.y, el_b.z),
            hp_fn(el_t.x, el_t.y, el_t.z),
            hp_fn(er_b.x, er_b.y, er_b.z),
            hp_fn(er_t.x, er_t.y, er_t.z),
        )
    };

    SolvedRig {
        frame: f,
        pelvis: pelvis_w,
        chest: chest_w,
        spine: spine_w,
        mid: mid_w,
        neck_ctl: neck_ctl_w,
        neck: neck_w,
        head: head_w,
        head_x,
        head_y,
        head_z,
        back: f.dir(back_l),
        up,
        sl,
        ear_l_base,
        ear_l_tip,
        ear_r_base,
        ear_r_tip,
        legs,
        tail,
        chest_at: 0,
        tail_n: sn,
        tail_r0: profile.tail_r0,
        tail_r1: profile.tail_r1,
    }
}

#[derive(Clone, Copy)]
struct Span {
    part: usize,
    a: usize,
    b: usize,
    rim: u8,
}

#[derive(Clone, Copy)]
struct Ellipsoid {
    part: u8,
    y3d: f32,
    mx: f32,
    my: f32,
    mz: f32,
    oq: f32,
    hq: f32,
    jq: f32,
    av: f32,
    mv: f32,
    dv: f32,
    mvt: f32,
    wt: f32,
    h_depth: f32,
    vq: f32,
    pq: f32,
    rax: f32,
    faz: f32,
    wa: f32,
    la: f32,
    ya: f32,
    sh_s: f32,
    u: f32,
}

impl Default for Ellipsoid {
    fn default() -> Self {
        Self {
            part: 0, y3d: 0.0, mx: 0.0, my: 0.0, mz: 0.0,
            oq: 0.0, hq: 0.0, jq: 0.0, av: 0.0, mv: 0.0, dv: 0.0,
            mvt: 0.0, wt: 0.0, h_depth: 0.0, vq: 0.0, pq: 0.0,
            rax: 0.0, faz: 0.0, wa: 0.0, la: 0.0, ya: 0.0, sh_s: 0.0,
            u: 0.0,
        }
    }
}

pub struct RigRenderer {
    cos_t: [f32; N_DIR],
    sin_t: [f32; N_DIR],
    ells: Vec<Ellipsoid>,
    spans: Vec<Span>,
    cx: Vec<f32>,
    cy: Vec<f32>,
    sup: Vec<f32>,
    sh_m: Vec<f32>,
    part_sdf: [Vec<f32>; 9],
    ya: Vec<f32>,
    ta: Vec<f32>,
    y_tmp: Vec<f32>,
    sq_next: Vec<i32>,
    cap: usize,
    gw: usize,
    gh: usize,
    x0: f32,
    y0: f32,
    step: f32,
    sup_buf: [f32; N_DIR],
    mask_buf: Vec<u8>,
    lit_cap: usize,
    lit_n: Vec<f32>,
    lit_h: Vec<f32>,
    lit_w: Vec<f32>,
    lit_ao: Vec<f32>,
    lit_rim: Vec<f32>,
    lit_tmp: Vec<f32>,
    lit_pm: Option<Pixmap>,
    coat_cap: usize,
    coat_r: Vec<f32>,
    coat_g: Vec<f32>,
    coat_b: Vec<f32>,
    coat_z: Vec<f32>,
    coat_u: Vec<f32>,
    coat_w: Vec<f32>,
    coat_part: Vec<u8>,
    coat_crease: Vec<f32>,
    coat_pm: Option<Pixmap>,
    style: RenderStyle,
}

impl RigRenderer {
    pub fn new() -> Self {
        let mut cos_t = [0.0f32; N_DIR];
        let mut sin_t = [0.0f32; N_DIR];
        for i in 0..N_DIR {
            let a = i as f32 / N_DIR as f32 * TAU;
            cos_t[i] = a.cos();
            sin_t[i] = a.sin();
        }
        Self {
            cos_t,
            sin_t,
            ells: Vec::with_capacity(MAX_ELLIPSOIDS),
            spans: Vec::with_capacity(24),
            cx: vec![0.0; MAX_ELLIPSOIDS * N_DIR],
            cy: vec![0.0; MAX_ELLIPSOIDS * N_DIR],
            sup: vec![0.0; MAX_ELLIPSOIDS * N_DIR],
            sh_m: vec![0.0; MAX_ELLIPSOIDS * N_DIR],
            part_sdf: std::array::from_fn(|_| Vec::new()),
            ya: Vec::new(),
            ta: Vec::new(),
            y_tmp: Vec::new(),
            sq_next: Vec::new(),
            cap: 0,
            gw: 0,
            gh: 0,
            x0: 0.0,
            y0: 0.0,
            step: 1.0,
            sup_buf: [0.0; N_DIR],
            mask_buf: Vec::new(),
            lit_cap: 0,
            lit_n: Vec::new(),
            lit_h: Vec::new(),
            lit_w: Vec::new(),
            lit_ao: Vec::new(),
            lit_rim: Vec::new(),
            lit_tmp: Vec::new(),
            lit_pm: None,
            coat_cap: 0,
            coat_r: Vec::new(),
            coat_g: Vec::new(),
            coat_b: Vec::new(),
            coat_z: Vec::new(),
            coat_u: Vec::new(),
            coat_w: Vec::new(),
            coat_part: Vec::new(),
            coat_crease: Vec::new(),
            coat_pm: None,
            style: RenderStyle::Soft3d,
        }
    }

    #[allow(dead_code)]
    pub const fn style(&self) -> RenderStyle {
        self.style
    }

    pub fn set_style(&mut self, style: RenderStyle) {
        self.style = style;
    }

    fn push_ell(
        &mut self,
        part: usize,
        p: Vec3,
        mut e0: f32,
        mut e1: f32,
        mut e2: f32,
        mut e3: f32,
        mut e4: f32,
        mut e5: f32,
        floor_y: Option<f32>,
    ) -> usize {
        if let Some(gy) = floor_y {
            let m = e3.max(0.0).sqrt();
            let dy = p.y - gy;
            if dy < m && m > 1e-4 {
                let j = (dy / m).max(0.3);
                let u = j.powf(-0.22);
                e1 *= j * u;
                e4 *= j * u;
                e3 *= j * j;
                e0 *= u * u;
                e2 *= u * u;
                e5 *= u * u;
            }
        }
        let s = e0;
        let g = e2 * SE - e1 * CE;
        let m = e5 * SE * SE - 2.0 * e4 * SE * CE + e3 * CE * CE;
        let w = e2 * CE + e1 * SE;
        let t = e5 * SE * CE + e4 * (SE * SE - CE * CE) - e3 * SE * CE;
        let ma = e5 * CE * CE + 2.0 * e4 * SE * CE + e3 * SE * SE;
        let det = (s * m - g * g).max(1e-6);
        let av = m / det;
        let mv = -g / det;
        let dv = s / det;
        let mvt = av * w + mv * t;
        let wt = mv * w + dv * t;
        let h_depth = (ma - (mvt * w + wt * t)).max(0.0);

        let b = (-(p.y.max(0.0)) / SH_H).exp();
        let lx = SH_LX * b;
        let lz = SH_LZ * b;
        let qh = SH_H * (1.0 - b);
        let rax = p.x + SH_LX * qh;
        let faz = p.z + SH_LZ * qh;
        let wa = e0 + 2.0 * lx * e1 + lx * lx * e3;
        let la = e2 + lx * e4 + lz * e1 + lx * lz * e3;
        let ya = e5 + 2.0 * lz * e4 + lz * lz * e3;
        let sm = (wa + ya) * 0.5;
        let sp = ((wa - ya) * 0.5).hypot(la);
        let sh_s = (if part >= PART_EAR_L { sm + sp } else { sm - sp }).max(0.0).sqrt();

        let idx = self.ells.len();
        self.ells.push(Ellipsoid {
            part: part as u8,
            y3d: p.y,
            mx: p.x,
            my: p.z * SE - p.y * CE,
            mz: p.z * CE + p.y * SE,
            oq: s,
            hq: g,
            jq: m,
            av,
            mv,
            dv,
            mvt,
            wt,
            h_depth,
            vq: s + m,
            pq: ((s + m) * 0.5).max(0.0).sqrt(),
            rax,
            faz,
            wa,
            la,
            ya,
            sh_s,
            u: 0.0,
        });
        idx
    }

    fn build_ellipsoids(&mut self, rig: &mut SolvedRig, pose: &PetPose, profile: &PetProfile, hi: bool) {
        self.ells.clear();
        self.spans.clear();
        let f = &rig.frame;
        let up = rig.up;
        let ry = pose.root.y;
        let h0 = f.vec(Vec3::new(1.0, 0.0, 0.0));
        let h1 = f.vec(Vec3::new(0.0, 1.0, 0.0));
        let h2 = f.vec(Vec3::new(0.0, 0.0, 1.0));
        let gg = |ax: fn(&Vec3) -> f32, bx: fn(&Vec3) -> f32| ax(&h0) * bx(&h0) + ax(&h1) * bx(&h1) + ax(&h2) * bx(&h2);
        let m = [
            gg(|v| v.x, |v| v.x),
            gg(|v| v.x, |v| v.y),
            gg(|v| v.x, |v| v.z),
            gg(|v| v.y, |v| v.y),
            gg(|v| v.y, |v| v.z),
            gg(|v| v.z, |v| v.z),
        ];

        let push_iso = |this: &mut Self, part: usize, p: Vec3, r: f32, fl: Option<f32>| {
            let r2 = r * r;
            this.push_ell(part, p, m[0] * r2, m[1] * r2, m[2] * r2, m[3] * r2, m[4] * r2, m[5] * r2, fl)
        };
        let push_aniso = |this: &mut Self, part: usize, p: Vec3, a0: Vec3, a1: Vec3, a2: Vec3, d0: f32, d1: f32, d2: f32| {
            let x2 = d0 * d0;
            let y2 = d1 * d1;
            let z2 = d2 * d2;
            this.push_ell(
                part,
                p,
                a0.x * a0.x * x2 + a1.x * a1.x * y2 + a2.x * a2.x * z2,
                a0.x * a0.y * x2 + a1.x * a1.y * y2 + a2.x * a2.y * z2,
                a0.x * a0.z * x2 + a1.x * a1.z * y2 + a2.x * a2.z * z2,
                a0.y * a0.y * x2 + a1.y * a1.y * y2 + a2.y * a2.y * z2,
                a0.y * a0.z * x2 + a1.y * a1.z * y2 + a2.y * a2.z * z2,
                a0.z * a0.z * x2 + a1.z * a1.z * y2 + a2.z * a2.z * z2,
                None,
            )
        };

        // Body
        let b0 = self.ells.len();
        let sc = (28.0 / rig.sl.max(8.0)).powf(0.25).clamp(0.93, 1.13);
        let rp = mix(profile.body_pelvis[0], profile.body_pelvis[1], up) * sc;
        let rm = mix(profile.body_mid[0], profile.body_mid[1], up) * sc;
        let rc = mix(profile.body_chest[0], profile.body_chest[1], up) * sc;
        let rn = mix(profile.body_neck[0], profile.body_neck[1], up);
        let u_cnt = if hi { 10 } else { 5 };
        let d_cnt = if hi { 8 } else { 3 };
        for i in 0..=u_cnt {
            let t = i as f32 / u_cnt as f32;
            let k = 1.0 - t;
            let rad = k * k * rp + 2.0 * t * k * rm + t * t * rc;
            let eidx = push_iso(self, PART_BODY, v_bez(rig.pelvis, rig.mid, rig.chest, t), rad, Some(ry));
            self.ells[eidx].u = t;
        }
        rig.chest_at = b0 + u_cnt;
        for i in 1..=d_cnt {
            let t = i as f32 / d_cnt as f32;
            let rad = mix(rc, rn, t.sqrt());
            let eidx = push_iso(self, PART_BODY, v_bez(rig.chest, rig.neck_ctl, rig.head, t), rad, Some(ry));
            self.ells[eidx].u = 1.0 + t;
        }
        self.spans.push(Span { part: PART_BODY, a: b0, b: self.ells.len() - 1, rim: 0 });

        // 4 legs
        for li in 0..4 {
            let lg = rig.legs[li];
            let anchor = v_lerp(lg.hip, if lg.front { rig.chest } else { rig.pelvis }, 0.22);
            let b = self.ells.len();
            let ctrl = Vec3::new(
                lg.knee.x * 1.7 - (lg.hip.x + lg.paw.x) * 0.35,
                lg.knee.y * 1.7 - (lg.hip.y + lg.paw.y) * 0.35,
                lg.knee.z * 1.7 - (lg.hip.z + lg.paw.z) * 0.35,
            );
            let r0 = if lg.front { profile.leg_front[0] } else { mix(profile.leg_back[0][0], profile.leg_back[0][1], up) };
            let r1 = if lg.front { profile.leg_front[1] } else { mix(profile.leg_back[1][0], profile.leg_back[1][1], up) };
            let r2 = profile.paw;
            let cnt = if hi { 8 } else { 4 };
            for i in 0..=cnt {
                let t = i as f32 / cnt as f32;
                let k = 1.0 - t;
                let rad = k * k * r0 + 2.0 * t * k * r1 + t * t * r2;
                let eidx = push_iso(self, 1 + li, v_bez(anchor, ctrl, lg.paw, t), rad, Some(ry));
                self.ells[eidx].u = t * 0.88;
            }
            let ia = f.vec(lg.dir);
            let n0 = profile.foot[0] * profile.foot[0];
            let sa = profile.foot[1] * profile.foot[1] - n0;
            let cq = v_nrm(v_cross(Vec3::new(0.0, 1.0, 0.0), lg.dir), Vec3::new(1.0, 0.0, 0.0));
            let va = f.vec(cq);
            let sq2 = profile.foot[2] * profile.foot[2] - n0;
            let fidx = self.push_ell(
                1 + li,
                lg.foot,
                m[0] * n0 + ia.x * ia.x * sa + va.x * va.x * sq2,
                m[1] * n0 + ia.x * ia.y * sa + va.x * va.y * sq2,
                m[2] * n0 + ia.x * ia.z * sa + va.x * va.z * sq2,
                m[3] * n0 + ia.y * ia.y * sa + va.y * va.y * sq2,
                m[4] * n0 + ia.y * ia.z * sa + va.y * va.z * sq2,
                m[5] * n0 + ia.z * ia.z * sa + va.z * va.z * sq2,
                Some(ry),
            );
            self.ells[fidx].u = 1.0;
            self.spans.push(Span { part: 1 + li, a: b, b: self.ells.len() - 1, rim: 1 });
        }

        // Tail
        let tb = self.ells.len();
        let tn = rig.tail_n;
        for i in 0..=tn {
            push_iso(self, PART_TAIL, rig.tail[i], rig.tr(i as f32), None);
            if hi && i < tn {
                let p0 = rig.tail[i.saturating_sub(1)];
                let p1 = rig.tail[i];
                let p2 = rig.tail[i + 1];
                let p3 = rig.tail[(i + 2).min(tn)];
                let pm = Vec3::new(
                    (9.0 * (p1.x + p2.x) - p0.x - p3.x) / 16.0,
                    (9.0 * (p1.y + p2.y) - p0.y - p3.y) / 16.0,
                    (9.0 * (p1.z + p2.z) - p0.z - p3.z) / 16.0,
                );
                push_iso(self, PART_TAIL, pm, rig.tr(i as f32 + 0.5), None);
            }
        }
        if profile.tail_pom_r > 0.0 {
            push_iso(self, PART_TAIL, rig.tail[tn], profile.tail_pom_r, None);
        }
        self.spans.push(Span { part: PART_TAIL, a: tb, b: self.ells.len() - 1, rim: 1 });

        // Skull (+ boxy Schnauzer brow shelf, forward snout bridge, mustache curtains, and flat-bottomed beard)
        let sb = self.ells.len();
        let sk = profile.skull;
        push_aniso(self, PART_SKULL, rig.head, rig.head_x, rig.head_y, rig.head_z, sk[0], sk[1], sk[2]);
        if profile.muzzle > 0.0 {
            let mz = profile.muzzle;
            // Slim brow shelf
            push_aniso(self, PART_SKULL, rig.hp(7.4, 9.8, 13.4), rig.head_x, rig.head_y, rig.head_z, 4.8 * mz, 2.4 * mz, 4.2 * mz);
            push_aniso(self, PART_SKULL, rig.hp(-7.4, 9.8, 13.4), rig.head_x, rig.head_y, rig.head_z, 4.8 * mz, 2.4 * mz, 4.2 * mz);
            // Proud boxy forward Schnauzer muzzle bridge (flat top ridge & crisp stop in front of eye)
            push_aniso(self, PART_SKULL, rig.hp(0.0, -2.4, 19.8), rig.head_x, rig.head_y, rig.head_z, 7.8 * mz, 4.4 * mz, 9.2 * mz);
            // Plush mustache curtains
            push_aniso(self, PART_SKULL, rig.hp(6.4, -7.2, 20.6), rig.head_x, rig.head_y, rig.head_z, 6.8 * mz, 6.8 * mz, 8.6 * mz);
            push_aniso(self, PART_SKULL, rig.hp(-6.4, -7.2, 20.6), rig.head_x, rig.head_y, rig.head_z, 6.8 * mz, 6.8 * mz, 8.6 * mz);
            // Deep boxy Schnauzer beard block
            push_aniso(self, PART_SKULL, rig.hp(0.0, -10.8, 20.2), rig.head_x, rig.head_y, rig.head_z, 9.0 * mz, 5.2 * mz, 8.8 * mz);
        }
        self.spans.push(Span { part: PART_SKULL, a: sb, b: self.ells.len() - 1, rim: 2 });

        // Ears (upright pointed cat ears OR semi-perky high-set quadratic-Bezier folded V-ears for Schnauzer)
        for (part, side, ep) in [(PART_EAR_L, 1.0f32, pose.ear_l), (PART_EAR_R, -1.0f32, pose.ear_r)] {
            let eb = self.ells.len();
            let cnt = if hi { 12 } else { 6 };
            if profile.folded_ears {
                let lift = (ep.pitch * 1.45 + ep.splay * 0.40).clamp(-0.18, 1.15);
                for i in 0..cnt {
                    let t = i as f32 / (cnt - 1) as f32;
                    let (lx, ly, lz) = if t < 0.46 {
                        let u = t / 0.46;
                        let om = 1.0 - u;
                        (
                            side * (om * om * 10.4 + 2.0 * om * u * 16.2 + u * u * 20.2),
                            om * om * (18.0 + lift * 1.4)
                                + 2.0 * om * u * (19.4 + lift * 1.8)
                                + u * u * (14.6 + lift * 1.6),
                            om * om * 2.2 + 2.0 * om * u * 0.4 + u * u * (-1.8),
                        )
                    } else {
                        let u = (t - 0.46) / 0.54;
                        (
                            side * mix(19.0, 14.2 + lift * 3.0, u),
                            mix(15.8 + lift * 1.6, 12.2 + lift * 3.4, u),
                            mix(-0.4, 7.6 + lift * 1.6, u),
                        )
                    };
                    let hw = mix(3.8, 2.0, t);
                    let hh = mix(2.4, 1.8, t);
                    let th = mix(3.4, 2.2, t);
                    push_aniso(self, part, rig.hp(lx, ly, lz), rig.head_x, rig.head_y, rig.head_z, hw, hh, th);
                    // Insert interior flap-body bridge strictly between sp.a (base) and sp.b (tip) for draw_shadow
                    if i == 1 {
                        push_aniso(
                            self,
                            part,
                            rig.hp(side * (15.0 + lift * 1.4), 15.6 + lift * 2.0, 3.6 + lift * 0.8),
                            rig.head_x,
                            rig.head_y,
                            rig.head_z,
                            3.2,
                            2.6,
                            2.8,
                        );
                    }
                }
            } else {
                for i in 0..cnt {
                    let ba = i as f32 / (cnt - 1) as f32;
                    let wa = EAR_H * (0.4 * ba + 0.6 * ba * ba);
                    let sl_e = ear_slice(side, ep.pitch, ep.splay, wa);
                    let (sa, ca) = sl_e.a.sin_cos();
                    let (sb_a, cb_a) = sl_e.b.sin_cos();
                    let va = |sq_v: f32, ov: f32, gv: f32| {
                        let pv = ov * ca - gv * sa;
                        let ev = ov * sa + gv * ca;
                        let nq = sq_v * cb_a - pv * sb_a;
                        let xa = sq_v * sb_a + pv * cb_a;
                        Vec3::new(
                            rig.head_x.x * nq + rig.head_y.x * xa + rig.head_z.x * ev,
                            rig.head_x.y * nq + rig.head_y.y * xa + rig.head_z.y * ev,
                            rig.head_x.z * nq + rig.head_y.z * xa + rig.head_z.z * ev,
                        )
                    };
                    push_aniso(
                        self,
                        part,
                        rig.hp(sl_e.x, sl_e.y, sl_e.z),
                        va(1.0, 0.0, 0.0),
                        va(0.0, 1.0, 0.0),
                        va(0.0, 0.0, 1.0),
                        sl_e.hw,
                        1.0 + 0.03 * wa,
                        sl_e.th,
                    );
                }
            }
            self.spans.push(Span { part, a: eb, b: self.ells.len() - 1, rim: 3 });
            let b_anchor = self.ells.len() - 1;
            push_aniso(
                self,
                PART_SKULL,
                rig.head,
                rig.head_x,
                rig.head_y,
                rig.head_z,
                sk[0] * 0.995,
                sk[1] * 0.995,
                sk[2] * 0.995,
            );
            self.spans.push(Span { part, a: b_anchor, b: self.ells.len() - 1, rim: 0 });
        }
    }

    fn eval_supports(&mut self, stride: usize) {
        for (i, el) in self.ells.iter().enumerate() {
            let base = i * N_DIR;
            let mut g = 0;
            while g < N_DIR {
                let ct = self.cos_t[g];
                let st = self.sin_t[g];
                let gx = el.oq * ct + el.hq * st;
                let gy = el.hq * ct + el.jq * st;
                let w = (gx * ct + gy * st).max(1e-6).sqrt();
                self.cx[base + g] = el.mx + gx / w;
                self.cy[base + g] = el.my + gy / w;
                self.sup[base + g] = el.mx * ct + el.my * st + w;
                g += stride;
            }
        }
    }

    fn depth_at(&self, x: f32, y: f32, skip_mask: u32) -> f32 {
        let mut best = -1e9f32;
        for el in &self.ells {
            if (skip_mask >> (el.part as u32)) & 1 != 0 {
                continue;
            }
            let a = x - el.mx;
            let b = y - el.my;
            if a * a + b * b > el.vq {
                continue;
            }
            let h = 1.0 - (a * a * el.av + 2.0 * a * b * el.mv + b * b * el.dv);
            if h <= 0.0 {
                continue;
            }
            let d = el.mz + el.mvt * a + el.wt * b + (h * el.h_depth).sqrt();
            if d > best {
                best = d;
            }
        }
        best
    }

    fn alloc_grid(&mut self, scale: f32) {
        let (mut r, mut y, mut f, mut k) = (1e9f32, 1e9f32, -1e9f32, -1e9f32);
        for el in &self.ells {
            let hw = el.oq.max(0.0).sqrt();
            let hh = el.jq.max(0.0).sqrt();
            r = r.min(el.mx - hw);
            f = f.max(el.mx + hw);
            y = y.min(el.my - hh);
            k = k.max(el.my + hh);
        }
        let step = if scale > 3.0 { 0.55 } else { (3.2 / scale.max(0.2)).clamp(1.0, 1.25) };
        self.step = step;
        self.x0 = ((r - SDF_PAD) / step).floor() * step;
        self.y0 = ((y - SDF_PAD) / step).floor() * step;
        self.gw = ((f + SDF_PAD - self.x0) / step).ceil() as usize + 1;
        self.gh = ((k + SDF_PAD - self.y0) / step).ceil() as usize + 1;
        let area = self.gw * self.gh;
        if area > self.cap {
            self.cap = (area as f32 * 1.3).ceil() as usize;
            for p in &mut self.part_sdf {
                p.resize(self.cap, SDF_FAR);
            }
            self.ya.resize(self.cap, SDF_FAR);
            self.ta.resize(self.cap, SDF_FAR);
            self.y_tmp.resize(self.cap, 0.0);
            self.sq_next.resize(self.cap * 2, -1);
        }
    }

    fn stamp_capsule(&mut self, part: usize, r_idx: usize, y_idx: usize, stride: usize, smooth_k: f32, shrink: f32) {
        let i0 = r_idx * N_DIR;
        let i1 = y_idx * N_DIR;
        let e8 = N_DIR / 8;
        let mut g = 0;
        while g < N_DIR {
            self.sup_buf[g] = self.sup[i0 + g].max(self.sup[i1 + g]) - shrink;
            g += stride;
        }
        let gw = self.gw;
        let gh = self.gh;
        let step = self.step;
        let x0 = self.x0;
        let y0 = self.y0;
        let s_min = (((-self.sup_buf[N_DIR / 2] - SDF_PAD - x0) / step).floor() as isize).max(0) as usize;
        let s_max = (((self.sup_buf[0] + SDF_PAD - x0) / step).ceil() as isize).min(gw as isize - 1).max(0) as usize;
        let m_min = (((-self.sup_buf[N_DIR * 3 / 4] - SDF_PAD - y0) / step).floor() as isize).max(0) as usize;
        let m_max = (((self.sup_buf[N_DIR / 4] + SDF_PAD - y0) / step).ceil() as isize).min(gh as isize - 1).max(0) as usize;
        let g0 = self.sup_buf[0];
        let g1 = self.sup_buf[e8];
        let g2 = self.sup_buf[2 * e8];
        let g3 = self.sup_buf[3 * e8];
        let g4 = self.sup_buf[4 * e8];
        let g5 = self.sup_buf[5 * e8];
        let g6 = self.sup_buf[6 * e8];
        let g7 = self.sup_buf[7 * e8];

        let er = self.ells[r_idx];
        let ey = self.ells[y_idx];
        let pmx = (er.mx + ey.mx) * 0.5;
        let pmy = (er.my + ey.my) * 0.5;
        let rad_r = (er.oq.max(er.jq) + er.hq.abs()).max(0.0).sqrt();
        let rad_y = (ey.oq.max(ey.jq) + ey.hq.abs()).max(0.0).sqrt();
        let u_rad = rad_r.max(rad_y) + (er.mx - ey.mx).hypot(er.my - ey.my) * 0.5 - shrink;

        let buf = &mut self.part_sdf[part];
        for row in m_min..=m_max {
            let vy = y0 + row as f32 * step;
            let dy2 = (vy - pmy) * (vy - pmy);
            for col in s_min..=s_max {
                let vx = x0 + col as f32 * step;
                let idx = row * gw + col;
                let oa = buf[idx];
                if oa < -SDF_PAD {
                    continue;
                }
                let ta = u_rad + (oa + smooth_k).min(SDF_PAD);
                if ta < 0.0 || (vx - pmx) * (vx - pmx) + dy2 > ta * ta {
                    continue;
                }
                let qa = (vx + vy) * INV_SQRT2;
                let aa = (vy - vx) * INV_SQRT2;
                let mut sa = vx - g0;
                let mut ra = 0usize;
                let mut ca = qa - g1;
                if ca > sa { sa = ca; ra = e8; }
                ca = vy - g2;
                if ca > sa { sa = ca; ra = 2 * e8; }
                ca = aa - g3;
                if ca > sa { sa = ca; ra = 3 * e8; }
                ca = -vx - g4;
                if ca > sa { sa = ca; ra = 4 * e8; }
                ca = -qa - g5;
                if ca > sa { sa = ca; ra = 5 * e8; }
                ca = -vy - g6;
                if ca > sa { sa = ca; ra = 6 * e8; }
                ca = -aa - g7;
                if ca > sa { sa = ca; ra = 7 * e8; }
                if sa > oa + smooth_k || sa > SDF_PAD {
                    continue;
                }
                let mut d = (ra + stride) % N_DIR;
                let mut ba = vx * self.cos_t[d] + vy * self.sin_t[d] - self.sup_buf[d];
                d = if ra > 0 { ra - stride } else { N_DIR - stride };
                let mut wa = vx * self.cos_t[d] + vy * self.sin_t[d] - self.sup_buf[d];
                if ba > sa {
                    loop {
                        wa = sa;
                        sa = ba;
                        ra = (ra + stride) % N_DIR;
                        let nd = (ra + stride) % N_DIR;
                        ba = vx * self.cos_t[nd] + vy * self.sin_t[nd] - self.sup_buf[nd];
                        if ba <= sa {
                            break;
                        }
                    }
                } else {
                    while wa > sa {
                        ba = sa;
                        sa = wa;
                        ra = if ra > 0 { ra - stride } else { N_DIR - stride };
                        let nd = if ra > 0 { ra - stride } else { N_DIR - stride };
                        wa = vx * self.cos_t[nd] + vy * self.sin_t[nd] - self.sup_buf[nd];
                    }
                }
                let x_curv = 2.0 * sa - wa - ba;
                if x_curv > 1e-6 {
                    sa += (ba - wa) * (ba - wa) / (8.0 * x_curv);
                }
                if smooth_k > 0.0 {
                    let ia = (smooth_k - (sa - oa).abs()).max(0.0) / smooth_k;
                    buf[idx] = sa.min(oa) - ia * ia * smooth_k * 0.25;
                } else if sa < oa {
                    buf[idx] = sa;
                }
            }
        }
    }

    fn box_blur_part(&mut self, part: usize, passes: usize, bbox: [usize; 4]) {
        if passes == 0 {
            return;
        }
        let gw = self.gw;
        let [x0, y0, x1, y1] = bbox;
        let buf = if part < 9 { &mut self.part_sdf[part] } else { &mut self.ya };
        for _ in 0..passes {
            for h in y0..=y1 {
                let g = h * gw + x0;
                let e = h * gw + x1;
                self.y_tmp[g] = buf[g];
                self.y_tmp[e] = buf[e];
                for s in (g + 1)..e {
                    self.y_tmp[s] = (buf[s - 1] + 2.0 * buf[s] + buf[s + 1]) * 0.25;
                }
            }
            for h in (y0 + 1)..y1 {
                for g in (h * gw + x0)..=(h * gw + x1) {
                    buf[g] = (self.y_tmp[g - gw] + 2.0 * self.y_tmp[g] + self.y_tmp[g + gw]) * 0.25;
                }
            }
        }
    }

    fn part_bbox(&self, part: usize) -> [usize; 4] {
        let (mut r, mut y, mut f, mut k) = (1e9f32, 1e9f32, -1e9f32, -1e9f32);
        for el in &self.ells {
            let ep = el.part as usize;
            if ep == part || (part >= PART_EAR_L && ep == PART_SKULL) {
                let rad = el.pq * 1.5 + 4.0;
                r = r.min(el.mx - rad);
                f = f.max(el.mx + rad);
                y = y.min(el.my - rad);
                k = k.max(el.my + rad);
            }
        }
        let sx = (((r - self.x0) / self.step).floor() as isize).max(0) as usize;
        let sy = (((y - self.y0) / self.step).floor() as isize).max(0) as usize;
        let ex = (((f - self.x0) / self.step).ceil() as isize).min(self.gw as isize - 1).max(0) as usize;
        let ey = (((k - self.y0) / self.step).ceil() as isize).min(self.gh as isize - 1).max(0) as usize;
        [sx, sy, ex, ey]
    }

    fn compose_sdf(&mut self, scale: f32, stride: usize, rig: &SolvedRig, pose: &PetPose, profile: &PetProfile) {
        self.alloc_grid(scale);
        let area = self.gw * self.gh;
        let mut active = [false; 9];
        let spans = self.spans.clone();
        for sp in &spans {
            if !active[sp.part] {
                active[sp.part] = true;
                self.part_sdf[sp.part][..area].fill(SDF_FAR);
            }
            let m_end = sp.b.max(sp.a + 1);
            let is_leg = sp.rim == 1 && sp.part != PART_TAIL;
            if sp.part == PART_SKULL && profile.muzzle > 0.0 && sp.b == sp.a + 6 {
                // 100% mirror-symmetric cranium/brow + muzzle/beard pairs (no brow-to-muzzle hull bridge so BOTH sides keep a crisp brow-stop notch!)
                for &(u, v) in &[(0usize, 1usize), (0, 2), (1, 2), (3, 4), (3, 5), (4, 5), (4, 6), (5, 6)] {
                    self.stamp_capsule(PART_SKULL, sp.a + u, sp.a + v, stride, 0.0, 0.0);
                }
            } else {
                for j in sp.a..m_end {
                    let sk = if is_leg && j == m_end - 1 { 2.5 } else { 0.0 };
                    self.stamp_capsule(sp.part, j, (j + 1).min(sp.b), stride, sk, 0.0);
                }
            }
        }
        // Fill body gaps when lying low/sleeping.
        let ry = pose.root.y;
        let up = rig.up;
        let g_low = (1.0 - ss(17.0, 24.0, rig.pelvis.y - ry)) * (1.0 - ss(0.2, 0.6, pose.root.roll.abs()));
        if g_low > 0.02 {
            let feet: Vec<(usize, f32)> = spans
                .iter()
                .filter(|s| s.rim == 1 && s.part != PART_TAIL)
                .map(|s| (s.b, (self.ells[s.b].y3d - ry - 5.0).max(0.0)))
                .collect();
            if feet.len() == 4 {
                let dog_foot_sh = if profile.muzzle > 0.0 { 3.0 } else { 0.0 };
                let dog_chest_sh = if profile.muzzle > 0.0 { 4.8 } else { 0.0 };
                for q in 0..4 {
                    for m in (q + 1)..4 {
                        let sh = 14.0 * (1.0 - g_low) + 1.2 * feet[q].1.max(feet[m].1) + dog_foot_sh;
                        self.stamp_capsule(PART_BODY, feet[q].0, feet[m].0, stride, 0.0, sh);
                    }
                    if q < 2 && up > 0.05 {
                        let sh = 14.0 * (1.0 - g_low * up) + 1.2 * feet[q].1 + dog_chest_sh;
                        self.stamp_capsule(PART_BODY, rig.chest_at, feet[q].0, stride, 0.0, sh);
                    }
                }
            }
        }

        let blur_n = |rad: f32, st: f32| ((2.0 * rad * rad) / (st * st)).round() as usize;
        let leg_blur = blur_n(1.1, self.step);
        for leg in 1..=4 {
            if active[leg] {
                let bb = self.part_bbox(leg);
                self.box_blur_part(leg, leg_blur, bb);
            }
        }

        let smin = |a: f32, b: f32, k: f32| {
            let p = k - (a - b).abs();
            a.min(b) - if p > 0.0 { p * p / k * 0.25 } else { 0.0 }
        };
        let e_k = 0.5 + 4.5 * (1.0 - g_low);
        for t in 0..area {
            let mut m = smin(self.part_sdf[PART_BODY][t], self.part_sdf[PART_SKULL][t], 4.0);
            for leg in 1..=4 {
                if active[leg] {
                    m = smin(m, self.part_sdf[leg][t], e_k);
                }
            }
            let ears = self.part_sdf[PART_EAR_L][t].min(self.part_sdf[PART_EAR_R][t]);
            self.ya[t] = m.min(smin(self.part_sdf[PART_SKULL][t], ears, profile.ear_melt));
        }

        self.ta[..area].copy_from_slice(&self.ya[..area]);
        let body_blur = blur_n(if profile.muzzle > 0.0 { 0.9 } else { 1.7 }, self.step);
        self.box_blur_part(99, body_blur, [0, 0, self.gw - 1, self.gh - 1]);

        let bl = project(rig.ear_l_tip);
        let br = project(rig.ear_r_tip);
        let mut q = 0usize;
        for row in 0..self.gh {
            let py = self.y0 + row as f32 * self.step;
            for col in 0..self.gw {
                let px = self.x0 + col as f32 * self.step;
                let u = ((px - bl.x) * (px - bl.x) + (py - bl.y) * (py - bl.y))
                    .min((px - br.x) * (px - br.x) + (py - br.y) * (py - br.y));
                if u < 144.0 {
                    self.ya[q] = mix(self.ta[q], self.ya[q], ss(4.0, 12.0, u.sqrt()));
                }
                self.ya[q] = smin(self.ya[q], self.part_sdf[PART_TAIL][q], 5.0);
                q += 1;
            }
        }
        self.box_blur_part(99, 1, [0, 0, self.gw - 1, self.gh - 1]);
    }

    fn marching_squares(&mut self, part: usize, level: f32, smooth_iters: usize, bbox: [usize; 4]) -> Vec<Vec<f32>> {
        let gw = self.gw;
        let gh = self.gh;
        let area = gw * gh;
        self.sq_next[..area * 2].fill(-1);
        let e = if part < 9 { &self.part_sdf[part] } else { &self.ya };
        let [i0, h0, g1, e1] = bbox;
        for s in h0..e1 {
            let row = s * gw;
            for g in (row + i0)..(row + g1) {
                let w = (if e[g] < level { 1 } else { 0 })
                    | (if e[g + 1] < level { 2 } else { 0 })
                    | (if e[g + gw + 1] < level { 4 } else { 0 })
                    | (if e[g + gw] < level { 8 } else { 0 });
                if w == 0 || w == 15 {
                    continue;
                }
                let t = g * 2;
                let ma = (g + 1) * 2 + 1;
                let x = (g + gw) * 2;
                let b = g * 2 + 1;
                match w {
                    1 => self.sq_next[b] = t as i32,
                    2 => self.sq_next[t] = ma as i32,
                    3 => self.sq_next[b] = ma as i32,
                    4 => self.sq_next[ma] = x as i32,
                    6 => self.sq_next[t] = x as i32,
                    7 => self.sq_next[b] = x as i32,
                    8 => self.sq_next[x] = b as i32,
                    9 => self.sq_next[x] = t as i32,
                    11 => self.sq_next[x] = ma as i32,
                    12 => self.sq_next[ma] = b as i32,
                    13 => self.sq_next[ma] = t as i32,
                    14 => self.sq_next[t] = b as i32,
                    5 => {
                        self.sq_next[b] = t as i32;
                        self.sq_next[ma] = x as i32;
                    }
                    10 => {
                        self.sq_next[t] = ma as i32;
                        self.sq_next[x] = b as i32;
                    }
                    _ => {}
                }
            }
        }
        let mut loops = Vec::new();
        let start = h0 * gw * 2;
        let end = area.min((e1 + 1) * gw) * 2;
        for s in start..end {
            if self.sq_next[s] < 0 {
                continue;
            }
            let mut m = Vec::with_capacity(64);
            let mut w = s as i32;
            while w >= 0 && self.sq_next[w as usize] >= 0 {
                let wu = w as usize;
                let t = wu >> 1;
                let ma = (wu & 1) != 0;
                let ev = e[t];
                let bv = e[if ma { t + gw } else { t + 1 }];
                let denom = bv - ev;
                let frac = if denom.abs() > 1e-6 { ((level - ev) / denom).clamp(0.0, 1.0) } else { 0.5 };
                let tx = (t % gw) as f32;
                let ty = (t / gw) as f32;
                m.push(self.x0 + (tx + if ma { 0.0 } else { frac }) * self.step);
                m.push(self.y0 + (ty + if ma { frac } else { 0.0 }) * self.step);
                let nxt = self.sq_next[wu];
                self.sq_next[wu] = -1;
                w = nxt;
            }
            if m.len() >= 12 {
                for _ in 0..smooth_iters {
                    let len = m.len();
                    let mut tmp = vec![0.0f32; len];
                    for x in 0..len {
                        tmp[x] = (m[(x + len - 2) % len] + 2.0 * m[x] + m[(x + 2) % len]) * 0.25;
                    }
                    m = tmp;
                }
                loops.push(m);
            }
        }
        loops
    }

    fn loops_to_path(loops: &[Vec<f32>]) -> Option<SkPath> {
        if loops.is_empty() {
            return None;
        }
        let mut pb = PathBuilder::new();
        for y in loops {
            let f = y.len();
            if f < 4 {
                continue;
            }
            pb.move_to((y[f - 2] + y[0]) * 0.5, (y[f - 1] + y[1]) * 0.5);
            let mut k = 0;
            while k < f {
                let a = (k + 2) % f;
                pb.quad_to(y[k], y[k + 1], (y[k] + y[a]) * 0.5, (y[k + 1] + y[a + 1]) * 0.5);
                k += 2;
            }
            pb.close();
        }
        pb.finish()
    }

    fn draw_shadow(&mut self, pixmap: &mut Pixmap, pose: &PetPose, xf: Transform, hi: bool) {
        let alpha_tot = clamp01(pose.shadow_alpha) * 0.16;
        if alpha_tot <= 0.002 {
            return;
        }
        let sc = pose.shadow_scale;
        let layers = if hi { 11usize } else { 8usize };
        let rx = pose.root.x;
        let rz = pose.root.z;
        let g = 4usize;
        for (idx, el) in self.ells.iter().enumerate() {
            let s = idx * N_DIR;
            let gx = rx + (el.rax - rx) * sc;
            let gz = rz + (el.faz - rz) * sc;
            let wa = el.wa * sc * sc;
            let la = el.la * sc * sc;
            let ya = el.ya * sc * sc;
            let mut x = 0;
            while x < N_DIR {
                let b = self.cos_t[x];
                let v = self.sin_t[x];
                let tx = wa * b + la * v;
                let ty = la * b + ya * v;
                let m = (tx * b + ty * v).max(1e-6).sqrt();
                self.cx[s + x] = gx + tx / m;
                self.cy[s + x] = gz + ty / m;
                self.sup[s + x] = gx * b + gz * v + m;
                self.sh_m[s + x] = m * 0.95;
                x += g;
            }
        }
        let la = 1.0 - (1.0 - alpha_tot).powf(1.0 / layers as f32);
        let paint = solid_paint([0, 0, 0], la);
        let sh_xf = xf.pre_scale(1.0, SE);
        for li in 0..layers {
            let sv = mix(-4.5, 4.5, li as f32 / (layers - 1) as f32);
            let mut pb = PathBuilder::new();
            for sp in &self.spans {
                let m = if sp.part >= PART_EAR_L && sp.b > sp.a {
                    sp.b - sp.a
                } else if sp.a == sp.b {
                    1
                } else if sp.part == PART_TAIL {
                    2
                } else {
                    1
                };
                let w = sp.b.max(sp.a + 1);
                let mut t = sp.a;
                while t < w {
                    let ma = (t + m).min(sp.b);
                    let x = t * N_DIR;
                    let b = ma * N_DIR;
                    let e1 = sv * (0.55 + self.ells[t].y3d.max(0.0) / 38.0);
                    let e2 = sv * (0.55 + self.ells[ma].y3d.max(0.0) / 38.0);
                    if !(e1 < -self.ells[t].sh_s && e2 < -self.ells[ma].sh_s) {
                        let mut q = 0;
                        while q < N_DIR {
                            let ca = self.cos_t[q];
                            let sa = self.sin_t[q];
                            let j = self.sup[x + q];
                            let u = self.sup[b + q];
                            let d = e1.max(-self.sh_m[x + q]);
                            let u2 = e2.max(-self.sh_m[b + q]);
                            let k = j + d >= u + u2;
                            let n = if k { x + q } else { b + q };
                            let v = if k { d } else { u2 };
                            let px = self.cx[n] + ca * v;
                            let py = self.cy[n] + sa * v;
                            if q == 0 {
                                pb.move_to(px, py);
                            } else {
                                pb.line_to(px, py);
                            }
                            q += g;
                        }
                        pb.close();
                    }
                    t += m;
                }
            }
            if let Some(p) = pb.finish() {
                pixmap.fill_path(&p, &paint, FillRule::Winding, sh_xf, None);
            }
        }
    }

    fn draw_rim(&self, pixmap: &mut Pixmap, scale: f32, rig: &SolvedRig, profile: &PetProfile, xf: Transform) {
        let is_dog = profile.furnish.is_some();
        let line_art = self.style == RenderStyle::LineArt;
        let f = if line_art && is_dog {
            1.25f32.max(1.2 / scale.max(0.2))
        } else {
            0.85f32.max(1.0 / scale.max(0.2))
        };
        let paint = if is_dog {
            if line_art {
                solid_paint([44, 46, 54], 0.92)
            } else {
                solid_paint([54, 57, 64], 0.34)
            }
        } else {
            solid_paint(profile.rim, 1.0)
        };
        let mut pb = PathBuilder::new();
        for sp in &self.spans {
            if sp.rim == 0 || (is_dog && (1..=4).contains(&sp.part)) {
                continue;
            }
            let a = sp.rim;
            let i = 1u32 << (sp.part as u32);
            let h = if a == 1 {
                i
            } else if a == 2 {
                i | (1 << PART_EAR_L) | (1 << PART_EAR_R)
            } else {
                i | (1 << PART_SKULL)
            };
            let g0 = if a == 3 {
                5.0
            } else if a == 2 {
                if is_dog {
                    if line_art { 2.0 } else { 3.6 }
                } else {
                    0.8
                }
            } else {
                if is_dog {
                    if line_art { 2.4 } else { 6.5 }
                } else {
                    0.6
                }
            };
            let e0 = if a == 3 {
                14.0
            } else if a == 2 {
                if is_dog {
                    if line_art { 6.0 } else { 9.5 }
                } else {
                    5.0
                }
            } else {
                if is_dog {
                    if line_art { 7.2 } else { 15.5 }
                } else {
                    3.6
                }
            };
            let tip = if a == 3 {
                Some(project(if sp.part == PART_EAR_L { rig.ear_l_tip } else { rig.ear_r_tip }))
            } else {
                None
            };
            let skip_chin = line_art && is_dog && a == 2 && (rig.head_z.y * SE + rig.head_z.z * CE) > 0.25;
            let q_chin = project(rig.hp(0.0, -13.0, 23.0));
            let chin_r = 12.5 * profile.head_scale;
            let bb = self.part_bbox(sp.part);
            let loops = self.marching_squares_ro(sp.part, 0.0, 3, bb);
            for g in loops {
                let m = g.len() / 2;
                if m < 4 {
                    continue;
                }
                let mut w = vec![0.0f32; m];
                let mut nx = vec![0.0f32; m];
                let mut ny = vec![0.0f32; m];
                let mut any = false;
                for q in 0..m {
                    let prev = (q + m - 2) % m;
                    let next = (q + 2) % m;
                    let dx = g[next * 2] - g[prev * 2];
                    let dy = g[next * 2 + 1] - g[prev * 2 + 1];
                    let dl = dx.hypot(dy).max(1.0);
                    nx[q] = dy / dl;
                    ny[q] = -dx / dl;
                    let u = g[q * 2];
                    let k = g[q * 2 + 1];
                    if skip_chin && (u - q_chin.x).hypot(k - q_chin.y) < chin_r {
                        continue;
                    }
                    let mut n_acc = 0.0f32;
                    let mut v_acc = 0.0f32;
                    for ta in sp.a..=sp.b {
                        let el = self.ells[ta];
                        let qax = u - el.mx;
                        let qay = k - el.my;
                        let sa = qax.hypot(qay) - el.pq;
                        if sa > 12.0 {
                            continue;
                        }
                        let ra = if sa > 0.0 { (-sa / 1.5).exp() } else { 1.0 };
                        n_acc += ra * (el.mz + el.mvt * qax + el.wt * qay);
                        v_acc += ra;
                    }
                    if v_acc < 1e-9 {
                        continue;
                    }
                    let n_val = n_acc / v_acc;
                    let o = self.depth_at(u + nx[q] * 0.6, k + ny[q] * 0.6, h);
                    let ix = (((k - self.y0) / self.step).round() as isize).clamp(0, self.gh as isize - 1) as usize;
                    let iy = (((u - self.x0) / self.step).round() as isize).clamp(0, self.gw as isize - 1) as usize;
                    let oa = -self.ya[ix * self.gw + iy];
                    if o > -1e8 && o < n_val + 0.4 {
                        let tip_fade = if let Some(tp) = tip {
                            1.0 - ss(7.0, 15.0, (u - tp.x).hypot(k - tp.y))
                        } else {
                            1.0
                        };
                        let val = ss(g0, e0, n_val - o) * ss(0.8, 2.6, oa) * tip_fade;
                        w[q] = val;
                        if val > 0.0 {
                            any = true;
                        }
                    }
                }
                if !any {
                    continue;
                }
                let b = ((2.6 / self.step).round() as isize).max(1);
                let morph = |src: &[f32], take_max: bool| {
                    let mut dst = vec![0.0f32; m];
                    for p in 0..m {
                        let mut acc = src[p];
                        for u in -b..=b {
                            let idx = (p as isize + u).rem_euclid(m as isize) as usize;
                            acc = if take_max { acc.max(src[idx]) } else { acc.min(src[idx]) };
                        }
                        dst[p] = acc;
                    }
                    dst
                };
                w = morph(&w, true);
                w = morph(&w, false);
                w = morph(&w, false);
                w = morph(&w, true);
                for _ in 0..2 {
                    let mut dst = vec![0.0f32; m];
                    let denom = (2 * b + 1) as f32;
                    for p in 0..m {
                        let mut sum = 0.0;
                        for u in -b..=b {
                            let idx = (p as isize + u).rem_euclid(m as isize) as usize;
                            sum += w[idx];
                        }
                        dst[p] = sum / denom;
                    }
                    w = dst;
                }
                let mut t = 0usize;
                while t < m && w[t] > 0.04 {
                    t += 1;
                }
                if t == m {
                    t = 0;
                }
                let mut q = 0usize;
                while q < m {
                    if w[(t + q) % m] <= 0.04 {
                        q += 1;
                        continue;
                    }
                    let mut mm = q;
                    let mut plen = 0.0f32;
                    let mut max_w = 0.0f32;
                    while mm < m && w[(t + mm) % m] > 0.04 {
                        let u = (t + mm) % m;
                        let d = (u + 1) % m;
                        plen += (g[d * 2] - g[u * 2]).hypot(g[d * 2 + 1] - g[u * 2 + 1]);
                        max_w = max_w.max(w[u]);
                        mm += 1;
                    }
                    if plen > 9.0 && max_w > 0.45 {
                        for u in q..mm {
                            let d = (t + u) % m;
                            if u == q {
                                pb.move_to(g[d * 2], g[d * 2 + 1]);
                            } else {
                                pb.line_to(g[d * 2], g[d * 2 + 1]);
                            }
                        }
                        for u in (q..mm).rev() {
                            let d = (t + u) % m;
                            let rad = w[d] * f;
                            pb.line_to(g[d * 2] - nx[d] * rad, g[d * 2 + 1] - ny[d] * rad);
                        }
                        pb.close();
                    }
                    q = mm;
                }
            }
        }
        if let Some(p) = pb.finish() {
            pixmap.fill_path(&p, &paint, FillRule::Winding, xf, None);
        }
    }

    fn marching_squares_ro(&self, part: usize, level: f32, smooth_iters: usize, bbox: [usize; 4]) -> Vec<Vec<f32>> {
        let gw = self.gw;
        let gh = self.gh;
        let area = gw * gh;
        let mut next = vec![-1i32; area * 2];
        let e = if part < 9 { &self.part_sdf[part] } else { &self.ya };
        let [i0, h0, g1, e1] = bbox;
        for s in h0..e1 {
            let row = s * gw;
            for g in (row + i0)..(row + g1) {
                let w = (if e[g] < level { 1 } else { 0 })
                    | (if e[g + 1] < level { 2 } else { 0 })
                    | (if e[g + gw + 1] < level { 4 } else { 0 })
                    | (if e[g + gw] < level { 8 } else { 0 });
                if w == 0 || w == 15 {
                    continue;
                }
                let t = g * 2;
                let ma = (g + 1) * 2 + 1;
                let x = (g + gw) * 2;
                let b = g * 2 + 1;
                match w {
                    1 => next[b] = t as i32,
                    2 => next[t] = ma as i32,
                    3 => next[b] = ma as i32,
                    4 => next[ma] = x as i32,
                    6 => next[t] = x as i32,
                    7 => next[b] = x as i32,
                    8 => next[x] = b as i32,
                    9 => next[x] = t as i32,
                    11 => next[x] = ma as i32,
                    12 => next[ma] = b as i32,
                    13 => next[ma] = t as i32,
                    14 => next[t] = b as i32,
                    5 => { next[b] = t as i32; next[ma] = x as i32; }
                    10 => { next[t] = ma as i32; next[x] = b as i32; }
                    _ => {}
                }
            }
        }
        let mut loops = Vec::new();
        for s in (h0 * gw * 2)..(area.min((e1 + 1) * gw) * 2) {
            if next[s] < 0 {
                continue;
            }
            let mut m = Vec::with_capacity(64);
            let mut w = s as i32;
            while w >= 0 && next[w as usize] >= 0 {
                let wu = w as usize;
                let t = wu >> 1;
                let ma = (wu & 1) != 0;
                let ev = e[t];
                let bv = e[if ma { t + gw } else { t + 1 }];
                let denom = bv - ev;
                let frac = if denom.abs() > 1e-6 { ((level - ev) / denom).clamp(0.0, 1.0) } else { 0.5 };
                let tx = (t % gw) as f32;
                let ty = (t / gw) as f32;
                m.push(self.x0 + (tx + if ma { 0.0 } else { frac }) * self.step);
                m.push(self.y0 + (ty + if ma { frac } else { 0.0 }) * self.step);
                let nxt = next[wu];
                next[wu] = -1;
                w = nxt;
            }
            if m.len() >= 12 {
                for _ in 0..smooth_iters {
                    let len = m.len();
                    let mut tmp = vec![0.0f32; len];
                    for x in 0..len {
                        tmp[x] = (m[(x + len - 2) % len] + 2.0 * m[x] + m[(x + 2) % len]) * 0.25;
                    }
                    m = tmp;
                }
                loops.push(m);
            }
        }
        loops
    }

    fn decal<'a>(&'a self, rig: &'a SolvedRig, profile: &PetProfile, az: f32, el: f32, eps: f32) -> impl Fn(f32, f32) -> DecalPt + 'a {
        let sk = profile.skull;
        let (saz, caz) = az.sin_cos();
        let (sel, cel) = el.sin_cos();
        let hx = saz * cel;
        let hy = sel;
        let hz = caz * cel;
        let inv = 1.0 / ((hx / sk[0]).powi(2) + (hy / sk[1]).powi(2) + (hz / sk[2]).powi(2)).sqrt();
        let gx = hx * inv;
        let gy = hy * inv;
        let gz = hz * inv;
        let n = v_nrm(Vec3::new(gx / (sk[0] * sk[0]), gy / (sk[1] * sk[1]), gz / (sk[2] * sk[2])), Vec3::new(0.0, 0.0, 1.0));
        let ma = v_nrm(Vec3::new(n.z, 0.0, -n.x), Vec3::new(1.0, 0.0, 0.0));
        let x_ax = v_cross(n, ma);
        let hs = profile.head_scale;
        move |b: f32, u: f32| {
            let mut tx = gx + ma.x * b + x_ax.x * u;
            let mut ty = gy + ma.y * b + x_ax.y * u;
            let mut tz = gz + ma.z * b + x_ax.z * u;
            let p = 1.0 / ((tx / sk[0]).powi(2) + (ty / sk[1]).powi(2) + (tz / sk[2]).powi(2)).sqrt();
            tx *= p; ty *= p; tz *= p;
            let j = tx / (sk[0] * sk[0]);
            let q = ty / (sk[1] * sk[1]);
            let d = tz / (sk[2] * sk[2]);
            let ul = (j * j + q * q + d * d).sqrt().max(1e-6);
            let ky = rig.head_x.y * j + rig.head_y.y * q + rig.head_z.y * d;
            let kz = rig.head_x.z * j + rig.head_y.z * q + rig.head_z.z * d;
            let v = rig.hp(tx, ty, tz);
            let f_dot = (ky * SE + kz * CE) / ul / hs;
            let pt = project(v);
            let ok = f_dot > 0.06 && self.depth_at(pt.x, pt.y, 1 << PART_SKULL) < pt.depth + eps;
            DecalPt { u: pt.x, v: pt.y, f: f_dot, ok }
        }
    }

    fn draw_stripes(&self, pixmap: &mut Pixmap, rig: &SolvedRig, pose: &PetPose, profile: &PetProfile, stripe: [u8; 3], xf: Transform, hi: bool, mask: &Mask) {
        let samples = if hi { 28 } else { 16 };
        let paint = solid_paint(stripe, 1.0);
        let mut pb = PathBuilder::new();
        let draw_band = |pb: &mut PathBuilder, func: &dyn Fn(f32) -> (Vec3, Vec3, Vec3), width: f32, n: usize, eps: f32, taper: bool| {
            let mut seg: Vec<(f32, Pt2d, Vec3, Vec3)> = Vec::new();
            let eval_pt = |k: f32| {
                let (p, nrm, tan) = func(k);
                let q = project(p);
                let no = if nrm.y * SE + nrm.z * CE < -0.12 {
                    1
                } else if self.depth_at(q.x, q.y, 0) > q.depth + eps {
                    2
                } else {
                    0
                };
                (k, q, p, tan, no)
            };
            let bisect = |a: f32, b: f32| {
                let (mut lo, mut hi_k) = (a, b);
                let mut last_ok = eval_pt(lo);
                let mut cut = false;
                for _ in 0..4 {
                    let mid = (lo + hi_k) * 0.5;
                    let ev = eval_pt(mid);
                    if ev.4 != 0 {
                        hi_k = mid;
                        cut = ev.4 == 2;
                    } else {
                        lo = mid;
                        last_ok = ev;
                    }
                }
                (last_ok, cut)
            };
            let flush = |pb: &mut PathBuilder, seg: &mut Vec<(f32, Pt2d, Vec3, Vec3)>, start_cut: bool, end_cut: bool| {
                let w = seg.len();
                if w < 2 {
                    seg.clear();
                    return;
                }
                let mut arc = vec![0.0f32; w];
                for i in 1..w {
                    arc[i] = arc[i - 1] + (seg[i].1.x - seg[i - 1].1.x).hypot(seg[i].1.y - seg[i - 1].1.y);
                }
                let tot = arc[w - 1];
                let vis = ss(width * 1.4, width * 4.0, tot);
                if vis > 0.05 {
                    let b_fade = width * 4.0;
                    let mut left = Vec::with_capacity(w);
                    let mut right = Vec::with_capacity(w);
                    for i in 0..w {
                        let (k, _, p, tan) = seg[i];
                        let mut rad = width * vis * if taper { (1.0 - k * k).max(0.0).powf(0.6) } else { 1.0 };
                        if taper && start_cut {
                            rad *= (arc[i] / b_fade).min(1.0).sqrt();
                        }
                        if taper && end_cut {
                            rad *= ((tot - arc[i]) / b_fade).min(1.0).sqrt();
                        }
                        left.push(project(v_add(p, tan, rad)));
                        right.push(project(v_add(p, tan, -rad)));
                    }
                    pb.move_to(left[0].x, left[0].y);
                    for i in 1..w {
                        pb.quad_to(left[i - 1].x, left[i - 1].y, (left[i - 1].x + left[i].x) * 0.5, (left[i - 1].y + left[i].y) * 0.5);
                    }
                    pb.line_to(left[w - 1].x, left[w - 1].y);
                    right.reverse();
                    pb.line_to(right[0].x, right[0].y);
                    for i in 1..w {
                        pb.quad_to(right[i - 1].x, right[i - 1].y, (right[i - 1].x + right[i].x) * 0.5, (right[i - 1].y + right[i].y) * 0.5);
                    }
                    pb.line_to(right[w - 1].x, right[w - 1].y);
                    pb.close();
                }
                seg.clear();
            };
            let mut prev: Option<(f32, Pt2d, Vec3, Vec3, u8)> = None;
            let mut start_cut = false;
            for i in 0..=n {
                let k = i as f32 / n as f32 * 2.0 - 1.0;
                let ev = eval_pt(k);
                if ev.4 != 0 {
                    if let Some(pr) = prev {
                        if pr.4 == 0 {
                            let (bp, cut) = bisect(pr.0, ev.0);
                            if bp.0 != pr.0 {
                                seg.push((bp.0, bp.1, bp.2, bp.3));
                            }
                            flush(pb, &mut seg, start_cut, cut);
                        }
                    }
                } else {
                    if let Some(pr) = prev {
                        if pr.4 != 0 {
                            let (bp, cut) = bisect(ev.0, pr.0);
                            start_cut = cut;
                            if bp.0 != ev.0 {
                                seg.push((bp.0, bp.1, bp.2, bp.3));
                            }
                        }
                    } else {
                        start_cut = false;
                    }
                    seg.push((ev.0, ev.1, ev.2, ev.3));
                }
                prev = Some(ev);
            }
            flush(pb, &mut seg, start_cut, false);
        };

        let make_ring = |u: Vec3, d: Vec3, up_d: Vec3, r: f32, span: f32| {
            let v = v_nrm(v_add(up_d, d, -v_dot(up_d, d)), Vec3::new(0.0, 1.0, 0.0));
            let o = v_cross(d, v);
            move |k: f32| {
                let (sa, ca) = (k * span).sin_cos();
                let n = v_add(Vec3::new(v.x * ca, v.y * ca, v.z * ca), o, sa);
                (v_add(u, n, r), n, d)
            }
        };
        let bez_tan = |a: Vec3, b: Vec3, c: Vec3, t: f32| {
            v_nrm(v_sub(v_bez(a, b, c, (t + 0.05).min(1.0)), v_bez(a, b, c, (t - 0.05).max(0.0))), Vec3::new(0.0, 0.0, 1.0))
        };

        let e_up = rig.up;
        let sc = (28.0 / rig.sl.max(8.0)).powf(0.25).clamp(0.93, 1.13);
        let rp = mix(14.8, 19.0, e_up) * sc;
        let rm = mix(14.4, 19.0, e_up) * sc;
        let rc = mix(14.6, 16.4, e_up) * sc;
        for (u, span, w) in [(-0.02f32, 1.5f32, 1.9f32), (0.24, 1.95, 2.1), (0.49, 1.5, 2.1), (0.74, 1.95, 2.1), (0.98, 1.45, 1.9)] {
            let k = 1.0 - u;
            let rad = k * k * rp + 2.0 * u * k * rm + u * u * rc;
            let ring = make_ring(v_bez(rig.pelvis, rig.mid, rig.chest, u), bez_tan(rig.pelvis, rig.mid, rig.chest, u.clamp(0.0, 1.0)), rig.back, rad, span);
            draw_band(&mut pb, &ring, w, samples, 4.0, true);
        }
        // Leg bands
        for lg in &rig.legs {
            let anchor = v_lerp(lg.hip, if lg.front { rig.chest } else { rig.pelvis }, 0.22);
            let kdir = rig.frame.dir(Vec3::new(lg.side, 0.0, 0.35));
            let ctrl = Vec3::new(
                lg.knee.x * 1.7 - (lg.hip.x + lg.paw.x) * 0.35,
                lg.knee.y * 1.7 - (lg.hip.y + lg.paw.y) * 0.35,
                lg.knee.z * 1.7 - (lg.hip.z + lg.paw.z) * 0.35,
            );
            let r0 = if lg.front { 7.4 } else { mix(8.6, 12.0, e_up) };
            let r1 = if lg.front { 6.4 } else { mix(7.2, 9.5, e_up) };
            for oa in [0.56f32, 0.86] {
                let kk = 1.0 - oa;
                let rad = kk * kk * r0 + 2.0 * oa * kk * r1 + oa * oa * 5.1;
                let ring = make_ring(v_bez(anchor, ctrl, lg.paw, oa), bez_tan(anchor, ctrl, lg.paw, oa), kdir, rad, 1.35);
                draw_band(&mut pb, &ring, 1.35, 10, 2.5, true);
            }
        }
        // Tail rings
        for u in [2.5f32, 4.7, 6.9, 9.1] {
            let di = u.floor() as usize;
            let p = v_lerp(rig.tail[di], rig.tail[di + 1], u - di as f32);
            let tan = v_nrm(v_sub(rig.tail[di + 1], rig.tail[di]), Vec3::new(0.0, 1.0, 0.0));
            let ring = make_ring(p, tan, Vec3::new(0.0, SE, CE), rig.tr(u), 1.75);
            draw_band(&mut pb, &ring, 1.25, 10, 2.0, false);
        }
        if let Some(p) = pb.finish() {
            pixmap.fill_path(&p, &paint, FillRule::Winding, xf, Some(mask));
        }

        // Tail tip
        let tip = project(rig.tail[rig.tail_n]);
        if self.depth_at(tip.x, tip.y, 1 << PART_TAIL) < tip.depth + 1.0 {
            let mut tp = PathBuilder::new();
            for u in [10.9f32, 11.4, 12.0] {
                let k = (rig.tail_n - 1).min(u.floor() as usize);
                let n = project(v_lerp(rig.tail[k], rig.tail[k + 1], u - k as f32));
                tp.push_circle(n.x, n.y, rig.tr(u) + 0.9);
            }
            if let Some(p) = tp.finish() {
                pixmap.fill_path(&p, &paint, FillRule::Winding, xf, Some(mask));
            }
        }

        // Head stripes
        let sk = profile.skull;
        let t0 = v_nrm(rig.head_x, Vec3::new(1.0, 0.0, 0.0));
        let t1 = v_nrm(rig.head_y, Vec3::new(0.0, 1.0, 0.0));
        let t2 = v_nrm(rig.head_z, Vec3::new(0.0, 0.0, 1.0));
        let skull_pt = |u: f32, d: f32| {
            let ux = sk[0] * u.sin();
            let uy = sk[1] * u.cos() * d.sin();
            let uz = sk[2] * u.cos() * d.cos();
            let vx = ux / (sk[0] * sk[0]);
            let vy = uy / (sk[1] * sk[1]);
            let vz = uz / (sk[2] * sk[2]);
            let n = v_nrm(v_add(v_add(Vec3::new(t0.x * vx, t0.y * vx, t0.z * vx), t1, vy), t2, vz), Vec3::new(0.0, 0.0, 1.0));
            (rig.hp(ux, uy, uz), n)
        };
        let mut hp_pb = PathBuilder::new();
        let draw_m = |pb: &mut PathBuilder, u0: f32, d0: f32, u1: f32, d1: f32, w: f32, n: usize| {
            let fn_m = |k: f32| {
                let oa = (k + 1.0) * 0.5;
                let (p0, n0) = skull_pt(mix(u0, u1, oa), mix(d0, d1, oa));
                let (p1, _) = skull_pt(mix(u0, u1, oa + 0.03), mix(d0, d1, oa + 0.03));
                (p0, n0, v_nrm(v_cross(v_sub(p1, p0), n0), Vec3::new(1.0, 0.0, 0.0)))
            };
            draw_band(pb, &fn_m, w, n, 1.2, true);
        };
        for side in [1.0f32, -1.0f32] {
            draw_m(&mut hp_pb, side * 0.98, 0.02, side * 1.5, -0.25, 1.25, 8);
            draw_m(&mut hp_pb, side * 0.94, -0.42, side * 1.42, -0.95, 1.2, 8);
            draw_m(&mut hp_pb, side * 0.36, 1.85, side * 0.42, 2.75, 1.5, 10);
        }
        draw_m(&mut hp_pb, 0.0, 1.75, 0.0, 2.95, 1.7, 12);
        if let Some(p) = hp_pb.finish() {
            pixmap.fill_path(&p, &paint, FillRule::Winding, xf, Some(mask));
        }

        let sp_vis = 1.0 - clamp01(pose.spinner_alpha);
        if sp_vis > 0.01 {
            let mut mp = PathBuilder::new();
            draw_m(&mut mp, 0.0, 0.62, 0.0, 1.6, 1.7, 12);
            for side in [1.0f32, -1.0f32] {
                draw_m(&mut mp, side * 0.27, 0.68, side * 0.3, 1.5, 1.5, 12);
            }
            if let Some(p) = mp.finish() {
                pixmap.fill_path(&p, &solid_paint(stripe, sp_vis), FillRule::Winding, xf, Some(mask));
            }
        }
    }

    /// Analytic 3D ellipsoid soft-lighting pass (key light + raymarched self-shadow AO + back-rim),
    /// composited cleanly inside `mask` with `HardLight` blend for smooth blind-box figurine volume.
    fn draw_lit_shading(&mut self, pixmap: &mut Pixmap, scale: f32, xf: Transform, mask: &Mask) {
        if self.ells.is_empty() || self.gw == 0 || self.gh == 0 {
            return;
        }
        let a = if scale > 2.2 { 1.1 } else { 1.8 };
        let ix0 = (self.x0 / a).floor() * a;
        let iy0 = (self.y0 / a).floor() * a;
        let lw = ((self.gw as f32 * self.step) / a).ceil() as usize + 2;
        let lh = ((self.gh as f32 * self.step) / a).ceil() as usize + 2;
        let area = lw * lh;
        if area == 0 || lw > 2048 || lh > 2048 {
            return;
        }
        if area > self.lit_cap {
            self.lit_cap = (area as f32 * 1.3).ceil() as usize;
            self.lit_n.resize(self.lit_cap, 0.0);
            self.lit_h.resize(self.lit_cap, -1000.0);
            self.lit_w.resize(self.lit_cap, 0.0);
            self.lit_ao.resize(self.lit_cap, 0.0);
            self.lit_rim.resize(self.lit_cap, 0.0);
        }
        let side_max = lw.max(lh);
        if self.lit_tmp.len() < side_max {
            self.lit_tmp.resize(side_max, 0.0);
        }

        self.lit_n[..area].fill(0.0);
        self.lit_h[..area].fill(-1000.0);
        self.lit_w[..area].fill(0.0);
        self.lit_ao[..area].fill(0.0);
        self.lit_rim[..area].fill(0.0);

        let zv = v_nrm(Vec3::new(-0.52, -0.66, 0.62), Vec3::new(0.0, 0.0, 1.0));
        let tv = v_nrm(Vec3::new(0.86, 0.12, -0.42), Vec3::new(1.0, 0.0, 0.0));

        for el in &self.ells {
            let hw = el.oq.max(0.0).sqrt();
            let hh = el.jq.max(0.0).sqrt();
            let v = el.h_depth.max(0.001);
            let x_start = ((el.mx - hw - ix0) / a).ceil().max(0.0) as isize;
            let x_end = ((el.mx + hw - ix0) / a).floor().min(lw as f32 - 1.0) as isize;
            let y_start = ((el.my - hh - iy0) / a).ceil().max(0.0) as isize;
            let y_end = ((el.my + hh - iy0) / a).floor().min(lh as f32 - 1.0) as isize;
            if x_start > x_end || y_start > y_end {
                continue;
            }
            for row in y_start..=y_end {
                let oa = iy0 + row as f32 * a - el.my;
                let row_off = row as usize * lw;
                for col in x_start..=x_end {
                    let qa = ix0 + col as f32 * a - el.mx;
                    let eq = el.av * qa + el.mv * oa;
                    let eq_y = el.mv * qa + el.dv * oa;
                    let fq = 1.0 - qa * eq - oa * eq_y;
                    if fq <= 0.0 {
                        continue;
                    }
                    let av = (fq * v).sqrt();
                    let cv = el.mz + el.mvt * qa + el.wt * oa + av;
                    let idx = row_off + col as usize;
                    let kv = cv - self.lit_h[idx];
                    if kv < -8.0 {
                        continue;
                    }
                    let ca = av / v;
                    let ta = eq - el.mvt * ca;
                    let xa = eq_y - el.wt * ca;
                    let inv = 1.0 / (ta * ta + xa * xa + ca * ca + 1e-12).sqrt();
                    let ndotl = (ta * zv.x + xa * zv.y + ca * zv.z) * inv;
                    let ndotb = (ta * tv.x + xa * tv.y + ca * tv.z) * inv;
                    if kv > 0.0 {
                        let zq = if kv > 8.0 { 0.0 } else { (-kv / 1.6).exp() };
                        self.lit_n[idx] = self.lit_n[idx] * zq + ndotl;
                        self.lit_rim[idx] = self.lit_rim[idx] * zq + ndotb;
                        self.lit_w[idx] = self.lit_w[idx] * zq + 1.0;
                        self.lit_h[idx] = cv;
                    } else {
                        let zq = (kv / 1.6).exp();
                        self.lit_n[idx] += ndotl * zq;
                        self.lit_rim[idx] += ndotb * zq;
                        self.lit_w[idx] += zq;
                    }
                }
            }
        }

        let xy_len = zv.x.hypot(zv.y).max(1e-4);
        let z_slope = zv.z / xy_len;
        let dx_dir = zv.x / xy_len;
        let dy_dir = zv.y / xy_len;
        for row in 0..lh {
            for col in 0..lw {
                let idx = row * lw + col;
                let w = self.lit_w[idx];
                if w <= 0.0 {
                    continue;
                }
                self.lit_n[idx] /= w;
                self.lit_rim[idx] /= w;
                let h0 = self.lit_h[idx];
                let mut occ = 0.0f32;
                for s in 1..=4 {
                    let d = s as f32 * 4.5;
                    let sx = (col as f32 + dx_dir * d / a).round() as isize;
                    let sy = (row as f32 + dy_dir * d / a).round() as isize;
                    if sx < 0 || sy < 0 || sx >= lw as isize || sy >= lh as isize {
                        break;
                    }
                    let dh = self.lit_h[sy as usize * lw + sx as usize] - h0 - z_slope * d;
                    if dh > occ {
                        occ = dh;
                    }
                }
                self.lit_ao[idx] = (occ / 5.0).clamp(0.0, 1.0);
            }
        }

        for idx in 0..area {
            self.lit_w[idx] = if self.lit_w[idx] > 0.0 { 1.0 } else { 5e-4 };
        }

        let blur_masked = |buf: &mut [f32], wt: &[f32], tmp: &mut [f32], rad: usize| {
            let ri = rad as isize;
            for _ in 0..3 {
                // Horizontal pass
                for row in 0..lh {
                    let base = row * lw;
                    let mut sum = 0.0f32;
                    let mut wsum = 0.0f32;
                    for o in -ri..(lw as isize) {
                        let add = o + ri;
                        let sub = o - ri - 1;
                        if add < lw as isize {
                            let k = base + add as usize;
                            sum += buf[k] * wt[k];
                            wsum += wt[k];
                        }
                        if sub >= 0 {
                            let k = base + sub as usize;
                            sum -= buf[k] * wt[k];
                            wsum -= wt[k];
                        }
                        if o >= 0 {
                            tmp[o as usize] = if wsum > 0.001 { sum / wsum } else { buf[base + o as usize] };
                        }
                    }
                    buf[base..base + lw].copy_from_slice(&tmp[..lw]);
                }
                // Vertical pass
                for col in 0..lw {
                    let mut sum = 0.0f32;
                    let mut wsum = 0.0f32;
                    for o in -ri..(lh as isize) {
                        let add = o + ri;
                        let sub = o - ri - 1;
                        if add < lh as isize {
                            let k = add as usize * lw + col;
                            sum += buf[k] * wt[k];
                            wsum += wt[k];
                        }
                        if sub >= 0 {
                            let k = sub as usize * lw + col;
                            sum -= buf[k] * wt[k];
                            wsum -= wt[k];
                        }
                        if o >= 0 {
                            tmp[o as usize] = if wsum > 0.001 { sum / wsum } else { buf[o as usize * lw + col] };
                        }
                    }
                    for row in 0..lh {
                        buf[row * lw + col] = tmp[row];
                    }
                }
            }
        };

        let r_n = (3.4 / a).round().max(1.0) as usize;
        let r_ao = (2.2 / a).round().max(1.0) as usize;
        let r_rim = (1.5 / a).round().max(1.0) as usize;
        blur_masked(&mut self.lit_n[..area], &self.lit_w[..area], &mut self.lit_tmp, r_n);
        blur_masked(&mut self.lit_ao[..area], &self.lit_w[..area], &mut self.lit_tmp, r_ao);
        blur_masked(&mut self.lit_rim[..area], &self.lit_w[..area], &mut self.lit_tmp, r_rim);

        let needs_alloc = match self.lit_pm.as_ref() {
            Some(pm) => pm.width() != lw as u32 || pm.height() != lh as u32,
            None => true,
        };
        if needs_alloc {
            self.lit_pm = Pixmap::new(lw as u32, lh as u32);
        }
        let Some(ref mut pm) = self.lit_pm else {
            return;
        };

        // Cool-pearl Schnauzer studio lighting (preserves crisp white beard & slate depth without muddying)
        let shade = [194.0f32, 200.0, 214.0];
        let dark = 0.84f32;
        let glow = [255.0f32, 246.0, 228.0];
        let bright = 0.22f32;
        let back = [232.0f32, 242.0, 255.0];
        let rim = 0.16f32;
        let data = pm.data_mut();
        for idx in 0..area {
            let n = self.lit_n[idx];
            let ao = self.lit_ao[idx];
            let rm = self.lit_rim[idx];
            let d = (dark * (1.0 - ss(-0.26, 0.72, n) + 0.72 * ao)).clamp(0.0, 1.0);
            let g = bright * ss(0.58, 1.0, n) * (1.0 - ao);
            let r = rim * ss(0.14, 0.85, rm);
            let o = idx * 4;
            for c in 0..3 {
                let val = 127.5 * (1.0 - d * (1.0 - shade[c] / 255.0)) + 0.5 * (g * glow[c] + r * back[c]);
                data[o + c] = val.clamp(0.0, 255.0).round() as u8;
            }
            data[o + 3] = 255;
        }

        let paint = PixmapPaint {
            opacity: 1.0,
            blend_mode: BlendMode::HardLight,
            quality: FilterQuality::Bilinear,
        };
        let lxf = xf.pre_concat(Transform::from_row(a, 0.0, 0.0, a, ix0 - a * 0.5, iy0 - a * 0.5));
        pixmap.draw_pixmap(0, 0, pm.as_ref(), &paint, lxf, Some(mask));
    }

    fn draw_schnauzer_body_legs_3d(
        &mut self,
        pixmap: &mut Pixmap,
        rig: &SolvedRig,
        pose: &PetPose,
        furnish: [u8; 3],
        scale: f32,
        xf: Transform,
        mask: &Mask,
        upright_w: f32,
        chest_cam: f32,
        upright_chest: f32,
        fwd: Vec3,
        side_ax: Vec3,
        down_ax: Vec3,
        front_legs: [bool; 4],
        opacity: f32,
    ) {
        if self.ells.is_empty() || self.gw == 0 || self.gh == 0 || opacity <= 0.01 {
            return;
        }
        let line_art = self.style == RenderStyle::LineArt;
        let a = if line_art {
            if scale > 2.2 { 0.45 } else { 0.60 }
        } else if scale > 2.2 {
            0.48
        } else {
            0.72
        };
        let ix0 = (self.x0 / a).floor() * a;
        let iy0 = (self.y0 / a).floor() * a;
        let lw = ((self.gw as f32 * self.step) / a).ceil() as usize + 2;
        let lh = ((self.gh as f32 * self.step) / a).ceil() as usize + 2;
        let area = lw * lh;
        if area == 0 || lw > 2048 || lh > 2048 {
            return;
        }
        if area > self.coat_cap {
            self.coat_cap = (area as f32 * 1.3).ceil() as usize;
            self.coat_r.resize(self.coat_cap, 0.0);
            self.coat_g.resize(self.coat_cap, 0.0);
            self.coat_b.resize(self.coat_cap, 0.0);
            self.coat_z.resize(self.coat_cap, -1000.0);
            self.coat_u.resize(self.coat_cap, 0.0);
            self.coat_w.resize(self.coat_cap, 0.0);
            self.coat_part.resize(self.coat_cap, 255);
            self.coat_crease.resize(self.coat_cap, 0.0);
        }

        self.coat_r[..area].fill(0.0);
        self.coat_g[..area].fill(0.0);
        self.coat_b[..area].fill(0.0);
        self.coat_z[..area].fill(-1000.0);
        self.coat_u[..area].fill(0.0);
        self.coat_w[..area].fill(0.0);
        self.coat_part[..area].fill(255);
        self.coat_crease[..area].fill(0.0);

        let g_low = (1.0 - ss(17.0, 24.0, rig.pelvis.y - pose.root.y)) * (1.0 - ss(0.2, 0.6, pose.root.roll.abs()));
        let stand_w = 1.0 - ss(0.05, 0.35, g_low);
        let lie_low = g_low * (1.0 - upright_chest);
        let mid_pt = v_lerp(rig.pelvis, rig.chest, 0.5);
        let mid_q = project(mid_pt);
        let g_top = project(v_add(mid_pt, rig.back, 13.5));
        let g_bot = project(v_add(mid_pt, rig.back, -13.5));
        let body_gx = g_bot.x - g_top.x;
        let body_gy = g_bot.y - g_top.y;
        let body_gl = body_gx.hypot(body_gy);
        let back_flat_w = 1.0 - ss(6.0, 20.0, body_gl);
        let chest_depth = project(rig.chest).depth;
        let pelvis_depth = project(rig.pelvis).depth;

        let q_cape = project(v_lerp(rig.chest, rig.neck, 0.50));
        let v_w = upright_chest * ss(-0.25, 0.12, chest_cam);
        let q_col = project(v_add(v_add(rig.chest, fwd, 9.2), down_ax, -2.0));
        let q_vt = project(v_add(v_add(rig.chest, fwd, 9.4), down_ax, 4.5));
        let vdx = q_vt.x - q_col.x;
        let vdy = q_vt.y - q_col.y;
        let v_inv2 = 1.0 / (vdx * vdx + vdy * vdy).max(1.0);

        let chest_vis = upright_chest * ss(-0.32, 0.05, chest_cam);
        let front_w = chest_vis * ss(0.0, 0.40, chest_cam);
        let p_center = v_lerp(
            v_add(v_add(rig.chest, fwd, 10.6), down_ax, 6.0),
            v_add(v_add(rig.chest, fwd, 9.6), down_ax, 14.2),
            0.50,
        );
        let qc = project(p_center);
        let ql = project(v_add(v_add(v_add(rig.chest, fwd, 7.6), side_ax, 9.5), down_ax, 8.8));
        let qr = project(v_add(v_add(v_add(rig.chest, fwd, 7.6), side_ax, -9.5), down_ax, 8.8));
        let ruff_rad = ((ql.x - qr.x).hypot(ql.y - qr.y) * 0.5 + 4.5).max(12.0);
        let chest_soft_front = ss(0.25, 0.70, chest_cam);
        let fr = furnish[0] as f32;
        let fg = furnish[1] as f32;
        let fb = furnish[2] as f32;

        let mix3 = |c0: [f32; 3], c1: [f32; 3], t: f32| -> [f32; 3] {
            [mix(c0[0], c1[0], t), mix(c0[1], c1[1], t), mix(c0[2], c1[2], t)]
        };

        let leg_axes: [(f32, f32, f32, f32, f32); 4] = std::array::from_fn(|li| {
            let qh = project(rig.legs[li].hip);
            let qf = project(rig.legs[li].foot);
            let dx = qf.x - qh.x;
            let dy = qf.y - qh.y;
            (qh.x, qh.y, dx, dy, dx * dx + dy * dy)
        });

        for el in &self.ells {
            if el.part > 4 {
                continue;
            }
            if el.part >= 1 && front_legs[(el.part - 1) as usize] {
                continue;
            }
            let hw = el.oq.max(0.0).sqrt();
            let hh = el.jq.max(0.0).sqrt();
            let v = el.h_depth.max(0.001);
            let x_start = ((el.mx - hw - ix0) / a).ceil().max(0.0) as isize;
            let x_end = ((el.mx + hw - ix0) / a).floor().min(lw as f32 - 1.0) as isize;
            let y_start = ((el.my - hh - iy0) / a).ceil().max(0.0) as isize;
            let y_end = ((el.my + hh - iy0) / a).floor().min(lh as f32 - 1.0) as isize;
            if x_start > x_end || y_start > y_end {
                continue;
            }
            let eu = el.u;
            let is_body = el.part == PART_BODY as u8;
            let is_front = el.part == 1 || el.part == 2;
            let torso_ref_z = if is_front { chest_depth } else { pelvis_depth };

            for row in y_start..=y_end {
                let py = iy0 + row as f32 * a;
                let oa = py - el.my;
                let row_off = row as usize * lw;
                for col in x_start..=x_end {
                    let px = ix0 + col as f32 * a;
                    let qa = px - el.mx;
                    let eq = el.av * qa + el.mv * oa;
                    let eq_y = el.mv * qa + el.dv * oa;
                    let fq = 1.0 - qa * eq - oa * eq_y;
                    if fq <= 0.0 {
                        continue;
                    }
                    let av = (fq * v).sqrt();
                    let cv = el.mz + el.mvt * qa + el.wt * oa + av;

                    let (cr, cg, cb) = if is_body {
                        let (mut br, mut bg, mut bb) = if line_art {
                            let raw_bt = if body_gl > 1e-3 {
                                (((px - g_top.x) * body_gx + (py - g_top.y) * body_gy) / (body_gl * body_gl.max(22.0))
                                    + 0.5 * (1.0 - (body_gl / 22.0).min(1.0)))
                                    .clamp(0.0, 1.0)
                            } else {
                                0.32
                            };
                            let vert_bt = ((py - (mid_q.y - 16.0)) / 32.0).clamp(0.0, 1.0) * 0.65;
                            let bt = mix(raw_bt, vert_bt, back_flat_w);
                            let c = if bt < 0.45 {
                                mix3([134.0, 139.0, 150.0], [162.0, 167.0, 177.0], bt / 0.45)
                            } else {
                                mix3([162.0, 167.0, 177.0], [194.0, 198.0, 206.0], (bt - 0.45) / 0.55)
                            };
                            (c[0], c[1], c[2])
                        } else {
                            let raw_bt = if body_gl > 1e-3 {
                                (((px - g_top.x) * body_gx + (py - g_top.y) * body_gy) / (body_gl * body_gl.max(22.0))
                                    + 0.5 * (1.0 - (body_gl / 22.0).min(1.0)))
                                    .clamp(0.0, 1.0)
                            } else {
                                0.32
                            };
                            let vert_bt = ((py - (mid_q.y - 16.0)) / 32.0).clamp(0.0, 1.0) * 0.65;
                            let bt = mix(raw_bt, vert_bt, back_flat_w);
                            let c = if bt < 0.35 {
                                mix3([98.0, 102.0, 110.0], [126.0, 130.0, 138.0], bt / 0.35)
                            } else if bt < 0.68 {
                                mix3([126.0, 130.0, 138.0], [147.0, 151.0, 159.0], (bt - 0.35) / 0.33)
                            } else {
                                mix3([147.0, 151.0, 159.0], [166.0, 170.0, 178.0], (bt - 0.68) / 0.32)
                            };
                            let (mut br, mut bg, mut bb) = (c[0], c[1], c[2]);
                            let cape_u = ss(0.32, 0.60, eu);
                            if cape_u > 0.001 && upright_w > 0.02 {
                                let d_cape = ((px - q_cape.x) / 16.5).hypot((py - q_cape.y) / 14.5);
                                if d_cape < 1.0 {
                                    let ca = (1.0 - ss(0.0, 1.0, d_cape)) * 0.76 * upright_w * cape_u;
                                    br = mix(br, 60.0, ca);
                                    bg = mix(bg, 64.0, ca);
                                    bb = mix(bb, 72.0, ca);
                                }
                            }
                            let collar_u = ss(0.60, 0.85, eu);
                            if v_w > 0.02 && collar_u > 0.001 {
                                let seg_t = (((px - q_col.x) * vdx + (py - q_col.y) * vdy) * v_inv2).clamp(0.0, 1.0);
                                let sx = q_col.x + vdx * seg_t;
                                let sy = q_col.y + vdy * seg_t;
                                let d_col = (px - sx).hypot(py - sy) / 10.5;
                                if d_col < 1.0 {
                                    let va = (1.0 - ss(0.15, 1.0, d_col)) * 0.70 * v_w * collar_u;
                                    br = mix(br, 58.0, va);
                                    bg = mix(bg, 62.0, va);
                                    bb = mix(bb, 70.0, va);
                                }
                            }
                            (br, bg, bb)
                        };
                        let chest_u = ss(0.38, 0.62, eu);
                        if chest_vis > 0.02 && chest_u > 0.001 {
                            if line_art {
                                let d_br = (px - qc.x).hypot(py - qc.y) / 12.2;
                                let a_br = (1.0 - ss(0.45, 1.0, d_br)) * chest_vis;
                                let a_rf = if front_w > 0.02 {
                                    let d_rf = ((px - qc.x) / ruff_rad).hypot((py - (qc.y + 0.5)) / (ruff_rad * 0.88));
                                    (1.0 - ss(0.45, 1.0, d_rf)) * front_w
                                } else {
                                    0.0
                                };
                                let wa = a_br.max(a_rf) * ss(0.40, 0.54, eu);
                                if wa > 0.001 {
                                    br = mix(br, 252.0, wa);
                                    bg = mix(bg, 251.0, wa);
                                    bb = mix(bb, 248.0, wa);
                                }
                            } else {
                                let a_br = (1.0 - ss(0.08, 1.0, (px - qc.x).hypot(py - qc.y) / 12.2)) * 0.90 * chest_vis;
                                let a_rf = if front_w > 0.02 {
                                    (1.0 - ss(0.10, 1.0, ((px - qc.x) / ruff_rad).hypot((py - (qc.y + 0.5)) / (ruff_rad * 0.88)))) * 0.86 * front_w
                                } else {
                                    0.0
                                };
                                let wa = a_br.max(a_rf) * chest_u;
                                if wa > 0.001 {
                                    br = mix(br, fr, wa);
                                    bg = mix(bg, fg, wa);
                                    bb = mix(bb, fb, wa);
                                }
                            }
                        }
                        (br, bg, bb)
                    } else if line_art {
                        let li = (el.part - 1) as usize;
                        let (hx, hy, dx, dy, len2) = leg_axes[li];
                        let leg_t = if len2 >= 16.0 {
                            ((px - hx) * dx + (py - hy) * dy) / len2
                        } else {
                            eu
                        };
                        let cut = if is_front { 0.40 } else { 0.46 };
                        let upper = mix3([148.0, 153.0, 163.0], [174.0, 179.0, 188.0], (leg_t / (cut + 0.05)).clamp(0.0, 1.0));
                        let sock = ss(cut - 0.14, cut + 0.14, leg_t);
                        let c = mix3(upper, [252.0, 250.0, 247.0], sock);
                        let far_t = ss(2.5, 9.0, torso_ref_z - cv) * stand_w;
                        (
                            c[0] * mix(1.0, 0.87, far_t),
                            c[1] * mix(1.0, 0.89, far_t),
                            c[2] * mix(1.0, 0.93, far_t),
                        )
                    } else {
                        let c = if is_front {
                            let c0 = mix3([146.0, 150.0, 158.0], [206.0, 208.0, 212.0], chest_soft_front);
                            let c1 = mix3([162.0, 166.0, 174.0], [234.0, 234.0, 234.0], chest_soft_front);
                            if eu < 0.24 {
                                mix3(c0, c1, (eu / 0.24).clamp(0.0, 1.0))
                            } else if eu < 0.52 {
                                mix3(c1, [248.0, 247.0, 244.0], ss(0.24, 0.52, eu))
                            } else {
                                mix3([248.0, 247.0, 244.0], [253.0, 251.0, 248.0], ((eu - 0.52) / 0.48).clamp(0.0, 1.0))
                            }
                        } else if eu < 0.28 {
                            mix3([144.0, 148.0, 156.0], [160.0, 164.0, 172.0], (eu / 0.28).clamp(0.0, 1.0))
                        } else if eu < 0.56 {
                            mix3([160.0, 164.0, 172.0], [246.0, 245.0, 242.0], ss(0.28, 0.56, eu))
                        } else {
                            mix3([246.0, 245.0, 242.0], [253.0, 251.0, 248.0], ((eu - 0.56) / 0.44).clamp(0.0, 1.0))
                        };
                        let far_t = ss(2.0, 11.5, torso_ref_z - cv) * stand_w;
                        (
                            c[0] * mix(1.0, 0.87, far_t),
                            c[1] * mix(1.0, 0.89, far_t),
                            c[2] * mix(1.0, 0.94, far_t),
                        )
                    };

                    let idx = row_off + col as usize;
                    let old_p = self.coat_part[idx];
                    if old_p == 255 {
                        self.coat_r[idx] = cr;
                        self.coat_g[idx] = cg;
                        self.coat_b[idx] = cb;
                        self.coat_u[idx] = eu;
                        self.coat_w[idx] = 1.0;
                        self.coat_z[idx] = cv;
                        self.coat_part[idx] = el.part;
                    } else if line_art {
                        // Hard Z-winner in LineArt: zero blurred ellipsoid mixing between parts or across sock cuffs
                        if cv > self.coat_z[idx] {
                            self.coat_r[idx] = cr;
                            self.coat_g[idx] = cg;
                            self.coat_b[idx] = cb;
                            self.coat_u[idx] = eu;
                            self.coat_w[idx] = 1.0;
                            self.coat_z[idx] = cv;
                            self.coat_part[idx] = el.part;
                        }
                    } else {
                        let kv = cv - self.coat_z[idx];
                        let sigma = if old_p == el.part { 1.8 } else { 0.85 };
                        if kv > 0.0 {
                            let zq = if kv > 6.0 { 0.0 } else { (-kv / sigma).exp() };
                            self.coat_r[idx] = self.coat_r[idx] * zq + cr;
                            self.coat_g[idx] = self.coat_g[idx] * zq + cg;
                            self.coat_b[idx] = self.coat_b[idx] * zq + cb;
                            self.coat_u[idx] = self.coat_u[idx] * zq + eu;
                            self.coat_w[idx] = self.coat_w[idx] * zq + 1.0;
                            self.coat_z[idx] = cv;
                            self.coat_part[idx] = el.part;
                        } else if kv > -4.8 {
                            let zq = (kv / sigma).exp();
                            self.coat_r[idx] += cr * zq;
                            self.coat_g[idx] += cg * zq;
                            self.coat_b[idx] += cb * zq;
                            self.coat_u[idx] += eu * zq;
                            self.coat_w[idx] += zq;
                        }
                    }
                }
            }
        }

        // Normalize all hit pixels and softly blur coat color across masked support (zero staircase speckles)
        for idx in 0..area {
            if self.coat_part[idx] != 255 && self.coat_w[idx] > 0.0 {
                let inv_w = 1.0 / self.coat_w[idx];
                self.coat_r[idx] *= inv_w;
                self.coat_g[idx] *= inv_w;
                self.coat_b[idx] *= inv_w;
                self.coat_u[idx] *= inv_w;
                self.coat_w[idx] = 1.0;
            } else {
                self.coat_w[idx] = 0.0;
            }
        }
        // Symmetric keyhole close in LineArt: merge narrow PART_BODY slivers sandwiched between FL & FR into one clean seam
        if line_art && upright_chest > 0.3 {
            for row in 0..lh {
                let base = row * lw;
                let mut col = 0usize;
                while col < lw {
                    if self.coat_part[base + col] != PART_BODY as u8 {
                        col += 1;
                        continue;
                    }
                    let c0 = col;
                    while col < lw && self.coat_part[base + col] == PART_BODY as u8 {
                        col += 1;
                    }
                    let c1 = col - 1;
                    if c1 - c0 + 1 <= 12 && c0 > 0 && c1 + 1 < lw {
                        let li = base + c0 - 1;
                        let ri = base + c1 + 1;
                        let pl = self.coat_part[li];
                        let pr = self.coat_part[ri];
                        if (pl == 1 || pl == 2)
                            && (pr == 1 || pr == 2)
                            && pl != pr
                            && (self.coat_u[li] >= 0.20 || self.coat_u[ri] >= 0.20)
                        {
                            let mid = (c0 + c1) / 2;
                            for c in c0..=c1 {
                                let src = if c <= mid { li } else { ri };
                                let dst = base + c;
                                self.coat_part[dst] = self.coat_part[src];
                                self.coat_r[dst] = self.coat_r[src];
                                self.coat_g[dst] = self.coat_g[src];
                                self.coat_b[dst] = self.coat_b[src];
                                self.coat_u[dst] = self.coat_u[src];
                                self.coat_z[dst] = self.coat_z[src];
                            }
                        }
                    }
                }
            }
        }
        let side_max = lw.max(lh);
        if self.lit_tmp.len() < side_max {
            self.lit_tmp.resize(side_max, 0.0);
        }
        let blur_coat_chan = |buf: &mut [f32], wt: &[f32], tmp: &mut [f32], passes: usize| {
            for _ in 0..passes {
                for row in 0..lh {
                    let base = row * lw;
                    for col in 0..lw {
                        let k = base + col;
                        let mut sum = buf[k] * wt[k] * 2.0;
                        let mut wsum = wt[k] * 2.0;
                        if col > 0 { sum += buf[k - 1] * wt[k - 1]; wsum += wt[k - 1]; }
                        if col + 1 < lw { sum += buf[k + 1] * wt[k + 1]; wsum += wt[k + 1]; }
                        tmp[col] = if wsum > 0.001 { sum / wsum } else { buf[k] };
                    }
                    buf[base..base + lw].copy_from_slice(&tmp[..lw]);
                }
                for col in 0..lw {
                    for row in 0..lh {
                        let k = row * lw + col;
                        let mut sum = buf[k] * wt[k] * 2.0;
                        let mut wsum = wt[k] * 2.0;
                        if row > 0 { sum += buf[k - lw] * wt[k - lw]; wsum += wt[k - lw]; }
                        if row + 1 < lh { sum += buf[k + lw] * wt[k + lw]; wsum += wt[k + lw]; }
                        tmp[row] = if wsum > 0.001 { sum / wsum } else { buf[k] };
                    }
                    for row in 0..lh {
                        buf[row * lw + col] = tmp[row];
                    }
                }
            }
        };
        let coat_passes = if line_art { 0 } else if scale > 2.2 { 2 } else { 1 };
        blur_coat_chan(&mut self.coat_r[..area], &self.coat_w[..area], &mut self.lit_tmp, coat_passes);
        blur_coat_chan(&mut self.coat_g[..area], &self.coat_w[..area], &mut self.lit_tmp, coat_passes);
        blur_coat_chan(&mut self.coat_b[..area], &self.coat_w[..area], &mut self.lit_tmp, coat_passes);

        // Smooth distance-weighted 5x5 depth-step occlusion crease pass (crisp ink in LineArt, silky stroke in Soft3d)
        let pose_crease = mix(1.0, if line_art { 0.65 } else { 0.30 }, g_low);
        let max_dist = if line_art { 1.75 } else { 2.25 };
        for row in 0..lh {
            for col in 0..lw {
                let idx = row * lw + col;
                let p0 = self.coat_part[idx];
                if p0 == 255 {
                    continue;
                }
                let z0 = self.coat_z[idx];
                let u0 = self.coat_u[idx];
                let mut best = 0.0f32;
                let r_lo = row.saturating_sub(2);
                let r_hi = (row + 2).min(lh - 1);
                let c_lo = col.saturating_sub(2);
                let c_hi = (col + 2).min(lw - 1);
                for nr in r_lo..=r_hi {
                    let dr = (nr as isize - row as isize) as f32;
                    for nc in c_lo..=c_hi {
                        if nr == row && nc == col {
                            continue;
                        }
                        let dc = (nc as isize - col as isize) as f32;
                        let dist = dr.hypot(dc);
                        if dist > max_dist {
                            continue;
                        }
                        let nidx = nr * lw + nc;
                        let p1 = self.coat_part[nidx];
                        if p1 == 255 || p1 == p0 {
                            continue;
                        }
                        let z1 = self.coat_z[nidx];
                        let dz_occ = (z1 - z0).max(0.0);
                        let dz_front = (z0 - z1).max(0.0);
                        let fw = if line_art {
                            1.0 - ss(0.95, 1.75, dist)
                        } else {
                            1.0 - ss(0.85, 2.25, dist)
                        };
                        let c = if (1..=4).contains(&p0) && (1..=4).contains(&p1) {
                            if line_art {
                                let mut lc = (ss(1.0, 4.5, dz_occ) * 0.96 * mix(1.0, 0.65, lie_low))
                                    .max(ss(1.6, 5.5, dz_front) * 0.52 * mix(1.0, 0.65, lie_low));
                                let adj_leg_c = mix(0.84, 0.96, g_low * upright_chest);
                                lc = lc.max(adj_leg_c * ss(0.16, 0.30, u0));
                                lc
                            } else {
                                let mut lc = (ss(2.0, 10.5, dz_occ) * 0.62 * mix(1.0, 0.45, lie_low))
                                    .max(ss(2.6, 11.5, dz_front) * 0.24 * mix(1.0, 0.40, lie_low));
                                if dz_occ <= 2.0 && dz_front <= 2.6 {
                                    let sit_paw_c = mix(0.22, 0.36, g_low * upright_chest);
                                    lc = lc.max(sit_paw_c * ss(0.42, 0.76, u0));
                                }
                                lc
                            }
                        } else if line_art {
                            ss(2.8, 7.5, dz_occ) * 0.90 * pose_crease
                        } else {
                            (ss(4.8, 14.0, dz_occ) * 0.50 * pose_crease)
                                .max(ss(5.8, 14.5, dz_front) * 0.16 * pose_crease)
                        } * fw;
                        if c > best {
                            best = c;
                        }
                    }
                }
                self.coat_crease[idx] = best;
            }
        }
        if !line_art {
            blur_coat_chan(&mut self.coat_crease[..area], &self.coat_w[..area], &mut self.lit_tmp, 1);
        }
        let (cr_ink, cg_ink, cb_ink, ca_max) = if line_art {
            (44.0, 46.0, 54.0, 0.96)
        } else {
            (54.0, 58.0, 68.0, 0.62)
        };
        for idx in 0..area {
            if self.coat_part[idx] != 255 {
                let ca = self.coat_crease[idx].clamp(0.0, ca_max);
                if ca > 0.001 {
                    self.coat_r[idx] = mix(self.coat_r[idx], cr_ink, ca);
                    self.coat_g[idx] = mix(self.coat_g[idx], cg_ink, ca);
                    self.coat_b[idx] = mix(self.coat_b[idx], cb_ink, ca);
                }
            }
        }

        // Gap-fill dilation (10 symmetric BFS passes) for unhit smin / g_low foot-web pixels at finer grid
        for _ in 0..10 {
            let mut any_filled = false;
            for row in 0..lh {
                let base = row * lw;
                for col in 0..lw {
                    let idx = base + col;
                    if self.coat_w[idx] > 0.0 {
                        continue;
                    }
                    let mut sr = 0.0f32;
                    let mut sg = 0.0f32;
                    let mut sb = 0.0f32;
                    let mut cnt = 0.0f32;
                    if col > 0 && self.coat_w[idx - 1] >= 0.9 {
                        sr += self.coat_r[idx - 1]; sg += self.coat_g[idx - 1]; sb += self.coat_b[idx - 1]; cnt += 1.0;
                    }
                    if col + 1 < lw && self.coat_w[idx + 1] >= 0.9 {
                        sr += self.coat_r[idx + 1]; sg += self.coat_g[idx + 1]; sb += self.coat_b[idx + 1]; cnt += 1.0;
                    }
                    if row > 0 && self.coat_w[idx - lw] >= 0.9 {
                        sr += self.coat_r[idx - lw]; sg += self.coat_g[idx - lw]; sb += self.coat_b[idx - lw]; cnt += 1.0;
                    }
                    if row + 1 < lh && self.coat_w[idx + lw] >= 0.9 {
                        sr += self.coat_r[idx + lw]; sg += self.coat_g[idx + lw]; sb += self.coat_b[idx + lw]; cnt += 1.0;
                    }
                    if cnt > 0.0 {
                        self.coat_r[idx] = sr / cnt;
                        self.coat_g[idx] = sg / cnt;
                        self.coat_b[idx] = sb / cnt;
                        self.coat_w[idx] = 0.25;
                        any_filled = true;
                    }
                }
            }
            if !any_filled {
                break;
            }
            for idx in 0..area {
                if self.coat_w[idx] > 0.0 && self.coat_w[idx] < 0.9 {
                    self.coat_w[idx] = 1.0;
                }
            }
        }

        let needs_alloc = match self.coat_pm.as_ref() {
            Some(pm) => pm.width() != lw as u32 || pm.height() != lh as u32,
            None => true,
        };
        if needs_alloc {
            self.coat_pm = Pixmap::new(lw as u32, lh as u32);
        }
        let Some(ref mut pm) = self.coat_pm else {
            return;
        };
        let data = pm.data_mut();
        for idx in 0..area {
            let o = idx * 4;
            if self.coat_w[idx] > 0.0 {
                data[o] = self.coat_r[idx].clamp(0.0, 255.0).round() as u8;
                data[o + 1] = self.coat_g[idx].clamp(0.0, 255.0).round() as u8;
                data[o + 2] = self.coat_b[idx].clamp(0.0, 255.0).round() as u8;
                data[o + 3] = 255;
            } else {
                data[o] = 142;
                data[o + 1] = 146;
                data[o + 2] = 154;
                data[o + 3] = 255;
            }
        }
        let paint = PixmapPaint {
            opacity,
            blend_mode: BlendMode::SourceOver,
            quality: FilterQuality::Bilinear,
        };
        let lxf = xf.pre_concat(Transform::from_row(a, 0.0, 0.0, a, ix0 - a * 0.5, iy0 - a * 0.5));
        pixmap.draw_pixmap(0, 0, pm.as_ref(), &paint, lxf, Some(mask));

        // Subtle toe ticks on visible grounded/low-stepping front paws (never on occluded, far-shaded, or high-waving paws)
        if fwd.z > -0.1 {
            for li in 0..4 {
                if front_legs[li] || !rig.legs[li].front || rig.legs[li].paw.y - pose.root.y > 14.0 {
                    continue;
                }
                let fq = project(rig.legs[li].foot);
                let col_i = ((fq.x - ix0) / a).round() as isize;
                let row_i = ((fq.y - iy0) / a).round() as isize;
                if col_i < 0 || row_i < 0 || col_i >= lw as isize || row_i >= lh as isize {
                    continue;
                }
                let foot_far = ss(2.0, 11.5, rig.chest.z - rig.legs[li].foot.z) * stand_w;
                if foot_far >= 0.45 {
                    continue;
                }
                let target_p = (1 + li) as u8;
                let mut vis_paw = false;
                for dr in -1..=1isize {
                    let nr = row_i + dr;
                    if nr < 0 || nr >= lh as isize { continue; }
                    for dc in -1..=1isize {
                        let nc = col_i + dc;
                        if nc < 0 || nc >= lw as isize { continue; }
                        if self.coat_part[nr as usize * lw + nc as usize] == target_p {
                            vis_paw = true;
                            break;
                        }
                    }
                    if vis_paw { break; }
                }
                if !vis_paw {
                    continue;
                }
                for dx in [-2.6f32, 2.2f32] {
                    let mut tb = PathBuilder::new();
                    tb.move_to(fq.x + dx, fq.y + 0.8);
                    tb.line_to(fq.x + dx * 0.85, fq.y + 4.2);
                    if let Some(tp) = tb.finish() {
                        let (tc, ta, tw) = if line_art {
                            ([44, 46, 54], 0.88 * opacity, 1.05)
                        } else {
                            ([96, 90, 86], 0.58 * opacity, 0.90)
                        };
                        pixmap.stroke_path(&tp, &solid_paint(tc, ta), &round_stroke(tw), xf, Some(mask));
                    }
                }
            }
        }
    }

    fn draw_schnauzer_coat(
        &mut self,
        pixmap: &mut Pixmap,
        rig: &SolvedRig,
        pose: &PetPose,
        profile: &PetProfile,
        furnish: [u8; 3],
        scale: f32,
        xf: Transform,
        mask: &Mask,
    ) {
        let lin_paint = |p0: (f32, f32), p1: (f32, f32), stops: &[(f32, [u8; 3], f32)]| -> Paint<'static> {
            let mut paint = Paint { anti_alias: true, ..Paint::default() };
            let grad_stops: Vec<GradientStop> = stops
                .iter()
                .map(|&(pos, col, a)| {
                    GradientStop::new(
                        pos.clamp(0.0, 1.0),
                        Color::from_rgba8(col[0], col[1], col[2], (a.clamp(0.0, 1.0) * 255.0).round() as u8),
                    )
                })
                .collect();
            if (p1.0 - p0.0).hypot(p1.1 - p0.1) >= 0.5 {
                if let Some(sh) = LinearGradient::new(
                    Point::from_xy(p0.0, p0.1),
                    Point::from_xy(p1.0, p1.1),
                    grad_stops,
                    SpreadMode::Pad,
                    Transform::identity(),
                ) {
                    paint.shader = sh;
                    return paint;
                }
            }
            let (_, col, a) = stops[stops.len() / 2];
            paint.set_color_rgba8(col[0], col[1], col[2], (a.clamp(0.0, 1.0) * 255.0).round() as u8);
            paint
        };
        let rad_paint = |c: (f32, f32), r: f32, stops: &[(f32, [u8; 3], f32)]| -> Paint<'static> {
            let mut paint = Paint { anti_alias: true, ..Paint::default() };
            let grad_stops: Vec<GradientStop> = stops
                .iter()
                .map(|&(pos, col, a)| {
                    GradientStop::new(
                        pos.clamp(0.0, 1.0),
                        Color::from_rgba8(col[0], col[1], col[2], (a.clamp(0.0, 1.0) * 255.0).round() as u8),
                    )
                })
                .collect();
            if r >= 0.5 {
                if let Some(sh) = RadialGradient::new(
                    Point::from_xy(c.0, c.1),
                    Point::from_xy(c.0, c.1),
                    r,
                    grad_stops,
                    SpreadMode::Pad,
                    Transform::identity(),
                ) {
                    paint.shader = sh;
                    return paint;
                }
            }
            let (_, col, a) = stops[0];
            paint.set_color_rgba8(col[0], col[1], col[2], (a.clamp(0.0, 1.0) * 255.0).round() as u8);
            paint
        };
        let ell_paint = |pixmap: &mut Pixmap, p: Vec3, rx: f32, ry: f32, paint: &Paint<'_>| {
            let q = project(p);
            let mut pb = PathBuilder::new();
            for s in 0..28 {
                let ang = s as f32 / 28.0 * TAU;
                let px = q.x + ang.cos() * rx;
                let py = q.y + ang.sin() * ry;
                if s == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
            }
            pb.close();
            if let Some(fp) = pb.finish() {
                pixmap.fill_path(&fp, paint, FillRule::Winding, xf, Some(mask));
            }
        };
        let ell_at = |pixmap: &mut Pixmap, p: Vec3, rx: f32, ry: f32, col: [u8; 3], a: f32| {
            ell_paint(pixmap, p, rx, ry, &solid_paint(col, a));
        };
        let cap_to_p = |pixmap: &mut Pixmap, p0: Vec3, p1: Vec3, w: f32, paint: &Paint<'_>| {
            let p_a = project(p0);
            let p_b = project(p1);
            let mut pb = PathBuilder::new();
            pb.move_to(p_a.x, p_a.y);
            pb.line_to(p_b.x, p_b.y);
            if let Some(fp) = pb.finish() {
                pixmap.stroke_path(&fp, paint, &round_stroke(w), xf, Some(mask));
            }
        };
        let cap_to_a = |pixmap: &mut Pixmap, p0: Vec3, p1: Vec3, w: f32, col: [u8; 3], a: f32| {
            cap_to_p(pixmap, p0, p1, w, &solid_paint(col, a));
        };

        let line_art = self.style == RenderStyle::LineArt;
        let leg_cream = if line_art { [250u8, 249, 246] } else { [248u8, 246, 242] };
        let ink_col = if line_art { [44u8, 46, 54] } else { [52u8, 55, 62] };
        let rolled = pose.root.roll.abs() > 1.2;
        let roll_w = ss(0.85, 1.95, pose.root.roll.abs());
        let upright_w = 1.0 - roll_w;

        // Shared torso/head axes and depth sorting
        let fwd = rig.frame.dir(Vec3::new(0.0, 0.0, 1.0));
        let side_ax = rig.frame.dir(Vec3::new(1.0, 0.0, 0.0));
        let down_ax = rig.frame.dir(Vec3::new(0.0, -1.0, 0.0));
        let chest_cam = fwd.y * SE + fwd.z * CE;
        let upright_chest = ss(16.0, 24.0, pose.chest.y);

        let leg_tol = if rolled { 3.2 } else { 2.6 };
        let head_depth = project(rig.head).depth;
        let head_face_depth = project(rig.hp(0.0, -4.0, 22.0)).depth;
        let mut leg_order = [0usize, 1, 2, 3];
        let mut leg_depths = [0.0f32; 4];
        let mut front_legs = [false; 4];
        for i in 0..4 {
            let lg = rig.legs[i];
            leg_depths[i] = lg.hip.z * 0.55 + lg.paw.z * 0.45 - (lg.paw.y - pose.root.y) * 0.50
                + if lg.front { 1.5 * chest_cam } else { -1.5 * chest_cam };
            front_legs[i] = if rolled {
                project(lg.paw).depth > head_depth + 2.0
            } else {
                !lg.front && (lg.paw.y - pose.root.y) > 22.0 && project(lg.paw).depth > head_face_depth + 1.5
            };
        }
        leg_order.sort_by(|&a, &b| {
            leg_depths[a].partial_cmp(&leg_depths[b]).unwrap_or(std::cmp::Ordering::Equal)
        });

        // True 3D per-pixel Z-buffer body + legs coat (eliminates all 2D painter's-order flips, shoulder arcs, and Sleep △)
        if !rolled {
            self.draw_schnauzer_body_legs_3d(
                pixmap, rig, pose, furnish, scale, xf, mask,
                upright_w, chest_cam, upright_chest, fwd, side_ax, down_ax, front_legs, 1.0,
            );
        } else if upright_w > 0.02 {
            self.draw_schnauzer_body_legs_3d(
                pixmap, rig, pose, furnish, scale, xf, mask,
                upright_w, chest_cam, upright_chest, fwd, side_ax, down_ax, front_legs, upright_w,
            );
        }

        let vis = |p: Vec3, part_idx: usize, tol: f32| -> bool {
            let q = project(p);
            let occ = self.depth_at(q.x, q.y, 1u32 << (part_idx as u32));
            occ <= q.depth + tol
        };
        let vis_body = |p: Vec3, tol: f32| -> bool {
            let q = project(p);
            let occ = self.depth_at(q.x, q.y, !(1u32 << (PART_BODY as u32)));
            occ <= q.depth + tol
        };
        const LEG_OCC_MASK: u32 = !((1u32 << (PART_BODY as u32))
            | (1u32 << (PART_SKULL as u32))
            | (1u32 << (PART_EAR_L as u32))
            | (1u32 << (PART_EAR_R as u32)));
        let vis_leg = |p: Vec3, tol: f32, in_front: bool| -> bool {
            if rolled || in_front {
                vis_body(p, tol)
            } else {
                let q = project(p);
                let occ = self.depth_at(q.x, q.y, LEG_OCC_MASK);
                occ <= q.depth + tol
            }
        };

        let draw_leg = |pixmap: &mut Pixmap, li: usize, in_front_of_head: bool| {
            let lg = rig.legs[li];
            let h_to_k_50 = v_lerp(lg.hip, lg.knee, 0.50);
            let k_to_p_72 = v_lerp(lg.knee, lg.paw, 0.72);
            let hip_ok = vis_leg(h_to_k_50, profile.paw + leg_tol, in_front_of_head);
            let knee_ok = vis_leg(lg.knee, profile.paw + leg_tol, in_front_of_head);
            let mid_ok = vis_leg(v_lerp(lg.knee, lg.paw, 0.5), profile.paw + leg_tol - 0.3, in_front_of_head);
            let paw_ok = vis_leg(lg.paw, profile.paw + leg_tol - 0.3, in_front_of_head);
            let foot_ok = vis_leg(lg.foot, profile.foot[0] + leg_tol, in_front_of_head);

            let gh = project(lg.hip);
            let gf = project(lg.foot);
            let leg_grad = if line_art {
                lin_paint(
                    (gh.x, gh.y),
                    (gf.x, gf.y),
                    &[
                        (0.00, [144, 149, 159], 1.0),
                        (0.26, [174, 179, 188], 1.0),
                        (0.52, [246, 245, 242], 1.0),
                        (1.00, [252, 250, 247], 1.0),
                    ],
                )
            } else if lg.front {
                lin_paint(
                    (gh.x, gh.y),
                    (gf.x, gf.y),
                    &[
                        (0.00, [132, 136, 144], 1.0),
                        (0.22, [154, 158, 166], 1.0),
                        (0.44, [212, 213, 214], 1.0),
                        (0.62, [246, 245, 241], 1.0),
                        (1.00, [252, 250, 246], 1.0),
                    ],
                )
            } else {
                lin_paint(
                    (gh.x, gh.y),
                    (gf.x, gf.y),
                    &[
                        (0.00, [126, 130, 138], 1.0),
                        (0.26, [150, 154, 162], 1.0),
                        (0.48, [210, 211, 214], 1.0),
                        (0.66, [246, 245, 241], 1.0),
                        (1.00, [252, 250, 246], 1.0),
                    ],
                )
            };

            // Soft contour halo strictly around rolled (BellyUp/SpinFall) or foreground paws overlapping head/beard
            if paw_ok || foot_ok {
                let (c_col, c_a, c_pad) = if line_art {
                    (ink_col, 0.90, if in_front_of_head { 2.4 } else { 1.9 })
                } else if in_front_of_head {
                    (ink_col, 0.48, 2.0)
                } else {
                    ([132, 136, 144], 0.44, 1.5)
                };
                if in_front_of_head {
                    cap_to_a(pixmap, k_to_p_72, lg.paw, profile.paw * 1.98 + c_pad, c_col, c_a);
                }
                cap_to_a(pixmap, lg.paw, lg.foot, profile.paw * 1.98 + c_pad, c_col, c_a);
                if foot_ok {
                    ell_at(pixmap, lg.foot, profile.foot[1] * 1.02 + c_pad * 0.48, profile.foot[0] * 1.10 + c_pad * 0.48, c_col, c_a);
                }
            }

            if hip_ok && knee_ok {
                cap_to_p(pixmap, lg.hip, lg.knee, profile.paw * 2.20, &leg_grad);
            }
            if knee_ok && mid_ok {
                cap_to_p(pixmap, lg.knee, lg.paw, profile.paw * 2.00, &leg_grad);
            } else if mid_ok && paw_ok {
                cap_to_p(pixmap, k_to_p_72, lg.paw, profile.paw * 1.94, &leg_grad);
            }
            if paw_ok || foot_ok {
                cap_to_p(pixmap, lg.paw, lg.foot, profile.paw * 1.94, &leg_grad);
                ell_at(pixmap, lg.foot, profile.foot[1] * 1.0, profile.foot[0] * 1.08, leg_cream, 1.0);
            }
            if foot_ok && ((!rolled && lg.front && fwd.z > -0.1) || (!rolled && !lg.front && in_front_of_head)) {
                let fq = project(lg.foot);
                for dx in [-2.6f32, 2.2f32] {
                    let mut tb = PathBuilder::new();
                    tb.move_to(fq.x + dx, fq.y + 0.8);
                    tb.line_to(fq.x + dx * 0.85, fq.y + 4.2);
                    if let Some(tp) = tb.finish() {
                        let (tc, ta, tw) = if line_art {
                            ([44, 46, 54], 0.88, 1.05)
                        } else {
                            ([96, 90, 86], 0.62, 0.90)
                        };
                        pixmap.stroke_path(&tp, &solid_paint(tc, ta), &round_stroke(tw), xf, Some(mask));
                    }
                }
            }
        };

        // Feathered cream-white upturned tummy patch for playful BellyUp (warm-pearl radial in LineArt)
        let tummy_w = roll_w * (1.0 - ss(0.05, 0.25, pose.eyes.dizzy));
        if tummy_w > 0.02 {
            let p_t0 = v_add(rig.pelvis, rig.back, -4.5);
            let p_t1 = v_add(rig.chest, rig.back, -4.5);
            let tum_c = project(v_lerp(p_t0, p_t1, 0.5));
            let tum_p = if line_art {
                rad_paint(
                    (tum_c.x, tum_c.y),
                    24.0,
                    &[
                        (0.00, [253, 251, 248], 0.96 * tummy_w),
                        (0.62, [242, 242, 240], 0.88 * tummy_w),
                        (1.00, [190, 194, 202], 0.0),
                    ],
                )
            } else {
                rad_paint(
                    (tum_c.x, tum_c.y),
                    24.0,
                    &[
                        (0.00, [248, 244, 239], 0.96 * tummy_w),
                        (0.58, [238, 235, 230], 0.86 * tummy_w),
                        (0.84, [186, 189, 195], 0.45 * tummy_w),
                        (1.00, [146, 150, 158], 0.0),
                    ],
                )
            };
            cap_to_p(pixmap, p_t0, p_t1, 22.0, &tum_p);
        }

        // Rolled Pass-A legs (BellyUp/SpinFall)
        if rolled {
            for &li in &leg_order {
                if !front_legs[li] {
                    draw_leg(pixmap, li, false);
                }
            }
        }

        // Round pom-pom ball tail (bright top-lit gradient + ink rim in LineArt, RadialGradient in Soft3d)
        if profile.tail_pom_r > 0.0 {
            let tip = rig.tail[rig.tail_n];
            if vis(tip, PART_TAIL, profile.tail_pom_r * 0.85) {
                let rx = profile.tail_pom_r * 0.96;
                let ry = profile.tail_pom_r * 0.92;
                let qt = project(tip);
                if line_art {
                    ell_at(pixmap, tip, rx + 1.15, ry + 1.15, [44, 46, 54], 0.88);
                    let pom_p = rad_paint(
                        (qt.x - 1.6, qt.y - 2.0),
                        profile.tail_pom_r * 1.25,
                        &[
                            (0.00, [206, 210, 218], 1.0),
                            (0.52, [166, 171, 181], 1.0),
                            (1.00, [132, 137, 147], 1.0),
                        ],
                    );
                    ell_paint(pixmap, tip, rx, ry, &pom_p);
                } else {
                    let pom_p = rad_paint(
                        (qt.x - 1.6, qt.y - 2.0),
                        profile.tail_pom_r * 1.25,
                        &[
                            (0.00, [212, 215, 222], 1.0),
                            (0.48, [164, 168, 176], 1.0),
                            (1.00, [116, 120, 128], 1.0),
                        ],
                    );
                    ell_paint(pixmap, tip, rx, ry, &pom_p);
                }
            }
        }

        // Base 3D folded ear arch coat (foreground hinged flaps drawn after hd_p)
        let face_z = rig.head_z.y * SE + rig.head_z.z * CE;
        let head_x_cam = rig.head_x.y * SE + rig.head_x.z * CE;
        let hs = profile.head_scale;
        let away_w = ss(-0.14, -0.42, face_z);
        let draw_beard = |pixmap: &mut Pixmap| {
            if face_z <= -0.88 {
                return;
            }
            let beard_vis = vis_body(rig.hp(0.0, -5.6, 26.5), 9.5) || vis_body(rig.hp(0.0, -5.6, 22.0), 8.0);
            if !beard_vis {
                return;
            }
            let build_beard_ring = || -> Option<SkPath> {
                let mut ring = Vec::with_capacity(14);
                for &(lx, ly, lz) in &[
                    (0.0f32, -0.8f32, 25.8f32),
                    (5.2, -1.2, 25.0),
                    (9.8, -2.8, 24.0),
                    (13.6, -5.4, 22.8),
                    (13.0, -9.0, 22.4),
                    (10.6, -12.6, 22.0),
                    (5.2, -15.2, 21.6),
                    (0.0, -15.8, 22.0),
                    (-5.2, -15.2, 21.6),
                    (-10.6, -12.6, 22.0),
                    (-13.0, -9.0, 22.4),
                    (-13.6, -5.4, 22.8),
                    (-9.8, -2.8, 24.0),
                    (-5.2, -1.2, 25.0),
                ] {
                    let qp = project(rig.hp(lx, ly, lz));
                    ring.push((qp.x, qp.y));
                }
                let mut bb = PathBuilder::new();
                let n = ring.len();
                bb.move_to(0.5 * (ring[n - 1].0 + ring[0].0), 0.5 * (ring[n - 1].1 + ring[0].1));
                for i in 0..n {
                    let cur = ring[i];
                    let nxt = ring[(i + 1) % n];
                    bb.quad_to(cur.0, cur.1, 0.5 * (cur.0 + nxt.0), 0.5 * (cur.1 + nxt.1));
                }
                bb.close();
                bb.finish()
            };
            if line_art {
                // 2-pass union-inked beard: outset ink shapes first, bright pearl radial fill on top (zero internal seam cuts)
                let ring_path = if away_w < 0.05 { build_beard_ring() } else { None };
                let ink_p = solid_paint([44, 46, 54], 0.82);
                cap_to_p(pixmap, rig.hp(0.0, -5.4, 14.8), rig.hp(0.0, -5.2, 24.8), 12.8 * hs, &ink_p);
                cap_to_p(pixmap, rig.hp(0.0, -11.6, 8.6), rig.hp(0.0, -11.2, 24.4), 13.6 * hs, &ink_p);
                for sx in [1.0f32, -1.0f32] {
                    ell_paint(pixmap, rig.hp(sx * 6.2, -6.2, 21.4), 7.7 * hs, 6.5 * hs, &ink_p);
                }
                if let Some(ref bp) = ring_path {
                    pixmap.stroke_path(bp, &ink_p, &round_stroke(2.2 * hs), xf, Some(mask));
                }
                let bc = project(rig.hp(0.0, -6.2, 22.8));
                let pearl_p = rad_paint(
                    (bc.x, bc.y - 2.0),
                    20.0 * hs,
                    &[
                        (0.00, [254, 253, 250], 1.0),
                        (0.62, [248, 247, 244], 1.0),
                        (1.00, [232, 235, 240], 1.0),
                    ],
                );
                cap_to_p(pixmap, rig.hp(0.0, -5.4, 14.8), rig.hp(0.0, -5.2, 24.8), 10.6 * hs, &pearl_p);
                cap_to_p(pixmap, rig.hp(0.0, -11.6, 8.6), rig.hp(0.0, -11.2, 24.4), 11.4 * hs, &pearl_p);
                for sx in [1.0f32, -1.0f32] {
                    ell_paint(pixmap, rig.hp(sx * 6.2, -6.2, 21.4), 6.6 * hs, 5.4 * hs, &pearl_p);
                }
                if let Some(ref bp) = ring_path {
                    pixmap.fill_path(bp, &pearl_p, FillRule::Winding, xf, Some(mask));
                }
                return;
            }
            // Full boxy deep white Schnauzer beard & white upper throat (stays below dark snout bridge y <= -0.2)
            let bc = project(rig.hp(0.0, -6.2, 22.8));
            let beard_p = rad_paint(
                (bc.x, bc.y - 1.0),
                19.5 * hs,
                &[
                    (0.00, [253, 251, 248], 1.0),
                    (0.58, [244, 241, 236], 1.0),
                    (0.86, [226, 228, 232], 1.0),
                    (1.00, [212, 215, 222], 1.0),
                ],
            );
            // Soft upper cheek-to-beard feather blend
            for sx in [1.0f32, -1.0f32] {
                let bf = project(rig.hp(sx * 6.4, -1.8, 20.6));
                let bf_p = rad_paint(
                    (bf.x, bf.y),
                    6.4 * hs,
                    &[(0.0, [238, 238, 240], 0.42), (1.0, [196, 200, 208], 0.0)],
                );
                ell_paint(pixmap, rig.hp(sx * 6.4, -1.8, 20.6), 6.2 * hs, 3.8 * hs, &bf_p);
            }
            // Soft white throat curve descending down the front neck above the dark V-collar (Photo 2)
            let throat_w = upright_chest * (1.0 - away_w);
            if !rolled && throat_w > 0.02 {
                let p_th_top = rig.hp(0.0, -12.8, 9.5);
                let p_th_bot = v_add(v_lerp(rig.neck, rig.chest, 0.58), fwd, 9.2);
                let p_th_mid = v_lerp(p_th_top, p_th_bot, 0.45);
                let tc = project(p_th_mid);
                let throat_p = rad_paint(
                    (tc.x, tc.y),
                    11.5 * hs,
                    &[
                        (0.00, [250, 248, 244], 0.78 * throat_w),
                        (0.50, [234, 232, 228], 0.42 * throat_w),
                        (1.00, [162, 166, 174], 0.0),
                    ],
                );
                ell_paint(pixmap, p_th_mid, 11.0 * hs, 11.5 * hs, &throat_p);
            }
            // A. Upper boxy snout beard capsule (flush to z ~ 30.1 below dark nose-bridge top strip)
            cap_to_p(pixmap, rig.hp(0.0, -5.4, 14.8), rig.hp(0.0, -5.2, 24.8), 10.6 * hs, &beard_p);
            // B. Deep boxy lower chin & white upper-throat capsule (Photo 2 square whisker tip + white throat!)
            cap_to_p(pixmap, rig.hp(0.0, -11.6, 8.6), rig.hp(0.0, -11.2, 24.4), 11.4 * hs, &beard_p);
            // C. Plump 3D mustache side puffs
            for sx in [1.0f32, -1.0f32] {
                ell_paint(pixmap, rig.hp(sx * 6.2, -6.2, 21.4), 6.6 * hs, 5.4 * hs, &beard_p);
            }
            // D. Subtle fluffy scalloped boxy front beard contour (front/side views only; hidden when facing away)
            if away_w < 0.05 {
                if let Some(bp) = build_beard_ring() {
                    pixmap.fill_path(&bp, &beard_p, FillRule::Winding, xf, Some(mask));
                }
            }
        };
        if away_w > 0.02 {
            // Facing away: draw muzzle BEHIND the opaque 3D grey back-of-head skull sphere + nape bridge
            draw_beard(pixmap);
            let qh = project(rig.head);
            let sk_rx = (profile.skull[0] * rig.head_x.x).hypot(profile.skull[2] * rig.head_z.x) * hs * 1.04;
            let sk_ry = profile.skull[1] * hs * 1.03;
            if line_art {
                let back_skull_p = rad_paint(
                    (qh.x, qh.y - 3.0),
                    sk_rx.max(sk_ry) * 1.15,
                    &[
                        (0.00, [168, 173, 183], away_w),
                        (0.60, [142, 147, 157], away_w),
                        (1.00, [126, 131, 141], away_w),
                    ],
                );
                cap_to_a(pixmap, rig.neck, rig.head, 18.5 * hs, [142, 147, 157], away_w);
                ell_paint(pixmap, rig.head, sk_rx, sk_ry, &back_skull_p);
            } else {
                let back_skull_p = rad_paint(
                    (qh.x, qh.y - 1.5),
                    sk_rx.max(sk_ry) * 1.15,
                    &[
                        (0.00, [118, 122, 130], away_w),
                        (0.55, [98, 102, 110], away_w),
                        (0.80, [86, 90, 98], away_w),
                        (0.94, [86, 90, 98], away_w * 0.55),
                        (1.00, [86, 90, 98], 0.0),
                    ],
                );
                cap_to_a(pixmap, rig.neck, rig.head, 18.5 * hs, [96, 100, 108], away_w);
                ell_paint(pixmap, rig.head, sk_rx, sk_ry, &back_skull_p);
            }
        }
        if profile.folded_ears {
            for (part, side, ep) in [(PART_EAR_L, 1.0f32, pose.ear_l), (PART_EAR_R, -1.0f32, pose.ear_r)] {
                let lift = (ep.pitch * 1.45 + ep.splay * 0.40).clamp(-0.18, 1.15);
                let mut pts2d = Vec::with_capacity(8);
                let mut widths = Vec::with_capacity(8);
                let mut any_vis = false;
                for i in 0..8 {
                    let t = i as f32 / 7.0;
                    let (lx, ly, lz) = if t < 0.46 {
                        let u = t / 0.46;
                        let om = 1.0 - u;
                        (
                            side * (om * om * 10.4 + 2.0 * om * u * 16.2 + u * u * 20.2),
                            om * om * (18.0 + lift * 1.4)
                                + 2.0 * om * u * (19.4 + lift * 1.8)
                                + u * u * (14.6 + lift * 1.6),
                            om * om * 2.2 + 2.0 * om * u * 0.4 + u * u * (-1.8),
                        )
                    } else {
                        let u = (t - 0.46) / 0.54;
                        (
                            side * mix(19.0, 14.2 + lift * 3.0, u),
                            mix(15.8 + lift * 1.6, 12.2 + lift * 3.4, u),
                            mix(-0.4, 7.6 + lift * 1.6, u),
                        )
                    };
                    let pt = rig.hp(lx, ly, lz);
                    if vis(pt, part, 6.5) {
                        any_vis = true;
                    }
                    let qp = project(pt);
                    pts2d.push((qp.x, qp.y));
                    widths.push(mix(3.8, 2.0, t) * hs);
                }
                if !any_vis {
                    continue;
                }
                let mut left_edge = Vec::with_capacity(8);
                let mut right_edge = Vec::with_capacity(8);
                for i in 0..8usize {
                    let (ax, ay) = pts2d[i.saturating_sub(1)];
                    let (bx, by) = pts2d[(i + 1).min(7)];
                    let (dx, dy) = (bx - ax, by - ay);
                    let dl = dx.hypot(dy).max(1e-3);
                    let (nx, ny) = (-dy / dl, dx / dl);
                    let hw = widths[i];
                    left_edge.push((pts2d[i].0 + nx * hw, pts2d[i].1 + ny * hw));
                    right_edge.push((pts2d[i].0 - nx * hw, pts2d[i].1 - ny * hw));
                }
                let mut poly = left_edge;
                for p in right_edge.into_iter().rev() {
                    poly.push(p);
                }
                let mut eb = PathBuilder::new();
                let n = poly.len();
                let start = (0.5 * (poly[n - 1].0 + poly[0].0), 0.5 * (poly[n - 1].1 + poly[0].1));
                eb.move_to(start.0, start.1);
                for i in 0..n {
                    let cur = poly[i];
                    let nxt = poly[(i + 1) % n];
                    eb.quad_to(cur.0, cur.1, 0.5 * (cur.0 + nxt.0), 0.5 * (cur.1 + nxt.1));
                }
                eb.close();
                if let Some(ep_path) = eb.finish() {
                    if line_art {
                        let ear_grad = lin_paint(
                            pts2d[0],
                            pts2d[7],
                            &[
                                (0.00, [158, 163, 173], 1.0),
                                (0.55, [140, 145, 155], 1.0),
                                (1.00, [124, 129, 139], 1.0),
                            ],
                        );
                        pixmap.fill_path(&ep_path, &ear_grad, FillRule::Winding, xf, Some(mask));
                    } else {
                        let ear_grad = lin_paint(
                            pts2d[0],
                            pts2d[7],
                            &[
                                (0.00, [120, 124, 132], 1.0),
                                (0.55, [114, 118, 126], 1.0),
                                (1.00, [106, 110, 118], 1.0),
                            ],
                        );
                        pixmap.fill_path(&ep_path, &ear_grad, FillRule::Winding, xf, Some(mask));
                    }
                }
            }
        }

        // Skull/eye-mask, snout-bridge strip, snowy brows & boxy white beard (bright silver-slate gradient in LineArt)
        if line_art {
            let hd = project(rig.hp(0.0, 4.5, 2.0));
            let hd_p = rad_paint(
                (hd.x, hd.y - 3.5 * hs),
                22.5 * hs,
                &[
                    (0.00, [164, 169, 179], 1.0),
                    (0.58, [138, 143, 153], 1.0),
                    (1.00, [120, 125, 135], 1.0),
                ],
            );
            ell_paint(pixmap, rig.hp(0.0, 4.5, 2.0), 19.8 * hs, 17.8 * hs, &hd_p);
        } else {
            // Rich dark charcoal head dome & eye-mask over the lighter salt-and-pepper base fur
            let hd = project(rig.hp(0.0, 4.5, 2.0));
            let hd_p = rad_paint(
                (hd.x, hd.y),
                21.0 * hs,
                &[
                    (0.00, [68, 72, 80], 0.88),
                    (0.62, [92, 96, 104], 0.45),
                    (1.00, [122, 126, 134], 0.0),
                ],
            );
            ell_paint(pixmap, rig.hp(0.0, 4.5, 2.0), 19.8 * hs, 17.8 * hs, &hd_p);
        }

        // Foreground hinged folded-ear crease (pure head-fur color inside: open lower-V line + soft under-shadow only)
        if profile.folded_ears {
            for (part, side, ep) in [(PART_EAR_L, 1.0f32, pose.ear_l), (PART_EAR_R, -1.0f32, pose.ear_r)] {
                let lift = (ep.pitch * 1.45 + ep.splay * 0.40).clamp(-0.18, 1.15);
                let p_in = rig.hp(side * 10.4, 18.0 + lift * 1.4, 2.2);
                let p_out = rig.hp(side * 20.2, 14.6 + lift * 1.6, -1.8);
                let p_tip = rig.hp(side * (14.2 + lift * 3.0), 12.2 + lift * 3.4, 7.6 + lift * 1.6);
                let p_ctr = rig.hp(side * (15.0 + lift * 1.4), 15.6 + lift * 2.0, 4.4 + lift * 0.8);
                let flap_face = face_z * 0.68 + head_x_cam * side * 0.73;
                let flap_a = ss(-0.14, 0.22, flap_face) * ss(-0.28, 0.05, face_z);
                if flap_a <= 0.02 || (!vis(p_tip, part, 5.5) && !vis(p_ctr, part, 5.5)) {
                    continue;
                }
                let q_in = project(p_in);
                let q_out = project(p_out);
                let q_tip = project(p_tip);

                let lerp_pt = |a: Pt2d, b: Pt2d, k: f32| (
                    a.x + (b.x - a.x) * k,
                    a.y + (b.y - a.y) * k,
                );
                let p_start = lerp_pt(q_in, q_tip, 0.08);
                let p_end = lerp_pt(q_out, q_tip, 0.08);
                let p_tip_l = lerp_pt(q_tip, q_in, 0.22);
                let p_tip_r = lerp_pt(q_tip, q_out, 0.22);

                // Layer 1: Soft cast shadow strictly underneath the lower V edge (Soft3d only)
                if !line_art {
                    let sh_edge = 0.95 * hs;
                    let sh_dy = 1.45 * hs + lift.max(0.0) * 1.4;
                    let mut shb = PathBuilder::new();
                    shb.move_to(p_start.0, p_start.1 + sh_edge);
                    shb.line_to(p_tip_l.0, p_tip_l.1 + sh_dy);
                    shb.quad_to(q_tip.x, q_tip.y + sh_dy, p_tip_r.0, p_tip_r.1 + sh_dy);
                    shb.line_to(p_end.0, p_end.1 + sh_edge);
                    if let Some(shp) = shb.finish() {
                        let sh_a = 0.28 * flap_a * (1.0 - 0.30 * lift.max(0.0));
                        pixmap.stroke_path(&shp, &solid_paint([34, 38, 46], sh_a), &round_stroke(2.1 * hs), xf, Some(mask));
                    }
                }

                // Layer 2: Clean open lower-V inverted-triangle contour line (no top arch, no dark fill)
                let mut vb = PathBuilder::new();
                vb.move_to(p_start.0, p_start.1);
                vb.line_to(p_tip_l.0, p_tip_l.1);
                vb.quad_to(q_tip.x, q_tip.y, p_tip_r.0, p_tip_r.1);
                vb.line_to(p_end.0, p_end.1);
                if let Some(vp) = vb.finish() {
                    if line_art {
                        pixmap.stroke_path(&vp, &solid_paint([44, 46, 54], 0.95 * flap_a), &round_stroke(1.55 * hs), xf, Some(mask));
                    } else {
                        pixmap.stroke_path(&vp, &solid_paint([36, 40, 48], 0.72 * flap_a), &round_stroke(1.25 * hs), xf, Some(mask));
                    }
                }
            }
        }
        if face_z > -0.45 {
            let skull_vis = vis_body(rig.hp(0.0, 6.0, 14.0), 6.0);
            if skull_vis {
                // Pepper's signature dark salt-and-pepper top-of-snout bridge strip (fade smoothly when facing away!)
                if away_w < 0.98 {
                    if line_art {
                        cap_to_a(pixmap, rig.hp(0.0, 1.0, 13.5), rig.hp(0.0, 0.2, 25.2), 6.8 * hs, [98, 103, 114], 0.88 * (1.0 - away_w));
                    } else {
                        cap_to_a(pixmap, rig.hp(0.0, 1.0, 13.5), rig.hp(0.0, 0.2, 25.2), 6.8 * hs, [66, 70, 78], 0.88 * (1.0 - away_w));
                    }
                }

                let cr = project(rig.hp(0.0, 13.8, 3.0));
                let cr_p = if line_art {
                    rad_paint(
                        (cr.x, cr.y),
                        10.5 * hs,
                        &[(0.0, [196, 200, 208], 0.45), (1.0, [164, 169, 179], 0.0)],
                    )
                } else {
                    rad_paint(
                        (cr.x, cr.y),
                        10.5 * hs,
                        &[(0.0, [176, 180, 188], 0.55), (1.0, [112, 116, 124], 0.0)],
                    )
                };
                ell_paint(pixmap, rig.hp(0.0, 13.8, 3.0), 10.0 * hs, 4.0 * hs, &cr_p);

                // Snowy eyebrows (crisp single stroke in LineArt, soft 3-layer fur cloud in Soft3d)
                let head_y_cam = rig.head_y.y * SE + rig.head_y.z * CE;
                for sx in [1.0f32, -1.0f32] {
                    let brow_f = head_x_cam * sx * 0.38 + head_y_cam * 0.34 + face_z * 0.86;
                    if brow_f <= -0.04 {
                        continue;
                    }
                    let q_brow = project(rig.hp(sx * 8.0, 10.8, 13.6));
                    let occ_b = self.depth_at(q_brow.x, q_brow.y, !(1u32 << (PART_BODY as u32)));
                    let depth_fade = ss(-1.5, 4.5, q_brow.depth - occ_b + 5.5);
                    let brow_a = ss(-0.04, 0.24, brow_f) * depth_fade * if line_art { 1.0 } else { 0.92 };
                    if brow_a <= 0.02 {
                        continue;
                    }
                    let p0 = project(rig.hp(sx * 5.2, 9.6, 14.6));
                    let pm = project(rig.hp(sx * 8.0, 10.7, 13.8));
                    let p1 = project(rig.hp(sx * 10.6, 9.7, 12.6));
                    let mut bb = PathBuilder::new();
                    bb.move_to(p0.x, p0.y);
                    bb.quad_to(pm.x, pm.y, p1.x, p1.y);
                    if let Some(bp) = bb.finish() {
                        if line_art {
                            pixmap.stroke_path(&bp, &solid_paint([252, 251, 248], brow_a), &round_stroke(2.7 * hs), xf, Some(mask));
                        } else {
                            pixmap.stroke_path(&bp, &solid_paint([242, 242, 240], brow_a * 0.22), &round_stroke(4.6 * hs), xf, Some(mask));
                            pixmap.stroke_path(&bp, &solid_paint([242, 242, 240], brow_a * 0.42), &round_stroke(3.4 * hs), xf, Some(mask));
                            pixmap.stroke_path(&bp, &solid_paint([242, 242, 240], brow_a * 0.72), &round_stroke(2.1 * hs), xf, Some(mask));
                        }
                    }
                }
            }
        }
        if away_w <= 0.02 {
            draw_beard(pixmap);
        }

        // Pass B: Foreground legs painted OVER the beard
        for &li in &leg_order {
            if front_legs[li] {
                draw_leg(pixmap, li, true);
            }
        }
    }

    fn draw_face(&self, pixmap: &mut Pixmap, rig: &SolvedRig, pose: &PetPose, profile: &PetProfile, scale: f32, hi: bool, xf: Transform) {
        let line_art = self.style == RenderStyle::LineArt;
        let h_min = 0.95 / scale.max(0.2);
        let open = pose.eyes.open.clamp(0.0, 1.25);
        let happy = clamp01(pose.eyes.happy);
        let dizzy = clamp01(pose.eyes.dizzy);
        let mut pts = Vec::with_capacity(48);

        for side in [1.0f32, -1.0f32] {
            let dec = self.decal(
                rig,
                profile,
                side * profile.eye_az + pose.eyes.look_x.clamp(-1.0, 1.0) * 0.09,
                profile.eye_el + pose.eyes.look_y.clamp(-1.0, 1.0) * 0.09,
                0.3,
            );
            let eye_f = dec(0.0, 0.0).f;
            let b = ss(0.08, 0.26, eye_f);
            if b <= 0.0 {
                continue;
            }
            pts.clear();
            let is_line_lid = (happy > 0.82) || (open < 0.22);
            let lid_mode = if profile.pupil.is_some() {
                if is_line_lid { 1.0 } else { 0.0 }
            } else {
                happy.max(1.0 - ss(0.3, 0.55, open))
            };
            let col = if dizzy > 0.5 || lid_mode > 0.5 { profile.lid } else { profile.eye };
            if dizzy > 0.5 {
                let k = if hi { 44 } else { 30 };
                let ph = pose.eyes.phase * side;
                let v = profile.eye_r + 0.5;
                for o in 0..=k {
                    let oa = o as f32 / k as f32;
                    let ta = oa * TAU * 2.15 + ph;
                    let qa = v * (0.06 + 0.94 * oa);
                    pts.push(dec(ta.cos() * qa * side, ta.sin() * qa));
                }
                stroke_decal(pixmap, &pts, false, profile.eye_w * 0.92, h_min, col, b, xf);
                continue;
            }
            let q = profile.eye_r * mix(1.0, 0.75, dizzy * 2.0);
            let m = if hi { 40 } else { 26 };
            let p_cl = open.min(1.0);
            let mut j = if p_cl > 0.12 { mix(0.3, 1.0, (p_cl - 0.12) / 0.88) } else { mix(-0.5, 0.3, p_cl / 0.12) };
            let mut u = mix(-0.5, -1.0, (p_cl / 0.3).min(1.0));
            let d = 0.16 * ss(0.0, 0.3, p_cl) * (1.0 - ss(0.45, 0.95, p_cl)) * (1.0 - happy) * side;
            if open > 1.0 {
                j = open;
                u = -open;
            }
            j = mix(j, 0.62, happy);
            u = mix(u, 0.62, happy);
            if profile.pupil.is_some() && is_line_lid {
                u = j;
            }
            let y_off = mix(mix(1.2, 0.0, p_cl), -2.0, happy);
            let side_widen = if profile.furnish.is_some() { mix(1.18, 1.0, ss(0.35, 0.78, eye_f)) } else { 1.0 };
            for k in 0..m {
                let ang = k as f32 / m as f32 * TAU;
                let (sa, ca) = ang.sin_cos();
                let ex = ca * q * mix(1.0, 1.04, happy.max(1.0 - p_cl)) * side_widen;
                let ey = y_off + q * (if sa > 0.0 { j * sa } else { -u * sa } - if sa > 0.0 { d * ca * sa } else { 0.0 });
                pts.push(dec(ex, ey));
            }
            if let Some(pupil) = profile.pupil {
                if lid_mode <= 0.5 {
                    let mut pb = PathBuilder::new();
                    let mut cnt = 0;
                    for pt in &pts {
                        if pt.ok {
                            if cnt == 0 { pb.move_to(pt.u, pt.v); } else { pb.line_to(pt.u, pt.v); }
                            cnt += 1;
                        }
                    }
                    if cnt > 5 {
                        pb.close();
                        if let Some(fp) = pb.finish() {
                            if line_art && profile.furnish.is_some() {
                                pixmap.fill_path(&fp, &solid_paint([24, 18, 16], b), FillRule::Winding, xf, None);
                                let ic = dec(0.0, -1.5);
                                if ic.ok {
                                    let ir = profile.eye_r * 1.05;
                                    let mut iris_paint = Paint { anti_alias: true, ..Paint::default() };
                                    if let Some(sh) = RadialGradient::new(
                                        Point::from_xy(ic.u, ic.v),
                                        Point::from_xy(ic.u, ic.v),
                                        ir,
                                        vec![
                                            GradientStop::new(0.0, Color::from_rgba8(118, 72, 38, (b * 0.62 * 255.0).round() as u8)),
                                            GradientStop::new(0.55, Color::from_rgba8(72, 42, 22, (b * 0.30 * 255.0).round() as u8)),
                                            GradientStop::new(1.0, Color::from_rgba8(24, 18, 16, 0)),
                                        ],
                                        SpreadMode::Pad,
                                        Transform::identity(),
                                    ) {
                                        iris_paint.shader = sh;
                                        pixmap.fill_path(&fp, &iris_paint, FillRule::Winding, xf, None);
                                    }
                                }
                            } else {
                                pixmap.fill_path(&fp, &solid_paint(pupil, b), FillRule::Winding, xf, None);
                                // Deep glossy button eyes with clipped warm espresso lower iris gradient
                                if profile.furnish.is_some() {
                                    let ic = dec(0.0, -1.5);
                                    if ic.ok {
                                        let ir = profile.eye_r * 1.05;
                                        let mut iris_paint = Paint { anti_alias: true, ..Paint::default() };
                                        if let Some(sh) = RadialGradient::new(
                                            Point::from_xy(ic.u, ic.v),
                                            Point::from_xy(ic.u, ic.v),
                                            ir,
                                            vec![
                                                GradientStop::new(0.0, Color::from_rgba8(126, 78, 42, (b * 0.72 * 255.0).round() as u8)),
                                                GradientStop::new(0.55, Color::from_rgba8(74, 43, 22, (b * 0.36 * 255.0).round() as u8)),
                                                GradientStop::new(1.0, Color::from_rgba8(20, 17, 16, 0)),
                                            ],
                                            SpreadMode::Pad,
                                            Transform::identity(),
                                        ) {
                                            iris_paint.shader = sh;
                                            pixmap.fill_path(&fp, &iris_paint, FillRule::Winding, xf, None);
                                        }
                                    }
                                }
                            }
                        }
                    }
                    // Crisp dual catchlights scaled cleanly at grazing profile angles & aperture height
                    if profile.furnish.is_some() {
                        let y_center = y_off + 0.5 * q * (j + u);
                        let eye_ry = (0.5 * q * (j - u)).max(0.0);
                        let gl_s = mix(0.76, 1.0, ss(0.32, 0.72, eye_f)) * (eye_ry / q).clamp(0.55, 1.0);
                        let gl = dec(-side * 1.15, y_center + (eye_ry * 0.28).min(1.25));
                        if gl.ok {
                            let mut gb = PathBuilder::new();
                            gb.push_circle(gl.u, gl.v, 1.45 * gl_s);
                            if let Some(gp) = gb.finish() {
                                pixmap.fill_path(&gp, &solid_paint([255, 255, 255], b * 0.98), FillRule::Winding, xf, None);
                            }
                        }
                        let g2 = dec(side * 1.1, y_center - (eye_ry * 0.26).min(1.1));
                        if g2.ok {
                            let mut g2b = PathBuilder::new();
                            g2b.push_circle(g2.u, g2.v, 0.52 * gl_s);
                            if let Some(g2p) = g2b.finish() {
                                pixmap.fill_path(&g2p, &solid_paint([255, 255, 255], b * 0.88), FillRule::Winding, xf, None);
                            }
                        }
                    }
                }
            }
            stroke_decal(pixmap, &pts, true, profile.eye_w * mix(1.0, 1.12, happy), h_min, col, b, xf);

            // ONE fine tapered sweeping jet-black eyelash line per eye (clearly visible in side profile too)
            if profile.furnish.is_some() {
                let face_z_raw = rig.head_z.y * SE + rig.head_z.z * CE;
                let prof = 1.0 - ss(0.15, 0.55, face_z_raw.abs());
                let lash_a = b * ss(0.10, 0.32, eye_f) * 0.96;
                if (lid_mode <= 0.5 || happy > 0.5) && lash_a > 0.02 {
                    let pa = dec(side * 1.5, 1.8);
                    if pa.ok {
                        // In side profile, sweep UP and BACK toward the temple (z: 13 -> 4) instead of toward the camera
                        let pc = project(rig.hp(side * 13.8, mix(5.2, 6.4, prof), mix(15.8, 9.2, prof)));
                        let pb = project(rig.hp(side * mix(22.4, 15.6, prof), mix(5.8, 9.8, prof), mix(16.6, 4.2, prof)));
                        let mut left_e = Vec::with_capacity(10);
                        let mut right_e = Vec::with_capacity(10);
                        for i in 0..=9usize {
                            let t = i as f32 / 9.0;
                            let k = 1.0 - t;
                            let qx = k * k * pa.u + 2.0 * k * t * pc.x + t * t * pb.x;
                            let qy = k * k * pa.v + 2.0 * k * t * pc.y + t * t * pb.y;
                            let tx = 2.0 * k * (pc.x - pa.u) + 2.0 * t * (pb.x - pc.x);
                            let ty = 2.0 * k * (pc.y - pa.v) + 2.0 * t * (pb.y - pc.y);
                            let tl = tx.hypot(ty).max(1e-3);
                            let (nx, ny) = (-ty / tl, tx / tl);
                            let hw = mix(0.68, 0.12, t * t);
                            left_e.push((qx + nx * hw, qy + ny * hw));
                            right_e.push((qx - nx * hw, qy - ny * hw));
                        }
                        let mut lb = PathBuilder::new();
                        lb.move_to(left_e[0].0, left_e[0].1);
                        for &(x, y) in &left_e[1..] {
                            lb.line_to(x, y);
                        }
                        for &(x, y) in right_e.iter().rev() {
                            lb.line_to(x, y);
                        }
                        lb.close();
                        if let Some(lp) = lb.finish() {
                            pixmap.fill_path(&lp, &solid_paint([18, 14, 13], lash_a), FillRule::Winding, xf, None);
                        }
                    }
                }
            }
        }

        // Exact 3D-projected ellipsoid button nose + profile-gated closed mouth + conditional tongue
        if profile.furnish.is_some() {
            let face_z = rig.head_z.y * SE + rig.head_z.z * CE;
            let proj_ell_path = |center: Vec3, rx: f32, ry: f32, rz: f32| -> Option<SkPath> {
                let c = project(center);
                let ax = (rig.head_x.x * rx, (rig.head_x.z * SE - rig.head_x.y * CE) * rx);
                let ay = (rig.head_y.x * ry, (rig.head_y.z * SE - rig.head_y.y * CE) * ry);
                let az = (rig.head_z.x * rz, (rig.head_z.z * SE - rig.head_z.y * CE) * rz);
                let cxx = ax.0 * ax.0 + ay.0 * ay.0 + az.0 * az.0;
                let cxy = ax.0 * ax.1 + ay.0 * ay.1 + az.0 * az.1;
                let cyy = ax.1 * ax.1 + ay.1 * ay.1 + az.1 * az.1;
                let mut pb = PathBuilder::new();
                for i in 0..24 {
                    let a = i as f32 / 24.0 * TAU;
                    let (st, ct) = a.sin_cos();
                    let gx = cxx * ct + cxy * st;
                    let gy = cxy * ct + cyy * st;
                    let denom = (gx * ct + gy * st).max(1e-6).sqrt();
                    let px = c.x + gx / denom;
                    let py = c.y + gy / denom;
                    if i == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
                }
                pb.close();
                pb.finish()
            };
            if face_z > -0.35 {
                let na = ss(-0.35, -0.05, face_z);
                if let Some(fp) = proj_ell_path(rig.hp(0.0, -1.4, 29.0), 4.1, 2.6, 2.5) {
                    pixmap.fill_path(&fp, &solid_paint([22, 19, 18], na), FillRule::Winding, xf, None);
                }
                if let Some(hp) = proj_ell_path(
                    rig.hp(-0.75 * face_z.clamp(-1.0, 1.0), -0.5, 29.6),
                    1.40,
                    0.82,
                    0.82,
                ) {
                    let hl_a = if line_art { na * 0.90 } else { na * 0.72 };
                    pixmap.fill_path(&hp, &solid_paint([255, 245, 235], hl_a), FillRule::Winding, xf, None);
                }
                // Gentle tiny downward-curving puppy mouth line (front/3-4 only to keep side profile beard clean)
                if pose.mouth_open <= 0.03 && face_z > 0.30 {
                    let ma = ss(0.30, 0.55, face_z);
                    let mp = project(rig.hp(0.0, -8.4, 27.6));
                    let ml = project(rig.hp(1.55, -8.75, 27.2));
                    let mr = project(rig.hp(-1.55, -8.75, 27.2));
                    let mut mb = PathBuilder::new();
                    mb.move_to(ml.x, ml.y);
                    mb.quad_to(mp.x, mp.y - 0.50, mr.x, mr.y);
                    if let Some(mp_p) = mb.finish() {
                        if line_art {
                            pixmap.stroke_path(&mp_p, &solid_paint([44, 46, 54], ma * 0.92), &round_stroke(1.0), xf, None);
                        } else {
                            pixmap.stroke_path(&mp_p, &solid_paint([62, 54, 52], ma * 0.78), &round_stroke(0.82), xf, None);
                        }
                    }
                }
            }
            let tongue = clamp01(pose.tongue);
            if tongue > 0.05 && pose.mouth_open <= 0.03 && face_z > -0.35 {
                let ta = ss(-0.35, 0.05, face_z);
                if tongue > 0.72 {
                    let mp = project(rig.hp(0.0, -8.6, 27.4));
                    let ml = project(rig.hp(4.0, -8.0, 26.8));
                    let mr = project(rig.hp(-4.0, -8.0, 26.8));
                    let mut gb = PathBuilder::new();
                    gb.move_to(ml.x, ml.y);
                    gb.quad_to(mp.x, mp.y + 2.2, mr.x, mr.y);
                    if let Some(gp) = gb.finish() {
                        pixmap.stroke_path(&gp, &solid_paint([68, 36, 42], ta * 0.9), &round_stroke(1.8), xf, None);
                    }
                }
                let tp = project(rig.hp(0.0, -10.0 - 1.5 * tongue, 27.2));
                let rx = if tongue > 0.72 { 3.2 } else { 2.9 };
                let ry = if tongue > 0.72 { 4.0 * tongue + 1.0 } else { 3.2 * tongue + 0.8 };
                let mut tb = PathBuilder::new();
                for i in 0..20 {
                    let a = i as f32 / 20.0 * TAU;
                    let px = tp.x + a.cos() * rx;
                    let py = tp.y + a.sin() * ry;
                    if i == 0 { tb.move_to(px, py); } else { tb.line_to(px, py); }
                }
                tb.close();
                if let Some(fp) = tb.finish() {
                    pixmap.fill_path(&fp, &solid_paint([238, 128, 146], ta), FillRule::Winding, xf, None);
                }
                let mut cb = PathBuilder::new();
                cb.move_to(tp.x, tp.y - ry * 0.55);
                cb.line_to(tp.x, tp.y + ry * 0.55);
                if let Some(cp) = cb.finish() {
                    pixmap.stroke_path(&cp, &solid_paint([198, 86, 106], ta * 0.85), &round_stroke(0.95), xf, None);
                }
            }
        }

        // Open mouth (meow / scream)
        let m_open = pose.mouth_open.clamp(0.0, 1.15);
        if m_open > 0.03 {
            let mouth_el = if profile.furnish.is_some() { -0.52 } else { -0.3 };
            let dec = self.decal(rig, profile, 0.0, mouth_el, 0.6);
            let x_a = ss(0.06, 0.24, dec(0.0, 0.0).f);
            if x_a > 0.0 {
                let bw = mix(2.8, 8.0, m_open.min(1.0).sqrt());
                let bh = 12.5 * m_open;
                let p_cnt = if hi { 36 } else { 22 };
                let q0 = 3.2f32;
                let mut draw_poly = |uv: &[(f32, f32)], col: [u8; 3]| {
                    let mut pb = PathBuilder::new();
                    let mut cnt = 0;
                    for &(bu, bv) in uv {
                        let dp = dec(bu, bv);
                        if dp.ok {
                            if cnt == 0 { pb.move_to(dp.u, dp.v); } else { pb.line_to(dp.u, dp.v); }
                            cnt += 1;
                        }
                    }
                    if cnt >= 3 {
                        pb.close();
                        if let Some(fp) = pb.finish() {
                            pixmap.fill_path(&fp, &solid_paint(col, x_a), FillRule::Winding, xf, None);
                        }
                    }
                };
                let outer: Vec<(f32, f32)> = (0..p_cnt)
                    .map(|i| {
                        let a = i as f32 / p_cnt as f32 * TAU;
                        let (sa, ca) = a.sin_cos();
                        (ca * bw * if sa < 0.0 { 1.0 - 0.1 * sa * sa } else { 1.0 }, q0 - 1.6 * m_open + sa * if sa > 0.0 { 2.2 * m_open } else { bh })
                    })
                    .collect();
                draw_poly(&outer, profile.mouth);
                let tongue: Vec<(f32, f32)> = (0..p_cnt)
                    .map(|i| {
                        let a = i as f32 / p_cnt as f32 * TAU;
                        let (sa, ca) = a.sin_cos();
                        (ca * bw * 0.62, q0 - 1.6 * m_open - bh * 0.72 + sa * bh * if sa > 0.0 { 0.26 } else { 0.2 })
                    })
                    .collect();
                draw_poly(&tongue, [242, 135, 140]);
                if m_open > 0.35 {
                    for side in [1.0f32, -1.0f32] {
                        draw_poly(
                            &[(side * bw * 0.74, q0 - 0.5 * m_open), (side * bw * 0.34, q0 + 0.3 * m_open), (side * bw * 0.52, q0 - 4.2 * m_open)],
                            [255, 255, 255],
                        );
                    }
                }
            }
            // Profile open barking mouth for Schnauzer (e.g. Meow/WOOF at -90°)
            if profile.furnish.is_some() && x_a < 0.40 {
                let face_z = rig.head_z.y * SE + rig.head_z.z * CE;
                if face_z > -0.45 {
                    let side_a = (1.0 - x_a) * ss(-0.45, -0.10, face_z);
                    let pm = project(rig.hp(0.0, -8.2, 26.8));
                    let rx = 3.2 * m_open.min(1.0);
                    let ry = 4.6 * m_open.min(1.0);
                    let mut mb = PathBuilder::new();
                    for i in 0..20 {
                        let a = i as f32 / 20.0 * TAU;
                        let px = pm.x + a.cos() * rx;
                        let py = pm.y + a.sin() * ry;
                        if i == 0 { mb.move_to(px, py); } else { mb.line_to(px, py); }
                    }
                    mb.close();
                    if let Some(mp) = mb.finish() {
                        pixmap.fill_path(&mp, &solid_paint(profile.mouth, side_a), FillRule::Winding, xf, None);
                    }
                    let mut tb = PathBuilder::new();
                    for i in 0..16 {
                        let a = i as f32 / 16.0 * TAU;
                        let px = pm.x + a.cos() * rx * 0.62;
                        let py = pm.y + ry * 0.38 + a.sin() * ry * 0.40;
                        if i == 0 { tb.move_to(px, py); } else { tb.line_to(px, py); }
                    }
                    tb.close();
                    if let Some(tp) = tb.finish() {
                        pixmap.fill_path(&tp, &solid_paint([242, 135, 140], side_a), FillRule::Winding, xf, None);
                    }
                    let mut fb = PathBuilder::new();
                    fb.move_to(pm.x - rx * 0.45, pm.y - ry * 0.78);
                    fb.line_to(pm.x + rx * 0.45, pm.y - ry * 0.78);
                    fb.line_to(pm.x, pm.y - ry * 0.20);
                    fb.close();
                    if let Some(fp) = fb.finish() {
                        pixmap.fill_path(&fp, &solid_paint([255, 255, 255], side_a), FillRule::Winding, xf, None);
                    }
                }
            }
        }

        // Forehead 8-spoke loading spinner
        let sp_a = clamp01(pose.spinner_alpha) * ss(-0.5, -0.15, rig.head_z.y * SE + rig.head_z.z * CE);
        if sp_a > 0.01 {
            let dec = self.decal(rig, profile, 0.0, profile.spin_el, 5.0);
            let sr = profile.spin_r;
            let b = (profile.spoke_l - profile.spoke_w) * 0.5;
            let rad = profile.spoke_w * 0.5;
            let ph = pose.spinner_phase.rem_euclid(1.0);
            for q in 0..8 {
                let (sp_q, cp_q) = (q as f32 / 8.0 * TAU).sin_cos();
                let u_pt = |ox: f32, oy: f32| dec(-sp_q * ox - cp_q * oy, cp_q * ox - sp_q * oy);
                let ctr = u_pt(sr, 0.0);
                let ua = if ctr.ok { ss(0.16, 0.42, ctr.f) } else { 0.0 };
                if ua < 0.02 {
                    continue;
                }
                let k = (ph - q as f32 / 8.0).rem_euclid(1.0);
                let n = ss(0.12, 0.98, k);
                let col = [
                    mix(profile.spin[0][0] as f32, profile.spin[1][0] as f32, n).round() as u8,
                    mix(profile.spin[0][1] as f32, profile.spin[1][1] as f32, n).round() as u8,
                    mix(profile.spin[0][2] as f32, profile.spin[1][2] as f32, n).round() as u8,
                ];
                let mut pb = PathBuilder::new();
                for o in 0..14 {
                    let oa = if o < 7 { 1.0 } else { -1.0 };
                    let ta = (o % 7) as f32 / 6.0 * PI - PI * 0.5 + if oa < 0.0 { PI } else { 0.0 };
                    let qa = u_pt(sr + oa * b + ta.cos() * rad, ta.sin() * rad);
                    if o == 0 { pb.move_to(qa.u, qa.v); } else { pb.line_to(qa.u, qa.v); }
                }
                pb.close();
                if let Some(p) = pb.finish() {
                    pixmap.fill_path(&p, &solid_paint(col, sp_a * ua), FillRule::Winding, xf, None);
                }
            }
        }
    }

    pub fn render_at(
        &mut self,
        pixmap: &mut Pixmap,
        pose: &PetPose,
        pet: PetId,
        cx: f32,
        cy: f32,
        scale: f32,
        debug_bones: bool,
    ) {
        self.render_at_with_toy(pixmap, pose, pet, cx, cy, scale, debug_bones, None);
    }

    pub fn render_at_with_toy(
        &mut self,
        pixmap: &mut Pixmap,
        pose: &PetPose,
        pet: PetId,
        cx: f32,
        cy: f32,
        scale: f32,
        debug_bones: bool,
        mut held_toy: Option<&mut crate::yarn::YarnBall>,
    ) {
        let profile = pet.profile();
        let hi = scale > 3.0;
        let stride = if hi { 1 } else { 2 };
        let xf = Transform::from_row(scale, 0.0, 0.0, scale, cx, cy);

        let mut rig = solve_rig(pose, &profile);
        self.build_ellipsoids(&mut rig, pose, &profile, false);

        // Shadow
        self.draw_shadow(pixmap, pose, xf, hi);
        // Back FX
        draw_fx(pixmap, &rig, pose, &profile, false, xf);

        if hi {
            self.build_ellipsoids(&mut rig, pose, &profile, true);
        }
        self.eval_supports(stride);
        self.compose_sdf(scale, stride, &rig, pose, &profile);

        // Suppress panting tongue & closed-mouth line while holding a toy in the mouth (Schnauzer only)
        let mut local_pose = *pose;
        if held_toy.is_some() && pet.is_dog() {
            local_pose.tongue = 0.0;
            local_pose.mouth_open = 0.0;
        }
        let pose = &local_pose;

        // Exact 3D mouth anchor for layered ball-in-mouth rendering (Schnauzer only)
        let mouth_anchor = if held_toy.is_some() && pet.is_dog() {
            let mp = project(rig.hp(0.0, -12.0, 30.8));
            let face_z = rig.head_z.y * SE + rig.head_z.z * CE;
            Some((cx + mp.x * scale, cy + mp.y * scale, face_z))
        } else {
            None
        };
        if let Some((bx, by, face_z)) = mouth_anchor {
            if face_z < -0.15 {
                if let Some(toy) = held_toy.as_deref_mut() {
                    toy.render_in_mouth(pixmap, bx, by);
                }
            }
        }

        let full_bb = [0, 0, self.gw - 1, self.gh - 1];
        // Pass 1: Unified white sticker outline
        let out_loops = self.marching_squares(99, profile.outline, 6, full_bb);
        if let Some(p) = Self::loops_to_path(&out_loops) {
            pixmap.fill_path(&p, &solid_paint(profile.sticker, 1.0), FillRule::Winding, xf, None);
        }

        let line_art = self.style == RenderStyle::LineArt;
        // Pass 2: Fur silhouette
        let fur_loops = self.marching_squares(99, 0.0, 1, full_bb);
        let fur_path = Self::loops_to_path(&fur_loops);
        if let Some(ref p) = fur_path {
            let base_fur = if line_art { [148, 153, 163] } else { profile.fur };
            pixmap.fill_path(p, &solid_paint(base_fur, 1.0), FillRule::Winding, xf, None);
        }

        // Pass 2b: Orange tabby stripes OR Schnauzer coat clipped to fur silhouette
        if let (Some(stripe), Some(ref p)) = (profile.stripe, &fur_path) {
            let need = (pixmap.width() * pixmap.height()) as usize;
            if self.mask_buf.len() != need {
                self.mask_buf.resize(need, 0);
            } else {
                self.mask_buf.fill(0);
            }
            if let Some(mut mask) = Mask::new(pixmap.width(), pixmap.height()) {
                mask.fill_path(p, FillRule::Winding, true, xf);
                self.draw_stripes(pixmap, &rig, pose, &profile, stripe, xf, hi, &mask);
            }
        } else if let (Some(furnish), Some(ref p)) = (profile.furnish, &fur_path) {
            if let Some(mut mask) = Mask::new(pixmap.width(), pixmap.height()) {
                mask.fill_path(p, FillRule::Winding, true, xf);
                self.draw_schnauzer_coat(pixmap, &rig, pose, &profile, furnish, scale, xf, &mask);
                if !line_art {
                    self.draw_lit_shading(pixmap, scale, xf, &mask);
                }
            }
        }

        // Pass 2c: Contour inside the white die-cut sticker (crisp ink in LineArt, soft graphite in Soft3d)
        if let (Some(_ink), Some(ref p)) = (profile.ink, &fur_path) {
            if line_art {
                pixmap.stroke_path(p, &solid_paint([44, 46, 54], 1.0), &round_stroke(1.9), xf, None);
            } else {
                pixmap.stroke_path(p, &solid_paint([52, 55, 62], 0.42), &round_stroke(0.85), xf, None);
            }
        }

        // Pass 2d: Front/side held ball layered between lower chin and upper mustache/nose
        if let Some((bx, by, face_z)) = mouth_anchor {
            if face_z >= -0.15 {
                if let Some(toy) = held_toy {
                    toy.render_in_mouth(pixmap, bx, by);
                }
                if let Some(furnish) = profile.furnish {
                    let hs = profile.head_scale;
                    let draw_clasp = |pixmap: &mut Pixmap, p3: Vec3, rx: f32, ry: f32, col: [u8; 3], a: f32| {
                        let q = project(p3);
                        let mut pb = PathBuilder::new();
                        for s in 0..20 {
                            let ang = s as f32 / 20.0 * TAU;
                            let px = q.x + ang.cos() * rx;
                            let py = q.y + ang.sin() * ry;
                            if s == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
                        }
                        pb.close();
                        if let Some(fp) = pb.finish() {
                            pixmap.fill_path(&fp, &solid_paint(col, a), FillRule::Winding, xf, None);
                        }
                    };
                    // Subtle upper-lip contact shadow + snowy upper mustache clasping top of ball cleanly below nose
                    let (lip_col, lip_a, clasp_col) = if line_art {
                        ([44, 46, 54], 0.72, [252, 250, 247])
                    } else {
                        ([56, 48, 46], 0.42, furnish)
                    };
                    draw_clasp(pixmap, rig.hp(0.0, -7.2, 29.2), 6.2 * hs, 2.0 * hs, lip_col, lip_a);
                    draw_clasp(pixmap, rig.hp(5.2, -5.6, 28.2), 5.8 * hs, 3.8 * hs, clasp_col, 0.99);
                    draw_clasp(pixmap, rig.hp(-5.2, -5.6, 28.2), 5.8 * hs, 3.8 * hs, clasp_col, 0.99);
                    draw_clasp(pixmap, rig.hp(0.0, -4.8, 28.8), 5.6 * hs, 3.4 * hs, clasp_col, 0.99);
                }
            }
        }

        // Pass 3: 3D skull-surface eyes, mouth, forehead spinner
        self.draw_face(pixmap, &rig, pose, &profile, scale, hi, xf);

        // Pass 4: Depth-aware internal rim highlights (skip opaque BellyUp/SpinFall beard-paw overlap artifacts cleanly)
        self.draw_rim(pixmap, scale, &rig, &profile, xf);

        // Pass 5: Front FX & optional debug bones
        draw_fx(pixmap, &rig, pose, &profile, true, xf);
        if debug_bones {
            draw_bones(pixmap, &rig, scale, xf);
        }
    }

    #[cfg(test)]
    pub fn render_frame(
        &mut self,
        pixmap: &mut Pixmap,
        pose: &PetPose,
        pet: PetId,
        origin_x: f32,
        origin_y: f32,
        scale: f32,
        debug_bones: bool,
    ) {
        self.render_frame_with_toy(pixmap, pose, pet, origin_x, origin_y, scale, debug_bones, None);
    }

    pub fn render_frame_with_toy(
        &mut self,
        pixmap: &mut Pixmap,
        pose: &PetPose,
        pet: PetId,
        origin_x: f32,
        origin_y: f32,
        scale: f32,
        debug_bones: bool,
        held_toy: Option<&mut crate::yarn::YarnBall>,
    ) {
        pixmap.fill(Color::TRANSPARENT);
        self.render_at_with_toy(pixmap, pose, pet, origin_x, origin_y, scale, debug_bones, held_toy);
    }
}

#[derive(Clone, Copy)]
struct DecalPt {
    u: f32,
    v: f32,
    f: f32,
    ok: bool,
}

fn solid_paint(rgb: [u8; 3], a: f32) -> Paint<'static> {
    let mut p = Paint::default();
    p.set_color(Color::from_rgba8(
        rgb[0],
        rgb[1],
        rgb[2],
        (clamp01(a) * 255.0).round() as u8,
    ));
    p.anti_alias = true;
    p
}

fn round_stroke(width: f32) -> Stroke {
    Stroke {
        width: width.max(0.5),
        line_cap: LineCap::Round,
        line_join: LineJoin::Round,
        ..Stroke::default()
    }
}

fn stroke_decal(pixmap: &mut Pixmap, pts: &[DecalPt], closed: bool, width: f32, min_w: f32, col: [u8; 3], alpha: f32, xf: Transform) {
    let mut f_sum = 0.0f32;
    let mut ok_cnt = 0usize;
    for p in pts {
        if p.ok {
            f_sum += p.f;
            ok_cnt += 1;
        }
    }
    if ok_cnt < 2 {
        return;
    }
    let lw = min_w.max(width * (0.45 + 0.55 * clamp01(f_sum / ok_cnt as f32 * 1.15)));
    let mut pb = PathBuilder::new();
    let n = pts.len();
    if closed && ok_cnt == n {
        pb.move_to(pts[0].u, pts[0].v);
        for p in &pts[1..] {
            pb.line_to(p.u, p.v);
        }
        pb.close();
    } else {
        let mut g = 0;
        if closed {
            while g < n && pts[g].ok {
                g += 1;
            }
        }
        let mut pen = false;
        for s in 0..n {
            let p = pts[(g + s) % n];
            if p.ok {
                if pen { pb.line_to(p.u, p.v); } else { pb.move_to(p.u, p.v); }
                pen = true;
            } else {
                pen = false;
            }
        }
    }
    if let Some(path) = pb.finish() {
        pixmap.stroke_path(&path, &solid_paint(col, alpha), &round_stroke(lw), xf, None);
    }
}

fn draw_sticker_shape(pixmap: &mut Pixmap, path: &SkPath, fill: Option<[u8; 3]>, stroke_col: Option<[u8; 3]>, sw: f32, alpha: f32, xf: Transform) {
    let ow = if stroke_col.is_some() { sw } else { 0.0 } + 2.6;
    pixmap.stroke_path(path, &solid_paint([246, 246, 243], alpha), &round_stroke(ow), xf, None);
    if let Some(f) = fill {
        pixmap.fill_path(path, &solid_paint(f, alpha), FillRule::Winding, xf, None);
    }
    if let Some(s) = stroke_col {
        pixmap.stroke_path(path, &solid_paint(s, alpha), &round_stroke(sw), xf, None);
    }
}

fn draw_fx(pixmap: &mut Pixmap, rig: &SolvedRig, pose: &PetPose, profile: &PetProfile, front: bool, xf: Transform) {
    let fx = pose.fx;
    if !(fx.zzz > 0.01 || fx.hearts > 0.01 || fx.stars > 0.01 || fx.impact_l > 0.01 || fx.impact_r > 0.01 || fx.purr > 0.01 || fx.meow > 0.01) {
        return;
    }
    let g = fx.phase.rem_euclid(1.0);
    let head2 = project(rig.head);

    // Stars (sorted back vs front)
    if fx.stars > 0.01 {
        let rad = 24.0 * (0.7 + 0.3 * fx.stars);
        let y_s = rig.head.y + 40.0;
        let mut stars = Vec::with_capacity(5);
        for m in 0..5 {
            let p = (m as f32 / 5.0 + g) * TAU;
            stars.push(Vec3::new(rig.head.x + p.cos() * rad, y_s + 1.5 * (p * 2.0).sin(), rig.head.z + p.sin() * rad));
        }
        stars.sort_by(|a, b| a.z.total_cmp(&b.z));
        let sa = clamp01(fx.stars * 1.5);
        for st in stars {
            let is_front = st.z >= rig.head.z;
            if is_front != front {
                continue;
            }
            let jp = project(st);
            let u = 4.1 * (0.85 + 0.15 * (st.z - rig.head.z) / rad) * mix(0.4, 1.0, fx.stars);
            let mut pb = PathBuilder::new();
            for d in 0..10 {
                let ang = -PI * 0.5 + d as f32 * PI / 5.0;
                let k = if d & 1 != 0 { u * 0.52 } else { u };
                let x = jp.x + ang.cos() * k;
                let y = jp.y + ang.sin() * k;
                if d == 0 { pb.move_to(x, y); } else { pb.line_to(x, y); }
            }
            pb.close();
            if let Some(p) = pb.finish() {
                draw_sticker_shape(pixmap, &p, Some([234, 183, 60]), None, 0.0, sa, xf);
            }
        }
    }

    // Floating Zzz
    if front && fx.zzz > 0.01 {
        for b in 0..3 {
            let ph = (g + b as f32 / 3.0).rem_euclid(1.0);
            let alpha = ss(0.0, 0.18, ph) * (1.0 - ss(0.72, 1.0, ph)) * fx.zzz;
            if alpha < 0.02 {
                continue;
            }
            let q = mix(2.4, 5.4, ph);
            let mx = head2.x + 17.0 + ph * 17.0 + (ph * 7.0).sin() * 2.2;
            let my = head2.y - 20.0 - ph * 30.0;
            let ang = -0.14 + 0.1 * (ph * 6.0).sin();
            let local_xf = xf.pre_translate(mx, my).pre_rotate(ang.to_degrees());
            let mut pb = PathBuilder::new();
            pb.move_to(-q * 0.8, -q);
            pb.line_to(q * 0.8, -q);
            pb.line_to(-q * 0.8, q);
            pb.line_to(q * 0.8, q);
            if let Some(p) = pb.finish() {
                draw_sticker_shape(pixmap, &p, None, Some([58, 58, 58]), mix(1.5, 2.2, ph), alpha, local_xf);
            }
        }
    }

    // Hearts
    if front && fx.hearts > 0.01 {
        for b in 0..3 {
            let ph = (g + b as f32 / 3.0).rem_euclid(1.0);
            let alpha = ss(0.0, 0.15, ph) * (1.0 - ss(0.7, 1.0, ph)) * fx.hearts;
            if alpha < 0.02 {
                continue;
            }
            let side = if b == 1 { -1.0 } else { 1.0 };
            let m = mix(2.6, 4.8, ss(0.0, 0.5, ph));
            let hx = head2.x + side * (22.0 + 9.0 * ph + 2.5 * (ph * 9.0 + b as f32).sin());
            let hy = head2.y - 14.0 - ph * 32.0;
            let rot = (0.16 * (ph * 8.0 + b as f32).sin()).to_degrees();
            let h_xf = xf.pre_translate(hx, hy).pre_rotate(rot).pre_scale(m, m);
            let mut pb = PathBuilder::new();
            pb.move_to(0.0, 1.0);
            pb.cubic_to(-1.5, -0.05, -1.15, -1.15, -0.5, -1.05);
            pb.cubic_to(-0.2, -1.0, 0.0, -0.75, 0.0, -0.5);
            pb.cubic_to(0.0, -0.75, 0.2, -1.0, 0.5, -1.05);
            pb.cubic_to(1.15, -1.15, 1.5, -0.05, 0.0, 1.0);
            pb.close();
            if let Some(p) = pb.finish() {
                let heart_col = if profile.furnish.is_some() { [236, 72, 92] } else { [234, 183, 60] };
                pixmap.stroke_path(&p, &solid_paint([246, 246, 243], alpha), &round_stroke(2.6 / m), h_xf, None);
                pixmap.fill_path(&p, &solid_paint(heart_col, alpha), FillRule::Winding, h_xf, None);
            }
        }
    }

    // MEOW! bubble
    if front && fx.meow > 0.01 {
        draw_meow_bubble(pixmap, rig, fx, profile, xf);
    }

    // Purr arcs (back layer)
    if !front && fx.purr > 0.01 {
        let b2 = project(v_lerp(rig.chest, rig.head, 0.15));
        let q0 = (rig.pelvis.x - 17.0).min(rig.chest.x - 18.0).min(head2.x - 24.0);
        let m0 = (rig.pelvis.x + 17.0).max(rig.chest.x + 18.0).max(head2.x + 24.0);
        for side in [-1.0f32, 1.0] {
            let cx = if side > 0.0 { m0 - 24.0 } else { q0 + 24.0 };
            for j in 0..3 {
                let u = (g * 2.0 + j as f32 / 3.0).rem_euclid(1.0);
                let rad = 29.0 + u * 11.0;
                let ua = ss(0.0, 0.25, u) * (1.0 - ss(0.55, 1.0, u)) * fx.purr;
                if ua < 0.02 {
                    continue;
                }
                let a0 = if side > 0.0 { -0.3 } else { PI - 0.3 };
                let a1 = if side > 0.0 { 0.3 } else { PI + 0.3 };
                let mut pb = PathBuilder::new();
                for s in 0..=10 {
                    let a = mix(a0, a1, s as f32 / 10.0);
                    let px = cx + a.cos() * rad;
                    let py = b2.y + a.sin() * rad;
                    if s == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
                }
                if let Some(p) = pb.finish() {
                    pixmap.stroke_path(&p, &solid_paint([141, 141, 141], ua), &round_stroke(1.5), xf, None);
                }
            }
        }
    }

    // Impact burst lines
    let wdir = rig.frame.dir(Vec3::new(0.0, 0.0, 1.0));
    let imp_front = wdir.z > 0.1;
    if imp_front == front {
        let both = fx.impact_l > 0.01 && fx.impact_r > 0.01;
        let items: Vec<(f32, Vec3)> = if both {
            vec![(fx.impact_l.max(fx.impact_r), v_lerp(rig.legs[0].foot, rig.legs[1].foot, 0.5))]
        } else {
            vec![(fx.impact_l, rig.legs[0].foot), (fx.impact_r, rig.legs[1].foot)]
        };
        let j_ang = wdir.x.atan2(wdir.z);
        for (b, foot) in items {
            if b < 0.01 {
                continue;
            }
            let ry = pose.root.y;
            let m_r = if both { 17.0 } else { 11.0 } + (1.0 - b) * 7.0;
            let p_l = (3.0 + 5.0 * b) * if both { 1.15 } else { 1.0 };
            let alpha = clamp01(b * 1.8);
            let mut pb = PathBuilder::new();
            for d in -2..=2 {
                let u = j_ang + d as f32 * 0.62;
                let k = if d & 1 != 0 { 0.6 } else { 1.0 };
                let (su, cu) = u.sin_cos();
                pb.move_to(foot.x + su * m_r, (foot.z + cu * m_r) * SE - ry * CE);
                pb.line_to(foot.x + su * (m_r + p_l * k), (foot.z + cu * (m_r + p_l * k)) * SE - ry * CE);
            }
            if let Some(p) = pb.finish() {
                pixmap.stroke_path(&p, &solid_paint([246, 246, 243], alpha), &round_stroke(4.4), xf, None);
                pixmap.stroke_path(&p, &solid_paint([43, 43, 43], alpha), &round_stroke(2.0), xf, None);
            }
        }
    }
}

fn hash_noise(e: f32) -> f32 {
    let r = (e * 127.1 + 3.7).sin() * 43758.5453;
    (r - r.floor()) * 2.0 - 1.0
}

fn draw_meow_bubble(pixmap: &mut Pixmap, rig: &SolvedRig, fx: crate::pose::FxPose, profile: &PetProfile, xf: Transform) {
    let loud = clamp01(fx.loud);
    let meow = clamp01(fx.meow);
    let alpha = ss(0.05, 0.4, meow);
    if alpha < 0.02 {
        return;
    }
    let word = if loud > 0.5 { format!("{}!", profile.word) } else { profile.word.to_string() };
    let gap = 3.1f32;
    let boil = fx.boil * 31.0;
    let s = mix(0.72, 1.0, loud) * mix(0.35, 1.0, meow);
    let glyph = |ch: char| -> (f32, &'static [&'static [(f32, f32)]]) {
        match ch {
            'M' => (10.6, &[&[(0.2, 10.3), (0.9, 0.1), (4.7, 6.6), (8.5, -0.3), (9.5, 10.0)]]),
            'E' => (6.6, &[&[(6.3, 0.2), (0.5, 0.0), (0.0, 9.8), (6.6, 10.1)], &[(-0.3, 5.1), (5.3, 4.6)]]),
            'O' => (9.4, &[&[(5.4, -0.2), (1.5, 0.9), (-0.1, 5.2), (1.8, 9.4), (5.2, 10.1), (8.8, 8.0), (9.3, 4.0), (7.3, 0.6), (4.0, 0.1)]]),
            'W' => (12.0, &[&[(0.0, -0.2), (2.8, 10.1), (6.0, 2.6), (8.9, 9.8), (12.1, -0.6)]]),
            'F' => (6.5, &[&[(6.2, 0.2), (0.4, 0.0), (0.0, 10.1)], &[(-0.2, 5.0), (5.0, 4.7)]]),
            _ => (1.2, &[&[(0.9, -0.9), (0.4, 6.3)], &[(0.1, 9.7), (0.4, 10.0)]]),
        }
    };
    let word_w = word.chars().map(|c| glyph(c).0 + gap).sum::<f32>() - gap;
    let rx = (word_w * 0.5 + 10.5) * s;
    let ry = 13.6 * s;
    let head2 = project(rig.head);
    let ma = (rig.head_z.x / profile.head_scale * 1.5).clamp(-1.0, 1.0);
    let cx = head2.x + ma * 24.0;
    let cy = head2.y - 53.5 - 4.0 * loud;

    let draw_blob = |pixmap: &mut Pixmap, dx: f32, dy: f32, kr: f32, nr: f32, phase: f32, wob: f32, lw: f32| {
        let mut pb = PathBuilder::new();
        let steps = if kr > 9.0 * s { 48 } else { 20 };
        for i in 0..steps {
            let v = -2.2 + i as f32 / steps as f32 * TAU;
            let (sv, cv) = v.sin_cos();
            let aa = 1.0 + wob * ((2.0 * v + phase).sin() * 0.5 + (3.0 * v + phase * 1.7).sin() * 0.35);
            let sa = if kr > 9.0 * s { 0.86 } else { 1.0 };
            let px = dx + cv.signum() * cv.abs().powf(sa) * kr * aa;
            let py = dy + sv.signum() * sv.abs().powf(sa) * nr * aa;
            if i == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
        }
        pb.close();
        if let Some(p) = pb.finish() {
            if kr < 9.0 * s {
                pixmap.stroke_path(&p, &solid_paint([255, 255, 255], alpha), &round_stroke(lw + 3.0 * s), xf, None);
            }
            pixmap.fill_path(&p, &solid_paint([255, 255, 255], alpha), FillRule::Winding, xf, None);
            pixmap.stroke_path(&p, &solid_paint([5, 5, 5], alpha), &round_stroke(lw), xf, None);
        }
    };

    let qx = head2.x + ma * 5.0;
    let mx = cx + ((qx - cx) * 0.55).clamp(-rx * 0.62, rx * 0.62);
    let p_y = ry * (1.0 - ((mx - cx) / rx).powi(2)).max(0.0).sqrt() + 1.2 * s;
    let j = (qx - mx).clamp(-8.0, 8.0) * s;
    draw_blob(pixmap, mx + j * 0.35, cy + p_y + 4.6 * s, 3.9 * s, 3.0 * s, 1.3 + boil, 0.1, 1.7 * s);
    draw_blob(pixmap, mx + j, cy + p_y + 11.2 * s, 2.2 * s, 1.8 * s, 4.1 + boil, 0.1, 1.4 * s);
    draw_blob(pixmap, cx, cy, rx, ry, 0.6 + boil * 0.4, 0.045, 3.0 * s);

    let tilts = [(-7.0f32, 0.7f32), (4.0, -0.8), (-3.0, 0.5), (6.0, -0.3), (9.0, -0.9)];
    let mut u = cx - word_w * 0.5 * s;
    for (ui, ch) in word.chars().enumerate() {
        let (gw, strokes) = glyph(ch);
        let (td, ty) = tilts[ui % tilts.len()];
        let (sa, ca) = ((td + 1.6 * hash_noise(ui as f32 + boil)) * DEG).sin_cos();
        for (si, st) in strokes.iter().enumerate() {
            let mut pb = PathBuilder::new();
            for (di, &(rx_g, ry_g)) in st.iter().enumerate() {
                let ba = ui as f32 * 40.0 + si as f32 * 9.0 + di as f32 + boil;
                let wx = (rx_g - gw * 0.5 + hash_noise(ba) * 0.32) * s;
                let wy = (ry_g - 5.0 + hash_noise(ba + 0.5) * 0.32) * s;
                let px = u + gw * 0.5 * s + wx * ca - wy * sa;
                let py = cy + ty * s + wx * sa + wy * ca;
                if di == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
            }
            if let Some(p) = pb.finish() {
                pixmap.stroke_path(
                    &p,
                    &solid_paint([5, 5, 5], alpha),
                    &round_stroke((2.45 + 0.35 * hash_noise(ui as f32 * 3.0 + si as f32)) * s),
                    xf,
                    None,
                );
            }
        }
        u += (gw + gap) * s;
    }
}

fn draw_bones(pixmap: &mut Pixmap, rig: &SolvedRig, scale: f32, xf: Transform) {
    let lw = (1.4 / scale.max(0.2)).max(1.1);
    let jr = (1.5 / scale.max(0.2)).max(1.15);
    let draw_chain = |pixmap: &mut Pixmap, pts: &[Vec3], col: [u8; 3]| {
        let mut pb = PathBuilder::new();
        for (i, pt) in pts.iter().enumerate() {
            let p = project(*pt);
            if i == 0 { pb.move_to(p.x, p.y); } else { pb.line_to(p.x, p.y); }
        }
        if let Some(path) = pb.finish() {
            pixmap.stroke_path(&path, &solid_paint(col, 1.0), &round_stroke(lw), xf, None);
        }
        for pt in pts {
            let p = project(*pt);
            let mut cb = PathBuilder::new();
            cb.push_circle(p.x, p.y, jr);
            if let Some(cp) = cb.finish() {
                pixmap.fill_path(&cp, &solid_paint([255, 255, 255], 1.0), FillRule::Winding, xf, None);
                pixmap.stroke_path(&cp, &solid_paint(col, 1.0), &round_stroke(lw * 0.5), xf, None);
            }
        }
    };
    draw_chain(pixmap, &[rig.chest, rig.legs[0].hip, rig.legs[0].knee, rig.legs[0].paw, rig.legs[0].toe], [51, 181, 229]);
    draw_chain(pixmap, &[rig.pelvis, rig.legs[2].hip, rig.legs[2].knee, rig.legs[2].paw, rig.legs[2].toe], [51, 181, 229]);
    draw_chain(pixmap, &[rig.chest, rig.legs[1].hip, rig.legs[1].knee, rig.legs[1].paw, rig.legs[1].toe], [255, 93, 115]);
    draw_chain(pixmap, &[rig.pelvis, rig.legs[3].hip, rig.legs[3].knee, rig.legs[3].paw, rig.legs[3].toe], [255, 93, 115]);
    let mut tchain = Vec::with_capacity(rig.tail.len() + 1);
    tchain.push(rig.pelvis);
    tchain.extend_from_slice(&rig.tail);
    draw_chain(pixmap, &tchain, [176, 124, 255]);
    draw_chain(pixmap, &[rig.head, rig.ear_l_base, rig.ear_l_tip], [95, 211, 141]);
    draw_chain(pixmap, &[rig.head, rig.ear_r_base, rig.ear_r_tip], [95, 211, 141]);
    draw_chain(pixmap, &[rig.pelvis, rig.spine, rig.chest, rig.neck, rig.head], [234, 183, 60]);
}

/// Export all 16 clips in a 4x4 sprite sheet matching `#sheet` for 1:1 visual QA.
pub fn render_sprite_sheet(pet: PetId, path: &Path) -> Result<(), String> {
    let cols = 4usize;
    let rows = 4usize;
    let cell_w = 240u32;
    let cell_h = 220u32;
    let mut pixmap = Pixmap::new(cell_w * cols as u32, cell_h * rows as u32)
        .ok_or_else(|| "failed to allocate sprite sheet pixmap".to_string())?;
    pixmap.fill(Color::from_rgba8(234, 234, 234, 255));

    let mut renderer = RigRenderer::new();
    let sample_t: [(ClipId, f32, f32); 16] = if pet.is_dog() {
        [
            (ClipId::Idle, 0.56, -45.0 * DEG),
            (ClipId::Walk, 0.25, -90.0 * DEG),
            (ClipId::Run, 0.25, -90.0 * DEG),
            (ClipId::Sit, 0.50, -30.0 * DEG),
            (ClipId::ScratchBeg, 0.35, -35.0 * DEG),
            (ClipId::Sploot, 0.25, -45.0 * DEG),
            (ClipId::Sleep, 0.2, -90.0 * DEG),
            (ClipId::BellyUp, 0.25, -70.0 * DEG),
            (ClipId::PawLeft, 0.40, -90.0 * DEG),
            (ClipId::PawRight, 0.40, -90.0 * DEG),
            (ClipId::PawBoth, 0.40, -45.0 * DEG),
            (ClipId::SpinFall, 0.65, -90.0 * DEG),
            (ClipId::Purr360, 0.25, -45.0 * DEG),
            (ClipId::Stretch, 0.25, -90.0 * DEG),
            (ClipId::Meow, 0.35, -45.0 * DEG),
            (ClipId::Pant, 0.25, -30.0 * DEG),
        ]
    } else {
        [
            (ClipId::Idle, 0.0, -90.0 * DEG),
            (ClipId::Walk, 0.25, -90.0 * DEG),
            (ClipId::Run, 0.25, -90.0 * DEG),
            (ClipId::Sit, 0.0, -90.0 * DEG),
            (ClipId::Loading, 0.2, -45.0 * DEG),
            (ClipId::LieDown, 0.55, -90.0 * DEG),
            (ClipId::Sleep, 0.2, -90.0 * DEG),
            (ClipId::Wake, 0.55, -90.0 * DEG),
            (ClipId::PawLeft, 0.40, -90.0 * DEG),
            (ClipId::PawRight, 0.40, -90.0 * DEG),
            (ClipId::PawBoth, 0.40, -45.0 * DEG),
            (ClipId::SpinFall, 0.65, -90.0 * DEG),
            (ClipId::Purr360, 0.25, -45.0 * DEG),
            (ClipId::Stretch, 0.15, -90.0 * DEG),
            (ClipId::Meow, 0.35, -45.0 * DEG),
            (ClipId::Roll, 0.35, -90.0 * DEG),
        ]
    };

    for (idx, (clip, phase, yaw)) in sample_t.iter().enumerate() {
        let col = (idx % cols) as f32;
        let row = (idx / cols) as f32;
        let cx = col * cell_w as f32 + cell_w as f32 * 0.5;
        let cy = row * cell_h as f32 + cell_h as f32 * 0.78;
        let mut pose = crate::pose::sample_clip_for(pet, *clip, *phase, *yaw);
        pose.root.yaw += *yaw;
        renderer.render_at(&mut pixmap, &pose, pet, cx, cy, 1.32, false);
    }

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    pixmap.save_png(path).map_err(|e| e.to_string())
}

/// Export the 4 extra Schnauzer idle actions in a crisp 2x2 showcase sheet for visual QA.
pub fn render_schnauzer_idle_sheet(path: &Path) -> Result<(), String> {
    let cols = 2usize;
    let rows = 2usize;
    let cell_w = 260u32;
    let cell_h = 240u32;
    let mut pixmap = Pixmap::new(cell_w * cols as u32, cell_h * rows as u32)
        .ok_or_else(|| "failed to allocate idle showcase pixmap".to_string())?;
    pixmap.fill(Color::from_rgba8(234, 234, 234, 255));

    let mut renderer = RigRenderer::new();
    let sample_t: [(ClipId, f32, f32); 4] = [
        (ClipId::EarScratch, 0.25, -35.0 * DEG),
        (ClipId::HeadTilt, 0.25, -25.0 * DEG),
        (ClipId::DogStretch, 0.50, -85.0 * DEG),
        (ClipId::PlayBow, 0.25, -55.0 * DEG),
    ];
    for (idx, (clip, phase, yaw)) in sample_t.iter().enumerate() {
        let col = (idx % cols) as f32;
        let row = (idx / cols) as f32;
        let cx = col * cell_w as f32 + cell_w as f32 * 0.5;
        let cy = row * cell_h as f32 + cell_h as f32 * 0.78;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, *yaw);
        pose.root.yaw += *yaw;
        renderer.render_at(&mut pixmap, &pose, PetId::Schnauzer, cx, cy, 1.48, false);
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    pixmap.save_png(path).map_err(|e| e.to_string())
}

/// Export 4 multi-angle QA sheets covering all Schnauzer clips across viewing angles.
pub fn render_schnauzer_qa_angles(dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let cols = 4usize;
    let rows = 4usize;
    let cell_w = 240u32;
    let cell_h = 220u32;
    let mut renderer = RigRenderer::new();

    let save_sheet = |r: &mut RigRenderer, name: &str, checker: bool, items: &[(ClipId, f32, f32); 16]| -> Result<(), String> {
        let mut pixmap = Pixmap::new(cell_w * cols as u32, cell_h * rows as u32)
            .ok_or_else(|| format!("failed to allocate {name} pixmap"))?;
        if checker {
            let w = pixmap.width() as usize;
            let h = pixmap.height() as usize;
            let tile = 12usize;
            for y in 0..h {
                for x in 0..w {
                    let light = ((x / tile) + (y / tile)) % 2 == 0;
                    let c = if light { 244u8 } else { 206u8 };
                    let idx = (y * w + x) * 4;
                    let d = pixmap.data_mut();
                    d[idx] = c;
                    d[idx + 1] = c;
                    d[idx + 2] = c;
                    d[idx + 3] = 255;
                }
            }
        } else {
            pixmap.fill(Color::from_rgba8(234, 234, 234, 255));
        }
        // Subtle cell dividers
        let grid_paint = solid_paint([185, 185, 192], 0.55);
        let grid_stroke = round_stroke(1.0);
        for c in 1..cols {
            let x = (c as u32 * cell_w) as f32;
            let mut pb = PathBuilder::new();
            pb.move_to(x, 0.0);
            pb.line_to(x, (rows as u32 * cell_h) as f32);
            if let Some(p) = pb.finish() {
                pixmap.stroke_path(&p, &grid_paint, &grid_stroke, Transform::identity(), None);
            }
        }
        for row in 1..rows {
            let y = (row as u32 * cell_h) as f32;
            let mut pb = PathBuilder::new();
            pb.move_to(0.0, y);
            pb.line_to((cols as u32 * cell_w) as f32, y);
            if let Some(p) = pb.finish() {
                pixmap.stroke_path(&p, &grid_paint, &grid_stroke, Transform::identity(), None);
            }
        }
        for (idx, (clip, phase, yaw_deg)) in items.iter().enumerate() {
            let col = (idx % cols) as f32;
            let row = (idx / cols) as f32;
            let cx = col * cell_w as f32 + cell_w as f32 * 0.5;
            let cy = row * cell_h as f32 + cell_h as f32 * 0.78;
            let yaw = yaw_deg * DEG;
            let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
            pose.root.yaw += yaw;
            r.render_at(&mut pixmap, &pose, PetId::Schnauzer, cx, cy, 1.32, false);
        }
        pixmap.save_png(dir.join(name)).map_err(|e| e.to_string())
    };

    save_sheet(&mut renderer, "qa_1_belly_spin.png", true, &[
        (ClipId::BellyUp, 0.25, 0.0), (ClipId::BellyUp, 0.25, -20.0), (ClipId::BellyUp, 0.25, 20.0), (ClipId::BellyUp, 0.25, -45.0),
        (ClipId::BellyUp, 0.25, 45.0), (ClipId::BellyUp, 0.25, -70.0), (ClipId::BellyUp, 0.25, -90.0), (ClipId::BellyUp, 0.25, 180.0),
        (ClipId::BellyUp, 0.00, 0.0), (ClipId::BellyUp, 0.25, 0.0), (ClipId::BellyUp, 0.50, 0.0), (ClipId::BellyUp, 0.75, 0.0),
        (ClipId::SpinFall, 0.65, 0.0), (ClipId::SpinFall, 0.65, -35.0), (ClipId::SpinFall, 0.65, 35.0), (ClipId::SpinFall, 0.65, -90.0),
    ])?;
    save_sheet(&mut renderer, "qa_2_chest_core.png", false, &[
        (ClipId::Idle, 0.56, 0.0), (ClipId::Idle, 0.56, -45.0), (ClipId::Idle, 0.56, 45.0), (ClipId::Idle, 0.56, -90.0),
        (ClipId::Sit, 0.50, 0.0), (ClipId::Sit, 0.50, -45.0), (ClipId::Sit, 0.50, 45.0), (ClipId::Sit, 0.50, -90.0),
        (ClipId::ScratchBeg, 0.35, 0.0), (ClipId::ScratchBeg, 0.35, -35.0), (ClipId::ScratchBeg, 0.35, -45.0), (ClipId::ScratchBeg, 0.35, 45.0),
        (ClipId::Walk, 0.25, -45.0), (ClipId::Walk, 0.25, 45.0), (ClipId::Run, 0.25, -45.0), (ClipId::Run, 0.25, -90.0),
    ])?;
    save_sheet(&mut renderer, "qa_3_downward_idle.png", false, &[
        (ClipId::DogStretch, 0.50, 0.0), (ClipId::DogStretch, 0.50, -45.0), (ClipId::DogStretch, 0.50, 45.0), (ClipId::DogStretch, 0.50, -85.0),
        (ClipId::PlayBow, 0.25, 0.0), (ClipId::PlayBow, 0.25, -45.0), (ClipId::PlayBow, 0.25, 45.0), (ClipId::PlayBow, 0.25, -85.0),
        (ClipId::Stretch, 0.25, -45.0), (ClipId::Stretch, 0.25, -90.0), (ClipId::HeadTilt, 0.25, 0.0), (ClipId::HeadTilt, 0.25, -45.0),
        (ClipId::EarScratch, 0.25, 0.0), (ClipId::EarScratch, 0.25, -45.0), (ClipId::PawLeft, 0.40, -45.0), (ClipId::PawBoth, 0.40, -45.0),
    ])?;
    save_sheet(&mut renderer, "qa_4_rest_expr.png", false, &[
        (ClipId::Meow, 0.35, 0.0), (ClipId::Meow, 0.35, -45.0), (ClipId::Meow, 0.35, 45.0), (ClipId::Meow, 0.35, -90.0),
        (ClipId::Pant, 0.25, 0.0), (ClipId::Pant, 0.25, -45.0), (ClipId::Pant, 0.25, 45.0), (ClipId::Pant, 0.25, -90.0),
        (ClipId::Purr360, 0.25, 0.0), (ClipId::Purr360, 0.25, -45.0), (ClipId::Purr360, 0.25, 45.0), (ClipId::Purr360, 0.25, -90.0),
        (ClipId::Sploot, 0.25, 0.0), (ClipId::Sploot, 0.25, -45.0), (ClipId::Sleep, 0.20, -45.0), (ClipId::Sleep, 0.20, -90.0),
    ])?;
    save_sheet(&mut renderer, "qa_5_icon_actions.png", false, &[
        (ClipId::IconLeap, 0.15, -60.0), (ClipId::IconLeap, 0.45, -60.0), (ClipId::IconLeap, 0.70, -60.0), (ClipId::IconLeap, 0.90, -60.0),
        (ClipId::IconLeap, 0.15, 60.0), (ClipId::IconLeap, 0.45, 60.0), (ClipId::IconLeap, 0.70, 60.0), (ClipId::IconLeap, 0.90, 60.0),
        (ClipId::IconPawStretch, 0.20, -75.0), (ClipId::IconPawStretch, 0.50, -75.0), (ClipId::IconPawStretch, 0.75, -75.0), (ClipId::IconPawStretch, 0.50, -45.0),
        (ClipId::IconPawStretch, 0.20, 75.0), (ClipId::IconPawStretch, 0.50, 75.0), (ClipId::IconPawStretch, 0.75, 75.0), (ClipId::IconPawStretch, 0.50, 45.0),
    ])?;

    // 4x2 high-magnification close-up sheet (scale=2.55, ~3x desktop zoom) for visual craft review
    let (cw3, ch3) = (320u32, 300u32);
    let mut cu_pm = Pixmap::new(cw3 * 4, ch3 * 2).ok_or_else(|| "failed to allocate qa_6_closeup_3x".to_string())?;
    cu_pm.fill(Color::from_rgba8(236, 238, 242, 255));
    let mut grid_pb = PathBuilder::new();
    for c in 1..4 {
        grid_pb.move_to(c as f32 * cw3 as f32, 0.0);
        grid_pb.line_to(c as f32 * cw3 as f32, (ch3 * 2) as f32);
    }
    grid_pb.move_to(0.0, ch3 as f32);
    grid_pb.line_to((cw3 * 4) as f32, ch3 as f32);
    if let Some(gp) = grid_pb.finish() {
        cu_pm.stroke_path(&gp, &solid_paint([212, 215, 222], 1.0), &round_stroke(1.0), Transform::identity(), None);
    }
    let closeup_items: &[(ClipId, f32, f32)] = &[
        (ClipId::Idle, 0.00, 0.0),
        (ClipId::Idle, 0.00, -45.0),
        (ClipId::Idle, 0.00, -85.0),
        (ClipId::Sit, 0.00, -35.0),
        (ClipId::DogStretch, 0.50, -45.0),
        (ClipId::BellyUp, 0.25, 0.0),
        (ClipId::IconPawStretch, 0.50, -45.0),
        (ClipId::Sleep, 0.20, -45.0),
    ];
    for (idx, (clip, phase, yaw_deg)) in closeup_items.iter().enumerate() {
        let col = (idx % 4) as f32;
        let row = (idx / 4) as f32;
        let cx = col * cw3 as f32 + cw3 as f32 * 0.5;
        let cy = row * ch3 as f32 + ch3 as f32 * 0.78;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        renderer.render_at(&mut cu_pm, &pose, PetId::Schnauzer, cx, cy, 2.55, false);
    }
    cu_pm.save_png(dir.join("qa_6_closeup_3x.png")).map_err(|e| e.to_string())?;

    // 4x1 close-up dynamic ear-flap bounce strip (rest -> run down -> run lifted -> leap peak lifted)
    let mut eb_pm = Pixmap::new(cw3 * 4, ch3).ok_or_else(|| "failed to allocate qa_7_ear_bounce".to_string())?;
    eb_pm.fill(Color::from_rgba8(236, 238, 242, 255));
    let mut eb_grid = PathBuilder::new();
    for c in 1..4 {
        eb_grid.move_to(c as f32 * cw3 as f32, 0.0);
        eb_grid.line_to(c as f32 * cw3 as f32, ch3 as f32);
    }
    if let Some(gp) = eb_grid.finish() {
        eb_pm.stroke_path(&gp, &solid_paint([212, 215, 222], 1.0), &round_stroke(1.0), Transform::identity(), None);
    }
    let ear_bounce_items: &[(ClipId, f32, f32)] = &[
        (ClipId::Idle, 0.00, 0.0),
        (ClipId::Run, 0.08, -25.0),
        (ClipId::Run, 0.58, -25.0),
        (ClipId::IconLeap, 0.50, -35.0),
    ];
    for (idx, (clip, phase, yaw_deg)) in ear_bounce_items.iter().enumerate() {
        let cx = idx as f32 * cw3 as f32 + cw3 as f32 * 0.5;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        let sc = if *clip == ClipId::IconLeap { 2.05 } else { 2.55 };
        let cy = ch3 as f32 * 0.78 + pose.root.y * sc * CE;
        renderer.render_at(&mut eb_pm, &pose, PetId::Schnauzer, cx, cy, sc, false);
    }
    eb_pm.save_png(dir.join("qa_7_ear_bounce.png")).map_err(|e| e.to_string())?;

    // 4x2 close-up sheet for gait leg occlusion (Row 0) & lying sleep/sploot pom-pom tail (Row 1)
    let mut gs_pm = Pixmap::new(cw3 * 4, ch3 * 2).ok_or_else(|| "failed to allocate qa_8_gait_sleep".to_string())?;
    gs_pm.fill(Color::from_rgba8(236, 238, 242, 255));
    let mut gs_grid = PathBuilder::new();
    for c in 1..4 {
        gs_grid.move_to(c as f32 * cw3 as f32, 0.0);
        gs_grid.line_to(c as f32 * cw3 as f32, (ch3 * 2) as f32);
    }
    gs_grid.move_to(0.0, ch3 as f32);
    gs_grid.line_to((cw3 * 4) as f32, ch3 as f32);
    if let Some(gp) = gs_grid.finish() {
        gs_pm.stroke_path(&gp, &solid_paint([212, 215, 222], 1.0), &round_stroke(1.0), Transform::identity(), None);
    }
    let gait_sleep_items: &[(ClipId, f32, f32)] = &[
        (ClipId::Run, 0.08, -45.0),
        (ClipId::Run, 0.58, -45.0),
        (ClipId::Run, 0.30, -90.0),
        (ClipId::Walk, 0.25, -75.0),
        (ClipId::Sleep, 0.20, 0.0),
        (ClipId::Sleep, 0.20, -45.0),
        (ClipId::Sleep, 0.20, -90.0),
        (ClipId::Sploot, 0.25, -45.0),
    ];
    for (idx, (clip, phase, yaw_deg)) in gait_sleep_items.iter().enumerate() {
        let col = (idx % 4) as f32;
        let row = (idx / 4) as f32;
        let cx = col * cw3 as f32 + cw3 as f32 * 0.5;
        let cy = row * ch3 as f32 + ch3 as f32 * 0.78;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        renderer.render_at(&mut gs_pm, &pose, PetId::Schnauzer, cx, cy, 2.40, false);
    }
    gs_pm.save_png(dir.join("qa_8_gait_sleep.png")).map_err(|e| e.to_string())?;

    // 4x3 close-up sheet verifying all 5 user-reported live desktop bugs
    let mut ub_pm = Pixmap::new(cw3 * 4, ch3 * 3).ok_or_else(|| "failed to allocate qa_9_user_bugs".to_string())?;
    ub_pm.fill(Color::from_rgba8(236, 238, 242, 255));
    let mut ub_grid = PathBuilder::new();
    for c in 1..4 {
        ub_grid.move_to(c as f32 * cw3 as f32, 0.0);
        ub_grid.line_to(c as f32 * cw3 as f32, (ch3 * 3) as f32);
    }
    for r in 1..3 {
        ub_grid.move_to(0.0, r as f32 * ch3 as f32);
        ub_grid.line_to((cw3 * 4) as f32, r as f32 * ch3 as f32);
    }
    if let Some(gp) = ub_grid.finish() {
        ub_pm.stroke_path(&gp, &solid_paint([212, 215, 222], 1.0), &round_stroke(1.0), Transform::identity(), None);
    }
    let user_bug_items: &[(ClipId, f32, f32)] = &[
        (ClipId::Walk, 0.00, -90.0),
        (ClipId::Walk, 0.25, -90.0),
        (ClipId::Walk, 0.50, -90.0),
        (ClipId::Walk, 0.75, -90.0),
        (ClipId::Walk, 0.20, 120.0),
        (ClipId::Walk, 0.55, 130.0),
        (ClipId::Run, 0.35, -125.0),
        (ClipId::Walk, 0.20, -135.0),
        (ClipId::Sit, 0.15, -45.0),
        (ClipId::Sit, 0.50, -45.0),
        (ClipId::Sit, 0.75, -55.0),
        (ClipId::Sploot, 0.25, -50.0),
    ];
    for (idx, (clip, phase, yaw_deg)) in user_bug_items.iter().enumerate() {
        let col = (idx % 4) as f32;
        let row = (idx / 4) as f32;
        let cx = col * cw3 as f32 + cw3 as f32 * 0.5;
        let cy = row * ch3 as f32 + ch3 as f32 * 0.78;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        renderer.render_at(&mut ub_pm, &pose, PetId::Schnauzer, cx, cy, 2.35, false);
    }
    ub_pm.save_png(dir.join("qa_9_user_bugs.png")).map_err(|e| e.to_string())?;

    // 2x2 left-vs-right profile symmetry check (+90° right vs -90° left)
    let mut lr_pm = Pixmap::new(cw3 * 2, ch3 * 2).ok_or_else(|| "failed to allocate qa_10_lr_symmetry".to_string())?;
    lr_pm.fill(Color::from_rgba8(236, 238, 242, 255));
    let mut lr_grid = PathBuilder::new();
    lr_grid.move_to(cw3 as f32, 0.0);
    lr_grid.line_to(cw3 as f32, (ch3 * 2) as f32);
    lr_grid.move_to(0.0, ch3 as f32);
    lr_grid.line_to((cw3 * 2) as f32, ch3 as f32);
    if let Some(gp) = lr_grid.finish() {
        lr_pm.stroke_path(&gp, &solid_paint([212, 215, 222], 1.0), &round_stroke(1.0), Transform::identity(), None);
    }
    let lr_items: &[(ClipId, f32, f32)] = &[
        (ClipId::Idle, 0.00, 90.0),
        (ClipId::Idle, 0.00, -90.0),
        (ClipId::Walk, 0.25, 90.0),
        (ClipId::Walk, 0.25, -90.0),
    ];
    for (idx, (clip, phase, yaw_deg)) in lr_items.iter().enumerate() {
        let col = (idx % 2) as f32;
        let row = (idx / 2) as f32;
        let cx = col * cw3 as f32 + cw3 as f32 * 0.5;
        let cy = row * ch3 as f32 + ch3 as f32 * 0.78;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        renderer.render_at(&mut lr_pm, &pose, PetId::Schnauzer, cx, cy, 2.55, false);
    }
    lr_pm.save_png(dir.join("qa_10_lr_symmetry.png")).map_err(|e| e.to_string())?;

    // 4x4 diagonal-downward walk leg depth & occlusion check (8 full phases of Walk -45°, plus +45°, -25°, ±35°)
    let mut dd_pm = Pixmap::new(cw3 * 4, ch3 * 4).ok_or_else(|| "failed to allocate qa_11_diag_down_walk".to_string())?;
    dd_pm.fill(Color::from_rgba8(236, 238, 242, 255));
    let mut dd_grid = PathBuilder::new();
    for c in 1..4 {
        dd_grid.move_to(c as f32 * cw3 as f32, 0.0);
        dd_grid.line_to(c as f32 * cw3 as f32, (ch3 * 4) as f32);
    }
    for r in 1..4 {
        dd_grid.move_to(0.0, r as f32 * ch3 as f32);
        dd_grid.line_to((cw3 * 4) as f32, r as f32 * ch3 as f32);
    }
    if let Some(gp) = dd_grid.finish() {
        dd_pm.stroke_path(&gp, &solid_paint([212, 215, 222], 1.0), &round_stroke(1.0), Transform::identity(), None);
    }
    let dd_items: &[(ClipId, f32, f32)] = &[
        (ClipId::Walk, 0.000, -45.0),
        (ClipId::Walk, 0.125, -45.0),
        (ClipId::Walk, 0.250, -45.0),
        (ClipId::Walk, 0.375, -45.0),
        (ClipId::Walk, 0.500, -45.0),
        (ClipId::Walk, 0.625, -45.0),
        (ClipId::Walk, 0.750, -45.0),
        (ClipId::Walk, 0.875, -45.0),
        (ClipId::Walk, 0.250, 45.0),
        (ClipId::Walk, 0.750, 45.0),
        (ClipId::Walk, 0.650, -25.0),
        (ClipId::Walk, 0.250, -25.0),
        (ClipId::Walk, 0.150, -35.0),
        (ClipId::Walk, 0.650, -35.0),
        (ClipId::Walk, 0.150, 35.0),
        (ClipId::Walk, 0.650, 35.0),
    ];
    for (idx, (clip, phase, yaw_deg)) in dd_items.iter().enumerate() {
        let col = (idx % 4) as f32;
        let row = (idx / 4) as f32;
        let cx = col * cw3 as f32 + cw3 as f32 * 0.5;
        let cy = row * ch3 as f32 + ch3 as f32 * 0.78;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        renderer.render_at(&mut dd_pm, &pose, PetId::Schnauzer, cx, cy, 2.35, false);
    }
    dd_pm.save_png(dir.join("qa_11_diag_down_walk.png")).map_err(|e| e.to_string())?;

    // 4x3 regression verification sheet covering all 6 user-reported scenarios
    let mut sx_pm = Pixmap::new(cw3 * 4, ch3 * 3).ok_or_else(|| "failed to allocate qa_12_six_fixes".to_string())?;
    sx_pm.fill(Color::from_rgba8(236, 238, 242, 255));
    let mut sx_grid = PathBuilder::new();
    for c in 1..4 {
        sx_grid.move_to(c as f32 * cw3 as f32, 0.0);
        sx_grid.line_to(c as f32 * cw3 as f32, (ch3 * 3) as f32);
    }
    for r in 1..3 {
        sx_grid.move_to(0.0, r as f32 * ch3 as f32);
        sx_grid.line_to((cw3 * 4) as f32, r as f32 * ch3 as f32);
    }
    if let Some(gp) = sx_grid.finish() {
        sx_pm.stroke_path(&gp, &solid_paint([212, 215, 222], 1.0), &round_stroke(1.0), Transform::identity(), None);
    }
    let sx_items: &[(ClipId, f32, f32)] = &[
        (ClipId::Sit, 0.25, -20.0),
        (ClipId::Sit, 0.25, -45.0),
        (ClipId::Sit, 0.25, -55.0),
        (ClipId::Sit, 0.25, 0.0),
        (ClipId::Sploot, 0.25, -50.0),
        (ClipId::Sploot, 0.75, -58.0),
        (ClipId::Sleep, 0.25, -45.0),
        (ClipId::Sleep, 0.25, -90.0),
        (ClipId::ScratchBeg, 0.26, -35.0),
        (ClipId::ScratchBeg, 0.35, 45.0),
        (ClipId::PlayBow, 0.25, -45.0),
        (ClipId::DogStretch, 0.50, -45.0),
    ];
    for (idx, (clip, phase, yaw_deg)) in sx_items.iter().enumerate() {
        let col = (idx % 4) as f32;
        let row = (idx / 4) as f32;
        let cx = col * cw3 as f32 + cw3 as f32 * 0.5;
        let cy = row * ch3 as f32 + ch3 as f32 * 0.78;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        renderer.render_at(&mut sx_pm, &pose, PetId::Schnauzer, cx, cy, 2.45, false);
    }
    sx_pm.save_png(dir.join("qa_12_six_fixes.png")).map_err(|e| e.to_string())?;

    // 4x4 diagonal-upward walk leg separation & away-view occlusion check (8 full phases of Walk -135°, plus +135°, -155°, ±120°)
    let mut du_pm = Pixmap::new(cw3 * 4, ch3 * 4).ok_or_else(|| "failed to allocate qa_13_diag_up_walk".to_string())?;
    du_pm.fill(Color::from_rgba8(236, 238, 242, 255));
    let mut du_grid = PathBuilder::new();
    for c in 1..4 {
        du_grid.move_to(c as f32 * cw3 as f32, 0.0);
        du_grid.line_to(c as f32 * cw3 as f32, (ch3 * 4) as f32);
    }
    for r in 1..4 {
        du_grid.move_to(0.0, r as f32 * ch3 as f32);
        du_grid.line_to((cw3 * 4) as f32, r as f32 * ch3 as f32);
    }
    if let Some(gp) = du_grid.finish() {
        du_pm.stroke_path(&gp, &solid_paint([212, 215, 222], 1.0), &round_stroke(1.0), Transform::identity(), None);
    }
    let du_items: &[(ClipId, f32, f32)] = &[
        (ClipId::Walk, 0.000, -135.0),
        (ClipId::Walk, 0.125, -135.0),
        (ClipId::Walk, 0.250, -135.0),
        (ClipId::Walk, 0.375, -135.0),
        (ClipId::Walk, 0.500, -135.0),
        (ClipId::Walk, 0.625, -135.0),
        (ClipId::Walk, 0.750, -135.0),
        (ClipId::Walk, 0.875, -135.0),
        (ClipId::Walk, 0.250, 135.0),
        (ClipId::Walk, 0.750, 135.0),
        (ClipId::Walk, 0.250, -155.0),
        (ClipId::Walk, 0.750, -155.0),
        (ClipId::Walk, 0.150, -120.0),
        (ClipId::Walk, 0.650, -120.0),
        (ClipId::Walk, 0.150, 120.0),
        (ClipId::Walk, 0.650, 120.0),
    ];
    for (idx, (clip, phase, yaw_deg)) in du_items.iter().enumerate() {
        let col = (idx % 4) as f32;
        let row = (idx / 4) as f32;
        let cx = col * cw3 as f32 + cw3 as f32 * 0.5;
        let cy = row * ch3 as f32 + ch3 as f32 * 0.78;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        renderer.render_at(&mut du_pm, &pose, PetId::Schnauzer, cx, cy, 2.35, false);
    }
    du_pm.save_png(dir.join("qa_13_diag_up_walk.png")).map_err(|e| e.to_string())?;

    // 4x2 Sit paw/leg slimming & back-facing Pant/Sit diagonal-seam check
    let mut sp_pm = Pixmap::new(cw3 * 4, ch3 * 2).ok_or_else(|| "failed to allocate qa_14_sit_pant_back".to_string())?;
    sp_pm.fill(Color::from_rgba8(236, 238, 242, 255));
    let mut sp_grid = PathBuilder::new();
    for c in 1..4 {
        sp_grid.move_to(c as f32 * cw3 as f32, 0.0);
        sp_grid.line_to(c as f32 * cw3 as f32, (ch3 * 2) as f32);
    }
    sp_grid.move_to(0.0, ch3 as f32);
    sp_grid.line_to((cw3 * 4) as f32, ch3 as f32);
    if let Some(gp) = sp_grid.finish() {
        sp_pm.stroke_path(&gp, &solid_paint([212, 215, 222], 1.0), &round_stroke(1.0), Transform::identity(), None);
    }
    let sp_items: &[(ClipId, f32, f32)] = &[
        (ClipId::Sit, 0.25, -20.0),
        (ClipId::Sit, 0.25, -35.0),
        (ClipId::Sit, 0.25, -60.0),
        (ClipId::Sit, 0.25, 45.0),
        (ClipId::Pant, 0.25, 180.0),
        (ClipId::Pant, 0.75, 180.0),
        (ClipId::Pant, 0.25, -165.0),
        (ClipId::Sit, 0.25, 180.0),
    ];
    for (idx, (clip, phase, yaw_deg)) in sp_items.iter().enumerate() {
        let col = (idx % 4) as f32;
        let row = (idx / 4) as f32;
        let cx = col * cw3 as f32 + cw3 as f32 * 0.5;
        let cy = row * ch3 as f32 + ch3 as f32 * 0.78;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        renderer.render_at(&mut sp_pm, &pose, PetId::Schnauzer, cx, cy, 2.45, false);
    }
    sp_pm.save_png(dir.join("qa_14_sit_pant_back.png")).map_err(|e| e.to_string())?;

    // 2x2 showcase of the Schnauzer holding her coral-orange holey ball cleanly in her mouth
    let mut mp_pm = Pixmap::new(520, 480).ok_or_else(|| "failed to allocate qa_mouth_ball".to_string())?;
    mp_pm.fill(Color::from_rgba8(234, 234, 234, 255));
    let mut toy = crate::yarn::YarnBall::new(0.0, 0.0, 1000.0, 800.0, 1.45);
    toy.set_kind(crate::yarn::ToyKind::HoleyBall);
    for (idx, (clip, phase, yaw_deg)) in [
        (ClipId::Idle, 0.0f32, 0.0f32),
        (ClipId::Run, 0.25, -45.0),
        (ClipId::Run, 0.25, -90.0),
        (ClipId::Run, 0.25, 135.0),
    ].iter().enumerate() {
        let cx = (idx % 2) as f32 * 260.0 + 130.0;
        let cy = (idx / 2) as f32 * 240.0 + 186.0;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, *clip, *phase, yaw);
        pose.root.yaw += yaw;
        renderer.render_at_with_toy(&mut mp_pm, &pose, PetId::Schnauzer, cx, cy, 1.45, false, Some(&mut toy));
    }
    mp_pm.save_png(dir.join("qa_mouth_ball.png")).map_err(|e| e.to_string())?;

    // 2x2 showcase of ClipId::MidAirCatch (rear-up lift front paws -> mid-air bite -> land)
    let mut mc_pm = Pixmap::new(520, 480).ok_or_else(|| "failed to allocate qa_midair_catch".to_string())?;
    mc_pm.fill(Color::from_rgba8(234, 234, 234, 255));
    for (idx, (phase, yaw_deg, has_ball)) in [
        (0.35f32, -45.0f32, false),
        (0.50, -45.0, true),
        (0.50, -90.0, true),
        (0.85, -45.0, true),
    ].iter().enumerate() {
        let cx = (idx % 2) as f32 * 260.0 + 130.0;
        let cy = (idx / 2) as f32 * 240.0 + 190.0;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::MidAirCatch, *phase, yaw);
        pose.root.yaw += yaw;
        if *has_ball {
            renderer.render_at_with_toy(&mut mc_pm, &pose, PetId::Schnauzer, cx, cy, 1.38, false, Some(&mut toy));
        } else {
            renderer.render_at(&mut mc_pm, &pose, PetId::Schnauzer, cx, cy, 1.38, false);
        }
    }
    mc_pm.save_png(dir.join("qa_midair_catch.png")).map_err(|e| e.to_string())?;

    // 3-angle strip of tired Sploot-Panting (all 4 legs stretched out, tongue out, no Zzz)
    let mut sp_pm = Pixmap::new(720, 220).ok_or_else(|| "failed to allocate qa_sploot_pant".to_string())?;
    sp_pm.fill(Color::from_rgba8(234, 234, 234, 255));
    for (idx, yaw_deg) in [-35.0f32, 0.0, 35.0].iter().enumerate() {
        let cx = idx as f32 * 240.0 + 120.0;
        let cy = 165.0;
        let yaw = yaw_deg * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Sploot, 0.25, yaw);
        pose.root.yaw += yaw;
        pose.fx.zzz = 0.0;
        pose.tongue = 0.96;
        pose.mouth_open = 0.0;
        pose.eyes.open = 0.72;
        pose.eyes.happy = 0.35;
        pose.chest.y += 1.4;
        pose.head.y += 1.2;
        pose.head.pitch = 2.0 * DEG;
        renderer.render_at(&mut sp_pm, &pose, PetId::Schnauzer, cx, cy, 1.38, false);
    }
    sp_pm.save_png(dir.join("qa_sploot_pant.png")).map_err(|e| e.to_string())?;
    Ok(())
}

/// Export a 48-frame 24fps 2x2 QA sequence covering BellyUp bobbing, Sit<->BellyUp roll transitions, and SpinFall.
pub fn render_schnauzer_video_frames(dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut renderer = RigRenderer::new();
    let w = 480u32;
    let h = 480u32;
    let cell = 240.0f32;
    let total = 48usize;
    for fi in 0..total {
        let u = fi as f32 / total as f32;
        let mut pixmap = Pixmap::new(w, h).ok_or_else(|| "failed to allocate video frame".to_string())?;
        pixmap.fill(Color::from_rgba8(234, 234, 234, 255));
        let div_paint = solid_paint([185, 185, 192], 0.6);
        let div_stroke = round_stroke(1.0);
        let mut pb = PathBuilder::new();
        pb.move_to(cell, 0.0); pb.line_to(cell, h as f32);
        pb.move_to(0.0, cell); pb.line_to(w as f32, cell);
        if let Some(p) = pb.finish() {
            pixmap.stroke_path(&p, &div_paint, &div_stroke, Transform::identity(), None);
        }

        // Top-left: BellyUp yaw=0° full cycle
        let p0 = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::BellyUp, u, 0.0);
        renderer.render_at(&mut pixmap, &p0, PetId::Schnauzer, cell * 0.5, cell * 0.78, 1.32, false);

        // Top-right: BellyUp yaw=-20° full cycle
        let yaw_tr = -20.0 * DEG;
        let mut p1 = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::BellyUp, u, yaw_tr);
        p1.root.yaw += yaw_tr;
        renderer.render_at(&mut pixmap, &p1, PetId::Schnauzer, cell * 1.5, cell * 0.78, 1.32, false);

        // Bottom-left: Sit -> BellyUp -> Sit smooth roll transition at yaw=-35°
        let yaw_bl = -35.0 * DEG;
        let sit_p = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Sit, u, yaw_bl);
        let bel_p = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::BellyUp, u, yaw_bl);
        let blend = if u < 0.35 {
            ss(0.0, 0.35, u)
        } else if u < 0.65 {
            1.0
        } else {
            1.0 - ss(0.65, 1.0, u)
        };
        let mut p2 = sit_p.lerp(&bel_p, blend);
        p2.root.yaw += yaw_bl;
        renderer.render_at(&mut pixmap, &p2, PetId::Schnauzer, cell * 0.5, cell * 1.78, 1.32, false);

        // Bottom-right: SpinFall rolled phase 0.52..0.88 at yaw=-35°
        let sf_ph = mix(0.52, 0.88, u);
        let mut p3 = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::SpinFall, sf_ph, yaw_bl);
        p3.root.yaw += yaw_bl;
        renderer.render_at(&mut pixmap, &p3, PetId::Schnauzer, cell * 1.5, cell * 1.78, 1.32, false);

        pixmap.save_png(dir.join(format!("frame_{fi:03}.png"))).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Render 90 raw frames (1280x680, 20 fps = 4.5s loop) of the 2x-scale 8-panel Schnauzer showcase.
pub fn render_schnauzer_promo_2x4(dir: &Path) -> Result<(), String> {
    use crate::pose::frac;
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    const W: u32 = 1280;
    const H: u32 = 680;
    const CW: u32 = 303;
    const CH: u32 = 294;
    const ML: i32 = 16;
    const MT: i32 = 64;
    const GAP: i32 = 12;
    const TOTAL: usize = 90;
    const FLOOR_Y: f32 = 228.0;

    let mut renderer = RigRenderer::new();
    let mut frame = Pixmap::new(W, H).ok_or_else(|| "failed to allocate promo frame".to_string())?;
    let mut card = Pixmap::new(CW, CH).ok_or_else(|| "failed to allocate promo card".to_string())?;
    let mut toy = crate::yarn::YarnBall::new(0.0, 0.0, 1200.0, 800.0, 1.15);
    toy.set_kind(crate::yarn::ToyKind::HoleyBall);

    let draw_dot = |pm: &mut Pixmap, x: f32, y: f32| {
        let mut pb = PathBuilder::new();
        for s in 0..20 {
            let a = s as f32 / 20.0 * TAU;
            let px = x + a.cos() * 6.0;
            let py = y + a.sin() * 6.0;
            if s == 0 { pb.move_to(px, py); } else { pb.line_to(px, py); }
        }
        pb.close();
        if let Some(p) = pb.finish() {
            pm.fill_path(&p, &solid_paint([255, 255, 255], 0.96), FillRule::Winding, Transform::identity(), None);
        }
        let mut pb2 = PathBuilder::new();
        for s in 0..20 {
            let a = s as f32 / 20.0 * TAU;
            let px = x + a.cos() * 4.2;
            let py = y + a.sin() * 4.2;
            if s == 0 { pb2.move_to(px, py); } else { pb2.line_to(px, py); }
        }
        pb2.close();
        if let Some(p) = pb2.finish() {
            pm.fill_path(&p, &solid_paint([58, 64, 78], 0.95), FillRule::Winding, Transform::identity(), None);
        }
    };

    let clear_card = |pm: &mut Pixmap| {
        pm.fill(Color::from_rgba8(246, 248, 252, 255));
        let mut fb = PathBuilder::new();
        fb.push_rect(tiny_skia::Rect::from_xywh(0.0, 186.0, CW as f32, (CH - 186) as f32).unwrap());
        if let Some(fp) = fb.finish() {
            pm.fill_path(&fp, &solid_paint([234, 238, 245], 1.0), FillRule::Winding, Transform::identity(), None);
        }
        let mut hb = PathBuilder::new();
        hb.move_to(0.0, 186.0);
        hb.line_to(CW as f32, 186.0);
        if let Some(hp) = hb.finish() {
            pm.stroke_path(&hp, &solid_paint([220, 226, 236], 1.0), &round_stroke(1.0), Transform::identity(), None);
        }
    };

    let blit_paint = PixmapPaint {
        opacity: 1.0,
        blend_mode: BlendMode::Source,
        quality: FilterQuality::Nearest,
    };

    for fi in 0..TOTAL {
        let u = fi as f32 / TOTAL as f32;
        let t_ang = u * TAU;
        frame.fill(Color::from_rgba8(242, 244, 248, 255));

        for ci in 0..8usize {
            clear_card(&mut card);
            match ci {
                // 1. 追鼠标 Follow (smooth figure-8 / horizontal walk chasing cursor dot, zero edge clipping)
                0 => {
                    let dot_x = 152.0 + t_ang.sin() * 82.0;
                    let dot_y = FLOOR_Y + 4.0 + (2.0 * t_ang).sin() * 14.0;
                    let dog_x = 152.0 + (t_ang - 0.55).sin() * 58.0;
                    let dog_y = FLOOR_Y + 4.0 + (2.0 * (t_ang - 0.55)).sin() * 10.0;
                    let vx = (t_ang - 0.55).cos() * 58.0;
                    let yaw = vx.atan2(18.0 + (2.0 * (t_ang - 0.55)).cos() * 20.0).clamp(-1.35, 1.35);
                    let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Walk, frac(u * 4.0), yaw);
                    pose.root.yaw += yaw;
                    renderer.render_at(&mut card, &pose, PetId::Schnauzer, dog_x, dog_y, 1.32, false);
                    draw_dot(&mut card, dot_x, dot_y);
                }
                // 2. 转圈 & 晕倒 Spin (Purr360 -> SpinFall)
                1 => {
                    let yaw = -24.0 * DEG;
                    let mut pose = if u < 0.46 {
                        let ph = u / 0.46;
                        crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Purr360, ph, yaw)
                    } else {
                        let ph = mix(0.28, 0.90, (u - 0.46) / 0.54);
                        crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::SpinFall, ph, yaw)
                    };
                    pose.root.yaw += yaw;
                    renderer.render_at(&mut card, &pose, PetId::Schnauzer, 152.0, FLOOR_Y + 4.0, 1.38, false);
                }
                // 3. 半空叼球 Mid-Air (ball arcs from left -> mid-air bite catch -> land holding)
                2 => {
                    let sc = 1.34;
                    let dog_x = 188.0;
                    let dog_y = FLOOR_Y + 12.0;
                    let yaw = -62.0 * DEG;
                    let catch_u = 0.42;
                    if u < catch_u {
                        let k = u / catch_u;
                        let ph = k * 0.44;
                        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::MidAirCatch, ph, yaw);
                        pose.root.yaw += yaw;
                        let rig = solve_rig(&pose, &PetId::Schnauzer.profile());
                        let mp = project(rig.hp(0.0, -12.0, 30.8));
                        let target_x = dog_x + mp.x * sc;
                        let target_y = dog_y + mp.y * sc;
                        let bx = mix(46.0, target_x, k);
                        let by_lin = mix(dog_y - 26.0, target_y, k);
                        let by = by_lin - (PI * k).sin() * 48.0;
                        let lift_y = ((dog_y - by) / CE).max(0.0);
                        toy.set_bounds(0.0, 0.0, 1200.0, 800.0, sc * 0.92, false);
                        toy.x = bx;
                        toy.z = 0.0;
                        toy.y = lift_y;
                        renderer.render_at(&mut card, &pose, PetId::Schnauzer, dog_x, dog_y, sc, false);
                        toy.render_into(&mut card, bx, dog_y);
                    } else {
                        let k = (u - catch_u) / (1.0 - catch_u);
                        let ph = mix(0.44, 0.98, k.min(1.0));
                        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::MidAirCatch, ph, yaw);
                        pose.root.yaw += yaw;
                        toy.set_bounds(0.0, 0.0, 1200.0, 800.0, sc * 0.92, false);
                        renderer.render_at_with_toy(&mut card, &pose, PetId::Schnauzer, dog_x, dog_y, sc, false, Some(&mut toy));
                    }
                }
                // 4. 抛球追回 Fetch (throw right -> run right -> catch & run back left -> drop at dot & wag)
                3 => {
                    let sc = 1.28;
                    let dot_x = 52.0;
                    let dot_y = FLOOR_Y + 8.0;
                    let ball_land_x = 248.0;
                    toy.set_bounds(0.0, 0.0, 1200.0, 800.0, sc * 0.92, false);
                    draw_dot(&mut card, dot_x, dot_y);
                    if u < 0.34 {
                        let k = u / 0.34;
                        let dog_x = mix(102.0, 212.0, k);
                        let yaw = 82.0 * DEG;
                        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Run, frac(k * 2.0), yaw);
                        pose.root.yaw += yaw;
                        let bx = mix(dot_x, ball_land_x, k.powf(0.55));
                        let bounce = (PI * k).sin() * 58.0 * (1.0 - 0.35 * k);
                        toy.x = bx;
                        toy.z = 0.0;
                        toy.y = (bounce / CE).max(0.0);
                        renderer.render_at(&mut card, &pose, PetId::Schnauzer, dog_x, FLOOR_Y + 6.0, sc, false);
                        toy.render_into(&mut card, bx, dot_y);
                    } else if u < 0.74 {
                        let k = (u - 0.34) / 0.40;
                        let dog_x = mix(212.0, 114.0, k);
                        let yaw = -82.0 * DEG;
                        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Run, frac(k * 2.2), yaw);
                        pose.root.yaw += yaw;
                        renderer.render_at_with_toy(&mut card, &pose, PetId::Schnauzer, dog_x, FLOOR_Y + 6.0, sc, false, Some(&mut toy));
                    } else {
                        let k = (u - 0.74) / 0.26;
                        let yaw = -48.0 * DEG;
                        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Idle, frac(k * 1.5), yaw);
                        pose.root.yaw += yaw;
                        pose.fx.hearts = ss(0.15, 0.45, k) * (1.0 - ss(0.75, 1.0, k));
                        pose.fx.phase = k;
                        toy.x = dot_x + 20.0;
                        toy.z = 0.0;
                        toy.y = ((1.0 - k) * 6.0 * (PI * k * 2.0).sin().abs()) / CE;
                        toy.render_into(&mut card, dot_x + 20.0, dot_y + 2.0);
                        renderer.render_at(&mut card, &pose, PetId::Schnauzer, 134.0, FLOOR_Y + 6.0, sc, false);
                    }
                }
                // 5. 摸肚肚 Belly Rub
                4 => {
                    let yaw = -25.0 * DEG;
                    let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::BellyUp, frac(u * 2.0), yaw);
                    pose.root.yaw += yaw;
                    pose.eyes.happy = 1.0;
                    pose.fx.hearts = 0.9;
                    pose.fx.purr = 0.85;
                    pose.fx.phase = frac(u * 2.0);
                    renderer.render_at(&mut card, &pose, PetId::Schnauzer, 152.0, FLOOR_Y + 14.0, 1.44, false);
                    let rub_x = 152.0 + (t_ang * 3.0).sin() * 20.0;
                    let rub_y = FLOOR_Y - 22.0 + (t_ang * 6.0).sin() * 5.0;
                    draw_dot(&mut card, rub_x, rub_y);
                }
                // 6. 邀请玩耍 Play-Bow
                5 => {
                    let yaw = -38.0 * DEG;
                    let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::PlayBow, frac(u * 2.0), yaw);
                    pose.root.yaw += yaw;
                    renderer.render_at(&mut card, &pose, PetId::Schnauzer, 160.0, FLOOR_Y + 10.0, 1.42, false);
                    draw_dot(&mut card, 56.0, FLOOR_Y + 10.0);
                }
                // 7. 下犬式 Stretch
                6 => {
                    let yaw = -42.0 * DEG;
                    let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::DogStretch, u, yaw);
                    pose.root.yaw += yaw;
                    renderer.render_at(&mut card, &pose, PetId::Schnauzer, 158.0, FLOOR_Y + 10.0, 1.42, false);
                }
                // 8. 睡觉 Sleep
                _ => {
                    let yaw = -42.0 * DEG;
                    let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Sleep, u, yaw);
                    pose.root.yaw += yaw;
                    renderer.render_at(&mut card, &pose, PetId::Schnauzer, 154.0, FLOOR_Y + 10.0, 1.48, false);
                }
            }

            let col = (ci % 4) as i32;
            let row = (ci / 4) as i32;
            let x0 = ML + col * (CW as i32 + GAP);
            let y0 = MT + row * (CH as i32 + GAP);
            frame.draw_pixmap(x0, y0, card.as_ref(), &blit_paint, Transform::identity(), None);
        }

        frame.save_png(dir.join(format!("frame_{fi:04}.png"))).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Export an 8-column x 2-row comparison sheet (Row 1 = Soft3d, Row 2 = LineArt).
pub fn render_style_comparison(out_path: &Path) -> Result<(), String> {
    if let Some(parent) = out_path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    let cw: u32 = 240;
    let ch: u32 = 240;
    let cols: u32 = 8;
    let rows: u32 = 2;
    let div_h: u32 = 4;
    let w = cw * cols;
    let h = ch * rows + div_h;
    let mut sheet = Pixmap::new(w, h).ok_or("failed to allocate style comparison pixmap")?;
    sheet.fill(Color::from_rgba8(0xF4, 0xF1, 0xEA, 0xFF));

    // Subtle divider bar between Row 1 (Soft3d) and Row 2 (LineArt)
    let mut div_pb = PathBuilder::new();
    div_pb.move_to(0.0, ch as f32);
    div_pb.line_to(w as f32, ch as f32);
    div_pb.line_to(w as f32, (ch + div_h) as f32);
    div_pb.line_to(0.0, (ch + div_h) as f32);
    div_pb.close();
    if let Some(dp) = div_pb.finish() {
        sheet.fill_path(&dp, &solid_paint([68, 70, 78], 0.35), FillRule::Winding, Transform::identity(), None);
    }

    let cases: &[(ClipId, f32, f32, bool)] = &[
        (ClipId::Idle, 0.0, -35.0 * DEG, false),
        (ClipId::Walk, 0.25, -90.0 * DEG, false),
        (ClipId::Walk, 0.20, -45.0 * DEG, false),
        (ClipId::Sit, 0.0, 0.0 * DEG, false),
        (ClipId::Sploot, 0.25, -35.0 * DEG, true),
        (ClipId::Sleep, 0.25, -55.0 * DEG, false),
        (ClipId::BellyUp, 0.25, -35.0 * DEG, false),
        (ClipId::Idle, 0.0, 145.0 * DEG, false),
    ];

    let scale = 2.2;
    let mut renderer = RigRenderer::new();
    let mut cell = Pixmap::new(cw, ch).ok_or("failed to allocate style comparison cell")?;
    let paint = PixmapPaint::default();

    for (ri, &style) in [RenderStyle::Soft3d, RenderStyle::LineArt].iter().enumerate() {
        renderer.set_style(style);
        let y0 = if ri == 0 { 0i32 } else { (ch + div_h) as i32 };
        for (ci, &(clip, phase, yaw, sploot_pant)) in cases.iter().enumerate() {
            cell.fill(Color::from_rgba8(0xF4, 0xF1, 0xEA, 0xFF));
            let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, clip, phase, yaw);
            pose.root.yaw += yaw;
            if sploot_pant {
                pose.tongue = 0.9;
                pose.mouth_open = 0.0;
                pose.eyes.open = 0.72;
                pose.eyes.happy = 0.35;
                pose.fx.zzz = 0.0;
            }
            let oy = match clip {
                ClipId::BellyUp => 176.0,
                ClipId::Sploot | ClipId::Sleep => 168.0,
                _ => 178.0,
            };
            renderer.render_at(&mut cell, &pose, PetId::Schnauzer, cw as f32 * 0.5, oy, scale, false);
            sheet.draw_pixmap((ci as u32 * cw) as i32, y0, cell.as_ref(), &paint, Transform::identity(), None);
        }
    }

    sheet.save_png(out_path).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn render_produces_sticker_fur_eye_and_rim_pixels() {
        let mut r = RigRenderer::new();
        let mut pm = Pixmap::new(320, 320).unwrap();
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Idle, 0.0, -45.0 * DEG);
        pose.root.yaw += -45.0 * DEG;
        r.render_frame(&mut pm, &pose, PetId::Schnauzer, 160.0, 224.0, 1.16, false);
        let (mut white, mut grey, mut dark) = (0usize, 0usize, 0usize);
        for px in pm.data().chunks_exact(4) {
            if px[3] > 200 {
                if px[0] > 235 && px[1] > 235 && px[2] > 230 {
                    white += 1;
                } else if px[0] < 50 && px[1] < 50 && px[2] < 55 {
                    dark += 1;
                } else if (60..=210).contains(&px[0]) && (60..=210).contains(&px[1]) && (65..=215).contains(&px[2]) {
                    grey += 1;
                }
            }
        }
        assert!(white > 300, "white={white}");
        assert!(grey > 800, "grey={grey}");
        assert!(dark > 50, "dark={dark}");
    }

    #[test]
    fn schnauzer_belly_up_paws_opaque_all_yaws() {
        let mut r = RigRenderer::new();
        let mut pm = Pixmap::new(320, 320).unwrap();
        let profile = PetId::Schnauzer.profile();
        let leg_names = ["FL", "FR", "BL", "BR"];
        let yaws = [0.0f32, -15.0, 15.0, -30.0, 30.0, -45.0, 45.0, -70.0, 70.0, -90.0, 90.0, 180.0];
        let mut failures = Vec::new();
        for (clip, phases) in [
            (ClipId::BellyUp, [0.0f32, 0.25, 0.5, 0.75].as_slice()),
            (ClipId::SpinFall, [0.35f32, 0.65].as_slice()),
        ] {
            for &yaw_deg in &yaws {
                for &phase in phases {
                    let yaw = yaw_deg * DEG;
                    let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, clip, phase, yaw);
                    pose.root.yaw += yaw;
                    let rig = solve_rig(&pose, &profile);
                    if clip == ClipId::BellyUp || (clip == ClipId::SpinFall && phase == 0.65) {
                        let snout = rig.hp(0.0, -4.0, 20.0);
                        for li in [0usize, 1usize] {
                            let paw = rig.legs[li].paw;
                            let d_head = v_len(v_sub(paw, rig.head));
                            let d_snout = v_len(v_sub(paw, snout));
                            if d_head < 22.0 || d_snout < 22.0 {
                                failures.push(format!(
                                    "{clip:?} yaw={yaw_deg} ph={phase} {} 3D CLIP d_head={d_head:.1} d_snout={d_snout:.1}",
                                    leg_names[li]
                                ));
                            }
                        }
                    }
                    r.render_frame(&mut pm, &pose, PetId::Schnauzer, 160.0, 224.0, 1.16, false);
                    let w = pm.width() as i32;
                    let h = pm.height() as i32;
                    let data = pm.data();
                    for (li, lg) in rig.legs.iter().enumerate() {
                        for (pt_name, pt3) in [("paw", lg.paw), ("foot", lg.foot), ("knee", lg.knee)] {
                            let p = project(pt3);
                            let px = (160.0 + p.x * 1.16).round() as i32;
                            let py = (224.0 + p.y * 1.16).round() as i32;
                            if px < 0 || px >= w || py < 0 || py >= h {
                                failures.push(format!("{clip:?} yaw={yaw_deg} ph={phase} {} {pt_name} OOB ({px},{py})", leg_names[li]));
                                continue;
                            }
                            let idx = (py as usize * w as usize + px as usize) * 4;
                            let (rr, gg, bb, aa) = (data[idx], data[idx + 1], data[idx + 2], data[idx + 3]);
                            let mut min_a = 255u8;
                            for dy in -1..=1 {
                                for dx in -1..=1 {
                                    let nx = (px + dx).clamp(0, w - 1) as usize;
                                    let ny = (py + dy).clamp(0, h - 1) as usize;
                                    min_a = min_a.min(data[(ny * w as usize + nx) * 4 + 3]);
                                }
                            }
                            if aa < 240 || min_a < 240 {
                                failures.push(format!(
                                    "{clip:?} yaw={yaw_deg} ph={phase} {} {pt_name} ({px},{py}) rgba=({rr},{gg},{bb},{aa}) min_a={min_a}",
                                    leg_names[li]
                                ));
                            } else if clip == ClipId::BellyUp && (yaw_deg == 0.0 || yaw_deg == -45.0) && phase == 0.25 && pt_name == "paw" {
                                println!("DIAG {clip:?} yaw={yaw_deg} ph={phase} {} {pt_name} ({px},{py}) rgba=({rr},{gg},{bb},{aa})", leg_names[li]);
                            }
                        }
                    }
                }
            }
        }
        if !failures.is_empty() {
            println!("FAILURES ({}):", failures.len());
            for f in &failures {
                println!("  {f}");
            }
        }
        assert!(failures.is_empty(), "{} paw transparency/OOB failures", failures.len());
    }

    #[test]
    fn schnauzer_belly_up_zero_grey_flicker_all_frames() {
        let mut r = RigRenderer::new();
        let mut pm = Pixmap::new(320, 320).unwrap();
        let profile = PetId::Schnauzer.profile();
        let leg_names = ["FL", "FR", "BL", "BR"];
        let mut failures = Vec::new();
        let count_mid_grey = |data: &[u8]| -> usize {
            data.chunks_exact(4)
                .filter(|px| px[3] > 200 && (80..=120).contains(&px[0]) && (80..=120).contains(&px[1]) && (80..=126).contains(&px[2]))
                .count()
        };

        // 1) 40 consecutive phases of BellyUp across all key viewing angles
        let yaws = [0.0f32, -20.0, 20.0, -45.0, 45.0, -70.0, -90.0, 180.0];
        for &yaw_deg in &yaws {
            let yaw = yaw_deg * DEG;
            let mut prev_grey: Option<usize> = None;
            for i in 0..40 {
                let phase = i as f32 / 40.0;
                let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::BellyUp, phase, yaw);
                pose.root.yaw += yaw;
                let rig = solve_rig(&pose, &profile);
                r.render_frame(&mut pm, &pose, PetId::Schnauzer, 160.0, 224.0, 1.16, false);
                let data = pm.data();
                if yaw_deg != 180.0 {
                    for (li, lg) in rig.legs.iter().enumerate() {
                        let p = project(lg.foot);
                        let px = (160.0 + p.x * 1.16).round() as i32;
                        let py = (224.0 + p.y * 1.16).round() as i32;
                        if px < 0 || px >= 320 || py < 0 || py >= 320 {
                            failures.push(format!("BellyUp yaw={yaw_deg} ph={phase:.3} {} foot OOB", leg_names[li]));
                            continue;
                        }
                        let idx = (py as usize * 320 + px as usize) * 4;
                        let (rr, gg, bb, aa) = (data[idx], data[idx + 1], data[idx + 2], data[idx + 3]);
                        // Raw unpainted base fur #60636A (96,99,106) or dark-block flash fails immediately;
                        // grey anti-aliased edge/halo between 118..174 can occur when a closer leg's border crosses a far foot center.
                        if aa < 240 || (rr < 118 && gg < 118 && bb < 122) {
                            failures.push(format!(
                                "BellyUp yaw={yaw_deg} ph={phase:.3} {} foot ({px},{py}) rgba=({rr},{gg},{bb},{aa})",
                                leg_names[li]
                            ));
                        }
                    }
                }
                let grey = count_mid_grey(data);
                if let Some(pg) = prev_grey {
                    let denom = pg.max(1) as f32;
                    if (grey as f32 - pg as f32).abs() / denom > 0.12 && (grey as i32 - pg as i32).abs() > 120 {
                        failures.push(format!(
                            "BellyUp yaw={yaw_deg} ph={phase:.3} grey spike {pg} -> {grey}"
                        ));
                    }
                }
                prev_grey = Some(grey);
            }
        }

        // 2) 20 smooth Sit <-> BellyUp roll transition frames
        for &yaw_deg in &[0.0f32, -45.0] {
            let yaw = yaw_deg * DEG;
            let sit_p = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Sit, 0.25, yaw);
            let bel_p = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::BellyUp, 0.25, yaw);
            let mut prev_grey: Option<usize> = None;
            for i in 0..20 {
                let u = i as f32 / 19.0;
                let mut pose = sit_p.lerp(&bel_p, u);
                pose.root.yaw += yaw;
                r.render_frame(&mut pm, &pose, PetId::Schnauzer, 160.0, 224.0, 1.16, false);
                let grey = count_mid_grey(pm.data());
                if let Some(pg) = prev_grey {
                    let denom = pg.max(1) as f32;
                    if (grey as f32 - pg as f32).abs() / denom > 0.30 && (grey as i32 - pg as i32).abs() > 260 {
                        failures.push(format!("Sit->BellyUp yaw={yaw_deg} u={u:.2} grey spike {pg} -> {grey}"));
                    }
                }
                prev_grey = Some(grey);
            }
        }

        // 3) 30 consecutive SpinFall rolled frames (0.50..0.90)
        for &yaw_deg in &[0.0f32, -35.0, 35.0, -90.0] {
            let yaw = yaw_deg * DEG;
            for i in 0..30 {
                let phase = mix(0.50, 0.90, i as f32 / 29.0);
                let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::SpinFall, phase, yaw);
                pose.root.yaw += yaw;
                let rig = solve_rig(&pose, &profile);
                r.render_frame(&mut pm, &pose, PetId::Schnauzer, 160.0, 224.0, 1.16, false);
                let data = pm.data();
                for (li, lg) in rig.legs.iter().enumerate() {
                    let p = project(lg.foot);
                    let px = (160.0 + p.x * 1.16).round() as i32;
                    let py = (224.0 + p.y * 1.16).round() as i32;
                    if px >= 0 && px < 320 && py >= 0 && py < 320 {
                        let idx = (py as usize * 320 + px as usize) * 4;
                        let aa = data[idx + 3];
                        if aa < 240 {
                            failures.push(format!("SpinFall yaw={yaw_deg} ph={phase:.2} {} alpha={aa}", leg_names[li]));
                        }
                    }
                }
            }
        }

        if !failures.is_empty() {
            println!("FLICKER FAILURES ({}):", failures.len());
            for f in failures.iter().take(24) {
                println!("  {f}");
            }
        }
        assert!(failures.is_empty(), "{} flicker failures", failures.len());
    }

    #[test]
    fn schnauzer_left_right_profile_silhouette_is_mirror_symmetric() {
        let mut r = RigRenderer::new();
        let make_pose = |yaw_deg: f32| {
            let mut p = PetPose::rest();
            p.pelvis.y = 28.0;
            p.pelvis.z = -16.5;
            p.chest.y = 29.5;
            p.chest.z = 14.0;
            p.head.y = 53.0;
            p.head.z = 23.0;
            p.head.yaw = 0.0;
            p.head.roll = 0.0;
            p.head.pitch = 3.0 * DEG;
            p.tail.lift = 50.0 * DEG;
            p.tail.curl_up = 55.0 * DEG;
            p.tail.side = 0.0;
            p.tail.curl_side = 0.0;
            p.root.yaw = yaw_deg * DEG;
            p
        };
        let mut pm_r = Pixmap::new(240, 240).unwrap();
        let mut pm_l = Pixmap::new(240, 240).unwrap();
        r.render_frame(&mut pm_r, &make_pose(90.0), PetId::Schnauzer, 120.0, 170.0, 2.0, false);
        r.render_frame(&mut pm_l, &make_pose(-90.0), PetId::Schnauzer, 120.0, 170.0, 2.0, false);
        let dr = pm_r.data();
        let dl = pm_l.data();
        let mut mismatch = 0usize;
        let mut union = 0usize;
        for y in 0..130usize {
            for x in 0..240usize {
                let ar = dr[(y * 240 + x) * 4 + 3] > 128;
                let al = dl[(y * 240 + (239 - x)) * 4 + 3] > 128;
                if ar || al {
                    union += 1;
                    if ar != al {
                        mismatch += 1;
                    }
                }
            }
        }
        let ratio = mismatch as f32 / union.max(1) as f32;
        assert!(
            union > 1000 && ratio < 0.01,
            "left/right profile head silhouette mismatch too high: {mismatch}/{union} ({:.2}%)",
            ratio * 100.0
        );
    }

    #[test]
    fn schnauzer_scratch_beg_has_zero_ground_impact_and_no_dark_belly_blob() {
        for i in 0..40 {
            let phase = i as f32 / 40.0;
            let pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::ScratchBeg, phase, -35.0 * DEG);
            assert_eq!(pose.fx.impact_l, 0.0, "ScratchBeg phase {phase:.3} emitted ground impact_l={}", pose.fx.impact_l);
            assert_eq!(pose.fx.impact_r, 0.0, "ScratchBeg phase {phase:.3} emitted ground impact_r={}", pose.fx.impact_r);
        }
        // Verify no raw dark black blob directly below belly across key viewing angles
        let mut r = RigRenderer::new();
        let mut pm = Pixmap::new(260, 260).unwrap();
        for &yaw_deg in &[0.0f32, -35.0, 45.0] {
            let yaw = yaw_deg * DEG;
            for &phase in &[0.26f32, 0.35, 0.52] {
                let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::ScratchBeg, phase, yaw);
                pose.root.yaw += yaw;
                r.render_frame(&mut pm, &pose, PetId::Schnauzer, 130.0, 196.0, 2.0, false);
                let data = pm.data();
                let very_dark = (140..220usize)
                    .flat_map(|y| (90..170usize).map(move |x| (x, y)))
                    .filter(|&(x, y)| {
                        let o = (y * 260 + x) * 4;
                        data[o + 3] > 230 && data[o] < 55 && data[o + 1] < 55 && data[o + 2] < 58
                    })
                    .count();
                assert!(
                    very_dark < 60,
                    "ScratchBeg yaw={yaw_deg} ph={phase:.2} has {very_dark} very-dark pixels under belly"
                );
            }
        }
    }

    #[test]
    fn schnauzer_diagonal_walk_is_mirror_symmetric() {
        let mut r = RigRenderer::new();
        let mut pm_l = Pixmap::new(260, 260).unwrap();
        let mut pm_r = Pixmap::new(260, 260).unwrap();
        let mut p_l = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Walk, 0.25, -45.0 * DEG);
        p_l.root.yaw += -45.0 * DEG;
        let mut p_r = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Walk, 0.25, 45.0 * DEG);
        p_r.root.yaw += 45.0 * DEG;
        // Walk cycle alternates left/right legs; align opposite half-cycle phase (0.25 vs 0.75) for true bilateral symmetry
        let mut p_r_mirror = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Walk, 0.75, 45.0 * DEG);
        p_r_mirror.root.yaw += 45.0 * DEG;
        p_r_mirror.head.yaw = -p_l.head.yaw;
        p_r_mirror.head.roll = -p_l.head.roll;
        p_r_mirror.tail.side = -p_l.tail.side;
        p_r_mirror.tail.curl_side = -p_l.tail.curl_side;
        p_r_mirror.pelvis.x = -p_l.pelvis.x;
        let _ = p_r;
        r.render_frame(&mut pm_l, &p_l, PetId::Schnauzer, 130.0, 196.0, 2.0, false);
        r.render_frame(&mut pm_r, &p_r_mirror, PetId::Schnauzer, 130.0, 196.0, 2.0, false);
        let dl = pm_l.data();
        let dr = pm_r.data();
        let mut mismatch = 0usize;
        let mut union = 0usize;
        let mut lum_diff_sum = 0.0f64;
        let mut overlap = 0usize;
        for y in 95..225usize {
            for x in 0..260usize {
                let ol = (y * 260 + x) * 4;
                let or_ = (y * 260 + (259 - x)) * 4;
                let al = dl[ol + 3] > 180;
                let ar = dr[or_ + 3] > 180;
                if al || ar {
                    union += 1;
                    if al != ar {
                        mismatch += 1;
                    } else {
                        let ll = 0.299 * dl[ol] as f64 + 0.587 * dl[ol + 1] as f64 + 0.114 * dl[ol + 2] as f64;
                        let lr = 0.299 * dr[or_] as f64 + 0.587 * dr[or_ + 1] as f64 + 0.114 * dr[or_ + 2] as f64;
                        lum_diff_sum += (ll - lr).abs();
                        overlap += 1;
                    }
                }
            }
        }
        let ratio = mismatch as f32 / union.max(1) as f32;
        let mean_lum_diff = lum_diff_sum / overlap.max(1) as f64;
        assert!(
            union > 1500 && ratio < 0.08,
            "diagonal walk silhouette mismatch too high: {mismatch}/{union} ({:.2}%)",
            ratio * 100.0
        );
        assert!(
            mean_lum_diff < 18.0,
            "diagonal walk coat brightness asymmetry too high: mean_lum_diff={mean_lum_diff:.2}"
        );
    }

    #[test]
    fn schnauzer_pant_back_has_no_diagonal_seam_and_sit_paws_are_clean() {
        let mut r = RigRenderer::new();
        let mut pm = Pixmap::new(260, 260).unwrap();
        for &phase in &[0.25f32, 0.75f32] {
            let yaw = 180.0 * DEG;
            let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Pant, phase, yaw);
            pose.root.yaw += yaw;
            pose.head.yaw = 0.0;
            pose.tail.side = 0.0;
            r.render_frame(&mut pm, &pose, PetId::Schnauzer, 130.0, 200.0, 2.2, false);
            let data = pm.data();
            let mut max_step = 0.0f64;
            for y in 122..168usize {
                for x in 114..146usize {
                    let o0 = (y * 260 + x) * 4;
                    let ox = (y * 260 + (x + 1)) * 4;
                    let oy = ((y + 1) * 260 + x) * 4;
                    if data[o0 + 3] > 240 && data[ox + 3] > 240 && data[oy + 3] > 240 {
                        let l0 = 0.299 * data[o0] as f64 + 0.587 * data[o0 + 1] as f64 + 0.114 * data[o0 + 2] as f64;
                        let lx = 0.299 * data[ox] as f64 + 0.587 * data[ox + 1] as f64 + 0.114 * data[ox + 2] as f64;
                        let ly = 0.299 * data[oy] as f64 + 0.587 * data[oy + 1] as f64 + 0.114 * data[oy + 2] as f64;
                        let step = (lx - l0).abs().max((ly - l0).abs());
                        if step > max_step {
                            max_step = step;
                        }
                    }
                }
            }
            assert!(
                max_step < 10.0,
                "Pant 180 deg ph={phase:.2} mid-back local luminance step too steep: {max_step:.2}"
            );
        }
    }

    #[test]
    fn line_art_style_renders_crisp_dark_outline_and_differs_from_soft3d() {
        let mut r = RigRenderer::new();
        let mut pm_soft = Pixmap::new(320, 320).unwrap();
        let mut pm_line = Pixmap::new(320, 320).unwrap();
        let yaw = -35.0 * DEG;
        let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Idle, 0.0, yaw);
        pose.root.yaw += yaw;
        r.set_style(RenderStyle::Soft3d);
        r.render_frame(&mut pm_soft, &pose, PetId::Schnauzer, 160.0, 224.0, 2.0, false);
        r.set_style(RenderStyle::LineArt);
        r.render_frame(&mut pm_line, &pose, PetId::Schnauzer, 160.0, 224.0, 2.0, false);

        let mut dark_soft = 0usize;
        let mut dark_line = 0usize;
        let mut diff_px = 0usize;
        for (a, b) in pm_soft.data().chunks_exact(4).zip(pm_line.data().chunks_exact(4)) {
            if a[3] > 200 && a[0] < 65 && a[1] < 65 && a[2] < 72 {
                dark_soft += 1;
            }
            if b[3] > 200 && b[0] < 65 && b[1] < 65 && b[2] < 72 {
                dark_line += 1;
            }
            if (a[0] as i32 - b[0] as i32).abs()
                + (a[1] as i32 - b[1] as i32).abs()
                + (a[2] as i32 - b[2] as i32).abs()
                > 24
            {
                diff_px += 1;
            }
        }
        assert!(dark_line > 600, "expected crisp dark ink pixels in LineArt, got {dark_line}");
        assert!(
            dark_line > dark_soft + 200,
            "expected LineArt to have noticeably stronger dark ink outline than Soft3d (line={dark_line}, soft={dark_soft})"
        );
        assert!(diff_px > 1500, "expected Soft3d and LineArt renders to differ visibly (diff_px={diff_px})");
    }

    #[test]
    fn line_art_style_diagonal_walk_is_mirror_symmetric() {
        let mut r = RigRenderer::new();
        r.set_style(RenderStyle::LineArt);
        let mut pm_l = Pixmap::new(260, 260).unwrap();
        let mut pm_r = Pixmap::new(260, 260).unwrap();
        let mut p_l = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Walk, 0.25, -45.0 * DEG);
        p_l.root.yaw += -45.0 * DEG;
        let mut p_r_mirror = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::Walk, 0.75, 45.0 * DEG);
        p_r_mirror.root.yaw += 45.0 * DEG;
        p_r_mirror.head.yaw = -p_l.head.yaw;
        p_r_mirror.head.roll = -p_l.head.roll;
        p_r_mirror.tail.side = -p_l.tail.side;
        p_r_mirror.tail.curl_side = -p_l.tail.curl_side;
        p_r_mirror.pelvis.x = -p_l.pelvis.x;
        r.render_frame(&mut pm_l, &p_l, PetId::Schnauzer, 130.0, 196.0, 2.0, false);
        r.render_frame(&mut pm_r, &p_r_mirror, PetId::Schnauzer, 130.0, 196.0, 2.0, false);
        let dl = pm_l.data();
        let dr = pm_r.data();
        let mut mismatch = 0usize;
        let mut union = 0usize;
        let mut lum_diff_sum = 0.0f64;
        let mut overlap = 0usize;
        for y in 95..225usize {
            for x in 0..260usize {
                let ol = (y * 260 + x) * 4;
                let or_ = (y * 260 + (259 - x)) * 4;
                let al = dl[ol + 3] > 180;
                let ar = dr[or_ + 3] > 180;
                if al || ar {
                    union += 1;
                    if al != ar {
                        mismatch += 1;
                    } else {
                        let ll = 0.299 * dl[ol] as f64 + 0.587 * dl[ol + 1] as f64 + 0.114 * dl[ol + 2] as f64;
                        let lr = 0.299 * dr[or_] as f64 + 0.587 * dr[or_ + 1] as f64 + 0.114 * dr[or_ + 2] as f64;
                        lum_diff_sum += (ll - lr).abs();
                        overlap += 1;
                    }
                }
            }
        }
        let ratio = mismatch as f32 / union.max(1) as f32;
        let mean_lum_diff = lum_diff_sum / overlap.max(1) as f64;
        assert!(
            union > 1500 && ratio < 0.08,
            "LineArt diagonal walk silhouette mismatch too high: {mismatch}/{union} ({:.2}%)",
            ratio * 100.0
        );
        assert!(
            mean_lum_diff < 18.0,
            "LineArt diagonal walk brightness asymmetry too high: mean_lum_diff={mean_lum_diff:.2}"
        );
    }

    #[test]
    fn line_art_style_belly_up_paws_opaque_all_yaws() {
        let mut r = RigRenderer::new();
        r.set_style(RenderStyle::LineArt);
        let mut pm = Pixmap::new(320, 320).unwrap();
        let profile = PetId::Schnauzer.profile();
        let leg_names = ["FL", "FR", "BL", "BR"];
        let yaws = [0.0f32, -30.0, 30.0, -45.0, 45.0, -90.0, 90.0, 180.0];
        let mut failures = Vec::new();
        for &yaw_deg in &yaws {
            for &phase in &[0.0f32, 0.25, 0.5, 0.75] {
                let yaw = yaw_deg * DEG;
                let mut pose = crate::pose::sample_clip_for(PetId::Schnauzer, ClipId::BellyUp, phase, yaw);
                pose.root.yaw += yaw;
                let rig = solve_rig(&pose, &profile);
                r.render_frame(&mut pm, &pose, PetId::Schnauzer, 160.0, 224.0, 1.16, false);
                let w = pm.width() as i32;
                let h = pm.height() as i32;
                let data = pm.data();
                for (li, lg) in rig.legs.iter().enumerate() {
                    for (pt_name, pt3) in [("paw", lg.paw), ("foot", lg.foot), ("knee", lg.knee)] {
                        let p = project(pt3);
                        let px = (160.0 + p.x * 1.16).round() as i32;
                        let py = (224.0 + p.y * 1.16).round() as i32;
                        if px < 0 || px >= w || py < 0 || py >= h {
                            failures.push(format!("BellyUp yaw={yaw_deg} ph={phase} {} {pt_name} OOB ({px},{py})", leg_names[li]));
                            continue;
                        }
                        let idx = (py as usize * w as usize + px as usize) * 4;
                        if data[idx + 3] < 240 {
                            failures.push(format!(
                                "BellyUp yaw={yaw_deg} ph={phase} {} {pt_name} ({px},{py}) alpha={}",
                                leg_names[li], data[idx + 3]
                            ));
                        }
                    }
                }
            }
        }
        assert!(failures.is_empty(), "LineArt BellyUp failures: {:?}", failures);
    }
}
