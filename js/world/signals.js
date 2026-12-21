// US mast-arm traffic signals at data.signals junctions: black poles, long mast arms over the lanes, 3-lens heads
// with yellow-bordered backplates cycling per intersection (25 s green / 4 s amber / 29 s red, cross street opposite),
// pedestrian signal heads, green street-name signs from the real road names, and green bike-conflict paint at
// State St & Grant St.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cullStatic } from './instances.js';
import { hash2, Batch } from './util.js';
import { patch } from './shaders.js';
import { layerY } from './ground.js';

const tmpC = new THREE.Color();
const lin = (h) => { tmpC.set(h); return [tmpC.r, tmpC.g, tmpC.b]; };

function colored(g, c) {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[3 * i] = c[0]; a[3 * i + 1] = c[1]; a[3 * i + 2] = c[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const box = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return colored(g, c); };

export function abbreviate(n) {
  if (!n) return null;
  return n
    .replace(/\bStreet\b/g, 'St').replace(/\bAvenue\b/g, 'Ave').replace(/\bRoad\b/g, 'Rd').replace(/\bDrive\b/g, 'Dr')
    .replace(/\bBoulevard\b/g, 'Blvd').replace(/\bLane\b/g, 'Ln').replace(/\bCourt\b/g, 'Ct').replace(/\bPlace\b/g, 'Pl')
    .replace(/\bParkway\b/g, 'Pkwy').replace(/\bHighway\b/g, 'Hwy')
    .replace(/^West\b/, 'W').replace(/^North\b/, 'N').replace(/^South\b/, 'S').replace(/^East\b/, 'E');
}

const ARM_Y = 6.3;
const CYCLE = 58;

function poleGeo() {
  const K = lin('#141516');
  const base = new THREE.CylinderGeometry(0.26, 0.3, 0.5, 10); base.translate(0, 0.25, 0);
  const pole = new THREE.CylinderGeometry(0.12, 0.17, 7.0, 10); pole.translate(0, 3.5, 0);
  const cap = new THREE.SphereGeometry(0.13, 8, 6); cap.translate(0, 7.0, 0);
  const g = mergeGeometries([colored(base, K), colored(pole, K), colored(cap, K)]);
  g.computeBoundingSphere();
  return g;
}
function armGeo() { // unit length along +x (scaled per instance)
  const g = new THREE.CylinderGeometry(0.06, 0.1, 1, 8);
  g.rotateZ(-Math.PI / 2);
  g.translate(0.5, ARM_Y, 0);
  const r = colored(g, lin('#141516'));
  r.computeBoundingSphere();
  return r;
}
// head: lenses face +z; centred at origin (instance places it under the arm)
function headGeo() {
  const Y = lin('#e8b81c'), K = lin('#0f1010');
  // black backplate; the yellow retroreflective border is on the front face only (the back reads plain black)
  const PW = 0.62, PH = 1.36, BW = 0.055, fz = -0.152;
  const P = [
    box(PW, PH, 0.03, 0, 0, -0.17, K), box(0.4, 1.14, 0.32, 0, 0, 0, K), box(0.05, 0.3, 0.05, 0, 0.72, -0.02, K),
    box(PW, BW, 0.008, 0, PH / 2 - BW / 2, fz, Y), box(PW, BW, 0.008, 0, -PH / 2 + BW / 2, fz, Y),
    box(BW, PH - 2 * BW, 0.008, PW / 2 - BW / 2, 0, fz, Y), box(BW, PH - 2 * BW, 0.008, -PW / 2 + BW / 2, 0, fz, Y),
  ];
  for (const y of [0.37, 0, -0.37]) {
    const v = new THREE.CylinderGeometry(0.15, 0.15, 0.2, 10, 1, true, -Math.PI / 2, Math.PI);
    v.rotateX(Math.PI / 2); v.translate(0, y + 0.02, 0.25);
    P.push(colored(v, K));
  }
  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  return g;
}
function pedHeadGeo() {
  const K = lin('#121212');
  const g = mergeGeometries([box(0.38, 0.4, 0.26, 0, 0, 0, K), box(0.42, 0.06, 0.2, 0, 0.23, 0.05, K)]);
  g.computeBoundingSphere();
  return g;
}

function lensMaterial(ctx) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
  return patch(m, {
    key: 'world-siglens-v1',
    uniforms: { uTime: ctx.uniforms.uTime },
    vertexPars: 'uniform float uTime; attribute vec2 iSig; varying vec3 vLens;',
    vBegin: `
      float t_ = mod(uTime + iSig.y, ${CYCLE.toFixed(1)});
      float st_ = t_ < 25.0 ? 2.0 : (t_ < 29.0 ? 1.0 : 0.0);
      float on_;
      vec3 base_;
      if (iSig.x < 2.5) {
        on_ = 1.0 - step(0.5, abs(iSig.x - st_));
        base_ = iSig.x < 0.5 ? vec3(1.0, 0.07, 0.03) : (iSig.x < 1.5 ? vec3(1.0, 0.5, 0.03) : vec3(0.08, 1.0, 0.55));
      } else if (iSig.x < 3.5) { on_ = step(1.5, st_); base_ = vec3(0.85, 0.92, 1.0); }      // WALK
      else { on_ = 1.0 - step(1.5, st_); base_ = vec3(1.0, 0.42, 0.05); }                    // DON'T WALK hand
      vLens = base_ * mix(0.05, 3.0, on_);
    `,
    fragmentPars: 'varying vec3 vLens;',
    frag: { color_fragment: { after: 'diffuseColor.rgb = vLens;' } },
  });
}

