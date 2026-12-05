// Interior construction kit. Every interior module builds in a LOCAL frame (metres; x/z on the floor plan,
// y up, floor at y = 0) through one Kit. The Kit places the result in the world (origin + rotation about y),
// merges geometry per material, builds a private CollisionWorld (walls, furniture, floors, stairs) in world
// coordinates, and drives seated / standing / walking people with the campus crowd shader.
//
//   local -> world:  x = ox + lx*cos(rot) + lz*sin(rot),   z = oz - lx*sin(rot) + lz*cos(rot)
//   (the same as a three.js Object3D at (ox,0,oz) with rotation.y = rot)
//
// Collision is 2.5D (see core/collision.js): vertical prisms [y0, y1]. A prism whose top is within 0.5 m of the
// feet is walkable (floors, stair treads, stage risers); anything taller blocks. Ceilings/upper slabs only matter
// for the camera boom and upper storeys.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CollisionWorld } from '../core/collision.js';
import { pedestrianGeometry, pedestrianGeometryFar } from '../core/character.js';
import { crowdMaterials } from '../world/life.js';

const TEX = new Map();
let PED_GEO = null, PED_FAR = null, PED_MAT = null;

export const POSE = { walk: 0, sit: 2, stand: 3, lawn: 4, grill: 8 };
const TOPS = ['#cfb991', '#1c1c1c', '#1c1c1c', '#8a8d90', '#e6e4df', '#2a3550', '#5a1f24', '#2f4a36', '#b5651d', '#6b7f99',
  '#c28e0e', '#7a2e3a', '#3d5a80', '#d8d2c4', '#4a4a4f', '#9c2f2f', '#556b2f', '#f2f2f0', '#cfb991', '#1c1c1c'];

