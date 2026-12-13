// Mackey Arena interior: everyone on the floor (players, officials, benches, coaches, cheerleaders, the Golden Girl,
// Purdue Pete) as ONE InstancedMesh with an articulated body posed in the vertex shader. The CPU game simulation
// (mackey_game.js) writes per-instance position / facing / height and a pose vector (mode, phase, amp, param);
// accessories (pompoms, Pete's giant head + hard hat, his hammer, the Golden Girl's baton, skirts, ponytails) are
// switched per instance by a bit mask. ~1.5k triangles a person, one draw call for ~70 people.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// pose modes (iPose.x)
export const M = {
  IDLE: 0, RUN: 1, DEF: 2, DRIB: 3, SHOOT: 4, JUMP: 5, CHEER: 6, CLAP: 7, SIT: 8, SIGNAL: 9, PASS: 10, HUDDLE: 11,
  PETE: 13, TWIRL: 14, BASE: 15, HANG: 16, CELEB: 17, FLYER: 18, KNEEL: 19,
};
// accessory / look flags (iLook.x)
export const F = {
  POM: 1, PETE: 2, HAMMER: 4, BATON: 8, SKIRT: 16, HAIR: 32, LONGPANTS: 64, LONGSLEEVE: 128, SHORTSLEEVE: 256,
  STRIPES: 512, SPARKLE: 1024, DARKSHOES: 2048, HEADSET: 4096,
};

