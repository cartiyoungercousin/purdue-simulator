// Close-range nature: GPU-recycled 3D grass tufts (with clover/wildflowers), fallen leaves under trees, bird flocks.
import * as THREE from 'three';
import { rng, hash1, hash2 } from './util.js';
import { patch, WU } from './shaders.js';
import { InstanceSet } from './instances.js';
import { layerY } from './ground.js';
import { VT, initVegTextures } from './veg_textures.js';
import { LAWN_GLSL_VERT } from './veg_lawn.js';
import { VEG_RE } from './veg_shaders.js';
import { rossAdeFrame } from '../landmarks/rossAde.js';

// ---------------------------------------------------------------- grass density mask (R8, ~1.35 m/px)
const MASK_DENSITY = { grass: 255, park: 255, wood: 120, lot: 150, pitch: 190, parking: 0, plaza: 0, water: 0, pool: 0, fountain: 0, sand: 0, dirt: 30, court: 0, track: 0 };

function buildMask(data, footprints) {
  const [bx0, bz0, bx1, bz1] = data.bounds;
  const N = 2048;
  const size = Math.max(bx1 - bx0, bz1 - bz0) + 120;
  const x0 = (bx0 + bx1) / 2 - size / 2, z0 = (bz0 + bz1) / 2 - size / 2;
  const k = N / size;
  const m = new Uint8Array(N * N).fill(205); // base lawn
  const xs = [];
  // even-odd scanline fill of a set of rings with value v
  const fill = (rings, v) => {
    let minZ = Infinity, maxZ = -Infinity;
    for (const r of rings) for (let i = 1; i < r.length; i += 2) { if (r[i] < minZ) minZ = r[i]; if (r[i] > maxZ) maxZ = r[i]; }
    const j0 = Math.max(0, Math.floor((minZ - z0) * k)), j1 = Math.min(N - 1, Math.ceil((maxZ - z0) * k));
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) / k;
      xs.length = 0;
      for (const r of rings) {
        const n = r.length;
        for (let i = 0, q = n - 2; i < n; q = i, i += 2) {
          const za = r[q + 1], zb = r[i + 1];
          if ((za > z) !== (zb > z)) xs.push(r[q] + ((z - za) / (zb - za)) * (r[i] - r[q]));
        }
      }
      xs.sort((a, b) => a - b);
      for (let t = 0; t + 1 < xs.length; t += 2) {
        const ia = Math.max(0, Math.ceil((xs[t] - x0) * k - 0.5)), ib = Math.min(N - 1, Math.floor((xs[t + 1] - x0) * k - 0.5));
        const row = j * N;
        for (let i = ia; i <= ib; i++) m[row + i] = v;
      }
    }
  };
  for (const a of data.areas) {
    const v = MASK_DENSITY[a.t];
    if (v === undefined) continue;
    fill([a.p, ...(a.holes || [])], v);
  }
  for (const f of footprints) fill([f.p, ...(f.holes || [])], 0);
  // clear ways (all roads/paths/rails) with a small margin
  const clearSeg = (ax, az, bx, bz, r) => {
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) * k)), i1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + r - x0) * k));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - z0) * k)), j1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + r - z0) * k));
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, r2 = r * r;
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) / k;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) / k;
        let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + dx * t - x, qz = az + dz * t - z;
        if (qx * qx + qz * qz < r2) m[j * N + i] = 0;
      }
    }
  };
  for (const r of data.roads) {
    const w = Math.min(r.w || 3, r.t === 'footway' && r.fw === 'crossing' ? 4 : 24);
    for (let i = 0; i < r.p.length / 2 - 1; i++) clearSeg(r.p[2 * i], r.p[2 * i + 1], r.p[2 * i + 2], r.p[2 * i + 3], w / 2 + 0.5);
  }
  // landmark plazas the landmark modules pave themselves (no lawn under them in the area data)
  for (const [k, R] of [['engineeringFountain', 15.6], ['loebFountain', 15]]) { const l = data.landmarks?.[k]; if (l) clearSeg(l.x, l.z, l.x, l.z, R); }
  { const [ax, az, bx, bz, r] = stadiumField(data); clearSeg(ax, az, bx, bz, r); }
  for (const rl of data.rails || []) for (let i = 0; i < rl.length / 2 - 1; i++) clearSeg(rl[2 * i], rl[2 * i + 1], rl[2 * i + 2], rl[2 * i + 3], 2.2);
  // ---- worn channel (G): desire lines where people cut lawn corners between paths + bare patches under trees
  const wn = new Uint8Array(N * N);
  const stamp = (ax, az, bx, bz, r, v) => {
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) * k)), i1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + r - x0) * k));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - z0) * k)), j1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + r - z0) * k));
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) / k;
      for (let i = i0; i <= i1; i++) {
        const idx = j * N + i;
        if (!m[idx]) continue;
        const x = x0 + (i + 0.5) / k;
        let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d >= r) continue;
        const val = v * (1 - d / r);
        if (val > wn[idx]) wn[idx] = val;
      }
    }
  };
  const nodes = new Map();
  const key = (x, z) => Math.round(x * 2) + ',' + Math.round(z * 2);
  for (const r of data.roads) {
    if (!(r.t === 'footway' || r.t === 'path' || r.t === 'cycleway' || r.t === 'pedestrian') || r.fw === 'crossing') continue;
    const n = r.p.length / 2;
    for (let i = 0; i < n; i++) {
      const x = r.p[2 * i], z = r.p[2 * i + 1];
      const kk = key(x, z);
      let e = nodes.get(kk);
      if (!e) nodes.set(kk, (e = { x, z, d: [] }));
      for (const j of [i - 1, i + 1]) {
        if (j < 0 || j >= n) continue;
        const dx = r.p[2 * j] - x, dz = r.p[2 * j + 1] - z, L = Math.hypot(dx, dz);
        if (L > 0.5) e.d.push([dx / L, dz / L, L]);
      }
    }
  }
  for (const e of nodes.values()) {
    if (e.d.length < 2) continue;
    for (let a = 0; a < e.d.length; a++) for (let b = a + 1; b < e.d.length; b++) {
      const A = e.d[a], B = e.d[b];
      const c = A[0] * B[0] + A[1] * B[1];
      if (c < -0.34 || c > 0.9) continue; // only real corners (25..110 deg)
      if (hash1(Math.round(e.x * 13) * 31 + Math.round(e.z * 7) + a * 5 + b) > 0.45) continue;
      const L = Math.min(10, A[2], B[2]);
      if (L < 4) continue;
      stamp(e.x + A[0] * L, e.z + A[1] * L, e.x + B[0] * L, e.z + B[1] * L, 1.1, 210);
    }
  }
  const T = data.trees;
  for (let i = 0; i < T.length; i += 2) {
    if (hash1(i * 7 + 3) > 0.14) continue;
    stamp(T[i], T[i + 1], T[i], T[i + 1], 2.0, 170);
  }
  // ---- leaf-litter drift mask (separate R8): trunks, building bases (hedges/beds), path edges
  const dr = new Uint8Array(N * N);
  const stampD = (ax, az, bx, bz, r, v) => {
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) * k)), i1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + r - x0) * k));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - z0) * k)), j1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + r - z0) * k));
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) / k;
      for (let i = i0; i <= i1; i++) {
        const idx = j * N + i;
        const x = x0 + (i + 0.5) / k;
        let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d >= r) continue;
        const val = v * (1 - (d / r) ** 2);
        if (val > dr[idx]) dr[idx] = val;
      }
    }
  };
  for (let i = 0; i < T.length; i += 2) stampD(T[i], T[i + 1], T[i], T[i + 1], 2.4 + hash1(i * 13 + 1) * 1.8, 150 + hash1(i * 5) * 105);
  for (const f of footprints) {
    const p = f.p, n = p.length / 2;
    if (n > 400) continue;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; stampD(p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1], 2.6, 200); }
  }
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const idx = j * N + i;
    if (!m[idx]) { dr[idx] = 0; continue; }
    if (!m[idx - 1] || !m[idx + 1] || !m[idx - N] || !m[idx + N]) dr[idx] = Math.max(dr[idx], 170);
  }
  { // soften: two separable box passes
    const tmp = new Uint8Array(N * N);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < N; j++) for (let i = 1; i < N - 1; i++) { const o = j * N + i; tmp[o] = (dr[o - 1] + dr[o] + dr[o + 1]) / 3; }
      for (let j = 1; j < N - 1; j++) for (let i = 0; i < N; i++) { const o = j * N + i; dr[o] = (tmp[o - N] + tmp[o] + tmp[o + N]) / 3; }
    }
  }
  const dt = new THREE.DataTexture(dr, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  dt.magFilter = THREE.LinearFilter; dt.minFilter = THREE.LinearFilter; dt.generateMipmaps = false;
  dt.needsUpdate = true;
  VT.tDrift.value = dt;
  VT.uDriftXf.value.set(x0, z0, 1 / size);
  VT.uDriftOn.value = 1;

  const rg = new Uint8Array(N * N * 2);
  for (let i = 0; i < N * N; i++) { rg[2 * i] = m[i]; rg[2 * i + 1] = wn[i]; }
  const t = new THREE.DataTexture(rg, N, N, THREE.RGFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.needsUpdate = true;
  WU.tGMask.value = t;
  WU.uGMaskXf.value.set(x0, z0, 1 / size);
  WU.uGMaskOn.value = 1;
  return { tex: t, x0, z0, size };
}

// one tuft = 7 thin triangular blades (normalised height 1), vertex colour = base->tip gradient
function tuftGeo() {
  const r = rng(0.3131);
  const pos = [], col = [];
  for (let b = 0; b < 8; b++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.16;
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    const ba = r() * Math.PI, w = 0.022 + r() * 0.014;
    const lx = Math.cos(ba) * w, lz = Math.sin(ba) * w;
    const lean = (r() - 0.5) * 0.25, la = r() * Math.PI * 2;
    const h = 0.7 + r() * 0.3;
    pos.push(cx - lx, 0, cz - lz, cx + lx, 0, cz + lz, cx + Math.cos(la) * lean, h, cz + Math.sin(la) * lean);
    col.push(0.5, 0.5, 0.5, 0.55, 0.55, 0.55, 1, 1, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

function buildGrass(ctx, parent, mask, tex) {
  const detail = ctx.quality.detail || 'high';
  if (detail === 'low') return null;
  const hi = detail === 'high';
  const N = Math.round((hi ? 19000 : 9000) * Math.max(0.4, ctx.quality.treeDensity ?? 1));
  const R = hi ? 40 : 30, S = 2 * R;
  const geo = tuftGeo();
  const off = new Float32Array(N * 3);
  const r = rng(0.98765);
  // jittered grid so coverage is even
  const side = Math.ceil(Math.sqrt(N)), cell = S / side;
  for (let i = 0; i < N; i++) {
    const gx = i % side, gz = Math.floor(i / side);
    off[3 * i] = (gx + r()) * cell; off[3 * i + 1] = (gz + r()) * cell; off[3 * i + 2] = r();
  }
  geo.setAttribute('iOff', new THREE.InstancedBufferAttribute(off, 3));
  const uCenter = { value: new THREE.Vector2() };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  initVegTextures(ctx);
  patch(mat, {
    key: 'veg-grass-v3', world: true, clouds: true, season: true,
    uniforms: {
      uTime: ctx.uniforms.uTime, uSnow: ctx.uniforms.uSnow, uCenter, uS: { value: S }, uR: { value: R },
      tMask: { value: mask.tex }, uMaskXf: { value: new THREE.Vector3(mask.x0, mask.z0, 1 / mask.size) },
      uGY: { value: layerY(3) }, tVegLawn: VT.tLawnC,
    },
    vertexPars: `uniform float uTime; uniform float uSnow; uniform vec2 uCenter; uniform float uS; uniform float uR;
      uniform sampler2D tMask; uniform vec3 uMaskXf; uniform float uGY; attribute vec3 iOff;
      varying float vTip; varying float vFadeG;` + LAWN_GLSL_VERT,
    vBegin: `
      transformed = p_ + vec3(wxz_.x, uGY, wxz_.y);
      vTip = py_;
      vFadeG = fade_;
    `,
    vert: {
      color_vertex: {
        replace: `
      vec2 org_ = uCenter - 0.5 * uS;
      vec2 wxz_ = org_ + mod(iOff.xy - org_, uS);
      float dens_ = texture2D(tMask, (wxz_ - uMaskXf.xy) * uMaskXf.z).r;
      float dist_ = length(wxz_ - uCenter);
      float fade_ = 1.0 - smoothstep(uR * 0.45, uR * 0.97, dist_);
      float keep_ = step(iOff.z, dens_ * 0.98) * step(0.001, fade_);
      float rnd_ = fract(iOff.z * 91.7);
      // blades shrink smoothly into a ground of the same colour (no ring)
      float hgt_ = (0.08 + 0.12 * fract(iOff.z * 13.1)) * keep_ * (0.15 + 0.85 * fade_) * (1.0 - 0.8 * uSnow) * (1.0 - 0.45 * uSeasonV.w);
      float ang_ = iOff.z * 37.0;
      float ca_ = cos(ang_), sa_ = sin(ang_);
      float sc_ = (0.8 + 0.5 * rnd_) * keep_ * (0.5 + 0.5 * fade_);
      vec3 p_ = vec3(position.x * sc_, position.y * hgt_, position.z * sc_);
      p_.xz = vec2(ca_ * p_.x - sa_ * p_.z, sa_ * p_.x + ca_ * p_.z);
      float py_ = position.y;
      float wv_ = sin(uTime * 1.9 + wxz_.x * 0.35 + wxz_.y * 0.21) + 0.5 * sin(uTime * 3.7 + wxz_.x * 1.3);
      p_.x += wv_ * 0.045 * py_ * py_ * keep_ * (1.0 - uSnow);
      p_.z += cos(uTime * 1.5 + wxz_.y * 0.3) * 0.03 * py_ * py_ * keep_ * (1.0 - uSnow);
      vec3 lawn_ = vegLawnV(wxz_);
      // root in the thatch (dark), tips lighter / yellower, per-blade variation
      vec3 gc_ = mix(lawn_ * 0.5, lawn_ * vec3(1.22, 1.25, 0.95), smoothstep(0.0, 1.0, py_));
      gc_ *= 0.85 + 0.3 * rnd_;
      gc_ = mix(gc_, gc_ * vec3(1.25, 1.05, 0.6), step(0.82, fract(iOff.z * 271.3)) * 0.6 * py_);
      vColor = mix(lawn_, gc_, 0.35 + 0.65 * fade_);
      float fl_ = fract(iOff.z * 517.3);
      if (fl_ < 0.012 && position.y > 0.6 && uSeasonV.w < 0.5) vColor = fl_ < 0.006 ? vec3(0.5, 0.49, 0.45) : vec3(0.5, 0.38, 0.05); // clover heads, dandelions
      else if (fl_ < 0.09) vColor *= vec3(0.8, 1.04, 0.84); // clover tone
      vColor = mix(vColor, vec3(0.88, 0.9, 0.95), uSnow * 0.85);
        `,
      },
    },
    fragmentPars: 'varying float vTip; varying float vFadeG;',
    frag: {
      lights_physical_pars_fragment: { after: VEG_RE },
      color_fragment: { after: 'gVegT = smoothstep(0.3, 1.0, vTip) * 0.8; gVegTC = diffuseColor.rgb * vec3(1.1, 1.2, 0.6);' },
      normal_fragment_maps: { after: 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz + normal * 0.25);' },
      roughnessmap_fragment: { after: 'roughnessFactor = 0.82;' },
    },
  });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = 'world-grass';
  parent.add(mesh);
  return { mesh, uCenter, count: N };
}

// centre line + half width of the Ross-Ade playing surface: a groomed field, so no lawn tufts or fallen leaves on it
function stadiumField(data) {
  const { CX, CZ, AF } = rossAdeFrame(data, data.landmarks?.rossAde || null), c = Math.cos(AF) * 34, s = Math.sin(AF) * 34;
  return [CX - c, CZ - s, CX + c, CZ + s, 40];
}

// ---------------------------------------------------------------- fallen leaves
function buildLeaves(ctx, parent, helpers) {
  const detail = ctx.quality.detail || 'high';
  if (detail === 'low') return null;
  const cap = detail === 'high' ? 30000 : 12000;
  const g = new THREE.PlaneGeometry(0.16, 0.16);
  g.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: ctx.quality.name !== 'low' });
  initVegTextures(ctx);
  patch(mat, {
    key: 'veg-litter-v3', world: true, clouds: true, season: true,
    uniforms: { uSnow: ctx.uniforms.uSnow, tLeafC: VT.tLeafC, tLeafA: VT.tLeafA },
    vertexPars: 'varying vec2 vLUv; varying float vLH;',
    vBegin: `
      vLUv = uv; vLH = 0.0;
      #ifdef USE_INSTANCING
        float lh_ = fract(sin(dot(vec2(instanceMatrix[3][0], instanceMatrix[3][2]), vec2(12.9898, 78.233))) * 43758.5453);
        vLH = lh_;
        if (lh_ > uLitter * 2.0) transformed *= 0.0;
      #endif
    `,
    fragmentPars: 'uniform float uSnow; uniform sampler2D tLeafC; uniform sampler2D tLeafA; varying vec2 vLUv; varying float vLH;',
    frag: {
      color_fragment: {
        after: `
          // one of the four scanned single leaves in atlas cell 11 (2 x 2)
          float q_ = floor(vLH * 37.0);
          vec2 qo_ = vec2(mod(q_, 2.0), mod(floor(q_ / 2.0), 2.0)) * 0.5;
          vec2 luv_ = clamp(qo_ + vLUv.yx * vec2(0.5, 0.5), qo_ + 0.01, qo_ + 0.49);
          vec2 auv_ = vec2((3.0 + luv_.x) / 4.0, 1.0 - (3.0 - luv_.y) / 3.0);
          float a_ = texture2D(tLeafA, auv_).r;
          vec3 t_ = texture2D(tLeafC, auv_).rgb;
          float l_ = dot(t_, vec3(0.3, 0.59, 0.11)) / 0.3;
          diffuseColor.rgb *= 0.55 * clamp(l_, 0.4, 1.6);
          diffuseColor.a = a_;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), uSnow * 0.9);
        `,
      },
    },
  });
  const set = new InstanceSet(g, null, mat, cap);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const c = new THREE.Color();
  const PAL = ['#8a4a1c', '#a8611f', '#6e3a1a', '#b3832e', '#7a2a1a', '#5a4026', '#9b7a3a', '#4f5a2a'];
  const T = ctx.data.trees;
  const y = layerY(4.5);
  const [fax, faz, fbx, fbz, fr] = stadiumField(ctx.data), fdx = fbx - fax, fdz = fbz - faz, fl2 = fdx * fdx + fdz * fdz;
  const onField = (x, z) => { const t = Math.min(1, Math.max(0, ((x - fax) * fdx + (z - faz) * fdz) / fl2)); return Math.hypot(fax + fdx * t - x, faz + fdz * t - z) < fr; };
  for (let i = 0; i < T.length / 2 && set.n < cap; i++) {
    const tx = T[2 * i], tz = T[2 * i + 1];
    const r = rng(hash2(tx * 1.7, tz * 0.9));
    const n = 3 + Math.floor(r() * 6);
    for (let k = 0; k < n; k++) {
      const a = r() * 6.283, d = 0.4 + Math.pow(r(), 0.7) * 3.8;
      const x = tx + Math.cos(a) * d, z = tz + Math.sin(a) * d;
      if (helpers.onAnyWay(x, z, 0) || helpers.inBuilding(x, z) || onField(x, z)) continue;
      p.set(x, y + r() * 0.01, z);
      e.set((r() - 0.5) * 0.4, r() * 6.283, (r() - 0.5) * 0.4);
      q.setFromEuler(e);
      s.setScalar(0.7 + r() * 0.7);
      m4.compose(p, q, s);
      c.set(PAL[Math.floor(r() * PAL.length)]);
      set.add(m4, c, x, z);
    }
  }
  set.finalize(parent, false);
  return set;
}

// ---------------------------------------------------------------- birds
function birdGeo() {
  // two wing triangles + small body; aWing = |x| (flap weight)
  const pos = [
    0, 0, 0, -0.55, 0.02, -0.12, -0.1, 0, -0.18, // left wing (z neg side)
    0, 0, 0, -0.1, 0, 0.18, -0.55, 0.02, 0.12,
  ];
  // wings along z, body along x; flap by moving |z| tips up/down
  const P = [
    0.25, 0, 0, -0.2, 0, -0.05, -0.2, 0, 0.05, // body
    0.05, 0, 0, -0.15, 0, 0, -0.08, 0.03, -0.55, // left wing
    0.05, 0, 0, -0.08, 0.03, 0.55, -0.15, 0, 0, // right wing
  ];
  void pos;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}

function buildBirds(ctx, parent) {
  const detail = ctx.quality.detail || 'high';
  if (detail === 'low') return null;
  const lmk = ctx.data.landmarks || {};
  const centers = [
    lmk.purdueMall ? [lmk.purdueMall.x, lmk.purdueMall.z] : [-2, -125],
    [-26, 186], // Memorial Mall
  ];
  const per = detail === 'high' ? 14 : 8;
  const n = centers.length * per;
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.9, side: THREE.DoubleSide });
  patch(mat, {
    key: 'world-bird-v1',
    uniforms: { uTime: ctx.uniforms.uTime },
    vertexPars: 'uniform float uTime;',
    vBegin: `
      #ifdef USE_INSTANCING
        float bph_ = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 2.3;
      #else
        float bph_ = 0.0;
      #endif
      transformed.y += sin(uTime * 9.0 + bph_) * 0.45 * abs(position.z);
    `,
  });
  const im = new THREE.InstancedMesh(birdGeo(), mat, n);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.frustumCulled = false;
  parent.add(im);
  const r = rng(0.2468);
  const birds = [];
  for (let f = 0; f < centers.length; f++) {
    const R = 55 + r() * 30, H = 32 + r() * 15, w = (r() < 0.5 ? 1 : -1) * (0.11 + r() * 0.05);
    for (let i = 0; i < per; i++) birds.push({ f, cx: centers[f][0], cz: centers[f][1], R, H, w, ph: r() * 0.8, dr: (r() - 0.5) * 9, dh: (r() - 0.5) * 5, s: 1.3 + r() * 0.5, j: r() * 6.28 });
  }
  const M = im.instanceMatrix.array;
  return {
    mesh: im,
    update(env) {
      const t = env.elapsed ?? ctx.uniforms.uTime.value;
      const vis = (env.night ?? 0) < 0.55 && env.weather !== 'rain' && env.weather !== 'snow' && env.weather !== 'storm';
      im.visible = vis;
      if (!vis) return;
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const a = b.w * t + b.ph + Math.sin(t * 0.21 + b.f) * 0.4;
        const rr = b.R + b.dr + Math.sin(t * 0.37 + b.j) * 6;
        const x = b.cx + Math.cos(a) * rr, z = b.cz + Math.sin(a) * rr;
        const y = b.H + b.dh + Math.sin(t * 0.5 + b.j) * 3;
        // heading = tangent of the circle
        const dx = -Math.sin(a) * Math.sign(b.w), dz = Math.cos(a) * Math.sign(b.w);
        const s = b.s;
        const o = i * 16;
        M[o] = dx * s; M[o + 1] = 0; M[o + 2] = dz * s; M[o + 3] = 0;
        M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
        M[o + 8] = -dz * s; M[o + 9] = 0; M[o + 10] = dx * s; M[o + 11] = 0;
        M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
      }
      im.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------- main
export function buildNature(ctx, parent, helpers) {
  const detail = ctx.quality.detail || 'high';
  const mask = detail === 'low' ? null : buildMask(ctx.data, helpers.footprints);
  const grass = mask ? buildGrass(ctx, parent, mask, helpers.textures) : null;
  const leaves = buildLeaves(ctx, parent, helpers);
  const birds = buildBirds(ctx, parent);
  let lx = Infinity, lz = Infinity, timer = 0;
  return {
    grass: grass ? grass.count : 0, leaves: leaves ? leaves.n : 0, birds: birds ? birds.mesh.count : 0,
    update(dt, env, force = false) {
      const p = env.player;
      const px = p ? p.x : 0, pz = p ? p.z : 0;
      if (grass) {
        grass.uCenter.value.set(px, pz);
        grass.mesh.visible = ctx.uniforms.uSnow.value < 0.55; // under snow cover the tufts are buried (and drew as dark flecks)
      }
      timer += dt;
      if (leaves && (force || (px - lx) ** 2 + (pz - lz) ** 2 > 100 || timer > 3)) {
        lx = px; lz = pz; timer = 0;
        leaves.update(px, pz, detail === 'high' ? 110 : 70, 0);
      }
      if (birds) birds.update(env);
    },
  };
}
