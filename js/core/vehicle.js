// Drivable Boilermaker Special: arcade driving, chase / cab cameras, whistle, bell, stack smoke, enter / exit.
//
//   const vehicle = createVehicle(ctx, player);   // after the Player exists; sets player.vehicle
//   Player.update / updateCamera drive it (nothing else to call per frame).
//
//   vehicle.engine = { on, rpm 0..1, throttle 0..1, speed m/s (signed) }     (for engine audio)
//   vehicle.enter() / vehicle.exit(place = true)   vehicle.group   vehicle.interact (ctx.interact entry)
//   player.driving (bool), player.vehicle; events pushed to player.events: 'enter' 'exit' 'whistle' 'bell' 'crash:<0..1>'
//
// Keys while driving: W/S throttle, brake / reverse · A/D steer · Space handbrake · G whistle · B bell
//                     C cab / chase view · E get out.  Touch: left stick drives.
// The model faces local +x (createBoilermakerSpecial), so heading theta = group.rotation.y, forward = (cos, 0, -sin).
import * as THREE from 'three';
import { createBoilermakerSpecial } from '../landmarks/boilermakerSpecial.js';

const TOP_ROAD = 18, TOP_GRASS = 9, TOP_REV = 5;
const ACCEL = 5.2, BRAKE = 14, HANDBRAKE = 10, COAST = 0.55, GRASS_DRAG = 1.2;
const WHEELBASE = 6.3, MAX_STEER = 0.62;
const HALF_L = 5.6, HALF_W = 1.38, BODY_H = 3.6;
const CIRCLES = [-4.35, -2.2, 0, 2.2, 4.35], CIRCLE_R = 1.3;
const FRONT_AXLE = 3.3, REAR_AXLE = -3.0;
const CAB = new THREE.Vector3(-2.15, 0, 0);
const SEAT = new THREE.Vector3(-2.0, 3.3, 0.5);
const LAMP = new THREE.Vector3(4.56, 3.26, 0);
const CHASE_DIST = 10, CHASE_UP = 2.5;
const DISPLAY = { x: 188, z: 218 }, TARGET = { x: 188, z: 230 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
// allocation-free PRNG (Math.random() creates garbage in V8)
const RNG = new Uint32Array([0x2545f491]);
function rnd() { let x = RNG[0]; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; RNG[0] = x; return RNG[0] / 4294967296; }

// ------------------------------------------------------------------ model surgery
// The factory merges everything per material, so wheels are found as connected clusters of the 'rubber' mesh,
// their triangles are cut out of every merged mesh and replaced by two spinning InstancedMeshes.
function findWheels(model, detail) {
  const rub = model.children.find((o) => o.isMesh && o.name === 'rubber');
  const out = [];
  if (rub) {
    const g = rub.geometry, p = g.attributes.position, idx = g.index;
    const n = idx ? idx.count / 3 : p.count / 3, cl = [], E = 0.004;
    for (let t = 0; t < n; t++) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let k = 0; k < 3; k++) {
        const i = idx ? idx.getX(t * 3 + k) : t * 3 + k;
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      let host = null;
      for (let c = cl.length - 1; c >= 0; c--) {
        const b = cl[c];
        if (x0 <= b[3] + E && b[0] <= x1 + E && y0 <= b[4] + E && b[1] <= y1 + E && z0 <= b[5] + E && b[2] <= z1 + E) {
          if (!host) { host = b; b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], y0); b[2] = Math.min(b[2], z0); b[3] = Math.max(b[3], x1); b[4] = Math.max(b[4], y1); b[5] = Math.max(b[5], z1); }
          else { for (let k = 0; k < 3; k++) { host[k] = Math.min(host[k], b[k]); host[k + 3] = Math.max(host[k + 3], b[k + 3]); } cl.splice(c, 1); }
        }
      }
      if (!host) cl.push([x0, y0, z0, x1, y1, z1]);
    }
    for (const b of cl) if (b[4] - b[1] > 0.3) out.push({ x: (b[0] + b[3]) / 2, y: (b[1] + b[4]) / 2, z: (b[2] + b[5]) / 2, r: (b[4] - b[1]) / 2, w: b[5] - b[2] });
  }
  if (out.length < 4) { // fallback: the factory's known layouts (low detail merges its tyres into the body colour)
    out.length = 0;
    if (detail === 'low') for (const s of [-1, 1]) for (const x of [3.3, -2.3, -3.7]) out.push({ x, y: 0.52, z: s * 1.08, r: 0.52, w: 0.3 });
    else for (const s of [-1, 1]) out.push({ x: 3.3, y: 0.52, z: s * 1.1, r: 0.52, w: 0.26 }, { x: -2.3, y: 0.52, z: s * 0.86, r: 0.52, w: 0.26 },
      { x: -2.3, y: 0.52, z: s * 1.14, r: 0.52, w: 0.26 }, { x: -3.7, y: 0.52, z: s * 0.86, r: 0.52, w: 0.26 }, { x: -3.7, y: 0.52, z: s * 1.14, r: 0.52, w: 0.26 });
  }
  for (const w of out) {
    w.outer = !out.some((o) => o !== w && Math.abs(o.x - w.x) < 0.4 && Math.sign(o.z) === Math.sign(w.z) && Math.abs(o.z) > Math.abs(w.z));
    w.front = w.x > 0;
  }
  return { wheels: out, rubber: rub };
}
function inWheel(wheels, x, y, z) {
  for (const w of wheels) {
    const dx = x - w.x, dy = y - w.y, rr = w.r + 0.03;
    if (dx * dx + dy * dy > rr * rr || Math.sign(z) !== Math.sign(w.z)) continue;
    const az = Math.abs(z), wz = Math.abs(w.z);
    if (az >= wz - w.w / 2 - 0.02 && az <= wz + w.w / 2 + (w.outer ? 0.13 : 0.02)) return true;
  }
  return false;
}
// copy of geo (non-indexed) without wheel triangles; optional extra geometries appended
function stripped(geo, wheels, extra = []) {
  const srcs = [geo, ...extra].map((g) => (g.index ? g.toNonIndexed() : g));
  const names = ['position', 'normal', 'uv'].filter((k) => srcs.every((g) => g.attributes[k]));
  const keep = [];
  let total = 0;
  for (const g of srcs) {
    const p = g.attributes.position, n = p.count / 3, k = new Uint8Array(n);
    for (let t = 0; t < n; t++) {
      const i = t * 3;
      const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      if (!inWheel(wheels, cx, cy, cz)) { k[t] = 1; total++; }
    }
    keep.push(k);
  }
  if (!total) return null;
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const size = srcs[0].attributes[name].itemSize, arr = new Float32Array(total * 3 * size);
    let o = 0;
    srcs.forEach((g, gi) => {
      const a = g.attributes[name].array, k = keep[gi];
      for (let t = 0; t < k.length; t++) if (k[t]) { arr.set(a.subarray(t * 3 * size, (t + 1) * 3 * size), o); o += 3 * size; }
    });
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

function tyreGeometry(seg) { // unit wheel (r 0.52, width 0.26), axle along z, outer face +z, tread ridges so spin reads
  const prof = [0.3, -0.13, 0.46, -0.13, 0.5, -0.11, 0.52, -0.06, 0.52, 0.06, 0.5, 0.11, 0.46, 0.13, 0.3, 0.13];
  const pts = []; for (let i = 0; i < prof.length; i += 2) pts.push(new THREE.Vector2(prof[i], prof[i + 1]));
  const g = new THREE.LatheGeometry(pts, seg);
  const p = g.attributes.position, np = pts.length;
  for (let i = 0; i < p.count; i++) {
    const col = Math.floor(i / np), j = i % np;
    if ((j === 3 || j === 4) && col % 2 === 0) { p.setX(i, p.getX(i) * 0.965); p.setZ(i, p.getZ(i) * 0.965); }
  }
  g.computeVertexNormals();
  return g.rotateX(Math.PI / 2);
}
function hubGeometry(seg) { // steel wheel + gold hubcap + chrome lugs (vertex colours)
  const parts = [];
  const paint = (geo, hex) => { const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo.index ? geo.toNonIndexed() : geo; };
  parts.push(paint(new THREE.CylinderGeometry(0.31, 0.31, 0.22, seg).rotateX(Math.PI / 2), 0x3a3b3f));
  const cap = [0.001, 0, 0.3, 0, 0.3, 0.02, 0.24, 0.04, 0.12, 0.05, 0.08, 0.09, 0.001, 0.1];
  const cp = []; for (let i = 0; i < cap.length; i += 2) cp.push(new THREE.Vector2(cap[i], cap[i + 1]));
  parts.push(paint(new THREE.LatheGeometry(cp, seg).rotateX(Math.PI / 2).translate(0, 0, 0.115), 0xcfb991));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    parts.push(paint(new THREE.CylinderGeometry(0.024, 0.024, 0.05, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.155), 0xf2f3f5));
  }
  parts.push(paint(new THREE.BoxGeometry(0.04, 0.2, 0.012).translate(0, 0.13, 0.17), 0x111111)); // dark spoke mark: makes rotation obvious
  const merged = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const size = parts[0].attributes[name].itemSize, total = parts.reduce((s, g) => s + g.attributes[name].array.length, 0), arr = new Float32Array(total);
    let o = 0; for (const g of parts) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    merged.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return merged;
}

