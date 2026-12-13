// Ground-level campus detail: one decal mesh (mulch rings & beds, seasonal flower beds, tree grates, tactile pads,
// drain grates) + distance-culled instanced street furniture (blue-light phones, wayfinding, bollards, hydrants,
// utility boxes, trash/recycling pairs, news boxes, scooters, AC condensers, big bike racks, monument signs).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, hash1, hash2, Grid, Batch, segDist2, pointInPoly, ccw, cleanRing, bbox, cleanName } from './util.js';
import { patch, weatherGLSL, WU } from './shaders.js';
import { photoArrayUniforms, photoArrayPars } from './photo.js';
import { InstanceSet } from './vegetation.js';
import { layerY } from './ground.js';

const tmpC = new THREE.Color();
const lin = (h, k = 1) => { tmpC.set(h); return [tmpC.r * k, tmpC.g * k, tmpC.b * k]; };

// ---------------------------------------------------------------- kit geometry helpers
function part(g, col, em = 0, body = 0) {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[3 * i] = col[0]; c[3 * i + 1] = col[1]; c[3 * i + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aEm', new THREE.BufferAttribute(new Float32Array(n).fill(em), 1));
  g.setAttribute('aBody', new THREE.BufferAttribute(new Float32Array(n).fill(body), 1));
  return g;
}
const B3 = (w, h, d, x, y, z, c, em = 0, body = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return part(g, c, em, body); };
const CY = (r0, r1, h, s, x, y, z, c, em = 0, body = 0) => { const g = new THREE.CylinderGeometry(r1, r0, h, s); g.translate(x, y + h / 2, z); return part(g, c, em, body); };
const done = (parts) => { const g = mergeGeometries(parts); g.computeBoundingSphere(); return g; };

const K = lin('#18191a'), GOLD = lin('#cfb991'), STEEL = lin('#8d9196');
function phoneGeo() {
  const s = new THREE.SphereGeometry(0.15, 10, 6); s.translate(0, 3.35, 0);
  return done([CY(0.13, 0.11, 3.2, 8, 0, 0, 0, K), B3(0.34, 0.6, 0.22, 0, 1.35, 0.12, lin('#d8b425')), B3(0.2, 0.12, 0.05, 0, 1.5, 0.245, lin('#202020')),
    part(s, [0.25, 0.5, 1.0], 1), CY(0.17, 0.17, 0.06, 10, 0, 3.15, 0, K), CY(0.05, 0.02, 0.18, 6, 0, 3.5, 0, K)]);
}
function wayGeo() {
  return done([B3(0.09, 2.5, 0.09, -0.42, 1.25, 0, K), B3(0.09, 2.5, 0.09, 0.42, 1.25, 0, K), B3(0.9, 1.1, 0.06, 0, 1.75, 0, lin('#232425')),
    B3(0.9, 0.14, 0.07, 0, 2.37, 0, GOLD), B3(0.7, 0.04, 0.07, 0, 1.95, 0, GOLD), B3(0.7, 0.04, 0.07, 0, 1.75, 0, lin('#9a9a95')), B3(0.7, 0.04, 0.07, 0, 1.55, 0, lin('#9a9a95'))]);
}
function bollardGeo() { const s = new THREE.SphereGeometry(0.11, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2); s.translate(0, 0.9, 0); return done([CY(0.12, 0.11, 0.9, 8, 0, 0, 0, K), part(s, K), CY(0.115, 0.115, 0.05, 8, 0, 0.7, 0, GOLD)]); }
function hydrantGeo() {
  const R = lin('#b3261e'), cap = new THREE.SphereGeometry(0.13, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2); cap.translate(0, 0.62, 0);
  return done([CY(0.17, 0.17, 0.08, 8, 0, 0, 0, R), CY(0.13, 0.12, 0.55, 8, 0, 0.07, 0, R), part(cap, STEEL), B3(0.34, 0.09, 0.09, 0, 0.42, 0, STEEL), B3(0.09, 0.11, 0.18, 0, 0.36, 0.1, STEEL)]);
}
function utilGeo() { return done([B3(0.95, 1.35, 0.55, 0, 0.675, 0, lin('#7e8a7c')), B3(1.0, 0.06, 0.6, 0, 1.38, 0, lin('#6d786b')), B3(0.02, 1.1, 0.4, 0.48, 0.65, 0, lin('#5f695d'))]); }
function binPairGeo() {
  return done([CY(0.3, 0.3, 0.92, 12, -0.38, 0, 0, lin('#1d2120')), CY(0.32, 0.29, 0.1, 12, -0.38, 0.92, 0, lin('#292e2c')),
    B3(0.56, 0.94, 0.56, 0.38, 0.47, 0, lin('#1f4e8c')), B3(0.6, 0.08, 0.6, 0.38, 0.98, 0, lin('#183f72')), B3(0.3, 0.05, 0.02, 0.38, 0.82, 0.29, [0.9, 0.9, 0.9])]);
}
function newsGeo() { return done([B3(0.5, 0.75, 0.42, 0, 0.62, 0, [1, 1, 1], 0, 1), B3(0.06, 0.25, 0.06, -0.2, 0.12, -0.15, K), B3(0.06, 0.25, 0.06, 0.2, 0.12, 0.15, K), B3(0.06, 0.25, 0.06, -0.2, 0.12, 0.15, K), B3(0.06, 0.25, 0.06, 0.2, 0.12, -0.15, K), B3(0.4, 0.3, 0.02, 0, 0.75, 0.215, lin('#2a3036'))]); }
function scooterGeo() {
  const w1 = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 10); w1.rotateX(Math.PI / 2); w1.translate(0.42, 0.1, 0);
  const w2 = w1.clone(); w2.translate(-0.84, 0, 0);
  const stem = new THREE.BoxGeometry(0.04, 1.0, 0.04); stem.rotateZ(-0.18); stem.translate(0.5, 0.6, 0);
  return done([B3(0.9, 0.06, 0.16, 0, 0.14, 0, [1, 1, 1], 0, 1), part(w1, K), part(w2, K), part(stem, [1, 1, 1], 0, 1), B3(0.04, 0.04, 0.48, 0.59, 1.08, 0, K)]);
}
function acGeo() { const fan = new THREE.CylinderGeometry(0.32, 0.32, 0.02, 12); fan.translate(0, 0.86, 0); return done([B3(0.9, 0.85, 0.9, 0, 0.425, 0, lin('#b9bbb8')), part(fan, lin('#2c2e30')), B3(0.92, 0.06, 0.92, 0, 0.03, 0, lin('#77786f'))]); }
function rackSlotGeo() {
  // hoop + parked bike (frame takes instance colour). local +x = bike forward (away from wall)
  const P = [B3(0.05, 0.8, 0.05, -0.32, 0.4, 0.28, STEEL), B3(0.05, 0.8, 0.05, 0.32, 0.4, 0.28, STEEL), B3(0.69, 0.05, 0.05, 0, 0.8, 0.28, STEEL)];
  for (const x of [-0.52, 0.52]) { const t = new THREE.TorusGeometry(0.33, 0.028, 4, 10); t.translate(x, 0.34, 0); P.push(part(t, lin('#141414'))); }
  const rod = (ax, ay, bx, by, r) => { const L = Math.hypot(bx - ax, by - ay), g = new THREE.BoxGeometry(L, r, r); g.rotateZ(Math.atan2(by - ay, bx - ax)); g.translate((ax + bx) / 2, (ay + by) / 2, 0); return part(g, [1, 1, 1], 0, 1); };
  P.push(rod(-0.25, 0.78, 0.36, 0.8, 0.035), rod(-0.05, 0.36, 0.38, 0.78, 0.035), rod(-0.05, 0.36, -0.26, 0.82, 0.035), rod(-0.52, 0.34, -0.05, 0.36, 0.025), rod(-0.52, 0.34, -0.25, 0.78, 0.025), rod(0.52, 0.34, 0.38, 0.84, 0.03));
  P.push(B3(0.05, 0.05, 0.5, 0.37, 0.96, 0, K), B3(0.24, 0.05, 0.1, -0.28, 0.86, 0, K));
  // rotate so the bike runs along local z (perpendicular to the rack row along x)
  const g = done(P); g.rotateY(-Math.PI / 2); g.computeBoundingSphere();
  return g;
}

