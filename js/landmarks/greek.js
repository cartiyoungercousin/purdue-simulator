// Purdue fraternity & sorority chapter houses (buildings tagged lm = 'greek' by tools/preprocess.py from
// tools/greek_houses.json + OSM). Each house is fitted to its real footprint and height:
//   georgian  red/orange brick, limestone belt courses, white cornice, shutters, 1-storey pedimented entry
//             portico, dormers in a hipped slate roof, chimneys (most of the Russell/Waldron/Littleton houses)
//   colonial  same, with a full-height white columned portico + pediment carrying the letters (David Ross Rd)
//   tudor     brick with limestone dressings, steep roof, projecting half-timbered front gables, castellated
//             stone entrance bay with an arched door (after the ATO "Maltese Manor", 314 N Russell St)
//   modern    1960s chapter house: low hip or flat parapet roof, ribbon-ish windows, steel entrance canopy
// Every house carries its Greek letters on the facade, a flag/sign/banner/couch/cornhole/grill etc. by hash.
//
// Performance: all houses merge per material inside spatial clusters (~170 m). A cluster's detailed level
// (7 materials) is shown only within NEAR_D of the player; everything else is one global far level
// (walls + roof + window quads, 3 draw calls) whose vertices for currently-near clusters are collapsed in the
// vertex shader (per-vertex cluster id + uniform array). No per-frame allocation.
import * as THREE from 'three';
import { getMats, weatherize, nightMat, updateNight, cleanPoly, orientOut, edgesOf, offsetPoly, area2, pointInPoly, rng } from './_sharedB.js';
import { loadPhotoTextures, photoArrayUniforms, photoArrayPars, PHQ } from '../world/photo.js';

export const greekSpots = [];
export const stats = { houses: 0, clusters: 0, maxNearTris: 0, avgNearTris: 0, farTris: 0 };

const NEAR_D_DEFAULT = 200;
const MAX_CL = 16;

// ------------------------------------------------------------------ colours
const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
const WHITE = [1, 1, 1];
const CHAPTER = { // [primary, secondary] chapter colours (approximate)
  'ΦΔΘ': ['#3d6eb4', '#e8e8e8'], 'ΣΧ': ['#1f3a7a', '#d9b44a'], 'ΒΘΠ': ['#e48fb1', '#5b8fd1'], 'ΣΑΕ': ['#5a2d82', '#d4af37'],
  'ΚΣ': ['#b0102a', '#1f6b3a'], 'ΔΤΔ': ['#5b2a86', '#d4af37'], 'ΑΤΩ': ['#2b5fae', '#d4af37'], 'ΦΓΔ': ['#5d2a8a', '#f2f2f2'],
  'ΣΦΕ': ['#b0102a', '#5d2a8a'], 'ΘΧ': ['#b0102a', '#f2f2f2'], 'ΖΒΤ': ['#1e4f9c', '#f2f2f2'], 'ΑΓΡ': ['#1f6b3a', '#d4af37'],
  FarmHouse: ['#1f6b3a', '#d4af37'], TRIANGLE: ['#b5727a', '#8a8d91'], ACACIA: ['#151515', '#d4af37'], 'ΔΧ': ['#b0102a', '#e6d3a3'],
  'ΑΣΦ': ['#9b1b30', '#a7a9ac'], 'ΠΚΦ': ['#d4af37', '#1e4f9c'], 'ΠΚΑ': ['#7a1f2b', '#d4af37'], 'ΦΚΣ': ['#151515', '#d4af37'],
  'ΦΚΤ': ['#a51c30', '#c9a227'], 'ΣΠ': ['#9b7fc1', '#f2f2f2'], 'ΑΧΡ': ['#7a1f2b', '#a7a9ac'], 'ΑΕΠ': ['#1e4f9c', '#d4af37'],
  'ΒΣΨ': ['#b0102a', '#f2f2f2'], 'ΔΣΦ': ['#4f9a6b', '#f2f2f2'], 'ΑΚΛ': ['#5d2a8a', '#2f7d3a'], 'ΑΧΣ': ['#1d3b6e', '#c9a227'],
  'ΚΔΡ': ['#1f4e8c', '#c8102e'], 'ΑΧΩ': ['#b0102a', '#6b7d2a'], 'ΑΓΔ': ['#c8102e', '#e3c79a'], 'ΑΟΠ': ['#b0102a', '#f2f2f2'],
  'ΑΦ': ['#7a1f3d', '#c0c0c0'], 'ΑΞΔ': ['#2b5fae', '#d4af37'], 'ΧΩ': ['#9b1b30', '#e8d9a0'], 'ΔΔΔ': ['#1e4f9c', '#c0c0c0'],
  'ΔΓ': ['#a46a3c', '#e8a0b4'], 'ΔΖ': ['#e88aa5', '#2f7d3a'], 'ΓΦΒ': ['#6b4226', '#c8b08a'], 'ΚΑΘ': ['#151515', '#d4af37'],
  'ΚΚΓ': ['#1d3b6e', '#8fb8e0'], 'ΦΜ': ['#e88aa5', '#f2f2f2'], 'ΦΣΡ': ['#7a1f3d', '#c0c0c0'], 'ΠΒΦ': ['#7a1f3d', '#a9c1d9'],
  'ΣΚ': ['#7a1f2b', '#b9a3d6'], 'ΖΤΑ': ['#30a9b9', '#8a8d91'],
};
const BANNERS = ['BOILER UP!', 'WELCOME HOME', 'BID DAY', 'HOMECOMING', 'BEAT IU', 'HAMMER DOWN'];
const BRICKS = [[1, 1, 1], [1.12, 0.9, 0.76], [0.86, 0.76, 0.72], [1.05, 0.96, 0.9], [1.18, 0.98, 0.84]];
const ROOFS = [[1.4, 1.43, 1.48], [1.6, 1.4, 1.18], [1.15, 1.2, 1.26], [1.5, 1.5, 1.5], [1.7, 1.2, 0.92]]; // multipliers on the slate texture
// painted shutters: dark green, black-green, charcoal, navy, deep oxblood (semi-gloss paint, never pure black)
const SHUTTERS = [lin('#2f4a38'), lin('#283830'), lin('#3d4245'), lin('#2c3a56'), lin('#53302a')];
const DOORS = [lin('#2a1810'), lin('#6e1a1a'), lin('#1b2b1e'), lin('#141414'), lin('#1e2a44')];
const TRIM_W = lin('#f1eee6'), LIME = lin('#e2dccb'), STONE = lin('#d6d0c2'), CONC = lin('#c9c4b9'), TIMBER = lin('#3a2a1e'),
  STUCCO = lin('#e9e0c8'), HEDGE = lin('#2f4a24'), HEDGE2 = lin('#3a5a2a'), SAND = lin('#d9c69a'), DARK = lin('#222426'),
  METAL = lin('#8d939a'), WOOD = lin('#7a5636'), BRONZE = lin('#3b3329'), NAVY = lin('#26324d');
