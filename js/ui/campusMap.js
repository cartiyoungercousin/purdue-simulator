// Campus plan rendering shared by the minimap and the full-screen map.
// World units are meters (x east, z south). All drawing functions expect the 2D context
// transform to already map world meters -> pixels; `ppm` (pixels per meter) is used for hairlines.
import { splitName } from './dom.js';

export const MAP_COLORS = {
  bg: '#e3e0c2',
  grass: '#b3c886', park: '#a5bf78', wood: '#8caa62', pitch: '#8dbb5e', track: '#cb7a5b', court: '#7fa79d',
  sand: '#ead9a8', water: '#8fc0da', pool: '#74b3d6', fountain: '#6fb0d4', parking: '#d6cfc0', lot: '#d6cfc0',
  plaza: '#ecd9bd', dirt: '#dcc79d',
  road: '#fffdf5', roadMinor: '#fffdf5', service: '#f5f0e2', foot: '#f7e6c3', steps: '#d9bd8c', casing: '#b7a98c',
  taxiway: '#bdb8ab', runway: '#8d8b86',
  rail: '#6d5f52', stream: '#8fc0da',
  bldg: '#cdb09a', bldgUniv: '#b9644b', bldgEdge: '#7d4030', shadow: 'rgba(74,52,28,0.30)',
  lm: '#e2b21f', lmEdge: '#5e430c',
  tree: 'rgba(92,132,62,0.55)',
};

const ROAD_STYLE = {
  motorway: 'road', trunk: 'road', primary: 'road', secondary: 'road', tertiary: 'roadMinor',
  residential: 'roadMinor', unclassified: 'roadMinor', living_street: 'roadMinor', service: 'service', track: 'service',
  footway: 'foot', path: 'foot', pedestrian: 'foot', cycleway: 'foot', steps: 'steps', bridleway: 'foot',
};
const ROAD_ORDER = ['foot', 'steps', 'service', 'roadMinor', 'road', 'taxiway', 'runway'];

function bbox(p) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i], z = p[i + 1];
    if (x < a) a = x; if (x > c) c = x;
    if (z < b) b = z; if (z > d) d = z;
  }
  return [a, b, c, d];
}
function areaCentroid(p) {
  let A = 0, cx = 0, cz = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x0 = p[2 * i], z0 = p[2 * i + 1], x1 = p[2 * j], z1 = p[2 * j + 1];
    const cr = x0 * z1 - x1 * z0;
    A += cr; cx += (x0 + x1) * cr; cz += (z0 + z1) * cr;
  }
  A *= 0.5;
  if (Math.abs(A) < 1e-6) { const bb = bbox(p); return { area: 0, cx: (bb[0] + bb[2]) / 2, cz: (bb[1] + bb[3]) / 2 }; }
  return { area: Math.abs(A), cx: cx / (6 * A), cz: cz / (6 * A) };
}

/** Pre-processes campus.json into drawable features + label candidates. */
export function buildCampusModel(data) {
  const b = data.bounds || [-1700, -1100, 1000, 1200];
  const pad = 60;
  const model = {
    minx: b[0] - pad, minz: b[1] - pad, maxx: b[2] + pad, maxz: b[3] + pad,
    areas: [], roads: {}, buildings: [], rails: data.rails || [], streams: data.streams || [], trees: data.trees || [], labels: [],
  };
  for (const a of data.areas || []) if (a.p && a.p.length >= 6) model.areas.push({ t: a.t, p: a.p, holes: a.holes, bb: bbox(a.p) });
  for (const r of data.roads || []) {
    if (!r.p || r.p.length < 4) continue;
    const st = ROAD_STYLE[(r.t || '').replace(/_link$/, '')] || 'service';
    (model.roads[st] ||= []).push({ p: r.p, w: r.w || 4, bb: bbox(r.p) });
  }
  for (const bd of data.buildings || []) {
    if (!bd.p || bd.p.length < 6) continue;
    const ac = areaCentroid(bd.p);
    const f = { p: bd.p, holes: bd.holes, lm: bd.lm, k: bd.k, bb: bbox(bd.p), area: ac.area };
    model.buildings.push(f);
    if (bd.n && (ac.area > 350 || bd.lm)) {
      const { name, code } = splitName(bd.n);
      model.labels.push({ name, code, x: ac.cx, z: ac.cz, area: ac.area, lm: !!bd.lm });
    }
  }
  // merge multi-part buildings that share a name (e.g. stadium stands) -> keep largest
  const seen = new Map();
  for (const l of model.labels) {
    const prev = seen.get(l.name);
    if (!prev || l.area > prev.area) seen.set(l.name, l);
  }
  model.labels = [...seen.values()].sort((a, b2) => (b2.lm - a.lm) || (b2.area - a.area));
  // label POIs (stadiums, fountains, parks) on the full map too
  for (const p of data.pois || []) if (p.n && (p.t === 'stadium' || p.t === 'park')) model.labels.push({ name: p.n, code: '', x: p.x, z: p.z, area: 2000, poi: true });
  return model;
}

