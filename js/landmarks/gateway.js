// State & Grant campus gateway ("Gateway to the Future", 2019), NW corner of State St & Grant St — red-brick
// piers framed by Indiana limestone pilasters, plinths, string courses and caps, seal medallions and iron lanterns;
// a black steel segmental arch whose band carries a laser-cut PURDUE UNIVERSITY plate (open letters, sky shows
// through; bolted base and splice plates; a hidden LED strip lights its face at night); curved limestone seat
// walls to two outer piers, limestone benches along both streets, a herringbone clay-brick plaza with the Purdue
// seal set in the paving inside a charcoal granite ring, and a concrete walk through the arch toward the Union.
import * as THREE from 'three';
import {
  Merger, mat, brickTextures, limestoneTex, concreteTex, noiseBump, canvasTex, groundMat, addWeather,
  makeNightList, haloTex, flat,
  addPhoto,
} from './_sharedA.js';

const INTERSECTION = { x: 314.6, z: 364.7 };
const WALK_NODE = { x: 301, z: 349 }, WALK_DIR = { x: -0.696, z: -0.718 };   // footway through the gate toward the Union
const GRANT_CURB_X = 309.6, STATE_CURB_Z = 358.6, CORNER_R = 4;

const PIER_X = 4.15, PIER_W = 1.6, PIER_H = 6.5;        // central piers
const OUT_X = 10.6, OUT_Z = 0.6, OUT_W = 1.3, OUT_H = 4.5; // outer piers
const ARCH_IN = 3.0, ARCH_OUT = PIER_X - PIER_W / 2;     // steel legs between x = 3.0 and 3.35
const ARC_CY = 4.15, ARC_R0 = 4.35, ARC_R1 = 5.1, ARCH_D = 0.45;
const MED_Z = 7.6, MED_R = 2.7;
const SLOT_PHI = 0.72, SLOT_R0 = ARC_R0 + 0.12, SLOT_R1 = ARC_R1 - 0.12; // lettering plate slot in the arch band