const TILE_RED = [1.9, 0.85, 0.6], FLAT_RF = [1.45, 1.42, 1.38], LEAD_RF = [1.3, 1.3, 1.3];
const paintKind = (c) => (c === LIME || c === STONE ? 1 : c === CONC ? 2 : 0); // 0 painted (smooth), 1 limestone, 2 concrete
const roofKind = (c) => (c === TILE_RED ? 1 : c === FLAT_RF || c === LEAD_RF ? 2 : 0); // 0 slate, 1 clay tile, 2 flat
const COUCHES = [lin('#6b4a32'), lin('#3f5a3a'), lin('#5a2e2e'), lin('#3b4660'), lin('#7d7461')];

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ------------------------------------------------------------------ geometry accumulator (one per cluster+material)
class Acc {
  // kindOf(col) -> per-vertex surface id (aSk) for materials that mix photo sets (paint: painted/limestone/concrete,
  // roof: slate/clay tile/flat membrane)
  constructor(cl = null, kindOf = null) { this.p = []; this.n = []; this.u = []; this.c = []; this.k = []; this.s = []; this.cl = cl; this.kindOf = kindOf; }
  v(x, y, z, nx, ny, nz, u, w, col) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, w); this.c.push(col[0], col[1], col[2]); if (this.cl !== null) this.k.push(this.cl); if (this.kindOf) this.s.push(this.kindOf(col)); }
  get tris() { return this.p.length / 9; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.cl !== null) g.setAttribute('aCl', new THREE.Float32BufferAttribute(this.k, 1));
    if (this.kindOf) g.setAttribute('aSk', new THREE.Float32BufferAttribute(this.s, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
// planar uv in meters: walls (u along wall, v = y), roofs/floors by projection
function uvOf(p, n) {
  if (Math.abs(n[1]) < 0.5) { const l = Math.hypot(n[0], n[2]) || 1; return [(-n[2] * p[0] + n[0] * p[2]) / l, p[1]]; }
  if (Math.abs(n[1]) > 0.97) return [p[0], -p[2]];
  const tl = Math.hypot(n[0], n[2]); const tx = -n[2] / tl, tz = n[0] / tl; // horizontal tangent
  const bx = n[1] * tz, by = n[2] * tx - n[0] * tz, bz = -n[1] * tx; // n x t
  return [p[0] * tx + p[2] * tz, p[0] * bx + p[1] * by + p[2] * bz];
}
function tri(A, a, b, c, n, ta, tb, tc, col) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  if (cx * n[0] + cy * n[1] + cz * n[2] < 0) { const t = b; b = c; c = t; const s = tb; tb = tc; tc = s; }
  A.v(a[0], a[1], a[2], n[0], n[1], n[2], ta[0], ta[1], col); A.v(b[0], b[1], b[2], n[0], n[1], n[2], tb[0], tb[1], col); A.v(c[0], c[1], c[2], n[0], n[1], n[2], tc[0], tc[1], col);
}
// convex planar polygon (world [x,y,z] points), normal from Newell, flipped toward hint
function poly(A, pts, col, hint = null) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
  const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; let n = [nx / l, ny / l, nz / l];
  if (hint && n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) n = [-n[0], -n[1], -n[2]];
  const t = pts.map((p) => uvOf(p, n));
  for (let i = 1; i < pts.length - 1; i++) tri(A, pts[0], pts[i], pts[i + 1], n, t[0], t[i], t[i + 1], col);
}
// facade frame: origin (ox,oz) on the wall line, U along the wall, N outward
const frame = (ox, oz, d) => ({ ox, oz, ux: d[0], uz: d[1], nx: -d[1], nz: d[0] });
const W3 = (F, lx, ly, lz) => [F.ox + F.ux * lx + F.nx * lz, ly, F.oz + F.uz * lx + F.nz * lz];
const N3 = (F, a, b, c) => [F.ux * a + F.nx * c, b, F.uz * a + F.nz * c];
function quadF(A, F, pts, nl, col) { poly(A, pts.map((p) => W3(F, p[0], p[1], p[2])), col, N3(F, nl[0], nl[1], nl[2])); }
// box in frame centred (cx,cy,cz), size w (U) x h (y) x d (N). skip: bitmask 1 = back(-N) 2 = bottom 4 = top
function boxF(A, F, cx, cy, cz, w, h, d, col, skip = 3) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  quadF(A, F, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], col);
  if (!(skip & 1)) quadF(A, F, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], col);
  quadF(A, F, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], col);
  quadF(A, F, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], col);
  if (!(skip & 4)) quadF(A, F, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], col);
  if (!(skip & 2)) quadF(A, F, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], col);
}
// textured quad facing +N with explicit uv rect [u0,v0,u1,v1]
function quadUV(A, F, cx, cy, cz, w, h, r, col) {
  const p = [W3(F, cx - w / 2, cy - h / 2, cz), W3(F, cx + w / 2, cy - h / 2, cz), W3(F, cx + w / 2, cy + h / 2, cz), W3(F, cx - w / 2, cy + h / 2, cz)];
  const n = N3(F, 0, 0, 1);
  tri(A, p[0], p[1], p[2], n, [r[0], r[1]], [r[2], r[1]], [r[2], r[3]], col); tri(A, p[0], p[2], p[3], n, [r[0], r[1]], [r[2], r[3]], [r[0], r[3]], col);
}
// same, with the texture lying on its side (shutter cells): u runs up the quad, v across; mirror flips left/right
function quadUVrot(A, F, cx, cy, cz, w, h, r, col, mirror = false) {
  const p = [W3(F, cx - w / 2, cy - h / 2, cz), W3(F, cx + w / 2, cy - h / 2, cz), W3(F, cx + w / 2, cy + h / 2, cz), W3(F, cx - w / 2, cy + h / 2, cz)];
  const n = N3(F, 0, 0, 1), vl = mirror ? r[1] : r[3], vr = mirror ? r[3] : r[1];
  tri(A, p[0], p[1], p[2], n, [r[0], vl], [r[0], vr], [r[2], vr], col); tri(A, p[0], p[2], p[3], n, [r[0], vl], [r[2], vr], [r[2], vl], col);
}
// import a (non-indexed) three geometry into the frame with scale + rotation about local y
function geoF(A, F, g, lx, ly, lz, col, sx = 1, sy = 1, sz = 1, ry = 0, uvPin = null) {
  const P = g.attributes.position.array, Nn = g.attributes.normal.array, Uv = g.attributes.uv.array;
  const c = Math.cos(ry), s = Math.sin(ry); const pts = [], nrm = [], uvs = [];
  for (let i = 0; i < P.length / 3; i++) {
    const x = P[i * 3] * sx, y = P[i * 3 + 1] * sy, z = P[i * 3 + 2] * sz;
    pts.push(W3(F, lx + x * c + z * s, ly + y, lz - x * s + z * c));
    let nx = Nn[i * 3] / sx, ny = Nn[i * 3 + 1] / sy, nz = Nn[i * 3 + 2] / sz; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    nrm.push(N3(F, nx * c + nz * s, ny, -nx * s + nz * c)); uvs.push(uvPin || [Uv[i * 2], Uv[i * 2 + 1]]);
  }
  for (let i = 0; i < pts.length; i += 3) {
    const n = nrm[i]; A.v(...pts[i], ...n, ...uvs[i], col); A.v(...pts[i + 1], ...nrm[i + 1], ...uvs[i + 1], col); A.v(...pts[i + 2], ...nrm[i + 2], ...uvs[i + 2], col);
  }
}
// lumpy sphere with smooth normals: `sq` pushes it toward a rounded box (boulder, clipped shrub), `amp` is the bumpiness
function blob(detail, sq, amp, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, N = g.attributes.normal;
  const at = (x, y, z) => {
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    const p = 2 + sq * 3, r = (Math.abs(x) ** p + Math.abs(y) ** p + Math.abs(z) ** p) ** (-1 / p);
    const k = r * (1 + amp * (Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 + seed * 2) + 0.6 * Math.sin(z * 4.3 + x * 2 + seed) + 0.35 * Math.sin(y * 7 + z * 6 + seed * 3)));
    return new THREE.Vector3(x * k, y * k, z * k);
  };
  const a = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), o = at(x, y, z);
    t.set(-z, 0, x); if (t.lengthSq() < 1e-4) t.set(1, 0, 0); t.normalize(); b.set(x, y, z).cross(t).normalize();
    const p1 = at(x + t.x * 0.05, y + t.y * 0.05, z + t.z * 0.05).sub(o), p2 = at(x + b.x * 0.05, y + b.y * 0.05, z + b.z * 0.05).sub(o);
    a.crossVectors(p1, p2).normalize(); if (a.dot(o) < 0) a.negate();
    P.setXYZ(i, o.x, o.y, o.z); N.setXYZ(i, a.x, a.y, a.z);
  }
  g.userData.at = at;
  return g;
}
let GEO = null;
function baseGeos() {
  if (GEO) return GEO;
  const ni = (g) => (g.index ? g.toNonIndexed() : g);
  GEO = {
    col: ni(new THREE.CylinderGeometry(1, 1.12, 1, 10, 1, true).translate(0, 0.5, 0)), // column shaft, unit
    shaft: ni(new THREE.LatheGeometry([[1, 0], [1, 0.33], [0.965, 0.6], [0.9, 0.85], [0.85, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 20)), // slight entasis
    ring: ni(new THREE.LatheGeometry([[0.86, -1], [0.97, -0.6], [1, 0], [0.97, 0.6], [0.86, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 20)),
    bell: ni(new THREE.LatheGeometry([[0.85, 0], [0.9, 0.35], [1.06, 0.75], [1.2, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 20)),
    pole: ni(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0)),
    wheel: ni(new THREE.TorusGeometry(1, 0.08, 3, 10)),
    tire: ni(new THREE.CylinderGeometry(1, 1, 1, 8, 1, false).rotateZ(Math.PI / 2)),
    kettle: ni(new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)),
    rock: ni(blob(4, 0.35, 0.07, 1.7)),
    bush: ni(blob(2, 0.6, 0.06, 4.2)),
    bulb: ni(new THREE.OctahedronGeometry(1, 0)),
  };
  return GEO;
}
// horizontal polygon cap (any simple polygon), world [x,z] points at y
function cap(A, P, y, col, up = true) {
  const tris = THREE.ShapeUtils.triangulateShape(P.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const n = [0, up ? 1 : -1, 0];
  for (const [i, j, k] of tris) { const a = [P[i][0], y, P[i][1]], b = [P[j][0], y, P[j][1]], c = [P[k][0], y, P[k][1]]; tri(A, a, b, c, n, [a[0], -a[2]], [b[0], -b[2]], [c[0], -c[2]], col); }
}
function walls(A, P, y0, y1, col, closed = true) {
  for (let i = 0; i < (closed ? P.length : P.length - 1); i++) {
    const a = P[i], b = P[(i + 1) % P.length]; poly(A, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], col, [-(b[1] - a[1]), 0, b[0] - a[0]]);
  }
}
// projecting band around P (belt course / cornice / water table)
function band(A, P, d, y0, y1, col) {
  const O = offsetPoly(P, d); walls(A, O, y0, y1, col);
  for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; poly(A, [[P[i][0], y1, P[i][1]], [P[j][0], y1, P[j][1]], [O[j][0], y1, O[j][1]], [O[i][0], y1, O[i][1]]], col, [0, 1, 0]); }
}
function insetOK(P, I) {
  if (area2(P) * area2(I) <= 0 || Math.abs(area2(I)) < 0.02 * Math.abs(area2(P))) return false;
  for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; if ((P[j][0] - P[i][0]) * (I[j][0] - I[i][0]) + (P[j][1] - P[i][1]) * (I[j][1] - I[i][1]) <= 0) return false; }
  return true;
}

// ------------------------------------------------------------------ textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// window atlas 2048 x 1024 (emissive at half resolution, same layout):
//   y    0..512  8 double-hung 6-over-6 sash cells 256 x 512: variants 0..3 lit (x 0..1024), 0..3 dark (x 1024..2048)
//                variants: 0 blind part-way down, 1 curtains, 2 open view of the room (lamp, poster), 3 blinds closed
//   y  512..896  4 Tudor leaded casement cells 256 x 384 (stone mullion + transom): 2 variants lit, 2 dark
//   y  512..640  x 1024.. transom lights 256 x 128 (lit, dark), x 1536 a lamp-glow cell 128 x 128
// Glass reads as glass: a room tone behind it, window treatments, sky / tree reflections and a sheen on top,
// white sash frames with a meeting rail and a heavier bottom rail. Lit cells glow through the treatments.
const WA_W = 2048, WA_H = 1024;
const waRect = (x, y, w, h, m = 2) => [(x + m) / WA_W, 1 - (y + h - m) / WA_H, (x + w - m) / WA_W, 1 - (y + m) / WA_H];
const sashUV = (v, lit) => waRect(((lit ? 0 : 4) + (v & 3)) * 256, 0, 256, 512);
const caseUV = (v, lit) => waRect(((lit ? 0 : 2) + (v & 1)) * 256, 512, 256, 384);
const TRANSOM = { lit: waRect(1024, 512, 256, 128), dim: waRect(1280, 512, 256, 128) };
const GLOWR = waRect(1536, 512, 128, 128, 16);
const GLOW = [(1536 + 64) / WA_W, 1 - (512 + 64) / WA_H]; // uv pin: lamps and string-light bulbs glow with the windows
function windowAtlas() {
  const W = WA_W, H = WA_H, c = canvas(W, H), g = c.getContext('2d'), e = canvas(W / 2, H / 2), eg = e.getContext('2d');
  eg.scale(0.5, 0.5);
  g.fillStyle = '#e9e5dc'; g.fillRect(0, 0, W, H); eg.fillStyle = '#000'; eg.fillRect(0, 0, W, H);
  const FABRIC = ['#e6dcc6', '#7a2b2b', '#2f3e5c', '#c4ad84', '#56643f', '#efeae0', '#8a6d9e', '#b8c4cf'];
  const POSTER = ['#c8a24a', '#9b1b30', '#2b5fae', '#3d6b3a', '#d9d2c0', '#5d2a8a'];
  const lg = (x0, y0, x1, y1, stops) => { const gr = g.createLinearGradient(x0, y0, x1, y1); for (const [t, col] of stops) gr.addColorStop(t, col); return gr; };
  const blob = (ctx2, x, y, rr, col) => { const gr = ctx2.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); ctx2.fillStyle = gr; ctx2.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); };
  // blinds: cream slats with shadow lines; in the emissive map they diffuse the room light
  const blinds = (x, y, w, h, lit, k) => {
    for (let yy = y; yy < y + h - 5; yy += 7) { g.fillStyle = '#ddd5c5'; g.fillRect(x, yy, w, 5); g.fillStyle = '#a39887'; g.fillRect(x, yy + 5, w, 2); }
    g.fillStyle = '#cfc6b4'; g.fillRect(x, y + h - 6, w, 6); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y + h, w, 3);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x + w * 0.5 - 1, y, 2, h); // lift cord
    if (lit) for (let yy = y; yy < y + h - 5; yy += 7) { eg.fillStyle = `rgba(255,214,160,${0.78 * k})`; eg.fillRect(x, yy, w, 5); eg.fillStyle = `rgba(150,105,60,${0.8 * k})`; eg.fillRect(x, yy + 5, w, 2); }
  };
  const drape = (x, y, w, h, col, lit, k) => {
    const cc = new THREE.Color(col), dk = '#' + cc.clone().multiplyScalar(0.55).getHexString(), lt = '#' + cc.clone().lerp(new THREE.Color('#ffffff'), 0.18).getHexString();
    const folds = Math.max(2, Math.round(w / 14)); const st = [];
    for (let i = 0; i <= folds * 2; i++) st.push([i / (folds * 2), i % 2 ? lt : dk]);
    g.fillStyle = lg(x, 0, x + w, 0, st); g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y, w, 5);
    if (lit) { const tr = cc.r + cc.g + cc.b > 1.9 ? 0.55 : 0.18; eg.fillStyle = `rgba(255,190,120,${tr * k})`; eg.fillRect(x, y, w, h); }
  };
  // room tone + treatment for one glazed opening (x,y,w,h); returns nothing, draws into both maps
  const interior = (x, y, w, h, v, lit, r) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); eg.save(); eg.beginPath(); eg.rect(x, y, w, h); eg.clip();
    const k = 0.75 + r() * 0.25;
    g.fillStyle = lg(0, y, 0, y + h, [[0, '#2c2723'], [0.5, v === 2 ? '#5a4e42' : '#463d35'], [0.8, '#352e29'], [1, '#221e1b']]); g.fillRect(x, y, w, h);
    if (lit) { // warm room light from a ceiling fixture
      eg.fillStyle = `rgb(${120 * k | 0},${78 * k | 0},${40 * k | 0})`; eg.fillRect(x, y, w, h);
      blob(eg, x + w * (0.3 + r() * 0.4), y + h * 0.12, h * 0.75, `rgba(255,${200 + 30 * r() | 0},140,${0.85 * k})`);
    }
    if (v === 2) { // open: back wall with a poster, a dresser / desk line, a table lamp
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y + h * 0.68, w, h * 0.32);
      g.fillStyle = '#3a2c22'; g.fillRect(x, y + h * 0.7, w, 6);
      const pw = w * (0.3 + r() * 0.15), px = x + w * (0.1 + r() * 0.4), py = y + h * (0.2 + r() * 0.1), ph = pw * 1.3;
      g.fillStyle = '#1f1a16'; g.fillRect(px, py, pw, ph); g.fillStyle = POSTER[(r() * POSTER.length) | 0]; g.fillRect(px + 4, py + 4, pw - 8, ph - 8);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(px + 8, py + ph * 0.35, pw - 16, 5);
      const lx = x + w * (r() < 0.5 ? 0.22 : 0.74), ly = y + h * 0.56;
      g.fillStyle = '#2a2420'; g.fillRect(lx - 2, ly, 4, h * 0.14);
      g.fillStyle = lit ? '#f4e3c0' : '#b9ad96'; g.beginPath(); g.moveTo(lx - 16, ly + 4); g.lineTo(lx + 16, ly + 4); g.lineTo(lx + 10, ly - 22); g.lineTo(lx - 10, ly - 22); g.fill();
      if (lit) { blob(eg, lx, ly - 8, 70, 'rgba(255,215,150,0.95)'); eg.fillStyle = '#ffe9c2'; eg.beginPath(); eg.moveTo(lx - 16, ly + 4); eg.lineTo(lx + 16, ly + 4); eg.lineTo(lx + 10, ly - 22); eg.lineTo(lx - 10, ly - 22); eg.fill(); }
    } else { // furniture silhouettes low in the room
      g.fillStyle = 'rgba(15,12,10,0.45)'; g.fillRect(x + w * r() * 0.4, y + h * 0.72, w * (0.3 + r() * 0.3), h * 0.28);
    }
    if (v === 0) blinds(x, y, w, h * (0.18 + r() * 0.3), lit, k);
    else if (v === 3) blinds(x, y, w, h * (0.8 + r() * 0.2), lit, k);
    else if (v === 1) {
      const col = FABRIC[(r() * FABRIC.length) | 0], dw = w * (0.2 + r() * 0.1);
      if (r() < 0.5) { g.fillStyle = 'rgba(240,236,226,0.35)'; g.fillRect(x, y, w, h); if (lit) { eg.fillStyle = `rgba(255,215,160,${0.45 * k})`; eg.fillRect(x, y, w, h); } } // sheers
      drape(x, y, dw, h, col, lit, k); drape(x + w - dw, y, dw, h, col, lit, k);
    }
    g.restore(); eg.restore();
  };
  // sky / tree reflection and sheen over a glazed area (diffuse only)
  const reflect = (x, y, w, h, r) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = lg(0, y, 0, y + h, [[0, 'rgba(206,220,232,0.5)'], [0.35, 'rgba(170,188,204,0.22)'], [0.62, 'rgba(120,135,150,0.06)'], [1, 'rgba(0,0,0,0)']]); g.fillRect(x, y, w, h);
    for (let i = 0; i < 5; i++) blob(g, x + r() * w, y + h * (0.25 + r() * 0.35), w * (0.25 + r() * 0.3), `rgba(38,52,36,${0.16 + r() * 0.12})`);
    const s0 = x + w * (0.1 + r() * 0.5);
    g.fillStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); g.moveTo(s0, y); g.lineTo(s0 + w * 0.35, y); g.lineTo(s0 - w * 0.25, y + h); g.lineTo(s0 - w * 0.6, y + h); g.fill();
    g.restore();
  };
  // white painted wood: both maps (emissive black)
  const wood = (x, y, w, h, col = '#f0ede6') => { g.fillStyle = col; g.fillRect(x, y, w, h); eg.fillStyle = '#000'; eg.fillRect(x, y, w, h); };
  const inShadow = (x, y, w, h) => { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x, y, w, 4); g.fillRect(x, y, 3, h); };
  // ---- double-hung sash cells
  const R = rng(77);
  for (let lit = 0; lit < 2; lit++) for (let v = 0; v < 4; v++) {
    const x0 = ((lit ? 0 : 4) + v) * 256, y0 = 0, cw = 256, ch = 512, r = rng(101 + v * 7 + lit * 3);
    const st = 14, head = 15, bot = 28, mr = 11;
    const gx = x0 + st, gw = cw - 2 * st, gy = y0 + head, gh = ch - head - bot, mid = gy + gh * 0.5;
    interior(gx, gy, gw, gh, v, !!lit, r);
    reflect(gx, gy, gw, gh, r);
    // frame: stiles, head, heavier bottom rail, meeting rail (upper sash bottom rail over the lower sash top rail)
    wood(x0, y0, st, ch); wood(x0 + cw - st, y0, st, ch); wood(x0, y0, cw, head); wood(x0, y0 + ch - bot, cw, bot);
    wood(gx, mid - mr, gw, mr + 2); wood(gx, mid + 1, gw, mr, '#e8e4db');
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(gx, mid + 1, gw, 1.5); g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(gx, mid + mr + 1, gw, 3);
    g.fillStyle = '#b89a5a'; g.fillRect(x0 + cw / 2 - 9, mid - 4, 18, 5); // sash lock
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x0, y0 + ch - bot, cw, 3); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x0, y0 + ch - 6, cw, 2);
    // muntins 6 over 6
    for (const [s0, s1] of [[gy, mid - mr], [mid + mr + 1, gy + gh]]) {
      inShadow(gx, s0, gw, s1 - s0);
      for (const f of [1 / 3, 2 / 3]) { wood(gx + gw * f - 2.5, s0, 5, s1 - s0); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(gx + gw * f + 2.5, s0, 1.5, s1 - s0); }
      const my = (s0 + s1) / 2; wood(gx, my - 2.5, gw, 5); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(gx, my + 2.5, gw, 1.5);
    }
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x0, y0, cw, 2); g.fillRect(x0, y0, 2, ch); g.fillRect(x0 + cw - 2, y0, 2, ch);
    void R;
  }
  // ---- Tudor leaded casements: stone mullion + transom, iron-framed leaves with diamond quarries
  for (let lit = 0; lit < 2; lit++) for (let v = 0; v < 2; v++) {
    const x0 = ((lit ? 0 : 2) + v) * 256, y0 = 512, cw = 256, ch = 384, r = rng(211 + v * 5 + lit * 3);
    const stone = '#cfc6b0', f = 8, mw = 20, ty = y0 + ch * 0.27;
    wood(x0, y0, cw, ch, stone);
    for (const [lx, lw] of [[x0 + f, (cw - 2 * f - mw) / 2], [x0 + cw / 2 + mw / 2, (cw - 2 * f - mw) / 2]]) {
      for (const [ly, lh] of [[y0 + f, ty - y0 - f - 7], [ty + 7, y0 + ch - f - ty - 7]]) {
        interior(lx, ly, lw, lh, v === 0 ? 1 : (lh > 150 ? 2 : 0), !!lit, r); reflect(lx, ly, lw, lh, r);
        g.save(); g.beginPath(); g.rect(lx, ly, lw, lh); g.clip(); g.strokeStyle = 'rgba(30,30,28,0.85)'; g.lineWidth = 1.6;
        for (let k = -lh; k < lw + lh; k += 17) { g.beginPath(); g.moveTo(lx + k, ly); g.lineTo(lx + k + lh * 0.62, ly + lh); g.moveTo(lx + k, ly); g.lineTo(lx + k - lh * 0.62, ly + lh); g.stroke(); }
        g.restore();
        g.strokeStyle = '#2a2a28'; g.lineWidth = 3; g.strokeRect(lx + 1.5, ly + 1.5, lw - 3, lh - 3); inShadow(lx + 3, ly + 3, lw - 6, lh - 6);
      }
    }
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(x0 + cw / 2 - mw / 2, y0, 3, ch); g.fillRect(x0, ty + 5, cw, 3);
  }
  // ---- transom lights over the front doors
  for (let lit = 0; lit < 2; lit++) {
    const x0 = 1024 + (lit ? 0 : 256), y0 = 512, cw = 256, ch = 128, r = rng(301 + lit), f = 10;
    interior(x0 + f, y0 + f, cw - 2 * f, ch - 2 * f, 2, !!lit, r); reflect(x0 + f, y0 + f, cw - 2 * f, ch - 2 * f, r);
    wood(x0, y0, cw, f); wood(x0, y0 + ch - f, cw, f); wood(x0, y0, f, ch); wood(x0 + cw - f, y0, f, ch);
    for (let k = 1; k < 5; k++) wood(x0 + f + (cw - 2 * f) * k / 5 - 2, y0 + f, 4, ch - 2 * f);
    inShadow(x0 + f, y0 + f, cw - 2 * f, ch - 2 * f);
  }
  // ---- lamp glow cell (porch lanterns, string-light bulbs)
  g.fillStyle = '#fff1d6'; g.fillRect(1536, 512, 128, 128); eg.fillStyle = '#ffd8a0'; eg.fillRect(1536, 512, 128, 128);
  const t = (cv) => { const x = new THREE.CanvasTexture(cv); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; };
  return { map: t(c), emi: t(e) };
}

