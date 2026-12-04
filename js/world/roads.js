// Roads (asphalt ribbons with lane markings + kerbs), footpaths (jointed concrete), steps, crossings,
// rails (ballast, sleepers, steel) and streams.
import * as THREE from 'three';
import { ChunkedBatches, Grid, hash2, segDist2, yieldFrame } from './util.js';
import { patch, weatherGLSL, puddleGLSL, CONTACT_GLSL, CONTACT_PARS, contactUniforms } from './shaders.js';
import { photoArrayUniforms, photoArrayPars } from './photo.js';
import { layerY } from './ground.js';

export const CHUNK = 420;

const VEH = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'service', 'primary_link', 'secondary_link', 'tertiary_link', 'track']);
const KERBED = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'primary_link', 'secondary_link', 'tertiary_link']);
const FOOT = new Set(['footway', 'path', 'cycleway', 'pedestrian', 'steps']);

const tmpC = new THREE.Color();
const linHex = (h, k = 1) => { tmpC.set(h); return [tmpC.r * k, tmpC.g * k, tmpC.b * k]; };

function makeMaterials(ctx, tex) {
  const U = ctx.uniforms;
  const road = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  patch(road, {
    key: 'world-road-v4', world: true, layerBias: true, clouds: true, puddles: true,
    uniforms: { tAsphalt: { value: tex.asphalt }, tMacro: { value: tex.macro }, uSnow: U.uSnow, uWet: U.uWet, ...photoArrayUniforms(['asphalt'], 'C') },
    fragmentPars: 'uniform sampler2D tAsphalt; uniform sampler2D tMacro; uniform float uSnow; uniform float uWet;' + photoArrayPars(['asphalt'], 'C'),
    frag: {
      color_fragment: { after: `vec4 as_ = texture2D(tAsphalt, vWPos.xz * 0.125); vec3 mc_ = texture2D(tMacro, vWPos.xz / 80.0).rgb;
        vec3 asc_ = as_.rgb;
        float oil_ = 0.0;
        if (uAsphaltOn > 0.5) {
          // photo asphalt (aggregate), 2 scales on high; procedural patches/cracks/seal kept via luminance ratio
          vec3 p1_ = phTC(PH_ASPHALT, vWPos.xz / 2.6).rgb;
          if (uPHQ > 0.5) p1_ = mix(p1_, phTC(PH_ASPHALT, vWPos.xz / 11.3 + 0.41).rgb, 0.45);
          asc_ = p1_ * 3.6 * clamp(as_.r / 0.26, 0.3, 1.45);
        }
        { // oil drips: dark soft spots in a sparse cell grid
          vec2 oc_ = vWPos.xz / 4.0; vec2 oi_ = floor(oc_);
          float oh_ = wHash12(oi_ + 9.3);
          float od_ = length(fract(oc_) - 0.5 - (vec2(wHash12(oi_ + 3.1), wHash12(oi_ + 6.2)) - 0.5) * 0.5);
          oil_ = step(oh_, 0.07) * (1.0 - smoothstep(0.04, 0.14, od_));
          asc_ *= 1.0 - 0.35 * oil_;
        }
        diffuseColor.rgb *= asc_ * (0.88 + 0.24 * mc_.g);
        { // manhole covers (cast iron, procedural, ~1 per 31 m cell where it lands on a road)
          vec2 mcc_ = vWPos.xz / 31.0; vec2 mid_ = floor(mcc_);
          vec2 mp_ = (mid_ + 0.5 + (vec2(wHash12(mid_ + 1.1), wHash12(mid_ + 2.2)) - 0.5) * 0.7) * 31.0;
          vec2 dq_ = vWPos.xz - mp_; float md_ = length(dq_);
          if (wHash12(mid_ + 5.1) < 0.6 && md_ < 0.42) {
            float rim_ = smoothstep(0.3, 0.33, md_);
            float hatch_ = step(0.5, fract((dq_.x + dq_.y) * 9.0)) * step(0.5, fract((dq_.x - dq_.y) * 9.0));
            vec3 iron_ = vec3(0.13, 0.12, 0.11) * (0.8 + 0.35 * hatch_);
            diffuseColor.rgb = mix(iron_, vec3(0.2, 0.19, 0.17), rim_) * (1.0 - smoothstep(0.38, 0.42, md_)) + diffuseColor.rgb * smoothstep(0.38, 0.42, md_);
          }
        } float rB_ = (as_.a - 1.0) * 0.006 * (1.0 - smoothstep(0.03, 0.15, length(fwidth(vWPos.xz)))) * (1.0 - 0.85 * uWet);` },
      roughnessmap_fragment: { after: 'roughnessFactor = mix(roughnessFactor, 0.55, oil_);' },
      normal_fragment_maps: { after: 'normal = wBump(normal, rB_, -vViewPosition);' },
      lights_physical_fragment: { before: weatherGLSL(0.55, 0.4, 0.8) + puddleGLSL('tMacro', 1.0) },
    },
  });
  const path = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  patch(path, {
    key: 'world-path-v4', world: true, layerBias: true, clouds: true, puddles: true,
    uniforms: { tSide: { value: tex.sidewalk }, tMacro: { value: tex.macro }, uSnow: U.uSnow, uWet: U.uWet, ...photoArrayUniforms(['concrete'], 'C'), ...contactUniforms() },
    vertexPars: 'varying vec2 vPUv;',
    vBegin: 'vPUv = uv;',
    fragmentPars: 'uniform sampler2D tSide; uniform sampler2D tMacro; uniform float uSnow; uniform float uWet; varying vec2 vPUv;' + photoArrayPars(['concrete'], 'C') + CONTACT_PARS,
    frag: {
      color_fragment: { after: `vec4 sw_ = texture2D(tSide, vPUv / 1.5); vec3 mc_ = texture2D(tMacro, vWPos.xz / 70.0).rgb; diffuseColor.rgb *= sw_.rgb * (0.86 + 0.26 * mc_.b);
        diffuseColor.rgb *= 0.93 + 0.12 * wHash12(floor(vPUv / 1.5) + 0.37); // slab-to-slab tone (pours)
        if (uConcreteOn > 0.5) diffuseColor.rgb *= mix(vec3(1.0), phTC(PH_CONCRETE, vWPos.xz / 3.0).rgb / 0.48, 0.65) * 0.84;
        { // damp darker patches + gum specks + faint grime
          diffuseColor.rgb *= 1.0 - 0.09 * smoothstep(0.58, 0.8, texture2D(tMacro, vWPos.xz / 9.0).g);
          vec2 gg_ = vWPos.xz * 3.0; float gh_ = wHash12(floor(gg_));
          float gs_ = step(gh_, 0.022) * (1.0 - smoothstep(0.08, 0.16, length(fract(gg_) - 0.5))) * (1.0 - smoothstep(0.1, 0.3, fwidth(gg_.x)));
          diffuseColor.rgb *= 1.0 - 0.45 * gs_;
        } float pB_ = (sw_.a - 1.0) * 0.006;` },
      normal_fragment_maps: { after: 'normal = wBump(normal, pB_, -vViewPosition);' },
      lights_physical_fragment: { before: CONTACT_GLSL + weatherGLSL(0.85, 0.3, 0.6) + puddleGLSL('tMacro', 0.7) },
    },
  });
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  patch(paint, {
    key: 'world-paint-v2', world: true, layerBias: true, clouds: true,
    uniforms: { tAsphalt: { value: tex.asphalt }, uSnow: U.uSnow, uWet: U.uWet },
    fragmentPars: 'uniform sampler2D tAsphalt; uniform float uSnow; uniform float uWet;',
    frag: {
      color_fragment: { after: 'float wr_ = texture2D(tAsphalt, vWPos.xz * 0.37).r; diffuseColor.rgb *= 0.78 + 0.5 * wr_;' },
      lights_physical_fragment: { before: weatherGLSL(0.6, 0.2, 0.6) },
    },
  });
  const steel = new THREE.MeshStandardMaterial({ color: 0x6d6a66, roughness: 0.35, metalness: 0.85 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x4d3c2e, roughness: 0.95, metalness: 0 });
  return { road, path, paint, steel, wood };
}

