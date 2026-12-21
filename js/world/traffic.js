// Moving traffic & street life: cars, CityBus buses, cyclists / e-scooters and Purdue's squirrels.
//
//   const traffic = buildTraffic(ctx);   // after buildWorld (needs ctx.data); reads ctx.player lazily
//   traffic.update(dt, env);             // every frame
//   traffic.pushOut(pos, radius);        // after player movement: keeps a point out of every moving vehicle
//   ctx.trafficEvents                    // array of event strings pushed here ('horn'); the caller drains it
//
// Everything is spawned in a ring around env.player so the density near the player stays constant, and
// everything is drawn with a handful of InstancedMeshes (one per body type / LOD / rider kind / squirrel).
// Cars follow a road graph built once from ctx.data.roads (oneway honoured, right-hand traffic, lane offset w/4),
// use IDM car-following, slow for curves and turns, stop at the signals that js/world/signals.js draws (same
// junctions, same 58 s cycle and per-junction phase) and yield to the player / the driven Boilermaker Special.
// No per-frame allocation: pools of plain objects, typed arrays, a typed-array spatial hash.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Grid, hash2, pointInPoly } from './util.js';

// Math.hypot is ~10x slower than this in V8, and these run hundreds of times a frame
const hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);

// ------------------------------------------------------------------ constants
const CAR_TYPES = { primary: 13.4, primary_link: 10, secondary: 12.5, secondary_link: 9, tertiary: 11.2, tertiary_link: 8.5, residential: 9.2, unclassified: 8.5, service: 5.2 };
const RIDE_TYPES = { footway: 0, pedestrian: 0, path: 0, cycleway: 1 };
const RIDE_ROADS = { primary: 1, secondary: 1, tertiary: 1, residential: 1, unclassified: 1 };
const BUS_RE = /State Street|Mitch Daniels|Grant Street|Northwestern|3rd Street|Third Street|Stadium Avenue|Russell Street|University Street|Martin Jischke|Harrison Street|Williams Street|Fowler Avenue|Marsteller|Chauncey|River Road|Salisbury|5th Street|Wood Street/;
// signal timing: identical to js/world/signals.js (CYCLE 58 s: 25 s green, 4 s amber, 29 s red; cross street + 29 s)
const SIG_CYCLE = 58, SIG_GREEN = 25, SIG_AMBER = 29;
const SIG_VEH = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'service', 'primary_link', 'secondary_link', 'tertiary_link', 'track']);

const RANK = { primary: 5, primary_link: 4, secondary: 4, secondary_link: 3, tertiary: 3, tertiary_link: 2, residential: 2, unclassified: 2, service: 1 };
const CAR_Y = 0.07, PATH_Y = 0.06, SQ_Y = 0.03;
const HOURLY = [0.22, 0.15, 0.08, 0.06, 0.06, 0.12, 0.35, 0.95, 1.0, 0.8, 0.62, 0.7, 0.8, 0.72, 0.66, 0.78, 0.95, 1.0, 0.8, 0.58, 0.46, 0.38, 0.32, 0.26];
// realistic US car colours (weights): white, black, grey, silver, dark blue, red, then the long tail
const CAR_COLS = [['#ecebe7', 22], ['#121314', 18], ['#5d6268', 16], ['#a9adb1', 14], ['#1c2c4c', 9], ['#8e1a1a', 9], ['#2e3f33', 2.5], ['#c8bfa8', 2], ['#5a3a26', 1.5], ['#6f8fa8', 2], ['#5a1820', 2], ['#b8862b', 1], ['#d8d2c2', 1]];

const tmpC = new THREE.Color();
const lin = (h) => { tmpC.set(h); return [tmpC.r, tmpC.g, tmpC.b]; };
const SQ_FOX = lin('#8e532c'), SQ_GREY = lin('#77716a');
const RIDER_TOPS = ['#cfb991', '#cfb991', '#1c1c1c', '#1c1c1c', '#8a8d90', '#e6e4df', '#2a3550', '#5a1f24', '#2f4a36', '#b5651d', '#6b7f99', '#c28e0e', '#8b1d1d'].map(lin);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapA = (a) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
// allocation-free PRNG
const RNG = new Uint32Array([0x6d2b79f5]);
function rnd() { let x = RNG[0]; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; RNG[0] = x; return RNG[0] / 4294967296; }

// ------------------------------------------------------------------ geometry helpers
// vehicle parts: color, aBody (1 = paint takes instance colour, 0.85 = baked paint, 0.5 = trim/rubber, 0 = glass),
// aLight (0 none, 1 head, 2 tail/brake, 3 police red, 4 police blue, 5 bus sign, 6 lit bus window, 7 police door panel)
function part(g, col, body = 0.5, light = 0) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[3 * i] = col[0]; c[3 * i + 1] = col[1]; c[3 * i + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aBody', new THREE.BufferAttribute(new Float32Array(n).fill(body), 1));
  g.setAttribute('aLight', new THREE.BufferAttribute(new Float32Array(n).fill(light), 1));
  return g;
}
const boxG = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
function rodXY(ax, ay, bx, by, th, wz, z = 0) {
  const len = hypot(bx - ax, by - ay);
  const g = new THREE.BoxGeometry(len, th, wz);
  g.rotateZ(Math.atan2(by - ay, bx - ax));
  g.translate((ax + bx) / 2, (ay + by) / 2, z);
  return g;
}
function roundedShape(pts) {
  const s = new THREE.Shape();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const [x, y, r] = pts[i];
    const [px, py] = pts[(i + n - 1) % n], [qx, qy] = pts[(i + 1) % n];
    if (!r) { if (i) s.lineTo(x, y); else s.moveTo(x, y); continue; }
    const l1 = hypot(x - px, y - py), l2 = hypot(qx - x, qy - y);
    const r1 = Math.min(r, l1 * 0.45), r2 = Math.min(r, l2 * 0.45);
    const ax = x + ((px - x) / l1) * r1, ay = y + ((py - y) / l1) * r1;
    const bx = x + ((qx - x) / l2) * r2, by = y + ((qy - y) / l2) * r2;
    if (i) s.lineTo(ax, ay); else s.moveTo(ax, ay);
    s.quadraticCurveTo(x, y, bx, by);
  }
  s.closePath();
  return s;
}
// side profile (x forward, y up) extruded across the width (z) with a rounded bevel
function extrudeProfile(pts, width, bevel = 0.05) {
  const depth = Math.max(0.01, width - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(roundedShape(pts), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 3 });
  g.translate(0, 0, -depth / 2);
  return g;
}
function wheelG(r, w, x, z, seg = 12) { const g = new THREE.CylinderGeometry(r, r, w, seg); g.rotateX(Math.PI / 2); g.translate(x, r, z); return g; }
function archG(r, x, y, z, side) { const g = new THREE.CircleGeometry(r, 8, 0, Math.PI); if (side < 0) g.rotateY(Math.PI); g.translate(x, y, z); return g; }
function shadowG(L, W) { const g = new THREE.PlaneGeometry(L, W); g.rotateX(-Math.PI / 2); g.translate(0, -CAR_Y + 0.025, 0); return g; }

const WHITE = [1, 1, 1], DARK = lin('#16181a'), TRIM = lin('#26282b'), GLASS = lin('#1a242d'), TYRE = lin('#121212');
const RIM = lin('#9a9ea3'), TAIL = lin('#6a0e0e'), HEAD = lin('#f0ede4'), SHADOW = lin('#070707'), GOLD = lin('#cfb991');
const BUS_BLUE = lin('#1f4e9c'), BUS_WHITE = lin('#eef0f2'), CHROME = lin('#c8ccd0');

// shared car details: wheels with dark arches, bumpers, lamps, mirrors, contact shadow
function carDetails(P, o) {
  const { L, W, r, wf, wr, yHead, yTail, bumpY, mirrorX, mirrorY } = o;
  for (const wx of [wf, wr]) for (const sd of [-1, 1]) {
    P.push(part(archG(r + 0.07, wx, r, sd * (W / 2 + 0.004), sd), DARK, 0.5));
    P.push(part(wheelG(r, 0.22, wx, sd * (W / 2 - 0.09)), TYRE, 0.5));
    P.push(part(wheelG(r * 0.6, 0.23, wx, sd * (W / 2 - 0.09), 10), RIM, 0.5));
  }
  P.push(part(boxG(0.16, 0.2, W * 0.97, L / 2 + 0.01, bumpY, 0), TRIM, 0.5));
  P.push(part(boxG(0.16, 0.2, W * 0.97, -L / 2 - 0.01, bumpY + 0.02, 0), TRIM, 0.5));
  P.push(part(boxG(0.06, 0.16, W * 0.36, L / 2 + 0.06, yHead - 0.12, 0), DARK, 0.5)); // grille (lamps and grille sit proud of the 5 cm body bevel)
  for (const sd of [-1, 1]) {
    P.push(part(boxG(0.12, o.headH || 0.12, 0.34, L / 2 + 0.04, yHead, sd * (W / 2 - 0.3)), HEAD, 0.5, 1));
    P.push(part(boxG(0.12, o.tailH || 0.13, 0.32, -L / 2 - 0.04, yTail, sd * (W / 2 - 0.28)), TAIL, 0.5, 2));
    P.push(part(boxG(0.14, 0.1, 0.16, mirrorX, mirrorY, sd * (W / 2 + 0.08)), WHITE, 1));
  }
  P.push(part(shadowG(L + 0.3, W + 0.25), SHADOW, 0.5));
}
// glass greenhouse + roof + pillars
function greenhouse(P, x0, x1, x2, x3, belt, roofY, Wg, bx) {
  P.push(part(extrudeProfile([[x0, belt - 0.04, 0], [x1, roofY, 0.1], [x2, roofY, 0.1], [x3, belt - 0.04, 0]], Wg, 0.03), GLASS, 0));
  P.push(part(boxG(x1 - x2 + 0.08, 0.05, Wg - 0.03, (x1 + x2) / 2, roofY + 0.03, 0), WHITE, 1));
  for (const sd of [-1, 1]) {
    P.push(part(rodXY(x0, belt, x1, roofY, 0.07, 0.06, sd * Wg / 2), WHITE, 1));
    P.push(part(rodXY(x2, roofY, x3, belt, 0.1, 0.06, sd * Wg / 2), WHITE, 1));
  }
  if (bx !== null) P.push(part(boxG(0.1, roofY - belt, Wg + 0.02, bx, (roofY + belt) / 2, 0), WHITE, 1));
}

