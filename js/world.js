/* ============ 港湾世界：地形 / 城市 / 大桥 / 摩天轮 / 船只 / 驳船 / 观众 ============
   全部由代码生成（固定随机种子，每次打开都是同一座城市）。
   约定：驳船在原点；θ 为从 -z（城市方向）起算的方位角，x = r·sinθ，z = -r·cosθ。 */
'use strict';

(() => {
  const M = FW.MAT, Mesh = FW.Mesh, fbm = FW.fbm2, vn = FW.noise2, clamp = FW.clamp, lerp = FW.lerp;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const TAU = Math.PI * 2;

  /* ---------- 地形：海湾岸线 + 平坦城区 + 远处群山 ---------- */
  const KEYS = [[0, 1180], [0.6, 1200], [1.1, 1350], [1.6, 1560], [2.1, 1380], [2.45, 1000], [2.74, 905], [3.1416, 905]];
  function shoreR(th) {
    const a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th)));
    let i = 0; while (i < KEYS.length - 2 && a > KEYS[i + 1][0]) i++;
    const p = KEYS[i], q = KEYS[i + 1];
    return lerp(p[1], q[1], sstep(p[0], q[0], a)) + Math.sin(th * 7 + 1) * 8 * sstep(0.7, 1.2, a) * (1 - sstep(2.3, 2.7, a));
  }
  function landH(r, th) {
    const d = r - shoreR(th);
    if (d < 0) return -3;
    const x = r * Math.sin(th), z = -r * Math.cos(th);
    const back = 0.5 - 0.5 * Math.cos(th);                       // 0 = 城市方向，1 = 观众方向
    const amp = 760 - 330 * back, rise = sstep(1300, 5200, d);
    const n = fbm(x * 0.00052 + 40, z * 0.00052 + 40), ridge = 1 - Math.abs(fbm(x * 0.0011 + 9, z * 0.0011 + 5) * 2 - 1);
    return 2.6 + rise * amp * (0.25 + 1.1 * n * n + 0.45 * ridge * ridge * n) + sstep(700, 1700, d) * 26 * vn(x * 0.004, z * 0.004);
  }
  FW.groundHeight = (x, z) => { const r = Math.hypot(x, z); return r < 850 ? 0 : Math.max(0, landH(r, Math.atan2(x, -z))); };
  const polar = (th, d) => { const r = shoreR(th) + d; return [r * Math.sin(th), -r * Math.cos(th)]; };

  function terrain(m) {
    m.frame(0, 0, 0, 0).mat(M.LAND);
    const D = [0, 0.4, 8, 22, 50, 100, 200, 340, 520, 740, 1000, 1300, 1600, 1950, 2300, 2700, 3100, 3550, 4000, 4500, 5000, 5600, 6300, 7100, 8000, 9200];
    const N = 300, P = [];
    for (let j = 0; j < D.length; j++) {
      const row = [];
      for (let i = 0; i <= N; i++) {
        const th = ((i % N) / N) * TAU, r = shoreR(th) + D[j], y = j === 0 ? -2 : landH(r + 0.01, th);
        const e = 14, hx = landH(r + e, th) - landH(Math.max(r - e, shoreR(th) + 0.01), th), ht = landH(r + 0.01, th + e / r) - landH(r + 0.01, th - e / r);
        const sx = Math.sin(th), cz = -Math.cos(th), gr = -hx / (2 * e), gt = -ht / (2 * e);
        let nx = sx * gr + Math.cos(th) * gt, nz = cz * gr + Math.sin(th) * gt, ny = 1; const l = 1 / Math.hypot(nx, ny, nz);
        row.push([r * sx, y, r * cz, nx * l, ny * l, nz * l, (i / N) * TAU * 1200, D[j]]);
      }
      P.push(row);
    }
    for (let j = 0; j < D.length - 1; j++) for (let i = 0; i < N; i++) {
      const q = [P[j][i], P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const w = q[k];
        if (j === 0) { const l = Math.hypot(w[0], w[2]); m.v(w[0], w[1], w[2], -w[0] / l, 0, -w[2] / l, w[6], w[1]); }   // 石砌堤岸的立面
        else m.v(...w);
      }
    }
  }

  /* ---------- 城市 ---------- */
  function city(m, L, rnd) {
    const R = (a, b) => a + (b - a) * rnd(), pick = a => a[(rnd() * a.length) | 0];
    const LEDS = [[1.0, 0.62, 0.25], [0.35, 0.65, 1.0], [0.9, 0.25, 0.6], [0.3, 0.9, 0.8], [1.0, 0.85, 0.6], [0.55, 0.4, 1.0]];
    const facade = (h, office) => m.mat(office ? M.GLASS : M.HOME, rnd(), h, office ? R(0.14, 0.42) : R(0.16, 0.42));
    const beacon = (x, y, z, s = 1.3) => L.push(x, y, z, 1.5, 0.07, 0.05, s, 4);
    const roofKit = (w, d, y) => {
      m.mat(M.MATTE, 0.10, 0.10, 0.11);
      m.box(R(-w, w) * 0.18, y, R(-d, d) * 0.18, w * R(0.3, 0.5), R(3, 6), d * R(0.3, 0.5));
      for (let i = 0; i < 3; i++) m.box(R(-w, w) * 0.36, y, R(-d, d) * 0.36, R(2, 5), R(1.5, 3.5), R(2, 5));
      m.box(0, y, d / 2 - 0.4, w, 1.2, 0.8); m.box(0, y, -d / 2 + 0.4, w, 1.2, 0.8);
      m.box(w / 2 - 0.4, y, 0, 0.8, 1.2, d); m.box(-w / 2 + 0.4, y, 0, 0.8, 1.2, d);
    };
    const corners = (w, d, y0, y1, col, t = 1.0) => {
      m.mat(M.LED, ...col);
      for (const i of [-1, 1]) for (const j of [-1, 1]) m.box(i * w / 2, y0, j * d / 2, t, y1 - y0, t, y0);
    };
    const crown = (w, d, y, col, h = 2.2) => {
      m.mat(M.LED, ...col);
      m.box(0, y - h, d / 2 + 0.25, w + 1, h, 0.5); m.box(0, y - h, -d / 2 - 0.25, w + 1, h, 0.5);
      m.box(w / 2 + 0.25, y - h, 0, 0.5, h, d + 1); m.box(-w / 2 - 0.25, y - h, 0, 0.5, h, d + 1);
    };

    const B = {
      /** 层层内收的塔楼 */
      setback(w, d, h) {
        const n = 2 + ((rnd() * 3) | 0), col = pick(LEDS), led = rnd() < 0.6; let y = 0, a = w, b = d;
        for (let i = 0; i < n; i++) {
          const hh = (h - y) * (i === n - 1 ? 1 : R(0.45, 0.62));
          facade(h, true); m.box(0, y, 0, a, hh, b, y);
          if (led) crown(a, b, y + hh, col, 1.8);
          y += hh; if (i < n - 1) { a *= R(0.72, 0.86); b *= R(0.72, 0.86); }
        }
        roofKit(a, b, y);
        if (rnd() < 0.5) { m.mat(M.METAL, 0.2, 0.2, 0.22).cyl(0, y, 0, 0.9, 0.2, h * 0.13, 6); beacon(m.ox, h * 1.13, m.oz); }
      },
      /** 圆角玻璃塔，可收分 */
      round(w, d, h) {
        const p = pick([3, 4, 6]), tp = R(0.0, 0.28), col = pick(LEDS);
        const prof = a => (w / 2) * Math.pow(Math.pow(Math.abs(Math.cos(a)), p) + Math.pow(Math.abs(Math.sin(a)) * (w / d), p), -1 / p);
        facade(h, true); m.loft(20, 5, prof, t => ({ y: h * t, s: 1 - tp * t * t }), { per: 2 * (w + d) });
        m.mat(M.LED, ...col).loft(20, 1, a => prof(a) + 0.5, t => ({ y: h - 3 + 3.4 * t, s: 1 - tp }), { per: 2 * (w + d), cap: false });
        m.mat(M.MATTE, 0.1, 0.1, 0.11).cyl(0, h, 0, w * 0.22, w * 0.2, 5, 10);
        beacon(m.ox, h + 7, m.oz);
      },
      /** 顶部斜切的板楼 */
      wedge(w, d, h) {
        const s = R(0.12, 0.25) * h, a = w / 2, b = d / 2; facade(h, true); m.box(0, 0, 0, w, h - s, d);
        const y = h - s, u = [[0, y], [w, y], [w, h], [0, y]];
        m.quad([[-a, y, b], [a, y, b], [a, h, b], [-a, y, b]], u); m.quad([[a, y, -b], [-a, y, -b], [-a, y, -b], [a, h, -b]], [[0, y], [w, y], [w, y], [0, h]]);
        m.quad([[a, y, b], [a, y, -b], [a, h, -b], [a, h, b]], [[0, y], [d, y], [d, h], [0, h]]);
        m.mat(M.METAL, 0.10, 0.12, 0.15); m.quad([[-a, y, b], [a, h, b], [a, h, -b], [-a, y, -b]]);
        m.mat(M.LED, ...pick(LEDS)); m.beam([-a, y + 0.6, b], [a, h + 0.6, b], 1.1); m.beam([a, 6, b + 0.4], [a, h, b + 0.4], 1.0);
        beacon(m.ox, h + 3, m.oz);
      },
      /** 住宅楼：主体 + 凸出的阳台竖列 + 屋顶机房 */
      home(w, d, h) {
        facade(h, false); m.box(0, 0, 0, w, h, d);
        const n = Math.max(2, Math.round(w / 11));
        for (let i = 0; i < n; i++) m.box(((i + 0.5) / n - 0.5) * w, 0, d / 2 + 1, w / n * 0.55, h - 3, 2);
        roofKit(w, d, h);
      },
      /** 裙楼 / 多层 */
      low(w, d, h) {
        facade(h, rnd() < 0.4); m.box(0, 0, 0, w, h, d);
        if (rnd() < 0.5) m.box(w * R(-0.2, 0.2), h, 0, w * 0.55, h * 0.5, d * 0.7, h);
        roofKit(w, d, h);
        if (rnd() < 0.35) crown(w, d, h, pick(LEDS), 1.4);
      },
    };

    const reserved = [];
    const place = (th, d, turn = 0) => { const [x, z] = polar(th, d); m.frame(x, 2.6, z, -th + turn); return [x, z]; };
    const reserve = (th, d, r) => { const [x, z] = polar(th, d); reserved.push([x, z, r]); };

    /* 地标 1：扭转上升的超高层 */
    reserve(0.13, 230, 62); place(0.13, 230);
    m.mat(M.GLASS, 0.37, 392, 0.40).loft(36, 48, a => 31 * (1 + 0.10 * Math.cos(3 * a)), t => ({ y: 392 * t, s: 1 - 0.45 * t, r: 2.1 * t }), { per: 200 });
    for (let k = 0; k < 3; k++) {     // 沿扭转棱线攀升的灯带
      const pt = t => { const b = (k / 3) * TAU + 2.1 * t, r = 34.6 * (1 - 0.45 * t); return [Math.cos(b) * r, 392 * t, Math.sin(b) * r]; };
      m.mat(M.LED, 0.45, 0.72, 1.0); for (let i = 0; i < 40; i++) m.beam(pt(i / 40), pt((i + 1) / 40), 1.5, 1.5, i * 10);
    }
    m.mat(M.LED, 0.7, 0.85, 1.0).loft(36, 1, a => 31.5 * (1 + 0.10 * Math.cos(3 * a)), t => ({ y: 385 + 13 * t, s: 0.55 - 0.05 * t, r: 2.1 }), { per: 200, cap: false });
    beacon(m.ox, 404, m.oz, 1.8);

    /* 地标 2：顶部开洞的方塔 */
    reserve(0.205, 340, 60); place(0.205, 340, 0.5);
    { const H = 330, w0 = 46; const wAt = y => w0 * (1 - 0.35 * Math.pow(y / H, 1.6));
      m.mat(M.GLASS, 0.71, H, 0.34);
      for (let i = 0; i < 12; i++) { const y = i * 22.5, w = wAt(y); m.box(0, y, 0, w, 22.5, w0 * (1 - 0.052 * i), y); }
      const w = wAt(270); m.box(-w * 0.40, 270, 0, w * 0.2, 52, 15, 270); m.box(w * 0.40, 270, 0, w * 0.2, 52, 15, 270); m.box(0, 322, 0, w, 8, 15, 322);
      m.mat(M.LED, 1.0, 0.75, 0.42); m.box(0, 269, 7.8, w * 0.6, 1.6, 0.6); m.box(0, 321, 7.8, w * 0.6, 1.6, 0.6); m.box(-w * 0.3, 270, 7.8, 1.4, 52, 0.6); m.box(w * 0.3, 270, 7.8, 1.4, 52, 0.6);
      beacon(m.ox, 334, m.oz, 1.8); }

    /* 地标 3：宝塔式层叠塔 */
    reserve(0.055, 330, 58); place(0.055, 330, 0.4);
    { let y = 0, w = 44, hh = 62;
      for (let i = 0; i < 9; i++) {
        const w2 = w * 0.94; m.mat(M.GLASS, 0.52, 300, 0.42);
        m.loft(8, 3, () => 1, t => ({ y: y + hh * t, s: (w2 / 1.75) * (0.93 + 0.12 * t * t) }), { per: w * 3.6, smooth: false, ph: Math.PI / 8 });
        m.mat(M.LED, 1.0, 0.70, 0.32).loft(8, 1, () => 1, t => ({ y: y + hh - 1.2 + 1.6 * t, s: (w2 / 1.75) * 1.09 }), { per: w * 3.6, smooth: false, ph: Math.PI / 8, cap: false });
        y += hh; w *= 0.875; hh *= 0.80;
      }
      m.mat(M.METAL, 0.4, 0.36, 0.28).cyl(0, y, 0, 3, 0.3, 48, 8); beacon(m.ox, y + 52, m.oz, 1.8); }

    /* 地标 4：球串电视塔 */
    reserve(-0.17, 75, 70); place(-0.17, 75);
    { m.mat(M.MATTE, 0.30, 0.30, 0.33);
      for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU + 0.5, c = Math.cos(a), s = Math.sin(a); m.beam([c * 46, 0, s * 46], [c * 8, 88, s * 8], 6); m.cyl(c * 7.5, 0, s * 7.5, 3.6, 3.4, 258, 10); }
      const pearl = (y, r, col) => {
        m.mat(M.CABIN, 0.24, 0.16, 0.24).sphere(0, y, 0, r, 26, 16);
        m.mat(M.LED, ...col); for (let j = -3; j <= 3; j++) { const b = j * 0.36, rr = Math.cos(b) * r + 0.3; m.loft(26, 1, () => rr, t => ({ y: y + Math.sin(b) * r + 0.9 * t, s: 1 }), { cap: false, per: 160 }); }
      };
      pearl(88, 25, [1.0, 0.26, 0.62]); pearl(230, 17, [1.0, 0.26, 0.62]); pearl(272, 7, [0.7, 0.4, 1.0]);
      for (let i = 0; i < 5; i++) m.mat(M.LED, 0.55, 0.5, 1.0).cyl(0, 122 + i * 19, 0, 12.5, 12.5, 2, 16);
      m.mat(M.METAL, 0.35, 0.35, 0.4).cyl(0, 276, 0, 2.2, 0.4, 84, 8);
      m.mat(M.LED, 0.8, 0.8, 1.0); for (let i = 0; i < 5; i++) m.cyl(0, 288 + i * 13, 0, 2.6 - i * 0.3, 2.6 - i * 0.3, 1.6, 8);
      beacon(m.ox, 366, m.oz, 2);
      m.mat(M.CABIN, 0.2, 0.18, 0.18).cyl(0, 0, 0, 52, 50, 9, 32); }

    /* 地标 5：贝壳状歌剧院（岸边） */
    reserve(-0.36, 48, 85); place(-0.36, 48);
    m.mat(M.CABIN, 0.2, 0.19, 0.18).box(0, 0, 0, 130, 7, 62);
    for (const [ox, s] of [[-40, 1.0], [-14, 1.25], [18, 1.05], [44, 0.75]]) for (const side of [-1, 1]) {
      const G = 12, grid = [];
      for (let j = 0; j <= G; j++) { const row = []; for (let i = 0; i <= G; i++) { const u = i / G, v = j / G; row.push([ox + (30 * v - 8) * s, 7 + 40 * s * Math.sin(u * Math.PI / 2) * (1 - 0.72 * v * v), side * 24 * s * Math.cos(u * Math.PI / 2) * (1 - 0.6 * v)]); } grid.push(row); }
      m.mat(M.SAIL, 0.62, 0.60, 0.66);
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) m.quad([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]], [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]);
    }

    /* 摩天轮的支架（转动部分是独立网格） */
    reserve(0.36, 30, 85); { const [x, z] = place(0.36, 30); FW.WHEEL_AT = [x, 2.6 + 78, z, -0.36];
      m.mat(M.METAL, 0.45, 0.46, 0.5);
      for (const s of [-1, 1]) for (const k of [-1, 1]) m.beam([k * 34, 0, s * 13], [0, 78, s * 5], 2.2);
      m.beam([0, 78, -8], [0, 78, 8], 4.5); m.mat(M.CABIN, 0.2, 0.2, 0.2).box(0, 0, 0, 84, 7, 34); }

    /* 普通建筑：沿岸线逐排布置，成簇隆起 */
    const CL = [[0.12, 0.17, 290], [-0.13, 0.14, 180], [-0.52, 0.13, 215], [0.55, 0.13, 190], [0.92, 0.14, 130], [-0.98, 0.16, 120], [2.0, 0.2, 60], [-1.9, 0.25, 60]];
    let count = 0;
    for (let row = 0; row < 13; row++) {
      const d = 42 + row * 68 + row * row * 2.2;
      for (let th = -2.55; th < 2.55;) {
        const r = shoreR(th) + d, a = Math.abs(th), step = (a < 1.25 ? R(50, 74) : R(90, 170)) / r;
        th += step;
        if (a > 1.25 && (row > 5 || rnd() < 0.4)) continue;
        if (rnd() < 0.05 + row * 0.02) continue;
        const [x, z] = polar(th, d + R(-9, 9));
        if (reserved.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2])) continue;
        if (FW.BRIDGE && nearBridge(x, z)) continue;
        let H = 0; for (const c of CL) H += c[2] * Math.exp(-Math.pow((th - c[0]) / c[1], 2)) * Math.exp(-Math.pow((d - 330) / 330, 2));
        const h = (a < 1.25 ? R(20, 58) : R(10, 26)) + H * (0.22 + 0.78 * Math.pow(rnd(), 1.5)) * (row === 0 ? 0.25 : 1);
        const w = R(26, 42) * (h > 130 ? 1.05 : 1), dd = R(22, 34);
        m.frame(x, landH(Math.hypot(x, z), th), z, -th + (rnd() < 0.7 ? R(-0.08, 0.08) : R(-0.6, 0.6)));
        if (h > 85) { const t = rnd(); (t < 0.42 ? B.setback : t < 0.75 ? B.round : B.wedge)(w, dd, h); if (rnd() < 0.3) corners(w, dd, 4, h * 0.5, pick(LEDS)); } else if (h > 34 && rnd() < 0.65) B.home(w, 16, h); else B.low(w, dd, Math.min(h, 40));
        count++;
      }
    }
    FW.CITY_COUNT = count;
  }

  /* ---------- 斜拉桥 ---------- */
  const BR = (() => {
    const A = polar(-1.26, -6), B = polar(-0.42, -6), L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const tx = (B[0] - A[0]) / L, tz = (B[1] - A[1]) / L;
    return { A, B, L, tx, tz, Y: 36 };
  })();
  FW.BRIDGE = BR;
  const bp = (s, o, y) => [BR.A[0] + BR.tx * s - BR.tz * o, y, BR.A[1] + BR.tz * s + BR.tx * o];
  const deckY = s => { const e = s < 0 ? -s : s > BR.L ? s - BR.L : 0; return Math.max(3.4, BR.Y + 6 * Math.sin(clamp(s / BR.L, 0, 1) * Math.PI) - e * 0.11); };
  function nearBridge(x, z) {
    const s = (x - BR.A[0]) * BR.tx + (z - BR.A[1]) * BR.tz, o = -(x - BR.A[0]) * BR.tz + (z - BR.A[1]) * BR.tx;
    return s > -340 && s < BR.L + 340 && Math.abs(o) < 34;
  }
  function bridge(m, L) {
    m.frame(0, 0, 0, 0);
    const S0 = -300, S1 = BR.L + 300, seg = 60;
    for (let i = 0; i < seg; i++) {
      const a = lerp(S0, S1, i / seg), b = lerp(S0, S1, (i + 1) / seg);
      m.mat(M.MATTE, 0.20, 0.20, 0.22).beam(bp(a, 0, deckY(a)), bp(b, 0, deckY(b)), 25, 2.4, a - S0);
      m.mat(M.MATTE, 0.5, 0.5, 0.46); for (const o of [-10.6, -0.3, 0.3, 10.6]) m.beam(bp(a, o, deckY(a) + 1.22), bp(b, o, deckY(b) + 1.22), 0.16, 0.05);
      for (const o of [-5, 5]) for (let q = 0; q < 2; q++) { const s = lerp(a, b, q * 0.5), e = Math.min(s + 6, b); m.beam(bp(s, o, deckY(s) + 1.22), bp(e, o, deckY(e) + 1.22), 0.16, 0.05); }
      m.mat(M.LED, 0.42, 0.62, 1.0); for (const o of [-12.8, 12.8]) m.beam(bp(a, o, deckY(a) + 0.4), bp(b, o, deckY(b) + 0.4), 0.7, 1.0, a - S0);
    }
    for (let s = S0 + 8; s < S1; s += 24) for (const o of [-11, 11]) L.push(...bp(s, o, deckY(s) + 9), 1.0, 0.72, 0.42, 1.0, 4);
    m.mat(M.MATTE, 0.22, 0.22, 0.24);
    for (let s = S0 + 30; s < S1; s += 62) { if (s > BR.L * 0.2 && s < BR.L * 0.8) continue; for (const o of [-7, 7]) { const p = bp(s, o, -3); m.cyl(p[0], -3, p[2], 1.7, 1.7, deckY(s) + 2, 8, false); } }
    for (const f of [0.27, 0.73]) {
      const s0 = BR.L * f, top = 178, y0 = deckY(s0);
      m.mat(M.MATTE, 0.34, 0.34, 0.37);
      for (const k of [-1, 1]) { m.beam(bp(s0, k * 19, -3), bp(s0, k * 17, y0 + 6), 8, 6.5); m.beam(bp(s0, k * 17, y0 + 6), bp(s0, k * 4.5, top - 40), 6, 5.5); m.beam(bp(s0, k * 4.5, top - 40), bp(s0, k * 4.0, top), 5, 5); }
      m.beam(bp(s0, -17, y0 - 4), bp(s0, 17, y0 - 4), 5, 5); m.beam(bp(s0, -4, top - 40), bp(s0, 4, top - 40), 4, 4); m.beam(bp(s0, -4, top), bp(s0, 4, top), 6, 5);
      m.box(...bp(s0, 0, -1), 46, 5, 46);
      m.mat(M.LED, 0.5, 0.7, 1.0); for (const k of [-1, 1]) m.beam(bp(s0 + 3.2, k * 17, y0 + 6), bp(s0 + 2.8, k * 4.5, top - 40), 0.8, 0.8);
      L.push(...bp(s0, 0, top + 4), 1.5, 0.07, 0.05, 2, 4);
      for (let i = 1; i <= 15; i++) for (const dir of [-1, 1]) for (const k of [-1, 1]) {
        const s = s0 + dir * i * 17.5, a = bp(s, k * 12, deckY(s) + 1), b = bp(s0, k * 4, top - 4 - (15 - i) * 3.4);
        m.mat(M.GLOW, 0.05, 0.06, 0.08).beam(a, b, 0.34);
        for (let q = 1; q < 9; q++) { const t = q / 9; L.push(lerp(a[0], b[0], t), lerp(a[1], b[1], t) + 0.85, lerp(a[2], b[2], t), 0.26, 0.46, 1.0, 0.95, 5, t * 0.8 + i * 0.045); }   // 拉索上的点光源，形成流动的“光之竖琴”
      }
    }
  }

  /* ---------- 摩天轮（绕自身轴转动） ---------- */
  function wheel(m) {
    m.frame(0, 0, 0, 0);
    const R = 68, N = 72, P = (i, r, z) => { const a = (i / N) * TAU; return [Math.cos(a) * r, Math.sin(a) * r, z]; };
    const ang = i => (i / N) * TAU;
    const led = (a, b, w, u, r) => { const n0 = m.n; m.mat(M.WHEEL).beam(a, b, w); for (let k = n0; k < m.n; k++) { m.a[k * 12 + 6] = u; m.a[k * 12 + 7] = r === undefined ? Math.hypot(m.a[k * 12], m.a[k * 12 + 1]) : r; } };
    for (let i = 0; i < N; i++) for (const z of [-4, 4]) { led(P(i, R, z), P(i + 1, R, z), 1.2, ang(i), R); led(P(i, R - 7, z), P(i + 1, R - 7, z), 0.8, ang(i), R - 7); led(P(i, R - 7, z), P(i + 1, R, z), 0.45, ang(i), R - 3); }
    for (let i = 0; i < N; i += 3) for (const z of [-4, 4]) led(P(i, 3, z * 0.9), P(i, R - 7, z), 0.55, ang(i));
    m.mat(M.METAL, 0.4, 0.4, 0.45); for (const z of [-5, 3]) m.loft(16, 1, () => 5, t => ({ y: 0, s: 1 - t * 0.999 }), { cap: false });
    for (let i = 0; i < 36; i++) { const p = P(i * 2, R + 4.2, 0); m.mat(M.CABIN, 0.3, 0.3, 0.34).sphere(p[0], p[1], p[2], 2.7, 8, 6); }
  }

  /* ---------- 发射驳船：五节浮箱 + 炮筒架 + 控制舱 ---------- */
  function mortarRack(m, x, y, z, nx, nz, r, h, gap, rnd) {
    const w = nx * gap, d = nz * gap;
    m.mat(M.MATTE, 0.17, 0.11, 0.06);
    for (const yy of [0.16, h * 0.62]) { m.box(x, y + yy, z - d / 2 - 0.05, w + 0.2, 0.14, 0.08); m.box(x, y + yy, z + d / 2 + 0.05, w + 0.2, 0.14, 0.08); m.box(x - w / 2 - 0.05, y + yy, z, 0.08, 0.14, d + 0.2); m.box(x + w / 2 + 0.05, y + yy, z, 0.08, 0.14, d + 0.2); }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const px = x + (i + 0.5) * gap - w / 2, pz = z + (j + 0.5) * gap - d / 2, c = rnd() < 0.5 ? 0.11 : 0.15;
      m.mat(M.METAL, c, c * 1.02, c * 1.08); m.cyl(px, y, pz, r, r, h, 8, false);
      m.mat(M.MATTE, 0.012, 0.012, 0.012); m.cyl(px, y + h - 0.12, pz, r * 0.86, r * 0.86, 0.02, 8);
    }
  }
  function barge(m, L, rnd) {
    m.frame(0, 0, 0, 0);
    for (let b = -2; b <= 2; b++) {
      const cx = b * 50;
      m.mat(M.MATTE, 0.16, 0.05, 0.035); m.box(cx, -1, 0, 47.4, 1.35, 15.4);
      m.mat(M.MATTE, 0.075, 0.085, 0.10); m.box(cx, 0.35, 0, 48, 0.55, 16);
      m.mat(M.MATTE, 0.085, 0.065, 0.045); for (let i = -11; i <= 11; i++) m.box(cx + i * 2.05, 0.9, 0, 1.9, 0.06, 15.2);      // 木甲板
      m.mat(M.MATTE, 0.02, 0.02, 0.022); for (let i = -5; i <= 5; i++) for (const s of [-1, 1]) m.sphere(cx + i * 4.4, 0.2, s * 8.1, 0.62, 8, 6);   // 防撞轮胎
      for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) { m.mat(M.METAL, 0.3, 0.3, 0.3); m.cyl(cx + i * 7.6, 0.9, s * 7.6, 0.05, 0.05, 1.05, 5); if (i < 3) for (const y of [1.4, 1.9]) m.beam([cx + i * 7.6, y, s * 7.6], [cx + (i + 1) * 7.6, y, s * 7.6], 0.05); }
      mortarRack(m, cx - 14, 0.96, -1.5, 14, 5, 0.17, 0.95, 0.52, rnd); mortarRack(m, cx - 14, 0.96, 3.4, 10, 3, 0.26, 1.15, 0.78, rnd);
      mortarRack(m, cx + 12, 0.96, 2.2, 9, 5, 0.22, 1.05, 0.66, rnd); mortarRack(m, cx + 12, 0.96, -3, 5, 2, 0.36, 1.35, 1.1, rnd);
      for (let i = 0; i < 4; i++) { m.mat(M.MATTE, 0.22, 0.17, 0.10); m.box(cx - 2 + rnd() * 3, 0.96, -5.6 + i * 1.3, 1.5, 0.8 + rnd() * 0.5, 1.0); }
      for (const s of [-1, 1]) { L.push(cx + s * 23.6, 2.6, 7.6, 1.0, 0.30, 0.06, 0.16, 4); L.push(cx + s * 23.6, 2.6, -7.6, 1.0, 0.30, 0.06, 0.16, 4); }
      if (b < 2) { m.mat(M.MATTE, 0.06, 0.06, 0.06); for (const z of [-5, 0, 5]) m.beam([cx + 24, 0.6, z], [cx + 26, 0.6, z], 0.5, 0.3); m.mat(M.MATTE, 0.2, 0.17, 0.1); m.box(cx + 25, 0.88, 0, 3, 0.1, 2.4); }
    }
    for (const s of [-1, 1]) {     // 两端的控制舱
      const x = s * 118;
      m.mat(M.MATTE, 0.42, 0.42, 0.44).box(x, 0.9, -5, 8, 0.8, 4); m.mat(M.CABIN, 0.42, 0.42, 0.44).box(x, 1.7, -5, 8, 2.0, 4); m.mat(M.MATTE, 0.35, 0.08, 0.05).box(x, 3.7, -5, 8.8, 0.3, 4.8);
      m.mat(M.METAL, 0.3, 0.3, 0.3).cyl(x, 4, -5, 0.09, 0.05, 6, 6); L.push(x, 10.2, -5, 1.0, 0.95, 0.85, 0.35, 4);
    }
  }

  /* ---------- 船 ---------- */
  /** 船壳：沿船长放样的截面。L 长 W 宽 H 舷高，bow/stern 为两端翘起高度 */
  function hull(m, len, wid, H, bow, stern, col, trim) {
    const N = 26, K = 8, P = [];
    const sheer = t => H + bow * Math.pow(Math.max(0, t), 2.6) + stern * Math.pow(Math.max(0, -t), 2.6);
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * 2 - 1, w = (wid / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), t > 0 ? 2.3 : 4)), t > 0 ? 0.8 : 0.5) + 0.04, top = sheer(t), row = [];
      for (let j = 0; j <= K; j++) { const a = (j / K) * Math.PI, y = -0.8 + (top + 0.8) * (1 - Math.sin(a)), k = Math.pow(Math.sin(Math.min(a, Math.PI - a) + 0.0001), 0.001); row.push([t * len / 2 * (1 - 0.06 * (1 - (y + 0.8) / (top + 0.8))), y, -Math.sign(Math.cos(a)) * w * Math.pow(Math.abs(Math.cos(a)), 0.45) * k]); }
      P.push(row);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { m.mat(M.MATTE, ...col); m.quad([P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]]); }
    for (let i = 0; i < N; i++) {
      const a = P[i], b = P[i + 1];
      m.mat(M.MATTE, 0.20, 0.13, 0.07); m.quad([a[0], b[0], b[K], a[K]].map(p => [p[0], p[1] - 0.35, p[2]]));
      m.mat(M.MATTE, ...trim); m.beam(a[0], b[0], 0.22, 0.3); m.beam(a[K], b[K], 0.22, 0.3);
    }
    return sheer;
  }
  /** 中式翘角屋顶：长 a、宽 b、檐口高 y、举高 h */
  function roof(m, x, y, z, a, b, h, col, lamps, curl = 1) {
    const G = 14, f = (u, v) => {      // u,v ∈ [-1,1]
      const e = Math.max(Math.abs(v), clamp((Math.abs(u) - 0.55) / 0.45, 0, 1)), c = Math.pow(Math.abs(u), 6) * Math.pow(Math.abs(v), 6);
      return [x + u * a / 2 * (1 + 0.04 * c), y + h * Math.pow(1 - e, 1.55) + curl * c, z + v * b / 2 * (1 + 0.05 * c)];
    };
    m.mat(M.TILE, ...col);
    for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
      const u0 = (i / G) * 2 - 1, u1 = ((i + 1) / G) * 2 - 1, v0 = (j / G) * 2 - 1, v1 = ((j + 1) / G) * 2 - 1;
      m.quad([f(u0, v1), f(u1, v1), f(u1, v0), f(u0, v0)], [[u0 * a / 2, v1], [u1 * a / 2, v1], [u1 * a / 2, v0], [u0 * a / 2, v0]]);
    }
    m.mat(M.GLOW, 1.3, 0.62, 0.20);
    for (const s of [-1, 1]) for (let i = 0; i < G; i++) { const u0 = (i / G) * 2 - 1, u1 = ((i + 1) / G) * 2 - 1; m.beam(f(u0, s), f(u1, s), 0.10); m.beam(f(s, u0), f(s, u1), 0.10); }
    m.mat(M.MATTE, 0.3, 0.2, 0.08).beam([x - a * 0.29, y + h + 0.1, z], [x + a * 0.29, y + h + 0.1, z], 0.28, 0.4);
    if (lamps) for (const i of [-1, 1]) for (const j of [-1, 1]) lantern(m, lamps, x + i * a * 0.47, y - 0.7 + curl * 0.6, z + j * b * 0.47);
  }
  function lantern(m, L, x, y, z, s = 1) {
    m.mat(M.SAIL, 2.4, 0.42, 0.10).sphere(x, y, z, 0.42 * s, 10, 7, 0.85);
    m.mat(M.GLOW, 0.9, 0.5, 0.12); m.cyl(x, y + 0.33 * s, z, 0.18 * s, 0.18 * s, 0.1 * s, 6); m.cyl(x, y - 0.42 * s, z, 0.18 * s, 0.18 * s, 0.1 * s, 6); m.cyl(x, y - 0.95 * s, z, 0.07 * s, 0.03 * s, 0.5 * s, 4);
    L.push(m.ox + x * m.c + z * m.s, m.oy + y * m.k, m.oz - x * m.s + z * m.c, 0.75, 0.17, 0.04, 0.75 * s, 4);
  }
  function columns(m, x, y, z, a, b, h, n) {
    m.mat(M.MATTE, 0.34, 0.05, 0.03);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) m.cyl(x + ((i / (n - 1)) * 2 - 1) * a / 2, y, z + s * b / 2, 0.13, 0.13, h, 6, false);
  }
  /** 画舫：双层楼阁式游船 */
  function painted(m, L) {
    m.frame(0, 0, 0, 0); hull(m, 34, 8, 1.7, 2.6, 2.0, [0.17, 0.05, 0.03], [0.55, 0.32, 0.08]);
    m.mat(M.CABIN, 0.26, 0.06, 0.03).box(-1, 1.4, 0, 21, 2.5, 5.0); columns(m, -1, 1.4, 0, 23, 6.4, 3.0, 9); roof(m, -1, 4.4, 0, 26, 8.6, 1.3, [0.05, 0.12, 0.10], L, 0.9);
    m.mat(M.CABIN, 0.26, 0.06, 0.03).box(-1, 5.4, 0, 12, 2.1, 3.6); columns(m, -1, 5.4, 0, 13.4, 4.8, 2.6, 6); roof(m, -1, 8.0, 0, 16.4, 7.0, 2.1, [0.05, 0.12, 0.10], L, 1.1);
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) lantern(m, L, -10 + i * 3, 3.75, s * 3.9, 0.8);
    roof(m, 12.4, 4.6, 0, 5, 5, 1.7, [0.05, 0.12, 0.10], null, 0.7); columns(m, 12.4, 2.2, 0, 3.6, 3.6, 2.6, 2); lantern(m, L, 12.4, 4.2, 0);
  }
  /** 红帆船 */
  function junk(m, L) {
    m.frame(0, 0, 0, 0); hull(m, 26, 7, 2.0, 2.0, 3.6, [0.15, 0.08, 0.04], [0.42, 0.22, 0.08]);
    m.mat(M.CABIN, 0.20, 0.11, 0.05).box(-7.5, 2.2, 0, 6.5, 2.4, 4.6); m.mat(M.MATTE, 0.2, 0.09, 0.04).box(-7.5, 4.6, 0, 7.4, 0.25, 5.4);
    const sail = (x, h, w, z, tw) => {
      m.mat(M.MATTE, 0.2, 0.12, 0.06).cyl(x, 1.4, 0, 0.26, 0.14, h + 2.6, 8);
      const G = 16, K = 9, f = (u, v) => { const ww = w * (0.72 + 0.4 * v - 0.62 * v * v * v), q = (u - 0.28) * ww; return [x + q * Math.cos(tw), 3.0 + (h - 2.2) * v + (u) * 1.7 * v, z + q * Math.sin(tw) + Math.sin(u * Math.PI) * 0.9 + 0.12 * Math.sin(v * K * Math.PI)]; };
      m.mat(M.SAIL, 0.50, 0.075, 0.035);
      for (let j = 0; j < K * 3; j++) for (let i = 0; i < G; i++) { const u0 = i / G, u1 = (i + 1) / G, v0 = j / (K * 3), v1 = (j + 1) / (K * 3); m.quad([f(u0, v0), f(u1, v0), f(u1, v1), f(u0, v1)], [[u0 * w, v0 * h], [u1 * w, v0 * h], [u1 * w, v1 * h], [u0 * w, v1 * h]]); }
      m.mat(M.MATTE, 0.12, 0.06, 0.03);
      for (let j = 0; j <= K; j++) for (let i = 0; i < 8; i++) m.beam(f(i / 8, j / K), f((i + 1) / 8, j / K), 0.13);
    };
    sail(2.2, 17, 11, 0.3, 0.42); sail(8.8, 11.5, 7, 0.3, 0.55); sail(-7.2, 11, 6, 0.3, 0.36);
    lantern(m, L, 12.6, 5.2, 0, 1); lantern(m, L, -12, 6.6, 0, 1.2); lantern(m, L, -4, 4.4, 2.6); lantern(m, L, -4, 4.4, -2.6);
  }
  /** 观光游轮：三层甲板 + 灯串 */
  function cruiser(m, L) {
    m.frame(0, 0, 0, 0); hull(m, 48, 11, 2.6, 1.8, 0.2, [0.34, 0.35, 0.38], [0.6, 0.62, 0.66]);
    for (const [y, a, b, x] of [[2.4, 36, 9, -3], [5.0, 28, 7.6, -4], [7.6, 15, 6, -3]]) {
      m.mat(M.CABIN, 0.42, 0.43, 0.46).box(x, y, 0, a, 2.3, b); m.mat(M.MATTE, 0.5, 0.5, 0.54).box(x, y + 2.3, 0, a + 2.4, 0.3, b + 1.4);
      m.mat(M.LED, 0.35, 0.7, 1.0); for (const s of [-1, 1]) m.box(x, y + 2.32, s * (b + 1.4) / 2, a + 2.4, 0.2, 0.12);
    }
    m.mat(M.METAL, 0.5, 0.5, 0.55).cyl(-4, 10.2, 0, 0.2, 0.1, 9, 6);
    for (const [x, y] of [[21, 4.6], [-22, 3.4]]) for (let i = 0; i <= 16; i++) { const t = i / 16; L.push(lerp(x, -4, t), lerp(y, 19, t) - Math.sin(t * Math.PI) * 2.2, 0, 1.0, 0.66, 0.30, 0.32, 4); }
    for (let i = 0; i < 26; i++) person(m, -14 + (i % 13) * 1.6, 10.2 - (i % 2) * 0, (i < 13 ? -1 : 1) * 1.8, i * 1.7, 0.95, i % 5 === 0, L);
  }

  /* ---------- 观众 ---------- */
  function person(m, x, y, z, seed, s = 1, phone = false) {
    const f = q => { const v = Math.sin(seed * q + q) * 43758.5453; return v - Math.floor(v); };
    const keep = [m.ox, m.oy, m.oz, m.c, m.s, m.k], h = s * (0.92 + 0.16 * f(1.3)), yaw = (f(4.4) - 0.5) * 1.1, wide = 0.92 + 0.22 * f(8.8);
    m.frame(x, y, z, yaw, h);
    const HUES = [[0.20, 0.035, 0.03], [0.05, 0.07, 0.14], [0.16, 0.15, 0.14], [0.03, 0.03, 0.035], [0.16, 0.10, 0.04], [0.05, 0.10, 0.08], [0.20, 0.10, 0.13], [0.09, 0.09, 0.11]];
    const top = HUES[(f(3.1) * HUES.length) | 0], coat = f(6.2) < 0.35, pants = f(2.2) < 0.5 ? [0.025, 0.028, 0.04] : [0.045, 0.04, 0.036], stance = 0.075 + 0.05 * f(9.1);
    const tube = (a, b, r0, r1, n = 5) => {       // 任意两点间的圆台（四肢）
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
      let ex = 1 - tx * tx, ey = -tx * ty, ez = -tx * tz; const q = 1 / Math.hypot(ex, ey, ez); ex *= q; ey *= q; ez *= q;
      const fx = ty * ez - tz * ey, fy = tz * ex - tx * ez, fz = tx * ey - ty * ex;
      const P = (p, r, i) => { const w = (i / n) * TAU, c = Math.cos(w), k = Math.sin(w), nx = ex * c + fx * k, ny = ey * c + fy * k, nz = ez * c + fz * k; return [p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz]; };
      for (let i = 0; i < n; i++) { const A = P(a, r0, i), B = P(a, r0, i + 1), C = P(b, r1, i + 1), D = P(b, r1, i); for (const v of [A, B, C, A, C, D]) m.v(...v); }
    };
    m.mat(M.MATTE, ...pants);
    for (const k of [-1, 1]) { tube([k * stance, 0.03, 0], [k * 0.085, 0.84, 0], 0.052, 0.082); m.box(k * stance, 0, -0.04, 0.09, 0.07, 0.24); }
    m.mat(M.MATTE, ...top);
    const RR = [0.150, 0.138, 0.158, 0.178, 0.165, 0.062], YY = [0.78, 0.98, 1.16, 1.30, 1.40, 1.47];
    m.loft(8, 5, a => 1 - 0.40 * Math.abs(Math.sin(a)), t => { const i = Math.round(t * 5); return { y: YY[i], s: RR[i] * wide * 1.12 }; });
    if (coat) m.loft(8, 2, a => 1 - 0.34 * Math.abs(Math.sin(a)), t => ({ y: 0.42 + 0.44 * t, s: (0.225 - 0.055 * t) * wide }), { cap: false });
    const sh = 0.185 * wide;
    if (phone) { for (const k of [-1, 1]) { tube([k * sh, 1.36, 0], [k * 0.21, 1.33, -0.24], 0.050, 0.042); tube([k * 0.21, 1.33, -0.24], [k * 0.07, 1.62, -0.36], 0.042, 0.032); } }
    else if (f(5.5) < 0.12) { tube([sh, 1.38, 0], [0.30, 1.62, -0.06], 0.05, 0.042); tube([0.30, 1.62, -0.06], [0.36, 1.90, -0.12], 0.042, 0.032); tube([-sh, 1.36, 0], [-0.24, 0.86, -0.04], 0.05, 0.032); }     // 指向天空
    else for (const k of [-1, 1]) { tube([k * sh, 1.37, 0], [k * (sh + 0.055), 1.08, 0.02], 0.050, 0.042); tube([k * (sh + 0.055), 1.08, 0.02], [k * (sh + 0.03), 0.82, -0.05], 0.042, 0.030); }
    m.mat(M.MATTE, 0.24, 0.155, 0.11); tube([0, 1.44, 0], [0, 1.54, -0.01], 0.048, 0.046); m.sphere(0, 1.625, -0.012, 0.098, 8, 6, 1.18);
    const hair = f(7.7); m.mat(M.MATTE, 0.018, 0.014, 0.012);
    if (hair < 0.12) { m.mat(M.MATTE, ...HUES[(f(1.9) * 8) | 0]); m.sphere(0, 1.67, 0, 0.115, 8, 5, 0.95); }        // 帽子
    else { m.sphere(0, 1.655, 0.022, 0.107, 8, 6, 1.08); if (hair > 0.6) m.loft(7, 2, a => 1 - 0.35 * Math.abs(Math.cos(a)), t => ({ y: 1.36 + 0.30 * t, s: 0.085 + 0.02 * t, z: 0.055 }), { cap: false }); }
    if (phone) { m.mat(M.MATTE, 0.01, 0.01, 0.012).box(0, 1.60, -0.385, 0.165, 0.09, 0.012); m.mat(M.GLOW, 0.42, 0.40, 0.46); m.quad([[-0.075, 1.607, -0.377], [0.075, 1.607, -0.377], [0.075, 1.683, -0.377], [-0.075, 1.683, -0.377]]); }
    [m.ox, m.oy, m.oz, m.c, m.s, m.k] = keep;
  }

  /* ---------- 树 ---------- */
  function tree(m, x, y, z, s, rnd) {
    m.frame(x, y, z, rnd() * 6);
    m.mat(M.MATTE, 0.07, 0.05, 0.035).cyl(0, 0, 0, 0.32 * s, 0.16 * s, 3.2 * s, 6, false);
    m.mat(M.LEAF, 0.045, 0.085, 0.04);
    for (let k = 0; k < 4; k++) {
      const cx = (rnd() - 0.5) * 2.6 * s, cy = (3.4 + rnd() * 2.0) * s, cz = (rnd() - 0.5) * 2.6 * s, r = (1.4 + rnd() * 0.8) * s, sd = rnd() * 50;
      m.loft(9, 6, (a, t) => r * Math.sqrt(Math.max(0.0004, 1 - Math.pow(t * 2 - 1, 2))) * (0.78 + 0.5 * vn(a * 2.1 + sd, t * 6 + sd)), t => ({ y: cy + (t * 2 - 1) * r * 0.82, s: 1, x: cx, z: cz }), { cap: false });
    }
  }
  function willow(m, x, y, z, s, rnd) {
    m.frame(x, y, z, rnd() * 6);
    m.mat(M.MATTE, 0.07, 0.05, 0.035); m.beam([0, 0, 0], [0.5 * s, 3 * s, 0.2], 0.55 * s); m.beam([0.5 * s, 3 * s, 0.2], [0, 5.6 * s, 0], 0.36 * s);
    m.mat(M.LEAF, 0.05, 0.095, 0.035);
    for (let i = 0; i < 150; i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 3.6 * s, top = (6.6 - r * 0.32 / s + rnd() * 0.5) * s, len = (1.8 + rnd() * 3.0) * s, w = 0.10 + rnd() * 0.08;
      let p = [Math.cos(a) * r * 0.62, top, Math.sin(a) * r * 0.62];
      for (let k = 0; k < 5; k++) { const q = [Math.cos(a) * r * (0.62 + 0.115 * (k + 1)), top - len * Math.pow((k + 1) / 5, 1.3), Math.sin(a) * r * (0.62 + 0.115 * (k + 1))]; m.beam(p, q, w * (1 - k * 0.13), w * 0.4); p = q; }
    }
  }

  /* ---------- 观景长堤（观众一侧）：栏杆、路灯、人群、亭子、垂柳 ---------- */
  function promenade(m, L, rnd) {
    const at = (th, d) => { const [x, z] = polar(Math.PI + th, d); return [x, z]; };
    const STEP = 0.0062;
    for (let i = -78; i < 78; i++) {
      const a = at(i * STEP, 0.7), b = at((i + 1) * STEP, 0.7);
      m.frame(0, 0, 0, 0).mat(M.MATTE, 0.24, 0.24, 0.23);
      m.box(a[0], 2.6, a[1], 0.34, 1.12, 0.34); m.sphere(a[0], 3.86, a[1], 0.2, 6, 5);
      m.beam([a[0], 3.5, a[1]], [b[0], 3.5, b[1]], 0.16, 0.16); m.beam([a[0], 2.95, a[1]], [b[0], 2.95, b[1]], 0.1, 0.42);
      if (i % 5 === 0) {
        const p = at(i * STEP, 1.8);
        m.mat(M.METAL, 0.08, 0.08, 0.09).cyl(p[0], 2.6, p[1], 0.11, 0.07, 5.2, 6);
        m.mat(M.SAIL, 1.7, 1.05, 0.5).sphere(p[0], 8.0, p[1], 0.32, 8, 6); L.push(p[0], 8.0, p[1], 1.1, 0.68, 0.32, 0.7, 4);
      }
    }
    // 观众：越靠栏杆越密
    m.frame(0, 0, 0, 0);
    const PAV = 0.1835, spots = [];
    for (let i = 0; i < 1500 && spots.length < 760; i++) {
      const th = rnd() < 0.55 ? 0.19 + (rnd() + rnd() - 1) * 0.10 : (rnd() * 2 - 1) * 0.36, d = 1.5 + Math.pow(rnd(), 1.5) * 15, p = at(th, d);
      if (Math.abs(th - PAV) * 905 < 7.5 && d > 6) continue;
      if (Math.abs(th - 0.199) * 905 < 1.6 && d > 7) continue;                  // 默认“湖畔远眺”机位前留出一条视线
      if (spots.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.62)) continue;
      spots.push(p); const kid = rnd() < 0.12, ph = rnd() < 0.24; person(m, p[0], 2.6, p[1], rnd() * 100, kid ? 0.66 : 1, ph);
      if (!kid && !ph && rnd() < 0.05) person(m, p[0], 2.6 + 1.02, p[1] + 0.12, rnd() * 100, 0.5);      // 骑在肩头的孩子
    }
    for (const [th, dd] of [[-0.30, 14], [-0.215, 12], [0.05, 13], [0.2235, 17.5], [0.262, 15], [0.31, 13]]) { const p = at(th, dd); willow(m, p[0], 2.6, p[1], 1.25 + rnd() * 0.3, rnd); }
    // 六角重檐亭
    { const p = at(PAV, 13.5); m.frame(p[0], 2.6, p[1], 0);
      m.mat(M.MATTE, 0.24, 0.24, 0.23).loft(6, 1, () => 1, t => ({ y: 0.9 * t, s: 5.4 }), { smooth: false });
      for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; m.mat(M.MATTE, 0.34, 0.05, 0.03).cyl(Math.cos(a) * 4, 0.9, Math.sin(a) * 4, 0.2, 0.2, 4.0, 8, false); lantern(m, L, Math.cos(a) * 5.3, 4.5, Math.sin(a) * 5.3, 1.1); }
      const hex = (y, r, h) => { const f = (a, t) => { const k = ((a / TAU * 6) % 1 + 1) % 1, c = Math.pow(Math.abs(k * 2 - 1), 4); return [r * lerp(1, 0.06, t) * (0.90 + 0.12 * c * (1 - t)), y + h * Math.pow(t, 1.7) + 0.95 * c * Math.pow(1 - t, 3)]; };
        for (let j = 0; j < 8; j++) for (let i = 0; i < 48; i++) { const g = (ii, jj) => { const a = (ii / 48) * TAU, q = f(a, jj / 8); return [Math.cos(a) * q[0], q[1], Math.sin(a) * q[0]]; };
          m.mat(M.TILE, 0.06, 0.12, 0.09); m.quad([g(i + 1, j), g(i, j), g(i, j + 1), g(i + 1, j + 1)], [[i + 1, j], [i, j], [i, j + 1], [i + 1, j + 1]]);
          if (j === 0) { m.mat(M.GLOW, 1.2, 0.58, 0.2); m.beam(g(i, 0), g(i + 1, 0), 0.09); } } };
      hex(4.7, 6.6, 1.9); m.mat(M.MATTE, 0.34, 0.05, 0.03).cyl(0, 6.0, 0, 2.4, 2.4, 1.6, 6, false); hex(7.3, 4.5, 3.0); m.mat(M.METAL, 0.6, 0.42, 0.12).sphere(0, 10.7, 0, 0.42, 10, 8); }
    // 堤后的行道树与四周滨水绿带
    for (let i = 0; i < 90; i++) { const p = at((rnd() * 2 - 1) * 0.5, 34 + rnd() * 70); tree(m, p[0], 2.6, p[1], 1.4 + rnd() * 1.1, rnd); }
    for (let i = 0; i < 230; i++) { const th = (rnd() * 2 - 1) * 1.5, p = polar(th, 10 + rnd() * 12); if (nearBridge(p[0], p[1])) continue; tree(m, p[0], 2.6, p[1], 1.5 + rnd() * 1.2, rnd); }
  }

  /** 荷花河灯 */
  function lotus(m, x, z, s, yaw, col) {
    m.frame(x, 0, z, yaw, s);
    for (let ring = 0; ring < 2; ring++) for (let k = 0; k < 8; k++) {
      const a = ((k + ring * 0.5) / 8) * TAU, r0 = 0.12, r1 = ring ? 0.34 : 0.55, y1 = ring ? 0.46 : 0.28, w = 0.17, c = Math.cos(a), q = Math.sin(a);
      m.mat(M.SAIL, ...col); const P = (r, y, o) => [c * r - q * o, y, q * r + c * o];
      m.quad([P(r0, 0.06, -0.05), P(r0, 0.06, 0.05), P((r0 + r1) / 2 + 0.06, y1 * 0.45, w), P((r0 + r1) / 2 + 0.06, y1 * 0.45, -w)], [[0, 0], [0, 0], [0, 1], [0, 1]]);
      m.quad([P((r0 + r1) / 2 + 0.06, y1 * 0.45, -w), P((r0 + r1) / 2 + 0.06, y1 * 0.45, w), P(r1, y1, 0.01), P(r1, y1, -0.01)], [[0, 1], [0, 1], [0, 2], [0, 2]]);
    }
    m.mat(M.GLOW, 3.0, 1.5, 0.45).cyl(0, 0.05, 0, 0.07, 0.02, 0.3, 5);
  }

  /* ==================== 组装 ==================== */
  FW.buildWorld = () => {
    const out = { parts: [], lamps: [], boats: [] };
    const S = new Mesh(), L = [], rnd = FW.mulberry32(229);
    terrain(S); city(S, L, rnd); bridge(S, L); promenade(S, L, FW.mulberry32(31)); barge(S, L, FW.mulberry32(5));
    // 岸线路灯
    for (let th = -2.5; th < 2.5; th += Math.abs(th) < 1.3 ? 0.018 : 0.035) { const p = polar(th, 3); const w = rnd() < 0.85; L.push(p[0], 9, p[1], w ? 0.95 : 0.55, w ? 0.6 : 0.75, w ? 0.28 : 1, 1.25, 4); }
    // 静态灯：展平为 9 元组（x y z r g b 尺寸 种类 相位）
    let i = 0; while (i < L.length) { const has = L[i + 7] === 5; out.lamps.push([L[i], L[i + 1], L[i + 2], L[i + 3], L[i + 4], L[i + 5], L[i + 6], L[i + 7], has ? L[i + 8] : (i * 0.37) % 1]); i += has ? 9 : 8; }
    out.parts.push({ id: 'static', mesh: S });

    const W = new Mesh(); wheel(W); out.parts.push({ id: 'wheel', mesh: W });

    const mk = fn => { const m = new Mesh(), l = []; fn(m, l); const g = []; for (let k = 0; k < l.length; k += 8) g.push(l.slice(k, k + 7)); return { mesh: m, lamps: g }; };
    const P = mk(painted), J = mk(junk), C = mk(cruiser);
    const put = (kind, x, z, yaw, s = 1, drift = 6, ph = 0) => out.boats.push({ kind, x, z, yaw, s, drift, ph });
    out.boatKinds = { P, J, C };
    put('P', -118, 268, 0.35, 1.25, 5, 0); put('J', 128, 236, 2.75, 1.45, 5, 2); put('P', 205, 60, -0.5, 1.2, 7, 4); put('C', -300, -60, 0.25, 1.2, 14, 1);
    put('C', 330, -330, 3.3, 1.3, 18, 3); put('J', -210, 420, 0.5, 1.3, 6, 5); put('J', -60, -420, 0.2, 1.4, 10, 1.5); put('P', 300, 520, 2.9, 1.2, 6, 2.6); put('C', -520, -430, 0.7, 1.3, 14, 5.1);

    // 河灯：两片独立漂移的灯群
    const cols = [[1.9, 0.62, 0.42], [1.8, 0.42, 0.62], [1.7, 0.95, 0.40]];
    for (let g = 0; g < 2; g++) {
      const m = new Mesh(), l = [];
      for (let k = 0; k < 130; k++) {
        const a = (rnd() * 2 - 1) * 0.95, r = g ? 640 + rnd() * 220 : 190 + Math.sqrt(rnd()) * 330, x = r * Math.sin(a), z = r * Math.cos(a), s = 1.5 + rnd() * 0.9;
        lotus(m, x, z, s, rnd() * 6, cols[(rnd() * 3) | 0]); l.push([x, 0.5 * s, z, 0.95, 0.42, 0.13, 0.62 * s]);
      }
      out.parts.push({ id: 'lotus' + g, mesh: m, lamps: l });
    }
    // 桥上车流：每辆车 [起始弧长, 车道, 速度, 方向]
    out.cars = Array.from({ length: 90 }, () => { const dir = rnd() < 0.5 ? 1 : -1; return [rnd() * (BR.L + 560), dir * (3 + ((rnd() * 2) | 0) * 4), 15 + rnd() * 7, dir]; });
    out.carPos = (c, t) => { const span = BR.L + 560, s = ((c[0] + c[3] * c[2] * t) % span + span) % span - 280; return bp(s, c[1], deckY(s) + 2.2); };
    // 探照灯：[x,y,z, 相位]
    out.beams = [[0.13, 230, 402], [0.205, 340, 334], [-0.52, 300, 170], [0.55, 280, 160], [-0.17, 75, 262], [0.92, 200, 90], [-0.36, 60, 40], [-0.98, 200, 90]].map((b, k) => { const [x, z] = polar(b[0], b[1]); return [x, b[2], z, k * 1.7]; });
    return out;
  };

  /** 用户在布局模式里摆放的炮位（独立小网格，随时重建） */
  FW.buildMortars = list => {
    const m = new Mesh();
    for (const p of list) {
      const off = Math.abs(p.x) > 124 || Math.abs(p.z) > 7;
      m.frame(p.x, 0, p.z, 0);
      if (off) { m.mat(M.MATTE, 0.16, 0.13, 0.09).box(0, 0.1, 0, 5, 0.7, 5); m.mat(M.MATTE, 0.05, 0.10, 0.2); for (const i of [-1, 1]) for (const j of [-1, 1]) m.cyl(i * 1.9, -0.6, j * 1.9, 0.5, 0.5, 1.2, 8); }
      const y = off ? 0.8 : 0.96, r = 0.10 + p.caliber * 0.032, h = 1.0 + p.caliber * 0.13, sx = Math.sin(p.tiltX || 0) * h, cy = Math.cos(p.tiltX || 0) * h;
      m.mat(M.MATTE, 0.22, 0.14, 0.07).box(0, y, 0, r * 5, 0.16, r * 5);
      m.mat(M.METAL, 0.42, 0.32, 0.14).loft(12, 1, () => r, t => ({ y: y + 0.1 + cy * t, s: 1, x: sx * t }), { cap: false });
      m.mat(M.MATTE, 0.01, 0.01, 0.01).cyl(sx * 0.95, y + 0.1 + cy * 0.95, 0, r * 0.88, r * 0.88, 0.02, 12);
      m.mat(M.MATTE, 0.24, 0.24, 0.25); m.beam([-r * 2.2, y, 0], [sx * 0.6, y + cy * 0.6, 0], 0.08); m.beam([r * 2.2, y, 0], [sx * 0.6, y + cy * 0.6, 0], 0.08);
    }
    return m;
  };
})();
