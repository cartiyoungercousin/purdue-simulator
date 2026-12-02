// Elliott Hall of Music (1940) - 6,000-seat hall in 1930s stripped classicism, matched to Commons photos: a two-
// tier curved front drum (limestone podium ring, set-back brick drum with limestone pilaster strips, low red-tile
// roof) before a very tall plain brick house/stage block with limestone string courses, lower side wings with red
// tile roofs, and limestone frontispieces with tall arched windows and allegorical reliefs on the long sides.
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, edgesOf, wallsGeo, capGeo, bandGeos, parapetGeos,
  facadeWindows, addWindow, frameM, boxGeo, xform, customTex, textTex, updateNight, label, clipHalf, stripAlong, rng, weatherize, offsetPoly, polyFace, corniceGeos, lodify,
} from './_sharedB.js';

function reliefTexture() {
  return customTex('elliottRelief', 512, 256, (g, w, h, rnd) => {
    g.fillStyle = '#d6ccb2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,240' : '90,80,60'},${0.08 * rnd()})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.strokeStyle = '#a99d80'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    // three stylised allegorical figures (music, drama, dance) in low relief: shadow + highlight passes
    const fig = (cx, pose, dx, dy, col) => {
      g.save(); g.translate(cx + dx, dy); g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round';
      g.beginPath(); g.arc(0, 52, 15, 0, Math.PI * 2); g.fill(); // head
      g.beginPath(); g.moveTo(-18, 72); g.lineTo(18, 72); g.lineTo(34, 236); g.lineTo(-34, 236); g.closePath(); g.fill(); // robe
      g.lineWidth = 11;
      if (pose === 0) { g.beginPath(); g.moveTo(-14, 84); g.lineTo(-40, 130); g.lineTo(-10, 140); g.stroke(); g.lineWidth = 6; g.beginPath(); g.moveTo(-46, 104); g.quadraticCurveTo(-60, 150, -30, 170); g.moveTo(-10, 104); g.quadraticCurveTo(4, 150, -26, 170); g.stroke(); } // lyre
      if (pose === 1) { g.beginPath(); g.moveTo(14, 84); g.lineTo(44, 60); g.stroke(); g.beginPath(); g.arc(52, 46, 13, 0, Math.PI * 2); g.fill(); } // mask raised
      if (pose === 2) { g.beginPath(); g.moveTo(-14, 84); g.lineTo(-48, 50); g.moveTo(14, 84); g.lineTo(48, 50); g.stroke(); g.beginPath(); g.moveTo(-34, 236); g.lineTo(-60, 200); g.stroke(); } // dance
      g.restore();
    };
    for (let i = 0; i < 3; i++) {
      const cx = w * (i + 0.5) / 3;
      fig(cx, i, 4, 4, 'rgba(110,98,74,0.55)'); fig(cx, i, -2, -2, 'rgba(250,246,232,0.6)'); fig(cx, i, 0, 0, '#cbbf9f');
    }
  });
}

