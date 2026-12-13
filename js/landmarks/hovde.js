// Hovde Hall of Administration - neoclassical red brick, 4 storeys, rusticated limestone ground floor, a
// monumental limestone portico of six Corinthian columns + plain pediment facing the Purdue Mall (NE) above a
// broad flight of steps, and a low red clay-tile hipped roof (matched to Commons photos). Footprint-fitted.
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, edgesOf, wallsGeo, capGeo, corniceGeos, bandGeos,
  quoinGeos, hipRoofGeos, gableRoofGeos, facadeWindows, addWindow, frameM, boxGeo, cylGeo, latheGeo, xform,
  archGlassGeo, updateNight, label, polyFace, beamGeo, lodify, rectFrameGeo,
} from './_sharedB.js';

// extrude a side profile [[z,y],...] (CCW in z-y) between x0..x1
function profilePrism(prof, x0, x1) {
  const out = [];
  const L = prof.map(([z, y]) => [x0, y, z]), R = prof.map(([z, y]) => [x1, y, z]);
  out.push(polyFace(L, [-1, 0, 0]), polyFace(R, [1, 0, 0]));
  for (let i = 0; i < prof.length; i++) {
    const j = (i + 1) % prof.length; const [z0, y0] = prof[i], [z1, y1] = prof[j];
    const n = [0, z1 - z0, -(y1 - y0)]; // perpendicular in z-y plane (outward for CCW-in-(z,y) when viewed from +x)
    const mz = (z0 + z1) / 2, my = (y0 + y1) / 2; const cz = prof.reduce((s, p) => s + p[0], 0) / prof.length, cy = prof.reduce((s, p) => s + p[1], 0) / prof.length;
    const sgn = (n[1] * (my - cy) + n[2] * (mz - cz)) >= 0 ? 1 : -1;
    out.push(polyFace([[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]], [0, n[1] * sgn, n[2] * sgn]));
  }
  return out;
}

// ---- Corinthian capital (column-local: axis at x=z=0, capital from y0 (astragal top) to the abacus top y0+1.1)
const capBellR = (t) => 0.46 + 0.13 * Math.pow(Math.max(0, Math.min(1, t)), 1.5); // bell radius, t = 0..1 up the bell
/** One acanthus leaf as a thin two-sided shell hugging the bell, with a raised midrib, lobed edge and a curled tip. */
function leafGeo(theta, y0, h, w, curl, NU = 4, NV = 6) {
  const pos = [], idx = [], uv = [];
  const rows = NV + 1, cols = NU + 1;
  for (const side of [0, 1]) {
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const t = j / NV, u = (i / NU) * 2 - 1;
      const wp = (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (1 - Math.pow(t, 5)) + 0.06;
      let y = y0 + h * (t < 0.78 ? t : 0.78 + (t - 0.78) * 0.45);
      const k = t > 0.6 ? Math.pow((t - 0.6) / 0.4, 2) : 0;
      y -= k * 0.06;
      // upper-ring leaves sit just behind the lower ring where they overlap
      const behind = h > 0.5 ? 0.035 * (1 - Math.min(1, t / 0.6)) : 0;
      let r = capBellR((y - y0) / 0.9) + 0.015 - behind + k * curl + 0.03 * (1 - Math.abs(u)) + 0.012 * Math.cos(u * Math.PI * 2.5);
      if (side) r -= 0.03;
      const a = theta + (u * wp * w) / r;
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
      uv.push(1.3 + theta * 0.4 + u * wp * w, 1.2 + y - y0);   // metre UVs (UV 0,0 lands on a dark joint)
    }
    const o = side * rows * cols;
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const p = o + j * cols + i, q = p + cols;
      if (side) idx.push(p, q, p + 1, p + 1, q, q + 1); else idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function corinthianCapital(y0) {
  const out = [];
  // bell (necking ring + flaring bell hidden behind the leaves)
  out.push(latheGeo([[0.5, y0 - 0.06], [0.52, y0 - 0.02], [0.47, y0], [capBellR(0), y0 + 0.01], [capBellR(0.5), y0 + 0.45], [capBellR(1), y0 + 0.9], [0, y0 + 0.9]], 20));
  // two rings of eight acanthus leaves, the upper ring staggered between the lower
  for (let k = 0; k < 8; k++) {
    out.push(leafGeo((k / 8) * Math.PI * 2, y0, 0.4, 0.2, 0.1));
    out.push(leafGeo(((k + 0.5) / 8) * Math.PI * 2, y0 + 0.02, 0.72, 0.19, 0.12));
  }
  // corner volutes: stalk rising from the leaves, then a scroll under each abacus corner
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a);
    out.push(beamGeo([sa * 0.56, y0 + 0.55, ca * 0.56], [sa * 0.78, y0 + 0.86, ca * 0.78], 0.09, 0.07));
    const sc = new THREE.TorusGeometry(0.085, 0.035, 6, 12, Math.PI * 1.6);
    sc.rotateZ(Math.PI * 0.2); sc.rotateY(a + Math.PI / 2);
    out.push(sc.translate(sa * 0.8, y0 + 0.8, ca * 0.8));
    // central helices (small inner scrolls) on each face
    const fa = a + Math.PI / 4, fs = Math.sin(fa), fc = Math.cos(fa);
    out.push(new THREE.TorusGeometry(0.05, 0.022, 5, 10, Math.PI * 1.5).rotateY(fa + Math.PI / 2).translate(fs * 0.6, y0 + 0.8, fc * 0.6));
  }
  // concave-sided abacus with chamfered corners and a fleuron on each face
  const A = 0.76, C = 0.1, D = 0.11, sh = new THREE.Shape();
  sh.moveTo(A - C, -A);
  sh.lineTo(A, -A + C); sh.quadraticCurveTo(A - D * 2, 0, A, A - C);
  sh.lineTo(A - C, A); sh.quadraticCurveTo(0, A - D * 2, -A + C, A);
  sh.lineTo(-A, A - C); sh.quadraticCurveTo(-A + D * 2, 0, -A, -A + C);
  sh.lineTo(-A + C, -A); sh.quadraticCurveTo(0, -A + D * 2, A - C, -A);
  for (const [d, y, s] of [[0.1, y0 + 0.9, 0.97], [0.1, y0 + 1.0, 1.0]]) {
    const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2);
    g.scale(s, 1, s); out.push(g.translate(0, y, 0));
  }
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    out.push(new THREE.SphereGeometry(0.075, 8, 5).scale(1, 1, 0.55).rotateY(a).translate(Math.sin(a) * 0.68, y0 + 0.96, Math.cos(a) * 0.68));
  }
  return out;
}


