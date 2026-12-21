// Ambient life & street detail: walking students, parked cars, bikes on racks, entrance doors/canopies, planters.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, hash1, hash2, Grid, ccw, cleanRing, pointInPoly, bbox, segDist2 } from './util.js';
import { patch } from './shaders.js';
import { InstanceSet, cullStatic } from './instances.js';
import { layerY } from './ground.js';
import { SHADOW_PASS } from '../core/shadows.js';
import { pedestrianGeometryFar } from '../core/character.js';
import { pedestrianGeometryClose } from './ped_close.js';
import { carParts, CAR_GLSL, CAR_VARY, CAR_VERT } from './car_model.js';
import { buildFootGraph } from './life_paths.js';
import { createSocial, LINES } from './life_social.js';
import { createTalk } from './life_talk.js';
import { createDialogue } from '../ui/dialogue.js';

// Math.hypot is ~10x slower than this in V8, and these run hundreds of times a frame
const hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);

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

const DARK = lin('#16181a'), GLASS = lin('#1b2630'), TYRE = lin('#141414'), RIM = lin('#8d9196');
const TAIL = lin('#7a1010'), HEAD = lin('#e8e4d8'), WHITE = [1, 1, 1];

// bike along local +x, in the XY plane
function rod(ax, ay, bx, by, r, col, body, z = 0) {
  const len = hypot(bx - ax, by - ay);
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

// ---------------------------------------------------------------- materials
function vehMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.4 });
  return patch(m, {
    key: 'world-veh-v2',
    vertexPars: 'attribute float aBody; varying float vBody;' + CAR_VARY,
    vBegin: 'vBody = aBody;' + CAR_VERT,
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
    fragmentPars: 'varying float vBody;' + CAR_GLSL,
    frag: {
      color_fragment: { after: ' float cR_ = 0.5, cM_ = 0.0, cL_ = 0.0; if (vBody > 9.0) { vec3 cc_ = diffuseColor.rgb; cL_ = carPaint(floor(vBody + 0.5), cc_, cR_, cM_); diffuseColor.rgb = cc_; }' },
      roughnessmap_fragment: { after: 'roughnessFactor = vBody > 9.0 ? cR_ : vBody < 0.25 ? 0.08 : (vBody < 0.75 ? 0.75 : 0.32);' },
      metalnessmap_fragment: { after: 'metalnessFactor = vBody > 9.0 ? cM_ : vBody < 0.25 ? 0.75 : (vBody < 0.75 ? 0.05 : 0.55);' },
    },
  });
}

