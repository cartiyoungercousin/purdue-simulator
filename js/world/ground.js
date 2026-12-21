// Ground: base lawn plane + landuse areas (grass, woods, sports, water, parking with stall lines, plazas).
import * as THREE from 'three';
import { ccw, cw, cleanRing, triangulate, ChunkedBatches, Batch, hash2, yieldFrame } from './util.js';
import { patch, weatherGLSL, puddleGLSL, WU, CONTACT_GLSL, CONTACT_PARS, contactUniforms } from './shaders.js';
import { photoArrayUniforms, photoArrayPars } from './photo.js';
import { lawnShading } from './veg_lawn.js';

// Real height (m) per draw layer. Depth bias (aLayer) + polygonOffset are backups; these offsets are what
// keeps grazing views clean. Paths/roads/paint stay <= ~9 cm so feet at y=0 don't visibly sink.
const LAYER_TABLE = [[0, 0], [1, 0.008], [3, 0.018], [7, 0.03], [9, 0.036], [9.5, 0.04], [10.5, 0.042], [11, 0.05],
  [12, 0.06], [12.3, 0.063], [13, 0.068], [14, 0.072], [14.6, 0.076], [16, 0.084], [16.5, 0.088], [20, 0.1]];
export function layerY(l) {
  const T = LAYER_TABLE;
  if (l <= 0) return 0;
  for (let i = 1; i < T.length; i++) {
    if (l <= T[i][0]) { const [a, ya] = T[i - 1], [b, yb] = T[i]; return ya + ((l - a) / (b - a)) * (yb - ya); }
  }
  return T[T.length - 1][1];
}

const TERRAIN_GLSL = /* glsl */`
  vec2 wp = vWPos.xz;
  vec3 mac = texture2D(tMacro, wp / 260.0).rgb;
  vec3 mac2 = texture2D(tMacro, wp / 61.0).rgb;
  float tRough = 0.95;
  vec3 c;
  float pEdge = 0.0;
  if (vT < 0.5 || vT > 3.5) {
    // lawn albedo, mowing stripes and seasonal lawn tones come from the vegetation module (veg_lawn.js)
    c = vegLawn(wp, vT < 0.5 ? 1.0 : 0.0);
    // ground-detail mask: darker/worn strips along path edges, desire lines, bare patches, clover, litter drifts
    if (uGMaskOn > 0.5) {
      vec2 gm_ = texture2D(tGMask, (wp - uGMaskXf.xy) * uGMaskXf.z).rg;
      pEdge = (1.0 - smoothstep(0.42, 0.78, gm_.r)) * step(0.02, gm_.r);
      float worn_ = gm_.g * (0.75 + 0.5 * texture2D(tDirt, wp * 0.9).r - 0.25);
      vec3 dirt_ = texture2D(tDirt, wp * 0.5).rgb * vec3(0.55, 0.45, 0.33);
      c *= 1.0 - 0.16 * pEdge;
      c = mix(c, c * vec3(1.15, 1.0, 0.72), pEdge * 0.35);
      c = mix(c, mix(c * vec3(1.2, 1.05, 0.75), dirt_, 0.55), clamp(worn_ * 1.25, 0.0, 0.85));
      c = mix(c, c * vec3(1.45, 0.82, 0.48), uLitter * pEdge * (0.4 + 0.6 * mac2.g) * (1.0 - uSeasonV.z));
    }
    {
      vec2 cg_ = wp * 2.6;
      float fc_ = 1.0 - smoothstep(0.12, 0.35, fwidth(cg_.x));
      float ch_ = wHash12(floor(cg_));
      float cl_ = step(ch_, 0.055) * (1.0 - smoothstep(0.12, 0.3, length(fract(cg_) - 0.5))) * fc_;
      c = mix(c, (ch_ < 0.004 && uSeasonV.x > 0.5) ? mix(c, vec3(0.7, 0.7, 0.62), 0.6) : c * vec3(0.72, 0.98, 0.78), cl_ * (1.0 - uSeasonV.w * 0.7));
    }
    if (vT > 3.5) {
      vec3 lit_ = texture2D(tDirt, wp * 0.21).rgb * vec3(0.52, 0.4, 0.27);
      c = mix(c * 0.75, lit_, 0.45 + 0.35 * mac2.r);
    }
  } else if (vT < 1.5) {
    c = texture2D(tDirt, wp * 0.33).rgb * (0.88 + 0.24 * mac.r);
  } else if (vT < 2.5) {
    vec3 g1 = vegLawn(wp, 0.0) * 1.15;
    float sw_ = fwidth(wp.x / 10.0);
    float st_ = smoothstep(0.5 - sw_, 0.5 + sw_, fract(wp.x / 10.0));
    c = g1 * mix(0.86, 1.1, st_) * vec3(0.92, 1.12, 0.86);
  } else {
    c = vec3(0.8 + 0.2 * texture2D(tDirt, wp * 0.5).r);
    tRough = 0.82;
  }
  c *= vColor;
  diffuseColor.rgb = c;
`;

