//! Bọc khung xương thành các khúc tròn để card đồ họa vẽ thành một khối liền.
use crate::follow::GROUND;
use crate::math::{smooth, V3};
use crate::pet::{Pet, Shape, COLORS};
use crate::pose::{Act, Animator, Eyes, Heart, Pose, DESK, HEARTS, SPINE, TAIL};
use crate::render::SUPER;
use std::f32::consts::{PI, TAU};

const LEGS: usize = 5;
/// Ba sợi mỗi bên, mỗi sợi là đường cong qua ba điểm.
const WHISKERS: usize = 6;
/// Số chữ z cùng bay khi ngủ.
const LETTERS: usize = 3;
const TAIL_START: usize = LEGS + 12;
pub const CONES: usize = TAIL_START + TAIL - 1;
/// Khung vẽ tính theo đơn vị khung xương, đủ chỗ cho mọi dáng.
pub const VIEW: (f32, f32) = (148.0, 140.0);
/// Độ cao của tâm khung vẽ so với mặt đất.
const CENTER: f32 = 34.0;
/// Tâm xoay khi lăn và khi ngã.
const PIVOT: f32 = 22.0;

type F4 = [f32; 4];

/// Khớp với tbuffer trong cat.hlsl.
#[derive(Clone, Copy)]
#[repr(C)]
pub struct Constants {
    a: [F4; CONES],
    b: [F4; CONES],
    along: [F4; CONES],
    bounds: [F4; 6],
    head: F4,
    front: F4,
    left: F4,
    up: F4,
    dorsal: F4,
    side: F4,
    skull: F4,
    muzzle: F4,
    eye: F4,
    gaze: F4,
    ear: [F4; 3],
    clip: F4,
    view: F4,
    face: F4,
    coat: [F4; COLORS],
    nose: F4,
    whiskers: [F4; WHISKERS * 3],
    letters: [F4; LETTERS],
    /// Vạch bắn ra khi vỗ: tâm, độ xa 0..1 (0 là không có), hướng.
    sparks: F4,
    pub dot: F4,
    /// Bàn phím nhỏ: hiện ra bao nhiêu (0 là không có), nằm trước thân bao xa. Số thứ ba: `charms` là sao (1) hay tim (0).
    desk: F4,
    /// Tim khi được vuốt hoặc sao khi choáng: vị trí, cỡ, độ đậm (âm là nằm sau con thú).
    charms: [F4; HEARTS],
    /// Quả cầu bao toàn bộ khung xương và lề an toàn, để tia không chạm thì bỏ qua vòng lặp.
    hull: F4,
    /// Khung 2D quanh râu trên màn hình.
    hair_box: F4,
    /// Khung 2D quanh toàn bộ phần cần vẽ (con thú, bóng, tim/sao, chữ z, vạch vỗ, chấm chuột).
    draw_box: F4,
}

impl Constants {
    /// Đặt dấu chấm chuột dưới bàn chân và nới khung vẽ cho đủ chỗ.
    pub(crate) fn set_dot(&mut self, dot: F4) {
        self.dot = dot;
        if dot[2] > 0.0 {
            let r = dot[2] + dot[3] + 3.0;
            self.draw_box[0] = self.draw_box[0].min(dot[0] - r);
            self.draw_box[1] = self.draw_box[1].min(dot[1] - r);
            self.draw_box[2] = self.draw_box[2].max(dot[0] + r);
            self.draw_box[3] = self.draw_box[3].max(dot[1] + r);
        }
    }
}

/// Khoảng cách từ tâm khung vẽ xuống chân mèo, theo đơn vị khung xương.
pub fn feet_below_center() -> f32 {
    CENTER * (1.0 - GROUND * GROUND).sqrt()
}