// Per-vertex mitre vectors for a polyline -> {mx, mz, s, dist}
function mitres(p) {
  const n = p.length / 2;
  const mx = new Float32Array(n), mz = new Float32Array(n), s = new Float32Array(n), dist = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let n0x = 0, n0z = 0, n1x = 0, n1z = 0;
    if (i > 0) { const dx = p[2 * i] - p[2 * i - 2], dz = p[2 * i + 1] - p[2 * i - 1]; const l = Math.hypot(dx, dz) || 1; n0x = dz / l; n0z = -dx / l; dist[i] = dist[i - 1] + l; }
    if (i < n - 1) { const dx = p[2 * i + 2] - p[2 * i], dz = p[2 * i + 3] - p[2 * i + 1]; const l = Math.hypot(dx, dz) || 1; n1x = dz / l; n1z = -dx / l; }
    if (i === 0) { n0x = n1x; n0z = n1z; }
    if (i === n - 1) { n1x = n0x; n1z = n0z; }
    let x = n0x + n1x, z = n0z + n1z;
    const l = Math.hypot(x, z);
    if (l < 1e-4) { x = n1x; z = n1z; } else { x /= l; z /= l; }
    const d = x * n0x + z * n0z;
    mx[i] = x; mz[i] = z; s[i] = Math.min(3, 1 / Math.max(0.33, d));
  }
  return { mx, mz, s, dist };
}