// ------------------------------------------------------------------ paved-surface lookup (roads + paved areas)
function buildSurface(data) {
  const CELL = 40, cells = new Map();
  const key = (ix, iz) => (ix + 8192) * 16384 + (iz + 8192);
  const segs = [], polys = [];
  const put = (x0, z0, x1, z1, item) => {
    const a = Math.floor(x0 / CELL), b = Math.floor(x1 / CELL), c = Math.floor(z0 / CELL), d = Math.floor(z1 / CELL);
    if ((b - a + 1) * (d - c + 1) > 400) return;
    for (let ix = a; ix <= b; ix++) for (let iz = c; iz <= d; iz++) { const k = key(ix, iz); let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(item); }
  };
  for (const r of data?.roads || []) {
    if (r.t === 'steps' || r.t === 'track') continue;
    const p = r.p, hw = (r.w || 4) / 2 + 0.6;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const id = segs.length / 5;
      segs.push(p[i], p[i + 1], p[i + 2], p[i + 3], hw * hw);
      put(Math.min(p[i], p[i + 2]) - hw, Math.min(p[i + 1], p[i + 3]) - hw, Math.max(p[i], p[i + 2]) + hw, Math.max(p[i + 1], p[i + 3]) + hw, id);
    }
  }
  const PAVED = new Set(['parking', 'plaza', 'court', 'lot']);
  for (const a of data?.areas || []) {
    if (!PAVED.has(a.t)) continue;
    const p = a.p; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    polys.push(p); put(x0, z0, x1, z1, -polys.length); // negative ids = polygons
  }
  const S = new Float64Array(segs);
  return function paved(x, z) {
    const l = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l) return false;
    for (let n = 0; n < l.length; n++) {
      const id = l[n];
      if (id >= 0) {
        const o = id * 5, ax = S[o], az = S[o + 1], ex = S[o + 2] - ax, ez = S[o + 3] - az;
        const L = ex * ex + ez * ez || 1e-9;
        let t = ((x - ax) * ex + (z - az) * ez) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = x - ax - ex * t, dz = z - az - ez * t;
        if (dx * dx + dz * dz < S[o + 4]) return true;
      } else {
        const p = polys[-id - 1]; let c = false;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
        }
        if (c) return true;
      }
    }
    return false;
  };
}

