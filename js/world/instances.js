// View-culled instancing. Every repeated static prop (lamps, parked cars, bikes, benches, signals, roof units, ...) lives
// in an InstanceSet: update() picks the instances inside each LOD's distance (cheap, only when the player has moved), and
// once per frame cullInstances() packs the ones inside the camera's view to the front of the instance buffers. Casters
// just outside the view follow them, and only the shadow passes draw those (their shadows can still reach the view).
// Nothing is re-packed or uploaded while the camera holds still.
import * as THREE from 'three';

const SETS = [];
const _q = new THREE.Quaternion(), _p = new THREE.Vector3(1e9, 0, 0), _cam = new THREE.PerspectiveCamera(), _pm = new THREE.Matrix4(), _fr = new THREE.Frustum();
const PL = new Float32Array(20);                 // 5 planes: left, right, top, bottom, near
const MOVE = 1.5, TURN = Math.cos(1.6 * Math.PI / 180), GROW = 5; // re-pack after 1.5 m / ~3.2 deg; the view is widened by 5 deg to cover it
const SHADOW_OUT = 55;                           // m: casters outside the view but this close still cast
let _fov = 0, _asp = 0, viewId = 0;
export const cullStats = { packs: 0, sets: 0 };

function planes(camera) {
  _cam.fov = Math.min(150, camera.fov + GROW * 2); _cam.aspect = camera.aspect * 1.04; _cam.near = 0.1; _cam.far = 6000;
  _cam.updateProjectionMatrix();
  _cam.position.copy(camera.position); _cam.quaternion.copy(camera.quaternion); _cam.updateMatrixWorld();
  _fr.setFromProjectionMatrix(_pm.multiplyMatrices(_cam.projectionMatrix, _cam.matrixWorldInverse));
  // three's order: right, left, bottom, top, far, near
  for (let i = 0, k = 0; i < 6; i++) { if (i === 4) continue; const p = _fr.planes[i]; PL[k++] = p.normal.x; PL[k++] = p.normal.y; PL[k++] = p.normal.z; PL[k++] = p.constant; }
}

/** once per frame, after the camera has its final pose and before rendering */
export function cullInstances(camera) {
  const turned = Math.abs(_q.dot(camera.quaternion)) < TURN;
  if (turned || _p.distanceToSquared(camera.position) > MOVE * MOVE || _fov !== camera.fov || _asp !== camera.aspect) {
    _q.copy(camera.quaternion); _p.copy(camera.position); _fov = camera.fov; _asp = camera.aspect;
    planes(camera); viewId++;
  }
  if (!viewId) return;
  for (let i = 0; i < SETS.length; i++) SETS[i]._cull(camera);
}

const beforeShadow = function () { this.count = this.userData.nShadow; };
const afterShadow = function () { this.count = this.userData.nView; };

