// Engineering Fountain (1989), Purdue Mall — rebuilt from reference photos (Commons: "Engineering Fountain
// Purdue University 2016 01/02", "Purdue Engineering Fountain, angle", "…at night").
//  * Four pylons in two mirrored pairs flanking the jet: a BIG blade (flat faces, straight inner edge, deep
//    concave outer edge flaring to a broad skirt ~3x the top width, top cut on a slant, high point inboard)
//    and a NARROW slab (1.0 x 1.2 m) standing just behind and inboard of it, with a copper-lined slot near
//    its top. Gap between the big blades ~3 m.
//  * Two DETACHED wing walls further out, each a concave quarter-round ramp (4.5 m -> 0.6 m over ~9 m) with an
//    openwork lattice band along its lower part under a wavy solid edge.
//  * Deep geometric relief on the lower ~4 m of the pylon faces (buff concrete, no metal).
//  * A brushed stainless cylinder throwing a wide frothy ~8.5 m jet that falls back onto a grate (no pool).
//  * Low long bench blocks on recessed feet with square inset motifs, as a broken ring with gaps at the paths.
//  * Tan running-bond pavers. Night: cyan jet lighting, gold LED dots in the slots. Far LOD past 150 m.
import * as THREE from 'three';
import {
  Merger, mat, concreteTex, noiseBump, paverTex, groundMat, polarRing, canvasTex, addPatch,
  curtainMat, createJets, makeNightList, addWeather, GOLD_LIGHT,
  addPhoto,
} from './_sharedA.js';

// local frame: x = across (pairs / wings left-right as seen from the Mall), z = along the Mall axis, y up
const GI = 1.5;                       // inner edge of the big blades (gap 3 m)
// The sculpture is 38 ft (11.6 m) tall (Purdue / Wikipedia): the big blades top out at that height.
const BH_IN = 11.6, BH_OUT = 11.0;    // big blade top: inner (high) / outer corner
const BT = 1.3, BB = 4.0;             // big blade top width / base (skirt) width
const BD = 0.6;                       // big blade half thickness (z)
const SL = { x: 1.25, z: 1.35, w: 1.0, d: 1.2 };  // narrow slab centre offset / section
const SL_H = [11.25, 10.7];           // slab heights (inboard high corner), left / right differ slightly
const W_IN = 5.4, W_OUT = 14.2, W_HI = 4.5, W_LO = 0.6, W_T = 0.25;   // wings
const CYL_R = 0.45, CYL_H = 2.2;
const PLAZA_R = 15.0;
const CS = 2.5;

const outerX = (y) => GI + BT + (BB - BT) * Math.pow(Math.max(0, 1 - y / BH_OUT), 3.0);   // concave flare
const wingTop = (t) => W_LO + (W_HI - W_LO) * Math.pow(1 - t, 2.1);                     // concave ramp, t: 0 inner -> 1 outer
const wingX = (t) => W_IN + (W_OUT - W_IN) * t;

function extrudeXY(pts, z0, z1) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) sh.lineTo(pts[i], pts[i + 1]);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, z0);
  return g;
}
/** +x big blade: front-view outline (CCW), extruded through z in [-BD, BD]. */
function bigBlade() {
  const p = [GI, 0];
  for (let i = 0; i <= 14; i++) { const y = (i / 14) * BH_OUT; p.push(outerX(y), y); }
  p.push(GI, BH_IN);
  return extrudeXY(p, -BD, BD);
}
/** Narrow slab with a slanted top (high inboard). */
function slab(cx, cz, h) {
  const x0 = cx - SL.w / 2, x1 = cx + SL.w / 2, hi = cx > 0;
  return extrudeXY([x0, 0, x1, 0, x1, hi ? h - 0.45 : h, x0, hi ? h : h - 0.45], cz - SL.d / 2, cz + SL.d / 2);
}
/** +x wing: solid top band with a wavy lower edge, a thin sill, and the outline for the openwork panel. */
function wingParts() {
  const N = 22, top = [], wave = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = wingX(t), y = wingTop(t);
    top.push([x, y]);
    const depth = 0.85 + 0.22 * Math.sin(x * 1.7) + 0.1 * Math.sin(x * 4.1);
    wave.push([x, Math.max(0.32, y - depth)]);
  }
  const post = [W_IN, 0, W_IN + 0.3, 0, W_IN + 0.3, W_HI - 0.05, W_IN, W_HI];
  const bandPoly = [];
  for (const [x, y] of wave) bandPoly.push(x, y);
  for (let i = top.length - 1; i >= 0; i--) bandPoly.push(top[i][0], top[i][1]);
  const sill = [W_IN, 0, W_OUT, 0, W_OUT, 0.32, W_IN, 0.32];
  const open = [];   // openwork panel outline between the sill and the wavy edge
  open.push(W_IN + 0.3, 0.3, W_OUT - 0.4, 0.3);
  for (let i = wave.length - 1; i >= 0; i--) if (wave[i][0] > W_IN + 0.3 && wave[i][0] < W_OUT - 0.4) open.push(wave[i][0], wave[i][1] + 0.02);
  return { post, bandPoly, sill, open };
}
function shapeGeo(pts) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) sh.lineTo(pts[i], pts[i + 1]);
  sh.closePath();
  return new THREE.ShapeGeometry(sh);
}
function uvScale(geo, s) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / s, uv.getY(i) / s);
  return geo;
}

