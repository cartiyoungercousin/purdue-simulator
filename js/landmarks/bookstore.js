// University Book Store (NE corner of State St & Grant St) — 2-storey commercial block: red-brick ground floor
// with big storefronts, tan stucco (EIFS) upper storey with cornice, pilasters and curved parapets, tan striped
// standing-seam awnings over the street fronts, and the octagonal glass corner tower (display window with a
// mannequin, glazed lantern, stucco cap) facing the intersection. Built in world coordinates.
import {
  THREE, getMats, Bucket, cleanPoly, orientOut, toLocal, edgesOf, wallsGeo, capGeo, bandGeos, corniceGeos, parapetGeos,
  frameM, boxGeo, cylGeo, xform, polyFace, customTex, nightMat, updateNight, label, weatherize, PURDUE_GOLD, rectFrameGeo, lodify, PHOTO,
} from './_sharedB.js';

const INTERSECTION = [314.6, 364.7];

function stuccoTex() {
  return customTex('ubsStucco', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#cdb38c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,245,225' : '120,95,60'},${0.09 * r()})`; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
    for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h, rr = 10 + r() * 40; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(140,110,70,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); }
  }, { size: [3, 3] });
}
function awningTex() {
  return customTex('ubsAwning', 256, 128, (g, w, h) => {
    const n = 8;
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#c6b386' : '#d6c69e'; g.fillRect((i * w) / n, 0, w / n + 1, h); g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect((i * w) / n, 0, 2, h); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect((i * w) / n + 3, 0, 2, h); }
  }, { size: [3.6, 1.8] });
}
function letteringTex(key, color) {
  return customTex(key, 1024, 400, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 150px "Times New Roman", Georgia, serif'; try { g.letterSpacing = '6px'; } catch { /* */ }
    g.fillText('UNIVERSITY', w / 2, h * 0.28); g.fillText('BOOK STORE', w / 2, h * 0.74);
  }, { clamp: true });
}

