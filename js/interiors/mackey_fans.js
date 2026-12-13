// Mackey Arena interior: ~9,000 spectators as two InstancedMeshes (box bodies far, rounded bodies near) posed entirely in
// the vertex shader: seated / standing, clapping, arms up, jumping students, the wave, synchronized chant claps, the
// whole bowl bouncing after a dunk, the Paint Crew waving at opposing free-throw shooters, the band bobbing in time.
// Variety per instance: body width, height, skin tone, hair colour, hats (beanies, caps, Pete hard hats), gold/black
// face paint and shirtless gold body paint in the student section.
// Props (one InstancedMesh per kind, sharing one textured material and the same pose code so they follow the hands):
// gold pompoms / shakers, "big head" cut-outs on sticks, waving flags (and a few giant ones), signs held overhead,
// rally towels, and the band's horns.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PROP = { NONE: 0, POM: 1, HEAD: 2, FLAG: 3, SIGN: 4, HORN: 5, TOWEL: 6 };

const FAN_GLSL = /* glsl */`
attribute float aPart; attribute float aSlot; attribute vec4 iFan;
uniform float uTime; uniform float uHome; uniform float uAway; uniform float uWaveOn; uniform float uWavePos;
uniform float uJump; uniform float uChant; uniform float uBeat; uniform float uFT; uniform float uBand; uniform float uStand; uniform float uBoo;
float gFlL, gFlR, gAbL, gAbR, gSit, gJump, gLean, gWid, gProp, gPaint, gBig, gR1, gR2, gR3, gR4;
vec3 fRX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c + v.z * s, -v.y * s + v.z * c); }
vec3 fRZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
void fanAngles() {
  float sd = iFan.x, team = iFan.y, w = iFan.z;
  gProp = mod(iFan.w, 8.0); gPaint = mod(floor(iFan.w / 8.0 + 0.001), 8.0); gBig = floor(iFan.w / 64.0 + 0.001);
  float r1 = fract(sd * 17.31 + 0.13), r2 = fract(sd * 53.71 + 0.37), r3 = fract(sd * 91.13 + 0.71), r4 = fract(sd * 7.77 + 0.53);
  gR1 = r1; gR2 = r2; gR3 = r3; gR4 = r4;
  gWid = 0.86 + 0.3 * fract(sd * 33.3 + 0.9);
  float stu = step(0.5, team) * step(team, 1.5);           // Paint Crew student (stands all game)
  float away = step(1.5, team) * step(team, 2.5);
  float band = step(2.5, team);
  float t = uTime;
  float ex = mix(uHome, uAway, away);
  ex = clamp(ex + 0.1 * sin(w * 31.0 + t * 0.23 + r4 * 2.0) + (r1 - 0.5) * 0.16 + stu * 0.15, 0.0, 1.0);
  float dw = abs(w - uWavePos); dw = min(dw, 1.0 - dw);
  float wave = uWaveOn * exp(-dw * dw * 900.0) * step(0.08, r3) * (1.0 - band);
  float stand = max(stu, smoothstep(0.32 + r1 * 0.4, 0.42 + r1 * 0.4, ex));
  stand = max(stand, smoothstep(0.2, 0.7, wave));
  stand = max(stand, uStand * (1.0 - away) * (1.0 - band) * step(r2, 0.93));
  stand = max(stand, step(0.5, gProp) * step(gProp, 4.5) * (1.0 - band) * max(stu, step(0.5, ex)));
  float chant = uChant * (1.0 - away) * (1.0 - band) * step(r3, 0.88);
  float clap = smoothstep(0.22 + r2 * 0.22, 0.3 + r2 * 0.22, ex) * (1.0 - smoothstep(0.66 + r3 * 0.2, 0.74 + r3 * 0.2, ex));
  clap = max(clap, chant);
  float up = max(smoothstep(0.66 + r3 * 0.2, 0.74 + r3 * 0.2, ex), smoothstep(0.3, 0.8, wave));
  up *= 1.0 - chant * 0.8;
  float cl = mix(sin(t * (11.0 + r4 * 4.0) + r1 * 6.283), cos(6.2832 * uBeat + r1 * 0.3), chant);
  float pump = sin(t * (6.0 + r2 * 3.0) + r3 * 6.283);
  float fl = mix(mix(0.5, 0.1, stand), 1.3, clap);
  float flL = fl, flR = fl;
  float abC = mix(0.06, -0.2 + 0.14 * cl, clap);
  float upA = 2.8 + 0.2 * pump;
  flL = mix(flL, upA, up); flR = mix(flR, mix(upA, 2.5 + 0.45 * pump, step(0.55, r4)), up);
  float ab = mix(abC, 0.32 + 0.1 * pump, up);
  float abL = ab, abR = ab;
  // students: arms out / pointing, occasional "hands up" defence
  float stuArm = stu * step(0.5, fract(r2 * 7.0 + floor(t * 0.4 + r1 * 3.0) * 0.37)) * (1.0 - chant);
  flR = mix(flR, 2.2 + 0.4 * sin(t * 7.0 + r1 * 6.0), stuArm * (1.0 - up));
  // opposing free throw: the Paint Crew waves everything it has
  float ftw = uFT * stu;
  flL = mix(flL, 2.6 + 0.5 * sin(t * 9.0 + r1 * 6.0), ftw); flR = mix(flR, 2.6 + 0.5 * sin(t * 9.0 + r2 * 6.0 + 1.5), ftw);
  abL = mix(abL, 0.5 + 0.4 * sin(t * 6.0 + r3 * 6.0), ftw); abR = mix(abR, 0.5 + 0.4 * sin(t * 6.5 + r4 * 6.0), ftw);
  // boos: arms forward, thumbs down
  float boo = uBoo * (1.0 - away) * step(r4, 0.6) * (1.0 - up);
  flR = mix(flR, 1.2, boo); abR = mix(abR, -0.1, boo);
  // props
  float pom = step(0.5, gProp) * step(gProp, 1.5), head = step(1.5, gProp) * step(gProp, 3.5), sign = step(3.5, gProp) * step(gProp, 4.5), towel = step(5.5, gProp);
  float shake = max(ex, 0.35);
  flL = mix(flL, mix(1.0 + 0.3 * sin(t * 15.0 + r1 * 6.0), 2.7 + 0.25 * sin(t * 13.0 + r1 * 6.0), up), pom);
  flR = mix(flR, mix(1.0 + 0.3 * sin(t * 16.0 + r2 * 6.0), 2.6 + 0.25 * sin(t * 12.0 + r2 * 6.0), max(up, step(0.5, r3))), pom);
  abL = mix(abL, mix(0.25, 0.45, up) + 0.1 * shake * sin(t * 17.0), pom); abR = mix(abR, mix(0.25, 0.45, up) + 0.1 * shake * sin(t * 15.0), pom);
  flR = mix(flR, 2.75 + 0.12 * sin(t * 2.0 + r1 * 6.0) + 0.15 * up * sin(t * 6.0), head);
  abR = mix(abR, 0.18, head);
  flL = mix(flL, 2.85, sign); flR = mix(flR, 2.85, sign); abL = mix(abL, 0.12 + 0.03 * sin(t * 3.0 + r1 * 6.0), sign); abR = mix(abR, 0.12, sign);
  flR = mix(flR, 2.55 + 0.35 * sin(t * (9.0 + 3.0 * ex) + r1 * 6.0), towel); abR = mix(abR, 0.3 + 0.35 * cos(t * (9.0 + 3.0 * ex) + r1 * 6.0), towel);
  // band: playing (arms forward, bobbing in time)
  float play = band * uBand;
  flL = mix(flL, 1.25 + 0.05 * sin(t * 9.0 + r1 * 6.0), band); flR = mix(flR, 1.25 + 0.05 * sin(t * 9.0 + r2 * 6.0), band);
  abL = mix(abL, -0.12, band); abR = mix(abR, -0.12, band);
  float sit = 1.0 - max(stand, play * step(r1, 0.85));
  // jumping: Paint Crew bounce (in time with the chant / band when it plays), bowl-wide jumping after big plays
  float beatJ = abs(sin(3.14159 * uBeat));
  float jump = stu * 0.09 * max(0.0, sin(t * 6.5 + r1 * 6.283)) * (0.4 + ex) * (1.0 - uJump) + (1.0 - stu) * (1.0 - sit) * up * 0.12 * max(0.0, sin(t * 8.0 + r1 * 6.283));
  jump += uJump * (1.0 - away) * (1.0 - band) * (1.0 - sit) * (stu * 0.2 * beatJ + (1.0 - stu) * 0.12 * max(0.0, sin(t * 8.0 + r1 * 6.283)));
  jump += play * 0.04 * beatJ;
  gFlL = flL; gFlR = flR; gAbL = abL; gAbR = abR; gSit = sit; gJump = jump;
  gLean = 0.1 * (1.0 - sit) * clap + 0.05 * sit + 0.08 * band * sin(t * 4.5 + r1 * 6.0) + 0.12 * play * sin(6.2832 * uBeat * 0.5 + r2);
}
vec3 fanArm(vec3 q, bool L) {
  vec3 sh = vec3(L ? 0.265 : -0.265, 1.40, 0.0);
  float f_ = L ? gFlL : gFlR, a_ = L ? gAbL : -gAbR;
  return fRX(fRZ(q - sh, a_), f_) + sh;
}
vec3 fanFinish(vec3 q, bool upper) {
  if (upper) { vec3 piv = vec3(0.0, 0.88, 0.0); q = fRX(q - piv, -gLean) + piv; }
  q += vec3(0.0, -0.46 * gSit + gJump, -0.38 * gSit);
  q.x *= gWid;
  return q;
}
void fanPose(inout vec3 p, inout vec3 n) {
  fanAngles();
  vec3 q = p, m = n;
#ifdef FAN_PROP
  float t = uTime;
  // prop geometry is authored around a grip at the origin (y up, facing +z); aPart: 7 L hand, 8 R hand, 9 both hands, 10 mouth
  float kind = aSlot > 13.5 ? 6.0 : 0.0;
  vec3 local = p * (1.0 + 1.3 * gBig);
  if (aPart > 9.5) {                                   // horn at the mouth (lowered to the lap when the band rests)
    vec3 mouth = mix(vec3(0.0, 0.95, 0.25), vec3(0.0, 1.43, 0.14), uBand);
    q = fanFinish(local + mouth, true); p = q; return;
  }
  float sway = 0.25 * sin(t * 2.2 + gR1 * 6.283) * step(2.5, gProp) * step(gProp, 3.5) + 0.06 * sin(t * 1.3 + gR2 * 6.0);
  if (gProp > 5.5) sway = 0.5 * sin(t * 9.0 + gR1 * 6.0);
  // cloth: flags and towels ripple
  if (aSlot > 8.5 && aSlot < 9.5 && gProp > 2.5 && gProp < 3.5) { float u = clamp(-local.x / (0.95 * (1.0 + 1.3 * gBig)), 0.0, 1.0); local.z += sin(t * 7.0 + u * 5.0 + gR1 * 6.0) * 0.13 * u * (1.0 + gBig); }
  if (gProp > 5.5) { float u = clamp(local.y / 0.4, 0.0, 1.0); local.z += sin(t * 11.0 + u * 4.0 + gR1 * 6.0) * 0.08 * u; }
  if (aSlot > 10.5 && aSlot < 11.5) local += n * 0.025 * sin(t * 31.0 + dot(p, vec3(91.0, 57.0, 77.0)));   // pompom fluff shimmer
  local = fRZ(local, sway);
  vec3 hL = fanArm(vec3(0.25, 0.83, 0.02), true), hR = fanArm(vec3(-0.25, 0.83, 0.02), false);
  vec3 grip = aPart < 7.5 ? hL : aPart < 8.5 ? hR : (hL + hR) * 0.5;
  q = fanFinish(grip + local, true);
  p = q; n = fRZ(n, sway);
  return;
#else
  if (aPart > 5.5) { q += vec3(0.0, 0.48 * gSit, 0.48 * gSit); }                 // shins hang from the knee
  else if (aPart < 1.5) { vec3 hip = vec3(0.0, 0.88, 0.0); float th = gSit * 1.5708; q = fRX(q - hip, th) + hip; m = fRX(m, th); }
  else if (aPart > 3.5) {
    bool L = aPart < 4.5;
    vec3 sh = vec3(L ? 0.265 : -0.265, 1.40, 0.0);
    float f_ = L ? gFlL : gFlR, a_ = L ? gAbL : -gAbR;
    q = fRX(fRZ(q - sh, a_), f_) + sh; m = fRX(fRZ(m, a_), f_);
  }
  bool upper = aPart > 1.5 && aPart < 5.5;
  if (upper) m = fRX(m, -gLean);
  p = fanFinish(q, upper); n = m;
#endif
}
`;
const FAN_COLOR = /* glsl */`
  {
    float sd = iFan.x;
    float h1 = fract(sd * 13.7 + 0.21), h2 = fract(sd * 29.3 + 0.43), h3 = fract(sd * 41.9 + 0.67), h4 = fract(sd * 71.3 + 0.19);
    float paint = mod(floor(iFan.w / 8.0 + 0.001), 8.0);
    vec3 shirt = vec3(0.5);
    #ifdef USE_INSTANCING_COLOR
      shirt = instanceColor.rgb;
    #endif
#ifdef FAN_PROP
    float s = aSlot;
    vColor = s < 9.5 ? vec3(1.0) : s < 10.5 ? vec3(0.62, 0.6, 0.56) : s < 11.5 ? shirt * (0.72 + 0.45 * fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453)) * (0.9 + 0.2 * sin(uTime * 23.0 + position.x * 90.0)) : s < 12.5 ? vec3(0.86, 0.66, 0.26) : shirt;
#else
    vec3 skin = h1 < 0.2 ? vec3(0.86, 0.64, 0.5) : h1 < 0.42 ? vec3(0.78, 0.55, 0.41) : h1 < 0.6 ? vec3(0.62, 0.42, 0.29) : h1 < 0.78 ? vec3(0.44, 0.28, 0.18) : h1 < 0.9 ? vec3(0.27, 0.16, 0.1) : vec3(0.9, 0.72, 0.6);
    vec3 pants = h2 < 0.45 ? vec3(0.06, 0.09, 0.18) : h2 < 0.8 ? vec3(0.018) : vec3(0.22, 0.2, 0.17);
    vec3 hair = h3 < 0.5 ? mix(vec3(0.01), vec3(0.12, 0.06, 0.025), h3 * 1.6) : h3 < 0.68 ? vec3(0.45, 0.3, 0.12) : h3 < 0.78 ? vec3(0.62, 0.5, 0.3) : h3 < 0.84 ? vec3(0.35, 0.12, 0.05) : vec3(0.5);
    // hats: gold or black beanies / caps, a few Purdue Pete hard hats
    hair = h4 < 0.1 ? vec3(0.78, 0.6, 0.2) : h4 < 0.2 ? vec3(0.03) : h4 < 0.24 ? vec3(0.85, 0.66, 0.22) : h4 < 0.3 ? shirt * 0.9 : hair;
    vec3 gp = vec3(0.86, 0.64, 0.1), bp = vec3(0.025);
    float s = aSlot;
    vec3 face = skin;
    if (paint > 0.5 && paint < 2.5) face = position.x > 0.0 ? gp : bp;      // split gold / black face
    else if (paint > 2.5) face = gp;
    vec3 torso = paint > 1.5 && paint < 2.5 ? gp * (0.9 + 0.1 * sin(position.y * 40.0)) : shirt;
    vec3 arms = paint > 1.5 && paint < 2.5 ? gp : shirt;
    vColor = s < 0.5 ? pants : s < 1.5 ? torso : s < 2.5 ? face : s < 3.5 ? hair : arms;
#endif
  }
`;

