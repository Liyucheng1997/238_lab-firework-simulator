/* ============ 压轴节目：金龙出水 ============
   原型是“无人机编队携带冷焰火”：约三千个光点按龙的骨架排成鳞片、背鳍、鬃毛、龙角、龙须、四爪与尾焰，
   边飞边洒落火星。骨架的运动方式与贪吃蛇相同——龙头的飞行轨迹被按弧长记录下来，
   身体的每一节都沿着龙头走过的路前进，再叠加一道由颈向尾传递的横波，于是自然地盘旋、翻腾。 */
'use strict';

(() => {
  const C = FW.CHEM, TAU = Math.PI * 2, DS = 1.5;     // DS：轨迹采样弧长间隔 m
  const LEN = 232, DUR = 23, K = 1.5;       // K：整体放大倍数，实际身长约 350 m
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const radius = l => 7.6 * Math.min(1, 0.70 + l / 70) * Math.pow(Math.max(0, 1 - l / LEN), 0.62);

  /* ---------- 造型：点的局部坐标。body 点 = [沿身长 l, 侧向, 上方, 类别]；head 点 = [前, 侧, 上, ...] ---------- */
  function model(accent) {
    const rnd = FW.mulberry32(88), P = [];     // {l, s, u, f, c, k, z, w}  k: 0 身体 1 头 2 须鬃（柔性） 3 腿
    const gold = [1.30, 0.52, 0.07], pale = [1.15, 0.78, 0.30], white = [1.1, 1.0, 0.9];
    const add = (k, l, s, u, f, c, i, z = 0.85, w = 0) => P.push({ k, l, s, u, f, r: c[0] * i, g: c[1] * i, b: c[2] * i, z, w });
    // 鳞片：错行排列
    let row = 0;
    for (let l = 9; l < LEN; l += 2.15, row++) {
      const r = radius(l), n = Math.max(5, Math.round(r * 2.3));
      for (let i = 0; i < n; i++) {
        const a = ((i + (row & 1) * 0.5) / n) * TAU, up = Math.sin(a), belly = up < -0.55;
        const c = belly ? pale : mixc(gold, accent, Math.max(0, up - 0.25) * 0.75);
        add(0, l, Math.cos(a) * r * 0.86, up * r, 0, c, (belly ? 1.5 : 1.9) * (0.75 + 0.5 * rnd()), 0.75);
      }
      if (row % 2 === 0) for (let j = 0; j < 4; j++) add(0, l + j * 0.9, 0, r + 0.6 + j * r * 0.17, 0, mixc(accent, gold, j / 6), 2.6 - j * 0.3, 0.8);     // 背鳍
    }
    // 尾焰
    for (let q = 0; q < 7; q++) for (let i = 0; i < 20; i++) add(2, LEN - 6 + i * 1.7, (q - 3) * 0.10 * i, Math.sin(q * 1.9) * 0.18 * i, 0, mixc(accent, gold, i / 22), 2.6 * (1 - i / 26), 0.95, 1.6);
    // 四条腿：大腿 → 小腿 → 五趾
    for (const [l0, ph] of [[58, 0], [148, 2]]) for (const sd of [-1, 1]) {
      const r = radius(l0), hip = [0, sd * r * 0.8, -r * 0.35], knee = [6, sd * (r + 6), -r - 1.5], foot = [-3.5, sd * (r + 8.5), -r - 9];
      const seg = (a, b, n, z) => { for (let i = 0; i < n; i++) { const t = i / n; for (let j = 0; j < 2; j++) add(3, l0 - (a[0] + (b[0] - a[0]) * t) + (rnd() - 0.5) * 1.5, a[1] + (b[1] - a[1]) * t + (rnd() - 0.5) * 1.2, a[2] + (b[2] - a[2]) * t + (rnd() - 0.5) * 1.2, 0, gold, 2.1, z, ph + (sd > 0 ? 1.5 : 0)); } };
      seg(hip, knee, 12, 0.9); seg(knee, foot, 12, 0.85);
      for (let c = 0; c < 5; c++) { const a = (c - 2) * 0.55; for (let i = 0; i < 6; i++) { const t = (i + 1) / 6; add(3, l0 - foot[0] - Math.cos(a) * 5 * t, foot[1] + Math.sin(a) * 4.6 * t, foot[2] - 2.6 * t * t, 0, mixc(gold, white, t), 2.4, 0.8, ph + (sd > 0 ? 1.5 : 0)); } }
    }
    // ---- 龙头（局部坐标：前 f，侧 s，上 u，单位米，整体约 26 m 长）
    const H = (f, s, u, c, i, z = 0.85) => add(1, 0, s, u, f, c, i, z);
    const curve = (n, fn, c, i, z, both = true) => { for (let q = 0; q < n; q++) { const t = q / (n - 1), p = fn(t); H(p[0], p[1], p[2], Array.isArray(c[0]) ? mixc(c[0], c[1], t) : c, i, z); if (both) H(p[0], -p[1], p[2], Array.isArray(c[0]) ? mixc(c[0], c[1], t) : c, i, z); } };
    for (let j = 0; j < 9; j++) for (let i = 0; i < 16; i++) {      // 颅骨
      const v = (j + 0.5) / 9, a = ((i + (j & 1) * 0.5) / 16) * TAU, r = Math.sin(v * Math.PI * 0.86 + 0.32) * 6.2;
      H(-7 + v * 12.5, Math.cos(a) * r * 0.86, 1.2 + Math.sin(a) * r * 0.82, gold, 1.9 * (0.8 + 0.4 * rnd()));
    }
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) {       // 上吻：扁长，鼻端上翘
      const v = j / 8, a = (i / 8) * Math.PI, w = 4.3 - 1.5 * v + 0.9 * Math.pow(v, 6);
      H(5 + v * 11.5, Math.cos(a) * w, 0.2 + Math.sin(a) * (3.2 - 1.3 * v + 1.3 * Math.pow(v, 5)), mixc(gold, pale, v * 0.5), 2.0);
    }
    curve(26, t => [4 + t * 12.8, 4.5 - 1.6 * t * t - Math.pow(t, 9) * 2.6, 0.0 + 0.6 * Math.sin(t * 9)], accent, 2.8, 0.8);       // 上唇
    curve(9, t => [6 + t * 9.6, 3.7 - 1.2 * t, -1.0], white, 3.0, 0.65); curve(9, t => [6 + t * 9.6, 3.7 - 1.2 * t, -1.9 + 0.5 * (t > 0.9)], white, 2.4, 0.5);    // 齿
    for (let j = 0; j < 26; j++) { const t = j / 25; for (const s of [-1, 1]) { add(1, -1, s * (3.9 - 1.3 * t * t - Math.pow(t, 8) * 2.2), 0, 3 + t * 11.2, mixc(accent, gold, 0.4), 2.6, 0.8); add(1, -1, s * (3.0 - 1.0 * t), -1.4, 3 + t * 10, gold, 1.9, 0.8); if (j % 3 === 1) add(1, -1, s * (3.5 - 1.1 * t), 1.0, 4 + t * 10, white, 2.6, 0.6); } }     // 下颌（l = -1 标记，随张嘴转动）
    for (const s of [-1, 1]) {
      for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; H(5.4 + Math.cos(a) * 1.7, s * 3.9, 4.0 + Math.sin(a) * 1.35, accent, 3.0, 0.7); }
      for (let i = 0; i < 7; i++) H(5.6 + (rnd() - 0.5) * 0.9, s * 4.3, 4.0 + (rnd() - 0.5) * 0.9, [0.5, 1.05, 1.25], 7.5, 1.25);                           // 眼
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; H(16 + Math.cos(a) * 1.0, s * 1.9, 2.6 + Math.sin(a) * 1.0, accent, 2.8, 0.7); }                  // 鼻孔
    }
    curve(14, t => [2 + t * 7.5, 2.4 + 2.6 * Math.sin(t * 2.2), 5.5 + 2.0 * Math.sin(t * Math.PI)], [accent, pale], 3.0, 0.9);                                  // 眉
    const horn = t => [-1.5 - t * 17, 2.4 + 5.4 * Math.pow(t, 0.8), 5.6 + 11 * Math.pow(t, 0.72) - 1.5 * t * t];                                               // 鹿角：主干 + 三个叉
    curve(34, horn, [pale, white], 3.0, 0.95);
    for (const [b, df, ds, du] of [[0.30, 3.5, 2.2, 5.0], [0.55, 3.2, 2.6, 5.2], [0.78, 1.6, 2.4, 4.4]]) { const o = horn(b); curve(10, t => [o[0] + df * t, o[1] + ds * t, o[2] + du * t], [pale, white], 2.8, 0.85); }
    for (let i = 0; i < 10; i++) for (const s of [-1, 1]) { const a = i / 9; H(-3 - a * 5, s * (5.4 + a * 3.4), 3.0 + Math.sin(a * 3) * 2.0, accent, 2.6); H(-3 - a * 5, s * (5.4 + a * 3.0), 1.2 + a, gold, 2.0); }     // 耳
    // 鬃毛 / 胡须 / 龙须：柔性，w 为摆动幅度（l<0 表示从头部出发，u,s 为根部位置）
    const strand = (f0, s0, u0, df, ds, du, n, c0, c1, i, w, z = 0.8) => { for (let q = 0; q < n; q++) { const t = q / (n - 1); add(2, -10, s0 + ds * t, u0 + du * t, f0 + df * t, mixc(c0, c1, t), i * (1 - 0.55 * t), z, w * t); } };
    for (let i = 0; i < 22; i++) { const a = -0.5 + (i / 21) * (Math.PI + 1), cs = Math.cos(a), sn = Math.sin(a); strand(-5, cs * 5.6, 1.2 + sn * 5.4, -15 - rnd() * 9, cs * (5 + rnd() * 4), sn * 5 + 1, 16, accent, gold, 3.0, 2.2); }
    for (let i = 0; i < 7; i++) strand(7 - i * 1.4, (i - 3) * 0.9, -4.2, -7 - rnd() * 4, (i - 3) * 0.9, -7 - rnd() * 3, 11, accent, gold, 2.8, 1.8);
    for (const s of [-1, 1]) strand(15.5, s * 2.6, 1.6, -24, s * 17, 7, 46, pale, accent, 3.4, 5.5, 0.85);
    return P;
  }

  function fire(S, o) {
    const pal = o.pal, accent = pal.id === 'gold' || pal.id === 'redgold' || pal.id === 'sunset' ? [1.5, 0.10, 0.04] : pal.a[0].map(x => x * 1.05);
    const pts = model(accent), N = pts.length;
    const pos = new Float32Array(N * 3), vis = new Uint8Array(N);
    // 飞行平面朝向观众：U 为画面右方，V 为朝向观众
    const h0 = Math.hypot(S.viewer[0], S.viewer[2]) || 1, V = [S.viewer[0] / h0, S.viewer[2] / h0], U = [V[1], -V[0]];
    const dir = Math.random() < 0.5 ? 1 : -1;
    const liss = t => { const x = dir * 178 * Math.sin(0.46 * t), y = 182 + 62 * Math.sin(0.92 * t + 0.4), d = 45 + 58 * Math.sin(0.92 * t + 0.8); return [U[0] * x + V[0] * d, y, U[1] * x + V[1] * d]; };
    const headAt = t => { const w = FW.clamp(t / 4.2, 0, 1), k = w * w * (3 - 2 * w), L = liss(Math.max(0, t - 1.0)), a = t * 2.2, r = 15 * Math.sin(Math.min(1, t / 3) * Math.PI); return [(o.x + Math.cos(a) * r) * (1 - k) + L[0] * k, (1 + 26 * t) * (1 - k) + L[1] * k, (o.z + Math.sin(a) * r) * (1 - k) + L[2] * k]; };
    const path = [];        // 轨迹样本 [x,y,z, tx,ty,tz, ux,uy,uz]，新样本在末尾
    let last = headAt(0), carry = 0, up = [V[0], 0, V[1]];
    const pushTo = p => {
      let dx = p[0] - last[0], dy = p[1] - last[1], dz = p[2] - last[2]; const d = Math.hypot(dx, dy, dz);
      if (d < 1e-4) return; dx /= d; dy /= d; dz /= d;
      let s = DS - carry;
      while (s <= d) {
        // 上方向平行移动，并缓慢回正到世界竖直方向，避免翻滚
        let ux = up[0], uy = up[1] + 0.06, uz = up[2]; const q = ux * dx + uy * dy + uz * dz; ux -= q * dx; uy -= q * dy; uz -= q * dz;
        const l = 1 / (Math.hypot(ux, uy, uz) || 1); up = [ux * l, uy * l, uz * l];
        path.push([last[0] + dx * s, last[1] + dy * s, last[2] + dz * s, dx, dy, dz, up[0], up[1], up[2]]);
        s += DS;
      }
      carry = d - (s - DS); last = p;
    };
    for (let i = 1; i <= 12; i++) pushTo(headAt(i * 0.02));
    const lights = [0, 1, 2, 3].map(i => { const L = { x: 0, y: -50, z: 0, r: i ? 1.15 : 1.0, g: i ? 0.55 : 0.62, b: i ? 0.18 : 0.34, I0: 0, age: 0, life: 1e9, flash: 0, R: i ? 34 : 22, I: 0 }; S.lights.push(L); return L; });
    const killLights = () => lights.forEach(L => (L.life = 0));
    const frame = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const at = l => {        // 身长 l 处的骨架坐标系（含游动横波）
      const f = path.length - 1 - l / DS; if (f < 0) return null;
      const i = Math.min(path.length - 2, f | 0), a = path[Math.max(0, i)], b = path[Math.max(0, i) + 1] || a, w = FW.clamp(f - i, 0, 1);
      for (let k = 0; k < 9; k++) frame[k] = a[k] + (b[k] - a[k]) * w;
      return frame;
    };
    const pearl = [0, 0, 0]; let acc = 0, tNow = 0;

    const e = {
      age: 0, life: DUR + 1,
      update(S, e, dt) {
        const t = tNow = e.age;
        if (!lights[0].life) return false;
        pushTo(headAt(t));
        if (path.length > (LEN * K + 90) / DS + 400) path.splice(0, 300);
        const wave = (l, q) => Math.sin(l * 0.062 - t * 4.2 + q) * Math.min(1, l / 40) * 4.6;
        const breath = (t > 8.6 && t < 10.6) || (t > 16 && t < 18), jaw = 0.22 + 0.10 * Math.sin(t * 2.3) + (breath ? 0.32 : 0);
        for (let i = 0; i < N; i++) {
          const p = pts[i]; let l = p.l, f = p.f, s = p.s, u = p.u;
          if (p.k === 1) { if (l === -1) { const a = -jaw; const ff = f - 1; u = -2.6 + u; f = 1 + ff * Math.cos(a) + u * 0.0; u = u + ff * Math.sin(a); } l = 0; }
          else if (p.k === 2) { const root = l < 0 ? -f : l; if (l < 0) l = 0; const q = root * 0.16 - t * 5.0; s += Math.sin(q + p.s * 0.6) * p.w; u += Math.cos(q * 0.9 + p.s) * p.w * 0.8; }
          else if (p.k === 3) { l += Math.sin(t * 2.6 + p.w) * 2.4 * Math.min(1, -u / 12 + 0.3); u += Math.cos(t * 2.6 + p.w) * 1.2; }
          const F = at((l + 18) * K);
          if (!F || F[1] < 0.5) { vis[i] = 0; continue; }
          f *= K; const sx = F[4] * F[8] - F[5] * F[7], sy = F[5] * F[6] - F[3] * F[8], sz = F[3] * F[7] - F[4] * F[6];
          if (p.k !== 1) { s += wave(l, 0) * (p.l < 0 ? 0 : 1); u += p.l < 0 ? 0 : wave(l, 1.7) * 0.55; }
          s *= K; u *= K;
          const o3 = i * 3;
          pos[o3] = F[0] + F[3] * f + sx * s + F[6] * u; pos[o3 + 1] = F[1] + F[4] * f + sy * s + F[7] * u; pos[o3 + 2] = F[2] + F[5] * f + sz * s + F[8] * u;
          vis[i] = pos[o3 + 1] > 0.3 ? 1 : 0;
        }
        const pp = headAt(t + 0.55); pearl[0] = pp[0]; pearl[1] = pp[1] + 5; pearl[2] = pp[2];
        lights.forEach((L, i) => { const F = i ? at(30 + i * 90) : null; if (i === 0) { L.x = pearl[0]; L.y = pearl[1]; L.z = pearl[2]; } else if (F) { L.x = F[0]; L.y = F[1]; L.z = F[2]; } L.I0 = (i ? 0.36 : 0.30) * Math.min(1, t / 1.5); if (i && !F) L.I0 = 0; });
        // 洒落的火星
        let m = 11000 * S.emitQ * dt + acc; acc = m - (m | 0); m |= 0;
        const comp = S.emitComp;
        for (; m > 0; m--) {
          const i = (Math.random() * N) | 0; if (!vis[i]) continue;
          const o3 = i * 3, g = Math.random();
          S.ring.emit(pos[o3], pos[o3 + 1], pos[o3 + 2], S.time - Math.random() * dt, FW.rand(-2.5, 2.5), FW.rand(-2, 2), FW.rand(-2.5, 2.5), 0.35 + g * g * 1.9, (2.0 + 4.5 * Math.random()) * comp, 2.35, 1.1, 0.27, 2.2, 5.5, 0, Math.random());
        }
        for (let q = Math.round(420 * S.emitQ * dt); q > 0; q--) { const d = FW.randDir(); S.ring.emit(pearl[0] + d[0] * 2, pearl[1] + d[1] * 2, pearl[2] + d[2] * 2, S.time, d[0] * 9, d[1] * 9, d[2] * 9, 0.3 + Math.random() * 0.6, 7 * comp, 2.5, 1.2, 0.3, 3, 3, 0, Math.random()); }
        if (breath) {          // 吐火
          const F = at(18 * K); if (F) for (let q = Math.round(5200 * S.emitQ * dt); q > 0; q--) {
            const v = 75 + Math.random() * 60, a = 0.17, x = F[3] + FW.randn() * a, y = F[4] - 0.10 + FW.randn() * a, z = F[5] + FW.randn() * a;
            S.ring.emit(F[0] + F[3] * 13 * K, F[1] + F[4] * 13 * K - 2, F[2] + F[5] * 13 * K, S.time - Math.random() * dt, x * v, y * v, z * v, 0.4 + Math.random() * 0.9, 9 * comp, 2.7, 1.05, 0.42, 2.0, 1.0, 0, Math.random());
          }
        }
        if (Math.random() < dt * 5) { const F = at(Math.random() * LEN * K); if (F) S.addSmoke(F[0], F[1], F[2], 0, 0.6, 0, 9, 5, 0.05, 9); }
        if (t < 1.4 && Math.random() < dt * 60) S.sparkPuff(o.x, 1.5, o.z, 60, 34, { up: 46, life: 0.9, inten: 7 });
        if (t >= DUR) { finish(S); return false; }
      },
      fill(out, k, time) {
        const fade = Math.min(1, tNow / 0.6), tw = Math.floor(time * 30);
        for (let i = 0; i < N; i++) {
          if (!vis[i]) continue;
          if (k + 16 > out.length) break;
          const p = pts[i], o3 = i * 3; let h = Math.sin(i * 12.9 + tw * 78.2) * 43758.5; h -= Math.floor(h);
          const shine = 1 + 0.9 * Math.pow(0.5 + 0.5 * Math.sin(p.l * 0.07 + tNow * 5.0), 8), b = fade * (0.72 + 0.5 * h) * shine * (p.k === 1 || p.l < 0 ? 0.50 : 0.78);     // 一道亮光从尾向头流过
          out[k] = pos[o3]; out[k + 1] = pos[o3 + 1]; out[k + 2] = pos[o3 + 2]; out[k + 3] = time;
          out[k + 4] = out[k + 5] = out[k + 6] = 0; out[k + 7] = 1e9;
          out[k + 8] = p.r * b; out[k + 9] = p.g * b; out[k + 10] = p.b * b; out[k + 11] = p.z * 1.12; out[k + 12] = out[k + 13] = 0; out[k + 14] = 4; out[k + 15] = 0.5; k += 16;
        }
        if (pearl[1] > 3) for (let i = 0; i < 46; i++) {      // 火珠
          if (k + 16 > out.length) break;
          const d = FW.fibDir(i, 46, [0, 0, 0]), r = 3.4 + 0.5 * Math.sin(time * 9 + i);
          out[k] = pearl[0] + d[0] * r; out[k + 1] = pearl[1] + d[1] * r; out[k + 2] = pearl[2] + d[2] * r; out[k + 3] = time;
          out[k + 4] = out[k + 5] = out[k + 6] = 0; out[k + 7] = 1e9; out[k + 8] = 3.2; out[k + 9] = 1.25; out[k + 10] = 0.3; out[k + 11] = 1.3; out[k + 12] = out[k + 13] = 0; out[k + 14] = 4; out[k + 15] = 0.5; k += 16;
        }
        return k;
      },
    };
    /** 谢幕：龙身化作漫天金雨，火珠炸成一朵大花 */
    function finish(S) {
      killLights();
      const spec = FW.starSpec({ inten: 2.6, size: 0.7, tail: FW.TAIL.kamuro, fadeOut: 0.4, shrink: 0.8 }), spec2 = FW.starSpec({ inten: 4.5, size: 0.8, fadeOut: 0.4 });
      spec.tailMul = 0.55; const step = 3;
      for (let i = 0; i < N; i += step) {
        if (!vis[i]) continue;
        const p = pts[i], o3 = i * 3, d = FW.randDir(), v = 14 + Math.random() * 34, gold = i % 2 === 0;
        S.addStar(pos[o3], pos[o3 + 1], pos[o3 + 2], d[0] * v, d[1] * v + 7, d[2] * v, gold ? 2.6 + Math.random() * 2 : 1.4 + Math.random(), 0.035, gold ? C.gold : [p.r / 2, p.g / 2, p.b / 2], null, gold ? spec : spec2, Math.random() * 0.25);
      }
      for (const l of [30, 130, 230, 340]) { const F = at(l); if (F) { S.flash(F[0], F[1], F[2], 26, 7); S.addLight(F[0], F[1], F[2], 1.15, 0.6, 0.25, 0.9, 3.4, 2.4, 70); } }
      const cal = 10, B = { x: pearl[0], y: pearl[1], z: pearl[2], vx: 0, vy: 0, vz: 0, k: 0, age: DUR, fuse: 0, v0: 0, type: FW.TYPE_MAP.kamuro, pal: FW.PALETTE_MAP.gold, cal };
      S.burst(B);
    }
    S.emitters.push(e);
    S.liftFx(o.x, o.y, o.z, 12);
    S.onEvent('dragon', { x: o.x, y: 60, z: o.z });
  }

  const type = {
    id: 'dragon', icon: '🐉', name: '金龙', ground: true, special: true,
    desc: '压轴节目：一条三百多米长的火龙从水面盘旋而起，追逐火珠、口吐烈焰，最后化作漫天金雨。约 23 秒。',
    principle: '金龙出水：这类节目由上千架携带冷焰火的无人机编队完成。每架无人机对应龙身上的一片鳞或一缕须，按统一时钟飞向各自的位置；冷焰火的燃点低、火星细，落到水面前就已熄灭。身体各节沿着龙头飞过的轨迹依次跟进，再叠加一道横波，看上去就是游动的龙。',
    fire,
  };
  FW.TYPES.push(type); FW.TYPE_MAP.dragon = type;
})();
