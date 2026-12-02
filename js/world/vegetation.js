// Trees (5 species, hi/lo LOD instancing with distance-based re-binning), shrubs and foundation hedges.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, hash1, hash2, Grid, ccw, cleanRing, signedArea, pointInPoly, bbox, yieldFrame, Batch } from './util.js';
import { layerY } from './ground.js';
import { patch, weatherGLSL, WU } from './shaders.js';

const tmpC = new THREE.Color();
const lin = (h) => { tmpC.set(h); return [tmpC.r, tmpC.g, tmpC.b]; };

// ---------------------------------------------------------------- geometry builders
// every part gets position/normal/color/aLeaf (1 = foliage, 0 = wood) so they merge cleanly
function finish(g, colFn, leaf = 0) {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const lf = new Float32Array(pos.count).fill(leaf);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const c = colFn(v, i);
    col[3 * i] = c[0]; col[3 * i + 1] = c[1]; col[3 * i + 2] = c[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aLeaf', new THREE.BufferAttribute(lf, 1));
  return g;
}

// smooth lumpy displacement (continuous in direction, so shared vertices stay welded)
function lump(x, y, z, s) {
  return Math.sin(x * 2.3 + s) * Math.sin(y * 2.9 + s * 1.7) * Math.sin(z * 2.1 + s * 0.6) * 0.55 +
    Math.sin(x * 5.1 - s) * Math.sin(y * 4.7 + s) * Math.sin(z * 5.3 + s * 2.3) * 0.25;
}

// Foliage sub-blob: noise-displaced, normals bent outward from the crown centre (soft, puffy lighting),
// vertex colour = sun-facing tops lighter, crown interior darker (fake AO), small hue jitter.
function blob(r, detail, c, sy, base, rnd, crownC, crownR) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const seed = rnd() * 100;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).divideScalar(r);
    const f = 1 + lump(v.x, v.y, v.z, seed) * 0.32;
    pos.setXYZ(i, c.x + v.x * r * f, c.y + v.y * r * f * sy, c.z + v.z * r * f);
  }
  const nor = g.attributes.normal;
  const n = new THREE.Vector3(), nb = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.subVectors(v, crownC).divideScalar(crownR);
    n.y *= 0.85;
    nb.subVectors(v, c).divideScalar(r);
    n.multiplyScalar(0.72).addScaledVector(nb, 0.28).normalize();
    n.x += Math.sin(v.x * 3.1 + v.y * 1.7 + seed) * 0.22; n.y += Math.sin(v.y * 2.7 + v.z * 2.3 + seed * 1.3) * 0.18; n.z += Math.sin(v.z * 3.3 + v.x * 1.9 + seed * 0.7) * 0.22;
    n.normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  const tint = 0.92 + rnd() * 0.16;
  return finish(g, (p) => {
    const hT = THREE.MathUtils.clamp((p.y - (crownC.y - crownR)) / (2 * crownR), 0, 1);
    const radial = THREE.MathUtils.clamp(p.distanceTo(crownC) / crownR, 0, 1.15);
    const ao = 0.5 + 0.5 * Math.pow(radial, 1.5);
    const sun = 0.62 + 0.5 * hT;
    const hj = Math.sin(p.x * 1.7 + p.z * 1.3 + seed) * Math.sin(p.y * 2.1 + seed); // smooth hue jitter
    const s = sun * ao * tint;
    return [base[0] * s * (1 + hj * 0.1), base[1] * s * (1 + hj * 0.04), base[2] * s * (1 - hj * 0.08)];
  }, 1);
}

// A crown: dark core blob + n sub-blobs distributed over an ellipsoid shell
function crown(parts, C, rx, ry, rz, n, rMin, rMax, col, det, rnd, sy = 0.9) {
  const CR = Math.max(rx, ry, rz);
  parts.push(blob(Math.min(rx, ry, rz) * 0.82, det, C, 1, col.map((x) => x * 0.8), rnd, C, CR));
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 1.7; // bias toward upper hemisphere
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * golden + rnd() * 0.5;
    const k = 0.58 + rnd() * 0.3;
    const p = new THREE.Vector3(C.x + Math.cos(a) * rr * rx * k, C.y + y * ry * k, C.z + Math.sin(a) * rr * rz * k);
    parts.push(blob(rMin + rnd() * (rMax - rMin), det, p, sy, col, rnd, C, CR));
  }
}

