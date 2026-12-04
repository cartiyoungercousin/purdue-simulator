// Procedural tree / shrub / hedge geometry: tapered branching limbs with bark UVs plus leaf (or needle) cards
// clustered on the branch tips. Every geometry shares one vertex format so they all fit one BatchedMesh:
//   position, normal (foliage: bent toward the crown radial), uv (bark: around/along, cards: 0..1 in the atlas cell),
//   color (ambient occlusion), aV = (kind, atlas cell, wind weight, branch random), aCard = card random.
// kind: 0 broadleaf bark, 1 conifer bark, 2 leaf/needle card, 3 clipped hedge surface (world-projected texture).
import * as THREE from 'three';
import { rng } from './util.js';
import { CELL } from './veg_textures.js';

const V3 = THREE.Vector3;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

class VegGeo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.v = []; this.r = []; this.i = []; this.cards = 0; }
  get count() { return this.p.length / 3; }
  vert(p, n, u, v, ao, kind, cell, wind, brnd, crnd) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v); this.c.push(ao, ao, ao);
    this.v.push(kind, cell, wind, brnd); this.r.push(crnd);
    return this.count - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aV', new THREE.Float32BufferAttribute(this.v, 4));
    g.setAttribute('aCard', new THREE.Float32BufferAttribute(this.r, 1));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    g.userData.cards = this.cards;
    return g;
  }
}

// ---------------------------------------------------------------- primitives
const _t = new V3(), _n = new V3(), _b = new V3(), _o = new V3(), _q = new V3(), _tmp = new V3();
// tapered tube along pts (Vector3[]) with radii[], parallel-transport frames, bark uv in metres
function tube(g, pts, radii, sides, kind, winds, brnd, aoFn, barkW = 0.55, barkH = 1.1) {
  const n = pts.length;
  let len = 0;
  const N0 = new V3();
  _t.subVectors(pts[1], pts[0]).normalize();
  N0.set(0, 1, 0); if (Math.abs(_t.y) > 0.9) N0.set(1, 0, 0);
  _n.crossVectors(_t, N0).normalize();
  const rAvg = radii.reduce((a, b) => a + b, 0) / n;
  const rep = Math.max(1, Math.round((Math.PI * 2 * rAvg) / barkW));
  const base = g.count;
  for (let i = 0; i < n; i++) {
    const tNew = new V3();
    if (i === 0) tNew.subVectors(pts[1], pts[0]); else if (i === n - 1) tNew.subVectors(pts[i], pts[i - 1]); else tNew.subVectors(pts[i + 1], pts[i - 1]);
    tNew.normalize();
    // parallel transport the normal
    _n.addScaledVector(tNew, -_n.dot(tNew)).normalize();
    _b.crossVectors(tNew, _n).normalize();
    if (i > 0) len += pts[i].distanceTo(pts[i - 1]);
    const ao = aoFn(pts[i]);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      _o.copy(_n).multiplyScalar(Math.cos(a)).addScaledVector(_b, Math.sin(a));
      _q.copy(pts[i]).addScaledVector(_o, radii[i]);
      g.vert(_q, _o, (s / sides) * rep, len / barkH, ao, kind, 0, winds[i], brnd, 0);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sides; s++) {
    const a = base + i * row + s, b = a + 1, c = a + row, d = c + 1;
    g.tri(a, c, b); g.tri(b, c, d);
  }
}

// leaf card: base centre at `base`, extends along dir (h), width w across `side`; normal bent toward radial
const _cn = new V3(), _rad = new V3(), _p = new V3();
function card(g, base, dir, side, w, h, cell, radialFn, aoFn, wind, brnd, crnd, bend = 0.7) {
  _cn.crossVectors(side, dir).normalize();
  radialFn(base, _rad);
  if (_cn.dot(_rad) < 0) _cn.negate();
  const corners = [[-0.5, 0, 0, 0], [0.5, 0, 1, 0], [0.5, 1, 1, 1], [-0.5, 1, 0, 1]];
  const i0 = g.count;
  for (const [sx, sy, u, v] of corners) {
    _p.copy(base).addScaledVector(side, sx * w).addScaledVector(dir, sy * h);
    radialFn(_p, _rad);
    _tmp.copy(_cn).multiplyScalar(1 - bend).addScaledVector(_rad, bend).normalize();
    g.vert(_p, _tmp, u, v, aoFn(_p), 2, cell, wind + v * 0.15, brnd, crnd);
  }
  g.tri(i0, i0 + 1, i0 + 2); g.tri(i0, i0 + 2, i0 + 3);
  g.cards++;
}

