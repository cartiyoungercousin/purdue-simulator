// "Unfinished Block P" (Rick & Rita Hadley, dedicated 2008, given by the Order of the Iron Key) — an 8-ft bronze
// cast and patinated to read as Indiana limestone: a crisp block letter P only partly freed from a rough-hewn,
// chisel-faceted block, with the class's vision statement carried on a scroll on the side of the stone.
import * as THREE from 'three';
import {
  Merger, mat, limestoneTex, graniteTex, noiseBump, flat, fbm3, rng, textTex, extrudePoly,
  paverTex, groundMat, polarRing, toWorld, addWeather,
  addPhoto,
} from './_sharedA.js';

const BASE_H = 0.3;
const BW = 2.5, BH = 2.0, BD = 1.25;         // rough block (with the broken crest the piece stands ~2.45 m)
const P_S = 0.8, P_X = -0.1, P_Y = BASE_H + 0.12; // P scale + placement (bottom-left origin of outline coords below)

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
  M.add('base', extrudePoly([-1.6, -1.1, 1.6, -1.1, 1.6, 1.5, -1.6, 1.5], BASE_H, { bevel: 0.03, center: false }).rotateX(-Math.PI / 2).rotateX(Math.PI).translate(0, BASE_H, 0), null, 1.5);
  M.add('paver', polarRing(0.001, 3.0, 48, 1.6, 0.025), mat(0, 0, 0.2), 'keep');

  // ---------------- rough limestone block (front face calmer where the P sits)
  const pMask = (v) => (Math.abs(v.x - 0.0) < 1.1 && v.y > -1.0 ? 0.45 : 1.0);
  M.add('rough', roughBox(BW, BH, BD, 7, 0.12, 3.1, pMask), mat(0, BASE_H + BH / 2, 0), LS);
  // broken top crest and a raw lump still covering the space under the bowl
  M.add('rough', roughBox(1.1, 0.4, 0.8, 10, 0.09, 7.7), mat(0.55, BASE_H + BH + 0.1, -0.12, 0, 0.3, 0.08), LS);
  M.add('rough', roughBox(0.9, 1.0, 0.45, 12, 0.06, 5.5), mat(0.2, BASE_H + 0.5, BD / 2 + 0.04), LS);
  // the scroll: a sheet laid against the right flank of the block, both ends rolled up
  {
    const sx = BW / 2 + 0.07, sy = BASE_H + 1.05, SW = 0.95, SH = 0.7;
    const sm = mat(sx, sy, 0.02, 0, Math.PI / 2, -0.04);
    M.add('scroll', new THREE.BoxGeometry(SW, SH, 0.03), sm, 0.9);
    M.add('scrollText', new THREE.PlaneGeometry(SW - 0.12, SH - 0.1), sm.clone().multiply(mat(0, 0, 0.0165)), 'keep');
    for (const e of [-1, 1]) {
      M.add('scroll', new THREE.CylinderGeometry(0.06, 0.06, SH + 0.06, 16), sm.clone().multiply(mat(e * (SW / 2 + 0.03), 0, 0.03)), 0.9);
      for (const k of [-1, 1]) M.add('scroll', new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12), sm.clone().multiply(mat(e * (SW / 2 + 0.03), k * (SH / 2 + 0.035), 0.03)), 0.9);
    }
  }

  // ---------------- the clean, crisp block P (slab serifs, chamfered bowl)
  const outline = [-0.85, 0, 0.05, 0, 0.05, 0.22, -0.2, 0.22, -0.2, 1.05, 0.5, 1.05, 0.85, 1.4, 0.85, 2.0, 0.5, 2.35, -0.85, 2.35, -0.85, 2.13, -0.65, 2.13, -0.65, 0.22, -0.85, 0.22];
  const counter = [-0.2, 1.35, -0.2, 2.05, 0.4, 2.05, 0.55, 1.9, 0.55, 1.5, 0.4, 1.35];
  const pg = extrudePoly(outline, 0.5, { bevel: 0.025, center: false, holes: [counter] });
  M.add('cleanP', pg.scale(P_S, P_S, 1), mat(P_X, P_Y, BD / 2 - 0.12), 0.9);

  // ---------------- plaque on the base front
  M.add('plaque', new THREE.PlaneGeometry(0.9, 0.2), mat(-0.7, BASE_H / 2, 1.501), 'keep');
  const plaqueTex = textTex(512, 114, (c, w, h) => {
    c.fillStyle = '#5c4125'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d6b679'; c.lineWidth = 5; c.strokeRect(6, 6, w - 12, h - 12);
    c.fillStyle = '#ebd39f'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 46px Georgia, serif'; c.fillText('UNFINISHED BLOCK P', w / 2, h / 2 + 2);
  });

  // the statement's wording isn't reproduced: incised lines of text read as an inscription at viewing distance
  const scrollTex = textTex(512, 384, (c, w, h) => {
    c.clearRect(0, 0, w, h); const rr = rng(5); c.fillStyle = 'rgba(80,66,46,0.55)';
    for (let y = 40; y < h - 20; y += 26) { let x = 30; const end = y > h - 60 ? w * 0.55 : w - 30; while (x < end) { const lw = 10 + rr() * 38; c.fillRect(x, y, Math.min(lw, end - x), 6); x += lw + 9; } }
  });
  const roughMat = new THREE.MeshStandardMaterial({ map: limestoneTex(false), bumpMap: noiseBump('rough', 2), bumpScale: 2.0, roughness: 0.97, color: 0xe2d8c4 });
  const mats = {
    rough: roughMat,
    cleanP: new THREE.MeshStandardMaterial({ map: limestoneTex(false), roughness: 0.5, color: 0xfffbf2, bumpMap: noiseBump('lime'), bumpScale: 0.15 }),
    scroll: new THREE.MeshStandardMaterial({ map: limestoneTex(false), roughness: 0.6, color: 0xf6efe0, bumpMap: noiseBump('lime'), bumpScale: 0.2 }),
    scrollText: new THREE.MeshStandardMaterial({ map: scrollTex, transparent: true, alphaTest: 0.2, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    base: new THREE.MeshStandardMaterial({ map: graniteTex(false), roughness: 0.55 }),
    paver: groundMat(paverTex('brick')),
    plaque: new THREE.MeshStandardMaterial({ map: plaqueTex, metalness: 0.7, roughness: 0.4 }),
  };
  addWeather(mats.rough, ctx, { wet: 0.5 });
  addWeather(mats.cleanP, ctx, { wet: 0.45 });
  addWeather(mats.scroll, ctx, { wet: 0.45 });
  addWeather(mats.base, ctx, { wet: 0.3 });
  addWeather(mats.paver, ctx, { wet: 0.45 });
  addPhoto(mats.paver, ctx, 'pavers', { tile: 1.6, color: [0.33, 0.12, 0.075], grime: 0, streak: 0 });
  M.build(mats, { group, noCast: ['paver', 'plaque', 'scrollText'] });

  // ---------------- colliders + label
  const ry = group.rotation.y;
  const c0 = toWorld(group, 0, 0, 0.2);
  ctx.collide.addBox(c0.x, c0.z, 3.2, 2.6, ry, 0, BASE_H);
  const c1 = toWorld(group, 0, 0, 0.05);
  ctx.collide.addBox(c1.x, c1.z, BW + 0.2, BD + 0.5, ry, 0, BASE_H + BH + 0.4);
  ctx.labels.add({ name: 'Unfinished Block P', x: lm.x, z: lm.z, r: 16 });
  return { group };
}
