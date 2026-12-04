// John Purdue statue (bronze, on a limestone plinth with a name plaque) and the John Purdue Memorial
// Fountain (octagonal limestone basin with a two-tier spilling bowl) on Memorial Mall.
import * as THREE from 'three';
import {
  Merger, mat, limestoneTex, noiseBump, lathe, flat, bronzeMat, buildFigure, textTex, paverTex, groundMat,
  polarRing, rippleWaterMat, curtainMat, createJets, makeNightList, toWorld, addWeather, WARM_LIGHT,
  addPhoto,
} from './_sharedA.js';

const FIG_SCALE = 1.14;

function buildStatue(ctx, at, faceYaw) {
  const g = new THREE.Group();
  g.name = 'johnPurdueStatue';
  g.position.set(at.x, 0, at.z);
  g.rotation.y = faceYaw;
  const M = new Merger();
  const LS = 2.4;
  // stepped limestone plinth
  M.box('lime', 2.1, 0.18, 2.1, 0, 0.09, 0, 0, LS);
  M.box('lime', 1.8, 0.22, 1.8, 0, 0.29, 0, 0, LS);
  M.box('lime', 1.55, 0.12, 1.55, 0, 0.46, 0, 0, LS);
  M.box('lime', 1.3, 1.25, 1.3, 0, 1.145, 0, 0, LS);
  M.box('lime', 1.42, 0.1, 1.42, 0, 1.82, 0, 0, LS);
  M.box('lime', 1.52, 0.14, 1.52, 0, 1.94, 0, 0, LS);
  M.add('lime', flat(new THREE.CylinderGeometry(0.71, 0.76, 0.06, 4, 1).rotateY(Math.PI / 4)), mat(0, 2.04, 0), LS);
  // raised panels on the plinth sides
  for (const ry of [Math.PI / 2, Math.PI, -Math.PI / 2]) M.add('lime', new THREE.BoxGeometry(0.9, 0.8, 0.04), mat(0, 1.15, 0, 0, ry, 0).multiply(mat(0, 0, 0.66)), LS);
  // bronze plaque (front, +z)
  M.add('plaqueFrame', new THREE.BoxGeometry(0.98, 0.62, 0.04), mat(0, 1.17, 0.665), 1);
  M.add('plaque', new THREE.PlaneGeometry(0.9, 0.54), mat(0, 1.17, 0.687), 'keep');
  // bronze base slab + figure
  const top = 2.07;
  M.add('bronze', new THREE.CylinderGeometry(0.55, 0.58, 0.07, 24), mat(0, top + 0.035, 0), 0.6);
  const hat = [
    new THREE.CylinderGeometry(0.085, 0.09, 0.17, 16).rotateZ(Math.PI / 2).translate(0.12, -0.02, 0.02),
    new THREE.CylinderGeometry(0.15, 0.15, 0.012, 18).rotateZ(Math.PI / 2).translate(0.03, -0.02, 0.02),
  ];
  const fig = buildFigure({
    pelvis: [0, 0.04, 0], spine: [0.03, -0.05, 0], head: [-0.04, 0.18, 0],
    rShoulder: [-0.42, 0, -0.14], rElbow: [-0.62, 0, 0], rWrist: [0.1, 0, 0],
    lShoulder: [0.08, 0, 0.12], lElbow: [-0.38, 0, 0], lWrist: [0, 0, 0],
    lHip: [-0.1, 0, 0.04], lKnee: [0.12, 0, 0], lAnkle: [0.02, 0, 0],
    rHip: [0.05, 0, -0.04], rKnee: [0.02, 0, 0], rAnkle: [-0.05, 0, 0],
  }, { scale: FIG_SCALE, coat: true, sleeve: 0.012, beard: true, attach: { lHand: hat } });
  const fm = mat(0, top + 0.07, 0);
  for (const geo of fig.geoms) M.add('bronze', geo, fm, 0.6);
  // walking cane from the right hand to the slab
  const hand = fig.points.rHand.clone().applyMatrix4(fm);
  const foot = new THREE.Vector3(hand.x - 0.06, top + 0.07, hand.z + 0.12);
  const len = hand.distanceTo(foot);
  const cane = new THREE.CylinderGeometry(0.014, 0.012, len, 8);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), hand.clone().sub(foot).normalize());
  cane.applyQuaternion(q).translate((hand.x + foot.x) / 2, (hand.y + foot.y) / 2, (hand.z + foot.z) / 2);
  M.add('bronze', cane, null, 0.6);
  M.add('bronze', new THREE.SphereGeometry(0.03, 8, 6), mat(hand.x, hand.y + 0.01, hand.z), 0.6);

  const plaqueTex = textTex(512, 320, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#6b4b2c'); gr.addColorStop(1, '#4a321c');
    c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d8b779'; c.lineWidth = 8; c.strokeRect(14, 14, w - 28, h - 28);
    c.lineWidth = 2; c.strokeRect(28, 28, w - 56, h - 56);
    c.fillStyle = '#ecd29c'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 66px Georgia, "Times New Roman", serif'; c.fillText('JOHN PURDUE', w / 2, 105);
    c.font = '38px Georgia, serif'; c.fillText('1802 – 1876', w / 2, 175);
    c.font = 'italic 26px Georgia, serif'; c.fillText('Founder and Benefactor', w / 2, 232);
    c.font = '20px Georgia, serif'; c.fillText('PURDUE UNIVERSITY · 1869', w / 2, 270);
  });
  const mats = {
    lime: new THREE.MeshStandardMaterial({ map: limestoneTex(true), bumpMap: noiseBump('lime'), bumpScale: 0.4, roughness: 0.8 }),
    bronze: bronzeMat(false),
    plaqueFrame: bronzeMat(true),
    plaque: new THREE.MeshStandardMaterial({ map: plaqueTex, metalness: 0.75, roughness: 0.38 }),
  };
  addWeather(mats.lime, ctx, { wet: 0.5 });
  addPhoto(mats.lime, ctx, 'limestone', { tile: 2.4, color: [0.56, 0.51, 0.41] });
  addWeather(mats.bronze, ctx, { wet: 0.15 });
  addWeather(mats.plaqueFrame, ctx, { wet: 0.1, snow: 0 });
  M.build(mats, { group: g, noCast: ['plaque'] });
  return g;
}

