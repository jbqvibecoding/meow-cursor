//! The schnauzer of pet-cursor-win for this app, compiled to src/pets/wasm/schnauzer.wasm.
//! Everything under upstream/ is unmodified. `dog.rs` is the frame loop of upstream's src/win32/app.rs without Windows,
//! this file is the C interface.
#![allow(clippy::missing_safety_doc)]

#[allow(dead_code)]
#[path = "../upstream/controller.rs"]
pub mod controller;
#[allow(dead_code)]
#[path = "../upstream/pet.rs"]
pub mod pet;
#[allow(dead_code)]
#[path = "../upstream/pose.rs"]
pub mod pose;
#[allow(dead_code)]
#[path = "../upstream/renderer.rs"]
pub mod renderer;
#[allow(dead_code)]
#[path = "../upstream/yarn.rs"]
pub mod yarn;

pub mod dog;

use controller::{IconRect, MouseButton, MouseEvent};
use dog::Dog;
use pet::{PetId, RenderStyle};
use renderer::RigRenderer;
use std::cell::UnsafeCell;
use tiny_skia::{Color, Pixmap};

const PLACES: usize = 16;
pub const TOLD: usize = 24;

struct Home {
    dogs: [Option<Box<Dog>>; PLACES],
    pen: Option<Box<RigRenderer>>,
    paper: Option<Pixmap>,
    told: [f32; TOLD],
    icons: [f32; 4 * 64],
}
struct Only(UnsafeCell<Home>);
// WebAssembly has one thread here, and every call comes from the page.
unsafe impl Sync for Only {}
static HOME: Only = Only(UnsafeCell::new(Home {
    dogs: [const { None }; PLACES],
    pen: None,
    paper: None,
    told: [0.0; TOLD],
    icons: [0.0; 4 * 64],
}));

#[allow(static_mut_refs)]
fn home() -> &'static mut Home {
    unsafe { &mut *HOME.0.get() }
}
fn dog(who: u32) -> Option<&'static mut Dog> {
    home().dogs.get_mut(who as usize)?.as_deref_mut()
}
fn button(which: u32) -> MouseButton {
    match which {
        1 => MouseButton::Right,
        2 => MouseButton::Middle,
        _ => MouseButton::Left,
    }
}