// 0 sedan (+ police livery/lightbar collapsed unless flagged), 1 SUV, 2 pickup, 3 Purdue fleet van
function carGeometry(kind) {
  const P = [];
  if (kind === 0) {
    const W = 1.82;
    P.push(part(extrudeProfile([[-2.32, 0.38, 0.1], [2.32, 0.38, 0.1], [2.37, 0.68, 0.14], [2.16, 0.83, 0.3], [0.95, 0.95, 0.1], [-1.6, 0.98, 0.1], [-2.24, 0.95, 0.16], [-2.35, 0.7, 0.1]], W), WHITE, 1));
    greenhouse(P, 1.0, 0.18, -0.95, -1.86, 0.97, 1.41, W * 0.84, -0.36);
    carDetails(P, { L: 4.7, W, r: 0.33, wf: 1.42, wr: -1.38, yHead: 0.72, yTail: 0.83, bumpY: 0.46, mirrorX: 0.88, mirrorY: 1.03 });
    // police: white door panels (body colour otherwise) + red/blue lightbar (collapsed unless flagged)
    for (const sd of [-1, 1]) P.push(part(boxG(2.0, 0.42, 0.012, -0.2, 0.72, sd * (W / 2 + 0.056)), WHITE, 1, 7));
    P.push(part(boxG(0.3, 0.1, 0.6, -0.38, 1.5, -0.3), lin('#5a0a0a'), 0.5, 3));
    P.push(part(boxG(0.3, 0.1, 0.6, -0.38, 1.5, 0.3), lin('#0a1a5a'), 0.5, 4));
  } else if (kind === 1) {
    const W = 1.95;
    P.push(part(extrudeProfile([[-2.4, 0.5, 0.1], [2.4, 0.5, 0.1], [2.45, 0.85, 0.15], [2.28, 1.07, 0.22], [1.2, 1.17, 0.08], [-2.3, 1.2, 0.08], [-2.43, 0.92, 0.1]], W), WHITE, 1));
    greenhouse(P, 1.25, 0.32, -2.18, -2.36, 1.18, 1.79, W * 0.86, -0.55);
    for (const sd of [-1, 1]) P.push(part(boxG(1.9, 0.05, 0.05, -0.9, 1.86, sd * W * 0.36), TRIM, 0.5)); // roof rails
    carDetails(P, { L: 4.85, W, r: 0.38, wf: 1.5, wr: -1.45, yHead: 0.94, yTail: 1.05, bumpY: 0.58, mirrorX: 1.12, mirrorY: 1.25, tailH: 0.26 });
  } else if (kind === 2) {
    const W = 2.0;
    P.push(part(extrudeProfile([[-2.8, 0.56, 0.08], [2.8, 0.56, 0.1], [2.84, 0.95, 0.12], [2.7, 1.18, 0.18], [1.35, 1.24, 0.06], [-2.8, 1.24, 0.05]], W), WHITE, 1));
    greenhouse(P, 1.4, 0.55, -0.72, -0.84, 1.22, 1.9, W * 0.86, null);
    P.push(part(boxG(1.85, 0.06, W - 0.16, -1.85, 1.29, 0), DARK, 0.5));    // tonneau cover over the bed
    P.push(part(boxG(0.08, 0.5, W * 0.86, -0.82, 1.45, 0), WHITE, 1));       // cab back wall below window
    carDetails(P, { L: 5.6, W, r: 0.4, wf: 1.75, wr: -1.85, yHead: 1.0, yTail: 1.04, bumpY: 0.6, mirrorX: 1.3, mirrorY: 1.32, tailH: 0.28, headH: 0.16 });
  } else {
    const W = 2.05;
    P.push(part(extrudeProfile([[-2.74, 0.46, 0.08], [2.74, 0.46, 0.1], [2.78, 0.85, 0.15], [2.56, 1.15, 0.25], [1.85, 1.32, 0.12], [0.98, 2.52, 0.25], [-2.7, 2.58, 0.12], [-2.77, 0.8, 0.08]], W), WHITE, 1));
    P.push(part(rodXY(1.87, 1.36, 1.02, 2.46, 0.03, W * 0.9), GLASS, 0));     // windshield
    for (const sd of [-1, 1]) {
      P.push(part(boxG(0.9, 0.62, 0.02, 1.15, 1.72, sd * (W / 2 + 0.05)), GLASS, 0));       // cab windows
      P.push(part(boxG(4.2, 0.14, 0.012, -0.6, 1.12, sd * (W / 2 + 0.056)), GOLD, 0.85));  // old-gold stripe
      P.push(part(boxG(4.2, 0.03, 0.012, -0.6, 1.21, sd * (W / 2 + 0.056)), DARK, 0.5));
    }
    P.push(part(boxG(0.02, 0.5, 1.6, -2.79, 1.85, 0), GLASS, 0));             // rear door windows
    carDetails(P, { L: 5.5, W, r: 0.36, wf: 1.85, wr: -1.75, yHead: 1.0, yTail: 1.2, bumpY: 0.55, mirrorX: 1.6, mirrorY: 1.55, tailH: 0.5, headH: 0.16 });
  }
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}
// Lafayette CityBus: 12 m, white with blue skirt and window band
function busGeometry() {
  const P = [], L = 12, W = 2.55;
  P.push(part(extrudeProfile([[-6, 0.38, 0.12], [6, 0.38, 0.12], [6.02, 2.9, 0.3], [5.6, 3.15, 0.25], [-5.85, 3.15, 0.2], [-6, 2.9, 0.15]], W, 0.06), BUS_WHITE, 0.85));
  for (const sd of [-1, 1]) {
    const z = sd * (W / 2 + 0.065);
    P.push(part(boxG(11.9, 0.5, 0.012, 0, 0.66, z), BUS_BLUE, 0.85));            // blue skirt
    P.push(part(boxG(10.2, 0.92, 0.012, -0.6, 1.92, z), GLASS, 0, 6));           // window band (lit at night)
    P.push(part(boxG(10.3, 0.12, 0.014, -0.6, 2.46, z), BUS_BLUE, 0.85));
    for (const wx of [3.95, -2.55]) {
      P.push(part(archG(0.62, wx, 0.5, sd * (W / 2 + 0.07), sd), DARK, 0.5));
      P.push(part(wheelG(0.5, 0.3, wx, sd * (W / 2 - 0.14)), TYRE, 0.5));
      P.push(part(wheelG(0.3, 0.31, wx, sd * (W / 2 - 0.14), 10), CHROME, 0.5));
    }
    P.push(part(boxG(0.12, 0.16, 0.34, 6.08, 0.78, sd * 0.88), HEAD, 0.5, 1));
    P.push(part(boxG(0.12, 0.3, 0.24, -6.08, 0.95, sd * 0.95), TAIL, 0.5, 2));
  }
  P.push(part(boxG(1.0, 2.0, 0.014, 5.0, 1.42, W / 2 + 0.07), GLASS, 0));     // front door (right side)
  P.push(part(boxG(1.0, 2.0, 0.014, -0.2, 1.42, W / 2 + 0.07), GLASS, 0));    // rear door
  P.push(part(boxG(0.03, 1.55, W * 0.9, 6.07, 1.75, 0), GLASS, 0));           // windshield
  P.push(part(boxG(0.03, 0.3, W * 0.72, 6.08, 2.75, 0), lin('#2a1a08'), 0.5, 5)); // destination sign
  P.push(part(boxG(0.03, 0.8, W * 0.7, -6.07, 2.05, 0), GLASS, 0));           // rear window
  P.push(part(boxG(0.2, 0.22, W * 0.98, 6.1, 0.5, 0), BUS_BLUE, 0.85));       // bumpers
  P.push(part(boxG(0.2, 0.22, W * 0.98, -6.1, 0.5, 0), TRIM, 0.5));
  P.push(part(boxG(2.6, 0.32, 1.7, -1.5, 3.3, 0), lin('#d6d8da'), 0.85));    // roof AC pod
  P.push(part(boxG(0.25, 0.08, 0.6, 6.08, 1.6, 0.0), DARK, 0.5));             // bike rack
  P.push(part(shadowG(L + 0.4, W + 0.3), SHADOW, 0.5));
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}
// far LOD: 4.6 x 1.47 x 1.85 box car with lamps (instance-scaled per type)
function carLoGeometry() {
  const P = [
    part(boxG(4.6, 0.6, 1.85, 0, 0.68, 0), WHITE, 1),
    part(boxG(2.3, 0.48, 1.6, -0.35, 1.22, 0), GLASS, 0),
    part(boxG(2.1, 0.04, 1.55, -0.35, 1.47, 0), WHITE, 1),
    part(boxG(0.05, 0.13, 1.4, 2.31, 0.78, 0), HEAD, 0.5, 1),
    part(boxG(0.05, 0.14, 1.45, -2.31, 0.85, 0), TAIL, 0.5, 2),
    part(boxG(4.4, 0.36, 1.7, 0, 0.2, 0), TYRE, 0.5),
  ];
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}

// riders (local +x forward). aCat: 0 skin 1 top 2 pants 3 frame 4 dark 5 hair/helmet 6 shoes 7 bag; aPart 1/2 = legs
function rpart(g, cat, prt = 0, pivot = [0, 0]) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count;
  g.setAttribute('aCat', new THREE.BufferAttribute(new Float32Array(n).fill(cat), 1));
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(prt), 1));
  const pv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { pv[2 * i] = pivot[0]; pv[2 * i + 1] = pivot[1]; }
  g.setAttribute('aPivot', new THREE.BufferAttribute(pv, 2));
  return g;
}
function riderTop(P, hipX, hipY, shX, shY, barX, barY, lean) {
  const torsoT = 0.22;
  P.push(rpart(rodXY(hipX, hipY, shX, shY, torsoT, 0.34), 1));
  // backpack behind the torso
  const tx = shX - hipX, ty = shY - hipY, tl = hypot(tx, ty), nx = -ty / tl, ny = tx / tl;
  const mx = (hipX + shX) / 2 + nx * 0.17, my = (hipY + shY) / 2 + ny * 0.17;
  P.push(rpart(rodXY(mx - tx / tl * 0.18, my - ty / tl * 0.18, mx + tx / tl * 0.18, my + ty / tl * 0.18, 0.13, 0.28), 7));
  const hx = shX + 0.05 + lean * 0.05, hy = shY + 0.17;
  const head = new THREE.SphereGeometry(0.11, 8, 6); head.translate(hx, hy, 0);
  P.push(rpart(head, 0));
  const hair = new THREE.SphereGeometry(0.122, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5); hair.translate(hx - 0.01, hy + 0.02, 0);
  P.push(rpart(hair, 5));
  for (const sd of [-1, 1]) {
    P.push(rpart(rodXY(shX, shY - 0.04, barX, barY, 0.085, 0.085, sd * 0.19), 1));
    P.push(rpart(boxG(0.09, 0.09, 0.09, barX, barY, sd * 0.22), 0));
  }
}
function bikeRiderGeometry() {
  const P = [];
  for (const x of [-0.52, 0.52]) { const t = new THREE.TorusGeometry(0.33, 0.03, 4, 12); t.translate(x, 0.34, 0); P.push(rpart(t, 4)); }
  const f = 0.04;
  for (const [a, b, c, d, w] of [[-0.25, 0.8, 0.36, 0.82, f], [-0.05, 0.36, 0.38, 0.8, f], [-0.05, 0.36, -0.26, 0.84, f], [-0.52, 0.34, -0.05, 0.36, 0.03], [-0.52, 0.34, -0.25, 0.8, 0.03], [0.52, 0.34, 0.38, 0.86, 0.035]])
    P.push(rpart(rodXY(a, b, c, d, w, w), 3));
  P.push(rpart(boxG(0.05, 0.05, 0.52, 0.38, 0.98, 0), 4));
  P.push(rpart(boxG(0.24, 0.06, 0.12, -0.27, 0.88, 0), 4));
  // legs: hip -> pedal, swing about the hip in the shader
  const hip = [-0.24, 0.96];
  for (const [sd, prt] of [[-1, 1], [1, 2]]) {
    P.push(rpart(rodXY(hip[0], hip[1], 0.0, 0.36, 0.13, 0.13, sd * 0.11), 2, prt, hip));
    P.push(rpart(boxG(0.24, 0.08, 0.11, 0.04, 0.32, sd * 0.11), 6, prt, hip));
  }
  riderTop(P, -0.24, 0.98, 0.1, 1.46, 0.37, 0.99, 1);
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}
function scooterRiderGeometry() {
  const P = [];
  P.push(rpart(boxG(0.82, 0.06, 0.17, -0.05, 0.13, 0), 3));
  for (const x of [-0.42, 0.42]) P.push(rpart(wheelG(0.1, 0.06, x, 0), 4));
  P.push(rpart(rodXY(0.42, 0.14, 0.34, 1.08, 0.045, 0.045), 3));
  P.push(rpart(boxG(0.045, 0.045, 0.5, 0.34, 1.08, 0), 4));
  const hip = [-0.02, 0.95];
  for (const [sd, prt] of [[-1, 0.1], [1, 0.1]]) {
    P.push(rpart(rodXY(sd < 0 ? 0.08 : -0.12, 0.17, hip[0], hip[1], 0.13, 0.13, sd * 0.09), 2));
    P.push(rpart(boxG(0.25, 0.08, 0.1, sd < 0 ? 0.12 : -0.08, 0.2, sd * 0.09), 6));
  }
  riderTop(P, -0.02, 0.97, 0.06, 1.5, 0.34, 1.08, 0);
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}
// squirrel (local +x forward, origin on the ground under the body); fur parts take the instance colour
function squirrelGeometry() {
  const P = [];
  const sp = (r, sx, sy, sz, x, y, z, col) => { const g = new THREE.SphereGeometry(r, 7, 5); g.scale(sx, sy, sz); g.translate(x, y, z); P.push(part(g, col, 1)); };
  const F = WHITE, BELLY = [1.25, 1.2, 1.1], EYE = lin('#050505');
  sp(1, 0.13, 0.085, 0.075, 0, 0.11, 0, F);
  sp(1, 0.09, 0.05, 0.06, 0.03, 0.085, 0, BELLY);
  sp(1, 0.062, 0.056, 0.052, 0.125, 0.17, 0, F);
  sp(1, 0.035, 0.03, 0.03, 0.172, 0.158, 0, F);
  for (const sd of [-1, 1]) {
    sp(1, 0.012, 0.012, 0.012, 0.158, 0.188, sd * 0.032, EYE);
    const ear = new THREE.ConeGeometry(0.016, 0.04, 4); ear.translate(0.11, 0.232, sd * 0.026); P.push(part(ear, F, 1));
    sp(1, 0.05, 0.05, 0.035, -0.06, 0.085, sd * 0.045, F);              // haunch
    P.push(part(boxG(0.03, 0.07, 0.02, 0.075, 0.035, sd * 0.035), F, 1)); // front legs
  }
  for (const [x, y, r] of [[-0.135, 0.12, 0.05], [-0.19, 0.2, 0.06], [-0.205, 0.3, 0.066], [-0.16, 0.375, 0.056]]) sp(1, r, r, r * 0.8, x, y, 0, [1.1, 1.05, 0.98]);
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ materials
function vehMaterial(ctx) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.4 });
  m.customProgramCacheKey = () => 'traffic-veh-v1';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = ctx.uniforms.uNight;
    sh.uniforms.uTime = ctx.uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBody; attribute float aLight; attribute vec4 iData;\nvarying float vBody; varying float vLight; varying vec4 vData;')
      .replace('#include <color_vertex>', `
        vColor = vec3(1.0);
        #ifdef USE_COLOR
          vColor *= color;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vec3 ic_ = instanceColor;
          if (aLight > 6.5 && iData.y > 0.5) ic_ = vec3(0.92);
          vColor *= mix(vec3(1.0), ic_, step(0.95, aBody));
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBody = aBody; vLight = aLight; vData = iData;
        if (aLight > 2.5 && aLight < 4.5 && iData.y < 0.5) transformed = vec3(0.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight; uniform float uTime;\nvarying float vBody; varying float vLight; varying vec4 vData;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vBody < 0.25 ? 0.06 : (vBody < 0.75 ? 0.72 : 0.3);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vBody < 0.25 ? 0.6 : (vBody < 0.75 ? 0.05 : 0.45);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vLight > 0.5 && vLight < 6.5) {
          vec3 e_;
          if (vLight < 1.5) e_ = vec3(1.0, 0.92, 0.78) * (0.06 + uNight * 3.2);
          else if (vLight < 2.5) e_ = vec3(1.0, 0.04, 0.02) * (0.08 + uNight * 1.1 + vData.x * 2.8);
          else if (vLight < 3.5) e_ = vec3(1.0, 0.05, 0.05) * (0.1 + step(1.5, vData.y) * step(0.0, sin(uTime * 13.0 + vData.z * 6.28)) * 5.0);
          else if (vLight < 4.5) e_ = vec3(0.1, 0.25, 1.0) * (0.1 + step(1.5, vData.y) * step(0.0, -sin(uTime * 13.0 + vData.z * 6.28)) * 5.0);
          else if (vLight < 5.5) e_ = vec3(1.0, 0.62, 0.12) * (0.7 + uNight * 1.6);
          else e_ = vec3(1.0, 0.86, 0.62) * uNight * 0.45;
          totalEmissiveRadiance += e_;
        }`);
  };
  return m;
}
function riderMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  m.customProgramCacheKey = () => 'traffic-rider-v1';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCat; attribute float aPart; attribute vec2 aPivot; attribute vec4 iRide;\nvarying vec3 vRC;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (aPart > 0.5) {
          float a_ = sin(iRide.z + (aPart > 1.5 ? 3.14159 : 0.0)) * iRide.w;
          vec2 q_ = transformed.xy - aPivot;
          float c_ = cos(a_), s_ = sin(a_);
          transformed.xy = aPivot + vec2(c_ * q_.x - s_ * q_.y, s_ * q_.x + c_ * q_.y);
        }
        {
          vec3 c_ = vec3(0.1);
          float k_ = iRide.x, f_ = iRide.y;
          if (aCat < 0.5) c_ = k_ < 0.3 ? vec3(0.82, 0.6, 0.47) : (k_ < 0.55 ? vec3(0.6, 0.4, 0.28) : (k_ < 0.8 ? vec3(0.92, 0.72, 0.58) : vec3(0.36, 0.23, 0.16)));
          #ifdef USE_INSTANCING_COLOR
          else if (aCat < 1.5) c_ = instanceColor;
          #endif
          else if (aCat < 2.5) { float p_ = fract(k_ * 7.13); c_ = p_ < 0.45 ? vec3(0.17, 0.24, 0.38) : (p_ < 0.7 ? vec3(0.08, 0.1, 0.15) : (p_ < 0.85 ? vec3(0.06) : vec3(0.55, 0.47, 0.35))); }
          else if (aCat < 3.5) c_ = f_ < 0.25 ? vec3(0.05) : (f_ < 0.45 ? vec3(0.75) : (f_ < 0.6 ? vec3(0.45, 0.06, 0.06) : (f_ < 0.75 ? vec3(0.08, 0.5, 0.45) : (f_ < 0.88 ? vec3(0.6, 0.48, 0.25) : vec3(0.1, 0.18, 0.4)))));
          else if (aCat < 4.5) c_ = vec3(0.04);
          else if (aCat < 5.5) c_ = fract(k_ * 5.3) < 0.35 ? vec3(0.06, 0.04, 0.03) : (fract(k_ * 5.3) < 0.6 ? vec3(0.25, 0.16, 0.08) : (fract(k_ * 5.3) < 0.8 ? vec3(0.08) : vec3(0.7, 0.62, 0.38)));
          else if (aCat < 6.5) c_ = fract(k_ * 3.7) < 0.5 ? vec3(0.85) : vec3(0.08);
          else { float b_ = fract(k_ * 11.1); c_ = b_ < 0.4 ? vec3(0.05) : (b_ < 0.6 ? vec3(0.1, 0.13, 0.25) : (b_ < 0.8 ? vec3(0.35) : vec3(0.72, 0.6, 0.38))); }
          vRC = c_;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRC;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vRC;');
  };
  return m;
}

