#!/usr/bin/env node
// Fetch Purdue University Airport (KLAF) geometry from OpenStreetMap (Overpass API) and write data/airport.json in
// world coordinates (x = east, z = south, metres, origin = Bell Tower), using the same equirectangular projection as
// tools/preprocess.py:  x = (lon - LON0) * 111320 * cos(LAT0),  z = -(lat - LAT0) * 110574.
//
//   node tools/fetch_airport.mjs                 -> query Overpass, write data/airport.json
//   node tools/fetch_airport.mjs --raw file.json -> convert a previously saved Overpass response instead
//   node tools/fetch_airport.mjs --save raw.json -> also keep the raw Overpass response
//
// Data © OpenStreetMap contributors (ODbL). A few facts OSM lacks are filled in from public sources (see EXTRA).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '..', 'data', 'airport.json');
const LAT0 = 40.4272802, LON0 = -86.9140681;          // data/campus.json origin (Bell Tower footprint centroid)
const KX = 111320.0 * Math.cos((LAT0 * Math.PI) / 180), KZ = 110574.0;
const proj = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];
const r1 = (v) => Math.round(v * 10) / 10;

// bbox (S, W, N, E): aerodrome + a margin; buildings/roads/fences in a tighter box around the field
const AERO_BB = '40.400,-86.962,40.424,-86.918';
const NEAR_BB = '40.403,-86.955,40.421,-86.920';
const QUERY = `[out:json][timeout:90];
(
  way["aeroway"](${AERO_BB});
  node["aeroway"](${AERO_BB});
  relation["aeroway"](${AERO_BB});
  way["building"](${NEAR_BB});
  way["highway"](${NEAR_BB});
  way["barrier"](${NEAR_BB});
  way["amenity"="parking"](${NEAR_BB});
);
out body; >; out skel qt;`;
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];

async function fetchOverpass() {
  let lastErr;
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'campus-sim-preprocess/1.0' },
        body: 'data=' + encodeURIComponent(QUERY),
      });
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      return await res.json();
    } catch (e) { lastErr = e; console.warn('[fetch_airport]', e.message); }
  }
  throw lastErr;
}