function buildMemorialFountain(ctx, lm, night, curtain) {
  const g = new THREE.Group();
  g.name = 'purdueMemorialFountain';
  g.position.set(lm.x, 0, lm.z);
  let R = 3.0;
  if (lm.p && lm.p.length >= 6) {
    let s = 0;
    for (let i = 0; i < lm.p.length; i += 2) s += Math.hypot(lm.p[i] - lm.x, lm.p[i + 1] - lm.z);
    R = THREE.MathUtils.clamp(s / (lm.p.length / 2), 2, 6);
  }
  const RI = R - 0.42, RIM_H = 0.5, WY = 0.36, LS = 2.4;
  const M = new Merger();
  // octagonal basin with moulded coping
  M.add('lime', flat(lathe([RI, 0, R, 0, R, 0.12, R - 0.05, 0.16, R - 0.05, RIM_H - 0.12, R + 0.04, RIM_H - 0.08, R + 0.04, RIM_H, RI - 0.04, RIM_H, RI - 0.04, RIM_H - 0.08, RI, RIM_H - 0.12, RI, 0], 8, Math.PI / 8)), null, LS);
  M.add('floor', new THREE.CircleGeometry(RI + 0.02, 8, Math.PI / 8).rotateX(-Math.PI / 2).translate(0, 0.03, 0), null, 2);
  // pedestal column, lower bowl, stem, upper bowl, finial
  M.add('lime', lathe([0.001, 0, 0.55, 0, 0.55, 0.1, 0.45, 0.16, 0.42, 0.26, 0.3, 0.32, 0.25, 0.4, 0.22, 0.8, 0.26, 0.86, 0.2, 0.95, 0.001, 0.95], 24), null, LS);
  M.add('lime', lathe([0.18, 0.92, 0.5, 0.98, 0.82, 1.1, 1.02, 1.26, 1.1, 1.36, 1.1, 1.42, 1.02, 1.42, 0.9, 1.34, 0.001, 1.32], 40), null, LS);
  M.add('lime', lathe([0.001, 1.3, 0.16, 1.3, 0.12, 1.42, 0.1, 1.7, 0.14, 1.78, 0.11, 1.84, 0.001, 1.84], 20), null, LS);
  M.add('lime', lathe([0.08, 1.8, 0.3, 1.86, 0.48, 1.96, 0.56, 2.04, 0.56, 2.08, 0.5, 2.08, 0.42, 2.03, 0.001, 2.02], 32), null, LS);
  M.add('bronzeF', lathe([0.001, 2.0, 0.06, 2.0, 0.07, 2.08, 0.04, 2.14, 0.05, 2.2, 0.001, 2.24], 12), null, 'keep');
  // plaza ring
  M.add('paver', polarRing(R - 0.05, R + 1.6, 64, 1.6, 0.03), null, 'keep');
  // underwater lights
  const lens = new THREE.CircleGeometry(0.1, 10).rotateX(-Math.PI / 2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    M.add('lens', lens.clone(), mat(Math.cos(a) * 1.15, 0.05, Math.sin(a) * 1.15), 'keep');
  }
  const water = rippleWaterMat(ctx, { center: [lm.x, lm.z], color: 0x35666f, opacity: 0.8, strength: 0.8, rings: 1.4 });
  night.add(water, 0, 0.2);
  const lensMat = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: WARM_LIGHT }), 0, 3.5);
  M.build({
    lime: addPhoto(addWeather(new THREE.MeshStandardMaterial({ map: limestoneTex(true), bumpMap: noiseBump('lime'), bumpScale: 0.4, roughness: 0.78 }), ctx, { wet: 0.5 }), ctx, 'limestone', { tile: 2.4, color: [0.56, 0.51, 0.41] }),
    floor: new THREE.MeshStandardMaterial({ map: limestoneTex(false), color: 0x7f9ea3, roughness: 0.7 }),
    bronzeF: bronzeMat(true),
    paver: addPhoto(addWeather(groundMat(paverTex('brick')), ctx, { wet: 0.45 }), ctx, 'pavers', { tile: 1.6, color: [0.33, 0.12, 0.075], grime: 0, streak: 0 }),
    lens: lensMat,
  }, { group: g, noCast: ['floor', 'paver', 'lens'] });
  // water: basin, lower bowl, upper bowl
  const WM = new Merger();
  WM.add('w', new THREE.CircleGeometry(RI + 0.01, 8, Math.PI / 8).rotateX(-Math.PI / 2).translate(0, WY, 0), null, 'keep');
  WM.add('w', new THREE.CircleGeometry(1.03, 40).rotateX(-Math.PI / 2).translate(0, 1.39, 0), null, 'keep');
  WM.add('w', new THREE.CircleGeometry(0.52, 32).rotateX(-Math.PI / 2).translate(0, 2.05, 0), null, 'keep');
  WM.build({ w: water }, { group: g, noCast: ['w'] }).meshes.w.renderOrder = 1;
  // spill curtains (open cylinders with circumference-scaled UVs)
  const CM = new Merger();
  for (const [rTop, rBot, yTop, yBot] of [[1.12, 1.24, 1.42, WY], [0.58, 0.66, 2.08, 1.39]]) {
    const cg = new THREE.CylinderGeometry(rTop, rBot, yTop - yBot, 40, 1, true);
    const uv = cg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * rTop, uv.getY(i) * (yTop - yBot) / 1.2);
    CM.add('c', cg, mat(0, (yTop + yBot) / 2, 0), 'keep');
  }
  CM.build({ c: curtain.material }, { group: g, noCast: ['c'], noReceive: ['c'] }).meshes.c.renderOrder = 2;
  // bubbler
  const jp = createJets(ctx, [
    { o: [0, 2.22, 0], v: [0, 2.6, 0], spread: 0.35, count: 260, size: 0.05, floorY: 2.05, jitter: 0.04 },
  ], { opacity: 0.75, seed: 29 });
  jp.points.renderOrder = 3;
  g.add(jp.points);
  // colliders: 8 rim segments + pedestal
  const ap = R * Math.cos(Math.PI / 8) - 0.2, edge = 2 * R * Math.sin(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.collide.addBox(lm.x + Math.cos(a) * ap, lm.z + Math.sin(a) * ap, edge + 0.1, 0.46, Math.atan2(-Math.cos(a), -Math.sin(a)), 0, RIM_H);
  }
  ctx.collide.addCircle(lm.x, lm.z, 0.6, 0, 2.2);
  return { group: g, jets: jp };
}

