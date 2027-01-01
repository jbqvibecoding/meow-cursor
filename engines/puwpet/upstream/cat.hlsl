// Mèo Xiêm liền khối: đo khoảng cách tới khung xương rồi tô màu.
#define CONES 33
// tbuffer chứ không phải cbuffer: số nằm trong cbuffer thì card dịch riêng một bản mã vẽ cho từng dáng, tốn cả GB bộ nhớ.
tbuffer Cat : register(t0) {
    float4 A[CONES], B[CONES], T[CONES], Q[6];
    // H.w: bóng không lan ra sau quá mức này; F.w: miệng há bao nhiêu; L.w: lưỡi dài bao nhiêu; U.w: mõm hòa vào má; D.w: có chùm lông xù ở má và ngực hay không.
    float4 H, F, L, U, D, S;
    // Các phần của đầu tính theo trục đầu (ra trước, sang bên, lên trên), bên phải soi gương từ bên trái.
    float4 Skull;    // nửa dài, nửa rộng, nửa cao của hộp sọ; số nhỏ nhất
    float4 Pad;      // má mõm: vị trí, bán kính
    float4 Eye;      // giữa mắt; mắt to bao nhiêu
    float4 Gaze;     // cos, sin hướng nhìn; hốc mắt mở bao nhiêu, 0 là không khoét
    float4 Ear[3];   // vành tai: gốc và nửa rộng; trục và độ dài; hướng mở và nửa bề dày
    float4 clip_box; // khung quanh mèo
    float4 view;     // rộng, cao, điểm ảnh mỗi đơn vị, tô phẳng
    float4 face;     // cos, sin hướng quay, độ mở mắt, kiểu mắt
    // Bộ lông: màu nền (kèm kiểu vằn), lưng, mảng chính, mảng phụ, kẽ ngón, lòng tai.
    float4 Base, Back, Mark, Second, Toes, Inner, IrisTop, IrisBottom, Nose, Line, Whisker;
    float4 snout;    // mũi: độ cao, nửa rộng, nửa cao; độ cao của miệng
    float4 hair[18]; // râu: gốc, giữa, chót
    float4 zzz[3];   // chữ z khi ngủ: vị trí, cỡ, độ đậm
    float4 sparks;   // vạch bắn ra khi vỗ: tâm, độ xa, hướng
    float4 dot_at;   // dấu chấm dưới bàn chân: vị trí, bán kính, viền
    float4 desk;     // bàn phím nhỏ: hiện ra bao nhiêu, nằm trước thân bao xa; charms là sao (1) hay tim (0)
    float4 charms[6]; // tim hoặc sao: vị trí, cỡ, độ đậm (âm là nằm sau con thú)
    float4 hull;      // quả cầu bao toàn bộ khung xương + lề an toàn
    float4 hair_box;  // khung 2D quanh râu trên màn hình
    float4 draw_box;  // khung 2D quanh toàn bộ phần cần vẽ
};
static const float SP = 0.3335, CP = 0.94275;
// Hướng tới đèn: bên trái, phía trước, trên cao.
static const float3 KEY = float3(-.5, -.62, .9);

float4 vs(uint i : SV_VertexID) : SV_Position {
    float2 inv = view.z / (view.xy * .5);
    float2 lo = clamp(draw_box.xy * inv, -1, 1);
    float2 hi = clamp(draw_box.zw * inv, -1, 1);
    return float4((i & 1) ? hi.x : lo.x, (i & 2) ? lo.y : hi.y, 0, 1);
}

float ss(float a, float b, float x) { float t = saturate((x - a) / (b - a)); return t * t * (3 - 2 * t); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }

