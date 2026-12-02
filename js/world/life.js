// Ambient life & street detail: walking students, parked cars, bikes on racks, entrance doors/canopies, planters.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, hash1, hash2, Grid, ccw, cleanRing, pointInPoly, bbox, segDist2 } from './util.js';
import { patch } from './shaders.js';
import { InstanceSet } from './vegetation.js';
import { layerY } from './ground.js';

const tmpC = new THREE.Color();
const lin = (h) => { tmpC.set(h); return [tmpC.r, tmpC.g, tmpC.b]; };

// ---------------------------------------------------------------- geometry helpers
// every part: position, normal, color, aBody (1 = takes instance colour, 0.5 = matte trim/rubber, 0 = glass)
// and aPart/aCat for pedestrians (ignored elsewhere)
function part(g, col, body = 0.5, extra = null) {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3), b = new Float32Array(n).fill(body);
  for (let i = 0; i < n; i++) { c[3 * i] = col[0]; c[3 * i + 1] = col[1]; c[3 * i + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aBody', new THREE.BufferAttribute(b, 1));
  if (extra) for (const k in extra) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n).fill(extra[k]), 1));
  return g;
}
const boxG = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };

// Hexahedron with a narrower top (car cabins). Bottom x0..x1 width wb at y0, top tx0..tx1 width wt at y1.
function cabin(x0, x1, tx0, tx1, wb, wt, y0, y1) {
  const v = [
    [x0, y0, -wb / 2], [x1, y0, -wb / 2], [x1, y0, wb / 2], [x0, y0, wb / 2],
    [tx0, y1, -wt / 2], [tx1, y1, -wt / 2], [tx1, y1, wt / 2], [tx0, y1, wt / 2],
  ];
  const faces = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]];
  const pos = [];
  const c = new THREE.Vector3(((x0 + x1 + tx0 + tx1) / 4), (y0 + y1) / 2, 0);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  for (const f of faces) {
    const P = f.map((i) => v[i]);
    a.fromArray(P[0]); b.fromArray(P[1]); d.fromArray(P[2]);
    n.subVectors(b, a).cross(m.subVectors(d, a));
    m.fromArray(P[0]).sub(c);
    const order = n.dot(m) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const k of order) pos.push(...P[k]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

function wheel(r, w, x, z) {
  const g = new THREE.CylinderGeometry(r, r, w, 10);
  g.rotateX(Math.PI / 2);
  g.translate(x, r, z);
  return g;
}

const DARK = lin('#16181a'), GLASS = lin('#1b2630'), TYRE = lin('#141414'), RIM = lin('#8d9196');
const TAIL = lin('#7a1010'), HEAD = lin('#e8e4d8'), WHITE = [1, 1, 1];

function carGeo(type) {
  const P = [];
  let L, W, h0, h1, r, cab;
  if (type === 0) { L = 4.6; W = 1.8; h0 = 0.3; h1 = 0.9; r = 0.32; cab = [-1.45, 0.95, -1.0, 0.35, 1.38]; }      // sedan
  else if (type === 1) { L = 4.75; W = 1.92; h0 = 0.38; h1 = 1.12; r = 0.38; cab = [-2.15, 1.05, -2.0, 0.6, 1.78]; } // SUV
  else { L = 4.05; W = 1.76; h0 = 0.3; h1 = 0.92; r = 0.31; cab = [-1.85, 0.75, -1.75, 0.1, 1.5]; }                // hatch
  // lower body with slightly chamfered nose
  P.push(part(boxG(L, h1 - h0, W, 0, (h0 + h1) / 2, 0), WHITE, 1));
  P.push(part(cabin(cab[0], cab[1], cab[2], cab[3], W * 0.94, W * 0.8, h1, cab[4]), GLASS, 0));
  P.push(part(boxG(cab[3] - cab[2] - 0.1, 0.05, W * 0.78, (cab[2] + cab[3]) / 2, cab[4] + 0.02, 0), WHITE, 1)); // roof
  // pillars (B-pillar)
  P.push(part(boxG(0.12, cab[4] - h1, W * 0.88, (cab[0] + cab[1]) / 2 - 0.1, (h1 + cab[4]) / 2, 0), WHITE, 1));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P.push(part(wheel(r, 0.24, sx * (L / 2 - 0.85), sz * (W / 2 - 0.1)), TYRE, 0.5));
    P.push(part(wheel(r * 0.55, 0.26, sx * (L / 2 - 0.85), sz * (W / 2 - 0.1)), RIM, 0.5));
  }
  P.push(part(boxG(0.06, 0.12, W * 0.8, L / 2, h1 - 0.15, 0), HEAD, 0.5));
  P.push(part(boxG(0.06, 0.12, W * 0.85, -L / 2, h1 - 0.14, 0), TAIL, 0.5));
  P.push(part(boxG(L + 0.04, 0.12, W + 0.02, 0, h0 + 0.06, 0), DARK, 0.5)); // bumper/sill band
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}
function carLoGeo() {
  const g = mergeGeometries([part(boxG(4.5, 0.75, 1.8, 0, 0.62, 0), WHITE, 1), part(boxG(2.4, 0.5, 1.5, -0.3, 1.24, 0), GLASS, 0)]);
  g.computeBoundingSphere();
  return g;
}