function trunk(h, r0, r1, sides, bark) {
  const g = new THREE.CylinderGeometry(r1, r0, h, sides, 1, true);
  g.translate(0, h / 2, 0);
  return finish(g, (p) => { const s = 0.7 + 0.3 * Math.min(1, p.y / h); return [bark[0] * s, bark[1] * s, bark[2] * s]; });
}

function branch(from, to, r, bark) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r * 0.6, r, len, 5, 1, true);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate(from.x, from.y, from.z);
  return finish(g, () => bark);
}

function cone(r, h, y, segs, col, rnd) {
  const g = new THREE.ConeGeometry(r, h, segs, 2, true);
  g.translate(0, y + h / 2, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const yy = pos.getY(i);
    if (yy < y + h * 0.05) {
      // droop / jitter the skirt
      const x = pos.getX(i), z = pos.getZ(i);
      const k = 0.85 + rnd() * 0.3;
      pos.setXYZ(i, x * k, yy - rnd() * 0.4, z * k);
    }
  }
  g.computeVertexNormals();
  const nor = g.attributes.normal;
  for (let i = 0; i < nor.count; i++) { nor.setY(i, nor.getY(i) + 0.35); }
  for (let i = 0; i < nor.count; i++) { const l = Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)); nor.setXYZ(i, nor.getX(i) / l, nor.getY(i) / l, nor.getZ(i) / l); }
  return finish(g, (p) => { const t = THREE.MathUtils.clamp((p.y - y) / h, 0, 1); const s = 0.6 + 0.55 * t; return [col[0] * s, col[1] * s, col[2] * s]; }, 1);
}

const LEAF_NOISE = /* glsl */`
float lh13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float leafN(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lh13(i), lh13(i + vec3(1,0,0)), f.x), mix(lh13(i + vec3(0,1,0)), lh13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(lh13(i + vec3(0,0,1)), lh13(i + vec3(1,0,1)), f.x), mix(lh13(i + vec3(0,1,1)), lh13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

// Foliage translucency: wrap diffuse + back-scatter toward the sun (canopies glow yellow-green at the rim when
// backlit instead of going black), plus a small ambient lift. Added as emissive (scaled by day + cloud shadow).
const LEAF_LIGHT = /* glsl */`
  {
    vec3 Lw_ = normalize(uSunDirW);
    vec3 Vw_ = normalize(vWPos - cameraPosition);
    vec3 Nw_ = inverseTransformDirection(normal, viewMatrix);
    float day_ = (1.0 - uNight) * smoothstep(-0.04, 0.12, Lw_.y);
    float wrap_ = clamp((dot(Nw_, Lw_) + 0.65) / 1.65, 0.0, 1.0);
    float back_ = pow(clamp(dot(Vw_, Lw_), 0.0, 1.0), 2.5);
    float rimT_ = 1.0 - abs(dot(Nw_, -Vw_));
    float cs_ = cloudShadow(vWPos);
    vec3 lc_ = diffuseColor.rgb;
    totalEmissiveRadiance += lc_ * vLeaf * day_ * cs_ * (vec3(wrap_ * 0.32) + back_ * (0.35 + 1.1 * rimT_) * vec3(1.2, 1.3, 0.62));
    totalEmissiveRadiance += lc_ * (0.05 + 0.05 * vLeaf) * (1.0 - uNight * 0.85);
  }
