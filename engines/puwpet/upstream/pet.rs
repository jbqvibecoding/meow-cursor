//! Mèo và chó. Tất cả dùng chung khung xương và động tác, khác nhau ở dáng đầu, tai, đuôi, chân và bộ lông.
use crate::math::V3;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Pet {
    #[default]
    Siamese,
    Black,
    Orange,
    Tuxedo,
    Corgi,
    Husky,
}

/// Khớp với các hằng trong cat.hlsl.
#[derive(Clone, Copy)]
enum Pattern {
    Points = 0,
    Solid = 1,
    Tabby = 2,
    Tuxedo = 3,
    Dog = 4,
}

/// Màu dạng 0xRRGGBB, theo đúng thứ tự trong cat.hlsl.
struct Coat {
    pattern: Pattern,
    base: u32,
    back: u32,
    mark: u32,
    second: u32,
    toes: u32,
    ear: u32,
    iris_top: u32,
    iris_bottom: u32,
    nose: u32,
    line: u32,
    whisker: u32,
}

/// Dáng riêng của từng loài. Tọa độ trên đầu là (ra trước, sang bên, lên trên).
pub struct Shape {
    /// Hạ thân xuống cho chân ngắn, và kéo dài lưng.
    pub drop: f32,
    pub long: f32,
    /// Hộp sọ: nửa dài, nửa rộng, nửa cao.
    pub skull: V3,
    /// Má mõm bên trái và bán kính.
    pub muzzle: (V3, f32),
    /// Có chùm lông xù ở má và ngực.
    pub furry: bool,
    /// Mõm hòa vào má nhiều hay ít.
    pub melt: f32,
    /// Mắt cách giữa mặt bao xa, cao bao nhiêu và to bao nhiêu.
    pub eye: [f32; 3],
    /// Vành tai trái: gốc và nửa rộng, chót và nửa bề dày.
    pub ear: [(V3, f32); 2],
    pub tail_length: f32,
    /// Đuôi cuộn lên lưng bao nhiêu khi đứng.
    pub curl: f32,
    /// Độ dày đuôi ở gốc, ở giữa và ở chót.
    pub tail: [f32; 3],
    /// Mũi: độ cao, nửa rộng, nửa cao, rồi độ cao của miệng.
    pub nose: [f32; 4],
    /// Lưỡi thè ra dài bao nhiêu, 0 là không thè.
    pub tongue: f32,
    /// Gốc râu giữa và chót râu giữa bên trái.
    pub whisker: [V3; 2],
}

const CAT: Shape = Shape {
    drop: 0.0,
    long: 0.0,
    skull: V3(17.4, 20.4, 18.6),
    muzzle: (V3(15.4, 2.0, -7.6), 5.2),
    furry: false,
    melt: 4.0,
    eye: [8.8, 1.4, 4.5],
    ear: [(V3(-3.0, 10.2, 4.5), 9.4), (V3(-3.5, 17.0, 30.5), 1.2)],
    tail_length: 1.0,
    curl: 0.0,
    tail: [5.0, 5.15, 3.9],
    nose: [-0.2, 0.098, 0.068, -0.38],
    tongue: 0.0,
    whisker: [V3(18.2, 6.3, -7.4), V3(11.0, 29.0, -7.9)],
};
const HUSKY: Shape = Shape {
    drop: 0.0,
    long: 2.0,
    skull: V3(18.6, 21.4, 18.4),
    muzzle: (V3(20.6, 2.7, -7.2), 5.2),
    furry: true,
    melt: 5.5,
    eye: [9.3, 2.0, 4.6],
    ear: [(V3(-3.0, 9.8, 3.5), 10.6), (V3(-3.0, 16.2, 26.6), 1.8)],
    tail_length: 0.86,
    curl: 2.4,
    tail: [6.0, 9.6, 4.0],
    nose: [-0.2, 0.165, 0.115, -0.42],
    tongue: 5.6,
    whisker: [V3(18.8, 8.2, -8.6), V3(16.5, 17.5, -10.0)],
};
/// Corgi là bộ khung Husky với chân ngắn, đuôi cụt.
const CORGI: Shape = Shape {
    drop: 8.0,
    long: 4.0,
    tail_length: 0.2,
    curl: 0.0,
    tail: [6.0, 5.8, 5.0],
    ..HUSKY
};
pub const COLORS: usize = 11;

