// Ross-Ade Stadium - walk-in football stadium fitted to OSM (Rohrman Field pitch polygon + stand pieces), matched
// to Commons photos. Local frame: x = along the field toward the NORTH end zone, z = across toward the EAST stands.
//  * horseshoe bowl: khaki lower bowl / aluminium upper bowl seat rows with radial aisles, LED ribbon on the cross-
//    aisle, exposed dark steel frame behind, black "ROHRMAN FIELD / ROSS-ADE STADIUM" rim band with P logos
//  * south end-zone stand, big black video board (PURDUE) behind it, open corners (walk-in gaps) + a north tunnel
//  * west press box: tall white block, four glass bands, "PURDUE UNIVERSITY" / "ROSS-ADE STADIUM" signs, light bar
//  * natural grass field (CanvasTexture): mowing stripes, yard lines, hashes, numbers, motion P at midfield, green end
//    zones with PURDUE / BOILERMAKERS, goal posts, benches; east-side light rack (emissive + light cones at night)
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, wallsGeo, capGeo, bandGeos, parapetGeos, frameM,
  boxGeo, cylGeo, xform, polyFace, geoFrom, customTex, nightMat, updateNight, label, beamGeo, facadeWindows, rng, PURDUE_GOLD,
  weatherize, nightOpacity, lodify, stripAlong, PHOTO,
} from './_sharedB.js';

// ------------------------------------------------------------------ textures
function fieldTexture() {
  return customTex('rossAdeField', 2048, 1024, (g, W, H, rnd) => {
    const sx = W / 120, sy = H / 53.333; // yards -> px
    g.setTransform(sx, 0, 0, sy, 0, 0);
    // grass with 5-yard mowing stripes
    for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? '#4b6e36' : '#587d40'; g.fillRect(i * 5, 0, 5.02, 53.4); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '20,60,15' : '120,170,80'},${0.12 * rnd()})`; g.fillRect(rnd() * W, rnd() * H, 2, 2); }
    g.setTransform(sx, 0, 0, sy, 0, 0);
    // end zones (black) with lettering
    g.fillStyle = 'rgba(20,40,10,0.18)'; g.fillRect(0, 0, 10, 53.34); g.fillRect(110, 0, 10, 53.34);
    const text = (t, x, y, h, rot, fill, stroke, font = '"Arial Black", Impact, sans-serif', spacing = 0) => {
      g.save(); g.translate(x, y); g.rotate(rot); g.scale(h / 100, h / 100); g.font = `900 100px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      try { g.letterSpacing = spacing + 'px'; } catch { /* */ }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = 9; g.lineJoin = 'round'; g.strokeText(t, 0, 0); }
      g.fillStyle = fill; g.fillText(t, 0, 0); g.restore();
    };
    text('PURDUE', 115, 26.67, 6.2, Math.PI / 2, PURDUE_GOLD, '#111111', undefined, 18);
    text('BOILERMAKERS', 5, 26.67, 4.6, -Math.PI / 2, PURDUE_GOLD, '#111111', undefined, 6);
    // lines
    g.fillStyle = '#ffffff';
    const lw = 0.13;
    g.fillRect(0, 0, 120, 0.25); g.fillRect(0, 53.333 - 0.25, 120, 0.25); // sidelines
    g.fillRect(0, 0, 0.25, 53.34); g.fillRect(120 - 0.25, 0, 0.25, 53.34); // end lines
    for (let yd = 10; yd <= 110; yd += 5) g.fillRect(yd - lw / 2, 0, lw * (yd === 10 || yd === 110 ? 2 : 1), 53.34); // goal & 5-yd lines
    for (let yd = 11; yd < 110; yd++) {
      if (yd % 5 === 0) continue;
      for (const y of [0.3, 20 - 0.33, 33.333, 53.333 - 0.3 - 0.67]) g.fillRect(yd - lw / 2, y, lw, 0.67); // edge ticks + NCAA hashes
    }
    for (const x of [13, 107]) g.fillRect(x - 0.5, 26.6, 1, 0.13); // PAT marks
    // numbers (bottom toward the near sideline) with direction arrows
    for (let yd = 20; yd <= 100; yd += 10) {
      const n = yd <= 60 ? yd - 10 : 110 - yd; const s = String(n);
      for (const [y, rot] of [[53.333 - 10.0, 0], [10.0, Math.PI]]) {
        text(s, yd, y, 2.6, rot, '#ffffff', null, 'Georgia, "Times New Roman", serif', 30);
        if (n !== 50) {
          const dir = yd < 60 ? -1 : 1; const ax = yd + dir * 2.15 * (rot ? -1 : 1) * (rot ? -1 : 1), ay = y + (rot ? 0.7 : -0.7);
          g.beginPath(); g.moveTo(ax + dir * 0.55, ay); g.lineTo(ax - dir * 0.0, ay - 0.35); g.lineTo(ax - dir * 0.0, ay + 0.35); g.closePath(); g.fill();
        }
      }
    }
    // midfield motion "P"
    g.save(); g.translate(60, 26.67); g.transform(1, 0, -0.28, 1, 0, 0); g.scale(0.115, 0.115);
    const P = () => { g.beginPath(); g.moveTo(-40, 60); g.lineTo(-40, -60); g.lineTo(18, -60); g.arc(18, -24, 36, -Math.PI / 2, Math.PI / 2); g.lineTo(-6, 12); g.lineTo(-6, 60); g.closePath(); };
    g.lineJoin = 'round';
    P(); g.strokeStyle = '#ffffff'; g.lineWidth = 22; g.stroke();
    P(); g.strokeStyle = '#111'; g.lineWidth = 12; g.stroke();
    P(); g.fillStyle = PURDUE_GOLD; g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(14, -24, 13, 0, Math.PI * 2); g.fill();
    g.restore();
    // B1G marks on the 25s
    for (const x of [35, 85]) text('B1G', x, 26.67, 2.6, Math.PI / 2 * (x < 60 ? -1 : 1), 'rgba(255,255,255,0.9)', null, '"Arial Black", sans-serif', 4);
    g.setTransform(1, 0, 0, 1, 0, 0);
  });
}
function seatTexture() {
  // one seat per u-unit; v: 0..0.33 seat front, 0.33..0.55 seat pan, 0.55..1 backrest
  return customTex('rossAdeSeat', 64, 128, (g, w, h) => {
    g.fillStyle = '#2a2a2a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f0f0f0'; g.fillRect(5, 4, w - 10, h * 0.45 - 4); // backrest (top of canvas = v 1)
    g.fillStyle = '#dcdcdc'; g.fillRect(4, h * 0.45, w - 8, h * 0.22);
    g.fillStyle = '#b0b0b0'; g.fillRect(4, h * 0.67, w - 8, h * 0.33 - 4);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(8, 8, w - 16, 6);
  });
}
function ribbonTexture() {
  // one seamless repeat: the items are spread evenly over the full width so nothing overlaps or clips at the wrap
  return customTex('rossAdeRibbon2', 2048, 64, (g, w, h) => {
    g.fillStyle = '#060606'; g.fillRect(0, 0, w, h);
    g.font = '900 44px "Arial Black", Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
    const items = ['PURDUE', '★', 'BOILER UP!', '★', 'HAIL PURDUE', '★', 'BOILERMAKERS', '★'];
    const ws = items.map((t) => g.measureText(t).width); const gap = (w - ws.reduce((s, v) => s + v, 0)) / items.length;
    let x = gap / 2; items.forEach((t, i) => { g.fillStyle = t === '★' ? '#ffffff' : PURDUE_GOLD; g.fillText(t, x, h / 2 + 2); x += ws[i] + gap; });
  });
}
/** Idle frame of the south video board (gameday.js replaces it with live frames). */
export function drawBoardIdle(g, w, h) {
  g.fillStyle = '#050505'; g.fillRect(0, 0, w, h);
  const L = w * 0.15, Rr = w * 0.85;
  const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#2b2412'); grd.addColorStop(1, '#090909');
  g.fillStyle = grd; g.fillRect(L + 6, 6, Rr - L - 12, h - 12);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = PURDUE_GOLD; g.font = '900 150px "Arial Black", Impact, sans-serif'; g.fillText('PURDUE', w / 2, h * 0.38, Rr - L - 60);
  g.fillStyle = '#ffffff'; g.font = '900 64px "Arial Black", sans-serif'; g.fillText('BOILER UP!', w / 2, h * 0.68);
  for (const [x0, c0] of [[0, '#b1121a'], [Rr, '#141414']]) { g.fillStyle = c0; g.fillRect(x0 + 6, 6, L - 12, h - 12); }
  g.fillStyle = '#ffffff'; g.font = '900 44px "Arial Black", sans-serif'; g.fillText('BOILER', L / 2, h * 0.42); g.fillText('UP', L / 2, h * 0.56);
  g.fillStyle = PURDUE_GOLD; g.fillText('HAMMER', Rr + L / 2, h * 0.42); g.fillText('DOWN', Rr + L / 2, h * 0.56);
}

