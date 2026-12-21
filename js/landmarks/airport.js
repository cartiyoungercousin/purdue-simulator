// Purdue University Airport (KLAF), ~2.3 km SW of the Bell Tower. Real geometry from OpenStreetMap
// (data/airport.json, made by tools/fetch_airport.mjs): runways 10/28 (6,600 x 150 ft, precision markings, MALSR on 10)
// and 5/23 (4,225 x 100 ft), taxiways with yellow centrelines and hold-short bars, the aprons, the 1943 terminal and the
// 2025 Amelia Earhart Terminal, the 68 ft FAA tower SW of Hangar 4, Purdue Aviation (FBO), Niswonger Aviation Technology
// Building, the Holleman-Niswonger Simulator Center, the GA hangar rows, perimeter chain-link fence, windsocks and a
// segmented circle, a rotating beacon, edge / threshold / taxiway / approach lights that glow at night, airfield signs,
// parked Purdue Cirrus trainers, a few people, and three AI trainers flying left traffic + touch-and-goes on runway 28.
// Fly-out: gold rings at the terminal airside door and at the Purdue Aviation ramp call ctx.plane.spawnAt(...).
//
// Cost: build() is synchronous and cheap (anchor, fly-out interacts, terrain clean-up); the airfield itself is built
// from airport.json when the fetch resolves, merged into ~30 meshes (one per material).
import * as THREE from 'three';
import { canvasTex, brickTextures, concreteTex, addWeather, addPatch, haloTex, buildFigure, boxUV, rng } from './_sharedA.js';
import { createPlaneModel } from '../core/plane_model.js';

// ------------------------------------------------------------------------------------------------ constants
// fallbacks = the values in data/airport.json (so the anchor / fly-out work before the fetch resolves)
const RWY_FALLBACK = [
  { ref: '10/28', ends: ['10', '28'], w: 45.7, len: 2011.7, a: [-3175.6, 1464.9], b: [-1111.7, 1794.6] },
  { ref: '5/23', ends: ['5', '23'], w: 30.5, len: 1287.8, a: [-2107.2, 2104.5], b: [-1144.6, 1284.2] },
];
const TERM = { x: -1432.6, z: 1220.2, door: { x: -1432.6, z: 1245.3 } };      // Main Terminal Building (TERM), south = airside
const FBO_RING = { x: -1783.1, z: 1456.5 };                                     // Purdue Aviation ramp door
const Y = { apron: 0.02, road: 0.02, taxi: 0.03, rwy: 0.04, paint: 0.055 };
const BIAS = { apron: 2.0e-6, road: 1.8e-6, taxi: 3.0e-6, rwy: 4.0e-6, rwyB: 3.8e-6 };
const PAINT_BIAS = 6.5e-6;
const FT = 0.3048;

const _c = new THREE.Color();
const lin = (hex) => { _c.set(hex); return [_c.r, _c.g, _c.b]; };
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ------------------------------------------------------------------------------------------------ runway frames
function frame(r) {
  const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], L = Math.hypot(dx, dz);
  const d = [dx / L, dz / L], rt = [-d[1], d[0]];                 // d: end A -> end B; rt: right of heading d
  const C = [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2], half = r.len / 2;
  const P = (u, v) => [C[0] + d[0] * u + rt[0] * v, C[1] + d[1] * u + rt[1] * v];
  const pave = Math.max(half, L / 2);                               // pavement half-length incl. blast pads
  const loc = (x, z) => { const ox = x - C[0], oz = z - C[1]; return [ox * d[0] + oz * d[1], ox * rt[0] + oz * rt[1]]; };
  return {
    ...r, d, rt, C, half, pave, P, loc, thrA: P(-half, 0), thrB: P(half, 0),
    inside(x, z, m = 0) { const [u, v] = loc(x, z); return Math.abs(u) <= pave + m && Math.abs(v) <= r.w / 2 + m; },
  };
}
const yawOf = (dx, dz) => Math.atan2(-dx, -dz);                  // player / plane yaw for a world direction

// Terrain keep-out zone: a box in the 10/28 frame covering the field, the MALSR and the hangar rows.
function makeZone(R) {
  const u0 = -R.half - 700, u1 = R.half + 350, v0 = -720, v1 = 660;
  return {
    R, u0, u1, v0, v1,
    dist(x, z) {
      const [u, v] = R.loc(x, z);
      const du = Math.max(u0 - u, 0, u - u1), dv = Math.max(v0 - v, 0, v - v1);
      return Math.hypot(du, dv);
    },
  };
}

// The distant-landscape hills ring (world/horizon.js) starts ~2.35 km from campus centre, i.e. right across the west
// half of the field, with tree blobs and farmsteads on it. Flatten / clear them under the airport (runtime only).
function clearHorizon(scene, zone) {
  let n = 0;
  const hills = scene.getObjectByName('world-hills');
  if (hills?.geometry) {
    const p = hills.geometry.attributes.position, col = hills.geometry.attributes.color, BL = 750, LAWN = lin('#55633a');
    for (let i = 0; i < p.count; i++) {
      const d = zone.dist(p.getX(i), p.getZ(i));
      if (d >= BL) continue;
      const y = p.getY(i), k = smooth(d / BL);
      p.setY(i, -2.5 + (Math.max(y, -2.5) + 2.5) * k); n++;
      // blend the field colours toward the mown-lawn tone so the hills meet the airfield grass softly
      if (col) { const t = 1 - smooth((d - 60) / 650); col.setXYZ(i, col.getX(i) + (LAWN[0] - col.getX(i)) * t, col.getY(i) + (LAWN[1] - col.getY(i)) * t, col.getZ(i) + (LAWN[2] - col.getZ(i)) * t); }
    }
    if (col) col.needsUpdate = true;
    p.needsUpdate = true; hills.geometry.computeVertexNormals(); hills.geometry.computeBoundingSphere();
    // tree-line blobs are the next sibling (60-vertex icosahedra, non-indexed, vertex coloured)
    const sib = hills.parent.children[hills.parent.children.indexOf(hills) + 1];
    const g = sib?.geometry;
    if (g && !g.index && g.attributes.color && g.attributes.position.count % 60 === 0) {
      const q = g.attributes.position, a = q.array;
      for (let b = 0; b < q.count; b += 60) {
        let cx = 0, cz = 0, minY = Infinity;
        for (let k = 0; k < 60; k++) { cx += a[(b + k) * 3]; cz += a[(b + k) * 3 + 2]; minY = Math.min(minY, a[(b + k) * 3 + 1]); }
        cx /= 60; cz /= 60;
        const d = zone.dist(cx, cz);
        if (d >= BL) continue;
        if (d > 40) {   // keep it, but sink it with the flattened hills so it doesn't float
          const y0 = Math.max(0, minY + 1), dy = Math.max(0, -2.5 + (y0 + 2.5) * smooth(d / BL)) - y0;
          for (let k = 0; k < 60; k++) a[(b + k) * 3 + 1] += dy;
          continue;
        }
        for (let k = 0; k < 60; k++) { a[(b + k) * 3] = cx; a[(b + k) * 3 + 1] = -60; a[(b + k) * 3 + 2] = cz; }
        n++;
      }
      q.needsUpdate = true;
    }
  }
  const town = scene.getObjectByName('world-town');
  if (town?.geometry && !town.geometry.index) {
    const a = town.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i += 9) {
      const cx = (a[i] + a[i + 3] + a[i + 6]) / 3, cz = (a[i + 2] + a[i + 5] + a[i + 8]) / 3;
      if (zone.dist(cx, cz) > 25) continue;
      for (let k = 0; k < 9; k += 3) { a[i + k] = cx; a[i + k + 1] = -60; a[i + k + 2] = cz; }
      n++;
    }
    town.geometry.attributes.position.needsUpdate = true;
  }
  return n;
}

// The world's base lawn plane ends at x = -3199 (campus bounds + 1.5 km); extend it under the west end of the field
// with the very same terrain material so the seam is invisible.
function extendGround(scene, zone, group) {
  const base = scene.getObjectByName('world-ground');
  if (!base?.geometry) return null;
  const R = zone.R, M = 90;
  const C = [R.P(zone.u0 - M, zone.v0 - M), R.P(zone.u1 + M, zone.v0 - M), R.P(zone.u1 + M, zone.v1 + M), R.P(zone.u0 - M, zone.v1 + M)];
  const tris = [0, 3, 2, 0, 2, 1];
  const src = base.geometry.attributes, g = new THREE.BufferGeometry();
  for (const name of Object.keys(src)) {
    const s = src[name], k = s.itemSize, out = new Float32Array(6 * k);
    for (let i = 0; i < 6; i++) {
      const c = C[tris[i]];
      for (let j = 0; j < k; j++) {
        let v = s.array[j];
        if (name === 'position') v = j === 0 ? c[0] : j === 1 ? 0 : c[1];
        else if (name === 'normal') v = j === 1 ? 1 : 0;
        else if (name === 'uv') v = 0;
        out[i * k + j] = v;
      }
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, k));
  }
  // keep the upward winding
  const p = g.attributes.position.array;
  const cy = (p[5] - p[2]) * (p[6] - p[0]) - (p[3] - p[0]) * (p[8] - p[2]);
  if (cy < 0) for (const name of Object.keys(src)) {
    const a = g.attributes[name].array, k = g.attributes[name].itemSize;
    for (let t = 0; t < 6; t += 3) for (let j = 0; j < k; j++) { const tmp = a[(t + 1) * k + j]; a[(t + 1) * k + j] = a[(t + 2) * k + j]; a[(t + 2) * k + j] = tmp; }
  }
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, base.material);
  m.name = 'airport-ground'; m.receiveShadow = true; m.matrixAutoUpdate = false;
  group.add(m);
  return m;
}

