// 2.5D collision world: vertical prisms (polygons / circles) in a uniform spatial hash.
// The player is a vertical cylinder; prisms whose top is within STEP of the feet are walkable surfaces.

const CELL = 16;
export const STEP = 0.5;

export class CollisionWorld {
  constructor() {
    this.cells = new Map();
    this.shapes = [];
    this._stamp = 0;
  }

  _key(ix, iz) { return ix * 73856093 ^ iz * 19349663; }

  _insert(s) {
    s.id = this.shapes.length;
    s.mark = 0;
    this.shapes.push(s);
    const x0 = Math.floor(s.minX / CELL), x1 = Math.floor(s.maxX / CELL);
    const z0 = Math.floor(s.minZ / CELL), z1 = Math.floor(s.maxZ / CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 4000) return; // absurdly large shape: ignore
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = this._key(ix, iz);
        let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        c.push(s);
      }
    }
  }

  addPolygon(p, minY = 0, maxY = 10) {
    const n = p.length >> 1;
    if (n < 3) return;
    const xs = new Float32Array(n), zs = new Float32Array(n);
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = +p[2 * i], z = +p[2 * i + 1];
      xs[i] = x; zs[i] = z;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    if (!Number.isFinite(minX)) return;
    this._insert({ type: 0, xs, zs, n, minX, minZ, maxX, maxZ, minY, maxY });
  }

  addCircle(x, z, r, minY = 0, maxY = 10) {
    if (![x, z, r].every(Number.isFinite)) return;
    this._insert({ type: 1, x, z, r, minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, minY, maxY });
  }

  addBox(cx, cz, w, d, rotY = 0, minY = 0, maxY = 10) {
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const hw = w / 2, hd = d / 2;
    const pts = [];
    for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
      // three.js rotation about +y: x' = x cos + z sin, z' = -x sin + z cos
      pts.push(cx + lx * c + lz * s, cz - lx * s + lz * c);
    }
    this.addPolygon(pts, minY, maxY);
  }

  // Iterate unique shapes overlapping an AABB.
  query(minX, minZ, maxX, maxZ, fn) {
    const stamp = ++this._stamp;
    const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const c = this.cells.get(this._key(ix, iz));
        if (!c) continue;
        for (let i = 0; i < c.length; i++) {
          const s = c[i];
          if (s.mark === stamp) continue;
          s.mark = stamp;
          if (s.maxX < minX || s.minX > maxX || s.maxZ < minZ || s.minZ > maxZ) continue;
          if (fn(s) === false) return;
        }
      }
    }
  }

  static inside(s, x, z) {
    if (s.type === 1) { const dx = x - s.x, dz = z - s.z; return dx * dx + dz * dz <= s.r * s.r; }
    let c = false;
    const { xs, zs, n } = s;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      if ((zs[i] > z) !== (zs[j] > z) && x < ((xs[j] - xs[i]) * (z - zs[i])) / (zs[j] - zs[i]) + xs[i]) c = !c;
    }
    return c;
  }

  // Highest walkable surface under (x,z) not higher than feetY + STEP.
  groundAt(x, z, feetY, r = 0.3) {
    let g = 0;
    this.query(x - r, z - r, x + r, z + r, (s) => {
      if (s.maxY > g && s.maxY <= feetY + STEP + 1e-3 && s.maxY < 400 && CollisionWorld.inside(s, x, z)) g = s.maxY;
    });
    return g;
  }

  // Is the point inside any solid at height y?
  solidAt(x, y, z) {
    let hit = false;
    this.query(x, z, x, z, (s) => {
      if (y >= s.minY && y <= s.maxY && CollisionWorld.inside(s, x, z)) { hit = true; return false; }
    });
    return hit;
  }

  // Push a cylinder (pos = feet) out of blocking prisms. Mutates pos. Returns true if collided.
  resolve(pos, r, height) {
    let collided = false;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      this.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r, (s) => {
        if (s.maxY <= pos.y + STEP || s.minY >= pos.y + height) return; // walkable top or overhead
        if (s.type === 1) {
          const dx = pos.x - s.x, dz = pos.z - s.z;
          const d = Math.hypot(dx, dz), m = s.r + r;
          if (d < m) {
            const k = d > 1e-6 ? (m - d) / d : 0;
            if (d > 1e-6) { pos.x += dx * k; pos.z += dz * k; } else pos.x += m;
            moved = collided = true;
          }
          return;
        }
        // polygon: nearest point on boundary
        const { xs, zs, n } = s;
        let best = Infinity, bx = 0, bz = 0;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const ax = xs[j], az = zs[j], ex = xs[i] - ax, ez = zs[i] - az;
          const L = ex * ex + ez * ez || 1e-9;
          let t = ((pos.x - ax) * ex + (pos.z - az) * ez) / L;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const px = ax + ex * t, pz = az + ez * t;
          const d = (pos.x - px) ** 2 + (pos.z - pz) ** 2;
          if (d < best) { best = d; bx = px; bz = pz; }
        }
        const d = Math.sqrt(best);
        const ins = CollisionWorld.inside(s, pos.x, pos.z);
        if (ins || d < r) {
          let nx = pos.x - bx, nz = pos.z - bz;
          const L = Math.hypot(nx, nz) || 1e-6;
          nx /= L; nz /= L;
          if (ins) { nx = -nx; nz = -nz; }
          const push = ins ? d + r : r - d;
          pos.x += nx * push; pos.z += nz * push;
          moved = collided = true;
        }
      });
      if (!moved) break;
    }
    return collided;
  }

  // March from a to b (Vector3s); returns fraction [0..1] of the first solid hit (for camera booms).
  march(a, b, steps = 24) {
    // sample at least every 8 cm, so thin walls and door screens can't slip between two samples
    steps = Math.max(steps, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.08));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (this.solidAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return (i - 1) / steps;
    }
    return 1;
  }
}