// ---------------------------------------------------------------- main
export function buildLife(ctx, parent, helpers) {
  const { data, quality } = ctx;
  const detail = quality.detail || 'high';
  const hi = detail === 'high', lo = detail === 'low';
  const { inBuilding, onAnyWay, segGrid, footprints } = helpers;
  const veh = vehMaterial(); veh.userData.tinted = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const setM = (x, y, z, ry, s = 1) => { pv.set(x, y, z); q.setFromAxisAngle(Y, ry); sc.setScalar(s); return m4.compose(pv, q, sc); };
  const CAR_COLS = ['#f2f2f0', '#f2f2f0', '#141516', '#141516', '#9ea2a6', '#9ea2a6', '#5b6066', '#1f3354', '#8c1c1c', '#5a1820', '#c9bfa8', '#33463a', '#6f8fa8', '#7d8287', '#e8e8e6', '#3a3d41'];

  // ---- parked cars
  const carG = (t, far) => { const g = mergeGeometries(carParts(t, { lo: far })); g.deleteAttribute('aLight'); g.computeBoundingSphere(); return g; };
  const carSets = [0, 1, 2].map((t) => new InstanceSet(carG(t, lo), carG(t, true), veh, lo ? 1500 : 6000));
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
      const l = hypot(dx, dz);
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
  // top decks of the parking garages: same stall frame as the deck paint in buildings.js
  for (const d of helpers.decks || []) {
    const { ring, holes, cx, cz, ux, uz } = d, vx = -uz, vz = ux;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      const u = (ring[i] - cx) * ux + (ring[i + 1] - cz) * uz, v = (ring[i] - cx) * vx + (ring[i + 1] - cz) * vz + 2;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    for (let n = Math.floor(v0 / 18) - 1; n * 18 < v1 + 18; n++) {
      for (const row of [2.7, 15.3]) {
        const vL = n * 18 + row;
        if (vL < v0 || vL > v1) continue;
        for (let k = Math.floor(u0 / 2.75) - 1; k * 2.75 < u1 + 2.75; k++) {
          const u = (k + 0.5) * 2.75, x = cx + ux * u + vx * (vL - 2), z = cz + uz * u + vz * (vL - 2);
          const h = hash2(x, z);
          if (h > 0.55 || !carFits(x, z, vx, vz, ring, holes) || !carFits(x + vx * 0.5, z + vz * 0.5, vx, vz, ring, holes) || !carFits(x - vx * 0.5, z - vz * 0.5, vx, vz, ring, holes)) continue;
          const flip = hash1(Math.floor(h * 99991)) < 0.5 ? 0 : Math.PI;
          parkCar(x, z, -Math.atan2(vz, vx) + flip, h / 0.55, d.y + 0.01);
        }
      }
    }
  }
  // street parking where OSM tags kerbside parking
  if (!lo) {
    for (let id = 0; id < data.roads.length; id++) {
      const r = data.roads[id];
      // only where OSM tags kerbside parking (road.pk 'both' | 'left' | 'right', relative to the polyline; tools/road_tags.mjs)
      if (!r.pk || !(r.t === 'residential' || r.t === 'unclassified' || r.t === 'tertiary' || r.t === 'secondary' || r.t === 'service') || (r.w || 0) < 7 || r.p.length < 4) continue;
      const p = r.p, off = r.w / 2 - 1.15;
      let s = 0, next = 8;
      const total = (() => { let L = 0; for (let i = 0; i < p.length / 2 - 1; i++) L += hypot(p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]); return L; })();
      for (let i = 0; i < p.length / 2 - 1; i++) {
        const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
        const L = hypot(bx - ax, bz - az);
        if (L < 1e-3) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L;
        while (next < s + L) {
          const t = next - s;
          if (next < total - 8) {
            for (const side of [1, -1]) {
              if ((side > 0 && r.pk === 'left') || (side < 0 && r.pk === 'right')) continue;
              const x = ax + dx * t - dz * off * side, z = az + dz * t + dx * off * side;
              const h = hash2(x * 1.3, z * 0.7);
              if (h > 0.7) continue;
              // keep clear of other roads (junctions) and crossings
              const blocked = segGrid.query(x, z, 12, (sg) => {
                if (sg.id === id) return false;
                const rr = sg.veh ? sg.hw + 4 : sg.cross ? 3.5 : 0;
                return rr > 0 && segDist2(x, z, sg.ax, sg.az, sg.bx, sg.bz) < rr * rr;
              });
              if (blocked || inBuilding(x, z)) continue;
              // side=+1 is the right of travel (faces forward, US), side=-1 faces the other way
              const ry = -Math.atan2(dz, dx) + (side > 0 ? 0 : Math.PI);
              parkCar(x, z, ry, h / 0.7, layerY(14));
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
      const L = hypot(bx - ax, bz - az);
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
      (canopy ? doorsC : doorsN).push({ x: e.x + e.nx * 0.02, z: e.z + e.nz * 0.02, ry, b: f.n || null, k: f.k });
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
  const staticInst = (geo, mat, list, cast, dist) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => im.setMatrixAt(i, setM(it.x, it.y || 0, it.z, it.ry)));
    im.castShadow = cast; im.receiveShadow = true;
    return cullStatic(im, dist, parent);
  };
  staticInst(doorGeo(true), veh, doorsC, !lo, 700);
  staticInst(doorGeo(false), veh, doorsN, false, 700);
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
  staticInst(planterGeo(), plantMat, planters, false, 300);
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

  // ---- pedestrians (see buildCrowd below)
  const pathY = layerY(12);
  const crowd = buildCrowd(ctx, parent, helpers, { hi, detail, pathY, doors: doorsC.concat(doorsN) });
  let carTimer = 0, lastX = Infinity, lastZ = Infinity;
  const carD = hi ? 380 : 260, carLoD = hi ? 900 : 600, bikeD = hi ? 200 : 140;

  return {
    cars: carSets.reduce((a, s) => a + s.n, 0), bikes: bikes.n, people: crowd.count, doors: doorsC.length + doorsN.length, planters: planters.length,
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
      crowd.update(dt, env, force);
    },
  };
}

// ---------------------------------------------------------------- crowd (pedestrians)
// One InstancedMesh (1 draw call) of realistically proportioned people that share the player's body language.
// Animation runs in the vertex shader (walk / jog / bench sit / standing chat / lawn sit / frisbee, plus phone and
// umbrella variants); the same code drives a custom depth material so shadows move too. CPU side: agents walk the
// footway network between building entrances, in groups, sidestep the player, sit on benches, chat on the malls;
// density follows the real hour (class-change surges at :20 / :50), weekday and weather. Far agents update less often,
// far instances drop detail (near-LOD parts collapse), nothing is drawn past ~130 m, and the visible count is capped to
// a fixed triangle budget.
const PED_TZ = 'America/Indiana/Indianapolis';
const pedDowFmt = new Intl.DateTimeFormat('en-US', { timeZone: PED_TZ, weekday: 'short' });
const pedMonFmt = new Intl.DateTimeFormat('en-US', { timeZone: PED_TZ, month: 'numeric' });
function pedCalendar() {
  const d = new Date(), wd = pedDowFmt.format(d), m = +pedMonFmt.format(d);
  return { weekend: wd === 'Sat' || wd === 'Sun', warm: m >= 4 && m <= 10 };
}
const pedGauss = (d, s) => Math.exp(-(d / s) * (d / s));
const pedLerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
// fresh snow late at night: half the dorms come out for it (1 from 9 PM to 1:30 AM, gone by 3)
const snowNight = (h, weather) => (weather !== 'snow' ? 0 : h >= 21 || h < 1.5 ? 1 : h < 3 ? (3 - h) / 1.5 : 0);
export function crowdDensity(hour, weekend, weather, night = 0) {
  const h = ((hour % 24) + 24) % 24, sn = snowNight(h, weather);
  if (sn > 0) return Math.max(0.42 * sn, 0.025);
  let d;
  if (h < 1) d = pedLerp(0.16, 0.07, h);
  else if (h < 5) d = 0.04;
  else if (h < 7) d = pedLerp(0.04, 0.22, (h - 5) / 2);
  else if (h < 8) d = pedLerp(0.22, 0.52, h - 7);
  else if (h < 17) d = 0.54;
  else if (h < 21) d = pedLerp(0.54, 0.46, (h - 17) / 4);   // still busy after a December sunset
  else d = pedLerp(0.46, 0.14, (h - 21) / 3);              // thins from ~9 PM to 1 AM
  if (weekend) d *= 0.55;
  else if (h >= 8 && h < 18) { // classes let out at :20 and :50
    const mn = (h % 1) * 60;
    d += 0.62 * Math.max(pedGauss(mn - 20, 7), pedGauss(mn - 50, 7), pedGauss(mn + 10, 7));
  }
  const wm = weather === 'rain' ? 0.55 : weather === 'storm' ? 0.25 : weather === 'snow' ? 0.6 : weather === 'fog' ? 0.85 : 1;
  return d * wm * (1 - 0.06 * Math.max(0, Math.min(1, night)));
}

const PED_GLSL = /* glsl */`
uniform float uTime; uniform float uUmb; uniform float uCold;
attribute float aPart; attribute float aCat; attribute float aDet;
attribute vec4 iPal; attribute vec4 iAux;
// iAux.z packs the far-LOD flag and the door fade (no spare attribute slots: GPUs allow 16):
//   z >= 0: LOD flag (0 / 1), no fade;  z < 0: -(fade) or -(2 + fade) with the LOD flag set
float pLod() { return iAux.z >= 0.0 ? step(0.5, iAux.z) : step(1.5, -iAux.z); }
float pFade() { return iAux.z >= 0.0 ? 0.0 : (-iAux.z >= 1.5 ? -iAux.z - 2.0 : -iAux.z); }
vec3 pRX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 pRY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
vec3 pRZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
float pBit(float f, float n) { return mod(floor(f / exp2(n) + 0.001), 2.0); }
void pedAnim(inout vec3 p, inout vec3 n) {
  float pose = iAux.x, bits = iPal.y, part = aPart;
  float phone = pBit(bits, 0.0), umb = pBit(bits, 1.0) * uUmb, longH = pBit(bits, 2.0), pack = pBit(bits, 5.0);
  float cap = pBit(bits, 6.0), bun = pBit(bits, 7.0), ball = pBit(bits, 8.0);
  bool toss = pose > 4.5 && pose < 5.5;
  bool walkish = pose < 0.5 || (pose > 2.5 && pose < 3.5) || (pose > 14.5 && pose < 15.5) || pose > 17.5;
  bool legWalk = pose < 0.5 || (pose > 14.5 && pose < 15.5) || pose > 17.5;
  if (umb > 0.5 && !walkish) umb = 0.0;
  if (phone > 0.5 && (umb > 0.5 || (pose > 3.5 && pose < 17.5) || (pose > 0.5 && pose < 1.5) || (pose > 2.5 && pose < 3.5 && iAux.w > 0.5 && (iAux.w < 4.5 || iAux.w > 5.5)))) phone = 0.0;
  bool hide = (aDet > 0.5 && pLod() > 0.5)
    || (part > 10.5 && part < 11.5 && phone < 0.5)
    || (part > 11.5 && part < 12.5 && umb < 0.5)
    || (part > 12.5 && part < 13.5 && (!toss || ball > 0.5))
    || (part > 13.5 && part < 14.5 && (longH < 0.5 || bun > 0.5))
    || (part > 14.5 && part < 15.5 && pack < 0.5)
    || (part > 15.5 && part < 16.5 && cap < 0.5)
    || (part > 16.5 && part < 17.5 && bun < 0.5)
    || (part > 17.5 && (!toss || ball < 0.5));
  if (hide) { p = vec3(0.0); n = vec3(0.0, 1.0, 0.0); return; }
  float t = uTime, ph = t * iPal.w + iPal.z, s = sin(ph), c = cos(ph);
  float thL = 0.0, thR = 0.0, knL = 0.05, knR = 0.05, shL = 0.05, shR = 0.05, elL = -0.15, elR = -0.15, abL = 0.07, abR = 0.07;
  float lean = 0.03, twist = 0.0, hx = 0.0, hy = iAux.y, dy = 0.0, sx = 0.0, lgL = 0.0, lgR = 0.0, v = iAux.w;
  if (legWalk) {                          // walk (also: guide walking backwards = negative rate, dog walker): counter arm swing, knee flex, bob + sway
    thL = -0.42 * s; thR = 0.42 * s;
    knL = 0.06 + 0.95 * pow(max(0.0, -sin(ph - 0.7)), 2.0);
    knR = 0.06 + 0.95 * pow(max(0.0, sin(ph - 0.7)), 2.0);
    shL = 0.3 * s; shR = -0.3 * s; elL = -0.18 - 0.22 * max(0.0, -s); elR = -0.18 - 0.22 * max(0.0, s);
    dy = 0.02 * cos(2.0 * ph) - 0.012; sx = -0.012 * c; twist = 0.07 * s;
  } else if (pose < 1.5) {                // jog
    thL = -0.62 * s; thR = 0.62 * s;
    knL = 0.25 + 1.35 * pow(max(0.0, -sin(ph - 0.5)), 1.5);
    knR = 0.25 + 1.35 * pow(max(0.0, sin(ph - 0.5)), 1.5);
    shL = 0.55 * s; shR = -0.55 * s; elL = -1.35; elR = -1.35;
    dy = 0.04 * s * s - 0.04; lean = 0.13; twist = 0.1 * s;
  } else if (pose < 2.5) {                // sitting on a bench
    thL = -1.42; thR = -1.38; knL = 1.27; knR = 1.2; dy = -0.33; lean = -0.1;
    shL = shR = -0.45; elL = elR = -0.7; abL = abR = 0.12; hx = 0.06 * sin(t * 0.4 + iPal.z);
    if (v > 0.5 && v < 1.5) {             // eating: bites every ~8 s
      float e = pedPulse(fract(t * 0.12 + iPal.z), 0.5, 0.09);
      shR = -0.45 - 0.95 * e; elR = -0.75 - 1.35 * e; abR = 0.12 + 0.15 * e; hx = 0.1 - 0.12 * e; shL = -0.55; elL = -1.0;
    } else if (v > 1.5) {                 // reading / laptop on the lap
      shL = shR = -0.6; elL = elR = -0.95; abL = abR = 0.2; hx = 0.42 + 0.04 * sin(t * 0.3 + iPal.z); lean = 0.06;
    }
  } else if (pose < 3.5 && v > 0.5) {    // standing in a conversation: 1 speaking, 2 listening, 3 laughing, 4 wave / high five, 5 phone call, 6 holding out a flyer
    float w = sin(t * 0.35 + iPal.z);
    thL = 0.04 * w; thR = -0.04 * w; knL = 0.06 + 0.07 * max(0.0, -w); knR = 0.06 + 0.07 * max(0.0, w); sx = 0.02 * w;
    if (v < 1.5) {
      float g1 = sin(t * 2.6 + iPal.z * 3.0), g2 = sin(t * 2.1 + iPal.z * 5.0);
      shL = -0.15 - 0.45 * max(0.0, g1); elL = -0.6 - 0.75 * max(0.0, g1); abL = 0.1 + 0.15 * max(0.0, -g1);
      shR = -0.1 - 0.4 * max(0.0, g2); elR = -0.5 - 0.7 * max(0.0, g2); abR = 0.1 + 0.15 * max(0.0, -g2);
      hx = 0.03 * sin(t * 3.0 + iPal.z); hy += 0.08 * sin(t * 0.9 + iPal.z);
    } else if (v < 2.5) {
      float nd = max(0.0, sin(t * 3.4 + iPal.z)) * step(0.2, sin(t * 0.45 + iPal.z * 2.0));
      shL = 0.0; shR = 0.0; elL = -0.25; elR = -0.2; hx = 0.05 + 0.12 * nd; hy += 0.05 * sin(t * 0.6 + iPal.z);
      if (sin(t * 0.21 + iPal.z * 4.0) > 0.4) { shL = shR = -0.15; elL = elR = -1.45; abL = abR = 0.32; } // arms folded
    } else if (v < 3.5) {
      float b = sin(t * 15.0 + iPal.z);
      shL = -0.35; elL = -1.35; abL = 0.2; shR = -0.2 - 0.25 * max(0.0, sin(t * 2.0)); elR = -0.6; lean = -0.06 + 0.1 * max(0.0, sin(t * 0.9 + iPal.z));
      hx = -0.18 + 0.05 * b; dy = 0.008 * b;
    } else if (v < 4.5) {
      float h = 0.6 + 0.4 * sin(t * 9.0 + iPal.z);
      shR = -2.75; elR = -0.25 - 0.35 * h; abR = 0.25; shL = 0.02; elL = -0.25; hx = -0.08;
    } else if (v < 5.5) {
      shR = -0.35; elR = -2.35; abR = 0.55; shL = -0.1 - 0.3 * max(0.0, sin(t * 1.4 + iPal.z)); elL = -0.5 - 0.5 * max(0.0, sin(t * 1.4 + iPal.z));
      hy += 0.25 * sin(t * 0.3 + iPal.z); hx = 0.06;
    } else {
      float o = pedPulse(fract(t * 0.18 + iPal.z), 0.5, 0.2);
      shR = -0.55 - 0.75 * o; elR = -0.6 + 0.45 * o; abR = 0.1; shL = -0.4; elL = -1.2; abL = 0.15; lean = 0.03 + 0.05 * o;
    }
  } else if (pose < 3.5) {                // standing and chatting (weight shift, talking hands, looking around)
    float w = sin(t * 0.35 + iPal.z);
    thL = 0.04 * w; thR = -0.04 * w; knL = 0.06 + 0.07 * max(0.0, -w); knR = 0.06 + 0.07 * max(0.0, w); sx = 0.02 * w;
    float g1 = sin(t * 1.7 + iPal.z * 3.0), g2 = sin(t * 1.3 + iPal.z * 5.0);
    shL = -0.08 - 0.25 * max(0.0, g1); elL = -0.45 - 0.6 * max(0.0, g1); shR = 0.04 - 0.2 * max(0.0, g2); elR = -0.3 - 0.5 * max(0.0, g2);
    hy += 0.2 * sin(t * 0.5 + iPal.z * 2.0); hx = 0.04 * sin(t * 0.9 + iPal.z);
  } else if (pose < 4.5) {                // sitting on the lawn, leaning back on the hands
    thL = -1.45; thR = -1.25; knL = 0.3; knR = 0.95; dy = -0.79; lean = -0.38;
    shL = shR = 0.8; elL = elR = 0.05; abL = abR = 0.2; hx = 0.28 + 0.05 * sin(t * 0.3 + iPal.z);
    if (v > 0.5) {                        // hunched over a book / laptop on the grass
      thL = thR = -1.5; knL = knR = 1.25; lean = 0.18; dy = -0.8; shL = shR = -0.55; elL = elR = -0.75; abL = abR = 0.25; hx = 0.5 + 0.04 * sin(t * 0.25 + iPal.z);
    }
  } else if (pose < 6.5) {                // frisbee / football pair: 5 = thrower A (owns the disc/ball), 6 = partner B
    float u = fract((t + iPal.z) / 3.2);
    float m = pose < 5.5 ? u : fract(u + 0.5);
    float thr = pedPulse(m, 0.03, 0.05) , cat = pedPulse(m, 0.95, 0.05);
    shR = -0.25 - 1.0 * thr - 0.9 * cat; elR = -0.4 + 0.3 * thr; abR = 0.15 + 0.5 * thr;
    shL = -0.1 - 0.8 * cat; elL = -0.5;
    thL = -0.12 * cat; knL = 0.08 + 0.15 * cat; knR = 0.08; lean = 0.06 * cat - 0.05 * thr; twist = -0.35 * thr;
    if ((part > 12.5 && part < 13.5) || part > 17.5) {
      float w = u < 0.5 ? smoothstep(0.03, 0.45, u) : 1.0 - smoothstep(0.53, 0.95, u);
      vec3 sp = part > 17.5 ? pRZ(pRY(p, 1.5708), t * 14.0) : pRY(p, t * 19.0);
      p = sp + vec3(-0.25 * sin(3.14159 * w), 1.15 + 1.2 * sin(3.14159 * w), iAux.w * w);
      return;
    }
  } else if (pose < 7.5) {                // cornhole: alternating underhand tosses (iAux.w = turn offset)
    float u = fract((t + iPal.z) / 5.0 - iAux.w);
    float wnd = pedPulse(u, 0.06, 0.04), rel = pedPulse(u, 0.12, 0.035), mv = wnd + rel, w = sin(t * 0.35 + iPal.z);
    shR = 0.04 + 0.65 * wnd - 1.25 * rel; elR = -0.15 - 0.2 * wnd; abR = 0.08;
    shL = -0.15 - 0.2 * rel; elL = -0.5;
    thL = -0.22 * mv; knL = 0.08 + 0.3 * mv; knR = 0.1 + 0.2 * mv; lean = 0.04 + 0.16 * mv; sx = 0.015 * w; hx = 0.08;
  } else if (pose > 8.5 && pose < 9.5) {  // arguing: emphatic two-handed gestures, hands on hips now and then
    float g1 = sin(t * 3.3 + iPal.z * 3.0), g2 = sin(t * 2.5 + iPal.z * 5.0), w = sin(t * 0.5 + iPal.z);
    shL = -0.35 - 0.75 * max(0.0, g1); elL = -0.9 - 0.6 * max(0.0, g1); abL = 0.15 + 0.3 * max(0.0, -g1);
    shR = -0.35 - 0.85 * max(0.0, g2); elR = -0.8 - 0.7 * max(0.0, g2); abR = 0.15 + 0.35 * max(0.0, -g2);
    if (sin(t * 0.37 + iPal.z * 2.0) < -0.55) { shL = shR = 0.12; elL = elR = -1.55; abL = abR = 0.6; }
    lean = 0.07 + 0.06 * max(0.0, g1); hx = -0.04 + 0.07 * sin(t * 4.1 + iPal.z); hy += 0.12 * sin(t * 1.9 + iPal.z);
    thL = 0.05 * w; thR = -0.05 * w; knL = knR = 0.08; sx = 0.02 * w;
  } else if (pose > 9.5 && pose < 10.5) { // shove (v = 0..1 push)
    shL = shR = -0.25 - 1.15 * v; elL = elR = -1.1 + 0.95 * v; abL = abR = 0.12; lean = 0.04 + 0.2 * v; thL = -0.35 * v; knL = 0.08 + 0.25 * v; knR = 0.1;
  } else if (pose > 10.5 && pose < 11.5) { // pushed back a step (v = 0..1), arms out for balance
    lean = -0.04 - 0.24 * v; shL = shR = -0.2 - 0.6 * v; abL = abR = 0.25 + 0.7 * v; elL = elR = -0.3; thR = 0.35 * v; knR = 0.1 + 0.3 * v; knL = 0.1 + 0.15 * v; hx = -0.1 * v;
  } else if (pose > 11.5 && pose < 12.5) { // crouching to pick something up (v = 0..1)
    thL = -1.25 * v; thR = -0.95 * v; knL = 0.06 + 2.0 * v; knR = 0.06 + 1.7 * v; dy = -0.42 * v; lean = 0.55 * v;
    shL = -0.15 - 0.85 * v; shR = -0.15 - 1.1 * v + 0.2 * sin(t * 3.0 + iPal.z) * v; elL = elR = -0.3; abL = abR = 0.15; hx = 0.35 * v;
  } else if (pose > 12.5 && pose < 13.5) { // breaking it up: arms out between two people, looking from one to the other
    shL = shR = -1.05; abL = abR = 0.85; elL = elR = -0.25; lean = 0.04; hy += 0.55 * sin(t * 1.3 + iPal.z); knL = knR = 0.1;
  } else if (pose > 13.5 && pose < 14.5) { // hacky sack: inside-of-foot kicks (v = kick offset), eyes on the sack
    float u = fract((t + iPal.z) / 2.4 - v), k = pedPulse(u, 0.08, 0.06);
    thR = -0.75 * k; knR = 0.15 + 1.25 * k; lgR = -0.35 * k; thL = 0.05; knL = 0.18; dy = -0.02;
    shL = shR = -0.25; abL = abR = 0.35; elL = elR = -0.45; hx = 0.38; lean = 0.06;
  } else if (pose > 15.5 && pose < 16.5) { // skateboard: side-on stance, knees soft, arms out (CPU turns the head toward travel)
    lgL = 0.2; lgR = -0.2; thL = -0.05; thR = 0.05; knL = knR = 0.32 + 0.05 * sin(t * 1.3 + iPal.z); dy = -0.05;
    shL = 0.1; shR = -0.15; abL = abR = 0.42 + 0.08 * sin(t * 0.9 + iPal.z); elL = elR = -0.35; lean = 0.04;
  } else if (pose > 16.5 && pose < 17.5) { // e-scooter: one foot ahead on the deck, hands on the bar
    thL = -0.18; thR = 0.12; knL = 0.12; knR = 0.2; shL = shR = -0.85; elL = elR = -0.55; abL = abR = 0.1; lean = 0.06;
  } else {                                // at the grill: flipping with the right hand, plate in the left
    float w = sin(t * 0.4 + iPal.z);
    shR = -0.75 + 0.18 * sin(t * 2.6 + iPal.z); elR = -0.85 - 0.35 * max(0.0, sin(t * 1.3 + iPal.z)); abR = 0.1;
    shL = -0.45; elL = -1.25; abL = 0.15; hx = 0.3; lean = 0.08; sx = 0.015 * w; knL = 0.06 + 0.05 * max(0.0, w);
  }
  if (pose > 14.5 && pose < 15.5) { shR = -2.5 + 0.15 * sin(t * 2.0 + iPal.z); elR = -0.35; abR = 0.15; hx = -0.04; }
  if (pose > 17.5) { shL = -0.6; elL = -0.55; abL = 0.12; }
  if (phone > 0.5 && pose > 2.5 && pose < 3.5 && v > 4.5 && v < 5.5) phone = phone; else
  if (phone > 0.5) { shR = -0.45; elR = -1.25; abR = 0.05; hx = max(hx, 0.38); }
  if (umb > 0.5) { shR = -0.3; elR = -1.2; abR = 0.0; }
  vec3 q = p, m2 = n;
  if (part > 2.5 && part < 6.5) {         // legs: knee then hip
    bool left = part < 4.5;
    float th = left ? thL : thR, kn = left ? knL : knR;
    float lg = left ? lgL : lgR, hxp = left ? 0.09 : -0.09;
    if (part > 3.5 && part < 4.5 || part > 5.5) { q.y -= 0.5; q = pRX(q, kn); q.y += 0.5; m2 = pRX(m2, kn); }
    q.y -= 0.915; q.x -= hxp; q = pRZ(pRX(q, th), lg); q.y += 0.915; q.x += hxp; m2 = pRZ(pRX(m2, th), lg);
  }
  if ((part > 6.5 && part < 10.5) || (part > 10.5 && part < 11.5)) { // arms: elbow then shoulder
    bool left = part < 8.5;
    float sh = left ? shL : shR, el = left ? elL : elR, ab = left ? abL : -abR;
    if ((part > 7.5 && part < 8.5) || part > 9.5) { q.y -= 1.14; q.z += 0.01; q = pRX(q, el); q.y += 1.14; q.z -= 0.01; m2 = pRX(m2, el); }
    vec3 pv = vec3(left ? 0.19 : -0.19, 1.435, -0.01);
    q = pRX(pRZ(q - pv, ab), sh) + pv; m2 = pRX(pRZ(m2, ab), sh);
  }
  if ((part > 1.5 && part < 2.5) || (part > 13.5 && part < 14.5) || (part > 15.5 && part < 17.5)) { // head, long hair, cap, bun
    vec3 pv = vec3(0.0, 1.5, -0.01);
    q = pRY(pRX(q - pv, hx), hy) + pv; m2 = pRY(pRX(m2, hx), hy);
  }
  if (part > 0.5 && part < 17.5 && !(part > 2.5 && part < 6.5) && !(part > 12.5 && part < 13.5)) { // upper body lean + twist
    vec3 pv = vec3(0.0, 0.96, 0.0);
    q = pRY(pRX(q - pv, lean), twist) + pv; m2 = pRY(pRX(m2, lean), twist);
  }
  q.y += dy; q.x += sx;
  p = q; n = m2;
}
`;
const PED_PULSE = /* glsl */`
float pedPulse(float m, float c, float w) { float d = abs(m - c); d = min(d, 1.0 - d); return exp(-(d / w) * (d / w)); }
`;
const PED_COLOR = /* glsl */`
  {
    float k_ = iPal.x, b_ = iPal.y;
    float sk_ = fract(k_ * 1.37);
    vec3 skin_ = sk_ < 0.18 ? vec3(0.94, 0.76, 0.63) : sk_ < 0.36 ? vec3(0.86, 0.64, 0.5) : sk_ < 0.54 ? vec3(0.74, 0.52, 0.38) : sk_ < 0.7 ? vec3(0.57, 0.38, 0.26) : sk_ < 0.85 ? vec3(0.4, 0.26, 0.18) : vec3(0.9, 0.7, 0.55);
    float pk_ = fract(k_ * 7.13);
    vec3 pants_ = pk_ < 0.38 ? vec3(0.27, 0.34, 0.46) : pk_ < 0.5 ? vec3(0.18, 0.24, 0.38) : pk_ < 0.68 ? vec3(0.12) : pk_ < 0.8 ? vec3(0.7, 0.62, 0.47) : pk_ < 0.9 ? vec3(0.45) : vec3(0.33, 0.36, 0.27);
    float sh_ = fract(k_ * 3.71);
    vec3 shoes_ = sh_ < 0.45 ? vec3(0.93) : sh_ < 0.75 ? vec3(0.12) : sh_ < 0.88 ? vec3(0.58) : vec3(0.62, 0.47, 0.32);
    float hk_ = fract(k_ * 5.31);
    vec3 hair_ = hk_ < 0.4 ? vec3(0.09, 0.07, 0.06) : hk_ < 0.7 ? vec3(0.24, 0.15, 0.09) : hk_ < 0.85 ? vec3(0.45, 0.3, 0.17) : hk_ < 0.95 ? vec3(0.78, 0.63, 0.4) : vec3(0.52, 0.24, 0.12);
    float bk_ = fract(k_ * 11.7);
    vec3 pack_ = bk_ < 0.35 ? vec3(0.1) : bk_ < 0.55 ? vec3(0.14, 0.18, 0.32) : bk_ < 0.7 ? vec3(0.42) : bk_ < 0.85 ? vec3(0.48, 0.12, 0.14) : vec3(0.81, 0.72, 0.57);
    float uk_ = fract(k_ * 13.3);
    vec3 umb_ = uk_ < 0.4 ? vec3(0.08) : uk_ < 0.6 ? vec3(0.14, 0.18, 0.38) : uk_ < 0.8 ? vec3(0.62, 0.12, 0.12) : vec3(0.81, 0.69, 0.42);
    #ifdef USE_INSTANCING_COLOR
      vec3 top_ = instanceColor;
    #else
      vec3 top_ = vec3(0.3);
    #endif
    float gp_ = iGrk.z;
    bool shorts_ = pBit(b_, 3.0) > 0.5, tee_ = pBit(b_, 4.0) > 0.5;
    // cold / snow: everyone in long sleeves + trousers, winter jackets, some beanies, scarves and gloves
    float wSty_ = 0.0; bool cold_ = uCold > 0.5;
    if (cold_) {
      shorts_ = false; tee_ = false;
      float wk_ = fract(k_ * 17.9), ws_ = fract(k_ * 23.3);
      if (iGrk.y < 0.5) {
        vec3 j_ = wk_ < 0.22 ? vec3(0.1) : wk_ < 0.32 ? vec3(0.81, 0.72, 0.57) : wk_ < 0.43 ? vec3(0.14, 0.18, 0.32) : wk_ < 0.52 ? vec3(0.32, 0.35, 0.24)
          : wk_ < 0.6 ? vec3(0.45, 0.14, 0.17) : wk_ < 0.69 ? vec3(0.47) : wk_ < 0.76 ? vec3(0.64, 0.52, 0.38) : wk_ < 0.82 ? vec3(0.15, 0.3, 0.22)
          : wk_ < 0.87 ? vec3(0.22, 0.36, 0.6) : wk_ < 0.91 ? vec3(0.64, 0.14, 0.13) : wk_ < 0.95 ? vec3(0.86, 0.85, 0.82) : sqrt(top_);
        top_ = j_ * j_;
      }
      wSty_ = ws_ < 0.55 ? 1.0 : ws_ < 0.85 ? 2.0 : 3.0;          // puffer / hoodie / coat
      if (pk_ >= 0.68 && pk_ < 0.8 && gp_ < 0.5) pants_ = vec3(0.2, 0.2, 0.22);
    }
    vPC = vec4(position, aCat); vSty = wSty_;
    gp_ = iGrk.z;                  // Greek outfit pants: 1 khaki, 2 athletic, 3 black leggings, 4 jeans
    if (gp_ > 0.5) pants_ = gp_ < 1.5 ? vec3(0.72, 0.64, 0.48) : gp_ < 2.5 ? vec3(0.2, 0.22, 0.28) : gp_ < 3.5 ? vec3(0.07) : vec3(0.27, 0.34, 0.46);
    vec3 capC_ = uGrkCol[int(floor(iGrk.w / 16.0 + 0.001))];
    vec3 c_;
    float cat_ = aCat;
    vGrkOn = (cat_ > 10.5 && cat_ < 11.5 && iGrk.y > 0.5) ? 1.0 : 0.0;
    { float code_ = iGrk.x; float l0_ = mod(code_, 25.0) - 1.0, l1_ = mod(floor(code_ / 25.0), 25.0) - 1.0, l2_ = floor(code_ / 625.0) - 1.0;
      vGrk = vec4(l0_, l1_, l2_, l2_ >= 0.0 ? 3.0 : l1_ >= 0.0 ? 2.0 : 1.0); vLetCol = uGrkCol[int(mod(iGrk.w, 16.0) + 0.001)]; vGrkUv = aUv; }
    if (cat_ < 0.5) c_ = skin_ * skin_;
    else if (cat_ < 1.5) c_ = top_;
    else if (cat_ < 2.5) c_ = pants_ * pants_;
    else if (cat_ < 3.5) c_ = shoes_ * shoes_;
    else if (cat_ < 4.5) c_ = pack_ * pack_;
    else if (cat_ < 5.5) c_ = hair_ * hair_;
    else if (cat_ < 6.5) c_ = vec3(1.0);
    else if (cat_ < 7.5) c_ = umb_ * umb_;
    else if (cat_ < 8.5) c_ = shorts_ ? skin_ * skin_ : pants_ * pants_;
    else if (cat_ < 9.5) c_ = vec3(0.95, 0.45, 0.05);
    else if (cat_ < 10.5) c_ = tee_ ? skin_ * skin_ : top_;
    else if (cat_ < 11.5) c_ = top_;
    else if (cat_ < 12.5) c_ = capC_;
    else c_ = vec3(0.12, 0.03, 0.005);
    if (cold_) {
      float y_ = position.y; bool head_ = aPart > 1.5 && aPart < 2.5, arm_ = aPart > 6.5 && aPart < 10.5;
      float ak_ = fract(k_ * 41.3);
      vec3 acc_ = ak_ < 0.3 ? vec3(0.015) : ak_ < 0.5 ? vec3(0.62, 0.48, 0.28) : ak_ < 0.65 ? vec3(0.03, 0.04, 0.1) : ak_ < 0.78 ? vec3(0.25, 0.02, 0.03) : ak_ < 0.9 ? vec3(0.2) : vec3(0.7, 0.68, 0.62);
      if (head_ && y_ > 1.672 && cat_ < 5.5 && (cat_ < 0.5 || cat_ > 4.5) && fract(k_ * 29.7) < 0.5 && pBit(b_, 6.0) < 0.5) { c_ = acc_; vPC.w = 20.0; }
      if (arm_ && cat_ < 0.5 && fract(k_ * 31.3) < 0.45) { c_ = fract(k_ * 3.3) < 0.6 ? vec3(0.02) : acc_; vPC.w = 21.0; }
      if (cat_ < 0.5 && aPart > 0.5 && aPart < 2.5 && y_ < 1.5) {
        if (fract(k_ * 37.1) < 0.35) { c_ = fract(k_ * 9.1) < 0.5 ? acc_ : vec3(0.62, 0.48, 0.28); vPC.w = 22.0; }
        else if (y_ < 1.465 && wSty_ > 0.5) { c_ = top_ * 0.8; vPC.w = 23.0; }
      }
    }
    vColor = c_ * color;
  }
`;

// people walking through a door dissolve (screen-door dither, also in the shadow pass)
const PED_FADE = /* glsl */`
        if (vFade > 0.002) { float n_ = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (n_ < vFade) discard; }`;
const PED_GREEK_FRAG = /* glsl */`#include <color_fragment>
        { // close-range clothing detail from the rest-pose position (fades out by ~26 m)
          float dk_ = smoothstep(26.0, 5.0, length(vViewPosition));
          if (dk_ > 0.01) {
            vec3 po_ = vPC.xyz; float ct_ = vPC.w, s_ = 1.0;
            bool tp_ = (ct_ > 0.5 && ct_ < 1.5) || (ct_ > 9.5 && ct_ < 11.5);
            if (tp_ && vSty > 0.5) {
              bool torso_ = abs(po_.x) < 0.17;
              if (vSty < 1.5) {                                   // puffer: stitched baffles
                float b_ = fract(po_.y / 0.085 + 0.3);
                s_ *= 1.0 - 0.42 * (smoothstep(0.14, 0.0, b_) + smoothstep(0.86, 1.0, b_));
                s_ *= 0.94 + 0.16 * sin(b_ * 3.14159);
              } else if (vSty < 2.5) {                            // hoodie: kangaroo pocket, ribbed hem + cuffs
                if (torso_ && po_.z > 0.0 && po_.y < 1.14) { float e_ = min(abs(po_.y - 1.13), abs(abs(po_.x) - 0.115 - (1.13 - po_.y) * 0.25)); if (abs(po_.x) < 0.115 + (1.13 - po_.y) * 0.25 + 0.004) s_ *= 0.72 + 0.28 * smoothstep(0.0, 0.006, e_); }
                if (po_.y < 1.0 && torso_) s_ *= 0.86 + 0.1 * sin(po_.x * 900.0);
                if (torso_ && po_.z > 0.0 && po_.y > 1.24) s_ *= 0.75 + 0.25 * smoothstep(0.0, 0.004, abs(abs(po_.x) - 0.022 - (po_.y - 1.24) * 0.08) );
              } else {                                            // coat: buttons placket + pocket flaps
                if (torso_ && po_.z > 0.0) { s_ *= 0.7 + 0.3 * smoothstep(0.0, 0.004, abs(po_.x - 0.02)); if (abs(abs(po_.x) - 0.1) < 0.045) s_ *= 0.75 + 0.25 * smoothstep(0.0, 0.004, abs(po_.y - 1.06)); }
              }
              if (vSty < 1.5 || vSty > 2.5) { if (torso_ && po_.z > 0.0) { float z_ = abs(po_.x); s_ *= 0.45 + 0.55 * smoothstep(0.003, 0.007, z_); if (z_ < 0.003) s_ *= 2.6; } }
              if (torso_) s_ *= 0.8 + 0.2 * smoothstep(0.0, 0.006, abs(po_.y - 0.975));       // hem line
              s_ *= 0.9 + 0.1 * smoothstep(0.0, 0.05, abs(po_.y - 1.1) + 0.02 * sin(po_.x * 60.0)); // waist crease
            }
            if (tp_) s_ *= 1.0 - 0.1 * (0.5 + 0.5 * sin(po_.y * 210.0 + po_.x * 40.0)) * exp(-pSq2((po_.y - 1.12) / 0.06, 2.0)) * step(0.17, abs(po_.x)); // elbow folds
            if ((ct_ > 1.5 && ct_ < 2.5) || (ct_ > 7.5 && ct_ < 8.5)) {
              s_ *= 0.8 + 0.2 * smoothstep(0.0, 0.004, abs(po_.z + 0.005));                    // side seam
              s_ *= 1.0 - 0.16 * (0.5 + 0.5 * sin(po_.y * 190.0 + po_.x * 30.0)) * (exp(-pSq2((po_.y - 0.5) / 0.07, 2.0)) + exp(-pSq2((po_.y - 0.13) / 0.05, 2.0)));  // knee + ankle folds
              if (po_.y > 0.8 && po_.z > 0.0) s_ *= 0.78 + 0.22 * smoothstep(0.0, 0.004, abs(abs(po_.x) - 0.11 - (po_.y - 0.8) * 0.25));  // front pockets
              s_ *= 0.82 + 0.18 * smoothstep(0.0, 0.005, abs(po_.y - 0.1));                    // hem
            }
            if (ct_ > 2.5 && ct_ < 3.5) {                         // shoes: sole + laces
              if (po_.y < 0.024) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33)) > 0.3 ? 0.08 : 0.75), dk_);
              else if (po_.z > 0.05 && po_.y > 0.05) s_ *= 0.7 + 0.3 * step(0.45, fract(po_.z * 55.0));
            }
            if (ct_ > 4.5 && ct_ < 5.5) s_ *= 0.86 + 0.2 * sin(po_.x * 520.0 + sin(po_.y * 60.0) * 3.0) * sin(po_.z * 430.0 + po_.y * 80.0);  // hair strands
            if (ct_ > 19.5 && ct_ < 20.5) { s_ *= 0.86 + 0.14 * sin(atan(po_.x, po_.z + 0.01) * 44.0); if (po_.y < 1.69) s_ *= 0.82; }      // knit beanie ribs + cuff
            if (ct_ > 21.5 && ct_ < 22.5) s_ *= 0.85 + 0.15 * sin(po_.y * 500.0);                // scarf weave
            diffuseColor.rgb *= mix(1.0, s_, dk_);
          }
        }
        if (vGrkOn > 0.5) {                // Greek letters across the chest panel (panel ~0.2 m x 0.13 m)
          float n_ = vGrk.w, cell_ = clamp(floor(vGrkUv.x * n_), 0.0, n_ - 1.0);
          float idx_ = cell_ < 0.5 ? vGrk.x : (cell_ < 1.5 ? vGrk.y : vGrk.z);
          float hh_ = min(0.95, 0.2 / n_ * 1.2 / 0.13);
          vec2 lu_ = vec2(fract(vGrkUv.x * n_), (vGrkUv.y - 0.5) / hh_ + 0.5);
          if (idx_ >= 0.0 && lu_.y > 0.0 && lu_.y < 1.0) {
            vec2 g_ = vec2((mod(idx_, 8.0) + 0.08 + 0.84 * lu_.x) / 8.0, 1.0 - (floor(idx_ / 8.0) + 1.0 - (0.04 + 0.92 * lu_.y)) / 3.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vLetCol, texture2D(tGreek, g_).a);
          }
        }`;
const GREEK_ABC = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ';
const GREEK_NAMES = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'omicron', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega'];
const GREEK_COLS = ['#f4f4f2', '#151515', '#1b2a4a', '#2a52be', '#8fb8de', '#6d1a2a', '#b22222', '#2e8b3e', '#1f4d2b', '#5b2a86', '#d4a62a', '#cfb991', '#f2a7c3', '#9a9da1', '#efe6d2', '#d2691e'];
function greekAtlas() { // 8 x 3 grid of white Greek capitals on transparent
  const c = document.createElement('canvas'); c.width = 512; c.height = 192;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 192); g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 54px "Times New Roman", Georgia, serif';
  for (let i = 0; i < 24; i++) g.fillText(GREEK_ABC[i], (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 35);
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}
export function crowdMaterials(ctx, uUmb, uCold = { value: 0 }) {
  const U = { uTime: ctx.uniforms.uTime, uUmb, uCold, tGreek: { value: greekAtlas() }, uGrkCol: { value: GREEK_COLS.map((h) => new THREE.Color(h)) } };
  const glsl = PED_PULSE + PED_GLSL;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  m.customProgramCacheKey = () => 'ped-crowd-v5';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + glsl)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 pA_ = position; pedAnim(pA_, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = pA_; vFade = pFade();')
      .replace('#include <common>', '#include <common>\nattribute vec4 iGrk; attribute vec2 aUv; uniform vec3 uGrkCol[16];\nvarying vec4 vGrk; varying vec3 vLetCol; varying vec2 vGrkUv; varying float vGrkOn; varying float vFade; varying vec4 vPC; varying float vSty;')
      .replace('#include <color_vertex>', PED_COLOR);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nfloat pSq2(float x, float e) { return x * x; }\nuniform sampler2D tGreek; varying vec4 vGrk; varying vec3 vLetCol; varying vec2 vGrkUv; varying float vGrkOn; varying float vFade; varying vec4 vPC; varying float vSty;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + PED_FADE)
      .replace('#include <color_fragment>', PED_GREEK_FRAG);
  };
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.customProgramCacheKey = () => 'ped-crowd-depth-v5';
  d.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + glsl + '\nvarying float vFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n { vec3 n_ = vec3(0.0, 1.0, 0.0); pedAnim(transformed, n_); vFade = pFade(); }');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + PED_FADE);
  };
  return { m, d };
}

