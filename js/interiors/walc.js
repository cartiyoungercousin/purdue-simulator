// Thomas S. and Harvey D. Wilmeth Active Learning Center (WALC), opened 2017 beside the Bell Tower.
// Layout follows Purdue's published WALC classroom floor plans (first / second / third floor):
//  F1: west "open study" glass box behind the exterior arcade (facing the Bell Tower / Centennial Mall), the long
//      central atrium with the monumental stair, BoilerUp classroom 1018 (curved wedge-table rows), SCALE-UP
//      rooms 1087 / 1121, BoilerUp 1132, info desk + computer area, Centennial Station cafe (SE), Hiler Theater
//      doors (SW), elevator / restroom core.
//  F2: Library of Engineering and Science: stacks, window study tables, service desk, glass group study rooms,
//      the double-height Mullins Reading Room (wood trusses, slatted ceiling, tall windows toward the Bell Tower),
//      classrooms 2124 + 2051.
//  F3: the "Bridge" across the atrium, group study rooms 3060 / 3068 / 3076, lounge seating.
// Finishes and features follow Purdue / architect photos of the building: wood-look plank floors, striped carpet,
// blackened-steel wall panels, fritted glass stair guards, the circular info desk of brick from the power plant's
// smokestack with its grating panels, the salvaged machinery and gauge/hatch displays, the sepia aerial mural under
// the Wilmeth lettering, the third-floor power-plant mural, the Wilmeth brothers' portraits, the Mullins Reading
// Room (pitched slat ceiling, dark steel trusses, "Washington Crossing the Delaware" copy) and Centennial Station.
// Exact dimensions, placements and the drawn artwork are approximations.
// Local frame: rot = 0, origin at world (71, -12)  =>  local x = east, local z = south.
import * as THREE from 'three';
import { walcMaterials } from './walc_tex.js';

const ORIGIN = [71, -12];
const F2 = 4.6, F3 = 8.6, TOP = 12.07, C1 = 4.25, C2 = 8.25, C3 = 12.03, FL = 0.015; // the exterior's flat roof sits at 12.1: stay under it
const VX0 = -4.5, VX1 = 4.5, VZ0 = -13, VZ1 = 11; // atrium void (F2 and F3)
const SX0 = -4.5, SX1 = -1.5, SXC = -3;           // monumental stair lane
const RA = F2 / 28, RB = (F3 - F2) / 24, RUN = 0.3;
const A1 = -13, A1e = A1 + 14 * RUN, A2 = A1e + 2, A2e = A2 + 14 * RUN; // F1 -> F2 (landing at F2/2)
const B1 = A2e + 3, B1e = B1 + 12 * RUN, B2 = B1e + 2, B2e = B2 + 12 * RUN; // F2 -> F3
const BRZ0 = -6.5, BRZ1 = -3.5; // F3 bridge across the atrium
const PI = Math.PI;

function stairY(z) {
  const f = (z0, y0, r, n) => y0 + Math.min(n * r, Math.max(0, ((z - z0) / RUN) * r + r * 0.5));
  if (z < A1) return 0;
  if (z < A1e) return f(A1, 0, RA, 14);
  if (z < A2) return F2 / 2;
  if (z < A2e) return f(A2, F2 / 2, RA, 14);
  if (z < B1) return F2;
  if (z < B1e) return f(B1, F2, RB, 12);
  if (z < B2) return F2 + 2;
  if (z < B2e) return f(B2, F2 + 2, RB, 12);
  return F3;
}

export function meta() {
  return {
    name: 'Wilmeth Active Learning Center',
    origin: ORIGIN,
    rot: 0,
    doors: [
      { out: [-28.9, -12.5], outYaw: PI / 2, in: [-18.2, -12.5], inYaw: -PI / 2, label: 'West entrance' },
      { out: [-28.9, 14.2], outYaw: PI / 2, in: [-18.2, 14.2], inYaw: -PI / 2, label: 'Southwest entrance' },
      { out: [31.6, -13.5], outYaw: -PI / 2, in: [26.0, -13.5], inYaw: PI / 2, label: 'East entrance' },
      { out: [32.6, 30], outYaw: -PI / 2, in: [25.6, 30], inYaw: PI / 2, label: 'Centennial Station' },
    ],
    light: { color: 0xfff6ea, ground: 0xcdc3b2, hemi: 1.55, dir: 1.0, env: 0.4, exposure: 1.0 },
  };
}

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

