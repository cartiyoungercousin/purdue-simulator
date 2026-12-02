// Procedural textures, generated per-pixel into RGBA DataTextures (no premultiplied-alpha issues,
// works headless, mipmapped, anisotropic). All tile seamlessly. Cached per anisotropy level.
import * as THREE from 'three';
import { rng, hash1 } from './util.js';

let CACHE = null;

// ---------- tileable value noise ----------
function lattice(period, seed) {
  const r = rng(seed);
  const g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return { g, period };
}
function vnoise(L, u, v) {
  // u,v in lattice units, wraps at period
  const P = L.period;
  const xi = Math.floor(u), yi = Math.floor(v);
  const fx = u - xi, fy = v - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % P) + P) % P, y0 = ((yi % P) + P) % P;
  const x1 = (x0 + 1) % P, y1 = (y0 + 1) % P;
  const g = L.g;
  const a = g[y0 * P + x0], b = g[y0 * P + x1], c = g[y1 * P + x0], d = g[y1 * P + x1];
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
// fbm over [0,1)^2 tile coordinates
function makeFbm(basePeriod, octaves, seed) {
  const ls = [];
  for (let o = 0; o < octaves; o++) ls.push(lattice(basePeriod << o, seed + o * 17.13));
  return (x, y) => {
    let s = 0, a = 0.5, n = 0;
    for (let o = 0; o < octaves; o++) {
      const L = ls[o];
      s += a * vnoise(L, x * L.period, y * L.period);
      n += a; a *= 0.5;
    }
    return s / n;
  };
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function makeTex(size, fn, { srgb = true, aniso = 4 } = {}) {
  const data = new Uint8Array(size * size * 4);
  const px = [0, 0, 0, 1];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      px[3] = 1;
      fn(x, y, px);
      const i = (y * size + x) * 4;
      data[i] = clamp01(px[0]) * 255;
      data[i + 1] = clamp01(px[1]) * 255;
      data[i + 2] = clamp01(px[2]) * 255;
      data[i + 3] = clamp01(px[3]) * 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// Draw a tileable random-walk crack into a float buffer.
function crack(buf, size, r, len, strength) {
  let x = r() * size, y = r() * size, a = r() * Math.PI * 2;
  for (let i = 0; i < len; i++) {
    a += (r() - 0.5) * 0.7;
    x += Math.cos(a); y += Math.sin(a);
    const ix = ((Math.round(x) % size) + size) % size, iy = ((Math.round(y) % size) + size) % size;
    buf[iy * size + ix] = Math.max(buf[iy * size + ix], strength);
    if (r() < 0.02) crack(buf, size, () => r(), len * 0.3 | 0, strength * 0.7);
  }
}

export function getTextures(ctx) {
  const aniso = Math.max(1, Math.min(16, ctx?.quality?.anisotropy || 4));
  if (CACHE && CACHE.aniso === aniso) return CACHE;
  const o = { aniso };
  const opt = { aniso };

  // ---- BRICK: 1.6 m tile, 8 bricks x 24 courses. RGB = neutral brick multiplier (mortar = absolute colour), A = brick mask.
  {
    const S = 512, courses = 24, bricks = 8, ch = S / courses, bw = S / bricks;
    const fine = makeFbm(64, 2, 11), mid = makeFbm(8, 3, 12);
    o.brick = makeTex(S, (x, y, p) => {
      const c = Math.floor(y / ch);
      const yy = y - c * ch;
      const off = (c % 2) * (bw / 2) + ((c % 6) === 3 ? 0 : 0);
      const xx = (x + off) % S;
      const b = Math.floor(xx / bw);
      const bx = xx - b * bw;
      const d = Math.min(bx, bw - bx, yy, ch - yy);
      const m = clamp01((d - 1.6) / 1.4);
      const h = hash1(b * 131 + c * 977 + 5);
      const h2 = hash1(b * 31 + c * 7 + 99), h3 = hash1(b * 17 + c * 501 + 3);
      let br = 0.66 + 0.26 * h;
      if (h2 < 0.08) br *= 0.62; // dark flashed bricks
      const n = fine(x / S, y / S) - 0.5, nm = mid(x / S, y / S) - 0.5;
      const edge = 0.86 + 0.14 * clamp01(d / 5);
      const v = (br + n * 0.16 + nm * 0.08) * edge;
      const speck = hash1(x * 7919 + y * 104729) < 0.02 ? 0.75 : 1;
      if (m > 0) {
        p[0] = v * (1 + (h3 - 0.5) * 0.2) * speck;
        p[1] = v * (1 + (h2 - 0.5) * 0.16 - (h3 - 0.5) * 0.06) * speck;
        p[2] = v * (1 - (h3 - 0.5) * 0.06) * speck;
      }
      const mc = 0.62 + n * 0.12;
      p[0] = m > 0 ? p[0] * m + mc * (1 - m) : mc;
      p[1] = m > 0 ? p[1] * m + (mc - 0.015) * (1 - m) : mc - 0.015;
      p[2] = m > 0 ? p[2] * m + (mc - 0.04) * (1 - m) : mc - 0.04;
      p[3] = m;
    }, opt);
  }

  // ---- LIMESTONE ashlar: 3 m tile, 5 courses of 0.6 m, blocks 0.75-1.5 m. A = joint mask.
  {
    const S = 512, courses = 5, ch = S / courses;
    const fine = makeFbm(32, 3, 21), band = makeFbm(4, 3, 22), grain = makeFbm(128, 1, 23);
    // per course block splits (in px), widths sum to S
    const splits = [];
    const r = rng(0.777);
    for (let c = 0; c < courses; c++) {
      const s = []; let x = r() * 90;
      const start = x;
      while (x < start + S - 60) { s.push(x % S); x += 128 + Math.floor(r() * 3) * 64; }
      splits.push(s);
    }
    o.stone = makeTex(S, (x, y, p) => {
      const c = Math.min(courses - 1, Math.floor(y / ch));
      const yy = y - c * ch;
      let dj = Math.min(yy, ch - yy);
      let bi = 0;
      const sp = splits[c];
      for (let i = 0; i < sp.length; i++) {
        let dx = Math.abs(x - sp[i]); dx = Math.min(dx, S - dx);
        if (dx < dj) dj = dx;
        if (x >= sp[i]) bi = i + 1;
      }
      const m = clamp01((dj - 0.8) / 1.2);
      const hb = hash1(c * 71 + bi * 13 + 1);
      const n = fine(x / S, y / S) - 0.5;
      const bnd = Math.sin((y / S) * Math.PI * 2 * 14 + band(x / S, y / S) * 9) * 0.5 + 0.5;
      const g = grain(x / S, y / S) - 0.5;
      const v = 0.93 + (hb - 0.5) * 0.08 + n * 0.09 + bnd * 0.035 + g * 0.05;
      const fos = hash1(x * 3301 + y * 7717) < 0.012 ? 0.9 : 1;
      const R = 0.851 * v * fos, G = 0.808 * v * fos, B = 0.71 * v * fos;
      const jc = 0.72;
      p[0] = R * m + jc * (1 - m);
      p[1] = G * m + (jc - 0.02) * (1 - m);
      p[2] = B * m + (jc - 0.05) * (1 - m);
      p[3] = m;
    }, opt);
  }

  // ---- CONCRETE (no joints) 4 m tile, neutral light grey. A = 1
  {
    const S = 256;
    const f = makeFbm(4, 4, 31), sp = makeFbm(64, 2, 32);
    o.concrete = makeTex(S, (x, y, p) => {
      const n = f(x / S, y / S) - 0.5, s = sp(x / S, y / S) - 0.5;
      const v = 0.72 + n * 0.12 + s * 0.08 + (hash1(x * 13 + y * 7177) - 0.5) * 0.05;
      p[0] = v; p[1] = v * 0.985; p[2] = v * 0.95;
    }, opt);
  }

  // ---- SIDEWALK: 1.5 m panel with tooled joints at the border. A = surface mask (0 = joint).
  {
    const S = 256;
    const f = makeFbm(4, 4, 41), sp = makeFbm(32, 2, 42);
    o.sidewalk = makeTex(S, (x, y, p) => {
      const d = Math.min(x, S - 1 - x, y, S - 1 - y);
      const m = clamp01((d - 1.0) / 1.6);
      const n = f(x / S, y / S) - 0.5, s = sp(x / S, y / S) - 0.5;
      const broom = Math.sin(y * 1.9 + n * 6) * 0.012;
      const v = (0.76 + n * 0.1 + s * 0.06 + broom + (hash1(x * 31 + y * 7919) - 0.5) * 0.06) * (0.62 + 0.38 * m);
      p[0] = v; p[1] = v * 0.985; p[2] = v * 0.955; p[3] = m;
    }, opt);
  }

  // ---- ASPHALT: 8 m tile with aggregate, stains, cracks and patches.
  {
    const S = 512;
    const f = makeFbm(4, 4, 51), f2 = makeFbm(16, 2, 52);
    const cr = new Float32Array(S * S);
    const r = rng(0.31);
    for (let i = 0; i < 7; i++) crack(cr, S, r, 120 + r() * 260, 0.5 + r() * 0.5);
    // crack-seal: wide, dark, meandering tar bands (as on State St)
    const seal = new Float32Array(S * S);
    const sealWalk = (x, y, a, len, rad) => {
      for (let i = 0; i < len; i++) {
        a += (r() - 0.5) * 0.5; x += Math.cos(a) * 1.2; y += Math.sin(a) * 1.2;
        const rr = rad * (0.7 + 0.6 * Math.abs(Math.sin(i * 0.07)));
        for (let oy = -3; oy <= 3; oy++) for (let ox = -3; ox <= 3; ox++) {
          const d = Math.hypot(ox, oy); if (d > rr) continue;
          const ix = ((Math.round(x) + ox) % S + S) % S, iy = ((Math.round(y) + oy) % S + S) % S;
          seal[iy * S + ix] = Math.max(seal[iy * S + ix], Math.min(1, (rr - d) / 1.2));
        }
        if (r() < 0.003 && len > 80) sealWalk(x, y, a + (r() < 0.5 ? 1 : -1) * (0.8 + r()), len * 0.35 | 0, rad * 0.8);
      }
    };
    for (let i = 0; i < 2; i++) sealWalk(r() * S, r() * S, r() * 6.28, 220 + r() * 220, 1.6 + r() * 1.1);
    const patches = [];
    for (let i = 0; i < 3; i++) patches.push([r() * S, r() * S, 30 + r() * 70, 20 + r() * 50, r() * 0.06 - 0.03]);
    o.asphalt = makeTex(S, (x, y, p) => {
      const n = f(x / S, y / S) - 0.5, n2 = f2(x / S, y / S) - 0.5;
      const h = hash1(x * 7349 + y * 3571);
      let v = 0.26 + n * 0.07 + n2 * 0.04 + (h - 0.5) * 0.1;
      if (h > 0.985) v += 0.16; // light aggregate
      for (const [px, py, w, hh, dv] of patches) {
        let dx = Math.abs(x - px); dx = Math.min(dx, S - dx);
        let dy = Math.abs(y - py); dy = Math.min(dy, S - dy);
        if (dx < w && dy < hh) v += dv;
      }
      v *= 1 - cr[y * S + x] * 0.55;
      const sl = seal[y * S + x];
      v = v * (1 - sl * 0.85) + (0.1 + (h - 0.5) * 0.02) * sl * 0.85;
      p[0] = v; p[1] = v; p[2] = v * 1.03; p[3] = Math.max(0, 1 - cr[y * S + x]) * (1 - sl * 0.3) + sl * 0.3;
    }, opt);
  }

  // ---- BRICK PAVERS (basket weave), 2 m tile. A = paver mask
  {
    const S = 512, cell = S / 10;
    const f = makeFbm(8, 3, 61);
    o.pavers = makeTex(S, (x, y, p) => {
      const ci = Math.floor(x / cell), cj = Math.floor(y / cell);
      const lx = x - ci * cell, ly = y - cj * cell;
      let d, id;
      if ((ci + cj) % 2 === 0) { const half = cell / 2; const k = ly < half ? 0 : 1; const yy = ly - k * half; d = Math.min(lx, cell - lx, yy, half - yy); id = ci * 41 + cj * 7 + k; }
      else { const half = cell / 2; const k = lx < half ? 0 : 1; const xx = lx - k * half; d = Math.min(xx, half - xx, ly, cell - ly); id = ci * 41 + cj * 7 + k + 500; }
      const m = clamp01((d - 1.2) / 1.3);
      const h = hash1(id * 97 + 3), h2 = hash1(id * 13 + 11);
      const n = f(x / S, y / S) - 0.5;
      let R = 0.6 + h * 0.12, G = 0.57 + h * 0.11, B = 0.52 + h * 0.1;
      if (h2 < 0.15) { R *= 0.82; G *= 0.82; B *= 0.84; }
      else if (h2 > 0.86) { R = 0.66; G = 0.56; B = 0.46; }
      const e = 0.85 + 0.15 * clamp01(d / 4);
      const j = 0.58 + n * 0.1;
      p[0] = (R + n * 0.08) * e * m + j * (1 - m);
      p[1] = (G + n * 0.05) * e * m + (j - 0.03) * (1 - m);
      p[2] = (B + n * 0.04) * e * m + (j - 0.08) * (1 - m);
      p[3] = m;
    }, opt);
  }

  // ---- GRASS: 4 m tile, multi-tone with blade speckle. sRGB greens.
  {
    const S = 512;
    const f = makeFbm(4, 4, 71), f2 = makeFbm(32, 2, 72), clump = makeFbm(16, 2, 73);
    o.grass = makeTex(S, (x, y, p) => {
      const n = f(x / S, y / S), n2 = f2(x / S, y / S), c = clump(x / S, y / S);
      const h = hash1(x * 9173 + y * 6029);
      const blade = (h - 0.5) * 0.22 + (hash1((x >> 1) * 31 + (y >> 2) * 1013) - 0.5) * 0.12;
      let R = 0.27 + (n - 0.5) * 0.11, G = 0.4 + (n - 0.5) * 0.1 + (c - 0.5) * 0.08, B = 0.17 + (c - 0.5) * 0.03;
      // dry patches / yellowing
      const dry = clamp01((n2 - 0.55) * 3);
      R += dry * 0.13; G += dry * 0.05; B += dry * 0.03;
      const s = 1 + blade;
      p[0] = R * s; p[1] = G * s; p[2] = B * s;
      p[3] = clamp01(0.5 + blade * 2);
    }, opt);
  }

  // ---- DIRT: neutral warm brown noise, tinted by vertex colour
  {
    const S = 256;
    const f = makeFbm(4, 4, 81), f2 = makeFbm(64, 1, 82);
    o.dirt = makeTex(S, (x, y, p) => {
      const n = f(x / S, y / S) - 0.5, n2 = f2(x / S, y / S) - 0.5;
      const h = hash1(x * 4567 + y * 8123);
      const v = 0.8 + n * 0.25 + n2 * 0.12 + (h - 0.5) * 0.15 + (h > 0.97 ? 0.15 : 0);
      p[0] = v; p[1] = v * 0.97; p[2] = v * 0.92;
    }, opt);
  }

  // ---- FINE neutral noise (courts, tracks, metal)
  {
    const S = 256;
    const f = makeFbm(8, 3, 91);
    o.fine = makeTex(S, (x, y, p) => {
      const v = 0.86 + (f(x / S, y / S) - 0.5) * 0.12 + (hash1(x * 811 + y * 3203) - 0.5) * 0.1;
      p[0] = p[1] = p[2] = v;
    }, opt);
  }

  // ---- MACRO noise (linear data): large-scale variation, 3 independent channels
  {
    const S = 256;
    const a = makeFbm(4, 5, 101), b = makeFbm(8, 4, 102), c = makeFbm(2, 5, 103);
    o.macro = makeTex(S, (x, y, p) => { p[0] = a(x / S, y / S); p[1] = b(x / S, y / S); p[2] = c(x / S, y / S); }, { aniso, srgb: false });
  }

  // ---- ROOF membrane: 4 m tile, light grey, seams every 1 m
  {
    const S = 256;
    const f = makeFbm(4, 4, 111), f2 = makeFbm(32, 2, 112);
    o.roof = makeTex(S, (x, y, p) => {
      const n = f(x / S, y / S) - 0.5, n2 = f2(x / S, y / S) - 0.5;
      const seam = (x % 64) < 2 ? 0.06 : 0;
      const v = 0.82 + n * 0.16 + n2 * 0.08 + seam + (hash1(x * 977 + y * 131) - 0.5) * 0.08;
      p[0] = v; p[1] = v; p[2] = v * 0.98;
    }, opt);
  }

  // ---- SHINGLES: 2 m tile (u along eave, v up slope); 14 rows, staggered tabs. Neutral grey.
  {
    const S = 512, rows = 14, rh = S / rows, tab = S / 6;
    const f = makeFbm(16, 2, 121);
    o.shingle = makeTex(S, (x, y, p) => {
      const rI = Math.floor(y / rh), yy = y - rI * rh;
      const off = (rI % 2) * tab * 0.5 + (hash1(rI * 7) * 20);
      const xx = (x + off) % S;
      const tI = Math.floor(xx / tab), tx = xx - tI * tab;
      const h = hash1(rI * 131 + tI * 17);
      const gap = tx < 2 ? 0.55 : 1;
      const shadow = 0.6 + 0.4 * clamp01(yy / (rh * 0.35)); // bottom edge (low v) of each row dark
      const gran = (hash1(x * 6271 + y * 3917) - 0.5) * 0.22;
      const v = (0.78 + (h - 0.5) * 0.22 + gran + (f(x / S, y / S) - 0.5) * 0.1) * shadow * gap;
      p[0] = v; p[1] = v; p[2] = v;
    }, opt);
  }

  // ---- LIGHT POOL decal (radial falloff), linear
  {
    const S = 128;
    o.pool = makeTex(S, (x, y, p) => {
      const dx = (x + 0.5) / S - 0.5, dy = (y + 0.5) / S - 0.5;
      const r = Math.sqrt(dx * dx + dy * dy) * 2;
      const v = Math.pow(clamp01(1 - r), 2.2);
      p[0] = v; p[1] = v * 0.82; p[2] = v * 0.55; p[3] = v;
    }, { aniso: 1, srgb: false });
    o.pool.wrapS = o.pool.wrapT = THREE.ClampToEdgeWrapping;
  }

  // ---- ROOM ATLAS for interior-mapped windows: 4 x 2 tiles of 64 px.
  // Top row (v 0.5..1): back-wall decor (alpha = decor coverage). Bottom row (v 0..0.5): furniture
  // silhouettes standing on the floor, tile height = half the room height.
  {
    const TW = 64, W = TW * 4, H = TW * 2;
    const d = new Uint8Array(W * H * 4);
    const rect = (tile, row, x0, y0, x1, y1, c, a = 1) => {
      for (let y = Math.floor(y0 * TW); y < Math.ceil(y1 * TW); y++) for (let x = Math.floor(x0 * TW); x < Math.ceil(x1 * TW); x++) {
        if (x < 0 || y < 0 || x >= TW || y >= TW) continue;
        const k = (((row * TW + y) * W) + tile * TW + x) * 4;
        d[k] = c[0] * 255; d[k + 1] = c[1] * 255; d[k + 2] = c[2] * 255; d[k + 3] = a * 255;
      }
    };
    const r = rng(0.4141);
    // decor row (row 1)
    // 0: bookshelves
    rect(0, 1, 0.08, 0.1, 0.92, 0.88, [0.36, 0.25, 0.16]);
    for (let s = 0; s < 4; s++) {
      const y0 = 0.14 + s * 0.19;
      for (let x = 0.1; x < 0.9; x += 0.035 + r() * 0.03) rect(0, 1, x, y0, x + 0.03, y0 + 0.12 + r() * 0.04, [0.3 + r() * 0.6, 0.2 + r() * 0.5, 0.15 + r() * 0.5]);
    }
    // 1: whiteboard + clock
    rect(1, 1, 0.12, 0.38, 0.88, 0.8, [0.55, 0.55, 0.56]);
    rect(1, 1, 0.14, 0.4, 0.86, 0.78, [0.95, 0.95, 0.94]);
    for (let i = 0; i < 5; i++) rect(1, 1, 0.2 + r() * 0.3, 0.5 + i * 0.05, 0.45 + r() * 0.35, 0.51 + i * 0.05, [0.15, 0.25, 0.6]);
    rect(1, 1, 0.47, 0.84, 0.55, 0.92, [0.92, 0.92, 0.9]);
    // 2: framed pictures
    rect(2, 1, 0.15, 0.45, 0.45, 0.78, [0.2, 0.17, 0.12]); rect(2, 1, 0.17, 0.47, 0.43, 0.76, [0.35, 0.52, 0.62]);
    rect(2, 1, 0.17, 0.47, 0.43, 0.56, [0.32, 0.45, 0.25]);
    rect(2, 1, 0.58, 0.5, 0.82, 0.72, [0.2, 0.17, 0.12]); rect(2, 1, 0.6, 0.52, 0.8, 0.7, [0.75, 0.6, 0.35]);
    // 3: door + coat rack
    rect(3, 1, 0.62, 0.0, 0.88, 0.62, [0.42, 0.3, 0.2]); rect(3, 1, 0.83, 0.28, 0.85, 0.33, [0.8, 0.75, 0.5]);
    rect(3, 1, 0.12, 0.0, 0.14, 0.5, [0.15, 0.15, 0.15]); rect(3, 1, 0.07, 0.38, 0.2, 0.47, [0.45, 0.12, 0.1]);
    // furniture row (row 0), room y 0..0.5 -> tile y 0..1
    // 0: desk + monitor + chair
    rect(0, 0, 0.1, 0.36, 0.9, 0.41, [0.45, 0.33, 0.22]); rect(0, 0, 0.12, 0.0, 0.16, 0.36, [0.25, 0.2, 0.15]); rect(0, 0, 0.84, 0.0, 0.88, 0.36, [0.25, 0.2, 0.15]);
    rect(0, 0, 0.38, 0.41, 0.62, 0.62, [0.06, 0.06, 0.07]); rect(0, 0, 0.4, 0.44, 0.6, 0.6, [0.25, 0.4, 0.55]);
    rect(0, 0, 0.2, 0.0, 0.34, 0.5, [0.1, 0.1, 0.12]);
    // 1: sofa + lamp
    rect(1, 0, 0.1, 0.0, 0.75, 0.28, [0.38, 0.22, 0.2]); rect(1, 0, 0.1, 0.28, 0.75, 0.46, [0.33, 0.19, 0.17]);
    rect(1, 0, 0.84, 0.0, 0.86, 0.75, [0.2, 0.2, 0.2]); rect(1, 0, 0.79, 0.75, 0.91, 0.9, [0.95, 0.85, 0.6]);
    // 2: lab bench with equipment
    rect(2, 0, 0.0, 0.0, 1.0, 0.4, [0.28, 0.3, 0.32]); rect(2, 0, 0.0, 0.4, 1.0, 0.44, [0.12, 0.12, 0.13]);
    rect(2, 0, 0.15, 0.44, 0.3, 0.7, [0.7, 0.72, 0.75]); rect(2, 0, 0.6, 0.44, 0.68, 0.58, [0.3, 0.5, 0.4]);
    // 3: bed + plant (dorm)
    rect(3, 0, 0.05, 0.0, 0.7, 0.25, [0.3, 0.3, 0.45]); rect(3, 0, 0.05, 0.25, 0.7, 0.3, [0.85, 0.85, 0.82]);
    rect(3, 0, 0.82, 0.0, 0.92, 0.18, [0.5, 0.3, 0.2]); rect(3, 0, 0.78, 0.18, 0.96, 0.5, [0.2, 0.42, 0.2]);
    const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    o.room = t;
  }

  CACHE = o;
  return o;
}
