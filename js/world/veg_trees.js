// Procedural tree / shrub / hedge geometry: tapered branching limbs with bark UVs plus leaf (or needle) cards
// attached to the branches. Every geometry shares one vertex format so they all fit one BatchedMesh:
//   position, normal (foliage: bent toward the crown radial), uv (bark: around/along, cards: 0..1 in the atlas cell),
//   color (ambient occlusion), aV = (kind, atlas cell, wind weight, branch random), aCard = card random.
// kind: 0 broadleaf bark, 1 conifer bark, 2 (+0.1 * season profile) leaf/needle card, 3 clipped hedge surface.
// Season profile (see veg_shaders.js vegSeason): 0 = by atlas cell, 1 elm, 2 linden, 3 ginkgo.
//
// Attachment rules (nothing may float): every card's base sits on a drawn branch or twig, every branch starts on its
// parent's surface line, and the wind weight (aV.z) is continuous from trunk to twig so the shader's sway (which uses
// a spatial, not per-branch, phase) can never tear a child off its parent.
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
// tapered tube along pts (Vector3[]) with radii[], parallel-transport frames, bark uv in metres.
// rmod(i, angle) optionally scales the radius per ring vertex (root buttresses).
function tube(g, pts, radii, sides, kind, winds, brnd, aoFn, barkW = 0.55, barkH = 1.1, rmod = null) {
  const n = pts.length;
  let len = 0;
  const N0 = new V3();
  _t.subVectors(pts[1], pts[0]).normalize();
  N0.set(0, 1, 0); if (Math.abs(_t.y) > 0.9) N0.set(1, 0, 0);
  _n.crossVectors(_t, N0).normalize();
  const rAvg = radii.reduce((a, b) => a + b, 0) / n;
  const rep = Math.max(1, Math.round((Math.PI * 2 * rAvg) / barkW));
  const base = g.count;
  const tNew = new V3();
  for (let i = 0; i < n; i++) {
    if (i === 0) tNew.subVectors(pts[1], pts[0]); else if (i === n - 1) tNew.subVectors(pts[i], pts[i - 1]); else tNew.subVectors(pts[i + 1], pts[i - 1]);
    tNew.normalize();
    _n.addScaledVector(tNew, -_n.dot(tNew)).normalize();
    _b.crossVectors(tNew, _n).normalize();
    if (i > 0) len += pts[i].distanceTo(pts[i - 1]);
    const ao = aoFn(pts[i]);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      _o.copy(_n).multiplyScalar(Math.cos(a)).addScaledVector(_b, Math.sin(a));
      _q.copy(pts[i]).addScaledVector(_o, radii[i] * (rmod ? rmod(i, a) : 1));
      g.vert(_q, _o, (s / sides) * rep, len / barkH, ao, kind, 0, winds[i], brnd, 0);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sides; s++) {
    const a = base + i * row + s, b = a + 1, c = a + row, d = c + 1;
    g.tri(a, c, b); g.tri(b, c, d);
  }
}