// ------------------------------------------------------------------------------------------------- geometry
function boxPart(parts, w, h, d, x, y0, z, part, slot, drop, topSlot = -1, botSlot = -1) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y0 + h / 2, z);
  const n = g.attributes.position.count;
  const sl = new Float32Array(n).fill(slot);
  if (topSlot >= 0) for (let i = 8; i < 12; i++) sl[i] = topSlot;
  if (botSlot >= 0) for (let i = 12; i < 16; i++) sl[i] = botSlot;
  if (drop) { const idx = g.index.array, keep = []; for (let f = 0; f < 6; f++) if (!drop.includes(f)) for (let k = 0; k < 6; k++) keep.push(idx[f * 6 + k]); g.setIndex(keep); }
  g.deleteAttribute('uv'); g.clearGroups();
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('aSlot', new THREE.Float32BufferAttribute(sl, 1));
  parts.push(g);
}
function fanGeometry() {
  const parts = [];
  boxPart(parts, 0.34, 0.5, 0.2, 0, 0.38, 0, 1, 0, [2]);                 // thighs (top hidden in the torso)
  boxPart(parts, 0.42, 0.56, 0.24, 0, 0.86, 0, 2, 1, [3]);               // torso
  boxPart(parts, 0.2, 0.24, 0.22, 0, 1.44, 0.0, 3, 2, [3], 3);           // head, top = hair / hat
  boxPart(parts, 0.1, 0.58, 0.11, 0.265, 0.84, 0, 4, 4, [2], -1, 2);     // left arm, hand end skin
  boxPart(parts, 0.1, 0.58, 0.11, -0.265, 0.84, 0, 5, 4, [2], -1, 2);    // right arm
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
}
// rounded near version with the same parts / pivots / colour slots (thighs 1, torso 2, head 3, arms 4 L / 5 R)
function tagF(g, part, slot, slotFn = null, keepUv = false) {
  if (!keepUv) g.deleteAttribute('uv');
  g.clearGroups();
  const n = g.attributes.position.count, sl = new Float32Array(n);
  if (slotFn) { const nr = g.attributes.normal, ps = g.attributes.position; for (let i = 0; i < n; i++) sl[i] = slotFn(nr.getX(i), nr.getY(i), nr.getZ(i), ps.getX(i), ps.getY(i), ps.getZ(i)); } else sl.fill(slot);
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('aSlot', new THREE.Float32BufferAttribute(sl, 1));
  return g;
}
function limbF(a, b, r0, r1, part, slot, seg = 7, keepUv = false) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return tagF(g, part, slot, null, keepUv);
}
function blobF(rx, ry, rz, x, y, z, part, slot, ws = 9, hs = 7, slotFn = null) {
  const g = new THREE.SphereGeometry(1, ws, hs); g.scale(rx, ry, rz); g.translate(x, y, z);
  return tagF(g, part, slot, slotFn);
}
function fanGeometryHi() {
  const P = [];
  for (const L of [1, -1]) P.push(limbF([0.095 * L, 0.88, 0], [0.1 * L, 0.4, 0.01], 0.088, 0.068, 1, 0));   // thighs
  for (const L of [1, -1]) { P.push(limbF([0.1 * L, 0.41, 0.01], [0.105 * L, 0.06, 0.0], 0.062, 0.05, 6, 0)); P.push(blobF(0.055, 0.04, 0.12, 0.105 * L, 0.045, 0.05, 6, 0, 7, 5)); } // shins + shoes
  P.push(blobF(0.19, 0.11, 0.12, 0, 0.88, 0, 1, 0, 9, 6));                                              // hips
  P.push(tagF(new THREE.CylinderGeometry(0.205, 0.17, 0.52, 10, 1).scale(1, 1, 0.62).translate(0, 1.14, 0), 2, 1)); // torso
  P.push(blobF(0.22, 0.085, 0.13, 0, 1.38, 0, 2, 1, 10, 6));                                           // shoulders
  P.push(limbF([0, 1.38, 0], [0, 1.47, 0.01], 0.05, 0.045, 3, 2, 6));                                     // neck
  const hs = (nx, ny, nz) => (ny > 0.32 || nz < -0.25 || (ny > 0.0 && nz < 0.15) ? 3 : 2);
  P.push(blobF(0.092, 0.118, 0.104, 0, 1.56, 0.0, 3, 2, 12, 9, hs));                                    // head (+z = face)
  P.push(blobF(0.016, 0.026, 0.012, 0, 1.55, 0.104, 3, 2, 5, 4));                                         // nose
  for (const L of [1, -1]) {
    const part = L > 0 ? 4 : 5, x = 0.24 * L;
    P.push(blobF(0.065, 0.07, 0.07, x, 1.37, 0, part, 4, 7, 5));
    P.push(limbF([x, 1.37, 0], [x * 1.04, 1.1, 0.0], 0.055, 0.047, part, 4));
    P.push(limbF([x * 1.04, 1.1, 0.0], [x * 1.06, 0.88, 0.02], 0.045, 0.038, part, 4));
    P.push(blobF(0.035, 0.06, 0.028, x * 1.06, 0.84, 0.02, part, 2, 6, 4));
  }
  const g = mergeGeometries(P, false); g.computeBoundingSphere(); return g;
}

