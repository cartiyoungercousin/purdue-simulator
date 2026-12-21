// Elliott Hall of Music (1940; Walter Scholer with J. Andre Fouilhoux of Radio City Music Hall): the 6,005-seat
// proscenium hall during the Purdue Christmas Show (Purdue Musical Organizations, December).
//
// Local frame = the exterior model's frame (landmarks/elliott.js): +x runs from the curved front drum (x < -22)
// toward the stage house (x 28..41, next to Hovde Hall); z spans the long sides (frontispiece doors at x 0.8 / 6 /
// 11.2 on both sides, exit-stair doors at x -17.75). Seating follows the venue's seating charts: main floor rows
// AA-XX + A-Z (48 rows), First Balcony A-U (19 rows) and Second Balcony A-M (12 rows), seven sections across
// (300 / 200 / 100 / centre / 100 / 200 / 300), curved rows centred behind the stage, straight aisles.
//
// Spaces: glazed side entrance lobbies (steps up to the main-floor side aisles), the raked main floor with orchestra
// pit, the stage behind a stepped gilt proscenium, side stair halls up to the balcony, the First / Second Balcony with a
// cross-aisle, and the main lobby in the curved drum (box office, ticket window, coat racks, restrooms, ushers).
// Referenced (purdue.edu): 6,005 seats on a main floor and two balconies, a 136 x 37 ft stage, Art Deco auditorium
// reached by wide stairs, box office in the main lobby, step-free north and south doors, no elevators, the Purdue
// Christmas Show staged here by Purdue Musical Organizations. Room layout and all finishes are estimates.
import * as THREE from 'three';
import { toLocal, cleanPoly, orientOut, clipHalf, offsetPoly, edgesOf } from '../landmarks/_sharedB.js';
import { materials, signAtlas, glowAtlas, signGeo, SIGNS, GLOWS, ATLAS_SIZE } from './elliott_tex.js';
import { buildCrowd } from './elliott_crowd.js';

// ---------------------------------------------------------------------------------------------- layout
const CX = 44;                 // centre of the row arcs (behind the stage)
const XP = 27.6;               // proscenium wall, house face
const PW = 12, PY0 = 1.1, PY1 = 12.6; // proscenium half width, stage floor, arch top
const ZST = 21.2;              // stage house side walls / proscenium wall half width
const XS = 12.6, ZS = 26.0;    // side wall -> splay wall corner
const ZP2 = 20.0;              // splay wall meets the proscenium wall
const XC = -9.4;               // main-floor rear chamfer meets the side wall
const ZA = 20.3;               // rear arc ends / chamfers start
const RW = 65.4;               // main-floor rear wall radius
const RB = 75.3;               // balcony rear wall radius
const XU = -21.4;              // balcony rear chamfer start
const ZO = 28.6;               // outer long walls (centre line)
const YF = 2.75;               // foyer / rear cross-aisle level
const R0 = 24.2, RS = 0.84, NR = 48;          // main floor rows
const rowY = (i) => 0.1 + i * 0.055;
const RP0 = 17.9, RP1 = 22.3, YPIT = -2.2;    // orchestra pit
const B1 = { r0: 45.0, dr: 0.9, n: 19, y0: 7.4, dy: 0.36 };  // First Balcony A-U
const B2 = { r0: 64.0, dr: 0.9, n: 12, y0: 14.6, dy: 0.42 }; // Second Balcony A-M
const YX = 14.2, YREAR = 19.6;                // balcony cross-aisle, rear walkway
const RC = [14, 20, 25.5, 31, 36.5, 42, 47.5, 53, 58.5, 64, 69.5, 75.6];
const YC = RC.slice(0, -1).map((r) => 15.5 + (r - 14) * 0.12); // ceiling bands (inner edge heights)
const SW = 0.52;               // seat width
const SEC = [[-3.38, 3.38], [4.48, 11.24], [-11.24, -4.48], [12.34, 19.1], [-19.1, -12.34], [20.2, 24.8], [-24.8, -20.2]];
const AISLE = [[3.38, 4.48], [11.24, 12.34], [19.1, 20.2], [24.8, 26.0]];
const VEST = [0.8, 6, 11.2];   // side entrance doors (exterior frontispiece)
const XR = -17.75;             // rear exit-stair doors

const pt = (r, th) => [CX - r * Math.cos(th), r * Math.sin(th)];
const splayZ = (x) => ZS - (x - XS) * (ZS - ZP2) / (XP - XS);
const xA = CX - Math.sqrt(RW * RW - ZA * ZA);
const CH = { ax: xA, az: ZA, dx: XC - xA, dz: ZS - ZA }; CH.len = Math.hypot(CH.dx, CH.dz);
const CU = { ax: XU, az: ZA, dx: -12 - XU, dz: ZS - ZA }; CU.len = Math.hypot(CU.dx, CU.dz);
function insideMain(x, z, m = 0) {
  const az = Math.abs(z);
  if (x > XP - m || az > ZS - m) return false;
  if (x > XS && az > splayZ(x) - m) return false;
  if (Math.hypot(CX - x, z) > RW - m) return false;
  return (CH.dx * (az - CH.az) - CH.dz * (x - CH.ax)) / CH.len <= -m;
}
function insideUpper(x, z, m = 0) {
  const az = Math.abs(z);
  if (x > XP - m || az > ZS - m) return false;
  if (x > XS && az > splayZ(x) - m) return false;
  if (Math.hypot(CX - x, z) > RB - m) return false;
  if (x < XU) return az <= ZA - m;
  return (CU.dx * (az - CU.az) - CU.dz * (x - CU.ax)) / CU.len <= -m;
}
function thLim(r, inside) {
  if (!inside(...pt(r, 0))) return -1;
  let th = 0; const st = 0.015;
  while (th < Math.PI / 2 && inside(...pt(r, th + st))) th += st;
  let lo = th, hi = Math.min(Math.PI / 2, th + st);
  for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (inside(...pt(r, m))) lo = m; else hi = m; }
  return lo;
}
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
// tier height of the main floor under (x, z)
const mainY = (x, z) => { const i = Math.round((Math.hypot(CX - x, z) - R0) / RS); return i < 0 ? 0 : i >= NR ? YF : rowY(i); };

export function meta(ctx) {
  const lm = ctx.data?.landmarks?.elliott;
  if (!lm) return null;
  const doors = [];
  for (const xd of [6, 0.8, 11.2]) {
    doors.push({ out: [xd, 32.6], outYaw: Math.PI, in: [xd, 28.0], inYaw: 0, label: 'South doors' });
    doors.push({ out: [xd, -32.4], outYaw: 0, in: [xd, -28.0], inYaw: Math.PI, label: 'North doors' });
  }
  doors.push({ out: [XR, 31.9], outYaw: Math.PI, in: [XR, 28.0], inYaw: 0, label: 'Foyer stair' });
  return {
    name: 'Elliott Hall of Music', origin: [lm.x, lm.z], rot: -(lm.a ?? -0.6844), doors,
    light: { color: 0xffe6c8, ground: 0xb09078, hemi: 1.25, dir: 0.7, dirColor: 0xffe2c0, env: 0.3, sun: 0.1, exposure: 1.0 },
  };
}

