// "Unfinished Block P" — a crisp block letter P emerging from a rough-hewn limestone block, with a bronze
// student hammering a chisel into the still-uncut stone beneath the bowl.
import * as THREE from 'three';
import {
  Merger, mat, limestoneTex, graniteTex, noiseBump, flat, fbm3, rng, bronzeMat, buildFigure, textTex, extrudePoly,
  paverTex, groundMat, polarRing, toWorld, addWeather,
  addPhoto,
} from './_sharedA.js';

const BASE_H = 0.3;
const BW = 3.0, BH = 2.8, BD = 1.4;          // rough block
const P_X = -0.15, P_Y = BASE_H + 0.3;       // P placement (bottom-left origin of outline coords below)

/** Box with displaced, flat-shaded faces (chisel facets). Bottom stays flat. */
function roughBox(w, h, d, seg, amp, seed, keepFront = null) {
  const g = new THREE.BoxGeometry(w, h, d, Math.round(w * seg), Math.round(h * seg), Math.round(d * seg));
  const p = g.attributes.position, v = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    dir.set(v.x / (w / 2), v.y / (h / 2), v.z / (d / 2));
    // push mostly along the dominant face axis to keep the block boxy
    const ax = Math.abs(dir.x), ay = Math.abs(dir.y), az = Math.abs(dir.z);
    const m = Math.max(ax, ay, az);
    dir.set(ax > m - 0.15 ? Math.sign(v.x) : 0, ay > m - 0.15 ? Math.sign(v.y) : 0, az > m - 0.15 ? Math.sign(v.z) : 0).normalize();
    const n1 = fbm3(v.x * 1.1 + seed, v.y * 1.1, v.z * 1.1, 4) - 0.5;
    const n2 = fbm3(v.x * 3.7, v.y * 3.7 + seed, v.z * 3.7, 3) - 0.5;
    let s = n1 * amp * 2.2 + n2 * amp * 0.8 - amp * 0.15;
    const bottom = THREE.MathUtils.smoothstep(v.y + h / 2, 0, 0.25);
    if (keepFront && v.z > d / 2 - 0.01) s *= keepFront(v);
    if (dir.y < -0.5) s = 0;
    v.addScaledVector(dir, s * bottom);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return flat(g);
}

