// University Book Store (360 W State St, NE corner of State & Grant, West Lafayette): walk-in interior.
// Two retail levels inside the real footprint: the street-level sales floor (Purdue apparel, hats, gifts &
// souvenirs, kids, Harry's Chocolate Shop / Triple XXX licensed lines, fitting rooms, checkout cash-wrap with
// queue) under a double-height front hall whose storefront windows and doors line up with the exterior State St
// bays and Grant St punched windows; and an upper mezzanine level (textbooks & course materials by course,
// order pickup / rental returns counter, school supplies & calculators, graduation & diploma frames), reached by
// an open two-flight stair and an elevator. The octagonal corner tower is the exterior's sealed display vitrine;
// inside, its back walls carry the store name behind the checkout. Local frame: x = east, z = south (rot 0),
// origin at world (322, 315).
// Referenced (purdueu.com, Purdue Libraries, Purdue Exponent): name and address, supplying Purdue since 1939, Purdue
// Pete drawn for the store in 1940, departments (Men/Women/Kids/Gifts/Holiday/Graduation/Textbooks, Harry's, Triple
// XXX, Champion, Vera Bradley), textbook buy/sell/rent, free dorm delivery, limited postal station, UPS Access Point,
// "Official Textbook Source for Purdue Athletics". Layout, fixtures and finishes are estimates.
import * as THREE from 'three';
import {
  buildMerchAtlas, buildSignAtlas, drawWood, drawTile, drawCarpet, drawCeil, drawSlat, drawOak, drawMat, drawPeg, COURSES, DEPTS,
} from './bookstore_art.js';

const ORIGIN = [322, 315];
const INSET = 0.5;          // outer wall centreline inside the footprint
const AP_LINE = 4.5;        // tower lining wall centreline (exterior octagon apothem is 4.2)
const F2 = 4.7, C1 = 4.2, C2 = 8.4, EDGE = 23.5; // upper floor level, slab soffit, top ceiling, mezzanine edge (z)
const INTERSECTION = [314.6, 364.7];
const RISE = F2 / 26, RUN = 0.28;

export function meta() {
  return {
    name: 'University Book Store',
    origin: ORIGIN, rot: 0,
    doors: [
      { out: [17.87, 41.8], outYaw: Math.PI, in: [18.0, 36.4], inYaw: 0, label: 'State St' },
      { out: [31.84, 42.1], outYaw: Math.PI, in: [31.95, 36.7], inYaw: 0, label: 'State St (east)' },
      { out: [-1.95, 9.75], outYaw: Math.PI / 2, in: [4.3, 9.7], inYaw: -Math.PI / 2, label: 'Grant St' },
    ],
    light: { color: 0xfff4e4, ground: 0xc9bb9f, hemi: 1.35, dir: 0.9, dirColor: 0xffefda, env: 0.34, sun: 0.3, exposure: 0.98 },
  };
}

// ------------------------------------------------------------------ footprint helpers (match landmarks/bookstore.js)
const area2 = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s; };
function cleanPoly(P, eps = 0.15) {
  const out = [];
  for (const p of P) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > eps) out.push(p); }
  const res = [];
  for (let i = 0; i < out.length; i++) {
    const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (l > 0 && Math.abs(cr) / l < 0.02) continue;
    res.push(b);
  }
  return res;
}
function edgesOf(P) {
  return P.map((a, i) => { const b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), d = [dx / len, dz / len]; return { i, a, b, len, d, n: [-d[1], d[0]] }; });
}
function pip(P, x, z) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }
function xLines(l1, l2) { const den = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0]; const t = ((l2.p[0] - l1.p[0]) * l2.d[1] - (l2.p[1] - l1.p[1]) * l2.d[0]) / den; return [l1.p[0] + l1.d[0] * t, l1.p[1] + l1.d[1] * t]; }
function clipZ(poly, z0, keepBelow) { // Sutherland-Hodgman against z = z0
  const inside = (p) => (keepBelow ? p[1] <= z0 : p[1] >= z0), out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) { const t = (z0 - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, z0]); }
  }
  return out;
}

/** Exterior geometry in world coords: oriented polygon, octagonal tower centre/rotation, street bays. */
function exterior(lm) {
  let P = []; for (let i = 0; i < lm.p.length; i += 2) P.push([lm.p[i], lm.p[i + 1]]);
  P = cleanPoly(P); if (area2(P) > 0) P = P.slice().reverse();
  let ci = 0, cd = Infinity;
  P.forEach(([x, z], i) => { const d = Math.hypot(x - INTERSECTION[0], z - INTERSECTION[1]); if (d < cd) { cd = d; ci = i; } });
  const Pa = P[ci];
  const nb = [P[(ci + 1) % P.length], P[(ci - 1 + P.length) % P.length]].sort((u, v) => Math.hypot(u[0] - Pa[0], u[1] - Pa[1]) - Math.hypot(v[0] - Pa[0], v[1] - Pa[1]))[0];
  const cham = Math.hypot(nb[0] - Pa[0], nb[1] - Pa[1]) < 6 ? [(nb[0] + Pa[0]) / 2, (nb[1] + Pa[1]) / 2] : Pa;
  const toI = [INTERSECTION[0] - cham[0], INTERSECTION[1] - cham[1]], li = Math.hypot(...toI), dirI = [toI[0] / li, toI[1] / li];
  const C = [cham[0] - dirI[0] * 3.65, cham[1] - dirI[1] * 3.65], th0 = Math.atan2(dirI[1], dirI[0]) - Math.PI / 8;
  const RT = 4.2 / Math.cos(Math.PI / 8) + 0.3, feats = [];
  for (const e of edgesOf(P)) {
    const fx = e.a[0] - C[0], fz = e.a[1] - C[1], bq = 2 * (fx * e.d[0] + fz * e.d[1]), cq = fx * fx + fz * fz - RT * RT, disc = bq * bq - 4 * cq;
    let parts = [[0, e.len]];
    if (disc > 0) { const s1 = (-bq - Math.sqrt(disc)) / 2, s2 = (-bq + Math.sqrt(disc)) / 2; parts = [[0, Math.min(e.len, s1)], [Math.max(0, s2), e.len]].filter(([u, v]) => v - u > 0.05); }
    const side = e.n[0] < -0.85 ? 'W' : e.n[1] > 0.85 ? 'S' : null;
    for (const [u, v] of parts) {
      const a = [e.a[0] + e.d[0] * u, e.a[1] + e.d[1] * u], b = [e.a[0] + e.d[0] * v, e.a[1] + e.d[1] * v], len = v - u;
      if (!side || len < 3) continue;
      const near = Math.hypot(a[0] - C[0], a[1] - C[1]) < Math.hypot(b[0] - C[0], b[1] - C[1]) ? 0 : 1;
      const bays = Math.max(1, Math.round(len / 6.4)), bw = len / bays;
      for (let k = 0; k < bays; k++) {
        if (near === 0 ? k === 0 : k === bays - 1) continue; // lettering bay
        const t = (k + 0.5) * bw, m = [a[0] + e.d[0] * t, a[1] + e.d[1] * t], at = (o) => [m[0] + e.d[0] * o, m[1] + e.d[1] * o];
        if (side === 'W') {
          feats.push({ kind: 'win', side, c: at(-bw / 4), w: 1.4, y0: 1.2, y1: 3.5 }, { kind: 'win', side, c: at(bw / 4), w: 1.4, y0: 1.2, y1: 3.5 });
          if (k % 3 === 1) feats.push({ kind: 'door', side, c: m, w: 1.2, y0: 0, y1: 2.5 });
        } else {
          const gw = bw - 1.3, door = k % 2 === 1;
          feats.push({ kind: 'store', side, c: m, w: gw, y0: 0.65, y1: 3.95, door });
          if (door) feats.push({ kind: 'sdoor', side, c: m, w: 1.8, y0: 0, y1: 2.6 });
        }
      }
    }
  }
  return { P, C, th0, dirI, feats };
}

