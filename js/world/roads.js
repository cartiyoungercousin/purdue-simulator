// Roads (asphalt ribbons with lane markings + kerbs), footpaths (jointed concrete), steps, crossings,
// rails (ballast, sleepers, steel) and streams.
import * as THREE from 'three';
import { cullStatic } from './instances.js';
import { ChunkedBatches, Grid, hash2, segDist2, yieldFrame } from './util.js';
import { patch, weatherGLSL, puddleGLSL, shovelledGLSL, CONTACT_GLSL, CONTACT_PARS, contactUniforms } from './shaders.js';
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
    key: 'world-road-v5', world: true, layerBias: true, clouds: true, puddles: true,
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
        diffuseColor.rgb *= asc_ * (0.88 + 0.24 * mc_.g) * 1.55; // sun-bleached campus asphalt, albedo ~0.09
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
    key: 'world-path-v5', world: true, layerBias: true, clouds: true, puddles: true,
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
      lights_physical_fragment: { before: CONTACT_GLSL + weatherGLSL(0.0, 0.3, 0.6) + shovelledGLSL() + puddleGLSL('tMacro', 0.7) },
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

// Flat triangle facing up
function flatTri(B, x0, z0, x1, z1, x2, z2, y, col, ex) {
  const a = B.vert(x0, y, z0, 0, 1, 0, x0, z0, col, ex), b = B.vert(x1, y, z1, 0, 1, 0, x1, z1, col, ex), c = B.vert(x2, y, z2, 0, 1, 0, x2, z2, col, ex);
  const cy = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0);
  if (cy > 0) B.tri(a, b, c); else B.tri(a, c, b);
}
// Flat quad from 4 corners (any order around the outline)
function flatQuad4(B, P, y, col, ex) {
  const v = P.map(([x, z]) => B.vert(x, y, z, 0, 1, 0, x, z, col, ex));
  const cy = (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]) - (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]);
  if (cy > 0) { B.tri(v[0], v[1], v[2]); B.tri(v[0], v[2], v[3]); } else { B.tri(v[0], v[2], v[1]); B.tri(v[0], v[3], v[2]); }
}

