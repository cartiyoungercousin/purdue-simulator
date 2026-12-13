// Purdue Memorial Union - Collegiate Gothic / Tudor, matched to Commons photos: orange-red brick with Indiana
// limestone trim, the 1930s Union tower on the State Street front (full-height limestone frontispiece: round-
// arched entrance with fan tracery, carved panels, mullioned window grid flanked by sculpted figures, round-
// arched upper window; a chamfered crown banded in brick and limestone with carved panels), round-arched
// ground-floor windows, steep slate cross-gabled ranges with coped gables, dormers and chimneys, and the
// Union Club wing to the east. World coordinates over the axis-aligned OSM footprint.
import {
  THREE, getMats, Bucket, cleanPoly, orientOut, toLocal, edgesOf, wallsGeo, capGeo, bandGeos, corniceGeos, parapetGeos,
  quoinGeos, merlonGeos, gableRoofGeos, hipRoofGeos, facadeWindows, addWindow, frameM, boxGeo, cylGeo, xform,
  archGlassGeo, archRingGeo, archShape, latheGeo, beamGeo, textTex, updateNight, label, rng, traceryGeos, weatherize, brickTex, slateTex, lodify, polyFace, PHOTO,
} from './_sharedB.js';

export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const group = new THREE.Group(); group.name = 'Purdue Memorial Union';
  // the footprint's 3.3 m bay at x 247.6-255 is the limestone frontispiece, modelled solid below with a real
  // doorway, so the brick shell stops at the tower face there instead of running across the opening
  const P = orientOut(cleanPoly(toLocal(lm.p, 0, 0, 0).map(([x, z]) => (z > 299.4 && x > 247 && x < 255.5 ? [x, 299.2] : [x, z]))));
  const b = new Bucket(); const rnd = rng(1924);
  const add = (k, gs) => (Array.isArray(gs) ? gs : [gs]).forEach((g) => b.add(k, g));
  const EAVE = 13.5, PITCH = THREE.MathUtils.degToRad(39), OH = 0.45;

  // warmer, redder Purdue brick and darker slate for the Union
  if (!M.pmuBrick) {
    const bt = brickTex('pmu', { base: '#a64a2c', vary: 26, dark: 0.08, seed: 1924, mortar: '#bdb2a0' });
    M.pmuBrick = weatherize(ctx, new THREE.MeshStandardMaterial({ map: bt.map, normalMap: bt.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.88 }), { wash: 0.85, photo: { ...PHOTO.brick, tint: [1.12, 0.95, 0.83] } });
    const st = slateTex('pmu', { base: '#3e4651', vary: 16, seed: 77 });
    M.pmuSlate = weatherize(ctx, new THREE.MeshStandardMaterial({ map: st.map, normalMap: st.normal, roughness: 0.74, metalness: 0.05 }), { photo: { ...PHOTO.slate, tint: [1.9, 2.1, 2.5] } });
  }

  // ---- the Union tower: its frontispiece sits on the footprint's 7.3 m projection at x 247.7-255 on the
  //      south (State St) front, so the tower block is centred on it and its face is the facade line
  const T = { x0: 240.6, x1: 262.1, z0: 279.0, z1: 299.35 }; const TH = 31.5;
  const TCX = (T.x0 + T.x1) / 2 + 0.6, TCZ = (T.z0 + T.z1) / 2;
  const inTowerX = (x) => x > T.x0 - 1.2 && x < T.x1 + 1.2;
  const nearTower = (e) => e.mid[1] > 296 && inTowerX(e.mid[0]);

  // secondary entrances: carved Tudor doorways [x, z, nx, nz]
  const DOORS = [[234.6, 200.3, 0, -1], [258.5, 230.6, 1, 0], [296.9, 281.6, 1, 0]];

  // ---- walls
  add('pmuBrick', wallsGeo(P, 0, EAVE));
  add('lime', bandGeos(P, 0.14, 0, 1.2));
  add('lime', bandGeos(P, 0.09, 4.45, 4.7));
  add('lime', bandGeos(P, 0.09, 8.95, 9.2));
  add('limeSmooth', corniceGeos(P, EAVE - 0.5, [[0.08, 0.2], [0.2, 0.14], [0.3, 0.16]]));
  add('roofFlat', capGeo(P, EAVE, true));
  add('lime', quoinGeos(P, 1.2, EAVE - 0.5, { course: 0.5, long: 0.85, short: 0.45, proj: 0.06, minEdge: 3 }));

  facadeWindows(b, P, {
    seed: 11, bay: 3.7, margin: 1.4, minLen: 3.0, glass: 'leaded', trim: 'lime', litRatio: 0.78,
    skip: nearTower,
    skipAt: (px, pz, fl) => (pz > 296 && inTowerX(px)) || fl.y < 3 && DOORS.some(([dx, dz]) => Math.hypot(px - dx, pz - dz) < 2.7),
    floors: [
      { y: 1.4, h: 3.0, w: 1.9, kind: 'round', lintel: 'none', mullions: 1, surround: 0.2 },
      { y: 5.5, h: 2.6, w: 1.9, kind: 'rect', lintel: 'hood', mullions: 1, surround: 0.14 },
      { y: 9.85, h: 2.2, w: 1.7, kind: 'rect', lintel: 'none', mullions: 1, surround: 0.14 },
    ],
  });

  // ---- carved Tudor doorways: two moulded arch orders, leaded fanlight, oak doors, square hood mould with
  //      carved spandrels and shields, granite steps, iron lanterns either side
  for (const [dx, dz, nx, nz] of DOORS) {
    const m = frameM(dx + nx * 0.17, 0, dz + nz * 0.17, nx, nz);
    const T = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    const w = 2.6, h = 3.9;
    b.add('leadedLit', archGlassGeo(w, h, 'tudor'), T(0, 0, 0.02));
    b.add('door', new THREE.PlaneGeometry(w, 2.95).translate(0, 1.475, 0), T(0, 0, 0.05));
    b.add('wood', boxGeo(w, 0.14, 0.12), T(0, 2.98, 0.06));
    b.add('wood', boxGeo(0.1, 2.95, 0.1), T(0, 1.475, 0.08));
    b.add('lime', archRingGeo(w, h, 'tudor', 0.32, 0.45), m);
    b.add('limeSmooth', archRingGeo(w + 0.64, h + 0.32, 'tudor', 0.22, 0.62), m);
    b.add('limeSmooth', boxGeo(w + 2.2, 0.26, 0.85), T(0, h + 0.75, 0.42));
    for (const sx of [-1, 1]) {
      b.add('limeSmooth', boxGeo(0.26, 1.2, 0.85), T(sx * (w / 2 + 1.0), h + 0.15, 0.42));
      b.add('lime', boxGeo(1.0, 0.95, 0.5), T(sx * (w / 2 + 0.35), h + 0.1, 0.25)); // spandrel panel
      b.add('gold', boxGeo(0.42, 0.5, 0.06), T(sx * (w / 2 + 0.35), h + 0.12, 0.52)); // carved shield
      b.add('limeSmooth', new THREE.TorusGeometry(0.2, 0.05, 4, 12), T(sx * (w / 2 + 0.35), h + 0.12, 0.56));
      // wrought-iron lantern on a bracket
      b.add('metalDark', boxGeo(0.08, 0.08, 0.7), T(sx * (w / 2 + 1.25), 3.3, 0.35));
      b.add('lamp', boxGeo(0.34, 0.55, 0.34), T(sx * (w / 2 + 1.25), 2.95, 0.7));
      b.add('metalDark', xform(new THREE.ConeGeometry(0.3, 0.32, 4), 0, 0, 0, Math.PI / 4), T(sx * (w / 2 + 1.25), 3.38, 0.7));
      b.add('metalDark', boxGeo(0.4, 0.06, 0.4), T(sx * (w / 2 + 1.25), 2.66, 0.7));
    }
    for (let k = 0; k < 2; k++) b.add('granite', boxGeo(w + 1.6 - k * 0.4, 0.16, 1.4 - k * 0.45), T(0, 0.08 + k * 0.16, 0.7 - k * 0.22));
  }

  // ---- slate ranges (cross-gabled)
  const ridges = [];
  const range = (x0, z0, x1, z1, alongX, gableEnds, opts = {}) => {
    const pitch = opts.pitch || PITCH;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; const L = alongX ? x1 - x0 : z1 - z0, W = alongX ? z1 - z0 : x1 - x0;
    const ry = alongX ? 0 : Math.PI / 2;
    const gr = gableRoofGeos(cx, cz, L + 2 * OH, W, ry, EAVE, pitch, OH, opts.maxRise ?? Infinity);
    add('pmuSlate', gr.roof); add('pmuSlate', gr.flat); add('limeSmooth', gr.underside);
    const rise = Math.min((W / 2) * Math.tan(pitch), opts.maxRise ?? Infinity); const ry0 = EAVE + rise;
    ridges.push({ x0, z0, x1, z1, alongX, ridgeY: EAVE + gr.rise });
    // gable walls + coped parapets + finials
    gableEnds.forEach((on, i) => {
      if (!on) return;
      const g = gr.gable[i]; add('pmuBrick', g);
      const e = alongX ? (i === 0 ? x0 : x1) : (i === 0 ? z1 : z0); // gableRoofGeos orders -x' then +x'
      const flatTop = opts.maxRise && (W / 2) * Math.tan(pitch) > opts.maxRise;
      if (flatTop) return;
      const P0 = alongX ? [e, EAVE, z0 - 0.2] : [x0 - 0.2, EAVE, e];
      const P1 = alongX ? [e, ry0 + 0.35, cz] : [cx, ry0 + 0.35, e];
      const P2 = alongX ? [e, EAVE, z1 + 0.2] : [x1 + 0.2, EAVE, e];
      add('limeSmooth', beamGeo([P0[0], P0[1] + 0.3, P0[2]], P1, 0.7, 0.45));
      add('limeSmooth', beamGeo(P1, [P2[0], P2[1] + 0.3, P2[2]], 0.7, 0.45));
      // kneelers & apex finial
      for (const q of [P0, P2]) b.box('limeSmooth', q[0], EAVE + 0.35, q[2], 0.9, 0.7, 0.9);
      b.box('limeSmooth', P1[0], P1[1] + 0.6, P1[2], 0.6, 1.2, 0.6);
      b.add('limeSmooth', xform(new THREE.ConeGeometry(0.42, 1.1, 4), P1[0], P1[1] + 1.75, P1[2], Math.PI / 4));
      // gable window (tracery) high in the gable
      const nx = alongX ? (i === 0 ? -1 : 1) : 0, nz = alongX ? 0 : (i === 0 ? 1 : -1);
      const m = frameM(alongX ? e : cx, 0, alongX ? cz : e, nx, nz);
      addWindow(b, m, { x: 0, y: EAVE + 0.6, w: 2.0, h: Math.min(3.2, rise - 1.2), kind: 'round', glass: rnd() < 0.7 ? 'leadedLit' : 'leadedDim', trim: 'lime', surround: 0.25, depth: 0.25, lintel: 'none', mullions: 2 });
      if (false) b.add('lime', traceryGeos(2.0, Math.min(3.2, rise - 1.2), 0.2, 0.11), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, EAVE + 0.6, 0.02)));
    });
    return gr;
  };
  // N range, S range (full length, visible gables), W & E ranges (gables buried in the N/S roofs)
  range(200.9, 200.6, 253.5, 215.0, true, [true, true]);
  range(201.2, 284.0, 258.6, 299.2, true, [true, true]);
  range(201.5, 207.8, 216.0, 291.6, false, [false, false]);
  range(239.0, 207.8, 253.5, 291.6, false, [false, false]);
  // SE wing (Union Club): clipped-mansard ranges
  range(255.4, 274.0, 296.9, 298.6, true, [false, true], { pitch: THREE.MathUtils.degToRad(52), maxRise: 6.0 });
  range(271.2, 261.5, 296.9, 286.0, false, [true, false], { pitch: THREE.MathUtils.degToRad(52), maxRise: 6.0 });
  // great-hall skylights over the flat centre
  for (const zc of [236, 251]) {
    const hr = hipRoofGeos(227.5, zc, 13, 8, 0, EAVE + 0.9, THREE.MathUtils.degToRad(30), 0.1);
    add('curtainLit', hr.roof);
    b.box('limeSmooth', 227.5, EAVE + 0.45, zc, 13.4, 0.9, 8.4);
  }

  // ---- dormers (stone-faced Tudor gables with leaded windows)
  const dormer = (x, z, nx, nz, pitch = PITCH, sizeW = 2.3) => {
    const m = frameM(x, 0, z, nx, nz);
    const ys = EAVE + (OH + 0.8) * Math.tan(pitch); const y0 = ys - 0.4, y1 = y0 + 2.7; const dep = 2.7 / Math.tan(pitch) + 1.4;
    b.add('pmuSlate', xform(boxGeo(sizeW, y1 - y0, dep), 0, (y0 + y1) / 2, -dep / 2), m);
    b.add('lime', xform(boxGeo(sizeW + 0.1, y1 - y0, 0.25), 0, (y0 + y1) / 2, 0.02), m);
    const gr = gableRoofGeos(0, -dep / 2, dep + 0.5, sizeW, Math.PI / 2, y1, THREE.MathUtils.degToRad(50), 0.25);
    gr.roof.forEach((g) => b.add('pmuSlate', g, m)); gr.gable.forEach((g) => b.add('lime', g, m));
    const rr = (sizeW / 2) * Math.tan(THREE.MathUtils.degToRad(50));
    b.add('limeSmooth', beamGeo([-sizeW / 2 - 0.15, y1 + 0.1, 0.12], [0, y1 + rr + 0.3, 0.12], 0.35, 0.3), m);
    b.add('limeSmooth', beamGeo([0, y1 + rr + 0.3, 0.12], [sizeW / 2 + 0.15, y1 + 0.1, 0.12], 0.35, 0.3), m);
    b.add('limeSmooth', xform(new THREE.ConeGeometry(0.22, 0.7, 4), 0, y1 + rr + 0.75, 0.12, Math.PI / 4), m);
    addWindow(b, m, { x: 0, y: y0 + 0.45, w: 1.3, h: 1.65, glass: rnd() < 0.7 ? 'leadedLit' : 'leadedDim', trim: 'limeSmooth', surround: 0.12, depth: 0.32, lintel: 'none', mullions: 1, kind: 'tudor' });
  };
  for (const z of [222, 260, 274]) dormer(201.5 + 0.8, z, -1, 0);
  for (const x of [224, 236, 246]) dormer(x, 200.6 + 0.8, 0, -1);
  for (const x of [210, 222, 232]) dormer(x, 299.2 - 0.8, 0, 1);
  for (const z of [228, 248, 268]) dormer(253.5 - 0.8, z, 1, 0);
  for (const x of [270, 281, 291]) dormer(x, 298.6 - 0.8, 0, 1, THREE.MathUtils.degToRad(52), 2.0);

  // ---- chimneys on the ridges
  const chimney = (x, z, ry) => {
    b.box('pmuBrick', x, ry - 0.8, z, 1.5, 4.6, 2.6);
    b.box('limeSmooth', x, ry + 1.55, z, 1.8, 0.25, 2.9);
    b.box('pmuBrick', x, ry + 1.95, z, 1.3, 0.55, 2.4);
    for (const dz of [-0.75, 0, 0.75]) b.cyl('concrete', x, ry + 2.2, z + dz, 0.17, 0.2, 0.7, 8);
  };
  const ryN = ridges[0].ridgeY;
  chimney(208.75, 230, ryN); chimney(208.75, 268, ryN); chimney(246.25, 238, ryN); chimney(246.25, 262, ryN); chimney(226, 207.8, ryN); chimney(230, 291.6, ryN);

  // ---- the Union tower
  const T2 = (m, x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
  const TP = orientOut([[T.x0, T.z0], [T.x1, T.z0], [T.x1, T.z1], [T.x0, T.z1]]);
  const TB = 25.2, ch = 1.5; // banded crown starts at TB, corners chamfered
  const CP = orientOut([[T.x0 + ch, T.z0], [T.x1 - ch, T.z0], [T.x1, T.z0 + ch], [T.x1, T.z1 - ch], [T.x1 - ch, T.z1], [T.x0 + ch, T.z1], [T.x0, T.z1 - ch], [T.x0, T.z0 + ch]]);
  add('pmuBrick', wallsGeo(TP, 0, TB));
  add('lime', bandGeos(TP, 0.14, 0, 1.0));
  add('lime', bandGeos(TP, 0.1, EAVE + 0.4, EAVE + 0.75));
  add('lime', bandGeos(TP, 0.16, TB - 0.45, TB));
  add('lime', capGeo(TP, TB, true));
  add('pmuBrick', wallsGeo(CP, TB, TH + 1.1));
  for (let y = TB + 0.5; y < TH - 0.4; y += 1.1) add('lime', bandGeos(CP, 0.04, y, y + 0.4)); // brick / limestone banding
  add('limeSmooth', corniceGeos(CP, TH - 0.2, [[0.08, 0.2], [0.24, 0.22]]));
  add('limeSmooth', parapetGeos(CP, 0.45, TH + 1.1, TH + 1.35, 0.14, 0.18));
  add('roofFlat', capGeo(CP, TH + 0.6, true));
  // vertical stone strips, carved panels and pendant drops in the crown, on all four faces
  for (const e of edgesOf(CP)) {
    if (e.len < 5) continue; const n = Math.max(2, Math.round(e.len / 3.4));
    for (let k = 0; k <= n; k++) {
      const sx = 0.5 + (k * (e.len - 1)) / n; const m = frameM(e.a[0] + e.d[0] * sx, 0, e.a[1] + e.d[1] * sx, e.n[0], e.n[1]);
      b.add('lime', boxGeo(0.62, TH + 0.9 - (TB - 1.6), 0.14), T2(m, 0, (TH + 0.9 + TB - 1.6) / 2, 0.07));
      b.add('limeSmooth', boxGeo(0.95, 0.9, 0.26), T2(m, 0, TH - 1.0, 0.13));
      b.add('limeSmooth', boxGeo(0.5, 0.8, 0.22), T2(m, 0, TB - 2.0, 0.11));
    }
  }
  // crest gablet at the top centre of the front
  {
    const m = frameM(TCX, 0, T.z1, 0, 1); const w = 3.2, y0 = TH + 1.3;
    b.add('limeSmooth', polyFace([[TCX - w / 2, y0, T.z1 + 0.05], [TCX + w / 2, y0, T.z1 + 0.05], [TCX, y0 + 1.5, T.z1 + 0.05]], [0, 0, 1]));
    b.add('limeSmooth', boxGeo(w, 0.3, 0.5), T2(m, 0, y0 + 0.15, -0.2));
    b.add('limeSmooth', boxGeo(0.4, 0.8, 0.4), T2(m, 0, y0 + 1.7, -0.1));
  }
  // limestone frontispiece on the State St face
  {
    const FW = 7.6, FD = 3.45, FH = 17.6, z1 = T.z1 + FD; const m = frameM(TCX, 0, z1, 0, 1); // on the footprint's projecting bay
    const ew = 4.3, eh = 6.3, es = eh - ew / 2;   // door opening (round head)
    const OW = ew + 0.7, OH2 = eh + 0.35;          // outer order of the reveal
    const SLAB = 0.5, REC = 1.05;                  // front slab thickness, door set-back
    // front slab with the arched opening cut through it (its extruded hole walls are the outer reveal), then the
    // core of the bay behind it, set back so the opening reads as a deep doorway
    {
      const s = new THREE.Shape(); s.moveTo(-FW / 2, 0); s.lineTo(FW / 2, 0); s.lineTo(FW / 2, FH); s.lineTo(-FW / 2, FH); s.lineTo(-FW / 2, 0);
      s.holes.push(archShape(OW, OH2, 'round'));
      b.add('lime', new THREE.ExtrudeGeometry(s, { depth: SLAB, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -SLAB), m);
      const s2 = new THREE.Shape(); s2.moveTo(-FW / 2, 0); s2.lineTo(FW / 2, 0); s2.lineTo(FW / 2, FH); s2.lineTo(-FW / 2, FH); s2.lineTo(-FW / 2, 0);
      s2.holes.push(archShape(ew, eh, 'round'));
      b.add('lime', new THREE.ExtrudeGeometry(s2, { depth: REC - SLAB, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -REC), m);
      const core = FD + 0.2 - REC;
      b.add('lime', boxGeo(FW, FH, core), T2(m, 0, FH / 2, -REC - core / 2));
      // roll moulding on the arris of the inner order and a hood mould over the outer one
      b.add('limeSmooth', archRingGeo(ew, eh, 'round', 0.12, 0.14, 14), T2(m, 0, 0, -SLAB - 0.02));
      b.add('limeSmooth', archRingGeo(OW, OH2, 'round', 0.32, 0.16, 14), T2(m, 0, 0, 0));
      for (const sx of [-1, 1]) b.add('limeSmooth', boxGeo(0.6, 0.3, 0.2), T2(m, sx * (OW / 2 + 0.16), OH2 - OW / 2 - 0.15, 0.1)); // label stops
      // recess floor + granite threshold
      b.add('granite', boxGeo(OW, 0.16, REC), T2(m, 0, 0.08, -REC / 2));
    }
    for (const sx of [-1, 1]) b.add('limeSmooth', boxGeo(0.7, FH + 0.4, FD + 0.5), T2(m, sx * (FW / 2 + 0.1), (FH + 0.4) / 2, -(FD + 0.5) / 2 + 0.15));
    // leaded fanlight with radiating tracery + double oak doors, all set back in the reveal
    const zd = -REC;
    b.add('leadedLit', archGlassGeo(ew, eh, 'round'), T2(m, 0, 0, zd + 0.02));
    b.add('limeSmooth', boxGeo(ew, 0.22, 0.2), T2(m, 0, es + 0.02, zd + 0.1)); // transom
    for (let k = 1; k < 6; k++) { const t = (k / 6) * Math.PI; b.add('limeSmooth', boxGeo(0.08, ew / 2 - 0.15, 0.1), T2(m, Math.cos(t) * (ew / 4), es + Math.sin(t) * (ew / 4), zd + 0.06).multiply(new THREE.Matrix4().makeRotationZ(t - Math.PI / 2))); }
    b.add('limeSmooth', new THREE.TorusGeometry(0.42, 0.07, 5, 16, Math.PI), T2(m, 0, es + 0.1, zd + 0.07));
    {
      const dw = ew / 2, dh = es - 0.1;
      for (const sx of [-1, 1]) {
        const cx = sx * dw / 2;
        b.add('door', new THREE.PlaneGeometry(dw - 0.04, dh).translate(cx, dh / 2, 0), T2(m, 0, 0, zd + 0.04));
        // stiles, rails and raised panels
        for (const ex of [-1, 1]) b.add('wood', boxGeo(0.16, dh, 0.08), T2(m, cx + ex * (dw / 2 - 0.1), dh / 2, zd + 0.08));
        for (const y of [0.15, dh * 0.42, dh * 0.72, dh - 0.1]) b.add('wood', boxGeo(dw - 0.2, 0.16, 0.08), T2(m, cx, y, zd + 0.08));
        for (const [y0, y1] of [[0.25, dh * 0.42 - 0.1], [dh * 0.42 + 0.1, dh * 0.72 - 0.1], [dh * 0.72 + 0.1, dh - 0.2]]) b.add('wood', boxGeo(dw - 0.56, y1 - y0, 0.05), T2(m, cx, (y0 + y1) / 2, zd + 0.07));
        // bronze pull handle near the meeting stiles
        b.add('gold', boxGeo(0.04, 0.55, 0.04), T2(m, sx * 0.16, 1.15, zd + 0.18));
        for (const y of [0.9, 1.4]) b.add('gold', boxGeo(0.04, 0.04, 0.1), T2(m, sx * 0.16, y, zd + 0.13));
      }
    }
    // carved band between the doorway and the window: framed panel of flutes (rails, end blocks, flutes between)
    for (const y of [7.0, 9.6]) b.add('limeSmooth', boxGeo(6.0, 0.22, 0.24), T2(m, 0, y, 0.12));
    for (const sx of [-1, 1]) b.add('limeSmooth', boxGeo(0.3, 2.82, 0.24), T2(m, sx * 2.85, 8.3, 0.12));
    for (let k = -4; k <= 4; k++) b.add('limeSmooth', boxGeo(0.22, 2.38, 0.14), T2(m, k * 0.6, 8.3, 0.07));
    addWindow(b, m, { x: 0, y: 10.0, w: 4.6, h: 5.6, glass: 'leadedLit', trim: 'limeSmooth', surround: 0.2, depth: 0.3, lintel: 'none', mullions: 4, mullKey: 'limeSmooth' });
    for (const y of [11.9, 13.8]) b.add('limeSmooth', boxGeo(4.6, 0.14, 0.14), T2(m, 0, y, 0.07));
    // sculpted figures either side of the window: corbel, robed figure (lathe), canopy with a crocketed pinnacle
    const robe = latheGeo([[0.001, 0], [0.4, 0], [0.42, 0.12], [0.36, 0.7], [0.3, 1.15], [0.31, 1.5], [0.34, 1.78], [0.3, 1.95], [0.12, 2.05], [0.1, 2.14], [0.001, 2.16]], 12);
    for (const sx of [-1, 1]) {
      const x = sx * 3.0;
      b.add('limeSmooth', boxGeo(1.1, 0.3, 0.8), T2(m, x, 10.05, 0.4));
      for (const [w, h, d, y] of [[0.85, 0.22, 0.6, 9.79], [0.6, 0.2, 0.42, 9.58], [0.36, 0.22, 0.26, 9.37]]) b.add('limeSmooth', boxGeo(w, h, d), T2(m, x, y, d / 2)); // stepped corbel
      b.add('limeSmooth', xform(robe.clone(), 0, 0, 0, 0, 0, 0, 1, 1, 0.72), T2(m, x, 10.2, 0.42));
      b.add('limeSmooth', xform(new THREE.SphereGeometry(0.17, 10, 8), 0, 2.34, 0), T2(m, x, 10.2, 0.44));
      b.add('limeSmooth', xform(new THREE.CapsuleGeometry(0.08, 0.62, 2, 6), sx * -0.04, 1.42, 0.2, 0, 0, sx * 1.3), T2(m, x, 10.2, 0.42)); // forearm across the robe
      b.add('limeSmooth', boxGeo(0.34, 0.44, 0.08), T2(m, x - sx * 0.05, 11.55, 0.73)); // book / shield held at the chest
      b.add('limeSmooth', boxGeo(1.2, 0.3, 0.85), T2(m, x, 13.15, 0.42)); // canopy
      for (const ex of [-1, 1]) b.add('limeSmooth', boxGeo(0.12, 0.6, 0.12), T2(m, x + ex * 0.5, 13.6, 0.78));
      b.add('limeSmooth', xform(new THREE.ConeGeometry(0.32, 1.1, 4, 1, false, Math.PI / 4), 0, 0, 0), T2(m, x, 13.85, 0.42));
      b.add('limeSmooth', boxGeo(0.08, 1.2, 0.08), T2(m, x, 14.55, 0.42)); // finial
    }
    for (let k = -3; k <= 3; k++) b.add('limeSmooth', boxGeo(0.42, 0.9, 0.24), T2(m, k * 0.95, 16.3, 0.12));
    b.add('limeSmooth', boxGeo(FW + 0.5, 0.35, 0.4), T2(m, 0, FH - 0.2, 0.1));
    // round-arched upper window set in the brick, fan tracery in the head
    const mw = frameM(TCX, 0, T.z1, 0, 1); const ww = 7.4, wh = 6.6, wy = 17.95, wr = ww / 2, wys = wy + wh - wr;
    addWindow(b, mw, { x: 0, y: wy, w: ww, h: wh, kind: 'round', glass: 'leadedLit', trim: 'lime', surround: 0.5, depth: 0.45, lintel: 'none', mullions: 4, mullKey: 'limeSmooth', frame: false });
    b.add('limeSmooth', boxGeo(ww, 0.16, 0.2), T2(mw, 0, wys - 0.9, 0.1));
    for (let k = 1; k < 8; k++) { const t = (k / 8) * Math.PI; b.add('limeSmooth', boxGeo(0.1, wr - 0.6, 0.14), T2(mw, Math.cos(t) * (wr / 2 + 0.3), wys + Math.sin(t) * (wr / 2 + 0.3), 0.08).multiply(new THREE.Matrix4().makeRotationZ(t - Math.PI / 2))); }
    b.add('limeSmooth', new THREE.TorusGeometry(wr * 0.42, 0.1, 4, 18, Math.PI), T2(mw, 0, wys, 0.1));
    // granite steps out to the footprint projection
    for (let k = 0; k < 4; k++) b.add('granite', boxGeo(FW + 2.6 - k * 0.3, 0.16, 3.2 - k * 0.7), T2(m, 0, 0.08 + k * 0.16, 1.6 - k * 0.35));
    // cast-iron lamp standards on limestone pedestals: flared base, shaft with collars, a crossarm carrying three
    // globes on fitter cups (centre one raised on the shaft), each globe capped
    for (const sx of [-1, 1]) {
      const x = sx * (FW / 2 + 1.45), L = (g, y) => b.add('black', g, T2(m, x, y, 2.3));
      b.add('limeSmooth', boxGeo(1.1, 1.2, 1.1), T2(m, x, 0.6, 2.3));
      b.add('limeSmooth', boxGeo(1.25, 0.14, 1.25), T2(m, x, 1.25, 2.3));
      L(cylGeo(0.12, 0.2, 0.55, 12), 1.6);            // flared base
      L(cylGeo(0.07, 0.09, 2.6, 10), 3.15);           // shaft 1.85 .. 4.45
      for (const y of [1.95, 3.0]) L(new THREE.TorusGeometry(0.1, 0.035, 5, 12).rotateX(Math.PI / 2), y);
      L(cylGeo(0.06, 0.06, 0.5, 8), 4.6);             // centre stem up to the top fitter
      L(boxGeo(1.0, 0.07, 0.07), 4.3);                // crossarm
      for (const ex of [-1, 1]) { L(xform(new THREE.TorusGeometry(0.12, 0.025, 4, 10, Math.PI), ex * 0.33, 0, 0, 0, 0, ex > 0 ? 0 : Math.PI), 4.42); L(xform(cylGeo(0.035, 0.035, 0.2, 6), ex * 0.47, 0, 0), 4.4); }
      for (const [dx, y0] of [[0, 4.85], [-0.47, 4.5], [0.47, 4.5]]) {
        L(xform(cylGeo(0.1, 0.06, 0.12, 10), dx, 0, 0), y0 + 0.06);           // fitter cup
        b.add('lamp', xform(new THREE.SphereGeometry(0.2, 12, 9), x + dx, y0 + 0.31, 2.3), m);
        L(xform(cylGeo(0.04, 0.07, 0.06, 8), dx, 0, 0), y0 + 0.54);          // cap
      }
    }
  }

  const meshes = b.build(group, M, { noCast: ['leadedLit', 'leadedDim', 'curtainLit', 'lamp'] });
  lodify(group, meshes, ['pmuBrick', 'pmuSlate', 'roofFlat', 'leadedLit', 'leadedDim'], { dist: 250, center: [lm.x, lm.z] });
  group.updateMatrixWorld(true);

  ctx.collide.addPolygon(lm.p, 0, EAVE + 2);
  ctx.collide.addBox(TCX, TCZ, T.x1 - T.x0, T.z1 - T.z0, 0, 0, TH);
  ctx.collide.addBox(TCX, T.z1 + 1.8, 8.4, 3.6, 0, 0, 17.6);
  label(ctx, 'Purdue Memorial Union', lm.x, lm.z, 85);
  return { group, update() { updateNight(ctx); } };
}