// ------------------------------------------------------------------ fast vertex-coloured batch (atlas UVs)
const FACES = [
  { n: [1, 0, 0], v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { n: [-1, 0, 0], v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { n: [0, 1, 0], v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { n: [0, -1, 0], v: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
  { n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];
const COLS = new Map();
function col(h) { let c = COLS.get(h); if (!c) { c = new THREE.Color(h); COLS.set(h, c); } return c; }
const TRI = [0, 1, 2, 0, 2, 3];

class Batch {
  constructor(cells) { this.cells = cells; this.p = []; this.n = []; this.u = []; this.c = []; const W = cells.white; this.wu = (W.u0 + W.u1) / 2; this.wv = (W.v0 + W.v1) / 2; }
  _quad(P, nx, ny, nz, UV, c) {
    for (const i of TRI) { this.p.push(P[i][0], P[i][1], P[i][2]); this.n.push(nx, ny, nz); if (UV) this.u.push(UV[i][0], UV[i][1]); else this.u.push(this.wu, this.wv); this.c.push(c.r, c.g, c.b); }
  }
  _uv(name) { const q = this.cells[name] || this.cells.white; return [[q.u0, q.v0], [q.u1, q.v0], [q.u1, q.v1], [q.u0, q.v1]]; }
  /** box centred at (x,y,z); o: { ry, c, front (cell on +z face), fc, top (cell on +y), tc, skip (bitmask of faces) } */
  box(x, y, z, w, h, d, o = {}) {
    const ry = o.ry || 0, cs = Math.cos(ry), sn = Math.sin(ry), c0 = col(o.c || '#ffffff'), hw = w / 2, hh = h / 2, hd = d / 2;
    for (let f = 0; f < 6; f++) {
      if (o.skip && (o.skip & (1 << f))) continue;
      const F = FACES[f]; let UV = null, c = c0;
      if (f === 4 && o.front) { UV = this._uv(o.front); c = col(o.fc || '#ffffff'); }
      if (f === 2 && o.top) { UV = this._uv(o.top); c = col(o.tc || '#ffffff'); }
      const P = F.v.map((v) => { const lx = v[0] * hw, ly = v[1] * hh, lz = v[2] * hd; return [x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs]; });
      this._quad(P, F.n[0] * cs + F.n[2] * sn, F.n[1], -F.n[0] * sn + F.n[2] * cs, UV, c);
    }
    return this;
  }
  /** vertical/tilted rectangle facing +z rotated by ry (and tilted by rx first). o: { ry, rx, cell, c, double } */
  plane(x, y, z, w, h, o = {}) {
    const ry = o.ry || 0, rx = o.rx || 0, cs = Math.cos(ry), sn = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    const tf = (lx, ly, lz) => { const y1 = ly * cx - lz * sx, z1 = ly * sx + lz * cx; return [x + lx * cs + z1 * sn, y + y1, z - lx * sn + z1 * cs]; };
    const P = [tf(-w / 2, -h / 2, 0), tf(w / 2, -h / 2, 0), tf(w / 2, h / 2, 0), tf(-w / 2, h / 2, 0)];
    const nz0 = cx, ny0 = sx; // normal (0,0,1) after rx: (0, -sx?, cx) -> rotate: y = -lz*sx => -sx
    const n = [ny0 * 0 + nz0 * sn, -sx, nz0 * cs];
    const UV = o.cell ? this._uv(o.cell) : null, c = col(o.c || '#ffffff');
    this._quad(P, n[0], n[1], n[2], UV, c);
    if (o.double) { const Q = [P[1], P[0], P[3], P[2]]; const U2 = UV; this._quad(Q, -n[0], -n[1], -n[2], U2, c); }
    return this;
  }
  /** copy a (non-indexed) prototype geometry through a matrix */
  geo(g, m, c = '#ffffff') {
    const P = g.attributes.position.array, N = g.attributes.normal.array, e = m.elements, cc = col(c);
    const nm = new THREE.Matrix3().getNormalMatrix(m).elements;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      this.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      const a = N[i], b = N[i + 1], d = N[i + 2]; let nx = nm[0] * a + nm[3] * b + nm[6] * d, ny = nm[1] * a + nm[4] * b + nm[7] * d, nz = nm[2] * a + nm[5] * b + nm[8] * d;
      const L = Math.hypot(nx, ny, nz) || 1; this.n.push(nx / L, ny / L, nz / L); this.u.push(this.wu, this.wv); this.c.push(cc.r, cc.g, cc.b);
    }
    return this;
  }
  mesh(mat, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); return m;
  }
}
const proto = (g) => (g.index ? g.toNonIndexed() : g);
const M4 = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
function quadGeo(a, b, c, d) { // two triangles a-b-c, a-c-d (double sided via material)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); return g;
}

// ------------------------------------------------------------------ build
export async function build(ctx, K) {
  const lm = ctx.data.landmarks.bookstore;
  const EX = exterior(lm);
  const L = (p) => [p[0] - ORIGIN[0], p[1] - ORIGIN[1]];
  const FP = EX.P.map(L), TC = L(EX.C), th0 = EX.th0;
  const R = K.rand;
  const pick = (a) => a[Math.floor(R() * a.length)];

  // ---------- materials
  const MA = buildMerchAtlas(), SA = buildSignAtlas();
  if (MA.pages.length > 1) console.warn('[bookstore] merch atlas spilled onto', MA.pages.length, 'pages');
  const merchMat = new THREE.MeshStandardMaterial({ map: MA.texture(0), vertexColors: true, alphaTest: 0.45, roughness: 0.82 }); merchMat.name = 'ubsMerch';
  const signMats = SA.pages.map((p, i) => { const t = SA.texture(i), m = new THREE.MeshStandardMaterial({ map: t, emissive: new THREE.Color('#ffffff'), emissiveMap: t, emissiveIntensity: 0.32, alphaTest: 0.45, roughness: 0.55 }); m.name = 'ubsSigns' + i; return m; });
  const MB = new Batch(MA.pageCells[0]), SBs = SA.pages.map((p, i) => new Batch(SA.pageCells[i]));
  const SB = { plane(x, y, z, w, h, o) { const c = SA.cells[o.cell]; SBs[c ? c.page : 0].plane(x, y, z, w, h, o); return SB; } };
  const oakTex = K.tex('oak', 256, 256, drawOak);
  K.mat('tile', { map: K.tex('tile', 512, 512, drawTile), roughness: 0.32 });
  K.mat('wood', { map: K.tex('wood', 512, 512, drawWood), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  K.mat('carpet', { map: K.tex('carpet', 256, 256, drawCarpet), roughness: 0.95 });
  K.mat('mat', { map: K.tex('mat', 64, 64, drawMat), roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  K.mat('wall', { color: '#e9e3d5', roughness: 0.9 });
  K.mat('wallBlack', { color: '#1d1d1f', roughness: 0.8 });
  K.mat('wallGold', { color: '#cdb68b', roughness: 0.8 });
  K.mat('wallChar', { color: '#3a372f', roughness: 0.85, emissive: new THREE.Color('#1a170f') });
  K.mat('ceil', { map: K.tex('ceil', 128, 128, drawCeil), roughness: 0.95 });
  K.mat('ceilDark', { color: '#2b2b2e', roughness: 0.95 });
  K.mat('light', { color: '#ffffff', emissive: new THREE.Color('#fff2dc'), emissiveIntensity: 1.35, roughness: 0.4 });
  K.mat('xmas', { color: '#2c5a2e', roughness: 0.85 });
  K.mat('oldGold', { color: '#cfb991', roughness: 0.55, metalness: 0.15 });
  K.mat('chrome', { color: '#c8ccd0', metalness: 0.9, roughness: 0.22 });
  K.mat('blackMetal', { color: '#1f1f21', metalness: 0.5, roughness: 0.45 });
  K.mat('oak', { map: oakTex, roughness: 0.55 });
  K.mat('whiteLam', { color: '#f4f3ef', roughness: 0.45 });
  K.mat('slat', { map: K.tex('slat', 128, 128, drawSlat), roughness: 0.6 });
  K.mat('peg', { map: K.tex('peg', 128, 128, drawPeg), roughness: 0.7 });
  K.mat('glass', new THREE.MeshStandardMaterial({ color: '#d6e6ec', transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }));
  K.mat('alum', { color: '#3b3936', metalness: 0.6, roughness: 0.4 });
  K.mat('counterTop', { color: '#f3f1eb', roughness: 0.22 });
  K.mat('rubber', { color: '#2a2a2a', roughness: 0.9 });
  K.mat('duct', { color: '#3c3c40', metalness: 0.65, roughness: 0.45 });
  K.mat('plant', { color: '#3d6a33', roughness: 0.8 });
  K.mat('pot', { color: '#2a2a2a', roughness: 0.55 });
  K.mat('steel', { color: '#b9bdc1', metalness: 0.85, roughness: 0.28 });
  K.mat('curtain', { color: '#1c1c1e', roughness: 0.95 });
  K.mat('mirror', { color: '#e4ebef', metalness: 1.0, roughness: 0.04 });
  K.mat('gold', { color: '#cfb991', metalness: 0.35, roughness: 0.4 });
  K.mat('mannequin', { color: '#f2f0ec', roughness: 0.3 });

  // ---------- outline: footprint inset, chamfer replaced by the tower lining (octagon facets facing the store)
  const lines = [], tagOf = [];
  for (let i = 0; i < FP.length; i++) {
    const a = FP[i], b = FP[(i + 1) % FP.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let n = [-d[1], d[0]]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!pip(FP, m[0] + n[0] * 0.1, m[1] + n[1] * 0.1)) n = [-n[0], -n[1]];
    const isCham = Math.hypot(...[0, 1].map((k) => m[k] - TC[k])) < 4.6 && len < 6;
    if (isCham) {
      const ks = [];
      for (let k = 0; k < 8; k++) { const t = th0 + (k + 0.5) * Math.PI / 4, nn = [Math.cos(t), Math.sin(t)]; if (nn[0] * EX.dirI[0] + nn[1] * EX.dirI[1] <= 0.3) ks.push({ k, nn }); }
      const toA = [a[0] - TC[0], a[1] - TC[1]];
      if (ks[0].nn[0] * toA[0] + ks[0].nn[1] * toA[1] < ks[ks.length - 1].nn[0] * toA[0] + ks[ks.length - 1].nn[1] * toA[1]) ks.reverse();
      for (const { nn } of ks) { lines.push({ p: [TC[0] + nn[0] * AP_LINE, TC[1] + nn[1] * AP_LINE], d: [-nn[1], nn[0]], nIn: nn }); tagOf.push('T'); }
      continue;
    }
    lines.push({ p: [a[0] + n[0] * INSET, a[1] + n[1] * INSET], d, nIn: n });
    tagOf.push(n[0] > 0.85 ? 'W' : n[1] < -0.85 ? 'S' : '-'); // inward normal +x => Grant St wall; -z => State St wall
  }
  const S = lines.map((l, i) => xLines(lines[(i - 1 + lines.length) % lines.length], l));
  const U = clipZ(S, EDGE, true), FRONT = clipZ(S, EDGE, false);
  const westX = (z) => { const i = tagOf.indexOf('W'), a = S[i], b = S[(i + 1) % S.length]; return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + 0.1; }; // inner face
  const southZ = (x) => { const i = tagOf.indexOf('S'), a = S[i], b = S[(i + 1) % S.length]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]) - 0.1; };
  const facing = (n) => Math.atan2(n[0], n[1]);
  /** nearest outer-wall point (on the inner face + off) and the yaw facing into the room */
  const snap = (px, pz, off = 0.1) => {
    let best = null;
    for (let i = 0; i < S.length; i++) {
      const a = S[i], b = S[(i + 1) % S.length], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L2)), qx = a[0] + dx * t, qz = a[1] + dz * t, d = Math.hypot(px - qx, pz - qz);
      if (!best || d < best.d) best = { d, i, qx, qz };
    }
    const n = lines[best.i].nIn;
    return { x: best.qx + n[0] * off, z: best.qz + n[1] * off, ry: Math.atan2(n[0], n[1]), n };
  };

  // ---------- floors & ceilings
  K.floor('tile', S, 0, { tile: 1.2 });
  const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  K.floor('wood', rect(20.3, 13.6, 28.6, 23.3), 0.004, { tile: 1.2 });          // men's (east wing)
  K.floor('wood', rect(21.2, 24.0, 28.7, 36.0), 0.004, { tile: 1.2 });          // women's / tees
  K.floor('wood', rect(29.1, 32.5, 34.7, 37.2), 0.004, { tile: 1.2 });          // hats
  K.floor('wood', rect(2.0, 12.2, 12.4, 20.4), 0.004, { tile: 1.2 });           // kids / game day
  K.floor('carpet', U, F2, { tile: 0.6, walk: true, thick: 0.5 });
  K.floor('wood', rect(westX(17.3) + 0.3, 17.3, 28.6, EDGE - 0.02), F2 + 0.004, { tile: 1.2 }); // upper front aisle
  K.floor('wood', rect(14.2, 1.4, 15.6, 17.3), F2 + 0.004, { tile: 1.2 });
  K.ceiling('ceil', U, C1, { tile: 0.61 });
  K.ceiling('ceil', U, C2, { tile: 0.61 });
  K.ceiling('ceilDark', FRONT, C2, { tile: 2 });
  // slab edge fascia + soffit band
  const eX0 = westX(EDGE), eX1 = snap(29.2, EDGE, 0.1).x, fasc0 = 4.9;
  K.box('wallBlack', (fasc0 + eX1) / 2, (C1 + F2) / 2, EDGE + 0.12, eX1 - fasc0, F2 - C1, 0.24, { solid: false });
  K.box('oldGold', (fasc0 + eX1) / 2, C1 - 0.025, EDGE + 0.12, eX1 - fasc0, 0.05, 0.27, { solid: false });

  // ---------- outer walls with the real openings
  const merge = (rects) => {
    const pts = [...new Set(rects.flatMap((r) => [r.a, r.b]))].sort((p, q) => p - q), out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], cov = rects.filter((r) => r.a <= a + 1e-6 && r.b >= b - 1e-6);
      if (!cov.length) continue;
      const y0 = Math.min(...cov.map((r) => r.y0)), y1 = Math.max(...cov.map((r) => r.y1)), last = out[out.length - 1];
      if (last && Math.abs(last.b - a) < 1e-6 && last.y0 === y0 && last.y1 === y1) last.b = b; else out.push({ a, b, y0, y1 });
    }
    return out;
  };
  for (let i = 0; i < S.length; i++) {
    const a = S[i], b = S[(i + 1) % S.length], tag = tagOf[i], ln = lines[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], nI = ln.nIn, ry = Math.atan2(-u[1], u[0]);
    const at = (s, off) => [a[0] + u[0] * s + nI[0] * off, a[1] + u[1] * s + nI[1] * off];
    const fts = EX.feats.filter((f) => f.side === tag).map((f) => { const c = L(f.c); return { ...f, s: (c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1] }; });
    const ops = merge(fts.map((f) => ({ a: f.s - f.w / 2, b: f.s + f.w / 2, y0: f.y0, y1: f.y1 })));
    K.wall(tag === 'T' ? 'wallChar' : 'wall', a[0], a[1], b[0], b[1], { h: C2, t: 0.2, openings: ops });
    if (tag === 'T') { const m = at(0.04, 0.115); K.box('oldGold', m[0], C2 / 2, m[1], 0.05, C2, 0.03, { ry, solid: false }); }
    // fixture valances: a black band with a gold pinstripe at the head of the walls on both levels
    {
      const za = a[1], zb = b[1], tAt = (z) => Math.max(0, Math.min(1, (z - za) / (zb - za || 1e-9)));
      const span = (below) => { // part of the edge (metres along) on one side of the mezzanine line
        if (Math.abs(zb - za) < 1e-6) return (za <= EDGE) === below ? [0, len] : null;
        const t = tAt(EDGE), lo = below === (zb > za) ? [0, t] : [t, 1];
        return lo[1] - lo[0] > 0.01 ? [lo[0] * len, lo[1] * len] : null;
      };
      const band = (sp, y0, y1) => {
        if (!sp || sp[1] - sp[0] < 0.3) return;
        const m = at((sp[0] + sp[1]) / 2, 0.115);
        K.box('wallBlack', m[0], (y0 + y1) / 2, m[1], sp[1] - sp[0], y1 - y0, 0.035, { ry, solid: false });
        const g = at((sp[0] + sp[1]) / 2, 0.138);
        K.box('oldGold', g[0], y0 + 0.07, g[1], sp[1] - sp[0], 0.045, 0.012, { ry, solid: false });
      };
      if (tag !== 'T') {
        band(span(true), 3.66, C1 - 0.02);
        band(span(true), C2 - 0.62, C2 - 0.02);
        band(span(false), C2 - 0.72, C2 - 0.02);
      }
    }
    // baseboards (ground) between door openings; upper-level baseboard where the wall bounds the mezzanine
    const doorOps = ops.filter((o) => o.y0 < 0.3);
    let s0 = 0;
    for (const o of [...doorOps, { a: len, b: len }]) {
      if (o.a - s0 > 0.05) { const m = at((s0 + o.a) / 2, 0.11); K.box('rubber', m[0], 0.05, m[1], o.a - s0, 0.1, 0.02, { ry, solid: false }); }
      s0 = o.b;
    }
    { // upper baseboard over the part of the edge with z <= EDGE
      let sa = 0, sb = len; const za = a[1], zb = b[1];
      if (za > EDGE && zb > EDGE) sb = -1; else if (za > EDGE) sa = (EDGE - za) / (zb - za) * len; else if (zb > EDGE) sb = (EDGE - za) / (zb - za) * len;
      if (sb - sa > 0.1 && tag !== 'T') { const m = at((sa + sb) / 2, 0.11); K.box('rubber', m[0], F2 + 0.05, m[1], sb - sa, 0.1, 0.02, { ry, solid: false }); }
    }
    // reveals (jamb linings) from the facade to the wall's inner face
    const D = INSET + 0.1, cOff = (0.1 - INSET) / 2;
    const jamb = (s, y0, y1) => { if (y1 - y0 < 0.02) return; const m = at(s, cOff); K.box('alum', m[0], (y0 + y1) / 2, m[1], 0.06, y1 - y0, D, { ry, solid: false }); };
    ops.forEach((o, k) => {
      const prev = ops[k - 1], next = ops[k + 1];
      const pTouch = prev && Math.abs(prev.b - o.a) < 1e-4, nTouch = next && Math.abs(next.a - o.b) < 1e-4;
      if (!pTouch) jamb(o.a, o.y0, o.y1); else { jamb(o.a, Math.min(o.y0, prev.y0), Math.max(o.y0, prev.y0)); jamb(o.a, Math.min(o.y1, prev.y1), Math.max(o.y1, prev.y1)); }
      if (!nTouch) jamb(o.b, o.y0, o.y1);
      const m = at((o.a + o.b) / 2, cOff);
      K.box('alum', m[0], o.y1 + 0.02, m[1], o.b - o.a, 0.04, D, { ry, solid: false });
      if (o.y0 > 0.05) {
        const s2 = at((o.a + o.b) / 2, cOff + 0.05);
        K.box(tag === 'W' ? 'oak' : 'alum', s2[0], o.y0 - 0.02, s2[1], o.b - o.a + 0.04, 0.04, D + 0.1, { ry, solid: false });
      }
    });
    // glazing, mullions, doors
    const gOff = -INSET + 0.06;
    const glass = (s, w, y0, y1) => { const m = at(s, gOff); K.plane('glass', m[0], (y0 + y1) / 2, m[1], w, y1 - y0, { ry: ry }); };
    const mull = (s, y0, y1, wd = 0.06) => { const m = at(s, gOff + 0.03); K.box('alum', m[0], (y0 + y1) / 2, m[1], wd, y1 - y0, 0.08, { ry, solid: false }); };
    const rail = (s, w, y) => { const m = at(s, gOff + 0.03); K.box('alum', m[0], y, m[1], w, 0.07, 0.08, { ry, solid: false }); };
    for (const f of fts) {
      if (f.kind === 'win') { glass(f.s, f.w, f.y0, f.y1); mull(f.s, f.y0, f.y1, 0.05); rail(f.s, f.w, 2.65); }
      if (f.kind === 'store') {
        const dw = f.door ? 1.8 : 0, x0 = f.s - f.w / 2, x1 = f.s + f.w / 2;
        if (f.door) { glass((x0 + f.s - dw / 2) / 2, f.s - dw / 2 - x0, f.y0, f.y1); glass((x1 + f.s + dw / 2) / 2, x1 - f.s - dw / 2, f.y0, f.y1); glass(f.s, dw, 2.68, f.y1); rail(f.s, dw, 2.64); }
        else glass(f.s, f.w, f.y0, f.y1);
        for (const t of [-f.w / 2, -f.w / 6, f.w / 6, f.w / 2]) if (!f.door || Math.abs(t) > dw / 2 + 0.05) mull(f.s + t, f.y0, f.y1);
        rail(f.s, f.w, 3.2); rail(f.s, f.w, f.y0 + 0.03);
        if (f.door) { mull(f.s - dw / 2, 0, f.y1); mull(f.s + dw / 2, 0, f.y1); }
      }
      if (f.kind === 'sdoor' || f.kind === 'door') {
        const nL = f.kind === 'sdoor' ? 2 : 1, lw = f.w / nL, hgt = f.y1 - 0.03, off = -INSET + 0.14;
        for (let l = 0; l < nL; l++) {
          const sc = f.s - f.w / 2 + lw * (l + 0.5), m = at(sc, off);
          K.plane('glass', m[0], hgt / 2, m[1], lw - 0.1, hgt - 0.3, { ry });
          for (const t of [-lw / 2 + 0.04, lw / 2 - 0.04]) { const q = at(sc + t, off); K.box('alum', q[0], hgt / 2, q[1], 0.08, hgt, 0.06, { ry, solid: false }); }
          for (const [y, h] of [[0.1, 0.2], [hgt - 0.04, 0.08]]) K.box('alum', m[0], y, m[1], lw - 0.04, h, 0.06, { ry, solid: false });
          const pb = at(sc, off + 0.07); K.box('chrome', pb[0], 1.05, pb[1], lw - 0.25, 0.04, 0.04, { ry, solid: false });
        }
        // thick enough that the camera boom (sampled every ~0.23 m) cannot slip through the closed doors
        const m = at(f.s, -0.17); K.solid(m[0], m[1], f.w + 0.1, 0.52, { ry, y0: 0, y1: 3 });
        const ex = at(f.s, 0.14); SB.plane(ex[0], f.kind === 'sdoor' ? 4.25 : f.y1 + 0.4, ex[1], 0.38, 0.16, { ry: facing(nI), cell: 'exit' });
        const mt = at(f.s, 1.2); K.floor('mat', rect(-f.w / 2 - 0.3, -1.0, f.w / 2 + 0.3, 1.0).map(([px, pz]) => [mt[0] + px * u[0] + pz * nI[0], mt[1] + px * u[1] + pz * nI[1]]), 0.008, { tile: 0.5 });
        SB.plane(mt[0], 0.016, mt[1], 1.15, 1.15, { rx: -Math.PI / 2, ry: Math.atan2(-nI[0], -nI[1]), cell: 'motionP' });
      }
    }
  }

  // ---------- columns (through both levels) and stair
  const COLS_XZ = [[6.8, 8.8], [12.8, 8.8], [6.8, 16.6], [12.8, 16.6], [16.3, 23.2], [22.6, 23.2]];
  for (const [x, z] of COLS_XZ) {
    K.box('wall', x, C2 / 2, z, 0.5, C2, 0.5);
    K.box('rubber', x, 0.06, z, 0.54, 0.12, 0.54, { solid: false }); K.box('rubber', x, F2 + 0.06, z, 0.54, 0.12, 0.54, { solid: false });
  }
  const SZ = 24.85, SW = 2.2, sz0 = SZ - SW / 2, sz1 = SZ + SW / 2;
  const f1 = K.stairs('wallBlack', 13.6, SZ, -1, 0, SW, 13, RISE, RUN, 0, { solidBelow: true });
  K.box('wallBlack', f1.x - 0.7, f1.y / 2, SZ, 1.4, f1.y, SW, { walk: true }); K.box('oak', f1.x - 0.7, f1.y + 0.01, SZ, 1.42, 0.02, SW + 0.02, { solid: false });
  const f2 = K.stairs('wallBlack', f1.x - 1.4, SZ, -1, 0, SW, 13, RISE, RUN, f1.y, { solidBelow: true });
  K.box('wallBlack', (f2.x + f1.x - 1.4) / 2, f1.y / 2, SZ, f1.x - 1.4 - f2.x, f1.y, SW - 0.02);
  for (let i = 0; i < 26; i++) { // nosings
    const fl = i < 13 ? 0 : 1, j = i % 13, x0 = fl ? f1.x - 1.4 : 13.6, y = (fl ? f1.y : 0) + (j + 1) * RISE;
    K.box('oak', x0 - RUN * (j + 0.5), y + 0.012, SZ, RUN + 0.02, 0.024, SW + 0.02, { solid: false });
    K.box('blackMetal', x0 - RUN * j - 0.02, y + 0.026, SZ, 0.04, 0.006, SW - 0.02, { solid: false });
  }
  const topX0 = westX(EDGE) - 0.15, topLand = rect(topX0, EDGE - 0.02, f2.x, sz1);
  K.floor('carpet', topLand, F2, { tile: 0.6, walk: true, thick: 0.3 });
  K.ceiling('ceil', topLand, F2 - 0.3, { tile: 0.61 });
  K.box('whiteLam', (topX0 + f2.x) / 2, F2 - 0.15, sz1 + 0.02, f2.x - topX0, 0.3, 0.04, { solid: false });
  // glass balustrades + handrails (stair sides, landing, mezzanine edge)
  const HR = 0.95;
  const sidePts = [[13.6 + 0.02, 0], [f1.x, f1.y], [f1.x - 1.4, f1.y], [f2.x, f2.y]];
  const balustrade = (pts, z) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [xa, ya] = pts[i], [xb, yb] = pts[i + 1];
      K.add('glass', quadGeo([xa, ya + 0.1, z], [xb, yb + 0.1, z], [xb, yb + HR - 0.05, z], [xa, ya + HR - 0.05, z]));
      const Lh = Math.hypot(xb - xa, yb - ya);
      K.box('oak', (xa + xb) / 2, (ya + yb) / 2 + HR, z, Lh, 0.05, 0.07, { rz: Math.atan2(yb - ya, xb - xa), solid: false });
      K.box('steel', (xa + xb) / 2, (ya + yb) / 2 + 0.06, z, Lh, 0.03, 0.04, { rz: Math.atan2(yb - ya, xb - xa), solid: false });
    }
    for (const [x, y] of pts) K.box('steel', x, y + HR / 2, z, 0.05, HR, 0.05, { solid: false });
  };
  balustrade(sidePts, sz0 + 0.04); balustrade(sidePts, sz1 - 0.04);
  balustrade([[f2.x, F2], [topX0 + 0.2, F2]], sz1 - 0.04);
  K.solid((13.65 + f2.x) / 2, sz0 + 0.04, 13.65 - f2.x, 0.1, { y0: 0, y1: F2 + 1.1 });
  K.solid((13.65 + f2.x) / 2, sz1 - 0.04, 13.65 - f2.x, 0.1, { y0: 0, y1: F2 + 1.1 });
  K.solid((f2.x + topX0) / 2, sz1 - 0.04, f2.x - topX0, 0.1, { y0: F2 - 0.1, y1: F2 + 1.1 });
  { // mezzanine edge rail
    const x0 = f2.x, x1 = eX1, z = EDGE + 0.05;
    for (let x = x0; x < x1 - 0.01; x += 1.6) {
      const xb = Math.min(x1, x + 1.6);
      K.add('glass', quadGeo([x + 0.03, F2 + 0.1, z], [xb - 0.03, F2 + 0.1, z], [xb - 0.03, F2 + HR - 0.05, z], [x + 0.03, F2 + HR - 0.05, z]));
      K.box('steel', x, F2 + HR / 2, z, 0.05, HR, 0.05, { solid: false });
    }
    K.box('oak', (x0 + x1) / 2, F2 + HR, z, x1 - x0, 0.05, 0.08, { solid: false });
    K.solid((x0 + x1) / 2, z, x1 - x0, 0.12, { y0: F2 - 0.1, y1: F2 + 1.1 });
  }
  // elevator (NE corner of the west block), doors on its south face at both levels
  {
    const ex0 = 17.6, ex1 = 19.9, ez0 = 0.8, ez1 = 3.2;
    K.box('wall', (ex0 + ex1) / 2, C2 / 2, (ez0 + ez1) / 2, ex1 - ex0, C2, ez1 - ez0);
    for (const y of [0, F2]) {
      K.box('steel', 18.75, y + 1.08, ez1 + 0.01, 1.1, 2.16, 0.04, { solid: false });
      K.box('blackMetal', 18.75, y + 1.08, ez1 + 0.03, 0.01, 2.16, 0.01, { solid: false });
      K.box('steel', 18.75, y + 2.25, ez1 + 0.02, 1.3, 0.1, 0.05, { solid: false });
      SB.plane(17.95, y + 1.2, ez1 + 0.03, 0.12, 0.24, { cell: 'elevPanel' });
      SB.plane(18.75, y + 2.55, ez1 + 0.03, 0.9, 0.22, { cell: 'elevator' });
    }
  }
  // employees-only stock room door (north wall)
  K.box('wallBlack', 15.6, 1.05, 0.88, 1.0, 2.1, 0.06, { solid: false }); K.box('chrome', 15.95, 1.0, 0.93, 0.03, 0.03, 0.12, { solid: false });
  SB.plane(15.6, 2.4, 0.92, 0.9, 0.22, { cell: 'employees' });

  // ---------- lights
  const inU = (x, z) => pip(U, x, z);
  for (let x = 2.4; x < 29; x += 2.4) for (let z = 2.0; z < EDGE - 0.6; z += 2.4) {
    if (!inU(x - 0.4, z - 0.7) || !inU(x + 0.4, z + 0.7)) continue;
    if (x > 17.3 && z < 3.6) continue; // elevator
    for (const y of [C1, C2]) { K.plane('light', x, y - 0.012, z, 0.6, 1.2, { rx: Math.PI / 2 }); K.box('whiteLam', x, y - 0.006, z, 0.66, 0.012, 1.26, { solid: false }); }
  }
  // front hall: exposed black ceiling, spiral ducts, round pendants, track lighting
  for (const z of [27.2, 35.8]) {
    const xa = z > 35 ? 10.0 : 2.2, xb = z > 35 ? 34.5 : 28.7; K.cyl('duct', (xa + xb) / 2, 7.75, z, 0.32, 0.32, xb - xa, { rz: Math.PI / 2, seg: 14, solid: false });
    for (let x = xa + 2; x < xb - 0.5; x += 4) { K.box('duct', x, 7.75, z, 0.05, 0.72, 0.72, { solid: false }); K.box('duct', x, 7.35, z + 0.55, 0.5, 0.25, 0.5, { solid: false }); }
  }
  const pend = (x, z, y) => {
    K.cyl('blackMetal', x, (C2 + y) / 2, z, 0.008, 0.008, C2 - y, { seg: 4, solid: false });
    K.cyl('blackMetal', x, y, z, 0.16, 0.45, 0.32, { seg: 18, open: true, solid: false });
    K.cyl('light', x, y - 0.155, z, 0.42, 0.42, 0.01, { seg: 18, solid: false });
  };
  for (const x of [11.2, 14.8, 18.4, 22.0, 25.6]) for (const z of [27.6, 31.2, 34.8]) if (!(x < 12 && z > 33)) pend(x, z, 6.2);
  for (const x of [30.8, 33.6]) for (const z of [34.4, 37.2]) pend(x, z, 6.2);
  for (const [z, x0, x1] of [[26.2, 9.5, 28.5], [32.6, 10, 28.5], [37.0, 12, 34.5]]) {
    K.box('blackMetal', (x0 + x1) / 2, 7.0, z, x1 - x0, 0.04, 0.05, { solid: false });
    for (let x = x0 + 0.8; x < x1; x += 1.6) { K.cyl('blackMetal', x, 6.88, z, 0.05, 0.06, 0.18, { solid: false, seg: 8, rx: 0.5 }); }
    K.cyl('blackMetal', x0, 7.7, z, 0.01, 0.01, 1.4, { solid: false, seg: 4 }); K.cyl('blackMetal', x1, 7.7, z, 0.01, 0.01, 1.4, { solid: false, seg: 4 });
  }

  // ======================================================================== FIXTURE HELPERS
  const GAR = ['#18181a', '#18181a', '#cfb991', '#9b9c9f', '#3b3c40', '#ecebe6', '#daaa00', '#18181a', '#cfb991', '#2a2b2e'];
  const HOODS = ['hoodBlk', 'hoodGold', 'hoodGray', 'hoodChar', 'hoodWhite', 'hoodRush'];
  const TEES = ['teeBlk', 'teeGold', 'teeGray', 'teeWhite'];
  const STK = ['Blk', 'Gold', 'Gray', 'White', 'Char', 'Rush'];
  const fr = (x0, z0, ry) => { const c = Math.cos(ry), s = Math.sin(ry); return (u, v) => [x0 + u * c + v * s, z0 - u * s + v * c]; };

  /** nesting table with folded stacks (o.tiers: 2 adds a low riser), solid footprint */
  function table(x, z, w, d, ry = 0, o = {}) {
    const yb = o.y ?? 0, h = yb + (o.h ?? 0.82), T = fr(x, z, ry);
    K.box('oak', x, h - 0.025, z, w, 0.05, d, { ry, solid: false });
    K.box('blackMetal', x, (yb + h - 0.05) / 2, z, w - 0.1, h - yb - 0.05, d - 0.1, { ry, solid: false });
    K.solid(x, z, w, d, { ry, y0: yb, y1: h });
    const kinds = o.kinds || STK, nx = Math.max(1, Math.floor(w / 0.38)), nz = Math.max(1, Math.floor(d / 0.42));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const k = kinds[(i + j * 3 + Math.floor(R() * 2)) % kinds.length], sh = 0.12 + R() * 0.16;
      const [px, pz] = T(-w / 2 + (i + 0.5) * w / nx, -d / 2 + (j + 0.5) * d / nz);
      MB.box(px, h + sh / 2, pz, 0.32, sh, 0.34, { ry: ry + (j < nz / 2 ? Math.PI : 0), c: '#ffffff', front: 'stack' + k, top: 'foldTop' + k, tc: '#ffffff' });
    }
    if (o.sign) { const [px, pz] = T(0, 0); SB.plane(px, h + 0.42, pz, 0.36, 0.22, { ry, cell: o.sign, double: true }); K.box('chrome', px, h + 0.16, pz, 0.02, 0.32, 0.02, { solid: false }); }
    if (o.riser) { // centre riser with a bust form wearing a hoodie
      const [px, pz] = T(0, 0); K.box('oak', px, h + 0.2, pz, 0.5, 0.4, 0.5, { ry, solid: false });
      bust(px, h + 0.4, pz, ry, o.riser);
    }
  }
  /** wall/floor rail of hanging garments along local u, garments facing along the rail */
  function hangRun(T, ry, u0, u1, y, v, cols) {
    const n = Math.floor((u1 - u0) / 0.075);
    let ci = Math.floor(R() * cols.length), run = 0;
    for (let i = 0; i < n; i++) {
      if (run-- <= 0) { ci = (ci + 1 + Math.floor(R() * 2)) % cols.length; run = 3 + Math.floor(R() * 6); }
      const [px, pz] = T(u0 + (i + 0.5) * (u1 - u0) / n, v), len = 0.62 + R() * 0.12;
      MB.box(px, y - len / 2 - 0.04, pz, 0.05, len, 0.52, { ry, c: cols[ci] });
      MB.box(px, y + 0.02, pz, 0.01, 0.07, 0.36, { ry, c: '#222222' });
    }
  }
  function straightRack(x, z, len, ry = 0, cols = GAR) {
    const T = fr(x, z, ry), H = 1.42;
    for (const s of [-1, 1]) { const [px, pz] = T(s * len / 2, 0); K.box('chrome', px, H / 2, pz, 0.04, H, 0.04, { solid: false }); K.box('chrome', px, 0.03, pz, 0.06, 0.04, 0.6, { ry, solid: false }); }
    const [cx, cz] = T(0, 0); K.box('chrome', cx, H, cz, len, 0.03, 0.03, { ry, solid: false });
    hangRun(T, ry, -len / 2 + 0.05, len / 2 - 0.05, H, 0, cols);
    K.solid(x, z, len + 0.1, 0.62, { ry, y0: 0, y1: H });
  }
  function roundRack(x, z, r = 0.55, cols = GAR, H = 1.32) {
    K.cyl('chrome', x, H / 2, z, 0.02, 0.02, H, { seg: 6, solid: false }); K.cyl('chrome', x, 0.02, z, 0.3, 0.32, 0.04, { seg: 12, solid: false });
    const ring = proto(new THREE.TorusGeometry(r, 0.012, 4, 28)); K.add('chrome', ring, M4(x, H, z, 0, 1, 1, 1, Math.PI / 2));
    const n = Math.floor(2 * Math.PI * r / 0.11); let ci = Math.floor(R() * cols.length);
    for (let i = 0; i < n; i++) {
      if (i % 5 === 0) ci = (ci + 1) % cols.length;
      const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, ry = Math.atan2(Math.cos(a), Math.sin(a)), len = 0.6 + R() * 0.12;
      MB.box(px, H - len / 2 - 0.04, pz, 0.05, len, 0.5, { ry, c: cols[ci] });
    }
    K.solidCircle(x, z, r + 0.22, 0, H);
  }
  /** wall section of slatwall with face-out arms (garment planes) and a header. Faces along +v of frame. */
  function faceWall(x, z, ry, w, o = {}) {
    const T = fr(x, z, ry), y0 = o.y0 ?? 0, rows = o.rows ?? [1.15, 1.95], cells = o.cells || HOODS;
    const [cx, cz] = T(0, 0.03); K.box('slat', cx, y0 + 1.35, cz, w, 2.5, 0.04, { ry, solid: false, tile: 0.6 });
    const nb = Math.max(1, Math.round(w / 0.75));
    for (let i = 0; i < nb; i++) for (const yr of rows) {
      const u = -w / 2 + (i + 0.5) * w / nb, cell = cells[(i + rows.indexOf(yr) * 2 + (o.seed || 0)) % cells.length];
      const [ax, az] = T(u, 0.25); K.box('chrome', ax, y0 + yr + 0.36, az, 0.02, 0.02, 0.42, { ry, solid: false });
      for (let l = 2; l >= 0; l--) { const [px, pz] = T(u, 0.12 + l * 0.11); MB.plane(px, y0 + yr, pz, 0.62, 0.68, { ry, cell, c: '#ffffff' }); }
    }
    if (o.shelf) { // folded shelf at the bottom
      const [sx, sz] = T(0, 0.22); K.box('whiteLam', sx, y0 + 0.42, sz, w - 0.1, 0.03, 0.36, { ry, solid: false });
      for (let i = 0; i < Math.floor(w / 0.36); i++) { const k = STK[(i + (o.seed || 0)) % STK.length], [px, pz] = T(-w / 2 + 0.2 + i * 0.36, 0.22); MB.box(px, y0 + 0.43 + 0.13, pz, 0.32, 0.24, 0.32, { ry, front: 'stack' + k, top: 'foldTop' + k }); }
    }
    if (o.header) { const [hx, hz] = T(0, 0.07); SB.plane(hx, y0 + 2.95, hz, Math.min(w * 0.85, 2.6), Math.min(w * 0.85, 2.6) / 4, { ry, cell: o.header }); }
    if (o.solid !== false) { const [px, pz] = T(0, 0.3); K.solid(px, pz, w, 0.6, { ry, y0, y1: y0 + 2.4 }); }
  }
  /** low-poly cap: crown hemisphere + brim, Motion P on the front */
  const CAP = proto(new THREE.SphereGeometry(0.095, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2));
  function cap(x, y, z, ry, c, logo) {
    MB.geo(CAP, M4(x, y, z, ry, 1, 0.9, 1.05), c);
    const f = fr(x, z, ry); const [bx, bz] = f(0, 0.11); MB.box(bx, y + 0.005, bz, 0.17, 0.012, 0.1, { ry, c, skip: 0 });
    const [lx, lz] = f(0, 0.085); MB.plane(lx, y + 0.045, lz, 0.07, 0.07, { ry, rx: -0.45, cell: logo });
  }
  function hatWall(x, z, ry, w, rowsN = 5) {
    const T = fr(x, z, ry), [cx, cz] = T(0, 0.03); K.box('slat', cx, 1.4, cz, w, 2.4, 0.04, { ry, solid: false, tile: 0.6 });
    const n = Math.floor(w / 0.24), HC = ['#141414', '#141414', '#cfb991', '#e9e6df', '#3b3c40', '#141414', '#7a6a4c'];
    for (let r = 0; r < rowsN; r++) for (let i = 0; i < n; i++) {
      const c = HC[(i + r * 2) % HC.length], [px, pz] = T(-w / 2 + (i + 0.5) * w / n, 0.16);
      cap(px, 0.62 + r * 0.38, pz, ry, c, c === '#cfb991' || c === '#e9e6df' ? 'capPW' : 'capP');
      const [hx, hz] = T(-w / 2 + (i + 0.5) * w / n, 0.06); MB.box(hx, 0.6 + r * 0.38, hz, 0.01, 0.01, 0.12, { ry, c: '#999999' });
    }
    K.solid(...T(0, 0.15), w, 0.32, { ry, y0: 0, y1: 2.6 });
  }
  /** shelf unit (gondola single face) of depth d along u; fill(u, y, T, ry) per shelf bay */
  function shelfUnit(x, z, ry, w, h, d, shelves, fill, o = {}) {
    const T = fr(x, z, ry), y0 = o.y0 ?? 0, bays = Math.max(1, Math.round(w / (o.bay ?? 0.9)));
    const [bx, bz] = T(0, 0.02); MB.box(bx, y0 + h / 2, bz, w, h, 0.03, { ry, c: o.back ?? '#ece9e2' });
    for (let i = 0; i <= bays; i++) { const [px, pz] = T(-w / 2 + i * w / bays, d / 2); MB.box(px, y0 + h / 2, pz, 0.03, h, d, { ry, c: o.frame ?? '#d8d5ce' }); }
    const [kx, kz] = T(0, d / 2); MB.box(kx, y0 + 0.06, kz, w, 0.12, d, { ry, c: '#2a2a2a' });
    for (const sy of shelves) {
      const [sx, sz] = T(0, d / 2); MB.box(sx, y0 + sy, sz, w, 0.025, d, { ry, c: o.shelfC ?? '#f2f0ea' });
      for (let i = 0; i < bays; i++) fill(-w / 2 + (i + 0.5) * w / bays, w / bays, y0 + sy + 0.013, T, ry, i);
    }
    if (o.solid !== false) K.solid(...T(0, d / 2), w, d, { ry, y0, y1: y0 + h });
  }
  const books = (u, bw, y, T, ry, i, d = 0.5, ht = 0.27) => { const [px, pz] = T(u, d * 0.55); MB.box(px, y + ht / 2, pz, bw - 0.06, ht, d * 0.75, { ry, c: '#ffffff', front: 'spines' + ((i + Math.floor(R() * 4)) % 4) }); };
  function gondola(x, z, ry, len, h, d, shelves, fillA, fillB, o = {}) { // double-sided island
    const T = fr(x, z, ry);
    shelfUnit(...T(0, -0.01), ry, len, h, d / 2, shelves, fillA, { ...o, solid: false });
    shelfUnit(...T(0, 0.01), ry + Math.PI, len, h, d / 2, shelves, fillB, { ...o, solid: false });
    K.solid(x, z, len + 0.04, d + 0.04, { ry, y0: o.y0 ?? 0, y1: (o.y0 ?? 0) + h });
    for (const s of [-1, 1]) { const [px, pz] = T(s * (len / 2 + 0.015), 0); MB.box(px, (o.y0 ?? 0) + h / 2, pz, 0.03, h, d + 0.02, { ry, c: o.endC ?? '#1d1d1f' }); }
  }
  // merchandise fillers
  const mugs = (u, bw, y, T, ry) => { const n = Math.floor(bw / 0.13); for (let i = 0; i < n; i++) { const [px, pz] = T(u - bw / 2 + (i + 0.5) * bw / n, 0.18); MB.geo(MUG, M4(px, y + 0.06, pz, R() * 6), pick(['#141414', '#cfb991', '#f1efea', '#141414'])); } };
  const MUG = proto(new THREE.CylinderGeometry(0.045, 0.042, 0.11, 10));
  const GLS = proto(new THREE.CylinderGeometry(0.04, 0.03, 0.14, 8));
  const glassware = (u, bw, y, T, ry) => { const n = Math.floor(bw / 0.11); for (let i = 0; i < n; i++) { const [px, pz] = T(u - bw / 2 + (i + 0.5) * bw / n, 0.15); MB.geo(GLS, M4(px, y + 0.07, pz), '#d7dadb'); } };
  const boxes = (u, bw, y, T, ry, i, cs = ['#141414', '#cfb991', '#e9e6df', '#8e6f3e']) => { const n = Math.max(1, Math.floor(bw / 0.22)); for (let k = 0; k < n; k++) { const [px, pz] = T(u - bw / 2 + (k + 0.5) * bw / n, 0.18), h = 0.12 + R() * 0.16; MB.box(px, y + h / 2, pz, 0.18, h, 0.2, { ry, c: pick(cs) }); } };
  const folded = (u, bw, y, T, ry, i) => { const n = Math.max(1, Math.floor(bw / 0.36)); for (let k = 0; k < n; k++) { const s = STK[(i + k) % STK.length], [px, pz] = T(u - bw / 2 + (k + 0.5) * bw / n, 0.2); MB.box(px, y + 0.12, pz, 0.32, 0.22, 0.32, { ry, front: 'stack' + s, top: 'foldTop' + s }); } };
  const notebooks = (u, bw, y, T, ry, i) => { const n = Math.floor(bw / 0.2); for (let k = 0; k < n; k++) { const [px, pz] = T(u - bw / 2 + (k + 0.5) * bw / n, 0.25); MB.box(px, y + 0.14, pz, 0.18, 0.26, 0.05, { ry: ry - 0.0, c: '#222222', front: (k + i) % 3 ? 'notebook' : 'notebookG' }); } };
  const binders = (u, bw, y, T, ry) => { const n = Math.floor(bw / 0.06); for (let k = 0; k < n; k++) { const [px, pz] = T(u - bw / 2 + (k + 0.5) * bw / n, 0.18); MB.box(px, y + 0.15, pz, 0.05, 0.29, 0.26, { ry, c: pick(['#1d3557', '#141414', '#7a1f2b', '#2a5d34', '#cfb991', '#f1efea', '#6b7f99']) }); } };
  const covers = (u, bw, y, T, ry, i) => { const [px, pz] = T(u - bw / 4, 0.1); MB.box(px, y + 0.13, pz, 0.17, 0.24, 0.03, { ry, front: i % 2 ? 'coverHist' : 'coverBells', c: '#222222' }); books(u + bw / 4, bw / 2 + 0.04, y, T, ry, i, 0.32, 0.22); };

  function bust(x, y, z, ry, cell = 'printP', c = '#161617') { // tabletop torso form wearing a printed top
    const m = M4(x, y, z, ry);
    MB.geo(BUST, m.clone().multiply(M4(0, 0.32, 0, 0, 1.1, 1, 0.72)), c);
    MB.geo(ARM, m.clone().multiply(M4(-0.21, 0.3, 0, 0, 1, 1, 1, 0, 0.12)), c); MB.geo(ARM, m.clone().multiply(M4(0.21, 0.3, 0, 0, 1, 1, 1, 0, -0.12)), c);
    const f = fr(x, z, ry), [px, pz] = f(0, 0.145); MB.plane(px, y + 0.38, pz, 0.24, cell === 'printP' ? 0.24 : 0.09, { ry, cell });
    MB.geo(NECK, M4(x, y + 0.64, z), '#f2f0ec');
  }
  const GOWN = proto(new THREE.CylinderGeometry(0.21, 0.36, 1.2, 14, 1, true));
  const BUST = proto(new THREE.CapsuleGeometry(0.19, 0.28, 3, 10)), ARM = proto(new THREE.CapsuleGeometry(0.055, 0.42, 2, 6));
  const NECK = proto(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 8)), HEAD = proto(new THREE.SphereGeometry(0.11, 10, 8)), LEG = proto(new THREE.CapsuleGeometry(0.075, 0.74, 2, 8));
  /** full mannequin (white gloss form), facing +z rotated by ry, standing at height y */
  function mannequin(x, y, z, ry, top = '#161617', print = 'printP', legs = '#2a2f3a') {
    const m = M4(x, y, z, ry), T = fr(x, z, ry);
    K.cyl('chrome', x, y + 0.01, z, 0.24, 0.25, 0.02, { seg: 14, solid: false }); K.cyl('chrome', x, y + 0.45, z, 0.012, 0.012, 0.9, { seg: 5, solid: false });
    MB.geo(LEG, m.clone().multiply(M4(-0.1, 0.48, 0)), legs); MB.geo(LEG, m.clone().multiply(M4(0.1, 0.48, 0)), legs);
    MB.geo(BUST, m.clone().multiply(M4(0, 1.22, 0, 0, 1.1, 1.1, 0.72)), top);
    MB.geo(ARM, m.clone().multiply(M4(-0.24, 1.2, 0.02, 0, 1, 1.25, 1, 0.1, 0.1)), top); MB.geo(ARM, m.clone().multiply(M4(0.24, 1.2, 0.02, 0, 1, 1.25, 1, 0.1, -0.1)), top);
    MB.geo(NECK, m.clone().multiply(M4(0, 1.6, 0)), '#f2f0ec'); MB.geo(HEAD, m.clone().multiply(M4(0, 1.76, 0, 0, 0.85, 1.1, 0.95)), '#f2f0ec');
    const [px, pz] = T(0, 0.15); MB.plane(px, y + 1.32, pz, 0.26, print === 'printP' ? 0.26 : 0.1, { ry, cell: print });
    K.solidCircle(x, z, 0.3, y, y + 1.9);
  }
  function plant(x, z, s = 1, y = 0) {
    K.cyl('pot', x, y + 0.3 * s, z, 0.24 * s, 0.19 * s, 0.6 * s, { seg: 12 });
    for (let i = 0; i < 7; i++) { const a = i * 0.9, rr = 0.12 * s; K.add('plant', proto(new THREE.IcosahedronGeometry(0.22 * s, 0)), M4(x + Math.cos(a) * rr, y + (0.75 + (i % 3) * 0.22) * s, z + Math.sin(a) * rr, a, 1, 1.4, 1)); }
  }
  function bench(x, z, ry, len = 1.6, y = 0) {
    K.box('oak', x, y + 0.44, z, len, 0.06, 0.45, { ry, solid: false });
    const T = fr(x, z, ry); for (const s of [-1, 1]) { const [px, pz] = T(s * (len / 2 - 0.1), 0); K.box('blackMetal', px, y + 0.21, pz, 0.05, 0.42, 0.4, { ry, solid: false }); }
    K.solid(x, z, len, 0.45, { ry, y0: y, y1: y + 0.47 });
  }
  function spinner(x, z, cell = 'stickers') {
    K.cyl('chrome', x, 0.8, z, 0.02, 0.02, 1.6, { seg: 6, solid: false }); K.cyl('blackMetal', x, 0.03, z, 0.3, 0.3, 0.05, { seg: 12, solid: false });
    for (let k = 0; k < 4; k++) { const ry = k * Math.PI / 2, T = fr(x, z, ry); for (let j = 0; j < 4; j++) { const [px, pz] = T(0, 0.16); MB.box(px, 0.55 + j * 0.28, pz, 0.24, 0.22, 0.02, { ry, front: cell, c: '#dddddd' }); } }
    K.solidCircle(x, z, 0.3, 0, 1.7);
  }
  function stanchion(pts, belt = true, y = 0) {
    for (const [x, z] of pts) { K.cyl('chrome', x, y + 0.48, z, 0.025, 0.025, 0.96, { seg: 8, solid: false }); K.cyl('blackMetal', x, y + 0.02, z, 0.16, 0.17, 0.04, { seg: 12, solid: false }); K.cyl('chrome', x, y + 0.98, z, 0.035, 0.035, 0.05, { seg: 8, solid: false }); K.solidCircle(x, z, 0.1, y, y + 1); }
    if (belt) for (let i = 0; i < pts.length - 1; i++) { const [xa, za] = pts[i], [xb, zb] = pts[i + 1], len = Math.hypot(xb - xa, zb - za); K.box('rubber', (xa + xb) / 2, y + 0.9, (za + zb) / 2, len, 0.05, 0.005, { ry: Math.atan2(-(zb - za), xb - xa), solid: false }); K.solid((xa + xb) / 2, (za + zb) / 2, len, 0.08, { ry: Math.atan2(-(zb - za), xb - xa), y0: y, y1: y + 1 }); }
  }
  function register(x, y, z, ry) { // POS terminal: screen toward the cashier (+v), card reader toward the customer
    const T = fr(x, z, ry);
    K.box('blackMetal', x, y + 0.05, z, 0.36, 0.1, 0.3, { ry, solid: false });
    const [sx, sz] = T(0, 0.04), [qx, qz] = T(0, 0.058); K.box('blackMetal', sx, y + 0.24, sz, 0.36, 0.26, 0.03, { ry, solid: false }); SB.plane(qx, y + 0.24, qz, 0.32, 0.22, { ry, cell: 'screen' });
    const [cx, cz] = T(0.12, -0.22); K.box('blackMetal', cx, y + 0.06, cz, 0.08, 0.12, 0.1, { ry, solid: false });
  }
  function sign2(x, y, z, w, h, ry, cell) { SB.plane(x, y, z, w, h, { ry, cell, double: true }); K.cyl('blackMetal', x - Math.cos(ry) * w * 0.4, (y + h / 2 + C2) / 2, z + Math.sin(ry) * w * 0.4, 0.006, 0.006, C2 - y - h / 2, { seg: 3, solid: false }); K.cyl('blackMetal', x + Math.cos(ry) * w * 0.4, (y + h / 2 + C2) / 2, z - Math.sin(ry) * w * 0.4, 0.006, 0.006, C2 - y - h / 2, { seg: 3, solid: false }); }
  function sign1(x, y, z, w, h, ry, cell, top = C1) { SB.plane(x, y, z, w, h, { ry, cell, double: true }); for (const s of [-1, 1]) K.cyl('blackMetal', x + s * Math.cos(ry) * w * 0.4, (y + h / 2 + top) / 2, z - s * Math.sin(ry) * w * 0.4, 0.006, 0.006, top - y - h / 2, { seg: 3, solid: false }); }

  // ======================================================================== GROUND FLOOR
  // --- checkout cash-wrap (L counter) against the tower walls, queue lane with stanchions
  {
    const cTop = 0.98;
    K.box('wallBlack', 11.45, cTop / 2 - 0.02, 32.3, 0.9, cTop - 0.04, 6.2); K.box('counterTop', 11.45, cTop - 0.015, 32.3, 1.0, 0.03, 6.3, { solid: false });
    K.box('wallBlack', 12.5, cTop / 2 - 0.02, 35.85, 3.0, cTop - 0.04, 0.9); K.box('counterTop', 12.55, cTop - 0.015, 35.85, 3.1, 0.03, 1.0, { solid: false });
    K.box('gold', 11.89, 0.75, 32.3, 0.02, 0.06, 6.2, { solid: false }); K.box('gold', 12.5, 0.75, 36.29, 3.0, 0.06, 0.02, { solid: false });
    for (const z of [30.0, 31.8, 33.6]) { register(11.4, cTop, z, -Math.PI / 2); MB.box(11.75, cTop + 0.02, z + 0.45, 0.25, 0.03, 0.18, { c: '#efe9dc' }); }
    register(13.2, cTop, 35.8, 0);
    // bag & gift-card back counter along the tower wall and the south wall
    K.box('whiteLam', 9.92, 0.45, 34.6, 0.5, 0.9, 2.6); K.box('counterTop', 9.92, 0.91, 34.6, 0.56, 0.03, 2.66, { solid: false });
    K.box('whiteLam', 12.2, 0.45, southZ(12.2) - 0.3, 3.8, 0.9, 0.55); K.box('counterTop', 12.2, 0.91, southZ(12.2) - 0.3, 3.86, 0.03, 0.6, { solid: false });
    for (let i = 0; i < 9; i++) MB.box(10.6 + i * 0.4, 0.93 + 0.17, southZ(12.2) - 0.35, 0.3, 0.34, 0.12, { c: '#efe9dc', front: 'bag' });
    for (let i = 0; i < 5; i++) MB.box(9.9, 0.93 + 0.12, 33.6 + i * 0.5, 0.3, 0.24, 0.08, { ry: Math.PI / 2, c: '#222', front: i % 2 ? 'mugWrap' : 'stickers' });
    sign2(11.8, 3.15, 32.4, 2.2, 0.55, Math.PI / 2, 'checkout');
    // queue lane
    const qa = [], qb = [];
    for (let z = 27.4; z <= 33.5; z += 1.22) { qa.push([13.0, z]); qb.push([14.3, z]); }
    stanchion(qa); stanchion(qb);
    SB.plane(13.0, 1.25, 33.5, 0.42, 0.16, { ry: Math.PI / 2, cell: 'waitHere', double: true }); K.cyl('chrome', 13.0, 1.07, 33.5, 0.01, 0.01, 0.18, { seg: 4, solid: false });
    sign2(13.65, 3.0, 27.0, 1.3, 0.48, 0, 'nextCashier');
    // impulse rack along the queue (candy: Harry's chocolate, stickers, lanyards)
    const candy = (u, bw, y, T, ry, i) => boxes(u, bw, y, T, ry, i, ['#4a2a18', '#cfb991', '#141414', '#7a1f2b']);
    gondola(14.72, 30.4, Math.PI / 2, 2.4, 1.3, 0.5, [0.3, 0.65, 1.0], candy, candy, { back: '#1d1d1f', frame: '#2b2b2d' });
  }
  // --- tower walls behind checkout: store name, school marks and Purdue Pete
  {
    const fN = (k) => { const t = th0 + (k + 0.5) * Math.PI / 4; return [Math.cos(t), Math.sin(t)]; };
    const fc = (k, off = 4.62) => { const n = fN(k); return [TC[0] + n[0] * off, TC[1] + n[1] * off]; };
    const n4 = fN(4), n5 = fN(5), n6 = fN(6), n3 = fN(3);
    const p5 = fc(5), p4 = fc(4), p6 = fc(6), p3 = fc(3);
    SB.plane(p5[0], 2.05, p5[1], 3.3, 0.83, { ry: facing(n5), cell: 'logo' });
    SB.plane(p5[0], 6.1, p5[1], 2.6, 2.6, { ry: facing(n5), cell: 'motionP' });
    SB.plane(p4[0], 5.7, p4[1], 1.6, 2.0, { ry: facing(n4), cell: 'peteFrame' });
    SB.plane(p6[0], 5.6, p6[1], 3.3, 0.83, { ry: facing(n6), cell: 'since' });
    SB.plane(p3[0], 6.0, p3[1], 3.4, 0.85, { ry: facing(n3), cell: 'boilerUp' });
    for (const k of [3, 4, 5, 6]) { const p = fc(k, 4.615); K.box('wallGold', p[0], 4.55, p[1], 3.75, 0.12, 0.04, { ry: facing(fN(k)), solid: false }); K.box('wallGold', p[0], 7.55, p[1], 3.75, 0.06, 0.04, { ry: facing(fN(k)), solid: false }); }
  }
  // --- entrance zone: security pedestals, Pete standee, plants
  // security pedestals stand clear of the window platforms so nobody can get wedged between them and a mannequin
  // Open-frame gates right at the doors (a solid slab here filled the edge of the entry view).
  for (const x of [17.12, 18.68, 31.15, 32.75]) {
    const z = southZ(x) - 0.22;
    for (const d of [-0.18, 0.18]) K.box('chrome', x, 0.78, z + d, 0.035, 1.56, 0.035, { solid: false });
    for (const y of [0.55, 1.55]) K.box('chrome', x, y, z, 0.035, 0.035, 0.4, { solid: false });
    K.box('blackMetal', x, 0.04, z, 0.12, 0.08, 0.5, { solid: false });
    K.solid(x, z, 0.06, 0.42, { y0: 0, y1: 1.6 });
  }
  SB.plane(15.4, 1.0, 34.9, 1.0, 2.0, { ry: 0.5, cell: 'pete', double: true }); K.solid(15.4, 34.9, 0.6, 0.3, { ry: 0.5, y0: 0, y1: 2 }); K.box('blackMetal', 15.4, 0.02, 34.9, 0.6, 0.04, 0.3, { ry: 0.5, solid: false });
  plant(1.95, 5.9); plant(2.1, 12.5); plant(28.3, 36.9, 1.1);
  // --- storefront window displays (seen from the street and from inside)
  const platform = (x0, x1) => { const zf = southZ((x0 + x1) / 2), z = zf - 0.6; K.box('wallBlack', (x0 + x1) / 2, 0.2, z, x1 - x0, 0.4, 1.1); K.box('oak', (x0 + x1) / 2, 0.41, z, x1 - x0 + 0.02, 0.02, 1.12, { solid: false }); return z; };
  { let z = platform(15.25, 16.85); mannequin(16.05, 0.42, z, 0, '#161617', 'printP'); z = platform(19.05, 20.65); mannequin(19.85, 0.42, z, 0, '#cfb991', 'printBU', '#141414'); }
  { const z = platform(22.25, 27.6); mannequin(23.2, 0.42, z, 0, '#9b9c9f', 'printPurdue'); mannequin(26.6, 0.42, z, 0, '#161617', 'printP', '#9b9c9f');
    K.box('oak', 24.9, 0.65, z, 0.6, 0.45, 0.6, { solid: false }); bust(24.9, 0.88, z, 0, 'printPurdue', '#ecebe6'); }
  { let z = platform(29.25, 30.85); mannequin(30.05, 0.42, z, 0, '#3b3c40', 'printP'); z = platform(32.95, 34.55); mannequin(33.75, 0.42, z, 0, '#161617', 'printPurdue', '#cfb991'); }
  // --- gifts & souvenirs (front centre)
  table(16.4, 28.2, 1.6, 1.1, 0, { kinds: ['Gold', 'Blk', 'White'], sign: 'newTent' });
  table(20.0, 28.2, 1.6, 1.1, 0, { kinds: ['Blk', 'Gray', 'Char'], sign: 'sale' });
  table(18.0, 32.4, 1.3, 2.4, 0, { kinds: ['Blk', 'Gold', 'Gray', 'White'], riser: 'printP' });
  sign2(18.0, 3.4, 32.4, 1.6, 0.4, 0, 'h_newarr');
  spinner(20.45, 31.0); spinner(20.45, 34.0, 'stickers');
  { // pennant & flag display on a freestanding wall at the gift tables
    const wx = 14.95, wz = 27.3, E = Math.PI / 2;
    K.box('wallBlack', wx, 1.1, wz, 0.12, 2.2, 2.6);
    for (let i = 0; i < 3; i++) MB.plane(wx + 0.07, 1.75, wz - 0.85 + i * 0.85, 0.7, 0.26, { ry: E, cell: 'pennant' });
    MB.plane(wx + 0.07, 0.95, wz, 1.6, 1.0, { ry: E, cell: 'flag' });
    for (let i = 0; i < 3; i++) MB.plane(wx - 0.07, 1.75, wz - 0.85 + i * 0.85, 0.7, 0.26, { ry: -E, cell: 'pennant' });
    MB.plane(wx - 0.07, 0.95, wz, 1.6, 1.0, { ry: -E, cell: 'flag' });
    SB.plane(wx + 0.07, 2.5, wz, 1.9, 0.48, { ry: E, cell: 'h_gifts' }); SB.plane(wx - 0.07, 2.5, wz, 1.9, 0.48, { ry: -E, cell: 'h_gifts' });
  }
  // --- women's / tees (front east): tables, round racks, sweatshirt wall on the east wall
  table(22.8, 26.6, 1.2, 1.8, 0, { kinds: ['Gold', 'Blk', 'White', 'Gray'] }); table(26.2, 26.6, 1.2, 1.8, 0, { kinds: ['Blk', 'Char', 'Gold'], riser: 'printPurdue' });
  table(22.8, 30.4, 1.2, 1.8, 0, { kinds: ['Rush', 'Blk', 'Gray'], sign: 'sale' }); table(26.2, 30.4, 1.2, 1.8, 0, { kinds: ['White', 'Gold', 'Blk'] });
  roundRack(22.8, 34.3, 0.55, ['#18181a', '#cfb991', '#9b9c9f', '#ecebe6']); roundRack(26.2, 34.3, 0.55, ['#3b3c40', '#18181a', '#daaa00', '#18181a']);
  sign2(24.5, 3.4, 28.5, 1.6, 0.4, 0, 'h_womens'); sign2(24.5, 3.4, 32.4, 1.6, 0.4, 0, 'h_tees');
  { const w = snap(28.9, 27.8, 0.1); faceWall(w.x, w.z, w.ry, 7.6, { header: 'h_sweats', shelf: true, seed: 1 }); const b = snap(28.9, 27.8, 0.12); SB.plane(b.x, 5.8, b.z, 6.2, 0.97, { ry: b.ry, cell: 'delivery' }); }
  // --- hats (SE piece): north wall & east wall, Champion table, jersey rack
  { const w = snap(31.95, 32.2); hatWall(w.x, w.z, w.ry, 5.4); const s = snap(31.95, 32.2, 0.17); SB.plane(s.x, 3.05, s.z, 1.8, 0.45, { ry: s.ry, cell: 'h_hats' }); }
  { const w = snap(34.9, 34.7); hatWall(w.x, w.z, w.ry, 4.2); }
  table(33.5, 35.4, 1.0, 1.2, 0, { kinds: ['Gray', 'Blk', 'Char'] }); sign2(33.5, 3.5, 35.4, 1.3, 0.33, 0, 'h_champion');
  straightRack(30.0, 34.7, 1.4, Math.PI / 2, ['#141414']);
  { const T = fr(30.0, 34.7, Math.PI / 2); for (let i = 0; i < 3; i++) { const [px, pz] = T(-0.45 + i * 0.45, 0.33); MB.plane(px, 1.0, pz, 0.5, 0.56, { ry: Math.PI / 2 + Math.PI, cell: 'jersey', double: true }); } }
  sign2(30.0, 3.5, 34.7, 1.3, 0.33, Math.PI / 2, 'h_jerseys');
  { const w = snap(34.9, 35.0, 0.12); SB.plane(w.x, 5.6, w.z, 1.4, 3.5, { ry: w.ry, cell: 'bannerP' }); }
  // --- men's (east wing under the mezzanine) + fitting rooms
  { const w = snap(23.0, 13.2); faceWall(w.x, w.z, w.ry, 5.2, { header: 'h_mens', shelf: true, cells: ['hoodChar', 'teeBlk', 'hoodBlk', 'teeGray', 'hoodGray'], seed: 2 }); }
  straightRack(21.3, 17.4, 2.6, Math.PI / 2); straightRack(24.3, 19.6, 1.8, 0, ['#18181a', '#3b3c40', '#9b9c9f']);
  table(24.0, 16.6, 1.2, 1.6, 0, { kinds: ['Char', 'Blk', 'Gray'], riser: 'printP' });
  { // fitting rooms: three stalls along the east wall, the middle one open
    const fx0 = 26.0, fx1 = 28.85, zs = [13.6, 16.0, 18.4, 20.8];
    K.wall('wall', fx0, zs[0], fx0, zs[3], { h: 2.5, t: 0.1, openings: [{ a: 0.75, b: 1.65 }, { a: 3.15, b: 4.05 }, { a: 5.55, b: 6.45 }] });
    for (const z of zs) K.wall('wall', fx0, z, fx1, z, { h: 2.5, t: 0.08 });
    for (let i = 0; i < 3; i++) {
      const zc = (zs[i] + zs[i + 1]) / 2;
      if (i !== 1) { K.box('curtain', fx0 - 0.04, 1.25, zc, 0.03, 2.2, 0.92); } else { K.box('curtain', fx0 - 0.04, 1.25, zc - 0.36, 0.06, 2.2, 0.2, { solid: false }); }
      K.box('chrome', fx0 - 0.06, 2.38, zc, 0.02, 0.02, 1.0, { solid: false });
      K.box('mirror', fx1 - 0.04, 1.2, zc, 0.02, 1.6, 0.6, { solid: false }); K.box('oak', fx1 - 0.25, 0.45, zc + 0.6, 0.4, 0.05, 0.6);
      K.box('chrome', fx0 + 0.3, 1.8, zs[i] + 0.06, 0.04, 0.04, 0.08, { solid: false });
    }
    K.ceiling('whiteLam', rect(fx0, zs[0], fx1, zs[3]), 2.5); K.floor('whiteLam', rect(fx0, zs[0], fx1, zs[3]), 2.52);
    SB.plane(fx0 - 0.06, 2.85, 17.2, 1.6, 0.4, { ry: -Math.PI / 2, cell: 'h_fitting' });
    K.box('mirror', fx0 - 0.06, 1.25, 19.8, 0.02, 1.7, 0.55, { solid: false }); K.box('mirror', fx0 - 0.06, 1.25, 14.6, 0.02, 1.7, 0.55, { solid: false });
    bench(24.1, 21.9, 0, 1.4);
  }
  // --- west block under the mezzanine: gifts wall, gondolas, kids, Harry's & Triple XXX, game day
  shelfUnit(4.6, 0.85, 0, 6.4, 2.2, 0.42, [0.35, 0.8, 1.25, 1.7], (u, bw, y, T, ry, i) => (i % 2 ? mugs : glassware)(u, bw, y, T, ry, i));
  shelfUnit(11.4, 0.85, 0, 6.0, 2.2, 0.42, [0.35, 0.8, 1.25, 1.7], (u, bw, y, T, ry, i) => boxes(u, bw, y, T, ry, i, ['#141414', '#cfb991', '#8e6f3e', '#efefea', '#5a1f24']));
  SB.plane(4.6, 2.75, 0.92, 1.9, 0.48, { cell: 'h_mugs' }); SB.plane(11.4, 2.75, 0.92, 1.9, 0.48, { cell: 'h_auto' });
  gondola(5.3, 4.4, 0, 4.6, 1.5, 0.9, [0.3, 0.7, 1.1], mugs, glassware);
  gondola(10.9, 4.4, 0, 4.0, 1.5, 0.9, [0.3, 0.7, 1.1], (u, bw, y, T, ry, i) => boxes(u, bw, y, T, ry, i), folded);
  K.box('blackMetal', 5.3, 1.75, 4.4, 1.2, 0.3, 0.04, { solid: false }); SB.plane(5.3, 1.75, 4.43, 1.1, 0.27, { cell: 'h_mugs' }); SB.plane(5.3, 1.75, 4.37, 1.1, 0.27, { ry: Math.PI, cell: 'h_mugs' });
  // kids
  table(4.0, 13.6, 1.2, 1.2, 0, { kinds: ['Gold', 'Blk'], h: 0.66 }); roundRack(4.2, 17.4, 0.5, ['#e9c46a', '#18181a', '#cfb991', '#efefea'], 1.05);
  sign1(4.1, 3.3, 15.5, 1.4, 0.35, 0, 'h_kids');
  { const w = snap(1.0, 15.99); faceWall(w.x, w.z, w.ry, 1.6, { cells: ['teeKids', 'teeBlk'], rows: [1.1], y0: 0, solid: true }); }
  // Harry's & Triple XXX on the east wall of the west block; tables in front
  { const w = snap(19.9, 6.3); faceWall(w.x, w.z, w.ry, 3.6, { cells: ['teeHarrys', 'teeHarrys', 'teeGray'], header: 'h_harrys', shelf: true }); }
  { const w = snap(19.9, 10.5); faceWall(w.x, w.z, w.ry, 3.6, { cells: ['teeXXX', 'teeXXX', 'teeBlk'], header: 'h_xxx', shelf: true, seed: 3 }); }
  table(15.4, 6.4, 1.2, 1.6, 0, { kinds: ['Gray', 'White'] }); table(15.4, 10.6, 1.2, 1.6, 0, { kinds: ['Blk', 'Char'] });
  // game day / tailgate & blankets
  table(9.8, 13.6, 1.6, 1.1, 0, { kinds: ['Rush', 'Blk', 'Gold'], sign: 'newTent' }); table(9.8, 18.6, 1.6, 1.1, 0, { kinds: ['Blk', 'Gold'] });
  sign1(9.8, 3.3, 16.1, 1.4, 0.35, 0, 'h_gameday'); spinner(11.7, 16.1);
  { // blanket shelf & poster wall on the west wall between windows
    for (const [z, cell] of [[6.5, 'poster0'], [3.36, 'poster2']]) { const w = snap(1, z, 0.11); SB.plane(w.x, 2.2, w.z, 0.9, 1.35, { ry: w.ry, cell }); }
  }
  // display under the stair landing: Purdue books
  { const w = snap(1, 25.6); shelfUnit(w.x, w.z, w.ry, 1.6, 1.8, 0.4, [0.35, 0.8, 1.25], covers, { back: '#1d1d1f' }); const s = snap(1, 25.6, 0.12); SB.plane(s.x, 2.3, s.z, 1.5, 0.375, { ry: s.ry, cell: 'h_books' }); }
  sign2(15.6, 3.2, SZ, 2.4, 0.3, Math.PI / 2, 'upper');
  // ground-floor posters on columns
  SB.plane(16.3, 2.0, 23.46, 0.45, 0.68, { cell: 'poster1' }); SB.plane(22.6, 2.0, 23.46, 0.45, 0.68, { cell: 'poster0' });
  SB.plane(12.8, 2.0, 16.86, 0.45, 0.68, { cell: 'poster2' }); SB.plane(6.8, 2.0, 16.86, 0.45, 0.68, { cell: 'poster1' });

  // ======================================================================== DOUBLE-HEIGHT HALL GRAPHICS
  { // mural on the inside of the State St wall above the storefronts
    const i = tagOf.indexOf('S'), a = S[i], b = S[(i + 1) % S.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = lines[i].nIn;
    const s0 = 2.3, s1 = len - 0.4, m = [a[0] + u[0] * (s0 + s1) / 2 + n[0] * 0.115, a[1] + u[1] * (s0 + s1) / 2 + n[1] * 0.115];
    const bw = Math.min(24, s1 - s0);
    K.box('wallBlack', m[0] - n[0] * 0.01, 5.9, m[1] - n[1] * 0.01, s1 - s0, 1.7, 0.02, { ry: Math.atan2(-u[1], u[0]), solid: false });
    SB.plane(m[0] + n[0] * 0.012, 5.9, m[1] + n[1] * 0.012, bw, bw / 16, { ry: facing(n), cell: 'deptBand' });
    K.box('gold', m[0], 4.55, m[1], s1 - s0, 0.08, 0.05, { ry: Math.atan2(-u[1], u[0]), solid: false });
  }
  SB.plane(18.6, (C1 + F2) / 2, EDGE + 0.245, 11, 0.5, { cell: 'fascia' });
  for (const [x, cell] of [[13.0, 'bannerP'], [16.6, 'bannerG'], [20.2, 'bannerP'], [23.8, 'bannerG'], [27.4, 'bannerP']]) {
    SB.plane(x, 6.7, 29.4 + 0.01, 1.1, 2.75, { cell }); SB.plane(x, 6.7, 29.4 - 0.01, 1.1, 2.75, { ry: Math.PI, cell });
    K.box('blackMetal', x, 8.1, 29.4, 1.2, 0.03, 0.03, { solid: false }); K.cyl('blackMetal', x, 8.25, 29.4, 0.005, 0.005, 0.3, { seg: 3, solid: false });
  }

  // ======================================================================== UPPER LEVEL (y = F2)
  const Y = F2;
  // textbook gondolas: six double-sided rows, shelves tagged by course
  const ROWS = [3.6, 6.2, 8.8, 11.4, 14.0, 16.6];
  let ci = 0;
  ROWS.forEach((z, r) => {
    const x0 = 3.0, x1 = 13.8, len = x1 - x0, cx = (x0 + x1) / 2;
    const fill = (u, bw, y, T, ry, i) => books(u, bw, y, T, ry, i + r * 7, 0.3, 0.26);
    gondola(cx, z, 0, len, 1.9, 0.6, [0.15, 0.5, 0.85, 1.2, 1.55], fill, fill, { y0: Y, endC: '#141414', frame: '#2b2b2d', back: '#d9d4c8' });
    for (const side of [1, -1]) for (let b = 0; b < 12; b++) {
      if (b % 2) continue;
      const x = x0 + (b + 1) * len / 12, cidx = (ci++) % COURSES.length;
      SB.plane(x, Y + 2.02, z + side * 0.02, 0.6, 0.15, { ry: side > 0 ? 0 : Math.PI, cell: 'c_' + cidx });
    }
    K.box('blackMetal', cx, Y + 1.94, z, len, 0.02, 0.05, { solid: false });
    for (const [x, ry] of [[x0 - 0.06, -Math.PI / 2], [x1 + 0.06, Math.PI / 2]]) SB.plane(x, Y + 2.15, z, 0.62, 0.155, { ry, cell: 'd_' + ((r * 2 + (ry > 0 ? 1 : 0)) % DEPTS.length) });
    for (const [x, ry] of [[x0 - 0.04, -Math.PI / 2], [x1 + 0.04, Math.PI / 2]]) K.box('blackMetal', x, Y + 2.15, z, 0.02, 0.2, 0.66, { solid: false });
  });
  sign2(8.4, Y + 3.0, 10.1, 2.4, 0.6, 0, 'h_textbooks');
  // wall shelving: Purdue books along the west wall, reference & test prep along the north wall
  for (let k = 0; k < 4; k++) { const z = 2.6 + k * 4.0, w = snap(1, z); shelfUnit(w.x, w.z, w.ry, 3.8, 2.1, 0.38, [0.2, 0.6, 1.0, 1.4, 1.8], k % 2 ? covers : (u, bw, y, T, ry, i) => books(u, bw, y, T, ry, i, 0.34, 0.24), { y0: Y, back: '#1d1d1f', frame: '#2b2b2d' }); }
  shelfUnit(8.0, 0.85, 0, 12.6, 2.1, 0.38, [0.2, 0.6, 1.0, 1.4, 1.8], (u, bw, y, T, ry, i) => books(u, bw, y, T, ry, i, 0.34, 0.24), { y0: Y, back: '#1d1d1f', frame: '#2b2b2d' });
  SB.plane(8.0, Y + 2.7, 0.92, 2.4, 0.6, { cell: 'h_books' }); { const w = snap(1, 10.6, 0.5); SB.plane(w.x, Y + 2.6, w.z, 1.6, 0.8, { ry: w.ry, cell: 'rent' }); }
  // course materials pickup / rental returns counter
  {
    K.box('wallBlack', 16.15, Y + 0.52, 8.0, 0.7, 1.04, 6.0); K.box('counterTop', 16.15, Y + 1.055, 8.0, 0.8, 0.03, 6.1, { solid: false });
    K.box('gold', 15.79, Y + 0.8, 8.0, 0.02, 0.06, 6.0, { solid: false });
    for (const z of [6.0, 8.0, 10.0]) register(16.2, Y + 1.07, z, -Math.PI / 2);
    const pw = snap(19.9, 8.4); shelfUnit(pw.x, pw.z, pw.ry, 7.6, 2.3, 0.5, [0.15, 0.6, 1.05, 1.5, 1.95], (u, bw, y, T, ry) => { const n = 3; for (let k = 0; k < n; k++) { const [px, pz] = T(u - bw / 2 + (k + 0.5) * bw / n, 0.28); MB.box(px, y + 0.18, pz, 0.24, 0.34, 0.14, { ry, front: 'bag', c: '#efe9dc' }); } }, { y0: Y, back: '#d9d4c8' });
    sign2(16.15, Y + 3.0, 8.0, 3.0, 0.75, -Math.PI / 2, 'h_pickup');
    stanchion([[14.95, 11.3], [14.95, 13.5], [14.95, 15.7]], true, Y);
  }
  // supplies & tech (east wing upper)
  gondola(22.2, 17.5, Math.PI / 2, 5.8, 1.5, 0.9, [0.3, 0.7, 1.1], notebooks, binders, { y0: Y });
  gondola(24.8, 17.5, Math.PI / 2, 5.8, 1.5, 0.9, [0.3, 0.7, 1.1], (u, bw, y, T, ry, i) => boxes(u, bw, y, T, ry, i, ['#1d3557', '#cfb991', '#d62828', '#f1efea', '#2a5d34']), notebooks, { y0: Y });
  { const w = snap(24.6, 13.2); shelfUnit(w.x, w.z, w.ry, 8.4, 2.1, 0.4, [0.3, 0.7, 1.1, 1.5], binders, { y0: Y }); const s = snap(24.6, 13.2, 0.13); SB.plane(s.x, Y + 2.65, s.z, 1.9, 0.48, { ry: s.ry, cell: 'h_supplies' }); }
  { // calculator case
    K.box('whiteLam', 27.0, Y + 0.45, 17.5, 0.6, 0.9, 2.0); K.box('glass', 27.0, Y + 1.12, 17.5, 0.6, 0.44, 2.0, { solid: false });
    for (let i = 0; i < 8; i++) MB.box(27.0, Y + 0.94 + 0.06, 16.7 + i * 0.23, 0.12, 0.012, 0.22 * 0 + 0.07, { c: '#1d2533', top: 'calc' });
    sign2(27.0, Y + 2.9, 17.5, 1.6, 0.4, -Math.PI / 2, 'h_tech');
  }
  // graduation wall: diploma frames on the east wall
  {
    const w = snap(29.2, 18.2), T = fr(w.x, w.z, w.ry);
    const [cx, cz] = T(0, 0.03); K.box('slat', cx, Y + 1.4, cz, 9.0, 2.6, 0.04, { ry: w.ry, solid: false, tile: 0.6 });
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) { const [px, pz] = T(-4.0 + i * 1.0, 0.07); MB.box(px, Y + 0.75 + j * 0.62, pz, 0.62, 0.48, 0.04, { ry: w.ry, front: (i + j) % 3 ? 'diploma' : 'diplomaMed', c: '#1b1b1b' }); }
    const [hx, hz] = T(0, 0.06); SB.plane(hx, Y + 2.95, hz, 2.4, 0.6, { ry: w.ry, cell: 'h_grad' });
    const [qx, qz] = T(4.5, 0.06); SB.plane(qx, Y + 1.6, qz, 0.7, 1.05, { ry: w.ry, cell: 'poster3' });
    K.solid(...T(0, 0.2), 9.0, 0.4, { ry: w.ry, y0: Y, y1: Y + 2.6 });
  }
  // overlook benches at the mezzanine rail
  bench(8.6, 22.3, 0, 1.6, Y); bench(11.9, 22.3, 0, 1.6, Y); bench(20.6, 22.3, 0, 1.6, Y);
  plant(5.9, 22.4, 0.9, Y); plant(17.6, 22.4, 0.9, Y);
  { const w = snap(1, 20.4, 0.11); SB.plane(w.x, Y + 2.0, w.z, 1.0, 1.5, { ry: w.ry, cell: 'poster1' }); }

  // ======================================================================== WALL & FLOOR DRESSING
  const E2 = Math.PI / 2;
  /** framed garment on a wall: black frame, cream mat, jersey */
  function framed(x, y, z, ry, cell = 'jersey', w = 1.0, h = 1.15) {
    const T = fr(x, z, ry), [ax, az] = T(0, 0.02), [bx, bz] = T(0, 0.05), [cx, cz] = T(0, 0.062);
    K.box('blackMetal', ax, y, az, w, h, 0.03, { ry, solid: false });
    K.box('whiteLam', bx, y, bz, w - 0.12, h - 0.12, 0.012, { ry, solid: false });
    MB.plane(cx, y, cz, w - 0.2, h - 0.2, { ry, cell });
  }
  /** high display ledge with busts and folded stacks above a fixture wall */
  function ledge(x, z, ry, w, y, seed = 0) {
    const T = fr(x, z, ry), [cx, cz] = T(0, 0.24);
    K.box('oak', cx, y, cz, w, 0.05, 0.46, { ry, solid: false });
    const [fx, fz] = T(0, 0.475); K.box('oldGold', fx, y - 0.005, fz, w, 0.075, 0.015, { ry, solid: false });
    const n = Math.floor(w / 0.95), C = ['#161617', '#cfb991', '#9b9c9f', '#ecebe6'];
    for (let i = 0; i < n; i++) {
      const u = -w / 2 + (i + 0.5) * w / n;
      if ((i + seed) % 2 === 0) { const [px, pz] = T(u, 0.25); const c = C[(i + seed) % 4]; bust(px, y + 0.025, pz, ry, c === '#cfb991' || c === '#ecebe6' ? 'printBU' : 'printP', c); }
      else for (let k = 0; k < 2; k++) { const s = STK[(i + k + seed) % STK.length], [px, pz] = T(u - 0.18 + k * 0.36, 0.24); MB.box(px, y + 0.14, pz, 0.32, 0.23, 0.32, { ry, front: 'stack' + s, top: 'foldTop' + s }); }
    }
  }
  /** column sleeve: black base with gold trim and a vertical school-name decal on every face */
  function sleeve(x, z, yb) {
    K.box('wallBlack', x, yb + 0.55, z, 0.54, 0.86, 0.54, { solid: false });
    for (const y of [1.0, 3.45]) K.box('oldGold', x, yb + y, z, 0.54, 0.06, 0.54, { solid: false });
    for (let k = 0; k < 4; k++) { const ry = k * E2; SB.plane(x + Math.sin(ry) * 0.256, yb + 2.45, z + Math.cos(ry) * 0.256, 0.3, 1.6, { ry, cell: 'vPurdue' }); }
  }
  for (const [x, z] of COLS_XZ) { if (z < 20) { sleeve(x, z, 0); sleeve(x, z, F2); } else sleeve(x, z, F2); }
  // soffit beams with track heads under the mezzanine floor
  for (const [z, x0, x1] of [[8.8, 1.3, 19.8], [16.6, 1.3, 28.9]]) {
    K.box('wallBlack', (x0 + x1) / 2, C1 - 0.11, z, x1 - x0, 0.2, 0.42, { solid: false });
    K.box('oldGold', (x0 + x1) / 2, C1 - 0.215, z, x1 - x0, 0.012, 0.44, { solid: false });
    for (let x = x0 + 1.0; x < x1 - 0.5; x += 1.7) { K.cyl('blackMetal', x, C1 - 0.29, z, 0.055, 0.07, 0.15, { seg: 8, solid: false }); K.cyl('light', x, C1 - 0.37, z, 0.05, 0.05, 0.008, { seg: 8, solid: false }); }
  }
  // front hall: high ledges over the sweatshirt and hat walls, framed jerseys, school-name lettering + pennants
  { const w = snap(28.9, 27.8, 0.1); ledge(w.x, w.z, w.ry, 7.4, 3.72, 0); }
  { const w = snap(34.9, 34.7, 0.1); ledge(w.x, w.z, w.ry, 4.0, 2.82, 1); }
  { const w = snap(31.95, 32.2, 0.11), T = fr(w.x, w.z, w.ry); for (let i = -1; i <= 1; i++) { const [px, pz] = T(i * 1.6, 0); framed(px, 4.7, pz, w.ry); } }
  { const w = snap(westX(31.6), 31.6, 0.12), T = fr(w.x, w.z, w.ry);
    SB.plane(w.x, 6.45, w.z, 5.4, 1.35, { ry: w.ry, cell: 'purdueBig' });
    for (let i = 0; i < 6; i++) { const [px, pz] = T(-3.25 + i * 1.3, 0.01); MB.plane(px, 5.15 + (i % 2) * 0.1, pz, 1.15, 0.43, { ry: w.ry, cell: 'pennant' }); }
    for (let i = -1; i <= 1; i++) { const [px, pz] = T(i * 2.1, 0); framed(px, 4.0, pz, w.ry, i ? 'flag' : 'jersey', i ? 1.5 : 0.95, i ? 0.95 : 1.05); }
  }
  // holiday display (the store's "Holiday" department): tree, wrapped boxes, gift table
  {
    const tx = 3.1, tz = 7.4;
    K.cyl('pot', tx, 0.2, tz, 0.34, 0.26, 0.4, { seg: 12, solid: false });
    for (const [y, r, h] of [[0.35, 0.66, 1.0], [0.95, 0.53, 0.9], [1.5, 0.4, 0.8], [2.0, 0.27, 0.65]]) K.add('xmas', new THREE.ConeGeometry(r, h, 14), M4(tx, y + h / 2, tz));
    const BALL = proto(new THREE.SphereGeometry(0.05, 7, 5));
    for (let i = 0; i < 46; i++) { const t = i / 46, y = 0.5 + t * 1.95, rr = 0.6 * (1 - t) + 0.1, a = i * 2.4; MB.geo(BALL, M4(tx + Math.cos(a) * rr, y, tz + Math.sin(a) * rr), ['#cfb991', '#daaa00', '#f4f1ea', '#141414'][i % 4]); }
    K.add('gold', new THREE.OctahedronGeometry(0.16), M4(tx, 2.78, tz));
    for (let i = 0; i < 9; i++) { const a = i * 0.72 + 0.2, rr = 0.52 + (i % 3) * 0.08, s = 0.16 + (i % 3) * 0.07, c = ['#141414', '#cfb991', '#f4f1ea', '#8e6f3e'][i % 4], x = tx + Math.cos(a) * rr, z = tz + Math.sin(a) * rr; MB.box(x, s / 2, z, s * 1.2, s, s * 1.1, { ry: a, c }); MB.box(x, s + 0.004, z, s * 1.22, 0.008, 0.035, { ry: a, c: i % 4 === 1 ? '#141414' : '#cfb991' }); }
    K.solidCircle(tx, tz, 0.78, 0, 2.6);
    table(5.0, 7.9, 1.0, 1.1, 0, { kinds: ['Gold', 'Blk', 'White'] });
    for (let i = 0; i < 4; i++) MB.box(4.72 + i * 0.19, 0.82 + 0.2 + 0.12, 7.9, 0.16, 0.22, 0.16, { c: '#cfb991', front: 'mugWrap' });
    sign1(4.2, 3.25, 7.9, 1.5, 0.375, 0, 'h_holiday');
  }
  // Vera Bradley quilted bags
  {
    table(10.4, 7.8, 1.6, 1.1, 0, { kinds: ['White'] });
    for (let i = 0; i < 8; i++) {
      const x = 9.82 + (i % 4) * 0.39, z = 7.55 + Math.floor(i / 4) * 0.5, q = 'quilt' + (i % 3), y = 1.06 + (i % 2) * 0.03;
      MB.box(x, y + 0.02, z, 0.3, 0.26 + (i % 2) * 0.06, 0.18, { front: q, top: q, fc: '#ffffff', tc: '#ffffff', c: ['#1f3a63', '#6b2a4f', '#274e3d'][i % 3] });
      K.add('chrome', new THREE.TorusGeometry(0.09, 0.012, 4, 12, Math.PI), M4(x, y + 0.17 + (i % 2) * 0.03, z));
    }
    sign1(10.4, 3.25, 7.8, 1.5, 0.375, 0, 'h_vera');
  }
  // accessories table, outerwear rail, loungewear rail
  table(14.6, 14.4, 1.2, 1.6, 0, { kinds: ['Gray', 'Gold', 'Blk'], sign: 'newTent' });
  straightRack(14.6, 17.3, 1.9, E2, ['#141414', '#cfb991', '#3b3c40']);
  straightRack(8.0, 14.6, 1.7, E2, ['#9b9c9f', '#141414', '#ecebe6']);
  // store directory stand and shopping baskets just inside the State St doors
  {
    const x = 21.55, z = 36.0;
    K.box('blackMetal', x, 0.03, z, 0.6, 0.06, 0.4, { solid: false }); K.box('blackMetal', x, 0.6, z, 0.05, 1.1, 0.05, { solid: false });
    K.box('blackMetal', x, 1.5, z, 0.88, 1.14, 0.04, { solid: false });
    SB.plane(x, 1.5, z + 0.025, 0.82, 1.09, { cell: 'directory' }); SB.plane(x, 1.5, z - 0.025, 0.82, 1.09, { ry: Math.PI, cell: 'directory' });
    K.solid(x, z, 0.9, 0.4, { y0: 0, y1: 2.1 });
    for (let i = 0; i < 6; i++) { K.box('blackMetal', 14.45, 0.09 + i * 0.085, 37.55, 0.52, 0.07, 0.36, { solid: false }); K.box('oldGold', 14.45, 0.125 + i * 0.085, 37.55, 0.53, 0.012, 0.37, { solid: false }); }
    K.solid(14.45, 37.55, 0.56, 0.4, { y0: 0, y1: 0.62 });
  }
  // ---------- upper level
  table(5.2, 18.6, 1.7, 1.0, 0, { y: F2, kinds: ['Gold', 'Blk'] });
  table(11.6, 18.6, 1.7, 1.0, 0, { y: F2, kinds: ['Gray', 'White', 'Blk'], sign: 'newTent' });
  for (let i = 0; i < 4; i++) MB.box(4.6 + i * 0.4, F2 + 0.82 + 0.2 + 0.07, 18.6, 0.22, 0.14, 0.28, { c: '#222222', front: i % 2 ? 'notebook' : 'notebookG', top: i % 2 ? 'notebook' : 'notebookG', tc: '#ffffff' });
  { const w = snap(westX(8.4), 8.4, 0.5); SB.plane(w.x, F2 + 3.0, w.z, 3.2, 0.8, { ry: w.ry, cell: 'h_athletics' }); }
  { // limited postal station + UPS Access Point counter
    const cx = 18.55, cz = 15.9;
    K.box('wallBlack', cx, F2 + 0.52, cz, 0.65, 1.04, 2.6); K.box('counterTop', cx, F2 + 1.055, cz, 0.75, 0.03, 2.7, { solid: false });
    K.box('oldGold', cx - 0.335, F2 + 0.8, cz, 0.012, 0.06, 2.6, { solid: false });
    register(cx + 0.05, F2 + 1.07, cz - 0.5, -E2);
    K.box('steel', cx, F2 + 1.11, cz + 0.6, 0.4, 0.07, 0.4, { solid: false }); // parcel scale
    MB.box(cx, F2 + 1.24, cz + 0.6, 0.3, 0.2, 0.26, { c: '#b89466', front: 'box' });
    shelfUnit(20.05, cz, -E2, 2.6, 2.0, 0.42, [0.35, 0.8, 1.25, 1.65], (u, bw, y, T, ry, i) => boxes(u, bw, y, T, ry, i, ['#b89466', '#a98455', '#c8a878', '#efe9dc']), { y0: F2, back: '#2b2b2d', frame: '#2b2b2d' });
    sign1(cx, F2 + 2.75, cz, 2.2, 0.55, E2, 'h_postal', C2);
  }
  // graduation: forms in black gowns and caps
  for (const [x, z] of [[27.9, 13.9], [27.9, 21.9]]) {
    K.cyl('blackMetal', x, F2 + 0.02, z, 0.26, 0.27, 0.04, { seg: 14, solid: false });
    MB.geo(GOWN, M4(x, F2 + 0.92, z, 0, 1, 1, 0.7), '#141416');
    mannequin(x, F2, z, -E2, '#141416', 'printP', '#141416');
    MB.box(x, F2 + 1.87, z, 0.2, 0.07, 0.2, { c: '#141416' }); MB.box(x, F2 + 1.915, z, 0.36, 0.02, 0.36, { ry: Math.PI / 4, c: '#141416' });
    MB.box(x - 0.16, F2 + 1.83, z + 0.1, 0.015, 0.18, 0.015, { c: '#daaa00' });
    for (const s of [-0.07, 0.07]) MB.box(x - 0.17, F2 + 1.22, z + s, 0.012, 0.6, 0.06, { c: '#cfb991' });
  }

  // ======================================================================== PEOPLE
  const STAFF = '#1b1b1b';
  const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  const P = (x, z, ry, o = {}) => K.person(x, o.y ?? 0, z, ry, o);
  const E = Math.PI / 2;
  // cashiers + customers at the registers, bagging
  for (const z of [30.0, 31.8, 33.6]) { P(10.75, z, E, { top: STAFF }); P(12.35, z, -E, { pack: 0.6, phone: 0.1 }); }
  P(13.2, 36.75, Math.PI, { top: STAFF }); P(13.2, 35.0, 0, { pack: 0.5 }); P(11.0, 37.5, 0.3, { top: STAFF });
  // queue in the stanchion lane
  for (let i = 0; i < 9; i++) P(13.65 + (R() - 0.5) * 0.15, 33.0 - i * 0.68, (R() - 0.5) * 0.5, { pack: 0.5, phone: 0.45 });
  // gifts & front tables
  P(16.4, 27.35, 0); P(20.0, 29.05, Math.PI); P(21.2, 28.0, -E, { phone: 0.6 }); P(19.4, 27.3, 0.3); P(15.4, 28.2, E + 0.4, { h: 0.95 });
  P(18.0, 34.0, Math.PI); P(17.1, 32.0, E); P(18.9, 31.5, -E); P(18.9, 32.6, -E, { h: 0.95 }); P(21.0, 31.0, -E); P(20.9, 34.3, -E, { h: 0.72 });
  P(16.3, 35.8, face(16.3, 35.8, 15.4, 34.9)); P(16.9, 36.1, face(16.9, 36.1, 15.4, 34.9)); // photo with Pete
  // women's / tees tables, round racks, sweatshirt wall
  for (const [x, z] of [[22.8, 26.6], [26.2, 26.6], [22.8, 30.4], [26.2, 30.4]]) { P(x - 0.95, z + (R() - 0.5), E); P(x + 0.95, z + (R() - 0.5), -E); if (R() < 0.6) P(x + (R() - 0.5) * 0.6, z - 1.3, 0); }
  P(22.8, 35.3, Math.PI); P(23.78, 34.0, -E); P(26.2, 33.3, 0); P(27.1, 34.9, face(27.1, 34.9, 26.2, 34.3));
  P(27.9, 25.8, E); P(27.95, 29.0, E, { phone: 0.8 }); P(27.9, 30.6, E); P(27.3, 31.1, face(27.3, 31.1, 27.9, 30.6));
  // hats & SE corner
  P(30.6, 33.1, Math.PI); P(31.4, 33.15, Math.PI); P(33.2, 33.1, Math.PI); P(33.9, 33.7, E + 0.3); P(33.9, 36.6, Math.PI); P(32.7, 35.4, E); P(30.75, 34.2, -E);
  P(34.3, 37.0, face(34.3, 37.0, 33.0, 35.6), { top: STAFF });
  // window shoppers just inside, entrance traffic
  P(24.9, 36.9, 0); P(25.6, 37.0, -0.3, { h: 0.95 }); P(18.6, 35.9, 0.2);
  // men's & fitting rooms
  P(21.95, 16.8, -E); P(21.95, 18.4, -E); P(24.3, 20.25, Math.PI); P(23.0, 16.4, E); P(24.95, 16.9, -E); P(22.6, 13.95, Math.PI); P(24.0, 13.95, Math.PI);
  K.person(23.7, 0.47, 21.9, Math.PI, { pose: 'sit', pack: 0.8 }); K.person(24.5, 0.47, 21.9, Math.PI, { pose: 'sit', phone: 1 });
  P(25.5, 17.2, E, { top: STAFF }); P(25.4, 19.6, E); P(25.35, 14.8, E, { phone: 0.7 });
  // west block: gift gondolas & wall, kids, Harry's / Triple XXX, game day
  P(5.3, 3.55, 0); P(4.2, 5.25, Math.PI); P(6.4, 5.25, Math.PI, { h: 0.95 }); P(10.9, 3.55, 0); P(11.6, 5.25, Math.PI); P(3.4, 1.7, Math.PI); P(9.4, 1.7, Math.PI); P(12.8, 1.75, Math.PI, { top: STAFF });
  P(4.0, 12.75, 0, { h: 0.62 }); P(4.6, 12.8, 0); P(4.95, 17.0, face(4.95, 17.0, 4.2, 17.4), { h: 0.6 }); P(4.2, 18.25, Math.PI); P(2.2, 15.6, -E + 0.1, { h: 0.66 });
  P(18.9, 5.6, E); P(18.95, 7.2, E, { phone: 0.5 }); P(18.9, 10.0, E); P(18.95, 11.2, E); P(16.25, 6.0, -E); P(14.55, 10.6, E);
  P(9.8, 12.85, 0); P(8.75, 13.6, E); P(10.85, 18.6, -E); P(11.7, 16.85, Math.PI); P(9.8, 19.35, Math.PI);
  P(2.5, 25.2, -E - 0.2); P(2.6, 26.0, -E);
  // chatting groups
  const group = (x, z, n, o = {}) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + R(), px = x + Math.cos(a) * 0.55, pz = z + Math.sin(a) * 0.55; P(px, pz, face(px, pz, x, z), o); } };
  group(15.0, 19.4, 3); group(7.6, 20.4, 2); group(25.5, 23.9, 3); group(4.6, 11.4, 2);
  // on the stair (standing on treads)
  for (const [i, ry] of [[3, -E], [8, E], [17, -E], [22, E]]) {
    const fl = i >= 13 ? 1 : 0, j = i % 13, x = (fl ? f1.x - 1.4 : 13.6) - RUN * (j + 0.5), y = (fl ? f1.y : 0) + (j + 1) * RISE;
    P(x, SZ + (ry > 0 ? 0.45 : -0.45), ry, { y });
  }
  // upper: textbook aisles
  for (let r = 0; r < ROWS.length; r++) for (let k = 0; k < 3; k++) {
    const side = (k + r) % 2 ? 1 : -1, z = ROWS[r] + side * 0.72, x = 3.8 + R() * 9.4;
    P(x, z, side > 0 ? Math.PI : 0, { y: Y, pack: 0.7, phone: 0.3 });
  }
  P(westX(6) + 0.75, 6.0, -E, { y: Y }); P(westX(12.4) + 0.75, 12.4, -E, { y: Y }); P(6.0, 1.8, Math.PI, { y: Y }); P(11.2, 1.85, Math.PI, { y: Y });
  // pickup counter: staff, customers, queue
  for (const z of [6.0, 8.0, 10.0]) { P(16.95, z, -E, { y: Y, top: STAFF }); P(15.35, z, E, { y: Y, pack: 0.9 }); }
  for (let i = 0; i < 6; i++) P(15.45, 11.4 + i * 0.75, Math.PI, { y: Y, pack: 0.8, phone: 0.5 });
  P(19.0, 4.2, Math.PI, { y: Y, top: STAFF }); P(19.2, 11.8, -E, { y: Y, top: STAFF });
  // supplies & tech, graduation wall
  P(21.3, 15.6, E, { y: Y }); P(21.25, 18.7, E, { y: Y }); P(23.0, 16.2, -E, { y: Y }); P(24.0, 19.4, E, { y: Y }); P(25.75, 15.4, -E, { y: Y }); P(26.4, 17.2, E, { y: Y }); P(27.65, 17.9, -E, { y: Y, top: STAFF });
  P(28.15, 15.6, E, { y: Y }); P(28.1, 19.5, E, { y: Y }); P(27.6, 20.3, E + 0.4, { y: Y }); P(22.6, 14.2, Math.PI, { y: Y });
  // overlook benches and the rail
  for (const [bx, n] of [[8.6, 2], [11.9, 3], [20.6, 2]]) for (let i = 0; i < n; i++) K.person(bx - 0.55 + i * (1.1 / Math.max(1, n - 1)), Y + 0.47, 22.3, 0, { pose: 'sit', phone: 0.6, pack: 0.6 });
  P(14.5, 22.9, 0, { y: Y }); P(15.2, 22.95, 0.2, { y: Y }); P(25.6, 22.9, 0, { y: Y, phone: 0.8 }); P(3.3, 24.9, E, { y: Y });
  group(8.0, 18.6, 3, { y: Y, pack: 0.8 }); group(24.2, 22.2, 2, { y: Y });
  // walkers (ground)
  const W = (path, o = {}) => K.walker(path, { pingpong: true, ...o });
  W([[18.0, 36.0], [16.55, 34.4], [16.55, 30.0], [18.2, 29.0], [18.2, 26.0], [17.8, 22.4], [17.8, 4.4]]);
  W([[18.4, 36.0], [19.65, 34.6], [19.65, 30.0], [18.3, 28.6], [18.2, 25.9], [18.1, 12.0]], { offset: 30 });
  W([[2.4, 22.4], [16.0, 22.4], [20.5, 22.6], [25.6, 22.6]]); W([[25.0, 22.7], [14.0, 22.5], [3.0, 22.3]], { offset: 12 });
  W([[2.6, 10.0], [13.9, 10.0], [14.2, 12.2], [17.6, 12.4]]);
  W([[24.5, 24.4], [24.5, 32.6], [21.6, 32.6]]); W([[24.5, 32.6], [24.5, 28.5], [21.5, 28.5]], { offset: 17 });
  W([[24.5, 36.3], [29.0, 36.5], [31.6, 36.9]]); W([[2.75, 21.6], [2.75, 11.6], [8.3, 11.6], [8.3, 6.4], [13.9, 6.4]]); W([[20.6, 21.2], [20.6, 14.6], [21.6, 14.6]], { offset: 7 });
  W([[14.1, 25.0], [16.6, 25.2], [21.0, 25.0]], { offset: 3 });
  // walkers (upper)
  W([[3.0, 20.6], [14.5, 20.4], [28.0, 20.9]], { y: Y }); W([[27.0, 21.2], [15.0, 21.0], [3.4, 20.0]], { y: Y, offset: 40 });
  W([[14.4, 19.5], [14.4, 7.5], [4.0, 7.5]], { y: Y }); W([[14.4, 12.7], [3.8, 12.7]], { y: Y }); W([[14.0, 15.3], [3.6, 15.3]], { y: Y, offset: 9 });
  W([[20.5, 21.0], [20.5, 14.1], [23.5, 14.1], [23.5, 20.8]], { y: Y }); W([[14.8, 3.9], [17.2, 3.9]], { y: Y });
  // extra traffic on the same aisles (different phases), more browsers
  W([[18.0, 36.0], [16.55, 34.4], [16.55, 30.0], [18.2, 29.0], [18.2, 26.0], [17.8, 22.4], [17.8, 4.4]], { offset: 55 });
  W([[18.4, 36.0], [19.65, 34.6], [19.65, 30.0], [18.3, 28.6], [18.2, 25.9], [18.1, 12.0]], { offset: 85 });
  W([[2.4, 22.4], [16.0, 22.4], [20.5, 22.6], [25.6, 22.6]], { offset: 44 }); W([[24.5, 24.4], [24.5, 32.6], [21.6, 32.6]], { offset: 23 });
  W([[2.6, 10.0], [13.9, 10.0], [14.2, 12.2], [17.6, 12.4]], { offset: 66 }); W([[24.5, 36.3], [29.0, 36.5], [31.6, 36.9]], { offset: 14 });
  W([[3.0, 20.6], [14.5, 20.4], [28.0, 20.9]], { y: Y, offset: 77 }); W([[14.4, 19.5], [14.4, 7.5], [4.0, 7.5]], { y: Y, offset: 31 });
  W([[14.4, 10.1], [3.8, 10.1]], { y: Y, offset: 5 }); W([[14.4, 4.9], [3.8, 4.9]], { y: Y, offset: 19 });
  P(19.6, 36.5, Math.PI + 0.4); P(20.1, 36.2, face(20.1, 36.2, 19.6, 36.5)); P(11.0, 21.4, E); P(11.6, 21.5, -E);
  P(westX(16) + 0.75, 16.0, -E, { y: Y }); P(westX(14.6) + 0.8, 14.6, -E + 0.3, { y: Y }); P(9.5, 1.8, Math.PI, { y: Y, pack: 0.8 });
  P(10.4, 13.0, -0.5, { h: 0.6 }); P(10.9, 12.9, -0.3); P(16.4, 24.15, face(16.4, 24.15, 13.6, 24.85)); P(15.6, 23.95, -E + 0.2);
  P(5.7, 12.9, 0.4); P(6.3, 15.0, Math.PI / 4, { h: 0.62 }); P(23.9, 37.1, 0.1); P(19.0, 13.5, E, { phone: 0.9 });

  // ---------- exterior shell
  // The exterior model builds its own little lit "rooms" behind the storefront and door glass (back wall painted with
  // shelving, side walls, floor, display table). Those sit inside this interior (the shelf wall stood right in front of
  // the State St doors), so hide them while we are inside and restore them as soon as we leave.
  const ext = ctx.scene.getObjectByName('University Book Store');
  if (ext) {
    const ROOM = new Set(['ubsInterior', 'ubsMerch', 'ubsCeiling', 'wood', 'white', 'goldPaint', 'black', 'ubsHoodie', 'ubsGlass']);
    const rooms = []; ext.traverse((o) => { if (o.isMesh && ROOM.has(o.name)) rooms.push(o); });
    let hidden = false;
    const show = (v) => { for (const m of rooms) m.visible = v; hidden = !v; };
    K.onUpdate(() => { if (!hidden) show(false); });
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    const guard = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
    guard.name = 'bookstore-shell-guard'; guard.frustumCulled = false;
    guard.onBeforeRender = () => { if (hidden && ctx.interiors?.current !== 'bookstore') show(true); };
    ctx.scene.add(guard);
  }

  // shoppers at the holiday, gift and upper-level displays
  P(5.0, 9.0, Math.PI); P(5.95, 7.9, -E2); P(3.9, 9.35, face(3.9, 9.35, 3.3, 7.9), { h: 0.66 }); P(10.0, 8.85, Math.PI); P(11.0, 8.85, Math.PI - 0.2);
  P(10.4, 6.85, 0, { top: STAFF }); P(13.65, 14.2, E2); P(15.55, 14.9, -E2, { phone: 0.5 }); P(13.95, 17.6, E2); P(8.75, 15.2, -E2);
  P(21.0, 36.9, 0.5); P(22.3, 36.6, face(22.3, 36.6, 21.55, 36.0));
  P(5.0, 19.6, Math.PI, { y: F2 }); P(11.3, 19.65, Math.PI, { y: F2 }); P(12.8, 18.5, -E2, { y: F2 });
  P(19.25, 15.4, -E2, { y: F2, top: STAFF }); P(17.85, 15.4, E2, { y: F2, pack: 0.8 }); P(17.8, 16.5, E2, { y: F2 });
  P(26.9, 14.4, face(26.9, 14.4, 27.9, 13.9), { y: F2 }); P(26.8, 21.6, face(26.8, 21.6, 27.9, 21.9), { y: F2 });

  // ---------- finish batches
  K.extra.push(MB.mesh(merchMat, 'ubsMerchBatch'));
  SBs.forEach((b, i) => { if (b.p.length) K.extra.push(b.mesh(signMats[i], 'ubsSignBatch' + i)); });
}
