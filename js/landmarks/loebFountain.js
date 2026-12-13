// Loeb Fountain (Founders Park, in front of Hovde Hall; given 1959, rebuilt as a walk-through fountain 1993-94).
// There is no basin: 24 limestone-capped bollards stand round a disc of poured, imprinted concrete that mimics
// granite (tawny pink with charcoal and antique-rose stones), split into six sections by plain concrete spokes
// fanning from the centre. Each bollard throws an arc of water in toward the large hollowed rainbow-granite cup
// at the centre; the water runs off the paving into a trench drain round the perimeter. Night: lights in the
// bollard faces and round the cup.
import * as THREE from 'three';
import {
  Merger, mat, graniteTex, limestoneTex, concreteTex, noiseBump, paverTex, lathe, canvasTex, groundMat, polarRing,
  rippleWaterMat, createJets, makeNightList, textTex, rng,
  addWeather, WARM_LIGHT, GOLD_LIGHT,
  addPhoto,
} from './_sharedA.js';

const NB = 24;

// imprinted concrete: random-coursed "granite" setts pressed into a tawny pink slab; 1 tile = 2 m
function imprintTex() {
  return canvasTex('loebImprint', 1024, 1024, (g, w) => {
    const r = rng(41);
    g.fillStyle = '#6f5a52'; g.fillRect(0, 0, w, w); // joint (darker release-agent colour)
    const rowH = w / 8;
    for (let row = 0; row < 8; row++) {
      let x = -r() * rowH;
      while (x < w) {
        const bw = rowH * (0.9 + r() * 1.3), y = row * rowH;
        const t = r(), base = t < 0.62 ? [196, 146, 128] : t < 0.85 ? [168, 112, 106] : [92, 86, 88]; // pink / antique rose / charcoal
        const k = (r() - 0.5) * 26;
        g.fillStyle = `rgb(${base[0] + k | 0},${base[1] + k | 0},${base[2] + k | 0})`;
        const j = 5;
        for (const ox of [0, -w, w]) g.fillRect(x + j + ox, y + j, bw - 2 * j, rowH - 2 * j);
        // granite speckle
        for (let i = 0; i < 60; i++) {
          const sx = x + j + r() * (bw - 2 * j), sy = y + j + r() * (rowH - 2 * j);
          g.fillStyle = r() < 0.5 ? 'rgba(40,34,36,0.35)' : 'rgba(255,240,230,0.25)';
          g.fillRect(((sx % w) + w) % w, sy, 3, 3);
        }
        x += bw;
      }
    }
  });
}

/** Flat disc / annulus sector with planar UVs (s metres per tile). */
function planarDisc(r0, r1, segs, y, s, phi0 = 0, phiLen = Math.PI * 2) {
  const g = new THREE.RingGeometry(Math.max(r0, 0.001), r1, segs, 1, phi0, phiLen).rotateX(-Math.PI / 2).translate(0, y, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / s, p.getZ(i) / s);
  return g;
}