/** KLAF sits well outside the campus tile, so it gets a map of its own that both maps draw as a second piece. */
export function buildAirportModel(a) {
  const [x0, z0, x1, z1] = bbox(a.aerodrome.p);
  const m = buildCampusModel({ bounds: [x0, z0, x1, z1], areas: [{ t: 'grass', p: a.aerodrome.p }, ...a.aprons.map((o) => ({ t: 'parking', p: o.p })), ...a.parking.map((o) => ({ t: 'parking', p: o.p }))], roads: a.roads, buildings: a.buildings });
  m.roads.taxiway = a.taxiways.map((t) => ({ p: t.p, w: t.w, bb: bbox(t.p) }));
  m.roads.runway = a.runways.map((r) => { const p = [...r.a, ...r.b]; return { p, w: r.w, bb: bbox(p) }; });
  return m;
}

const visible = (bb, v) => !(bb[2] < v[0] || bb[0] > v[2] || bb[3] < v[1] || bb[1] > v[3]);

function polyPath(ctx, p, dx = 0, dz = 0) {
  ctx.moveTo(p[0] + dx, p[1] + dz);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] + dx, p[i + 1] + dz);
  ctx.closePath();
}

/**
 * Draws the campus. ctx transform must map meters -> px. view = [minx, minz, maxx, maxz] in meters.
 */