`;

// leafy breakup: clustered bump + noisy alpha cut where the surface turns away (ragged, leafy silhouettes)
const LEAF_CUT = /* glsl */`
  normal = wBump(normal, lf_ * (0.03 + 0.17 * vLeaf), -vViewPosition);
  if (vLeaf > 0.5 && (vSp < 2.5 || vSp > 3.5)) {
    // deciduous: seasonal foliage density; oaks keep some brown leaves through winter
    float dens_ = vSp < 0.5 ? max(uSeasonV.x, 0.2 * (1.0 - uSeasonV.z)) : uSeasonV.x;
    float fine_ = 1.0 - smoothstep(0.35, 0.8, dens_); // sparse foliage -> small specks instead of clumps
    float dn_ = mix(leafN(vLP * 2.7 + 11.0) * 0.6 + leafN(vLP * 7.0 + vTreeH * 13.0) * 0.4, leafN(vLP * 9.5 + 11.0) * 0.5 + leafN(vLP * 21.0 + vTreeH * 13.0) * 0.5, fine_);
    if (dn_ > mix(-0.05, 1.05, dens_)) discard;
  }
  if (vLeaf > 0.5) {
    float cdl_ = length(vViewPosition);
    if (cdl_ < 3.0 && wHash12(floor(gl_FragCoord.xy)) > smoothstep(1.0, 3.0, cdl_)) discard;
    vec3 gN_ = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    float rim_ = 1.0 - abs(dot(normalize(vViewPosition), gN_));
    float cut_ = leafN(vLP * 9.0 + 1.3) * 0.55 + leafN(vLP * 19.0) * 0.3 + leafN(vLP * 37.0) * 0.15;
    if (rim_ > 0.34 && cut_ < (rim_ - 0.34) * 1.75) discard;
  }