fn place(p: &Pose, v: V3) -> V3 {
    let flat = 1.0 - p.squash * 0.5;
    turn(p, V3(v.0 * flat, v.1 * flat, v.2 * (1.0 + p.squash)) - V3(0.0, 0.0, PIVOT)) + V3(0.0, 0.0, PIVOT + p.lift)
}
fn turn(p: &Pose, v: V3) -> V3 {
    let (s, c) = p.tumble.sin_cos();
    let v = V3(v.0 * c + v.2 * s, v.1, v.2 * c - v.0 * s);
    let (s, c) = p.tip.sin_cos();
    V3(v.0, v.1 * c - v.2 * s, v.1 * s + v.2 * c)
}
/// Chỉnh dáng chung theo từng loài: chân ngắn, lưng dài, đuôi cộc hoặc xù.
fn fitted(pose: &Pose, shape: &Shape) -> Pose {
    let mut p = *pose;
    // Chỉ hạ thân khi mèo đang đứng trên bốn chân.
    let standing = smooth(17.5, 25.0, p.spine[0].2);
    let drop = V3(0.0, 0.0, -shape.drop * standing);
    let back = V3(-shape.long * standing, 0.0, 0.0);
    // Nằm ngửa thì hạ về phía bụng lại thành nhấc khỏi đất, nên bù lại cho lưng sát bóng.
    p.lift += shape.drop * standing * p.tip.cos().min(0.0);
    for (i, v) in p.spine.iter_mut().enumerate() {
        *v = *v + drop + back * (1.0 - i as f32 / (SPINE - 1) as f32);
    }
    p.head = p.head + drop;
    for paw in &mut p.paws[2..] {
        *paw = *paw + back;
    }
    let mut at = pose.tail[0] + drop + back;
    for i in 0..TAIL {
        if i > 0 {
            let step = (pose.tail[i] - pose.tail[i - 1]) * shape.tail_length;
            let (s, c) = (shape.curl * standing * i as f32 / (TAIL - 1) as f32).sin_cos();
            at = at + V3(step.0 * c + step.2 * s, step.1, step.2 * c - step.0 * s);
        }
        let v = &mut p.tail[i];
        *v = at;
        // Đuôi dày thì nhấc lên cho khỏi lún xuống đất.
        v.2 = v.2.max(tail_thickness(shape, i as f32 / (TAIL - 1) as f32) - 0.4);
    }
    p
}
fn tail_thickness(shape: &Shape, t: f32) -> f32 {
    let [base, middle, tip] = shape.tail;
    base + (tip - base) * t + (middle - (base + tip) / 2.0) * (PI * t).sin()
}
fn with(v: V3, w: f32) -> F4 {
    [v.0, v.1, v.2, w]
}

