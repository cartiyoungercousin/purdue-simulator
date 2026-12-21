// Purdue Bell Tower (1995). Matched to reference photos: a plain red-brick shaft with shallow corner
// pilasters and limestone belt courses every ~5.6 m, a WHITE upper stage (notched-corner clock box with four
// 1.5 m Roman-numeral clocks, name plaques and projecting floodlight hoods), an open white belfry with twin
// round-arched openings per face, a central post pair and tie rails, three bells on a steel frame, a stepped
// white cornice, a maroon standing-seam pyramidal roof with white hip trims and a slender white spire.
// At night the belfry interior glows bright white and the clock faces are backlit; the shaft stays dim.
// The base keeps the four-way arched passage (not covered by the references), brick plaza, benches, planters.
import * as THREE from 'three';
import {
  Merger, mat, brickTextures, limestoneTex, paverTex, noiseBump, canvasTex, lathe, flat,
  bronzeMat, groundMat, polarRing, makeNightList, toWorld, addPatch, addWeather, haloTex, plaqueTextures, fbm3,
  addPhoto,
} from './_sharedA.js';

const S = 5.6, HALF = S / 2;         // tower side
const T = 1.3;                        // base pier / wall thickness -> 3.0 m passages
const AW = HALF - T;                  // half arch width (1.5)
const SPRING = 4.1;                   // arch springing line
const BASE_TOP = 6.6;
const PP = 1.05;                      // corner pilaster width
const INSET = 0.1;                    // field recess between pilasters
const BRICK_TOP = 34.2;
const WC = 5.3;                       // white clock stage width
const CK1 = 38.4;                     // top of clock stage
const BF1 = 42.65;                    // top of belfry (entablature starts)
const ROOF0 = 43.55, ROOF1 = 46.55;   // roof base / apex
const CLY = 36.75, CR = 0.78;         // clock centre height / radius
const FACES = [0, Math.PI / 2, Math.PI, -Math.PI / 2];   // +z, +x, -z, -x
const LOD_FAR = 260;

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
  return new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 16 });
}
function halfAnnulus(r0, r1, depth) {
  const sh = new THREE.Shape();
  sh.moveTo(r1, 0); sh.absarc(0, 0, r1, 0, Math.PI, false);
  sh.lineTo(-r0, 0); sh.absarc(0, 0, r0, Math.PI, 0, true);
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 16 });
}
/** Groin vault over the square [-a,a]^2, springing at y0, facing down. */
function groinVault(a, y0, n = 14) {
  const pos = [], idx = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = -a + (2 * a * i) / n, z = -a + (2 * a * j) / n;
    pos.push(x, y0 + Math.sqrt(Math.max(0, a * a - Math.min(x * x, z * z))), z);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = j * (n + 1) + i;
    idx.push(p, p + 1, p + n + 1, p + 1, p + n + 2, p + n + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Square pyramid with UVs running along each face (u across, v up the slope) for standing seams. */
function seamPyramid(half, h, tile) {
  const g = flat(new THREE.ConeGeometry(half * Math.SQRT2, h, 4, 1).rotateY(Math.PI / 4));
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const nx = n.getX(i), nz = n.getZ(i), l = Math.hypot(nx, nz) || 1;
    const tx = -nz / l, tz = nx / l;
    uv[i * 2] = (p.getX(i) * tx + p.getZ(i) * tz) / tile;
    uv[i * 2 + 1] = (p.getY(i) + h / 2) / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function clockFaceTex() {
  return canvasTex('btClock2', 512, 512, (g, w) => {
    const c = w / 2;
    const gr = g.createRadialGradient(c, c, 10, c, c, c);
    gr.addColorStop(0, '#fdfbf4'); gr.addColorStop(0.85, '#f4efe2'); gr.addColorStop(1, '#e2dac6');
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#141414'; g.lineWidth = 16; g.beginPath(); g.arc(c, c, c - 10, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(c, c, c - 34, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#141414';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2, r = c - 26;
      g.beginPath(); g.arc(c + Math.sin(a) * r, c - Math.cos(a) * r, i % 5 ? 3 : 6, 0, Math.PI * 2); g.fill();
    }
    const R = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 58px Georgia, "Times New Roman", serif';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, r = c - 82;
      g.save(); g.translate(c + Math.sin(a) * r, c - Math.cos(a) * r); g.rotate(a); g.fillText(R[i], 0, 0); g.restore();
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
/** Maroon standing-seam metal with light seams; tile = 3 m (4 seams). */
function roofTex() {
  return canvasTex('btRoof', 256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#5a2420'); gr.addColorStop(0.5, '#64291f'); gr.addColorStop(1, '#5a2420');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const x = (i + 0.5) * (w / 4);
      g.fillStyle = 'rgba(30,8,6,0.35)'; g.fillRect(x - 6, 0, 3, h);
      g.fillStyle = '#d8d2c8'; g.fillRect(x - 3, 0, 5, h);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x - 2, 0, 1, h);
    }
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${0.02 + 0.03 * Math.abs(Math.sin(y * 0.7))})`; g.fillRect(0, y, w, 1); }
  });
}

/**
 * Night facade light. Real night photos: the brick shaft is barely lit; the belfry interior is flooded with
 * bright white light. y-based (object space of the tower).
 */
function addNightLight(material, ctx, color, wash = 1, belfry = 1) {
  const uCol = { value: new THREE.Color(color) }, uK = { value: new THREE.Vector2(wash, belfry) };
  return addPatch(material, 'btUpC', (sh) => {
    sh.uniforms.uNight = ctx.uniforms.uNight; sh.uniforms.uUpCol = uCol; sh.uniforms.uUpK = uK;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vUpP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUpP = transformed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vUpP;\nuniform float uNight;\nuniform vec3 uUpCol;\nuniform vec2 uUpK;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float y = vUpP.y;
        float side = min(abs(vUpP.x), abs(vUpP.z));
        float outer = max(abs(vUpP.x), abs(vUpP.z));
        float corner = smoothstep(0.7, 2.7, side);
        float wash = (0.35 * corner + 0.15) * exp(-y * 0.12) + 0.03;
        float bel = smoothstep(${(CK1 - 0.2).toFixed(2)}, ${(CK1 + 0.4).toFixed(2)}, y) * (1.0 - smoothstep(${(BF1 + 0.3).toFixed(2)}, ${(BF1 + 0.7).toFixed(2)}, y)) * (1.0 - smoothstep(1.9, 2.45, outer));
        float onTower = 1.0 - smoothstep(3.3, 3.7, outer);
        totalEmissiveRadiance += diffuseColor.rgb * uUpCol * uNight * onTower * (uUpK.x * wash + uUpK.y * 2.6 * bel);
      }`);
  });
}