export async function build(ctx, K) {
  const lm = ctx.data.landmarks.elliott;
  const R = rng(1940);
  materials(K);
  const atlas = signAtlas(K), glow = glowAtlas(K);
  K.mat('signs', { map: atlas, roughness: 0.7 });
  K.mat('glow', { map: glow, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.6 });

  // ------------------------------------------------------------------------------------------ helpers
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), V1 = new THREE.Vector3(1, 1, 1);
  const place = (x, y, z, ry = 0, rx = 0, rz = 0) => tmpM.clone().compose(new THREE.Vector3(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz, 'YXZ')).clone(), V1);
  const box = (m, x, y, z, w, h, d, o = {}) => K.box(m, x, y, z, w, h, d, o);
  const deco = (m, x, y, z, w, h, d, o = {}) => K.box(m, x, y, z, w, h, d, { ...o, solid: false });
  const sign = (key, x, y, z, w, h, ry = 0, mat = 'signs') => K.add(mat, signGeo((mat === 'glow' ? GLOWS : SIGNS)[key], mat === 'glow' ? 1024 : ATLAS_SIZE, mat === 'glow' ? 512 : ATLAS_SIZE, w, h), place(x, y, z, ry));
  const exitSign = (x, y, z, ry, back = 'black') => { const nx = Math.sin(ry), nz = Math.cos(ry); deco(back, x - nx * 0.05, y, z - nz * 0.05, 0.7, 0.3, 0.08, { ry }); sign('exit', x + nx * 0.0, y, z + nz * 0.0, 0.62, 0.26, ry, 'glow'); };
  const yawTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  // Art Deco frieze: the 8:1 band texture, unstretched, along a wall face from (x0, z0) to (x1, z1); n = inward normal
  function frieze(x0, z0, x1, z1, y, h, nx, nz, off = 0.02) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) return;
    const g = new THREE.PlaneGeometry(L, h), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / (h * 8));
    K.add('deco', g, place((x0 + x1) / 2 + nx * off, y, (z0 + z1) / 2 + nz * off, Math.atan2(nx, nz)));
  }
  /** wall sconce: gilt back plate, stepped glass shade lighting up and down */
  function sconce(x, y, z, ry) {
    const nx = Math.sin(ry), nz = Math.cos(ry), at = (m, o, dy, w, h, d) => deco(m, x + nx * o, y + dy, z + nz * o, w, h, d, { ry });
    at('gold', 0.02, 0, 0.3, 0.74, 0.04); at('lamp', 0.08, 0.06, 0.14, 0.46, 0.09); at('lamp', 0.07, 0.34, 0.22, 0.09, 0.08);
    at('gold', 0.09, -0.21, 0.24, 0.06, 0.13); at('gold', 0.06, -0.31, 0.1, 0.14, 0.07);
  }
  /** framed picture on a wall face (ry = facing into the room) */
  function framed(key, x, y, z, ry, w, h) {
    const nx = Math.sin(ry), nz = Math.cos(ry);
    deco('bronze', x + nx * 0.025, y, z + nz * 0.025, w + 0.12, h + 0.12, 0.04, { ry });
    deco('gold', x + nx * 0.04, y, z + nz * 0.04, w + 0.03, h + 0.03, 0.02, { ry });
    sign(key, x + nx * 0.062, y, z + nz * 0.062, w, h, ry);
  }
  /** hanging lantern (stepped glass drum on a rod) from a ceiling at yTop */
  function lantern(x, z, yTop, drop = 0.75) {
    const y = yTop - drop;
    K.cyl('gold', x, yTop - drop / 2 + 0.1, z, 0.018, 0.018, drop - 0.2, { solid: false, seg: 6 });
    for (const [dy, r, h, m] of [[0.14, 0.2, 0.06, 'gold'], [0.0, 0.27, 0.22, 'lamp'], [-0.16, 0.18, 0.1, 'lamp'], [-0.25, 0.07, 0.08, 'gold']]) K.cyl(m, x, y + dy, z, r, r * 0.9, h, { solid: false, seg: 14 });
  }
  /** Glazed bronze entrance screen with door pairs. The player is held by thin posts: a camera boom passes between
   *  them, so the third-person view looks in through the glass instead of jamming against the doors. */
  function glassScreen(x0, x1, sg, doors, top = 4.4) {
    const z = sg * (ZO - 0.1), mid = (x0 + x1) / 2, w = x1 - x0;
    deco('glassClear', mid, top / 2, z, w, top, 0.015);
    for (const [y, h] of [[0.07, 0.14], [2.82, 0.12], [top - 0.05, 0.1]]) deco('bronze', mid, y, z, w, h, 0.08);
    const stiles = [x0 + 0.04, x1 - 0.04];
    for (const d of doors) {
      for (const e of [-1.12, 1.12]) if (d + e > x0 && d + e < x1) stiles.push(d + e);
      deco('bronze', d, 1.4, z, 0.022, 2.8, 0.05);
      for (const e of [-0.56, 0.56]) { deco('gold', d + e, 1.05, z - sg * 0.07, 0.78, 0.045, 0.035); deco('bronze', d + e, 2.55, z - sg * 0.02, 1.02, 0.05, 0.03); }
      K.add('deco', new THREE.RingGeometry(0.3, 0.36, 24, 1, 0, Math.PI), place(d, 2.9, z - sg * 0.05, sg > 0 ? Math.PI : 0));
    }
    stiles.sort((a, b) => a - b);
    for (let i = 0; i < stiles.length; i++) {
      deco('bronze', stiles[i], top / 2, z, 0.075, top, 0.1);
      const n = i + 1 < stiles.length ? stiles[i + 1] - stiles[i] : 0;
      if (n > 2.5) deco('bronze', stiles[i] + n / 2, top / 2, z, 0.05, top, 0.08);
    }
    const n = Math.ceil(w / 0.42);
    for (let i = 0; i <= n; i++) K.solidCircle(x0 + (i * w) / n, sg * (ZO - 0.1), 0.02, 0, 2.3);
  }

  // straight wall with arbitrary rectangular holes ({a, b, y0, y1} along the wall from (x0, z0)); each piece solid
  function W(mat, x0, z0, x1, z1, y0, y1, t, ops = [], o = {}) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 1e-3) return null;
    const ux = (x1 - x0) / L, uz = (z1 - z0) / L, ry = Math.atan2(-uz, ux);
    const piece = (a, b, ya, yb) => {
      if (b - a < 0.005 || yb - ya < 0.005) return;
      const c = (a + b) / 2; K.box(mat, x0 + ux * c, (ya + yb) / 2, z0 + uz * c, b - a, yb - ya, t, { ry, tile: o.tile ?? 1.5, solid: o.solid });
    };
    const S = ops.map((p) => ({ a: Math.max(0, p.a), b: Math.min(L, p.b), y0: p.y0 ?? y0, y1: p.y1 ?? y0 + 2.4 }));
    const cs = [...new Set([0, L, ...S.flatMap((p) => [p.a, p.b])])].sort((a, b) => a - b);
    for (let i = 0; i < cs.length - 1; i++) {
      const a = cs[i], b = cs[i + 1], mid = (a + b) / 2;
      const holes = S.filter((p) => p.a <= mid && p.b >= mid).sort((p, q) => p.y0 - q.y0);
      let y = y0; for (const h of holes) { piece(a, b, y, h.y0); y = Math.max(y, h.y1); } piece(a, b, y, y1);
    }
    return { ux, uz, nx: -uz, nz: ux, L, ry };
  }
  // triangle strip between point rows A and B ([x, y, z]); winding chosen so normals follow `want`
  function strip(mat, A, B, want, tile = 2) {
    const pos = [];
    const tri = (p, q, r) => {
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const w = typeof want === 'function' ? want(p) : want;
      if (nx * w[0] + ny * w[1] + nz * w[2] >= 0) pos.push(...p, ...q, ...r); else pos.push(...p, ...r, ...q);
    };
    for (let i = 0; i < A.length - 1; i++) { tri(A[i], B[i], A[i + 1]); tri(A[i + 1], B[i], B[i + 1]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    K.add(mat, g, null, { tile });
  }
  const arc = (r, th, y, N) => { const P = []; for (let i = 0; i <= N; i++) { const [x, z] = pt(r, -th + (2 * th * i) / N); P.push([x, y, z]); } return P; };
  const arcAB = (r, ta, tb, y, N) => { const P = []; for (let i = 0; i <= N; i++) { const [x, z] = pt(r, ta + ((tb - ta) * i) / N); P.push([x, y, z]); } return P; };
  const toStage = (p) => [CX - p[0], 0, -p[2]];
  const awayStage = (p) => [p[0] - CX, 0, p[2]];
  const UP = [0, 1, 0], DOWN = [0, -1, 0];
  const segN = (r, th, per = 1.2) => Math.max(6, Math.ceil((2 * th * r) / per));
  // polar band (r0..r1) as floor/ceiling strip + optional walkable collision
  function band(mat, r0, r1, y, inside, o = {}) {
    const t0 = thLim(r0, inside), t1 = thLim(r1, inside); if (t0 < 0 || t1 < 0) return null;
    const N = segN(Math.max(r0, r1), Math.max(t0, t1), o.per ?? 1.2);
    const A = arc(r0, t0, y, N), B = arc(r1, t1, y, N);
    strip(mat, A, B, o.down ? DOWN : UP, o.tile ?? 2);
    if (o.walk !== undefined) K.solidPoly([...A.map((p) => [p[0], p[2]]), ...B.reverse().map((p) => [p[0], p[2]])], y - o.walk, y);
    return { t0, t1, N };
  }

  // seats / audience
  const seats = [], people = [];
  const PAL = [['#151515', 0.2], ['#2e2e33', 0.11], ['#1d2840', 0.1], ['#5a1a22', 0.1], ['#23402c', 0.07], ['#e4ded2', 0.08], ['#7a7b80', 0.09],
    ['#8a6a48', 0.07], ['#c9a54a', 0.05], ['#b2202a', 0.06], ['#3c5a8a', 0.04], ['#cfb991', 0.03]].map(([h, w]) => [new THREE.Color(h), w]);
  const pick = (x) => { for (const [c, w] of PAL) { if (x < w) return c; x -= w; } return PAL[0][0]; };
  let seatCount = 0;
  function seatRow(r, y, inside, fill, solidTop = 0.88) {
    const th = thLim(r, inside); if (th < 0) return;
    const zmax = r * Math.sin(th);
    for (const [za0, zb0] of SEC) {
      const za = Math.max(za0, -zmax), zb = Math.min(zb0, zmax); if (zb - za < 0.6) continue;
      const ta = Math.asin(za / r), tb = Math.asin(zb / r), L = r * (tb - ta), n = Math.floor((L + 0.04) / SW); if (n < 1) continue;
      const off = (L - n * SW) / 2;
      for (let k = 0; k < n; k++) {
        const t = ta + (off + (k + 0.5) * SW) / r, [x, z] = pt(r, t), yaw = Math.atan2(CX - x, -z);
        seats.push(x, y, z, yaw); seatCount++;
        if (R() < fill) { const c = pick(R()); people.push({ x, y, z, yaw, col: [c.r, c.g, c.b], seed: R(), kind: 0, s: 0.92 + R() * 0.14 }); }
      }
      const t0 = ta + (off - 0.03) / r, t1 = tb - (off - 0.03) / r; // seat block solid hugs the seats (aisles stay clear)
      const A = arcAB(r - 0.36, t0, t1, 0, 4), B = arcAB(r + 0.36, t0, t1, 0, 4);
      K.solidPoly([...A.map((p) => [p[0], p[2]]), ...B.reverse().map((p) => [p[0], p[2]])], y, y + solidTop);
      for (const t of [t0, t1]) { const [x, z] = pt(r - 0.05, t); deco('amber', x, y + 0.22, z, 0.06, 0.05, 0.06); }
    }
  }
  // aisle runners (carpet) + balcony half steps
  function aisleRunners(ra, rb, y, zmax, half = 0) {
    for (const [a0, b0] of AISLE) for (const sg of [1, -1]) {
      const za = a0, zb = Math.min(b0, zmax); if (zb - za < 0.3) continue;
      const Q = [[ra, za], [ra, zb], [rb, zb], [rb, za]].map(([r, z]) => [CX - Math.sqrt(r * r - z * z), y + 0.006, sg * z]);
      strip('carpet', [Q[0], Q[1]], [Q[3], Q[2]], UP, 1.2);
      if (half > 0) { const zc = sg * (za + zb) / 2, xr = CX - Math.sqrt(Math.max(0, (ra - 0.22) ** 2 - zc * zc)); deco('carpet', xr, y - half / 2, zc, 0.42, half, zb - za, { tile: 1.2 }); }
    }
  }

  // ================================================================================= MAIN FLOOR
  // base floor (front walkway, under everything)
  const pitEdge = []; { const t = Math.asin(13.5 / RP1); for (let i = 0; i <= 24; i++) pitEdge.push(pt(RP1, -t + (2 * t * i) / 24)); }
  K.floor('floorDark', [[XP, -ZST], [XP, -13.5], ...pitEdge, [XP, 13.5], [XP, ZST], [XS, ZS], [XC, ZS], [xA, ZA], [-21.6, 0], [xA, -ZA], [XC, -ZS], [XS, -ZS]], 0, { tile: 2 });
  const inM = (x, z) => insideMain(x, z, 0);
  const inMv = (x, z) => insideMain(x, z, -0.15);
  for (let i = 0; i <= NR; i++) {
    const r = R0 + i * RS, ra = r - RS / 2, rb = i === NR ? RW - 0.1 : r + RS / 2, y = i === NR ? YF : rowY(i);
    const yPrev = i === 0 ? 0 : rowY(i - 1);
    const t0 = thLim(ra, inM), t1 = thLim(rb, inM); if (t0 < 0 || t1 < 0) continue;
    const N = segN(rb, Math.max(t0, t1));
    // collision overlaps the next tier by 6 cm (chord mismatch between neighbouring arcs left hairline gaps)
    const t1o = thLim(rb + 0.06, inM), A = arc(ra, t0, y, N), B = arc(rb + 0.06, t1o < 0 ? t1 : t1o, y, N);
    // visual slightly overextended into the walls, collision exact
    const v0 = thLim(ra, inMv), v1 = thLim(rb, inMv);
    strip(i === NR ? 'carpet' : 'floorDark', arc(ra, v0, y, N), arc(rb, v1, y, N), UP, i === NR ? 1.2 : 2);
    strip('floorDark', arc(ra, v0, yPrev, N), arc(ra, v0, y, N), toStage, 1);
    K.solidPoly([...A.map((p) => [p[0], p[2]]), ...B.reverse().map((p) => [p[0], p[2]])], 0, y);
    if (i < NR) {
      aisleRunners(ra, rb, y, rb * Math.sin(Math.min(t0, t1)) - 0.02);
      const fill = i === 15 ? 0.95 : 0.9;
      seatRow(r, y, (x, z) => insideMain(x, z, 1.2) && !(i === 15 && Math.abs(z) > 20), fill);
    }
  }
  // wheelchair spaces at row QQ (outer sections) - two guests in wheelchairs
  for (const sg of [1, -1]) {
    const r = R0 + 15 * RS, th = Math.asin((sg * 22.2) / r), [x, z] = pt(r, th), y = rowY(15), yaw = Math.atan2(CX - x, -z);
    deco('black', x, y + 0.3, z, 0.62, 0.05, 0.6, { ry: yaw });
    for (const s of [-1, 1]) K.cyl('chrome', x + Math.cos(yaw) * 0.32 * s, y + 0.3, z - Math.sin(yaw) * 0.32 * s, 0.3, 0.3, 0.03, { rz: Math.PI / 2, ry: yaw, solid: false, seg: 14 });
    K.person(x, y + 0.5, z, yaw, { pose: 'sit', top: sg > 0 ? '#2a3550' : '#5a1f24' });
  }

  // ---------------------------------------------------------------------------------- orchestra pit
  {
    const tP = Math.asin(13.5 / RP1), tS = Math.acos((CX - XP) / RP0);
    const outer = []; for (let i = 0; i <= 24; i++) outer.push(pt(RP1, -tP + (2 * tP * i) / 24));
    const inner = []; for (let i = 0; i <= 12; i++) inner.push(pt(RP0, tS - (2 * tS * i) / 12));
    const poly = [...outer, [XP, 13.5], ...inner.map(([x, z]) => [Math.min(x, XP), z]), [XP, -13.5]];
    K.floor('black', poly, YPIT, { tile: 2 });
    K.solidPoly(poly, YPIT - 0.3, 1.0);
    // the pit sinks below campus grade: a depth 'punch' over the opening clears the terrain's depth (drawn after the
    // terrain, before every interior mesh) so the pit's own floor and walls paint over the grass
    {
      const sh = new THREE.Shape(outer.concat([[XP + 0.02, 13.62]], inner.map(([x, z]) => [Math.min(x, XP + 0.02), z]), [[XP + 0.02, -13.62]]).map(([x, z]) => new THREE.Vector2(x, -z)));
      const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); g.translate(0, 0.015, 0);
      const punch = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'void main(){ gl_FragDepth = 1.0; }', colorWrite: false, depthWrite: true, depthTest: true, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide }));
      punch.name = 'elliott-pit-punch'; punch.renderOrder = 1; punch.frustumCulled = false; K.extra.push(punch);
      let done = false;
      K.onUpdate(() => { if (done) return; done = true; K.group.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && o !== punch && o.renderOrder === 0) o.renderOrder = 2; }); });
    }
    // house-side pit wall + padded rail with brass cap
    const N = 24, A0 = outer.map(([x, z]) => [x, YPIT, z]), A1 = outer.map(([x, z]) => [x, 0, z]);
    strip('walnut', A0, A1, toStage, 1);
    const rIn = arc(RP1, tP, 0.95, N), rOut = arc(RP1 + 0.3, Math.asin(13.5 / (RP1 + 0.3)), 0.95, N);
    strip('velvet', arc(RP1 + 0.3, Math.asin(13.5 / (RP1 + 0.3)), 0, N), rOut, awayStage, 1);
    strip('velvet', arc(RP1, tP, 0, N), rIn, toStage, 1);
    strip('gold', rIn, rOut, UP, 1);
    K.solidPoly([...arc(RP1 - 0.05, tP, 0, N).map((p) => [p[0], p[2]]), ...arc(RP1 + 0.32, Math.asin(13.5 / (RP1 + 0.32)), 0, N).reverse().map((p) => [p[0], p[2]])], 0, 1.0);
    for (const sg of [1, -1]) { const x0 = outer[sg > 0 ? 24 : 0][0]; deco('walnut', (x0 + XP) / 2, (YPIT + 1.0) / 2, sg * 13.6, XP - x0, 1.0 - YPIT, 0.2); deco('gold', (x0 + XP) / 2, 1.02, sg * 13.6, XP - x0, 0.05, 0.26); }
    // stage-side pit wall: apron face + under-stage wall
    strip('walnut', inner.map(([x, z]) => [x, YPIT, z]), inner.map(([x, z]) => [x, PY0, z]), (p) => [p[0] - CX, 0, p[2]], 1);
    for (const sg of [1, -1]) deco('walnut', XP + 0.05, (YPIT + PY0) / 2, sg * (7.18 + 13.5) / 2, 0.1, PY0 - YPIT, 13.5 - 7.18);
  }

  // ---------------------------------------------------------------------------------- house walls
  const HTOP = 24;
  // proscenium wall: house face at XP, opening |z| < PW from the stage floor to the arch top
  W('house', XP + 0.3, -ZST, XP + 0.3, ZST, 0, 17.5, 0.6, [{ a: ZST - PW, b: ZST + PW, y0: PY0, y1: PY1 }]);
  deco('black', XP + 0.2, (YPIT + PY0) / 2, 0, 0.1, PY0 - YPIT, 2 * 7.2);
  // stepped gilt proscenium frame (Radio City lineage): four bands stepping toward the house
  for (let k = 0; k < 4; k++) {
    const d = 0.3 + 0.22 * k, zi = PW + k * 0.55, yt = PY1 + k * 0.55, m = k % 2 ? 'deco' : 'gold', xc = XP - d / 2;
    for (const sg of [1, -1]) deco(m, xc, (YPIT + yt) / 2, sg * (zi + 0.27), d, yt - YPIT, 0.54);
    deco(m, xc, yt + 0.27, 0, d, 0.54, 2 * (zi + 0.54));
  }
  deco('grille', XP - 0.05, 15.4, 0, 0.1, 0.7, 2 * PW + 3, { tile: 1 });
  // splay walls with acoustic slat panelling + exits to the stair halls
  for (const sg of [1, -1]) {
    const w = W('house', XS, sg * ZS, XP, sg * ZP2, 0, HTOP, 0.3, [{ a: 12.2, b: 14.0, y0: 0, y1: 2.6 }]);
    const ins = sg > 0 ? -1 : 1, nx = -w.nz * ins * -1, nz = w.nx * ins * -1; void nx; void nz;
    const n = [w.uz * sg, -w.ux * sg]; // inward (toward the house centre)
    const L = w.L;
    for (let s = 0.9; s < L - 0.4; s += 1.6) {
      if (s > 11.6 && s < 14.6) continue;
      const x = XS + w.ux * s + n[0] * 0.22, z = sg * ZS + w.uz * s + n[1] * 0.22;
      deco('slats', x, 6.5, z, 1.5, 10, 0.12, { ry: w.ry + sg * 0.1, tile: 2 });
      deco('gold', x - w.ux * 0.79, 6.5, z - w.uz * 0.79, 0.06, 10, 0.18, { ry: w.ry });
    }
    const dx = XS + w.ux * 13.1 + n[0] * 0.2, dz = sg * ZS + w.uz * 13.1 + n[1] * 0.2, dry = Math.atan2(n[0], n[1]);
    exitSign(dx + n[0] * 0.1, 2.95, dz + n[1] * 0.1, dry);
    deco('bronze', dx, 1.3, dz, 2.0, 2.7, 0.06, { ry: w.ry }); // frame back plate
    // wreath on the proscenium side wall
    K.add('garland', new THREE.TorusGeometry(0.9, 0.22, 8, 20), place(XP - 0.15, 9, sg * 16.8, -Math.PI / 2));
    deco('red', XP - 0.3, 8.2, sg * 16.8, 0.1, 0.35, 0.5);
  }
  // long side walls (house) with entrance openings and the balcony stair door
  for (const sg of [1, -1]) {
    const ops = VEST.map((xd) => ({ a: xd - 1.15 - XC, b: xd + 1.15 - XC, y0: 0, y1: mainY(xd, sg * 25.4) + 2.5 }));
    ops.push({ a: 5.4 - XC, b: 7.4 - XC, y0: 7.6, y1: 10.0 });
    W('house', XC, sg * ZS, XS, sg * ZS, 0, HTOP, 0.25, ops);
    W('house', -12, sg * ZS, XC, sg * ZS, 9.2, HTOP, 0.25);
    const zi = sg * (ZS - 0.17);
    // walnut wainscot following the rake, splayed acoustic panels and sconces
    for (let x = XC + 0.6; x < XS - 0.3; x += 1.2) {
      if (VEST.some((xd) => Math.abs(x - xd) < 1.5)) continue;
      const y = mainY(x, sg * 25.4); deco('walnut', x, y + 1.25, zi, 1.18, 2.5, 0.08);
    }
    for (let x = XC + 2.5; x < XS - 1; x += 3.6) {
      deco('slats', x, 5.4, zi - sg * 0.1, 1.8, 3.6, 0.1, { ry: sg * 0.12 });
      deco('lamp', x + 1.8, 4.6, zi, 0.22, 0.5, 0.1); deco('gold', x + 1.8, 4.3, zi, 0.34, 0.08, 0.14);
      deco('lamp', x + 1.8, 15.2, zi, 0.22, 0.6, 0.1); deco('gold', x + 1.8, 14.85, zi, 0.4, 0.08, 0.14);
      deco('house', x, 16, zi, 0.6, 14, 0.12);
    }
    for (const xd of VEST) exitSign(xd, mainY(xd, sg * 25.4) + 2.78, sg * (ZS - 0.2), sg > 0 ? Math.PI : 0);
    exitSign(6.4, 10.3, sg * (ZS - 0.2), sg > 0 ? Math.PI : 0);
    sign('first', 6.4, 10.9, sg * (ZS - 0.15), 1.5, 0.38, sg > 0 ? Math.PI : 0);
  }
  // rear chamfers + rear arc wall with doors to the foyer promenade (at the aisles)
  const doorZ = [-19.65, -11.79, -3.93, 3.93, 11.79, 19.65];
  for (const sg of [1, -1]) W('plaster', xA, sg * ZA, XC, sg * ZS, 0, 9.2, 0.25);
  {
    const tA = Math.asin(ZA / RW), br = [-tA, tA];
    for (const z of doorZ) { br.push(Math.asin((z - 0.95) / RW), Math.asin((z + 0.95) / RW)); }
    for (let t = -tA; t < tA; t += 0.035) br.push(t);
    const B = [...new Set(br.map((t) => +t.toFixed(5)))].sort((a, b) => a - b);
    for (let i = 0; i < B.length - 1; i++) {
      const [x0, z0] = pt(RW, B[i]), [x1, z1] = pt(RW, B[i + 1]), zm = (z0 + z1) / 2;
      const door = doorZ.some((z) => Math.abs(zm - z) < 0.95);
      W('plaster', x0, z0, x1, z1, 0, 9.2, 0.25, door ? [{ a: -1, b: 99, y0: 0, y1: YF + 2.5 }] : []);
      if (!door) { const xm = (x0 + x1) / 2, n = [CX - xm, -zm], l = Math.hypot(n[0], n[1]); deco('walnut', xm + n[0] / l * 0.16, YF + 1.2, zm + n[1] / l * 0.16, Math.hypot(x1 - x0, z1 - z0) + 0.02, 2.4, 0.06, { ry: Math.atan2(-(z1 - z0), x1 - x0) }); }
    }
    for (const z of doorZ) {
      const t = Math.asin(z / RW), [x, zz] = pt(RW, t), ry = Math.atan2(CX - x, -zz); // facing the stage
      const ux = Math.cos(t), uz = Math.sin(t); void ux; void uz;
      exitSign(x + Math.sin(ry) * 0.2, YF + 2.85, zz + Math.cos(ry) * 0.2, ry);
      sign('mainFloor', x - Math.sin(ry) * 0.16, YF + 2.95, zz - Math.cos(ry) * 0.16, 1.6, 0.4, ry + Math.PI);
      // bronze frame + open walnut leaves swung into the foyer
      const fr = place(x, YF + 2.55, zz, ry); K.add('bronze', new THREE.BoxGeometry(2.1, 0.12, 0.34), fr);
      for (const s of [-1, 1]) {
        const tx = Math.cos(ry), tz = -Math.sin(ry), nx = Math.sin(ry), nz = Math.cos(ry); // wall tangent, stage-facing normal
        const cx = x + tx * 0.9 * s - nx * 0.62, cz = zz + tz * 0.9 * s - nz * 0.62;
        deco('walnut', cx, YF + 1.2, cz, 0.06, 2.4, 0.95, { ry: ry + s * 0.15 });
      }
    }
  }
  // upper walls around the balcony
  for (const sg of [1, -1]) {
    W('house', XU, sg * ZA, -12, sg * ZS, 9.2, HTOP, 0.25);
    const xb = CX - Math.sqrt(RB * RB - ZA * ZA);
    W('house', xb, sg * ZA, XU, sg * ZA, 9.2, HTOP, 0.25);
  }
  {
    const tB = Math.asin(ZA / RB), N = 28;
    for (let i = 0; i < N; i++) {
      const [x0, z0] = pt(RB, -tB + (2 * tB * i) / N), [x1, z1] = pt(RB, -tB + (2 * tB * (i + 1)) / N);
      W('house', x0, z0, x1, z1, 9.2, HTOP, 0.3);
    }
    // follow-spot booth window + two spots
    const [bx, bz] = pt(RB - 0.2, 0);
    deco('glass', bx, 21.3, bz, 0.05, 1.1, 6.5); deco('black', bx - 0.02, 21.3, bz, 0.04, 1.3, 6.9);
    for (const s of [-1.6, 1.6]) K.cyl('lamp', bx + 0.1, 21.25, s, 0.22, 0.22, 0.05, { rz: Math.PI / 2, solid: false, seg: 16 });
    for (const z of [-12, 12]) { const [x, zz] = pt(RB - 0.2, Math.asin(z / RB)); exitSign(x, YREAR + 2.4, zz, Math.atan2(CX - x, -zz)); deco('walnut', x, YREAR + 1.1, zz, 0.08, 2.2, 1.6, { ry: Math.atan2(CX - x, -zz) + Math.PI / 2 }); }
  }

  // ================================================================================= BALCONY
  const inU = (x, z) => insideUpper(x, z, 0);
  const inUv = (x, z) => insideUpper(x, z, -0.15);
  {
    // front parapet with deco band, garland and front-of-house lighting
    const rp0 = 44.3, rp1 = 44.62, t0 = thLim(rp0, inUv), t1 = thLim(rp1, inUv), N = segN(rp1, t1, 0.8);
    strip('house', arc(rp0, t0, 6.7, N), arc(rp0, t0, 8.3, N), toStage, 1.5);
    strip('deco', arc(rp0 - 0.01, t0, 7.15, N), arc(rp0 - 0.01, t0, 7.65, N), toStage, 4);
    strip('garland', arc(rp0 - 0.03, t0, 7.85, N), arc(rp0 - 0.03, t0, 8.2, N), toStage, 1.2);
    strip('walnut', arc(rp0, t0, 8.3, N), arc(rp1, t1, 8.3, N), UP, 1);
    strip('house', arc(rp1, t1, 7.4, N), arc(rp1, t1, 8.3, N), awayStage, 1.5);
    const e0 = thLim(rp0, inU), e1 = thLim(rp1, inU);
    K.solidPoly([...arc(rp0, e0, 0, 20).map((p) => [p[0], p[2]]), ...arc(rp1 + 0.05, e1, 0, 20).reverse().map((p) => [p[0], p[2]])], 6.7, 8.35);
    for (let t = -e0 + 0.05; t < e0; t += 0.07) { const [x, z] = pt(rp0 - 0.35, t); K.cyl('black', x, 6.35, z, 0.13, 0.16, 0.42, { solid: false, seg: 8 }); }
    // soffit under the balcony (with downlights)
    const s0 = thLim(rp0, inMv), s1 = thLim(RW + 0.2, inMv), SN = segN(RW, Math.max(s0, s1));
    strip('ceil', arc(rp0, s0, 6.7, SN), arc(RW + 0.2, s1, 8.0, SN), DOWN, 2);
    for (let r = 47; r < RW - 1; r += 4.2) { const tt = thLim(r, inM); for (let t = -tt + 0.04; t < tt; t += 4.0 / r) { const [x, z] = pt(r, t); K.cyl('down', x, 6.7 + (r - rp0) / (RW - rp0) * 1.3 - 0.02, z, 0.16, 0.16, 0.04, { solid: false, seg: 10 }); } }
    // First Balcony tiers + seats
    const tiers = [];
    for (let j = 0; j < B1.n; j++) tiers.push({ r: B1.r0 + j * B1.dr, y: B1.y0 + j * B1.dy, fill: 0.86, seat: true, dr: B1.dr });
    tiers.push({ r: (B1.r0 + (B1.n - 0.5) * B1.dr + B2.r0 - B2.dr / 2) / 2, y: YX, seat: false, dr: B2.r0 - B2.dr / 2 - (B1.r0 + (B1.n - 0.5) * B1.dr) });
    for (let j = 0; j < B2.n; j++) tiers.push({ r: B2.r0 + j * B2.dr, y: B2.y0 + j * B2.dy, fill: 0.74, seat: true, dr: B2.dr });
    tiers.push({ r: (B2.r0 + (B2.n - 0.5) * B2.dr + RB - 0.12) / 2, y: YREAR, seat: false, dr: RB - 0.12 - (B2.r0 + (B2.n - 0.5) * B2.dr) });
    let yPrev = 6.7;
    tiers.forEach((T, k) => {
      const ra = T.r - T.dr / 2, rb = T.r + T.dr / 2;
      const t0 = thLim(ra, inU), t1 = thLim(rb, inU); if (t0 < 0 || t1 < 0) return;
      const v0 = thLim(ra, inUv), v1 = thLim(rb, inUv), N = segN(rb, Math.max(v0, v1));
      strip(T.seat ? 'floorDark' : 'carpet', arc(ra, v0, T.y, N), arc(rb, v1, T.y, N), UP, T.seat ? 2 : 1.2);
      strip('floorDark', arc(ra, v0, yPrev, N), arc(ra, v0, T.y, N), toStage, 1);
      const t1o = thLim(rb + 0.06, inU), A = arc(ra, t0, 0, N), B = arc(rb + 0.06, t1o < 0 ? t1 : t1o, 0, N);
      K.solidPoly([...A.map((p) => [p[0], p[2]]), ...B.reverse().map((p) => [p[0], p[2]])], T.y - 0.45, T.y);
      if (T.seat) {
        aisleRunners(ra, rb, T.y, rb * Math.sin(Math.min(t0, t1)) - 0.02, k > 0 ? (T.y - yPrev) / 2 : 0);
        seatRow(T.r, T.y, (x, z) => insideUpper(x, z, 1.2) && Math.hypot(CX - x, z) > 44.9, T.fill);
      }
      yPrev = T.y;
    });
    // low wall in front of the cross-aisle (gaps at the aisles)
    {
      const rr = B1.r0 + (B1.n - 0.5) * B1.dr + 0.08;
      for (const [za0, zb0] of SEC) {
        const th = thLim(rr, (x, z) => insideUpper(x, z, 1.15)); const zmax = rr * Math.sin(th); const za = Math.max(za0, -zmax), zb = Math.min(zb0, zmax); if (zb - za < 0.5) continue;
        const ta = Math.asin(za / rr), tb = Math.asin(zb / rr);
        const A = arcAB(rr, ta, tb, YX, 6), B = arcAB(rr, ta, tb, YX + 0.85, 6);
        strip('house', A, B, toStage, 1.5); strip('walnut', B, arcAB(rr + 0.15, ta, tb, YX + 0.85, 6), UP, 1);
        K.solidPoly([...arcAB(rr - 0.05, ta, tb, 0, 6).map((p) => [p[0], p[2]]), ...arcAB(rr + 0.18, ta, tb, 0, 6).reverse().map((p) => [p[0], p[2]])], YX - 0.4, YX + 0.9);
      }
      sign('second', ...(() => { const [x, z] = pt(rr - 0.02, Math.asin(-16 / rr)); return [x, YX + 0.45, z]; })(), 1.3, 0.32, Math.atan2(CX - pt(rr, Math.asin(-16 / rr))[0], 16));
    }
    // balcony entry landings (from the side stair halls) across the wall thickness
    for (const sg of [1, -1]) K.walkable([[5.4, sg * 25.75], [7.4, sg * 25.75], [7.4, sg * 26.2], [5.4, sg * 26.2]], 7.6, 0.4);
  }

  // ================================================================================= WALL DETAIL (balconies, house rear)
  {
    const upperY = (r) => (r < B1.r0 + (B1.n - 0.5) * B1.dr ? B1.y0 + Math.max(0, Math.round((r - B1.r0) / B1.dr)) * B1.dy
      : r < B2.r0 - B2.dr / 2 ? YX : r < B2.r0 + (B2.n - 0.5) * B2.dr ? B2.y0 + Math.max(0, Math.round((r - B2.r0) / B2.dr)) * B2.dy : YREAR);
    // walnut dado stepping with the tiers, gilt reeds and sconces along a wall from a to b, facing (nx, nz)
    const dress = (ax, az, bx, bz, nx, nz) => {
      const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, ang = Math.atan2(-uz, ux), yaw = Math.atan2(nx, nz);
      const n = Math.max(1, Math.round(L / 1.15)), w = L / n;
      for (let i = 0; i < n; i++) {
        const x = ax + ux * w * (i + 0.5) + nx * 0.17, z = az + uz * w * (i + 0.5) + nz * 0.17, y = upperY(Math.hypot(CX - x, z));
        deco('walnut', x, y + 0.6, z, w + 0.01, 1.2, 0.05, { ry: ang, tile: 1.2 });
        deco('gold', x + nx * 0.02, y + 1.22, z + nz * 0.02, w + 0.01, 0.05, 0.07, { ry: ang });
        if (i % 3 === 1) sconce(x, y + 2.25, z, yaw);
        else if (i % 3 === 0) for (const d of [-0.16, 0, 0.16]) deco('gold', x + ux * d, y + 2.75, z + uz * d, 0.03, 2.6 - Math.abs(d) * 4, 0.04, { ry: ang });
      }
    };
    const xb = CX - Math.sqrt(RB * RB - ZA * ZA);
    for (const sg of [1, -1]) {
      dress(xb, sg * ZA, XU, sg * ZA, 0, -sg);
      const L = Math.hypot(-12 - XU, ZS - ZA), ux = (-12 - XU) / L, uz = sg * (ZS - ZA) / L;
      dress(XU, sg * ZA, -12, sg * ZS, sg * uz, -sg * ux);
    }
    const tB = Math.asin((ZA - 0.3) / RB), N = 18;
    for (let i = 0; i < N; i++) {
      const [x0, z0] = pt(RB - 0.02, -tB + (2 * tB * i) / N), [x1, z1] = pt(RB - 0.02, -tB + (2 * tB * (i + 1)) / N);
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, l = Math.hypot(CX - mx, mz);
      dress(x0, z0, x1, z1, (CX - mx) / l, -mz / l);
    }
    for (const z of [0, -7.86, 7.86, -15.72, 15.72]) { const [x, zz] = pt(RW - 0.16, Math.asin(z / (RW - 0.16))); sconce(x, YF + 2.75, zz, Math.atan2(CX - x, -zz)); }
    // upper stair landings beside the First Balcony doors
    for (const sg of [1, -1]) {
      const face = sg * 26.16, yaw = sg > 0 ? 0 : Math.PI;
      for (const [x0, x1] of [[4.8, 5.3], [7.5, 14.0]]) { const cx = (x0 + x1) / 2; deco('walnut', cx, 8.15, face, x1 - x0, 1.1, 0.04, { tile: 1.2 }); deco('gold', cx, 8.73, face + sg * 0.02, x1 - x0, 0.05, 0.06); }
      framed('posterD', 9.2, 9.7, face, yaw, 0.9, 1.2); framed('posterC', 12.2, 9.7, face, yaw, 0.9, 1.2);
      for (const x of [7.9, 10.7, 13.6]) sconce(x, 9.8, face, yaw);
      framed('relief', 4.82, 9.9, sg * 27.3, Math.PI / 2, 1.2, 1.8);
    }
  }

  // ================================================================================= CEILING
  {
    const inC = (x, z) => insideUpper(x, z, -0.4) || insideMain(x, z, -0.4);
    // sawtooth bands: each slopes up toward the back (so even the top of the Second Balcony sees its underside), then
    // drops at a lit cove riser that faces the audience
    for (let k = 0; k < YC.length; k++) {
      const r0 = RC[k], r1 = RC[k + 1], y0 = YC[k], y1 = y0 + (r1 - r0) * 0.25;
      const t0 = thLim(r0, inC), t1 = thLim(r1, inC); if (t0 < 0 && t1 < 0) continue;
      const a0 = Math.max(t0, 0), a1 = Math.max(t1, 0), N = segN(r1, Math.max(a0, a1), 1.5);
      strip('ceil', arc(r0, a0, y0, N), arc(r1, a1, y1, N), DOWN, 3);
      if (k < YC.length - 1) {
        const yn = YC[k + 1];
        strip('house', arc(r1, a1, yn, N), arc(r1, a1, yn + 0.12, N), awayStage, 2);
        strip('cove', arc(r1 - 0.01, a1, yn + 0.12, N), arc(r1 - 0.01, a1, y1, N), awayStage, 1);
        strip('cove', arc(r1 + 0.01, a1, yn, N), arc(r1 + 0.01, a1, y1, N), toStage, 1);
      }
      K.solidPoly([...arc(r0, a0, 0, N).map((p) => [p[0], p[2]]), ...arc(r1, a1, 0, N).reverse().map((p) => [p[0], p[2]])], y0, y0 + 3);
      const rm = (r0 + r1) / 2, tm = thLim(rm, (x, z) => insideUpper(x, z, 1) || insideMain(x, z, 1)), ym = y0 + (rm - r0) * 0.25 - 0.03;
      if (tm > 0) for (let t = -tm; t <= tm + 1e-6; t += 3.2 / rm) { const [x, z] = pt(rm, t); K.cyl('down', x, ym, z, 0.18, 0.18, 0.06, { solid: false, seg: 10 }); }
    }
  }

  // ================================================================================= STAGE
  {
    const tS = Math.acos((CX - XP) / RP0);
    const apron = []; for (let i = 0; i <= 12; i++) apron.push(pt(RP0, -tS + (2 * tS * i) / 12));
    K.floor('stage', [...apron, [XP, ZST], [41.2, ZST], [41.2, -ZST], [XP, -ZST]].reverse(), PY0, { tile: 3 });
    K.solidPoly([[XP, -ZST], [41.2, -ZST], [41.2, ZST], [XP, ZST]], 0, PY0);
    // stage enclosure (black) - back wall, sides, fly-loft ceiling
    deco('black', 41.3, 9, 0, 0.2, 18, 2 * ZST); for (const sg of [1, -1]) deco('black', 34.5, 9, sg * ZST, 13.6, 18, 0.2);
    deco('black', 34.5, 17.8, 0, 13.6, 0.2, 2 * ZST);
    // main curtain (maroon velvet, open) + valance with gold fringe
    for (const sg of [1, -1]) { deco('velvet', XP + 0.9, (PY0 + PY1) / 2, sg * (PW - 1.1), 0.5, PY1 - PY0, 2.2, { tile: 1.5 }); deco('gold', XP + 0.62, 6.3, sg * (PW - 1.6), 0.08, 0.16, 1.2); }
    deco('velvet', XP + 0.7, PY1 - 0.85, 0, 0.3, 1.7, 2 * PW, { tile: 1.5 }); deco('gold', XP + 0.54, PY1 - 1.75, 0, 0.05, 0.18, 2 * PW);
    // masking legs, borders, light battens
    for (const [x, zl] of [[31.2, 12.6], [34.6, 13.4], [38.0, 14.2]]) {
      for (const sg of [1, -1]) deco('black', x, (PY0 + 12.4) / 2, sg * (zl + 1.4), 0.12, 12.4 - PY0, 2.8);
      deco('black', x, 12.3, 0, 0.12, 1.6, 2 * zl + 3);
      deco('black', x - 0.6, 11.3, 0, 0.08, 0.08, 2 * zl);
      for (let z = -zl + 0.6; z < zl; z += 1.15) { deco('black', x - 0.6, 10.95, z, 0.32, 0.5, 0.3); deco(Math.abs(z) % 3 < 1.2 ? 'amber' : 'lamp', x - 0.78, 10.8, z, 0.02, 0.22, 0.22); }
    }
    // cyclorama with snowflake projections, blue ground row
    K.add('cyc', new THREE.PlaneGeometry(30, 12), place(40.6, PY0 + 6, 0, -Math.PI / 2));
    deco('black', 39.9, PY0 + 0.25, 0, 0.4, 0.5, 30);
    deco('amber', 39.68, PY0 + 0.42, 0, 0.02, 0.06, 29);
    // choir risers (curved, around a centre in the house)
    const CRx = 10, rr = [23.5, 24.4, 25.3, 26.2], hy = [0, 0.4, 0.8, 1.2], th = 0.42;
    const rp = (r, t) => [CRx + r * Math.cos(t), r * Math.sin(t)];
    const rArc = (r, y, N = 24) => { const P = []; for (let i = 0; i <= N; i++) { const [x, z] = rp(r, -th + (2 * th * i) / N); P.push([x, y, z]); } return P; };
    for (let k = 1; k < 4; k++) {
      const ra = rr[k] - 0.45, rb = rr[k] + 0.45 + (k === 3 ? 0.4 : 0), y = PY0 + hy[k];
      strip('riser', rArc(ra, y), rArc(rb, y), UP, 1); strip('riser', rArc(ra, PY0 + hy[k - 1]), rArc(ra, y), (p) => [CRx - p[0], 0, -p[2]], 1);
    }
    strip('riser', rArc(rr[3] + 0.85, PY0), rArc(rr[3] + 0.85, PY0 + 1.2), (p) => [p[0] - CRx, 0, p[2]], 1);
    // choristers: Purduettes (red) in front, Varsity Glee Club (tuxedos) behind, All-Campus Chorale mixed
    const red = new THREE.Color('#9e1b2a'), grn = new THREE.Color('#1d5a36'), blk = new THREE.Color('#111111');
    for (let k = 0; k < 4; k++) {
      const r = rr[k], n = Math.floor((2 * th * r) / 0.6);
      for (let i = 0; i < n; i++) {
        const t = -th + (2 * th * (i + 0.5)) / n, [x, z] = rp(r, t);
        const dress = k === 0 || (k === 1 && i % 2 === 0);
        const c = dress ? (k === 1 ? grn : red) : blk;
        people.push({ x, y: PY0 + hy[k], z, yaw: Math.atan2(CRx - x, -z), col: [c.r, c.g, c.b], seed: R(), kind: dress ? 2 : 1, s: dress ? 0.93 + R() * 0.06 : 0.98 + R() * 0.07 });
      }
    }
    // Christmas trees (lit) + stars, poinsettias on the apron lip, wreaths
    for (const sg of [1, -1]) {
      const tx = 31.0, tz = sg * 10.2;
      K.cyl('wood', tx, PY0 + 0.3, tz, 0.15, 0.18, 0.6, { solid: false, seg: 8 });
      for (const [y, r, h] of [[0.6, 1.7, 2.6], [2.3, 1.35, 2.3], [3.8, 0.95, 2.0], [5.1, 0.55, 1.6]]) K.add('tree', new THREE.ConeGeometry(r, h, 14, 1, true), place(tx, PY0 + y + h / 2, tz));
      K.add('lamp', new THREE.OctahedronGeometry(0.32), place(tx, PY0 + 6.85, tz));
      for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.4; deco(i % 2 ? 'red' : 'gold', tx + Math.cos(a) * 1.1, PY0 + 0.15, tz + Math.sin(a) * 1.1, 0.4, 0.3, 0.4, { ry: a }); }
    }
    const poinsettia = (x, y, z) => { K.cyl('gold', x, y + 0.15, z, 0.16, 0.12, 0.3, { solid: false, seg: 8 }); K.add('red', new THREE.IcosahedronGeometry(0.28, 0), place(x, y + 0.45, z)); K.add('leaf', new THREE.IcosahedronGeometry(0.2, 0), place(x, y + 0.35, z)); };
    for (let i = 1; i < 12; i++) { const [x, z] = pt(RP0 + 0.3, -tS + (2 * tS * i) / 12); poinsettia(Math.min(x, XP - 0.2) + 0.3, PY0, z); }
    for (let z = -11; z <= 11.01; z += 2.2) if (Math.abs(z) > 7.4) poinsettia(XP + 0.4, PY0, z);
    // grand piano (stage left) + pianist, soloists at microphones
    {
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(1.55, 0); sh.lineTo(1.55, 0.9); sh.bezierCurveTo(1.5, 1.9, 0.6, 1.6, 0.55, 2.7); sh.lineTo(0, 2.7); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.32, bevelEnabled: false, curveSegments: 10 }); g.rotateX(Math.PI / 2);
      const px = 30.1, pz = -7.6, pr = Math.PI * 0.62;
      K.add('piano', g, place(px, PY0 + 1.0, pz, pr));
      const lid = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false, curveSegments: 10 }); lid.rotateX(Math.PI / 2);
      K.add('piano', lid, place(px, PY0 + 1.02, pz, pr, 0, -0.55));
      const c = Math.cos(pr), s = Math.sin(pr), P2 = (lx, lz) => [px + lx * c + lz * s, pz - lx * s + lz * c];
      for (const [lx, lz] of [[0.2, 0.3], [1.35, 0.3], [0.4, 2.3]]) { const [x, z] = P2(lx, lz); K.cyl('piano', x, PY0 + 0.35, z, 0.06, 0.05, 0.7, { solid: false, seg: 8 }); }
      const [kx, kz] = P2(0.78, -0.12); deco('white', kx, PY0 + 0.72, kz, 1.4, 0.04, 0.16, { ry: pr });
      const [bx, bz] = P2(0.78, -0.75); deco('piano', bx, PY0 + 0.25, bz, 0.8, 0.5, 0.36, { ry: pr });
      K.person(bx, PY0 + 0.5, bz, pr, { pose: 'sit', top: '#111111' });
    }
    for (const [z, top] of [[-1.6, '#7a1a2a'], [0, '#111111'], [1.6, '#1d3a6a']]) {
      K.person(29.7, PY0, z, -Math.PI / 2, { pose: 'stand', top });
      K.cyl('chrome', 29.05, PY0 + 0.75, z, 0.012, 0.012, 1.5, { solid: false, seg: 6 }); K.cyl('black', 29.05, PY0 + 1.52, z, 0.025, 0.02, 0.12, { solid: false, seg: 8 });
      K.cyl('black', 29.05, PY0 + 0.01, z, 0.14, 0.14, 0.02, { solid: false, seg: 10 });
    }
  }

  // ================================================================================= PIT ORCHESTRA + CONDUCTOR
  const bowList = [];
  {
    const cx = 22.55, cz = 0; // conductor's podium (house side of the pit)
    deco('black', cx, YPIT + 0.12, cz, 0.8, 0.24, 0.8);
    const rows = [[18.85, 1.2], [20.35, 1.3]];
    let idx = 0;
    for (const [r, sp] of rows) {
      const tmax = Math.asin(12.6 / r);
      for (let t = -tmax; t <= tmax + 1e-6; t += sp / r) {
        const [x, z] = pt(r, t); if (Math.abs(z) < 1.4 || x > XP - 0.6 || (r < 19 && Math.hypot(CX - x, z) < RP0 + 0.6)) continue;
        const yaw = yawTo(x, z, cx, cz), sy = YPIT;
        deco('black', x, sy + 0.44, z, 0.44, 0.05, 0.42, { ry: yaw }); deco('black', x - Math.sin(yaw) * 0.2, sy + 0.7, z - Math.cos(yaw) * 0.2, 0.42, 0.5, 0.04, { ry: yaw });
        K.person(x, sy + 0.46, z, yaw, { pose: 'sit', top: '#111111', phone: 0, pack: 0 });
        // music stand + stand light
        const fx = x + Math.sin(yaw) * 0.7, fz = z + Math.cos(yaw) * 0.7;
        K.cyl('black', fx, sy + 0.55, fz, 0.012, 0.012, 1.1, { solid: false, seg: 5 });
        deco('black', fx, sy + 1.12, fz, 0.5, 0.36, 0.02, { ry: yaw, rx: -0.5 }); deco('lamp', fx - Math.sin(yaw) * 0.06, sy + 1.33, fz - Math.cos(yaw) * 0.06, 0.3, 0.03, 0.05, { ry: yaw });
        const az = Math.abs(z);
        if (az > 10.4 && r > 20) { // basses / timpani at the ends
          if (z > 0) { K.cyl('copper', x + 0.1, sy + 0.45, z, 0.36, 0.3, 0.6, { solid: false, seg: 16 }); }
          else deco('wood', x + Math.sin(yaw) * 0.25, sy + 0.95, z + Math.cos(yaw) * 0.25, 0.42, 1.2, 0.2, { ry: yaw });
        } else if (az < 7.5) { // violins / violas: instrument at the shoulder + animated bow
          const L = (lx, ly, lz) => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), sy + ly, z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
          const [vx, vy, vz] = L(0.12, 1.32, 0.16); deco('wood', vx, vy, vz, 0.14, 0.05, 0.36, { ry: yaw + 0.5 });
          bowList.push({ p: L(-0.05, 1.36, 0.28), yaw, ph: idx * 0.37 });
        } else if (r < 20) { const [ex, ez] = [x + Math.sin(yaw) * 0.35, z + Math.cos(yaw) * 0.35]; deco('wood', ex, sy + 0.55, ez, 0.42, 0.75, 0.22, { ry: yaw }); } // cellos
        idx++;
      }
    }
    // keyboard + harp
    deco('black', 22.6, YPIT + 0.8, 12.0, 0.4, 0.06, 1.3, { ry: 0.5 }); deco('gold', 22.0, YPIT + 0.9, -12.1, 0.12, 1.8, 0.9, { ry: 0.4 });
    // conductor (custom animated rig)
    const suit = new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.7 }), skin = new THREE.MeshStandardMaterial({ color: 0xc89a7a, roughness: 0.7 });
    const rig = new THREE.Group(); rig.position.set(cx, YPIT + 0.24, cz); rig.rotation.y = yawTo(cx, cz, 30, 0);
    const mk = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
    rig.add(mk(new THREE.BoxGeometry(0.34, 0.86, 0.2), suit, 0, 0.43, 0), mk(new THREE.BoxGeometry(0.44, 0.62, 0.25), suit, 0, 1.17, 0));
    const head = mk(new THREE.BoxGeometry(0.2, 0.25, 0.22), skin, 0, 1.62, 0); rig.add(head);
    const arms = [];
    for (const s of [1, -1]) {
      const sh = new THREE.Group(); sh.position.set(0.27 * s, 1.42, 0); rig.add(sh);
      sh.add(mk(new THREE.BoxGeometry(0.1, 0.56, 0.11), suit, 0, -0.26, 0));
      if (s < 0) sh.add(mk(new THREE.BoxGeometry(0.012, 0.012, 0.42), skin, 0, -0.55, 0.18)); // baton
      arms.push(sh);
    }
    K.extra.push(rig);
    // violin bows (instanced, animated)
    const bowMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.012, 0.68), new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.5 }), bowList.length);
    bowMesh.frustumCulled = false; K.extra.push(bowMesh);
    K._elliott = { arms, head, bowMesh };
  }

  // ================================================================================= SIDE LOBBIES + STAIR HALLS
  const LX0 = -3.8, LX1 = 14.0, LH = 4.4;       // side lobby behind the three glazed door pairs on each long side
  const WX0 = -20.6, WX1 = -15.8;               // wide lobby stair well beside the drum
  for (const sg of [1, -1]) {
    const zi = sg * (ZO - 0.15), ry = sg > 0 ? Math.PI : 0, face = sg * 26.14;
    // outer long wall: glazed entrance screen, tall windows over the doors onto the stair hall landing
    const ops = [{ a: LX0 - XC, b: LX1 - XC, y0: 0, y1: LH }];
    for (const xd of [6, 11.2]) ops.push({ a: xd - 1.2 - XC, b: xd + 1.2 - XC, y0: 4.4, y1: 12.4 });
    W('plaster', XC, sg * ZO, 29.6, sg * ZO, 0, 13.5, 0.3, ops);
    W('plaster', -21.6, sg * ZO, XC, sg * ZO, 0, 9.2, 0.3, sg > 0 ? [{ a: WX0 + 21.6, b: WX1 + 21.6, y0: 0, y1: LH }] : []);
    for (const xd of [6, 11.2]) { deco('lime', xd, 4.5, zi, 2.6, 0.2, 0.35); deco('bronze', xd, 8.4, zi + sg * 0.1, 0.08, 8, 0.05); deco('bronze', xd, 8.4, zi + sg * 0.1, 2.4, 0.06, 0.05); }
    glassScreen(LX0, LX1, sg, VEST);
    K.floor('terrazzo', [[LX0, sg * 26.1], [LX1, sg * 26.1], [LX1, sg * 28.5], [LX0, sg * 28.5]], 0.004, { tile: 3 });
    K.ceiling('coffer', [[LX0, sg * 26.0], [LX1, sg * 26.0], [LX1, sg * 28.5], [LX0, sg * 28.5]], LH, { tile: 2.4 });
    for (const [x, n] of [[LX0, 1], [LX1, -1]]) {
      W('marble', x - n * 0.1, sg * 26.1, x - n * 0.1, sg * 28.5, 0, LH, 0.2);
      frieze(x, sg * 26.1, x, sg * 28.45, LH - 0.28, 0.42, n, 0);
      framed('posterB', x + n * 0.01, 2.2, sg * 27.3, n * Math.PI / 2, 0.9, 1.2);
      for (const dz of [-0.85, 0.85]) sconce(x, 2.3, sg * 27.3 + dz, n * Math.PI / 2);
    }
    for (const xd of VEST) {
      const top = mainY(xd, sg * 25.4), n = Math.max(1, Math.round(top / 0.19)), run = Math.min(0.28, 1.95 / n);
      K.stairs('marble', xd, sg * 27.75, 0, -sg, 2.36, n, top / n, run, 0, { solidBelow: true, tile: 1.5 });
      for (let i = 0; i < n; i++) deco('carpet', xd, (i + 1) * top / n + 0.008, sg * (27.75 - run * (i + 0.5)), 1.5, 0.012, run + 0.005, { tile: 1.2 });
      for (const k of [-1, 1]) { const x = xd + k * 1.12; const a = Math.atan2(top, run * n); K.box('bronze', x, top / 2 + 0.9, sg * (27.75 - run * n / 2), Math.hypot(run * n, top) + 0.2, 0.05, 0.05, { ry: Math.PI / 2, rz: sg * a, solid: false }); }
      // gilt stepped surround of the opening into the house, fluted pilasters either side
      const oy = top + 2.5;
      for (const k of [-1, 1]) {
        deco('gold', xd + k * 1.17, top + 1.25, face, 0.07, 2.5, 0.06);
        deco('flute', xd + k * 1.35, LH / 2, face + sg * 0.02, 0.24, LH, 0.08, { tile: 0.24 });
        deco('gold', xd + k * 1.35, LH - 0.14, face + sg * 0.04, 0.34, 0.2, 0.12); deco('bronze', xd + k * 1.35, 0.12, face + sg * 0.04, 0.34, 0.24, 0.12);
      }
      deco('bronze', xd, Math.min(oy + 0.07, LH - 0.08), face, 2.45, 0.14, 0.09);
      exitSign(xd, 2.82, zi - sg * 0.04, ry, 'bronze');
    }
    // wall bays between the stairs: limestone and marble, frieze, posters, sconces, benches, programme stands
    const BAYS = [[LX0, -0.52], [2.12, 4.68], [7.32, 9.88], [12.52, LX1]];
    BAYS.forEach(([x0, x1], k) => {
      const cx = (x0 + x1) / 2, bw = x1 - x0;
      deco('lime', cx, LH / 2, face - sg * 0.005, bw, LH, 0.02, { tile: 2.4 });
      deco('marble', cx, 0.62, face + sg * 0.012, bw, 1.24, 0.03, { tile: 2 }); deco('bronze', cx, 1.27, face + sg * 0.02, bw, 0.06, 0.05);
      frieze(x0, face, x1, face, LH - 0.28, 0.42, 0, -sg);
      if (bw > 1.3) {
        framed(['posterC', 'posterB', 'posterD', 'posterC'][(k + (sg > 0 ? 0 : 1)) % 4], cx, 2.4, face, ry, 0.9, 1.2);
        if (bw > 2.2) for (const d of [-0.95, 0.95]) sconce(cx + d, 2.4, face, ry);
        if (k === 1 || k === 2) { box('velvet', cx, 0.24, sg * 26.42, 1.5, 0.46, 0.45, { tile: 1 }); deco('walnut', cx, 0.49, sg * 26.42, 1.54, 0.05, 0.48); }
      }
    });
    for (const x of [-2.2, 3.4, 8.6, 13.0]) lantern(x, sg * 27.55, LH, 0.72);
    // theatregoers in the lobby
    for (const [x, z, yaw, o] of [
      [-2.6, 26.9, 0.9], [-1.7, 27.2, -2.0], [2.75, 27.0, 1.45, { phone: 0.2 }], [4.0, 27.05, -1.5], [7.75, 27.1, 1.6],
      [9.3, 26.95, -1.6], [13.0, 26.8, -0.8], [13.3, 27.8, -2.6], [-3.1, 28.0, 1.8, { h: 0.66 }]]) K.person(x, 0, sg * z, sg > 0 ? yaw : Math.PI - yaw, o || {});
    for (const x of [3.4, 8.6]) K.person(x + (sg > 0 ? -0.35 : 0.35), 0.49, sg * 26.45, sg > 0 ? 0 : Math.PI, { pose: 'sit' });
    for (let k = 0; k < 2; k++) K.walker([[LX0 + 0.8, sg * 28.02], [LX1 - 0.8, sg * 28.02]], { y: 0, pingpong: true, offset: k * 13 + (sg > 0 ? 3 : 9), speed: 0.85 });
    // stair hall at the front (x 20..29.5) + flights along the outer wall up to the balcony landing (y 7.6)
    const zf = sg * 27.3;
    K.floor('terrazzo', [[20, sg * splayZ(20)], [XP, sg * ZP2], [XP + 0.6, sg * ZST], [29.5, sg * ZST], [29.5, sg * 28.45], [20, sg * 28.45]], 0.004, { tile: 3 });
    W('plaster', 29.5, sg * ZST, 29.5, sg * ZO, 0, 13.5, 0.25);
    W('plaster', XP + 0.6, sg * ZST, 29.5, sg * ZST, 0, 13.5, 0.25);
    W('plaster', 20, sg * splayZ(20), 20, sg * 26.0, 0, 13.5, 0.25);
    W('plaster', XS, sg * ZS, 20, sg * 26.0, 0, 13.5, 0.25);
    W('plaster', 4.7, sg * 26.1, 4.7, sg * 28.45, 4.2, 13.5, 0.2);
    K.ceiling('ceil', [[4.7, sg * 26.0], [29.5, sg * 26.0], [29.5, sg * 28.45], [4.7, sg * 28.45]], 13.5, { tile: 3 });
    K.ceiling('ceil', [[20, sg * splayZ(20)], [XP, sg * ZP2], [XP + 0.6, sg * ZST], [29.5, sg * ZST], [29.5, sg * 26], [20, sg * 26]], 13.5, { tile: 3 });
    const f1 = K.stairs('marble', 27.4, zf, -1, 0, 2.3, 21, 3.8 / 21, 0.27, 0, { solidBelow: true, tile: 1.5 });
    box('marble', (f1.x + f1.x - 2.0) / 2, 1.9, zf, 2.0, 3.8, 2.3, { tile: 1.5 });
    const f2 = K.stairs('marble', f1.x - 2.0, zf, -1, 0, 2.3, 21, 3.8 / 21, 0.27, 3.8, { solidBelow: true, tile: 1.5 });
    K.walkable([[4.7, sg * 26.1], [f2.x + 0.05, sg * 26.1], [f2.x + 0.05, sg * 28.45], [4.7, sg * 28.45]], 7.6, 0.4);
    deco('marble', (4.7 + f2.x) / 2, 7.45, sg * 27.28, f2.x - 4.7, 0.3, 2.35);
    // stepped limestone balustrade along flight 1's open side (+ collision per step), bronze handrail
    for (let i = 0; i < 21; i++) {
      const x = 27.4 - (i + 0.5) * 0.27, top = (i + 1) * 3.8 / 21;
      if (x > 20) { deco('lime', x, (top + 0.95) / 2, sg * 26.08, 0.28, top + 0.95, 0.14); K.solid(x, sg * 26.08, 0.28, 0.16, { y0: 0, y1: top + 1.0 }); }
    }
    deco('lime', 20.86, 2.35, sg * 26.08, 1.72, 4.7, 0.14); K.solid(20.86, sg * 26.08, 1.72, 0.16, { y0: 0, y1: 4.8 });
    K.box('bronze', (27.4 + 20) / 2, (0.95 + 0.95 + 7.4 * 3.8 / 5.67) / 2 + 0.05, sg * 26.08, Math.hypot(7.4, 7.4 * 3.8 / 5.67), 0.06, 0.08, { rz: -Math.atan2(3.8, 5.67), solid: false });
    // red runners on both flights, walnut dado and lamps climbing the outer wall, posters, frieze, lanterns
    for (let i = 0; i < 21; i++) {
      const rise = 3.8 / 21;
      deco('carpet', 27.4 - (i + 0.5) * 0.27, (i + 1) * rise + 0.008, zf, 0.275, 0.012, 1.4, { tile: 1.2 });
      deco('carpet', f1.x - 2.0 - (i + 0.5) * 0.27, 3.8 + (i + 1) * rise + 0.008, zf, 0.275, 0.012, 1.4, { tile: 1.2 });
      for (const [x, y] of [[27.4 - (i + 0.5) * 0.27, (i + 1) * rise], [f1.x - 2.0 - (i + 0.5) * 0.27, 3.8 + (i + 1) * rise]]) deco('walnut', x, y + 0.45, sg * 28.42, 0.272, 0.9, 0.04, { tile: 1 });
    }
    for (const [x0, y0] of [[27.4, 0], [f1.x - 2.0, 3.8]]) K.box('bronze', x0 - 2.835, y0 + 1.9 + 0.98, sg * 28.36, Math.hypot(5.67, 3.8), 0.07, 0.08, { rz: -Math.atan2(3.8, 5.67), solid: false }); // wall handrail
    deco('carpet', f1.x - 1.0, 3.81, zf, 1.9, 0.012, 1.4, { tile: 1.2 });
    deco('walnut', f1.x - 1.0, 4.3, sg * 28.41, 2.0, 1.0, 0.05, { tile: 1 });
    for (const [x, y] of [[25.6, 3.3], [23.0, 5.1], [18.2, 6.8], [15.6, 8.6]]) sconce(x, y, sg * 28.42, ry);
    framed('posterB', 24.3, 4.2, sg * 28.42, ry, 0.9, 1.2); framed('posterC', 20.7, 5.8, sg * 28.42, ry, 0.9, 1.2); framed('posterD', 16.9, 7.6, sg * 28.42, ry, 0.9, 1.2);
    frieze(4.7, sg * 28.44, 29.4, sg * 28.44, 12.7, 0.7, 0, -sg);
    frieze(29.37, sg * ZST, 29.37, sg * 28.4, 12.7, 0.7, -1, 0);
    frieze(XS, sg * 26.02, 29.4, sg * 26.02, 12.7, 0.7, 0, sg);
    for (const x of [9.5, 17, 25]) lantern(x, sg * 27.3, 13.5, 2.6);
    { // wall the player faces from the house exit: dado, framed posters, sconces
      const L = Math.hypot(XS - 20, ZS - 26), nx = 0, nz = sg; void L; void nx; void nz;
      for (const [k, x] of [['posterC', 16.0], ['posterB', 18.4]]) framed(k, x, 2.2, sg * 26.14, sg > 0 ? 0 : Math.PI, 0.9, 1.2);
      for (const x of [14.8, 17.2, 19.6]) sconce(x, 2.3, sg * 26.14, sg > 0 ? 0 : Math.PI);
      deco('walnut', 17.2, 0.6, sg * 26.17, 5.4, 1.2, 0.05, { tile: 1.2 });
    }
    // signage + people in the stair hall
    sign('balcony', 28.3, 3.2, sg * 21.35, 1.6, 0.4, sg > 0 ? 0 : Math.PI);
    sign('stageDoor', 29.37, 2.9, sg * 24.0, 2.0, 0.33, -Math.PI / 2);
    deco('walnut', 29.4, 1.2, sg * 24.0, 0.06, 2.4, 1.1);
    exitSign(29.36, 2.7, sg * 27.3, -Math.PI / 2);
    for (let x = 8; x < 14; x += 2.4) deco('lamp', x, 13.45, sg * 27.3, 0.5, 0.04, 0.5);
    for (let x = 22; x < 29.5; x += 2.6) deco('lamp', x, 13.45, sg * 24.3, 0.6, 0.04, 0.6);
    K.person(24.2, 0, sg * 23.6, yawTo(24.2, sg * 23.6, 26, sg * 27.3), { pose: 'stand', top: '#5a1f24' });
    K.person(9.5, 7.6, sg * 27.0, sg > 0 ? -Math.PI / 2 : -Math.PI / 2, { pose: 'stand' });
    K.person(10.2, 7.6, sg * 27.6, Math.PI / 2, { pose: 'stand', phone: 1 });
    K.person(6.4, 7.4, sg * 25.0, sg > 0 ? Math.PI : 0, { pose: 'stand', top: '#5a1f24' });
    K.person(6.95, mainY(6.95, sg * 25.5), sg * 25.55, sg > 0 ? -0.6 : Math.PI + 0.6, { pose: 'stand', top: '#5a1f24' });
  }

  // ================================================================================= GRAND FOYER (curved drum)
  const P = orientOut(cleanPoly(toLocal(lm.p, lm.x, lm.z, lm.a ?? -0.6844)));
  const Pf = cleanPoly(clipHalf(P, 'x', -22.6, false));
  const Q = offsetPoly(Pf, -0.45);
  const onClip = (i) => Math.abs(Pf[i][0] + 22.6) < 0.05 && Math.abs(Pf[(i + 1) % Pf.length][0] + 22.6) < 0.05;
  // drum polyline from the +z clip vertex around to the -z clip vertex
  let iStart = -1; Pf.forEach((p, i) => { if (Math.abs(p[0] + 22.6) < 0.05 && p[1] > 0) iStart = i; });
  const n = Pf.length, dir = onClip(iStart) ? -1 : 1;
  const drumIdx = []; for (let k = 0, i = iStart; k <= n; k++, i = (i + dir + n) % n) { drumIdx.push(i); if (k > 0 && Math.abs(Pf[i][0] + 22.6) < 0.05) break; }
  const drum = drumIdx.map((i) => Q[i]);
  const zJp = drum[0][1], zJm = drum[drum.length - 1][1];
  const XJp = -21.3, XJm = -21.6;
  const tA = Math.asin(ZA / RW), rearArc = []; for (let i = 0; i <= 30; i++) rearArc.push(pt(RW, -tA + (2 * tA * i) / 30));
  const wellP = (sg) => (sg > 0 ? [[WX1, ZO], [WX1, 23.5], [WX0, 23.5], [WX0, ZO]] : [[WX0, -ZO], [WX0, -23.5], [WX1, -23.5], [WX1, -ZO]]);
  const F = [[XC, ZS], [XC, ZO], ...wellP(1), [XJp, ZO], [XJp, zJp], ...drum, [XJm, zJm], [XJm, -ZO], ...wellP(-1), [XC, -ZO], [XC, -ZS], ...rearArc];
  K.floor('terrazzo', F, YF, { tile: 4.5 });
  K.walkable(F, YF, YF);
  K.ceiling('coffer', F, 9.0, { tile: 3.6 });
  K.solidPoly(F, 9.0, 10.5);
  // central medallion in the floor
  K.add('deco', new THREE.RingGeometry(3.2, 3.5, 48).rotateX(-Math.PI / 2), place(-38, YF + 0.01, 0));
  K.add('deco', new THREE.RingGeometry(1.4, 1.6, 40).rotateX(-Math.PI / 2), place(-38, YF + 0.01, 0));
  // drum walls: limestone ashlar with the exterior's upper window band opened (campus visible), marble wainscot
  const winsByEdge = {};
  for (const e of edgesOf(Pf)) {
    if (e.len < 2.2 || onClip(e.i)) continue;
    let nb = Math.floor((e.len - 1.0) / 2.6); if (nb < 1) { if (e.len > 2.3) nb = 1; else continue; }
    const sp = (e.len - 1.0) / nb; winsByEdge[e.i] = [];
    for (let k = 0; k < nb; k++) { const s = 0.5 + (k + 0.5) * sp; winsByEdge[e.i].push([e.a[0] + e.d[0] * s, e.a[1] + e.d[1] * s]); }
  }
  const drumSeg = [];
  for (let k = 0; k < drumIdx.length - 1; k++) {
    const i0 = drumIdx[k], i1 = drumIdx[k + 1], ei = dir > 0 ? i0 : i1;
    const a = Q[i0], b = Q[i1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const ops = (winsByEdge[ei] || []).map(([x, z]) => { const s = (x - a[0]) * ux + (z - a[1]) * uz; return { a: s - 0.48, b: s + 0.48, y0: 5.35, y1: 6.65 }; });
    W('lime', a[0], a[1], b[0], b[1], 0, 9.2, 0.3, ops, { tile: 2.4 });
    // inward normal: toward the foyer centre
    let nx = -uz, nz = ux; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; if ((nx * (-36 - mx) + nz * (0 - mz)) < 0) { nx = -nx; nz = -nz; }
    deco('marble', mx + nx * 0.18, YF + 0.6, mz + nz * 0.18, L + 0.05, 1.2, 0.06, { ry: Math.atan2(-uz, ux), tile: 2 });
    deco('bronze', mx + nx * 0.2, YF + 1.22, mz + nz * 0.2, L + 0.05, 0.05, 0.08, { ry: Math.atan2(-uz, ux) });
    for (const o of ops) { const s = (o.a + o.b) / 2; deco('lime', a[0] + ux * s + nx * 0.2, 5.3, a[1] + uz * s + nz * 0.2, 1.15, 0.1, 0.18, { ry: Math.atan2(-uz, ux) }); }
    drumSeg.push({ a, b, L, ux, uz, nx, nz });
  }
  for (const [sg, XJ, zJ] of [[1, XJp, zJp], [-1, XJm, zJm]]) {
    W('lime', drum[sg > 0 ? 0 : drum.length - 1][0], zJ, XJ, zJ, 0, 9.2, 0.3);
    W('lime', XJ, zJ, XJ, sg * ZO, 0, 9.2, 0.3);
    W('plaster', XC, sg * ZS, XC, sg * ZO, 0, 9.2, 0.25);
  }
  // marble wainscot on the foyer side of the house rear wall + chamfers
  for (const sg of [1, -1]) {
    const L = Math.hypot(XC - xA, ZS - ZA), ux = (XC - xA) / L, uz = sg * (ZS - ZA) / L;
    const mx = (xA + XC) / 2, mz = sg * (ZA + ZS) / 2; let nx = -uz, nz = ux; if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; } deco('marble', mx + nx * 0.16, YF + 0.6, mz + nz * 0.16, L, 1.2, 0.06, { ry: Math.atan2(-uz, ux), tile: 2 });
  }
  // drum position helper: u in [0, 1] from the +z end around to the -z end
  const drumLen = drumSeg.reduce((s, d) => s + d.L, 0);
  const drumAt = (u) => { let s = u * drumLen; for (const d of drumSeg) { if (s <= d.L) return { x: d.a[0] + d.ux * s + d.nx * 0.16, z: d.a[1] + d.uz * s + d.nz * 0.16, nx: d.nx, nz: d.nz, ry: Math.atan2(d.nx, d.nz), along: Math.atan2(-d.uz, d.ux) }; s -= d.L; } const d = drumSeg[drumSeg.length - 1]; return { x: d.b[0], z: d.b[1], nx: d.nx, nz: d.nz, ry: Math.atan2(d.nx, d.nz), along: Math.atan2(-d.uz, d.ux) }; };
  const off = (D, k) => [D.x + D.nx * k, D.z + D.nz * k];
  // ---- features around the drum
  const restroom = (u, key) => { const D = drumAt(u); deco('walnut', D.x, YF + 1.2, D.z, 1.4, 2.4, 0.08, { ry: D.along }); deco('bronze', D.x, YF + 2.45, D.z, 1.6, 0.1, 0.12, { ry: D.along }); sign(key, D.x + D.nx * 0.06, YF + 2.85, D.z + D.nz * 0.06, 0.9, 0.45, D.ry); deco('gold', ...off(D, 0.06).slice(0, 1), YF + 1.1, off(D, 0.06)[1], 0.05, 0.3, 0.05, { ry: D.along }); };
  restroom(0.07, 'women'); restroom(0.93, 'men');
  // coat counter + racks of winter coats
  {
    const D = drumAt(0.17), [x, z] = off(D, 1.2);
    box('counter', x, YF + 0.55, z, 4.2, 1.1, 0.6, { ry: D.along }); deco('walnut', ...off(D, 1.2).slice(0, 1), YF + 1.12, z, 4.3, 0.05, 0.7, { ry: D.along });
    const [rx, rz] = off(D, 0.45); deco('chrome', rx, YF + 1.8, rz, 4.0, 0.04, 0.04, { ry: D.along });
    const CC = ['black', 'walnut', 'velvet', 'black', 'riser', 'bronze'];
    for (let s = -1.8, k = 0; s <= 1.8; s += 0.22, k++) { const ca = Math.cos(D.along), sa = -Math.sin(D.along); deco(CC[(k * 5) % CC.length], rx + ca * s, YF + 1.25 - (k % 3) * 0.03, rz + sa * s, 0.11, 1.0 + (k % 4) * 0.06, 0.5, { ry: D.along }); }
    const [px, pz] = off(D, 0.72); K.person(px, YF, pz, D.ry, { pose: 'stand', top: '#5a1f24' });
    for (const s of [-1.1, 0.9]) { const ca = Math.cos(D.along), sa = -Math.sin(D.along); const [qx, qz] = off(D, 2.0); K.person(qx + ca * s, YF, qz + sa * s, D.ry + Math.PI, { pose: 'stand' }); }
  }
  // Christmas Show posters in a lit walnut case
  {
    const D = drumAt(0.34), ca = Math.cos(D.along), sa = -Math.sin(D.along), [x, z] = off(D, 0.3);
    box('walnut', x, YF + 0.45, z, 3.6, 0.9, 0.5, { ry: D.along }); deco('marble', x, YF + 0.93, z, 3.7, 0.06, 0.56, { ry: D.along });
    ['posterC', 'posterB', 'posterD'].forEach((k, i) => framed(k, D.x + ca * (i - 1) * 1.15, YF + 2.15, D.z + sa * (i - 1) * 1.15, D.ry, 0.9, 1.2));
    deco('lamp', D.x + D.nx * 0.15, YF + 2.95, D.z + D.nz * 0.15, 3.2, 0.06, 0.1, { ry: D.along });
    const [qx, qz] = off(D, 1.5); K.person(qx, YF, qz, D.ry + Math.PI, { pose: 'stand' }); K.person(qx + 0.7, YF, qz + 0.3, D.ry + Math.PI + 0.3, { pose: 'stand' });
  }
  // centre of the drum: Art Deco relief between flags
  {
    const D = drumAt(0.5);
    framed('relief', D.x, YF + 2.75, D.z, D.ry, 2.0, 3.0);
    for (const s of [-1.55, 1.55]) sconce(D.x + Math.cos(D.along) * s, YF + 2.6, D.z - Math.sin(D.along) * s, D.ry);
    for (const [s, key] of [[-2.6, 'flagUS'], [2.6, 'flagP']]) {
      const ca = Math.cos(D.along), sa = -Math.sin(D.along), fx = D.x + ca * s + D.nx * 0.5, fz = D.z + sa * s + D.nz * 0.5;
      K.cyl('gold', fx, YF + 1.4, fz, 0.025, 0.025, 2.8, { solid: false, seg: 6 }); K.cyl('bronze', fx, YF + 0.05, fz, 0.22, 0.25, 0.1, { seg: 10 });
      sign(key, fx + ca * 0.55, YF + 2.3, fz + sa * 0.55, 1.0, 0.62, D.ry); sign(key, fx + ca * 0.55, YF + 2.3, fz + sa * 0.55, 1.0, 0.62, D.ry + Math.PI);
    }
    const [gx, gz] = off(D, 2.2); K.person(gx, YF, gz, D.ry + Math.PI, { pose: 'stand' }); K.person(gx + 0.6, YF, gz - 0.4, D.ry + Math.PI - 0.2, { pose: 'stand', h: 0.75 }); K.person(gx - 0.6, YF, gz + 0.3, D.ry + Math.PI + 0.3, { pose: 'stand' });
  }
  { const D = drumAt(0.64); framed('relief', D.x, YF + 2.6, D.z, D.ry, 1.5, 2.25); const [qx, qz] = off(D, 1.4); K.person(qx, YF, qz, D.ry + Math.PI, { pose: 'stand', phone: 1 }); }
  // the rest of the curved wall: framed posters, pilasters, sconces and a gilt frieze under the coffers
  [['posterB', 0.12], ['posterD', 0.22], ['posterC', 0.57], ['posterB', 0.71], ['posterD', 0.79], ['posterC', 0.89]].forEach(([k, u]) => { const D = drumAt(u); framed(k, D.x, YF + 2.25, D.z, D.ry, 0.9, 1.2); });
  drumSeg.forEach((d, i) => {
    const { a, b, L, ux, uz, nx, nz } = d, ang = Math.atan2(-uz, ux), r = Math.atan2(nx, nz);
    frieze(a[0], a[1], b[0], b[1], 8.55, 0.78, nx, nz, 0.17);
    deco('gold', (a[0] + b[0]) / 2 + nx * 0.19, 8.1, (a[1] + b[1]) / 2 + nz * 0.19, L + 0.05, 0.07, 0.08, { ry: ang });
    if (L < 1.2) return;
    const px = a[0] + nx * 0.26, pz = a[1] + nz * 0.26; // fluted pilaster on each facet joint
    deco('flute', px, (YF + 8.15) / 2, pz, 0.46, 8.15 - YF, 0.2, { ry: ang, tile: 0.46 });
    deco('gold', px, 8.0, pz, 0.62, 0.22, 0.34, { ry: ang }); deco('bronze', px, YF + 0.18, pz, 0.6, 0.36, 0.32, { ry: ang });
    if (i % 2 === 0) sconce(a[0] + nx * 0.37, YF + 2.7, a[1] + nz * 0.37, r);
  });
  // house-side wall of the lobby: pilasters beside the doors, relief panels between them, frieze and reeding
  {
    const at = (z, off = 0.16) => { const [x, zz] = pt(RW + off, Math.asin(z / (RW + off))); return [x, zz, Math.atan2(x - CX, zz)]; };
    for (const z of [0, -7.86, 7.86, -15.72, 15.72]) {
      const [x, zz, r] = at(z);
      framed('relief', x, YF + 4.35, zz, r, 1.3, 1.95);
      for (const s of [-1.35, 1.35]) { const [sx, sz, sr] = at(z + s); sconce(sx, YF + 3.1, sz, sr); }
      framed(z === 0 ? 'posterB' : Math.abs(z) < 10 ? 'posterC' : 'posterD', x, YF + 1.75, at(z, 0.21)[1], r, 0.8, 1.07);
    }
    for (const d of doorZ) for (const s of [-1.55, 1.55]) {
      const z = d + s; if (Math.abs(z) > ZA - 0.2) continue;
      const [x, zz, r] = at(z, 0.2);
      deco('flute', x, (YF + 8.15) / 2, zz, 0.34, 8.15 - YF, 0.12, { ry: r, tile: 0.34 }); deco('gold', x, 8.0, zz, 0.46, 0.2, 0.2, { ry: r });
    }
    const N = 30, lim = ZA - 0.05;
    for (let i = 0; i < N; i++) {
      const [x0, z0] = at(-lim + (2 * lim * i) / N, 0.16), [x1, z1] = at(-lim + (2 * lim * (i + 1)) / N, 0.16);
      let nx = CX - (x0 + x1) / 2, nz = -(z0 + z1) / 2; const l = Math.hypot(nx, nz); nx /= l; nz /= l; // wall face looks at the stage
      const fx = -nx, fz = -nz; // the lobby is on the other side
      frieze(x0, z0, x1, z1, 8.55, 0.78, fx, fz, 0.03);
      for (const y of [8.1, YF + 2.46]) deco('gold', (x0 + x1) / 2 + fx * 0.04, y, (z0 + z1) / 2 + fz * 0.04, Math.hypot(x1 - x0, z1 - z0) + 0.02, 0.05, 0.05, { ry: Math.atan2(-(z1 - z0), x1 - x0) });
    }
  }
  for (const u of [0.26, 0.42, 0.58, 0.74]) {
    const D = drumAt(u), [x, z] = off(D, 0.45);
    box('velvet', x, YF + 0.22, z, 2.2, 0.44, 0.55, { ry: D.along, tile: 1 }); deco('walnut', x, YF + 0.47, z, 2.25, 0.06, 0.6, { ry: D.along });
    if (u !== 0.42) { const ca = Math.cos(D.along), sa = -Math.sin(D.along); K.person(x + ca * 0.5, YF + 0.5, z + sa * 0.5, D.ry, { pose: 'sit' }); if (u < 0.6) K.person(x - ca * 0.5, YF + 0.5, z - sa * 0.5, D.ry, { pose: 'sit', phone: 1 }); }
    const [px, pz] = off(D, 0.5); const ca = Math.cos(D.along), sa = -Math.sin(D.along);
    K.cyl('stone', px + ca * 1.6, YF + 0.35, pz + sa * 1.6, 0.28, 0.22, 0.7, { seg: 10 }); K.add('leaf', new THREE.IcosahedronGeometry(0.55, 1), place(px + ca * 1.6, YF + 1.15, pz + sa * 1.6));
  }
  // programme / information counter, queue and standing tables
  {
    const D = drumAt(0.84), [x, z] = off(D, 1.3), ca = Math.cos(D.along), sa = -Math.sin(D.along);
    box('counter', x, YF + 0.55, z, 5.0, 1.1, 0.7, { ry: D.along }); deco('marble', x, YF + 1.13, z, 5.1, 0.06, 0.8, { ry: D.along, tile: 2 });
    deco('gold', ...off(D, 1.67).slice(0, 1), YF + 0.82, off(D, 1.67)[1], 4.9, 0.06, 0.04, { ry: D.along });
    for (let k = 0; k < 9; k++) { const s = -2.0 + k * 0.5; deco('white', x + ca * s, YF + 1.19 + (k % 3) * 0.012, z + sa * s, 0.22, 0.05 + (k % 3) * 0.02, 0.3, { ry: D.along }); deco('red', x + ca * s, YF + 1.22 + (k % 3) * 0.022, z + sa * s, 0.2, 0.006, 0.06, { ry: D.along }); }
    for (const s of [-1.2, 0.8]) { const [px, pz] = off(D, 0.75); K.person(px + ca * s, YF, pz + sa * s, D.ry, { pose: 'stand', top: '#111111' }); }
    for (let k = 0; k < 3; k++) { const [qx, qz] = off(D, 2.1 + k * 0.75); K.person(qx + ca * (0.3 * (k % 2)), YF, qz, D.ry + Math.PI, { pose: 'stand', phone: k === 3 ? 1 : 0.2 }); }
    for (const [s, k] of [[-3.2, 3.8], [3.4, 3.4], [0.2, 5.6]]) {
      const [tx, tz] = off(D, k); const cx = tx + ca * s, cz = tz + sa * s;
      K.cyl('chrome', cx, YF + 0.55, cz, 0.04, 0.04, 1.1, { seg: 6 }); K.cyl('white', cx, YF + 1.1, cz, 0.38, 0.38, 0.03, { solid: false, seg: 14 });
      for (let p = 0; p < 3; p++) { const a = p * 2.1 + s; K.person(cx + Math.cos(a) * 0.65, YF, cz + Math.sin(a) * 0.65, yawTo(cx + Math.cos(a) * 0.65, cz + Math.sin(a) * 0.65, cx, cz), { pose: 'stand' }); }
      deco('white', cx + 0.1, YF + 1.125, cz, 0.2, 0.012, 0.27, { ry: s });
    }
  }
  // promenade piers (between the house doors), chandeliers, Christmas trees, posters on easels
  for (const z of [0, -7.9, 7.9, -15.7, 15.7]) {
    const [x] = [CX - Math.sqrt(71.5 * 71.5 - z * z)];
    box('lime', x, (YF + 9) / 2, z, 0.9, 9 - YF, 0.9, { tile: 2.4 });
    deco('gold', x, 8.6, z, 1.05, 0.25, 1.05); deco('gold', x, YF + 0.15, z, 1.05, 0.3, 1.05);
    for (const s of [-1, 1]) { deco('lamp', x, 6.0, z + s * 0.47, 0.25, 0.7, 0.04); deco('gold', x, 6.4, z + s * 0.475, 0.36, 0.06, 0.05); deco('gold', x, 5.6, z + s * 0.475, 0.36, 0.06, 0.05); }
    for (const s of [-1, 1]) for (const d of [-0.22, 0, 0.22]) { deco('gold', x + s * 0.455, (YF + 8.4) / 2, z + d, 0.012, 8.4 - YF - 0.4, 0.035); }
  }
  for (const z of [0, -9.5, 9.5, -17, 17]) {
    const r = 79, x = CX - Math.sqrt(r * r - z * z);
    K.cyl('gold', x, 8.4, z, 0.03, 0.03, 1.2, { solid: false, seg: 6 });
    for (const [y, rr, h, m] of [[7.75, 0.75, 0.18, 'gold'], [7.45, 0.62, 0.42, 'lamp'], [7.1, 0.42, 0.3, 'lamp'], [6.85, 0.24, 0.22, 'gold'], [6.65, 0.08, 0.2, 'lamp']]) K.cyl(m, x, y, z, rr, rr * 0.92, h, { solid: false, seg: 18 });
    K.add('gold', new THREE.TorusGeometry(0.85, 0.03, 6, 24).rotateX(Math.PI / 2), place(x, 7.55, z));
  }
  for (const [x, z] of [[-30, 14.5], [-30, -14.5]]) {
    K.cyl('red', x, YF + 0.25, z, 0.6, 0.6, 0.5, { seg: 12 });
    for (const [y, r, h] of [[0.5, 1.4, 2.0], [1.9, 1.05, 1.8], [3.1, 0.65, 1.5]]) K.add('tree', new THREE.ConeGeometry(r, h, 14, 1, true), place(x, YF + y + h / 2, z));
    K.add('lamp', new THREE.OctahedronGeometry(0.22), place(x, YF + 4.75, z));
  }
  const easel = (x, z, ry) => { const c = Math.cos(ry), s = Math.sin(ry); for (const k of [-0.35, 0.35]) K.box('bronze', x + c * k, YF + 0.8, z - s * k, 0.04, 1.6, 0.04, { ry, rx: 0.1, solid: false }); sign('poster', x + s * 0.04, YF + 1.35, z + c * 0.04, 0.8, 1.2, ry); K.solidCircle(x, z, 0.4, YF, YF + 1.8); };
  easel(-15.5, 23.8, Math.PI * 0.85); easel(-15.5, -23.8, Math.PI * 0.15); easel(-27, 4.5, Math.PI / 2); easel(-27, -4.5, Math.PI / 2);
  // glowing marquee board on the promenade pier facing the drum
  { const x = CX - 71.5 - 0.47; K.add('glow', signGeo(GLOWS.marquee, 1024, 512, 2.4, 1.2), place(x, 5.4, 0, -Math.PI / 2)); }
  // ushers' station (programs) by the centre doors
  {
    const x = -24.0, z = 7.9 + 2.0;
    box('walnut', x, YF + 0.5, z, 0.7, 1.0, 1.6); deco('marble', x, YF + 1.02, z, 0.8, 0.04, 1.7);
    for (let k = 0; k < 4; k++) deco('white', x, YF + 1.06 + k * 0.012, z - 0.5 + k * 0.32, 0.22, 0.012, 0.28);
    const stx = x - 0.9; K.cyl('bronze', stx, YF + 0.6, z - 1.2, 0.03, 0.03, 1.2, { solid: false, seg: 6 }); sign('ushers', stx, YF + 1.35, z - 1.2, 0.9, 0.22, -Math.PI / 2);
    K.person(x - 0.7, YF, z + 0.3, -Math.PI / 2, { pose: 'stand', top: '#5a1f24' }); K.person(x - 0.6, YF, z - 0.5, -Math.PI / 2 - 0.4, { pose: 'stand', top: '#5a1f24' });
    sign('noPhoto', CX - 71.5 - 0.47, 4.2, 7.9, 1.2, 0.3, -Math.PI / 2);
  }
  // ushers at the house doors (foyer side) holding programs
  for (const z of doorZ) { const t = Math.asin(z / RW), [x, zz] = pt(RW + 1.1, t); K.person(x, YF, zz + (z > 0 ? 1.2 : -1.2), yawTo(x, zz, -40, 0), { pose: 'stand', top: '#5a1f24' }); }
  // foyer corners: box office kiosk (south) / will call (north), queues
  for (const sg of [1, -1]) {
    const z0 = sg * 26.9, z1 = sg * 28.45;
    W('walnut', -15.6, z0, -10.2, z0, YF, YF + 2.5, 0.15, [{ a: 1.0, b: 2.0, y0: YF + 1.0, y1: YF + 2.1 }, { a: 3.4, b: 4.4, y0: YF + 1.0, y1: YF + 2.1 }], { tile: 1.2 });
    for (const x of [-15.6, -10.2]) W('walnut', x, z0, x, z1, YF, YF + 2.5, 0.15, [], { tile: 1.2 });
    deco('gold', -12.9, YF + 2.6, z0, 5.6, 0.2, 0.3);
    sign(sg > 0 ? 'tickets' : 'boxOffice', -12.9, YF + 3.05, z0 - sg * 0.17, 2.6, 0.43, sg > 0 ? Math.PI : 0);
    for (const x of [-14.1, -11.7]) { deco('marble', x, YF + 1.0, z0 - sg * 0.16, 1.1, 0.05, 0.35); K.add('glow', signGeo(GLOWS.box, 1024, 512, 0.98, 1.08), place(x, YF + 1.55, z0 + sg * 0.03, sg > 0 ? Math.PI : 0)); }
    K.ceiling('walnut', [[-15.6, z0], [-10.2, z0], [-10.2, z1], [-15.6, z1]], YF + 2.5, { tile: 1.2 });
    K.person(-14.1, YF, sg * 27.7, sg > 0 ? Math.PI : 0, { pose: 'stand', top: '#cfb991' });
    if (sg > 0) K.person(-11.7, YF, sg * 27.7, Math.PI, { pose: 'stand', top: '#1c1c1c' });
    const q = sg > 0 ? 4 : 2;
    for (let k = 0; k < q; k++) K.person(-13.7 + (k % 2) * 0.2, YF, sg * (26.2 - k * 0.7), sg > 0 ? 0 : Math.PI, { pose: 'stand', phone: k === 2 ? 1 : 0.2 });
    // wide stair from the exterior stair door up to the lobby, with limestone balustrades and a glazed entrance
    const wc = (WX0 + WX1) / 2, ww = WX1 - WX0;
    K.stairs('marble', wc, sg * 27.65, 0, -sg, ww, 16, YF / 16, 0.26, 0, { solidBelow: true, tile: 1.5 });
    for (let i = 0; i < 16; i++) deco('carpet', wc, (i + 1) * YF / 16 + 0.008, sg * (27.65 - 0.26 * (i + 0.5)), 2.4, 0.012, 0.265, { tile: 1.2 });
    K.floor('terrazzo', [[WX0, sg * 27.6], [WX1, sg * 27.6], [WX1, sg * 28.5], [WX0, sg * 28.5]], 0.004, { tile: 3 });
    for (const x of [WX0, WX1]) {
      const k = x === WX0 ? 1 : -1;
      deco('marble', x, YF / 2, sg * 26.0, 0.1, YF, 4.9, { tile: 2 }); deco('lime', x, YF + 0.5, sg * 25.95, 0.18, 1.0, 4.9); K.solid(x, sg * 25.95, 0.2, 4.9, { y0: YF, y1: YF + 1.0 });
      deco('bronze', x, YF + 1.04, sg * 25.95, 0.22, 0.07, 4.9);
      K.box('bronze', x + k * 0.14, YF / 2 + 0.95, sg * (27.65 - 2.08), Math.hypot(4.16, YF) + 0.2, 0.05, 0.05, { ry: Math.PI / 2, rz: sg * Math.atan2(YF, 4.16), solid: false });
      for (const [z, y] of [[27.9, 2.3], [25.2, 3.9]]) sconce(x + k * 0.06, y, sg * z, k * Math.PI / 2);
    }
    frieze(WX0, sg * 28.42, WX1, sg * 28.42, 8.55, 0.78, 0, -sg);
    K.ceiling('ceil', [[WX0, sg * 23.5], [WX1, sg * 23.5], [WX1, sg * 28.45], [WX0, sg * 28.45]], 9.0, { tile: 3 });
    lantern(wc, sg * 25.6, 9.0, 2.6);
    if (sg > 0) {
      glassScreen(WX0, WX1, sg, [XR]);
      // limestone surround on the outer face (the third-person camera stands just outside, looking in)
      const zo = sg * (ZO + 0.17);
      for (const [x0, x1] of [[WX0 - 3.4, WX0], [WX1, WX1 + 3.4]]) {
        const cx = (x0 + x1) / 2;
        deco('lime', cx, 3.0, zo, x1 - x0, 6.0, 0.02, { tile: 2.4 }); deco('marble', cx, 0.45, zo + sg * 0.02, x1 - x0, 0.9, 0.03, { tile: 2 });
        sconce(x0 === WX1 ? x0 + 0.75 : x1 - 0.75, 2.4, zo + sg * 0.02, 0);
      }
      for (const x of [WX0 - 0.14, WX1 + 0.14]) deco('flute', x, 2.3, zo + sg * 0.05, 0.28, 4.6, 0.1, { tile: 0.28 });
      deco('lime', wc, 4.72, zo + sg * 0.05, ww + 0.9, 0.5, 0.14);
      frieze(WX0 - 0.45, zo + sg * 0.14, WX1 + 0.45, zo + sg * 0.14, 4.72, 0.4, 0, sg);
    }
    else { deco('walnut', XR, 1.3, sg * 28.35, 2.4, 2.6, 0.1); deco('bronze', XR, 2.66, sg * 28.35, 2.6, 0.12, 0.14); framed('relief', wc, 4.9, sg * 28.4, 0, 1.6, 2.4); }
    exitSign(XR, 2.82, sg * (sg > 0 ? 28.41 : 28.2), sg > 0 ? Math.PI : 0, 'bronze');
  }
  // walkers through the foyer and on the promenade / cross-aisle / front walkway
  const loop = []; for (let i = 0; i <= 16; i++) { const u = 0.12 + 0.76 * i / 16, D = drumAt(u); loop.push(off(D, 7.0)); }
  for (let k = 0; k < 5; k++) K.walker(loop, { y: YF, pingpong: true, offset: k * 11 });
  const prom = []; for (let i = 0; i <= 12; i++) prom.push(pt(67.6, -0.28 + 0.56 * i / 12));
  for (let k = 0; k < 3; k++) K.walker(prom, { y: YF, pingpong: true, offset: k * 9, speed: 1.0 });
  K.walker([[-13, 24.9], [-15.2, 22.85], [-17.5, 21.7], [-22.5, 18], [-28, 11], [-30, 10]], { y: YF, pingpong: true, offset: 3 });
  K.walker([[-13, -24.9], [-15.2, -22.85], [-17.5, -21.7], [-22.5, -18], [-28, -11], [-30, -10]], { y: YF, pingpong: true, offset: 5 });
  const cross = []; for (let i = 0; i <= 10; i++) cross.push(pt(64.75, -0.3 + 0.6 * i / 10));
  K.walker(cross, { y: YF, pingpong: true, speed: 0.8, top: '#5a1f24' });
  const front = []; for (let i = 0; i <= 8; i++) front.push(pt(23.05, -0.5 + 1.0 * i / 8));
  K.walker(front, { y: 0, pingpong: true, speed: 0.7, top: '#5a1f24' });
  // ushers with flashlights at the heads of the aisles (rear cross-aisle) and in the balcony
  for (const z of [-11.79, -3.93, 3.93, 11.79]) { const [x, zz] = pt(64.6, Math.asin(z / 64.6)); K.person(x, YF, zz, yawTo(x, zz, 30, 0), { pose: 'stand', top: '#5a1f24' }); }
  for (const z of [-11.79, 11.79]) { const r = B2.r0 + B2.n * B2.dr - 0.15, [x, zz] = pt(r, Math.asin(z / r)); K.person(x, YREAR, zz, yawTo(x, zz, 30, 0), { pose: 'stand', top: '#5a1f24' }); }
  { const r = 62.6, [x, z] = pt(r, Math.asin(4 / r)); K.person(x, YX, z, yawTo(x, z, 30, 0), { pose: 'stand', top: '#5a1f24' }); K.person(x + 0.5, YX, z - 0.8, yawTo(x, z, 30, 0), { pose: 'stand' }); }

  // ================================================================================= CROWD
  const crowd = buildCrowd(ctx, seats, people);
  for (const m of crowd.meshes) K.extra.push(m);
  K.onUpdate(() => { const c = ctx.camera.position, [cx, cz] = K.toLocal(c.x, c.z); crowd.sort(cx, c.y - K.oy, cz, false); });
  // follow-spot beams + pools of light on the soloists
  {
    const bm = new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.022, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const pm = new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false });
    const [bx0] = pt(RB - 0.3, 0);
    for (const s of [-1.6, 1.6]) {
      const a = new THREE.Vector3(bx0, 21.25, s), b = new THREE.Vector3(29.7, PY0 + 0.9, s * 0.9), L = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(0.1, 0.65, L, 20, 1, true); g.translate(0, -L / 2, 0);
      const m = new THREE.Mesh(g, bm); m.position.copy(a); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), b.clone().sub(a).normalize()); m.renderOrder = 5;
      K.extra.push(m);
      const p = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24).rotateX(-Math.PI / 2), pm); p.position.set(29.8, PY0 + 0.012, s * 0.9); K.extra.push(p);
    }
  }

  // ================================================================================= EXTERIOR SHELL
  // The exterior model has internal partition faces (drum / block / wing junctions at x = -22.6 and z = +-21.5)
  // that would show through the hall, so the shell is hidden while we are inside and restored as soon as we leave.
  const ext = ctx.scene.getObjectByName('Elliott Hall of Music');
  if (ext) {
    K.onUpdate(() => { if (ext.visible) ext.visible = false; });
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    const guard = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
    guard.name = 'elliott-shell-guard'; guard.frustumCulled = false;
    guard.onBeforeRender = () => { if (!ext.visible && ctx.interiors?.current !== 'elliott') ext.visible = true; };
    ctx.scene.add(guard);
  }

  // ================================================================================= ANIMATION
  const E = K._elliott; let T = 0; const tm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pv = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  const CYCLE = 72, CLAP = 7;
  K.onUpdate((dt) => {
    T += dt;
    const c = T % CYCLE, clapping = c < CLAP;
    const target = clapping ? 1 : 0;
    crowd.U.uClap.value += (target - crowd.U.uClap.value) * Math.min(1, dt * (clapping ? 3 : 1.5));
    crowd.U.uSing.value += ((clapping ? 0 : 1) - crowd.U.uSing.value) * Math.min(1, dt * 1.5);
    const play = crowd.U.uSing.value, beat = T * Math.PI * 2 * 1.05;
    // conductor: 4/4 pattern with the baton hand, left hand shaping, head following
    const [L1, R1] = E.arms;
    R1.rotation.set(-1.15 - 0.35 * Math.sin(beat) * play, 0, -0.25 - 0.3 * Math.sin(beat * 0.5) * play);
    L1.rotation.set(-0.9 - 0.25 * Math.sin(beat * 0.25 + 1) * play, 0, 0.25 + 0.1 * Math.sin(beat * 0.5) * play);
    if (!clapping) { R1.rotation.x = -1.15 - 0.35 * Math.sin(beat) * play; } else { R1.rotation.set(-0.2, 0, -0.1); L1.rotation.set(-0.2, 0, 0.1); }
    E.head.rotation.y = 0.25 * Math.sin(beat * 0.125) * play; E.head.rotation.x = -0.05 * Math.sin(beat) * play;
    // violin bows
    bowList.forEach((B, i) => {
      const s = Math.sin(T * 3.3 + B.ph) * play;
      e.set(0.35, B.yaw + Math.PI / 2 + 0.25 * s, 0.3, 'YXZ'); q.setFromEuler(e);
      const ox = Math.cos(B.yaw) * 0.2 * s, oz = -Math.sin(B.yaw) * 0.2 * s;
      pv.set(B.p[0] + ox, B.p[1] + 0.02 * s, B.p[2] + oz); tm.compose(pv, q, sc); E.bowMesh.setMatrixAt(i, tm);
    });
    E.bowMesh.instanceMatrix.needsUpdate = true;
  });
  console.info(`[interiors] elliott: ${seatCount} seats, ${people.length} instanced people (audience + choir)`);
}