/// `scale` là số điểm ảnh trên mỗi đơn vị khung xương; con thú nằm giữa khung.
pub fn build(cat: &Animator, pet: Pet, width: u32, height: u32, scale: f32, flat: bool) -> Constants {
    let shape = pet.shape();
    let fluff = if shape.furry { 8.0 } else { 0.0 };
    let p = &fitted(&cat.pose, shape);
    let (mut a, mut b, mut along) = ([[0.0; 4]; CONES], [[0.0; 4]; CONES], [[0.0; 4]; CONES]);
    let mut n = 0;
    let mut add = |from: V3, ra: f32, to: V3, rb: f32, t0: f32, t1: f32| {
        a[n] = with(place(p, from), ra);
        b[n] = with(place(p, to), rb);
        along[n] = [t0, t1, 0.0, 0.0];
        n += 1;
    };
    // Hệ trục của đầu.
    let ((sy, cy), (sp, cp), (sr, cr)) = (p.yaw.sin_cos(), p.pitch.sin_cos(), p.roll.sin_cos());
    let front = V3(cy * cp, sy * cp, sp);
    let level = V3(-sy, cy, 0.0);
    let above = front.cross(level);
    let left = level * cr + above * sr;
    let up = above * cr - level * sr;
    let on_head = |v: V3| p.head + front * v.0 + left * v.1 + up * v.2;

    for i in 0..SPINE - 1 {
        add(p.spine[i], p.radius[i], p.spine[i + 1], p.radius[i + 1], 0.0, 1.0);
    }
    let (hip, chest) = (p.spine[0], p.spine[SPINE - 1]);
    add(chest, p.radius[SPINE - 1] * 0.95, chest.mix(p.head, 0.55), 12.4, 0.0, 1.0);
    let [(ear, ear_wide), (tip, ear_thick)] = shape.ear;
    // Tai cụp ra sau khi chạy nhanh hoặc choáng.
    let tip = V3(tip.0 - 11.0 * p.ears, tip.1 + 5.0 * p.ears, tip.2 - 7.0 * p.ears);
    // Hộp sọ và chót tai, để tính khung bao.
    let crown = [(p.head, 22.0 + fluff), (on_head(tip), ear_thick), (on_head(V3(tip.0, -tip.1, tip.2)), ear_thick)]
        .map(|(v, r)| with(place(p, v), r));
    for i in 0..4 {
        let (fore, s) = (i < 2, if i % 2 == 0 { 1.0 } else { -1.0 });
        let root = if fore { chest + V3(0.0, s * 5.8, -4.0) } else { hip + V3(0.0, s * 6.6, -3.0) };
        let paw = p.paws[i];
        let knee = root.mix(paw, 0.5) + V3(p.bend[i], 0.0, 0.0);
        let (thigh, shin) = if fore { (7.6, 6.0) } else { (9.6, 6.8) };
        add(root, thigh, knee, shin, 0.0, 0.5);
        add(knee, shin, paw, 5.4, 0.5, 0.85);
        add(paw, 5.6, paw + V3(3.8, 0.0, -0.4), 5.3, 0.85, 1.0);
    }
    let thick = |t: f32| tail_thickness(shape, t);
    for i in 0..TAIL - 1 {
        let (t0, t1) = (i as f32 / (TAIL - 1) as f32, (i + 1) as f32 / (TAIL - 1) as f32);
        add(p.tail[i], thick(t0), p.tail[i + 1], thick(t1), t0, t1);
    }

    let mut whiskers = [[0.0; 4]; WHISKERS * 3];
    for (i, points) in whiskers.as_chunks_mut::<3>().0.iter_mut().enumerate() {
        let (s, row) = (if i < 3 { 1.0 } else { -1.0 }, (i % 3) as f32 - 1.0);
        let [root, tip] = shape.whisker;
        let reach = tip.1 - root.1;
        let root = V3(root.0, s * root.1, root.2 - row * 1.5);
        // Sợi trên vểnh lên, sợi dưới chúc xuống, sợi giữa dài nhất.
        let tip = V3(tip.0, s * (tip.1 - row * row * reach * 0.08), tip.2 - row * reach * 0.26);
        let middle = root.mix(tip, 0.5) + V3(1.0, 0.0, reach * 0.09);
        for (to, at) in points.iter_mut().zip([root, middle, tip]) {
            *to = with(place(p, on_head(at)), 0.0);
        }
    }

    // Quả cầu bao từng chân, đuôi và thân, để bỏ qua khi còn ở xa.
    let bounds = std::array::from_fn(|j| {
        let range = match j {
            0..4 => LEGS + j * 3..LEGS + j * 3 + 3,
            4 => TAIL_START..CONES,
            _ => 0..LEGS,
        };
        let extra: &[F4] = if j == 5 { &crown } else { &[] };
        let ends = || a[range.clone()].iter().chain(&b[range.clone()]).chain(extra);
        let mut c = [0.0; 4];
        for (axis, value) in c.iter_mut().enumerate().take(3) {
            let (low, high) = ends().fold((f32::MAX, f32::MIN), |(l, h), e| (l.min(e[axis]), h.max(e[axis])));
            *value = (low + high) / 2.0;
        }
        c[3] = ends().map(|e| (V3(e[0], e[1], e[2]) - V3(c[0], c[1], c[2])).len() + e[3]).fold(0.0, f32::max);
        c
    });

    let facing = cat.facing();
    let (sh, ch) = facing.sin_cos();
    let tall = (1.0 - GROUND * GROUND).sqrt();
    let on_screen = |v: V3| on_screen(v, facing);
    // Khung chữ nhật quanh mèo trên màn hình, ngoài khung thì không cần tính.
    let mut farthest = f32::MIN;
    let mut clip = [f32::MAX, f32::MAX, f32::MIN, f32::MIN];
    for e in a.iter().chain(&b).chain(&crown).chain(&whiskers) {
        let r = e[3] + 3.0;
        let (x, y) = on_screen(V3(e[0], e[1], e[2]));
        let depth = e[0] * sh + e[1] * ch;
        // Bóng đổ nằm trên mặt đất nên khung phải phủ cả chỗ đó.
        farthest = farthest.max(depth + e[2].max(0.0) * 0.1 + r + 8.0);
        let shadow = depth * GROUND - CENTER * tall;
        clip[0] = clip[0].min(x - r - 5.0);
        clip[1] = clip[1].min((y - r).min(shadow - r * 0.5 - 4.0));
        // Bóng ngả sang phải theo độ cao, khớp với `lean` trong cat.hlsl.
        clip[2] = clip[2].max(x + r + 5.0 + e[2].max(0.0) * 0.5);
        clip[3] = clip[3].max(y + r);
    }
    let desk = if cat.desk > 0.02 { cat.desk } else { 0.0 };
    let mode = cat.eyes();
    let top = on_screen(place(p, p.head));
    let stars = cat.act() == Act::Fall;
    // Còn hé rất ít thì coi như ngậm, khỏi tính khoang miệng.
    let ajar = |v: f32| if v > 0.03 { v } else { 0.0 };
    // Mắt đặt trên mặt sọ và nhìn thẳng ra theo độ cong ở chỗ đó.
    let (skull, [side, high, big]) = (shape.skull, shape.eye);
    let ahead = skull.0 * (1.0 - (side / skull.1).powi(2) - (high / skull.2).powi(2)).sqrt();
    let gaze = (side / skull.1.powi(2)).atan2(ahead / skull.0.powi(2));
    let open = if mode == Eyes::Open { p.open } else { 1.0 };
    // Mắt nhắm chỉ còn một nét trên da thì không khoét hốc. Số 0,3 khớp với `eyes` trong cat.hlsl.
    let socket = if matches!(mode, Eyes::Open | Eyes::Dizzy) && open >= 0.3 { open } else { 0.0 };
    let axis = tip - ear;
    let (long, axis) = (axis.len(), axis.unit());
    // Lòng tai mở ra trước và chếch sang bên.
    let wide = V3(0.86, 0.5, 0.0);
    let opening = (wide - axis * wide.dot(axis)).unit();
    let (mut min_b, mut max_b) = ([f32::MAX; 3], [f32::MIN; 3]);
    for b in &bounds {
        for k in 0..3 {
            min_b[k] = min_b[k].min(b[k] - b[3]);
            max_b[k] = max_b[k].max(b[k] + b[3]);
        }
    }
    let hc = V3((min_b[0] + max_b[0]) * 0.5, (min_b[1] + max_b[1]) * 0.5, (min_b[2] + max_b[2]) * 0.5);
    let hr = bounds.iter().map(|b| (V3(b[0], b[1], b[2]) - hc).len() + b[3]).fold(0.0, f32::max) + 16.0;
    let hull = with(hc, hr);

    let mut hair_box = [f32::MAX, f32::MAX, f32::MIN, f32::MIN];
    let mut fit_hair = |v: V3| {
        let (x, y) = on_screen(v);
        hair_box[0] = hair_box[0].min(x);
        hair_box[1] = hair_box[1].min(y);
        hair_box[2] = hair_box[2].max(x);
        hair_box[3] = hair_box[3].max(y);
    };
    for tri in whiskers.chunks_exact(3) {
        let [p0, p1, p2] = [tri[0], tri[1], tri[2]];
        fit_hair(V3(p0[0], p0[1], p0[2]));
        fit_hair(V3(p2[0], p2[1], p2[2]));
        fit_hair(V3(2.0 * p1[0] - (p0[0] + p2[0]) * 0.5, 2.0 * p1[1] - (p0[1] + p2[1]) * 0.5, 2.0 * p1[2] - (p0[2] + p2[2]) * 0.5));
    }
    hair_box = [hair_box[0] - 4.0, hair_box[1] - 4.0, hair_box[2] + 4.0, hair_box[3] + 4.0];

    let letters = letters(cat, top);
    let sparks = sparks(cat);
    let charms = if stars { dizzy_stars(cat.t, top, scale / SUPER as f32) } else { cat.hearts.map(|h| heart(h, (width as f32 / scale / 2.0, height as f32 / scale / 2.0))) };
    let mut draw_box = clip;
    if desk > 0.0 {
        // Khớp với cỡ bàn phím trong cat.hlsl, thêm chỗ cho bóng; không nới clip của mèo.
        for (x, y) in [(-13.0, -27.0), (-13.0, 27.0), (13.0, -27.0), (13.0, 27.0)] {
            let (x, y) = on_screen(V3(DESK + x, y, 0.0));
            draw_box = [draw_box[0].min(x), draw_box[1].min(y), draw_box[2].max(x), draw_box[3].max(y + 10.0)];
        }
    }
    let mut include = |x: f32, y: f32, r: f32| {
        draw_box[0] = draw_box[0].min(x - r);
        draw_box[1] = draw_box[1].min(y - r);
        draw_box[2] = draw_box[2].max(x + r);
        draw_box[3] = draw_box[3].max(y + r);
    };
    let charm_min = 7.5 / (scale / SUPER as f32);
    for c in &charms {
        if c[3] != 0.0 {
            include(c[0], c[1], c[2].max(charm_min) * 1.8 + 4.0);
        }
    }
    for z in &letters {
        if z[3] > 0.0 {
            include(z[0], z[1], z[2] + 4.0);
        }
    }
    if sparks[2] > 0.0 {
        include(sparks[0], sparks[1], 26.0);
    }
    draw_box = [draw_box[0] - 3.0, draw_box[1] - 3.0, draw_box[2] + 3.0, draw_box[3] + 3.0];

    Constants {
        a,
        b,
        along,
        bounds,
        head: with(place(p, p.head), farthest),
        front: with(turn(p, front), ajar(cat.gape)),
        left: with(turn(p, left), shape.tongue * ajar(cat.tongue)),
        up: with(turn(p, up), shape.melt),
        dorsal: with(turn(p, V3(0.0, 0.0, 1.0)), if shape.furry { 1.0 } else { 0.0 }),
        side: with(turn(p, V3(0.0, 1.0, 0.0)), 0.0),
        skull: with(skull, skull.0.min(skull.1).min(skull.2)),
        muzzle: with(shape.muzzle.0, shape.muzzle.1),
        eye: with(V3(ahead, side, high), big),
        gaze: [gaze.cos(), gaze.sin(), socket, 0.0],
        ear: [with(ear, ear_wide), with(axis, long), with(opening, ear_thick)],
        clip,
        view: [width as f32, height as f32, scale, if flat { 1.0 } else { 0.0 }],
        face: [ch, sh, open, mode as i32 as f32 + cat.time.fract() * 0.5],
        coat: pet.colors(),
        nose: shape.nose,
        whiskers,
        letters,
        sparks,
        dot: [0.0; 4],
        desk: [desk, DESK, if stars { 1.0 } else { 0.0 }, if cat.travel > 15.0 { 1.0 } else { 0.0 }],
        charms,
        hull,
        hair_box,
        draw_box,
    }
}