// Khúc tròn thuôn: trả về khoảng cách và vị trí dọc khúc.
float2 cone(float3 p, int i) {
    float3 ba = B[i].xyz - A[i].xyz, pa = p - A[i].xyz;
    float l = max(length(ba), 1e-3), x = dot(pa, ba) / l, y = length(pa - ba * (x / l));
    float s = clamp((A[i].w - B[i].w) / l, -.95, .95);
    float t = saturate((x - y * s / sqrt(1 - s * s)) / l);
    return float2(length(float2(x - t * l, y)) - lerp(A[i].w, B[i].w, t), t);
}
// Vị trí theo trục đầu: ra trước, sang bên, lên trên.
float3 in_head(float3 p) {
    float3 q = p - H.xyz;
    return float3(dot(q, F.xyz), dot(q, L.xyz), dot(q, U.xyz));
}
float skull(float3 v) {
    float d = length(v / Skull.xyz);
    return (d - 1) * Skull.w * min(1, .55 + .45 * d);
}
// Vành tai mỏng: nửa cái phễu nhọn dần lên chót, mở ra phía trước.
// Trả về khoảng cách, vị trí từ gốc lên chót, nằm trong lòng tai (âm) hay ngoài (dương), và cách mặt mở của tai bao xa.
float4 ear(float3 v) {
    float3 q = float3(v.x, abs(v.y), v.z) - Ear[0].xyz;
    float y = dot(q, Ear[1].xyz), s = saturate(y / Ear[1].w), r = length(q - Ear[1].xyz * y) - 3.2 * s * (1 - s);
    float2 e = float2(-Ear[0].w, Ear[1].w), w = float2(r - Ear[0].w, y);
    float t = saturate(dot(w, e) / dot(e, e)), side = dot(w, normalize(float2(e.y, -e.x)));
    // Vành mỏng dần về gốc để chìm hẳn vào sọ, sau gáy không lộ gờ.
    float d = length(w - e * t) - Ear[2].w + 2.4 * ss(.26, 0, t), open = dot(q, Ear[2].xyz) - .3 * Ear[0].w * (1 - t);
    return float4(smax(d, open, 1.2), t, side, open);
}
// Lòng tai khoét lõm xuống hộp sọ, không thì vòm sọ lồi lên giữa tai.
float ear_hole(float4 e) {
    return smax(smax(e.z + Ear[2].w * .6, e.w + .5, 1.5), (.1 - e.y) * Ear[1].w, 4);
}
// Một chùm lông: gốc tròn, chót nhọn dần.
float tuft(float3 p, float3 a, float3 b, float wide, float end) {
    float3 ba = b - a;
    float h = saturate(dot(p - a, ba) / dot(ba, ba));
    return length(p - a - ba * h) - lerp(wide, end, h * h);
}
// Ba chùm lông mỗi bên má, chĩa ra và chúc xuống. Hai bên soi gương nên chỉ tính một.
float cheek_fur(float3 v) {
    v.y = abs(v.y);
    float d = tuft(v, float3(1, 15, -2), float3(-1, 27, -7), 6, .7);
    d = min(d, tuft(v, float3(3, 13.5, -7), float3(2, 24, -14.5), 6, .7));
    return min(d, tuft(v, float3(5, 9.5, -10), float3(6, 16.5, -20), 6, .7));
}
// Yếm lông trước ngực, xếp lớp như ngói.
float chest_fur(float3 p) {
    float3 q = p - B[3].xyz, v = float3(dot(q, cross(S.xyz, D.xyz)), abs(dot(q, S.xyz)), dot(q, D.xyz));
    float r = B[3].w;
    // Hai chùm lớn dưới cổ phủ lên một chùm giữa dài hơn.
    float d = tuft(v, float3(r - 5.5, 4.2, 4), float3(r - 1.2, 7, -7.5), 6.4, 1.8);
    return min(d, tuft(v, float3(r - 6.5, 0, 0), float3(r - 2.2, 0, -13), 6.8, 2.4));
}
// Vị trí so với giữa miệng, chỗ đầu mõm: ra trước, sang bên, lên trên.
float3 at_mouth(float3 v) { return v - float3(Pad.x + Pad.w, 0, snout.w * 20); }
// Môi dưới hạ xuống tới đâu.
float low_lip() { return .3 - (Base.w > 3.5 ? 5.8 : 4.8) * F.w; }
// Hàm dưới thuôn về cằm, xoay quanh khớp ở phía sau: há càng to thì cằm càng hạ và lùi vào.
float jaw(float3 m) {
    // Mõm mèo ngắn nên cằm nhỏ và gọn, dày lên là thành nọng.
    bool dog = Base.w > 3.5;
    float3 hinge = dog ? float3(-17, 0, -4) : float3(-12, 0, -1), ba = float3(dog ? -4.4 - 2.4 * F.w : -3 - 1.8 * F.w, 0, low_lip() - (dog ? 1.9 : 1)) - hinge;
    m.y = max(abs(m.y) - 1.7, 0);
    float h = saturate(dot(m - hinge, ba) / dot(ba, ba));
    return length(m - hinge - ba * h) - (dog ? lerp(5.5, 2.5, h) : lerp(3, 1.5, h));
}
// Khoang miệng khoét vào mõm, mép trên sát viền môi.
float hollow(float3 m) {
    // Khóe miệng cong lên theo nụ cười.
    m.z -= .045 * m.y * m.y;
    float3 size = float3(5.5, Base.w > 3.5 ? 4.4 + .6 * F.w : 2.4 + 1.2 * F.w, .15 - low_lip() * .5);
    return (length((m - float3(-.5, 0, .3 - size.z)) / size) - 1) * min(size.y, size.z);
}
// Lưỡi chó: dải dẹt nằm trên hàm dưới, vắt qua môi rồi rủ xuống. Trả về khoảng cách và vị trí dọc lưỡi.
float2 tongue(float3 m) {
    float lip = low_lip();
    float2 a = float2(-6, lip + 1.5), b = float2(.3 - 2 * F.w, lip + .55), c = float2(-.1 - 2 * F.w, lip - .72 * L.w);
    float2 q = m.xz, ab = b - a, bc = c - b;
    float s = saturate(dot(q - a, ab) / dot(ab, ab)), t = saturate(dot(q - b, bc) / dot(bc, bc));
    // Chót lưỡi tròn, giữa lưỡi hơi lõm.
    float wide = 2.5 * sqrt(max(1 - t * t * t, .01)), side = max(abs(m.y) - wide, 0), dip = .3 * ss(1.4, 0, abs(m.y));
    float over = length(float2(length(q - a - ab * s), side)), down = length(float2(length(q - b - bc * t), side));
    return float2(smin(over, down, 2.2) - .85 + dip * .5, over < down ? s * .4 : .4 + .6 * t);
}
// Mõm chó thuôn dần từ giữa hai mắt ra chót mũi, dưới có cằm; mõm mèo là một ụ tròn đầy có rãnh rất nông ở giữa, thêm cằm nhỏ và sống mũi.
// Sống mũi bắt đầu dưới trán, ngang mắt: bắc từ trán xuống thì nhìn ngang mặt phẳng lì.
// Rãnh sâu thì miệng vẽ ở đó trông như lún vào.
float muzzle(float3 v) {
    float y = abs(v.y) - Pad.y;
    if (Base.w > 3.5) {
        float3 q = float3(v.x, max(y, 0), v.z), a = float3(10, 0, -6.8), ba = float3(Pad.x, 0, Pad.z) - a;
        float h = saturate(dot(q - a, ba) / dot(ba, ba));
        return smin(length(q - a - ba * h) - lerp(8.4, Pad.w, h), length(q - float3(Pad.x - .8, 0, Pad.z - 3.6)) - 3.8, 2);
    }
    float d = length(float3(v.x - Pad.x, y * (y < 0 ? .3 : 1), v.z - Pad.z)) - Pad.w;
    d = smin(d, length(v - Pad.xyz * float3(1, 0, 1) - float3(-.2, 0, -2.2)) - 3.5, 2.4);
    return smin(d, tuft(v, float3(13.4, 0, -.2), float3(Pad.x + 4, 0, Pad.z + 3.4), 3.4, 1.9), 2.6);
}
// Hốc mắt khoét thẳng ra theo hướng nhìn, để mõm và sống mũi không lấn lên mắt.
float socket(float3 v) {
    float3 q = float3(v.x, abs(v.y), v.z) - Eye.xyz;
    float2 size = 1.13 * Eye.w * float2(1, Gaze.z);
    float e = (length(float2(q.y * Gaze.x - q.x * Gaze.y, q.z) / size) - 1) * size.y;
    return max(e, -1.2 - q.x * Gaze.x - q.y * Gaze.y);
}
// Da mặt, chưa kể tai và hàm dưới.
float face_at(float3 v, float sk) {
    // Mèo có trán tròn vồng ra trên mắt, rồi lõm nhẹ vào giữa hai mắt trước khi ra sống mũi.
    if (D.w <= 0) sk = smax(smin(sk, length(v - float3(3, 0, 5.4)) - 12.6, 3), 8 - length(v - float3(24.8, 0, -.6)), 4.5);
    float d = smin(sk, muzzle(v), U.w);
    // Chó có chùm lông má.
    if (D.w > 0) d = smin(d, cheek_fur(v), 2);
    if (Gaze.z > 0) d = smax(d, -socket(v), .5);
    return d;
}
float core(float3 p) {
    float d = cone(p, 0).x;
    [loop] for (int i = 1; i < 4; i++) d = smin(d, cone(p, i).x, 5);
    d = smin(d, cone(p, 4).x, 10);
    // Còn xa hẳn (ngoài tầm bóng và chỗ hòa khớp) thì trừ hao mõm và chùm lông, khỏi tính từng phần.
    float3 v = in_head(p);
    float h = skull(v);
    float4 e = ear(v);
    h = smin(h > 24 ? h - 11 : smax(face_at(v, h), -ear_hole(e), 1.8), e.x, 2.4);
    if (D.w > 0) d = d > 17 ? d - 5 : smin(d, chest_fur(p), 1.6);
    d = smin(d, h, D.w > 0 ? 3 : 6);
    if (F.w > 0 && h < 24) {
        // Hàm và lưỡi ghép sau cùng: hòa chung với cổ thì phồng thành nọng, hòa với lông thì lưỡi lem viền.
        float3 m = at_mouth(v);
        d = smax(smin(d, jaw(m), D.w > 0 ? 4 : 1.6), -hollow(m), .8);
        if (L.w > 0) d = min(d, tongue(m).x);
    }
    return d;
}
// Độ hòa luôn cố định ở từng khớp: đổi theo vị trí là da nứt thành vệt.
float map(float3 p) {
    // Còn xa thân thì chỉ cần khoảng cách tới quả cầu bao.
    float d = length(p - Q[5].xyz) - Q[5].w;
    if (d < 14) d = core(p);
    bool near[5];
    // Đùi, vai và gốc đuôi liền vào thân trước.
    [loop] for (int j = 0; j < 5; j++) {
        near[j] = length(p - Q[j].xyz) - Q[j].w < max(d, 0) + 11;
        if (near[j]) d = smin(d, cone(p, j < 4 ? 5 + j * 3 : 17).x, j < 4 ? 10 : 7);
    }
    // Cẳng chân nối tiếp từ đùi; hòa ít để hai bàn chân cạnh nhau không dính.
    [loop] for (int k = 0; k < 4; k++) {
        if (near[k]) d = smin(d, smin(cone(p, 6 + k * 3).x, cone(p, 7 + k * 3).x, 2), 2.2);
    }
    if (near[4]) {
        float tail = 1e3;
        [loop] for (int i = 18; i < CONES; i++) tail = min(tail, cone(p, i).x);
        d = smin(d, tail, 1.5);
    }
    return d;
}
// Khoảng cách tới chân hoặc đuôi và vị trí dọc theo nó, dùng để tô màu.
float2 limb(float3 p, int j) {
    int s = j < 4 ? 5 + j * 3 : 17, e = j < 4 ? s + 3 : CONES;
    float d = 1e3, sum = 0, t = 0;
    [loop] for (int i = s; i < e; i++) {
        float2 c = cone(p, i);
        float w = exp2(-max(c.x, -8));
        d = min(d, c.x);
        t += w * lerp(T[i].x, T[i].y, c.y);
        sum += w;
    }
    return float2(d, t / max(sum, 1e-20));
}

