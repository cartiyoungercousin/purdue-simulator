// Trees, shrubs and clipped hedges.
//  near  (< ~60 m): procedural branching models with photo bark + leaf/needle cards, all species, shrubs and hedges
//        in ONE BatchedMesh (one draw call + one shadow draw); per-instance visibility updated when the camera moves.
//  far : one instanced billboard-impostor mesh (atlas baked at startup from the near models), crossfaded by a
//        complementary dither in both shaders.
// Seasons come from seasons.js (WU.uSeasonV / uLitter); textures from veg_textures.js (procedural, then photo).
import * as THREE from 'three';
import { rng, hash1, hash2, Grid, ccw, cleanRing, signedArea, pointInPoly, bbox, yieldFrame, Batch } from './util.js';
import { layerY } from './ground.js';
import { patch, weatherGLSL } from './shaders.js';
import { initVegTextures, loadPhotoTextures, onVegTextures, VT } from './veg_textures.js';
import { SPECIES, SP, buildSpeciesGeometries, buildHedgeGeometry } from './veg_trees.js';
import { VU, nearMaterial, nearDepthMaterial, setPhotoGains } from './veg_shaders.js';
import { setupImpostorUniforms, bakeImpostors, buildImpostorMesh } from './veg_impostor.js';

// ---------------------------------------------------------------- generic instance LOD set (used by other modules)
export class InstanceSet {
  constructor(hiGeo, loGeo, mat, cap) {
    this.hiGeo = hiGeo; this.loGeo = loGeo; this.mat = mat;
    this.n = 0;
    this.xs = new Float32Array(cap); this.zs = new Float32Array(cap);
    this.mats = new Float32Array(cap * 16); this.cols = new Float32Array(cap * 3);
    this.cap = cap;
    this.attrs = [];
  }
  /** extra per-instance attribute (src indexed like add() order); reordered along with the visible subset */
  setInstanceAttr(name, size, src) { this.attrs.push({ name, size, src, dst: null }); }
  add(m4, color, x, z) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    m4.toArray(this.mats, i * 16);
    this.cols[3 * i] = color.r; this.cols[3 * i + 1] = color.g; this.cols[3 * i + 2] = color.b;
    this.xs[i] = x; this.zs[i] = z;
  }
  finalize(parent, castHi) {
    const mk = (g) => {
      const m = new THREE.InstancedMesh(g, this.mat, Math.max(1, this.n));
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, this.n) * 3), 3);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      m.frustumCulled = false;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    this.hi = this.n ? mk(this.hiGeo) : null;
    this.lo = this.n && this.loGeo ? mk(this.loGeo) : null;
    if (this.hi) this.hi.castShadow = castHi;
    if (this.hi) for (const a of this.attrs) {
      a.dst = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, this.n) * a.size), a.size);
      a.dst.setUsage(THREE.DynamicDrawUsage);
      this.hiGeo.setAttribute(a.name, a.dst);
    }
  }
  update(px, pz, hiD, loD) {
    if (!this.hi) return;
    const hi2 = hiD * hiD, lo2 = loD * loD;
    const hm = this.hi.instanceMatrix.array, hc = this.hi.instanceColor.array;
    const lm = this.lo ? this.lo.instanceMatrix.array : null, lc = this.lo ? this.lo.instanceColor.array : null;
    let nh = 0, nl = 0;
    const M = this.mats, C = this.cols;
    for (let i = 0; i < this.n; i++) {
      const dx = this.xs[i] - px, dz = this.zs[i] - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < hi2) {
        for (let k = 0; k < 16; k++) hm[nh * 16 + k] = M[i * 16 + k];
        hc[nh * 3] = C[i * 3]; hc[nh * 3 + 1] = C[i * 3 + 1]; hc[nh * 3 + 2] = C[i * 3 + 2];
        for (const a of this.attrs) for (let k = 0; k < a.size; k++) a.dst.array[nh * a.size + k] = a.src[i * a.size + k];
        nh++;
      } else if (lm && d2 < lo2) {
        for (let k = 0; k < 16; k++) lm[nl * 16 + k] = M[i * 16 + k];
        lc[nl * 3] = C[i * 3]; lc[nl * 3 + 1] = C[i * 3 + 1]; lc[nl * 3 + 2] = C[i * 3 + 2];
        nl++;
      }
    }
    this.hi.count = nh;
    this.hi.instanceMatrix.needsUpdate = true; this.hi.instanceColor.needsUpdate = true;
    for (const a of this.attrs) a.dst.needsUpdate = true;
    if (this.lo) { this.lo.count = nl; this.lo.instanceMatrix.needsUpdate = true; this.lo.instanceColor.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- species choice
const HEIGHT = { oak: [12, 20], maple: [10, 17], locust: [10, 15], crabapple: [4.5, 6.5], redbud: [5, 7.5], elm: [14, 22], linden: [10, 16], ginkgo: [9, 15], spruce: [9, 18], pine: [12, 21], thuja: [4.5, 8] };

// Mix of a Midwest campus: oaks, sugar/red maples, honey locust, elms, lindens, ginkgo, crabapples and redbuds, with
// spruce/pine groups and arborvitae screens near buildings. Plantings come in groups: inside a ~45 m cell a single
// species often repeats (an avenue of locusts, a grove of oaks).
const CAMPUS = [['oak', 0.2], ['maple', 0.22], ['locust', 0.13], ['elm', 0.09], ['linden', 0.1], ['ginkgo', 0.05], ['crabapple', 0.12], ['redbud', 0.09]];
const WOOD = [['oak', 0.4], ['maple', 0.3], ['elm', 0.12], ['locust', 0.08], ['linden', 0.1]];
const pickW = (tab, u) => { for (const [k, w] of tab) { if (u < w) return SP[k]; u -= w; } return SP[tab[0][0]]; };
function pickSpecies(r, isWood, nb5, nb12, clus) {
  const conP = isWood ? 0.14 : Math.min(0.62, 0.12 + (nb5 ? 0.22 : 0) + (nb12 ? 0.1 : 0) + (clus > 0.8 ? 0.32 : 0));
  if (r() < conP) {
    const c = r();
    return nb5 && c < 0.45 ? SP.thuja : c < 0.62 ? SP.spruce : SP.pine;
  }
  const d = r();
  if (isWood) return pickW(WOOD, d);
  if (hash1(d * 7919.3) < 0.4) return pickW(CAMPUS, (clus * 7.13) % 1); // the group's species (no extra r(): sizes/yaws stay put)
  return pickW(CAMPUS, d);
}

// ---------------------------------------------------------------- main
export async function buildVegetation(ctx, parent, helpers) {
  const { data, quality } = ctx;
  const detail = quality.detail || 'high';
  const density = quality.treeDensity ?? 1;
  const { inBuilding, nearRoad } = helpers;
  initVegTextures(ctx);

  // fade bands (near model -> impostor) per quality
  const band = detail === 'high' ? [52, 64, 34, 44] : detail === 'med' ? [40, 50, 26, 34] : [26, 34, 16, 22];
  VU.uFadeN.value.set(...band);
  VU.uFar.value.set(Math.min(quality.drawDistance || 1600, 2400), detail === 'high' ? 260 : 180);
  const hedgeD = detail === 'high' ? 170 : detail === 'med' ? 120 : 0;

  const geos = buildSpeciesGeometries(detail);
  // scale trees by the real model height (the crown envelope is irregular), so target heights are met exactly
  geos.forEach((g, i) => { if (!SPECIES[i].shrub) SPECIES[i].H = g.boundingBox.max.y; });
  const hedgeGeo = buildHedgeGeometry();
  setupImpostorUniforms(geos);
  await yieldFrame();
  ctx.progress(0.2, 'Planting trees');

  // ---- tree positions: OSM points + extra woodland trees
  const trees = data.trees;
  const nData = trees.length / 2;
  const extra = [];
  const spacing = new Grid(8);
  for (let i = 0; i < nData; i++) spacing.add(trees[2 * i], trees[2 * i + 1], [trees[2 * i], trees[2 * i + 1]]);
  const farFrom = (x, z, d) => !spacing.query(x, z, d, (p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < d * d);
  const maxExtra = Math.round((detail === 'high' ? 2600 : detail === 'med' ? 1600 : 700) * density);
  for (const a of data.areas) {
    if (a.t !== 'wood' || extra.length >= maxExtra * 2) continue;
    const ring = ccw(cleanRing(a.p));
    if (ring.length < 6) continue;
    const area = Math.abs(signedArea(ring));
    const r = rng(hash2(ring[0], ring[1]));
    const want = Math.min(400, Math.floor((area / 150) * density));
    const [x0, z0, x1, z1] = bbox(ring);
    let placed = 0;
    for (let t = 0; t < want * 3 && placed < want && extra.length < maxExtra * 2; t++) {
      const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
      if (!pointInPoly(x, z, ring, a.holes)) continue;
      if (!farFrom(x, z, 4.2)) continue;
      if (inBuilding(x, z) || nearRoad(x, z, 1.5)) continue;
      spacing.add(x, z, [x, z]);
      extra.push(x, z);
      placed++;
    }
  }
  const all = new Float32Array(nData * 2 + extra.length);
  all.set(trees); all.set(extra, nData * 2);
  const nAll = all.length / 2;
  await yieldFrame();
  ctx.progress(0.4, 'Planting trees');

  // instance records: [x, z, yaw, sH, species, sW, tint, rnd] (impostor layout) + near matrix/colour
  const inst = []; // {g, x, z, m, col, cls}
  const imp = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const nearBld = (x, z, d) => inBuilding(x + d, z) || inBuilding(x - d, z) || inBuilding(x, z + d) || inBuilding(x, z - d);
  let kept = 0;
  for (let i = 0; i < nAll; i++) {
    const x = all[2 * i], z = all[2 * i + 1];
    const h = hash2(x, z);
    if (h > density && i < nData) continue;
    if (inBuilding(x, z)) continue;
    const isWood = i >= nData;
    const r = rng(h);
    const nb5 = !isWood && nearBld(x, z, 5.5), nb12 = !isWood && !nb5 && nearBld(x, z, 12);
    const clus = hash1(Math.floor(x / 45) * 7919 + Math.floor(z / 45) * 104729);
    const sp = pickSpecies(r, isWood, nb5, nb12, clus);
    const S = SPECIES[sp];
    const [h0, h1] = HEIGHT[S.key];
    const targetH = h0 + Math.pow(r(), 0.8) * (h1 - h0);
    const sH = targetH / S.H;
    const sW = sH * (0.85 + r() * 0.3);
    const yaw = r() * Math.PI * 2;
    pv.set(x, 0, z); q.setFromAxisAngle(Y, yaw); sc.set(sW, sH, sW);
    m4.compose(pv, q, sc);
    const v = 0.88 + r() * 0.24;
    col.setRGB(v * (0.96 + r() * 0.08), v, v * (0.92 + r() * 0.12));
    if (sp === SP.spruce && r() < 0.3) col.setRGB(v * 0.82, v * 0.97, v * 1.25); // blue spruce
    inst.push({ g: sp, x, z, m: m4.clone(), r: col.r, gg: col.g, b: col.b, cls: 0 });
    imp.push(x, z, yaw, sH, sp, sW, (col.r + col.g + col.b) / 3, r());
    ctx.collide.addCircle(x, z, (S.collide || 0.3) * Math.max(0.7, sW), 0, 4);
    kept++;
  }
  const nTrees = inst.length;

  // ---- shrubs & foundation hedges (+ mulch beds)
  let nShrubs = 0, nHedges = 0;
  let bedMesh = null;
  if (detail !== 'low') {
    const cap = detail === 'high' ? 16000 : 6000;
    const r = rng(0.4242);
    const beds = detail === 'high' ? new Batch({ aLayer: 1 }) : null;
    const bedY = layerY(11.9);
    const bedQuad = (x, z, dx, dz, len) => {
      const hl = len / 2, hw = 0.85, nx = dz, nz = -dx;
      const P = [[x - dx * hl - nx * hw, z - dz * hl - nz * hw, 0], [x + dx * hl - nx * hw, z + dz * hl - nz * hw, 0], [x + dx * hl + nx * hw, z + dz * hl + nz * hw, 1], [x - dx * hl + nx * hw, z - dz * hl + nz * hw, 1]];
      const o = beds.n;
      for (const p of P) beds.vert(p[0], bedY, p[1], 0, 1, 0, p[2], 0, null, { aLayer: [11.9] });
      const cy = (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]) - (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]);
      if (cy > 0) { beds.tri(o, o + 1, o + 2); beds.tri(o, o + 2, o + 3); } else { beds.tri(o, o + 2, o + 1); beds.tri(o, o + 3, o + 2); }
    };
    const addShrub = (x, z, s, sy, tint, type) => {
      const g = type === 'yew' ? SP.yew : SP.shrub;
      const yaw = r() * 6.28;
      pv.set(x, 0, z); q.setFromAxisAngle(Y, yaw); sc.set(s, sy, s);
      inst.push({ g, x, z, m: new THREE.Matrix4().compose(pv, q, sc), r: tint[0], gg: tint[1], b: tint[2], cls: 1 });
      imp.push(x, z, yaw, sy, g, s, (tint[0] + tint[1] + tint[2]) / 3, r());
      nShrubs++;
    };
    const addHedge = (x, z, yaw, len, hgt, dep, tint) => {
      pv.set(x, 0, z); q.setFromAxisAngle(Y, yaw); sc.set(len, hgt, dep);
      inst.push({ g: -1, x, z, m: new THREE.Matrix4().compose(pv, q, sc), r: tint[0], gg: tint[1], b: tint[2], cls: 2 });
      nHedges++;
    };
    // Greek houses get foundation planting too, kept clear of the porch / steps around the front door
    let fronts = new Map();
    try { fronts = (await import('../landmarks/greek.js')).greekFronts(data); } catch (e) { console.warn('[veg] greek fronts', e); }
    for (const b of data.buildings) {
      const greek = b.lm === 'greek', fr = greek ? fronts.get(b) : null;
      if (greek && !fr) continue;
      if ((b.lm && !greek) || !(b.k === 'univ' || b.k === 'dorm' || b.k === 'church' || b.k === 'apt' || greek)) continue;
      if (nShrubs + nHedges >= cap) break;
      const ring = ccw(cleanRing(b.p));
      const area = Math.abs(signedArea(ring));
      if (area < 400 || (b.mh || 0) > 0) continue;
      const n = ring.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = ring[2 * i], az = ring[2 * i + 1], bx = ring[2 * j], bz = ring[2 * j + 1];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 7 || hash1(i * 31 + Math.round(ax * 7)) > (greek ? 0.8 : b.n ? 0.38 : 0.2)) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L, nx = dz, nz = -dx;
        const kind = r();
        const hgt = 0.8 + r() * 0.45, dep = 0.85 + r() * 0.3;
        for (let t = 1.0; t < L - 1.0; t += 1.5 + r() * 0.5) {
          const x = ax + dx * t + nx * 1.05, z = az + dz * t + nz * 1.05;
          if (nearRoad(x, z, 0.6) || inBuilding(x, z)) continue;
          if (fr) { const ex = x - fr.door[0], ez = z - fr.door[1]; if (ex * ex + ez * ez < 8.5 * 8.5 && ex * fr.n[0] + ez * fr.n[1] > -1.5) continue; }
          if (beds) bedQuad(x, z, dx, dz, 2.1);
          const v = 0.82 + r() * 0.3;
          let tint = [v, v * (0.96 + r() * 0.08), v * 0.92];
          if (kind < 0.5) {
            if (kind > 0.42) tint = [v * 1.45, v * 0.7, v * 0.62]; // burgundy barberry
            const s = 0.8 + r() * 0.4;
            addShrub(x, z, s, s * (0.8 + r() * 0.4), tint, kind < 0.25 ? 'yew' : 'shrub');
          } else {
            addHedge(x, z, -Math.atan2(dz, dx), 2.15, hgt, dep, tint);
          }
        }
      }
    }
    for (const a of data.areas) {
      if (nShrubs + nHedges >= cap) break;
      if (!(a.t === 'park' || a.t === 'wood' || a.t === 'grass')) continue;
      const ring = ccw(cleanRing(a.p));
      if (ring.length < 6) continue;
      const area = Math.abs(signedArea(ring));
      if (area > 300000) continue;
      const want = Math.min(60, Math.floor(area / (a.t === 'wood' ? 250 : 1400)));
      const [x0, z0, x1, z1] = bbox(ring);
      for (let t = 0, placed = 0; t < want * 3 && placed < want; t++) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
        if (!pointInPoly(x, z, ring, a.holes) || nearRoad(x, z, 1.2) || inBuilding(x, z)) continue;
        const k = 1 + Math.floor(r() * 3);
        for (let c = 0; c < k; c++) {
          const cx = x + (r() - 0.5) * 2.4, cz = z + (r() - 0.5) * 2.4;
          const s = 0.7 + r() * 0.7;
          const v = 0.78 + r() * 0.35;
          addShrub(cx, cz, s, s * (0.7 + r() * 0.5), [v * (a.t === 'wood' ? 1.08 : 1), v, v * 0.86], r() < 0.3 ? 'yew' : 'shrub');
        }
        placed++;
      }
    }
    if (beds && !beds.empty) {
      const bm = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
      patch(bm, {
        key: 'world-bed-v2', world: true, layerBias: true, clouds: true,
        uniforms: { tDirt: { value: helpers.textures.dirt }, uSnow: ctx.uniforms.uSnow, uWet: ctx.uniforms.uWet },
        vertexPars: 'varying float vAcross;',
        vBegin: 'vAcross = uv.x;',
        fragmentPars: 'uniform sampler2D tDirt; uniform float uSnow; uniform float uWet; varying float vAcross;',
        frag: {
          color_fragment: {
            after: `
              vec3 mul_ = texture2D(tDirt, vWPos.xz * 0.7).rgb * vec3(0.3, 0.2, 0.13);
              vec2 fg_ = vWPos.xz * 6.0;
              float fh_ = wHash12(floor(fg_));
              float fw_ = fwidth(fg_.x);
              float dm_ = step(fh_, 0.09) * (1.0 - smoothstep(0.1, 0.2, length(fract(fg_) - 0.5))) * (1.0 - smoothstep(0.2, 0.6, fw_));
              vec3 fc_ = fh_ < 0.03 ? vec3(0.5, 0.18, 0.58) : (fh_ < 0.06 ? vec3(0.9, 0.88, 0.84) : vec3(0.72, 0.1, 0.14));
              vec3 c_ = mix(mul_, fc_, dm_);
              c_ = mix(c_, vec3(0.55, 0.53, 0.5), smoothstep(0.9, 0.94, vAcross));
              diffuseColor.rgb = c_;
            `,
          },
          lights_physical_fragment: { before: weatherGLSL(1.0, 0.3, 0.4) },
        },
      });
      bedMesh = new THREE.Mesh(beds.toGeometry(), bm);
      bedMesh.receiveShadow = true;
      bedMesh.matrixAutoUpdate = false;
      parent.add(bedMesh);
    }
  }
  await yieldFrame();
  ctx.progress(0.7, 'Growing canopies');

  // ---- near BatchedMesh
  const geoList = [...geos, hedgeGeo];
  const HEDGE_G = geos.length;
  let vCount = 0, iCount = 0;
  for (const g of geoList) { vCount += g.attributes.position.count; iCount += g.index.count; }
  const nInst = inst.length;
  const castNear = !!quality.shadows && detail !== 'low';
  const near = new THREE.BatchedMesh(Math.max(1, nInst), vCount, iCount, nearMaterial(ctx));
  near.customDepthMaterial = nearDepthMaterial(ctx);
  near.name = 'veg-near';
  near.frustumCulled = false;
  near.castShadow = castNear;
  near.receiveShadow = true;
  near.matrixAutoUpdate = false;
  const gid = geoList.map((g) => near.addGeometry(g));
  const ids = new Int32Array(nInst);
  const xs = new Float32Array(nInst), zs = new Float32Array(nInst), cls = new Uint8Array(nInst), vis = new Uint8Array(nInst);
  for (let i = 0; i < nInst; i++) {
    const it = inst[i];
    const id = near.addInstance(gid[it.g < 0 ? HEDGE_G : it.g]);
    near.setMatrixAt(id, it.m);
    col.setRGB(it.r + it.cls * 4, it.gg, it.b);
    near.setColorAt(id, col);
    near.setVisibleAt(id, false);
    ids[i] = id; xs[i] = it.x; zs[i] = it.z; cls[i] = it.cls;
  }
  parent.add(near);
  inst.length = 0;

  // ---- impostors (trees + loose shrubs)
  const impMesh = buildImpostorMesh(ctx, imp);
  impMesh.castShadow = castNear;
  parent.add(impMesh);

  // ---- bake now (procedural textures), re-bake when the photo textures arrive
  let baked = false;
  const bake = () => {
    try { baked = bakeImpostors(ctx.renderer, geos) || baked; } catch (e) { console.warn('[veg] impostor bake failed', e); }
    if (!baked) { VU.uFadeN.value.set(1e5, 1e5 + 1, 1e5, 1e5 + 1); impMesh.visible = false; } // no impostors: near models everywhere
  };
  bake();
  onVegTextures((ok) => { setPhotoGains(VT.uPhoto.value > 0.5); if (ok[0] || ok[1]) bake(); });
  loadPhotoTextures(ctx);

  // ---- per-frame
  const r2 = new Float32Array(3);
  const setRanges = () => {
    const f = VU.uFadeN.value;
    r2[0] = (f.y + 4) ** 2; r2[1] = (f.w + 3) ** 2; r2[2] = hedgeD * hedgeD;
  };
  setRanges();
  let lastX = Infinity, lastZ = Infinity;
  const updateVis = (px, pz) => {
    setRanges();
    for (let i = 0; i < nInst; i++) {
      const dx = xs[i] - px, dz = zs[i] - pz;
      const v = dx * dx + dz * dz < r2[cls[i]] ? 1 : 0;
      if (v !== vis[i]) { vis[i] = v; near.setVisibleAt(ids[i], v === 1); }
    }
  };
  if (typeof console !== 'undefined') console.info(`[veg] species tris: ${geos.map((g, i) => SPECIES[i].key + ' ' + g.index.count / 3).join(', ')}; hedge ${hedgeGeo.index.count / 3}; ${nTrees} trees, ${nShrubs} shrubs, ${nHedges} hedge segments`);

  return {
    count: kept,
    bushCount: nShrubs + nHedges,
    near, impostors: impMesh,
    update(dt, env, force = false) {
      const cam = env.camera;
      const p = cam && cam.position ? cam.position : env.player;
      const px = p ? p.x : 0, pz = p ? p.z : 0;
      VU.uViewPos.value.set(px, p ? p.y : 0, pz);
      const moved = (px - lastX) ** 2 + (pz - lastZ) ** 2;
      if (force || moved > 9) { lastX = px; lastZ = pz; updateVis(px, pz); }
      const w = env.weather;
      const target = w === 'rain' || w === 'snow' || w === 'storm' ? 1.8 : w === 'cloudy' ? 1.25 : 1.0;
      VU.uWind.value += (target - VU.uWind.value) * Math.min(1, dt * 0.5);
    },
  };
}