// ------------------------------------------------------------------ road graphs
// Splits ways at shared vertices (and sharp bends), snaps endpoints within `snap` m into nodes.
function buildGraph(roads, accept, { snap = 1.5, bend = 0.6, tjoin = null } = {}) {
  const ways = [];
  for (let id = 0; id < roads.length; id++) {
    const r = roads[id];
    if (!r.p || r.p.length < 4) continue;
    const a = accept(r);
    if (a) ways.push({ r, a });
  }
  const vkey = (x, z) => (Math.round(x * 10) + 300000) * 1000000 + (Math.round(z * 10) + 300000);
  const use = new Map();
  for (const { r } of ways) {
    const p = r.p, n = p.length / 2;
    for (let i = 0; i < n; i++) { const k = vkey(p[2 * i], p[2 * i + 1]); use.set(k, (use.get(k) || 0) + (i === 0 || i === n - 1 ? 2 : 1)); }
  }
  const nx = [], nz = [], idOf = new Map(), ng = new Grid(4);
  const nodeAt = (x, z) => {
    const k = vkey(x, z);
    let id = idOf.get(k);
    if (id !== undefined) return id;
    let best = -1, bd = snap * snap;
    ng.query(x, z, snap, (j) => { const d = (nx[j] - x) ** 2 + (nz[j] - z) ** 2; if (d < bd) { bd = d; best = j; } });
    if (best < 0) { best = nx.length; nx.push(x); nz.push(z); ng.add(x, z, best); }
    idOf.set(k, best);
    return best;
  };
  const edges = [];
  for (const { r, a } of ways) {
    const p = r.p, n = p.length / 2;
    let start = nodeAt(p[0], p[1]);
    let pts = [nx[start], nz[start]];
    for (let i = 1; i < n; i++) {
      const x = p[2 * i], z = p[2 * i + 1];
      let isNode = i === n - 1 || use.get(vkey(x, z)) > 1;
      if (!isNode) {
        const ax = x - p[2 * i - 2], az = z - p[2 * i - 1], bx = p[2 * i + 2] - x, bz = p[2 * i + 3] - z;
        const la = hypot(ax, az), lb = hypot(bx, bz);
        if (la > 1e-3 && lb > 1e-3 && (ax * bx + az * bz) / (la * lb) < Math.cos(bend)) isNode = true;
      }
      if (!isNode) { pts.push(x, z); continue; }
      const end = nodeAt(x, z);
      pts.push(nx[end], nz[end]);
      // drop zero-length segments
      const P = [pts[0], pts[1]];
      for (let k = 2; k < pts.length; k += 2) if (hypot(pts[k] - P[P.length - 2], pts[k + 1] - P[P.length - 1]) > 0.05) P.push(pts[k], pts[k + 1]);
      if (P.length >= 4 && !(start === end && P.length < 8)) {
        const cum = new Float32Array(P.length / 2);
        for (let k = 1; k < P.length / 2; k++) cum[k] = cum[k - 1] + hypot(P[2 * k] - P[2 * k - 2], P[2 * k + 1] - P[2 * k - 1]);
        edges.push({ a: start, b: end, pts: new Float32Array(P), cum, len: cum[cum.length - 1], r, ...a });
      }
      start = end;
      pts = [nx[end], nz[end]];
    }
  }
  if (tjoin) joinDangling(edges, nx, nz, tjoin);
  const N = nx.length, nodeEdges = Array.from({ length: N }, () => []);
  edges.forEach((e, i) => { e.id = i; nodeEdges[e.a].push(i); if (e.b !== e.a) nodeEdges[e.b].push(i); });
  return { nx: Float64Array.from(nx), nz: Float64Array.from(nz), N, edges, nodeEdges };
}

// T-junctions: OSM ways that end on (or just short of) another way without sharing a vertex leave a dangling node.
// Join each dangling node within tjoin(edge) m of another edge by splitting that edge at the projection.
function mkCum(P) {
  const cum = new Float32Array(P.length / 2);
  for (let k = 1; k < P.length / 2; k++) cum[k] = cum[k - 1] + hypot(P[2 * k] - P[2 * k - 2], P[2 * k + 1] - P[2 * k - 1]);
  return cum;
}
function sliceEdge(e, s0, s1, a, b, nx, nz) {
  const P = [nx[a], nz[a]], cum = e.cum, p = e.pts;
  for (let k = 1; k < cum.length - 1; k++) if (cum[k] > s0 + 0.05 && cum[k] < s1 - 0.05) P.push(p[2 * k], p[2 * k + 1]);
  P.push(nx[b], nz[b]);
  const pts = new Float32Array(P), c = mkCum(pts);
  return { ...e, a, b, pts, cum: c, len: c[c.length - 1] };
}
function joinDangling(edges, nx, nz, tjoin) {
  const degc = new Int32Array(nx.length), own = new Int32Array(nx.length).fill(-1);
  edges.forEach((e, i) => { degc[e.a]++; degc[e.b]++; own[e.a] = i; own[e.b] = i; });
  const sg = new Grid(25);
  edges.forEach((e, ei) => {
    const p = e.pts;
    for (let k = 0; k < p.length / 2 - 1; k++) sg.addBox(Math.min(p[2 * k], p[2 * k + 2]) - 1, Math.min(p[2 * k + 1], p[2 * k + 3]) - 1, Math.max(p[2 * k], p[2 * k + 2]) + 1, Math.max(p[2 * k + 1], p[2 * k + 3]) + 1, ei * 4096 + k);
  });
  const req = new Map();
  for (let n = 0; n < nx.length; n++) {
    if (degc[n] !== 1) continue;
    const x = nx[n], z = nz[n];
    let best = null, bd = Infinity;
    sg.query(x, z, 10, (it) => {
      const ei = Math.floor(it / 4096), k = it % 4096, e = edges[ei];
      if (e.a === n || e.b === n || ei === own[n]) return;
      const p = e.pts, ax = p[2 * k], az = p[2 * k + 1], dx = p[2 * k + 2] - ax, dz = p[2 * k + 3] - az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t, qz = az + dz * t, d = hypot(qx - x, qz - z);
      if (d < tjoin(e) && d < bd) { bd = d; best = { ei, n, s: e.cum[k] + t * Math.sqrt(l2), x: qx, z: qz }; }
    });
    if (best) { let a = req.get(best.ei); if (!a) req.set(best.ei, (a = [])); a.push(best); }
  }
  const remap = (n, m) => { // move dangling node n onto node m (its own edge's endpoint follows)
    const e = edges[own[n]];
    if (!e) return;
    if (e.a === n) e.a = m; if (e.b === n) e.b = m;
    const P = e.pts;
    if (e.a === m) { P[0] = nx[m]; P[1] = nz[m]; } else { P[P.length - 2] = nx[m]; P[P.length - 1] = nz[m]; }
    e.cum = mkCum(P); e.len = e.cum[e.cum.length - 1];
  };
  // pass 1: cut positions + new nodes; pass 2: move dangling ends; pass 3: slice the split edges
  const remaps = [], cutsOf = new Map();
  edges.forEach((e, ei) => {
    const R = req.get(ei);
    if (!R) return;
    R.sort((p, q) => p.s - q.s);
    const cuts = [];
    for (const r of R) {
      if (r.s < 1.2) { remaps.push(r.n, e.a); continue; }
      if (r.s > e.len - 1.2) { remaps.push(r.n, e.b); continue; }
      const last = cuts[cuts.length - 1];
      if (last && r.s - last[0] < 2) { remaps.push(r.n, last[1]); continue; }
      const m = nx.length; nx.push(r.x); nz.push(r.z);
      cuts.push([r.s, m]);
      remaps.push(r.n, m);
    }
    if (cuts.length) cutsOf.set(ei, cuts);
  });
  for (let i = 0; i < remaps.length; i += 2) remap(remaps[i], remaps[i + 1]);
  const out = [];
  edges.forEach((e, ei) => {
    const cuts = cutsOf.get(ei);
    if (!cuts) { out.push(e); return; }
    let s0 = 0, a = e.a;
    for (const [sc, m] of cuts) { out.push(sliceEdge(e, s0, sc, a, m, nx, nz)); s0 = sc; a = m; }
    out.push(sliceEdge(e, s0, e.len, a, e.b, nx, nz));
  });
  edges.length = 0;
  for (const e of out) if (e.len > 0.3 && !(e.a === e.b && e.len < 8)) edges.push(e);
}

// scratch output of edge evaluation
const EV = { x: 0.5, z: 0.5, tx: 1, tz: 0.5, seg: 0, q: 0.5 };
function evalEdge(e, es, seg) { EV.q = es; evalEdgeQ(e, seg); }
function evalEdgeQ(e, seg) {
  const es = EV.q;
  const cum = e.cum, p = e.pts, n = cum.length;
  if (seg < 0) seg = 0; else if (seg > n - 2) seg = n - 2;
  while (seg < n - 2 && es > cum[seg + 1]) seg++;
  while (seg > 0 && es < cum[seg]) seg--;
  const L = cum[seg + 1] - cum[seg] || 1e-6;
  let t = (es - cum[seg]) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ax = p[2 * seg], az = p[2 * seg + 1], bx = p[2 * seg + 2], bz = p[2 * seg + 3];
  EV.x = ax + (bx - ax) * t; EV.z = az + (bz - az) * t;
  EV.tx = (bx - ax) / L; EV.tz = (bz - az) / L; EV.seg = seg;
}
function evalLane(l, s, seg) { EV.q = s; evalLaneQ(l, seg); }
function evalLaneQ(l, seg) {
  if (l.dir) { EV.q = l.len - EV.q; evalEdgeQ(l.e, seg); EV.tx = -EV.tx; EV.tz = -EV.tz; } else evalEdgeQ(l.e, seg);
}

