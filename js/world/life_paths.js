// Pedestrian footway graph for the campus crowd (js/world/life.js).
//
// OSM footways / sidewalks / crossings / steps / shared-use paths are snapped into a node graph (shared vertices and
// T-junctions are joined), split into edges at junctions, and every edge is checked against what a person cannot walk
// through: building footprints (overhangs excepted), water / fountain / pool areas and, once the collision world is
// complete (landmarks are built after the world), every sizeable collider (fences, fountains, planters, landmark walls).
// Blocked edges are left out of routing. Each edge also gets a safe lateral range on both sides so people walking off
// the centre line (lanes, side-by-side groups) never brush a wall.
//
// Destinations hang off the graph as leaf edges: building doors (the entrance doors life.js draws, else footway
// dead-ends at a wall), benches and lawn spots. A* (binary heap, typed arrays) finds routes.
//
//   const G = buildFootGraph(data, { footprints, onAnyWay })
//   G.edges[i] = { id, a, b, p, cum, L, nv, hw, latL, latR, mx, mz, cross, steps, blocked, leaf: null|'door'|'bench'|'lawn'|'spot' }
//   G.route(fromNode, toNode, maxExpand) -> Int32Array [edge, dir, edge, dir, ...] | null
//   G.nearestNode(x, z, maxD, filterFn?)   G.addLeaf(node, x, z, kind) -> edge | null
//   G.free(x, z) -> no building / water / (validated) collider at the point
//   G.validate(collision, budgetMs) -> true when the collider pass is finished (call every frame until then)
import { Grid, pointInPoly, segDist2 } from './util.js';

const WALK_T = new Set(['footway', 'path', 'pedestrian', 'steps', 'cycleway']);