export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const a = lm.a ?? -2.264, ox = lm.x, oz = lm.z;
  const group = new THREE.Group(); group.name = 'Hovde Hall';
  group.position.set(ox, 0, oz); group.rotation.y = -a;
  const P = orientOut(cleanPoly(toLocal(lm.p, ox, oz, a)));
  const b = new Bucket();
  const add = (k, gs) => (Array.isArray(gs) ? gs : [gs]).forEach((g) => b.add(k, g));

  const Y1 = 3.75, YB = 10.85, YC = 14.0;
  // ---- main mass: rusticated limestone ground floor, brick above
  add('lime', wallsGeo(P, 0, Y1));
  add('brick', wallsGeo(P, Y1, YC));
  add('lime', bandGeos(P, 0.14, 0, 0.85)); // water table
  for (let y = 0.95; y < Y1 - 0.4; y += 0.52) add('limeSmooth', bandGeos(P, 0.045, y, y + 0.44)); // rustication
  add('lime', corniceGeos(P, Y1, [[0.08, 0.1], [0.16, 0.14], [0.1, 0.06]])); // string course
  add('lime', bandGeos(P, 0.07, YB, YB + 0.2)); // sill belt of the attic storey
  add('limeSmooth', corniceGeos(P, YC, [[0.06, 0.28], [0.14, 0.12], [0.24, 0.1], [0.46, 0.2], [0.56, 0.1]]));
  add('roofFlat', capGeo(P, YC + 0.8, true));
  add('lime', quoinGeos(P, Y1 + 0.2, YC, { course: 0.6, long: 1.0, short: 0.55, proj: 0.06 }));
  // dentil course under the cornice
  for (const e of edgesOf(P)) {
    if (e.len < 1.2) continue; const n = Math.floor(e.len / 0.32);
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * (e.len / n);
      b.add('limeSmooth', boxGeo(0.14, 0.18, 0.18), frameM(e.a[0] + e.d[0] * s + e.n[0] * 0.13, YC + 0.38, e.a[1] + e.d[1] * s + e.n[1] * 0.13, e.n[0], e.n[1]));
    }
  }

  // ---- portico projection (local z 9.8..13.8, x -8..6.9) faces the Mall at +z
  const PX0 = -8.0, PX1 = 6.9, PZ = 13.8, PCX = (PX0 + PX1) / 2, PW = PX1 - PX0;
  const isPortico = (e) => e.mid[1] > 9.5 && e.mid[0] > PX0 - 0.6 && e.mid[0] < PX1 + 0.6;
  b.box('limeSmooth', PCX, YC / 2, PZ + 0.03, PW + 0.12, YC, 0.08);
  b.box('limeSmooth', PX0 - 0.03, YC / 2, 11.8, 0.08, YC, 4.0);
  b.box('limeSmooth', PX1 + 0.03, YC / 2, 11.8, 0.08, YC, 4.0);

  // ---- windows. Ground-floor windows sit on the face of the rusticated courses (frame pushed out 5 cm) so the
  // projecting rustication bands stop at the window surround instead of striping across the glass.
  let gseed = 5;
  const gl = () => ((gseed = (gseed * 16807) % 2147483647) / 2147483647) < 0.68;
  const RUST = new THREE.Matrix4().makeTranslation(0, 0, 0.05);
  facadeWindows(b, P, {
    seed: 17, bay: 3.3, margin: 1.7, minLen: 3.2, glass: 'sash', trim: 'lime',
    skip: isPortico,
    perBay: (bb, m) => addWindow(bb, m.clone().multiply(RUST), { x: 0, y: 1.15, h: 1.95, w: 1.25, lintel: 'key', trim: 'limeSmooth', glass: gl() ? 'sashLit' : 'sashDim' }),
    floors: [
      { y: 4.55, h: 2.6, w: 1.42, lintel: 'key' },
      { y: 8.0, h: 2.45, w: 1.42, lintel: 'flat' },
      { y: 11.45, h: 1.75, w: 1.3, lintel: 'none', surround: 0.12 },
    ],
  });

  // ---- portico: stylobate, steps, cheek walls, Ionic columns, entablature, pediment
  const SZ0 = PZ, SZ1 = 17.6, SY = 2.4, SX0 = PX0 - 1.5, SX1 = PX1 + 1.5;
  b.box('granite', PCX, SY / 2, (SZ0 + SZ1) / 2, SX1 - SX0, SY, SZ1 - SZ0);
  const NSTEP = 15, TREAD = 0.36, RISE = SY / (NSTEP + 1);
  for (let k = 0; k < NSTEP; k++) {
    const top = SY - (k + 1) * RISE, z1 = SZ1 + (k + 1) * TREAD;
    b.box('granite', PCX, top / 2, (SZ1 + z1) / 2, SX1 - SX0, top, z1 - SZ1);
  }
  const ZEND = SZ1 + NSTEP * TREAD;
  for (const sx of [-1, 1]) for (const dz of [9, 12.5]) {
    const px = PCX + sx * 3.4, pz = ZEND + dz;
    b.box('limeSmooth', px, 0.55, pz, 1.0, 1.1, 1.0);
    b.add('limeSmooth', xform(new THREE.SphereGeometry(0.46, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), px, 1.1, pz));
    b.box('lime', px + sx * 6.2, 0.4, pz, 11.4, 0.8, 0.5);
  }
  // painted handrails down the monumental steps (posts + sloped rail + level returns)
  for (const hx of [PCX - 1.7, PCX + 1.7, SX0 + 0.35, SX1 - 0.35]) {
    const top = [hx, SY + 0.95, SZ1 - 0.6], bot = [hx, RISE + 0.95, ZEND - 0.25];
    b.add('white', beamGeo([hx, SY + 0.95, SZ1 - 1.4], top, 0.07, 0.07));
    b.add('white', beamGeo(top, bot, 0.07, 0.07));
    b.add('white', beamGeo(bot, [hx, RISE + 0.95, ZEND + 0.5], 0.07, 0.07));
    for (let k = 0; k <= NSTEP; k += 3) {
      const z = SZ1 + k * TREAD + TREAD * 0.5, y0 = Math.max(0, SY - (k + 1) * RISE);
      b.add('white', xform(cylGeo(0.03, 0.03, 0.95, 6), hx, y0 + 0.475, Math.min(z, ZEND - 0.25)));
    }
    b.add('white', xform(cylGeo(0.03, 0.03, 0.95, 6), hx, SY + 0.475, SZ1 - 1.4));
  }
  for (const x of [SX0 - 0.55, SX1 + 0.55]) {
    add('lime', profilePrism([[SZ0, 0], [ZEND + 0.3, 0], [ZEND + 0.3, 1.1], [SZ1 + 0.4, SY + 0.95], [SZ0, SY + 0.95]], x - 0.55, x + 0.55));
    b.box('limeSmooth', x, 1.25, ZEND, 1.3, 2.5, 1.3);
    b.box('limeSmooth', x, 2.55, ZEND, 1.45, 0.15, 1.45);
    // bronze lamp standard: moulded foot, tapering post with collar, square lantern (glass between corner
    // posts, base and top bands), pyramidal cap with finial - all parts touching
    b.add('bronze', xform(latheGeo([[0.22, 0], [0.22, 0.06], [0.16, 0.1], [0.12, 0.24], [0.09, 0.3], [0.0, 0.3]], 12), x, 2.62, ZEND));
    b.cyl('bronze', x, 2.9, ZEND, 0.06, 0.085, 1.85, 10);
    b.add('bronze', xform(latheGeo([[0.075, 0], [0.11, 0.05], [0.11, 0.1], [0.16, 0.2], [0.24, 0.24], [0.0, 0.24]], 12), x, 4.72, ZEND));
    const LY0 = 4.96, LH = 0.72, LW = 0.4;
    b.box('lamp', x, LY0 + LH / 2, ZEND, LW - 0.04, LH - 0.04, LW - 0.04);
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) b.box('bronze', x + cx * LW / 2, LY0 + LH / 2, ZEND + cz * LW / 2, 0.05, LH, 0.05);
    b.box('bronze', x, LY0 + 0.03, ZEND, LW + 0.08, 0.06, LW + 0.08);
    b.box('bronze', x, LY0 + LH - 0.03, ZEND, LW + 0.1, 0.06, LW + 0.1);
    b.add('bronze', xform(cylGeo(0.02, (LW + 0.16) * Math.SQRT1_2, 0.3, 4), x, LY0 + LH + 0.15, ZEND, Math.PI / 4));
    b.add('bronze', xform(new THREE.SphereGeometry(0.05, 8, 6), x, LY0 + LH + 0.33, ZEND));
  }
  // Ionic columns
  const colZ = 16.25, colH = 10.0, NC = 6, colSp = (PW - 2.0) / (NC - 1);
  // Attic base (torus / scotia / torus), shaft with entasis, astragal; Corinthian capital ~1.1 m (one diameter)
  // so the abacus meets the architrave soffit exactly (column-local 9.8 = ET).
  const shaft = [[0.7, 0], [0.7, 0.12], [0.62, 0.18], [0.57, 0.27], [0.64, 0.35], [0.66, 0.4], [0.54, 0.48], [0.54, 0.62], [0.535, 3.0], [0.51, 6.0], [0.47, 8.55], [0.51, 8.58], [0.51, 8.66], [0.46, 8.7], [0, 8.7]];
  const CAP0 = 8.7;
  const colXs = [];
  for (let i = 0; i < NC; i++) {
    const x = PX0 + 1.0 + i * colSp; colXs.push(x);
    b.box('limeUplit', x, SY + 0.12, colZ, 1.45, 0.24, 1.45);
    b.add('limeUplit', xform(latheGeo(shaft, 24), x, SY + 0.24, colZ));
    b.add('limeUplit', corinthianCapital(CAP0).map((g) => xform(g, x, SY + 0.24, colZ)));
  }
  const ET = SY + colH + 0.04; // entablature bottom (12.44)
  const EX0 = PX0 - 0.45, EX1 = PX1 + 0.45, EW = EX1 - EX0, EZ0 = PZ, EZ1 = colZ + 0.72;
  b.box('limeSmooth', PCX, ET + 0.34, (EZ0 + EZ1) / 2, EW, 0.68, EZ1 - EZ0); // architrave
  b.box('limeSmooth', PCX, ET + 0.71, EZ1 - 0.02, EW + 0.06, 0.06, 0.12);
  b.box('lime', PCX, ET + 1.08, (EZ0 + EZ1 - 0.1) / 2, EW - 0.1, 0.72, EZ1 - EZ0 - 0.1); // frieze
  for (const [d, h, y] of [[0.16, 0.12, 1.44], [0.3, 0.14, 1.56], [0.48, 0.2, 1.7]]) b.box('limeSmooth', PCX, ET + y + h / 2, (EZ0 + EZ1 + d) / 2, EW + 2 * d, h, EZ1 - EZ0 + d);
  const EC = ET + 1.9; // top of horizontal cornice
  for (let k = 0; k < Math.floor(EW / 0.34); k++) b.box('limeSmooth', EX0 + 0.17 + k * 0.34, ET + 1.5, EZ1 + 0.1, 0.15, 0.17, 0.2);
  // pediment + portico roof
  const pitch = THREE.MathUtils.degToRad(17);
  const pr = gableRoofGeos(PCX, 13.0, 8.9, EW + 0.4, Math.PI / 2, EC, pitch, 0.5);
  add('tile', pr.roof); add('limeSmooth', pr.gable); add('limeSmooth', pr.underside);
  // raking cornices
  const halfW = (EW + 0.4) / 2 + 0.5, rise = halfW * Math.tan(pitch), rl = Math.hypot(halfW, rise);
  for (const sx of [-1, 1]) {
    b.add('limeSmooth', boxGeo(rl + 0.2, 0.42, 0.6), (() => { const m = new THREE.Matrix4(); m.makeRotationZ(-sx * pitch); m.setPosition(PCX + sx * halfW / 2, EC + rise / 2 + 0.12, EZ1 + 0.28); return m; })());
  }
  // acroterion
  b.box('limeSmooth', PCX, EC + rise + 0.45, EZ1 + 0.2, 0.7, 0.6, 0.4);
  // portico ceiling (coffered soffit) between entablature and wall
  b.box('limeSmooth', PCX, ET - 0.05, (PZ + EZ1) / 2, EW, 0.1, EZ1 - PZ);
  // ceiling beams over each column back to the wall + a wall beam -> a row of deep coffers between the columns
  const CB = ET - 0.1, CBD = 0.42;
  const CZ1 = colZ - 0.78;                                                               // just behind the abaci
  for (const x of colXs) b.box('limeSmooth', x, CB - CBD / 2, (PZ + CZ1) / 2, 0.75, CBD, CZ1 - PZ);
  b.box('limeSmooth', PCX, CB - CBD / 2, CZ1 - 0.15, EW - 0.6, CBD, 0.3);               // beam behind the colonnade
  for (let i = 0; i < NC - 1; i++) {                                                     // rosette in each coffer
    b.add('limeSmooth', xform(new THREE.SphereGeometry(0.16, 10, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), (colXs[i] + colXs[i + 1]) / 2, CB, (PZ + 0.07 + CZ1 - 0.3) / 2));
  }

  // entrance wall behind the colonnade (doors + tall windows)
  const fm = frameM(0, 0, PZ + 0.07, 0, 1);
  for (let i = 0; i < NC - 1; i++) {
    const x = (colXs[i] + colXs[i + 1]) / 2;
    if (i >= 1 && i <= 3) {
      // doorway set deep in a stone surround: 0.6 m jambs + transom, round-arched fanlight with a keystone,
      // paired doors in a bronze frame with meeting stile, push bars and a bronze threshold
      const T = (gx, gy, gz) => fm.clone().multiply(new THREE.Matrix4().makeTranslation(gx, gy, gz));
      const DW = 1.7, DH = 3.0, JD = 0.6;
      b.add('door', xform(new THREE.PlaneGeometry(DW, DH), x, SY + DH / 2, 0.03), fm);
      b.add('bronze', rectFrameGeo(DW, DH, 0.09, 0.07), T(x, SY, 0.03));
      b.add('bronze', boxGeo(0.07, DH - 0.1, 0.06), T(x, SY + DH / 2, 0.06));
      for (const sx of [-1, 1]) {
        b.add('bronze', boxGeo(0.56, 0.05, 0.05), T(x + sx * 0.42, SY + 1.05, 0.14));
        for (const ex of [0.16, 0.66]) b.add('bronze', boxGeo(0.04, 0.04, 0.1), T(x + sx * ex, SY + 1.05, 0.09));
        b.add('limeSmooth', boxGeo(0.34, DH + 0.15, JD), T(x + sx * (DW / 2 + 0.17), SY + (DH + 0.15) / 2, JD / 2));
      }
      b.add('bronze', boxGeo(DW, 0.04, JD - 0.05), T(x, SY + 0.02, (JD - 0.05) / 2));
      b.add('limeSmooth', boxGeo(DW + 0.68 + 0.1, 0.3, JD + 0.04), T(x, SY + DH + 0.15, (JD + 0.04) / 2));
      addWindow(b, fm, { x, y: SY + DH + 0.3, w: DW, h: 1.1, kind: 'round', glass: 'sashLit', trim: 'limeSmooth', sill: false, lintel: 'none', surround: 0.26, depth: JD });
      b.add('limeSmooth', boxGeo(0.34, 0.5, JD + 0.06), T(x, SY + DH + 0.3 + 1.1 + 0.12, (JD + 0.06) / 2));
    } else {
      addWindow(b, fm, { x, y: SY + 0.9, w: 1.45, h: 2.6, glass: 'sashLit', trim: 'limeSmooth', lintel: 'key' });
    }
    addWindow(b, fm, { x, y: 7.6, w: 1.5, h: 2.9, glass: i % 2 ? 'sashDim' : 'sashLit', trim: 'limeSmooth', lintel: 'flat', kind: 'rect' });
    addWindow(b, fm, { x, y: 11.4, w: 1.3, h: 0.8, glass: 'sashDim', trim: 'limeSmooth', lintel: 'none', sill: false, surround: 0.1 });
  }

  // ---- main hipped roof: low-pitched red clay barrel tile with a deep boxed eave (no cupola / dormers in reality)
  const RZ0 = -10.8, RZ1 = 10.2, RX0 = -35.4, RX1 = 34.8;
  const roofY = YC + 0.8, rp = THREE.MathUtils.degToRad(21);
  const hr = hipRoofGeos((RX0 + RX1) / 2, (RZ0 + RZ1) / 2, RX1 - RX0, RZ1 - RZ0, 0, roofY, rp, 1.0);
  add('tile', hr.roof); add('limeSmooth', hr.soffit);
  const ridgeY = roofY + hr.rise;
  const [r1, r2] = hr.ridge; b.box('tile', (r1[0] + r2[0]) / 2, ridgeY + 0.1, r1[2], Math.abs(r2[0] - r1[0]) + 0.4, 0.26, 0.42);
  b.add('limeSmooth', bandGeos([[RX0 - 1.0, RZ0 - 1.0], [RX0 - 1.0, RZ1 + 1.0], [RX1 + 1.0, RZ1 + 1.0], [RX1 + 1.0, RZ0 - 1.0]], 0.02, roofY - 0.22, roofY + 0.02));

  const meshes = b.build(group, M, { noCast: ['sashLit', 'sashDim', 'lamp'] });
  lodify(group, meshes, ['brick', 'lime', 'tile', 'sashLit', 'sashDim', 'limeUplit'], { dist: 240 });
  group.updateMatrixWorld(true);

  // ---- colliders & label (world space)
  ctx.collide.addPolygon(lm.p, 0, YC + 1);
  const W = (x, z) => toWorld([[x, z]], ox, oz, a);
  {
    const [cx, cz] = W(PCX, (SZ0 + SZ1) / 2); ctx.collide.addBox(cx, cz, SX1 - SX0, SZ1 - SZ0, -a, 0, SY);
    for (let k = 0; k < NSTEP; k++) {
      const top = SY - (k + 1) * RISE, z0 = SZ1 + k * TREAD, z1 = z0 + TREAD;
      const [sx, sz] = W(PCX, (z0 + z1) / 2); ctx.collide.addBox(sx, sz, SX1 - SX0, TREAD, -a, 0, top);
    }
    for (const x of colXs) { const [cx2, cz2] = W(x, colZ); ctx.collide.addCircle(cx2, cz2, 0.6, SY, SY + colH); }
    for (const x of [SX0 - 0.55, SX1 + 0.55]) { const [cx3, cz3] = W(x, (SZ0 + ZEND) / 2); ctx.collide.addBox(cx3, cz3, 1.2, ZEND - SZ0 + 0.6, -a, 0, 3.4); }
  }
  label(ctx, 'Hovde Hall', lm.x, lm.z, 70);

  return { group, update() { updateNight(ctx); } };
}