const PARKING_GLSL = /* glsl */`
  vec2 wp = vWPos.xz;
  vec3 asp = texture2D(tAsphalt, wp * 0.125).rgb;
  vec3 mac = texture2D(tMacro, wp / 90.0).rgb;
  asp *= (0.9 + 0.2 * mac.r) * 1.55;
  vec2 pu = vLotUv;
  float per = 18.0;
  float pv = mod(pu.y, per);
  float inRow = step(pv, 5.4) + step(12.6, pv);
  float fwu = max(fwidth(pu.x), 1e-3), fwv = max(fwidth(pu.y), 1e-3);
  float dx = abs(fract(pu.x / 2.75 + 0.5) - 0.5) * 2.75;
  float lineU = 1.0 - smoothstep(0.055, 0.055 + fwu, dx);
  float dv = min(pv, per - pv);
  float lineV = 1.0 - smoothstep(0.055, 0.055 + fwv, dv);
  float paint = clamp(lineU * inRow + lineV, 0.0, 1.0) * (1.0 - smoothstep(0.2, 0.9, max(fwu, fwv)));
  paint *= 0.75 + 0.25 * texture2D(tAsphalt, wp * 0.5).a;
  vec3 c = mix(asp * vColor, vec3(0.86, 0.85, 0.8), paint);
  diffuseColor.rgb = c;
`;

const WATER_N = /* glsl */`
  {
    vec2 p_ = vWPos.xz;
    float t_ = uTime;
    vec2 g_ = vec2(0.0);
    vec2 d1 = vec2(0.8, 0.6), d2 = vec2(-0.5, 0.866), d3 = vec2(0.2, -0.98), d4 = vec2(-0.9, -0.3);
    g_ += d1 * cos(dot(d1, p_) * 0.9 + t_ * 1.3) * 0.05;
    g_ += d2 * cos(dot(d2, p_) * 1.7 + t_ * 1.9) * 0.04;
    g_ += d3 * cos(dot(d3, p_) * 3.3 + t_ * 2.7) * 0.025;
    g_ += d4 * cos(dot(d4, p_) * 6.1 + t_ * 3.6) * 0.018;
    g_ += vec2(0.7, -0.7) * cos(dot(vec2(0.7, -0.7), p_) * 11.0 + t_ * 5.0) * 0.012;
    float fw_ = length(fwidth(p_));
    g_ *= 1.0 - smoothstep(0.08, 0.6, fw_);
    vec3 nW_ = normalize(vec3(-g_.x, 1.0, -g_.y));
    normal = normalize((viewMatrix * vec4(nW_, 0.0)).xyz);
  }
`;