// props. Slots: 9 textured (atlas), 10 stick / pole, 11 pompom (instance colour, shimmer), 12 brass, 13 towel (tinted)
function withUv(g, part, slot) { if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return tagF(g, part, slot, null, true); }
function stick(part, x0, y0, x1, y1, r = 0.012) { return withUv(limbF([x0, y0, 0], [x1, y1, 0], r, r, part, 10, 5, true), part, 10); }
function propGeometry(kind) {
  const P = [];
  if (kind === PROP.POM) {
    for (const [part] of [[7], [8]]) { const g = new THREE.IcosahedronGeometry(0.13, 1); g.translate(0, 0.02, 0); P.push(withUv(g, part, 11)); }
  } else if (kind === PROP.HEAD) {
    P.push(stick(8, 0, -0.05, 0, 0.62, 0.013));
    const c = new THREE.CircleGeometry(0.34, 20); c.scale(0.92, 1.12, 1); c.translate(0, 0.95, 0.02); P.push(withUv(c, 8, 9));
    const b = new THREE.CircleGeometry(0.34, 20); b.scale(0.92, 1.12, 1); b.rotateY(Math.PI); b.translate(0, 0.95, 0.0); P.push(withUv(b, 8, 10));
  } else if (kind === PROP.FLAG) {
    P.push(stick(8, 0, -0.1, 0, 1.45, 0.015));
    const f = new THREE.PlaneGeometry(0.95, 0.62, 8, 2); f.translate(-0.475, 1.12, 0); P.push(withUv(f, 8, 9));
    const fb = new THREE.PlaneGeometry(0.95, 0.62, 8, 2); fb.rotateY(Math.PI); fb.translate(-0.475, 1.12, -0.005); P.push(withUv(fb, 8, 9));
  } else if (kind === PROP.SIGN) {
    const s = new THREE.PlaneGeometry(1.15, 0.58); s.translate(0, 0.2, 0.05); P.push(withUv(s, 9, 9));
    const bk = new THREE.BoxGeometry(1.17, 0.6, 0.02); bk.translate(0, 0.2, 0.035); P.push(withUv(bk, 9, 10));
  } else if (kind === PROP.HORN) {
    const tube = new THREE.CylinderGeometry(0.018, 0.018, 0.32, 6, 1, true); tube.rotateX(Math.PI / 2); tube.translate(0, 0, 0.16); P.push(withUv(tube, 10, 12));
    const bell = new THREE.CylinderGeometry(0.07, 0.02, 0.12, 10, 1, true); bell.rotateX(Math.PI / 2); bell.translate(0, 0, 0.36); P.push(withUv(bell, 10, 12));
    const valves = new THREE.BoxGeometry(0.06, 0.08, 0.1); valves.translate(0, -0.04, 0.14); P.push(withUv(valves, 10, 12));
  } else if (kind === PROP.TOWEL) {
    const tw = new THREE.PlaneGeometry(0.34, 0.42, 3, 4); tw.translate(0, 0.25, 0.02); P.push(withUv(tw, 8, 13));
    const tb = new THREE.PlaneGeometry(0.34, 0.42, 3, 4); tb.rotateY(Math.PI); tb.translate(0, 0.25, 0.015); P.push(withUv(tb, 8, 13));
  }
  const g = mergeGeometries(P.map((x) => (x.index ? x.toNonIndexed() : x)), false);
  g.computeBoundingSphere();
  return g;
}

