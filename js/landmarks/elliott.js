// Elliott Hall of Music (1940) - 6,000-seat hall in 1930s stripped classicism, matched to Commons photos: a two-
// tier curved front drum (limestone podium ring, set-back brick drum with limestone pilaster strips, low red-tile
// roof) before a very tall plain brick house/stage block with limestone string courses, lower side wings with red
// tile roofs, and limestone frontispieces with tall arched windows and allegorical reliefs on the long sides.
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, edgesOf, wallsGeo, capGeo, bandGeos, parapetGeos,
  facadeWindows, addWindow, frameM, boxGeo, xform, customTex, textTex, updateNight, label, clipHalf, stripAlong, rng, weatherize, offsetPoly, polyFace, corniceGeos, lodify, beamGeo, rectFrameGeo, slabAlong,
} from './_sharedB.js';

// Jon Magnus Jonson's two sets of three heroic allegorical figures - Music, Drama and Oratory - one standing
// robed figure per tall limestone panel. Colour map + matching height map (bump) so they read as carved relief.
function drawReliefs(g, w, h, rnd, bump) {
  const cw = w / 3;
  const C = bump
    ? { bg: '#5a5a5a', rim: '#3a3a3a', fig: '#c8c8c8', fold: '#9a9a9a', hi: '#e6e6e6', sh: '#808080' }
    : { bg: '#d3c9ae', rim: '#a99d80', fig: '#ddd3b9', fold: '#b5aa8d', hi: '#f1ead6', sh: '#a89c7e' };
  g.fillStyle = C.bg; g.fillRect(0, 0, w, h);
  if (!bump) for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,240' : '90,80,60'},${0.07 * rnd()})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  for (let i = 0; i < 3; i++) {
    const x0 = i * cw;
    g.strokeStyle = C.rim; g.lineWidth = 10; g.strokeRect(x0 + 8, 8, cw - 16, h - 16);
    g.save(); g.translate(x0 + cw / 2, 0);
    if (bump) g.filter = 'blur(3px)';
    const robe = () => {
      g.beginPath(); g.moveTo(-34, 96); g.quadraticCurveTo(-50, 110, -46, 150); g.lineTo(-66, 392); g.quadraticCurveTo(0, 404, 66, 392);
      g.lineTo(46, 150); g.quadraticCurveTo(50, 110, 34, 96); g.closePath(); g.fill();
    };
    const limb = (pts, wd) => { g.lineWidth = wd; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let k = 2; k < pts.length; k += 2) g.lineTo(pts[k], pts[k + 1]); g.stroke(); };
    // cast shadow pass (colour map only), then the figure
    for (const pass of bump ? [1] : [0, 1]) {
      const dx = pass ? 0 : 5, col = pass ? C.fig : C.sh;
      g.save(); g.translate(dx, dx); g.fillStyle = col; g.strokeStyle = col;
      g.beginPath(); g.arc(0, 66, 24, 0, Math.PI * 2); g.fill();               // head
      g.fillRect(-10, 86, 20, 16);                                            // neck
      robe();
      if (i === 0) {        // MUSIC: lyre held against the left shoulder, right hand on the strings
        limb([-36, 112, -58, 170, -34, 196], 20); limb([36, 112, 30, 170, -8, 190], 20);
      } else if (i === 1) { // DRAMA: right arm raises a mask overhead, left hand holds a second mask low
        limb([36, 110, 66, 70, 70, 30], 20); limb([-36, 112, -56, 190, -60, 240], 20);
        g.beginPath(); g.ellipse(72, 22, 24, 30, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(-62, 262, 20, 26, 0, 0, Math.PI * 2); g.fill();
      } else {              // ORATORY: right arm outstretched in address, left arm holds a scroll
        limb([36, 110, 84, 120, 112, 96], 20); limb([-36, 112, -48, 190, -30, 230], 20);
        g.fillRect(-46, 214, 34, 58);
      }
      g.restore();
    }
    // drapery folds, highlights and attribute detail
    g.strokeStyle = C.fold; g.lineWidth = 4;
    for (const fx of [-38, -20, -4, 12, 28, 44]) { g.beginPath(); g.moveTo(fx * 0.55, 150); g.quadraticCurveTo(fx * 1.1, 280, fx * 1.35, 392); g.stroke(); }
    g.beginPath(); g.moveTo(-40, 150); g.quadraticCurveTo(0, 176, 42, 150); g.stroke();       // girdle
    g.strokeStyle = C.hi; g.lineWidth = 3;
    g.beginPath(); g.arc(-4, 62, 22, Math.PI * 1.05, Math.PI * 1.6); g.stroke();
    g.beginPath(); g.moveTo(-30, 116); g.lineTo(-40, 380); g.stroke();
    g.strokeStyle = C.fold; g.lineWidth = 5;
    if (i === 0) { g.beginPath(); g.moveTo(-60, 150); g.quadraticCurveTo(-80, 210, -40, 232); g.moveTo(-14, 150); g.quadraticCurveTo(2, 210, -36, 232); g.stroke(); for (let s = 0; s < 4; s++) { g.beginPath(); g.moveTo(-50 + s * 9, 168); g.lineTo(-44 + s * 6, 224); g.stroke(); } }
    if (i === 1) { for (const [mx, my] of [[72, 22], [-62, 262]]) { g.fillStyle = C.fold; g.fillRect(mx - 12, my - 8, 8, 6); g.fillRect(mx + 4, my - 8, 8, 6); g.beginPath(); g.arc(mx, my + 10, 9, 0, Math.PI, i === 1 && my > 100); g.stroke(); } }
    if (i === 2) { g.strokeRect(-46, 214, 34, 58); g.beginPath(); g.moveTo(-46, 226); g.lineTo(-12, 226); g.stroke(); }
    g.filter = 'none';
    g.restore();
  }
}
function reliefTextures() {
  return {
    map: customTex('elliottRelief3', 768, 420, (g, w, h, rnd) => drawReliefs(g, w, h, rnd, false)),
    bump: customTex('elliottRelief3B', 768, 420, (g, w, h, rnd) => drawReliefs(g, w, h, rnd, true), { srgb: false }),
  };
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
  // main (patron) entrance across the middle of the curved front, facing the drop-off loop: bronze-framed glass
  // doors with transoms in deep limestone reveals under the curving entry canopy, and a paved apron
  const XFR = -46;
  const frontE = edgesOf(Pf).filter((e) => e.a[0] < XFR && e.b[0] < XFR && e.len > 2.2);
  facadeWindows(b, Pf, { seed: 3, bay: 2.6, margin: 0.5, minLen: 2.2, glass: 'sash', trim: 'lime', litRatio: 0.7, skip: onClip,
    skipAt: (px, pz, f) => f.y < 2 && px < XFR,
    floors: [{ y: 1.2, h: 1.8, w: 1.1, lintel: 'none', surround: 0.1 }, { y: 5.3, h: 1.4, w: 1.0, lintel: 'none', surround: 0.08 }] });
  {
    const Tm = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
    const CY = 3.6;
    for (const e of frontE) {
      const m = frameM(e.mid[0], 0, e.mid[1], e.n[0], e.n[1]);
      const DW = Math.min(1.9, e.len - 0.6), at = (key, g, x, y, z) => b.add(key, g, m.clone().multiply(Tm(x, y, z)));
      at('storefrontLit', new THREE.PlaneGeometry(DW, 2.5), 0, 1.25, 0.02);
      at('storefrontLit', new THREE.PlaneGeometry(DW, 0.62), 0, 2.95, 0.02);
      at('bronze', rectFrameGeo(DW, 3.3, 0.08, 0.07), 0, 0, 0.02);
      at('bronze', boxGeo(DW, 0.1, 0.09), 0, 2.58, 0.045);
      at('bronze', boxGeo(0.06, 2.45, 0.06), 0, 1.25, 0.05);
      for (const sx of [-1, 1]) {
        at('limeSmooth', boxGeo(0.22, CY, 0.42), sx * (DW / 2 + 0.11), CY / 2, 0.21);
        at('bronze', boxGeo(0.03, 0.9, 0.05), sx * 0.12, 1.1, 0.1);                       // door pulls
      }
      at('limeSmooth', boxGeo(DW + 0.44, CY - 3.3, 0.42), 0, (3.3 + CY) / 2, 0.21);
      at('lamp', boxGeo(0.36, 0.04, 0.36), 0, CY - 0.02, 1.35);                            // canopy downlight
      at('bronze', beamGeo([-e.len / 2 + 0.2, CY + 0.25, 2.2], [-e.len / 2 + 0.2, CY + 2.1, 0.05], 0.05, 0.05), 0, 0, 0);
    }
    // ordered polyline of the entrance sector (edges are consecutive in polygon order, possibly wrapping)
    const n = Pf.length, ids = new Set(frontE.map((e) => e.i));
    const first = frontE.find((e) => !ids.has((e.i - 1 + n) % n)) || frontE[0];
    const chain = first ? [first] : [];
    while (chain.length && chain.length < frontE.length) { const nx = frontE.find((e) => e.i === (chain[chain.length - 1].i + 1) % n); if (!nx) break; chain.push(nx); }
    if (chain.length) {
      const Q = [chain[0].a, ...chain.map((e) => e.b)];
      add('bronze', slabAlong(Q, 2.45, CY, CY + 0.28));                                     // curving canopy
      add('limeSmooth', slabAlong(Q, 2.5, CY + 0.28, CY + 0.34));                           // flashing / cap
      // paved apron in front of the doors
      const O = Q.map((p, i) => {
        const A = Q[Math.max(0, i - 1)], C = Q[Math.min(Q.length - 1, i + 1)], dx = C[0] - A[0], dz = C[1] - A[1], l = Math.hypot(dx, dz) || 1;
        return [p[0] - (dz / l) * 6.5, p[1] + (dx / l) * 6.5];
      });
      for (let i = 0; i < Q.length - 1; i++) add('paving', polyFace([[Q[i][0], 0.03, Q[i][1]], [Q[i + 1][0], 0.03, Q[i + 1][1]], [O[i + 1][0], 0.03, O[i + 1][1]], [O[i][0], 0.03, O[i][1]]], [0, 1, 0]));
    }
  }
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
  const relief = reliefTextures();
  M.elliottRelief = weatherize(ctx, new THREE.MeshStandardMaterial({ map: relief.map, bumpMap: relief.bump, bumpScale: 6, roughness: 0.85 }), { wash: 0.9 });
  const panelGeo = (k) => { // one figure cell of the 3-figure texture (Music, Drama, Oratory)
    const g = new THREE.PlaneGeometry(2.6, 3.2), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i)) / 3);
    return g;
  };
  const txt = textTex('elliottSide', 'ELLIOTT HALL OF MUSIC', { w: 2048, h: 128, font: 'bold 92px "Times New Roman", serif', color: '#3a3226', bg: '#dcd2ba', spacing: 26 });
  M.elliottSideText = weatherize(ctx, new THREE.MeshStandardMaterial({ map: txt, roughness: 0.8 }), { wash: 0.9 });
  const sideZ = (sgn) => { let best = 0; for (const e of edgesOf(Ph)) if (Math.sign(e.n[1]) === sgn && Math.abs(e.n[1]) > 0.95 && e.len > 20) best = e.mid[1]; return best; };
  const entryCol = [];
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
    // the doors stand on the raised main floor (sill 1.15 m): entrance landing + a broad flight of steps
    // between stepped Art Deco cheek walls, so the doors no longer float above the pavement
    {
      const LH = 1.15, LD = 2.3, NS = 6, TR = 0.34, RS = LH / (NS + 1), SW = 15.6;
      const put = (key, w, h, d, x, y, z) => b.add(key, boxGeo(w, h, d), m.clone().multiply(T(x, y, z)));
      put('limeSmooth', SW, LH, LD + 0.1, 0, LH / 2, 0.15 + LD / 2 - 0.05);
      for (let k = 0; k < NS; k++) {
        const top = LH - (k + 1) * RS, z1 = 0.15 + LD + (k + 1) * TR;
        put('limeSmooth', SW, top, z1 - (0.15 + LD), 0, top / 2, (0.15 + LD + z1) / 2);
      }
      const ZE = 0.15 + LD + NS * TR;
      for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
        const z0 = 0.13 + k * (ZE / 3), h = LH + 0.55 - k * 0.45;
        put('lime', 0.6, h, ZE / 3, sx * (SW / 2 + 0.3), h / 2, z0 + ZE / 6);
        put('limeSmooth', 0.7, 0.08, ZE / 3 + 0.04, sx * (SW / 2 + 0.3), h + 0.04, z0 + ZE / 6);
      }
      const toW = (lx, lz) => toWorld([[FCX + sgn * lx, zf + sgn * lz]], ox, oz, a);
      const [cx, cz] = toW(0, 0.15 + LD / 2); entryCol.push([cx, cz, SW, LD + 0.2, LH]);
      for (let k = 0; k < NS; k++) { const [sx2, sz2] = toW(0, 0.15 + LD + (k + 0.5) * TR); entryCol.push([sx2, sz2, SW, TR, LH - (k + 1) * RS]); }
      for (const sx of [-1, 1]) { const [wx, wz] = toW(sx * (SW / 2 + 0.3), ZE / 2); entryCol.push([wx, wz, 0.6, ZE, LH + 0.55]); }
    }
    // fluted pilasters
    for (const x of [-7.8, -2.6, 2.6, 7.8]) { at(boxGeo(0.95, 17.2, 0.3), x, 9.4, 0.15); at(boxGeo(1.15, 0.4, 0.42), x, 18.2, 0.2); }
    // tall arched windows, doors, relief panels
    for (const [pi, x] of [-5.2, 0, 5.2].entries()) {
      addWindow(b, m, { x, y: 4.2, w: 2.7, h: 9.6, kind: 'round', glass: 'curtainGrand', trim: 'limeSmooth', surround: 0.3, depth: 0.32, lintel: 'none', mullions: 2, mullKey: 'bronze' });
      b.add('storefrontLit', xform(new THREE.PlaneGeometry(2.3, 2.9), x, 1.15 + 1.45, 0.03), m);
      b.add('bronze', xform(boxGeo(2.6, 0.16, 0.2), x, 4.0, 0.1), m);
      b.add('bronze', xform(boxGeo(0.12, 2.9, 0.12), x, 2.6, 0.08), m);
      // tall relief panel (one heroic figure) in a projecting limestone frame; viewed from the right side the
      // set reads Music - Drama - Oratory
      b.add('elliottRelief', xform(panelGeo(pi), x, 16.05, 0.03), m);
      at(boxGeo(3.0, 0.22, 0.28), x, 14.34, 0.14); at(boxGeo(3.0, 0.22, 0.28), x, 17.76, 0.14);
      for (const sx of [-1, 1]) at(boxGeo(0.2, 3.2, 0.28), x + sx * 1.4, 16.05, 0.14);
    }
    b.add('elliottSideText', xform(new THREE.PlaneGeometry(FW - 3, 0.95), 0, 18.95, 0.03), m);
    // canopy over the doors
    b.add('bronze', xform(boxGeo(FW - 1.5, 0.22, 2.0), 0, 4.1, 1.0), m);
    for (const x of [-7, -2.6, 2.6, 7]) b.box('lamp', 0, 0, 0, 0.4, 0.05, 0.4, 0, m.clone().multiply(T(x, 3.97, 1.4)));
    // tie rods carrying the cantilevered canopy back to the frontispiece (anchored on the pilasters)
    for (const x of [-7.8, -2.6, 2.6, 7.8]) b.add('bronze', beamGeo([x, 4.2, 1.85], [x, 6.4, 0.3], 0.06, 0.06), m);
    // side exit stairs: exit doors on the raised main floor (sill 1.15) with a landing and a flight of steps
    // running down between Art Deco stepped limestone walls whose tops step down with the stair. Each set spans
    // group-x [xg, xg + 4.5] on the wing wall (frame X runs -x on the -z side, so the origin flips).
    for (const xg of [-19.5, 24.2]) {
      const xs = sgn > 0 ? xg : xg + 4.5;
      const ms = frameM(xs, 0, zw, 0, sgn);
      const XH = [4.25, 3.2, 2.3, 1.5], DH = 1.15, NS = 6, TR = 0.6, RS = DH / (NS + 1);
      for (const wx of [0, 4.5]) for (let k = 0; k < 4; k++) {
        b.add('lime', xform(boxGeo(0.6, XH[k], 1.2), wx, XH[k] / 2, 0.6 + k * 1.2), ms);
        b.add('limeSmooth', xform(boxGeo(0.7, 0.08, 1.22), wx, XH[k] + 0.04, 0.6 + k * 1.2), ms);    // coping
      }
      b.add('limeSmooth', xform(boxGeo(3.9, DH, 1.2), 2.25, DH / 2, 0.6), ms);                         // landing
      for (let k = 0; k < NS; k++) {
        const top = DH - (k + 1) * RS, z1 = 1.2 + (k + 1) * TR;
        b.add('limeSmooth', xform(boxGeo(3.9, top, z1 - 1.2), 2.25, top / 2, (1.2 + z1) / 2), ms);
      }
      // exit doors in a limestone reveal (jambs + head) with a bronze frame, not a panel on the wall
      b.add('door', xform(new THREE.PlaneGeometry(2.2, 2.6), 2.25, DH + 1.3, 0.03), ms);
      b.add('bronze', rectFrameGeo(2.2, 2.6, 0.08, 0.06), ms.clone().multiply(T(2.25, DH, 0.03)));
      for (const sx of [-1, 1]) b.add('limeSmooth', xform(boxGeo(0.26, 2.72, 0.42), 2.25 + sx * 1.23, DH + 1.36, 0.21), ms);
      b.add('limeSmooth', xform(boxGeo(5.2, 0.35, 0.5), 2.25, DH + 2.9, 0.25), ms);
      const toW = (lx, lz) => toWorld([[xs + sgn * lx, zw + sgn * lz]], ox, oz, a);
      for (const wx of [0, 4.5]) { const [cx, cz] = toW(wx, 2.4); entryCol.push([cx, cz, 0.6, 4.8, 2.6]); }
      { const [cx, cz] = toW(2.25, 0.6); entryCol.push([cx, cz, 3.9, 1.2, DH]); }
      for (let k = 0; k < NS; k++) { const [cx, cz] = toW(2.25, 1.2 + (k + 0.5) * TR); entryCol.push([cx, cz, 3.9, TR, DH - (k + 1) * RS]); }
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
  for (const [cx, cz, w, d, h] of entryCol) ctx.collide.addBox(cx, cz, w, d, -a, 0, h);   // side entrance landings + steps
  label(ctx, 'Elliott Hall of Music', lm.x, lm.z, 75);
  void rnd;
  return { group, update() { updateNight(ctx); } };
}
