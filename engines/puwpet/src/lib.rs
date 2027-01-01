//! The pets of Puwpet for this app, compiled to src/pets/wasm/puwpet.wasm.
//! Everything under upstream/ is unmodified: it decides what the pet does and where its bones are. What upstream hands to
//! Direct3D as shader constants is handed to the page here, which draws it with WebGL2 (src/pets/puwpet-shader.js).

#[allow(dead_code)]
#[path = "../upstream/follow.rs"]
pub mod follow;
#[allow(dead_code)]
#[path = "../upstream/math.rs"]
pub mod math;
#[allow(dead_code)]
#[path = "../upstream/pet.rs"]
pub mod pet;
#[allow(dead_code)]
#[path = "../upstream/pose.rs"]
pub mod pose;
#[allow(dead_code)]
#[path = "../upstream/rig.rs"]
pub mod rig;
/// Upstream's Direct3D renderer is not here; its rig only needs to know how fine it samples.
pub mod render {
    pub const SUPER: u32 = 2;
}

use follow::{Follower, Mouse};
use pet::Pet;
use pose::{Act, Animator};
use render::SUPER;
use rig::Constants;
use std::cell::UnsafeCell;

const PLACES: usize = 16;
pub const TOLD: usize = 16;
/// How many numbers the shader gets.
pub const NUMBERS: usize = std::mem::size_of::<Constants>() / 4;

struct One {
    pet: Pet,
    mind: Follower,
    mouse: Mouse,
}
struct Home {
    pets: [Option<Box<One>>; PLACES],
    told: [f32; TOLD],
    shown: Option<Constants>,
}
struct Only(UnsafeCell<Home>);
// WebAssembly has one thread here, and every call comes from the page.
unsafe impl Sync for Only {}
static HOME: Only = Only(UnsafeCell::new(Home { pets: [const { None }; PLACES], told: [0.0; TOLD], shown: None }));

fn home() -> &'static mut Home {
    unsafe { &mut *HOME.0.get() }
}
fn one(who: u32) -> Option<&'static mut One> {
    home().pets.get_mut(who as usize)?.as_deref_mut()
}
/// Every act, in the order the page knows them by number.
const ACTS: [Act; 18] = [
    Act::Idle,
    Act::Walk,
    Act::Run,
    Act::Sit,
    Act::Sleep,
    Act::Wake,
    Act::Stretch,
    Act::LeftPaw,
    Act::RightPaw,
    Act::BothPaws,
    Act::Drag,
    Act::Purr,
    Act::Roll,
    Act::Fall,
    Act::Wait,
    Act::Type,
    Act::Pet,
    Act::Bliss,
];

