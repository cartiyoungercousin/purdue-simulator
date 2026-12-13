// Mackey Arena - matched to Commons photos: round arena (2011 renovation) wrapped by a two-storey brick concourse
// with limestone bands, slender windows and lettered entrances; above it the brick drum with wide limestone
// pilasters and slit-window groups, a cream eave band lit gold at night, and a very shallow copper-tan standing-
// seam dome, fitted to the OSM footprint (radius sampled per angle).
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, frameM, boxGeo, xform, geoFrom, customTex,
  nightMat, updateNight, label, rayToPoly, polyFace, wallsGeo, bandGeos, parapetGeos, capGeo, facadeWindows, cylGeo, weatherize, lodify, rectFrameGeo,
  rng, pointInPoly,
} from './_sharedB.js';

export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const ox = lm.x, oz = lm.z;
  const group = new THREE.Group(); group.name = 'Mackey Arena'; group.position.set(ox, 0, oz);
  const P = orientOut(cleanPoly(toLocal(lm.p, ox, oz, 0)));
  const b = new Bucket();
  const add = (k, gs) => b.add(k, gs);

  // ---- radius per angle (smoothed) — the footprint is a slightly irregular ellipse
  const N = 96; const R0 = [];
  for (let i = 0; i < N; i++) { const r = rayToPoly(P, 0, 0, (i / N) * Math.PI * 2); R0.push(Number.isFinite(r) ? r : 46); }
  const R = R0.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += R0[(i + k + N) % N]; return s / 7; });
  const rAt = (th) => { const f = (((th / (Math.PI * 2)) % 1) + 1) % 1 * N; const i = Math.floor(f), t = f - i; return R[i % N] * (1 - t) + R[(i + 1) % N] * t; };
  const ringPts = (dr, n = N) => [...Array(n)].map((_, i) => { const th = (i / n) * Math.PI * 2; const r = rAt(th) + dr; return [Math.cos(th) * r, Math.sin(th) * r]; });

  // generic vertical wall following ring(dr) between y0..y1 (outward normals), u in metres
  const wall = (dr, y0, y1) => {
    const Q = ringPts(dr); const pos = [], nor = [], uv = []; let u = 0;
    for (let i = 0; i < N; i++) {
      const a = Q[i], c = Q[(i + 1) % N]; const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); let nx = -dz / l, nz = dx / l;
      const out = nx * (a[0] + c[0]) + nz * (a[1] + c[1]) > 0; // normal must point away from the centre
      const A0 = [a[0], y0, a[1]], B0 = [c[0], y0, c[1]], B1 = [c[0], y1, c[1]], A1 = [a[0], y1, a[1]];
      const vs = out ? [[A0, u, y0], [B0, u + l, y0], [B1, u + l, y1], [A0, u, y0], [B1, u + l, y1], [A1, u, y1]] : [[A0, u, y0], [B1, u + l, y1], [B0, u + l, y0], [A0, u, y0], [A1, u, y1], [B1, u + l, y1]];
      if (!out) { nx = -nx; nz = -nz; }
      for (const [p, uu, vv] of vs) { pos.push(...p); nor.push(nx, 0, nz); uv.push(uu, vv); }
      u += l;
    }
    return geoFrom(pos, nor, uv);
  };
  const annulus = (dr0, dr1, y, up = true) => {
    const A = ringPts(dr0), B = ringPts(dr1); const out = [];
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; out.push(polyFace([[A[i][0], y, A[i][1]], [A[j][0], y, A[j][1]], [B[j][0], y, B[j][1]], [B[i][0], y, B[i][1]]], [0, up ? 1 : -1, 0])); }
    return out;
  };

  // Matched to Commons photos ("Mackey Arena Purdue University 2016 01/02"): since the 2011 renovation the round
  // arena is wrapped by a two-storey brick concourse (limestone bands, tall slender windows, entrances with bronze
  // lettering on limestone), above which the brick drum rises with wide limestone pilasters and groups of slit
  // windows, under a cream eave band and a very shallow copper-tan standing-seam dome.
  // The concourse is the OSM building that wraps this footprint (generic, h 20.5 in OSM, far too tall): it is
  // modelled here at its real height. It should be tagged lm:'mackey' in preprocess so the generic one is skipped.
  const ring = [];
  for (const bd of ctx.data?.buildings || []) {
    if (!bd.p || bd.p === lm.p || (bd.lm && bd.lm !== 'mackey')) continue;
    const Q = toLocal(bd.p, ox, oz, 0);
    if (Q.filter(([x, z]) => Math.hypot(x, z) < 50).length >= 4) ring.push({ Q: orientOut(cleanPoly(Q)), flat: bd.p });
  }
  const outerHit = (th) => { // farthest crossing of the concourse polygons along a ray (within 75 m) + that wall's frame
    let best = null; const dx = Math.cos(th), dz = Math.sin(th);
    for (const { Q } of ring) for (let i = 0; i < Q.length; i++) {
      const a = Q[i], c = Q[(i + 1) % Q.length], ex = c[0] - a[0], ez = c[1] - a[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
      const t = (a[0] * ez - a[1] * ex) / den, u = (a[0] * dz - a[1] * dx) / den;
      if (t > rAt(th) + 3 && t < 75 && u >= 0 && u <= 1 && (!best || t > best.t)) {
        const l = Math.hypot(ex, ez); let nx = -ez / l, nz = ex / l; if (nx * dx + nz * dz < 0) { nx = -nx; nz = -nz; }
        best = { t, x: dx * t, z: dz * t, nx, nz, len: l };
      }
    }
    return best;
  };
  const outerAt = (th) => outerHit(th)?.t ?? null;
  const HR = 9.6, HD = 19.0, OHE = 1.3, RISE = 8.0;

  const ENTR = []; // [x, z, outward nx, nz] on the actual concourse wall the ray hits (so the portal sits square to it)
  for (const deg of [135, 45, 225]) {
    const th = (deg * Math.PI) / 180; const h = outerHit(th);
    if (h) ENTR.push([h.x, h.z, h.nx, h.nz]); else { const r = rAt(th); ENTR.push([Math.cos(th) * r, Math.sin(th) * r, Math.cos(th), Math.sin(th)]); }
  }
  // ---- concourse
  for (const { Q } of ring) {
    add('brick', wallsGeo(Q, 0, HR - 0.6)); add('lime', bandGeos(Q, 0.12, 0, 0.9)); add('lime', bandGeos(Q, 0.08, 4.3, 4.7));
    add('limeSmooth', parapetGeos(Q, 0.3, HR - 0.6, HR, 0.12, 0.14)); add('roofFlat', capGeo(Q, HR - 0.6, true));
    facadeWindows(b, Q, {
      seed: 5, bay: 4.6, margin: 2.0, minLen: 5, glass: 'curtain', trim: 'limeSmooth', litRatio: 0.75,
      skip: (e) => Math.hypot(e.mid[0], e.mid[1]) < rAt(Math.atan2(e.mid[1], e.mid[0])) + 3,
      skipAt: (x, z) => ENTR.some(([ex, ez], i) => Math.hypot(x - ex, z - ez) < (i === 0 ? 10.5 : 8)),
      floors: [{ y: 1.2, h: 7.0, w: 1.0, lintel: 'none', surround: 0.1, depth: 0.2, frame: false, sill: false }],
    });
  }
  // rooftop air handlers / exhaust units on the concourse roof (kept well clear of the drum and the parapets)
  {
    const rr = rng(67); let placed = 0;
    for (let tries = 0; tries < 400 && placed < 9; tries++) {
      const { Q } = ring[Math.floor(rr() * ring.length)] || {}; if (!Q) break;
      const bb = Q.reduce((o, [x, z]) => [Math.min(o[0], x), Math.max(o[1], x), Math.min(o[2], z), Math.max(o[3], z)], [1e9, -1e9, 1e9, -1e9]);
      const x = bb[0] + rr() * (bb[1] - bb[0]), z = bb[2] + rr() * (bb[3] - bb[2]); const w = 3 + rr() * 3, d = 2.2 + rr() * 2, h = 1.4 + rr() * 0.9;
      if (Math.hypot(x, z) < rAt(Math.atan2(z, x)) + 6) continue;
      if (![[-w / 2 - 2, -d / 2 - 2], [w / 2 + 2, -d / 2 - 2], [w / 2 + 2, d / 2 + 2], [-w / 2 - 2, d / 2 + 2]].every(([dx, dz]) => ring.some(({ Q: q }) => pointInPoly(q, x + dx, z + dz)))) continue;
      b.box('metal', x, HR - 0.6 + h / 2, z, w, h, d); b.box('metalDark', x + w * 0.25, HR - 0.6 + h + 0.25, z, 0.9, 0.5, 0.9); placed++;
    }
  }
  // entrances (main one SW, as photographed) with bronze lettering on a limestone band
  const band = customTex('mackeyBand', 1024, 128, (g, w, h) => {
    g.fillStyle = '#d8ccb0'; g.fillRect(0, 0, w, h); g.fillStyle = '#4a3a22'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 62px "Arial Black", Arial, sans-serif'; try { g.letterSpacing = '10px'; } catch { /* */ } g.fillText('MACKEY ARENA', w / 2, h * 0.38);
    g.font = 'bold 30px Arial, sans-serif'; g.fillText('SOUTHWEST ENTRANCE', w / 2, h * 0.8);
  }, { clamp: true });
  M.mackeyBand = weatherize(ctx, nightMat(new THREE.MeshStandardMaterial({ map: band, emissiveMap: band, emissive: new THREE.Color('#ffe0b0'), roughness: 0.7 }), 0, 0.35), { wash: 0.8 });
  // portals: brick piers and a deep limestone header project 1.8 m from the wall, so the glazed doors sit recessed
  // inside a real reveal (soffit downlights over them) instead of being a panel on the wall face
  ENTR.forEach(([ex, ez, nx, nz], i) => {
    const m = frameM(ex, 0, ez, nx, nz);
    const T = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    const W = i === 0 ? 15 : 10, PD = 1.8, HH = 4.3, gz = 0.16;
    for (const sx of [-1, 1]) {
      b.add('brick', boxGeo(1.2, HH + 1.4, PD + 0.3), T(sx * (W / 2 + 0.6), (HH + 1.4) / 2, (PD - 0.3) / 2));
      b.add('lime', boxGeo(1.3, 0.9, PD + 0.4), T(sx * (W / 2 + 0.6), 0.45, (PD - 0.3) / 2)); // base course wraps the pier
    }
    b.add('limeSmooth', boxGeo(W + 2.6, 1.4, PD + 0.3), T(0, HH + 0.7, (PD - 0.3) / 2)); // header
    b.add('mackeyBand', new THREE.PlaneGeometry(Math.min(W, 10), 1.1), T(0, HH + 0.7, PD + 0.01));
    b.add('limeSmooth', boxGeo(W + 2.8, 0.3, PD + 0.5), T(0, HH + 1.55, (PD - 0.1) / 2)); // cornice cap
    for (let k = 0; k < 5; k++) b.add('lamp', boxGeo(0.4, 0.04, 0.4), T(-W / 2 + (k + 0.5) * (W / 5), HH - 0.02, PD * 0.55));
    b.add('granite', boxGeo(W, 0.04, PD + 0.1), T(0, 0.02, PD / 2)); // threshold paving inside the reveal
    // glazing: storefront with a transom, door pairs (stiles + push bars), full frame
    b.add('storefrontLit', new THREE.PlaneGeometry(W, HH), T(0, HH / 2, gz));
    b.add('metalDark', rectFrameGeo(W, HH, 0.12, 0.1), T(0, 0, gz - 0.04));
    b.add('metalDark', boxGeo(W, 0.14, 0.14), T(0, 2.7, gz + 0.04));
    const nd = i === 0 ? 8 : 4, dw = 0.95, x0 = -(nd * dw) / 2;
    for (let k = 0; k <= nd; k++) b.add('metalDark', boxGeo(0.07, 2.7, 0.12), T(x0 + k * dw, 1.35, gz + 0.04));
    for (let k = 0; k < nd; k++) b.add('silver', boxGeo(dw * 0.7, 0.04, 0.05), T(x0 + (k + 0.5) * dw, 1.05, gz + 0.12));
    for (const sx of [-1, 1]) for (let x = nd * dw / 2 + 1.0; x < W / 2 - 0.3; x += 1.2) b.add('metalDark', boxGeo(0.08, HH, 0.12), T(sx * x, HH / 2, gz + 0.04)); // sidelight mullions
    for (let x = -W / 2 + 1.25; x < W / 2 - 0.5; x += 1.25) b.add('metalDark', boxGeo(0.06, HH - 2.7, 0.1), T(x, 2.7 + (HH - 2.7) / 2, gz + 0.04)); // transom bars
    for (let k = 0; k < 6; k++) b.add('black', xform(cylGeo(0.12, 0.12, 0.95, 8), -W / 2 - 3 + (k * (W + 6)) / 5, 0.475, 6.0), m); // bollards
  });

  // ---- drum: brick with wide limestone pilasters and groups of slit windows
  add('lime', wall(0.15, 0, 1.0)); add('lime', annulus(-0.1, 0.15, 1.0));
  add('brick', wall(0, 1.0, HD - 1.5));
  add('lime', wall(0.1, HR - 0.2, HR + 0.3)); add('lime', annulus(-0.1, 0.1, HR + 0.3));
  const NP = 28;
  for (let i = 0; i < NP; i++) {
    const th = (i / NP) * Math.PI * 2, r = rAt(th) + 0.15; const m = frameM(Math.cos(th) * r, 0, Math.sin(th) * r, Math.cos(th), Math.sin(th));
    b.add('limeSmooth', xform(boxGeo(1.5, HD - 1.5 - HR, 0.3), 0, (HR + HD - 1.5) / 2, 0), m);
    if (i % 2 === 0) { // slit-window group in the bay
      const tm = (th + Math.PI / NP), rr = rAt(tm) + 0.03; const mm = frameM(Math.cos(tm) * rr, 0, Math.sin(tm) * rr, Math.cos(tm), Math.sin(tm));
      for (let k = -2; k <= 2; k++) b.add(k % 2 ? 'curtainDim' : 'curtainLit', new THREE.PlaneGeometry(0.42, 5.2), mm.clone().multiply(new THREE.Matrix4().makeTranslation(k * 0.85, HR + 3.6, 0)));
      b.add('limeSmooth', boxGeo(4.6, 0.16, 0.2), mm.clone().multiply(new THREE.Matrix4().makeTranslation(0, HR + 0.95, 0.08)));
    }
  }
  // cream eave band (soffit lit gold at night) + very shallow copper-tan standing-seam dome
  add('fascia', wall(OHE, HD - 1.5, HD)); add('fascia', annulus(-0.4, OHE, HD - 1.5, false)); add('fascia', annulus(OHE - 0.5, OHE, HD, true));
  add('goldGlow', wall(OHE + 0.02, HD - 1.55, HD - 1.4));
  const RB = 47 + OHE; const SR = (RB * RB + RISE * RISE) / (2 * RISE);
  const yOf = (s) => HD + Math.sqrt(Math.max(0, SR * SR - (s * RB) ** 2)) - (SR - RISE); // s: 0 apex .. 1 rim
  const NR = 10, NA = N;
  const pt = (i, j) => { const th = (i / NA) * Math.PI * 2, s = 1 - j / NR; const r = (rAt(th) + OHE - 0.4) * s; return [Math.cos(th) * r, yOf(s), Math.sin(th) * r]; };
  {
    const pos = [], nor = [], uv = []; const meridian = [0];
    for (let j = 1; j <= NR; j++) { const a = pt(0, j - 1), c = pt(0, j); meridian.push(meridian[j - 1] + Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2])); }
    const nrm = (p) => { const v = new THREE.Vector3(p[0], p[1] - (HD - (SR - RISE)), p[2]).normalize(); return [v.x, v.y, v.z]; };
    for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) {
      const p00 = pt(i, j), p10 = pt(i + 1, j), p11 = pt(i + 1, j + 1), p01 = pt(i, j + 1);
      const u0 = (i / NA) * Math.PI * 2 * RB, u1 = ((i + 1) / NA) * Math.PI * 2 * RB;
      const q = [[p00, u0, meridian[j]], [p01, u0, meridian[j + 1]], [p11, u1, meridian[j + 1]], [p00, u0, meridian[j]], [p11, u1, meridian[j + 1]], [p10, u1, meridian[j]]];
      for (const [p, uu, vv] of q) { pos.push(...p); nor.push(...nrm(p)); uv.push(uu, vv); }
    }
    add('copperTan', geoFrom(pos, nor, uv));
  }
  b.add('copperTan', xform(new THREE.CylinderGeometry(2.2, 2.4, 0.6, 20), 0, yOf(0) + 0.2, 0));

  const meshes = b.build(group, M, { noCast: ['curtainLit', 'curtainDim', 'storefrontLit', 'lamp', 'mackeyBand'] });
  lodify(group, meshes, ['brick', 'copperTan', 'fascia', 'roofFlat', 'curtainLit'], { dist: 250 });
  group.updateMatrixWorld(true);

  ctx.collide.addPolygon(lm.p, 0, HD);
  for (const { flat } of ring) ctx.collide.addPolygon(flat, 0, HR);
  label(ctx, 'Mackey Arena', lm.x, lm.z, 80);
  void toWorld;
  return { group, update() { updateNight(ctx); } };
}
