// University Book Store (NE corner of State St & Grant St) — 2-storey commercial block: red-brick ground floor
// with big recessed storefronts (glass you can see into: lit merchandise walls, display tables, glazed double
// doors with pull handles), tan stucco (EIFS) upper storey with recessed three-light windows, precast sills and
// lintels, brick-and-stucco pilasters with limestone plinths, imposts and capitals, a moulded cornice, coped
// parapet and curved parapets rising to the octagonal glass corner tower (mullioned, recessed glazing with metal
// spandrels at the floor line, a dentilled cornice, a glazed lantern and stucco cap). Tan striped fabric awnings
// on steel frames (sagging slightly between the ribs, scalloped valance). Raised channel letters spell
// UNIVERSITY BOOK STORE on the brick beside the tower. Built in world coordinates.
import {
  THREE, getMats, Bucket, cleanPoly, orientOut, toLocal, edgesOf, wallsGeo, capGeo, bandGeos, corniceGeos, parapetGeos,
  frameM, boxGeo, cylGeo, xform, polyFace, customTex, nightMat, updateNight, label, weatherize, lodify, PHOTO, geoFrom, latheGeo,
} from './_sharedB.js';

const INTERSECTION = [314.6, 364.7];

function stuccoTex() {
  return customTex('ubsStucco', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#cdb38c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,245,225' : '120,95,60'},${0.09 * r()})`; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
    for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h, rr = 10 + r() * 40; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(140,110,70,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); }
  }, { size: [3, 3] });
}
// awning fabric: stripes run down the slope; u = metres across, v = metres down the slope
function awningTex() {
  return customTex('ubsAwning2', 256, 64, (g, w, h, r) => {
    const n = 8;
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? '#c29a5e' : '#e4d0a4'; g.fillRect((i * w) / n, 0, w / n + 1, h);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect((i * w) / n + 2, 0, 2, h);
    }
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '80,60,30'},${0.05 * r()})`; g.fillRect(r() * w, r() * h, 2, 1); } // weave
  }, { size: [1.6, 0.4] });
}
function letteringTex(key, color) {
  return customTex(key, 1024, 400, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 150px "Times New Roman", Georgia, serif'; try { g.letterSpacing = '6px'; } catch { /* */ }
    g.fillText('UNIVERSITY', w / 2, h * 0.28); g.fillText('BOOK STORE', w / 2, h * 0.74);
  }, { clamp: true });
}
// merchandise wall seen through the storefronts: shelving with books, folded apparel in black / gold / white,
// hanging hoodies, a PURDUE banner; emissive map = lit shelves (night)
function merchTex() {
  const mk = (lit) => customTex(lit ? 'ubsMerchE' : 'ubsMerch', 1024, 512, (g, w, h, r) => {
    g.fillStyle = lit ? '#000' : '#e9e3d6'; g.fillRect(0, 0, w, h);
    if (lit) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#8a6a44'); gr.addColorStop(0.35, '#ffe2b4'); gr.addColorStop(1, '#a07a4c'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    const COL = ['#151515', '#cfb991', '#f2f0ea', '#8e6f3e', '#2b2b2b', '#d9c79e', '#9b1b30', '#2b5fae'];
    // three shelving units across the cell
    for (let u = 0; u < 3; u++) {
      const x0 = 20 + u * 335, x1 = x0 + 300;
      if (!lit) { g.fillStyle = '#5a3c26'; g.fillRect(x0 - 8, 70, 8, 442); g.fillRect(x1, 70, 8, 442); }
      for (let s = 0; s < 5; s++) {
        const y = 150 + s * 78;
        if (!lit) { g.fillStyle = '#6e4a30'; g.fillRect(x0, y, x1 - x0, 8); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x0, y + 8, x1 - x0, 4); }
        let x = x0 + 4;
        while (x < x1 - 20) {
          if ((u + s) % 3 === 0) { // books on end
            const bw = 8 + r() * 10, bh = 40 + r() * 24; if (!lit) { g.fillStyle = COL[(r() * COL.length) | 0]; g.fillRect(x, y - bh, bw, bh); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 2, y - bh + 6, bw - 4, 2); } x += bw + 1;
          } else { // stacks of folded shirts
            const bw = 46, n = 3 + ((r() * 3) | 0), c = COL[(r() * 4) | 0];
            if (!lit) for (let k = 0; k < n; k++) { g.fillStyle = c; g.fillRect(x, y - (k + 1) * 11, bw, 10); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y - (k + 1) * 11 + 9, bw, 1); }
            x += bw + 8;
          }
        }
      }
    }
    if (!lit) { // banner over the shelves
      g.fillStyle = '#151515'; g.fillRect(260, 12, 504, 54); g.fillStyle = '#cfb991'; g.font = 'bold 40px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('BOILER UP!  PURDUE', 512, 40);
    } else { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(260, 12, 504, 54); }
  }, { clamp: true });
  return { map: mk(false), emi: mk(true) };
}
// upper-storey glass: reflective commercial glazing over a dim sales floor / office (rows of ceiling lights)
function upperGlassTex() {
  const mk = (lit) => customTex(lit ? 'ubsUpperE' : 'ubsUpper', 256, 256, (g, w, h, r) => {
    if (lit) {
      g.fillStyle = '#3a2a18'; g.fillRect(0, 0, w, h);
      for (const y of [30, 64, 92]) for (let x = 10; x < w; x += 60) { g.fillStyle = '#fff1d0'; g.fillRect(x, y, 34, 5 - y / 40); }
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,220,170,0.6)'); gr.addColorStop(1, 'rgba(120,80,40,0.2)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.7)'; for (let i = 0; i < 6; i++) g.fillRect(r() * w, 140 + r() * 60, 30 + r() * 40, 120);
      return;
    }
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#30302e'); gr.addColorStop(0.45, '#4a4640'); gr.addColorStop(1, '#2a2826'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (const y of [30, 64, 92]) for (let x = 10; x < w; x += 60) { g.fillStyle = 'rgba(230,230,220,0.5)'; g.fillRect(x, y, 34, 5 - y / 40); }
    g.fillStyle = 'rgba(20,18,16,0.6)'; for (let i = 0; i < 6; i++) g.fillRect(r() * w, 140 + r() * 60, 30 + r() * 40, 120); // shelving silhouettes
    const sky = g.createLinearGradient(0, 0, w * 0.2, h); sky.addColorStop(0, 'rgba(196,214,230,0.62)'); sky.addColorStop(0.5, 'rgba(140,160,178,0.3)'); sky.addColorStop(0.75, 'rgba(60,78,60,0.25)'); sky.addColorStop(1, 'rgba(40,40,40,0.1)');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.beginPath(); g.moveTo(w * 0.15, h); g.lineTo(w * 0.42, h); g.lineTo(w * 0.85, 0); g.lineTo(w * 0.58, 0); g.fill();
  });
  return { map: mk(false), emi: mk(true) };
}

// wall strip from a along d (outward normal n) of length len, y0..y1, with rectangular openings [u0,u1,h0,h1];
// openings that start at y0 become notches in the outline (doors)
function wallCutGeo(a, d, n, len, y0, y1, openings, u0w = 0) {
  const V = (u, y) => new THREE.Vector2(u, y);
  const ops = openings.filter((o) => o[0] > 0.02 && o[1] < len - 0.02).sort((p, q) => p[0] - q[0]);
  const outline = [V(0, y0)]; const holes = [];
  for (const [u0, u1, h0, h1] of ops) {
    if (h0 <= y0 + 0.01) outline.push(V(u0, y0), V(u0, h1), V(u1, h1), V(u1, y0));
    else holes.push([V(u0, h0), V(u0, h1), V(u1, h1), V(u1, h0)]);
  }
  outline.push(V(len, y0), V(len, y1), V(0, y1));
  const all = outline.concat(...holes);
  const pos = [], nor = [], uv = [];
  const W = (p) => [a[0] + d[0] * p.x, p.y, a[1] + d[1] * p.x];
  for (const t of THREE.ShapeUtils.triangulateShape(outline, holes)) {
    let [p, q, s] = t.map((i) => all[i]);
    const cz = (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x); // +: counter-clockwise in (u,y) = facing +n
    if (cz < 0) [q, s] = [s, q];
    for (const v of [p, q, s]) { pos.push(...W(v)); nor.push(n[0], 0, n[1]); uv.push(u0w + v.x, v.y); }
  }
  return geoFrom(pos, nor, uv);
}
// jambs + head (+ sill) of an opening in frame matrix m (x along wall, z out), between depths z0 > z1
function revealGeos(x, y0, w, h, z0, z1, sill = false) {
  const xl = x - w / 2, xr = x + w / 2, y1 = y0 + h, out = [];
  out.push(polyFace([[xl, y0, z0], [xl, y1, z0], [xl, y1, z1], [xl, y0, z1]], [1, 0, 0]));
  out.push(polyFace([[xr, y0, z0], [xr, y1, z0], [xr, y1, z1], [xr, y0, z1]], [-1, 0, 0]));
  out.push(polyFace([[xl, y1, z0], [xr, y1, z0], [xr, y1, z1], [xl, y1, z1]], [0, -1, 0]));
  if (sill) out.push(polyFace([[xl, y0, z0], [xr, y0, z0], [xr, y0, z1], [xl, y0, z1]], [0, 1, 0]));
  return out;
}

export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const group = new THREE.Group(); group.name = 'University Book Store';
  const P = orientOut(cleanPoly(toLocal(lm.p, 0, 0, 0)));
  const b = new Bucket();
  const add = (k, gs) => b.add(k, gs);

  // ---- materials
  const STUCCO = { ...PHOTO.concrete, tile: [2.0, 2.0], desat: 0.85, tint: [1.42, 1.15, 0.82], nrm: 0.35 };
  if (!M.ubsStucco2) {
    M.ubsStucco2 = true;
    M.ubsStucco = weatherize(ctx, new THREE.MeshStandardMaterial({ map: stuccoTex(), roughness: 0.9 }), { wash: 0.7, photo: STUCCO });
    M.ubsStuccoDark = weatherize(ctx, new THREE.MeshStandardMaterial({ map: stuccoTex(), color: '#d9cbb3', roughness: 0.9 }), { wash: 0.6, photo: STUCCO });
    M.ubsAwning = weatherize(ctx, new THREE.MeshStandardMaterial({ map: awningTex(), roughness: 0.82, side: THREE.DoubleSide }), { wash: 0.4 });
    M.ubsGlass = nightMat(new THREE.MeshStandardMaterial({ color: '#8fa4b0', transparent: true, opacity: 0.4, roughness: 0.03, metalness: 0.6, depthWrite: false, emissive: new THREE.Color('#ffe6bf') }), 0, 0.06);
    M.ubsInterior = nightMat(new THREE.MeshStandardMaterial({ color: '#a99d8b', roughness: 0.85, emissive: new THREE.Color('#fff0d8') }), 0.04, 0.8);
    M.ubsCeiling = nightMat(new THREE.MeshStandardMaterial({ color: '#e8e4dc', roughness: 0.9, emissive: new THREE.Color('#fff3de') }), 0.12, 1.1);
    const mt = merchTex();
    M.ubsMerch = nightMat(new THREE.MeshStandardMaterial({ map: mt.map, emissiveMap: mt.emi, emissive: new THREE.Color('#ffffff'), roughness: 0.75 }), 0.1, 0.95);
    const ug = upperGlassTex();
    M.ubsUpper = nightMat(new THREE.MeshStandardMaterial({ map: ug.map, emissiveMap: ug.emi, emissive: new THREE.Color('#ffffff'), roughness: 0.06, metalness: 0.4 }), 0, 1.0);
    M.ubsLetters = weatherize(ctx, new THREE.MeshStandardMaterial({ map: letteringTex('ubsLetters', '#efe6cf'), transparent: false, alphaTest: 0.45, roughness: 0.45, metalness: 0.2 }), { wash: 0.9, snow: 0 });
    M.ubsLetterSide = new THREE.MeshStandardMaterial({ map: letteringTex('ubsLettersS', '#6b604c'), alphaTest: 0.45, roughness: 0.5, metalness: 0.4 });
    M.ubsHoodie = weatherize(ctx, new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.85 }));
    M.ubsBlue = weatherize(ctx, new THREE.MeshStandardMaterial({ color: '#1f4e9b', roughness: 0.5, metalness: 0.3 }));
    M.ubsAlu = weatherize(ctx, new THREE.MeshStandardMaterial({ color: '#3a3d40', roughness: 0.35, metalness: 0.75 }));
  }

  // ---- corner tower position: the footprint vertex/chamfer nearest the intersection, pushed inward
  let ci = 0, cd = Infinity;
  P.forEach(([x, z], i) => { const d = Math.hypot(x - INTERSECTION[0], z - INTERSECTION[1]); if (d < cd) { cd = d; ci = i; } });
  const Pa = P[ci];
  const nb = [P[(ci + 1) % P.length], P[(ci - 1 + P.length) % P.length]].sort((u, v) => Math.hypot(u[0] - Pa[0], u[1] - Pa[1]) - Math.hypot(v[0] - Pa[0], v[1] - Pa[1]))[0];
  const cham = Math.hypot(nb[0] - Pa[0], nb[1] - Pa[1]) < 6 ? [(nb[0] + Pa[0]) / 2, (nb[1] + Pa[1]) / 2] : Pa;
  const toI = [INTERSECTION[0] - cham[0], INTERSECTION[1] - cham[1]]; const li = Math.hypot(...toI); const dirI = [toI[0] / li, toI[1] / li];
  const AP = 4.2; // tower apothem
  const C = [cham[0] - dirI[0] * 3.65, cham[1] - dirI[1] * 3.65];
  const th0 = Math.atan2(dirI[1], dirI[0]) - Math.PI / 8; // a flat facet faces the intersection
  const oct = (ap, rot = th0) => [...Array(8)].map((_, k) => { const t = rot + (k * Math.PI) / 4, R = ap / Math.cos(Math.PI / 8); return [C[0] + Math.cos(t) * R, C[1] + Math.sin(t) * R]; });
  const RT = AP / Math.cos(Math.PI / 8) + 0.3;

  // ---- wall segments, edge by edge, trimmed where the tower stands
  const H1 = 4.7, H2 = 9.0, HP = 10.0;
  const segs = [];
  for (const e of edgesOf(P)) {
    const fx = e.a[0] - C[0], fz = e.a[1] - C[1]; const bq = 2 * (fx * e.d[0] + fz * e.d[1]), cq = fx * fx + fz * fz - RT * RT; const disc = bq * bq - 4 * cq;
    let parts = [[0, e.len]];
    if (disc > 0) { const s1 = (-bq - Math.sqrt(disc)) / 2, s2 = (-bq + Math.sqrt(disc)) / 2; parts = [[0, Math.min(e.len, s1)], [Math.max(0, s2), e.len]].filter(([u, v]) => v - u > 0.05); }
    for (const [u, v] of parts) segs.push({ e, u0: u, a: [e.a[0] + e.d[0] * u, e.a[1] + e.d[1] * u], b: [e.a[0] + e.d[0] * v, e.a[1] + e.d[1] * v], len: v - u });
  }
  const street = (e) => e.n[1] > 0.85 || e.n[0] < -0.85; // State St (south) and Grant St (west) fronts
  const grant = (e) => e.n[0] < -0.85;

  // ---- plan the street bays (openings) before the walls are cut
  const Y_SF0 = 0.6, Y_SF1 = 3.95, Y_UP0 = 5.95, Y_UP1 = 8.05;
  const fronts = [];
  for (const s of segs) {
    const e = s.e; s.ground = []; s.upper = [];
    if (!street(e) || s.len < 3) continue;
    const nearTowerEnd = Math.hypot(s.a[0] - C[0], s.a[1] - C[1]) < Math.hypot(s.b[0] - C[0], s.b[1] - C[1]) ? 0 : 1;
    const bays = Math.max(1, Math.round(s.len / 6.4)); const bw = s.len / bays;
    const F = { s, e, bays, bw, nearTowerEnd, bay: [] };
    for (let k = 0; k < bays; k++) {
      const c = (k + 0.5) * bw, towerBay = nearTowerEnd === 0 ? k === 0 : k === bays - 1;
      const kind = towerBay ? 'letters' : grant(e) ? 'punched' : 'store';
      const door = kind === 'store' ? k % 2 === 1 || bays === 1 : kind === 'punched' ? k % 3 === 1 : false;
      const ow = bw - 1.1;
      F.bay.push({ k, c, kind, door, ow });
      if (kind === 'store') s.ground.push([c - ow / 2, c + ow / 2, door ? 0 : Y_SF0, Y_SF1]);
      if (kind === 'punched') { for (const x of [-bw / 4, bw / 4]) s.ground.push([c + x - 0.7, c + x + 0.7, 1.2, 3.5]); if (door) s.ground.push([c - 0.65, c + 0.65, 0, 2.7]); }
      const uw = Math.max(1.6, bw - 2.5); s.upper.push([c - uw / 2, c + uw / 2, Y_UP0, Y_UP1]);
    }
    fronts.push(F);
  }

  // ---- walls (street fronts cut for storefronts / windows), base course, bands, cornice, parapet, roof
  for (const s of segs) {
    add('brick', wallCutGeo(s.a, s.e.d, s.e.n, s.len, 0, H1, s.ground, s.u0));
    add('ubsStucco', wallCutGeo(s.a, s.e.d, s.e.n, s.len, H1, H2 + 0.05, s.upper, s.u0));
    // limestone base course, broken at the door openings
    const cuts = s.ground.filter((o) => o[2] <= 0.01).map((o) => [o[0], o[1]]);
    let u = -0.1; const runs = [];
    for (const [c0, c1] of cuts) { runs.push([u, c0]); u = c1; }
    runs.push([u, s.len + 0.1]);
    const m = frameM(s.a[0], 0, s.a[1], s.e.n[0], s.e.n[1]);
    for (const [r0, r1] of runs) if (r1 - r0 > 0.05) b.add('lime', xform(boxGeo(r1 - r0, 0.45, 0.2), (r0 + r1) / 2, 0.225, 0.0), m);
  }
  add('ubsStuccoDark', bandGeos(P, 0.12, H1 - 0.05, H1 + 0.3));
  add('ubsStuccoDark', corniceGeos(P, H2 - 0.55, [[0.08, 0.12], [0.16, 0.1], [0.26, 0.08], [0.36, 0.22], [0.42, 0.06]]));
  add('ubsStucco', parapetGeos(P, 0.3, H2, HP, 0.1, 0.14));
  add('roofFlat', capGeo(P, H2, true));
  b.box('metal', 345, H2 + 0.8, 330, 4, 1.6, 3); b.box('metalDark', 338, H2 + 0.6, 340, 3, 1.2, 2.2);

  // ---- street fronts
  const ry = (e) => Math.atan2(e.n[0], e.n[1]);
  for (const F of fronts) {
    const { s, e, bays, bw, nearTowerEnd } = F;
    // pilasters: limestone plinth, brick shaft, limestone impost, stucco shaft, capital under the cornice,
    // coped cap standing above the parapet
    for (let k = 0; k <= bays; k++) {
      const t = k * bw; const m = frameM(s.a[0] + e.d[0] * t, 0, s.a[1] + e.d[1] * t, e.n[0], e.n[1]);
      b.add('lime', xform(boxGeo(1.0, 0.55, 0.56), 0, 0.275, 0.2), m);
      b.add('lime', xform(boxGeo(0.94, 0.08, 0.5), 0, 0.59, 0.2), m);
      b.add('brick', xform(boxGeo(0.8, H1 - 0.63, 0.38), 0, 0.63 + (H1 - 0.63) / 2, 0.19), m);
      b.add('lime', xform(boxGeo(0.98, 0.3, 0.52), 0, H1 + 0.1, 0.22), m);
      b.add('ubsStucco', xform(boxGeo(0.8, HP + 0.35 - H1 - 0.25, 0.38), 0, (HP + 0.35 + H1 + 0.25) / 2, 0.19), m);
      for (const [y, w, d, hh] of [[H2 - 0.95, 0.9, 0.44, 0.12], [H2 - 0.8, 0.98, 0.5, 0.16]]) b.add('ubsStuccoDark', xform(boxGeo(w, hh, d), 0, y, d / 2), m);
      b.add('ubsStuccoDark', xform(boxGeo(1.04, 0.16, 0.56), 0, HP + 0.43, 0.2), m);
      b.add('ubsStuccoDark', xform(boxGeo(0.9, 0.12, 0.46), 0, HP + 0.57, 0.2), m);
      b.add('ubsStucco', xform(new THREE.ConeGeometry(0.5, 0.32, 4, 1).rotateY(Math.PI / 4), 0, HP + 0.79, 0.2, 0, 0, 0, 1.0, 1, 0.9), m);
    }
    for (const B of F.bay) {
      const m = frameM(s.a[0] + e.d[0] * B.c, 0, s.a[1] + e.d[1] * B.c, e.n[0], e.n[1]);
      const T = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
      const at = (g, x = 0, y = 0, z = 0, r = 0, rx = 0, rz = 0) => b.add(g[0], xform(g[1], x, y, z, r, rx, rz), m);
      if (B.kind === 'store') storefront(b, m, T, at, B.ow, B.door, B.k);
      else if (B.kind === 'punched') {
        for (const x of [-bw / 4, bw / 4]) punched(b, m, at, x, 1.2, 1.4, 2.3);
        if (B.door) glassDoor(b, m, at, 0, 1.3, 2.7, 0.28, true);
      } else { // raised channel letters on the brick: side planes stacked behind the face give real depth
        const lw = Math.min(bw - 1.2, 4.4), lh = lw * 0.39;
        for (let i = 1; i <= 6; i++) b.add('ubsLetterSide', new THREE.PlaneGeometry(lw, lh), T(0, 2.6, 0.012 * i));
        b.add('ubsLetters', new THREE.PlaneGeometry(lw, lh), T(0, 2.6, 0.08));
        for (const x of [-lw * 0.42, lw * 0.42]) at(['lime', boxGeo(0.5, 0.12, 0.08)], x, 1.35, 0.04); // light fixtures under the sign
        for (const x of [-lw * 0.42, lw * 0.42]) at(['ubsAlu', cylGeo(0.06, 0.06, 0.3, 8)], x, 1.48, 0.18, 0, Math.PI / 2);
      }
      upperWindow(b, m, at, Math.max(1.6, bw - 2.5));
      awning(b, m, bw - 0.95, B.k * 7 + (grant(e) ? 3 : 0));
    }
    // curved decorative parapet rising toward the tower
    const tEnd = nearTowerEnd === 0 ? s.a : s.b, away = nearTowerEnd === 0 ? 1 : -1;
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(5.2, 0); sh.lineTo(5.2, 0.15); sh.quadraticCurveTo(2.0, 0.25, 1.0, 1.7); sh.lineTo(0, 1.7); sh.lineTo(0, 0);
    const pg = new THREE.ExtrudeGeometry(sh, { depth: 0.4, bevelEnabled: false, curveSegments: 8 });
    const pm = new THREE.Matrix4().makeBasis(new THREE.Vector3(e.d[0] * away, 0, e.d[1] * away), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-e.d[1] * away, 0, e.d[0] * away));
    pm.setPosition(tEnd[0], HP + 0.14, tEnd[1]);
    b.add('ubsStucco', pg, pm.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.2 * away * 0 - 0.2)));
    // coping along the curve
    const cp = new THREE.Shape(); cp.moveTo(5.2, 0.15); cp.quadraticCurveTo(2.0, 0.25, 1.0, 1.7); cp.lineTo(1.0, 1.82); cp.quadraticCurveTo(2.05, 0.36, 5.2, 0.27); cp.lineTo(5.2, 0.15);
    b.add('ubsStuccoDark', new THREE.ExtrudeGeometry(cp, { depth: 0.56, bevelEnabled: false, curveSegments: 8 }), pm.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.28)));
    void ry;
  }

  // ---- octagonal corner tower
  const O = orientOut(oct(AP)), L2 = orientOut(oct(3.0));
  const facing = (k) => { const t = th0 + (k + 0.5) * (Math.PI / 4); const n = [Math.cos(t), Math.sin(t)]; return n[0] * dirI[0] + n[1] * dirI[1] > 0.3; };
  const facets = [...Array(8)].map((_, k) => { const t = th0 + (k + 0.5) * (Math.PI / 4); return { k, n: [Math.cos(t), Math.sin(t)], mid: [C[0] + Math.cos(t) * AP, C[1] + Math.sin(t) * AP], w: 2 * AP * Math.tan(Math.PI / 8) }; });
  const YG0 = 0.65, YG1 = 9.6, YB1 = 12.2, YL0 = 12.6, YL1 = 15.4, YC = 16.4, YF = 4.55;
  const RD = 0.22; // glazing set back from the facet face
  for (const f of facets) {
    const m = frameM(f.mid[0], 0, f.mid[1], f.n[0], f.n[1]);
    const T = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    const gw = f.w - 0.62; // between the corner posts
    if (facing(f.k)) {
      // recessed glazing in two storeys; metal spandrel at the floor line; mullion + transoms
      for (const [y0, y1] of [[YG0, YF], [YF + 0.4, YG1]]) {
        b.add('ubsGlass', new THREE.PlaneGeometry(gw, y1 - y0), T(0, (y0 + y1) / 2, -RD));
        for (const g of revealGeos(0, y0, gw, y1 - y0, 0, -RD)) b.add('ubsAlu', g, m);
        b.add('ubsAlu', boxGeo(0.07, y1 - y0, 0.14), T(0, (y0 + y1) / 2, -RD + 0.07));
        for (const y of [y0 + 0.04, y1 - 0.04]) b.add('ubsAlu', boxGeo(gw, 0.08, 0.14), T(0, y, -RD + 0.07));
      }
      b.add('ubsAlu', boxGeo(gw, 0.07, 0.12), T(0, 7.3, -RD + 0.06));
      b.add('ubsAlu', boxGeo(gw, 0.07, 0.12), T(0, 3.2, -RD + 0.06));
      b.add('metalDark', boxGeo(gw + 0.02, 0.4, 0.06), T(0, YF + 0.2, -0.03));
      b.add('ubsAlu', boxGeo(gw + 0.02, 0.05, 0.1), T(0, YF + 0.42, -0.02)); b.add('ubsAlu', boxGeo(gw + 0.02, 0.05, 0.1), T(0, YF - 0.02, -0.02));
    } else {
      b.add('ubsStucco', boxGeo(f.w, YG1, 0.1), T(0, YG1 / 2, -0.04));
      b.add('ubsStuccoDark', boxGeo(gw - 0.6, YG1 - 2.2, 0.04), T(0, YG1 / 2 + 0.6, 0.02)); // recessed-look raised panel
    }
    // band storey: a mullioned clerestory strip set in the stucco
    const sw = f.w - 1.0;
    b.add('curtainLit', new THREE.PlaneGeometry(sw, 0.9), T(0, 10.9, -0.12));
    for (const g of revealGeos(0, 10.45, sw, 0.9, 0.06, -0.12, true)) b.add('ubsStuccoDark', g, m);
    for (let i = 1; i < 3; i++) b.add('ubsAlu', boxGeo(0.05, 0.9, 0.06), T(-sw / 2 + (sw * i) / 3, 10.9, -0.09));
    b.add('ubsStuccoDark', boxGeo(sw + 0.3, 0.1, 0.24), T(0, 10.4, 0.06)); // sill
    // dentils under the cornice
    const nd = Math.floor(f.w / 0.34);
    for (let i = 0; i < nd; i++) b.add('ubsStuccoDark', boxGeo(0.14, 0.16, 0.14), T(-f.w / 2 + 0.17 + i * (f.w - 0.34) / (nd - 1), YB1 - 0.62, 0.07));
  }
  add('brick', wallsGeo(O, 0, YG0)); add('lime', bandGeos(O, 0.08, 0, 0.3));
  add('ubsStucco', wallsGeo(O, YG1, YB1)); add('ubsStuccoDark', bandGeos(O, 0.18, YG1, YG1 + 0.3));
  add('ubsStuccoDark', corniceGeos(O, YB1 - 0.45, [[0.1, 0.1], [0.24, 0.08], [0.34, 0.2], [0.4, 0.06]]));
  add('ubsStucco', capGeo(O, YB1 + 0.0, true));
  for (const p of O) {
    const r = Math.atan2(p[0] - C[0], p[1] - C[1]);
    b.add('ubsStucco', xform(boxGeo(0.62, YB1, 0.62), p[0], YB1 / 2, p[1], r));
    b.add('lime', xform(boxGeo(0.74, 0.65, 0.74), p[0], 0.325, p[1], r));
    for (const [y, s] of [[YG1 - 0.3, 0.7], [YG1 - 0.18, 0.76]]) b.add('ubsStuccoDark', xform(boxGeo(s, 0.12, s), p[0], y, p[1], r));
  }
  // interior behind the display glass: a lit room with a mid-level floor and a dress form in a Purdue hoodie
  const Oin = orientOut(oct(AP - RD - 0.02));
  add('ubsInterior', wallsGeo(Oin.slice().reverse(), YG0, YG1));
  add('ubsCeiling', capGeo(Oin, YG1 - 0.05, false));
  add('wood', capGeo(Oin, YG0, true));
  add('white', wallsGeo(orientOut(oct(2.6)), YF + 0.02, YF + 0.38));
  add('ubsCeiling', capGeo(orientOut(oct(2.6)), YF + 0.02, false)); add('wood', capGeo(orientOut(oct(2.6)), YF + 0.38, true));
  {
    const mx = C[0] + dirI[0] * 2.3, mz = C[1] + dirI[1] * 2.3, rr = Math.atan2(dirI[0], dirI[1]);
    const mm = new THREE.Matrix4().compose(new THREE.Vector3(mx, YG0, mz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rr, 0)), new THREE.Vector3(1, 1, 1));
    b.add('metalDark', latheGeo([[0.001, 0], [0.26, 0], [0.26, 0.03], [0.04, 0.05], [0.025, 0.1], [0.022, 0.95], [0.001, 0.95]], 16), mm);
    // dress form torso (lathe, flattened front-to-back) wearing the hoodie, with a hood and pocket
    const torso = latheGeo([[0.001, 0.9], [0.17, 0.92], [0.19, 1.05], [0.17, 1.2], [0.19, 1.4], [0.22, 1.55], [0.2, 1.62], [0.1, 1.68], [0.06, 1.72], [0.05, 1.8], [0.001, 1.81]], 20);
    torso.scale(1, 1, 0.68); b.add('ubsHoodie', torso, mm);
    b.add('ubsHoodie', xform(new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), 0, 1.66, -0.08, 0, -0.5), mm);
    for (const sx of [-1, 1]) b.add('ubsHoodie', xform(cylGeo(0.06, 0.07, 0.56, 10), sx * 0.24, 1.3, 0, 0, 0, sx * 0.1), mm);
    b.add('goldPaint', xform(boxGeo(0.26, 0.09, 0.01), 0, 1.42, 0.135), mm); // PURDUE across the chest
    b.add('ubsHoodie', xform(boxGeo(0.28, 0.12, 0.02), 0, 1.08, 0.12), mm); // kangaroo pocket
    // display table with folded shirts beside it
    const tx = C[0] + dirI[0] * 1.6 + dirI[1] * 1.2, tz = C[1] + dirI[1] * 1.6 - dirI[0] * 1.2;
    b.add('wood', xform(boxGeo(1.2, 0.08, 0.7), tx, YG0 + 0.76, tz, rr)); for (const [dx, dz] of [[-0.5, -0.28], [0.5, -0.28], [-0.5, 0.28], [0.5, 0.28]]) b.add('wood', xform(boxGeo(0.06, 0.76, 0.06), tx + Math.cos(rr) * dx + Math.sin(rr) * dz, YG0 + 0.38, tz - Math.sin(rr) * dx + Math.cos(rr) * dz, rr));
    for (let i = 0; i < 3; i++) b.add(['goldPaint', 'black', 'white'][i], xform(boxGeo(0.3, 0.12 + i * 0.03, 0.28), tx + Math.cos(rr) * (i - 1) * 0.36, YG0 + 0.86 + i * 0.015, tz - Math.sin(rr) * (i - 1) * 0.36, rr));
  }
  // lantern level + stucco cap
  add('ubsStuccoDark', wallsGeo(L2, YB1, YL0));
  for (let k = 0; k < 8; k++) {
    const t = th0 + (k + 0.5) * (Math.PI / 4), n = [Math.cos(t), Math.sin(t)], w = 2 * 3.0 * Math.tan(Math.PI / 8);
    const m = frameM(C[0] + n[0] * 3.0, 0, C[1] + n[1] * 3.0, n[0], n[1]);
    const T = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    b.add('curtainLit', new THREE.PlaneGeometry(w - 0.2, YL1 - YL0), T(0, (YL0 + YL1) / 2, -0.08));
    for (const g of revealGeos(0, YL0, w - 0.2, YL1 - YL0, 0.02, -0.08, true)) b.add('ubsAlu', g, m);
    b.add('ubsAlu', boxGeo(w - 0.2, 0.08, 0.1), T(0, YL0 + (YL1 - YL0) * 0.66, -0.04));
    b.add('ubsAlu', boxGeo(0.06, YL1 - YL0, 0.1), T(0, (YL0 + YL1) / 2, -0.04));
    for (const sx of [-1, 1]) b.add('ubsStuccoDark', boxGeo(0.14, 0.3, 0.3), T(sx * (w / 2 - 0.25), YC - 0.62, 0.15)); // cornice brackets
  }
  for (const p of L2) b.add('ubsStucco', xform(boxGeo(0.35, YL1 - YL0 + 0.1, 0.35), p[0], (YL0 + YL1) / 2, p[1], Math.atan2(p[0] - C[0], p[1] - C[1])));
  add('ubsStucco', wallsGeo(L2, YL1, YC));
  add('ubsStuccoDark', corniceGeos(L2, YC - 0.45, [[0.1, 0.1], [0.22, 0.08], [0.36, 0.2], [0.42, 0.07]]));
  add('roofFlat', capGeo(L2, YC, true));
  add('ubsStucco', parapetGeos(orientOut(oct(3.4)), 0.25, YC, YC + 0.45, 0.06, 0.08));

  // ---- sidewalk furniture: bike racks (Grant St), trash bin and mailbox (State St)
  const westE = edgesOf(P).filter((e) => e.n[0] < -0.85).sort((p, q) => q.len - p.len)[0];
  const southE = edgesOf(P).filter((e) => e.n[1] > 0.85).sort((p, q) => q.len - p.len)[0];
  if (westE) for (let k = 0; k < 4; k++) {
    const s = westE.len * 0.35 + k * 1.1, x = westE.a[0] + westE.d[0] * s + westE.n[0] * 2.6, z = westE.a[1] + westE.d[1] * s + westE.n[1] * 2.6;
    const r = Math.atan2(westE.n[0], westE.n[1]);
    b.add('metal', xform(new THREE.TorusGeometry(0.38, 0.03, 6, 12, Math.PI), x, 0.55, z, r + Math.PI / 2));
    for (const sx of [-1, 1]) b.add('metal', xform(cylGeo(0.03, 0.03, 0.55, 6), x + westE.d[0] * sx * 0.38, 0.275, z + westE.d[1] * sx * 0.38));
  }
  if (southE) {
    const at = (s, o) => [southE.a[0] + southE.d[0] * s + southE.n[0] * o, southE.a[1] + southE.d[1] * s + southE.n[1] * o];
    const [bx, bz] = at(southE.len * 0.55, 2.4); b.add('black', xform(cylGeo(0.34, 0.32, 0.95, 12), bx, 0.475, bz)); b.add('metalDark', xform(cylGeo(0.37, 0.37, 0.08, 12), bx, 0.99, bz));
    const [mx, mz] = at(southE.len * 0.62, 2.4); const r = Math.atan2(southE.n[0], southE.n[1]);
    b.add('ubsBlue', xform(boxGeo(0.5, 0.95, 0.46), mx, 0.62, mz, r)); b.add('ubsBlue', xform(cylGeo(0.25, 0.25, 0.46, 12), mx, 1.1, mz, r, 0, Math.PI / 2));
    for (const sx of [-1, 1]) b.add('ubsBlue', xform(boxGeo(0.06, 0.15, 0.06), mx + Math.cos(r) * sx * 0.2, 0.075, mz - Math.sin(r) * sx * 0.2));
  }

  const meshes = b.build(group, M, { noCast: ['storefrontLit', 'curtainLit', 'ubsGlass', 'ubsInterior', 'ubsCeiling', 'ubsMerch', 'ubsUpper', 'ubsLetterSide'] });
  if (meshes.ubsGlass) meshes.ubsGlass.renderOrder = 2;
  lodify(group, meshes, ['brick', 'ubsStucco', 'ubsStuccoDark', 'roofFlat', 'ubsUpper', 'ubsAwning', 'curtainLit', 'lime'], { dist: 220, center: [lm.x, lm.z] });
  group.updateMatrixWorld(true);

  ctx.collide.addPolygon(lm.p, 0, HP);
  ctx.collide.addCircle(C[0], C[1], AP + 0.3, 0, YC);
  label(ctx, 'University Book Store', lm.x, lm.z, 45);
  // viewpoint across the intersection, facing the corner tower (yaw 0 = north/-z, + turns left)
  const vx = INTERSECTION[0] + dirI[0] * 12, vz = INTERSECTION[1] + dirI[1] * 12;
  lm.approach = { x: +vx.toFixed(1), z: +vz.toFixed(1), yaw: +Math.atan2(-(C[0] - vx), -(C[1] - vz)).toFixed(3) };
  return { group, update() { updateNight(ctx); } };
}

// ------------------------------------------------------------------ assemblies (frame m: x along wall, z out)
// recessed storefront: brick reveals, limestone bulkhead cap, aluminium framing with a transom bar, clear glass,
// a lit merchandise room behind (back wall, floor, ceiling with light strips, display table), double glass doors
function storefront(b, m, T, at, ow, door, seed) {
  const RD = 0.35, D = 2.6, y0 = door ? 0 : Y0SF, y1 = 3.95, gz = -RD + 0.06;
  for (const g of revealGeos(0, y0, ow, y1 - y0, 0, -RD)) b.add('brick', g, m);
  if (!door) at(['lime', boxGeo(ow + 0.02, 0.1, RD + 0.08)], 0, Y0SF - 0.03, -RD / 2 + 0.04);
  // room behind the glass
  for (const g of revealGeos(0, 0.02, ow, y1 - 0.02, -RD, -RD - D)) b.add('ubsInterior', g, m);
  b.add('ubsMerch', new THREE.PlaneGeometry(ow, y1 - 0.02), T(0, (y1 + 0.02) / 2, -RD - D));
  b.add('wood', polyFace([[-ow / 2, 0.02, -RD], [ow / 2, 0.02, -RD], [ow / 2, 0.02, -RD - D], [-ow / 2, 0.02, -RD - D]], [0, 1, 0]), m);
  for (const x of [-ow / 4, ow / 4]) b.add('white', xform(boxGeo(ow * 0.3, 0.04, 0.18), x, y1 - 0.06, -RD - D * 0.45), m);
  if (!door) { // display table with stacked shirts / books just inside the window
    at(['wood', boxGeo(1.4, 0.06, 0.7)], -ow * 0.18, 0.95, -RD - 0.9); at(['wood', boxGeo(1.3, 0.9, 0.6)], -ow * 0.18, 0.47, -RD - 0.9);
    const C3 = ['goldPaint', 'black', 'white', 'goldPaint'];
    for (let i = 0; i < 4; i++) at([C3[(i + seed) % 4], boxGeo(0.28, 0.1 + 0.04 * ((i + seed) % 3), 0.26)], -ow * 0.18 - 0.5 + i * 0.33, 1.03 + 0.02 * ((i + seed) % 3), -RD - 0.9);
    at(['black', boxGeo(0.06, 1.2, 0.06)], ow * 0.22, 0.6, -RD - 1.2); at(['black', boxGeo(1.1, 0.04, 0.04)], ow * 0.22, 1.6, -RD - 1.2); // apparel rack
    for (let i = 0; i < 5; i++) at([i % 2 ? 'goldPaint' : 'ubsHoodie', boxGeo(0.06, 0.62, 0.48)], ow * 0.22 - 0.4 + i * 0.2, 1.24, -RD - 1.2);
  }
  // framing
  const ys = door ? [0.0, 2.55, 3.2, y1] : [y0, 3.2, y1];
  b.add('ubsGlass', new THREE.PlaneGeometry(ow, y1 - y0), T(0, (y0 + y1) / 2, gz));
  for (const y of ys) at(['ubsAlu', boxGeo(ow, 0.1, 0.14)], 0, Math.min(y1 - 0.05, Math.max(y0 + 0.05, y)), gz);
  const nm = Math.max(2, Math.round(ow / 1.7)); for (let i = 0; i <= nm; i++) { const x = -ow / 2 + 0.05 + (i * (ow - 0.1)) / nm; if (door && Math.abs(x) < 0.95) continue; at(['ubsAlu', boxGeo(0.1, y1 - y0, 0.14)], x, (y0 + y1) / 2, gz); }
  if (door) glassDoor(b, m, at, 0, 1.8, 2.55, RD - 0.06, false);
  // halo of the interior light on the threshold at night is handled by the emissive interior
}
const Y0SF = 0.6;
// pair of aluminium-framed glass doors (or one leaf) with vertical pull handles, recessed by rd
function glassDoor(b, m, at, x, w, h, rd, single) {
  const leaves = single ? [[x, w]] : [[x - w / 4, w / 2], [x + w / 4, w / 2]];
  if (single) { // a punched doorway in the brick: reveals and a dark lobby behind
    for (const g of revealGeos(x, 0, w, h, 0, -rd)) b.add('brick', g, m);
    b.add('ubsInterior', new THREE.PlaneGeometry(w, h), m.clone().multiply(new THREE.Matrix4().makeTranslation(x, h / 2, -rd - 1.2)));
    for (const g of revealGeos(x, 0.02, w, h - 0.02, -rd, -rd - 1.2)) b.add('ubsInterior', g, m);
    b.add('wood', polyFace([[x - w / 2, 0.02, -rd], [x + w / 2, 0.02, -rd], [x + w / 2, 0.02, -rd - 1.2], [x - w / 2, 0.02, -rd - 1.2]], [0, 1, 0]), m);
    b.add('ubsGlass', new THREE.PlaneGeometry(w, h), m.clone().multiply(new THREE.Matrix4().makeTranslation(x, h / 2, -rd + 0.04)));
  }
  for (const [lx, lw] of leaves) {
    const z = -rd + 0.06;
    at(['ubsAlu', boxGeo(lw, 0.18, 0.06)], lx, 0.09, z); at(['ubsAlu', boxGeo(lw, 0.1, 0.06)], lx, h - 0.05, z);
    for (const sx of [-1, 1]) at(['ubsAlu', boxGeo(0.08, h, 0.06)], lx + sx * (lw / 2 - 0.04), h / 2, z);
    const hx = lx + (single ? lw / 2 - 0.2 : (lx < x ? lw / 2 - 0.14 : -lw / 2 + 0.14));
    at(['metal', cylGeo(0.016, 0.016, 0.9, 8)], hx, 1.05, z + 0.09); // pull handle
    for (const y of [0.65, 1.45]) at(['metal', boxGeo(0.03, 0.03, 0.07)], hx, y, z + 0.05);
  }
}
// punched brick window (Grant St): brick reveals, aluminium frame, limestone sill
function punched(b, m, at, x, y0, w, h) {
  for (const g of revealGeos(x, y0, w, h, 0, -0.25, true)) b.add('brick', g, m);
  b.add('storefrontLit', new THREE.PlaneGeometry(w, h), m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y0 + h / 2, -0.25)));
  at(['ubsAlu', boxGeo(w, 0.06, 0.06)], x, y0 + h * 0.72, -0.22);
  at(['lime', boxGeo(w + 0.3, 0.12, 0.3)], x, y0 - 0.06, 0.06);
  at(['lime', boxGeo(w + 0.4, 0.3, 0.08)], x, y0 + h + 0.15, 0.04);
}
// upper-storey three-light window recessed in the stucco: precast sill and lintel, slim keystone
function upperWindow(b, m, at, w) {
  const y0 = 5.95, h = 2.1, RD = 0.24;
  for (const g of revealGeos(0, y0, w, h, 0, -RD, true)) b.add('ubsStuccoDark', g, m);
  b.add('ubsUpper', new THREE.PlaneGeometry(w, h), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, y0 + h / 2, -RD)));
  for (let i = 0; i <= 3; i++) at(['ubsAlu', boxGeo(0.08, h, 0.1)], -w / 2 + 0.04 + (i * (w - 0.08)) / 3, y0 + h / 2, -RD + 0.05);
  for (const y of [y0 + 0.04, y0 + h - 0.04, y0 + h * 0.76]) at(['ubsAlu', boxGeo(w, 0.08, 0.1)], 0, y, -RD + 0.05);
  at(['ubsStuccoDark', boxGeo(w + 0.4, 0.14, 0.32)], 0, y0 - 0.07, 0.08);
  at(['ubsStuccoDark', boxGeo(w + 0.36, 0.08, 0.26)], 0, y0 - 0.17, 0.06);
  at(['ubsStuccoDark', boxGeo(w + 0.5, 0.3, 0.1)], 0, y0 + h + 0.15, 0.05);
  at(['ubsStucco', boxGeo(0.34, 0.42, 0.14)], 0, y0 + h + 0.15, 0.07);
}
// fixed fabric awning: wall rail, ribs following the slope, front bar, struts to the wall, fabric sagging
// between the ribs, closed sides and a scalloped valance
function awning(b, m, aw, seed) {
  const y1 = 5.5, y0 = 4.45, out = 1.75, z0 = 0.06;
  const nr = Math.max(2, Math.round(aw / 1.1)); // panels between ribs
  const NS = 4; const pos = [], nor = [], uv = [];
  const P = (i, j) => { // i: 0..nr*2 across (half-panel steps), j: 0..NS down the slope
    const tx = i / (nr * 2), ts = j / NS;
    const x = -aw / 2 + aw * tx, y = y1 + (y0 - y1) * ts, z = z0 + (out - z0) * ts;
    const between = Math.abs(Math.sin(Math.PI * ((i % 2) / 2 + 0))) ; // 1 on half-panel points (mid between ribs)
    const sag = 0.045 * between * Math.sin(Math.PI * Math.min(1, ts * 1.15));
    return [x, y - sag, z - sag * 0.3];
  };
  const slopeL = Math.hypot(y1 - y0, out - z0);
  for (let i = 0; i < nr * 2; i++) for (let j = 0; j < NS; j++) {
    const a = P(i, j), c = P(i + 1, j), d = P(i + 1, j + 1), e = P(i, j + 1);
    const ua = [-aw / 2 + (aw * i) / (nr * 2), (j / NS) * slopeL], uc = [-aw / 2 + (aw * (i + 1)) / (nr * 2), (j / NS) * slopeL];
    const ud = [uc[0], ((j + 1) / NS) * slopeL], ue = [ua[0], ((j + 1) / NS) * slopeL];
    for (const [p, q, r, tp, tq, tr] of [[a, e, d, ua, ue, ud], [a, d, c, ua, ud, uc]]) {
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
      if (n[1] < 0) { n = n.map((x) => -x); pos.push(...p, ...r, ...q); uv.push(...tp, ...tr, ...tq); } else { pos.push(...p, ...q, ...r); uv.push(...tp, ...tq, ...tr); }
      nor.push(...n, ...n, ...n);
    }
  }
  b.add('ubsAwning', geoFrom(pos, nor, uv), m);
  // valance with a scalloped hem
  const VH = 0.32, sc = Math.max(3, Math.round(aw / 0.45)), sh = new THREE.Shape();
  sh.moveTo(-aw / 2, 0); sh.lineTo(aw / 2, 0); sh.lineTo(aw / 2, -VH + 0.08);
  for (let i = sc; i > 0; i--) { const xa = -aw / 2 + (aw * i) / sc, xb = -aw / 2 + (aw * (i - 1)) / sc; sh.quadraticCurveTo((xa + xb) / 2, -VH - 0.07, xb, -VH + 0.08); }
  sh.lineTo(-aw / 2, 0);
  const vg = new THREE.ShapeGeometry(sh, 4); const vu = vg.attributes.uv, vp = vg.attributes.position;
  for (let i = 0; i < vu.count; i++) vu.setXY(i, vp.getX(i), -vp.getY(i));
  b.add('ubsAwning', xform(vg, 0, y0, out), m);
  // closed sides
  for (const sx of [-1, 1]) {
    const x = sx * aw / 2;
    b.add('ubsAwning', polyFace([[x, y1, z0], [x, y0, out], [x, y0 - VH + 0.08, out], [x, y0 - 0.1, z0]], [sx, 0, 0]), m);
  }
  // frame: wall rail, ribs, front bar, struts
  const tube = (p0, p1, r = 0.022) => {
    const a = new THREE.Vector3(...p0), c = new THREE.Vector3(...p1), L = a.distanceTo(c);
    const g = new THREE.CylinderGeometry(r, r, L, 6, 1, true); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize());
    g.applyQuaternion(q).translate((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2); b.add('metalDark', g, m);
  };
  tube([-aw / 2, y1 + 0.02, z0], [aw / 2, y1 + 0.02, z0], 0.035);
  tube([-aw / 2, y0 - 0.03, out], [aw / 2, y0 - 0.03, out], 0.025);
  for (let i = 0; i <= nr; i++) {
    const x = -aw / 2 + 0.03 + ((aw - 0.06) * i) / nr;
    tube([x, y1 - 0.03, z0], [x, y0 - 0.03, out - 0.02], 0.018);
    if (i === 0 || i === nr || i % 2 === 0) tube([x, y0 - 0.55, 0.02], [x, y0 - 0.05, out * 0.62], 0.016); // strut to the wall
  }
  void seed;
}