// ------------------------------------------------------------------ raw mesher (with colors)
class Raw {
  constructor(color = false) { this.p = []; this.n = []; this.u = []; this.c = color ? [] : null; }
  tri(a, b, c, n, ua, ub, uc, col) { this.p.push(...a, ...b, ...c); this.n.push(...n, ...n, ...n); this.u.push(...ua, ...ub, ...uc); if (this.c) this.c.push(...col, ...col, ...col); }
  quad(a, b, c, d, n, uv, col) { // a,b,c,d CCW seen from the normal side
    this.tri(a, b, c, n, uv[0], uv[1], uv[2], col); this.tri(a, c, d, n, uv[0], uv[2], uv[3], col);
  }
  geo() { const g = geoFrom(this.p, this.n, this.u); if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return g; }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// add a quad ensuring its winding matches the wanted normal n
function oq(R, a, b, c, d, n, uv = [[0, 0], [1, 0], [1, 1], [0, 1]], col) {
  const fn = cross(sub(b, a), sub(c, a));
  if (dot(fn, n) >= 0) R.quad(a, b, c, d, n, uv, col); else R.quad(a, d, c, b, n, [uv[0], uv[3], uv[2], uv[1]], col);
}

// ---- field frame from the Rohrman Field pitch polygon (fallback: anchor + typical orientation).
// Exported so gameday.js (the live game inside the bowl) uses exactly the same frame.
export function rossAdeFrame(data, lm) {
  let F = null;
  for (const ar of data.areas || []) if (ar.t === 'pitch' && /rohrman/i.test(ar.n || '')) { F = ar.p; break; }
  if (!F && lm) { // nearest pitch to the anchor
    let best = Infinity;
    for (const ar of data.areas || []) if (ar.t === 'pitch' && ar.p.length === 8) { const cx = (ar.p[0] + ar.p[2] + ar.p[4] + ar.p[6]) / 4, cz = (ar.p[1] + ar.p[3] + ar.p[5] + ar.p[7]) / 4; const d = Math.hypot(cx - lm.x, cz - lm.z); if (d < best && d < 120) { best = d; F = ar.p; } }
  }
  let CX, CZ, AF;
  if (F && F.length >= 8) {
    CX = (F[0] + F[2] + F[4] + F[6]) / 4; CZ = (F[1] + F[3] + F[5] + F[7]) / 4;
    // longest edge direction; orient +x toward the more northern (more negative z) end
    let bi = 0, bl = 0; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; const l = Math.hypot(F[j * 2] - F[i * 2], F[j * 2 + 1] - F[i * 2 + 1]); if (l > bl) { bl = l; bi = i; } }
    const j = (bi + 1) % 4; let ux = F[j * 2] - F[bi * 2], uz = F[j * 2 + 1] - F[bi * 2 + 1]; if (uz > 0) { ux = -ux; uz = -uz; }
    AF = Math.atan2(uz, ux);
  } else { CX = lm ? lm.x + 6 : -368; CZ = lm ? lm.z + 12 : -789; AF = -1.8334; }
  return { CX, CZ, AF };
}

// ---- bowl / stand layout in the field frame (pure numbers, no geometry). Exported for gameday.js (crowd seating).
export function rossAdeLayout() {
  const XS = -64, XC = 44.5, WI = 33.5, D = 45.5, FW = 3.2;
  const Lstr = XC - XS, Lcur = Math.PI * WI, Ltot = 2 * Lstr + Lcur;
  const bowl = (sig, d) => {
    if (sig <= Lstr) return [XS + sig, -(WI + d), 0, -1];
    if (sig <= Lstr + Lcur) { const ps = (sig - Lstr) / WI, r = WI + d; return [XC + r * Math.sin(ps), -r * Math.cos(ps), Math.sin(ps), -Math.cos(ps)]; }
    const s2 = sig - Lstr - Lcur; return [XC - s2, WI + d, 0, 1];
  };
  // rows: tread from d0..d1 at height y; riser at d1 up to the next row
  const rows = []; { let d = 0.45, y = FW;
    for (let k = 0; k < 25; k++) { rows.push({ d0: d, d1: d + 0.85, y, seat: true, lower: true }); d += 0.85; y += 0.36; }
    rows.push({ d0: d, d1: d + 2.3, y: y + 0.64, walk: true, ribbon: [y - 0.36 + 0.36, y + 0.64] }); d += 2.3; y += 0.64 + 0.34;
    for (let k = 0; k < 24; k++) { rows.push({ d0: d, d1: d + 0.85, y, seat: true }); d += 0.85; y += 0.34; }
    rows.push({ d0: d, d1: D, y: y - 0.34 + 0.34, top: true }); }
  const YTOP = rows[rows.length - 1].y; const YRAIL = YTOP + 1.15;
  const sigT = Lstr + Lcur / 2; const TW = 3.0; const TWB = Math.asin(TW / (WI + D)) * WI;
  const aisles = [];
  for (let s = 7; s < Lstr - 3; s += 13) aisles.push(s);
  for (let k = 1; k < 12; k++) aisles.push(Lstr + (k / 12) * Lcur);
  for (let s = 7; s < Lstr - 3; s += 13) aisles.push(Ltot - s);
  aisles.sort((p, q) => p - q);
  const AW = 0.65;
  const inAisle = (s) => aisles.some((a) => Math.abs(s - a) < AW - 1e-6);
  const sectionOf = (s) => aisles.filter((a) => a < s).length;
  // south end-zone stand (rows rising southward), trapezoid in plan
  const SS = { x0: -62, x1: -93, zl0: -27.2, zl1: -33, zr0: 25.3, zr1: 30.5, fw: 2.0 };
  const srows = []; { let d = 0.4, y = SS.fw; while (d + 0.85 <= Math.abs(SS.x1 - SS.x0) - 0.6) { srows.push({ d0: d, d1: d + 0.85, y }); d += 0.85; y += 0.4; } }
  const SD = Math.abs(SS.x1 - SS.x0), SYT = srows[srows.length - 1].y + 0.4, SYR = SYT + 1.1;
  const sx = (d) => SS.x0 - d; const zl = (d) => SS.zl0 + (SS.zl1 - SS.zl0) * (d / SD), zr = (d) => SS.zr0 + (SS.zr1 - SS.zr0) * (d / SD);
  const zcuts = []; for (let z = -24; z < 24; z += 10.5) zcuts.push(z);
  return { XS, XC, WI, D, FW, Lstr, Lcur, Ltot, bowl, rows, YTOP, YRAIL, sigT, TW, TWB, aisles, AW, inAisle, sectionOf, SS, srows, SD, SYT, SYR, sx, zl, zr, zcuts };
}