// bike along local +x, in the XY plane
function rod(ax, ay, bx, by, r, col, body, z = 0) {
  const len = Math.hypot(bx - ax, by - ay);
  const g = new THREE.BoxGeometry(len, r, r);
  g.rotateZ(Math.atan2(by - ay, bx - ax));
  g.translate((ax + bx) / 2, (ay + by) / 2, z);
  return part(g, col, body);
}
function bikeGeo() {
  const P = [];
  for (const x of [-0.52, 0.52]) {
    const t = new THREE.TorusGeometry(0.33, 0.028, 4, 12);
    t.translate(x, 0.34, 0);
    P.push(part(t, TYRE, 0.5));
  }
  const F = WHITE, f = 0.035;
  P.push(rod(-0.25, 0.78, 0.36, 0.8, f, F, 1));
  P.push(rod(-0.05, 0.36, 0.38, 0.78, f, F, 1));
  P.push(rod(-0.05, 0.36, -0.26, 0.82, f, F, 1));
  P.push(rod(-0.52, 0.34, -0.05, 0.36, 0.025, F, 1));
  P.push(rod(-0.52, 0.34, -0.25, 0.78, 0.025, F, 1));
  P.push(rod(0.52, 0.34, 0.38, 0.84, 0.03, F, 1));
  P.push(part(boxG(0.05, 0.05, 0.52, 0.37, 0.96, 0), DARK, 0.5));
  P.push(part(boxG(0.24, 0.05, 0.1, -0.28, 0.86, 0), DARK, 0.5));
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}
function hoopGeo() {
  const S = lin('#7f8386');
  const g = mergeGeometries([
    part(boxG(0.05, 0.8, 0.05, -0.32, 0.4, 0.3), S, 0.5), part(boxG(0.05, 0.8, 0.05, 0.32, 0.4, 0.3), S, 0.5),
    part(boxG(0.69, 0.05, 0.05, 0, 0.8, 0.3), S, 0.5),
  ]);
  g.computeBoundingSphere();
  return g;
}

// entrance: door frame + glass leaves, optional canopy (local x along wall, +z outward)
function doorGeo(withCanopy) {
  const B = lin('#2c2622'), G = lin('#22303a'), C = lin('#cfc8bb');
  const P = [
    part(boxG(2.6, 2.85, 0.14, 0, 1.425, 0.07), B, 0.5),
    part(boxG(1.08, 2.25, 0.04, -0.58, 1.17, 0.16), G, 0),
    part(boxG(1.08, 2.25, 0.04, 0.58, 1.17, 0.16), G, 0),
    part(boxG(2.3, 0.38, 0.04, 0, 2.55, 0.16), G, 0),
    part(boxG(0.04, 0.6, 0.06, -0.12, 1.1, 0.2), lin('#b8b8b0'), 0.5),
    part(boxG(0.04, 0.6, 0.06, 0.12, 1.1, 0.2), lin('#b8b8b0'), 0.5),
    part(boxG(3.0, 0.12, 1.1, 0, 0.06, 0.55), lin('#bdb8ae'), 0.5), // step
  ];
  if (withCanopy) {
    P.push(part(boxG(3.6, 0.2, 1.9, 0, 3.15, 0.95), C, 0.5));
    P.push(part(boxG(3.64, 0.06, 1.94, 0, 3.27, 0.95), lin('#3a3c3e'), 0.5));
  }
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}