export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const group = new THREE.Group(); group.name = 'University Book Store';
  const P = orientOut(cleanPoly(toLocal(lm.p, 0, 0, 0)));
  const b = new Bucket();
  const add = (k, gs) => b.add(k, gs);

  // ---- materials
  // tan EIFS stucco: the photo concrete set, desaturated and tinted warm tan, at a fine scale
  const STUCCO = { ...PHOTO.concrete, tile: [2.0, 2.0], desat: 0.85, tint: [1.42, 1.15, 0.82], nrm: 0.35 };
  if (!M.ubsStucco) {
    M.ubsStucco = weatherize(ctx, new THREE.MeshStandardMaterial({ map: stuccoTex(), roughness: 0.9 }), { wash: 0.7, photo: STUCCO });
    M.ubsStuccoDark = weatherize(ctx, new THREE.MeshStandardMaterial({ map: stuccoTex(), color: '#d9cbb3', roughness: 0.9 }), { wash: 0.6, photo: STUCCO });
    M.ubsAwning = weatherize(ctx, new THREE.MeshStandardMaterial({ map: awningTex(), roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide }));
    M.ubsGlass = nightMat(new THREE.MeshStandardMaterial({ color: '#cfe3ec', transparent: true, opacity: 0.3, roughness: 0.04, metalness: 0.3, depthWrite: false, emissive: new THREE.Color('#ffe6bf') }), 0, 0.1);
    M.ubsInterior = nightMat(new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: 0.8, emissive: new THREE.Color('#fff0d8') }), 0.25, 1.0);
    M.ubsRed = nightMat(new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.4, emissive: new THREE.Color('#ff2a3a') }), 0.2, 1.6);
    M.ubsLetters = weatherize(ctx, new THREE.MeshStandardMaterial({ map: letteringTex('ubsLetters', '#e6dcc6'), transparent: true, alphaTest: 0.4, roughness: 0.6 }), { wash: 0.9, snow: 0 });
    M.ubsLetterShadow = new THREE.MeshBasicMaterial({ map: letteringTex('ubsLettersSh', '#1e1410'), transparent: true, alphaTest: 0.4, opacity: 0.55 });
    M.ubsHoodie = weatherize(ctx, new THREE.MeshStandardMaterial({ color: '#b9c0c8', roughness: 0.85 }));
    M.ubsBlue = weatherize(ctx, new THREE.MeshStandardMaterial({ color: '#1f4e9b', roughness: 0.5, metalness: 0.3 }));
  }

  // ---- corner tower position: the footprint vertex/chamfer nearest the intersection, pushed inward
  let ci = 0, cd = Infinity;
  P.forEach(([x, z], i) => { const d = Math.hypot(x - INTERSECTION[0], z - INTERSECTION[1]); if (d < cd) { cd = d; ci = i; } });
  const Pa = P[ci];
  // if the corner is chamfered, use the chamfer midpoint
  const nb = [P[(ci + 1) % P.length], P[(ci - 1 + P.length) % P.length]].sort((u, v) => Math.hypot(u[0] - Pa[0], u[1] - Pa[1]) - Math.hypot(v[0] - Pa[0], v[1] - Pa[1]))[0];
  const cham = Math.hypot(nb[0] - Pa[0], nb[1] - Pa[1]) < 6 ? [(nb[0] + Pa[0]) / 2, (nb[1] + Pa[1]) / 2] : Pa;
  const toI = [INTERSECTION[0] - cham[0], INTERSECTION[1] - cham[1]]; const li = Math.hypot(...toI); const dirI = [toI[0] / li, toI[1] / li];
  const AP = 4.2; // tower apothem
  const C = [cham[0] - dirI[0] * 3.65, cham[1] - dirI[1] * 3.65];
  const th0 = Math.atan2(dirI[1], dirI[0]) - Math.PI / 8; // a flat facet faces the intersection
  const oct = (ap, rot = th0) => [...Array(8)].map((_, k) => { const t = rot + (k * Math.PI) / 4, R = ap / Math.cos(Math.PI / 8); return [C[0] + Math.cos(t) * R, C[1] + Math.sin(t) * R]; });
  const RT = AP / Math.cos(Math.PI / 8) + 0.3;

  // ---- main walls, edge by edge, trimmed where the tower stands
  const H1 = 4.7, H2 = 9.0, HP = 10.0;
  const segs = [];
  for (const e of edgesOf(P)) {
    // portions of this edge outside the tower circle
    const fx = e.a[0] - C[0], fz = e.a[1] - C[1]; const bq = 2 * (fx * e.d[0] + fz * e.d[1]), cq = fx * fx + fz * fz - RT * RT; const disc = bq * bq - 4 * cq;
    let parts = [[0, e.len]];
    if (disc > 0) { const s1 = (-bq - Math.sqrt(disc)) / 2, s2 = (-bq + Math.sqrt(disc)) / 2; parts = [[0, Math.min(e.len, s1)], [Math.max(0, s2), e.len]].filter(([u, v]) => v - u > 0.05); }
    for (const [u, v] of parts) segs.push({ e, a: [e.a[0] + e.d[0] * u, e.a[1] + e.d[1] * u], b: [e.a[0] + e.d[0] * v, e.a[1] + e.d[1] * v], len: v - u });
  }
  const street = (e) => e.n[1] > 0.85 || e.n[0] < -0.85; // State St (south) and Grant St (west) fronts
  for (const s of segs) {
    const Q = [s.a, s.b];
    add('brick', wallsGeo(Q, 0, H1, false)); add('ubsStucco', wallsGeo(Q, H1, H2 + 0.05, false));
  }
  add('lime', bandGeos(P, 0.1, 0, 0.45));
  add('ubsStuccoDark', bandGeos(P, 0.12, H1 - 0.05, H1 + 0.3));
  add('ubsStuccoDark', corniceGeos(P, H2 - 0.55, [[0.1, 0.18], [0.22, 0.14], [0.36, 0.2]]));
  add('ubsStucco', parapetGeos(P, 0.3, H2, HP, 0.12, 0.12));
  add('roofFlat', capGeo(P, H2, true));
  b.box('metal', 345, H2 + 0.8, 330, 4, 1.6, 3); b.box('metalDark', 338, H2 + 0.6, 340, 3, 1.2, 2.2);

  // ---- street fronts: pilasters, storefronts, doors, awnings, upper panels, lettering, curved parapets
  for (const s of segs) {
    const e = s.e; if (!street(e) || s.len < 3) continue;
    const nearTowerEnd = Math.hypot(s.a[0] - C[0], s.a[1] - C[1]) < Math.hypot(s.b[0] - C[0], s.b[1] - C[1]) ? 0 : 1;
    const bays = Math.max(1, Math.round(s.len / 6.4)); const bw = s.len / bays;
    for (let k = 0; k <= bays; k++) { // pilasters
      const t = k * bw; const m = frameM(s.a[0] + e.d[0] * t + e.n[0] * 0.18, 0, s.a[1] + e.d[1] * t + e.n[1] * 0.18, e.n[0], e.n[1]);
      b.add('brick', xform(boxGeo(0.8, H1, 0.36), 0, H1 / 2, 0), m);
      b.add('ubsStucco', xform(boxGeo(0.8, HP + 0.35 - H1, 0.36), 0, (HP + 0.35 + H1) / 2, 0), m);
      b.add('ubsStuccoDark', xform(boxGeo(1.0, 0.3, 0.46), 0, HP + 0.45, 0), m);
    }
    for (let k = 0; k < bays; k++) {
      const t = (k + 0.5) * bw; const m = frameM(s.a[0] + e.d[0] * t, 0, s.a[1] + e.d[1] * t, e.n[0], e.n[1]);
      const T = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
      const towerBay = (nearTowerEnd === 0 ? k === 0 : k === bays - 1);
      if (towerBay) { // brick panel with raised serif lettering
        b.add('ubsLetterShadow', new THREE.PlaneGeometry(Math.min(bw - 1.2, 4.4), 1.75), T(0.05, 2.55, 0.04));
        b.add('ubsLetters', new THREE.PlaneGeometry(Math.min(bw - 1.2, 4.4), 1.75), T(0, 2.6, 0.08));
      } else if (e.n[0] < -0.85) { // Grant St side (photo): punched windows in the brick, one door
        for (const x of [-bw / 4, bw / 4]) {
          b.add('storefrontLit', new THREE.PlaneGeometry(1.4, 2.3), T(x, 2.35, 0.03));
          b.add('metalDark', rectFrameGeo(1.4, 2.3, 0.07, 0.07), T(x, 1.2, 0.03));
          b.add('lime', boxGeo(1.7, 0.12, 0.25), T(x, 1.14, 0.1));
        }
        if (k % 3 === 1) { b.add('black', new THREE.PlaneGeometry(1.2, 2.5), T(0, 1.25, 0.05)); b.add('metal', boxGeo(0.04, 0.5, 0.06), T(0.3, 1.2, 0.09)); }
      } else {
        const gw = bw - 1.3;
        b.add('storefrontLit', new THREE.PlaneGeometry(gw, 3.3), T(0, 0.65 + 1.65, 0.03));
        b.add('metalDark', boxGeo(gw + 0.2, 0.12, 0.12), T(0, 3.98, 0.06)); b.add('metalDark', boxGeo(gw + 0.2, 0.12, 0.12), T(0, 0.62, 0.06));
        for (const x of [-gw / 2, -gw / 6, gw / 6, gw / 2]) b.add('metalDark', boxGeo(0.1, 3.4, 0.12), T(x, 2.3, 0.06));
        b.add('metalDark', boxGeo(gw, 0.06, 0.08), T(0, 3.2, 0.06));
        if (k % 2 === 1) { b.add('black', new THREE.PlaneGeometry(1.8, 2.6), T(0, 1.3, 0.05)); b.add('metal', boxGeo(0.04, 0.6, 0.06), T(0.2, 1.2, 0.09)); }
        if (k === 1 || (bays <= 2 && k === 0)) { // generic red "C" logo sign in a window
          b.add('ubsRed', new THREE.TorusGeometry(0.32, 0.08, 6, 20, Math.PI * 1.6).rotateZ(Math.PI * 0.2), T(gw / 2 - 0.8, 3.0, 0.06));
        }
      }
      // tan striped standing-seam awning sloping out over the storefront
      const aw = bw - 0.9, y1 = 5.55, y0 = 4.35, out = 1.9;
      const A = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(m); return [v.x, v.y, v.z]; };
      add('ubsAwning', polyFace([A(-aw / 2, y1, 0.05), A(aw / 2, y1, 0.05), A(aw / 2, y0, out), A(-aw / 2, y0, out)], [e.n[0], 1, e.n[1]]));
      add('ubsAwning', polyFace([A(-aw / 2, y0, out), A(aw / 2, y0, out), A(aw / 2, y0 - 0.28, out), A(-aw / 2, y0 - 0.28, out)], [e.n[0], 0, e.n[1]]));
      for (const sx of [-1, 1]) add('ubsAwning', polyFace([A(sx * aw / 2, y1, 0.05), A(sx * aw / 2, y0, out), A(sx * aw / 2, y0 - 0.28, out), A(sx * aw / 2, y0 - 0.28, 0.05)], [e.d[0] * sx, 0, e.d[1] * sx]));
      // recessed panel on the stucco upper storey
      b.add('ubsStuccoDark', boxGeo(bw - 1.8, 2.2, 0.06), T(0, 6.85, 0.03));
    }
    // curved decorative parapet rising toward the tower
    const tEnd = nearTowerEnd === 0 ? s.a : s.b, away = nearTowerEnd === 0 ? 1 : -1;
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(5.2, 0); sh.lineTo(5.2, 0.15); sh.quadraticCurveTo(2.0, 0.25, 1.0, 1.7); sh.lineTo(0, 1.7); sh.lineTo(0, 0);
    const pg = new THREE.ExtrudeGeometry(sh, { depth: 0.4, bevelEnabled: false, curveSegments: 6 });
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(e.d[0] * away, 0, e.d[1] * away), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-e.d[1] * away, 0, e.d[0] * away));
    m.setPosition(tEnd[0] + e.n[0] * 0.2 - e.n[0] * 0.2, HP + 0.25, tEnd[1]); // depth runs along the wall normal
    const fix = new THREE.Matrix4().makeTranslation(0, 0, -0.2);
    b.add('ubsStucco', pg, m.multiply(fix));
  }

  // ---- octagonal corner tower
  const O = orientOut(oct(AP)), Oin = orientOut(oct(AP - 0.35)), L2 = orientOut(oct(3.0));
  const facing = (k) => { const t = th0 + (k + 0.5) * (Math.PI / 4); const n = [Math.cos(t), Math.sin(t)]; return n[0] * dirI[0] + n[1] * dirI[1] > 0.3; };
  const facets = [...Array(8)].map((_, k) => { const t = th0 + (k + 0.5) * (Math.PI / 4); const ap = AP; return { k, n: [Math.cos(t), Math.sin(t)], mid: [C[0] + Math.cos(t) * ap, C[1] + Math.sin(t) * ap], w: 2 * AP * Math.tan(Math.PI / 8) }; });
  const YG0 = 0.65, YG1 = 9.6, YB1 = 12.2, YL0 = 12.6, YL1 = 15.4, YC = 16.4;
  // glass display storeys (street facets transparent, others stucco), with interior room and mannequin
  for (const f of facets) {
    const m = frameM(f.mid[0], 0, f.mid[1], f.n[0], f.n[1]);
    const T = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    if (facing(f.k)) {
      b.add('ubsGlass', new THREE.PlaneGeometry(f.w - 0.5, YG1 - YG0), T(0, (YG0 + YG1) / 2, 0.02));
      for (const y of [YG0, 4.75, 7.3, YG1]) b.add('metal', boxGeo(f.w - 0.4, 0.12, 0.14), T(0, y, 0.06));
      b.add('metal', boxGeo(0.08, YG1 - YG0, 0.1), T(0, (YG0 + YG1) / 2, 0.06));
    } else {
      b.add('ubsStucco', boxGeo(f.w, YG1, 0.1), T(0, YG1 / 2, -0.04));
    }
    // stucco band storey with a horizontal window strip
    b.add('curtainLit', new THREE.PlaneGeometry(f.w - 0.7, 0.9), T(0, 10.9, 0.03));
    // glazed lantern
  }
  add('brick', wallsGeo(O, 0, YG0)); add('ubsStucco', wallsGeo(O, YG1, YB1)); add('ubsStuccoDark', bandGeos(O, 0.18, YG1, YG1 + 0.3));
  add('ubsStuccoDark', corniceGeos(O, YB1 - 0.35, [[0.12, 0.15], [0.3, 0.2]]));
  add('ubsStucco', capGeo(O, YB1 + 0.0, true));
  for (const p of O) { b.add('ubsStucco', xform(boxGeo(0.62, YB1, 0.62), p[0], YB1 / 2, p[1], Math.atan2(p[0] - C[0], p[1] - C[1]))); }
  // interior display room (lit), mid-level floor, mannequin in Purdue hoodie
  add('ubsInterior', wallsGeo(Oin.slice().reverse(), YG0, YG1));
  add('ubsInterior', capGeo(Oin, YG1 - 0.05, false));
  add('wood', capGeo(Oin, YG0, true));
  add('white', wallsGeo(orientOut(oct(2.6, th0)).filter(() => true), 4.55, 4.75));
  add('white', capGeo(orientOut(oct(2.6)), 4.75, true)); add('white', capGeo(orientOut(oct(2.6)), 4.55, false));
  {
    const mx = C[0] + dirI[0] * 2.4, mz = C[1] + dirI[1] * 2.4, ry = Math.atan2(dirI[0], dirI[1]);
    const mm = new THREE.Matrix4().compose(new THREE.Vector3(mx, YG0, mz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
    b.add('white', xform(cylGeo(0.35, 0.4, 0.25, 12), 0, 0, 0), mm.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.125, 0)));
    for (const sx of [-1, 1]) b.add('black', xform(new THREE.CapsuleGeometry(0.075, 0.75, 3, 8), sx * 0.11, 0.75, 0), mm);
    b.add('ubsHoodie', xform(new THREE.CapsuleGeometry(0.19, 0.5, 4, 10), 0, 1.45, 0, 0, 0, 0, 1.15, 1, 0.75), mm);
    for (const sx of [-1, 1]) b.add('ubsHoodie', xform(new THREE.CapsuleGeometry(0.06, 0.55, 3, 8), sx * 0.27, 1.38, 0, 0, 0, sx * 0.12), mm);
    b.add('white', xform(new THREE.SphereGeometry(0.12, 10, 8), 0, 1.98, 0), mm);
    b.add('goldPaint', xform(boxGeo(0.22, 0.2, 0.02), 0, 1.5, 0.15), mm); // gold chest print
  }
  // lantern level + stucco cap
  add('ubsStuccoDark', wallsGeo(L2, YB1, YL0));
  for (let k = 0; k < 8; k++) {
    const t = th0 + (k + 0.5) * (Math.PI / 4), n = [Math.cos(t), Math.sin(t)], w = 2 * 3.0 * Math.tan(Math.PI / 8);
    const m = frameM(C[0] + n[0] * 3.0, 0, C[1] + n[1] * 3.0, n[0], n[1]);
    b.add('curtainLit', new THREE.PlaneGeometry(w - 0.2, YL1 - YL0), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, (YL0 + YL1) / 2, 0.01)));
    b.add('metal', boxGeo(w, 0.1, 0.1), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, (YL0 + YL1) / 2 + 0.4, 0.05)));
  }
  for (const p of L2) b.add('ubsStucco', xform(boxGeo(0.35, YL1 - YL0 + 0.1, 0.35), p[0], (YL0 + YL1) / 2, p[1], Math.atan2(p[0] - C[0], p[1] - C[1])));
  add('ubsStucco', wallsGeo(L2, YL1, YC));
  add('ubsStuccoDark', corniceGeos(L2, YC - 0.4, [[0.15, 0.15], [0.4, 0.25]]));
  add('roofFlat', capGeo(L2, YC, true));
  add('ubsStucco', parapetGeos(orientOut(oct(3.4)), 0.25, YC, YC + 0.45, 0.06, 0.08));

  // ---- sidewalk furniture: bike racks (Grant St), trash bin and mailbox (State St)
  const westE = edgesOf(P).filter((e) => e.n[0] < -0.85).sort((p, q) => q.len - p.len)[0];
  const southE = edgesOf(P).filter((e) => e.n[1] > 0.85).sort((p, q) => q.len - p.len)[0];
  if (westE) for (let k = 0; k < 4; k++) {
    const s = westE.len * 0.35 + k * 1.1, x = westE.a[0] + westE.d[0] * s + westE.n[0] * 2.6, z = westE.a[1] + westE.d[1] * s + westE.n[1] * 2.6;
    const ry = Math.atan2(westE.n[0], westE.n[1]);
    b.add('metal', xform(new THREE.TorusGeometry(0.38, 0.03, 6, 12, Math.PI), x, 0.55, z, ry + Math.PI / 2));
    for (const sx of [-1, 1]) b.add('metal', xform(cylGeo(0.03, 0.03, 0.55, 6), x + westE.n[0] * 0 + Math.cos(ry) * 0 + westE.d[0] * sx * 0.38, 0.275, z + westE.d[1] * sx * 0.38));
  }
  if (southE) {
    const at = (s, o) => [southE.a[0] + southE.d[0] * s + southE.n[0] * o, southE.a[1] + southE.d[1] * s + southE.n[1] * o];
    const [bx, bz] = at(southE.len * 0.55, 2.4); b.add('black', xform(cylGeo(0.34, 0.32, 0.95, 12), bx, 0.475, bz)); b.add('metalDark', xform(cylGeo(0.37, 0.37, 0.08, 12), bx, 0.99, bz));
    const [mx, mz] = at(southE.len * 0.62, 2.4); const ry = Math.atan2(southE.n[0], southE.n[1]);
    b.add('ubsBlue', xform(boxGeo(0.5, 0.95, 0.46), mx, 0.62, mz, ry)); b.add('ubsBlue', xform(cylGeo(0.25, 0.25, 0.46, 12), mx, 1.1, mz, ry, 0, Math.PI / 2));
    for (const sx of [-1, 1]) b.add('ubsBlue', xform(boxGeo(0.06, 0.15, 0.06), mx + Math.cos(ry) * sx * 0.2, 0.075, mz - Math.sin(ry) * sx * 0.2));
  }

  const meshes = b.build(group, M, { noCast: ['storefrontLit', 'curtainLit', 'ubsGlass', 'ubsInterior', 'ubsLetters', 'ubsLetterShadow', 'ubsRed', 'ubsAwning'] });
  lodify(group, meshes, ['brick', 'ubsStucco', 'roofFlat', 'storefrontLit', 'ubsAwning', 'curtainLit'], { dist: 220, center: [lm.x, lm.z] });
  group.updateMatrixWorld(true);

  ctx.collide.addPolygon(lm.p, 0, HP);
  ctx.collide.addCircle(C[0], C[1], AP + 0.3, 0, YC);
  label(ctx, 'University Book Store', lm.x, lm.z, 45);
  // viewpoint across the intersection, facing the corner tower (yaw 0 = north/-z, + turns left)
  const vx = INTERSECTION[0] + dirI[0] * 12, vz = INTERSECTION[1] + dirI[1] * 12;
  lm.approach = { x: +vx.toFixed(1), z: +vz.toFixed(1), yaw: +Math.atan2(-(C[0] - vx), -(C[1] - vz)).toFixed(3) };
  void PURDUE_GOLD;
  return { group, update() { updateNight(ctx); } };
}
