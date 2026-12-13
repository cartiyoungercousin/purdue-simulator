// Game-day crowd props and field atmosphere for gameday.js (all procedural):
//  * an atlas canvas: Purdue hand flags, big "P" flags, hand-made signs ("BOILER UP!", "HAMMER DOWN"...), visitor flag
//  * prop geometries carried by fans in the stands — gold pompoms, small flags, big P flags on long poles, signs,
//    phones (flashlights at night). One InstancedMesh per prop type; every prop instance reuses its fan's instance
//    matrix + iFan/iFan2 data and runs the same fanPose() as the fan, so it stays in the waving hand. Flags flutter.
//  * big field flags carried by the flag runners after Purdue touchdowns (1 instanced mesh)
//  * touchdown pyro: gold smoke cannons and spark gerbs at the end-zone corners, confetti over the student section,
//    and steam from the Boilermaker Special (1 Points draw call, analytic motion in the vertex shader)
import * as THREE from 'three';

const TAU = Math.PI * 2;
export const PROP = { pom: 1, flag: 2, bigFlag: 3, sign: 4, phone: 5 };

// ---------------------------------------------------------------------------------------------- atlas (4 x 4 cells)
// cell c sits at column c % 4, row floor(c / 4) counted from the bottom of the canvas (CanvasTexture flips Y)
export function propAtlas() {
  const W = 1024, H = 512, cw = 256, chh = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const cell = (i, fn) => { const x = (i % 4) * cw, y = (3 - Math.floor(i / 4)) * chh; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, cw, chh); g.clip(); fn(); g.restore(); };
  const P = (cx, cy, s, fill, hole) => { // bold slanted block "P"
    g.save(); g.translate(cx, cy); g.transform(1, 0, -0.22, 1, 0, 0); g.scale(s, s);
    g.fillStyle = fill; g.beginPath(); g.moveTo(-34, 50); g.lineTo(-34, -50); g.lineTo(14, -50); g.arc(14, -18, 32, -Math.PI / 2, Math.PI / 2); g.lineTo(-6, 14); g.lineTo(-6, 50); g.closePath(); g.fill();
    g.fillStyle = hole; g.beginPath(); g.arc(11, -18, 11, 0, TAU); g.fill(); g.restore();
  };
  const text = (s, col, size, y = 64, font = '"Arial Black", Impact, sans-serif', maxW = 236) => { g.fillStyle = col; g.font = `900 ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 128, y, maxW); };
  const hand = (s, col, size, y = 64) => { g.save(); g.translate(128, y); g.rotate(-0.04); g.fillStyle = col; g.font = `bold ${size}px "Comic Sans MS", "Segoe Print", "Marker Felt", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 0, 0, 230); g.restore(); };
  const fill = (col) => { g.fillStyle = col; g.fillRect(0, 0, cw, chh); };
  cell(0, () => fill('#ffffff'));
  cell(1, () => { fill('#111111'); P(128, 64, 0.95, '#cfb991', '#111111'); g.fillStyle = '#cfb991'; g.fillRect(0, 0, cw, 8); g.fillRect(0, 120, cw, 8); });
  cell(2, () => { fill('#cfb991'); P(128, 64, 0.95, '#111111', '#cfb991'); });
  cell(3, () => { fill('#990000'); g.fillStyle = '#eeedeb'; g.fillRect(0, 50, cw, 28); });
  cell(4, () => { fill('#0e0e0e'); P(128, 66, 1.12, '#d4b25a', '#0e0e0e'); });
  cell(5, () => { fill('#cfb991'); text('BOILER', '#111', 58, 40); text('UP!', '#111', 62, 94); });
  const signs = [
    ['#ffffff', () => hand('BOILER UP!', '#111', 46)],
    ['#ffffff', () => { hand('HAMMER', '#b08a1e', 44, 40); hand('DOWN!', '#111', 48, 92); }],
    ['#cfb991', () => text('GO BOILERS', '#111', 40)],
    ['#111111', () => { P(52, 64, 0.85, '#cfb991', '#111'); text('URDUE', '#cfb991', 46, 66, undefined, 150); g.translate(0, 0); }],
    ['#ffffff', () => { hand('BEAT', '#111', 42, 40); hand('IU', '#b08a1e', 56, 92); }],
    ['#f4efe0', () => { hand('HAIL', '#111', 40, 38); hand('PURDUE', '#b08a1e', 46, 90); }],
    ['#ffffff', () => hand('GO HOOSIERS', '#990000', 38)],
  ];
  signs.forEach(([bg, fn], k) => cell(6 + k, () => { fill(bg); if (k === 3) { g.save(); fn(); g.restore(); g.fillStyle = '#cfb991'; g.font = '900 46px "Arial Black", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('URDUE', 92, 66, 156); return; } fn(); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 6; g.strokeRect(3, 3, cw - 6, chh - 6); }));
  cell(13, () => { fill('#0e0e0e'); text('PURDUE', '#cfb991', 54); });
  cell(14, () => { fill('#cfb991'); P(128, 66, 1.12, '#0e0e0e', '#cfb991'); });
  cell(15, () => { fill('#111'); g.fillStyle = '#cfb991'; for (let k = 0; k < 6; k++) g.fillRect(k * 46, 0, 23, chh); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true;
  return t;
}
export const SIGN_CELLS = 6; // 6..11 home signs, 12 visitor sign

// ---------------------------------------------------------------------------------------------- prop geometries
// Built in the fan's rest frame (gameday.js fanGeometry): arms hang from shoulders at (+-0.265, 1.40), hands at
// y = 0.84; part 4 = left arm (+x), part 5 = right arm (-x). Raising the arm (~2.8 rad about x) flips the prop
// up over the head, so things that should read from the front when raised are built upside down facing -z.
function finish(g, { part, slot = 0, cell = 0, cellVar = 0, cloth = null, color = '#ffffff', colorFn = null }) {
  if (g.index) g = g.toNonIndexed();
  const n = g.attributes.position.count, P = g.attributes.position.array;
  const f = (v) => new THREE.Float32BufferAttribute(new Float32Array(n).fill(v), 1);
  g.setAttribute('aPart', f(part)); g.setAttribute('aSlot', f(slot)); g.setAttribute('aCell', f(cell)); g.setAttribute('aCellVar', f(cellVar));
  const cl = new Float32Array(n); if (cloth) for (let i = 0; i < n; i++) cl[i] = cloth(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  g.setAttribute('aCloth', new THREE.Float32BufferAttribute(cl, 1));
  const col = new Float32Array(n * 3), cc = new THREE.Color(color);
  for (let i = 0; i < n; i++) { const c2 = colorFn ? colorFn(i) : cc; col[i * 3] = c2.r; col[i * 3 + 1] = c2.g; col[i * 3 + 2] = c2.b; }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).fill(0.5), 2));
  return g;
}
function merge(list) {
  // tiny non-indexed merge (all inputs share the same attribute set)
  const names = Object.keys(list[0].attributes), out = new THREE.BufferGeometry();
  for (const nm of names) {
    const sz = list[0].attributes[nm].itemSize, total = list.reduce((s, g) => s + g.attributes[nm].count, 0), arr = new Float32Array(total * sz);
    let o = 0; for (const g of list) { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; }
    out.setAttribute(nm, new THREE.Float32BufferAttribute(arr, sz));
  }
  out.computeBoundingSphere(); out.boundingSphere.radius += 3;
  return out;
}
export function propGeometries() {
  const G = {};
  const GOLD = [new THREE.Color('#e3b52c'), new THREE.Color('#cfa23a'), new THREE.Color('#f1cf5a'), new THREE.Color('#141414'), new THREE.Color('#e8e8e8')];
  // pompoms: two shaggy gold puffs (per-vertex jitter breaks the faces into strands)
  {
    const puffs = [];
    let seed = 3; const rr = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const [sx, part] of [[0.265, 4], [-0.265, 5]]) {
      const g = new THREE.IcosahedronGeometry(0.13, 1);
      const P = g.attributes.position.array;
      for (let i = 0; i < P.length; i += 3) { const k = 0.75 + rr() * 0.7; P[i] *= k; P[i + 1] *= k * 0.9; P[i + 2] *= k; }
      g.translate(sx, 0.78, 0.03); g.computeVertexNormals();
      const tri = []; for (let i = 0; i < g.attributes.position.count / 3; i++) { const r = rr(); tri.push(r < 0.68 ? GOLD[Math.floor(rr() * 3)] : r < 0.88 ? GOLD[3] : GOLD[4]); }
      puffs.push(finish(g, { part, slot: 1, colorFn: (i) => tri[Math.floor(i / 3)] }));
    }
    G[1] = merge(puffs);
  }
  // small hand flag on a short stick (right hand)
  {
    const pole = finish(new THREE.BoxGeometry(0.016, 0.62, 0.016).translate(-0.265, 0.84 - 0.27, 0), { part: 5, color: '#2a2a2a' });
    const cl = new THREE.PlaneGeometry(0.44, 0.29, 4, 2).rotateX(Math.PI).translate(-0.265 - 0.225, 0.84 - 0.58 + 0.145, 0);
    const cloth = finish(cl, { part: 5, slot: 6, cell: 1, cellVar: 1, cloth: (x) => Math.max(0.001, -0.265 - x) });
    G[2] = merge([pole, cloth]);
  }
  // big "P" flag on a long pole, both hands up
  {
    const pole = finish(new THREE.CylinderGeometry(0.02, 0.02, 3.1, 6).translate(-0.265, 0.84 - 1.3, 0), { part: 5, color: '#c8ccd0' });
    const cl = new THREE.PlaneGeometry(1.7, 1.1, 10, 5).rotateX(Math.PI).translate(-0.265 - 0.87, 0.84 - 2.82 + 0.55, 0);
    const cloth = finish(cl, { part: 5, slot: 6, cell: 4, cellVar: 1, cloth: (x) => Math.max(0.001, -0.265 - x) });
    G[3] = merge([pole, cloth]);
  }
  // sign board held over the head (both hands); front reads correctly when raised
  {
    const front = finish(new THREE.PlaneGeometry(0.74, 0.47).rotateX(Math.PI).translate(0, 0.84 - 0.29, -0.012), { part: 5, cell: SIGN_CELLS, cellVar: 1 });
    const back = finish(new THREE.PlaneGeometry(0.74, 0.47).translate(0, 0.84 - 0.29, 0.004), { part: 5, color: '#cdbf9e' });
    G[4] = merge([front, back]);
  }
  // phone (right hand) with the flashlight on its back
  {
    const body = finish(new THREE.BoxGeometry(0.075, 0.15, 0.012).translate(-0.265, 0.84 - 0.08, 0.0), { part: 5, color: '#0c0c0e' });
    // the flashlight reads as a glare much bigger than the LED (a small cross of quads so it shows from any side)
    const light = merge([finish(new THREE.PlaneGeometry(0.15, 0.15).rotateY(Math.PI).translate(-0.255, 0.84 - 0.13, -0.012), { part: 5, slot: 7, color: '#ffffff' }),
      finish(new THREE.PlaneGeometry(0.15, 0.15).rotateY(Math.PI / 2).translate(-0.255, 0.84 - 0.13, -0.012), { part: 5, slot: 7, color: '#ffffff' })]);
    const scr = finish(new THREE.PlaneGeometry(0.065, 0.13).translate(-0.265, 0.84 - 0.08, 0.0065), { part: 5, slot: 8, color: '#7fa8d8' });
    G[5] = merge([body, light, scr]);
  }
  return G;
}

// GLSL for props: rest-frame flutter before fanPose, phone visibility/glow after it, atlas cell selection
export const PROP_GLSL = /* glsl */`
attribute float aCloth; attribute float aCell; attribute float aCellVar;
varying float vGlow;
vec3 propRest(vec3 p) {
  if (aCloth > 0.0) {
    float r1 = fract(iFan.x * 17.31 + 0.13);
    float ph = aCloth * 4.2 - uTime * (5.0 + 2.5 * r1) + r1 * 6.283;
    p.z += sin(ph) * 0.12 * aCloth + sin(ph * 1.7 + 1.3) * 0.03 * aCloth;
    p.x += (1.0 - cos(ph)) * 0.025 * aCloth;
  }
  return p;
}
void propPost(inout vec3 p) {
  vGlow = 0.0;
  if (iFan2.x > 4.5) {
    if (fanPhone < 0.5) p = vec3(0.0);
    else if (aSlot > 6.5 && aSlot < 7.5) { if (uNightF < 0.25) p = vec3(0.0); else vGlow = uNightF * (3.0 + 1.2 * sin(uTime * 2.3 + iFan.x * 40.0)); }
    else if (aSlot > 7.5) vGlow = 0.25 + 0.35 * uNightF;
  }
}
`;
export const PROP_UV = /* glsl */`
#ifdef USE_MAP
  { float cell_ = aCell + aCellVar * floor(iFan2.z + 0.5); vMapUv = (vec2(mod(cell_, 4.0), floor(cell_ / 4.0)) + 0.03 + uv * 0.94) * 0.25; }
#endif
`;
export function createPropMaterial(U, FAN_GLSL, atlas) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'gameday-props-v1';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + FAN_GLSL + PROP_GLSL)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n' + PROP_UV)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 fP_ = propRest(position); fanPose(fP_, objectNormal); propPost(fP_);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = fP_;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNightF; varying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uNightF * 0.4 + vec3(1.0, 0.96, 0.88) * vGlow * 3.0;');
  };
  return m;
}