// Lane layout across a vehicular way, in mitre-normal offsets s (+ = left of the polyline direction).
// Returns the motor-lane band [sR, sL], the centre (direction) divider sC, lane width and per-side bike/parking bands.
function laneLayout(r, w) {
  const hw = w / 2;
  const big = r.t === 'primary' || r.t === 'secondary' || (r.t === 'tertiary' && w >= 9);
  const ow = !!r.ow;
  const bk = (r.bk || ',').split(',');
  const bL = bk[0] === 'lane' ? 1.5 : 0, bR = bk[1] === 'lane' ? 1.5 : 0;
  const pL = r.pk === 'both' || r.pk === 'left' ? 2.4 : 0, pR = r.pk === 'both' || r.pk === 'right' ? 2.4 : 0;
  let ln = r.ln || (big ? (w >= 13 ? 4 : 2) : ow ? (big && w >= 7 ? 2 : 1) : 2);
  let sR = -hw + pR + bR, sL = hw - pL - bL;
  if (sL - sR < ln * 2.6) { // not enough room: drop parking, then bike lanes, then lanes
    sR = -hw + bR; sL = hw - bL;
    if (sL - sR < ln * 2.6) { sR = -hw; sL = hw; }
    ln = Math.max(1, Math.min(ln, Math.floor((sL - sR) / 2.6)));
  }
  const lw = (sL - sR) / ln;
  let lf, lb;
  if (ow) { lf = ln; lb = 0; } else {
    lf = r.lf !== undefined ? r.lf : r.lb !== undefined ? ln - r.lb : ln / 2;
    lb = ln - lf;
  }
  const sC = sR + lf * lw;
  return { hw, big, ow, ln, lf, lb, lw, sR, sL, sC, bL, bR, pL, pR, sharL: bk[0] === 'shared', sharR: bk[1] === 'shared' };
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

// ---------------------------------------------------------------------------------------------------------------
// Pavement glyphs. Local frame: `al` along the travel direction (tx,tz), `lat` to the driver's right.
function stroke(B, x0, z0, x1, z1, wid, y, col, ex) {
  const L = Math.hypot(x1 - x0, z1 - z0);
  if (L < 1e-3) return;
  flatQuad(B, x0, z0, x1, z1, (x1 - x0) / L, (z1 - z0) / L, wid / 2, y, col, ex, 'world');
}
function glyphFrame(x, z, tx, tz) {
  const rx = -tz, rz = tx;
  return (al, lat) => [x + tx * al + rx * lat, z + tz * al + rz * lat];
}
// MUTCD bicycle (bike-lane symbol with an arrow, or sharrow with two chevrons), elongated for drivers' view
function bikeGlyph(B, x, z, tx, tz, y, col, ex, laneSymbol) {
  const P = glyphFrame(x, z, tx, tz);
  const S = (a0, l0, a1, l1, w = 0.1) => { const p = P(a0, l0), q = P(a1, l1); stroke(B, p[0], p[1], q[0], q[1], w, y, col, ex); };
  for (const lc of [-0.55, 0.55]) { // wheels (ellipses)
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      S(Math.sin(a0) * 0.62, lc + Math.cos(a0) * 0.3, Math.sin(a1) * 0.62, lc + Math.cos(a1) * 0.3, 0.09);
    }
  }
  // frame + rider
  S(0, -0.55, 0, 0.02); S(0, 0.02, 0.85, -0.18); S(0, -0.55, 0.85, -0.18); S(0.85, -0.18, 0.95, 0.38); S(0.95, 0.38, 0, 0.55);
  S(0.85, -0.18, 1.7, -0.05, 0.14); S(1.7, -0.05, 1.05, 0.38, 0.12); S(1.95, -0.05, 1.95, 0.05, 0.3);
  if (laneSymbol) { // arrow ahead
    S(2.6, 0, 4.0, 0, 0.15);
    const a = P(4.7, 0), b = P(4.0, -0.35), c = P(4.0, 0.35);
    flatTri(B, a[0], a[1], b[0], b[1], c[0], c[1], y, col, ex);
  } else { // two chevrons
    for (const c0 of [2.7, 3.5]) { S(c0 - 0.5, -0.5, c0, 0, 0.16); S(c0, 0, c0 - 0.5, 0.5, 0.16); }
  }
  return true;
}
// lane-use arrow from an OSM turn:lanes entry ("left;through", "right", ...)
function turnArrow(B, x, z, tx, tz, spec, y, col, ex) {
  const parts = (spec || '').split(';').filter((s) => s && s !== 'none');
  if (!parts.length) return;
  const P = glyphFrame(x, z, tx, tz);
  const thr = parts.includes('through');
  const s0 = P(-3.6, 0), s1 = P(thr ? 0 : -0.9, 0);
  stroke(B, s0[0], s0[1], s1[0], s1[1], 0.16, y, col, ex);
  if (thr) { const a = P(1.6, 0), b = P(0, -0.42), c = P(0, 0.42); flatTri(B, a[0], a[1], b[0], b[1], c[0], c[1], y, col, ex); }
  for (const [name, sg] of [['left', -1], ['slight_left', -1], ['right', 1], ['slight_right', 1]]) {
    if (!parts.includes(name)) continue;
    const va = 0.6, vl = 0.8 * sg; // arm direction (al, lat), unit
    const st = [-1.4, 0], en = [st[0] + va * 0.9, st[1] + vl * 0.9], tip = [en[0] + va * 0.75, en[1] + vl * 0.75];
    const pa = P(st[0], st[1]), pb = P(en[0], en[1]);
    stroke(B, pa[0], pa[1], pb[0], pb[1], 0.16, y, col, ex);
    const pr = [-vl, va]; // perpendicular in (al, lat)
    const t = P(tip[0], tip[1]), b1 = P(en[0] + pr[0] * 0.38, en[1] + pr[1] * 0.38), b2 = P(en[0] - pr[0] * 0.38, en[1] - pr[1] * 0.38);
    flatTri(B, t[0], t[1], b1[0], b1[1], b2[0], b2[1], y, col, ex);
  }
}
// call fn(x, z, tx, tz) every `spacing` m (starting at `start`) along polyline p offset by s; dir -1 = travel against p
function glyphsAlong(p, M, s, dir, spacing, start, fn) {
  const o = offsetPoly(p, M, s);
  let acc = 0, next = start;
  for (let i = 0; i < o.length / 2 - 1; i++) {
    const ax = o[2 * i], az = o[2 * i + 1], bx = o[2 * i + 2], bz = o[2 * i + 3];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-3) continue;
    while (next <= acc + L) {
      const t = (next - acc) / L;
      if (next > 4) fn(ax + (bx - ax) * t, az + (bz - az) * t, ((bx - ax) / L) * dir, ((bz - az) / L) * dir);
      next += spacing;
    }
    acc += L;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Crosswalks. Every OSM footway=crossing way is intersected with the carriageways (and bike paths) it actually
// crosses; at each intersection the markings are laid out in that road's frame: kerb to kerb (|lateral| <= half
// width - gutter), along the crossing direction when it is skewed (12..50 deg) or square to the road otherwise,
// and every bar is clipped to the paved surface so nothing lands on a verge, kerb or sidewalk. Style from the OSM
// tags baked by tools/road_tags.mjs (cm: z continental | l lines | d ladder | n unmarked; cs: signalised -> stop
// bars on the approach lanes, 1.2 m back). Unmarked crossings get curb ramps only.
function buildCrosswalks(ctx, roads, vehSeg, junc, batches, detail, { WHITE, exL }) {
  const bikeSeg = new Grid(30);
  for (let id = 0; id < roads.length; id++) {
    const r = roads[id];
    if (r.t !== 'cycleway' || r.fw === 'crossing' || !r.p || r.p.length < 4) continue;
    const hw = Math.max(1.2, Math.min(r.w || 2, 8)) / 2, ns = r.p.length / 2 - 1;
    for (let i = 0; i < ns; i++) {
      const ax = r.p[2 * i], az = r.p[2 * i + 1], bx = r.p[2 * i + 2], bz = r.p[2 * i + 3];
      bikeSeg.addBox(Math.min(ax, bx) - hw, Math.min(az, bz) - hw, Math.max(ax, bx) + hw, Math.max(az, bz) + hw, { ax, az, bx, bz, hw, id, t: r.t, capA: i === 0, capB: i === ns - 1 });
    }
  }
  // inside a segment's ribbon (flat-capped at polyline ends, round at interior joints), inset by margin
  const inside = (s, x, z, margin) => {
    const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
    if (!l2) return false;
    const t = ((x - s.ax) * dx + (z - s.az) * dz) / l2;
    if ((t < 0 && s.capA) || (t > 1 && s.capB)) return false;
    const r = s.hw - margin;
    return r > 0 && segDist2(x, z, s.ax, s.az, s.bx, s.bz) < r * r;
  };
  const onCar = (x, z, m) => vehSeg.query(x, z, 1, (s) => s.t !== 'track' && inside(s, x, z, m));
  const onBike = (x, z, m) => bikeSeg.query(x, z, 1, (s) => inside(s, x, z, m));
  const segX = (ax, az, bx, bz, cx, cz, dx, dz) => {
    const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz;
    const den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
    return t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 ? [ax + rx * t, az + rz * t] : null;
  };
  // largest run of samples in [a0, a1] where ok(v) holds (prefers the run containing 0)
  const clip = (ok, a0, a1, step) => {
    const n = Math.max(1, Math.round((a1 - a0) / step));
    let best = null, cur = null;
    for (let i = 0; i <= n; i++) {
      const v = a0 + ((a1 - a0) * i) / n;
      const in_ = ok(v);
      if (in_) { if (!cur) cur = [v, v]; else cur[1] = v; }
      if ((!in_ || i === n) && cur) {
        const has0 = cur[0] <= 0 && cur[1] >= 0, bHas0 = best && best[0] <= 0 && best[1] >= 0;
        if (!best || (has0 && !bHas0) || (has0 === bHas0 && cur[1] - cur[0] > best[1] - best[0])) best = cur;
        cur = null;
      }
    }
    return best;
  };

  const zones = new Grid(24), ramps = new Grid(24);
  const list = [];
  const stats = { crossings: 0, painted: 0, unmarked: 0, noRoad: 0, bars: 0, stopBars: 0, dup: 0 };
  const DEG = Math.PI / 180;
  // two passes: the dry one finds marked crossings that OSM maps twice over the same carriageway
  // (e.g. a crossing way plus a sidewalk-link way a few metres apart) so only one gets painted
  const cands = [], drop = new Set();
  const jDist = (x, z) => { let d = 99; junc.query(x, z, 40, (j) => { d = Math.min(d, Math.hypot(j.x - x, j.z - z)); return false; }); return d; };
  for (const dry of [true, false]) {
  if (!dry) {
    cands.sort((a, b) => (b.sig - a.sig) || (a.jd - b.jd));
    const kept = [];
    for (const c of cands) {
      const clash = kept.some((o) => o.host === c.host && Math.abs(o.dx * c.dx + o.dz * c.dz) > 0.9
        && Math.abs((c.x - o.x) * o.dx + (c.z - o.z) * o.dz) < (o.W + c.W) / 2 + 1.2
        && Math.abs((c.x - o.x) * o.dz - (c.z - o.z) * o.dx) < 6);
      if (clash) drop.add(c.key); else kept.push(c);
    }
  }
  for (let ci = 0; ci < roads.length; ci++) {
    const r = roads[ci];
    if (r.fw !== 'crossing' || !r.p || r.p.length < 4) continue;
    if (!dry) stats.crossings++;
    const style = r.cm || 'z';
    const hits = [];
    const addHit = (x, z, s, kind, cx, cz) => {
      if (hits.some((h) => h.s.id === s.id && Math.hypot(h.x - x, h.z - z) < 3)) return;
      hits.push({ x, z, s, kind, cx, cz });
    };
    const n2 = r.p.length / 2;
    for (let i = 0; i < n2 - 1; i++) {
      const ax = r.p[2 * i], az = r.p[2 * i + 1], bx = r.p[2 * i + 2], bz = r.p[2 * i + 3];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 1e-3) continue;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, cx = (bx - ax) / L, cz = (bz - az) / L;
      const e0x = r.p[0], e0z = r.p[1], e1x = r.p[2 * n2 - 2], e1z = r.p[2 * n2 - 1];
      const test = (s, kind) => {
        const X = segX(ax, az, bx, bz, s.ax, s.az, s.bx, s.bz);
        if (!X) return;
        // a bike path merely touching the end of the crossing is where the walk joins it, not a crossing of it
        if (kind === 'bike' && Math.min(Math.hypot(X[0] - e0x, X[1] - e0z), Math.hypot(X[0] - e1x, X[1] - e1z)) < 1.5) return;
        addHit(X[0], X[1], s, kind, cx, cz);
      };
      vehSeg.query(mx, mz, L / 2 + 1, (s) => { if (s.t !== 'track') test(s, 'car'); });
      bikeSeg.query(mx, mz, L / 2 + 1, (s) => test(s, 'bike'));
    }
    if (!hits.length) {
      // crossing way stops short of the centreline: use the nearest carriageway under its midpoint
      const ax = r.p[0], az = r.p[1], bx = r.p[2 * n2 - 2], bz = r.p[2 * n2 - 1];
      const L = Math.hypot(bx - ax, bz - az) || 1;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      let best = null, bd = Infinity;
      vehSeg.query(mx, mz, 1, (s) => {
        if (s.t === 'track' || !inside(s, mx, mz, 0)) return;
        const d2 = segDist2(mx, mz, s.ax, s.az, s.bx, s.bz);
        if (d2 < bd) { bd = d2; best = s; }
      });
      if (best) {
        const s = best, dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
        const t = ((mx - s.ax) * dx + (mz - s.az) * dz) / l2;
        addHit(s.ax + dx * t, s.az + dz * t, s, 'car', (bx - ax) / L, (bz - az) / L);
      }
    }
    if (!hits.length) { if (!dry) stats.noRoad++; continue; }
    for (const hit of hits) {
      const s = hit.s, car = hit.kind === 'car';
      const host = roads[s.id];
      let dx = s.bx - s.ax, dz = s.bz - s.az;
      const sl = Math.hypot(dx, dz) || 1; dx /= sl; dz /= sl;
      const nx = dz, nz = -dx; // left of the host polyline
      let wx = hit.cx, wz = hit.cz;
      let cn = wx * nx + wz * nz;
      if (cn < 0) { wx = -wx; wz = -wz; cn = -cn; }
      const ang = Math.acos(Math.min(1, cn));
      if (ang < 12 * DEG || ang > 50 * DEG) { wx = nx; wz = nz; cn = 1; } // square to the road
      const k = (wx * dx + wz * dz) / cn; // along-road shift per metre across (skew)
      const Qx = hit.x, Qz = hit.z, hw = s.hw;
      const at = (u, yy) => [Qx + dx * (u + k * yy) + nx * yy, Qz + dz * (u + k * yy) + nz * yy];
      const ok = car ? (q) => onCar(q[0], q[1], 0.12) : (q) => onBike(q[0], q[1], 0.05);
      const sig = !!r.cs;
      const W = car ? (sig ? 3.6 : 3.0) : 2.6;
      const hwS = hw - (car ? 0.3 : 0.12);
      const py = car ? layerY(16.5) : layerY(12.6), ex = exL(car ? 16.5 : 12.6);
      const kerbedHost = car && KERBED.has(host.t);
      const kerbPts = [at(0, hw + 0.15), at(0, -(hw + 0.15))];
      const key = ci + ':' + s.id;
      if (dry) { if (car && style !== 'n' && hwS >= 0.8) cands.push({ key, x: Qx, z: Qz, dx, dz, W, sig: +sig, host: host.n || s.id, jd: jDist(Qx, Qz) }); continue; }
      if (drop.has(key)) { stats.dup++; continue; }
      if (kerbedHost) {
        const half = style === 'n' ? 1.3 : W / 2 + 0.4;
        for (const K of kerbPts) ramps.addBox(K[0] - 4, K[1] - 4, K[0] + 4, K[1] + 4, { x: K[0], z: K[1], dx, dz, half });
      }
      if (style === 'n' || hwS < 0.8) { stats.unmarked++; list.push({ x: Qx, z: Qz, wx, wz, dx, dz, hw, W, style: 'n', sig, kerbs: kerbPts, host: s.id, way: ci }); continue; }
      const B = batches.get('paint', Qx, Qz);
      const quad = (u0, u1, y0, y1) => flatQuad4(B, [at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1)], py, WHITE, ex);
      let uMin = -W / 2 - 0.4, uMax = W / 2 + 0.4;
      if (style === 'z' || style === 'd') {
        // continental bars parallel to traffic: 0.6 m bars, 0.6 m gaps, centred on the road
        const nb = Math.floor((2 * hwS + 0.6) / 1.2);
        const span = nb * 1.2 - 0.6;
        for (let b = 0; b < nb; b++) {
          const yc = -span / 2 + 0.3 + b * 1.2;
          const run = clip((u) => ok(at(u, yc - 0.3)) && ok(at(u, yc + 0.3)), -W / 2, W / 2, 0.1);
          if (!run || run[1] - run[0] < 0.6) continue;
          quad(run[0], run[1], yc - 0.3, yc + 0.3);
          stats.bars++;
        }
      }
      if (style === 'l' || style === 'd') {
        // two transverse lines (0.3 m) at the crosswalk edges, kerb to kerb
        for (const uc of [-W / 2 + 0.15, W / 2 - 0.15]) {
          const run = clip((yy) => ok(at(uc - 0.15, yy)) && ok(at(uc + 0.15, yy)), -hwS, hwS, 0.1);
          if (run && run[1] - run[0] > 0.6) quad(uc - 0.15, uc + 0.15, run[0], run[1]);
        }
      }
      // stop bars on the approach lanes of signalised crossings (none inside the junction box)
      if (sig && car && detail !== 'low' && (KERBED.has(host.t) || host.t === 'service')) {
        const Lh = laneLayout(host, hw * 2);
        let sideJ = 0, bestJ = 32;
        junc.query(Qx, Qz, 32, (j) => {
          const px = j.x - Qx, pz = j.z - Qz;
          const along = px * dx + pz * dz, lat = px * nx + pz * nz;
          if (Math.abs(lat) < hw + 4 && Math.abs(along) > 1.5 && Math.abs(along) < bestJ) { bestJ = Math.abs(along); sideJ = Math.sign(along); }
        });
        let sides;
        if (Lh.ow) sides = sideJ === -1 ? [] : [-1];
        else sides = sideJ ? [-sideJ] : [1, -1];
        for (const sd of sides) {
          // traffic on side sd drives toward -sd (along the polyline when -sd > 0): its lanes are right of travel
          const fwd = -sd > 0;
          const y0 = Lh.ow ? -hwS : fwd ? -hwS : Lh.sC + 0.15;
          const y1 = Lh.ow ? hwS : fwd ? Lh.sC - 0.15 : hwS;
          if (y1 - y0 < 1.5) continue;
          const uc = sd * (W / 2 + 1.2 + 0.25);
          const run = clip((yy) => ok(at(uc - 0.25, yy)) && ok(at(uc + 0.25, yy)), y0, y1, 0.1);
          if (!run || run[1] - run[0] < 1.2) continue;
          quad(uc - 0.25, uc + 0.25, run[0], run[1]);
          stats.stopBars++;
          if (sd > 0) uMax = Math.max(uMax, uc + 0.6); else uMin = Math.min(uMin, uc - 0.6);
        }
      }
      stats.painted++;
      const R = Math.max(-uMin, uMax) + hw * (1 + Math.abs(k)) + 1;
      const zn = { x: Qx, z: Qz, dx, dz, nx, nz, k, uMin, uMax, hw, R };
      zones.addBox(Qx - R, Qz - R, Qx + R, Qz + R, zn);
      list.push({ x: Qx, z: Qz, wx, wz, dx, dz, hw, W, style, sig, kerbs: car ? kerbPts : null, host: s.id, way: ci });
    }
  }
  }
  const inZone = (x, z) => zones.query(x, z, 0, (zn) => {
    const px = x - zn.x, pz = z - zn.z;
    const yy = px * zn.nx + pz * zn.nz;
    if (Math.abs(yy) > zn.hw + 0.6) return false;
    const u = px * zn.dx + pz * zn.dz - zn.k * yy;
    return u >= zn.uMin && u <= zn.uMax;
  });
  const zoneNear = (x, z, R) => zones.query(x, z, R, (zn) => Math.hypot(x - zn.x, z - zn.z) < zn.R + R);
  const nearRamp = (x, z, R) => ramps.query(x, z, R, (rp) => {
    const px = x - rp.x, pz = z - rp.z;
    return Math.abs(px * rp.dx + pz * rp.dz) <= rp.half + R && Math.abs(px * rp.dz - pz * rp.dx) <= 0.6 + R;
  });
  // shared with other modules (tactile pads at the kerb ramps, pedestrians waiting at the kerb, ...)
  let root = ctx; // buildRoads gets a progress-wrapping child of ctx; publish on the real one
  while (root && !Object.prototype.hasOwnProperty.call(root, 'data')) root = Object.getPrototypeOf(root);
  (root || ctx).crosswalks = list;
  if (typeof console !== 'undefined') console.info(`[roads] crosswalks: ${JSON.stringify(stats)}`);
  return { inZone, zoneNear, nearRamp, list, stats };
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
    const ns = r.p.length / 2 - 1;
    for (let i = 0; i < ns; i++) {
      const ax = r.p[2 * i], az = r.p[2 * i + 1], bx = r.p[2 * i + 2], bz = r.p[2 * i + 3];
      vehSeg.addBox(Math.min(ax, bx) - hw, Math.min(az, bz) - hw, Math.max(ax, bx) + hw, Math.max(az, bz) + hw, { ax, az, bx, bz, hw, id, t: r.t, ow: !!r.ow, capA: i === 0, capB: i === ns - 1 });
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

  // ---- crosswalks: painted only on the carriageway, kerb to kerb across the road the OSM crossing way crosses
  const crossing = buildCrosswalks(ctx, roads, vehSeg, junc, batches, detail, { WHITE, exL });
  const inZone = crossing.inZone, nearRamp = crossing.nearRamp, zoneNear = crossing.zoneNear;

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

      // markings (lane layout from OSM lanes / lanes:forward / turn:lanes / cycleway / parking when tagged)
      const PB = batches.get('paint', cx, cz);
      const py = y + 0.012;
      const M = mitres(p);
      const L = laneLayout(r, w);
      const big = L.big;
      const nearZ = (x, z, R) => zoneNear(x, z, R);
      const paintOK = (x, z) => !(nearJ(x, z) || onOther(x, z, ri, 0.2) || inZone(x, z));
      const mk = (poly, lw, col2, on, off) => pieces(poly, on, off, (ax, az, bx, bz, dx, dz) => {
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        const Lp = Math.hypot(bx - ax, bz - az);
        if (nearJ(mx, mz) || onOther(mx, mz, ri, 0.2) || onOther(ax, az, ri, 0.2) || onOther(bx, bz, ri, 0.2)) return;
        if (!nearZ(mx, mz, Lp / 2 + 2)) { flatQuad(PB, ax, az, bx, bz, dx, dz, lw / 2, py, col2, exL(16), 'world'); return; }
        // a crosswalk / stop bar is close: paint in 0.5 m slices and stop the line at the zone
        const ns = Math.max(1, Math.ceil(Lp / 0.5));
        for (let k = 0; k < ns; k++) {
          const x0 = ax + (bx - ax) * k / ns, z0 = az + (bz - az) * k / ns, x1 = ax + (bx - ax) * (k + 1) / ns, z1 = az + (bz - az) * (k + 1) / ns;
          if (inZone(x0, z0) || inZone(x1, z1)) continue;
          flatQuad(PB, x0, z0, x1, z1, dx, dz, lw / 2, py, col2, exL(16), 'world');
        }
      });
      const kerbed = KERBED.has(r.t);
      const tagged = kerbed && r.ln >= 2; // the mapper counted lanes: the street is striped
      if (!L.ow && (big || tagged)) {
        // double yellow centre line (US: two-way, no passing in town)
        mk(offsetPoly(p, M, L.sC + 0.13), 0.11, YELLOW, 2, 0);
        mk(offsetPoly(p, M, L.sC - 0.13), 0.11, YELLOW, 2, 0);
      } else if (!L.ow && (r.t === 'tertiary' || r.t === 'unclassified') && w >= 7) {
        mk(offsetPoly(p, M, L.sC), 0.11, YELLOW, 3, 6);
      }
      if (big || tagged || (L.ow && L.ln >= 2)) {
        // dashed white lane lines between lanes running the same way
        for (let k = 1; k < L.lf; k++) mk(offsetPoly(p, M, L.sC - k * L.lw), 0.11, WHITE, 3, 9);
        for (let k = 1; k < L.lb; k++) mk(offsetPoly(p, M, L.sC + k * L.lw), 0.11, WHITE, 3, 9);
      }
      if (big && w >= 9 && !L.bL && !L.bR && !L.pL && !L.pR) {
        mk(offsetPoly(p, M, w / 2 - 0.35), 0.12, WHITE, 2, 0);
        mk(offsetPoly(p, M, -(w / 2 - 0.35)), 0.12, WHITE, 2, 0);
      }
      // bike lanes: solid white line between the bike lane and traffic, bike symbol + arrow every ~45 m
      for (const [side, bw] of [[1, L.bL], [-1, L.bR]]) {
        if (!bw) continue;
        const sLine = side > 0 ? L.sL : L.sR;
        mk(offsetPoly(p, M, sLine + side * 0.1), 0.15, WHITE, 2, 0);
        glyphsAlong(p, M, sLine + side * bw / 2, L.ow || side < 0 ? 1 : -1, 45, 14, (x, z, tx, tz) => paintOK(x, z) && paintOK(x + tx * 2.5, z + tz * 2.5) && paintOK(x - tx * 2.5, z - tz * 2.5) && bikeGlyph(PB, x, z, tx, tz, py, WHITE, exL(16), true));
      }
      // sharrows (shared lane markings) in the outermost lane of each direction
      for (const [side, on] of [[1, L.sharL], [-1, L.sharR]]) {
        if (!on || (L.ow ? L.ln : side > 0 ? L.lb : L.lf) < 1) continue;
        const sLane = side > 0 ? L.sL - L.lw * 0.55 : L.sR + L.lw * 0.55;
        glyphsAlong(p, M, sLane, L.ow || side < 0 ? 1 : -1, 40, 9, (x, z, tx, tz) => paintOK(x, z) && paintOK(x + tx * 2.5, z + tz * 2.5) && paintOK(x - tx * 2.5, z - tz * 2.5) && bikeGlyph(PB, x, z, tx, tz, py, WHITE, exL(16), false));
      }
      // turn-lane arrows before the junction at the end the lanes face
      for (const [tl, fwd, nLanes] of [[r.tf, 1, L.lf], [r.tb, -1, L.lb]]) {
        if (!tl || nLanes < 1) continue;
        const lanes = tl.split('|');
        if (lanes.length !== Math.round(nLanes)) continue;
        const n2 = p.length / 2;
        // travel direction at the end the lanes approach
        const iE = fwd > 0 ? n2 - 1 : 0, iP = fwd > 0 ? n2 - 2 : 1;
        const ex = p[2 * iE], ez = p[2 * iE + 1];
        let tx = ex - p[2 * iP], tz = ez - p[2 * iP + 1];
        const segL = Math.hypot(tx, tz); if (segL < 12) continue;
        tx /= segL; tz /= segL;
        const e = nodes.get(key(ex, ez));
        if (!e || e.deg < 3) continue;
        const rx = -tz, rz = tx; // driver's right
        for (const back of [e.w * 0.5 + 9, e.w * 0.5 + 9 + 22]) {
          if (back > segL - 3) break;
          for (let li = 0; li < lanes.length; li++) {
            // OSM turn:lanes run from the driver's left; lanes start at the direction divider sC
            const sOff = fwd > 0 ? L.sC - (li + 0.5) * L.lw : L.sC + (li + 0.5) * L.lw; // left-positive (polyline frame)
            const lat = fwd > 0 ? -sOff : sOff; // positive = driver's right
            const ax0 = ex - tx * back + rx * lat, az0 = ez - tz * back + rz * lat;
            if (!paintOK(ax0, az0)) continue;
            turnArrow(PB, ax0, az0, tx, tz, lanes[li], py, WHITE, exL(16));
          }
        }
      }

      // kerbs (lowered to a flush curb ramp where a crossing meets them)
      if (kerbed && detail !== 'low') {
        const KB = batches.get('path', cx, cz);
        const kh = 0.15, kw = 0.3;
        const kerbPiece = (ax, az, bx, bz, dx, dz, side, u, low) => {
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          const ytop = y + (low ? 0.012 : kh);
          // yellow no-parking kerb paint near signalised/major junctions
          const kc = low ? linHex('#ffffff', 0.9) : nearJ(mx, mz, 16) ? KERB_YELLOW : KERB_WHITE;
          flatQuad(KB, ax, az, bx, bz, dx, dz, kw / 2, ytop, kc, exL(layer), 'ribbon', u);
          if (low) return;
          // faces: toward road (inner) and away (outer)
          const nx = dz * side, nz = -dx * side; // points away from road centre
          const ix0 = ax - nx * kw / 2, iz0 = az - nz * kw / 2, ix1 = bx - nx * kw / 2, iz1 = bz - nz * kw / 2;
          const ox0 = ax + nx * kw / 2, oz0 = az + nz * kw / 2, ox1 = bx + nx * kw / 2, oz1 = bz + nz * kw / 2;
          vQuad(KB, ix0, iz0, ix1, iz1, y - 0.02, ytop, -nx, -nz, kc === KERB_YELLOW ? KERB_YELLOW : KERB_FACE, exL(layer), u);
          vQuad(KB, ox0, oz0, ox1, oz1, 0, ytop, nx, nz, linHex('#ffffff', 0.95), exL(layer), u);
        };
        for (const side of [1, -1]) {
          const kp = offsetPoly(p, M, side * (w / 2 + kw / 2));
          let u = 0;
          pieces(kp, 6, 0, (ax, az, bx, bz, dx, dz) => {
            const Lk = Math.hypot(bx - ax, bz - az);
            const mx = (ax + bx) / 2, mz = (az + bz) / 2;
            if (nearJ(mx, mz, 2.5) || onOther(mx, mz, ri, -0.4)) { u += Lk; return; }
            if (!nearRamp(mx, mz, Lk / 2 + 3)) { kerbPiece(ax, az, bx, bz, dx, dz, side, u, false); u += Lk; return; }
            // split around curb ramps: lowered over the ramp, full height elsewhere (merged runs)
            const ns = Math.max(1, Math.ceil(Lk / 0.4));
            const low = [];
            for (let k = 0; k < ns; k++) { const t = (k + 0.5) / ns; low.push(nearRamp(ax + (bx - ax) * t, az + (bz - az) * t, 0)); }
            let k0 = 0;
            for (let k = 1; k <= ns; k++) {
              if (k < ns && low[k] === low[k0]) continue;
              const t0 = k0 / ns, t1 = k / ns;
              kerbPiece(ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1, dx, dz, side, u + Lk * t0, low[k0]);
              k0 = k;
            }
            u += Lk;
          });
        }
      }
      continue;
    }

    if (!FOOT.has(r.t)) continue;
    if (r.fw === 'crossing') {
      // the walk itself (kerb ramp / verge apron, concrete). It runs under the asphalt; the paint is drawn by
      // buildCrosswalks() on the carriageway only.
      const PB = batches.get('path', cx, cz);
      ribbon(PB, p, Math.max(1.5, Math.min(r.w || 2.6, 3)), layerY(12), linHex('#ffffff', 0.97 + h * 0.06), exL(12), 'ribbon', 1);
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

  const meshes = batches.build(parent, { road: mats.road, path: mats.path, paint: mats.paint, steel: mats.steel, water: groundMats.water }, { cast: (m) => m === 'steel', receive: true, flat: (m) => ({ paint: 420, path: 480, road: 650 })[m] }, lod);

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
    cullStatic(im, 420, parent);
  }
  return { meshes, materials: mats };
}