// decal atlas 2048 x 1024: letters in 8 x 6 cells of 256 x 128 (2:1), banners 8 x 2 cells of 256 x 64 below,
// flags 16 x 2 cells of 128 x 64 at the bottom
const AW = 2048, AH = 1024, MAX_LET = 48, MAX_FLAGS = 32;
const rectUV = (x, y, w, h) => [(x + 1) / AW, 1 - (y + h - 1) / AH, (x + w - 1) / AW, 1 - (y + 1) / AH];
const letterUV = (i) => rectUV((i % 8) * 256, ((i / 8) | 0) * 128, 256, 128);
const bannerUV = (k) => rectUV((k % 8) * 256, 768 + ((k / 8) | 0) * 64, 256, 64);
const flagUV = (k) => rectUV((k % 16) * 128, 896 + ((k / 16) | 0) * 64, 128, 64);
// shutter cells (unused banner slots, x 1536..2048, y 768..896): drawn lying on their side, 512 px along the height
const SHUT_UV = [rectUV(1536, 768, 512, 64), rectUV(1536, 832, 512, 64)];
function decalAtlas(letters, flags) {
  const c = canvas(AW, AH), g = c.getContext('2d'); g.clearRect(0, 0, AW, AH);
  const fit = (txt, maxW, px, font) => { let s = px; g.font = `bold ${s}px ${font}`; while (g.measureText(txt).width > maxW && s > 10) { s -= 2; g.font = `bold ${s}px ${font}`; } return s; };
  const serif = '"Times New Roman", "Noto Serif", Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  letters.forEach((txt, i) => {
    const x = (i % 8) * 256, y = ((i / 8) | 0) * 128;
    try { g.letterSpacing = txt.length <= 3 ? '10px' : '4px'; } catch { /* old canvas */ }
    fit(txt, 238, 112, serif);
    g.lineWidth = 7; g.strokeStyle = '#8a8a8a'; g.strokeText(txt, x + 128, y + 68); g.fillStyle = '#ffffff'; g.fillText(txt, x + 128, y + 68);
  });
  try { g.letterSpacing = '0px'; } catch { /* */ }
  BANNERS.forEach((txt, k) => {
    const x = (k % 8) * 256, y = 768 + ((k / 8) | 0) * 64; const r = rng(31 + k);
    g.fillStyle = '#f4f1ea'; g.beginPath(); g.moveTo(x + 2, y + 3); g.quadraticCurveTo(x + 128, y + 9, x + 254, y + 3); g.lineTo(x + 252, y + 61); g.quadraticCurveTo(x + 128, y + 55, x + 4, y + 61); g.fill();
    for (let n = 0; n < 40; n++) { g.fillStyle = `rgba(120,110,90,${0.05 * r()})`; g.fillRect(x + r() * 250, y + r() * 60, 6, 2); }
    fit(txt, 230, 40, 'Impact, "Arial Black", sans-serif');
    g.fillStyle = ['#1b1b1b', '#b08d2e', '#1b1b1b', '#b08d2e', '#9b1b1b', '#1b1b1b'][k]; g.fillText(txt, x + 128, y + 33);
  });
  // painted wood shutters, greyscale (tinted by the vertex colour): 0 louvered top and bottom, 1 louvers over a raised panel
  for (let i = 0; i < 2; i++) {
    g.save(); g.translate(1536, 768 + i * 64);
    const R = (h0, u0, dh, du, col) => { g.fillStyle = col; g.fillRect(h0, u0, dh, du); }; // h along the height (0 = bottom), u across
    R(0, 0, 512, 64, '#bdbdbd');
    const louvers = (h0, h1) => {
      R(h0, 7, h1 - h0, 50, '#303030');
      for (let h = h0 + 2; h < h1 - 6; h += 9) { const gr = g.createLinearGradient(h, 0, h + 8, 0); gr.addColorStop(0, '#5a5a5a'); gr.addColorStop(0.5, '#c4c4c4'); gr.addColorStop(1, '#f6f6f6'); g.fillStyle = gr; g.fillRect(h, 8, 8, 48); }
      R(h0, 7, 2, 50, '#4a4a4a'); R(h0, 55, h1 - h0, 2, '#9a9a9a');
    };
    const panel = (h0, h1) => { R(h0, 7, h1 - h0, 50, '#a8a8a8'); R(h0 + 6, 14, h1 - h0 - 12, 36, '#dcdcdc'); R(h0 + 6, 14, h1 - h0 - 12, 3, '#f4f4f4'); R(h0 + 6, 47, h1 - h0 - 12, 3, '#9a9a9a'); R(h0 + 6, 14, 3, 36, '#f0f0f0'); R(h1 - 9, 14, 3, 36, '#a0a0a0'); };
    if (i === 0) { louvers(16, 238); louvers(252, 498); } else { panel(16, 196); louvers(210, 498); }
    R(0, 0, 512, 2, '#9a9a9a'); R(0, 62, 512, 2, '#7a7a7a'); R(0, 0, 3, 64, '#8a8a8a'); R(509, 0, 3, 64, '#f2f2f2');
    for (const h of [56, 452]) { R(h, 36, 9, 28, '#3a3a3a'); R(h + 2, 50, 5, 5, '#7a7a7a'); } // hinge straps on the window-side stile
    g.restore();
  }
  flags.forEach((f, k) => {
    const x = (k % 16) * 128, y = 896 + ((k / 16) | 0) * 64;
    g.fillStyle = f.c0; g.fillRect(x + 1, y + 1, 126, 62); g.fillStyle = f.c1; g.fillRect(x + 1, y + 50, 126, 6);
    fit(f.txt, 112, 36, serif); g.fillStyle = f.c1; g.fillText(f.txt, x + 64, y + 28);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ------------------------------------------------------------------ spatial helpers (roads / buildings)
function makeIndex(data) {
  const CELL = 50, segs = new Map(), blds = new Map();
  const key = (i, j) => i * 100003 + j;
  const VEH = new Set(['residential', 'tertiary', 'secondary', 'primary', 'unclassified', 'living_street', 'tertiary_link', 'secondary_link']);
  const allSegs = [];
  for (const r of data.roads || []) {
    const p = r.p; for (let i = 0; i + 3 < p.length; i += 2) {
      const s = { ax: p[i], az: p[i + 1], bx: p[i + 2], bz: p[i + 3], w: r.w || 6, veh: VEH.has(r.t), drive: VEH.has(r.t) || r.t === 'service' };
      allSegs.push(s);
      const i0 = Math.floor(Math.min(s.ax, s.bx) / CELL), i1 = Math.floor(Math.max(s.ax, s.bx) / CELL), j0 = Math.floor(Math.min(s.az, s.bz) / CELL), j1 = Math.floor(Math.max(s.az, s.bz) / CELL);
      for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) { const k = key(a, b); if (!segs.has(k)) segs.set(k, []); segs.get(k).push(s); }
    }
  }
  for (const b of data.buildings || []) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; const P = [];
    for (let i = 0; i < b.p.length; i += 2) { const x = b.p[i], z = b.p[i + 1]; P.push([x, z]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const o = { P, x0, x1, z0, z1, b };
    for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++) for (let c = Math.floor(z0 / CELL); c <= Math.floor(z1 / CELL); c++) { const k = key(a, c); if (!blds.has(k)) blds.set(k, []); blds.get(k).push(o); }
  }
  const trees = new Map(); // yard props keep clear of trunks (including infill trees added by world/infill.js)
  { const T = data.trees || []; for (let i = 0; i < T.length; i += 2) { const k = key(Math.floor(T[i] / CELL), Math.floor(T[i + 1] / CELL)); if (!trees.has(k)) trees.set(k, []); trees.get(k).push(T[i], T[i + 1]); } }
  const segDist = (s, x, z) => { const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1e-9; const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2)); const px = s.ax + t * dx, pz = s.az + t * dz; return [Math.hypot(x - px, z - pz), px, pz]; };
  return {
    nearestRoad(x, z, maxR = 120) { // vehicle roads only
      let best = null, bd = Infinity;
      const r = Math.ceil(maxR / CELL), ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
      for (let a = ci - r; a <= ci + r; a++) for (let b = cj - r; b <= cj + r; b++) for (const s of segs.get(key(a, b)) || []) {
        if (!s.veh) continue; const [d, px, pz] = segDist(s, x, z); if (d < bd) { bd = d; best = { d, x: px, z: pz, w: s.w }; }
      }
      return best;
    },
    // distance along a ray (x,z)+(nx,nz)*t to the first drivable road (vehicle or service), or null
    roadHit(x, z, nx, nz, maxD = 40) {
      for (let t = 1; t <= maxD; t += 1.5) {
        const px = x + nx * t, pz = z + nz * t, ci = Math.floor(px / CELL), cj = Math.floor(pz / CELL);
        for (const s of segs.get(key(ci, cj)) || []) if (s.drive && segDist(s, px, pz)[0] < s.w / 2) return { d: t, w: s.w };
      }
      return null;
    },
    // does the ray hit another building within maxD?
    bldHit(x, z, nx, nz, maxD, self) {
      for (let t = 1.5; t <= maxD; t += 1.5) {
        const px = x + nx * t, pz = z + nz * t, ci = Math.floor(px / CELL), cj = Math.floor(pz / CELL);
        for (const o of blds.get(key(ci, cj)) || []) {
          if (o.b === self || px < o.x0 || px > o.x1 || pz < o.z0 || pz > o.z1) continue;
          if (pointInPoly(o.P, px, pz)) return t;
        }
      }
      return 0;
    },
    // is a disc (x,z,r) clear of buildings (other than `self`) and roads/paths?
    free(x, z, r, self) {
      const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
      for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) {
        for (const s of segs.get(key(a, b)) || []) if (segDist(s, x, z)[0] < s.w / 2 + r) return false;
        const tr = trees.get(key(a, b)); if (tr) for (let i = 0; i < tr.length; i += 2) if ((tr[i] - x) ** 2 + (tr[i + 1] - z) ** 2 < (r + 1.1) ** 2) return false;
        for (const o of blds.get(key(a, b)) || []) {
          if (x < o.x0 - r || x > o.x1 + r || z < o.z0 - r || z > o.z1 + r) continue;
          if (o.b === self) { if (pointInPoly(o.P, x, z)) return false; continue; }
          if (pointInPoly(o.P, x, z) || pointInPoly(o.P, x + r, z) || pointInPoly(o.P, x - r, z) || pointInPoly(o.P, x, z + r) || pointInPoly(o.P, x, z - r)) return false;
        }
      }
      return true;
    },
  };
}