function planterGeo() {
  const C = lin('#b9b3a7'), M = lin('#3b2a1e');
  const P = [part(boxG(1.3, 0.62, 1.3, 0, 0.31, 0), C, 0.5), part(boxG(1.12, 0.04, 1.12, 0, 0.6, 0), M, 0.5)];
  const leaf = lin('#3f5f2c');
  for (let i = 0; i < 4; i++) {
    const s = new THREE.IcosahedronGeometry(0.34 + (i % 2) * 0.08, 0);
    const a = (i / 4) * Math.PI * 2;
    s.translate(Math.cos(a) * 0.22, 0.85 + (i % 2) * 0.12, Math.sin(a) * 0.22);
    P.push(part(s, leaf.map((x) => x * (0.85 + i * 0.08)), 0.5));
  }
  const fl = new THREE.IcosahedronGeometry(0.16, 0);
  fl.translate(0.2, 1.1, -0.1);
  P.push(part(fl, lin('#b8323a'), 0.5));
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}

// pedestrian (local +x forward). aPart: 0 static, 1/2 legs, 3/4 arms. aCat: 0 skin 1 top 2 pants 3 shoes 4 backpack 5 hair
function personGeo() {
  const P = [];
  const add = (g, cat, prt) => P.push(part(g, WHITE, 0.5, { aCat: cat, aPart: prt }));
  for (const [z, prt] of [[-0.095, 1], [0.095, 2]]) {
    add(boxG(0.15, 0.84, 0.13, 0, 0.5, z), 2, prt);
    add(boxG(0.27, 0.08, 0.12, 0.04, 0.04, z), 3, prt);
  }
  add(boxG(0.22, 0.16, 0.36, 0, 0.92, 0), 2, 0);
  const torso = new THREE.CylinderGeometry(0.2, 0.17, 0.56, 8);
  torso.scale(0.62, 1, 1); torso.translate(0, 1.27, 0);
  add(torso, 1, 0);
  const hood = new THREE.CylinderGeometry(0.11, 0.2, 0.1, 8);
  hood.scale(0.7, 1, 1); hood.translate(-0.02, 1.58, 0);
  add(hood, 1, 0);
  for (const [z, prt] of [[-0.25, 3], [0.25, 4]]) {
    add(boxG(0.11, 0.56, 0.11, 0, 1.2, z), 1, prt);
    add(boxG(0.09, 0.1, 0.09, 0.01, 0.87, z), 0, prt);
  }
  const neck = new THREE.CylinderGeometry(0.05, 0.055, 0.08, 6); neck.translate(0, 1.6, 0);
  add(neck, 0, 0);
  const head = new THREE.SphereGeometry(0.11, 8, 6); head.scale(1, 1.12, 0.95); head.translate(0.01, 1.73, 0);
  add(head, 0, 0);
  const hair = new THREE.SphereGeometry(0.118, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5); hair.translate(-0.005, 1.75, 0);
  add(hair, 5, 0);
  add(boxG(0.17, 0.42, 0.3, -0.19, 1.25, 0), 4, 0);
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- materials
function vehMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.4 });
  return patch(m, {
    key: 'world-veh-v1',
    vertexPars: 'attribute float aBody; varying float vBody;',
    vBegin: 'vBody = aBody;',
    vert: {
      color_vertex: {
        replace: `
          vColor = vec3(1.0);
          #ifdef USE_COLOR
            vColor *= color;
          #endif
          #ifdef USE_INSTANCING_COLOR
            vColor *= mix(vec3(1.0), instanceColor, step(0.75, aBody));
          #endif
        `,
      },
    },
    fragmentPars: 'varying float vBody;',
    frag: {
      roughnessmap_fragment: { after: 'roughnessFactor = vBody < 0.25 ? 0.08 : (vBody < 0.75 ? 0.75 : 0.32);' },
      metalnessmap_fragment: { after: 'metalnessFactor = vBody < 0.25 ? 0.75 : (vBody < 0.75 ? 0.05 : 0.55);' },
    },
  });
}

