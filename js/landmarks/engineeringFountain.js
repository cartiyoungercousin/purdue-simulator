// Engineering Fountain (1989), Purdue Mall — two tall curved concrete blades facing each other across a
// narrow gap, each sweeping down into a long quarter-round wing; gold truss latticework and ladder ribs on
// the faces, a dark bronze slotted column in the gap with a tall central jet, sheet water down the inner
// channels, in a long rounded-rectangle concrete basin on a paver plaza where the Mall footways meet.
import * as THREE from 'three';
import {
  Merger, mat, concreteTex, noiseBump, paverTex, groundMat, polarRing, canvasTex, rng, addPatch,
  rippleWaterMat, curtainMat, createJets, makeNightList, addWeather, WARM_LIGHT, GOLD_LIGHT,
} from './_sharedA.js';

// sculpture (local frame: x = along the wings, z = through the gap, y up)
const G = 0.85;                 // half gap between the blades
const H = 12.6;                 // blade height
const LEAN = 0.3;               // inner edge leans outward this much at the top
const XW0 = G + 3.4, YW0 = 4.2; // where the wing leaves the blade (blade base width 3.4 m)
const XT = 10.0, YT = 0.6;      // wing tip
// basin (rounded rectangle)
const BL = 10.9, BW = 4.7, BR = 3.0, CURB_T = 0.45, CURB_H = 0.62, WATER_Y = 0.4;
const PLAZA_R = 14.6;

const innerX = (y) => G + LEAN * (y / H);
function wingY(a) { return YT + (YW0 - YT) * (1 - Math.sin(a)); }
function wingX(a) { return XW0 + (XT - XW0) * (1 - Math.cos(a)); }
const T0 = 0.33;                // half thickness of the wings and the lower blade (0.66 m)
function thickness(x, y) { return T0 - 0.06 * THREE.MathUtils.smoothstep(y, YW0, H); }

function innerEdge(p, yFrom, yTo, n) {        // points down the (leaning) inner edge, excluding yFrom
  for (let k = 1; k <= n; k++) { const y = yFrom + (yTo - yFrom) * (k / n); p.push(innerX(y), y); }
}
/** Front-view outlines (CCW in x,y) of the +x blade: lower slab incl. the wing, and the tapering upper blade. */
function bladeOutlines() {
  const low = [G, 0];
  for (let x = G + 0.6; x < XT; x += 0.6) low.push(x, 0);
  low.push(XT, 0, XT, YT);
  for (let i = 15; i >= 0; i--) { const a = (i / 16) * Math.PI / 2; low.push(wingX(a), wingY(a)); }
  for (let x = XW0 - 0.5; x > innerX(YW0) + 0.2; x -= 0.5) low.push(x, YW0);
  low.push(innerX(YW0), YW0);
  innerEdge(low, YW0, 0, 6); low.length -= 2;  // last point would duplicate (G, 0)
  const up = [innerX(YW0), YW0];
  for (let x = innerX(YW0) + 0.5; x < XW0; x += 0.5) up.push(x, YW0);
  up.push(XW0, YW0);
  const yTopOuter = H - 0.9, x0 = G + LEAN + 1.45;
  for (let i = 1; i <= 16; i++) {
    const u = 1 - i / 16;                       // from the wing junction up to the top; flare in the lower third
    up.push(x0 + (XW0 - x0) * Math.pow(u, 2.6), yTopOuter + (YW0 - yTopOuter) * u);
  }
  up.push(G + LEAN, H);
  innerEdge(up, H, YW0, 10); up.length -= 2;
  return [low, up];
}
function bladeGeometry() {
  const parts = [];
  for (const o of bladeOutlines()) {
    const sh = new THREE.Shape();
    sh.moveTo(o[0], o[1]);
    for (let i = 2; i < o.length; i += 2) sh.lineTo(o[i], o[i + 1]);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1, steps: 8, bevelEnabled: false });
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i); const y = p.getY(i), zn = (p.getZ(i) - 0.5) * 2;   // -1..1
      if (Math.abs(x - innerX(y)) < 1e-3 && y > 0.01) x += 0.22 * (1 - zn * zn); // concave inner channel
      p.setXYZ(i, x, y, zn * thickness(x, y));
    }
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    parts.push(g);
  }
  return parts;
}
/** Rounded rectangle, CCW flat points. */
function rrect(L, W, r, n = 6) {
  const pts = [];
  const corners = [[L - r, W - r, 0], [-(L - r), W - r, Math.PI / 2], [-(L - r), -(W - r), Math.PI], [L - r, -(W - r), Math.PI * 1.5]];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * Math.PI / 2;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}