// ---------------------------------------------------------------- textures
function drawSeal(g, cx, cy, R, { ink, bg, ring = true, lineScale = 1, boldText = false }) {
  if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = ink; g.fillStyle = ink;
  g.lineWidth = R * 0.035 * lineScale; g.beginPath(); g.arc(cx, cy, R * 0.97, 0, Math.PI * 2); g.stroke();
  g.lineWidth = R * 0.02 * lineScale; g.beginPath(); g.arc(cx, cy, R * 0.7, 0, Math.PI * 2); g.stroke();
  if (ring) {
    // "PURDUE UNIVERSITY" around the top, "1869" at the bottom
    const txt = 'PURDUE UNIVERSITY', fs = R * 0.17;
    g.font = `bold ${fs}px Georgia, "Times New Roman", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const span = Math.PI * 1.15;
    for (let i = 0; i < txt.length; i++) {
      const a = -Math.PI / 2 - span / 2 + (span * (i + 0.5)) / txt.length;
      g.save(); g.translate(cx + Math.cos(a) * R * 0.835, cy + Math.sin(a) * R * 0.835); g.rotate(a + Math.PI / 2);
      g.fillText(txt[i], 0, 0);
      if (boldText) { g.lineWidth = R * 0.014; g.strokeText(txt[i], 0, 0); }
      g.restore();
    }
    g.font = `bold ${R * 0.16}px Georgia, serif`; g.fillText('1869', cx, cy + R * 0.835);
    if (boldText) { g.lineWidth = R * 0.014; g.strokeText('1869', cx, cy + R * 0.835); }
    for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * R * 0.42, cy + R * 0.8, R * 0.025, 0, Math.PI * 2); g.fill(); }
  }
  // shield divided in three, with the griffin above it
  const sw = R * 0.36, st = cy - R * 0.08, sb = cy + R * 0.5;
  g.lineWidth = R * 0.025 * lineScale;
  g.beginPath(); g.moveTo(cx - sw, st); g.lineTo(cx + sw, st); g.lineTo(cx + sw, st + (sb - st) * 0.45);
  g.quadraticCurveTo(cx + sw, sb - R * 0.08, cx, sb); g.quadraticCurveTo(cx - sw, sb - R * 0.08, cx - sw, st + (sb - st) * 0.45); g.closePath(); g.stroke();
  g.beginPath(); g.moveTo(cx - sw, st + (sb - st) * 0.38); g.lineTo(cx + sw, st + (sb - st) * 0.38);
  g.moveTo(cx, st + (sb - st) * 0.38); g.lineTo(cx, sb); g.stroke();
  // griffin head + wing (stylised)
  const gx = cx, gy = cy - R * 0.32, k = R * 0.3;
  g.beginPath();
  g.moveTo(gx - k * 0.9, gy + k * 0.55);
  g.quadraticCurveTo(gx - k * 0.7, gy - k * 0.6, gx - k * 0.05, gy - k * 0.75);   // wing sweep
  g.quadraticCurveTo(gx + k * 0.2, gy - k * 0.95, gx + k * 0.45, gy - k * 0.55);  // crest
  g.lineTo(gx + k * 0.85, gy - k * 0.42);                                        // beak
  g.lineTo(gx + k * 0.5, gy - k * 0.22);
  g.quadraticCurveTo(gx + k * 0.25, gy + k * 0.1, gx + k * 0.35, gy + k * 0.55);  // neck
  g.closePath();
  g.fill();
  if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(gx + k * 0.38, gy - k * 0.5, k * 0.07, 0, Math.PI * 2); g.fill(); }
}
function groundSealTex() {
  return canvasTex('gwMedallion2', 2048, 2048, (g, w) => {
    const c = w / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, '#ebe8e1'); gr.addColorStop(1, '#dedad1');
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, c - 2, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(120,115,105,0.35)'; g.lineWidth = 2;
    for (let a = 0; a < 8; a++) { g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a * Math.PI / 4) * c, c + Math.sin(a * Math.PI / 4) * c); g.stroke(); }
    drawSeal(g, c, c, c * 0.8, { ink: '#4a3218', lineScale: 2.8, boldText: true });
    g.strokeStyle = '#4a3218'; g.lineWidth = 40; g.beginPath(); g.arc(c, c, c - 30, 0, Math.PI * 2); g.stroke();
  }, { repeat: false });
}
function pierSealTex() {
  return canvasTex('gwPierSeal', 256, 256, (g, w) => {
    g.fillStyle = '#e4dac3'; g.fillRect(0, 0, w, w);
    drawSeal(g, w / 2, w / 2, w * 0.46, { ink: '#6e5d47', bg: '#e8dfc9' });
  }, { repeat: false });
}
function archTextTex() {
  return canvasTex('gwArchPlate', 2048, 256, (g, w, h) => {
    g.fillStyle = '#1a1b1d'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},0.04)`; g.fillRect(Math.random() * w, Math.random() * h, 3, 1); }
    g.globalCompositeOperation = 'destination-out';
    const txt = 'PURDUE UNIVERSITY';
    g.font = 'bold 196px "Trajan Pro", Georgia, "Times New Roman", serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
    const widths = [...txt].map((ch) => g.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0), gap = (w * 0.94 - total) / (txt.length - 1);
    let x = w * 0.03;
    g.fillStyle = '#000';
    for (let i = 0; i < txt.length; i++) { g.fillText(txt[i], x + widths[i] / 2, h / 2 + 6); x += widths[i] + gap; }
    g.globalCompositeOperation = 'source-over';
  }, { repeat: false });
}

