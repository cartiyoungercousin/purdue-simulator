// Purdue Memorial Union - main (first) floor, after the current PMU building map (Purdue PMU "First Floor" map,
// 2026) laid over the OSM footprint. Local frame = world frame (origin 0,0, rot 0): x east, z south.
//
//  South range (State St side, west -> east): West Main Lounge | East Main Lounge (Presidential Gallery, column bay)
//  | Great Hall (entered from the tower's south doors; Info Desk, Lincoln bust, gold-and-black memorial cross in the
//  floor, bronze honor rolls, campus scale model, POW/MIA Chair of Honor) | 118 Lounge (old Men's Lounge, fireplace)
//  | alcove | 8Eleven Modern Bistro. The long main corridor runs east-west behind them, through the Great Hall, from
//  the west end to the east (Grant St) door. North of the corridor: Evans & Taylor Eye Care, the west corridor (UPS
//  Store, Fidelity, Union Club Hotel Sales) up to the West Great Hall / International Flag Display, Purdue Federal
//  Credit Union, the hall up to the South Ballroom (student-org tabling), restrooms, and the east lobby with Leaps
//  Coffee and the Boiler Up Bar, ending at the doors of the Union Club Hotel lobby (the lobby itself is in the hotel
//  building, whose single-sided shell would show through an opening). The ground-floor Atlas Family Marketplace
//  (Starbucks etc.) is signposted only: the engine's walkable ground cannot go below y = 0.
import * as THREE from 'three';
import { makeTextures, makeAtlas, FLAG_COUNT } from './memorialUnion_tex.js';

const PI = Math.PI;
// plan lines (world metres)
const XW = 201.9, ZS = 298.6, X_WE = 224.0, X_GW = 244.1, X_GE = 258.0, X118E = 276.0, Z118S = 293.5;
const X8W = 284.0, XE = 296.3, Z8S = 293.6, ZC0 = 280.2, ZC1 = 284.8;
const VX0 = 248.6, VX1 = 254.45, VZ1 = 302.05, DX = 251.95; // tower vestibule, door centre (exterior frontispiece)
const XSW = 271.75, BX0 = 285.8, BZ0 = 269.55, BZ1 = 279.9; // SE lobby west wall, Boiler Up Bar room
const HC = 4.5, HL = 6.0, HG = 7.4, H118 = 4.8, HSE = 4.6, HWG = 5.2;

export function meta() {
  return {
    name: 'Purdue Memorial Union',
    origin: [0, 0], rot: 0,
    doors: [
      { out: [DX, 305.7], outYaw: PI, in: [DX, 295.6], inYaw: 0, label: 'South Doors (State St)' },
      { out: [299.7, 281.6], outYaw: -PI / 2, in: [294.2, 281.6], inYaw: PI / 2, label: 'East Doors' },
    ],
    light: { color: 0xfff0dc, ground: 0xb49c7c, hemi: 1.35, dir: 0.85, dirColor: 0xffe8c8, env: 0.4, sun: 0.3, exposure: 1.0 },
  };
}