function offsetPoly(p, M, off) {
  const o = new Float32Array(p.length);
  for (let i = 0; i < p.length / 2; i++) { o[2 * i] = p[2 * i] + M.mx[i] * M.s[i] * off; o[2 * i + 1] = p[2 * i + 1] + M.mz[i] * M.s[i] * off; }
  return o;
}

// Flat ribbon. uvMode: 'world' (x,z) or 'ribbon' (across metres, along metres * vScale)
function ribbon(B, p, w, y, col, ex, uvMode = 'world', vScale = 1) {
  const n = p.length / 2;
  if (n < 2) return;
  const M = mitres(p);
  const hw = w / 2;
  const base = B.n;
  for (let i = 0; i < n; i++) {
    const x = p[2 * i], z = p[2 * i + 1];
    const ox = M.mx[i] * M.s[i] * hw, oz = M.mz[i] * M.s[i] * hw;
    if (uvMode === 'world') {
      B.vert(x + ox, y, z + oz, 0, 1, 0, x + ox, z + oz, col, ex);
      B.vert(x - ox, y, z - oz, 0, 1, 0, x - ox, z - oz, col, ex);
    } else {
      B.vert(x + ox, y, z + oz, 0, 1, 0, 0, M.dist[i] * vScale, col, ex);
      B.vert(x - ox, y, z - oz, 0, 1, 0, w, M.dist[i] * vScale, col, ex);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const a = base + 2 * i, b = a + 1, c = a + 3, d = a + 2; // L_i, R_i, R_i+1, L_i+1
    const ax = B.pos[a * 3], az = B.pos[a * 3 + 2];
    const bx = B.pos[b * 3], bz = B.pos[b * 3 + 2];
    const cx = B.pos[c * 3], cz = B.pos[c * 3 + 2];
    const cy = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (cy > 0) { B.tri(a, b, c); B.tri(a, c, d); } else { B.tri(a, c, b); B.tri(a, d, c); }
  }
}

// Straight quads along a polyline (pieces), optionally dashed; skip(x,z) suppresses pieces.
function pieces(p, on, off, fn) {
  let phase = 0; // distance into current dash cycle
  const cyc = on + off;
  for (let i = 0; i < p.length / 2 - 1; i++) {
    const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-3) continue;
    const dx = (bx - ax) / L, dz = (bz - az) / L;
    let t = 0;
    while (t < L - 1e-3) {
      if (off > 0) {
        if (phase < on) {
          const seg = Math.min(on - phase, L - t);
          fn(ax + dx * t, az + dz * t, ax + dx * (t + seg), az + dz * (t + seg), dx, dz);
          t += seg; phase += seg;
        } else {
          const seg = Math.min(cyc - phase, L - t);
          t += seg; phase += seg;
          if (phase >= cyc - 1e-4) phase = 0;
        }
      } else {
        const seg = Math.min(on, L - t);
        fn(ax + dx * t, az + dz * t, ax + dx * (t + seg), az + dz * (t + seg), dx, dz);
        t += seg;
      }
    }
  }
}