export function build(ctx, lm) {
  lm = lm || ctx.data.landmarks.blockP || { x: 79.6, z: 175.7 };
  const group = new THREE.Group();
  group.name = 'blockP';
  group.position.set(lm.x, 0, lm.z);
  group.rotation.y = -Math.PI / 2;           // sculpture front (+z local) faces west, toward the seating circle
  const M = new Merger();
  const LS = 1.6;

  // ---------------- base and plaza
  M.add('base', extrudePoly([-1.95, -1.55, 1.95, -1.55, 1.95, 2.05, -1.95, 2.05], BASE_H, { bevel: 0.03, center: false }).rotateX(-Math.PI / 2).rotateX(Math.PI).translate(0, BASE_H, 0), null, 1.5);
  M.add('paver', polarRing(0.001, 3.6, 48, 1.6, 0.025), mat(0, 0, 0.25), 'keep');

  // ---------------- rough limestone block (front face calmer where the P sits)
  const pMask = (v) => (Math.abs(v.x - 0.0) < 1.1 && v.y > -1.0 ? 0.45 : 1.0);
  M.add('rough', roughBox(BW, BH, BD, 7, 0.12, 3.1, pMask), mat(0, BASE_H + BH / 2, 0), LS);
  // broken top crest and a raw lump still covering the space under the bowl
  M.add('rough', roughBox(1.3, 0.45, 0.9, 10, 0.1, 7.7), mat(0.7, BASE_H + BH + 0.12, -0.15, 0, 0.3, 0.08), LS);
  M.add('rough', roughBox(1.1, 1.3, 0.55, 12, 0.07, 5.5), mat(0.25, BASE_H + 0.65, BD / 2 + 0.06), LS);
  // chips + rubble at the foot of the stone
  const r = rng(77);
  for (let i = 0; i < 22; i++) {
    const s = 0.05 + r() * 0.12;
    const ic = new THREE.IcosahedronGeometry(s, 0);
    const pa = ic.attributes.position;
    for (let k = 0; k < pa.count; k++) pa.setXYZ(k, pa.getX(k) * (0.7 + r() * 0.6), pa.getY(k) * (0.5 + r() * 0.4), pa.getZ(k) * (0.7 + r() * 0.6));
    const x = -0.2 + r() * 1.6, z = BD / 2 + 0.15 + r() * 0.8;
    M.add('rough', flat(ic), mat(x, BASE_H + s * 0.35, z, r() * 3, r() * 3, r() * 3), LS);
  }

  // ---------------- the clean, crisp block P (slab serifs, chamfered bowl)
  const outline = [-0.85, 0, 0.05, 0, 0.05, 0.22, -0.2, 0.22, -0.2, 1.05, 0.5, 1.05, 0.85, 1.4, 0.85, 2.0, 0.5, 2.35, -0.85, 2.35, -0.85, 2.13, -0.65, 2.13, -0.65, 0.22, -0.85, 0.22];
  const counter = [-0.2, 1.35, -0.2, 2.05, 0.4, 2.05, 0.55, 1.9, 0.55, 1.5, 0.4, 1.35];
  const pg = extrudePoly(outline, 0.5, { bevel: 0.025, center: false, holes: [counter] });
  M.add('cleanP', pg, mat(P_X, P_Y, BD / 2 - 0.12), 0.9);

  // ---------------- bronze student with hammer and chisel
  const hammer = [
    new THREE.CylinderGeometry(0.014, 0.016, 0.34, 8).rotateX(Math.PI / 2).translate(0, 0, -0.12),
    new THREE.BoxGeometry(0.055, 0.14, 0.06).translate(0, 0, -0.3),
  ];
  const chisel = [
    new THREE.CylinderGeometry(0.013, 0.011, 0.26, 8).translate(0, -0.1, 0),
    new THREE.CylinderGeometry(0.004, 0.011, 0.04, 8).translate(0, -0.25, 0),
  ];
  const fig = buildFigure({
    pelvis: [0, 0.05, 0], spine: [0.12, 0.08, 0], head: [0.15, -0.05, 0],
    lShoulder: [-1.2, 0, 0], lElbow: [-0.4, 0, 0], lWrist: [0, 0, 0],
    rShoulder: [-2.6, 0, -0.2], rElbow: [-1.0, 0, 0], rWrist: [0.3, 0, 0],
    lHip: [-0.32, 0, 0.04], lKnee: [0.3, 0, 0], lAnkle: [0.02, 0, 0],
    rHip: [0.22, 0, -0.05], rKnee: [0.12, 0, 0], rAnkle: [-0.2, 0, 0],
    hipY: -0.03,
  }, { scale: 1.0, cap: true, attach: { rHand: hammer, lHand: chisel } });
  const facing = Math.atan2(-0.6, -0.8);                     // toward the uncut stone under the bowl
  const SX = 1.11, SZ = 1.53;
  const fm = mat(SX, BASE_H, SZ, 0, facing, 0);
  for (const g of fig.geoms) M.add('bronze', g, fm, 0.6);
  // backpack slung at his feet
  M.add('bronze', new THREE.BoxGeometry(0.3, 0.38, 0.16), mat(1.65, BASE_H + 0.17, 1.2, 0.1, 0.5, 0.25), 0.6);
  M.add('bronze', new THREE.TorusGeometry(0.1, 0.02, 6, 12, Math.PI), mat(1.65, BASE_H + 0.36, 1.2, 0, 0.5, 0.25), 0.6);

  // ---------------- plaque on the base front
  M.add('plaque', new THREE.PlaneGeometry(0.9, 0.2), mat(-0.9, BASE_H / 2, 2.051), 'keep');
  const plaqueTex = textTex(512, 114, (c, w, h) => {
    c.fillStyle = '#5c4125'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d6b679'; c.lineWidth = 5; c.strokeRect(6, 6, w - 12, h - 12);
    c.fillStyle = '#ebd39f'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 44px Georgia, serif'; c.fillText('UNFINISHED BLOCK P', w / 2, h / 2 - 8);
    c.font = '20px Georgia, serif'; c.fillText('EVER GRATEFUL · EVER TRUE', w / 2, h / 2 + 30);
  });

  const roughMat = new THREE.MeshStandardMaterial({ map: limestoneTex(false), bumpMap: noiseBump('rough', 2), bumpScale: 2.0, roughness: 0.97, color: 0xe2d8c4 });
  const mats = {
    rough: roughMat,
    cleanP: new THREE.MeshStandardMaterial({ map: limestoneTex(false), roughness: 0.5, color: 0xfffbf2, bumpMap: noiseBump('lime'), bumpScale: 0.15 }),
    bronze: bronzeMat(false),
    base: new THREE.MeshStandardMaterial({ map: graniteTex(false), roughness: 0.55 }),
    paver: groundMat(paverTex('brick')),
    plaque: new THREE.MeshStandardMaterial({ map: plaqueTex, metalness: 0.7, roughness: 0.4 }),
  };
  addWeather(mats.rough, ctx, { wet: 0.5 });
  addWeather(mats.cleanP, ctx, { wet: 0.45 });
  addWeather(mats.bronze, ctx, { wet: 0.15 });
  addWeather(mats.base, ctx, { wet: 0.3 });
  addWeather(mats.paver, ctx, { wet: 0.45 });
  addPhoto(mats.rough, ctx, 'limestone', { tile: 1.6, color: [0.5, 0.46, 0.37], normal: 1.0, grime: 0.6 });
  addPhoto(mats.cleanP, ctx, 'limestone', { tile: 0.9, color: [0.64, 0.6, 0.51], normal: 0.35, streak: 0 });
  addPhoto(mats.paver, ctx, 'pavers', { tile: 1.6, color: [0.33, 0.12, 0.075], grime: 0, streak: 0 });
  M.build(mats, { group, noCast: ['paver', 'plaque'] });

  // ---------------- colliders + label
  const ry = group.rotation.y;
  const c0 = toWorld(group, 0, 0, 0.25);
  ctx.collide.addBox(c0.x, c0.z, 3.9, 3.6, ry, 0, BASE_H);
  const c1 = toWorld(group, 0, 0, 0.05);
  ctx.collide.addBox(c1.x, c1.z, BW + 0.2, BD + 0.5, ry, 0, BASE_H + BH + 0.4);
  const cs = toWorld(group, SX, 0, SZ);
  ctx.collide.addCircle(cs.x, cs.z, 0.35, 0, 2.3);
  ctx.labels.add({ name: 'Unfinished Block P', x: lm.x, z: lm.z, r: 16 });
  return { group };
}