function kitMaterial(ctx) {
  const uKitI = { value: 0.5 };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 });
  patch(m, {
    key: 'world-kit-v1', world: true, clouds: true,
    uniforms: { uKitI, uSnow: ctx.uniforms.uSnow, uWet: ctx.uniforms.uWet },
    vertexPars: 'attribute float aEm; attribute float aBody; varying float vEm;',
    vBegin: 'vEm = aEm;',
    vert: {
      color_vertex: {
        replace: `
          vColor = vec3(1.0);
          #ifdef USE_COLOR
            vColor *= color;
          #endif
          #ifdef USE_INSTANCING_COLOR
            vColor *= mix(vec3(1.0), instanceColor, step(0.5, aBody));
          #endif
        `,
      },
    },
    fragmentPars: 'uniform float uKitI; uniform float uSnow; uniform float uWet; varying float vEm;',
    frag: {
      emissivemap_fragment: { after: 'totalEmissiveRadiance += vColor * vEm * uKitI;' },
      lights_physical_fragment: { before: weatherGLSL(0.8, 0.15, 0.4) },
    },
  });
  return { m, uKitI };
}

// ---------------------------------------------------------------- decals
const DECAL_GLSL = /* glsl */`
  vec2 du = vDUv; float k = vK;
  vec3 mul = texture2D(tDirt, vWPos.xz * 0.7).rgb * vec3(0.4, 0.23, 0.14);
  if (uMulchOn > 0.5) mul = phTC(PH_MULCH, vWPos.xz / 1.5).rgb * vec3(0.5, 0.36, 0.33);
  vec3 c = mul; float dRough = 0.95; float dB = 0.0;
  float edge = smoothstep(0.88, 0.95, du.x);
  float fwg = fwidth(vWPos.x);
  if (k < 1.5) {
    c = mix(mul, vec3(0.07, 0.05, 0.04), edge * 0.75); // spade-cut border
    if (k > 0.5) {
      vec2 g = vWPos.xz * 7.0; vec2 id = floor(g); float h = wHash12(id);
      float bedH = wHash12(floor(vWPos.xz / 5.0) + 0.5);
      float sel = fract(bedH + (h - 0.5) * 0.3);
      float dotm = (1.0 - smoothstep(0.2, 0.38, length(fract(g) - 0.5 + (vec2(wHash12(id + 1.3), wHash12(id + 2.7)) - 0.5) * 0.3)));
      float alive = 1.0 - uSeasonV.w;
      vec3 leaf = vec3(0.1, 0.2, 0.07) * (0.7 + 0.5 * h);
      vec3 bl;
      if (uSeasonV.y > 0.5) bl = sel < 0.35 ? vec3(0.85, 0.42, 0.06) : (sel < 0.7 ? vec3(0.88, 0.68, 0.08) : vec3(0.45, 0.07, 0.12));
      else if (uSeasonV.z > 0.5) bl = sel < 0.5 ? vec3(0.82, 0.08, 0.08) : vec3(0.92, 0.82, 0.18);
      else bl = sel < 0.45 ? vec3(0.92, 0.36, 0.56) : (sel < 0.75 ? vec3(0.78, 0.07, 0.12) : vec3(0.93, 0.91, 0.88));
      float far = smoothstep(0.08, 0.3, fwg * 7.0);
      float inside = 1.0 - edge;
      c = mix(c, leaf, 0.85 * alive * inside);
      c = mix(c, mix(bl, mix(leaf, bl, 0.45), far), mix(dotm * step(h, 0.85), 1.0, far) * alive * inside * mix(1.0, 0.6, far));
      dB = dotm * alive * 0.02;
    }
  } else if (k < 2.5) { // tree grate
    vec2 q = (du - 0.5) * 2.0; float r = length(q);
    float slot = step(0.5, fract(atan(q.y, q.x) * 3.8197)) * step(0.32, r) * (1.0 - step(0.88, max(abs(q.x), abs(q.y))));
    c = mix(vec3(0.12, 0.115, 0.11), vec3(0.03, 0.025, 0.02), slot);
    c = mix(c, mul * 0.8, 1.0 - step(0.28, r));
    dRough = 0.6; dB = -slot * 0.01;
  } else if (k < 3.5) { // tactile warning pad (truncated domes)
    vec2 tg = vWPos.xz / 0.06;
    float dome = (1.0 - smoothstep(0.22, 0.36, length(fract(tg) - 0.5))) * (1.0 - smoothstep(0.02, 0.06, fwg));
    c = vec3(0.8, 0.6, 0.1) * (1.0 - 0.18 * dome);
    dRough = 0.7; dB = dome * 0.004;
  } else { // drain grate
    float sl = step(0.5, fract(du.x * 9.0)) * step(0.1, du.y) * step(du.y, 0.9);
    c = mix(vec3(0.13, 0.12, 0.11), vec3(0.02), sl);
    dRough = 0.6; dB = -sl * 0.008;
  }
  diffuseColor.rgb = c;
`;