// junctions exactly as js/world/signals.js derives them (same segment grid, same clustering, same phase)
function signalJunctions(data) {
  const grid = new Grid(30);
  for (let id = 0; id < data.roads.length; id++) {
    const r = data.roads[id];
    const p = r.p;
    if (!p || p.length < 4) continue;
    const veh = SIG_VEH.has(r.t);
    let w = r.w || (veh ? 6 : 2);
    w = veh ? Math.min(w, 24) : r.fw === 'crossing' ? Math.min(w, 4) : Math.min(w, 8);
    const hw = w / 2;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
      const l = hypot(bx - ax, bz - az);
      if (l < 1e-3) continue;
      const dx = (bx - ax) / l, dz = (bz - az) / l;
      const s = { ax, az, bx, bz, dx, dz, hw, veh, id };
      grid.addBox(Math.min(ax, bx) - hw, Math.min(az, bz) - hw, Math.max(ax, bx) + hw, Math.max(az, bz) + hw, s);
    }
  }
  const SG = data.signals || [];
  const out = [];
  for (let i = 0; i < SG.length; i += 2) {
    const x = SG[i], z = SG[i + 1];
    if (out.some((j) => (j.x - x) ** 2 + (j.z - z) ** 2 < 24 * 24)) continue;
    const byRoad = new Map();
    grid.query(x, z, 16, (s) => {
      if (!s.veh) return;
      const l2 = (s.bx - s.ax) ** 2 + (s.bz - s.az) ** 2;
      let t = ((x - s.ax) * (s.bx - s.ax) + (z - s.az) * (s.bz - s.az)) / l2; t = Math.max(0, Math.min(1, t));
      const qx = s.ax + (s.bx - s.ax) * t, qz = s.az + (s.bz - s.az) * t;
      const d = hypot(qx - x, qz - z);
      if (d > s.hw + 6) return;
      const e = byRoad.get(s.id);
      if (!e || d < e.d) byRoad.set(s.id, { s, d, qx, qz });
    });
    if (!byRoad.size) continue;
    const list = [...byRoad.values()].sort((a, b) => b.s.hw - a.s.hw || a.d - b.d);
    const r1 = list[0];
    let r2 = null, best = 0.45;
    for (const e of list) {
      const c = Math.abs(r1.s.dx * e.s.dz - r1.s.dz * e.s.dx);
      if (c > best) { best = c; r2 = e; }
    }
    let jx = r1.qx, jz = r1.qz;
    if (r2) {
      const ax = r1.s.ax, az = r1.s.az, dx1 = r1.s.dx, dz1 = r1.s.dz, bx = r2.s.ax, bz = r2.s.az, dx2 = r2.s.dx, dz2 = r2.s.dz;
      const den = dx1 * dz2 - dz1 * dx2;
      if (Math.abs(den) > 1e-3) {
        const t = ((bx - ax) * dz2 - (bz - az) * dx2) / den;
        const px = ax + dx1 * t, pz = az + dz1 * t;
        if (hypot(px - x, pz - z) < 20) { jx = px; jz = pz; }
      }
    }
    out.push({ x: jx, z: jz, d1x: r1.s.dx, d1z: r1.s.dz, h1: r1.s.hw, d2x: r2 ? r2.s.dx : 0, d2z: r2 ? r2.s.dz : 0, h2: r2 ? r2.s.hw : 0, two: !!r2, phase: hash2(jx, jz) * SIG_CYCLE });
  }
  return { junctions: out, grid };
}