float3 rgb(float r, float g, float b) { return pow(float3(r, g, b) / 255, 2.2); }

// Vạch đều nhau, mỗi đơn vị một vạch.
float band(float x) { return ss(.26, .12, abs(frac(x) - .5)); }
// Đốm tròn trên lông.
float blob(float2 p, float r) { return ss(r + .08, r - .08, length(p)); }

// Viền môi chó: hai vòng nông, khóe miệng cong lên thành nụ cười.
float lip(float l) { l = abs(l); return snout.w + 1.1 * l * l - .055 * sin(3.1416 * min(l / .27, 1)); }

float3 paint(float3 p, float3 n) {
    int kind = int(Base.w); // 0 điểm màu, 1 trơn, 2 vằn, 3 mảng trắng, 4 chó
    float aa = 1.2 / view.z, c = core(p), m = 0, own = 0, groove = 0;
    [loop] for (int j = 0; j < 5; j++) {
        if (length(p - Q[j].xyz) - Q[j].w > c + 3.5) continue;
        float2 b = limb(p, j);
        float w = ss(3, -3, b.x - c), y = b.y, k = 0;
        bool leg = j < 4;
        if (kind == 0) k = leg ? ss(.42, .8, y) : ss(.02, .2, y);
        else if (kind == 2) k = leg ? band(y * 5) * ss(.35, .5, y) * ss(.86, .8, y) : max(band(y * 6), ss(.86, .92, y));
        else if (kind == 3) k = leg ? ss(.66, .76, y) : ss(.84, .9, y);
        else if (kind == 4) k = leg ? ss(.2, .4, y) : ss(.6, .8, y);
        m = max(m, w * k);
        own = max(own, w);
        if (leg && y > .8) { // rãnh ngón chân
            int q = 7 + j * 3;
            float3 v = p - B[q].xyz, f = normalize(B[q].xyz - A[q].xyz);
            groove = max(groove, (1 - ss(.12, .42, abs(abs(dot(v, S.xyz)) - 1.75))) * ss(1.4, 3.2, dot(v, f)) * ss(3.4, 1.2, dot(v, D.xyz)) * w);
        }
    }
    float3 v = in_head(p);
    float4 e = ear(v);
    float f = v.x / 20, l = v.y / 20, u = v.z / 20, face_skin = face_at(v, skull(v));
    // Tai ló ra khỏi da mặt bao nhiêu.
    float on_ear = ss(1.4, -1.4, e.x - face_skin) * (1 - own);
    if (F.w > 0) face_skin = min(face_skin, jaw(at_mouth(v)));
    float hd = ss(2.5, -1, face_skin - min(cone(p, 4).x, cone(p, 3).x) - 1) * (1 - own);
    // Mảng trắng quanh miệng chỉ nằm trên khối mõm, không loang xuống hàm và cổ.
    float mound = ss(2, .4, muzzle(v)) * hd;
    float up = dot(n, D.xyz), side = dot(n, S.xyz), dark = 0;
    float3 col = lerp(Base.rgb, Back.rgb, .55 * ss(.1, .95, up) * (1 - hd));
    if (kind == 0) {
        m = max(m, (1 - ss(.36, .92, length(float2(l * 1.02, (u + .2) * .94)))) * ss(.05, .42, f) * hd);
        m = max(m, on_ear * ss(.14, .4, e.y));
    } else if (kind > 1) {
        // Vị trí dọc thân: 0 ở hông, 1 ở ngực.
        float s = 0, sum = 0, torso = (1 - own) * (1 - hd);
        [loop] for (int i = 0; i < 4; i++) {
            float2 b = cone(p, i);
            float w = exp2(-max(b.x, -8));
            s += w * (i + b.y) / 4;
            sum += w;
        }
        s /= max(sum, 1e-20);
        if (kind == 2) {
            m = max(m, band(s * 5 + .15) * ss(-.45, .25, up) * torso);
            // Ba vạch trên trán, hai vạch mỗi bên má.
            float brow = ss(.1, .04, abs(abs(l) - .3)) * ss(.28, .42, u) + ss(.1, .04, abs(l)) * ss(.36, .5, u);
            float cheek = ss(.07, .03, abs(abs(u + .2) - .13)) * ss(.62, .78, abs(l)) * ss(-.3, 0, f);
            m = max(m, saturate(brow * ss(.1, -.35, -f) + cheek) * hd);
            // Mõm sáng.
            dark = ss(1.12, .86, length(float2(l / .48, (u + .46) / .28))) * ss(.3, .6, f) * mound;
        } else if (kind == 3) {
            float white = blob(float2(l, u + .46) * 1.5, .44) * mound, blaze = ss(.1 + max(0, -u) * .3, .02, abs(l)) * ss(.55, .3, u);
            m = max(m, max(white, blaze * hd) * ss(.2, .45, f));
            m = max(m, max(ss(.3, .55, dot(n, cross(S.xyz, D.xyz)) - side * side * .9) * ss(.4, .7, s), ss(-.45, -.75, up) * ss(.95, .8, s)) * torso);
        } else {
            // Mặt chó: trắng cả má dưới, vệt trắng lên trán.
            // Mép lông trắng răng cưa theo các chùm lông má.
            float jag = .05 * abs(frac(l * 5) - .5) * ss(.5, .7, abs(l));
            float cheeks = ss(1.05, .95, length(float2(l / 1.3, max(0, u + .42 + jag) / .47)));
            float wide = .05 + .5 * max(0, .06 - u) + .16 * max(0, u - .3);
            float blaze = ss(wide + .05, wide - .03, abs(l)) * ss(.95, .75, u);
            float front = max(ss(.05, .45, dot(n, cross(S.xyz, D.xyz)) * ss(.3, .8, s) - up), ss(1.6, .4, chest_fur(p) - c));
            // Cộng chứ không lấy số lớn, để cằm nối sang yếm không hở vệt màu.
            m = max(m, saturate(max(cheeks, blaze) * ss(-.3, -.1, f) * hd + front * torso));
        }
    }
    col = lerp(lerp(lerp(col, Mark.rgb, m), Second.rgb, dark), Toes.rgb, groove * .75);
    // Lòng tai hồng, chừa mép vành và chót tai cho lông; phần hộp sọ lọt trong lòng tai cũng hồng rồi lẫn dần vào trán.
    col = lerp(col, Inner.rgb * 1.35, ss(-.1, -.6, e.z / Ear[2].w) * ss(.97, .75, e.y) * max(on_ear * ss(.4, -.4, e.w), ss(0, -1.6, e.w) * ss(0, .06, e.y)) * (1 - own));

    if (hd > .4 && f > .1) {
        float px = aa / 20 * 1.4;
        // Miệng há thì mép miệng thay cho nét môi vẽ trên da.
        float my = u - snout.w, shut = ss(.3, .05, F.w);
        // Rãnh từ mũi xuống miệng.
        float mouth = (1 - ss(.008, .008 + px * 1.6, abs(l))) * ss(snout.x - snout.z + .007, snout.x - snout.z - .003, u) * ss(snout.w - .01, snout.w + .01, u);
        if (Base.w > 3.5) {
            mouth = max(mouth, (1 - ss(.012, .012 + px * 1.6, abs(u - lip(l)))) * ss(.31, .29, abs(l)) * shut);
        } else {
            // Mõm sáng hơn quanh miệng để thấy nó phồng ra.
            col *= 1 + .22 * ss(1, .2, length(float2(l / .46, (u + .4) / .32)));
            // Miệng mèo hai vòng cung; mũi chó là hạt riêng nên chỉ mèo mới tô mũi ở đây.
            float arc = abs(length(float2(abs(l) - .078, my - .018)) - .078);
            mouth = max(mouth, (1 - ss(.01, .01 + px * 1.6, arc)) * ss(.03, 0, my) * shut);
            float2 nn = float2(l, u - snout.x) / snout.yz;
            col = lerp(col, Nose.rgb * lerp(.45, 1, ss(-.6, .9, nn.y)), ss(1 + px * 1.2 / snout.y, 1, length(float2(nn.x * (1 + .38 * max(0, -nn.y)), nn.y))));
        }
        col = lerp(col, Line.rgb, mouth * .9);
        if (F.w > 0) {
            // Trong miệng đỏ sẫm, dưới đáy là lưỡi hồng.
            float3 b = at_mouth(v);
            float low = b.z / low_lip();
            float3 inside = lerp(rgb(120, 34, 46), rgb(244, 128, 142), L.w > 0 ? 0 : ss(.45, .62, low - .02 * b.y * b.y));
            col = lerp(col, inside, ss(.55, .2, hollow(b)));
            if (L.w > 0) {
                float2 lick = tongue(b);
                float3 pink = lerp(rgb(236, 112, 128), rgb(252, 134, 148), ss(.1, .6, lick.y));
                col = lerp(col, pink * lerp(.8, 1, ss(.1, .7, abs(b.y))), ss(.4, .15, lick.x));
            }
        }
    }
    return col;
}