// Parking spot: the nearest drivable segment to the display train (service / residential roads, or the paved campus
// walks the real Boilermaker Special uses — the display itself sits on the Stewart Center cycleway), aligned with it.
const PARK_TYPES = { service: 0, residential: 0, unclassified: 2, living_street: 0, pedestrian: 1, cycleway: 1, footway: 1, path: 2 };
function findParking(data, col) {
  const cands = [];
  for (const r of data?.roads || []) {
    const pen = PARK_TYPES[r.t];
    if (pen === undefined) continue;
    const p = r.p;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], ex = p[i + 2] - ax, ez = p[i + 3] - az, L = Math.hypot(ex, ez);
      if (L < 12.5) continue;
      const near = Math.hypot(ax + ex / 2 - TARGET.x, az + ez / 2 - TARGET.z) - L / 2;
      if (near > 160) continue;
      for (let o = 6.2; o <= L - 6.2 + 1e-6; o += 2) { // sample along the segment every 2 m
        const t = o / L, x = ax + ex * t, z = az + ez * t, d = Math.hypot(x - TARGET.x, z - TARGET.z);
        const th = Math.atan2(-ez, ex);
        for (const theta of [th, th + Math.PI]) {
          // prefer facing away from the display so you can drive straight off
          const away = Math.cos(theta) * (x - DISPLAY.x) - Math.sin(theta) * (z - DISPLAY.z) > 0 ? 0 : 8;
          cands.push({ x, z, theta, d: d + pen * 6 + away });
        }
      }
    }
  }
  cands.sort((a, b) => a.d - b.d);
  const free = (c) => {
    if (Math.hypot(c.x - DISPLAY.x, c.z - DISPLAY.z) < 13) return false;
    const fx = Math.cos(c.theta), fz = -Math.sin(c.theta), rx = Math.sin(c.theta), rz = Math.cos(c.theta);
    // keep our cab prompt (r 4) clear of the display's whistle prompt (r 8)
    if (Math.hypot(c.x + fx * CAB.x - DISPLAY.x, c.z + fz * CAB.x - DISPLAY.z) < 12.5) return false;
    for (const a of [-5.6, -4.2, -2.8, -1.4, 0, 1.4, 2.8, 4.2, 5.6]) for (const s of [-1.7, 0, 1.7]) {
      if (col?.solidAt?.(c.x + fx * a + rx * s, 1.0, c.z + fz * a + rz * s)) return false;
    }
    return true;
  };
  for (const c of cands) if (free(c)) return c;
  for (let r = 10; r < 80; r += 4) for (let a = 0; a < 6.28; a += 0.5) { // fallback: any free spot
    const c = { x: TARGET.x + Math.cos(a) * r, z: TARGET.z + Math.sin(a) * r, theta: Math.PI / 2 };
    if (free(c)) return c;
  }
  return { x: TARGET.x, z: TARGET.z + 20, theta: Math.PI / 2 };
}

