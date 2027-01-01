use puwpet::follow::{Follower, Mouse};
use puwpet::pose::Act;
use std::f32::consts::TAU;

const DT: f32 = 1.0 / 60.0;

fn at(x: f32, y: f32) -> Mouse {
    Mouse { x, y, ..Mouse::default() }
}
fn rest(cat: &mut Follower, m: Mouse, seconds: f32) {
    for _ in 0..(seconds / DT) as usize {
        cat.step(DT, m);
    }
}
fn cat() -> Follower {
    let mut c = Follower::new(500.0, 500.0, 1.0);
    rest(&mut c, at(500.0, 500.0), 1.0);
    c
}
/// Cho chuột đi theo đường vẽ và ghi lại các động tác đã diễn.
fn drive(c: &mut Follower, seconds: f32, path: impl Fn(f32) -> (f32, f32)) -> Vec<Act> {
    let mut seen = vec![];
    for i in 0..(seconds / DT) as usize {
        let (x, y) = path(i as f32 * DT);
        c.step(DT, at(x, y));
        if seen.last() != Some(&c.anim.act()) {
            seen.push(c.anim.act());
        }
    }
    seen
}

#[test]
fn chay_theo_va_dung_canh_chuot() {
    let mut c = cat();
    let seen = drive(&mut c, 1.0, |t| (500.0 + 900.0 * t.min(1.0), 500.0));
    assert!(seen.contains(&Act::Run), "{seen:?}");
    assert!(c.anim.heading.cos() > 0.9, "phải quay về hướng chạy: {}", c.anim.heading);
    rest(&mut c, at(1400.0, 500.0), 2.0);
    let gap = (c.x - 1400.0).hypot(c.y - 500.0);
    assert!(gap < 45.0, "mèo phải dừng cạnh chuột, còn cách {gap}");
}

#[test]
fn cuon_len_va_xuong_lan_nguoc_chieu_nhau() {
    for (scroll, sign) in [(-1.0, 1.0), (1.0, -1.0)] {
        let mut c = cat();
        for i in 0..40 {
            let s = if i % 6 == 0 { scroll } else { 0.0 };
            c.step(DT, Mouse { scroll: s, ..at(500.0, 500.0) });
        }
        assert_eq!(c.anim.act(), Act::Roll);
        assert!(c.anim.pose.tumble * sign > 1.0, "{}", c.anim.pose.tumble);
        rest(&mut c, at(500.0, 500.0), 1.5);
        assert_ne!(c.anim.act(), Act::Roll);
        assert!(c.anim.pose.tumble.abs() < 0.05, "phải đứng thẳng lại");
    }
}

#[test]
fn xoay_vong_thi_chong_mat_roi_nga() {
    for direction in [1.0, -1.0] {
        let mut c = cat();
        let seen = drive(&mut c, 2.5, |t| {
            let a = direction * t * TAU * 1.6;
            (500.0 + 110.0 * a.cos(), 500.0 + 110.0 * a.sin())
        });
        assert!(seen.contains(&Act::Fall), "{seen:?}");
        rest(&mut c, at(500.0, 500.0), 3.5);
        assert_ne!(c.anim.act(), Act::Fall, "phải tự đứng dậy");
        assert!(c.anim.pose.tip.abs() < 0.05);
    }
}

#[test]
fn di_chuyen_thuong_khong_lam_meo_nga() {
    let mut c = cat();
    // Đi một vòng chậm, rồi đường lượn sóng nhanh.
    let slow = drive(&mut c, 6.0, |t| (500.0 + 200.0 * (t * TAU / 6.0).cos(), 500.0 + 200.0 * (t * TAU / 6.0).sin()));
    let wave = drive(&mut c, 2.0, |t| (700.0 + 500.0 * t, 500.0 + 90.0 * (t * 9.0).sin()));
    assert!(!slow.contains(&Act::Fall) && !wave.contains(&Act::Fall), "{slow:?} {wave:?}");
}

#[test]
fn lac_ngang_nhanh_thi_nga_lac_cham_thi_ru() {
    let shake = |width: f32| {
        let mut c = cat();
        drive(&mut c, 1.4, |t| (500.0 + width * (t * TAU * 3.0).sin(), 500.0))
    };
    assert!(shake(160.0).contains(&Act::Fall));
    let gentle = shake(35.0);
    assert!(gentle.contains(&Act::Purr) && !gentle.contains(&Act::Fall), "{gentle:?}");
}