// ---------------------------------------------------------------------------------------------- field flags
// Local frame: pole along +y from the runner's hands, cloth trailing behind (-z). Per instance: iFlag = (cell, flutter, 0, 0).
export function createFieldFlags(U, atlas, n) {
  const pole = new THREE.CylinderGeometry(0.025, 0.025, 3.6, 6).translate(0, 1.8, 0);
  const cloth = new THREE.PlaneGeometry(2.5, 1.6, 14, 6).rotateY(-Math.PI / 2).translate(0, 2.75, -1.28);
  const prep = (g, isCloth) => { g = g.index ? g.toNonIndexed() : g; const k = g.attributes.position.count; g.setAttribute('aCl', new THREE.Float32BufferAttribute(new Float32Array(k).map((_, i) => (isCloth ? Math.max(0, -g.attributes.position.array[i * 3 + 2]) : -1)), 1)); return g; };
  const a = prep(pole, false), b = prep(cloth, true);
  const geo = new THREE.BufferGeometry();
  for (const nm of ['position', 'normal', 'uv', 'aCl']) {
    const sz = a.attributes[nm].itemSize, arr = new Float32Array((a.attributes[nm].count + b.attributes[nm].count) * sz);
    arr.set(a.attributes[nm].array, 0); arr.set(b.attributes[nm].array, a.attributes[nm].array.length);
    geo.setAttribute(nm, new THREE.Float32BufferAttribute(arr, sz));
  }
  const flag = new Float32Array(n * 4); const attr = new THREE.InstancedBufferAttribute(flag, 4); attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iFlag', attr);
  const mat = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.75, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => 'gameday-fieldflag-v1';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uNightF; attribute float aCl; attribute vec4 iFlag;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_MAP
          if (aCl < 0.0) vMapUv = vec2(0.12); else { float c_ = iFlag.x; vMapUv = (vec2(mod(c_, 4.0), floor(c_ / 4.0)) + 0.03 + vec2(1.0 - uv.x, uv.y) * 0.94) * 0.25; }
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (aCl >= 0.0) { float ph = aCl * 2.6 - uTime * (6.0 + 4.0 * iFlag.y) + iFlag.z;
          transformed.x += sin(ph) * (0.12 + 0.22 * iFlag.y) * aCl * 0.6; transformed.y -= (1.0 - iFlag.y) * aCl * aCl * 0.12; transformed.z += (1.0 - iFlag.y) * aCl * 0.25; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNightF;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uNightF * 0.45;');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.name = 'gamedayFieldFlags';
  return { mesh, flag, attr };
}

// ---------------------------------------------------------------------------------------------- TD pyro / confetti / steam
// emitters (field frame): gold smoke + spark gerbs at both corners of the north end zone, confetti over the student
// section, steam from the Special's stack. uBurst = seconds since the last touchdown (large = idle); uSteam likewise.
export function createPyro(U, { ezX, side, stuX, stack }) {
  const NS = 220, NG = 360, NC = 520, NT = 60, N = NS + NG + NC + NT;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N * 4);
  let s = 77; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  let i = 0;
  const put = (x, y, z, type) => { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; seed[i * 4] = r(); seed[i * 4 + 1] = r(); seed[i * 4 + 2] = r(); seed[i * 4 + 3] = type; i++; };
  for (let k = 0; k < NS; k++) put(ezX, 0.3, (k % 2 ? 1 : -1) * side, 0);
  for (let k = 0; k < NG; k++) put(ezX + (k % 4 < 2 ? -3 : 3), 0.2, (k % 2 ? 1 : -1) * (side - 0.5), 1);
  for (let k = 0; k < NC; k++) { const a = (r() - 0.5) * 2.0, rr = 36 + r() * 20; put(stuX + Math.cos(a) * rr, 11 + r() * 10, Math.sin(a) * rr, 2); }
  for (let k = 0; k < NT; k++) put(stack.x, stack.y, stack.z, 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(ezX + 10, 10, 0), 90);
  const uniforms = { uTime: U.uTime, uNightF: U.uNightF, uBurst: { value: 999 }, uSteam: { value: 999 }, uScale: { value: 500 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 aSeed; uniform float uTime; uniform float uBurst; uniform float uSteam; uniform float uScale; uniform float uNightF;
      varying vec4 vC; varying float vSoft;
      void main() {
        vec3 p = position; float type = aSeed.w, r1 = aSeed.x, r2 = aSeed.y, r3 = aSeed.z;
        float size = 0.0; vC = vec4(0.0); vSoft = 1.0;
        if (type < 0.5) {                       // gold smoke cannon: a jet then a drifting, growing cloud
          float t = uBurst - r1 * 1.2;
          if (t > 0.0 && t < 7.0) {
            float up = 9.0 * (1.0 - exp(-t * 1.6)) * (0.6 + 0.5 * r2);
            p += vec3((r2 - 0.5) * (1.0 + 1.6 * t), up + t * 0.6, (r3 - 0.5) * (1.0 + 1.6 * t) - sign(p.z) * t * 0.5);
            size = 1.4 + 1.3 * t; float a = smoothstep(0.0, 0.3, t) * (1.0 - t / 7.0);
            vC = vec4(mix(vec3(0.95, 0.75, 0.3), vec3(0.75, 0.7, 0.62), t / 7.0) * (0.55 + 0.45 * (1.0 - uNightF)), 0.42 * a);
          }
        } else if (type < 1.5) {                // spark gerb: a fountain of hot sparks
          float t0 = uBurst; float life = 1.3;
          float t = mod(t0 + r1 * life, life);
          if (t0 > 0.0 && t0 - t >= 0.0 && t0 - t < 3.0) {
            float an = r2 * 6.2831, sp = 0.35 * r3;
            vec3 v = vec3(cos(an) * sp, 1.0, sin(an) * sp) * (11.0 + 4.0 * r1);
            p += v * t + vec3(0.0, -4.9 * t * t, 0.0);
            size = 0.22; vSoft = 0.0;
            vC = vec4(vec3(4.0, 2.6, 0.9) * (1.0 - t / life), 1.0);
          }
        } else if (type < 2.5) {                // confetti over the student section
          float t = uBurst - 0.8 - r1 * 2.0;
          if (t > 0.0 && t < 11.0) {
            p.y += 5.0 * (1.0 - exp(-t * 3.0)) - 1.3 * t;
            p.x += sin(t * (2.0 + r2 * 3.0) + r3 * 6.0) * 0.6 + t * 0.4; p.z += cos(t * (1.5 + r3 * 2.0) + r2 * 6.0) * 0.6;
            size = 0.16 * (0.6 + 0.4 * abs(sin(t * 7.0 + r1 * 20.0))); vSoft = 0.0;
            vec3 col = r2 < 0.55 ? vec3(0.95, 0.72, 0.18) : r2 < 0.8 ? vec3(0.03) : vec3(0.95);
            vC = vec4(col * (0.7 + 0.5 * uNightF), 1.0 - smoothstep(9.0, 11.0, t));
          }
        } else {                                // steam from the Boilermaker Special
          float t = mod(uSteam + r1 * 2.5, 2.5);
          if (uSteam > 0.0 && uSteam < 6.0 && t < uSteam) {
            p += vec3((r2 - 0.5) * 0.6 * t, 2.2 * t + 0.6 * t * (1.0 - t / 2.5), (r3 - 0.5) * 0.6 * t);
            size = 0.6 + 1.4 * t; vC = vec4(vec3(0.92) * (0.5 + 0.5 * (1.0 - uNightF)), 0.5 * (1.0 - t / 2.5));
          }
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size > 0.0 ? clamp(size * uScale / max(0.5, -mv.z), 1.0, 256.0) : 0.0;
        if (size <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec4 vC; varying float vSoft;
      void main() {
        vec2 q = gl_PointCoord - 0.5; float d = length(q);
        float a = vSoft > 0.5 ? smoothstep(0.5, 0.1, d) : step(d, 0.5);
        if (a < 0.01) discard;
        gl_FragColor = vec4(vC.rgb, vC.a * a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'gamedayPyro'; points.frustumCulled = false; points.renderOrder = 3;
  return { points, uniforms };
}
