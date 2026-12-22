// Bronze statues: figures baked offline (tools/bake_statues.mjs, from the CC0 MakeHuman base mesh) into compact
// binary meshes in assets/statues/, loaded after startup and shown through a THREE.LOD (detailed near, light far).
// Each vertex carries a baked ambient-occlusion term (crevices), a convexity term (worn highlights), a polish tag
// (hand-rubbed areas) and a snow mask; sculptMaterial() turns those into patina, cavity darkening, polish, snow on
// up-facing surfaces (never on faces), wetness, and up to two fake night lamps (lit with the PBR BRDF).
import * as THREE from 'three';
import { addPatch } from './_sharedA.js';

// =====================================================================================  loading
const BASE = new URL('../../assets/statues/', import.meta.url);
const cache = new Map();
let gate = Promise.resolve();
const idle = () => new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 400 }) : setTimeout(r, 30)));
function octDec(u, v) {
  let x = u / 127, y = v / 127; const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * Math.sign(ox || 1); y = (1 - Math.abs(ox)) * Math.sign(y || 1); }
  const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l];
}
function decode(buf) {
  const dv = new DataView(buf), out = [];
  if (dv.getUint32(0, true) !== 0x31425350) throw new Error('bad statue file');
  const n = dv.getUint32(4, true); let o = 8;
  const pad = (k) => (k + 3) & ~3;
  for (let l = 0; l < n; l++) {
    const nv = dv.getUint32(o, true), nt = dv.getUint32(o + 4, true);
    const mn = [0, 1, 2].map((c) => dv.getFloat32(o + 8 + c * 4, true)), st = [0, 1, 2].map((c) => dv.getFloat32(o + 20 + c * 4, true));
    o += 32;
    const pos = new Float32Array(nv * 3), q = new Uint16Array(buf, o, nv * 3);
    for (let c = 0; c < 3; c++) { let acc = 0; for (let i = 0; i < nv; i++) { acc = (acc + q[c * nv + i]) & 0xffff; pos[i * 3 + c] = mn[c] + acc * st[c]; } }
    o += pad(nv * 6);
    const oc = new Int8Array(buf, o, nv * 2), nor = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) { const d = octDec(oc[i], oc[nv + i]); nor[i * 3] = d[0]; nor[i * 3 + 1] = d[1]; nor[i * 3 + 2] = d[2]; }
    o += pad(nv * 2);
    const ap = new Uint8Array(buf, o, nv * 4), att = new Uint8Array(nv * 4);
    for (let c = 0; c < 4; c++) for (let i = 0; i < nv; i++) att[i * 4 + c] = ap[c * nv + i];
    o += pad(nv * 4);
    const wide = nv >= 65536, cnt = nt * 3, idx = wide ? new Uint32Array(cnt) : new Uint16Array(cnt);
    const src = wide ? new Uint32Array(buf, o, cnt) : new Uint16Array(buf, o, cnt);
    let hw = 0; for (let i = 0; i < cnt; i++) { const v = hw - src[i]; idx[i] = v; if (v === hw) hw++; }
    o += pad(cnt * (wide ? 4 : 2));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('sculpt', new THREE.BufferAttribute(att, 4, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    out.push(g);
  }
  return out;
}
/** Load assets/statues/<name>.bin -> Promise<[near, far, ...] BufferGeometry>. One at a time, at idle moments. */
export function loadStatue(name) {
  if (cache.has(name)) return cache.get(name);
  const p = (gate = gate.then(idle).then(async () => {
    const res = await fetch(new URL(name + '.bin', BASE));
    if (!res.ok) throw new Error('statue ' + name + ': HTTP ' + res.status);
    let buf = await res.arrayBuffer();
    const b = new Uint8Array(buf, 0, 2);
    if (b[0] === 0x1f && b[1] === 0x8b) {
      if (typeof DecompressionStream === 'undefined') throw new Error('no DecompressionStream');
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
    await idle();
    return decode(buf);
  }).catch((e) => { console.warn('[statues]', e.message); return null; }));
  cache.set(name, p);
  return p;
}
export const statueStats = { tris: {} };
/**
 * A statue figure as a THREE.LOD: near (detailed) and far (light) levels that fill in when the file arrives.
 * opts: { dist (switch distance m), cast, hideFar, matrix (applied to the LOD) }
 */
export function statueLOD(name, file, material, { dist = 24, cast = true, hideFar = 0 } = {}) {
  const lod = new THREE.LOD(); lod.name = name;
  const nearM = new THREE.Mesh(new THREE.BufferGeometry(), material), farM = new THREE.Mesh(new THREE.BufferGeometry(), material);
  nearM.name = name + '_near'; farM.name = name + '_far';
  for (const m of [nearM, farM]) { m.castShadow = cast; m.receiveShadow = true; m.visible = false; }
  lod.addLevel(nearM, 0); lod.addLevel(farM, dist);
  if (hideFar) lod.addLevel(new THREE.Object3D(), hideFar);
  lod.userData.ready = loadStatue(file).then((gs) => {
    if (!gs) return;
    nearM.geometry = gs[0]; farM.geometry = gs[1] || gs[0];
    nearM.visible = farM.visible = true;
    statueStats.tris[file] = [gs[0].index.count / 3, (gs[1] || gs[0]).index.count / 3];
  });
  return lod;
}

// =====================================================================================  materials
const SC_GLSL = `
varying vec4 vSc; varying vec3 vSP; varying vec3 vSN;
uniform vec3 uScBase; uniform vec3 uScPat; uniform vec3 uScPol; uniform vec4 uScK; uniform vec4 uScK2;
uniform float uSnow; uniform float uWet; uniform float uNight;
uniform vec3 uLampP0; uniform vec3 uLampC0; uniform vec3 uLampP1; uniform vec3 uLampC1;
float scH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float scN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(scH(i), scH(i + vec3(1, 0, 0)), f.x), mix(scH(i + vec3(0, 1, 0)), scH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(scH(i + vec3(0, 0, 1)), scH(i + vec3(1, 0, 1)), f.x), mix(scH(i + vec3(0, 1, 1)), scH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;
/**
 * preset: { base: hex, patina: hex, polish: hex, patAmt 0..1, rough, metal, micro (relief amp), microF, edge (convex
 *   polish 0..1), cavity (darkening 0..1), snow (bool), lamps: [{ p: [x,y,z], c: hex, i }] , stone (bool) }
 */
export function sculptMaterial(ctx, preset = {}) {
  const p = { base: 0x6a4a2c, patina: 0x3f6a5a, polish: 0xc8964e, patAmt: 0.35, rough: 0.42, metal: 0.88, micro: 0.06, microF: 45, edge: 0.4, cavity: 0.75, snow: true, ...preset };
  // double-sided: the garments are single sheets, and their insides show at cuffs, hems and open fronts
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: p.rough, metalness: p.metal, envMapIntensity: p.env ?? 1, side: THREE.DoubleSide });
  const col = (h) => new THREE.Color(h);
  const U = {
    uScBase: { value: col(p.base) }, uScPat: { value: col(p.patina) }, uScPol: { value: col(p.polish) },
    uScK: { value: new THREE.Vector4(p.patAmt, p.edge, p.cavity, p.micro) }, uScK2: { value: new THREE.Vector4(p.microF, p.rough, p.metal, p.snow ? 1 : 0) },
    uLampP0: { value: new THREE.Vector3() }, uLampC0: { value: new THREE.Vector3() }, uLampP1: { value: new THREE.Vector3() }, uLampC1: { value: new THREE.Vector3() },
  };
  const L = p.lamps || [];
  L.forEach((l, i) => { if (i > 1) return; U['uLampP' + i].value.set(...l.p); const c = col(l.c ?? 0xffd9a0); U['uLampC' + i].value.set(c.r, c.g, c.b).multiplyScalar(l.i ?? 1); });
  m.userData.sculpt = U;
  const stone = p.stone ? 1 : 0;
  addPatch(m, 'sculpt' + stone, (sh) => {
    Object.assign(sh.uniforms, U);
    sh.uniforms.uSnow = ctx.uniforms.uSnow; sh.uniforms.uWet = ctx.uniforms.uWet; sh.uniforms.uNight = ctx.uniforms.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 sculpt; varying vec4 vSc; varying vec3 vSP; varying vec3 vSN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvSN = normalize(mat3(modelMatrix) * objectNormal); vSc = sculpt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SC_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float scAo = vSc.x, scCv = vSc.y, scPol = vSc.z, scSnowOk = vSc.w;
      vec3 P = vSP;
      float n1 = scN(P * 2.3), n2 = scN(P * 9.0 + 3.1), n3 = scN(P * vec3(7.0, 0.9, 7.0) + 7.7), n4 = scN(P * 31.0);
      vec3 base = uScBase * (0.78 + 0.34 * n1 + 0.12 * (n2 - 0.5));
      ${stone ? `
      base *= 0.94 + 0.12 * n4;
      float grime = clamp((1.0 - scAo) * 1.25 + (n3 - 0.55) * 0.8, 0.0, 1.0) * uScK.x;
      base = mix(base, uScPat, grime);
      base *= mix(1.0 - uScK.z, 1.0, smoothstep(0.0, 0.9, scAo));
      base = mix(base, uScPol, clamp(scCv * uScK.y, 0.0, 0.6));
      ` : `
      // verdigris gathers in hollows and in rain-run streaks; worn ridges and touched areas go bright
      float streak = smoothstep(0.55, 0.85, n3) * (0.35 + 0.65 * smoothstep(-0.2, 0.6, vSN.y + 0.4));
      float pat = clamp((1.0 - scAo) * 1.1 + streak * 0.7 + (n2 - 0.5) * 0.3, 0.0, 1.0) * uScK.x;
      base = mix(base, uScPat * (0.8 + 0.4 * n2), pat);
      base *= mix(1.0 - uScK.z, 1.0, smoothstep(0.05, 0.95, scAo));
      float pol = clamp(scPol + scCv * uScK.y * (0.6 + 0.4 * n2), 0.0, 1.0);
      base = mix(base, uScPol * (0.85 + 0.3 * n4), pol);
      `}
      ${stone ? '' : 'base *= 1.18;'}
      diffuseColor.rgb = base;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      ${stone ? `roughnessFactor = mix(uScK2.y, 1.0, (1.0 - scAo) * 0.5);` : `roughnessFactor = mix(uScK2.y, 0.2, pol) + (1.0 - scAo) * 0.22 + pat * 0.2 + (n2 - 0.5) * 0.08;`}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      ${stone ? 'metalnessFactor = 0.0;' : 'metalnessFactor = mix(uScK2.z, 0.45, pat * 0.8); metalnessFactor = mix(metalnessFactor, 1.0, pol * 0.6);'}
      {
        // rain darkening / gloss, then snow resting on up-facing surfaces (never where scSnowOk is ~0, e.g. faces)
        float up = clamp(normalize(vSN).y, 0.0, 1.0);
        diffuseColor.rgb *= 1.0 - uWet * ${stone ? '0.35' : '0.15'} * (0.6 + 0.4 * up);
        roughnessFactor = mix(roughnessFactor, 0.12, clamp(uWet * 0.8, 0.0, 0.7) * (0.4 + 0.6 * up));
        float sn = n1 * 0.6 + n4 * 0.4;
        float sm = smoothstep(0.62, 0.86, up + (sn - 0.5) * 0.28) * smoothstep(0.08, 0.6, uSnow) * uScK2.w;
        sm *= smoothstep(0.35, 0.75, scSnowOk) * (0.75 + 0.25 * smoothstep(0.3, 0.9, scAo));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97), sm);
        roughnessFactor = mix(roughnessFactor, 0.85, sm);
        metalnessFactor = mix(metalnessFactor, 0.0, sm);
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (uScK.w > 0.0) {
        // cast-surface micro relief (tool marks / clay modelling), as a procedural bump in world space
        float f = uScK2.x;
        vec3 g = vec3(0.0);
        const vec3 D0 = vec3(0.80, 0.36, 0.48), D1 = vec3(-0.30, 0.86, 0.41), D2 = vec3(0.43, -0.52, 0.74), D3 = vec3(-0.66, -0.21, -0.72), D4 = vec3(0.12, 0.95, -0.28);
        float w1 = scN(P * f * 0.37) * 6.0;
        g += D0 * cos(dot(P, D0) * f + w1) * 0.30; g += D1 * cos(dot(P, D1) * f * 1.37 + w1 * 0.7) * 0.25;
        g += D2 * cos(dot(P, D2) * f * 1.91 - w1) * 0.20; g += D3 * cos(dot(P, D3) * f * 2.63 + 1.7 * w1) * 0.14; g += D4 * cos(dot(P, D4) * f * 3.4 - w1 * 1.3) * 0.11;
        vec3 gv = (viewMatrix * vec4(g, 0.0)).xyz;
        normal = normalize(normal - uScK.w * (gv - dot(gv, normal) * normal));
      }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        ${stone ? '' : '// metal in shade has little but the sky to show its form, so lift the ambient terms\n        reflectedLight.indirectSpecular *= 1.9; reflectedLight.indirectDiffuse *= 1.9;'}
        // two fake night lamps (lamp posts / ground floods), lit through the same BRDF, no shadows
        for (int li = 0; li < 2; li++) {
          vec3 lp = li == 0 ? uLampP0 : uLampP1; vec3 lc = (li == 0 ? uLampC0 : uLampC1) * uNight;
          if (dot(lc, lc) < 1e-6) continue;
          vec3 lv = (viewMatrix * vec4(lp, 1.0)).xyz - geometryPosition;
          float dl = length(lv);
          IncidentLight il; il.direction = lv / dl; il.color = lc / (1.0 + dl * dl * 0.35); il.visible = true;
          RE_Direct(il, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
        }
      }`);
  });
  return m;
}
/** Bronze presets (colours read from daylight photos of each statue). */
export const BRONZE = {
  purdue: { base: 0x4b3423, patina: 0x46564a, polish: 0x9c7046, patAmt: 0.3, rough: 0.52, metal: 0.72, edge: 0.35, micro: 0.03 },
  armstrong: { base: 0x4a3524, patina: 0x3b4a40, polish: 0xa8784a, patAmt: 0.22, rough: 0.46, metal: 0.82, edge: 0.45, micro: 0.05 },
  earhart: { base: 0x7a4a2a, patina: 0x50604a, polish: 0xc98d55, patAmt: 0.25, rough: 0.4, metal: 0.85, edge: 0.7, micro: 0.22, microF: 30 },
  boiler: { base: 0x4c3220, patina: 0x3a4438, polish: 0x9c6a3e, patAmt: 0.2, rough: 0.32, metal: 0.9, edge: 0.45 },
  wooden: { base: 0x7d5230, patina: 0x51604c, polish: 0xd29c5c, patAmt: 0.18, rough: 0.32, metal: 0.9, edge: 0.6 },
  bust: { base: 0x5c4129, patina: 0x3f4a3f, polish: 0xac7c4a, patAmt: 0.12, rough: 0.36, metal: 0.8, edge: 0.45, snow: false },
  limestone: { stone: true, base: 0xd9d2c2, patina: 0x8d8a7a, polish: 0xf2ede2, patAmt: 0.55, rough: 0.82, metal: 0, edge: 0.55, cavity: 0.55, micro: 0.1, microF: 60 },
};
/** The (up to) two campus lamp posts nearest (x, z) as fake night lights for a statue (world positions). */
export function nearLamps(ctx, x, z, { r = 26, h = 4.0, i = 7, c = 0xffd6a0, extra = [] } = {}) {
  const L = ctx.data?.lamps || [], found = [];
  for (let k = 0; k + 1 < L.length; k += 2) { const d = Math.hypot(L[k] - x, L[k + 1] - z); if (d < r) found.push([d, L[k], L[k + 1]]); }
  found.sort((a, b) => a[0] - b[0]);
  return [...extra, ...found.slice(0, 2).map(([, lx, lz]) => ({ p: [lx, h, lz], c, i }))].slice(0, 2);
}
