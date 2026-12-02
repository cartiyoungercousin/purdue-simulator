// Purdue Memorial Union (1924–) — Collegiate Gothic / Tudor: red brick, heavy Indiana-limestone trim and
// quoins, Tudor-arched leaded windows with drip-mould hoods that glow warmly at night, steep slate
// cross-gabled ranges with coped gable parapets, finials, dormers and chimneys, and the crenellated
// central entrance tower on the west front. Built in world coordinates over the OSM footprint
// (which is axis-aligned, so the ranges are simple rectangles).
import {
  THREE, getMats, Bucket, cleanPoly, orientOut, toLocal, edgesOf, wallsGeo, capGeo, bandGeos, corniceGeos, parapetGeos,
  quoinGeos, merlonGeos, gableRoofGeos, hipRoofGeos, facadeWindows, addWindow, frameM, boxGeo, cylGeo, xform,
  archGlassGeo, archRingGeo, beamGeo, textTex, updateNight, label, rng, traceryGeos, weatherize,
} from './_sharedB.js';

export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const group = new THREE.Group(); group.name = 'Purdue Memorial Union';
  const P = orientOut(cleanPoly(toLocal(lm.p, 0, 0, 0)));
  const b = new Bucket(); const rnd = rng(1924);
  const add = (k, gs) => (Array.isArray(gs) ? gs : [gs]).forEach((g) => b.add(k, g));
  const EAVE = 13.5, PITCH = THREE.MathUtils.degToRad(39), OH = 0.45;

  // ---- tower footprint (west front)
  const T = { x0: 196.3, x1: 206.6, z0: 234.6, z1: 244.8 }; const TH = 32.5;
  const TCX = (T.x0 + T.x1) / 2, TCZ = (T.z0 + T.z1) / 2;
  const nearTower = (e) => e.mid[0] < T.x1 + 1 && e.mid[1] > T.z0 - 2.5 && e.mid[1] < T.z1 + 2.5;

  // secondary entrances: carved Tudor doorways [x, z, nx, nz]
  const DOORS = [[234.6, 200.3, 0, -1], [229.0, 299.2, 0, 1], [258.5, 230.6, 1, 0], [296.9, 281.6, 1, 0]];

  // ---- walls
  add('brick', wallsGeo(P, 0, EAVE));
  add('lime', bandGeos(P, 0.14, 0, 1.2));
  add('lime', bandGeos(P, 0.09, 4.45, 4.7));
  add('lime', bandGeos(P, 0.09, 8.95, 9.2));
  add('limeSmooth', corniceGeos(P, EAVE - 0.5, [[0.08, 0.2], [0.2, 0.14], [0.3, 0.16]]));
  add('roofFlat', capGeo(P, EAVE, true));
  add('lime', quoinGeos(P, 1.2, EAVE - 0.5, { course: 0.5, long: 0.85, short: 0.45, proj: 0.06, minEdge: 3 }));

  facadeWindows(b, P, {
    seed: 11, bay: 3.7, margin: 1.4, minLen: 3.0, glass: 'leaded', trim: 'lime', litRatio: 0.78,
    skip: nearTower,
    skipAt: (px, pz, fl) => fl.y < 3 && DOORS.some(([dx, dz]) => Math.hypot(px - dx, pz - dz) < 2.7),
    floors: [
      { y: 1.55, h: 2.6, w: 1.9, kind: 'tudor', lintel: 'hood', mullions: 1, surround: 0.16 },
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
    add('slate', gr.roof); add('slate', gr.flat); add('limeSmooth', gr.underside);
    const rise = Math.min((W / 2) * Math.tan(pitch), opts.maxRise ?? Infinity); const ry0 = EAVE + rise;
    ridges.push({ x0, z0, x1, z1, alongX, ridgeY: EAVE + gr.rise });
    // gable walls + coped parapets + finials
    gableEnds.forEach((on, i) => {
      if (!on) return;
      const g = gr.gable[i]; add('brick', g);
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
      addWindow(b, m, { x: 0, y: EAVE + 0.6, w: 2.0, h: Math.min(3.2, rise - 1.2), kind: 'pointed', glass: rnd() < 0.7 ? 'leadedLit' : 'leadedDim', trim: 'lime', surround: 0.25, depth: 0.25, lintel: 'none', mullions: 0 });
      b.add('lime', traceryGeos(2.0, Math.min(3.2, rise - 1.2), 0.2, 0.11), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, EAVE + 0.6, 0.02)));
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
  for (const zc of [236, 263]) {
    const hr = hipRoofGeos(227.5, zc, 13, 8, 0, EAVE + 0.9, THREE.MathUtils.degToRad(30), 0.1);
    add('curtainLit', hr.roof);
    b.box('limeSmooth', 227.5, EAVE + 0.45, zc, 13.4, 0.9, 8.4);
  }

  // ---- dormers (stone-faced Tudor gables with leaded windows)
  const dormer = (x, z, nx, nz, pitch = PITCH, sizeW = 2.3) => {
    const m = frameM(x, 0, z, nx, nz);
    const ys = EAVE + (OH + 0.8) * Math.tan(pitch); const y0 = ys - 0.4, y1 = y0 + 2.7; const dep = 2.7 / Math.tan(pitch) + 1.4;
    b.add('slate', xform(boxGeo(sizeW, y1 - y0, dep), 0, (y0 + y1) / 2, -dep / 2), m);
    b.add('lime', xform(boxGeo(sizeW + 0.1, y1 - y0, 0.25), 0, (y0 + y1) / 2, 0.02), m);
    const gr = gableRoofGeos(0, -dep / 2, dep + 0.5, sizeW, Math.PI / 2, y1, THREE.MathUtils.degToRad(50), 0.25);
    gr.roof.forEach((g) => b.add('slate', g, m)); gr.gable.forEach((g) => b.add('lime', g, m));
    const rr = (sizeW / 2) * Math.tan(THREE.MathUtils.degToRad(50));
    b.add('limeSmooth', beamGeo([-sizeW / 2 - 0.15, y1 + 0.1, 0.12], [0, y1 + rr + 0.3, 0.12], 0.35, 0.3), m);
    b.add('limeSmooth', beamGeo([0, y1 + rr + 0.3, 0.12], [sizeW / 2 + 0.15, y1 + 0.1, 0.12], 0.35, 0.3), m);
    b.add('limeSmooth', xform(new THREE.ConeGeometry(0.22, 0.7, 4), 0, y1 + rr + 0.75, 0.12, Math.PI / 4), m);
    addWindow(b, m, { x: 0, y: y0 + 0.45, w: 1.3, h: 1.65, glass: rnd() < 0.7 ? 'leadedLit' : 'leadedDim', trim: 'limeSmooth', surround: 0.12, depth: 0.32, lintel: 'none', mullions: 1, kind: 'tudor' });
  };
  for (const z of [220, 227.5, 252.5, 260, 267.5, 275]) dormer(201.5 + 0.8, z, -1, 0);
  for (const x of [222, 230, 238, 246]) dormer(x, 200.6 + 0.8, 0, -1);
  for (const x of [208, 216, 224, 232, 240, 248]) dormer(x, 299.2 - 0.8, 0, 1);
  for (const z of [226, 241, 256, 271]) dormer(253.5 - 0.8, z, 1, 0);
  for (const x of [262, 270, 278, 286, 292]) dormer(x, 298.6 - 0.8, 0, 1, THREE.MathUtils.degToRad(52), 2.0);

  // ---- chimneys on the ridges
  const chimney = (x, z, ry) => {
    b.box('brick', x, ry - 0.8, z, 1.5, 4.6, 2.6);
    b.box('limeSmooth', x, ry + 1.55, z, 1.8, 0.25, 2.9);
    b.box('brick', x, ry + 1.95, z, 1.3, 0.55, 2.4);
    for (const dz of [-0.75, 0, 0.75]) b.cyl('concrete', x, ry + 2.2, z + dz, 0.17, 0.2, 0.7, 8);
  };
  const ryN = ridges[0].ridgeY;
  chimney(208.75, 230, ryN); chimney(208.75, 268, ryN); chimney(246.25, 238, ryN); chimney(246.25, 262, ryN); chimney(226, 207.8, ryN); chimney(234, 291.6, ryN);

  // ---- the crenellated central tower
  const TP = orientOut([[T.x0, T.z0], [T.x1, T.z0], [T.x1, T.z1], [T.x0, T.z1]]);
  add('brick', wallsGeo(TP, 0, TH - 1.2));
  add('lime', bandGeos(TP, 0.18, 0, 1.4));
  for (const y of [8.7, 20.8, 27.6]) add('lime', bandGeos(TP, 0.14, y, y + 0.35));
  add('limeSmooth', parapetGeos(TP, 0.45, TH - 1.2, TH, 0.15, 0.2));
  add('roofFlat', capGeo(TP, TH - 1.2, true));
  add('limeSmooth', corniceGeos(TP, TH - 1.6, [[0.1, 0.2], [0.25, 0.2]]));
  add('limeSmooth', merlonGeos(TP, TH + 0.2, { w: 0.85, h: 1.0, t: 0.5, sp: 1.7 }));
  // stepped corner buttresses + octagonal corner turrets with pinnacles
  for (const [cx, cz, sx, sz] of [[T.x0, T.z0, -1, -1], [T.x1, T.z0, 1, -1], [T.x1, T.z1, 1, 1], [T.x0, T.z1, -1, 1]]) {
    for (const [d, y0, y1] of [[1.2, 0, 10], [0.85, 10, 20.8], [0.55, 20.8, 27.6]]) {
      b.box('lime', cx + sx * d / 2, (y0 + y1) / 2, cz - sz * 1.0, d, y1 - y0, 1.1);
      b.box('lime', cx - sx * 1.0, (y0 + y1) / 2, cz + sz * d / 2, 1.1, y1 - y0, d);
    }
    b.add('limeSmooth', xform(cylGeo(0.95, 0.95, TH + 2.4 - 27.6, 8), cx, 27.6 + (TH + 2.4 - 27.6) / 2, cz, Math.PI / 8));
    b.add('limeSmooth', xform(cylGeo(1.12, 1.12, 0.3, 8), cx, TH + 2.55, cz, Math.PI / 8));
    b.add('limeSmooth', merlonGeos(orientOut([...Array(8)].map((_, i) => [cx + Math.cos((i * Math.PI) / 4) * 1.05, cz + Math.sin((i * Math.PI) / 4) * 1.05])), TH + 2.7, { w: 0.45, h: 0.6, t: 0.3, sp: 0.8 }));
    b.add('slate', xform(new THREE.ConeGeometry(0.8, 3.2, 8), cx, TH + 4.3, cz, Math.PI / 8));
    b.add('gold', xform(new THREE.SphereGeometry(0.14, 8, 6), cx, TH + 6.0, cz));
  }
  // west face: Tudor-pointed entrance, inscription, great traceried window
  const mW = frameM(T.x0, 0, TCZ, -1, 0);
  b.add('door', archGlassGeo(3.4, 6.0, 'tudor'), mW.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.03)));
  b.add('lime', archRingGeo(3.4, 6.0, 'tudor', 0.5, 0.55), mW);
  b.add('lime', archRingGeo(4.4, 6.5, 'tudor', 0.25, 0.75), mW);
  for (let k = 0; k < 3; k++) b.add('granite', xform(boxGeo(7.0 - k * 0.6, 0.17, 1.5 - k * 0.45), 0, 0.085 + k * 0.17, 0.75 + (1.5 - k * 0.45) / 2 - 0.45 * 0), mW);
  const insc = textTex('pmuInsc', 'PURDUE MEMORIAL UNION', { w: 1024, h: 96, font: 'bold 64px "Times New Roman", serif', color: '#3a3226', bg: '#ddd3bb', spacing: 8 });
  M.pmuInsc = weatherize(ctx, new THREE.MeshStandardMaterial({ map: insc, roughness: 0.8 }), { wash: 0.6 });
  b.add('pmuInsc', xform(new THREE.PlaneGeometry(7.0, 0.66), 0, 7.55, 0.2), mW);
  b.add('limeSmooth', xform(boxGeo(7.6, 1.1, 0.18), 0, 7.55, 0.09), mW);
  addWindow(b, mW, { x: 0, y: 10.2, w: 3.6, h: 9.6, kind: 'pointed', glass: 'leadedLit', trim: 'lime', surround: 0.4, depth: 0.45, lintel: 'none', mullions: 0 });
  b.add('lime', traceryGeos(3.6, 9.6, 0.3, 0.17), mW.clone().multiply(new THREE.Matrix4().makeTranslation(0, 10.2, 0.03)));
  b.add('lime', xform(boxGeo(3.6, 0.22, 0.2), 0, 15.6, 0.1), mW); // transom
  // lanterns flanking the door
  for (const sx of [-1, 1]) {
    b.add('bronze', xform(boxGeo(0.12, 0.12, 0.6), sx * 3.2, 4.3, 0.3), mW);
    b.add('lamp', xform(boxGeo(0.38, 0.6, 0.38), sx * 3.2, 3.85, 0.6), mW);
    b.add('bronze', xform(new THREE.ConeGeometry(0.32, 0.35, 4), sx * 3.2, 4.33, 0.6, Math.PI / 4), mW);
  }
  // belfry: paired pointed louvred openings on all faces + windows on the other faces
  for (const [nx, nz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const px = nx < 0 ? T.x0 : nx > 0 ? T.x1 : TCX, pz = nz < 0 ? T.z0 : nz > 0 ? T.z1 : TCZ;
    const m = frameM(px, 0, pz, nx, nz);
    for (const x of [-1.35, 1.35]) {
      b.add('lantern', xform(archGlassGeo(1.35, 4.6, 'pointed'), x, 22.3, 0.03), m);
      b.add('lime', archRingGeo(1.35, 4.6, 'pointed', 0.22, 0.3), m.clone().multiply(new THREE.Matrix4().makeTranslation(x, 22.3, 0)));
      for (let k = 0; k < 6; k++) b.add('limeSmooth', xform(boxGeo(1.3, 0.06, 0.18), x, 22.7 + k * 0.55, 0.1), m);
    }
    if (nx >= 0) { addWindow(b, m, { x: 0, y: 14.5, w: 1.9, h: 4.2, kind: 'pointed', glass: 'leadedLit', trim: 'lime', surround: 0.25, depth: 0.3, lintel: 'none', mullions: 0 }); b.add('lime', traceryGeos(1.9, 4.2, 0.2, 0.1), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 14.5, 0.02))); }
    // shields above the belfry openings
    b.add('gold', xform(boxGeo(0.9, 1.05, 0.12), 0, 26.9, 0.12), m);
  }

  b.build(group, M, { noCast: ['leadedLit', 'leadedDim', 'curtainLit', 'lamp', 'lantern', 'pmuInsc'] });
  group.updateMatrixWorld(true);

  ctx.collide.addPolygon(lm.p, 0, EAVE + 2);
  ctx.collide.addBox(TCX, TCZ, T.x1 - T.x0, T.z1 - T.z0, 0, 0, TH);
  label(ctx, 'Purdue Memorial Union', lm.x, lm.z, 85);
  return { group, update() { updateNight(ctx); } };
}