// random unit vector perpendicular to d
function perp(d, r, out) {
  _tmp.set(r() - 0.5, r() - 0.5, r() - 0.5);
  out.crossVectors(d, _tmp);
  if (out.lengthSq() < 1e-6) out.set(1, 0, 0).cross(d);
  return out.normalize();
}
function rotateAround(v, axis, ang) { return v.applyAxisAngle(axis, ang); }

// ray (p + t d) to ellipsoid (centre C, radii R) exit distance, p assumed inside
function toEnv(p, d, C, R) {
  const ox = (p.x - C.x) / R.x, oy = (p.y - C.y) / R.y, oz = (p.z - C.z) / R.z;
  const dx = d.x / R.x, dy = d.y / R.y, dz = d.z / R.z;
  const a = dx * dx + dy * dy + dz * dz, b = 2 * (ox * dx + oy * dy + oz * dz), c = ox * ox + oy * oy + oz * oz - 1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return 0;
  return Math.max(0, (-b + Math.sqrt(disc)) / (2 * a));
}

// ---------------------------------------------------------------- deciduous (decurrent) tree
// S: { H, forkH, trunkR, cy, rx, ry, n1, a1, n2, n3, lr2, lr3, grav, cell, cardW, cardH, perTip, along, leader }
function deciduous(S, seed) {
  const r = rng(seed);
  const g = new VegGeo();
  const C = new V3(0, S.cy, 0), R = new V3(S.rx, S.ry, S.rx * (S.rz || 1));
  const radial = (p, out) => {
    out.set((p.x - C.x) / R.x, (p.y - C.y) / R.y * 0.8 + 0.12, (p.z - C.z) / R.z);
    if (out.lengthSq() < 1e-4) out.set(0, 1, 0);
    return out.normalize();
  };
  const aoAt = (p) => {
    const q = Math.hypot((p.x - C.x) / R.x, (p.y - C.y) / R.y, (p.z - C.z) / R.z);
    const hT = Math.min(1, Math.max(0, (p.y - (C.y - R.y)) / (2 * R.y)));
    return (0.36 + 0.64 * sm(0.2, 1.0, q)) * (0.82 + 0.18 * hT);
  };
  const woodAO = (p) => Math.min(1, aoAt(p) * 0.9 + 0.12);
  // trunk (+ optional leader)
  const lean = new V3((r() - 0.5) * 0.06, 1, (r() - 0.5) * 0.06).normalize();
  const topY = S.leader ? S.cy + S.ry * 0.35 : S.forkH;
  const tp = [], tr = [], tw = [];
  const nT = S.leader ? 9 : 6;
  for (let i = 0; i < nT; i++) {
    const t = i / (nT - 1);
    const y = -0.15 + (topY + 0.15) * t;
    const wob = Math.sin(t * 5 + seed * 10) * 0.08 * t;
    tp.push(new V3(lean.x * y + wob, y, lean.z * y + wob * 0.5));
    const flare = 1 + 0.45 * Math.exp(-y * 3.2);
    tr.push(S.trunkR * flare * (S.leader ? 1 - 0.75 * t : 1 - 0.28 * t));
    tw.push(0.05 * t);
  }
  tube(g, tp, tr, S.leader ? 11 : 12, 0, tw, r(), woodAO, 0.6, 1.2);
  const trunkAt = (y) => { const t = Math.min(1, Math.max(0, (y + 0.15) / (topY + 0.15))); const i = Math.min(nT - 2, Math.floor(t * (nT - 1))); const f = t * (nT - 1) - i; return { p: tp[i].clone().lerp(tp[i + 1], f), r: tr[i] + (tr[i + 1] - tr[i]) * f }; };

  const golden = Math.PI * (3 - Math.sqrt(5));
  const leafCards = (pos, dir, wind, brnd, n, scale = 1) => {
    for (let k = 0; k < n; k++) {
      const d = dir.clone();
      const ax = perp(d, r, new V3());
      rotateAround(d, ax, (0.35 + r() * 0.75) * (r() < 0.5 ? -1 : 1));
      d.y += S.up ?? 0.25; d.normalize();
      const side = perp(d, r, new V3());
      // prefer sides closer to horizontal so cards present their face to viewers / the sun
      side.y *= 0.5; side.normalize();
      const s = scale * (0.8 + r() * 0.4);
      const b = pos.clone().addScaledVector(d, -S.cardH * s * 0.12);
      card(g, b, d, side, S.cardW * s, S.cardH * s, S.cell, radial, aoAt, wind, brnd, r());
    }
  };

  const branch = (o, d, L, rad, lvl, w0, brnd) => {
    const nseg = lvl === 1 ? 5 : lvl === 2 ? 3 : 2;
    const pts = [o.clone()], rs = [rad], ws = [w0];
    const dir = d.clone();
    const p = o.clone();
    for (let i = 1; i <= nseg; i++) {
      const t = i / nseg;
      dir.y -= S.grav[lvl - 1] * (L / nseg) * 0.15;
      dir.x += (r() - 0.5) * 0.18; dir.z += (r() - 0.5) * 0.18; dir.y += (r() - 0.5) * 0.08;
      dir.normalize();
      p.addScaledVector(dir, L / nseg);
      pts.push(p.clone());
      rs.push(rad * (1 - 0.62 * t));
      ws.push(w0 + (lvl === 1 ? 0.25 : lvl === 2 ? 0.3 : 0.35) * t);
    }
    if (rad > 0.012) tube(g, pts, rs, lvl === 1 ? 7 : lvl === 2 ? 5 : 3, 0, ws, brnd, woodAO);
    const maxL = S.n3 > 0 ? 3 : 2;
    if (lvl >= maxL) {
      leafCards(pts[nseg], dir, ws[nseg], brnd, S.perTip);
      for (let a = 0; a < S.along; a++) {
        const i = 1 + Math.floor(((a + 0.5) / S.along) * (nseg - 1));
        leafCards(pts[i], dir, ws[i], brnd, 1, 0.9);
      }
      return;
    }
    const nc = lvl === 1 ? S.n2 : S.n3;
    for (let k = 0; k < nc; k++) {
      const t = (lvl === 1 ? 0.3 : 0.25) + 0.7 * ((k + 0.3 + r() * 0.4) / nc);
      const fi = t * nseg, i = Math.min(nseg - 1, Math.floor(fi)), f = fi - i;
      const co = pts[i].clone().lerp(pts[i + 1], f);
      const cd = d.clone().lerp(dir, t).normalize();
      const ax = new V3(); perp(cd, r, ax);
      rotateAround(cd, ax, (lvl === 1 ? 0.6 : 0.55) + r() * 0.45);
      // outward + slightly upward bias
      _tmp.set(co.x, 0, co.z); if (_tmp.lengthSq() > 1e-3) cd.addScaledVector(_tmp.normalize(), 0.35);
      cd.y += 0.15; cd.normalize();
      const env = toEnv(co, cd, C, R);
      let cl = Math.min(L * (lvl === 1 ? S.lr2 : S.lr3) * (1.1 - 0.4 * t), env * 0.95);
      if (cl < 0.35) { leafCards(co, cd, ws[i], brnd, Math.max(1, S.perTip - 1)); continue; }
      branch(co, cd, cl, rs[i] * 0.55, lvl + 1, ws[i], lvl === 1 ? r() : brnd);
    }
    // the branch's own tip carries foliage too, and the outer part of the branch is clothed in shoots
    leafCards(pts[nseg], dir, ws[nseg], brnd, Math.max(1, S.perTip - 1));
    const fill = S.fill ?? 0.8;
    const t0 = lvl === 1 ? 0.55 : 0.3;
    const nf = Math.floor((L * (1 - t0)) / fill);
    for (let a = 0; a < nf; a++) {
      const t = t0 + (1 - t0) * ((a + r()) / Math.max(1, nf));
      const fi = t * nseg, i = Math.min(nseg - 1, Math.floor(fi)), f = fi - i;
      leafCards(pts[i].clone().lerp(pts[i + 1], f), dir, ws[i] + (ws[i + 1] - ws[i]) * f, brnd, 1, 0.95);
    }
  };

  for (let i = 0; i < S.n1; i++) {
    const hFrac = S.leader ? 0.12 + 0.78 * (i / S.n1) : r() * 0.15;
    const y = S.leader ? S.forkH + (topY - S.forkH) * hFrac : S.forkH * (0.9 + hFrac);
    const at = trunkAt(Math.min(topY, y));
    const az = i * golden * (S.leader ? 1 : 1.0) + r() * 0.4;
    const el = S.a1 * (S.leader ? 1.15 - 0.4 * hFrac : 1) + (r() - 0.5) * 0.25;
    const d = new V3(Math.sin(el) * Math.cos(az), Math.cos(el), Math.sin(el) * Math.sin(az));
    const L = toEnv(at.p, d, C, R) * (0.78 + r() * 0.15);
    if (L < 0.6) continue;
    branch(at.p, d, L, at.r * (S.leader ? 0.55 : 0.68), 1, 0.06, r());
  }
  if (!S.leader) leafCards(new V3(0, S.cy + S.ry * 0.85, 0), new V3(0, 1, 0), 0.6, r(), 3);
  return g.build();
}