function rnd(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export class Kit {
  constructor(ctx, { key, origin = [0, 0], rot = 0, y = 0, seed = 7 }) {
    this.ctx = ctx; this.key = key;
    this.ox = origin[0]; this.oz = origin[1]; this.oy = y; this.rot = rot;
    this.c = Math.cos(rot); this.s = Math.sin(rot);
    this.group = new THREE.Group(); this.group.name = 'interior:' + key;
    this.group.position.set(this.ox, y, this.oz); this.group.rotation.y = rot;
    this.col = new CollisionWorld();
    this.mats = new Map(); this.parts = new Map();
    this.people = []; this.walkers = []; this.updaters = [];
    this.rand = rnd(seed);
    this.extra = []; // ready-made meshes (custom shaders, instanced, animated)
  }

  // ---------- frames ----------
  toWorld(lx, lz) { return [this.ox + lx * this.c + lz * this.s, this.oz - lx * this.s + lz * this.c]; }
  toLocal(wx, wz) { const dx = wx - this.ox, dz = wz - this.oz; return [dx * this.c - dz * this.s, dx * this.s + dz * this.c]; }
  yawToWorld(yaw) { return yaw + this.rot; }

  // ---------- materials & textures ----------
  /** Register / fetch a material. opts: MeshStandardMaterial params, or a ready THREE.Material. */
  mat(name, opts) {
    if (opts === undefined) { const m = this.mats.get(name); if (!m) throw new Error('interior: no material ' + name); return m; }
    const m = opts.isMaterial ? opts : new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, ...opts });
    m.name = name; this.mats.set(name, m); return m;
  }
  /** Cached canvas texture. draw(g, w, h). o: { repeat:[u,v], srgb=true, aniso=8, clamp=false } */
  tex(name, w, h, draw, o = {}) {
    const k = this.key + ':' + name;
    if (TEX.has(k)) return TEX.get(k);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); if (g) draw(g, w, h);
    const t = new THREE.CanvasTexture(cv);
    if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = o.aniso ?? 8;
    if (!o.clamp) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]);
    t.needsUpdate = true; TEX.set(k, t); return t;
  }

  // ---------- geometry ----------
  /** Add a geometry (local coords) under a material name. Optional matrix. o.tile: world-space UVs (m per repeat). */
  add(matName, geo, matrix = null, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (matrix) g.applyMatrix4(matrix);
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (o.tile) tileUV(g, o.tile);
    let L = this.parts.get(matName); if (!L) this.parts.set(matName, (L = []));
    L.push(g);
    return g;
  }
  /** Centred box. o: { ry, rx, rz, solid=true, tile, walk (top is walkable floor; implies solid) } */
  box(matName, x, y, z, w, h, d, o = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    this.add(matName, new THREE.BoxGeometry(w, h, d), m, o);
    if (o.solid !== false && !o.rx && !o.rz) this.solid(x, z, w, d, { ry: o.ry || 0, y0: y - h / 2, y1: y + h / 2 });
    return this;
  }
  /** Cylinder standing on its axis at (x, y=centre, z). o: { solid=true, seg=16, open, rx, rz, ry } */
  cyl(matName, x, y, z, rTop, rBot, h, o = {}) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, o.seg || 16, 1, !!o.open);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    this.add(matName, g, m, o);
    if (o.solid !== false && !o.rx && !o.rz) this.solidCircle(x, z, Math.max(rTop, rBot), y - h / 2, y + h / 2);
    return this;
  }
  /** Flat rectangle facing +z (before rotation). o: { rx, ry, rz, double } (never solid) */
  plane(matName, x, y, z, w, h, o = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    this.add(matName, new THREE.PlaneGeometry(w, h), m, o);
    return this;
  }
  /** Horizontal polygon [[x,z],...] at height y facing up (down if o.down). o.tile for world UVs. o.walk adds a slab. */
  floor(matName, poly, y = 0, o = {}) {
    const sh = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    let g = new THREE.ShapeGeometry(sh).toNonIndexed();
    g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
    if (o.down) {
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i += 3) for (let c = 0; c < 3; c++) { const t = p.getComponent(i + 1, c); p.setComponent(i + 1, c, p.getComponent(i + 2, c)); p.setComponent(i + 2, c, t); }
      for (let i = 0; i < n.count; i++) n.setY(i, -n.getY(i));
    }
    this.add(matName, g, null, { tile: o.tile ?? 2 });
    if (o.walk) this.solidPoly(poly, y - (o.thick ?? 0.3), y);
    return this;
  }
  /** Ceiling = floor facing down. */
  ceiling(matName, poly, y, o = {}) { return this.floor(matName, poly, y, { ...o, down: true, walk: false }); }

  /**
   * Straight wall from (x0,z0) to (x1,z1). o: { h=3.5, t=0.2, y0=0, tile=1.5, openings:[{a,b,y0,y1}] (metres along the
   * wall from the start), solid=true, both: material for the far face (default same) }.
   * Openings with y0 < 0.3 are walk-through (doors); higher ones (windows) stay solid in collision.
   * Returns the wall's unit direction and normal (normal points to the left of start->end).
   */
  wall(matName, x0, z0, x1, z1, o = {}) {
    const h = o.h ?? 3.5, t = o.t ?? 0.2, yb = o.y0 ?? 0, L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 1e-3) return null;
    const ux = (x1 - x0) / L, uz = (z1 - z0) / L, ry = Math.atan2(-uz, ux);
    const piece = (a, b, ya, yb2) => {
      if (b - a < 1e-3 || yb2 - ya < 1e-3) return;
      const cx = x0 + ux * (a + b) / 2, cz = z0 + uz * (a + b) / 2;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(cx, (ya + yb2) / 2, cz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1));
      this.add(matName, new THREE.BoxGeometry(b - a, yb2 - ya, t), m, { tile: o.tile ?? 1.5 });
    };
    const ops = (o.openings || []).map((p) => ({ a: Math.max(0, p.a), b: Math.min(L, p.b), y0: yb + (p.y0 ?? 0), y1: yb + (p.y1 ?? 2.3) })).sort((p, q) => p.a - q.a);
    let cur = 0;
    for (const p of ops) {
      piece(cur, p.a, yb, yb + h);
      piece(p.a, p.b, yb, p.y0);
      piece(p.a, p.b, p.y1, yb + h);
      cur = p.b;
    }
    piece(cur, L, yb, yb + h);
    if (o.solid !== false) {
      let c2 = 0;
      for (const p of ops) {
        if (p.y0 - yb < 0.3) { this._wallSolid(x0, z0, ux, uz, c2, p.a, t, yb, yb + h); c2 = p.b; }
      }
      this._wallSolid(x0, z0, ux, uz, c2, L, t, yb, yb + h);
    }
    return { ux, uz, nx: -uz, nz: ux, L };
  }
  _wallSolid(x0, z0, ux, uz, a, b, t, y0, y1) {
    if (b - a < 0.05) return;
    const cx = x0 + ux * (a + b) / 2, cz = z0 + uz * (a + b) / 2;
    this.solid(cx, cz, b - a, t + 0.04, { ry: Math.atan2(-uz, ux), y0, y1 });
  }
  /** Closed loop of walls through points [[x,z],...]. Same options as wall(); o.openingsByEdge: {i: [...]} */
  walls(matName, pts, o = {}) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      this.wall(matName, a[0], a[1], b[0], b[1], { ...o, openings: (o.openingsByEdge && o.openingsByEdge[i]) || [] });
    }
  }
  /**
   * Straight stair. Starts at (x,z) at height y0 and climbs along direction ry (0 = +z... uses the same convention
   * as box ry: local +x rotated by ry). w = width, n steps of rise x run. Each tread is walkable.
   * Returns the top landing point.
   */
  stairs(matName, x, z, dirX, dirZ, w, n, rise, run, y0 = 0, o = {}) {
    const L = Math.hypot(dirX, dirZ) || 1, ux = dirX / L, uz = dirZ / L, ry = Math.atan2(-uz, ux);
    for (let i = 0; i < n; i++) {
      const top = y0 + (i + 1) * rise, cx = x + ux * run * (i + 0.5), cz = z + uz * run * (i + 0.5);
      const hh = o.solidBelow ? top - y0 : Math.min(top - y0, rise * 2);
      this.box(matName, cx, top - hh / 2, cz, run, hh, w, { ry, solid: false, tile: o.tile ?? 1 });
      this.solid(cx, cz, run + 0.02, w, { ry, y0: top - hh, y1: top });
    }
    return { x: x + ux * run * n, z: z + uz * run * n, y: y0 + n * rise };
  }

  // ---------- collision (local coords) ----------
  solid(x, z, w, d, o = {}) {
    const ry = o.ry || 0, c = Math.cos(ry), s = Math.sin(ry), hw = w / 2, hd = d / 2, pts = [];
    for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
      const px = x + lx * c + lz * s, pz = z - lx * s + lz * c; // same rotation convention as three.js
      const [wx, wz] = this.toWorld(px, pz); pts.push(wx, wz);
    }
    this.col.addPolygon(pts, this.oy + (o.y0 ?? 0), this.oy + (o.y1 ?? 3));
    return this;
  }
  solidPoly(poly, y0 = 0, y1 = 3) { const pts = []; for (const [x, z] of poly) pts.push(...this.toWorld(x, z)); this.col.addPolygon(pts, this.oy + y0, this.oy + y1); return this; }
  solidCircle(x, z, r, y0 = 0, y1 = 3) { const [wx, wz] = this.toWorld(x, z); this.col.addCircle(wx, wz, r, this.oy + y0, this.oy + y1); return this; }
  /** Walkable slab (top at y) over a polygon. */
  walkable(poly, y, thick = 0.3) { return this.solidPoly(poly, y - thick, y); }

  // ---------- people ----------
  /** Static person. pose: 'sit' (seat surface at y), 'stand', 'walk' (in place), 'lawn' (floor sit). ry = facing. */
  person(x, y, z, ry, o = {}) {
    const r = this.rand, pose = POSE[o.pose || 'stand'] ?? 3;
    this.people.push({ x, y: y + (pose === 2 ? -0.47 + 0.02 : 0), z, ry, pose, top: o.top || TOPS[Math.floor(r() * TOPS.length)],
      bits: o.bits ?? ((r() < (o.phone ?? 0.25) ? 1 : 0) | (r() < 0.55 ? 2 : 0) | (r() < 0.4 ? 4 : 0) | (r() < (o.pack ?? 0.15) ? 32 : 0)),
      h: o.h ?? (0.92 + r() * 0.15), g: 0.9 + r() * 0.24, key: r(), ph0: r() * 6.283, head: o.head ?? (r() - 0.5) * 0.6, freq: 0 });
    return this;
  }
  /** Person walking a polyline [[x,z],...] at height y (looping, or ping-pong if o.pingpong). */
  walker(path, o = {}) {
    const r = this.rand;
    const p = { path, y: o.y ?? 0, speed: o.speed ?? (1.1 + r() * 0.4), pong: !!o.pingpong, s: o.offset ?? r() * 1000, dir: 1, cum: [0] };
    for (let i = 1; i < path.length; i++) p.cum.push(p.cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    if (!o.pingpong) p.cum.push(p.cum[path.length - 1] + Math.hypot(path[0][0] - path[path.length - 1][0], path[0][1] - path[path.length - 1][1]));
    this.person(path[0][0], p.y, path[0][1], 0, { ...o, pose: 'walk' });
    p.person = this.people[this.people.length - 1];
    p.person.freq = (Math.PI * 2 * p.speed) / (1.45 * p.person.h);
    this.walkers.push(p);
    return this;
  }

  onUpdate(fn) { this.updaters.push(fn); }

  // ---------- finish ----------
  finish() {
    for (const [name, list] of this.parts) {
      if (!list.length) continue;
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!geo) { console.warn('[interior] merge failed', this.key, name); continue; }
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, this.mat(name));
      mesh.name = name; mesh.receiveShadow = true; mesh.castShadow = false;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      this.group.add(mesh);
    }
    for (const m of this.extra) this.group.add(m);
    if (this.people.length) this._buildPeople();
    this.group.updateMatrixWorld(true);
    return this.group;
  }
  // Two instanced meshes (full detail near the camera, low-poly far mesh) re-sorted every 0.25 s; attribute
  // changes (pose / freq / key / bits / top) go through the person record + K.touchPeople().
  _buildPeople() {
    PED_GEO = PED_GEO || pedestrianGeometry();
    PED_FAR = PED_FAR || pedestrianGeometryFar();
    PED_MAT = PED_MAT || crowdMaterials(this.ctx, { value: 0 }).m;
    const n = this.people.length;
    const mk = (base, name) => {
      const geo = base.clone();
      const iPal = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
      const iAux = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
      const iGrk = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      geo.setAttribute('iPal', iPal); geo.setAttribute('iAux', iAux); geo.setAttribute('iGrk', iGrk);
      const mesh = new THREE.InstancedMesh(geo, PED_MAT, n);
      mesh.name = name; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      return { mesh, iPal, iAux };
    };
    this._pp = [mk(PED_GEO, 'interior-people'), mk(PED_FAR, 'interior-people-far')];
    this.peopleMesh = this._pp[0].mesh;
    this._lodT = 0; this._sort();
  }
  touchPeople() { this._lodT = 0; }
  _sort() {
    const cam = this.ctx.camera.position, [cx, cz] = this.toLocal(cam.x, cam.z), cy = cam.y - this.oy, NEAR = 26;
    const k = [0, 0], col = new THREE.Color();
    for (const p of this.people) {
      const d = Math.hypot(p.x - cx, p.z - cz, (p.y + 1) - cy), L = d < NEAR ? 0 : 1, T = this._pp[L], i = k[L]++;
      p.lod = L; p.i = i;
      col.set(p.top); T.mesh.instanceColor.setXYZ(i, col.r, col.g, col.b);
      T.iPal.setXYZW(i, p.key, p.bits, p.ph0, p.freq);
      T.iAux.setXYZW(i, p.pose, p.head, L, 0);
      this._writeOne(p);
    }
    for (let L = 0; L < 2; L++) {
      const T = this._pp[L]; T.mesh.count = k[L];
      T.mesh.instanceColor.needsUpdate = true; T.iPal.needsUpdate = true; T.iAux.needsUpdate = true; T.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  _writeOne(p) {
    const M = this._pp[p.lod].mesh.instanceMatrix.array;
    const o = p.i * 16, cs = Math.cos(p.ry), sn = Math.sin(p.ry), g = p.g, gz = 1 + (g - 1) * 0.6;
    M[o] = cs * g; M[o + 1] = 0; M[o + 2] = -sn * g; M[o + 3] = 0;
    M[o + 4] = 0; M[o + 5] = p.h; M[o + 6] = 0; M[o + 7] = 0;
    M[o + 8] = sn * gz; M[o + 9] = 0; M[o + 10] = cs * gz; M[o + 11] = 0;
    M[o + 12] = p.x; M[o + 13] = p.y; M[o + 14] = p.z; M[o + 15] = 1;
  }
  /** Re-write moving people's matrices (walkers always; pass all=true after moving static people). */
  _writePeople(all) {
    if (!this._pp) return;
    if (all) for (const p of this.people) this._writeOne(p); else for (const k of this.walkers) this._writeOne(k.person);
    this._pp[0].mesh.instanceMatrix.needsUpdate = true; this._pp[1].mesh.instanceMatrix.needsUpdate = true;
  }
  update(dt, env) {
    if (this.walkers.length && this.peopleMesh) {
      for (const k of this.walkers) {
        const total = k.cum[k.cum.length - 1]; if (total <= 0) continue;
        k.s += k.speed * dt;
        let s = k.s % (k.pong ? total * 2 : total); if (k.pong && s > total) s = total * 2 - s;
        const back = k.pong && (k.s % (total * 2)) > total;
        let i = 1; while (i < k.cum.length - 1 && k.cum[i] < s) i++;
        const a = k.path[(i - 1) % k.path.length], b = k.path[i % k.path.length];
        const seg = k.cum[i] - k.cum[i - 1] || 1, t = (s - k.cum[i - 1]) / seg;
        const p = k.person;
        p.x = a[0] + (b[0] - a[0]) * t; p.z = a[1] + (b[1] - a[1]) * t;
        const dx = (b[0] - a[0]) * (back ? -1 : 1), dz = (b[1] - a[1]) * (back ? -1 : 1);
        const want = Math.atan2(dx, dz); let d = want - p.ry; d = Math.atan2(Math.sin(d), Math.cos(d));
        p.ry += d * Math.min(1, dt * 8);
      }
      this._writePeople(false);
    }
    for (const u of this.updaters) u(dt, env);
    if (this._pp && (this._lodT -= dt) <= 0) { this._lodT = 0.25; this._sort(); }
  }
}

// world-ish UVs from local positions: project on the dominant normal axis, `s` metres per texture repeat
function tileUV(g, s) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u / s, v / s);
  }
  uv.needsUpdate = true;
}
