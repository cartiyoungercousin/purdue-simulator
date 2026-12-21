// Data infill, run once after buildings and before vegetation/props/life.
// OpenStreetMap maps only a fraction of the real trees, so lawns between buildings (the Greek neighbourhood
// west of Ross-Ade, residential yards, the edges of parking lots) render as bare, flat grass. This adds yard and
// street trees there. It also puts a few benches and bins along the walks around the spawn point. Everything is
// appended to ctx.data (trees / benches / bins), so the existing systems give the additions collisions, mulch
// rings, leaves, impostors and bench sitters for free.
import { Grid, pointInPoly, segDist2, hash1, hash2, rng } from './util.js';
import { greekFronts } from '../landmarks/greek.js';

// spawn: on the main walk south of the Bell Tower, looking north at it (see main.js)
export const SPAWN = { dx: -2.4, dz: 53, yaw: -0.02, pitch: 0.16 };

const NO_TREE_AREAS = new Set(['parking', 'pitch', 'court', 'track', 'plaza', 'water', 'pool', 'fountain', 'sand', 'dirt']);

function bboxOf(p) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  return [x0, z0, x1, z1];
}
// smooth value noise in 0..1 (cluster trees in groves instead of an even sprinkle)
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const h = (a, b) => hash2(a * 12.9898, b * 78.233);
  return (h(ix, iz) * (1 - u) + h(ix + 1, iz) * u) * (1 - v) + (h(ix, iz + 1) * (1 - u) + h(ix + 1, iz + 1) * u) * v;
}