float3 local(float3 v) { return float3(v.x * face.x + v.y * face.y, -v.x * face.y + v.y * face.x, v.z); }

// Bóng trên đất nhòe sẵn nên bốn ô của một điểm ảnh dùng chung một lần tính.
static float ground = -1;
// Khoảng cách 2D tới một khúc thuôn chiếu xuống mặt đất, kèm độ cao tại điểm gần nhất.
float2 seg_shadow(float2 p, float4 a, float4 b, float2 lean) {
    float ha = max(a.z, 0), hb = max(b.z, 0);
    float2 pa = a.xy - lean * ha, pb = b.xy - lean * hb;
    float2 ba = pb - pa;
    float t = saturate(dot(p - pa, ba) / max(dot(ba, ba), 1e-4));
    return float2(length(p - pa - ba * t) - lerp(a.w, b.w, t), lerp(ha, hb, t));
}

// Bóng đổ chiếu thẳng 2D theo 1 hướng đèn, nối liền thân, cổ, đầu, 4 chân và đuôi (0 lần gọi map()).
float ground_shadow(float3 g) {
    float2 lean = local(float3(-.5, -.1, 1)).xy;
    float2 p = g.xy;
    float cast = 0, contact = 0;
    // Bốn khúc lưng và khúc cổ.
    [loop] for (int i = 0; i < 5; i++) {
        float2 s = seg_shadow(p, A[i], B[i], lean);
        float soft = 3 + s.y * .09;
        cast = max(cast, ss(soft, -soft, s.x));
        if (i < 4) {
            float2 c = seg_shadow(p, A[i], B[i], 0);
            contact = max(contact, ss(9, -6, c.x) * ss(18, 4, c.y));
        }
    }
    // Đoạn nối cổ -> đầu.
    float2 hd = seg_shadow(p, B[4], float4(H.xyz, Skull.w), lean);
    float sh = 3 + hd.y * .09;
    cast = max(cast, ss(sh, -sh, hd.x));
    // Bốn chân liền mạch (đùi/vai -> khớp -> bàn chân).
    [loop] for (int j = 0; j < 4; j++) {
        int s0 = 5 + j * 3;
        float2 u = seg_shadow(p, A[s0], B[s0], lean);
        float2 l = seg_shadow(p, B[s0], B[s0 + 2], lean);
        float su = 3 + u.y * .09, sl = 3 + l.y * .09;
        cast = max(cast, max(ss(su, -su, u.x), ss(sl, -sl, l.x)));
        float2 c = seg_shadow(p, B[s0 + 1], B[s0 + 2], 0);
        contact = max(contact, ss(9, -6, c.x) * ss(16, 4, c.y));
    }
    // Đuôi liền mạch (4 đoạn nối khít phủ toàn bộ 16 khúc đuôi).
    [loop] for (int k = 0; k < 4; k++) {
        float2 tl = seg_shadow(p, A[17 + k * 4], B[20 + k * 4], lean);
        float st = 3 + tl.y * .09;
        cast = max(cast, ss(st, -st, tl.x));
    }
    float x = dot(g, local(float3(1, 0, 0)));
    return max(.3 * contact, .2 * cast * ss(73, 58, x));
}