function personMaterial(ctx) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  return patch(m, {
    key: 'world-person-v1',
    uniforms: { uTime: ctx.uniforms.uTime },
    vertexPars: `uniform float uTime; attribute float aCat; attribute float aPart; attribute vec4 iPal;`,
    vBegin: `
      float ph_ = uTime * iPal.w + iPal.z;
      float sw_ = sin(ph_) * 0.5;
      float a_ = 0.0, py_ = 0.0;
      if (aPart > 0.5 && aPart < 1.5) { a_ = sw_; py_ = 0.92; }
      else if (aPart > 1.5 && aPart < 2.5) { a_ = -sw_; py_ = 0.92; }
      else if (aPart > 2.5 && aPart < 3.5) { a_ = -sw_ * 0.75; py_ = 1.47; }
      else if (aPart > 3.5) { a_ = sw_ * 0.75; py_ = 1.47; }
      if (aPart > 0.5) {
        vec2 q_ = vec2(transformed.x, transformed.y - py_);
        float c_ = cos(a_), s_ = sin(a_);
        transformed.xy = vec2(c_ * q_.x - s_ * q_.y, s_ * q_.x + c_ * q_.y + py_);
      }
      transformed.y += abs(cos(ph_)) * 0.035;
    `,
    vert: {
      color_vertex: {
        replace: `
          vec3 c_ = vec3(1.0);
          float k_ = iPal.x;
          if (aCat < 0.5) c_ = k_ < 0.3 ? vec3(0.82, 0.6, 0.47) : (k_ < 0.55 ? vec3(0.6, 0.4, 0.28) : (k_ < 0.8 ? vec3(0.92, 0.72, 0.58) : vec3(0.36, 0.23, 0.16)));
          #ifdef USE_INSTANCING_COLOR
          else if (aCat < 1.5) c_ = instanceColor;
          #endif
          else if (aCat < 2.5) { float p_ = fract(k_ * 7.13); c_ = p_ < 0.45 ? vec3(0.17, 0.24, 0.38) : (p_ < 0.65 ? vec3(0.08, 0.1, 0.15) : (p_ < 0.8 ? vec3(0.06) : (p_ < 0.9 ? vec3(0.55, 0.47, 0.35) : vec3(0.32)))); }
          else if (aCat < 3.5) c_ = fract(k_ * 3.7) < 0.5 ? vec3(0.85) : vec3(0.08);
          else if (aCat < 4.5) { float b_ = iPal.y; c_ = b_ < 0.35 ? vec3(0.05) : (b_ < 0.55 ? vec3(0.1, 0.13, 0.25) : (b_ < 0.7 ? vec3(0.35) : (b_ < 0.85 ? vec3(0.45, 0.08, 0.08) : vec3(0.72, 0.6, 0.38)))); }
          else c_ = fract(k_ * 5.3) < 0.6 ? vec3(0.06, 0.04, 0.03) : (fract(k_ * 5.3) < 0.85 ? vec3(0.25, 0.16, 0.08) : vec3(0.65, 0.5, 0.3));
          vColor = c_;
        `,
      },
    },
  });
}