// ------------------------------------------------------------------ factory
export function createVehicle(ctx, player) {
  const THREE_ = THREE; // (alias keeps the factory readable next to the module-level helpers)
  const col = player?.col || ctx.collision;
  const detail = ctx.quality?.detail === 'low' ? 'low' : 'high';
  const hiFx = ctx.quality?.detail === 'high';

  // --- model
  const group = new THREE_.Group(); group.name = 'drivableBoilermaker';
  group.rotation.order = 'YZX';
  const body = new THREE_.Group(); group.add(body);
  const model = createBoilermakerSpecial({ scale: 1, detail, allGold: false });
  const stackTop = (model.userData.stackTop || new THREE_.Vector3(3.65, 3.98, 0)).clone();
  const { wheels, rubber } = findWheels(model, detail);
  const meshes = model.children.filter((o) => o.isMesh);
  const byName = (n) => meshes.find((m) => m.name === n);
  const gold = byName('gold');
  const folded = new Set();
  for (const n of ['brass', 'goldDark']) if (gold && byName(n)) folded.add(byName(n)); // fewer draw calls: brass + dark gold join the gold mesh
  for (const m of meshes) {
    if (m === rubber || folded.has(m)) continue;
    const geo = stripped(m.geometry, wheels, m === gold ? [...folded].map((f) => f.geometry) : []);
    if (!geo) continue;
    const mesh = new THREE_.Mesh(geo, m.material);
    mesh.name = 'bs-' + m.name; mesh.castShadow = m.castShadow; mesh.receiveShadow = m.receiveShadow;
    body.add(mesh);
  }
  const tyreMat = rubber?.material || new THREE_.MeshStandardMaterial({ color: 0x141414, roughness: 0.92 });
  const hubMat = new THREE_.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.26 });
  const NW = wheels.length;
  const tyres = new THREE_.InstancedMesh(tyreGeometry(detail === 'low' ? 12 : 22), tyreMat, NW);
  const hubs = new THREE_.InstancedMesh(hubGeometry(detail === 'low' ? 10 : 18), hubMat, NW);
  for (const im of [tyres, hubs]) { im.instanceMatrix.setUsage(THREE_.DynamicDrawUsage); im.castShadow = true; im.receiveShadow = true; group.add(im); }
  tyres.name = 'bs-tyres'; hubs.name = 'bs-hubs';

  // --- headlight beam (additive cone, night only) + optional single SpotLight (high quality only)
  const beamGeo = new THREE_.ConeGeometry(2.4, 11, 16, 1, true).rotateZ(Math.PI / 2).translate(5.5, 0, 0).rotateZ(-0.07);
  const beamU = { uI: { value: 0 } };
  const beam = new THREE_.Mesh(beamGeo, new THREE_.ShaderMaterial({
    uniforms: beamU, transparent: true, depthWrite: false, blending: THREE_.AdditiveBlending, fog: false,
    vertexShader: `varying float vT; varying float vF;
      void main(){ vT = clamp(position.x / 11.0, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uI; varying float vT; varying float vF;
      void main(){ float a = uI * pow(1.0 - vT, 1.8) * vF * vF * 0.35;
        gl_FragColor = vec4(vec3(1.0, 0.93, 0.75) * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  beam.position.copy(LAMP); beam.visible = false; beam.name = 'bs-beam'; beam.renderOrder = 4;
  body.add(beam);
  let spot = null;
  if (hiFx) {
    spot = ctx.reservedLights?.spot || new THREE_.SpotLight(0xfff0d0, 0, 55, 0.48, 0.55, 1.4);
    spot.castShadow = false;
    spot.position.copy(LAMP);
    spot.target.position.set(LAMP.x + 12, 0.4, 0);
    body.add(spot, spot.target);
  }

  // --- stack smoke / whistle steam: one pooled Points object in world space (premultiplied alpha)
  const PN = detail === 'low' ? 40 : 72;
  const pPos = new Float32Array(PN * 3), pDat = new Float32Array(PN * 4), pVel = new Float32Array(PN * 3), pAge = new Float32Array(PN), pLife = new Float32Array(PN);
  for (let i = 0; i < PN; i++) pDat[i * 4] = 1;
  const pGeo = new THREE_.BufferGeometry();
  const posAttr = new THREE_.BufferAttribute(pPos, 3).setUsage(THREE_.DynamicDrawUsage);
  const datAttr = new THREE_.BufferAttribute(pDat, 4).setUsage(THREE_.DynamicDrawUsage);
  pGeo.setAttribute('position', posAttr); pGeo.setAttribute('aData', datAttr);
  const pU = { uNight: ctx.uniforms.uNight, uViewH: { value: 800 } };
  const smoke = new THREE_.Points(pGeo, new THREE_.ShaderMaterial({
    uniforms: pU, transparent: true, depthWrite: false, fog: false,
    blending: THREE_.CustomBlending, blendEquation: THREE_.AddEquation, blendSrc: THREE_.OneFactor, blendDst: THREE_.OneMinusSrcAlphaFactor,
    vertexShader: `uniform float uViewH; attribute vec4 aData; varying vec4 vD;
      void main(){ vD = aData; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float size = aData.z * mix(0.45, 2.6, sqrt(aData.x));
        gl_PointSize = aData.x >= 1.0 ? 0.0 : clamp(size * uViewH * 0.5 * projectionMatrix[1][1] / max(0.2, -mv.z), 0.0, 256.0);
        gl_Position = aData.x >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; }`,
    fragmentShader: `uniform float uNight; varying vec4 vD;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0; if (d > 1.0) discard;
        float life = vD.x, steam = vD.y;
        float a = smoothstep(1.0, 0.2, d) * smoothstep(0.0, 0.06, life) * pow(1.0 - life, 1.3) * mix(0.42, 0.6, steam);
        float shade = mix(0.95, 0.68, smoothstep(-0.3, 0.4, c.y));
        vec3 col = vec3(mix(0.55, 0.97, steam) * shade) * mix(1.0, 0.16, uNight);
        gl_FragColor = vec4(col * a, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  smoke.frustumCulled = false; smoke.visible = false; smoke.name = 'bs-smoke'; smoke.renderOrder = 5;
  ctx.scene?.add(smoke);

  // --- park it
  const spotP = findParking(ctx.data, col);
  const S = new Float64Array(24);
  // 0 x, 1 y, 2 z, 3 theta, 4 v, 5 steer, 6 spin, 7 vy, 8 roll, 9 rollV, 10 pitch, 11 pitchV, 12 bob, 13 time,
  // 14 surfaceTimer, 15 paved(0/1), 16 prevV, 17 crashCooldown, 18 emitAcc, 19 groundPitch, 20 lastTheta, 21 camDist, 22 toggleT, 23 hornCooldown
  S[0] = spotP.x; S[2] = spotP.z; S[3] = spotP.theta; S[1] = col?.groundAt ? col.groundAt(spotP.x, spotP.z, 0.6, 0.6) : 0;
  S[15] = 1; S[20] = S[3]; S[21] = CHASE_DIST;
  ctx.scene?.add(group);
  const paved = buildSurface(ctx.data);

  const engine = { on: false, rpm: 0, throttle: 0, speed: 0 };
  let driving = false, cabView = false, alive = 0, head = 0;
  const interact = { x: 0, z: 0, r: 4, prompt: '[E] Drive the Boilermaker Special', action: () => { if (!driving) enter(); else if (performance.now() - S[22] > 250) exit(true); } };
  ctx.interact?.add(interact);

  // scratch objects (no per-frame allocation)
  const tmp = new THREE_.Vector3(), tmp2 = new THREE_.Vector3(), dir = new THREE_.Vector3(), vh = new THREE_.Vector2();
  const wq = new THREE_.Quaternion(), wqs = new THREE_.Quaternion(), wqf = new THREE_.Quaternion(), wqy = new THREE_.Quaternion();
  const flipQ = new THREE_.Quaternion().setFromAxisAngle(new THREE_.Vector3(0, 1, 0), Math.PI);
  const zAxis = new THREE_.Vector3(0, 0, 1), yAxis = new THREE_.Vector3(0, 1, 0), wpos = new THREE_.Vector3(), wscl = new THREE_.Vector3(), wm = new THREE_.Matrix4();

  function placeWheels() {
    for (let i = 0; i < NW; i++) {
      const w = wheels[i], left = w.z < 0;
      wqs.setFromAxisAngle(zAxis, left ? -S[6] : S[6]);
      if (left) wq.multiplyQuaternions(flipQ, wqs); else wq.copy(wqs);
      if (w.front) { wqy.setFromAxisAngle(yAxis, S[5] * 1.15); wqf.multiplyQuaternions(wqy, wq); wq.copy(wqf); }
      wscl.set(w.r / 0.52, w.r / 0.52, w.w / 0.26);
      wm.compose(wpos.set(w.x, w.y, w.z), wq, wscl);
      tyres.setMatrixAt(i, wm); hubs.setMatrixAt(i, wm);
    }
    tyres.instanceMatrix.needsUpdate = true; hubs.instanceMatrix.needsUpdate = true;
  }
  placeWheels();
  tyres.computeBoundingSphere(); hubs.computeBoundingSphere();

  function syncTransform() {
    group.position.set(S[0], S[1], S[2]);
    group.rotation.set(0, S[3], S[19]);
    body.position.y = S[12];
    body.rotation.set(S[8], 0, S[10]);
  }
  function updateInteract() {
    const c = Math.cos(S[3]), s = Math.sin(S[3]);
    interact.x = S[0] + c * CAB.x + s * CAB.z;
    interact.z = S[2] - s * CAB.x + c * CAB.z;
  }
  syncTransform(); updateInteract();

  function emit(steam, n) {
    group.updateWorldMatrix(true, true);
    tmp.copy(stackTop).applyMatrix4(body.matrixWorld);
    const c = Math.cos(S[3]), s = Math.sin(S[3]), v = S[4];
    for (let k = 0; k < n; k++) {
      const i = head; head = (head + 1) % PN;
      if (pDat[i * 4] >= 1) alive++;
      const j = i * 3;
      const sp0 = steam ? 0.6 : 0.2;
      pPos[j] = tmp.x + (rnd() - 0.5) * sp0; pPos[j + 1] = tmp.y + rnd() * (steam ? 0.6 : 0.15); pPos[j + 2] = tmp.z + (rnd() - 0.5) * sp0;
      const up = steam ? 2.5 + rnd() * 5 : 1.6 + rnd() * 1.2 + engine.throttle * 1.5;
      pVel[j] = c * v * 0.35 + (rnd() - 0.5) * (steam ? 4 : 0.6);
      pVel[j + 1] = up;
      pVel[j + 2] = -s * v * 0.35 + (rnd() - 0.5) * (steam ? 4 : 0.6);
      pAge[i] = 0; pLife[i] = steam ? 1.6 + rnd() * 0.8 : 2.2 + rnd() * 1.4;
      pDat[i * 4] = 0; pDat[i * 4 + 1] = steam; pDat[i * 4 + 2] = steam ? 0.7 + rnd() * 0.4 : 0.45 + rnd() * 0.3; pDat[i * 4 + 3] = rnd();
    }
  }
  function simSmoke(dt) {
    if (alive <= 0) { alive = 0; if (smoke.visible) smoke.visible = false; return; }
    smoke.visible = true;
    const d = Math.exp(-1.3 * dt);
    let live = 0;
    for (let i = 0; i < PN; i++) {
      const k = i * 4;
      if (pDat[k] >= 1) continue;
      pAge[i] += dt;
      const f = pAge[i] / pLife[i];
      if (f >= 1) { pDat[k] = 1; continue; }
      live++; pDat[k] = f;
      const j = i * 3;
      pVel[j] *= d; pVel[j + 2] *= d; pVel[j + 1] = pVel[j + 1] * d + 0.5 * dt;
      pPos[j] += pVel[j] * dt; pPos[j + 1] += pVel[j + 1] * dt; pPos[j + 2] += pVel[j + 2] * dt;
    }
    alive = live;
    posAttr.needsUpdate = true; datAttr.needsUpdate = true;
  }

  // ------------------------------------------------------------------ enter / exit
  function enter() {
    if (driving || !player) return;
    if (player.gliding) player._stow?.();
    player.setGadget?.('walk');
    driving = true; player.driving = true; player.vehicle = api;
    S[22] = performance.now();
    engine.on = true;
    interact.r = 0;               // no prompt while driving; E is handled by our key listener
    player.vel.set(0, 0, 0);
    player.yaw = S[3] - Math.PI / 2; player.pitch = -0.22;
    S[20] = S[3]; S[21] = CHASE_DIST;
    player.keys?.clear?.();
    player.events?.push('enter');
    emit(1, 6);
  }
  function exit(place = true) {
    if (!driving) return;
    driving = false; player.driving = false;
    S[22] = performance.now();
    engine.on = false; engine.throttle = 0; engine.rpm = 0;
    S[4] = 0; S[5] = 0;
    interact.r = 4; updateInteract();
    player.events?.push('exit');
    if (!place) return;
    // beside the cab on free ground (left door first, then right, rear, front)
    const c = Math.cos(S[3]), s = Math.sin(S[3]);
    const tries = [[CAB.x, -(HALF_W + 0.9)], [CAB.x, HALF_W + 0.9], [-HALF_L - 1.2, 0], [HALF_L + 1.4, 0], [CAB.x, -(HALF_W + 2.5)], [CAB.x, HALF_W + 2.5]];
    let px = S[0] + c * CAB.x - s * (HALF_W + 0.9), pz = S[2] - s * CAB.x - c * (HALF_W + 0.9);
    let found = false;
    for (const [lx, lz] of tries) {
      const x = S[0] + c * lx + s * lz, z = S[2] - s * lx + c * lz;
      if (!col?.solidAt?.(x, S[1] + 0.9, z) && !col?.solidAt?.(x, S[1] + 1.6, z)) { px = x; pz = z; found = true; break; }
    }
    if (!found && player.spawn) { player.spawn(px, pz, S[3] - Math.PI / 2); return; }
    player.pos.set(px, col?.groundAt ? col.groundAt(px, pz, S[1] + 0.6, 0.3) : S[1], pz);
    player.vel.set(0, 0, 0);
    player.grounded = true; player.gliding = false;
    player.facing = S[3] - Math.PI / 2;
    player.yaw = player.facing; player.pitch = -0.12;
  }

  // ------------------------------------------------------------------ keys (one-shots while driving)
  if (typeof addEventListener === 'function') {
    addEventListener('keydown', (e) => {
      if (!driving || !player?.enabled || player.photo || e.repeat) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.code === 'KeyE' && performance.now() - S[22] > 250) exit(true);
      else if (e.code === 'KeyG') whistle();
      else if (e.code === 'KeyB') bell();
      else if (e.code === 'KeyC') cabView = !cabView;
    });
  }
  function whistle() { if (S[23] > 0) return; S[23] = 0.45; player?.events?.push('whistle'); emit(1, 16); }
  function bell() { player?.events?.push('bell'); }

  // ------------------------------------------------------------------ simulation (called by Player.update)
  function update(dt, env, isDriving = driving) {
    dt = Math.min(dt || 0, 0.05);
    S[13] += dt; S[17] = Math.max(0, S[17] - dt); S[23] = Math.max(0, S[23] - dt);
    if (ctx.renderer?.getDrawingBufferSize) pU.uViewH.value = ctx.renderer.getDrawingBufferSize(vh).y || 800;
    // inputs
    let thr = 0, brk = 0, steerIn = 0, hand = false;
    const k = player?.keys;
    if (isDriving && k && player.enabled !== false) {
      if (k.has('KeyW') || k.has('ArrowUp')) thr = 1;
      if (k.has('KeyS') || k.has('ArrowDown')) brk = 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) steerIn += 1;
      if (k.has('KeyD') || k.has('ArrowRight')) steerIn -= 1;
      hand = k.has('Space');
      const t = player.touch;
      if (t?.active) { const ty = -t.move.y; if (ty > 0.15) thr = Math.max(thr, ty); else if (ty < -0.15) brk = Math.max(brk, -ty); steerIn -= t.move.x; }
      steerIn = clamp(steerIn, -1, 1);
    }
    const moving = isDriving || Math.abs(S[4]) > 0.01;
    if (moving) {
      // surface check at 5 Hz
      S[14] -= dt;
      if (S[14] <= 0) { S[14] = 0.2; S[15] = paved(S[0], S[2]) ? 1 : 0; }
      const top = S[15] ? TOP_ROAD : TOP_GRASS;
      let v = S[4];
      S[16] = v;
      if (thr > 0 && v >= -0.3) {
        const r = v / top;
        v += Math.max(-3, ACCEL * thr * (1 - r * r)) * dt;
      } else if (thr > 0) v = Math.min(0, v + BRAKE * dt);
      if (brk > 0) {
        if (v > 0.3) v = Math.max(0, v - BRAKE * brk * dt);
        else { const r = v / -TOP_REV; v -= ACCEL * 0.7 * brk * (1 - r * r) * dt; }
      }
      if (!thr && !brk) { const dec = (COAST + (S[15] ? 0 : GRASS_DRAG)) * dt; v = Math.abs(v) <= dec ? 0 : v - Math.sign(v) * dec; }
      if (!S[15] && v > TOP_GRASS) v = Math.max(TOP_GRASS, v - 4 * dt);
      if (hand) { const dec = HANDBRAKE * dt; v = Math.abs(v) <= dec ? 0 : v - Math.sign(v) * dec; }
      // steering (speed sensitive)
      const target = steerIn * MAX_STEER / (1 + Math.abs(v) * 0.17);
      S[5] += (target - S[5]) * Math.min(1, dt * 6);
      const yawRate = (v / WHEELBASE) * Math.tan(S[5]) * (hand && Math.abs(v) > 3 ? 1.6 : 1);
      S[3] += yawRate * dt;
      // integrate with sub-steps + body circles against the collision world
      const c = Math.cos(S[3]), s = Math.sin(S[3]);
      const steps = Math.max(1, Math.ceil((Math.abs(v) * dt) / 0.4));
      let hitX = 0, hitZ = 0, hit = false;
      for (let st = 0; st < steps; st++) {
        S[0] += (c * v * dt) / steps; S[2] += (-s * v * dt) / steps;
        if (!col?.resolve) continue;
        let px = 0, pz = 0, n = 0, torque = 0;
        for (let i = 0; i < CIRCLES.length; i++) {
          const a = CIRCLES[i], cx = S[0] + c * a, cz = S[2] - s * a;
          tmp.set(cx, S[1], cz);
          if (col.resolve(tmp, CIRCLE_R, BODY_H)) {
            const dx = tmp.x - cx, dz = tmp.z - cz;
            px += dx; pz += dz; n++;
            torque += a * (-s * dx - c * dz);
          }
        }
        if (n) {
          S[0] += px / n; S[2] += pz / n;
          S[3] += clamp(torque * 0.03, -0.05, 0.05);
          hitX += px; hitZ += pz; hit = true;
        }
      }
      if (hit) {
        const L = Math.hypot(hitX, hitZ) || 1, nx = hitX / L, nz = hitZ / L;
        const cosA = c * nx - s * nz, vn = v * cosA;
        if (vn < -0.3) {
          const impact = -vn;
          if (Math.abs(cosA) > 0.6) v = -v * 0.22; else v *= 1 - 0.7 * Math.abs(cosA);
          if (impact > 1.5 && S[17] <= 0) { S[17] = 0.35; player?.events?.push('crash:' + Math.min(1, impact / 15).toFixed(2)); S[9] += (rnd() - 0.5) * impact * 0.02; S[11] -= Math.sign(cosA) * impact * 0.015; }
        }
      }
      S[4] = v;
      // ground following (front + rear axle)
      if (col?.groundAt) {
        const yf = col.groundAt(S[0] + c * FRONT_AXLE, S[2] - s * FRONT_AXLE, S[1] + 0.05, 0.6);
        const yr = col.groundAt(S[0] + c * REAR_AXLE, S[2] - s * REAR_AXLE, S[1] + 0.05, 0.6);
        const gy = Math.max(yf, yr) - Math.abs(yf - yr) * 0.5;
        if (gy >= S[1] - 0.03) { S[1] += (gy - S[1]) * Math.min(1, dt * 12); S[7] = 0; }
        else { S[7] -= 22 * dt; S[1] += S[7] * dt; if (S[1] <= gy) { if (S[7] < -5) player?.events?.push('crash:' + Math.min(1, -S[7] / 25).toFixed(2)); S[1] = gy; S[7] = 0; } }
        S[19] += (Math.atan2(yf - yr, FRONT_AXLE - REAR_AXLE) - S[19]) * Math.min(1, dt * 8);
      }
      // body dynamics: roll from lateral accel, pitch from longitudinal accel, bob from speed/surface
      const aLat = v * yawRate, aLong = (v - S[16]) / Math.max(dt, 1e-3);
      const rollT = clamp(aLat * 0.011, -0.075, 0.075), pitchT = clamp(aLong * 0.005, -0.035, 0.035);
      S[9] += ((rollT - S[8]) * 60 - S[9] * 9) * dt; S[8] += S[9] * dt;
      S[11] += ((pitchT - S[10]) * 70 - S[11] * 10) * dt; S[10] += S[11] * dt;
      const sp = Math.abs(v), rough = S[15] ? 0.006 : 0.022;
      S[12] = 0.006 * Math.sin(S[13] * 23) * (engine.on ? 1 : 0) + rough * Math.min(1, sp / 6) * Math.sin(S[13] * (5 + sp * 0.7)) * Math.sin(S[13] * 3.1 + 1.0);
      S[6] = (S[6] - (v / 0.52) * dt) % (Math.PI * 2);
      syncTransform(); placeWheels();
      if (!isDriving) updateInteract();
    } else if (S[8] !== 0 || S[10] !== 0 || S[12] !== 0) {
      S[8] *= 0.9; S[10] *= 0.9; S[12] = 0; if (Math.abs(S[8]) + Math.abs(S[10]) < 1e-4) { S[8] = S[10] = 0; }
      syncTransform();
    }

    // engine model for audio
    const sp = Math.abs(S[4]);
    engine.speed = S[4];
    engine.throttle += ((engine.on ? Math.max(thr, brk && S[4] <= 0.3 ? brk : 0) : 0) - engine.throttle) * Math.min(1, dt * 5);
    if (engine.on) {
      const span = 5.5, gear = Math.min(3, Math.floor(sp / span)), f = gear >= 3 ? Math.min(1, (sp - 3 * span) / span + 0.2) : (sp % span) / span;
      const target = clamp(0.16 + 0.62 * f + 0.22 * engine.throttle, 0, 1);
      engine.rpm += (target - engine.rpm) * Math.min(1, dt * 6);
    } else engine.rpm += (0 - engine.rpm) * Math.min(1, dt * 3);

    // stack smoke
    if (engine.on) {
      S[18] += dt * (0.9 + engine.throttle * 5 + sp * 0.12);
      while (S[18] >= 1) { S[18] -= 1; emit(0, 1); }
    }
    simSmoke(dt);

    // headlight
    const night = env?.night ?? ctx.uniforms.uNight?.value ?? 0;
    const lit = isDriving ? clamp((night - 0.2) / 0.5, 0, 1) : 0;
    beamU.uI.value = lit;
    beam.visible = lit > 0.01;
    if (spot) spot.intensity = lit * 70;

    // keep the player record in sync while driving
    if (isDriving && player) {
      const c = Math.cos(S[3]), s = Math.sin(S[3]);
      player.pos.set(S[0], S[1], S[2]);
      player.vel.set(c * S[4], S[7], -s * S[4]);
      player.speed = sp; player.grounded = true;
      player.facing = S[3] - Math.PI / 2;
      // camera yaw turns with the vehicle; auto-recentres behind it in chase view when the mouse is idle
      const dTheta = angDiff(S[20], S[3]);
      player.yaw += dTheta;
      const mouseIdle = (typeof performance !== 'undefined' ? performance.now() : 0) - (player._mouseT || 0) > 1500;
      if (!cabView && player.mode !== 'first' && mouseIdle && sp > 1.5) {
        player.yaw += angDiff(player.yaw, S[3] - Math.PI / 2) * Math.min(1, dt * 1.4);
        player.pitch += (-0.22 - player.pitch) * Math.min(1, dt * 0.8);
      }
    }
    S[20] = S[3];
  }

  // ------------------------------------------------------------------ camera (called by Player.updateCamera)
  function updateCamera(camera, dt) {
    dt = Math.min(dt || 0, 0.05);
    const baseFov = ctx.settings?.get?.('fov') || 70;
    const sp = Math.abs(S[4]);
    const fov = baseFov + clamp((sp - 4) / 14, 0, 1) * 10;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
    const yaw = player.yaw, pitch = player.pitch;
    const cp = Math.cos(pitch), spn = Math.sin(pitch);
    dir.set(-Math.sin(yaw) * cp, spn, -Math.cos(yaw) * cp);
    if (cabView || player.mode === 'first') {
      group.updateWorldMatrix(true, true);
      camera.position.copy(SEAT).applyMatrix4(body.matrixWorld);
      camera.lookAt(tmp.copy(camera.position).add(dir));
      return;
    }
    const target = tmp.set(S[0], S[1] + CHASE_UP, S[2]);
    const want = CHASE_DIST + Math.min(sp, 20) * 0.16 + Math.max(0, (player.userBoom || 4.6) - 4.6) * 1.2;
    const wantPos = tmp2.copy(target).addScaledVector(dir, -want);
    wantPos.y = Math.max(wantPos.y, S[1] + 1.2);
    const f = col?.march ? col.march(target, wantPos, 16) : 1;
    const dist = Math.max(2.5, want * f - 0.3);
    S[21] = dist < S[21] ? dist : S[21] + (dist - S[21]) * Math.min(1, dt * 3);
    camera.position.copy(target).addScaledVector(dir, -S[21]);
    if (camera.position.y < S[1] + 0.6) camera.position.y = S[1] + 0.6;
    camera.lookAt(tmp2.copy(target).addScaledVector(dir, 3));
  }

  // keep pedestrians out of the parked / moving train (oriented box test)
  function pushOut(pos, r) {
    if (pos.y > S[1] + BODY_H || pos.y < S[1] - 1.8) return false;
    const c = Math.cos(S[3]), s = Math.sin(S[3]);
    const dx = pos.x - S[0], dz = pos.z - S[2];
    let lx = dx * c - dz * s, lz = dx * s + dz * c;
    const ex = HALF_L + r, ez = HALF_W + r;
    if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) return false;
    if (ex - Math.abs(lx) < ez - Math.abs(lz)) lx = Math.sign(lx || 1) * ex; else lz = Math.sign(lz || 1) * ez;
    pos.x = S[0] + c * lx + s * lz; pos.z = S[2] - s * lx + c * lz;
    return true;
  }

  const api = {
    group, engine, interact,
    get driving() { return driving; },
    get cabView() { return cabView; }, set cabView(v) { cabView = !!v; },
    get position() { return tmp2.set(S[0], S[1], S[2]); },
    get heading() { return S[3]; },
    enter, exit, whistle, bell, update, updateCamera, pushOut,
    /** Move the parked vehicle (e.g. "bring it to me"). */
    park(x, z, theta = S[3]) { if (driving) return; S[0] = x; S[2] = z; S[3] = theta; S[4] = 0; S[1] = col?.groundAt ? col.groundAt(x, z, 0.6, 0.6) : 0; syncTransform(); updateInteract(); },
  };
  if (player) player.vehicle = api;
  return api;
}
