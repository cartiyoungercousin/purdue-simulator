// Loeb Fountain (Founders Park, in front of Hovde Hall) — round polished-granite basin, a stainless ring of
// arching jets, a central geyser with a crown of vertical jets, underwater lights, concentric paved plaza.
import * as THREE from 'three';
import {
  Merger, mat, graniteTex, paverTex, lathe, groundMat, polarRing, rippleWaterMat, createJets, makeNightList, textTex,
  addWeather, WARM_LIGHT, GOLD_LIGHT,
} from './_sharedA.js';

export function build(ctx, lm) {
  lm = lm || ctx.data.landmarks.loebFountain || { x: -150.2, z: 251.1 };
  // basin radius from the anchor polygon
  let R = 7.2;
  if (lm.p && lm.p.length >= 6) {
    let s = 0; const n = lm.p.length / 2;
    for (let i = 0; i < lm.p.length; i += 2) s += Math.hypot(lm.p[i] - lm.x, lm.p[i + 1] - lm.z);
    R = THREE.MathUtils.clamp(s / n, 5, 10);
  }
  const R_IN = R - 0.5, RIM_H = 0.52, WATER_Y = 0.36, RING_R = R - 1.75;
  const group = new THREE.Group();
  group.name = 'loebFountain';
  group.position.set(lm.x, 0, lm.z);
  const M = new Merger();
  const night = makeNightList();

  // ---------------- basin
  M.add('granite', lathe([R_IN, 0, R, 0, R, RIM_H - 0.14, R - 0.03, RIM_H - 0.06, R - 0.1, RIM_H - 0.01, R - 0.2, RIM_H, R_IN + 0.08, RIM_H, R_IN + 0.02, RIM_H - 0.04, R_IN, RIM_H - 0.1, R_IN, 0], 72), null, 'keep');
  M.add('floor', new THREE.CircleGeometry(R_IN + 0.02, 48).rotateX(-Math.PI / 2).translate(0, 0.03, 0), null, 2.4);
  // stainless jet ring on posts
  M.add('steel', new THREE.TorusGeometry(RING_R, 0.075, 10, 96).rotateX(Math.PI / 2), mat(0, WATER_Y + 0.1, 0), 'keep');
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    M.add('steel', new THREE.CylinderGeometry(0.035, 0.035, WATER_Y + 0.1, 6), mat(Math.cos(a) * RING_R, (WATER_Y + 0.1) / 2, Math.sin(a) * RING_R), 'keep');
  }
  const NJ = 32;
  for (let i = 0; i < NJ; i++) {
    const a = (i / NJ) * Math.PI * 2;
    M.add('steel', new THREE.CylinderGeometry(0.03, 0.045, 0.12, 8).rotateZ(0.6), mat(Math.cos(a) * RING_R, WATER_Y + 0.18, Math.sin(a) * RING_R, 0, -a, 0), 'keep');
  }
  // centre drum
  M.add('granite', lathe([0.001, 0, 1.55, 0, 1.55, 0.52, 1.5, 0.6, 1.2, 0.62, 0.001, 0.62], 48), null, 'keep');
  M.add('steel', new THREE.TorusGeometry(1.25, 0.05, 8, 48).rotateX(Math.PI / 2), mat(0, 0.63, 0), 'keep');
  M.add('steel', new THREE.CylinderGeometry(0.16, 0.2, 0.18, 16), mat(0, 0.7, 0), 'keep');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    M.add('steel', new THREE.CylinderGeometry(0.05, 0.07, 0.1, 8), mat(Math.cos(a) * 0.95, 0.67, Math.sin(a) * 0.95), 'keep');
  }
  // underwater lights
  const lensG = new THREE.CircleGeometry(0.14, 12).rotateX(-Math.PI / 2);
  for (let i = 0; i < 32; i++) {
    const a = ((i + 0.5) / 32) * Math.PI * 2;
    M.add('steel', new THREE.CylinderGeometry(0.18, 0.2, 0.07, 12), mat(Math.cos(a) * (R_IN - 0.45), 0.065, Math.sin(a) * (R_IN - 0.45)), 'keep');
    M.add(i % 3 === 1 ? 'lensGold' : 'lens', lensG.clone(), mat(Math.cos(a) * (R_IN - 0.45), 0.105, Math.sin(a) * (R_IN - 0.45)), 'keep');
  }
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    M.add(i % 2 ? 'lensGold' : 'lens', lensG.clone(), mat(Math.cos(a) * 2.0, 0.05, Math.sin(a) * 2.0), 'keep');
  }

  // ---------------- plaza: concentric bands
  const P1 = R + 0.6, P2 = R + 4.3, P3 = R + 4.7;
  M.add('band', polarRing(R - 0.02, P1, 96, 0.8, 0.035), null, 'keep');
  M.add('paver', polarRing(P1, P2, 96, 1.6, 0.03), null, 'keep');
  M.add('band', polarRing(P2, P3, 96, 0.8, 0.035), null, 'keep');
  for (let k = 1; k < 4; k++) M.add('band', polarRing(P1 + k * 0.92 - 0.06, P1 + k * 0.92 + 0.06, 96, 0.8, 0.036), null, 'keep');
  // benches + marker stone
  const benches = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, r = (P1 + P2) / 2 + 0.6;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r, ry = -a + Math.PI / 2;
    const base = mat(bx, 0, bz, 0, ry, 0);
    M.add('granite', new THREE.BoxGeometry(2.2, 0.12, 0.6), base.clone().multiply(mat(0, 0.44, 0)), 1);
    M.add('granite', new THREE.BoxGeometry(0.3, 0.38, 0.5), base.clone().multiply(mat(-0.75, 0.19, 0)), 1);
    M.add('granite', new THREE.BoxGeometry(0.3, 0.38, 0.5), base.clone().multiply(mat(0.75, 0.19, 0)), 1);
    benches.push([bx, bz, ry]);
  }
  const mk = mat(0, 0, P1 + 0.35);
  M.add('granite', new THREE.BoxGeometry(1.1, 0.5, 0.45), mk.clone().multiply(mat(0, 0.25, 0)), 1);
  M.add('granite', new THREE.BoxGeometry(1.2, 0.1, 0.55), mk.clone().multiply(mat(0, 0.55, 0)), 1);
  M.add('plaque', new THREE.PlaneGeometry(0.85, 0.24), mk.clone().multiply(mat(0, 0.27, 0.228)), 'keep');

  // ---------------- materials
  const water = rippleWaterMat(ctx, { center: [lm.x, lm.z], color: 0x2b5f6e, opacity: 0.78, strength: 1.0, rings: 1.2 });
  night.add(water, 0, 0.22);
  const lens = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: WARM_LIGHT, roughness: 0.2 }), 0, 4.5);
  const lensGold = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2620, emissive: GOLD_LIGHT, roughness: 0.2 }), 0, 4.5);
  const plaqueTex = textTex(512, 144, (g, w, h) => {
    g.fillStyle = '#5b4126'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d9b77a'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#ecd29a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 54px Georgia, serif'; g.fillText('LOEB FOUNTAIN', w / 2, h / 2 - 16);
    g.font = '24px Georgia, serif'; g.fillText('PURDUE UNIVERSITY', w / 2, h / 2 + 36);
  });
  const mats = {
    granite: new THREE.MeshStandardMaterial({ map: graniteTex(true), roughness: 0.22, metalness: 0.05, color: 0xffffff }),
    floor: new THREE.MeshStandardMaterial({ map: graniteTex(true), color: 0x4d7f8e, roughness: 0.6 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.18, metalness: 1.0 }),
    lens,
    band: groundMat(graniteTex(false), { roughness: 0.5, polygonOffsetUnits: -6 }),
    paver: groundMat(paverTex('concrete')),
    plaque: new THREE.MeshStandardMaterial({ map: plaqueTex, metalness: 0.7, roughness: 0.4 }),
  };
  mats.lensGold = lensGold;
  addWeather(mats.granite, ctx, { wet: 0.2 });
  addWeather(mats.band, ctx, { wet: 0.35 });
  addWeather(mats.paver, ctx, { wet: 0.45 });
  addWeather(mats.steel, ctx, { wet: 0.02, snow: 0.6 });
  M.build(mats, { group, noCast: ['floor', 'band', 'paver', 'lens', 'lensGold', 'plaque'] });
  const wg = new THREE.CircleGeometry(R_IN + 0.01, 64).rotateX(-Math.PI / 2).translate(0, WATER_Y, 0);
  const wmesh = new THREE.Mesh(wg, water);
  wmesh.receiveShadow = true; wmesh.renderOrder = 1;
  group.add(wmesh);

  // ---------------- jets
  const jets = [{ o: [0, 0.8, 0], v: [0, 10.4, 0], spread: 0.1, count: 1300, size: 0.11, floorY: WATER_Y, jitter: 0.15 }];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    jets.push({ o: [Math.cos(a) * 0.95, 0.72, Math.sin(a) * 0.95], v: [Math.cos(a) * 0.25, 7.0, Math.sin(a) * 0.25], spread: 0.07, count: 140, size: 0.075, floorY: WATER_Y });
  }
  for (let i = 0; i < NJ; i++) {
    const a = (i / NJ) * Math.PI * 2;
    jets.push({ o: [Math.cos(a) * RING_R, WATER_Y + 0.22, Math.sin(a) * RING_R], v: [-Math.cos(a) * 2.35, 4.7, -Math.sin(a) * 2.35], spread: 0.05, count: 70, size: 0.06, floorY: WATER_Y });
  }
  const jp = createJets(ctx, jets, { opacity: 0.72, seed: 23, glow: WARM_LIGHT });
  jp.points.renderOrder = 3;
  group.add(jp.points);

  // ---------------- colliders + label
  const NR = 32;
  for (let i = 0; i < NR; i++) {
    const a = ((i + 0.5) / NR) * Math.PI * 2, r = R - 0.25;
    const tx = -Math.sin(a), tz = Math.cos(a);
    ctx.collide.addBox(lm.x + Math.cos(a) * r, lm.z + Math.sin(a) * r, (2 * Math.PI * R) / NR + 0.1, 0.5, Math.atan2(-tz, tx), 0, RIM_H);
  }
  ctx.collide.addCircle(lm.x, lm.z, 1.55, 0, 0.62);
  for (const [bx, bz, ry] of benches) ctx.collide.addBox(lm.x + bx, lm.z + bz, 2.2, 0.6, ry, 0, 0.5);
  ctx.collide.addBox(lm.x, lm.z + P1 + 0.35, 1.1, 0.45, 0, 0, 0.68);
  ctx.labels.add({ name: 'Loeb Fountain', x: lm.x, z: lm.z, r: 22 });

  function update(dt, env) {
    night.update(env?.night ?? ctx.uniforms.uNight.value);
    jp.update();
  }
  update(0, ctx.env);
  return { group, update };
}