// ------------------------------------------------------------------------------------------------ geometry accumulator
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();
class Acc {
  constructor({ color = false, bias = false } = {}) { this.p = []; this.n = []; this.u = []; this.c = color ? [] : null; this.b = bias ? [] : null; }
  vert(x, y, z, nx, ny, nz, u, v, col, bias) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v);
    if (this.c) { if (col) this.c.push(col[0], col[1], col[2]); else this.c.push(1, 1, 1); }
    if (this.b) this.b.push(bias || 0);
  }
  /** Triangle from [x,y,z,u,v] points; winding fixed so the face normal matches nrm. */
  tri(A, B, C, nrm, col, bias) {
    const ax = B[0] - A[0], ay = B[1] - A[1], az = B[2] - A[2], bx = C[0] - A[0], by = C[1] - A[1], bz = C[2] - A[2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    if (cx * nrm[0] + cy * nrm[1] + cz * nrm[2] < 0) { const t = B; B = C; C = t; }
    for (const P of [A, B, C]) this.vert(P[0], P[1], P[2], nrm[0], nrm[1], nrm[2], P[3], P[4], col, bias);
  }
  quad(A, B, C, D, nrm, col, bias) { this.tri(A, B, C, nrm, col, bias); this.tri(A, C, D, nrm, col, bias); }
  /** Flat horizontal quad from 4 [x,z] corners with constant or per-corner uv. */
  flatQuad(c, y, uvs, col, bias) {
    const U = (i) => (uvs.length === 2 ? uvs : uvs[i]);
    const P = c.map((p, i) => [p[0], y, p[1], U(i)[0], U(i)[1]]);
    this.quad(P[0], P[1], P[2], P[3], UP, col, bias);
  }
  /** Oriented box (rotation ry about +y), uv = metres / tile on each face. */
  box(cx, cy, cz, w, h, d, ry = 0, col = null, tile = 1) {
    const c = Math.cos(ry), s = Math.sin(ry), e = [w / 2, h / 2, d / 2];
    for (const F of FACES) {
      const eu = Math.abs(F[3]) * e[0] + Math.abs(F[4]) * e[1] + Math.abs(F[5]) * e[2];
      const ev = Math.abs(F[6]) * e[0] + Math.abs(F[7]) * e[1] + Math.abs(F[8]) * e[2];
      const ox = F[0] * e[0], oy = F[1] * e[1], oz = F[2] * e[2];
      const nx = F[0] * c + F[2] * s, nz = -F[0] * s + F[2] * c;
      const V = [];
      for (const [su, sv] of CORN) {
        const lx = ox + F[3] * eu * su + F[6] * ev * sv, ly = oy + F[4] * eu * su + F[7] * ev * sv, lz = oz + F[5] * eu * su + F[8] * ev * sv;
        V.push([cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c, (su + 1) * eu / tile, (sv + 1) * ev / tile]);
      }
      for (const i of [0, 1, 2, 0, 2, 3]) { const P = V[i]; this.vert(P[0], P[1], P[2], nx, F[1], nz, P[3], P[4], col, 0); }
    }
  }
  /** Add a three.js geometry (transformed by m); tile = number -> box-projected uvs at that size. */
  geom(g, m, col, tile) {
    let gi = g.index ? g.toNonIndexed() : g.clone();
    if (m) gi.applyMatrix4(m);
    if (typeof tile === 'number') boxUV(gi, tile);
    const P = gi.attributes.position.array, N = gi.attributes.normal?.array, U = gi.attributes.uv?.array;
    for (let i = 0, k = 0; i < P.length; i += 3, k += 2) this.vert(P[i], P[i + 1], P[i + 2], N ? N[i] : 0, N ? N[i + 1] : 1, N ? N[i + 2] : 0, U ? U[k] : 0, U ? U[k + 1] : 0, col, 0);
  }
  /** Stamp a pre-flattened template {p, n} translated by (x, y, z), optionally rotated by ry. */
  stamp(T, x, y, z, col, ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry), P = T.p, N = T.n;
    for (let i = 0; i < P.length; i += 3) this.vert(x + P[i] * c + P[i + 2] * s, y + P[i + 1], z - P[i] * s + P[i + 2] * c, N[i] * c + N[i + 2] * s, N[i + 1], -N[i] * s + N[i + 2] * c, 0, 0, col, 0);
  }
  get tris() { return this.p.length / 9; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.b) g.setAttribute('aBias', new THREE.Float32BufferAttribute(this.b, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
const UP = [0, 1, 0];
const FACES = [[1, 0, 0, 0, 0, -1, 0, 1, 0], [-1, 0, 0, 0, 0, 1, 0, 1, 0], [0, 1, 0, 1, 0, 0, 0, 0, -1], [0, -1, 0, 1, 0, 0, 0, 0, 1], [0, 0, 1, 1, 0, 0, 0, 1, 0], [0, 0, -1, -1, 0, 0, 0, 1, 0]];
const CORN = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
function tmpl(g) { const gi = g.index ? g.toNonIndexed() : g; return { p: gi.attributes.position.array, n: gi.attributes.normal.array }; }

// polygon helpers ([x,z] point lists)
const ringOf = (flat) => { const r = []; for (let i = 0; i < flat.length; i += 2) r.push([flat[i], flat[i + 1]]); return r; };
const areaOf = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const inPoly = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const centroidOf = (r) => { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; };
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + dx * t - px, az + dz * t - pz);
}
function fillPoly(acc, r, y, col, bias, tile) {
  const contour = r.map((p) => new THREE.Vector2(p[0], p[1]));
  let faces; try { faces = THREE.ShapeUtils.triangulateShape(contour, []); } catch { faces = []; }
  for (const f of faces) {
    const P = f.map((i) => [r[i][0], y, r[i][1], r[i][0] / tile, r[i][1] / tile]);
    acc.tri(P[0], P[1], P[2], UP, col, bias);
  }
}
// ribbon along a polyline (pavement / paint), with round joints when joint > 0
function ribbon(acc, pts, w, y, col, bias, tile, joint = 0, uvFix = null) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    if (L < 0.01) continue;
    const nx = (-dz / L) * w / 2, nz = (dx / L) * w / 2;
    const C = [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]];
    acc.flatQuad(C, y, uvFix || C.map((p) => [p[0] / tile, p[1] / tile]), col, bias);
  }
  if (joint > 0) for (const p of pts) disc(acc, p[0], p[1], w / 2, y, col, bias, tile, joint, uvFix);
}
function disc(acc, x, z, r, y, col, bias, tile, seg = 12, uvFix = null) {
  for (let k = 0; k < seg; k++) {
    const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
    const P = [[x, z], [x + Math.cos(a0) * r, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, z + Math.sin(a1) * r]]
      .map((p) => [p[0], y, p[1], uvFix ? uvFix[0] : p[0] / tile, uvFix ? uvFix[1] : p[1] / tile]);
    acc.tri(P[0], P[1], P[2], UP, col, bias);
  }
}
// Liang-Barsky: part of segment a->b inside a runway's pavement rectangle (+margin), as [t0, t1] or null
function clipRect(a, b, R, m) {
  const [ua, va] = R.loc(a[0], a[1]), [ub, vb] = R.loc(b[0], b[1]);
  let t0 = 0, t1 = 1;
  const U = R.pave + m, V = R.w / 2 + m;
  for (const [p, q] of [[-(ub - ua), ua + U], [ub - ua, U - ua], [-(vb - va), va + V], [vb - va, V - va]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return t0 < t1 ? [t0, t1] : null;
}
function outsideParts(a, b, rects, m) {
  let iv = [[0, 1]];
  for (const R of rects) {
    const c = clipRect(a, b, R, m); if (!c) continue;
    const nx = [];
    for (const [s, e] of iv) { if (c[1] <= s || c[0] >= e) { nx.push([s, e]); continue; } if (c[0] > s) nx.push([s, c[0]]); if (c[1] < e) nx.push([c[1], e]); }
    iv = nx;
  }
  return iv.map(([s, e]) => [[a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s], [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e]]);
}

// ------------------------------------------------------------------------------------------------ textures
function noiseCanvas(g, w, h, amp, seed) {
  const id = g.getImageData(0, 0, w, h), d = id.data, r = rng(seed);
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amp; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(id, 0, 0);
}
function asphaltTex() {
  return canvasTex('aptAsphalt', 256, 256, (g, w, h) => {
    g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, w, h);
    const r = rng(501);
    for (let i = 0; i < 260; i++) { g.globalAlpha = 0.06 + r() * 0.1; g.fillStyle = r() < 0.5 ? '#9a9a9a' : '#f4f4f4'; const s = 3 + r() * 26; g.beginPath(); g.ellipse(r() * w, r() * h, s, s * (0.4 + r()), r() * 3, 0, 7); g.fill(); }
    g.globalAlpha = 0.25; g.strokeStyle = '#7a7a7a'; g.lineWidth = 1;   // sealed cracks
    for (let i = 0; i < 5; i++) { g.beginPath(); let x = r() * w, y = r() * h; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
    g.globalAlpha = 1;
    noiseCanvas(g, w, h, 46, 502);
  });
}
function sidingTex() {
  return canvasTex('aptSiding', 256, 256, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const ph = (x % 16) / 16, rib = ph < 0.2 ? 0.78 : ph < 0.3 ? 1.0 : ph < 0.5 ? 0.92 : 0.88;
      const v = Math.round(225 * rib); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, h);
    }
    const r = rng(511); g.globalAlpha = 0.08;
    for (let i = 0; i < 40; i++) { g.fillStyle = '#5a5040'; g.fillRect(r() * w, r() * h * 0.5, 2 + r() * 6, h); }
    g.globalAlpha = 1; noiseCanvas(g, w, h, 10, 512);
  });
}
function windowTex(lit) {
  return canvasTex(lit ? 'aptWinLit' : 'aptWin', 256, 128, (g, w, h) => {
    const r = rng(lit ? 522 : 521);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = i * 64, y = j * 64;
      if (lit) { const on = r() < 0.55; g.fillStyle = on ? `rgb(${230 + r() * 25},${190 + r() * 40},${120 + r() * 50})` : '#000'; g.fillRect(x, y, 64, 64); }
      else { const gr = g.createLinearGradient(x, y, x + 64, y + 64); gr.addColorStop(0, '#9fb6c8'); gr.addColorStop(0.5, '#4d6478'); gr.addColorStop(1, '#2b3a48'); g.fillStyle = gr; g.fillRect(x, y, 64, 64); }
    }
    g.fillStyle = lit ? '#000' : '#2a2c2e';
    for (let i = 0; i <= 4; i++) g.fillRect(i * 64 - 3, 0, 6, h);
    for (let j = 0; j <= 2; j++) g.fillRect(0, j * 64 - 3, w, 6);
  }, { repeat: true });
}
function chainTex() {
  return canvasTex('aptChain', 128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(215,220,225,1)'; g.lineWidth = 3;
    for (let k = -4; k <= 4; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32 + 128, 128); g.stroke(); g.beginPath(); g.moveTo(k * 32 + 128, 0); g.lineTo(k * 32, 128); g.stroke(); }
  }, { aniso: 4 });
}
function sockTex() {
  return canvasTex('aptSock', 8, 128, (g, w, h) => {
    for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#f4f1ea' : '#ff5a12'; g.fillRect(0, (i * h) / 5, w, h / 5 + 1); }
  }, { repeat: false });
}
// Runway / taxiway paint atlas: designation numerals, solid white + yellow blocks, tyre-rubber streaks.
function paintAtlas(designations) {
  const cells = {}, W = 1024, H = 512;
  designations.forEach((txt, i) => { cells[txt] = [i * 236, 0, 232, 264]; });
  const tex = canvasTex('aptPaint:' + designations.join(','), W, H, (g) => {
    g.clearRect(0, 0, W, H);
    designations.forEach((txt, i) => {
      const [x0, , cw, ch] = cells[txt];
      g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'center';
      g.font = 'bold 350px Arial, Helvetica, sans-serif';
      const digits = txt.split(''), dw = cw * 0.36, gap = cw * 0.28 - 6;
      const tot = digits.length * dw + (digits.length - 1) * gap;
      digits.forEach((dg, k) => {
        const m = g.measureText(dg).width || 190, cx = x0 + (cw - tot) / 2 + k * (dw + gap) + dw / 2;
        g.save(); g.translate(cx, ch - 6); g.scale(dw / m, 1); g.fillText(dg, 0, 0); g.restore();
      });
    });
    g.fillStyle = '#ffffff'; g.fillRect(960, 4, 60, 120);
    g.fillStyle = '#f2c230'; g.fillRect(960, 140, 60, 120);
    const r = rng(531);
    for (let i = 0; i < 900; i++) {
      const x = r() * W, wd = 2 + r() * 7, a = 0.05 + r() * 0.16;
      g.fillStyle = `rgba(18,18,18,${a})`; g.fillRect(x, 280 + r() * 40, wd, 160 + r() * 60);
    }
  }, { repeat: false });
  const uvRect = ([x, y, w, h]) => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
  return { tex, cell: (t) => uvRect(cells[t]), WHITE: [990 / W, 1 - 64 / H], YELLOW: [990 / W, 1 - 200 / H], RUBBER: uvRect([0, 282, 1024, 226]) };
}
// Sign atlas: small airfield signs (hold / location / distance remaining) and building lettering, packed in rows.
function signAtlas(entries) {
  const W = 1024, H = 1024, RH = 64, map = {};
  let x = 0, y = 0;
  for (const e of entries) { if (x + e.w > W) { x = 0; y += RH; } map[e.id] = [x, y, e.w, RH]; x += e.w; }
  const tex = canvasTex('aptSigns:' + entries.map((e) => e.id + '=' + e.text).join('|'), W, H, (g) => {
    g.clearRect(0, 0, W, H);
    for (const e of entries) {
      const [x0, y0, w, h] = map[e.id];
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (e.bg) { g.fillStyle = e.bg; g.fillRect(x0, y0, w, h); }
      if (e.border) { g.strokeStyle = e.border; g.lineWidth = 4; g.strokeRect(x0 + 5, y0 + 5, w - 10, h - 10); }
      const fs = e.fs || 44;
      g.font = `bold ${fs}px ${e.font || 'Arial, Helvetica, sans-serif'}`;
      const m = g.measureText(e.text).width || e.text.length * fs * 0.6, sx = Math.min(1, (w * 0.92) / m);
      g.save(); g.translate(x0 + w / 2, y0 + h / 2 + 2); g.scale(sx, 1);
      if (e.stroke) { g.strokeStyle = e.stroke; g.lineWidth = 3; g.strokeText(e.text, 0, 0); }
      g.fillStyle = e.fg; g.fillText(e.text, 0, 0); g.restore();
    }
  }, { repeat: false, aniso: 8 });
  const uv = (id, sub = null) => {
    const [x0, y0, w, h] = map[id];
    const [sx, sw] = sub || [0, 1];
    const xa = x0 + w * sx, xb = xa + w * sw;
    return [xa / W, 1 - (y0 + h) / H, xb / W, 1 - y0 / H];
  };
  return { tex, uv, aspect: (id) => map[id][2] / RH };
}
// Plane decal atlas (Motion P + tail numbers), cells 256 x 128.
function decalAtlas(tails) {
  const W = 1024, H = 1024, cells = {};
  tails.forEach((t, i) => { const k = i + 1; cells[t] = [(k % 4) * 256, Math.floor(k / 4) * 128]; });
  const tex = canvasTex('aptDecals:' + tails.join(','), W, H, (g) => {
    g.clearRect(0, 0, W, H);
    // Motion P in a 128 x 128 square of cell 0 (same drawing as plane_model.js, half scale)
    g.save(); g.translate(64, 64); g.scale(0.5, 0.5); g.transform(1, 0, -0.25, 1, 0, 0);
    g.fillStyle = '#cfb991'; g.strokeStyle = '#111'; g.lineWidth = 10;
    g.beginPath(); g.moveTo(-50, 90); g.lineTo(-50, -90); g.lineTo(20, -90); g.arc(20, -40, 50, -Math.PI / 2, Math.PI / 2); g.lineTo(-10, 10); g.lineTo(-10, 90); g.closePath();
    g.stroke(); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(16, -40, 18, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 3; i++) g.fillRect(-110, -60 + i * 34, 48 - i * 8, 14);
    g.restore();
    g.font = 'bold 60px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#141414';
    tails.forEach((t) => { const [x, y] = cells[t]; g.fillText(t, x + 128, y + 64, 245); });
  }, { repeat: false, aniso: 4 });
  const rect = (x, y, w, h) => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
  return { tex, P: rect(0, 0, 128, 128), tail: (t) => rect(cells[t][0], cells[t][1], 256, 128) };
}