// Near-camera snow character: soft drift relief, blue hollows, trodden footprints, sparkle, faint night glow.
// K = snow amount expression, TR = trodden factor (1 on walks, ~0 on lawns). Gated by uSnow and distance.
const snowDetailGLSL = (K, TR) => /* glsl */`
  if (uSnow > 0.02) {
    float sd_ = length(vViewPosition);
    float sk_ = (${K}) * (1.0 - smoothstep(50.0, 95.0, sd_));
    if (sk_ > 0.003) {
      vec2 sq_ = vWPos.xz;
      float tr_ = ${TR};
      float sh_ = texture2D(tMacro, sq_ / 11.0).r * 0.65 + texture2D(tMacro, sq_ / 2.7).g * 0.35;
      vec2 fc_ = sq_ / vec2(0.46, 0.8); vec2 fi_ = floor(fc_);
      float fh_ = wHash12(fi_);
      vec2 ff_ = fract(fc_) - 0.5 + (vec2(wHash12(fi_ + 7.1), wHash12(fi_ + 3.7)) - 0.5) * 0.45;
      float fp_ = (1.0 - smoothstep(0.45, 1.0, length(ff_ * vec2(3.4, 2.1)))) * step(1.0 - 0.6 * tr_, fh_) * (1.0 - smoothstep(22.0, 40.0, sd_));
      float pk_ = tr_ * smoothstep(0.35, 0.6, texture2D(tMacro, sq_ / 5.0).b);
      vec3 sc_ = mix(vec3(0.70, 0.78, 0.96), vec3(1.0, 1.0, 1.0), smoothstep(0.28, 0.7, sh_));
      sc_ *= 1.0 - 0.12 * pk_;
      sc_ = mix(sc_, vec3(0.55, 0.62, 0.8), fp_ * 0.55);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * sc_ * 1.07, sk_);
      normal = wBump(normal, (sh_ * mix(0.3, 0.08, tr_) - fp_ * 0.035) * sk_, -vViewPosition);
      float sg_ = wHash12(floor(sq_ * 70.0));
      vec3 sv_ = normalize(vViewPosition);
      float sp_ = step(0.992, sg_) * smoothstep(0.75, 1.0, sin(sg_ * 400.0 + dot(sv_.xy, vec2(31.0, 23.0)) + dot(sq_, vec2(1.7, 1.3))));
      totalEmissiveRadiance += vec3(0.75, 0.85, 1.0) * sp_ * sk_ * (1.0 - fp_) * (1.0 - smoothstep(6.0, 26.0, sd_)) * 0.5;
      totalEmissiveRadiance += vec3(0.030, 0.040, 0.066) * sk_;
    }
  }
`;

export function makeGroundMaterials(ctx, tex) {
  const L = lawnShading(ctx);
  const U = ctx.uniforms;
  const terrain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  patch(terrain, {
    key: 'world-terrain-v8', world: true, layerBias: true, clouds: true, season: true,
    uniforms: { tDirt: { value: tex.dirt }, tMacro: { value: tex.macro }, uSnow: U.uSnow, uWet: U.uWet, tGMask: WU.tGMask, uGMaskXf: WU.uGMaskXf, uGMaskOn: WU.uGMaskOn, ...contactUniforms(), ...L.uniforms },
    vertexPars: 'attribute float aT; varying float vT;',
    vBegin: 'vT = aT;',
    fragmentPars: 'uniform sampler2D tDirt; uniform sampler2D tMacro; uniform float uSnow; uniform float uWet; uniform sampler2D tGMask; uniform vec3 uGMaskXf; uniform float uGMaskOn; varying float vT;' + CONTACT_PARS + L.glslPars,
    frag: {
      color_fragment: { replace: TERRAIN_GLSL },
      roughnessmap_fragment: { after: 'roughnessFactor = tRough;' },
      lights_physical_fragment: {
        before: CONTACT_GLSL + `
        {
          float sn_ = clamp(uSnow * 1.6 - mac2.b * 0.6 + pEdge * uSnow * 0.5, 0.0, 1.0); // plowed drifts along path edges
          diffuseColor.rgb *= 1.0 - uWet * 0.28 * (1.0 - sn_);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), sn_);
        ` + snowDetailGLSL('sn_', '((vT > 0.5 && vT < 3.5) ? 1.0 : 0.12)') + `
        }`,
      },
    },
  });

  const parking = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  patch(parking, {
    key: 'world-parking-v3', world: true, layerBias: true, clouds: true, puddles: true,
    uniforms: { tAsphalt: { value: tex.asphalt }, tMacro: { value: tex.macro }, uSnow: U.uSnow, uWet: U.uWet, ...contactUniforms() },
    vertexPars: 'varying vec2 vLotUv;',
    vBegin: 'vLotUv = uv;',
    fragmentPars: 'uniform sampler2D tAsphalt; uniform sampler2D tMacro; uniform float uSnow; uniform float uWet; varying vec2 vLotUv;' + CONTACT_PARS,
    frag: {
      color_fragment: { replace: PARKING_GLSL },
      lights_physical_fragment: { before: CONTACT_GLSL + weatherGLSL(0.8, 0.35, 0.75) + puddleGLSL('tMacro', 1.0) },
    },
  });

  const plaza = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  patch(plaza, {
    key: 'world-plaza-v5', world: true, layerBias: true, clouds: true, puddles: true,
    uniforms: { tPavers: { value: tex.pavers }, tMacro: { value: tex.macro }, uSnow: U.uSnow, uWet: U.uWet, ...photoArrayUniforms(['pavers'], 'CN'), ...contactUniforms() },
    fragmentPars: 'uniform sampler2D tPavers; uniform sampler2D tMacro; uniform float uSnow; uniform float uWet;' + photoArrayPars(['pavers'], 'CN') + CONTACT_PARS,
    frag: {
      color_fragment: { after: `
        vec4 pv_ = texture2D(tPavers, vWPos.xz * 0.5); float pB_ = (pv_.a - 1.0) * 0.01;
        vec2 puv_ = vWPos.xz / 1.8;
        if (uPaversOn > 0.5) { pv_.rgb = phTC(PH_PAVERS, puv_).rgb * vec3(1.04, 1.0, 0.93); pB_ = 0.0; }
        diffuseColor.rgb *= pv_.rgb * (0.9 + 0.2 * texture2D(tMacro, vWPos.xz / 40.0).r);
      ` },
      normal_fragment_maps: { after: 'normal = wBump(normal, pB_, -vViewPosition); if (uPaversOn > 0.5 && uPHQ > 0.5) normal = wNormalMap(normal, -vViewPosition, puv_, phTN(PH_PAVERS, puv_).rgb, 0.9);' },
      lights_physical_fragment: { before: CONTACT_GLSL + weatherGLSL(0.9, 0.3, 0.7) + snowDetailGLSL('clamp(uSnow * 0.9, 0.0, 1.0)', '1.0') + puddleGLSL('tMacro', 0.8) },
    },
  });

  const water = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.07, metalness: 0.0, envMapIntensity: 1.0 });
  patch(water, {
    key: 'world-water-v2', world: true, layerBias: true, clouds: true,
    uniforms: { uTime: U.uTime },
    fragmentPars: 'uniform float uTime;',
    frag: { normal_fragment_maps: { after: WATER_N } },
  });
  return { terrain, parking, plaza, water };
}

