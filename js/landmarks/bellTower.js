// Purdue Bell Tower (1995) — red-brick shaft with limestone trim, four-way arched passage at the base,
// clock stage with four live clocks, open belfry with bells, dentilled limestone cornice and pyramidal cap.
import * as THREE from 'three';
import {
  Merger, mat, brickTextures, limestoneTex, paverTex, noiseBump, canvasTex, lathe, flat, goldMat,
  bronzeMat, groundMat, polarRing, makeNightList, toWorld, addPatch, addWeather, soldierTex, haloTex, plaqueTextures,
  fbm3,
} from './_sharedA.js';

const S = 5.6, HALF = S / 2;         // tower side
const T = 1.3;                        // base pier / wall thickness -> 3.0 m passages
const AW = HALF - T;                  // half arch width (1.5)
const SPRING = 4.1;                   // arch springing line
const BASE_TOP = 6.6;
const PP = 1.15;                      // upper corner pier width
const INSET = 0.18;                   // field recess between piers
const FACES = [0, Math.PI / 2, Math.PI, -Math.PI / 2];   // +z, +x, -z, -x

const _ry = new THREE.Matrix4();
function faceM(psi, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return _ry.makeRotationY(psi).clone().multiply(mat(x, y, z, rx, ry, rz, sx, sy, sz));
}

/** Wall slab in the XY plane (z in [0, thick]) with a semicircular arch notch of half width a. */
function archSlab(width, a, y0, spring, top, thick) {
  const hw = width / 2, sh = new THREE.Shape();
  if (a >= hw - 1e-4) {
    sh.moveTo(-hw, spring); sh.lineTo(-hw, top); sh.lineTo(hw, top); sh.lineTo(hw, spring);
    sh.absarc(0, spring, hw, 0, Math.PI, false);
  } else {
    sh.moveTo(-hw, y0); sh.lineTo(-a, y0); sh.lineTo(-a, spring);
    sh.absarc(0, spring, a, Math.PI, 0, true);
    sh.lineTo(a, y0); sh.lineTo(hw, y0); sh.lineTo(hw, top); sh.lineTo(-hw, top);
  }
  return new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 20 });
}
function halfAnnulus(r0, r1, depth) {
  const sh = new THREE.Shape();
  sh.moveTo(r1, 0); sh.absarc(0, 0, r1, 0, Math.PI, false);
  sh.lineTo(-r0, 0); sh.absarc(0, 0, r0, Math.PI, 0, true);
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 24 });
}
function annulus(r0, r1, depth, segs = 48) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, r1, 0, Math.PI * 2, false);
  const h = new THREE.Path(); h.absarc(0, 0, r0, 0, Math.PI * 2, true); sh.holes.push(h);
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: segs });
}
/** Groin vault over the square [-a,a]^2, springing at y0, facing down. */
function groinVault(a, y0, n = 20) {
  const pos = [], idx = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = -a + (2 * a * i) / n, z = -a + (2 * a * j) / n;
    pos.push(x, y0 + Math.sqrt(Math.max(0, a * a - Math.min(x * x, z * z))), z);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = j * (n + 1) + i;
    idx.push(p, p + 1, p + n + 1, p + 1, p + n + 2, p + n + 1); // winding -> normals face down
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function clockFaceTex() {
  return canvasTex('btClock', 512, 512, (g, w) => {
    const c = w / 2;
    const gr = g.createRadialGradient(c, c, 10, c, c, c);
    gr.addColorStop(0, '#fbf7ea'); gr.addColorStop(0.8, '#f1e9d2'); gr.addColorStop(1, '#d9ccab');
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#1b1b1b'; g.lineWidth = 10; g.beginPath(); g.arc(c, c, c - 8, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(c, c, c - 92, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(c, c, c - 30, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2, r0 = c - 30, r1 = i % 5 ? c - 40 : c - 50;
      g.lineWidth = i % 5 ? 3 : 7;
      g.beginPath(); g.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0); g.lineTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1); g.stroke();
    }
    const R = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    g.fillStyle = '#151515'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 44px Georgia, "Times New Roman", serif';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, r = c - 72;
      g.save(); g.translate(c + Math.sin(a) * r, c - Math.cos(a) * r); g.rotate(a); g.fillText(R[i], 0, 0); g.restore();
    }
    g.font = 'bold 26px Georgia, serif'; g.fillStyle = '#7a6331';
    g.fillText('PURDUE', c, c - 90);
    g.font = '18px Georgia, serif'; g.fillText('1869', c, c + 95);
    g.strokeStyle = '#b39a5e'; g.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath(); g.moveTo(c + Math.sin(a) * 40, c - Math.cos(a) * 40); g.lineTo(c + Math.sin(a) * 120, c - Math.cos(a) * 120); g.stroke();
    }
  }, { repeat: false });
}
function medallionTex() {
  return canvasTex('btMedallion', 512, 512, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#ddd2b8'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#2a2a2c'; g.beginPath(); g.arc(c, c, c - 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d9cfb6'; g.beginPath(); g.arc(c, c, c - 22, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#b8995a'; g.lineWidth = 6; g.beginPath(); g.arc(c, c, c - 40, 0, Math.PI * 2); g.stroke();
    // eight-point compass star
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, L = i % 2 ? c - 90 : c - 46, wd = i % 2 ? 22 : 34;
      g.fillStyle = i % 2 ? '#3a3a3d' : '#b8995a';
      g.beginPath(); g.moveTo(c + Math.sin(a) * L, c - Math.cos(a) * L);
      g.lineTo(c + Math.sin(a + Math.PI / 2) * wd, c - Math.cos(a + Math.PI / 2) * wd);
      g.lineTo(c, c); g.lineTo(c + Math.sin(a - Math.PI / 2) * wd, c - Math.cos(a - Math.PI / 2) * wd); g.closePath(); g.fill();
    }
    g.fillStyle = '#1d1d1f'; g.beginPath(); g.arc(c, c, 62, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#cfb991'; g.font = 'bold 92px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('P', c, c + 4);
  }, { repeat: false });
}

