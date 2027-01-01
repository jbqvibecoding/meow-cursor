#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RenderStyle {
    Soft3d,
    LineArt,
}

impl Default for RenderStyle {
    fn default() -> Self {
        Self::Soft3d
    }
}

impl RenderStyle {
    pub const fn code(self) -> &'static str {
        match self {
            Self::Soft3d => "soft3d",
            Self::LineArt => "lineart",
        }
    }

    pub fn from_code(raw: &str) -> Option<Self> {
        let lower = raw.trim().to_ascii_lowercase();
        match lower.as_str() {
            "soft" | "soft3d" | "3d" | "shaded" => Some(Self::Soft3d),
            "line" | "lineart" | "outline" | "flat" | "2d" => Some(Self::LineArt),
            _ => None,
        }
    }
}

/// Built-in animal presets with exact rig proportions and colors.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PetId {
    Schnauzer,
}

impl PetId {
    pub const fn all() -> &'static [PetId] {
        &[PetId::Schnauzer]
    }

    pub const fn is_dog(self) -> bool {
        true
    }

    pub const fn label(self) -> &'static str {
        match self {
            PetId::Schnauzer => "雪纳瑞（灰白）",
        }
    }

    pub const fn slug(self) -> &'static str {
        match self {
            PetId::Schnauzer => "schnauzer",
        }
    }

    pub const fn profile(self) -> PetProfile {
        match self {
            PetId::Schnauzer => PetProfile {
                fur: [122, 126, 134],
                sticker: [246, 246, 243],
                rim: [40, 40, 44],
                eye: [34, 28, 26],
                lid: [48, 44, 42],
                pupil: Some([20, 17, 16]),
                spin: [[255, 255, 255], [64, 65, 70]],
                stripe: None,
                mouth: [164, 52, 68],
                word: "WOOF",
                head_scale: 0.94,
                head_pull: 0.85,
                skull: [18.8, 16.8, 15.8],
                thigh: 11.0,
                shin: 10.6,
                upper: 10.2,
                fore: 10.2,
                tail_n: 4,
                tail_len: 9.0,
                tail_r0: 3.6,
                tail_r1: 3.4,
                outline: 3.1,
                ear_melt: 2.2,
                eye_az: 0.50,
                eye_el: 0.24,
                eye_r: 4.3,
                eye_w: 0.95,
                spin_el: 0.99,
                spin_r: 7.2,
                spoke_l: 5.2,
                spoke_w: 3.4,
                body_pelvis: [12.0, 14.6],
                body_mid: [11.6, 14.2],
                body_chest: [13.2, 14.8],
                body_neck: [9.8, 11.4],
                leg_front: [8.8, 9.8],
                leg_back: [[9.4, 11.4], [9.2, 10.6]],
                paw: 7.8,
                foot: [5.6, 8.6, 7.2],
                furnish: Some([250, 249, 246]),
                folded_ears: true,
                muzzle: 1.0,
                tail_pom_r: 7.2,
                ink: Some([34, 34, 38]),
            },
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct PetProfile {
    pub fur: [u8; 3],
    pub sticker: [u8; 3],
    pub rim: [u8; 3],
    pub eye: [u8; 3],
    pub lid: [u8; 3],
    pub pupil: Option<[u8; 3]>,
    pub spin: [[u8; 3]; 2],
    pub stripe: Option<[u8; 3]>,
    pub mouth: [u8; 3],
    pub word: &'static str,
    pub head_scale: f32,
    pub head_pull: f32,
    pub skull: [f32; 3],
    pub thigh: f32,
    pub shin: f32,
    pub upper: f32,
    pub fore: f32,
    pub tail_n: usize,
    pub tail_len: f32,
    pub tail_r0: f32,
    pub tail_r1: f32,
    pub outline: f32,
    pub ear_melt: f32,
    pub eye_az: f32,
    pub eye_el: f32,
    pub eye_r: f32,
    pub eye_w: f32,
    pub spin_el: f32,
    pub spin_r: f32,
    pub spoke_l: f32,
    pub spoke_w: f32,
    pub body_pelvis: [f32; 2],
    pub body_mid: [f32; 2],
    pub body_chest: [f32; 2],
    pub body_neck: [f32; 2],
    pub leg_front: [f32; 2],
    pub leg_back: [[f32; 2]; 2],
    pub paw: f32,
    pub foot: [f32; 3],
    pub furnish: Option<[u8; 3]>,
    pub folded_ears: bool,
    pub muzzle: f32,
    pub tail_pom_r: f32,
    pub ink: Option<[u8; 3]>,
}
