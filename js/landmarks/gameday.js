// Game day at Ross-Ade: a live Purdue vs Indiana football game inside the bowl (all procedural, no assets).
//  * fans: tens of thousands seated on the real rossAde.js rows (both bowls + south stand), black/gold with an Indiana
//    crimson/white visitor block, student section always on its feet. A few InstancedMeshes (one per stand, so frustum
//    culling works) animated entirely in the vertex shader on uTime: sit/stand, clap, arms up, jumping on big plays, the
//    wave rippling around the bowl. Shuffled instance order => mesh.count thins the crowd uniformly with distance.
//  * field people (players 11 v 11, sideline teams, coaches with headsets, 7 officials, chain crew, cheerleaders with
//    stunts, the Golden Girl, the Purdue All-American Marching Band + drum major + Golden Silks): ONE InstancedMesh with
//    a skinned-by-part body whose accessories (helmet, shako + plume, cap, headset, instruments, pompoms, baton, flag,
//    chain pole...) are switched per instance by a bit mask; limbs are posed in the vertex shader from a per-instance
//    (mode, phase, amp, param) vector written by the CPU play simulation.
//  * play loop: huddle -> line up -> set -> snap -> pass (drop, routes, throw arc, catch) / run (handoff, hole) / punt
//    -> pursuit -> tackle (fall) -> whistle -> spot, downs, chains. Purdue drives to touchdowns (crowd eruption, band +
//    cheer burst, then a band show on the field that forms a Block P), Indiana goes three-and-out and punts.
//  * crowd variety: build, skin, hair, caps / knit beanies, jackets, a gold student block, face paint, painted chests
//    spelling P-U-R-D-U-E-! in the student front rows, and props in hand (gameday_props.js): pompoms, hand flags, big
//    P flags, signs, phones (flashlights at night). The student section bounces on the band's beat; everyone jumps on
//    touchdowns and big third-down stops, and the stands shake under you (small camera rumble) when you're in them.
//  * after Purdue touchdowns: flag runners sprint the end zone with big flags, gold smoke cannons + spark gerbs,
//    confetti over the student section, the Boilermaker Special (parked on the north apron) whistles and steams.
//  * sound (gameday_audio.js): a full layered stadium mix — crowd beds, chants, claps, stomps, boos, PA, drumline,
//    an original fight-song arrangement — distance and occlusion aware, into ctx.audio.sfx.
// Built lazily when the player/camera comes within ~600 m; CPU simulation only within ~350 m.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rossAdeFrame, rossAdeLayout } from './rossAde.js';
import { createBoilermakerSpecial } from './boilermakerSpecial.js';
import { createStadiumAudio } from './gameday_audio.js';
import { propAtlas, propGeometries, createPropMaterial, createFieldFlags, createPyro } from './gameday_props.js';

const YD = 0.9144, GOAL = 45.72, SIDE = 24.38, HASH = 6.1, FY = 0.05;
const BUILD_R = 600, HIDE_R = 660, SIM_R = 350;
const TAU = Math.PI * 2;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const turnTo = (a, b, k) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * Math.min(1, k); };
const yawOf = (dx, dz) => Math.atan2(dx, dz); // local +z faces (dx, dz)
const ease = (u, v, dt, up, dn) => { u.value += (v - u.value) * Math.min(1, dt * (v > u.value ? up : dn)); };

// =====================================================================================================  GLSL
const FAN_GLSL = /* glsl */`
attribute float aPart; attribute float aSlot; attribute vec4 iFan; attribute vec4 iFan2;
uniform float uTime; uniform float uHome; uniform float uAway; uniform float uJump; uniform float uWaveOn; uniform float uWavePos;
uniform float uBounce; uniform float uBeatPh; uniform float uPhones; uniform float uNightF;
float fanPhone = 0.0;
vec3 fRX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c + v.z * s, -v.y * s + v.z * c); }
vec3 fRZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
// iFan = (seed, team 0 home / 1 away / 2 student, wave position, cap); iFan2 = (prop, paint, prop variant | letter, stand bias)
void fanPose(inout vec3 p, inout vec3 n) {
  float sd = iFan.x, team = iFan.y, w = iFan.z, cap = iFan.w;
  float prop = iFan2.x, standy = iFan2.w;
  float r1 = fract(sd * 17.31 + 0.13), r2 = fract(sd * 53.71 + 0.37), r3 = fract(sd * 91.13 + 0.71), r4 = fract(sd * 7.77 + 0.53);
  float away = step(0.5, team) * step(team, 1.5), stu = step(1.5, team);
  float t = uTime;
  float ex = mix(uHome, uAway, away);
  ex = clamp(ex + 0.1 * sin(w * 31.0 + t * 0.23 + r4 * 2.0) + (r1 - 0.5) * 0.16 + stu * 0.12, 0.0, 1.0);
  float dw = abs(w - uWavePos); dw = min(dw, 1.0 - dw);
  float wave = uWaveOn * exp(-dw * dw * 2600.0) * step(0.08, r3);
  float stand = max(stu, smoothstep(0.18 + r1 * 0.4, 0.28 + r1 * 0.4, ex));
  stand = max(stand, step(0.8, standy) * smoothstep(0.1, 0.3, ex));   // some fans stand all game
  stand = max(stand, smoothstep(0.2, 0.7, wave));
  if (prop > 2.5 && prop < 3.5) stand = 1.0;
  float clap = smoothstep(0.28 + r2 * 0.22, 0.36 + r2 * 0.22, ex) * (1.0 - smoothstep(0.62 + r3 * 0.2, 0.7 + r3 * 0.2, ex));
  float up = max(smoothstep(0.62 + r3 * 0.2, 0.7 + r3 * 0.2, ex), smoothstep(0.3, 0.8, wave));
  float cl = sin(t * (11.0 + r4 * 4.0) + r1 * 6.283);
  float pump = sin(t * (6.0 + r2 * 3.0) + r3 * 6.283);
  float fl = mix(mix(0.5, 0.1, stand), 1.3, clap);
  float flL = fl, flR = fl;
  float abC = mix(0.06, -0.2 + 0.14 * cl, clap);
  float upA = 2.8 + 0.2 * pump;
  flL = mix(flL, upA, up); flR = mix(flR, mix(upA, 2.5 + 0.45 * pump, step(0.55, r4)), up);
  float ab = mix(abC, 0.32 + 0.1 * pump, up);
  float abL = ab, abR = ab;
  float gest = step(0.94, fract(r2 * 13.0 + floor(t * 0.15 + r1 * 7.0) * 0.618)) * (1.0 - up);
  flR = mix(flR, 2.6 + 0.3 * sin(t * 9.0 + r1 * 5.0), gest);
  // ---- whatever is in their hands
  if (prop > 0.5) {
    if (prop < 1.5) {          // pompoms: always going in the student section, overhead on big moments
      float act = max(0.55 * stu + 0.25, smoothstep(0.3, 0.55, ex));
      float sh = sin(t * 17.0 + r1 * 6.283), hi = smoothstep(0.45, 0.7, ex + 0.25 * sin(t * 0.9 + r2 * 6.283));
      flL = mix(flL, mix(1.0 + 0.3 * sh, 2.75 + 0.18 * sh, hi), act); flR = mix(flR, mix(1.0 - 0.3 * sh, 2.75 - 0.18 * sh, hi), act);
      abL = mix(abL, 0.3 + 0.18 * sh, act); abR = mix(abR, 0.3 - 0.18 * sh, act);
    } else if (prop < 2.5) {   // hand flag waved overhead
      float act = max(0.4, smoothstep(0.25, 0.6, ex));
      float sw = sin(t * (3.2 + r2) + r1 * 6.283);
      flR = mix(flR, 2.65 + 0.12 * sw, act); abR = mix(abR, 0.1 + 0.5 * sw, act);
    } else if (prop < 3.5) {   // big flag on a pole: slow, wide arcs
      float sw = sin(t * (1.3 + 0.3 * r2) + r1 * 6.283);
      flL = 2.5; flR = 2.75; abR = 0.05 + 0.6 * sw; abL = -abR;
    } else if (prop < 4.5) {   // sign: held up on big moments, and now and then
      float act = max(smoothstep(0.35, 0.55, ex), step(0.62, fract(t * 0.04 + r1)));
      flL = mix(flL, 2.8, act); flR = mix(flR, 2.8, act); abL = mix(abL, 0.0, act); abR = mix(abR, 0.0, act);
    } else {                   // phone: filming big plays; flashlights swaying at night
      fanPhone = max(step(r2, uPhones), step(0.72, ex) * step(0.45, r3));
      float sway = sin(t * 1.4 + r1 * 6.283);
      flR = mix(flR, 2.45, fanPhone); abR = mix(abR, -0.05 + 0.35 * sway * uNightF, fanPhone);
    }
  }
  float sit = 1.0 - stand;
  // student section bounces together on the band's beat; everyone jumps on big plays (students in sync)
  float jph = mix(t * (8.0 + r3 * 2.0) + r1 * 6.283, uBeatPh * 0.5 + r1 * 0.35, stu);
  float jump = uJump * step(0.3 - 0.3 * stu, r2) * max(0.0, sin(jph)) * 0.26 * stand
             + stu * (0.04 + 0.11 * uBounce) * max(0.0, sin(uBeatPh + r1 * 0.4)) * (0.3 + ex);
  vec3 q = p, m = n;
  if (aPart < 1.5) { vec3 hip = vec3(0.0, 0.88, 0.0); float th = sit * 1.5708; q = fRX(q - hip, th) + hip; m = fRX(m, th); }
  else if (aPart > 3.5) {
    bool L = aPart < 4.5;
    vec3 sh = vec3(L ? 0.265 : -0.265, 1.40, 0.0);
    float f_ = L ? flL : flR, a_ = L ? abL : -abR;
    q = fRX(fRZ(q - sh, a_), f_) + sh; m = fRX(fRZ(m, a_), f_);
  } else if (aPart > 2.5 && cap > 4.5 && q.y > 1.6) { q.y += 0.055; q.xz *= 1.07; }   // knit beanie crown
  if (aPart > 1.5) { vec3 piv = vec3(0.0, 0.88, 0.0); float lean = 0.1 * stand * clap + 0.05 * sit; q = fRX(q - piv, -lean) + piv; m = fRX(m, -lean); }
  q += vec3(0.0, -0.46 * sit + jump, -0.38 * sit);
  p = q; n = m;
}
`;
const FAN_VARY = /* glsl */`
varying vec3 vFanP; varying vec4 vFanK; varying vec3 vSkin; varying vec3 vHair; varying float vLong;
`;
const FAN_COLOR = /* glsl */`
  {
    float sd = iFan.x;
    float r1 = fract(sd * 17.31 + 0.13), r2 = fract(sd * 53.71 + 0.37), r3 = fract(sd * 91.13 + 0.71), r4 = fract(sd * 7.77 + 0.53);
    float k1 = fract(sd * 3.91 + 0.21), h = fract(sd * 5.31 + 0.4), pj = fract(sd * 2.71 + 0.9);
    vec3 skin = k1 < 0.14 ? vec3(0.8, 0.55, 0.43) : k1 < 0.3 ? vec3(0.7, 0.46, 0.33) : k1 < 0.44 ? vec3(0.6, 0.38, 0.26) : k1 < 0.56 ? vec3(0.5, 0.31, 0.2)
              : k1 < 0.68 ? vec3(0.38, 0.22, 0.13) : k1 < 0.8 ? vec3(0.26, 0.15, 0.09) : k1 < 0.88 ? vec3(0.14, 0.075, 0.045) : vec3(0.86, 0.62, 0.5);
    vec3 pants = pj < 0.42 ? vec3(0.07, 0.11, 0.2) : pj < 0.52 ? vec3(0.16, 0.24, 0.38) : pj < 0.74 ? vec3(0.015) : pj < 0.86 ? vec3(0.4, 0.33, 0.21) : vec3(0.14);
    vec3 hair = h < 0.32 ? vec3(0.01, 0.008, 0.006) : h < 0.6 ? vec3(0.05, 0.025, 0.012) : h < 0.76 ? vec3(0.17, 0.09, 0.035)
              : h < 0.86 ? vec3(0.52, 0.38, 0.17) : h < 0.92 ? vec3(0.36, 0.1, 0.03) : vec3(0.42, 0.4, 0.38);
    float cap = iFan.w;
    vec3 capC = cap < 1.5 ? vec3(0.6, 0.45, 0.2) : cap < 2.5 ? vec3(0.012) : cap < 3.5 ? vec3(0.8) : cap < 4.5 ? vec3(0.32, 0.0, 0.0)
              : cap < 5.5 ? vec3(0.7, 0.5, 0.12) : cap < 6.5 ? vec3(0.02) : vec3(0.25);
    if (cap > 0.5) hair = capC;
    #ifdef USE_INSTANCING_COLOR
      vec3 shirt = instanceColor;
    #else
      vec3 shirt = vec3(0.3);
    #endif
    float paint = iFan2.y;
    float sl = aSlot; vec3 c_;
    if (sl < 0.5) c_ = pants;
    else if (sl < 1.5) c_ = shirt;
    else if (sl < 2.5) c_ = skin;
    else if (sl < 3.5) c_ = hair;
    else c_ = (paint > 2.5 || r4 > 0.8) ? skin : shirt;   // sleeves (it is football season) or bare arms
    vColor = c_;
    vFanP = position; vFanK = vec4(aSlot, paint, iFan2.z, step(0.5, iFan.y) * step(iFan.y, 1.5)); vSkin = skin; vHair = hair;
    vLong = (cap < 0.5 && r2 < 0.38) ? 1.0 : 0.0;
  }
`;
// per-fragment head / face paint / painted chests (3x5 bitmap letters spell P-U-R-D-U-E-! across the front row)
const FAN_FRAG = /* glsl */`
  {
    float sl = vFanK.x, paint = vFanK.y, letter = vFanK.z, aw = vFanK.w;
    vec3 P = vFanP;
    vec3 pc1 = aw > 0.5 ? vec3(0.42, 0.01, 0.015) : vec3(0.8, 0.55, 0.1), pc2 = aw > 0.5 ? vec3(0.85) : vec3(0.01);
    if (sl > 1.5 && sl < 3.5) {
      bool hairy = P.y > 1.625 || (P.z < -0.105 && P.y > (vLong > 0.5 ? 1.445 : 1.56)) || (abs(P.x) > 0.095 && P.y > (vLong > 0.5 ? 1.5 : 1.585));
      vec3 c = hairy ? vHair : vSkin;
      if (!hairy && P.z > 0.105) {
        if (paint > 0.5 && paint < 1.5) { float ax = abs(P.x); if (ax > 0.028 && ax < 0.088 && P.y > 1.5 && P.y < 1.566) c = P.y > 1.533 ? pc1 : pc2; }
        else if (paint > 1.5 && paint < 2.5) { if (P.y > 1.47) c = P.x > 0.0 ? pc1 : pc2; }
        else if (paint > 2.5) c = (P.y > 1.555 && P.y < 1.6) ? pc2 : pc1;
        if (abs(abs(P.x) - 0.045) < 0.013 && abs(P.y - 1.578) < 0.01) c = vec3(0.02);   // eyes
      }
      diffuseColor.rgb = c;
    } else if (paint > 2.5 && sl > 0.5 && sl < 1.5) {
      vec3 c = pc1;
      if (P.z > 0.115) {
        vec2 g = vec2((P.x + 0.135) / 0.27 * 3.0, (1.37 - P.y) / 0.38 * 5.0);
        if (g.x >= 0.0 && g.x < 3.0 && g.y >= 0.0 && g.y < 5.0) {
          int li = int(letter + 0.5);
          int code = li == 0 ? 5103 : li == 1 ? 31597 : li == 2 ? 23275 : li == 3 ? 15211 : li == 4 ? 31597 : li == 5 ? 29391 : 8338;
          int b = int(g.y) * 3 + int(g.x);
          if (((code >> b) & 1) == 1) c = pc2;
        }
      }
      diffuseColor.rgb = c;
    }
  }
`;

