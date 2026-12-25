/* ============ WebGL2 渲染器：镜像反射 → MSAA 实体场景 → 水面 → 硝烟 / 粒子 → 辉光 → 色调映射 ============ */
'use strict';

(() => {
  const SH = FW.SHADERS;

  class Renderer {
    constructor(canvas) {
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('WebGL2 不可用');
      this.gl = gl; this.canvas = canvas;
      this.hdr = !!gl.getExtension('EXT_color_buffer_float');     // 半浮点渲染目标；缺失时退回 8 位
      this.P = {
        sky: this.program(SH.tri_vs, SH.sky_fs),
        noise: this.program(SH.tri_vs, SH.noise_fs),
        world: this.program(SH.world_vs, SH.world_fs),
        beam: this.program(SH.beam_vs, SH.beam_fs),
        water: this.program(SH.water_vs, SH.water_fs),
        smoke: this.program(SH.smoke_vs, SH.smoke_fs),
        part: this.program(SH.part_vs, SH.part_fs),
        down: this.program(SH.tri_vs, SH.down_fs),
        up: this.program(SH.tri_vs, SH.up_fs),
        comp: this.program(SH.tri_vs, SH.comp_fs),
      };
      this.vaoEmpty = gl.createVertexArray();
      this.w = 0; this.h = 0;
      this.dprCap = 1.5; this.samples = 4;
      this.opt = { bloom: 1, exposure: 1, reflection: true, smoke: true, led: true };
      this.maxSamples = this.hdr ? Math.max(0, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [0])) : gl.getParameter(gl.MAX_SAMPLES);
      this.initNoise();
      this.world = FW.buildWorld();
      this.initParticles();
      this.initWorld();
      this.initSmoke();
    }

    /* ---------- 基础设施 ---------- */
    program(vsSrc, fsSrc) {
      const gl = this.gl;
      const mk = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          const log = gl.getShaderInfoLog(s);
          console.error(log, '\n', src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
          throw new Error('着色器编译失败: ' + log);
        }
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, mk(gl.VERTEX_SHADER, vsSrc)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('着色器链接失败: ' + gl.getProgramInfoLog(p));
      const u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const info = gl.getActiveUniform(p, i);
        u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
      }
      return { p, u };
    }

    target(w, h, depth, mips) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      let rb = null;
      if (depth) {
        rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) console.warn('帧缓冲不完整', w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, tex, rb, w, h };
    }
    /** 多重采样渲染目标（只用于实体模型，之后解析到普通纹理） */
    targetMS(w, h, samples) {
      const gl = this.gl, fbo = gl.createFramebuffer(), crb = gl.createRenderbuffer(), rb = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.bindRenderbuffer(gl.RENDERBUFFER, crb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, this.hdr ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, crb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const t = { fbo, tex: null, crb, rb, w, h };
      if (!ok) { this.freeTarget(t); return null; }
      return t;
    }
    freeTarget(t) {
      if (!t) return;
      const gl = this.gl;
      gl.deleteFramebuffer(t.fbo); if (t.tex) gl.deleteTexture(t.tex); if (t.crb) gl.deleteRenderbuffer(t.crb);
      if (t.rb) gl.deleteRenderbuffer(t.rb);
    }

    resize(cssW, cssH) {
      const pr = Math.min(window.devicePixelRatio || 1, this.dprCap);
      const w = Math.max(16, Math.round(cssW * pr)), h = Math.max(16, Math.round(cssH * pr));
      const smp = Math.min(this.samples, this.maxSamples);
      if (w === this.w && h === this.h && smp === this.curSamples) return;
      this.w = w; this.h = h; this.curSamples = smp;
      this.canvas.width = w; this.canvas.height = h;
      this.freeTarget(this.scene); this.freeTarget(this.refl); this.freeTarget(this.ms);
      this.ms = smp > 1 ? this.targetMS(w, h, smp) : null;
      (this.mips || []).forEach(m => this.freeTarget(m));
      this.scene = this.target(w, h, true);
      this.refl = this.target(Math.max(8, w >> 1), Math.max(8, h >> 1), true, true);
      this.mips = [];
      let mw = w >> 1, mh = h >> 1;
      for (let i = 0; i < 6 && mw >= 4 && mh >= 4; i++) { this.mips.push(this.target(mw, mh, false)); mw >>= 1; mh >>= 1; }
    }

    /* ---------- 粒子缓冲 ---------- */
    initParticles() {
      const gl = this.gl;
      const mkVAO = buf => {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        for (let a = 0; a < 4; a++) {
          gl.enableVertexAttribArray(a);
          gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 64, a * 16);
          gl.vertexAttribDivisor(a, 1);
        }
        gl.bindVertexArray(null);
        return vao;
      };
      this.sparkBuf = gl.createBuffer(); this.sparkVAO = mkVAO(this.sparkBuf);
      this.ringRef = null;

      // 静态灯光（路灯、航标、桥索灯……）：作为常亮粒子放进独立缓冲，随水面倒影一起渲染
      const LP = this.world.lamps; this.lampCount = LP.length;
      const ld = new Float32Array(LP.length * 16);
      LP.forEach((l, i) => ld.set([l[0], l[1], l[2], 0, 0, 0, 0, 1e9, l[3], l[4], l[5], l[6], 0, 0, l[7], l[8]], i * 16));
      this.lampBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lampBuf); gl.bufferData(gl.ARRAY_BUFFER, ld, gl.STATIC_DRAW);
      this.lampVAO = mkVAO(this.lampBuf);

      this.starData = new Float32Array((FW.STAR_CAP + 2000) * 16);
      this.starBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.starData.byteLength, gl.DYNAMIC_DRAW);
      this.starVAO = mkVAO(this.starBuf);
      this.starCount = 0;
    }

    uploadSparks(ring) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuf);
      if (ring !== this.ringRef) {
        this.ringRef = ring;
        gl.bufferData(gl.ARRAY_BUFFER, ring.data, gl.DYNAMIC_DRAW);
        ring.pendStart = ring.head; ring.pending = 0;
        return;
      }
      if (ring.pending <= 0) return;
      const start = ring.pendStart, cnt = ring.pending;
      if (cnt >= ring.cap) gl.bufferSubData(gl.ARRAY_BUFFER, 0, ring.data);
      else if (start + cnt <= ring.cap) gl.bufferSubData(gl.ARRAY_BUFFER, start * 64, ring.data, start * 16, cnt * 16);
      else {
        const first = ring.cap - start;
        gl.bufferSubData(gl.ARRAY_BUFFER, start * 64, ring.data, start * 16, first * 16);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, ring.data, 0, (cnt - first) * 16);
      }
      ring.pendStart = ring.head; ring.pending = 0;
    }

    /* ---------- 噪声贴图 ---------- */
    initNoise() {
      const gl = this.gl, N = 1024, P = this.P.noise, tex = this.noiseTex = gl.createTexture(), fbo = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.viewport(0, 0, N, N); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.useProgram(P.p); gl.bindVertexArray(this.vaoEmpty); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbo);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    bindNoise(P) { const gl = this.gl; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.noiseTex); gl.uniform1i(P.u.u_noise, 1); gl.activeTexture(gl.TEXTURE0); }

    /* ---------- 港湾世界的网格 ---------- */
    meshVAO(mesh) {
      const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data(), gl.STATIC_DRAW);
      [[3, 0], [3, 12], [2, 24], [4, 32]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 48, o); });
      gl.bindVertexArray(null);
      return { vao, buf, n: mesh.n };
    }
    initWorld() {
      const W = this.world;
      this.parts = {}; this.triCount = 0;
      for (const p of W.parts) { this.parts[p.id] = this.meshVAO(p.mesh); this.parts[p.id].lamps = p.lamps; this.triCount += p.mesh.n / 3; p.mesh.a = null; }
      for (const k in W.boatKinds) { const b = W.boatKinds[k]; b.gpu = this.meshVAO(b.mesh); b.tris = b.mesh.n / 3; b.mesh = null; }
      for (const b of W.boats) { b.m = new Float32Array(16); this.triCount += W.boatKinds[b.kind].tris; }
      this.ident = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      this.wheelM = new Float32Array(16); this.lotusM = [new Float32Array(this.ident), new Float32Array(this.ident)];
      this.beamU = new Float32Array(W.beams.flat());
      this.mortars = null;
    }
    /** 布局模式中用户摆放的炮位 */
    setProps(mortars) {
      const gl = this.gl;
      if (this.mortars) { gl.deleteVertexArray(this.mortars.vao); gl.deleteBuffer(this.mortars.buf); this.mortars = null; }
      if (mortars.length) this.mortars = this.meshVAO(FW.buildMortars(mortars));
    }
    /** 更新会动的东西：船只起伏漂移、摩天轮、河灯、桥上车流；并把它们携带的灯写入动态粒子 */
    animateWorld(out, n) {
      const t = this.wall, W = this.world; let o = n * 16;
      const max = out.length;
      const put = (x, y, z, r, g, b, s) => { if (o + 16 > max) return; out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = 0; out[o + 4] = out[o + 5] = out[o + 6] = 0; out[o + 7] = 1e9; out[o + 8] = r; out[o + 9] = g; out[o + 10] = b; out[o + 11] = s; out[o + 12] = out[o + 13] = 0; out[o + 14] = 4; out[o + 15] = 0.5; o += 16; };
      for (const b of W.boats) {
        const p = b.ph, yaw = b.yaw + Math.sin(t * 0.05 + p) * 0.06, roll = Math.sin(t * 0.7 + p) * 0.025, pit = Math.sin(t * 0.53 + p * 2) * 0.018;
        const x = b.x + Math.sin(t * 0.021 + p) * b.drift, z = b.z + Math.cos(t * 0.017 + p) * b.drift * 0.6, y = Math.sin(t * 0.6 + p) * 0.22;
        const c = Math.cos(yaw), s = Math.sin(yaw), k = b.s, m = b.m;
        m[0] = c * k; m[1] = pit * k; m[2] = -s * k; m[3] = 0;
        m[4] = (s * roll - c * pit) * k; m[5] = k; m[6] = (c * roll + s * pit) * k; m[7] = 0;
        m[8] = s * k; m[9] = -roll * k; m[10] = c * k; m[11] = 0; m[12] = x; m[13] = y; m[14] = z; m[15] = 1;
        for (const l of W.boatKinds[b.kind].lamps) put(m[0] * l[0] + m[4] * l[1] + m[8] * l[2] + x, m[1] * l[0] + m[5] * l[1] + m[9] * l[2] + y, m[2] * l[0] + m[6] * l[1] + m[10] * l[2] + z, l[3], l[4], l[5], l[6] * k);
      }
      { const [x, y, z, yaw] = FW.WHEEL_AT, c = Math.cos(yaw), s = Math.sin(yaw), a = t * 0.045, ca = Math.cos(a), sa = Math.sin(a), m = this.wheelM;
        m[0] = c * ca; m[1] = sa; m[2] = -s * ca; m[4] = -c * sa; m[5] = ca; m[6] = s * sa; m[8] = s; m[9] = 0; m[10] = c; m[12] = x; m[13] = y; m[14] = z; m[15] = 1; }
      this.lotusM.forEach((m, g) => {
        m[12] = Math.sin(t * 0.02 + g * 2) * 16; m[13] = Math.sin(t * 0.8 + g) * 0.05; m[14] = Math.cos(t * 0.016 + g) * 10;
        for (const l of this.parts['lotus' + g].lamps) { const f = 0.8 + 0.2 * Math.sin(t * 6 + l[0] * 9); put(l[0] + m[12], l[1] + m[13], l[2] + m[14], l[3] * f, l[4] * f, l[5] * f, l[6]); }
      });
      const cz = this.camPos;
      for (const c of W.cars) {
        const p = W.carPos(c, t), away = c[3] * ((cz[0] - p[0]) * FW.BRIDGE.tx + (cz[2] - p[2]) * FW.BRIDGE.tz) > 0;
        if (away) put(p[0], p[1], p[2], 1.5, 1.35, 1.1, 1.0); else put(p[0], p[1], p[2], 1.1, 0.07, 0.04, 0.9);
      }
      return o / 16;
    }

    initSmoke() {
      const gl = this.gl;
      this.smokeData = new Float32Array(600 * 8);
      this.smokeBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.smokeBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.smokeData.byteLength, gl.DYNAMIC_DRAW);
      this.smokeVAO = gl.createVertexArray();
      gl.bindVertexArray(this.smokeVAO);
      for (let a = 0; a < 2; a++) {
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, a * 16);
        gl.vertexAttribDivisor(a, 1);
      }
      gl.bindVertexArray(null);
      this.smokeCount = 0;
    }

    /* ---------- 各绘制通道 ---------- */
    lights(P) {
      const gl = this.gl;
      gl.uniform4fv(P.u.u_lpos, this.lp);
      gl.uniform3fv(P.u.u_lcol, this.lc);
    }

    drawSky(invVP) {
      const gl = this.gl, P = this.P.sky;
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false);
      gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u.u_invVP, false, invVP);
      gl.uniform1f(P.u.u_time, this.wall);
      this.lights(P); this.bindNoise(P);
      gl.bindVertexArray(this.vaoEmpty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    drawWorld(vp, cam, clip) {
      const gl = this.gl, P = this.P.world;
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u.u_vp, false, vp);
      gl.uniform3fv(P.u.u_cam, cam);
      gl.uniform1f(P.u.u_time, this.wall); gl.uniform1f(P.u.u_clip, clip ? 1 : 0); gl.uniform1f(P.u.u_led, this.opt.led ? 1 : 0.06);
      this.lights(P); this.bindNoise(P);
      const draw = (g, m) => { gl.uniformMatrix4fv(P.u.u_model, false, m); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.n); };
      for (const b of this.world.boats) draw(this.world.boatKinds[b.kind].gpu, b.m);
      if (this.mortars) draw(this.mortars, this.ident);
      draw(this.parts.static, this.ident); draw(this.parts.wheel, this.wheelM);
      draw(this.parts.lotus0, this.lotusM[0]); draw(this.parts.lotus1, this.lotusM[1]);
    }

    drawBeams(vp, cam) {
      if (!this.opt.led) return;
      const gl = this.gl, P = this.P.beam;
      gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u.u_vp, false, vp); gl.uniform3fv(P.u.u_cam, cam); gl.uniform1f(P.u.u_time, this.wall);
      gl.uniform4fv(P.u.u_beam, this.beamU); gl.uniform1f(P.u.u_k, 1);
      gl.bindVertexArray(this.vaoEmpty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 8);
    }

    drawWater(cam, rough) {
      const gl = this.gl, P = this.P.water;
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
      gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u.u_vp, false, cam.vp); gl.uniformMatrix4fv(P.u.u_vpM, false, cam.vpM);
      gl.uniform3fv(P.u.u_cam, cam.pos);
      gl.uniform2f(P.u.u_res, this.w, this.h);
      gl.uniform1f(P.u.u_time, this.wall);
      gl.uniform1f(P.u.u_rough, rough);
      gl.uniform1f(P.u.u_hasRefl, this.opt.reflection ? 1 : 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.refl.tex);
      gl.uniform1i(P.u.u_refl, 0);
      this.lights(P); this.bindNoise(P);
      gl.bindVertexArray(this.vaoEmpty);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    drawSmoke(cam) {
      if (!this.smokeCount) return;
      const gl = this.gl, P = this.P.smoke;
      gl.enable(gl.DEPTH_TEST); gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u.u_view, false, cam.view);
      gl.uniformMatrix4fv(P.u.u_proj, false, cam.proj);
      this.lights(P); this.bindNoise(P);
      gl.bindVertexArray(this.smokeVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.smokeCount);
    }

    drawParticles(view, proj, w, h, sim, gain = 1) {
      const gl = this.gl, P = this.P.part;
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u.u_view, false, view);
      gl.uniformMatrix4fv(P.u.u_proj, false, proj);
      gl.uniform1f(P.u.u_time, sim.time);
      gl.uniform1f(P.u.u_shutter, this.shutter); gl.uniform1f(P.u.u_starShutter, this.shutter * 2.4);
      gl.uniform1f(P.u.u_wall, this.wall); gl.uniform1f(P.u.u_led, this.opt.led ? 1 : 0.05);
      gl.uniform1f(P.u.u_minPx, 1.15);
      gl.uniform1f(P.u.u_gain, gain);
      gl.uniform2f(P.u.u_res, w, h);
      gl.uniform3f(P.u.u_wind, sim.wind.x, 0, sim.wind.z);
      gl.bindVertexArray(this.sparkVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuf);
      for (const [start, count] of this.ranges) {
        for (let a = 0; a < 4; a++) gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 64, start * 64 + a * 16);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      }
      gl.bindVertexArray(this.starVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.starCount);
      gl.bindVertexArray(this.lampVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.lampCount);
    }

    bloom() {
      const gl = this.gl, m = this.mips;
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false);
      gl.bindVertexArray(this.vaoEmpty);
      gl.activeTexture(gl.TEXTURE0);
      let P = this.P.down;
      gl.useProgram(P.p); gl.uniform1i(P.u.u_tex, 0);
      let src = this.scene;
      for (let i = 0; i < m.length; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, m[i].fbo);
        gl.viewport(0, 0, m[i].w, m[i].h);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform2f(P.u.u_px, 1 / src.w, 1 / src.h);
        gl.uniform1f(P.u.u_thr, i === 0 ? 0.22 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        src = m[i];
      }
      P = this.P.up;
      gl.useProgram(P.p); gl.uniform1i(P.u.u_tex, 0);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = m.length - 2; i >= 0; i--) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, m[i].fbo);
        gl.viewport(0, 0, m[i].w, m[i].h);
        gl.bindTexture(gl.TEXTURE_2D, m[i + 1].tex);
        gl.uniform2f(P.u.u_px, 1 / m[i + 1].w, 1 / m[i + 1].h);
        gl.uniform1f(P.u.u_w, 0.9);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND);
    }

    /* ---------- 一帧 ---------- */
    render(sim, cam, wall, timeScale) {
      const gl = this.gl;
      this.wall = wall % 36000; this.camPos = cam.pos;
      this.shutter = 0.03 * (0.35 + 0.65 * Math.min(1, timeScale));

      this.uploadSparks(sim.ring);
      this.ranges = sim.ring.ranges();
      let n = sim.fillRender(this.starData);
      n = this.animateWorld(this.starData, n);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.starData, 0, n * 16);
      this.starCount = n;
      this.smokeCount = this.opt.smoke ? sim.fillSmoke(this.smokeData) : 0;
      if (this.smokeCount) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.smokeBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.smokeData, 0, this.smokeCount * 8);
      }
      sim.pickLights();
      this.lp = sim.lpos; this.lc = sim.lcol;

      // 1) 水面反射：用关于 y=0 镜像的相机把场景再画一遍（半分辨率）
      if (this.opt.reflection) {
        const R = this.refl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, R.fbo);
        gl.viewport(0, 0, R.w, R.h);
        gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
        this.drawSky(cam.invVPM);
        this.drawWorld(cam.vpM, cam.posM, true);
        this.drawBeams(cam.vpM, cam.posM);
        this.drawParticles(cam.viewM, cam.proj, R.w, R.h, sim, 1.9);
        gl.bindTexture(gl.TEXTURE_2D, R.tex); gl.generateMipmap(gl.TEXTURE_2D);
      }

      // 2) 主场景（HDR）：天空、模型、水面走 MSAA，解析后再叠加硝烟与粒子
      const T = this.ms || this.scene;
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
      gl.viewport(0, 0, this.w, this.h);
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      this.drawSky(cam.invVP);
      this.drawWorld(cam.vp, cam.pos, false);
      this.drawWater(cam, 0.022 + 0.007 * Math.hypot(sim.wind.x, sim.wind.z));
      if (this.ms) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fbo);
        gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fbo);
      }
      this.drawBeams(cam.vp, cam.pos);
      this.drawSmoke(cam);
      this.drawParticles(cam.view, cam.proj, this.w, this.h, sim);

      // 3) 辉光 + 合成
      this.bloom();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.w, this.h);
      const P = this.P.comp;
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.scene.tex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.mips[0].tex);
      gl.uniform1i(P.u.u_scene, 0); gl.uniform1i(P.u.u_bloom, 1);
      gl.uniform1f(P.u.u_bloomK, 0.40 * this.opt.bloom);
      gl.uniform1f(P.u.u_exposure, this.opt.exposure);
      gl.uniform1f(P.u.u_time, this.wall);
      gl.bindVertexArray(this.vaoEmpty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  FW.Renderer = Renderer;
})();