// ---------------- canvas textures
/** Deep geometric relief: orthogonal grids, cross-hatching, stacked rectangles. Returns {map, bump}. 1 tile = 2 m. */
function reliefTextures() {
  const draw = (g, w, h, bump) => {
    g.fillStyle = bump ? '#909090' : '#e9dfcc'; g.fillRect(0, 0, w, h);
    const recess = bump ? '#303030' : '#b9ad97', lit = bump ? '#d8d8d8' : '#f6efe2';
    const cell = w / 4;
    const block = (x, y, bw, bh) => { g.fillStyle = recess; g.fillRect(x, y, bw, bh); g.fillStyle = lit; g.fillRect(x + 3, y + 3, bw - 6, 3); g.fillRect(x + 3, y + 3, 3, bh - 6); };
    for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
      const x = cx * cell, y = cy * cell, k = (cx * 7 + cy * 3) % 4;
      if (k === 0) { for (let i = 1; i < 4; i++) for (let j = 1; j < 4; j++) block(x + i * cell / 4 - 9, y + j * cell / 4 - 9, 18, 18); }
      else if (k === 1) {
        g.strokeStyle = recess; g.lineWidth = 7;
        g.beginPath();
        for (let i = -4; i <= 4; i++) { g.moveTo(x + i * cell / 4, y); g.lineTo(x + i * cell / 4 + cell, y + cell); g.moveTo(x + i * cell / 4 + cell, y); g.lineTo(x + i * cell / 4, y + cell); }
        g.save(); g.beginPath(); g.rect(x + 6, y + 6, cell - 12, cell - 12); g.clip();
        g.beginPath();
        for (let i = -4; i <= 4; i++) { g.moveTo(x + i * cell / 4, y); g.lineTo(x + i * cell / 4 + cell, y + cell); g.moveTo(x + i * cell / 4 + cell, y); g.lineTo(x + i * cell / 4, y + cell); }
        g.stroke(); g.restore();
      } else if (k === 2) { for (let j = 0; j < 4; j++) block(x + 10 + (j % 2) * 12, y + 8 + j * cell / 4, cell - 32, cell / 4 - 12); }
      else { block(x + 8, y + 8, cell - 16, 14); block(x + 8, y + cell - 22, cell - 16, 14); block(x + 8, y + 8, 14, cell - 16); block(x + cell - 22, y + 8, 14, cell - 16); block(x + cell / 2 - 10, y + cell / 2 - 10, 20, 20); }
      g.strokeStyle = recess; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, cell - 4, cell - 4);
    }
  };
  return {
    map: canvasTex('efRelief', 512, 512, (g, w, h) => draw(g, w, h, false)),
    bump: canvasTex('efReliefB', 512, 512, (g, w, h) => draw(g, w, h, true), { srgb: false }),
  };
}
/** Openwork grille: opaque buff bars with transparent vertical slots and grid cells. 1 tile = 1.2 m. */
function grilleTex() {
  return canvasTex('efGrille', 256, 256, (g, w, h) => {
    g.fillStyle = '#e8ddca'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 6; i++) g.fillRect(10 + i * 41, 14, 22, 120);                       // tall vertical slots
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) g.fillRect(10 + i * 41 + (j % 2) * 10, 150 + j * 34, 18, 22); // grid cells
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(120,108,90,0.35)';
    for (let i = 0; i < 6; i++) g.fillRect(8 + i * 41, 12, 3, 124);
  });
}
/** Small square inset motifs for the bench faces (on transparent). 1 tile = 0.7 m. */
function motifTex() {
  return canvasTex('efMotif', 128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#857b6b'; g.fillRect(40, 40, 48, 48);
    g.fillStyle = '#efe6d6'; g.fillRect(52, 52, 24, 24);
    g.fillStyle = '#857b6b'; g.fillRect(60, 60, 8, 8);
  }, { srgb: true });
}