// ---------------------------------------------------------------- conifers
function spruce(S, seed) {
  const r = rng(seed);
  const g = new VegGeo();
  const H = S.H;
  const radial = (p, out) => { out.set(p.x, (p.y - H * 0.35) * 0.25 + 0.35 * Math.hypot(p.x, p.z), p.z); if (out.lengthSq() < 1e-4) out.set(0, 1, 0); return out.normalize(); };
  const aoAt = (p) => { const rr = S.R * Math.pow(Math.max(0, 1 - p.y / H), 0.9) + 0.3; const q = Math.hypot(p.x, p.z) / rr; return (0.35 + 0.65 * sm(0.15, 1.0, q)) * (0.8 + 0.2 * p.y / H); };
  const tp = [], tr = [], tw = [];
  for (let i = 0; i < 8; i++) { const t = i / 7; tp.push(new V3(0, -0.1 + (H + 0.1) * t, 0)); tr.push(S.trunkR * (1 - 0.9 * t) * (1 + 0.35 * Math.exp(-t * 20))); tw.push(0.06 * t); }
  tube(g, tp, tr, 8, 1, tw, r(), (p) => Math.min(1, aoAt(p) + 0.2), 0.5, 0.5);
  const golden = Math.PI * (3 - Math.sqrt(5));
  let az0 = 0;
  for (let y = S.y0; y < H - 0.35; y += S.step * (0.85 + r() * 0.3)) {
    const t = (y - S.y0) / (H - S.y0);
    const n = S.whorl + (r() < 0.5 ? 1 : 0);
    az0 += golden;
    const L = S.R * Math.pow(1 - t, S.shapeK) + 0.3;
    for (let k = 0; k < n; k++) {
      if (r() < S.skip) continue;
      const az = az0 + (k / n) * Math.PI * 2 + (r() - 0.5) * 0.5;
      const d = new V3(Math.cos(az), S.droop + 0.25 * t + (r() - 0.5) * 0.1, Math.sin(az)).normalize();
      const o = new V3(0, y, 0);
      const brnd = r();
      const pts = [o.clone()], rs = [S.trunkR * 0.25 * (1 - t) + 0.02], ws = [0.05 * t];
      const p = o.clone(), dd = d.clone();
      for (let i = 1; i <= 2; i++) {
        dd.y += i === 1 ? -0.12 : S.tipUp; dd.normalize();
        p.addScaledVector(dd, L / 2); pts.push(p.clone()); rs.push(rs[0] * (1 - 0.6 * i / 2)); ws.push(ws[0] + 0.3 * i / 2);
      }
      if (t < 0.75) tube(g, pts, rs, 3, 1, ws, brnd, aoAt, 0.3, 0.5);
      // sprays along the branch: flattish (face up), plus a tilted one for volume
      const nC = Math.max(1, Math.round(L / S.cardStep));
      for (let c = 0; c < nC; c++) {
        const f = (c + 0.6) / nC;
        const bp = pts[0].clone().lerp(pts[2], f).lerp(pts[1], 0.25 * (1 - Math.abs(f - 0.5) * 2));
        const cd = dd.clone().lerp(d, 0.5).normalize();
        const side = new V3(-cd.z, 0, cd.x).normalize();
        rotateAround(side, cd, (r() - 0.5) * 0.9 + (c % 2 ? 0.9 : 0));
        const s = (0.75 + r() * 0.4) * (S.cardScale ?? 1) * (0.7 + 0.3 * Math.min(1, L / 1.5));
        card(g, bp.clone().addScaledVector(cd, -0.15 * s), cd, side, S.cardW * s, S.cardH * s, S.cell, radial, aoAt, 0.1 + 0.3 * f, brnd, r(), 0.6);
        if (S.cross) {
          const side2 = side.clone(); rotateAround(side2, cd, 1.2 + r() * 0.5);
          card(g, bp.clone().addScaledVector(cd, -0.1 * s), cd, side2, S.cardW * s * 0.9, S.cardH * s * 0.9, S.cell, radial, aoAt, 0.1 + 0.3 * f, brnd, r(), 0.6);
        }
      }
      // pine: fluffy tufts at the branch tip
      if (S.tuft) for (let c = 0; c < S.tuft; c++) {
        const cd = dd.clone(); const ax = perp(cd, r, new V3()); rotateAround(cd, ax, (r() - 0.3) * 1.6); cd.y += 0.3; cd.normalize();
        const side = perp(cd, r, new V3()); side.y *= 0.4; side.normalize();
        const s = 0.8 + r() * 0.4;
        card(g, pts[2].clone().addScaledVector(cd, -0.2 * s), cd, side, S.cardW * s, S.cardH * s, S.cell, radial, aoAt, 0.45, brnd, r(), 0.6);
      }
    }
  }
  // leader top
  for (let k = 0; k < 3; k++) {
    const d = new V3((r() - 0.5) * 0.3, 1, (r() - 0.5) * 0.3).normalize();
    const side = new V3(Math.cos(k * 2.1), 0, Math.sin(k * 2.1));
    card(g, new V3(0, H - 1.2, 0), d, side, S.cardW * 0.6, 1.4, S.cell, radial, aoAt, 0.4, r(), r(), 0.5);
  }
  return g.build();
}