const TYPES = {
  lot: { mat: 'terrain', t: 0, layer: 1, col: ['#efeee0'] },
  park: { mat: 'terrain', t: 0, layer: 2, col: ['#ffffff', '#f6fff0'] },
  grass: { mat: 'terrain', t: 0, layer: 3, col: ['#ffffff', '#f2fbe9', '#fffbf0', '#eaf5e2'] },
  wood: { mat: 'terrain', t: 4, layer: 4, col: ['#d8d2c0', '#cfcab8'] },
  dirt: { mat: 'terrain', t: 1, layer: 5, col: ['#8e7659', '#9a8062'] },
  sand: { mat: 'terrain', t: 1, layer: 6, col: ['#d9c69a', '#e0cfa6'] },
  pitch: { mat: 'terrain', t: 2, layer: 7, col: ['#ffffff'] },
  court: { mat: 'terrain', t: 3, layer: 7, col: ['#4e7d5c', '#3f6c8f', '#5a7f4e', '#8a4e3c'] },
  track: { mat: 'terrain', t: 3, layer: 7, col: ['#a5432f'] },
  water: { mat: 'water', t: 0, layer: 8, col: ['#0a1c1f'] },
  pool: { mat: 'water', t: 0, layer: 8.5, col: ['#2f8ea0'] },
  fountain: { mat: 'water', t: 0, layer: 9, col: ['#3a7f8c'] },
  parking: { mat: 'parking', t: 0, layer: 9.5, col: ['#ffffff', '#f1f1f4', '#e6e6e8'] },
  plaza: { mat: 'plaza', t: 0, layer: 10.5, col: ['#ffffff'] },
};

const tmpC = new THREE.Color();
const linHex = (h) => { tmpC.set(h); return [tmpC.r, tmpC.g, tmpC.b]; };