// ---------------------------------------------------------------- geometry helpers
function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    const [ax, az] = pts[a], [bx, bz] = pts[b];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = L < 1e-6 ? Math.hypot(pts[i][0] - ax, pts[i][1] - az) : Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / L;
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; st.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const area = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
function ring(pts, tol = 0.3) {
  let r = pts.slice();
  if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  r = dp(r.concat([r[0]]), tol); r.pop();
  if (area(r) < 0) r.reverse();          // +area in (x, z) = clockwise seen from above; consumers re-orient as needed
  return r;
}
const flat = (r) => r.flatMap(([x, z]) => [r1(x), r1(z)]);
const centroid = (r) => { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; };
const num = (v) => { const m = /^\s*([\d.]+)/.exec(v || ''); return m ? +m[1] : null; };
const bearing = (a, b) => ((Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI + 360) % 360; // true, from north

// ---------------------------------------------------------------- facts OSM does not carry (public sources)
// * FAA tower (1973): 68 ft, "southwest of Hangar No. 4" (Purdue Archives) -> OSM way 301915047 is its base building.
// * Amelia Earhart Terminal (opened Aug 2025): "directly west of the existing Terminal Building" (Purdue).
// * Runway facts: 10/28 6,600 x 150 ft, 5/23 4,225 x 100 ft (FAA 5010).
const EXTRA = {
  towerWay: 301915047,
  heights: {                        // m; OSM has only Niswonger's levels
    256667242: { h: 10.5, lv: 2, k: 'academic' },        // Niswonger Aviation Technology Building
    301915050: { h: 9.0, lv: 2, k: 'terminal' },         // Main Terminal Building (TERM)
    301915243: { h: 7.5, lv: 1, k: 'academic' },         // Holleman-Niswonger Simulator Center
    301915046: { h: 11.5, lv: 2, k: 'fbo' },             // Purdue Aviation, LLC (FBO hangar + offices)
    301915048: { h: 12.5, k: 'hangar' },                 // Hangar 4
    301915757: { h: 11, k: 'hangar' }, 301915758: { h: 10, k: 'hangar' }, 301915759: { h: 10, k: 'hangar' },
    993769662: { h: 13, k: 'industrial' },               // Saab West Lafayette
    301913303: { h: 9, k: 'lab' }, 301913302: { h: 8, k: 'lab' },  // Zucrow labs / Chaffee Hall
  },
};

function convert(raw) {
  const els = raw.elements;
  const nodes = new Map(), ways = new Map();
  for (const e of els) if (e.type === 'node') nodes.set(e.id, e);
  for (const e of els) if (e.type === 'way') ways.set(e.id, e);
  const wpts = (w) => w.nodes.map((id) => nodes.get(id)).filter((n) => n && n.lat != null).map((n) => proj(n.lat, n.lon));
  const out = {
    origin: { lat: LAT0, lon: LON0 }, icao: 'KLAF', name: 'Purdue University Airport',
    source: 'OpenStreetMap contributors (ODbL), Overpass API', fetched: new Date().toISOString().slice(0, 10),
    aerodrome: null, runways: [], taxiways: [], aprons: [], holds: [], buildings: [], fences: [], parking: [], roads: [], masts: [],
  };
  const CAMPUS = [-1699, -1022, 958, 1157];
  const inCampus = ([x, z]) => x >= CAMPUS[0] && x <= CAMPUS[2] && z >= CAMPUS[1] && z <= CAMPUS[3];
  const nearField = ([x, z]) => x > -3500 && x < -880 && z > 1040 && z < 2300;

  for (const e of els) {
    const t = e.tags; if (!t) continue;
    if (e.type === 'node') {
      const [x, z] = proj(e.lat, e.lon);
      if (t.aeroway === 'holding_position') out.holds.push({ x: r1(x), z: r1(z), t: t['holding_position:type'] || 'runway' });
      else if (t.aeroway === 'communication' || t.man_made === 'mast') out.masts.push({ x: r1(x), z: r1(z), n: t.name || '' });
      continue;
    }
    if (e.type !== 'way') continue;
    const P = wpts(e);
    if (P.length < 2) continue;
    if (t.aeroway === 'aerodrome') out.aerodrome = { n: t.name, p: flat(ring(P, 1.0)) };
    else if (t.aeroway === 'runway') {
      const ref = (t.ref || '').replace(/^0/, '').replace('/0', '/');
      const [na, nb] = ref.split('/').map((s) => parseInt(s, 10));
      let a = P[0], b = P[P.length - 1];
      // end "na" is where aircraft depart on heading na*10 deg, i.e. bearing a->b ~ na*10
      const br = bearing(a, b), d = (h) => Math.abs((((br - h) % 360) + 540) % 360 - 180);
      if (Number.isFinite(na) && d(na * 10) > d(nb * 10)) [a, b] = [b, a];
      const len = num(t.length), w = num(t.width);
      out.runways.push({
        ref, ends: [String(na), String(nb)], w: r1(w || 30), len: r1(len || Math.hypot(b[0] - a[0], b[1] - a[1])),
        a: [r1(a[0]), r1(a[1])], b: [r1(b[0]), r1(b[1])], hdg: r1(bearing(a, b)), surface: t.surface || 'asphalt',
      });
    } else if (t.aeroway === 'taxiway' || t.aeroway === 'taxilane') {
      out.taxiways.push({ ref: t.ref || '', w: r1(num(t.width) || (t.ref && t.ref.length === 1 ? 15.2 : 12.2)), p: flat(dp(P, 0.4)) });
    } else if (t.aeroway === 'apron') out.aprons.push({ p: flat(ring(P, 0.4)) });
    else if (t.building) {
      const r = ring(P, 0.3); if (r.length < 3) continue;
      const c = centroid(r);
      if (!nearField(c) || inCampus(c)) continue;
      const ex = EXTRA.heights[e.id] || {};
      let k = ex.k || (t.aeroway === 'hangar' || t.building === 'hangar' || /hangar/i.test(t.name || '') ? 'hangar' : 'shed');
      const lv = num(t['building:levels']) || ex.lv || null;
      let h = num(t.height) || ex.h || (lv ? lv * 4 + 1.5 : null);
      const A = Math.abs(area(r));
      if (!h) h = k === 'hangar' ? (A > 1200 ? 10.5 : 8) : A > 2500 ? 9 : A > 700 ? 7 : 5;
      if (k === 'shed' && Math.abs(c[0] + 1800) < 160 && c[1] > 1150 && c[1] < 1460 && A > 500) k = 'hangar';  // GA hangar rows
      if (e.id === EXTRA.towerWay) { k = 'tower'; h = 20.7; }
      const b = { n: t.name || '', k, h: r1(h), p: flat(r) };
      if (lv) b.lv = lv;
      out.buildings.push(b);
    } else if (t.barrier === 'fence' || t.barrier === 'wall') {
      if (P.some(nearField)) out.fences.push(flat(dp(P, 0.3)));
    } else if (t.amenity === 'parking') {
      const r = ring(P, 0.3), c = centroid(r);
      if (nearField(c) && !inCampus(c)) out.parking.push({ p: flat(r) });
    } else if (t.highway) {
      const hw = t.highway;
      if (!['tertiary', 'residential', 'service', 'unclassified', 'secondary'].includes(hw)) continue;
      if (t.service === 'driveway') continue;
      if (!P.some(nearField) || P.every(inCampus)) continue;
      const lanes = num(t.lanes);
      const w = num(t.width) || (hw === 'service' ? 5.5 : lanes ? lanes * 3.4 : 7);
      out.roads.push({ t: hw, n: t.name || '', w: r1(w), p: flat(dp(P, 0.4)) });
    }
  }

  // Amelia Earhart Terminal (2025) is not in OSM yet: a low glass-and-brick box directly west of TERM, same angle.
  const term = out.buildings.find((b) => /Main Terminal/.test(b.n));
  if (term && !out.buildings.some((b) => /Earhart/.test(b.n))) {
    const p = term.p, R = []; for (let i = 0; i < p.length; i += 2) R.push([p[i], p[i + 1]]);
    let best = 0, ang = 0;
    for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
    let ux = Math.cos(ang), uz = Math.sin(ang);
    if (ux < 0) { ux = -ux; uz = -uz; }                          // long axis pointing east
    const [cx, cz] = centroid(R);
    let minU = Infinity; for (const [x, z] of R) minU = Math.min(minU, (x - cx) * ux + (z - cz) * uz);
    const W = 36, D = 24, mu = minU - 14 - W / 2;                 // 14 m walkway gap west of TERM
    const ox = cx + ux * mu, oz = cz + uz * mu;
    const vx = -uz, vz = ux, Q = [];
    for (const [a, b] of [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2]]) Q.push([ox + ux * a + vx * b, oz + uz * a + vz * b]);
    if (area(Q) < 0) Q.reverse();
    out.buildings.push({ n: 'Amelia Earhart Terminal', k: 'terminal2', h: 7.5, lv: 1, p: flat(Q), note: 'placed from public description' });
  }
  out.runways.sort((a, b) => b.len - a.len);
  return out;
}

const args = process.argv.slice(2);
const rawArg = args.indexOf('--raw'), saveArg = args.indexOf('--save');
const raw = rawArg >= 0 ? JSON.parse(fs.readFileSync(args[rawArg + 1], 'utf8')) : await fetchOverpass();
if (saveArg >= 0) fs.writeFileSync(args[saveArg + 1], JSON.stringify(raw));
const data = convert(raw);
fs.writeFileSync(OUT, JSON.stringify(data));
console.log(`[fetch_airport] wrote ${path.relative(process.cwd(), OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(1)} KB): ` +
  `${data.runways.length} runways (${data.runways.map((r) => r.ref + ' ' + r.len + 'x' + r.w + 'm hdg ' + r.hdg).join(', ')}), ` +
  `${data.taxiways.length} taxiways, ${data.aprons.length} aprons, ${data.holds.length} hold lines, ${data.buildings.length} buildings, ` +
  `${data.fences.length} fences, ${data.parking.length} lots, ${data.roads.length} roads`);