const PPL_GLSL = /* glsl */`
attribute float aPart; attribute float aSlot; attribute float aBit;
attribute vec4 iCol0; attribute vec4 iCol1; attribute vec4 iCol2; attribute vec4 iAnim;
uniform float uTime;
varying float vStripe; varying float vLX; varying vec2 vRM; varying float vSpark;
vec3 qRX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c + v.z * s, -v.y * s + v.z * c); }
vec3 qRY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
vec3 qRZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
float qBit(float m, float b) { return mod(floor((m + 0.5) / exp2(b)), 2.0); }
void personPose(inout vec3 p, inout vec3 n) {
  if (aBit > -0.5 && qBit(iCol1.w, aBit) < 0.5) { p = vec3(0.0); n = vec3(0.0, 1.0, 0.0); return; }
  float kind = iCol0.w, sub = floor(iCol2.w + 0.001), sd = fract(iCol2.w);
  float mode = iAnim.x, ph = iAnim.y, amp = iAnim.z, prm = iAnim.w;
  float t = uTime + sd * 41.0, tg = uTime;
  float thL = 0.0, thR = 0.0, knL = 0.03, knR = 0.03, lgL = 0.02, lgR = 0.02;
  float shL = 0.06, shR = 0.06, aL = 0.1, aR = 0.1, elL = 0.18, elR = 0.18;
  float lean = 0.0, twist = 0.0, nod = 0.0, hy = 0.0, dy = 0.0, itilt = 0.0, spin = 0.0, air = 0.0;
  int M = int(mode + 0.5);
  if (M == 0) {                                   // idle stand (prm 1: arms crossed)
    float s1 = sin(t * 1.1);
    shL = 0.05 + 0.04 * s1; shR = 0.05 - 0.04 * s1; hy = 0.4 * sin(t * 0.31);
    thL = 0.04 + 0.04 * s1; knL = 0.08 + 0.08 * s1;
    if (prm > 0.5) { shL = 0.8; shR = 0.8; elL = 2.2; elR = 2.2; aL = -0.4; aR = -0.4; }
  } else if (M == 1 || M == 5 || M == 15) {       // gait (5 carrying the ball, 15 reaching for a catch)
    float f = ph * 6.2831853, a = amp;
    float sw = mix(0.4, 0.95, a);
    thL = sw * sin(f); thR = -thL;
    knL = 0.08 + mix(0.5, 1.6, a) * max(0.0, cos(f));
    knR = 0.08 + mix(0.5, 1.6, a) * max(0.0, -cos(f));
    float as_ = mix(0.35, 0.9, a);
    shL = -as_ * sin(f) + 0.1 * a; shR = as_ * sin(f) + 0.1 * a;
    elL = mix(0.3, 1.5, a); elR = elL;
    lean = mix(0.04, 0.3, a);
    dy = mix(0.012, 0.045, a) * abs(sin(f));
    if (M == 5) { shR = 0.3; aR = 0.0; elR = 1.95; }
    if (M == 15) { shL = 2.35; shR = 2.35; elL = 0.35; elR = 0.35; aL = 0.12; aR = 0.12; }
  } else if (M == 2) {                            // stances: 0 three-point, 1 two-point, 2 shotgun QB
    if (prm < 0.5) { thL = 1.1; thR = 1.4; knL = 1.7; knR = 1.85; lean = 1.15; shR = 1.25; elR = 0.0; aR = 0.0; shL = 0.95; elL = 0.9; aL = -0.1; }
    else if (prm < 1.5) { thL = 0.55; thR = 0.6; knL = 0.85; knR = 0.9; lean = 0.5; shL = 0.55; shR = 0.55; elL = 0.55; elR = 0.55; }
    else { thL = 0.3; thR = 0.3; knL = 0.45; knR = 0.45; lean = 0.2; shL = 1.0; shR = 1.0; elL = 1.3; elR = 1.3; aL = -0.15; aR = -0.15; }
  } else if (M == 3) {                            // engaged block
    float c = sin(t * 16.0);
    lean = 0.55; thL = 0.75 + 0.1 * c; knL = 1.0; thR = -0.15 - 0.1 * c; knR = 0.35;
    shL = 1.45 + 0.08 * sin(t * 9.0); shR = 1.45 - 0.08 * sin(t * 9.0); elL = 0.45; elR = 0.45; aL = -0.12; aR = -0.12;
  } else if (M == 4) {                            // QB: hold (prm 0) / throw (prm 0..1)
    float u = prm;
    shL = 1.25; elL = 0.5; aL = 0.0;
    if (u < 0.02) { shR = 0.9; elR = 1.7; aR = 0.1; shL = 0.9; elL = 1.6; aL = -0.05; }
    else if (u < 0.45) { float k = u / 0.45; shR = mix(0.9, 3.4, k); aR = mix(0.1, 0.55, k); elR = mix(1.7, 1.9, k); twist = -0.6 * k; thL = 0.3 * k; knR = 0.3 * k; }
    else { float k = clamp((u - 0.45) / 0.4, 0.0, 1.0); shR = mix(3.4, 1.0, smoothstep(0.0, 0.7, k)); aR = mix(0.55, 0.15, k); elR = mix(1.9, 0.2, smoothstep(0.0, 0.6, k)); twist = mix(-0.6, 0.5, smoothstep(0.0, 0.6, k)); lean = 0.25 * k; thL = 0.4; knL = 0.3; thR = -0.3 * k; }
  } else if (M == 6) {                            // celebrate: jump, arms up
    float j = max(0.0, sin(t * 6.0));
    dy = 0.36 * j; air = step(0.01, j);
    shL = 2.85 + 0.25 * sin(t * 9.0); shR = 2.85 + 0.25 * sin(t * 9.0 + 1.0); aL = 0.35; aR = 0.35; elL = 0.2; elR = 0.2;
    thL = 0.15 * j; thR = 0.1 * j;
  } else if (M == 7) {                            // marching band
    float f = ph * 6.2831853;
    if (amp < 0.5) { thL = 1.0 * max(0.0, sin(f)); thR = 1.0 * max(0.0, -sin(f)); knL = thL * 1.7; knR = thR * 1.7; dy = 0.02 * abs(sin(f)); }
    else { thL = 0.55 * sin(f); thR = -thL; knL = 0.05 + 0.3 * max(0.0, cos(f)); knR = 0.05 + 0.3 * max(0.0, -cos(f)); dy = 0.015 * abs(cos(f)); }
    float play = prm;
    if (kind > 3.5 && kind < 4.5) {               // drum major: mace pump, strut
      shR = 1.2 + 1.3 * play * (0.5 + 0.5 * sin(f)); elR = 0.6; aR = 0.15;
      shL = 0.8; elL = 2.2; aL = -0.4; lean = -0.12;
    } else if (kind > 5.5 && kind < 6.5) {        // Golden Girl with the band
      shR = 1.5 + 0.5 * sin(tg * 5.0); elR = 0.4; aR = 0.3; spin = tg * 15.0; shL = 2.5; aL = 0.7; elL = 0.2;
    } else if (kind > 7.5) {                      // Golden Silks: flag swings
      float w_ = sin(tg * 2.6 + sd * 0.5);
      shR = 1.9 + 1.0 * w_ * play; aR = 0.05; elR = 0.5; shL = 1.6 + 1.0 * w_ * play; aL = -0.25; elL = 0.6;
    } else if (sub < 3.5) {                       // horns (trombone slide arm for sub 3)
      shL = mix(0.45, 1.3, play); shR = shL; elL = mix(1.1, 1.75, play); elR = elL; aL = -0.12; aR = -0.12;
      itilt = mix(-1.0, 0.05 * sin(tg * 2.2), play);
      if (sub > 2.5) { shR = mix(0.45, 1.25 + 0.2 * sin(tg * 4.4), play); elR = mix(1.1, 0.5, play); }
    } else if (sub < 5.5) {                       // snare / bass drum sticks
      shL = 0.6; shR = 0.6; aL = -0.1; aR = -0.1;
      elL = 1.15 + play * 0.4 * max(0.0, sin(tg * 15.7)); elR = 1.15 + play * 0.4 * max(0.0, -sin(tg * 15.7));
    } else {                                      // sousaphone
      shL = 1.0; elL = 1.6; aL = -0.25; shR = 0.5; elR = 1.2;
    }
  } else if (M == 8) {                            // cheer routines (synchronised on global time)
    float r = floor(prm + 0.001);
    if (r < 0.5) {
      float b = mod(floor(tg * 2.2), 4.0); float s_ = 0.15 * sin(tg * 31.0);
      if (b < 0.5) { shL = 2.6; shR = 2.6; aL = 0.55; aR = 0.55; }
      else if (b < 1.5) { shL = 0.35; shR = 0.35; aL = 0.65; aR = 0.65; }
      else if (b < 2.5) { shL = 0.0; shR = 0.0; aL = 1.5; aR = 1.5; }
      else { shR = 3.05; aR = 0.1; shL = 0.8; elL = 2.2; aL = -0.4; }
      elL += s_; elR -= s_;
      thL = 0.12 * max(0.0, sin(tg * 4.4)); knL = thL * 2.0;
    } else if (r < 1.5) {
      float c = fract(tg * 0.55);
      if (c < 0.25) { float k = sin(c / 0.25 * 3.14159); thL = 0.5 * k; thR = thL; knL = 0.9 * k; knR = knL; shL = 2.7; shR = 2.7; aL = 0.4; aR = 0.4; }
      else if (c < 0.62) { float h = sin((c - 0.25) / 0.37 * 3.14159); dy = 0.7 * h; air = 1.0; lgL = 1.35 * h; lgR = lgL; thL = 1.1 * h; thR = thL; shL = 0.1; shR = 0.1; aL = 1.5 * h + 0.1; aR = aL; lean = 0.25 * h; }
      else { float k = 1.0 - (c - 0.62) / 0.38; shL = 2.7 * k; shR = shL; aL = 0.4; aR = 0.4; }
    } else if (r < 2.5) {                         // flyer (CPU lifts her)
      shL = 2.75; shR = 2.75; aL = 0.5; aR = 0.5; elL = 0.05; elR = 0.05; thL = 0.85; knL = 2.0; lgL = 0.25; air = 1.0;
    } else if (r < 3.5) {                         // base, arms up under the flyer
      shL = 2.95; shR = 2.95; aL = 0.1; aR = 0.1; elL = 0.4; elR = 0.4; thL = 0.35; thR = 0.35; knL = 0.55; knR = 0.55; lgL = 0.15; lgR = 0.15;
    } else if (r < 4.5) {                         // Golden Girl baton twirl
      shR = 1.5 + 0.45 * sin(tg * 4.0); elR = 0.4; aR = 0.25; spin = tg * 15.0; shL = 2.6; aL = 0.7; elL = 0.15;
      thL = 0.25 * max(0.0, sin(tg * 2.0)); knL = thL * 1.5;
    } else {                                      // clap
      shL = 1.25; shR = 1.25; elL = 0.85; elR = 0.85; aL = -0.26 + 0.16 * sin(tg * 12.0); aR = aL;
    }
  } else if (M == 9) { shL = 3.08; shR = 3.08; aL = 0.06; aR = 0.06; elL = 0.0; elR = 0.0; }   // touchdown signal
  else if (M == 10) { lean = 0.75; thL = 0.35; thR = 0.35; knL = 0.5; knR = 0.5; shL = 1.05; shR = 1.05; aL = 1.05; aR = 1.05; elL = 0.25; elR = 0.25; } // huddle
  else if (M == 11) {                             // coach: arms crossed / hand on headset
    hy = 0.5 * sin(t * 0.4);
    if (prm < 0.5) { shL = 0.8; shR = 0.8; elL = 2.2; elR = 2.2; aL = -0.4; aR = -0.4; }
    else { shR = 0.9; aR = 0.95; elR = 2.5; }
  } else if (M == 12) { shL = 2.4; shR = 2.4; aL = 0.35; aR = 0.35; elL = 0.4; elR = 0.4; thL = 0.15; thR = 0.45; knL = 0.3; knR = 0.7; air = 1.0; } // down
  else if (M == 13) { shL = 1.25; shR = 1.25; elL = 0.85; elR = 0.85; aL = -0.27 + 0.17 * sin(t * 12.0); aR = aL; }  // clap
  else if (M == 14) {                             // punt
    float u = prm; air = 1.0;
    thR = mix(-0.4, 2.1, smoothstep(0.35, 0.65, u)); knR = mix(0.7, 0.0, smoothstep(0.35, 0.6, u));
    aL = 1.1; aR = 1.1; shL = 0.4; shR = 0.4; lean = -0.25 * smoothstep(0.4, 0.7, u);
  } else if (M == 16) { thL = 1.5708; thR = 1.5708; knL = 1.5708; knR = 1.5708; shL = 0.45; shR = 0.45; elL = 0.9; elR = 0.9; hy = 0.4 * sin(t * 0.3); } // sit
  else if (M == 17) { shR = 1.57; elR = 0.0; aR = 0.0; }   // point / spot
  else if (M == 18) {                             // flag runner: running legs, both hands up on the pole
    float f = ph * 6.2831853, a = amp;
    thL = mix(0.25, 0.9, a) * sin(f); thR = -thL;
    knL = 0.08 + mix(0.3, 1.5, a) * max(0.0, cos(f)); knR = 0.08 + mix(0.3, 1.5, a) * max(0.0, -cos(f));
    dy = mix(0.0, 0.04, a) * abs(sin(f)); lean = mix(0.0, 0.18, a);
    shR = 2.45; aR = 0.12; elR = 0.35; shL = 1.75; aL = -0.32; elL = 0.85;
  }
  float hL = (0.43 * cos(thL) + 0.47 * cos(thL - knL)) * cos(lgL);
  float hR = (0.43 * cos(thR) + 0.47 * cos(thR - knR)) * cos(lgR);
  if (air < 0.5) dy += max(hL, hR) - 0.9;          // keep the standing foot on the ground
  vec3 q = p, m = n; float part = aPart;
  if (part > 12.5) { vec3 hp = vec3(-0.25, 0.80, 0.05); q = qRZ(q - hp, spin) + hp; m = qRZ(m, spin); part = 10.0; }
  if (part > 0.5 && part < 4.5) {
    bool L = part < 2.5;
    float th = L ? thL : thR, kn = L ? knL : knR, lg = L ? lgL : -lgR;
    vec3 hip = vec3(L ? 0.11 : -0.11, 0.95, 0.0);
    if (abs(part - 2.0) < 0.1 || abs(part - 4.0) < 0.1) { vec3 kp = vec3(hip.x, 0.52, 0.0); q = qRX(q - kp, -kn) + kp; m = qRX(m, -kn); }
    q = qRX(qRZ(q - hip, lg), th) + hip; m = qRX(qRZ(m, lg), th);
  } else if (part > 6.5 && part < 10.5) {
    bool L = part < 8.5;
    float sh = L ? shL : shR, ab = L ? aL : -aR, el = L ? elL : elR;
    vec3 sp = vec3(L ? 0.25 : -0.25, 1.47, 0.0);
    if (abs(part - 8.0) < 0.1 || abs(part - 10.0) < 0.1) { vec3 ep = vec3(sp.x, 1.17, 0.0); q = qRX(q - ep, el) + ep; m = qRX(m, el); }
    q = qRX(qRZ(q - sp, ab), sh) + sp; m = qRX(qRZ(m, ab), sh);
  } else if (part > 10.5 && part < 11.5) {
    vec3 ip = vec3(0.0, 1.5, 0.05); q = qRX(q - ip, itilt) + ip; m = qRX(m, itilt);
  } else if (part > 5.5 && part < 6.5) {
    vec3 np = vec3(0.0, 1.54, 0.0); q = qRY(qRX(q - np, -nod), hy) + np; m = qRY(qRX(m, -nod), hy);
  }
  if (part > 4.5) { vec3 tp = vec3(0.0, 0.95, 0.0); q = qRY(qRX(q - tp, -lean), twist) + tp; m = qRY(qRX(m, -lean), twist); }
  q.y += dy;
  p = q; n = m;
}
`;
const PPL_COLOR = /* glsl */`
  {
    float kind = iCol0.w, sd = fract(iCol2.w);
    float k1 = fract(sd * 7.31 + 0.1), k2 = fract(sd * 3.17 + 0.3);
    vec3 skin = k1 < 0.2 ? vec3(0.78, 0.52, 0.4) : k1 < 0.4 ? vec3(0.62, 0.39, 0.27) : k1 < 0.6 ? vec3(0.42, 0.25, 0.16) : k1 < 0.8 ? vec3(0.24, 0.13, 0.08) : vec3(0.13, 0.07, 0.045);
    vec3 hair = k2 < 0.45 ? vec3(0.01, 0.008, 0.006) : k2 < 0.75 ? vec3(0.05, 0.025, 0.012) : k2 < 0.9 ? vec3(0.2, 0.1, 0.04) : vec3(0.55, 0.4, 0.18);
    vec3 jersey = iCol0.rgb, pants = iCol1.r < -0.5 ? skin : iCol1.rgb, hat = iCol2.rgb;
    float sl = aSlot; vec3 c_;
    if (sl < 0.5) c_ = color;
    else if (sl < 1.5) c_ = jersey;
    else if (sl < 2.5) c_ = pants;
    else if (sl < 3.5) c_ = skin;
    else if (sl < 4.5) c_ = hat;
    else if (sl < 5.5) c_ = kind < 0.5 ? (dot(jersey, vec3(0.333)) < 0.15 ? vec3(0.012) : vec3(0.75)) : pants;  // socks
    else if (sl < 6.5) c_ = (kind > 4.5 && kind < 6.5) ? vec3(0.8) : vec3(0.015);                                  // shoes
    else if (sl < 7.5) c_ = hair;
    else if (sl < 8.5) c_ = kind < 0.5 ? vec3(0.02) : skin;                                                         // gloves / hands
    else c_ = (kind < 2.5 || (kind > 4.5 && kind < 6.5)) ? skin : jersey;                                         // forearms
    vColor = c_;
    vStripe = (kind > 0.5 && kind < 1.5 && sl > 0.5 && sl < 1.5) ? 1.0 : 0.0;
    vLX = position.x + position.z;
    vSpark = (kind > 5.5 && kind < 6.5 && sl > 0.5 && sl < 1.5) ? 1.0 : 0.0;
    vRM = vec2(0.72, 0.0);
    if (abs(aBit - 4.0) < 0.1 || abs(aBit - 6.0) < 0.1 || abs(aBit - 8.0) < 0.1 || abs(aBit - 14.0) < 0.1 || abs(aBit - 13.0) < 0.1) vRM = vec2(0.28, 0.85);
    if (abs(aBit) < 0.1 && sl > 3.5 && sl < 4.5) vRM = vec2(0.22, 0.35);   // helmet shell
  }
`;