// leaf card: base centre at `base`, extends along dir (h), width w across `side`; normal bent toward radial.
// The atlas cells draw their twig/stem entering at the bottom centre, so the base must sit on a branch.
const _cn = new V3(), _rad = new V3(), _p = new V3();
function card(g, base, dir, side, w, h, kind, cell, radialFn, aoFn, wind, brnd, crnd, bend = 0.7) {
  _cn.crossVectors(side, dir).normalize();
  radialFn(base, _rad);
  if (_cn.dot(_rad) < 0) _cn.negate();
  const corners = [[-0.5, 0, 0, 0], [0.5, 0, 1, 0], [0.5, 1, 1, 1], [-0.5, 1, 0, 1]];
  const i0 = g.count;
  for (const [sx, sy, u, v] of corners) {
    _p.copy(base).addScaledVector(side, sx * w).addScaledVector(dir, sy * h);
    radialFn(_p, _rad);
    _tmp.copy(_cn).multiplyScalar(1 - bend).addScaledVector(_rad, bend).normalize();
    g.vert(_p, _tmp, u, v, aoFn(_p), kind, cell, wind + v * 0.12, brnd, crnd);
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
// stochastic count: n * k on average (quality scaling), at least `min`
const qn = (n, k, r, min = 1) => Math.max(min, Math.floor(n * k + r()));

// ray (p + t d) to ellipsoid (centre C, radii R) exit distance
function toEnv(p, d, C, R) {
  const ox = (p.x - C.x) / R.x, oy = (p.y - C.y) / R.y, oz = (p.z - C.z) / R.z;
  const dx = d.x / R.x, dy = d.y / R.y, dz = d.z / R.z;
  const a = dx * dx + dy * dy + dz * dz, b = 2 * (ox * dx + oy * dy + oz * dz), c = ox * ox + oy * oy + oz * oz - 1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return 0;
  return Math.max(0, (-b + Math.sqrt(disc)) / (2 * a));
}

// ---------------------------------------------------------------- deciduous tree
// S: { H, forkH, trunkR, cy, rx, ry, n1, a1, n2, n3, lr2, lr3, grav, cell, cardW, cardH, perTip, along, leader,
//      up, fill, lobes, lobeA, prof, buttress, centre, bend1 }
function deciduous(S, seed, K) {
  const r = rng(seed);
  const g = new VegGeo();
  const kindL = 2 + 0.1 * (S.prof || 0);
  const C = new V3(0, S.cy, 0), R = new V3(S.rx, S.ry, S.rx * (S.rz || 1));
  // irregular crown: a few random lobes bulge an ellipsoid envelope (no two trees share a silhouette, no ball shape)
  const lobeA = S.lobeA ?? 0.32;
  const lobes = [];
  for (let k = 0; k < (S.lobes ?? 7); k++) {
    const az = r() * Math.PI * 2, y = Math.min(0.95, -0.45 + r() * 1.35), s = Math.sqrt(1 - y * y);
    lobes.push([Math.cos(az) * s, y, Math.sin(az) * s, lobeA * (0.6 + r() * 0.8)]);
  }
  const _e = new V3();
  const fAt = (p) => {
    _e.set((p.x - C.x) / R.x, (p.y - C.y) / R.y, (p.z - C.z) / R.z);
    const l = _e.length() || 1;
    let f = 1 - lobeA * 0.6;
    for (const L of lobes) { const c = (_e.x * L[0] + _e.y * L[1] + _e.z * L[2]) / l; if (c > 0) f += L[3] * c * c * c; }
    return f;
  };
  const _R2 = new V3(), _h = new V3();
  const envT = (p, d) => {
    let t = toEnv(p, d, C, R);
    for (let it = 0; it < 2; it++) { _h.copy(p).addScaledVector(d, t); _R2.copy(R).multiplyScalar(fAt(_h)); t = toEnv(p, d, C, _R2); }
    return t;
  };
  const radial = (p, out) => {
    out.set((p.x - C.x) / R.x, (p.y - C.y) / R.y * 0.8 + 0.12, (p.z - C.z) / R.z);
    if (out.lengthSq() < 1e-4) out.set(0, 1, 0);
    return out.normalize();
  };
  // ambient occlusion: dark crown interior / underside, bright outer shell and top
  const aoAt = (p) => {
    const q = Math.hypot((p.x - C.x) / R.x, (p.y - C.y) / R.y, (p.z - C.z) / R.z) / fAt(p);
    const hT = Math.min(1, Math.max(0, (p.y - (C.y - R.y)) / (2 * R.y)));
    return (0.3 + 0.7 * sm(0.25, 1.02, q)) * (0.74 + 0.26 * hT);
  };
  const woodAO = (p) => Math.min(1, aoAt(p) * 0.85 + 0.14);

  // trunk (+ optional leader) with root flare and buttresses that run into the ground
  const lean = new V3((r() - 0.5) * 0.08, 1, (r() - 0.5) * 0.08).normalize();
  const topY = S.leader ? S.cy + S.ry * 0.45 : S.forkH;
  const tp = [], tr = [], tw = [];
  const nT = S.leader ? 10 : 7;
  const windAtY = (y) => 0.05 * Math.min(1, Math.max(0, (y + 0.15) / (topY + 0.15)));
  for (let i = 0; i < nT; i++) {
    const t = i / (nT - 1);
    const y = i === 0 ? -0.3 : -0.05 + (topY + 0.05) * Math.pow(t, 1.15);
    const wob = Math.sin(t * 5 + seed * 10) * 0.1 * t;
    tp.push(new V3(lean.x * y + wob, y, lean.z * y + wob * 0.5));
    const flare = 1 + 0.55 * Math.exp(-Math.max(0, y) * 2.6);
    tr.push(S.trunkR * flare * (S.leader ? 1 - 0.8 * t : 1 - 0.25 * t));
    tw.push(windAtY(y));
  }
  const bPh = r() * 6.283, bN = 4 + Math.floor(r() * 2);
  const butt = (i, a) => {
    const y = tp[i].y;
    if (y > 1.2) return 1;
    const k = Math.exp(-Math.max(0, y) * 3.0) * (S.buttress ?? 0.35);
    return 1 + k * (Math.pow(Math.max(0, Math.cos(bN * a + bPh)), 3) - 0.25);
  };
  tube(g, tp, tr, S.leader ? 12 : 14, 0, tw, r(), woodAO, 0.6, 1.2, butt);
  const trunkAt = (y) => {
    const t = Math.min(1, Math.max(0, (y + 0.05) / (topY + 0.05)));
    let i = 1; while (i < nT - 1 && tp[i].y < y) i++;
    const a = tp[i - 1], b = tp[i]; const f = Math.min(1, Math.max(0, (y - a.y) / Math.max(1e-4, b.y - a.y)));
    return { p: a.clone().lerp(b, f), r: tr[i - 1] + (tr[i] - tr[i - 1]) * f, t };
  };

  // lower quality tiers: fewer, rounder twigs carrying fewer but larger cards
  const N2 = Math.max(2, Math.round(S.n2 * (0.5 + 0.5 * K))), N3 = S.n3 > 0 ? Math.max(1, Math.round(S.n3 * (0.4 + 0.6 * K))) : 0;
  const lowK = K < 0.9;
  const cScale = 1 / Math.sqrt(Math.max(0.3, K * (0.5 + 0.5 * (N2 * Math.max(1, N3)) / (S.n2 * Math.max(1, S.n3)))));
  const leafCards = (pos, dir, wind, brnd, n, scale = 1) => {
    for (let k = 0; k < n; k++) {
      const d = dir.clone();
      const ax = perp(d, r, new V3());
      rotateAround(d, ax, (0.25 + r() * (n > 3 ? 1.1 : 0.8)) * (r() < 0.5 ? -1 : 1));
      d.y += S.up ?? 0.25; d.normalize();
      const side = perp(d, r, new V3());
      side.y *= 0.5; side.normalize();
      const s = scale * cScale * (0.8 + r() * 0.4);
      // base slightly behind the attachment point so the drawn stem overlaps the twig
      const b = pos.clone().addScaledVector(d, -S.cardH * s * 0.1);
      card(g, b, d, side, S.cardW * s, S.cardH * s, kindL, S.cell, radial, aoAt, wind, brnd, r());
    }
  };

  const branch = (o, d, L, rad, lvl, w0, brnd) => {
    const nseg = lvl === 1 ? (lowK ? 4 : 5) : lvl === 2 ? (lowK ? 2 : 3) : 1;
    const pts = [o.clone()], rs = [rad], ws = [w0];
    const dir = d.clone();
    const p = o.clone();
    for (let i = 1; i <= nseg; i++) {
      const t = i / nseg;
      dir.y -= S.grav[lvl - 1] * (L / nseg) * 0.15;
      if (lvl === 1 && S.bend1) dir.y -= S.bend1 * t * t * 0.4; // arching limbs (elm)
      dir.x += (r() - 0.5) * 0.2; dir.z += (r() - 0.5) * 0.2; dir.y += (r() - 0.5) * 0.08;
      dir.normalize();
      p.addScaledVector(dir, L / nseg);
      pts.push(p.clone());
      rs.push(Math.max(0.006, rad * (1 - (lvl === 1 ? 0.78 : 0.7) * t)));
      ws.push(w0 + (lvl === 1 ? 0.25 : lvl === 2 ? 0.3 : 0.35) * t);
    }
    // twigs are always drawn (thin, 3 sides) so foliage is never left hanging in the air
    tube(g, pts, rs, lvl === 1 ? (lowK ? 6 : 8) : lvl === 2 ? 4 : 3, 0, ws, brnd, woodAO);
    const at = (t) => { const fi = t * nseg, i = Math.min(nseg - 1, Math.floor(fi)), f = fi - i; return { p: pts[i].clone().lerp(pts[i + 1], f), w: ws[i] + (ws[i + 1] - ws[i]) * f, r: rs[i] + (rs[i + 1] - rs[i]) * f, i }; };
    const maxL = N3 > 0 ? 3 : 2;
    if (lvl >= maxL) {
      leafCards(pts[nseg], dir, ws[nseg], brnd, qn(S.perTip, K, r));
      const na = qn(S.along, K, r, 0);
      for (let a = 0; a < na; a++) {
        const A = at(0.25 + 0.7 * ((a + r()) / Math.max(1, na)));
        leafCards(A.p, dir, A.w, brnd, 1, 0.85);
      }
      return;
    }
    const nc = lvl === 1 ? N2 : N3;
    for (let k = 0; k < nc; k++) {
      const t = (lvl === 1 ? 0.28 : 0.22) + 0.72 * ((k + 0.3 + r() * 0.4) / nc);
      const A = at(t);
      const cd = d.clone().lerp(dir, t).normalize();
      const ax = new V3(); perp(cd, r, ax);
      rotateAround(cd, ax, (lvl === 1 ? 0.6 : 0.55) + r() * 0.45);
      _tmp.set(A.p.x, 0, A.p.z); if (_tmp.lengthSq() > 1e-3) cd.addScaledVector(_tmp.normalize(), 0.35);
      cd.y += 0.15; cd.normalize();
      const env = envT(A.p, cd);
      const cl = Math.min(L * (lvl === 1 ? S.lr2 : S.lr3) * (1.1 - 0.4 * t), env * 0.97);
      if (cl < 0.3) { leafCards(A.p, cd, A.w, brnd, qn(Math.max(1, S.perTip - 1), K, r)); continue; }
      // the child starts on the parent's axis with the parent's radius budget and wind weight there
      branch(A.p, cd, cl, Math.max(0.008, A.r * 0.6), lvl + 1, A.w, r());
    }
    // the branch's own tip carries foliage too, and its outer part is clothed in short shoots
    leafCards(pts[nseg], dir, ws[nseg], brnd, qn(Math.max(1, S.perTip - 1), K, r));
    const fill = (S.fill ?? 0.8) / Math.max(0.4, K);
    const t0 = lvl === 1 ? 0.55 : 0.3;
    const nf = Math.floor((L * (1 - t0)) / fill);
    for (let a = 0; a < nf; a++) {
      const A = at(t0 + (1 - t0) * ((a + r()) / Math.max(1, nf)));
      leafCards(A.p, dir, A.w, brnd, 1, 0.9);
    }
  };

  const golden = Math.PI * (3 - Math.sqrt(5));
  const az0 = r() * 6.283;
  for (let i = 0; i < S.n1; i++) {
    const hFrac = S.leader ? 0.08 + 0.84 * (i / S.n1) : r() * 0.18;
    const y = S.leader ? S.forkH + (topY - S.forkH) * hFrac : S.forkH * (0.86 + hFrac);
    const at = trunkAt(Math.min(topY, y));
    const az = az0 + i * golden + r() * 0.5;
    const el = S.a1 * (S.leader ? 1.15 - 0.45 * hFrac : 1) + (r() - 0.5) * 0.3;
    const d = new V3(Math.sin(el) * Math.cos(az), Math.cos(el), Math.sin(el) * Math.sin(az));
    const L = envT(at.p, d) * (0.8 + r() * 0.14);
    if (L < 0.6) continue;
    branch(at.p, d, L, at.r * (S.leader ? 0.55 : 0.66), 1, windAtY(at.p.y), r());
  }
  // decurrent crowns: one or two steep central limbs fill the top of the crown (no orphan foliage up there)
  if (!S.leader) for (let i = 0; i < (S.centre ?? 1); i++) {
    const at = trunkAt(topY * 0.97);
    const az = r() * 6.283, el = 0.12 + r() * 0.25;
    const d = new V3(Math.sin(el) * Math.cos(az), Math.cos(el), Math.sin(el) * Math.sin(az));
    const L = envT(at.p, d) * 0.82;
    if (L > 0.6) branch(at.p, d, L, at.r * 0.55, 1, windAtY(at.p.y), r());
  }
  return g.build();
}

// ---------------------------------------------------------------- conifers
// S: { H, R, trunkR, y0, step, whorl, shapeK, droop, tipUp, skip, cardW, cardH, cardStep, rings, tuft, lenVar,
//      lat, hang, cell }
function conifer(S0, seed, K) {
  // lower tiers: fewer cards around each spray and no side shoots (cards grow to keep the mass)
  const S = K < 0.9 ? { ...S0, rings: Math.max(2, S0.rings - 1), lat: 0, cardW: S0.cardW * 1.12, cardStep: S0.cardStep * 1.1 } : S0;
  const r = rng(seed);
  const g = new VegGeo();
  const H = S.H;
  const radial = (p, out) => { out.set(p.x, (p.y - H * 0.35) * 0.25 + 0.35 * Math.hypot(p.x, p.z), p.z); if (out.lengthSq() < 1e-4) out.set(0, 1, 0); return out.normalize(); };
  const rAt = (y) => S.R * Math.pow(Math.max(0, 1 - (y - S.y0) / (H - S.y0)), S.shapeK) + 0.3;
  const aoAt = (p) => { const q = Math.hypot(p.x, p.z) / rAt(Math.max(S.y0, p.y)); return (0.3 + 0.7 * sm(0.1, 1.0, q)) * (0.76 + 0.24 * Math.min(1, p.y / H)); };
  const windAtY = (y) => 0.06 * Math.min(1, Math.max(0, y / H));
  const tp = [], tr = [], tw = [];
  for (let i = 0; i < 9; i++) {
    const t = i / 8, y = i === 0 ? -0.3 : -0.05 + (H + 0.05) * t;
    tp.push(new V3(Math.sin(t * 4 + seed * 9) * 0.04 * t, y, 0));
    tr.push(S.trunkR * (1 - 0.92 * t) * (1 + 0.45 * Math.exp(-Math.max(0, y) * 2.5)));
    tw.push(windAtY(y));
  }
  const bPh = r() * 6.283;
  tube(g, tp, tr, 9, 1, tw, r(), (p) => Math.min(1, aoAt(p) + 0.15), 0.5, 0.5, (i, a) => (tp[i].y < 0.8 ? 1 + 0.25 * Math.exp(-Math.max(0, tp[i].y) * 3) * (Math.pow(Math.max(0, Math.cos(4 * a + bPh)), 3) - 0.2) : 1));
  const cS = 1 / Math.sqrt(Math.max(0.3, K));
  const kind = 2;
  // needle spray ring around a branch point: `rings` cards rotated about the branch axis (bottle-brush volume)
  const spray = (bp, cd, s, wind, brnd, nR) => {
    const side0 = new V3(-cd.z, 0, cd.x); if (side0.lengthSq() < 1e-4) side0.set(1, 0, 0); side0.normalize();
    const ph = r() * 1.0;
    for (let q = 0; q < nR; q++) {
      const side = side0.clone(); rotateAround(side, cd, ph + (q / nR) * Math.PI + (r() - 0.5) * 0.3);
      const dd = cd.clone();
      if (S.hang) { dd.y -= S.hang * (0.5 + r() * 0.5); dd.normalize(); }
      card(g, bp.clone().addScaledVector(dd, -0.12 * s), dd, side, S.cardW * s * cS, S.cardH * s * cS, kind, S.cell, radial, aoAt, wind, brnd, r(), 0.6);
    }
  };
  const golden = Math.PI * (3 - Math.sqrt(5));
  let az0 = r() * 6.283;
  for (let y = S.y0; y < H - 0.45; y += S.step * (1 - (S.stepVar ?? 0.15) + r() * 2 * (S.stepVar ?? 0.15))) {
    const t = (y - S.y0) / (H - S.y0);
    const n = S.whorl + (r() < 0.5 ? 1 : 0);
    az0 += golden;
    const base = rAt(y);
    for (let k = 0; k < n; k++) {
      if (r() < S.skip * (0.4 + t)) continue;
      const az = az0 + (k / n) * Math.PI * 2 + (r() - 0.5) * 0.6;
      const L = base * (1 - (S.lenVar ?? 0.15) + r() * 2 * (S.lenVar ?? 0.15));
      const d = new V3(Math.cos(az), S.droop + 0.3 * t + (r() - 0.5) * 0.12, Math.sin(az)).normalize();
      const o = new V3(0, y, 0);
      const brnd = r();
      const w0 = windAtY(y);
      const pts = [o.clone()], rs = [Math.max(0.015, S.trunkR * 0.17 * (1 - t) + 0.012)], ws = [w0];
      const p = o.clone(), dd = d.clone();
      for (let i = 1; i <= 3; i++) {
        dd.y += i === 1 ? -0.1 : i === 2 ? S.tipUp * 0.5 : S.tipUp; dd.normalize();
        p.addScaledVector(dd, L / 3); pts.push(p.clone()); rs.push(Math.max(0.006, rs[0] * (1 - 0.7 * i / 3))); ws.push(w0 + 0.35 * i / 3);
      }
      tube(g, pts, rs, 3, 1, ws, brnd, aoAt, 0.3, 0.5);
      const at = (f) => { const fi = f * 3, i = Math.min(2, Math.floor(fi)), u = fi - i; return { p: pts[i].clone().lerp(pts[i + 1], u), w: ws[i] + (ws[i + 1] - ws[i]) * u, d: pts[i + 1].clone().sub(pts[i]).normalize() }; };
      // sprays along the outer 80% of the branch, size following the branch length (short at the top)
      const nC = qn(L / S.cardStep, K, r);
      const sL = 0.7 + 0.3 * Math.min(1, L / 1.5);
      for (let c = 0; c < nC; c++) {
        const A = at(0.2 + 0.8 * (c + 0.5) / nC);
        spray(A.p, A.d, (0.75 + r() * 0.4) * sL * (S.cardScale ?? 1), A.w, brnd, S.rings);
      }
      // lateral side shoots (flat fans for white pine, fuller layers for spruce)
      for (let l = 0; l < (S.lat || 0); l++) {
        if (L < 1.2) break;
        const f0 = 0.35 + 0.4 * (l + r() * 0.5) / S.lat;
        const A = at(f0);
        const ld = A.d.clone(); rotateAround(ld, new V3(0, 1, 0), (l % 2 ? 1 : -1) * (0.6 + r() * 0.4)); ld.y += 0.08; ld.normalize();
        const LL = L * (1 - f0) * (0.55 + r() * 0.25);
        const lp = [A.p.clone(), A.p.clone().addScaledVector(ld, LL)];
        tube(g, lp, [Math.max(0.006, rs[1] * 0.5), 0.005], 3, 1, [A.w, A.w + 0.2], brnd, aoAt, 0.3, 0.5);
        const m = qn(LL / S.cardStep, K, r);
        for (let c = 0; c < m; c++) spray(A.p.clone().addScaledVector(ld, LL * (0.3 + 0.7 * (c + 0.5) / m)), ld, (0.7 + r() * 0.3) * sL * (S.cardScale ?? 1), A.w + 0.2 * (c + 0.5) / m, brnd, Math.max(1, S.rings - 1));
        if (S.tuft) { const tp2 = lp[1]; for (let c = 0; c < Math.max(1, S.tuft - 2); c++) tuft(tp2, ld, A.w + 0.2, brnd); }
      }
      if (S.tuft) for (let c = 0; c < qn(S.tuft, K, r); c++) tuft(pts[3], dd, ws[3], brnd);
    }
  }
  function tuft(pos, dir, wind, brnd) {
    const cd = dir.clone(); const ax = perp(cd, r, new V3()); rotateAround(cd, ax, (r() - 0.3) * 1.5); cd.y += 0.35; cd.normalize();
    const side = perp(cd, r, new V3()); side.y *= 0.4; side.normalize();
    const s = (0.75 + r() * 0.35) * cS;
    card(g, pos.clone().addScaledVector(cd, -0.18 * s), cd, side, S.cardW * s, S.cardH * s, kind, S.cell, radial, aoAt, wind, brnd, r(), 0.6);
  }
  // leader: a few upright sprays on the trunk tip
  for (let k = 0; k < 3; k++) {
    const d = new V3((r() - 0.5) * 0.25, 1, (r() - 0.5) * 0.25).normalize();
    const side = new V3(Math.cos(k * 2.1), 0, Math.sin(k * 2.1));
    card(g, new V3(0, H - 1.3, 0), d, side, S.cardW * 0.6, 1.5, kind, S.cell, radial, aoAt, windAtY(H - 1.3), r(), r(), 0.5);
  }
  return g.build();
}

function arborvitae(S, seed, K) {
  const r = rng(seed);
  const g = new VegGeo();
  const H = S.H;
  const prof = (y) => { const t = y / H; return S.R * (t < 0.3 ? 0.8 + 0.2 * t / 0.3 : Math.pow(Math.max(0, (1 - t) / 0.7), 0.75)); };
  const radial = (p, out) => { out.set(p.x, 0.25 + (p.y / H - 0.5) * 0.4, p.z); if (out.lengthSq() < 1e-4) out.set(0, 1, 0); return out.normalize(); };
  const aoAt = (p) => { const q = Math.hypot(p.x, p.z) / Math.max(0.2, prof(Math.max(0, p.y))); return 0.34 + 0.66 * sm(0.1, 1.0, q); };
  // a few upright stems from the base so the inner sprays have something to sit on
  const nS = 5;
  const stems = [];
  for (let k = 0; k < nS; k++) {
    const az = (k / nS) * 6.283 + r() * 0.6;
    const top = new V3(Math.cos(az) * S.R * 0.18, H * (0.82 + r() * 0.12), Math.sin(az) * S.R * 0.18);
    const pts = [new V3(0, -0.2, 0), new V3(Math.cos(az) * S.R * 0.22, H * 0.4, Math.sin(az) * S.R * 0.22), top];
    tube(g, pts, [S.trunkR, S.trunkR * 0.55, 0.012], 4, 1, [0, 0.04 * 0.4, 0.04 * top.y / H], r(), () => 0.4);
    stems.push(pts);
  }
  const n = qn(S.cards, K, r);
  const cS = 1 / Math.sqrt(Math.max(0.3, K));
  for (let k = 0; k < n; k++) {
    const y = 0.25 + Math.pow(r(), 0.85) * (H - 0.5);
    const st = stems[k % nS];
    // stem point at height y
    const sp = y <= st[1].y
      ? st[0].clone().lerp(st[1], Math.max(0, (y - st[0].y) / (st[1].y - st[0].y)))
      : st[1].clone().lerp(st[2], Math.min(1, (y - st[1].y) / Math.max(0.1, st[2].y - st[1].y)));
    const az = r() * Math.PI * 2;
    const out = new V3(Math.cos(az), 0, Math.sin(az));
    const R0 = prof(y);
    // the spray reaches from the stem out to the clipped surface
    const reach = Math.max(0.15, R0 * (0.55 + 0.4 * r()));
    const d = out.clone().multiplyScalar(0.25 + r() * 0.3).add(new V3(0, 0.9, 0)).normalize();
    const side = new V3(-out.z, 0, out.x);
    rotateAround(side, d, (r() - 0.5) * 0.8);
    const s = (0.75 + r() * 0.4) * cS;
    const b = sp.clone().addScaledVector(out, Math.max(0, reach - S.cardH * s * 0.55));
    card(g, b, d, side, S.cardW * s, S.cardH * s, 2, S.cell, radial, aoAt, 0.04 * y / H + 0.1, r(), r(), 0.85);
  }
  return g.build();
}

// loose shrub: multi-stem with leafy cards hung on the stems and their side shoots
function shrub(S, seed, K) {
  const r = rng(seed);
  const g = new VegGeo();
  const C = new V3(0, S.ry, 0), R = new V3(S.rx, S.ry, S.rx);
  const radial = (p, out) => { out.set((p.x - C.x) / R.x, (p.y - C.y) / R.y * 0.8 + 0.25, (p.z - C.z) / R.z); if (out.lengthSq() < 1e-4) out.set(0, 1, 0); return out.normalize(); };
  const aoAt = (p) => { const q = Math.hypot((p.x - C.x) / R.x, (p.y - C.y) / R.y, (p.z - C.z) / R.z); return (0.3 + 0.7 * sm(0.15, 1.0, q)) * (0.72 + 0.28 * Math.min(1, p.y / (2 * R.y))); };
  const cS = 1 / Math.sqrt(Math.max(0.3, K));
  const nCard = qn(S.cards, K, r);
  const shoots = [];
  for (let k = 0; k < S.stems; k++) {
    const az = (k / S.stems) * Math.PI * 2 + r();
    const tip = new V3(Math.cos(az) * R.x * 0.62, R.y * (1.25 + r() * 0.45), Math.sin(az) * R.z * 0.62);
    const mid = tip.clone().multiplyScalar(0.5); mid.y *= 0.9;
    tube(g, [new V3(0, -0.08, 0), mid, tip], [0.03, 0.02, 0.008], 3, 0, [0, 0.12, 0.25], r(), () => 0.4, 0.3, 0.5);
    shoots.push([new V3(0, 0, 0), mid, tip]);
    // two side shoots per stem reaching the shell
    for (let s = 0; s < 2; s++) {
      const o = mid.clone().lerp(tip, 0.2 + r() * 0.5);
      const a2 = az + (s ? 1 : -1) * (0.5 + r() * 0.5);
      const d = new V3(Math.cos(a2), 0.2 + r() * 0.4, Math.sin(a2)).normalize();
      const L = Math.max(0.2, toEnv(o, d, C, R) * 0.9);
      const e = o.clone().addScaledVector(d, L);
      tube(g, [o, e], [0.012, 0.005], 3, 0, [0.15, 0.3], r(), () => 0.5, 0.3, 0.5);
      shoots.push([o, o.clone().lerp(e, 0.5), e]);
    }
  }
  for (let k = 0; k < nCard; k++) {
    // a point inside the leafy shell (upper-hemisphere bias); the card grows outward from it
    const u = r() * 2 - 1, a = r() * Math.PI * 2;
    const y = Math.max(-0.7, u);
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const sh = 0.5 + 0.38 * r();
    const p = new V3(C.x + Math.cos(a) * rr * R.x * sh, C.y + y * R.y * sh, C.z + Math.sin(a) * rr * R.z * sh);
    const d = new V3(Math.cos(a) * rr, y + 0.55, Math.sin(a) * rr).add(new V3((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5)).normalize();
    const side = perp(d, r, new V3()); side.y *= 0.5; side.normalize();
    const s = (0.8 + r() * 0.4) * cS;
    card(g, p.addScaledVector(d, -S.cardH * s * 0.3), d, side, S.cardW * s, S.cardH * s, 2, S.cell, radial, aoAt, 0.1 + 0.15 * (y + 1), r(), r(), 0.8);
  }
  return g.build();
}

// clipped hedge segment: unit box (x,z in -0.5..0.5, y 0..1) with a rounded, slightly battered (wider at the base)
// profile, rounded ends, a dark base and a leafy fringe. The shader adds a world-space lumpy displacement (continuous
// across neighbouring segments) and the boxwood texture.
function hedge(seed) {
  const r = rng(seed);
  const g = new VegGeo();
  // half profile (x >= 0) from the ground up over the rounded top to the centre line
  const half = [];
  half.push([0.5, -0.04], [0.5, 0.25], [0.48, 0.55]);
  const rc = 0.24, cx = 0.47 - rc, cy = 1 - rc;
  for (let k = 0; k <= 4; k++) { const a = (k / 4) * Math.PI / 2; half.push([cx + Math.cos(a) * rc, cy + Math.sin(a) * rc]); }
  half.push([0, 1.0]);
  const prof = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  const nrm = prof.map(([x, y], i) => {
    const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    return [ty / l, -tx / l];
  });
  // fix orientation: normals must point outward (+x on the right side)
  if (nrm[1][0] < 0) for (const n of nrm) { n[0] = -n[0]; n[1] = -n[1]; }
  const ao = (y) => 0.32 + 0.68 * sm(-0.05, 0.55, y);
  const P = new V3(), N = new V3();
  const m = prof.length;
  const zs = [-0.5, -0.42, -0.2, 0, 0.2, 0.42, 0.5];
  const endK = () => 1; // square ends: consecutive segments overlap into one continuous hedge (no notches)
  const base = g.count;
  for (const z of zs) for (let i = 0; i < m; i++) {
    const k = endK(z);
    P.set(prof[i][0] * k, prof[i][1] * (0.94 + 0.06 * k), z);
    N.set(nrm[i][0], nrm[i][1], Math.abs(z) > 0.41 ? Math.sign(z) * (1 - k) * 2.5 : 0).normalize();
    g.vert(P, N, 0, 0, ao(P.y), 3, CELL.hedge, 0.012 * P.y, 0, 0);
  }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < m - 1; i++) {
    const a = base + j * m + i, b = a + 1, c = a + m, d = c + 1;
    g.tri(a, b, c); g.tri(b, d, c);
  }
  // end caps (fan around the profile centroid), normals along z
  for (const z of [zs[0], zs[zs.length - 1]]) {
    const c0 = g.count, k = endK(z);
    P.set(0, 0.45, z); N.set(0, 0.2, Math.sign(z)).normalize();
    g.vert(P, N, 0, 0, ao(0.45), 3, CELL.hedge, 0.006, 0, 0);
    for (let i = 0; i < m; i++) { P.set(prof[i][0] * k, prof[i][1] * (0.94 + 0.06 * k), z); g.vert(P, N, 0, 0, ao(P.y), 3, CELL.hedge, 0.012 * P.y, 0, 0); }
    for (let i = 0; i < m - 1; i++) { if (z < 0) g.tri(c0, c0 + 1 + i, c0 + 2 + i); else g.tri(c0, c0 + 2 + i, c0 + 1 + i); }
  }
  // fringe: short leafy sprigs growing out of the top and the upper sides (soft, not a perfect box)
  const radial = (p, out) => out.set(p.x * 1.6, 1, p.z * 0.6).normalize();
  const aoF = (p) => 0.55 + 0.45 * sm(0.2, 1.0, p.y);
  for (let k = 0; k < 30; k++) {
    const onTop = k < 14;
    const sgn = k % 2 ? 1 : -1;
    const x = onTop ? (r() - 0.5) * 0.7 : sgn * 0.46;
    const y = onTop ? 0.97 : 0.35 + r() * 0.55;
    const z = (r() - 0.5) * 0.9;
    const d = onTop ? new V3((r() - 0.5) * 0.7, 1, (r() - 0.5) * 0.7).normalize() : new V3(sgn, 0.4 + r() * 0.6, (r() - 0.5) * 0.6).normalize();
    const side = perp(d, r, new V3());
    const s = 0.8 + r() * 0.5;
    card(g, new V3(x, y, z).addScaledVector(d, -0.08 * s), d, side, 0.24 * s, 0.17 * s, 2, CELL.shrub, radial, aoF, 0.03, r(), r(), 0.8);
  }
  return g.build();
}

// ---------------------------------------------------------------- species table
// ref heights (m) are the model heights; instances scale them to the target height. Deciduous trees come first,
// then conifers, then the shrubs (the impostor shader relies on shrubs being last: see FIRST_SHRUB).
export const SPECIES = [
  // white / bur oak: short massive trunk, low heavy limbs, broad irregular crown
  { key: 'oak', decid: true, cell: CELL.oak, prof: 0, H: 16, collide: 0.45, build: (s, K) => deciduous({ H: 16, forkH: 3.3, trunkR: 0.44, cy: 9.8, rx: 6.8, ry: 5.4, n1: 7, a1: 0.88, n2: 7, n3: 4, lr2: 0.55, lr3: 0.5, grav: [0.3, 0.45, 0.3], cell: CELL.oak, cardW: 1.45, cardH: 1.45, perTip: 5, along: 3, up: 0.15, fill: 0.55, lobes: 8, lobeA: 0.36, buttress: 0.45, centre: 2 }, s, K) },
  // sugar / red maple: excurrent leader, dense oval crown
  { key: 'maple', decid: true, cell: CELL.maple, prof: 0, H: 14, collide: 0.38, build: (s, K) => deciduous({ H: 14, forkH: 2.2, trunkR: 0.34, cy: 8.0, rx: 5.5, ry: 5.6, n1: 10, a1: 0.78, n2: 5, n3: 3, lr2: 0.55, lr3: 0.5, grav: [0.15, 0.25, 0.2], cell: CELL.maple, cardW: 1.4, cardH: 1.4, perTip: 4, along: 2, leader: true, up: 0.3, fill: 0.65, lobes: 6, lobeA: 0.26 }, s, K) },
  // honey locust: open, airy, flat-topped, fine leaflets
  { key: 'locust', decid: true, cell: CELL.locust, prof: 0, H: 14, collide: 0.32, build: (s, K) => deciduous({ H: 14, forkH: 3.0, trunkR: 0.3, cy: 9.6, rx: 6.2, ry: 4.0, n1: 6, a1: 0.85, n2: 7, n3: 4, lr2: 0.6, lr3: 0.45, grav: [0.3, 0.45, 0.4], cell: CELL.locust, cardW: 1.35, cardH: 1.35, perTip: 5, along: 2, up: 0.1, fill: 0.85, lobes: 6, lobeA: 0.4, centre: 1 }, s, K) },
  { key: 'crabapple', decid: true, cell: CELL.crabapple, prof: 0, H: 6, collide: 0.2, build: (s, K) => deciduous({ H: 6, forkH: 1.2, trunkR: 0.15, cy: 3.6, rx: 3.0, ry: 2.3, n1: 7, a1: 0.95, n2: 5, n3: 2, lr2: 0.6, lr3: 0.5, grav: [0.3, 0.35, 0.35], cell: CELL.crabapple, cardW: 0.85, cardH: 0.85, perTip: 5, along: 2, up: 0.2, fill: 0.45, lobes: 6, lobeA: 0.3, buttress: 0.25, centre: 1 }, s, K) },
  { key: 'redbud', decid: true, cell: CELL.redbud, prof: 0, H: 7, collide: 0.2, build: (s, K) => deciduous({ H: 7, forkH: 1.0, trunkR: 0.15, cy: 4.2, rx: 3.6, ry: 2.5, n1: 6, a1: 1.0, n2: 6, n3: 2, lr2: 0.6, lr3: 0.5, grav: [0.35, 0.3, 0.3], cell: CELL.redbud, cardW: 0.95, cardH: 0.95, perTip: 5, along: 2, up: 0.15, fill: 0.5, lobes: 5, lobeA: 0.35, buttress: 0.2, centre: 1 }, s, K) },
  // American elm: tall vase - steep limbs from a low fork arching out to a wide umbrella crown with drooping tips
  { key: 'elm', decid: true, cell: CELL.shrub, prof: 1, H: 18, collide: 0.42, build: (s, K) => deciduous({ H: 18, forkH: 3.2, trunkR: 0.4, cy: 12.4, rx: 8.2, ry: 5.0, n1: 6, a1: 0.42, n2: 6, n3: 4, lr2: 0.5, lr3: 0.55, grav: [0.25, 0.75, 0.9], bend1: 0.5, cell: CELL.shrub, cardW: 1.2, cardH: 1.3, perTip: 4, along: 3, up: -0.15, fill: 0.6, lobes: 7, lobeA: 0.28, prof: 1, buttress: 0.5, centre: 1 }, s, K) },
  // linden: excurrent, dense pyramidal-oval crown, heart-shaped leaves
  { key: 'linden', decid: true, cell: CELL.redbud, prof: 2, H: 14, collide: 0.36, build: (s, K) => deciduous({ H: 14, forkH: 2.2, trunkR: 0.33, cy: 7.2, rx: 4.4, ry: 6.2, n1: 9, a1: 1.05, n2: 5, n3: 3, lr2: 0.55, lr3: 0.5, grav: [0.35, 0.35, 0.3], cell: CELL.redbud, cardW: 1.25, cardH: 1.25, perTip: 5, along: 3, leader: true, up: 0.15, fill: 0.55, lobes: 5, lobeA: 0.2, prof: 2 }, s, K) },
  // ginkgo: upright, sparse and irregular, short spur shoots
  { key: 'ginkgo', decid: true, cell: CELL.locust, prof: 3, H: 13, collide: 0.3, build: (s, K) => deciduous({ H: 13, forkH: 2.6, trunkR: 0.3, cy: 8.0, rx: 3.8, ry: 5.2, n1: 7, a1: 0.7, n2: 4, n3: 2, lr2: 0.5, lr3: 0.5, grav: [0.05, 0.15, 0.2], cell: CELL.locust, cardW: 1.1, cardH: 1.1, perTip: 4, along: 2, leader: true, up: 0.35, fill: 0.6, lobes: 7, lobeA: 0.5, prof: 3 }, s, K) },
  // Norway / blue spruce: dense cone, sagging branches with upturned tips and hanging side shoots
  { key: 'spruce', decid: false, cell: CELL.spruce, prof: 0, H: 16, collide: 0.35, build: (s, K) => conifer({ H: 16, R: 3.5, trunkR: 0.34, y0: 0.6, step: 0.55, stepVar: 0.15, whorl: 5, shapeK: 0.95, droop: -0.16, tipUp: 0.28, skip: 0.04, lenVar: 0.12, cell: CELL.spruce, cardW: 1.0, cardH: 1.05, cardStep: 0.7, rings: 3, lat: 1, hang: 0.25 }, s, K) },
  // eastern white pine: irregular horizontal tiers of soft tufts, open between the tiers
  { key: 'pine', decid: false, cell: CELL.pine, prof: 0, H: 17, collide: 0.38, build: (s, K) => conifer({ H: 17, R: 4.4, trunkR: 0.38, y0: 2.4, step: 1.1, stepVar: 0.45, whorl: 4, shapeK: 0.4, droop: 0.08, tipUp: 0.3, skip: 0.3, lenVar: 0.5, cell: CELL.pine, cardW: 1.1, cardH: 1.1, cardStep: 0.7, rings: 2, tuft: 4, lat: 2 }, s, K) },
  { key: 'thuja', decid: false, cell: CELL.thuja, prof: 0, H: 7, collide: 0.25, build: (s, K) => arborvitae({ H: 7, R: 1.25, trunkR: 0.12, cards: 380, cell: CELL.thuja, cardW: 0.6, cardH: 0.65 }, s, K) },
  { key: 'shrub', decid: false, cell: CELL.shrub, prof: 0, H: 1.3, shrub: true, build: (s, K) => shrub({ rx: 0.8, ry: 0.62, stems: 6, cards: 120, cell: CELL.shrub, cardW: 0.38, cardH: 0.38 }, s, K) },
  { key: 'yew', decid: false, cell: CELL.thuja, prof: 0, H: 1.2, shrub: true, build: (s, K) => shrub({ rx: 0.75, ry: 0.55, stems: 5, cards: 150, cell: CELL.thuja, cardW: 0.28, cardH: 0.32 }, s, K) },
];
export const HEDGE = { key: 'hedge', build: (s) => hedge(s) };
export const SP = Object.fromEntries(SPECIES.map((s, i) => [s.key, i]));
export const FIRST_SHRUB = SPECIES.findIndex((s) => s.shrub);

// detail: 'high' | 'med' | 'low' -> foliage card density (fewer, larger cards on lower tiers)
export function buildSpeciesGeometries(detail = 'high') {
  const K = detail === 'high' ? 1 : detail === 'med' ? 0.72 : 0.5;
  return SPECIES.map((s, i) => s.build(0.137 + i * 0.071, K));
}
export function buildHedgeGeometry() { return HEDGE.build(0.77); }