function arborvitae(S, seed) {
  const r = rng(seed);
  const g = new VegGeo();
  const H = S.H;
  const prof = (y) => { const t = y / H; return S.R * (t < 0.3 ? 0.8 + 0.2 * t / 0.3 : Math.pow(Math.max(0, (1 - t) / 0.7), 0.75)); };
  const radial = (p, out) => { out.set(p.x, 0.25 + (p.y / H - 0.5) * 0.4, p.z); if (out.lengthSq() < 1e-4) out.set(0, 1, 0); return out.normalize(); };
  const aoAt = (p) => { const q = Math.hypot(p.x, p.z) / Math.max(0.2, prof(Math.max(0, p.y))); return 0.38 + 0.62 * sm(0.1, 1.0, q); };
  const tp = [new V3(0, -0.1, 0), new V3(0, H * 0.5, 0), new V3(0, H * 0.95, 0)];
  tube(g, tp, [S.trunkR, S.trunkR * 0.6, 0.02], 6, 1, [0, 0.05, 0.1], r(), () => 0.4);
  const n = S.cards;
  for (let k = 0; k < n; k++) {
    const y = 0.3 + Math.pow(r(), 0.85) * (H - 0.5);
    const az = r() * Math.PI * 2;
    const R0 = prof(y);
    const rr = R0 * (0.25 + 0.5 * r());
    const b = new V3(Math.cos(az) * rr, y, Math.sin(az) * rr);
    const out = new V3(Math.cos(az), 0, Math.sin(az));
    const d = out.clone().multiplyScalar(0.45 + r() * 0.3).add(new V3(0, 1, 0)).normalize();
    const side = new V3(-out.z, 0, out.x);
    rotateAround(side, d, (r() - 0.5) * 0.8);
    const s = 0.75 + r() * 0.4;
    card(g, b, d, side, S.cardW * s, S.cardH * s, S.cell, radial, aoAt, 0.1 + 0.3 * y / H, r(), r(), 0.75);
  }
  return g.build();
}

