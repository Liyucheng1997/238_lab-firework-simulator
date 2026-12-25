/* ============ 程序化建模工具：把基本体拼成网格 ============
   顶点格式（12 个 float）：位置 xyz · 法线 xyz · uv（立面坐标，单位米） · 材质 (编号, 参数×3)
   材质编号与 shaders.js 中 world_fs 的分支一一对应。 */
'use strict';

(() => {
  FW.MAT = {
    MATTE: 0,     // 漫反射，参数 = 反照率 rgb
    GLOW: 1,      // 自发光，参数 = HDR 颜色
    GLASS: 2,     // 玻璃幕墙写字楼，参数 = 种子, 楼高, 亮灯率
    HOME: 3,      // 住宅楼，参数 = 种子, 楼高, 亮灯率
    LED: 4,       // 流动的 LED 灯带，参数 = 颜色
    LAND: 5,      // 地形
    LEAF: 6,      // 树叶，参数 = 反照率
    CABIN: 7,     // 船舱 / 亭阁的暖光窗
    TILE: 8,      // 瓦面屋顶，参数 = 反照率
    SAIL: 9,      // 透光的帆布、灯笼纸，参数 = 颜色
    WHEEL: 10,    // 摩天轮灯光，uv = (角度, 半径)
    METAL: 11,    // 金属（带高光），参数 = 反照率
  };

  class Mesh {
    constructor() { this.a = new Float32Array(1 << 18); this.n = 0; this.m = [0, 0.1, 0.1, 0.1]; this.frame(0, 0, 0, 0); }
    /** 设定局部坐标系：之后的坐标先绕 y 轴转 yaw、再平移 */
    frame(x, y, z, yaw = 0, s = 1) { this.ox = x; this.oy = y; this.oz = z; this.c = Math.cos(yaw) * s; this.s = Math.sin(yaw) * s; this.k = s; return this; }
    mat(id, a = 0, b = 0, c = 0) { this.m = [id, a, b, c]; return this; }
    v(x, y, z, nx, ny, nz, u = 0, v = 0) {
      const o = this.n * 12;
      if (o + 12 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
      const a = this.a, c = this.c, s = this.s, m = this.m, ik = 1 / this.k;
      a[o] = this.ox + x * c + z * s; a[o + 1] = this.oy + y * this.k; a[o + 2] = this.oz - x * s + z * c;
      a[o + 3] = (nx * c + nz * s) * ik; a[o + 4] = ny; a[o + 5] = (-nx * s + nz * c) * ik;
      a[o + 6] = u; a[o + 7] = v; a[o + 8] = m[0]; a[o + 9] = m[1]; a[o + 10] = m[2]; a[o + 11] = m[3];
      this.n++;
    }
    /** 四边形（平面法线），p 为四个 [x,y,z]，t 为四个 [u,v] */
    quad(p, t) {
      const [a, b, c, d] = p;
      let ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], wx = d[0] - b[0], wy = d[1] - b[1], wz = d[2] - b[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l;
      for (const i of [0, 1, 2, 0, 2, 3]) { const q = p[i], w = t ? t[i] : [0, 0]; this.v(q[0], q[1], q[2], nx, ny, nz, w[0], w[1]); }
    }
    /** 长方体：(x,z) 为底面中心，y 为底面高度；v0 为立面 v 坐标的起点 */
    box(x, y, z, w, h, d, v0 = 0) {
      const a = w / 2, b = d / 2, X0 = x - a, X1 = x + a, Z0 = z - b, Z1 = z + b, Y1 = y + h, vt = v0 + h;
      this.quad([[X0, y, Z1], [X1, y, Z1], [X1, Y1, Z1], [X0, Y1, Z1]], [[0, v0], [w, v0], [w, vt], [0, vt]]);
      this.quad([[X1, y, Z0], [X0, y, Z0], [X0, Y1, Z0], [X1, Y1, Z0]], [[w + d, v0], [w * 2 + d, v0], [w * 2 + d, vt], [w + d, vt]]);
      this.quad([[X1, y, Z1], [X1, y, Z0], [X1, Y1, Z0], [X1, Y1, Z1]], [[w, v0], [w + d, v0], [w + d, vt], [w, vt]]);
      this.quad([[X0, y, Z0], [X0, y, Z1], [X0, Y1, Z1], [X0, Y1, Z0]], [[-d, v0], [0, v0], [0, vt], [-d, vt]]);
      this.quad([[X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], [X0, Y1, Z0]]);
      return this;
    }
    /** 放样体：沿高度把 n 边截面逐层连接。prof(ang,t) → 截面半径；lev(t) → { y, s(缩放), r(扭转), x, z } */
    loft(n, L, prof, lev, o = {}) {
      const rows = [];
      for (let j = 0; j <= L; j++) {
        const t = j / L, g = lev(t), row = [];
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2 + (o.ph || 0), r = prof(a, t) * g.s, b = a + (g.r || 0);
          row.push([(g.x || 0) + Math.cos(b) * r, g.y, (g.z || 0) + Math.sin(b) * r]);
        }
        rows.push(row);
      }
      const per = o.per || 2 * Math.PI * prof(0, 0) * lev(0).s;
      const nrm = (j, i) => {       // 平滑法线：相邻点差分
        const R = rows[j], a = R[(i + n - 1) % n], b = R[(i + 1) % n], c = rows[Math.max(0, j - 1)][i % n], d = rows[Math.min(L, j + 1)][i % n];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - c[0], wy = d[1] - c[1], wz = d[2] - c[2];
        const x = wy * uz - wz * uy, y = wz * ux - wx * uz, z = wx * uy - wy * ux, l = 1 / (Math.hypot(x, y, z) || 1);
        return [x * l, y * l, z * l];
      };
      const smooth = o.smooth !== false;
      for (let j = 0; j < L; j++) for (let i = 0; i < n; i++) {
        const P = [rows[j][i + 1], rows[j][i], rows[j + 1][i], rows[j + 1][i + 1]];
        const u0 = (i / n) * per, u1 = ((i + 1) / n) * per, va = P[0][1] + (o.v0 || 0), vb = P[2][1] + (o.v0 || 0);
        if (smooth) {
          const N = [nrm(j, i + 1), nrm(j, i), nrm(j + 1, i), nrm(j + 1, i + 1)], T = [[u1, va], [u0, va], [u0, vb], [u1, vb]];
          for (const q of [0, 1, 2, 0, 2, 3]) this.v(...P[q], ...N[q], ...T[q]);
        } else this.quad(P, [[u1, va], [u0, va], [u0, vb], [u1, vb]]);
      }
      if (o.cap !== false) {
        const R = rows[L], g = lev(1);
        for (let i = 0; i < n; i++) { this.v(g.x || 0, g.y, g.z || 0, 0, 1, 0); this.v(...R[i + 1], 0, 1, 0); this.v(...R[i], 0, 1, 0); }
      }
      return this;
    }
    /** 圆柱 / 圆台 */
    cyl(x, y, z, r0, r1, h, n = 10, cap = true) {
      return this.loft(n, 1, () => 1, t => ({ y: y + h * t, s: r0 + (r1 - r0) * t, x, z }), { cap, per: 2 * Math.PI * r0 });
    }
    sphere(x, y, z, r, n = 16, m = 10, sy = 1) {
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
        const P = (jj, ii) => { const a = (ii / n) * Math.PI * 2, b = (jj / m - 0.5) * Math.PI, c = Math.cos(b); return [Math.cos(a) * c, Math.sin(b), Math.sin(a) * c, (ii / n) * 6.2832 * r, (jj / m) * Math.PI * r]; };
        const q = [P(j, i + 1), P(j, i), P(j + 1, i), P(j + 1, i + 1)];
        for (const k of [0, 1, 2, 0, 2, 3]) { const w = q[k]; this.v(x + w[0] * r, y + w[1] * r * sy, z + w[2] * r, w[0], w[1], w[2], w[3], w[4]); }
      }
      return this;
    }
    /** 两点之间的方梁；uv.x 为沿梁的距离 */
    beam(a, b, w, h = w, u0 = 0) {
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L;
      let sx, sy, sz;
      if (Math.abs(ty) > 0.98) { sx = 1; sy = 0; sz = 0; } else { const l = 1 / Math.hypot(tx, tz); sx = -tz * l; sy = 0; sz = tx * l; }
      const ux = sy * tz - sz * ty, uy = sz * tx - sx * tz, uz = sx * ty - sy * tx;
      const q = (p, i, j) => [p[0] + (sx * i * w + ux * j * h) / 2, p[1] + (sy * i * w + uy * j * h) / 2, p[2] + (sz * i * w + uz * j * h) / 2];
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let i = 0; i < 4; i++) {
        const A = c[i], B = c[(i + 1) % 4];
        this.quad([q(a, ...A), q(a, ...B), q(b, ...B), q(b, ...A)], [[u0, 0], [u0, w], [u0 + L, w], [u0 + L, 0]]);
      }
      return this;
    }
    data() { return this.a.subarray(0, this.n * 12); }
  }
  FW.Mesh = Mesh;

  /* ---------- 一维 / 二维值噪声（建模用，确定性） ---------- */
  const h2 = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const vn = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
    return (h2(i, j) * (1 - f) + h2(i + 1, j) * f) * (1 - g) + (h2(i, j + 1) * (1 - f) + h2(i + 1, j + 1) * f) * g;
  };
  FW.noise2 = vn;
  FW.fbm2 = (x, y, o = 5) => { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * vn(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; a *= 0.5; } return s; };
})();