/// A free place for one more dog, or -1.
#[no_mangle]
pub extern "C" fn room() -> i32 {
    home().dogs.iter().position(Option::is_none).map_or(-1, |i| i as i32)
}
/// x and y = the pointer in pixels, scale = pixels for one unit of the dog (upstream's medium size is 1.16)
#[no_mangle]
pub extern "C" fn arrive(who: u32, x: f32, y: f32, scale: f32) {
    if let Some(place) = home().dogs.get_mut(who as usize) {
        *place = Some(Box::new(Dog::new(x, y, scale)));
    }
}
#[no_mangle]
pub extern "C" fn leave(who: u32) {
    if let Some(place) = home().dogs.get_mut(who as usize) {
        *place = None;
    }
}
#[no_mangle]
pub extern "C" fn resize(who: u32, scale: f32) {
    if let Some(d) = dog(who) {
        d.resize(scale);
    }
}
/// The area the dog and its ball may be in, and the screen it is on.
#[no_mangle]
pub extern "C" fn area(who: u32, left: f32, top: f32, width: f32, height: f32) {
    if let Some(d) = dog(who) {
        d.area(left, top, width, height);
    }
}
/// Where to write the icons before calling `icons`: left, top, right, bottom for each.
#[no_mangle]
pub extern "C" fn icon_list() -> *mut f32 {
    home().icons.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn icons(who: u32, count: u32) {
    let list = home()
        .icons
        .chunks_exact(4)
        .take(count as usize)
        .map(|r| IconRect { left: r[0], top: r[1], right: r[2], bottom: r[3] })
        .collect();
    if let Some(d) = dog(who) {
        d.icons(list);
    }
}
#[no_mangle]
pub extern "C" fn pointer(who: u32, x: f32, y: f32) {
    if let Some(d) = dog(who) {
        d.pointer(x, y);
    }
}
/// which: 0 left, 1 right, 2 middle
#[no_mangle]
pub extern "C" fn press(who: u32, which: u32, down: u32) {
    if let Some(d) = dog(who) {
        d.press(button(which), down != 0);
    }
}
/// amount: 120 is one notch up
#[no_mangle]
pub extern "C" fn wheel(who: u32, amount: f32) {
    if let Some(d) = dog(who) {
        d.event(MouseEvent::Wheel(amount as i32));
    }
}
#[no_mangle]
pub extern "C" fn meow(who: u32, loud: f32) {
    if let Some(d) = dog(who) {
        d.event(MouseEvent::Meow(loud));
    }
}
/// ball: 0 none, 1 it lies around and can be thrown, 2 upstream's "play ball" mode: every press throws it
#[no_mangle]
pub extern "C" fn ball(who: u32, mode: u32) {
    if let Some(d) = dog(who) {
        d.ball_mode(mode);
    }
}
/// Puts the ball somewhere and throws it: speeds in pixels a second, up = how fast it goes up.
#[no_mangle]
pub extern "C" fn throw_ball(who: u32, x: f32, y: f32, vx: f32, vy: f32, up: f32) {
    if let Some(d) = dog(who) {
        d.throw_ball(x, y, vx, vy, up);
    }
}
/// Moves everything on. The answer is a list of TOLD numbers, see `Dog::tell`.
#[no_mangle]
pub extern "C" fn step(who: u32, dt: f32, busy: u32) -> *const f32 {
    let h = home();
    if let Some(d) = dog(who) {
        d.step(dt, busy != 0);
        h.told = d.tell();
    }
    h.told.as_ptr()
}

fn paper(w: u32, h: u32) -> Option<&'static mut Pixmap> {
    let home = home();
    if home.paper.as_ref().is_none_or(|p| p.width() != w || p.height() != h) {
        home.paper = Pixmap::new(w, h);
    }
    let p = home.paper.as_mut()?;
    p.fill(Color::TRANSPARENT);
    Some(p)
}
/// Premultiplied to plain RGBA, for a canvas.
fn plain(p: &mut Pixmap) -> *const u8 {
    for px in p.data_mut().chunks_exact_mut(4) {
        let a = px[3] as u32;
        if a != 0 && a != 255 {
            for c in &mut px[..3] {
                *c = ((*c as u32 * 255 + a / 2) / a).min(255) as u8;
            }
        }
    }
    p.data().as_ptr()
}
/// style: 0 soft 3D, 1 line art. ox, oy = where the middle of the dog stands in the picture.
#[no_mangle]
pub extern "C" fn picture(who: u32, w: u32, h: u32, ox: f32, oy: f32, scale: f32, style: u32, shadow: u32) -> *const u8 {
    let pen = home().pen.get_or_insert_with(|| Box::new(RigRenderer::new()));
    pen.set_style(if style == 1 { RenderStyle::LineArt } else { RenderStyle::Soft3d });
    let Some(p) = paper(w, h) else { return std::ptr::null() };
    if let Some(d) = dog(who) {
        d.draw(pen, p, ox, oy, scale, shadow != 0);
    }
    plain(p)
}
/// The ball, its middle on the floor at ox, oy.
#[no_mangle]
pub extern "C" fn ball_picture(who: u32, w: u32, h: u32, ox: f32, oy: f32) -> *const u8 {
    let Some(p) = paper(w, h) else { return std::ptr::null() };
    if let Some(d) = dog(who) {
        d.draw_ball(p, ox, oy);
    }
    plain(p)
}
/// The dog at a chosen moment of a chosen clip, for pictures in the settings and for tests.
#[no_mangle]
pub extern "C" fn pose_picture(clip: u32, t: f32, yaw: f32, w: u32, h: u32, ox: f32, oy: f32, scale: f32, style: u32) -> *const u8 {
    let pen = home().pen.get_or_insert_with(|| Box::new(RigRenderer::new()));
    pen.set_style(if style == 1 { RenderStyle::LineArt } else { RenderStyle::Soft3d });
    let Some(p) = paper(w, h) else { return std::ptr::null() };
    let pet = PetId::Schnauzer;
    let mut pose = pose::sample_clip_for(pet, dog::CLIPS[clip as usize % dog::CLIPS.len()], t, yaw);
    pose.root.yaw = yaw;
    pen.render_at(p, &pose, pet, ox, oy, scale, false);
    plain(p)
}