// ---------------------------------------------------------------- main
export function buildLife(ctx, parent, helpers) {
  const { data, quality } = ctx;
  const detail = quality.detail || 'high';
  const hi = detail === 'high', lo = detail === 'low';
  const { inBuilding, onAnyWay, segGrid, footprints } = helpers;
  const veh = vehMaterial();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const setM = (x, y, z, ry, s = 1) => { pv.set(x, y, z); q.setFromAxisAngle(Y, ry); sc.setScalar(s); return m4.compose(pv, q, sc); };
  const CAR_COLS = ['#f2f2f0', '#f2f2f0', '#141516', '#141516', '#9ea2a6', '#9ea2a6', '#5b6066', '#1f3354', '#8c1c1c', '#5a1820', '#c9bfa8', '#33463a', '#6f8fa8', '#b8862b'];

  // ---- parked cars
  const carSets = [0, 1, 2].map((t) => new InstanceSet(carGeo(t), carLoGeo(), veh, lo ? 1500 : 6000));
  const parkCar = (x, z, ry, h, y = layerY(9.5)) => {
    const t = h < 0.5 ? 0 : h < 0.78 ? 1 : 2;
    const c = CAR_COLS[Math.floor(hash1(Math.floor(h * 1e6)) * CAR_COLS.length)];
    tmpC.set(c);
    col.copy(tmpC);
    carSets[t].add(setM(x, y, z, ry), col, x, z);
  };
  const carFits = (x, z, ux, uz, ring, holes) => {
    // four corners of a 4.6 x 1.9 footprint along (ux,uz)
    for (const [a, b] of [[2.3, 0.95], [2.3, -0.95], [-2.3, 0.95], [-2.3, -0.95]]) {
      const px = x + ux * a - uz * b, pz = z + uz * a + ux * b;
      if (!pointInPoly(px, pz, ring, holes)) return false;
    }
    return true;
  };
  for (const a of data.areas) {
    if (a.t !== 'parking') continue;
    let ring = cleanRing(a.p);
    if (ring.length < 6) continue;
    ring = ccw(ring);
    const holes = a.holes || null;
    // identical frame to the stall-line shader in ground.js
    let cx = 0, cz = 0;
    for (let i = 0; i < ring.length; i += 2) { cx += ring[i]; cz += ring[i + 1]; }
    cx /= ring.length / 2; cz /= ring.length / 2;
    let ux = 1, uz = 0, best = 0;
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length;
      const dx = ring[j] - ring[i], dz = ring[j + 1] - ring[i + 1];
      const l = Math.hypot(dx, dz);
      if (l > best) { best = l; ux = dx / l; uz = dz / l; }
    }
    const vx = -uz, vz = ux;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      const u = (ring[i] - cx) * ux + (ring[i + 1] - cz) * uz, v = (ring[i] - cx) * vx + (ring[i + 1] - cz) * vz + 2;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const fill = 0.6 * (0.8 + 0.4 * hash2(cx, cz));
    for (let n = Math.floor(v0 / 18) - 1; n * 18 < v1 + 18; n++) {
      for (const pvRow of [2.7, 15.3]) {
        const vL = n * 18 + pvRow;
        if (vL < v0 || vL > v1) continue;
        for (let k = Math.floor(u0 / 2.75) - 1; k * 2.75 < u1 + 2.75; k++) {
          const u = (k + 0.5) * 2.75;
          const x = cx + ux * u + vx * (vL - 2), z = cz + uz * u + vz * (vL - 2);
          const h = hash2(x, z);
          if (h > fill) continue;
          // car length along v
          if (!carFits(x, z, vx, vz, ring, holes)) continue;
          if (inBuilding(x, z) || onAnyWay(x, z, 0.6)) continue;
          const flip = hash1(Math.floor(h * 99991)) < 0.5 ? 0 : Math.PI;
          parkCar(x, z, -Math.atan2(vz, vx) + flip + (h - 0.3) * 0.06, h / fill);
        }
      }
    }
  }
  // street parking on residential streets
  if (!lo) {
    for (let id = 0; id < data.roads.length; id++) {
      const r = data.roads[id];
      if (!(r.t === 'residential' || r.t === 'unclassified') || (r.w || 0) < 7 || r.p.length < 4) continue;
      const p = r.p, off = r.w / 2 - 1.15;
      let s = 0, next = 8;
      const total = (() => { let L = 0; for (let i = 0; i < p.length / 2 - 1; i++) L += Math.hypot(p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]); return L; })();
      for (let i = 0; i < p.length / 2 - 1; i++) {
        const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 1e-3) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L;
        while (next < s + L) {
          const t = next - s;
          if (next < total - 8) {
            for (const side of [1, -1]) {
              const x = ax + dx * t - dz * off * side, z = az + dz * t + dx * off * side;
              const h = hash2(x * 1.3, z * 0.7);
              if (h > 0.42) continue;
              // keep clear of other roads (junctions) and crossings
              const blocked = segGrid.query(x, z, 12, (sg) => {
                if (sg.id === id) return false;
                const rr = sg.veh ? sg.hw + 4 : sg.cross ? 3.5 : 0;
                return rr > 0 && segDist2(x, z, sg.ax, sg.az, sg.bx, sg.bz) < rr * rr;
              });
              if (blocked || inBuilding(x, z)) continue;
              // side=+1 is the right of travel (faces forward, US), side=-1 faces the other way
              const ry = -Math.atan2(dz, dx) + (side > 0 ? 0 : Math.PI);
              parkCar(x, z, ry, h / 0.42, layerY(14));
            }
          }
          next += 6.3;
        }
        s += L;
      }
    }
  }
  for (const s of carSets) s.finalize(parent, !!quality.shadows && !lo);

  // ---- entrances: footway endpoints that touch univ building outlines
  const ends = new Grid(25);
  for (const r of data.roads) {
    if (!(r.t === 'footway' || r.t === 'steps' || r.t === 'path' || r.t === 'pedestrian') || r.fw === 'crossing') continue;
    const n = r.p.length / 2;
    ends.add(r.p[0], r.p[1], [r.p[0], r.p[1]]);
    ends.add(r.p[2 * n - 2], r.p[2 * n - 1], [r.p[2 * n - 2], r.p[2 * n - 1]]);
  }
  const doorsC = [], doorsN = [], racks = [], planters = [];
  for (const f of footprints) {
    if (f.lm || f.mh > 0 || !(f.k === 'univ' || f.k === 'dorm' || f.k === 'retail' || f.k === 'church' || f.k === 'apt') || f.area < 500) continue;
    const ring = f.p;
    const [x0, z0, x1, z1] = f.bb;
    const found = [];
    ends.query((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + 5, (e) => {
      if (found.length >= (f.area > 2500 ? 3 : 2)) return true;
      const [ex, ez] = e;
      if (ex < x0 - 5 || ex > x1 + 5 || ez < z0 - 5 || ez > z1 + 5) return;
      // nearest edge
      let bd = 1e9, bi = -1;
      const n = ring.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const d = segDist2(ex, ez, ring[2 * i], ring[2 * i + 1], ring[2 * j], ring[2 * j + 1]);
        if (d < bd) { bd = d; bi = i; }
      }
      if (bd > 3.5 * 3.5) return;
      const j = (bi + 1) % n;
      const ax = ring[2 * bi], az = ring[2 * bi + 1], bx = ring[2 * j], bz = ring[2 * j + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 4.5) return;
      const tx = (bx - ax) / L, tz = (bz - az) / L;
      let t = (ex - ax) * tx + (ez - az) * tz;
      t = Math.max(1.8, Math.min(L - 1.8, t));
      const qx = ax + tx * t, qz = az + tz * t;
      for (const o of found) if ((o.x - qx) ** 2 + (o.z - qz) ** 2 < 144) return;
      found.push({ x: qx, z: qz, tx, tz, nx: tz, nz: -tx, L, t });
    });
    for (const e of found) {
      const ry = Math.atan2(e.nx, e.nz); // local +z -> outward normal
      const h = hash2(e.x, e.z);
      const canopy = (f.k === 'univ' || f.k === 'dorm') && h < 0.55;
      (canopy ? doorsC : doorsN).push({ x: e.x + e.nx * 0.02, z: e.z + e.nz * 0.02, ry });
      // planters either side of the door
      if (hi && h > 0.35) for (const sd of [-1, 1]) {
        const px = e.x + e.tx * sd * 2.4 + e.nx * 1.2, pz = e.z + e.tz * sd * 2.4 + e.nz * 1.2;
        if (!onAnyWay(px, pz, 0.2) && !inBuilding(px, pz)) planters.push({ x: px, z: pz, ry: ry });
      }
      // bike rack beside the entrance (along the wall)
      if (!lo && f.k !== 'church') {
        const sd = h < 0.5 ? -1 : 1;
        const along = 4.6 + hash1(Math.floor(h * 7777)) * 2;
        if (e.t + sd * along > 1 && e.t + sd * along < e.L - 1) {
          const rx = e.x + e.tx * sd * along + e.nx * 3.3, rz = e.z + e.tz * sd * along + e.nz * 3.3;
          if (!inBuilding(rx, rz)) racks.push({ x: rx, z: rz, tx: e.tx, tz: e.tz, nx: e.nx, nz: e.nz, n: 4 + Math.floor(hash1(Math.floor(h * 31337)) * 5) });
        }
      }
    }
  }
  const staticInst = (geo, mat, list, cast) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => im.setMatrixAt(i, setM(it.x, it.y || 0, it.z, it.ry)));
    im.castShadow = cast; im.receiveShadow = true;
    im.computeBoundingSphere();
    parent.add(im);
    return im;
  };
  staticInst(doorGeo(true), veh, doorsC, !lo);
  staticInst(doorGeo(false), veh, doorsN, false);
  for (const d of doorsC.concat(doorsN)) ctx.collide.addBox(d.x, d.z, 2.6, 0.3, d.ry, 0, 2.8);
  const plantMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  // plaza planters
  if (hi) {
    for (const a of data.areas) {
      if (a.t !== 'plaza') continue;
      const ring = ccw(cleanRing(a.p));
      if (ring.length < 6) continue;
      const [x0, z0, x1, z1] = bbox(ring);
      const r = rng(hash2(x0, z0));
      for (let t = 0, k = 0; t < 30 && k < 8; t++) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
        if (!pointInPoly(x, z, ring) || onAnyWay(x, z, 0.5) || inBuilding(x, z)) continue;
        planters.push({ x, z, ry: r() * 3 });
        k++;
      }
    }
  }
  staticInst(planterGeo(), plantMat, planters, false);
  for (const p of planters) ctx.collide.addBox(p.x, p.z, 1.3, 1.3, p.ry, 0, 0.62);

  // bikes + hoops
  const bikes = new InstanceSet(bikeGeo(), null, veh, 4000);
  const hoops = new InstanceSet(hoopGeo(), null, veh, 4000);
  const BIKE_COLS = ['#1a1a1a', '#c8c8c8', '#8b1d1d', '#1e3c6e', '#cfb991', '#2f5e3a', '#e0e0e0', '#3a3a40', '#b05a1c'];
  for (const rk of racks) {
    const ryB = -Math.atan2(rk.nz, rk.nx); // bike forward = away from wall
    for (let i = 0; i < rk.n; i++) {
      const o = (i - (rk.n - 1) / 2) * 0.8;
      const x = rk.x + rk.tx * o, z = rk.z + rk.tz * o;
      if (onAnyWay(x, z, 0)) continue;
      col.setRGB(1, 1, 1);
      hoops.add(setM(x, layerY(12), z, ryB), col, x, z);
      const h = hash2(x, z);
      if (h < 0.72) {
        tmpC.set(BIKE_COLS[Math.floor(hash1(Math.floor(h * 1e5)) * BIKE_COLS.length)]);
        bikes.add(setM(x + rk.tx * 0.1, layerY(12), z + rk.tz * 0.1, ryB + (h - 0.36) * 0.15), tmpC, x, z);
      }
    }
    ctx.collide.addBox(rk.x + rk.nx * 0.1, rk.z + rk.nz * 0.1, rk.n * 0.8, 1.8, -Math.atan2(rk.tz, rk.tx), 0, 1);
  }
  bikes.finalize(parent, false);
  hoops.finalize(parent, false);

  // ---- pedestrians
  const pGeo = personGeo();
  const pMat = personMaterial(ctx);
  const maxP = detail === 'high' ? 900 : detail === 'med' ? 500 : 160;
  // candidate footways weighted by length and closeness to campus core
  const cand = [];
  let wsum = 0;
  for (const r of data.roads) {
    if (!(r.t === 'footway' || r.t === 'pedestrian' || r.t === 'path') || r.fw === 'crossing' || r.p.length < 4) continue;
    let L = 0;
    const cum = new Float32Array(r.p.length / 2);
    for (let i = 1; i < r.p.length / 2; i++) { L += Math.hypot(r.p[2 * i] - r.p[2 * i - 2], r.p[2 * i + 1] - r.p[2 * i - 1]); cum[i] = L; }
    if (L < 25) continue;
    const mx = r.p[Math.floor(r.p.length / 4) * 2], mz = r.p[Math.floor(r.p.length / 4) * 2 + 1];
    const w = L * Math.exp(-Math.hypot(mx - 0, mz + 100) / 650);
    wsum += w;
    cand.push({ p: r.p, cum, L, w, hw: Math.min(r.w || 2, 6) / 2, acc: wsum });
  }
  const walkers = [];
  const HOODIES = ['#cfb991', '#cfb991', '#1c1c1c', '#1c1c1c', '#1c1c1c', '#8a8d90', '#8a8d90', '#e6e4df', '#2a3550', '#5a1f24', '#2f4a36', '#b5651d', '#6b7f99', '#c28e0e'];
  const pr = rng(0.777);
  if (cand.length) for (let i = 0; i < maxP; i++) {
    const x = pr() * wsum;
    let lo2 = 0, hi2 = cand.length - 1;
    while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (cand[m].acc < x) lo2 = m + 1; else hi2 = m; }
    const c = cand[lo2];
    tmpC.set(HOODIES[Math.floor(pr() * HOODIES.length)]);
    const speed = 1.1 + pr() * 0.4;
    walkers.push({
      c, s: pr() * c.L, dir: pr() < 0.5 ? 1 : -1, seg: 0, speed,
      lat: 0.25 + pr() * Math.max(0.1, c.hw - 0.45), act: pr(), scale: 0.92 + pr() * 0.16,
      r: tmpC.r, g: tmpC.g, b: tmpC.b, pal: [pr(), pr(), pr() * 6.28, (Math.PI * 2 * speed) / 1.45],
    });
  }
  let people = null;
  if (walkers.length) {
    const n = walkers.length;
    people = new THREE.InstancedMesh(pGeo, pMat, n);
    people.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    people.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    people.instanceColor.setUsage(THREE.DynamicDrawUsage);
    const pal = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    pal.setUsage(THREE.DynamicDrawUsage);
    pGeo.setAttribute('iPal', pal);
    people.count = 0;
    people.frustumCulled = false;
    people.castShadow = hi && !!quality.shadows;
    people.receiveShadow = true;
    parent.add(people);
  }
  const pathY = layerY(12);
  let carTimer = 0, lastX = Infinity, lastZ = Infinity;
  const carD = hi ? 380 : 260, carLoD = hi ? 900 : 600, bikeD = hi ? 200 : 140;

  return {
    cars: carSets.reduce((a, s) => a + s.n, 0), bikes: bikes.n, people: walkers.length, doors: doorsC.length + doorsN.length, planters: planters.length,
    update(dt, env, force = false) {
      const p = env.player;
      const px = p ? p.x : 0, pz = p ? p.z : 0;
      // LOD re-binning for cars/bikes
      carTimer += dt;
      const moved = (px - lastX) ** 2 + (pz - lastZ) ** 2;
      if (force || moved > 144 || (carTimer > 2 && moved > 4)) {
        lastX = px; lastZ = pz; carTimer = 0;
        for (const s of carSets) s.update(px, pz, carD, carLoD);
        bikes.update(px, pz, bikeD, 0); hoops.update(px, pz, bikeD, 0);
      }
      if (!people) return;
      // fewer people at night and in bad weather
      const night = env.night ?? 0;
      const w = env.weather;
      let frac = 1 - 0.8 * night;
      if (w === 'rain') frac *= 0.35; else if (w === 'snow') frac *= 0.5; else if (w === 'fog') frac *= 0.75;
      const D2 = 320 * 320;
      const M = people.instanceMatrix.array, C = people.instanceColor.array, PA = people.geometry.attributes.iPal.array;
      const step = Math.min(dt, 0.1);
      let k = 0;
      for (let i = 0; i < walkers.length; i++) {
        const wk = walkers[i];
        const c = wk.c;
        wk.s += wk.dir * wk.speed * step;
        if (wk.s > c.L) { wk.s = c.L; wk.dir = -1; } else if (wk.s < 0) { wk.s = 0; wk.dir = 1; }
        if (wk.act > frac) continue;
        const cum = c.cum;
        let sg = wk.seg;
        while (sg < cum.length - 2 && wk.s > cum[sg + 1]) sg++;
        while (sg > 0 && wk.s < cum[sg]) sg--;
        wk.seg = sg;
        const P = c.p;
        const ax = P[2 * sg], az = P[2 * sg + 1], bx = P[2 * sg + 2], bz = P[2 * sg + 3];
        const sl = cum[sg + 1] - cum[sg] || 1;
        const t = (wk.s - cum[sg]) / sl;
        let dx = (bx - ax) / sl * wk.dir, dz = (bz - az) / sl * wk.dir;
        const x = ax + (bx - ax) * t - dz * wk.lat, z = az + (bz - az) * t + dx * wk.lat;
        const ddx = x - px, ddz = z - pz;
        if (ddx * ddx + ddz * ddz > D2) continue;
        // rotation about Y so local +x faces (dx,dz): ry = atan2(-dz, dx)
        const sc2 = wk.scale;
        const cs = dx * sc2, sn = -dz * sc2; // cos(ry), sin(ry) scaled
        const o = k * 16;
        M[o] = cs; M[o + 1] = 0; M[o + 2] = -sn; M[o + 3] = 0;
        M[o + 4] = 0; M[o + 5] = sc2; M[o + 6] = 0; M[o + 7] = 0;
        M[o + 8] = sn; M[o + 9] = 0; M[o + 10] = cs; M[o + 11] = 0;
        M[o + 12] = x; M[o + 13] = pathY; M[o + 14] = z; M[o + 15] = 1;
        C[3 * k] = wk.r; C[3 * k + 1] = wk.g; C[3 * k + 2] = wk.b;
        PA[4 * k] = wk.pal[0]; PA[4 * k + 1] = wk.pal[1]; PA[4 * k + 2] = wk.pal[2]; PA[4 * k + 3] = wk.pal[3];
        k++;
      }
      people.count = k;
      people.instanceMatrix.needsUpdate = true;
      people.instanceColor.needsUpdate = true;
      people.geometry.attributes.iPal.needsUpdate = true;
    },
  };
}
