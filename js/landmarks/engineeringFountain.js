// Engineering Fountain (1989), Purdue Mall — a tall stepped concrete column cluster with angular cascading
// tiers, a crown jet, sheet-water cascades, rim and pedestal arcs, in a wide polygonal basin.
import * as THREE from 'three';
import {
  Merger, mat, concreteTex, noiseBump, lathe, flat, extrudePoly, paverTex, groundMat, polarRing,
  rippleWaterMat, curtainMat, createJets, makeNightList, addWeather, addWetStreaks, WARM_LIGHT, GOLD_LIGHT,
} from './_sharedA.js';

const R_OUT = 9.05, R_IN = 8.35, RIM_H = 0.55, WATER_Y = 0.4;
const PED_R = 3.8, PED_H = 0.75;
// angular tiers: [top y, outer radius, rotation]
const TIERS = [
  [1.65, 3.25, 0], [3.15, 2.7, Math.PI / 8], [4.65, 2.2, 0], [6.15, 1.75, Math.PI / 8], [7.65, 1.35, 0], [9.15, 1.0, Math.PI / 8],
];
const TIER_T = 0.42;

function starPts(r, rot, n = 8, inner = 0.8) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i / (n * 2)) * Math.PI * 2, rr = i % 2 ? r * inner : r;
    pts.push(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return pts;
}