const GLSL = /* glsl */`
attribute float aPart; attribute float aSlot;
attribute vec4 iPose; attribute vec4 iPose2; attribute vec4 iCol; attribute vec4 iLook;
uniform float uTime;
varying vec2 vStripe;
float flBit(float f, float n) { return mod(floor(f / exp2(n) + 0.001), 2.0); }
vec3 flX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c + v.z * s, -v.y * s + v.z * c); }
vec3 flY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
vec3 flZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
float flPulse(float x) { return 0.5 - 0.5 * cos(6.28318 * clamp(x, 0.0, 1.0)); }
void floorPose(inout vec3 p, inout vec3 n) {
  float mode = iPose.x, ph = iPose.y, amp = iPose.z, prm = iPose.w, fl = iLook.x, part = aPart;
  float pom = flBit(fl, 0.0), pete = flBit(fl, 1.0), ham = flBit(fl, 2.0), bat = flBit(fl, 3.0), skirt = flBit(fl, 4.0), hair = flBit(fl, 5.0), hset = flBit(fl, 12.0);
  bool hide = (part > 15.5 && part < 17.5 && pom < 0.5) || (part > 17.5 && part < 18.5 && pete < 0.5)
    || ((part > 1.5 && part < 2.5) && pete > 0.5) || (part > 18.5 && part < 19.5 && ham < 0.5)
    || (part > 19.5 && part < 20.5 && bat < 0.5) || (part > 20.5 && part < 21.5 && skirt < 0.5)
    || (part > 22.5 && part < 23.5 && (hair < 0.5 || pete > 0.5)) || (part > 23.5 && part < 24.5 && hset < 0.5);
  if (hide) { p = vec3(0.0); n = vec3(0.0, 1.0, 0.0); vStripe = vec2(0.0); return; }
  vStripe = vec2(p.x, flBit(fl, 9.0) * ((part > 0.5 && part < 1.5) || (part > 2.5 && part < 3.5) || (part > 5.5 && part < 6.5) ? 1.0 : 0.0));
  float s = sin(ph), c = cos(ph), t = uTime;
  float hipL = 0.0, hipR = 0.0, knL = 0.06, knR = 0.06, shL = 0.04, shR = 0.04, abL = 0.1, abR = 0.1, elL = 0.18, elR = 0.18;
  float lean = iPose2.x, twist = iPose2.y, hy = iPose2.z, hx = 0.0, dy = 0.0, hab = 0.0;
  if (mode < 0.5) {                         // idle: breathing, weight shift; prm > 0.5 = hands on hips
    float w = sin(t * 0.7 + ph);
    knL = 0.06 + 0.06 * max(0.0, w); knR = 0.06 + 0.06 * max(0.0, -w);
    shL = 0.05 + 0.04 * sin(t * 1.3 + ph); shR = 0.05 + 0.04 * sin(t * 1.1 + ph * 2.0);
    if (prm > 0.5) { abL = abR = 0.7; elL = elR = 1.9; shL = shR = -0.25; }
    lean += 0.02;
  } else if (mode < 1.5) {                  // walk (amp 0) .. sprint (amp 1)
    float a = amp;
    hipL = (0.32 + 0.5 * a) * s; hipR = -hipL;
    knL = 0.1 + (0.5 + 1.1 * a) * max(0.0, -sin(ph - 0.6)); knR = 0.1 + (0.5 + 1.1 * a) * max(0.0, sin(ph - 0.6));
    shL = -(0.28 + 0.55 * a) * s; shR = -shL; elL = elR = 0.25 + 1.15 * a;
    lean += 0.05 + 0.2 * a; dy = (0.015 + 0.04 * a) * abs(c) - 0.03 * a;
  } else if (mode < 2.5) {                  // defensive stance: low, wide arms, slide step; prm = contest hand up
    float sl = abs(s);
    hipL = hipR = 0.7; knL = knR = 1.15 - 0.2 * sl; dy = -0.17 + 0.03 * sl;
    abL = abR = 0.85; shL = shR = 0.45; elL = elR = 0.5; lean += 0.28;
    shR = mix(shR, 2.75, prm); abR = mix(abR, 0.15, prm); elR = mix(elR, 0.1, prm);
  } else if (mode < 3.5) {                  // dribble while moving (amp) - prm = dribble phase 0 hand top .. 0.5 ball on floor
    float a = amp;
    hipL = (0.22 + 0.4 * a) * s; hipR = -hipL;
    knL = 0.3 + (0.4 + 0.9 * a) * max(0.0, -sin(ph - 0.6)); knR = 0.3 + (0.4 + 0.9 * a) * max(0.0, sin(ph - 0.6));
    float d = cos(6.28318 * prm);
    shR = 0.55 + 0.2 * d; elR = 0.75 - 0.45 * d; abR = 0.22;
    shL = 0.65; elL = 0.9; abL = 0.35;                         // off arm shields the ball
    lean += 0.25 + 0.1 * a; dy = -0.05 + 0.02 * abs(c);
  } else if (mode < 4.5) {                  // jump shot / layup / free throw: prm 0 gather .. 0.4 release .. 1 landed
    float u = prm;
    float dip = flPulse(u * 2.5) * step(u, 0.4);                // crouch before take-off
    float land = flPulse((u - 0.75) * 4.0) * step(0.75, u);
    knL = knR = 0.15 + 1.0 * dip + 0.8 * land; hipL = hipR = 0.15 + 0.6 * dip + 0.5 * land; dy = -0.12 * (dip + land);
    float up = smoothstep(0.0, 0.35, u) * (1.0 - smoothstep(0.85, 1.0, u));
    shR = mix(0.9, 2.95, up); elR = mix(1.9, mix(1.4, 0.1, smoothstep(0.3, 0.42, u)), up); abR = 0.12;
    shL = mix(0.8, 2.7, up); elL = mix(1.7, 0.9, up); abL = mix(0.3, 0.12, up) - 0.1 * up;
    if (amp > 0.5) { hipL = 0.9 * up; knL = 1.3 * up; }                                                     // layup: lead knee drives up
    lean += -0.05 * up;
  } else if (mode < 5.5) {                  // jump: both arms straight up (rebound / block / tip / celebrate)
    float u = prm;
    float air = flPulse(u * 0.5 + 0.0) ;
    shL = shR = mix(1.2, 3.0, smoothstep(0.0, 0.3, u)); elL = elR = 0.12; abL = abR = 0.2;
    knL = knR = 0.2 + 0.5 * air + 0.8 * flPulse((u - 0.8) * 5.0) * step(0.8, u); hipL = hipR = 0.25 + 0.3 * air;
  } else if (mode < 6.5) {                  // cheerleader motions (beat = ph / pi), prm selects the routine, amp = energy
    float b = floor(ph / 3.14159), f = fract(ph / 3.14159), k = mod(b + prm * 3.0, 8.0);
    float pop = smoothstep(0.0, 0.18, f);
    // 0 high V, 1 T, 2 punch R, 3 low V, 4 clap, 5 high V, 6 punch L + kick, 7 touchdown (both straight up)
    float vL = 2.6, vR = 2.6, aL = 0.55, aR = 0.55, eL = 0.0, eR = 0.0;
    if (k < 0.5) { } else if (k < 1.5) { vL = vR = 0.0; aL = aR = 1.57; }
    else if (k < 2.5) { vR = 3.05; aR = 0.1; vL = 0.2; aL = 0.4; eL = 1.9; }
    else if (k < 3.5) { vL = vR = 0.3; aL = aR = 0.65; }
    else if (k < 4.5) { vL = vR = 1.4; aL = aR = -0.2; eL = eR = 0.2; }
    else if (k < 5.5) { }
    else if (k < 6.5) { vL = 3.05; aL = 0.1; vR = 0.2; aR = 0.4; eR = 1.9; hipR = 1.5 * pop * (1.0 - smoothstep(0.6, 0.9, f)); }
    else { vL = vR = 3.05; aL = aR = 0.05; }
    float e = clamp(amp, 0.0, 1.0);
    shL = mix(0.3, vL, e * pop); shR = mix(0.3, vR, e * pop); abL = mix(0.15, aL, e * pop); abR = mix(0.15, aR, e * pop);
    elL = mix(1.2, eL, e); elR = mix(1.2, eR, e);
    knL = knR = 0.1 + 0.25 * (1.0 - pop) * e; dy = -0.04 * (1.0 - pop) * e;
  } else if (mode < 7.5) {                  // clapping (prm > 0.5: arms up celebrating, waving)
    float cl = sin(t * 13.0 + ph);
    shL = shR = 1.25; elL = elR = 0.55; abL = abR = -0.15 + 0.2 * cl;
    if (prm > 0.5) { shL = 2.8 + 0.15 * sin(t * 8.0 + ph); shR = 2.8 + 0.15 * sin(t * 8.0 + ph + 1.5); elL = elR = 0.1; abL = abR = 0.35 + 0.15 * sin(t * 6.0); }
    knL = knR = 0.08 + 0.06 * abs(cl);
  } else if (mode < 8.5) {                  // sitting on a chair (amp > 0.5: excited, arms up / towel wave)
    hipL = hipR = 1.5; knL = knR = 1.5; dy = -0.44; lean -= 0.04;
    shL = shR = 0.85; elL = elR = 0.6; abL = abR = 0.16;
    if (amp > 0.5) { shL = shR = 2.6 + 0.3 * sin(t * 7.0 + ph); elL = elR = 0.3; }
    hy += 0.25 * sin(t * 0.4 + ph);
  } else if (mode < 9.5) {                  // official's signal: 0 foul (fist up) 1 three try 2 three good 3 timeout 4 direction 5 whistle
    if (prm < 0.5) { shR = 3.05; abR = 0.05; elR = 0.05; shL = 1.5; elL = 1.8; abL = -0.2; }
    else if (prm < 1.5) { shR = 2.4; abR = 0.9; elR = 0.0; }
    else if (prm < 2.5) { shL = shR = 3.0; abL = abR = 0.15; elL = elR = 0.0; }
    else if (prm < 3.5) { shL = shR = 1.4; elL = 1.4; elR = 0.0; abL = -0.4; abR = 0.0; }
    else if (prm < 4.5) { shR = 0.0; abR = 1.55; elR = 0.0; }
    else { shR = 1.2; elR = 2.2; abR = -0.3; }
  } else if (mode < 10.5) {                 // chest / bounce pass: prm 0 .. 1
    float u = flPulse(prm);
    shL = shR = mix(0.9, 1.5, u); elL = elR = mix(1.6, 0.1, u); abL = abR = -0.1;
    knL = knR = 0.25; hipL = hipR = 0.15; lean += 0.12;
  } else if (mode < 11.5) {                 // huddle: bent forward, hands on knees / shoulders
    hipL = hipR = 0.45; knL = knR = 0.45; dy = -0.06; lean += 0.45;
    shL = shR = 0.95 + 0.1 * sin(t * 0.8 + ph); elL = elR = 0.15; abL = abR = 0.0;
    if (prm > 0.5) { shL = shR = 1.1; elL = elR = 1.2; abL = 0.4; abR = 0.6; lean -= 0.3; }   // coach with clipboard
  } else if (mode < 13.5) {                 // Purdue Pete: strut + hammer pump
    hipL = 0.4 * s; hipR = -hipL; knL = 0.15 + 0.6 * max(0.0, -sin(ph - 0.6)); knR = 0.15 + 0.6 * max(0.0, sin(ph - 0.6));
    shR = 2.4 + 0.55 * sin(ph * 2.0); elR = 0.4 + 0.4 * max(0.0, sin(ph * 2.0)); abR = 0.25;
    shL = 1.0 + 1.6 * amp * max(0.0, sin(ph * 2.0 + 1.0)); abL = 0.45; elL = 0.3;
    lean += 0.06; dy = 0.03 * abs(c);
  } else if (mode < 14.5) {                 // Golden Girl: baton twirl overhead / at the hip, high steps
    float w = ph * 2.0;
    shR = 2.2 + 0.6 * sin(w); abR = 0.6 + 0.5 * cos(w); elR = 0.4;
    shL = 0.2; abL = 1.35; elL = 0.2;
    hipL = 0.9 * max(0.0, sin(ph)); hipR = 0.9 * max(0.0, -sin(ph)); knL = hipL * 1.2; knR = hipR * 1.2;
    lean -= 0.06;
  } else if (mode < 15.5) {                 // stunt base: arms straight up holding the flyer, legs braced
    shL = shR = 2.95; abL = abR = 0.12; elL = elR = 0.15; knL = knR = 0.35; hipL = hipR = 0.25; dy = -0.05;
  } else if (mode < 16.5) {                 // hanging on the rim after a dunk
    shL = shR = 3.05; abL = abR = 0.12; elL = elR = 0.05; hipL = 0.5 + 0.3 * sin(t * 9.0); hipR = 0.3; knL = 1.0; knR = 0.7;
  } else if (mode < 17.5) {                 // celebrate: right fist pump / point to the crowd
    shR = 2.7 + 0.3 * sin(t * 9.0 + ph); elR = 0.4; abR = 0.25; shL = 0.6; abL = 0.5; elL = 1.0;
    knL = knR = 0.1 + 0.1 * abs(sin(t * 9.0 + ph));
  } else if (mode < 18.5) {                 // stunt flyer standing on the bases' hands: high V, one knee up
    shL = shR = 2.6; abL = abR = 0.6; elL = elR = 0.0; hipL = 1.2 * amp; knL = 1.8 * amp;
  } else {                                  // kneeling on one knee (cheerleaders on the baseline)
    hipL = 1.5; knL = 1.55; hipR = 0.1; knR = 1.9; dy = -0.48;
    shL = shR = 0.6 + 1.8 * amp * max(0.0, sin(t * 9.0 + ph)); elL = elR = 0.3; abL = abR = 0.3;
  }
  vec3 q = p, m2 = n;
  bool legL = part > 8.5 && part < 11.5, legR = part > 11.5 && part < 14.5;
  if (legL || legR) {
    float sd = legL ? 1.0 : -1.0;
    vec3 hip = vec3(0.1 * sd, 0.93, 0.0), knee = vec3(0.1 * sd, 0.5, 0.0);
    if (!(part > 8.5 && part < 9.5) && !(part > 11.5 && part < 12.5)) { q = flX(q - knee, -(legL ? knL : knR)) + knee; m2 = flX(m2, -(legL ? knL : knR)); }
    q = flX(q - hip, legL ? hipL : hipR) + hip; m2 = flX(m2, legL ? hipL : hipR);
  }
  bool armL = (part > 2.5 && part < 5.5) || (part > 15.5 && part < 16.5);
  bool armR = (part > 5.5 && part < 8.5) || (part > 16.5 && part < 17.5) || (part > 18.5 && part < 20.5);
  if (armL || armR) {
    float sd = armL ? 1.0 : -1.0;
    vec3 sh = vec3(0.2 * sd, 1.41, 0.0), el = vec3(0.215 * sd, 1.15, 0.0);
    bool upper = (part > 2.5 && part < 3.5) || (part > 5.5 && part < 6.5);
    if (part > 18.5 && part < 20.5) { // hammer / baton spin in the hand
      vec3 hd = vec3(-0.225, 0.84, 0.02);
      float spin = part > 19.5 ? (mode > 13.5 && mode < 14.5 ? t * 14.0 : 0.0) : 0.0;
      q = flY(q - hd, spin) + hd; m2 = flY(m2, spin);
    }
    if (!upper) { float e = armL ? elL : elR; q = flX(q - el, e) + el; m2 = flX(m2, e); }
    float a = (armL ? abL : abR) * sd, f = armL ? shL : shR;
    q = flX(flZ(q - sh, a), f) + sh; m2 = flX(flZ(m2, a), f);
  }
  bool head = (part > 1.5 && part < 2.5) || (part > 14.5 && part < 15.5) || (part > 17.5 && part < 18.5) || (part > 22.5);
  if (head) { vec3 nk = vec3(0.0, 1.47, 0.0); q = flY(flX(q - nk, hx), hy) + nk; m2 = flY(flX(m2, hx), hy); }
  bool upperBody = !(legL || legR) && !(part < 0.5) && !(part > 20.5 && part < 21.5);
  if (upperBody) { vec3 pv = vec3(0.0, 0.95, 0.0); q = flY(flX(q - pv, lean), twist) + pv; m2 = flY(flX(m2, lean), twist); }
  q.y += dy;
  p = q; n = m2;
}
`;
const COLOR = /* glsl */`
  {
    vec3 shirt = vec3(0.5);
    #ifdef USE_INSTANCING_COLOR
      shirt = instanceColor.rgb;
    #endif
    float fl = iLook.x, sk = iCol.w, hk = iLook.y;
    vec3 skin = sk < 0.2 ? vec3(0.93, 0.74, 0.6) : sk < 0.4 ? vec3(0.8, 0.58, 0.44) : sk < 0.6 ? vec3(0.6, 0.4, 0.28) : sk < 0.8 ? vec3(0.4, 0.25, 0.16) : vec3(0.25, 0.15, 0.1);
    vec3 hairC = hk < 0.45 ? vec3(0.02) : hk < 0.7 ? vec3(0.16, 0.09, 0.04) : hk < 0.85 ? vec3(0.55, 0.4, 0.2) : vec3(0.42);
    vec3 pants = iCol.rgb;
    float ls = flBit(fl, 7.0), ss = flBit(fl, 8.0), lp = flBit(fl, 6.0), ds = flBit(fl, 11.0);
    float s = aSlot;
    vec3 col = shirt;
    if (s < 0.5) col = pants;
    else if (s < 1.5) col = shirt;
    else if (s < 2.5) col = skin;
    else if (s < 3.5) col = hairC;
    else if (s < 4.5) col = (ls + ss) > 0.5 ? shirt : skin;
    else if (s < 5.5) col = ls > 0.5 ? shirt : skin;
    else if (s < 6.5) col = ds > 0.5 ? vec3(0.03) : vec3(0.92);
    else if (s < 7.5) { float h = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453); col = (iLook.z > 0.5 && h > 0.55) ? vec3(0.02) : vec3(0.95, 0.72, 0.2) * (0.75 + 0.5 * h + 0.25 * sin(uTime * 25.0 + h * 40.0)); }
    else if (s < 8.5) col = vec3(0.96, 0.82, 0.68);
    else if (s < 9.5) col = vec3(0.86, 0.68, 0.22);
    else if (s < 10.5) col = vec3(0.12);
    else if (s < 11.5) col = vec3(0.95);
    else if (s < 12.5) col = pants;
    else if (s < 13.5) col = lp > 0.5 ? pants : skin;
    else col = lp > 0.5 ? pants : vec3(0.95);
    if (flBit(fl, 10.0) > 0.5 && (s > 0.5 && s < 1.5 || s > 11.5 && s < 12.5)) col *= 0.85 + 0.6 * max(0.0, sin(uTime * 18.0 + dot(position, vec3(61.0, 47.0, 53.0))));
    vColor = col;
  }
`;