// ------------------------------------------------------------------ build
export function build(ctx) {
  const list = (ctx.data.buildings || []).filter((b) => b.lm === 'greek' && b.p && b.p.length >= 6);
  greekSpots.length = 0; ctx.greekSpots = greekSpots;
  if (!list.length) return null;
  const SM = getMats(ctx);
  const group = new THREE.Group(); group.name = 'Greek houses';
  const NEAR_D = ctx.quality?.detail === 'low' ? 130 : NEAR_D_DEFAULT;
  const IDX = makeIndex(ctx.data);
  const G = baseGeos();

  // ---- clusters (greedy, ~170 m)
  const cents = list.map((b) => { let x = 0, z = 0; const n = b.p.length / 2; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; z += b.p[i + 1]; } return [x / n, z / n]; });
  const clusters = []; const clOf = [];
  list.forEach((b, i) => {
    let best = -1, bd = 170;
    clusters.forEach((c, k) => { const d = Math.hypot(cents[i][0] - c.sx / c.n, cents[i][1] - c.sz / c.n); if (d < bd) { bd = d; best = k; } });
    if (best < 0 && clusters.length < MAX_CL) { clusters.push({ sx: 0, sz: 0, n: 0, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, acc: {}, group: null }); best = clusters.length - 1; }
    if (best < 0) best = clusters.reduce((bk, c, k) => (Math.hypot(cents[i][0] - c.sx / c.n, cents[i][1] - c.sz / c.n) < Math.hypot(cents[i][0] - clusters[bk].sx / clusters[bk].n, cents[i][1] - clusters[bk].sz / clusters[bk].n) ? k : bk), 0);
    const c = clusters[best]; c.sx += cents[i][0]; c.sz += cents[i][1]; c.n++; clOf.push(best);
  });
  const KEYS = ['wall', 'roof', 'paint', 'win', 'decal'];
  clusters.forEach((c) => { for (const k of KEYS) c.acc[k] = new Acc(null, k === 'paint' ? paintKind : k === 'roof' ? roofKind : null); });
  const FAR = { wall: new Acc(0), roof: new Acc(0, roofKind), win: new Acc(0) }; // global far level, aCl = cluster id

  // ---- per-house plan (style, flags) before the atlas is drawn
  const plans = list.map((b, i) => {
    const h = hashStr(b.n || 'house' + i); const r = rng(h);
    const g = b.g || b.n || '';
    const westCluster = cents[i][0] < -700; // David Ross Rd / Hilltop / Tower Dr houses are 1950s-60s
    let style = b.gs;
    if (!style) { const x = r(); style = westCluster ? (x < 0.45 ? 'colonial' : x < 0.85 ? 'modern' : 'georgian') : (x < 0.5 ? 'georgian' : x < 0.68 ? 'colonial' : x < 0.86 ? 'tudor' : 'modern'); }
    const cc = CHAPTER[g] || [['#1e4f9c', '#b0102a', '#1f6b3a', '#5d2a8a', '#7a1f2b'][h % 5], '#d4af37'];
    return { b, i, h, r, g, style, cc, flag: r() < 0.45, sign: r(), couch: r() < 0.5, banner: r() < 0.45, cornhole: r() < 0.4, grill: r() < 0.4, lights: r() < 0.35, bikes: r() < 0.3, volley: r() < 0.22, cart: false, flagIdx: -1 };
  });
  // two golf carts on the biggest lots
  const footArea = (b) => { let s = 0; for (let i = 0; i < b.p.length; i += 2) { const j = (i + 2) % b.p.length; s += b.p[i] * b.p[j + 1] - b.p[j] * b.p[i + 1]; } return Math.abs(s) / 2; };
  [...plans].sort((a, c) => footArea(c.b) - footArea(a.b)).slice(0, 2).forEach((p) => { p.cart = true; });
  if (plans.length > MAX_LET) plans.length = MAX_LET; // atlas capacity
  const letters = plans.map((p) => p.g);
  const flags = [];
  for (const p of plans) if (p.flag && flags.length < MAX_FLAGS) { p.flagIdx = flags.length; flags.push({ txt: p.g.length > 4 ? p.g.slice(0, 1) : p.g, c0: p.cc[0], c1: p.cc[1] }); }
  const LUV = letterUV, BUV = bannerUV, FUV = flagUV;

  // ---- materials (vertex-colour tinted, shared across all houses)
  const watlas = windowAtlas();
  const datlas = decalAtlas(letters, flags);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  // Photo-scanned CC0 sets (js/world/photo.js) replace the procedural maps once loaded (PH.<set>.on = 1); until then,
  // and in the headless harness, the procedural look stays. One photo set per fragment (branch on a uniform / the
  // per-vertex surface id): colour always, + packed roughness/AO and normal on high (PHQ) = at most 3 samples.
  loadPhotoTextures(ctx);
  const uNear = { value: new Float32Array(MAX_CL) };
  const MAT = {
    wall: photoMat(ctx, std({ map: SM.brick.map, normalMap: SM.brick.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.9, vertexColors: true }), 'wall', { wash: 0.8 }),
    roof: photoMat(ctx, std({ map: SM.slate.map, normalMap: SM.slate.normalMap, roughness: 0.8, metalness: 0.04, vertexColors: true }), 'roof', {}),
    paint: photoMat(ctx, std({ color: '#ffffff', roughness: 0.66, vertexColors: true }), 'paint', { wash: 0.35 }),
    win: nightMat(std({ map: watlas.map, emissiveMap: watlas.emi, emissive: new THREE.Color('#ffffff'), roughness: 0.12, metalness: 0.25 }), 0, 1.3),
    decal: weatherize(ctx, std({ map: datlas, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.15, vertexColors: true }), { wash: 0.9, snow: 0 }),
  };
  MAT.decal.customProgramCacheKey = () => 'greekDecal';
  // far materials: same look (photo colour only), vertices of near clusters collapsed in the vertex shader
  const FMAT = {
    wall: photoMat(ctx, std({ map: SM.brick.map, roughness: 0.9, vertexColors: true }), 'wall', { wash: 0.8 }, uNear),
    roof: photoMat(ctx, std({ map: SM.slate.map, roughness: 0.8, vertexColors: true }), 'roof', {}, uNear),
    win: photoMat(ctx, nightMat(std({ map: watlas.map, emissiveMap: watlas.emi, emissive: new THREE.Color('#ffffff'), roughness: 0.15 }), 0, 1.3), 'none', null, uNear),
  };

  // ---- build each house
  let nearTot = 0;
  for (const pl of plans) {
    const c = clusters[clOf[pl.i]], A = c.acc, cl = clOf[pl.i];
    FAR.wall.cl = FAR.roof.cl = FAR.win.cl = cl;
    const t0 = KEYS.reduce((s, k) => s + A[k].tris, 0);
    house(ctx, pl, A, FAR, IDX, G, { LUV, BUV, FUV }, c);
    const t1 = KEYS.reduce((s, k) => s + A[k].tris, 0);
    stats.maxNearTris = Math.max(stats.maxNearTris, t1 - t0); nearTot += t1 - t0;
  }
  stats.houses = plans.length; stats.avgNearTris = Math.round(nearTot / plans.length); stats.clusters = clusters.length;
  // fast-travel anchor ("Greek houses"): stand on Waldron St in front of a chapter house, facing it.
  // main.js travelTo(id) uses landmarks[id].approach, so the 'greek' destination needs only a menu entry.
  {
    const s = greekSpots.find((q) => q.kind === 'porch' && q.house === 'Delta Gamma') || greekSpots.find((q) => q.kind === 'porch');
    if (s && ctx.data.landmarks && !ctx.data.landmarks.greek) {
      const ox = Math.sin(s.ry), oz = Math.cos(s.ry), x = s.x + ox * 24, z = s.z + oz * 24;
      ctx.data.landmarks.greek = { x: s.x, z: s.z, n: 'Greek houses', approach: { x: +x.toFixed(1), z: +z.toFixed(1), yaw: +s.ry.toFixed(3) } };
    }
  }

  // ---- meshes
  const NOCAST = new Set(['win', 'decal']);
  for (const c of clusters) {
    const cg = new THREE.Group(); cg.name = 'Greek cluster'; cg.visible = false;
    for (const k of KEYS) {
      if (!c.acc[k].tris) continue;
      const m = new THREE.Mesh(c.acc[k].geometry(), MAT[k]); m.name = 'greek-' + k;
      m.castShadow = !NOCAST.has(k); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      cg.add(m);
      const bb = m.geometry.boundingBox; c.x0 = Math.min(c.x0, bb.min.x); c.x1 = Math.max(c.x1, bb.max.x); c.z0 = Math.min(c.z0, bb.min.z); c.z1 = Math.max(c.z1, bb.max.z);
    }
    c.acc = null; c.group = cg; group.add(cg);
  }
  for (const k of ['wall', 'roof', 'win']) {
    if (!FAR[k].tris) continue;
    const m = new THREE.Mesh(FAR[k].geometry(), FMAT[k]); m.name = 'greek-far-' + k;
    m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.frustumCulled = false;
    stats.farTris += FAR[k].tris; group.add(m);
  }
  group.userData.houses = plans.map((p) => ({ name: p.b.n, letters: p.g, style: p.style, sorority: !!p.b.sorority }));
  group.updateMatrixWorld(true);
  ctx.scene.add(group);

  // ---- per-frame: near/far switch per cluster (no allocation)
  const nearArr = uNear.value;
  function update(dt, env) {
    updateNight(ctx);
    const p = env?.player; if (!p) return;
    for (let k = 0; k < clusters.length; k++) {
      const c = clusters[k];
      const dx = p.x < c.x0 ? c.x0 - p.x : p.x > c.x1 ? p.x - c.x1 : 0, dz = p.z < c.z0 ? c.z0 - p.z : p.z > c.z1 ? p.z - c.z1 : 0;
      const near = dx * dx + dz * dz < NEAR_D * NEAR_D;
      c.group.visible = near; nearArr[k] = near ? 1 : 0;
    }
  }
  update(0, ctx.env);
  return { group, update };
}

// ------------------------------------------------------------------ which side is the front
// front = the long side facing the street, unless another building fills that front yard (then the clear long
// side, preferring one with its own access lane / parking straight ahead)
function pickFront(P, E0, cx, cz, b, IDX) {
  const road = IDX.nearestRoad(cx, cz, 150);
  let dir = road ? [road.x - cx, road.z - cz] : [0, 1]; const dl = Math.hypot(dir[0], dir[1]) || 1; dir = [dir[0] / dl, dir[1] / dl];
  let fe = null, fs = -Infinity;
  // front = the long side facing the street, unless another building fills that front yard; a side with a
  // drive or service road straight ahead (its own parking / access lane) is a good front too
  let feRoad = null;
  const rayInfo = (e) => {
    let blocked = 0, hit = null;
    for (const f of [0.25, 0.5, 0.75]) {
      const ox = e.a[0] + e.d[0] * e.len * f + e.n[0] * 0.3, oz = e.a[1] + e.d[1] * e.len * f + e.n[1] * 0.3;
      if (IDX.bldHit(ox, oz, e.n[0], e.n[1], 16, b)) blocked++;
      if (f === 0.5) hit = IDX.roadHit(ox, oz, e.n[0], e.n[1], 30);
    }
    return { blocked, hit: hit && hit.d > 4 ? hit : null };
  };
  for (const e of E0) { if (e.len < 4) continue; const dt = e.n[0] * dir[0] + e.n[1] * dir[1]; const s = dt * Math.sqrt(e.len) + (dt > 0.35 ? 2 : 0); if (s > fs) { fs = s; fe = e; } }
  if (fe && rayInfo(fe).blocked >= 2) {
    // another house fills the street-side front yard (a back row of houses): use the clear long side,
    // preferring one with its own access lane / parking in front
    const maxL = Math.max(...E0.map((e) => e.len)); let alt = null, as = -Infinity, aRoad = null;
    for (const e of E0) {
      if (e === fe || e.len < Math.max(4, 0.55 * maxL)) continue;
      const ri = rayInfo(e); if (ri.blocked >= 2) continue;
      const dt = e.n[0] * dir[0] + e.n[1] * dir[1], sl = Math.sqrt(e.len);
      const s = dt * sl * 0.5 + (ri.hit ? 1.5 * sl : 0) - ri.blocked * 0.5 * sl;
      if (s > as) { as = s; alt = e; aRoad = ri.hit; }
    }
    if (alt) { fe = alt; feRoad = aRoad; }
  }
  if (!fe) fe = E0.reduce((a, e) => (e.len > a.len ? e : a), E0[0]);
  if (fe.len < 7) { // a facade stepped into short pieces: the entrance is the piece at its middle that steps forward
    const row = E0.map((e) => { const x = (p) => (p[0] - fe.a[0]) * fe.d[0] + (p[1] - fe.a[1]) * fe.d[1]; const s0 = x(e.a); return { e, s0, s1: s0 + e.len, off: (e.a[0] - fe.a[0]) * fe.n[0] + (e.a[1] - fe.a[1]) * fe.n[1] }; })
      .filter((r) => r.e.n[0] * fe.n[0] + r.e.n[1] * fe.n[1] > 0.98 && Math.abs(r.off) < 1.6);
    const mid = (Math.min(...row.map((r) => r.s0)) + Math.max(...row.map((r) => r.s1))) / 2;
    const m = row.find((r) => r.s0 < mid && r.s1 > mid && r.off > 0.3 && r.e.len > 3); if (m) fe = m.e;
  }
  return { road, fe, feRoad, dir };
}
const porticoW = (len) => Math.min(14, Math.max(8.5, len * 0.5));
/** Where the door sits along the front edge: under the footprint's centre, or, when a wing steps forward at one end
 *  (L-shaped houses), in the middle of the free wall so a full-width portico stands clear of it. */
function doorOn(P, fe, sC) {
  const L = fe.len; if (L < 5) return L / 2;
  const wing = (s) => [0.8, 2.5].some((o) => pointInPoly(P, fe.a[0] + fe.d[0] * s + fe.n[0] * o, fe.a[1] + fe.d[1] * s + fe.n[1] * o));
  const need = Math.min(L / 2, porticoW(L) / 2 + 1.2), s = Math.max(2.4, Math.min(L - 2.4, sC));
  return (wing(-0.8) && s < need) || (wing(L + 0.8) && s > L - need) ? L / 2 : s;
}
/** Front edge + door position of every Greek house, for other modules (foundation planting keeps the porch clear). */
export function greekFronts(data) {
  const IDX = makeIndex(data), out = new Map();
  for (const b of data.buildings || []) {
    if (b.lm !== 'greek' || !b.p || b.p.length < 6) continue;
    let P = []; for (let i = 0; i < b.p.length; i += 2) P.push([b.p[i], b.p[i + 1]]);
    P = orientOut(cleanPoly(P, 0.5)); if (P.length < 3) continue;
    let cx = 0, cz = 0; for (const p of P) { cx += p[0]; cz += p[1]; } cx /= P.length; cz /= P.length;
    const E0 = edgesOf(P), { fe } = pickFront(P, E0, cx, cz, b, IDX);
    const sC = (cx - fe.a[0]) * fe.d[0] + (cz - fe.a[1]) * fe.d[1];
    const sDoor = doorOn(P, fe, sC);
    out.set(b, { a: fe.a, d: fe.d, n: fe.n, len: fe.len, door: [fe.a[0] + fe.d[0] * sDoor, fe.a[1] + fe.d[1] * sDoor] });
  }
  return out;
}