function shapeOf(pts, holes = []) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) sh.lineTo(pts[i], pts[i + 1]);
  for (const h of holes) {
    const hp = new THREE.Path(); hp.moveTo(h[0], h[1]);
    for (let i = 2; i < h.length; i += 2) hp.lineTo(h[i], h[i + 1]);
    sh.holes.push(hp);
  }
  return sh;
}
/** Gold triangulated truss lattice on transparent background (1 tile = 1 m). */
function latticeTex() {
  return canvasTex('efLattice', 256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#e2c27c'; g.lineCap = 'square';
    g.lineWidth = 9; g.strokeRect(5, 5, w - 10, h - 10);
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    g.lineWidth = 4;
    for (const [y0, y1] of [[5, h / 2], [h / 2, h - 5]]) {
      g.beginPath();
      for (let k = 0; k < 4; k++) {
        const x0 = (k * w) / 4, xm = x0 + w / 8, x1 = x0 + w / 4;
        g.moveTo(x0, y1); g.lineTo(xm, y0); g.lineTo(x1, y1);
      }
      g.stroke();
    }
    g.fillStyle = '#f0d898';
    for (let k = 0; k <= 8; k++) { g.beginPath(); g.arc((k * w) / 8, h / 2, 6, 0, Math.PI * 2); g.fill(); }
  }, { srgb: true });
}
function uvScale(geo, s) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / s, uv.getY(i) / s);
  return geo;
}
function rod(a, b, r, seg = 6) {
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r, r, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

export function build(ctx, lm) {
  lm = lm || ctx.data.landmarks.engineeringFountain || { x: 23.4, z: -150.6 };
  const group = new THREE.Group();
  group.name = 'engineeringFountain';
  group.position.set(lm.x, 0, lm.z);
  // The Mall's long footway runs NE-SW through the fountain; the blades' gap faces along it and the wings
  // span across it (the classic view from the Mall).
  let ax = 0.771, az = -0.637;
  for (const r of ctx.data.roads || []) {
    if (r.p.length !== 4) continue;
    const [x0, z0, x1, z1] = r.p;
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L > 50 && Math.min(Math.hypot(x0 - lm.x, z0 - lm.z), Math.hypot(x1 - lm.x, z1 - lm.z)) < 16) { ax = (x1 - x0) / L; az = (z1 - z0) / L; break; }
  }
  const spanX = -az, spanZ = ax;                        // wings run perpendicular to the Mall axis
  const yaw = Math.atan2(-spanZ, spanX);                // local +x -> span direction
  const sculpt = new THREE.Group();
  sculpt.rotation.y = yaw;
  group.add(sculpt);
  const night = makeNightList();
  const CS = 2.5;

  // ---------------- plaza + benches (world-aligned)
  const PM = new Merger();
  PM.add('paver', polarRing(0.001, PLAZA_R, 96, 1.6, 0.03), null, 'keep');
  PM.add('band', polarRing(PLAZA_R - 0.35, PLAZA_R, 96, 1.0, 0.034), null, 'keep');
  const benches = [];
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2, r = 12.7;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r, ry = -a + Math.PI / 2;
    const b = mat(bx, 0, bz, 0, ry, 0);
    PM.add('bench', new THREE.BoxGeometry(2.3, 0.1, 0.55), b.clone().multiply(mat(0, 0.45, 0)), 1.2);
    PM.add('bench', new THREE.BoxGeometry(0.34, 0.4, 0.5), b.clone().multiply(mat(-0.8, 0.2, 0)), 1.2);
    PM.add('bench', new THREE.BoxGeometry(0.34, 0.4, 0.5), b.clone().multiply(mat(0.8, 0.2, 0)), 1.2);
    benches.push([bx, bz, ry]);
  }
  PM.build({
    paver: addWeather(groundMat(paverTex('concrete')), ctx, { wet: 0.45 }),
    band: addWeather(groundMat(concreteTex(), { roughness: 0.8, polygonOffsetUnits: -6 }), ctx, { wet: 0.4 }),
    bench: addWeather(new THREE.MeshStandardMaterial({ map: concreteTex(), bumpMap: noiseBump('con'), bumpScale: 0.5, roughness: 0.85, color: 0xe8e3d8 }), ctx, { wet: 0.45 }),
  }, { group, noCast: ['paver', 'band'] });

  // ---------------- basin: long rounded-rectangle curb with coping and lattice panels
  const M = new Merger();
  const outer = rrect(BL, BW, BR), inner = rrect(BL - CURB_T, BW - CURB_T, BR - CURB_T);
  const curb = new THREE.ExtrudeGeometry(shapeOf(outer, [inner.slice().reverse()]), { depth: CURB_H, bevelEnabled: false, curveSegments: 4 });
  curb.rotateX(-Math.PI / 2);
  M.add('curb', curb, null, CS);
  const cope = new THREE.ExtrudeGeometry(shapeOf(rrect(BL + 0.05, BW + 0.05, BR + 0.05), [rrect(BL - CURB_T - 0.05, BW - CURB_T - 0.05, BR - CURB_T - 0.05).reverse()]), { depth: 0.08, bevelEnabled: false });
  cope.rotateX(-Math.PI / 2).translate(0, CURB_H, 0);
  M.add('curb', cope, null, CS);
  const floor = new THREE.ShapeGeometry(shapeOf(inner)).rotateX(-Math.PI / 2).translate(0, 0.03, 0);
  M.add('floor', floor, null, 2);
  for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) {
    const x = k * 2.2;
    M.add('panel', new THREE.BoxGeometry(1.6, 0.34, 0.02), mat(x, 0.3, s * (BW + 0.01)), 1);
    M.add('lattice', uvScale(new THREE.PlaneGeometry(1.5, 0.28), 0.6), mat(x, 0.3, s * (BW + 0.025), 0, s > 0 ? 0 : Math.PI, 0), 'keep');
  }

  // ---------------- the two blades with their wings
  const blade = bladeGeometry();
  // wing-face lattice panel (under the wing curve) and lower-blade panel
  const wpts = [XW0 + 1.1, 0.25, XT - 0.5, 0.25];
  for (let i = 0; i <= 24; i++) {
    const a = (Math.PI / 2) * (1 - i / 24), x = wingX(a);
    if (x > XT - 0.5 || x < XW0 + 1.1) continue;
    wpts.push(x, Math.max(0.4, wingY(a) - 0.3));
  }
  const wingPanel = uvScale(new THREE.ShapeGeometry(shapeOf(wpts)), 1.1);
  const bladePanel = uvScale(new THREE.PlaneGeometry(XW0 - G - 0.75, 2.6), 0.9).translate((G + 0.35 + XW0 - 0.4) / 2, 2.05, 0);
  for (const side of [1, -1]) {
    const R = side > 0 ? null : mat(0, 0, 0, 0, Math.PI, 0);      // rotate (not mirror) the -x blade
    const wrap = (g) => (R ? g.applyMatrix4(R) : g);
    for (const part of blade) M.add('blade', wrap(part.clone()), null, CS);
    for (const zs of [1, -1]) {
      M.add('lattice', wrap(wingPanel.clone().translate(0, 0, zs * (T0 + 0.006))), null, 'keep');
      M.add('lattice', wrap(bladePanel.clone().translate(0, 0, zs * (T0 + 0.006))), null, 'keep');
    }
    // ladder-like ribbed strip in the concave inner channel
    const y0 = 0.8, y1 = H - 1.3;
    for (let y = y0; y <= y1; y += 0.32) M.add('brass', wrap(new THREE.BoxGeometry(0.05, 0.05, 0.4).translate(innerX(y) + 0.18, y, 0)), null, 'keep');
    for (const zz of [-0.2, 0.2]) {
      M.add('brass', wrap(rod(new THREE.Vector3(innerX(y0) + 0.19, y0, zz), new THREE.Vector3(innerX(y1) + 0.19, y1, zz), 0.03)), null, 'keep');
    }
    // stepped reveal lines up the outer blade faces
    for (const zs of [1, -1]) for (let y = 5.0; y < H - 1; y += 1.6) {
      const t = thickness(G + 0.6, y);
      M.add('groove', wrap(new THREE.BoxGeometry(0.55, 0.05, 0.04).translate(G + LEAN * y / H + 0.6, y, zs * t)), null, 1);
    }
  }
  // dark bronze slotted column standing in the gap
  for (const zz of [-0.3, 0.3]) M.add('bronze', new THREE.BoxGeometry(0.5, 3.8, 0.4).translate(0, 1.9, zz), null, 0.8);
  M.add('bronze', new THREE.BoxGeometry(0.62, 0.14, 1.26).translate(0, 3.85, 0), null, 0.8);
  M.add('bronze', new THREE.BoxGeometry(0.62, 0.18, 1.26).translate(0, 0.45, 0), null, 0.8);
  M.add('steel', new THREE.CylinderGeometry(0.1, 0.13, 0.22, 12), mat(0, 4.0, 0), 1);
  // underwater lights along the basin and around the column
  const lensG = new THREE.CircleGeometry(0.15, 12).rotateX(-Math.PI / 2);
  const path = rrect(BL - 1.1, BW - 1.1, BR - 1.1, 3);
  const nP = path.length / 2;
  for (let i = 0; i < nP; i += 1) {
    const x = path[i * 2], z = -path[i * 2 + 1];
    M.add('steel', new THREE.CylinderGeometry(0.19, 0.21, 0.07, 10), mat(x, 0.065, z), 1);
    M.add(i % 3 === 1 ? 'lensG' : 'lens', lensG.clone(), mat(x, 0.105, z), 'keep');
  }
  for (const [x, z] of [[0, 1.3], [0, -1.3], [1.6, 0.9], [-1.6, -0.9]]) M.add('lensG', lensG.clone(), mat(x, 0.06, z), 'keep');

  // ---------------- materials + merge
  const curtain = curtainMat();
  const water = rippleWaterMat(ctx, { center: [lm.x, lm.z], color: 0x2f6470, opacity: 0.8, strength: 1.0 });
  night.add(water, 0, 0.2);
  night.add(curtain.material, 0, 0.6);
  const lens = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: WARM_LIGHT, roughness: 0.2 }), 0, 4.5);
  const lensGold = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2620, emissive: GOLD_LIGHT, roughness: 0.2 }), 0, 4.5);
  // smooth light-grey blade concrete, darkened and glossy where the water runs (inner channel + splash zone)
  const bladeMat = addWeather(new THREE.MeshStandardMaterial({ map: concreteTex(), bumpMap: noiseBump('con'), bumpScale: 0.25, roughness: 0.7, color: 0xf1eee8 }), ctx, { wet: 0.4 });
  addPatch(bladeMat, 'efWetIn', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEfP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEfP = transformed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEfP;')
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      {
        float inner = 1.0 - smoothstep(0.1, 0.75, abs(vEfP.x) - ${G.toFixed(2)} - ${LEAN.toFixed(2)} * vEfP.y / ${H.toFixed(1)});
        float splash = 1.0 - smoothstep(0.4, 1.3, vEfP.y);
        float streak = fract(sin(floor(vEfP.z * 13.0 + abs(vEfP.x) * 7.0) * 12.9898) * 43758.5453);
        float w = max(inner * (0.6 + 0.4 * streak), splash * 0.8);
        diffuseColor.rgb *= 1.0 - 0.38 * w;
        roughnessFactor = mix(roughnessFactor, 0.12, w);
      }`);
  });
  const latticeMat = new THREE.MeshStandardMaterial({
    map: latticeTex(), color: 0xffffff, metalness: 0.9, roughness: 0.32, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  M.build({
    blade: bladeMat,
    curb: addWeather(new THREE.MeshStandardMaterial({ map: concreteTex(), bumpMap: noiseBump('con'), bumpScale: 0.4, roughness: 0.85, color: 0xe9e5dc }), ctx, { wet: 0.45 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.8 }),
    groove: new THREE.MeshStandardMaterial({ color: 0x9a958c, roughness: 0.85 }),
    floor: new THREE.MeshStandardMaterial({ map: concreteTex(), color: 0x5f8a93, roughness: 0.7 }),
    lattice: latticeMat,
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a65a, metalness: 1, roughness: 0.3 }),
    bronze: addWeather(new THREE.MeshStandardMaterial({ color: 0x4a3622, metalness: 0.85, roughness: 0.35 }), ctx, { wet: 0.05, snow: 0.4 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8d9196, roughness: 0.3, metalness: 0.9 }),
    lens, lensG: lensGold,
  }, { group: sculpt, noCast: ['floor', 'lens', 'lensG', 'lattice', 'panel', 'groove'] });

  // water surface
  const wmesh = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(rrect(BL - CURB_T + 0.01, BW - CURB_T + 0.01, BR - CURB_T + 0.01))).rotateX(-Math.PI / 2).translate(0, WATER_Y, 0), water);
  wmesh.receiveShadow = true; wmesh.renderOrder = 1;
  sculpt.add(wmesh);

  // ---------------- sheet water down the inner channels and the column
  const CM = new Merger();
  for (const side of [1, -1]) {
    const yTop = H - 1.0, xt = innerX(yTop) + 0.1, xb = innerX(WATER_Y) + 0.06;
    const pos = [xt, yTop, -0.18, xb, WATER_Y, -0.27, xt, yTop, 0.18, xt, yTop, 0.18, xb, WATER_Y, -0.27, xb, WATER_Y, 0.27];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 0 ? v * side : v)), 3));
    const v0 = (yTop - WATER_Y) / 1.6;
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, v0, 0, 0, 1, v0, 1, v0, 0, 0, 1, 0], 2));
    g.computeVertexNormals();
    CM.add('c', g, null, 'keep');
    // spill from the column top
    CM.add('c', new THREE.PlaneGeometry(0.9, 3.4).rotateY(Math.PI / 2).translate(side * 0.27, 2.15, 0), null, 'keep');
  }
  const cm = CM.build({ c: curtain.material }, { group: sculpt, noCast: ['c'], noReceive: ['c'] }).meshes.c;
  cm.renderOrder = 2;

  // ---------------- jets + mist
  const jets = [
    { o: [0, 4.1, 0], v: [0, 14.6, 0], spread: 0.07, count: 2600, size: 0.13, floorY: WATER_Y, jitter: 0.32 },
    { o: [0, 4.1, 0], v: [0, 13.2, 0], spread: 0.16, count: 900, size: 0.1, floorY: WATER_Y, jitter: 0.45 },
  ];
  for (const zz of [-0.25, 0.25]) jets.push({ o: [0, 4.0, zz], v: [0, 9.5, zz * 1.2], spread: 0.14, count: 260, size: 0.08, floorY: WATER_Y, jitter: 0.1 });
  const jp = createJets(ctx, jets, { opacity: 0.75, seed: 19 });
  // soft white core column of the main jet (upward-scrolling streaks)
  const core = curtainMat();
  core.material.opacity = 0.5;
  night.add(core.material, 0, 0.7);
  const CO = new Merger();
  CO.add('k', new THREE.CylinderGeometry(0.12, 0.24, 8.6, 18, 1, true), mat(0, 4.1 + 4.3, 0), 'keep');
  CO.add('k', new THREE.CylinderGeometry(0.2, 0.42, 6.0, 18, 1, true), mat(0, 4.1 + 3.0, 0), 'keep');
  const coreMesh = CO.build({ k: core.material }, { group: sculpt, noCast: ['k'], noReceive: ['k'] }).meshes.k;
  coreMesh.renderOrder = 2;
  jp.points.renderOrder = 3;
  sculpt.add(jp.points);
  const mist = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    mist.push({ o: [Math.cos(a) * 0.9, WATER_Y + 0.05, Math.sin(a) * 1.4], v: [Math.cos(a) * 0.4, 0.55, Math.sin(a) * 0.4], spread: 0.6, count: 16, size: 0.75, floorY: WATER_Y - 0.1, g: 0.07, jitter: 0.6 });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    mist.push({ o: [Math.cos(a) * 0.5, 13.6, Math.sin(a) * 0.5], v: [Math.cos(a) * 0.5, 1.0, Math.sin(a) * 0.5], spread: 0.7, count: 16, size: 1.0, floorY: 10.5, g: 0.12, jitter: 0.7 });
  }
  const mp = createJets(ctx, mist, { opacity: 0.12, seed: 31, color: 0xf4f8ff });
  mp.points.renderOrder = 4;
  sculpt.add(mp.points);

  // ---------------- colliders (world space) + labels
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const W = (x, z) => [lm.x + x * c + z * s, lm.z - x * s + z * c];   // local (x,z) -> world, rotation.y = yaw
  const box = (x, z, w, d, y0, y1) => { const [wx, wz] = W(x, z); ctx.collide.addBox(wx, wz, w, d, yaw, y0, y1); };
  // curb: segments along the centre line of the rounded rectangle
  const mid = rrect(BL - CURB_T / 2, BW - CURB_T / 2, BR - CURB_T / 2, 3);
  for (let i = 0, n = mid.length / 2; i < n; i++) {
    const x0 = mid[i * 2], z0 = -mid[i * 2 + 1], x1 = mid[((i + 1) % n) * 2], z1 = -mid[((i + 1) % n) * 2 + 1];
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 0.05) continue;
    const [wx, wz] = W((x0 + x1) / 2, (z0 + z1) / 2);
    ctx.collide.addBox(wx, wz, L + 0.1, CURB_T, yaw + Math.atan2(-(z1 - z0), x1 - x0), 0, CURB_H + 0.08);
  }
  box(0, 0, 2 * G + 0.4, 0.9, 0, H);                              // gap + bronze column
  for (const sd of [-1, 1]) {
    box(sd * (G + 1.7), 0, 3.4, 0.8, 0, H);                         // blades
    box(sd * (XW0 + 1.0), 0, 2.0, 0.8, 0, 3.6);                   // wings, stepping down
    box(sd * (XW0 + 2.7), 0, 1.4, 0.8, 0, 1.5);
    box(sd * ((XW0 + 3.4 + XT) / 2), 0, XT - XW0 - 3.4, 0.8, 0, 0.85);
  }
  for (const [bx, bz, ry] of benches) ctx.collide.addBox(lm.x + bx, lm.z + bz, 2.3, 0.55, ry, 0, 0.5);
  ctx.labels.add({ name: 'Engineering Fountain', x: lm.x, z: lm.z, r: 28 });
  const mall = ctx.data.landmarks.purdueMall;
  if (mall) ctx.labels.add({ name: 'Purdue Mall', x: mall.x, z: mall.z, r: 70 });

  function update(dt, env) {
    night.update(env?.night ?? ctx.uniforms.uNight.value);
    curtain.scroll(dt, 1.5);
    core.scroll(dt, -2.6);
    jp.update(); mp.update();
  }
  update(0, ctx.env);
  void rng;
  return { group, update };
}