#[test]
fn bam_chuot_go_chan() {
    for (m, act) in [
        (Mouse { left_clicks: 1, ..at(500.0, 500.0) }, Act::LeftPaw),
        (Mouse { right_clicks: 1, ..at(500.0, 500.0) }, Act::RightPaw),
        (Mouse { middle_clicks: 1, ..at(500.0, 500.0) }, Act::BothPaws),
    ] {
        let mut c = cat();
        c.step(DT, m);
        assert_eq!(c.anim.act(), act);
        rest(&mut c, at(500.0, 500.0), 0.6);
        assert_eq!(c.anim.act(), Act::Idle);
    }
}

#[test]
fn dung_yen_thi_ngoi_roi_ngu_va_day_khi_chuot_di() {
    let mut c = cat();
    rest(&mut c, at(500.0, 500.0), 4.0);
    assert_eq!(c.anim.act(), Act::Sit);
    rest(&mut c, at(500.0, 500.0), 26.0);
    assert_eq!(c.anim.act(), Act::Sleep);
    c.step(DT, at(503.0, 500.0));
    assert_eq!(c.anim.act(), Act::Wake);
    let seen = drive(&mut c, 1.0, |t| (503.0 + 700.0 * t, 500.0));
    assert!(seen.contains(&Act::Run), "{seen:?}");
}

#[test]
fn khop_xuong_luon_huu_han() {
    let mut c = cat();
    for i in 0..4000 {
        let t = i as f32 * DT;
        let m = Mouse {
            scroll: if i % 170 < 20 { 2.0 } else { 0.0 },
            left_clicks: (i % 97 == 0) as u32,
            ..at(500.0 + 800.0 * (t * 3.1).sin(), 500.0 + 400.0 * (t * 4.7).cos())
        };
        c.step(if i % 50 == 0 { 0.05 } else { DT }, m);
        assert!(c.x.is_finite() && c.y.is_finite());
        let p = &c.anim.pose;
        for v in p.spine.iter().chain(&p.tail).chain(&p.paws).chain([&p.head]) {
            assert!(v.len() < 140.0, "khớp văng xa ở khung {i}: {v:?} {:?}", c.anim.act());
        }
    }
}

#[test]
fn nga_xong_quay_mat_ve_phia_nguoi_xem() {
    let mut c = cat();
    let circle = |t: f32| (500.0 + 130.0 * (t * TAU * 1.7).cos(), 500.0 + 130.0 * (t * TAU * 1.7).sin());
    drive(&mut c, 2.0, circle);
    let (x, y) = circle(2.0);
    rest(&mut c, at(x, y), 3.2);
    let facing = c.anim.facing();
    assert!(facing.sin() < -0.2, "đang quay lưng: {facing} {:?}", c.anim.act());
}

#[test]
fn keo_chuot_thi_chan_truoc_om_chan_sau_chay() {
    let mut c = cat();
    c.step(DT, Mouse { left_clicks: 1, left_down: true, any_down: true, ..at(500.0, 500.0) });
    let (mut hind, mut hold) = ((f32::MAX, f32::MIN), 0f32);
    for i in 1..90 {
        let x = 500.0 + i as f32 * 5.0;
        c.step(DT, Mouse { left_down: true, any_down: true, ..at(x, 500.0) });
        if i > 45 {
            assert_eq!(c.anim.act(), Act::Drag);
            let p = &c.anim.pose;
            // Bàn chân trước tính ra màn hình phải nằm ngay chuột.
            hold = hold.max((c.x + p.paws[0].0 * c.anim.heading.cos() - x).abs());
            hind = (hind.0.min(p.paws[2].0), hind.1.max(p.paws[2].0));
        }
    }
    assert!(hold < 6.0, "chân trước tuột khỏi chuột {hold}");
    assert!(hind.1 - hind.0 > 12.0, "chân sau phải chạy: {hind:?}");
    rest(&mut c, Mouse { left_down: true, any_down: true, ..at(950.0, 500.0) }, 1.0);
    let still = c.anim.pose.paws[2];
    rest(&mut c, Mouse { left_down: true, any_down: true, ..at(950.0, 500.0) }, 0.2);
    assert_eq!(c.anim.act(), Act::Drag);
    assert!((c.anim.pose.paws[2] - still).len() < 0.5, "ngừng kéo thì chân sau đứng lại");
    rest(&mut c, at(950.0, 500.0), 0.5);
    assert_ne!(c.anim.act(), Act::Drag);
}