/// Từ khung xương ra khung vẽ, tính từ tâm khung, trục y hướng lên.
fn on_screen(v: V3, facing: f32) -> (f32, f32) {
    let (s, c) = facing.sin_cos();
    (v.0 * c - v.1 * s, (v.0 * s + v.1 * c) * GROUND + (v.2 - CENTER) * (1.0 - GROUND * GROUND).sqrt())
}

/// Tâm đầu trong khung vẽ.
pub fn head(cat: &Animator, pet: Pet) -> (f32, f32) {
    let p = &fitted(&cat.pose, pet.shape());
    on_screen(place(p, p.head), cat.facing())
}

/// Hông, ngực và đầu trong khung vẽ, để biết tay có đang chạm vào người không.
pub fn body(cat: &Animator) -> [(f32, f32); 3] {
    let p = &cat.pose;
    [p.spine[0], p.spine[SPINE - 1], p.head].map(|v| on_screen(place(p, v), cat.facing()))
}

/// Chỗ bàn chân chạm chuột trong khung vẽ.
pub fn touch(cat: &Animator) -> Option<(f32, f32)> {
    cat.touch().map(|v| on_screen(v, cat.facing()))
}

fn sparks(cat: &Animator) -> F4 {
    let far = (cat.swung - 0.08) / 0.3;
    match touch(cat) {
        Some((x, y)) if cat.act().is_paw() && far > 0.0 && far < 1.0 => {
            let (s, c) = cat.facing().sin_cos();
            [x, y, far, (s * GROUND).atan2(c)]
        }
        _ => [0.0; 4],
    }
}