function tag(g, part, slot, slotFn = null) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv'); g.clearGroups();
  const n = g.attributes.position.count, sl = new Float32Array(n);
  if (slotFn) { const p = g.attributes.position, nr = g.attributes.normal; for (let i = 0; i < n; i++) sl[i] = slotFn(p.getX(i), p.getY(i), p.getZ(i), nr.getX(i), nr.getY(i), nr.getZ(i)); } else sl.fill(slot);
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('aSlot', new THREE.Float32BufferAttribute(sl, 1));
  return g;
}
function limb(a, b, r0, r1, part, slot, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return tag(g, part, slot);
}
function blob(rx, ry, rz, x, y, z, part, slot, ws = 10, hs = 7, slotFn = null) {
  const g = new THREE.SphereGeometry(1, ws, hs); g.scale(rx, ry, rz); g.translate(x, y, z);
  return tag(g, part, slot, slotFn);
}
// parts: 0 hips, 1 torso, 2 head, 3/4/5 L upper arm / forearm / hand, 6/7/8 R, 9/10/11 L thigh / shin / shoe, 12/13/14 R,
// 15 neck, 16/17 pompoms, 18 Pete head, 19 hammer, 20 baton, 21 skirt, 23 ponytail, 24 headset
function bodyGeometry() {
  const P = [];
  P.push(blob(0.18, 0.12, 0.125, 0, 0.93, 0, 0, 0, 10, 6));
  P.push(tag(new THREE.CylinderGeometry(0.2, 0.175, 0.5, 12, 1).scale(1, 1, 0.6).translate(0, 1.16, 0), 1, 1));
  P.push(blob(0.225, 0.08, 0.125, 0, 1.39, 0, 1, 1, 12, 6));
  P.push(limb([0, 1.4, 0], [0, 1.52, 0.01], 0.052, 0.047, 15, 2, 7));
  const hairFn = (x, y, z, nx, ny, nz) => (ny > 0.35 || nz < -0.3 || (ny > 0.05 && nz < 0.1) ? 3 : 2);
  P.push(blob(0.095, 0.12, 0.105, 0, 1.62, 0.0, 2, 2, 12, 9, hairFn));
  P.push(blob(0.017, 0.027, 0.014, 0, 1.6, 0.104, 2, 2, 5, 4));
  for (const L of [1, -1]) {
    const pa = L > 0 ? 3 : 6, x = 0.2 * L;
    P.push(blob(0.07, 0.075, 0.075, x, 1.39, 0, pa, 4, 8, 6));
    P.push(limb([x, 1.4, 0], [0.215 * L, 1.15, 0], 0.056, 0.047, pa, 4));
    P.push(limb([0.215 * L, 1.15, 0], [0.225 * L, 0.89, 0.01], 0.045, 0.036, pa + 1, 5));
    P.push(blob(0.038, 0.06, 0.03, 0.225 * L, 0.84, 0.015, pa + 2, 2, 6, 5));
    const lg = L > 0 ? 9 : 12, lx = 0.1 * L;
    P.push(limb([lx, 0.95, 0], [lx, 0.5, 0.01], 0.092, 0.07, lg, 0));
    P.push(limb([lx, 0.5, 0.01], [lx, 0.2, 0.0], 0.064, 0.05, lg + 1, 13));
    P.push(limb([lx, 0.2, 0.0], [lx, 0.07, 0.0], 0.05, 0.047, lg + 1, 14, 7));
    P.push(blob(0.058, 0.045, 0.13, lx, 0.045, 0.045, lg + 2, 6, 8, 5));
    P.push(blob(0.13, 0.13, 0.13, 0.225 * L, 0.8, 0.02, L > 0 ? 16 : 17, 7, 9, 7)); // pompoms
  }
  // Purdue Pete: giant head with a big chin and a gold hard hat (brim + crown ridge)
  P.push(blob(0.25, 0.27, 0.25, 0, 1.76, 0.02, 18, 8, 14, 10));
  P.push(blob(0.15, 0.1, 0.12, 0, 1.58, 0.15, 18, 8, 10, 6));
  P.push(tag(new THREE.SphereGeometry(0.265, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.88, 0.0), 18, 9));
  P.push(tag(new THREE.CylinderGeometry(0.36, 0.36, 0.035, 18).translate(0, 1.9, 0.04), 18, 9));
  P.push(tag(new THREE.BoxGeometry(0.05, 0.05, 0.5).translate(0, 2.1, 0.0), 18, 9));
  P.push(blob(0.025, 0.03, 0.02, 0.08, 1.8, 0.245, 18, 10, 6, 4)); P.push(blob(0.025, 0.03, 0.02, -0.08, 1.8, 0.245, 18, 10, 6, 4));
  // hammer (right hand, handle forward) and baton (across the hand)
  P.push(limb([-0.225, 0.84, -0.05], [-0.225, 0.84, 0.55], 0.025, 0.022, 19, 9, 6));
  P.push(tag(new THREE.BoxGeometry(0.11, 0.11, 0.26).rotateY(Math.PI / 2).translate(-0.225, 0.84, 0.58), 19, 10));
  P.push(limb([-0.55, 0.84, 0.02], [0.1, 0.84, 0.02], 0.012, 0.012, 20, 11, 6));
  P.push(blob(0.03, 0.03, 0.03, -0.55, 0.84, 0.02, 20, 11, 6, 4)); P.push(blob(0.03, 0.03, 0.03, 0.1, 0.84, 0.02, 20, 11, 6, 4));
  // skirt, ponytail, coach's headset
  P.push(tag(new THREE.CylinderGeometry(0.19, 0.3, 0.26, 14, 1, true).translate(0, 0.82, 0), 21, 12));
  P.push(blob(0.055, 0.13, 0.05, 0, 1.56, -0.13, 23, 3, 7, 6));
  P.push(tag(new THREE.TorusGeometry(0.105, 0.012, 4, 14, Math.PI).rotateY(Math.PI / 2).translate(0, 1.63, 0), 24, 10));
  const g = mergeGeometries(P, false);
  g.computeBoundingSphere();
  return g;
}

