// Gadgets: jetpack, hang glider, skateboard and speed lines.
// Purdue black & old gold (#CFB991) with Rush (#DAAA00) accents.
//
// createGadgets(ctx) -> {
//   jetpack:    { group, setThrust(t 0..1), update(dt, env) }   origin = back mount point (root space ~ (0, 1.18, -0.2))
//   glider:     { group, setOpen(o 0..1), setBank(b -1..1), update(dt, env) }  origin = control-bar grip (root ~ (0, 1.55, 0.15))
//   board:      { group, update(dt, env, speed m/s, pop 0..1) }   origin = ground under the feet, long axis = local x
//                                                                 (player.js turns it so the nose points along the rider's +z)
//   bike, scooter, skateFx: see rides.js
//   speedLines: { object, setAmount(a 0..1), update(dt, env, camera) }  lead adds object to the scene
// }
// Character root convention: feet at y=0, faces +z, shoulders ~1.45, back of torso ~z=-0.18.
// All groups start hidden; the lead toggles group.visible. Updates do not allocate.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createRides } from './rides.js';

const GOLD = 0xcfb991, RUSH = 0xdaaa00, INK = 0x131315;

// ------------------------------------------------------------------ helpers (build time)
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

function xf(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _q.setFromEuler(_e.set(rx, ry, rz));
  return g.applyMatrix4(_m.compose(_p.set(x, y, z), _q, _sc.set(sx, sy, sz)));
}
function paint(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function tag(g, name, values) { // constant per-vertex custom attribute
  const n = g.attributes.position.count, k = values.length, a = new Float32Array(n * k);
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) a[i * k + j] = values[j];
  g.setAttribute(name, new THREE.BufferAttribute(a, k));
  return g;
}
function merge(geos, extra = []) {
  const keep = new Set(['position', 'normal', 'uv', 'color', ...extra]);
  const nonIdx = geos.some((g) => !g.index);
  const color = geos.some((g) => g.attributes.color);
  const list = geos.map((g0) => {
    const g = nonIdx && g0.index ? g0.toNonIndexed() : g0;
    for (const k of Object.keys(g.attributes)) if (!keep.has(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (color && !g.attributes.color) paint(g, 0xffffff);
    g.morphAttributes = {};
    return g;
  });
  const m = mergeGeometries(list, false);
  if (!m) throw new Error('gadgets: mergeGeometries failed');
  return m;
}
// cylinder from a to b (radius r0 at a, r1 at b)
function tube(ax, ay, az, bx, by, bz, r0, r1 = r0, seg = 10, open = true) {
  const d = new THREE.Vector3(bx - ax, by - ay, bz - az), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, open);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()));
  return g.translate(ax, ay, az);
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function canvasTex(c, ctx, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = ctx.quality?.anisotropy || 4;
  return t;
}
function grid(nu, nv, flip) { // (nu+1) x (nv+1) vertices, row-major in u
  const idx = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, d = a + nu + 1, e = d + 1;
    if (flip) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d);
  }
  return idx;
}
function rawGeo(pos, uv, idx, extra) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (extra) for (const k in extra) g.setAttribute(k, new THREE.Float32BufferAttribute(extra[k].a, extra[k].n));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// allocation-free xorshift PRNG for per-frame code (V8's Math.random() creates garbage)
const RNG = new Uint32Array([0x9e3779b9]);
function rnd() { let x = RNG[0]; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; RNG[0] = x; return RNG[0] / 4294967296; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Purdue-style slanted block "P" (unit height), shared by the 3D emblem and canvas graphics
const P_OUT = [[0, 0], [0.36, 0], [0.36, 0.33], [0.64, 0.33], [0.84, 0.5], [0.84, 0.84], [0.68, 1], [0, 1]];
const P_IN = [[0.36, 0.55], [0.58, 0.55], [0.62, 0.6], [0.62, 0.74], [0.58, 0.78], [0.36, 0.78]];
const pX = (x, y) => x + 0.2 * y - 0.52, pY = (y) => y - 0.5;
function pShape(h) {
  const s = new THREE.Shape(P_OUT.map(([x, y]) => new THREE.Vector2(pX(x, y) * h, pY(y) * h)));
  s.holes.push(new THREE.Path(P_IN.map(([x, y]) => new THREE.Vector2(pX(x, y) * h, pY(y) * h))));
  return s;
}
function drawP(g, cx, cy, h, sx = 1) { // canvas (y down); sx=-1 mirrors
  g.beginPath();
  for (const poly of [P_OUT, P_IN]) {
    poly.forEach(([x, y], i) => { const X = cx + sx * pX(x, y) * h, Y = cy - pY(y) * h; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); });
    g.closePath();
  }
  g.fill('evenodd');
}

// shared GLSL value noise
const NOISE = `
float gHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y); }`;