function decalMaterial(ctx, tex) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  patch(m, {
    key: 'world-decal-v3', world: true, layerBias: true, clouds: true, season: true,
    uniforms: { tDirt: { value: tex.dirt }, uSnow: ctx.uniforms.uSnow, uWet: ctx.uniforms.uWet, ...photoArrayUniforms(['mulch'], 'C') },
    vertexPars: 'attribute float aK; varying float vK; varying vec2 vDUv;',
    vBegin: 'vK = aK; vDUv = uv;',
    fragmentPars: 'uniform sampler2D tDirt; uniform float uSnow; uniform float uWet; varying float vK; varying vec2 vDUv;' + photoArrayPars(['mulch'], 'C'),
    frag: {
      color_fragment: { after: DECAL_GLSL },
      roughnessmap_fragment: { after: 'roughnessFactor = dRough;' },
      normal_fragment_maps: { after: 'normal = wBump(normal, dB, -vViewPosition);' },
      lights_physical_fragment: { before: weatherGLSL(1.0, 0.3, 0.5) },
    },
  });
  return m;
}

// ---------------------------------------------------------------- main
export function buildDetail(ctx, parent, helpers) {
  const { data, quality } = ctx;
  const detail = quality.detail || 'high';
  if (detail === 'low') return { stats: {}, update() {} };
  const hi = detail === 'high';
  const { inBuilding, onAnyWay, nearestSeg, segGrid, footprints, textures } = helpers;
  const r = rng(0.8181);

  // ---- decal batch
  const D = new Batch({ aLayer: 1, aK: 1 });
  const winding = (o, P) => {
    const cy = (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]) - (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]);
    return cy > 0;
  };
  // strip/bed: centre row uv.x = 0, edges 1
  const strip = (cx, cz, dx, dz, len, wid, kind, layer) => {
    const nx = dz, nz = -dx, y = layerY(layer), hl = len / 2, hw = wid / 2;
    const rows = [[-1, 1], [0, 0], [1, 1]];
    const o = D.n;
    for (const [s, u] of rows) for (const t of [-1, 1]) {
      D.vert(cx + dx * hl * t + nx * hw * s, y, cz + dz * hl * t + nz * hw * s, 0, 1, 0, u, (t + 1) * hl, null, { aLayer: [layer], aK: [kind] });
    }
    // vertices: row r, t: index o + r*2 + (t>0)
    for (let rr = 0; rr < 2; rr++) {
      const a = o + rr * 2, b = a + 1, c = a + 3, d = a + 2;
      const P = [[D.pos[a * 3], D.pos[a * 3 + 2]], [D.pos[b * 3], D.pos[b * 3 + 2]], [D.pos[c * 3], D.pos[c * 3 + 2]]];
      if (winding(o, P)) { D.tri(a, b, c); D.tri(a, c, d); } else { D.tri(a, c, b); D.tri(a, d, c); }
    }
  };
  const ring = (cx, cz, rad, kind, layer, segs = 12, inner = 0) => {
    const y = layerY(layer), o = D.n;
    D.vert(cx, y, cz, 0, 1, 0, 0, 0, null, { aLayer: [layer], aK: [kind] });
    for (let i = 0; i < segs; i++) { const a = (i / segs) * Math.PI * 2; D.vert(cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad, 0, 1, 0, 1, i, null, { aLayer: [layer], aK: [kind] }); }
    for (let i = 0; i < segs; i++) {
      const a = o + 1 + i, b = o + 1 + ((i + 1) % segs);
      const P = [[cx, cz], [D.pos[a * 3], D.pos[a * 3 + 2]], [D.pos[b * 3], D.pos[b * 3 + 2]]];
      if (winding(o, P)) D.tri(o, a, b); else D.tri(o, b, a);
    }
    void inner;
  };
  const square = (cx, cz, dx, dz, len, wid, kind, layer) => {
    const nx = dz, nz = -dx, y = layerY(layer), o = D.n;
    const P = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].map(([s, t, u, v]) => {
      const x = cx + dx * len / 2 * s + nx * wid / 2 * t, z = cz + dz * len / 2 * s + nz * wid / 2 * t;
      D.vert(x, y, z, 0, 1, 0, u, v, null, { aLayer: [layer], aK: [kind] });
      return [x, z];
    });
    if (winding(o, P)) { D.tri(o, o + 1, o + 2); D.tri(o, o + 2, o + 3); } else { D.tri(o, o + 2, o + 1); D.tri(o, o + 3, o + 2); }
  };

  // area lookups (plazas -> tree grates; lawn areas)
  const plazaGrid = new Grid(60), lawnGrid = new Grid(60);
  for (const a of data.areas) {
    if (a.t === 'plaza' || a.t === 'grass' || a.t === 'park') {
      const rg = cleanRing(a.p);
      if (rg.length < 6) continue;
      const bb = bbox(rg);
      (a.t === 'plaza' ? plazaGrid : lawnGrid).addBox(bb[0], bb[1], bb[2], bb[3], { p: rg, holes: a.holes, bb });
    }
  }
  const inGrid = (G, x, z) => G.query(x, z, 0, (f) => x >= f.bb[0] && x <= f.bb[2] && z >= f.bb[1] && z <= f.bb[3] && pointInPoly(x, z, f.p, f.holes));

  const lmPl = [['engineeringFountain', 15.6], ['loebFountain', 15]].map(([k, R]) => data.landmarks?.[k] && [data.landmarks[k].x, data.landmarks[k].z, R]).filter(Boolean);
  const inLmPlaza = (x, z) => lmPl.some(([px, pz, R]) => Math.hypot(x - px, z - pz) < R);
  // mulch rings around lawn trees, iron grates for plaza trees
  const T = data.trees;
  let rings = 0, grates = 0;
  for (let i = 0; i < T.length; i += 2) {
    const x = T[i], z = T[i + 1];
    if (inBuilding(x, z) || inLmPlaza(x, z)) continue;
    if (inGrid(plazaGrid, x, z)) { square(x, z, 1, 0, 1.5, 1.5, 2, 11.95); grates++; continue; }
    const h = hash1(i * 13 + 7);
    if (h > 0.55 || onAnyWay(x, z, 1.4)) continue;
    ring(x, z, 1.0 + h * 1.2, 0, 11.85, 12);
    rings++;
  }

  // entrances (footway endpoints touching building outlines) - shared by beds, monuments, racks, AC
  const ends = new Grid(25);
  const endDir = new Map();
  for (const rd of data.roads) {
    if (!(rd.t === 'footway' || rd.t === 'steps' || rd.t === 'path' || rd.t === 'pedestrian') || rd.fw === 'crossing') continue;
    const n = rd.p.length / 2;
    if (n < 2) continue;
    ends.add(rd.p[0], rd.p[1], [rd.p[0], rd.p[1], rd.p[2] - rd.p[0], rd.p[3] - rd.p[1]]);
    ends.add(rd.p[2 * n - 2], rd.p[2 * n - 1], [rd.p[2 * n - 2], rd.p[2 * n - 1], rd.p[2 * n - 4] - rd.p[2 * n - 2], rd.p[2 * n - 3] - rd.p[2 * n - 1]]);
  }
  void endDir;
  const entrances = []; // {x,z,tx,tz,nx,nz,L,t,f}
  for (const f of footprints) {
    if (f.lm || f.mh > 0 || !(f.k === 'univ' || f.k === 'dorm' || f.k === 'retail' || f.k === 'apt') || f.area < 500) continue;
    const rg = f.p, n = rg.length / 2;
    const [x0, z0, x1, z1] = f.bb;
    const found = [];
    ends.query((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + 5, (e) => {
      if (found.length >= 3) return true;
      const [ex, ez] = e;
      if (ex < x0 - 5 || ex > x1 + 5 || ez < z0 - 5 || ez > z1 + 5) return;
      let bd = 1e9, bi = -1;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; const d = segDist2(ex, ez, rg[2 * i], rg[2 * i + 1], rg[2 * j], rg[2 * j + 1]); if (d < bd) { bd = d; bi = i; } }
      if (bd > 12) return;
      const j = (bi + 1) % n;
      const ax = rg[2 * bi], az = rg[2 * bi + 1], bx = rg[2 * j], bz = rg[2 * j + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 6) return;
      const tx = (bx - ax) / L, tz = (bz - az) / L;
      let t = (ex - ax) * tx + (ez - az) * tz; t = Math.max(2, Math.min(L - 2, t));
      const qx = ax + tx * t, qz = az + tz * t;
      for (const o of found) if ((o.x - qx) ** 2 + (o.z - qz) ** 2 < 144) return;
      found.push({ x: qx, z: qz, tx, tz, nx: tz, nz: -tx, L, t, f, ax, az });
    });
    entrances.push(...found);
  }

  // seasonal flower beds flanking entrances (beside the planters/door), plus around fountains
  let flowerBeds = 0;
  for (const e of entrances) {
    if (hash2(e.x, e.z) > 0.6) continue;
    for (const sd of [-1, 1]) {
      const along = 3.6 + 1.6;
      if (e.t + sd * along < 1.5 || e.t + sd * along > e.L - 1.5) continue;
      const cx = e.x + e.tx * sd * along + e.nx * 1.1, cz = e.z + e.tz * sd * along + e.nz * 1.1;
      if (onAnyWay(cx, cz, 0.3) || inBuilding(cx + e.nx * 0.9, cz + e.nz * 0.9)) continue;
      strip(cx, cz, e.tx, e.tz, 3.2, 1.6, 1, 11.9);
      flowerBeds++;
    }
  }
  const lmk = data.landmarks || {};
  const fountainPts = [];
  for (const k of ['engineeringFountain', 'loebFountain', 'purdueMemorialFountain']) {
    const l = lmk[k];
    if (!l) continue;
    let R = 8;
    if (l.p) for (let i = 0; i < l.p.length; i += 2) R = Math.max(R, Math.hypot(l.p[i] - l.x, l.p[i + 1] - l.z));
    fountainPts.push([l.x, l.z, R + 3.5]);
  }
  for (const [fx, fz, R] of fountainPts) {
    const segs = Math.max(12, Math.round((R * Math.PI * 2) / 3.5));
    for (let i = 0; i < segs; i++) {
      const a = ((i + 0.5) / segs) * Math.PI * 2;
      const cx = fx + Math.cos(a) * R, cz = fz + Math.sin(a) * R;
      if (onAnyWay(cx, cz, 1.0) || inBuilding(cx, cz) || !inGrid(lawnGrid, cx, cz)) continue;
      strip(cx, cz, -Math.sin(a), Math.cos(a), (R * Math.PI * 2) / segs * 0.92, 1.8, 1, 11.9);
      flowerBeds++;
    }
  }

  // tactile pads at crossing ends; drain grates along kerbed road edges
  let pads = 0, drains = 0;
  // tactile warning pads on the kerb ramps of every carriageway crossing (roads.js publishes the kerb points),
  // just behind the kerb line, the full ramp width, facing the road
  for (const cw of ctx.crosswalks || []) {
    if (!cw.kerbs) continue;
    for (const K of cw.kerbs) {
      let dx = cw.x - K[0], dz = cw.z - K[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      square(K[0] - dx * 0.45, K[1] - dz * 0.45, dx, dz, 0.6, Math.min(3.6, (cw.W || 3) * 0.85), 3, 12.6);
      pads++;
    }
  }
  for (const rd of data.roads) {
    if (rd.fw === 'crossing' && rd.p.length >= 4) {
      if (ctx.crosswalks) continue; // placed at the real kerb ramps below
      const n = rd.p.length / 2;
      const w = Math.max(2.4, Math.min(rd.w || 3, 4));
      for (const [i, j] of [[0, 1], [n - 1, n - 2]]) {
        const x = rd.p[2 * i], z = rd.p[2 * i + 1];
        let dx = rd.p[2 * j] - x, dz = rd.p[2 * j + 1] - z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        square(x + dx * 0.35, z + dz * 0.35, dx, dz, 0.6, w * 0.8, 3, 12.6);
        pads++;
      }
    } else if (/^(primary|secondary|tertiary|residential|unclassified)/.test(rd.t)) {
      const p = rd.p, hw = Math.min(rd.w || 6, 24) / 2;
      let acc = 20;
      for (let i = 0; i < p.length / 2 - 1; i++) {
        const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
        const L = Math.hypot(bx - ax, bz - az); if (L < 1e-3) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L;
        let t = 45 - acc;
        while (t < L) {
          for (const sd of [1, -1]) {
            const x = ax + dx * t + dz * (hw - 0.35) * sd, z = az + dz * t - dx * (hw - 0.35) * sd;
            square(x, z, dx, dz, 0.9, 0.45, 4, 15.2);
            drains++;
          }
          t += 45;
        }
        acc = (acc + L) % 45;
      }
    }
  }
  const decalMesh = new THREE.Mesh(D.toGeometry(), decalMaterial(ctx, textures));
  decalMesh.receiveShadow = true;
  decalMesh.matrixAutoUpdate = false;
  decalMesh.name = 'world-decals';
  parent.add(decalMesh);

  // ---- street furniture (instanced, distance culled)
  const kit = kitMaterial(ctx);
  const sets = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const W = new THREE.Color(1, 1, 1), col = new THREE.Color();
  const mkSet = (geo, cap, dist) => { const s = new InstanceSet(geo, null, kit.m, cap); s.dist = dist; sets.push(s); return s; };
  const put = (set, x, z, ry, c = W, y = 0) => { pv.set(x, y, z); q.setFromAxisAngle(Y, ry); set.add(m4.compose(pv, q, sc), c, x, z); };
  // spacing: per prop type (same-type spacing d) + a shared grid so different props never overlap (1.2 m)
  const spacing = new Grid(30);
  const typeGrids = new Map();
  let curType = 'x';
  const freeIn = (G, x, z, d) => !G.query(x, z, d, (p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < d * d);
  const tg = () => { let G = typeGrids.get(curType); if (!G) typeGrids.set(curType, (G = new Grid(60))); return G; };
  const mark = (x, z) => { spacing.add(x, z, [x, z]); tg().add(x, z, [x, z]); };
  const okSpot = (x, z, d = 1.0) => !inBuilding(x, z) && !onAnyWay(x, z, 0.15) && freeIn(spacing, x, z, 1.2) && freeIn(tg(), x, z, d);
  const yPath = layerY(12);

  const phones = mkSet(phoneGeo(), 400, 140), ways = mkSet(wayGeo(), 400, 120), bollards = mkSet(bollardGeo(), 2000, 100);
  const hydrants = mkSet(hydrantGeo(), 800, 110), utils = mkSet(utilGeo(), 300, 110), bins = mkSet(binPairGeo(), 800, 110);
  const news = mkSet(newsGeo(), 200, 100), scoots = mkSet(scooterGeo(), 300, 100), acs = mkSet(acGeo(), 1500, 110), racks = mkSet(rackSlotGeo(), 3000, 110);

  // blue-light phones every ~150 m and bin pairs every ~70 m along main walks; wayfinding at walk junctions
  const juncCount = new Map();
  const jkey = (x, z) => Math.round(x) + ',' + Math.round(z);
  for (const rd of data.roads) {
    if (!(rd.t === 'footway' || rd.t === 'pedestrian') || rd.fw) continue;
    const p = rd.p, w = Math.min(rd.w || 2, 8);
    for (let i = 0; i < p.length / 2; i++) { const kk = jkey(p[2 * i], p[2 * i + 1]); juncCount.set(kk, (juncCount.get(kk) || 0) + (i === 0 || i === p.length / 2 - 1 ? 1 : 2)); }
    if (w < 2.4) continue;
    let acc = hash2(p[0], p[1]) * 150, accB = hash2(p[1], p[0]) * 70;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
      const L = Math.hypot(bx - ax, bz - az); if (L < 1e-3) continue;
      const dx = (bx - ax) / L, dz = (bz - az) / L, nx = dz, nz = -dx;
      for (let t = 0; t < L; t += 2) {
        acc += 2; accB += 2;
        const sd = hash1(Math.round((ax + t) * 3)) < 0.5 ? 1 : -1;
        if (acc > 150) {
          const x = ax + dx * t + nx * sd * (w / 2 + 0.7), z = az + dz * t + nz * sd * (w / 2 + 0.7);
          curType = 'phone';
          if (okSpot(x, z, 100)) { put(phones, x, z, Math.atan2(-nx * sd, -nz * sd)); mark(x, z); ctx.collide.addCircle(x, z, 0.15, 0, 3.3); acc = 0; }
        }
        if (accB > 70) {
          const x = ax + dx * t - nx * sd * (w / 2 + 0.75), z = az + dz * t - nz * sd * (w / 2 + 0.75);
          curType = 'bin';
          if (okSpot(x, z, 30)) { put(bins, x, z, -Math.atan2(dz, dx) + (sd > 0 ? 0 : Math.PI), W, 0); mark(x, z); ctx.collide.addBox(x, z, 1.4, 0.65, -Math.atan2(dz, dx), 0, 1); accB = 0; }
        }
      }
    }
  }
  for (const rd of data.roads) {
    if (!(rd.t === 'footway' || rd.t === 'pedestrian') || rd.fw || (rd.w || 2) < 2.4) continue;
    const p = rd.p;
    for (let i = 0; i < p.length / 2; i++) {
      const x0 = p[2 * i], z0 = p[2 * i + 1];
      if ((juncCount.get(jkey(x0, z0)) || 0) < 3 || hash2(x0 * 3, z0) > 0.35) continue;
      const j = i === 0 ? 1 : i - 1;
      let dx = p[2 * j] - x0, dz = p[2 * j + 1] - z0; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const w = Math.min(rd.w || 2.6, 8);
      const x = x0 + dx * 4 + dz * (w / 2 + 0.8), z = z0 + dz * 4 - dx * (w / 2 + 0.8);
      curType = 'way';
      if (okSpot(x, z, 50)) { put(ways, x, z, Math.atan2(dx, dz) + Math.PI / 2); mark(x, z); ctx.collide.addBox(x, z, 0.95, 0.12, -Math.atan2(dz, dx), 0, 2.5); }
    }
  }

  // bollards where wide walks meet vehicular roads; hydrants along streets; utility boxes + news boxes at signals
  for (const rd of data.roads) {
    if (!(rd.t === 'footway' || rd.t === 'pedestrian') || rd.fw || (rd.w || 2) < 2.6) continue;
    const p = rd.p, n = p.length / 2;
    for (const [i, j] of [[0, 1], [n - 1, n - 2]]) {
      const x0 = p[2 * i], z0 = p[2 * i + 1];
      if (hash2(x0 * 1.7, z0 * 2.3) > 0.2) continue;
      const ns = nearestSeg(x0, z0, 14, (s) => s.veh && s.t !== 'service');
      if (!ns || ns.d > ns.s.hw + 3) continue;
      let dx = p[2 * j] - x0, dz = p[2 * j + 1] - z0; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      // move back from the kerb along the path
      const back = Math.max(0, ns.s.hw + 2.5 - ns.d);
      const cx = x0 + dx * back, cz = z0 + dz * back;
      const w = Math.min(rd.w || 2.6, 8);
      const nB = w > 4 ? 4 : 3;
      for (let k = 0; k < nB; k++) {
        const o = (k - (nB - 1) / 2) * (w / nB);
        const x = cx + dz * o, z = cz - dx * o;
        if (inBuilding(x, z)) continue;
        put(bollards, x, z, 0, W, yPath); ctx.collide.addCircle(x, z, 0.13, 0, 0.9);
      }
    }
  }
  for (const rd of data.roads) {
    if (!/^(primary|secondary|tertiary|residential)/.test(rd.t)) continue;
    const p = rd.p, hw = Math.min(rd.w || 7, 24) / 2;
    let acc = hash2(p[0], p[1]) * 90;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
      const L = Math.hypot(bx - ax, bz - az); if (L < 1e-3) continue;
      const dx = (bx - ax) / L, dz = (bz - az) / L;
      for (let t = 0; t < L; t += 3) {
        acc += 3;
        if (acc < 90) continue;
        const sd = hash1(Math.round(ax + t)) < 0.5 ? 1 : -1;
        const x = ax + dx * t + dz * (hw + 0.9) * sd, z = az + dz * t - dx * (hw + 0.9) * sd;
        curType = 'hyd';
        if (okSpot(x, z, 40)) { put(hydrants, x, z, r() * 6.28); mark(x, z); ctx.collide.addCircle(x, z, 0.18, 0, 0.7); acc = 0; }
      }
    }
  }
  const SG = data.signals || [];
  const NEWS = ['#c8102e', '#1d4f91', '#f2f2f2', '#2e7d32', '#cfb991'];
  for (let i = 0; i < SG.length; i += 2) {
    const x0 = SG[i], z0 = SG[i + 1];
    const ns = nearestSeg(x0, z0, 25, (s) => s.veh);
    if (!ns) continue;
    const sdv = hash2(x0, z0) < 0.5 ? 1 : -1;
    const ox = ns.s.nx * sdv, oz = ns.s.nz * sdv;
    const bx = ns.qx + ox * (ns.s.hw + 4.5) + ns.s.dx * 8, bz = ns.qz + oz * (ns.s.hw + 4.5) + ns.s.dz * 8;
    curType = 'util';
    if (okSpot(bx, bz, 15)) { const ry = -Math.atan2(ns.s.dz, ns.s.dx); put(utils, bx, bz, ry); mark(bx, bz); ctx.collide.addBox(bx, bz, 0.95, 0.55, ry, 0, 1.35); }
    if (hash2(z0, x0) < 0.45) {
      for (let k = 0; k < 3; k++) {
        const x = ns.qx - ox * (ns.s.hw + 2.2) - ns.s.dx * (6 + k * 0.6), z = ns.qz - oz * (ns.s.hw + 2.2) - ns.s.dz * (6 + k * 0.6);
        curType = 'news';
        if (inBuilding(x, z) || onAnyWay(x, z, 0.15)) continue;
        col.set(NEWS[Math.floor(hash1(i * 5 + k) * NEWS.length)]);
        put(news, x, z, Math.atan2(-ox, -oz), col.clone()); mark(x, z);
      }
    }
  }

  // AC condensers on rear walls (edges facing away from entrances), big bike racks + scooters near entrances
  const BIKE = ['#1a1a1a', '#c8c8c8', '#8b1d1d', '#1e3c6e', '#cfb991', '#2f5e3a', '#e0e0e0', '#3a3a40', '#b05a1c', '#5b2a6e'];
  const SCOOT = ['#2bb24c', '#e6e6e6', '#1b1b1b', '#e94e1b'];
  const entByF = new Map();
  for (const e of entrances) { if (!entByF.has(e.f)) entByF.set(e.f, []); entByF.get(e.f).push(e); }
  for (const f of footprints) {
    if (f.lm || f.mh > 0 || !(f.k === 'univ' || f.k === 'dorm' || f.k === 'apt') || f.area < 400) continue;
    const rg = f.p, n = rg.length / 2, ents = entByF.get(f) || [];
    // AC: 1-2 units along a long edge with no entrance nearby
    let placed = 0;
    for (let tries = 0; tries < n && placed < (f.area > 2000 ? 2 : 1); tries++) {
      const i = Math.floor(hash1(Math.round(rg[0] * 7) + tries * 31) * n), j = (i + 1) % n;
      const ax = rg[2 * i], az = rg[2 * i + 1], bx = rg[2 * j], bz = rg[2 * j + 1];
      const L = Math.hypot(bx - ax, bz - az); if (L < 8) continue;
      const tx = (bx - ax) / L, tz = (bz - az) / L, nx = tz, nz = -tx;
      const t = L * (0.3 + 0.4 * hash1(i * 17 + tries));
      const x = ax + tx * t + nx * 1.0, z = az + tz * t + nz * 1.0;
      if (ents.some((e) => (e.x - x) ** 2 + (e.z - z) ** 2 < 400)) continue;
      curType = 'ac';
      if (!okSpot(x, z, 3)) continue;
      const ry = -Math.atan2(tz, tx);
      put(acs, x, z, ry); if (f.area > 1500) put(acs, x + tx * 1.1, z + tz * 1.1, ry);
      mark(x, z); ctx.collide.addBox(x, z, f.area > 1500 ? 2.1 : 1, 1, ry, 0, 0.9);
      placed++;
    }
    // big bike rack (Purdue style: long rows) at the main entrance of larger univ/dorm buildings
    if (ents.length && f.area > 900 && (f.k === 'univ' || f.k === 'dorm')) {
      const e = ents[0];
      let slots = Math.min(24, 8 + Math.floor(f.area / 600));
      let t0 = -1, len = 0;
      for (const sd of (hash2(e.x, e.z) < 0.5 ? [1, -1] : [-1, 1])) {
        for (let sl = slots; sl >= 6 && t0 < 0; sl -= 2) {
          const L2 = sl * 0.85, st = e.t + sd * 9.5, tt = sd > 0 ? st : st - L2;
          if (tt >= 1 && tt + L2 <= e.L - 1) { t0 = tt; len = L2; slots = sl; }
        }
        if (t0 >= 0) break;
      }
      if (t0 < 0) continue;
      const rx = e.nx * 4.6, rz = e.nz * 4.6;
      const ry = -Math.atan2(e.tz, e.tx);
      let anyOk = false;
      for (let k = 0; k < slots; k++) {
        const tt = t0 + (k + 0.5) * 0.85;
        const x = e.ax + e.tx * tt + rx, z = e.az + e.tz * tt + rz;
        if (inBuilding(x, z) || onAnyWay(x, z, 0)) continue;
        anyOk = true;
        if (hash1(k * 13 + Math.round(e.x)) < 0.86) { col.set(BIKE[Math.floor(hash1(k * 7 + Math.round(e.z)) * BIKE.length)]); put(racks, x, z, ry, col.clone(), yPath); }
      }
      if (anyOk) {
        const mt = t0 + len / 2;
        ctx.collide.addBox(e.ax + e.tx * mt + rx, e.az + e.tz * mt + rz, len, 1.8, ry, 0, 1);
        if (hash2(e.z, e.x) < 0.5) for (let k = 0; k < 3; k++) {
          const tt = t0 + len + 1.2 + k * 0.6;
          const x = e.ax + e.tx * tt + rx, z = e.az + e.tz * tt + rz;
          curType = 'scoot';
          if (inBuilding(x, z) || onAnyWay(x, z, 0.15)) continue;
          col.set(SCOOT[Math.floor(hash1(k + Math.round(e.x * 3)) * SCOOT.length)]);
          put(scoots, x, z, ry + Math.PI / 2 + (hash1(k * 3) - 0.5) * 0.3, col.clone(), yPath);
        }
      }
    }
  }
  for (const s of sets) s.finalize(parent, false);

  // ---- monument signs with real building names (limestone base, dark panel, gold band)
  let monuments = null, monCount = 0;
  {
    const byArea = footprints.filter((f) => f.named && !f.lm && (f.k === 'univ' || f.k === 'dorm') && entByF.has(f)).sort((a, b) => b.area - a.area).slice(0, 96);
    const nameOf = new Map();
    const seenN = new Set();
    for (const f of byArea) { const nm = cleanName(f.n).replace(/ · .*$/, ''); if (!seenN.has(nm)) { seenN.add(nm); nameOf.set(f, nm); } }
    const list = [];
    for (const f of byArea) {
      const nm = nameOf.get(f);
      if (!nm) continue;
      const e = entByF.get(f)[0];
      // beside the entry walk, ~7 m out, facing the walk
      for (const sd of [1, -1]) {
        const x = e.x + e.nx * 7 + e.tx * sd * 3.2, z = e.z + e.nz * 7 + e.tz * sd * 3.2;
        curType = 'mon';
        if (!okSpot(x, z, 4)) continue;
        list.push({ x, z, ry: Math.atan2(e.nx, e.nz) + (sd > 0 ? -0.5 : 0.5), name: nm });
        mark(x, z);
        ctx.collide.addBox(x, z, 2.7, 0.55, Math.atan2(e.nx, e.nz) + (sd > 0 ? -0.5 : 0.5) + Math.PI / 2, 0, 1.1);
        break;
      }
    }
    if (list.length) {
      const CW = 512, CH = 64, cols = 2, rows = Math.ceil(list.length / cols);
      let H = 64; while (H < rows * CH) H *= 2;
      const cv = document.createElement('canvas'); cv.width = CW * cols; cv.height = H;
      const g = cv.getContext('2d');
      list.forEach((it, i) => {
        const cx = (i % cols) * CW, cy = Math.floor(i / cols) * CH;
        g.fillStyle = '#1e1f21'; g.fillRect(cx, cy, CW, CH);
        g.fillStyle = '#cfb991'; g.fillRect(cx, cy + CH - 8, CW, 4);
        g.fillStyle = '#f1ece0'; g.textAlign = 'center'; g.textBaseline = 'middle';
        let fs = 30; g.font = `600 ${fs}px Georgia, "Times New Roman", serif`;
        while (fs > 14 && (g.measureText(it.name).width || 0) > CW - 30) { fs -= 2; g.font = `600 ${fs}px Georgia, serif`; }
        g.fillText(it.name, cx + CW / 2, cy + CH / 2 - 3);
        it.uv = [cx / cv.width, 1 - (cy + CH) / H, (cx + CW) / cv.width, 1 - cy / H];
      });
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      // geometry: base + panel; front/back faces of the panel carry the per-instance atlas rect (iUV)
      const base = new THREE.BoxGeometry(2.7, 0.3, 0.55); base.translate(0, 0.15, 0);
      const panel = new THREE.BoxGeometry(2.5, 0.62, 0.32); panel.translate(0, 0.62, 0);
      const cap = new THREE.BoxGeometry(2.6, 0.08, 0.38); cap.translate(0, 0.97, 0);
      const tag = (gg, v) => { gg.setAttribute('aSign', new THREE.BufferAttribute(new Float32Array(gg.attributes.position.count).fill(v), 1)); return gg; };
      // panel: mark only +z/-z faces as sign faces (BoxGeometry face order: px, nx, py, ny, pz, nz; 4 verts each)
      const sv = new Float32Array(panel.attributes.position.count);
      for (let v2 = 16; v2 < 24; v2++) sv[v2] = 1;
      panel.setAttribute('aSign', new THREE.BufferAttribute(sv, 1));
      const mg = mergeGeometries([tag(base, 0), panel, tag(cap, 0)]);
      mg.computeBoundingSphere();
      const iuv = new Float32Array(list.length * 4);
      list.forEach((it, i) => iuv.set(it.uv, i * 4));
      const mm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0 });
      patch(mm, {
        key: 'world-monument-v1', world: true, clouds: true,
        uniforms: { tStone: { value: textures.stone } },
        vertexPars: 'attribute float aSign; attribute vec4 iUV; varying float vSign; varying vec2 vSUv;',
        vBegin: 'vSign = aSign; vSUv = vec2(mix(iUV.x, iUV.z, normal.z > 0.0 ? uv.x : 1.0 - uv.x), mix(iUV.y, iUV.w, uv.y));',
        fragmentPars: 'uniform sampler2D tStone; varying float vSign; varying vec2 vSUv;',
        frag: { map_fragment: { replace: 'vec3 st_ = texture2D(tStone, vWPos.xz * 0.3 + vWPos.y * 0.3).rgb; diffuseColor.rgb = vSign > 0.5 ? texture2D(map, vSUv).rgb : (vWPos.y > 0.9 || vWPos.y < 0.3 ? st_ : vec3(0.12, 0.12, 0.13));' } },
      });
      monuments = new InstanceSet(mg, null, mm, list.length);
      monuments.setInstanceAttr('iUV', 4, iuv); // follows the distance-culled instance order (else signs show other names)
      for (const it of list) { pv.set(it.x, 0, it.z); q.setFromAxisAngle(Y, it.ry); monuments.add(m4.compose(pv, q, sc), W, it.x, it.z); }
      monuments.finalize(parent, false);
      monCount = list.length;
    }
  }

  let lx = Infinity, lz = Infinity, timer = 0;
  const stats = {
    rings, grates, flowerBeds, pads, drains, decalTris: D.idx.length / 3,
    phones: phones.n, ways: ways.n, bollards: bollards.n, hydrants: hydrants.n, utils: utils.n, bins: bins.n,
    news: news.n, scooters: scoots.n, ac: acs.n, bikes: racks.n, monuments: monCount,
  };
  return {
    stats,
    update(dt, env, force = false) {
      kit.uKitI.value = 0.6 + (env.night ?? 0) * 3.0;
      const p = env.player, px = p ? p.x : 0, pz = p ? p.z : 0;
      timer += dt;
      const mv = (px - lx) ** 2 + (pz - lz) ** 2;
      if (force || mv > 100 || (timer > 2 && mv > 4)) {
        lx = px; lz = pz; timer = 0;
        for (const s of sets) s.update(px, pz, s.dist, 0);
        if (monuments) monuments.update(px, pz, 150, 0);
      }
    },
  };
}