/** Floor people pool. add(look) -> index; set(i, x, y, z, ry, h, g); pose(i, mode, phase, amp, param); commit(). */
export function createFloorPeople(ctx, cap = 80) {
  const geo0 = bodyGeometry();
  const geo = new THREE.BufferGeometry();
  for (const k in geo0.attributes) geo.setAttribute(k, geo0.attributes[k]);
  const mk = (n) => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage);
  const iPose = mk(4), iPose2 = mk(4), iCol = mk(4), iLook = mk(4);
  geo.setAttribute('iPose', iPose); geo.setAttribute('iPose2', iPose2); geo.setAttribute('iCol', iCol); geo.setAttribute('iLook', iLook);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 40);
  const U = { uTime: ctx.uniforms?.uTime || { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0 });
  mat.customProgramCacheKey = () => 'mackey-floor-v2';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + COLOR)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 flP_ = position; floorPose(flP_, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = flP_;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStripe;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n if (vStripe.y > 0.5) diffuseColor.rgb *= mix(0.05, 1.0, step(0.5, fract(vStripe.x * 12.0 + 0.25)));');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.name = 'mackey-floor-people';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.count = 0;
  const col = new THREE.Color();
  let n = 0;
  const api = {
    mesh, get count() { return n; }, tris: (geo0.attributes.position.count / 3) | 0,
    /** look: { shirt, pants, skin (0..1), hair (0..1), flags, acc (pompom colour 0 gold / 1 gold+black) } */
    add(look) {
      const i = n++; mesh.count = n;
      col.set(look.shirt || '#ffffff'); mesh.instanceColor.setXYZ(i, col.r, col.g, col.b);
      col.set(look.pants || '#111111'); iCol.setXYZW(i, col.r, col.g, col.b, look.skin ?? 0.3);
      iLook.setXYZW(i, look.flags || 0, look.hair ?? 0.3, look.acc || 0, 0);
      mesh.instanceColor.needsUpdate = true; iCol.needsUpdate = true; iLook.needsUpdate = true;
      api.set(i, 0, -50, 0, 0, 1, 1);
      return i;
    },
    setLook(i, look) {
      if (look.shirt) { col.set(look.shirt); mesh.instanceColor.setXYZ(i, col.r, col.g, col.b); mesh.instanceColor.needsUpdate = true; }
      if (look.flags !== undefined) { iLook.setX(i, look.flags); iLook.needsUpdate = true; }
    },
    set(i, x, y, z, ry, h = 1, g = 1) {
      const M = mesh.instanceMatrix.array, o = i * 16, c = Math.cos(ry), s = Math.sin(ry);
      M[o] = c * g; M[o + 1] = 0; M[o + 2] = -s * g; M[o + 3] = 0;
      M[o + 4] = 0; M[o + 5] = h; M[o + 6] = 0; M[o + 7] = 0;
      M[o + 8] = s * g; M[o + 9] = 0; M[o + 10] = c * g; M[o + 11] = 0;
      M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    },
    pose(i, mode, phase, amp, param) { const a = iPose.array, o = i * 4; a[o] = mode; a[o + 1] = phase; a[o + 2] = amp; a[o + 3] = param; },
    pose2(i, lean, twist, headYaw) { const a = iPose2.array, o = i * 4; a[o] = lean; a[o + 1] = twist; a[o + 2] = headYaw; },
    commit() { mesh.instanceMatrix.needsUpdate = true; iPose.needsUpdate = true; iPose2.needsUpdate = true; },
  };
  return api;
}