// Vẽ thân; depth là độ sâu chạm da, rất xa nếu không chạm.
// Gộp raymarch và normal/ao dùng chung một chỗ gọi map() để thu gọn mã vẽ trên iGPU.
float4 body(float3 ro, float3 dir, out float depth) {
    float near = clamp(.12 / view.z, .02, .1), dm = 1e3, tm = 20;
    float3 oc = ro - hull.xyz;
    float hb = dot(oc, dir), disc = hb * hb - (dot(oc, oc) - hull.w * hull.w);
    float t = 20.0, t_end = -1.0;
    if (disc > 0) {
        t_end = min(155.0, -hb + sqrt(disc));
    }
    int stage = 0, step = 0;
    float cov = 0, shadow = 0;
    float3 g = ro + dir * (-ro.z / dir.z);
    bool need_shadow = dot(g, local(float3(0, 1, 0))) < H.w;
    float3 p = 0, n = 0;
    float ao = 0;
    depth = 1e3;

    if (t > t_end) {
        if (!need_shadow) return float4(0, 0, 0, 0);
        if (ground < 0) ground = ground_shadow(g);
        return float4(0, 0, 0, ground);
    }

    [loop] for (int iter = 0; iter < 136; iter++) {
        float3 q, e = 0;
        if (stage == 0) {
            q = ro + dir * t;
        } else {
            e = .5773 * (2 * float3((((step + 3) >> 1) & 1), ((step >> 1) & 1), (step & 1)) - 1);
            q = step < 4 ? p + e * .24 : (step == 4 ? p + n * 6 : p + n * 2.2);
        }

        float d = map(q);

        if (stage == 0) {
            if (d < dm) { dm = d; tm = t; }
            step++;
            if (d < near || step >= 128) {
                t = t_end + 1;
            } else {
                t += d * .96;
            }
            if (t > t_end) {
                depth = dm <= near ? tm : 1e3;
                cov = dm <= near ? 1 : saturate(.75 - dm * view.z);
                if (cov < 1 && need_shadow) {
                    if (ground < 0) ground = ground_shadow(g);
                    shadow = ground;
                }
                if (cov <= 0) return float4(0, 0, 0, shadow);
                p = ro + dir * tm;
                stage = 1;
                step = 0;
            }
        } else {
            if (step < 4) {
                n += e * d;
                if (step == 3) n = normalize(n);
            } else if (step == 4) {
                ao += saturate(d / 6) * .55;
            } else {
                ao += saturate(d / 2.2) * .45;
                break;
            }
            step++;
        }
    }

    float3 key = normalize(local(KEY));
    float3 col = paint(p, n);
    float nk = dot(n, key), sky = n.z * .5 + .5, rim = pow(saturate(1 + dot(n, dir)), 3);
    if (view.w < .5) {
        float3 light = float3(1, .965, .91) * (.7 * saturate(nk * .5 + .5)) + float3(.40, .44, .53) * (.3 + .7 * sky) * ao;
        light *= lerp(float3(.74, .64, .60), 1, ao);
        col = col * light + (col * .7 + .05) * rim * .3 * sky * ao;
    } else {
        float band = min(ss(-.1, -.02, nk), lerp(.35, 1, ss(.22, .52, ao)));
        col *= lerp(float3(.76, .69, .70), 1, band);
    }
    col = pow(saturate(col), 1 / 2.2);
    return float4(col * cov, cov + shadow * (1 - cov));
}