// clay brick pavers in a 45-degree herringbone with sanded joints; bricks 0.2 x 0.1 m, one seamless tile = 0.8*sqrt(2) m
function herringboneTex() {
  return canvasTex('gwHerring', 1024, 1024, (g, w) => {
    const bh = w / (8 * Math.SQRT2), bl = 2 * bh; let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.fillStyle = '#9b927f'; g.fillRect(0, 0, w, w);
    g.save(); g.translate(w / 2, w / 2); g.rotate(Math.PI / 4);
    const brick = (x, y, bw, bhh) => {
      const s = r(); g.fillStyle = `hsl(${8 + s * 12},${42 + r() * 16}%,${30 + r() * 13}%)`; g.fillRect(x + 2, y + 2, bw - 4, bhh - 4);
      g.fillStyle = 'rgba(255,230,200,0.08)'; g.fillRect(x + 2, y + 2, bw - 4, 3); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x + 2, y + bhh - 5, bw - 4, 3);
    };
    // classic herringbone: L-shaped pairs stepping diagonally
    // staircase k, step t: a horizontal brick at (t-2k, t+2k) and a vertical one just above it (units of bh)
    const n = Math.ceil(w / bh) + 4;
    for (let k = -n; k < n; k++) for (let t = -2 * n; t < 2 * n; t++) {
      const x0 = (t - 2 * k) * bh, y0 = (t + 2 * k) * bh;
      if (Math.abs(x0) > w || Math.abs(y0) > w) continue;
      brick(x0, y0, bl, bh); brick(x0, y0 + bh, bh, bl);
    }
    g.restore();
    const id = g.getImageData(0, 0, w, w), d = id.data; for (let i = 0; i < d.length; i += 4) { const k = (r() - 0.5) * 14; d[i] += k; d[i + 1] += k; d[i + 2] += k; } g.putImageData(id, 0, 0);
  });
}