export function build(ctx, lm) {
  lm = lm || ctx.data.landmarks.engineeringFountain || { x: 23.4, z: -150.6 };
  const group = new THREE.Group();
  group.name = 'engineeringFountain';
  group.position.set(lm.x, 0, lm.z);
  const M = new Merger();
  const night = makeNightList();
  const CS = 2.5;

  // ---------------- basin: 24-sided chamfered rim, floor, plaza ring
  M.add('concrete', flat(lathe([R_IN, 0, R_OUT, 0, R_OUT, RIM_H - 0.12, R_OUT - 0.06, RIM_H, R_IN + 0.06, RIM_H, R_IN, RIM_H - 0.08, R_IN, 0], 24, Math.PI / 24)), null, CS);
  M.add('floor', new THREE.CircleGeometry(R_IN + 0.02, 24, Math.PI / 24).rotateX(-Math.PI / 2).translate(0, 0.03, 0), null, 2);
  M.add('paver', polarRing(R_OUT - 0.05, 14.6, 96, 1.6, 0.03), null, 'keep');

  // ---------------- pedestal + tiers + column cluster
  M.add('wet', flat(lathe([0.001, 0, PED_R, 0, PED_R, PED_H - 0.15, PED_R - 0.15, PED_H, 0.001, PED_H], 8, Math.PI / 8)), null, CS);
  const trayWater = [];
  for (const [y, r, rot] of TIERS) {
    const g = extrudePoly(starPts(r, rot), TIER_T, { center: false });
    g.rotateX(-Math.PI / 2); // extrude +z -> +y ; shape y -> -z
    M.add('wet', g, mat(0, y - TIER_T, 0), CS);
    // underside chamfer block for weight
    const g2 = extrudePoly(starPts(r * 0.78, rot + Math.PI / 8), 0.35, { center: false });
    g2.rotateX(-Math.PI / 2);
    M.add('wet', g2, mat(0, y - TIER_T - 0.35, 0), CS);
    // pooled water on each tray
    const wpts = starPts(r * 0.9, rot);
    const ws = new THREE.Shape(); ws.moveTo(wpts[0], wpts[1]);
    for (let i = 2; i < wpts.length; i += 2) ws.lineTo(wpts[i], wpts[i + 1]);
    const wg = new THREE.ShapeGeometry(ws).rotateX(-Math.PI / 2).translate(0, y + 0.03, 0);
    trayWater.push(wg);
  }
  // columns: a central shaft and four lower satellites in a rising spiral
  const cols = [[0, 0, 0.95, 11.1], [0.85, 0.2, 0.7, 10.1], [-0.2, 0.85, 0.7, 9.4], [-0.85, -0.2, 0.7, 8.6], [0.2, -0.85, 0.7, 7.9]];
  for (const [x, z, w, h] of cols) {
    M.box('colwet', w, h, w, x, h / 2, z, Math.PI / 8, CS);
    M.box('colwet', w + 0.12, 0.2, w + 0.12, x, h - 0.1, z, Math.PI / 8, CS);                // cap
    M.add('concrete', flat(new THREE.ConeGeometry(w * 0.62, 0.35, 4, 1).rotateY(Math.PI / 4 + Math.PI / 8)), mat(x, h + 0.17, z), CS); // faceted top
    // reveal grooves
    for (const gy of [2.4, 5.4, 8.4]) if (gy < h - 0.5) M.box('groove', w + 0.02, 0.06, w + 0.02, x, gy, z, Math.PI / 8, 1);
  }
  M.add('steel', new THREE.CylinderGeometry(0.09, 0.12, 0.25, 12), mat(0, 11.42, 0), 1);
  // underwater lights
  const lens = new THREE.CircleGeometry(0.16, 12).rotateX(-Math.PI / 2);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    M.add('steel', new THREE.CylinderGeometry(0.2, 0.22, 0.08, 12), mat(Math.cos(a) * 7.7, 0.07, Math.sin(a) * 7.7), 1);
    M.add(i % 3 === 1 ? 'lensG' : 'lens', lens.clone(), mat(Math.cos(a) * 7.7, 0.115, Math.sin(a) * 7.7), 'keep');
  }
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    M.add(i % 2 ? 'lensG' : 'lens', lens.clone(), mat(Math.cos(a) * 4.3, 0.06, Math.sin(a) * 4.3), 'keep');
  }
  // rim nozzles
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * Math.PI * 2;
    M.add('steel', new THREE.CylinderGeometry(0.04, 0.05, 0.1, 6), mat(Math.cos(a) * 8.45, RIM_H + 0.03, Math.sin(a) * 8.45), 1);
  }

  // benches ringing the plaza, facing the fountain
  const benches = [];
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2, r = 12.7;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r, ry = -a + Math.PI / 2;
    const b = mat(bx, 0, bz, 0, ry, 0);
    M.add('bench', new THREE.BoxGeometry(2.3, 0.1, 0.55), b.clone().multiply(mat(0, 0.45, 0)), 1.2);
    M.add('bench', new THREE.BoxGeometry(0.34, 0.4, 0.5), b.clone().multiply(mat(-0.8, 0.2, 0)), 1.2);
    M.add('bench', new THREE.BoxGeometry(0.34, 0.4, 0.5), b.clone().multiply(mat(0.8, 0.2, 0)), 1.2);
    benches.push([bx, bz, ry]);
  }

  // ---------------- materials + merge
  const curtain = curtainMat();
  const water = rippleWaterMat(ctx, { center: [lm.x, lm.z], color: 0x2f6470, opacity: 0.8, strength: 1.1 });
  const lensMat = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: WARM_LIGHT, roughness: 0.2 }), 0, 4.5);
  const lensGold = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2620, emissive: GOLD_LIGHT, roughness: 0.2 }), 0, 4.5);
  night.add(water, 0, 0.18);
  night.add(curtain.material, 0, 0.55);
  const concrete = addWeather(new THREE.MeshStandardMaterial({ map: concreteTex(), bumpMap: noiseBump('con'), bumpScale: 0.5, roughness: 0.92, color: 0xf2eee6 }), ctx, { wet: 0.45 });
  const colwet = addWetStreaks(new THREE.MeshStandardMaterial({ map: concreteTex(), bumpMap: noiseBump('con'), bumpScale: 0.4, roughness: 0.6, color: 0xe2ddd3 }), 0.42, 0.25);
  const mats = {
    concrete, colwet, lensG: lensGold,
    bench: addWeather(new THREE.MeshStandardMaterial({ map: concreteTex(), bumpMap: noiseBump('con'), bumpScale: 0.5, roughness: 0.85, color: 0xe8e3d8 }), ctx, { wet: 0.45 }),
    wet: new THREE.MeshStandardMaterial({ map: concreteTex(), roughness: 0.32, color: 0x9e9a92, metalness: 0.05 }),
    groove: new THREE.MeshStandardMaterial({ color: 0x6d685f, roughness: 0.9 }),
    floor: new THREE.MeshStandardMaterial({ map: concreteTex(), color: 0x5f8a93, roughness: 0.7 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8d9196, roughness: 0.3, metalness: 0.9 }),
    lens: lensMat,
    paver: addWeather(groundMat(paverTex('concrete')), ctx, { wet: 0.45 }),
  };
  M.build(mats, { group, noCast: ['floor', 'paver', 'lens', 'lensG', 'groove'] });

  // water surfaces (basin + tray pools) in one mesh
  const basinWater = new THREE.CircleGeometry(R_IN + 0.01, 48).rotateX(-Math.PI / 2).translate(0, WATER_Y, 0);
  const WM = new Merger();
  WM.add('w', basinWater, null, 'keep');
  for (const g of trayWater) WM.add('w', g, null, 'keep');
  const wm = WM.build({ w: water }, { group, noCast: ['w'] }).meshes.w;
  wm.renderOrder = 1;

  // ---------------- sheet-water cascades off every tier edge
  const CM = new Merger();
  const levels = [[PED_H, WATER_Y, PED_R, Math.PI / 8, 8, 1.0]];
  for (let i = 0; i < TIERS.length; i++) {
    const [y, r, rot] = TIERS[i];
    const below = i === 0 ? PED_H : TIERS[i - 1][0];
    levels.push([y, below, r, rot, 8, 0.8]);
  }
  for (const [yTop, yBot, r, rot, n, inner] of levels) {
    const pts = inner === 1.0 ? (() => { const p = []; for (let i = 0; i < n; i++) { const a = rot + (i / n) * Math.PI * 2; p.push(Math.cos(a) * r, Math.sin(a) * r); } return p; })() : starPts(r, rot, n, inner);
    const m = pts.length / 2;
    const pos = [], uv = [];
    let u0 = 0;
    for (let i = 0; i < m; i++) {
      const ax = pts[i * 2], az = -pts[i * 2 + 1], bx = pts[((i + 1) % m) * 2], bz = -pts[((i + 1) % m) * 2 + 1];
      const L = Math.hypot(bx - ax, bz - az);
      const ex = (s, x, z) => { const l = Math.hypot(x, z) || 1; return [x + (x / l) * s, z + (z / l) * s]; };
      const [a0x, a0z] = ex(0.04, ax, az), [b0x, b0z] = ex(0.04, bx, bz), [a1x, a1z] = ex(0.18, ax, az), [b1x, b1z] = ex(0.18, bx, bz);
      const h = yTop - yBot;
      pos.push(a0x, yTop + 0.02, a0z, a1x, yBot, a1z, b0x, yTop + 0.02, b0z, b0x, yTop + 0.02, b0z, a1x, yBot, a1z, b1x, yBot, b1z);
      const v0 = h / 1.4;
      uv.push(u0, v0, u0, 0, u0 + L, v0, u0 + L, v0, u0, 0, u0 + L, 0);
      u0 += L;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    CM.add('c', g, null, 'keep');
  }
  const cm = CM.build({ c: curtain.material }, { group, noCast: ['c'], noReceive: ['c'] }).meshes.c;
  cm.renderOrder = 2;

  // ---------------- particle jets
  const jets = [];
  jets.push({ o: [0, 11.5, 0], v: [0, 8.6, 0], spread: 0.16, count: 1100, size: 0.1, floorY: 9.2, jitter: 0.12 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    jets.push({ o: [Math.cos(a) * 0.4, 11.25, Math.sin(a) * 0.4], v: [Math.cos(a) * 1.3, 1.4, Math.sin(a) * 1.3], spread: 0.25, count: 40, size: 0.07, floorY: 9.2 });
  }
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    jets.push({ o: [Math.cos(a) * 3.75, PED_H + 0.05, Math.sin(a) * 3.75], v: [Math.cos(a) * 2.2, 3.3, Math.sin(a) * 2.2], spread: 0.08, count: 110, size: 0.065, floorY: WATER_Y });
  }
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * Math.PI * 2;
    jets.push({ o: [Math.cos(a) * 8.45, RIM_H + 0.08, Math.sin(a) * 8.45], v: [-Math.cos(a) * 2.6, 4.0, -Math.sin(a) * 2.6], spread: 0.06, count: 60, size: 0.06, floorY: WATER_Y });
  }
  const jp = createJets(ctx, jets, { opacity: 0.7, seed: 19 });
  // drifting mist where the cascades land and around the crown jet
  const mist = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    mist.push({ o: [Math.cos(a) * 3.95, WATER_Y + 0.05, Math.sin(a) * 3.95], v: [Math.cos(a) * 0.35, 0.55, Math.sin(a) * 0.35], spread: 0.6, count: 14, size: 0.7, floorY: WATER_Y - 0.1, g: 0.07, jitter: 0.6 });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    mist.push({ o: [Math.cos(a) * 0.6, 12.5, Math.sin(a) * 0.6], v: [Math.cos(a) * 0.6, 1.2, Math.sin(a) * 0.6], spread: 0.7, count: 16, size: 1.0, floorY: 9.5, g: 0.12, jitter: 0.8 });
  }
  const mp = createJets(ctx, mist, { opacity: 0.12, seed: 31, color: 0xf4f8ff });
  mp.points.renderOrder = 4;
  group.add(mp.points);
  jp.points.renderOrder = 3;
  group.add(jp.points);

  // ---------------- colliders + labels
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * Math.PI * 2;
    const r = (R_IN + R_OUT) / 2;
    const tx = -Math.sin(a), tz = Math.cos(a);
    ctx.collide.addBox(lm.x + Math.cos(a) * r, lm.z + Math.sin(a) * r, 2.45, R_OUT - R_IN, Math.atan2(-tz, tx), 0, RIM_H);
  }
  ctx.collide.addCircle(lm.x, lm.z, PED_R + 0.05, 0, 11.6);
  for (const [bx, bz, ry] of benches) ctx.collide.addBox(lm.x + bx, lm.z + bz, 2.3, 0.55, ry, 0, 0.5);
  ctx.labels.add({ name: 'Engineering Fountain', x: lm.x, z: lm.z, r: 28 });
  const mall = ctx.data.landmarks.purdueMall;
  if (mall) ctx.labels.add({ name: 'Purdue Mall', x: mall.x, z: mall.z, r: 70 });

  function update(dt, env) {
    const n = env?.night ?? ctx.uniforms.uNight.value;
    night.update(n);
    curtain.scroll(dt, 1.3);
    jp.update();
    mp.update();
  }
  update(0, ctx.env);
  return { group, update };
}