// ------------------------------------------------------------------ one chapter house
function house(ctx, pl, A, FAR, IDX, G, UV, cluster) {
  const { b, r, style, cc } = pl;
  let P = []; for (let i = 0; i < b.p.length; i += 2) P.push([b.p[i], b.p[i + 1]]);
  P = orientOut(cleanPoly(P, 0.5)); if (P.length < 3) return;
  const area = Math.abs(area2(P)) / 2; let per = 0; for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; per += Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]); }
  let cx = 0, cz = 0; for (const p of P) { cx += p[0]; cz += p[1]; } cx /= P.length; cz /= P.length;
  const E0 = edgesOf(P);
  const { road, fe, feRoad, dir } = pickFront(P, E0, cx, cz, b, IDX);
  // footprint extents in the front frame
  let minU = Infinity, maxU = -Infinity, minN = 0;
  for (const p of P) { const lu = (p[0] - fe.a[0]) * fe.d[0] + (p[1] - fe.a[1]) * fe.d[1], ln = (p[0] - fe.a[0]) * fe.n[0] + (p[1] - fe.a[1]) * fe.n[1]; minU = Math.min(minU, lu); maxU = Math.max(maxU, lu); minN = Math.min(minN, ln); }
  const depthN = -minN, minSide = Math.min(maxU - minU, depthN);
  // door on the front edge, under the footprint's centre
  const sC = (cx - fe.a[0]) * fe.d[0] + (cz - fe.a[1]) * fe.d[1];
  const sDoor = doorOn(P, fe, sC);
  const Fd = frame(fe.a[0] + fe.d[0] * sDoor, fe.a[1] + fe.d[1] * sDoor, fe.d);

  // ---- heights & roof
  const S = style;
  const flat = S === 'modern' && (pl.h & 1) === 0;
  const pitch = (S === 'tudor' ? 50 : S === 'modern' ? 16 : 30) * Math.PI / 180, tp = Math.tan(pitch);
  const oh = S === 'tudor' ? 0.35 : S === 'modern' ? 0.7 : 0.45;
  let d = Math.min(0.48 * minSide, 0.65 * (2 * area / per), S === 'tudor' ? 6.5 : 7.5), I = null;
  for (let k = 0; k < 4 && !flat; k++) { const t = offsetPoly(P, -d); if (insetOK(P, t)) { I = t; break; } d *= 0.6; }
  const hasRoof = !!I && d > 1.2;
  let rise = hasRoof ? (d + oh) * tp : 0;
  const h = Math.max(7, Math.min(20, b.h || 10));
  const base = 0.55;
  let E = Math.max(6.2, Math.min(11.6, h - (hasRoof ? rise * 0.85 : 0.8)));
  const nSt = E < 7.7 ? 2 : 3; const fh = (E - base) / nSt;
  const top = hasRoof ? E + rise : E + 0.8;

  // ---- palette
  const brick = BRICKS[S === 'modern' ? 3 + (pl.h % 2) : pl.h % 3];
  const roofC = b.n === 'Sigma Phi Epsilon' ? TILE_RED /* red tile roof (chapter facility page) */ : S === 'tudor' ? ROOFS[2] : ROOFS[pl.h % ROOFS.length];
  const trim = S === 'tudor' ? LIME : S === 'modern' ? BRONZE : TRIM_W;
  const shutter = SHUTTERS[(pl.h >>> 3) % SHUTTERS.length], door = DOORS[(pl.h >>> 5) % DOORS.length];
  const lc = (S === 'tudor' || S === 'modern') ? lin('#e8d9a6') : (pl.h & 4 ? lin('#d9b44a') : TRIM_W); // letter colour
  const shadowC = [0.03, 0.03, 0.03];

  // ---- walls, bands, cornice, roof
  // near walls are emitted after the windows / door so their openings can be cut (wallsCut); far walls stay solid
  const holes = new Map(); walls(FAR.wall, P, 0, E, brick);
  band(A.paint, P, 0.06, 0, base - 0.02, S === 'modern' ? CONC : STONE); // water table, just under the ground-floor sill line
  if (S === 'georgian' || S === 'colonial') for (let k = 1; k < nSt; k++) band(A.paint, P, 0.04, base + k * fh - 0.1, base + k * fh + 0.12, LIME);
  if (hasRoof) {
    const O = offsetPoly(P, oh), yT = E + rise;
    for (let i = 0; i < P.length; i++) {
      const j = (i + 1) % P.length; const q = [[O[i][0], E, O[i][1]], [O[j][0], E, O[j][1]], [I[j][0], yT, I[j][1]], [I[i][0], yT, I[i][1]]];
      poly(A.roof, q, roofC, [0, 1, 0]); poly(FAR.roof, q, roofC, [0, 1, 0]);
      poly(A.paint, [[P[i][0], E, P[i][1]], [P[j][0], E, P[j][1]], [O[j][0], E, O[j][1]], [O[i][0], E, O[i][1]]], S === 'tudor' ? TIMBER : trim, [0, -1, 0]);
    }
    cap(A.roof, I, yT, roofC); cap(FAR.roof, I, yT, roofC);
    if (S === 'georgian' || S === 'colonial') band(A.paint, P, 0.22, E - 0.42, E, TRIM_W); // white box cornice
    else walls(A.paint, O, E - 0.25, E, S === 'tudor' ? TIMBER : trim); // fascia
  } else { // flat roof with parapet + coping
    const Iq = offsetPoly(P, -0.3);
    walls(A.wall, P, E, top, brick); walls(FAR.wall, P, E, top, brick);
    walls(A.wall, Iq.slice().reverse(), E, top, brick);
    band(A.paint, P, 0.08, top - 0.02, top + 0.12, CONC);
    cap(A.roof, P, E + 0.02, FLAT_RF); cap(FAR.roof, P, top, FLAT_RF);
  }
  // chimneys at the ends of the roof
  if (hasRoof && S !== 'modern') {
    const IU = I.map((p) => (p[0] - fe.a[0]) * fe.d[0] + (p[1] - fe.a[1]) * fe.d[1]);
    for (const k of [IU.indexOf(Math.min(...IU)), IU.indexOf(Math.max(...IU))]) {
      if ((pl.h >>> (k + 2)) % 3 === 0) continue;
      const p = I[k]; const ch = top + (S === 'tudor' ? 2.0 : 1.2) - E; const Fc = frame(p[0], p[1], fe.d);
      boxF(A.wall, Fc, 0, E + ch / 2, 0, 1.1, ch, 0.7, brick, 2); boxF(A.paint, Fc, 0, E + ch + 0.08, 0, 1.3, 0.16, 0.9, STONE, 2);
      if (S === 'tudor') for (const ox of [-0.25, 0.25]) geoF(A.paint, Fc, G.pole, ox, E + ch + 0.16, 0, lin('#a0533a'), 0.13, 0.5, 0.13);
    }
  }

  // ---- front features
  const FL = fe.len, side = (s) => s - sDoor; // local x of a front position
  let porchD = 0, porchH = base, porchW = 0, lettersY = 0, lettersW = 3.2, lettersZ = 0.07, lettersF = Fd;
  const skip = []; // [x0, x1, storeyFrom, storeyTo] on the front edge in Fd-local x
  const gables = []; // tudor projecting bays [x0, x1]
  const cols = []; let colGap = 0;
  const roofTop = (t) => E + (t + oh) * tp; // main roof height at depth t behind the wall line
  if (S === 'colonial') {
    const bk = FL < 9 ? 1.4 : 0; // short centre bay: carry the porch floor and entablature back to the walls either side
    porchW = porticoW(FL); porchD = 3.6;
    // L-shaped houses: keep the portico out of the projecting wing beside it
    const inWing = (w) => [-1, 1].some((sx) => [0.4, 1.4, 2.4, porchD + 0.3].some((z) => { const p = W3(Fd, sx * (w / 2 + 0.6), 0, z); return pointInPoly(P, p[0], p[2]); }));
    while (porchW > 7 && inWing(porchW)) porchW -= 0.5;
    const n = porchW > 12.5 ? 6 : 4, ch = E - 0.8 - base, cr = Math.max(0.32, Math.min(0.5, ch / 19)), cz0 = porchD - 0.68; // shafts about nine diameters tall
    colGap = (porchW - 2.6 * cr) / (n - 1);
    boxF(A.paint, Fd, 0, base / 2, (porchD - bk) / 2, porchW + 0.6, base, porchD + bk, STONE, 1);
    for (let k = 0; k < n; k++) {
      const x = -porchW / 2 + 1.3 * cr + k * colGap;
      // plinth, two base rings, tapered shaft, necking ring, flared capital, square abacus
      boxF(A.paint, Fd, x, base + 0.1, cz0, 2.6 * cr, 0.2, 2.6 * cr, TRIM_W, 3);
      geoF(A.paint, Fd, G.ring, x, base + 0.29, cz0, TRIM_W, 1.27 * cr, 0.1, 1.27 * cr); geoF(A.paint, Fd, G.ring, x, base + 0.44, cz0, TRIM_W, 1.17 * cr, 0.07, 1.17 * cr);
      geoF(A.paint, Fd, G.shaft, x, base + 0.48, cz0, TRIM_W, cr, ch - 0.98, cr);
      geoF(A.paint, Fd, G.ring, x, base + ch - 0.72, cz0, TRIM_W, 0.93 * cr, 0.04, 0.93 * cr); geoF(A.paint, Fd, G.bell, x, base + ch - 0.52, cz0, TRIM_W, cr, 0.32, cr);
      boxF(A.paint, Fd, x, base + ch - 0.1, cz0, 2.5 * cr, 0.2, 2.5 * cr, TRIM_W, 3); cols.push([x, cz0, cr + 0.08]);
    }
    boxF(A.paint, Fd, 0, E - 0.4, (porchD - bk) / 2, porchW + 0.5, 0.8, porchD + bk + 0.3, TRIM_W, 1);
    // pediment, roof running back into the main roof
    const ph = (porchW / 2 + 0.25) * Math.tan(22 * Math.PI / 180), z1 = porchD + 0.15, back = Math.max(0.5, (ph / tp) - oh + 0.6);
    quadF(A.paint, Fd, [[-porchW / 2 - 0.25, E, z1], [porchW / 2 + 0.25, E, z1], [0, E + ph, z1]], [0, 0, 1], TRIM_W);
    for (const sx of [-1, 1]) quadF(A.roof, Fd, [[sx * (porchW / 2 + 0.45), E - 0.05, z1 + 0.25], [0, E + ph + 0.15, z1 + 0.25], [0, E + ph + 0.15, -back], [sx * (porchW / 2 + 0.45), E - 0.05, -back]], [0, 1, 0], roofC);
    for (const sx of [-1, 1]) quadF(A.paint, Fd, [[sx * (porchW / 2 + 0.45), E - 0.05, z1 + 0.25], [0, E + ph + 0.15, z1 + 0.25], [0, E + ph - 0.1, z1 + 0.25], [sx * (porchW / 2 + 0.2), E - 0.3, z1 + 0.25]], [0, 0, 1], TRIM_W);
    lettersY = E + ph * 0.4; lettersW = Math.min(porchW * 0.3, 3.4, ph * 1.5); lettersZ = z1 + 0.04;
    ctx.collide.addBox(...W3(Fd, 0, 0, porchD / 2).filter((_, k) => k !== 1), porchW + 0.6, porchD, -Math.atan2(Fd.uz, Fd.ux), 0, base);
  } else if (S === 'georgian') {
    porchW = 4.0; porchD = 2.3; const ch = Math.min(fh, 3.4) - 0.2;
    boxF(A.paint, Fd, 0, base / 2, porchD / 2, porchW + 0.4, base, porchD, STONE, 1);
    for (const x of [-1.6, -0.9, 0.9, 1.6]) { if (Math.abs(x) < 1 && (pl.h & 2)) continue; geoF(A.paint, Fd, G.col, x, base, porchD - 0.35, TRIM_W, 0.17, ch, 0.17); cols.push([x, porchD - 0.35, 0.2]); }
    for (const x of [-1.6, 1.6]) boxF(A.paint, Fd, x, base + ch / 2, 0.12, 0.4, ch, 0.24, TRIM_W, 1); // pilasters
    const ey = base + ch;
    boxF(A.paint, Fd, 0, ey + 0.25, porchD / 2, porchW + 0.3, 0.5, porchD + 0.2, TRIM_W, 1);
    const ph = (porchW / 2 + 0.2) * Math.tan(24 * Math.PI / 180), z1 = porchD + 0.1;
    quadF(A.paint, Fd, [[-porchW / 2 - 0.15, ey + 0.5, z1], [porchW / 2 + 0.15, ey + 0.5, z1], [0, ey + 0.5 + ph, z1]], [0, 0, 1], TRIM_W);
    for (const sx of [-1, 1]) quadF(A.roof, Fd, [[sx * (porchW / 2 + 0.3), ey + 0.45, z1 + 0.15], [0, ey + 0.6 + ph, z1 + 0.15], [0, ey + 0.6 + ph, 0], [sx * (porchW / 2 + 0.3), ey + 0.45, 0]], [0, 1, 0], roofC);
    lettersW = 2.8; lettersY = Math.min(E - 0.95, ey + 0.6 + ph + 0.85);
    skip.push([-1.9, 1.9, 1, 1]); // middle storey centre bay carries the letters
    ctx.collide.addBox(...W3(Fd, 0, 0, porchD / 2).filter((_, k) => k !== 1), porchW + 0.4, porchD, -Math.atan2(Fd.uz, Fd.ux), 0, base);
  } else if (S === 'tudor') {
    // castellated limestone entrance bay (after ATO), projecting 1.3 m, rising above the eave
    porchW = 3.8; porchD = 1.3; const bt = E + 1.3;
    boxF(A.wall, Fd, 0, bt / 2, porchD / 2, porchW, bt, porchD, brick, 3);
    for (const sx of [-1, 1]) boxF(A.paint, Fd, sx * (porchW / 2 - 0.2), bt / 2, porchD + 0.02, 0.42, bt, 0.12, LIME, 3);
    boxF(A.paint, Fd, 0, bt + 0.1, porchD / 2, porchW + 0.2, 0.25, porchD + 0.2, LIME, 2);
    for (const x of [-1.5, 0, 1.5]) boxF(A.paint, Fd, x, bt + 0.5, porchD - 0.15, 0.6, 0.55, 0.3, LIME, 2);
    cap(A.roof, [W3(Fd, -porchW / 2, 0, 0), W3(Fd, -porchW / 2, 0, porchD), W3(Fd, porchW / 2, 0, porchD), W3(Fd, porchW / 2, 0, 0)].map((p) => [p[0], p[2]]).reverse(), bt + 0.22, LEAD_RF);
    walls(FAR.wall, [W3(Fd, -porchW / 2, 0, 0), W3(Fd, -porchW / 2, 0, porchD), W3(Fd, porchW / 2, 0, porchD), W3(Fd, porchW / 2, 0, 0)].map((p) => [p[0], p[2]]), 0, bt, brick, false);
    // arched stone doorway
    const Fp = frame(...W3(Fd, 0, 0, porchD).filter((_, k) => k !== 1), fe.d);
    const ni = (g) => (g.index ? g.toNonIndexed() : g);
    geoF(A.paint, Fp, ni(new THREE.ExtrudeGeometry(archShapeT(1.9, 3.0, 0.35), { depth: 0.18, bevelEnabled: false, curveSegments: 4 })), 0, base, 0, LIME);
    geoF(A.paint, Fp, ni(new THREE.ShapeGeometry(archShapeT(1.6, 2.8, 0), 4)), 0, base, 0.02, WOOD);
    boxF(A.paint, Fp, 0, base + 3.25, 0.06, 2.6, 0.18, 0.2, LIME, 3);
    // top-storey window in the bay; the letters sit on a limestone panel just under the battlements
    win(A, FAR, Fp, 0, base + (nSt - 1) * fh + 0.7, 1.5, Math.min(fh - 1.15, 2.0), 'case', r() < 0.6, LIME, null, true);
    lettersF = Fp; lettersY = bt - 0.85; lettersW = 2.3; lettersZ = 0.13;
    boxF(A.paint, Fp, 0, lettersY, 0.05, 2.9, 1.35, 0.1, LIME, 3);
    ctx.collide.addBox(...W3(Fd, 0, 0, porchD / 2).filter((_, k) => k !== 1), porchW, porchD, -Math.atan2(Fd.uz, Fd.ux), 0, bt);
    // projecting half-timbered gables either side
    const gw = Math.min(5, Math.max(3.4, FL * 0.17)); let gh = (gw / 2) * Math.tan(55 * Math.PI / 180); gh = Math.min(gh, rise - 0.3);
    if (hasRoof && gh > 1.2) {
      const offs = FL > 16 ? [-1, 1] : [((pl.h >>> 6) & 1) ? 1 : -1];
      for (const sgn of offs) {
        const gx = sgn * Math.min(FL / 2 - gw / 2 - 0.6, Math.max(porchW / 2 + gw / 2 + 1.2, FL * 0.3));
        if (Math.abs(gx) < porchW / 2 + gw / 2 + 0.3 || sDoor + gx - gw / 2 < 0.3 || sDoor + gx + gw / 2 > FL - 0.3) continue;
        gables.push([gx - gw / 2, gx + gw / 2]); const pz = 0.55;
        boxF(A.wall, Fd, gx, E / 2, pz / 2, gw, E, pz, brick, 3);
        quadF(A.paint, Fd, [[gx - gw / 2, E, pz], [gx + gw / 2, E, pz], [gx, E + gh, pz]], [0, 0, 1], STUCCO);
        quadF(FAR.wall, Fd, [[gx - gw / 2, E, pz], [gx + gw / 2, E, pz], [gx, E + gh, pz]], [0, 0, 1], brick);
        // timbers: king post, collar, braces
        boxF(A.paint, Fd, gx, E + gh * 0.45, pz + 0.04, 0.18, gh * 0.9, 0.06, TIMBER, 1);
        boxF(A.paint, Fd, gx, E + 0.1, pz + 0.04, gw, 0.2, 0.06, TIMBER, 1);
        for (const sx of [-1, 1]) { const x0 = gx + sx * gw * 0.38; boxF(A.paint, Fd, x0, E + gh * 0.22, pz + 0.04, 0.16, gh * 0.4, 0.06, TIMBER, 1); }
        const back = Math.min(d, gh / tp + 0.4);
        for (const sx of [-1, 1]) {
          quadF(A.roof, Fd, [[gx + sx * (gw / 2 + 0.3), E - 0.2, pz + 0.35], [gx, E + gh + 0.22, pz + 0.35], [gx, E + gh + 0.22, -back], [gx + sx * (gw / 2 + 0.3), E - 0.2, -back]], [0, 1, 0], roofC);
          quadF(A.paint, Fd, [[gx + sx * (gw / 2 + 0.3), E - 0.2, pz + 0.36], [gx, E + gh + 0.22, pz + 0.36], [gx, E + gh - 0.05, pz + 0.36], [gx + sx * (gw / 2 + 0.05), E - 0.2, pz + 0.36]], [0, 0, 1], TIMBER);
        }
        ctx.collide.addBox(...W3(Fd, gx, 0, pz / 2).filter((_, k) => k !== 1), gw, pz + 0.1, -Math.atan2(Fd.uz, Fd.ux), 0, E);
      }
    }
  } else { // modern: flat steel canopy on slim posts
    porchW = 4.6; porchD = 2.6; const cy = base + 2.8;
    boxF(A.paint, Fd, 0, base / 2, porchD / 2, porchW + 0.6, base, porchD, CONC, 1);
    boxF(A.paint, Fd, 0, cy + 0.15, porchD / 2 + 0.2, porchW + 0.8, 0.3, porchD + 0.4, BRONZE, 0);
    for (const sx of [-1, 1]) { boxF(A.paint, Fd, sx * (porchW / 2), base + 1.4, porchD, 0.14, 2.8, 0.14, BRONZE, 3); cols.push([sx * porchW / 2, porchD, 0.12]); }
    lettersY = cy + 1.6; lettersW = 3.6;
    skip.push([-2.3, 2.3, 1, nSt - 1]);
    ctx.collide.addBox(...W3(Fd, 0, 0, porchD / 2).filter((_, k) => k !== 1), porchW + 0.6, porchD, -Math.atan2(Fd.uz, Fd.ux), 0, base);
  }
  for (const [x, z, rr] of cols) { const w = W3(Fd, x, 0, z); ctx.collide.addCircle(w[0], w[2], rr, 0, E); }

  // front door (+ transom) and steps
  const doorZ = S === 'tudor' ? porchD : 0.02;
  if (S !== 'tudor') {
    // the door stands in a real opening in the brick: painted jambs and head, stone threshold, a six-panel door
    // (flush glazed door on the modern houses) set back 0.2 m, a transom light over it
    const Fw = Fd; const dw = S === 'colonial' ? 1.5 : 1.25, dh = 2.35, DR = 0.2, tc = S === 'modern' ? BRONZE : TRIM_W, top1 = base + dh + 0.62;
    holes.set(fe.i, [[sDoor - dw / 2, sDoor + dw / 2, base, top1]]);
    reveal(A.paint, Fw, 0, base, dw, top1 - base, 0, -DR, tc);
    quadF(A.paint, Fw, [[-dw / 2, base + 0.005, 0], [dw / 2, base + 0.005, 0], [dw / 2, base + 0.005, -DR], [-dw / 2, base + 0.005, -DR]], [0, 1, 0], STONE);
    boxF(A.paint, Fw, 0, base + dh / 2, -DR + 0.025, dw, dh, 0.05, door, 3);
    if (S === 'modern') { quadUV(A.win, Fw, 0, base + dh * 0.55, -DR + 0.052, dw * 0.55, dh * 0.62, TRANSOM.lit, WHITE); boxF(A.paint, Fw, dw * 0.36, base + 1.05, -DR + 0.08, 0.04, 0.6, 0.05, METAL, 3); }
    else {
      const pw = (dw - 0.3) / 2; // stiles 0.1, panels in two columns over three rows (short top, tall middle, lower)
      for (const [py, ph] of [[base + dh - 0.12 - 0.25, 0.5], [base + 1.15 + 0.45, 0.9], [base + 0.15 + 0.4, 0.8]]) for (const sx of [-1, 1]) {
        boxF(A.paint, Fw, sx * (pw / 2 + 0.05), py, -DR + 0.058, pw, ph, 0.016, door, 3);
        boxF(A.paint, Fw, sx * (pw / 2 + 0.05), py, -DR + 0.07, pw - 0.14, ph - 0.14, 0.012, door.map((c) => c * 1.12), 3);
      }
      boxF(A.paint, Fw, dw * 0.36, base + 1.05, -DR + 0.08, 0.06, 0.06, 0.05, lin('#c9a54a'), 3); // knob
      boxF(A.paint, Fw, dw * 0.36, base + 1.22, -DR + 0.07, 0.05, 0.08, 0.03, lin('#c9a54a'), 3); // deadbolt
    }
    boxF(A.paint, Fw, 0, base + dh + 0.03, -DR / 2, dw, 0.06, DR, tc, 1); // transom bar
    quadUV(A.win, Fw, 0, base + dh + 0.34, -DR + 0.03, dw, 0.56, TRANSOM.lit, WHITE); // transom
    for (const sx of [-1, 1]) boxF(A.paint, Fw, sx * (dw / 2 + 0.1), base + (dh + 0.65) / 2, 0.07, 0.2, dh + 0.65, 0.14, tc, 1);
    boxF(A.paint, Fw, 0, base + dh + 0.7, 0.08, dw + 0.4, 0.14, 0.16, tc, 1);
  }
  // porch lights either side of the door
  for (const sx of [-1, 1]) {
    const lx = S === 'tudor' ? sx * 1.25 : sx * ((S === 'colonial' ? 1.5 : 1.25) / 2 + 0.55), lz = doorZ + 0.18;
    boxF(A.paint, Fd, lx, base + 2.1, lz - 0.05, 0.08, 0.3, 0.12, DARK, 1);
    quadUV(A.win, Fd, lx, base + 2.0, lz + 0.151, 0.2, 0.32, GLOWR, WHITE);
    const Fs = frame(...W3(Fd, lx + 0.1, 0, lz + 0.05).filter((_, k) => k !== 1), [-Fd.nx, -Fd.nz]); quadUV(A.win, Fs, 0, base + 2.0, 0, 0.2, 0.32, GLOWR, WHITE);
    const Fs2 = frame(...W3(Fd, lx - 0.1, 0, lz + 0.05).filter((_, k) => k !== 1), [Fd.nx, Fd.nz]); quadUV(A.win, Fs2, 0, base + 2.0, 0, 0.2, 0.32, GLOWR, WHITE);
    boxF(A.paint, Fd, lx, base + 2.2, lz + 0.05, 0.28, 0.06, 0.28, DARK, 2);
  }
  const stepZ0 = S === 'tudor' ? porchD : porchD; const stW = S === 'colonial' ? porchW * 0.62 : 2.4;
  for (let k = 0; k < 3; k++) {
    const sy = base - k * (base / 3), sz = stepZ0 + 0.17 + k * 0.34;
    boxF(A.paint, Fd, 0, sy / 2, sz, stW + 0.1 * k, sy, 0.34, S === 'modern' ? CONC : STONE, 1);
    const w = W3(Fd, 0, 0, sz); ctx.collide.addBox(w[0], w[2], stW + 0.1 * k, 0.34, -Math.atan2(Fd.uz, Fd.ux), 0, sy);
  }
  const stepEnd = stepZ0 + 1.05;

  // ---- windows on every edge
  const kind = S === 'tudor' ? 'case' : 'sash';
  const sh = S === 'georgian' || S === 'colonial';
  for (const e of E0) {
    if (e.len < 2.6) continue;
    const front = e === fe; const facing = e.n[0] * dir[0] + e.n[1] * dir[1] > 0.5;
    const bay = S === 'modern' ? 2.6 : S === 'tudor' ? 3.6 : 3.1;
    const nb = Math.max(1, Math.floor((e.len - 1.0) / bay)); const sp = e.len / nb;
    const F = frame(e.a[0], e.a[1], e.d);
    for (let k = 0; k < nb; k++) {
      const s = (k + 0.5) * sp; const lxD = front ? s - sDoor : 0;
      if (front && Math.abs(lxD) < porchW / 2 + 0.7 && S !== 'colonial' && S !== 'tudor') { /* door bay: ground floor skipped below */ }
      let gz = 0; if (front) for (const [g0, g1] of gables) if (lxD > g0 - 0.2 && lxD < g1 + 0.2) gz = 0.55;
      if (front && S === 'tudor' && Math.abs(lxD) < porchW / 2 + 0.5) continue;
      for (let j = 0; j < nSt; j++) {
        if (front && j === 0 && Math.abs(lxD) < (S === 'colonial' ? 1.4 : porchW / 2 + 0.5)) continue;
        if (front && skip.some(([x0, x1, j0, j1]) => lxD > x0 && lxD < x1 && j >= j0 && j <= j1)) continue;
        const top3 = j === nSt - 1;
        const wh = Math.min(fh - 1.15, top3 && sh ? 1.6 : 2.05), ww = kind === 'case' ? 1.5 : S === 'modern' ? 1.6 : 1.05;
        const y0 = base + j * fh + (j === 0 ? 0.85 : 0.8);
        const detail = front || facing;
        win(A, FAR, F, s, y0, ww, wh, kind, r() < 0.62, trim, detail && sh ? shutter : null, detail, gz, S === 'modern', { v: (r() * 4) | 0, brick, hole: gz === 0 ? holes : null, ei: e.i, sh: (pl.h >>> 4) & 1 });
      }
    }
  }
  wallsCut(A.wall, E0, 0, E, brick, holes);
  // dormers on the front roof slope
  if (sh && hasRoof) {
    const t0 = 0.7, hd = 1.75, y0 = roofTop(t0), t1 = t0 + hd / tp + 0.25;
    if (t1 < d - 0.1 && y0 + hd + 0.7 < E + rise) {
      const nd = Math.max(1, Math.floor((FL - 2) / 5.5)), sp = FL / nd;
      for (let k = 0; k < nd; k++) {
        const s = (k + 0.5) * sp, x = s - sDoor;
        if (S === 'colonial' && Math.abs(x) < porchW / 2 + 1.2) continue;
        const Fw = Fd;
        boxF(A.paint, Fw, x, y0 + hd / 2 - 0.15, -t0 - (t1 - t0) / 2, 1.5, hd + 0.3, t1 - t0, TRIM_W, 3);
        const gy = y0 + hd, gh = 0.7;
        quadF(A.paint, Fw, [[x - 0.85, gy, -t0 + 0.08], [x + 0.85, gy, -t0 + 0.08], [x, gy + gh, -t0 + 0.08]], [0, 0, 1], TRIM_W);
        for (const sx of [-1, 1]) quadF(A.roof, Fw, [[x + sx * 0.95, gy - 0.05, -t0 + 0.2], [x, gy + gh + 0.08, -t0 + 0.2], [x, gy + gh + 0.08, -t1], [x + sx * 0.95, gy - 0.05, -t1]], [0, 1, 0], roofC);
        quadUV(A.win, Fw, x, y0 + 0.75, -t0 + 0.1, 0.9, 1.2, sashUV((r() * 4) | 0, r() < 0.5), WHITE);
      }
    }
  }
  // Greek letters (shadow plane + letter plane)
  {
    const cell = UV.LUV(pl.i); const lh = lettersW / 2;
    quadUV(A.decal, lettersF, 0.05, lettersY - 0.05, lettersZ - 0.02, lettersW, lh, cell, shadowC);
    quadUV(A.decal, lettersF, 0, lettersY, lettersZ, lettersW, lh, cell, lc);
  }

  // ---- lawn, walk, hedges, props
  const fr = IDX.roadHit(Fd.ox, Fd.oz, Fd.nx, Fd.nz, 34) || feRoad;
  const roadD = fr ? fr.d + fr.w / 2 : road ? Math.max(0, (road.x - Fd.ox) * Fd.nx + (road.z - Fd.oz) * Fd.nz) : 20;
  const lawnEnd = Math.max(stepEnd, Math.min(32, roadD - (fr ? fr.w / 2 : road ? road.w / 2 : 3) - 2.2));
  const lawn = lawnEnd - stepEnd;
  const okAt = (lx, lz, rr = 0.6) => { const w = W3(Fd, lx, 0, lz); return IDX.free(w[0], w[2], rr, b); };
  if (lawn > 0.5) {
    const len = lawnEnd + 1.6 - stepEnd; const cz2 = stepEnd + len / 2;
    quadF(A.paint, Fd, [[-0.8, 0.04, stepEnd], [0.8, 0.04, stepEnd], [0.8, 0.04, stepEnd + len], [-0.8, 0.04, stepEnd + len]], [0, 1, 0], CONC);
    void cz2;
  }
  // hedges along the facade
  const hx0 = (S === 'tudor' ? porchW / 2 : Math.max(porchW / 2, 1.3)) + 0.6;
  for (const sx of [-1, 1]) {
    const x1 = sx < 0 ? sDoor - 0.8 : FL - sDoor - 0.8; if (x1 - hx0 < 1.2) continue;
    const z = (S === 'tudor' ? 0.55 : 0) + 0.65; const L = x1 - hx0;
    const hn = Math.max(1, Math.round(L / 1.15)), hw = L / hn; // a row of clipped shrubs grown together
    for (let k = 0; k < hn; k++) geoF(A.paint, Fd, G.bush, sx * (hx0 + (k + 0.5) * hw), 0.46, z, (((pl.h >>> 9) + k) & 1 ? HEDGE : HEDGE2), hw * 0.6, 0.5 + 0.05 * ((pl.h >>> k) & 1), 0.5, 0);
  }
  const spot = (lx, lz, kind, y = 0, ry = 0, extra = null) => { const w = W3(Fd, lx, 0, lz); greekSpots.push({ house: b.n, letters: b.g, x: +w[0].toFixed(2), z: +w[2].toFixed(2), y: +y.toFixed(2), ry: +ry.toFixed(3), kind, ...extra }); };
  // ry convention (three.js rotation.y): an object facing local +z faces world (sin ry, cos ry)
  const ryOf = (ux, uz) => Math.atan2(ux, uz);
  const ryOut = ryOf(Fd.nx, Fd.nz), ryAlong = ryOf(Fd.ux, Fd.uz);
  // porch spot(s)
  // tudor houses have no porch floor, only the entry steps: the group stands on the lawn beside the walk
  if (S === 'tudor' || porchD < 1.4) { if (lawn > 2.5 && okAt(2.4, stepEnd + 1.3, 1.0)) spot(2.4, stepEnd + 1.3, 'porch', 0, ryOut); }
  else {
    // on a porch floor the group stands in a shallow arc (porches are too shallow for a ring)
    const couchOnPorch = pl.couch && porchW >= 4 && porchD >= 2.2;
    spot(porchW > 3 ? Math.min(porchW / 2 - 1.1, 1.6) : 0.9, Math.max(0.75, porchD * 0.5), 'porch', porchH, ryOut, { arc: 1, depth: +porchD.toFixed(2) });
    if (porchW > 5 && !couchOnPorch) spot(-porchW / 2 + 1.3, Math.max(0.75, porchD * 0.5), 'porch', porchH, ryOut, { arc: 1, depth: +porchD.toFixed(2) });
  }
  // couch: on the porch (wide porches) or on the front lawn beside the steps
  if (pl.couch) {
    const onPorch = porchW >= 4 && porchD >= 2.2 && S !== 'tudor';
    const x = onPorch ? -porchW / 2 + 1.4 : -2.8, z = onPorch ? 0.75 : stepZ0 + 1.3, y = onPorch ? porchH : 0;
    if (onPorch || okAt(x, z, 1.2)) {
      const cc2 = COUCHES[(pl.h >>> 11) % COUCHES.length];
      boxF(A.paint, Fd, x, y + 0.25, z, 2.0, 0.3, 0.85, cc2, 2); boxF(A.paint, Fd, x, y + 0.55, z - 0.35, 2.0, 0.55, 0.22, cc2, 2);
      for (const sx of [-1, 1]) boxF(A.paint, Fd, x + sx * 0.95, y + 0.42, z, 0.2, 0.42, 0.85, cc2, 2);
      boxF(A.paint, Fd, x - 0.4, y + 0.43, z + 0.05, 0.75, 0.08, 0.6, cc2.map((v) => v * 1.15), 2);
      spot(x, z - 0.05, 'couch', y, ryOut); // seat centre; the couch front faces out
    }
  }
  // flag: yard pole near the walk, or a staff off a porch column
  if (pl.flagIdx >= 0) {
    const fuv = UV.FUV(pl.flagIdx);
    if (lawn > 5 && okAt(3.2, stepEnd + 2.4, 0.4)) {
      const fx = 3.2, fz = stepEnd + 2.4;
      geoF(A.paint, Fd, G.pole, fx, 0, fz, METAL, 0.05, 7.2, 0.05); boxF(A.paint, Fd, fx, 7.25, fz, 0.14, 0.1, 0.14, lin('#c9a54a'), 2);
      quadUV(A.decal, Fd, fx + 0.85, 6.4, fz, 1.6, 0.8, fuv, WHITE);
      const w = W3(Fd, fx, 0, fz); ctx.collide.addCircle(w[0], w[2], 0.12, 0, 7);
    } else if (cols.length) { // off an end column, on whichever side is clear of a wing wall
      const free = (x, z) => [0.5, 1.6].every((o) => { const p = W3(Fd, x + Math.sign(x || -1) * o, 0, z + 0.25); return !pointInPoly(P, p[0], p[2]); });
      const ends = [cols.reduce((a, c) => (c[0] < a[0] ? c : a)), cols.reduce((a, c) => (c[0] > a[0] ? c : a))], c = ends.find(([x, z]) => free(x, z));
      if (c) quadUV(A.decal, Fd, c[0] + Math.sign(c[0] || -1) * (0.58 + c[2]), Math.min(E - 1.4, base + 2.6), c[1] + 0.25, 1.3, 0.65, fuv, WHITE);
    }
  }
  // chapter sign at the lawn edge: painted rock or wooden plank
  if (pl.sign < 0.65 && lawn > 3) {
    const sx = -2.6, sz = lawnEnd - 0.9;
    if (okAt(sx, sz, 0.8)) {
      if (pl.sign < 0.35) {
        const RX = 1.0, RY = 0.62, RZ = 0.62, ra = ((pl.h % 5) - 2) * 0.05, rc = Math.cos(ra), rs = Math.sin(ra);
        geoF(A.paint, Fd, G.rock, sx, 0.42, sz, lin(cc[0]), RX, RY, RZ, ra);
        // the letters are painted on: a small grid that follows the rock face
        const face = (u, v) => {
          let x = u, y = v; for (let k = 0; k < 6; k++) { const o = G.rock.userData.at(x, y, 1); x += (u - o.x) * 1.2; y += (v - o.y) * 1.2; }
          const o = G.rock.userData.at(x, y, 1), X = o.x * RX, Y = o.y * RY, Z = o.z * RZ + 0.012;
          return W3(Fd, sx + X * rc + Z * rs, 0.42 + Y, sz - X * rs + Z * rc);
        };
        const LR = UV.LUV(pl.i), lc = lin(cc[1]), ln = N3(Fd, rs, 0, rc), NX = 10, NY = 5, uv = (i, j) => [LR[0] + (LR[2] - LR[0]) * i / NX, LR[1] + (LR[3] - LR[1]) * j / NY];
        const gp = []; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) gp.push(face((i / NX - 0.5) * 1.1, 0.08 + (j / NY - 0.5) * 0.88));
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
          const a = gp[j * (NX + 1) + i], b2 = gp[j * (NX + 1) + i + 1], c2 = gp[(j + 1) * (NX + 1) + i + 1], d2 = gp[(j + 1) * (NX + 1) + i];
          tri(A.decal, a, b2, c2, ln, uv(i, j), uv(i + 1, j), uv(i + 1, j + 1), lc); tri(A.decal, a, c2, d2, ln, uv(i, j), uv(i + 1, j + 1), uv(i, j + 1), lc);
        }
      } else {
        for (const ox of [-0.85, 0.85]) boxF(A.paint, Fd, sx + ox, 0.55, sz, 0.12, 1.1, 0.12, WOOD, 2);
        boxF(A.paint, Fd, sx, 0.8, sz, 2.0, 0.55, 0.08, lin('#f1eee6'), 0);
        quadUV(A.decal, Fd, sx, 0.8, sz + 0.05, 1.0, 0.5, UV.LUV(pl.i), lin(cc[0]));
        quadUV(A.decal, Fd, sx, 0.8, sz - 0.05, 1.0, 0.5, UV.LUV(pl.i), lin(cc[0]));
      }
    }
  }
  // bed-sheet banner on the upper storey / porch rail
  if (pl.banner) {
    const k = (pl.h >>> 13) % BANNERS.length; const bx = S === 'colonial' ? 0 : (sDoor > FL / 2 ? -1 : 1) * Math.min(FL / 2 - 2, porchW / 2 + 2.6);
    // hung across the brick between the ground-floor window heads and the first-floor sills, not over a window
    const by = S === 'colonial' ? base + 1.2 : (base + 0.85 + Math.min(fh - 1.15, 2.05) + base + fh + 0.8) / 2, bz = S === 'colonial' ? porchD - 0.3 : (gables.some(([g0, g1]) => bx > g0 - 1.6 && bx < g1 + 1.6) ? 0.7 : 0.13);
    if (S === 'colonial') { // tied across the front of the two middle columns, above head height, clear of the door
      const w = Math.min(colGap + 0.6, 4.2);
      quadUV(A.decal, Fd, 0, base + fh + 0.1, porchD - 0.08, w, w / 4, UV.BUV(k), WHITE);
    } else if (Math.abs(bx) + 1.6 < FL / 2 + 2) quadUV(A.decal, Fd, bx, by, bz, 3.2, 0.8, UV.BUV(k), WHITE);
  }
  // string lights along the porch front
  if (pl.lights && porchW > 3) {
    const z = S === 'tudor' ? porchD + 0.4 : porchD + 0.05, y = S === 'colonial' ? E - 1.0 : S === 'modern' ? base + 2.7 : base + Math.min(fh, 3.4) - 0.25;
    const x0 = -porchW / 2 - (S === 'tudor' ? 1.5 : 0), x1 = -x0; const n = Math.max(6, Math.round((x1 - x0) / 0.45));
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = x0 + (x1 - x0) * t, yy = y - Math.sin(Math.PI * ((t * 2) % 1)) * 0.35;
      geoF(A.win, Fd, G.bulb, x, yy - 0.08, z, WHITE, 0.06, 0.08, 0.06, 0, GLOW);
      if (k < n) { const t2 = (k + 1) / n, xx = x0 + (x1 - x0) * t2, y2 = y - Math.sin(Math.PI * ((t2 * 2) % 1)) * 0.35; quadF(A.paint, Fd, [[x, yy, z], [xx, t2 === 1 ? y : y2, z], [xx, (t2 === 1 ? y : y2) + 0.02, z], [x, yy + 0.02, z]], [0, 0, 1], DARK); }
    }
  }
  // cornhole: two boards in chapter colours, facing each other across the lawn
  if (pl.cornhole && lawn > 9) {
    const cx2 = (sDoor > FL / 2 ? -1 : 1) * Math.min(7, FL / 2 + 1), z0 = stepEnd + 1.5, z1 = Math.min(lawnEnd - 1.2, z0 + 8.2);
    if (z1 - z0 > 5 && okAt(cx2, z0, 0.8) && okAt(cx2, z1, 0.8)) {
      for (const [z, f] of [[z0, 1], [z1, -1]]) {
        const col0 = lin(f > 0 ? cc[0] : cc[1]);
        quadF(A.paint, Fd, [[cx2 - 0.3, 0.1, z - 0.6 * f], [cx2 + 0.3, 0.1, z - 0.6 * f], [cx2 + 0.3, 0.32, z + 0.6 * f], [cx2 - 0.3, 0.32, z + 0.6 * f]], [0, 1, 0], col0);
        quadF(A.paint, Fd, [[cx2 - 0.3, 0, z + 0.6 * f], [cx2 + 0.3, 0, z + 0.6 * f], [cx2 + 0.3, 0.32, z + 0.6 * f], [cx2 - 0.3, 0.32, z + 0.6 * f]], [0, 0, f], col0);
        for (const sx of [-1, 1]) quadF(A.paint, Fd, [[cx2 + sx * 0.3, 0, z - 0.6 * f], [cx2 + sx * 0.3, 0.1, z - 0.6 * f], [cx2 + sx * 0.3, 0.32, z + 0.6 * f], [cx2 + sx * 0.3, 0, z + 0.6 * f]], [sx, 0, 0], col0);
        quadF(A.paint, Fd, [[cx2 - 0.08, 0.29, z + 0.28 * f], [cx2 + 0.08, 0.29, z + 0.28 * f], [cx2 + 0.08, 0.3, z + 0.44 * f], [cx2 - 0.08, 0.3, z + 0.44 * f]], [0, 1, 0], DARK);
      }
      spot(cx2 - 0.6, z0 - 1.0, 'cornhole', 0, ryOut); spot(cx2 + 0.6, z1 + 1.0, 'cornhole', 0, ryOut + Math.PI);
    }
  }
  // grill + camp chairs + cooler beside the house front corner
  if (pl.grill) {
    const gx = (sDoor > FL / 2 ? 1 : -1) * Math.min(FL / 2 + 1.5, sDoor > FL / 2 ? FL - sDoor + 1.5 : sDoor + 1.5), gz = Math.min(lawnEnd - 1, 3.2);
    if (lawn > 1.5 && okAt(gx, gz, 1.6)) {
      geoF(A.paint, Fd, G.kettle, gx, 0.85, gz, DARK, 0.3, 0.28, 0.3); geoF(A.paint, Fd, G.kettle, gx, 0.85, gz, DARK, 0.3, -0.18, 0.3);
      for (let k = 0; k < 3; k++) { const a = k * 2.1; boxF(A.paint, Fd, gx + Math.cos(a) * 0.18, 0.4, gz + Math.sin(a) * 0.18, 0.03, 0.8, 0.03, DARK, 3); }
      for (let k = 0; k < 3; k++) {
        const a = 0.9 + k * 0.9, x = gx + Math.cos(a) * 1.4, z = gz + Math.sin(a) * 1.4, ch = lin([cc[0], '#3b4f2b', '#1e3a66'][k]);
        const pc = W3(Fd, x, 0, z), pg = W3(Fd, gx, 0, gz); let vx = pg[0] - pc[0], vz = pg[2] - pc[2]; const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;
        const Fc = frame(pc[0], pc[2], [vz, -vx]); // chair front (+N) faces the grill
        boxF(A.paint, Fc, 0, 0.42, 0, 0.5, 0.05, 0.45, ch, 0); boxF(A.paint, Fc, 0, 0.7, -0.22, 0.5, 0.5, 0.04, ch, 0);
        for (const sx of [-1, 1]) boxF(A.paint, Fc, sx * 0.24, 0.21, 0, 0.03, 0.42, 0.42, METAL, 1);
      }
      boxF(A.paint, Fd, gx + 0.9, 0.22, gz - 0.7, 0.7, 0.44, 0.42, (pl.h & 8) ? lin('#d43a2f') : NAVY, 2); boxF(A.paint, Fd, gx + 0.9, 0.47, gz - 0.7, 0.72, 0.06, 0.44, WHITE, 2);
      spot(gx + 0.7, gz + 0.6, 'grill', 0, ryOut + Math.PI);
    }
  }
  // lawn hangout (frisbee / football toss runs along the facade)
  if (lawn > 4) spot((sDoor > FL / 2 ? 1 : -1) * 3.5, stepEnd + lawn * 0.5, 'lawn', 0, ryAlong);
  // bikes on a rack beside the house
  if (pl.bikes) {
    const bx = (sDoor > FL / 2 ? -1 : 1) * (Math.min(sDoor, FL - sDoor) + 1.2), bz = 1.8;
    if (okAt(bx, bz, 1.2)) {
      boxF(A.paint, Fd, bx, 0.35, bz, 0.05, 0.7, 2.6, METAL, 2);
      const BIKE = [lin('#b0102a'), lin('#1e4f9c'), lin('#222222')];
      for (let k = 0; k < 3; k++) {
        const z = bz - 1.0 + k * 1.0, Fb = frame(...W3(Fd, bx + 0.05, 0, z).filter((_, i) => i !== 1), [Fd.nx, Fd.nz]);
        for (const ox of [-0.52, 0.52]) geoF(A.paint, Fb, G.wheel, ox, 0.34, 0, DARK, 0.33, 0.33, 0.33);
        boxF(A.paint, Fb, 0, 0.55, 0, 1.0, 0.05, 0.05, BIKE[k], 0); boxF(A.paint, Fb, -0.15, 0.6, 0, 0.05, 0.5, 0.05, BIKE[k], 0); boxF(A.paint, Fb, 0.45, 0.75, 0, 0.05, 0.5, 0.05, BIKE[k], 0);
        boxF(A.paint, Fb, 0.45, 1.0, 0, 0.05, 0.05, 0.5, DARK, 0);
      }
    }
  }
  // golf cart on the side drive
  if (pl.cart) {
    const gx = (sDoor > FL / 2 ? -1 : 1) * (Math.min(sDoor, FL - sDoor) + 2.6), gz = 4.5;
    if (okAt(gx, gz, 1.5)) {
      const Fg = frame(...W3(Fd, gx, 0, gz).filter((_, i) => i !== 1), [Fd.nx, Fd.nz]); const body = lin('#f1eee6');
      boxF(A.paint, Fg, 0, 0.55, 0, 2.3, 0.5, 1.15, body, 2); boxF(A.paint, Fg, 0.15, 0.85, 0, 0.6, 0.5, 1.05, lin(cc[0]), 2);
      boxF(A.paint, Fg, 0, 1.95, 0, 2.0, 0.07, 1.25, body, 0);
      for (const [x, z] of [[-0.85, -0.5], [-0.85, 0.5], [0.55, -0.5], [0.55, 0.5]]) boxF(A.paint, Fg, x, 1.4, z, 0.05, 1.1, 0.05, DARK, 3);
      for (const [x, z] of [[-0.75, -0.55], [-0.75, 0.55], [0.75, -0.55], [0.75, 0.55]]) geoF(A.paint, Fg, G.tire, x, 0.22, z, DARK, 0.12, 0.22, 0.22, Math.PI / 2);
      const w = W3(Fd, gx, 0, gz); ctx.collide.addCircle(w[0], w[2], 1.2, 0, 2);
    }
  }
  // sand volleyball court behind the house
  if (pl.volley) {
    const bz = -depthN - 6; const cx3 = (minU + maxU) / 2 - sDoor;
    const ok = [[0, 0], [-8, -4], [8, -4], [-8, 4], [8, 4]].every(([ox, oz]) => okAt(cx3 + ox, bz + oz, 0.5));
    if (ok) {
      quadF(A.paint, Fd, [[cx3 - 8.5, 0.05, bz - 4.5], [cx3 + 8.5, 0.05, bz - 4.5], [cx3 + 8.5, 0.05, bz + 4.5], [cx3 - 8.5, 0.05, bz + 4.5]], [0, 1, 0], SAND);
      for (const sx of [-1, 1]) { boxF(A.paint, Fd, cx3, 1.2, bz + sx * 4.8, 0.09, 2.4, 0.09, METAL, 2); const w = W3(Fd, cx3, 0, bz + sx * 4.8); ctx.collide.addCircle(w[0], w[2], 0.1, 0, 2.4); }
      quadF(A.paint, Fd, [[cx3, 1.45, bz - 4.8], [cx3, 1.45, bz + 4.8], [cx3, 2.43, bz + 4.8], [cx3, 2.43, bz - 4.8]], [1, 0, 0], lin('#2a2a2a', 1));
      quadF(A.paint, Fd, [[cx3, 1.45, bz + 4.8], [cx3, 1.45, bz - 4.8], [cx3, 2.43, bz - 4.8], [cx3, 2.43, bz + 4.8]], [-1, 0, 0], lin('#2a2a2a', 1));
      boxF(A.paint, Fd, cx3, 2.4, bz, 0.03, 0.07, 9.6, WHITE, 0);
      // net normal runs along the frame's U axis
      spot(cx3 - 4, bz, 'volleyball', 0, ryAlong); spot(cx3 + 4, bz, 'volleyball', 0, ryAlong + Math.PI);
    }
  }

  // ---- collider + label
  ctx.collide.addPolygon(P.flat(), 0, top);
  const nm = b.g && b.g !== b.n && !/[A-Za-z]/.test(b.g) ? `${b.n} ${b.g}` : b.n;
  try { ctx.labels.add({ name: nm, x: cx, z: cz, r: 40 }); } catch (err) { console.warn(err); }
  void cluster;
}