// Hạt bầu dục có ba trục riêng: trả về điểm chạm trong hệ của hạt, và khoảng cách t.
bool bead(float3 q, float3 dir, float3 x, float3 y, float3 z, float3 size, out float3 at, out float t) {
    float3 a = float3(dot(q, x), dot(q, y), dot(q, z)) / size, b = float3(dot(dir, x), dot(dir, y), dot(dir, z)) / size;
    float bb = dot(b, b), ab = dot(a, b), root = ab * ab - bb * (dot(a, a) - 1);
    t = (-ab - sqrt(max(root, 0))) / bb;
    at = a + b * t;
    return root > 0;
}

// Mắt là hai hạt dẹt gắn vào đầu, tách khỏi da nên mõm nhô ra không kéo lệch được.
float4 eyes(float4 pixel, float3 ro, float3 dir, float depth) {
    float fw = 1.68 / (Eye.w * view.z), open = face.z, big = Eye.w * 1.27;
    int mode = int(face.w);
    [loop] for (int i = 0; i < 2; i++) {
        float s = i * 2 - 1;
        // Hướng nhìn ra và hướng ngang của mắt trên má.
        float3 o = F.xyz * Gaze.x + L.xyz * (Gaze.y * s), w = L.xyz * (Gaze.x * s) - F.xyz * Gaze.y;
        float3 q = ro - H.xyz - F.xyz * Eye.x - L.xyz * (Eye.y * s) - U.xyz * Eye.z + o * 1.6;
        // Nửa bề dày 2,6; bán kính rộng hơn con mắt một chút cho viền.
        float3 at;
        float t;
        if (!bead(q, dir, o, w, U.xyz, float3(2.6, big, big), at, t)) continue;
        // Bị che hay quay lưng lại thì khuất; phần thò ra ngoài đầu, sau lưng không có da, thì bỏ.
        float seen = ss(2, 1.2, t - depth) * ss(7, 5, depth - t) * ss(0, .1, at.x) * ss(-.02, -.2, dot(dir, o));
        if (seen <= 0) continue;
        float x = at.y * big / Eye.w, y = at.z * big / Eye.w;
        // Trên lông sẫm thì nét mắt nhắm và quầng quanh mắt phải sáng mới thấy.
        bool dog = Base.w > 3.5, dark = dog && Base.r < .2;
        float3 col = dark ? Toes.rgb : Line.rgb;
        float alpha;
        if (mode == 1 || mode == 2 || open < .3) {
            float v = mode == 2 ? -y : y;
            alpha = (1 - ss(.1, .1 + fw, abs(length(float2(x, v - .6)) - 1))) * ss(.14, 0, v);
        } else if (mode == 3) { // xoáy chóng mặt
            float r = length(float2(x, y)), turn = atan2(y, x) / 6.28318 * s + frac(face.w) * 4;
            alpha = ss(1.13 + fw, 1.13, r);
            col = lerp(rgb(22, 13, 12), rgb(236, 246, 252), ss(1 + fw, 1, r));
            col = lerp(col, rgb(38, 98, 170), ss(1 + fw, 1, r) * ss(.38, .38 + fw * 2, abs(frac(r * 1.7 - turn) - .5) * 2));
        } else {
            // Hướng nhìn tính theo con mắt.
            float3 v = -float3(dot(dir, w), dot(dir, U.xyz), dot(dir, o));
            float2 e = float2(dog ? x * 1.08 : x, y / open);
            float r = length(e);
            // Hình càng nhỏ thì bóng mí và rìa sẫm càng nhạt, cho còn thấy màu mắt.
            float tiny = ss(.16, .36, fw), fine = ss(.34, .12, fw);
            // Ánh sáng trong mắt gắn cố định vào con mắt, luôn từ phía trên bên trái khuôn mặt: chạy theo đèn thì hình nhỏ thấy đốm sáng nhảy.
            float2 lit = float2(-.66 * s, .75);
            // Lòng đen nằm sâu sau lớp trong suốt, chỉ lệch nhẹ để vẫn tròn đều giữa mắt.
            float2 deep = e - v.xy / max(v.z, .45) * .1 * saturate(1 - r * r);
            float far = length(deep), turn = atan2(deep.y, deep.x);
            col = lerp(IrisTop.rgb, IrisBottom.rgb, dog ? ss(.8, -.7, deep.y) : ss(.8, -.85, deep.y));
            col *= 1 + .9 * ss(-.1, 1, dot(deep, -lit)) * ss(.45, .8, far) + .12 * tiny;
            col *= 1 + .05 * fine * ss(.3, .55, far) * ss(1, .8, far) * (sin(turn * 23 + sin(turn * 7) * 2) * .6 + sin(turn * 41) * .4);
            col *= lerp(1, .45, ss(dog ? .7 : .8, 1.02, r) * (1 - tiny));
            float3 iris = col;
            float hole = dog ? lerp(.67, .6, tiny) : .76;
            col = lerp(col, rgb(9, 8, 12), ss(1.05 + fw * .6 / hole, .95 - fw * .4 / hole, far / hole));
            col *= lerp(1, lerp(.42, .7, tiny), ss(.15, 1, e.y + .12 * x * x)) * lerp(.72, 1.08, saturate(dot(normalize(float3(e * .75, 1)), float3(-.4 * s, .7, .6)) * .7 + .4));
            // Trời hắt nhẹ lên mặt ướt.
            col += (iris * .5 + float3(.03, .035, .045)) * ss(.45, 1, r) * ss(-.1, .9, dot(e, lit)) * open;
            // Nửa trên soi mờ bầu trời, dừng ở đường chân trời cong theo mặt mắt.
            col += float3(.028, .036, .05) * ss(-.02, .5, e.y + .22 * e.x * e.x) * ss(1, .8, r) * open * (1 - tiny);
            // Hai chấm sáng: to ở trên, nhỏ ở dưới phía đối diện. Mắt quá ít điểm ảnh thì chỉ còn chấm trên, vẽ cả hai là loang thành mảng xám.
            float2 upper = lerp(float2(-.27, .31), float2(-.24, .3), tiny), lower = float2(.29, -.35), flip = float2(s, 1);
            float soft = fw * .38 + .035, r1 = lerp(.33, .36, tiny), r2 = .17;
            float shine = max(ss(r1 + soft, r1 - soft, length(e - upper * flip)), .92 * ss(r2 + soft, r2 - soft, length(e - lower * flip)) * ss(.25, .21, fw));
            col = lerp(col, float3(1, .99, .97), open * shine);
            if (dog) {
                // Mắt chó không viền, chỉ có quầng mềm.
                alpha = ss(1 + fw, 1, r);
                float shade = dark ? .85 * ss(1.24, 1.08, r) : .38 * ss(1.26, .95, r);
                col = lerp(dark ? Mark.rgb * .62 : 0, col, alpha / max(alpha + shade * (1 - alpha), 1e-3));
                alpha += shade * (1 - alpha);
            } else {
                // Viền mí mèo: trên dày, dưới mảnh.
                alpha = ss(1.13 + fw, 1.13, r);
                col = lerp(rgb(22, 13, 12), col, ss(1.045 + fw, 1, length(e + float2(0, .05))));
            }
        }
        pixel = lerp(pixel, float4(pow(saturate(col), 1 / 2.2), 1), alpha * seen);
    }
    return pixel;
}

