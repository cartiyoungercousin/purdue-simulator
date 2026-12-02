// Mackey Arena — circular arena: brick drum with limestone pilasters and a gold accent band, a glowing
// clerestory ring, a white compression-ring eave and a huge shallow silver dome of radial panels and
// ribs, fitted to the OSM footprint (radius sampled per angle). Four glass entrance pavilions with
// "MACKEY ARENA" lettering (main one facing Northwestern Avenue to the east).
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, frameM, boxGeo, xform, geoFrom, customTex,
  nightMat, updateNight, label, rayToPoly, polyFace,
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

  // The OSM 'Mackey Complex' concourse ring (generic building, h 20.5) wraps the arena from the south round to the
  // east, its inner edge on this footprint; the drum is raised so the gold band, clerestory and dome clear its roof.
  const ring = [];
  for (const bd of ctx.data?.buildings || []) {
    if (bd.lm || !bd.p) continue; const Q = toLocal(bd.p, ox, oz, 0);
    if (Q.filter(([x, z]) => Math.hypot(x, z) < 50).length >= 4) ring.push({ Q, h: bd.h || 0 });
  }
  const ringH = ring.reduce((m, r) => Math.max(m, r.h), 0);
  const outerAt = (th) => { // farthest crossing of the ring polygons along a ray (within 75 m), else null
    let best = null; const dx = Math.cos(th), dz = Math.sin(th);
    for (const { Q } of ring) for (let i = 0; i < Q.length; i++) {
      const a = Q[i], c = Q[(i + 1) % Q.length], ex = c[0] - a[0], ez = c[1] - a[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
      const t = (a[0] * ez - a[1] * ex) / den, u = (a[0] * dz - a[1] * dx) / den;
      if (t > rAt(th) + 3 && t < 75 && u >= 0 && u <= 1) best = Math.max(best ?? 0, t);
    }
    return best;
  };
  const HB = Math.max(9.0, ringH - 0.3), HC = HB + 2.8, HE = HC + 1.3, RISE = 14.5, OHE = 1.6;
  // ---- drum
  add('lime', wall(0.15, 0, 1.1)); add('lime', annulus(-0.1, 0.15, 1.1));
  add('brickDark', wall(0, 1.1, HB));
  add('gold', wall(0.08, HB, HB + 0.55)); add('gold', annulus(-0.1, 0.08, HB + 0.55)); add('gold', annulus(-0.1, 0.08, HB, false));
  add('curtainLit', wall(-0.5, HB + 0.55, HC));
  add('metalDark', annulus(-0.5, 0.0, HB + 0.55));
  // limestone pilasters around the drum
  for (let i = 0; i < 48; i++) {
    const th = (i / 48) * Math.PI * 2, r = rAt(th) + 0.18; const m = frameM(Math.cos(th) * r, 0, Math.sin(th) * r, Math.cos(th), Math.sin(th));
    b.add('limeSmooth', xform(boxGeo(0.9, HB - 1.1, 0.36), 0, 1.1 + (HB - 1.1) / 2, 0), m);
    b.add('metalDark', xform(boxGeo(0.25, HC - HB - 0.55, 0.3), 0, (HB + 0.55 + HC) / 2, -0.45), m); // clerestory mullions
  }
  // eave compression ring (white) with a gold stripe and soffit
  add('white', wall(OHE, HC, HE)); add('white', annulus(-0.6, OHE, HC, false));
  add('goldGlow', wall(OHE + 0.03, HE - 0.55, HE - 0.35)); add('goldGlow', annulus(OHE - 0.35, OHE + 0.03, HE + 0.01)); // dome rim lit gold at night

  // ---- shallow silver dome (spherical cap scaled to r(theta)) with radial ribs
  const RB = 47 + OHE; const SR = (RB * RB + RISE * RISE) / (2 * RISE);
  const yOf = (s) => HE + Math.sqrt(Math.max(0, SR * SR - (s * RB) ** 2)) - (SR - RISE); // s: 0 apex .. 1 rim
  const NR = 18, NA = N;
  const pt = (i, j) => { const th = (i / NA) * Math.PI * 2, s = 1 - j / NR; const r = (rAt(th) + OHE) * s; return [Math.cos(th) * r, yOf(s), Math.sin(th) * r]; };
  {
    const pos = [], nor = [], uv = []; const meridian = [0];
    for (let j = 1; j <= NR; j++) { const a = pt(0, j - 1), c = pt(0, j); meridian.push(meridian[j - 1] + Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2])); }
    const nrm = (p) => { const v = new THREE.Vector3(p[0], p[1] - (HE - (SR - RISE)), p[2]).normalize(); return [v.x, v.y, v.z]; };
    for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) {
      const p00 = pt(i, j), p10 = pt(i + 1, j), p11 = pt(i + 1, j + 1), p01 = pt(i, j + 1);
      const u0 = (i / NA) * Math.PI * 2 * RB, u1 = ((i + 1) / NA) * Math.PI * 2 * RB;
      const q = [[p00, u0, meridian[j]], [p01, u0, meridian[j + 1]], [p11, u1, meridian[j + 1]], [p00, u0, meridian[j]], [p11, u1, meridian[j + 1]], [p10, u1, meridian[j]]];
      for (const [p, uu, vv] of q) { pos.push(...p); nor.push(...nrm(p)); uv.push(uu, vv); }
    }
    add('silver', geoFrom(pos, nor, uv));
  }
  // ribs: 32 raised radial ribs following the cap
  for (let k = 0; k < 32; k++) {
    const i = (k * NA) / 32; const th = (i / NA) * Math.PI * 2; const tx = -Math.sin(th), tz = Math.cos(th);
    for (let j = 0; j < NR - 1; j++) {
      const a = pt(i, j), c = pt(i, j + 1); const w = 0.35 * (1 - j / NR) + 0.12, h = 0.55;
      const corners = (p, side) => [p[0] + tx * w * side, p[1], p[2] + tz * w * side];
      const A0 = corners(a, -1), A1 = corners(a, 1), C0 = corners(c, -1), C1 = corners(c, 1);
      const up = (p) => [p[0], p[1] + h, p[2]];
      add('white', polyFace([up(A0), up(A1), up(C1), up(C0)], [0, 1, 0]));
      add('white', polyFace([A0, C0, up(C0), up(A0)], [-tx, 0, -tz]));
      add('white', polyFace([A1, up(A1), up(C1), C1], [tx, 0, tz]));
    }
  }
  // apex lantern
  const AY = yOf(0);
  b.add('white', xform(new THREE.CylinderGeometry(3.2, 3.4, 1.0, 32), 0, AY + 0.3, 0));
  b.add('gold', xform(new THREE.CylinderGeometry(3.25, 3.25, 0.25, 32), 0, AY + 0.7, 0));
  b.add('silver', xform(new THREE.SphereGeometry(3.0, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, AY + 0.8, 0, 0, 0, 0, 1, 0.3, 1));

  // ---- entrance pavilions
  for (const [key, txt] of [['mackeyCanopy', 'MACKEY ARENA  •  HOME OF THE BOILERMAKERS'], ['mackeyCanopy2', 'PURDUE BOILERMAKERS  •  MACKEY ARENA']]) {
    const ct = customTex(key, 2048, 64, (g, w, h) => { g.fillStyle = '#101010'; g.fillRect(0, 0, w, h); g.fillStyle = '#CFB991'; g.font = 'bold 44px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '10px'; } catch { /* */ } g.fillText(txt, w / 2, h / 2 + 2); }, { clamp: true });
    M[key] = nightMat(new THREE.MeshStandardMaterial({ map: ct, emissiveMap: ct, emissive: new THREE.Color('#ffffff'), roughness: 0.4 }), 0.1, 1.3);
  }
  const sign = customTex('mackeySign', 1024, 128, (g, w, h) => {
    g.fillStyle = '#121212'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#CFB991'; g.font = 'bold 86px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    try { g.letterSpacing = '14px'; } catch { /* */ } g.fillText('MACKEY ARENA', w / 2 + 50, h / 2 + 4);
    // motion "P" mark at left
    g.save(); g.translate(70, h / 2); g.transform(1, 0, -0.25, 1, 0, 0);
    g.fillStyle = '#CFB991'; g.fillRect(-26, -44, 22, 88); g.beginPath(); g.moveTo(-4, -44); g.lineTo(22, -44); g.arc(22, -16, 28, -Math.PI / 2, Math.PI / 2); g.lineTo(-4, 12); g.closePath(); g.fill();
    g.fillStyle = '#121212'; g.beginPath(); g.arc(18, -16, 11, 0, Math.PI * 2); g.fill(); g.restore();
  }, { clamp: true });
  M.mackeySign = nightMat(new THREE.MeshStandardMaterial({ map: sign, emissiveMap: sign, emissive: new THREE.Color('#ffffff'), roughness: 0.4, metalness: 0.3 }), 0.15, 1.2);
  const pavs = [];
  for (const [deg, W, main] of [[0, 22, true], [90, 14, false], [180, 14, false], [270, 14, false]]) {
    const th = (deg * Math.PI) / 180, r = outerAt(th) ?? rAt(th); const nx = Math.cos(th), nz = Math.sin(th);
    const D = main ? 6.5 : 4.5, HP = main ? 9.5 : 7.5;
    const cx = nx * (r - 3), cz = nz * (r - 3); const m = frameM(cx, 0, cz, nx, nz);
    const T = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    // glass box from z -3 (inside drum) to D
    const zc = (D - 3) / 2 + 0, dep = D + 3;
    b.add('storefrontLit', xform(new THREE.PlaneGeometry(W - 0.6, HP - 0.8), 0, (HP - 0.8) / 2 + 0.3, D + 0.01), m);
    for (const sx of [-1, 1]) b.add('storefrontLit', xform(new THREE.PlaneGeometry(dep - 0.6, HP - 0.8), sx * W / 2 + sx * 0.01, (HP - 0.8) / 2 + 0.3, zc, sx * Math.PI / 2), m);
    b.add('metalDark', boxGeo(W, 0.3, dep), T(0, 0.15, zc));
    for (let k = 0; k <= Math.round(W / 2.2); k++) b.add('metalDark', boxGeo(0.12, HP, 0.15), T(-W / 2 + (k * W) / Math.round(W / 2.2), HP / 2, D));
    b.add('metalDark', boxGeo(W, 0.15, 0.2), T(0, 3.2, D + 0.02));
    // roof slab + sign band + canopy
    b.add('white', boxGeo(W + 0.4, 0.6, dep + 0.4), T(0, HP + 0.3, zc));
    b.add('black', boxGeo(W + 0.6, 1.9, 0.5), T(0, HP + 1.55, D + 0.3));
    b.add('mackeySign', xform(new THREE.PlaneGeometry(Math.min(W, 1.9 * 8) - 0.4, 1.7), 0, HP + 1.55, D + 0.56), m);
    b.add('gold', boxGeo(W + 0.7, 0.18, 0.55), T(0, HP + 0.55, D + 0.3));
    b.add('silver', boxGeo(W + 4, 0.35, 4.0), T(0, 4.4, D + 2.0));
    b.add('black', boxGeo(W + 4.2, 0.95, 0.3), T(0, 4.5, D + 4.1));
    b.add(main ? 'mackeyCanopy' : 'mackeyCanopy2', new THREE.PlaneGeometry(W + 3.6, 0.72), T(0, 4.5, D + 4.27));
    b.add('goldGlow', boxGeo(W + 4.2, 0.08, 0.32), T(0, 4.02, D + 4.1));
    for (const sx of [-1, 1]) b.add('metal', xform(new THREE.CylinderGeometry(0.16, 0.16, 4.2, 10), 0, 0, 0), T(sx * (W / 2 + 1.0), 2.1, D + 3.4));
    for (let k = 0; k < 6; k++) b.add('lamp', boxGeo(0.5, 0.05, 0.5), T(-W / 2 + (k + 0.5) * (W / 6), 4.2, D + 2.0));
    pavs.push({ cx, cz, nx, nz, W, D, zc, dep, HP });
  }

  b.build(group, M, { noCast: ['curtainLit', 'storefrontLit', 'lamp', 'mackeySign', 'mackeyCanopy', 'mackeyCanopy2'] });
  group.updateMatrixWorld(true);

  ctx.collide.addPolygon(lm.p, 0, HE);
  for (const p of pavs) {
    const ang = Math.atan2(p.nz, p.nx); // local z = outward
    const wx = ox + p.cx + p.nx * p.zc, wz = oz + p.cz + p.nz * p.zc;
    ctx.collide.addBox(wx, wz, p.W, p.dep, Math.PI / 2 - ang, 0, p.HP + 1);
  }
  label(ctx, 'Mackey Arena', lm.x, lm.z, 80);
  void toWorld;
  return { group, update() { updateNight(ctx); } };
}