// ---------------------------------------------------------------- geometry helpers
function archShape(slot = true) {
  const sh = new THREE.Shape();
  const aIn = Math.atan2(Math.sqrt(ARC_R0 * ARC_R0 - ARCH_IN * ARCH_IN), ARCH_IN);
  const yIn = ARC_CY + Math.sqrt(ARC_R0 * ARC_R0 - ARCH_IN * ARCH_IN);
  const aOut = Math.atan2(Math.sqrt(ARC_R1 * ARC_R1 - ARCH_OUT * ARCH_OUT), ARCH_OUT);
  const yOut = ARC_CY + Math.sqrt(ARC_R1 * ARC_R1 - ARCH_OUT * ARCH_OUT);
  sh.moveTo(-ARCH_OUT, 0); sh.lineTo(-ARCH_IN, 0); sh.lineTo(-ARCH_IN, yIn);
  sh.absarc(0, ARC_CY, ARC_R0, Math.PI - aIn, aIn, true);
  sh.lineTo(ARCH_IN, 0); sh.lineTo(ARCH_OUT, 0); sh.lineTo(ARCH_OUT, yOut);
  sh.absarc(0, ARC_CY, ARC_R1, aOut, Math.PI - aOut, false);
  sh.closePath();
  if (slot) { // the band is open where the laser-cut lettering plate sits (plate set in on the centre line)
    const hole = new THREE.Path();
    hole.absarc(0, ARC_CY, SLOT_R1, Math.PI / 2 + SLOT_PHI, Math.PI / 2 - SLOT_PHI, true);
    hole.absarc(0, ARC_CY, SLOT_R0, Math.PI / 2 - SLOT_PHI, Math.PI / 2 + SLOT_PHI, false);
    sh.holes.push(hole);
  }
  return sh;
}
/** Curved lettering strip on the arch band face (z = zf), u running left-to-right for a viewer on that side. */
function letterStrip(zf, front) {
  const N = 64, r0 = SLOT_R0 - 0.015, r1 = SLOT_R1 + 0.015, phi = SLOT_PHI + 0.015;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = front ? Math.PI / 2 + phi - 2 * phi * t : Math.PI / 2 - phi + 2 * phi * t;
    for (const [r, v] of [[r0, 0], [r1, 1]]) { pos.push(Math.cos(a) * r, ARC_CY + Math.sin(a) * r, zf); uv.push(t, v); }
  }
  for (let i = 0; i < N; i++) { const p = i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Pier: limestone base course, brick shaft framed by limestone corner pilasters, band, cap and low pyramid. */
function addPier(M, x, z, w, h, base) {
  const LS = 2.4, BS = 1.8;
  M.box('lime', w + 0.3, 0.12, w + 0.3, x, 0.06, z, 0, LS);
  M.box('lime', w + 0.2, base - 0.12, w + 0.2, x, 0.12 + (base - 0.12) / 2, z, 0, LS);
  // chamfered (weathered) top to the plinth
  M.add('lime', flat(new THREE.CylinderGeometry((w + 0.04) * Math.SQRT1_2, (w + 0.26) * Math.SQRT1_2, 0.14, 4, 1).rotateY(Math.PI / 4)), mat(x, base + 0.0, z), LS);
  const s0 = base + 0.07, s1 = h - 0.8, sh = s1 - s0;
  // brick face set back between limestone corner pilasters (shadow line at each pilaster), a limestone string
  // course two-thirds up, and soldier-course brick under the cap
  M.box('brick', w - 0.16, sh, w - 0.16, x, s0 + sh / 2, z, 0, BS);
  const pw = w * 0.19, po = w / 2 - pw / 2 + 0.01;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.box('lime', pw, sh, pw, x + sx * po, s0 + sh / 2, z + sz * po, 0, LS);
  const sc = s0 + sh * 0.44;
  M.box('lime', w + 0.08, 0.18, w + 0.08, x, sc, z, 0, LS);
  M.box('lime', w + 0.02, 0.06, w + 0.02, x, sc - 0.12, z, 0, LS);
  M.box('brick', w - 0.1, 0.24, w - 0.1, x, s1 - 0.12, z, 0, BS);
  M.box('lime', w + 0.12, 0.22, w + 0.12, x, s1 + 0.11, z, 0, LS);
  M.box('lime', w + 0.06, 0.18, w + 0.06, x, s1 + 0.31, z, 0, LS);
  M.box('lime', w + 0.3, 0.26, w + 0.3, x, s1 + 0.53, z, 0, LS);
  M.add('lime', flat(new THREE.ConeGeometry((w + 0.24) * Math.SQRT1_2, h - (s1 + 0.66), 4, 1).rotateY(Math.PI / 4)), mat(x, (s1 + 0.66 + h) / 2, z), LS);
}
/** Iron lantern on a wall bracket; local +z points away from the wall. Returns the glass centre (group space). */
function addLantern(M, m4, hanging = true) {
  const add = (key, g, m) => M.add(key, g, m4.clone().multiply(m), key === 'glass' ? 'keep' : 1);
  add('iron', new THREE.BoxGeometry(0.22, 0.36, 0.04), mat(0, 0.1, 0.02));
  add('iron', new THREE.BoxGeometry(0.06, 0.06, 0.34), mat(0, 0.24, 0.19));
  const cy = hanging ? -0.05 : 0.0, cz = 0.36;
  add('glass', new THREE.BoxGeometry(0.24, 0.42, 0.24), mat(0, cy, cz));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('iron', new THREE.BoxGeometry(0.035, 0.46, 0.035), mat(sx * 0.13, cy, cz + sz * 0.13));
  add('iron', new THREE.BoxGeometry(0.32, 0.05, 0.32), mat(0, cy + 0.24, cz));
  add('iron', flat(new THREE.ConeGeometry(0.24, 0.2, 4, 1).rotateY(Math.PI / 4)), mat(0, cy + 0.36, cz));
  add('iron', new THREE.SphereGeometry(0.04, 8, 6), mat(0, cy + 0.5, cz));
  add('iron', new THREE.BoxGeometry(0.2, 0.06, 0.2), mat(0, cy - 0.25, cz));
  return new THREE.Vector3(0, cy, cz).applyMatrix4(m4);
}

export function build(ctx, lmIn) {
  // ---------------- placement on the NW corner plaza, facing the intersection
  let A;
  if (lmIn && Number.isFinite(lmIn.x) && Number.isFinite(lmIn.z) && lmIn.approach) A = { x: lmIn.x, z: lmIn.z };
  else A = { x: WALK_NODE.x + WALK_DIR.x * 4, z: WALK_NODE.z + WALK_DIR.z * 4 };
  const fx = INTERSECTION.x - A.x, fz = INTERSECTION.z - A.z, fl = Math.hypot(fx, fz);
  const F = { x: fx / fl, z: fz / fl };                       // local +z (front) in world
  const yaw = Math.atan2(F.x, F.z);                          // group.rotation.y
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const toW = (x, z) => ({ x: A.x + x * cy + z * sy, z: A.z - x * sy + z * cy });
  const toL = (wx, wz) => { const dx = wx - A.x, dz = wz - A.z; return { x: dx * cy - dz * sy, z: dx * sy + dz * cy }; };
  const a = Math.atan2(-sy, cy);                              // facade direction angle (rotation.y = -a)
  const app = toW(0, 14);
  ctx.data.landmarks.gateway = { x: A.x, z: A.z, a, n: 'Gateway to the Future', approach: { x: app.x, z: app.z, yaw } };

  const group = new THREE.Group();
  group.name = 'gateway';
  group.position.set(A.x, 0, A.z);
  group.rotation.y = yaw;
  const night = makeNightList();
  const M = new Merger();

  // ---------------- piers
  for (const s of [-1, 1]) addPier(M, s * PIER_X, 0, PIER_W, PIER_H, 1.4);
  for (const s of [-1, 1]) addPier(M, s * OUT_X, OUT_Z, OUT_W, OUT_H, 1.2);
  // seal medallions (front and back of the central piers)
  for (const s of [-1, 1]) for (const zs of [1, -1]) {
    const zf = zs * (PIER_W / 2 - 0.08); // brick face (set back between the corner pilasters)
    M.add('lime', new THREE.TorusGeometry(0.47, 0.035, 6, 40), mat(s * PIER_X, 2.35, zf + zs * 0.03), 1);
    M.add('lime', new THREE.CylinderGeometry(0.44, 0.44, 0.08, 32).rotateX(Math.PI / 2), mat(s * PIER_X, 2.35, zf + zs * 0.04), 1);
    M.add('seal', new THREE.CircleGeometry(0.37, 32).rotateY(zs > 0 ? 0 : Math.PI), mat(s * PIER_X, 2.35, zf + zs * 0.081), 'keep');
  }
  // lanterns: front + back faces of the central piers, outer sides of the outer piers
  const lanterns = [];
  for (const s of [-1, 1]) for (const zs of [1, -1]) {
    lanterns.push(addLantern(M, mat(s * PIER_X, 4.25, zs * (PIER_W / 2 - 0.08), 0, zs > 0 ? 0 : Math.PI, 0)));
  }
  for (const s of [-1, 1]) lanterns.push(addLantern(M, mat(s * (OUT_X + OUT_W / 2 - 0.08), 3.0, OUT_Z, 0, s * Math.PI / 2, 0)));
  // outer piers: framed limestone panel set into the brick on both faces
  for (const s of [-1, 1]) for (const zs of [1, -1]) {
    const zf = OUT_Z + zs * (OUT_W / 2 - 0.08);
    M.box('lime', OUT_W * 0.5, 0.72, 0.05, s * OUT_X, 1.78, zf + zs * 0.025, 0, 2.4);
    for (const y of [1.4, 2.16]) M.box('lime', OUT_W * 0.58, 0.06, 0.08, s * OUT_X, y, zf + zs * 0.04, 0, 2.4);
  }

  // ---------------- black steel arch with lettering on both faces
  const arch = new THREE.ExtrudeGeometry(archShape(), { depth: ARCH_D - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 40 });
  arch.translate(0, 0, -(ARCH_D - 0.04) / 2);
  M.add('steel', arch, null, 1);
  // laser-cut lettering plate on the centre line of the band (the letters are open: sky shows through them)
  M.add('letters', letterStrip(0, true), null, 'keep');
  // hidden LED strip along the front of the inner chord (lights the face of the arch at night)
  M.add('lamp', new THREE.RingGeometry(SLOT_R0 - 0.1, SLOT_R0 - 0.06, 48, 1, Math.PI / 2 - SLOT_PHI - 0.05, 2 * SLOT_PHI + 0.1), mat(0, ARC_CY, ARCH_D / 2 + 0.004), 'keep');
  // bolted base plates and splice plates at the ends of the lettering slot
  const nut = new THREE.CylinderGeometry(0.026, 0.026, 0.035, 6);
  for (const s of [-1, 1]) {
    const bx = s * (ARCH_IN + ARCH_OUT) / 2;
    M.add('steel', new THREE.BoxGeometry(0.62, 0.04, 0.78), mat(bx, 0.02, 0), 1);
    for (const [dx, dz] of [[-0.22, -0.3], [0.22, -0.3], [-0.22, 0.3], [0.22, 0.3], [0, -0.33], [0, 0.33]]) M.add('steel', nut.clone(), mat(bx + dx, 0.057, dz), 1);
    const a = Math.PI / 2 + s * (SLOT_PHI + 0.09), rm = (ARC_R0 + ARC_R1) / 2;
    for (const zs of [1, -1]) {
      const pm = mat(Math.cos(a) * rm, ARC_CY + Math.sin(a) * rm, zs * (ARCH_D / 2 + 0.008), 0, 0, a - Math.PI / 2);
      M.add('steel', new THREE.BoxGeometry(0.24, ARC_R1 - ARC_R0 - 0.06, 0.016), pm, 1);
      for (const [dx, dy] of [[-0.07, -0.25], [0.07, -0.25], [-0.07, 0], [0.07, 0], [-0.07, 0.25], [0.07, 0.25]]) M.add('steel', nut.clone().rotateX(Math.PI / 2), pm.clone().multiply(mat(dx, dy, zs * 0.02)), 1);
    }
  }

  // ---------------- curved seat walls (concave toward the plaza) from the central to the outer piers
  const walls = [];
  for (const s of [-1, 1]) {
    const x0 = PIER_X + PIER_W / 2, x1 = OUT_X - OUT_W / 2, N = 8;
    const P = (t) => ({ x: s * (x0 + (x1 - x0) * t), z: OUT_Z * t - 1.1 * t * (1 - t) });
    for (let i = 0; i < N; i++) {
      const p0 = P(i / N), p1 = P((i + 1) / N), L = Math.hypot(p1.x - p0.x, p1.z - p0.z) + 0.02;
      const ry = Math.atan2(-(p1.z - p0.z), p1.x - p0.x), mx = (p0.x + p1.x) / 2, mz = (p0.z + p1.z) / 2;
      const base = mat(mx, 0, mz, 0, ry, 0);
      M.add('lime', new THREE.BoxGeometry(L, 0.78, 0.55), base.clone().multiply(mat(0, 0.39, 0)), 2.4);
      M.add('lime', new THREE.BoxGeometry(L, 0.12, 0.7), base.clone().multiply(mat(0, 0.84, 0)), 2.4);
      // seat slab in front of the wall
      const fwd = s > 0 ? 1 : -1;  // local +z of the segment points to the plaza for s>0, away for s<0
      M.add('lime', new THREE.BoxGeometry(L, 0.09, 0.42), base.clone().multiply(mat(0, 0.45, fwd * 0.48)), 2.4);
      M.add('lime', new THREE.BoxGeometry(L * 0.3, 0.4, 0.3), base.clone().multiply(mat(0, 0.2, fwd * 0.42)), 2.4);
      walls.push({ x: mx, z: mz, ry, L });
    }
  }

  // ---------------- night ground uplights at the central piers
  for (const s of [-1, 1]) {
    M.add('iron', new THREE.CylinderGeometry(0.14, 0.16, 0.14, 12), mat(s * PIER_X, 0.07, PIER_W / 2 + 0.7), 1);
    M.add('lamp', new THREE.CircleGeometry(0.11, 12).rotateX(-Math.PI / 2), mat(s * PIER_X, 0.145, PIER_W / 2 + 0.7), 'keep');
  }

  // ---------------- plaza: brick pavers to the curbs, concrete curb band, medallion, walk to the Union
  const plazaW = [];
  const pL = toW(-OUT_X - 1.0, -0.6), pR = toW(OUT_X + 1.0, -0.6);
  plazaW.push(pL, { x: pL.x, z: STATE_CURB_Z });
  const ccx = GRANT_CURB_X - CORNER_R, ccz = STATE_CURB_Z - CORNER_R;
  for (let i = 0; i <= 8; i++) { const t = (Math.PI / 2) * (1 - i / 8); plazaW.push({ x: ccx + Math.cos(t) * CORNER_R, z: ccz + Math.sin(t) * CORNER_R }); }
  plazaW.push({ x: GRANT_CURB_X, z: pR.z }, pR);
  const shp = new THREE.Shape();
  plazaW.forEach((p, i) => { const l = toL(p.x, p.z); if (i === 0) shp.moveTo(l.x, -l.z); else shp.lineTo(l.x, -l.z); });
  M.add('paver', new THREE.ShapeGeometry(shp).rotateX(-Math.PI / 2).translate(0, 0.075, 0), null, 0.8 * Math.SQRT2);
  // concrete curb band along the street edges
  const band = [];
  const curbPts = plazaW.slice(1, plazaW.length - 1);
  for (let i = 0; i < curbPts.length - 1; i++) {
    const p0 = toL(curbPts[i].x, curbPts[i].z), p1 = toL(curbPts[i + 1].x, curbPts[i + 1].z);
    const L = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    if (L < 0.05) continue;
    const nx = (p1.z - p0.z) / L, nz = -(p1.x - p0.x) / L;   // inward normal (toward the plaza) for this winding
    band.push(new THREE.PlaneGeometry(L + 0.05, 0.5).rotateX(-Math.PI / 2).applyMatrix4(mat((p0.x + p1.x) / 2 + nx * 0.25, 0.079, (p0.z + p1.z) / 2 + nz * 0.25, 0, Math.atan2(-(p1.z - p0.z), p1.x - p0.x), 0)));
  }
  for (const g of band) M.add('walk', g, null, 1.6);
  M.add('walk', new THREE.PlaneGeometry(4.6, 23).rotateX(-Math.PI / 2), mat(0, 0.08, 0.9 - 11.5), 1.6);
  M.add('walk', new THREE.PlaneGeometry(2 * ARCH_IN + 0.4, 1.8).rotateX(-Math.PI / 2), mat(0, 0.08, 0), 1.6);
  M.add('medal', new THREE.CircleGeometry(MED_R, 72).rotateX(-Math.PI / 2), mat(0, 0.085, MED_Z), 'keep');
  M.add('band', new THREE.RingGeometry(MED_R, MED_R + 0.35, 72).rotateX(-Math.PI / 2), mat(0, 0.084, MED_Z), 1.0);
  M.add('walk', new THREE.RingGeometry(MED_R + 0.35, MED_R + 0.55, 72).rotateX(-Math.PI / 2), mat(0, 0.083, MED_Z), 1.6);
  // limestone benches along both street edges of the plaza, facing the plaza
  const benches = [];
  const bench = (wxp, wzp, ry) => {
    const l = toL(wxp, wzp), bm = mat(l.x, 0, l.z, 0, ry, 0);
    M.add('lime', new THREE.BoxGeometry(2.3, 0.4, 0.5), bm.clone().multiply(mat(0, 0.2, 0)), 2.4);
    M.add('lime', new THREE.BoxGeometry(2.42, 0.08, 0.6), bm.clone().multiply(mat(0, 0.44, 0)), 2.4);
    M.add('lime', new THREE.BoxGeometry(2.36, 0.04, 0.54), bm.clone().multiply(mat(0, 0.385, 0)), 2.4);
    benches.push({ x: l.x, z: l.z, ry });
  };
  { const xs0 = pL.x + 2.0, xs1 = ccx - 1.0; for (const f of [0.3, 0.68]) bench(xs0 + (xs1 - xs0) * f, STATE_CURB_Z - 1.7, -yaw); }
  { const zs0 = pR.z + 2.0, zs1 = ccz - 1.0; for (const f of [0.3, 0.68]) bench(GRANT_CURB_X - 1.7, zs0 + (zs1 - zs0) * f, -Math.PI / 2 - yaw); }

  // ---------------- materials
  const wx = (m, o) => addWeather(m, ctx, o);
  const bk = brickTextures('purdue');
  const letterMap = archTextTex();
  const letters = night.add(new THREE.MeshStandardMaterial({
    map: letterMap, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xffffff, emissive: 0xffe2b0,
    roughness: 0.42, metalness: 0.55,
  }), 0, 0.05);
  const glass = night.add(new THREE.MeshStandardMaterial({ color: 0xf6eedc, emissive: 0xffc772, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 }), 0.15, 3.2);
  const lamp = night.add(new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffe2b0, roughness: 0.3 }), 0, 3.0);
  const mats = {
    brick: wx(new THREE.MeshStandardMaterial({ map: bk.map, bumpMap: bk.bump, bumpScale: 1.1, roughness: 0.88 }), { wet: 0.4 }),
    lime: wx(new THREE.MeshStandardMaterial({ map: limestoneTex(true), bumpMap: noiseBump('lime'), bumpScale: 0.4, roughness: 0.75, color: 0xfffbf2 }), { wet: 0.5 }),
    steel: wx(new THREE.MeshPhysicalMaterial({ color: 0x121315, roughness: 0.42, metalness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3 }), { wet: 0.05, snow: 0.9 }),
    iron: wx(new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5, metalness: 0.7 }), { wet: 0.05, snow: 0.7 }),
    seal: wx(new THREE.MeshStandardMaterial({ map: pierSealTex(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { wet: 0.4, snow: 0 }),
    letters, glass, lamp,
    paver: wx(groundMat(herringboneTex(), { roughness: 0.82, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), { wet: 0.45 }),
    band: wx(groundMat(null, { color: 0x3a3634, roughness: 0.45, polygonOffsetFactor: -4, polygonOffsetUnits: -10 }), { wet: 0.4 }),
    walk: wx(groundMat(concreteTex(), { roughness: 0.85, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), { wet: 0.45 }),
    medal: wx(groundMat(groundSealTex(), { roughness: 0.6, polygonOffsetFactor: -4, polygonOffsetUnits: -12 }), { wet: 0.4 }),
  };
  addPhoto(mats.brick, ctx, 'brick', { tile: 1.8, color: [0.42, 0.15, 0.09] });
  addPhoto(mats.lime, ctx, 'limestone', { tile: 2.4, color: [0.58, 0.52, 0.42] });
  addPhoto(mats.walk, ctx, 'concrete', { tile: 1.6, color: [0.42, 0.4, 0.37], grime: 0, streak: 0 });
  M.build(mats, { group, noCast: ['paver', 'walk', 'medal', 'band', 'seal', 'lamp'] });

  // soft halos around the lanterns at night
  const haloMat = new THREE.MeshBasicMaterial({ map: haloTex(), color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const HM = new Merger();
  const hq = new THREE.Quaternion(), he = new THREE.Euler();
  for (const [i, p] of lanterns.entries()) {
    const ry = i < 4 ? (i % 2 === 0 ? 0 : Math.PI) : (i === 4 ? -Math.PI / 2 : Math.PI / 2);
    hq.setFromEuler(he.set(0, ry, 0));
    const off = new THREE.Vector3(0, 0, 0.2).applyQuaternion(hq);
    HM.add('h', new THREE.PlaneGeometry(1.6, 1.6).applyQuaternion(hq).translate(p.x + off.x, p.y, p.z + off.z), null, 'keep');
  }
  const halo = HM.build({ h: haloMat }, { group, noCast: ['h'], noReceive: ['h'] }).meshes.h;
  halo.renderOrder = 4;

  // ---------------- colliders + label
  const box = (x, z, w, d, ry, y0, y1) => { const p = toW(x, z); ctx.collide.addBox(p.x, p.z, w, d, yaw + ry, y0, y1); };
  for (const s of [-1, 1]) {
    box(s * PIER_X, 0, PIER_W + 0.25, PIER_W + 0.25, 0, 0, 9.4);
    box(s * (ARCH_IN + ARCH_OUT) / 2 - s * 0.03, 0, ARCH_OUT - ARCH_IN + 0.12, ARCH_D + 0.05, 0, 0, 8.5);
    box(s * OUT_X, OUT_Z, OUT_W + 0.25, OUT_W + 0.25, 0, 0, OUT_H);
  }
  for (const w of walls) box(w.x, w.z, w.L, 0.75, w.ry, 0, 0.9);
  for (const bn of benches) box(bn.x, bn.z, 2.42, 0.6, bn.ry, 0, 0.48);
  ctx.labels.add({ name: 'Gateway to the Future', x: A.x, z: A.z, r: 24 });

  function update(dt, env) {
    const n = env?.night ?? ctx.uniforms.uNight.value;
    night.update(n);
    haloMat.opacity = 0.6 * n;
    halo.visible = n > 0.02;
  }
  update(0, ctx.env);
  return { group, update };
}