/// Tim bật ra, bay lên đung đưa rồi tan. `half` là nửa rộng và nửa cao của khung vẽ, tới gần mép thì tim mờ đi chứ không bị cắt.
fn heart(h: Heart, half: (f32, f32)) -> F4 {
    let k = h.age / Heart::LIFE;
    if k >= 1.0 {
        return [0.0; 4];
    }
    let pop = 0.55 + 0.45 * smooth(0.0, 0.18, k) + 0.12 * (PI * smooth(0.05, 0.3, k)).sin();
    let (x, y) = (h.x + 4.0 * (k * 6.0 + h.size).sin(), h.y + 32.0 * k);
    let inside = smooth(8.0, 20.0, (half.0 - x.abs()).min(half.1 - y.abs()));
    [x, y, h.size * pop, smooth(0.0, 0.12, k) * smooth(1.0, 0.65, k) * inside]
}

/// Sao bay vòng quanh đầu từ lúc loạng choạng tới khi tỉnh. `scale` là số điểm ảnh thật trên mỗi đơn vị khung xương.
fn dizzy_stars(t: f32, (x, y): (f32, f32), scale: f32) -> [F4; HEARTS] {
    // Con thú nhỏ thì bớt sao cho khỏi rối.
    let count = if scale < 0.6 { 3 } else if scale < 0.8 { 4 } else { 5 };
    let show = smooth(0.1, 0.5, t) * smooth(3.05, 2.7, t);
    // Nằm xuống thì vòng sao nâng lên cho khỏi che mắt.
    let above = 19.0 + 15.0 * smooth(0.85, 1.15, t) * smooth(2.7, 2.3, t);
    std::array::from_fn(|i| {
        if i >= count {
            return [0.0; 4];
        }
        let (near, side) = (t * 5.2 + i as f32 * TAU / count as f32).sin_cos();
        let shown = if near < 0.0 { -0.85 } else { 1.0 } * show;
        [x + 25.0 * side, y + above - 8.0 * near - 2.0 * (t * 7.0).sin(), 4.9 + 0.9 * near, shown]
    })
}