#[test]
fn keo_chuot_thi_vo_mot_cai_roi_giu_chat_buong_ra_thi_dung_roi_ngoi() {
    let mut c = cat();
    let (mut leaps, mut in_air) = (0, false);
    for i in 0..150 {
        let x = 500.0 + i as f32 * 4.0;
        c.step(DT, Mouse { left_clicks: (i == 0) as u32, left_down: true, any_down: true, ..at(x, 500.0) });
        let up = c.anim.act() == Act::Drag && !c.anim.pressing();
        leaps += (up && !in_air) as u32;
        in_air = up;
        if i > 40 {
            assert!(c.anim.pressing(), "vồ xong phải giữ chấm, khung {i}");
            assert!(c.anim.pose.paws[0].2 < 11.0, "tay phải ở sát đất: {}", c.anim.pose.paws[0].2);
        }
    }
    assert_eq!(leaps, 1, "chỉ vồ một lần");
    rest(&mut c, at(1096.0, 500.0), 1.5);
    assert_eq!(c.anim.act(), Act::Idle);
    rest(&mut c, at(1096.0, 500.0), 2.5);
    assert_eq!(c.anim.act(), Act::Sit);
}

#[test]
fn bam_chuot_thi_ban_chan_de_len_dau_cham() {
    for (act, paws) in [(Act::LeftPaw, vec![0]), (Act::RightPaw, vec![1]), (Act::BothPaws, vec![0, 1])] {
        for x in [100.0, 900.0] {
            let mut c = cat();
            rest(&mut c, at(x, 500.0), 2.0);
            let hold = Mouse { any_down: true, ..at(x, 500.0) };
            c.step(DT, Mouse {
                left_clicks: (act == Act::LeftPaw) as u32,
                right_clicks: (act == Act::RightPaw) as u32,
                middle_clicks: (act == Act::BothPaws) as u32,
                ..hold
            });
            rest(&mut c, hold, 0.2);
            assert_eq!(c.anim.act(), act);
            let (s, k) = c.anim.heading.sin_cos();
            let (mut px, mut py) = (0.0, 0.0);
            for i in &paws {
                let p = c.anim.pose.paws[*i];
                let toe = p.0 + 1.9;
                px += (c.x + toe * k - p.1 * s) / paws.len() as f32;
                py += (c.y - (toe * s + p.1 * k) * 0.3335 - (p.2 - 5.3) * 0.943) / paws.len() as f32;
            }
            let gap = (px - x).hypot(py - 500.0);
            assert!(gap < 3.0, "{act:?} lệch chuột {gap}");
        }
    }
}

#[test]
fn bam_chuot_thi_khong_nhom_len_khong_troi_cho() {
    for (left, right, middle) in [(1, 0, 0), (0, 1, 0), (0, 0, 1)] {
        for x in [100.0, 900.0] {
            let mut c = cat();
            rest(&mut c, at(x, 500.0), 2.5);
            assert_eq!(c.anim.act(), Act::Idle);
            let (place, before) = ((c.x, c.y), c.anim.pose);
            c.step(DT, Mouse { left_clicks: left, right_clicks: right, middle_clicks: middle, any_down: true, ..at(x, 500.0) });
            assert!(c.anim.act().is_paw());
            for i in 0..90 {
                let slid = (c.x - place.0).hypot(c.y - place.1);
                assert!(slid < 0.1, "thân trôi {slid} ở khung {i}");
                let p = &c.anim.pose;
                assert!(p.head.2 < before.head.2 + 0.7 && p.lift.abs() < 0.02, "thân nhổm ở khung {i}: {:?} {}", p.head, p.lift);
                assert!((p.paws[2] - before.paws[2]).len() < 0.1, "chân sau phải đứng yên");
                c.step(DT, at(x, 500.0));
            }
            assert_eq!(c.anim.act(), Act::Idle, "vỗ xong vẫn đứng");
        }
    }
}

/// Gõ đều tay, mỗi phím cách nhau chừng 0,1 giây.
fn write(c: &mut Follower, seconds: f32) {
    for i in 0..(seconds / DT) as usize {
        c.step(DT, Mouse { typed: i % 6 == 0, ..at(500.0, 500.0) });
    }
}