/**
 * list: flat [x, y, z, yaw, team] (team 0 home, 1 student, 2 away, 3 band). opts.atlas: prop texture (8 x 4 cells).
 * Returns { mesh, meshNear, props: [meshes], sort(cx, cy, cz, force), U, count, tris }.
 */
export function buildFans(ctx, list, seed = 99, opts = {}) {
  let s = seed >>> 0; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const U = {
    uTime: ctx.uniforms?.uTime || { value: 0 }, uHome: { value: 0.3 }, uAway: { value: 0.15 }, uWaveOn: { value: 0 }, uWavePos: { value: 0 },
    uJump: { value: 0 }, uChant: { value: 0 }, uBeat: { value: 0 }, uFT: { value: 0 }, uBand: { value: 0 }, uStand: { value: 0 }, uBoo: { value: 0 },
  };
  const inject = (mat, key, prop) => {
    mat.customProgramCacheKey = () => key;
    if (prop) mat.defines = { ...(mat.defines || {}), FAN_PROP: '' };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + FAN_GLSL)
        .replace('#include <color_vertex>', '#include <color_vertex>\n' + FAN_COLOR)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 fP_ = position; fanPose(fP_, objectNormal);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = fP_;');
      if (prop) {
        sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_MAP
        {
          float pr = mod(iFan.w, 8.0), hh = fract(iFan.x * 23.17 + 0.31);
          vec2 cell = vec2(7.0, 3.0), span = vec2(1.0, 1.0);
          if ((aSlot > 8.5 && aSlot < 9.5) || aSlot > 12.5) {
            if (pr > 1.5 && pr < 2.5) { float ci = floor(hh * 16.0); cell = vec2(mod(ci, 8.0), floor(ci / 8.0)); }
            else if (pr > 2.5 && pr < 3.5) { cell = vec2(floor(hh * 3.0) * 2.0, 3.0); span = vec2(2.0, 1.0); }
            else if (pr > 3.5 && pr < 4.5) { cell = vec2(floor(hh * 4.0) * 2.0, 2.0); span = vec2(2.0, 1.0); }
            else if (pr > 5.5) cell = vec2(6.0, 3.0);
            vMapUv = vec2((cell.x + uv.x * span.x) / 8.0, 1.0 - (cell.y + 1.0 - uv.y) / 4.0);
          } else vMapUv = vec2(7.5 / 8.0, 0.125);
        }
        #endif`);
      }
    };
    return mat;
  };
  const mat = inject(new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0 }), 'mackey-fans-v4', false);
  const pmat = inject(new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, map: opts.atlas || null, side: THREE.DoubleSide }), 'mackey-fanprops-v1', true);

  const pal = (arr) => arr.map(([h, w]) => [new THREE.Color(h), w]);
  const HOME = pal([['#121212', 0.3], ['#ececea', 0.13], ['#c9b37e', 0.17], ['#d2a52a', 0.12], ['#7d8083', 0.08], ['#3a3a3c', 0.07], ['#a8926a', 0.04], ['#2c3a55', 0.04], ['#5d7896', 0.03], ['#9d1a22', 0.02]]);
  const STU = pal([['#e0ad16', 0.52], ['#d9a520', 0.12], ['#0e0e0e', 0.2], ['#c9b37e', 0.08], ['#efefed', 0.06], ['#5b5d60', 0.02]]);
  const AWAY = pal([['#a3121d', 0.62], ['#7e0f15', 0.12], ['#efefed', 0.18], ['#1a1a1a', 0.08]]);
  const BAND = pal([['#c99a1e', 0.55], ['#111111', 0.45]]);
  const POMC = pal([['#e2b02a', 0.6], ['#f0c040', 0.2], ['#1a1a1a', 0.1], ['#f2f2f2', 0.1]]);
  const TOWC = pal([['#f3d27a', 0.5], ['#ffffff', 0.4], ['#222222', 0.1]]);
  const pick = (P, x) => { for (const [c, w] of P) { if (x < w) return c; x -= w; } return P[0][0]; };
  const n = list.length / 5;
  // per-fan data, written into a near (rounded) or far (box) InstancedMesh by camera distance
  const D = new Float32Array(n * 8); // x, y, z, yaw, sc, r, g, b
  const Fd = new Float32Array(n * 4);
  const propList = [[], [], [], [], [], [], []];
  let bigFlags = 0;
  for (let k = 0; k < n; k++) {
    const o = k * 5, x = list[o], y = list[o + 1], z = list[o + 2], yaw = list[o + 3], team = list[o + 4];
    const kid = r() < 0.05, sc = kid ? 0.74 : 0.88 + r() * 0.18;
    const cc = pick(team === 1 ? STU : team === 2 ? AWAY : team === 3 ? BAND : HOME, r());
    D.set([x, y, z, yaw, sc, cc.r, cc.g, cc.b], k * 8);
    // props + paint
    let prop = 0, paint = 0, big = 0; const q = r();
    if (team === 1) {
      const front = y < 1.7;
      if (q < (front ? 0.1 : 0.025)) prop = PROP.HEAD;
      else if (q < (front ? 0.33 : 0.25)) prop = PROP.POM;
      else if (q < (front ? 0.345 : 0.265)) prop = PROP.FLAG;
      else if (q < (front ? 0.375 : 0.29)) prop = PROP.SIGN;
      else if (q < (front ? 0.42 : 0.34)) prop = PROP.TOWEL;
      const pq = r(); paint = pq < 0.16 ? 1 : pq < 0.2 && front ? 2 : pq < 0.24 ? 3 : 0;
      if (prop === PROP.FLAG && y > 3 && bigFlags < 6 && r() < 0.5) { big = 1; bigFlags++; }
    } else if (team === 0) {
      if (q < 0.06) prop = PROP.POM; else if (q < 0.075) prop = PROP.SIGN; else if (q < 0.15) prop = PROP.TOWEL; else if (q < 0.153) prop = PROP.FLAG;
      if (r() < 0.025) paint = 1;
    } else if (team === 2) {
      if (q < 0.05) prop = PROP.TOWEL; else if (q < 0.06) prop = PROP.SIGN;
    } else if (team === 3) {
      if (q < 0.72) prop = PROP.HORN;
    }
    Fd[k * 4] = r(); Fd[k * 4 + 1] = team; Fd[k * 4 + 2] = ((Math.atan2(z, x) / (Math.PI * 2)) + 1) % 1; Fd[k * 4 + 3] = prop + 8 * paint + 64 * big;
    if (prop) propList[prop].push(k);
  }
  const mk = (geo0, name, cap, m = mat) => {
    const g = new THREE.BufferGeometry();
    g.index = geo0.index; for (const key in geo0.attributes) g.setAttribute(key, geo0.attributes[key]);
    const iFan = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iFan', iFan);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, 0), 60);
    const im = new THREE.InstancedMesh(g, m, Math.max(1, cap));
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * 3), 3).setUsage(THREE.DynamicDrawUsage);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; im.name = name; im.count = 0;
    return { m: im, iFan };
  };
  const far = mk(fanGeometry(), 'mackeyFans', n), near = mk(fanGeometryHi(), 'mackeyFansNear', n);
  const mesh = far.m, meshNear = near.m;
  const writeInst = (T, j, k, col) => {
    const o = k * 8, M = T.m.instanceMatrix.array, sc = D[o + 4], c = Math.cos(D[o + 3]) * sc, sn = Math.sin(D[o + 3]) * sc, m = j * 16;
    M[m] = c; M[m + 1] = 0; M[m + 2] = -sn; M[m + 3] = 0; M[m + 4] = 0; M[m + 5] = sc; M[m + 6] = 0; M[m + 7] = 0;
    M[m + 8] = sn; M[m + 9] = 0; M[m + 10] = c; M[m + 11] = 0; M[m + 12] = D[o]; M[m + 13] = D[o + 1]; M[m + 14] = D[o + 2]; M[m + 15] = 1;
    const C = T.m.instanceColor.array;
    if (col) { C[j * 3] = col.r; C[j * 3 + 1] = col.g; C[j * 3 + 2] = col.b; } else { C[j * 3] = D[o + 5]; C[j * 3 + 1] = D[o + 6]; C[j * 3 + 2] = D[o + 7]; }
    T.iFan.array.set(Fd.subarray(k * 4, k * 4 + 4), j * 4);
  };
  // props: static instances (fans never move)
  const props = [];
  let propTris = 0;
  for (let kind = 1; kind <= 6; kind++) {
    const ids = propList[kind]; if (!ids.length) continue;
    const geo = propGeometry(kind);
    const T = mk(geo, 'mackeyFanProps' + kind, ids.length, pmat);
    ids.forEach((k, j) => writeInst(T, j, k, kind === PROP.POM ? pick(POMC, r()) : kind === PROP.TOWEL ? (Fd[k * 4 + 1] === 2 ? new THREE.Color('#c0202a') : pick(TOWC, r())) : null));
    T.m.count = ids.length;
    props.push(T.m);
    propTris += ids.length * ((geo.index ? geo.index.count : geo.attributes.position.count) / 3);
  }
  const NEAR2 = 24 * 24; let lx = 1e9, ly = 1e9, lz = 1e9;
  function sort(cx, cy, cz, force) {
    if (!force && (cx - lx) ** 2 + (cy - ly) ** 2 + (cz - lz) ** 2 < 2.25) return;
    lx = cx; ly = cy; lz = cz;
    let kn = 0, kf = 0;
    for (let k = 0; k < n; k++) {
      const o = k * 8, x = D[o], y = D[o + 1], z = D[o + 2];
      const isN = (x - cx) ** 2 + (y + 1 - cy) ** 2 + (z - cz) ** 2 < NEAR2, T = isN ? near : far, j = isN ? kn++ : kf++;
      writeInst(T, j, k, null);
    }
    for (const [T, c] of [[near, kn], [far, kf]]) { T.m.count = c; T.m.instanceMatrix.needsUpdate = true; T.m.instanceColor.needsUpdate = true; T.iFan.needsUpdate = true; }
  }
  sort(0, 1e6, 0, true);
  return { mesh, meshNear, props, sort, U, count: n, tris: n * 50 + Math.round(propTris), props_n: propList.map((l) => l.length) };
}