/// Chữ z mọc từ đầu, bay chéo lên, to dần rồi tan. Mỗi chữ gồm vị trí, cỡ và độ đậm.
fn letters(cat: &Animator, (x, y): (f32, f32)) -> [F4; LETTERS] {
    // Ngủ say rồi mới bay, và mỗi chữ mất chừng này giây.
    const WAIT: f32 = 1.4;
    const RISE: f32 = 4.2;
    std::array::from_fn(|i| {
        let turn = (cat.t - WAIT) / RISE - i as f32 / LETTERS as f32;
        if cat.act() != Act::Sleep || turn < 0.0 {
            return [0.0; 4];
        }
        let k = turn.fract();
        let sway = (k * 7.0 + i as f32).sin() * 2.0;
        [x + 14.0 + 25.0 * k + sway, y + 26.0 + 44.0 * k, 8.0 + 8.0 * k, smooth(0.0, 0.14, k) * smooth(1.0, 0.6, k)]
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vo_chuot_thi_co_vach_ban_ra_roi_tat() {
        for heading in [-2.52, -0.62, 0.0, 3.0] {
            let mut cat = Animator::new(heading);
            assert_eq!(build(&cat, Pet::Siamese, 148, 140, 1.0, false).sparks[2], 0.0);
            cat.play(Act::LeftPaw, true);
            // Giữ chuột thì chân vẫn đè nhưng vạch phải tắt.
            cat.held = true;
            let mut seen = 0;
            for _ in 0..60 {
                cat.step(1.0 / 60.0);
                let [x, y, far, _] = build(&cat, Pet::Siamese, 148, 140, 1.0, false).sparks;
                if far > 0.0 {
                    seen += 1;
                    assert!(x.abs() + 24.0 < VIEW.0 / 2.0 && y.abs() + 24.0 < VIEW.1 / 2.0, "vạch ra ngoài khung: {x} {y}");
                }
            }
            assert!((14..22).contains(&seen), "vạch hiện {seen} khung hình");
            assert!(cat.pressing());
        }
    }

    #[test]
    fn ngu_moi_co_chu_z_va_nam_gon_trong_khung() {
        for pet in Pet::ALL {
            for heading in [-2.52, -0.62, 0.0, 1.57, 3.0] {
                let mut cat = Animator::new(heading);
                cat.play(Act::Sit, true);
                cat.step(0.1);
                assert!(build(&cat, pet, 148, 140, 1.0, false).letters.iter().all(|z| z[3] == 0.0), "ngồi thì không có chữ");
                cat.play(Act::Sleep, true);
                let mut seen = 0;
                for _ in 0..600 {
                    cat.step(1.0 / 60.0);
                    for z in build(&cat, pet, 148, 140, 1.0, false).letters.iter().filter(|z| z[3] > 0.0) {
                        seen += 1;
                        assert!(z[0].abs() + z[2] < VIEW.0 / 2.0 && z[1].abs() + z[2] < VIEW.1 / 2.0, "{pet:?} chữ ra ngoài khung: {z:?}");
                    }
                }
                assert!(seen > 600, "phải thấy chữ bay liên tục");
            }
        }
    }

    /// Thân thấp nhất cách mặt đất bao xa khi đang ngã ngửa.
    fn lying(pet: Pet) -> f32 {
        let mut cat = Animator::new(-2.8);
        cat.dog = pet.is_dog();
        cat.play(Act::Fall, true);
        for _ in 0..96 {
            cat.step(1.0 / 60.0);
        }
        let p = &fitted(&cat.pose, pet.shape());
        (0..SPINE).map(|i| place(p, p.spine[i]).2 - p.radius[i]).fold(f32::MAX, f32::min)
    }

    #[test]
    fn chan_ngan_nam_ngua_van_sat_dat_nhu_chan_dai() {
        let (corgi, husky) = (lying(Pet::Corgi), lying(Pet::Husky));
        assert!((corgi - husky).abs() < 1.0, "Corgi {corgi}, Husky {husky}");
    }
}
