// Street furniture: acorn post lamps (campus), cobra-head poles (arterials), light pools, benches, bins, signals.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash2, rng, Grid } from './util.js';
import { patch, snowCap } from './shaders.js';
import { InstanceSet, cullStatic } from './instances.js';

const tmpC = new THREE.Color();
const lin = (h) => { tmpC.set(h); return [tmpC.r, tmpC.g, tmpC.b]; };

function colored(g, c) {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[3 * i] = c[0]; a[3 * i + 1] = c[1]; a[3 * i + 2] = c[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const box = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return colored(g, c); };
const cyl = (r0, r1, h, s, x, y, z, c, open = false) => { const g = new THREE.CylinderGeometry(r1, r0, h, s, 1, open); g.translate(x, y + h / 2, z); return colored(g, c); };

const lathe = (prof, seg, c) => colored(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), seg), c);
// campus acorn standard (black cast-iron 'Washington' post): stepped octagonal plinth, bell-shaped turned base with
// beads, fluted tapering shaft with a collar, ladder-rest arms and banner arms ending in ball finials, a tulip fitter
// holding the acorn globe, and a ribbed crown cap with a finial. Globe sits 3.95 .. 4.75.
function acornGeo() {
  const K = lin('#17191a');
  const parts = [
    lathe([[0, 0], [0.27, 0], [0.27, 0.06], [0.24, 0.09], [0.24, 0.16], [0.2, 0.2], [0.21, 0.42], [0.17, 0.56], [0.12, 0.66], [0.14, 0.7], [0.14, 0.75], [0.1, 0.78],
      [0.095, 0.95], [0.12, 0.98], [0.12, 1.03], [0.085, 1.06], [0, 1.06]], 12, K),
    cyl(0.085, 0.06, 2.55, 8, 0, 1.06, 0, K, true),                  // fluted shaft (octagonal)
    lathe([[0, 3.56], [0.09, 3.56], [0.1, 3.6], [0.075, 3.63], [0.075, 3.7], [0.11, 3.74], [0.1, 3.78], [0, 3.78]], 10, K), // collar
    lathe([[0, 3.78], [0.06, 3.78], [0.07, 3.82], [0.11, 3.86], [0.17, 3.92], [0.19, 3.95], [0.16, 3.96], [0, 3.96]], 12, K), // tulip fitter
    // crown cap: ribbed dome over the globe, then a ball and spike finial
    lathe([[0, 4.7], [0.2, 4.7], [0.24, 4.72], [0.23, 4.76], [0.18, 4.82], [0.1, 4.9], [0.05, 4.94], [0.06, 4.98], [0.05, 5.02], [0, 5.02]], 12, K),
  ];
  for (let i = 0; i < 6; i++) { const r = new THREE.BoxGeometry(0.02, 0.18, 0.05); r.rotateZ(-0.62); r.translate(0.16, 4.8, 0); r.rotateY((i / 6) * Math.PI * 2); parts.push(colored(r, K)); }
  const ball = new THREE.SphereGeometry(0.045, 8, 6); ball.translate(0, 5.07, 0); parts.push(colored(ball, K));
  const sp = new THREE.ConeGeometry(0.02, 0.16, 6); sp.translate(0, 5.18, 0); parts.push(colored(sp, K));
  // banner arms (top / bottom) running through the shaft, scroll brackets under them, ball finials at the ends
  for (const y of [2.45, 3.45]) {
    const br = new THREE.CylinderGeometry(0.018, 0.018, 1.22, 6); br.rotateZ(Math.PI / 2); br.translate(0, y, 0); parts.push(colored(br, K));
    for (const sx of [-1, 1]) {
      const e = new THREE.SphereGeometry(0.035, 6, 5); e.translate(sx * 0.62, y, 0); parts.push(colored(e, K));
      const sc = new THREE.TorusGeometry(0.08, 0.012, 4, 8, Math.PI / 2); sc.rotateZ(sx > 0 ? -Math.PI / 2 : Math.PI); sc.translate(sx * 0.07, y - 0.0, 0); parts.push(colored(sc, K));
    }
  }
  // ladder rest just under the fitter
  const lr = new THREE.BoxGeometry(0.5, 0.03, 0.03); lr.rotateY(Math.PI / 2); lr.translate(0, 3.5, 0); parts.push(colored(lr, K));
  return mergeGeometries(parts);
}

