// Street furniture: acorn post lamps (campus), cobra-head poles (arterials), light pools, benches, bins, signals.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash2, rng, Grid } from './util.js';
import { patch } from './shaders.js';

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

function acornGeo() {
  const K = lin('#17191a');
  const parts = [
    cyl(0.2, 0.16, 0.5, 10, 0, 0, 0, K),
    cyl(0.12, 0.1, 0.18, 10, 0, 0.5, 0, K),
    cyl(0.075, 0.06, 3.0, 8, 0, 0.68, 0, K),
    cyl(0.1, 0.12, 0.1, 10, 0, 3.68, 0, K),
    cyl(0.16, 0.2, 0.12, 10, 0, 3.78, 0, K), // fitter under globe
  ];
  // cap + finial above globe (globe centre ~4.25)
  const cap = new THREE.ConeGeometry(0.26, 0.22, 10); cap.translate(0, 4.72, 0); parts.push(colored(cap, K));
  const fin = new THREE.ConeGeometry(0.05, 0.25, 6); fin.translate(0, 4.95, 0); parts.push(colored(fin, K));
  for (const y of [2.45, 3.45]) { const br = new THREE.BoxGeometry(1.2, 0.035, 0.035); br.translate(0, y, 0); parts.push(colored(br, K)); }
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
    uniforms: { uTime: ctx.uniforms.uTime, uBg: { value: new THREE.Color(bg) }, uFg: { value: new THREE.Color(fg) } },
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
    fragmentPars: 'uniform vec3 uBg; uniform vec3 uFg;',
    frag: { color_fragment: { after: 'vec2 bu2_ = vMapUv; if (!gl_FrontFacing) bu2_.x = 1.0 - bu2_.x; float bm_ = texture2D(map, bu2_).r; diffuseColor.rgb = mix(uBg, uFg, bm_);' } },
  });
}