/** Cheap far version: shaft, white top, roof, spire (4 draw calls are merged into 3). */
function buildFar(mats) {
  const F = new Merger();
  F.box('brick', S, BRICK_TOP, S, 0, BRICK_TOP / 2, 0, 0, 1.8);
  F.box('white', WC, CK1 - BRICK_TOP, WC, 0, (BRICK_TOP + CK1) / 2, 0, 0, 2);
  F.box('white', WC - 0.2, BF1 - CK1, WC - 0.2, 0, (CK1 + BF1) / 2, 0, 0, 2);
  F.box('white', WC + 0.6, ROOF0 - BF1, WC + 0.6, 0, (BF1 + ROOF0) / 2, 0, 0, 2);
  F.add('roof', seamPyramid((WC + 0.5) / 2, ROOF1 - ROOF0, 3), mat(0, (ROOF0 + ROOF1) / 2, 0), 'keep');
  F.add('white', new THREE.ConeGeometry(0.15, 2.3, 6), mat(0, ROOF1 + 1.0, 0), 1);
  return F.build({ brick: mats.brick, white: mats.white, roof: mats.roof }, { noCast: [] }).group;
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
  const BS = bk.size, LS = 2.4, WS = 2.0;

  // ---------------- base stage: four corner piers with arched slabs on each face
  for (let f = 0; f < 4; f++) {
    const psi = FACES[f], wide = f % 2 === 0;
    const w = wide ? S : S - 2 * T;
    M.add('brick', archSlab(w, AW, 0.55, SPRING, BASE_TOP, T), faceM(psi, 0, 0, HALF - T), BS);
    M.add('lime', halfAnnulus(AW, AW + 0.34, 0.1), faceM(psi, 0, SPRING, HALF), LS);
    M.add('lime', new THREE.BoxGeometry(0.42, 0.62, 0.16), faceM(psi, 0, SPRING + AW + 0.16, HALF + 0.05), LS);
    // bronze dedication plaque on the left base pier
    M.add('bronze', new THREE.BoxGeometry(0.66, 0.86, 0.03), faceM(psi, -(HALF - T / 2), 1.42, HALF + 0.015), 0.6);
    M.add('plaqueB', new THREE.PlaneGeometry(0.58, 0.78), faceM(psi, -(HALF - T / 2), 1.42, HALF + 0.032), 'keep');
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = sx * (HALF - T / 2), cz = sz * (HALF - T / 2);
    M.box('lime', T + 0.14, 0.55, T + 0.14, cx, 0.275, cz, 0, LS);
    M.box('lime', T + 0.1, 0.32, T + 0.1, cx, SPRING - 0.16, cz, 0, LS);
  }
  M.add('lime', groinVault(AW, SPRING), null, LS);
  M.box('lime', S + 0.16, 0.35, S + 0.16, 0, BASE_TOP + 0.175, 0, 0, LS);

  // ---------------- brick shaft: corner pilasters, recessed field, limestone belt courses every ~5.65 m
  const SH0 = BASE_TOP + 0.35, SHH = BRICK_TOP - SH0;
  M.box('brick', S - 2 * INSET, SHH, S - 2 * INSET, 0, SH0 + SHH / 2, 0, 0, BS);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    M.box('brick', PP, SHH, PP, sx * (HALF - PP / 2), SH0 + SHH / 2, sz * (HALF - PP / 2), 0, BS);
  }
  const bands = [];
  for (let y = BRICK_TOP - 5.65; y > SH0 + 2; y -= 5.65) bands.push(y);
  for (const y of bands) {
    M.box('lime', S + 0.14, 0.2, S + 0.14, 0, y + 0.1, 0, 0, LS);
    M.box('lime', S + 0.06, 0.12, S + 0.06, 0, y + 0.26, 0, 0, LS);
  }
  // light pilaster caps under each band and under the cornice (as in the photos)
  for (const psi of FACES) for (const y of [...bands, BRICK_TOP - 0.4]) {
    for (const s of [-1, 1]) M.add('lime', new THREE.BoxGeometry(PP - 0.1, 0.22, 0.04), faceM(psi, s * (HALF - PP / 2), y - 0.12, HALF + 0.02), LS);
  }
  // brick-top cornice
  M.box('lime', S + 0.12, 0.18, S + 0.12, 0, BRICK_TOP - 0.21, 0, 0, LS);
  M.box('lime', S + 0.34, 0.22, S + 0.34, 0, BRICK_TOP - 0.01, 0, 0, LS);

  // ---------------- white clock stage (notched corners) with plaques and floodlight hoods
  const CK0 = BRICK_TOP + 0.1;
  M.box('white', WC + 0.1, 0.3, WC + 0.1, 0, CK0 + 0.15, 0, 0, WS);
  M.box('white', WC, CK1 - CK0 - 0.3, WC - 0.42, 0, (CK0 + 0.3 + CK1) / 2, 0, 0, WS);
  M.box('white', WC - 0.42, CK1 - CK0 - 0.3, WC, 0, (CK0 + 0.3 + CK1) / 2, 0, 0, WS);
  M.box('white', WC + 0.14, 0.28, WC + 0.14, 0, CK1 - 0.14, 0, 0, WS);
  const FZ = WC / 2;
  // moulded stone bezel the dial sits in (two stepped rings), so the clock reads as set into the wall
  const ring = (r0, r1, d) => {
    const sh = new THREE.Shape(); sh.absarc(0, 0, r1, 0, Math.PI * 2, false);
    const hole = new THREE.Path(); hole.absarc(0, 0, r0, 0, Math.PI * 2, true); sh.holes.push(hole);
    return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 40 });
  };
  for (const psi of FACES) {
    M.add('white', ring(CR + 0.05, CR + 0.24, 0.07), faceM(psi, 0, CLY, FZ), WS);
    M.add('white', ring(CR + 0.05, CR + 0.14, 0.12), faceM(psi, 0, CLY, FZ), WS);
    M.add('clock', new THREE.CircleGeometry(CR + 0.05, 40), faceM(psi, 0, CLY, FZ + 0.012), 'keep');
    M.add('steel', new THREE.TorusGeometry(CR + 0.02, 0.035, 6, 40), faceM(psi, 0, CLY, FZ + 0.015), 'keep');
    M.add('white', new THREE.BoxGeometry(1.8, 0.12, 0.06), faceM(psi, 0, CLY + CR + 0.35, FZ + 0.03), WS);
    M.add('steel', new THREE.BoxGeometry(0.78, 0.22, 0.03), faceM(psi, 0, CK0 + 1.1, FZ + 0.015), 1);       // name plaque
    M.add('white', new THREE.BoxGeometry(1.1, 0.22, 0.5), faceM(psi, 0, CK0 + 0.52, FZ + 0.25), WS);       // floodlight hood
    M.add('white', new THREE.BoxGeometry(0.8, 0.12, 0.3), faceM(psi, 0, CK0 + 0.36, FZ + 0.15), WS);
    M.add('lens', new THREE.PlaneGeometry(0.9, 0.36).rotateX(-Math.PI / 2), faceM(psi, 0, CK0 + 0.635, FZ + 0.27), 'keep');
  }

  // ---------------- open white belfry: corner posts, central post pair, twin round arches, tie rails
  const BF0 = CK1, BH = BF1 - BF0, BW = WC - 0.1, BHW = BW / 2, CPW = 0.6, MPW = 0.7, ASPR = 41.35;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.box('white', CPW, BH, CPW, sx * (BHW - CPW / 2), BF0 + BH / 2, sz * (BHW - CPW / 2), 0, WS);
  const openW = BHW - CPW - MPW / 2, openC = MPW / 2 + openW / 2;
  for (const psi of FACES) {
    for (const s of [-1, 1]) M.add('white', new THREE.BoxGeometry(MPW / 2 - 0.06, BH, 0.36), faceM(psi, s * (MPW / 4 + 0.03), BF0 + BH / 2, BHW - 0.18), WS);
    for (const s of [-1, 1]) {
      M.add('white', archSlab(openW, openW / 2, 0, ASPR, BF1, 0.3), faceM(psi, s * openC, 0, BHW - 0.3), WS);
      M.add('white', new THREE.BoxGeometry(openW + 0.02, 0.2, 0.26), faceM(psi, s * openC, BF0 + 1.55, BHW - 0.18), WS);   // tie rail
      M.add('white', new THREE.BoxGeometry(openW + 0.02, 0.16, 0.32), faceM(psi, s * openC, ASPR - 0.08, BHW - 0.16), WS);  // impost rail
    }
  }
  M.box('white', BW - 0.2, 0.14, BW - 0.2, 0, BF0 + 0.07, 0, 0, WS);           // belfry floor (lit)
  M.box('white', BW - 0.2, 0.12, BW - 0.2, 0, BF1 - 0.06, 0, 0, WS);           // belfry ceiling (lit)
  // bell frame: the four Heavilon Hall bells (1895) hang as a fixed cluster in the centre of the belfry from a
  // steel frame (two bell beams on four posts with knee braces) and are struck by electric hammers.
  const FY = 41.75, BZ = [0.42, -0.5], FX = 1.45;
  const strut = (key, ax, ay, az, bx, by, bz, w) => {
    const A = new THREE.Vector3(ax, ay, az), B = new THREE.Vector3(bx, by, bz);
    const g = new THREE.BoxGeometry(w, A.distanceTo(B), w);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
    g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    M.add(key, g, null, 1);
  };
  for (const z of BZ) M.box('steel', 2 * FX + 0.3, 0.22, 0.14, 0, FY - 0.11, z, 0, 1);              // bell beams
  for (const x of [-FX, FX]) {
    M.box('steel', 0.14, 0.18, BZ[0] - BZ[1] + 0.3, x, FY - 0.31, (BZ[0] + BZ[1]) / 2, 0, 1);         // end tie
    for (const z of BZ) {
      M.box('steel', 0.14, FY - 0.22 - BF0 - 0.14, 0.14, x, (BF0 + 0.14 + FY - 0.22) / 2, z, 0, 1);    // post
      M.box('steel', 0.3, 0.03, 0.3, x, BF0 + 0.155, z, 0, 1);                                         // base plate
      strut('steel', x, FY - 1.0, z, x * 0.55, FY - 0.22, z, 0.08);                                    // knee brace
    }
  }
  // bell: hollow mouth (inner surface visible from below), sound bow, waist, shoulder and crown; 1.25*s tall
  const bellProfile = (s) => lathe([0.001, 0.92, 0.2, 0.9, 0.3, 0.78, 0.36, 0.45, 0.47, 0.14, 0.53, 0.03, 0.56, 0, 0.61, 0.04,
    0.6, 0.1, 0.52, 0.2, 0.42, 0.45, 0.36, 0.78, 0.34, 0.95, 0.26, 1.05, 0.12, 1.1, 0.12, 1.19, 0.06, 1.24, 0.001, 1.25].map((v) => v * s), 20);
  const BELLS = [[-0.62, BZ[0], 0.8], [0.66, BZ[0], 0.6], [0.62, BZ[1], 0.52], [-0.56, BZ[1], 0.46]];
  const bellY = (s) => FY - 0.36 - 1.25 * s;                                                          // mouth height
  for (const [bx, bz, s] of BELLS.slice(1)) M.add('bronze', bellProfile(s), mat(bx, bellY(s), bz), 'keep');
  for (const [bx, bz, s] of BELLS) {
    M.box('steel', 0.36 + 0.3 * s, 0.14, 0.24, bx, FY - 0.29, bz, 0, 1);                               // headstock
    // electric striker: solenoid box hung from the beam, arm, hammer head just clear of the sound bow
    if (bx === BELLS[0][0]) continue;                                                                   // big bell's hammer animates
    const hx = bx + Math.sign(bx) * (0.61 * s + 0.09), hy = bellY(s) + 0.12 * s;
    M.box('steel', 0.16, 0.2, 0.16, hx, FY - 0.32, bz, 0, 1);
    M.box('steel', 0.04, FY - 0.42 - hy, 0.04, hx, (FY - 0.42 + hy) / 2, bz, 0, 1);
    M.box('steel', 0.09, 0.09, 0.14, hx - Math.sign(bx) * 0.02, hy, bz, 0, 1);
  }

  // ---------------- stepped white entablature, maroon standing-seam roof with white hips, white spire
  M.box('white', BW + 0.1, 0.45, BW + 0.1, 0, BF1 + 0.225, 0, 0, WS);
  M.box('white', BW + 0.35, 0.15, BW + 0.35, 0, BF1 + 0.52, 0, 0, WS);
  M.box('white', BW + 0.62, 0.22, BW + 0.62, 0, BF1 + 0.71, 0, 0, WS);
  M.box('white', BW + 0.72, 0.08, BW + 0.72, 0, ROOF0 - 0.04, 0, 0, WS);
  const RH = (BW + 0.5) / 2;
  M.add('roof', seamPyramid(RH, ROOF1 - ROOF0, 3), mat(0, (ROOF0 + ROOF1) / 2, 0), 'keep');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const a = new THREE.Vector3(sx * RH, ROOF0, sz * RH), b = new THREE.Vector3(0, ROOF1 - 0.1, 0);
    const g = new THREE.BoxGeometry(0.09, a.distanceTo(b), 0.09);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.03, (a.z + b.z) / 2);
    M.add('white', g, null, 1);
  }
  M.add('white', lathe([0.001, 0, 0.26, 0, 0.22, 0.3, 0.12, 0.55, 0.1, 1.1, 0.13, 1.18, 0.07, 1.3, 0.06, 1.6, 0.09, 1.66, 0.04, 1.75, 0.012, TOP - ROOF1 + 0.1, 0.001, TOP - ROOF1 + 0.12], 10), mat(0, ROOF1 - 0.15, 0), 'keep');

  // ---------------- plaza, benches, planters, ground uplights
  const PR = 10.0;
  M.add('paver', polarRing(0.001, PR - 0.4, 64, 1.6, 0.03), null, 'keep');
  M.add('apron', polarRing(PR - 0.4, PR, 64, 1.2, 0.035), null, 'keep');
  M.add('apron', new THREE.PlaneGeometry(S + 1.6, S + 1.6).rotateX(-Math.PI / 2).translate(0, 0.04, 0), null, 1.2);
  M.add('apron', polarRing(3.75, 3.95, 64, 1.2, 0.036), null, 'keep');
  M.add('apron', polarRing(6.35, 6.55, 64, 1.2, 0.036), null, 'keep');
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, r0 = 3.95, r1 = PR - 0.4, rm = (r0 + r1) / 2;
    M.add('apron', new THREE.PlaneGeometry(r1 - r0, k % 2 ? 0.22 : 0.32).rotateX(-Math.PI / 2), mat(Math.cos(a) * rm, 0.037, Math.sin(a) * rm, 0, -a, 0), 1.2);
  }
  M.add('medal', new THREE.CircleGeometry(1.42, 40).rotateX(-Math.PI / 2).translate(0, 0.05, 0), null, 'keep');
  const benches = [], planters = [];
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI / 4 + (i * Math.PI) / 2, r = 7.4;
    const bx = Math.cos(ang) * r, bz = Math.sin(ang) * r, ry = -ang + Math.PI / 2;
    const bm = (x, y, z, w, h, d) => M.add('lime', new THREE.BoxGeometry(w, h, d), mat(bx, 0, bz, 0, ry, 0).multiply(mat(x, y, z)), 1.2);
    bm(0, 0.43, 0, 2.2, 0.1, 0.55); bm(-0.8, 0.2, 0, 0.18, 0.4, 0.45); bm(0.8, 0.2, 0, 0.18, 0.4, 0.45);
    benches.push([bx, bz, ry]);
    for (const da of [-0.32, 0.32]) {
      const pa = ang + da, px = Math.cos(pa) * 7.55, pz = Math.sin(pa) * 7.55;
      M.add('lime', flat(lathe([0.001, 0, 0.62, 0, 0.62, 0.05, 0.56, 0.08, 0.56, 0.48, 0.64, 0.52, 0.64, 0.58, 0.5, 0.58, 0.5, 0.5, 0.001, 0.5], 8, Math.PI / 8)), mat(px, 0, pz), 1.2);
      M.add('shrub', new THREE.CircleGeometry(0.5, 8, Math.PI / 8).rotateX(-Math.PI / 2), mat(px, 0.52, pz), 1);
      // clipped boxwood: a smooth, softly lumpy dome filling the planter (smooth normals, leafy bump map)
      for (let k = 0; k < 3; k++) {
        const sa = k * 2.1 + i * 1.3 + da, sr = k ? 0.17 : 0.0, ss = k ? 0.27 : 0.4;
        const sg = new THREE.SphereGeometry(ss, 16, 10), sp = sg.attributes.position;
        for (let v = 0; v < sp.count; v++) {
          const x = sp.getX(v), y = sp.getY(v), z = sp.getZ(v), nn = 0.88 + 0.24 * fbm3(x * 3 + px, y * 3 + k, z * 3 + pz, 2);
          sp.setXYZ(v, x * nn, Math.max(y * nn * (k ? 0.85 : 0.72), -0.04), z * nn);
        }
        sg.computeVertexNormals();
        M.add('shrub', sg, mat(px + Math.cos(sa) * sr, 0.53 + (k ? 0.1 : 0), pz + Math.sin(sa) * sr), 0.8);
      }
      planters.push([px, pz]);
    }
    const ux = Math.cos(ang) * 4.6, uz = Math.sin(ang) * 4.6;
    M.add('steel', new THREE.CylinderGeometry(0.16, 0.18, 0.14, 10), mat(ux, 0.07, uz), 1);
    M.add('lens', new THREE.CircleGeometry(0.13, 10).rotateX(-Math.PI / 2), mat(ux, 0.145, uz), 'keep');
  }

  // ---------------- materials
  const wx = (m, o) => addWeather(m, ctx, o);
  const brick = wx(addNightLight(new THREE.MeshStandardMaterial({ map: bk.map, bumpMap: bk.bump, bumpScale: 1.2, roughness: 0.88, color: 0xf4ece6 }), ctx, 0xffc98f, 1, 0), { wet: 0.4 });
  const lime = wx(addNightLight(new THREE.MeshStandardMaterial({ map: limestoneTex(true), bumpMap: noiseBump('lime'), bumpScale: 0.4, roughness: 0.78, color: 0xfffaf0 }), ctx, 0xffd9a8, 0.8, 0), { wet: 0.5 });
  // painted precast white of the upper stage; interior of the belfry flooded with cool white light at night
  const white = wx(addNightLight(new THREE.MeshStandardMaterial({ map: limestoneTex(false), bumpMap: noiseBump('lime'), bumpScale: 0.15, roughness: 0.55, color: 0xfffdf8 }), ctx, 0xf4f6ff, 0.5, 1), { wet: 0.2 });
  const roof = wx(new THREE.MeshStandardMaterial({ map: roofTex(), roughness: 0.42, metalness: 0.55 }), { wet: 0.05, snow: 0.6 });
  const plaqT = plaqueTextures('btBronze', 400, 540, [
    // the real plaque honours Heavilon Hall, whose four bells hang in the belfry, and the Class of 1948 gift
    { text: 'DEDICATED', font: 'bold 40px Georgia, serif', y: 0.13 }, { text: 'OCTOBER 14, 1995', font: 'bold 34px Georgia, serif', y: 0.22 },
    { text: 'Made possible with a leadership gift', font: 'italic 22px Georgia, serif', y: 0.36 }, { text: 'from the Class of 1948', font: 'italic 22px Georgia, serif', y: 0.43 },
    { text: 'The Heavilon Hall bells now ring', font: '23px Georgia, serif', y: 0.58 }, { text: 'again in the belfry above', font: '23px Georgia, serif', y: 0.65 },
    { text: 'TIME CAPSULE BELOW', font: 'bold 28px Georgia, serif', y: 0.8 }, { text: 'TO BE OPENED IN 2095 A.D.', font: '24px Georgia, serif', y: 0.88 },
  ], { stone: false });
  const clockMap = clockFaceTex();
  const clock = night.add(new THREE.MeshStandardMaterial({ map: clockMap, emissiveMap: clockMap, emissive: 0xfff3d6, roughness: 0.45 }), 0.0, 1.6);
  const lens = night.add(new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xfff4e4, roughness: 0.3 }), 0.0, 3.0);
  const bronze = night.add(wx(bronzeMat(false), { wet: 0.15, snow: 0 }), 0, 0.25);
  bronze.emissive.set(0xb0b8c8);
  const mats = {
    brick, lime, white, roof, clock, lens, bronze,
    steel: new THREE.MeshStandardMaterial({ color: 0x2b2b2d, roughness: 0.55, metalness: 0.7 }),
    plaqueB: new THREE.MeshStandardMaterial({ map: plaqT.map, bumpMap: plaqT.bump, bumpScale: 2, metalness: 0.75, roughness: 0.38 }),
    shrub: wx(new THREE.MeshStandardMaterial({ color: 0x3d5a2c, roughness: 0.85, bumpMap: noiseBump('shrub', 2), bumpScale: 3 }), { wet: 0.2 }),
    paver: wx(groundMat(paverTex('brick')), { wet: 0.45 }),
    apron: wx(groundMat(limestoneTex(true), { roughness: 0.85, polygonOffsetUnits: -7 }), { wet: 0.5 }),
    medal: wx(groundMat(medallionTex(), { roughness: 0.55, polygonOffsetUnits: -10 }), { wet: 0.4 }),
  };
  // photo-scanned sets (procedural fallback until loaded / headless)
  addPhoto(brick, ctx, 'brick', { tile: BS, color: [0.44, 0.19, 0.12] });
  addPhoto(lime, ctx, 'limestone', { tile: LS, color: [0.56, 0.5, 0.4] });
  addPhoto(white, ctx, 'limestone', { tile: WS, color: [0.8, 0.79, 0.76], normal: 0.45, streak: 0.6 });
  addPhoto(mats.paver, ctx, 'pavers', { tile: 1.6, color: [0.33, 0.12, 0.075], grime: 0, streak: 0 });
  addPhoto(mats.apron, ctx, 'limestone', { tile: 1.2, color: [0.52, 0.48, 0.4], grime: 0, streak: 0 });
  const near = new THREE.Group();
  M.build(mats, { group: near, noCast: ['paver', 'apron', 'medal', 'lens', 'clock', 'plaqueB'] });

  // ---------------- clock halos (additive, night only)
  const haloMat = new THREE.MeshBasicMaterial({ map: haloTex(), color: 0xffeccc, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const HM = new Merger();
  for (const psi of FACES) HM.add('h', new THREE.PlaneGeometry(2.9, 2.9), faceM(psi, 0, CLY, FZ + 0.2), 'keep');
  const halo = HM.build({ h: haloMat }, { group: near, noCast: ['h'], noReceive: ['h'] }).meshes.h;
  halo.renderOrder = 4;

  // ---------------- big (hour) bell, fixed, with its electric hammer: the hammer counts the hour at the top of
  // each hour and the bell shivers slightly on each blow.
  const [B0x, B0z, B0s] = BELLS[0];
  const bellPivot = new THREE.Group();
  bellPivot.position.set(B0x, FY - 0.36, B0z);
  const BB = new Merger();
  BB.add('b', bellProfile(B0s).translate(0, -1.25 * B0s, 0), null, 'keep');
  BB.build({ b: bronze }, { group: bellPivot });
  near.add(bellPivot);
  const hamX = B0x - (0.61 * B0s + 0.09), hamY = bellY(B0s) + 0.12 * B0s;
  const hammerPivot = new THREE.Group();
  hammerPivot.position.set(hamX, FY - 0.32, B0z);
  const HB = new Merger();
  HB.add('h', new THREE.BoxGeometry(0.16, 0.2, 0.16), null, 1);
  HB.add('h', new THREE.BoxGeometry(0.04, FY - 0.42 - hamY, 0.04).translate(0, -(FY - 0.32 - (FY - 0.42 + hamY) / 2), 0), null, 1);
  HB.add('h', new THREE.BoxGeometry(0.1, 0.1, 0.15).translate(0.02, hamY - (FY - 0.32), 0), null, 1);
  HB.build({ h: mats.steel }, { group: hammerPivot, noCast: ['h'] });
  near.add(hammerPivot);

  // ---------------- clock hands: one instanced mesh (4 hour + 4 minute instances, scaled unit hand)
  const hs = new THREE.Shape();
  hs.moveTo(-0.35, -0.2); hs.lineTo(0.35, -0.2); hs.lineTo(0.5, 0.7); hs.lineTo(1.1, 0.8); hs.lineTo(0, 1); hs.lineTo(-1.1, 0.8); hs.lineTo(-0.5, 0.7); hs.closePath();
  const hands = new THREE.InstancedMesh(new THREE.ExtrudeGeometry(hs, { depth: 0.03, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4, metalness: 0.5 }), 8);
  hands.castShadow = false;
  near.add(hands);
  const qY = new THREE.Quaternion(), qZ = new THREE.Quaternion(), q = new THREE.Quaternion();
  const pv = new THREE.Vector3(), sc = new THREE.Vector3(), m4 = new THREE.Matrix4(), zAxis = new THREE.Vector3(0, 0, 1), yAxis = new THREE.Vector3(0, 1, 0);
  let lastMin = -1;
  function setHands(hour) {
    const h12 = ((hour % 12) + 12) % 12, minute = (hour * 60) % 60;
    const aH = (h12 / 12) * Math.PI * 2, aM = (minute / 60) * Math.PI * 2;
    for (let f = 0; f < 4; f++) {
      qY.setFromAxisAngle(yAxis, FACES[f]);
      for (const [k, ang, dz, len, wd] of [[0, aH, 0.04, 0.46, 0.06], [1, aM, 0.075, 0.68, 0.04]]) {
        pv.set(0, CLY, FZ + dz).applyQuaternion(qY);
        q.copy(qY).multiply(qZ.setFromAxisAngle(zAxis, -ang));
        hands.setMatrixAt(f * 2 + k, m4.compose(pv, q, sc.set(wd, len, 1)));
      }
    }
    hands.instanceMatrix.needsUpdate = true;
    hands.computeBoundingSphere();
  }
  setHands(ctx.env?.hour ?? 12);

  // ---------------- LOD: full model near, 3-draw-call silhouette far away
  const lod = new THREE.LOD();
  lod.addLevel(near, 0);
  lod.addLevel(buildFar(mats), LOD_FAR);
  group.add(lod);

  // ---------------- colliders: corner piers at walking height, solid shaft above the arches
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
  function update(dt, env) {
    const n = env?.night ?? ctx.uniforms.uNight.value;
    night.update(n);
    haloMat.opacity = 0.5 * n;
    halo.visible = n > 0.02;
    const hour = env?.hour ?? 12;
    const minuteIdx = Math.floor(hour * 60);
    if (minuteIdx !== lastMin) { lastMin = minuteIdx; setHands(hour); }
    const secIntoHour = ((hour * 3600) % 3600 + 3600) % 3600;
    // strike the hour: one blow every 3 s; the hammer draws back (away from the bell, -z rotation) and snaps in
    const strikes = Math.floor(((hour % 12) + 12) % 12) || 12, k = Math.floor(secIntoHour / 3), ph = secIntoHour - k * 3;
    let ham = 0, shiver = 0;
    if (k < strikes) {
      ham = ph < 0.55 ? -0.32 * Math.sin((ph / 0.55) * Math.PI * 0.5) : ph < 0.62 ? -0.32 * (1 - (ph - 0.55) / 0.07) : 0;
      shiver = ph >= 0.62 ? Math.exp(-(ph - 0.62) * 3) : 0;
    }
    hammerPivot.rotation.z = ham;
    bellPivot.rotation.z = 0.012 * shiver * Math.sin((env?.elapsed ?? 0) * 55);
  }
  update(0, ctx.env);
  return { group, update };
}