// ================================================================== JETPACK
function buildJetpack(ctx, hi) {
  const group = new THREE.Group();
  group.name = 'gadget-jetpack';
  group.visible = false;
  const uTime = ctx.uniforms.uTime;
  const TX = 0.145, TZ = -0.16;                 // thruster axis
  const NOZ_Y = -0.268;                         // nozzle exit plane
  const s1 = hi ? 1 : 0.6;
  const rs = (n) => Math.max(6, Math.round(n * s1));

  // --- shell texture: panel lines, rivets, vents (also used as bump map)
  const pc = makeCanvas(256, 256), g = pc.getContext('2d');
  g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#4a4a4a'; g.lineWidth = 3;
  g.strokeRect(18, 18, 220, 220);
  g.beginPath(); g.moveTo(18, 112); g.lineTo(238, 112); g.moveTo(128, 18); g.lineTo(128, 112); g.stroke();
  g.fillStyle = '#3a3a3a';
  for (let i = 0; i < 5; i++) g.fillRect(70, 150 + i * 14, 116, 6);
  for (const [x, y] of [[30, 30], [226, 30], [30, 226], [226, 226], [30, 128], [226, 128], [128, 226]]) {
    g.fillStyle = '#5a5a5a'; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x - 1, y - 1, 4, 0, Math.PI * 2); g.fill();
  }
  const shellTex = canvasTex(pc, ctx);

  const M = {
    shell: new THREE.MeshStandardMaterial({ color: 0x1b1b1e, roughness: 0.36, metalness: 0.4, map: shellTex, bumpMap: shellTex, bumpScale: 2 }),
    gold: new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.28, metalness: 1 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x7c8087, roughness: 0.32, metalness: 1, side: THREE.DoubleSide }),
    strap: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.88, metalness: 0 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x2a2522, roughness: 0.45, metalness: 0.6, emissive: 0xff7a1e, emissiveIntensity: 0.35, side: THREE.DoubleSide }),
  };

  // --- shell (black)
  const shell = merge([
    new RoundedBoxGeometry(0.32, 0.44, 0.12, hi ? 2 : 1, 0.035).translate(0, -0.01, -0.075),
    new RoundedBoxGeometry(0.15, 0.3, 0.05, hi ? 2 : 1, 0.018).translate(0, 0.025, -0.15),   // centre spine
    new RoundedBoxGeometry(0.2, 0.07, 0.05, 1, 0.015).translate(0, -0.2, -0.13),            // lower intake housing
  ]);

  // --- steel: thrusters, domes, bells, brackets, rivets, handle
  const bellProf = [[0.042, -0.18], [0.047, -0.205], [0.055, -0.235], [0.064, -0.262], [0.068, NOZ_Y], [0.0715, -0.262],
    [0.067, -0.236], [0.059, -0.206], [0.053, -0.178], [0.054, -0.15]].map(([r, y]) => new THREE.Vector2(r, y));
  const steelParts = [];
  for (const sx of [-1, 1]) {
    const x = sx * TX;
    steelParts.push(new THREE.CylinderGeometry(0.058, 0.058, 0.3, rs(20), 1, true).translate(x, 0, TZ));
    steelParts.push(new THREE.SphereGeometry(0.058, rs(20), rs(6), 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1).translate(x, 0.15, TZ));
    steelParts.push(new THREE.CylinderGeometry(0.06, 0.06, 0.012, rs(20), 1, true).translate(x, -0.15, TZ)); // collar
    steelParts.push(new THREE.LatheGeometry(bellProf, rs(20)).translate(x, 0, TZ));
    for (const y of [0.09, -0.1]) steelParts.push(new RoundedBoxGeometry(0.07, 0.03, 0.05, 1, 0.008).translate(sx * 0.11, y, -0.13));
    // rivets on brackets and spine
    for (const y of [0.09, -0.1]) for (const dx of [-0.018, 0.018]) steelParts.push(new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 6).rotateX(Math.PI / 2).translate(sx * 0.11 + dx, y, -0.157));
    for (const y of [0.15, 0.06, -0.03, -0.1]) steelParts.push(new THREE.CylinderGeometry(0.005, 0.005, 0.006, 6).rotateX(Math.PI / 2).translate(sx * 0.058, y, -0.176));
  }
  steelParts.push(new THREE.TorusGeometry(0.05, 0.009, rs(6), rs(14), Math.PI).translate(0, 0.21, -0.08)); // carry handle
  const steel = merge(steelParts);

  // --- gold: thruster bands, nozzle rings, P emblem, buckles, status bezel
  const goldParts = [];
  for (const sx of [-1, 1]) {
    for (const y of [0.115, -0.115]) goldParts.push(new THREE.TorusGeometry(0.0595, 0.0055, 4, rs(16)).rotateX(Math.PI / 2).translate(sx * TX, y, TZ));
    goldParts.push(new THREE.TorusGeometry(0.0545, 0.004, 3, rs(16)).rotateX(Math.PI / 2).translate(sx * TX, -0.152, TZ));
  }
  const emblem = new THREE.ExtrudeGeometry(pShape(0.11), { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0018, bevelSegments: 1, curveSegments: 1 });
  goldParts.push(emblem.rotateY(Math.PI).translate(0, 0.07, -0.174));
  goldParts.push(new RoundedBoxGeometry(0.11, 0.008, 0.008, 1, 0.003).translate(0, -0.06, -0.177)); // underline bar
  goldParts.push(new RoundedBoxGeometry(0.05, 0.04, 0.014, 1, 0.005).translate(0, -0.2, 0.338));    // belt buckle
  goldParts.push(new RoundedBoxGeometry(0.04, 0.03, 0.012, 1, 0.004).translate(0, 0.12, 0.363));    // chest buckle
  for (const sx of [-1, 1]) goldParts.push(new RoundedBoxGeometry(0.04, 0.012, 0.012, 1, 0.004).translate(sx * 0.116, 0.08, 0.352)); // strap sliders
  const gold = merge(goldParts);

  // --- straps (outward direction measured from an assumed torso axis at local z=0.17)
  function strap(points, width, thick, closed, seg) {
    const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
    const ring = closed ? seg : seg + 1, pos = [], nor = [], uv = [], idx = [];
    const P = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < ring; i++) {
      const t = i / seg;
      curve.getPointAt(t, P); curve.getTangentAt(t, T);
      N.set(closed ? P.x : 0, P.y - Math.min(P.y, 0.2), P.z - (closed ? 0.15 : 0.17));
      N.addScaledVector(T, -N.dot(T)).normalize();
      B.crossVectors(T, N).normalize();
      for (const [sb, sn] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
        pos.push(P.x + B.x * sb * width / 2 + N.x * sn * thick / 2, P.y + B.y * sb * width / 2 + N.y * sn * thick / 2, P.z + B.z * sb * width / 2 + N.z * sn * thick / 2);
        n.copy(B).multiplyScalar(sb * 0.4).addScaledVector(N, sn).normalize();
        nor.push(n.x, n.y, n.z); uv.push(t * 6, (sb + 1) / 2);
      }
    }
    for (let i = 0; i < seg; i++) {
      const i0 = i * 4, i1 = ((i + 1) % ring) * 4;
      for (let k = 0; k < 4; k++) { const a = i0 + k, b = i0 + ((k + 1) % 4), c = i1 + ((k + 1) % 4), d = i1 + k; idx.push(a, b, d, b, c, d); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    return geo;
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const strapParts = [];
  const sseg = hi ? 26 : 14;
  for (const sx of [-1, 1]) {
    strapParts.push(strap([V(sx * 0.09, 0.19, -0.02), V(sx * 0.1, 0.295, 0.03), V(sx * 0.115, 0.345, 0.14), V(sx * 0.118, 0.275, 0.305),
      V(sx * 0.118, 0.08, 0.352), V(sx * 0.128, -0.12, 0.332)], 0.048, 0.008, false, sseg));
  }
  const belt = []; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; belt.push(V(Math.sin(a) * 0.212, -0.2, 0.155 + Math.cos(a) * 0.178)); }
  strapParts.push(strap(belt, 0.055, 0.008, true, hi ? 32 : 20));
  strapParts.push(strap([V(-0.118, 0.12, 0.35), V(0, 0.12, 0.362), V(0.118, 0.12, 0.35)], 0.026, 0.006, false, 6));
  const straps = merge(strapParts);

  // --- nozzle interiors (emissive): inner lining, throat plate, inner cones, status LED
  const glowParts = [];
  const lining = [[0.04, -0.185], [0.045, -0.207], [0.053, -0.236], [0.061, -0.262]].map(([r, y]) => new THREE.Vector2(r, y));
  for (const sx of [-1, 1]) {
    glowParts.push(new THREE.LatheGeometry(lining, rs(16)).translate(sx * TX, 0, TZ));
    glowParts.push(new THREE.CircleGeometry(0.042, rs(16)).rotateX(Math.PI / 2).translate(sx * TX, -0.183, TZ));
    glowParts.push(new THREE.ConeGeometry(0.026, 0.075, rs(14), 1, true).rotateX(Math.PI).translate(sx * TX, -0.225, TZ)); // tip points down
  }
  glowParts.push(new THREE.SphereGeometry(0.008, 8, 6).scale(1, 1, 0.5).translate(0, 0.165, -0.176));
  const glowGeo = merge(glowParts);

  const meshes = {};
  for (const [k, geo, mat, cast] of [['shell', shell, M.shell, true], ['steel', steel, M.steel, true], ['gold', gold, M.gold, true], ['straps', straps, M.strap, true], ['glow', glowGeo, M.glow, false]]) {
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = cast; mesh.receiveShadow = k !== 'glow';
    mesh.name = 'jetpack-' + k; group.add(mesh); meshes[k] = mesh;
  }

  // --- flames: three nested lathe cones per nozzle (outer flame, white-blue core with shock diamonds, faint halo)
  const R = hi ? 12 : 8, RAD = hi ? 12 : 9;
  const prof = [];
  for (let i = 0; i <= R; i++) {
    const t = 1 - i / R;
    const r = Math.max(0.002, (1 + 0.38 * Math.sin(Math.min(t / 0.3, 1) * Math.PI / 2)) * Math.pow(1 - t, 0.62));
    prof.push(new THREE.Vector2(r, -t));
  }
  const flameParts = [];
  for (let n = 0; n < 2; n++) for (let layer = 0; layer < 3; layer++) {
    const r0 = layer === 0 ? 0.05 : layer === 1 ? 0.028 : 0.082;
    const fg = new THREE.LatheGeometry(prof, layer === 2 ? Math.max(8, RAD - 2) : RAD).scale(r0, 1, r0);
    const pa = fg.attributes.position, info = new Float32Array(pa.count * 3);
    for (let i = 0; i < pa.count; i++) { info[i * 3] = -pa.getY(i); info[i * 3 + 1] = layer; info[i * 3 + 2] = n; }
    fg.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
    tag(fg, 'aOff', [(n ? 1 : -1) * TX, NOZ_Y + 0.025, TZ]);
    flameParts.push(fg);
  }
  const fU = { uTime, uThrust: { value: 0 }, uLen: { value: 0.3 }, uBoost: { value: 0 } };
  const flameMat = new THREE.ShaderMaterial({
    // premultiplied: mostly additive glow, but each layer also dims what is behind it a little so the colours
    // (blue root, gold body, mach rings) still read against a bright daytime sky instead of washing out to white
    uniforms: fU, transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `
      uniform float uTime, uThrust, uLen, uBoost;
      attribute vec3 aInfo; attribute vec3 aOff;
      varying float vT, vLayer, vFres, vSeed, vAng;
      void main(){
        float t = aInfo.x, layer = aInfo.y, seed = aInfo.z;
        float flick = 1.0 + 0.08 * sin(uTime * 41.0 + seed * 7.0) + 0.05 * sin(uTime * 67.0 + seed * 3.0) + 0.035 * sin(uTime * 113.0 + seed);
        float L = uLen * flick * (layer < 0.5 ? 1.0 : layer < 1.5 ? 0.64 : 0.74);
        vec3 p = position;
        p.y *= L;
        float w = mix(0.75, 1.1, uThrust) * (1.0 + 0.12 * uBoost);
        if (layer > 0.5 && layer < 1.5) {               // core pinches at the shock-diamond nodes
          float dm = 0.5 + 0.5 * cos(t * 21.99);
          w *= 1.0 - 0.34 * uThrust * (1.0 - dm) * (1.0 - t);
        }
        p.xz *= w * (1.0 + 0.12 * sin(uTime * 53.0 + t * 9.0 + seed * 5.0) * t);
        p.x += sin(uTime * 23.0 + t * 6.0 + seed * 11.0) * 0.014 * t * L;
        p.z += cos(uTime * 19.0 + t * 5.0 + seed * 13.0) * 0.014 * t * L;
        vec4 mv = modelViewMatrix * vec4(p + aOff, 1.0);
        vec3 n = normalize(normalMatrix * normalize(vec3(normal.x, normal.y / max(L, 0.05), normal.z)));
        vFres = abs(dot(n, normalize(-mv.xyz)));
        vT = t; vLayer = layer; vSeed = seed; vAng = atan(position.z, position.x);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uTime, uThrust, uBoost;
      varying float vT, vLayer, vFres, vSeed, vAng;
      ${NOISE}
      void main(){
        float t = vT;
        vec2 q = vec2(vAng * 1.6 + vSeed * 10.0, t * 5.0 - uTime * (14.0 + 8.0 * uBoost));
        float n = gNoise(q) * 0.6 + gNoise(q * 2.3 + 7.0) * 0.4;
        float body = (1.0 - smoothstep(0.45, 1.0, t + (n - 0.5) * 0.6)) * smoothstep(0.0, 0.04, t + 0.02);
        vec3 col; float a, I;
        if (vLayer < 0.5) {                               // outer flame: blue root -> gold -> orange -> red tips
          col = mix(vec3(0.6, 0.78, 1.15), vec3(1.0, 0.74, 0.32), smoothstep(0.0, 0.26, t));
          col = mix(col, vec3(1.0, 0.42, 0.08), smoothstep(0.3, 0.7, t));
          col = mix(col, vec3(0.7, 0.12, 0.03), smoothstep(0.7, 1.0, t));
          a = body * pow(vFres, 1.4);
          I = mix(0.5, 0.95, uThrust) * (1.0 + 0.2 * uBoost);
        } else if (vLayer < 1.5) {                        // white-blue core with mach rings
          col = mix(vec3(0.85, 0.94, 1.15), vec3(1.0, 0.86, 0.56), smoothstep(0.25, 1.0, t));
          float dm = smoothstep(0.55, 1.0, 0.5 + 0.5 * cos(t * 21.99));
          a = body * pow(vFres, 2.0) * mix(1.0, 0.12 + 2.1 * dm, uThrust * (1.0 - 0.4 * t));
          I = mix(0.7, 1.45, uThrust) * (1.0 + 0.3 * uBoost);
        } else {                                          // soft heat halo
          col = mix(vec3(0.55, 0.65, 1.0), vec3(1.0, 0.5, 0.16), smoothstep(0.0, 0.35, t));
          a = body * vFres * 0.22;
          I = mix(0.3, 0.7, uThrust) * (1.0 + 0.4 * uBoost);
        }
        I *= 0.7 + 0.6 * n;
        gl_FragColor = vec4(col * a * I, clamp(a * 0.45, 0.0, 0.6));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const flames = new THREE.Mesh(merge(flameParts, ['aInfo', 'aOff']), flameMat);
  flames.name = 'jetpack-flames'; flames.frustumCulled = false; flames.visible = false; flames.renderOrder = 6;
  group.add(flames);

  // --- heat glow sprites (bloom picks them up)
  const gc = makeCanvas(128, 128), gg = gc.getContext('2d');
  const grad = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.18, 'rgba(230,240,255,0.9)'); grad.addColorStop(0.32, 'rgba(255,214,150,0.7)');
  grad.addColorStop(0.6, 'rgba(255,140,40,0.24)'); grad.addColorStop(1, 'rgba(255,90,0,0)');
  gg.fillStyle = grad; gg.fillRect(0, 0, 128, 128);
  const glowTex = canvasTex(gc, ctx);
  const sprites = [];
  for (const sx of [-1, 1]) {
    const sm = new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(1.5, 0.9, 0.45), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.2 });
    const sp = new THREE.Sprite(sm); sp.position.set(sx * TX, NOZ_Y - 0.03, TZ); sp.renderOrder = 7;
    group.add(sp); sprites.push(sp);
  }
  // One small flickering light, high quality only. It stays in the scene permanently (intensity 0 when idle),
  // so equipping / hiding the jetpack never changes the light count (which would recompile every shader).
  let light = null;
  if (ctx.quality?.detail === 'high' && ctx.scene) {
    light = ctx.reservedLights?.jet || new THREE.PointLight(0xff9a48, 0, 6, 2);
    light.castShadow = false; light.name = 'jetpack-light';
    ctx.scene.add(light);
  }

  // --- world-space particles: ember sparks (additive), smoke and ground dust (premultiplied), one draw call
  const PN = hi ? 360 : 180;
  const pPos = new Float32Array(PN * 3), pDat = new Float32Array(PN * 4), pVel = new Float32Array(PN * 3);
  const pAge = new Float32Array(PN), pLife = new Float32Array(PN), pFloor = new Float32Array(PN);
  for (let i = 0; i < PN; i++) pDat[i * 4] = 1;
  const pGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage);
  const datAttr = new THREE.BufferAttribute(pDat, 4).setUsage(THREE.DynamicDrawUsage);
  pGeo.setAttribute('position', posAttr); pGeo.setAttribute('aData', datAttr);
  const pU = { uNight: ctx.uniforms.uNight, uViewH: { value: 720 } };
  const pMat = new THREE.ShaderMaterial({
    uniforms: pU, transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `
      uniform float uViewH;
      attribute vec4 aData;            // life 0..1, type (0 spark / 1 smoke / 2 dust), size (m), seed
      varying vec4 vData;
      void main(){
        vData = aData;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float life = aData.x;
        float size = aData.z * (aData.y > 1.5 ? mix(0.6, 3.4, sqrt(life)) : aData.y > 0.5 ? mix(0.5, 3.0, sqrt(life)) : (1.0 - 0.6 * life));
        gl_PointSize = life >= 1.0 ? 0.0 : clamp(size * uViewH * 0.5 * projectionMatrix[1][1] / max(0.1, -mv.z), 0.0, 240.0);
        gl_Position = life >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uNight;
      varying vec4 vData;
      ${NOISE}
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float life = vData.x;
        if (vData.y < 0.5) {
          float a = pow(1.0 - d, 2.0) * (1.0 - life);
          vec3 col = mix(vec3(1.0, 0.8, 0.45), vec3(1.0, 0.3, 0.04), smoothstep(0.0, 0.5, life)) * mix(2.8, 0.9, life);
          gl_FragColor = vec4(col * a, 0.0);                 // additive embers
        } else {
          float dust = step(1.5, vData.y);
          float n = gNoise(c * 4.0 + vData.w * 17.0 + life * 1.5);
          float a = (1.0 - smoothstep(0.15, 1.0, d)) * (0.45 + 0.55 * n) * smoothstep(0.0, 0.06, life) * pow(1.0 - life, mix(1.5, 1.2, dust)) * mix(0.5, 0.7, dust);
          vec3 base = mix(mix(vec3(0.42, 0.42, 0.44), vec3(0.56, 0.49, 0.39), dust), vec3(0.04, 0.045, 0.06), uNight);
          vec3 col = base + vec3(0.9, 0.35, 0.08) * (1.0 - smoothstep(0.0, 0.15, life)) * (1.0 - dust);
          gl_FragColor = vec4(col * a, a);                   // premultiplied "over"
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.name = 'jetpack-trail'; points.frustumCulled = false; points.visible = false; points.renderOrder = 5;
  ctx.scene?.add(points);

  // --- state
  const NOZ = [new THREE.Vector3(-TX, NOZ_Y, TZ), new THREE.Vector3(TX, NOZ_Y, TZ)];
  const prev = [new THREE.Vector3(), new THREE.Vector3()];
  const cur = new THREE.Vector3(), dir = new THREE.Vector3(), nv = new THREE.Vector3(), mid = new THREE.Vector3(), vh = new THREE.Vector2();
  // hot scalar state lives in typed arrays (closure doubles would be boxed = per-frame garbage)
  // 0 thrustT, 1 thrust, 2 time, 3 floorY, 4 floorTimer, 5 flame length, 6 boost, 7 previous thrust, 8 boostT, 9 dustAcc, 10 dust power
  const J = new Float64Array(11);
  const sparkAcc = new Float64Array(2), smokeAcc = new Float64Array(2);
  let havePrev = false, head = 0, alive = 0;

  function slot() { const i = head; head = (head + 1) % PN; if (pDat[i * 4] >= 1) alive++; return i; }
  function spawn(type, n) { // doubles via J[] and rnd(): boxed double args and Math.random() both allocate in V8
    const f = rnd(), flameLen = J[5];
    const i = slot();
    const along = type ? flameLen * (0.75 + rnd() * 0.4) : flameLen * rnd() * 0.3;
    const j = i * 3;
    pPos[j] = prev[n].x + (cur.x - prev[n].x) * f + dir.x * along + (rnd() - 0.5) * 0.03;
    pPos[j + 1] = prev[n].y + (cur.y - prev[n].y) * f + dir.y * along + (rnd() - 0.5) * 0.03;
    pPos[j + 2] = prev[n].z + (cur.z - prev[n].z) * f + dir.z * along + (rnd() - 0.5) * 0.03;
    const sp = type ? 2.2 + rnd() * 2 : (6 + rnd() * 7) * (0.6 + 0.4 * J[1]) * (1 + 0.3 * J[6]);
    const spread = type ? 0.9 : 2.0, inh = type ? 0.1 : 0.15;
    pVel[j] = dir.x * sp + (rnd() - 0.5) * spread + nv.x * inh;
    pVel[j + 1] = dir.y * sp + (rnd() - 0.5) * spread + nv.y * inh;
    pVel[j + 2] = dir.z * sp + (rnd() - 0.5) * spread + nv.z * inh;
    pAge[i] = 0; pLife[i] = type ? 1.1 + rnd() * 0.9 : 0.35 + rnd() * 0.6;
    pFloor[i] = J[3];
    pDat[i * 4] = 0; pDat[i * 4 + 1] = type; pDat[i * 4 + 2] = type ? 0.17 + rnd() * 0.12 : 0.02 + rnd() * (rnd() < 0.15 ? 0.05 : 0.022); pDat[i * 4 + 3] = rnd();
  }
  function spawnDust(k, total) { // radial ground ring under the nozzles
    const i = slot(), j = i * 3;
    const a = total > 0 ? (k / total) * Math.PI * 2 + rnd() * 0.25 : rnd() * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a), r = 0.25 + rnd() * 0.3;
    pPos[j] = mid.x + ca * r; pPos[j + 1] = J[3] + 0.08; pPos[j + 2] = mid.z + sa * r;
    const sp = (4.0 + rnd() * 3.5) * J[10];
    pVel[j] = ca * sp; pVel[j + 1] = 0.3 + rnd() * 0.9; pVel[j + 2] = sa * sp;
    pAge[i] = 0; pLife[i] = 0.8 + rnd() * 0.7; pFloor[i] = J[3];
    pDat[i * 4] = 0; pDat[i * 4 + 1] = 2; pDat[i * 4 + 2] = 0.34 + rnd() * 0.24; pDat[i * 4 + 3] = rnd();
  }

  function simulate(dt) {
    if (alive <= 0) { alive = 0; if (points.visible) points.visible = false; return; }
    dt = Math.min(dt, 0.1);
    points.visible = true;
    const dSpark = Math.exp(-1.4 * dt), dSmoke = Math.exp(-2.6 * dt), dDust = Math.exp(-2.4 * dt);
    let live = 0;
    for (let i = 0; i < PN; i++) {
      const k = i * 4;
      if (pDat[k] >= 1) continue;
      pAge[i] += dt;
      const f = pAge[i] / pLife[i];
      if (f >= 1) { pDat[k] = 1; continue; }
      live++;
      pDat[k] = f;
      const j = i * 3, type = pDat[k + 1];
      const d = type > 1.5 ? dDust : type > 0.5 ? dSmoke : dSpark;
      pVel[j] *= d; pVel[j + 2] *= d;
      pVel[j + 1] = pVel[j + 1] * d + (type > 1.5 ? -1.2 : type > 0.5 ? 1.1 : -7.5) * dt;
      pPos[j] += pVel[j] * dt; pPos[j + 1] += pVel[j + 1] * dt; pPos[j + 2] += pVel[j + 2] * dt;
      const fl = pFloor[i] + (type > 0.5 ? 0.08 : 0.02);
      if (pPos[j + 1] < fl) {
        pPos[j + 1] = fl;
        if (type > 0.5) { pVel[j + 1] = Math.max(0, pVel[j + 1]); pVel[j] *= 1.02; pVel[j + 2] *= 1.02; }
        else { pVel[j + 1] = -pVel[j + 1] * 0.35; pVel[j] *= 0.6; pVel[j + 2] *= 0.6; }
      }
    }
    alive = live;
    posAttr.needsUpdate = true; datAttr.needsUpdate = true;
  }
  const ownSim = typeof ctx.onUpdate === 'function';
  if (ownSim) ctx.onUpdate((dt) => simulate(dt));

  function update(dt, env) {
    dt = Math.min(dt || 0, 0.1);
    J[2] = (J[2] + dt) % 3600;
    J[1] += (J[0] - J[1]) * (1 - Math.exp(-dt * (J[0] > J[1] ? 16 : 7)));
    J[6] += ((J[0] > 0 ? J[8] : 0) - J[6]) * (1 - Math.exp(-dt * 6));
    const th = J[1] < 0.004 ? 0 : J[1], time = J[2], boost = J[6];
    const ignite = J[7] < 0.25 && th >= 0.25;
    J[7] = th;
    const fl = 0.88 + 0.12 * Math.sin(time * 47) * Math.sin(time * 31 + 1.3);
    flames.visible = th > 0.01;
    fU.uThrust.value = th; fU.uBoost.value = boost;
    const flameLen = (0.2 + 0.68 * th) * (1 + 0.45 * boost);
    fU.uLen.value = flameLen; J[5] = flameLen;
    M.glow.emissiveIntensity = (0.35 + th * (9 + 4 * boost)) * (th > 0 ? fl : 1) * (1 + 0.6 * (ctx.uniforms.uNight?.value || 0) * (1 - th));
    for (const sp of sprites) {
      const s = 0.1 + 0.34 * th * fl * (1 + 0.5 * boost);
      sp.scale.set(s, s * 1.25, 1);
      sp.material.opacity = 0.14 + 0.86 * th;
    }
    if (ctx.renderer?.getDrawingBufferSize) pU.uViewH.value = ctx.renderer.getDrawingBufferSize(vh).y || 720;

    if (group.visible && th > 0.02) {
      group.updateWorldMatrix(true, false);
      const mw = group.matrixWorld;
      dir.set(0, -1, 0).transformDirection(mw);
      J[4] -= dt;
      if (ignite) J[4] = 0;
      mid.set(0, 0, 0);
      for (let n = 0; n < 2; n++) {
        cur.copy(NOZ[n]).applyMatrix4(mw);
        mid.addScaledVector(cur, 0.5);
        if (!havePrev || cur.distanceToSquared(prev[n]) > 25) prev[n].copy(cur);
        if (n === 0 && J[4] <= 0) {
          J[4] = 0.25;
          const col = ctx.collision;
          J[3] = col?.groundAt ? col.groundAt(cur.x, cur.z, cur.y, 0.2) : 0;
        }
        nv.subVectors(cur, prev[n]).divideScalar(Math.max(dt, 1e-3));
        sparkAcc[n] += dt * 90 * th; smokeAcc[n] += dt * (38 + 18 * boost) * th;
        while (sparkAcc[n] >= 1) { sparkAcc[n] -= 1; spawn(0, n); }
        while (smokeAcc[n] >= 1) { smokeAcc[n] -= 1; spawn(1, n); }
        prev[n].copy(cur);
      }
      // ground dust: a ring burst on ignition plus a steady wash while hovering low (< 3 m)
      const h = mid.y - J[3];
      if (h < 3) {
        J[10] = (1 - Math.max(0, h) / 4) * 1.25;
        if (ignite) for (let k = 0; k < 28; k++) spawnDust(k, 28);
        J[10] *= 0.8;
        J[9] += dt * 40 * th * (1 - Math.max(0, h) / 3);
        while (J[9] >= 1) { J[9] -= 1; spawnDust(0, 0); }
      } else J[9] = 0;
      if (light) { light.position.copy(mid).addScaledVector(dir, 0.7); light.intensity = th * (1.6 + 1.4 * boost) * fl; }
      havePrev = true;
    } else {
      havePrev = false; sparkAcc[0] = sparkAcc[1] = smokeAcc[0] = smokeAcc[1] = 0;
      if (light && light.intensity !== 0) light.intensity = 0;
    }
    if (!ownSim) simulate(dt);
  }

  return {
    group,
    meshes, // { shell, steel, gold, straps, glow } — e.g. hide meshes.straps if they clip the character
    trail: points,
    light,  // PointLight on high quality (null otherwise)
    setThrust(t) { J[0] = Math.min(1, Math.max(0, +t || 0)); },
    setBoost(b) { J[8] = Math.min(1, Math.max(0, +b || 0)); }, // Shift boost: longer, hotter flames
    update,
  };
}

// ================================================================== GLIDER
function buildGlider(ctx, hi) {
  const group = new THREE.Group();
  group.name = 'gadget-glider';
  group.visible = false;
  const pivot = new THREE.Group(); group.add(pivot);
  const uTime = ctx.uniforms.uTime;

  // planform in grip-local space (span along x, nose toward +z)
  const HS = 4.5, NOSE_Z = 1.15, TIPLE_Z = -1.05, ROOT_TE = -1.7, TIP_TE = -1.5, KEEL_Y = 1.5, NP = 7, HANG_Z = -0.35;
  const FOLD = 1.0, BANK = THREE.MathUtils.degToRad(20);
  const SUB = hi ? 4 : 2, ROWS = hi ? 12 : 7, COLS = NP * 2 * SUB;
  const ZMIN = -1.8, ZMAX = 1.25;

  function sailPt(us, v, out) {
    const xn = Math.abs(us);
    const pf = xn * NP, f = pf - Math.floor(pf + 1e-6);
    const zLE = NOSE_Z + (TIPLE_Z - NOSE_Z) * xn;
    let zTE = ROOT_TE + (TIP_TE - ROOT_TE) * Math.pow(xn, 1.3);
    zTE += Math.sin(Math.PI * f) * 0.06 * (1 - 0.5 * xn);         // trailing-edge scallops between battens
    zTE += (zLE - zTE) * 0.55 * smooth(0.86, 1, xn);               // rounded tips
    const chord = zLE - zTE;
    const camber = chord * 0.075 * Math.sin(Math.PI * Math.pow(v, 0.8)) * (1 - 0.35 * xn);
    const billow = 0.024 * chord * Math.sin(Math.PI * f) * Math.sin(Math.PI * v);
    out.set(us * HS, KEEL_Y + 0.03 - 0.14 * xn + 0.2 * xn * xn * v + camber + billow, zLE - v * chord);
  }

  // --- sail geometry (shared by top and bottom meshes)
  const sp = [], suv = [], sflut = [], sfold = [], P = new THREE.Vector3();
  for (let r = 0; r <= ROWS; r++) {
    const v = Math.pow(r / ROWS, 1.35);
    for (let c = 0; c <= COLS; c++) {
      const us = (c / COLS) * 2 - 1;
      sailPt(us, v, P);
      sp.push(P.x, P.y, P.z);
      suv.push((HS - P.x) / (2 * HS), (P.z - ZMIN) / (ZMAX - ZMIN));
      sflut.push(v, Math.abs(us));
      const alpha = Math.atan2(Math.abs(P.x), NOSE_Z - P.z);
      sfold.push(Math.sign(P.x), Math.max(0, Math.min(FOLD * smooth(0.06, 0.5, Math.abs(us)), alpha * 0.92)));
    }
  }
  const sailGeo = rawGeo(sp, suv, grid(COLS, ROWS, false), { aFlut: { a: sflut, n: 2 }, aFold: { a: sfold, n: 2 } });

  // --- sail textures (planar x/z mapping; u runs toward -x so text reads correctly from below-behind and from above)
  const TW = hi ? 2048 : 1024, TH = Math.round(TW * (ZMAX - ZMIN) / (2 * HS));
  const toC = (x, z) => [((HS - x) / (2 * HS)) * TW, ((ZMAX - z) / (ZMAX - ZMIN)) * TH];
  const panelX = (k) => (k / NP) * HS;
  function sailCanvas(bottom) {
    const c = makeCanvas(TW, TH), g = c.getContext('2d');
    g.fillStyle = bottom ? '#cfb991' : '#141416'; g.fillRect(0, 0, TW, TH);
    // panel colours (index from the keel outward)
    const top = ['#141416', '#141416', '#cfb991', '#141416', '#daaa00', '#141416', '#141416'];
    const bot = ['#cfb991', '#cfb991', '#cfb991', '#cfb991', '#141416', '#cfb991', '#141416'];
    const cols = bottom ? bot : top;
    for (let k = 0; k < NP; k++) for (const s of [-1, 1]) {
      const [x0] = toC(s * panelX(k), 0), [x1] = toC(s * panelX(k + 1), 0);
      g.fillStyle = cols[k]; g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0) + 1, TH);
    }
    // leading-edge band (mylar pocket)
    g.fillStyle = bottom ? '#141416' : '#cfb991';
    g.beginPath();
    const band = bottom ? 0.12 : 0.24;
    for (let i = 0; i <= 20; i++) { const us = -1 + i / 10; const [X, Y] = toC(us * HS, NOSE_Z + (TIPLE_Z - NOSE_Z) * Math.abs(us) + 0.06); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }
    for (let i = 20; i >= 0; i--) { const us = -1 + i / 10; const [X, Y] = toC(us * HS, NOSE_Z + (TIPLE_Z - NOSE_Z) * Math.abs(us) - band); g.lineTo(X, Y); }
    g.fill();
    // battens / seams
    g.strokeStyle = bottom ? 'rgba(20,20,22,0.55)' : 'rgba(207,185,145,0.35)'; g.lineWidth = Math.max(2, TW / 700);
    for (let k = 1; k < NP; k++) for (const s of [-1, 1]) { const [X] = toC(s * panelX(k), 0); g.beginPath(); g.moveTo(X, 0); g.lineTo(X, TH); g.stroke(); }
    // trailing-edge pinstripe
    g.strokeStyle = '#daaa00'; g.lineWidth = Math.max(3, TW / 400);
    g.beginPath();
    for (let i = 0; i <= 80; i++) { const us = -1 + i / 40; sailPt(us, 0.965, P); const [X, Y] = toC(P.x, P.z); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }
    g.stroke();
    const px = TW / (2 * HS); // pixels per metre
    if (bottom) {
      // "PURDUE" underside lettering
      const [cx, cy] = toC(0, -0.82);
      g.save(); g.translate(cx, cy);
      g.font = `900 ${Math.round(px * 1.0)}px "Arial Black", Impact, "Helvetica Neue", Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const text = 'PURDUE';
      const w = g.measureText(text).width || px * 5;
      g.scale((px * 5.2) / w, -1);
      g.lineJoin = 'round'; g.lineWidth = px * 0.09; g.strokeStyle = '#daaa00'; g.strokeText(text, 0, 0);
      g.fillStyle = '#121214'; g.fillText(text, 0, 0);
      g.restore();
    } else {
      const [cx, cy] = toC(0, -0.15);
      g.fillStyle = '#cfb991'; drawP(g, cx, cy, px * 0.85);
    }
    return canvasTex(c, ctx);
  }
  const sailU = { uTime, uFlutter: { value: 0.3 } };
  const sailHook = (shader) => {
    shader.uniforms.uTime = sailU.uTime; shader.uniforms.uFlutter = sailU.uFlutter;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFlut;\nuniform float uTime;\nuniform float uFlutter;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float fv = aFlut.x, fx = aFlut.y;
        float fw = sin(uTime * 11.0 + fx * 19.0 + fv * 3.0) * 0.6 + sin(uTime * 17.0 - fx * 29.0 + fv * 5.0) * 0.4;
        transformed.y += fw * fv * fv * uFlutter * 0.045 + sin(uTime * 1.3 + fx * 3.0) * sin(3.14159 * fv) * 0.014 * uFlutter;`);
  };
  const sailTopMat = new THREE.MeshStandardMaterial({ map: sailCanvas(false), roughness: 0.62, metalness: 0, side: THREE.FrontSide, shadowSide: THREE.DoubleSide });
  const sailBotMat = new THREE.MeshStandardMaterial({ map: sailCanvas(true), roughness: 0.7, metalness: 0, side: THREE.BackSide });
  sailTopMat.onBeforeCompile = sailHook; sailBotMat.onBeforeCompile = sailHook;
  sailTopMat.customProgramCacheKey = sailBotMat.customProgramCacheKey = () => 'gadget-sail';

  // --- frame: leading edges, keel, kingpost, A-frame control bar (vertex colours: silver / black / gold)
  const LEY = KEEL_Y + 0.03;
  const leAt = (s, f) => [s * HS * f, LEY - 0.14 * f, NOSE_Z + (TIPLE_Z - NOSE_Z) * f];
  const fp = [];
  const fs = hi ? 10 : 6;
  const part = (geo, color, side = 0, fold = 0) => { paint(geo, color); tag(geo, 'aFold', [side, fold]); fp.push(geo); };
  for (const s of [-1, 1]) {
    const [tx, ty, tz] = leAt(s, 1);
    part(tube(0, LEY, NOSE_Z, tx, ty, tz, 0.034, 0.028, fs), 0xc9ccd2, s, FOLD);
    part(new THREE.SphereGeometry(0.04, fs, 6).scale(1.2, 0.8, 1.6).translate(tx, ty, tz - 0.02), INK, s, FOLD);   // tip cap
    part(new THREE.CylinderGeometry(0.036, 0.036, 0.12, fs, 1, true).translate(0, 0.0, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, new THREE.Vector3(tx, ty - LEY, tz - NOSE_Z).normalize()))
      .translate(...leAt(s, 0.55)), RUSH, s, FOLD);                                                                    // gold sleeve at the side-wire junction
  }
  part(new THREE.SphereGeometry(0.05, fs, 6).scale(1, 0.8, 1.4).translate(0, LEY - 0.01, NOSE_Z + 0.02), INK);        // nose cone
  part(tube(0, KEEL_Y, NOSE_Z, 0, KEEL_Y, ROOT_TE - 0.1, 0.03, 0.026, fs), 0xc9ccd2);                                // keel
  part(tube(0, KEEL_Y, HANG_Z, 0, KEEL_Y + 0.55, HANG_Z, 0.02, 0.016, 8), 0xc9ccd2);                                  // kingpost
  part(new THREE.SphereGeometry(0.03, 8, 6).translate(0, KEEL_Y + 0.56, HANG_Z), GOLD);                               // kingpost cap
  const BX = 0.72;
  for (const s of [-1, 1]) {
    part(tube(s * 0.04, KEEL_Y - 0.03, HANG_Z, s * BX, 0, 0, 0.018, 0.018, 8), 0xc9ccd2);                             // downtubes
    part(new THREE.SphereGeometry(0.028, 8, 6).translate(s * BX, 0, 0), INK);                                         // corner fittings
    part(tube(s * 0.1, 0, 0, s * 0.42, 0, 0, 0.024, 0.024, 10, false), INK);                                          // grips
  }
  part(tube(-BX, 0, 0, BX, 0, 0, 0.018, 0.018, 10), 0xc9ccd2);                                                       // base bar
  part(new RoundedBoxGeometry(0.12, 0.06, 0.1, 1, 0.012).translate(0, KEEL_Y - 0.04, HANG_Z), INK);                   // apex bracket
  part(new RoundedBoxGeometry(0.03, 0.06, 0.03, 1, 0.008).translate(0, 0.0, 0.0), GOLD);                              // centre grip marker
  const frameGeo = merge(fp, ['aFold']);
  const frameMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.85 });

  // --- wingtip ribbons
  const RS = hi ? 16 : 8, RL = 1.5, RW = 0.075;
  const rp = [], ruv = [], rrib = [], rfold = [], ridx = [];
  for (const s of [-1, 1]) {
    sailPt(s, 1, P);
    const base = rp.length / 3;
    for (let i = 0; i <= RS; i++) {
      const al = i / RS;
      for (const w of [-1, 1]) { rp.push(P.x + w * RW / 2, P.y, P.z - 0.02 - al * RL); ruv.push(al, (w + 1) / 2); rrib.push(al, s); rfold.push(s, FOLD); }
    }
    for (let i = 0; i < RS; i++) { const a = base + i * 2; ridx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const ribGeo = rawGeo(rp, ruv, ridx, { aRib: { a: rrib, n: 2 }, aFold: { a: rfold, n: 2 } });
  const ribU = { uTime, uSpeedK: { value: 0 } };
  const ribMat = new THREE.MeshStandardMaterial({ color: RUSH, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide, flatShading: true });
  ribMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = ribU.uTime; shader.uniforms.uSpeedK = ribU.uSpeedK;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aRib;\nuniform float uTime;\nuniform float uSpeedK;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float al = aRib.x;
        float ph = uTime * (5.0 + 9.0 * uSpeedK) - al * 7.0 + aRib.y * 1.7;
        float amp = al * mix(0.2, 0.07, uSpeedK);
        transformed.y += sin(ph) * amp;
        transformed.x += cos(ph * 0.7) * amp * 0.5;
        transformed.z += (1.0 - cos(ph)) * amp * 0.12;`);
  };
  ribMat.customProgramCacheKey = () => 'gadget-ribbon';

  // --- rigging wires (LineSegments, endpoints refolded on deploy)
  const KP = [0, KEEL_Y + 0.55, HANG_Z], NOSE = [0, LEY, NOSE_Z], REAR = [0, KEEL_Y, ROOT_TE - 0.08];
  const wires = []; // [x,y,z, side, fold] pairs
  const W = (a, sa, b, sb) => wires.push([...a, sa, sa ? FOLD : 0], [...b, sb, sb ? FOLD : 0]);
  for (const s of [-1, 1]) {
    const corner = [s * BX, 0, 0], le = leAt(s, 0.55), le2 = leAt(s, 0.85);
    W(corner, 0, NOSE, 0); W(corner, 0, REAR, 0); W(corner, 0, le, s); W(corner, 0, le2, s);
    W(KP, 0, le, s); W(KP, 0, le2, s);
  }
  W(KP, 0, NOSE, 0); W(KP, 0, REAR, 0);
  W([0, KEEL_Y - 0.06, HANG_Z], 0, [0, -0.32, -0.33], 0);    // hang strap down to the harness
  const wp = [], wfold = [];
  for (const w of wires) { wp.push(w[0], w[1], w[2]); wfold.push(w[3], w[4]); }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  wireGeo.setAttribute('aFold', new THREE.Float32BufferAttribute(wfold, 2));
  const wireMat = new THREE.LineBasicMaterial({ color: 0x2b2b2e, transparent: true, opacity: 0.85 });

  // --- meshes
  const sailTop = new THREE.Mesh(sailGeo, sailTopMat); sailTop.castShadow = true; sailTop.name = 'glider-sail-top';
  const sailBot = new THREE.Mesh(sailGeo, sailBotMat); sailBot.name = 'glider-sail-bottom';
  const frame = new THREE.Mesh(frameGeo, frameMat); frame.castShadow = true; frame.name = 'glider-frame';
  const ribbons = new THREE.Mesh(ribGeo, ribMat); ribbons.name = 'glider-ribbons'; ribbons.frustumCulled = false;
  const lines = new THREE.LineSegments(wireGeo, wireMat); lines.name = 'glider-wires';
  pivot.add(sailTop, sailBot, frame, ribbons, lines);
  const bigSphere = new THREE.Sphere(new THREE.Vector3(0, 1, -0.2), 5.6);

  // --- fold (deploy) deformation on the CPU: rotate each half about the nose; only runs while deploying
  function foldable(geo) {
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const F = { pos, nor, rest: pos.array.slice(), restN: nor ? nor.array.slice() : null, fold: geo.attributes.aFold.array.slice() };
    geo.deleteAttribute('aFold');
    pos.setUsage(THREE.DynamicDrawUsage); if (nor) nor.setUsage(THREE.DynamicDrawUsage);
    geo.boundingSphere = bigSphere.clone();
    return F;
  }
  const folds = [foldable(sailGeo), foldable(frameGeo), foldable(ribGeo), foldable(wireGeo)];
  function applyFold(F, o) {
    const k = 1 - o, p = F.pos.array, n = F.nor ? F.nor.array : null, R = F.rest, RN = F.restN, fd = F.fold;
    for (let i = 0, j = 0, cnt = F.pos.count; i < cnt; i++, j += 3) {
      const phi = fd[i * 2] * fd[i * 2 + 1] * k;
      if (phi === 0) {
        p[j] = R[j]; p[j + 1] = R[j + 1]; p[j + 2] = R[j + 2];
        if (n) { n[j] = RN[j]; n[j + 1] = RN[j + 1]; n[j + 2] = RN[j + 2]; }
        continue;
      }
      const c = Math.cos(phi), s = Math.sin(phi), dx = R[j], dz = R[j + 2] - NOSE_Z;
      p[j] = dx * c + dz * s;
      p[j + 1] = R[j + 1] - k * 0.3 * Math.min(1, Math.abs(dx) / HS);
      p[j + 2] = NOSE_Z - dx * s + dz * c;
      if (n) { const nx = RN[j], nz = RN[j + 2]; n[j] = nx * c + nz * s; n[j + 1] = RN[j + 1]; n[j + 2] = -nx * s + nz * c; }
    }
    F.pos.needsUpdate = true; if (n) F.nor.needsUpdate = true;
  }

  const S = new Float64Array(10); // 0 openT, 1 openV, 2 openVel, 3 applied, 4 bankT, 5 bankV, 6 speed, 7..9 last world pos
  let hasLast = false;
  S[3] = -1;
  function applyOpen(o) {
    const oc = Math.min(1, Math.max(0, o));
    for (const F of folds) applyFold(F, oc);
    const e = 1 - Math.pow(1 - oc, 3);
    pivot.scale.setScalar(0.3 + 0.7 * e + Math.max(0, o - 1) * 0.6);
    pivot.position.y = -0.25 * (1 - e);
    pivot.visible = o > 0.01;
    S[3] = o;
  }
  applyOpen(0);

  function update(dt, env) {
    dt = Math.min(dt || 0, 0.1);
    // under-damped spring toward the requested deploy amount (snappy unfold with a little overshoot)
    const K = 80, C = 2 * 0.62 * Math.sqrt(K);
    S[2] += ((S[0] - S[1]) * K - S[2] * C) * dt;
    S[1] += S[2] * dt;
    if (S[1] < 0) { S[1] = 0; S[2] = Math.max(0, S[2]); }
    if (S[1] > 1.12) { S[1] = 1.12; S[2] = 0; }
    if (Math.abs(S[1] - S[3]) > 2e-4) applyOpen(S[1]);
    S[5] += (S[4] - S[5]) * (1 - Math.exp(-dt * 5));
    pivot.rotation.z = S[5] * BANK;
    pivot.rotation.x = (1 - Math.min(1, S[1])) * 0.35;
    const m = group.matrixWorld.elements;
    if (hasLast && dt > 0) {
      const v = Math.min(60, Math.hypot(m[12] - S[7], m[13] - S[8], m[14] - S[9]) / dt);
      S[6] += (v - S[6]) * (1 - Math.exp(-dt * 3));
    }
    S[7] = m[12]; S[8] = m[13]; S[9] = m[14]; hasLast = true;
    const oc = Math.min(1, S[1]), slack = 4 * oc * (1 - oc);
    sailU.uFlutter.value = 0.25 + Math.min(1, S[6] / 20) * 0.9 + slack * 1.5;
    ribU.uSpeedK.value = Math.min(1, S[6] / 18);
  }

  return {
    group,
    setOpen(o) { S[0] = Math.min(1, Math.max(0, +o || 0)); },
    setBank(b) { S[4] = Math.min(1, Math.max(-1, +b || 0)); },
    get openAmount() { return S[1]; }, // displayed deploy amount (springs toward the setOpen target)
    update,
  };
}

// ================================================================== SKATEBOARD
function buildBoard(ctx, hi) {
  const group = new THREE.Group();
  group.name = 'gadget-board';
  group.visible = false;
  const L = 0.4, W = 0.105, T = 0.012, DECK_Y = 0.081, S0 = 0.72, KICK = 0.6, KICK_H = 0.046, CONC = 0.0055;
  const TRUCK_X = 0.19, WHEEL_R = 0.027, WHEEL_Z = 0.093;
  const NS = hi ? 52 : 30, NT = hi ? 8 : 6, PK = hi ? 4 : 3;

  const halfW = (s) => { const a = Math.abs(s); if (a <= S0) return W; const q = (a - S0) / (1 - S0); return W * Math.sqrt(Math.max(0, 1 - q * q)); };
  const kickQ = (s) => Math.max(0, (Math.abs(s) - KICK) / (1 - KICK));
  const topY = (s, t) => { const q = kickQ(s); return DECK_Y + T + KICK_H * q * q * (1.5 - 0.5 * q) + CONC * t * t * (1 - 0.6 * q); };
  const sAt = (i) => Math.sin(((i / NS) * 2 - 1) * Math.PI / 2);

  // --- top (grip) and bottom (graphic) surfaces
  const tp = [], tuv = [], bp = [];
  for (let j = 0; j <= NT; j++) {
    const t = (j / NT) * 2 - 1;
    for (let i = 0; i <= NS; i++) {
      const s = sAt(i), x = s * L, z = t * halfW(s), y = topY(s, t);
      tp.push(x, y, z); bp.push(x, y - T, z);
      tuv.push((x + L) / (2 * L), (z + W) / (2 * W));
    }
  }
  const topGeo = rawGeo(tp, tuv, grid(NS, NT, true));
  const botGeo = rawGeo(bp, tuv.slice(), grid(NS, NT, false));

  // --- rounded edge band around the outline
  const per = [];
  for (let i = 0; i <= NS; i++) per.push([sAt(i), 1]);
  for (let i = NS - 1; i >= 1; i--) per.push([sAt(i), -1]);
  const NPER = per.length, ep = [], euv = [];
  let acc = 0;
  for (let k = 0; k <= NPER; k++) {
    const [s, t] = per[k % NPER], [sp, tpv] = per[(k - 1 + NPER) % NPER], [sn, tn] = per[(k + 1) % NPER];
    const x = s * L, z = t * halfW(s);
    // outward normal in xz from neighbours
    let ox = (tn * halfW(sn) - tpv * halfW(sp)), oz = -((sn - sp) * L);
    const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    if (ox * x + oz * z < 0) { ox = -ox; oz = -oz; }
    if (k > 0) { const [s0, t0] = per[(k - 1) % NPER]; acc += Math.hypot(x - s0 * L, z - t0 * halfW(s0)); }
    const yt = topY(s, t), cy = yt - T / 2;
    for (let m = 0; m <= PK; m++) {
      const ph = (m / PK) * Math.PI;
      ep.push(x + ox * Math.sin(ph) * T * 0.45, cy + Math.cos(ph) * T / 2, z + oz * Math.sin(ph) * T * 0.45);
      euv.push(acc * 6, m / PK);
    }
  }
  const edgeGeo = rawGeo(ep, euv, grid(PK, NPER, false));
  { // make sure the band faces outward
    const n = edgeGeo.attributes.normal, p = edgeGeo.attributes.position, i = Math.round(PK / 2) + (PK + 1) * Math.round(NS / 2);
    if (n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i) < 0) {
      const ix = edgeGeo.index.array; for (let a = 0; a < ix.length; a += 3) { const tmp = ix[a + 1]; ix[a + 1] = ix[a + 2]; ix[a + 2] = tmp; }
      edgeGeo.computeVertexNormals();
    }
  }

  // --- textures
  const gc = makeCanvas(512, 136), g = gc.getContext('2d'); // grip tape
  g.fillStyle = '#1b1b1d'; g.fillRect(0, 0, 512, 136);
  for (let i = 0; i < 2600; i++) { const v = 20 + Math.random() * 40 | 0; g.fillStyle = `rgb(${v},${v},${v + 2})`; g.fillRect(Math.random() * 512, Math.random() * 136, 1.5, 1.5); }
  g.fillStyle = '#cfb991'; drawP(g, 512 * 0.08, 68, 40, -1); // mirrored so it reads from the rider's view
  g.fillStyle = 'rgba(218,170,0,0.85)'; g.fillRect(512 * 0.86, 20, 5, 96); g.fillRect(512 * 0.88, 20, 5, 96);
  const gripTex = canvasTex(gc, ctx);
  const bc = makeCanvas(1024, 272), b = bc.getContext('2d'); // bottom graphic
  b.fillStyle = '#121214'; b.fillRect(0, 0, 1024, 272);
  b.fillStyle = '#daaa00'; b.fillRect(0, 26, 1024, 7); b.fillRect(0, 239, 1024, 7);
  b.fillStyle = '#cfb991'; b.fillRect(0, 40, 1024, 3); b.fillRect(0, 229, 1024, 3);
  b.fillStyle = '#cfb991'; drawP(b, 512, 136, 190);
  b.textAlign = 'center'; b.textBaseline = 'middle';
  b.font = '900 40px "Arial Black", Impact, Arial, sans-serif';
  b.save(); b.translate(118, 136); b.rotate(Math.PI / 2); b.fillStyle = '#cfb991'; b.fillText('PURDUE', 0, 0); b.restore();
  b.save(); b.translate(906, 136); b.rotate(-Math.PI / 2); b.fillStyle = '#daaa00'; b.font = '900 30px "Arial Black", Impact, Arial, sans-serif'; b.fillText('BOILER UP', 0, 0); b.restore();
  const botTex = canvasTex(bc, ctx);
  const wc = makeCanvas(16, 64), w = wc.getContext('2d'); // 7-ply edge
  ['#d9b98a', '#c9a36f', '#121214', '#daaa00', '#121214', '#c9a36f', '#d9b98a'].forEach((col, i) => { w.fillStyle = col; w.fillRect(0, (i * 64) / 7, 16, 64 / 7 + 1); });
  const plyTex = canvasTex(wc, ctx); plyTex.wrapS = THREE.RepeatWrapping;

  const M = {
    grip: new THREE.MeshStandardMaterial({ map: gripTex, roughness: 0.97, metalness: 0 }),
    graphic: new THREE.MeshStandardMaterial({ map: botTex, roughness: 0.38, metalness: 0.1 }),
    ply: new THREE.MeshStandardMaterial({ map: plyTex, roughness: 0.6, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.9 }),
    rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 }),
    wheel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 }),
  };

  // --- trucks
  const metal = [], rubber = [];
  const SILVER = 0xc4c8ce, DARK = 0x2b2c30;
  const hangerProf = [[0.0075, -0.078], [0.0095, -0.07], [0.012, -0.04], [0.015, 0], [0.012, 0.04], [0.0095, 0.07], [0.0075, 0.078]].map(([r, y]) => new THREE.Vector2(r, y));
  for (const sx of [-1, 1]) {
    const x = sx * TRUCK_X;
    const by = DECK_Y - 0.004;  // under riser pad
    rubber.push(paint(new RoundedBoxGeometry(0.08, 0.004, 0.062, 1, 0.0015).translate(x, DECK_Y - 0.002, 0), 0x0d0d0d));
    metal.push(paint(new RoundedBoxGeometry(0.074, 0.008, 0.056, 1, 0.003).translate(x, by - 0.004, 0), SILVER));
    metal.push(paint(new THREE.LatheGeometry(hangerProf, hi ? 10 : 7).rotateX(Math.PI / 2).translate(x, WHEEL_R + 0.004, 0), SILVER));   // hanger bar
    metal.push(paint(new RoundedBoxGeometry(0.034, 0.024, 0.036, 1, 0.006).translate(x - sx * 0.006, WHEEL_R + 0.016, 0), SILVER)); // hanger body
    metal.push(paint(tube(x + sx * 0.008, WHEEL_R + 0.02, 0, x + sx * 0.028, by - 0.012, 0, 0.0075, 0.006, 8, false), SILVER));     // pivot arm (outboard)
    metal.push(paint(new THREE.CylinderGeometry(0.012, 0.014, 0.012, 10).translate(x + sx * 0.03, by - 0.013, 0), SILVER));          // pivot cup
    metal.push(paint(tube(x - sx * 0.02, by - 0.006, 0, x - sx * 0.012, WHEEL_R + 0.0, 0, 0.004, 0.004, 6, false), DARK));          // kingpin (inboard)
    metal.push(paint(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 6).translate(x - sx * 0.012, WHEEL_R - 0.002, 0), SILVER));   // kingpin nut
    for (const yy of [WHEEL_R + 0.03, WHEEL_R + 0.004]) rubber.push(paint(new THREE.CylinderGeometry(0.0115, 0.0115, 0.009, 10).translate(x - sx * 0.016, yy, 0), RUSH)); // bushings
    metal.push(paint(new THREE.CylinderGeometry(0.004, 0.004, 0.226, 6).rotateX(Math.PI / 2).translate(x, WHEEL_R, 0), SILVER));    // axle
    for (const sz of [-1, 1]) metal.push(paint(new THREE.CylinderGeometry(0.0062, 0.0062, 0.007, 6).rotateX(Math.PI / 2).translate(x, WHEEL_R, sz * 0.113), SILVER)); // axle nuts
    for (const dx of [-0.02, 0.02]) for (const dz of [-0.02, 0.02]) { // mounting bolt heads on the grip
      const s = (x + dx) / L, t = dz / W;
      metal.push(paint(new THREE.CylinderGeometry(0.0042, 0.0042, 0.0016, 8).translate(x + dx, topY(s, t) + 0.0006, dz), DARK));
    }
  }
  const metalGeo = merge(metal), rubberGeo = merge(rubber);

  // --- wheels: lathe with urethane, Rush core (spoke pattern so spin reads) and bearing
  const wprof = [[0.004, -0.0125], [0.0105, -0.0125], [0.011, -0.0155], [0.0172, -0.016], [0.0174, -0.016], [0.0236, -0.016], [0.0258, -0.0148], [0.0268, -0.0125],
    [0.027, -0.008], [0.027, 0.008], [0.0268, 0.0125], [0.0258, 0.0148], [0.0236, 0.016], [0.0174, 0.016], [0.0172, 0.016], [0.0112, 0.0158], [0.0105, 0.0135], [0.004, 0.0135]];
  const WSEG = hi ? 18 : 12;
  const wheelGeo = new THREE.LatheGeometry(wprof.map(([r, y]) => new THREE.Vector2(r, y)), WSEG);
  {
    const n = wheelGeo.attributes.position.count, col = new Float32Array(n * 3), np = wprof.length;
    const cU = new THREE.Color(0xf1ebdc), cR = new THREE.Color(RUSH), cR2 = new THREE.Color(0x8a6a08), cB = new THREE.Color(0x303034);
    for (let v = 0; v < n; v++) {
      const seg = Math.floor(v / np), j = v % np, r = wprof[j][0];
      const c = r < 0.0108 ? cB : (r <= 0.0173 ? ((seg % 3 === 0) ? cR2 : cR) : cU);
      col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
    }
    wheelGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    wheelGeo.rotateX(Math.PI / 2); // axle along z, outer face toward +z
  }
  const wheels = new THREE.InstancedMesh(wheelGeo, M.wheel, 4);
  wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wheels.castShadow = true; wheels.name = 'board-wheels';
  const WHEELS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

  for (const [k, geo, mat] of [['top', topGeo, M.grip], ['bottom', botGeo, M.graphic], ['edge', edgeGeo, M.ply], ['metal', metalGeo, M.metal], ['rubber', rubberGeo, M.rubber]]) {
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = k !== 'rubber'; mesh.receiveShadow = true; mesh.name = 'board-' + k; group.add(mesh);
  }
  group.add(wheels);

  const wq = new THREE.Quaternion(), wqs = new THREE.Quaternion(), flipQ = new THREE.Quaternion().setFromAxisAngle(_up, Math.PI);
  const zAxis = new THREE.Vector3(0, 0, 1), wpos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), wm = new THREE.Matrix4();
  const SP = new Float64Array(2); // 0 spin angle, 1 last applied
  SP[1] = NaN;
  function placeWheels() {
    for (let i = 0; i < 4; i++) {
      const [sx, sz] = WHEELS[i];
      wqs.setFromAxisAngle(zAxis, sz > 0 ? SP[0] : -SP[0]);
      if (sz < 0) wq.multiplyQuaternions(flipQ, wqs); else wq.copy(wqs);
      wheels.setMatrixAt(i, wm.compose(wpos.set(sx * TRUCK_X, WHEEL_R, sz * WHEEL_Z), wq, one));
    }
    wheels.instanceMatrix.needsUpdate = true;
    SP[1] = SP[0];
  }
  placeWheels();
  wheels.computeBoundingSphere();

  return {
    group,
    deckTop: DECK_Y + T, // ~0.093 m: height of the grip surface between the trucks (lift the rider by this)
    // pop: 1 -> 0 over the ollie (player.ride.pop). Tail snaps down (nose up, pivoting on the tail), the board rises
    // with the rider's tucked feet, then levels out for the landing.
    update(dt, env, speed = 0, pop = 0) {
      dt = Math.min(dt || 0, 0.1);
      SP[0] = (SP[0] - ((+speed || 0) / WHEEL_R) * dt) % (Math.PI * 2);   // positive speed rolls toward local +x
      if (SP[0] !== SP[1]) placeWheels();
      const t = pop > 0 ? 1 - pop : 1;
      const ang = pop > 0 ? 0.42 * Math.sin(Math.PI * Math.min(1, t / 0.42)) * (t < 0.42 ? 1 : 0) : 0;
      const tuck = pop > 0 ? 0.13 * Math.sin(Math.PI * Math.min(1, t / 0.7)) : 0;
      group.rotation.z = ang;
      group.position.y = Math.sin(ang) * (L - 0.04) + tuck;
    },
  };
}

// ================================================================== SPEED LINES
function buildSpeedLines(ctx, hi) {
  const N = hi ? 64 : 36;
  const pos = new Float32Array(N * 12), seed = new Float32Array(N * 16), idx = [];
  const corners = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];
  for (let n = 0; n < N; n++) {
    const a = Math.random() * Math.PI * 2, r = 1.5 + Math.pow(Math.random(), 0.7) * 3.4, ph = Math.random(), rate = 0.55 + Math.random() * 0.6;
    for (let c = 0; c < 4; c++) {
      const v = n * 4 + c;
      pos[v * 3] = corners[c][0]; pos[v * 3 + 1] = corners[c][1]; pos[v * 3 + 2] = 0;
      seed[v * 4] = a; seed[v * 4 + 1] = r; seed[v * 4 + 2] = ph; seed[v * 4 + 3] = rate;
    }
    const b = n * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  geo.setIndex(idx);
  const U = { uTravel: { value: 0 }, uAmount: { value: 0 }, uNight: ctx.uniforms.uNight };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, // quads face outward from the camera axis
    vertexShader: `
      uniform float uTravel, uAmount;
      attribute vec4 aSeed;   // angle, radius, phase, rate
      varying float vA; varying vec2 vQ;
      void main(){
        float cyc = fract(aSeed.z + uTravel * aSeed.w);
        float len = mix(1.2, 4.5, uAmount) * (0.6 + 0.8 * fract(aSeed.w * 7.31));
        float zf = mix(-30.0, 1.5, cyc);
        float ca = cos(aSeed.x), sa = sin(aSeed.x);
        vec3 p = vec3(ca * aSeed.y * 1.3, sa * aSeed.y, zf - (1.0 - position.y) * len);
        p += vec3(-sa, ca, 0.0) * position.x * mix(0.018, 0.034, fract(aSeed.w * 3.7));
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        vec2 ndc = clip.xy / max(clip.w, 0.05);
        float centre = smoothstep(0.25, 0.65, length(ndc * vec2(1.0, 0.85)));
        vA = clamp(uAmount * smoothstep(0.0, 0.18, cyc) * (1.0 - smoothstep(0.82, 1.0, cyc)) * centre, 0.0, 1.0);
        if (clip.w < 0.05) vA = 0.0;
        vQ = position.xy;
        gl_Position = clip;
      }`,
    fragmentShader: `
      uniform float uNight;
      varying float vA; varying vec2 vQ;
      void main(){
        float a = vA * (1.0 - pow(abs(vQ.x) * 2.0, 2.0)) * pow(max(sin(3.14159 * vQ.y), 0.0), 1.5) * vQ.y * 1.6 * mix(0.42, 0.2, uNight);
        a = clamp(a, 0.0, 1.0);
        if (!(a > 0.002)) discard;
        gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), a);
      }`,
  });
  const object = new THREE.Mesh(geo, mat);
  object.name = 'gadget-speedlines';
  object.frustumCulled = false; object.renderOrder = 20; object.visible = false;
  object.matrixAutoUpdate = true;
  const A = new Float64Array(2); // 0 target, 1 smoothed amount
  const tmpS = new THREE.Vector3();
  return {
    object,
    setAmount(a) { A[0] = Math.min(1, Math.max(0, +a || 0)); },
    update(dt, env, camera) {
      dt = Math.min(dt || 0, 0.1);
      A[1] += (A[0] - A[1]) * (1 - Math.exp(-dt * 4));
      if (A[1] < 0.004 && A[0] === 0) A[1] = 0;
      const amt = A[1];
      object.visible = amt > 0.004;
      U.uAmount.value = amt;
      if (!object.visible) return;
      U.uTravel.value = (U.uTravel.value + dt * (0.45 + 1.6 * amt)) % 1000;
      const cam = camera || env?.camera;
      if (!cam) return;
      cam.updateMatrixWorld();
      cam.matrixWorld.decompose(object.position, object.quaternion, tmpS);
    },
  };
}

// ================================================================== entry
export function createGadgets(ctx) {
  const hi = (ctx.quality?.detail || 'high') !== 'low';
  let rides = {};
  try { rides = createRides(ctx); } catch (e) { console.warn('[gadgets] rides unavailable', e); }
  return {
    jetpack: buildJetpack(ctx, hi),
    glider: buildGlider(ctx, hi),
    board: buildBoard(ctx, hi),
    speedLines: buildSpeedLines(ctx, hi),
    bike: rides.bike, scooter: rides.scooter, skateFx: rides.skate, // js/core/rides.js
  };
}