export function drawCampus(ctx, model, view, ppm, opts = {}) {
  const C = MAP_COLORS;
  const hair = 1 / ppm;
  // areas (sorted largest first in data)
  for (const a of model.areas) {
    if (!visible(a.bb, view)) continue;
    const col = C[a.t];
    if (!col) continue;
    ctx.fillStyle = col;
    ctx.beginPath();
    polyPath(ctx, a.p);
    if (a.holes) for (const hp of a.holes) polyPath(ctx, hp);
    ctx.fill(a.holes ? 'evenodd' : 'nonzero');
  }
  // streams
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (model.streams.length) {
    ctx.strokeStyle = C.stream; ctx.lineWidth = Math.max(3, 1.5 * hair);
    ctx.beginPath();
    for (const p of model.streams) { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); }
    ctx.stroke();
  }
  // roads, grouped by style, minor first; streets get a brown casing line underneath so they read as roads on pale ground
  for (const st of ['service', 'roadMinor', 'road']) {
    const list = model.roads[st];
    if (!list) continue;
    const by = new Map();
    for (const r of list) { if (!visible(r.bb, view)) continue; const k = Math.round((Math.max(r.w, 1.4 * hair) + 2 * Math.max(0.5, 0.9 * hair)) * 2) / 2; let a = by.get(k); if (!a) by.set(k, (a = [])); a.push(r.p); }
    ctx.strokeStyle = C.casing;
    for (const [w, arr] of by) { ctx.lineWidth = w; ctx.beginPath(); for (const p of arr) { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); } ctx.stroke(); }
  }
  for (const st of ROAD_ORDER) {
    const list = model.roads[st];
    if (!list) continue;
    ctx.strokeStyle = C[st];
    // batch by width bucket
    const buckets = new Map();
    for (const r of list) {
      if (!visible(r.bb, view)) continue;
      const w = Math.max(r.w, 1.4 * hair);
      const key = Math.round(w * 2) / 2;
      let arr = buckets.get(key); if (!arr) buckets.set(key, (arr = []));
      arr.push(r);
    }
    for (const [w, arr] of buckets) {
      ctx.lineWidth = w;
      ctx.beginPath();
      for (const r of arr) { const p = r.p; ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); }
      ctx.stroke();
    }
  }
  // rails
  if (model.rails.length) {
    ctx.strokeStyle = C.rail; ctx.lineWidth = Math.max(1.6, 1.2 * hair);
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    for (const p of model.rails) { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // trees (tiny canopies)
  if (opts.trees !== false && model.trees.length) {
    const t = model.trees;
    ctx.fillStyle = C.tree;
    ctx.beginPath();
    const r = Math.max(2.4, 1.2 * hair);
    for (let i = 0; i < t.length; i += 2) {
      const x = t[i], z = t[i + 1];
      if (x < view[0] || x > view[2] || z < view[1] || z > view[3]) continue;
      ctx.moveTo(x + r, z); ctx.arc(x, z, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  // building shadows
  ctx.fillStyle = C.shadow;
  ctx.beginPath();
  const so = Math.max(1.6, 2 * hair);
  for (const b of model.buildings) if (visible(b.bb, view)) polyPath(ctx, b.p, so, so);
  ctx.fill();
  // buildings
  ctx.lineWidth = Math.max(0.5, hair);
  for (const b of model.buildings) {
    if (!visible(b.bb, view)) continue;
    ctx.beginPath();
    polyPath(ctx, b.p);
    if (b.holes) for (const hp of b.holes) polyPath(ctx, hp);
    ctx.fillStyle = b.lm ? C.lm : b.k === 'univ' ? C.bldgUniv : C.bldg;
    ctx.strokeStyle = b.lm ? C.lmEdge : C.bldgEdge;
    ctx.fill(b.holes ? 'evenodd' : 'nonzero');
    ctx.stroke();
  }
}

/** Renders the whole campus once to an offscreen canvas (~1.4-1.5 px/m, max 4096 px per side). */
export function prerenderCampus(model) {
  const wM = model.maxx - model.minx, hM = model.maxz - model.minz;
  let s = Math.min(1.5, 4096 / wM, 4096 / hM, Math.sqrt(12e6 / (wM * hM)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(wM * s);
  canvas.height = Math.ceil(hM * s);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = MAP_COLORS.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(s, 0, 0, s, -model.minx * s, -model.minz * s);
  drawCampus(ctx, model, [model.minx, model.minz, model.maxx, model.maxz], s);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { canvas, s, minx: model.minx, minz: model.minz };
}

/** Drawn icons as canvas images (decoded once). Returns null until ready. */
const imgs = new Map();
export function iconImage(name, svg) {
  let e = imgs.get(name);
  if (!e) {
    const im = new Image(); e = { im, ok: false }; imgs.set(name, e);
    im.onload = () => { e.ok = true; };
    im.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" '));
  }
  return e.ok ? e.im : null;
}

/** Small gold locomotive glyph for collectibles, drawn centred at 0,0 in px. */
export function drawTrainGlyph(ctx, x, y, size, color = '#daaa00') {
  const k = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = '#241e19';
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.rect(-7, -3, 9, 5); // boiler
  ctx.rect(2, -6, 6, 8); // cab
  ctx.rect(-5, -7, 2.4, 4); // stack
  ctx.moveTo(-7, 2); ctx.lineTo(-10, 4); ctx.lineTo(-7, 4); // cow catcher
  ctx.fill();
  ctx.beginPath();
  for (const wx of [-4.5, 0.5, 5.5]) { ctx.moveTo(wx + 2, 4.5); ctx.arc(wx, 4.5, 2, 0, Math.PI * 2); }
  ctx.fill();
  ctx.restore();
}
