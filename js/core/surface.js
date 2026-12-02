// What is underfoot? Answers 'concrete' | 'brick' | 'asphalt' | 'grass' | 'stone' | 'wood' from the map data,
// so footsteps (and anything else) can sound and behave right. Spatial hash; one query costs a handful of tests.
const CELL = 16;
const FOOT = new Set(['footway', 'path', 'cycleway', 'pedestrian', 'bridleway', 'track', 'corridor']);
const AREA = { grass: 'grass', park: 'grass', wood: 'grass', pitch: 'grass', dirt: 'grass', sand: 'grass',
  plaza: 'brick', parking: 'asphalt', lot: 'asphalt', court: 'asphalt', track: 'asphalt', fountain: 'stone', pool: 'stone' };

export function createSurfaceMap(data) {
  const roads = new Map(), areas = new Map();
  const key = (cx, cz) => cx * 100003 + cz;
  const put = (map, x0, z0, x1, z1, v) => {
    const a = Math.floor(x0 / CELL), b = Math.floor(x1 / CELL), c = Math.floor(z0 / CELL), d = Math.floor(z1 / CELL);
    if ((b - a + 1) * (d - c + 1) > 6000) return;           // skip absurdly large shapes
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) {
      const k = key(i, j); let l = map.get(k); if (!l) map.set(k, (l = [])); l.push(v);
    }
  };
  for (const r of data.roads || []) {
    const p = r.p, h = (r.w || 3) / 2 + 0.4;
    const kind = r.t === 'steps' ? 'stone' : FOOT.has(r.t) ? (r.t === 'pedestrian' ? 'brick' : 'concrete') : 'asphalt';
    for (let i = 0; i + 3 < p.length; i += 2) {
      const s = { ax: p[i], az: p[i + 1], bx: p[i + 2], bz: p[i + 3], h2: h * h, kind, foot: kind !== 'asphalt' };
      put(roads, Math.min(s.ax, s.bx) - h, Math.min(s.az, s.bz) - h, Math.max(s.ax, s.bx) + h, Math.max(s.az, s.bz) + h, s);
    }
  }
  (data.areas || []).forEach((a, idx) => {
    const kind = AREA[a.t]; if (!kind) return;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); }
    put(areas, x0, z0, x1, z1, { idx, kind, p: a.p, holes: a.holes });
  });

  const inPoly = (p, x, z) => {
    let c = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };

  return {
    at(x, z, y = 0) {
      if (y > 1.2) return 'stone';      // stairs, terraces, rooftops
      const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
      // roads/paths first (they run over lawns); footways beat roads where they overlap (sidewalks)
      let best = null;
      for (const s of roads.get(k) || []) {
        const dx = s.bx - s.ax, dz = s.bz - s.az, L = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L));
        const ex = s.ax + dx * t - x, ez = s.az + dz * t - z;
        if (ex * ex + ez * ez <= s.h2) { best = s.kind; if (s.foot) break; }
      }
      if (best) return best;
      // smallest (last, since areas are sorted largest first) containing area wins
      let area = null;
      for (const a of areas.get(k) || []) {
        if ((!area || a.idx > area.idx) && inPoly(a.p, x, z) && !(a.holes || []).some((h) => inPoly(h, x, z))) area = a;
      }
      if (area) return area.kind;
      if (y > 0.25) return 'stone';     // terraces, steps, rooftops, plinths
      return 'grass';
    },
  };
}
