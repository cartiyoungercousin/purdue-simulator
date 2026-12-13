// Bakes OSM crossing / lane tags (that tools/preprocess.py drops) into data/campus.json roads, plus a few
// street-level corrections verified against aerial imagery (see OVERRIDES).
//
// Fields written (all optional, see ARCHITECTURE.md):
//   crossings (fw:'crossing'):  cm  marking style  'z' continental/zebra | 'l' two transverse lines | 'd' ladder | 'n' none
//                               cs  1 = signalised (crossing=traffic_signals)
//                               w   sane width (an OSM width like "100'" is the crossing length, not its width)
//                               xc  1 = a cycleway crossing (highway=cycleway + cycleway=crossing, e.g. Cattail Trail at
//                                   3rd St); this tool sets fw:'crossing' on it too (preprocess.py only knows footways)
//   vehicular roads:            ln  lanes, lf / lb lanes forward / backward, tf / tb turn:lanes forward / backward ('|'-separated)
//                               bk  bike facility per side 'L,R' with each side '' | 'lane' | 'shared' (sharrows)
//                               pk  kerbside parallel parking 'both' | 'left' | 'right'
//                               (left / right are relative to the polyline direction)
//
// Usage: node tools/road_tags.mjs [path/to/raw_osm.json]   (default ../tools/raw_osm.json, then tools/raw_osm.json)
// Idempotent: strips the fields above first. Re-run after tools/preprocess.py (it rebuilds roads[] without them).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAMPUS = path.join(ROOT, 'data/campus.json');
const rawArg = process.argv[2];
const RAW = [rawArg, path.join(ROOT, '../tools/raw_osm.json'), path.join(ROOT, 'tools/raw_osm.json')].find((p) => p && fs.existsSync(p));
if (!RAW) { console.error('raw_osm.json not found'); process.exit(1); }

const campus = JSON.parse(fs.readFileSync(CAMPUS, 'utf8'));
const raw = JSON.parse(fs.readFileSync(RAW, 'utf8'));
const LAT0 = campus.origin.lat, LON0 = campus.origin.lon;
const KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KZ = 110574;
const proj = (n) => [(n.lon - LON0) * KX, -(n.lat - LAT0) * KZ];

const nodes = new Map();
for (const e of raw.elements) if (e.type === 'node') nodes.set(e.id, e);

const VEH = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'service', 'primary_link', 'secondary_link', 'tertiary_link', 'track']);
const FIELDS = ['cm', 'cs', 'xc', 'ln', 'lf', 'lb', 'tf', 'tb', 'bk', 'pk'];

// index OSM highway ways by type + rounded endpoints (preprocess keeps polyline endpoints, rounded to 0.1 m)
const idx = new Map();
const k0 = (t, x, z) => `${t}|${Math.round(x * 10)}|${Math.round(z * 10)}`;
for (const w of raw.elements) {
  if (w.type !== 'way' || !w.tags || !w.tags.highway) continue;
  const pts = w.nodes.map((id) => nodes.get(id)).filter(Boolean).map(proj);
  if (pts.length < 2) continue;
  const a = pts[0], b = pts[pts.length - 1];
  const rec = { tags: w.tags, a, b };
  for (const k of [k0(w.tags.highway, a[0], a[1])]) { let l = idx.get(k); if (!l) idx.set(k, (l = [])); l.push(rec); }
}
function findWay(r) {
  const n = r.p.length / 2;
  const ax = r.p[0], az = r.p[1], bx = r.p[2 * n - 2], bz = r.p[2 * n - 1];
  let best = null, bd = 0.5;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const l = idx.get(`${r.t}|${Math.round(ax * 10) + dx}|${Math.round(az * 10) + dz}`);
    if (l) for (const w of l) {
      const d = Math.hypot(w.a[0] - ax, w.a[1] - az) + Math.hypot(w.b[0] - bx, w.b[1] - bz);
      if (d < bd) { bd = d; best = w; }
    }
  }
  return best;
}

const int = (v) => { const m = /^\s*(\d+)/.exec(v || ''); return m ? +m[1] : undefined; };
function bikeSide(t, side) {
  const v = t[`cycleway:${side}`] || t['cycleway:both'] || t.cycleway;
  if (v === 'lane') return 'lane';
  if (v === 'shared_lane') return 'shared';
  return '';
}
function parkSide(t) {
  const L = t['parking:left'] || t['parking:both'] || t['parking:lane:left'] || t['parking:lane:both'];
  const R = t['parking:right'] || t['parking:both'] || t['parking:lane:right'] || t['parking:lane:both'];
  const on = (v) => v === 'lane' || v === 'street_side' || v === 'parallel';
  return on(L) && on(R) ? 'both' : on(L) ? 'left' : on(R) ? 'right' : undefined;
}