// loose shrub: multi-stem with cards around an ellipsoid
function shrub(S, seed) {
  const r = rng(seed);
  const g = new VegGeo();
  const C = new V3(0, S.ry, 0), R = new V3(S.rx, S.ry, S.rx);
  const radial = (p, out) => { out.set((p.x - C.x) / R.x, (p.y - C.y) / R.y * 0.8 + 0.25, (p.z - C.z) / R.z); if (out.lengthSq() < 1e-4) out.set(0, 1, 0); return out.normalize(); };
  const aoAt = (p) => { const q = Math.hypot((p.x - C.x) / R.x, (p.y - C.y) / R.y, (p.z - C.z) / R.z); return (0.35 + 0.65 * sm(0.15, 1.0, q)) * (0.8 + 0.2 * Math.min(1, p.y / (2 * R.y))); };
  for (let k = 0; k < S.stems; k++) {
    const az = (k / S.stems) * Math.PI * 2 + r();
    const tip = new V3(Math.cos(az) * R.x * 0.55, R.y * (1.2 + r() * 0.5), Math.sin(az) * R.z * 0.55);
    tube(g, [new V3(0, -0.05, 0), tip.clone().multiplyScalar(0.5), tip], [0.03, 0.022, 0.01], 3, 0, [0, 0.2, 0.4], r(), () => 0.4, 0.3, 0.5);
  }
  for (let k = 0; k < S.cards; k++) {
    // points on / inside the shell, upper hemisphere bias
    const u = r() * 2 - 1, a = r() * Math.PI * 2;
    const y = Math.max(-0.75, u);
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const sh = 0.55 + 0.4 * r();
    const p = new V3(C.x + Math.cos(a) * rr * R.x * sh, C.y + y * R.y * sh, C.z + Math.sin(a) * rr * R.z * sh);
    const d = new V3(Math.cos(a) * rr, y + 0.6, Math.sin(a) * rr).normalize();
    const side = perp(d, r, new V3()); side.y *= 0.5; side.normalize();
    const s = 0.8 + r() * 0.4;
    card(g, p.addScaledVector(d, -S.cardH * s * 0.45), d, side, S.cardW * s, S.cardH * s, S.cell, radial, aoAt, 0.25 + 0.2 * (y + 1) / 2, r(), r(), 0.75);
  }
  return g.build();
}