#[test]
fn go_phim_thi_ngoi_go_theo_ngung_go_moi_ngu() {
    let mut c = cat();
    write(&mut c, 40.0);
    assert_eq!(c.anim.act(), Act::Type, "còn gõ thì chưa được ngủ");
    assert!(c.anim.desk > 0.95);
    rest(&mut c, at(500.0, 500.0), 4.0);
    assert_eq!(c.anim.act(), Act::Sit);
    assert!(c.anim.desk < 0.02, "gõ xong phải cất bàn phím");
    rest(&mut c, at(500.0, 500.0), 25.0);
    assert_eq!(c.anim.act(), Act::Sleep);
    write(&mut c, 2.5);
    assert_eq!(c.anim.act(), Act::Type, "đang ngủ mà gõ thì dậy gõ theo");
}

#[test]
fn phim_tat_le_thi_khong_lay_ban_phim() {
    let mut c = cat();
    for i in 0..180 {
        c.step(DT, Mouse { typed: i % 90 < 2, ..at(500.0, 500.0) });
        assert_ne!(c.anim.act(), Act::Type);
    }
}

#[test]
fn dang_go_ma_chuot_di_thi_chay_theo() {
    let mut c = cat();
    write(&mut c, 2.0);
    let seen = drive(&mut c, 1.0, |t| (500.0 + 900.0 * t, 500.0));
    assert!(seen.contains(&Act::Run), "{seen:?}");
}

/// Giữ Ctrl và rê tay qua lại trên lưng, trả về các động tác đã diễn.
fn stroke(c: &mut Follower, seconds: f32) -> Vec<Act> {
    let mut seen = vec![];
    for i in 0..(seconds / DT) as usize {
        let sway = 14.0 * (i as f32 * DT * 6.0).sin();
        c.step(DT, Mouse { ctrl: true, ..at(c.x + sway, c.y - 32.0) });
        if seen.last() != Some(&c.anim.act()) {
            seen.push(c.anim.act());
        }
    }
    seen
}

#[test]
fn giu_ctrl_thi_dung_yen_buong_ra_thi_chay_theo() {
    let mut c = cat();
    let home = (c.x, c.y);
    rest(&mut c, Mouse { ctrl: true, ..at(500.0, 500.0) }, 0.5);
    rest(&mut c, Mouse { ctrl: true, ..at(900.0, 300.0) }, 2.0);
    assert_eq!((c.x, c.y, c.anim.act()), (home.0, home.1, Act::Pet));
    assert_eq!(c.anim.joy, 0.0, "tay ở xa thì chưa phải là vuốt");
    rest(&mut c, at(900.0, 300.0), 2.0);
    assert!((c.x - 900.0).hypot(c.y - 300.0) < 45.0, "phải chạy tới chỗ chuột");
}

#[test]
fn vuot_lau_thi_nam_ngua_ngung_tay_thi_ngoi_day() {
    for dog in [false, true] {
        let mut c = cat();
        c.anim.dog = dog;
        assert_eq!(stroke(&mut c, 3.0).last(), Some(&Act::Pet));
        assert!(c.anim.joy > 0.9 && c.anim.hearts.iter().any(|h| h.age < 1.0), "vuốt thì phải có tim");
        assert_eq!(c.anim.voice().is_some(), !dog, "chỉ mèo mới rừ");
        assert_eq!(stroke(&mut c, 4.0).last(), Some(&Act::Bliss));
        assert!(c.anim.pose.tip.abs() > 2.0, "phải nằm ngửa");
        let still = Mouse { ctrl: true, ..at(c.x, c.y - 32.0) };
        rest(&mut c, still, 3.5);
        assert_eq!(c.anim.act(), Act::Sit);
        assert_eq!(stroke(&mut c, 1.0).last(), Some(&Act::Pet), "vuốt tiếp thì lại đứng cho vuốt");
    }
}

#[test]
fn giu_ctrl_ma_quay_chuot_hay_bam_thi_khong_nga_khong_vo() {
    let mut c = cat();
    for i in 0..150 {
        let a = i as f32 * DT * TAU * 1.6;
        let m = at(500.0 + 110.0 * a.cos(), 500.0 + 110.0 * a.sin());
        c.step(DT, Mouse { ctrl: true, left_clicks: (i == 60) as u32, left_down: i > 60, any_down: i > 60, scroll: 1.0, ..m });
        assert!(i < 20 || c.anim.act() == Act::Pet, "{:?}", c.anim.act());
    }
}

#[test]
fn nhan_ctrl_thoang_qua_thi_van_chay_theo() {
    let mut c = cat();
    for i in 0..60 {
        c.step(DT, Mouse { ctrl: i < 9, ..at(500.0 + 15.0 * i as f32, 500.0) });
        assert_ne!(c.anim.act(), Act::Pet);
    }
}