export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const a = lm.a ?? -0.684, ox = lm.x, oz = lm.z;
  const group = new THREE.Group(); group.name = 'Elliott Hall of Music';
  group.position.set(ox, 0, oz); group.rotation.y = -a;
  const P = orientOut(cleanPoly(toLocal(lm.p, ox, oz, a)));
  const b = new Bucket(); const rnd = rng(23);
  const add = (k, gs) => (Array.isArray(gs) ? gs : [gs]).forEach((g) => b.add(k, g));

  // Matched to Commons photo "Hall of Music, Purdue.JPG": the curved SW end is a two-tier drum - a limestone-
  // based podium ring with a band of small windows, then a set-back brick drum with tall limestone pilaster
  // strips under a low red clay-tile roof - in front of a very tall plain brick block (house + stage) with
  // limestone string courses; lower side wings carry red tile roofs.
  const XF = -22.6, HP = 8.6, HD = 19.2, HB = 28.0, HW = 15.2, ZB = 21.5;
  const Pf = cleanPoly(clipHalf(P, 'x', XF, false));
  const Ph = cleanPoly(clipHalf(P, 'x', XF, true));
  const Pt = cleanPoly(clipHalf(clipHalf(Ph, 'z', -ZB, true), 'z', ZB, false));
  const onClip = (e) => Math.abs(e.a[0] - XF) < 0.05 && Math.abs(e.b[0] - XF) < 0.05;
  const flatMass = (Q, H, key = 'brick') => {
    add(key, wallsGeo(Q, 0, H - 0.9)); add('limeSmooth', parapetGeos(Q, 0.35, H - 0.9, H, 0.12, 0.14)); add('roofFlat', capGeo(Q, H - 0.9, true));
  };
  // podium ring (front): limestone base storey, brick band with small windows, limestone coping
  add('lime', wallsGeo(Pf, 0, 4.2)); add('brick', wallsGeo(Pf, 4.2, HP)); add('roofFlat', capGeo(Pf, HP - 0.05, true));
  add('limeSmooth', corniceGeos(Pf, HP - 0.35, [[0.1, 0.2], [0.2, 0.25]]));
  add('lime', bandGeos(Pf, 0.08, 4.05, 4.35));
  facadeWindows(b, Pf, { seed: 3, bay: 2.6, margin: 0.5, minLen: 2.2, glass: 'sash', trim: 'lime', litRatio: 0.7, skip: onClip,
    floors: [{ y: 1.2, h: 1.8, w: 1.1, lintel: 'none', surround: 0.1 }, { y: 5.3, h: 1.4, w: 1.0, lintel: 'none', surround: 0.08 }] });
  // upper drum: inset 3.2 m, pulled flush to the block at the clip line
  const Pd = cleanPoly(offsetPoly(Pf, -3.2).map(([x, z]) => [x > XF - 3.6 ? XF + 0.3 : x, z]));
  add('brick', wallsGeo(Pd, HP - 0.1, HD)); add('lime', bandGeos(Pd, 0.07, 16.6, 17.0));
  add('limeSmooth', corniceGeos(Pd, HD - 0.45, [[0.12, 0.2], [0.3, 0.25]]));
  const dEdges = edgesOf(Pd).filter((e) => !(Math.abs(e.a[0] - XF - 0.3) < 0.05 && Math.abs(e.b[0] - XF - 0.3) < 0.05));
  for (const e of dEdges) for (let sd = 1.6; sd < e.len - 0.8; sd += 4.4) { // tall limestone pilaster strips + carved capitals
    const m = frameM(e.a[0] + e.d[0] * sd + e.n[0] * 0.12, 0, e.a[1] + e.d[1] * sd + e.n[1] * 0.12, e.n[0], e.n[1]);
    b.add('limeSmooth', xform(boxGeo(0.95, 16.2 - HP, 0.26), 0, (HP + 16.2) / 2, 0), m);
    b.add('limeSmooth', xform(boxGeo(1.15, 0.85, 0.34), 0, 16.0, 0.02), m);
    for (let k = 0; k < 3; k++) b.add('black', xform(boxGeo(0.16, 0.6, 0.04), 1.6 + k * 0.32, 14.6, -0.1), m); // vent slots
  }
  // low red-tile roof over the drum: cone from the drum rim to a point on the block face
  {
    const apex = [XF + 0.3, HD + 3.6, 0]; const R = [...Pd].filter(([x]) => x < XF);
    const ring = Pd.map(([x, z]) => [x, HD, z]);
    for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; if (p[0] > XF && q[0] > XF) continue; add('tile', polyFace([p, q, apex], [0, 1, 0])); }
    void R;
  }
  // tall block (auditorium + stage): plain brick, limestone string courses aligned with the drum, coping
  flatMass(Pt, HB); add('lime', bandGeos(Pt, 0.1, 0, 1.0));
  for (const [y0, y1] of [[HP - 0.4, HP], [16.6, 17.0], [HD - 0.3, HD + 0.1], [HB - 3.0, HB - 2.6]]) add('lime', bandGeos(Pt, 0.08, y0, y1));
  for (const e of edgesOf(Pt)) if (e.len > 12 && !onClip(e)) for (const s of [0.3, 0.5, 0.7]) { // ventilation slot groups high up
    const m = frameM(e.a[0] + e.d[0] * e.len * s, 0, e.a[1] + e.d[1] * e.len * s, e.n[0], e.n[1]);
    for (let k = 0; k < 3; k++) b.add('black', xform(boxGeo(0.22, 1.1, 0.04), -0.4 + k * 0.4, HB - 6.0, 0.02), m);
  }
  // lower side wings (|z| > ZB) with red tile shed roofs falling outward
  for (const sg of [1, -1]) {
    const W = cleanPoly(sg > 0 ? clipHalf(Ph, 'z', ZB, true) : clipHalf(Ph, 'z', -ZB, false));
    if (W.length < 3) continue;
    add('brick', wallsGeo(W, 0, HW)); add('lime', bandGeos(W, 0.12, 0, 1.1)); add('lime', bandGeos(W, 0.08, HP - 0.4, HP)); add('roofFlat', capGeo(W, HW, true));
    add('limeSmooth', corniceGeos(W, HW - 0.4, [[0.1, 0.2], [0.25, 0.2]]));
    const bb = W.reduce((m, [x, z]) => ({ x0: Math.min(m.x0, x), x1: Math.max(m.x1, x), zo: sg > 0 ? Math.max(m.zo, z) : Math.min(m.zo, z) }), { x0: 1e9, x1: -1e9, zo: 0 });
    const zi = sg * ZB, zo = bb.zo + sg * 0.6;
    add('tile', polyFace([[bb.x0 - 0.4, HW + 2.6, zi], [bb.x1 + 0.4, HW + 2.6, zi], [bb.x1 + 0.4, HW - 0.2, zo], [bb.x0 - 0.4, HW - 0.2, zo]], [0, 1, 0]));
    for (const x of [bb.x0 - 0.4, bb.x1 + 0.4]) add('brick', polyFace([[x, HW - 0.2, zi], [x, HW + 2.6, zi], [x, HW - 0.2, zo]], [x < 0 ? -1 : 1, 0, 0]));
  }
  // entrances at the two ends of the curved front (stepped limestone walls, doors, lettering above)
  const tex = textTex('elliottCurve', 'ELLIOTT HALL OF MUSIC', { w: 2048, h: 96, font: 'bold 70px "Times New Roman", serif', color: '#3d3528', bg: '#d9cfb6', spacing: 22 });
  M.elliottCurveText = weatherize(ctx, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), { wash: 0.6 });
  const QL = Pd.filter(([x]) => x < XF - 12);
  if (QL.length > 2) b.add('elliottCurveText', stripAlong(QL, 17.3, 18.4, 0.1));

  // ---- the two primary side facades: limestone frontispieces
  const FX0 = -4, FX1 = 16, FCX = (FX0 + FX1) / 2, FW = FX1 - FX0;
  const relief = reliefTexture();
  M.elliottRelief = weatherize(ctx, new THREE.MeshStandardMaterial({ map: relief, roughness: 0.85 }), { wash: 0.9 });
  const txt = textTex('elliottSide', 'ELLIOTT HALL OF MUSIC', { w: 2048, h: 128, font: 'bold 92px "Times New Roman", serif', color: '#3a3226', bg: '#dcd2ba', spacing: 26 });
  M.elliottSideText = weatherize(ctx, new THREE.MeshStandardMaterial({ map: txt, roughness: 0.8 }), { wash: 0.9 });
  const sideZ = (sgn) => { let best = 0; for (const e of edgesOf(Ph)) if (Math.sign(e.n[1]) === sgn && Math.abs(e.n[1]) > 0.95 && e.len > 20) best = e.mid[1]; return best; };
  for (const sgn of [1, -1]) {
    const zw = sideZ(sgn); const zf = zw + sgn * 0.8;
    const m = frameM(FCX, 0, zf, 0, sgn); // X along wall, Z outward
    const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
    const at = (g, x, y, z) => b.add('limeUplit', g, m.clone().multiply(T(x, y, z)));
    at(boxGeo(FW, 20.0, 1.0), 0, 10.0, -0.5);
    at(boxGeo(FW - 5, 0.9, 1.0), 0, 20.45, -0.5);
    at(boxGeo(FW - 11, 0.8, 1.0), 0, 21.3, -0.5);
    at(boxGeo(FW + 0.3, 0.25, 1.15), 0, 19.9, -0.5);
    b.add('lime', boxGeo(FW + 0.6, 1.0, 1.25), m.clone().multiply(T(0, 0.5, -0.5)));
    // fluted pilasters
    for (const x of [-7.8, -2.6, 2.6, 7.8]) { at(boxGeo(0.95, 17.2, 0.3), x, 9.4, 0.15); at(boxGeo(1.15, 0.4, 0.42), x, 18.2, 0.2); }
    // tall arched windows, doors, relief panels
    for (const x of [-5.2, 0, 5.2]) {
      addWindow(b, m, { x, y: 4.2, w: 2.7, h: 9.6, kind: 'round', glass: 'curtainGrand', trim: 'limeSmooth', surround: 0.3, depth: 0.32, lintel: 'none', mullions: 2, mullKey: 'bronze' });
      b.add('storefrontLit', xform(new THREE.PlaneGeometry(2.3, 2.9), x, 1.15 + 1.45, 0.03), m);
      b.add('bronze', xform(boxGeo(2.6, 0.16, 0.2), x, 4.0, 0.1), m);
      b.add('bronze', xform(boxGeo(0.12, 2.9, 0.12), x, 2.6, 0.08), m);
      b.add('elliottRelief', xform(new THREE.PlaneGeometry(3.6, 1.8 * 1.0 * 1.9 / 1.9), x, 15.9, 0.03), m);
      at(boxGeo(3.9, 0.18, 0.2), x, 14.9, 0.1); at(boxGeo(3.9, 0.18, 0.2), x, 16.9, 0.1);
    }
    b.add('elliottSideText', xform(new THREE.PlaneGeometry(FW - 3, 0.95), 0, 18.95, 0.03), m);
    // canopy over the doors
    b.add('bronze', xform(boxGeo(FW - 1.5, 0.22, 2.0), 0, 4.1, 1.0), m);
    for (const x of [-7, -2.6, 2.6, 7]) b.box('lamp', 0, 0, 0, 0.4, 0.05, 0.4, 0, m.clone().multiply(T(x, 3.97, 1.4)));
    // stepped limestone walls at the side exit stairs
    for (const xs of [-20, 28.5]) {
      const ms = frameM(xs, 0, zw, 0, sgn);
      for (let k = 0; k < 4; k++) b.add('lime', xform(boxGeo(0.6, 3.6 - k * 0.8, 1.2), 0, (3.6 - k * 0.8) / 2, 0.6 + k * 1.2), ms);
      for (let k = 0; k < 4; k++) b.add('lime', xform(boxGeo(0.6, 3.6 - k * 0.8, 1.2), 4.5, (3.6 - k * 0.8) / 2, 0.6 + k * 1.2), ms);
      b.add('door', xform(new THREE.PlaneGeometry(2.4, 2.6), 2.25, 1.3, 0.03), ms);
      b.add('limeSmooth', xform(boxGeo(5.2, 0.35, 0.5), 2.25, 2.9, 0.25), ms);
    }
  }

  facadeWindows(b, Pt, {
    seed: 9, bay: 6.5, margin: 3.0, minLen: 8, glass: 'sash', trim: 'lime', litRatio: 0.5,
    skip: (e) => onClip(e) || Math.abs(e.n[1]) > 0.9,
    floors: [{ y: 22.0, h: 1.8, w: 1.4, lintel: 'flat', kind: 'rect' }],
  });

  const meshes = b.build(group, M, { noCast: ['curtainGrand', 'curtainLit', 'curtainDim', 'sashLit', 'sashDim', 'storefrontLit', 'lamp', 'elliottRelief', 'elliottSideText', 'elliottCurveText'] });
  lodify(group, meshes, ['brick', 'tile', 'roofFlat', 'lime', 'sashLit', 'curtainGrand'], { dist: 240 });
  group.updateMatrixWorld(true);

  ctx.collide.addPolygon(lm.p, 0, HW);
  ctx.collide.addPolygon(toWorld(Pt, ox, oz, a), 0, HB);
  label(ctx, 'Elliott Hall of Music', lm.x, lm.z, 75);
  void rnd;
  return { group, update() { updateNight(ctx); } };
}