// Street corrections checked against Esri World Imagery (z19 tiles, 2026-12) where OSM has no width/parking tags.
// Matched by name + polyline endpoints (x,z rounded to 1 m) so a re-run after preprocess.py hits the same ways.
const OVERRIDES = [
  // 3rd Street, Martin Jischke Dr -> MacArthur Dr: two lanes, parallel parking only in short stretches (south side
  // east of MacArthur) -> ~9 m kerb to kerb.
  { n: '3rd Street', a: [-672, -8], b: [-992, -14], set: { w: 9 } },
  // 3rd Street, MacArthur Dr -> McCutcheon Dr (Hillenbrand / Shreve): parked cars along both kerbs -> ~12 m.
  { n: '3rd Street', a: [-992, -14], b: [-1263, -14], set: { w: 12, pk: 'both' } },
  // 3rd Street, McCutcheon Dr -> McCormick Rd: parking both sides, flaring at McCormick for the turn lanes.
  { n: '3rd Street', a: [-1263, -14], b: [-1405, -11], set: { w: 12, pk: 'both' } },
];

let nCross = 0, nVeh = 0, nMiss = 0, nOver = 0;
const styles = {};
for (const r of campus.roads) {
  if (r.xc) delete r.fw;
  for (const f of FIELDS) delete r[f];
  if (!r.p || r.p.length < 4) continue;
  if (r.fw !== 'crossing' && !VEH.has(r.t) && r.t !== 'cycleway') continue;
  const w = findWay(r);
  if (!w) { if (r.t !== 'cycleway') nMiss++; continue; }
  const t = w.tags;
  if (r.t === 'cycleway') {
    if (!(t.cycleway === 'crossing' || t.path === 'crossing' || (t.crossing && t.crossing !== 'no'))) continue;
    r.fw = 'crossing'; r.xc = 1;
  }
  const isCross = r.fw === 'crossing';
  if (isCross) {
    const c = t.crossing, m = t['crossing:markings'];
    let cm;
    if (m === 'no' || c === 'unmarked' || c === 'informal' || c === 'no') cm = 'n';
    else if (m === 'lines' || m === 'lines:paired' || m === 'surface') cm = 'l';
    else if (m === 'ladder' || m === 'ladder:skewed' || m === 'ladder:paired') cm = 'd';
    else cm = 'z'; // zebra / yes / marked / uncontrolled / traffic_signals without a markings tag: Purdue & West
                   // Lafayette paint high-visibility continental bars (71 of the 87 crossings tagged with a style)
    r.cm = cm;
    if (c === 'traffic_signals') r.cs = 1;
    if (!(r.w > 0) || r.w > 6) r.w = 3;
    styles[cm] = (styles[cm] || 0) + 1;
    nCross++;
    continue;
  }
  const ln = int(t.lanes), lf = int(t['lanes:forward']), lb = int(t['lanes:backward']);
  if (ln) r.ln = ln;
  if (lf !== undefined) r.lf = lf;
  if (lb !== undefined) r.lb = lb;
  const tf = t['turn:lanes:forward'] || (t.oneway === 'yes' ? t['turn:lanes'] : undefined);
  const tb = t['turn:lanes:backward'];
  if (tf) r.tf = tf;
  if (tb) r.tb = tb;
  const bl = bikeSide(t, 'left'), br = bikeSide(t, 'right');
  if (bl || br) r.bk = `${bl},${br}`;
  const pk = parkSide(t);
  if (pk) r.pk = pk;
  nVeh++;
}
for (const o of OVERRIDES) {
  const hit = campus.roads.find((r) => r.n === o.n && r.p && r.p.length >= 4 && (() => {
    const n = r.p.length / 2, a = [r.p[0], r.p[1]], b = [r.p[2 * n - 2], r.p[2 * n - 1]];
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2;
    return (near(a, o.a) && near(b, o.b)) || (near(a, o.b) && near(b, o.a));
  })());
  if (!hit) { console.warn('override not matched', o.n, o.a, o.b); continue; }
  Object.assign(hit, o.set);
  nOver++;
}
fs.writeFileSync(CAMPUS, JSON.stringify(campus));
console.log(`road_tags: ${nCross} crossings ${JSON.stringify(styles)}, ${nVeh} vehicular ways tagged, ${nMiss} unmatched, ${nOver} overrides`);
