// Bakes real-world building facts (data/building_facts.json) into data/campus.json.
//
// OSM gives accurate footprints but almost no heights: only ~8% of the buildings carry height / building:levels,
// so preprocess.py guesses the rest (random per footprint). building_facts.json holds researched facts per building
// (above-ground floors, exterior material, roof type, with sources). This tool:
//   * sets `h` from the floor count, using the same floor height the facade shader draws for that material (so the
//     number of window rows matches the real number of floors), or the researched roof height when one is known,
//   * sets `st` (exterior material) and `rf` (roof type), which js/world/buildings.js honours,
//   * names unnamed footprints listed under "points" (matched by a lat/lon inside the footprint).
// Footprints whose OSM element already had a height/levels tag keep their OSM height (flag `ho`); they are often
// building:parts (a low dining wing next to a tower) that a single per-building fact would flatten.
//
// Usage: node tools/apply_facts.mjs [path/to/raw_osm.json]   (raw OSM only needed to detect OSM-tagged heights the
// first time; afterwards the `ho` flag in campus.json remembers them). Re-run after tools/preprocess.py.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAMPUS = path.join(ROOT, 'data/campus.json');
const FACTS = path.join(ROOT, 'data/building_facts.json');
const campus = JSON.parse(fs.readFileSync(CAMPUS, 'utf8'));
const facts = JSON.parse(fs.readFileSync(FACTS, 'utf8'));
const LAT0 = campus.origin.lat, LON0 = campus.origin.lon;
const KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KZ = 110574;
const proj = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];

const area = (p) => { let s = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; s += p[i] * p[j + 1] - p[j] * p[i + 1]; } return Math.abs(s / 2); };
const centroid = (p) => { let x = 0, z = 0; const n = p.length / 2; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [x / n, z / n]; };
const inside = (x, z, p) => {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
};

// ---- 1. remember which footprints have an OSM-tagged height
const rawPath = process.argv[2];
if (rawPath && fs.existsSync(rawPath)) {
  const raw = JSON.parse(fs.readFileSync(rawPath, 'utf8')).elements;
  const nodes = new Map();
  for (const e of raw) if (e.type === 'node' && e.lat != null) nodes.set(e.id, [e.lat, e.lon]);
  const tagged = [];
  for (const e of raw) {
    const t = e.tags || {};
    if (e.type !== 'way' || !(t.building || t['building:part']) || !(t.height || t['building:levels'])) continue;
    const pts = e.nodes.slice(0, -1).map((id) => nodes.get(id)).filter(Boolean).map(([la, lo]) => proj(la, lo));
    if (pts.length < 3) continue;
    tagged.push(centroid(pts.flat()));
  }
  let n = 0;
  for (const b of campus.buildings) {
    const [cx, cz] = centroid(b.p);
    if (tagged.some(([x, z]) => Math.hypot(x - cx, z - cz) < 3)) { b.ho = 1; n++; }
  }
  console.log(`OSM-tagged heights: ${n} footprints flagged`);
}

// ---- 2. floor height per facade family (must match the GLSL in js/world/buildings.js: fh + parapet)
const FAMILY = {
  brick: [3.9, 1.0], stone: [3.9, 1.0], modern: [4.2, 0.8], resbrick: [3.0, 1.0], siding: [2.9, 0.5],
  parking: [3.2, 0.5], indus: [4.5, 1.0],
};
export function family(m, k, n = '') {
  if (k === 'parking' || /Garage|Parking/.test(n)) return 'parking';
  const res = k === 'dorm' || k === 'apt';
  switch (m) {
    case 'limestone': case 'concrete': return 'stone';
    case 'glass-metal': return 'modern';
    case 'siding': return 'siding';
    case 'metal': return 'indus';
    default: return res ? 'resbrick' : 'brick';
  }
}
const heightOf = (f, b) => {
  if (f.h) return f.h;
  if (!f.f) return null;
  const [fh, par] = FAMILY[family(f.m, b.k, b.n)];
  return Math.max(1, f.f) * fh + par;
};
const apply = (b, f, why) => {
  if (f.k) b.k = f.k;
  if (f.m) b.st = f.m; else delete b.st;
  if (f.r) b.rf = f.r; else delete b.rf;
  if (!b.ho && !b.mh) {
    const h = heightOf(f, b);
    if (h) b.h = Math.round(h * 10) / 10;
  }
  b.fx = why; // provenance marker: 'n' named fact, 'p' point fact
};

// ---- 3. named facts (every footprint carrying that OSM name)
let nNamed = 0, nPts = 0;
const named = facts.named || {};
const missing = new Set(Object.keys(named));
for (const b of campus.buildings) {
  if (b.lm || !b.n) continue;
  const f = named[b.n];
  if (!f) continue;
  apply(b, f, 'n'); nNamed++; missing.delete(b.n);
}

// ---- 4. point facts: the footprint(s) containing the point (smallest first; parts with min_height skipped)
for (const f of facts.points || []) {
  const [x, z] = proj(f.lat, f.lon);
  let hit = campus.buildings.filter((b) => !b.lm && !b.mh && inside(x, z, b.p)).sort((a, b) => area(a.p) - area(b.p));
  // points given as a footprint's vertex average can miss an L-shaped footprint: take the nearest such average
  if (!hit.length) {
    const near = campus.buildings.filter((b) => !b.lm && !b.mh).map((b) => [b, Math.hypot(...centroid(b.p).map((v, i) => v - [x, z][i]))]).sort((a, b) => a[1] - b[1])[0];
    if (near && near[1] < 6) hit = [near[0]];
  }
  if (!hit.length) { console.warn(`  point not inside any footprint: ${f.n} (${x.toFixed(0)}, ${z.toFixed(0)})`); continue; }
  const b = hit[0];
  if (b.n && b.n !== f.n && named[b.n]) { console.warn(`  point ${f.n} lands in named ${b.n}; skipped`); continue; }
  if (!b.n && f.n) b.n = f.n;
  apply(b, f, 'p'); nPts++;
}

// ---- 5. buildings missing from OSM (e.g. opened after the OSM extract): official footprint from Purdue's GIS layer
let nAdd = 0;
for (const f of facts.add || []) {
  if (campus.buildings.some((b) => b.n === f.n)) continue;
  const p = f.ll.map(([la, lo]) => proj(la, lo));
  if (Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < 0.05) p.pop(); // rings are open in campus.json
  const b = { p: p.flat().map((v) => Math.round(v * 10) / 10), h: 0, k: f.k || 'univ', n: f.n };
  apply(b, f, 'a');
  campus.buildings.push(b); nAdd++;
}
// ---- 6. area fixes (e.g. a construction site that is now a finished lawn)
for (const f of facts.areas || []) for (const a of campus.areas) if (a.n === f.n && a.t !== f.t) a.t = f.t;

if (missing.size) console.warn(`named facts with no footprint: ${[...missing].join(' | ')}`);
fs.writeFileSync(CAMPUS, JSON.stringify(campus));
console.log(`applied: ${nNamed} named footprints, ${nPts} point footprints, ${nAdd} added`);