export function build(ctx, lm) {
  lm = lm || ctx.data.landmarks.engineeringFountain || { x: 23.4, z: -150.6 };
  const group = new THREE.Group();
  group.name = 'engineeringFountain';
  group.position.set(lm.x, 0, lm.z);
  // Mall axis from the long footway that ends at the fountain; pairs and wings spread across it.
  let ax = 0.771, az = -0.637;
  const pathAngles = [];
  for (const r of ctx.data.roads || []) {
    for (let k = 0; k < r.p.length; k += 2) {
      if (Math.hypot(r.p[k] - lm.x, r.p[k + 1] - lm.z) > 16) continue;
      const far = k === 0 ? r.p.length - 2 : 0;
      const fx = r.p[far] - lm.x, fz = r.p[far + 1] - lm.z;
      if (Math.hypot(fx, fz) > 8) pathAngles.push(Math.atan2(fz, fx));
      if (r.p.length === 4) {
        const L = Math.hypot(r.p[2] - r.p[0], r.p[3] - r.p[1]);
        if (L > 50) { ax = (r.p[2] - r.p[0]) / L; az = (r.p[3] - r.p[1]) / L; }
      }
      break;
    }
  }
  const spanX = -az, spanZ = ax;
  const yaw = Math.atan2(-spanZ, spanX);
  const sculpt = new THREE.Group();
  sculpt.rotation.y = yaw;
  group.add(sculpt);
  const night = makeNightList();
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const W = (x, z) => [lm.x + x * c + z * s, lm.z - x * s + z * c];

  // ---------------- plaza (world aligned) — tan running-bond pavers
  const PM = new Merger();
  PM.add('paver', polarRing(0.001, PLAZA_R, 72, 1.6, 0.03), null, 'keep');
  PM.add('band', polarRing(PLAZA_R - 0.35, PLAZA_R, 72, 1.0, 0.034), null, 'keep');
  PM.build({
    paver: addPhoto(addWeather(groundMat(paverTex('brick'), { color: 0xf3d9b6 }), ctx, { wet: 0.45 }), ctx, 'pavers', { tile: 1.6, color: [0.5, 0.38, 0.25], grime: 0, streak: 0 }),
    band: addPhoto(addWeather(groundMat(concreteTex(), { roughness: 0.8, polygonOffsetUnits: -6, color: 0xe6dccb }), ctx, { wet: 0.4 }), ctx, 'concrete', { tile: 1.0, color: [0.45, 0.41, 0.35], grime: 0, streak: 0 }),
  }, { group, noCast: ['paver', 'band'] });

  // ---------------- sculpture (near LOD)
  const M = new Merger();
  const blade = bigBlade();
  const wp = wingParts();
  const relief = uvScale(new THREE.PlaneGeometry(1.75, 3.8), 2).translate(GI + 0.1 + 0.875, 2.1, 0);
  const reliefIn = uvScale(new THREE.PlaneGeometry(2 * BD - 0.15, 3.8), 2).rotateY(-Math.PI / 2).translate(GI - 0.006, 2.1, 0);
  for (const side of [1, -1]) {
    const R = side > 0 ? null : mat(0, 0, 0, 0, Math.PI, 0);
    const wrap = (g) => (R ? g.applyMatrix4(R) : g);
    // mirrored pair: rotate the blade+wing about y (blades are z-symmetric); the slab stays behind (+z)
    M.add('stone', wrap(blade.clone()), null, CS);
    M.add('relief', wrap(relief.clone().translate(0, 0, BD + 0.006)), null, 'keep');
    M.add('relief', wrap(relief.clone().rotateY(Math.PI).translate(2 * (GI + 0.975), 0, -BD - 0.006)), null, 'keep');
    M.add('relief', wrap(reliefIn.clone()), null, 'keep');
    // wing (detached)
    M.add('stone', wrap(extrudeXY(wp.post, -W_T, W_T)), null, CS);
    M.add('stone', wrap(extrudeXY(wp.bandPoly, -W_T, W_T)), null, CS);
    M.add('stone', wrap(extrudeXY(wp.sill, -W_T - 0.04, W_T + 0.04)), null, CS);
    M.add('grille', wrap(uvScale(shapeGeo(wp.open), 1.2)), null, 'keep');
    // narrow slab, behind (+z) and inboard; slot with copper strip + LED dots on its front (-z) face
    const sx = side * SL.x, h = SL_H[side > 0 ? 1 : 0];
    M.add('stone', slab(sx, SL.z, h), null, CS);
    const fz = SL.z - SL.d / 2 - 0.004;
    M.add('slot', new THREE.PlaneGeometry(0.16, 3.2).rotateY(Math.PI).translate(sx, h - 2.6, fz), null, 1);
    M.add('copper', new THREE.BoxGeometry(0.06, 3.0, 0.04).translate(sx, h - 2.6, fz - 0.006), null, 1);
    for (let y = h - 4.0; y < h - 1.1; y += 0.4) M.add('led', new THREE.PlaneGeometry(0.06, 0.06).rotateY(Math.PI).translate(sx + 0.065, y, fz - 0.002), null, 'keep');
  }
  // stainless cylinder, grate, drain ring
  M.add('steel', new THREE.CylinderGeometry(CYL_R, CYL_R, CYL_H, 18, 1, true), mat(0, CYL_H / 2, 0), 'keep');
  M.add('steel', new THREE.CylinderGeometry(CYL_R + 0.02, CYL_R + 0.02, 0.05, 18), mat(0, CYL_H, 0), 'keep');
  M.add('grate', new THREE.CircleGeometry(1.4, 24).rotateX(-Math.PI / 2), mat(0, 0.045, 0), 'keep');
  M.add('stone', new THREE.CylinderGeometry(1.55, 1.6, 0.08, 24, 1, true), mat(0, 0.04, 0), 'keep');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    M.add('lens', new THREE.CircleGeometry(0.11, 10).rotateX(-Math.PI / 2), mat(Math.cos(a) * 0.95, 0.05, Math.sin(a) * 0.95), 'keep');
  }

  // ---------------- bench blocks: broken ring, gaps at the paths and the wings
  const forbid = [...pathAngles];
  forbid.push(Math.atan2(-s, c), Math.atan2(s, -c));              // the two wing directions (world)
  const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const BR_ = 8.3, BLEN = 4.0, half = BLEN / 2 / BR_;
  const benches = [];
  const cands = [];
  for (let d = 0; d < 360; d += 3) {
    const a = (d * Math.PI) / 180;
    const clear = Math.min(...forbid.map((f) => angDist(a, f)));
    cands.push([a, clear]);
  }
  cands.sort((p, q) => q[1] - p[1]);
  for (const [a, clear] of cands) {
    if (benches.length >= 8) break;
    if (clear < half + 0.06) continue;
    if (benches.some((b) => angDist(b, a) < 2 * half + 0.12)) continue;
    benches.push(a);
  }
  const BM = new Merger();
  for (const a of benches) {
    const bx = Math.cos(a) * BR_, bz = Math.sin(a) * BR_, ry = -a + Math.PI / 2;
    const b = mat(bx, 0, bz, 0, ry, 0);
    BM.add('bench', new THREE.BoxGeometry(BLEN, 0.58, 0.6), b.clone().multiply(mat(0, 0.46, 0)), CS);
    for (const fx of [-BLEN / 2 + 0.7, BLEN / 2 - 0.7]) BM.add('bench', new THREE.BoxGeometry(0.5, 0.17, 0.42), b.clone().multiply(mat(fx, 0.085, 0)), CS);
    for (const zs of [1, -1]) BM.add('motif', uvScale(new THREE.PlaneGeometry(BLEN - 0.4, 0.42), 0.7).translate(0, 0.46, 0), b.clone().multiply(mat(0, 0, zs * 0.302, 0, zs > 0 ? 0 : Math.PI, 0)), 'keep');
  }

  // ---------------- materials
  const stoneParams = { map: concreteTex(), bumpMap: noiseBump('con'), bumpScale: 0.35, roughness: 0.82, color: 0xf3e9d6 };
  const stone = addWeather(new THREE.MeshStandardMaterial(stoneParams), ctx, { wet: 0.45 });
  addPhoto(stone, ctx, 'concrete', { tile: CS, color: [0.5, 0.42, 0.31], normal: 0.6 });   // warm buff concrete, fine aggregate
  addPatch(stone, 'efWet2', (sh) => {   // splash-darkened stone near the jet
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEfP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEfP = transformed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEfP;')
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      {
        float r = length(vEfP.xz);
        float w = (1.0 - smoothstep(1.4, 2.6, r)) * (1.0 - smoothstep(1.5, 5.0, vEfP.y));
        float streak = fract(sin(floor(vEfP.z * 11.0 + vEfP.x * 9.0) * 12.9898) * 43758.5453);
        w *= 0.6 + 0.4 * streak;
        diffuseColor.rgb *= 1.0 - 0.35 * w;
        roughnessFactor = mix(roughnessFactor, 0.15, w);
      }`);
  });
  const rt = reliefTextures();
  const led = night.add(new THREE.MeshStandardMaterial({ color: 0x3a3226, emissive: GOLD_LIGHT, roughness: 0.3 }), 0, 4);
  const lens = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: 0x58c8ff, roughness: 0.2 }), 0, 4.5);
  const mats = {
    stone,
    relief: addWeather(new THREE.MeshStandardMaterial({ map: rt.map, bumpMap: rt.bump, bumpScale: 4, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), ctx, { wet: 0.45, snow: 0 }),
    grille: addWeather(new THREE.MeshStandardMaterial({ map: grilleTex(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, color: 0xf6ecdc }), ctx, { wet: 0.4 }),
    slot: new THREE.MeshStandardMaterial({ color: 0x4a4236, roughness: 0.9 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xb4583a, metalness: 0.9, roughness: 0.35 }),
    led, lens,
    steel: new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 1, roughness: 0.32, side: THREE.DoubleSide }),
    grate: new THREE.MeshStandardMaterial({ color: 0x3c3a36, metalness: 0.6, roughness: 0.5 }),
  };
  const near = new THREE.Group();
  M.build(mats, { group: near, noCast: ['relief', 'slot', 'led', 'lens', 'grate'] });
  BM.build({
    bench: stone,
    motif: new THREE.MeshStandardMaterial({ map: motifTex(), transparent: true, alphaTest: 0.3, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  }, { group, noCast: ['motif'] });

  // ---------------- jet: wide frothy column falling back around the cylinder onto the grate
  const jets = [
    { o: [0, CYL_H + 0.05, 0], v: [0, 11.1, 0], spread: 0.1, count: 1700, size: 0.14, floorY: 0.05, jitter: 0.32 },
    { o: [0, CYL_H + 0.05, 0], v: [0, 8.5, 0], spread: 0.22, count: 800, size: 0.16, floorY: 0.05, jitter: 0.5 },
    { o: [0, CYL_H, 0], v: [0, 2.0, 0], spread: 1.2, count: 260, size: 0.12, floorY: 0.05, jitter: 0.5 },
  ];
  const jp = createJets(ctx, jets, { opacity: 0.78, seed: 19, glow: 0x6cd2ff });
  jp.points.renderOrder = 3;
  near.add(jp.points);
  const core = curtainMat();
  core.material.opacity = 0.5;
  night.add(core.material, 0, 0.9);
  core.material.emissive.set(0x5cc8ff);
  const CO = new Merger();
  CO.add('k', new THREE.CylinderGeometry(0.16, 0.3, 5.6, 14, 1, true), mat(0, CYL_H + 2.8, 0), 'keep');
  CO.add('k', new THREE.CylinderGeometry(0.62, 0.5, 2.0, 14, 1, true), mat(0, 1.0, 0), 'keep');   // falling skirt
  CO.build({ k: core.material }, { group: near, noCast: ['k'], noReceive: ['k'] }).meshes.k.renderOrder = 2;
  const mist = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    mist.push({ o: [Math.cos(a) * 1.0, 0.2, Math.sin(a) * 1.0], v: [Math.cos(a) * 0.4, 0.6, Math.sin(a) * 0.4], spread: 0.6, count: 16, size: 0.8, floorY: 0.0, g: 0.07, jitter: 0.6 });
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    mist.push({ o: [Math.cos(a) * 0.5, 8.0, Math.sin(a) * 0.5], v: [Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5], spread: 0.7, count: 14, size: 1.0, floorY: 5.5, g: 0.12, jitter: 0.6 });
  }
  const mp = createJets(ctx, mist, { opacity: 0.12, seed: 31, color: 0xf4f8ff });
  mp.points.renderOrder = 4;
  near.add(mp.points);

  // ---------------- far LOD: one merged stone mesh
  const F = new Merger();
  for (const side of [1, -1]) {
    const R = side > 0 ? null : mat(0, 0, 0, 0, Math.PI, 0);
    const wrap = (g) => (R ? g.applyMatrix4(R) : g);
    F.add('s', wrap(blade.clone()), null, CS);
    F.add('s', wrap(extrudeXY([W_IN, 0, W_OUT, 0, W_OUT, W_LO, W_IN + 2, 2.2, W_IN, W_HI], -W_T, W_T)), null, CS);
    F.add('s', new THREE.BoxGeometry(SL.w, SL_H[side > 0 ? 1 : 0], SL.d).translate(side * SL.x, SL_H[side > 0 ? 1 : 0] / 2, SL.z), null, CS);
  }
  const far = F.build({ s: stone }).group;
  const lod = new THREE.LOD();
  lod.addLevel(near, 0);
  lod.addLevel(far, 150);
  sculpt.add(lod);

  // ---------------- colliders (world) + labels
  const box = (x, z, w, d, y0, y1) => { const [wx, wz] = W(x, z); ctx.collide.addBox(wx, wz, w, d, yaw, y0, y1); };
  for (const sd of [-1, 1]) {
    box(sd * (GI + BB / 2), 0, BB, 2 * BD, 0, 2.5);                             // blade skirt
    box(sd * (GI + 1.2), 0, 2.4, 2 * BD, 2.5, 7);
    box(sd * (GI + BT / 2), 0, BT, 2 * BD, 7, BH_IN);
    box(sd * SL.x, SL.z, SL.w, SL.d, 0, SL_H[sd > 0 ? 1 : 0]);                   // slab
    box(sd * (W_IN + 1.0), 0, 2.0, 2 * W_T + 0.1, 0, 3.6);                       // wing, stepping down
    box(sd * (W_IN + 3.3), 0, 2.6, 2 * W_T + 0.1, 0, 1.7);
    box(sd * ((W_IN + 4.6 + W_OUT) / 2), 0, W_OUT - W_IN - 4.6, 2 * W_T + 0.1, 0, 0.95);
  }
  ctx.collide.addCircle(lm.x, lm.z, CYL_R + 0.05, 0, CYL_H);
  for (const a of benches) {
    // bench angles are world angles (benches live in the world-aligned group)
    ctx.collide.addBox(lm.x + Math.cos(a) * BR_, lm.z + Math.sin(a) * BR_, BLEN, 0.6, -a + Math.PI / 2, 0, 0.75);
  }
  ctx.labels.add({ name: 'Engineering Fountain', x: lm.x, z: lm.z, r: 28 });
  const mall = ctx.data.landmarks.purdueMall;
  if (mall) ctx.labels.add({ name: 'Purdue Mall', x: mall.x, z: mall.z, r: 70 });

  function update(dt, env) {
    night.update(env?.night ?? ctx.uniforms.uNight.value);
    core.scroll(dt, -2.6);
    jp.update(); mp.update();
  }
  update(0, ctx.env);
  return { group, update };
}