// window: on the near level the glass is set back in a real opening in the wall (brick return, painted frame
// reveal, stone sill); the far level keeps a flat quad on the wall. Street-facing walls get casing, sill, lintel and
// shutters. o: { v atlas variant, brick colour, hole (Map edge -> openings to cut), ei edge index, sh shutter style }
function win(A, FAR, F, x, y0, w, h, kind, lit, trim, shutter, detail, z = 0, modern = false, o = {}) {
  const uv = kind === 'case' ? caseUV(o.v || 0, lit) : sashUV(o.v || 0, lit);
  quadUV(FAR.win, F, x, y0 + h / 2, z + 0.03, w, h, uv, WHITE);
  if (o.hole) {
    const L = o.hole.get(o.ei) || []; L.push([x - w / 2, x + w / 2, y0, y0 + h]); o.hole.set(o.ei, L);
    const RD = modern ? 0.1 : 0.15, RB = detail && !modern ? 0.05 : RD;
    quadUV(A.win, F, x, y0 + h / 2, -RD, w, h, uv, WHITE);
    reveal(A.wall, F, x, y0, w, h, 0, -RB, o.brick || WHITE, false);
    if (RB < RD) reveal(A.paint, F, x, y0, w, h, -RB, -RD, trim, false);
    quadF(A.paint, F, [[x - w / 2, y0, 0.0], [x + w / 2, y0, 0.0], [x + w / 2, y0, -RD], [x - w / 2, y0, -RD]], [0, 1, 0], kind === 'case' ? LIME : STONE);
  } else quadUV(A.win, F, x, y0 + h / 2, z + 0.03, w, h, uv, WHITE);
  if (!detail) { boxF(A.paint, F, x, y0 - 0.06, z + 0.06, w + 0.2, 0.12, 0.12, STONE, 3); return; }
  const t = modern ? 0.07 : 0.1, dz = modern ? 0.06 : 0.08;
  boxF(A.paint, F, x, y0 + h + t / 2, z + dz / 2, w + 2 * t, t, dz, trim, 1);
  boxF(A.paint, F, x, y0 - t / 2, z + dz / 2, w + 2 * t, t, dz, trim, 1);
  for (const sx of [-1, 1]) boxF(A.paint, F, x + sx * (w / 2 + t / 2), y0 + h / 2, z + dz / 2, t, h, dz, trim, 3);
  if (!modern) boxF(A.paint, F, x, y0 - t - 0.06, z + 0.09, w + 0.4, 0.12, 0.18, LIME, 1);
  if (!modern && kind === 'sash') boxF(A.paint, F, x, y0 + h + t + 0.16, z + 0.05, w + 0.5, 0.32, 0.1, LIME, 1); // flat arch lintel
  if (shutter) { // each leaf half the sash width and its full height, hung just clear of the casing, 0.04 m proud
    const sw = w / 2, off = w / 2 + t + 0.03 + sw / 2, sy = y0 + h / 2, shh = h + 0.04, tint = shutter.map((c) => c * 2.3);
    for (const sx of [-1, 1]) {
      const cx = x + sx * off;
      boxF(A.paint, F, cx, sy, z + 0.0225, sw, shh, 0.035, shutter, 3);
      quadUVrot(A.decal, F, cx, sy, z + 0.0415, sw, shh, SHUT_UV[o.sh || 0], tint, sx > 0);
      boxF(A.paint, F, cx + sx * (sw / 2 + 0.07), y0 + 0.28, z + 0.025, 0.035, 0.11, 0.05, DARK, 1); // shutter dog
    }
  }
}
// reveal of an opening (left / right jambs and head) between depths za > zb in frame F
function reveal(A, F, x, y0, w, h, za, zb, col, sill = false) {
  const xl = x - w / 2, xr = x + w / 2, y1 = y0 + h;
  quadF(A, F, [[xl, y0, za], [xl, y1, za], [xl, y1, zb], [xl, y0, zb]], [1, 0, 0], col);
  quadF(A, F, [[xr, y0, za], [xr, y1, za], [xr, y1, zb], [xr, y0, zb]], [-1, 0, 0], col);
  quadF(A, F, [[xl, y1, za], [xr, y1, za], [xr, y1, zb], [xl, y1, zb]], [0, -1, 0], col);
  if (sill) quadF(A, F, [[xl, y0, za], [xr, y0, za], [xr, y0, zb], [xl, y0, zb]], [0, 1, 0], col);
}
// walls of a footprint with rectangular openings cut (holes: Map edge index -> [[u0, u1, y0, y1], ...])
function wallsCut(A, E0, y0, y1, col, holes) {
  for (const e of E0) {
    const n = [e.n[0], 0, e.n[1]], at = (u, y) => [e.a[0] + e.d[0] * u, y, e.a[1] + e.d[1] * u];
    const H = (holes.get(e.i) || []).filter(([u0, u1, h0, h1]) => u0 > 0.02 && u1 < e.len - 0.02 && h0 > y0 + 0.01 && h1 < y1 - 0.01);
    if (!H.length) { poly(A, [at(0, y0), at(e.len, y0), at(e.len, y1), at(0, y1)], col, n); continue; }
    const V = (u, y) => new THREE.Vector2(u, y);
    const outer = [V(0, y0), V(e.len, y0), V(e.len, y1), V(0, y1)];
    const hs = H.map(([u0, u1, h0, h1]) => [V(u0, h0), V(u0, h1), V(u1, h1), V(u1, h0)]);
    const all = outer.concat(...hs);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outer, hs)) {
      const a = at(all[i].x, all[i].y), b = at(all[j].x, all[j].y), c = at(all[k].x, all[k].y);
      tri(A, a, b, c, n, uvOf(a, n), uvOf(b, n), uvOf(c, n), col);
    }
  }
}
// tudor (four-centred) arch outline, origin bottom-centre; b > 0 makes a ring of width b
function archShapeT(w, h, b) {
  const mk = (ww, hh) => { const s = new THREE.Shape(); const hw = ww / 2, rise = ww * 0.3, ys = hh - rise; s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, ys); s.quadraticCurveTo(hw, ys + rise * 0.75, hw * 0.5, ys + rise * 0.85); s.lineTo(0, hh); s.lineTo(-hw * 0.5, ys + rise * 0.85); s.quadraticCurveTo(-hw, ys + rise * 0.75, -hw, ys); s.lineTo(-hw, 0); return s; };
  const outer = mk(w + 2 * b, h + b); if (b > 0) outer.holes.push(mk(w, h)); return outer;
}