let _out = new Int32Array(4096);
class Lod {
  constructor(set, geo, cast) {
    this.set = set; this.cand = new Int32Array(Math.max(1, set.n)); this.nc = 0;
    const n = Math.max(1, set.n);
    const m = this.mesh = new THREE.InstancedMesh(geo, set.mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (set.cols) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = !!cast; m.visible = false;
    m.userData.nView = 0; m.userData.nShadow = 0;
    if (cast) { m.onBeforeShadow = beforeShadow; m.onAfterShadow = afterShadow; }
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    this.rad = geo.boundingSphere.center.length() + geo.boundingSphere.radius;
    this.attrs = null; this.cast = !!cast;
  }
  pack(px, pz) {
    const s = this.set, m = this.mesh, cast = this.cast, r = this.rad * s.maxScale + MOVE + 0.5, X = s.xs, Y = s.ys, Z = s.zs, C = this.cand;
    if (_out.length < this.nc) _out = new Int32Array(this.nc * 2);
    let nv = 0, no = 0, m2 = Infinity;
    const M = m.instanceMatrix.array, K = m.instanceColor ? m.instanceColor.array : null;
    const SM = s.mats, SC = s.cols, A = this.attrs, so2 = SHADOW_OUT * SHADOW_OUT;
    const put = (i, k) => {
      const a = i * 16, b = k * 16;
      for (let j = 0; j < 16; j++) M[b + j] = SM[a + j];
      if (K) { K[3 * k] = SC[3 * i]; K[3 * k + 1] = SC[3 * i + 1]; K[3 * k + 2] = SC[3 * i + 2]; }
      if (A) for (const t of A) for (let j = 0; j < t.size; j++) t.dst.array[k * t.size + j] = t.src[i * t.size + j];
    };
    for (let c = 0; c < this.nc; c++) {
      const i = C[c], x = X[i], y = Y[i], z = Z[i];
      let inV = true;
      for (let p = 0; p < 20; p += 4) if (PL[p] * x + PL[p + 1] * y + PL[p + 2] * z + PL[p + 3] < -r) { inV = false; break; }
      if (cast) { const d2 = (x - px) * (x - px) + (z - pz) * (z - pz); if (d2 < m2) m2 = d2; }
      if (inV) put(i, nv++);
      else if (cast && (x - px) * (x - px) + (z - pz) * (z - pz) < so2) _out[no++] = i;
    }
    for (let k = 0; k < no; k++) put(_out[k], nv + k);
    const tot = nv + no;
    m.userData.nView = nv; m.userData.nShadow = tot; m.count = nv;
    m.visible = tot > 0; m.castShadow = cast && m2 < 230 * 230;   // out of every shadow cascade's reach
    if (!tot) return;
    const up = (a, size) => { a.clearUpdateRanges(); a.addUpdateRange(0, tot * size); a.needsUpdate = true; };
    up(m.instanceMatrix, 16); if (K) up(m.instanceColor, 3);
    if (A) for (const t of A) up(t.dst, t.size);
  }
}

export class InstanceSet {
  /** @param midGeo optional LOD between hi and lo, used from midD on (see setMid) */
  constructor(hiGeo, loGeo, mat, cap) {
    this.hiGeo = hiGeo; this.loGeo = loGeo; this.mat = mat;
    this.n = 0; this.cap = cap; this.maxScale = 1;
    this.xs = new Float32Array(cap); this.ys = new Float32Array(cap); this.zs = new Float32Array(cap);
    this.mats = new Float32Array(cap * 16); this.cols = new Float32Array(cap * 3);
    this.attrs = []; this.lods = []; this.midGeo = null; this.midD = 0;
    this.view = -1; this.dirty = true;
  }
  /** a lighter model for hi-range instances further than d metres */
  setMid(geo, d) { this.midGeo = geo; this.midD = d; }
  /** extra per-instance attribute (src indexed like add() order); reordered along with the visible subset */
  setInstanceAttr(name, size, src) { this.attrs.push({ name, size, src }); }
  add(m4, color, x, z) {
    if (this.n >= this.cap) return;
    const i = this.n++, e = m4.elements;
    m4.toArray(this.mats, i * 16);
    this.cols[3 * i] = color.r; this.cols[3 * i + 1] = color.g; this.cols[3 * i + 2] = color.b;
    this.xs[i] = x; this.ys[i] = e[13]; this.zs[i] = z;
    this.maxScale = Math.max(this.maxScale, Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
  }
  finalize(parent, castHi) {
    this.hi = this.mid = this.lo = null;
    if (!this.n) return;
    const mk = (geo, cast) => {
      let attrs = null;
      if (this.attrs.length) {
        // the geometry may be shared: give this mesh its own shell with the per-instance attributes
        const g = new THREE.BufferGeometry(); g.index = geo.index;
        for (const k in geo.attributes) if (!geo.attributes[k].isInstancedBufferAttribute) g.setAttribute(k, geo.attributes[k]);
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox;
        attrs = this.attrs.map((a) => { const dst = new THREE.InstancedBufferAttribute(new Float32Array(this.n * a.size), a.size); dst.setUsage(THREE.DynamicDrawUsage); g.setAttribute(a.name, dst); return { size: a.size, src: a.src, dst }; });
        geo = g;
      }
      const l = new Lod(this, geo, cast);
      l.attrs = attrs;
      parent.add(l.mesh); this.lods.push(l);
      return l;
    };
    const H = mk(this.hiGeo, castHi); this.hi = H.mesh; this._H = H;
    if (this.midGeo) { const m = mk(this.midGeo, castHi); this.mid = m.mesh; this._M = m; }
    if (this.loGeo) { const l = mk(this.loGeo, false); this.lo = l.mesh; this._L = l; }
    SETS.push(this); cullStats.sets = SETS.length;
  }
  /** choose the instances of each LOD around (px, pz) */
  update(px, pz, hiD, loD = 0) {
    if (!this.hi) return;
    const hi2 = hiD * hiD, lo2 = loD * loD, H = this._H, M = this._M, L = this._L, mid2 = M ? Math.min(hiD, this.midD) ** 2 : hi2;
    H.nc = 0; if (M) M.nc = 0; if (L) L.nc = 0;
    for (let i = 0; i < this.n; i++) {
      const dx = this.xs[i] - px, dz = this.zs[i] - pz, d2 = dx * dx + dz * dz;
      if (d2 < mid2) H.cand[H.nc++] = i;
      else if (d2 < hi2) M.cand[M.nc++] = i;
      else if (L && d2 < lo2) L.cand[L.nc++] = i;
    }
    this.dirty = true;
  }
  _cull(camera) {
    if (this.auto) {                       // sets without an owner calling update(): follow the camera themselves
      const p = camera.position, dx = p.x - this.ax, dz = p.z - this.az;
      if (!(dx * dx + dz * dz < 100)) { this.ax = p.x; this.az = p.z; this.update(p.x, p.z, this.auto, 0); }
    }
    if (!this.dirty && this.view === viewId) return;
    this.dirty = false; this.view = viewId;
    for (const l of this.lods) l.pack(_p.x, _p.z);
    cullStats.packs++;
  }
}

/** turn a filled static InstancedMesh into a view-culled set drawn up to `dist` metres (per-instance geometry attributes included) */
export function cullStatic(im, dist, parent = im.parent) {
  const n = im.count, geo = im.geometry;
  const s = new InstanceSet(geo, null, im.material, n);
  const m = new THREE.Matrix4(), c = new THREE.Color(1, 1, 1);
  for (let i = 0; i < n; i++) { im.getMatrixAt(i, m); if (im.instanceColor) im.getColorAt(i, c); s.add(m, c, m.elements[12], m.elements[14]); }
  if (!im.instanceColor && !im.material.userData.tinted) s.cols = null;   // tinted: also drawn with instance colours elsewhere (one shader variant)
  for (const k in geo.attributes) { const a = geo.attributes[k]; if (a.isInstancedBufferAttribute) s.setInstanceAttr(k, a.itemSize, a.array); }
  parent?.remove(im);
  s.finalize(parent, im.castShadow);
  if (!s.hi) return null;
  for (const l of s.lods) { l.mesh.receiveShadow = im.receiveShadow; l.mesh.renderOrder = im.renderOrder; l.mesh.name = im.name; }
  s.auto = dist; s.ax = NaN; s.az = NaN;
  im.dispose();
  return s;
}