impl Pet {
    pub const ALL: [Pet; 6] = [Pet::Siamese, Pet::Black, Pet::Orange, Pet::Tuxedo, Pet::Corgi, Pet::Husky];

    pub fn is_dog(self) -> bool {
        matches!(self, Pet::Corgi | Pet::Husky)
    }

    /// Bảng màu cho card đồ họa; số thứ tư của màu đầu là kiểu vằn.
    pub fn colors(self) -> [[f32; 4]; COLORS] {
        let c = self.coat();
        let mut out = [c.base, c.back, c.mark, c.second, c.toes, c.ear, c.iris_top, c.iris_bottom, c.nose, c.line, c.whisker]
            .map(|hex| [16, 8, 0, 24].map(|shift| ((hex >> shift & 255) as f32 / 255.0).powf(2.2)));
        out[0][3] = c.pattern as i32 as f32;
        out
    }

    pub fn shape(self) -> &'static Shape {
        match self {
            Pet::Corgi => &CORGI,
            Pet::Husky => &HUSKY,
            _ => &CAT,
        }
    }

    fn coat(self) -> Coat {
        match self {
            Pet::Siamese => Coat {
                pattern: Pattern::Points,
                base: 0xF6E8D1,
                back: 0xE4C8A4,
                mark: 0x4D342B,
                second: 0x4D342B,
                toes: 0x301E1A,
                ear: 0xC48C7E,
                iris_top: 0x2678CD,
                iris_bottom: 0x7ED6FF,
                nose: 0x78564E,
                line: 0x160C0B,
                whisker: 0xA58F80,
            },
            Pet::Black => Coat {
                pattern: Pattern::Solid,
                base: 0x35323B,
                back: 0x403C48,
                mark: 0x35323B,
                second: 0x35323B,
                toes: 0x17151A,
                ear: 0x7A5C66,
                iris_top: 0xD98A12,
                iris_bottom: 0xFFE27A,
                nose: 0x8A6B72,
                line: 0xA79BA6,
                whisker: 0xCFC6D0,
            },
            Pet::Orange => Coat {
                pattern: Pattern::Tabby,
                base: 0xF7B366,
                back: 0xEE9A45,
                mark: 0xC9651F,
                second: 0xFFF1DC,
                toes: 0xB0561A,
                ear: 0xF0A596,
                iris_top: 0x3F8F3C,
                iris_bottom: 0xC4EC7C,
                nose: 0xE98A80,
                line: 0x5A2A14,
                whisker: 0x9C6A3E,
            },
            Pet::Tuxedo => Coat {
                pattern: Pattern::Tuxedo,
                base: 0x35333C,
                back: 0x3F3C48,
                mark: 0xFBF7F0,
                second: 0xFBF7F0,
                toes: 0xB9AEA6,
                ear: 0xD79C98,
                iris_top: 0x3E9A4B,
                iris_bottom: 0xC8F58C,
                nose: 0xEE9C97,
                line: 0x85787F,
                whisker: 0xC9C0C8,
            },
            Pet::Corgi => Coat {
                pattern: Pattern::Dog,
                base: 0xEFA354,
                back: 0xDD8534,
                mark: 0xFFF9EF,
                second: 0xFFF9EF,
                toes: 0xCDB9A4,
                ear: 0xFFD0C4,
                iris_top: 0x1A100C,
                iris_bottom: 0x8A5430,
                nose: 0x2B2224,
                line: 0x33201A,
                whisker: 0x9A8170,
            },
            Pet::Husky => Coat {
                pattern: Pattern::Dog,
                base: 0x5E5E64,
                back: 0x3B3B41,
                mark: 0xFBFBFA,
                second: 0xFBFBFA,
                toes: 0xB6B6BA,
                ear: 0xF1E6E3,
                iris_top: 0x101014,
                iris_bottom: 0x6A5A52,
                nose: 0x26242A,
                line: 0x26242A,
                whisker: 0x88888E,
            },
        }
    }
}