export function build(ctx) {
  const L = ctx.data.landmarks;
  const statueAt = L.johnPurdueStatue || { x: -49.4, z: 237.8 };
  const fountainAt = L.purdueMemorialFountain || { x: -53.6, z: 221.6, p: null };
  const root = new THREE.Group();
  root.name = 'johnPurdue';
  const night = makeNightList();
  const curtain = curtainMat();
  night.add(curtain.material, 0, 0.5);

  // statue faces east, toward the centre of Memorial Mall
  const yaw = Math.PI / 2;
  const statue = buildStatue(ctx, statueAt, yaw);
  root.add(statue);
  const c = toWorld(statue, 0, 0, 0);
  ctx.collide.addBox(c.x, c.z, 2.1, 2.1, yaw, 0, 4.4);
  ctx.labels.add({ name: 'John Purdue Statue', x: statueAt.x, z: statueAt.z, r: 14 });

  const f = buildMemorialFountain(ctx, fountainAt, night, curtain);
  root.add(f.group);
  ctx.labels.add({ name: 'John Purdue Memorial', x: fountainAt.x, z: fountainAt.z, r: 16 });

  function update(dt, env) {
    night.update(env?.night ?? ctx.uniforms.uNight.value);
    curtain.scroll(dt, 1.0);
    f.jets.update();
  }
  update(0, ctx.env);
  return { group: root, update };
}