export function build(ctx, lm) {
  const M = getMats(ctx);
  const data = ctx.data;
  const { CX, CZ, AF } = rossAdeFrame(data, lm);
  const LAY = rossAdeLayout();

  const group = new THREE.Group(); group.name = 'Ross–Ade Stadium';
  group.position.set(CX, 0, CZ); group.rotation.y = -AF;
  const b = new Bucket(); const rnd = rng(1924);
  const add = (k, gs) => b.add(k, gs);
  const W2L = (flat) => toLocal(flat, CX, CZ, AF);
  const L2W = (P) => toWorld(P, CX, CZ, AF);

  // ---- bowl parameters (fitted to the OSM stand outlines in this frame; see rossAdeLayout)
  const { XS, XC, WI, D, FW, Lstr, Lcur, Ltot, bowl, rows, YTOP, YRAIL, sigT, TW, TWB, aisles, AW, inAisle, sectionOf } = LAY;
  // samples along the inner line (include aisle edges and tunnel edges)
  const samp = new Set([0, Lstr, Lstr + Lcur, Ltot, sigT - TW, sigT + TW, sigT - TWB, sigT + TWB]);
  for (let s = 0; s < Lstr; s += 9) { samp.add(s); samp.add(Ltot - s); }
  for (let k = 0; k <= 36; k++) samp.add(Lstr + (k / 36) * Lcur);
  for (const a of aisles) { samp.add(a - AW); samp.add(a + AW); }
  const S = [...samp].filter((s) => s >= 0 && s <= Ltot).sort((p, q) => p - q).filter((s, i, arr) => i === 0 || s - arr[i - 1] > 0.05);
  const P3 = (sig, d, y) => { const [x, z] = bowl(sig, d); return [x, y, z]; };

  // ---- steps, seats, walls
  const steps = new Raw(), seats = new Raw(true), ribbon = new Raw(), black = new Raw(), outer = new Raw(), brickR = new Raw();
  const KHK = new THREE.Color('#bba87a').convertSRGBToLinear(), KHK2 = new THREE.Color('#ad9a6c').convertSRGBToLinear(), ALU = new THREE.Color('#b8bcc0').convertSRGBToLinear(), ALU2 = new THREE.Color('#a8acb1').convertSRGBToLinear();
  const GOLD = new THREE.Color(PURDUE_GOLD).convertSRGBToLinear(), BLK = new THREE.Color('#1e1e1e').convertSRGBToLinear(), GRY = new THREE.Color('#5b5b5b').convertSRGBToLinear();
  let uRib = 0;
  for (let i = 0; i < S.length - 1; i++) {
    const s0 = S[i], s1 = S[i + 1], sm = (s0 + s1) / 2; const [, , nx, nz] = bowl(sm, 0); const inward = [-nx, 0, -nz];
    // front wall cap (d 0..0.45) and front wall (skipped at the north tunnel)
    oq(steps, P3(s0, 0, FW), P3(s1, 0, FW), P3(s1, rows[0].d0, FW), P3(s0, rows[0].d0, FW), [0, 1, 0], [[s0, 0], [s1, 0], [s1, 0.45], [s0, 0.45]]);
    const tunnelFront = sm > sigT - TW && sm < sigT + TW;
    if (!tunnelFront) {
      const l = Math.hypot(...sub(P3(s1, 0, 0), P3(s0, 0, 0)));
      oq(black, P3(s0, 0, 0), P3(s1, 0, 0), P3(s1, 0, FW), P3(s0, 0, FW), inward, [[0, 0], [l, 0], [l, FW], [0, FW]]);
    }
    const sec = sectionOf(sm), aisle = inAisle(sm);
    for (let r = 0; r < rows.length; r++) {
      const R = rows[r]; const nextY = r + 1 < rows.length ? rows[r + 1].y : YTOP;
      const a0 = P3(s0, R.d0, R.y), a1 = P3(s1, R.d0, R.y), b1 = P3(s1, R.d1, R.y), b0 = P3(s0, R.d1, R.y);
      const L0 = Math.hypot(...sub(a1, a0));
      oq(steps, a0, a1, b1, b0, [0, 1, 0], [[0, 0], [L0, 0], [L0, R.d1 - R.d0], [0, R.d1 - R.d0]]);
      // riser at d1 (inward facing) up to the next row
      if (r + 1 < rows.length && nextY > R.y) {
        const c0 = P3(s0, R.d1, nextY), c1 = P3(s1, R.d1, nextY); const Lr = Math.hypot(...sub(b1, b0));
        if (rows[r + 1].walk) { oq(ribbon, b0, b1, c1, c0, inward, [[uRib / 48, 0], [(uRib + Lr) / 48, 0], [(uRib + Lr) / 48, 1], [uRib / 48, 1]]); }
        else oq(steps, b0, b1, c1, c0, inward, [[0, R.y], [Lr, R.y], [Lr, nextY], [0, nextY]]);
      }
      // seats (not in aisles)
      if (R.seat && !aisle) {
        const col = (R.lower ? (sec % 2 ? KHK : KHK2) : (sec % 2 ? ALU : ALU2)).toArray();
        const ds = R.d0 + 0.2, dp = R.d1 - 0.2, yS = R.y + 0.42, yB = R.y + 0.82;
        const p0 = P3(s0, ds, R.y), p1 = P3(s1, ds, R.y); const Ls = Math.hypot(...sub(p1, p0)) / 0.5;
        oq(seats, p0, p1, P3(s1, ds, yS), P3(s0, ds, yS), inward, [[0, 0], [Ls, 0], [Ls, 0.33], [0, 0.33]], col);
        oq(seats, P3(s0, ds, yS), P3(s1, ds, yS), P3(s1, dp, yS), P3(s0, dp, yS), [0, 1, 0], [[0, 0.33], [Ls, 0.33], [Ls, 0.55], [0, 0.55]], col);
        oq(seats, P3(s0, dp, yS), P3(s1, dp, yS), P3(s1, dp, yB), P3(s0, dp, yB), inward, [[0, 0.55], [Ls, 0.55], [Ls, 1], [0, 1]], col);
        oq(seats, P3(s0, dp, yB), P3(s1, dp, yB), P3(s1, dp + 0.07, yB), P3(s0, dp + 0.07, yB), [0, 1, 0], [[0, 0.97], [Ls, 0.97], [Ls, 1], [0, 1]], col); // backrest ridge
      }
    }
    uRib += Math.hypot(...sub(P3(s1, rows[25].d0, 0), P3(s0, rows[25].d0, 0)));
    // top rail (inner face + cap) and exterior wall (brick base, concrete above), with the tunnel portal
    const r0 = P3(s0, D - 0.3, YTOP), r1 = P3(s1, D - 0.3, YTOP);
    oq(steps, r0, r1, P3(s1, D - 0.3, YRAIL), P3(s0, D - 0.3, YRAIL), inward);
    oq(steps, P3(s0, D - 0.3, YRAIL), P3(s1, D - 0.3, YRAIL), P3(s1, D, YRAIL), P3(s0, D, YRAIL), [0, 1, 0]);
    const out = [nx, 0, nz]; const Lo = Math.hypot(...sub(P3(s1, D, 0), P3(s0, D, 0)));
    const portal = sm > sigT - TWB && sm < sigT + TWB;
    const yb = portal ? 3.4 : 0;
    oq(brickR, P3(s0, D, yb), P3(s1, D, yb), P3(s1, D, 7), P3(s0, D, 7), out, [[0, yb], [Lo, yb], [Lo, 7], [0, 7]]);
    oq(outer, P3(s0, D, 7), P3(s1, D, 7), P3(s1, D, YRAIL), P3(s0, D, YRAIL), out, [[0, 7], [Lo, 7], [Lo, YRAIL], [0, YRAIL]]);
  }
  // end walls of the horseshoe (south ends of the side stands)
  const prof = [[0, 0], [0, FW]]; for (const R of rows) { prof.push([R.d0, R.y], [R.d1, R.y]); } prof.push([D, YTOP], [D, YRAIL], [D, 0]);
  const profClean = prof.filter((p, i) => i === 0 || Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1]) > 1e-4);
  const profTris = THREE.ShapeUtils.triangulateShape(profClean.map(([d, y]) => new THREE.Vector2(d, y)), []);
  for (const sig of [0, Ltot]) {
    const pts = profClean.map(([d, y]) => P3(sig, d, y));
    for (const [i, j, k] of profTris) oq(outer, pts[i], pts[j], pts[k], pts[k], [-1, 0, 0]);
  }
  // exposed ends of the horseshoe and the sides of the south stand: cast-in-place raker beams, columns and a concourse
  // tie beam on the end walls (instead of a blank slab), all touching the wall they stiffen
  {
    const yAt = (d) => { if (d < rows[0].d0) return FW; for (const R of rows) if (d <= R.d1) return R.y; return YTOP; };
    for (const sg of [-1, 1]) {
      const zz = (d) => sg * (WI + d);
      for (const d of [3.2, 9.5, 15.8, 22.1, 28.4, 34.7, 41.0, D - 0.35]) { const h = yAt(d); b.box('concrete', XS - 0.3, h / 2, zz(d), 0.6, h, 0.7); }
      b.add('concrete', beamGeo([XS - 0.32, FW - 0.45, zz(0.3)], [XS - 0.32, YTOP - 0.45, zz(D - 0.3)], 0.64, 0.9));
      const d7 = rows.find((R) => R.y > 7.6)?.d0 ?? 12; b.add('concrete', beamGeo([XS - 0.3, 7.0, zz(d7)], [XS - 0.3, 7.0, zz(D)], 0.62, 0.6));
    }
    const SSD = Math.abs(LAY.SS.x1 - LAY.SS.x0); const sYat = (d) => { if (d < LAY.srows[0].d0) return LAY.SS.fw; for (const R of LAY.srows) if (d <= R.d1) return R.y; return LAY.srows[LAY.srows.length - 1].y + 0.4; };
    const szl = (d) => LAY.SS.zl0 + (LAY.SS.zl1 - LAY.SS.zl0) * (d / SSD), szr = (d) => LAY.SS.zr0 + (LAY.SS.zr1 - LAY.SS.zr0) * (d / SSD), ssx = (d) => LAY.SS.x0 - d;
    for (const [zf, sg] of [[szl, -1], [szr, 1]]) {
      const ry = Math.atan2((zf(SSD) - zf(0)) / SSD, -1);
      for (let d = 2.6; d < SSD; d += 5.6) { const h = sYat(d); b.add('concrete', xform(boxGeo(0.6, h, 0.6), ssx(d), h / 2, zf(d) + sg * 0.28, ry)); }
      b.add('concrete', beamGeo([ssx(0.3), LAY.SS.fw - 0.45, zf(0.3) + sg * 0.3], [ssx(SSD - 0.2), sYat(SSD) - 0.45, zf(SSD - 0.2) + sg * 0.3], 0.62, 0.9));
    }
  }
  // exterior frame columns + concourse bands around the bowl
  for (let s = 3; s < Ltot; s += 9) {
    const [x, z, nx, nz] = bowl(s, D + 0.45); const m = frameM(x, 0, z, nx, nz);
    b.add('metalDark', xform(boxGeo(0.7, YRAIL + 0.3, 0.7), 0, (YRAIL + 0.3) / 2, 0), m);
    b.add('metalDark', beamGeo([0, 0.4, 0.2], [0, YRAIL - 3.6, -4.5], 0.4, 0.5), m);
  }
  // cross-aisle railing on the walkway (front edge)
  // (thin metal rail following the walkway at d = rows[25].d0 + 0.1)
  {
    const wr = rows[25]; const Q = S.map((s) => bowl(s, wr.d0 + 0.08));
    for (let i = 0; i < Q.length - 1; i++) b.add('metal', beamGeo([Q[i][0], wr.y + 1.0, Q[i][1]], [Q[i + 1][0], wr.y + 1.0, Q[i + 1][1]], 0.06, 0.06));
  }

  // ---- north tunnel (field -> outside) through the curved end
  {
    const x0 = XC + Math.sqrt(WI * WI - TW * TW), x1 = XC + Math.sqrt((WI + D) ** 2 - TW * TW);
    for (const sz of [-1, 1]) oq(outer, [x0, 0, sz * TW], [x1, 0, sz * TW], [x1, 3.4, sz * TW], [x0, 3.4, sz * TW], [0, 0, -sz]);
    oq(outer, [x0, 3.4, -TW], [x1, 3.4, -TW], [x1, 3.4, TW], [x0, 3.4, TW], [0, -1, 0]);
    b.box('concrete', (x0 + x1) / 2, 0.02, 0, x1 - x0, 0.04, 2 * TW);
    for (let x = x0 + 3; x < x1; x += 6) b.box('lamp', x, 3.35, 0, 1.2, 0.06, 0.3);
    b.box('goldPaint', x1 + 0.1, 3.75, 0, 0.3, 0.6, 2 * TW + 0.6);
  }

  // ---- south end-zone stand (rows rising southward), trapezoid in plan
  const { SS, srows, SD, SYT, SYR, sx, zl, zr } = LAY;
  {
    const inward = [1, 0, 0];
    const zcuts = LAY.zcuts;
    // front wall + cap
    oq(black, [SS.x0, 0, zl(0)], [SS.x0, 0, zr(0)], [SS.x0, SS.fw, zr(0)], [SS.x0, SS.fw, zl(0)], inward, [[0, 0], [zr(0) - zl(0), 0], [zr(0) - zl(0), SS.fw], [0, SS.fw]]);
    oq(steps, [SS.x0, SS.fw, zl(0)], [SS.x0, SS.fw, zr(0)], [sx(0.4), SS.fw, zr(0.4)], [sx(0.4), SS.fw, zl(0.4)], [0, 1, 0]);
    for (let r = 0; r < srows.length; r++) {
      const R = srows[r], ny = r + 1 < srows.length ? srows[r + 1].y : SYT;
      oq(steps, [sx(R.d0), R.y, zl(R.d0)], [sx(R.d0), R.y, zr(R.d0)], [sx(R.d1), R.y, zr(R.d1)], [sx(R.d1), R.y, zl(R.d1)], [0, 1, 0], [[0, 0], [zr(R.d0) - zl(R.d0), 0], [zr(R.d1) - zl(R.d1), 0.85], [0, 0.85]]);
      oq(steps, [sx(R.d1), R.y, zl(R.d1)], [sx(R.d1), R.y, zr(R.d1)], [sx(R.d1), ny, zr(R.d1)], [sx(R.d1), ny, zl(R.d1)], inward);
      // seats in sections between aisles
      const edges = [zl(R.d0) + 0.6, ...zcuts.flatMap((z) => [z - 0.65, z + 0.65]), zr(R.d0) - 0.6];
      for (let k = 0; k + 1 < edges.length; k += 2) {
        const za = edges[k], zb = edges[k + 1]; if (zb - za < 0.6) continue;
        const col = (r < srows.length - 10 ? ((k / 2) % 2 ? KHK : KHK2) : ALU).toArray();
        const ds = sx(R.d0 + 0.2), dp = sx(R.d1 - 0.2), yS = R.y + 0.42, yB = R.y + 0.82, Ls = (zb - za) / 0.5;
        oq(seats, [ds, R.y, za], [ds, R.y, zb], [ds, yS, zb], [ds, yS, za], inward, [[0, 0], [Ls, 0], [Ls, 0.33], [0, 0.33]], col);
        oq(seats, [ds, yS, za], [ds, yS, zb], [dp, yS, zb], [dp, yS, za], [0, 1, 0], [[0, 0.33], [Ls, 0.33], [Ls, 0.55], [0, 0.55]], col);
        oq(seats, [dp, yS, za], [dp, yS, zb], [dp, yB, zb], [dp, yB, za], inward, [[0, 0.55], [Ls, 0.55], [Ls, 1], [0, 1]], col);
        oq(seats, [dp, yB, za], [dp, yB, zb], [dp - 0.07, yB, zb], [dp - 0.07, yB, za], [0, 1, 0], [[0, 0.97], [Ls, 0.97], [Ls, 1], [0, 1]], col);
      }
    }
    // top platform, rail, back wall, side walls
    const dl = srows[srows.length - 1].d1;
    oq(steps, [sx(dl), SYT, zl(dl)], [sx(dl), SYT, zr(dl)], [sx(SD), SYT, zr(SD)], [sx(SD), SYT, zl(SD)], [0, 1, 0]);
    oq(steps, [sx(SD - 0.3), SYT, zl(SD)], [sx(SD - 0.3), SYT, zr(SD)], [sx(SD - 0.3), SYR, zr(SD)], [sx(SD - 0.3), SYR, zl(SD)], inward);
    oq(steps, [sx(SD - 0.3), SYR, zl(SD)], [sx(SD - 0.3), SYR, zr(SD)], [sx(SD), SYR, zr(SD)], [sx(SD), SYR, zl(SD)], [0, 1, 0]);
    oq(brickR, [sx(SD), 0, zl(SD)], [sx(SD), 0, zr(SD)], [sx(SD), 7, zr(SD)], [sx(SD), 7, zl(SD)], [-1, 0, 0], [[0, 0], [zr(SD) - zl(SD), 0], [zr(SD) - zl(SD), 7], [0, 7]]);
    oq(outer, [sx(SD), 7, zl(SD)], [sx(SD), 7, zr(SD)], [sx(SD), SYR, zr(SD)], [sx(SD), SYR, zl(SD)], [-1, 0, 0]);
    // side walls: vertical strips from the ground up to the stepped top profile
    const top = [[0, SS.fw]]; for (const R of srows) top.push([R.d0, R.y], [R.d1, R.y]); top.push([SD, SYT], [SD, SYR]);
    for (const [zf, sgn] of [[zl, -1], [zr, 1]]) {
      for (let i = 0; i < top.length - 1; i++) {
        const [d0, y0] = top[i], [d1, y1] = top[i + 1]; if (d1 - d0 < 1e-4) continue;
        oq(outer, [sx(d0), 0, zf(d0)], [sx(d1), 0, zf(d1)], [sx(d1), y1, zf(d1)], [sx(d0), y0, zf(d0)], [0, 0, sgn]);
      }
    }
  }

  // ---- meshes from the raw builders
  const stepsMat = M.concreteLight;
  const seatTex = seatTexture();
  M.rossSeats = weatherize(ctx, new THREE.MeshStandardMaterial({ map: seatTex, vertexColors: true, roughness: 0.55, metalness: 0.05 }));
  const rib = ribbonTexture();
  M.rossRibbon = nightMat(new THREE.MeshStandardMaterial({ map: rib, emissiveMap: rib, emissive: new THREE.Color('#ffffff'), roughness: 0.4 }), 0.7, 1.4);
  const addRaw = (R, mat, cast = true) => { const m = new THREE.Mesh(R.geo(), mat); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); group.add(m); return m; };
  M.rossBackWall = M.rossBackWall || weatherize(ctx, new THREE.MeshStandardMaterial({ map: M.concrete.map, color: '#8d8f92', roughness: 0.9 }), { wash: 0.3, photo: PHOTO.concrete });
  const stepsMesh = addRaw(steps, stepsMat), seatsMesh = addRaw(seats, M.rossSeats, false); addRaw(ribbon, M.rossRibbon, false);
  const blackMesh = addRaw(black, M.black), outerMesh = addRaw(outer, M.rossBackWall); addRaw(brickR, M.brickDark);
  const fb = new Raw();
  for (let i = 0; i < S.length - 1; i += 2) { const s0 = S[i], s1 = S[Math.min(i + 2, S.length - 1)]; oq(fb, P3(s0, 0, FW), P3(s1, 0, FW), P3(s1, D, YTOP), P3(s0, D, YTOP), [0, 1, 0]); }
  oq(fb, [SS.x0, SS.fw, zl(0)], [SS.x0, SS.fw, zr(0)], [sx(SD), SYT, zr(SD)], [sx(SD), SYT, zl(SD)], [1, 1, 0]);
  M.rossFarBowl = M.rossFarBowl || new THREE.MeshStandardMaterial({ color: '#a9a38c', roughness: 0.85 });
  const farBowl = new THREE.Mesh(fb.geo(), M.rossFarBowl); farBowl.name = 'rossFarBowl'; farBowl.castShadow = true;
  {
    const rim = customTex('rossAdeRim', 2048, 128, (g, w, h) => {
      g.fillStyle = '#0c0c0c'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = PURDUE_GOLD; g.font = '900 34px "Arial Black", sans-serif'; try { g.letterSpacing = '8px'; } catch { /* */ } g.fillText('ROHRMAN FIELD', w / 2, h * 0.26);
      g.font = '900 66px "Arial Black", sans-serif'; g.fillText('ROSS–ADE STADIUM', w / 2, h * 0.66);
      for (const x of [w * 0.12, w * 0.88]) { g.save(); g.translate(x, h / 2); g.transform(1, 0, -0.28, 1, 0, 0); g.scale(0.7, 0.7); g.fillStyle = PURDUE_GOLD; g.beginPath(); g.moveTo(-40, 60); g.lineTo(-40, -60); g.lineTo(18, -60); g.arc(18, -24, 36, -Math.PI / 2, Math.PI / 2); g.lineTo(-6, 12); g.lineTo(-6, 60); g.closePath(); g.fill(); g.fillStyle = '#0c0c0c'; g.beginPath(); g.arc(14, -24, 13, 0, Math.PI * 2); g.fill(); g.restore(); }
    });
    M.rossRim = M.rossRim || weatherize(ctx, nightMat(new THREE.MeshStandardMaterial({ map: rim, emissiveMap: rim, emissive: new THREE.Color('#ffffff'), roughness: 0.5 }), 0.05, 0.9), { snow: 0, wet: 0.5 });
    const Q = S.map((sg) => bowl(sg, D + 0.08)).map(([x, z]) => [x, z]).reverse();
    const g = stripAlong(Q, YRAIL - 3.4, YRAIL - 0.1, 0); const uv = g.attributes.uv; let Lq = 0; for (let i = 0; i < Q.length - 1; i++) Lq += Math.hypot(Q[i + 1][0] - Q[i][0], Q[i + 1][1] - Q[i][1]);
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Lq / 75);
    b.add('rossRim', g);
  }
  // gold stripe on top of the front wall (bowl)
  {
    const keep = S.filter((s) => !(s > sigT - TW + 1e-6 && s < sigT + TW - 1e-6));
    const segA = keep.filter((s) => s < sigT).map((s) => bowl(s, -0.03)), segB = keep.filter((s) => s > sigT).map((s) => bowl(s, -0.03));
    for (const seg of [segA, segB]) for (let i = 0; i < seg.length - 1; i++) b.add('goldPaint', beamGeo([seg[i][0], FW - 0.2, seg[i][1]], [seg[i + 1][0], FW - 0.2, seg[i + 1][1]], 0.05, 0.22));
    b.box('goldPaint', SS.x0 + 0.03, SS.fw - 0.2, (zl(0) + zr(0)) / 2, 0.05, 0.22, zr(0) - zl(0));
  }

  // ---- field + surround
  const fieldTex = fieldTexture();
  M.rossField = nightMat(new THREE.MeshStandardMaterial({ map: fieldTex, emissiveMap: fieldTex, emissive: new THREE.Color('#ffffff'), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 0, 0.62);
  weatherize(ctx, M.rossField, { wet: 0.6 });
  const fg = new THREE.PlaneGeometry(109.73, 48.77); fg.rotateX(-Math.PI / 2); fg.translate(0, 0.05, 0);
  const field = new THREE.Mesh(fg, M.rossField); field.receiveShadow = true; field.name = 'rossField'; group.add(field);
  const grassTex = customTex('rossAdeGrass', 256, 256, (g, w, h, r) => { g.fillStyle = '#4c7038'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '25,70,20' : '110,165,75'},${0.2 * r()})`; g.fillRect(r() * w, r() * h, 2, 2); } }, { size: [4, 4] });
  M.rossGrass = nightMat(new THREE.MeshStandardMaterial({ map: grassTex, emissiveMap: grassTex, emissive: new THREE.Color('#ffffff'), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 0, 0.5);
  weatherize(ctx, M.rossGrass, { wet: 0.6 });
  const sur = [[SS.x0 + 0.1, -WI + 0.1], [XC, -WI + 0.1]];
  for (let k = 1; k < 24; k++) { const ps = (k / 24) * Math.PI; sur.push([XC + (WI - 0.1) * Math.sin(ps), -(WI - 0.1) * Math.cos(ps)]); }
  sur.push([XC, WI - 0.1], [SS.x0 + 0.1, WI - 0.1]);
  add('rossGrass', capGeo(orientOut(sur), 0.035, true));
  // sideline track / team areas (synthetic turf strip) + benches
  for (const sz of [-1, 1]) {
    b.box('rossGrass', 0, 0.04, sz * 29.2, 70, 0.02, 7.5);
    for (let x = -20; x <= 20; x += 4.2) b.box('black', x, 0.25, sz * 29.6, 3.6, 0.5, 0.5);
    b.box('goldPaint', 0, 0.06, sz * 26.1, 70, 0.02, 0.15);
  }

  // ---- goal posts (offset slingshot, gold-yellow)
  M.goalPost = M.goalPost || weatherize(ctx, new THREE.MeshStandardMaterial({ color: '#ecdf1e', roughness: 0.45, metalness: 0.2 }));
  for (const sgn of [1, -1]) {
    const xe = sgn * 54.86, xb = sgn * (54.86 + 1.9);
    b.add('goalPost', xform(cylGeo(0.18, 0.2, 3.05, 12), xb, 3.05 / 2, 0));
    b.add('goalPost', beamGeo([xb, 3.05, 0], [xe, 3.05, 0], 0.22, 0.22));
    b.add('goalPost', xform(cylGeo(0.1, 0.1, 5.64, 10), xe, 3.05, 0, 0, Math.PI / 2));
    for (const sz of [-1, 1]) b.add('goalPost', xform(cylGeo(0.08, 0.09, 9.2, 10), xe, 3.05 + 4.6, sz * 2.82));
    b.box('black', xb, 1.0, 0, 0.8, 2.0, 0.8); // padding
    for (const sz of [-1, 1]) b.box('rossRibbon', xe, 12.4, sz * 2.82, 0.04, 1.0, 0.12); // wind streamers
  }

  // ---- video board behind the south stand (game-day photos): a very wide black board, sponsor/stat panels either
  // side of the main screen, gold PURDUE letters standing on top. The screen is a live canvas: gameday.js redraws it
  // (score, clock, broadcast view) through ctx.rossBoard; until then it shows a static Purdue frame.
  {
    const bx = SS.x1 - 4.5, bw = 45.8, bh = 17.3, by = SYR + 3.6; // 2020 Daktronics board: 150.33 x 56.75 ft
    const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 512;
    const bt = new THREE.CanvasTexture(cv); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = 8;
    drawBoardIdle(cv.getContext('2d'), cv.width, cv.height); bt.needsUpdate = true;
    M.rossBoard = nightMat(new THREE.MeshStandardMaterial({ map: bt, emissiveMap: bt, emissive: new THREE.Color('#ffffff'), roughness: 0.35 }), 0.9, 1.5);
    ctx.rossBoard = { canvas: cv, tex: bt, w: bw, h: bh };
    for (const sz of [-17, 0, 17]) { b.box('metalDark', bx - 0.8, by / 2, sz, 1.8, by, 1.8); b.box('concrete', bx - 0.8, 0.4, sz, 2.6, 0.8, 2.6); } // legs on footings
    for (const sz of [-8.5, 8.5]) b.add('metalDark', beamGeo([bx - 0.8, 2.0, sz * 2], [bx - 0.8, by - 0.6, 0], 0.4, 0.4)); // diagonal bracing between the legs
    b.box('black', bx, by + bh / 2, 0, 2.4, bh + 1.4, bw + 1.4);
    b.add('rossBoard', xform(new THREE.PlaneGeometry(bw, bh), bx + 1.22, by + bh / 2, 0, Math.PI / 2));
    // PURDUE letters on a slim black plinth on top of the board
    b.box('black', bx, by + bh + 1.0, 0, 1.6, 0.9, 17.5);
    const lt = customTex('rossAdeLetters', 1024, 192, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 176px "Arial Black", Impact, sans-serif';
      g.lineWidth = 10; g.strokeStyle = '#2a2414'; g.strokeText('PURDUE', w / 2, h / 2 + 6, w * 0.97);
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#e4cf94'); gr.addColorStop(1, '#b39a5c');
      g.fillStyle = gr; g.fillText('PURDUE', w / 2, h / 2 + 6, w * 0.97);
    }, { clamp: true });
    M.rossLetters = nightMat(new THREE.MeshStandardMaterial({ map: lt, alphaTest: 0.5, emissive: new THREE.Color('#e4cf94'), emissiveMap: lt, roughness: 0.4, metalness: 0.35 }), 0.04, 0.5);
    for (const [dx, ry] of [[0.55, Math.PI / 2], [-0.55, -Math.PI / 2]]) b.add('rossLetters', xform(new THREE.PlaneGeometry(18, 3.4), bx + dx, by + bh + 3.15, 0, ry));
    const back = customTex('rossAdeBack', 1024, 160, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = PURDUE_GOLD; g.font = '900 96px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ROSS–ADE STADIUM', w / 2, h / 2 + 4, w * 0.92); }, { clamp: true });
    M.rossBack = new THREE.MeshStandardMaterial({ map: back, roughness: 0.5 });
    b.add('rossBack', xform(new THREE.PlaneGeometry(34, 4.6), bx - 1.22, by + bh - 3.4, 0, -Math.PI / 2));
  }
  // ---- west press-box tower over the OSM west building
  let pressBase = null;
  for (const bd of data.buildings || []) {
    if (bd.lm !== 'rossAde') continue;
    const Lp = W2L(bd.p); const bb = Lp.reduce((acc, [x, z]) => ({ zmin: Math.min(acc.zmin, z), zmax: Math.max(acc.zmax, z) }), { zmin: Infinity, zmax: -Infinity });
    if (bb.zmax < -70 && bb.zmin < -90) pressBase = { P: orientOut(cleanPoly(Lp)), h: bd.h || 18.3, flat: bd.p };
  }
  const PBX0 = -46, PBX1 = 44, PZ0 = -100, PZ1 = -60, PY0 = 22.0; let PRESS_TOP = 42;
  {
    if (pressBase) {
      const Q = pressBase.P, hb = pressBase.h;
      add('brickDark', wallsGeo(Q, 0, hb - 1)); add('concreteLight', parapetGeos(Q, 0.3, hb - 1, hb, 0.1, 0.1)); add('roofFlat', capGeo(Q, hb - 1, true));
      add('concreteLight', bandGeos(Q, 0.1, 0, 1.0)); add('concreteLight', bandGeos(Q, 0.08, 6.0, 6.4)); add('concreteLight', bandGeos(Q, 0.08, 11.6, 12.0));
      facadeWindows(b, Q, { seed: 2, bay: 4.2, margin: 1.5, minLen: 4, glass: 'storefront', trim: 'concreteLight', litRatio: 0.7,
        skip: (e) => e.n[1] > 0.9, floors: [{ y: 1.4, h: 3.2, w: 3.0, lintel: 'none', surround: 0.15 }, { y: 7.2, h: 3.4, w: 3.0, lintel: 'none', surround: 0.15 }, { y: 12.8, h: 3.4, w: 3.0, lintel: 'none', surround: 0.15 }] });
    }
    // support columns + cantilever braces
    for (let x = PBX0 + 2; x <= PBX1 - 2; x += 11.25) {
      b.box('concreteLight', x, PY0 / 2, -80.5, 1.4, PY0, 1.4);
      b.box('concreteLight', x, PY0 / 2, -98.5, 1.4, PY0, 1.4);
      b.add('metalDark', beamGeo([x, 15.5, -80.3], [x, PY0, -63], 0.5, 0.7));
    }
    // four storeys: glass bands between white panel bands (photo "Ross-Ade stadium.jpg"), signage band on top
    const len = PBX1 - PBX0, cx = (PBX0 + PBX1) / 2, zf = -60, LH = 4.4;
    b.box('white', cx, PY0 - 0.35, (PZ0 + PZ1) / 2, len + 1, 0.7, PZ1 - PZ0 + 1); // soffit slab
    b.box('concreteLight', cx, PY0 + 2 * LH, (PZ0 + zf) / 2 - 0.4, len, 4 * LH, zf - PZ0 - 1.0); // enclosed volume behind the glass
    for (let k = 0; k < 4; k++) {
      const y = PY0 + k * LH;
      const g = new THREE.PlaneGeometry(len, 2.8); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 3.2, uv.getY(i) * 2.8 / 4.6);
      b.add('curtainLit', xform(g, cx, y + 0.2 + 1.4, zf));
      b.box('white', cx, y + 3.0 + 0.7, zf + 0.05, len + 0.4, 1.4, 0.4);
      for (let x = PBX0; x <= PBX1 + 0.01; x += 3.2) b.box('metalDark', x, y + 1.6, zf + 0.06, 0.12, 2.8, 0.12);
    }
    const PYT = PY0 + 4 * LH + 2.6; PRESS_TOP = PYT;
    b.box('white', cx, PYT - 1.3, (PZ0 + zf) / 2 - 0.2, len + 0.6, 2.6, zf - PZ0 - 0.4);
    b.box('white', cx, PYT + 0.3, (PZ0 + PZ1) / 2 + 0.6, len + 1.6, 0.6, PZ1 - PZ0 + 2.4); // roof slab
    const sign = customTex('rossAdeFascia2', 2048, 96, (g, w, h) => { g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8e2cf'; g.font = 'italic 900 58px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '8px'; } catch { /* */ } g.fillText('PURDUE UNIVERSITY', w / 4, h / 2 + 3); g.fillText('ROSS–ADE STADIUM', w * 0.75, h / 2 + 3); }, { clamp: true });
    M.rossFascia = nightMat(new THREE.MeshStandardMaterial({ map: sign, emissiveMap: sign, emissive: new THREE.Color('#ffffff'), roughness: 0.4 }), 0.1, 1.1);
    for (const [dx, u0] of [[-24, 0], [24, 0.5]]) { const g = new THREE.PlaneGeometry(30, 2.0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * 0.5); b.add('rossFascia', xform(g, cx + dx, PYT - 1.3, zf + 0.03)); }
    // roof light bar facing the field
    b.box('metalDark', cx, PYT + 2.4, zf + 0.5, len - 6, 0.5, 0.6);
    for (let x = PBX0 + 6; x <= PBX1 - 6; x += 7) {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, PYT + 3.2, zf + 0.9), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, 0, 0)), new THREE.Vector3(1, 1, 1));
      b.add('metalDark', boxGeo(4.0, 2.0, 0.4), m);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) b.add('floodlight', xform(new THREE.CircleGeometry(0.4, 8), -1.35 + i * 0.9, -0.45 + j * 0.9, 0.22), m);
    }
    const signW = customTex('rossAdeFasciaW', 1024, 96, (g, w, h) => { g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, w, h); g.fillStyle = PURDUE_GOLD; g.font = '900 78px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '40px'; } catch { /* */ } g.fillText('PURDUE', w / 2, h / 2 + 3); }, { clamp: true });
    M.rossFasciaW = nightMat(new THREE.MeshStandardMaterial({ map: signW, emissiveMap: signW, emissive: new THREE.Color('#ffffff'), roughness: 0.4 }), 0.1, 1.1);
    b.add('rossFasciaW', xform(new THREE.PlaneGeometry(36, 1.9), (PBX0 + PBX1) / 2, PYT - 2.2, PZ0 - 0.42, Math.PI));
    b.box('white', (PBX0 + PBX1) / 2, PY0 + 9.9, PZ0 + 0.4, PBX1 - PBX0, 19.8, 0.8);
    // stair / elevator cores at both ends
    for (const x of [PBX0 - 4, PBX1 + 4]) {
      b.box('concreteLight', x, (PYT + 2) / 2, -88, 7, PYT + 2, 12);
      b.box('metalDark', x, PYT + 2.2, -88, 7.4, 0.4, 12.4);
      for (let y = 3; y < PYT; y += 4) b.box('curtainDim', x, y + 1.2, -88 + 6.03, 1.2, 2.2, 0.05);
    }
    // antennae / broadcast gear on the roof
    for (const x of [-30, 0, 28]) { b.add('metal', xform(cylGeo(0.08, 0.12, 6, 6), x, PYT + 1, -90)); b.box('white', x + 4, PYT + 1.6, -88, 2.4, 1.2, 2.4); }
  }

  // slim floodlight poles at the open south corners
  for (const sz of [-1, 1]) {
    const px = SS.x1 + 2, pz = sz * (WI + 20);
    b.add('metalDark', xform(cylGeo(0.28, 0.55, 40, 8), px, 20, pz));
    // head frame: a ladder rack on the pole top carrying 2 x 4 LED fixtures aimed at the field centre
    const yaw = Math.atan2(-px, -pz), one = new THREE.Vector3(1, 1, 1);
    const hm = new THREE.Matrix4().compose(new THREE.Vector3(px, 40.4, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), one);
    for (const y of [-1.1, 1.1]) b.add('metalDark', xform(boxGeo(4.4, 0.22, 0.22), 0, y, 0.35), hm);
    for (const x of [-2.1, 2.1]) b.add('metalDark', xform(boxGeo(0.22, 2.6, 0.22), x, 0, 0.35), hm);
    b.add('metalDark', xform(boxGeo(0.5, 0.5, 0.6), 0, -0.6, 0.1), hm); // pole-top adapter
    for (const y of [-0.55, 0.55]) for (let k = 0; k < 4; k++) {
      const fm = hm.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(-1.5 + k, y, 0.75), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, 0, 0)), one));
      b.add('metalDark', xform(boxGeo(0.85, 0.7, 0.45), 0, 0, -0.22), fm); b.add('floodlight', new THREE.CircleGeometry(0.31, 10).translate(0, 0, 0.01), fm);
    }
  }

  // ---- east-side light frame (game-day photos): a row of tall dark columns behind the east stand carrying a
  // continuous LED light bar along the top, angled down at the field
  M.floodlight = nightMat(new THREE.MeshStandardMaterial({ color: '#f4f6ff', emissive: new THREE.Color('#eef3ff'), roughness: 0.3 }), 0.05, 4.0);
  const masts = [], HM = 44, ZM = WI + D + 1.6;
  {
    const X0 = -58, X1 = 50, N = 10;
    for (let i = 0; i < N; i++) {
      const x = X0 + (X1 - X0) * i / (N - 1);
      masts.push([x, ZM]);
      b.box('metalDark', x, HM / 2, ZM, 1.1, HM, 1.7);
      b.box('metalDark', x, HM * 0.62, ZM - 1.6, 0.5, 0.5, 3.2); // tie back into the stand frame
    }
    // light bar: a deep beam on top carrying two rows of individual LED fixtures (housing + lens) aimed at the field
    const L = X1 - X0 + 3, cx = (X0 + X1) / 2;
    b.box('metalDark', cx, HM + 0.5, ZM, L, 1.4, 1.9);
    b.box('metalDark', cx, HM - 2.6, ZM, L, 0.45, 0.45);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42, Math.PI, 0, 'YXZ')), one = new THREE.Vector3(1, 1, 1);
    for (const [yy, zz, off] of [[HM + 1.75, ZM - 0.35, 0], [HM - 0.55, ZM - 1.25, 1.2]]) {
      for (let x = X0 - 0.5 + off; x <= X1 + 0.5; x += 2.4) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, yy, zz), q, one);
        b.add('metalDark', xform(boxGeo(0.95, 0.75, 0.5), 0, 0, -0.25), m);
        b.add('floodlight', new THREE.CircleGeometry(0.34, 10).translate(0, 0, 0.01), m);
        b.add('metalDark', beamGeo([x, yy - 0.3, zz + 0.3], [x, yy - 0.3, ZM - (yy > HM ? 0 : 0.95)], 0.12, 0.12)); // yoke arm back to the bar
      }
    }
  }

  // ---- concourse plaza paving under the open south end & gates
  {
    const pl = orientOut([[XS + 1, -(WI + 24)], [XS + 1, WI + 24], [SS.x1 - 9, WI + 24], [SS.x1 - 9, -(WI + 24)]]);
    add('paving', capGeo(pl, 0.03, true));
    for (const sz of [-1, 1]) { // gate arches at the corner gaps
      const zc = sz * ((sz > 0 ? SS.zr1 : -SS.zl1) + WI) / 2 * 1, xg = SS.x1 - 2;
      b.box('brickDark', xg, 2.6, zc + sz * 0 - 6, 1.4, 5.2, 1.4); b.box('brickDark', xg, 2.6, zc + 6, 1.4, 5.2, 1.4);
      b.box('black', xg, 5.6, zc, 1.6, 1.2, 13.6);
      b.add('rossBack', xform(new THREE.PlaneGeometry(10, 1.1), xg - 0.81, 5.6, zc, -Math.PI / 2));
      b.add('rossBack', xform(new THREE.PlaneGeometry(10, 1.1), xg + 0.81, 5.6, zc, Math.PI / 2));
    }
  }

  // ---- end-zone banners on the front walls behind both end zones (lit by the field lights at night)
  {
    const bt = customTex('rossAdeBanners', 512, 512, (g, w, h) => {
      const half = w / 2;
      g.fillStyle = PURDUE_GOLD; g.fillRect(0, 0, half, h); g.fillStyle = '#111'; g.fillRect(half, 0, half, h);
      const P = (cx, cy, s, col, hole) => { g.save(); g.translate(cx, cy); g.transform(1, 0, -0.28, 1, 0, 0); g.scale(s, s); g.fillStyle = col; g.beginPath(); g.moveTo(-40, 60); g.lineTo(-40, -60); g.lineTo(18, -60); g.arc(18, -24, 36, -Math.PI / 2, Math.PI / 2); g.lineTo(-6, 12); g.lineTo(-6, 60); g.closePath(); g.fill(); g.fillStyle = hole; g.beginPath(); g.arc(14, -24, 13, 0, Math.PI * 2); g.fill(); g.restore(); };
      P(half / 2, h * 0.38, 1.4, '#111', PURDUE_GOLD); P(half * 1.5, h * 0.38, 1.4, PURDUE_GOLD, '#111');
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 40px "Arial Black", sans-serif';
      g.fillStyle = '#111'; g.fillText('BOILER UP!', half / 2, h * 0.8); g.fillStyle = PURDUE_GOLD; g.fillText('PURDUE', half * 1.5, h * 0.8);
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8);
    });
    M.rossBanner = weatherize(ctx, nightMat(new THREE.MeshStandardMaterial({ map: bt, emissiveMap: bt, emissive: new THREE.Color('#ffffff'), roughness: 0.7 }), 0, 0.35), { snow: 0 });
    const banner = (x, z, ry, k) => {
      const g = new THREE.PlaneGeometry(2.0, 2.7); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5 + (k % 2) * 0.5);
      b.add('rossBanner', xform(g, x, 1.65, z, ry));
    };
    for (let k = 0; k < 9; k++) { // north curve
      const ps = Math.PI / 2 + (k - 4) * 0.2; if (Math.abs(k - 4) < 1) continue; // tunnel mouth at the centre
      const [x, z, nx, nz] = bowl(Lstr + ps * WI, -0.06); banner(x, z, Math.atan2(-nx, -nz), k);
    }
    for (let k = 0; k < 8; k++) banner(SS.x0 + 0.06, -21 + k * 6, Math.PI / 2, k + 1); // south stand front wall
  }

  // ---- 2019 LED ribbon board above the north end-zone seating (575 x 10 ft), standing on the top rail, facing the
  // field; black cabinet back/top/ends, short posts down onto the rail cap
  const RIB_HS = 0.5 * (175 / (WI + D)) * WI; // half-span in inner-line arc length (sigma)
  {
    const s0 = sigT - RIB_HS, s1 = sigT + RIB_HS, NSEG = 40; const y0 = YRAIL + 0.45, y1 = y0 + 3.05;
    const fr = new Raw(), bk = new Raw(); let u = 0;
    for (let i = 0; i < NSEG; i++) {
      const a = s0 + ((s1 - s0) * i) / NSEG, c = s0 + ((s1 - s0) * (i + 1)) / NSEG; const [, , nx, nz] = bowl((a + c) / 2, 0); const inw = [-nx, 0, -nz];
      const F0 = P3(a, D - 0.32, y0), F1 = P3(c, D - 0.32, y0), G0 = P3(a, D - 0.02, y0), G1 = P3(c, D - 0.02, y0); const l = Math.hypot(...sub(F1, F0));
      oq(fr, F0, F1, P3(c, D - 0.32, y1), P3(a, D - 0.32, y1), inw, [[u / 96, 0], [(u + l) / 96, 0], [(u + l) / 96, 1], [u / 96, 1]]); u += l;
      oq(bk, G0, G1, P3(c, D - 0.02, y1), P3(a, D - 0.02, y1), [nx, 0, nz]);
      oq(bk, P3(a, D - 0.32, y1), P3(c, D - 0.32, y1), P3(c, D - 0.02, y1), P3(a, D - 0.02, y1), [0, 1, 0]);
      oq(bk, F0, F1, G1, G0, [0, -1, 0]);
    }
    for (const [s, sg] of [[s0, -1], [s1, 1]]) { const [, , nx, nz] = bowl(s, 0); const t = [-nz * sg, 0, nx * sg]; oq(bk, P3(s, D - 0.32, y0), P3(s, D - 0.02, y0), P3(s, D - 0.02, y1), P3(s, D - 0.32, y1), t); }
    for (let s = s0 + 1; s < s1; s += (s1 - s0) / 14) { const [x, z] = bowl(s, D - 0.17); b.box('metalDark', x, (YRAIL + y0) / 2, z, 0.3, y0 - YRAIL + 0.02, 0.3); }
    b.add('rossRibbon', fr.geo()); b.add('black', bk.geo());
  }
  // ---- flags on the top rim (waving: vertex shader on uTime)
  {
    const ft = customTex('rossAdeFlags', 512, 128, (g, w, h) => {
      const c = w / 4;
      g.fillStyle = PURDUE_GOLD; g.fillRect(0, 0, c, h); g.fillStyle = '#111'; g.fillRect(c, 0, c, h); g.fillStyle = '#fff'; g.fillRect(2 * c, 0, c, h);
      for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#fff' : '#b22234'; g.fillRect(3 * c, (i * h) / 13, c, h / 13 + 1); }
      g.fillStyle = '#3c3b6e'; g.fillRect(3 * c, 0, c * 0.42, h * 0.54);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 64px "Arial Black", sans-serif';
      g.fillStyle = '#111'; g.fillText('P', c / 2, h / 2 + 4); g.fillStyle = PURDUE_GOLD; g.fillText('P', 1.5 * c, h / 2 + 4); g.fillStyle = '#1b1b1b'; g.font = '900 46px "Arial Black", sans-serif'; g.fillText('B1G', 2.5 * c, h / 2 + 3);
    });
    const fm = new THREE.MeshStandardMaterial({ map: ft, side: THREE.DoubleSide, roughness: 0.8 });
    const uT = ctx.uniforms?.uTime || { value: 0 };
    fm.onBeforeCompile = (sh) => {
      sh.uniforms.uTimeB = uT;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTimeB;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  { float uL = clamp( fract( uv.x * 4.0 - 0.0005 ) * 1.002, 0.0, 1.0 );
    float ph = position.x * 0.37 + position.z * 0.23;
    transformed += normal * ( sin( uL * 7.0 - uTimeB * 5.5 + ph ) * 0.2 * uL ); }`);
    };
    fm.customProgramCacheKey = () => 'flagB1';
    M.rossFlag = fm;
    const flag = (x, z, nx, nz, cell, ybase) => {
      b.add('metal', xform(cylGeo(0.05, 0.07, 7.5, 6), x, ybase + 3.75, z));
      b.add('gold', xform(new THREE.SphereGeometry(0.12, 6, 4), x, ybase + 7.6, z));
      const g = new THREE.PlaneGeometry(2.4, 1.5, 8, 1); g.translate(1.2, 0, 0); const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (cell + 0.004 + uv.getX(i) * 0.992) / 4);
      b.add('rossFlag', xform(g, x, ybase + 6.6, z, Math.atan2(nx, nz) + Math.PI / 2)); // flies parallel to the rim
    };
    let k = 0;
    for (let s = 10; s < Ltot - 5; s += 24, k++) { if (Math.abs(s - sigT) < RIB_HS + 2) continue; const [x, z, nx, nz] = bowl(s, D - 0.15); flag(x, z, nx, nz, k % 3 === 2 ? 2 : k % 2, YRAIL); }
    for (const zz of [-20, 0, 20]) flag(SS.x1 + 0.2, zz, -1, 0, zz === 0 ? 3 : 0, SYR);
  }

  // ---- floodlight cones: additive light shafts from each mast head onto the field (night only)
  {
    const R = new Raw(true);
    for (const [x, y, z] of [[-27, HM + 1.4, ZM], [27, HM + 1.4, ZM], [-24, PRESS_TOP + 3, -60], [22, PRESS_TOP + 3, -60]]) {
      const A = [x, y, z], T = [x * 0.3, 0.1, z * 0.3];
      const ax = sub(T, A); const L = Math.hypot(...ax); const u = ax.map((v) => v / L);
      let e1 = cross(u, [0, 1, 0]); const l1 = Math.hypot(...e1); e1 = e1.map((v) => v / l1); const e2 = cross(u, e1);
      const rb = 24, n = 20;
      for (let i = 0; i < n; i++) {
        const t0 = (i / n) * Math.PI * 2, t1 = ((i + 1) / n) * Math.PI * 2;
        const P0 = [0, 1, 2].map((j) => T[j] + (e1[j] * Math.cos(t0) + e2[j] * Math.sin(t0)) * rb), P1 = [0, 1, 2].map((j) => T[j] + (e1[j] * Math.cos(t1) + e2[j] * Math.sin(t1)) * rb);
        P0[1] = Math.max(0.1, P0[1]); P1[1] = Math.max(0.1, P1[1]);
        R.p.push(...A, ...P0, ...P1); R.n.push(0, 1, 0, 0, 1, 0, 0, 1, 0); R.u.push(0.5, 1, 0, 0, 1, 0);
        R.c.push(1.0, 0.96, 0.86, 0.06, 0.06, 0.05, 0.06, 0.06, 0.05);
      }
    }
    const cm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
    nightOpacity(cm, 0.16);
    const cones = new THREE.Mesh(R.geo(), cm); cones.name = 'rossLightCones'; cones.renderOrder = 10; cones.frustumCulled = true; group.add(cones);
  }

  const meshes = b.build(group, M, { noCast: ['rossBanner', 'rossFlag', 'curtainLit', 'curtainDim', 'storefrontLit', 'storefrontDim', 'lamp', 'paving', 'rossGrass', 'floodlight', 'rossBoard', 'rossFascia', 'rossFasciaW', 'rossBack'] });
  lodify(group, meshes, ['white', 'concreteLight', 'curtainLit', 'rossBoard', 'brickDark', 'roofFlat', 'rossRim'], { dist: 330, extraFar: [farBowl, outerMesh, blackMesh, field] });
  void seatsMesh; void stepsMesh;
  group.updateMatrixWorld(true);

  // ---- colliders (world space): stand segments with walk-in gaps + tunnel
  const col = (Ploc, y0, y1) => ctx.collide.addPolygon(L2W(Ploc), y0, y1);
  const quadAt = (sa, sb) => [bowl(sa, 0), bowl(sb, 0), bowl(sb, D), bowl(sa, D)].map(([x, z]) => [x, z]);
  for (let s = 0; s < Lstr - 0.01; s += Lstr / 4) { col(quadAt(s, Math.min(Lstr, s + Lstr / 4)), 0, YRAIL); col(quadAt(Ltot - Math.min(Lstr, s + Lstr / 4), Ltot - s), 0, YRAIL); }
  const tg = Math.asin(TW / WI) * WI; // tunnel gap at the inner edge
  const cuts = [Lstr]; for (let k = 1; k < 12; k++) cuts.push(Lstr + (k / 12) * Lcur); cuts.push(Lstr + Lcur);
  for (let k = 0; k < cuts.length - 1; k++) {
    let a0 = cuts[k], a1 = cuts[k + 1];
    if (a1 <= sigT - tg || a0 >= sigT + tg) { col(quadAt(a0, a1), 0, YRAIL); continue; }
    if (a0 < sigT - tg) col(quadAt(a0, sigT - tg), 0, YRAIL);
    if (a1 > sigT + tg) col(quadAt(sigT + tg, a1), 0, YRAIL);
  }
  { // tunnel side walls + roof slab over the tunnel
    const x0 = XC + Math.sqrt(WI * WI - TW * TW), x1 = XC + Math.sqrt((WI + D) ** 2 - TW * TW), [wx, wz] = L2W([[(x0 + x1) / 2, 0]]);
    for (const sz of [-1, 1]) { const [px, pz] = L2W([[(x0 + x1) / 2, sz * (TW + 0.25)]]); ctx.collide.addBox(px, pz, x1 - x0, 0.5, -AF, 0, YRAIL); }
    ctx.collide.addBox(wx, wz, x1 - x0, 2 * TW, -AF, 3.4, YRAIL);
  }
  col([[SS.x0, zl(0)], [SS.x0, zr(0)], [SS.x1, zr(SD)], [SS.x1, zl(SD)]], 0, SYR);
  if (pressBase) ctx.collide.addPolygon(pressBase.flat, 0, pressBase.h);
  for (const x of [PBX0 - 4, PBX1 + 4]) { const [px, pz] = L2W([[x, -88]]); ctx.collide.addBox(px, pz, 7, 12, -AF, 0, PY0 + 16); }
  for (const sgn of [1, -1]) { const [px, pz] = L2W([[sgn * (54.86 + 1.9), 0]]); ctx.collide.addCircle(px, pz, 0.5, 0, 3.1); }
  for (const sz of [-9, 9]) { const [px, pz] = L2W([[SS.x1 - 5, sz]]); ctx.collide.addCircle(px, pz, 1.0, 0, 30); }
  for (const [x, z] of masts) { const [px, pz] = L2W([[x, z]]); ctx.collide.addCircle(px, pz, 0.8, 0, HM); }

  label(ctx, 'Ross–Ade Stadium', lm ? lm.x : CX, lm ? lm.z : CZ, 190);
  void rnd; void W2L;
  return { group, update() { updateNight(ctx); } };
}