const PED_TOPS = ['#cfb991', '#cfb991', '#1c1c1c', '#1c1c1c', '#1c1c1c', '#8a8d90', '#8a8d90', '#e6e4df', '#f2f2f0', '#2a3550', '#5a1f24', '#2f4a36',
  '#b5651d', '#6b7f99', '#c28e0e', '#7a2e3a', '#3d5a80', '#d8d2c4', '#4a4a4f', '#9c2f2f', '#556b2f', '#e0c068'];
const _pedFr = new THREE.Frustum(), _pedPM = new THREE.Matrix4(), _pedSph = new THREE.Sphere(new THREE.Vector3(), 1.3);

function buildCrowd(ctx, parent, helpers, o) {
  const { data, quality } = ctx;
  const { hi, detail, pathY } = o;
  const med = detail === 'med';
  const { inBuilding, onAnyWay, nearestSeg } = helpers;
  const NEAR_D = 60, LOD_D = 42, CLOSE_D = 7.5, MID_D = hi ? 24 : 15;                   // near mesh inside 60 m (face detail inside 30 m, sculpted close mesh inside 7.5 m)
  const RMAX = hi ? 200 : med ? 150 : 100;                        // nothing drawn beyond this
  const NEAR_CAP = hi ? 80 : med ? 50 : 24, FAR_CAP = hi ? 100 : med ? 60 : 30, TOTAL_CAP = hi ? 180 : med ? 110 : 50;
  const CLOSE_CAP = hi ? 8 : med ? 5 : 3, MID_CAP = hi ? 36 : med ? 16 : 6;
  const POOL = hi ? 560 : med ? 336 : 157;                        // walkers kept around the player
  const RECYCLE = Math.min(220, RMAX + 20);                  // nobody is kept beyond what can be drawn
  let closeR = CLOSE_D, midR = MID_D, camX = 0, camZ = 0, camLow = true;
  const uUmb = { value: 0 };
  const uCold = { value: 0 };
  const { m: mat, d: depthMat } = crowdMaterials(ctx, uUmb, uCold);
  const DYN = THREE.DynamicDrawUsage;
  const mkMesh = (geo, cap, name, shadow) => {
    const iPal = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DYN);
    const iAux = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DYN);
    const iGrk = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DYN);
    geo.setAttribute('iPal', iPal); geo.setAttribute('iAux', iAux); geo.setAttribute('iGrk', iGrk);
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(DYN);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(DYN);
    mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true;
    if (shadow) mesh.customDepthMaterial = depthMat;
    parent.add(mesh);
    return { mesh, iPal, iAux, iGrk, M: mesh.instanceMatrix.array, C: mesh.instanceColor.array, PA: iPal.array, AX: iAux.array, GK: iGrk.array, k: 0, cap };
  };
  const near = mkMesh(pedestrianGeometryClose(hi ? 0.25 : 0.2), NEAR_CAP, 'pedestrians', hi && !!quality.shadows);
  const far = mkMesh(hi ? pedestrianGeometryClose(0.12) : pedestrianGeometryFar(), FAR_CAP, 'pedestrians_far', false);
  const mid = mkMesh(pedestrianGeometryClose(0.45), MID_CAP, 'pedestrians_mid', hi && !!quality.shadows);
  const close = mkMesh(pedestrianGeometryClose(), CLOSE_CAP, 'pedestrians_close', !!quality.shadows);
  // the sculpted close-up people (7.5 m) are always inside the near shadow cascade: leave them out of the far one
  close.mesh.onBeforeShadow = () => { if (SHADOW_PASS.cascade) close.mesh.count = 0; };
  close.mesh.onAfterShadow = () => { close.mesh.count = close.k; };
  const triNear = near.mesh.geometry.index.count / 3, triFar = far.mesh.geometry.index.count / 3, triClose = close.mesh.geometry.index.count / 3;

  // ---- where people are: hotspots (malls, Union, WALC, Lawson, ...) and the State St sidewalks
  const hot = [];
  for (const [k, wgt] of [['purdueMall', 1.4], ['memorialUnion', 1.4], ['bellTower', 1.1], ['engineeringFountain', 1.2], ['johnPurdueStatue', 1], ['loebFountain', 1], ['stewart', 1.1], ['hovde', 0.9], ['elliott', 0.9], ['purdueMemorialFountain', 1]]) {
    const l = data.landmarks && data.landmarks[k]; if (l) hot.push(l.x, l.z, wgt);
  }
  const HOT_RE = /Wilmeth|WALC|Lawson|Beering|Physics|Armstrong Hall|Stewart Center|Memorial Union|Krannert|Hicks|Electrical Engineering|Mathematical Sciences|Neil Armstrong|Hall of Music|Recitation|Felix Haas|Chaney|Corec|France A. C/i;
  for (const b of data.buildings) {
    if (!b.n || !HOT_RE.test(b.n) || hot.length > 120) continue;
    let cx = 0, cz = 0; for (let i = 0; i < b.p.length; i += 2) { cx += b.p[i]; cz += b.p[i + 1]; }
    hot.push(cx / (b.p.length / 2), cz / (b.p.length / 2), /Wilmeth|WALC|Lawson/i.test(b.n) ? 1.3 : 1);
  }
  const MALL_RE = /^(Memorial Mall|Purdue Mall|Centennial Mall|Stadium Mall)$/;
  for (const a of data.areas) if (MALL_RE.test(a.n || '')) {
    let cx = 0, cz = 0; for (let i = 0; i < a.p.length; i += 2) { cx += a.p[i]; cz += a.p[i + 1]; }
    hot.push(cx / (a.p.length / 2), cz / (a.p.length / 2), 1.2);
  }
  const stateP = [];
  for (const r of data.roads) {
    if (!r.n || !/State St/i.test(r.n)) continue;
    for (let i = 0; i < r.p.length; i += 2) if (hypot(r.p[i], r.p[i + 1]) < 1600) stateP.push(r.p[i], r.p[i + 1]);
  }
  const busyAt = (x, z) => {
    let b = 0.1 * Math.exp(-hypot(x, z + 80) / 700);
    for (let i = 0; i < hot.length; i += 3) b = Math.max(b, hot[i + 2] * Math.exp(-hypot(x - hot[i], z - hot[i + 1]) / 110));
    for (let i = 0; i < stateP.length; i += 2) if (Math.abs(x - stateP[i]) < 40 && Math.abs(z - stateP[i + 1]) < 40) { b = Math.max(b, 0.9); break; }
    return b;
  };

  // ---- footway graph (js/world/life_paths.js): walkers only ever move along unblocked edges
  const FG = buildFootGraph(data, helpers);
  const paths = FG.edges;
  const NX = FG.NX, NZ = FG.NZ;

  // ---- destinations: building doors, benches, lawn spots, the stadium / arena on event days
  const places = [], placeGrid = new Grid(80);
  const addPlace = (pl) => { pl.i = places.length; places.push(pl); placeGrid.add(pl.x, pl.z, pl); return pl; };
  const DINING_RE = /Dining Court|Windsor Halls|Earhart Hall|Hillenbrand Hall|Purdue Student Union/i;
  const doorNodes = new Set();
  for (const d of o.doors || []) {
    const nx = Math.sin(d.ry), nz = Math.cos(d.ry), dx = d.x + nx * 0.45, dz = d.z + nz * 0.45;
    const n0 = FG.nearestNode(dx, dz, 9, (n) => FG.lineFree(NX[n], NZ[n], dx, dz, 0.2, 0.35));
    if (n0 < 0) continue;
    let node = n0, edge = null;
    if (hypot(NX[n0] - dx, NZ[n0] - dz) > 0.6) { edge = FG.addLeaf(n0, dx, dz, 'door', null, 0.35); if (!edge) continue; node = edge.b; }
    doorNodes.add(n0);
    const pl = addPlace({ kind: 'door', node, edge, x: dx, z: dz, ry: d.ry, b: d.b || null, dining: DINING_RE.test(d.b || ''), w: 0.4 + busyAt(dx, dz) * (d.k === 'univ' ? 1 : 0.6) });
    if (edge) edge.info = pl;
  }
  // footway dead ends that stop at a wall are entrances too (dorms, apartments, smaller buildings)
  {
    const deg = FG.deg();
    for (const e of paths) {
      if (e.blocked || e.leaf) continue;
      for (const end of [0, 1]) {
        const n = end ? e.b : e.a; if (deg[n] !== 1 || doorNodes.has(n)) continue;
        const v = end ? e.nv - 1 : 0, pv = end ? e.nv - 2 : 1;
        const x = e.p[2 * v], z = e.p[2 * v + 1], ux = x - e.p[2 * pv], uz = z - e.p[2 * pv + 1], ul = hypot(ux, uz) || 1;
        let f = null;
        for (const dd of [0.8, 1.6, 3]) if (!f) f = FG.inBld(x + ux / ul * dd, z + uz / ul * dd);
        if (!f) for (let k = 0; k < 8 && !f; k++) f = FG.inBld(x + Math.cos(k * 0.785) * 2.2, z + Math.sin(k * 0.785) * 2.2);
        if (!f || f.lm) continue;
        doorNodes.add(n);
        addPlace({ kind: 'door', node: n, edge: null, x, z, ry: Math.atan2(-ux, -uz), b: f.n || null, dining: DINING_RE.test(f.n || ''), w: 0.25 + busyAt(x, z) * 0.6 });
      }
    }
  }
  // benches: even-indexed ones keep a resident sitter (static, below), the others are destinations
  const BEN = data.benches || [];
  const benchRy = (bx, bz) => {
    const ns = nearestSeg(bx, bz, 10, (s) => !s.veh);
    let ry = ns ? -Math.atan2(ns.s.dz, ns.s.dx) : hash2(bx, bz) * 6.28;
    if (ns) { const fx = bx - ns.qx, fz = bz - ns.qz; if (fx * Math.sin(ry) + fz * Math.cos(ry) < 0) ry += Math.PI; }
    return ry;
  };
  for (let i = 0; i < BEN.length; i += 2) {
    if ((i / 2) % 2 === 0) continue;
    const bx = BEN[i], bz = BEN[i + 1], ry = benchRy(bx, bz), sit = ry + Math.PI;
    const fx = bx + Math.sin(sit) * 0.8, fz = bz + Math.cos(sit) * 0.8;
    if (!FG.free(fx, fz)) continue;
    const n0 = FG.nearestNode(fx, fz, 14, (n) => FG.lineFree(NX[n], NZ[n], fx, fz, 0.2, 0));
    if (n0 < 0) continue;
    const edge = hypot(NX[n0] - fx, NZ[n0] - fz) > 0.6 ? FG.addLeaf(n0, fx, fz, 'bench') : null;
    if (hypot(NX[n0] - fx, NZ[n0] - fz) > 0.6 && !edge) continue;
    const pl = addPlace({ kind: 'bench', node: edge ? edge.b : n0, edge, x: fx, z: fz, seatX: bx, seatZ: bz, ry: sit, taken: null, w: 0.7 });
    if (edge) edge.info = pl;
  }
  // malls: lawn spots for sitting / studying, also the play areas used by life_social.js
  const lawnAreas = [];
  for (const a of data.areas) {
    if (!MALL_RE.test(a.n || '')) continue;
    const ring = cleanRing(a.p); if (ring.length < 6) continue;
    const bb = bbox(ring);
    lawnAreas.push({ name: a.n, ring, holes: a.holes || null, bb, cx: (bb[0] + bb[2]) / 2, cz: (bb[1] + bb[3]) / 2, r: hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2, games: null });
  }
  const lawnOK = (L, x, z) => pointInPoly(x, z, L.ring, L.holes) && !onAnyWay(x, z, 1.2) && FG.free(x, z);
  const lawnSpot = (L, clear) => {
    for (let i = 0; i < 60; i++) {
      const x = L.bb[0] + Math.random() * (L.bb[2] - L.bb[0]), z = L.bb[1] + Math.random() * (L.bb[3] - L.bb[1]);
      if (!lawnOK(L, x, z)) continue;
      let ok = true; for (let k = 0; k < 6 && ok; k++) ok = lawnOK(L, x + Math.cos(k * 1.047) * clear, z + Math.sin(k * 1.047) * clear);
      if (ok) return [x, z];
    }
    return null;
  };
  {
    const pr2 = rng(0.4242);
    for (const L of lawnAreas) {
      const n = Math.min(hi ? 14 : 8, Math.ceil(L.r / 12));
      for (let k = 0, tries = 0; k < n && tries < 80; tries++) {
        const x = L.bb[0] + pr2() * (L.bb[2] - L.bb[0]), z = L.bb[1] + pr2() * (L.bb[3] - L.bb[1]);
        if (!lawnOK(L, x, z) || onAnyWay(x, z, 2.5)) continue;
        const n0 = FG.nearestNode(x, z, 30, (m) => FG.lineFree(NX[m], NZ[m], x, z, 0.2, 0));
        if (n0 < 0) continue;
        const edge = FG.addLeaf(n0, x, z, 'lawn'); if (!edge) continue;
        edge.info = addPlace({ kind: 'lawn', node: edge.b, edge, x, z, L, taken: null, w: 0.6 });
        k++;
      }
    }
  }
  // Ross–Ade (football Saturdays, Sep–Nov) and Mackey (basketball evenings, Nov–Mar): walks around the venue
  for (const key of ['rossAde', 'mackey']) {
    const lm = data.landmarks && data.landmarks[key]; if (!lm || !lm.p) continue;
    const ring = lm.p, bb = bbox(ring);
    const seen = new Set();
    for (let x = bb[0] - 30; x <= bb[2] + 30; x += 18) for (let z = bb[1] - 30; z <= bb[3] + 30; z += 18) {
      const n = FG.nearestNode(x, z, 10); if (n < 0 || seen.has(n)) continue;
      if (pointInPoly(NX[n], NZ[n], ring)) continue;
      let d = 1e9; for (let i = 0; i < ring.length; i += 2) { const j = (i + 2) % ring.length; d = Math.min(d, segDist2(NX[n], NZ[n], ring[i], ring[i + 1], ring[j], ring[j + 1])); }
      if (d > 30 * 30) continue;
      seen.add(n); addPlace({ kind: 'event', node: n, edge: null, x: NX[n], z: NZ[n], which: key, w: 1 });
    }
  }
  FG.rebuild();
  for (const e of paths) e.busy = busyAt(e.mx, e.mz);

  // ---- spawn candidates (edge midpoints) around the player
  const PG = 80, pgrid = new Map();
  paths.forEach((pa, pi) => { if (pa.leaf && pa.leaf !== 'door') return; const k = Math.floor(pa.mx / PG) * 100003 + Math.floor(pa.mz / PG); let l = pgrid.get(k); if (!l) pgrid.set(k, (l = [])); l.push(pi); });
  const candI = new Int32Array(paths.length), candW = new Float32Array(paths.length);
  let candN = 0, candSum = 0, candX = 1e9, candZ = 1e9;
  const buildCand = (px, pz) => {
    candN = 0; candSum = 0; candX = px; candZ = pz;
    const R = RECYCLE, g0x = Math.floor((px - R) / PG), g1x = Math.floor((px + R) / PG), g0z = Math.floor((pz - R) / PG), g1z = Math.floor((pz + R) / PG);
    for (let gx = g0x; gx <= g1x; gx++) for (let gz = g0z; gz <= g1z; gz++) {
      const l = pgrid.get(gx * 100003 + gz); if (!l) continue;
      for (const pi of l) {
        const pa = paths[pi]; if (pa.blocked) continue;
        const d = hypot(pa.mx - px, pa.mz - pz); if (d > R) continue;
        const len = pa.leaf ? 6 : Math.min(pa.L, 120);
        candSum += len * (0.06 + pa.busy * pa.busy) * Math.pow(18 / Math.max(18, d), 2.2);   // ~uniform in r (plus near bias), not in area
        candI[candN] = pi; candW[candN] = candSum; candN++;
      }
    }
  };
  const pickCand = (r) => { let lo2 = 0, hi2 = candN - 1; const x = r * candSum; while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (candW[m] < x) lo2 = m + 1; else hi2 = m; } return paths[candI[lo2]]; };

  // ---- agents
  const WALK = 0, BENCH = 1, STAND = 2, LAWN = 3, FRIS = 4, WAIT = 5, DOOR = 6, SOC = 8;
  const MOVE = 0, SIT = 1, CHAT = 2;                              // walker states (a.st)
  const cal0 = pedCalendar();
  const pr = rng(0.777);
  const agents = [];
  const tmp = new THREE.Color();
  const mk = (type, pose, bitsP) => {
    tmp.set(PED_TOPS[Math.floor(pr() * PED_TOPS.length)]);
    const longH = pr() < 0.4;
    let bits = 0;
    if (pr() < bitsP.phone) bits |= 1;
    if (pr() < 0.55) bits |= 2;
    if (longH) bits |= 4;
    if (pr() < (cal0.warm ? 0.35 : 0.03)) bits |= 8;
    if (pr() < (cal0.warm ? 0.5 : 0.1)) bits |= 16;
    if (pr() < bitsP.pack) bits |= 32;
    const a = {
      type, pose, act: pr(), on: false, seen: false, x: 0, z: 0, y: 0, ry: 0, ryS: 0, head: 0, inView: false,
      h: (0.91 + pr() * 0.16) * (longH ? 0.96 : 1), g: 0.88 + pr() * 0.28, r: tmp.r, gC: tmp.g, b: tmp.b,
      key: pr(), bits, ph0: pr() * 6.283, freq: 0, D: 0, pushX: 0, pushZ: 0, lodAcc: 0, dist: 0, li: agents.length,
      c: null, s: 0, dir: 1, seg: 0, speed: 0, lat: 0, av: 0, slow: 1, hidden: 0, leader: null, ds: 0, dl: 0,
      gCode: 0, gStyle: 0, gPants: 0, gCol: 0, fade: 0, st: MOVE, route: null, ri: 0, dest: null, grp: null, slot: 0,
      blend: 0, bx: 0, bz: 0, latS: 0, talk: false, frozen: false, bad: false, travel: 0, ry0: 0, sitT: 0, chatT: 0, cl: null,
    };
    (mk.into || agents).push(a);
    return a;
  };
  const P = { x: 0, z: 0, dx: 0, dz: 1 };
  const placeOnPath = (a, s, lat) => {
    const pa = a.c, cum = pa.cum, pp = pa.p;
    if (pa.sA && s < pa.sA) s = pa.sA;
    if (pa.sB && s > pa.L - pa.sB) s = pa.L - pa.sB;
    let sg = Math.min(a.seg, pa.nv - 2);
    while (sg < pa.nv - 2 && s > cum[sg + 1]) sg++;
    while (sg > 0 && s < cum[sg]) sg--;
    a.seg = sg;
    const ax = pp[2 * sg], az = pp[2 * sg + 1], bx = pp[2 * sg + 2], bz = pp[2 * sg + 3];
    const sl = cum[sg + 1] - cum[sg] || 1, t = Math.max(0, Math.min(1, (s - cum[sg]) / sl));
    const dx = (bx - ax) / sl * a.dir, dz = (bz - az) / sl * a.dir;
    // keep inside the edge's safe walkway (latL = right of a->b travel)
    const posMax = a.dir > 0 ? pa.latL : pa.latR, negMax = a.dir > 0 ? pa.latR : pa.latL;
    // weave round posts / trunks on the walkway
    if (pa.obs) {
      const ob = pa.obs;
      for (let i = 0; i < ob.length; i += 3) {
        const r = ob[i + 2], ds = Math.abs(s - ob[i]), win = r + 1.1;
        if (ds > win) continue;
        const ol = ob[i + 1] * a.dir, c = r + 0.32;
        if (Math.abs(lat - ol) >= c) continue;
        let tg = lat >= ol ? ol + c : ol - c;
        if (tg > posMax || tg < -negMax) tg = lat >= ol ? ol - c : ol + c;
        const w = ds < r + 0.35 ? 1 : 1 - (ds - r - 0.35) / (win - r - 0.35), ws = w * w * (3 - 2 * w);
        lat += (tg - lat) * ws;
      }
    }
    lat = lat > posMax ? posMax : lat < -negMax ? -negMax : lat;
    // junction ends: the clear width right at the node (building corners) blends in over the last 1.2 m
    if (pa.ends) {
      const E = pa.ends, dA = s, dB = pa.L - s;
      if (dA < 1.2) { const mx = a.dir > 0 ? (lat >= 0 ? E[0] : E[1]) : (lat >= 0 ? E[1] : E[0]), cap = mx + (Math.max(posMax, negMax) - mx) * Math.max(0, dA) / 1.2; if (Math.abs(lat) > cap) lat = Math.sign(lat) * cap; }
      if (dB < 1.2) { const mx = a.dir > 0 ? (lat >= 0 ? E[2] : E[3]) : (lat >= 0 ? E[3] : E[2]), cap = mx + (Math.max(posMax, negMax) - mx) * Math.max(0, dB) / 1.2; if (Math.abs(lat) > cap) lat = Math.sign(lat) * cap; }
    }
    if (pa.tA && s < pa.tA) lat *= Math.max(0, s) / pa.tA;
    if (pa.tB && pa.L - s < pa.tB) lat *= Math.max(0, pa.L - s) / pa.tB;
    P.dx = dx; P.dz = dz;
    P.x = ax + (bx - ax) * t - dz * lat; P.z = az + (bz - az) * t + dx * lat;
  };
  const laneFor = (pa) => 0.2 + Math.random() * Math.max(0.05, Math.min(pa.hw - 0.55, 1.4));
  let camOK = false, camFX = 0, camFZ = -1, camPX = 0, camPZ = 0;
  const visibleAt = (x, z) => { if (!camOK) return false; _pedSph.center.set(x, pathY + 0.9, z); return _pedFr.intersectsSphere(_pedSph); };
  const nodeAhead = (a) => (a.dir > 0 ? a.c.b : a.c.a);

  // ---- routing
  let cal = cal0, hourNow = 12, weatherNow = 'clear';
  const mealTime = (h) => (h >= 7 && h < 9.3) || (h >= 11 && h < 13.6) || (h >= 17 && h < 19.6);
  const eventOn = (which) => {
    const d = new Date(), m = +pedMonFmt.format(d), wd = pedDowFmt.format(d);
    if (which === 'rossAde') return wd === 'Sat' && m >= 9 && m <= 11 && hourNow >= 9 && hourNow < 17;
    return (m >= 11 || m <= 3) && (wd === 'Tue' || wd === 'Wed' || wd === 'Thu' || wd === 'Sat') && hourNow >= 17 && hourNow < 21.5;
  };
  const evCache = { t: -1, rossAde: false, mackey: false };
  const pickBuf = [];
  const pickDest = (a, x, z) => {
    const solo = !a.grp, wet = weatherNow === 'rain' || weatherNow === 'storm' || weatherNow === 'snow';
    const day = hourNow >= 7 && hourNow < 21.5, meal = mealTime(hourNow);
    const benchOK = solo && day && !wet, lawnOK2 = (solo || a.grp.length <= 3) && cal.warm && !wet && hourNow >= 9 && hourNow < 19;
    pickBuf.length = 0; let sum = 0;
    placeGrid.query(x, z, 300, (pl) => {
      const d = hypot(pl.x - x, pl.z - z); if (d < 30 || d > 300) return;
      if (pl.edge && pl.edge.blocked) return;
      let w = pl.w;
      if (pl.kind === 'door') { if (pl.dining) w *= meal ? 6 : 0.6; }
      else if (pl.kind === 'bench') w = benchOK && !pl.taken ? w : 0;
      else if (pl.kind === 'lawn') w = lawnOK2 && !pl.taken ? w : 0;
      else if (pl.kind === 'event') w = evCache[pl.which] ? 9 : 0;
      if (w <= 0) return;
      w *= d < 70 ? 0.6 : 1;
      sum += w; pickBuf.push(pl, sum);
    });
    if (!pickBuf.length) return null;
    const r = Math.random() * sum;
    for (let i = 1; i < pickBuf.length; i += 2) if (pickBuf[i] >= r) return pickBuf[i - 1];
    return pickBuf[pickBuf.length - 2];
  };
  const planRoute = (a) => {
    for (let tr = 0; tr < 2; tr++) {
      const pl = pickDest(a, a.x || a.c.mx, a.z || a.c.mz);
      if (!pl) break;
      const r = FG.route(nodeAhead(a), pl.node, 6000);
      if (r) { a.route = r; a.ri = 0; a.dest = pl; return true; }
    }
    a.route = null; a.dest = null;
    return false;
  };
  const wanderBuf = [];
  const wander = (a) => {                                          // no destination: pick a next edge at the node
    const n = nodeAhead(a); wanderBuf.length = 0; let sum = 0;
    FG.adj(n, (e) => { if (e === a.c || e.leaf || e.blocked) return; sum += 0.2 + e.busy; wanderBuf.push(e, sum); });
    if (!wanderBuf.length) return false;
    const r = Math.random() * sum;
    let e = wanderBuf[wanderBuf.length - 2];
    for (let i = 1; i < wanderBuf.length; i += 2) if (wanderBuf[i] >= r) { e = wanderBuf[i - 1]; break; }
    a.route = Int32Array.of(e.id, e.a === n ? 1 : -1); a.ri = 0; a.dest = null;
    return true;
  };
  const nextEdge = (a) => {
    if (!a.route || a.ri >= a.route.length) return false;
    const e = paths[a.route[a.ri]];
    if (e.blocked) { a.route = null; return false; }
    a.dir = a.route[a.ri + 1]; a.ri += 2; a.c = e; a.seg = a.dir > 0 ? 0 : e.nv - 2;
    return true;
  };
  // advance along the route; true when it ran out at the end of an edge
  const follow = (a, d) => {
    a.s += a.dir * d;
    for (let guard = 0; (a.s > a.c.L || a.s < 0) && guard < 8; guard++) {
      const over = a.s > a.c.L ? a.s - a.c.L : -a.s;
      if (!nextEdge(a)) { a.s = a.s > a.c.L ? a.c.L : a.s < 0 ? 0 : a.s; return true; }
      a.s = a.dir > 0 ? over : a.c.L - over;
    }
    return false;
  };
  const freePlace = (a) => { if (a.seat) { a.seat.taken = null; a.seat = null; } };
  const beginBlend = (a) => { a.bx = a.x; a.bz = a.z; a.blend = 1; };
  // arrived at the end of the route (a node)
  const arrive = (a) => {
    const pl = a.dest;
    a.dest = null; a.route = null;
    if (pl && pl.kind === 'door') { a.hidden = 6 + Math.random() * 40; a.fade = 0; return; }     // went inside
    if (pl && (pl.kind === 'bench' || pl.kind === 'lawn') && !pl.taken) {
      pl.taken = a; a.seat = pl; a.st = SIT; beginBlend(a);
      a.sitT = (pl.kind === 'bench' ? 20 : 40) + Math.random() * 70;
      a.sitPose = pl.kind === 'bench' ? 2 : 4;
      const r = Math.random(); a.sitD = pl.kind === 'bench' ? (r < 0.25 ? 1 : r < 0.6 ? 2 : 0) : (r < 0.5 ? 1 : 0);
      return;
    }
    if (!planRoute(a) && !wander(a)) { a.dir = -a.dir; a.route = null; }
    else nextEdge(a);
  };
  // put a walker somewhere busy near the player, out of sight when possible (no pop-in); doors are favoured
  const spawnNear = (a, px, pz, anywhere = false, maxD = RECYCLE) => {
    if (!candN) return false;
    for (let tr = 0; tr < 8; tr++) {
      const pa = pickCand(Math.random());
      if (pa.leaf === 'door') { a.s = pa.L - 0.05; a.dir = -1; a.fade = 1; }                 // stepping out of a door
      else { a.s = Math.random() * pa.L; a.dir = Math.random() < 0.5 ? 1 : -1; a.fade = 0; }
      a.c = pa; a.seg = a.dir > 0 ? 0 : pa.nv - 2; a.lat = laneFor(pa); a.route = null; a.dest = null; a.st = MOVE;
      placeOnPath(a, a.s, a.lat);
      const d = hypot(P.x - px, P.z - pz);
      const front = !camOK || (P.x - camPX) * camFX + (P.z - camPZ) * camFZ > 0;   // prefer the camera's front half (just outside the view) so people walk into shot
      if (d < maxD && (anywhere || pa.leaf === 'door' || (!visibleAt(P.x, P.z) && (front || tr >= 5 || Math.random() < 0.3)))) {
        freePlace(a); a.x = P.x; a.z = P.z; a.dist = d; a.hidden = 0; a.ryS = Math.atan2(P.dx, P.dz); a.blend = 0;
        if (a.grp) for (const m of a.grp) { m.x = a.x; m.z = a.z; m.blend = 0; m.st = MOVE; }
        if (Math.random() < 0.85) planRoute(a);
        return true;
      }
    }
    return false;
  };

  // walkers: solos and groups of 2-5 friends (kept around the player)
  buildCand(0, -60);
  let nW = 0;
  const groupSizes = [1, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 4, 5];
  while (nW < POOL && candN) {
    const size = groupSizes[Math.floor(pr() * groupSizes.length)];
    const jog = size === 1 && pr() < 0.04;
    const L = mk(WALK, jog ? 1 : 0, { phone: size === 1 ? 0.2 : 0.05, pack: 0.68 });
    L.speed = jog ? 2.6 + pr() * 0.7 : (size > 2 ? 1.0 : size > 1 ? 1.08 : 1.15) + pr() * 0.3;
    L.freq = (Math.PI * 2 * L.speed) / ((jog ? 2.2 : 1.45) * L.h);
    const pa = pickCand(pr()); L.c = pa; L.s = pr() * pa.L; L.dir = pr() < 0.5 ? 1 : -1; L.lat = 0.2 + pr() * Math.max(0.05, pa.hw - 0.55);
    nW++;
    if (size > 1) { L.grp = [L]; L.slot = 0; }
    for (let k = 1; k < size; k++) {
      const Mb = mk(WALK, 0, { phone: 0.04, pack: 0.62 });
      Mb.leader = L; Mb.speed = L.speed; Mb.freq = (Math.PI * 2 * L.speed) / (1.45 * Mb.h); Mb.act = L.act;
      Mb.ds = (pr() - 0.5) * 0.25; Mb.slot = k; L.grp.push(Mb);
      nW++;
    }
  }
  // bench sitters (benches oriented like props.js: backrest +z faces away from the nearest footway)
  for (let i = 0; i < BEN.length; i += 2) {
    if ((i / 2) % 2 === 1) continue;
    const bx = BEN[i], bz = BEN[i + 1];
    const ry = benchRy(bx, bz);
    const two = pr() < 0.5;
    for (let k = 0; k < (two ? 2 : 1); k++) {
      const a = mk(BENCH, 2, { phone: 0.3, pack: 0.45 });
      const xl = two ? (k ? 0.42 : -0.42) : (pr() - 0.5) * 0.6, zl = 0.02;
      a.x = bx + xl * Math.cos(ry) + zl * Math.sin(ry); a.z = bz - xl * Math.sin(ry) + zl * Math.cos(ry);
      a.ry = a.ryS = ry + Math.PI; a.y = 0; a.head = two ? (k ? -0.35 : 0.35) : 0;
      const r = pr(); a.D = two ? 0 : r < 0.25 ? 1 : r < 0.55 ? 2 : 0;
    }
  }
  const clusters = [];
  const cluster = (cx, cz, n, type, actBase, faceX, faceZ) => {
    const members = [];
    const a0 = pr() * 6.28;
    for (let k = 0; k < n; k++) {
      const ag = mk(type, 3, { phone: type === WAIT ? 0.3 : 0.12, pack: type === DOOR ? 0.8 : 0.6 });
      if (type === WAIT) { // waiting at a crosswalk: loose line facing across the road
        ag.x = cx + (k - (n - 1) / 2) * 0.7 * -faceZ + (pr() - 0.5) * 0.4 * faceX; ag.z = cz + (k - (n - 1) / 2) * 0.7 * faceX + (pr() - 0.5) * 0.4 * faceZ;
        ag.ry = ag.ryS = Math.atan2(faceX, faceZ) + (pr() - 0.5) * 0.4;
      } else {
        const ang = a0 + (k / n) * Math.PI * 2, rad = 0.62 + pr() * 0.15;
        ag.x = cx + Math.cos(ang) * rad; ag.z = cz + Math.sin(ang) * rad;
        ag.ry = ag.ryS = Math.atan2(cx - ag.x, cz - ag.z);
      }
      ag.y = pathY; ag.act = actBase + pr() * 0.1;
      if (!FG.free(ag.x, ag.z)) ag.bad = true;
      members.push(ag);
    }
    if (members.some((m) => m.bad)) for (const m of members) m.bad = true;
    else if (type !== WAIT && n > 1) { const cl = { members, spk: 0, t: 0, cx, cz }; for (const m of members) m.cl = cl; clusters.push(cl); }
    return members;
  };
  // chatting clusters beside the busiest wide walks
  const wide = paths.filter((pa) => !pa.blocked && !pa.leaf && pa.hw >= 1.5 && pa.busy > 0.35).sort((a, b) => b.busy - a.busy);
  for (let c = 0; c < (hi ? 26 : med ? 14 : 6) && wide.length; c++) {
    for (let tries = 0; tries < 8; tries++) {
      const pa = wide[Math.floor(Math.pow(pr(), 1.6) * wide.length)];
      const v = Math.floor(pr() * (pa.nv - 1)), ax = pa.p[2 * v], az = pa.p[2 * v + 1], bx = pa.p[2 * v + 2], bz = pa.p[2 * v + 3];
      const L = hypot(bx - ax, bz - az); if (L < 4) continue;
      const t = 0.3 + pr() * 0.4, sd = pr() < 0.5 ? 1 : -1, off = pa.hw * 0.6 + 0.4;
      const cx = ax + (bx - ax) * t - (bz - az) / L * off * sd, cz = az + (bz - az) * t + (bx - ax) / L * off * sd;
      if (!FG.free(cx, cz)) continue;
      cluster(cx, cz, 3 + (pr() < 0.45 ? 1 : 0), STAND, (c / 26) * 0.5);
      break;
    }
  }
  // student-org tabling near the spawn (ctx.spawnSpots from world/infill.js): two members behind each table,
  // a few students stopped in front of it
  for (const t of ctx.spawnSpots || []) {
    if (t.kind !== 'tent') continue;
    const lx = -t.fz, lz = t.fx, face = Math.atan2(t.fx, t.fz);
    for (let k = 0; k < 2; k++) {
      const ag = mk(STAND, 3, { phone: 0.05, pack: 0.1 });
      const o2 = (k - 0.5) * 1.1;
      ag.x = t.x - t.fx * 0.75 + lx * o2; ag.z = t.z - t.fz * 0.75 + lz * o2; ag.ry = ag.ryS = face + (pr() - 0.5) * 0.3; ag.y = pathY; ag.act = 0.02 + pr() * 0.05; ag.club = true;
    }
    const n = 1 + Math.floor(pr() * 3);
    for (let k = 0; k < n; k++) {
      const ag = mk(STAND, 3, { phone: 0.15, pack: 0.85 });
      const o2 = (k - (n - 1) / 2) * 0.8 + (pr() - 0.5) * 0.3;
      ag.x = t.x + t.fx * (1.25 + pr() * 0.3) + lx * o2; ag.z = t.z + t.fz * (1.25 + pr() * 0.3) + lz * o2;
      ag.ry = ag.ryS = face + Math.PI + (pr() - 0.5) * 0.5; ag.y = pathY; ag.act = 0.05 + pr() * 0.1;
    }
  }
  // clusters outside the doors of busy buildings
  {
    const dl = places.filter((pl) => pl.kind === 'door' && busyAt(pl.x, pl.z) > 0.3);
    for (let c = 0, n = 0; c < dl.length && n < (hi ? 30 : med ? 16 : 6); c++) {
      if (pr() > 0.55) continue;
      const pl = dl[c], ox = Math.sin(pl.ry), oz = Math.cos(pl.ry);
      const cx = pl.x + ox * 2.6 + oz * 1.6, cz = pl.z + oz * 2.6 - ox * 1.6;
      if (!FG.free(cx, cz)) continue;
      cluster(cx, cz, 2 + Math.floor(pr() * 3), DOOR, pr() * 0.85); n++;
    }
  }
  // waiting at crosswalks (both ends)
  let nx = 0;
  for (const pa of paths) {
    if (!pa.cross || pa.blocked || pa.busy < 0.25 || nx > (hi ? 60 : med ? 30 : 10)) continue;
    for (let e = 0; e < 2; e++) {
      if (pr() > 0.7) continue;
      const v = e ? pa.nv - 1 : 0, ov = e ? 0 : pa.nv - 1;
      const x = pa.p[2 * v], z = pa.p[2 * v + 1], ox = pa.p[2 * ov], oz = pa.p[2 * ov + 1], l = hypot(ox - x, oz - z) || 1;
      const fx = (ox - x) / l, fz = (oz - z) / l;
      cluster(x - fx * 0.9, z - fz * 0.9, 1 + Math.floor(pr() * 3), WAIT, pr() * 0.7, fx, fz); nx++;
    }
  }
  // Memorial Mall: lawn sitters (warm months); catch / frisbee / hacky sack are staged by life_social.js
  const mall = lawnAreas.find((L) => L.name === 'Memorial Mall');
  if (mall && cal0.warm) {
    const rand = () => { for (let i = 0; i < 40; i++) { const x = mall.bb[0] + pr() * (mall.bb[2] - mall.bb[0]), z = mall.bb[1] + pr() * (mall.bb[3] - mall.bb[1]); if (lawnOK(mall, x, z) && !onAnyWay(x, z, 1.8)) return [x, z]; } return null; };
    for (let g2 = 0; g2 < (hi ? 8 : 4); g2++) {
      const p0 = rand(); if (!p0) continue;
      const n = pr() < 0.6 ? 2 : 1, face = pr() * 6.28;
      for (let k = 0; k < n; k++) {
        const a = mk(LAWN, 4, { phone: 0.25, pack: 0.3 });
        a.x = p0[0] + (k ? Math.cos(face) * 1.4 : 0); a.z = p0[1] + (k ? Math.sin(face) * 1.4 : 0); a.y = 0;
        a.ry = a.ryS = Math.atan2((k ? p0[0] : a.x + Math.cos(face)) - a.x, (k ? p0[1] : a.z + Math.sin(face)) - a.z);
        a.act = g2 / 8 * 0.5; a.D = n === 1 && pr() < 0.6 ? 1 : 0;
        if (!FG.free(a.x, a.z)) a.bad = true;
      }
    }
  }

  // ---- Greek life: chapter members hanging out at the fraternity / sorority houses.
  // Houses are data.buildings with lm === 'greek' (n = chapter, g = letters); activity spots come from
  // ctx.greekSpots [{ house, letters, x, z, kind, y?, ry? }] when the Greek landmark module publishes them,
  // otherwise from points in front of each house on the street side. Both are read lazily.
  const GREEK = 7;
  const houses = [];
  let greekT = 0, greekFrac = 0, greekCount = -1, greekStyled = false;
  const SORORITY_RE = /Alpha Chi Omega|Alpha Gamma Delta|Alpha Omicron Pi|Alpha Phi\b|Alpha Xi Delta|Alpha Delta Pi|Chi Omega|Delta Delta Delta|Tri Delta|Delta Gamma|Delta Zeta|Gamma Phi Beta|Kappa Alpha Theta|Kappa Delta|Kappa Kappa Gamma|Phi Mu\b|Pi Beta Phi|Sigma Kappa|Zeta Tau Alpha|Alpha Sigma Alpha|Sigma Delta Tau|Phi Sigma Sigma|Alpha Kappa Alpha|Delta Sigma Theta|Sigma Gamma Rho|Zeta Phi Beta|Theta Phi Alpha|Alpha Epsilon Phi|Sorority/i;
  const DARK = [1, 2, 5, 8, 9, 6, 7, 3];
  const lettersOf = (b) => {
    const out = [];
    for (const ch of String(b.g || '').toUpperCase()) { const i = GREEK_ABC.indexOf(ch); if (i >= 0) out.push(i); }
    if (!out.length && b.n) for (const wd of String(b.n).toLowerCase().split(/[^a-z]+/)) { const i = GREEK_NAMES.indexOf(wd); if (i >= 0) out.push(i); }
    return out.slice(0, 3);
  };
  const codeOf = (L) => (L.length ? (L[0] + 1) + 25 * (L.length > 1 ? L[1] + 1 : 0) + 625 * (L.length > 2 ? L[2] + 1 : 0) : 0);
  const hashStr = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  const pickOf = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function addHouse(b) {
    let cx = 0, cz = 0; for (let i = 0; i < b.p.length; i += 2) { cx += b.p[i]; cz += b.p[i + 1]; }
    cx /= b.p.length / 2; cz /= b.p.length / 2;
    const sor = b.sorority === true || b.kind === 'sorority' || SORORITY_RE.test(b.n || '');
    const hsh = hashStr((b.n || '') + (b.g || '') + cx.toFixed(0));
    const prim = sor ? [12, 4, 3, 9, 6, 7, 2, 5, 10][Math.floor(hsh * 9)] : [2, 3, 5, 6, 7, 8, 9, 1, 10, 4][Math.floor(hsh * 10)];
    const sec = DARK.includes(prim) ? [0, 10, 11, 14][Math.floor(hsh * 997 % 4)] : [1, 2, 0][Math.floor(hsh * 991 % 3)];
    // front of the house = toward the nearest street
    const ns = nearestSeg(cx, cz, 90, (sg) => sg.veh);
    let fx = 0, fz = 1;
    if (ns) { fx = ns.qx - cx; fz = ns.qz - cz; const l = hypot(fx, fz) || 1; fx /= l; fz /= l; }
    let e = 4; for (let i = 0; i < b.p.length; i += 2) e = Math.max(e, (b.p[i] - cx) * fx + (b.p[i + 1] - cz) * fz);
    houses.push({ b, n: b.n || '', g: b.g || '', cx, cz, fx, fz, e, sor, prim, sec, code: codeOf(lettersOf(b)), agents: null, fromSpots: false, hsh });
  }
  const spotsFor = (H) => {
    const S = ctx.greekSpots;
    if (!Array.isArray(S) || !S.length) return [];
    return S.filter((sp) => sp && Number.isFinite(sp.x) && Number.isFinite(sp.z) && (sp.house === H.n || sp.house === H.b || (H.g && sp.letters === H.g)));
  };
  function style(a, H) {
    const sor = H.sor ? Math.random() < 0.94 : Math.random() < 0.05, warm = cal.warm;
    a.gCode = H.code && Math.random() < 0.8 ? H.code : 0;
    const lightPrim = !DARK.includes(H.prim);
    a.gStyle = a.gCode ? (lightPrim || Math.random() < (sor ? 0.4 : 0.6) ? 1 : 2) : 0;
    let top, letter = 0;
    if (a.gStyle === 1) { top = GREEK_COLS[H.prim]; letter = H.sec; }                                   // chapter-colour tee, contrast letters
    else if (a.gStyle === 2) { top = sor ? pickOf(['#f4f4f2', '#f2a7c3', '#9a9da1', '#efe6d2']) : pickOf(['#f4f4f2', '#9a9da1', '#efe6d2']); letter = H.prim; } // light tee, chapter letters
    else top = Math.random() < 0.5 ? GREEK_COLS[H.prim] : PED_TOPS[Math.floor(Math.random() * PED_TOPS.length)]; // quarter-zip / crewneck
    tmp.set(top); a.r = tmp.r; a.gC = tmp.g; a.b = tmp.b;
    const capIdx = Math.random() < 0.55 ? H.prim : (Math.random() < 0.5 ? 0 : 1);
    a.gCol = letter + 16 * capIdx;
    let bits = a.bits & (1 | 2);                                                                        // keep phone + umbrella ownership
    const r = Math.random();
    if (sor) {
      if (Math.random() < 0.85) { bits |= 4; if (Math.random() < 0.55) bits |= 128; }                   // long hair, often up in a bun
      a.gPants = r < 0.5 ? 3 : r < 0.82 ? 4 : (warm ? 1 : 4);
      if (a.gPants === 1) bits |= 8;
      if (Math.random() < (warm ? 0.6 : 0.25)) bits |= 16;
      a.h = 0.9 + Math.random() * 0.09; a.g = 0.86 + Math.random() * 0.14;
    } else {
      if (Math.random() < 0.5) bits |= 64;                                                               // backwards cap
      if (Math.random() < 0.05) bits |= 4;
      if (warm && Math.random() < 0.75) { a.gPants = Math.random() < 0.6 ? 1 : 2; bits |= 8; }           // khaki / athletic shorts
      else a.gPants = r < 0.5 ? 1 : r < 0.8 ? 4 : 2;                                                     // khakis, jeans, joggers
      if (Math.random() < (warm ? 0.75 : 0.35)) bits |= 16;
      a.h = 0.97 + Math.random() * 0.1; a.g = 0.95 + Math.random() * 0.22;
    }
    a.bits = bits;
  }
  function person(H, pose, x, z, ry, y, act) {
    const a = mk(GREEK, pose, { phone: pose === 2 || pose === 3 ? 0.15 : 0, pack: 0.03 });
    a.x = x; a.z = z; a.y = y; a.ry = a.ryS = ry; a.act = Math.min(0.99, act); style(a, H);
    return a;
  }
  function activity(H, sp) {
    const fx = sp.fx ?? H.fx, fz = sp.fz ?? H.fz, y = Number.isFinite(sp.y) ? sp.y : 0;
    let ax = -fz, az = fx;                                                                              // play axis: along the street
    if (Number.isFinite(sp.ry)) { ax = Math.sin(sp.ry); az = Math.cos(sp.ry); }
    const face = (tx, tz, x, z) => Math.atan2(tx - x, tz - z);
    const act = Math.random() * 0.85, X = sp.x, Z = sp.z;
    if (sp.kind === 'porch') {
      // standing chat group, never closer than ~0.75 m apart. Spots with a ry give the outward facing direction.
      const ox = Number.isFinite(sp.ry) ? Math.sin(sp.ry) : fx, oz = Number.isFinite(sp.ry) ? Math.cos(sp.ry) : fz;
      const lx = oz, lz = -ox;                                                                          // lateral axis
      if (sp.arc) {                                                                                     // shallow arc on a porch floor
        const n = 2 + Math.floor(Math.random() * 2), fx0 = X + ox * 1.4, fz0 = Z + oz * 1.4;
        for (let i = 0; i < n; i++) {
          const o = (i - (n - 1) / 2) * 0.8, back = -0.25 * Math.abs(o);
          const x = X + lx * o + ox * back, z = Z + lz * o + oz * back;
          person(H, 3, x, z, face(fx0, fz0, x, z) + (Math.random() - 0.5) * 0.5, y, act + i * 0.04);
        }
      } else {                                                                                          // loose ring on the lawn
        const n = 3 + Math.floor(Math.random() * 2), a0 = Math.random() * 6.28;
        for (let i = 0; i < n; i++) {
          const ang = a0 + (i / n) * Math.PI * 2, rad = 0.62 + 0.12 * n / 4 + Math.random() * 0.08;
          const x = X + Math.cos(ang) * rad, z = Z + Math.sin(ang) * rad;
          person(H, 3, x, z, face(X, Z, x, z), y, act + i * 0.04);
        }
      }
    } else if (sp.kind === 'couch') {                                                                   // 2-3 on the couch, maybe a friend in front
      const ox = Math.sin(sp.ry || 0), oz = Math.cos(sp.ry || 0), lx = oz, lz = -ox;
      const n = 2 + (Math.random() < 0.4 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const o = n === 3 ? (i - 1) * 0.56 : (i ? 0.38 : -0.38);
        person(H, 2, X + lx * o, Z + lz * o, sp.ry || 0, y - 0.04, act + i * 0.03);
      }
      if (Math.random() < 0.6) { const x = X + ox * 1.35 + lx * 0.3, z = Z + oz * 1.35 + lz * 0.3; person(H, 3, x, z, face(X, Z, x, z), y, act + 0.05); }
    } else if (sp.kind === 'cornhole') {                                                                // 2 v 2, alternating underhand tosses
      for (let i = 0; i < 4; i++) {
        const end = i % 2 ? 1 : -1, side = i < 2 ? 0.45 : -0.45;
        const x = X + ax * 4.6 * end - az * side, z = Z + az * 4.6 * end + ax * side;
        const a = person(H, 7, x, z, Math.atan2(-ax * end, -az * end), y, act); a.D = i * 0.25; a.ph0 = 0;
      }
      if (Math.random() < 0.7) { const x = X - ax * 5.5 + fx * 2, z = Z - az * 5.5 + fz * 2; person(H, 3, x, z, face(X, Z, x, z), y, act + 0.1); }
    } else if (sp.kind === 'grill') {
      const gx = X - fx * 0.75, gz = Z - fz * 0.75;
      person(H, 8, gx, gz, face(X, Z, gx, gz), y, act);
      const n = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) { const an = Math.atan2(fx, fz) + (i - (n - 1) / 2) * 0.9; const x = X + Math.sin(an) * 1.7, z = Z + Math.cos(an) * 1.7; person(H, 3, x, z, face(X, Z, x, z), y, act + 0.04 * i); }
    } else if (sp.kind === 'volleyball') {
      for (const o of [-3, 3]) { const x = X + ax * o, z = Z + az * o; person(H, 3, x, z, face(X, Z, x, z), y, act); }
      const n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 1.2, x = X + fx * 6.5 + ax * o, z = Z + fz * 6.5 + az * o; person(H, 3, x, z, face(X, Z, x, z), y, act + 0.05 + 0.03 * i); }
    } else {                                                                                            // lawn: tossing a football (or frisbee)
      const A = person(H, 5, X - ax * 5.5, Z - az * 5.5, Math.atan2(ax, az), y, act);
      const Bq = person(H, 6, X + ax * 5.5, Z + az * 5.5, Math.atan2(-ax, -az), y, act);
      A.D = 11; Bq.ph0 = A.ph0;
      if (Math.random() < 0.7) A.bits |= 256;                                                           // football instead of the disc
      if (Math.random() < 0.5) { const x = X + fx * 2.5, z = Z + fz * 2.5; person(H, 3, x, z, face(X, Z, x, z), y, act + 0.08); }
    }
  }
  function createHouse(H) {
    const spots = spotsFor(H);
    H.fromSpots = spots.length > 0;
    H.agents = []; mk.into = H.agents;
    if (spots.length) for (const sp of spots) activity(H, sp);
    else {
      const at = (d, o) => [H.cx + H.fx * (H.e + d) - H.fz * o, H.cz + H.fz * (H.e + d) + H.fx * o];
      const p0 = at(1.6, 0); activity(H, { x: p0[0], z: p0[1], kind: 'porch' });
      const kinds = ['cornhole', 'grill', 'lawn', 'volleyball', 'cornhole', 'lawn'];
      const k1 = kinds[Math.floor(H.hsh * kinds.length)], p1 = at(7.5, -4.5);
      if (!inBuilding(p1[0], p1[1])) activity(H, { x: p1[0], z: p1[1], kind: k1 });
      if (H.hsh * 7 % 1 < 0.55) { const k2 = k1 === 'grill' ? 'lawn' : 'grill', p2 = at(7, 4.5); if (!inBuilding(p2[0], p2[1])) activity(H, { x: p2[0], z: p2[1], kind: k2 }); }
    }
    mk.into = null;
  }
  function greekActivity(hour, weekend, w) {
    const h = ((hour % 24) + 24) % 24;
    let f = h < 2 ? 0.55 : h < 7 ? 0.04 : h < 11 ? 0.12 : h < 15 ? 0.3 : h < 19 ? 0.85 : 0.95;   // busiest late afternoon + evening
    if (weekend) f = Math.min(1, f * 1.2 + (h >= 11 && h < 19 ? 0.3 : 0));
    if (w === 'rain' || w === 'storm' || w === 'snow') f *= 0.1;                                 // inside in bad weather
    if (!cal.warm) f *= 0.85;
    return f;
  }
  function greekScan(px, pz, hour, w) {
    let n = 0; for (const b of data.buildings) if (b.lm === 'greek') n++;
    if (n !== greekCount) {
      greekCount = n;
      const have = new Set(houses.map((H) => H.b));
      for (const b of data.buildings) if (b.lm === 'greek' && !have.has(b) && b.p && b.p.length >= 6) addHouse(b);
    }
    if (houses.length && !greekStyled) {                                                           // some students wear letters on campus too
      greekStyled = true;
      for (const a of agents) if (a.type === WALK && a.pose === 0 && a.li % 9 === 0) style(a, houses[Math.floor(Math.random() * houses.length)]);
    }
    greekFrac = greekActivity(hour, cal.weekend, w);
    for (const H of houses) {
      const d = hypot(H.cx - px, H.cz - pz);
      if (d < 200 && (!H.agents || (!H.fromSpots && spotsFor(H).length))) createHouse(H);
    }
  }

  // ---- speech (overheard bubbles) and conversations with the player
  let tNow = 0, pxNow = 0, pzNow = 0, densNow = 0.5;
  const speech = [];
  const say = (a, text, dur = 2.6) => {
    if (!text) return;
    for (const sp of speech) if (sp.a === a) { sp.text = text; sp.t1 = tNow + dur; return; }
    speech.push({ a, text, t1: tNow + dur });
  };
  const talkCtx = () => ({ hour: hourNow, weather: weatherNow, x: pxNow, z: pzNow, warm: cal.warm, weekend: cal.weekend, game: evCache.rossAde, hoops: evCache.mackey });
  const talker = createTalk(data, places);
  const dialogue = createDialogue();
  const talkIt = { x: 0, z: 0, r: 0, prompt: '[E] Talk', action: () => onTalkKey() };
  let talkInstalled = false, talkCand = null, talking = null, talkScan = 0, talkSpeakT = 0;
  const nearList = [];
  const talkable = (a) => a.on && !a.free && !a.bad && a.hidden <= 0 && a.fade < 0.3 && (a.type !== SOC || a.talkable) && !(a.type === WALK && a.pose === 1);
  const groupOf = (a) => (a.type === WALK ? (a.leader || a) : null);
  function startTalk(a) {
    talking = a; a.talk = true; a.ry0 = a.ry; a.head0 = a.head; talkSpeakT = 2.6;
    const L = groupOf(a); if (L) { L.frozen = true; if (L.st === CHAT) L.chatT = Math.max(L.chatT, 5); }
    const prof = talker.profile(a);
    const conv = talker.conversation(prof, talkCtx(), { club: !!a.club, sitting: a.pose === 2 || a.pose === 4 || a.st === SIT, group: !!(L && L.grp) });
    const show = (node) => {
      if (!node) { endTalk(false); return; }
      talkSpeakT = 2.2 + node.text.length * 0.03;
      dialogue.open({ name: prof.name, sub: prof.sub, text: node.text, choices: node.choices.map((c) => c.label) }, (i) => {
        const c = node.choices[i]; if (!c) return;
        show(c.next ? c.next() : null);
      });
    };
    show(conv);
    ctx.audio?.click?.();
  }
  function endTalk(sayBye) {
    const a = talking; talking = null;
    if (!a) return;
    a.talk = false;
    const L = groupOf(a); if (L) L.frozen = false;
    if (sayBye) say(a, talker.bye(), 1.8);
    dialogue.close();
  }
  function onTalkKey() {
    if (talking) { endTalk(true); return; }
    if (talkCand) startTalk(talkCand);
  }
  function updateTalk(dt, root) {
    if (!talkInstalled && root.interact && Array.isArray(root.interact.list)) { root.interact.list.unshift(talkIt); talkInstalled = true; }
    const pl = root.player;
    const playing = !!(pl && pl.enabled !== false && !pl.flying && !pl.driving && !(root.interiors && root.interiors.current));
    if (talking) {
      const d = hypot(talking.x - pxNow, talking.z - pzNow);
      if (d > 4.5 || !talking.on || !playing || talking.hidden > 0) endTalk(false);
      else { talkIt.x = talking.x; talkIt.z = talking.z; talkIt.r = 4.6; talkIt.prompt = '[E] Say bye'; talkSpeakT -= dt; }
      return;
    }
    talkScan -= dt;
    if (talkScan > 0) return;
    talkScan = 0.1;
    talkCand = null;
    if (playing) {
      let best = 1e9;
      for (const a of nearList) {
        if (!talkable(a)) continue;
        const ex = a.x - pxNow, ez = a.z - pzNow, d = hypot(ex, ez);
        if (d > 2.4) continue;
        const dot = d > 0.01 ? (ex * camFX + ez * camFZ) / d : 1;
        if (dot < 0.3) continue;
        const sc = d - dot * 0.8;
        if (sc < best) { best = sc; talkCand = a; }
      }
    }
    if (talkCand) { talkIt.x = talkCand.x; talkIt.z = talkCand.z; talkIt.r = 2.7; talkIt.prompt = `[E] Talk to ${talker.profile(talkCand).name}`; }
    else talkIt.r = 0;
  }
  // face the player during a conversation (sitters turn the head, standing people turn round)
  function talkPose(a, dt) {
    const want = Math.atan2(pxNow - a.x, pzNow - a.z);
    const sitting = a.pose === 2 || a.pose === 4 || a.pose === 5 || a.pose === 6 || a.pose === 7 || a.pose === 8 || a.pose === 14;
    if (sitting) { let d = want - a.ry; d = Math.atan2(Math.sin(d), Math.cos(d)); a.head = Math.max(-1.2, Math.min(1.2, d)); return; }
    let d = want - a.ry; d = Math.atan2(Math.sin(d), Math.cos(d)); a.ry += d * (1 - Math.exp(-6 * dt)); a.ryS = a.ry; a.head = 0;
    a.pose = 3; a.D = talkSpeakT > 0 ? 1 : 2; a.freq = 0;
  }

  // ---- social scenes (js/world/life_social.js)
  const tmpA = { c: null, dir: 1, seg: 0 };
  const S = {
    hi, med, pathY,
    get px() { return pxNow; }, get pz() { return pzNow; }, get warm() { return cal.warm; }, get dens() { return densNow; },
    mk: () => { const a = mk(SOC, 0, { phone: 0.2, pack: 0.6 }); a.bits0 = a.bits; a.top0 = [a.r, a.gC, a.b]; return a; },
    reset(a) {
      Object.assign(a, { on: false, pose: 0, D: 0, freq: 0, fade: 0, head: 0, route: null, ri: 0, leaving: false, hiddenNow: false, helping: false, arrived: false, pinned: false,
        talkable: false, club: false, talk: false, y: pathY, speed: 1.2, lat: 0, dest: null, st: MOVE, slow: 1, av: 0, exitT: 0, bits: a.bits0, hidden: 0, seen: false, blend: 0, rd: 0 });
      a.r = a.top0[0]; a.gC = a.top0[1]; a.b = a.top0[2];
    },
    style(a, s) {
      let b = a.bits & ~(1 | 32);
      if (Math.random() < (s.phone || 0)) b |= 1;
      if (Math.random() < (s.pack || 0)) b |= 32;
      a.bits = b;
      if (s.top) { tmp.set(s.top); a.r = tmp.r; a.gC = tmp.g; a.b = tmp.b; }
    },
    randomEdge: () => (candN ? pickCand(Math.random()) : null),
    visible: (x, z) => visibleAt(x, z),
    free: (x, z) => FG.free(x, z),
    putOnEdge(a, e, s, dir, lat) {
      a.c = e; a.s = Math.max(0, Math.min(e.L, s)); a.dir = dir; a.seg = dir > 0 ? 0 : e.nv - 2; a.lat = lat; a.route = null; a.ri = 0;
      placeOnPath(a, a.s, lat); a.x = P.x; a.z = P.z; a.travel = a.ry = Math.atan2(P.dx, P.dz); a.on = true; a.y = pathY; a.dist = hypot(a.x - pxNow, a.z - pzNow);
    },
    moveOn(a, dt, speed, sT) {
      let reached = false;
      if (sT === null || sT === undefined) { a.s += a.dir * speed * dt; if (a.s < 0 || a.s > a.c.L) { a.s = Math.max(0, Math.min(a.c.L, a.s)); reached = true; } }
      else {
        sT = Math.max(0, Math.min(a.c.L, sT));
        const d = sT - a.s, stp = speed * dt;
        if (Math.abs(d) <= stp) { a.s = sT; reached = true; } else { const nd = d > 0 ? 1 : -1; if (nd !== a.dir) { a.dir = nd; a.lat = -a.lat; } a.s += nd * stp; }
      }
      placeOnPath(a, a.s, a.lat); a.x = P.x; a.z = P.z;
      if (!reached) { a.travel = a.ry = Math.atan2(P.dx, P.dz); a.pose = speed > 2.5 ? 1 : 0; a.freq = (Math.PI * 2 * speed) / ((speed > 2.5 ? 2.2 : 1.45) * a.h); }
      else { a.pose = 3; a.freq = 0; }
      return reached;
    },
    step(a, dt, speed, useRoute = true, lat) {
      const end = follow(a, speed * dt);
      placeOnPath(a, a.s, lat === undefined ? a.lat : lat);
      a.x = P.x; a.z = P.z; a.y = pathY; a.travel = a.ry = Math.atan2(P.dx, P.dz); a.dist = hypot(a.x - pxNow, a.z - pzNow);
      a.fade = a.c.leaf === 'door' ? Math.max(0, Math.min(1, 1 - (a.dir > 0 ? a.c.L - a.s : a.s) / 1.3)) : 0;
      if (end && a.c.leaf === 'door') a.hiddenNow = true;
      return end;
    },
    routeToward(a, e, s) { if (a.c === e) { const nd = s > a.s ? 1 : -1; if (nd !== a.dir) { a.dir = nd; a.lat = -a.lat; } } },
    randomRoute(a, minLen, wideOnly) {
      for (let tr = 0; tr < 6; tr++) {
        const th = Math.random() * 6.283, d = minLen * (1 + Math.random() * 0.8);
        const n = FG.nearestNode(a.x + Math.cos(th) * d, a.z + Math.sin(th) * d, 40, wideOnly ? (m) => { let ok = false; FG.adj(m, (e) => { if (e.latL + e.latR >= 1.25) ok = true; }); return ok; } : null);
        if (n < 0) continue;
        const r = FG.route(nodeAhead(a), n, 8000);
        if (r && r.length) { a.route = r; a.ri = 0; return true; }
      }
      return false;
    },
    copyRoute(a, g) { a.c = g.c; a.s = g.s; a.dir = g.dir; a.seg = g.seg; a.route = g.route; a.ri = g.ri; a.on = true; a.y = pathY; a.x = g.x; a.z = g.z; },
    leave(a) {
      a.leaving = true; a.exitT = 0; a.pose = 0; a.D = 0; a.pinned = false;
      if (!a.c) { a.on = false; return; }
      if (!(a.speed > 2)) a.speed = 1.15 + Math.random() * 0.25;
      a.lat = Math.abs(a.lat) < 0.15 ? 0.3 : Math.abs(a.lat);
      // into the nearest reachable door, else just away
      let best = null, bd = 1e9;
      placeGrid.query(a.x, a.z, 160, (pl) => { if (pl.kind !== 'door' || (pl.edge && pl.edge.blocked)) return; const d = hypot(pl.x - a.x, pl.z - a.z); if (d > 25 && d < bd) { bd = d; best = pl; } });
      const r = best ? FG.route(nodeAhead(a), best.node, 6000) : null;
      if (r) { a.route = r; a.ri = 0; } else S.randomRoute(a, 150);
    },
    pointOn(e, s, lat, out) { tmpA.c = e; tmpA.dir = 1; tmpA.seg = 0; placeOnPath(tmpA, Math.max(0, Math.min(e.L, s)), lat); out.push(P.x, P.z); },
    say: (a, text, dur) => say(a, text, dur),
    chatLine: (a) => say(a, talker.chat(talkCtx()), 2.8),
    tourLine: (x, z) => talker.tour(x, z),
    tourLine2: () => talker.tourFact(),
    lawnAreas: () => lawnAreas, lawnSpot, lawnOK,
    flyerPass(sp, dt) {
      for (const a of nearList) {
        if (a.type !== WALK || a.leader || a.grp || a.flyerT > 0 || a.tookFlyer || a.st !== MOVE || a.talk) continue;
        const d = hypot(a.x - sp.x, a.z - sp.z);
        if (d > 2.4) continue;
        a.tookFlyer = true;
        if (Math.random() < 0.35) { a.flyerT = 2.2; a.flyerX = sp.x; a.flyerZ = sp.z; if (Math.random() < 0.5) say(a, LINES.flyerThanks[Math.floor(Math.random() * LINES.flyerThanks.length)], 1.6); }
      }
    },
  };
  const social = createSocial(ctx, parent, S);

  // ---- runtime
  let frame = 0, densT = 0, calT = 0, R = RMAX, lastPX = NaN, lastPZ = NaN, validated = false, arrX = null, arrZ = 0;
  const outIdx = new Int32Array(8), NEAR_SHARE = 0.3;
  const frac = [0, 0, 0, 0, 0, 0, 0, 0, 1];
  let rootCtx = ctx; while (Object.getPrototypeOf(rootCtx) && Object.getPrototypeOf(rootCtx) !== Object.prototype) rootCtx = Object.getPrototypeOf(rootCtx);
  const WALKISH = (p) => p < 1.5 || (p > 14.5 && p < 15.5) || p > 17.5;
  const write = (T, a, x, z) => {
    const k = T.k, o16 = k * 16, cs = Math.cos(a.ry), sn = Math.sin(a.ry), g = a.g, gz = 1 + (g - 1) * 0.6, h = a.h, M = T.M;
    M[o16] = cs * g; M[o16 + 1] = 0; M[o16 + 2] = -sn * g; M[o16 + 3] = 0;
    M[o16 + 4] = 0; M[o16 + 5] = h; M[o16 + 6] = 0; M[o16 + 7] = 0;
    M[o16 + 8] = sn * gz; M[o16 + 9] = 0; M[o16 + 10] = cs * gz; M[o16 + 11] = 0;
    M[o16 + 12] = x; M[o16 + 13] = a.y; M[o16 + 14] = z; M[o16 + 15] = 1;
    T.C[3 * k] = a.r; T.C[3 * k + 1] = a.gC; T.C[3 * k + 2] = a.b;
    T.PA[4 * k] = a.key; T.PA[4 * k + 1] = a.bits; T.PA[4 * k + 2] = a.ph0; T.PA[4 * k + 3] = WALKISH(a.pose) ? a.freq * a.slow : 0;
    // someone standing right in front of the lens dissolves instead of filling the screen with the inside of a jacket
    const cd_ = a.dist < 9 ? hypot(x - camX, z - camZ) : 9, fd_ = cd_ < 1.15 && camLow ? Math.max(a.fade, Math.min(1, (1.15 - cd_) / 0.45)) : a.fade;
    T.AX[4 * k] = a.pose; T.AX[4 * k + 1] = a.head; T.AX[4 * k + 2] = fd_ > 0.002 ? -(Math.min(1, fd_) + (a.dist > LOD_D ? 2 : 0)) : a.dist > LOD_D ? 1 : 0; T.AX[4 * k + 3] = a.D;
    T.GK[4 * k] = a.gCode; T.GK[4 * k + 1] = a.gStyle; T.GK[4 * k + 2] = a.gPants; T.GK[4 * k + 3] = a.gCol;
    T.k = k + 1;
  };
  const upload = (attr, n) => { attr.clearUpdateRanges(); if (n) attr.addUpdateRange(0, n); attr.needsUpdate = true; };
  const finish = (T) => { T.mesh.count = T.k; upload(T.mesh.instanceMatrix, T.k * 16); upload(T.mesh.instanceColor, T.k * 3); upload(T.iPal, T.k * 4); upload(T.iAux, T.k * 4); upload(T.iGrk, T.k * 4); };

  // group formation: rows as wide as the walkway allows (3 abreast on wide malls, 2 on sidewalks, single file on narrow paths)
  const formation = (L, m, e, dir) => {
    const n = L.grp.length, posMax = dir > 0 ? e.latL : e.latR, negMax = dir > 0 ? e.latR : e.latL, W = posMax + negMax;
    const ab = Math.max(1, Math.min(n === 4 ? 2 : 3, Math.floor((W + 0.1) / 0.62) + 1, n));
    const row = Math.floor(m.slot / ab), col = m.slot % ab, inRow = Math.min(ab, n - row * ab), inRow0 = Math.min(ab, n);
    const half = (inRow0 - 1) / 2 * 0.62;
    let gc = Math.max(-negMax + half, Math.min(posMax - half, 0.35));
    if (-negMax + half > posMax - half) gc = (posMax - negMax) / 2;
    return [-row * 0.95 + m.ds, gc + (col - (inRow - 1) / 2) * 0.62];
  };
  // a group (or a pair) stops beside the walk to talk for a while
  const tryChat = (L) => {
    const e = L.c, dir = L.dir, posMax = dir > 0 ? e.latL : e.latR, negMax = dir > 0 ? e.latR : e.latL;
    const off = posMax >= negMax ? Math.min(posMax + 0.5, 1.3) : -Math.min(negMax + 0.5, 1.3);
    placeOnPath(L, L.s, 0);
    const cx = P.x - P.dz * off, cz = P.z + P.dx * off;
    const n = L.grp.length, rad = 0.5 + 0.09 * n, a0 = Math.atan2(P.dx, P.dz);
    const pts = [];
    for (let k = 0; k < n; k++) { const th = a0 + (k / n) * Math.PI * 2 + 0.4, x = cx + Math.sin(th) * rad, z = cz + Math.cos(th) * rad; if (!FG.free(x, z)) return false; pts.push(x, z); }
    if (!FG.free(cx, cz)) return false;
    L.st = CHAT; L.chatT = 8 + Math.random() * 14; L.chatSpk = 0; L.chatSw = 0;
    L.grp.forEach((m, k) => { m.cx = pts[2 * k]; m.cz = pts[2 * k + 1]; m.cry = Math.atan2(cx - m.cx, cz - m.cz); beginBlend(m); m.st = CHAT; });
    return true;
  };

  function update(dt, env, force = false) {
    const step = Math.min(dt, 0.1);
    frame++;
    const p = env.player, px = p ? p.x : 0, pz = p ? p.z : 0;
    const hour = env.hour ?? 12, w = env.weather || 'clear';
    tNow = env.elapsed || 0; pxNow = px; pzNow = pz; hourNow = hour; weatherNow = w;
    calT -= step; if (calT <= 0) { cal = pedCalendar(); calT = 60; evCache.rossAde = eventOn('rossAde'); evCache.mackey = eventOn('mackey'); }
    // collider pass over the graph once the landmarks are in (a few ms per frame, then never again)
    if (!validated) {
      const col = rootCtx.collision;
      if (col && (rootCtx.player || force)) {
        validated = FG.validate(col, force ? 1e9 : 2.5);
        if (validated) {
          for (const a of agents) {
            if (a.type !== WALK && a.type !== SOC && a.type !== GREEK && !FG.free(a.x, a.z)) a.bad = true;
            if (a.type === WALK && !a.leader && a.c && a.c.blocked) { a.hidden = 0.5; }
          }
          for (const pl of places) if (pl.edge && pl.edge.blocked) pl.dead = true;
        }
      }
    }
    densT -= step;
    if (densT <= 0 || force) {
      densT = 0.5;
      const dens = crowdDensity(hour, cal.weekend, w, env.night ?? 0);
      densNow = dens;
      const day = hour >= 7 && hour < 22, wet = w === 'rain' || w === 'storm' || w === 'snow';
      const mn = (hour % 1) * 60, surge = !cal.weekend && hour >= 8 && hour < 18 ? Math.max(pedGauss(mn - 20, 7), pedGauss(mn - 50, 7), pedGauss(mn + 10, 7)) : 0;
      frac[WALK] = dens;
      frac[BENCH] = day && !wet ? Math.min(0.8, 0.25 + dens * 0.5) : 0;
      frac[STAND] = hour >= 8 && hour < 22 && w !== 'storm' ? Math.min(0.95, 0.15 + 0.4 * dens + 0.45 * surge) : 0.5 * snowNight(hour, w);
      frac[DOOR] = hour >= 8 && hour < 21 && w !== 'storm' ? Math.min(0.95, 0.08 + 0.85 * surge + 0.1 * dens) : 0;
      frac[LAWN] = frac[FRIS] = cal.warm && hour >= 9 && hour < 19 && (w === 'clear' || w === 'cloudy') ? 0.85 : 0;
      frac[WAIT] = day && w !== 'storm' ? Math.min(0.95, 0.12 + 0.8 * surge + 0.25 * dens) : 0;
    }
    const cam = env.camera;
    camOK = !!(cam && cam.projectionMatrix);
    if (camOK) {
      cam.updateMatrixWorld(); _pedPM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _pedFr.setFromProjectionMatrix(_pedPM);
      const me = cam.matrixWorld.elements, fl = hypot(me[8], me[10]) || 1; camFX = -me[8] / fl; camFZ = -me[10] / fl; camPX = me[12]; camPZ = me[14];
    }
    const jumped = !(hypot(px - lastPX, pz - lastPZ) <= 100);      // teleport / fast travel / first frame
    lastPX = px; lastPZ = pz;
    if (force || jumped || hypot(px - candX, pz - candZ) > 25) buildCand(px, pz);
    if (jumped && candN) {                                            // re-seed the whole pool around the new spot at once
      for (let i = 0; i < agents.length; i++) { const a = agents[i]; if (a.type === WALK && !a.leader) { spawnNear(a, px, pz, true); a.seen = false; a.lodAcc = 0; } }
    }
    // arrival / fast-travel points stay clear: nobody idles within ~3.5 m of where the player was dropped
    if (jumped) {
      arrX = px; arrZ = pz;
      const clear = (a) => { if (hypot(a.x - px, a.z - pz) < 3.6) { a.clear = true; a.on = false; } };
      for (const a of agents) if (a.type !== WALK && a.type !== SOC) clear(a);
      for (const H of houses) if (H.agents) for (const a of H.agents) clear(a);
    } else if (arrX !== null && hypot(px - arrX, pz - arrZ) > 30) {
      for (const a of agents) a.clear = false;
      for (const H of houses) if (H.agents) for (const a of H.agents) a.clear = false;
      arrX = null;
    }
    uUmb.value = w === 'rain' || w === 'storm' ? 1 : 0;
    uCold.value = w === 'snow' || ({ live: !cal.warm, winter: true }[rootCtx.settings?.get?.('season') || 'live'] ?? false) ? 1 : 0;
    social.update(step, env);
    updateTalk(step, rootCtx);
    nearList.length = 0;
    const R2 = R * R, t = tNow;
    // the best models always go to the nearest people: tighten their radius whenever a crowd fills the budget
    closeR = close.k >= CLOSE_CAP ? Math.max(2.2, closeR * 0.94) : Math.min(CLOSE_D, closeR * 1.02);
    midR = mid.k >= MID_CAP ? Math.max(6, midR * 0.95) : Math.min(MID_D, midR * 1.015);
    { const cp = rootCtx.camera.position; camX = cp.x; camZ = cp.z; camLow = Math.abs(cp.y - (rootCtx.player?.pos?.y ?? 0) - 1.4) < 1.6; }
    near.k = 0; far.k = 0; close.k = 0; mid.k = 0;
    let wanted = 0, n60 = 0, nAct = 0, nOut = 0;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.type === SOC) {
        if (!a.on || a.free) { a.inView = false; continue; }
        a.dist = hypot(a.x - px, a.z - pz);
        if (a.talk) talkPose(a, step);
        wanted += emit(a, px, pz, step);
        continue;
      }
      const want = a.act < frac[a.type];
      if (a.type === WALK) {
        const L = a.leader || a;
        const every = L.dist > RMAX ? 8 : L.dist > NEAR_D ? 2 : 1;
        const tick = force || (frame + L.li) % every === 0;
        if (!a.leader) {
          a.lodAcc += step;
          if (tick) {
            const h = a.lodAcc; a.lodAcc = 0;
            if (a.hidden > 0) { a.hidden -= h; if (a.hidden <= 0 && !spawnNear(a, px, pz)) a.hidden = 1; }
            else if (a.talk || a.frozen) { /* stopped for a conversation with the player */ }
            else if (a.st === SIT) {
              a.sitT -= h;
              if (a.sitT <= 0 && !(a.dist < 30 && a.inView && Math.random() < 0.7)) {          // get up, back along the leaf edge, somewhere new
                freePlace(a); a.st = MOVE; beginBlend(a);
                a.dir = -a.dir;
                if (!planRoute(a)) wander(a);
              }
            } else if (a.st === CHAT) {
              a.chatT -= h;
              if (a.chatT <= 0) { a.st = MOVE; for (const m of a.grp) { m.st = MOVE; beginBlend(m); } }
            } else {
              if (a.flyerT > 0) { a.flyerT -= h; a.slow = Math.max(0, a.slow - h * 3); }
              else if (a.slow < 1 && a.dist >= 9) a.slow = Math.min(1, a.slow + h * 2);
              const done = follow(a, a.speed * a.slow * h);
              if (done) arrive(a);
              else if (a.grp && a.dist < 70 && !a.c.leaf && Math.random() < h * 0.012) tryChat(a);
            }
          }
          if (!a.seen || force || a.hidden > 0 || (!a.inView && a.dist > 40)) a.on = want;
          a.seen = true;
        } else { a.hidden = L.hidden; a.on = L.on; a.c = L.c; a.dir = L.dir; if (a.st !== L.st && L.st !== SIT) { if (L.st === MOVE && a.st === CHAT) beginBlend(a); a.st = L.st === CHAT ? a.st : MOVE; } }
        if (a.hidden > 0 || !a.on || !a.c) { if (!a.leader) a.dist = hypot(a.x - px, a.z - pz); a.inView = false; continue; }
        if (tick) {
          let tx, tz, ry, pose = a.leader ? 0 : L.pose < 1.5 ? L.pose : 0;
          a.D = 0; a.fade = 0;
          if (L.st === SIT && !a.leader && a.seat) {                 // on a bench / on the lawn
            const pl = a.seat;
            if (pl.kind === 'bench') { tx = pl.seatX + Math.sin(pl.ry) * 0.02; tz = pl.seatZ + Math.cos(pl.ry) * 0.02; ry = pl.ry; }
            else { tx = pl.x; tz = pl.z; ry = a.ry; }
            pose = a.sitPose; a.D = a.sitD; a.y = pose === 2 ? 0 : 0;
          } else if (a.st === CHAT && L.st === CHAT) {
            tx = a.cx; tz = a.cz; ry = a.cry; pose = 3;
            if (L.dist < 40) {                                         // take turns: one talks, the others listen / laugh
              L.chatSw -= step / L.grp.length;
              if (a === L && L.chatSw <= 0) { L.chatSw = 2.5 + Math.random() * 3; L.chatSpk = Math.floor(Math.random() * L.grp.length); L.laugh = Math.random() < 0.2; if (L.dist < 22) say(L.grp[L.chatSpk], talker.chat(talkCtx()), 2.6); }
              a.D = L.laugh && L.chatSw < 1.4 ? 3 : (L.grp[L.chatSpk] === a ? 1 : 2);
            }
          } else {
            const e = a.c;
            let s, lat;
            if (a.leader || a.grp) {
              const [ds, dl] = formation(L, a, e, a.dir);
              s = Math.max(0, Math.min(e.L, L.s + ds * a.dir)); lat = dl;
            } else { s = a.s; lat = a.lat; }
            a.latS += (lat + a.av - a.latS) * Math.min(1, step * 3 * every);
            placeOnPath(a, s, a.latS);
            tx = P.x; tz = P.z; ry = Math.atan2(P.dx, P.dz) - a.av * 0.15;
            a.travel = ry;
            if (e.leaf === 'door') a.fade = Math.max(0, Math.min(1, 1 - (a.dir > 0 ? e.L - s : s) / 1.3));
            else if (e.sA && s < e.sA + 1.3) a.fade = Math.max(0, Math.min(1, 1 - (s - e.sA) / 1.3));
            else if (e.sB && s > e.L - e.sB - 1.3) a.fade = Math.max(0, Math.min(1, 1 - (e.L - e.sB - s) / 1.3));
            else if (L.dest && L.dest.kind === 'door' && !L.dest.edge && (!L.route || L.ri >= L.route.length)) a.fade = Math.max(0, Math.min(1, 1 - (a.dir > 0 ? e.L - s : s) / 1.3));
            if (L.frozen || L.slow < 0.05) pose = 3;
            if (a.flyerT > 0) { pose = 3; ry = Math.atan2(a.flyerX - tx, a.flyerZ - tz); }
          }
          if (a.blend > 0) { a.blend = Math.max(0, a.blend - step * every / 0.7); const b = a.blend * a.blend * (3 - 2 * a.blend); tx += (a.bx - tx) * b; tz += (a.bz - tz) * b; }
          a.x = tx; a.z = tz; a.y = pathY; a.pose = pose;
          const ex = a.x - px, ez = a.z - pz; a.dist = Math.sqrt(ex * ex + ez * ez);
          if (!a.leader && a.dist > RECYCLE && !a.inView) { if (spawnNear(a, px, pz)) a.on = want; a.inView = false; continue; }
          if (!a.leader) { nAct++; if (a.dist < 60) n60++; else if (a.dist > 90 && !a.inView && nOut < 6 && a.st === MOVE) outIdx[nOut++] = i; }
          if (a.dist < 9 && a.st === MOVE && pose !== 3) { // sidestep the player: drift laterally away, slow down when blocked
            const rx = px - a.x, rz = pz - a.z, along = rx * P.dx + rz * P.dz, side = -rx * P.dz + rz * P.dx;
            let target = 0, slow = 1;
            if (along > -0.6 && along < 4.5 && Math.abs(side) < 1.1) {
              target = (side > 0 ? -1 : 1) * (1.15 - Math.abs(side)) * Math.min(1, (4.5 - along) / 2.5);
              if (Math.abs(side) < 0.55 && along > 0 && along < 1.4) slow = 0.35 + 0.65 * (along / 1.4);
            }
            a.av += (target - a.av) * (1 - Math.exp(-5 * step));
            if (!a.leader) a.slow += (slow - a.slow) * (1 - Math.exp(-6 * step));
          } else if (a.av !== 0) { a.av *= 1 - Math.min(1, 2 * step * every); }
          if (a.talk) talkPose(a, step);
          else if (a.dist < 40 && ry !== undefined) { let d = ry - a.ryS; d = Math.atan2(Math.sin(d), Math.cos(d)); a.ryS += d * (1 - Math.exp(-9 * step)); a.ry = a.ryS; }
          else if (ry !== undefined) { a.ryS = ry; a.ry = ry; }
          if (!a.talk) a.head = a.st === MOVE && a.grp && a.pose === 0 ? (a.slot % 2 ? -0.35 : 0.35) * (0.5 + 0.5 * Math.sin(t * 0.45 + i)) : a.st === SIT && a.seat && a.seat.kind === 'lawn' ? 0.2 * Math.sin(t * 0.2 + i) : 0;
        }
      } else {
        if ((frame + i) % 4 === 0 || force || !a.seen) a.dist = hypot(a.x - px, a.z - pz);
        if (!a.seen || force || (!a.inView && a.dist > 40)) a.on = want && !a.bad && !a.clear;
        a.seen = true;
        if (!a.on) { a.inView = false; continue; }
        if (a.talk) talkPose(a, step);
        else if (a.ry0 !== undefined && a.ry0 !== null && (a.head0 !== undefined)) { a.ry = a.ry0; a.head = a.head0; a.ry0 = null; if (a.type === STAND || a.type === DOOR || a.type === WAIT) a.pose = 3; }
        else if (a.cl && a.dist < 30 && !a.talk) {                       // conversation in the cluster: turns, nods, laughs
          const cl = a.cl;
          if (cl.members[0] === a) { cl.t -= step; if (cl.t <= 0) { cl.t = 2.6 + Math.random() * 3.2; cl.spk = Math.floor(Math.random() * cl.members.length); cl.laugh = Math.random() < 0.18; if (a.dist < 20) say(cl.members[cl.spk], talker.chat(talkCtx()), 2.6); } }
          a.D = cl.laugh && cl.t < 1.3 ? 3 : cl.members[cl.spk] === a ? 1 : 2;
        } else if (a.cl) a.D = 0;
      }
      wanted += emit(a, px, pz, step);
    }
    // keep the near ring filled: free walking spreads people evenly over the network, so pull out-of-view walkers
    // from the outer ring onto footways within 60 m (out of shot, preferably just beside the view)
    if (nAct > 0 && n60 < nAct * NEAR_SHARE) for (let j = 0; j < Math.min(nOut, 3); j++) { const a = agents[outIdx[j]]; spawnNear(a, px, pz, false, 58); a.lodAcc = 0; }
    // Greek life: people hanging out at the fraternity / sorority houses (simulated only near the player)
    greekT -= step;
    if (greekT <= 0 || force) { greekT = 1; greekScan(px, pz, hour, w); }
    for (let hI = 0; hI < houses.length; hI++) {
      const H = houses[hI];
      if (!H.agents) continue;
      if (Math.abs(H.cx - px) > 160 || Math.abs(H.cz - pz) > 160) { if (H.live) { H.live = false; for (const ag of H.agents) { ag.seen = false; ag.inView = false; } } continue; }
      H.live = true;
      const gf = greekFrac;
      for (let j = 0; j < H.agents.length; j++) {
        const a = H.agents[j];
        if ((frame + j) % 4 === 0 || force || !a.seen) a.dist = hypot(a.x - px, a.z - pz);
        if (!a.seen || force || (!a.inView && a.dist > 40)) a.on = a.act < gf && !a.clear;
        a.seen = true;
        if (!a.on) { a.inView = false; continue; }
        if (a.talk) talkPose(a, step);
        else if (a.ry0 !== null && a.ry0 !== undefined && a.head0 !== undefined) { a.ry = a.ry0; a.head = a.head0; a.ry0 = null; }
        wanted += emit(a, px, pz, step);
      }
    }
    // keep the visible count inside the budget by adapting the draw radius
    if (wanted > TOTAL_CAP || far.k >= FAR_CAP) R = Math.max(70, R * 0.97); else if (wanted < TOTAL_CAP * 0.85) R = Math.min(RMAX, R * 1.01 + 0.1);
    finish(near); finish(far); finish(close); finish(mid);
    // overheard speech: bubbles over the nearest talkers in view
    for (let i = speech.length - 1; i >= 0; i--) if (speech[i].t1 < tNow || !speech[i].a.on || speech[i].a.hidden > 0) speech.splice(i, 1);
    const ui = rootCtx.ui;
    const hideB = !camOK || (ui && ui.isMenuOpen && ui.isMenuOpen()) || (rootCtx.player && rootCtx.player.photo);
    dialogue.bubbles(hideB ? null : speech, cam, talking, pathY);
  }
  function emit(a, px, pz, step) {
      if (a.dist > R) { a.inView = false; return 0; }
      a.inView = a.dist < 18 || !camOK || visibleAt(a.x, a.z);
      if (a.dist < 3.2) nearList.push(a);
      if (!a.inView) return 0;
      // never overlap the player: smooth push-out (sitters stay on their bench)
      let x = a.x, z = a.z;
      if (a.dist < 3 && a.type !== BENCH && a.type !== LAWN && !(a.type === GREEK && a.pose === 2) && a.pose !== 2 && a.pose !== 4 && !a.pinned && !a.talk) {
        const ex = x - px, ez = z - pz, d = hypot(ex, ez), stand = !WALKISH(a.pose), MIN = stand ? 1.2 : 0.64;
        let tx = 0, tz = 0;
        if (d < MIN) { const f = (MIN - d) / (d || 1); tx = ex * f; tz = ez * f; if (d < 1e-3) tx = MIN; }
        if (stand && (tx || tz) && !FG.free(x + tx, z + tz)) { tx = a.pushX; tz = a.pushZ; }
        const kp = stand ? 5 : 14;
        a.pushX += (tx - a.pushX) * (1 - Math.exp(-kp * step)); a.pushZ += (tz - a.pushZ) * (1 - Math.exp(-kp * step));
        x += a.pushX; z += a.pushZ;
        const ex2 = x - px, ez2 = z - pz, d2 = hypot(ex2, ez2);
        if (d2 < MIN) { const f = MIN / (d2 || 1); x = px + (d2 > 1e-3 ? ex2 * f : MIN); z = pz + (d2 > 1e-3 ? ez2 * f : 0); }
      } else if (a.pushX !== 0 || a.pushZ !== 0) { a.pushX *= 0.8; a.pushZ *= 0.8; if (Math.abs(a.pushX) + Math.abs(a.pushZ) < 1e-3) a.pushX = a.pushZ = 0; x += a.pushX; z += a.pushZ; }
      if (near.k + far.k + close.k + mid.k >= TOTAL_CAP + CLOSE_CAP) return 1;
      const ld_ = a.dist < 12 ? Math.min(a.dist, hypot(x - camX, z - camZ)) : a.dist;
      if (ld_ < closeR && close.k < CLOSE_CAP) write(close, a, x, z);
      else if (ld_ < midR && mid.k < MID_CAP) write(mid, a, x, z);
      else if (a.dist < NEAR_D && near.k < NEAR_CAP) write(near, a, x, z);
      else if (far.k < FAR_CAP) write(far, a, x, z);
      return 1;
  }
  rootCtx.crowd = {
    agents, update, houses, graph: FG, places, social, speech,
    all: () => agents,
    stats: () => ({ graph: FG.stats(), validated, places: places.reduce((o2, pl) => { o2[pl.kind] = (o2[pl.kind] || 0) + 1; return o2; }, {}), social: social.stats(), tris: [triClose, triNear, triFar] }),
    talkTo: (a) => startTalk(a), endTalk: () => endTalk(false),
  };
  return { count: agents.length, update, mesh: near.mesh, farMesh: far.mesh, closeMesh: close.mesh, caps: [NEAR_CAP, FAR_CAP, TOTAL_CAP, CLOSE_CAP], tris: [triNear, triFar, triClose] };
}