// ------------------------------------------------------------------ main
export function buildTraffic(ctx, opts = {}) {
  if (opts.seed) RNG[0] = opts.seed >>> 0 || 1;
  const t0 = performance.now();
  const { data } = ctx;
  const detail = ctx.quality?.detail || 'high';
  const hi = detail === 'high', lo = detail === 'low';
  const group = new THREE.Group();
  group.name = 'traffic';
  ctx.scene.add(group);
  if (!Array.isArray(ctx.trafficEvents)) ctx.trafficEvents = [];
  const events = ctx.trafficEvents;
  // mutable doubles shared by the update functions (object fields avoid boxing that closure variables incur)
  const K = { px: 0.5, pz: 0.5, playerY: 0.5, camFx: 0.5, camFz: -0.5, playerVehX: 0.5, playerVehZ: 0.5, playerVehHX: 0.5, playerVehHZ: 0.5,
    inter: 0.5, idmV: 0.5, idmA: 1.6, advTmp: 40.5, hornCd: 0.5, lastPX: NaN, lastPZ: NaN, minuteT: 0.5, nearTreeX: 0.5, nearTreeZ: 0.5,
    sdt: 0.5, dt: 0.5, tNow: 0.5, og: 0.5, odv: 0.5, L: 0.5, lx: 0.5, lz: 0.5, ads: 0.5 };
  K.minuteT = 0; K.hornCd = 0; K.inter = 0;

  // ---------------------------------------------------------------- car graph & lanes
  const G = buildGraph(data.roads, (r) => {
    const v = CAR_TYPES[r.t];
    if (!v) return null;
    const w = Math.min(r.w || 6, 24);
    return { vmax: v, w, ow: !!r.ow, service: r.t === 'service', major: /^(primary|secondary)/.test(r.t), bus: !!(r.n && BUS_RE.test(r.n) && r.t !== 'service') };
   }, { tjoin: (e) => Math.min(8, e.w / 2 + 2.5) });
  const deg = new Int32Array(G.N), maxHW = new Float32Array(G.N);
  for (const e of G.edges) { deg[e.a]++; deg[e.b]++; maxHW[e.a] = Math.max(maxHW[e.a], e.w / 2); maxHW[e.b] = Math.max(maxHW[e.b], e.w / 2); }
  const nodeTrim = (n) => (deg[n] >= 3 ? clamp(maxHW[n] + 1.5, 3, 9) : deg[n] === 2 ? 2.5 : 0);
  const lanes = [], laneOut = Array.from({ length: G.N }, () => []);
  for (const e of G.edges) {
    const off = e.ow ? 0 : Math.min(3.6, e.w / 4);
    const mk = (dir) => {
      const from = dir ? e.b : e.a, to = dir ? e.a : e.b;
      const l = { id: lanes.length, e, dir, from, to, len: e.len, off, vmax: e.vmax, service: e.service, major: e.major, bus: e.bus,
        startS: Math.min(nodeTrim(from), e.len * 0.4), endS: e.len - Math.min(nodeTrim(to), e.len * 0.4),
        outs: null, rev: null, stopS: -1.5, claim: -1, claimT: -10, occ: -1, rank: RANK[e.r.t] || 1, minor: false, J: null, fam: 1, sx: 0, sz: 0, stx: 1, stz: 0, ex: 0, ez: 0, etx: 1, etz: 0, dead: deg[to] <= 1 };
      evalLane(l, l.startS, 0); l.sx = EV.x; l.sz = EV.z; l.stx = EV.tx; l.stz = EV.tz;
      evalLane(l, l.endS, 1e9); l.ex = EV.x; l.ez = EV.z; l.etx = EV.tx; l.etz = EV.tz;
      lanes.push(l); laneOut[from].push(l);
      return l;
    };
    const f = mk(0);
    if (!e.ow) { const b = mk(1); f.rev = b; b.rev = f; }
  }
  for (const l of lanes) l.outs = laneOut[l.to].filter((o) => o.e !== l.e);
  // minor approaches (lower road class than another approach at the same node) give way at unsignalized junctions
  const nodeRank = new Int8Array(G.N);
  for (const l of lanes) if (l.rank > nodeRank[l.to]) nodeRank[l.to] = l.rank;
  for (const l of lanes) l.minor = l.rank < nodeRank[l.to] && deg[l.to] >= 3;

  // ---------------------------------------------------------------- signals -> stop lines
  let junctions;
  if (ctx.signals?.junctions?.length) junctions = ctx.signals.junctions; // optional export from signals.js
  else junctions = signalJunctions(data).junctions;
  let nStops = 0;
  for (const l of lanes) {
    let bestJ = null, bd = 20;
    for (const J of junctions) {
      const dEnd = hypot(G.nx[l.to] - J.x, G.nz[l.to] - J.z);
      if (dEnd >= bd) continue;
      const dStart = hypot(G.nx[l.from] - J.x, G.nz[l.from] - J.z);
      if (dStart < dEnd + 3) continue;
      bestJ = J; bd = dEnd;
    }
    if (!bestJ) continue;
    const J = bestJ;
    let fam = 1, hwCross = J.h2 || 5;
    if (J.two && Math.abs(l.etx * J.d2x + l.etz * J.d2z) > Math.abs(l.etx * J.d1x + l.etz * J.d1z)) { fam = 2; hwCross = J.h1; }
    const clearR = hwCross + 2.5;
    let s = l.endS - 0.5;
    for (; s > l.startS + 1; s -= 1) { evalLane(l, s, 0); if (hypot(EV.x - J.x, EV.z - J.z) >= clearR) break; }
    l.stopS = Math.max(l.startS + 0.5, s); l.J = J; l.fam = fam;
    nStops++;
  }
  const sigTime = () => ctx.uniforms?.uTime?.value ?? 0;
  // 0 green, 1 amber, 2 red
  const sigState = (l) => {
    const t = K.tNow;
    const ph = l.J.phase + (l.fam === 2 ? SIG_CYCLE / 2 : 0);
    let tt = (t + ph) % SIG_CYCLE; if (tt < 0) tt += SIG_CYCLE;
    return tt < SIG_GREEN ? 0 : tt < SIG_AMBER ? 1 : 2;
  };

  // ---------------------------------------------------------------- spawn sample grids
  const SCELL = 50;
  const skey = (ix, iz) => (ix + 1000) * 4000 + (iz + 1000);
  function sampleGrid(list, spacing, filter, start, end) {
    const m = new Map();
    for (const it of list) {
      if (!filter(it)) continue;
      const s0 = start(it), s1 = end(it);
      for (let s = s0; s <= s1; s += spacing) {
        if (it.dir !== undefined) evalLane(it, s, 0); else evalEdge(it, s, 0);
        const k = skey(Math.floor(EV.x / SCELL), Math.floor(EV.z / SCELL));
        let a = m.get(k); if (!a) m.set(k, (a = []));
        a.push(it, s);
      }
    }
    return m;
  }
  const carSamples = sampleGrid(lanes, 28, (l) => l.endS - l.startS > 10 && (!l.service || hash2(l.sx, l.sz) < 0.3), (l) => l.startS + 4, (l) => l.endS - 4);
  const busSamples = sampleGrid(lanes, 28, (l) => l.bus && l.endS - l.startS > 14, (l) => l.startS + 5, (l) => l.endS - 5);

  // ---------------------------------------------------------------- rider graph
  const RG = buildGraph(data.roads, (r) => {
    if (r.t in RIDE_TYPES) {
      const w = r.w || 2;
      return { kind: RIDE_TYPES[r.t], lat: r.fw === 'crossing' ? 0.3 : Math.min(r.t === 'cycleway' ? 0.8 : 0.65, w / 4), vf: 1 };
    }
    if (RIDE_ROADS[r.t] && (r.w || 0) >= 7) return { kind: 2, lat: Math.min(6, r.w / 2 - 0.7), vf: 1.1 };
    return null;
  }, { snap: 1.2, bend: 1.2, tjoin: () => 2.5 });
  const rideSamples = sampleGrid(RG.edges, 22, (e) => e.len > 6 && (e.kind !== 2 || hash2(e.pts[0], e.pts[1]) < 0.5), () => 2, (e) => e.len - 2);

  // ---------------------------------------------------------------- squirrel helpers: lawns + trees
  const lawnGrid = new Map(), LCELL = 100;
  const lawns = [];
  for (const a of data.areas) {
    if (a.t !== 'grass' && a.t !== 'park') continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < a.p.length; i += 2) { const x = a.p[i], z = a.p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const L = { p: a.p, holes: a.holes || null, x0, z0, x1, z1 };
    lawns.push(L);
    for (let ix = Math.floor(x0 / LCELL); ix <= Math.floor(x1 / LCELL); ix++)
      for (let iz = Math.floor(z0 / LCELL); iz <= Math.floor(z1 / LCELL); iz++) {
        const k = skey(ix, iz); let arr = lawnGrid.get(k); if (!arr) lawnGrid.set(k, (arr = [])); arr.push(L);
      }
  }
  const TR = data.trees || [];
  const treeGrid = new Map(), TCELL = 20;
  for (let i = 0; i < TR.length; i += 2) {
    const k = skey(Math.floor(TR[i] / TCELL), Math.floor(TR[i + 1] / TCELL));
    let a = treeGrid.get(k); if (!a) treeGrid.set(k, (a = [])); a.push(i);
  }
  // vehicle-road test for squirrel spawns (cars' own graph segments)
  const roadGrid = new Map(), RCELL = 30;
  for (const e of G.edges) {
    const p = e.pts;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const mx = (p[2 * i] + p[2 * i + 2]) / 2, mz = (p[2 * i + 1] + p[2 * i + 3]) / 2;
      const r = hypot(p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]) / 2 + e.w / 2 + 2;
      for (let ix = Math.floor((mx - r) / RCELL); ix <= Math.floor((mx + r) / RCELL); ix++)
        for (let iz = Math.floor((mz - r) / RCELL); iz <= Math.floor((mz + r) / RCELL); iz++) {
          const k = skey(ix, iz); let a = roadGrid.get(k); if (!a) roadGrid.set(k, (a = [])); a.push(p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3], e.w / 2 + 1.5);
        }
    }
  }
  function onRoad(x, z) {
    const a = roadGrid.get(skey(Math.floor(x / RCELL), Math.floor(z / RCELL)));
    if (!a) return false;
    for (let i = 0; i < a.length; i += 5) {
      const ax = a[i], az = a[i + 1], dx = a[i + 2] - ax, dz = a[i + 3] - az, r = a[i + 4];
      const l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - x, qz = az + dz * t - z;
      if (qx * qx + qz * qz < r * r) return true;
    }
    return false;
  }
  function onLawn(x, z) { K.lx = x; K.lz = z; return onLawnK(); }
  function onLawnK() {
    const x = K.lx, z = K.lz;
    const a = lawnGrid.get(skey(Math.floor(x / LCELL), Math.floor(z / LCELL)));
    if (!a) return false;
    for (let i = 0; i < a.length; i++) {
      const L = a[i];
      if (x < L.x0 || x > L.x1 || z < L.z0 || z > L.z1) continue;
      if (pointInPoly(x, z, L.p, L.holes)) return true;
    }
    return false;
  }
  function nearestTree(x, z, maxD, awayX, awayZ) {
    let bd = maxD * maxD, found = false;
    const ix0 = Math.floor((x - maxD) / TCELL), ix1 = Math.floor((x + maxD) / TCELL), iz0 = Math.floor((z - maxD) / TCELL), iz1 = Math.floor((z + maxD) / TCELL);
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const a = treeGrid.get(skey(ix, iz));
      if (!a) continue;
      for (let k = 0; k < a.length; k++) {
        const tx = TR[a[k]], tz = TR[a[k] + 1], dx = tx - x, dz = tz - z, d = dx * dx + dz * dz;
        if (d >= bd || dx * awayX + dz * awayZ < -0.3 * Math.sqrt(d)) continue; // not toward the threat
        bd = d; K.nearTreeX = tx; K.nearTreeZ = tz; found = true;
      }
    }
    return found;
  }

  // ---------------------------------------------------------------- meshes
  const vMat = vehMaterial(ctx), rMat = riderMaterial();
  const sqMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  const castCars = !!ctx.quality?.shadows && !lo;
  const CAR_CAP = hi ? 96 : lo ? 48 : 72, BUS_CAP = 5, RIDER_CAP = hi ? 28 : lo ? 10 : 18, SQ_CAP = hi ? 30 : lo ? 15 : 22;
  function mkInst(geo, mat, cap, cast, attr, size) {
    const im = new THREE.InstancedMesh(geo, mat, cap);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    if (attr) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(attr, a); im.userData.attr = a; }
    im.count = 0; im.frustumCulled = false; im.castShadow = cast; im.receiveShadow = true;
    im.userData.n = 0; im.userData.size = size || 0; im.userData.dirty = false;
    group.add(im);
    return im;
  }
  const carMeshes = [0, 1, 2, 3].map((k) => mkInst(carGeometry(k), vMat, CAR_CAP, castCars, 'iData', 4));
  carMeshes.forEach((m, k) => { m.name = 'traffic-' + ['sedan', 'suv', 'pickup', 'van'][k]; });
  const busMesh = mkInst(busGeometry(), vMat, BUS_CAP, castCars, 'iData', 4); busMesh.name = 'traffic-bus';
  const loMesh = mkInst(carLoGeometry(), vMat, CAR_CAP + BUS_CAP, false, 'iData', 4); loMesh.name = 'traffic-lod';
  const bikeMesh = mkInst(bikeRiderGeometry(), rMat, RIDER_CAP, false, 'iRide', 4); bikeMesh.name = 'traffic-bikes';
  const scootMesh = mkInst(scooterRiderGeometry(), rMat, RIDER_CAP, false, 'iRide', 4); scootMesh.name = 'traffic-scooters';
  const sqMesh = mkInst(squirrelGeometry(), sqMat, SQ_CAP, false, null, 0); sqMesh.name = 'traffic-squirrels';
  const allMeshes = [...carMeshes, busMesh, loMesh, bikeMesh, scootMesh, sqMesh];
  // per type: [mesh index, half length, half width, height, LOD scale x, y, z]
  const TYPE = [
    { mesh: 0, hl: 2.4, hw: 0.95, h: 1.5, lx: 1.02, ly: 0.98, lz: 0.98 },
    { mesh: 1, hl: 2.45, hw: 1.0, h: 1.85, lx: 1.05, ly: 1.22, lz: 1.05 },
    { mesh: 2, hl: 2.85, hw: 1.02, h: 1.95, lx: 1.22, ly: 1.25, lz: 1.08 },
    { mesh: 3, hl: 2.8, hw: 1.05, h: 2.6, lx: 1.2, ly: 1.7, lz: 1.1 },
    { mesh: 4, hl: 6.1, hw: 1.3, h: 3.3, lx: 2.6, ly: 2.1, lz: 1.38 },
  ];
  const colTable = []; let colW = 0;
  for (const [h, w] of CAR_COLS) { colW += w; colTable.push([lin(h), colW]); }
  const pickColor = () => { const x = rnd() * colW; for (const [c, w] of colTable) if (x < w) return c; return colTable[0][0]; };

  // ---------------------------------------------------------------- agent pools
  const cars = [];
  for (let i = 0; i < CAR_CAP + BUS_CAP; i++) cars.push({
    idx: i, active: false, bus: i >= CAR_CAP, type: 0, lane: lanes[0], next: lanes[0], mode: 0, s: 0.5, seg: 0,
    c0x: 0.5, c0z: 0.5, ccx: 0.5, ccz: 0.5, c2x: 0.5, c2z: 0.5, clen: 1.5, cs: 0.5, co0: 0.5, co2: 0.5, cadv: 40.5, ut: 0.5, ua: 0.5,
    v: 0.5, vmax: 10.5, aggr: 1.5, x: 0.5, z: 0.5, yaw: 0.5, hx: 0.5, hz: 0.5, rx: 0.5, rz: 0.5, hl: 2.4, hw: 0.95, h: 1.5,
    r: 0.5, g: 0.5, b: 0.5, flags: 0, seed: 0.5, brake: 0.5, stuck: 0.5, still: 0.5, ghost: 0.5, hornCd: 0.5, blockT: 0.5, acc: 0.5,
    dwellIn: 400.5, dwell: 0.5, stopAt: -1.5,
  });
  const riders = [];
  for (let i = 0; i < RIDER_CAP; i++) riders.push({
    idx: CAR_CAP + BUS_CAP + i, active: false, mode: 0, cs: 0.5, clen: 1.5, kind: 0, e: RG.edges[0], dir: 1, es: 0.5, seg: 0, v: 0.5, vmax: 4.5, lat: 0.5, latT: 0.5, dodge: 0.5,
    yaw: 0.5, hx: 0.5, hz: 0.5, rx: 0.5, rz: 0.5, phase: 0.5, amp: 0.45, k1: 0.5, k2: 0.5, r: 0.5, g: 0.5, b: 0.5, hl: 0.9, hw: 0.35, acc: 0.5,
  });
  const squirrels = [];
  for (let i = 0; i < SQ_CAP; i++) squirrels.push({ active: false, x: 0.5, z: 0.5, rx: 0.5, rz: 0.5, y: 0.5, yaw: 0.5, pitch: 0.5, state: 0, t: 0.5, tx: 0.5, tz: 0.5, hop: 0.5, scale: 1.5, r: 0.5, g: 0.5, b: 0.5, top: 3.5 });
  const agents = cars.concat(riders);
  const NA = agents.length;

  // ---------------------------------------------------------------- spatial hash (typed, rebuilt per frame)
  const HCELL = 16, HMASK = 127;
  const heads = new Int16Array(16384).fill(-1), nextA = new Int16Array(NA), used = new Int32Array(NA);
  let nUsed = 0;
  function hashBuild() {
    for (let i = 0; i < nUsed; i++) heads[used[i]] = -1;
    nUsed = 0;
    for (let i = 0; i < NA; i++) {
      const a = agents[i];
      if (!a.active) continue;
      const k = ((Math.floor(a.rx / HCELL) & HMASK) << 7) | (Math.floor(a.rz / HCELL) & HMASK);
      if (heads[k] === -1) used[nUsed++] = k;
      nextA[i] = heads[k]; heads[k] = i;
    }
  }

  // ---------------------------------------------------------------- spawning
  let haveCam = false;
  function pickSample(grid, rMin, rMax, avoidView) {
    for (let tries = 0; tries < 8; tries++) {
      const ang = rnd() * Math.PI * 2, rr = Math.sqrt(rMin * rMin + rnd() * (rMax * rMax - rMin * rMin));
      const x = K.px + Math.cos(ang) * rr, z = K.pz + Math.sin(ang) * rr;
      if (avoidView && haveCam && rr < avoidView && Math.cos(ang) * K.camFx + Math.sin(ang) * K.camFz > 0.3) continue;
      const a = grid.get(skey(Math.floor(x / SCELL), Math.floor(z / SCELL)));
      if (!a) continue;
      const j = Math.floor(rnd() * (a.length / 2)) * 2;
      PS.item = a[j]; PS.s = a[j + 1];
      return true;
    }
    return false;
  }
  const PS = { item: null, s: 0 };
  function clearOf(x, z, r, skip) {
    const r2 = r * r;
    for (let i = 0; i < NA; i++) { const a = agents[i]; if (a.active && a !== skip && (a.rx - x) ** 2 + (a.rz - z) ** 2 < r2) return false; }
    return true;
  }
  function chooseNext(l, c) {
    const outs = l.outs;
    if (!outs.length) return l.rev; // dead end: U-turn (null for a oneway dead end)
    let tot = 0;
    for (let i = 0; i < outs.length; i++) tot += laneWeight(l, outs[i], c);
    let x = rnd() * tot;
    for (let i = 0; i < outs.length; i++) { x -= laneWeight(l, outs[i], c); if (x <= 0) return outs[i]; }
    return outs[outs.length - 1];
  }
  function laneWeight(l, o, c) {
    const d = l.etx * o.stx + l.etz * o.stz;
    let w = 0.5 + 2.5 * (d > 0 ? d * d : 0);
    if (o.service && !l.service) w *= 0.1;
    if (o.dead) w *= 0.05;
    if (!o.outs.length && !o.rev) w *= 0.02;
    if (o.major) w *= 1.4;
    if (c.bus) { w *= o.bus ? (o.e.r.n === l.e.r.n ? 40 : 12) : 0.2; if (o.service) w *= 0.01; }
    return w;
  }
  function placeOnLane(c, l, s) {
    c.lane = l; c.s = s; c.mode = 0; c.seg = -1;
    evalLane(l, s, 0); c.seg = EV.seg;
    c.x = EV.x; c.z = EV.z; c.yaw = Math.atan2(EV.tz, EV.tx); c.hx = EV.tx; c.hz = EV.tz;
    c.rx = c.x - c.hz * l.off; c.rz = c.z + c.hx * l.off;
    c.next = chooseNext(l, c);
  }
  function spawnCar(bus, rMin, rMax, avoidView) {
    if (!pickSample(bus ? busSamples : carSamples, rMin, rMax, avoidView)) return false;
    const l = PS.item, s = PS.s;
    evalLane(l, s, 0);
    const x = EV.x - EV.tz * l.off, z = EV.z + EV.tx * l.off;
    if ((x - K.px) ** 2 + (z - K.pz) ** 2 < 35 * 35 || !clearOf(x, z, bus ? 22 : 14, null)) return false;
    let c = null;
    for (let i = bus ? CAR_CAP : 0, n = bus ? CAR_CAP + BUS_CAP : CAR_CAP; i < n; i++) if (!cars[i].active) { c = cars[i]; break; }
    if (!c) return false;
    c.active = true;
    if (bus) { c.type = 4; c.flags = 0; c.r = c.g = c.b = 1; c.aggr = 0.85; c.dwellIn = 150 + rnd() * 300; }
    else {
      const t = rnd();
      c.flags = 0;
      if (t < 0.03) { c.type = 0; c.flags = rnd() < 0.25 ? 2 : 1; c.r = c.g = c.b = 0.02; }
      else {
        c.type = t < 0.08 ? 3 : t < 0.2 ? 2 : t < 0.52 ? 1 : 0;
        const col = c.type === 3 ? lin('#f2f2ef') : pickColor();
        c.r = col[0]; c.g = col[1]; c.b = col[2];
      }
      c.aggr = 0.88 + rnd() * 0.24;
    }
    const T = TYPE[c.type];
    c.hl = T.hl; c.hw = T.hw; c.h = T.h;
    c.seed = rnd(); c.brake = 0; c.stuck = 0; c.still = 0; c.ghost = 0; c.hornCd = 0; c.blockT = 0; c.acc = 0; c.dwell = 0; c.stopAt = -1;
    placeOnLane(c, l, s);
    c.v = l.vmax * c.aggr * (0.5 + rnd() * 0.4);
    return true;
  }
  function spawnRider(rMin, rMax, avoidView) {
    if (!pickSample(rideSamples, rMin, rMax, avoidView)) return false;
    const e = PS.item, s = PS.s;
    let c = null;
    for (let i = 0; i < RIDER_CAP; i++) if (!riders[i].active) { c = riders[i]; break; }
    if (!c) return false;
    evalEdge(e, s, 0);
    if ((EV.x - K.px) ** 2 + (EV.z - K.pz) ** 2 < 20 * 20 || !clearOf(EV.x, EV.z, 6, null)) return false;
    c.active = true;
    c.kind = rnd() < 0.45 ? 1 : 0;
    c.e = e; c.es = s; c.dir = rnd() < 0.5 ? 1 : -1; c.seg = EV.seg;
    c.vmax = (c.kind ? 3.6 + rnd() * 2.2 : 3.8 + rnd() * 2.8) * (e.kind === 0 ? 0.85 : 1);
    c.v = c.vmax * 0.8;
    c.lat = c.latT = e.lat; c.dodge = 0;
    c.yaw = Math.atan2(EV.tz * c.dir, EV.tx * c.dir); c.hx = Math.cos(c.yaw); c.hz = Math.sin(c.yaw);
    c.rx = EV.x - c.hz * c.lat; c.rz = EV.z + c.hx * c.lat;
    c.phase = rnd() * 6.28; c.amp = c.kind ? 0 : 0.45; c.k1 = rnd(); c.k2 = rnd(); c.acc = 0;
    const top = RIDER_TOPS[Math.floor(rnd() * RIDER_TOPS.length)];
    c.r = top[0]; c.g = top[1]; c.b = top[2]; 
    return true;
  }
  function spawnSquirrel(rMin, rMax) {
    for (let tries = 0; tries < 3; tries++) {
      const ang = rnd() * Math.PI * 2, rr = rMin + rnd() * (rMax - rMin);
      const x = K.px + Math.cos(ang) * rr, z = K.pz + Math.sin(ang) * rr;
      if (!onLawn(x, z) || onRoad(x, z)) continue;
      let q = null;
      for (let i = 0; i < SQ_CAP; i++) if (!squirrels[i].active) { q = squirrels[i]; break; }
      if (!q) return false;
      q.active = true; q.x = x; q.z = z; q.y = SQ_Y; q.yaw = rnd() * 6.28; q.pitch = 0; q.state = 0; q.t = 0.5 + rnd() * 2; q.hop = 0;
      q.scale = 0.9 + rnd() * 0.25;
      // eastern fox squirrels (rusty orange-brown) dominate on campus; some greys
      const fur = rnd() < 0.78 ? SQ_FOX : SQ_GREY, k = 0.85 + rnd() * 0.3;
      q.r = fur[0] * k; q.g = fur[1] * k; q.b = fur[2] * k;
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- density model
  let weekday = true, dayCheck = -1;
  function hourCurve(h) { const i = Math.floor(h) % 24, f = h - Math.floor(h); return HOURLY[i] + (HOURLY[(i + 1) % 24] - HOURLY[i]) * f; }
  function classSurge(h) {
    if (!weekday || h < 8 || h >= 18) return 0;
    const m = (h * 60) % 60;
    const d = Math.min(Math.abs(m - 20), Math.abs(m - 50), Math.abs(m + 10)); // :20 and :50 (wraps to :-10)
    return Math.exp(-(d / 4) * (d / 4));
  }

  // ---------------------------------------------------------------- car step
  const IDM_B = 2.6, IDM_T = 1.25, IDM_S0 = 2.4;
  let playerVeh = false;
  let sawPlayer = false, limKind = 0;
  // kind of the most restrictive obstacle: 0 static (signal, stop, dead end), 1 aligned vehicle, 2 crossing vehicle, 3 player
  function obstacle(kind) {
    const gap = K.og, dv = K.odv;
    const ss = IDM_S0 + Math.max(0, K.idmV * IDM_T + (K.idmV * dv) / (2 * Math.sqrt(K.idmA * IDM_B)));
    const g = gap > 0.1 ? gap : 0.1;
    const q = (ss / g) * (ss / g);
    if (q > K.inter) { K.inter = q; limKind = kind; }
  }
  function probe(c) {
    const L = K.L;
    const hx = c.hx, hz = c.hz, x = c.rx, z = c.rz, hl = c.hl;
    const ex = x + hx * L, ez = z + hz * L;
    const x0 = Math.floor((Math.min(x, ex) - 7) / HCELL), x1 = Math.floor((Math.max(x, ex) + 7) / HCELL);
    const z0 = Math.floor((Math.min(z, ez) - 7) / HCELL), z1 = Math.floor((Math.max(z, ez) + 7) / HCELL);
    const inConn = c.mode === 1, ghost = c.ghost > 0;
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      let j = heads[((ix & HMASK) << 7) | (iz & HMASK)];
      while (j !== -1) {
        const o = agents[j];
        j = nextA[j];
        if (o === c) continue;
        const dx = o.rx - x, dz = o.rz - z;
        const along = dx * hx + dz * hz;
        if (along < 0 || along > L + o.hl) continue;
        const lat = -dx * hz + dz * hx;
        const dh = hx * o.hx + hz * o.hz;
        let thr, gap;
        if (dh > 0.6) {
          gap = along - hl - o.hl;
          if (gap < -0.3 && along < 1.5 && o.idx > c.idx) continue; // side by side (curved paths can each see the other 'ahead'): lower index drives on
          thr = 1.35 + 0.035 * along + (o.hw - 0.95) * 0.5;
        }
        else {
          if (ghost) continue;
          // projected extent of the other vehicle along / across our path (long buses at an angle)
          const cr = Math.abs(o.hx * hz - o.hz * hx), al = dh < 0 ? -dh : dh;
          gap = along - hl - (o.hl * al + o.hw * cr);
          if (inConn && o.mode === 1) {
            // two cars turning through the same junction: the one further through its turn has right of way
            const pm = c.cs / c.clen, po = o.cs / o.clen;
            if (pm > po || (pm === po && c.idx < o.idx) || gap > 10) continue;
            thr = c.hw + o.hl * cr + o.hw * al + 0.3;
          } else if (dh > -0.5) {
            if (gap > (inConn ? 5 : 22)) continue;
            thr = c.hw + o.hl * cr + o.hw * al + 0.3;
          }
          else { if (gap > 8) continue; thr = 1.0; }
        }
        if (lat > thr || lat < -thr) continue;
        K.og = gap; K.odv = K.idmV - o.v * (dh > 0 ? dh : 0); obstacle(dh > 0.6 ? 1 : 2);
      }
    }
  }
  function playerObstacle(c, veh) {
    const L = K.L, ox = veh ? K.playerVehX : K.px, oz = veh ? K.playerVehZ : K.pz, ohl = veh ? 5.6 : 0.45, ohw = veh ? 1.4 : 0.45, ohx = veh ? K.playerVehHX : 1, ohz = veh ? K.playerVehHZ : 0;
    const dx = ox - c.rx, dz = oz - c.rz;
    if (dx * dx + dz * dz > (L + 8) * (L + 8)) return;
    const along = dx * c.hx + dz * c.hz;
    if (along < -c.hl + 0.4 || along > L + ohl) return;
    const lat = -dx * c.hz + dz * c.hx;
    // projected half extent of the obstacle across our path
    const cr = Math.abs(ohx * c.hz - ohz * c.hx), al = Math.abs(ohx * c.hx + ohz * c.hz);
    const across = ohl * cr + ohw * al, alongExt = ohl * al + ohw * cr;
    if (Math.abs(lat) > c.hw + across + 0.5) return;
    const gap = along - c.hl - alongExt;
    K.og = gap; K.odv = K.idmV; obstacle(3);
    sawPlayer = gap < 10;
  }
  // the car that last entered lane n is still sitting in its first few metres
  function startBusy(n, c) {
    if (n.occ < 0 || n.occ === c.idx) return false;
    const o = cars[n.occ];
    return o.active && o.lane === n && o.mode === 0 && o.s - n.startS < o.hl + 2.5;
  }
  // give way: a car is turning through this node, or a higher-class car will reach it within ~3.5 s
  function junctionBusy(c, l) {
    const node = l.to, nxp = G.nx[node], nzp = G.nz[node];
    const x0 = Math.floor((nxp - 40) / HCELL), x1 = Math.floor((nxp + 40) / HCELL), z0 = Math.floor((nzp - 40) / HCELL), z1 = Math.floor((nzp + 40) / HCELL);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      let j = heads[((ix & HMASK) << 7) | (iz & HMASK)];
      while (j !== -1) {
        const o = agents[j];
        j = nextA[j];
        if (o === c || o.idx >= CAR_CAP + BUS_CAP) continue;
        const ol = o.lane;
        if (ol.to !== node || ol === l) continue;
        if (o.mode === 1) return true;
        if (o.mode === 0 && ol.rank > l.rank && o.v > 0.5 && ol.endS - o.s < 6 + o.v * 3.5) return true;
      }
    }
    return false;
  }
  function setupConnector(c, l, n) {
    c.c0x = l.ex; c.c0z = l.ez; c.c2x = n.sx; c.c2z = n.sz;
    c.ccx = G.nx[l.to]; c.ccz = G.nz[l.to];
    const l1 = hypot(c.ccx - c.c0x, c.ccz - c.c0z), l2 = hypot(c.c2x - c.ccx, c.c2z - c.ccz), ch = hypot(c.c2x - c.c0x, c.c2z - c.c0z);
    c.clen = Math.max(0.3, (2 * ch + l1 + l2) / 3);
    c.co0 = l.off; c.co2 = n.off;
    const d = clamp(l.etx * n.stx + l.etz * n.stz, -1, 1), ang = Math.acos(d);
    if (ang < 0.15) c.cadv = 40;
    else { const R = (0.5 * (l1 + l2)) / Math.tan(ang / 2); c.cadv = clamp(Math.sqrt(2.6 * Math.max(1, R)), 2.6, 40); }
  }
  function stepCar(c) {
    const dt = K.sdt, tNow = K.tNow;
    const l = c.lane;
    K.idmV = c.v; K.idmA = c.bus ? 1.1 : 1.7 * c.aggr; K.inter = 0; sawPlayer = false; limKind = 0;
    let v0 = l.vmax * c.aggr;
    let redStop = false;
    // ---- free-road speed: turn / curve advisory and stop lines ahead
    if (c.mode === 0) {
      const rem = l.endS - c.s;
      const nx = c.next;
      if (!nx) { // oneway dead end: stop short of it, then quietly leave once out of sight
        K.og = rem - c.hl; K.odv = K.idmV; obstacle(0);
        if (c.v < 0.2 && rem < c.hl + 5) { killIfHidden(c, 0, 110); if (!c.active) { DBG.deadEnd++; return; } }
      }
      else if (nx.e === l.e) v0 = Math.min(v0, Math.sqrt(2.6 * 2.6 + 4 * Math.max(0, rem)));   // U-turn ahead
      else {
        setupConnectorAdvisory(l, nx);
        v0 = Math.min(v0, Math.sqrt(K.advTmp * K.advTmp + 4.0 * Math.max(0, rem)));
      }
      // signal on this lane
      if (l.stopS >= 0 && c.s < l.stopS + 0.5) {
        const st = sigState(l);
        const gap = l.stopS - c.s - c.hl;
        if (st === 2 || (st === 1 && gap > (c.v * c.v) / 7 + 1)) { K.og = gap; K.odv = K.idmV; obstacle(0); redStop = gap < 40; }
      } else if (nx && nx.stopS >= 0 && nx.e !== l.e && rem < 60) {
        const st = sigState(nx);
        const gap = rem + (l.len - l.endS) + nx.stopS - c.hl;
        if (st === 2 || (st === 1 && gap > (c.v * c.v) / 7 + 1)) { K.og = gap; K.odv = K.idmV; obstacle(0); redStop = gap < 40; }
      }
      // merge: wait at the lane end while another car is turning into the same outgoing lane
      if (nx && rem < 12 + c.v && ((nx.claimT >= frame - 3 && nx.claim !== c.idx) || startBusy(nx, c) || (l.minor && l.stopS < 0 && junctionBusy(c, l)))) { K.og = rem - c.hl + 1; K.odv = K.idmV; obstacle(0); }
      // bus stops
      if (c.bus && c.stopAt >= 0) { K.og = c.stopAt - c.s - c.hl; K.odv = K.idmV; obstacle(0); }
    } else {
      if (c.mode === 1) v0 = Math.min(v0, c.cadv);
      const nx = c.next; // turning / U-turning into nx: claim it so others wait at their lane end
      if (nx.claimT < frame - 3 || nx.claim === c.idx) { nx.claim = c.idx; nx.claimT = frame; }
    }
    // ---- vehicles ahead
    const L = Math.min(55, 8 + c.v * 2.6 + c.hl);
    K.L = L; probe(c);
    // ---- the player (on foot) or the Boilermaker Special they are driving
    if (K.playerY < 3) {
      playerObstacle(c, playerVeh);
    }
    // ---- IDM
    const r = c.v / Math.max(0.5, v0);
    let a = K.idmA * (1 - r * r * r * r - K.inter);
    if (a < -9) a = -9;
    if (v0 < 0.5 && c.v > v0) a = Math.min(a, -2);
    c.v += a * dt;
    if (c.v < 0) c.v = 0;
    c.brake += ((a < -0.6 || (c.v < 0.3 && K.inter > 0.2)) ? 1 - c.brake : -c.brake) * Math.min(1, dt * 8);
    // ---- stuck handling (deadlocks between crossing cars resolve by briefly ghosting)
    if (c.ghost > 0) c.ghost -= dt;
    if (c.v < 0.3 && K.inter > 0.2 && limKind === 2) c.stuck += dt; else c.stuck = Math.max(0, c.stuck - dt * 2);
    if (c.v < 0.3 && !redStop && c.dwell <= 0) c.still += dt; else c.still = 0;
    if (redStop && c.v < 0.3) DBG.redHoldFrames++;
    if (c.stuck > 12 + (c.idx % 6) * 1.5 && c.ghost <= 0) { DBG.ghosts++; c.ghost = 4; c.stuck = 6; }
    // ---- horn when the player blocks the car
    c.hornCd -= dt;
    if (sawPlayer && c.v < 1.5) c.blockT += dt; else c.blockT = Math.max(0, c.blockT - dt);
    if (sawPlayer && c.hornCd <= 0 && K.hornCd <= 0 && (c.blockT > 2.5 || (a < -3 && c.v > 3))) {
      if (events.length < 8) events.push('horn');
      api.lastHorn.x = c.rx; api.lastHorn.z = c.rz; api.lastHorn.bus = c.bus;
      c.hornCd = 9 + rnd() * 6; K.hornCd = 2.5;
    }
    // ---- bus dwell at stops
    if (c.bus) {
      if (c.dwell > 0) { c.dwell -= dt; c.v = 0; if (c.dwell <= 0) { c.stopAt = -1; c.dwellIn = 300 + rnd() * 350; } }
      else if (c.stopAt >= 0 && c.mode === 0 && c.stopAt - c.s - c.hl < IDM_S0 + 1.2 && c.v < 0.4) c.dwell = 8 + rnd() * 8;
      else if (c.stopAt < 0 && c.mode === 0 && l.bus) {
        c.dwellIn -= c.v * dt;
        if (c.dwellIn <= 0 && l.endS - c.s > 45 && (l.stopS < 0 || l.stopS - c.s > 45)) c.stopAt = c.s + 25;
      }
      if (c.mode !== 0 && c.stopAt >= 0 && c.dwell <= 0) c.stopAt = -1;
    }
    // ---- advance along the path
    K.ads = c.v * dt; advance(c);
  }
  function setupConnectorAdvisory(l, n) {
    const d = clamp(l.etx * n.stx + l.etz * n.stz, -1, 1), ang = Math.acos(d);
    if (ang < 0.15) { K.advTmp = 40; return; }
    const k = (l.len - l.endS) + n.startS;
    K.advTmp = clamp(Math.sqrt(2.6 * Math.max(1, (0.5 * k) / Math.tan(ang / 2))), 2.6, 40);
  }
  function advance(c) {
    const ds = K.ads, dt = K.sdt;
    if (c.mode === 0) {
      const l = c.lane;
      c.s += ds;
      if (c.s >= l.endS) {
        const n = c.next;
        if (!n) c.s = l.endS;
        else if (n.e === l.e && l.service && (killIfHidden(c, 60), !c.active)) { DBG.parked++; return; } // pulled into a parking spot
        else if (n.e === l.e) { DBG.uturns++; n.claim = c.idx; n.claimT = frame; c.mode = 2; c.ut = 0; c.ua = Math.atan2(l.etz, l.etx); c.x = l.ex; c.z = l.ez; c.cs = 0; }
        else { DBG.turns++; setupConnector(c, l, n); c.mode = 1; c.cs = c.s - l.endS; n.claim = c.idx; n.claimT = frame; }
      }
    } else if (c.mode === 1) {
      c.cs += ds;
      if (c.cs >= c.clen) {
        const over = c.cs - c.clen, n = c.next;
        c.lane = n; c.mode = 0; c.s = n.startS + over; c.seg = -1; n.occ = c.idx;
        EV.q = c.s; evalLaneQ(n, 0); c.seg = EV.seg;
        c.next = chooseNext(n, c);
      }
    } else {
      c.ut += dt / 2.6; c.v = Math.min(c.v, 2.2);
      if (c.ut >= 1) { const n = c.next; c.lane = n; c.mode = 0; c.s = n.startS; c.seg = -1; EV.q = c.s; evalLaneQ(n, 0); c.seg = EV.seg; c.next = chooseNext(n, c); }
    }
    // pose
    if (c.mode === 0) {
      const l = c.lane;
      EV.q = Math.min(c.s, l.endS); evalLaneQ(l, c.seg); c.seg = EV.seg;
      c.x = EV.x; c.z = EV.z;
      const target = Math.atan2(EV.tz, EV.tx);
      let dy = target - c.yaw; dy = dy > Math.PI ? dy - 2 * Math.PI : dy < -Math.PI ? dy + 2 * Math.PI : dy;
      let ny = c.yaw + dy * Math.min(1, dt * (3 + c.v * 0.6)); c.yaw = ny > Math.PI ? ny - 2 * Math.PI : ny < -Math.PI ? ny + 2 * Math.PI : ny;
      c.hx = Math.cos(c.yaw); c.hz = Math.sin(c.yaw);
      c.rx = c.x - c.hz * l.off; c.rz = c.z + c.hx * l.off;
    } else if (c.mode === 1) {
      const t = Math.min(1, c.cs / c.clen), u = 1 - t;
      c.x = u * u * c.c0x + 2 * u * t * c.ccx + t * t * c.c2x;
      c.z = u * u * c.c0z + 2 * u * t * c.ccz + t * t * c.c2z;
      let tx = 2 * u * (c.ccx - c.c0x) + 2 * t * (c.c2x - c.ccx), tz = 2 * u * (c.ccz - c.c0z) + 2 * t * (c.c2z - c.ccz);
      const tl = Math.sqrt(tx * tx + tz * tz);
      if (tl > 1e-4) { tx /= tl; tz /= tl; c.yaw = Math.atan2(tz, tx); }
      c.hx = Math.cos(c.yaw); c.hz = Math.sin(c.yaw);
      const o = c.co0 + (c.co2 - c.co0) * t;
      c.rx = c.x - c.hz * o; c.rz = c.z + c.hx * o;
    } else {
      const l = c.lane;
      c.yaw = wrapA(c.ua - Math.PI * Math.min(1, c.ut));
      c.hx = Math.cos(c.yaw); c.hz = Math.sin(c.yaw);
      c.rx = c.x - c.hz * l.off; c.rz = c.z + c.hx * l.off;
    }
  }
  function inView(a, r) { // a: any agent with rx / rz
    if (!haveCam) return false;
    const x = a.rx, z = a.rz;
    for (let i = 0; i < 24; i += 4) if (PL[i] * x + PL[i + 1] + PL[i + 2] * z + PL[i + 3] < -r) return false;
    return true;
  }
  function killIfHidden(c, minD, farD = 160) {
    const d2 = (c.rx - K.px) ** 2 + (c.rz - K.pz) ** 2;
    if (d2 > minD * minD && (d2 > farD * farD || !inView(c, 8))) c.active = false;
  }

  // ---------------------------------------------------------------- rider step
  function stepRider(c) {
    const dt = K.sdt;
    let vT = c.vmax;
    // avoid the player: swerve to the free side, slow, stop if needed
    const dx = K.px - c.rx, dz = K.pz - c.rz;
    if (K.playerY < 2.5 && dx * dx + dz * dz < 64) {
      const along = dx * c.hx + dz * c.hz, lat = -dx * c.hz + dz * c.hx;
      if (along > -0.8 && along < 8 && Math.abs(lat) < 2.4) {
        c.dodge = lat > 0 ? -1.5 : 1.5;
        vT = Math.min(vT, Math.max(0.9, along * 0.55));
        if (along < 2 && Math.abs(lat + c.dodge * 0.5) < 0.9) vT = 0;
      }
    }
    if (playerVeh) {
      const ddx = K.playerVehX - c.rx, ddz = K.playerVehZ - c.rz;
      if (ddx * ddx + ddz * ddz < 100) { const along = ddx * c.hx + ddz * c.hz; if (along > 0 && along < 9) vT = 0; }
    }
    c.dodge -= c.dodge * Math.min(1, dt * 0.8);
    c.v += clamp(vT - c.v, -4 * dt, 1.5 * dt);
    c.lat += clamp(c.latT + c.dodge - c.lat, -1.2 * dt, 1.2 * dt);
    c.phase += c.v * 1.2 * dt;
    // advance along edges, choose the next way at nodes
    let e = c.e;
    c.es += c.dir * c.v * dt;
    if (c.es > e.len || c.es < 0) {
      const node = c.es > e.len ? e.b : e.a;
      const over = c.es > e.len ? c.es - e.len : -c.es;
      const list = RG.nodeEdges[node];
      // travel direction at the end of this edge
      EV.q = c.es > e.len ? e.len : 0; evalEdgeQ(e, c.es > e.len ? 1e9 : 0);
      const ix = EV.tx * c.dir, iz = EV.tz * c.dir;
      let tot = 0;
      for (let i = 0; i < list.length; i++) tot += rideWeight(list[i], e, node, ix, iz, c);
      let pick = -1;
      if (tot > 0) {
        let x = rnd() * tot;
        for (let i = 0; i < list.length; i++) { x -= rideWeight(list[i], e, node, ix, iz, c); if (x <= 0) { pick = list[i]; break; } }
        if (pick < 0) pick = list[list.length - 1];
      }
      if (pick < 0 || pick === e.id) { c.dir = -c.dir; c.es = c.dir > 0 ? Math.min(e.len, over) : Math.max(0, e.len - over); }
      else {
        const n = RG.edges[pick];
        c.e = e = n;
        if (n.a === node) { c.dir = 1; c.es = Math.min(n.len, over); } else { c.dir = -1; c.es = Math.max(0, n.len - over); }
        c.seg = c.dir > 0 ? 0 : 1e9; c.latT = n.lat;
      }
    }
    EV.q = c.es; evalEdgeQ(e, c.seg); c.seg = EV.seg;
    const target = Math.atan2(EV.tz * c.dir, EV.tx * c.dir);
    let dy = target - c.yaw; dy = dy > Math.PI ? dy - 2 * Math.PI : dy < -Math.PI ? dy + 2 * Math.PI : dy;
    const ny = c.yaw + dy * Math.min(1, dt * 4); c.yaw = ny > Math.PI ? ny - 2 * Math.PI : ny < -Math.PI ? ny + 2 * Math.PI : ny;
    c.hx = Math.cos(c.yaw); c.hz = Math.sin(c.yaw);
    c.rx = EV.x - c.hz * c.lat; c.rz = EV.z + c.hx * c.lat;
  }
  function rideWeight(id, e, node, ix, iz, c) {
    if (id === e.id) return 0;
    const n = RG.edges[id];
    const p = n.pts, fwd = n.a === node;
    const k = fwd ? 0 : p.length - 2, k2 = fwd ? 2 : p.length - 4;
    let ox = p[k2] - p[k], oz = p[k2 + 1] - p[k + 1];
    const ol = hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    const d = ix * ox + iz * oz;
    if (d < -0.5) return 0.02;
    let w = 0.3 + 2 * (d > 0 ? d * d : 0);
    if (n.kind === 1) w *= 2.5;
    if (n.kind === 2) w *= c.kind ? 0.3 : 0.8;
    if (RG.nodeEdges[fwd ? n.b : n.a].length <= 1) w *= 0.3;
    return w;
  }

  // ---------------------------------------------------------------- squirrel step
  function stepSquirrel(q) {
    const dt = K.dt;
    const dx = q.x - K.px, dz = q.z - K.pz, d2 = dx * dx + dz * dz;
    if (q.state < 3 && d2 < 16 && K.playerY < 3) {
      const d = Math.sqrt(d2) || 1;
      if (rnd() < 0.6 && nearestTree(q.x, q.z, 12, dx / d, dz / d)) { q.state = 4; q.tx = K.nearTreeX; q.tz = K.nearTreeZ; q.top = 2.8 + rnd() * 2.5; }
      else { q.state = 3; q.t = 1.4 + rnd() * 1.4; q.tx = dx / d; q.tz = dz / d; }
      q.pitch = 0;
    }
    q.t -= dt;
    switch (q.state) {
      case 0: // forage: head down, nibbling
        q.pitch = -0.25 + Math.sin(q.t * 9) * 0.06; q.y = SQ_Y;
        if (q.t <= 0) nextIdle(q);
        break;
      case 1: // sit up
        q.pitch += (1.15 - q.pitch) * Math.min(1, dt * 8); q.y = SQ_Y;
        if (q.t <= 0) nextIdle(q);
        break;
      case 2: // short hops toward a nearby spot
      case 3: { // flee away from the player
        const run = q.state === 3;
        let mx, mz;
        if (run) { mx = q.tx; mz = q.tz; } else { mx = q.tx - q.x; mz = q.tz - q.z; const l = Math.sqrt(mx * mx + mz * mz); if (l < 0.15) { nextIdle(q); break; } mx /= l; mz /= l; }
        const sp = run ? 5.2 : 1.7;
        const nx = q.x + mx * sp * dt, nz = q.z + mz * sp * dt;
        K.lx = nx; K.lz = nz;
        if (!run && !onLawnK()) { nextIdle(q); break; }
        q.x = nx; q.z = nz;
        let dy = Math.atan2(mz, mx) - q.yaw; dy = dy > Math.PI ? dy - 2 * Math.PI : dy < -Math.PI ? dy + 2 * Math.PI : dy;
        q.yaw += dy * Math.min(1, dt * 12);
        q.hop += dt * (run ? 15 : 11);
        q.y = SQ_Y + Math.abs(Math.sin(q.hop)) * (run ? 0.16 : 0.1);
        q.pitch = Math.cos(q.hop) * 0.22;
        if (q.t <= 0) nextIdle(q);
        break;
      }
      case 4: { // dash to a tree
        let mx = q.tx - q.x, mz = q.tz - q.z;
        const l = Math.sqrt(mx * mx + mz * mz);
        if (l < 0.32) { q.state = 5; q.yaw = Math.atan2(mz, mx); break; }
        mx /= l; mz /= l;
        q.x += mx * 5.4 * dt; q.z += mz * 5.4 * dt;
        q.yaw = Math.atan2(mz, mx);
        q.hop += dt * 15; q.y = SQ_Y + Math.abs(Math.sin(q.hop)) * 0.15; q.pitch = Math.cos(q.hop) * 0.2;
        break;
      }
      case 5: // up the trunk and into the canopy
        q.pitch = Math.PI / 2; q.y += dt * 2.6;
        if (q.y > q.top) q.active = false;
        break;
    }
  }
  function nextIdle(q) {
    const r = rnd();
    q.pitch = 0;
    if (r < 0.45) { q.state = 2; const a = rnd() * 6.28, d = 1 + rnd() * 3; q.tx = q.x + Math.cos(a) * d; q.tz = q.z + Math.sin(a) * d; q.t = 3; }
    else if (r < 0.72) { q.state = 1; q.t = 1.2 + rnd() * 2.5; }
    else { q.state = 0; q.t = 1.5 + rnd() * 3; }
  }

  // ---------------------------------------------------------------- instance writing
  const PL = new Float64Array(24), WI = new Float64Array(8);
  const FRU = new THREE.Frustum(), PSM = new THREE.Matrix4(), CF = new THREE.Vector3();
  // a: agent (rx, rz, hx, hz, r, g, b); WI = [y, sx, sy, sz, d0, d1, d2, d3]
  function writeInst(im, a) {
    const n = im.userData.n++;
    const x = a.rx, z = a.rz, hx = a.hx, hz = a.hz, y = WI[0], sx = WI[1], sy = WI[2], sz = WI[3];
    const M = im.instanceMatrix.array, o = n * 16;
    // local +x -> (hx, hz); local +z -> right (-hz, hx)
    M[o] = hx * sx; M[o + 1] = 0; M[o + 2] = hz * sx; M[o + 3] = 0;
    M[o + 4] = 0; M[o + 5] = sy; M[o + 6] = 0; M[o + 7] = 0;
    M[o + 8] = -hz * sz; M[o + 9] = 0; M[o + 10] = hx * sz; M[o + 11] = 0;
    M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    const C = im.instanceColor.array;
    C[3 * n] = a.r; C[3 * n + 1] = a.g; C[3 * n + 2] = a.b;
    const A = im.userData.attr;
    if (A) { const D = A.array; D[4 * n] = WI[4]; D[4 * n + 1] = WI[5]; D[4 * n + 2] = WI[6]; D[4 * n + 3] = WI[7]; }
  }
  function flush(im) {
    const n = im.userData.n;
    im.count = n;
    if (!n && !im.userData.dirty) return;
    im.userData.dirty = n > 0; // upload once more after the last instance leaves, then idle
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor.needsUpdate = true;
    if (im.userData.attr) im.userData.attr.needsUpdate = true;
  }

  // ---------------------------------------------------------------- update
  let frame = 0;
  const DBG = { turns: 0, uturns: 0, parked: 0, ghosts: 0, redHoldFrames: 0, deadEnd: 0 };
  const stats = { cars: 0, buses: 0, riders: 0, squirrels: 0, drawCalls: 0, desiredCars: 0, desiredRiders: 0, desiredSquirrels: 0 };
  const lodD = hi ? 150 : lo ? 75 : 110;
  const ringMax = hi ? 450 : lo ? 300 : 380, ringMin = 60;
  const maxCars = hi ? 80 : lo ? 40 : 60, maxBuses = hi ? 4 : lo ? 2 : 3, maxRiders = hi ? 25 : lo ? 10 : 16, maxSq = hi ? 30 : lo ? 15 : 22;

  function update(dt, env) {
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.1);
    frame++;
    const P = env.player;
    if (!P) return;
    K.px = P.x; K.pz = P.z; K.playerY = P.y || 0;
    K.hornCd -= dt;
    // player in the Boilermaker Special?
    const pl = ctx.player;
    playerVeh = !!(pl && pl.driving && pl.vehicle);
    if (playerVeh) {
      const vp = pl.vehicle.position, th = pl.vehicle.heading || 0;
      if (vp) { K.playerVehX = vp.x; K.playerVehZ = vp.z; } else { K.playerVehX = K.px; K.playerVehZ = K.pz; }
      K.playerVehHX = Math.cos(th); K.playerVehHZ = -Math.sin(th);
    }
    // camera frustum (for spawn hiding and per-instance culling)
    const cam = env.camera;
    haveCam = !!(cam && cam.isCamera);
    if (haveCam) {
      PSM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      FRU.setFromProjectionMatrix(PSM);
      for (let i = 0; i < 6; i++) { const pl = FRU.planes[i]; PL[4 * i] = pl.normal.x; PL[4 * i + 1] = pl.normal.y; PL[4 * i + 2] = pl.normal.z; PL[4 * i + 3] = pl.constant; }
      cam.getWorldDirection(CF); const fl = hypot(CF.x, CF.z) || 1; K.camFx = CF.x / fl; K.camFz = CF.z / fl;
    }
    // day of week (refreshed once a minute; no per-frame allocation)
    K.minuteT -= dt;
    if (K.minuteT <= 0) { K.minuteT = 60; const d = new Date(); dayCheck = d.getDay(); weekday = dayCheck > 0 && dayCheck < 6; }

    // ---- desired densities
    const h = env.hour ?? 12, night = env.night ?? 0, w = env.weather;
    const base = hourCurve(h) * (weekday ? 1 : 0.68);
    const surge = classSurge(h);
    let carF = Math.min(1.15, base + surge * 0.18);
    if (w === 'snow') carF *= 0.75; else if (w === 'fog') carF *= 0.85;
    let rideF = Math.min(1.2, base + surge * 0.7) * (1 - 0.75 * night);
    if (w === 'rain') rideF *= 0.25; else if (w === 'snow') rideF *= 0.15; else if (w === 'fog') rideF *= 0.7;
    let sqF = (1 - 0.92 * night);
    if (w === 'rain') sqF *= 0.3; else if (w === 'snow') sqF *= 0.5;
    const busService = h >= 6 && h < 24 ? Math.max(2, Math.round(maxBuses * Math.min(1, base * 1.25))) : (h < 1 ? 1 : 0);
    const wantCars = Math.min(CAR_CAP, Math.round(maxCars * carF)), wantBuses = Math.min(BUS_CAP, Math.min(maxBuses, busService));
    const wantRiders = Math.min(RIDER_CAP, Math.round(maxRiders * rideF)), wantSq = Math.min(SQ_CAP, Math.round(maxSq * sqF));
    stats.desiredCars = wantCars; stats.desiredRiders = wantRiders; stats.desiredSquirrels = wantSq;

    // ---- teleport / first frame: refill the whole ring
    const jumped = !(Math.abs(K.px - K.lastPX) < 120 && Math.abs(K.pz - K.lastPZ) < 120);
    K.lastPX = K.px; K.lastPZ = K.pz;
    if (jumped) { for (const c of cars) c.active = false; for (const r of riders) r.active = false; for (const q of squirrels) q.active = false; }

    // ---- despawn far / excess
    let nCars = 0, nBus = 0, nRid = 0, nSq = 0;
    const far2 = (ringMax + 40) ** 2;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c.active) continue;
      const d2 = (c.rx - K.px) ** 2 + (c.rz - K.pz) ** 2;
      if (d2 > far2 || (c.still > 45 && d2 > 90 * 90 && !inView(c, 8))) { c.active = false; continue; }
      if (c.bus) nBus++; else nCars++;
    }
    if (nCars > wantCars + 3 || nBus > wantBuses) {
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (!c.active || (c.bus ? nBus <= wantBuses : nCars <= wantCars + 3)) continue;
        const d2 = (c.rx - K.px) ** 2 + (c.rz - K.pz) ** 2;
        if (d2 > (ringMax * 0.6) ** 2 && !inView(c, 10)) { c.active = false; if (c.bus) nBus--; else nCars--; break; }
      }
    }
    for (let i = 0; i < RIDER_CAP; i++) {
      const c = riders[i];
      if (!c.active) continue;
      const d2 = (c.rx - K.px) ** 2 + (c.rz - K.pz) ** 2;
      if (d2 > 195 * 195 || (nRid >= wantRiders + 2 && d2 > 110 * 110 && !inView(c, 3))) { c.active = false; continue; }
      nRid++;
    }
    for (let i = 0; i < SQ_CAP; i++) {
      const q = squirrels[i];
      if (!q.active) continue;
      const d2 = (q.x - K.px) ** 2 + (q.z - K.pz) ** 2;
      if (d2 > 75 * 75 || (nSq >= wantSq + 2 && d2 > 45 * 45)) { q.active = false; continue; }
      nSq++;
    }
    // ---- spawn
    if (jumped) {
      for (let k = 0; k < wantCars * 3 && nCars < wantCars; k++) if (spawnCar(false, ringMin, ringMax, 0)) nCars++;
      for (let k = 0; k < wantBuses * 6 && nBus < wantBuses; k++) if (spawnCar(true, ringMin, ringMax, 0)) nBus++;
      for (let k = 0; k < wantRiders * 3 && nRid < wantRiders; k++) if (spawnRider(25, 150, 0)) nRid++;
      for (let k = 0; k < wantSq * 4 && nSq < wantSq; k++) if (spawnSquirrel(8, 45)) nSq++;
    } else {
      for (let k = 0; k < 2 && nCars < wantCars; k++) if (spawnCar(false, ringMax * 0.55, ringMax, ringMax * 0.75)) nCars++;
      if (nBus < wantBuses && (frame & 7) === 0 && spawnCar(true, ringMax * 0.55, ringMax, ringMax * 0.75)) nBus++;
      if (nRid < wantRiders && (frame & 1) === 0 && spawnRider(100, 160, 140)) nRid++;
      if (nSq < wantSq && (frame & 3) === 0 && spawnSquirrel(28, 50)) nSq++;
    }

    // ---- simulate
    hashBuild();
    K.tNow = sigTime(); K.dt = dt;
    const par = frame & 1;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c.active) continue;
      c.acc += dt;
      const d2 = (c.rx - K.px) ** 2 + (c.rz - K.pz) ** 2;
      if (d2 > 220 * 220 && (i & 1) !== par && c.acc < 0.1) continue; // far cars: every other frame
      K.sdt = c.acc; stepCar(c);
      c.acc = 0;
    }
    for (let i = 0; i < RIDER_CAP; i++) {
      const c = riders[i];
      if (!c.active) continue;
      c.acc += dt;
      const d2 = (c.rx - K.px) ** 2 + (c.rz - K.pz) ** 2;
      if (d2 > 80 * 80 && (i & 1) !== par && c.acc < 0.1) continue;
      K.sdt = c.acc; stepRider(c);
      c.acc = 0;
    }
    for (let i = 0; i < SQ_CAP; i++) if (squirrels[i].active) stepSquirrel(squirrels[i]);

    // ---- write instances
    for (let i = 0; i < allMeshes.length; i++) allMeshes[i].userData.n = 0;
    const lod2 = lodD * lodD, busLod2 = (lodD * 1.7) ** 2;
    nCars = 0; nBus = 0; nRid = 0; nSq = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c.active) continue;
      if (c.bus) nBus++; else nCars++;
      if (haveCam && !inView(c, c.bus ? 9 : 6)) continue;
      const d2 = (c.rx - K.px) ** 2 + (c.rz - K.pz) ** 2;
      const T = TYPE[c.type];
      if (d2 < (c.bus ? busLod2 : lod2)) {
        const im = c.bus ? busMesh : carMeshes[T.mesh];
        WI[0] = CAR_Y; WI[1] = 1; WI[2] = 1; WI[3] = 1; WI[4] = c.brake; WI[5] = c.flags; WI[6] = c.seed; WI[7] = 0;
        writeInst(im, c);
      } else {
        WI[0] = CAR_Y; WI[1] = T.lx; WI[2] = T.ly; WI[3] = T.lz; WI[4] = c.brake; WI[5] = 0; WI[6] = c.seed; WI[7] = 0;
        writeInst(loMesh, c);
      }
    }
    for (let i = 0; i < RIDER_CAP; i++) {
      const c = riders[i];
      if (!c.active) continue;
      nRid++;
      if (haveCam && !inView(c, 2)) continue;
      WI[0] = c.e.kind === 2 ? CAR_Y : PATH_Y; WI[1] = 1; WI[2] = 1; WI[3] = 1; WI[4] = c.k1; WI[5] = c.k2; WI[6] = c.phase; WI[7] = c.v > 0.3 ? c.amp : 0;
      writeInst(c.kind ? scootMesh : bikeMesh, c);
    }
    for (let i = 0; i < SQ_CAP; i++) {
      const q = squirrels[i];
      if (!q.active) continue;
      nSq++;
      q.rx = q.x; q.rz = q.z;
      if (haveCam && !inView(q, 1)) continue;
      const n = sqMesh.userData.n++;
      const hx = Math.cos(q.yaw), hz = Math.sin(q.yaw), cp = Math.cos(q.pitch), sp = Math.sin(q.pitch), sc = q.scale;
      let x = q.x, z = q.z;
      if (q.state === 5) { x = q.tx - hx * 0.3; z = q.tz - hz * 0.3; }
      const M = sqMesh.instanceMatrix.array, o = n * 16;
      M[o] = hx * cp * sc; M[o + 1] = sp * sc; M[o + 2] = hz * cp * sc; M[o + 3] = 0;
      M[o + 4] = -hx * sp * sc; M[o + 5] = cp * sc; M[o + 6] = -hz * sp * sc; M[o + 7] = 0;
      M[o + 8] = -hz * sc; M[o + 9] = 0; M[o + 10] = hx * sc; M[o + 11] = 0;
      M[o + 12] = x; M[o + 13] = q.y; M[o + 14] = z; M[o + 15] = 1;
      const C = sqMesh.instanceColor.array; C[3 * n] = q.r; C[3 * n + 1] = q.g; C[3 * n + 2] = q.b;
    }
    let dc = 0;
    for (let i = 0; i < allMeshes.length; i++) { const im = allMeshes[i]; flush(im); if (im.count) dc += im.castShadow ? 2 : 1; }
    stats.cars = nCars; stats.buses = nBus; stats.riders = nRid; stats.squirrels = nSq; stats.drawCalls = dc;
  }

  // keep a point (the player) out of every moving vehicle's oriented box; returns true if it moved
  function pushOut(pos, radius = 0.4) {
    let moved = false;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c.active) continue;
      const dx = pos.x - c.rx, dz = pos.z - c.rz;
      const ex = c.hl + radius, ez = c.hw + radius;
      if (dx * dx + dz * dz > ex * ex + ez * ez) continue;
      if (pos.y !== undefined && (pos.y > CAR_Y + c.h || pos.y < -1)) continue;
      let lx = dx * c.hx + dz * c.hz, lz = -dx * c.hz + dz * c.hx;
      if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) continue;
      if (ex - Math.abs(lx) < ez - Math.abs(lz)) lx = Math.sign(lx || 1) * ex; else lz = Math.sign(lz || 1) * ez;
      pos.x = c.rx + lx * c.hx - lz * c.hz;
      pos.z = c.rz + lx * c.hz + lz * c.hx;
      moved = true;
    }
    return moved;
  }

  const api = {
    group, update, pushOut, stats, lastHorn: { x: 0, z: 0, bus: false },
    debug: { cars, riders, squirrels, lanes, counters: DBG },
    info: { nodes: G.N, edges: G.edges.length, lanes: lanes.length, stopLines: nStops, junctions: junctions.length, riderEdges: RG.edges.length, lawns: lawns.length, buildMs: 0 },
  };
  api.info.buildMs = Math.round(performance.now() - t0);
  return api;
}