// Mũi chó cũng là hạt riêng nhô khỏi mõm.
float4 snout_beads(float4 pixel, float3 ro, float3 dir, float depth) {
    float3 q = ro - H.xyz, at;
    float t;
    if (bead(q - F.xyz * (Pad.x + Pad.w * .8) - U.xyz * (snout.x * 20), dir, F.xyz, L.xyz, U.xyz, float3(2, snout.yz * 20), at, t)) {
        // Mũi ướt: một đốm sáng phía trên.
        float3 col = lerp(Nose.rgb * lerp(.5, 1.3, ss(-.6, .9, at.z)), 1, .75 * ss(.34, .16, length(at.yz * float2(1, 1.5) - float2(.12, .75))));
        pixel = lerp(pixel, float4(pow(saturate(col), 1 / 2.2), 1), ss(1.6, .8, t - depth));
    }
    return pixel;
}

// Bàn phím nhỏ là hộp bo góc, mặt nghiêng về phía người xem cho thấy phím.
static const float3 KEYBOARD = float3(8.5, 23, 1.5);
float keyboard_at(float3 p) {
    float3 q = abs(p) - KEYBOARD + 1.2;
    return length(max(q, 0)) + min(max(q.x, max(q.y, q.z)), 0) - 1.2;
}
float4 keyboard(float4 pixel, float3 ro, float3 dir, float depth) {
    // Bóng trên mặt đất.
    float3 g = ro - dir * (ro.z / dir.z) - float3(desk.y, 0, 0);
    float2 rim = abs(g.xy) - KEYBOARD.xy * desk.x + 2;
    pixel.a += (1 - pixel.a) * .3 * ss(4, -2, length(max(rim, 0)) + min(max(rim.x, rim.y), 0) - 2) * desk.x;

    float s, c;
    sincos(.32, s, c);
    float3 x = float3(c, 0, -s), z = float3(s, 0, c), q = (ro - float3(desk.y, 0, 4.3 * desk.x)) / desk.x;
    float3 o = float3(dot(q, x), q.y, dot(q, z)), v = float3(dot(dir, x), dir.y, dot(dir, z));
    float3 kbox = KEYBOARD + .15;
    float3 inv_v = 1.0 / (abs(v) < 1e-6 ? (v < 0 ? -1e-6 : 1e-6) : v);
    float3 t0 = (-kbox - o) * inv_v, t1 = (kbox - o) * inv_v;
    float t_near = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), min(t0.z, t1.z));
    float t_far = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), max(t0.z, t1.z));
    if (t_far < max(t_near, 0.0) || (pixel.a >= 0.999 && t_near * desk.x >= depth)) return pixel;
    float t = max(-dot(o, v) - 20, 0), d = 1;
    [loop] for (int i = 0; i < 24 && d > .02 && t < 200; i++) {
        d = keyboard_at(o + v * t);
        t += d;
    }
    if (d > .1) return pixel;
    float3 p = o + v * t, col = rgb(74, 66, 88);
    if (p.z > KEYBOARD.z - .3) {
        // Bốn hàng mười một phím; hàng gần con thú có phím cách dài.
        float2 cell = float2((p.x + 7.4) / 3.7, (p.y + 21.45) / 3.9);
        float2 id = floor(cell), at = frac(cell) - .5;
        float wide = 0;
        if (id.x == 0 && id.y > 2 && id.y < 8) {
            at.y = cell.y - 5.5;
            wide = 2;
        }
        if (all(cell > 0) && cell.x < 4 && cell.y < 11) {
            float soft = .3 / (view.z * desk.x), e = max(abs(at.x) - .38, abs(at.y) - .4 - wide);
            float3 cap = rgb(250, 244, 236);
            if (id.x == 0 && wide > 0) cap = rgb(255, 176, 186);
            else if (id.x == 3 && id.y == 0) cap = rgb(134, 200, 240);
            else if (id.x == 1 && id.y == 10) cap = rgb(255, 214, 120);
            col = lerp(col, cap, ss(soft * .5, -soft * .5, e));
        }
    } else {
        col *= .72;
    }
    float4 paint = float4(pow(col, 1 / 2.2), 1);
    // Bàn tay ở gần hơn thì che bàn phím; mép tay còn hở thì thấy phím phía sau.
    return t * desk.x < depth ? paint : pixel + paint * (1 - pixel.a);
}

// Râu mảnh hơn một điểm ảnh nên vẽ thẳng lên hình, chỉ so độ sâu để đầu che được râu phía sau.
float4 pet(float2 uv) {
    bool in_cat = all(uv >= clip_box.xy) && all(uv <= clip_box.zw);
    if (!in_cat && desk.x <= 0) return 0;
    float3 mid = float3(0, 0, 34), dir = local(float3(0, CP, -SP)), right = local(float3(1, 0, 0)), top = local(float3(0, SP, CP));
    float3 ro = mid + right * uv.x + top * uv.y - dir * 80;
    if (!in_cat) return keyboard(0, ro, dir, 1e3);
    float depth, a = 0;
    float4 pixel = body(ro, dir, depth);
    pixel = eyes(pixel, ro, dir, depth);
    if (Base.w > 3.5) pixel = snout_beads(pixel, ro, dir, depth);
    if (desk.x > 0) pixel = keyboard(pixel, ro, dir, depth);
    if (all(uv >= hair_box.xy) && all(uv <= hair_box.zw)) {
        [loop] for (int i = 0; i < 6; i++) {
            float3 p0 = hair[i * 3].xyz - mid, p1 = hair[i * 3 + 1].xyz - mid, p2 = hair[i * 3 + 2].xyz - mid, from = p0;
            [loop] for (int j = 1; j <= 6; j++) {
                float s = j / 6.0;
                float3 to = lerp(lerp(p0, 2 * p1 - (p0 + p2) * .5, s), lerp(2 * p1 - (p0 + p2) * .5, p2, s), s);
                float2 q = float2(dot(from, right), dot(from, top)), e = float2(dot(to, right), dot(to, top)) - q;
                float h = saturate(dot(uv - q, e) / max(dot(e, e), 1e-4)), along = (j - 1 + h) / 6;
                float wide = max(.34 * (1 - .6 * along) * view.z, .62);
                float cover = saturate(wide + .5 - length(uv - q - e * h) * view.z) * (1 - .45 * along * along);
                if (80 + dot(lerp(from, to, h), dir) < depth + 1.2) a = max(a, cover);
                from = to;
            }
        }
    }
    return lerp(pixel, float4(pow(Whisker.rgb, 1 / 2.2), 1), a);
}

