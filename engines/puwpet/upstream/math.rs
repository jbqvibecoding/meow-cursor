use std::f32::consts::{PI, TAU};
use std::ops::{Add, Mul, Sub};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[repr(C)]
pub struct V3(pub f32, pub f32, pub f32);

impl Add for V3 {
    type Output = V3;
    fn add(self, o: V3) -> V3 {
        V3(self.0 + o.0, self.1 + o.1, self.2 + o.2)
    }
}
impl Sub for V3 {
    type Output = V3;
    fn sub(self, o: V3) -> V3 {
        V3(self.0 - o.0, self.1 - o.1, self.2 - o.2)
    }
}
impl Mul<f32> for V3 {
    type Output = V3;
    fn mul(self, k: f32) -> V3 {
        V3(self.0 * k, self.1 * k, self.2 * k)
    }
}
impl V3 {
    pub fn len(self) -> f32 {
        self.dot(self).sqrt()
    }
    pub fn dot(self, o: V3) -> f32 {
        self.0 * o.0 + self.1 * o.1 + self.2 * o.2
    }
    pub fn unit(self) -> V3 {
        self * (1.0 / self.len())
    }
    pub fn cross(self, o: V3) -> V3 {
        V3(self.1 * o.2 - self.2 * o.1, self.2 * o.0 - self.0 * o.2, self.0 * o.1 - self.1 * o.0)
    }
    pub fn mix(self, o: V3, t: f32) -> V3 {
        self * (1.0 - t) + o * t
    }
}

pub fn smooth(a: f32, b: f32, x: f32) -> f32 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// Đưa góc về khoảng -PI..PI.
pub fn wrap(angle: f32) -> f32 {
    (angle + PI).rem_euclid(TAU) - PI
}

/// Độ lệch tắt dần sau `t` giây, giải thẳng bằng công thức nên khung hình thưa hay dày đều ra như nhau.
/// `pace` là nhanh chậm, `grip` dưới 1 thì còn nảy qua lại một chút. Trả về độ lệch và tốc độ mới.
pub fn settle(off: f32, speed: f32, pace: f32, grip: f32, t: f32) -> (f32, f32) {
    let fade = (-grip * pace * t).exp();
    if grip >= 1.0 {
        let k = speed + pace * off;
        return ((off + k * t) * fade, (speed - pace * k * t) * fade);
    }
    let beat = pace * (1.0 - grip * grip).sqrt();
    let pull = grip * pace;
    let side = (speed + pull * off) / beat;
    let (s, c) = (beat * t).sin_cos();
    ((off * c + side * s) * fade, ((side * beat - pull * off) * c - (off * beat + pull * side) * s) * fade)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn do_lech_tat_dan_khong_phu_thuoc_so_khung_hinh() {
        for grip in [0.6, 0.85, 1.0] {
            let once = settle(10.0, -30.0, 14.0, grip, 0.2);
            let many = (0..40).fold((10.0, -30.0), |(o, v), _| settle(o, v, 14.0, grip, 0.005));
            assert!((once.0 - many.0).abs() < 1e-2 && (once.1 - many.1).abs() < 0.1, "{once:?} {many:?}");
            assert!(settle(10.0, 0.0, 14.0, grip, 2.0).0.abs() < 1e-3);
        }
    }
}