/// A free place for one more pet, or -1.
#[no_mangle]
pub extern "C" fn room() -> i32 {
    home().pets.iter().position(Option::is_none).map_or(-1, |i| i as i32)
}
#[no_mangle]
pub extern "C" fn numbers() -> u32 {
    NUMBERS as u32
}
/// x and y = the pointer in pixels, scale = pixels for one unit of the skeleton
#[no_mangle]
pub extern "C" fn arrive(who: u32, pet: u32, x: f32, y: f32, scale: f32) {
    let pet = Pet::ALL[pet as usize % Pet::ALL.len()];
    let mut mind = Follower::new(x, y, scale);
    mind.anim.dog = pet.is_dog();
    if let Some(place) = home().pets.get_mut(who as usize) {
        *place = Some(Box::new(One { pet, mind, mouse: Mouse { x, y, ..Default::default() } }));
    }
}
#[no_mangle]
pub extern "C" fn leave(who: u32) {
    if let Some(place) = home().pets.get_mut(who as usize) {
        *place = None;
    }
}
#[no_mangle]
pub extern "C" fn resize(who: u32, scale: f32) {
    if let Some(o) = one(who) {
        o.mind.scale = scale;
    }
}
/// hand: the pointer strokes it instead of leading it (upstream: while Ctrl is held)
#[no_mangle]
pub extern "C" fn pointer(who: u32, x: f32, y: f32, hand: u32) {
    if let Some(o) = one(who) {
        (o.mouse.x, o.mouse.y, o.mouse.ctrl) = (x, y, hand != 0);
    }
}
/// which: 0 left, 1 right, 2 middle
#[no_mangle]
pub extern "C" fn press(who: u32, which: u32, down: u32) {
    let Some(o) = one(who) else { return };
    let m = &mut o.mouse;
    if down != 0 {
        *match which {
            1 => &mut m.right_clicks,
            2 => &mut m.middle_clicks,
            _ => &mut m.left_clicks,
        } += 1;
    }
    if which == 0 {
        m.left_down = down != 0;
    }
    m.any_down = down != 0;
}
#[no_mangle]
pub extern "C" fn wheel(who: u32, notches: f32) {
    if let Some(o) = one(who) {
        o.mouse.scroll += notches;
    }
}
/// A key was pressed or let go. Nobody knows which.
#[no_mangle]
pub extern "C" fn typed(who: u32) {
    if let Some(o) = one(who) {
        o.mouse.typed = true;
    }
}
/// Moves the pet on. The answer, TOLD numbers:
/// 0 and 1 the ground under its middle, 2 act, 3 seconds into it, 4 heading, 5 how fast it goes, 6 rests (few pictures are
/// enough), 7 asleep, 8 how far its mouth is open from its voice or -1, 9 and 10 the middle of its head in units from the
/// middle of the picture with y up, 11 how glad, 12 the act is over, 13 feet below the middle of the picture in units
#[no_mangle]
pub extern "C" fn step(who: u32, dt: f32, busy: u32) -> *const f32 {
    let h = home();
    if let Some(o) = one(who) {
        o.mouse.busy = busy != 0;
        o.mind.step(dt.clamp(0.001, 0.05), o.mouse);
        let m = &mut o.mouse;
        (m.left_clicks, m.right_clicks, m.middle_clicks, m.scroll, m.typed) = (0, 0, 0, 0.0, false);
        let a = &o.mind.anim;
        let head = rig::head(a, o.pet);
        h.told = [
            o.mind.x,
            o.mind.y,
            ACTS.iter().position(|&x| x == a.act()).unwrap_or(0) as f32,
            a.t,
            a.heading,
            a.travel,
            o.mind.resting() as u8 as f32,
            o.mind.asleep() as u8 as f32,
            a.voice().unwrap_or(-1.0),
            head.0,
            head.1,
            a.joy,
            a.finished() as u8 as f32,
            rig::feet_below_center(),
            0.0,
            0.0,
        ];
    }
    h.told.as_ptr()
}
fn show(a: &Animator, pet: Pet, w: u32, h: u32, scale: f32, flat: bool) -> *const f32 {
    let shown = home().shown.insert(rig::build(a, pet, w * SUPER, h * SUPER, scale * SUPER as f32, flat));
    (shown as *const Constants).cast()
}
/// What the shader needs for a picture of w by h pixels with the pet in the middle.
#[no_mangle]
pub extern "C" fn picture(who: u32, w: u32, h: u32, scale: f32, flat: u32) -> *const f32 {
    one(who).map_or(std::ptr::null(), |o| show(&o.mind.anim, o.pet, w, h, scale, flat != 0))
}
/// The same for a chosen moment of a chosen act, as in upstream's examples/sheet.rs: for the settings and for tests.
#[no_mangle]
pub extern "C" fn pose_picture(pet: u32, act: u32, seconds: f32, heading: f32, w: u32, h: u32, scale: f32, flat: u32) -> *const f32 {
    let pet = Pet::ALL[pet as usize % Pet::ALL.len()];
    let act = ACTS[act as usize % ACTS.len()];
    let mut a = Animator::new(heading);
    a.dog = pet.is_dog();
    a.play(act, true);
    a.roll_speed = 7.0;
    a.travel = match act {
        Act::Run => 300.0,
        Act::Walk | Act::Drag => 90.0,
        _ => 0.0,
    };
    for _ in 0..(seconds * 120.0) as usize {
        if act == Act::Type {
            a.strike();
        }
        a.step(1.0 / 120.0);
    }
    show(&a, pet, w, h, scale, flat != 0)
}