// =====================================================================================================  geometry
function tagGeo(g, part, slot, bit = -1, col = null) {
  g.deleteAttribute('uv');
  g.clearGroups();
  const n = g.attributes.position.count;
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('aSlot', new THREE.Float32BufferAttribute(new Float32Array(n).fill(slot), 1));
  g.setAttribute('aBit', new THREE.Float32BufferAttribute(new Float32Array(n).fill(bit), 1));
  const c = new Float32Array(n * 3); const cc = col ? new THREE.Color(col) : new THREE.Color(1, 1, 1);
  for (let i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

// Fan: 5 boxes (thighs, torso, head, 2 arms) = 28 faces; shins are hidden behind the row in front.
// The index lists the faces that matter at a distance first (userData.coarse of them): the rest are hidden or tiny.
function fanGeometry() {
  const parts = [], fine = [];
  const box = (w, h, d, x, y0, z, part, slot, drop, topSlot = -1, botSlot = -1, fineFaces = []) => {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y0 + h / 2, z);
    const n = g.attributes.position.count;
    const sl = new Float32Array(n).fill(slot);
    if (topSlot >= 0) for (let i = 8; i < 12; i++) sl[i] = topSlot; // +y face vertices
    if (botSlot >= 0) for (let i = 12; i < 16; i++) sl[i] = botSlot; // -y face vertices
    if (drop) { const idx = g.index.array, keep = []; for (let f = 0; f < 6; f++) if (!drop.includes(f)) for (let k = 0; k < 6; k++) keep.push(idx[f * 6 + k]); g.setIndex(keep); }
    for (let f = 0; f < 6; f++) if (!drop || !drop.includes(f)) fine.push(fineFaces.includes(f) ? 1 : 0);
    g.deleteAttribute('uv'); g.clearGroups();
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
    g.setAttribute('aSlot', new THREE.Float32BufferAttribute(sl, 1));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    parts.push(g);
  };
  box(0.34, 0.5, 0.2, 0, 0.38, 0, 1, 0, null, -1, -1, [3, 5]);                 // thighs (bottom face = knees when seated)
  box(0.42, 0.56, 0.24, 0, 0.86, 0, 2, 1, [3]);                // torso
  box(0.2, 0.24, 0.22, 0, 1.44, 0.0, 3, 2, [3], 3);            // head, top = hair / cap
  box(0.1, 0.58, 0.11, 0.265, 0.84, 0, 4, 4, null, -1, 2, [1, 2]);     // left arm (+x), hand end skin
  box(0.1, 0.58, 0.11, -0.265, 0.84, 0, 5, 4, null, -1, 2, [0, 2]);    // right arm
  const g = mergeGeometries(parts, false);
  const src = g.index.array, sorted = [];
  for (const want of [0, 1]) { fine.forEach((v, f) => { if (v === want) for (let k = 0; k < 6; k++) sorted.push(src[f * 6 + k]); }); if (!want) g.userData.coarse = sorted.length; }
  g.setIndex(sorted);
  g.computeBoundingSphere();
  return g;
}

// Field person: standing, facing +z, left = +x, feet at y 0. Accessories carry a bit index (see BIT).
const BIT = { helmet: 0, band: 1, cap: 2, headset: 3, horn: 4, snare: 5, sousa: 6, poms: 7, baton: 8, skirt: 9, flag: 10, plume: 11, hair: 12, pole: 13, bone: 14, bass: 15 };
const HC = { y: 1.672, z: -0.014, r: 0.15, sx: 0.97, sz: 1.13 }; // helmet shell centre / radius / ellipsoid scale
function helmetGeometries() {
  const out = [];
  const indexed = (pos, nrm) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setIndex([...Array(pos.length / 3).keys()]);
    return g;
  };
  const place = (g) => g.scale(HC.sx, 1, HC.sz).translate(0, HC.y, HC.z);
  // shell: keep the dome, sides and back; drop the face window, the chin area and the underside
  {
    const g = place(new THREE.SphereGeometry(HC.r, 22, 16)).toNonIndexed();
    const P = g.attributes.position.array, N = g.attributes.normal.array, pos = [], nrm = [];
    for (let i = 0; i < P.length; i += 9) {
      const cx = (P[i] + P[i + 3] + P[i + 6]) / 3, cy = (P[i + 1] + P[i + 4] + P[i + 7]) / 3, cz = (P[i + 2] + P[i + 5] + P[i + 8]) / 3;
      if (cy < 1.57) continue;                                                     // open underneath
      if (cz > 0.02 && Math.abs(cx) < 0.108 && cy < 1.718) continue;               // face window
      if (cz > 0.075 && cy < 1.615) continue;                                      // jaw / chin open in front
      for (let k = 0; k < 9; k++) { pos.push(P[i + k]); nrm.push(N[i + k]); }
    }
    out.push({ geo: indexed(pos, nrm), slot: 4, col: null });
  }
  // centre stripe over the crown (front part stops at the brow, back part runs down to the nape)
  for (const [ph, th] of [[Math.PI / 2, 1.22], [Math.PI * 1.5, 2.0]]) {
    out.push({ geo: place(new THREE.SphereGeometry(HC.r * 1.012, 2, 12, ph - 0.085, 0.17, 0, th)), slot: 0, col: '#141414' });
  }
  // facemask: bars as tubes along the shell curve, just in front of it
  const bar = (pts, r = 0.0075) => out.push({ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), Math.max(4, pts.length * 3), r, 5, false), slot: 0, col: '#8f9296', fine: true });
  const arc = (y, a0, rr) => { const pts = []; for (let k = 0; k <= 8; k++) { const a = -a0 + 2 * a0 * k / 8; pts.push([Math.sin(a) * HC.r * HC.sx * rr, y, HC.z + Math.cos(a) * HC.r * HC.sz * rr]); } return pts; };
  bar(arc(1.70, 0.78, 1.04));                 // brow bar (fixes the mask to the shell)
  bar(arc(1.627, 0.92, 1.12));                // eye-line bar
  bar(arc(1.575, 0.78, 1.15));                // mouth bar
  const zf = HC.z + HC.r * HC.sz * 1.15;
  bar([[0, 1.565, zf - 0.004], [0, 1.6, zf + 0.004], [0, 1.635, zf - 0.006]]); // centre upright
  for (const sx of [-1, 1]) {                 // side struts from the mouth bar up to the shell at the ear
    const a = 0.86, x0 = Math.sin(a) * HC.r * HC.sx, z0 = HC.z + Math.cos(a) * HC.r * HC.sz;
    bar([[sx * x0 * 1.15, 1.575, z0 * 1.12], [sx * x0 * 1.1, 1.627, z0 * 1.08], [sx * x0 * 1.02, 1.69, z0]]);
  }
  return out;
}
function personGeometry() {
  const L = [];
  const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const S = (r, x, y, z, ws = 10, hs = 8, sx = 1, sy = 1, sz = 1, top = false) => new THREE.SphereGeometry(r, ws, hs, 0, TAU, 0, top ? Math.PI / 2 : Math.PI).scale(sx, sy, sz).translate(x, y, z);
  const C = (rt, rb, h, x, y, z, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y, z);
  const ranges = []; let at = 0; // index range, accessory bit and 'fine' flag of every part (see peopleGeometry)
  const add = (g, part, slot, bit = -1, col = null, fine = false) => { const n = g.index.count; ranges.push({ at, n, bit, fine }); at += n; L.push(tagGeo(g, part, slot, bit, col)); };
  const GOLDC = '#c9a646', BRASS = '#d4af37', SILVER = '#c8ccd0';
  // lower body
  add(B(0.36, 0.2, 0.23, 0, 0.93, 0), 0, 2);
  add(C(0.19, 0.31, 0.24, 0, 0.84, 0, 10), 0, 4, BIT.skirt);
  for (const [sx, th, sh] of [[0.11, 1, 2], [-0.11, 3, 4]]) {
    add(B(0.155, 0.46, 0.17, sx, 0.72, 0), th, 2);
    add(B(0.125, 0.46, 0.135, sx, 0.29, 0), sh, 5);
    add(B(0.11, 0.08, 0.27, sx, 0.04, 0.05), sh, 6);
  }
  // torso
  add(B(0.4, 0.3, 0.24, 0, 1.15, 0), 5, 1);
  add(B(0.45, 0.25, 0.26, 0, 1.4, 0), 5, 1);
  add(B(0.6, 0.15, 0.36, 0, 1.47, 0), 5, 1, BIT.helmet);                     // shoulder pads
  add(B(0.3, 0.36, 0.02, 0, 1.26, 0.135), 5, 0, BIT.band, GOLDC);           // band uniform bib
  add(B(0.06, 0.5, 0.02, 0.09, 1.25, 0.138), 5, 0, BIT.band, '#f2f2f2');    // white cross belt
  add(C(0.02, 0.02, 2.3, -0.33, 1.15, 0.2, 6), 5, 0, BIT.pole, '#111111');   // chain-crew pole
  add(B(0.34, 0.24, 0.04, -0.33, 2.32, 0.2), 5, 0, BIT.pole, '#ff7a1a');
  // head
  add(C(0.06, 0.065, 0.1, 0, 1.56, 0, 8), 6, 3);
  add(S(0.11, 0, 1.665, 0.005, 10, 8, 0.9, 1.08, 1.0), 6, 3);
  add(S(0.118, 0, 1.68, -0.012, 10, 5, 0.92, 1.0, 1.02, true), 6, 7, BIT.hair);
  // football helmet: elongated shell with an open face and bottom, a centre stripe hugging the dome, and a
  // wire facemask cage (bars follow the shell's curve) so the face shows through
  for (const g of helmetGeometries()) add(g.geo, 6, g.slot, BIT.helmet, g.col, g.fine);
  add(C(0.105, 0.115, 0.24, 0, 1.84, 0, 10), 6, 4, BIT.band);               // shako
  add(B(0.18, 0.02, 0.08, 0, 1.73, 0.12), 6, 0, BIT.band, '#0a0a0a');
  add(B(0.08, 0.08, 0.012, 0, 1.85, 0.112), 6, 0, BIT.band, GOLDC);
  add(C(0.045, 0.02, 0.28, 0, 2.08, 0, 6), 6, 0, BIT.band, '#ffffff');       // plume
  add(C(0.055, 0.03, 0.42, 0, 2.3, 0, 6), 6, 0, BIT.plume, '#ffffff');       // drum major's tall plume
  add(S(0.12, 0, 1.7, 0, 10, 5, 1, 0.8, 1.05, true), 6, 4, BIT.cap);        // cap + brim
  add(B(0.2, 0.015, 0.11, 0, 1.715, 0.14), 6, 4, BIT.cap);
  add(new THREE.TorusGeometry(0.125, 0.012, 4, 12, Math.PI).translate(0, 1.67, 0), 6, 0, BIT.headset, '#1a1a1a');
  add(B(0.04, 0.075, 0.075, 0.12, 1.66, 0), 6, 0, BIT.headset, '#1a1a1a');
  add(B(0.04, 0.075, 0.075, -0.12, 1.66, 0), 6, 0, BIT.headset, '#1a1a1a');
  add(B(0.015, 0.015, 0.14, 0.11, 1.6, 0.08), 6, 0, BIT.headset, '#1a1a1a');
  // arms (left +x: parts 7/8, right -x: 9/10)
  for (const [sx, up, lo] of [[0.25, 7, 8], [-0.25, 9, 10]]) {
    add(B(0.115, 0.32, 0.125, sx, 1.31, 0), up, 1);
    add(B(0.095, 0.3, 0.105, sx, 1.01, 0), lo, 9);
    add(B(0.085, 0.1, 0.065, sx, 0.81, 0), lo, 8);
    add(new THREE.SphereGeometry(0.17, 7, 5).translate(sx, 0.76, 0.02), lo, 4, BIT.poms);
  }
  // baton / mace (spins around the right hand), flag (silks)
  add(C(0.014, 0.014, 0.8, 0, 0, 0, 6).rotateZ(Math.PI / 2).translate(-0.25, 0.8, 0.05), 13, 0, BIT.baton, SILVER);
  add(S(0.035, -0.65, 0.8, 0.05, 6, 4), 13, 0, BIT.baton, '#ffffff');
  add(S(0.035, 0.15, 0.8, 0.05, 6, 4), 13, 0, BIT.baton, '#ffffff');
  add(C(0.015, 0.015, 2.0, -0.25, 1.3, 0.05, 6), 10, 0, BIT.flag, SILVER);
  add(B(0.9, 0.62, 0.01, -0.25 - 0.46, 1.98, 0.05), 10, 4, BIT.flag);
  // instruments (part 11 tilts about the shoulder line; worn ones stay level)
  add(C(0.022, 0.022, 0.42, 0, 0, 0, 6).rotateX(Math.PI / 2).translate(0, 1.56, 0.33), 11, 0, BIT.horn, BRASS);
  add(C(0.08, 0.02, 0.14, 0, 0, 0, 10).rotateX(Math.PI / 2).translate(0, 1.56, 0.6), 11, 0, BIT.horn, BRASS);
  add(B(0.06, 0.08, 0.08, 0, 1.52, 0.3), 11, 0, BIT.horn, BRASS);
  add(C(0.018, 0.018, 0.8, 0, 0, 0, 6).rotateX(Math.PI / 2).translate(0.03, 1.5, 0.62), 11, 0, BIT.bone, BRASS);
  add(C(0.018, 0.018, 0.8, 0, 0, 0, 6).rotateX(Math.PI / 2).translate(-0.03, 1.5, 0.62), 11, 0, BIT.bone, BRASS);
  add(C(0.1, 0.02, 0.18, 0, 0, 0, 10).rotateX(Math.PI / 2).translate(0, 1.6, 0.45), 11, 0, BIT.bone, BRASS);
  add(C(0.19, 0.19, 0.18, 0, 1.0, 0.3, 12), 5, 0, BIT.snare, '#f4f4f4');
  add(C(0.196, 0.196, 0.03, 0, 1.09, 0.3, 12), 5, 0, BIT.snare, GOLDC);
  add(C(0.3, 0.3, 0.3, 0, 0, 0, 14).rotateZ(Math.PI / 2).translate(0, 1.1, 0.34), 5, 0, BIT.bass, '#f4f4f4');
  add(C(0.31, 0.31, 0.04, 0, 0, 0, 14).rotateZ(Math.PI / 2).translate(0.15, 1.1, 0.34), 5, 0, BIT.bass, GOLDC);
  add(C(0.31, 0.31, 0.04, 0, 0, 0, 14).rotateZ(Math.PI / 2).translate(-0.15, 1.1, 0.34), 5, 0, BIT.bass, GOLDC);
  add(new THREE.TorusGeometry(0.32, 0.05, 6, 14).rotateX(Math.PI / 2).rotateZ(0.5).translate(0, 1.28, 0), 5, 0, BIT.sousa, SILVER);
  add(C(0.32, 0.08, 0.32, 0, 0, 0, 14).rotateX(Math.PI / 2).translate(0, 2.08, 0.02), 5, 0, BIT.sousa, SILVER);
  const g = mergeGeometries(L, false);
  g.userData.ranges = ranges;
  g.computeBoundingSphere();
  return g;
}
// One field-people mesh per kind of outfit, holding only the parts that outfit can use (the whole wardrobe is ~3,400
// triangles a person). Wire facemask bars sit at the end of the index so distant views and shadows can leave them out.
const OUTFITS = [[BIT.helmet], [BIT.band, BIT.horn, BIT.bone], [BIT.band, BIT.snare, BIT.bass, BIT.sousa, BIT.plume, BIT.baton], [BIT.cap, BIT.headset, BIT.pole], [BIT.hair, BIT.poms, BIT.skirt, BIT.baton, BIT.flag]];
const outfitOf = (mask) => { for (let k = 0; k < OUTFITS.length; k++) if ((mask & ~OUTFITS[k].reduce((m, b) => m | (1 << b), 0)) === 0) return k; return -1; };
function outfitGeometry(full, bits, used) {
  const src = full.index.array, idx = [], g = new THREE.BufferGeometry();
  for (const fine of [false, true]) {
    for (const r of full.userData.ranges) if (r.fine === fine && (r.bit < 0 || (bits.includes(r.bit) && used & (1 << r.bit)))) for (let i = 0; i < r.n; i++) idx.push(src[r.at + i]);
    if (!fine) g.userData.coarse = idx.length;
  }
  g.setIndex(idx);
  for (const k in full.attributes) g.setAttribute(k, full.attributes[k]);
  g.boundingSphere = full.boundingSphere;
  return g;
}

function bigDrumTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#f3efe4'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = '#cfb991'; g.lineWidth = 34; g.beginPath(); g.arc(256, 256, 236, 0, TAU); g.stroke();
  g.strokeStyle = '#111'; g.lineWidth = 8; g.beginPath(); g.arc(256, 256, 214, 0, TAU); g.stroke();
  g.save(); g.translate(256, 230); g.transform(1, 0, -0.28, 1, 0, 0); g.scale(1.25, 1.25);
  g.fillStyle = '#111'; g.beginPath(); g.moveTo(-40, 60); g.lineTo(-40, -60); g.lineTo(18, -60); g.arc(18, -24, 36, -Math.PI / 2, Math.PI / 2); g.lineTo(-6, 12); g.lineTo(-6, 60); g.closePath(); g.fill();
  g.fillStyle = '#cfb991'; g.beginPath(); g.arc(14, -24, 13, 0, TAU); g.fill(); g.restore();
  g.fillStyle = '#111'; g.font = '900 52px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('PURDUE', 256, 380);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// letter "P" filled with n points: u right 0..1, v up 0..1.4
function letterP(n) {
  const inside = (u, v) => {
    const stem = u >= 0 && u <= 0.32 && v >= 0 && v <= 1.4;
    const cx = 0.6, cy = 1.0;
    const bowl = v >= 0.6 && v <= 1.4 && (u <= cx || (u - cx) ** 2 + (v - cy) ** 2 <= 0.16);
    const hole = v > 0.86 && v < 1.14 && ((u > 0.32 && u <= cx) || (u > cx && (u - cx) ** 2 + (v - cy) ** 2 <= 0.0196));
    return stem || (bowl && !hole);
  };
  let g = 0.2, pts = [];
  for (let it = 0; it < 60; it++) {
    pts = [];
    for (let v = g / 2; v < 1.4; v += g) for (let u = g / 2; u < 1.0; u += g) if (inside(u, v)) pts.push([u, v]);
    if (pts.length >= n) break; g *= 0.96;
  }
  const out = []; const step = pts.length / n;
  for (let i = 0; i < n; i++) out.push(pts[Math.min(pts.length - 1, Math.floor(i * step))]);
  return out;
}

// =====================================================================================================  build
export function build(ctx, lm) {
  void lm; // gameday has no anchor of its own: it lives in the Ross-Ade field frame
  const data = ctx.data;
  const { CX, CZ, AF } = rossAdeFrame(data, data.landmarks?.rossAde || null);
  const LAY = rossAdeLayout();
  const group = new THREE.Group(); group.name = 'Gameday';
  group.position.set(CX, 0, CZ); group.rotation.y = -AF; group.visible = false;
  group.updateMatrix(); group.updateMatrixWorld(true);
  let scene = null, warming = null;
  // built behind the loading screen (an ~85 ms freeze if it happens on the walk up to the stadium)
  const prewarm = () => { if (!scene) scene = createScene(ctx, group, LAY); };
  const update = (dt, env) => {
    const cam = env.camera || ctx.camera;
    let d = Math.hypot(cam.position.x - CX, cam.position.z - CZ);
    if (env.player) d = Math.min(d, Math.hypot(env.player.x - CX, env.player.z - CZ));
    if (!scene) {
      if (d > BUILD_R) return;
      prewarm();
      // compile the crowd/band shaders in the background; the game appears once they're ready (no frame stall)
      if (ctx.warmShaders) { warming = ctx.warmShaders(group).then(() => { warming = null; }); }
    }
    if (warming) return;
    if (d > HIDE_R) { if (group.visible) { group.visible = false; scene.audio.mute(); } return; }
    group.visible = true;
    scene.update(Math.min(dt, 0.1), env, d);
  };
  return { group, update, prewarm };
}