function flatQuad(B, ax, az, bx, bz, dx, dz, hw, y, col, ex, uvMode, v0) {
  const nx = dz * hw, nz = -dx * hw;
  const L = Math.hypot(bx - ax, bz - az);
  const uv = uvMode === 'world'
    ? [[ax + nx, az + nz], [ax - nx, az - nz], [bx - nx, bz - nz], [bx + nx, bz + nz]]
    : [[0, v0], [hw * 2, v0], [hw * 2, v0 + L], [0, v0 + L]];
  const a = B.vert(ax + nx, y, az + nz, 0, 1, 0, uv[0][0], uv[0][1], col, ex);
  const b = B.vert(ax - nx, y, az - nz, 0, 1, 0, uv[1][0], uv[1][1], col, ex);
  const c = B.vert(bx - nx, y, bz - nz, 0, 1, 0, uv[2][0], uv[2][1], col, ex);
  const d = B.vert(bx + nx, y, bz + nz, 0, 1, 0, uv[3][0], uv[3][1], col, ex);
  const cy = ((az - nz) - (az + nz)) * ((bx - nx) - (ax + nx)) - ((ax - nx) - (ax + nx)) * ((bz - nz) - (az + nz));
  if (cy > 0) { B.tri(a, b, c); B.tri(a, c, d); } else { B.tri(a, c, b); B.tri(a, d, c); }
}

// Vertical quad from (ax,az)-(bx,bz), y0..y1, facing direction (fx,fz)
function vQuad(B, ax, az, bx, bz, y0, y1, fx, fz, col, ex, u0) {
  const L = Math.hypot(bx - ax, bz - az);
  const a = B.vert(ax, y0, az, fx, 0, fz, u0, 0, col, ex);
  const b = B.vert(bx, y0, bz, fx, 0, fz, u0 + L, 0, col, ex);
  const c = B.vert(bx, y1, bz, fx, 0, fz, u0 + L, (y1 - y0) * 3, col, ex);
  const d = B.vert(ax, y1, az, fx, 0, fz, u0, (y1 - y0) * 3, col, ex);
  // normal of (a,d,c) = up x dir ; pick winding so it matches f
  const dx = bx - ax, dz = bz - az;
  const nx = dz, nz = -dx; // (a,d,c) normal direction
  if (nx * fx + nz * fz > 0) { B.tri(a, d, c); B.tri(a, c, b); } else { B.tri(a, c, d); B.tri(a, b, c); }
}