export function buildFootGraph(data, helpers) {
  const fps = helpers.footprints || [];
  // ---- solid footprints (overhangs / skywalks with a raised base are passable underneath)
  const fpGrid = new Grid(40);
  for (const f of fps) if (!(f.mh > 0.3)) fpGrid.addBox(f.bb[0], f.bb[1], f.bb[2], f.bb[3], f);
  let lastFp = null;
  const inBld = (x, z) => {
    if (lastFp && x >= lastFp.bb[0] && x <= lastFp.bb[2] && z >= lastFp.bb[1] && z <= lastFp.bb[3] && pointInPoly(x, z, lastFp.p, lastFp.holes)) return lastFp;
    let hit = null;
    fpGrid.query(x, z, 0, (f) => { if (x >= f.bb[0] && x <= f.bb[2] && z >= f.bb[1] && z <= f.bb[3] && pointInPoly(x, z, f.p, f.holes)) { hit = f; return true; } });
    if (hit) lastFp = hit;
    return hit;
  };
  // ---- water
  const wGrid = new Grid(60);
  for (const a of data.areas || []) {
    if (!(a.t === 'water' || a.t === 'pool' || a.t === 'fountain')) continue;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); }
    wGrid.addBox(x0, z0, x1, z1, { p: a.p, holes: a.holes, bb: [x0, z0, x1, z1] });
  }
  const inWater = (x, z) => wGrid.query(x, z, 0, (w) => x >= w.bb[0] && x <= w.bb[2] && z >= w.bb[1] && z <= w.bb[3] && pointInPoly(x, z, w.p, w.holes));
  // ---- colliders (filled in lazily by validate())
  let col = null, colInside = null;
  const colBlock = (x, z) => {
    if (!col) return false;
    let hit = false;
    col.query(x - 0.02, z - 0.02, x + 0.02, z + 0.02, (s) => {
      if (s.minY > 1.3 || s.maxY < 0.45 || s.maxY >= 400) return;
      if (s.type === 1 ? s.r < 0.42 : Math.max(s.maxX - s.minX, s.maxZ - s.minZ) < 1.05) return; // lamp posts, sign poles, trunks: people step round
      if (colInside(s, x, z)) { hit = true; return false; }
    });
    return hit;
  };
  const free = (x, z) => !inBld(x, z) && !inWater(x, z) && !colBlock(x, z);

  // ---- nodes (snap shared vertices within 0.6 m)
  const NX = [], NZ = [];
  const nGrid = new Map(), NC = 1.0;
  const nkey = (ix, iz) => ix * 92821 + iz;
  const findNode = (x, z, tol) => {
    const gx = Math.floor(x / NC), gz = Math.floor(z / NC);
    let best = -1, bd = tol * tol;
    for (let ix = gx - 1; ix <= gx + 1; ix++) for (let iz = gz - 1; iz <= gz + 1; iz++) {
      const l = nGrid.get(nkey(ix, iz)); if (!l) continue;
      for (const n of l) { const d = (NX[n] - x) ** 2 + (NZ[n] - z) ** 2; if (d < bd) { bd = d; best = n; } }
    }
    return best;
  };
  const addNode = (x, z) => {
    const n = NX.length; NX.push(x); NZ.push(z);
    const k = nkey(Math.floor(x / NC), Math.floor(z / NC)); let l = nGrid.get(k); if (!l) nGrid.set(k, (l = [])); l.push(n);
    return n;
  };
  const nodeAt = (x, z) => { const n = findNode(x, z, 0.6); return n >= 0 ? n : addNode(x, z); };

  const ways = [];
  for (const r of data.roads) {
    if (!WALK_T.has(r.t) || !r.p || r.p.length < 4) continue;
    const ids = [];
    for (let i = 0; i < r.p.length; i += 2) { const n = nodeAt(r.p[i], r.p[i + 1]); if (ids[ids.length - 1] !== n) ids.push(n); }
    if (ids.length < 2) continue;
    const w = r.w || (r.t === 'cycleway' ? 2.5 : 2);
    ways.push({ ids, hw: Math.max(0.6, Math.min(w / 2, r.t === 'pedestrian' ? 6 : 3.5)), cross: r.fw === 'crossing', steps: r.t === 'steps', side: r.fw === 'sidewalk' });
  }
  // T-junctions: a way that ends on another way's segment (no shared vertex) gets a node inserted there
  const use = new Int32Array(NX.length);
  for (const w of ways) { const seen = new Set(w.ids); for (const n of seen) use[n]++; }
  const sGrid = new Grid(20);
  ways.forEach((w, wi) => { for (let i = 0; i < w.ids.length - 1; i++) { const a = w.ids[i], b = w.ids[i + 1]; sGrid.addBox(Math.min(NX[a], NX[b]) - 1.5, Math.min(NZ[a], NZ[b]) - 1.5, Math.max(NX[a], NX[b]) + 1.5, Math.max(NZ[a], NZ[b]) + 1.5, [wi, i]); } });
  const inserts = new Map(), connectors = [];
  ways.forEach((w, wi) => {
    for (const end of [0, w.ids.length - 1]) {
      const n = w.ids[end]; if (use[n] !== 1) continue;
      const x = NX[n], z = NZ[n];
      let best = null, bd = 1.3 * 1.3;
      sGrid.query(x, z, 0, ([wj, i]) => {
        if (wj === wi) return;
        const W = ways[wj], a = W.ids[i], b = W.ids[i + 1];
        const d = segDist2(x, z, NX[a], NZ[a], NX[b], NZ[b]);
        if (d < bd) { bd = d; best = [wj, i]; }
      });
      if (!best) continue;
      const W = ways[best[0]], a = W.ids[best[1]], b = W.ids[best[1] + 1];
      const dx = NX[b] - NX[a], dz = NZ[b] - NZ[a], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - NX[a]) * dx + (z - NZ[a]) * dz) / l2));
      const qx = NX[a] + dx * t, qz = NZ[a] + dz * t;
      let m;
      if (t * Math.sqrt(l2) < 0.5) m = a; else if ((1 - t) * Math.sqrt(l2) < 0.5) m = b;
      else { m = bd < 0.36 ? n : addNode(qx, qz); let L = inserts.get(best[0]); if (!L) inserts.set(best[0], (L = [])); L.push({ i: best[1], t, n: m }); }
      if (m !== n) connectors.push({ ids: [n, m], hw: 0.8, cross: false, steps: false, side: false });
    }
  });
  for (const [wi, L] of inserts) {
    const w = ways[wi]; L.sort((p, q) => p.i - q.i || p.t - q.t);
    const out = []; let k = 0;
    for (let i = 0; i < w.ids.length; i++) { out.push(w.ids[i]); while (k < L.length && L[k].i === i) { if (out[out.length - 1] !== L[k].n) out.push(L[k].n); k++; } }
    w.ids = out;
  }
  for (const c of connectors) ways.push(c);
  const use2 = new Int32Array(NX.length);
  for (const w of ways) { use2[w.ids[0]] += 2; use2[w.ids[w.ids.length - 1]] += 2; for (let i = 1; i < w.ids.length - 1; i++) use2[w.ids[i]]++; }

  // ---- edges (split at junctions)
  const edges = [];
  const dup = new Map();
  let nNudged = 0;
  const mkEdge = (ids, w, leaf = null) => {
    const nv = ids.length, p = new Float32Array(nv * 2), cum = new Float32Array(nv);
    let L = 0;
    for (let i = 0; i < nv; i++) { p[2 * i] = NX[ids[i]]; p[2 * i + 1] = NZ[ids[i]]; if (i) { L += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]); cum[i] = L; } }
    if (L < 0.3) return null;
    const a = ids[0], b = ids[nv - 1];
    if (!leaf) { const k = a < b ? a * 1e6 + b : b * 1e6 + a; const o = dup.get(k); if (o !== undefined && Math.abs(edges[o].L - L) < 1) return null; dup.set(k, edges.length); }
    const mi = Math.floor(nv / 2);
    const e = { id: edges.length, a, b, p, cum, L, nv, hw: w.hw, latL: w.hw * 0.6, latR: w.hw * 0.6, mx: (p[2 * mi] + p[2 * (nv - 1 - mi)]) / 2, mz: (p[2 * mi + 1] + p[2 * (nv - 1 - mi) + 1]) / 2,
      cross: !!w.cross, steps: !!w.steps, blocked: 0, leaf, busy: 0, info: null };
    edges.push(e);
    return e;
  };
  // vertices that clip a building corner (OSM footways often cut 0.2-1 m into an outline) move to the nearest clear
  // point; real dead ends into a building (entrances) stay put and fade people out instead (see sA / sB below)
  {
    const endUse = new Uint8Array(NX.length);
    for (const w of ways) { endUse[w.ids[0]] = 1; endUse[w.ids[w.ids.length - 1]] = 1; }
    for (let n = 0; n < NX.length; n++) {
      if (!use2[n] || (endUse[n] && use2[n] === 2) || !(inBld(NX[n], NZ[n]) || inWater(NX[n], NZ[n]))) continue;
      let done = false;
      for (let r = 0.25; r <= 1.5 && !done; r += 0.25) for (let k = 0; k < 16; k++) {
        const th = (k / 16) * Math.PI * 2, x = NX[n] + Math.cos(th) * r, z = NZ[n] + Math.sin(th) * r;
        if (!inBld(x, z) && !inWater(x, z) && !inBld(x + Math.cos(th) * 0.3, z + Math.sin(th) * 0.3)) { NX[n] = x; NZ[n] = z; done = true; nNudged++; break; }
      }
    }
  }
  for (const w of ways) {
    let s = 0;
    for (let k = 1; k < w.ids.length; k++) if (k === w.ids.length - 1 || use2[w.ids[k]] > 1) { mkEdge(w.ids.slice(s, k + 1), w); s = k; }
  }
  let deg = new Int32Array(NX.length);
  for (const e of edges) { deg[e.a]++; deg[e.b]++; }

  // ---- close small gaps: a dead end within 3.5 m of a footway of another connected piece is joined to it
  // (OSM often stops a sidewalk a metre short of the crossing or the next walk)
  {
    const par = new Int32Array(NX.length + 4096); for (let i = 0; i < par.length; i++) par[i] = i;
    const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
    for (const e of edges) uni(e.a, e.b);
    const eg = new Grid(20);
    const idx = (e) => { for (let i = 0; i < e.nv - 1; i++) eg.addBox(Math.min(e.p[2 * i], e.p[2 * i + 2]) - 4, Math.min(e.p[2 * i + 1], e.p[2 * i + 3]) - 4, Math.max(e.p[2 * i], e.p[2 * i + 2]) + 4, Math.max(e.p[2 * i + 1], e.p[2 * i + 3]) + 4, [e, i]); };
    for (const e of edges) idx(e);
    const okLine = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0); for (let d = 0; d <= L; d += 0.4) { const t = L ? d / L : 0, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; if (inBld(x, z) || inWater(x, z)) return false; } return true; };
    const nDead = NX.length;
    for (let n = 0; n < nDead; n++) {
      if (deg[n] !== 1 || n >= par.length) continue;
      const x = NX[n], z = NZ[n];
      let best = null, bd = 3.5 * 3.5;
      eg.query(x, z, 0, ([e, i]) => {
        if (e.dead || find(e.a) === find(n)) return;
        const d = segDist2(x, z, e.p[2 * i], e.p[2 * i + 1], e.p[2 * i + 2], e.p[2 * i + 3]);
        if (d < bd) { bd = d; best = [e, i]; }
      });
      if (!best) { continue; }
      const [e, i] = best, ax = e.p[2 * i], az = e.p[2 * i + 1], bx = e.p[2 * i + 2], bz = e.p[2 * i + 3];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const qx = ax + dx * t, qz = az + dz * t;
      if (!okLine(x, z, qx, qz)) { continue; }
      const dAlong = e.cum[i] + t * Math.sqrt(l2);
      let m;
      if (dAlong < 0.6) m = e.a; else if (dAlong > e.L - 0.6) m = e.b;
      else {                                                          // split e at the projection
        m = addNode(qx, qz);
        const ids0 = [], ids1 = [];
        const vid = (k) => { const vx = e.p[2 * k], vz = e.p[2 * k + 1]; const f = findNode(vx, vz, 0.05); return f >= 0 ? f : addNode(vx, vz); };
        for (let k = 0; k <= i; k++) ids0.push(vid(k));
        ids0.push(m); ids1.push(m);
        for (let k = i + 1; k < e.nv; k++) ids1.push(vid(k));
        ids0[0] = e.a; ids1[ids1.length - 1] = e.b;
        e.dead = true; e.blocked = 9;
        const w = { hw: e.hw, cross: e.cross, steps: e.steps };
        for (const ids of [ids0, ids1]) { const ne = mkEdge(ids, w); if (ne) idx(ne); }
      }
      if (m === n) continue;
      const ce = mkEdge([n, m], { hw: 0.8, cross: false, steps: false });
      if (ce) idx(ce);
      if (m < par.length) uni(n, m);
      deg = new Int32Array(NX.length); for (const q of edges) if (!q.dead) { deg[q.a]++; deg[q.b]++; }
    }
  }
  const nBase = edges.length;

  // ---- point sampling along an edge
  const at = (e, d, out) => {
    let i = 0; while (i < e.nv - 2 && e.cum[i + 1] < d) i++;
    const sl = e.cum[i + 1] - e.cum[i] || 1, t = Math.max(0, Math.min(1, (d - e.cum[i]) / sl));
    const ax = e.p[2 * i], az = e.p[2 * i + 1], bx = e.p[2 * i + 2], bz = e.p[2 * i + 3];
    out[0] = ax + (bx - ax) * t; out[1] = az + (bz - az) * t; out[2] = (bx - ax) / sl; out[3] = (bz - az) / sl;
    return out;
  };
  const Q = [0, 0, 0, 0];
  // centre line check: anything solid on the line blocks the edge (ends at a dead end may touch a wall: doors)
  const checkLine = (e, test) => {
    const skipA = deg[e.a] <= 1 || e.leaf ? 0.9 : 0.3, skipB = deg[e.b] <= 1 || e.leaf ? 0.9 : 0.3;
    if (e.L < skipA + skipB) return false;
    for (let d = skipA; d <= e.L - skipB + 1e-3; d += 0.6) { at(e, Math.min(d, e.L - skipB), Q); if (test(Q[0], Q[1])) return true; }
    return false;
  };
  // safe lateral offset either side (+1 = right of a->b travel): largest clear probe minus a body radius
  const checkLat = (e, test) => {
    const cap = Math.min(3.5, e.hw + 0.3), n = Math.max(2, Math.ceil(e.L / 1.5));
    let sl = cap, sr = cap;
    for (let k = 0; k < n; k++) {
      const d = e.L * (k + 0.5) / n; if (e.L > 2 && (d < 0.5 || d > e.L - 0.5)) continue;
      at(e, d, Q);
      for (const side of [1, -1]) {
        let o = 0.3, ok = 0;
        const lim = side > 0 ? sl : sr;
        for (; o <= Math.min(cap, lim + 0.3) + 1e-3; o += 0.3) {
          const x = Q[0] - Q[3] * o * side, z = Q[1] + Q[2] * o * side;
          if (test(x, z)) break; ok = o;
        }
        if (side > 0) sl = Math.min(sl, ok); else sr = Math.min(sr, ok);
      }
    }
    return [Math.max(0, sl - 0.28), Math.max(0, sr - 0.28)];
  };
  // safe lateral offsets right at both ends (junctions at building corners): [A right, A left, B right, B left]
  const checkEnds = (e, test) => {
    const out = e.ends || (e.ends = [3, 3, 3, 3]);
    for (let end = 0; end < 2; end++) {
      for (const d0 of [0, 0.3, 0.7]) {
        const d = end ? Math.max(0, e.L - d0) : Math.min(e.L, d0);
        at(e, d, Q);
        for (const side of [1, -1]) {
          let ok = 0;
          for (let o = 0.3; o <= 1.8 + 1e-3; o += 0.3) { if (test(Q[0] - Q[3] * o * side, Q[1] + Q[2] * o * side)) break; ok = o; }
          const k = end * 2 + (side > 0 ? 0 : 1);
          out[k] = Math.min(out[k], Math.max(0, ok - 0.28));
        }
      }
    }
  };
  const staticBlock = (x, z) => !!inBld(x, z) || inWater(x, z);
  let nBlocked = 0;
  for (const e of edges) {
    if (e.blocked) continue;
    if (checkLine(e, staticBlock)) { e.blocked = 1; nBlocked++; continue; }
    const [l, r] = checkLat(e, staticBlock); e.latL = Math.min(e.latL, l); e.latR = Math.min(e.latR, r);
    checkEnds(e, staticBlock);
    if (e.cross) { e.latL = Math.min(e.latL, 1.2); e.latR = Math.min(e.latR, 1.2); }
  }

  // ---- adjacency (CSR over unblocked edges) + spatial node grid
  let adjS = null, adjE = null;
  const rebuild = () => {
    deg = new Int32Array(NX.length);
    for (const e of edges) if (!e.blocked) { deg[e.a]++; deg[e.b]++; }
    adjS = new Int32Array(NX.length + 1);
    for (let i = 0; i < NX.length; i++) adjS[i + 1] = adjS[i] + deg[i];
    adjE = new Int32Array(adjS[NX.length]);
    const fill = adjS.slice(0, NX.length);
    for (const e of edges) if (!e.blocked) { adjE[fill[e.a]++] = e.id; adjE[fill[e.b]++] = e.id; }
    // dead ends / leaves usually stop at a wall: lateral offsets taper to the centre line over the last 0.9 m
    for (const e of edges) { e.tA = e.leaf || deg[e.a] <= 1 ? 0.9 : 0; e.tB = e.leaf || deg[e.b] <= 1 ? 0.9 : 0; }
    // footways that end inside a building (an entrance): usable range stops at the first clear point; people fade there
    for (const e of edges) {
      if (e.leaf || e.blocked) continue;
      e.sA = clearFrom(e, 0); e.sB = clearFrom(e, 1);
    }
  };
  function clearFrom(e, end) {
    for (let d = 0; d <= Math.min(2.5, e.L * 0.45); d += 0.1) { at(e, end ? e.L - d : d, Q); if (free(Q[0], Q[1])) return d < 0.05 ? 0 : d + 0.2; }
    return Math.min(2.5, e.L * 0.45);
  }
  rebuild();
  const ngrid = new Grid(25);
  const gridNodes = () => { ngrid.map.clear(); for (let n = 0; n < NX.length; n++) if (deg[n] > 0) ngrid.add(NX[n], NZ[n], n); };
  gridNodes();
  const nearestNode = (x, z, maxD = 30, filter = null) => {
    let best = -1, bd = maxD * maxD;
    ngrid.query(x, z, maxD, (n) => { if (deg[n] === 0 || (filter && !filter(n))) return; const d = (NX[n] - x) ** 2 + (NZ[n] - z) ** 2; if (d < bd) { bd = d; best = n; } });
    return best;
  };
  const lineFree = (x0, z0, x1, z1, skip0 = 0, skip1 = 0) => {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 1e-3) return true;
    for (let d = skip0; d <= L - skip1 + 1e-3; d += 0.4) { const t = Math.min(1, d / L), x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; if (!free(x, z)) return false; }
    return true;
  };
  // destination leaf: straight connector from a graph node to (x, z)
  const addLeaf = (from, x, z, kind, info = null, skipEnd = 0) => {
    if (!lineFree(NX[from], NZ[from], x, z, 0.2, skipEnd)) return null;
    const n = addNode(x, z);
    const e = mkEdge([from, n], { hw: 0.6, cross: false, steps: false }, kind);
    if (!e) return null;
    e.latL = e.latR = 0.12; e.info = info;
    return e;
  };

  // ---- A*
  let G = new Float64Array(0), F = new Float64Array(0), stamp = new Int32Array(0), via = new Int32Array(0), closed = new Int32Array(0), gen = 0;
  const heap = [];
  const push = (n, f) => { heap.push(n); F[n] = f; let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (F[heap[p]] <= F[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && F[heap[l]] < F[heap[m]]) m = l; if (r < heap.length && F[heap[r]] < F[heap[m]]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const route = (from, to, maxExpand = 5000) => {
    if (from < 0 || to < 0) return null;
    if (from === to) return new Int32Array(0);
    if (G.length < NX.length) { G = new Float64Array(NX.length); F = new Float64Array(NX.length); stamp = new Int32Array(NX.length); via = new Int32Array(NX.length); closed = new Int32Array(NX.length); }
    gen++; heap.length = 0;
    const tx = NX[to], tz = NZ[to];
    stamp[from] = gen; G[from] = 0; via[from] = -1; push(from, Math.hypot(NX[from] - tx, NZ[from] - tz));
    let exp = 0;
    while (heap.length) {
      const n = pop();
      if (closed[n] === gen) continue;
      closed[n] = gen;
      if (n === to) break;
      if (++exp > maxExpand) return null;
      for (let k = adjS[n]; k < adjS[n + 1]; k++) {
        const e = edges[adjE[k]], m = e.a === n ? e.b : e.a;
        if (closed[m] === gen) continue;
        if (e.leaf && m !== to) continue;                     // leaves are destinations, never shortcuts
        const g = G[n] + e.L * (e.steps ? 1.25 : e.cross ? 1.1 : 1);
        if (stamp[m] !== gen || g < G[m]) { stamp[m] = gen; G[m] = g; via[m] = e.id; push(m, g + Math.hypot(NX[m] - tx, NZ[m] - tz)); }
      }
    }
    if (closed[to] !== gen) return null;
    const out = [];
    for (let n = to; n !== from;) { const e = edges[via[n]]; const pn = e.a === n ? e.b : e.a; out.push(e.id, e.a === pn ? 1 : -1); n = pn; }
    const r = new Int32Array(out.length);
    for (let i = 0; i < out.length; i += 2) { r[i] = out[out.length - 2 - i]; r[i + 1] = out[out.length - 1 - i]; }
    return r;
  };

  // ---- lazy collider pass (landmarks, fences, fountains, planters ... are registered after the world is built)
  let vi = 0, vDone = false, nColBlocked = 0, nObs = 0;
  // posts / trunks / bollards on the walkway: people weave round them (e.obs = [s, lateral (+ = right of a->b), radius, ...])
  const smallObstacles = (e) => {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (let i = 0; i < e.p.length; i += 2) { x0 = Math.min(x0, e.p[i]); x1 = Math.max(x1, e.p[i]); z0 = Math.min(z0, e.p[i + 1]); z1 = Math.max(z1, e.p[i + 1]); }
    const pad = Math.max(e.latL, e.latR) + 0.8, obs = [];
    col.query(x0 - pad, z0 - pad, x1 + pad, z1 + pad, (s) => {
      if (s.minY > 1.3 || s.maxY < 0.45 || s.maxY >= 400) return;
      let cx, cz, r;
      if (s.type === 1) { if (s.r >= 0.42) return; cx = s.x; cz = s.z; r = s.r; }
      else { const w = s.maxX - s.minX, d = s.maxZ - s.minZ; if (Math.max(w, d) >= 1.05) return; cx = (s.minX + s.maxX) / 2; cz = (s.minZ + s.maxZ) / 2; r = Math.hypot(w, d) / 2; }
      // project onto the polyline
      let best = 1e9, bs = 0, bl = 0;
      for (let i = 0; i < e.nv - 1; i++) {
        const ax = e.p[2 * i], az = e.p[2 * i + 1], dx = e.p[2 * i + 2] - ax, dz = e.p[2 * i + 3] - az, L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / L2)), px = ax + dx * t, pz = az + dz * t, dd = (cx - px) ** 2 + (cz - pz) ** 2;
        if (dd < best) { const sl = Math.sqrt(L2); best = dd; bs = e.cum[i] + t * sl; bl = (-(cx - ax) * dz + (cz - az) * dx) / sl; }
      }
      if (Math.sqrt(best) > pad || bs < 0.2 || bs > e.L - 0.2) return;
      obs.push(bs, bl, r);
    });
    if (obs.length) { e.obs = obs; nObs += obs.length / 3; }
  };
  const validate = (collision, budgetMs = 2) => {
    if (vDone) return true;
    if (!collision || typeof collision.query !== 'function') return false;
    col = collision; colInside = collision.constructor.inside;
    const t0 = performance.now();
    while (vi < edges.length && performance.now() - t0 < budgetMs) {
      for (let k = 0; k < 40 && vi < edges.length; k++, vi++) {
        const e = edges[vi]; if (e.blocked) continue;
        if (checkLine(e, colBlock)) { e.blocked = 2; nColBlocked++; continue; }
        const [l, r] = checkLat(e, colBlock); e.latL = Math.min(e.latL, l); e.latR = Math.min(e.latR, r);
        checkEnds(e, colBlock);
        smallObstacles(e);
      }
    }
    if (vi >= edges.length) { vDone = true; rebuild(); gridNodes(); }
    return vDone;
  };

  return {
    NX, NZ, edges, nBase, at, free, inBld, inWater, lineFree, nearestNode, addLeaf, route, validate, rebuild: () => { rebuild(); gridNodes(); },
    deg: () => deg, adj: (n, fn) => { for (let k = adjS[n]; k < adjS[n + 1]; k++) fn(edges[adjE[k]]); },
    get validated() { return vDone; },
    stats: () => ({ nudged: nNudged, nodes: NX.length, edges: edges.length, blockedStatic: nBlocked, blockedColliders: nColBlocked, obstacles: nObs, leaves: edges.length - nBase }),
  };
}
