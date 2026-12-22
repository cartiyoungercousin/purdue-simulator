// John Purdue statue (bronze, seated on a brick-and-limestone bench beside room for visitors, 2013) and the John Purdue
// Memorial Fountain (octagonal limestone basin with a two-tier spilling bowl) on Memorial Mall.
import * as THREE from 'three';
import {
  Merger, mat, limestoneTex, noiseBump, lathe, flat, bronzeMat, textTex, paverTex, groundMat,
  polarRing, rippleWaterMat, curtainMat, createJets, makeNightList, toWorld, addWeather, WARM_LIGHT,
  addPhoto, brickTextures,
} from './_sharedA.js';
import { statueLOD, sculptMaterial, BRONZE, nearLamps } from './sculpt.js';

// ---------------------------------------------------------------- the figure
// John Purdue (bronze, 1 1/4 life size, Julie Rotblatt-Amrany, dedicated April 2013), after the Purdue Arboretum's
// photograph: seated upright at the right-hand end of a long bench (the free seat is to his right), looking straight
// ahead; heavy, clean-shaven, receding hair brushed back over the ears; open frock coat whose skirts lie on the
// bench, buttoned waistcoat with a watch chain, high collar and bow tie, full trousers over ankle boots, right foot
// forward; an open book under his right hand on his right thigh, the cane in his left hand (knob at his waist, tip
// by his right foot). The figure is baked offline (tools/bake_statues.mjs) into assets/statues/johnPurdue.bin, in
// this group's frame: facing +z, seated at the origin on the bench top (0.5625 m).
const SEAT_W = 0.5625;

// The statue on its bench: red brick on a limestone base course under a limestone seat slab, the bronze plaque
// ("For John Purdue, / education was the flame / that lit the world", as on the bench) set in the brick under the
// free seat. Facing +z, figure at the origin, bench running to his right (-x).
const BX0 = -2.25, BX1 = 0.5, BZ0 = -0.44, BZ1 = 0.17;
export function buildStatueGroup(ctx, { lamps = [] } = {}) {
  const g = new THREE.Group();
  g.name = 'johnPurdueStatue';
  const M = new Merger();
  const bcx = (BX0 + BX1) / 2, bcz = (BZ0 + BZ1) / 2, L = BX1 - BX0, D = BZ1 - BZ0;
  M.box('lime', L - 0.04, 0.17, D - 0.04, bcx, 0.085, bcz, 0, 1.2);                          // base course
  M.box('brick', L - 0.1, SEAT_W - 0.07 - 0.17, D - 0.1, bcx, 0.17 + (SEAT_W - 0.24) / 2, bcz, 0, 'keep');
  M.box('lime', L + 0.06, 0.07, D + 0.06, bcx, SEAT_W - 0.035, bcz, 0, 1.2);                 // seat slab
  M.add('lime', new THREE.CylinderGeometry(0.035, 0.035, L + 0.06, 10, 1).rotateZ(Math.PI / 2), mat(bcx, SEAT_W - 0.035, BZ1 + 0.03 - 0.035), 1.2); // eased front arris
  // brick: uv in metres (the brick texture repeats every 1.8 m)
  const bg = M.parts.get('brick')[0], bp = bg.attributes.position, bn = bg.attributes.normal, buv = bg.attributes.uv;
  for (let i = 0; i < bp.count; i++) { const ax = Math.abs(bn.getX(i)) > 0.5; buv.setXY(i, (ax ? bp.getZ(i) : bp.getX(i)) / 1.8, bp.getY(i) / 1.8); }
  const PX = -1.42;
  M.box('plaqueFrame', 0.5, 0.3, 0.012, PX, 0.33, BZ1 - 0.05 + 0.006, 0, 1);
  M.add('plaque', new THREE.PlaneGeometry(0.47, 0.27), mat(PX, 0.33, BZ1 - 0.05 + 0.0125), 'keep');
  const insTex = textTex(1024, 600, (c, w, h) => {
    c.fillStyle = '#5b4226'; c.fillRect(0, 0, w, h);
    const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(255,220,160,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#c9a466'; c.lineWidth = 10; c.strokeRect(14, 14, w - 28, h - 28);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'italic 74px Georgia, "Times New Roman", serif';
    const lines = ['For John Purdue,', 'education was the flame', 'that lit the world'];
    lines.forEach((t, i) => { c.fillStyle = 'rgba(30,18,8,0.7)'; c.fillText(t, w / 2 + 3, 175 + i * 125 + 3); c.fillStyle = '#e3c382'; c.fillText(t, w / 2, 175 + i * 125); });
  });
  const bk = brickTextures('purdue');
  const mats = {
    lime: new THREE.MeshStandardMaterial({ map: limestoneTex(false), bumpMap: noiseBump('lime'), bumpScale: 0.3, roughness: 0.78, color: 0xf2ede2 }),
    brick: new THREE.MeshStandardMaterial({ map: bk.map, bumpMap: bk.bump, bumpScale: 1.1, roughness: 0.86 }),
    plaqueFrame: bronzeMat(true),
    plaque: new THREE.MeshStandardMaterial({ map: insTex, roughness: 0.35, metalness: 0.75 }),
  };
  if (ctx.uniforms) {
    addWeather(mats.lime, ctx, { wet: 0.5 }); addWeather(mats.brick, ctx, { wet: 0.4, snow: 0.8 });
    addPhoto(mats.lime, ctx, 'limestone', { tile: 2.4, color: [0.6, 0.56, 0.47] });
    addWeather(mats.plaqueFrame, ctx, { wet: 0.15 });
  }
  M.build(mats, { group: g, noCast: ['plaque'] });
  // the figure
  const bronze = sculptMaterial(ctx, { ...BRONZE.purdue, lamps });
  const lod = statueLOD('johnPurdueFigure', 'johnPurdue', bronze, { dist: 24 });
  g.add(lod);
  g.userData.ready = lod.userData.ready;
  return g;
}
/** Studio hook (tools): the statue alone at the origin. */
export function studio(ctx) {
  const g = buildStatueGroup(ctx, { lamps: [{ p: [2.2, 3.6, 2.6], c: 0xffd9a8, i: 9 }] });
  return { group: g, ready: g.userData.ready };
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
  // at night: a soft, low, warm fill from in front (so his face can be read) plus the nearest lamp post
  const flood = { p: [statueAt.x + 2.6 * Math.sin(yaw), 0.6, statueAt.z + 2.6 * Math.cos(yaw)], c: 0xffd9b0, i: 3.2 };
  const statue = buildStatueGroup(ctx, { lamps: nearLamps(ctx, statueAt.x, statueAt.z, { extra: [flood] }) });
  statue.position.set(statueAt.x, 0, statueAt.z);
  statue.rotation.y = yaw;
  root.add(statue);
  const c = toWorld(statue, 0, 0, 0);
  // bench (seat height, the free seat to his right) and the figure
  const cb = toWorld(statue, (BX0 + BX1) / 2, 0, (BZ0 + BZ1) / 2); ctx.collide.addBox(cb.x, cb.z, BX1 - BX0 + 0.06, BZ1 - BZ0 + 0.06, yaw, 0, SEAT_W);
  ctx.collide.addBox(c.x, c.z, 0.7, 0.75, yaw, 0, 1.6);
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