// ------------------------------------------------------------------------------------------------ materials
// glow sprites: at least 2.5 px, and pulled 3 m toward the camera so the ground doesn't clip their lower half
function glowPatch(m, pull = 3, maxPx = 30) {
  // halos: >= 2.5 px far away, capped close up (no glowing domes beside the camera), pulled toward the camera
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', `gl_PointSize = clamp(gl_PointSize, 2.5, ${maxPx.toFixed(1)});
      mvPosition.xyz *= 1.0 - min(0.5, ${pull.toFixed(1)} / max(1.0, -mvPosition.z));
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>`);
  };
  m.customProgramCacheKey = () => 'aptGlow' + pull + '_' + maxPx;
  return m;
}
function biasPatch(m, mode) {
  // mode: number = constant NDC depth bias; 'attr' = per-vertex aBias. Keeps thin ground layers stable at any range.
  const key = 'aptBias' + (typeof mode === 'number' ? mode.toExponential(1) : 'A');
  return addPatch(m, key, (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + (mode === 'attr' ? 'attribute float aBias;' : ''))
      .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z -= ' + (mode === 'attr' ? 'aBias' : mode.toExponential(3)) + ' * gl_Position.w;');
  });
}

// ------------------------------------------------------------------------------------------------ plane templates
// Bake createPlaneModel() meshes once per scheme into flat vertex-coloured parts (body / prop / decals) so parked and
// AI aircraft cost 1-3 draw calls each instead of ~25.
const TEMPLATES = new Map();
function planeTemplate(scheme) {
  if (TEMPLATES.has(scheme)) return TEMPLATES.get(scheme);
  const pl = createPlaneModel({ tail: 'N0PU', scheme });
  pl.group.updateMatrixWorld(true);
  const propInv = pl.prop.matrixWorld.clone().invert();
  const T = { body: [], prop: [], decal: [], pivot: new THREE.Vector3().setFromMatrixPosition(pl.prop.matrixWorld), dims: pl.dims };
  pl.group.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    let inPilot = false, inProp = false;
    for (let p = o.parent; p; p = p.parent) { if (p === pl.pilot) inPilot = true; if (p === pl.prop) inProp = true; }
    if (m.transparent && m.opacity === 0 && !m.map) return;               // strobes, beacon, prop disc
    const mw = inProp ? propInv.clone().multiply(o.matrixWorld) : o.matrixWorld;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(mw);
    const part = { p: g.attributes.position.array, n: g.attributes.normal.array, u: g.attributes.uv?.array || null, pilot: inPilot };
    if (m.map) { part.kind = m.map.image && m.map.image.width === 256 ? 'P' : 'tail'; T.decal.push(part); return; }
    part.col = m.transparent ? lin('#1d2733') : [m.color.r, m.color.g, m.color.b];
    (inProp ? T.prop : T.body).push(part);
  });
  // free the throwaway per-instance materials / tail canvas
  pl.group.traverse((o) => { if (o.isMesh && o.material.map) o.material.dispose?.(); });
  TEMPLATES.set(scheme, T);
  return T;
}
const _nm = new THREE.Matrix3();
function emitParts(acc, parts, M, { skipPilot = false, remap = null } = {}) {
  _nm.getNormalMatrix(M);
  for (const part of parts) {
    if (skipPilot && part.pilot) continue;
    const P = part.p, N = part.n, U = part.u, r = remap ? remap(part.kind) : null;
    for (let i = 0, k = 0; i < P.length; i += 3, k += 2) {
      _v.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(M);
      _n.set(N[i], N[i + 1], N[i + 2]).applyMatrix3(_nm).normalize();
      let u = U ? U[k] : 0, v = U ? U[k + 1] : 0;
      if (r) { u = r[0] + u * (r[2] - r[0]); v = r[1] + v * (r[3] - r[1]); }
      acc.vert(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, u, v, part.col, 0);
    }
  }
}

// ------------------------------------------------------------------------------------------------ AI traffic pattern
// Left traffic for runway 28 (pattern south of the field, 1,000 ft AGL), touch-and-goes. Control points in the
// runway-28 frame: u metres past the 28 threshold toward the 10 end, v metres to the left (south), h height.
const PATTERN = [
  [-2600, 0, 150, 40], [-1300, 0, 82, 38], [-420, 0, 36, 35], [100, 0, 9, 33], [290, 0, 0.8, 31], [420, 0, 0, 30],
  [800, 0, 0, 29], [1150, 0, 0, 31], [1430, 0, 9, 34], [1880, 0, 52, 37], [2650, 0, 135, 41], [3300, 110, 205, 44],
  [3650, 650, 268, 47], [3420, 1260, 300, 50], [2400, 1460, 305, 51], [600, 1460, 305, 51], [-900, 1410, 300, 49],
  [-2000, 1220, 265, 46], [-2850, 760, 215, 43], [-3150, 260, 180, 41],
];
function buildPath(R) {
  const T = R.thrB, f = [-R.d[0], -R.d[1]], left = [f[1], -f[0]];
  const pts = PATTERN.map(([u, v, h]) => new THREE.Vector3(T[0] + f[0] * u + left[0] * v, h + Y.rwy, T[1] + f[1] * u + left[1] * v));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const N = 2400, n = PATTERN.length;
  const px = new Float32Array(N + 1), py = new Float32Array(N + 1), pz = new Float32Array(N + 1), cum = new Float32Array(N + 1);
  const spd = new Float32Array(N + 1), yaw = new Float32Array(N + 1), pitch = new Float32Array(N + 1), bank = new Float32Array(N + 1);
  const q = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const t = (i % N) / N; curve.getPoint(t, q);
    px[i] = q.x; py[i] = Math.max(Y.rwy, q.y); pz[i] = q.z;
    const s = t * n, i0 = Math.floor(s) % n, fr = s - Math.floor(s);
    spd[i] = PATTERN[i0][3] + (PATTERN[(i0 + 1) % n][3] - PATTERN[i0][3]) * fr;
    if (i > 0) cum[i] = cum[i - 1] + Math.hypot(px[i] - px[i - 1], py[i] - py[i - 1], pz[i] - pz[i - 1]);
  }
  for (let i = 0; i <= N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    const dx = px[b] - px[a], dz = pz[b] - pz[a], dy = py[b] - py[a], dh = Math.hypot(dx, dz) || 1e-3;
    yaw[i] = yawOf(dx, dz);
    const air = py[i] > Y.rwy + 0.6;
    pitch[i] = Math.atan2(dy, dh) + (air ? 0.05 : 0);
  }
  const G = 9.81;
  for (let i = 0; i <= N; i++) {
    const a = (i - 3 + N) % N, b = (i + 3) % N;
    let dyaw = yaw[b] - yaw[a]; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    const ds = Math.abs(cum[Math.max(a, b)] - cum[Math.min(a, b)]) || 1;
    const rate = (dyaw / Math.min(ds, 60)) * spd[i];
    bank[i] = py[i] > Y.rwy + 3 ? Math.max(-0.55, Math.min(0.55, Math.atan((spd[i] * rate) / G))) : 0;
  }
  // smooth bank
  const sb = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) { let s = 0; for (let k = -12; k <= 12; k++) s += bank[(i + k + N) % N]; sb[i] = s / 25; }
  return { N, px, py, pz, cum, spd, yaw, pitch, bank: sb, total: cum[N] };
}

// ------------------------------------------------------------------------------------------------ build
export function build(ctx, _anchor) {
  const t0 = performance.now();
  const RW = RWY_FALLBACK.map(frame);
  const R1 = RW[0];
  const zone = makeZone(R1);
  // fly-out spawn points: on the centreline 15 m past each 10/28 threshold, facing down the runway
  const in28 = [-R1.d[0], -R1.d[1]], in10 = R1.d;
  const SP28 = { x: +(R1.thrB[0] + in28[0] * 15).toFixed(1), z: +(R1.thrB[1] + in28[1] * 15).toFixed(1), yaw: +yawOf(in28[0], in28[1]).toFixed(4), speed: 0, throttle: 0 };
  const SP10 = { x: +(R1.thrA[0] + in10[0] * 15).toFixed(1), z: +(R1.thrA[1] + in10[1] * 15).toFixed(1), yaw: +yawOf(in10[0], in10[1]).toFixed(4), speed: 0, throttle: 0 };
  const ringT = { x: TERM.door.x, z: TERM.door.z + 6.2 };
  ctx.data.landmarks.airport = {
    x: TERM.x, z: TERM.z, n: 'Purdue University Airport (KLAF)',
    approach: { x: ringT.x, z: ringT.z + 2.0, yaw: Math.PI },          // airside of the terminal, facing the ramp
    flyOut: { rwy28: SP28, rwy10: SP10 },
  };

  const group = new THREE.Group();
  group.name = 'airport';
  ctx.scene.add(group);

  // ---- fly-out interacts + gold rings
  const flyOut = (sp, where) => () => {
    if (ctx.plane?.spawnAt) ctx.plane.spawnAt({ ...sp });
    else console.info(`[airport] fly-out from ${where}: ctx.plane not available yet; spawnAt args`, sp);
  };
  ctx.interact?.add({ x: ringT.x, z: ringT.z, r: 3.5, prompt: '[E] Take a plane up from Runway 28', action: flyOut(SP28, 'terminal / runway 28') });
  ctx.interact?.add({ x: FBO_RING.x, z: FBO_RING.z, r: 3.5, prompt: '[E] Take a plane up from Runway 10', action: flyOut(SP10, 'FBO / runway 10') });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xe8c66a, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  {
    const ra = new Acc();
    for (const p of [ringT, FBO_RING]) {
      ra.geom(new THREE.RingGeometry(1.45, 1.75, 48).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(p.x, 0.09, p.z));
      ra.geom(new THREE.CircleGeometry(0.3, 20).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(p.x, 0.09, p.z));
    }
    const ring = new THREE.Mesh(ra.build(), ringMat); ring.renderOrder = 3; ring.name = 'airport-flyout-rings';
    group.add(ring);
  }

  // ---- terrain: flatten the hills ring + clear tree blobs / farmsteads under the field, extend the lawn west
  let cleared = 0;
  try { cleared = clearHorizon(ctx.scene, zone); extendGround(ctx.scene, zone, group); } catch (e) { console.warn('[airport] terrain fix failed', e); }

  ctx.labels.add({ name: 'Purdue University Airport (KLAF)', x: TERM.x, z: TERM.z + 30, r: 90 });
  ctx.labels.add({ name: 'Runway 28 · KLAF', x: R1.thrB[0], z: R1.thrB[1], r: 70 });
  ctx.labels.add({ name: 'Runway 10 · KLAF', x: R1.thrA[0], z: R1.thrA[1], r: 70 });

  // ---- state filled in by the async part
  const night = { list: [], last: -1 };
  const st = { ready: false, ai: [], socks: [], beacon: null, rabbit: null, aiLights: null, halos: null, lens: null, far: [], t: 0, grassT: 0, grass: null, grassHidden: false, paved: null };
  const tSync = performance.now() - t0;

  fetch('data/airport.json')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
    .catch((e) => { console.warn('[airport] airport.json unavailable, using built-in runway data only', e); return null; })
    .then(async (data) => {
      try {
        // build into a hidden sub-group, compile its shaders in the background, then reveal it (no frame stalls)
        const field = new THREE.Group(); field.name = 'airport-field'; field.visible = false; group.add(field);
        const stats = await buildField(ctx, field, data, RW, night, st);
        if (ctx.warmShaders) await ctx.warmShaders(field);
        if (ctx.warmBuffers) await ctx.warmBuffers(field, { budget: 4, pause: () => new Promise((r) => requestAnimationFrame(r)) });
        field.visible = true;
        st.ready = true;
        const ms = stats.ms;
        console.info(`[airport] KLAF built: sync ${tSync.toFixed(1)} ms + field ${ms} ms main-thread in ${Object.keys(stats.stages).length} yielding chunks ${JSON.stringify(stats.stages)}; ${stats.meshes} meshes / ${stats.draws} draw calls, ` +
          `${Math.round(stats.tris / 1000)}k triangles; ${stats.buildings} buildings, ${stats.parked} parked + ${stats.ai} AI planes, ${stats.lights} lights, ` +
          `${stats.people} people; terrain items cleared: ${cleared}; fly-out rwy28 ${JSON.stringify(SP28)} rwy10 ${JSON.stringify(SP10)}`);
        ctx.airport = { stats, flyOut: { rwy28: SP28, rwy10: SP10 }, group };
      } catch (e) { console.warn('[airport] field build failed', e); }
    });

  const camPos = new THREE.Vector3();
  function update(dt, env) {
    st.t += dt;
    const n = env?.night ?? ctx.uniforms.uNight.value;
    ringMat.opacity = 0.38 + 0.25 * Math.sin(st.t * 2.4);
    if (!st.ready) return;
    if (Math.abs(n - night.last) > 0.005) {
      night.last = n;
      for (const [m, d, k] of night.list) m.emissiveIntensity = d + (k - d) * n;
      if (st.halos) { st.halos.material.opacity = Math.min(1, n * 1.4); st.halos.visible = n > 0.03; }
      if (st.lens) st.lens.material.color.setScalar(0.35 + 0.95 * n);
      if (st.beacon) st.beacon.beam.visible = n > 0.05;
      if (st.rabbit) st.rabbit.visible = n > 0.05;
      if (st.aiLights) st.aiLights.visible = n > 0.05;
    }
    (env?.camera || ctx.camera).getWorldPosition(camPos);
    const farAway = Math.hypot(camPos.x - TERM.x, camPos.z - (TERM.z + 300)) > 2600;
    for (const m of st.far) m.visible = !farAway;
    st.grassT -= dt;
    if (st.grassT <= 0 && st.paved) {
      st.grassT = 0.25;
      const p = env?.player || camPos;
      if (!st.grass) st.grass = ctx.scene.getObjectByName('world-grass') || false;
      const hide = p.z > 1100 && zone.dist(p.x, p.z) === 0 && st.paved(p.x, p.z);
      if (st.grass && hide !== st.grassHidden) { st.grass.visible = !hide; st.grassHidden = hide; }
    }
    // windsocks: point downwind (uWind is the cloud-drift / wind vector, m/s), droop when calm, flutter
    const w = ctx.uniforms.uWind?.value, wx = w ? w.x : 3, wz = w ? w.y : 1, ws = Math.hypot(wx, wz);
    for (const s of st.socks) {
      const k = Math.min(1, ws / 7.7);
      s.yaw.rotation.y = Math.atan2(-wz, wx) + Math.sin(st.t * 2.9 + s.ph) * 0.06 * (0.4 + k);
      s.droop.rotation.z = -(1 - k) * 1.25 - 0.06 + Math.sin(st.t * 6.3 + s.ph) * 0.04 * k;
    }
    if (st.beacon) st.beacon.rot.rotation.y += dt * 1.26;           // 12 rpm -> 24 flashes/min (green + white)
    if (st.rabbit && st.rabbit.visible) {                            // MALSR sequenced flashers, twice a second
      const ph = (st.t * 2) % 1, idx = Math.floor(ph * 7);
      st.rabbit.geometry.setDrawRange(Math.min(idx, 4), idx < 5 ? 1 : 0);
    }
    for (const p of st.ai) stepAI(p, dt, n);
    if (st.aiLights) st.aiLights.geometry.attributes.position.needsUpdate = true;
  }

  // AI planes along the precomputed pattern
  function stepAI(p, dt, n) {
    const P = p.path;
    let i = p.i;
    const v = P.spd[i]; p.s += v * dt;
    if (p.s >= P.total) { p.s -= P.total; i = 0; }
    while (i < P.N - 1 && P.cum[i + 1] < p.s) i++;
    p.i = i;
    const f = (p.s - P.cum[i]) / Math.max(1e-3, P.cum[i + 1] - P.cum[i]);
    const L = (a) => a[i] + (a[i + 1] - a[i]) * f;
    let dyaw = P.yaw[i + 1] - P.yaw[i]; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    const o = p.obj;
    o.position.set(L(P.px), L(P.py), L(P.pz));
    o.rotation.set(L(P.pitch), P.yaw[i] + dyaw * f, L(P.bank), 'YXZ');
    p.prop.rotation.z += dt * 34;
    if (st.aiLights) {
      o.updateMatrixWorld();
      const a = st.aiLights.geometry.attributes.position.array, b = p.li * 3;
      for (let k = 0; k < 4; k++) { _v.fromArray(AI_LIGHT_LOCAL, k * 3).applyMatrix4(o.matrixWorld); a[b + k * 3] = _v.x; a[b + k * 3 + 1] = _v.y; a[b + k * 3 + 2] = _v.z; }
      void n;
    }
  }
  return { group, update };
}
const AI_LIGHT_LOCAL = [-6.12, 1.14, -0.82, 6.12, 1.14, -0.82, 0, 2.86, 3.9, 0, 0.75, -3.6];   // nav R, nav G, tail strobe, landing light

// ------------------------------------------------------------------------------------------------ the field
const yieldTask = () => new Promise((r) => {
  if (globalThis.scheduler?.yield) globalThis.scheduler.yield().then(r);
  else if (typeof MessageChannel === 'function') { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); r(); }; ch.port2.postMessage(0); }
  else setTimeout(r, 0);
});
async function buildField(ctx, group, data, RWfb, night, st) {
  const tm = {}; let tl = performance.now(), busy = 0;
  const lap = async (k) => { const n = performance.now(); tm[k] = +(n - tl).toFixed(1); busy += n - tl; await yieldTask(); tl = performance.now(); };
  const RW = data?.runways?.length ? data.runways.map(frame) : RWfb;
  const R1 = RW[0];
  const taxis = (data?.taxiways || []).map((t) => ({ ref: t.ref, w: t.w, p: ringOf(t.p) }));
  const aprons = (data?.aprons || []).map((a) => ringOf(a.p));
  const roads = (data?.roads || []).map((r) => ({ t: r.t, w: r.w, p: ringOf(r.p) }));
  const lots = (data?.parking || []).map((a) => ringOf(a.p));
  const blds = (data?.buildings || []).map((b) => ({ ...b, r: ringOf(b.p) }));
  const fences = (data?.fences || []).map(ringOf);
  const holds = data?.holds || [];
  const aero = data?.aerodrome ? ringOf(data.aerodrome.p) : null;
  const R = rng(4242);
  const lotCars = [];

  // segment index for "near pavement" tests
  const segs = [];
  for (const t of taxis) for (let i = 0; i < t.p.length - 1; i++) segs.push({ a: t.p[i], b: t.p[i + 1], hw: t.w / 2, kind: 'taxi', ref: t.ref });
  for (const r of roads) for (let i = 0; i < r.p.length - 1; i++) segs.push({ a: r.p[i], b: r.p[i + 1], hw: r.w / 2, kind: 'road' });
  const CELL = 60, grid = new Map();
  const gk = (ix, iz) => ix * 73856093 ^ iz * 19349663;
  for (const s of segs) {
    const m = s.hw + 30;
    for (let ix = Math.floor((Math.min(s.a[0], s.b[0]) - m) / CELL); ix <= Math.floor((Math.max(s.a[0], s.b[0]) + m) / CELL); ix++)
      for (let iz = Math.floor((Math.min(s.a[1], s.b[1]) - m) / CELL); iz <= Math.floor((Math.max(s.a[1], s.b[1]) + m) / CELL); iz++) {
        const k = gk(ix, iz); let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(s);
      }
  }
  const nearSeg = (x, z, kind, extra = 0) => {
    const c = grid.get(gk(Math.floor(x / CELL), Math.floor(z / CELL))); if (!c) return null;
    let best = null, bd = Infinity;
    for (const s of c) { if (kind && s.kind !== kind) continue; const d = segDist(x, z, s.a[0], s.a[1], s.b[0], s.b[1]) - s.hw - extra; if (d < bd) { bd = d; best = s; } }
    return best ? { s: best, d: bd } : null;
  };
  const onPavement = (x, z, m = 0) => RW.some((r) => r.inside(x, z, m)) || aprons.some((a) => inPoly(a, x, z)) || (nearSeg(x, z, null)?.d ?? 1) < m;
  // the world's 3D grass tufts follow the player and only know campus.json areas: hide them on / near the airfield pavement
  st.paved = (x, z) => onPavement(x, z, 30) || aprons.some((a) => { for (const [ox, oz] of [[30, 0], [-30, 0], [0, 30], [0, -30]]) if (inPoly(a, x + ox, z + oz)) return true; return false; }) || blds.some((b) => inPoly(b.r, x, z));

  // ================================================================ pavement + paint
  const PAV = new Acc({ color: true, bias: true }), TILE = 7;
  const C = { rwy: lin('#7a7a78'), rwyB: lin('#77777a'), pad: lin('#8d8a80'), taxi: lin('#808080'), apron: lin('#8e8b85'), road: lin('#6e6e6e'), lot: lin('#747474') };
  for (const a of aprons) fillPoly(PAV, a, Y.apron, C.apron, BIAS.apron, TILE);
  for (const l of lots) fillPoly(PAV, l, Y.road, C.lot, BIAS.road, TILE);
  for (const r of roads) ribbon(PAV, r.p, r.w, Y.road, C.road, BIAS.road, TILE, 8);
  for (const t of taxis) ribbon(PAV, t.p, t.w, Y.taxi, C.taxi, BIAS.taxi, TILE, 14);
  RW.forEach((r, i) => {
    const b = i === 0 ? BIAS.rwy : BIAS.rwyB, col = i === 0 ? C.rwy : C.rwyB;
    const Cn = [r.P(-r.half, -r.w / 2), r.P(r.half, -r.w / 2), r.P(r.half, r.w / 2), r.P(-r.half, r.w / 2)];
    PAV.flatQuad(Cn, Y.rwy, Cn.map((p) => [p[0] / TILE, p[1] / TILE]), col, b);
    // blast pads beyond the thresholds (to the ends of the OSM pavement)
    if (r.pave > r.half + 2) for (const s of [-1, 1]) {
      const Q = [r.P(s * r.half, -r.w / 2), r.P(s * r.pave, -r.w / 2), r.P(s * r.pave, r.w / 2), r.P(s * r.half, r.w / 2)];
      PAV.flatQuad(Q, Y.rwy, Q.map((p) => [p[0] / TILE, p[1] / TILE]), C.pad, b);
    }
  });

  const designations = [...new Set(RW.flatMap((r) => r.ends))];
  const PA = paintAtlas(designations);
  const PNT = new Acc();
  const WH = PA.WHITE, YE = PA.YELLOW;
  const pRect = (T, f, ra, t0, t1, v0, v1, uv, skip) => {
    const Cn = [[t0, v0], [t1, v0], [t1, v1], [t0, v1]].map(([t, v]) => [T[0] + f[0] * t + ra[0] * v, T[1] + f[1] * t + ra[1] * v]);
    if (skip) { const cx = (Cn[0][0] + Cn[2][0]) / 2, cz = (Cn[0][1] + Cn[2][1]) / 2; if (skip(cx, cz)) return; }
    if (uv.length === 2) PNT.flatQuad(Cn, Y.paint, uv);
    else PNT.flatQuad(Cn, Y.paint, [[uv[0], uv[1]], [uv[0], uv[3]], [uv[2], uv[3]], [uv[2], uv[1]]]);
  };
  // rubber deposits first (drawn under the white paint)
  RW.forEach((r, ri) => {
    for (const end of [0, 1]) {
      const T = end ? r.thrB : r.thrA, f = end ? [-r.d[0], -r.d[1]] : r.d, ra = [-f[1], f[0]];
      const skip = ri > 0 ? (x, z) => RW[0].inside(x, z, 2) : null;
      pRect(T, f, ra, 140, ri === 0 ? 720 : 480, -r.w * 0.22, r.w * 0.22, PA.RUBBER, skip);
    }
  });
  RW.forEach((r, ri) => {
    const prec = r.w >= 45, skip = ri > 0 ? (x, z) => RW[0].inside(x, z, 1) : null;
    const L = r.len;
    for (const end of [0, 1]) {
      const T = end ? r.thrB : r.thrA, f = end ? [-r.d[0], -r.d[1]] : r.d, ra = [-f[1], f[0]];
      const Q = (t0, t1, v0, v1, uv = WH) => pRect(T, f, ra, t0, t1, v0, v1, uv, skip);
      // threshold "piano keys": 12 stripes (150 ft) / 8 (100 ft), 5.75 ft wide, 150 ft long, 20 ft from the threshold
      const nb = r.w >= 45 ? 12 : r.w >= 30 ? 8 : 6, sw = 1.75, cg = 3.5;
      for (let k = 0; k < nb / 2; k++) { const v0 = cg / 2 + k * 2 * sw; Q(6, 51.7, v0, v0 + sw); Q(6, 51.7, -v0 - sw, -v0); }
      // designation numerals: 60 ft tall, read by the landing aircraft
      const num = r.ends[end], cell = PA.cell(num), NW = 16.8;
      Q(57.9, 57.9 + 18.3, -NW / 2, NW / 2, [cell[0], cell[1], cell[2], cell[3]]);
      // aiming point (1,020 ft, 150 x 30 ft) and touchdown-zone bars (precision runway)
      const apIn = prec ? 11 : 8.2, apW = prec ? 9.1 : 6.1;
      Q(311, 311 + 45.7, apIn, apIn + apW); Q(311, 311 + 45.7, -apIn - apW, -apIn);
      if (prec) for (const [ft, nbars] of [[500, 3], [1500, 2], [2000, 2], [2500, 1], [3000, 1]]) {
        for (let k = 0; k < nbars; k++) { const v0 = apIn + k * (1.83 + 1.52); Q(ft * FT, ft * FT + 22.9, v0, v0 + 1.83); Q(ft * FT, ft * FT + 22.9, -v0 - 1.83, -v0); }
      }
      // blast-pad chevrons (yellow), apex toward the threshold
      const pad = r.pave - r.half;
      if (pad > 10) {
        for (let tA = 6; tA + 4 < pad; tA += 30.5) {
          for (const s of [-1, 1]) {
            const a = [-tA, 0], b = [-tA - r.w / 2, s * r.w / 2];
            const len = Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]), (pad - tA) * Math.SQRT2), ux = (b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]), uy = (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
            const nx = -uy * 0.45, ny = ux * 0.45;
            const pts = [[a[0] + nx, a[1] + ny], [a[0] + ux * len + nx, a[1] + uy * len + ny], [a[0] + ux * len - nx, a[1] + uy * len - ny], [a[0] - nx, a[1] - ny]]
              .map(([t, v]) => [T[0] + f[0] * t + ra[0] * v, T[1] + f[1] * t + ra[1] * v]);
            PNT.flatQuad(pts, Y.paint, YE);
          }
        }
      }
    }
    // centreline: 120 ft stripes, 80 ft gaps, 36 in (precision) / 18 in wide
    const T = r.thrA, f = r.d, ra = r.rt, cw = prec ? 0.91 : 0.46;
    for (let t = 88; t + 36.6 < L - 80; t += 61) pRect(T, f, ra, t, t + 36.6, -cw / 2, cw / 2, WH, skip);
    // side stripes (3 ft) along both edges, split so the 5/23 ones stop at 10/28
    for (let t = 0; t < L; t += 30) for (const s of [-1, 1]) pRect(T, f, ra, t, Math.min(L, t + 30), s * (r.w / 2 - 1.1), s * (r.w / 2 - 0.2), WH, skip);
  });
  // taxiway centrelines (6 in yellow, drawn 30 cm), stopping at runway edges
  for (const t of taxis) {
    for (let i = 0; i < t.p.length - 1; i++) {
      for (const [a, b] of outsideParts(t.p[i], t.p[i + 1], RW, 1.5)) ribbon(PNT, [a, b], 0.3, Y.paint, null, 0, 1, 0, YE);
    }
  }
  // holding positions: runway = 2 solid + 2 dashed (dashes toward the runway); intermediate = 1 dashed line
  const holdSigns = [];
  for (const h of holds) {
    const ns = nearSeg(h.x, h.z, 'taxi', -50); if (!ns) continue;
    const s = ns.s, dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], L = Math.hypot(dx, dz); if (L < 0.1) continue;
    let tx = dx / L, tz = dz / L;
    // nearest runway centreline point
    let best = null, bd = Infinity;
    for (const r of RW) { const [u, v] = r.loc(h.x, h.z); const d = Math.abs(v) + Math.max(0, Math.abs(u) - r.half); if (d < bd) { bd = d; best = r; } }
    const cu = best.loc(h.x, h.z)[0], cp = best.P(Math.max(-best.half, Math.min(best.half, cu)), 0);
    if ((cp[0] - h.x) * tx + (cp[1] - h.z) * tz < 0) { tx = -tx; tz = -tz; }      // t now points toward the runway
    const nx = -tz, nz = tx, hw = s.hw + 0.4;
    const line = (o, dashed) => {
      for (let q = -hw; q < hw - 0.01; q += dashed ? 1.8 : 2 * hw) {
        const q1 = Math.min(hw, q + (dashed ? 0.9 : 2 * hw));
        const Cn = [[q, o - 0.15], [q1, o - 0.15], [q1, o + 0.15], [q, o + 0.15]].map(([a, b]) => [h.x + nx * a + tx * b, h.z + nz * a + tz * b]);
        PNT.flatQuad(Cn, Y.paint + 0.002, YE);
      }
    };
    if (h.t === 'runway') {
      line(-0.9, false); line(-0.3, false); line(0.3, true); line(0.9, true);
      // red mandatory sign on the left of the aircraft facing the runway, location sign on its back
      const left = [tz, -tx];
      const ends = best.ends, eA = best.thrA, eB = best.thrB;
      const dA = (eA[0] - h.x) * left[0] + (eA[1] - h.z) * left[1], dB = (eB[0] - h.x) * left[0] + (eB[1] - h.z) * left[1];
      const label = dA > dB ? `${ends[0]}-${ends[1]}` : `${ends[1]}-${ends[0]}`;
      let ref = s.ref; if (!ref) { const n2 = nearSeg(h.x, h.z, 'taxi', -40); ref = n2?.s.ref || ''; }
      holdSigns.push({ x: h.x + left[0] * (hw + 6) - tx * 1.5, z: h.z + left[1] * (hw + 6) - tz * 1.5, yaw: Math.atan2(-tx, -tz), label, ref });
    } else line(0, true);
  }
  // segmented circle + windsock site: infield north of 10/28, clear of taxiways
  let sockSite = null;
  for (const u of [-80, -160, 40, -240, 120]) for (const v of [-95, -120, -75, -145]) {
    if (sockSite) break;
    const p = R1.P(u, v);
    if (!onPavement(p[0], p[1], 24) && !blds.some((b) => inPoly(b.r, p[0], p[1]))) sockSite = p;
  }
  if (sockSite) {
    for (let k = 0; k < 12; k++) {
      const a0 = (k / 12) * Math.PI * 2, a1 = a0 + Math.PI * 2 / 12 * 0.62, r0 = 14.5, r1 = 16;
      const Cn = [[r0, a0], [r1, a0], [r1, a1], [r0, a1]].map(([rr, a]) => [sockSite[0] + Math.cos(a) * rr, sockSite[1] + Math.sin(a) * rr]);
      PNT.flatQuad(Cn, 0.08, YE);
    }
  }
  // parking-lot stall lines
  for (const l of lots) {
    let best = 0, ux = 1, uz = 0;
    for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ux = (b[0] - a[0]) / L; uz = (b[1] - a[1]) / L; } }
    const [cx, cz] = centroidOf(l);
    for (let rv = -60; rv <= 60; rv += 16) for (let ru = -80; ru <= 80; ru += 2.7) {
      const P0 = [cx + ux * ru - uz * rv, cz + uz * ru + ux * rv], P1 = [P0[0] - uz * 5, P0[1] + ux * 5];
      if (!inPoly(l, P0[0], P0[1]) || !inPoly(l, P1[0], P1[1])) continue;
      const Cn = [[P0[0] - ux * 0.06, P0[1] - uz * 0.06], [P0[0] + ux * 0.06, P0[1] + uz * 0.06], [P1[0] + ux * 0.06, P1[1] + uz * 0.06], [P1[0] - ux * 0.06, P1[1] - uz * 0.06]];
      PNT.flatQuad(Cn, Y.road + 0.03, WH);
      if (R() < 0.55 && inPoly(l, P0[0] + ux * 2.7, P0[1] + uz * 2.7)) lotCars.push({ x: P0[0] + ux * 1.35 - uz * 2.5, z: P0[1] + uz * 1.35 + ux * 2.5, ry: Math.atan2(ux, uz) });
    }
  }

  await lap('paint');
  // ================================================================ lights
  const LENS = new Acc({ color: true }), MET = new Acc({ color: true });
  const lensT = tmpl(new THREE.CylinderGeometry(0.09, 0.1, 0.13, 6)), stemT = tmpl(new THREE.CylinderGeometry(0.028, 0.028, 0.32, 4));
  const halo = [], haloC = [];
  const LC = { white: lin('#fff4dc'), green: lin('#38ff6a'), red: lin('#ff3a2a'), blue: lin('#3a6bff'), amber: lin('#ffc23a') };
  const STEM = lin('#d8b41a');
  const light = (x, z, col, h = 0.36, halo2 = true) => {
    MET.stamp(stemT, x, h / 2 - 0.02, z, STEM);
    LENS.stamp(lensT, x, h + 0.04, z, col);
    if (halo2) { halo.push(x, h + 0.1, z); haloC.push(col[0], col[1], col[2]); }
  };
  let nLights = 0;
  RW.forEach((r, ri) => {
    const off = r.w / 2 + 3;
    for (let t = 0; t <= r.len + 0.1; t += Math.min(61, r.len / Math.round(r.len / 61))) for (const s of [-1, 1]) {
      const p = r.P(-r.half + t, s * off);
      if (ri > 0 && RW[0].inside(p[0], p[1], 3)) continue;
      light(p[0], p[1], LC.white); nLights++;
    }
    for (const end of [0, 1]) {
      const T = end ? r.thrB : r.thrA, f = end ? [-r.d[0], -r.d[1]] : r.d, ra = [-f[1], f[0]];
      for (let v = -r.w / 2 - 3; v <= r.w / 2 + 3.01; v += 3) {
        if (Math.abs(v) < r.w / 2 - 2 && Math.abs(v) > 6) continue;   // in-pavement threshold lights only near the edges
        light(T[0] - f[0] * 1 + ra[0] * v, T[1] - f[1] * 1 + ra[1] * v, LC.green, 0.3); nLights++;
      }
      // PAPI: 4 boxes on the left, ~1,000 ft from the threshold (2 white + 2 red = on glide path)
      if (ri === 0) for (let k = 0; k < 4; k++) {
        const t = 300, v = -(r.w / 2 + 15 + k * 9), p = [T[0] + f[0] * t + ra[0] * v, T[1] + f[1] * t + ra[1] * v];
        MET.box(p[0], 0.45, p[1], 1.0, 0.7, 1.4, Math.atan2(-f[1], f[0]), lin('#d9d9d9'));
        const q = [p[0] - f[0] * 0.55, p[1] - f[1] * 0.55];
        halo.push(q[0], 0.55, q[1]); const cc = k < 2 ? LC.white : LC.red; haloC.push(cc[0], cc[1], cc[2]); nLights++;
      }
    }
  });
  // MALSR on runway 10: 7 light bars every 200 ft out to 1,400 ft + 1,000 ft crossbar + 5 sequenced flashers
  const rabbitPos = [];
  {
    const r = R1, T = r.thrA, f = r.d, ra = r.rt;
    for (let k = 1; k <= 7; k++) {
      const t = -k * 200 * FT, hh = 0.6 + k * 0.25;
      const c = [T[0] + f[0] * t, T[1] + f[1] * t];
      MET.box(c[0], hh / 2, c[1], 0.15, hh, 0.15, 0, lin('#d8d0b8'));
      MET.box(c[0], hh, c[1], 4.6, 0.1, 0.12, Math.atan2(-ra[1], ra[0]), lin('#d8d0b8'));
      for (let j = -2; j <= 2; j++) { light(c[0] + ra[0] * j, c[1] + ra[1] * j, LC.white, hh + 0.05); nLights++; }
      if (k === 5) for (const s of [-1, 1]) for (let j = 3; j <= 7; j++) { light(c[0] + ra[0] * j * s * 1.5, c[1] + ra[1] * j * s * 1.5, LC.white, hh + 0.05); nLights++; }
      if (k >= 3) rabbitPos.unshift(c[0] - ra[0] * 0, hh + 0.4, c[1]);
    }
  }
  // taxiway edge lights (blue), skipped on runways, aprons and inside other taxiways
  for (const t of taxis) {
    for (let i = 0; i < t.p.length - 1; i++) {
      const a = t.p[i], b = t.p[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L < 1) continue;
      const nx = -dz / L, nz = dx / L, n = Math.max(1, Math.round(L / 45));
      for (let k = 0; k <= n; k++) for (const s of [-1, 1]) {
        if (k === n && i < t.p.length - 2) continue;
        const x = a[0] + (dx * k) / n + nx * s * (t.w / 2 + 1.5), z = a[1] + (dz * k) / n + nz * s * (t.w / 2 + 1.5);
        if (RW.some((r) => r.inside(x, z, 4)) || aprons.some((ap) => inPoly(ap, x, z))) continue;
        const ns = nearSeg(x, z, 'taxi'); if (ns && ns.d < 0.8) continue;
        light(x, z, LC.blue, 0.34); nLights++;
      }
    }
  }
  // apron floodlight poles along the terminal ramp edge
  const poles = [[-1480, 1262], [-1385, 1262], [-1300, 1252], [-1560, 1235], [-1690, 1330], [-1760, 1468], [-1880, 1500]];
  for (const [x, z] of poles) {
    if (blds.some((b) => inPoly(b.r, x, z))) continue;
    MET.geom(new THREE.CylinderGeometry(0.14, 0.22, 16, 8), new THREE.Matrix4().makeTranslation(x, 8, z), lin('#8f9396'));
    MET.box(x, 16.1, z, 2.6, 0.35, 0.8, 0, lin('#6a6e72'));
    for (const s of [-1, 1]) { halo.push(x + s * 0.9, 15.8, z); haloC.push(1, 0.85, 0.6); }
    ctx.collide.addCircle(x, z, 0.3, 0, 16);
  }

  await lap('lights');
  // ================================================================ buildings
  const BR = new Acc({ color: true }), SID = new Acc({ color: true }), TRM = new Acc({ color: true }), GL = new Acc(), MAT = new Acc({ color: true });
  const signQ = [];   // { id, P:[4 corners xyz], nrm }
  const ROOF = lin('#55575a'), ROOF_H = lin('#9a9ea2');
  const SIDING = ['#e4e1d8', '#cfd2d3', '#d9cdb4', '#a9b4bd', '#eeeeea', '#c4c8c2'].map(lin);
  const BRICK = { purdue: lin('#ffffff'), tan: lin('#e9d2b0') };
  const wallQuad = (acc, a, b, y0, y1, off, u0, tile, col) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), nx = dz / L, nz = -dx / L;
    const ox = nx * off, oz = nz * off;
    acc.quad([a[0] + ox, y0, a[1] + oz, u0 / tile, y0 / tile], [b[0] + ox, y0, b[1] + oz, (u0 + L) / tile, y0 / tile], [b[0] + ox, y1, b[1] + oz, (u0 + L) / tile, y1 / tile], [a[0] + ox, y1, a[1] + oz, u0 / tile, y1 / tile], [nx, 0, nz], col);
  };
  const subEdge = (a, b, t0, t1) => [[a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]];
  const glassBand = (a, b, y0, y1, inset, vtile = 1.6) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L < 2 * inset + 1.5) return;
    const [p, q] = subEdge(a, b, inset / L, 1 - inset / L), Lg = L - 2 * inset, nx = dz / L, nz = -dx / L, o = 0.04;
    GL.quad([p[0] + nx * o, y0, p[1] + nz * o, 0, 0], [q[0] + nx * o, y0, q[1] + nz * o, Lg / 6, 0], [q[0] + nx * o, y1, q[1] + nz * o, Lg / 6, (y1 - y0) / vtile], [p[0] + nx * o, y1, p[1] + nz * o, 0, (y1 - y0) / vtile], [nx, 0, nz]);
  };
  const addSign = (id, a, b, yC, hgt, off = 0.1, maxFrac = 0.85) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), nx = dz / L, nz = -dx / L;
    let w = SA.aspect(id) * hgt, h = hgt;
    if (w > L * maxFrac) { const k = (L * maxFrac) / w; w *= k; h *= k; }
    const m = [(a[0] + b[0]) / 2 + nx * off, (a[1] + b[1]) / 2 + nz * off], ux = dx / L, uz = dz / L;
    // text reads left->right for a viewer facing the wall: viewer's right = -u for an outward normal (nx, nz)
    const l = [m[0] + ux * w / 2, m[1] + uz * w / 2], r = [m[0] - ux * w / 2, m[1] - uz * w / 2];
    signQ.push({ id, P: [[l[0], yC - h / 2, l[1]], [r[0], yC - h / 2, r[1]], [r[0], yC + h / 2, r[1]], [l[0], yC + h / 2, l[1]]], nrm: [nx, 0, nz] });
  };
  const isApronSide = (a, b, dist = 22) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), nx = dz / L, nz = -dx / L;
    const x = (a[0] + b[0]) / 2 + nx * dist, z = (a[1] + b[1]) / 2 + nz * dist;
    return aprons.some((ap) => inPoly(ap, x, z)) ? 2 : (nearSeg(x, z, 'taxi')?.d ?? 99) < 12 ? 1 : 0;
  };
  const BUILDING_SIGNS = {
    'Main Terminal Building (TERM)': 'PURDUE UNIVERSITY AIRPORT', 'Amelia Earhart Terminal': 'AMELIA EARHART TERMINAL',
    'Purdue Aviation, LLC': 'PURDUE AVIATION', 'Niswonger Aviation Technology Building': 'NISWONGER AVIATION TECHNOLOGY',
    'Holleman-Niswonger Simulator Center (SIML)': 'HOLLEMAN-NISWONGER SIMULATOR CENTER', 'Hangar 4': 'HANGAR 4', 'Hangar 5': 'HANGAR 5',
    'Hangar 6': 'HANGAR 6', 'Hangar 6W': 'HANGAR 6W', 'Saab West Lafayette': 'SAAB', 'Zucrow Combustion Research Lab': 'ZUCROW LABS',
  };
  // sign atlas entries (built before buildings use SA.aspect)
  const entries = [];
  const holdLabels = [...new Set(holdSigns.map((s) => s.label))], locRefs = [...new Set(holdSigns.map((s) => s.ref).filter(Boolean))];
  for (const l of holdLabels) entries.push({ id: 'hold:' + l, w: 256, text: l, bg: '#c4161c', fg: '#ffffff', border: '#ffffff', fs: 44 });
  for (const l of locRefs) entries.push({ id: 'loc:' + l, w: 128, text: l, bg: '#111111', fg: '#f6c21c', border: '#f6c21c', fs: 44 });
  entries.push({ id: 'loc:', w: 128, text: '', bg: '#111111', fg: '#111' });
  for (let k = 1; k <= 6; k++) entries.push({ id: 'dr:' + k, w: 128, text: String(k), bg: '#111111', fg: '#ffffff', fs: 54 });
  for (const [name, txt] of Object.entries(BUILDING_SIGNS)) {
    const brick = /TERM|Niswonger|Earhart|Simulator/.test(name);
    entries.push({ id: 'b:' + name, w: txt.length > 14 ? 1024 : 512, text: txt, fg: brick ? '#d9c08c' : '#1d1d1d', stroke: brick ? '#3b2f1c' : null, fs: 46, font: '"Trajan Pro", Georgia, "Times New Roman", serif' });
  }
  entries.push({ id: 'mon', w: 1024, text: 'PURDUE UNIVERSITY AIRPORT  ·  KLAF', bg: '#1b1b1b', fg: '#cfb991', fs: 40, font: 'Georgia, "Times New Roman", serif' });
  const SA = signAtlas(entries);

  let nB = 0;
  for (const b of blds) {
    let r = b.r.slice(); if (r.length < 3) continue;
    if (areaOf(r) < 0) r.reverse();                 // +area => outward normal = (dz, -dx)
    const k = b.k, h = b.h || 6, n = r.length;
    const isTower = k === 'tower';
    const hh = isTower ? 4.6 : h;
    const brick = ['terminal', 'academic', 'tower', 'lab'].includes(k);
    const glassy = k === 'terminal2';
    const acc = brick ? BR : glassy ? TRM : SID;
    const tile = brick ? 1.8 : 3;
    const wcol = brick ? (k === 'lab' ? BRICK.tan : BRICK.purdue) : glassy ? lin('#d8d6d0') : SIDING[Math.floor(R() * SIDING.length)];
    // door edge for hangars / FBO: longest edge facing the apron or a taxiway
    let door = -1, bestScore = -1;
    if (k === 'hangar' || k === 'fbo' || k === 'shed' || k === 'industrial') {
      for (let i = 0; i < n; i++) {
        const a = r[i], c = r[(i + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 10) continue;
        const sc = isApronSide(a, c) * 1000 + L;
        if (sc > bestScore) { bestScore = sc; door = i; }
      }
      if (bestScore < 1000 && k !== 'hangar') door = -1;
    }
    const sign = BUILDING_SIGNS[b.n];
    let u0 = 0;
    const lv = b.lv || Math.max(1, Math.round(hh / 4.2));
    // longest edges for entrances / signs
    const order = [...Array(n).keys()].sort((i, j) => Math.hypot(r[(j + 1) % n][0] - r[j][0], r[(j + 1) % n][1] - r[j][1]) - Math.hypot(r[(i + 1) % n][0] - r[i][0], r[(i + 1) % n][1] - r[i][1]));
    for (let i = 0; i < n; i++) {
      const a = r[i], c = r[(i + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      wallQuad(acc, a, c, 0, hh, 0, u0, tile, wcol);
      if (brick || glassy || k === 'fbo' || k === 'industrial') {
        // parapet coping
        wallQuad(TRM, a, c, hh - 0.35, hh + 0.45, 0.05, u0, 3, lin('#e2ddd2'));
      }
      if (i === door) {
        const dh = Math.min(hh - (sign ? 2.8 : 1.4), 10);
        const [p, q] = subEdge(a, c, 0.06, 0.94);
        wallQuad(SID, p, q, 0, dh, 0.07, 0, 4, lin('#8d99a3'));
        wallQuad(TRM, p, q, dh, dh + 0.35, 0.12, 0, 3, lin('#7d7f82'));
        if (sign) addSign('b:' + b.n, a, c, dh + 1.35, 1.6, 0.13);
      } else if (brick || glassy || k === 'fbo' || k === 'industrial') {
        if (glassy) glassBand(a, c, 0.35, hh - 1.0, 1.0);
        else for (let f = 0; f < lv; f++) { const fh = hh / lv; glassBand(a, c, f * fh + (f === 0 ? 0.9 : 1.0), f * fh + Math.min(fh - 0.8, 2.6), 1.6); }
      }
      u0 += L;
    }
    // entrances + signs on the two longest edges of public buildings
    if (['terminal', 'terminal2', 'academic'].includes(k)) {
      for (const ei of order.slice(0, 2)) {
        const a = r[ei], c = r[(ei + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 12) continue;
        const [p, q] = subEdge(a, c, 0.5 - 2.2 / L, 0.5 + 2.2 / L);
        const dx = c[0] - a[0], dz = c[1] - a[1], nx = dz / L, nz = -dx / L;
        GL.quad([p[0] + nx * 0.06, 0, p[1] + nz * 0.06, 0, 0], [q[0] + nx * 0.06, 0, q[1] + nz * 0.06, 0.7, 0], [q[0] + nx * 0.06, 2.9, q[1] + nz * 0.06, 0.7, 1.8], [p[0] + nx * 0.06, 2.9, p[1] + nz * 0.06, 0, 1.8], [nx, 0, nz]);
        const mx = (a[0] + c[0]) / 2 + nx * 1.6, mz = (a[1] + c[1]) / 2 + nz * 1.6;
        TRM.box(mx, 3.25, mz, 7, 0.3, 3.4, Math.atan2(-dz, dx), lin('#e7e3da'), 3);
        for (const s of [-1, 1]) MET.box(mx + (dx / L) * 3.2 * s + nx * 1.4, 1.55, mz + (dz / L) * 3.2 * s + nz * 1.4, 0.16, 3.1, 0.16, 0, lin('#2b2b2d'));
        if (sign) addSign('b:' + b.n, a, c, hh - 1.4, Math.min(1.5, hh * 0.16), 0.12, 0.8);
      }
    } else if (sign && door < 0) { const ei = order[0]; addSign('b:' + b.n, r[ei], r[(ei + 1) % n], hh - 1.6, 1.5, 0.12); }
    // roof
    fillPoly(MAT, r, hh, k === 'hangar' || k === 'shed' ? ROOF_H : ROOF, 0, 1);
    // rooftop units
    if (brick || glassy) {
      const [cx, cz] = centroidOf(r);
      for (let q = 0; q < 3; q++) { const x = cx + (R() - 0.5) * 12, z = cz + (R() - 0.5) * 10; if (inPoly(r, x, z)) MET.box(x, hh + 0.7, z, 2.4, 1.4, 1.8, 0, lin('#a2a6a8'), 2); }
    }
    ctx.collide.addPolygon(b.p, 0, hh + 0.45);
    // FAA tower (1973, 68 ft): brick shaft on the base building, glass cab with a slanted-glazed octagon
    if (isTower) {
      const [cx, cz] = centroidOf(r);
      BR.geom(new THREE.BoxGeometry(5.2, 12, 5.2), new THREE.Matrix4().makeTranslation(cx, hh + 6, cz), BRICK.purdue, 1.8);
      TRM.geom(new THREE.CylinderGeometry(4.6, 4.6, 0.7, 8), new THREE.Matrix4().makeTranslation(cx, hh + 12.35, cz), lin('#e2ddd2'), 3);
      GL.geom(new THREE.CylinderGeometry(4.5, 3.9, 3.4, 8, 1, true), new THREE.Matrix4().makeTranslation(cx, hh + 14.4, cz), null, 1.4);
      MET.geom(new THREE.CylinderGeometry(3.95, 3.95, 0.25, 8), new THREE.Matrix4().makeTranslation(cx, hh + 12.82, cz), lin('#2c2d30'));
      MET.geom(new THREE.CylinderGeometry(4.9, 4.7, 0.6, 8), new THREE.Matrix4().makeTranslation(cx, hh + 16.4, cz), lin('#3a3c40'));
      for (let q = 0; q < 8; q++) { const a = (q / 8) * Math.PI * 2 + Math.PI / 8; MET.box(cx + Math.cos(a) * 4.2, hh + 14.4, cz + Math.sin(a) * 4.2, 0.16, 3.5, 0.16, -a, lin('#2c2d30')); }
      MET.box(cx + 1.5, hh + 18.6, cz, 0.12, 4, 0.12, 0, lin('#d0d0d0')); MET.box(cx - 1.5, hh + 18, cz + 1, 0.1, 3, 0.1, 0, lin('#d0d0d0'));
      halo.push(cx + 1.5, hh + 20.7, cz); haloC.push(1, 0.15, 0.1);
      ctx.collide.addBox(cx, cz, 5.4, 5.4, 0, 0, hh + 12.2);
      ctx.collide.addCircle(cx, cz, 4.7, hh + 12, hh + 16.8);
      ctx.labels.add({ name: 'KLAF Air Traffic Control Tower', x: cx, z: cz, r: 30 });
    }
    if (b.n) {
      const [cx, cz] = centroidOf(r);
      const nm = b.n.replace(/ \((TERM|SIML)\)/, '').replace(', LLC', ' (FBO)');
      ctx.labels.add({ name: nm, x: cx, z: cz, r: Math.max(28, Math.sqrt(Math.abs(areaOf(r))) * 0.9) });
    }
    nB++;
  }
  // beacon on the Hangar 4 roof (rotating green / white)
  const h4 = blds.find((b) => b.n === 'Hangar 4');
  let beaconAt = null;
  if (h4) { const [cx, cz] = centroidOf(h4.r); beaconAt = [cx, h4.h + 0.45, cz]; }
  else beaconAt = [TERM.x - 150, 12, TERM.z + 60];
  MET.box(beaconAt[0], beaconAt[1] + 2.5, beaconAt[2], 0.25, 5, 0.25, 0, lin('#b8bcc0'));
  MET.box(beaconAt[0], beaconAt[1] + 5.1, beaconAt[2], 1.1, 0.25, 1.1, 0, lin('#3c3f43'));

  // entrance monument sign on Aviation Dr
  {
    const x = -1408, z = 1150;
    BR.box(x, 0.9, z, 7.2, 1.8, 0.8, 0, BRICK.purdue, 1.8);
    TRM.box(x, 1.86, z, 7.5, 0.14, 1.0, 0, lin('#e2ddd2'), 3);
    for (const s of [-1, 1]) {
      const zz = z + s * 0.41;
      const l = [x - s * 3.3, zz], rr = [x + s * 3.3, zz];
      signQ.push({ id: 'mon', P: [[l[0], 0.75, l[1]], [rr[0], 0.75, rr[1]], [rr[0], 1.6, rr[1]], [l[0], 1.6, l[1]]], nrm: [0, 0, s] });
    }
    ctx.collide.addBox(x, z, 7.2, 0.8, 0, 0, 1.95);
  }
  // airfield signs: holds (front) with location signs (back), distance-remaining along 10/28
  const signBox = (x, z, yaw, w, h, front, back, frontSub = null, backSub = null) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    MET.box(x, 0.45 + h / 2, z, w + 0.12, h + 0.12, 0.28, yaw, lin('#1a1a1a'));
    for (const lx of [-w * 0.35, w * 0.35]) MET.box(x + lx * c, 0.24, z - lx * s, 0.08, 0.48, 0.08, yaw, lin('#d8b41a'));
    // face +z (local) = front; three.js rot: local (lx, lz) -> (x + lx c + lz s, z - lx s + lz c)
    const face = (id, sub, sgn) => {
      const pz = 0.145 * sgn, pt = (lx, ly) => [x + lx * c + pz * s, ly, z - lx * s + pz * c];
      const L = -w / 2 * sgn, Rr = w / 2 * sgn;
      signQ.push({ id, sub, P: [pt(L, 0.45), pt(Rr, 0.45), pt(Rr, 0.45 + h), pt(L, 0.45 + h)], nrm: [s * sgn, 0, c * sgn] });
    };
    face(front, frontSub, 1); if (back) face(back, backSub, -1);
  };
  for (const s of holdSigns) signBox(s.x, s.z, s.yaw, 2.6, 0.72, 'hold:' + s.label, 'loc:' + (locRefs.includes(s.ref) ? s.ref : ''));
  {
    const r = R1, len = r.len / FT;
    for (let ft = 300; ft < len - 200; ft += 1000) {
      const remW = Math.round((len - ft) / 1000), remE = Math.round(ft / 1000);
      const p = r.P(-r.half + ft * FT, -(r.w / 2 + 16));
      const yaw = Math.atan2(-r.d[0], -r.d[1]);            // local +z faces aircraft rolling from the 10 end
      const f = remW >= 1 && remW <= 6 ? 'dr:' + remW : 'loc:', b = remE >= 1 && remE <= 6 ? 'dr:' + remE : 'loc:';
      signBox(p[0], p[1], yaw, 1.15, 1.15, f, b);
    }
  }

  await lap('buildings');
  // ================================================================ fence (chain-link) — OSM fences + aerodrome perimeter with gates
  const FEN = new Acc(), postT = tmpl(new THREE.BoxGeometry(0.07, 2.25, 0.07));
  const fenceLine = (pts, gate) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
      const n = Math.max(1, Math.round(L / 3));
      for (let k = 0; k < n; k++) {
        const p = [a[0] + (b[0] - a[0]) * (k / n), a[1] + (b[1] - a[1]) * (k / n)], q = [a[0] + (b[0] - a[0]) * ((k + 1) / n), a[1] + (b[1] - a[1]) * ((k + 1) / n)];
        const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
        if (gate && gate(mx, mz)) continue;
        const l = L / n, dx = q[0] - p[0], dz = q[1] - p[1], nx = dz / l, nz = -dx / l;
        FEN.quad([p[0], 0, p[1], 0, 0], [q[0], 0, q[1], l, 0], [q[0], 2.1, q[1], l, 2.1], [p[0], 2.1, p[1], 0, 2.1], [nx, 0, nz]);
        MET.stamp(postT, p[0], 1.12, p[1], lin('#9ca1a5'));
        MET.box(mx, 2.12, mz, l, 0.05, 0.05, Math.atan2(-dz, dx), lin('#9ca1a5'));
        ctx.collide.addBox(mx, mz, l + 0.05, 0.25, Math.atan2(-dz, dx), 0, 2.2);
      }
    }
  };
  const gateTest = (x, z) => (nearSeg(x, z, null)?.d ?? 99) < 3 || RW.some((r) => r.inside(x, z, 5)) || blds.some((b) => inPoly(b.r, x, z)) || aprons.some((a) => inPoly(a, x, z));
  for (const f of fences) fenceLine(f, gateTest);
  if (aero) {
    const near = (x, z) => gateTest(x, z) || blds.some((b) => { const [cx, cz] = centroidOf(b.r); return Math.hypot(cx - x, cz - z) < 45; }) || lots.some((l) => inPoly(l, x, z));
    fenceLine(aero.concat([aero[0]]), near);
  }

  await lap('fence');
  // ================================================================ windsocks
  const SOCKM = new THREE.MeshStandardMaterial({ map: sockTex(), side: THREE.DoubleSide, roughness: 0.85, emissive: 0xffffff, emissiveMap: sockTex(), emissiveIntensity: 0 });
  night.list.push([SOCKM, 0, 0.45]);
  const sockGeo = new THREE.CylinderGeometry(0.18, 0.46, 3.7, 14, 4, true).rotateZ(-Math.PI / 2).translate(1.85, 0, 0);
  const freeNear = (u) => { for (const v of [-98, -70, 75, 110, -130]) { const p = R1.P(u, v); if (!onPavement(p[0], p[1], 12)) return p; } return null; };
  const sockSites = [sockSite, freeNear(-R1.half + 260), freeNear(R1.half - 260)].filter(Boolean);
  sockSites.forEach((p, i) => {
    const H = 6.4;
    MET.box(p[0], H / 2, p[1], 0.14, H, 0.14, 0, lin('#d9d9d9'));
    MET.geom(new THREE.TorusGeometry(0.46, 0.035, 5, 14).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(p[0] + 0.1, H, p[1]), lin('#cfcfcf'));
    ctx.collide.addCircle(p[0], p[1], 0.25, 0, H);
    const yaw = new THREE.Group(); yaw.position.set(p[0], H, p[1]);
    const droop = new THREE.Group(); yaw.add(droop);
    const m = new THREE.Mesh(sockGeo, SOCKM); m.castShadow = true; droop.add(m);
    group.add(yaw); st.socks.push({ yaw, droop, ph: i * 1.7 });
    halo.push(p[0], H + 0.5, p[1]); haloC.push(1, 0.9, 0.75);
    if (i === 0) ctx.labels.add({ name: 'Windsock & segmented circle', x: p[0], z: p[1], r: 22 });
  });

  await lap('socks');
  // ================================================================ parked planes, cars, people
  const parkTails = ['N521PU', 'N522PU', 'N523PU', 'N524PU', 'N526PU', 'N527PU', 'N528PU'];
  const visTails = ['N4417K', 'N732MW', 'N66PD'];
  const aiTails = ['N525PU', 'N529PU', 'N9148T'];
  const DA = decalAtlas([...parkTails, ...visTails, ...aiTails]);
  const GLOSS = new Acc({ color: true }), DEC = new Acc(), PEOPLE = new Acc({ color: true });
  const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E4 = new THREE.Euler(), S1 = new THREE.Vector3(1, 1, 1);
  const parked = [];
  // Purdue line in front of the terminal (tie-down row, noses north toward the building)
  for (let i = 0; i < parkTails.length; i++) parked.push({ x: -1480 + i * 14.5, z: 1284, yaw: 0, scheme: 'purdue', tail: parkTails[i] });
  // transients on the Purdue Aviation ramp
  const fboYaw = -0.137;
  [['white', -1800, 1488], ['blue', -1832, 1493], ['red', -1864, 1498]].forEach(([sch, x, z], i) => parked.push({ x, z, yaw: fboYaw, scheme: sch, tail: visTails[i] }));
  for (const p of parked) {
    const T = planeTemplate(p.scheme);
    M4.compose(_v.set(p.x, Y.apron, p.z), Q4.setFromEuler(E4.set(0, p.yaw, 0)), S1);
    emitParts(GLOSS, T.body, M4, { skipPilot: true });
    emitParts(GLOSS, T.prop, M4.clone().multiply(new THREE.Matrix4().makeTranslation(T.pivot.x, T.pivot.y, T.pivot.z).multiply(new THREE.Matrix4().makeRotationZ(R() * 2))));
    emitParts(DEC, T.decal, M4, { remap: (kind) => (kind === 'P' ? DA.P : DA.tail(p.tail)) });
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    ctx.collide.addBox(p.x - s * 0.1, p.z - c * 0.1, 1.4, 8.2, p.yaw, 0, 2.6);                  // fuselage
    ctx.collide.addBox(p.x - s * 0.55, p.z - c * 0.55, 12.2, 1.6, p.yaw, 0.55, 1.5);            // wing
    // wheel chocks
    for (const sx of [-1.55, 1.55]) MAT.box(p.x + sx * c + 0.32 * s, Y.apron + 0.07, p.z - sx * s + 0.32 * c, 0.3, 0.14, 0.18, p.yaw, lin('#e8d020'));
  }
  await lap('parked');
  // cars in the lots (+ a fuel truck and a tug on the FBO ramp)
  const CAR = ['#e6e6e6', '#1b1b1b', '#7a7d80', '#9b1b1f', '#20385f', '#bdbdb8', '#3d4a3a', '#c9a24a'].map(lin);
  const wheelT = tmpl(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10).rotateZ(Math.PI / 2));
  const car = (x, z, ry, col, L = 4.6, W = 1.85, H = 1.45) => {
    const c = Math.cos(ry), s = Math.sin(ry);
    GLOSS.box(x, 0.62, z, W, 0.62, L, ry, col);
    GLOSS.box(x - s * 0.25, 1.14, z - c * 0.25, W * 0.92, H - 0.95, L * 0.5, ry, lin('#1f2a33'));
    GLOSS.box(x - s * 0.25, H - 0.02, z - c * 0.25, W * 0.9, 0.06, L * 0.48, ry, col);
    for (const [lx, lz] of [[-W / 2 + 0.1, L * 0.32], [W / 2 - 0.1, L * 0.32], [-W / 2 + 0.1, -L * 0.32], [W / 2 - 0.1, -L * 0.32]]) GLOSS.stamp(wheelT, x + lx * c + lz * s, 0.34, z - lx * s + lz * c, lin('#151515'), ry);
    ctx.collide.addBox(x, z, W, L, ry, 0, H);
  };
  for (const cc of lotCars.slice(0, 60)) car(cc.x, cc.z, cc.ry, CAR[Math.floor(R() * CAR.length)]);
  // fuel truck (Purdue Aviation Jet-A / 100LL)
  {
    const x = -1890, z = 1470, ry = fboYaw + Math.PI / 2, c = Math.cos(ry), s = Math.sin(ry);
    GLOSS.box(x + s * 3, 1.3, z + c * 3, 2.4, 2.0, 2.4, ry, lin('#e9e9e9'));
    GLOSS.geom(new THREE.CylinderGeometry(1.15, 1.15, 5.2, 14).rotateX(Math.PI / 2), new THREE.Matrix4().compose(_v.set(x - s * 0.9, 1.6, z - c * 0.9), Q4.setFromEuler(E4.set(0, ry, 0)), S1), lin('#d9dadc'));
    GLOSS.box(x - s * 0.9, 0.55, z - c * 0.9, 2.3, 0.3, 6, ry, lin('#c4161c'));
    for (const lz of [-2.6, 0.2, 3.2]) for (const lx of [-1.05, 1.05]) GLOSS.stamp(wheelT, x + lx * c + lz * s, 0.42, z - lx * s + lz * c, lin('#151515'), ry);
    ctx.collide.addBox(x, z, 2.5, 8.6, ry, 0, 2.8);
  }
  // people: a few figures by the terminal, the Earhart terminal, Niswonger and the FBO ramp
  const PPL = [
    [-1426, 1251, Math.PI, 'stand'], [-1440, 1253, 0.6, 'walk'], [-1452, 1278, -0.4, 'point'], [-1394, 1272, 2.4, 'walk'],
    [-1426, 1190, 0, 'walk'], [-1437, 1188.5, 0.2, 'stand'], [-1495, 1236.5, Math.PI, 'walk'], [-1293, 1165, 0.3, 'walk'],
    [-1792, 1472, 2.9, 'wands'], [-1812, 1470, -2.8, 'stand'], [-1778, 1460, 1.2, 'walk'],
  ];
  const POSES = {
    stand: {},
    walk: { lHip: [-0.35, 0, 0], rHip: [0.3, 0, 0], lKnee: [0.25, 0, 0], rKnee: [0.05, 0, 0], lShoulder: [0.3, 0, 0], rShoulder: [-0.3, 0, 0], lElbow: [-0.3, 0, 0], rElbow: [-0.2, 0, 0] },
    point: { rShoulder: [-1.35, 0, 0], rElbow: [-0.1, 0, 0], lShoulder: [0.1, 0, 0.1] },
    wands: { rShoulder: [-2.6, 0, 0.2], lShoulder: [-2.6, 0, -0.2], rElbow: [-0.2, 0, 0], lElbow: [-0.2, 0, 0] },
  };
  const figCache = {}, SHOE = lin('#141414');
  const SHIRT = ['#2c4a7a', '#e8e4da', '#7a1f25', '#1d1d1f', '#cfb991', '#4f6b4a', '#8a8f96', '#ff7a1a'].map(lin), PANTS = ['#22252b', '#3a4150', '#6b5c48', '#1b1b1d', '#4a5a6e'].map(lin);
  const SKIN = ['#e0b896', '#c99a7a', '#8d5e3e', '#f0cfb4', '#5e3d2a'].map(lin), HAIR = ['#2a1d14', '#5a3a22', '#141414', '#a07a4a', '#7a7a7a'].map(lin);
  for (const [x, z, ry, pose] of PPL) {
    if (!figCache[pose]) figCache[pose] = buildFigure(POSES[pose], { scale: 1 }).geoms.map((g) => (g.index ? g.toNonIndexed() : g));
    const shirt = pose === 'wands' ? lin('#ff8a1a') : SHIRT[Math.floor(R() * SHIRT.length)], pants = PANTS[Math.floor(R() * PANTS.length)];
    const skin = SKIN[Math.floor(R() * SKIN.length)], hair = HAIR[Math.floor(R() * HAIR.length)], sc = 0.93 + R() * 0.12;
    const c = Math.cos(ry), s = Math.sin(ry);
    for (const g of figCache[pose]) {
      const P = g.attributes.position.array, N = g.attributes.normal.array;
      for (let i = 0; i < P.length; i += 3) {
        const lx = P[i], ly = P[i + 1], lz = P[i + 2];
        const col = ly < 0.09 ? SHOE : ly > 1.71 ? hair : ly > 1.47 ? skin : (ly < 1.02 && Math.abs(lx) > 0.19) || ly > 1.9 ? skin : ly < 0.98 ? pants : shirt;
        PEOPLE.vert(x + (lx * c + lz * s) * sc, Y.apron + ly * sc, z + (-lx * s + lz * c) * sc, N[i] * c + N[i + 2] * s, N[i + 1], -N[i] * s + N[i + 2] * c, 0, 0, col, 0);
      }
    }
    if (pose === 'wands') for (const sx of [-1, 1]) { halo.push(x + sx * 0.25 * c, 2.25, z - sx * 0.25 * s); haloC.push(1, 0.45, 0.1); }
  }

  await lap('planes');
  // ================================================================ AI traffic (3 trainers, touch-and-goes on 28)
  const path = buildPath(R1);
  const aiSchemes = ['purdue', 'purdue', 'blue'];
  const aiLightsPos = new Float32Array(aiTails.length * 4 * 3), aiLightsCol = new Float32Array(aiTails.length * 4 * 3);
  aiTails.forEach((tail, i) => {
    const T = planeTemplate(aiSchemes[i]);
    const ab = new Acc({ color: true }), ad = new Acc(), ap = new Acc({ color: true });
    emitParts(ab, T.body, new THREE.Matrix4());
    emitParts(ad, T.decal, new THREE.Matrix4(), { remap: (kind) => (kind === 'P' ? DA.P : DA.tail(tail)) });
    emitParts(ap, T.prop, new THREE.Matrix4());
    const obj = new THREE.Group(); obj.name = 'airport-ai-' + tail;
    const body = new THREE.Mesh(ab.build(), null), dec = new THREE.Mesh(ad.build(), null), prop = new THREE.Mesh(ap.build(), null);
    body.castShadow = true; prop.position.copy(T.pivot);
    obj.add(body, dec, prop); group.add(obj);
    st.ai.push({ obj, body, dec, prop, path, s: (path.total * i) / aiTails.length, i: 0, li: i * 4 });
    const cols = [LC.red, LC.green, [1, 1, 1], [1, 0.97, 0.9]];
    for (let k = 0; k < 4; k++) aiLightsCol.set(cols[k], (i * 4 + k) * 3);
  });

  await lap('ai');
  // ================================================================ materials + meshes
  const wx = (m, o) => addWeather(m, ctx, o);
  const asph = asphaltTex();
  const mats = {
    pav: biasPatch(wx(new THREE.MeshStandardMaterial({ map: asph, vertexColors: true, roughness: 0.92 }), { wet: 0.5 }), 'attr'),
    paint: biasPatch(wx(new THREE.MeshStandardMaterial({ map: PA.tex, transparent: true, depthWrite: false, roughness: 0.75 }), { wet: 0.25 }), PAINT_BIAS),
    brick: wx(new THREE.MeshStandardMaterial({ map: brickTextures('purdue').map, bumpMap: brickTextures('purdue').bump, bumpScale: 0.8, vertexColors: true, roughness: 0.88 }), { wet: 0.4 }),
    siding: wx(new THREE.MeshStandardMaterial({ map: sidingTex(), vertexColors: true, roughness: 0.55, metalness: 0.35 }), { wet: 0.15, snow: 0.6 }),
    trim: wx(new THREE.MeshStandardMaterial({ map: concreteTex(), vertexColors: true, roughness: 0.8 }), { wet: 0.4 }),
    glass: new THREE.MeshStandardMaterial({ map: windowTex(false), emissiveMap: windowTex(true), emissive: 0xffe0b0, emissiveIntensity: 0, roughness: 0.12, metalness: 0.7, color: 0xc8d4de }),
    matte: wx(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { wet: 0.3 }),
    metal: wx(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.45 }), { wet: 0.1, snow: 0.6 }),
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.12 }),
    people: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    decal: new THREE.MeshStandardMaterial({ map: DA.tex, transparent: true, alphaTest: 0.3, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    fence: new THREE.MeshStandardMaterial({ map: chainTex(), alphaTest: 0.4, side: THREE.DoubleSide, color: 0xc0c5ca, metalness: 0.5, roughness: 0.5 }),
    signs: new THREE.MeshStandardMaterial({ map: SA.tex, emissiveMap: SA.tex, emissive: 0xffffff, emissiveIntensity: 0, alphaTest: 0.5, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    lens: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  };
  mats.fence.map.repeat.set(1, 1);
  night.list.push([mats.glass, 0, 1.0], [mats.signs, 0, 0.55]);
  // sign quads
  const SG = new Acc();
  for (const q of signQ) {
    const uv = SA.uv(q.id, q.sub);
    const P = q.P;
    SG.quad([...P[0], uv[0], uv[1]], [...P[1], uv[2], uv[1]], [...P[2], uv[2], uv[3]], [...P[3], uv[0], uv[3]], q.nrm);
  }
  let meshes = 0, tris = 0;
  const add = (acc, m, name, { cast = false, receive = true, far = false, order = 0 } = {}) => {
    if (!acc.p.length) return null;
    const mesh = new THREE.Mesh(acc.build(), m);
    mesh.name = 'airport-' + name; mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.matrixAutoUpdate = false; mesh.renderOrder = order;
    group.add(mesh); meshes++; tris += acc.tris;
    if (far) st.far.push(mesh);
    return mesh;
  };
  add(PAV, mats.pav, 'pavement');
  add(PNT, mats.paint, 'paint', { order: 1 });
  add(BR, mats.brick, 'brick', { cast: true });
  add(SID, mats.siding, 'siding', { cast: true });
  add(TRM, mats.trim, 'trim', { cast: true });
  add(GL, mats.glass, 'glass');
  add(MAT, mats.matte, 'roofs', { cast: true });
  add(MET, mats.metal, 'metal', { cast: true });
  add(GLOSS, mats.gloss, 'parked', { cast: true });
  add(DEC, mats.decal, 'decals', { far: true });
  add(PEOPLE, mats.people, 'people', { cast: true, far: true });
  add(FEN, mats.fence, 'fence', { far: true });
  add(SG, mats.signs, 'signs', { far: true });
  st.lens = add(LENS, mats.lens, 'lenses', { receive: false });
  // AI plane meshes share the materials
  for (const p of st.ai) { p.body.material = mats.gloss; p.dec.material = mats.decal; p.prop.material = mats.gloss; meshes += 3; tris += (p.body.geometry.attributes.position.count + p.dec.geometry.attributes.position.count + p.prop.geometry.attributes.position.count) / 3; }
  // night glow sprites for every light (one draw)
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(halo, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(haloC, 3));
    const m = glowPatch(new THREE.PointsMaterial({ size: 7, color: new THREE.Color(2.4, 2.4, 2.4), map: haloTex(), vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, sizeAttenuation: true }));
    st.halos = new THREE.Points(g, m); st.halos.name = 'airport-halos'; st.halos.renderOrder = 5; st.halos.visible = false; st.halos.frustumCulled = false;
    group.add(st.halos); meshes++;
  }
  // MALSR rabbit (one flashing point at a time)
  if (rabbitPos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rabbitPos.slice(0, 15), 3));
    const m = glowPatch(new THREE.PointsMaterial({ size: 16, map: haloTex(), color: new THREE.Color(3, 3, 3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 3, 90);
    st.rabbit = new THREE.Points(g, m); st.rabbit.visible = false; st.rabbit.frustumCulled = false; st.rabbit.renderOrder = 5; group.add(st.rabbit); meshes++;
  }
  // AI nav / strobe / landing lights (always on; brighter at night)
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(aiLightsPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(aiLightsCol, 3));
    const m = glowPatch(new THREE.PointsMaterial({ size: 1.8, color: new THREE.Color(2, 2, 2), map: haloTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 1);
    st.aiLights = new THREE.Points(g, m); st.aiLights.frustumCulled = false; st.aiLights.renderOrder = 5; group.add(st.aiLights); meshes++;
  }
  // rotating beacon: lamp + two opposed beams (green / white)
  {
    const rot = new THREE.Group(); rot.position.set(beaconAt[0], beaconAt[1] + 5.6, beaconAt[2]);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.7, 12), mats.lens);
    lamp.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(lamp.geometry.attributes.position.count * 3).fill(0.9), 3));
    rot.add(lamp);
    const bg = new THREE.BufferGeometry(), bp = [], bc = [];
    for (const [dir, col] of [[1, [0.2, 1, 0.35]], [-1, [1, 1, 0.92]]]) {
      const Lb = 70, rr = 4.5, seg = 10;
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
        bp.push(0, 0, 0, dir * Lb, Math.cos(a0) * rr + 3, Math.sin(a0) * rr, dir * Lb, Math.cos(a1) * rr + 3, Math.sin(a1) * rr);
        bc.push(...col.map((c) => c * 0.55), ...[0, 0, 0], ...[0, 0, 0]);
      }
    }
    bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
    const beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    beam.visible = false; beam.renderOrder = 6; rot.add(beam);
    group.add(rot); st.beacon = { rot, beam }; meshes += 2;
    ctx.labels.add({ name: 'Airport rotating beacon (Hangar 4)', x: beaconAt[0], z: beaconAt[2], r: 20 });
  }
  meshes += st.socks.length;
  await lap('meshes');
  group.updateMatrixWorld(true);
  for (const m of group.children) if (m.isMesh && !m.matrixAutoUpdate) m.updateMatrix();
  return { ms: Math.round(busy), stages: tm, meshes, draws: meshes, tris: Math.round(tris + halo.length / 3), buildings: nB, parked: parked.length, ai: st.ai.length, lights: nLights, people: PPL.length };
}