function createScene(ctx, group, LAY) {
  const U = {
    uTime: ctx.uniforms.uTime, uNightF: ctx.uniforms.uNight,
    uHome: { value: 0.3 }, uAway: { value: 0.15 }, uJump: { value: 0 }, uWaveOn: { value: 0 }, uWavePos: { value: 0 },
    uBounce: { value: 0 }, uBeatPh: { value: 0 }, uPhones: { value: 0 },
  };
  const nightFrag = (k) => `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uNightF * ${k};`;

  // ------------------------------------------------------------------------------------------- fans
  const fanMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
  fanMat.customProgramCacheKey = () => 'gameday-fans-v2';
  fanMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + FAN_GLSL + FAN_VARY)
      .replace('#include <color_vertex>', FAN_COLOR)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 fP_ = position; fanPose(fP_, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = fP_;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNightF;' + FAN_VARY)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FAN_FRAG)
      .replace('#include <emissivemap_fragment>', nightFrag('0.42'));
  };
  const fanGeo = fanGeometry();
  let fans = null, fansDetail = null;
  const atlas = propAtlas(), propGeo = propGeometries(), propMat = createPropMaterial(U, FAN_GLSL, atlas);
  const buildFans = (detail) => {
    if (fans) {
      for (const m of fans.meshes) { group.remove(m); m.geometry.deleteAttribute('iFan'); m.geometry.deleteAttribute('iFan2'); m.dispose(); }
      for (const m of fans.props) { group.remove(m); m.dispose(); }
    }
    fansDetail = detail;
    const fill = detail === 'high' ? 0.94 : detail === 'med' ? 0.62 : 0.34;
    const r = rng(4242);
    const { bowl, rows, Lstr, Lcur, Ltot, WI, inAisle, srows, sx, zl, zr, zcuts } = LAY;
    const WT = Ltot + 62;
    const lists = [[], [], [], []];
    const NF = 9; // x, y, z, yaw, seed, team, wave pos, painted-chest letter (-1 none), unused
    let lowerRow = 0;
    for (const R of rows) {
      if (!R.seat) continue;
      const dS = R.d0 + 0.12, front = R.lower && lowerRow++ < 4;
      let run = -1; // painted chests in the front rows of the student section spell P-U-R-D-U-E-!
      for (let sig = 0.35; sig < Ltot - 0.3;) {
        const curve = sig > Lstr && sig < Lstr + Lcur;
        const rr = r();
        if (inAisle(sig)) run = -1;
        else if (curve && front && run < 0 && r() < 0.035) run = 0;
        if (!inAisle(sig) && (rr < fill || run >= 0)) {
          const b = bowl(sig, dS);
          // visitors: the south half of the east stand (as in game-day photos), mostly red with some home fans mixed in
          const east = sig >= Lstr + Lcur, away = east && b[0] < -6 && b[0] > -60 && r() < 0.78;
          const stu = curve && R.lower;
          lists[sig < Lstr ? 0 : curve ? 1 : 2].push(b[0], R.y, b[1], Math.atan2(-b[2], -b[3]), r(), away ? 1 : stu ? 2 : 0, sig / WT, stu && run >= 0 ? run : -1, 0);
          if (run >= 0 && ++run > 6) run = -1;
        }
        sig += curve ? 0.5 * WI / (WI + dS) : 0.5;
      }
    }
    for (const R of srows) {
      const x = sx(R.d0 + 0.12), z0 = zl(R.d0) + 0.5, z1 = zr(R.d0) - 0.5;
      for (let z = z0; z < z1; z += 0.5) {
        let aisle = false; for (const c of zcuts) if (Math.abs(z - c) < 0.65) aisle = true;
        if (aisle || r() >= fill) continue;
        lists[3].push(x, R.y, z, Math.PI / 2, r(), 0, (Ltot + (31 - z)) / WT, -1, 0);
      }
    }
    const pal = (arr) => arr.map(([h, w]) => [new THREE.Color(h), w]);
    // game-day photos: black and white, old gold, greys, jackets (it's football season); bright gold is an accent.
    // The student section is a gold block (the free gold student shirts) with black mixed through it.
    const HOME = pal([['#121212', 0.28], ['#ececea', 0.12], ['#c9b37e', 0.15], ['#d2a52a', 0.1], ['#7d8083', 0.07], ['#3a3a3c', 0.08], ['#8a6a3e', 0.03],
      ['#2c3a55', 0.05], ['#5d7896', 0.03], ['#b5302a', 0.02], ['#4d5232', 0.02], ['#a8926a', 0.05]]);
    const STU = pal([['#d9a91c', 0.42], ['#cfb991', 0.18], ['#e6c04a', 0.08], ['#111111', 0.22], ['#efefed', 0.06], ['#5b5d60', 0.04]]);
    const AWAY = pal([['#b3191e', 0.5], ['#8e1015', 0.14], ['#efefed', 0.2], ['#1a1a1a', 0.08], ['#c9b37e', 0.08]]);
    const pick = (P, x) => { for (const [c, w] of P) { if (x < w) return c; x -= w; } return P[0][0]; };
    const season = ctx.uniforms.uSeason?.value ?? 0.75, cold = season < 0.15 || season > 0.86 || (ctx.uniforms.uNight?.value || 0) > 0.5;
    const meshes = [], counts = [], plist = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    // sections of ~1,300 seats, each with its own bounds, so the stands behind you cost nothing
    const sections = [];
    for (const L of lists) {
      const n = L.length / NF, parts = Math.max(1, Math.round(n / 1300)); if (!n) continue;
      const by = Array.from({ length: n }, (_, i) => i).sort((a, b) => L[a * NF + 6] - L[b * NF + 6]);
      for (let s = 0; s < parts; s++) sections.push([L, Uint32Array.from(by.slice(Math.floor(s * n / parts), Math.floor((s + 1) * n / parts)))]);
    }
    for (const [L, order] of sections) {
      const n = order.length;
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
      const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), fanMat, n);
      const M = mesh.instanceMatrix.array, col = new Float32Array(n * 3), fan = new Float32Array(n * 4), fan2 = new Float32Array(n * 4);
      for (let k = 0; k < n; k++) {
        const o = order[k] * NF, x = L[o], y = L[o + 1], z = L[o + 2], yaw = L[o + 3], sd = L[o + 4], team = L[o + 5], w = L[o + 6], letter = L[o + 7];
        // body: height and build vary (some kids), wider people are a bit deeper too
        const kid = r() < 0.05, sc = kid ? 0.74 : 0.9 + r() * 0.16, wx = kid ? 0.95 : 0.88 + 0.36 * r() ** 2, hy = 0.95 + r() * 0.1;
        const c = Math.cos(yaw) * sc, s = Math.sin(yaw) * sc, dz = 0.92 + (wx - 0.88) * 0.6, m = k * 16;
        M[m] = c * wx; M[m + 1] = 0; M[m + 2] = -s * wx; M[m + 3] = 0; M[m + 4] = 0; M[m + 5] = sc * hy; M[m + 6] = 0; M[m + 7] = 0;
        M[m + 8] = s * dz; M[m + 9] = 0; M[m + 10] = c * dz; M[m + 11] = 0; M[m + 12] = x; M[m + 13] = y; M[m + 14] = z; M[m + 15] = 1;
        const cc = pick(team === 1 ? AWAY : team === 2 ? STU : HOME, r());
        col[k * 3] = cc.r; col[k * 3 + 1] = cc.g; col[k * 3 + 2] = cc.b;
        const cr = r();
        fan[k * 4] = sd; fan[k * 4 + 1] = team; fan[k * 4 + 2] = w;
        fan[k * 4 + 3] = team === 1 ? (cr < 0.6 ? 0 : cr < 0.8 ? 4 : cr < 0.9 ? 3 : 6)
          : cold ? (cr < 0.5 ? 0 : cr < 0.66 ? 5 : cr < 0.78 ? 6 : cr < 0.83 ? 7 : cr < 0.92 ? 1 : cr < 0.97 ? 2 : 3)
            : (cr < 0.62 ? 0 : cr < 0.78 ? 1 : cr < 0.9 ? 2 : cr < 0.95 ? 3 : 6);
        // what they carry / paint
        let prop = 0, paint = 0, style = 0;
        const q = r(), q2 = r(), q3 = r();
        if (letter >= 0) { paint = 3; style = letter; fan[k * 4 + 3] = 0; }
        else {
          if (team === 2) prop = q < 0.16 ? 1 : q < 0.22 ? 2 : q < 0.229 ? 3 : q < 0.26 ? 4 : q < 0.33 ? 5 : 0;
          else if (team === 1) prop = q < 0.025 ? 2 : q < 0.04 ? 4 : q < 0.1 ? 5 : 0;
          else prop = q < 0.03 ? 1 : q < 0.055 ? 2 : q < 0.07 ? 4 : q < 0.13 ? 5 : 0;
          style = prop === 2 ? (team === 1 ? 2 : q2 < 0.6 ? 0 : 1) : prop === 3 ? (q2 < 0.6 ? 0 : 1) : prop === 4 ? (team === 1 ? 6 : Math.floor(q2 * 6)) : 0;
          if (q3 < (team === 2 ? 0.3 : team === 1 ? 0.05 : 0.06)) paint = 1 + Math.floor(r() * 2);
        }
        fan2[k * 4] = prop; fan2[k * 4 + 1] = paint; fan2[k * 4 + 2] = style; fan2[k * 4 + 3] = r();
        if (prop) { const P = plist[prop]; P.push(k, meshes.length); }
      }
      mesh.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
      // per-chunk geometry sharing the fan's vertex buffers, plus its own per-instance iFan data
      const g = new THREE.BufferGeometry();
      g.index = fanGeo.index; for (const k in fanGeo.attributes) g.setAttribute(k, fanGeo.attributes[k]);
      g.setAttribute('iFan', new THREE.InstancedBufferAttribute(fan, 4));
      g.setAttribute('iFan2', new THREE.InstancedBufferAttribute(fan2, 4));
      g.boundingSphere = fanGeo.boundingSphere;
      mesh.geometry = g;
      mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 2.5;
      mesh.castShadow = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.name = 'gamedayFans'; mesh.userData.total = n;
      group.add(mesh); meshes.push(mesh); counts.push(n);
    }
    // props: one instanced mesh per kind over the whole bowl, copying the holder's matrix and fan data
    const props = [];
    const S4 = Math.ceil(meshes.length / 4);
    for (const kind of [1, 2, 3, 4, 5]) for (let quarter = 0; quarter < 4; quarter++) {
      const P = [], A = plist[kind];
      for (let i = 0; i < A.length; i += 2) if (Math.floor(A[i + 1] / S4) === quarter) P.push(A[i], A[i + 1]);
      const n = P.length / 2; if (!n) continue;
      const ord = new Uint32Array(n); for (let i = 0; i < n; i++) ord[i] = i;
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = ord[i]; ord[i] = ord[j]; ord[j] = t; }
      const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), propMat, n);
      const M = mesh.instanceMatrix.array, f1 = new Float32Array(n * 4), f2 = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const k = P[ord[i] * 2], src = meshes[P[ord[i] * 2 + 1]], g = src.geometry;
        M.set(src.instanceMatrix.array.subarray(k * 16, k * 16 + 16), i * 16);
        f1.set(g.attributes.iFan.array.subarray(k * 4, k * 4 + 4), i * 4);
        f2.set(g.attributes.iFan2.array.subarray(k * 4, k * 4 + 4), i * 4);
      }
      const g = new THREE.BufferGeometry(), pg = propGeo[kind];
      for (const a in pg.attributes) g.setAttribute(a, pg.attributes[a]);
      g.setAttribute('iFan', new THREE.InstancedBufferAttribute(f1, 4));
      g.setAttribute('iFan2', new THREE.InstancedBufferAttribute(f2, 4));
      g.boundingSphere = pg.boundingSphere;
      mesh.geometry = g; mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 4;
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.name = 'gamedayProps'; mesh.userData.total = n; mesh.userData.kind = kind;
      group.add(mesh); props.push(mesh);
    }
    fans = { meshes, props, total: counts.reduce((a, b) => a + b, 0), propTotal: props.reduce((a, m) => a + m.userData.total, 0) };
  };
  buildFans(ctx.quality?.detail || 'high');

  // ------------------------------------------------------------------------------------------- field people
  const pplMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
  pplMat.customProgramCacheKey = () => 'gameday-people-v1';
  pplMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + PPL_GLSL)
      .replace('#include <color_vertex>', PPL_COLOR)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 pP_ = position; personPose(pP_, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = pP_;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNightF; uniform float uTime; varying float vStripe; varying float vLX; varying vec2 vRM; varying float vSpark;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n if (vStripe > 0.5) diffuseColor.rgb = mix(vec3(0.012), vec3(0.8), step(0.5, fract(vLX * 12.0)));')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = vRM.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = vRM.y;')
      .replace('#include <emissivemap_fragment>', nightFrag('0.5') + `
        if (vSpark > 0.5) { float h_ = fract(sin(dot(floor(vViewPosition.xy * 70.0), vec2(12.9898, 78.233)) + floor(uTime * 9.0)) * 43758.5453); totalEmissiveRadiance += diffuseColor.rgb * step(0.93, h_) * 3.0; }`);
  };
  const pplDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  pplDepth.customProgramCacheKey = () => 'gameday-people-depth-v1';
  pplDepth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + PPL_GLSL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n { vec3 n_ = vec3(0.0, 1.0, 0.0); personPose(transformed, n_); }');
  };

  const R = rng(1887);
  const people = [];
  const C = (h) => new THREE.Color(h);
  const SKIN = { r: -1, g: -1, b: -1 };
  const mask = (...bits) => bits.reduce((m, b) => m | (1 << b), 0);
  const person = (kind, o) => {
    const p = {
      i: people.length, kind, x: o.x || 0, z: o.z || 0, y: 0, yaw: o.yaw || 0, vx: 0, vz: 0, tx: o.x || 0, tz: o.z || 0, fy: o.yaw || 0,
      maxSpd: 1.5, acc: 14, speed: 0, gait: R(), amp: 0, mode: 0, prm: 0, fall: 0, fallT: 0, lock: false, carry: false, reach: false, backpedal: false,
      scale: o.scale || 1, jersey: o.jersey, pants: o.pants, hat: o.hat || C('#111111'), mask: o.mask || 0, sub: o.sub || 0, seed: R(),
      team: o.team ?? -1, role: o.role ?? -1, fx: 0, fz: 0, stumble: 0, wp: new Float32Array(8), wpn: 0, wpi: 0, hx: 0, hz: 0, celebrate: 0,
    };
    people.push(p); return p;
  };
  // teams: 0 Purdue (black jerseys, gold helmets/pants), 1 Indiana (white jerseys, crimson)
  const TEAMC = [
    { jersey: C('#121212'), pants: C('#cfb991'), hat: C('#c2a14f') },
    { jersey: C('#f1f1f1'), pants: C('#8f0d0d'), hat: C('#8a0b0b') },
  ];
  const TEAMS = [[], []];
  for (let t = 0; t < 2; t++) for (let k = 0; k < 11; k++) {
    TEAMS[t].push(person(0, { ...TEAMC[t], mask: mask(BIT.helmet), team: t, role: k, scale: k < 5 ? 1.06 : 0.98 + R() * 0.05, x: (t ? 8 : -8) + k, z: t ? 26.8 : -26.8 }));
  }
  // sideline squads, coaches
  const SIDEL = [[], []], COACH = [[], []];
  for (let t = 0; t < 2; t++) {
    const sg = t === 0 ? -1 : 1;
    for (let k = 0; k < 26; k++) {
      const sit = k >= 20, x = sit ? -18 + (k - 20) * 6.5 + R() : -19 + (k % 10) * 4.2 + (R() - 0.5) * 1.6;
      const z = sit ? sg * 29.55 : sg * (27.7 + Math.floor(k / 10) * 1.0 + R() * 0.3);
      const p = person(0, { ...TEAMC[t], mask: mask(BIT.helmet), team: t, x, z, yaw: sg < 0 ? 0 : Math.PI, scale: 0.98 + R() * 0.07 });
      p.mode = sit ? 16 : (R() < 0.3 ? 13 : 0); p.homeX = x; p.homeZ = z; p.sit = sit; SIDEL[t].push(p);
    }
    const cj = t === 0 ? [C('#141414'), C('#141414'), C('#cfb991')] : [C('#8f0d0d'), C('#f1f1f1'), C('#8f0d0d')];
    for (let k = 0; k < 5; k++) {
      const x = k === 0 ? 0 : [-9, -4, 6, 12][k - 1];
      const p = person(2, { jersey: cj[k % 3 === 2 ? 2 : 0], pants: k % 2 ? C('#b8a77f') : C('#1a1a1a'), hat: t === 0 ? (k % 2 ? C('#cfb991') : C('#111111')) : C('#8f0d0d'), mask: mask(BIT.cap, BIT.headset), x, z: sg * 26.9, yaw: sg < 0 ? 0 : Math.PI });
      p.mode = 11; p.prm = k % 2; p.homeX = x; p.homeZ = sg * 26.9; COACH[t].push(p);
    }
  }
  // officials: R, U, HL, LJ, SJ, FJ, BJ
  const REFS = [];
  for (let k = 0; k < 7; k++) REFS.push(person(1, { jersey: C('#ffffff'), pants: C('#111111'), hat: k === 0 ? C('#f4f4f4') : C('#111111'), mask: mask(BIT.cap), x: -5 + k * 2, z: 0 }));
  // chain crew (east sideline): rear rod, front rod, down box
  const CHAIN = [];
  for (let k = 0; k < 3; k++) CHAIN.push(person(7, { jersey: C('#ff6a13'), pants: C('#111111'), hat: C('#111111'), mask: mask(BIT.pole, BIT.cap), x: k * 9, z: 25.4, yaw: Math.PI }));
  // cheer: Purdue (west sideline, facing the stands) with two stunt groups; Indiana (south apron)
  const CHEER = [];
  const cheerSpots = [[28, 0, 'solo'], [30.5, 0, 'solo'], [33, 0, 'flyer'], [32.45, 0, 'base'], [33.55, 0, 'base'], [33, -0.55, 'spot'], [36.8, 0, 'solo'],
    [41, 0, 'flyer'], [40.45, 0, 'base'], [41.55, 0, 'base'], [41, -0.55, 'spot'], [45, 0, 'solo']];
  for (const [x, dz, role] of cheerSpots) {
    const male = role === 'base' || role === 'spot';
    const p = person(5, { jersey: male ? C('#cfb991') : C('#141414'), pants: male ? C('#141414') : SKIN, hat: C('#cfb991'), mask: male ? mask(BIT.hair) : mask(BIT.poms, BIT.skirt, BIT.hair), x, z: -27.2 - dz, yaw: Math.PI, scale: male ? 1.0 : 0.93 });
    p.crole = role; p.homeX = x; p.homeZ = -27.2 - dz; p.team = 0; CHEER.push(p);
  }
  for (let k = 0; k < 6; k++) {
    const p = person(5, { jersey: C('#990000'), pants: SKIN, hat: C('#eeedeb'), mask: mask(BIT.poms, BIT.skirt, BIT.hair), x: -58.4, z: -21 + k * 2.4, yaw: -Math.PI / 2, scale: 0.93 });
    p.crole = 'solo'; p.homeX = -58.4; p.homeZ = -21 + k * 2.4; p.team = 1; CHEER.push(p);
  }
  // band: 12 files x 10 ranks, drum major, Golden Girl, 8 Golden Silks
  const FILES = 12, RANKS = 10, SP = 1.25;
  const RANK_SUB = [1, 1, 1, 2, 2, 3, 3, 4, 5, 6];
  const SUB_BIT = { 1: BIT.horn, 2: BIT.horn, 3: BIT.bone, 4: BIT.snare, 5: BIT.bass, 6: BIT.sousa };
  const BAND = [];
  for (let j = 0; j < RANKS; j++) for (let i = 0; i < FILES; i++) {
    const sub = RANK_SUB[j];
    const p = person(3, { jersey: C('#121212'), pants: C('#121212'), hat: C('#0e0e0e'), mask: mask(BIT.band, SUB_BIT[sub]), sub, scale: 0.95 + R() * 0.08 });
    p.bf = (RANKS / 2 - j - 0.5) * SP; p.bl = (i - (FILES - 1) / 2) * SP; BAND.push(p);
  }
  const DM = person(4, { jersey: C('#d8b45a'), pants: C('#121212'), hat: C('#0e0e0e'), mask: mask(BIT.band, BIT.plume, BIT.baton), scale: 1.02 });
  DM.bf = RANKS / 2 * SP + 2.6; DM.bl = -1.5;
  const GG = person(6, { jersey: C('#e8b923'), pants: SKIN, hat: C('#e8b923'), mask: mask(BIT.baton, BIT.hair), scale: 0.95 });
  GG.bf = RANKS / 2 * SP + 2.2; GG.bl = 5.5;
  const SILKS = [];
  for (let k = 0; k < 8; k++) {
    const p = person(8, { jersey: C('#cfb991'), pants: C('#121212'), hat: k % 2 ? C('#121212') : C('#cfb991'), mask: mask(BIT.flag, BIT.hair), scale: 0.94 });
    const side = k < 4 ? -1 : 1; p.bf = (1.5 - (k % 4)) * 2.6; p.bl = side * (FILES / 2 * SP + 1.8); SILKS.push(p);
  }
  const BANDALL = [...BAND, DM, GG, ...SILKS];
  // flag runners (spirit squad): big flags across the end zone after Purdue touchdowns
  const RUNNERS = [];
  for (let k = 0; k < 5; k++) {
    const p = person(5, { jersey: k % 2 ? C('#cfb991') : C('#141414'), pants: C('#141414'), hat: C('#cfb991'), mask: mask(BIT.hair), x: 47.5 + k * 1.7, z: -28.4, yaw: 0, scale: 0.98 });
    p.homeX = 47.5 + k * 1.7; p.homeZ = -28.4; p.cell = [4, 13, 14, 5, 15][k]; p.wpi = 0; p.state = 0; p.team = 0; RUNNERS.push(p);
  }
  // Block P targets for the halftime-style show (assigned greedily to the nearest member)
  const PPTS = letterP(BAND.length);

  const N = people.length;
  const pplGeo = personGeometry();
  const pplCrews = OUTFITS.map(() => []);
  for (const p of people) { const k = outfitOf(p.mask); p.crew = pplCrews[k]; p.o = p.crew.length; p.crew.push(p); }
  const a0 = new Float32Array(N * 4), a1 = new Float32Array(N * 4), a2 = new Float32Array(N * 4);
  for (const p of people) {
    const o = p.i * 4;
    a0[o] = p.jersey.r; a0[o + 1] = p.jersey.g; a0[o + 2] = p.jersey.b; a0[o + 3] = p.kind;
    a1[o] = p.pants.r; a1[o + 1] = p.pants.g; a1[o + 2] = p.pants.b; a1[o + 3] = p.mask;
    a2[o] = p.hat.r; a2[o + 1] = p.hat.g; a2[o + 2] = p.hat.b; a2[o + 3] = p.sub + p.seed * 0.98;
  }
  const pplMeshes = [];
  pplCrews.forEach((crew, k) => {
    const n = crew.length; if (!n) return;
    const ig = outfitGeometry(pplGeo, OUTFITS[k], crew.reduce((m, p) => m | p.mask, 0));
    const pick = (src) => { const a = new Float32Array(n * 4); crew.forEach((p, i) => a.set(src.subarray(p.i * 4, p.i * 4 + 4), i * 4)); return new THREE.InstancedBufferAttribute(a, 4); };
    ig.setAttribute('iCol0', pick(a0)); ig.setAttribute('iCol1', pick(a1)); ig.setAttribute('iCol2', pick(a2));
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); anim.setUsage(THREE.DynamicDrawUsage);
    ig.setAttribute('iAnim', anim);
    const m = new THREE.InstancedMesh(ig, pplMat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 115);
    m.castShadow = !!ctx.quality?.shadows; m.receiveShadow = true; m.customDepthMaterial = pplDepth;
    m.name = 'gamedayPeople'; m.matrixAutoUpdate = false; m.updateMatrix();
    const full = ig.index.count, coarse = ig.userData.coarse;
    m.onBeforeShadow = () => ig.setDrawRange(0, coarse);
    m.onAfterShadow = () => ig.setDrawRange(0, m.userData.near ? full : coarse);
    group.add(m); pplMeshes.push(m);
    crew.IM = m.instanceMatrix.array; crew.anim = anim.array; crew.mesh = m; crew.animAttr = anim;
    m.userData.crew = crew; m.userData.full = full; m.userData.coarse = coarse;
  });

  // ------------------------------------------------------------------------------------------- ball, big drum
  const ballMat = new THREE.MeshStandardMaterial({ color: '#6a3519', roughness: 0.55 });
  ballMat.onBeforeCompile = (sh) => { sh.uniforms.uNightF = U.uNightF; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNightF;').replace('#include <emissivemap_fragment>', nightFrag('0.5')); };
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10).scale(0.11, 0.11, 0.18), ballMat);
  ball.castShadow = true; ball.name = 'gamedayBall'; group.add(ball);
  const drum = new THREE.Group(); drum.name = 'Purdue Big Bass Drum';
  {
    const head = new THREE.MeshStandardMaterial({ map: bigDrumTexture(), roughness: 0.6 });
    const shell = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.4, metalness: 0.2 });
    const gold = new THREE.MeshStandardMaterial({ color: '#c9a646', roughness: 0.35, metalness: 0.8 });
    for (const m of [head, shell, gold]) m.onBeforeCompile = (sh) => { sh.uniforms.uNightF = U.uNightF; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNightF;').replace('#include <emissivemap_fragment>', nightFrag('0.45')); };
    const dg = new THREE.CylinderGeometry(1.52, 1.52, 1.15, 40); dg.rotateZ(Math.PI / 2); dg.translate(0, 2.05, 0);
    const dm = new THREE.Mesh(dg, [shell, head, head]); dm.castShadow = true; drum.add(dm);
    const parts = [];
    for (const sx of [-0.6, 0.6]) parts.push(new THREE.TorusGeometry(1.53, 0.05, 6, 40).rotateY(Math.PI / 2).translate(sx, 2.05, 0));
    parts.push(new THREE.BoxGeometry(1.5, 0.14, 2.6).translate(0, 0.45, 0));
    for (const sx of [-0.68, 0.68]) parts.push(new THREE.BoxGeometry(0.1, 1.4, 0.12).translate(sx, 1.1, 0));
    parts.push(new THREE.BoxGeometry(0.06, 0.06, 1.3).translate(0, 1.0, -1.9)); // push bar
    for (const sx of [-0.75, 0.75]) for (const sz of [-1.0, 1.0]) parts.push(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 16).rotateZ(Math.PI / 2).translate(sx, 0.32, sz));
    for (const g of parts) { g.deleteAttribute('uv'); }
    const cm = new THREE.Mesh(mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g), false), gold); cm.castShadow = true; drum.add(cm);
  }
  group.add(drum);
  // the Boilermaker Special, parked on the north apron in the corner (steams and whistles after Purdue scores)
  const special = createBoilermakerSpecial({ detail: 'high' });
  special.position.set(62, FY, 19.5); special.rotation.y = Math.PI; special.name = 'gamedaySpecial';
  group.add(special);
  const stackTop = special.userData.stackTop || new THREE.Vector3(3.65, 4, 0);
  // big field flags carried by the runners, TD pyro / confetti / steam
  const fieldFlags = createFieldFlags(U, atlas, RUNNERS.length);
  group.add(fieldFlags.mesh);
  const pyro = createPyro(U, { ezX: GOAL + 6.5, side: SIDE + 2.6, stuX: LAY.XC, stack: { x: 62 - stackTop.x, y: stackTop.y, z: 19.5 } });
  group.add(pyro.points);

  // ------------------------------------------------------------------------------------------- simulation state
  const audio = createStadiumAudio(ctx);
  const AS = { active: false, vis: 0, lp: 18000, wet: 0.3, stand: 0, inside: true, near: 0, home: 0, away: 0, jump: 0, third: 0, hush: false, bounce: 0,
    beat: 0, band: 'none', bandX: 66, bandZ: 0, ballX: 0, ballZ: 0, crowdClap: 0, phase: 'huddle', purdueBall: true, panOf: null };
  const sfx = (name, k = 1) => audio.event(name, AS, k);
  const G = {
    phase: 'huddle', t: 0, off: 0, dir: 1, los: -GOAL + 35 * YD, bz: 0, down: 1, firstX: -GOAL + 45 * YD, play: null,
    spot: 0, result: '', drivePlays: 0, tdTeam: -1, big: 0, bigTeam: 0, forceBig: false, beat: 0, showT: 0, waveT: 70, clock: 0,
    score: [37, 3], gsec: 3 * 900 + 180, tdFx: 999, // 4th quarter 12:00, Purdue 37 - Indiana 3 (the next touchdown makes it 44-3)
  };
  const play = { type: 'pass', t: 0, gain: 0, carrier: null, refX: 0, refDir: 1, thrown: false, target: null, tThrow: 2.2, complete: true, sack: false,
    hole: 1.5, cx: 0, cz: 0, land: 0, retGain: 0, done: false, flightT: 0, outcomeShown: false, handed: false, side: 1 };
  G.play = play;
  const ballS = { state: 'spot', holder: null, x: 0, y: 0.15, z: 0, sx: 0, sy: 0, sz: 0, ex: 0, ey: 0, ez: 0, t: 0, T: 1, h: 0, vx: 0, vy: 0, vz: 0, onArrive: 0 };
  const OFF = [[-0.35, 0], [-0.45, -1.2], [-0.45, 1.2], [-0.55, -2.4], [-0.55, 2.4], [-4.6, 0], [-4.9, -1.3], [-0.6, 3.7], [-0.5, NaN, -17.5], [-0.5, NaN, 17.5], [-1.3, -8.5]];
  const DEF = [[0.9, -3.3], [0.9, -0.85], [0.9, 0.85], [0.9, 3.3], [4.4, -3.6], [4.9, 0], [4.4, 3.6], [6.5, NaN, -17.5], [6.5, NaN, 17.5], [12, -7], [12, 7]];
  const OL_MATCH = [3, 1, 2, 4];
  const REF_BASE = [[-11, 2.5], [5.5, 0], [0, NaN, -(SIDE + 0.8)], [0, NaN, SIDE + 0.8], [17, NaN, -(SIDE + 0.6)], [17, NaN, SIDE + 0.6], [23, 0]];
  const ROUTES = { go: [30, 0], slant: [2.5, 0, 16, 9], out: [9, 0, 9.5, -9], curl: [11, 0, 9.5, 1.2], post: [10, 0, 30, 9], flat: [1.5, 0, 3, -9], seam: [25, 0.5], dig: [11, 0, 12, 11] };
  const ROUTE_KEYS = Object.keys(ROUTES), SHORT_ROUTES = ['slant', 'out', 'curl', 'flat'];

  const resetFlags = (p) => { p.lock = false; p.carry = false; p.reach = false; p.backpedal = false; p.prm = 0; p.mode = 0; p.fallT = 0; };
  const spot = (p, f, l, absZ) => {
    p.fx = G.los + G.dir * f;
    p.fz = clamp(Number.isNaN(l) ? absZ : G.bz + l, -SIDE + 1.2, SIDE - 1.2);
  };
  const formation = () => {
    const O = TEAMS[G.off], D = TEAMS[1 - G.off], punt = play.type === 'punt';
    for (let k = 0; k < 11; k++) {
      const o = OFF[k]; spot(O[k], o[0], o[1], o[2]);
      if (punt && k === 5) spot(O[k], -13.5, 0);
      if (punt && k === 6) spot(O[k], -5, 0.8);
      const d = DEF[k]; spot(D[k], d[0], d[1], d[2]);
      if (k === 7 || k === 8) D[k].fz = O[k + 1].fz;
    }
    if (punt) {
      play.land = clamp(G.los + G.dir * (38 + R() * 8), -GOAL + 9, GOAL - 9);
      D[9].fx = play.land; D[9].fz = clamp(G.bz + (R() - 0.5) * 8, -15, 15);
      D[10].fx = play.land - G.dir * 9; D[10].fz = D[9].fz * 0.5;
    }
  };
  const choosePlay = () => {
    const purdue = G.off === 0;
    if (!purdue && (G.down >= 4 || G.drivePlays >= 9)) play.type = 'punt';
    else play.type = R() < (purdue ? 0.55 : 0.5) ? 'pass' : 'run';
  };
  const setHuddle = () => {
    G.phase = 'huddle'; G.t = 0;
    formation();
    const O = TEAMS[G.off], D = TEAMS[1 - G.off];
    const hx = G.los - G.dir * 8.5, hz = G.bz;
    for (let k = 0; k < 11; k++) {
      const p = O[k]; resetFlags(p);
      const a = (k / 11) * TAU + 0.3; p.tx = hx + Math.cos(a) * 1.7; p.tz = hz + Math.sin(a) * 1.7; p.hx = hx; p.hz = hz;
      p.maxSpd = 3.2;
      const q = D[k]; resetFlags(q);
      q.tx = G.los + G.dir * (6 + (k % 4) * 1.6 + R() * 0.6); q.tz = G.bz + ((k % 6) - 2.5) * 2.4 + (R() - 0.5); q.maxSpd = 3.0;
      q.fy = yawOf(-G.dir, 0); q.prm = R() < 0.35 ? 1 : 0;
    }
  };

  // ------------------------------------------------------------------------------------------- per-person motion
  const step = (p, dt) => {
    if (p.stumble > 0) p.stumble -= dt;
    const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
    const ms = p.stumble > 0 ? 1.2 : p.maxSpd;
    const want = d < 0.04 ? 0 : Math.min(ms, d * 2.4);
    const wx = d > 1e-4 ? (dx / d) * want : 0, wz = d > 1e-4 ? (dz / d) * want : 0;
    const acc = p.acc * dt; let ax = wx - p.vx, az = wz - p.vz; const al = Math.hypot(ax, az);
    if (al > acc) { ax *= acc / al; az *= acc / al; }
    p.vx += ax; p.vz += az;
    if (p.fall > 0.05) { p.vx *= 0.8; p.vz *= 0.8; }
    p.x += p.vx * dt; p.z += p.vz * dt;
    const sp = Math.hypot(p.vx, p.vz);
    const fwd = Math.sin(p.yaw) * p.vx + Math.cos(p.yaw) * p.vz;
    p.gait += (fwd < -0.2 ? -1 : 1) * sp * dt / (1.3 + 0.13 * sp);
    p.amp = Math.min(1, sp / 8);
    let ty = p.fy;
    if (sp > 0.6 && !p.backpedal) ty = Math.atan2(p.vx, p.vz);
    p.yaw = turnTo(p.yaw, ty, dt * 7);
    p.speed = sp;
    p.fall += clamp((p.fallT ? 1.45 : 0) - p.fall, -dt * 2.2, dt * 4.5);
  };
  const write = (p, mode, ph, amp, prm) => {
    const IM = p.crew.IM, aAnim = p.crew.anim, o = p.o * 16, k = p.scale, c = Math.cos(p.yaw), s = Math.sin(p.yaw), cf = Math.cos(p.fall), sf = Math.sin(p.fall);
    IM[o] = c * k; IM[o + 1] = 0; IM[o + 2] = -s * k; IM[o + 3] = 0;
    IM[o + 4] = s * sf * k; IM[o + 5] = cf * k; IM[o + 6] = c * sf * k; IM[o + 7] = 0;
    IM[o + 8] = s * cf * k; IM[o + 9] = -sf * k; IM[o + 10] = c * cf * k; IM[o + 11] = 0;
    IM[o + 12] = p.x; IM[o + 13] = FY + p.y + 0.13 * sf; IM[o + 14] = p.z; IM[o + 15] = 1;
    const a = p.o * 4; aAnim[a] = mode; aAnim[a + 1] = ph; aAnim[a + 2] = amp; aAnim[a + 3] = prm;
  };
  const writeAuto = (p) => {
    let mode = p.mode;
    if (p.fall > 0.05) mode = 12;
    else if (!p.lock && p.speed > 0.45) mode = p.carry ? 5 : p.reach ? 15 : 1;
    write(p, mode, p.gait, p.amp, p.prm);
  };

  // ------------------------------------------------------------------------------------------- ball
  const throwBall = (sx, sy, sz, ex, ey, ez, T, h, onArrive) => {
    ballS.state = 'flight'; ballS.holder = null; ballS.sx = sx; ballS.sy = sy; ballS.sz = sz; ballS.ex = ex; ballS.ey = ey; ballS.ez = ez;
    ballS.t = 0; ballS.T = T; ballS.h = h; ballS.onArrive = onArrive;
  };
  const handPos = (p) => { // ball carried on the right side
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    ballS.x = p.x + s * 0.16 - c * 0.2; ballS.z = p.z + c * 0.16 + s * 0.2; ballS.y = FY + (p.fall > 0.3 ? 0.35 : 1.08);
  };
  const tmpM = new THREE.Matrix4(), tmpV0 = new THREE.Vector3(), tmpV1 = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
  const updateBall = (dt) => {
    const b = ballS;
    if (b.state === 'held' && b.holder) { handPos(b.holder); ball.rotation.set(0.25, b.holder.yaw, 0); }
    else if (b.state === 'spot') { b.x = G.los; b.z = G.bz; b.y = FY + 0.11; ball.rotation.set(0, G.dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0); }
    else if (b.state === 'flight') {
      b.t += dt; const u = Math.min(1, b.t / b.T);
      const px = b.x, py = b.y, pz = b.z;
      b.x = b.sx + (b.ex - b.sx) * u; b.z = b.sz + (b.ez - b.sz) * u; b.y = b.sy + (b.ey - b.sy) * u + 4 * b.h * u * (1 - u);
      tmpV0.set(px, py, pz); tmpV1.set(b.x, b.y, b.z);
      if (tmpV1.distanceToSquared(tmpV0) > 1e-6) { tmpM.lookAt(tmpV1, tmpV0, UPV); ball.quaternion.setFromRotationMatrix(tmpM); }
      b.vx = (b.x - px) / Math.max(dt, 1e-3); b.vy = (b.y - py) / Math.max(dt, 1e-3); b.vz = (b.z - pz) / Math.max(dt, 1e-3);
      if (u >= 1) { const cb = b.onArrive; b.onArrive = 0; arrive(cb); }
    } else if (b.state === 'ground') {
      b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < FY + 0.1) { b.y = FY + 0.1; b.vy = Math.abs(b.vy) * 0.35; b.vx *= 0.55; b.vz *= 0.55; }
    }
    ball.position.set(b.x, b.y, b.z);
  };

  // ------------------------------------------------------------------------------------------- play logic
  const ARR_SNAP = 1, ARR_PASS = 2, ARR_PUNT = 3;
  const startPlay = () => {
    const purdue = G.off === 0, O = TEAMS[G.off];
    play.t = 0; play.carrier = null; play.thrown = false; play.target = null; play.done = false; play.handed = false;
    play.refX = G.los; play.refDir = G.dir; play.sack = false; play.complete = true;
    const need = (G.firstX - G.los) * G.dir;
    const toGoal = (GOAL - G.los * G.dir);
    let gain;
    if (play.type === 'run') {
      gain = purdue ? (R() < 0.13 ? 18 + R() * 40 : 1 + R() * 8) : -2 + R() * 7;
      play.hole = (R() < 0.5 ? -1 : 1) * (1.2 + R() * 2.6);
      play.side = R() < 0.5 ? -1 : 1;
    } else if (play.type === 'pass') {
      play.sack = R() < (purdue ? (G.down >= 3 ? 0 : 0.05) : 0.1);
      play.complete = R() < (purdue ? (G.down >= 4 ? 1 : 0.74) : 0.45);
      gain = purdue ? (R() < 0.14 ? 28 + R() * 40 : 5 + R() * 15) : 2 + R() * 9;
      play.tThrow = 1.9 + R() * 0.8;
      for (let k = 7; k < 11; k++) { // routes
        const p = O[k], key = k === 7 ? (R() < 0.5 && purdue ? 'seam' : 'flat') : purdue ? ROUTE_KEYS[Math.floor(R() * ROUTE_KEYS.length)] : SHORT_ROUTES[Math.floor(R() * 4)];
        const rt = ROUTES[key], cs = p.fz > G.bz ? -1 : 1;
        p.wpn = rt.length / 2; p.wpi = 0;
        for (let i = 0; i < p.wpn; i++) { p.wp[i * 2] = clamp(p.fx + G.dir * rt[i * 2], -GOAL - 7.5, GOAL + 7.5); p.wp[i * 2 + 1] = clamp(p.fz + cs * rt[i * 2 + 1], -SIDE + 1, SIDE - 1); }
      }
      play.target = O[7 + Math.floor(R() * 4)];
    } else { // punt
      gain = 0; play.retGain = (2 + R() * 12) * YD;
    }
    gain *= YD;
    if (purdue && play.type !== 'punt') {
      if (G.forceBig) { gain = toGoal + 3; play.complete = true; play.sack = false; G.forceBig = false; }
      if (G.down >= 3 && gain < need + 0.5 && R() < (G.down >= 4 ? 1 : 0.85)) gain = need + 0.5 + R() * 3;
    }
    if (!purdue) gain = Math.min(gain, toGoal - 4);
    play.gain = gain;
    for (let k = 0; k < 11; k++) { TEAMS[0][k].lock = false; TEAMS[1][k].lock = false; }
    // snap
    const Cn = O[0], QB = O[5];
    throwBall(G.los, FY + 0.3, G.bz, QB.x + G.dir * 0.3, FY + 1.15, QB.z, play.type === 'punt' ? 0.7 : 0.35, 0.15, ARR_SNAP);
    void Cn;
  };
  const arrive = (code) => {
    const O = TEAMS[G.off];
    if (code === ARR_SNAP) { ballS.state = 'held'; ballS.holder = O[5]; return; }
    if (code === ARR_PASS) {
      const tgt = play.target;
      if (play.complete) { ballS.state = 'held'; ballS.holder = tgt; play.carrier = tgt; play.refX = G.los; if (G.off === 0 && play.gain > 15) bump(0, 0.75, 0.4); }
      else { ballS.state = 'ground'; ballS.vx *= 0.45; ballS.vz *= 0.45; ballS.vy = -2; play.done = true; endPlay(G.los, 'inc'); }
      return;
    }
    if (code === ARR_PUNT) {
      const D = TEAMS[1 - G.off], ret = D[9];
      ballS.state = 'held'; ballS.holder = ret; play.carrier = ret; play.refX = ret.x; play.refDir = -G.dir; play.gain = play.retGain;
    }
  };
  const bump = (team, ex, jump) => { G.big = Math.max(G.big, ex); G.bigTeam = team; G.jump = Math.max(G.jump || 0, jump); };
  const endPlay = (spotX, result) => {
    G.phase = 'dead'; G.t = 0; G.result = result; G.spot = clamp(spotX, -GOAL + 0.9, GOAL - 0.9);
    G.lastGain = result === 'inc' ? 0 : (G.spot - play.refX) * play.refDir;
    sfx('whistle');
    // crowd reaction
    const firstD = result !== 'inc' && (G.spot - G.firstX) * G.dir >= 0;
    if (play.type === 'punt') sfx('cheer', 0.35);
    else if (G.off === 0) {
      if (result === 'inc') sfx('groan', 0.7);
      else if (G.lastGain < -0.5) sfx('groan', 0.9);
      else if (firstD) { sfx('firstdown'); audio.riff(); }
    } else if (firstD) { sfx('groan', 0.5); sfx('boo', 0.7); sfx('awayCheer', 0.9); }
    else if (G.down >= 3) { sfx('cheer', 0.95); bump(0, 0.9, 0.85); }           // third-down stop: the place shakes
    else if (result === 'inc' || G.lastGain < 1) sfx('cheer', 0.4);
  };
  const tackle = (c, d) => {
    c.fallT = 1; d.fallT = 1; d.yaw = Math.atan2(c.x - d.x, c.z - d.z);
    const D = TEAMS[c.team === 0 ? 1 : 0];
    for (const q of D) if (q !== d && Math.hypot(q.x - c.x, q.z - c.z) < 2.2 && R() < 0.5) q.fallT = 1;
    const gainNow = (c.x - play.refX) * play.refDir;
    if (c.team === 0 && gainNow > 14) bump(0, 0.85, 0.6);
    if (c.team === 1 && gainNow < 0) bump(0, 0.85, 0.5);
    if (c.team === 1 && gainNow > 9) bump(1, 0.8, 0.3);
    endPlay(c.x + play.refDir * 0.6, 'tackle');
  };
  const touchdown = (c) => {
    G.tdTeam = c.team; G.phase = 'td'; G.t = 0; G.score[c.team] += 7;
    bump(c.team, 1, 1);
    sfx('whistle'); sfx('td', c.team === 0 ? 1 : 0.3);
    if (c.team === 0) G.tdFx = 0;
  };

  const live = (dt) => {
    const T = play.t, dir = G.dir, los = G.los;
    const O = TEAMS[G.off], D = TEAMS[1 - G.off], QB = O[5], RB = O[6];
    const ty = yawOf(dir, 0), tyD = yawOf(-dir, 0);
    const c = play.carrier;
    // --- offense
    for (let k = 0; k < 5; k++) { // line
      const p = O[k];
      if (play.type === 'punt' && T > 0.9) { p.lock = false; p.maxSpd = 6.5; p.tx = play.land - dir * 6 + (k - 2) * 3; p.tz = (k - 2) * 4; continue; }
      p.lock = T > 0.2 && !c; p.mode = 3; p.backpedal = true; p.fy = ty; p.maxSpd = 2.5;
      p.tx = p.fx + dir * (play.type === 'run' ? Math.min(2.6, 0.5 + T * 0.7) : -Math.min(1.8, T * 1.3)); p.tz = p.fz;
      if (c && T > 2.5) { p.lock = false; p.maxSpd = 4; p.tx = c.x - dir * 4; p.tz = p.fz * 0.5 + c.z * 0.5; }
    }
    // QB / punter
    if (play.type === 'pass') {
      if (!play.thrown) {
        QB.backpedal = true; QB.fy = play.target ? Math.atan2(play.target.x - QB.x, play.target.z - QB.z) * (T > 1.0 ? 1 : 0) + (T > 1.0 ? 0 : ty) : ty;
        QB.tx = QB.fx - dir * 2.4; QB.tz = QB.fz; QB.maxSpd = 4;
        QB.mode = 4; QB.lock = T > 1.0; QB.prm = 0;
        const u0 = play.tThrow - 0.45;
        if (!play.sack && T > u0) QB.prm = clamp((T - u0) / 0.9, 0.02, 1);
        if (!play.sack && T >= play.tThrow && ballS.holder === QB) {
          const tgt = play.target, ft = clamp(Math.hypot(tgt.x - QB.x, tgt.z - QB.z) / 19 + 0.25, 0.6, 2.2);
          // lead the receiver: where he will be after ft (continuing his route direction)
          const lx = clamp(tgt.x + tgt.vx * ft, -GOAL - 8, GOAL + 8), lz = clamp(tgt.z + tgt.vz * ft, -SIDE + 1, SIDE - 1);
          // air yards decide the play: Indiana's deep balls fall incomplete, completions are tackled after some YAC
          const air = (lx - G.los) * dir;
          if (G.off === 1 && air > play.gain + 2 * YD) play.complete = false;
          if (play.complete) play.gain = Math.max(play.gain, air + (G.off === 0 ? 1 + R() * 6 : R() * 2) * YD);
          const miss = play.complete ? 0 : 2.5;
          play.cx = lx + dir * miss; play.cz = lz; play.flightT = ft;
          throwBall(ballS.x, FY + 2.0, ballS.z, play.cx, FY + 1.35, play.cz, ft, Math.max(1.2, ft * ft * 9.8 / 8 * 0.7), ARR_PASS);
          play.thrown = true; play.tThrown = T;
          if (G.off === 0 && air > 16) sfx('ooh', 0.8);
        }
      } else { QB.lock = T < play.tThrown + 0.45; if (QB.lock) QB.prm = clamp((T - (play.tThrow - 0.45)) / 0.9, 0, 1); else { QB.mode = 0; QB.prm = 0; } QB.tx = QB.x; QB.tz = QB.z; }
    } else if (play.type === 'run') {
      const mx = QB.fx + dir * 0.4, mz = QB.fz + play.side * 0.7;
      if (!play.handed) { QB.tx = mx; QB.tz = QB.fz + play.side * 0.3; QB.fy = Math.atan2(0, 0) + yawOf(0, play.side); QB.backpedal = true; QB.maxSpd = 3; QB.mode = 4; QB.prm = 0; QB.lock = true; }
      else { QB.lock = false; QB.backpedal = false; QB.maxSpd = 4; QB.tx = QB.fx - dir * 1.5; QB.tz = QB.fz - play.side * 6; }
      if (!play.handed) {
        RB.tx = mx; RB.tz = mz; RB.maxSpd = 5;
        if (T > 0.75 && ballS.holder === QB) { play.handed = true; ballS.holder = RB; play.carrier = RB; play.refX = G.los; }
      }
    } else { // punt
      QB.backpedal = true; QB.fy = ty; QB.tx = QB.fx; QB.tz = QB.fz;
      if (T > 0.9 && T < 1.9) { QB.mode = 14; QB.lock = true; QB.prm = clamp((T - 0.9) / 0.7, 0, 1); }
      else { QB.mode = 0; QB.lock = false; }
      if (T >= 1.25 && ballS.holder === QB) {
        const ret = D[9];
        throwBall(ballS.x, FY + 1.0, ballS.z, ret.x, FY + 1.5, ret.z, 4.0, 19, ARR_PUNT);
      }
    }
    // backs and receivers
    for (let k = 6; k < 11; k++) {
      const p = O[k];
      if (p === c) continue;
      if (play.type === 'punt') { if (k !== 6 && T > 0.6) { p.maxSpd = 7.2; p.tx = play.land - dir * (k === 8 || k === 9 ? 1 : 5); p.tz = D[9].z + (k - 8) * 2.5; } continue; }
      if (play.type === 'run') {
        if (k === 6) continue;
        p.maxSpd = 5; const cb = k === 8 ? D[7] : k === 9 ? D[8] : D[9 + (k % 2)];
        const dd = Math.hypot(cb.x - p.x, cb.z - p.z);
        if (T < 0.4) { p.tx = p.x; p.tz = p.z; } else if (dd > 1.1) { p.tx = cb.x - dir * 0.8; p.tz = cb.z; p.lock = false; } else { p.lock = true; p.mode = 3; p.fy = yawOf(dir, 0); p.backpedal = true; p.tx = p.x; p.tz = p.z; }
        continue;
      }
      // pass
      if (k === 6) { p.lock = T > 0.8; p.mode = 3; p.backpedal = true; p.fy = ty; p.tx = QB.x + dir * 1.3; p.tz = QB.z + 1.0; p.maxSpd = 4; continue; }
      p.maxSpd = 8; p.reach = false;
      if (play.thrown && p === play.target && ballS.state === 'flight') {
        const rem = Math.max(0.15, play.flightT - (T - play.tThrown));
        p.tx = play.cx - (play.complete ? 0 : dir * 2.5); p.tz = play.cz;
        p.maxSpd = Math.min(9, Math.hypot(p.tx - p.x, p.tz - p.z) / rem + 0.6);
        p.reach = rem < 0.6;
      } else if (T > 0.05) {
        if (p.wpi < p.wpn) {
          p.tx = p.wp[p.wpi * 2]; p.tz = p.wp[p.wpi * 2 + 1];
          if (Math.hypot(p.tx - p.x, p.tz - p.z) < 1.0) p.wpi++;
          if (p.wpi < p.wpn) { p.tx = p.wp[p.wpi * 2]; p.tz = p.wp[p.wpi * 2 + 1]; }
        } else { p.tx = p.x + p.vx * 0.3; p.tz = p.z + p.vz * 0.3; p.maxSpd = 3; }
      }
    }
    // --- defense
    for (let k = 0; k < 11; k++) {
      const p = D[k]; p.backpedal = false; p.lock = false;
      if (play.type === 'punt') {
        if (k === 9) { p.tx = play.land; p.tz = p.fz; p.maxSpd = 3; p.fy = tyD; p.reach = ballS.state === 'flight' && ballS.t > ballS.T - 0.8; if (c === p) p.reach = false; continue; }
        if (!c) { p.maxSpd = 5; p.tx = play.land - dir * (6 + (k % 3) * 3); p.tz = D[9].z + ((k % 5) - 2) * 3.2; p.fy = ty; continue; }
        p.maxSpd = 6; p.tx = c.x + play.refDir * (3 + (k % 3) * 2); p.tz = c.z + ((k % 5) - 2) * 2.5; continue; // block for the returner
      }
      if (c && c.team !== p.team) continue; // handled by pursuit below
      if (k < 4) {
        const o = O[OL_MATCH[k]];
        if (play.sack && k === 0 && T > 1.1) { p.lock = false; p.maxSpd = 7; p.tx = QB.x; p.tz = QB.z; if (Math.hypot(QB.x - p.x, QB.z - p.z) < 0.9 && !play.done) { play.done = true; play.carrier = QB; tackle(QB, p); return; } continue; }
        p.lock = T > 0.2; p.mode = 3; p.backpedal = true; p.fy = tyD; p.maxSpd = 2.6;
        p.tx = o.x + dir * 0.72; p.tz = o.z + (k < 2 ? -0.12 : 0.12);
      } else if (k < 7) {
        p.maxSpd = 5.5;
        if (play.thrown) { p.tx = play.cx; p.tz = play.cz; p.maxSpd = 6.5; } else { p.tx = los + dir * 6.5; p.tz = p.fz * 1.25; p.backpedal = true; p.fy = tyD; }
      } else if (k < 9) {
        const wr = O[k + 1]; p.maxSpd = 7.6;
        if (play.thrown && wr === play.target) { p.tx = play.cx; p.tz = play.cz; p.maxSpd = 8; }
        else { p.tx = wr.x + dir * 1.6; p.tz = wr.z + (wr.z > 0 ? -0.6 : 0.6); }
      } else {
        p.maxSpd = 6.5;
        if (play.thrown) { p.tx = play.cx + dir * 1.5; p.tz = play.cz; p.maxSpd = 7.8; } else { p.tx = los + dir * 15; p.tz = p.fz * 0.8; p.backpedal = true; p.fy = tyD; }
      }
    }
    // --- ball carrier & pursuit
    if (c && !play.done) {
      const cd = play.refDir, Dp = TEAMS[c.team === 0 ? 1 : 0];
      const prog = (c.x - play.refX) * cd;
      const past = prog >= play.gain;
      c.carry = true; c.reach = false; c.lock = false; c.backpedal = false;
      c.maxSpd = past ? 6.2 : 7.6;
      if (c === RB && play.type === 'run' && prog < 1.5) { c.tx = play.refX + cd * 2.0; c.tz = G.bz + play.hole; }
      else { c.tx = c.x + cd * 12; c.tz = clamp(c.z + Math.sin(T * 1.7 + c.seed * 9) * 3 - c.z * 0.15, -SIDE + 1.5, SIDE - 1.5); }
      let nd = null, ndd = 1e9;
      for (const q of Dp) {
        if (q.fall > 0.05) continue;
        const dd = Math.hypot(q.x - c.x, q.z - c.z);
        if (dd < ndd) { ndd = dd; nd = q; }
        q.lock = false; q.backpedal = false; q.reach = false;
        const lead = Math.min(0.6, dd / 12);
        q.tx = c.x + c.vx * lead; q.tz = c.z + c.vz * lead;
        q.maxSpd = (past ? 8.8 : q.role < 4 ? 5.6 : q.role < 7 ? 7.0 : 7.7) * (q.stumble > 0 ? 0.3 : 1);
      }
      if (c.x * cd >= GOAL + 0.3) { play.done = true; touchdown(c); return; }
      if (nd && ndd < (past ? 2.3 : 1.3)) {   // past the planned gain the nearest defender dives in from further away
        if (past) { play.done = true; tackle(c, nd); return; }
        if (nd.stumble <= 0) nd.stumble = 0.8; // broken tackle
      }
      if (Math.abs(c.z) > SIDE - 1.6 && past) { play.done = true; c.tx = c.x + cd * 2; c.tz = Math.sign(c.z) * (SIDE + 2); endPlay(c.x, 'oob'); return; }
      // home-crowd reaction while the play develops
      if (c.team === 0 && prog > 10) bump(0, Math.min(0.9, 0.45 + prog / 40), prog > 20 ? 0.5 : 0);
      if (c.team === 1 && prog > 6) bump(1, Math.min(0.85, 0.4 + prog / 30), 0);
    }
    if (play.t > 12 && !play.done) { play.done = true; endPlay(c ? c.x : G.los, 'tackle'); }
  };

  // ------------------------------------------------------------------------------------------- phases
  const offSide = (t) => (t === 0 ? -1 : 1);
  const toSideline = (p, k) => { resetFlags(p); p.tx = -15 + (k % 11) * 3 + (p.team ? 0.6 : 0); p.tz = offSide(p.team) * (26.2 - (k % 2) * 0.5); p.maxSpd = 3.4; p.fy = p.team ? Math.PI : 0; };
  const afterDead = () => {
    const pl = play;
    if (pl.type === 'punt' && G.result !== 'inc') {
      G.off = 0; G.dir = 1; G.los = G.spot; G.down = 1; G.firstX = Math.min(G.los + 10 * YD, GOAL); G.drivePlays = 0;
    } else {
      if (G.result !== 'inc') G.los = G.spot;
      G.drivePlays++;
      if ((G.los - G.firstX) * G.dir >= 0) { G.down = 1; G.firstX = G.dir > 0 ? Math.min(G.los + 10 * YD, GOAL) : Math.max(G.los - 10 * YD, -GOAL); }
      else G.down++;
      if (G.off === 0 && G.down > 4) { G.down = 1; G.firstX = Math.min(G.los + 10 * YD, GOAL); }
    }
    G.los = clamp(G.los, -GOAL + 0.9, GOAL - 0.9);
    const c = pl.carrier; G.bz = clamp(c && G.result !== 'inc' ? c.z : G.bz, -HASH, HASH);
    ballS.state = 'spot'; ballS.holder = null;
    choosePlay(); setHuddle();
  };
  const startBreak = () => { sfx('pa'); G.phase = 'break'; G.t = 0; G.showT = 0; ball.visible = false; for (let t = 0; t < 2; t++) TEAMS[t].forEach((p, k) => toSideline(p, k)); };
  const endBreak = () => {
    ball.visible = true;
    G.off = 1; G.dir = -1; G.los = GOAL - 25 * YD; G.bz = 0; G.down = 1; G.firstX = G.los - 10 * YD; G.drivePlays = 0;
    ballS.state = 'spot'; ballS.holder = null; choosePlay(); setHuddle();
  };

  const phaseUpdate = (dt) => {
    G.t += dt;
    const O = TEAMS[G.off], D = TEAMS[1 - G.off];
    const ty = yawOf(G.dir, 0), tyD = yawOf(-G.dir, 0);
    if (G.phase === 'huddle') {
      for (let k = 0; k < 11; k++) {
        const p = O[k], dh = Math.hypot(p.tx - p.x, p.tz - p.z);
        p.fy = Math.atan2(p.hx - p.x, p.hz - p.z);
        if (dh < 0.3) { p.mode = 10; p.lock = false; }
      }
      if (G.t > 7) {
        G.phase = 'lineup'; G.t = 0;
        for (let k = 0; k < 11; k++) {
          const p = O[k]; resetFlags(p); p.tx = p.fx; p.tz = p.fz; p.maxSpd = 4.2; p.fy = ty;
          const q = D[k]; resetFlags(q); q.tx = q.fx; q.tz = q.fz; q.maxSpd = 4.2; q.fy = tyD;
        }
      }
    } else if (G.phase === 'lineup') {
      let ok = true;
      for (let k = 0; k < 11; k++) {
        if (Math.hypot(O[k].tx - O[k].x, O[k].tz - O[k].z) > 0.25 || Math.hypot(D[k].tx - D[k].x, D[k].tz - D[k].z) > 0.25) ok = false;
      }
      if ((ok && G.t > 2) || G.t > 7) {
        G.phase = 'set'; G.t = 0;
        for (let k = 0; k < 11; k++) {
          const p = O[k]; p.x = p.fx; p.z = p.fz; p.tx = p.fx; p.tz = p.fz; p.fy = ty; p.mode = 2;
          p.prm = k < 5 ? 0 : k === 5 ? (play.type === 'punt' ? 1 : 2) : 1;
          const q = D[k]; q.tx = q.fx; q.tz = q.fz; q.fy = tyD; q.mode = 2; q.prm = k < 4 ? 0 : 1;
        }
      }
    } else if (G.phase === 'set') {
      if (G.t > 1.6) { G.phase = 'live'; G.t = 0; startPlay(); }
    } else if (G.phase === 'live') {
      play.t += dt; live(dt);
    } else if (G.phase === 'dead') {
      if (G.t > 1.3) for (const t of TEAMS) for (const p of t) p.fallT = 0;
      if (G.t > 1.8) for (const t of TEAMS) for (const p of t) { if (p.fall < 0.2) { p.lock = false; p.carry = false; p.reach = false; p.backpedal = false; p.maxSpd = 2.2; p.mode = 0; p.tx = p.x + (G.los - p.x) * 0.15; p.tz = p.z * 0.9; } }
      if (G.t > 3.6) afterDead();
    } else if (G.phase === 'td') {
      const c = play.carrier, sc = G.tdTeam;
      if (c) { c.tx = clamp(c.x, -GOAL - 6, GOAL + 6); c.tz = c.z; c.carry = false; if (G.t > 1.2) { c.mode = 6; c.lock = true; } }
      if (G.t > 1.0 && ballS.holder) { ballS.state = 'ground'; ballS.vx = 0.5; ballS.vy = -8; ballS.vz = 0.3; ballS.holder = null; } // spike
      for (const p of TEAMS[sc]) { if (p === c) continue; p.carry = false; p.tx = c.x + Math.cos(p.role) * 2.2; p.tz = c.z + Math.sin(p.role) * 2.2; p.maxSpd = 6.5; p.mode = 6; p.lock = false; p.fallT = 0; }
      for (const p of TEAMS[1 - sc]) { p.carry = false; p.lock = false; p.fallT = 0; p.mode = 0; p.prm = 1; p.maxSpd = 1.5; p.tx = p.x; p.tz = p.z; }
      if (G.t > 7) startBreak();
    } else if (G.phase === 'break') {
      for (const t of TEAMS) for (const p of t) if (p.speed < 0.2) { p.mode = 0; p.prm = 0; }
      if (G.showT > 70) endBreak();
    }
  };

  // sideline squads / coaches / refs / chains / cheer
  const sidelines = (dt) => {
    for (let t = 0; t < 2; t++) {
      const happy = G.bigTeam === t && G.big > 0.7;
      const sad = G.bigTeam !== t && G.big > 0.7;
      for (const p of SIDEL[t]) {
        if (p.sit) p.mode = happy ? 13 : 16;
        else { p.mode = happy ? (p.seed < 0.7 ? 6 : 13) : sad ? 0 : (p.seed < 0.25 ? 13 : 0); p.prm = sad && p.seed > 0.5 ? 1 : 0; }
        p.tx = p.homeX; p.tz = p.homeZ; p.maxSpd = 1.2;
        p.fy = t === 0 ? 0 : Math.PI;
      }
      const sg = offSide(t);
      for (let k = 0; k < COACH[t].length; k++) {
        const p = COACH[t][k];
        if (k === 0) { // head coach paces with the line of scrimmage
          const pace = G.los + Math.sin(G.clock * 0.25 + t * 2) * 6;
          p.tx = clamp(pace, -21, 21); p.tz = sg * 26.9; p.maxSpd = 1.3; p.fy = t === 0 ? 0 : Math.PI;
          p.mode = happy ? 13 : 11; p.prm = 1;
        } else { p.mode = happy ? 13 : 11; p.prm = k % 2; p.tx = p.homeX + clamp(G.los * 0.2, -4, 4); p.tz = p.homeZ; p.maxSpd = 1.1; p.fy = (t === 0 ? 0 : Math.PI) + (p.seed - 0.5) * 0.8; }
      }
    }
    // officials
    const bx = ballS.x, dir = G.dir, los = G.los;
    const brk = G.phase === 'break';
    const liveP = G.phase === 'live';
    for (let k = 0; k < 7; k++) {
      const p = REFS[k], b = REF_BASE[k];
      const follow = liveP ? (bx - los) * 0.85 : 0;
      if (brk) { p.tx = -6 + k * 2; p.tz = 25.6; p.fy = Math.PI; p.mode = 0; p.maxSpd = 2; continue; }
      p.tx = clamp(los + dir * b[0] + follow, -GOAL - 6, GOAL + 6);
      p.tz = Number.isNaN(b[1]) ? b[2] : clamp(G.bz + b[1], -SIDE + 1, SIDE - 1);
      p.maxSpd = liveP ? 6.5 : 2.5;
      p.fy = Number.isNaN(b[1]) ? (b[2] < 0 ? 0 : Math.PI) : yawOf(k === 0 ? dir : -dir, 0);
      p.mode = G.phase === 'td' && (k >= 4 || k === 0) && G.t > 0.6 ? 9 : (G.phase === 'dead' && k === 2 && G.t > 0.5 ? 17 : 0);
    }
    // chain crew
    for (let k = 0; k < 3; k++) {
      const p = CHAIN[k]; p.tx = clamp(k === 0 ? G.firstX - dir * 10 * YD : k === 1 ? G.firstX : G.los, -GOAL, GOAL); p.tz = 25.4; p.maxSpd = 1.8; p.fy = Math.PI; p.mode = 0;
    }
    // cheer
    const tdNow = G.phase === 'td' || (G.phase === 'break' && G.t < 12);
    const purdueBig = G.bigTeam === 0 && G.big > 0.6;
    const iuBig = G.bigTeam === 1 && G.big > 0.6;
    const stunt = tdNow || (Math.floor(G.clock / 40) % 3 === 1 && G.phase !== 'live');
    const routine = purdueBig ? 1 : (G.off === 1 && G.down >= 3) || G.phase === 'huddle' ? 0 : 5;
    for (const p of CHEER) {
      p.tx = p.homeX; p.tz = p.homeZ; p.maxSpd = 1.5; p.fy = p.team === 0 ? Math.PI : -Math.PI / 2; p.mode = 8;
      let target = 0;
      if (p.team === 1) { p.prm = iuBig ? 1 : G.off === 1 ? 0 : 5; }
      else if (stunt && p.crole !== 'solo') {
        p.prm = p.crole === 'flyer' ? 2 : 3;
        if (p.crole === 'flyer') target = 1.95;
        if (p.crole === 'spot') p.prm = 3;
      } else p.prm = p.crole === 'solo' && tdNow ? 1 : routine;
      p.y += clamp(target - p.y, -dt * 2.5, dt * 2.0);
    }
  };

  // band: stands block at the north apron during play; on-field show (march out, Block P, march back) during the break
  const C0X = 66.2, C1X = 16, VB = 2.6;
  const band = { cx: C0X, cz: 0, hd: -Math.PI / 2, morph: 0, play: 0, face: -Math.PI / 2 };
  let pAssigned = false;
  const assignP = () => {
    const used = new Uint8Array(BAND.length);
    const S = 17;
    const pts = PPTS.map(([u, v]) => [C1X - (u - 0.5) * S, (v - 0.7) * S]);
    // farthest-from-centre targets pick first, each takes the nearest free member of the block at C1
    const order = pts.map((q, i) => i).sort((a, b) => Math.hypot(pts[b][0] - C1X, pts[b][1]) - Math.hypot(pts[a][0] - C1X, pts[a][1]));
    for (const i of order) {
      let best = -1, bd = 1e9;
      for (let m = 0; m < BAND.length; m++) {
        if (used[m]) continue; const b = BAND[m];
        const bx = C1X - b.bf, bz = b.bl; const d = Math.hypot(bx - pts[i][0], bz - pts[i][1]);
        if (d < bd) { bd = d; best = m; }
      }
      used[best] = 1; BAND[best].px = pts[i][0]; BAND[best].pz = pts[i][1];
    }
    pAssigned = true;
  };
  const bandUpdate = (dt) => {
    G.beat += dt * 2.5; // 150 bpm
    let playing = G.phase === 'huddle' && G.t > 1 || G.phase === 'dead' || G.phase === 'td' || G.phase === 'lineup' && G.t < 2;
    let moving = false, march = 0;
    if (G.phase === 'break') {
      if (!pAssigned) assignP();
      G.showT += dt; const t = G.showT; playing = true;
      const T1 = 4, T2 = T1 + (C0X - C1X) / VB, T3 = T2 + 8, T4 = T3 + 10, T5 = T4 + 8, T6 = T5 + (C0X - C1X) / VB;
      if (t < T1) { band.cx = C0X; band.hd = -Math.PI / 2; band.morph = 0; }
      else if (t < T2) { band.cx = C0X - (t - T1) * VB; band.hd = -Math.PI / 2; moving = true; march = 1; }
      else if (t < T3) { band.cx = C1X; band.morph = Math.min(1, (t - T2) / 7); }
      else if (t < T4) { band.cx = C1X; band.morph = 1; if (t - T3 < dt * 1.5) { bump(0, 0.78, 0.2); sfx('cheer', 0.7); } }
      else if (t < T5) { band.cx = C1X; band.morph = Math.max(0, 1 - (t - T4) / 7); band.hd = Math.PI / 2; }
      else if (t < T6) { band.cx = C1X + (t - T5) * VB; band.hd = Math.PI / 2; moving = true; march = 1; }
      else { band.cx = C0X; band.hd = -Math.PI / 2; band.morph = 0; }
    } else { band.cx = C0X; band.hd = -Math.PI / 2; band.morph = 0; }
    band.play += clamp((playing ? 1 : 0) - band.play, -dt * 1.5, dt * 2);
    const hx = Math.sin(band.hd), hz = Math.cos(band.hd), px = hz, pz = -hx;
    const ph = playing || moving ? G.beat * 0.5 : Math.round(G.beat * 0.5);
    const faceP = Math.PI; // Block P faces the press box (west, -z)
    for (const p of BANDALL) {
      let tx = band.cx + hx * p.bf + px * p.bl, tz = band.cz + hz * p.bf + pz * p.bl, fy = band.hd;
      if (p.px !== undefined && band.morph > 0) {
        const k = band.morph; tx = tx + (p.px - tx) * k; tz = tz + (p.pz - tz) * k; if (k > 0.98) fy = faceP;
      }
      if (p === GG && G.phase !== 'break') { tx = 58.3; tz = -9.5; fy = -Math.PI / 2; }
      p.tx = tx; p.tz = tz; p.fy = fy; p.backpedal = false;
      if (moving && band.morph === 0) { p.x = tx; p.z = tz; p.vx = hx * VB; p.vz = hz * VB; p.speed = VB; p.yaw = turnTo(p.yaw, fy, dt * 4); } // locked to the block
      else { p.maxSpd = 2.4; step(p, dt); }
      const kindPrm = p.kind === 6 && G.phase !== 'break' ? 4 : band.play;
      const mode = p.kind === 6 && G.phase !== 'break' ? 8 : 7;
      write(p, mode, ph + (p.kind === 8 ? 0.5 : 0), march, kindPrm);
    }
    // big drum rolls beside the block
    const dl = -(FILES / 2 * SP + 4.5);
    drum.position.set(band.cx + px * dl, FY, band.cz + pz * dl);
    drum.rotation.y = band.hd;
    return playing;
  };

  // crowd uniforms
  const crowd = (dt) => {
    G.big = Math.max(0, G.big - dt * 0.07);
    G.jump = Math.max(0, (G.jump || 0) - dt * 0.18);
    let home = 0.24, away = 0.14, jump = G.jump, wave = 0;
    if ((G.phase === 'huddle' || G.phase === 'lineup' || G.phase === 'set') && G.off === 1 && G.down >= 3) home = 0.6;
    if (G.phase === 'set' && G.off === 1) home = Math.max(home, 0.45);
    if (G.phase === 'break') { home = 0.42; if (G.showT > 8 && G.showT < 60) wave = 1; }
    if (G.bigTeam === 0) home = Math.max(home, G.big); else { away = Math.max(away, G.big); home = Math.min(home, 0.2); }
    if (G.phase !== 'break') { G.waveT -= dt; if (G.waveT < 0) { wave = 1; if (G.waveT < -32) G.waveT = 150 + R() * 120; } }
    ease(U.uHome, home, dt, 3, 0.9); ease(U.uAway, away, dt, 3, 0.9); ease(U.uJump, jump, dt, 4, 1.2); ease(U.uWaveOn, wave, dt, 0.8, 0.8);
    U.uWavePos.value = (U.uWavePos.value + dt * 0.03) % 1;
  };

  // ------------------------------------------------------------------------------------------- frame
  setHuddle();
  for (const t of TEAMS) for (const p of t) { p.x = p.tx; p.z = p.tz; }
  for (const p of BANDALL) { p.x = C0X + Math.sin(-Math.PI / 2) * p.bf; p.z = p.bl; p.yaw = -Math.PI / 2; }
  for (const p of REFS) { p.x = G.los; p.z = 25; }
  let detailCheck = 0, simAccum = 0, boardT = 0;
  // ---- live south video board (canvas owned by rossAde.js): broadcast-style view of the real player positions,
  // score bug with the running score / quarter / clock / down & distance; touchdown graphic after scores
  const drawBoard = () => {
    const RB = ctx.rossBoard; if (!RB) return;
    const g = RB.canvas.getContext('2d'), w = RB.canvas.width, h = RB.canvas.height;
    const L = w * 0.15, Rr = w * 0.85, vw = Rr - L - 12, vh = h - 112;
    g.fillStyle = '#050505'; g.fillRect(0, 0, w, h);
    // side panels
    g.fillStyle = '#b1121a'; g.fillRect(6, 6, L - 12, h - 12); g.fillStyle = '#141414'; g.fillRect(Rr + 6, 6, L - 12, h - 12);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = '900 40px "Arial Black", sans-serif';
    const td = G.phase === 'td' || (G.phase === 'break' && G.t < 12);
    g.fillText(td ? 'TOUCH' : 'BOILER', L / 2, h * 0.4); g.fillText(td ? 'DOWN' : 'UP', L / 2, h * 0.53);
    g.fillStyle = '#cfb991'; g.font = '900 30px "Arial Black", sans-serif'; g.fillText('PURDUE', Rr + L / 2, h * 0.3);
    g.font = '900 34px "Courier New", monospace'; g.fillStyle = '#fff';
    g.fillText(`${G.down}${['', 'ST', 'ND', 'RD', 'TH'][Math.min(4, G.down)]} &`, Rr + L / 2, h * 0.46);
    g.fillText(`${Math.max(1, Math.round(Math.abs(G.firstX - G.los) / YD))}`, Rr + L / 2, h * 0.58);
    // main screen
    g.save(); g.beginPath(); g.rect(L + 6, 6, vw, vh); g.clip();
    if (td && G.tdTeam === 0) {
      const gr = g.createLinearGradient(0, 0, 0, vh); gr.addColorStop(0, '#2b2412'); gr.addColorStop(1, '#080808'); g.fillStyle = gr; g.fillRect(L + 6, 6, vw, vh);
      g.fillStyle = '#cfb991'; g.font = '900 120px "Arial Black", Impact, sans-serif'; g.fillText('TOUCHDOWN', w / 2, vh * 0.42, vw - 40);
      g.fillStyle = '#fff'; g.font = '900 60px "Arial Black", sans-serif'; g.fillText('BOILERMAKERS', w / 2, vh * 0.75);
    } else {
      // broadcast camera: high sideline view centred on the ball, simple perspective
      const bx = ballS.x, cxs = L + 6 + vw / 2, top = 6, fz = (z) => 0.55 + 0.45 * ((z + SIDE + 4) / (2 * SIDE + 8)); // scale grows toward camera (+z)
      const P = (x, z) => { const k = fz(z); return [cxs + (x - bx) * 9.5 * k, top + vh * (0.08 + 0.92 * ((z + SIDE + 4) / (2 * SIDE + 8)) ** 1.15)]; };
      g.fillStyle = '#3f8a3a'; g.fillRect(L + 6, 6, vw, vh);
      for (let k = -12; k <= 12; k++) { // mowing stripes + yard lines every 5 yd
        const x = Math.round(bx / (5 * YD)) * 5 * YD + k * 5 * YD; if (Math.abs(x) > GOAL + 9) continue;
        const [a0, a1] = P(x, -SIDE), [b0, b1] = P(x, SIDE), [c0, c1] = P(x + 5 * YD, SIDE), [d0, d1] = P(x + 5 * YD, -SIDE);
        g.fillStyle = Math.abs(x) > GOAL ? '#1e2b1e' : (Math.round(x / (5 * YD)) & 1) ? '#459443' : '#3d873b';
        g.beginPath(); g.moveTo(a0, a1); g.lineTo(b0, b1); g.lineTo(c0, c1); g.lineTo(d0, d1); g.fill();
        if (Math.abs(x) <= GOAL) { g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(a0, a1); g.lineTo(b0, b1); g.stroke(); }
      }
      { const [x0, y0] = P(G.los, -SIDE), [x1, y1] = P(G.los, SIDE); g.strokeStyle = '#2f7cff'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
      { const [x0, y0] = P(G.firstX, -SIDE), [x1, y1] = P(G.firstX, SIDE); g.strokeStyle = '#ffd400'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
      const ppl = [];
      for (let t = 0; t < 2; t++) for (const p of TEAMS[t]) ppl.push([p.z, p.x, t]);
      for (const p of REFS) ppl.push([p.z, p.x, 2]);
      ppl.sort((a, b2) => a[0] - b2[0]);
      for (const [z, x, t] of ppl) {
        const [sx, sy] = P(x, z), k = fz(z), hh = 30 * k, ww = 12 * k;
        g.fillStyle = t === 0 ? '#151515' : t === 1 ? '#f2f2f2' : '#e9e9e9'; g.fillRect(sx - ww / 2, sy - hh, ww, hh * 0.62);
        g.fillStyle = t === 0 ? '#cfb991' : t === 1 ? '#c41e24' : '#111'; g.fillRect(sx - ww / 2, sy - hh * 0.38, ww, hh * 0.38);
        g.beginPath(); g.arc(sx, sy - hh - 4 * k, 5.5 * k, 0, TAU); g.fillStyle = t === 0 ? '#c2a14f' : t === 1 ? '#a3121a' : '#111'; g.fill();
      }
      const [qx, qy] = P(ballS.x, ballS.z); g.fillStyle = '#7a3e1c'; g.beginPath(); g.ellipse(qx, qy - ballS.y * 9, 6, 4, 0, 0, TAU); g.fill();
    }
    g.restore();
    // score bug along the bottom
    const y0 = h - 100;
    g.fillStyle = '#101010'; g.fillRect(L + 6, y0, vw, 94);
    const q = Math.min(4, 1 + Math.floor(G.gsec / 900)), rem = Math.max(0, 900 - (G.gsec % 900)), mm = Math.floor(rem / 60), ss2 = Math.floor(rem % 60);
    g.fillStyle = '#c41e24'; g.fillRect(L + 6, y0, vw * 0.3, 94); g.fillStyle = '#151515'; g.fillRect(L + 6 + vw * 0.7, y0, vw * 0.3, 94);
    g.fillStyle = '#fff'; g.font = '900 46px "Arial Black", sans-serif'; g.textAlign = 'left'; g.fillText('IND', L + 24, y0 + 48);
    g.textAlign = 'right'; g.font = '900 64px "Courier New", monospace'; g.fillText(String(G.score[1]), L + 6 + vw * 0.3 - 18, y0 + 50);
    g.fillStyle = '#cfb991'; g.textAlign = 'left'; g.font = '900 46px "Arial Black", sans-serif'; g.fillText('PUR', L + 6 + vw * 0.7 + 18, y0 + 48);
    g.textAlign = 'right'; g.font = '900 64px "Courier New", monospace'; g.fillText(String(G.score[0]), Rr - 24, y0 + 50);
    g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.font = '900 50px "Courier New", monospace';
    g.fillText(`Q${q}  ${mm}:${String(ss2).padStart(2, '0')}`, w / 2, y0 + 48);
    RB.tex.needsUpdate = true;
  };
  // ------------------------------------------------------------------------------------------- flag runners
  const runners = (dt) => {
    const T = G.tdFx;
    RUNNERS.forEach((p, k) => {
      if (p.state === 0 && T > 2 + k * 0.55 && T < 8) p.state = 1;
      let tx = p.homeX, tz = p.homeZ, spd = 2.2; p.fy = 0;
      if (p.state === 1) { tx = GOAL + 6.5; tz = -23; spd = 6.6; if (Math.hypot(p.x - tx, p.z - tz) < 1.3) p.state = 2; }
      else if (p.state === 2) { tx = GOAL + 6.5; tz = 23; spd = 7.2; if (Math.hypot(p.x - tx, p.z - tz) < 1.3) p.state = 3; }
      else if (p.state === 3) { tx = GOAL + 1.5 + k * 1.8; tz = 27.8; spd = 2.5; p.fy = Math.PI; if (G.phase === 'huddle' || G.phase === 'lineup' || G.phase === 'set') p.state = 4; }
      else if (p.state === 4) { tx = GOAL + 8; tz = -26 + k * 0.3; spd = 3.6; if (Math.hypot(p.x - tx, p.z - tz) < 1.5) p.state = 0; }
      p.tx = tx; p.tz = tz; p.maxSpd = spd;
      step(p, dt); write(p, 18, p.gait, p.amp, 0);
      // flag: pole in the hands, cloth streaming behind
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw), o = k * 16, A = fieldFlags.mesh.instanceMatrix.array;
      const hx = p.x + c * -0.3 + s * 0.2, hz = p.z - s * -0.3 + c * 0.2;
      A[o] = c; A[o + 1] = 0; A[o + 2] = -s; A[o + 3] = 0; A[o + 4] = 0; A[o + 5] = 1; A[o + 6] = 0; A[o + 7] = 0;
      A[o + 8] = s; A[o + 9] = 0; A[o + 10] = c; A[o + 11] = 0; A[o + 12] = hx; A[o + 13] = FY + p.y + 0.95; A[o + 14] = hz; A[o + 15] = 1;
      fieldFlags.flag[k * 4] = p.cell; fieldFlags.flag[k * 4 + 1] = clamp(p.speed / 6.5, 0, 1); fieldFlags.flag[k * 4 + 2] = k * 1.7;
    });
    fieldFlags.mesh.instanceMatrix.needsUpdate = true; fieldFlags.attr.needsUpdate = true;
  };

  // ------------------------------------------------------------------------------------------- listener (camera) in the bowl
  const { XS: LXS, XC: LXC, WI: LWI, D: LD, YTOP: LYTOP } = LAY;
  const invM = new THREE.Matrix4(), lisP = new THREE.Vector3(), lisR = new THREE.Vector3(), panOut = [0, 0];
  const L = { x: 0, y: 0, z: 0, rx: 1, rz: 0, inside: true, din: 0, outerD: 0, stand: 0, field: 0 };
  AS.panOf = (x, z) => { const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz, L.y * 0.5); panOut[0] = clamp((dx * L.rx + dz * L.rz) / Math.max(d, 1), -1, 1) * 0.85; panOut[1] = d; return panOut; };
  const listen = (cam) => {
    invM.copy(group.matrixWorld).invert();
    lisP.copy(cam.position).applyMatrix4(invM); lisR.set(1, 0, 0).applyQuaternion(cam.quaternion).transformDirection(invM);
    const x = lisP.x, y = lisP.y, z = lisP.z; L.x = x; L.y = y; L.z = z;
    const rl = Math.hypot(lisR.x, lisR.z) || 1; L.rx = lisR.x / rl; L.rz = lisR.z / rl;
    // distance into the stands past the field's inner line (south stand rises southward from x = -62)
    let din = x >= LXC ? Math.hypot(x - LXC, z) - LWI : Math.abs(z) - LWI;
    let rise = 0.41, y0 = 3.2;
    if (x < LXS && Math.abs(z) < 31) { din = -62 - x; rise = 0.47; y0 = 2; }
    L.din = din;
    L.inside = din < LD + 1 && x > -96;
    L.outerD = L.inside ? 0 : Math.max(din - LD, -96 - x, 0);
    const seatY = y0 + Math.max(0, din) * rise;
    L.stand = L.inside && din > 0.4 ? clamp(1 - (Math.abs(y - (seatY + 1.2)) - 2.5) / 4, 0, 1) : 0;
    L.field = L.inside && din <= 0.4 && y < 6 ? 1 : 0;
  };
  let interiorT = 0, inInterior = false;
  const audioFrame = (dt, cam, active, bandPlaying) => {
    listen(cam);
    if ((interiorT -= dt) <= 0) { interiorT = 0.5; inInterior = ctx.scene.children.some((o) => o.visible && typeof o.name === 'string' && o.name.startsWith('interior:')); }
    const above = L.y > LYTOP + 3;
    let vis = L.inside ? 1 : Math.pow(1 / (1 + L.outerD / 40), 1.1);
    if (L.y > 50) vis *= 1 / (1 + (L.y - 50) / 70);
    let lp = L.inside ? 16000 : clamp(5200 - L.outerD * 9, 700, 5200) * (above ? 1 : 0.42);
    if (inInterior) { vis *= 0.12; lp = 380; }
    AS.active = active; AS.vis = vis; AS.lp = lp; AS.wet = L.inside ? 0.3 : 0.55; AS.inside = L.inside; AS.stand = L.stand;
    AS.near = inInterior ? 0 : L.inside ? 1 : clamp(1 - L.outerD / 160, 0, 1);
    AS.home = U.uHome.value; AS.away = U.uAway.value; AS.jump = U.uJump.value; AS.bounce = U.uBounce.value;
    AS.third = G.off === 1 && G.down >= 3 && ((G.phase === 'huddle' && G.t > 3) || G.phase === 'lineup' || G.phase === 'set' || (G.phase === 'live' && play.t < 1.3)) ? 1 : 0;
    AS.hush = G.off === 0 && (G.phase === 'set' || (G.phase === 'lineup' && G.t > 1.5));
    AS.beat = G.beat; AS.phase = G.phase; AS.purdueBall = G.off === 0;
    let bm = 'none';
    if (G.phase === 'td' && G.t > 0.8 && G.tdTeam === 0) bm = 'fight';
    else if (G.phase === 'break') bm = G.showT < 10 || (G.showT > 21 && G.showT < 41.5) ? 'fight' : 'cadence';
    else if (bandPlaying && (G.off === 1 || G.phase === 'dead') && Math.floor(G.clock / 26) % 2 === 0) bm = 'cadence';
    AS.band = bm; AS.crowdClap = bm === 'fight' ? 0.45 + 0.5 * U.uHome.value : 0;
    AS.bandX = band.cx; AS.bandZ = band.cz; AS.ballX = ballS.x; AS.ballZ = ballS.z;
    audio.update(dt, AS);
  };

  // ------------------------------------------------------------------------------------------- the stands shake
  const shk = { on: false, px: 0, py: 0, pz: 0, dy: 0, roll: 0 };
  const camShake = (cam, k) => {
    // undo last frame's offset if nothing re-placed the camera since (normally the player/camera rig re-places it)
    if (shk.on && cam.position.x === shk.px && cam.position.y === shk.py && cam.position.z === shk.pz) { cam.position.y -= shk.dy; cam.rotateZ(-shk.roll); }
    shk.on = false;
    if (k < 0.01) return;
    const t = U.uTime.value;
    const dy = k * (0.03 * (Math.max(0, Math.sin(U.uBeatPh.value * 0.5)) - 0.32) + 0.005 * Math.sin(t * 41.3) + 0.003 * Math.sin(t * 67.1 + 1.3));
    const roll = k * (0.002 * Math.sin(t * 13.7) + 0.001 * Math.sin(t * 29.3 + 0.7));
    cam.position.y += dy; cam.rotateZ(roll);
    shk.on = true; shk.px = cam.position.x; shk.py = cam.position.y; shk.pz = cam.position.z; shk.dy = dy; shk.roll = roll;
  };

  const stats = { fans: fans.total, props: fans.propTotal, people: N, drawCalls: 0 };
  // console debugging: ctx.gameday.bigPlay() (next Purdue play goes the distance), .show() (band show now), .tick(sec) (fast-forward the sim)
  ctx.gameday = { state: G, stats, audio, AS, listener: L, bigPlay: () => { G.forceBig = true; }, show: () => { if (G.phase !== 'break') { G.tdTeam = 0; startBreak(); } },
    td: () => { G.tdFx = 0; sfx('td', 1); bump(0, 1, 1); },
    tick: (sec) => { for (let s = 0; s < sec; s += 1 / 30) update(1 / 30, ctx.env, Math.min(G.camD || 60, SIM_R - 1)); } };
  console.info(`[gameday] ${fans.total} fans in ${fans.meshes.length} instanced meshes (+${fans.propTotal} props in ${fans.props.length}), ${N} field people in ${pplMeshes.length}`);

  const _cl = new THREE.Vector3();
  const update = (dt, env, camD) => {
    G.camD = camD;
    const cam = env.camera || ctx.camera;
    // detail changes at runtime rebuild the crowd
    if ((detailCheck += dt) > 2) { detailCheck = 0; const d = ctx.quality?.detail || 'high'; if (d !== fansDetail) { buildFans(d); stats.fans = fans.total; stats.props = fans.propTotal; } }
    // field people (~2.7k tris each): no shadows beyond the bowl, hidden when they'd be a few pixels tall
    const pplOn = camD < 560, pplCast = !!ctx.quality?.shadows && camD < 170;
    _cl.copy(cam.position); group.worldToLocal(_cl);
    for (const m of pplMeshes) {
      m.visible = pplOn; m.castShadow = pplCast;
      let near = false;                                     // facemask bars only when someone is close enough to see them
      if (camD < 170 && m.userData.coarse < m.userData.full) { const M = m.instanceMatrix.array; for (let o = 12; o < M.length; o += 16) if ((M[o] - _cl.x) ** 2 + (M[o + 1] - _cl.y) ** 2 + (M[o + 2] - _cl.z) ** 2 < 2025) { near = true; break; } }
      m.userData.near = near; m.geometry.setDrawRange(0, near ? m.userData.full : m.userData.coarse);
    }
    special.visible = camD < 420;
    // thin the crowd with distance (instances are shuffled, so the first N are a uniform sample)
    const thin = camD < 140 ? 1 : clamp(1 - (camD - 140) / 560, 0.2, 1);
    for (const m of fans.meshes) {
      m.count = Math.max(1, Math.floor(m.userData.total * thin));
      const near = _cl.distanceTo(m.boundingSphere.center) - m.boundingSphere.radius < 28;
      m.geometry.setDrawRange(0, near ? Infinity : fanGeo.userData.coarse);
    }
    for (const m of fans.props) { m.visible = camD < 330; m.count = Math.max(1, Math.floor(m.userData.total * thin)); }
    stats.drawCalls = fans.meshes.length + (camD < 330 ? fans.props.length : 0) + (pplOn ? pplMeshes.length : 0) + 1 + 4 + (special.visible ? 9 : 0) + (fieldFlags.mesh.visible ? 1 : 0) + (pyro.points.visible ? 1 : 0);
    if (camD > SIM_R) { fieldFlags.mesh.visible = false; pyro.points.visible = false; audioFrame(dt, cam, true, false); simAccum += dt; return; }
    const sdt = Math.min(0.1, dt + simAccum); simAccum = 0;
    G.clock += sdt;
    G.gsec += sdt;
    G.tdFx += sdt;
    if (G.gsec >= 3600 && G.phase !== 'td') { G.gsec = 0; G.score[0] = 0; G.score[1] = 0; } // final whistle: a new game kicks off
    phaseUpdate(sdt);
    if ((boardT += sdt) > 0.5 && camD < 650) { boardT = 0; drawBoard(); }
    sidelines(sdt);
    for (const t of TEAMS) for (const p of t) { step(p, sdt); writeAuto(p); }
    for (let t = 0; t < 2; t++) { for (const p of SIDEL[t]) { step(p, sdt); writeAuto(p); } for (const p of COACH[t]) { step(p, sdt); writeAuto(p); } }
    for (const p of REFS) { step(p, sdt); writeAuto(p); }
    for (const p of CHAIN) { step(p, sdt); writeAuto(p); }
    for (const p of CHEER) { step(p, sdt); write(p, p.speed > 0.45 ? 1 : p.mode, p.gait, p.amp, p.prm); }
    runners(sdt);
    const bandPlaying = bandUpdate(sdt);
    updateBall(sdt);
    crowd(sdt);
    // student bounce follows the band; phones up for the night show and for filming touchdowns
    const night = U.uNightF.value, fight = AS.band === 'fight';
    const third = G.off === 1 && G.down >= 3 && G.phase !== 'live' && G.phase !== 'dead' ? 1 : 0;
    ease(U.uBounce, fight ? 1 : third ? 0.8 : bandPlaying ? 0.35 : 0.12, sdt, 2, 1);
    U.uBeatPh.value = G.beat * TAU;
    const phones = night > 0.4 ? (G.phase === 'break' && G.showT > 18 && G.showT < 48 ? 0.85 : G.phase === 'td' ? 0.6 : 0.1) : (G.phase === 'td' ? 0.45 : 0.02);
    ease(U.uPhones, phones, sdt, 0.6, 0.4);
    fieldFlags.mesh.visible = camD < 330;
    const burst = G.tdFx - 1.0;
    pyro.uniforms.uBurst.value = burst; pyro.uniforms.uSteam.value = G.tdFx - 1.6;
    pyro.points.visible = burst > -0.5 && burst < 14 && camD < 330;
    if (pyro.points.visible) { const cm = ctx.camera; pyro.uniforms.uScale.value = (ctx.renderer.domElement.height || 800) * 0.5 / Math.tan(THREE.MathUtils.degToRad((cm.fov || 70) / 2)); }
    for (const m of pplMeshes) { m.instanceMatrix.needsUpdate = true; m.userData.crew.animAttr.needsUpdate = true; }
    audioFrame(sdt, cam, true, bandPlaying);
    // stands rumble under you on big moments (strongest in the stands, a little on the field)
    const k = (L.stand + 0.3 * L.field) * clamp(U.uJump.value * 1.15 + 0.35 * AS.third + 0.3 * U.uBounce.value * (L.stand > 0.5 && L.x > LXC - 5 ? 1 : 0.3), 0, 1.3);
    camShake(cam, k);
  };
  return { update, audio };
}