export function infillData(ctx, helpers) {
  const data = ctx.data;
  const { segGrid } = helpers;
  const t0 = performance.now();
  const bt = data.landmarks?.bellTower || { x: 0, z: 0 };
  const sx = bt.x + SPAWN.dx, sz = bt.z + SPAWN.dz;

  // ---- every footprint (generic buildings AND landmark-owned ones such as the Greek houses or Ross-Ade)
  const bGrid = new Grid(60);
  const polys = [];
  for (const b of data.buildings || []) if (b.p && b.p.length >= 6 && !(b.mh > 2)) polys.push({ p: b.p, holes: b.holes, bb: bboxOf(b.p), greek: b.lm === 'greek' });
  for (const l of Object.values(data.landmarks || {})) if (l && l.p && l.p.length >= 6) polys.push({ p: l.p, holes: l.holes, bb: bboxOf(l.p), lm: true });
  for (const o of polys) bGrid.addBox(o.bb[0] - 45, o.bb[1] - 45, o.bb[2] + 45, o.bb[3] + 45, o);
  // distance to the nearest footprint edge (Infinity if none within 45 m); negative inside
  const bldDist = (x, z) => {
    let best = Infinity, lm = false;
    bGrid.query(x, z, 0, (o) => {
      if (x < o.bb[0] - 45 || x > o.bb[2] + 45 || z < o.bb[1] - 45 || z > o.bb[3] + 45) return;
      const p = o.p, n = p.length / 2;
      let d2 = Infinity;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; d2 = Math.min(d2, segDist2(x, z, p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1])); }
      let d = Math.sqrt(d2);
      if (pointInPoly(x, z, p, o.holes)) d = -d;
      if (d < best) { best = d; lm = !!o.lm; }
    });
    return { d: best, lm };
  };

  // ---- ground that must stay open: paved / sports / water areas, curated named lawns, the golf course
  const aGrid = new Grid(80);
  for (const a of data.areas || []) {
    const keepOpen = NO_TREE_AREAS.has(a.t) || (a.t === 'grass' && a.n) || (a.t === 'park' && /golf/i.test(a.n || ''));
    if (!keepOpen || !a.p || a.p.length < 6) continue;
    const bb = bboxOf(a.p);
    if ((bb[2] - bb[0]) * (bb[3] - bb[1]) > 4e6) continue;
    aGrid.addBox(bb[0], bb[1], bb[2], bb[3], { p: a.p, holes: a.holes, bb, m: a.t === 'parking' ? 2.5 : 1 });
  }
  const inOpenArea = (x, z) => aGrid.query(x, z, 0, (a) => {
    if (x < a.bb[0] - 3 || x > a.bb[2] + 3 || z < a.bb[1] - 3 || z > a.bb[3] + 3) return false;
    if (pointInPoly(x, z, a.p, a.holes)) return true;
    const m = a.m; return pointInPoly(x + m, z, a.p, a.holes) || pointInPoly(x - m, z, a.p, a.holes) || pointInPoly(x, z + m, a.p, a.holes) || pointInPoly(x, z - m, a.p, a.holes);
  });
  const nearWay = (x, z) => segGrid.query(x, z, 8, (s) => {
    const r = s.hw + (s.veh ? (s.major ? 4.5 : 3.2) : 1.7);
    return segDist2(x, z, s.ax, s.az, s.bx, s.bz) < r * r;
  });
  const rails = [];
  for (const r of data.rails || []) for (let i = 0; i + 3 < r.length; i += 2) rails.push([r[i], r[i + 1], r[i + 2], r[i + 3]]);
  const rGrid = new Grid(60);
  for (const s of rails) rGrid.addBox(Math.min(s[0], s[2]) - 6, Math.min(s[1], s[3]) - 6, Math.max(s[0], s[2]) + 6, Math.max(s[1], s[3]) + 6, s);
  const nearRail = (x, z) => rGrid.query(x, z, 0, (s) => segDist2(x, z, s[0], s[1], s[2], s[3]) < 36);

  // ---- existing trees (spacing)
  const tGrid = new Grid(12);
  const T = data.trees || [];
  // no trunk on a Greek house porch or in the way of its front walk
  let doors = []; try { doors = [...greekFronts(data).values()]; } catch (e) { console.warn('[infill] greek fronts', e); }
  const dGrid = new Grid(40); for (const f of doors) dGrid.add(f.door[0], f.door[1], f);
  let nMoved = 0;
  const atDoor = (x, z, half, out) => dGrid.query(x, z, 20, (f) => {
    const ex = x - f.door[0], ez = z - f.door[1], o = ex * f.n[0] + ez * f.n[1];
    return o > -1 && o < out && Math.abs(ex * f.d[0] + ez * f.d[1]) < half;
  });
  for (let i = 0; i < T.length; i += 2) { // mapped trees are moved aside, never dropped: species and size go by index
    if (!atDoor(T[i], T[i + 1], 6, 6.5)) continue;
    const f = doors.reduce((a, b) => (Math.hypot(b.door[0] - T[i], b.door[1] - T[i + 1]) < Math.hypot(a.door[0] - T[i], a.door[1] - T[i + 1]) ? b : a));
    const u = Math.sign((T[i] - f.door[0]) * f.d[0] + (T[i + 1] - f.door[1]) * f.d[1]) || 1;
    for (const [lat, out] of [[u * 7.5, 7.5], [-u * 7.5, 7.5], [u * 9.5, 6], [-u * 9.5, 6], [u * 5, 9.5], [-u * 5, 9.5]]) {
      const x = f.door[0] + f.d[0] * lat + f.n[0] * out, z = f.door[1] + f.d[1] * lat + f.n[1] * out;
      if (bldDist(x, z).d < 3.5 || nearWay(x, z)) continue;
      T[i] = x; T[i + 1] = z; nMoved++; break;
    }
  }
  for (let i = 0; i < T.length; i += 2) tGrid.add(T[i], T[i + 1], [T[i], T[i + 1]]);
  const crowded = (x, z, d) => tGrid.query(x, z, d, (p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < d * d);

  // ---- trees: jittered 12 m lattice over the mapped area, kept where the ground is open yard 6..38 m from a building
  const q = ctx.quality || {};
  const cap = Math.round((q.detail === 'low' ? 900 : q.detail === 'med' ? 1900 : 3200) * (q.treeDensity ?? 1));
  const [bx0, bz0, bx1, bz1] = data.bounds || [-1700, -1100, 1000, 1200];
  const STEP = 11, added = [];
  for (let gz = bz0 + 6; gz < bz1 - 6 && added.length / 2 < cap; gz += STEP) {
    for (let gx = bx0 + 6; gx < bx1 - 6 && added.length / 2 < cap; gx += STEP) {
      const h = hash2(gx * 0.731, gz * 1.177), r = rng(h);
      const x = gx + (r() - 0.5) * STEP * 0.8, z = gz + (r() - 0.5) * STEP * 0.8;
      if (Math.hypot(x - sx, z - sz) < 16 || Math.hypot(x - bt.x, z - bt.z) < 30) continue; // keep the spawn view open
      const n = vnoise(x / 75, z / 75);
      if (r() > 0.32 + 0.68 * n) continue;                                                      // groves, not a sprinkle
      const { d, lm } = bldDist(x, z);
      if (!(d >= (lm ? 9 : 6) && d <= 62)) continue;
      if (r() > 1.2 - d / 75) continue;                                                            // thinner far from houses
      if (crowded(x, z, 9) || atDoor(x, z, 5, 18)) continue;
      if (nearWay(x, z) || inOpenArea(x, z) || nearRail(x, z)) continue;
      tGrid.add(x, z, [x, z]);
      added.push(+x.toFixed(1), +z.toFixed(1));
    }
  }
  if (added.length) data.trees = T.concat(added);

  // ---- a few extra benches + bins along the walks around the spawn (props orients benches to the nearest walk,
  // life.js seats people on them)
  const benches = [], bins = [];
  const BEN = data.benches || [];
  const benchNear = (x, z, d) => { for (let i = 0; i < BEN.length; i += 2) if ((BEN[i] - x) ** 2 + (BEN[i + 1] - z) ** 2 < d * d) return true; for (let i = 0; i < benches.length; i += 2) if ((benches[i] - x) ** 2 + (benches[i + 1] - z) ** 2 < d * d) return true; return false; };
  const r2 = rng(0.5151);
  segGrid.query(sx, sz, 120, (s) => {
    if (s.veh || s.cross || benches.length >= 44) return;
    const L = Math.hypot(s.bx - s.ax, s.bz - s.az); if (L < 9) return;
    for (let t = 4; t < L - 4; t += 14 + r2() * 8) {
      const mx = s.ax + s.dx * t, mz = s.az + s.dz * t;
      if (Math.hypot(mx - sx, mz - sz) > 120 || Math.hypot(mx - sx, mz - sz) < 7) continue;
      const side = r2() < 0.5 ? 1 : -1, off = s.hw + 1.1;
      const x = mx + s.nx * off * side, z = mz + s.nz * off * side;
      if (benchNear(x, z, 12) || crowded(x, z, 2.2) || bldDist(x, z).d < 3 || nearWayOther(x, z, s) || inOpenArea(x, z)) continue;
      benches.push(+x.toFixed(2), +z.toFixed(2));
      if (r2() < 0.35) bins.push(+(x + s.dx * 1.6).toFixed(2), +(z + s.dz * 1.6).toFixed(2));
    }
  });
  function nearWayOther(x, z, self) {
    return segGrid.query(x, z, 4, (o) => o !== self && o.id !== self.id && segDist2(x, z, o.ax, o.az, o.bx, o.bz) < (o.hw + 0.6) ** 2);
  }
  if (benches.length) data.benches = BEN.concat(benches);
  if (bins.length) data.bins = (data.bins || []).concat(bins);

  // ---- student-org tabling: pop-up tents on the lawn edge of the walks between the spawn and the Bell Tower.
  // ctx.spawnSpots = [{ kind: 'tent', x, z, fx, fz, i }] (fx,fz = direction the table faces, toward the walk)
  const spots = [];
  const tentOk = (x, z) => !crowded(x, z, 3.6) && !benchNear(x, z, 3.5) && bldDist(x, z).d > 4 && !inOpenArea(x, z)
    && !segGrid.query(x, z, 6, (o) => segDist2(x, z, o.ax, o.az, o.bx, o.bz) < (o.hw + 1.3) ** 2)
    && !spots.some((t) => Math.hypot(t.x - x, t.z - z) < 5.5) && Math.hypot(x - sx, z - sz) > 9;
  const cands = [];
  segGrid.query((sx + bt.x) / 2, (sz + bt.z) / 2, 45, (s) => {
    if (s.veh || s.cross || s.hw < 1) return;
    const L = Math.hypot(s.bx - s.ax, s.bz - s.az);
    for (let t = 2; t < L - 2; t += 3) {
      const mx = s.ax + s.dx * t, mz = s.az + s.dz * t, dB = Math.hypot(mx - bt.x, mz - bt.z), dS = Math.hypot(mx - sx, mz - sz);
      if (dB < 14 || dB > 48 || dS > 40) continue;
      for (const side of [1, -1]) {
        const off = s.hw + 2.3, x = mx + s.nx * off * side, z = mz + s.nz * off * side;
        cands.push({ x, z, fx: -s.nx * side, fz: -s.nz * side, score: Math.abs(dS - 22) + (side > 0 ? 0 : 0.5) + hash2(x, z) * 4 });
      }
    }
  });
  cands.sort((a, b) => a.score - b.score);
  for (const c of cands) { if (spots.length >= 4) break; if (tentOk(c.x, c.z)) spots.push({ kind: 'tent', x: +c.x.toFixed(2), z: +c.z.toFixed(2), fx: c.fx, fz: c.fz, i: spots.length }); }
  for (const t of spots) tGrid.add(t.x, t.z, [t.x, t.z]);
  ctx.spawnSpots = spots;

  if (typeof console !== 'undefined') console.info(`[infill] +${added.length / 2} trees, +${benches.length / 2} benches, +${bins.length / 2} bins, ${spots.length} tents in ${Math.round(performance.now() - t0)} ms`);
  return { trees: added.length / 2, benches: benches.length / 2 };
}
void hash1;
