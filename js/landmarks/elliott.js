// Elliott Hall of Music (1940) — 6,000-seat concert hall in 1930s stripped classicism: red brick with
// limestone banding & pilasters, a curved front lobby with a curving entry canopy (SW), two primary side
// facades with limestone frontispieces (tall arched windows, allegorical relief panels, lettering),
// a big brick fly tower at the stage end (NE, toward Hovde Hall), flat roofs with stepped parapets.
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, edgesOf, wallsGeo, capGeo, bandGeos, parapetGeos,
  facadeWindows, addWindow, frameM, boxGeo, xform, customTex, textTex, updateNight, label, clipHalf, stripAlong, slabAlong, rng, weatherize,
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

  const XF = -22.6, XR = 22.0, HF = 12.5, HH = 18.6, HR = 15.0, HFLY = 28.5;
  const Pf = cleanPoly(clipHalf(P, 'x', XF, false));
  const Ph = cleanPoly(clipHalf(clipHalf(P, 'x', XF, true), 'x', XR, false));
  const Pr = cleanPoly(clipHalf(P, 'x', XR, true));
  const onClip = (e) => (Math.abs(e.a[0] - XF) < 0.05 && Math.abs(e.b[0] - XF) < 0.05) || (Math.abs(e.a[0] - XR) < 0.05 && Math.abs(e.b[0] - XR) < 0.05);

  const mass = (Q, H, key = 'brick') => {
    add(key, wallsGeo(Q, 0, H - 0.9));
    add('limeSmooth', parapetGeos(Q, 0.35, H - 0.9, H, 0.12, 0.14));
    add('roofFlat', capGeo(Q, H - 0.9, true));
    add('lime', bandGeos(Q, 0.12, 0, 1.1));
  };
  mass(Pf, HF); mass(Ph, HH); mass(Pr, HR);
  // stripped-classical limestone bands
  add('lime', bandGeos(Pf, 0.08, HF - 2.2, HF - 1.6));
  add('lime', bandGeos(Ph, 0.08, HF - 0.3, HF + 0.3));
  add('lime', bandGeos(Ph, 0.06, HH - 2.6, HH - 2.3));
  add('lime', bandGeos(Pr, 0.08, HR - 2.4, HR - 2.0));

  // ---- fly tower over the stage (NE end)
  const FT = [[23.5, 18.5], [41.0, 18.5], [41.0, -18.5], [23.5, -18.5]]; // orientOut: area2<0
  const FTo = orientOut(FT);
  add('brick', wallsGeo(FTo, HR - 1, HFLY - 1.2));
  add('limeSmooth', parapetGeos(FTo, 0.4, HFLY - 1.2, HFLY, 0.15, 0.18));
  add('roofFlat', capGeo(FTo, HFLY - 1.2, true));
  add('lime', bandGeos(FTo, 0.1, HFLY - 3.6, HFLY - 3.1));
  for (const e of edgesOf(FTo)) {
    const n = Math.round(e.len / 6);
    for (let k = 0; k <= n; k++) {
      const s = (k / n) * e.len; const m = frameM(e.a[0] + e.d[0] * s + e.n[0] * 0.15, 0, e.a[1] + e.d[1] * s + e.n[1] * 0.15, e.n[0], e.n[1]);
      b.add('lime', xform(boxGeo(k === 0 || k === n ? 1.0 : 0.6, HFLY - 3.6 - HR, 0.3), 0, (HFLY - 3.6 + HR) / 2, 0), m);
    }
    // high louvred openings
    if (e.len > 30) for (const s of [e.len * 0.3, e.len * 0.7]) {
      const m = frameM(e.a[0] + e.d[0] * s, 0, e.a[1] + e.d[1] * s, e.n[0], e.n[1]);
      addWindow(b, m, { x: 0, y: HFLY - 7, w: 2.2, h: 2.4, glass: 'curtainDim', trim: 'lime', lintel: 'flat' });
    }
  }

  // ---- curved front lobby (SW): pilasters, tall arched windows, storefront doors, curving canopy, lettering
  const arcE = edgesOf(Pf).filter((e) => !onClip(e));
  facadeWindows(b, Pf, {
    seed: 3, bay: 3.2, margin: 0.75, minLen: 2.6, glass: 'curtain', trim: 'lime', litRatio: 0.85,
    skip: onClip,
    floors: [{ y: 4.9, h: 5.0, w: 1.55, kind: 'round', lintel: 'none', surround: 0.18, glassKey: 'curtainGrand' }],
  });
  for (const e of arcE) { // limestone pilaster at every arc vertex
    const m = frameM(e.a[0] + e.n[0] * 0.12, 0, e.a[1] + e.n[1] * 0.12, e.n[0], e.n[1]);
    b.add('limeSmooth', xform(boxGeo(0.75, HF - 1.0, 0.36), 0, (HF - 1.0) / 2, 0), m);
    if (e.len > 2.5 && e.a[0] < -30.5 && e.b[0] < -30.5) {
      const mm = frameM(e.mid[0], 0, e.mid[1], e.n[0], e.n[1]);
      b.add('storefrontLit', xform(new THREE.PlaneGeometry(e.len - 0.9, 3.0), 0, 1.6, 0.04), mm);
      b.add('bronze', xform(boxGeo(e.len - 0.8, 0.14, 0.12), 0, 3.15, 0.06), mm);
      b.add('bronze', xform(boxGeo(0.1, 3.0, 0.1), 0, 1.6, 0.07), mm);
    }
  }
  // curving entry canopy along the apse
  // keep polygon order but make it contiguous (rotate so it starts after the gap)
  const idx = Pf.findIndex((p, i) => p[0] < -30.5 && Pf[(i - 1 + Pf.length) % Pf.length][0] >= -30.5);
  const Qc = []; for (let i = 0; i < Pf.length; i++) { const p = Pf[(idx + i) % Pf.length]; if (p[0] < -30.5) Qc.push(p); else if (Qc.length) break; }
  if (Qc.length > 2) {
    add('limeSmooth', slabAlong(Qc, 3.4, 3.55, 4.05));
    add('bronze', slabAlong(Qc.map((p) => p), 3.5, 3.95, 4.15).slice(0, 1));
    // downlights under the canopy
    for (let i = 0; i < Qc.length - 1; i++) {
      const a0 = Qc[i], b0 = Qc[i + 1]; const dx = b0[0] - a0[0], dz = b0[1] - a0[1], l = Math.hypot(dx, dz);
      const nx = -dz / l, nz = dx / l; b.box('lamp', (a0[0] + b0[0]) / 2 + nx * 2.6, 3.5, (a0[1] + b0[1]) / 2 + nz * 2.6, 0.5, 0.06, 0.5);
    }
    // lettering band on the curved parapet above the windows
    const QL = Qc.filter((p) => p[0] < -41);
    const tex = textTex('elliottCurve', 'ELLIOTT HALL OF MUSIC', { w: 2048, h: 96, font: 'bold 70px "Times New Roman", serif', color: '#3d3528', bg: '#d9cfb6', spacing: 22 });
    M.elliottCurveText = weatherize(ctx, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), { wash: 0.6 });
    if (QL.length > 2) b.add('elliottCurveText', stripAlong(QL, HF - 2.15, HF - 1.05, 0.11));
  }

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

  // ---- house & rear: pilaster rhythm and sparse windows
  const inFront = (e) => Math.abs(e.n[1]) > 0.9 && e.mid[0] > FX0 - 3 && e.mid[0] < FX1 + 3;
  for (const [Q2, H] of [[Ph, HH], [Pr, HR]]) {
    for (const e of edgesOf(Q2)) {
      if (onClip(e) || e.len < 6) continue;
      const n = Math.max(1, Math.round(e.len / 5.6));
      for (let k = 1; k < n; k++) {
        const s = (k / n) * e.len, x = e.a[0] + e.d[0] * s, z = e.a[1] + e.d[1] * s;
        if (Q2 === Ph && Math.abs(e.n[1]) > 0.9 && x > FX0 - 2.5 && x < FX1 + 2.5) continue;
        if (Math.abs(e.n[1]) > 0.9 && (Math.abs(x + 20 + 2.25) < 3.6 || Math.abs(x - 28.5 - 2.25) < 3.6)) continue;
        b.add('lime', xform(boxGeo(0.7, H - 2.2, 0.22), 0, 1.1 + (H - 2.2) / 2, 0.11), frameM(x, 0, z, e.n[0], e.n[1]));
      }
    }
  }
  facadeWindows(b, Ph, {
    seed: 9, bay: 5.6, margin: 2.8, minLen: 6, glass: 'sash', trim: 'lime', litRatio: 0.5,
    skip: (e) => onClip(e) || inFront(e),
    floors: [{ y: 13.4, h: 1.6, w: 1.6, lintel: 'flat', kind: 'rect', skipBay: (k) => false }],
  });
  facadeWindows(b, Pr, {
    seed: 4, bay: 4.4, margin: 1.5, minLen: 4, glass: 'sash', trim: 'lime', litRatio: 0.6,
    skip: onClip,
    floors: [{ y: 1.4, h: 1.9, w: 1.15, lintel: 'flat' }, { y: 5.6, h: 1.9, w: 1.15, lintel: 'flat' }, { y: 9.6, h: 1.9, w: 1.15, lintel: 'flat' }],
  });
  // rooftop mechanical & skylight on the auditorium roof
  b.box('metal', 0, HH - 0.9 + 0.9, 0, 8, 1.8, 5);
  b.box('metalDark', -10, HH - 0.9 + 0.6, 12, 3, 1.2, 3);
  b.box('metalDark', 12, HR - 0.9 + 0.7, 23, 4, 1.4, 2.5);

  b.build(group, M, { noCast: ['curtainGrand', 'curtainLit', 'curtainDim', 'sashLit', 'sashDim', 'storefrontLit', 'lamp', 'elliottRelief', 'elliottSideText', 'elliottCurveText'] });
  group.updateMatrixWorld(true);

  ctx.collide.addPolygon(lm.p, 0, HH);
  ctx.collide.addPolygon(toWorld(FT, ox, oz, a), 0, HFLY);
  label(ctx, 'Elliott Hall of Music', lm.x, lm.z, 75);
  void rnd;
  return { group, update() { updateNight(ctx); } };
}
