/* ============ GLSL 着色器（WebGL2 / GLSL ES 3.00） ============ */
'use strict';

FW.SHADERS = (() => {
  const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

  const LIGHTS = `
#define NL 8
uniform vec4 u_lpos[NL];   // xyz 位置, w 光团半径
uniform vec3 u_lcol[NL];   // 颜色 × 强度
`;

  const NOISE = `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash13(vec3 p3){ p3 = fract(p3*.1031); p3 += dot(p3, p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a*vnoise(p); p = p*2.03+vec2(17.1,3.7); a *= .5; } return s; }
`;

  /* 夜空基色：天顶靛蓝 → 地平线青蓝余晖，城区方向(-z)叠加暖色城市辉光 */
  const SKYBASE = `
const vec3 MOON = vec3(0.3900, 0.4300, -0.8140);
vec3 skyBase(vec3 d){
  float e = max(d.y, 0.0);
  vec3 col = mix(vec3(0.0007,0.0024,0.0108), vec3(0.0024,0.0105,0.0290), pow(1.0 - e, 5.0));
  vec2 h = normalize(d.xz + vec2(1e-5));
  float toward = 0.5 - 0.5*h.y;
  col += vec3(0.040,0.020,0.011) * exp(-e*13.0) * (0.14 + 0.86*toward*toward);
  col += vec3(0.003,0.002,0.006) * exp(-e*3.2) * toward;
  return col;
}
vec3 fogged(vec3 col, vec3 cam, vec3 p){
  vec3 d = p - cam; float dist = length(d); d /= dist;
  float f = 1.0 - exp(-dist/7000.0 * (0.35 + 0.65*exp(-max(p.y, 0.0)/420.0)));
  return mix(col, skyBase(vec3(d.x, 0.015, d.z))*0.85, f);
}
`;

  /* ---------- 全屏三角形 ---------- */
  const tri_vs = HEAD + `
out vec2 v_uv;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = p;
  gl_Position = vec4(p*2.0-1.0, 0.0, 1.0);
}`;

  /* ---------- 可平铺噪声贴图（启动时生成一次）：rg = 两组烟絮 fbm，b = 细碎噪声，a = 高频噪声 ---------- */
  const noise_fs = HEAD + `
in vec2 v_uv; out vec4 o;
float h(vec2 p, float m, float s){ p = mod(p, m); vec3 q = fract(vec3(p.xyx)*.1031 + s); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p, float m, float s){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h(i,m,s), h(i+vec2(1,0),m,s), f.x), mix(h(i+vec2(0,1),m,s), h(i+vec2(1,1),m,s), f.x), f.y); }
float fb(vec2 uv, float m, float s, int n){ float a = .5, t = 0., w = 0.; for (int i=0;i<n;i++){ t += a*vn(uv*m, m, s + float(i)*.37); w += a; a *= .52; m *= 2.; } return t/w; }
void main(){
  vec2 w = vec2(fb(v_uv, 5., .1, 4), fb(v_uv, 5., .6, 4)) - .5;      // 域扭曲，让烟絮卷曲
  o = vec4(fb(v_uv + w*.22, 4., .21, 7), fb(v_uv - w*.18, 4., .77, 7), fb(v_uv, 16., .43, 5), fb(v_uv, 64., .9, 3));
}`;

  /* ---------- 天空：星空 / 银河 / 月亮 / 云层 / 烟花对大气的散射辉光 ---------- */
  const sky_fs = HEAD + LIGHTS + NOISE + SKYBASE + `
in vec2 v_uv;
out vec4 o;
uniform mat4 u_invVP;
uniform float u_time;
uniform sampler2D u_noise;
void starLayer(vec3 d, float scale, float thr, float gain, float e, inout vec3 col){
  vec3 sp = d*scale, ip = floor(sp); float h = hash13(ip);
  if (h > thr) {
    vec3 c = ip + 0.5 + (vec3(hash13(ip+1.7), hash13(ip+5.3), hash13(ip+9.1)) - 0.5)*0.5;
    float s = smoothstep(0.34, 0.0, length(sp - c));
    float tw = 0.70 + 0.30*sin(u_time*(1.5 + fract(h*971.0)*3.0) + h*100.0);
    vec3 sc = mix(vec3(1.0,0.80,0.62), vec3(0.66,0.80,1.0), hash13(ip+3.1));
    col += sc * s*s * tw * gain * (0.12 + 2.6*pow(hash13(ip+7.7), 6.0)) * smoothstep(0.03, 0.32, e);
  }
}
void main(){
  vec2 ndc = v_uv*2.0-1.0;
  vec4 pn = u_invVP*vec4(ndc,-1.,1.), pf = u_invVP*vec4(ndc,1.,1.);
  vec3 ro = pn.xyz/pn.w;
  vec3 d = normalize(pf.xyz/pf.w - ro);
  float e = max(d.y, 0.0);
  vec3 col = skyBase(d);

  // 银河：明亮的星云带 + 中央暗尘
  vec3 mwN = normalize(vec3(0.42,0.52,0.60)); float mb = dot(d, mwN);
  float band = exp(-pow(mb*3.6, 2.0)), dust = texture(u_noise, d.xz*0.55 + d.y*0.21).r, cloud = texture(u_noise, d.xz*0.31 + 0.4).g;
  col += (vec3(0.012,0.013,0.022)*cloud + vec3(0.014,0.009,0.010)*exp(-pow(mb*8.0, 2.0))) * band * smoothstep(0.30, 0.72, dust + 0.10) * 1.7 * smoothstep(0.06, 0.5, e);
  starLayer(d, 150.0, 0.988, 0.85, e, col);
  starLayer(d.zxy, 260.0, 0.984 - band*0.030, 0.34, e, col);

  // 月亮：在月面切平面上取坐标，任何机位都是正圆
  vec3 T = normalize(cross(vec3(0,1,0), MOON)), Bt = cross(MOON, T);
  vec2 mq = vec2(dot(d, T), dot(d, Bt))/0.0125; float mr = length(mq), md = acos(clamp(dot(d, MOON), -1.0, 1.0));
  if (mr < 1.05 && dot(d, MOON) > 0.0) {
    vec3 mn = vec3(mq, sqrt(max(0.0, 1.0 - mr*mr)));
    float maria = smoothstep(0.42, 0.66, texture(u_noise, mq*0.13 + 0.32).r), crater = texture(u_noise, mq*0.5 + 0.1).b;
    vec3 ms = mix(vec3(1.0,0.93,0.80), vec3(0.52,0.52,0.54), maria*0.75)*(0.72 + 0.5*crater);
    ms *= (0.35 + 0.65*smoothstep(-0.1, 0.6, dot(mn, normalize(vec3(0.30,0.18,0.85)))));
    col = mix(col, ms*0.80, smoothstep(1.03, 0.97, mr));
  }
  col += vec3(0.055,0.052,0.060)*exp(-md*22.0) + vec3(0.013,0.014,0.021)*exp(-md*4.5);

  // 云层：月光勾边，城市与烟花从下方照亮
  if (d.y > 0.012) {
    float t = (1700.0 - ro.y)/d.y; vec2 cp = ro.xz + d.xz*t, q = cp*0.000105 + vec2(u_time*0.00022, 0.0);
    float n = texture(u_noise, q).r*0.62 + texture(u_noise, q*3.1 + 0.3).g*0.28 + texture(u_noise, q*9.0).b*0.10;
    float dens = smoothstep(0.50, 0.74, n) * exp(-t/15000.0) * smoothstep(0.012, 0.12, d.y);
    vec3 cl = vec3(0.004,0.007,0.015) + vec3(0.026,0.018,0.016)*exp(-length(cp + vec2(0.,1500.))/2200.0);
    cl += vec3(0.11,0.12,0.16)*exp(-md*5.0)*(1.0 - smoothstep(0.5, 0.80, n)) + vec3(0.010,0.012,0.018)*exp(-md*1.6);
    for (int i=0;i<NL;i++){ vec3 L = u_lpos[i].xyz - vec3(cp.x, 1700.0, cp.y); cl += u_lcol[i]*(2.2e5/(dot(L,L) + 2.4e6))*(0.45 + n); }
    col = mix(col, cl, dens*0.82);
  }

  // 烟花辉光：光在含尘大气中的前向散射
  for (int i=0;i<NL;i++){
    vec3 L = u_lpos[i].xyz - ro; float dl = length(L);
    float ang = acos(clamp(dot(d, L/dl), -1.0, 1.0));
    float x = ang/(u_lpos[i].w/dl*1.25 + 0.035);
    col += u_lcol[i] * (0.0120/(1.0 + x*x) + 0.0009*exp(-e*2.0));
  }
  o = vec4(col, 1.0);
}`;

  /* ---------- 港湾世界：全部模型共用一个着色器，按材质编号分支 ---------- */
  const world_vs = HEAD + `
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec2 a_uv;
layout(location=3) in vec4 a_mat;
uniform mat4 u_vp, u_model;
out vec3 v_wp; out vec3 v_n; out vec2 v_uv; flat out vec4 v_mat;
void main(){
  vec4 w = u_model*vec4(a_pos, 1.0);
  v_wp = w.xyz; v_n = mat3(u_model)*a_nrm; v_uv = a_uv; v_mat = a_mat;
  gl_Position = u_vp*w;
}`;

  const world_fs = HEAD + LIGHTS + NOISE + SKYBASE + `
in vec3 v_wp; in vec3 v_n; in vec2 v_uv; flat in vec4 v_mat;
out vec4 o;
uniform vec3 u_cam;
uniform float u_time, u_clip, u_led;
uniform sampler2D u_noise;

vec3 diffuseLight(vec3 P, vec3 N, float wrap){
  vec3 s = vec3(0.0);
  for (int i=0;i<NL;i++){
    vec3 L = u_lpos[i].xyz - P; float d2 = dot(L,L);
    s += u_lcol[i]*max(dot(N, L*inversesqrt(d2))*(1.0 - wrap) + wrap, 0.0)*(1.15e5/(d2 + 7.0e4));
  }
  return s;
}
/* 烟花是一团有角直径的光球：反射方向落进光球张角之内就会在玻璃上看到它的倒影 */
vec3 fireworkSpec(vec3 P, vec3 R, float rough){
  vec3 s = vec3(0.0);
  for (int i=0;i<NL;i++){
    vec3 L = u_lpos[i].xyz - P; float d = length(L), a = acos(clamp(dot(R, L/d), -1.0, 1.0));
    float w = u_lpos[i].w/d*0.75 + rough; s += u_lcol[i]*exp(-a*a/(w*w))*min(1.0, 0.030/(w*w));
  }
  return s;
}
vec3 facade(vec3 N, vec3 V, bool office){
  float sd = v_mat.y, H = v_mat.z, frac = v_mat.w;
  vec3 dl = diffuseLight(v_wp, N, 0.12);
  if (N.y > 0.6) return vec3(0.05,0.052,0.058)*(vec3(0.05,0.06,0.09) + dl);
  vec2 g = office ? v_uv/vec2(3.4,4.1) : v_uv/vec2(3.7,3.2);
  vec2 cell = floor(g), f = fract(g); vec2 fw = fwidth(g); float far = smoothstep(0.75, 1.9, max(fw.x, fw.y));
  float rnd = hash12(cell + sd*113.0), r2 = hash12(cell*1.7 + sd*57.0), fl = hash12(vec2(cell.y, floor(sd*900.0)));
  float tint = fract(sd*7.31), on, mask; vec3 wc, base; float avg;
  float t = u_time*0.02; on = step(rnd, frac*(0.85 + 0.3*step(0.5, fract(r2*7.0 + t))));      // 偶尔有窗户亮起或熄灭
  if (office) {
    float whole = step(fl, 0.13);
    on = max(on, whole*step(0.16, r2));
    vec2 aa = fw + 0.02; mask = smoothstep(0.06, 0.06+aa.x, f.x)*smoothstep(0.94, 0.94-aa.x, f.x)*smoothstep(0.16, 0.16+aa.y, f.y)*smoothstep(0.90, 0.90-aa.y, f.y);
    wc = mix(vec3(1.0,0.80,0.52), vec3(0.72,0.88,1.0), step(0.45, fract(tint*3.0 + r2*0.35)))*(0.35 + 0.75*r2);
    base = mix(vec3(0.020,0.028,0.040), vec3(0.034,0.032,0.030), tint); avg = frac*0.55 + 0.05;
  } else {
    vec2 aa = fw + 0.03; mask = smoothstep(0.20, 0.20+aa.x, f.x)*smoothstep(0.80, 0.80-aa.x, f.x)*smoothstep(0.26, 0.26+aa.y, f.y)*smoothstep(0.80, 0.80-aa.y, f.y);
    wc = mix(vec3(1.0,0.64,0.30), vec3(0.95,0.90,0.78), step(0.72, fract(r2*17.0)))*(0.30 + 0.9*r2);
    if (r2 > 0.965) wc = vec3(0.35,0.55,1.0)*(0.5 + 0.4*sin(u_time*7.0 + rnd*40.0));             // 电视的蓝光
    base = mix(vec3(0.060,0.058,0.060), vec3(0.085,0.078,0.076), tint); avg = frac*0.30;
  }
  vec3 mean = office ? mix(vec3(1.0,0.80,0.52), vec3(0.72,0.88,1.0), step(0.6, tint)) : vec3(1.0,0.70,0.40);
  vec3 em = mix(wc*mask*on, mean*avg*0.42, far)*(office ? 1.05 : 0.95);
  float street = exp(-max(v_wp.y - 3.0, 0.0)/16.0);
  vec3 amb = mix(vec3(0.012,0.015,0.026), vec3(0.022,0.030,0.050), N.y*0.5 + 0.5) + vec3(0.26,0.14,0.06)*street + vec3(0.030,0.017,0.012)*exp(-v_wp.y/90.0);
  amb += vec3(0.05,0.06,0.09)*max(dot(N, MOON), 0.0);
  vec3 col = base*(1.0 + 0.5*(1.0 - mask)*(1.0 - far))*(amb + dl) + em;
  if (office) {
    vec3 Nj = normalize(N + (vec3(rnd, r2, fract(rnd*31.0)) - 0.5)*0.045*(1.0 - far*0.5));    // 每块玻璃有微小的角度误差，倒影才会碎成一格一格
    vec3 R = reflect(-V, Nj); float F = 0.10 + 0.90*pow(1.0 - max(dot(Nj, V), 0.0), 5.0);
    R.y = abs(R.y);
    col += F*(skyBase(R)*0.9 + fireworkSpec(v_wp, R, 0.050)*3.4)*(0.55 + 0.45*mask);
  }
  return col;
}
vec3 land(vec3 N){
  float d = v_uv.y, th = v_uv.x/1200.0; vec2 p = v_wp.xz;
  vec3 dl = diffuseLight(v_wp, N, 0.1);
  if (abs(N.y) < 0.1) {                                       // 石砌堤岸
    vec2 b = vec2(v_uv.x/1.8 + step(0.5, fract(v_wp.y/1.4))*0.5, v_wp.y/0.7); vec2 f = fract(b);
    float j = step(0.05, f.x)*step(0.08, f.y);
    return vec3(0.15,0.145,0.135)*(0.55 + 0.45*j)*(0.8 + 0.4*hash12(floor(b)))*(vec3(0.05,0.045,0.05) + vec3(0.42,0.25,0.12)*smoothstep(-1.0, 2.6, v_wp.y)*0.55 + dl);
  }
  float n = texture(u_noise, p*0.0021).r, n2 = texture(u_noise, p*0.017).b;
  float urban = exp(-pow(th > 3.14159 ? (th - 6.28318)/1.15 : th/1.15, 2.0))*smoothstep(1500.0, 800.0, d);
  float pave = smoothstep(26.0, 22.0, d);
  vec3 alb = mix(vec3(0.020,0.032,0.020)*(0.5 + n2), vec3(0.055), urban); alb = mix(alb, vec3(0.13,0.12,0.11), pave);
  float jn = 1.0;
  if (pave > 0.5) {                                           // 长堤石板：错缝铺装，雨后微湿
    vec2 pc = vec2(v_uv.x*0.75/1.35 + 0.5*step(0.5, fract(d/1.8)), d/0.9), pf = fract(pc), aw = fwidth(pc) + 0.015;
    jn = smoothstep(0.0, aw.x, min(pf.x, 1.0 - pf.x) - 0.012)*smoothstep(0.0, aw.y, min(pf.y, 1.0 - pf.y) - 0.018); jn = mix(0.45 + 0.55*jn, 0.9, smoothstep(0.2, 0.7, max(aw.x, aw.y)));
    alb *= jn*mix(0.72 + 0.5*hash12(floor(pc)), 0.97, smoothstep(0.2, 0.7, max(aw.x, aw.y)));
  }
  vec2 q = vec2(v_uv.x*(1.0 + d/1200.0)/92.0, d/70.0), r = abs(fract(q) - 0.5)*vec2(92.0, 70.0);
  float road = exp(-r.x*r.x/70.0) + exp(-r.y*r.y/70.0);
  vec3 glow = vec3(1.0,0.56,0.22)*(road*0.15*smoothstep(0.30, 0.62, n) + 0.026)*urban;
  if (pave > 0.0) {
    float s = v_uv.x/1200.0; bool aud = v_wp.z > 0.0;           // 路灯在地面投下一圈圈暖光（灯距与 world.js 中一致）
    float ls = aud ? 0.031 : 0.036, u = (fract((s - 3.14159265)/ls + 0.5) - 0.5)*ls*905.0; float r2 = u*u + (d - 1.8)*(d - 1.8);
    glow += vec3(1.0,0.58,0.26)*pave*jn*(aud ? 0.20*exp(-r2/62.0) + 0.014 : 0.05)*(0.75 + 0.5*n2);
    vec3 R = reflect(normalize(v_wp - u_cam), normalize(N + vec3(n2 - 0.5, 0.0, n - 0.5)*0.10));
    glow += pave*(fireworkSpec(v_wp, R, 0.20)*0.30)*jn*(0.4 + n2);
  }
  // 山坡上零星的灯火
  vec2 hc = p/34.0; float hh = hash12(floor(hc)), lamp = step(0.988 - 0.02*smoothstep(0.45, 0.62, n), hh)*smoothstep(0.42, 0.10, length(fract(hc) - 0.5));
  glow += vec3(1.0,0.66,0.34)*lamp*0.55*smoothstep(170.0, 40.0, v_wp.y)*smoothstep(700.0, 1200.0, d);
  vec3 amb = vec3(0.035,0.042,0.062) + vec3(0.20,0.27,0.46)*pow(max(dot(N, MOON) - 0.12, 0.0), 1.5)*(0.6 + 0.8*n2);
  return alb*(amb + dl) + glow;
}
void main(){
  if (u_clip > 0.5 && v_wp.y < 0.0) discard;
  vec3 V = normalize(u_cam - v_wp), N = normalize(v_n);
  if (dot(N, V) < 0.0) N = -N;
  int id = int(v_mat.x + 0.5); vec3 p = v_mat.yzw, col;
  if (id == 2) col = facade(N, V, true);
  else if (id == 3) col = facade(N, V, false);
  else if (id == 5) col = land(normalize(v_n));
  else if (id == 1) col = p;
  else if (id == 4) {
    float w = 0.5 + 0.5*sin(v_uv.y*0.055 - u_time*1.1 + v_uv.x*0.035);
    col = p*(0.30 + 0.70*w*w)*0.85*u_led;
  } else if (id == 10) {                                      // 摩天轮：旋转彩虹 → 放射涟漪 → 花瓣，循环切换
    float a = v_uv.x, r = v_uv.y/68.0, k = mod(u_time*0.07, 3.0);
    vec3 A = 0.5 + 0.5*cos(6.2832*(a/6.2832 + u_time*0.10) + vec3(0.0,2.1,4.2));
    vec3 B = mix(vec3(0.15,0.45,1.0), vec3(1.0,0.35,0.75), 0.5 + 0.5*sin(r*9.0 - u_time*2.4));
    float pet = smoothstep(0.1, 0.0, abs(r - 0.55 - 0.38*cos(a*6.0 + u_time*0.8))); vec3 C = mix(vec3(0.12,0.10,0.35), vec3(1.0,0.55,0.25), pet);
    col = k < 1.0 ? mix(A, B, smoothstep(0.85, 1.0, k)) : k < 2.0 ? mix(B, C, smoothstep(1.85, 2.0, k)) : mix(C, A, smoothstep(2.85, 3.0, k));
    col = pow(col, vec3(1.6))*0.95*max(u_led, 0.25);
  } else {
    vec3 dl = diffuseLight(v_wp, N, id == 6 ? 0.35 : 0.15);
    vec3 amb = mix(vec3(0.030,0.028,0.030), vec3(0.055,0.068,0.105), N.y*0.5 + 0.5) + vec3(0.09,0.11,0.16)*max(dot(N, MOON), 0.0);
    // 长堤路灯的暖光、驳船工作灯
    float prom = smoothstep(870.0, 900.0, length(v_wp.xz))*step(0.0, v_wp.z)*exp(-max(v_wp.y - 3.0, 0.0)/6.0);
    amb += vec3(0.30,0.17,0.08)*prom*(0.55 + 0.45*N.y) + vec3(0.34,0.25,0.16)*(1.0 - smoothstep(90.0, 150.0, length(v_wp.xz)))*0.35;
    if (id == 6) { float n = texture(u_noise, v_wp.xz*0.13 + v_wp.y*0.17).a; amb *= 0.5; dl *= 0.55; p *= 0.45 + 1.1*n; }
    if (id == 8) p *= 0.45 + 0.75*abs(sin(v_uv.x*9.0));
    col = p*(amb + dl);
    if (id == 11 || id == 8) { vec3 R = reflect(-V, N); col += (skyBase(vec3(R.x, abs(R.y), R.z)) + fireworkSpec(v_wp, R, 0.22)*0.9)*(0.10 + p*1.4)*(0.5 + 0.5*pow(1.0 - max(dot(N,V),0.0), 3.0)); }
    if (id == 7 && abs(N.y) < 0.5) {                          // 舷窗 / 花窗：暖光从格子里透出来
      vec2 g = v_uv/vec2(1.35, 2.1), f = fract(g); vec2 aa = fwidth(g) + 0.02;
      float m = smoothstep(0.10, 0.10+aa.x, f.x)*smoothstep(0.90, 0.90-aa.x, f.x)*smoothstep(0.26, 0.26+aa.y, f.y)*smoothstep(0.88, 0.88-aa.y, f.y);
      float lat = 0.72 + 0.28*step(0.10, abs(fract(f.x*3.0) - 0.5))*step(0.08, abs(fract(f.y*3.0) - 0.5));
      col += mix(vec3(1.0,0.60,0.24), vec3(1.0,0.76,0.46), hash12(floor(g)))*m*lat*0.80;
    }
    if (id == 9) {                                            // 帆布 / 灯笼纸 / 花瓣：背光也会透亮
      vec3 back = diffuseLight(v_wp, -N, 0.3); col += p*back*0.45;
      if (max(p.r, p.g) > 1.0) col = p*(0.52 + 0.12*sin(u_time*5.0 + v_wp.x*3.0))*(0.55 + 0.45*abs(dot(N, V)));
      else { col += p*vec3(0.34,0.20,0.10)*exp(-abs(v_wp.y - 4.0)/7.0)*0.55; if (v_wp.z < -900.0) col += p*mix(vec3(0.30,0.22,0.55), vec3(0.55,0.25,0.35), 0.5 + 0.5*sin(u_time*0.35 + v_uv.x*0.18))*0.75; }
    }
  }
  o = vec4(fogged(col, u_cam, v_wp), 1.0);
}`;

  /* ---------- 城市探照灯：朝镜头展开的光柱 ---------- */
  const beam_vs = HEAD + `
uniform mat4 u_vp; uniform vec3 u_cam; uniform float u_time; uniform vec4 u_beam[8];
out vec2 v_q; flat out float v_id;
void main(){
  vec4 b = u_beam[gl_InstanceID]; float ph = b.w;
  vec3 dir = normalize(vec3(sin(u_time*0.13 + ph)*0.55, 1.0, 0.28 + cos(u_time*0.11 + ph*1.3)*0.38));
  float t = float(gl_VertexID >> 1), s = float(gl_VertexID & 1)*2.0 - 1.0;
  vec3 p = b.xyz + dir*t*1500.0, side = normalize(cross(dir, p - u_cam));
  v_q = vec2(s, t); v_id = float(gl_InstanceID);
  gl_Position = u_vp*vec4(p + side*s*mix(5.0, 150.0, t), 1.0);
}`;
  const beam_fs = HEAD + `
in vec2 v_q; flat in float v_id; out vec4 o; uniform float u_k;
void main(){
  float a = (exp(-v_q.x*v_q.x*5.5) - 0.004)*pow(1.0 - v_q.y, 2.0)/(0.35 + v_q.y*3.2);
  o = vec4(mix(vec3(0.45,0.62,1.0), vec3(0.75,0.62,1.0), mod(v_id, 2.0))*a*0.017*u_k, 1.0);
}`;

  /* ---------- 水面：平面反射 + 菲涅尔 + 多尺度波浪 ----------
     不做屏幕空间的“扭曲”，而是真的求出反射光线、投影回镜像相机去取色；
     小于像素足迹的波转为统计粗糙度，用反射贴图的 mip 与纵向多次采样表现，形成长条状碎光。 */
  const water_vs = HEAD + `
uniform mat4 u_vp;
out vec3 v_wp;
void main(){
  vec2 p = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1))*2.0-1.0;
  v_wp = vec3(p.x*9000.0, 0.0, p.y*9000.0);
  gl_Position = u_vp*vec4(v_wp, 1.0);
}`;

  const water_fs = HEAD + LIGHTS + NOISE + SKYBASE + `
in vec3 v_wp;
out vec4 o;
uniform sampler2D u_refl, u_noise;
uniform mat4 u_vpM;
uniform vec2 u_res;
uniform vec3 u_cam;
uniform float u_time, u_rough, u_hasRefl;
vec2 slope; float lostVar;
void wave(vec2 p, float ang, float lambda, float steep, float fp){
  vec2 dir = vec2(cos(ang), sin(ang)); float kw = 6.2832/lambda;
  float att = clamp(lambda/(fp*2.6) - 0.5, 0.0, 1.0), ph = dot(dir,p)*kw + u_time*sqrt(9.81*kw);
  slope += dir*steep*(cos(ph) + 0.35*cos(2.0*ph + 0.6))*att;                 // 二次谐波让波峰更尖
  lostVar += steep*steep*0.55*(1.0 - att*att);
}
void main(){
  vec3 toC = u_cam - v_wp; float dist = length(toC); vec3 V = toC/dist;
  vec2 p = v_wp.xz, dx = dFdx(p), dy = dFdy(p);
  float fp = sqrt(max(length(dx)*length(dy), 1e-6)), fpM = max(length(dx), length(dy)); fp = mix(fp, fpM, 0.35);
  slope = vec2(0.0); lostVar = 0.0;
  vec2 wp = p + (vec2(texture(u_noise, p*0.0016).r, texture(u_noise, p*0.0016 + 0.5).g) - 0.5)*60.0 + (vec2(texture(u_noise, p*0.0075 + 0.2).g, texture(u_noise, p*0.0075 + 0.7).r) - 0.5)*17.0;   // 打散平行波列
  float gust = 0.55 + 0.9*texture(u_noise, p*0.0009 + u_time*0.0006).r, amp = (0.35 + u_rough*9.0)*gust;
  wave(wp, 0.35, 47.0, 0.011*amp, fp); wave(wp, 1.05, 29.0, 0.016*amp, fp); wave(wp, 2.35, 17.3, 0.022*amp, fp);
  wave(wp, 3.30, 10.1, 0.030*amp, fp); wave(wp, 4.45, 6.2, 0.036*amp, fp); wave(wp, 5.40, 3.7, 0.040*amp, fp);
  wave(wp, 0.85, 2.2, 0.044*amp, fp); wave(wp, 2.75, 1.3, 0.046*amp, fp);
  float fine = clamp(1.6/(fp*3.0), 0.0, 1.0);
  vec2 n1 = texture(u_noise, p*0.045 + u_time*vec2(0.012,0.007)).ba, n2 = texture(u_noise, p*0.11 - u_time*vec2(0.010,0.016)).ab;
  slope += ((n1 - 0.5) + (n2 - 0.5)*0.8)*0.24*amp*fine; lostVar += 0.0012*amp*amp*(1.0 - fine);

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float sigma = sqrt(lostVar + 0.00035), cosv = max(dot(N, V), 0.0);
  float fres = 0.035 + 0.965*pow(1.0 - max(cosv, sigma*0.45), 4.0);

  vec2 vh = normalize(V.xz + vec2(1e-5)), vp = vec2(-vh.y, vh.x);
  float ign = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 refl = vec3(0.0); float ws = 0.0, lod = clamp(log2(1.0 + sigma*u_res.y*0.036), 1.9, 5.0);
  for (int j=0;j<10;j++){
    float t = (float(j) + ign)/10.0*2.0 - 1.0, w = exp(-t*t*2.2), t2 = fract(float(j)*0.618 + ign) - 0.5;
    vec2 s = slope + vh*t*sigma*1.9 + vp*t2*sigma*0.9;
    vec3 R = reflect(-V, normalize(vec3(-s.x, 1.0, -s.y))); R.y = abs(R.y) + 0.002;
    vec4 c = u_vpM*vec4(v_wp + R*650.0, 1.0);
    vec2 uv = c.xy/max(c.w, 1.0)*0.5 + 0.5;
    vec2 cuv = clamp(uv, vec2(0.004), vec2(0.996)); w *= exp(-20.0*dot(uv - cuv, uv - cuv));
    refl += min(textureLod(u_refl, cuv, lod).rgb, vec3(30.0))*w; ws += w;
  }
  refl /= max(ws, 1e-3);
  vec3 hzc = skyBase(vec3(-V.x, 0.06, -V.z));
  refl = mix(hzc*0.8, refl, u_hasRefl);

  vec3 deep = vec3(0.0010,0.0030,0.0058);
  vec3 col = mix(deep, refl, fres);
  // 烟花光在近处水体中的漫散射
  for (int i=0;i<NL;i++){ vec3 L = u_lpos[i].xyz - v_wp; col += u_lcol[i]*vec3(0.35,0.75,1.0)*(260.0/(dot(L,L) + 3.0e4))*(1.0 - fres)*(0.6 + 0.8*n1.x); }
  // 月光碎波
  vec3 Hm = normalize(V + MOON); float g = max(dot(N, Hm), 0.0), m2 = sigma*sigma*2.0 + 0.0009;
  col += vec3(0.60,0.62,0.70)*exp(-(1.0/(g*g) - 1.0)/m2)*0.020/(m2*22.0 + 0.25)*fres*6.0;
  o = vec4(fogged(col, u_cam, v_wp), 1.0);
}`;

  /* ---------- 硝烟：带体积感的受光烟团 ----------
     每团烟由顶点着色器汇总 8 个光源得到“主光方向 + 主光颜色”，片元里用噪声贴图造出凹凸法线，
     朝光一侧亮、背光一侧暗，边缘薄处透光。 */
  const smoke_vs = HEAD + LIGHTS + `
layout(location=0) in vec4 a_ps;    // xyz, 半径
layout(location=1) in vec4 a_misc;  // 不透明度, 种子, 旋转, 年龄
uniform mat4 u_view, u_proj;
out vec2 v_q; out vec3 v_light; out vec3 v_amb; out vec3 v_ld; out float v_alpha; flat out vec2 v_sr; flat out float v_seed; out float v_age;
void main(){
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1))*2.0-1.0;
  vec4 vc = u_view*vec4(a_ps.xyz, 1.0);
  float near = smoothstep(a_ps.w*0.4, a_ps.w*1.6, -vc.z);
  vc.xy += c*a_ps.w;
  gl_Position = u_proj*vc;
  vec3 sum = vec3(0.0), dir = vec3(0.0); float ws = 1e-4;
  for (int i=0;i<NL;i++){
    vec3 L = u_lpos[i].xyz - a_ps.xyz; float d2 = dot(L,L), k = 5200.0/(d2 + 4200.0 + a_ps.w*a_ps.w*1.5);
    vec3 e = u_lcol[i]*k; float l = dot(e, vec3(0.34)); sum += e; dir += L*inversesqrt(d2 + 1.0)*l; ws += l;
  }
  v_ld = mat3(u_view)*(dir/ws);                // 长度 < 1：四面受光时自然趋于均匀
  sum /= 1.0 + dot(sum, vec3(0.30,0.40,0.15))*1.3;           // 烟的反照亮度有上限，不能比烟花本身还亮
  v_light = sum; v_amb = vec3(0.010,0.012,0.019) + vec3(0.012,0.008,0.006)*exp(-a_ps.y/160.0) + sum*0.16;
  v_q = c; v_alpha = a_misc.x*near; v_seed = a_misc.y; v_sr = vec2(cos(a_misc.z), sin(a_misc.z)); v_age = a_misc.w;
}`;

  const smoke_fs = HEAD + `
in vec2 v_q; in vec3 v_light; in vec3 v_amb; in vec3 v_ld; in float v_alpha; flat in vec2 v_sr; flat in float v_seed; in float v_age;
out vec4 o;
uniform sampler2D u_noise;
void main(){
  float r2 = dot(v_q, v_q);
  if (r2 > 1.0) discard;
  vec2 q = vec2(v_q.x*v_sr.x - v_q.y*v_sr.y, v_q.x*v_sr.y + v_q.y*v_sr.x), uv = q*0.17 + v_seed*vec2(7.13, 3.71);
  const float E = 0.012;
  float n = texture(u_noise, uv).r, nx = texture(u_noise, uv + vec2(E*v_sr.x, E*v_sr.y)).r, ny = texture(u_noise, uv + vec2(-E*v_sr.y, E*v_sr.x)).r;
  float det = texture(u_noise, uv*3.3 + 0.2).g;
  float body = 1.0 - sqrt(r2), dens = smoothstep(0.02, 0.62, body + (n - 0.5)*1.5 + (det - 0.5)*0.4 - 0.10)*smoothstep(0.0, 0.25, body);
  float a = dens*v_alpha;
  if (a < 0.0015) discard;
  vec3 N = normalize(vec3(v_q*0.85 - vec2(nx - n, ny - n)*11.0, sqrt(1.0 - r2)*0.9 + 0.15));
  float lit = max(dot(N, v_ld)*0.75 + 0.35, 0.0), thin = (1.0 - dens)*0.55;
  o = vec4((v_amb + v_light*(lit + thin)*0.62)*a, a);
}`;

  /* ---------- 粒子：无状态解析轨迹 + 速度方向拉伸（运动模糊）+ 能量守恒的亚像素处理 ----------
     a_p0 = 出生位置 xyz, 出生时刻
     a_v0 = 出生速度 xyz, 寿命
     a_col = 颜色 rgb(HDR) / 余烬时为 (强度, 初温kK, 末温kK), 半径 m
     a_fx  = 线性阻尼率 1/s, 终端下落速度 m/s, 种类, 随机种子
     种类: 0 余烬(黑体冷却)  1 焰色  2 延时闪光(glitter)  3 频闪  4 星体(由 CPU 逐帧给定)  5 流动 LED 点光 */
  const part_vs = HEAD + `
layout(location=0) in vec4 a_p0;
layout(location=1) in vec4 a_v0;
layout(location=2) in vec4 a_col;
layout(location=3) in vec4 a_fx;
uniform mat4 u_view, u_proj;
uniform float u_time, u_shutter, u_starShutter, u_minPx, u_gain, u_wall, u_led;
uniform vec2 u_res;
uniform vec3 u_wind;
out vec2 v_q; out float v_len; out vec3 v_color; out float v_core;

vec3 blackbody(float t){   // t = 温度/100 K
  float g = clamp((99.4708*log(t) - 161.1196)/255.0, 0.0, 1.0);
  float b = t <= 19.0 ? 0.0 : clamp((138.5177*log(t - 10.0) - 305.0448)/255.0, 0.0, 1.0);
  return vec3(1.0, pow(g, 2.2), pow(b, 2.2));
}
float hash11(float p){ p = fract(p*.1031); p *= p + 33.33; p *= p + p; return fract(p); }

void main(){
  float age = u_time - a_p0.w, life = a_v0.w, kind = a_fx.z, seed = a_fx.w;
  bool star = kind > 3.5;
  if (!star && (age < 0.0 || age >= life)) { gl_Position = vec4(2.,2.,2.,1.); return; }
  float k = a_fx.x;
  vec3 p, pp;
  if (k < 1e-4) {
    p = star ? a_p0.xyz : a_p0.xyz + a_v0.xyz*age;
    pp = p - a_v0.xyz*(star ? u_starShutter : u_shutter);
  } else {
    // 线性阻力 + 重力 + 风的闭式解：p(t) = p0 + vt·t + (v0 - vt)(1 - e^{-kt})/k
    float wf = 0.35 + 0.65*clamp(a_p0.y/200.0, 0.0, 1.0);
    vec3 vt = u_wind*wf - vec3(0.0, a_fx.y, 0.0);
    vec3 dv = a_v0.xyz - vt;
    p = a_p0.xyz + vt*age + dv*((1.0 - exp(-k*age))/k);
    float ag2 = max(age - u_shutter, 0.0);
    pp = a_p0.xyz + vt*ag2 + dv*((1.0 - exp(-k*ag2))/k);
  }
  if (p.y < 0.0) { gl_Position = vec4(2.,2.,2.,1.); return; }

  float x = star ? 0.0 : age/life;
  vec3 col; float core = 0.0;
  if (kind < 0.5) {
    float T = mix(a_col.y, a_col.z, pow(x, 0.6));
    float h1 = hash11(seed*71.3 + floor(u_time*24.0 + seed*9.0));
    float fl = 0.45 + 0.8*h1 + 2.6*step(0.965, h1);                                   // 偶发的爆亮，让金雾有“沙沙”的闪烁感
    vec3 bb = blackbody(T*11.6);
    col = mix(bb, vec3(1.0,0.66,0.26)*dot(bb, vec3(0.5,0.45,0.05)), 0.35*(1.0 - x))*a_col.x*pow(T/a_col.y, 4.2)*fl*smoothstep(1.0, 0.80, x);
  } else if (kind < 1.5) {
    float f = 1.0 - x; col = a_col.rgb*f*f;
  } else if (kind < 2.5) {
    float tf = 0.30 + 0.62*seed;
    float dt = (x - tf)*life;
    col = a_col.rgb*(dt >= 0.0 ? exp(-dt*26.0) : 0.02);
    core = 0.5;
  } else if (kind < 3.5) {
    float ph = fract(age*(4.5 + 4.0*seed) + seed*7.0);
    col = a_col.rgb*(ph < 0.20 ? 1.0 : 0.012)*(1.0 - x*x);
    core = 0.5;
  } else if (kind < 4.5) { col = a_col.rgb; core = 1.0; }
  else { float w = 0.5 + 0.5*sin(6.2832*(seed*1.6 - u_wall*0.22)); col = mix(a_col.rgb, a_col.brg*vec3(1.0,0.9,1.3), 0.5 + 0.5*sin(u_wall*0.17))*(0.18 + 1.05*w*w*w)*u_led; core = 0.2; }

  vec4 vc = u_view*vec4(p, 1.0), vp = u_view*vec4(pp, 1.0);
  float dist = -vc.z;
  if (dist < 0.5) { gl_Position = vec4(2.,2.,2.,1.); return; }
  float pxPerM = u_proj[1][1]*u_res.y*0.5/dist;
  float rad = a_col.w, rpx = rad*pxPerM, gain = u_gain;
  if (rpx < u_minPx) { float s = rpx/u_minPx; gain *= s*s; rad = u_minPx/pxPerM; }   // 亚像素粒子：放大到最小像素并等比压低亮度
  vec2 dxy = vc.xy - vp.xy; float len = length(dxy);
  vec2 dir = len > 1e-5 ? dxy/len : vec2(1.0, 0.0);
  float cx = float(gl_VertexID & 1)*2.0-1.0, cy = float(gl_VertexID >> 1)*2.0-1.0;
  vec3 base = cx < 0.0 ? vp.xyz : vc.xyz;
  base.xy += dir*cx*rad + vec2(-dir.y, dir.x)*cy*rad;
  gl_Position = u_proj*vec4(base, 1.0);
  float ln = len/rad;
  v_q = vec2(cx < 0.0 ? -1.0 : ln + 1.0, cy);
  v_len = ln; v_core = core;
  v_color = col*gain/(1.0 + ln*0.55);
}`;

  const part_fs = HEAD + `
in vec2 v_q; in float v_len; in vec3 v_color; in float v_core;
out vec4 o;
void main(){
  float dx = v_q.x - clamp(v_q.x, 0.0, v_len);
  float r2 = dx*dx + v_q.y*v_q.y;
  if (r2 > 1.0) discard;
  float edge = 1.0 - r2;
  float a = exp(-r2*5.5)*0.92 + 0.08*edge*edge;
  // 拖影：头部最亮，向尾部收细变暗
  float s = v_len > 0.02 ? clamp(v_q.x/v_len, 0.0, 1.0) : 1.0;
  float taper = mix(0.10, 1.0, s*s);
  vec3 c = v_color*a*edge*taper;
  // 白热内核：星体中心过曝发白，外圈保留焰色
  float lum = dot(v_color, vec3(0.36, 0.44, 0.20));
  c += mix(vec3(lum), v_color, 0.45)*exp(-r2*16.0)*0.75*v_core*taper*taper;
  o = vec4(c, 1.0);
}`;

  /* ---------- 辉光（Bloom）：13 点降采样 / 3x3 帐篷升采样 ---------- */
  const down_fs = HEAD + `
in vec2 v_uv; out vec4 o;
uniform sampler2D u_tex; uniform vec2 u_px; uniform float u_thr;
vec3 S(vec2 d){ return texture(u_tex, v_uv + d*u_px).rgb; }
void main(){
  vec3 a=S(vec2(-2,2)), b=S(vec2(0,2)), c=S(vec2(2,2)), d=S(vec2(-2,0)), e=S(vec2(0,0)), f=S(vec2(2,0)),
       g=S(vec2(-2,-2)), h=S(vec2(0,-2)), i=S(vec2(2,-2)), j=S(vec2(-1,1)), k=S(vec2(1,1)), l=S(vec2(-1,-1)), m=S(vec2(1,-1));
  vec3 col = e*0.125 + (a+c+g+i)*0.03125 + (b+d+f+h)*0.0625 + (j+k+l+m)*0.125;
  if (u_thr > 0.0) {
    float br = max(col.r, max(col.g, col.b));
    col *= clamp((br - u_thr)/max(br, 1e-4), 0.0, 1.0);
    col = min(col, vec3(60.0));
  }
  o = vec4(col, 1.0);
}`;

  const up_fs = HEAD + `
in vec2 v_uv; out vec4 o;
uniform sampler2D u_tex; uniform vec2 u_px; uniform float u_w;
vec3 S(vec2 d){ return texture(u_tex, v_uv + d*u_px).rgb; }
void main(){
  vec3 col = S(vec2(0,0))*4.0 + (S(vec2(-1,0))+S(vec2(1,0))+S(vec2(0,-1))+S(vec2(0,1)))*2.0
           + S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1));
  o = vec4(col*(u_w/16.0), 1.0);
}`;

  /* ---------- 合成：辉光叠加 → 曝光 → 色调映射 → 暗角 / 抖动 ----------
     色调映射取“保色相”与 ACES 两条曲线的折中：前者让高亮的红、蓝、金不跑色，后者给出胶片式的过曝。 */
  const comp_fs = HEAD + `
in vec2 v_uv; out vec4 o;
uniform sampler2D u_scene, u_bloom;
uniform float u_bloomK, u_exposure, u_time;
vec3 aces(vec3 x){ return clamp((x*(2.51*x + 0.03))/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }
vec3 hueKeep(vec3 c){
  float p = max(c.r, max(c.g, c.b)) + 1e-5; vec3 r = c/p;
  float t = (1.0 - exp(-p*1.55))*(p/(p + 0.024));          // 末项压暗底部，保住夜色的黑
  return mix(r, vec3(1.0), smoothstep(2.0, 16.0, p)*0.72)*t;
}
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
void main(){
  vec3 c = texture(u_scene, v_uv).rgb + texture(u_bloom, v_uv).rgb*u_bloomK;
  c *= u_exposure;
  vec2 q = v_uv - 0.5;
  c *= 1.0 - 0.34*pow(length(q)*1.28, 2.6);
  c = mix(hueKeep(c*1.05), aces(c), 0.42);
  c = pow(c, vec3(1.0/2.2));
  c = mix(c, c*c*(3.0 - 2.0*c), 0.28);
  c += (hash(gl_FragCoord.xy + fract(u_time)*61.0) - 0.5)/200.0;
  o = vec4(c, 1.0);
}`;

  return { tri_vs, noise_fs, sky_fs, world_vs, world_fs, beam_vs, beam_fs, water_vs, water_fs, smoke_vs, smoke_fs, part_vs, part_fs, down_fs, up_fs, comp_fs };
})();
