// The picture of the 3D plush pets: Puwpet's shader (engines/puwpet/upstream/cat.hlsl, MIT) in WebGL2's language.
// It measures the distance to a skeleton of 33 tapering pieces, walks a ray to the skin and paints what it hits.
// The port keeps upstream's names, so the two files can be read side by side. What is different:
//  - the numbers of the skeleton come from a float texture. Upstream keeps them out of a constant buffer as well: some
//    drivers compile the whole shader again for every pose when they are in one, which cost it gigabytes.
//  - there are two shaders, one for the body and one for all that lies on it and around it, and each takes one sample of a
//    pixel at a time. Upstream has all of it in one. On Windows a page's shader is compiled when the program runs, and the
//    time that takes grows much faster than the shader: in one piece it was a quarter of a minute, in two it is a second.
//    That is also why paint() measures nothing again that the walk has measured already.
//  - upstream looks with fwidth whether a pixel needs more samples. Here the first sample of every pixel goes into a
//    picture of its own, and the others compare neighbours there.
(function (globalScope) {
  const VERTEX = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D Cat;
void main() {
  vec4 view = texelFetch(Cat, ivec2(119, 0), 0), box = texelFetch(Cat, ivec2(165, 0), 0);
  vec2 inv = view.z / (view.xy * .5), lo = clamp(box.xy * inv, -1., 1.), hi = clamp(box.zw * inv, -1., 1.);
  int i = gl_VertexID;
  gl_Position = vec4((i & 1) != 0 ? hi.x : lo.x, (i & 2) != 0 ? lo.y : hi.y, 0., 1.);
}`;

  // What both shaders begin with.
  const SHARED = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D Cat;    // the numbers of the skeleton, one texel each
uniform sampler2D First;  // the first sample of every pixel
uniform int pass;         // 0: every pixel; 1: the first sample, and where that is not enough a second one; 2: one more there
uniform vec2 spot;        // where in the pixel this sample is: halves of its side, from its middle

#define N(i) texelFetch(Cat, ivec2(i, 0), 0)
#define A(i) N(i)
#define B(i) N(33 + (i))
#define T(i) N(66 + (i))
#define Q(i) N(99 + (i))
#define CONES 33
// The same names as upstream; filled by begin().
vec4 H, F, L, U, D, S, Skull, Pad, Eye, Gaze, Ear0, Ear1, Ear2, clip_box, view, face;
vec4 Base, Back, Mark, Second, Toes, Inner, IrisTop, IrisBottom, Nose, Line, Whisker, snout;
vec4 sparks, dot_at, desk, hull, hair_box;
#define hair(i) N(133 + (i))
#define zzz(i) N(151 + (i))
#define charms(i) N(157 + (i))

const float SP = .3335, CP = .94275;
const vec3 KEY = vec3(-.5, -.62, .9);

float sat(float x) { return clamp(x, 0., 1.); }
vec3 sat(vec3 x) { return clamp(x, 0., 1.); }
float ss(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3. - 2. * t); }
vec3 rgb(float r, float g, float b) { return pow(vec3(r, g, b) / 255., vec3(2.2)); }
vec3 local(vec3 v) { return vec3(v.x * face.x + v.y * face.y, -v.x * face.y + v.y * face.x, v.z); }

// Where the ray goes that belongs to this pixel. uv = where that is in the picture, in units of the skeleton.
ivec2 me;
vec2 uv;
bool in_cat;
vec3 ro, dir, right, top;
void begin() {
  H = N(105); F = N(106); L = N(107); U = N(108); D = N(109); S = N(110);
  Skull = N(111); Pad = N(112); Eye = N(113); Gaze = N(114); Ear0 = N(115); Ear1 = N(116); Ear2 = N(117);
  clip_box = N(118); view = N(119); face = N(120);
  Base = N(121); Back = N(122); Mark = N(123); Second = N(124); Toes = N(125); Inner = N(126);
  IrisTop = N(127); IrisBottom = N(128); Nose = N(129); Line = N(130); Whisker = N(131); snout = N(132);
  sparks = N(154); dot_at = N(155); desk = N(156); hull = N(163); hair_box = N(164);

  // Upstream counts pixels from the top.
  me = ivec2(gl_FragCoord.xy);
  vec2 at = vec2(gl_FragCoord.x, view.y * .5 - gl_FragCoord.y) * 2. + spot;
  uv = vec2(at.x - view.x * .5, view.y * .5 - at.y) / view.z;
  in_cat = all(greaterThanEqual(uv, clip_box.xy)) && all(lessThanEqual(uv, clip_box.zw));
  dir = local(vec3(0, CP, -SP));
  right = local(vec3(1, 0, 0));
  top = local(vec3(0, SP, CP));
  ro = vec3(0, 0, 34) + right * uv.x + top * uv.y - dir * 80.;
}
// True where the neighbours look alike, so that one sample is enough. sum = that sample.
bool even(out vec4 sum) {
  sum = texelFetch(First, me, 0);
  vec4 x = texelFetch(First, me + ivec2(1, 0), 0), x0 = texelFetch(First, max(me - ivec2(1, 0), ivec2(0)), 0);
  vec4 y = texelFetch(First, me + ivec2(0, 1), 0), y0 = texelFetch(First, max(me - ivec2(0, 1), ivec2(0)), 0);
  vec4 change = max(abs(x - sum), abs(x0 - sum)) + max(abs(y - sum), abs(y0 - sum));
  return all(lessThan(change, vec4(.03)));
}
`;

  // First the body alone. Its colour and how deep it is go into one texture: for a shader that fills two at once, Direct3D's
  // compiler would be called a second time when it is first used.
  const BODY = `${SHARED}
out uvec2 skin; // the colour, eight bits for each part of it, and the depth

// What map() has found on its way, for paint(): how far it is to the body without its limbs, to the face, to the mound of the
// mouth, to the neck, to the jaw, to the hole of the open mouth and to the fur on the chest; and the ear and the tongue.
float to_core, to_face, to_mound, to_neck, to_jaw, to_hole, to_fur;
vec4 on_ear;
vec2 on_tongue;

float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }

// A tapering piece: how far away, and where along it.
vec2 cone(vec3 p, int i) {
  vec4 a = A(i), b = B(i);
  vec3 ba = b.xyz - a.xyz, pa = p - a.xyz;
  float l = max(length(ba), 1e-3), x = dot(pa, ba) / l, y = length(pa - ba * (x / l));
  float s = clamp((a.w - b.w) / l, -.95, .95);
  float t = sat((x - y * s / sqrt(1. - s * s)) / l);
  return vec2(length(vec2(x - t * l, y)) - mix(a.w, b.w, t), t);
}
vec3 in_head(vec3 p) {
  vec3 q = p - H.xyz;
  return vec3(dot(q, F.xyz), dot(q, L.xyz), dot(q, U.xyz));
}
float skull(vec3 v) {
  float d = length(v / Skull.xyz);
  return (d - 1.) * Skull.w * min(1., .55 + .45 * d);
}
vec4 ear(vec3 v) {
  vec3 q = vec3(v.x, abs(v.y), v.z) - Ear0.xyz;
  float y = dot(q, Ear1.xyz), s = sat(y / Ear1.w), r = length(q - Ear1.xyz * y) - 3.2 * s * (1. - s);
  vec2 e = vec2(-Ear0.w, Ear1.w), w = vec2(r - Ear0.w, y);
  float t = sat(dot(w, e) / dot(e, e)), side = dot(w, normalize(vec2(e.y, -e.x)));
  float d = length(w - e * t) - Ear2.w + 2.4 * ss(.26, 0., t), open = dot(q, Ear2.xyz) - .3 * Ear0.w * (1. - t);
  return vec4(smax(d, open, 1.2), t, side, open);
}
float ear_hole(vec4 e) {
  return smax(smax(e.z + Ear2.w * .6, e.w + .5, 1.5), (.1 - e.y) * Ear1.w, 4.);
}
float tuft(vec3 p, vec3 a, vec3 b, float wide, float end) {
  vec3 ba = b - a;
  float h = sat(dot(p - a, ba) / dot(ba, ba));
  return length(p - a - ba * h) - mix(wide, end, h * h);
}
float cheek_fur(vec3 v) {
  v.y = abs(v.y);
  float d = tuft(v, vec3(1, 15, -2), vec3(-1, 27, -7), 6., .7);
  d = min(d, tuft(v, vec3(3, 13.5, -7), vec3(2, 24, -14.5), 6., .7));
  return min(d, tuft(v, vec3(5, 9.5, -10), vec3(6, 16.5, -20), 6., .7));
}
float chest_fur(vec3 p) {
  vec4 b = B(3);
  vec3 q = p - b.xyz, v = vec3(dot(q, cross(S.xyz, D.xyz)), abs(dot(q, S.xyz)), dot(q, D.xyz));
  float r = b.w;
  float d = tuft(v, vec3(r - 5.5, 4.2, 4), vec3(r - 1.2, 7, -7.5), 6.4, 1.8);
  return min(d, tuft(v, vec3(r - 6.5, 0, 0), vec3(r - 2.2, 0, -13), 6.8, 2.4));
}
vec3 at_mouth(vec3 v) { return v - vec3(Pad.x + Pad.w, 0., snout.w * 20.); }
float low_lip() { return .3 - (Base.w > 3.5 ? 5.8 : 4.8) * F.w; }
float jaw(vec3 m) {
  bool dog = Base.w > 3.5;
  vec3 hinge = dog ? vec3(-17, 0, -4) : vec3(-12, 0, -1);
  vec3 ba = vec3(dog ? -4.4 - 2.4 * F.w : -3. - 1.8 * F.w, 0., low_lip() - (dog ? 1.9 : 1.)) - hinge;
  m.y = max(abs(m.y) - 1.7, 0.);
  float h = sat(dot(m - hinge, ba) / dot(ba, ba));
  return length(m - hinge - ba * h) - (dog ? mix(5.5, 2.5, h) : mix(3., 1.5, h));
}
float hollow(vec3 m) {
  m.z -= .045 * m.y * m.y;
  vec3 size = vec3(5.5, Base.w > 3.5 ? 4.4 + .6 * F.w : 2.4 + 1.2 * F.w, .15 - low_lip() * .5);
  return (length((m - vec3(-.5, 0., .3 - size.z)) / size) - 1.) * min(size.y, size.z);
}
vec2 tongue(vec3 m) {
  float lip = low_lip();
  vec2 a = vec2(-6., lip + 1.5), b = vec2(.3 - 2. * F.w, lip + .55), c = vec2(-.1 - 2. * F.w, lip - .72 * L.w);
  vec2 q = m.xz, ab = b - a, bc = c - b;
  float s = sat(dot(q - a, ab) / dot(ab, ab)), t = sat(dot(q - b, bc) / dot(bc, bc));
  float wide = 2.5 * sqrt(max(1. - t * t * t, .01)), side = max(abs(m.y) - wide, 0.), dip = .3 * ss(1.4, 0., abs(m.y));
  float over = length(vec2(length(q - a - ab * s), side)), down = length(vec2(length(q - b - bc * t), side));
  return vec2(smin(over, down, 2.2) - .85 + dip * .5, over < down ? s * .4 : .4 + .6 * t);
}
float muzzle(vec3 v) {
  float y = abs(v.y) - Pad.y;
  if (Base.w > 3.5) {
    vec3 q = vec3(v.x, max(y, 0.), v.z), a = vec3(10, 0, -6.8), ba = vec3(Pad.x, 0., Pad.z) - a;
    float h = sat(dot(q - a, ba) / dot(ba, ba));
    return smin(length(q - a - ba * h) - mix(8.4, Pad.w, h), length(q - vec3(Pad.x - .8, 0., Pad.z - 3.6)) - 3.8, 2.);
  }
  float d = length(vec3(v.x - Pad.x, y * (y < 0. ? .3 : 1.), v.z - Pad.z)) - Pad.w;
  d = smin(d, length(v - Pad.xyz * vec3(1, 0, 1) - vec3(-.2, 0, -2.2)) - 3.5, 2.4);
  return smin(d, tuft(v, vec3(13.4, 0, -.2), vec3(Pad.x + 4., 0., Pad.z + 3.4), 3.4, 1.9), 2.6);
}
float socket(vec3 v) {
  vec3 q = vec3(v.x, abs(v.y), v.z) - Eye.xyz;
  vec2 size = 1.13 * Eye.w * vec2(1., Gaze.z);
  float e = (length(vec2(q.y * Gaze.x - q.x * Gaze.y, q.z) / size) - 1.) * size.y;
  return max(e, -1.2 - q.x * Gaze.x - q.y * Gaze.y);
}
float face_at(vec3 v, float sk) {
  if (D.w <= 0.) sk = smax(smin(sk, length(v - vec3(3, 0, 5.4)) - 12.6, 3.), 8. - length(v - vec3(24.8, 0, -.6)), 4.5);
  to_mound = muzzle(v);
  float d = smin(sk, to_mound, U.w);
  if (D.w > 0.) d = smin(d, cheek_fur(v), 2.);
  if (Gaze.z > 0.) d = smax(d, -socket(v), .5);
  return d;
}
float core(vec3 p) {
  float d = 1e3;
  for (int i = 0; i < 5; i++) {
    float c = cone(p, i).x;
    d = smin(d, c, i < 4 ? 5. : 10.);
    to_neck = i < 4 ? c : min(to_neck, c);
  }
  vec3 v = in_head(p);
  float h = skull(v);
  on_ear = ear(v);
  if (h > 24.) { // the skull says enough about the face from here
    to_face = h;
    h -= 11.;
  } else {
    to_face = face_at(v, h);
    h = smax(to_face, -ear_hole(on_ear), 1.8);
  }
  h = smin(h, on_ear.x, 2.4);
  if (D.w > 0. || Base.w > 3.5) to_fur = chest_fur(p);
  if (D.w > 0.) d = smin(d, to_fur, 1.6);
  d = smin(d, h, D.w > 0. ? 3. : 6.);
  if (F.w > 0. && h < 24.) {
    vec3 m = at_mouth(v);
    to_jaw = jaw(m);
    to_hole = hollow(m);
    d = smax(smin(d, to_jaw, D.w > 0. ? 4. : 1.6), -to_hole, .8);
    if (L.w > 0.) {
      on_tongue = tongue(m);
      d = min(d, on_tongue.x);
    }
  }
  return d;
}
float map(vec3 p) {
  vec4 ball = Q(5);
  float d = length(p - ball.xyz) - ball.w;
  to_face = to_mound = to_neck = to_jaw = to_hole = to_fur = on_tongue.x = 1e3;
  on_ear = vec4(1e4, 0, 0, 1e3);
  if (d < 14.) d = core(p);
  to_core = d;
  // Thighs, shoulders and the root of the tail first, then what hangs on those that are near.
  int close = 0;
  for (int j = 0; j < 5; j++) {
    vec4 q = Q(j);
    if (length(p - q.xyz) - q.w < max(d, 0.) + 11.) {
      close |= 1 << j;
      d = smin(d, cone(p, j < 4 ? 5 + j * 3 : 17).x, j < 4 ? 10. : 7.);
    }
  }
  for (int k = 0; k < 4; k++) {
    if ((close & (1 << k)) != 0) d = smin(d, smin(cone(p, 6 + k * 3).x, cone(p, 7 + k * 3).x, 2.), 2.2);
  }
  if ((close & 16) != 0) {
    float tail = 1e3;
    for (int i = 18; i < CONES; i++) tail = min(tail, cone(p, i).x);
    d = smin(d, tail, 1.5);
  }
  return d;
}
vec2 limb(vec3 p, int j) {
  int s = j < 4 ? 5 + j * 3 : 17, e = j < 4 ? s + 3 : CONES;
  float d = 1e3, sum = 0., t = 0.;
  for (int i = s; i < e; i++) {
    vec2 c = cone(p, i);
    float w = exp2(-max(c.x, -8.));
    vec4 along = T(i);
    d = min(d, c.x);
    t += w * mix(along.x, along.y, c.y);
    sum += w;
  }
  return vec2(d, t / max(sum, 1e-20));
}

float band(float x) { return ss(.26, .12, abs(fract(x) - .5)); }
float blob(vec2 p, float r) { return ss(r + .08, r - .08, length(p)); }
float lip(float l) { l = abs(l); return snout.w + 1.1 * l * l - .055 * sin(3.1416 * min(l / .27, 1.)); }

vec3 paint(vec3 p, vec3 n) {
  int kind = int(Base.w); // 0 points, 1 plain, 2 stripes, 3 white patches, 4 dog
  float aa = 1.2 / view.z, c = to_core, m = 0., own = 0., groove = 0.;
  for (int j = 0; j < 5; j++) {
    vec4 q5 = Q(j);
    if (length(p - q5.xyz) - q5.w > c + 3.5) continue;
    vec2 b = limb(p, j);
    float w = ss(3., -3., b.x - c), y = b.y, k = 0.;
    bool leg = j < 4;
    if (kind == 0) k = leg ? ss(.42, .8, y) : ss(.02, .2, y);
    else if (kind == 2) k = leg ? band(y * 5.) * ss(.35, .5, y) * ss(.86, .8, y) : max(band(y * 6.), ss(.86, .92, y));
    else if (kind == 3) k = leg ? ss(.66, .76, y) : ss(.84, .9, y);
    else if (kind == 4) k = leg ? ss(.2, .4, y) : ss(.6, .8, y);
    m = max(m, w * k);
    own = max(own, w);
    if (leg && y > .8) { // the grooves between the toes
      int q = 7 + j * 3;
      vec3 bq = B(q).xyz, v = p - bq, f = normalize(bq - A(q).xyz);
      groove = max(groove, (1. - ss(.12, .42, abs(abs(dot(v, S.xyz)) - 1.75))) * ss(1.4, 3.2, dot(v, f)) * ss(3.4, 1.2, dot(v, D.xyz)) * w);
    }
  }
  vec3 v = in_head(p);
  vec4 e = on_ear;
  float f = v.x / 20., l = v.y / 20., u = v.z / 20.;
  float in_ear = ss(1.4, -1.4, e.x - to_face) * (1. - own);
  float hd = ss(2.5, -1., min(to_face, to_jaw) - to_neck - 1.) * (1. - own);
  float mound = ss(2., .4, to_mound) * hd;
  float up = dot(n, D.xyz), side = dot(n, S.xyz), dark = 0.;
  vec3 col = mix(Base.rgb, Back.rgb, .55 * ss(.1, .95, up) * (1. - hd));
  if (kind == 0) {
    m = max(m, (1. - ss(.36, .92, length(vec2(l * 1.02, (u + .2) * .94)))) * ss(.05, .42, f) * hd);
    m = max(m, in_ear * ss(.14, .4, e.y));
  } else if (kind > 1) {
    float s = 0., sum = 0., torso = (1. - own) * (1. - hd);
    for (int i = 0; i < 4; i++) {
      vec2 b = cone(p, i);
      float w = exp2(-max(b.x, -8.));
      s += w * (float(i) + b.y) / 4.;
      sum += w;
    }
    s /= max(sum, 1e-20);
    if (kind == 2) {
      m = max(m, band(s * 5. + .15) * ss(-.45, .25, up) * torso);
      float brow = ss(.1, .04, abs(abs(l) - .3)) * ss(.28, .42, u) + ss(.1, .04, abs(l)) * ss(.36, .5, u);
      float cheek = ss(.07, .03, abs(abs(u + .2) - .13)) * ss(.62, .78, abs(l)) * ss(-.3, 0., f);
      m = max(m, sat(brow * ss(.1, -.35, -f) + cheek) * hd);
      dark = ss(1.12, .86, length(vec2(l / .48, (u + .46) / .28))) * ss(.3, .6, f) * mound;
    } else if (kind == 3) {
      float white = blob(vec2(l, u + .46) * 1.5, .44) * mound, blaze = ss(.1 + max(0., -u) * .3, .02, abs(l)) * ss(.55, .3, u);
      m = max(m, max(white, blaze * hd) * ss(.2, .45, f));
      m = max(m, max(ss(.3, .55, dot(n, cross(S.xyz, D.xyz)) - side * side * .9) * ss(.4, .7, s), ss(-.45, -.75, up) * ss(.95, .8, s)) * torso);
    } else {
      float jag = .05 * abs(fract(l * 5.) - .5) * ss(.5, .7, abs(l));
      float cheeks = ss(1.05, .95, length(vec2(l / 1.3, max(0., u + .42 + jag) / .47)));
      float wide = .05 + .5 * max(0., .06 - u) + .16 * max(0., u - .3);
      float blaze = ss(wide + .05, wide - .03, abs(l)) * ss(.95, .75, u);
      float front = max(ss(.05, .45, dot(n, cross(S.xyz, D.xyz)) * ss(.3, .8, s) - up), ss(1.6, .4, to_fur - c));
      m = max(m, sat(max(cheeks, blaze) * ss(-.3, -.1, f) * hd + front * torso));
    }
  }
  col = mix(mix(mix(col, Mark.rgb, m), Second.rgb, dark), Toes.rgb, groove * .75);
  col = mix(col, Inner.rgb * 1.35, ss(-.1, -.6, e.z / Ear2.w) * ss(.97, .75, e.y) * max(in_ear * ss(.4, -.4, e.w), ss(0., -1.6, e.w) * ss(0., .06, e.y)) * (1. - own));

  if (hd > .4 && f > .1) {
    float px = aa / 20. * 1.4;
    float my = u - snout.w, shut = ss(.3, .05, F.w);
    float mouth = (1. - ss(.008, .008 + px * 1.6, abs(l))) * ss(snout.x - snout.z + .007, snout.x - snout.z - .003, u) * ss(snout.w - .01, snout.w + .01, u);
    if (Base.w > 3.5) {
      mouth = max(mouth, (1. - ss(.012, .012 + px * 1.6, abs(u - lip(l)))) * ss(.31, .29, abs(l)) * shut);
    } else {
      col *= 1. + .22 * ss(1., .2, length(vec2(l / .46, (u + .4) / .32)));
      float arc = abs(length(vec2(abs(l) - .078, my - .018)) - .078);
      mouth = max(mouth, (1. - ss(.01, .01 + px * 1.6, arc)) * ss(.03, 0., my) * shut);
      vec2 nn = vec2(l, u - snout.x) / snout.yz;
      col = mix(col, Nose.rgb * mix(.45, 1., ss(-.6, .9, nn.y)), ss(1. + px * 1.2 / snout.y, 1., length(vec2(nn.x * (1. + .38 * max(0., -nn.y)), nn.y))));
    }
    col = mix(col, Line.rgb, mouth * .9);
    if (F.w > 0.) {
      vec3 b = at_mouth(v);
      float low = b.z / low_lip();
      vec3 inside = mix(rgb(120., 34., 46.), rgb(244., 128., 142.), L.w > 0. ? 0. : ss(.45, .62, low - .02 * b.y * b.y));
      col = mix(col, inside, ss(.55, .2, to_hole));
      if (L.w > 0.) {
        vec2 lick = on_tongue;
        vec3 pink = mix(rgb(236., 112., 128.), rgb(252., 134., 148.), ss(.1, .6, lick.y));
        col = mix(col, pink * mix(.8, 1., ss(.1, .7, abs(b.y))), ss(.4, .15, lick.x));
      }
    }
  }
  return col;
}

// Walking the ray to the skin, looking around there for the light, and a last look at the skin itself share the one place
// that calls map(), so the compiled shader stays small.
vec4 body(out float depth) {
  float near = clamp(.12 / view.z, .02, .1), dm = 1e3, tm = 20.;
  vec3 oc = ro - hull.xyz;
  float hb = dot(oc, dir), disc = hb * hb - (dot(oc, oc) - hull.w * hull.w);
  float t = 20., t_end = -1.;
  if (disc > 0.) t_end = min(155., -hb + sqrt(disc));
  int stage = t > t_end ? 2 : 0, stp = 0; // 0: on the way, 1: looking around, 2: done
  float cov = 0., ao = 0.;
  vec3 p = vec3(0), n = vec3(0);
  depth = 1e3;

  for (int iter = 0; iter < 137; iter++) {
    if (stage == 2) break;
    vec3 q, e = vec3(0);
    if (stage == 0) {
      q = ro + dir * t;
    } else {
      e = .5773 * (2. * vec3(float(((stp + 3) >> 1) & 1), float((stp >> 1) & 1), float(stp & 1)) - 1.);
      q = stp < 4 ? p + e * .24 : p + n * (stp == 4 ? 6. : stp == 5 ? 2.2 : 0.);
    }

    float d = map(q);

    if (stage == 0) {
      if (d < dm) { dm = d; tm = t; }
      stp++;
      if (d < near || stp >= 128) t = t_end + 1.;
      else t += d * .96;
      if (t > t_end) {
        depth = dm <= near ? tm : 1e3;
        cov = dm <= near ? 1. : sat(.75 - dm * view.z);
        p = ro + dir * tm;
        stage = cov > 0. ? 1 : 2;
        stp = 0;
      }
    } else {
      if (stp < 4) n += e * d;
      if (stp == 3) n = normalize(n);
      if (stp == 4) ao += sat(d / 6.) * .55;
      if (stp == 5) ao += sat(d / 2.2) * .45;
      if (stp == 6) stage = 2;
      stp++;
    }
  }
  if (cov <= 0.) return vec4(0);

  vec3 key = normalize(local(KEY));
  vec3 col = paint(p, n);
  float nk = dot(n, key), sky = n.z * .5 + .5, rim = pow(sat(1. + dot(n, dir)), 3.);
  if (view.w < .5) {
    vec3 light = vec3(1, .965, .91) * (.7 * sat(nk * .5 + .5)) + vec3(.40, .44, .53) * (.3 + .7 * sky) * ao;
    light *= mix(vec3(.74, .64, .60), vec3(1), ao);
    col = col * light + (col * .7 + .05) * rim * .3 * sky * ao;
  } else {
    float lit = min(ss(-.1, -.02, nk), mix(.35, 1., ss(.22, .52, ao)));
    col *= mix(vec3(.76, .69, .70), vec3(1), lit);
  }
  col = pow(sat(col), vec3(1. / 2.2));
  return vec4(col * cov, cov);
}

void main() {
  vec4 colour = vec4(0), sum;
  float depth = 1e3;
  begin();
  if (in_cat && (pass == 0 || !even(sum))) colour = body(depth);
  uvec4 c = uvec4(colour * 255. + .5);
  skin = uvec2(c.r | c.g << 8 | c.b << 16 | c.a << 24, floatBitsToUint(depth));
}`;

  // Then all that lies on it and around it: shadow, eyes, nose, whiskers, the keyboard, hearts and other signs.
  const REST = `${SHARED}
uniform highp usampler2D Skin; // the body at this sample
out vec4 colour;

vec2 seg_shadow(vec2 p, vec4 a, vec4 b, vec2 lean) {
  float ha = max(a.z, 0.), hb = max(b.z, 0.);
  vec2 pa = a.xy - lean * ha, pb = b.xy - lean * hb;
  vec2 ba = pb - pa;
  float t = sat(dot(p - pa, ba) / max(dot(ba, ba), 1e-4));
  return vec2(length(p - pa - ba * t) - mix(a.w, b.w, t), mix(ha, hb, t));
}
float ground_shadow(vec3 g) {
  vec2 lean = local(vec3(-.5, -.1, 1)).xy;
  vec2 p = g.xy;
  float thrown = 0., contact = 0.;
  for (int i = 0; i < 5; i++) {
    vec4 a = A(i), b = B(i);
    vec2 s = seg_shadow(p, a, b, lean);
    float soft = 3. + s.y * .09;
    thrown = max(thrown, ss(soft, -soft, s.x));
    if (i < 4) {
      vec2 c = seg_shadow(p, a, b, vec2(0));
      contact = max(contact, ss(9., -6., c.x) * ss(18., 4., c.y));
    }
  }
  vec2 hd = seg_shadow(p, B(4), vec4(H.xyz, Skull.w), lean);
  float sh = 3. + hd.y * .09;
  thrown = max(thrown, ss(sh, -sh, hd.x));
  for (int j = 0; j < 4; j++) {
    int s0 = 5 + j * 3;
    vec4 knee = B(s0), ankle = B(s0 + 1), toe = B(s0 + 2);
    vec2 u = seg_shadow(p, A(s0), knee, lean);
    vec2 l = seg_shadow(p, knee, toe, lean);
    float su = 3. + u.y * .09, sl = 3. + l.y * .09;
    thrown = max(thrown, max(ss(su, -su, u.x), ss(sl, -sl, l.x)));
    vec2 c = seg_shadow(p, ankle, toe, vec2(0));
    contact = max(contact, ss(9., -6., c.x) * ss(16., 4., c.y));
  }
  for (int k = 0; k < 4; k++) {
    vec2 tl = seg_shadow(p, A(17 + k * 4), B(20 + k * 4), lean);
    float st = 3. + tl.y * .09;
    thrown = max(thrown, ss(st, -st, tl.x));
  }
  float x = dot(g, local(vec3(1, 0, 0)));
  return max(.3 * contact, .2 * thrown * ss(73., 58., x));
}

bool bead(vec3 q, vec3 dir, vec3 x, vec3 y, vec3 z, vec3 size, out vec3 at, out float t) {
  vec3 a = vec3(dot(q, x), dot(q, y), dot(q, z)) / size, b = vec3(dot(dir, x), dot(dir, y), dot(dir, z)) / size;
  float bb = dot(b, b), ab = dot(a, b), root = ab * ab - bb * (dot(a, a) - 1.);
  t = (-ab - sqrt(max(root, 0.))) / bb;
  at = a + b * t;
  return root > 0.;
}

vec4 eyes(vec4 pixel, float depth) {
  float fw = 1.68 / (Eye.w * view.z), open = face.z, big = Eye.w * 1.27;
  int mode = int(face.w);
  for (int i = 0; i < 2; i++) {
    float s = float(i * 2 - 1);
    vec3 o = F.xyz * Gaze.x + L.xyz * (Gaze.y * s), w = L.xyz * (Gaze.x * s) - F.xyz * Gaze.y;
    vec3 q = ro - H.xyz - F.xyz * Eye.x - L.xyz * (Eye.y * s) - U.xyz * Eye.z + o * 1.6;
    vec3 at;
    float t;
    if (!bead(q, dir, o, w, U.xyz, vec3(2.6, big, big), at, t)) continue;
    float seen = ss(2., 1.2, t - depth) * ss(7., 5., depth - t) * ss(0., .1, at.x) * ss(-.02, -.2, dot(dir, o));
    if (seen <= 0.) continue;
    float x = at.y * big / Eye.w, y = at.z * big / Eye.w;
    bool dog = Base.w > 3.5, dark = dog && Base.r < .2;
    vec3 col = dark ? Toes.rgb : Line.rgb;
    float alpha;
    if (mode == 1 || mode == 2 || open < .3) {
      float v = mode == 2 ? -y : y;
      alpha = (1. - ss(.1, .1 + fw, abs(length(vec2(x, v - .6)) - 1.))) * ss(.14, 0., v);
    } else if (mode == 3) { // dizzy spirals
      float r = length(vec2(x, y)), turn = atan(y, x) / 6.28318 * s + fract(face.w) * 4.;
      alpha = ss(1.13 + fw, 1.13, r);
      col = mix(rgb(22., 13., 12.), rgb(236., 246., 252.), ss(1. + fw, 1., r));
      col = mix(col, rgb(38., 98., 170.), ss(1. + fw, 1., r) * ss(.38, .38 + fw * 2., abs(fract(r * 1.7 - turn) - .5) * 2.));
    } else {
      vec3 v = -vec3(dot(dir, w), dot(dir, U.xyz), dot(dir, o));
      vec2 e = vec2(dog ? x * 1.08 : x, y / open);
      float r = length(e);
      float tiny = ss(.16, .36, fw), fine = ss(.34, .12, fw);
      vec2 lit = vec2(-.66 * s, .75);
      vec2 deep = e - v.xy / max(v.z, .45) * .1 * sat(1. - r * r);
      float far = length(deep), turn = atan(deep.y, deep.x);
      col = mix(IrisTop.rgb, IrisBottom.rgb, dog ? ss(.8, -.7, deep.y) : ss(.8, -.85, deep.y));
      col *= 1. + .9 * ss(-.1, 1., dot(deep, -lit)) * ss(.45, .8, far) + .12 * tiny;
      col *= 1. + .05 * fine * ss(.3, .55, far) * ss(1., .8, far) * (sin(turn * 23. + sin(turn * 7.) * 2.) * .6 + sin(turn * 41.) * .4);
      col *= mix(1., .45, ss(dog ? .7 : .8, 1.02, r) * (1. - tiny));
      vec3 iris = col;
      float hole = dog ? mix(.67, .6, tiny) : .76;
      col = mix(col, rgb(9., 8., 12.), ss(1.05 + fw * .6 / hole, .95 - fw * .4 / hole, far / hole));
      col *= mix(1., mix(.42, .7, tiny), ss(.15, 1., e.y + .12 * x * x)) * mix(.72, 1.08, sat(dot(normalize(vec3(e * .75, 1)), vec3(-.4 * s, .7, .6)) * .7 + .4));
      col += (iris * .5 + vec3(.03, .035, .045)) * ss(.45, 1., r) * ss(-.1, .9, dot(e, lit)) * open;
      col += vec3(.028, .036, .05) * ss(-.02, .5, e.y + .22 * e.x * e.x) * ss(1., .8, r) * open * (1. - tiny);
      vec2 upper = mix(vec2(-.27, .31), vec2(-.24, .3), tiny), lower = vec2(.29, -.35), flip = vec2(s, 1.);
      float soft = fw * .38 + .035, r1 = mix(.33, .36, tiny), r2 = .17;
      float shine = max(ss(r1 + soft, r1 - soft, length(e - upper * flip)), .92 * ss(r2 + soft, r2 - soft, length(e - lower * flip)) * ss(.25, .21, fw));
      col = mix(col, vec3(1, .99, .97), open * shine);
      if (dog) {
        alpha = ss(1. + fw, 1., r);
        float shade = dark ? .85 * ss(1.24, 1.08, r) : .38 * ss(1.26, .95, r);
        col = mix(dark ? Mark.rgb * .62 : vec3(0), col, alpha / max(alpha + shade * (1. - alpha), 1e-3));
        alpha += shade * (1. - alpha);
      } else {
        alpha = ss(1.13 + fw, 1.13, r);
        col = mix(rgb(22., 13., 12.), col, ss(1.045 + fw, 1., length(e + vec2(0, .05))));
      }
    }
    pixel = mix(pixel, vec4(pow(sat(col), vec3(1. / 2.2)), 1), alpha * seen);
  }
  return pixel;
}

vec4 snout_beads(vec4 pixel, float depth) {
  vec3 q = ro - H.xyz, at;
  float t;
  if (bead(q - F.xyz * (Pad.x + Pad.w * .8) - U.xyz * (snout.x * 20.), dir, F.xyz, L.xyz, U.xyz, vec3(2., snout.yz * 20.), at, t)) {
    vec3 col = mix(Nose.rgb * mix(.5, 1.3, ss(-.6, .9, at.z)), vec3(1), .75 * ss(.34, .16, length(at.yz * vec2(1, 1.5) - vec2(.12, .75))));
    pixel = mix(pixel, vec4(pow(sat(col), vec3(1. / 2.2)), 1), ss(1.6, .8, t - depth));
  }
  return pixel;
}

const vec3 KEYBOARD = vec3(8.5, 23, 1.5);
float keyboard_at(vec3 p) {
  vec3 q = abs(p) - KEYBOARD + 1.2;
  return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - 1.2;
}
vec4 keyboard(vec4 pixel, float depth) {
  vec3 g = ro - dir * (ro.z / dir.z) - vec3(desk.y, 0, 0);
  vec2 rim = abs(g.xy) - KEYBOARD.xy * desk.x + 2.;
  pixel.a += (1. - pixel.a) * .3 * ss(4., -2., length(max(rim, 0.)) + min(max(rim.x, rim.y), 0.) - 2.) * desk.x;

  float s = sin(.32), c = cos(.32);
  vec3 x = vec3(c, 0, -s), z = vec3(s, 0, c), q = (ro - vec3(desk.y, 0, 4.3 * desk.x)) / desk.x;
  vec3 o = vec3(dot(q, x), q.y, dot(q, z)), v = vec3(dot(dir, x), dir.y, dot(dir, z));
  vec3 kbox = KEYBOARD + .15;
  vec3 inv_v = 1. / mix(v, mix(vec3(1e-6), vec3(-1e-6), lessThan(v, vec3(0))), lessThan(abs(v), vec3(1e-6)));
  vec3 t0 = (-kbox - o) * inv_v, t1 = (kbox - o) * inv_v;
  float t_near = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), min(t0.z, t1.z));
  float t_far = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), max(t0.z, t1.z));
  if (t_far < max(t_near, 0.) || (pixel.a >= .999 && t_near * desk.x >= depth)) return pixel;
  float t = max(-dot(o, v) - 20., 0.), d = 1.;
  for (int i = 0; i < 24; i++) {
    if (d <= .02 || t >= 200.) break;
    d = keyboard_at(o + v * t);
    t += d;
  }
  if (d > .1) return pixel;
  vec3 p = o + v * t, col = rgb(74., 66., 88.);
  if (p.z > KEYBOARD.z - .3) {
    vec2 cell = vec2((p.x + 7.4) / 3.7, (p.y + 21.45) / 3.9);
    vec2 id = floor(cell), at = fract(cell) - .5;
    float wide = 0.;
    if (id.x == 0. && id.y > 2. && id.y < 8.) {
      at.y = cell.y - 5.5;
      wide = 2.;
    }
    if (cell.x > 0. && cell.y > 0. && cell.x < 4. && cell.y < 11.) {
      float soft = .3 / (view.z * desk.x), e = max(abs(at.x) - .38, abs(at.y) - .4 - wide);
      vec3 cap = rgb(250., 244., 236.);
      if (id.x == 0. && wide > 0.) cap = rgb(255., 176., 186.);
      else if (id.x == 3. && id.y == 0.) cap = rgb(134., 200., 240.);
      else if (id.x == 1. && id.y == 10.) cap = rgb(255., 214., 120.);
      col = mix(col, cap, ss(soft * .5, -soft * .5, e));
    }
  } else {
    col *= .72;
  }
  vec4 board = vec4(pow(col, vec3(1. / 2.2)), 1);
  return t * desk.x < depth ? board : pixel + board * (1. - pixel.a);
}

vec4 pet() {
  uvec4 skin = texelFetch(Skin, me, 0);
  vec4 pixel = vec4(skin.xxxx >> uvec4(0, 8, 16, 24) & 255u) / 255.;
  float depth = uintBitsToFloat(skin.y), a = 0.;
  vec3 mid = vec3(0, 0, 34);
  if (in_cat) {
    vec3 g = ro + dir * (-ro.z / dir.z);
    if (pixel.a < 1. && dot(g, local(vec3(0, 1, 0))) < H.w) pixel.a += ground_shadow(g) * (1. - pixel.a);
    pixel = eyes(pixel, depth);
    if (Base.w > 3.5) pixel = snout_beads(pixel, depth);
  }
  if (desk.x > 0.) pixel = keyboard(pixel, depth);
  if (in_cat && all(greaterThanEqual(uv, hair_box.xy)) && all(lessThanEqual(uv, hair_box.zw))) {
    for (int i = 0; i < 6; i++) {
      vec3 p0 = hair(i * 3).xyz - mid, p1 = hair(i * 3 + 1).xyz - mid, p2 = hair(i * 3 + 2).xyz - mid, from = p0;
      vec3 bend = 2. * p1 - (p0 + p2) * .5;
      for (int j = 1; j <= 6; j++) {
        float s = float(j) / 6.;
        vec3 to = mix(mix(p0, bend, s), mix(bend, p2, s), s);
        vec2 q = vec2(dot(from, right), dot(from, top)), e = vec2(dot(to, right), dot(to, top)) - q;
        float h = sat(dot(uv - q, e) / max(dot(e, e), 1e-4)), along = (float(j) - 1. + h) / 6.;
        float wide = max(.34 * (1. - .6 * along) * view.z, .62);
        float cover = sat(wide + .5 - length(uv - q - e * h) * view.z) * (1. - .45 * along * along);
        if (80. + dot(mix(from, to, h), dir) < depth + 1.2) a = max(a, cover);
        from = to;
      }
    }
  }
  return mix(pixel, vec4(pow(Whisker.rgb, vec3(1. / 2.2)), 1), a);
}

float stroke(vec2 p, vec2 a, vec2 b) {
  vec2 e = b - a;
  return length(p - a - e * sat(dot(p - a, e) / dot(e, e)));
}
vec4 ink(vec4 pixel, float d, float wide, float rim, float alpha) {
  float a = sat(wide + rim + .5 - d) * alpha;
  return pixel * (1. - a) + vec4(mix(vec3(1), vec3(.24, .19, .26), sat(wide + .5 - d)) * a, a);
}
float heart_at(vec2 p) {
  p = vec2(abs(p.x) * .6, p.y * .6 + .55);
  if (p.x + p.y > 1.) return (length(p - vec2(.25, .75)) - .35355) / .6;
  vec2 a = p - vec2(0, 1), b = p - .5 * max(p.x + p.y, 0.);
  return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y) / .6;
}
float star_at(vec2 p) {
  const vec2 k = vec2(.809017, -.587785);
  p.x = abs(p.x);
  p -= 2. * max(dot(k, p), 0.) * k;
  p -= 2. * max(dot(vec2(-k.x, k.y), p), 0.) * vec2(-k.x, k.y);
  p = vec2(abs(p.x), p.y - 1.);
  vec2 e = .5 * vec2(-k.y, k.x) - vec2(0, 1);
  return length(p - e * sat(dot(p, e) / dot(e, e))) * sign(p.y * e.x - p.x * e.y);
}

vec4 shade() {
  vec4 pixel = pet();
  for (int n = 0; n < 6; n++) {
    vec4 one = charms(n);
    if (one.w == 0.) continue;
    bool star = desk.z > 0.;
    float r = max(one.z * view.z, star ? 6.8 : 7.2), rim = max(.55 * view.z, 1.1);
    vec2 p = (uv - one.xy) * view.z / r;
    if (dot(p, p) > 3.) continue;
    float turn = star ? .35 * sin(one.x * .3) : 0., s = sin(turn), c = cos(turn);
    p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    float d = (star ? star_at(p) : heart_at(p)) * r, a = sat(rim + .5 - d) * abs(one.w);
    vec3 fill = star ? vec3(1, .8, .25) : vec3(.95, .33, .44), edge = star ? vec3(.55, .33, .08) : vec3(.59, .13, .24);
    if (!star && r > 12.) fill = mix(fill, vec3(1, .92, .93), sat(.5 - (length(p - vec2(-.42, .38)) - .17) * r));
    vec4 dab = vec4(mix(edge, fill, sat(.5 - d)) * a, a);
    pixel = one.w < 0. ? pixel + dab * (1. - pixel.a) : pixel * (1. - a) + dab;
  }
  if (dot_at.z > 0.) {
    float d = length(uv - dot_at.xy) - dot_at.z;
    float a = sat(.5 - (d - dot_at.w) * view.z);
    pixel += vec4(vec3((1. - sat(.5 - d * view.z)) * a), a) * (1. - pixel.a);
  }
  for (int i = 0; i < 3; i++) {
    vec4 z = zzz(i);
    if (z.w <= 0.) continue;
    vec2 p = (uv - z.xy) / z.z, c = vec2(.36, .42);
    p = vec2(p.x + p.y * .12, p.y - p.x * .12);
    float d = min(min(stroke(p, vec2(-c.x, c.y), c), stroke(p, c, -c)), stroke(p, -c, vec2(c.x, -c.y))) * z.z * view.z;
    pixel = ink(pixel, d, max(.1 * z.z * view.z, .7), max(.09 * z.z * view.z, .9), z.w);
  }
  if (sparks.z > 0.) {
    float d = 1e3, near = 11. + 7. * sparks.z, far = near + 6.5 * (1. - .6 * sparks.z);
    for (int j = 0; j < 5; j++) {
      float turn = sparks.w + (float(j) - 2.) * .46, s = sin(turn), c = cos(turn);
      d = min(d, stroke(uv - sparks.xy, vec2(c, s) * near, vec2(c, s) * far));
    }
    pixel = ink(pixel, d * view.z, max(.85 * view.z, .7), max(.7 * view.z, .8), ss(1., .45, sparks.z));
  }
  return pixel;
}

// shade() may stand here once only: every call is a copy of the whole shader.
void main() {
  vec4 sum = vec4(0);
  begin();
  bool enough = pass > 0 && even(sum);
  if (pass != 1) sum = vec4(0);
  colour = sum;
  if (!enough) colour = (sum + shade()) * (pass == 0 ? 1. : .25);
}`;

  const NUMBERS = 166; // texels the shader reads
  const FINE = 3; // about so many samples a pixel takes with smooth edges
  const SPOTS = [[-0.5, -0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, 0.5]]; // where they are

  // One drawing surface for all plush pets of a page. draw() gives a canvas and where in it the picture is.
  // Where the graphics card is slow, or the processor does its work because there is none, a pixel gets one sample only, and
  // the picture may be drawn smaller than it is shown: manner() says how.
  class PlushPainter {
    constructor(makeCanvas) {
      this.canvas = makeCanvas();
      this.pace = 0; // milliseconds a sample takes, as far as we know
      this.simple = false;
      this.waiting = []; // what the clock has been asked
      const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
      this.gl = gl;
      this.ready = false;
      this.failed = !gl;
      if (!gl) return;
      this.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.ready = false;
      });
      this.canvas.addEventListener('webglcontextrestored', () => this.start());
      this.start();
    }

    start() {
      const gl = this.gl;
      // Compiling takes a moment on some computers. With this extension the page goes on meanwhile.
      this.later = gl.getExtension('KHR_parallel_shader_compile');
      this.clock = gl.getExtension('EXT_disjoint_timer_query_webgl2'); // not every computer has one
      this.waiting = [];
      this.drawn = 0;
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      this.threads = /swiftshader|llvmpipe|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '') ? 2 : 1; // then it keeps several cores busy
      const make = (type, text) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, text);
        gl.compileShader(s);
        return s;
      };
      this.shaders = [BODY, REST].map((text) => {
        const program = gl.createProgram(), parts = [make(gl.VERTEX_SHADER, VERTEX), make(gl.FRAGMENT_SHADER, text)];
        for (const s of parts) gl.attachShader(program, s);
        gl.linkProgram(program);
        return { program, parts };
      });
      this.ready = false;
    }

    // True once there is something to draw with.
    check() {
      if (this.ready || this.failed) return this.ready;
      const gl = this.gl;
      if (gl.isContextLost()) return false;
      if (this.later && !this.shaders.every((s) => gl.getProgramParameter(s.program, this.later.COMPLETION_STATUS_KHR))) return false;
      const broken = this.shaders.find((s) => !gl.getProgramParameter(s.program, gl.LINK_STATUS));
      if (broken) {
        this.failed = true;
        this.why = broken.parts.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(broken.program);
        console.error('The plush pets cannot be drawn here:', this.why);
        return false;
      }
      for (const s of this.shaders) {
        gl.useProgram(s.program);
        ['Cat', 'First', 'Skin'].forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(s.program, name), unit));
        s.pass = gl.getUniformLocation(s.program, 'pass');
        s.spot = gl.getUniformLocation(s.program, 'spot');
      }
      [this.bones, this.first, this.skin] = [0, 1, 2].map((unit) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
        return t;
      });
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, NUMBERS, 1, 0, gl.RGBA, gl.FLOAT, null);
      [this.onFirst, this.onSkin] = [this.first, this.skin].map((texture) => {
        const f = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        return f;
      });
      this.room = [0, 0];
      gl.bindVertexArray(gl.createVertexArray());
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.clearColor(0, 0, 0, 0);
      this.ready = true;
      return true;
    }

    // The first picture takes some computers a second in which nothing else can be drawn. So it is drawn before anybody waits
    // for it; this is done when the graphics card is.
    async warm(numbers, pause) {
      const gl = this.gl;
      this.warming = true; // it says nothing about the speed of the card
      for (const simple of [false, true]) this.draw(numbers, 32, 32, simple);
      this.warming = false;
      const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      for (let i = 0; i < 150 && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await pause();
      gl.deleteSync(done);
    }

    // How to draw a picture of so many pixels: simple = one sample each, size = drawn that much smaller, work = the
    // milliseconds it will take.
    manner(pixels) {
      const full = pixels * FINE * this.pace, { easy } = PlushPainter;
      if (full > easy * 1.25 || full < easy * 0.8) this.simple = full > easy;
      if (!this.simple) return { simple: false, size: 1, work: full * this.threads };
      const size = Math.min(1, Math.max(0.7, Math.sqrt(easy / (full / FINE))));
      return { simple: true, size, work: (full / FINE) * size * size * this.threads };
    }
    listen() {
      const gl = this.gl;
      while (this.waiting.length && gl.getQueryParameter(this.waiting[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const { query, samples } = this.waiting.shift();
        const pace = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 / samples;
        gl.deleteQuery(query);
        if (!gl.getParameter(this.clock.GPU_DISJOINT_EXT)) this.hear(pace, 0.15);
      }
    }
    hear(pace, weight) {
      this.pace += (pace - this.pace) * (this.pace ? weight : 1);
    }

    // numbers = Float32Array with the skeleton. Returns null while the shader is not there yet.
    draw(numbers, w, h, simple) {
      if (!this.check()) return null;
      const gl = this.gl;
      if (this.clock) this.listen();
      if (this.canvas.width < w || this.canvas.height < h) {
        this.canvas.width = Math.max(this.canvas.width, w);
        this.canvas.height = Math.max(this.canvas.height, h);
      }
      const { width, height } = this.canvas;
      if (this.room[0] !== width || this.room[1] !== height) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.first);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.activeTexture(gl.TEXTURE2);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32UI, width, height, 0, gl.RG_INTEGER, gl.UNSIGNED_INT, null);
        this.room = [width, height];
      }
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE0);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NUMBERS, 1, gl.RGBA, gl.FLOAT, numbers);
      // One sample: the body, then what lies on it. Each further one is added to what is there.
      const [body, rest] = this.shaders;
      const paint = (shader, pass, spot, target) => {
        gl.useProgram(shader.program);
        gl.uniform1i(shader.pass, pass);
        gl.uniform2f(shader.spot, spot[0], spot[1]);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        if (shader === body) gl.clearBufferuiv(gl.COLOR, 0, [0, 0, 0, 0]);
        else if (pass < 2) gl.clear(gl.COLOR_BUFFER_BIT);
        else gl.enable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.BLEND);
      };
      const sample = (pass, spot, target) => {
        paint(body, pass, spot, this.onSkin);
        paint(rest, pass, spot, target);
      };
      const samples = w * h * (simple ? 1 : FINE), query = this.clock && !this.warming && this.waiting.length < 3 ? gl.createQuery() : null;
      if (query) gl.beginQuery(this.clock.TIME_ELAPSED_EXT, query);
      // Without a clock we wait for one picture in 150, and look how long it takes.
      const look = !this.clock && !this.warming && this.drawn++ % 150 === 2, done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      if (look) done();
      const begun = look && performance.now();
      if (simple) {
        sample(0, [0, 0], null);
      } else {
        // A texture may not be read and written at once: while the first sample goes into it, another one is in its place.
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.bones);
        sample(0, SPOTS[0], this.onFirst);
        gl.bindTexture(gl.TEXTURE_2D, this.first);
        for (let i = 1; i < SPOTS.length; i++) sample(i === 1 ? 1 : 2, SPOTS[i], null);
      }
      if (query) {
        gl.endQuery(this.clock.TIME_ELAPSED_EXT);
        this.waiting.push({ query, samples });
      }
      if (look) {
        done();
        this.hear((performance.now() - begun) / samples, 0.5);
      }
      return { canvas: this.canvas, x: 0, y: this.canvas.height - h, w, h };
    }
  }

  PlushPainter.easy = 4; // milliseconds of the graphics card for one picture that nobody minds

  globalScope.PlushPainter = PlushPainter;
})(typeof window !== 'undefined' ? window : globalThis);