// ------------------------------------------------------------------ photo-texture shader patch
// kind: 'wall' (brick), 'roof' (slate / clay tile / flat by aSk), 'paint' (smooth paint / limestone / concrete by aSk),
// 'none'. uNear (far level only): collapse vertices of clusters whose detailed level is showing; far levels sample
// photo colour only. Standard lighting, shadow and fog chunks are untouched; weatherize() (wet/snow/grime/night
// wash) wraps this and the program key is made unique afterwards.
const SETS = { wall: ['brick'], roof: ['slate', 'rooftile'], paint: ['limestone', 'concrete'], none: [] };
const GK_COMMON = `
mat3 gkTBN(vec3 eyePos, vec3 N, vec2 uv) {
  vec3 q0 = dFdx(eyePos), q1 = dFdy(eyePos); vec2 st0 = dFdx(uv), st1 = dFdy(uv);
  vec3 q1perp = cross(q1, N), q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x, B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B)); float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  return mat3(T * sc, B * sc, N);
}
vec3 gkNormal(vec3 N, vec3 eyePos, vec2 uv, vec3 nm, float k) { vec3 m = nm * 2.0 - 1.0; m.xy *= k; return normalize(gkTBN(eyePos, N, uv) * m); }
float gkLum(vec3 c) { return max(dot(c, vec3(0.3, 0.59, 0.11)), 0.04); }
`;
function photoMat(ctx, mat, kind, wx, uNear = null) {
  const sets = SETS[kind], far = !!uNear;
  // shared sampler2DArrays (one unit per map for all sets): colour only on the far level and on low/medium
  const maps = far || PHQ.value < 0.5 ? 'C' : 'CNR';
  const key = 'greekPh-' + kind + (far ? '-far' : '') + (wx ? '-wx' : '') + '-' + maps;
  mat.onBeforeCompile = (sh) => {
    if (sets.length) Object.assign(sh.uniforms, photoArrayUniforms(sets, maps));
    if (far) sh.uniforms.uGkNear = uNear;
    let vp = 'varying vec2 vGkUv; varying vec3 vGkW; varying float vGkK; attribute float aSk;\n';
    if (far) vp += 'attribute float aCl;\nuniform float uGkNear[' + MAX_CL + '];\n';
    let vb = 'vGkUv = uv; vGkK = ' + (kind === 'roof' || kind === 'paint' ? 'aSk' : '0.0') + ';\n';
    if (far) vb += 'if ( uGkNear[ int( aCl + 0.5 ) ] > 0.5 ) transformed = vec3( 0.0 );\n';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vp)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vb)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGkW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    if (!sets.length) return;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGkUv; varying vec3 vGkW; varying float vGkK;\n' + photoArrayPars(sets, maps) + GK_COMMON);
    // --- colour (replaces the procedural map sample when the photo set is in)
    let col = 'int gkS = 0; vec2 gkUv = vGkUv; int gkKi = int( vGkK + 0.5 );\n';
    if (kind === 'wall') col += `
      if ( uBrickOn > 0.5 ) {
        gkS = 1; gkUv = vGkUv / vec2( 2.05, 1.65 );   // Bricks101 at real scale: ~10 bricks x 24 courses per tile
        vec3 pb = phTC( PH_BRICK, gkUv ).rgb * 0.92;
        float wy = vGkW.y;                          // light grime / rising damp at grade
        pb *= 1.0 - 0.16 * ( 1.0 - smoothstep( 0.05, 0.9, wy ) ) * ( 0.75 + 0.25 * sin( vGkUv.x * 2.3 ) );
        diffuseColor.rgb *= pb;
      }`;
    else if (kind === 'roof') col += `
      if ( gkKi == 0 && uSlateOn > 0.5 ) { gkS = 2; gkUv = vGkUv / 2.5; diffuseColor.rgb *= phTC( PH_SLATE, gkUv ).rgb * 2.1; }
      else if ( gkKi == 1 && uRooftileOn > 0.5 ) { gkS = 3; gkUv = vGkUv / vec2( 3.0, 2.7 ); diffuseColor.rgb *= phTC( PH_ROOFTILE, gkUv ).rgb / max( vColor, vec3( 0.05 ) ); }`;
    else if (kind === 'paint') col += `
      if ( gkKi == 1 && uLimestoneOn > 0.5 ) {      // Indiana limestone dressings (travertine set warmed + desaturated)
        gkS = 4; gkUv = vGkUv / 3.3; vec3 ps = phTC( PH_LIMESTONE, gkUv ).rgb;
        ps = mix( vec3( gkLum( ps ) ), ps, 0.38 ) * vec3( 1.05, 1.0, 0.88 ) * 1.04;
        diffuseColor.rgb *= ps / gkLum( vColor );
      } else if ( gkKi == 2 && uConcreteOn > 0.5 ) { gkS = 5; gkUv = vGkUv / 3.0; diffuseColor.rgb *= phTC( PH_CONCRETE, gkUv ).rgb * 0.85 / gkLum( vColor ); }
      if ( gkKi > 0 ) diffuseColor.rgb *= 1.0 - 0.12 * ( 1.0 - smoothstep( 0.0, 0.6, vGkW.y ) );   // grime at grade on stone`;
    const hasMap = kind !== 'paint';
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', col + (hasMap ? '\nif ( gkS == 0 ) {\n#include <map_fragment>\n}\n' : '\n'));
    if (maps === 'C') return; // far level / low+medium: colour only
    // --- packed roughness / AO (R = roughness, G = AO) on high
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      if ( gkS > 0 && uPHQ > 0.5 ) {
        vec3 rah; ${pick(kind, 'R', 'rah')}
        roughnessFactor = mix( 0.62, 0.97, rah.r );
        diffuseColor.rgb *= mix( 1.0, rah.g, 0.7 );
      }`);
    // --- normal: photo normal replaces the procedural one
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `
      if ( gkS > 0 ) { if ( uPHQ > 0.5 ) { vec3 gkN; ${pick(kind, 'N', 'gkN')} normal = gkNormal( normal, - vViewPosition, gkUv, gkN, ${kind === 'paint' ? '0.7' : '1.0'} ); } }
      else {
      #include <normal_fragment_maps>
      }`);
  };
  if (wx) weatherize(ctx, mat, wx);
  mat.customProgramCacheKey = () => key; // after weatherize: its default key is shared by every chained material
  return mat;
}
// GLSL statement sampling the active set (gkS) of a material kind into variable v (one array sample)
function pick(kind, slot, v) {
  if (kind === 'wall') return `${v} = phT${slot}( PH_BRICK, gkUv ).rgb;`;
  if (kind === 'roof') return `${v} = phT${slot}( gkS == 2 ? PH_SLATE : PH_ROOFTILE, gkUv ).rgb;`; // one sample, layer selected
  return `${v} = phT${slot}( gkS == 4 ? PH_LIMESTONE : PH_CONCRETE, gkUv ).rgb;`;
}