export async function buildGround(ctx, tex, parent, lod) {
  const { data } = ctx;
  const mats = makeGroundMaterials(ctx, tex);
  const [bx0, bz0, bx1, bz1] = data.bounds;
  const M = 1500;

  // ---- base plane (split into a few tiles so frustum culling can help)
  const tiles = 6;
  const X0 = bx0 - M, X1 = bx1 + M, Z0 = bz0 - M, Z1 = bz1 + M;
  const baseBatch = new Batch({ aT: 1, aLayer: 1 });
  const baseCol = linHex('#e6eadc');
  for (let i = 0; i < tiles; i++) for (let j = 0; j < tiles; j++) {
    const xa = X0 + ((X1 - X0) * i) / tiles, xb = X0 + ((X1 - X0) * (i + 1)) / tiles;
    const za = Z0 + ((Z1 - Z0) * j) / tiles, zb = Z0 + ((Z1 - Z0) * (j + 1)) / tiles;
    const ex = { aT: [0], aLayer: [0] };
    const a = baseBatch.vert(xa, 0, za, 0, 1, 0, 0, 0, baseCol, ex);
    const b = baseBatch.vert(xb, 0, za, 0, 1, 0, 0, 0, baseCol, ex);
    const c = baseBatch.vert(xb, 0, zb, 0, 1, 0, 0, 0, baseCol, ex);
    const d = baseBatch.vert(xa, 0, zb, 0, 1, 0, 0, 0, baseCol, ex);
    // CCW seen from above (+y): a(xa,za) -> d(xa,zb) -> c(xb,zb)
    baseBatch.tri(a, d, c); baseBatch.tri(a, c, b);
  }
  const base = new THREE.Mesh(baseBatch.toGeometry(), mats.terrain);
  base.receiveShadow = true;
  base.matrixAutoUpdate = false;
  base.name = 'world-ground';
  parent.add(base);

  // ---- areas
  const batches = new ChunkedBatches(500, { aT: 1, aLayer: 1 });
  const rank = {};
  const areas = data.areas;
  for (let ai = 0; ai < areas.length; ai++) {
    const a = areas[ai];
    if (ai % 200 === 0) { ctx.progress(ai / areas.length, 'Laying lawns and lots'); await yieldFrame(); }
    const T = TYPES[a.t];
    if (!T) continue;
    let ring = cleanRing(a.p);
    if (ring.length < 6) continue;
    ring = ccw(ring);
    const holes = (a.holes || []).map((h) => cw(cleanRing(h))).filter((h) => h.length >= 6);
    const { pts, tris } = triangulate(ring, holes);
    if (!tris.length) continue;
    rank[a.t] = (rank[a.t] || 0) + 1;
    const layer = T.layer + Math.min(0.45, rank[a.t] * 0.0005);
    const y = layerY(layer);
    // centroid for chunking
    let cx = 0, cz = 0;
    for (let i = 0; i < ring.length; i += 2) { cx += ring[i]; cz += ring[i + 1]; }
    cx /= ring.length / 2; cz /= ring.length / 2;
    const h = hash2(cx, cz);
    const col = linHex(T.col[Math.floor(h * T.col.length)]);
    const B = batches.get(T.mat, cx, cz);
    // parking lot frame: longest edge direction
    let ux = 1, uz = 0;
    if (T.mat === 'parking') {
      let best = 0;
      for (let i = 0; i < ring.length; i += 2) {
        const j = (i + 2) % ring.length;
        const dx = ring[j] - ring[i], dz = ring[j + 1] - ring[i + 1];
        const l = Math.hypot(dx, dz);
        if (l > best) { best = l; ux = dx / l; uz = dz / l; }
      }
    }
    const ex = { aT: [T.t], aLayer: [layer] };
    const o = B.n;
    for (const p of pts) {
      const u = (p.x - cx) * ux + (p.y - cz) * uz, v = -(p.x - cx) * uz + (p.y - cz) * ux;
      B.vert(p.x, y, p.y, 0, 1, 0, u, v + 2.0, col, ex);
    }
    for (const t of tris) {
      const A = pts[t[0]], Bp = pts[t[1]], C = pts[t[2]];
      const cy = (Bp.y - A.y) * (C.x - A.x) - (Bp.x - A.x) * (C.y - A.y);
      if (cy > 0) B.tri(o + t[0], o + t[1], o + t[2]); else B.tri(o + t[0], o + t[2], o + t[1]);
    }
  }
  const meshes = batches.build(parent, mats, { cast: false, receive: true, flat: (m) => ({ parking: 600, plaza: 600 })[m] }, lod);
  return { meshes, materials: mats, base };
}