// clipped hedge segment: unit box (x,z in -0.5..0.5, y 0..1) with chamfered top edges + a short leafy fringe
function hedge(seed) {
  const r = rng(seed);
  const g = new VegGeo();
  const hw = 0.5, ch = 0.12;
  // ring profile around the box section (in x-y), extruded along z; then caps at z = +-0.5
  const prof = [[hw, 0], [hw, 1 - ch], [hw - ch * 0.35, 1 - ch * 0.35], [hw - ch, 1], [-hw + ch, 1], [-hw + ch * 0.35, 1 - ch * 0.35], [-hw, 1 - ch], [-hw, 0]];
  const nrm = [[1, 0], [1, 0.15], [0.7, 0.7], [0.15, 1], [-0.15, 1], [-0.7, 0.7], [-1, 0.15], [-1, 0]];
  const ao = (y) => 0.55 + 0.45 * Math.min(1, y);
  const P = new V3(), N = new V3();
  const segZ = [-0.5, 0.5];
  const base = g.count;
  for (const z of segZ) for (let i = 0; i < prof.length; i++) {
    P.set(prof[i][0], prof[i][1], z); N.set(nrm[i][0], nrm[i][1], 0).normalize();
    g.vert(P, N, 0, 0, ao(prof[i][1]), 3, CELL.hedge, 0.02 * prof[i][1], 0, 0);
  }
  const m = prof.length;
  for (let i = 0; i < m - 1; i++) { const a = base + i, b = base + i + 1, c = base + m + i, d = base + m + i + 1; g.tri(a, b, c); g.tri(b, d, c); }
  // end caps (fan), normals along z
  for (const [zi, z] of segZ.entries()) {
    const c0 = g.count;
    for (let i = 0; i < m; i++) { P.set(prof[i][0], prof[i][1], z); N.set(0, 0.15, z > 0 ? 1 : -1).normalize(); g.vert(P, N, 0, 0, ao(prof[i][1]), 3, CELL.hedge, 0.02 * prof[i][1], 0, 0); }
    for (let i = 1; i < m - 1; i++) { if (zi === 0) g.tri(c0, c0 + i + 1, c0 + i); else g.tri(c0, c0 + i, c0 + i + 1); }
  }
  // fringe: short sprigs poking out of the top and upper sides (keeps the clipped silhouette crisp but soft)
  const radial = (p, out) => out.set(p.x * 1.6, 1, p.z * 0.6).normalize();
  const aoF = (p) => 0.7 + 0.3 * Math.min(1, p.y);
  for (let k = 0; k < 18; k++) {
    const onTop = k < 10;
    const x = onTop ? (r() - 0.5) * 0.85 : (k % 2 ? 1 : -1) * (hw - 0.02);
    const y = onTop ? 0.96 : 0.45 + r() * 0.45;
    const z = (r() - 0.5) * 0.95;
    const d = onTop ? new V3((r() - 0.5) * 0.6, 1, (r() - 0.5) * 0.6).normalize() : new V3(Math.sign(x), 0.5 + r() * 0.5, (r() - 0.5) * 0.5).normalize();
    const side = perp(d, r, new V3());
    card(g, new V3(x, y, z).addScaledVector(d, -0.06), d, side, 0.26, 0.17, CELL.shrub, radial, aoF, 0.05, r(), r(), 0.8);
  }
  return g.build();
}