export async function build(ctx, K) {
  const R = K.rand;
  const T = makeTextures(K);
  const A = makeAtlas(K);
    const SD = THREE.DoubleSide;

  // ---------------- materials (~45) ----------------
  const M = (n, o) => K.mat(n, o);
  M('lime', { map: T.lime, roughness: 0.9 });
  M('limeS', { map: T.limeSmooth, roughness: 0.8 });
  M('plaster', { map: T.plaster, roughness: 0.95 });
  M('oak', { map: T.oak, roughness: 0.6 });
  M('panel', { map: T.panel, roughness: 0.55 });
  M('parquet', { map: T.parquet, roughness: 0.45 });
  M('stone', { map: T.flags, roughness: 0.65 });
  M('quarry', { map: T.quarry, roughness: 0.55 });
  M('carpet', { map: T.carpet, roughness: 1 });
  M('frosted', { color: 0xf1ece2, emissive: 0xffeed2, emissiveIntensity: 0.55, roughness: 0.3, transparent: true, opacity: 0.92 });
  M('rug', { map: T.rug, roughness: 1 });
  M('leaded', new THREE.MeshStandardMaterial({ map: T.leaded, transparent: true, roughness: 0.2, depthWrite: false, side: SD }));
  M('stained', { map: T.stained, emissive: 0xffffff, emissiveMap: T.stained, emissiveIntensity: 0.6, roughness: 0.4, side: SD });
  M('glass', new THREE.MeshStandardMaterial({ color: 0xcfe0e6, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.1, depthWrite: false, side: SD }));
  const fireMat = M('fire', new THREE.MeshBasicMaterial({ map: T.fire, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: SD }));
  const emberMat = M('ember', { color: 0x220a02, emissive: 0xff5a10, emissiveIntensity: 1.3 });
  M('soot', { color: 0x1c1613, roughness: 1 });
  M('iron', { color: 0x1d1c1b, roughness: 0.5, metalness: 0.6 });
  M('brass', { color: 0xb08d4a, roughness: 0.35, metalness: 0.85 });
  M('bronze', { color: 0x5e4426, roughness: 0.45, metalness: 0.7 });
  M('glow', { color: 0xfff2d8, emissive: 0xffd79a, emissiveIntensity: 2.2 });
  M('shade', { color: 0xf2e2bf, emissive: 0xe8c890, emissiveIntensity: 0.8, side: SD });
  M('greenShade', { color: 0x1f5a35, emissive: 0x0b2a16, emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.3 });
  M('leather', { color: 0x5a2418, roughness: 0.5 });
  M('leatherBr', { color: 0x6b4426, roughness: 0.55 });
  M('fabGold', { color: 0xb39255, roughness: 0.95 });
  M('fabGreen', { color: 0x3d4a33, roughness: 0.95 });
  M('fabNavy', { color: 0x27334b, roughness: 0.95 });
  M('walnut', { map: T.oak, color: 0xc29a78, roughness: 0.45 });
  M('marble', { color: 0xe9e6df, roughness: 0.22 });
  M('black', { color: 0x151515, roughness: 0.5 });
  M('steel', { color: 0xb9bcbf, roughness: 0.3, metalness: 0.8 });
  M('white', { color: 0xf1efe9, roughness: 0.7 });
  M('shopFloor', { color: 0xc4bfb5, roughness: 0.6 });
  M('plant', { color: 0x2f5a2a, roughness: 0.8 });
  M('books', { map: T.books, roughness: 0.8 });
  for (let p = 0; p < A.pages; p++) {
    const at = K.tex('atlas' + p, 2048, 2048, (g) => A.paint(g, p), { clamp: true });
    M('art' + p, { map: at, roughness: 0.6 });
    M('artD' + p, { map: at, roughness: 0.85, side: SD });
    M('sign' + p, { map: at, emissive: 0xffffff, emissiveMap: at, emissiveIntensity: 0.8, roughness: 0.5 });
  }
  M('gold', { color: 0xc9a24a, roughness: 0.3, metalness: 0.6 });
  M('geo', { map: T.geo, roughness: 0.4 });
  M('greyFab', { color: 0x6f7073, roughness: 0.95 });
  M('amber', { color: 0x3a2408, emissive: 0xc87a1e, emissiveIntensity: 0.75, roughness: 0.4 });
  M('navy', { color: 0x1b2333, roughness: 0.6 });

  // ---------------- helpers ----------------
  const D = { solid: false };
  const cs = Math.cos, sn = Math.sin;
  const P = (x, z, a, u, v) => [x + u * cs(a) + v * sn(a), z - u * sn(a) + v * cs(a)];
  const lbox = (m, x, z, a, u, y, v, w, h, d, o = {}) => { const [px, pz] = P(x, z, a, u, v); K.box(m, px, y, pz, w, h, d, { solid: false, ...o, ry: a + (o.ry || 0) }); };
  const lcyl = (m, x, z, a, u, y, v, rt, rb, h, o = {}) => { const [px, pz] = P(x, z, a, u, v); K.cyl(m, px, y, pz, rt, rb, h, { solid: false, seg: 10, ...o }); };
  const mtx = (x, y, z, ry = 0, rx = 0, rz = 0, s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(...s));
  const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  // atlas quad facing (sin ry, cos ry)
  function aq(kind, key, x, y, z, w, h, ry = 0, rx = 0) {
    const e = A.rect[key]; if (!e) { console.warn('[pmu] no atlas', key); return; }
    const r = e.uv, mat = kind + e.page;
    const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + uv.getX(i) * (r[2] - r[0]), r[1] + uv.getY(i) * (r[3] - r[1]));
    K.add(mat, g, mtx(x, y, z, ry, rx));
  }
  const floor = (m, poly, tile, y = 0) => K.floor(m, poly, y, { tile });
  function ceil(m, poly, y, tile = 2) { K.ceiling(m, poly, y, { tile }); K.solidPoly(poly, y, y + 0.4); }

  // ---------- arches ----------
  function archPts(w, rise, kind, n = 14) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const u = -1 + (2 * i) / n;
      const y = kind === 'round' ? rise * Math.sqrt(Math.max(0, 1 - u * u)) : rise * Math.pow(1 - Math.abs(u), 0.5);
      pts.push([(u * w) / 2, y]);
    }
    return pts;
  }
  // spandrel infill + moulded ring over an opening (centre cx,cz; wall rotation ry; spring height ys)
  function arch(cx, cz, ry, w, ys, rise, t, kind, trim = 0.17) {
    const pin = archPts(w, rise, kind);
    const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); for (const [x, y] of pin) sh.lineTo(x, y); sh.lineTo(w / 2, rise + 0.06); sh.lineTo(-w / 2, rise + 0.06); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 4 }); g.translate(0, 0, -t / 2);
    K.add('lime', g, mtx(cx, ys, cz, ry), { tile: 2.4 });
    const pout = archPts(w + 2 * trim, rise + trim, kind);
    const rs = new THREE.Shape(); rs.moveTo(pout[0][0], 0); for (const [x, y] of pout) rs.lineTo(x, y); rs.lineTo(w / 2, 0);
    for (let i = pin.length - 1; i >= 0; i--) rs.lineTo(pin[i][0], pin[i][1]); rs.closePath();
    const rg = new THREE.ExtrudeGeometry(rs, { depth: t + 0.1, bevelEnabled: false }); rg.translate(0, 0, -(t + 0.1) / 2);
    K.add('limeS', rg, mtx(cx, ys, cz, ry), { tile: 1 });
  }
  function glassPane(mat, cx, cz, ry, w, y0, ys, rise, kind) {
    const sh = new THREE.Shape(); sh.moveTo(-w / 2, y0); sh.lineTo(w / 2, y0); sh.lineTo(w / 2, ys);
    if (rise > 0) for (const [x, y] of archPts(w, rise, kind).reverse()) sh.lineTo(x, ys + y); else sh.lineTo(-w / 2, ys);
    sh.closePath();
    const g = new THREE.ShapeGeometry(sh, 4);
    if (mat === 'stained') { const p = g.attributes.position, uv = g.attributes.uv; const H = ys + rise - y0; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getY(i) - y0) / H); }
    K.add(mat, g, mtx(cx, 0, cz, ry));
  }

  // ---------- walls ----------
  // Axis-aligned wall from (x0,z0) to (x1,z1) with x0<=x1, z0<=z1. ops: {c0,c1 (absolute coords along the wall), y0, ys
  // (spring / head), rise, kind, glass, leaf (closed door material), noTrim}. wain: {h, sides:[+1|-1]} (normal = +z for
  // walls along x, -x for walls along z... computed as (-uz, ux)).
  function wall(x0, z0, x1, z1, h, ops = [], o = {}) {
    const t = o.t ?? 0.3, alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = alongX ? x1 - x0 : z1 - z0;
    const base = alongX ? x0 : z0, ry = alongX ? 0 : -PI / 2;
    const nx = alongX ? 0 : -1, nz = alongX ? 1 : 0;
    const at = (s) => (alongX ? [x0 + s, z0] : [x0, z0 + s]);
    const opn = ops.map((p) => ({ ...p, a: p.c0 - base, b: p.c1 - base, y0: p.y0 ?? 0, top: (p.ys ?? 2.4) + (p.rise || 0) }));
    K.wall(o.mat || 'lime', x0, z0, x1, z1, { h, t, tile: 2.4, openings: opn.map((p) => ({ a: p.a, b: p.b, y0: p.y0, y1: p.top })) });
    for (const p of opn) {
      const w = p.b - p.a, [cx, cz] = at((p.a + p.b) / 2), ys = p.ys ?? 2.4;
      if (p.rise) arch(cx, cz, ry, w, ys, p.rise, t, p.kind || 'tudor');
      else if (!p.noTrim) K.box('limeS', cx, ys + 0.09, cz, alongX ? w + 0.34 : t + 0.1, 0.18, alongX ? t + 0.1 : w + 0.34, D);
      if (!p.noTrim) for (const s of [p.a - 0.085, p.b + 0.085]) { const [jx, jz] = at(s); K.box('limeS', jx, (p.y0 + ys) / 2, jz, alongX ? 0.17 : t + 0.1, ys - p.y0, alongX ? t + 0.1 : 0.17, D); }
      if (p.glass) {
        glassPane(p.glass, cx, cz, ry, w, p.y0, ys, p.rise || 0, p.kind || 'tudor');
        if (p.y0 > 0.25 && !p.noTrim) K.box('limeS', cx, p.y0 - 0.05, cz, alongX ? w + 0.3 : t + 0.18, 0.1, alongX ? t + 0.18 : w + 0.3, D);
        if (w > 1.2 && p.glass !== 'glass') { K.box('iron', cx, (p.y0 + ys) / 2, cz, alongX ? 0.05 : 0.07, ys - p.y0, alongX ? 0.07 : 0.05, D); K.box('iron', cx, ys, cz, alongX ? w : 0.07, 0.05, alongX ? 0.07 : w, D); }
        if (p.glass === 'glass') K.box('black', cx, (p.y0 + ys) / 2, cz, alongX ? 0.05 : 0.06, ys - p.y0, alongX ? 0.06 : 0.05, D);
      }
      if (p.leaf) { // closed double doors (solid)
        K.box(p.leaf, cx, (p.y0 + ys) / 2, cz, alongX ? w : 0.09, ys - p.y0, alongX ? 0.09 : w, D);
        K.solid(cx, cz, alongX ? w + 0.02 : t + 0.04, alongX ? t + 0.04 : w + 0.02, { y0: p.y0, y1: p.top });
        for (const sgn of [-1, 1]) for (const side of [-1, 1]) { const [hx, hz] = at((p.a + p.b) / 2 + sgn * 0.12); K.box('brass', hx + nx * side * 0.07, 1.05, hz + nz * side * 0.07, alongX ? 0.03 : 0.04, 0.4, alongX ? 0.04 : 0.03, D); }
        if (p.rise) glassPane(p.fan || p.leaf, cx, cz, ry, w, ys, ys, p.rise, p.kind || 'tudor');
        if (p.leafGlass) for (const sgn of [-1, 1]) { const [gx, gz] = at((p.a + p.b) / 2 + sgn * w / 4); K.box('glass', gx, ys * 0.62, gz, alongX ? w / 2 - 0.3 : 0.11, ys * 0.5, alongX ? 0.11 : w / 2 - 0.3, D); }
      }
    }
    // baseboards / wainscot
    const ivals = (yLim) => { const out = []; let c = 0; for (const p of [...opn].sort((q, r2) => q.a - r2.a)) { if (p.y0 < yLim) { if (p.a > c) out.push([c, p.a]); c = Math.max(c, p.b); } } if (c < L) out.push([c, L]); return out; };
    const wsides = o.wain ? o.wain.sides : [];
    for (const side of [-1, 1]) {
      if (o.bare && o.bare.includes(side)) continue;
      const wainH = wsides.includes(side) ? o.wain.h : 0;
      for (const [a, b] of ivals(Math.max(0.3, wainH))) {
        const len = b - a; if (len < 0.05) continue;
        const [cx, cz] = at((a + b) / 2), off = side * (t / 2 + 0.025);
        if (wainH) {
          K.box('panel', cx + nx * off, wainH / 2, cz + nz * off, alongX ? len : 0.05, wainH, alongX ? 0.05 : len, { solid: false, tile: 1.2 });
          K.box('oak', cx + nx * side * (t / 2 + 0.05), wainH, cz + nz * side * (t / 2 + 0.05), alongX ? len : 0.1, 0.07, alongX ? 0.1 : len, D);
        }
        K.box(wainH ? 'oak' : 'limeS', cx + nx * side * (t / 2 + 0.03), 0.09, cz + nz * side * (t / 2 + 0.03), alongX ? len : 0.06, 0.18, alongX ? 0.06 : len, D);
      }
    }
  }
  // crown moulding round a room
  function cornice(x0, z0, x1, z1, y, m = 'limeS') {
    K.box(m, (x0 + x1) / 2, y - 0.14, z0 + 0.09, x1 - x0, 0.28, 0.18, D); K.box(m, (x0 + x1) / 2, y - 0.14, z1 - 0.09, x1 - x0, 0.28, 0.18, D);
    K.box(m, x0 + 0.09, y - 0.14, (z0 + z1) / 2, 0.18, 0.28, z1 - z0, D); K.box(m, x1 - 0.09, y - 0.14, (z0 + z1) / 2, 0.18, 0.28, z1 - z0, D);
  }
  // timber beams spanning a room (alongX: beams run along x, spaced along z)
  function beams(x0, z0, x1, z1, y, alongX, step, bw = 0.32, bh = 0.45, corbel = true) {
    const span0 = alongX ? z0 : x0, span1 = alongX ? z1 : x1, n = Math.max(1, Math.round((span1 - span0) / step));
    for (let i = 1; i < n; i++) {
      const s = span0 + ((span1 - span0) * i) / n;
      if (alongX) K.box('oak', (x0 + x1) / 2, y - bh / 2, s, x1 - x0, bh, bw, { solid: false, tile: 2 });
      else K.box('oak', s, y - bh / 2, (z0 + z1) / 2, bw, bh, z1 - z0, { solid: false, tile: 2 });
      if (corbel) for (const e of [0, 1]) {
        if (alongX) K.box('limeS', e ? x1 - 0.2 : x0 + 0.2, y - bh - 0.25, s, 0.4, 0.5, bw + 0.08, D);
        else K.box('limeS', s, y - bh - 0.25, e ? z1 - 0.2 : z0 + 0.2, bw + 0.08, 0.5, 0.4, D);
      }
    }
    // wall plates
    if (alongX) { K.box('oak', (x0 + x1) / 2, y - 0.15, z0 + 0.12, x1 - x0, 0.3, 0.24, D); K.box('oak', (x0 + x1) / 2, y - 0.15, z1 - 0.12, x1 - x0, 0.3, 0.24, D); }
    else { K.box('oak', x0 + 0.12, y - 0.15, (z0 + z1) / 2, 0.24, 0.3, z1 - z0, D); K.box('oak', x1 - 0.12, y - 0.15, (z0 + z1) / 2, 0.24, 0.3, z1 - z0, D); }
  }

  // ---------- lights ----------
  const torus = (m, x, y, z, r, tube, seg = 24) => K.add(m, new THREE.TorusGeometry(r, tube, 5, seg), mtx(x, y, z, 0, PI / 2));
  function chandelier(x, z, yTop, drop, Rr = 0.9, n = 12) {
    const y = yTop - drop;
    K.cyl('iron', x, yTop - (drop - 0.4) / 2, z, 0.025, 0.025, drop - 0.4, { solid: false, seg: 6 });
    K.cyl('iron', x, yTop - 0.06, z, 0.18, 0.12, 0.12, { solid: false, seg: 8 });
    torus('iron', x, y, z, Rr, 0.035); torus('iron', x, y + 0.55, z, Rr * 0.55, 0.03, 16);
    K.cyl('iron', x, y + 0.2, z, 0.08, 0.05, 0.8, { solid: false, seg: 8 });
    K.add('iron', new THREE.SphereGeometry(0.12, 8, 6), mtx(x, y - 0.25, z));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2, cx = x + cs(a) * Rr, cz = z + sn(a) * Rr;
      K.box('iron', (x + cx) / 2, y - 0.05, (z + cz) / 2, Rr, 0.025, 0.025, { solid: false, ry: -a });
      K.cyl('shade', cx, y + 0.12, cz, 0.022, 0.022, 0.18, { solid: false, seg: 6 });
      K.add('glow', new THREE.SphereGeometry(0.045, 6, 4), mtx(cx, y + 0.25, cz, 0, 0, 0, [1, 1.6, 1]));
    }
    for (let i = 0; i < Math.round(n / 2); i++) {
      const a = (i / Math.round(n / 2)) * PI * 2 + 0.3, cx = x + cs(a) * Rr * 0.55, cz = z + sn(a) * Rr * 0.55;
      K.cyl('shade', cx, y + 0.65, cz, 0.02, 0.02, 0.16, { solid: false, seg: 6 });
      K.add('glow', new THREE.SphereGeometry(0.04, 6, 4), mtx(cx, y + 0.78, cz, 0, 0, 0, [1, 1.6, 1]));
    }
  }
  function lantern(x, z, yTop, drop = 1.2) {
    const y = yTop - drop;
    K.cyl('iron', x, yTop - drop / 2 + 0.2, z, 0.015, 0.015, drop - 0.4, { solid: false, seg: 4 });
    K.cyl('iron', x, y + 0.42, z, 0.08, 0.3, 0.16, { solid: false, seg: 6 });
    K.cyl('shade', x, y + 0.08, z, 0.25, 0.2, 0.52, { solid: false, seg: 6 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2 + PI / 6; K.box('iron', x + cs(a) * 0.24, y + 0.08, z + sn(a) * 0.24, 0.03, 0.54, 0.03, D); }
    K.cyl('iron', x, y - 0.22, z, 0.2, 0.06, 0.1, { solid: false, seg: 6 });
    K.add('glow', new THREE.SphereGeometry(0.08, 6, 4), mtx(x, y + 0.1, z));
  }
  function sconce(x, y, z, a) { // a = direction it faces (away from wall)
    lbox('iron', x, z, a, 0, y, 0.03, 0.12, 0.3, 0.05); lbox('iron', x, z, a, 0, y + 0.05, 0.14, 0.03, 0.03, 0.25);
    const [px, pz] = P(x, z, a, 0, 0.26); K.cyl('shade', px, y + 0.18, pz, 0.08, 0.13, 0.2, { solid: false, seg: 8 });
    K.add('glow', new THREE.SphereGeometry(0.05, 6, 4), mtx(px, y + 0.14, pz));
  }
  function pendant(x, z, yTop, drop, r = 0.22) { // modern drum pendant
    K.cyl('black', x, yTop - drop / 2, z, 0.01, 0.01, drop, { solid: false, seg: 4 });
    K.cyl('shade', x, yTop - drop - 0.12, z, r, r, 0.24, { solid: false, seg: 12, open: true });
    K.add('glow', new THREE.SphereGeometry(0.06, 6, 4), mtx(x, yTop - drop - 0.14, z));
  }

  function bistroPendant(x, z, drop) { // black cylinder with an antique brass band
    K.cyl('black', x, HSE + (1.0 - drop) / 2, z, 0.008, 0.008, drop + 1.0, { solid: false, seg: 4 });
    const y = HSE - drop - 0.14;
    K.cyl('black', x, y, z, 0.11, 0.11, 0.36, { solid: false, seg: 12 });
    K.cyl('brass', x, y - 0.11, z, 0.116, 0.116, 0.05, { solid: false, seg: 12, open: true });
    K.add('glow', new THREE.SphereGeometry(0.06, 6, 4), mtx(x, y - 0.18, z));
  }

  // ---------- furniture ----------
  const seats = []; // {x,z,ry,y,table}
  function sofa(x, z, a, L = 2.1, m = 'leather') {
    lbox(m, x, z, a, 0, 0.22, 0, L, 0.3, 0.9); lbox(m, x, z, a, 0, 0.42, 0.06, L - 0.36, 0.12, 0.74);
    lbox(m, x, z, a, 0, 0.68, -0.35, L, 0.62, 0.2); for (const s of [-1, 1]) lbox(m, x, z, a, s * (L / 2 - 0.09), 0.52, 0, 0.18, 0.6, 0.9);
    for (const s of [-1, 1]) for (const v of [-0.35, 0.35]) lbox('black', x, z, a, s * (L / 2 - 0.1), 0.035, v, 0.06, 0.07, 0.06);
    const [px, pz] = P(x, z, a, 0, 0); K.solid(px, pz, L, 0.9, { ry: a, y0: 0, y1: 0.95 });
    const n = Math.max(1, Math.round((L - 0.36) / 0.62)), out = [];
    for (let k = 0; k < n; k++) { const [sx, sz] = P(x, z, a, (k - (n - 1) / 2) * ((L - 0.36) / n), 0.08); out.push({ x: sx, z: sz, ry: a, y: 0.48 }); }
    seats.push(...out); return out;
  }
  function armchair(x, z, a, m = 'leather') { return sofa(x, z, a, 0.95, m); }
  function chair(x, z, a, m = 'oak') {
    lbox(m, x, z, a, 0, 0.45, 0, 0.46, 0.05, 0.46); lbox(m, x, z, a, 0, 0.74, -0.21, 0.46, 0.55, 0.05);
    for (const u of [-0.2, 0.2]) for (const v of [-0.2, 0.2]) lbox(m, x, z, a, u, 0.22, v, 0.04, 0.44, 0.04);
    return { x, z, ry: a, y: 0.47 };
  }
  function stool(x, z, h = 0.78) { K.cyl('black', x, h / 2, z, 0.025, 0.025, h, { solid: false, seg: 5 }); K.cyl('leather', x, h, z, 0.19, 0.18, 0.07, { solid: false, seg: 10 }); torus('steel', x, h * 0.35, z, 0.16, 0.012, 10); return { x, z, y: h + 0.02 }; }
  function table(x, z, a, w, d, h = 0.75, m = 'walnut', solid = true) {
    lbox(m, x, z, a, 0, h - 0.025, 0, w, 0.05, d);
    for (const su of [-1, 1]) for (const sv of [-1, 1]) lbox(m, x, z, a, su * (w / 2 - 0.08), (h - 0.05) / 2, sv * (d / 2 - 0.08), 0.06, h - 0.05, 0.06);
    if (solid) { const [px, pz] = P(x, z, a, 0, 0); K.solid(px, pz, w, d, { ry: a, y0: 0, y1: Math.max(h, 0.9) }); }
  }
  // long library table with chairs both sides and green-shaded brass lamps
  function libTable(x, z, a, len, per, lamps = true) {
    table(x, z, a, len, 1.1, 0.76, 'walnut', false);
    const [px, pz] = P(x, z, a, 0, 0); K.solid(px, pz, len + 0.2, 2.5, { ry: a, y0: 0, y1: 0.8 });
    const out = [];
    for (let k = 0; k < per; k++) {
      const u = (k - (per - 1) / 2) * (len / per);
      for (const s of [-1, 1]) { const [cx, cz] = P(x, z, a, u, s * 0.88); const st = chair(cx, cz, s > 0 ? a + PI : a); st.table = 0.76; out.push(st); }
    }
    if (lamps) for (let u = -len / 2 + 0.8; u < len / 2 - 0.4; u += 1.6) {
      const [lx, lz] = P(x, z, a, u, 0);
      K.cyl('brass', lx, 0.8, lz, 0.08, 0.1, 0.04, { solid: false, seg: 8 }); K.cyl('brass', lx, 1.0, lz, 0.012, 0.012, 0.4, { solid: false, seg: 4 });
      lbox('greenShade', lx, lz, a, 0, 1.2, 0, 0.42, 0.12, 0.16); lbox('glow', lx, lz, a, 0, 1.13, 0, 0.36, 0.02, 0.1);
    }
    seats.push(...out); return out;
  }
  function roundTable(x, z, Rt = 0.55, n = 4, h = 0.75, a0 = 0, m = 'walnut') {
    K.cyl(m, x, h - 0.025, z, Rt, Rt, 0.05, { solid: false, seg: 18 }); K.cyl('iron', x, h / 2, z, 0.05, 0.05, h, { solid: false, seg: 6 }); K.cyl('iron', x, 0.03, z, 0.3, 0.3, 0.05, { solid: false, seg: 10 });
    K.solidCircle(x, z, n ? Rt + 0.55 : Rt + 0.1, 0, Math.max(h, 0.9));
    const out = [];
    for (let i = 0; i < n; i++) { const t = a0 + (i / n) * PI * 2, cx = x + sn(t) * (Rt + 0.42), cz = z + cs(t) * (Rt + 0.42); const st = chair(cx, cz, t + PI); st.table = h; out.push(st); }
    seats.push(...out); return out;
  }
  function coffeeTable(x, z, a, w = 1.2, d = 0.6) { table(x, z, a, w, d, 0.42, 'oak'); lbox('books', x, z, a, -0.2, 0.44, 0, 0.3, 0.04, 0.22); }
  function endLamp(x, z) { table(x, z, 0, 0.5, 0.5, 0.58, 'oak'); K.cyl('brass', x, 0.82, z, 0.02, 0.05, 0.45, { solid: false, seg: 6 }); K.cyl('shade', x, 1.12, z, 0.14, 0.22, 0.28, { solid: false, seg: 12, open: true }); K.add('glow', new THREE.SphereGeometry(0.05, 6, 4), mtx(x, 1.05, z)); }
  function plant(x, z, s = 1) {
    K.cyl('black', x, 0.25 * s, z, 0.24 * s, 0.18 * s, 0.5 * s, { seg: 10 });
    for (let i = 0; i < 7; i++) { const a = (i / 7) * PI * 2, rr = 0.18 * s; K.add('plant', new THREE.SphereGeometry(0.22 * s, 6, 5), mtx(x + cs(a) * rr, (0.75 + (i % 3) * 0.22) * s, z + sn(a) * rr, 0, 0, 0, [1, 1.3, 1])); }
    K.add('plant', new THREE.SphereGeometry(0.25 * s, 6, 5), mtx(x, 1.35 * s, z, 0, 0, 0, [1, 1.4, 1]));
  }
  function bench(x, z, a, L = 1.8) { lbox('oak', x, z, a, 0, 0.44, 0, L, 0.06, 0.42); lbox('oak', x, z, a, 0, 0.75, -0.19, L, 0.4, 0.05); for (const s of [-1, 1]) lbox('oak', x, z, a, s * (L / 2 - 0.08), 0.22, 0, 0.07, 0.44, 0.42); const [px, pz] = P(x, z, a, 0, 0); K.solid(px, pz, L, 0.45, { ry: a, y0: 0, y1: 0.8 }); const out = []; for (const u of [-L / 4, L / 4]) { const [sx, sz] = P(x, z, a, u, 0.02); out.push({ x: sx, z: sz, ry: a, y: 0.47 }); } seats.push(...out); return out; }
  function rug(x, z, w, d, a = 0) { K.plane('rug', x, 0.012, z, w, d, { rx: -PI / 2, ry: a }); }
  function frame(key, x, y, z, w, h, ry, m = 'art', fm = 'gold') { aq(m, key, x + sn(ry) * 0.035, y, z + cs(ry) * 0.035, w, h, ry); lbox(fm, x, z, ry, 0, y, 0, w + 0.12, h + 0.12, 0.05); }
  function bust(x, z, a, m = 'bronze', ped = 'limeS', lincoln = false) {
    K.box(ped, x, 0.55, z, 0.5, 1.1, 0.5, { ry: a }); K.box(ped, x, 1.12, z, 0.6, 0.06, 0.6, { solid: false, ry: a }); K.box(ped, x, 0.04, z, 0.6, 0.08, 0.6, { solid: false, ry: a });
    K.add(m, new THREE.SphereGeometry(0.26, 10, 6, 0, PI * 2, 0, PI / 2), mtx(x, 1.15, z, a, 0, 0, [1, 0.75, 0.55]));
    K.cyl(m, x, 1.38, z, 0.06, 0.07, 0.14, { solid: false, seg: 8 });
    const [hx, hz] = P(x, z, a, 0, 0.02); K.add(m, new THREE.SphereGeometry(0.115, 10, 8), mtx(hx, 1.55, hz, a, 0, 0, [0.88, 1.12, 1]));
    if (lincoln) { const [bx, bz] = P(x, z, a, 0, 0.06); K.add(m, new THREE.SphereGeometry(0.09, 8, 6), mtx(bx, 1.45, bz, a, 0, 0, [1, 0.8, 0.8])); const [nx2, nz2] = P(x, z, a, 0, 0.13); K.add('gold', new THREE.SphereGeometry(0.025, 6, 4), mtx(nx2, 1.56, nz2)); }
    else { const [nx2, nz2] = P(x, z, a, 0, 0.12); K.add(m, new THREE.SphereGeometry(0.022, 6, 4), mtx(nx2, 1.55, nz2)); }
  }
  function laptop(x, z, ry, y) { // ry = user's facing; laptop in front of the user
    const [lx, lz] = P(x, z, ry, 0, 0.42); lbox('steel', lx, lz, ry, 0, y + 0.01, 0, 0.32, 0.015, 0.22);
    const [sx, sz] = P(x, z, ry, 0, 0.54); aq('sign', R() < 0.6 ? 'laptop' : 'laptop2', sx, y + 0.12, sz, 0.31, 0.2, ry + PI, 0.25);
    lbox('steel', sx, sz, ry, 0, y + 0.12, 0.012, 0.32, 0.21, 0.01, { rx: -0.25 });
  }
  function tableProps(st) {
    if (!st.table) return;
    const r = R();
    if (r < 0.55) laptop(st.x, st.z, st.ry, st.table);
    else if (r < 0.8) { const [bx, bz] = P(st.x, st.z, st.ry, 0.05, 0.42); lbox('white', bx, bz, st.ry + 0.2, 0, st.table + 0.012, 0, 0.21, 0.02, 0.28); }
    if (R() < 0.35) { const [cx, cz] = P(st.x, st.z, st.ry, 0.25, 0.4); K.cyl('white', cx, st.table + 0.06, cz, 0.04, 0.035, 0.12, { solid: false, seg: 8 }); }
  }
  // seat people on a list of seats
  const GOLDTOPS = ['#cfb991', '#1c1c1c', '#c28e0e', '#e6e4df', '#2a3550', '#8a8d90', '#5a1f24', '#2f4a36', '#d8d2c4', '#3d5a80', '#9c2f2f', '#6b7f99', '#f2f2f0'];
  function sit(list, p = 0.8, props = true) {
    for (const s of list) {
      if (R() > p) { if (props && s.table && R() < 0.3) tableProps(s); continue; }
      K.person(s.x, s.y, s.z, s.ry + (R() - 0.5) * 0.2, { pose: 'sit', top: pick(GOLDTOPS), phone: s.table ? 0.1 : 0.4, pack: 0.05 });
      if (props) tableProps(s);
    }
  }
  const stand = (x, z, ry, o = {}) => K.person(x, 0, z, ry, { pose: 'stand', top: pick(GOLDTOPS), ...o });
  function group(x, z, n = 3, rr = 0.55) { const a0 = R() * PI * 2; for (let i = 0; i < n; i++) { const t = a0 + (i / n) * PI * 2; stand(x + sn(t) * rr, z + cs(t) * rr, t + PI + (R() - 0.5) * 0.3, { phone: 0.15, pack: 0.5 }); } }
  const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

  // fireplace on a wall; (x,z) = wall face point, a = facing direction (into the room)
  function fireplace(x, z, a, wide = 3.4) {
    const hw = wide / 2;
    lbox('limeS', x, z, a, 0, 0.04, 0.55, wide + 0.6, 0.08, 1.1); // hearth
    for (const s of [-1, 1]) { lbox('limeS', x, z, a, s * (hw - 0.3), 0.85, 0.28, 0.6, 1.7, 0.56); lbox('limeS', x, z, a, s * (hw - 0.3), 1.85, 0.3, 0.75, 0.3, 0.62); }
    lbox('limeS', x, z, a, 0, 1.55, 0.28, wide - 1.2, 0.3, 0.56);
    lbox('limeS', x, z, a, 0, 2.05, 0.33, wide + 0.3, 0.14, 0.7); // mantel shelf
    lbox('limeS', x, z, a, 0, 2.95, 0.12, wide - 0.4, 1.7, 0.24); // overmantel
    lbox('lime', x, z, a, 0, 2.95, 0.25, wide - 0.9, 1.3, 0.06);
    // carved shield and P
    lbox('gold', x, z, a, 0, 3.0, 0.3, 0.5, 0.55, 0.05); lbox('gold', x, z, a, 0, 2.66, 0.3, 0.3, 0.16, 0.05); lbox('black', x, z, a, 0, 2.95, 0.33, 0.06, 0.6, 0.02); lbox('black', x, z, a, 0, 3.02, 0.33, 0.44, 0.06, 0.02);
    lbox('soot', x, z, a, 0, 0.7, 0.04, wide - 1.2, 1.4, 0.08); // firebox back
    for (const s of [-1, 1]) lbox('soot', x, z, a, s * (hw - 0.62), 0.7, 0.3, 0.04, 1.4, 0.5);
    lbox('soot', x, z, a, 0, 1.38, 0.3, wide - 1.2, 0.04, 0.5);
    for (let k = 0; k < 3; k++) { const [lx, lz] = P(x, z, a, (k - 1) * 0.35, 0.3 + (k % 2) * 0.08); K.cyl('oak', lx, 0.2 + (k % 2) * 0.08, lz, 0.08, 0.08, 0.7, { solid: false, seg: 6, rx: PI / 2, ry: a + PI / 2 + (k - 1) * 0.3 }); }
    lbox('iron', x, z, a, 0, 0.1, 0.32, 0.9, 0.06, 0.3);
    const [ex, ez] = P(x, z, a, 0, 0.32); K.add('ember', new THREE.PlaneGeometry(0.9, 0.35), mtx(ex, 0.14, ez, a, -PI / 2));
    for (const d of [-0.5, 0.5]) { const [fx, fz] = P(x, z, a, 0, 0.32); K.add('fire', new THREE.PlaneGeometry(0.95, 0.75), mtx(fx, 0.55, fz, a + d)); }
    // fire screen
    lbox('iron', x, z, a, 0, 0.45, 0.72, wide - 1.3, 0.85, 0.02);
    const [px, pz] = P(x, z, a, 0, 0.5); K.solid(px, pz, wide + 0.6, 1.0, { ry: a, y0: 0, y1: 2.0 });
  }

  // =====================================================================================
  // FLOORS
  floor('parquet', rect(XW, ZC1, X_GW, ZS), 2.6); // both main lounges
  floor('quarry', rect(XW, ZC0, X_GW, ZC1), 1.2);
  floor('stone', rect(X_GW, ZC0, X_GE, ZS), 2.4); // Great Hall incl. corridor strip
  floor('stone', rect(VX0, ZS, VX1, VZ1), 2.4);
  floor('quarry', rect(X_GE, ZC0, XE, ZC1), 1.2);
  floor('carpet', rect(X_GE, ZC1, X118E, Z118S), 1);
  floor('quarry', rect(X118E, ZC1, X8W, Z118S), 1.2);
  floor('geo', rect(X8W, ZC1, XE, Z8S), 1.2);
  floor('quarry', [[XSW, 261.7], [286.95, 261.7], [286.95, 265.45], [291.55, 265.45], [291.55, BZ0], [BX0, BZ0], [BX0, BZ1], [XE, BZ1], [XE, ZC0], [XSW, ZC0]], 1.2);
  floor('parquet', rect(BX0, BZ0, XE, BZ1), 2.6);
    floor('quarry', rect(211.8, 233.6, 216.0, ZC0), 1.2); // west corridor
  floor('parquet', rect(201.2, 233.6, 211.8, 243.0), 2.6); // West Great Hall
  floor('quarry', rect(234.6, 256.9, X_GW, ZC0), 1.2); // ballroom hall
  floor('shopFloor', rect(202.3, 243.0, 211.8, ZC0), 2);
  floor('shopFloor', rect(216.0, 257.6, 234.6, ZC0), 2);

  // memorial cross in the Great Hall floor: gold tiles edged in black (WWI memorial, 67 Purdue dead)
  {
    const cx = (X_GW + X_GE) / 2, cz = 291.6;
    const arm = (x0, z0, x1, z1, m, y) => floor(m, rect(x0, z0, x1, z1), 1, y);
    arm(cx - 0.42, cz - 2.2, cx + 0.42, cz + 3.4, 'black', 0.004); arm(cx - 1.95, cz - 0.62, cx + 1.95, cz + 0.22, 'black', 0.004);
    arm(cx - 0.3, cz - 2.08, cx + 0.3, cz + 3.28, 'gold', 0.008); arm(cx - 1.83, cz - 0.5, cx + 1.83, cz + 0.1, 'gold', 0.008);
  }

  // =====================================================================================
  // WALLS
  const win = (c, w, y0, ys, rise, kind = 'round', glass = 'leaded') => ({ c0: c - w / 2, c1: c + w / 2, y0, ys, rise, kind, glass });
  const door = (c0, c1, ys, rise = 0, kind = 'tudor', o = {}) => ({ c0, c1, y0: 0, ys, rise, kind, ...o });
  // south facade (State St): lounges and Great Hall
  wall(XW - 0.15, ZS, X_GE + 0.15, ZS, HG, [
    ...[205.2, 209.5, 213.8, 218.1, 222.2].map((c) => win(c, 1.9, 0.9, 3.6, 0.95)),
    ...[227.4, 231.7, 236.0, 240.3].map((c) => win(c, 2.0, 0.7, 4.0, 1.0)),
    win(246.1, 1.3, 1.2, 4.6, 0.65, 'round', 'stained'), win(256.3, 1.3, 1.2, 4.6, 0.65, 'round', 'stained'),
    door(249.3, 253.3, 3.4, 1.2),
  ], { wain: { h: 1.25, sides: [-1] } });
  // west end wall (lounge + corridor end window)
  wall(XW, ZC0 - 0.15, XW, ZS, HL, [win(282.5, 2.6, 1.0, 3.4, 0.9, 'tudor', 'stained')], { wain: { h: 1.25, sides: [-1] } });
  // lounge divider with wide Tudor arch
  wall(X_WE, ZC1, X_WE, ZS, HL, [door(288.6, 294.6, 3.6, 1.3)], { wain: { h: 1.25, sides: [-1, 1] } });
  // Great Hall west & east walls (corridor passes through)
  wall(X_GW, ZC0, X_GW, ZS, HG, [door(ZC0 + 0.15, ZC1 - 0.15, 3.3, 0.9), door(287.8, 293.8, 3.8, 1.4)]);
  wall(X_GE, ZC0, X_GE, ZS, HG, [door(ZC0 + 0.15, ZC1 - 0.15, 3.3, 0.9), door(290.4, 292.8, 2.6, 0.7)], { wain: { h: 2.4, sides: [-1] } });
  // corridor south side
  wall(XW, ZC1, X_WE, ZC1, HL, [door(205.6, 208.6, 2.7, 0.8), door(216.4, 219.4, 2.7, 0.8)], { wain: { h: 1.25, sides: [1] } });
  wall(X_WE, ZC1, X_GW, ZC1, HL, [door(226.2, 230.2, 2.8, 0.9), door(232.05, 236.05, 2.8, 0.9), door(237.9, 241.9, 2.8, 0.9)], { wain: { h: 1.25, sides: [1] } });
  wall(X_GE, ZC1, X118E, ZC1, H118, [door(262.6, 264.6, 2.5, 0.6), door(269.6, 271.6, 2.5, 0.6)], { wain: { h: 2.4, sides: [1] } });
  wall(X8W, ZC1, XE, ZC1, HSE, [door(286.4, 288.8, 2.9, 0, 'tudor', { noTrim: true }), { c0: 289.4, c1: 295.6, y0: 0.5, ys: 2.9, glass: 'glass', noTrim: true }]);
  // 118 + alcove south wall, 118 east wall, 8Eleven walls, east facade
  wall(X_GE, Z118S, X8W + 0.15, Z118S, H118, [...[261.3, 265.2, 269.1, 273.0].map((c) => win(c, 1.8, 0.9, 3.0, 0.9)), win(280.0, 2.2, 0.9, 3.0, 0.9)], { wain: { h: 2.4, sides: [-1] } });
  wall(X118E, ZC1, X118E, Z118S, H118, [], { wain: { h: 2.4, sides: [1] } });
  wall(X8W, ZC1, X8W, Z8S, HSE, [], { wain: { h: 2.4, sides: [-1] } });
  wall(X8W - 0.15, Z8S, XE + 0.15, Z8S, HSE, [287.0, 290.5, 294.0].map((c) => win(c, 1.8, 0.9, 2.7, 0.85, 'tudor', 'leaded')), { wain: { h: 2.4, sides: [-1] } });
  wall(XE, BZ0, XE, Z8S, HSE, [door(280.3, 282.9, 2.6, 0.6, 'tudor', { leaf: 'oak', leafGlass: true, fan: 'leaded' }), ...[272.4, 276.6].map((c) => win(c, 1.8, 1.0, 3.0, 0)), ...[287.6, 291.2].map((c) => win(c, 1.8, 0.9, 2.7, 0.85, 'tudor', 'leaded'))]);
  // corridor north side
  wall(XW, ZC0, 211.8, ZC0, HC, [{ c0: 202.9, c1: 210.9, y0: 0.5, ys: 3.0, glass: 'glass', noTrim: true }]);
  wall(216.0, ZC0, 234.6, ZC0, HC, [{ c0: 216.6, c1: 224.4, y0: 0.5, ys: 3.0, glass: 'glass', noTrim: true }, door(224.8, 226.6, 2.4, 0, 'tudor', { leaf: 'glass', noTrim: true }), { c0: 227.0, c1: 234.0, y0: 0.5, ys: 3.0, glass: 'glass', noTrim: true }]);
  wall(X_GW, ZC0, X_GE, ZC0, HG, [], { wain: { h: 1.25, sides: [1] } }); // memorial wall
  wall(X_GE, ZC0, XSW, ZC0, HC, []);
  wall(BX0, BZ1, XE, BZ1, HSE, [{ c0: 287.0, c1: 295.0, y0: 1.0, ys: 2.6, glass: 'glass', noTrim: true }], { wain: { h: 1.0, sides: [-1] } });
  wall(BX0, BZ0, BX0, BZ1, HSE, [door(270.4, 273.0, 2.8, 0, 'tudor', { noTrim: true }), { c0: 273.6, c1: 279.2, y0: 1.0, ys: 2.6, glass: 'glass', noTrim: true }], { wain: { h: 1.0, sides: [1] } });
  wall(BX0, BZ0, XE, BZ0, HSE, [], { wain: { h: 1.0, sides: [1] } });
  // NE corner of the Union Club wing
  wall(291.55, 265.45, 291.55, BZ0, HSE); wall(286.95, 265.45, 291.55, 265.45, HSE); wall(286.95, 261.7, 286.95, 265.45, HSE);
  // SE lobby / hotel west wall, hotel lobby
  wall(XSW, 261.7, XSW, ZC0, HSE, []);
  wall(XSW - 0.15, 261.7, 287.1, 261.7, HSE, [door(275.0, 278.0, 2.7, 0.7, 'tudor', { leaf: 'frosted' }), door(280.8, 283.8, 2.7, 0.7, 'tudor', { leaf: 'frosted' })], { t: 0.4, wain: { h: 1.2, sides: [1] } });
  // west corridor, shops, West Great Hall
  wall(211.8, 243.0, 211.8, ZC0, HC, [
    { c0: 243.8, c1: 247.8, y0: 0.5, ys: 3.0, glass: 'glass', noTrim: true }, door(248.2, 249.8, 2.4, 0, 'tudor', { leaf: 'glass', noTrim: true }),
    { c0: 252.4, c1: 258.4, y0: 0.5, ys: 3.0, glass: 'glass', noTrim: true }, door(259.0, 260.6, 2.4, 0, 'tudor', { leaf: 'glass', noTrim: true }),
    { c0: 263.4, c1: 270.4, y0: 0.5, ys: 3.0, glass: 'glass', noTrim: true }, door(271.0, 272.6, 2.4, 0, 'tudor', { leaf: 'glass', noTrim: true }),
    { c0: 273.2, c1: 279.4, y0: 0.5, ys: 3.0, glass: 'glass', noTrim: true },
  ]);
  wall(216.0, 233.6, 216.0, ZC0, HC, [door(260.6, 262.2, 2.4, 0, 'tudor', { leaf: 'glass', noTrim: true }), { c0: 262.6, c1: 265.4, y0: 0.5, ys: 3.0, glass: 'glass', noTrim: true }, { c0: 268.0, c1: 279.0, y0: 0.5, ys: 3.0, glass: 'glass', noTrim: true }]);
  wall(202.3, 243.0, 202.3, ZC0, HC, [], { bare: [1, -1], mat: 'white' });
  wall(202.3, 251.8, 211.8, 251.8, HC, [], { bare: [1, -1], mat: 'white' }); wall(202.3, 262.8, 211.8, 262.8, HC, [], { bare: [1, -1], mat: 'white' });
  wall(201.2, 243.0, 211.8, 243.0, HWG, [], { wain: { h: 1.25, sides: [-1] } });
  wall(201.2, 233.6, 201.2, 243.0, HWG, [win(238.3, 4.0, 0.6, 3.6, 1.0, 'tudor')], { wain: { h: 1.25, sides: [-1] } });
  wall(201.2, 233.6, 216.0, 233.6, HWG, [door(212.6, 215.2, 2.7, 0.6, 'tudor', { leaf: 'oak' })], { wain: { h: 1.25, sides: [1] } });
  K.box('lime', 211.8, (HC + HWG) / 2, 238.3, 0.3, HWG - HC, 9.4, { solid: false, tile: 2.4 });
  // Credit Union, Union Club Hotel Sales, ballroom hall
  wall(216.0, 266.0, 234.6, 266.0, HC, [], { bare: [1, -1], mat: 'white' });
  wall(216.0, 257.6, 225.0, 257.6, HC, [], { bare: [1], mat: 'white' }); wall(225.0, 257.6, 225.0, 266.0, HC, [], { bare: [1, -1], mat: 'white' });
  wall(234.6, 256.9, 234.6, ZC0, HC, []);
  wall(X_GW, 256.9, X_GW, ZC0, HC, []);
  wall(234.6, 256.9, X_GW, 256.9, HC, [door(236.6, 238.8, 2.8, 0, 'tudor', { leaf: 'oak' }), door(240.0, 242.2, 2.8, 0, 'tudor', { leaf: 'oak' })], { wain: { h: 1.25, sides: [1] } });
  // tower vestibule (State St doors)
  wall(VX0, ZS, VX0, VZ1, 5.0, [], { wain: { h: 2.2, sides: [1] } }); wall(VX1, ZS, VX1, VZ1, 5.0, [], { wain: { h: 2.2, sides: [-1] } });
  wall(VX0 - 0.15, VZ1, VX1 + 0.15, VZ1, 5.0, [door(DX - 1.95, DX + 1.95, 2.9, 1.2, 'round', { leaf: 'oak', leafGlass: true, fan: 'leaded' })], { wain: { h: 2.2, sides: [-1] } });

  // =====================================================================================
  // CEILINGS
  ceil('plaster', rect(XW, ZC0, X_GW, ZC1), HC); beams(XW, ZC0, X_GW, ZC1, HC, false, 2.6, 0.24, 0.3, false);
  ceil('plaster', rect(X_GE, ZC0, XSW, ZC1), HC); beams(X_GE, ZC0, XSW, ZC1, HC, false, 2.6, 0.24, 0.3, false);
  ceil('plaster', rect(XW, ZC1, X_WE, ZS), HL); beams(XW, ZC1, X_WE, ZS, HL, false, 2.8); cornice(XW + 0.15, ZC1 + 0.15, X_WE - 0.15, ZS - 0.15, HL - 0.3, 'oak');
  ceil('plaster', rect(X_WE, ZC1, X_GW, ZS), HL); beams(X_WE, ZC1, X_GW, ZS, HL, false, 2.85); cornice(X_WE + 0.15, ZC1 + 0.15, X_GW - 0.15, ZS - 0.15, HL - 0.3, 'oak');
  ceil('oak', rect(X_GW, ZC0, X_GE, ZS), HG, 2); beams(X_GW, ZC0, X_GE, ZS, HG, true, 2.3, 0.4, 0.6);
  for (let x = X_GW + 2.33; x < X_GE - 1; x += 2.33) K.box('oak', x, HG - 0.62, (ZC0 + ZS) / 2, 0.22, 0.24, ZS - ZC0, D); // coffer ribs
  cornice(X_GW + 0.15, ZC0 + 0.15, X_GE - 0.15, ZS - 0.15, HG - 0.62);
  ceil('plaster', rect(VX0, ZS, VX1, VZ1), 5.0); cornice(VX0 + 0.15, ZS + 0.15, VX1 - 0.15, VZ1 - 0.15, 5.0, 'oak');
  ceil('plaster', rect(X_GE, ZC1, X8W, Z118S), H118); beams(X_GE, ZC1, X118E, Z118S, H118, false, 2.6, 0.26, 0.35); cornice(X_GE + 0.15, ZC1 + 0.15, X118E - 0.15, Z118S - 0.15, H118 - 0.35, 'oak');
  K.solidPoly(rect(X8W, ZC1, XE, Z8S), HSE, HSE + 0.4);
  ceil('plaster', [[XSW, 261.7], [286.95, 261.7], [286.95, 265.45], [291.55, 265.45], [291.55, BZ0], [XE, BZ0], [XE, ZC1], [XSW, ZC1]], HSE);
  beams(XSW, 261.7, 285.8, ZC0, HSE, false, 3.0, 0.3, 0.35, false);
  ceil('plaster', rect(211.8, 233.6, 216.0, ZC0), HC); beams(211.8, 233.6, 216.0, ZC0, HC, true, 2.6, 0.22, 0.28, false);
  ceil('plaster', rect(201.2, 233.6, 211.8, 243.0), HWG); beams(201.2, 233.6, 211.8, 243.0, HWG, false, 2.65, 0.28, 0.4); cornice(201.35, 233.75, 211.65, 242.85, HWG - 0.3, 'oak');
  ceil('plaster', rect(234.6, 256.9, X_GW, ZC0), HC); beams(234.6, 256.9, X_GW, ZC0, HC, true, 2.6, 0.22, 0.28, false);
  ceil('plaster', rect(202.3, 243.0, 211.8, ZC0), 3.4); ceil('plaster', rect(216.0, 257.6, 234.6, ZC0), 3.4);

  // =====================================================================================
  // MAIN CORRIDOR: lanterns, benches, signage, displays
  for (let x = 204.5; x < X_GW - 1; x += 4.2) lantern(x, (ZC0 + ZC1) / 2, HC, 1.0);
  for (let x = X_GE + 3; x < XSW; x += 4.2) lantern(x, (ZC0 + ZC1) / 2, HC, 1.0);
  for (const x of [210.7, 221.8, 231.2, 238.9]) sconce(x, 2.5, ZC1 - 0.15, PI);
  bench(206.0, ZC0 + 0.45, 0); plant(211.2, ZC0 + 0.5, 0.9); plant(216.6, ZC0 + 0.5, 0.9);
  sit(bench(229.6, ZC0 + 0.45, 0), 0.6); bench(222.6, ZC1 - 0.45, PI);
  aq('art', 'westLounge', 212.9, 3.45, ZC1 - 0.16, 3.2, 0.56, PI); aq('art', 'eastLounge', 234.05, 4.17, ZC1 - 0.16, 2.3, 0.4, PI);
  aq('art', 'lounge118', 267.1, 3.4, ZC1 - 0.16, 2.0, 0.56, PI);
  aq('sign', 'evans', 206.9, 3.5, ZC0 + 0.17, 3.0, 0.75, 0); aq('sign', 'pfcu', 225.3, 3.55, ZC0 + 0.17, 4.2, 0.7, 0);
  aq('sign', 'restroom', 264.8, 2.9, ZC0 + 0.17, 1.0, 0.5, 0);
  for (const x of [260.6, 268.8]) { K.box('oak', x, 1.1, ZC0 + 0.17, 1.0, 2.2, 0.06, D); K.box('brass', x + 0.35, 1.05, ZC0 + 0.22, 0.04, 0.3, 0.04, D); }
  K.box('steel', 264.8, 0.85, ZC0 + 0.35, 0.6, 0.12, 0.4); K.box('steel', 264.8, 0.45, ZC0 + 0.22, 0.4, 0.8, 0.15, D); // drinking fountain
  aq('sign', 'ucArrow', 266.4, 3.75, ZC0 + 0.17, 3.4, 0.6, 0);
  for (const [x, z, a] of [[204.0, 280.65, 0.3], [214.8, 284.35, PI - 0.4], [226.3, 280.65, 0.1], [235.0, 280.7, 0.6], [242.0, 280.65, -0.2], [259.6, 280.65, 0.2], [263.6, 280.7, -0.4], [272.8, 284.35, PI + 0.2], [256.8, 284.3, PI - 0.3], [245.2, 284.2, PI + 0.5]]) stand(x, z, a, { phone: 0.7, pack: 0.6 });
  group(220.2, 280.85, 2, 0.3); group(279.5, 285.8, 2, 0.4);
  // display cases of PMU history (the Main Lounges' "walking museum") + PMU 100
  function displayCase(x, z, a, keys) {
    lbox('oak', x, z, a, 0, 0.45, 0, 2.4, 0.9, 0.6, { solid: true }); lbox('glass', x, z, a, 0, 1.35, 0.05, 2.3, 0.9, 0.5); lbox('oak', x, z, a, 0, 1.82, 0, 2.4, 0.06, 0.6);
    keys.forEach((k, i) => { const [fx, fz] = P(x, z, a, (i - (keys.length - 1) / 2) * 0.72, -0.18); aq('art', k, fx, 1.33, fz, 0.6, 0.45, a, -0.15); });
    const [gx, gz] = P(x, z, a, 0, 0.05); K.add('glow', new THREE.PlaneGeometry(2.2, 0.03), mtx(gx, 1.78, gz, a, PI / 2));
  }
  displayCase(212.9, ZC1 + 0.45, 0, ['photo1', 'photo2', 'photo3']);
  displayCase(221.6, ZC1 + 0.45, 0, ['photo3', 'pmu100', 'photo0']);

  // =====================================================================================
  // GREAT HALL
  {
    const cx = (X_GW + X_GE) / 2;
    // limestone piers + carved lintel marking the hall across the corridor
    for (const x of [248.3, 253.9]) { K.box('limeS', x, 2.4, ZC1, 0.85, 4.8, 0.85, { tile: 1 }); K.box('limeS', x, 0.15, ZC1, 1.05, 0.3, 1.05, D); K.box('limeS', x, 4.75, ZC1, 1.05, 0.25, 1.05, D); }
    K.box('limeS', cx, 5.1, ZC1, X_GE - X_GW - 0.3, 0.5, 0.7, { solid: false, tile: 1 });
    aq('art', 'greatHall', cx, 5.1, ZC1 + 0.36, 3.6, 0.5, 0);
    // painted frieze round the hall under the cornice
    for (let x = X_GW + 0.3; x < X_GE - 1.2; x += 2) { aq('art', 'frieze', x + 1, HG - 1.12, ZS - 0.16, 2, 0.25, PI); aq('art', 'frieze', x + 1, HG - 1.12, ZC0 + 0.16, 2, 0.25, 0); }
    for (let z = ZC0 + 0.3; z < ZS - 1.2; z += 2) { aq('art', 'frieze', X_GW + 0.16, HG - 1.12, z + 1, 2, 0.25, PI / 2); aq('art', 'frieze', X_GE - 0.16, HG - 1.12, z + 1, 2, 0.25, -PI / 2); }
    for (const z of [283.0, 289.2, 295.2]) chandelier(cx, z, HG - 0.6, 2.4, 1.15, 14);
    for (const z of [286.0, 296.6]) { sconce(X_GW + 0.15, 3.0, z, PI / 2); sconce(X_GE - 0.15, 3.0, z, -PI / 2); }
    // memorial wall (north): central bronze tablet, WWI / WWII honor rolls, Korea / Vietnam, life-member donors
    aq('art', 'memorial', cx, 2.6, ZC0 + 0.2, 3.2, 2.0, 0); lbox('limeS', cx, ZC0, 0, 0, 2.6, 0.12, 3.6, 2.4, 0.12);
    aq('art', 'honor1', cx - 3.1, 2.4, ZC0 + 0.2, 1.3, 1.73, 0); aq('art', 'honor2', cx + 3.1, 2.4, ZC0 + 0.2, 1.3, 1.73, 0);
    aq('art', 'korea', cx - 5.1, 2.3, ZC0 + 0.2, 1.1, 0.88, 0); aq('art', 'vietnam', cx + 5.1, 2.3, ZC0 + 0.2, 1.1, 0.88, 0);
    aq('art', 'donors', cx, 4.6, ZC0 + 0.2, 3.0, 1.5, 0);
    for (const [x, key] of [[cx - 1.75, 'flagUSA'], [cx + 1.75, 'flagIN']]) { // flags on staffs flanking the tablet
      K.cyl('brass', x, 1.3, ZC0 + 0.55, 0.025, 0.025, 2.6, { solid: false, seg: 6 }); K.cyl('black', x, 0.06, ZC0 + 0.55, 0.2, 0.22, 0.12, { seg: 8 });
      K.add('gold', new THREE.ConeGeometry(0.05, 0.16, 6), mtx(x, 2.68, ZC0 + 0.55));
      aq('artD', key, x + (x < cx ? 0.45 : -0.45), 2.1, ZC0 + 0.55, 0.85, 0.6, 0);
    }
    // POW / MIA Chair of Honor with rope stanchions
    { const x = cx - 4.3, z = ZC0 + 0.75; chair(x, z, 0, 'black'); aq('art', 'powmia', x, 1.4, ZC0 + 0.19, 0.6, 0.3, 0); aq('artD', 'flagPOW', x, 2.3, ZC0 + 0.2, 0.75, 0.47, 0);
      for (const dx of [-0.6, 0.6]) { K.cyl('brass', x + dx, 0.45, z + 0.55, 0.03, 0.03, 0.9, { seg: 6 }); K.cyl('brass', x + dx, 0.03, z + 0.55, 0.14, 0.14, 0.05, { solid: false, seg: 8 }); }
      K.box('leather', x, 0.8, z + 0.55, 1.2, 0.05, 0.05, D); }
    // Information Desk (dark oak, limestone base) on the east side
    { const x = X_GE - 1.3, z = 287.7;
      K.box('oak', x - 0.45, 0.55, z, 0.6, 1.1, 3.6, { tile: 1.2 }); K.box('marble', x - 0.5, 1.13, z, 0.8, 0.06, 3.8, D); K.box('limeS', x - 0.45, 0.08, z, 0.7, 0.16, 3.7, D);
      K.box('oak', x + 0.3, 0.37, z + 2.0, 1.0, 0.74, 0.6); K.box('oak', x + 0.3, 0.37, z - 2.0, 1.0, 0.74, 0.6); K.solid(x + 0.4, z, 1.1, 3.6, { y0: 0, y1: 1.1 });
      aq('sign', 'info', X_GE - 0.17, 3.2, z, 2.4, 0.6, -PI / 2);
      for (const dz of [-0.9, 0.7]) { lbox('black', x - 0.3, z + dz, PI / 2, 0, 1.3, 0, 0.45, 0.3, 0.03); aq('sign', 'laptop', x - 0.28, 1.3, z + dz, 0.42, 0.27, PI / 2); }
      stand(x + 0.25, z - 0.9, -PI / 2, { top: '#1c1c1c' }); stand(x + 0.25, z + 0.8, -PI / 2, { top: '#cfb991' });
      stand(x - 1.25, z - 0.4, PI / 2, { pack: 0.8 }); stand(x - 1.3, z + 0.6, PI / 2 + 0.3, { phone: 0.5 });
    }
    // Lincoln bust (Class of 1904): students rub the nose for luck
    bust(248.4, 296.9, face(248.4, 296.9, cx, 290), 'bronze', 'limeS', true); { const a = face(248.4, 296.9, cx, 290), [qx, qz] = P(248.4, 296.9, a, 0, 0.26); aq('art', 'lincolnPlq', qx, 0.8, qz, 0.42, 0.16, a); }
    stand(249.0, 296.3, face(249.0, 296.3, 248.4, 296.9), { pack: 0.9 }); stand(249.3, 296.9, face(249.3, 296.9, 248.4, 296.9), { phone: 0 });
    // scale model of the Purdue campus in a glass case
    { const x = 255.9, z = 296.2; K.box('oak', x, 0.42, z, 2.4, 0.84, 1.6, { tile: 1.2 }); aq('art', 'campusModel', x, 0.861, z, 2.3, 1.5, 0, -PI / 2);
      for (let i = 0; i < 38; i++) { const bw = 0.06 + R() * 0.14, bd = 0.06 + R() * 0.14, bh = 0.03 + R() * 0.07; K.box(R() < 0.7 ? 'lime' : 'white', x - 1.05 + R() * 2.1, 0.86 + bh / 2, z - 0.65 + R() * 1.3, bw, bh, bd, { solid: false, tile: 0.3 }); }
      K.box('white', x - 0.25, 0.98, z - 0.1, 0.03, 0.24, 0.03, D); // the Bell Tower
      K.box('glass', x, 1.1, z, 2.36, 0.5, 1.56, D);
      stand(x - 1.6, z - 0.2, PI / 2); stand(x - 0.3, z - 1.3, 0.1, { pack: 0.8 }); }
    // memorial benches flanking the cross, seating along the west side
    sit(bench(cx - 3.3, 291.6, PI / 2, 2.0), 0.7); sit(bench(cx + 3.0, 293.6, -PI / 2, 2.0), 0.7);
    sit(armchair(245.4, 296.8, PI / 2 + 0.4, 'leather'), 0.9); sit(armchair(245.2, 285.9, PI / 2 - 0.3, 'leather'), 0.8); endLamp(245.0, 287.0);
    plant(X_GE - 0.6, 293.9, 1.1); plant(X_GW + 0.6, 294.6, 1.1);
    group(246.9, 287.4, 3); group(246.3, 289.8, 2, 0.45); group(254.95, 289.9, 2, 0.45); stand(250.0, 297.7, PI);
    // vestibule: oak wainscot, lantern, doormat, notices
    lantern(DX - 0.6, 300.4, 5.0, 1.4); K.box('black', DX - 0.6, 0.006, 300.6, 3.2, 0.012, 2.0, D);
    frame('pBanner', VX0 + 0.17, 2.9, 300.3, 0.8, 1.6, PI / 2, 'art', 'oak'); frame('pmu100', VX1 - 0.17, 2.9, 300.3, 1.6, 0.8, -PI / 2, 'art', 'oak');
  }

  // =====================================================================================
  // WEST MAIN LOUNGE: fireplace, sofas, study tables, window seats
  {
    const fz = (ZC1 + ZS) / 2;
    fireplace(XW + 0.15, fz, PI / 2, 3.6);
    rug(207.1, fz, 6.0, 5.0, PI / 2);
    sit(sofa(206.9, fz - 2.1, 0, 2.6, 'leather'), 0.85); sit(sofa(206.9, fz + 2.1, PI, 2.6, 'leather'), 0.85);
    sit(armchair(209.9, fz - 0.7, -PI / 2, 'fabGold'), 0.9); sit(armchair(209.9, fz + 0.75, -PI / 2, 'fabGold'), 0.6);
    coffeeTable(206.9, fz, 0, 1.6, 0.7); endLamp(204.9, fz - 2.2); endLamp(204.9, fz + 2.2);
    for (const [x, z] of [[214.0, 288.5], [214.0, 295.0], [219.6, 288.5], [219.6, 295.0]]) sit(roundTable(x, z, 0.6, 4, 0.75, PI / 4), 0.88);
    stand(212.9, 286.3, PI, { pack: 0.7 }); stand(221.2, 286.3, PI + 0.3); stand(222.0, 286.4, PI - 0.4, { phone: 0 });
    for (const x of [205.2, 209.5, 213.8, 218.1, 222.2]) { sit(armchair(x, ZS - 0.85, PI, R() < 0.5 ? 'fabGreen' : 'leatherBr'), 0.8); }
    for (const z of [287.4, 296.4]) { frame('portrait' + (z > 290 ? 1 : 0), XW + 0.16, 3.4, z, 1.0, 1.35, PI / 2, 'art'); }
    for (const [x, z] of [[211.4, fz - 3.6], [211.4, fz + 3.0], [216.9, fz]]) chandelier(x, z, HL - 0.45, 1.9, 0.85, 10);
    chandelier(206.9, fz, HL - 0.45, 1.8, 0.9, 12);
    plant(203.2, 286.1, 0.9);
    stand(216.9, 290.6, 0.4, { phone: 0.6 }); group(220.6, 290.7, 2, 0.4);
  }

  // =====================================================================================
  // EAST MAIN LOUNGE: Presidential Gallery busts, column bay, library tables
  {
    for (const x of [229.5, 234.0, 238.5]) { K.cyl('limeS', x, 2.2, 294.6, 0.28, 0.3, 4.4, { seg: 12 }); K.box('limeS', x, 4.5, 294.6, 0.75, 0.25, 0.75, D); K.box('limeS', x, 0.12, 294.6, 0.7, 0.24, 0.7, D); }
    K.box('oak', 234.0, 4.85, 294.6, X_GW - X_WE - 0.3, 0.45, 0.4, D);
    sit(libTable(229.6, 289.6, 0, 4.6, 4), 0.88); sit(libTable(238.4, 289.6, 0, 4.6, 4), 0.85);
    sit(sofa(231.75, 297.0, PI, 2.6, 'fabNavy'), 0.9); sit(sofa(236.25, 297.0, PI, 2.6, 'fabNavy'), 0.9);
    sit(armchair(231.15, 285.55, 0, 'leather'), 0.9); sit(armchair(236.95, 285.55, 0, 'leather'), 0.9);
    sit(armchair(226.0, 296.4, PI * 0.75, 'leather'), 0.8); sit(armchair(242.0, 296.4, -PI * 0.75, 'leather'), 0.8);
    coffeeTable(234.0, 295.7, 0, 1.4, 0.6); rug(234.0, 296.4, 7.5, 3.6, 0);
    // Presidential Gallery
    aq('art', 'presGallery', X_WE + 0.17, 3.5, 286.6, 1.6, 0.4, PI / 2);
    const busts = [[X_WE + 0.6, 285.9, PI / 2], [X_WE + 0.6, 287.4, PI / 2], [X_WE + 0.6, 295.8, PI / 2], [X_WE + 0.6, 297.5, PI / 2], [X_GW - 0.6, 285.9, -PI / 2], [X_GW - 0.6, 295.6, -PI / 2], [X_GW - 0.6, 297.3, -PI / 2]];
    for (const [x, z, a] of busts) bust(x, z, a, 'bronze', 'limeS');
    for (const z of [286.6, 296.5]) frame('portrait' + (z > 290 ? 2 : 3), X_GW - 0.16, 3.6, z, 1.0, 1.35, -PI / 2, 'art');
    stand(225.7, 287.2, -PI / 2, { pack: 0.7 }); stand(242.4, 296.5, PI / 2 + 0.3);
    for (const z of [288.2, 293.3]) chandelier(234.0, z, HL - 0.45, 1.9, 0.95, 12);
    for (const x of [226.5, 241.5]) chandelier(x, 289.8, HL - 0.45, 1.9, 0.75, 8);
    group(234.0, 286.2, 3); stand(225.4, 296.7, -PI / 2 + 0.3); stand(242.7, 286.6, PI / 2, { pack: 0.8 }); plant(243.2, 292.6 + 1.6, 0.9);
  }

  // =====================================================================================
  // 118 LOUNGE (former Men's Lounge): oak panelling, fireplace, club chairs, quiet study
  {
    const fz = (ZC1 + Z118S) / 2;
    fireplace(X118E - 0.15, fz, -PI / 2, 3.2);
    rug(272.2, fz, 4.2, 4.6, PI / 2);
    sit(armchair(272.6, fz - 1.6, PI * 0.15 + PI / 2 - PI / 2, 'leather'), 0.9); sit(armchair(272.6, fz + 1.6, PI - 0.15, 'leather'), 0.9);
    sit(sofa(270.2, fz, PI / 2, 2.4, 'leather'), 0.8); coffeeTable(272.4, fz, PI / 2, 1.2, 0.6);
    endLamp(274.6, fz - 2.6); endLamp(274.6, fz + 2.6);
    sit(libTable(263.0, 289.0, 0, 4.0, 3), 0.8); sit(roundTable(266.9, 291.4, 0.5, 3, 0.75, 0.6), 0.8);
    for (const x of [261.3, 265.2]) sit(armchair(x, Z118S - 0.8, PI, 'leatherBr'), 0.6);
    // bookshelves on the corridor wall
    for (const [x0, x1] of [[258.4, 262.2], [265.0, 269.2], [272.0, 275.6]]) { const cxx = (x0 + x1) / 2; K.box('oak', cxx, 1.1, ZC1 + 0.35, x1 - x0, 2.2, 0.4, { tile: 1 }); K.plane('books', cxx, 1.1, ZC1 + 0.56, x1 - x0 - 0.1, 2.0, {}); }
    chandelier(263.0, 289.4, H118 - 0.35, 1.5, 0.75, 10); chandelier(270.5, fz, H118 - 0.35, 1.4, 0.7, 8);
    for (const x of [259.4, 267.1]) sconce(x, 2.6, Z118S - 0.15, PI);
    frame('portrait1', X118E - 0.16, 3.5, fz - 3.0, 0.7, 0.95, -PI / 2); frame('photo2', X118E - 0.16, 3.5, fz + 3.0, 0.9, 0.68, -PI / 2);
  }
  // alcove off the corridor
  { sit(bench(280.0, Z118S - 0.45, PI, 2.2), 0.6); plant(277.0, Z118S - 0.6); plant(283.2, Z118S - 0.6); frame('hotelArt', X8W - 0.17, 2.6, 289.2, 2.4, 1.5, -PI / 2, 'art', 'black'); sconce(X118E + 0.15, 2.7, 289.2, PI / 2); }

  // =====================================================================================
  // 8ELEVEN MODERN BISTRO
  {
    aq('sign', 'eightEleven', 290.6, 3.6, ZC1 - 0.17, 3.2, 0.67, PI);
    K.box('oak', 285.3, 0.55, 286.4, 0.5, 1.1, 0.6); stand(285.0, 287.2, PI * 0.75, { top: '#1c1c1c' }); // host stand
    // banquette along the south wall
    K.box('fabGold', 290.2, 0.24, Z8S - 0.4, 10.0, 0.48, 0.6); K.box('fabGold', 290.2, 0.75, Z8S - 0.3, 10.0, 0.7, 0.18, D);
    for (let x = 285.8; x < 295.3; x += 0.62) K.box('walnut', x, 0.76, Z8S - 0.4, 0.015, 0.64, 0.02, D); // channel tufting
    for (const x of [286.2, 288.6, 291.0, 293.4, 295.6]) {
      table(x, Z8S - 1.15, 0, 0.75, 0.7, 0.75, 'marble');
      const s = [{ x, z: Z8S - 0.5, ry: PI, y: 0.5, table: 0.75 }, chair(x, Z8S - 1.85, 0, 'greyFab')]; s[1].table = 0.75; seats.push(...s); sit(s, 0.8, false);
      bistroPendant(x, Z8S - 1.15, 1.9);
    }
    for (const [x, z] of [[287.0, 289.3], [290.5, 289.3], [294.0, 289.3]]) {
      table(x, z, 0, 1.2, 0.85, 0.75, 'marble', false); K.solid(x, z, 1.4, 2.4, { y0: 0, y1: 0.8 });
      const s = [chair(x - 0.3, z - 0.75, 0, 'fabGold'), chair(x + 0.3, z - 0.75, 0, 'fabGold'), chair(x - 0.3, z + 0.75, PI, 'greyFab'), chair(x + 0.3, z + 0.75, PI, 'greyFab')];
      s.forEach((q) => (q.table = 0.75)); seats.push(...s); sit(s, 0.75, false);
      for (let k = 0; k < 3; k++) { K.cyl('white', x - 0.4 + k * 0.4, 0.765, z + (k % 2 ? 0.2 : -0.2), 0.12, 0.12, 0.015, { solid: false, seg: 12 }); }
      bistroPendant(x, z, 1.8);
      for (let k = 0; k < 4; k++) { const gx = x + (k % 2 ? 0.34 : -0.34), gz = z + (k > 1 ? 0.27 : -0.27); K.cyl('glass', gx, 0.83, gz, 0.035, 0.028, 0.14, { solid: false, seg: 7 }); lbox('white', gx, gz, 0, 0.14, 0.757, 0, 0.09, 0.008, 0.16); }
      K.cyl('brass', x, 0.82, z, 0.02, 0.05, 0.14, { solid: false, seg: 6 });
    }
    for (const [x, z] of [[292.6, 286.2], [295.4, 286.6]]) { table(x, z, 0, 0.75, 0.75, 0.75, 'marble', false); K.solid(x, z, 0.8, 2.0, { y0: 0, y1: 0.8 }); const s = [chair(x, z - 0.7, 0, 'black'), chair(x, z + 0.7, PI, 'black')]; s.forEach((q) => (q.table = 0.75)); seats.push(...s); sit(s, 0.8, false); bistroPendant(x, z, 1.8); }
    stand(289.0, 291.5, PI / 2, { top: '#111111' }); // server
    // display kitchen behind glass along the west wall
    { const zc = 290.6, len = 4.4;
      K.box('walnut', 284.95, 0.52, zc, 0.42, 1.04, len, { tile: 1 }); K.box('marble', 284.93, 1.07, zc, 0.56, 0.05, len + 0.1, D);
      K.box('glass', 285.05, 1.72, zc, 0.02, 1.2, len, D); for (const dz of [-len / 2, -len / 4, 0, len / 4, len / 2]) K.box('brass', 285.05, 1.72, zc + dz, 0.035, 1.22, 0.035, D);
      K.box('brass', 285.05, 2.34, zc, 0.05, 0.05, len + 0.05, D);
      K.box('steel', 284.45, 2.75, zc, 0.6, 0.35, len - 0.4, D); K.box('black', 284.25, 3.0, zc, 0.2, 0.2, len - 1.4, D);
      for (const dz of [-1.5, -0.2, 1.2]) { K.box('black', 284.3, 0.95, zc + dz, 0.3, 0.1, 0.7, D); K.cyl('steel', 284.3, 1.09, zc + dz, 0.14, 0.12, 0.18, { solid: false, seg: 9 }); }
      for (const dz of [-1.2, 0.9]) stand(284.52, zc + dz, PI / 2, { top: '#f2f2f0', pack: 0, phone: 0 });
      K.solid(284.6, zc, 1.0, len, { y0: 0, y1: 2.4 }); }
    aq('art', 'woodCollage', X8W + 0.21, 3.75, 289.2, 3.6, 1.5, PI / 2);
    for (const x of [285.25, 288.75, 292.25, 295.75]) sconce(x, 2.9, Z8S - 0.21, PI);
    plant(295.6, 284.95 + 0.5, 0.8); plant(285.0, 285.6, 0.8);
    // vaulted ceiling with timber ribs
    { const x0 = X8W + 0.15, x1 = XE - 0.15, z0 = ZC1 + 0.15, z1 = Z8S - 0.15, zm = (z0 + z1) / 2, half = (z1 - z0) / 2, rise = 1.05, n = 16;
      const yAt = (z) => HSE - 0.02 + rise * Math.sqrt(Math.max(0, 1 - ((z - zm) / half) ** 2));
      for (let i = 0; i < n; i++) {
        const za = z0 + ((z1 - z0) * i) / n, zb = z0 + ((z1 - z0) * (i + 1)) / n, ya = yAt(za), yb = yAt(zb), len = Math.hypot(zb - za, yb - ya), ang = Math.atan2(yb - ya, zb - za);
        K.add('plaster', new THREE.PlaneGeometry(x1 - x0, len), mtx((x0 + x1) / 2, (ya + yb) / 2, (za + zb) / 2, 0, PI / 2 - ang), { tile: 2 });
        for (const x of [x0 + 0.12, x0 + (x1 - x0) / 3, x0 + (2 * (x1 - x0)) / 3, x1 - 0.12]) K.box('oak', x, (ya + yb) / 2 - 0.09, (za + zb) / 2, 0.22, 0.18, len + 0.03, { solid: false, rx: -ang });
      }
      for (const [x, ry] of [[x0, PI / 2], [x1, -PI / 2]]) {
        const sh = new THREE.Shape(); sh.moveTo(-half, 0);
        for (let i = 0; i <= n; i++) { const u = -half + (2 * half * i) / n; sh.lineTo(u, rise * Math.sqrt(Math.max(0, 1 - (u / half) ** 2))); }
        sh.lineTo(half, 0); sh.closePath();
        K.add('lime', new THREE.ShapeGeometry(sh), mtx(x, HSE - 0.02, zm, ry), { tile: 2.4 });
      }
    }
  }

  // =====================================================================================
  // EAST LOBBY: Leaps Coffee island, lounge, Boiler Up Bar
  {
    // Leaps Coffee: island counter (white quartz on dark wood) with espresso bar inside
    const x0 = 279.4, x1 = 283.0, z0 = 268.0, z1 = 277.6, cxx = (x0 + x1) / 2, czz = (z0 + z1) / 2;
    K.solid(cxx, czz, x1 - x0, z1 - z0, { y0: 0, y1: 1.1 });
    for (const [x, z, w, d] of [[x0 + 0.3, czz, 0.6, z1 - z0], [x1 - 0.3, czz, 0.6, z1 - z0], [cxx, z1 - 0.3, x1 - x0, 0.6]]) { K.box('oak', x, 0.5, z, w, 1.0, d, { solid: false, tile: 1 }); K.box('marble', x, 1.03, z, w + 0.06, 0.06, d + 0.06, D); }
    K.box('oak', cxx, 0.5, z0 + 0.3, x1 - x0, 1.0, 0.6, D); K.box('marble', cxx, 1.03, z0 + 0.3, x1 - x0 + 0.06, 0.06, 0.66, D);
    for (const z of [270.0, 272.0]) { K.box('steel', x1 - 0.32, 1.28, z, 0.45, 0.45, 0.7, D); K.box('black', x1 - 0.32, 1.52, z, 0.47, 0.04, 0.72, D); } // espresso machines
    K.box('glass', x0 + 0.3, 1.25, 274.8, 0.55, 0.38, 1.5, D); aq('art', 'pastry', x0 + 0.02, 1.2, 274.8, 1.4, 0.28, -PI / 2); // pastry case
    K.box('black', x0 + 0.3, 1.2, 270.6, 0.3, 0.3, 0.25, D); aq('sign', 'atm', x0 + 0.14, 1.25, 270.6, 0.25, 0.2, -PI / 2); // register
    for (let k = 0; k < 4; k++) K.cyl('white', x1 - 0.2, 1.11, 274.0 + k * 0.25, 0.04, 0.035, 0.12, { solid: false, seg: 8 }); // cups for pickup
    K.box('oak', cxx, 3.6, czz, x1 - x0 + 0.4, 0.3, z1 - z0 + 0.4, { solid: false, tile: 1 }); // canopy
    for (const [x, z] of [[x0 + 0.2, z0 + 0.2], [x1 - 0.2, z0 + 0.2], [x0 + 0.2, z1 - 0.2], [x1 - 0.2, z1 - 0.2]]) K.box('oak', x, 2.35, z, 0.16, 2.5, 0.16, D);
    aq('sign', 'leaps', cxx, 3.6, z1 + 0.22, 2.6, 0.65, 0); aq('sign', 'leaps', x0 - 0.22, 3.6, czz, 2.6, 0.65, -PI / 2);
    aq('sign', 'menu1', x0 - 0.22, 2.55, 271.0, 1.2, 0.9, -PI / 2); aq('sign', 'menu2', x0 - 0.22, 2.55, 272.4, 1.2, 0.9, -PI / 2);
    for (const z of [269.0, 271.5, 274.0, 276.5]) pendant(cxx, z, 3.45, 0.6, 0.15);
    stand(cxx, 270.8, -PI / 2, { top: '#16302a' }); stand(cxx + 0.4, 272.2, PI / 2, { top: '#16302a' }); stand(cxx, 275.0, -PI / 2 + 0.2, { top: '#16302a' });
    // the line: from the register south toward the corridor; pickup crowd at the north end
    for (let k = 0; k < 9; k++) stand(x0 - 0.75 + (R() - 0.5) * 0.15, 271.2 + k * 0.78, PI, { phone: 0.5, pack: 0.6 });
    stand(x0 - 0.6, 270.3, PI / 2, { pack: 0.6 }); group(x0 - 1.0, 268.4, 2, 0.4); stand(x1 + 0.6, 274.4, -PI / 2, { phone: 0.7 });
    // lounge seating west of the island
    for (const [x, z] of [[273.6, 266.6], [273.6, 270.4], [273.6, 274.2]]) { sit(armchair(x - 0.85, z, PI / 2, 'fabNavy'), 0.85); sit(armchair(x + 0.95, z, -PI / 2, 'fabNavy'), 0.75); roundTable(x + 0.05, z, 0.32, 0, 0.5, 0, 'marble'); }
    for (const [x, z] of [[276.9, 264.2], [282.0, 264.0]]) { roundTable(x, z, 0.4, 0, 1.05, 0, 'marble'); group(x, z, 2, 0.75); }
    plant(XSW + 0.6, 279.4, 1.0); plant(285.3, 266.4, 1.0); sit(sofa(274.6, 278.6, PI, 2.4, 'fabGold'), 0.9); stand(x0 - 1.2, 269.2, 0.4, { phone: 0.6 }); stand(x1 + 0.5, 271.2, -PI / 2, { pack: 0.6 });
    for (const x of [274.6, 278.6]) lantern(x, 271.0, HSE, 1.0); lantern(284.4, 266.0, HSE, 1.0);
    
    // Boiler Up Bar
    aq('sign', 'boilerUp', 291.1, 3.55, BZ1 + 0.17, 3.2, 0.66, 0);
    K.box('oak', 293.9, 0.55, 274.7, 0.7, 1.1, 8.2, { tile: 1 }); K.box('black', 293.85, 1.12, 274.7, 0.85, 0.05, 8.3, D); K.box('brass', 293.5, 0.12, 274.7, 0.05, 0.05, 8.2, D);
    K.box('oak', XE - 0.3, 0.5, 274.7, 0.5, 1.0, 9.0, { tile: 1 }); aq('art', 'bottles', XE - 0.16, 1.75, 274.7, 3.0, 1.4, -PI / 2); aq('art', 'bottles', XE - 0.16, 1.75, 271.6, 3.0, 1.4, -PI / 2); aq('art', 'bottles', XE - 0.16, 1.75, 277.8, 3.0, 1.4, -PI / 2);
    for (const z of [271.9, 277.5]) { K.box('black', XE - 0.2, 3.2, z, 0.08, 1.0, 1.7, D); aq('sign', z < 274 ? 'tv1' : 'tv2', XE - 0.25, 3.2, z, 1.6, 0.9, -PI / 2); }
    aq('art', 'pBanner', XE - 0.17, 3.3, 274.7, 0.7, 1.4, -PI / 2);
    stand(XE - 0.95, 273.6, -PI / 2, { top: '#111111' });
    for (let z = 271.0; z < 278.8; z += 0.78) { const st = stool(293.1, z, 0.78); if (R() < 0.82) K.person(st.x, st.y, st.z, PI / 2 + (R() - 0.5) * 0.4, { pose: 'sit', top: pick(GOLDTOPS), phone: 0.2 }); }
    K.solid(293.1, 274.9, 0.5, 8.2, { y0: 0, y1: 0.8 });
    for (const [x, z] of [[287.6, 271.2], [287.6, 274.8], [290.4, 277.8]]) { roundTable(x, z, 0.38, 0, 1.05, 0, 'oak'); seats.length; for (let k = 0; k < 3; k++) { const t = (k / 3) * PI * 2 + 0.4, sx = x + sn(t) * 0.65, sz = z + cs(t) * 0.65; const st = stool(sx, sz, 0.75); K.person(st.x, st.y, st.z, t + PI, { pose: 'sit', top: pick(GOLDTOPS) }); } }
    for (const z of [271.0, 274.6, 278.2]) pendant(293.9, z, HSE, 1.4, 0.2);
    for (const [x, z] of [[288.2, 271.2], [288.2, 275.6]]) lantern(x, z, HSE, 1.1);
    frame('photo3', BX0 + 0.17, 3.2, 276.0, 1.1, 0.8, PI / 2, 'art', 'black'); frame('flagPurdue', BX0 + 0.17, 3.2, 272.4, 1.3, 0.8, PI / 2, 'artD', 'black');
  }

  // =====================================================================================
  // UNION CLUB HOTEL LOBBY ENTRANCE (the lobby itself lies in the hotel building, beyond these doors)
  {
    const zd = 261.9; // face of the lobby doors
    aq('sign', 'unionClub', 279.4, 4.05, zd + 0.03, 3.0, 0.64, 0);
    aq('sign', 'frontDesk', 279.4, 3.4, zd + 0.03, 1.8, 0.34, 0);
    for (const x of [276.4, 282.4]) sconce(x, 2.9, zd, 0);
    // concierge / bell stand, luggage cart, guests with bags, lounge group
    K.box('walnut', 284.6, 0.55, 263.0, 0.9, 1.1, 0.6); K.box('marble', 284.6, 1.12, 263.0, 1.0, 0.05, 0.7, D); stand(284.6, 262.4, 0, { top: '#1b2333' });
    { const x = 274.0, z = 263.2; K.box('brass', x, 0.12, z, 1.1, 0.06, 0.6, D); for (const dx of [-0.5, 0.5]) K.cyl('brass', x + dx, 0.95, z, 0.02, 0.02, 1.7, { solid: false, seg: 6 }); K.box('brass', x, 1.82, z, 1.1, 0.04, 0.04, D);
      K.box('black', x - 0.2, 0.45, z, 0.45, 0.6, 0.3, D); K.box('navy', x + 0.25, 0.4, z, 0.4, 0.5, 0.28, D); K.box('leatherBr', x, 0.86, z, 0.6, 0.22, 0.4, D); K.solid(x, z, 1.2, 0.7, { y0: 0, y1: 1.9 }); }
    for (const [x, z, ry] of [[277.3, 263.0, 0.3], [281.9, 262.9, -0.2]]) { stand(x, z, ry + PI, { pack: 0.2 }); K.box('black', x + 0.4, 0.33, z + 0.1, 0.38, 0.6, 0.24, D); K.cyl('steel', x + 0.4, 0.8, z + 0.1, 0.01, 0.01, 0.35, { solid: false, seg: 4 }); }
    stand(279.6, 264.6, PI, { phone: 0.8 }); group(283.8, 267.6, 2, 0.45);
    plant(XSW + 0.5, 262.5, 1.1); plant(286.4, 262.5, 1.1);
  }

  // =====================================================================================
  // NORTH SIDE: shops, west corridor, West Great Hall, ballroom hall
  {
    // shop interiors seen through the glass
    aq('sign', 'ups', 211.97, 3.45, 246.6, 2.4, 0.6, PI / 2); aq('sign', 'fidelity', 211.97, 3.45, 256.4, 2.4, 0.6, PI / 2);
    aq('sign', 'evans', 211.97, 3.45, 268.0, 2.4, 0.6, PI / 2);
    // UPS: counter + shipping boxes
    K.box('white', 205.0, 0.5, 247.4, 0.8, 1.0, 5.0); for (let i = 0; i < 9; i++) K.box('leatherBr', 202.9 + R() * 0.4, 0.2 + (i % 3) * 0.4, 244.0 + Math.floor(i / 3) * 0.6, 0.5, 0.38, 0.5, D);
    stand(204.2, 247.0, PI / 2, { top: '#351c15' }); stand(206.0, 246.4, -PI / 2);
    // Fidelity: desks
    for (const z of [254.0, 259.0]) { table(205.5, z, 0, 1.6, 0.8, 0.75, 'white'); stand(204.6, z, PI / 2, { top: '#2f4a36' }); K.person(206.6, 0.47, z, -PI / 2, { pose: 'sit' }); chair(206.6, z, -PI / 2, 'black'); }
    // Evans & Taylor: eyewear displays
    for (const z of [265.0, 268.5, 272.0, 275.5]) { K.box('white', 202.65, 1.2, z, 0.3, 2.0, 2.4, D); for (let k = 0; k < 4; k++) K.box('black', 202.85, 0.7 + k * 0.4, z, 0.04, 0.03, 2.0, D); }
    table(207.0, 270.0, 0, 1.2, 0.6, 0.9, 'white'); stand(207.0, 269.4, 0, { top: '#20343f' }); stand(207.0, 271.0, PI); stand(209.6, 276.5, -1.2);
    // Credit Union: teller counter + ATMs on the west corridor wall
    K.box('white', 225.3, 0.55, 268.3, 16.0, 1.1, 0.7); K.box('marble', 225.3, 1.13, 268.4, 16.2, 0.05, 0.85, D);
    for (const x of [220.0, 224.0, 228.0, 232.0]) { stand(x, 267.4, 0, { top: '#111111' }); lbox('black', x, 268.2, PI, 0, 1.35, 0, 0.45, 0.3, 0.03); }
    stand(224.0, 269.3, PI); stand(228.2, 269.4, PI, { phone: 0.5 }); stand(224.3, 270.4, PI);
    aq('sign', 'pfcu', 225.3, 2.5, 266.0 + 0.17, 4.0, 0.67, 0);
    for (const z of [266.6, 267.6]) { K.box('black', 215.65, 0.85, z, 0.4, 1.7, 0.8); aq('sign', 'atm', 215.43, 1.3, z, 0.4, 0.3, -PI / 2); }
    stand(215.0, 266.6, PI / 2, { pack: 0.8 });
    aq('sign', 'ucSales', 215.83, 3.3, 262.4, 2.0, 0.38, -PI / 2);
    table(220.5, 261.5, 0, 1.6, 0.8, 0.75, 'white'); K.person(220.5, 0.47, 260.8, 0, { pose: 'sit', top: '#1b2333' }); chair(220.5, 260.8, 0, 'black');
    // west corridor
    for (const z of [244.0, 256.0]) sit(bench(215.6, z, -PI / 2, 1.8), 0.6);
    for (let z = 236.0; z < ZC0; z += 4.4) lantern(213.9, z, HC, 1.0);
    plant(215.5, 250.0, 0.9); plant(215.5, 275.0, 0.9);
    aq('sign', 'wayfind', 215.83, 2.6, 236.5, 1.5, 0.6, -PI / 2);
    // West Great Hall: International Flag Display hung from the beams, Ross bust, lounge seating
    aq('art', 'westGreat', 206.5, 4.25, 243.0 - 0.17, 3.2, 0.62, PI);
    let fi = 0;
    for (const z of [235.4, 237.6, 239.8, 242.0]) for (let k = 0; k < 7; k++) {
      const x = 202.4 + k * 1.4; K.cyl('brass', x, 4.52, z, 0.015, 0.015, 1.3, { solid: false, seg: 4, rz: PI / 2 });
      aq('artD', 'flag' + (fi++ % FLAG_COUNT), x, 4.0, z, 1.1, 0.69, 0); K.cyl('brass', x, HWG - 0.33, z, 0.006, 0.006, 0.45, { solid: false, seg: 3 });
    }
    bust(210.4, 241.9, face(210.4, 241.9, 206, 238), 'bronze', 'limeS'); { const a = face(210.4, 241.9, 206, 238), [qx, qz] = P(210.4, 241.9, a, 0, 0.26); aq('art', 'rossPlq', qx, 0.8, qz, 0.42, 0.16, a); }
    rug(206.2, 238.2, 5.6, 4.0, 0);
    sit(sofa(206.2, 236.6, 0, 2.6, 'leather'), 0.8); sit(sofa(206.2, 239.9, PI, 2.6, 'leather'), 0.8); coffeeTable(206.2, 238.25, 0, 1.4, 0.6);
    sit(armchair(203.0, 238.2, PI / 2, 'fabGold'), 0.8); sit(armchair(209.4, 238.2, -PI / 2, 'fabGold'), 0.6);
    for (const z of [235.4, 241.2]) { sconce(201.35, 2.8, z, PI / 2); } sconce(211.0, 2.8, 243.0 - 0.15, PI);
    group(209.6, 235.0, 3); stand(203.4, 242.2, PI, { phone: 0.8 });
    aq('art', 'northBall', 213.9, 3.15, 233.6 + 0.2, 1.6, 0.4, 0);
    // ballroom hall
    aq('art', 'southBall', 239.35, 3.2, 256.9 + 0.2, 2.0, 0.5, 0);
    aq('sign', 'market', X_GW - 0.17, 2.4, 270.0, 2.4, 0.96, -PI / 2); aq('sign', 'wayfind', 234.77, 2.4, 271.0, 2.0, 0.8, PI / 2);
    for (let z = 259.0; z < ZC0; z += 4.4) lantern(239.35, z, HC, 1.0);
    sit(bench(X_GW - 0.4, 262.0, -PI / 2, 2.0), 0.5);
    // student-organisation tabling along the ballroom hall (gold / black tablecloths, staffers behind, browsers in front)
    for (const [x, z, a, cloth] of [[236.0, 261.8, PI / 2, 'gold'], [236.0, 266.6, PI / 2, 'black'], [236.0, 275.0, PI / 2, 'navy'], [242.7, 266.2, -PI / 2, 'black'], [242.7, 274.6, -PI / 2, 'gold']]) {
      lbox(cloth, x, z, a, 0, 0.38, 0, 1.8, 0.76, 0.75, { solid: true }); lbox('white', x, z, a, 0, 0.765, 0, 1.84, 0.01, 0.78);
      lbox('white', x, z, a, -0.4, 0.78, 0.1, 0.3, 0.02, 0.22); lbox('white', x, z, a, 0.3, 0.8, -0.05, 0.25, 0.06, 0.25);
      const [bx, bz] = P(x, z, a, 0, 0.385); aq('artD', 'pBanner', bx, 0.42, bz, 0.4, 0.75, a);
      for (const u of [-0.45, 0.45]) { const [px, pz] = P(x, z, a, u, -0.75); stand(px, pz, a, { pack: 0.1 }); }
      const n = 1 + Math.floor(R() * 2); for (let k = 0; k < n; k++) { const [px, pz] = P(x, z, a, (k - (n - 1) / 2) * 0.7, 0.85); stand(px, pz, a + PI + (R() - 0.5) * 0.4, { pack: 0.8 }); }
    }
    frame('photo0', 234.77, 2.2, 260.5, 1.0, 0.75, PI / 2); frame('photo2', X_GW - 0.17, 2.2, 276.0, 1.0, 0.75, -PI / 2);
    group(237.6, 259.8, 4, 0.6); group(242.2, 261.0, 3); group(236.4, 268.4, 2, 0.45); stand(243.4, 269.6, -PI / 2, { phone: 0.2 }); plant(235.3, 257.6, 0.9); plant(243.4, 257.6, 0.9);
  }

  // =====================================================================================
  // DRESSING: furnishings and wall detail through every space. Deliberately plain (framed historic photos, notice
  // boards without text, lamps, drapes, bronze plaques): no invented events, names or claims.
  {
    const bin = (x, z) => { K.cyl('black', x, 0.42, z, 0.2, 0.18, 0.84, { seg: 10 }); K.cyl('brass', x, 0.86, z, 0.21, 0.21, 0.05, { solid: false, seg: 10 }); };
    const binPair = (x, z) => { bin(x - 0.23, z); bin(x + 0.23, z); };
    const board = (x, y, z, ry, w = 1.1, h = 0.82) => { aq('art', 'bulletin', x + sn(ry) * 0.035, y, z + cs(ry) * 0.035, w, h, ry); lbox('oak', x, z, ry, 0, y, 0, w + 0.08, h + 0.08, 0.05); };
    const floorLamp = (x, z) => {
      K.cyl('brass', x, 0.02, z, 0.2, 0.22, 0.04, { solid: false, seg: 10 }); K.cyl('brass', x, 0.8, z, 0.018, 0.018, 1.56, { solid: false, seg: 6 });
      K.cyl('shade', x, 1.68, z, 0.16, 0.27, 0.3, { solid: false, seg: 12, open: true }); K.add('glow', new THREE.SphereGeometry(0.06, 6, 4), mtx(x, 1.62, z)); K.solidCircle(x, z, 0.2, 0, 1.8);
    };
    const torchiere = (x, z) => { // wrought iron, as the chandeliers
      K.cyl('iron', x, 0.04, z, 0.24, 0.27, 0.08, { solid: false, seg: 8 }); K.cyl('iron', x, 1.0, z, 0.03, 0.04, 1.9, { solid: false, seg: 6 });
      torus('iron', x, 1.96, z, 0.2, 0.022, 14);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2, px = x + cs(a) * 0.2, pz = z + sn(a) * 0.2; K.cyl('shade', px, 2.08, pz, 0.02, 0.02, 0.17, { solid: false, seg: 6 }); K.add('glow', new THREE.SphereGeometry(0.038, 6, 4), mtx(px, 2.21, pz, 0, 0, 0, [1, 1.6, 1])); }
      K.solidCircle(x, z, 0.25, 0, 2.0);
    };
    const drapes = (c, w, zFace, y0, y1, dir = -1) => { // pair of pleated drapes and a rod; dir: -1 = window on a south wall
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) K.box('leather', c + s * (w / 2 + 0.1 + k * 0.085), (y0 + y1) / 2, zFace + dir * (0.05 + (k % 2) * 0.04), 0.09, y1 - y0, 0.07, D);
      K.box('brass', c, y1 + 0.03, zFace + dir * 0.1, w + 0.8, 0.035, 0.035, D);
    };
    const eye = (x, y, z) => { for (const s of [-1, 1]) K.box('black', x, y, z + s * 0.075, 0.015, 0.06, 0.11, D); K.box('black', x, y + 0.015, z, 0.012, 0.012, 0.05, D); };

    // ---- State Street vestibule: what you see walking in
    board(253.83, 1.75, ZS + 0.17, 0, 0.7, 0.62); sconce(253.83, 2.75, ZS + 0.15, 0); sconce(249.0, 2.75, ZS + 0.15, 0);
    K.box('oak', 253.83, 1.02, ZS + 0.17, 0.66, 0.6, 0.05, D); // leaflet rack
    for (let k = 0; k < 2; k++) { K.box('oak', 253.83, 0.82 + k * 0.27, ZS + 0.23, 0.66, 0.035, 0.07, D); for (let i = 0; i < 5; i++) K.box(['gold', 'white', 'navy', 'white', 'black'][(i + k * 2) % 5], 253.585 + i * 0.122, 0.93 + k * 0.27, ZS + 0.215, 0.095, 0.18, 0.012, D); }
    aq('sign', 'exit', DX, 4.45, VZ1 - 0.17, 0.6, 0.25, PI); aq('sign', 'exit', XE - 0.17, 3.45, 281.6, 0.6, 0.25, -PI / 2);
    bin(249.05, 301.5);

    // ---- Great Hall: oak wainscot, floor border, iron torchieres, leaflet rack
    for (const [x, z0, z1] of [[X_GW + 0.18, ZC1 + 0.1, 287.55], [X_GW + 0.18, 294.05, ZS - 0.2], [X_GE - 0.18, ZC1 + 0.1, 290.1], [X_GE - 0.18, 293.1, ZS - 0.2]]) {
      K.box('panel', x, 0.75, (z0 + z1) / 2, 0.05, 1.5, z1 - z0, { solid: false, tile: 1.2 });
      K.box('oak', x + (x < 251 ? 0.02 : -0.02), 1.52, (z0 + z1) / 2, 0.09, 0.07, z1 - z0, D);
    }
    { const x0 = X_GW + 0.55, x1 = X_GE - 0.55, z0 = ZC1 + 0.65, z1 = ZS - 0.55, b = 0.2;
      for (const r of [rect(x0, z0, x1, z0 + b), rect(x0, z1 - b, x1, z1), rect(x0, z0 + b, x0 + b, z1 - b), rect(x1 - b, z0 + b, x1, z1 - b)]) floor('walnut', r, 1, 0.005); }
    torchiere(244.55, 285.1); torchiere(257.5, 285.15); torchiere(244.6, 298.05); torchiere(257.45, 298.0);
    K.box('oak', X_GE - 0.3, 0.7, 289.95, 0.28, 1.4, 0.55); for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) K.box((i + k) % 2 ? 'white' : 'gold', X_GE - 0.45, 0.55 + i * 0.32, 289.77 + k * 0.18, 0.015, 0.24, 0.13, D);
    bin(257.55, 293.25); bin(244.5, 287.45);

    // ---- bronze life-member plaques in the hallway beside the Great Hall
    for (const x of [258.95, 262.45, 270.6]) { K.box('limeS', x, 2.05, ZC0 + 0.17, 1.42, 0.8, 0.05, D); aq('art', 'donors', x, 2.05, ZC0 + 0.2, 1.3, 0.66, 0); }
    for (const x of [260.3, 267.1, 274.2]) { K.box('limeS', x, 3.05, ZC1 - 0.17, 1.42, 0.8, 0.05, D); aq('art', 'donors', x, 3.05, ZC1 - 0.2, 1.3, 0.66, PI); }

    // ---- main corridor: framed photos of the Union, notice boards, recycling
    [202.9, 204.45, 209.55, 212.2, 213.9, 215.45, 220.55, 222.9].forEach((x, i) => frame('photo' + (i % 4), x, 2.15 + (i % 2) * 0.12, ZC1 - 0.17, 0.95, 0.72, PI, 'art', 'oak'));
    for (const x of [225.0, 231.0, 237.0, 243.0]) if (x > 242) board(x, 1.95, ZC1 - 0.17, PI);
    for (const x of [266.0, 273.4]) board(x, 1.75, ZC1 - 0.17, PI, 0.95, 0.72);
    binPair(202.9, 284.42); binPair(224.9, 284.45); binPair(259.0, 280.62); binPair(270.9, 280.62); binPair(243.35, 280.62);

    // ---- ballroom hall: wainscot, notice boards, photos, exit
    for (const x of [234.77, X_GW - 0.17]) { K.box('panel', x, 0.6, (257.1 + ZC0) / 2, 0.04, 1.2, ZC0 - 257.1, { solid: false, tile: 1.2 }); K.box('oak', x + (x < 239 ? 0.02 : -0.02), 1.22, (257.1 + ZC0) / 2, 0.08, 0.06, ZC0 - 257.1, D); }
    for (const z of [264.2, 277.6]) board(234.76, 2.05, z, PI / 2);
    for (const z of [259.2, 267.0]) board(X_GW - 0.16, 2.05, z, -PI / 2);
    frame('photo1', 234.77, 2.2, 274.0, 1.0, 0.75, PI / 2, 'art', 'oak'); frame('photo3', X_GW - 0.17, 2.2, 273.4, 1.0, 0.75, -PI / 2, 'art', 'oak');
    aq('sign', 'exit', 237.7, 3.35, 257.08, 0.6, 0.25, 0); binPair(239.35, 257.35);

    // ---- West Main Lounge: bookcases beside the fireplace, window drapes, lamps, photos
    for (const [z0, z1] of [[285.25, 287.1], [296.45, 298.25]]) {
      const zc = (z0 + z1) / 2; K.box('oak', XW + 0.35, 1.15, zc, 0.4, 2.3, z1 - z0, { tile: 1 }); K.plane('books', XW + 0.57, 1.15, zc, z1 - z0 - 0.14, 2.1, { ry: PI / 2 });
      K.box('oak', XW + 0.37, 2.33, zc, 0.48, 0.08, z1 - z0 + 0.08, D);
    }
    for (const c of [205.2, 209.5, 213.8, 218.1, 222.2]) drapes(c, 1.9, ZS - 0.2, 0.3, 4.75);
    for (const c of [227.4, 231.7, 236.0, 240.3]) drapes(c, 2.0, ZS - 0.2, 0.3, 5.2);
    floorLamp(203.0, 298.0); floorLamp(223.3, 285.6); floorLamp(223.3, 298.0); floorLamp(224.75, 298.05); floorLamp(243.45, 298.05);
    for (const [x, k] of [[203.6, 2], [210.35, 0], [215.3, 3], [223.0, 1]]) frame('photo' + k, x, 2.45, ZC1 + 0.17, 1.1, 0.82, 0, 'art', 'oak');
    frame('hotelArt', 212.9, 4.3, ZC1 + 0.17, 2.4, 1.5, 0, 'art', 'oak'); frame('photo2', 221.6, 4.2, ZC1 + 0.17, 1.6, 1.2, 0, 'art', 'oak');
    // books, bags and cups left on the floor and tables
    for (const [x, z, m] of [[214.9, 289.3, 'navy'], [219.0, 294.2, 'black'], [228.0, 290.9, 'leatherBr'], [240.1, 288.2, 'navy'], [263.9, 290.3, 'black']]) { K.box(m, x, 0.2, z, 0.3, 0.4, 0.22, D); K.box('black', x, 0.43, z, 0.12, 0.08, 0.06, D); }

    // ---- 118 Lounge: drapes and photos between the windows
    for (const c of [261.3, 265.2, 269.1, 273.0]) drapes(c, 1.8, Z118S - 0.2, 0.3, 4.05);
    for (const [x, k] of [[263.25, 0], [271.05, 1]]) frame('photo' + k, x, 3.4, Z118S - 0.17, 0.85, 0.64, PI, 'art', 'oak');
    floorLamp(258.75, 292.9); floorLamp(275.3, 292.9);

    // ---- alcove
    for (const [z, k] of [[286.9, 1], [291.5, 3]]) frame('photo' + k, X118E + 0.17, 2.1, z, 1.1, 0.82, PI / 2, 'art', 'oak');
    rug(280.0, 289.6, 4.6, 3.0, 0);

    // ---- Boiler Up Bar: back-lit bottle shelves, chemistry diagram, taps and glassware
    for (const [x0, x1] of [[286.25, 290.9], [291.75, 295.85]]) {
      const zw = BZ0 + 0.15, xc = (x0 + x1) / 2;
      K.box('amber', xc, 2.3, zw + 0.015, x1 - x0, 2.3, 0.03, D);
      for (const x of [x0, xc, x1]) K.box('walnut', x, 2.3, zw + 0.12, 0.07, 2.42, 0.22, D);
      for (const y of [1.12, 1.89, 2.66, 3.47]) K.box('walnut', xc, y, zw + 0.13, x1 - x0 + 0.08, 0.05, 0.24, D);
      let i = 0;
      for (const y of [1.15, 1.92, 2.69]) for (let x = x0 + 0.13; x < x1 - 0.1; x += 0.145) {
        if (Math.abs(x - xc) < 0.1) continue;
        const h = 0.26 + ((i * 7) % 5) * 0.025, m = ['bronze', 'bronze', 'plant', 'steel', 'bronze'][(i * 3 + (i >> 3)) % 5]; i++;
        K.cyl(m, x, y + h / 2, zw + 0.13, 0.048, 0.048, h, { solid: false, seg: 6 }); K.cyl(m, x, y + h + 0.05, zw + 0.13, 0.017, 0.017, 0.1, { solid: false, seg: 5 });
      }
    }
    aq('art', 'chem', 291.0, 3.45, BZ1 - 0.17, 2.6, 1.3, PI);
    for (let i = 0; i < 6; i++) { const z = 273.0 + i * 0.16; K.cyl('brass', 293.8, 1.27, z, 0.018, 0.018, 0.26, { solid: false, seg: 6 }); K.box('black', 293.77, 1.45, z, 0.05, 0.13, 0.04, D); }
    for (let z = 271.1; z < 278.6; z += 0.55) K.cyl('steel', 293.65 + ((z * 7) % 1) * 0.1, 1.215, z, 0.038, 0.03, 0.14, { solid: false, seg: 6 });
    for (let z = 272.0; z < 279.0; z += 2.45) K.box('oak', (BX0 + XE) / 2, HSE - 0.14, z, XE - BX0, 0.28, 0.24, { solid: false, tile: 2 });

    // ---- Leaps Coffee / lobby: retail shelf of coffee bags, west-wall photo gallery
    K.box('walnut', XSW + 0.35, 0.95, 277.0, 0.35, 1.9, 1.5, { tile: 1 });
    for (let s = 0; s < 4; s++) for (let k = 0; k < 6; k++) K.box(['walnut', 'leatherBr', 'fabGreen', 'leatherBr'][(k + s) % 4], XSW + 0.55, 0.45 + s * 0.42, 276.42 + k * 0.23, 0.08, 0.26, 0.17, D);
    [264.9, 268.5, 272.2].forEach((z, i) => frame('photo' + i, XSW + 0.17, 2.55, z, 1.35, 1.0, PI / 2, 'art', 'walnut'));
    board(XSW + 0.17, 1.9, 278.9, PI / 2, 0.8, 0.62);
    // Union Club Hotel doors: timber frames over the frosted leaves; black and gold runners (hotel palette)
    for (const c of [276.5, 282.3]) {
      const z = 261.77;
      for (const dx of [-1.45, -0.75, 0, 0.75, 1.45]) K.box('walnut', c + dx, 1.35, z, dx === 0 || Math.abs(dx) > 1 ? 0.11 : 0.05, 2.7, 0.05, D);
      for (const y of [0.14, 1.95, 2.7]) K.box('walnut', c, y, z, 3.0, y < 1 ? 0.28 : 0.09, 0.052, D);
      for (const dx of [-0.16, 0.16]) K.box('brass', c + dx, 1.15, z + 0.07, 0.04, 0.55, 0.04, D);
      floor('gold', rect(c - 1.2, 262.0, c + 1.2, 265.2), 1, 0.004); floor('black', rect(c - 1.08, 262.0, c + 1.08, 265.08), 1, 0.007);
    }

    // ---- shops behind the glass
    const lights = (x0, x1, zs) => { for (const z of zs) for (let x = x0; x <= x1; x += 2.8) K.box('shade', x, 3.375, z, 1.0, 0.03, 0.34, D); };
    lights(204.0, 210.0, [245.5, 249.5, 254.5, 259.5, 265.5, 270.0, 274.5, 278.0]);
    lights(218.0, 233.0, [270.5, 275.5]); lights(218.0, 223.6, [260.0, 263.6]);
    // UPS Store: brown feature wall, box shelving, packing counter
    K.box('walnut', 202.47, 1.7, 247.4, 0.03, 3.4, 8.4, D);
    for (let s = 0; s < 4; s++) { K.box('white', 207.2, 0.3 + s * 0.62, 251.4, 6.4, 0.04, 0.45, D); for (let k = 0; k < 11; k++) { const h = 0.2 + ((k * 5 + s * 3) % 4) * 0.08; K.box('leatherBr', 204.35 + k * 0.57, 0.32 + s * 0.62 + h / 2, 251.38, 0.34 + ((k + s) % 3) * 0.06, h, 0.36, D); } }
    for (const x of [204.0, 207.2, 210.4]) K.box('steel', x, 1.25, 251.4, 0.05, 2.5, 0.46, D);
    board(207.0, 1.9, 243.17, 0, 1.6, 1.2); K.box('black', 205.05, 1.14, 246.2, 0.4, 0.3, 0.04, D);
    // Fidelity: green feature wall, monitors, waiting chairs
    K.box('fabGreen', 202.47, 1.7, 257.3, 0.03, 3.4, 10.4, D);
    for (const z of [254.0, 259.0]) { for (const dz of [-0.22, 0.22]) { K.box('black', 205.55, 1.12, z + dz, 0.04, 0.3, 0.4, D); K.box('steel', 205.55, 0.86, z + dz, 0.05, 0.22, 0.05, D); } frame('photo' + (z > 256 ? 2 : 0), 202.53, 2.2, z, 1.2, 0.9, PI / 2, 'art', 'black'); }
    armchair(210.3, 253.6, -PI / 2, 'shopFloor'); armchair(210.3, 261.4, -PI / 2, 'shopFloor'); plant(202.9, 252.6, 0.9); plant(202.9, 262.0, 0.9); plant(210.9, 256.4, 0.8);
    // Evans & Taylor Eye Care: frame displays, mirrors, exam chair, waiting bench
    K.box('fabNavy', 202.47, 1.7, 271.4, 0.03, 3.4, 16.8, D);
    for (const z of [265.0, 268.5, 272.0, 275.5]) for (let k = 0; k < 4; k++) for (let n = -3; n <= 3; n++) eye(202.89, 0.77 + k * 0.4, z + n * 0.3);
    for (const z of [266.75, 270.25, 273.75]) { K.box('brass', 202.52, 1.75, z, 0.03, 0.9, 0.55, D); K.box('steel', 202.545, 1.75, z, 0.02, 0.8, 0.46, D); }
    K.box('black', 204.6, 0.5, 278.3, 0.7, 0.2, 0.7, D); K.box('black', 204.28, 1.0, 278.3, 0.18, 1.0, 0.65, D); K.cyl('steel', 204.6, 0.2, 278.3, 0.1, 0.2, 0.4, { solid: false, seg: 8 });
    K.cyl('steel', 205.2, 1.0, 277.6, 0.03, 0.03, 2.0, { solid: false, seg: 6 }); K.box('steel', 205.0, 1.55, 277.8, 0.3, 0.25, 0.35, D);
    bench(210.6, 265.2, -PI / 2, 1.8); plant(202.9, 279.3, 0.9);
    // Purdue Federal Credit Union: teller dividers, queue ropes, feature wall
    K.box('fabGold', 225.3, 1.7, 266.155, 17.8, 3.4, 0.014, D);
    for (const x of [218.0, 222.0, 226.0, 230.0, 232.9]) { K.box('glass', x, 1.45, 268.45, 0.03, 0.55, 0.75, D); K.box('brass', x, 1.74, 268.45, 0.05, 0.03, 0.77, D); }
    for (let x = 220.0; x <= 232.0; x += 2.0) { K.cyl('brass', x, 0.5, 271.6, 0.03, 0.03, 1.0, { solid: false, seg: 6 }); K.cyl('brass', x, 0.02, 271.6, 0.15, 0.15, 0.04, { solid: false, seg: 8 }); if (x < 231) K.box('leather', x + 1.0, 0.94, 271.6, 2.0, 0.06, 0.04, D); }
    for (const x of [219.2, 231.4]) frame('photo' + (x > 225 ? 3 : 1), x, 2.3, 266.2, 1.4, 1.05, 0, 'art', 'black');
    K.box('walnut', 233.6, 0.55, 277.0, 0.5, 1.1, 1.6); for (let i = 0; i < 6; i++) K.box(i % 2 ? 'white' : 'gold', 233.6, 1.12, 276.4 + i * 0.24, 0.34, 0.02, 0.18, D);
    plant(217.0, 278.8, 0.9); plant(233.6, 279.0, 0.9); armchair(218.0, 275.0, PI / 2, 'shopFloor'); armchair(218.0, 277.0, PI / 2, 'shopFloor');
    // Union Club Hotel sales office
    K.box('navy', 220.5, 1.7, 257.765, 8.6, 3.4, 0.014, D);
    frame('hotelArt', 220.5, 2.3, 257.8, 2.6, 1.6, 0, 'art', 'walnut'); sofa(218.0, 259.0, 0, 2.0, 'fabNavy'); armchair(223.2, 259.4, -PI / 2, 'fabGold'); coffeeTable(218.0, 260.1, 0, 1.0, 0.5); plant(224.3, 258.4, 0.9); floorLamp(216.6, 258.3);

    // shop floors, mailboxes, display tables
    floor('navy', rect(216.3, 268.9, 234.3, 279.7), 1, 0.004);
    floor('shopFloor', rect(202.5, 252.1, 211.5, 262.5), 1, 0.004);
    floor('fabGold', rect(203.2, 264.0, 210.9, 279.0), 1, 0.004);
    floor('shopFloor', rect(202.5, 243.3, 211.5, 251.5), 1, 0.004);
    K.box('walnut', 206.7, 1.55, 243.17, 7.4, 1.5, 0.03, D);
    for (let c = 0; c < 18; c++) for (let r = 0; r < 4; r++) { K.box('steel', 203.3 + c * 0.4, 1.0 + r * 0.36, 243.2, 0.36, 0.32, 0.03, D); K.box('brass', 203.4 + c * 0.4, 1.0 + r * 0.36, 243.22, 0.04, 0.04, 0.015, D); }
    for (const [x, z] of [[209.6, 271.8], [209.4, 245.4]]) {
      table(x, z, 0, 1.1, 2.0, 0.85, 'white', false);
      for (let i = 0; i < 6; i++) { const px = x - 0.3 + (i % 2) * 0.6, pz = z - 0.65 + Math.floor(i / 2) * 0.65; if (z > 260) { K.box('black', px, 0.875, pz, 0.36, 0.04, 0.16, D); for (const s of [-1, 1]) K.box('steel', px, 0.9, pz + s * 0.04, 0.3, 0.012, 0.012, D); } else K.box('leatherBr', px, 0.96, pz, 0.4, 0.22, 0.34, D); }
    }
    for (const x of [218.5, 223.5, 228.5]) { K.box('black', x, 0.55, 279.3, 0.7, 1.1, 0.35); for (let i = 0; i < 6; i++) K.box(i % 2 ? 'white' : 'gold', x - 0.2 + (i % 3) * 0.2, 0.8 + Math.floor(i / 3) * 0.3, 279.11, 0.16, 0.22, 0.02, D); }

    // ---- West Great Hall: photos and lamps
    for (const [x, k] of [[203.1, 1], [209.3, 3]]) frame('photo' + k, x, 2.45, 243.0 - 0.17, 1.3, 0.98, PI, 'art', 'oak');
    for (const [x, k] of [[203.6, 0], [208.6, 2]]) frame('photo' + k, x, 2.45, 233.6 + 0.17, 1.3, 0.98, 0, 'art', 'oak');
    floorLamp(202.0, 234.4); floorLamp(202.0, 242.2); floorLamp(211.0, 242.2); plant(211.1, 234.5, 0.9);
  }

  // =====================================================================================
  // WALKERS (real routes)
  const corrLoop = [[203.4, 281.3], [294.6, 281.3], [294.6, 283.7], [203.4, 283.7]];
  for (let i = 0; i < 36; i++) K.walker(corrLoop, { offset: i * 10.7 + R() * 4, speed: 1.0 + R() * 0.5, pack: 0.6 });
  // tradition: nobody walks across the memorial cross, so both entrance routes pass beside it
  const entWest = [[DX - 0.5, 300.6], [DX - 0.8, 296.5], [248.75, 294.6], [248.75, 288.6], [249.6, 282.5], [214.0, 282.4], [213.9, 240.0], [207.6, 241.6]];
  for (let i = 0; i < 6; i++) K.walker(entWest, { pingpong: true, offset: i * 17, pack: 0.6 });
  const entEast = [[DX + 0.4, 300.4], [DX + 0.6, 296.6], [253.35, 295.2], [253.35, 288.6], [253.0, 285.6], [253.0, 283.2], [254.4, 282.9], [276.0, 282.9], [284.4, 279.0], [284.4, 266.0], [279.4, 263.4]];
  for (let i = 0; i < 6; i++) K.walker(entEast, { pingpong: true, offset: i * 13, pack: 0.5 });
  for (let i = 0; i < 5; i++) K.walker([[239.6, 282.0], [239.4, 258.4]], { pingpong: true, offset: i * 7 });
  for (let i = 0; i < 5; i++) K.walker([[213.6, 279.5], [214.2, 236.0]], { pingpong: true, offset: i * 11 });
  for (let i = 0; i < 2; i++) K.walker([[278.4, 263.6], [277.5, 278.0], [272.6, 282.6]], { pingpong: true, offset: i * 17 });
  K.walker([[294.0, 281.6], [286.0, 282.5], [276.5, 282.5]], { pingpong: true, offset: 3 });
  K.walker([[250.6, 296.0], [249.0, 294.4], [246.0, 293.2], [228.0, 292.6], [214.0, 292.6]], { pingpong: true, offset: 5 });
  K.walker([[253.4, 296.0], [257.4, 291.6], [260.4, 291.4]], { pingpong: true, offset: 8 });
  K.walker([[217.2, 286.2], [217.6, 296.6], [211.0, 296.6]], { pingpong: true, offset: 2, speed: 0.9 });
  K.walker([[288.4, 286.5], [288.8, 290.9], [295.0, 290.9]], { pingpong: true, offset: 4, speed: 0.8 });

  // The exterior shell is single-sided and the Union tower block (x 240.6-262.1, z 279-299.4) stands inside the
  // footprint, so its outward faces would show inside the Great Hall, East Main Lounge and 118. Hide the PMU exterior
  // while the player is in here (it is never visible from inside anyway), restore it on the way out.
  let ext = null;
  ctx.scene.traverse((o) => { if (!ext && o.name === 'Purdue Memorial Union' && o.children && o.children.length) ext = o; });
  if (ext && ctx.onUpdate) ctx.onUpdate(() => { const inside = !!ctx.interiors && ctx.interiors.current === 'memorialUnion'; if (ext.visible === inside) ext.visible = !inside; });
  // the OSM pine 3.5 m off the west facade (198.4, 290.1) spreads its crown through the West Main Lounge: trim it
  try {
    const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    ctx.scene.traverse((o) => {
      if (!o.isBatchedMesh || o.name !== 'veg-near' || !o._instanceInfo) return;
      for (let i = 0; i < o._instanceInfo.length; i++) {
        try { o.getMatrixAt(i, m4); } catch { continue; }
        m4.decompose(p, q, s);
        if (Math.hypot(p.x - 198.4, p.z - 290.1) < 0.6 && s.y > 0.8) { s.multiplyScalar(0.5); o.setMatrixAt(i, m4.compose(p, q, s)); }
      }
    });
  } catch (e) { /* vegetation layout changed: harmless */ }

  // fire flicker
  let ft = 0;
  K.onUpdate((dt) => { ft += dt; const f = 0.75 + 0.15 * Math.sin(ft * 9.1) + 0.1 * Math.sin(ft * 23.7 + 1.3); fireMat.opacity = f; emberMat.emissiveIntensity = 1.1 + 0.4 * f; });
}