function acornGlobe() {
  const g = new THREE.SphereGeometry(0.27, 12, 8);
  g.scale(1, 1.35, 1);
  g.translate(0, 4.27, 0);
  return g;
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
function signalGeo() {
  const Y = lin('#2b2d2e');
  const parts = [cyl(0.14, 0.11, 6.4, 8, 0, 0, 0, Y)];
  const arm = new THREE.CylinderGeometry(0.06, 0.08, 6.0, 6, 1, true);
  arm.rotateZ(-Math.PI / 2);
  arm.translate(3.0, 6.1, 0);
  parts.push(colored(arm, Y));
  // two signal heads on the arm + one on the pole
  for (const x of [2.6, 5.2]) parts.push(box(0.36, 1.05, 0.32, x, 5.45, 0, lin('#1d1f1c')));
  parts.push(box(0.32, 0.95, 0.3, 0.3, 3.3, 0, lin('#1d1f1c')));
  return mergeGeometries(parts);
}

function instanced(geo, mat, list, parent, cast = false) {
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
  parent.add(im);
  return im;
}

export function buildProps(ctx, parent, helpers) {
  const { data, quality } = ctx;
  const detail = quality.detail || 'high';
  const { inBuilding, nearestSeg, segGrid } = helpers;

  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.6 });
  const furn = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 });
  const globeMat = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.3, metalness: 0, emissive: 0xffc27a, emissiveIntensity: 0.05, transparent: false });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0xd8d6cf, roughness: 0.25, metalness: 0, emissive: 0xffb466, emissiveIntensity: 0.05 });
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
  instanced(acornGeo(), metal, acorns, parent, detail === 'high');
  instanced(acornGlobe(), globeMat, acorns, parent, false);
  instanced(cobraGeo(), metal, cobras, parent, detail === 'high');
  instanced(cobraLens(), lensMat, cobras, parent, false);
  if (detail !== 'low') {
    const mask = bannerMask();
    const withB = acorns.filter((a) => hash2(a.x * 0.7, a.z * 1.3) < 0.75);
    instanced(bannerGeo(1), bannerMat(ctx, mask, '#0c0c0c', '#cfb991', 'world-banner-k'), withB, parent, false);
    instanced(bannerGeo(-1), bannerMat(ctx, mask, '#c9a861', '#101010', 'world-banner-g'), withB, parent, false);
  }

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
  instanced(benchGeo(), furn, benches, parent, false);
  for (const b of benches) ctx.collide.addBox(b.x, b.z, 1.85, 0.65, b.ry, 0, 0.85);

  // bins (data + one beside some benches)
  const bins = [];
  const BI = data.bins || [];
  for (let i = 0; i < BI.length; i += 2) bins.push({ x: BI[i], z: BI[i + 1], ry: 0 });
  for (let i = 0; i < benches.length; i += 3) {
    const b = benches[i];
    bins.push({ x: b.x + Math.cos(b.ry) * 1.4, z: b.z - Math.sin(b.ry) * 1.4, ry: 0 });
  }
  instanced(binGeo(), furn, bins, parent, false);
  for (const b of bins) ctx.collide.addCircle(b.x, b.z, 0.32, 0, 1);

  // traffic signals
  const signals = [], sigLights = [];
  const SG = data.signals || [];
  const cRed = new THREE.Color(3.2, 0.25, 0.15), cGreen = new THREE.Color(0.2, 3.0, 1.2), cAmber = new THREE.Color(3.0, 1.6, 0.1);
  for (let i = 0; i < SG.length; i += 2) {
    const x = SG[i], z = SG[i + 1];
    const ns = nearestSeg(x, z, 30, (s) => s.veh);
    let ry = hash2(x, z) * 6.28, px = x, pz = z;
    if (ns) {
      // put the pole at the kerb, arm across the road
      let fx = ns.qx - x, fz = ns.qz - z;
      const l = Math.hypot(fx, fz);
      if (l < 0.5) { fx = ns.s.nx; fz = ns.s.nz; px = ns.qx - fx * (ns.s.hw + 1.2); pz = ns.qz - fz * (ns.s.hw + 1.2); }
      else { fx /= l; fz /= l; if (l < ns.s.hw + 1) { px = ns.qx - fx * (ns.s.hw + 1.2); pz = ns.qz - fz * (ns.s.hw + 1.2); } }
      ry = -Math.atan2(fz, fx);
    }
    signals.push({ x: px, z: pz, ry });
    ctx.collide.addCircle(px, pz, 0.2, 0, 6.5);
    const h = hash2(x, z);
    const col = h < 0.45 ? cRed : h < 0.9 ? cGreen : cAmber;
    const yOff = col === cRed ? 0.3 : col === cAmber ? 0 : -0.3;
    const cs = Math.cos(ry), sn = Math.sin(ry);
    // local (lx, 0, lz) -> world (x + lx cos - lz... ) ; with rotation ry about Y: wx = lx*cos(ry) + lz*sin(ry), wz = -lx*sin(ry) + lz*cos(ry)
    for (const lx of [2.6, 5.2]) {
      const lz = -0.17;
      sigLights.push({ x: px + lx * cs + lz * sn, z: pz - lx * sn + lz * cs, y: 5.45 + yOff, ry, c: col });
    }
  }
  instanced(signalGeo(), metal, signals, parent, detail === 'high');
  const lg = new THREE.SphereGeometry(0.1, 8, 6);
  lg.scale(1, 1, 0.5);
  const sigMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  instanced(lg, sigMat, sigLights, parent, false);

  return {
    lamps: acorns.length + cobras.length,
    update(dt, env) {
      const n = env.night ?? ctx.uniforms.uNight.value;
      globeMat.emissiveIntensity = 0.05 + n * 4.1;
      lensMat.emissiveIntensity = 0.05 + n * 5.25;
      poolMat.opacity = Math.min(1, n * 1.1) * 0.38;
      if (poolMesh) poolMesh.visible = n > 0.03;
    },
  };
}