// ---- Purdue banners (black with gold P / gold with black P), gently waving
function bannerMask() {
  const W = 64, H = 128;
  const d = new Uint8Array(W * H * 4);
  const rr = (x, y, x0, y0, x1, y1, r) => { // inside rounded rect
    const cx = Math.max(x0 + r, Math.min(x1 - r, x)), cy = Math.max(y0 + r, Math.min(y1 - r, y));
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) / W, y = (j + 0.5) / H; // DataTexture row 0 = bottom (v = 0)
    let m = 0;
    const stem = x > 0.26 && x < 0.44 && y > 0.3 && y < 0.78;
    const bowl = rr(x, y, 0.26, 0.5, 0.76, 0.78, 0.12) && !rr(x, y, 0.44, 0.585, 0.6, 0.695, 0.05);
    if (stem || bowl) m = 1;
    if (y < 0.06 || y > 0.94 || x > 0.92) m = 0.6; // accent border
    if (y > 0.12 && y < 0.15 && x > 0.2 && x < 0.8) m = 1; // underline bar
    const k = (j * W + i) * 4;
    d[k] = d[k + 1] = d[k + 2] = m * 255; d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
function bannerGeo(side) {
  const g = new THREE.PlaneGeometry(0.46, 1.0, 5, 2);
  g.translate(0.33, 2.95, 0);
  if (side < 0) { g.rotateY(Math.PI); }
  return g;
}
function bannerMat(ctx, mask, bg, fg, key) {
  const m = new THREE.MeshStandardMaterial({ map: mask, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  return patch(m, {
    key,
    uniforms: { uTime: ctx.uniforms.uTime, uNight: ctx.uniforms.uNight, uBg: { value: new THREE.Color(bg) }, uFg: { value: new THREE.Color(fg) } },
    vertexPars: 'uniform float uTime;',
    vBegin: `
      #ifdef USE_INSTANCING
        float bp_ = instanceMatrix[3][0] * 0.31 + instanceMatrix[3][2] * 0.17;
      #else
        float bp_ = 0.0;
      #endif
      float bu_ = clamp((abs(position.x) - 0.1) / 0.46, 0.0, 1.0);
      transformed.z += sin(uTime * 2.1 + bp_ + bu_ * 5.0) * 0.07 * bu_ + sin(uTime * 3.3 + bp_ * 2.0 + position.y * 4.0) * 0.015 * bu_;
    `,
    fragmentPars: 'uniform vec3 uBg; uniform vec3 uFg; uniform float uNight;',
    frag: { emissivemap_fragment: { after: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.8, 0.55) * uNight * (0.1 + 0.22 * vMapUv.y);' }, color_fragment: { after: 'vec2 bu2_ = vMapUv; if (!gl_FrontFacing) bu2_.x = 1.0 - bu2_.x; float bm_ = texture2D(map, bu2_).r; diffuseColor.rgb = mix(uBg, uFg, bm_);' } }, // lit by the globe above
  });
}

// same silhouette with ~1/7 of the triangles, used from ~45 m on (a post is < 90 px tall there)
function acornMid() {
  const K = lin('#17191a');
  const parts = [
    lathe([[0.27, 0], [0.24, 0.16], [0.2, 0.2], [0.21, 0.42], [0.12, 0.66], [0.14, 0.75], [0.085, 1.06]], 7, K),
    cyl(0.085, 0.06, 2.55, 6, 0, 1.06, 0, K, true),
    lathe([[0.06, 3.56], [0.1, 3.62], [0.08, 3.78], [0.19, 3.95]], 7, K),
    lathe([[0.24, 4.7], [0.18, 4.82], [0.05, 4.94], [0.05, 5.08], [0.001, 5.26]], 7, K),
    box(1.24, 0.036, 0.036, 0, 2.45, 0, K), box(1.24, 0.036, 0.036, 0, 3.45, 0, K), box(0.03, 0.03, 0.5, 0, 3.5, 0, K),
  ];
  return mergeGeometries(parts);
}
const acornGlobeMid = () => new THREE.LatheGeometry([[0.13, 3.95], [0.25, 4.17], [0.26, 4.33], [0.2, 4.7]].map(([r, y]) => new THREE.Vector2(r, y)), 8);

function acornGlobe() {
  // acorn-shaped clear/frosted globe: narrow neck in the fitter, full belly, rounded shoulder under the crown
  return new THREE.LatheGeometry([[0.001, 3.95], [0.13, 3.95], [0.2, 4.03], [0.25, 4.17], [0.26, 4.33], [0.25, 4.5], [0.23, 4.62], [0.2, 4.7], [0.001, 4.71]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
}
function cobraGeo() {
  const G = lin('#8a8d8f');
  const parts = [
    cyl(0.16, 0.14, 0.6, 8, 0, 0, 0, G),
    cyl(0.12, 0.08, 8.6, 8, 0, 0.6, 0, G),
  ];
  const arm = new THREE.CylinderGeometry(0.05, 0.06, 2.7, 6, 1, true);
  arm.rotateZ(-Math.PI / 2 + 0.08);
  arm.translate(1.35, 9.05, 0);
  parts.push(colored(arm, G));
  parts.push(box(0.8, 0.2, 0.36, 2.85, 9.12, 0, lin('#55595c')));
  return mergeGeometries(parts);
}
function cobraLens() {
  const g = new THREE.BoxGeometry(0.62, 0.05, 0.28);
  g.translate(2.85, 8.99, 0);
  return g;
}
function benchGeo() {
  const W = lin('#86613f'), I = lin('#1e2021');
  const parts = [];
  for (let i = 0; i < 3; i++) parts.push(box(1.8, 0.04, 0.12, 0, 0.45, -0.18 + i * 0.14, W));
  for (let i = 0; i < 2; i++) parts.push(box(1.8, 0.11, 0.035, 0, 0.62 + i * 0.16, 0.27 + i * 0.03, W));
  for (const sx of [-0.78, 0.78]) {
    parts.push(box(0.06, 0.45, 0.06, sx, 0.225, -0.2, I));
    parts.push(box(0.06, 0.85, 0.06, sx, 0.425, 0.25, I));
    parts.push(box(0.06, 0.05, 0.55, sx, 0.43, 0.02, I));
    parts.push(box(0.06, 0.04, 0.42, sx, 0.66, -0.05, I)); // armrest
  }
  return mergeGeometries(parts);
}
function binGeo() {
  const K = lin('#1f2422');
  return mergeGeometries([cyl(0.3, 0.3, 0.9, 12, 0, 0, 0, K), cyl(0.33, 0.28, 0.12, 12, 0, 0.9, 0, lin('#2a302d'))]);
}
function instanced(geo, mat, list, parent, cast = false, dist = 0) {
  const n = list.length;
  if (!n) return null;
  const im = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const it = list[i];
    p.set(it.x, it.y || 0, it.z);
    q.setFromAxisAngle(Y, it.ry || 0);
    s.setScalar(it.s || 1);
    m.compose(p, q, s);
    im.setMatrixAt(i, m);
    if (it.c) im.setColorAt(i, it.c);
  }
  im.castShadow = cast;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  if (dist) return cullStatic(im, dist, parent);
  parent.add(im);
  return im;
}

export function buildProps(ctx, parent, helpers) {
  const { data, quality } = ctx;
  const detail = quality.detail || 'high';
  const { inBuilding, nearestSeg, segGrid } = helpers;

  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.6 });
  const furn = snowCap(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 }), ctx.uniforms, 'world-furn-snow-v1');
  const poolMat = new THREE.MeshBasicMaterial({ map: null, color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 });

  const acorns = [], cobras = [];
  const lampGrid = new Grid(40);
  const addLamp = (x, z, preferCobra) => {
    const ns = nearestSeg(x, z, 14, (s) => s.major);
    if (ns && (preferCobra || ns.d < ns.s.hw + 5)) {
      // face the road
      let fx = ns.qx - x, fz = ns.qz - z;
      const l = Math.hypot(fx, fz);
      if (l < 0.3) { fx = ns.s.nx; fz = ns.s.nz; } else { fx /= l; fz /= l; }
      const ry = -Math.atan2(fz, fx);
      cobras.push({ x, z, ry, hx: x + fx * 2.85, hz: z + fz * 2.85 });
      ctx.collide.addCircle(x, z, 0.18, 0, 9.5);
    } else {
      acorns.push({ x, z, ry: hash2(x, z) * 6.28 });
      ctx.collide.addCircle(x, z, 0.2, 0, 4.9);
    }
    lampGrid.add(x, z, [x, z]);
  };
  const lampNear = (x, z, d) => lampGrid.query(x, z, d, (p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < d * d);

  const L = data.lamps || [];
  for (let i = 0; i < L.length; i += 2) addLamp(L[i], L[i + 1], false);

  // extra lamps along footways and arterials
  if (detail === 'high' || detail === 'med') {
    const cap = detail === 'high' ? 1500 : 600;
    let added = 0;
    for (const r of data.roads) {
      if (added >= cap) break;
      const major = r.t === 'primary' || r.t === 'secondary';
      const foot = (r.t === 'footway' || r.t === 'cycleway' || r.t === 'pedestrian') && r.fw !== 'crossing' && (r.w || 2) >= 2;
      const minor = r.t === 'tertiary' || r.t === 'residential' || r.t === 'unclassified';
      if (!major && !foot && !minor) continue;
      const spacing = major ? 38 : foot ? 34 : 42;
      const off = (Math.min(r.w || 2, 14) / 2) + (major ? 1.4 : 0.8);
      const p = r.p;
      let acc = spacing * 0.5, side = 1;
      for (let i = 0; i < p.length / 2 - 1; i++) {
        const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1e-3) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        let t = spacing - acc;
        while (t < len) {
          const x = ax + dx * t + dz * off * side, z = az + dz * t - dx * off * side;
          side = -side;
          if (!lampNear(x, z, foot ? 16 : 22) && !inBuilding(x, z)) {
            if (!helpers.onAnyWay(x, z, 0.4)) { addLamp(x, z, major); added++; }
          }
          t += spacing;
        }
        acc = (acc + len) % spacing;
      }
    }
  }

  const tex = helpers.textures;
  poolMat.map = tex.pool;
  // ---- lamps: post + emissive globe/lens merged into one geometry (aEm = 1 on the glowing part),
  // hi/lo LOD with distance culling (was ~640k triangles drawn at every distance)
  const uLampI = { value: 0.05 };
  const lampMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.6 });
  patch(lampMat, {
    key: 'world-lamp-v2',
    uniforms: { uLampI },
    // aEm: 1 = glowing globe, -1 = acorn post (catches its own globe's light, strongest near the top), 0 = plain
    vertexPars: 'attribute float aEm; varying float vEm; varying float vPost;',
    vBegin: 'vEm = max(aEm, 0.0); vPost = aEm < -0.5 ? 0.25 + 0.75 * smoothstep(1.0, 4.1, position.y) : 0.0;',
    fragmentPars: 'uniform float uLampI; varying float vEm; varying float vPost;',
    frag: {
      metalnessmap_fragment: { after: 'metalnessFactor = mix(metalnessFactor, 0.0, vEm); roughnessFactor = mix(roughnessFactor, 0.3, vEm);' },
      emissivemap_fragment: { after: 'totalEmissiveRadiance += (vEm + vPost * 0.0036 * (0.35 + 0.65 * abs(normal.z) + 0.8 * max(normal.y, 0.0))) * vec3(1.0, 0.76, 0.46) * uLampI;' },
    },
  });
  const withEm = (g, e) => { g.setAttribute('aEm', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(e), 1)); return g; };
  const GLOW = lin('#f4efe4'), KK = lin('#17191a'), GG = lin('#8a8d8f');
  const acornHi = mergeGeometries([withEm(acornGeo(), -1), withEm(colored(acornGlobe(), GLOW), 1)]);
  const acornMd = mergeGeometries([withEm(acornMid(), -1), withEm(colored(acornGlobeMid(), GLOW), 1)]);
  const oct = new THREE.OctahedronGeometry(0.3, 0); oct.scale(0.85, 1.3, 0.85); oct.translate(0, 4.33, 0);
  const acornLo = mergeGeometries([withEm(cyl(0.12, 0.07, 4.0, 5, 0, 0, 0, KK), 0), withEm(colored(oct, GLOW), 1)]);
  const cobraHi = mergeGeometries([withEm(cobraGeo(), 0), withEm(colored(cobraLens(), GLOW), 1)]);
  const arm = new THREE.BoxGeometry(2.8, 0.1, 0.1); arm.translate(1.4, 9.05, 0);
  const cobraLo = mergeGeometries([withEm(cyl(0.14, 0.08, 9.2, 5, 0, 0, 0, GG), 0), withEm(colored(arm, GG), 0), withEm(colored(cobraLens(), GLOW), 1)]);
  for (const g of [acornHi, acornMd, acornLo, cobraHi, cobraLo]) g.computeBoundingSphere();
  const lampSets = [];
  const lm4 = new THREE.Matrix4(), lq = new THREE.Quaternion(), lv = new THREE.Vector3(), ls = new THREE.Vector3(1, 1, 1), LY = new THREE.Vector3(0, 1, 0), lc = new THREE.Color(1, 1, 1);
  const mkSet = (hiG, loG, mat, list, cast, midG) => {
    const set = new InstanceSet(hiG, loG, mat, Math.max(1, list.length));
    if (midG) set.setMid(midG, 45);
    for (const it of list) { lv.set(it.x, 0, it.z); lq.setFromAxisAngle(LY, it.ry || 0); set.add(lm4.compose(lv, lq, ls), lc, it.x, it.z); }
    set.finalize(parent, cast);
    lampSets.push(set);
    return set;
  };
  mkSet(acornHi, acornLo, lampMat, acorns, detail === 'high', acornMd);
  mkSet(cobraHi, cobraLo, lampMat, cobras, detail === 'high');
  const bannerSets = [];
  if (detail !== 'low') {
    const mask = bannerMask();
    const withB = acorns.filter((a) => hash2(a.x * 0.7, a.z * 1.3) < 0.75);
    bannerSets.push(mkSet(bannerGeo(1), null, bannerMat(ctx, mask, '#0c0c0c', '#cfb991', 'world-banner-k'), withB, false));
    bannerSets.push(mkSet(bannerGeo(-1), null, bannerMat(ctx, mask, '#c9a861', '#101010', 'world-banner-g'), withB, false));
  }
  const lampHiD = detail === 'high' ? 230 : 160, lampLoD = Math.min(1100, ctx.quality.drawDistance || 1100), bannerD = detail === 'high' ? 240 : 150;
  let lampLX = Infinity, lampLZ = Infinity, lampT = 0;

  // light pools
  const pools = [];
  for (const a of acorns) pools.push({ x: a.x, z: a.z, y: 0.11, s: 5 });
  for (const c of cobras) pools.push({ x: c.hx, z: c.hz, y: 0.11, s: 9 });
  const pg = new THREE.PlaneGeometry(2, 2); pg.rotateX(-Math.PI / 2);
  const poolMesh = instanced(pg, poolMat, pools, parent, false);
  if (poolMesh) { poolMesh.receiveShadow = false; poolMesh.renderOrder = 2; poolMesh.visible = false; }

  // benches: orient parallel to nearest footway
  const benches = [];
  const B = data.benches || [];
  const orient = (x, z) => {
    const ns = nearestSeg(x, z, 10, (s) => !s.veh);
    if (!ns) return hash2(x, z) * 6.28;
    let ry = -Math.atan2(ns.s.dz, ns.s.dx);
    // backrest (+z local) should face away from the path
    const fx = x - ns.qx, fz = z - ns.qz;
    const bz = Math.cos(ry), bx = Math.sin(ry); // local +z in world after rotation: (sin ry, cos ry)
    if (fx * bx + fz * bz < 0) ry += Math.PI;
    return ry;
  };
  for (let i = 0; i < B.length; i += 2) benches.push({ x: B[i], z: B[i + 1], ry: orient(B[i], B[i + 1]) });
  if (detail === 'high') {
    const r = rng(0.555);
    let n = 0;
    for (const rd of data.roads) {
      if (n > 260) break;
      if (rd.t !== 'footway' || rd.fw || (rd.w || 2) < 2.6 || r() > 0.18) continue;
      const p = rd.p;
      if (p.length < 4) continue;
      const i = Math.floor(r() * (p.length / 2 - 1));
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 6) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len, side = r() < 0.5 ? 1 : -1, off = (rd.w || 2.6) / 2 + 0.75;
      const x = (ax + bx) / 2 + dz * off * side, z = (az + bz) / 2 - dx * off * side;
      if (inBuilding(x, z) || helpers.onAnyWay(x, z, 0.3)) continue;
      benches.push({ x, z, ry: orient(x, z) });
      n++;
    }
  }
  instanced(benchGeo(), furn, benches, parent, false, 320);
  for (const b of benches) ctx.collide.addBox(b.x, b.z, 1.85, 0.65, b.ry, 0, 0.85);

  // bins (data + one beside some benches)
  const bins = [];
  const BI = data.bins || [];
  for (let i = 0; i < BI.length; i += 2) bins.push({ x: BI[i], z: BI[i + 1], ry: 0 });
  for (let i = 0; i < benches.length; i += 3) {
    const b = benches[i];
    bins.push({ x: b.x + Math.cos(b.ry) * 1.4, z: b.z - Math.sin(b.ry) * 1.4, ry: 0 });
  }
  instanced(binGeo(), furn, bins, parent, false, 260);
  for (const b of bins) ctx.collide.addCircle(b.x, b.z, 0.32, 0, 1);

  // traffic signals: see signals.js (mast-arm signals with cycling heads and street-name signs)


  return {
    lamps: acorns.length + cobras.length,
    update(dt, env) {
      const n = env.night ?? ctx.uniforms.uNight.value;
      uLampI.value = 0.05 + n * 4.4;
      const pp = env.player, px = pp ? pp.x : 0, pz = pp ? pp.z : 0;
      lampT += dt;
      const mv = (px - lampLX) ** 2 + (pz - lampLZ) ** 2;
      if (mv > 144 || (lampT > 2 && mv > 4) || lampLX === Infinity) {
        lampLX = px; lampLZ = pz; lampT = 0;
        lampSets[0].update(px, pz, lampHiD, lampLoD); lampSets[1].update(px, pz, lampHiD, lampLoD);
        for (const b of bannerSets) b.update(px, pz, bannerD, 0);
      }
      poolMat.opacity = Math.min(1, n * 1.1) * 0.38;
      if (poolMesh) poolMesh.visible = n > 0.03;
    },
  };
}