export async function build(ctx, K) {
  const { plateUV, bannerUV, slideUV, boardUV } = walcMaterials(K);
  const R = rng(2017);
  const pick = (a) => a[Math.floor(R() * a.length)];

  // ---------------------------------------------------------------- people budget
  let NP = 0; const MAXP = 640;
  const P = (x, y, z, ry, o = {}) => { if (NP >= MAXP) return false; NP++; K.person(x, y, z, ry, o); return true; };
  const W = (path, o = {}) => { if (NP >= MAXP) return null; NP++; K.walker(path, o); return K.walkers[K.walkers.length - 1]; };
  const sitP = (x, y, z, ry, o = {}) => P(x, y + 0.46, z, ry, { pose: 'sit', ...o });

  // ---------------------------------------------------------------- primitives
  const bx = (m, x0, x1, y0, y1, z0, z1, o = {}) => K.box(m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, o);
  const deco = { solid: false };
  function quad(m, x, y, z, w, h, ry, uv, o = {}) {
    const g = new THREE.PlaneGeometry(w, h);
    if (uv) { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1])); }
    const mt = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    K.add(m, g, mt);
  }
  const plate = (name, x, y, z, ry, h = 0.17) => quad('plates', x, y, z, h * 4, h, ry, plateUV[name]);
  const banner = (row, x, y, z, h, ry) => { const b = bannerUV[row]; quad('banners', x, y, z, h * b.aspect, h, ry, b.uv); return h * b.aspect; };
  const screen = (x, y, z, w, ry, slide = 0) => {
    const s = Math.sin(ry), c = Math.cos(ry), h = w * 0.625;
    K.box('screenOff', x - s * 0.03, y, z - c * 0.03, w + 0.06, h + 0.06, 0.05, { ry, solid: false });
    quad('slides', x + s * 0.0, y, z + c * 0.0, w, h, ry, slideUV[slide % 4]);
  };
  const wboard = (x, y, z, w, ry) => {
    const s = Math.sin(ry), c = Math.cos(ry);
    K.box('steelLt', x - s * 0.02, y, z - c * 0.02, w + 0.06, 1.26, 0.03, { ry, solid: false });
    quad('wb', x + s * 0.001, y, z + c * 0.001, w, 1.2, ry);
  };
  function plant(x, y, z, s = 1) {
    K.cyl('pot', x, y + 0.3 * s, z, 0.28 * s, 0.22 * s, 0.6 * s, { seg: 12 });
    const g = new THREE.IcosahedronGeometry(0.5 * s, 1);
    K.add('plant', g, new THREE.Matrix4().compose(new THREE.Vector3(x, y + 1.0 * s, z), new THREE.Quaternion(), new THREE.Vector3(1, 1.3, 1)));
  }

  // ---------------------------------------------------------------- furniture
  function chair(x, y, z, ry, m = 'chairBlk', pad = null) {
    const s = Math.sin(ry), c = Math.cos(ry);
    if (pad) K.box(pad, x - s * 0.178, y + 0.74, z - c * 0.178, 0.36, 0.34, 0.025, { ry, solid: false });
    K.box(m, x, y + 0.44, z, 0.46, 0.06, 0.44, { ry, solid: false });
    K.box(m, x - s * 0.21, y + 0.73, z - c * 0.21, 0.44, 0.44, 0.05, { ry, solid: false });
    K.box('steel', x, y + 0.22, z, 0.05, 0.42, 0.05, deco);
    K.box('steel', x, y + 0.03, z, 0.5, 0.04, 0.06, { ry, solid: false });
    K.box('steel', x, y + 0.03, z, 0.06, 0.04, 0.5, { ry, solid: false });
  }
  function stool(x, y, z, m = 'chairBlk', h = 0.76) {
    K.cyl(m, x, y + h, z, 0.2, 0.2, 0.06, { seg: 10, solid: false });
    K.cyl('steel', x, y + h / 2, z, 0.03, 0.03, h - 0.02, { seg: 6, solid: false });
    K.cyl('steel', x, y + 0.3, z, 0.17, 0.17, 0.02, { seg: 10, solid: false });
  }
  function laptop(x, yTop, z, ry) {
    const s = Math.sin(ry), c = Math.cos(ry);
    K.box('laptop', x, yTop + 0.01, z, 0.33, 0.018, 0.23, { ry, solid: false });
    K.box('laptop', x + s * 0.12, yTop + 0.12, z + c * 0.12, 0.33, 0.22, 0.012, { ry, solid: false });
    quad('lapScr', x + s * 0.112, yTop + 0.125, z + c * 0.112, 0.3, 0.19, ry + PI);
  }
  // seated student: chair + person (+ laptop on the table surface in front)
  function student(x, y, z, ry, occ, o = {}) {
    if (!o.noChair) chair(x, y, z, ry, o.m, o.pad);
    if (R() < occ) {
      if (sitP(x, y, z, ry, o.p) && o.desk !== false && R() < (o.lap ?? 0.8)) {
        const d = o.desk ?? 0.5;
        laptop(x + Math.sin(ry) * d, y + 0.74, z + Math.cos(ry) * d, ry);
      }
    }
  }
  function roundTable(x, y, z, r, n, occ, o = {}) {
    K.cyl(o.top || 'laminate', x, y + 0.725, z, r, r, 0.035, { seg: o.seg || 28, solid: false });
    K.cyl('steel', x, y + 0.36, z, 0.06, 0.06, 0.7, { seg: 8, solid: false });
    K.cyl('steel', x, y + 0.02, z, 0.4, 0.4, 0.03, { seg: 12, solid: false });
    K.solidCircle(x, z, r, y, y + 0.76);
    const a0 = o.a0 ?? R() * 6;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i * 2 * PI) / n, sx = Math.sin(a), sz = Math.cos(a);
      student(x + sx * (r + 0.36), y, z + sz * (r + 0.36), a + PI, occ, { m: o.m, desk: 0.6 });
    }
  }
  function rectTable(x, y, z, w, d, ry, nSide, occ, o = {}) {
    const s = Math.sin(ry), c = Math.cos(ry); // table frame: +x' along w, +z' along d
    const top = o.top || 'oak', h = o.h ?? 0.74;
    K.box(top, x, y + h - 0.02, z, w, 0.04, d, { ry, solid: false, tile: 1.2 });
    for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = lx * (w / 2 - 0.06), pz = lz * (d / 2 - 0.06);
      K.box('steel', x + px * c + pz * s, y + (h - 0.04) / 2, z - px * s + pz * c, 0.05, h - 0.04, 0.05, { ry, solid: false });
    }
    K.solid(x, z, w, d, { ry, y0: y, y1: y + h });
    if (o.lamp) {
      for (let k = 0; k < Math.max(1, Math.round(w / 1.8)); k++) {
        const px = -w / 2 + (k + 0.5) * (w / Math.max(1, Math.round(w / 1.8)));
        const lx = x + px * c, lz = z - px * s;
        K.cyl('steel', lx, y + h + 0.2, lz, 0.015, 0.015, 0.4, { seg: 6, solid: false });
        K.box('steel', lx, y + h + 0.42, lz, 0.5, 0.04, 0.09, { ry, solid: false });
        K.box('lampWarm', lx, y + h + 0.395, lz, 0.44, 0.012, 0.06, { ry, solid: false });
      }
    }
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < nSide; k++) {
        const px = -w / 2 + (k + 0.5) * (w / nSide), pz = side * (d / 2 + 0.36);
        const cx = x + px * c + pz * s, cz = z - px * s + pz * c;
        const cry = ry + (side > 0 ? PI : 0);
        if (o.stools) { stool(cx, y, cz, o.m); if (R() < occ) P(cx, y + 0.78, cz, cry, { pose: 'sit' }); continue; }
        student(cx, y, cz, cry, occ, { m: o.m, pad: o.pad, desk: d / 2 + 0.36 - 0.2, lap: o.lap });
      }
    }
  }
  function sofa(x, y, z, ry, len, m = 'fabric') {
    const s = Math.sin(ry), c = Math.cos(ry);
    K.box(m, x, y + 0.22, z, len, 0.44, 0.85, { ry });
    K.box(m, x - s * 0.36, y + 0.6, z - c * 0.36, len, 0.6, 0.18, { ry, solid: false });
    for (const e of [-1, 1]) K.box(m, x + c * e * (len / 2 - 0.1), y + 0.52, z - s * e * (len / 2 - 0.1), 0.2, 0.3, 0.85, { ry, solid: false });
  }
  function lounge(x, y, z, ry, m = 'fabricGold', occ = 0.5) {
    const s = Math.sin(ry), c = Math.cos(ry);
    K.box(m, x, y + 0.21, z, 0.8, 0.42, 0.8, { ry });
    K.box(m, x - s * 0.33, y + 0.6, z - c * 0.33, 0.8, 0.5, 0.15, { ry, solid: false });
    if (R() < occ) P(x + s * 0.05, y + 0.44, z + c * 0.05, ry, { pose: 'sit', phone: 0.6 });
  }
  function mobileBoard(x, y, z, ry) {
    const s = Math.sin(ry), c = Math.cos(ry);
    for (const e of [-0.85, 0.85]) {
      K.box('steelLt', x + c * e, y + 0.95, z - s * e, 0.04, 1.8, 0.04, { ry, solid: false });
      K.box('steel', x + c * e, y + 0.06, z - s * e, 0.08, 0.06, 0.55, { ry, solid: false });
    }
    wboard(x, y + 1.25, z, 1.6, ry); wboard(x, y + 1.25, z, 1.6, ry + PI);
    K.solid(x, z, 1.8, 0.5, { ry, y0: y, y1: y + 1.9 });
  }
  // door leaf drawn closed on a wall face (wall line through x,z; ry = facing of the visible side)
  function closedDoor(x, z, y, ry, w = 1.0, label = null, o = {}) {
    const s = Math.sin(ry), c = Math.cos(ry), off = (o.t ?? 0.2) / 2 + 0.015;
    const px = x + s * off, pz = z + c * off;
    K.box('steel', px, y + 1.13, pz, w + 0.14, 2.26, 0.03, { ry, solid: false });
    K.box(o.m || 'door', px + s * 0.012, y + 1.08, pz + c * 0.012, w, 2.14, 0.03, { ry, solid: false, tile: 1.2 });
    K.box('glass', px + s * 0.03 + c * (w * 0.25), y + 1.45, pz + c * 0.03 - s * (w * 0.25), 0.12, 0.8, 0.01, { ry, solid: false });
    K.box('steelLt', px + s * 0.05 - c * (w * 0.38), y + 1.0, pz + c * 0.05 + s * (w * 0.38), 0.04, 0.3, 0.04, { ry, solid: false });
    if (label) plate(label, px + s * 0.02 + c * (w / 2 + 0.55), y + 1.55, pz + c * 0.02 - s * (w / 2 + 0.55), ry);
  }
  // door opening frame + open leaf (for walls built with an opening a..b along the wall)
  function openDoor(x0, z0, x1, z1, a, b, y, label, side = 1, t = 0.2) {
    const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, ry = Math.atan2(-uz, ux);
    const nx = -uz * side, nz = ux * side; // side the door swings into / label side
    for (const e of [a, b]) K.box('steel', x0 + ux * e, y + 1.15, z0 + uz * e, 0.06, 2.3, t + 0.06, { ry, solid: false });
    K.box('steel', x0 + ux * (a + b) / 2, y + 2.33, z0 + uz * (a + b) / 2, b - a + 0.06, 0.06, t + 0.06, { ry, solid: false });
    const hx = x0 + ux * a + nx * 0.5, hz = z0 + uz * a + nz * 0.5;
    K.box('door', hx, y + 1.08, hz, 0.04, 2.14, 0.95, { ry, solid: false, tile: 1.2 });
    if (label) { const lx = x0 + ux * (b + 0.5) - nx * (t / 2 + 0.02), lz = z0 + uz * (b + 0.5) - nz * (t / 2 + 0.02); plate(label, lx, y + 1.55, lz, Math.atan2(-nx, -nz)); }
  }
  // exterior wall with windows (and optional glass entrance doors)
  function ext(x0, z0, x1, z1, y, h, win, o = {}) {
    const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, ry = Math.atan2(-uz, ux);
    const ops = [], doors = o.doors || [];
    if (win) {
      const n = Math.floor((L - win.pier) / (win.w + win.pier));
      if (n >= 1) {
        const tot = n * win.w + (n - 1) * win.pier; let a = (L - tot) / 2;
        for (let i = 0; i < n; i++, a += win.w + win.pier) {
          const b = a + win.w;
          if (doors.some((d) => b > d.a - 0.4 && a < d.b + 0.4)) continue;
          ops.push({ a, b, y0: win.sill, y1: win.head });
        }
      }
    }
    for (const d of doors) ops.push({ a: d.a, b: d.b, y0: 0, y1: d.h || 3.0, door: true });
    const t = o.t ?? 0.3;
    K.wall(o.m || 'paint', x0, z0, x1, z1, { h, y0: y, t, openings: ops, tile: o.tile ?? 1.5 });
    for (const p of ops) {
      const cx = x0 + ux * (p.a + p.b) / 2, cz = z0 + uz * (p.a + p.b) / 2, w = p.b - p.a, hh = p.y1 - p.y0, ym = y + (p.y0 + p.y1) / 2;
      K.box('glass', cx, ym, cz, w, hh, 0.03, { ry, solid: false });
      K.box('steel', cx, y + p.y1 - 0.03, cz, w, 0.06, t + 0.02, { ry, solid: false });
      if (!p.door) K.box('steel', cx, y + p.y0 + 0.025, cz, w + 0.04, 0.05, t + 0.08, { ry, solid: false });
      for (const e of [p.a, p.b]) K.box('steel', x0 + ux * e, ym, z0 + uz * e, 0.06, hh, t + 0.02, { ry, solid: false });
      const nm = Math.max(0, Math.round(w / 1.3) - 1);
      for (let k = 1; k <= nm; k++) { const e = p.a + (w * k) / (nm + 1); K.box('steel', x0 + ux * e, ym, z0 + uz * e, 0.05, hh, 0.08, { ry, solid: false }); }
      if (hh > 2.7 && !p.door) for (let k = 1; k * 2.4 < hh - 0.3; k++) K.box('steel', cx, y + p.y0 + k * 2.4, cz, w, 0.05, 0.08, { ry, solid: false });
      if (p.door) {
        K.solid(cx, cz, w, t + 0.1, { ry, y0: y, y1: y + h });
        K.box('steel', cx, y + 2.35, cz, w, 0.08, 0.1, { ry, solid: false });
        for (const e of [-0.25, 0.25]) for (const sd of [-1, 1]) {
          const ex = cx + ux * e * w * 1.0, ez = cz + uz * e * w * 1.0;
          K.box('steelLt', ex - uz * sd * 0.06, y + 1.05, ez + ux * sd * 0.06, 0.6, 0.04, 0.04, { ry, solid: false });
        }
        K.box('steel', cx, y + 1.17, cz, 0.08, 2.3, 0.1, { ry, solid: false });
      }
    }
  }
  // interior glass partition (mullions every ~1.5 m); doors: [{a,b}] walk-through openings
  function glassWall(x0, z0, x1, z1, y, h, o = {}) {
    const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, ry = Math.atan2(-uz, ux);
    const doors = (o.doors || []).map((d) => ({ a: d.a, b: d.b, y0: 0, y1: 2.3 }));
    K.wall(o.m || 'glass', x0, z0, x1, z1, { h, y0: y, t: 0.03, openings: doors });
    const fr = o.frame || 'steel';
    K.box(fr, (x0 + x1) / 2, y + h - 0.03, (z0 + z1) / 2, L, 0.06, 0.08, { ry, solid: false });
    K.box(fr, (x0 + x1) / 2, y + 0.04, (z0 + z1) / 2, L, 0.08, 0.08, { ry, solid: false });
    const n = Math.max(1, Math.round(L / (o.span || 1.5)));
    for (let k = 0; k <= n; k++) {
      const e = (L * k) / n;
      if (doors.some((d) => e > d.a + 0.05 && e < d.b - 0.05)) continue;
      K.box(fr, x0 + ux * e, y + h / 2, z0 + uz * e, 0.05, h, 0.07, { ry, solid: false });
    }
    if (o.band) K.box('frost', (x0 + x1) / 2, y + 1.15, (z0 + z1) / 2, L, 0.3, 0.035, { ry, solid: false });
    for (const d of doors) {
      K.box(fr, x0 + ux * (d.a + d.b) / 2, y + 2.32, z0 + uz * (d.a + d.b) / 2, d.b - d.a, 0.06, 0.08, { ry, solid: false });
      for (const e of [d.a, d.b]) K.box(fr, x0 + ux * e, y + 1.15, z0 + uz * e, 0.06, 2.3, 0.08, { ry, solid: false });
    }
  }
  // glass guard rail with steel cap; collision prism from y0c to top
  function rail(x0, z0, x1, z1, y, y0c = null) {
    const L = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    K.box('frit', cx, y + 0.55, cz, L, 0.95, 0.025, { ry, solid: false, tile: 1.2 });
    K.box('steelLt', cx, y + 1.07, cz, L, 0.05, 0.07, { ry, solid: false });
    for (let k = 0, n = Math.ceil(L / 1.6); k <= n; k++) K.box('steel', x0 + (x1 - x0) * k / n, y + 0.54, z0 + (z1 - z0) * k / n, 0.04, 1.06, 0.06, { ry, solid: false });
    K.box('steel', cx, y + 0.05, cz, L, 0.1, 0.06, { ry, solid: false });
    K.solid(cx, cz, L, 0.12, { ry, y0: y0c ?? y, y1: y + 1.1 });
  }
  function troffers(x0, z0, x1, z1, y, sp = 2.4) {
    let row = 0;
    for (let z = z0 + sp / 2; z < z1 - 0.3; z += sp, row++) for (let x = x0 + sp / 2; x < x1 - 0.3; x += sp) K.plane('lamp', x, y - 0.01, z + (row % 2) * 0.2, 1.3, 0.13, { rx: PI / 2 });
  }
  function strips(x0, z0, x1, z1, y, sp = 3, alongX = true) {
    const a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1, b0 = alongX ? z0 : x0, b1 = alongX ? z1 : x1;
    let row = 0;
    for (let b = b0 + sp / 2; b < b1; b += sp, row++) {
      for (let a = a0 + 0.4 + (row % 2) * 1.3; a < a1 - 0.5; a += 2.9) {
        const len = Math.min(1.8, a1 - 0.3 - a); if (len < 0.5) continue;
        if (alongX) K.box('lamp', a + len / 2, y - 0.025, b, len, 0.03, 0.12, deco);
        else K.box('lamp', b, y - 0.025, a + len / 2, 0.12, 0.03, len, deco);
      }
    }
  }
  const col = (x, z, y0, y1, r = 0.32) => K.cyl('concrete', x, (y0 + y1) / 2, z, r, r, y1 - y0, { seg: 18 });
  const colSq = (x, z, y0, y1, w = 0.6) => K.box('concrete', x, (y0 + y1) / 2, z, w, y1 - y0, w, { tile: 2.4 });
  const card = (k, x, y, z, w, h, ry) => quad('boards', x, y, z, w, h, ry, boardUV[k]);
  // hand wheel standing on a wall (ry = direction the wall faces)
  function wheel(x, y, z, r, m, ry = 0) {
    K.add(m, new THREE.TorusGeometry(r, r * 0.13, 6, 18), new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)));
    for (let k = 0; k < 3; k++) K.add(m, new THREE.BoxGeometry(r * 2, r * 0.14, r * 0.14), new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, (k * PI) / 3, 'YXZ')), new THREE.Vector3(1, 1, 1)));
  }
  function photo(x, y, z, ry, w, kind = 0) {
    const s = Math.sin(ry), c = Math.cos(ry), h = w * (kind ? 0.75 : 0.45);
    K.box('walnut', x + s * 0.012, y, z + c * 0.012, w + 0.1, h + 0.1, 0.025, { ry, solid: false });
    quad(kind ? 'crew' : 'aerial', x + s * 0.028, y, z + c * 0.028, w, h, ry);
  }
  // power-plant boiler hatch and valve wheels on a blackened-steel inset; (x,z) on the wall face, ry = facing
  function hatch(x, y, z, ry) {
    const s = Math.sin(ry), c = Math.cos(ry), P = (l, o) => [x + c * l + s * o, z - s * l + c * o];
    const B = (m, l, yy, o, w, h, d) => { const [a, b] = P(l, o); K.box(m, a, y + yy, b, w, h, d, { ry, solid: false, tile: 1.2 }); };
    B('blackSteel', 0, 1.35, 0.02, 1.5, 2.7, 0.04);
    B('steelLt', 0, 1.3, 0.06, 0.94, 0.6, 0.05); B('steel', 0, 1.3, 0.09, 0.82, 0.48, 0.02); B('steelLt', 0, 1.3, 0.12, 0.6, 0.05, 0.05);
    for (const l of [-0.42, 0.42]) B('steel', l, 1.3, 0.11, 0.07, 0.5, 0.05);
    for (const [l, yy, m] of [[-0.34, 2.1, 'steel'], [0.34, 2.1, 'redAcc'], [-0.34, 0.55, 'redAcc'], [0.34, 0.55, 'steel']]) { const [a, b] = P(l, 0.09); wheel(a, y + yy, b, 0.2, m, ry); }
  }
  // desks with frosted privacy panels and mesh task chairs, as in the Library of Engineering and Science
  function carrel(x, y, z, occ, w = 2.2, d = 1.25) {
    bx('cherry', x - w / 2, x + w / 2, y + 0.7, y + 0.75, z - d / 2, z + d / 2, { solid: false, tile: 1.2 });
    for (const e of [-1, 1]) bx('cherry', x + e * (w / 2 - 0.09) - 0.05, x + e * (w / 2 - 0.09) + 0.05, y, y + 0.7, z - d / 2 + 0.08, z + d / 2 - 0.08, { solid: false, tile: 1.2 });
    bx('frost', x - w / 2 + 0.04, x + w / 2 - 0.04, y + 0.75, y + 1.22, z - 0.012, z + 0.012, deco);
    bx('frost', x - 0.012, x + 0.012, y + 0.75, y + 1.15, z - d / 2 + 0.1, z + d / 2 - 0.1, deco);
    K.solid(x, z, w, d, { y0: y, y1: y + 0.75 });
    for (const sd of [-1, 1]) for (const e of [-1, 1]) student(x + e * w / 4, y, z + sd * (d / 2 + 0.3), sd > 0 ? PI : 0, occ, { desk: d / 2 + 0.3 - 0.25 });
  }
  // high-backed striped booth with a table; the two benches face each other along local x
  function booth(x, y, z, ry, occ) {
    const s = Math.sin(ry), c = Math.cos(ry), P = (lx) => [x + lx * c, z - lx * s];
    for (const e of [-1, 1]) {
      { const [a, b] = P(e * 0.74); K.box('boothFab', a, y + 0.26, b, 0.52, 0.4, 1.25, { ry, solid: false, tile: 0.9 }); K.box('steel', a, y + 0.04, b, 0.4, 0.06, 1.1, { ry, solid: false }); }
      { const [a, b] = P(e * 1.04); K.box('boothFab', a, y + 0.86, b, 0.16, 0.85, 1.27, { ry, solid: false, tile: 0.9 }); }
      K.solid(...P(e * 0.8), 0.66, 1.3, { ry, y0: y, y1: y + 1.3 });
      if (R() < occ) { const [a, b] = P(e * 0.7), f = Math.atan2(-e * c, e * s); if (sitP(a, y, b, f, { pack: 0.5 }) && R() < 0.7) { const [p, q] = P(e * 0.18); laptop(p, y + 0.76, q, f); } }
    }
    K.box('laminate', x, y + 0.73, z, 0.6, 0.045, 1.1, { ry, solid: false });
    K.box('steel', x, y + 0.36, z, 0.08, 0.7, 0.08, deco);
    K.solid(x, z, 0.6, 1.1, { ry, y0: y, y1: y + 0.76 });
  }
  // swivel lounge chair: dark shell on a chrome star base
  function swivel(x, y, z, ry, occ) {
    const s = Math.sin(ry), c = Math.cos(ry);
    K.cyl('chairBlk', x, y + 0.45, z, 0.3, 0.26, 0.1, { seg: 12, solid: false });
    K.add('chairBlk', new THREE.CylinderGeometry(0.34, 0.3, 0.36, 12, 1, true, PI - 1.25, 2.5), new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.66, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)));
    K.cyl('steelLt', x, y + 0.22, z, 0.035, 0.035, 0.38, { seg: 8, solid: false });
    for (let k = 0; k < 2; k++) K.box('steelLt', x, y + 0.035, z, 0.66, 0.035, 0.06, { ry: ry + PI / 4 + (k * PI) / 2, solid: false });
    K.solidCircle(x, z, 0.3, y, y + 0.8);
    if (R() < occ) P(x + s * 0.02, y + 0.5, z + c * 0.02, ry, { pose: 'sit', phone: 0.5 });
  }
  function pod(x, y, z, a0, occ) {
    K.cyl('laminate', x, y + 0.68, z, 0.42, 0.42, 0.035, { seg: 20, solid: false }); K.cyl('steelLt', x, y + 0.34, z, 0.04, 0.04, 0.66, { seg: 8, solid: false }); K.cyl('steelLt', x, y + 0.02, z, 0.28, 0.3, 0.03, { seg: 12, solid: false });
    K.solidCircle(x, z, 0.42, y, y + 0.72);
    for (let i = 0; i < 3; i++) { const a = a0 + (i * 2 * PI) / 3; swivel(x + Math.sin(a) * 0.9, y, z + Math.cos(a) * 0.9, a + PI, occ); }
  }

  // ================================================================= FLOORS & CEILINGS
  const bump = [[-7.2, 38.5], [-10.9, 42.7], [-20.8, 43.1], [-24.3, 38.9], [-27.6, 38.2], [-27.6, 38.5]];
  // F1 concrete (polished) – circulation; carpet overlays in library zones and classrooms
  for (const p of [rect(-29, -43.2, 28.3, -21.9), rect(-26.3, -21.9, 28.3, -15.7), rect(-20.5, -15.7, 28.3, -10.7),
    rect(-20.5, -10.7, 24.4, 13.1), rect(-20.5, 13.1, 28, 17.4), rect(-28.6, 17.4, 28, 38.5)]) K.floor('floorC', p, FL, { tile: 3 });
  K.floor('paver', rect(-25.4, -15.6, -20.5, 17.3), FL, { tile: 1.2 }); // arcade (outside the glass)
  K.floor('carpet', rect(-20.4, -15.6, -7.2, 17.3), FL + 0.005, { tile: 2.4 });   // open study
  K.floor('carpet', rect(-15, -25.4, 16, -17.2), FL + 0.005, { tile: 2.4 });      // info / computer area
  for (const p of [rect(7.1, -10.6, 24.3, 12.9), rect(-28.9, -43.1, -10.6, -25.6), rect(-10.4, -43.1, 12.9, -25.6), rect(16.1, -43.1, 28.2, -25.6)])
    K.floor('carpetCls', p, FL + 0.005, { tile: 2 });

  for (const p of [rect(0.7, -10.6, 4.4, -2.3), rect(0.6, 4.2, 4.3, 8.3), rect(-4.3, 5.9, -1.6, 9.2)]) K.floor('rug', p, FL + 0.006, { tile: 3 });

  // F1 ceiling (minus the atrium void)
  for (const p of [rect(-29, -43.2, 28.3, VZ0), rect(-25.5, VZ0, VX0, VZ1), rect(VX1, VZ0, 28.3, VZ1), rect(-28.6, VZ1, 28, 38.5)]) K.ceiling('ceil', p, C1, { tile: 1.2 });
  K.ceiling('ceil', bump, C1, { tile: 1.2 });

  // F2 slabs (walkable) + floors
  const f2rects = [rect(-29, -43.2, 28.3, -15.7), rect(VX0, -15.7, 28.3, VZ0), rect(VX1, VZ0, 24.4, VZ1), rect(VX0, VZ1, 24.4, 13.1),
    rect(VX0, 13.1, 28, 17.4), rect(-28.6, 17.4, 28, 38.5)];
  const rrPoly = [[-25, -15.7], [-10, -15.7], [-7.5, -13.2], [-7.5, 14.9], [-10, 17.4], [-25, 17.4]];
  const corrPoly = [[-10, -15.7], [VX0, -15.7], [VX0, 17.4], [-10, 17.4], [-7.5, 14.9], [-7.5, -13.2]];
  for (const p of f2rects) K.floor('carpet', p, F2, { tile: 2.4, walk: true, thick: 0.35 });
  K.floor('carpet', corrPoly, F2, { tile: 2.4, walk: true, thick: 0.35 });
  K.floor('carpet', bump, F2, { tile: 2.4, walk: true, thick: 0.35 });
  K.floor('carpetRR', rrPoly, F2, { tile: 2, walk: true, thick: 0.35 });
  K.floor('carpet', rect(SX0, A2e, SX1, B1), F2, { tile: 2.4, walk: true, thick: 0.35 }); // stair landing at F2
  // void slab edges (fascia)
  for (const y of [F2, F3]) {
    bx('paint', VX0 - 0.05, VX1 + 0.05, y - 0.45, y + 0.02, VZ0 - 0.25, VZ0, deco);
    bx('paint', VX1, VX1 + 0.25, y - 0.45, y + 0.02, VZ0, VZ1, deco);
    bx('paint', VX0 - 0.05, VX1 + 0.05, y - 0.45, y + 0.02, VZ1, VZ1 + 0.25, deco);
  }
  bx('paint', VX0 - 0.25, VX0, F2 - 0.45, F2 + 0.02, VZ0, A2e, deco);
  bx('paint', VX0 - 0.25, VX0, F2 - 0.45, F2 + 0.02, B1, VZ1, deco);
  bx('paint', VX0 - 0.25, VX0, F3 - 0.45, F3 + 0.02, VZ0, VZ1, deco);

  // F2 ceiling (minus void and reading room)
  for (const p of [rect(-29, -43.2, 28.3, -15.7), rect(-7.5, -15.7, 28.3, VZ0), rect(-7.5, VZ0, VX0, VZ1), rect(VX1, VZ0, 24.4, VZ1),
    rect(-7.5, VZ1, 24.4, 13.1), rect(-7.5, 13.1, 28, 17.4), rect(-28.6, 17.4, 28, 38.5)]) K.ceiling('ceil', p, C2, { tile: 1.2 });
  K.ceiling('ceil', bump, C2, { tile: 1.2 });
  K.ceiling('ceil', [[-10, -15.7], [-7.5, -15.7], [-7.5, -13.2]], C2, { tile: 1.2 });
  K.ceiling('ceil', [[-7.5, 14.9], [-7.5, 17.4], [-10, 17.4]], C2, { tile: 1.2 });
  K.floor('walnut', [[-10, -15.7], [-7.5, -15.7], [-7.5, -13.2]], F3, { tile: 1.5 });
  K.floor('walnut', [[-7.5, 14.9], [-7.5, 17.4], [-10, 17.4]], F3, { tile: 1.5 });

  // F3 slab
  for (const p of [rect(-7.5, -15.7, 24.4, VZ0), rect(-7.5, VZ0, VX0, VZ1), rect(VX1, VZ0, 24.4, VZ1), rect(-7.5, VZ1, 24.4, 17.4)])
    K.floor('carpet', p, F3, { tile: 2.4, walk: true, thick: 0.35 });
  K.floor('carpet', rect(SX0, B2e, SX1, VZ1), F3, { tile: 2.4, walk: true, thick: 0.35 }); // stair arrival
  K.floor('carpet', rect(VX0, BRZ0, VX1, BRZ1), F3, { tile: 2.4, walk: true, thick: 0.35 }); // the Bridge
  K.ceiling('ceil', rect(VX0, BRZ0, VX1, BRZ1), F3 - 0.36, { tile: 1.2 });
  bx('paint', VX0, VX1, F3 - 0.4, F3 + 0.02, BRZ0 - 0.06, BRZ0, deco);
  bx('paint', VX0, VX1, F3 - 0.4, F3 + 0.02, BRZ1, BRZ1 + 0.06, deco);
  // F3 ceiling and atrium skylight
  for (const p of [rect(-7.5, -15.7, 24.4, VZ0), rect(-7.5, VZ0, VX0, VZ1), rect(VX1, VZ0, 24.4, VZ1), rect(-7.5, VZ1, 24.4, 17.4)]) K.ceiling('ceil', p, C3, { tile: 1.2 });
  K.ceiling('sky', rect(VX0, VZ0, VX1, VZ1), TOP, {});
  for (let z = VZ0; z <= VZ1 + 0.01; z += 2) bx('steel', VX0, VX1, TOP - 0.25, TOP - 0.02, z - 0.06, z + 0.06, deco);
  for (const x of [VX0, 0, VX1]) bx('steel', x - 0.08, x + 0.08, TOP - 0.45, TOP - 0.02, VZ0, VZ1, deco);
  for (let z = VZ0; z < VZ1 - 0.1; z += 4) for (const [x0, x1] of [[VX0, 0], [0, VX1]]) for (const e of [-1, 1])
    K.box('steelLt', (x0 + x1) / 2, TOP - 0.34, z + 2, Math.hypot(x1 - x0, 4), 0.025, 0.025, { ry: e * Math.atan2(4, x1 - x0), solid: false });
  bx('paint', VX0 - 0.1, VX1 + 0.1, C3, TOP, VZ0 - 0.1, VZ0, deco);
  bx('paint', VX0 - 0.1, VX1 + 0.1, C3, TOP, VZ1, VZ1 + 0.1, deco);
  bx('paint', VX0 - 0.1, VX0, C3, TOP, VZ0, VZ1, deco);
  bx('paint', VX1, VX1 + 0.1, C3, TOP, VZ0, VZ1, deco);

  // ================================================================= EXTERIOR WALLS
  const WIN1 = { w: 1.8, pier: 1.2, sill: 0.9, head: 3.5 };
  const WIN2 = { w: 1.8, pier: 1.2, sill: 0.8, head: 3.3 };
  const H1 = F2, H2 = F3 - F2, H3 = TOP - F3;
  // F1
  ext(-29, -43.2, 28.3, -43.2, 0, H1, WIN1, { m: 'brick', tile: 1.2 });
  ext(28.3, -43.2, 28.3, -10.7, 0, H1, WIN1, { doors: [{ a: 28.5, b: 30.9 }] });
  ext(28.3, -10.7, 24.4, -10.7, 0, H1, null);
  ext(24.4, -10.7, 24.4, 13.1, 0, H1, { w: 2.4, pier: 1.0, sill: 2.75, head: 3.75 }, { m: 'paint' });
  ext(24.4, 13.1, 28, 13.1, 0, H1, { w: 2.4, pier: 0.5, sill: 0.4, head: 3.4 });
  ext(28, 13.1, 28, 38.5, 0, H1, { w: 2.2, pier: 0.8, sill: 0.45, head: 3.6 }, { doors: [{ a: 15.7, b: 18.1 }], m: 'brick', tile: 1.2 });
  ext(28, 38.5, 8, 38.5, 0, H1, { w: 2.2, pier: 0.8, sill: 2.6, head: 3.6 }, { m: 'brick', tile: 1.2 });
  ext(8, 38.5, -7.2, 38.5, 0, H1, null);
  ext(-20.5, -15.7, -26.3, -15.7, 0, H1, null);
  ext(-26.3, -15.7, -26.3, -21.9, 0, H1, null);
  ext(-26.3, -21.9, -29, -21.9, 0, H1, null);
  ext(-29, -21.9, -29, -43.2, 0, H1, WIN1, { m: 'brick', tile: 1.2 });
  // West curtain wall of the open study, behind the arcade (closed glass entrance doors at the two entries)
  {
    const x = -20.5, z0 = -15.7, z1 = 17.4;
    K.wall('glass', x, z0, x, z1, { h: C1, t: 0.04 });
    bx('steel', x - 0.08, x + 0.08, C1 - 0.12, C1, z0, z1, deco);
    bx('steel', x - 0.08, x + 0.08, 0, 0.1, z0, z1, deco);
    for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / 22) bx('steel', x - 0.06, x + 0.06, 0, C1, z - 0.035, z + 0.035, deco);
    bx('steel', x - 0.05, x + 0.05, 2.9, 2.96, z0, z1, deco);
    for (const zc of [-12.5, 14.2]) {
      bx('steel', x - 0.1, x + 0.1, 2.35, 2.45, zc - 1.25, zc + 1.25, deco);
      bx('steel', x - 0.1, x + 0.1, 0, 2.45, zc - 0.04, zc + 0.04, deco);
      for (const dz of [-0.45, 0.45]) bx('steelLt', x + 0.08, x + 0.13, 1.0, 1.06, zc + dz - 0.32, zc + dz + 0.32, deco);
    }
    // arcade outside: brick piers + soffit
    for (let k = 0; k <= 6; k++) { const z = -15.2 + k * (31.9 / 6); bx('brick', -25.4, -24.6, 0, C1 + 0.4, z - 0.4, z + 0.4, { tile: 1.2 }); }
    bx('brick', -25.6, -25.0, C1 - 0.3, F2 - 0.05, -15.7, 17.4, { tile: 1.2, solid: false });
  }
  // F2
  ext(-29, -43.2, 28.3, -43.2, F2, H2, WIN2, { m: 'brick', tile: 1.2 });
  ext(28.3, -43.2, 28.3, -10.7, F2, H2, WIN2);
  ext(28.3, -10.7, 24.4, -10.7, F2, H2, null);
  ext(24.4, -10.7, 24.4, 13.1, F2, H2, { w: 2.4, pier: 0.9, sill: 0.6, head: 3.6 });
  ext(24.4, 13.1, 28, 13.1, F2, H2, null);
  ext(28, 13.1, 28, 38.5, F2, H2, WIN2);
  ext(28, 38.5, -7.2, 38.5, F2, H2, WIN2);
  ext(-7.2, 38.5, -10.9, 42.7, F2, H2, { w: 2.2, pier: 0.6, sill: 0.6, head: 3.4 });
  ext(-10.9, 42.7, -20.8, 43.1, F2, H2, { w: 2.2, pier: 0.6, sill: 0.6, head: 3.4 });
  ext(-20.8, 43.1, -24.3, 38.9, F2, H2, { w: 2.2, pier: 0.6, sill: 0.6, head: 3.4 });
  ext(-24.3, 38.9, -27.6, 38.2, F2, H2, null);
  ext(-27.6, 38.2, -28.6, 17.4, F2, H2, WIN2);
  ext(-25, 17.4, -25, -15.7, F2, TOP - F2, { w: 2.2, pier: 1.6, sill: 0.9, head: 7.3 }, { m: 'cream' }); // reading room: tall windows to the Bell Tower
  ext(-25, -15.7, -26.3, -15.7, F2, H2, null);
  ext(-26.3, -15.7, -26.3, -21.9, F2, H2, null);
  ext(-26.3, -21.9, -29, -21.9, F2, H2, null);
  ext(-29, -21.9, -29, -43.2, F2, H2, WIN2, { m: 'brick', tile: 1.2 });
  // F3 (central block)
  ext(24.4, -15.7, 24.4, 17.4, F3, H3, { w: 2.0, pier: 1.0, sill: 0.8, head: 3.3 });

  // ================================================================= ATRIUM: STAIRS, RAILS, COLUMNS
  {
    K.stairs('tread', SXC, A1, 0, 1, 3, 14, RA, RUN, 0, { solidBelow: true });
    bx('tread', SX0, SX1, F2 / 2 - 0.3, F2 / 2, A1e, A2, { walk: true, tile: 1 });
    K.stairs('tread', SXC, A2, 0, 1, 3, 14, RA, RUN, F2 / 2);
    bx('tread', SX0, SX1, F3 - (F3 - F2) / 2 - 0.3, F2 + 2, B1e, B2, { walk: true, tile: 1 });
    K.stairs('tread', SXC, B1, 0, 1, 3, 12, RB, RUN, F2);
    K.stairs('tread', SXC, B2, 0, 1, 3, 12, RB, RUN, F2 + 2);
    // side cladding of the solid lower flight, sloped soffits + stringers + glass rails on the rest
    const slope = (z0, z1, y0, y1, fn) => { const L = Math.hypot(z1 - z0, y1 - y0), rx = -Math.atan2(y1 - y0, z1 - z0); fn((z0 + z1) / 2, (y0 + y1) / 2, L, rx); };
    for (const [z0, z1, y0, y1] of [[A2, A2e, F2 / 2, F2], [B1, B1e, F2, F2 + 2], [B2, B2e, F2 + 2, F3]]) {
      slope(z0, z1, y0, y1, (zc, yc, L, rx) => K.box('steel', SXC, yc - 0.32, zc, 3, 0.08, L, { rx, solid: false }));
    }
    for (const [z0, z1, y0, y1] of [[A1, A1e, 0, F2 / 2], [A2, A2e, F2 / 2, F2], [B1, B1e, F2, F2 + 2], [B2, B2e, F2 + 2, F3]]) {
      for (const x of [SX0 + 0.03, SX1 - 0.03]) {
        slope(z0, z1, y0, y1, (zc, yc, L, rx) => {
          K.box('steel', x, yc - 0.12, zc, 0.08, 0.42, L, { rx, solid: false });
          K.box('frit', x, yc + 0.6, zc, 0.025, 0.95, L, { rx, solid: false, tile: 1.2 });
          K.box('steelLt', x, yc + 1.08, zc, 0.06, 0.05, L, { rx, solid: false });
        });
      }
    }
    // landings' glass rails
    for (const x of [SX0 + 0.03, SX1 - 0.03]) {
      bx('frit', x - 0.012, x + 0.012, F2 / 2 + 0.1, F2 / 2 + 1.05, A1e, A2, { solid: false, tile: 1.2 });
      bx('steelLt', x - 0.03, x + 0.03, F2 / 2 + 1.05, F2 / 2 + 1.1, A1e, A2, deco);
      bx('frit', x - 0.012, x + 0.012, F2 + 2.1, F2 + 3.05, B1e, B2, { solid: false, tile: 1.2 });
      bx('steelLt', x - 0.03, x + 0.03, F2 + 3.05, F2 + 3.1, B1e, B2, deco);
    }
    bx('steel', SX0, SX1, F2 / 2 - 0.3, F2 / 2 - 0.1, A1e, A2, deco);
    for (const z of [A1e + 0.3, A2 - 0.3]) for (const x of [SX0 + 0.2, SX1 - 0.2]) K.cyl('steel', x, F2 / 4, z, 0.07, 0.07, F2 / 2 - 0.3, { seg: 8 });
    // rail collision prisms (from 2.0 m on the upper flights so people can walk underneath)
    K.solid(SX0, (A1 + A1e) / 2, 0.12, A1e - A1, { y0: 0, y1: F2 / 2 + 1.1 });
    K.solid(SX1, (A1 + A1e) / 2, 0.12, A1e - A1, { y0: 0, y1: F2 / 2 + 1.1 });
    for (const x of [SX0, SX1]) {
      K.solid(x, (A1e + A2e) / 2, 0.12, A2e - A1e, { y0: 2.0, y1: F2 + 1.1 });
      K.solid(x, (B1 + VZ1) / 2, 0.12, VZ1 - B1, { y0: F2 - 0.3, y1: F3 + 1.1 });
    }
    // F2 / F3 void rails
    rail(VX0, VZ0, VX1, VZ0, F2); rail(VX1, VZ0, VX1, VZ1, F2); rail(VX0, VZ1, VX1, VZ1, F2);
    rail(SX1, A2e, SX1, B1, F2);
    rail(VX0, VZ0, VX1, VZ0, F3);
    rail(VX1, VZ0, VX1, BRZ0, F3); rail(VX1, BRZ1, VX1, VZ1, F3);
    rail(VX0, VZ0, VX0, BRZ0, F3); rail(VX0, BRZ1, VX0, B1, F3);
    rail(SX1, VZ1, VX1, VZ1, F3);
    rail(VX0, BRZ0, VX1, BRZ0, F3); rail(VX0, BRZ1, VX1, BRZ1, F3);
    // concrete columns
    for (const [x, z] of [[-5.0, -13.5], [5.0, -13.5], [5.0, -1.0], [5.0, 11.5], [-5.0, 11.5]]) col(x, z, 0, TOP);
    for (const z of [-7, 2, 11]) colSq(-13.7, z, 0, C1);
    for (const [x, z] of [[-10.5, -17.5], [7, -17.5]]) col(x, z, 0, C1);
  }

  // ================================================================= FLOOR 1
  // ---- interior partitions
  const WT = 0.2;
  K.wall('paint', -29, -25.5, -15, -25.5, { h: C1, t: WT });                                       // 1087 south (stair 3 side)
  K.wall('brick', -15, -25.5, 13, -25.5, { h: C1, t: 0.25, tile: 1.2, openings: [{ a: 1.5, b: 2.9 }, { a: 5.7, b: 7.1 }, { a: 24.5, b: 25.9 }] });
  K.wall('paint', -10.5, -43.2, -10.5, -25.5, { h: C1, t: WT });
  K.wall('paint', 13, -43.2, 13, -25.5, { h: C1, t: WT });
  K.wall('paint', 16, -43.2, 16, -17, { h: C1, t: WT, openings: [{ a: 2.5, b: 3.9 }, { a: 13.6, b: 15.0 }] });
  K.wall('paint', 16, -25.5, 28.3, -25.5, { h: C1, t: WT });
  K.wall('brick', 16, -17, 28.3, -17, { h: C1, t: 0.25, tile: 1.2 });
  K.wall('paint', -15, -25.5, -15, -15.7, { h: C1, t: WT });
  K.wall('paint', -20.5, -15.7, -15, -15.7, { h: C1, t: WT });
  openDoor(-15, -25.5, 13, -25.5, 1.5, 2.9, 0, '1087', -1);
  openDoor(-15, -25.5, 13, -25.5, 5.7, 7.1, 0, '1132', -1);
  openDoor(-15, -25.5, 13, -25.5, 24.5, 25.9, 0, null, -1);
  openDoor(16, -43.2, 16, -17, 2.5, 3.9, 0, null, -1);
  openDoor(16, -43.2, 16, -17, 13.6, 15.0, 0, '1121', -1);
  closedDoor(22, -17, 0, 0, 1.0, 'STAIR 1', { t: 0.25 });
  closedDoor(-15, -21, 0, PI / 2, 1.0, 'STAIR 3');
  // 1018
  K.wall('brick', 7, -10.7, 7, 13, { h: C1, t: 0.3, tile: 1.2, openings: [{ a: 0.6, b: 2.2 }, { a: 21.6, b: 23.2 }] });
  K.wall('paint', 7, -10.7, 24.4, -10.7, { h: C1, t: WT });
  K.wall('paint', 7, 13, 24.4, 13, { h: C1, t: WT });
  openDoor(7, -10.7, 7, 13, 0.6, 2.2, 0, '1018', -1, 0.3);
  openDoor(7, -10.7, 7, 13, 21.6, 23.2, 0, null, -1, 0.3);
  // south: theater, core, cafe
  K.wall('brick', -28.6, 17.4, -7, 17.4, { h: C1, t: 0.3, tile: 1.2 });
  K.wall('brick', -7, 17.4, -7, 38.5, { h: C1, t: 0.3, tile: 1.2 });
  K.wall('paint', -7, 22, 8, 22, { h: C1, t: 0.25 });
  K.wall('paint', 8, 22, 8, 38.5, { h: C1, t: 0.25 });
  for (const xd of [-16.5, -11.5]) {
    for (const e of [-0.5, 0.5]) closedDoor(xd + e, 17.4, 0, PI, 0.95, null, { t: 0.3, m: 'walnut' });
  }
  plate('1055', -14, 1.6, 17.23, PI);
  banner(3, -14, 3.3, 17.23, 0.55, PI);
  // elevator + restroom core
  for (const xe of [-1.3, 1.6]) {
    bx('stainDoor', xe - 0.6, xe + 0.6, 0, 2.2, 21.84, 21.87, deco);
    bx('steel', xe - 0.75, xe + 0.75, 2.2, 2.4, 21.82, 21.87, deco);
    bx('steel', xe - 0.005, xe + 0.005, 0, 2.2, 21.82, 21.84, deco);
  }
  plate('ELEVATOR', 0.15, 1.6, 21.85, PI, 0.15);
  closedDoor(-5.2, 22, 0, PI, 1.0, 'WOMEN', { t: 0.25 });
  closedDoor(4.6, 22, 0, PI, 1.0, 'MEN', { t: 0.25 });
  closedDoor(6.8, 22, 0, PI, 0.9, null, { t: 0.25 });
  plate('ALL GENDER', 6.9, 2.45, 21.85, PI, 0.12);
  // elevator lobbies (levels 1 and 2): blackened-steel panels, directory, wood-slat ceiling with downlights
  for (const [y0, cy] of [[0, C1], [F2, C2]]) {
    bx('blackSteel', -2.75, 3.4, y0, cy, 21.872, 21.9, { solid: false, tile: 1.5 });
    card('directory', 0.15, y0 + 1.45, 21.855, 0.6, 0.8, PI);
    K.ceiling('slats', rect(-7, 17.6, 7.6, 21.9), cy - 0.14, { tile: 1.6 });
    for (let x = -6; x <= 6.5; x += 2.4) for (const z of [18.8, 20.8]) K.cyl('lamp', x, cy - 0.155, z, 0.09, 0.09, 0.02, { seg: 10, solid: false });
    for (const xe of [-1.3, 1.6]) { bx('steelLt', xe + 0.74, xe + 0.86, y0 + 0.9, y0 + 1.3, 21.84, 21.87, deco); }
  }
  // drinking fountain / bottle filler
  bx('steelLt', -3.6, -2.8, 0.7, 1.1, 21.6, 21.87); bx('steelLt', -3.5, -2.9, 1.1, 1.9, 21.75, 21.87, deco);

  // ---- open study (library space) behind the west glass
  {
    const tables = [[-16.5, -9.8], [-10.5, -11.5], [-17, -5.6], [-10.2, -4.5], [-17.2, -1], [-10.5, 2.3], [-17, 4.5], [-10.4, 7.5], [-17, 9.8], [-10.4, 11.6]];
    tables.forEach(([x, z], i) => {
      if (i === 1 || i === 5 || i === 7) carrel(x, 0, z, 0.7);
      else if (i % 3 === 0) roundTable(x, 0, z, 0.95, 6, 0.72, { seg: 6, m: 'chairTeal', a0: 0 });
      else rectTable(x, 0, z, 2.4, 1.2, (i % 2 ? 0.25 : -0.2), 3, 0.65, { m: i % 2 ? 'chairGold' : 'chairBlk' });
    });
    // high-top counter along the glass with stools
    for (const [z0, z1] of [[-15, -14.2], [-8.8, -2.8], [1.6, 8.6]]) {
      bx('oak', -20.1, -19.5, 1.0, 1.05, z0, z1, { tile: 1.2 });
      bx('steel', -20.0, -19.8, 0, 1.0, z0 + 0.1, z0 + 0.2); bx('steel', -20.0, -19.8, 0, 1.0, z1 - 0.2, z1 - 0.1);
      for (let z = z0 + 0.4; z < z1 - 0.2; z += 0.75) { stool(-19.1, 0, z); if (R() < 0.6 && P(-19.1, 0.79, z, -PI / 2, { pose: 'sit' })) laptop(-19.8, 1.05, z, -PI / 2); }
    }
    booth(-8.45, 0, 2.6, 0, 0.75); booth(-8.45, 0, 10.0, 0, 0.75);
    pod(-13.6, 0, -1.9, 0.5, 0.6); pod(-13.7, 0, 7.9, 1.6, 0.6);
    mobileBoard(-13.6, 0, -9.3, 0.2); mobileBoard(-13.8, 0, 5, -0.3); mobileBoard(-8.4, 0, -8.1, PI / 2);
    for (const [x, z] of [[-8.3, 15.8], [-19.6, 16.3]]) plant(x, 0, z, 1.1);
    lounge(-12.5, 0, 15.6, PI, 'fabricGold'); lounge(-14, 0, 15.6, PI, 'fabric'); lounge(-15.5, 0, 15.6, PI, 'fabricGold');
  }

  // ---- west entrance: blackened-steel display wall (gauge board in a case, boiler hatch and wheels, plant crew)
  {
    const zf = -15.59;
    bx('blackSteel', -20.4, -15.05, 0, C1, zf - 0.02, zf, { solid: false, tile: 1.5 });
    quad('gauges', -18.55, 1.85, zf + 0.04, 1.35, 1.8, 0);
    bx('steel', -19.32, -19.25, 0.9, 2.8, zf, zf + 0.26, deco); bx('steel', -17.85, -17.78, 0.9, 2.8, zf, zf + 0.26, deco);
    bx('steel', -19.32, -17.78, 0.82, 0.92, zf, zf + 0.28, deco); bx('steel', -19.32, -17.78, 2.78, 2.86, zf, zf + 0.28, deco);
    bx('glass', -19.25, -17.85, 0.92, 2.78, zf + 0.24, zf + 0.25, deco);
    bx('lamp', -19.1, -18.0, 2.75, 2.77, zf + 0.06, zf + 0.18, deco);
    K.solid(-18.55, zf + 0.14, 1.56, 0.3, { y0: 0, y1: 2.9 });
    card('placard', -19.85, 1.6, zf + 0.012, 0.48, 0.6, 0); card('placard', -17.4, 1.6, zf + 0.012, 0.42, 0.52, 0);
    hatch(-16.45, 0, zf - 0.01, 0);
    quad('crew', -15.4, 1.85, zf + 0.012, 0.6, 0.45, 0);
    banner(7, -17.7, 3.35, zf + 0.02, 0.32, 0);
    for (const x of [-19.4, -17.6, -15.8]) K.cyl('lamp', x, C1 - 0.02, -15.0, 0.08, 0.08, 0.02, { seg: 10, solid: false });
    // bulkhead with slot diffusers over the column line, beams across the study floor, and the hanging wayfinding sign
    bx('paint', -14.05, -13.35, C1 - 0.42, C1 + 0.01, -15.5, 17.2, deco);
    for (let z = -14; z < 16.5; z += 2.6) for (const x of [-14.06, -13.34]) bx('steel', x - 0.006, x + 0.006, C1 - 0.3, C1 - 0.22, z, z + 1.5, deco);
    for (const z of [-7, 2, 11]) bx('paint', -20.4, -7.2, C1 - 0.3, C1 + 0.01, z - 0.24, z + 0.24, deco);
    for (const [x, z] of [[-17, -13.5], [-11, -3], [-17, 6], [-10, 13.5]]) bx('steelLt', x - 0.6, x + 0.6, C1 - 0.03, C1 - 0.005, z - 0.09, z + 0.09, deco);
    bx('steel', -14.05, -13.99, 2.93, 3.67, -13.9, -10.9, deco);
    card('way', -14.11, 3.3, -12.4, 2.9, 0.725, -PI / 2); card('way', -13.98, 3.3, -12.4, 2.9, 0.725, PI / 2);
    for (const z of [-13.6, -11.2]) K.cyl('steel', -14.02, 3.8, z, 0.01, 0.01, 0.3, { seg: 4, solid: false });
    // directory and screen on the information area side
    card('directory', -14.88, 1.75, -19.4, 0.9, 1.2, PI / 2); screen(-14.87, 2.0, -23.0, 1.8, PI / 2, 3);
  }

  // ---- atrium (F1): name wall on 1018's brick front, historic power-plant display, seating under stair B
  {
    // sepia campus aerial and plant crew under the building's name, on 1018's brick front
    card('wilmeth', 6.82, 3.66, 0.2, 8.2, 1.03, -PI / 2);
    quad('aerial', 6.82, 2.0, -1.0, 6.0, 2.25, -PI / 2);
    quad('crew', 6.82, 2.0, 4.0, 3.0, 2.25, -PI / 2);
    card('directory', 6.82, 1.6, 6.5, 0.9, 1.2, -PI / 2);
    for (const z of [-1.0, 4.0]) bx('lamp', 6.55, 6.75, 3.12, 3.15, z - 1.2, z + 1.2, deco);
    hatch(6.84, 0, -6.3, -PI / 2); hatch(6.84, 0, 8.6, -PI / 2);
    hatch(11.0, 0, 13.11, 0); hatch(14.0, 0, -10.81, PI);
    // salvaged machinery from the 1924 plant on a platform with a stainless guard rail
    {
      bx('concrete', -4.35, -1.75, 0, 0.22, 2.6, 5.5, { solid: false });
      bx('grate', -4.42, -4.36, 0.22, 2.45, 2.6, 5.5, { solid: false, tile: 0.8 });
      for (const z of [2.6, 4.05, 5.5]) bx('steel', -4.46, -4.32, 0, 2.55, z - 0.06, z + 0.06, deco);
      K.cyl('turbine', -3.25, 0.82, 3.9, 0.42, 0.42, 1.5, { rx: PI / 2, seg: 18, solid: false });
      for (const z of [3.15, 3.55, 4.25, 4.65]) K.cyl('steelLt', -3.25, 0.82, z, 0.5, 0.5, 0.09, { rx: PI / 2, seg: 18, solid: false });
      K.cyl('steel', -3.25, 0.82, 4.95, 0.22, 0.22, 0.55, { rx: PI / 2, seg: 12, solid: false });
      K.cyl('turbine', -3.25, 0.82, 2.95, 0.3, 0.42, 0.4, { rx: PI / 2, seg: 18, solid: false });
      for (const z of [3.3, 4.5]) bx('steel', -3.6, -2.9, 0.22, 0.5, z - 0.12, z + 0.12, deco);
      for (const [z, h, m] of [[3.35, 1.95, 'redAcc'], [4.0, 1.6, 'brass'], [4.6, 2.2, 'steelLt']]) {
        K.cyl(m, -3.25, (1.1 + h) / 2, z, 0.055, 0.055, h - 1.1, { seg: 8, solid: false });
        K.cyl(m, -2.95, h, z, 0.055, 0.055, 0.6, { rz: PI / 2, seg: 8, solid: false });
        wheel(-2.62, h, z, 0.15, 'redAcc', PI / 2);
      }
      for (const [y, z] of [[1.55, 3.7], [1.4, 4.35]]) { K.cyl('brass', -2.85, y, z, 0.12, 0.12, 0.07, { rz: PI / 2, seg: 16, solid: false }); K.cyl('cup', -2.81, y, z, 0.095, 0.095, 0.01, { rz: PI / 2, seg: 16, solid: false }); }
      for (const z of [2.66, 3.6, 4.5, 5.44]) K.cyl('steelLt', -1.8, 0.72, z, 0.025, 0.025, 1.0, { seg: 8, solid: false });
      for (const x of [-4.2, -3.0]) for (const z of [2.66, 5.44]) K.cyl('steelLt', x, 0.72, z, 0.025, 0.025, 1.0, { seg: 8, solid: false });
      bx('steelLt', -1.84, -1.76, 1.2, 1.26, 2.62, 5.48, deco); for (const z of [2.66, 5.44]) bx('steelLt', -4.3, -1.8, 1.2, 1.26, z - 0.04, z + 0.04, deco);
      K.solid(-3.05, 4.05, 2.7, 2.95, { y0: 0, y1: 1.3 });
      card('placard', -1.74, 0.9, 4.05, 0.34, 0.42, PI / 2);
      banner(7, -1.74, 0.13, 4.05, 0.13, PI / 2);
    }
    for (const z of [6.5, 8.5]) { bx('oak', -4.2, -1.8, 0.42, 0.47, z - 0.3, z + 0.3); bx('steel', -4.1, -1.9, 0, 0.42, z - 0.25, z + 0.25, deco); }
    P(-2.4, 0.47, 6.5, PI / 2, { pose: 'sit', phone: 0.8 }); P(-3.5, 0.47, 8.5, -PI / 2, { pose: 'sit' });
    // movable cafe tables in the atrium floor under the void
    roundTable(2.6, 0, -8.5, 0.55, 3, 0.7, { m: 'chairGold' });
    roundTable(2.6, 0, -4.2, 0.55, 3, 0.6, { m: 'chairGold' });
    roundTable(2.4, 0, 6.2, 0.55, 3, 0.7, { m: 'chairTeal' });
    plant(4.1, 0, -10.5, 1.2); plant(4.1, 0, 9.6, 1.2);
    // info desk + computer area (north band)
    {
      const at = (m, geo, x, y, z, o) => K.add(m, geo, new THREE.Matrix4().makeTranslation(x, y, z), o);
      const A0 = -PI * 0.72, AL = PI * 1.44;
      at('brick', new THREE.CylinderGeometry(2.0, 2.0, 1.02, 40, 1, true, A0, AL), -0.5, 0.51, -21.2, { tile: 1.2 });
      at('counter', new THREE.CylinderGeometry(2.14, 2.14, 0.09, 40, 1, true, A0, AL), -0.5, 1.065, -21.2);
      at('counter', new THREE.RingGeometry(1.55, 2.14, 40, 1, A0 - PI / 2, AL).rotateX(-PI / 2), -0.5, 1.11, -21.2);
      at('grate', new THREE.CylinderGeometry(2.025, 2.025, 0.6, 24, 1, true, -0.62, 1.24), -0.5, 0.47, -21.2, { tile: 0.7 });
      at('steel', new THREE.RingGeometry(2.14, 2.28, 40, 1, A0 - PI / 2, AL).rotateX(-PI / 2), -0.5, FL + 0.006, -21.2);
      for (const a of [-2.2, -1.45, -0.68, 0.68, 1.45, 2.2]) K.box('steel', -0.5 + Math.sin(a) * 2.04, 0.53, -21.2 + Math.cos(a) * 2.04, 0.12, 1.05, 0.06, { ry: a, solid: false });
      K.solidCircle(-0.5, -21.2, 2.1, 0, 1.1);
    }
    P(-1.0, 0, -21.6, 0, { phone: 0 }); P(0.3, 0, -21.4, -0.3, { phone: 0 });
    for (const x of [-1.2, 0.2]) { bx('screenOff', x - 0.25, x + 0.25, 1.14, 1.5, -19.7, -19.67, deco); bx('steel', x - 0.03, x + 0.03, 1.11, 1.16, -19.72, -19.66, deco); }
    P(-0.8, 0, -18.9, PI); P(0.1, 0, -18.6, PI + 0.4);
    banner(6, -0.5, 3.3, -25.36, 0.45, 0);
    banner(1, -0.5, 2.6, -25.36, 0.36, 0);
    card('tom', -5.3, 1.8, -25.36, 0.72, 0.9, 0); card('harvey', -4.4, 1.8, -25.36, 0.72, 0.9, 0);
    // computer workstations
    for (let r = 0; r < 2; r++) {
      const z = -23.4 + r * 3.1;
      bx('laminate', 5.5, 14.5, 0.72, 0.76, z - 0.4, z + 0.4, { tile: 1.2 });
      bx('frost', 5.5, 14.5, 0.76, 1.15, z - 0.01, z + 0.01, deco);
      for (let k = 0; k < 6; k++) {
        const x = 6.3 + k * 1.45;
        for (const sd of [-1, 1]) {
          if (r === 0 && sd < 0) continue;
          bx('screenOff', x - 0.28, x + 0.28, 0.85, 1.2, z - sd * 0.15 - 0.02, z - sd * 0.15 + 0.02, deco);
          quad('lapScr', x, 1.03, z - sd * 0.15 + sd * 0.025, 0.5, 0.29, sd > 0 ? 0 : PI);
          chair(x, 0, z + sd * 0.75, sd > 0 ? PI : 0);
          if (R() < 0.6) sitP(x, 0, z + sd * 0.75, sd > 0 ? PI : 0);
        }
      }
    }
    // lounge west of the info desk
    for (const [x, z, ry] of [[-13.5, -24, 0], [-11.8, -24, 0], [-10.1, -24, 0], [-13.5, -19, PI], [-11.8, -19, PI]]) lounge(x, 0, z, ry, R() < 0.5 ? 'fabricGold' : 'fabric', 0.6);
    bx('oak', -13.8, -10.6, 0.38, 0.42, -22.2, -20.8);
    // standing groups / chatting in the atrium
    const groups = [[-1.5, -16.4], [11, -15.6], [-8.0, -1.0], [2.6, 1.5], [-8.2, 5.5], [2.6, 13.6], [16.5, 14.6], [20, -15.9]];
    for (const [gx, gz] of groups) {
      const n = 2 + Math.floor(R() * 3);
      for (let k = 0; k < n; k++) { const a = (k / n) * 2 * PI + R(); const x = gx + Math.sin(a) * 0.65, z = gz + Math.cos(a) * 0.65; P(x, 0, z, face(x, z, gx, gz), { pack: 0.5, phone: 0.15 }); }
    }
    // walkers: west doors -> east doors, to the cafe, up from the info desk, theater
    const routes = [
      [[-18, -12.5], [-7, -14.6], [6, -14.6], [26, -13.6]],
      [[-18, 14.2], [-6, 14.6], [8, 15.6], [11.9, 18], [11.9, 31], [13.5, 33.3]],
      [[-6.2, -17], [-6.2, 12], [-1, 15.5], [6, 16], [6, -15.4]],
      [[25.5, -13.5], [7, -14.2], [-6.5, -14], [-6.5, 15.5], [-14, 16.6]],
      [[12, 16], [12, 30], [18, 32], [24, 30], [20, 16]],
      [[0.5, -17.5], [0.5, 10], [-2, 16]],
    ];
    for (const r of routes) { W(r, { pingpong: true, pack: 0.6 }); W(r, { pingpong: true, pack: 0.6, offset: 30 }); }
  }

  // ---- classroom 1018 (BoilerUp, 180 seats): curved rows of wedge tables facing the front (west) wall
  function curvedRoom(fx, fz, dir, radii, span, occ, bounds, y = 0) {
    for (const Rr of radii) {
      const sp = Math.min(span, 1.25);
      // curved half-wall with a cap behind each tier, open at the centre aisle and the ends
      const Rw = Rr + 1.06, ns = Math.max(4, Math.round((Rw * 2 * sp) / 0.9));
      if (Rr < radii[radii.length - 1]) for (let k = 0; k < ns; k++) {
        const a = dir - sp + ((k + 0.5) * 2 * sp) / ns, wx = fx + Math.sin(a) * Rw, wz = fz + Math.cos(a) * Rw, len = (Rw * 2 * sp) / ns + 0.02;
        if (Math.abs(a - dir) * Rw < 0.95 || wx < bounds[0] - 0.3 || wx > bounds[1] + 0.3 || wz < bounds[2] - 0.3 || wz > bounds[3] + 0.3) continue;
        K.box('cream', wx, y + 0.39, wz, len, 0.78, 0.09, { ry: a, solid: false }); K.box('counter', wx, y + 0.8, wz, len, 0.05, 0.14, { ry: a, solid: false });
        K.solid(wx, wz, len, 0.12, { ry: a, y0: y, y1: y + 0.82 });
      }
      const n = Math.max(2, Math.floor((Rr * 2 * sp) / 1.85));
      for (let k = 0; k < n; k++) {
        const a = dir - sp + ((k + 0.5) * 2 * sp) / n;
        const tx = fx + Math.sin(a) * Rr, tz = fz + Math.cos(a) * Rr;
        if (tx < bounds[0] || tx > bounds[1] || tz < bounds[2] || tz > bounds[3]) continue;
        const ry = a; // table long axis tangent to the arc
        K.box('laminate', tx, y + 0.72, tz, 1.75, 0.04, 0.6, { ry, solid: false });
        K.box('steel', tx, y + 0.36, tz + 0, 1.6, 0.7, 0.04, { ry, solid: false });
        K.solid(tx, tz, 1.75, 0.6, { ry, y0: y, y1: y + 0.75 });
        for (const o of [-0.55, 0, 0.55]) {
          const cx = tx + Math.cos(a) * o + Math.sin(a) * 0.62, cz = tz - Math.sin(a) * o + Math.cos(a) * 0.62;
          student(cx, y, cz, face(cx, cz, fx, fz), occ, { desk: 0.55 });
        }
      }
    }
  }
  curvedRoom(7.6, 1.15, PI / 2, [4.2, 6.6, 9.0, 11.4, 13.8], 1.15, 0.3, [8.3, 23.6, -10.0, 12.3]);
  bx('cream', 7.16, 7.19, 0, C1, -8.4, 10.8, deco);
  for (const z of [-3.5, 1.15, 5.8]) { screen(7.25, 2.95, z, 3.6, PI / 2, z === 1.15 ? 1 : 0); wboard(7.25, 1.05, z, 3.9, PI / 2); }
  // the teal back wall with its pinboard panels and colour tabs
  bx('teal', 24.22, 24.25, 0, 2.72, -10.55, 12.85, deco);
  for (let k = 0; k < 5; k++) { const z = -8.4 + k * 4.5; bx('cream', 24.19, 24.22, 0.75, 2.25, z - 1.4, z + 1.4, deco); bx(k % 2 ? 'orange' : 'green', 24.17, 24.19, k % 3 ? 1.6 : 0.75, k % 3 ? 2.25 : 1.4, z + 1.16, z + 1.4, deco); }
  for (const x of [12.2, 17, 21.6]) bx('concrete', x - 0.2, x + 0.2, C1 - 0.24, C1 + 0.01, -10.55, 12.85, { solid: false, tile: 2.4 });
  for (const z of [-3.5, 1.15, 5.8]) { bx('steel', 10.77, 10.83, 3.62, C1, z - 0.03, z + 0.03, deco); bx('laminate', 10.55, 11.05, 3.42, 3.62, z - 0.2, z + 0.2, deco); bx('screenOff', 10.53, 10.55, 3.47, 3.57, z - 0.06, z + 0.06, deco); }
  bx('walnut', 8.5, 9.1, 0, 1.05, 0.6, 1.4); bx('laptop', 8.6, 9.0, 1.05, 1.07, 0.8, 1.1, deco);
  P(9.6, 0, 2.4, -PI / 2 + 0.3, { phone: 0 });
  troffers(7.2, -10.6, 24.3, 12.9, C1);
  for (const z of [-9.5, 11.8]) for (const x of [12, 18]) screen(x, 2.7, z === -9.5 ? -10.58 : 12.88, 1.4, z === -9.5 ? 0 : PI, 0);

  // ---- classroom 1132 (BoilerUp, curved rows facing the south wall)
  curvedRoom(1.25, -26.4, PI, [4.0, 6.4, 8.8, 11.2, 13.6], 1.2, 0.15, [-9.8, 12.4, -42.5, -27.6]);
  bx('teal', -10.3, 12.8, 0, C1, -25.75, -25.7, deco);
  screen(-4.5, 2.6, -25.78, 3.2, PI, 2); screen(7.0, 2.6, -25.78, 3.2, PI, 2);
  troffers(-10.4, -43.1, 12.9, -25.6, C1);

  // ---- classroom 1087 (SCALE-UP, 9-seat round tables)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) roundTable(-25.2 + i * 6.0, 0, -39.2 + j * 5.2, 1.05, 9, 0.25, { m: 'chairBlk' });
  for (const [x, z, ry] of [[-28.75, -36, PI / 2], [-28.75, -30, PI / 2], [-10.75, -36, -PI / 2], [-10.75, -30, -PI / 2]]) screen(x, 2.1, z, 1.5, ry, 3);
  screen(-19.75, 2.6, -42.95, 3.0, 0, 3); bx('teal', -28.9, -10.6, 0, C1, -43.0, -42.98, deco);
  P(-19.8, 0, -33.2, PI, { phone: 0 });
  troffers(-28.9, -43.1, -10.6, -25.6, C1);

  // ---- classroom 1121 (SCALE-UP high-tech, 8 flat panels) – some groups working
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) roundTable(19.4 + i * 5.6, 0, -40 + j * 5.0, 0.95, 9, 0.18);
  for (let k = 0; k < 4; k++) { screen(16.15, 2.0, -40.5 + k * 4.5, 1.3, PI / 2, 1); screen(28.05, 2.0, -40.5 + k * 4.5, 1.3, -PI / 2, 1); }
  troffers(16.1, -43.1, 28.2, -25.6, C1);
  // corridor 1132|1121
  strips(13, -43.2, 16, -25.5, C1, 3, false);

  // ---- Centennial Station cafe (SE corner)
  {
    // L-shaped service counter: front along z = 34.8, return along x = 11
    bx('counter', 11, 26.6, 0, 1.0, 34.4, 35.1); bx('laminate', 10.9, 26.7, 1.0, 1.05, 34.3, 35.2);
    bx('counter', 10.4, 11.1, 0, 1.0, 24.5, 35.1); bx('laminate', 10.3, 11.2, 1.0, 1.05, 24.4, 35.2);
    bx('walnut', 11, 26.6, 0.1, 0.95, 34.36, 34.4, deco);
    // pastry case
    bx('glass', 18, 21.5, 1.05, 1.45, 34.35, 35.0, deco); bx('steelLt', 18, 21.5, 1.45, 1.48, 34.35, 35.0, deco);
    for (let k = 0; k < 6; k++) bx('pastry', 18.3 + k * 0.52, 18.6 + k * 0.52, 1.1, 1.18, 34.6, 34.85, deco);
    // registers
    for (const x of [14, 16]) { bx('screenOff', x - 0.2, x + 0.2, 1.05, 1.35, 34.9, 34.95, deco); }
    // back counter with espresso machines + menu boards
    bx('counter', 9, 27.6, 0, 0.92, 37.5, 38.3); bx('laminate', 9, 27.6, 0.92, 0.96, 37.45, 38.3);
    for (const x of [13, 15.2, 23]) { bx('steelLt', x - 0.5, x + 0.5, 0.96, 1.5, 37.7, 38.2, deco); bx('steel', x - 0.45, x + 0.45, 1.25, 1.3, 37.55, 37.7, deco); }
    bx('steelLt', 25, 26.8, 0, 1.9, 37.4, 38.3); // fridge
    bx('glass', 25.05, 26.75, 0.1, 1.85, 37.38, 37.4, deco);
    quad('menu', 18, 2.95, 38.32, 7.5, 2.8, PI);
    banner(2, 18, 3.95, 33.93, 0.5, PI);
    bx('steel', 14, 22, 3.65, 4.25, 33.95, 34.05, { solid: false });
    bx('blackSteel', 9, 27.6, 0.96, C1, 38.33, 38.35, { solid: false, tile: 1.5 });
    for (const x of [13.6, 18, 22.4]) { K.cyl('steel', x, 3.6, 34.7, 0.008, 0.008, 1.3, { seg: 4, solid: false }); K.cyl('steel', x, 2.9, 34.7, 0.06, 0.2, 0.18, { seg: 14, solid: false }); K.cyl('lampWarm', x, 2.805, 34.7, 0.17, 0.17, 0.015, { seg: 14, solid: false }); }
    for (let x = 11.6; x < 17.4; x += 0.42) K.cyl('cup', x, 1.11, 34.55, 0.045, 0.035, 0.12, { seg: 8, solid: false });
    for (let k = 0; k < 14; k++) bx(k % 3 ? 'cherry' : 'chairGold', 22.2 + k * 0.28, 22.42 + k * 0.28, 1.05, 1.19, 34.45, 34.65, deco);
    // staff
    P(14, 0, 35.9, PI, { phone: 0, top: '#1c1c1c' }); P(16, 0, 35.9, PI, { phone: 0, top: '#1c1c1c' }); P(13.3, 0, 37.0, PI, { phone: 0, top: '#1c1c1c' }); P(22.8, 0, 37.0, 0.2, { phone: 0, top: '#1c1c1c' });
    // queue
    for (let k = 0; k < 7; k++) P(14.5 + (k % 2) * 0.2, 0, 33.6 - k * 0.8, PI, { pack: 0.6, phone: 0.4 });
    P(20.5, 0, 33.7, PI + 0.3); P(21.4, 0, 33.6, PI - 0.4);
    // seating
    const ct = [[13.5, 19.5, 4], [17, 19.5, 4], [20.5, 19.5, 2], [24.5, 19.5, 4], [13.5, 23.5, 4], [17, 23.5, 2], [21, 23.8, 4], [13.5, 28, 2], [17, 28, 4], [21, 28.2, 2]];
    for (const [x, z, n] of ct) {
      roundTable(x, 0, z, n === 2 ? 0.4 : 0.55, n, 0.5, { top: 'oak', m: 'chairBlk', a0: PI / 4 });
      if (R() < 0.6) K.cyl('cup', x + 0.15, 0.81, z - 0.1, 0.04, 0.035, 0.12, { seg: 8, solid: false });
    }
    // window bar along the east glass
    bx('oak', 27.2, 27.75, 1.0, 1.05, 18, 28.5, { tile: 1.2 });
    for (let z = 18.5; z < 28.3; z += 0.8) { stool(26.8, 0, z); if (R() < 0.55 && P(26.8, 0.79, z, PI / 2, { pose: 'sit' })) laptop(27.45, 1.05, z, PI / 2); }
    plant(27.4, 0, 33.6, 1.0); plant(9.2, 0, 18.3, 1.0);
    strips(8, 17.4, 28, 34, C1, 3.2);
  }
  // atrium / corridor linear lights
  strips(VX1, -17, 7, VZ1, C1, 3, false);
  strips(-20.5, -15.7, -7, 17.4, C1, 3.5);
  strips(-15, -25.5, 16, -17, C1, 2.8);
  strips(7, -17, 28.3, -10.7, C1, 2.5);
  strips(-7, 13, 24.4, 17.4, C1, 2.2);
  strips(-7, 17.4, 8, 22, C1, 2.2);

  // ---- writing walls and reproduced photographs around the level-1 rooms
  for (const z of [-40.3, -34.6, -28.8]) { wboard(-10.39, 1.55, z, 4.2, PI / 2); wboard(12.89, 1.55, z, 4.2, -PI / 2); }
  for (const x of [-24.5, -19.6]) wboard(x, 1.55, -25.61, 4.0, PI);
  for (const z of [-40.6, -33]) wboard(-28.84, 1.55, z, 3.2, PI / 2);
  photo(-10.62, 2.2, -36.6, -PI / 2, 2.6); photo(-10.62, 2.2, -30, -PI / 2, 1.8, 1);
  for (const x of [19, 25]) wboard(x, 1.55, -25.61, 3.8, PI);
  photo(-4.4, 2.9, -25.63, PI, 2.4); photo(7.0, 3.6, -43.02, 0, 1.6, 1);
  // corridor outside 1018: striped high-back seating under a frieze of plant photographs
  for (const [x, len] of [[10.2, 2.6], [18.1, 2.4], [21.4, 2.4]]) {
    K.box('boothFab', x, 0.23, -11.2, len, 0.42, 0.72, { tile: 0.9 }); K.box('boothFab', x, 0.9, -10.9, len, 0.96, 0.14, { solid: false, tile: 0.9 });
    for (const o of [-0.6, 0.6]) if (R() < 0.75) P(x + o, 0.45, -11.22, PI, { pose: 'sit', phone: 0.5 });
  }
  for (let k = 0; k < 6; k++) photo(8.9 + k * 2.75, 2.75, -10.81, PI, k % 2 ? 1.6 : 2.4, k % 2);
  wboard(15.9, 1.4, -10.82, 1.7, PI); screen(23.4, 1.8, -10.82, 1.3, PI, 3);
  for (const x of [18, 25.5]) photo(x, 2.1, -17.14, 0, 1.9, x > 20 ? 1 : 0);
  // cafe side wall
  for (const [z, k] of [[25, 0], [29.5, 1], [33.6, 0]]) photo(8.13, 2.3, z, PI / 2, k ? 1.7 : 2.8, k);

  // ================================================================= FLOOR 2 – LIBRARY OF ENGINEERING AND SCIENCE
  // ---- partitions
  K.wall('paint', -29, -25.5, -15, -25.5, { y0: F2, h: H2, t: WT });
  K.wall('paint', -15, -25.5, 16, -25.5, { y0: F2, h: H2, t: WT, openings: [{ a: 20.0, b: 21.4 }, { a: 26.2, b: 27.6 }, { a: 28.8, b: 30.2 }] });
  K.wall('paint', -10.5, -43.2, -10.5, -25.5, { y0: F2, h: H2, t: WT });
  K.wall('paint', 4.5, -43.2, 4.5, -25.5, { y0: F2, h: H2, t: WT });
  K.wall('paint', 13, -43.2, 13, -25.5, { y0: F2, h: H2, t: WT });
  K.wall('paint', 16, -43.2, 16, -17, { y0: F2, h: H2, t: WT });
  K.wall('paint', 16, -25.5, 28.3, -25.5, { y0: F2, h: H2, t: WT });
  K.wall('paint', 16, -34.4, 28.3, -34.4, { y0: F2, h: H2, t: WT });
  K.wall('brick', 16, -17, 28.3, -17, { y0: F2, h: H2, t: 0.25, tile: 1.2 });
  K.wall('paint', -15, -25.5, -15, -15.7, { y0: F2, h: H2, t: WT });
  openDoor(-15, -25.5, 16, -25.5, 20.0, 21.4, F2, '2124', -1);
  openDoor(-15, -25.5, 16, -25.5, 26.2, 27.6, F2, null, -1);
  openDoor(-15, -25.5, 16, -25.5, 28.8, 30.2, F2, null, -1);
  closedDoor(-5.5, -25.5, F2, 0, 1.0, null);
  plate('2088', -4.4, F2 + 1.55, -25.38, 0);
  closedDoor(22, -17, F2, 0, 1.0, 'STAIR 1', { t: 0.25 });
  closedDoor(13, -31, F2, PI / 2, 1.0, null); plate('2124', 13.13, F2 + 1.55, -32.1, PI / 2);
  closedDoor(16, -29, F2, -PI / 2, 1.0, '2127');
  closedDoor(16, -40, F2, -PI / 2, 1.0, '2121');
  strips(13, -43.2, 16, -25.5, C2, 3, false);

  // ---- service desk + group study rooms (north band)
  {
    bx('walnut', -4.2, 2.2, F2, F2 + 1.05, -23.3, -22.7); bx('laminate', -4.3, 2.3, F2 + 1.05, F2 + 1.1, -23.4, -22.6);
    bx('walnut', -4.2, -3.6, F2, F2 + 1.05, -25.3, -23.3); bx('walnut', 1.6, 2.2, F2, F2 + 0.75, -25.3, -23.3);
    for (const x of [-2.6, 0.4]) { bx('screenOff', x - 0.25, x + 0.25, F2 + 1.1, F2 + 1.45, -23.05, -23.0, deco); P(x, F2, -24.1, 0, { phone: 0 }); }
    P(-1.8, F2, -21.8, PI); P(-0.9, F2, -21.2, PI + 0.3, { pack: 0.8 }); P(1.2, F2, -21.6, PI - 0.2);
    banner(5, -1, F2 + 2.7, -25.37, 0.42, 0);
    banner(1, -1, F2 + 3.35, -25.37, 0.34, 0);
    // book return + printers
    bx('steelLt', 3.3, 4.1, F2, F2 + 1.0, -25.3, -24.7); bx('laminate', -8.5, -6.7, F2, F2 + 1.1, -25.3, -24.6);
    P(-7.6, F2, -24.0, PI);
    // group study rooms (glass fronts)
    const gsRoom = (x0, z0, x1, z1, frontAxis, label, occ) => {
      // front along x = x1 (frontAxis 'x') or z = z1 ('z')
      if (frontAxis === 'x') {
        glassWall(x1, z0, x1, z1, F2, H2 - 0.35, { doors: [{ a: (z1 - z0) - 1.3, b: (z1 - z0) - 0.3 }], band: true });
        plate(label, x1 + 0.05, F2 + 1.9, z0 + 0.9, PI / 2);
        rectTable((x0 + x1) / 2 - 0.2, F2, (z0 + z1) / 2, 2.4, 1.1, PI / 2, 3, occ, { m: 'chairBlk' });
        screen(x0 + 0.13, F2 + 1.6, (z0 + z1) / 2, 1.5, PI / 2, 1);
      } else {
        glassWall(x0, z1, x1, z1, F2, H2 - 0.35, { doors: [{ a: 0.4, b: 1.4 }], band: true });
        plate(label, x1 - 0.9, F2 + 1.9, z1 + 0.05, 0);
        rectTable((x0 + x1) / 2, F2, (z0 + z1) / 2 + 0.3, 2.4, 1.1, 0, 3, occ, { m: 'chairBlk' });
        screen((x0 + x1) / 2, F2 + 1.6, z0 + 0.13, 1.5, 0, 0);
      }
      troffers(x0, z0, x1, z1, C2, 2.4);
    };
    gsRoom(-15, -25.5, -10, -20.6, 'x', '2095', 0.7);
    gsRoom(-15, -20.6, -10, -15.7, 'x', '2097', 0.8);
    K.wall('paint', -15, -20.6, -10, -20.6, { y0: F2, h: H2, t: 0.12 });
    gsRoom(6, -25.5, 11, -19.5, 'z', '2133', 0.85);
    gsRoom(11, -25.5, 16, -19.5, 'z', '2135', 0.6);
    K.wall('paint', 11, -25.5, 11, -19.5, { y0: F2, h: H2, t: 0.12 });
    K.wall('paint', 6, -25.5, 6, -19.5, { y0: F2, h: H2, t: 0.12 });
    // lounge seating in the band
    for (const [x, z, ry] of [[-8, -19, PI / 2], [-8, -17.6, PI / 2], [3.4, -18.2, -PI / 2]]) lounge(x, F2, z, ry, 'fabricGold', 0.7);
    strips(-15, -25.5, 16, -15.7, C2, 2.5);
  }

  // ---- stacks + study tables (east of the atrium)
  {
    const rangeX0 = 8.6, rangeX1 = 15.8;
    for (let i = 0; i < 12; i++) {
      const z = -11.6 + i * 1.95;
      bx('books', rangeX0, rangeX1, F2, F2 + 2.3, z - 0.3, z + 0.3, { tile: 1.15 });
      for (const x of [rangeX0 - 0.06, rangeX1]) {
        bx('cherry', x, x + 0.06, F2, F2 + 2.42, z - 0.34, z + 0.34, { solid: false, tile: 1.2 });
        bx('steelLt', x - 0.004, x + 0.064, F2 + 1.86, F2 + 2.0, z - 0.344, z + 0.344, deco);
      }
      bx('steel', rangeX0, rangeX1, F2 + 2.3, F2 + 2.34, z - 0.32, z + 0.32, deco);
      for (let x = rangeX0 + 1.2; x < rangeX1 - 0.3; x += 1.2) bx('steel', x - 0.015, x + 0.015, F2, F2 + 2.3, z - 0.31, z + 0.31, deco);
      bx('steel', rangeX0, rangeX1, F2, F2 + 0.08, z - 0.31, z + 0.31, deco);
      if (i < 11 && R() < 0.5) { const x = rangeX0 + 1 + R() * 5; P(x, F2, z + 0.97, R() < 0.5 ? 0 : PI, { phone: 0.1 }); }
    }
    strips(rangeX0, -12.5, rangeX1, 10.5, C2, 1.95);
    // window study tables (perpendicular to the east windows) with task lamps
    for (let k = 0; k < 6; k++) rectTable(21.0, F2, -8.6 + k * 3.8, 2.6, 1.1, 0, 3, 0.5, { lamp: true, m: 'chairBlk' });
    // study desks with frosted panels between the void rail and the stacks
    for (let k = 0; k < 5; k++) carrel(7.55, F2, -9.9 + k * 4.55, 0.6, 1.7, 1.15);
    for (const z of [-9.5, -3.6, 2.3, 8.2]) colSq(18.35, z, F2, C2);
    // NE study zone above stair 1 hall
    for (let k = 0; k < 3; k++) rectTable(19.5 + k * 3.1, F2, -14, 2.4, 1.1, PI / 2, 2, 0.7, { lamp: true });
    for (let k = 0; k < 2; k++) roundTable(8.5 + k * 3.2, F2, -14.2, 0.6, 4, 0.7, { m: 'chairTeal' });
    troffers(16.5, -12.5, 24.3, 12.9, C2, 2.6);
    plant(23.6, F2, 12.3, 1.0); plant(23.6, F2, -16.3, 1.0);
  }
  // ---- south lounge (between the void and the elevator lobby)
  {
    for (const [x, z, ry, l] of [[-2.8, 13.1, 0, 2.2], [1.3, 13.1, 0, 2.2], [6.6, 15.9, PI, 2.2], [10.8, 15.9, PI, 2.2]]) {
      sofa(x, F2, z, ry, l, R() < 0.5 ? 'fabricGold' : 'boothFab');
      for (const o of [-0.55, 0.55]) if (R() < 0.7) P(x + Math.cos(ry) * o, F2 + 0.44, z - Math.sin(ry) * o, ry, { pose: 'sit', phone: 0.5 });
    }
    for (let k = 0; k < 3; k++) roundTable(15 + k * 3.2, F2, 14.4, 0.6, 4, 0.7, { m: 'chairTeal' });
    strips(VX0, VZ1, 24.4, 17.4, C2, 2.4);
    strips(-7.5, 17.4, 8, 22, C2, 2.2);
    // elevators + restrooms at F2
    K.wall('paint', -7.5, 22, 8, 22, { y0: F2, h: H2, t: 0.25 });
    for (const xe of [-1.3, 1.6]) { bx('stainDoor', xe - 0.6, xe + 0.6, F2, F2 + 2.2, 21.84, 21.87, deco); bx('steel', xe - 0.75, xe + 0.75, F2 + 2.2, F2 + 2.4, 21.82, 21.87, deco); bx('steel', xe - 0.005, xe + 0.005, F2, F2 + 2.2, 21.82, 21.84, deco); }
    plate('ELEVATOR', 0.15, F2 + 1.6, 21.85, PI, 0.15);
    closedDoor(-5.2, 22, F2, PI, 1.0, 'WOMEN', { t: 0.25 });
    closedDoor(4.6, 22, F2, PI, 1.0, 'MEN', { t: 0.25 });
    // library offices (closed) east of the lobby
    K.wall('paint', 8, 17.4, 28, 17.4, { y0: F2, h: H2, t: 0.2 });
    K.wall('paint', 8, 17.4, 8, 22, { y0: F2, h: H2, t: 0.2 });
    closedDoor(12, 17.4, F2, PI, 1.0, 'OFFICES');
    glassWall(14, 17.3, 20, 17.3, F2, 2.6, { m: 'frost' });
  }

  // ---- classroom 2124 (SCALE-UP, 54) and 2051 (6Round mobile)
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) roundTable(6.7 + i * 4.1, F2, -40.6 + j * 4.9, 0.95, 9, 0.3);
  for (let k = 0; k < 3; k++) { screen(4.65, F2 + 2.0, -40 + k * 5, 1.3, PI / 2, 2); screen(12.85, F2 + 2.0, -40 + k * 5, 1.3, -PI / 2, 2); }
  bx('teal', 4.6, 12.9, F2, C2, -43.0, -42.98, deco);
  for (const z of [-37.5, -32.5, -28]) { wboard(4.61, F2 + 1.5, z, 3.2, PI / 2); wboard(12.89, F2 + 1.5, z, 3.2, -PI / 2); }
  for (const x of [-22.5, -15.5]) wboard(x, F2 + 1.6, 17.57, 4.4, 0);
  photo(-10.3, F2 + 2.2, 17.56, 0, 2.6); for (const z of [28, 36]) photo(-7.63, F2 + 2.2, z, -PI / 2, 2.4);
  P(8.8, F2, -27.2, PI, { phone: 0 });
  troffers(4.6, -43.1, 12.9, -25.6, C2);
  // 2051
  K.wall('paint', -28.6, 17.4, -7.5, 17.4, { y0: F2, h: H2, t: 0.3 });
  K.wall('paint', -7.5, 17.4, -7.5, 38.5, { y0: F2, h: H2, t: 0.25, openings: [{ a: 1.2, b: 2.6 }] });
  openDoor(-7.5, 17.4, -7.5, 38.5, 1.2, 2.6, F2, '2051', 1, 0.25);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) roundTable(-24.5 + i * 6, F2, 21.5 + j * 4.4, 0.95, 6, 0.32, { seg: 6, a0: 0 });
  for (const z of [24, 32]) { screen(-7.75, F2 + 2.0, z, 1.5, -PI / 2, 3); screen(-28.0, F2 + 2.0, z, 1.5, PI / 2, 3); }
  P(-16, F2, 19.1, PI, { phone: 0 });
  troffers(-28.4, 17.5, -7.6, 38.4, C2);

  // ---- Mullins Reading Room (double height, wood trusses, slatted ceiling, quiet)
  {
    const yb = F2;
    // east wall: wood-framed glass (lower), glass clerestory toward the F3 corridor (upper)
    glassWall(-10, -15.7, -7.5, -13.2, yb, H2, { frame: 'walnut' });
    glassWall(-7.5, -13.2, -7.5, 14.9, yb, H2, { frame: 'walnut', doors: [{ a: 11.6, b: 13.4 }, { a: 24.0, b: 25.8 }], span: 1.6 });
    glassWall(-7.5, 14.9, -10, 17.4, yb, H2, { frame: 'walnut' });
    glassWall(-7.5, -15.7, -7.5, 17.4, F3, H3, { frame: 'steel', span: 2.0 });
    // the steel truss of the level-3 bridge gallery along the east side
    bx('steelTruss', -7.62, -7.34, F3 - 0.2, F3 + 0.3, -15.7, 17.4, { solid: false });
    bx('steelTruss', -7.55, -7.36, TOP - 0.45, TOP - 0.2, -15.6, 17.3, { solid: false });
    bx('steelLt', -7.45, -7.4, F3 + 1.05, F3 + 1.1, -15.6, 17.3, deco);
    for (let k = 0; k < 10; k++) {
      const z0 = -15.55 + k * 3.29, z1 = z0 + 3.29, ya = F3 + 0.3, yb2 = TOP - 0.45;
      bx('steelTruss', -7.46, -7.34, ya, yb2, z0 - 0.08, z0 + 0.08, deco);
      K.box('steelTruss', -7.39, (ya + yb2) / 2, (z0 + z1) / 2, 0.09, 0.14, Math.hypot(z1 - z0, yb2 - ya), { rx: (k % 2 ? 1 : -1) * Math.atan2(yb2 - ya, z1 - z0), solid: false });
    }
    K.solid(-7.5, 0.85, 0.2, 33.1, { y0: F3, y1: TOP });
    banner(4, -7.42, yb + 2.85, -6.0, 0.32, PI / 2);
    plate('QUIET', -7.43, yb + 1.6, -0.4, PI / 2, 0.15);
    // north / south walls full height with walnut wainscot
    K.wall('cream', -25, -15.7, -10, -15.7, { y0: yb, h: TOP - yb, t: 0.25 });
    K.wall('cream', -10, -15.7, -7.5, -15.7, { y0: F3, h: H3, t: 0.25 });
    K.wall('cream', -25, 17.4, -7.5, 17.4, { y0: F3, h: H3, t: 0.3 });
    bx('walnut', -24.85, -10, yb, yb + 1.45, -15.57, -15.52, deco);
    bx('walnut', -24.85, -10, yb, yb + 1.45, 17.22, 17.27, deco);
    bx('walnut', -24.86, -24.8, yb, yb + 1.0, -15.6, 17.3, deco);
    for (let x = -24.4; x <= -10.2; x += 1.18) { bx('cherry', x - 0.04, x + 0.04, yb, yb + 1.42, -15.52, -15.5, deco); bx('cherry', x - 0.04, x + 0.04, yb, yb + 1.42, 17.2, 17.22, deco); }
    bx('cherry', -24.85, -10, yb + 1.42, yb + 1.52, -15.58, -15.49, deco);
    // the big history painting on the north wall
    bx('walnut', -19.75, -12.75, yb + 1.95, yb + 6.15, -15.56, -15.5, deco);
    bx('brass', -19.62, -12.88, yb + 2.08, yb + 6.02, -15.5, -15.49, deco);
    quad('painting', -16.25, yb + 4.05, -15.48, 6.6, 3.8, 0);
    // timber pilasters between the tall windows, with lantern sconces
    for (const z of [16.45, 12.25, 8.45, 4.65, 0.85, -2.95, -6.75, -10.55, -14.75]) {
      bx('walnut', -24.86, -24.62, yb, 10.6, z - 0.34, z + 0.34, deco);
      bx('cherry', -24.86, -24.52, yb, yb + 2.35, z - 0.42, z + 0.42, deco);
      bx('cherry', -24.86, -24.55, yb + 2.35, yb + 2.45, z - 0.46, z + 0.46, deco);
      bx('cherry', -24.86, -24.56, 10.3, 10.6, z - 0.42, z + 0.42, deco);
      bx('steel', -24.62, -24.5, yb + 2.9, yb + 4.0, z - 0.16, z + 0.16, deco);
      quad('sconce', -24.49, yb + 3.45, z, 0.28, 0.98, PI / 2);
      K.solid(-24.69, z, 0.36, 0.86, { y0: yb, y1: yb + 2.4 });
    }
    // pitched wood-slat ceiling over dark steel trusses
    const EAVE = 10.55, RIDGE = 12.05, MID = -16.25, roofY = (x) => RIDGE - (RIDGE - EAVE) * Math.abs(x - MID) / 8.75;
    for (const [xa, xb] of [[-25, MID], [MID, -7.5]]) {
      const g = new THREE.BufferGeometry(), a = [xa, roofY(xa), -15.7], b = [xb, roofY(xb), -15.7], c = [xb, roofY(xb), 17.4], d = [xa, roofY(xa), 17.4];
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
      const u0 = 0, u1 = 33.1 / 0.8, v = 5.5;
      g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, 0, u0, v, u1, v, u0, 0, u1, v, u1, 0], 2));
      g.computeVertexNormals(); K.add('slats', g);
    }
    bx('cherry', MID - 0.12, MID + 0.12, RIDGE - 0.12, RIDGE, -15.6, 17.3, deco);
    const beam = (x0, y0, x1, y1, z, t = 0.14) => K.box('steelTruss', (x0 + x1) / 2, (y0 + y1) / 2, z, Math.hypot(x1 - x0, y1 - y0), t, t, { rz: Math.atan2(y1 - y0, x1 - x0), solid: false });
    for (let k = 0; k < 8; k++) {
      const z = -13.6 + k * 4.25;
      beam(-24.9, 10.45, -7.6, 10.45, z, 0.2);
      beam(-24.9, roofY(-24.9) - 0.14, MID, RIDGE - 0.16, z, 0.18); beam(MID, RIDGE - 0.16, -7.6, roofY(-7.6) - 0.14, z, 0.18);
      beam(MID, 10.45, MID, RIDGE - 0.16, z, 0.16);
      for (const s of [-1, 1]) {
        const x1 = MID + s * 4.35, x2 = MID + s * 6.6;
        beam(x1, 10.45, x1, roofY(x1) - 0.14, z, 0.11); beam(x2, 10.45, x2, roofY(x2) - 0.14, z, 0.09);
        beam(x1, 10.45, MID, RIDGE - 0.3, z, 0.09); beam(x2, roofY(x2) - 0.14, x1, 10.45, z, 0.09);
      }
      // black cylinder pendants
      if (z + 2.1 < 17) for (const x of [-21.6, -18.1, -14.4, -10.9]) {
        K.cyl('steel', x, (roofY(x) + 9.75) / 2, z + 2.1, 0.008, 0.008, roofY(x) - 9.75, { seg: 4, solid: false });
        K.cyl('screenOff', x, 9.52, z + 2.1, 0.11, 0.11, 0.46, { seg: 14, solid: false });
        K.cyl('lampWarm', x, 9.285, z + 2.1, 0.09, 0.09, 0.012, { seg: 14, solid: false });
      }
    }
    // long reading tables with frosted dividers and shaded lamps, timber chairs with upholstered backs
    for (let k = 0; k < 7; k++) {
      const z = -11.7 + k * 4.25;
      for (const x of [-20.2, -12.6]) {
        rectTable(x, yb, z, 3.6, 1.2, 0, 4, 0.4, { m: 'walnut', pad: 'fabric', lap: 0.5, top: 'cherry' });
        bx('frost', x - 1.7, x + 1.7, yb + 0.78, yb + 1.12, z - 0.012, z + 0.012, deco);
        for (const e of [-1.74, 0, 1.74]) bx('steelLt', x + e - 0.015, x + e + 0.015, yb + 0.74, yb + 1.16, z - 0.02, z + 0.02, deco);
        for (const e of [-1.45, 1.45]) { K.cyl('brass', x + e, yb + 0.9, z + 0.16, 0.014, 0.014, 0.32, { seg: 6, solid: false }); K.cyl('brass', x + e, yb + 0.755, z + 0.16, 0.08, 0.09, 0.025, { seg: 10, solid: false }); K.cyl('lampWarm', x + e, yb + 1.1, z + 0.16, 0.1, 0.14, 0.15, { seg: 12, solid: false }); }
        for (const e of [-1.62, 1.62]) bx('cherry', x + e - 0.06, x + e + 0.06, yb, yb + 0.72, z - 0.52, z + 0.52, deco);
      }
    }
    for (let k = 0; k < 8; k++) { const z = -13 + k * 4.0; lounge(-23.9, yb, z, -PI / 2 + 0.25, k % 2 ? 'fabricRed' : 'fabricGold', 0.55); }
    plant(-24.2, yb, 16.4, 1.1); plant(-8.3, yb, 16.2, 1.0);
  }
  // level-2 pods between the service desk and the group study rooms
  pod(3.6, F2, -19.6, 0.9, 0.6); pod(-4.1, F2, -19.3, 2.2, 0.6); booth(-6.3, F2, -23.9, 0, 0.7);
  // F2 corridor (x -7.5..-4.5) + north strip lights, rails exist
  strips(-7.5, -15.7, VX0, 17.4, C2, 3, false);
  strips(VX0, -15.7, 16, VZ0, C2, 2.7);
  // F2 walkers
  W([[-6, -14.5], [5.9, -14.4], [5.9, 12.2], [-6, 12.3]], { y: F2, pack: 0.5 });
  W([[-6, -14.5], [5.9, -14.4], [5.9, 12.2], [-6, 12.3]], { y: F2, pack: 0.5, offset: 40 });
  W([[-6, 0], [-6, -16.8], [12, -17.6], [17, -12], [17, 10], [-2, 15]], { y: F2, pingpong: true });
  W([[-6.2, 16], [-6.2, 20], [2, 20.2], [2, 15], [16.6, 12.3], [17.2, -9]], { y: F2, pingpong: true, pack: 0.6 });
  W([[-6, -1], [-9.5, -1], [-16.4, -1.2], [-16.4, 11.7], [-6, 11.7]], { y: F2, pingpong: true, speed: 0.9 });
  W([[17, -16.3], [17, 12.3], [22, 12.6]], { y: F2, pingpong: true, speed: 1.0 });

  // ================================================================= FLOOR 3 – THE BRIDGE
  {
    const y = F3;
    K.wall('paint', -7.5, -15.7, 24.4, -15.7, { y0: y, h: H3, t: 0.25 });
    K.wall('paint', -7.5, 17.4, 24.4, 17.4, { y0: y, h: H3, t: 0.25 });
    for (const [x, lab] of [[-2, '3132'], [5, '3138'], [12, '3148'], [19, '3154']]) {
      closedDoor(x, -15.7, y, 0, 1.0, lab, { t: 0.25 });
      bx('frost', x + 1.0, x + 2.4, y + 0.1, y + 2.4, -15.58, -15.55, deco);
    }
    for (const [x, lab] of [[2, '3054'], [14, '3087']]) closedDoor(x, 17.4, y, PI, 1.0, lab, { t: 0.25 });
    // the third-floor mural of the site's years as the power plant
    bx('walnut', 4.55, 11.45, y + 0.52, y + 2.98, 17.24, 17.27, deco);
    card('mural3', 8.0, y + 1.75, 17.23, 6.7, 2.35, PI);
    for (const x of [6, 8, 10]) K.cyl('lamp', x, C3 - 0.02, 16.7, 0.08, 0.08, 0.02, { seg: 10, solid: false });
    // group study rooms 3060 / 3068 / 3076 (8-seat long tables)
    const rooms = [[-12.3, -6.3, '3060'], [-6.3, -0.3, '3068'], [-0.3, 5.7, '3076']];
    for (const [z0, z1, lab] of rooms) {
      glassWall(17, z0, 17, z1, y, H3 - 0.05, { doors: [{ a: 0.3, b: 1.3 }], band: true });
      K.wall('paint', 17, z1, 24.4, z1, { y0: y, h: H3, t: 0.12 });
      plate(lab, 16.94, y + 1.9, z0 + 1.9, -PI / 2);
      rectTable(20.9, y, (z0 + z1) / 2, 3.4, 1.2, PI / 2, 4, 0.62, { m: 'chairBlk' });
      screen(19.6, y + 1.5, z0 + 0.1, 1.6, 0, 2); wboard(22.4, y + 1.5, z0 + 0.1, 2.2, 0);
      troffers(17, z0, 24.4, z1, C3, 2.4);
    }
    K.wall('paint', 17, -12.3, 24.4, -12.3, { y0: y, h: H3, t: 0.12 });
    // lounge + study tables around the void
    for (let k = 0; k < 4; k++) rectTable(10.5, y, -10.5 + k * 4.4, 2.4, 1.0, PI / 2, 2, 0.65, { m: 'chairTeal' });
    for (const [x, z, ry] of [[7.2, -11.2, -PI / 2], [7.2, -8.8, -PI / 2], [7.2, 3.0, -PI / 2], [7.2, 5.4, -PI / 2], [-7.0, -11, PI / 2], [-7.0, -9, PI / 2]]) lounge(x, y, z, ry, R() < 0.5 ? 'fabricGold' : 'chairTeal', 0.7);
    for (let k = 0; k < 3; k++) roundTable(19.5 + (k % 2) * 2.5, y, 8.5 + k * 2.6 - (k === 2 ? 1 : 0), 0.55, 3, 0.6, { m: 'chairGold' });
    sofa(3, y, 14.6, PI, 2.4, 'fabric'); sofa(-1.5, y, 14.6, PI, 2.4, 'fabricGold');
    for (const x of [2.4, 3.6, -0.9, -2.1]) if (R() < 0.75) P(x, y + 0.44, 14.6, PI, { pose: 'sit', phone: 0.6 });
    for (const x of [9, 13]) roundTable(x, y, 14.2, 0.6, 4, 0.6);
    plant(23.7, y, -15, 1.0); plant(-6.8, y, 16.6, 1.0);
    strips(-7.5, -15.7, 17, 17.4, C3, 3, false);
    // F3 walkers (loop over the Bridge)
    W([[-6, -14.4], [6, -14.4], [6, BRZ0 + 1.2], [-6, BRZ0 + 1.2]], { y, pack: 0.5 });
    W([[-6, -5], [-6, 12.5], [14, 12.5], [14, -5], [6, -5]], { y, pingpong: true });
    W([[-6, 16.3], [15.5, 16.3], [15.5, -14], [6, -14.4]], { y, pingpong: true, pack: 0.4 });
    P(-0.5, y, BRZ0 + 0.6, PI, { phone: 0.5 }); P(0.4, y, BRZ0 + 0.8, PI + 0.6); P(2.5, y, BRZ1 - 0.4, 0, { phone: 0.8 });
  }

  // ================================================================= STAIR LIFE
  {
    // students sitting on the treads (lawn pose on a step) and walking up / down all three floors
    const flights = [[A1, 0, RA], [A2, F2 / 2, RA], [B1, F2, RB], [B2, F2 + 2, RB]];
    const sitters = [[0, 3, -4.15], [0, 6, -1.85], [0, 10, -4.1], [0, 12, -1.9], [1, 4, -1.9], [1, 9, -4.1], [2, 4, -1.85], [2, 8, -4.15], [3, 5, -1.9]];
    for (const [f, i, x] of sitters) { const [z0, y0, r] = flights[f]; P(x, y0 + (i + 1) * r, z0 + (i + 0.6) * RUN, PI, { pose: 'lawn', phone: 0.7 }); }
    const lanes = [];
    const up = [[-2.55, -15], [-2.55, 12.6], [-3.45, 12.6], [-3.45, -15]];
    for (let k = 0; k < 6; k++) { const w = W(up, { speed: 0.9 + R() * 0.3, offset: k * 11.3, pack: 0.6 }); if (w) lanes.push(w); }
    K.onUpdate(() => { for (const w of lanes) { const p = w.person; p.y = p.z < -14.5 ? 0 : p.z > 12.2 ? F3 : stairY(p.z); } });
    // people paused at the F2 landing
    P(-2.2, F2, -1.2, -PI / 2, { phone: 0.3 }); P(-3.0, F2, -0.7, PI / 2 + 0.4);
  }

}