// green street-name sign atlas (canvas text; harmless no-op under a headless fake canvas)
function signAtlas(names) {
  const W = 1024, CH = 64, CW = 256, cols = W / CW;
  const rows = Math.max(1, Math.ceil(names.length / cols));
  let H = 64; while (H < rows * CH) H *= 2;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const cells = new Map();
  names.forEach((n, i) => {
    const cx = (i % cols) * CW, cy = Math.floor(i / cols) * CH;
    g.fillStyle = '#1d6b3c'; g.fillRect(cx, cy, CW, CH);
    g.strokeStyle = '#f2f2f2'; g.lineWidth = 4; g.strokeRect(cx + 5, cy + 5, CW - 10, CH - 10);
    g.fillStyle = '#ffffff';
    g.font = 'bold 38px "Highway Gothic", "Roadgeek 2005", Arial, Helvetica, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 38;
    while (fs > 18 && (g.measureText(n).width || 0) > CW - 26) { fs -= 2; g.font = `bold ${fs}px Arial, Helvetica, sans-serif`; }
    g.fillText(n, cx + CW / 2, cy + CH / 2 + 2);
    cells.set(n, { u0: cx / W, u1: (cx + CW) / W, v0: 1 - (cy + CH) / H, v1: 1 - cy / H });
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, cells };
}

export function buildSignals(ctx, parent, helpers) {
  const { data } = ctx;
  const { segGrid } = helpers;
  const SG = data.signals || [];
  const junctions = [];
  // ---- cluster signal nodes into junctions and find the roads that meet there
  for (let i = 0; i < SG.length; i += 2) {
    const x = SG[i], z = SG[i + 1];
    if (junctions.some((j) => (j.x - x) ** 2 + (j.z - z) ** 2 < 24 * 24)) continue;
    const byRoad = new Map();
    segGrid.query(x, z, 16, (s) => {
      if (!s.veh) return;
      const l2 = (s.bx - s.ax) ** 2 + (s.bz - s.az) ** 2;
      let t = ((x - s.ax) * (s.bx - s.ax) + (z - s.az) * (s.bz - s.az)) / l2; t = Math.max(0, Math.min(1, t));
      const qx = s.ax + (s.bx - s.ax) * t, qz = s.az + (s.bz - s.az) * t;
      const d = Math.hypot(qx - x, qz - z);
      if (d > s.hw + 6) return;
      const e = byRoad.get(s.id);
      if (!e || d < e.d) byRoad.set(s.id, { s, d, qx, qz });
    });
    if (!byRoad.size) continue;
    const list = [...byRoad.values()].sort((a, b) => b.s.hw - a.s.hw || a.d - b.d);
    const r1 = list[0];
    let r2 = null, best = 0.45;
    for (const e of list) {
      const c = Math.abs(r1.s.dx * e.s.dz - r1.s.dz * e.s.dx);
      if (c > best) { best = c; r2 = e; }
    }
    // name of the cross street: prefer a named way of the same direction family
    const nameOf = (e) => {
      if (!e) return null;
      let n = data.roads[e.s.id].n;
      if (!n) for (const o of list) if (Math.abs(o.s.dx * e.s.dx + o.s.dz * e.s.dz) > 0.85 && data.roads[o.s.id].n) { n = data.roads[o.s.id].n; break; }
      return abbreviate(n);
    };
    // junction centre: intersection of the two centrelines (falls back to the signal node)
    let jx = r1.qx, jz = r1.qz;
    if (r2) {
      const ax = r1.s.ax, az = r1.s.az, dx1 = r1.s.dx, dz1 = r1.s.dz, bx = r2.s.ax, bz = r2.s.az, dx2 = r2.s.dx, dz2 = r2.s.dz;
      const den = dx1 * dz2 - dz1 * dx2;
      if (Math.abs(den) > 1e-3) {
        const t = ((bx - ax) * dz2 - (bz - az) * dx2) / den;
        const px = ax + dx1 * t, pz = az + dz1 * t;
        if (Math.hypot(px - x, pz - z) < 20) { jx = px; jz = pz; }
      }
    }
    // per-leg names: a street can change name at the junction (e.g. Mitch Daniels Blvd -> W State St)
    const legs = { 1: { 1: null, '-1': null }, 2: { 1: null, '-1': null } };
    const fams = [[1, r1], [2, r2]];
    for (const e of list) {
      const n = data.roads[e.s.id].n;
      if (!n) continue;
      for (const [f, ref] of fams) {
        if (!ref) continue;
        if (Math.abs(e.s.dx * ref.s.dx + e.s.dz * ref.s.dz) < 0.8) continue;
        // which side of the junction does this way extend to?
        const mx = (e.s.ax + e.s.bx) / 2 - jx, mz = (e.s.az + e.s.bz) / 2 - jz;
        const side = mx * ref.s.dx + mz * ref.s.dz >= 0 ? 1 : -1;
        if (!legs[f][side]) legs[f][side] = abbreviate(n);
      }
    }
    const legName = (f, side) => legs[f][side] || legs[f][-side] || (f === 1 ? nameOf(r1) : nameOf(r2));
    junctions.push({ x: jx, z: jz, r1, r2, n1: nameOf(r1), n2: nameOf(r2), legName, legs, phase: hash2(jx, jz) * CYCLE });
  }

  // ---- place poles/arms/heads
  const poles = [], arms = [], heads = [], lenses = [], peds = [], pedLenses = [], signs = [];
  const addArm = (J, P, dAlong, hwAcross, face, phase, crossName) => {
    // arm from pole P toward the road centreline (perpendicular to dAlong), over the lanes
    let wx = J.x - P[0], wz = J.z - P[1];
    const along = wx * dAlong[0] + wz * dAlong[1];
    wx -= along * dAlong[0]; wz -= along * dAlong[1];
    const dist = Math.hypot(wx, wz) || 1;
    wx /= dist; wz /= dist;
    const L = Math.min(15, Math.max(4.5, dist + hwAcross * 0.15));
    poles.push({ x: P[0], z: P[1], ry: 0 });
    ctx.collide.addCircle(P[0], P[1], 0.22, 0, 7.2);
    const ryArm = -Math.atan2(wz, wx);
    arms.push({ x: P[0], z: P[1], ry: ryArm, sx: L });
    const nH = Math.max(2, Math.min(4, Math.round((hwAcross * 2) / 3.4)));
    const ryFace = Math.atan2(face[0], face[1]); // local +z -> face
    for (let k = 0; k < nH; k++) {
      const t = L * (0.42 + (0.55 * k) / Math.max(1, nH - 1));
      const hx = P[0] + wx * t, hz = P[1] + wz * t, hy = ARM_Y - 0.78;
      heads.push({ x: hx, y: hy, z: hz, ry: ryFace });
      for (let li = 0; li < 3; li++) {
        const ly = hy + 0.37 - li * 0.37;
        lenses.push({ x: hx + face[0] * 0.17, y: ly, z: hz + face[1] * 0.17, ry: ryFace, type: li === 0 ? 0 : li === 1 ? 1 : 2, phase });
      }
    }
    if (crossName) signs.push({ x: P[0] + wx * 2.1, z: P[1] + wz * 2.1, y: ARM_Y - 0.42, ax: wx, az: wz, name: crossName });
    // pedestrian head on the pole, facing across the road it spans (walk with the parallel traffic phase)
    const pPhase = phase + CYCLE / 2;
    const pf = [wx, wz];
    const ryP = Math.atan2(pf[0], pf[1]);
    peds.push({ x: P[0] + pf[0] * 0.3, y: 3.0, z: P[1] + pf[1] * 0.3, ry: ryP });
    pedLenses.push({ x: P[0] + pf[0] * 0.44, y: 2.91, z: P[1] + pf[1] * 0.44, ry: ryP, type: 3, phase: pPhase });
    pedLenses.push({ x: P[0] + pf[0] * 0.44, y: 3.09, z: P[1] + pf[1] * 0.44, ry: ryP, type: 4, phase: pPhase });
  };
  for (const J of junctions) {
    const d1 = [J.r1.s.dx, J.r1.s.dz], h1 = J.r1.s.hw;
    if (J.r2) {
      const d2 = [J.r2.s.dx, J.r2.s.dz], h2 = J.r2.s.hw;
      const sn = Math.max(0.35, Math.abs(d1[0] * d2[1] - d1[1] * d2[0]));
      const U = (h2 + 1.8) / sn, V = (h1 + 1.8) / sn;
      const corner = (a, b) => [J.x + a * U * d1[0] + b * V * d2[0], J.z + a * U * d1[1] + b * V * d2[1]];
      // arms over road 1 (serving road-1 traffic; far-side heads face oncoming), sign names road 2
      for (const [a, b] of [[1, 1], [-1, -1]]) addArm(J, corner(a, b), d1, h1, [-a * d1[0], -a * d1[1]], J.phase, J.legName(2, b));
      for (const [a, b] of [[1, -1], [-1, 1]]) addArm(J, corner(a, b), d2, h2, [-b * d2[0], -b * d2[1]], J.phase + CYCLE / 2, J.legName(1, a));
    } else {
      const nx = d1[1], nz = -d1[0];
      for (const sd of [1, -1]) addArm(J, [J.x + nx * (h1 + 1.8) * sd + d1[0] * 6 * sd, J.z + nz * (h1 + 1.8) * sd + d1[1] * 6 * sd], d1, h1, [-sd * d1[0], -sd * d1[1]], J.phase, null);
    }
  }

  // ---- meshes
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const inst = (geo, mat, list, cast, attr) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => { p.set(it.x, it.y || 0, it.z); q.setFromAxisAngle(Y, it.ry || 0); s.set(it.sx || 1, 1, 1); im.setMatrixAt(i, m4.compose(p, q, s)); });
    if (attr) {
      const a = new Float32Array(list.length * 2);
      list.forEach((it, i) => { a[2 * i] = it.type; a[2 * i + 1] = it.phase; });
      geo.setAttribute('iSig', new THREE.InstancedBufferAttribute(a, 2));
    }
    im.castShadow = cast; im.receiveShadow = !attr;
    return cullStatic(im, attr ? 520 : 800, parent);
  };
  const shadows = (ctx.quality.detail || 'high') === 'high';
  inst(poleGeo(), metal, poles, shadows);
  inst(armGeo(), metal, arms, shadows);
  inst(headGeo(), metal, heads, shadows);
  inst(pedHeadGeo(), metal, peds, false);
  const lensMat = lensMaterial(ctx);
  const lg = new THREE.CircleGeometry(0.115, 12);
  inst(lg, lensMat, lenses, false, true);
  const pg = new THREE.PlaneGeometry(0.24, 0.15);
  // hand (upper) and walking person (lower) symbols
  inst(pg, lensMaterial(ctx), pedLenses, false, true);

  // street-name signs (double-sided via two back-to-back quads, readable both ways)
  if (signs.length) {
    const names = [...new Set(signs.map((sg) => sg.name))];
    const { tex, cells } = signAtlas(names);
    const B = new Batch();
    for (const sg of signs) {
      const c = cells.get(sg.name);
      const w = Math.min(3.0, 0.5 + sg.name.length * 0.16), h = 0.42;
      const tx = sg.ax, tz = sg.az; // sign runs along the arm
      const nx = tz, nz = -tx;
      for (const side of [1, -1]) {
        const o = B.n;
        const ux = tx * side, uz = tz * side;
        const off = 0.03 * side;
        const P = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
        const UV = [[c.u0, c.v0], [c.u1, c.v0], [c.u1, c.v1], [c.u0, c.v1]];
        for (let k = 0; k < 4; k++) B.vert(sg.x + ux * P[k][0] + nx * off, sg.y + P[k][1], sg.z + uz * P[k][0] + nz * off, nx * side, 0, nz * side, UV[k][0], UV[k][1], null);
        // winding so the face normal is (nx,nz)*side
        const ax = ux, az = uz; // right vector
        const cr = ax * nz * side - az * nx * side; // sign of (right x up) . n
        if (cr < 0) { B.tri(o, o + 1, o + 2); B.tri(o, o + 2, o + 3); } else { B.tri(o, o + 2, o + 1); B.tri(o, o + 3, o + 2); }
      }
    }
    const sm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1 });
    const mesh = new THREE.Mesh(B.toGeometry(), sm);
    mesh.matrixAutoUpdate = false;
    parent.add(mesh);
  }

  // ---- green bike-conflict paint + bike-lane dashes at State St & Grant St
  const allNames = (j) => [j.n1, j.n2, j.legs[1][1], j.legs[1][-1], j.legs[2][1], j.legs[2][-1]].map((n) => n || '');
  const sg = junctions.find((j) => allNames(j).some((n) => /State/.test(n)) && allNames(j).some((n) => /Grant/.test(n)));
  if (sg && sg.r2) {
    const B = new Batch({ aLayer: 1 });
    const y = layerY(16.2);
    const quad = (cx, cz, dx, dz, len, wid) => {
      const nx = dz, nz = -dx, o = B.n;
      const P = [[cx - dx * len / 2 - nx * wid / 2, cz - dz * len / 2 - nz * wid / 2], [cx + dx * len / 2 - nx * wid / 2, cz + dz * len / 2 - nz * wid / 2], [cx + dx * len / 2 + nx * wid / 2, cz + dz * len / 2 + nz * wid / 2], [cx - dx * len / 2 + nx * wid / 2, cz - dz * len / 2 + nz * wid / 2]];
      for (const v of P) B.vert(v[0], y, v[1], 0, 1, 0, 0, 0, null, { aLayer: [16.2] });
      const cy = (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]) - (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]);
      if (cy > 0) { B.tri(o, o + 1, o + 2); B.tri(o, o + 2, o + 3); } else { B.tri(o, o + 2, o + 1); B.tri(o, o + 3, o + 2); }
    };
    for (const [r, ro] of [[sg.r1, sg.r2], [sg.r2, sg.r1]]) {
      const dx = r.s.dx, dz = r.s.dz, nx = dz, nz = -dx, hw = r.s.hw, hwo = ro.s.hw;
      // only where OSM tags a painted bike lane (cycleway=lane|track): bk = 'forward,backward'
      const bk = String(data.roads[r.s.id]?.bk || '').split(',');
      for (const side of [1, -1]) {
        if (!/lane|track/.test(bk[side > 0 ? 1 : 0] || '')) continue;   // side -1 = right of the way's direction
        const lat = (hw - 1.1) * side;
        // dashed green through the junction box only; stops short of the crosswalks
        for (let t = -hwo + 0.8; t <= hwo - 0.8; t += 2.2) quad(sg.x + dx * t + nx * lat, sg.z + dz * t + nz * lat, dx, dz, 1.1, 1.4);
      }
    }
    const gm = new THREE.MeshStandardMaterial({ color: 0x3f8f52, roughness: 0.75, metalness: 0 });
    patch(gm, { key: 'world-bikegreen-v1', world: true, layerBias: true,
      uniforms: { tA: { value: helpers.textures.asphalt } }, fragmentPars: 'uniform sampler2D tA;',
      frag: { color_fragment: { after: 'float w_ = texture2D(tA, vWPos.xz * 0.31).r; diffuseColor.rgb *= 0.55 + 0.9 * w_;' } } });
    const mesh = new THREE.Mesh(B.toGeometry(), gm);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    parent.add(mesh);
  }
  return { junctions: junctions.length, heads: heads.length, signs: signs.length, stateGrant: !!sg };
}