// ---------------------------------------------------------------- species table
// ref heights (m) are the model heights; instances scale them to the target height
export const SPECIES = [
  { key: 'oak', decid: true, cell: CELL.oak, H: 16, collide: 0.45, build: (s) => deciduous({ H: 16, forkH: 3.6, trunkR: 0.42, cy: 10.0, rx: 7.6, ry: 5.6, n1: 6, a1: 0.95, n2: 7, n3: 4, lr2: 0.55, lr3: 0.5, grav: [0.6, 0.5, 0.3], cell: CELL.oak, cardW: 1.5, cardH: 1.5, perTip: 4, along: 2, up: 0.15, fill: 0.7 }, s) },
  { key: 'maple', decid: true, cell: CELL.maple, H: 14, collide: 0.38, build: (s) => deciduous({ H: 14, forkH: 2.6, trunkR: 0.34, cy: 8.4, rx: 5.2, ry: 5.4, n1: 7, a1: 0.62, n2: 5, n3: 3, lr2: 0.55, lr3: 0.5, grav: [0.15, 0.25, 0.2], cell: CELL.maple, cardW: 1.35, cardH: 1.35, perTip: 3, along: 1, leader: true, up: 0.3, fill: 0.9 }, s) },
  { key: 'locust', decid: true, cell: CELL.locust, H: 14, collide: 0.32, build: (s) => deciduous({ H: 14, forkH: 3.2, trunkR: 0.3, cy: 9.6, rx: 7.2, ry: 4.2, n1: 6, a1: 0.85, n2: 7, n3: 3, lr2: 0.6, lr3: 0.45, grav: [0.3, 0.45, 0.4], cell: CELL.locust, cardW: 1.4, cardH: 1.4, perTip: 3, along: 1, up: 0.1, fill: 0.9 }, s) },
  { key: 'crabapple', decid: true, cell: CELL.crabapple, H: 6, collide: 0.2, build: (s) => deciduous({ H: 6, forkH: 1.2, trunkR: 0.15, cy: 3.6, rx: 3.0, ry: 2.4, n1: 5, a1: 0.9, n2: 5, n3: 2, lr2: 0.6, lr3: 0.5, grav: [0.3, 0.3, 0.3], cell: CELL.crabapple, cardW: 0.85, cardH: 0.85, perTip: 3, along: 1, up: 0.2 }, s) },
  { key: 'redbud', decid: true, cell: CELL.redbud, H: 7, collide: 0.2, build: (s) => deciduous({ H: 7, forkH: 1.1, trunkR: 0.15, cy: 4.2, rx: 3.6, ry: 2.6, n1: 4, a1: 0.95, n2: 5, n3: 2, lr2: 0.6, lr3: 0.5, grav: [0.35, 0.3, 0.3], cell: CELL.redbud, cardW: 0.95, cardH: 0.95, perTip: 3, along: 1, up: 0.15 }, s) },
  { key: 'spruce', decid: false, cell: CELL.spruce, H: 16, collide: 0.35, build: (s) => spruce({ H: 16, R: 3.6, trunkR: 0.34, y0: 0.7, step: 0.5, whorl: 6, shapeK: 0.95, droop: -0.12, tipUp: 0.22, skip: 0.04, cell: CELL.spruce, cardW: 1.1, cardH: 1.2, cardStep: 0.85, cross: true }, s) },
  { key: 'pine', decid: false, cell: CELL.pine, H: 17, collide: 0.38, build: (s) => spruce({ H: 17, R: 4.4, trunkR: 0.38, y0: 2.6, step: 0.7, whorl: 5, shapeK: 0.6, droop: 0.02, tipUp: 0.3, skip: 0.18, cell: CELL.pine, cardW: 1.2, cardH: 1.2, cardStep: 0.85, tuft: 4, cross: true }, s) },
  { key: 'thuja', decid: false, cell: CELL.thuja, H: 7, collide: 0.25, build: (s) => arborvitae({ H: 7, R: 1.25, trunkR: 0.14, cards: 230, cell: CELL.thuja, cardW: 0.75, cardH: 0.8 }, s) },
  { key: 'shrub', decid: false, cell: CELL.shrub, H: 1.3, shrub: true, build: (s) => shrub({ rx: 0.8, ry: 0.62, stems: 6, cards: 70, cell: CELL.shrub, cardW: 0.5, cardH: 0.5 }, s) },
  { key: 'yew', decid: false, cell: CELL.thuja, H: 1.2, shrub: true, build: (s) => shrub({ rx: 0.75, ry: 0.55, stems: 5, cards: 64, cell: CELL.thuja, cardW: 0.48, cardH: 0.5 }, s) },
];
export const HEDGE = { key: 'hedge', build: (s) => hedge(s) };
export const SP = Object.fromEntries(SPECIES.map((s, i) => [s.key, i]));

export function buildSpeciesGeometries() {
  return SPECIES.map((s, i) => s.build(0.137 + i * 0.071));
}
export function buildHedgeGeometry() { return HEDGE.build(0.77); }