float stroke(float2 p, float2 a, float2 b) {
    float2 e = b - a;
    return length(p - a - e * saturate(dot(p - a, e) / dot(e, e)));
}

// Nét sẫm viền trắng để nền nào cũng đọc được; d và wide tính bằng điểm ảnh.
float4 ink(float4 pixel, float d, float wide, float rim, float alpha) {
    float a = saturate(wide + rim + .5 - d) * alpha;
    return pixel * (1 - a) + float4(lerp(float3(1, 1, 1), float3(.24, .19, .26), saturate(wide + .5 - d)) * a, a);
}

// Hình trái tim và ngôi sao năm cánh rộng cỡ 1 quanh gốc tọa độ, âm là ở trong.
float heart_at(float2 p) {
    p = float2(abs(p.x) * .6, p.y * .6 + .55);
    if (p.x + p.y > 1) return (length(p - float2(.25, .75)) - .35355) / .6;
    float2 a = p - float2(0, 1), b = p - .5 * max(p.x + p.y, 0);
    return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y) / .6;
}
float star_at(float2 p) {
    static const float2 k = float2(.809017, -.587785);
    p.x = abs(p.x);
    p -= 2 * max(dot(k, p), 0) * k;
    p -= 2 * max(dot(float2(-k.x, k.y), p), 0) * float2(-k.x, k.y);
    p = float2(abs(p.x), p.y - 1);
    float2 e = .5 * float2(-k.y, k.x) - float2(0, 1);
    return length(p - e * saturate(dot(p, e) / dot(e, e))) * sign(p.y * e.x - p.x * e.y);
}

float4 shade(float2 at) {
    float2 uv = float2(at.x - view.x * .5, view.y * .5 - at.y) / view.z;
    float4 pixel = pet(uv);
    [loop] for (int n = 0; n < 6; n++) {
        float4 one = charms[n];
        if (one.w == 0) continue;
        // Con thú nhỏ thì tim và sao vẫn phải đủ to để nhận ra.
        bool star = desk.z > 0;
        float r = max(one.z * view.z, star ? 6.8 : 7.2), rim = max(.55 * view.z, 1.1);
        float2 p = (uv - one.xy) * view.z / r;
        if (dot(p, p) > 3) continue;
        float s, c;
        sincos(star ? .35 * sin(one.x * .3) : 0, s, c);
        p = float2(p.x * c - p.y * s, p.x * s + p.y * c);
        float d = (star ? star_at(p) : heart_at(p)) * r, a = saturate(rim + .5 - d) * abs(one.w);
        float3 fill = star ? float3(1, .8, .25) : float3(.95, .33, .44), edge = star ? float3(.55, .33, .08) : float3(.59, .13, .24);
        if (!star && r > 12) fill = lerp(fill, float3(1, .92, .93), saturate(.5 - (length(p - float2(-.42, .38)) - .17) * r));
        float4 paint = float4(lerp(edge, fill, saturate(.5 - d)) * a, a);
        pixel = one.w < 0 ? pixel + paint * (1 - pixel.a) : pixel * (1 - a) + paint;
    }
    if (dot_at.z > 0) {
        float d = length(uv - dot_at.xy) - dot_at.z;
        float a = saturate(.5 - (d - dot_at.w) * view.z);
        pixel += float4((1 - saturate(.5 - d * view.z)) * a.xxx, a) * (1 - pixel.a);
    }
    [loop] for (int i = 0; i < 3; i++) {
        float4 z = zzz[i];
        if (z.w <= 0) continue;
        float2 p = (uv - z.xy) / z.z, c = float2(.36, .42);
        p = float2(p.x + p.y * .12, p.y - p.x * .12);
        float d = min(min(stroke(p, float2(-c.x, c.y), c), stroke(p, c, -c)), stroke(p, -c, float2(c.x, -c.y))) * z.z * view.z;
        pixel = ink(pixel, d, max(.1 * z.z * view.z, .7), max(.09 * z.z * view.z, .9), z.w);
    }
    if (sparks.z > 0) {
        float d = 1e3, near = 11 + 7 * sparks.z, far = near + 6.5 * (1 - .6 * sparks.z);
        [loop] for (int j = 0; j < 5; j++) {
            float s, c;
            sincos(sparks.w + (j - 2) * .46, s, c);
            d = min(d, stroke(uv - sparks.xy, float2(c, s) * near, float2(c, s) * far));
        }
        pixel = ink(pixel, d * view.z, max(.85 * view.z, .7), max(.7 * view.z, .8), ss(1, .45, sparks.z));
    }
    return pixel;
}

// Khử răng cưa: đang chạy nhanh thì vẽ 1 mẫu đúng tâm điểm ảnh; chậm hoặc đứng yên thì dùng 4 mẫu ở mép/mắt/râu.
float4 ps(float4 at : SV_Position) : SV_Target {
    static const float2 spot[4] = { float2(-.5, -.5), float2(.5, .5), float2(.5, -.5), float2(-.5, .5) };
    float4 sum = 0;
    bool fast = desk.w > .5;
    [loop] for (int i = 0; i < 4; i++) {
        float4 one = shade(at.xy * 2 + (fast ? 0 : spot[i]));
        sum += one;
        if (i == 0 && (fast || all(fwidth(one) < .03))) return one;
    }
    return sum * .25;
}