/** Adds a night "uplight" glow to facade materials (brighter at the foot and the crown). */
function addUplight(material, ctx, color, strength = 1) {
  const uCol = { value: new THREE.Color(color).multiplyScalar(strength) };
  return addPatch(material, 'btUpB', (sh) => {
    sh.uniforms.uNight = ctx.uniforms.uNight; sh.uniforms.uUpCol = uCol;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vUpP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUpP = transformed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vUpP;\nuniform float uNight;\nuniform vec3 uUpCol;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float y = vUpP.y;
        float side = min(abs(vUpP.x), abs(vUpP.z));          // 0 at a face centre, 2.8 at a corner
        float outer = max(abs(vUpP.x), abs(vUpP.z));
        float corner = smoothstep(0.7, 2.7, side);            // in-ground uplights hug the corners
        float centre = 1.0 - smoothstep(0.2, 1.7, side);      // plaza-edge floods wash the face centres
        float wash = (1.0 * corner + 0.6 * centre) * exp(-y * 0.07) + 0.12 * exp(-y * 0.02);
        float hot = 1.3 * corner * exp(-y * 0.55);            // bright pool just above the fixtures
        float crown = 0.55 * smoothstep(31.0, 46.5, y);
        float belfry = smoothstep(39.4, 40.2, y) * (1.0 - smoothstep(45.0, 45.5, y)) * (1.0 - smoothstep(1.75, 2.35, outer));
        float onTower = 1.0 - smoothstep(3.3, 3.7, outer);   // only the tower itself, not plaza benches/planters
        totalEmissiveRadiance += diffuseColor.rgb * uUpCol * uNight * onTower * (wash + hot + crown + 1.6 * belfry + 0.04);
      }`);
  });
}

export function build(ctx, lm) {
  lm = lm || ctx.data.landmarks.bellTower || { x: 0, z: 0, a: 0, h: 48.8 };
  const group = new THREE.Group();
  group.name = 'bellTower';
  group.position.set(lm.x, 0, lm.z);
  group.rotation.y = -(lm.a || 0);
  const TOP = lm.h || 48.8;
  const night = makeNightList();
  const M = new Merger();
  const bk = brickTextures('purdue');
  const BS = bk.size, LS = 2.4;

  // ---------------- base stage: four corner piers with arched slabs on each face
  for (let f = 0; f < 4; f++) {
    const psi = FACES[f], wide = f % 2 === 0;
    const w = wide ? S : S - 2 * T;
    M.add('brick', archSlab(w, AW, 0.55, SPRING, BASE_TOP, T), faceM(psi, 0, 0, HALF - T), BS);
    // archivolt + keystone on the outer face, and a thinner one inside the passage
    M.add('lime', halfAnnulus(AW, AW + 0.34, 0.1), faceM(psi, 0, SPRING, HALF), LS);
    M.add('lime', halfAnnulus(AW, AW + 0.2, 0.05), faceM(psi, 0, SPRING, HALF - T - 0.05), LS);
    M.add('lime', new THREE.BoxGeometry(0.42, 0.62, 0.16), faceM(psi, 0, SPRING + AW + 0.16, HALF + 0.05), LS);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = sx * (HALF - T / 2), cz = sz * (HALF - T / 2);
    M.box('lime', T + 0.14, 0.55, T + 0.14, cx, 0.275, cz, 0, LS);           // plinth
    M.box('lime', T + 0.2, 0.08, T + 0.2, cx, 0.04, cz, 0, LS);              // plinth foot
    M.box('lime', T + 0.1, 0.32, T + 0.1, cx, SPRING - 0.16, cz, 0, LS);     // impost band
    M.box('lime', T + 0.06, 0.12, T + 0.06, cx, 2.0, cz, 0, LS);             // thin course
  }
  M.add('vault', groinVault(AW, SPRING, 20), null, LS);
  M.box('lime', S + 0.16, 0.35, S + 0.16, 0, BASE_TOP + 0.175, 0, 0, LS);    // string course
  M.box('lime', S + 0.08, 0.12, S + 0.08, 0, BASE_TOP + 0.41, 0, 0, LS);

  // ---------------- shaft
  const SH0 = BASE_TOP + 0.47, SH1 = 33.2, SHH = SH1 - SH0;
  M.box('brick', S - 2 * INSET, SHH, S - 2 * INSET, 0, SH0 + SHH / 2, 0, 0, BS);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    M.box('brick', PP, SHH, PP, sx * (HALF - PP / 2), SH0 + SHH / 2, sz * (HALF - PP / 2), 0, BS);
  }
  M.box('lime', S + 0.08, 0.3, S + 0.08, 0, 20.1, 0, 0, LS);                 // mid band
  // soldier courses (bricks on end) as projecting belts, and pier corbelling under the clock stage / cornice
  M.box('soldier', S + 0.04, 0.225, S + 0.04, 0, 8.68, 0, 0, BS);
  M.box('soldier', S + 0.04, 0.225, S + 0.04, 0, 19.8, 0, 0, BS);
  M.box('soldier', S + 0.04, 0.225, S + 0.04, 0, 20.42, 0, 0, BS);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = sx * (HALF - PP / 2), cz = sz * (HALF - PP / 2);
    M.box('soldier', PP + 0.05, 0.225, PP + 0.05, cx, SH1 - 0.42, cz, 0, BS);
    M.box('brick', PP + 0.1, 0.12, PP + 0.1, cx, SH1 - 0.25, cz, 0, BS);
    M.box('brick', PP + 0.16, 0.1, PP + 0.16, cx, SH1 - 0.1, cz, 0, BS);
    M.box('brick', PP + 0.08, 0.12, PP + 0.08, cx, 38.96, cz, 0, BS);
    M.box('brick', PP + 0.14, 0.12, PP + 0.14, cx, 39.08, cz, 0, BS);
    M.box('soldier', PP + 0.05, 0.225, PP + 0.05, cx, 44.95, cz, 0, BS);
  }
  const FZ = HALF - INSET;                                                    // field plane
  for (const psi of FACES) {
    for (const [y0, y1] of [[9.2, 18.9], [21.7, 31.0]]) {
      const h = y1 - y0, yc = (y0 + y1) / 2;
      M.add('slot', new THREE.BoxGeometry(0.46, h, 0.04), faceM(psi, 0, yc, FZ + 0.0), 1);
      M.add('brick', new THREE.BoxGeometry(0.14, h + 0.1, 0.08), faceM(psi, -0.32, yc, FZ + 0.03), BS);
      M.add('brick', new THREE.BoxGeometry(0.14, h + 0.1, 0.08), faceM(psi, 0.32, yc, FZ + 0.03), BS);
      M.add('lime', new THREE.BoxGeometry(0.9, 0.16, 0.18), faceM(psi, 0, y0 - 0.08, FZ + 0.06), LS);  // sill
      M.add('lime', new THREE.BoxGeometry(0.8, 0.3, 0.12), faceM(psi, 0, y1 + 0.15, FZ + 0.04), LS);   // lintel
      M.add('lime', new THREE.BoxGeometry(0.22, 0.32, 0.14), faceM(psi, 0, y1 + 0.16, FZ + 0.06), LS); // keystone
    }
    // diamond medallions between slot and clock
    M.add('lime', new THREE.BoxGeometry(0.46, 0.46, 0.08), faceM(psi, 0, 32.15, FZ + 0.03, 0, 0, Math.PI / 4), LS);
    M.add('lime', new THREE.BoxGeometry(2.78, 0.66, 0.1), faceM(psi, 0, 7.82, FZ + 0.05), LS);
    M.add('lime', new THREE.BoxGeometry(2.9, 0.08, 0.14), faceM(psi, 0, 7.45, FZ + 0.07), LS);
    M.add('carved', new THREE.PlaneGeometry(2.6, 0.5), faceM(psi, 0, 7.84, FZ + 0.102), 'keep');
    // corbel table
    for (let i = 0; i < 7; i++) {
      const x = -1.35 + i * 0.45;
      M.add('brick', new THREE.BoxGeometry(0.24, 0.22, 0.1), faceM(psi, x, SH1 - 0.32, FZ + 0.05), BS);
      M.add('brick', new THREE.BoxGeometry(0.24, 0.14, 0.05), faceM(psi, x, SH1 - 0.5, FZ + 0.025), BS);
    }
  }

  // ---------------- clock stage
  const CK0 = SH1, CK1 = 39.2, CLY = 36.45, CR = 1.22;
  M.box('lime', S + 0.22, 0.36, S + 0.22, 0, CK0 + 0.18, 0, 0, LS);
  M.box('lime', S + 0.1, 0.1, S + 0.1, 0, CK0 + 0.41, 0, 0, LS);
  M.box('lime', S - 2 * INSET, CK1 - CK0, S - 2 * INSET, 0, (CK0 + CK1) / 2, 0, 0, LS);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    M.box('brick', PP, CK1 - CK0 - 0.46, PP, sx * (HALF - PP / 2), (CK0 + 0.46 + CK1) / 2, sz * (HALF - PP / 2), 0, BS);
  }
  const faceGeo = new THREE.CircleGeometry(CR, 48);
  for (const psi of FACES) {
    M.add('clock', faceGeo.clone(), faceM(psi, 0, CLY, FZ + 0.1), 'keep');
    M.add('lime', annulus(CR + 0.02, CR + 0.3, 0.1), faceM(psi, 0, CLY, FZ), LS);
    M.add('gold', new THREE.TorusGeometry(CR + 0.03, 0.045, 8, 48), faceM(psi, 0, CLY, FZ + 0.11), 'keep');
    M.add('gold', new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12), faceM(psi, 0, CLY, FZ + 0.13, Math.PI / 2), 'keep');
    // small limestone brackets under the clock
    M.add('lime', new THREE.BoxGeometry(1.0, 0.18, 0.12), faceM(psi, 0, CLY - CR - 0.45, FZ + 0.06), LS);
  }
  // cornice under the belfry
  M.box('lime', S + 0.3, 0.24, S + 0.3, 0, CK1 + 0.12, 0, 0, LS);
  M.box('lime', S + 0.14, 0.16, S + 0.14, 0, CK1 + 0.32, 0, 0, LS);

  // ---------------- belfry
  const BF0 = CK1 + 0.4, BF1 = 45.2, BSPR = 43.0, BA = HALF - PP;            // opening half width 1.65
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = sx * (HALF - PP / 2), cz = sz * (HALF - PP / 2);
    M.box('brick', PP, BF1 - BF0, PP, cx, (BF0 + BF1) / 2, cz, 0, BS);
    M.box('lime', PP + 0.08, 0.28, PP + 0.08, cx, BSPR - 0.14, cz, 0, LS);   // impost
  }
  M.box('dark', S - 0.3, 0.12, S - 0.3, 0, BF0 + 0.02, 0, 0, 1);              // belfry floor
  for (const psi of FACES) {
    M.add('brick', archSlab(2 * BA, BA, 0, BSPR, BF1, 0.55), faceM(psi, 0, 0, HALF - 0.55), BS);
    M.add('lime', halfAnnulus(BA, BA + 0.28, 0.08), faceM(psi, 0, BSPR, HALF), LS);
    M.add('lime', new THREE.BoxGeometry(0.36, 0.5, 0.14), faceM(psi, 0, BSPR + BA + 0.14, HALF + 0.04), LS);
    // balustrade
    M.add('lime', new THREE.BoxGeometry(2 * BA, 0.34, 0.62), faceM(psi, 0, BF0 + 0.17, HALF - 0.31), LS);
    M.add('lime', new THREE.BoxGeometry(2 * BA, 0.12, 0.42), faceM(psi, 0, BF0 + 0.98, HALF - 0.3), LS);
    for (let i = 0; i < 8; i++) {
      M.add('lime', lathe([0.001, 0, 0.07, 0, 0.07, 0.06, 0.045, 0.14, 0.085, 0.3, 0.04, 0.44, 0.06, 0.5, 0.001, 0.5], 8), faceM(psi, -BA + 0.2 + i * ((2 * BA - 0.4) / 7), BF0 + 0.34, HALF - 0.3), LS);
    }
  }
  // inner faces of the belfry (dark) so the bells read against shadow
  M.box('dark', S - 1.2, 0.1, S - 1.2, 0, BF1 - 0.06, 0, 0, 1);
  // bell frame
  M.box('steel', S - 1.3, 0.2, 0.18, 0, 43.75, 0.45, 0, 1);
  M.box('steel', S - 1.3, 0.2, 0.18, 0, 43.75, -0.45, 0, 1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    M.box('steel', 0.16, BF1 - BF0 - 0.1, 0.16, sx * 1.6, (BF0 + BF1) / 2, sz * 0.45, 0, 1);
    M.add('bulb', new THREE.SphereGeometry(0.07, 8, 6), mat(sx * 1.6, 44.75, sz * 0.62), 'keep');
  }
  const bellProfile = (s) => lathe([0.001, 0, 0.56, 0, 0.6, 0.06, 0.52, 0.18, 0.4, 0.45, 0.33, 0.8, 0.31, 0.98, 0.22, 1.08, 0.08, 1.12, 0.001, 1.13].map((v) => v * s), 24);
  for (const sx of [-1, 1]) {
    M.add('bellSmall', bellProfile(0.5), mat(sx * 1.05, 42.55, 0), 'keep');
    M.add('steel', new THREE.BoxGeometry(0.12, 0.6, 0.1), mat(sx * 1.05, 43.38, 0), 1);
  }

  // ---------------- entablature + cap
  M.box('lime', S + 0.06, 0.6, S + 0.06, 0, BF1 + 0.3, 0, 0, LS);
  M.box('lime', S + 0.12, 0.2, S + 0.12, 0, BF1 + 0.7, 0, 0, LS);
  const dent = new THREE.BoxGeometry(0.12, 0.18, 0.2);
  for (const psi of FACES) for (let i = 0; i < 21; i++) {
    M.add('lime', dent.clone(), faceM(psi, -HALF - 0.02 + i * ((S + 0.04) / 20), BF1 + 0.69, HALF + 0.12), LS);
  }
  M.box('lime', S + 0.62, 0.34, S + 0.62, 0, BF1 + 0.97, 0, 0, LS);
  M.box('lime', S + 0.74, 0.1, S + 0.74, 0, BF1 + 1.19, 0, 0, LS);
  const CAP0 = BF1 + 1.24, FIN0 = TOP - 1.05;
  const capR = ((S + 0.5) / 2) * Math.SQRT2;
  M.add('cap', flat(new THREE.ConeGeometry(capR, FIN0 - CAP0, 4, 1).rotateY(Math.PI / 4)), mat(0, (CAP0 + FIN0) / 2, 0), 1.2);
  M.add('gold', lathe([0.001, 0, 0.14, 0, 0.14, 0.08, 0.06, 0.2, 0.07, 0.3, 0.2, 0.42, 0.2, 0.55, 0.06, 0.72, 0.03, 0.76, 0.025, 1.05, 0.001, 1.1], 16), mat(0, FIN0 - 0.05, 0), 'keep');

  // ---------------- plaza, benches, uplights
  const PR = 10.0;
  M.add('paver', polarRing(0.001, PR - 0.4, 72, 1.6, 0.03), null, 'keep');
  M.add('apron', polarRing(PR - 0.4, PR, 72, 1.2, 0.035), null, 'keep');
  const ap = new THREE.PlaneGeometry(S + 1.6, S + 1.6).rotateX(-Math.PI / 2).translate(0, 0.04, 0);
  M.add('apron', ap, null, 1.2);
  M.add('medal', new THREE.CircleGeometry(1.42, 48).rotateX(-Math.PI / 2).translate(0, 0.05, 0), null, 'keep');
  // paving pattern: two limestone rings and eight radial bands
  M.add('apron', polarRing(3.75, 3.95, 72, 1.2, 0.036), null, 'keep');
  M.add('apron', polarRing(6.35, 6.55, 72, 1.2, 0.036), null, 'keep');
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, r0 = 3.95, r1 = PR - 0.4, rm = (r0 + r1) / 2;
    M.add('apron', new THREE.PlaneGeometry(r1 - r0, k % 2 ? 0.22 : 0.32).rotateX(-Math.PI / 2), mat(Math.cos(a) * rm, 0.037, Math.sin(a) * rm, 0, -a, 0), 1.2);
  }
  // bronze dedication plaques on the outer faces of the base piers
  for (const psi of FACES) {
    M.add('bronzeP', new THREE.BoxGeometry(0.66, 0.86, 0.03), faceM(psi, -(HALF - T / 2), 1.42, HALF + 0.015), 0.6);
    M.add('plaqueB', new THREE.PlaneGeometry(0.58, 0.78), faceM(psi, -(HALF - T / 2), 1.42, HALF + 0.032), 'keep');
  }
  const benches = [], planters = [];
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI / 4 + (i * Math.PI) / 2, r = 7.4;
    const bx = Math.cos(ang) * r, bz = Math.sin(ang) * r, ry = -ang + Math.PI / 2;
    const bm = (x, y, z, w, h, d) => M.add('lime', new THREE.BoxGeometry(w, h, d), mat(bx, 0, bz, 0, ry, 0).multiply(mat(x, y, z)), 1.2);
    bm(0, 0.43, 0, 2.2, 0.1, 0.55); bm(0, 0.47, 0, 2.1, 0.03, 0.5);
    bm(-0.8, 0.2, 0, 0.18, 0.4, 0.45); bm(0.8, 0.2, 0, 0.18, 0.4, 0.45);
    benches.push([bx, bz, ry]);
    // planters with low shrubs flanking each bench
    for (const da of [-0.32, 0.32]) {
      const pa = ang + da, px = Math.cos(pa) * 7.55, pz = Math.sin(pa) * 7.55;
      M.add('lime', flat(lathe([0.001, 0, 0.62, 0, 0.62, 0.05, 0.56, 0.08, 0.56, 0.48, 0.64, 0.52, 0.64, 0.58, 0.5, 0.58, 0.5, 0.5, 0.001, 0.5], 8, Math.PI / 8)), mat(px, 0, pz), 1.2);
      M.add('soil', new THREE.CircleGeometry(0.5, 8, Math.PI / 8).rotateX(-Math.PI / 2), mat(px, 0.52, pz), 1);
      for (let k = 0; k < 3; k++) {
        const sa = k * 2.1 + i, sr = k ? 0.22 : 0.0, ss = k ? 0.27 : 0.36;
        const sg = new THREE.IcosahedronGeometry(ss, 1), sp = sg.attributes.position;
        for (let v = 0; v < sp.count; v++) {
          const x = sp.getX(v), y = sp.getY(v), z = sp.getZ(v), nn = 0.75 + 0.5 * fbm3(x * 4 + px, y * 4 + k, z * 4 + pz, 2);
          sp.setXYZ(v, x * nn, Math.max(y * nn * 0.8, -0.05), z * nn);
        }
        M.add('shrub', flat(sg), mat(px + Math.cos(sa) * sr, 0.56 + ss * 0.45, pz + Math.sin(sa) * sr), 0.8);
      }
      planters.push([px, pz]);
    }
    // plaza-edge floodlight aimed up at the face centre
    {
      const fa = ang + 0.62, fx = Math.cos(fa) * 9.3, fz = Math.sin(fa) * 9.3;
      const yaw = Math.atan2(-fx, -fz);
      const base = mat(fx, 0, fz, 0, yaw, 0);
      M.add('steel', new THREE.CylinderGeometry(0.06, 0.08, 0.38, 8), base.clone().multiply(mat(0, 0.19, 0)), 1);
      const head = base.clone().multiply(mat(0, 0.42, 0, -0.75, 0, 0));
      M.add('steel', new THREE.BoxGeometry(0.32, 0.24, 0.26), head.clone(), 1);
      M.add('steel', new THREE.BoxGeometry(0.36, 0.03, 0.12), head.clone().multiply(mat(0, 0.13, 0.12)), 1);
      M.add('lens', new THREE.PlaneGeometry(0.26, 0.18), head.clone().multiply(mat(0, 0, 0.131)), 'keep');
    }
    // ground uplight fixture aimed at the tower corner
    const ux = Math.cos(ang) * 4.6, uz = Math.sin(ang) * 4.6;
    M.add('steel', new THREE.CylinderGeometry(0.16, 0.18, 0.14, 12), mat(ux, 0.07, uz), 1);
    M.add('lens', new THREE.CircleGeometry(0.13, 12).rotateX(-Math.PI / 2), mat(ux, 0.145, uz), 'keep');
  }

  // ---------------- materials
  const wx = (m, o) => addWeather(m, ctx, o);
  const brick = wx(addUplight(new THREE.MeshStandardMaterial({ map: bk.map, bumpMap: bk.bump, bumpScale: 1.2, roughness: 0.88, color: 0xffffff }), ctx, 0xffc98f), { wet: 0.4 });
  const lime = wx(addUplight(new THREE.MeshStandardMaterial({ map: limestoneTex(true), bumpMap: noiseBump('lime'), bumpScale: 0.4, roughness: 0.78, color: 0xfffaf0 }), ctx, 0xffd9a8, 0.85), { wet: 0.5 });
  const soldier = wx(addUplight(new THREE.MeshStandardMaterial({ map: soldierTex(), bumpMap: bk.bump, bumpScale: 0.8, roughness: 0.86 }), ctx, 0xffc98f), { wet: 0.4 });
  const carvedT = plaqueTextures('btCarved', 1024, 200, [{ text: 'PURDUE UNIVERSITY', font: 'bold 120px "Trajan Pro", Georgia, "Times New Roman", serif', y: 0.54 }]);
  const carved = wx(addUplight(new THREE.MeshStandardMaterial({ map: carvedT.map, bumpMap: carvedT.bump, bumpScale: 3, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), ctx, 0xffd9a8, 0.85), { wet: 0.5, snow: 0 });
  const plaqT = plaqueTextures('btBronze', 400, 540, [
    { text: 'PURDUE', font: 'bold 70px Georgia, serif', y: 0.2 }, { text: 'BELL TOWER', font: 'bold 52px Georgia, serif', y: 0.33 },
    { text: '\u2014 \u2726 \u2014', font: '34px Georgia, serif', y: 0.46 }, { text: 'DEDICATED', font: '34px Georgia, serif', y: 0.6 },
    { text: '1995', font: 'bold 64px Georgia, serif', y: 0.72 }, { text: 'PURDUE UNIVERSITY', font: '28px Georgia, serif', y: 0.86 },
  ], { stone: false });
  const vault = addUplight(new THREE.MeshStandardMaterial({ map: limestoneTex(true), roughness: 0.8, color: 0xf2eadb, side: THREE.DoubleSide }), ctx, 0xffd9a8);
  const capMat = wx(new THREE.MeshStandardMaterial({ map: limestoneTex(false), roughness: 0.7, color: 0xd9d1bf }), { wet: 0.45 });
  const clockMap = clockFaceTex();
  const clock = night.add(new THREE.MeshStandardMaterial({ map: clockMap, emissiveMap: clockMap, emissive: 0xfff1cc, roughness: 0.5 }), 0.0, 1.5);
  const lens = night.add(new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffd7a0, roughness: 0.3 }), 0.0, 3.0);
  const bulb = night.add(new THREE.MeshStandardMaterial({ color: 0x555045, emissive: 0xffc77a, roughness: 0.3 }), 0.0, 4.0);
  const dark = night.add(new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.95, emissive: 0x6a3c12 }), 0.0, 0.9);
  const bells = night.add(bronzeMat(false), 0, 0.35);
  bells.emissive.set(0x9a5a1c);
  const mats = {
    brick, lime, vault, cap: capMat, clock, lens, soldier, carved, bulb,
    gold: wx(goldMat(), { wet: 0.05 }),
    bronzeP: wx(bronzeMat(true), { wet: 0.15, snow: 0 }),
    plaqueB: new THREE.MeshStandardMaterial({ map: plaqT.map, bumpMap: plaqT.bump, bumpScale: 2, metalness: 0.75, roughness: 0.38 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x2e2117, roughness: 1 }),
    shrub: wx(new THREE.MeshStandardMaterial({ color: 0x3d5a2c, roughness: 0.85, bumpMap: noiseBump('shrub', 2), bumpScale: 3 }), { wet: 0.2 }),
    slot: new THREE.MeshStandardMaterial({ color: 0x1d1612, roughness: 0.6, metalness: 0.2 }),
    dark,
    steel: new THREE.MeshStandardMaterial({ color: 0x2c2c2e, roughness: 0.6, metalness: 0.7 }),
    bellSmall: bells,
    paver: wx(groundMat(paverTex('brick')), { wet: 0.45 }),
    apron: wx(groundMat(limestoneTex(true), { roughness: 0.85, polygonOffsetUnits: -7 }), { wet: 0.5 }),
    medal: wx(groundMat(medallionTex(), { roughness: 0.55, polygonOffsetUnits: -10 }), { wet: 0.4 }),
  };
  const { meshes } = M.build(mats, { group, noCast: ['paver', 'apron', 'medal', 'lens', 'clock', 'carved', 'plaqueB', 'bulb', 'soil'], noReceive: [] });

  // ---------------- soft halos around the clock faces (additive, fade in at night)
  const haloMat = new THREE.MeshBasicMaterial({ map: haloTex(), color: 0xffe2b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const HM = new Merger();
  for (const psi of FACES) HM.add('h', new THREE.PlaneGeometry(4.4, 4.4), faceM(psi, 0, CLY, FZ + 0.22), 'keep');
  const halo = HM.build({ h: haloMat }, { group, noCast: ['h'], noReceive: ['h'] }).meshes.h;
  halo.renderOrder = 4;

  // ---------------- big bell (swings on the hour)
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 43.55, 0);
  const bigBellGeo = bellProfile(1.15).translate(0, -1.3, 0);
  const bigBell = new THREE.Mesh(bigBellGeo, mats.bellSmall);
  bigBell.castShadow = true;
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.26), mats.steel);
  bellPivot.add(bigBell, yoke);
  group.add(bellPivot);

  // ---------------- clock hands (instanced: 4 faces each)
  const handShape = (len, w, tail) => {
    const s = new THREE.Shape();
    s.moveTo(-w * 0.35, -tail); s.lineTo(w * 0.35, -tail); s.lineTo(w * 0.5, len * 0.7);
    s.lineTo(w * 1.1, len * 0.8); s.lineTo(0, len); s.lineTo(-w * 1.1, len * 0.8); s.lineTo(-w * 0.5, len * 0.7); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
  };
  const handMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.4, metalness: 0.6, emissive: 0x000000 });
  const hourHand = new THREE.InstancedMesh(handShape(0.72, 0.09, 0.15), handMat, 4);
  const minHand = new THREE.InstancedMesh(handShape(1.05, 0.06, 0.2), handMat, 4);
  hourHand.castShadow = minHand.castShadow = false;
  group.add(hourHand, minHand);
  const qY = new THREE.Quaternion(), qZ = new THREE.Quaternion(), q = new THREE.Quaternion();
  const pv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), m4 = new THREE.Matrix4(), zAxis = new THREE.Vector3(0, 0, 1), yAxis = new THREE.Vector3(0, 1, 0);
  let lastMin = -1;
  function setHands(hour) {
    const h12 = ((hour % 12) + 12) % 12, minute = (hour * 60) % 60;
    const aH = (h12 / 12) * Math.PI * 2, aM = (minute / 60) * Math.PI * 2;
    for (let f = 0; f < 4; f++) {
      const psi = FACES[f];
      qY.setFromAxisAngle(yAxis, psi);
      for (const [mesh, ang, dz] of [[hourHand, aH, 0.14], [minHand, aM, 0.18]]) {
        pv.set(0, CLY, FZ + dz).applyQuaternion(qY);
        q.copy(qY).multiply(qZ.setFromAxisAngle(zAxis, -ang));
        mesh.setMatrixAt(f, m4.compose(pv, q, one));
      }
    }
    hourHand.instanceMatrix.needsUpdate = true; minHand.instanceMatrix.needsUpdate = true;
    hourHand.computeBoundingSphere(); minHand.computeBoundingSphere();
  }
  setHands(ctx.env?.hour ?? 12);

  // ---------------- colliders: only the four corner piers at walking height, solid shaft above the arches
  const ry = group.rotation.y;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = toWorld(group, sx * (HALF - T / 2), 0, sz * (HALF - T / 2));
    ctx.collide.addBox(c.x, c.z, T + 0.14, T + 0.14, ry, 0, BASE_TOP);
  }
  ctx.collide.addBox(lm.x, lm.z, S + 0.2, S + 0.2, ry, SPRING + 0.2, TOP);
  for (const [bx, bz, bry] of benches) {
    const c = toWorld(group, bx, 0, bz);
    ctx.collide.addBox(c.x, c.z, 2.2, 0.55, ry + bry, 0, 0.48);
  }
  for (const [px, pz] of planters) {
    const c = toWorld(group, px, 0, pz);
    ctx.collide.addCircle(c.x, c.z, 0.64, 0, 0.58);
  }
  ctx.labels.add({ name: 'Purdue Bell Tower', x: lm.x, z: lm.z, r: 35 });

  // ---------------- update
  let swing = 0;
  function update(dt, env) {
    const n = env?.night ?? ctx.uniforms.uNight.value;
    night.update(n);
    haloMat.opacity = 0.55 * n;
    halo.visible = n > 0.02;
    const hour = env?.hour ?? 12;
    const minuteIdx = Math.floor(hour * 60);
    if (minuteIdx !== lastMin) { lastMin = minuteIdx; setHands(hour); }
    // swing the big bell for ~25 s after each full hour
    const secIntoHour = ((hour * 3600) % 3600 + 3600) % 3600;
    const target = secIntoHour < 25 ? 1 : 0;
    swing += (target - swing) * Math.min(1, dt * 0.8);
    const t = env?.elapsed ?? 0;
    bellPivot.rotation.x = Math.sin(t * 2.4) * 0.38 * swing;
  }
  update(0, ctx.env);
  void meshes;
  return { group, update };
}