`;

const SEASON_COLOR = /* glsl */`
  if (vLeaf > 0.5 && (vSp < 2.5 || vSp > 3.5)) {
    vec3 base_ = diffuseColor.rgb;
    vec3 au_;
    if (vSp < 0.5) au_ = mix(vec3(0.36, 0.16, 0.06), vec3(0.5, 0.27, 0.09), vTreeH);
    else if (vSp < 1.5) au_ = vTreeH < 0.45 ? vec3(0.95, 0.32, 0.04) : (vTreeH < 0.8 ? vec3(0.8, 0.09, 0.04) : vec3(0.95, 0.62, 0.07));
    else if (vSp < 2.5) au_ = vec3(0.86, 0.66, 0.1);
    else au_ = vec3(0.66, 0.16, 0.12);
    float var_ = leafN(vLP * 2.3 + vTreeH * 9.0);
    float autT_ = clamp(uSeasonV.y * (0.7 + 0.6 * var_), 0.0, 1.0);
    diffuseColor.rgb = mix(base_, au_ * (0.5 + 0.7 * lf_), autT_);
    diffuseColor.rgb = mix(diffuseColor.rgb, base_ * vec3(1.18, 1.32, 0.78), uSeasonV.z * 0.6);
    if (vSp > 3.5) diffuseColor.rgb = mix(diffuseColor.rgb, vTreeH < 0.5 ? vec3(0.96, 0.93, 0.95) : vec3(0.93, 0.52, 0.72), uSeasonV.z * step(0.44, var_));
  }
  // summer: a touch deeper and lusher
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.94, 1.04, 0.9), vLeaf * smoothstep(0.6, 1.0, uSeasonV.x) * (1.0 - uSeasonV.y));
`;

const BARK = lin('#5a4b3e');

function makeSpecies(lo) {
  const r = rng(lo ? 0.23 : 0.61);
  const det = 1;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const sp = [];
  // 0 oak: broad, irregular crown
  {
    const parts = [trunk(6.2, 0.5, 0.3, lo ? 5 : 8, BARK)];
    const C = V(0, 9.8, 0);
    if (!lo) {
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.4; parts.push(branch(V(0, 4.8, 0), V(Math.cos(a) * 2.8, 8.6, Math.sin(a) * 2.8), 0.2, BARK)); }
      crown(parts, C, 5.0, 3.3, 4.6, 11, 1.7, 2.4, lin('#4d6b2d'), det, r, 0.85);
    } else {
      crown(parts, C, 4.8, 3.2, 4.4, 2, 2.6, 3.0, lin('#4d6b2d'), 0, r, 0.85);
    }
    sp.push({ geo: mergeGeometries(parts), refH: 14 });
  }
  // 1 maple: dense rounded
  {
    const parts = [trunk(4.8, 0.4, 0.26, lo ? 5 : 8, BARK)];
    const C = V(0, 8.2, 0);
    if (!lo) {
      parts.push(branch(V(0, 3.8, 0), V(1.6, 7, 0.4), 0.16, BARK));
      parts.push(branch(V(0, 4.0, 0), V(-1.2, 7.4, -1.1), 0.15, BARK));
      crown(parts, C, 3.9, 3.6, 3.9, 9, 1.6, 2.2, lin('#567b31'), det, r, 0.92);
    } else {
      crown(parts, C, 3.8, 3.5, 3.8, 1, 2.6, 2.8, lin('#567b31'), 0, r, 0.92);
    }
    sp.push({ geo: mergeGeometries(parts), refH: 12 });
  }
  // 2 honey locust: airy, wide, light
  {
    const parts = [trunk(5.6, 0.34, 0.22, lo ? 5 : 7, BARK)];
    const C = V(0, 9.6, 0);
    if (!lo) {
      for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.2; parts.push(branch(V(0, 5, 0), V(Math.cos(a) * 3.4, 9, Math.sin(a) * 3.4), 0.13, BARK)); }
      crown(parts, C, 5.2, 2.4, 5.2, 11, 1.3, 1.9, lin('#7b913d'), det, r, 0.75);
    } else {
      crown(parts, C, 5.0, 2.3, 5.0, 2, 2.2, 2.6, lin('#7b913d'), 0, r, 0.6);
    }
    sp.push({ geo: mergeGeometries(parts), refH: 13 });
  }
  // 3 spruce / pine: stacked cones
  {
    const parts = [trunk(2.5, 0.32, 0.22, 5, BARK)];
    const col = lin('#2c4b34');
    const tiers = lo ? 2 : 7;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const rad = (lo ? 3.6 : 3.9) * (1 - t * 0.8);
      const hh = lo ? 7.5 : 3.6;
      parts.push(cone(rad, hh, 1.2 + i * (lo ? 5.2 : 1.75), lo ? 6 : 11, col, r));
    }
    sp.push({ geo: mergeGeometries(parts), refH: 14 });
  }
  // 4 ornamental (crabapple / redbud): small and round
  {
    const parts = [trunk(1.9, 0.2, 0.14, lo ? 4 : 6, BARK)];
    const C = V(0, 4.0, 0);
    crown(parts, C, 2.3, 1.9, 2.3, lo ? 0 : 5, 1.0, 1.35, lin('#5f7d3a'), lo ? 0 : det, r, 0.9);
    sp.push({ geo: mergeGeometries(parts), refH: 6 });
  }
  sp.forEach((s, i) => { s.geo.setAttribute('aSp', new THREE.BufferAttribute(new Float32Array(s.geo.attributes.position.count).fill(i), 1)); s.geo.computeBoundingSphere(); });
  return sp;
}

function makeBush() {
  const r = rng(0.91);
  const parts = [];
  crown(parts, new THREE.Vector3(0, 0.6, 0), 0.75, 0.55, 0.75, 3, 0.45, 0.6, lin('#3e5c2c'), 0, r, 0.85);
  const g = mergeGeometries(parts);
  g.setAttribute('aSp', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(3), 1));
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- bare-tree branch cards
let BRANCH_TEX = null;
function branchTexture() {
  if (BRANCH_TEX) return BRANCH_TEX;
  // 512 px silhouette with fine twigs; custom mip chain keeps twig coverage at distance (no thinning to nothing)
  const S = 512;
  const a = new Float32Array(S * S);
  const sh = new Float32Array(S * S); // 0 = thick limb, 1 = twig (twigs a little lighter/greyer)
  const r = rng(0.7373);
  const stamp = (x, y, rad, tw) => {
    const R = Math.ceil(rad + 1);
    for (let oy = -R; oy <= R; oy++) for (let ox = -R; ox <= R; ox++) {
      const ix = Math.round(x) + ox, iy = Math.round(y) + oy;
      if (ix < 0 || iy < 0 || ix >= S || iy >= S) continue;
      const v = Math.min(1, Math.max(0, rad + 0.5 - Math.hypot(ox, oy)));
      const k = iy * S + ix;
      if (v > a[k]) { a[k] = v; sh[k] = tw; }
    }
  };
  const branch = (x, y, ang, len, w, depth) => {
    const steps = Math.max(2, Math.ceil(len / 1.2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      ang += (r() - 0.5) * 0.07;
      stamp(x + Math.sin(ang) * len * t, y - Math.cos(ang) * len * t, Math.max(0.45, w * (1 - 0.3 * t)) / 2, Math.min(1, 2.2 / Math.max(w, 0.5)));
    }
    const ex = x + Math.sin(ang) * len, ey = y - Math.cos(ang) * len;
    if (depth <= 0 || w < 0.7) return;
    const n = 2 + (r() < 0.4 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const spread = (k - (n - 1) / 2) * (0.45 + r() * 0.35) + (r() - 0.5) * 0.25;
      branch(ex, ey, ang * 0.85 + spread, len * (0.66 + r() * 0.12), w * 0.62, depth - 1);
    }
  };
  for (const a0 of [-0.6, -0.2, 0.15, 0.55]) branch(S / 2 + a0 * 18, S - 1, a0, 118 + r() * 26, 9, 8);
  // base level RGBA (light grey-brown bark; twigs greyer), flipped so row 0 = bottom
  const levels = [];
  let lw = S, lh = S;
  let col = new Float32Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    const v = 0.37 + (hash1(i * 7) - 0.5) * 0.06 + sh[i] * 0.05;
    const px = i % S, py = (i / S) | 0, o = ((S - 1 - py) * S + px) * 4;
    col[o] = v; col[o + 1] = v * 0.87; col[o + 2] = v * 0.74; col[o + 3] = a[i];
  }
  const toBytes = (f) => { const b = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) b[i] = Math.min(255, Math.max(0, f[i] * 255)); return b; };
  levels.push({ data: toBytes(col), width: lw, height: lh });
  while (lw > 1) {
    const nw = lw >> 1, nh = lh >> 1, nc = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let ar = 0, ag = 0, ab = 0, aa = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const o = ((2 * y + dy) * lw + (2 * x + dx)) * 4;
        const al = col[o + 3];
        ar += col[o] * al; ag += col[o + 1] * al; ab += col[o + 2] * al; aa += al;
      }
      const o = (y * nw + x) * 4;
      const w = aa > 1e-4 ? 1 / aa : 0;
      nc[o] = aa > 1e-4 ? ar * w : 0.43; nc[o + 1] = aa > 1e-4 ? ag * w : 0.39; nc[o + 2] = aa > 1e-4 ? ab * w : 0.34;
      nc[o + 3] = Math.min(1, (aa / 4) * 1.55); // coverage-preserving alpha
    }
    col = nc; lw = nw; lh = nh;
    levels.push({ data: toBytes(col), width: lw, height: lh });
  }
  const t = new THREE.DataTexture(levels[0].data, S, S, THREE.RGBAFormat);
  t.mipmaps = levels;
  t.generateMipmaps = false;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  BRANCH_TEX = t;
  return t;
}
function branchCardGeo() {
  // 2 crossed vertical planes (fewer overlapping layers) sized for a 13 m reference tree (crown ~3.6 m to ~13 m)
  const parts = [];
  for (let k = 0; k < 2; k++) {
    const g = new THREE.PlaneGeometry(10.5, 9.6);
    g.translate(0, 3.6 + 4.8, 0);
    g.rotateY((k * Math.PI) / 2 + 0.3);
    parts.push(g);
  }
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
}
function branchMaterial(ctx) {
  const m = new THREE.MeshStandardMaterial({ map: branchTexture(), alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.92, metalness: 0 });
  patch(m, {
    key: 'world-branch-v2', world: true, clouds: true, season: true,
    uniforms: { uSnow: ctx.uniforms.uSnow, uNight: ctx.uniforms.uNight },
    fragmentPars: 'uniform float uSnow; uniform float uNight;',
    frag: {
      // seasonal visibility + soft dithered fade when the camera is within ~2-6 m (never a wall of branches)
      color_fragment: { after: `
        diffuseColor.a *= uBare;
        float cd_ = length(vWPos - cameraPosition);
        float fade_ = smoothstep(2.0, 6.0, cd_);
        if (fade_ < 0.999 && wHash12(floor(gl_FragCoord.xy)) > fade_) discard;
        // cards seen nearly edge-on smear into streaks: dither them out
        float eo_ = smoothstep(0.1, 0.32, abs(dot(normalize(cross(dFdx(vWPos), dFdy(vWPos))), normalize(cameraPosition - vWPos))));
        if (eo_ < 0.999 && wHash12(floor(gl_FragCoord.xy) + 7.0) > eo_) discard;
      ` },
      // soften lighting: bend normals toward up so the sky/hemisphere fill reaches them like a canopy would
      normal_fragment_maps: { after: 'normal = normalize(normal * 0.45 + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * 0.55);' },
      emissivemap_fragment: { after: 'totalEmissiveRadiance += diffuseColor.rgb * 0.06 * (1.0 - uNight * 0.85);' },
      lights_physical_fragment: { before: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.87, 0.9), uSnow * 0.35);' },
    },
  });
  return m;
}

// ---------------------------------------------------------------- instance LOD set
export class InstanceSet {
  constructor(hiGeo, loGeo, mat, cap) {
    this.hiGeo = hiGeo; this.loGeo = loGeo; this.mat = mat;
    this.n = 0;
    this.xs = new Float32Array(cap); this.zs = new Float32Array(cap);
    this.mats = new Float32Array(cap * 16); this.cols = new Float32Array(cap * 3);
    this.cap = cap;
  }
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
        nh++;
      } else if (lm && d2 < lo2) {
        for (let k = 0; k < 16; k++) lm[nl * 16 + k] = M[i * 16 + k];
        lc[nl * 3] = C[i * 3]; lc[nl * 3 + 1] = C[i * 3 + 1]; lc[nl * 3 + 2] = C[i * 3 + 2];
        nl++;
      }
    }
    this.hi.count = nh;
    this.hi.instanceMatrix.needsUpdate = true; this.hi.instanceColor.needsUpdate = true;
    if (this.lo) { this.lo.count = nl; this.lo.instanceMatrix.needsUpdate = true; this.lo.instanceColor.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- main
export async function buildVegetation(ctx, parent, helpers) {
  const { data, quality } = ctx;
  const detail = quality.detail || 'high';
  const density = quality.treeDensity ?? 1;
  const { inBuilding, nearRoad } = helpers;
  const windU = { value: 1 };

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  patch(mat, {
    key: 'world-tree-v3', world: true, clouds: true, season: true,
    uniforms: { uTime: ctx.uniforms.uTime, uSnow: ctx.uniforms.uSnow, uWet: ctx.uniforms.uWet, uWind: windU, uNight: ctx.uniforms.uNight },
    vertexPars: 'uniform float uTime; uniform float uWind; varying vec3 vLP; attribute float aLeaf; varying float vLeaf; attribute float aSp; varying float vSp; varying float vTreeH;',
    vBegin: `
      vLP = position;
      vLeaf = aLeaf;
      vSp = aSp;
      float hgt_ = max(transformed.y - 1.5, 0.0);
      #ifdef USE_INSTANCING
        vec3 ip_ = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ip_ = vec3(0.0);
      #endif
      float ph_ = ip_.x * 0.071 + ip_.z * 0.053;
      vTreeH = fract(sin(dot(ip_.xz, vec2(12.9898, 78.233))) * 43758.5453);
      float sw_ = sin(uTime * 1.1 + ph_) * 0.6 + sin(uTime * 2.3 + ph_ * 1.7) * 0.3;
      transformed.x += sw_ * 0.0016 * hgt_ * hgt_ * uWind;
      transformed.z += cos(uTime * 0.9 + ph_) * 0.0011 * hgt_ * hgt_ * uWind;
      transformed += normal * sin(uTime * 4.5 + dot(transformed, vec3(2.1, 1.7, 2.9)) + ph_) * 0.035 * step(2.5, hgt_) * uWind;
    `,
    fragmentPars: 'uniform float uSnow; uniform float uWet; uniform float uNight; varying vec3 vLP; varying float vLeaf; varying float vSp; varying float vTreeH;' + LEAF_NOISE,
    frag: {
      color_fragment: { after: 'float lf_ = leafN(vLP * 1.6) * 0.5 + leafN(vLP * 3.9 + 7.1) * 0.3 + leafN(vLP * 9.0 + 3.3) * 0.2; diffuseColor.rgb *= mix(0.85 + 0.3 * lf_, 0.5 + 0.8 * lf_, vLeaf);' + SEASON_COLOR },
      normal_fragment_maps: { after: LEAF_CUT },
      emissivemap_fragment: { after: LEAF_LIGHT },
      lights_physical_fragment: { before: weatherGLSL(0.9, 0.15, 0.2) },
    },
  });

  const hiSp = makeSpecies(false), loSp = makeSpecies(true);
  const trees = data.trees;
  const nData = trees.length / 2;

  // extra woodland trees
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

  const sets = hiSp.map((s, i) => new InstanceSet(s.geo, loSp[i].geo, mat, nAll));
  // bare-season branch cards (3 crossed planes with a procedural branch silhouette), one instanced mesh
  const cards = new InstanceSet(branchCardGeo(), null, branchMaterial(ctx), nAll);
  const WHITE_C = new THREE.Color(1, 1, 1);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  let kept = 0;
  for (let i = 0; i < nAll; i++) {
    const x = all[2 * i], z = all[2 * i + 1];
    const h = hash2(x, z);
    if (h > density && i < nData) continue;
    if (inBuilding(x, z)) continue;
    const isWood = i >= nData;
    const r = rng(h);
    const s0 = r();
    // species mix: campus = oak/maple/locust/ornamental/evergreen; woods lean oak/maple/spruce
    let sp;
    if (isWood) sp = s0 < 0.4 ? 0 : s0 < 0.75 ? 1 : s0 < 0.88 ? 3 : 2;
    else sp = s0 < 0.3 ? 0 : s0 < 0.55 ? 1 : s0 < 0.72 ? 2 : s0 < 0.86 ? 3 : 4;
    const ref = hiSp[sp].refH;
    const targetH = sp === 4 ? 4.5 + r() * 3 : sp === 3 ? 9 + r() * 9 : 9 + r() * 10;
    const s = targetH / ref;
    const sy = s * (0.9 + r() * 0.2);
    pv.set(x, 0, z);
    q.setFromAxisAngle(Y, r() * Math.PI * 2);
    sc.set(s, sy, s);
    m4.compose(pv, q, sc);
    const v = 0.85 + r() * 0.3;
    col.setRGB(v * (0.95 + r() * 0.1), v, v * (0.9 + r() * 0.15));
    r(); // keep the random sequence stable
    sets[sp].add(m4, col, x, z);
    if (sp !== 3) { const cs = targetH / 13; sc.set(cs, cs * (sy / s), cs); cards.add(m4.compose(pv, q, sc), WHITE_C, x, z); }
    ctx.collide.addCircle(x, z, sp === 4 ? 0.25 : 0.4, 0, 4);
    kept++;
  }
  const castHi = !!quality.shadows && detail !== 'low';
  for (const s of sets) s.finalize(parent, castHi);
  cards.finalize(parent, false);

  // ---- shrubs & foundation hedges
  let bushes = null;
  if (detail !== 'low') {
    const bushGeo = makeBush();
    const cap = detail === 'high' ? 16000 : 6000;
    bushes = new InstanceSet(bushGeo, null, mat, cap);
    const r = rng(0.4242);
    // mulch / flower beds under the foundation plantings (high detail)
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
    // foundation plantings along university building edges
    for (const b of data.buildings) {
      if (b.lm || !(b.k === 'univ' || b.k === 'dorm' || b.k === 'church' || b.k === 'apt')) continue;
      if (bushes.n >= cap) break;
      const ring = ccw(cleanRing(b.p));
      const area = Math.abs(signedArea(ring));
      if (area < 400 || (b.mh || 0) > 0) continue;
      const n = ring.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = ring[2 * i], az = ring[2 * i + 1], bx = ring[2 * j], bz = ring[2 * j + 1];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 7 || hash1(i * 31 + Math.round(ax * 7)) > (b.n ? 0.38 : 0.2)) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L, nx = dz, nz = -dx;
        const kind = r();
        for (let t = 1.0; t < L - 1.0; t += 1.5 + r() * 0.5) {
          const x = ax + dx * t + nx * 1.05, z = az + dz * t + nz * 1.05;
          if (nearRoad(x, z, 0.6) || inBuilding(x, z)) continue;
          if (beds) bedQuad(x, z, dx, dz, 2.1);
          const s = kind < 0.5 ? 0.8 + r() * 0.4 : 1.0;
          pv.set(x, 0, z);
          q.setFromAxisAngle(Y, kind < 0.5 ? r() * 6.28 : -Math.atan2(dz, dx));
          if (kind < 0.5) sc.set(s, s * (0.8 + r() * 0.5), s); else sc.set(1.35, 0.85 + (hash1(i) * 0.2), 0.8); // trimmed hedge
          m4.compose(pv, q, sc);
          const v = 0.8 + r() * 0.35;
          col.setRGB(v, v * (0.95 + r() * 0.1), v * 0.9);
          if (kind > 0.85) col.setRGB(v * 1.25, v * 0.85, v * 0.7); // burgundy barberry
          bushes.add(m4, col, x, z);
        }
      }
    }
    // scattered shrubs in parks and around woods
    for (const a of data.areas) {
      if (bushes.n >= cap) break;
      if (!(a.t === 'park' || a.t === 'wood' || a.t === 'grass')) continue;
      const ring = ccw(cleanRing(a.p));
      if (ring.length < 6) continue;
      const area = Math.abs(signedArea(ring));
      if (area > 300000) continue; // golf course etc.
      const want = Math.min(60, Math.floor(area / (a.t === 'wood' ? 250 : 1400)));
      const [x0, z0, x1, z1] = bbox(ring);
      for (let t = 0, placed = 0; t < want * 3 && placed < want; t++) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
        if (!pointInPoly(x, z, ring, a.holes) || nearRoad(x, z, 1.2) || inBuilding(x, z)) continue;
        // small cluster
        const k = 1 + Math.floor(r() * 3);
        for (let c = 0; c < k; c++) {
          const cx = x + (r() - 0.5) * 2.4, cz = z + (r() - 0.5) * 2.4;
          const s = 0.7 + r() * 0.7;
          pv.set(cx, 0, cz); q.setFromAxisAngle(Y, r() * 6.28); sc.set(s, s * (0.7 + r() * 0.5), s);
          m4.compose(pv, q, sc);
          const v = 0.75 + r() * 0.4;
          col.setRGB(v * (a.t === 'wood' ? 1.1 : 1), v, v * 0.85);
          bushes.add(m4, col, cx, cz);
        }
        placed++;
      }
    }
    bushes.finalize(parent, false);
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
              vec3 mul_ = texture2D(tDirt, vWPos.xz * 0.7).rgb * vec3(0.36, 0.25, 0.16);
              vec2 fg_ = vWPos.xz * 6.0;
              float fh_ = wHash12(floor(fg_));
              float fw_ = fwidth(fg_.x);
              float dm_ = step(fh_, 0.09) * (1.0 - smoothstep(0.1, 0.2, length(fract(fg_) - 0.5))) * (1.0 - smoothstep(0.2, 0.6, fw_));
              vec3 fc_ = fh_ < 0.03 ? vec3(0.5, 0.18, 0.58) : (fh_ < 0.06 ? vec3(0.9, 0.88, 0.84) : vec3(0.72, 0.1, 0.14));
              vec3 c_ = mix(mul_, fc_, dm_);
              c_ = mix(c_, vec3(0.55, 0.53, 0.5), smoothstep(0.9, 0.94, vAcross)); // edging stones
              diffuseColor.rgb = c_;
            `,
          },
          lights_physical_fragment: { before: weatherGLSL(1.0, 0.3, 0.4) },
        },
      });
      const bed = new THREE.Mesh(beds.toGeometry(), bm);
      bed.receiveShadow = true;
      bed.matrixAutoUpdate = false;
      parent.add(bed);
    }
  }

  const hiD = detail === 'high' ? 215 : detail === 'med' ? 180 : 110;
  const bushD = detail === 'high' ? 170 : 120;
  let lastX = Infinity, lastZ = Infinity, timer = 0;
  return {
    count: kept,
    bushCount: bushes ? bushes.n : 0,
    update(dt, env, force = false) {
      timer += dt;
      const p = env.player;
      const px = p ? p.x : 0, pz = p ? p.z : 0;
      const moved = (px - lastX) ** 2 + (pz - lastZ) ** 2;
      if (force || moved > 144 || (timer > 2 && moved > 4)) {
        lastX = px; lastZ = pz; timer = 0;
        const loD = Math.min(ctx.quality.drawDistance || 1600, 2400);
        for (const s of sets) s.update(px, pz, hiD, loD);
        cards.update(px, pz, Math.min(loD, 900), 0);
        if (bushes) bushes.update(px, pz, bushD, 0);
      }
      if (cards.hi) cards.hi.visible = WU.uBare.value > 0.02;
      const w = env.weather;
      const target = w === 'rain' || w === 'snow' ? 1.8 : w === 'cloudy' ? 1.25 : 1.0;
      windU.value += (target - windU.value) * Math.min(1, dt * 0.5);
    },
  };
}