export async function buildRoads(ctx, tex, parent, lod, groundMats) {
  const { data } = ctx;
  const detail = ctx.quality.detail || 'high';
  const mats = makeMaterials(ctx, tex);
  const batches = new ChunkedBatches(CHUNK, { aLayer: 1 });
  const roads = data.roads;

  // ---- junctions among vehicular roads (degree >= 3)
  const nodes = new Map();
  const key = (x, z) => Math.round(x * 2) + ',' + Math.round(z * 2);
  for (const r of roads) {
    if (!VEH.has(r.t)) continue;
    const n = r.p.length / 2;
    for (let i = 0; i < n; i++) {
      const k = key(r.p[2 * i], r.p[2 * i + 1]);
      let e = nodes.get(k);
      if (!e) nodes.set(k, (e = { x: r.p[2 * i], z: r.p[2 * i + 1], deg: 0, w: 0 }));
      e.deg += i === 0 || i === n - 1 ? 1 : 2;
      e.w = Math.max(e.w, r.w || 6);
    }
  }
  // vehicular road surfaces, to keep one road's paint/kerbs off another road's carriageway
  const vehSeg = new Grid(30);
  for (let id = 0; id < roads.length; id++) {
    const r = roads[id];
    if (!VEH.has(r.t) || !r.p || r.p.length < 4) continue;
    const hw = Math.max(3, Math.min(r.w || 6, 24)) / 2;
    for (let i = 0; i < r.p.length / 2 - 1; i++) {
      const ax = r.p[2 * i], az = r.p[2 * i + 1], bx = r.p[2 * i + 2], bz = r.p[2 * i + 3];
      vehSeg.addBox(Math.min(ax, bx) - hw, Math.min(az, bz) - hw, Math.max(ax, bx) + hw, Math.max(az, bz) + hw, { ax, az, bx, bz, hw, id, t: r.t, ow: !!r.ow });
    }
  }
  // true if (x,z) lies on the surface of a vehicular road other than 'id' (inset by margin)
  const onOther = (x, z, id, margin) => vehSeg.query(x, z, 1, (s) => {
    if (s.id === id) return false;
    const r = s.hw - margin;
    if (r <= 0) return false;
    // only count points alongside the other segment (not off its end caps), so ways that merely
    // continue each other end-to-end don't erase each other's markings at the joint
    const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? ((x - s.ax) * dx + (z - s.az) * dz) / l2 : -1;
    if (t <= 0 || t >= 1) return false;
    return segDist2(x, z, s.ax, s.az, s.bx, s.bz) < r * r;
  });
  const junc = new Grid(40);
  for (const e of nodes.values()) if (e.deg >= 3) junc.add(e.x, e.z, { x: e.x, z: e.z, r: e.w * 0.5 + 2.5 });
  const nearJ = (x, z, extra = 0) => junc.query(x, z, 20, (j) => {
    const dx = j.x - x, dz = j.z - z, r = j.r + extra;
    return dx * dx + dz * dz < r * r;
  });

  const WHITE = linHex('#ecebe4'), YELLOW = linHex('#e0b23a');
  const KERB_YELLOW = linHex('#e6b52c', 1.25), KERB_WHITE = linHex('#ffffff', 1.05), KERB_FACE = linHex('#ffffff', 0.95);
  const exL = (l) => ({ aLayer: [l] });

  for (let ri = 0; ri < roads.length; ri++) {
    const r = roads[ri];
    if (ri % 400 === 0) { ctx.progress(ri / roads.length, 'Paving roads and paths'); await yieldFrame(); }
    const p = r.p;
    if (!p || p.length < 4) continue;
    const mid = Math.floor(p.length / 4) * 2;
    const cx = p[mid], cz = p[mid + 1];
    const h = hash2(cx, cz);

    if (VEH.has(r.t)) {
      const w = Math.max(3, Math.min(r.w || 6, 24));
      const layer = r.t === 'service' || r.t === 'track' ? 13 : r.t.startsWith('primary') ? 14.6 : r.t.startsWith('secondary') ? 14.4 : 14;
      const y = layerY(layer);
      const col = r.t === 'track' ? linHex('#b7a890') : r.t === 'service' ? linHex('#ffffff', 1.02 + h * 0.1) : linHex('#ffffff', 0.94 + h * 0.1);
      const B = batches.get('road', cx, cz);
      ribbon(B, p, w, y, col, exL(layer), 'world');

      // markings
      const PB = batches.get('paint', cx, cz);
      const py = y + 0.012;
      const M = mitres(p);
      const big = r.t === 'primary' || r.t === 'secondary' || (r.t === 'tertiary' && w >= 9);
      const mk = (poly, lw, col2, on, off) => pieces(poly, on, off, (ax, az, bx, bz, dx, dz) => {
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        if (nearJ(mx, mz) || onOther(mx, mz, ri, 0.2) || onOther(ax, az, ri, 0.2) || onOther(bx, bz, ri, 0.2)) return;
        flatQuad(PB, ax, az, bx, bz, dx, dz, lw / 2, py, col2, exL(16), 'world');
      });
      if (big && !r.ow) {
        mk(offsetPoly(p, M, 0.13), 0.11, YELLOW, 6, 0);
        mk(offsetPoly(p, M, -0.13), 0.11, YELLOW, 6, 0);
      } else if (big && r.ow && w >= 7) {
        mk(p, 0.12, WHITE, 3, 9);
      } else if ((r.t === 'tertiary' || r.t === 'unclassified') && !r.ow && w >= 7) {
        mk(p, 0.11, YELLOW, 3, 6);
      }
      if (big && w >= 9) {
        mk(offsetPoly(p, M, w / 2 - 0.35), 0.12, WHITE, 6, 0);
        mk(offsetPoly(p, M, -(w / 2 - 0.35)), 0.12, WHITE, 6, 0);
        if (w >= 13 && !r.ow) {
          // 4-lane: dashed lane dividers
          mk(offsetPoly(p, M, w / 4), 0.11, WHITE, 3, 9);
          mk(offsetPoly(p, M, -w / 4), 0.11, WHITE, 3, 9);
        }
      }

      // kerbs
      if (KERBED.has(r.t) && detail !== 'low') {
        const KB = batches.get('path', cx, cz);
        const kh = 0.15, kw = 0.3;
        for (const side of [1, -1]) {
          const kp = offsetPoly(p, M, side * (w / 2 + kw / 2));
          let u = 0;
          pieces(kp, 6, 0, (ax, az, bx, bz, dx, dz) => {
            const L = Math.hypot(bx - ax, bz - az);
            const mx = (ax + bx) / 2, mz = (az + bz) / 2;
            if (nearJ(mx, mz, 2.5) || onOther(mx, mz, ri, -0.4)) { u += L; return; }
            const ytop = y + kh;
            // yellow no-parking kerb paint near signalised/major junctions
            const kc = nearJ(mx, mz, 16) ? KERB_YELLOW : KERB_WHITE;
            flatQuad(KB, ax, az, bx, bz, dx, dz, kw / 2, ytop, kc, exL(layer), 'ribbon', u);
            // faces: toward road (inner) and away (outer)
            const nx = dz * side, nz = -dx * side; // points away from road centre
            const ix0 = ax - nx * kw / 2, iz0 = az - nz * kw / 2, ix1 = bx - nx * kw / 2, iz1 = bz - nz * kw / 2;
            const ox0 = ax + nx * kw / 2, oz0 = az + nz * kw / 2, ox1 = bx + nx * kw / 2, oz1 = bz + nz * kw / 2;
            vQuad(KB, ix0, iz0, ix1, iz1, y - 0.02, ytop, -nx, -nz, kc === KERB_YELLOW ? KERB_YELLOW : KERB_FACE, exL(layer), u);
            vQuad(KB, ox0, oz0, ox1, oz1, 0, ytop, nx, nz, linHex('#ffffff', 0.95), exL(layer), u);
            u += L;
          });
        }
      }
      continue;
    }

    if (!FOOT.has(r.t)) continue;
    if (r.fw === 'crossing') {
      // zebra crossing (only the part over the road matters; draw full length)
      const w = Math.min(r.w || 3, 4);
      const PB = batches.get('paint', cx, cz);
      const py = layerY(16.5);
      const lw = Math.max(2.4, w);
      pieces(p, 0.5, 0.6, (ax, az, bx, bz, dx, dz) => flatQuad(PB, ax, az, bx, bz, dx, dz, lw / 2, py, WHITE, exL(16.5), 'world'));
      // stop bars on each approach lane (US: right-hand traffic), on two-way kerbed roads
      if (detail !== 'low') {
        const n2 = p.length / 2;
        const mx = (p[0] + p[2 * n2 - 2]) / 2, mz = (p[1] + p[2 * n2 - 1]) / 2;
        let host = null, bd = Infinity;
        vehSeg.query(mx, mz, 1, (sg) => {
          const d2 = segDist2(mx, mz, sg.ax, sg.az, sg.bx, sg.bz);
          if (d2 < bd && d2 < sg.hw * sg.hw) { bd = d2; host = sg; }
        });
        if (host && KERBED.has(host.t) && !host.ow && host.hw >= 3) {
          let dx = host.bx - host.ax, dz = host.bz - host.az;
          const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
          const nx = dz, nz = -dx;
          let t = ((mx - host.ax) * dx + (mz - host.az) * dz);
          const qx = host.ax + dx * t, qz = host.az + dz * t;
          const off = lw / 2 + 1.3, bl = host.hw - 0.5;
          for (const sd of [1, -1]) {
            const cxb = qx + dx * sd * off + nx * sd * (bl / 2 + 0.25), czb = qz + dz * sd * off + nz * sd * (bl / 2 + 0.25);
            flatQuad(PB, cxb - nx * bl / 2, czb - nz * bl / 2, cxb + nx * bl / 2, czb + nz * bl / 2, nx, nz, 0.22, py, WHITE, exL(16.5), 'world');
          }
        }
      }
      continue;
    }
    const w = Math.max(1.2, Math.min(r.w || 2, 8));
    const PB = batches.get('path', cx, cz);
    let layer = 12, col, vScale = 1;
    if (r.t === 'steps') { layer = 12.3; col = linHex('#ffffff', 1.08); vScale = 1.5 / 0.34; }
    else if (r.t === 'cycleway') { layer = 12.1; col = linHex('#ece6e0', 0.95); }
    else if (r.t === 'path') { layer = 11.8; col = linHex('#c9b596'); }
    else if (r.t === 'pedestrian') { layer = 12.2; col = linHex('#efe2d2'); }
    else col = linHex('#ffffff', 0.97 + h * 0.06);
    ribbon(PB, p, w, layerY(layer), col, exL(layer + (w > 3 ? 0.05 : 0)), 'ribbon', vScale);
  }

  // ---- rails
  const sleepers = [];
  const RB = new Map();
  for (const rl of data.rails || []) {
    if (rl.length < 4) continue;
    const cx = rl[0], cz = rl[1];
    const B = batches.get('road', cx, cz);
    ribbon(B, rl, 3.6, layerY(11), linHex('#9c8f80', 0.85), exL(11), 'world');
    const M = mitres(rl);
    // sleepers every 0.62 m
    pieces(rl, 0.62, 0, (ax, az, bx, bz, dx, dz) => sleepers.push((ax + bx) / 2, (az + bz) / 2, Math.atan2(dz, dx)));
    // steel rails as thin boxes along offset lines
    for (const side of [0.72, -0.72]) {
      const op = offsetPoly(rl, M, side);
      let sb = RB.get(B);
      if (!sb) { sb = batches.get('steel', cx, cz); RB.set(B, sb); }
      pieces(op, 4, 0, (ax, az, bx, bz, dx, dz) => {
        const nx = dz * 0.04, nz = -dx * 0.04;
        flatQuad(sb, ax, az, bx, bz, dx, dz, 0.04, 0.27, [1, 1, 1], exL(0), 'world');
        vQuad(sb, ax + nx, az + nz, bx + nx, bz + nz, 0.12, 0.27, dz, -dx, [1, 1, 1], exL(0), 0);
        vQuad(sb, ax - nx, az - nz, bx - nx, bz - nz, 0.12, 0.27, -dz, dx, [1, 1, 1], exL(0), 0);
      });
    }
  }

  // ---- streams
  for (const st of data.streams || []) {
    if (st.length < 4) continue;
    const B = batches.get('water', st[0], st[1]);
    ribbon(B, st, 2.6, layerY(8.2), linHex('#14302f'), exL(8.2), 'world');
  }

  const meshes = batches.build(parent, { road: mats.road, path: mats.path, paint: mats.paint, steel: mats.steel, water: groundMats.water }, { cast: (m) => m === 'steel', receive: true }, lod);

  if (sleepers.length) {
    const n = sleepers.length / 3;
    const g = new THREE.BoxGeometry(0.24, 0.14, 2.5);
    g.translate(0, 0.07, 0);
    const im = new THREE.InstancedMesh(g, mats.wood, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      v.set(sleepers[3 * i], 0.02, sleepers[3 * i + 1]);
      q.setFromAxisAngle(Y, -sleepers[3 * i + 2]);
      m.compose(v, q, s);
      im.setMatrixAt(i, m);
    }
    im.receiveShadow = true;
    im.computeBoundingSphere();
    parent.add(im);
  }
  return { meshes, materials: mats };
}