export function build(ctx, lm) {
  lm = lm || ctx.data.landmarks.loebFountain || { x: -150.2, z: 251.1 };
  let R = 7.2;
  if (lm.p && lm.p.length >= 6) {
    let s = 0; const n = lm.p.length / 2;
    for (let i = 0; i < lm.p.length; i += 2) s += Math.hypot(lm.p[i] - lm.x, lm.p[i + 1] - lm.z);
    R = THREE.MathUtils.clamp(s / n, 5, 10);
  }
  const RB = R - 0.25;               // bollard circle
  const RD = R - 0.75;               // trench drain (inside the bollards)
  const CUP_R = 0.95, CUP_H = 0.72;
  const group = new THREE.Group();
  group.name = 'loebFountain';
  group.position.set(lm.x, 0, lm.z);
  const M = new Merger();
  const night = makeNightList();

  // ---------------- paving: six imprinted sections separated by concrete spokes, concrete edge band
  const SP = 0.3; // spoke width
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2;
    M.add('imprint', planarDisc(CUP_R + 0.35, RD - 0.12, 20, 0.03, 2.0, a0, Math.PI / 3), null, 'keep');
    const ac = a0 + Math.PI / 6 + Math.PI / 6; // spoke on the section boundary
    const L = RD - 0.12 - (CUP_R + 0.35), rm = (RD - 0.12 + CUP_R + 0.35) / 2;
    M.add('conc', new THREE.PlaneGeometry(L, SP).rotateX(-Math.PI / 2).rotateY(-ac), mat(Math.cos(ac) * rm, 0.034, Math.sin(ac) * rm), 1.6);
  }
  M.add('conc', planarDisc(CUP_R, CUP_R + 0.35, 48, 0.033, 1.6), null, 'keep');             // collar round the cup
  M.add('conc', planarDisc(RD - 0.12, RD - 0.07, 72, 0.033, 1.6), null, 'keep');
  M.add('drain', planarDisc(RD - 0.07, RD + 0.07, 96, 0.034, 0.5), null, 'keep');           // trench drain grate
  M.add('conc', planarDisc(RD + 0.07, R + 0.55, 72, 0.032, 1.6), null, 'keep');             // band under the bollards

  // ---------------- the central rainbow-granite cup (hollowed, water brimming in it)
  M.add('cup', lathe([0.001, 0, 0.62, 0, 0.66, 0.06, 0.6, 0.14, 0.62, 0.3, 0.78, 0.5, CUP_R, CUP_H - 0.05, CUP_R - 0.02, CUP_H, CUP_R - 0.12, CUP_H, CUP_R - 0.2, CUP_H - 0.12, 0.45, CUP_H - 0.24, 0.001, CUP_H - 0.26], 48), null, 'keep');
  M.add('steel', new THREE.CylinderGeometry(0.06, 0.08, 0.08, 10), mat(0, CUP_H - 0.2, 0), 'keep');

  // ---------------- 24 bollards: rubbed limestone shaft, chamfered cap, a bronze nozzle and a light in the inner face
  const lensG = new THREE.CircleGeometry(0.06, 12);
  for (let i = 0; i < NB; i++) {
    const a = (i / NB) * Math.PI * 2, bm = mat(Math.cos(a) * RB, 0, Math.sin(a) * RB, 0, -a - Math.PI / 2, 0); // local +z faces the centre
    M.add('lime', new THREE.BoxGeometry(0.36, 0.06, 0.36), bm.clone().multiply(mat(0, 0.03, 0)), 1.2);
    M.add('lime', new THREE.BoxGeometry(0.3, 0.6, 0.3), bm.clone().multiply(mat(0, 0.36, 0)), 1.2);
    M.add('limeCap', new THREE.CylinderGeometry(0.17 * Math.SQRT2, 0.21 * Math.SQRT2, 0.12, 4, 1).rotateY(Math.PI / 4), bm.clone().multiply(mat(0, 0.72, 0)), 1.2);
    M.add('limeCap', new THREE.CylinderGeometry(0.06 * Math.SQRT2, 0.17 * Math.SQRT2, 0.06, 4, 1).rotateY(Math.PI / 4), bm.clone().multiply(mat(0, 0.81, 0)), 1.2);
    M.add('bronze', new THREE.CylinderGeometry(0.035, 0.045, 0.06, 10).rotateX(Math.PI / 2 - 0.5), bm.clone().multiply(mat(0, 0.56, 0.165)), 'keep');
    M.add(i % 3 === 1 ? 'lensGold' : 'lens', lensG.clone(), bm.clone().multiply(mat(0, 0.26, 0.152)), 'keep');
  }
  // in-paving uplights round the cup
  const upG = new THREE.CircleGeometry(0.1, 12).rotateX(-Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2, rr = CUP_R + 0.17;
    M.add('steel', new THREE.CylinderGeometry(0.13, 0.13, 0.012, 14), mat(Math.cos(a) * rr, 0.036, Math.sin(a) * rr), 'keep');
    M.add('lens', upG.clone(), mat(Math.cos(a) * rr, 0.043, Math.sin(a) * rr), 'keep');
  }

  // ---------------- plaza beyond: concrete pavers, benches, name stone
  const P1 = R + 0.55, P2 = R + 4.3, P3 = R + 4.7;
  M.add('paver', polarRing(P1, P2, 72, 1.6, 0.03), null, 'keep');
  M.add('band', polarRing(P2, P3, 72, 0.8, 0.035), null, 'keep');
  const benches = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, r = (P1 + P2) / 2 + 0.6;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r, ry = -a + Math.PI / 2;
    const base = mat(bx, 0, bz, 0, ry, 0);
    M.add('lime', new THREE.BoxGeometry(2.2, 0.1, 0.6), base.clone().multiply(mat(0, 0.45, 0)), 1.2);
    M.add('lime', new THREE.BoxGeometry(0.34, 0.4, 0.5), base.clone().multiply(mat(-0.75, 0.2, 0)), 1.2);
    M.add('lime', new THREE.BoxGeometry(0.34, 0.4, 0.5), base.clone().multiply(mat(0.75, 0.2, 0)), 1.2);
    benches.push([bx, bz, ry]);
  }
  const mk = mat(0, 0, P1 + 0.45);
  M.add('lime', new THREE.BoxGeometry(1.1, 0.5, 0.45), mk.clone().multiply(mat(0, 0.25, 0)), 1.2);
  M.add('limeCap', new THREE.BoxGeometry(1.2, 0.08, 0.55), mk.clone().multiply(mat(0, 0.54, 0)), 1.2);
  M.add('plaque', new THREE.PlaneGeometry(0.85, 0.24), mk.clone().multiply(mat(0, 0.27, 0.228)), 'keep');

  // ---------------- materials
  // thin sheet of water running over the paving, and the brimming cup
  const film = rippleWaterMat(ctx, { center: [lm.x, lm.z], color: 0x8a9ea2, opacity: 0.28, strength: 0.7, rings: 2.2 });
  const pool = rippleWaterMat(ctx, { center: [lm.x, lm.z], color: 0x5f8a92, opacity: 0.7, strength: 1.4, rings: 3, key: 'L' });
  night.add(film, 0, 0.12); night.add(pool, 0, 0.3);
  const lens = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: WARM_LIGHT, roughness: 0.2 }), 0, 4.5);
  const lensGold = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2620, emissive: GOLD_LIGHT, roughness: 0.2 }), 0, 4.5);
  const plaqueTex = textTex(512, 144, (g, w, h) => {
    g.fillStyle = '#5b4126'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d9b77a'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#ecd29a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 54px Georgia, serif'; g.fillText('LOEB FOUNTAIN', w / 2, h / 2 - 16);
    g.font = '24px Georgia, serif'; g.fillText('PURDUE UNIVERSITY', w / 2, h / 2 + 36);
  });
  const drainTex = canvasTex('loebDrain', 128, 128, (g, w) => {
    g.fillStyle = '#2a2a2a'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#0a0a0a'; for (let i = 0; i < 8; i++) g.fillRect(i * 16 + 4, 10, 8, w - 20);
  });
  const mats = {
    imprint: groundMat(imprintTex(), { roughness: 0.55, polygonOffsetUnits: -4 }),
    conc: groundMat(concreteTex(), { roughness: 0.8, polygonOffsetUnits: -6 }),
    drain: groundMat(drainTex, { roughness: 0.5, metalness: 0.4, polygonOffsetUnits: -8 }),
    cup: new THREE.MeshStandardMaterial({ map: graniteTex(false), color: 0xd9a48c, roughness: 0.25, metalness: 0.05 }),
    lime: new THREE.MeshStandardMaterial({ map: limestoneTex(false), bumpMap: noiseBump('lime'), bumpScale: 0.3, roughness: 0.78 }),
    limeCap: new THREE.MeshStandardMaterial({ map: limestoneTex(false), bumpMap: noiseBump('lime'), bumpScale: 0.25, roughness: 0.7, color: 0xfffbf4 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.35, metalness: 0.9 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.18, metalness: 1.0 }),
    lens, lensGold,
    band: groundMat(graniteTex(false), { roughness: 0.5, polygonOffsetUnits: -6 }),
    paver: groundMat(paverTex('concrete')),
    plaque: new THREE.MeshStandardMaterial({ map: plaqueTex, metalness: 0.7, roughness: 0.4 }),
  };
  for (const k of ['imprint', 'conc', 'drain', 'paver', 'band']) addWeather(mats[k], ctx, { wet: 0.5 });
  for (const k of ['lime', 'limeCap']) addWeather(mats[k], ctx, { wet: 0.5 });
  addWeather(mats.cup, ctx, { wet: 0.2 });
  addWeather(mats.steel, ctx, { wet: 0.02, snow: 0.6 });
  addPhoto(mats.lime, ctx, 'limestone', { tile: 1.2, color: [0.58, 0.53, 0.43] });
  addPhoto(mats.paver, ctx, 'pavers', { tile: 1.6, color: [0.36, 0.35, 0.33], grime: 0, streak: 0 });
  M.build(mats, { group, noCast: ['imprint', 'conc', 'drain', 'band', 'paver', 'lens', 'lensGold', 'plaque'] });
  const fmesh = new THREE.Mesh(new THREE.CircleGeometry(RD - 0.1, 48).rotateX(-Math.PI / 2).translate(0, 0.045, 0), film);
  fmesh.receiveShadow = true; fmesh.renderOrder = 1; group.add(fmesh);
  const pmesh = new THREE.Mesh(new THREE.CircleGeometry(CUP_R - 0.1, 32).rotateX(-Math.PI / 2).translate(0, CUP_H - 0.05, 0), pool);
  pmesh.renderOrder = 1; group.add(pmesh);

  // ---------------- jets: one arc from every bollard, landing round the cup; a low bubbler welling in the cup
  const jets = [{ o: [0, CUP_H - 0.12, 0], v: [0, 2.6, 0], spread: 0.25, count: 260, size: 0.11, floorY: CUP_H - 0.05, jitter: 0.12 }];
  for (let i = 0; i < NB; i++) {
    const a = (i / NB) * Math.PI * 2, rr = RB - 0.17, y0 = 0.56, vy = 4.6;
    const t = (vy + Math.sqrt(vy * vy + 4 * 4.9 * y0)) / (2 * 4.9), d = rr - (CUP_R + 0.4);
    jets.push({ o: [Math.cos(a) * rr, y0, Math.sin(a) * rr], v: [-Math.cos(a) * d / t, vy, -Math.sin(a) * d / t], spread: 0.03, count: 95, size: 0.07, floorY: 0.04 });
  }
  const jp = createJets(ctx, jets, { opacity: 0.72, seed: 23, glow: WARM_LIGHT });
  jp.points.renderOrder = 3;
  group.add(jp.points);

  // ---------------- colliders + label (the paving is walk-through)
  for (let i = 0; i < NB; i++) { const a = (i / NB) * Math.PI * 2; ctx.collide.addCircle(lm.x + Math.cos(a) * RB, lm.z + Math.sin(a) * RB, 0.24, 0, 0.84); }
  ctx.collide.addCircle(lm.x, lm.z, CUP_R, 0, CUP_H);
  for (const [bx, bz, ry] of benches) ctx.collide.addBox(lm.x + bx, lm.z + bz, 2.2, 0.6, ry, 0, 0.5);
  ctx.collide.addBox(lm.x, lm.z + P1 + 0.45, 1.1, 0.45, 0, 0, 0.6);
  ctx.labels.add({ name: 'Loeb Fountain', x: lm.x, z: lm.z, r: 22 });

  function update(dt, env) {
    night.update(env?.night ?? ctx.uniforms.uNight.value);
    jp.update();
  }
  update(0, ctx.env);
  return { group, update };
}
