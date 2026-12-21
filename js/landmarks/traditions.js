// Things a Purdue student expects to walk into: Slayter Center, the Amelia Earhart and Boilermaker statues,
// John Purdue's grave, the PURDUE hedge letters, Rush Crossing, the Class of 1897 pillars, John Wooden,
// Triple XXX, Harry's Chocolate Shop (and Von's next door) and Purdue Pete on the game-day sideline.
// Anchors are the Purdue Arboretum's public feature map and OpenStreetMap; looks follow photos on Purdue /
// Arboretum / Wikimedia pages. Plaques carry only wording seen there (or are left blank).
import * as THREE from 'three';
import {
  Merger, mat, canvasTex, textTex, addWeather, addPhoto, makeNightList, lathe, bronzeMat, limestoneTex, concreteTex,
  graniteTex, paverTex, noiseBump, haloTex, rng, extrudePoly, WARM_LIGHT,
} from './_sharedA.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// ---------------------------------------------------------------- small helpers
/** Material with rain/snow response. */
function wx(ctx, opts, wet = 0.3, snow = 1) { return addWeather(new THREE.MeshStandardMaterial(opts), ctx, { wet, snow }); }
/** Box stretched from a to b (length on local y, w on local x, d on local z). */
function strut(M, key, a, b, w, d, uv = 1) {
  const dir = b.clone().sub(a), L = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1));
  M.add(key, new THREE.BoxGeometry(w, L, d), m, uv);
}
function rod(M, key, a, b, r, seg = 5, r1 = r) {
  const dir = b.clone().sub(a), L = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1));
  M.add(key, new THREE.CylinderGeometry(r1, r, L, seg, 1), m);
}
/** Flat horizontal polygon [x,z,...] at height y, planar uv (s m per tile). */
function flatPoly(pts, y, s = 2) {
  const c = []; for (let i = 0; i < pts.length; i += 2) c.push(new THREE.Vector2(pts[i], pts[i + 1]));
  const tri = THREE.ShapeUtils.triangulateShape(c, []);
  const pos = [], uv = [], nor = [];
  for (const t of tri) {
    let [a, b, d] = t.map((i) => c[i]);
    if ((b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x) > 0) [b, d] = [d, b]; // face up
    for (const p of [a, b, d]) { pos.push(p.x, y, p.y); uv.push(p.x / s, p.y / s); nor.push(0, 1, 0); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
/** Quad a-b (bottom edge, left to right as seen from the front) from y0 to y1, uv in metres / (su, sv). */
function wallQuad(ax, az, bx, bz, y0, y1, su = 1, sv = 1, u0 = 0) {
  const L = Math.hypot(bx - ax, bz - az);
  const g = new THREE.BufferGeometry();
  const P = [ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az];
  const U = [u0, y0, u0 + L, y0, u0 + L, y1, u0, y0, u0 + L, y1, u0, y1];
  for (let i = 0; i < U.length; i += 2) { U[i] /= su; U[i + 1] /= sv; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.computeVertexNormals();
  return g;
}
/** Wall frame: p0 = left end as seen from outside, p1 = right end. at(s, off) -> world-group point. */
function facade(p0, p1) {
  const dx = p1[0] - p0[0], dz = p1[1] - p0[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
  const ry = Math.atan2(nx, nz);
  const at = (s, off = 0) => [p0[0] + ux * s + nx * off, p0[1] + uz * s + nz * off];
  const m = (s, y, off = 0, rx = 0, rz = 0) => { const [x, z] = at(s, off); return new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(1, 1, 1)); };
  return {
    L, ry, at, m,
    box: (M, key, s, y, off, w, h, d, uv = 1) => M.add(key, new THREE.BoxGeometry(w, h, d), m(s, y, off), uv),
    plane: (M, key, s, y, off, w, h) => M.add(key, new THREE.PlaneGeometry(w, h), m(s, y, off), 'keep'),
  };
}

/**
 * Posed statue figure from joint positions (metres, facing +z, figure's right = -x). J: pelvis, chest, neck, head,
 * and l/r + Sh, El, Wr, Hip, Kn, An. k = bulk. Tapered limbs, an oval-section trunk, simple head and boots.
 */
function figure(M, key, J, s = 1, k = 1) {
  const P = (n) => V(...J[n]).multiplyScalar(s);
  const Y = V(0, 1, 0);
  const limb = (a, b, r0, r1, mid = 1.08) => {
    const A = P(a), B = P(b), d = B.clone().sub(A), L = d.length();
    const pts = [];
    for (let i = 0; i <= 6; i++) { const u = i / 6; pts.push(new THREE.Vector2((r0 + (r1 - r0) * u) * (1 + (mid - 1) * Math.sin(Math.PI * u * 0.9)) * s * k, u * L)); }
    const q = new THREE.Quaternion().setFromUnitVectors(Y, d.normalize());
    M.add(key, new THREE.LatheGeometry(pts, 12), new THREE.Matrix4().compose(A, q, V(1, 1, 1)), 0.7);
    M.add(key, new THREE.SphereGeometry(r0 * s * k, 12, 8), mat(A.x, A.y, A.z), 0.7);
    M.add(key, new THREE.SphereGeometry(r1 * s * k, 10, 8), mat(B.x, B.y, B.z), 0.7);
  };
  for (const n of ['l', 'r']) {
    limb(n + 'Sh', n + 'El', 0.066, 0.047, 1.12);
    limb(n + 'El', n + 'Wr', 0.048, 0.032, 1.1);
    limb(n + 'Hip', n + 'Kn', 0.092, 0.062, 1.05);
    limb(n + 'Kn', n + 'An', 0.064, 0.047, 1.05);
    const w = P(n + 'Wr'), d = w.clone().sub(P(n + 'El')).normalize();
    M.add(key, new THREE.SphereGeometry(0.043 * s * k, 10, 8), mat(w.x + d.x * 0.05 * s, w.y + d.y * 0.05 * s, w.z + d.z * 0.05 * s), 0.7);
    const a = P(n + 'An');
    M.add(key, new THREE.BoxGeometry(0.12 * s * k, 0.085 * s, 0.27 * s), mat(a.x, a.y - 0.02 * s, a.z + 0.065 * s), 0.7);
  }
  // trunk: waist -> chest -> shoulders, turned to the line of the shoulders
  const pv = P('pelvis'), nk = P('neck'), up = nk.clone().sub(pv), H = up.length(); up.normalize();
  const across = P('lSh').sub(P('rSh')).normalize();
  const fwd = across.clone().cross(up).normalize(), side = up.clone().cross(fwd).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, fwd));
  const prof = [[0.001, -0.06], [0.14, -0.02], [0.152, 0.08], [0.135, 0.22], [0.16, 0.4], [0.19, 0.62], [0.2, 0.78], [0.165, 0.9], [0.07, 1.0], [0.001, 1.01]]
    .map(([r, v]) => new THREE.Vector2(r * s * k, v * H));
  M.add(key, new THREE.LatheGeometry(prof, 18), new THREE.Matrix4().compose(pv, q, V(1, 1, 0.66)), 0.7);
  limb('lSh', 'rSh', 0.07, 0.07, 1);
  limb('lHip', 'rHip', 0.095, 0.095, 1);
  M.add(key, new THREE.TorusGeometry(0.15 * s * k, 0.018 * s, 6, 24).rotateX(Math.PI / 2), new THREE.Matrix4().compose(pv.clone().addScaledVector(up, 0.12 * H), q, V(1, 1, 0.68)), 0.7); // belt
  // neck and head
  limb('neck', 'head', 0.052, 0.05, 1);
  const h = P('head');
  M.add(key, new THREE.SphereGeometry(0.108 * s, 18, 14), mat(h.x, h.y + 0.015 * s, h.z, 0, 0, 0, 0.9, 1.1, 1), 0.7);
  M.add(key, new THREE.SphereGeometry(0.062 * s, 12, 8), mat(h.x, h.y - 0.055 * s, h.z + 0.035 * s, 0, 0, 0, 1.15, 0.85, 1), 0.7);
  M.add(key, new THREE.BoxGeometry(0.026 * s, 0.055 * s, 0.035 * s), mat(h.x, h.y + 0.005 * s, h.z + 0.108 * s, 0.3, 0, 0), 0.7);
  M.add(key, new THREE.SphereGeometry(1, 10, 6), mat(h.x, h.y + 0.045 * s, h.z + 0.082 * s, 0, 0, 0, 0.075 * s, 0.014 * s, 0.022 * s), 0.7); // brow
  return { at: P };
}

// ---------------------------------------------------------------- textures
function leafTex() {
  return canvasTex('g4_leaf', 256, 256, (g, w) => {
    g.fillStyle = '#23421c'; g.fillRect(0, 0, w, w);
    const r = rng(7);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `hsl(${88 + r() * 24},${40 + r() * 22}%,${15 + r() * 25}%)`;
      g.beginPath(); g.ellipse(r() * w, r() * w, 2 + r() * 3, 1.4 + r() * 2, r() * 3, 0, TAU); g.fill();
    }
  });
}
function rubbleTex() {
  return canvasTex('g4_rubble', 512, 256, (g, w, h) => {
    g.fillStyle = '#b4ab9b'; g.fillRect(0, 0, w, h);
    const r = rng(19), nx = 9, ny = 6, cw = w / nx, ch = h / ny, P = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) P.push([i * cw + (j % 2) * cw * 0.5 + (r() - 0.5) * cw * 0.6, j * ch + (j % ny ? (r() - 0.5) * ch * 0.6 : 0)]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = [P[j * (nx + 1) + i], P[j * (nx + 1) + i + 1], P[(j + 1) * (nx + 1) + i + 1], P[(j + 1) * (nx + 1) + i]];
      const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4, t = r();
      g.fillStyle = t < 0.5 ? `hsl(38,7%,${34 + r() * 22}%)` : t < 0.8 ? `hsl(24,18%,${30 + r() * 18}%)` : `hsl(215,9%,${27 + r() * 16}%)`;
      for (const ox of [-w, 0]) {
        g.beginPath();
        q.forEach((p, k) => { const x = p[0] + (cx - p[0]) * 0.09 + ox, y = p[1] + (cy - p[1]) * 0.11; if (k) g.lineTo(x, y); else g.moveTo(x, y); });
        g.closePath(); g.fill();
      }
    }
  });
}
function latticeTex() {
  return canvasTex('g4_lattice', 256, 256, (g, w) => {
    g.clearRect(0, 0, w, w);
    g.strokeStyle = '#d3992a'; g.lineWidth = 15;
    for (let k = -4; k <= 8; k++) {
      g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64 + w, w); g.stroke();
      g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64 - w, w); g.stroke();
    }
    g.fillStyle = '#f0bc45';
    for (let x = 0; x <= w; x += 64) for (let y = 0; y <= w; y += 64) { g.beginPath(); g.arc(x, y, 17, 0, TAU); g.fill(); }
  });
}
const lines = (g, list, w) => { // small cast lettering suggested by broken strokes (text deliberately not reproduced)
  const r = rng(61);
  for (const [y, hh, wd] of list) {
    let x = (w - wd) / 2;
    while (x < (w + wd) / 2) { const l = 8 + r() * 30; g.fillRect(x, y, Math.min(l, (w + wd) / 2 - x), hh); x += l + 7; }
  }
};
function glowPlane(M, key, x, y, z, sx, sz) { M.add(key, new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2), mat(x, y, z), 'keep'); }
function glowMat(night, color, peak) {
  const m = new THREE.MeshBasicMaterial({ map: haloTex(), color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 });
  night.fx.push((n) => { m.opacity = n * peak; });
  return m;
}
const lamp = (night, color, emissive, n, d = 0, rough = 0.4) => night.add(new THREE.MeshStandardMaterial({ color, emissive, roughness: rough }), d, n);
const signMat = (night, map, n = 1.6, d = 0.12) => night.add(new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, roughness: 0.55 }), d, n);

// =====================================================================================  Slayter Center
// Outdoor bandshell on Slayter Hill (dedicated 1965): three steel legs meet high above the stage, a concrete
// canopy hangs from them on steel cables, tall white fins ring a flaring stage, fieldstone walls behind.
// Local frame: +z = toward the audience on the hill (north-west), +x = audience's right.
function buildSlayter(ctx, night, site) {
  const O = { x: -722.8, z: -512.6 }, RY = Math.atan2(-0.58, -0.815);
  const G = site('slayter', O.x, O.z, 1500, 260);
  G.far.rotation.y = G.near.rotation.y = RY;
  const c = Math.cos(RY), s = Math.sin(RY);
  const W = (lx, lz) => [O.x + lx * c + lz * s, O.z - lx * s + lz * c];
  const solid = (pts, y0, y1) => ctx.collide.addPolygon(pts.flatMap(([x, z]) => W(x, z)), y0, y1);
  const box = (lx, lz, w, d, ry, y0, y1) => { const [x, z] = W(lx, lz); ctx.collide.addBox(x, z, w, d, RY + ry, y0, y1); };
  const M = G.M, D = G.D, SY = 1.0; // stage height

  // ---- stage: flaring horn, curved front edge, dark fascia, three-step stairs at the front
  const front = []; for (let i = 0; i <= 12; i++) { const x = -10.8 + (21.6 * i) / 12; front.push([x, 6.2 + 1.2 * (1 - (x / 10.8) ** 2)]); }
  const stage = [[-6.8, -9.2], ...front, [6.8, -9.2]];
  M.add('stageTop', flatPoly(stage.flat(), SY, 3));
  for (let i = 0; i < stage.length; i++) {
    const a = stage[i], b = stage[(i + 1) % stage.length];
    M.add('fascia', wallQuad(a[0], a[1], b[0], b[1], 0, SY - 0.12, 2, 2));
    M.add('conc', wallQuad(a[0], a[1], b[0], b[1], SY - 0.12, SY, 2, 2));
  }
  solid(stage, 0, SY);
  for (const sx of [-6.4, 6.4]) {
    const z0 = 6.2 + 1.2 * (1 - (sx / 10.8) ** 2) - 0.1;
    for (let k = 1; k <= 2; k++) {
      const h = SY - k * 0.33, z = z0 + k * 0.42 - 0.21;
      M.box('conc', 2.6, h, 0.46, sx, h / 2, z, 0, 2);
      box(sx, z, 2.6, 0.46, 0, 0, h);
    }
  }
  // ---- apron: crescent of paving between stage and lawn
  const apron = [];
  for (let i = 0; i <= 16; i++) { const x = -14 + (28 * i) / 16; apron.push([x, 6.6 + 7.4 * Math.sqrt(Math.max(0, 1 - (x / 14.2) ** 2))]); }
  M.add('apron', flatPoly([[-14, 5.4], ...apron, [14, 5.4]].flat(), 0.035, 3));

  // ---- the white fins ringing the stage (rounded tops, different widths)
  const fin = (w, h) => {
    const p = [-w * 0.5, 0, w * 0.5, 0, w * 0.47, h * 0.45, w * 0.36, h * 0.84];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; p.push(Math.cos(a) * w * 0.34, h * 0.9 + Math.sin(a) * h * 0.1); }
    p.push(-w * 0.36, h * 0.84, -w * 0.47, h * 0.45);
    return extrudePoly(p, 0.5, { bevel: 0.09 });
  };
  const fins = [];
  const run = (ax, az, bx, bz, n, ws, hs) => { for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0.5; fins.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, w: ws[i % ws.length], h: hs[i % hs.length] }); } };
  run(-10.9, 5.4, -7.0, -7.2, 6, [2.0, 1.25, 1.35, 1.2, 1.35, 1.5], [7.3, 6.8, 6.6, 6.8, 6.6, 6.5]);
  run(-5.3, -8.5, 5.3, -8.5, 7, [1.3, 1.2, 1.15, 1.75, 1.15, 1.2, 1.3], [6.6, 6.4, 6.5, 6.3, 6.5, 6.4, 6.6]);
  run(7.0, -7.2, 10.9, 5.4, 6, [1.5, 1.35, 1.2, 1.35, 1.25, 2.0], [6.5, 6.6, 6.8, 6.6, 6.8, 7.3]);
  for (const f of fins) {
    const ry = Math.atan2(-f.x, 1.0 - f.z) * (Math.abs(f.x) < 6 && f.z < -8 ? 0.25 : 1);
    M.add('fin', fin(f.w, f.h), mat(f.x, SY, f.z, 0, ry, 0), 2);
    box(f.x, f.z, f.w, 0.55, ry, SY, SY + f.h);
  }
  // amber lattice screens between the fins
  for (let i = 0; i < fins.length - 1; i++) {
    const a = fins[i], b = fins[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z); if (len > 4) continue;
    const q = wallQuad(a.x * 1.025, a.z * 1.02 - 0.12, b.x * 1.025, b.z * 1.02 - 0.12, SY + 2.6, SY + 5.9, 1.2, 1.2);
    M.add('lattice', q);
  }

  // ---- canopy: trapezoid in plan with a bowed front, shallow hull underneath, hung by cables
  const poly = (pts, u) => { const n = pts.length - 1, t = Math.min(n - 1e-6, u * n), i = Math.floor(t), f = t - i; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]; };
  const BK = [[-6.5, -10.0], [0.3, -9.0], [6.7, -9.7]], FR = [[-12.0, 9.3], [-6.1, 11.1], [0, 11.5], [5.8, 11.2], [12.2, 9.8]];
  const YE = 10.55, YT = 11.05, NU = 20, NV = 14;
  const at = (u, v) => { const a = poly(BK, u), b = poly(FR, u); return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v]; };
  const under = (u, v) => YE - 1.25 * (1 - (2 * u - 1) ** 2) * Math.sin(Math.PI * (0.12 + 0.76 * v));
  const sheet = (yf, up, su) => {
    const pos = [], uv = [];
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => { const u = a / NU, v = b / NV, p = at(u, v); return [p[0], yf(u, v), p[1]]; });
      const order = up ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      for (const k of order) { pos.push(...q[k]); uv.push(q[k][0] / su, q[k][2] / su); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    return g;
  };
  M.add('soffit', sheet(under, false, 2.4));
  M.add('roofTop', sheet(() => YT, true, 3));
  const rim = [];
  for (let i = 0; i <= NU; i++) rim.push([i / NU, 1]);
  for (let j = NV; j >= 0; j--) rim.push([1, j / NV]);
  for (let i = NU; i >= 0; i--) rim.push([i / NU, 0]);
  for (let j = 0; j <= NV; j++) rim.push([0, j / NV]);
  for (let k = 0; k < rim.length - 1; k++) {
    const [u0, v0] = rim[k], [u1, v1] = rim[k + 1];
    const a = at(u0, v0), b = at(u1, v1);
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) continue;
    const g = new THREE.BufferGeometry();
    const P = [a[0], under(u0, v0), a[1], b[0], under(u1, v1), b[1], b[0], YT + 0.06, b[1], a[0], under(u0, v0), a[1], b[0], YT + 0.06, b[1], a[0], YT + 0.06, a[1]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
    M.add('steel', g, null, 1);
  }
  for (let i = 1; i < 8; i++) for (let j = 1; j < 6; j++) {
    const u = i / 8, v = j / 6, p = at(u, v);
    M.add('down', new THREE.CircleGeometry(0.16, 8).rotateX(Math.PI / 2), mat(p[0], under(u, v) - 0.03, p[1]), 'keep');
  }

  // ---- tripod, apex block and spire, cable crown
  const apex = V(0, 25.0, 0.2), feet = [V(-18.6, 0, 1.2), V(18.6, 0, 1.2), V(0, 0, -20.5)];
  for (const F of feet) {
    const dir = apex.clone().sub(F).normalize();
    const side = dir.clone().cross(UP).normalize(), nrm = side.clone().cross(dir).normalize();
    const basis = new THREE.Matrix4().makeBasis(side, dir, nrm), q = new THREE.Quaternion().setFromRotationMatrix(basis);
    const L = F.distanceTo(apex), mid = F.clone().add(apex).multiplyScalar(0.5);
    const beam = (w, h, d, off, up) => M.add('steel', new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().compose(mid.clone().addScaledVector(nrm, off).addScaledVector(dir, up), q, V(1, 1, 1)), 1);
    beam(0.16, L, 0.86, 0, 0);
    for (const o of [-0.43, 0.43]) beam(0.62, L, 0.12, o, 0);
    for (let t = 3; t < L - 2; t += 2.6) beam(0.58, 0.07, 0.8, 0, t - L / 2);
    // sloped wedge footing
    const h = Math.hypot(F.x, F.z - apex.z), ix = -F.x / h, iz = (apex.z - F.z) / h; // toward the apex, in plan
    const wedge = extrudePoly([-1.3, 0, 2.3, 0, 1.55, 1.75, 0.6, 1.75], 1.5, { bevel: 0.04 });
    M.add('foot', wedge, mat(F.x, 0, F.z, 0, Math.atan2(-iz, ix), 0), 2);
    box(F.x + ix * 0.5, F.z + iz * 0.5, 1.6, 3.4, Math.atan2(ix, iz), 0, 1.75);
  }
  M.box('steel', 1.25, 0.55, 1.25, apex.x, apex.y + 0.05, apex.z, Math.PI / 4);
  M.add('steel', new THREE.CylinderGeometry(0.02, 0.16, 2.6, 8), mat(apex.x, apex.y + 1.55, apex.z));
  M.add('steel', new THREE.CylinderGeometry(0.25, 1.05, 1.0, 20), mat(apex.x, apex.y - 1.75, apex.z));
  rod(M, 'steel', V(0, apex.y - 1.3, apex.z), V(0, apex.y - 0.2, apex.z), 0.14, 8);
  const anchors = [];
  for (const v of [0.06, 0.34, 0.63, 0.94]) for (let i = 0; i <= 8; i++) anchors.push(at(0.03 + 0.94 * (i / 8), v));
  for (const [x, z] of anchors) {
    const a = Math.atan2(z - apex.z, x);
    rod(M, 'cable', V(Math.cos(a) * 0.95, apex.y - 2.25, apex.z + Math.sin(a) * 0.95), V(x, YT + 0.02, z), 0.028, 3);
    M.add('steel', new THREE.CylinderGeometry(0.09, 0.13, 0.14, 6), mat(x, YT + 0.07, z));
  }

  // ---- fieldstone walls round the back and sides (iron rail on top), low walls flanking the front
  const wall = (ax, az, bx, bz, h, rail) => {
    const L = Math.hypot(bx - ax, bz - az), ry = Math.atan2(-(bz - az), bx - ax), mx = (ax + bx) / 2, mz = (az + bz) / 2;
    M.box('rubble', L, h, 0.55, mx, h / 2, mz, ry, 2.4);
    M.box('conc', L + 0.1, 0.12, 0.68, mx, h + 0.06, mz, ry, 2);
    box(mx, mz, L, 0.6, ry, 0, h + (rail ? 0.95 : 0.12));
    if (!rail) return;
    D.box('iron', L, 0.06, 0.07, mx, h + 0.95, mz, ry);
    D.box('iron', L, 0.04, 0.04, mx, h + 0.3, mz, ry);
    const n = Math.floor(L / 0.42);
    for (let i = 0; i <= n; i++) D.box('iron', 0.035, 0.85, 0.035, ax + ((bx - ax) * i) / n, h + 0.52, az + ((bz - az) * i) / n, ry);
  };
  wall(-24, 6.7, -13.6, -25.6, 1.35, true);
  wall(-13.4, -25.9, 17.2, -22.9, 1.35, true);
  wall(17.3, -22.6, 24.6, 8.4, 1.35, true);
  wall(-23.8, 7.0, -18.2, 7.9, 0.85, false);
  wall(-16.0, 8.2, -13.2, 8.6, 0.85, false);
  wall(14.2, 8.9, 24.4, 8.7, 0.85, false);
  // flag pole in front of the left wall
  M.add('pole', new THREE.CylinderGeometry(0.05, 0.11, 12, 8), mat(-15.5, 6, 11.5));
  M.add('pole', new THREE.SphereGeometry(0.13, 8, 6), mat(-15.5, 12.1, 11.5));
  { const [x, z] = W(-15.5, 11.5); ctx.collide.addCircle(x, z, 0.14, 0, 12); }
  glowPlane(M, 'pool', 0, SY + 0.03, -0.5, 24, 18);

  G.mats = {
    stageTop: wx(ctx, { map: concreteTex(), color: 0xcdbfa6, roughness: 0.85 }, 0.45),
    apron: wx(ctx, { map: concreteTex(), color: 0x9b9a96, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -5 }, 0.45),
    fascia: wx(ctx, { color: 0x2a2220, roughness: 0.7 }, 0.2),
    conc: wx(ctx, { map: concreteTex(), color: 0xc9c3b6, roughness: 0.85 }, 0.45),
    fin: wx(ctx, { map: limestoneTex(false), color: 0xfffaf0, bumpMap: noiseBump('lime'), bumpScale: 0.2, roughness: 0.68 }, 0.2, 0.9),
    lattice: wx(ctx, { map: latticeTex(), color: 0xffffff, alphaTest: 0.4, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.45 }, 0.1, 0),
    soffit: night.add(new THREE.MeshStandardMaterial({ map: canvasTex('g4_soffit', 128, 128, (g, w) => { g.fillStyle = '#e7e4da'; g.fillRect(0, 0, w, w); g.strokeStyle = '#b7b3a8'; g.lineWidth = 2; g.strokeRect(0, 0, w, w); }), emissive: 0x6b6250, roughness: 0.75 }), 0.06, 0.22),
    roofTop: wx(ctx, { color: 0x5d5c60, metalness: 0.4, roughness: 0.55 }, 0.3),
    steel: wx(ctx, { color: 0x342a2e, metalness: 0.6, roughness: 0.45 }, 0.15, 0.6),
    cable: wx(ctx, { color: 0xb9bdc2, metalness: 0.85, roughness: 0.35 }, 0.05, 0),
    down: lamp(night, 0xd8d4c8, WARM_LIGHT, 2.6),
    foot: wx(ctx, { map: graniteTex(true), color: 0x8a8890, roughness: 0.6 }, 0.3),
    rubble: wx(ctx, { map: rubbleTex(), bumpMap: rubbleTex(), bumpScale: 1.2, roughness: 0.9 }, 0.45),
    iron: wx(ctx, { color: 0x141416, metalness: 0.7, roughness: 0.45 }, 0.1, 0.4),
    pole: wx(ctx, { color: 0xc4c8cc, metalness: 0.8, roughness: 0.3 }, 0.05, 0.3),
    pool: glowMat(night, 0xffc98a, 0.32),
  };
  G.noCast = ['cable', 'down', 'pool', 'apron', 'lattice'];
}

// =====================================================================================  Amelia Earhart
// Ernest Shelton's figure (an 8 ft bronze, flight jacket and trousers, one hand on an upright propeller) on a
// round limestone drum in a paver circle at the Earhart Dining Court door; unveiled April 16, 2009.
function buildEarhart(ctx, night, site) {
  const X = -936.8, Z = 195.0;
  const G = site('earhart', X, Z, 420, 150);
  const M = G.M;
  M.add('pave', new THREE.CircleGeometry(3.4, 48).rotateX(-Math.PI / 2), mat(0, 0.045, 0), 'keep');
  M.add('band', new THREE.RingGeometry(3.4, 3.72, 48).rotateX(-Math.PI / 2), mat(0, 0.048, 0), 'keep');
  M.add('lime', lathe([0.001, 0, 0.68, 0, 0.68, 0.06, 0.74, 0.08, 0.74, 0.66, 0.72, 0.67, 0.72, 0.69, 0.74, 0.7, 0.74, 0.98, 0.71, 1.07, 0.62, 1.12, 0.001, 1.13], 40), null, 1.6);
  const PY = 1.13;
  M.add('bronzeD', new THREE.BoxGeometry(1.05, 0.2, 0.8), mat(0, PY + 0.09, 0, 0, 0.06, 0), 1);
  const SC = 1.3, Y0 = PY + 0.19, FX = 0.14;
  const J = {
    pelvis: [0, 0.94, 0], chest: [0.01, 1.26, 0.0], neck: [0.015, 1.47, 0], head: [0.02, 1.6, 0.012],
    rSh: [-0.17, 1.4, 0], rEl: [-0.37, 1.2, 0.04], rWr: [-0.47, 1.43, 0.07],
    lSh: [0.2, 1.4, 0], lEl: [0.27, 1.11, -0.02], lWr: [0.27, 0.85, 0.03],
    rHip: [-0.085, 0.9, 0], rKn: [-0.09, 0.49, 0.01], rAn: [-0.085, 0.07, 0],
    lHip: [0.085, 0.9, 0], lKn: [0.02, 0.5, 0.075], lAn: [-0.035, 0.07, 0.1],
  };
  const body = new Merger();
  figure(body, 'bronze', J, SC, 1.02);
  for (const [k2, list] of body.parts) for (const g of list) M.add(k2, g, mat(FX, Y0, 0));
  const hd = V(...J.head).multiplyScalar(SC).add(V(FX, Y0, 0));
  const r = rng(5);
  for (let i = 0; i < 60; i++) { // short tousled hair
    const a = r() * TAU, el = -0.1 + r() * 1.6, dz = Math.sin(a) * Math.cos(el);
    if (dz > 0.4 && el < 0.75) continue;
    M.add('bronze', new THREE.IcosahedronGeometry(0.034 + r() * 0.022, 0), mat(hd.x + Math.cos(a) * Math.cos(el) * 0.135, hd.y + 0.02 + Math.sin(el) * 0.145, hd.z + dz * 0.14 - 0.015), 0.7);
  }
  // flight jacket: blouson over the waist, open collar, flap pockets
  M.add('bronze', new THREE.CylinderGeometry(0.2, 0.175, 0.19, 16, 1, true), mat(FX, Y0 + 1.06 * SC, 0, 0, 0, 0, SC, SC, SC * 0.7), 0.7);
  for (const sx of [-1, 1]) {
    M.add('bronze', new THREE.BoxGeometry(0.075, 0.19, 0.03), mat(FX + sx * 0.065 * SC, Y0 + 1.38 * SC, 0.128 * SC, -0.12, 0, sx * 0.5), 0.7);
    M.add('bronze', new THREE.BoxGeometry(0.12, 0.085, 0.035), mat(FX + sx * 0.085 * SC, Y0 + 1.12 * SC, 0.138 * SC), 0.7);
  }
  // propeller, stood on end beside her: two twisted blades and a bored hub
  const hx = FX + J.rWr[0] * SC - 0.08, hz = J.rWr[2] * SC - 0.02;
  const blade = (sign) => {
    const g = extrudePoly([-0.05, 0.1, 0.05, 0.1, 0.085, 0.45, 0.14, 0.85, 0.12, 1.15, 0.02, 1.36, -0.07, 1.15, -0.09, 0.8, -0.075, 0.4], 0.055, { bevel: 0.015 });
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = 0.45 * (y / 1.36), x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * Math.cos(a) - z * Math.sin(a), y * sign, x * Math.sin(a) + z * Math.cos(a)); }
    if (sign < 0) { const gg = g.index ? g.toNonIndexed() : g, q = gg.attributes.position.array; for (let i = 0; i < q.length; i += 9) for (let k = 0; k < 3; k++) { const t = q[i + 3 + k]; q[i + 3 + k] = q[i + 6 + k]; q[i + 6 + k] = t; } gg.computeVertexNormals(); return gg; }
    g.computeVertexNormals(); return g;
  };
  const HY = PY + 1.36 + 0.02;
  M.add('bronzeD', blade(1), mat(hx, HY, hz), 0.7);
  M.add('bronzeD', blade(-1), mat(hx, HY, hz), 0.7);
  M.add('bronzeD', new THREE.TorusGeometry(0.1, 0.045, 8, 20), mat(hx, HY, hz), 0.7);
  // engraving on the front of the drum
  const eng = textTex(1024, 512, (g, w) => {
    g.clearRect(0, 0, w, 512); g.fillStyle = '#35322d'; g.textAlign = 'center';
    g.font = '64px Arial, sans-serif'; g.fillText('Amelia Earhart', w / 2, 110);
    g.font = '34px Arial, sans-serif'; g.fillText('Aviator, Mentor, Inspirer of Dreams', w / 2, 232);
    g.font = '24px Arial, sans-serif';
    ['Purdue faculty 1935 – 1937: career counselor for women', 'and adviser in aeronautics', 'Sculpture by Ernest Shelton, cast from his 1969 original', 'A gift of Susan Bulkeley Butler · unveiled April 16, 2009'].forEach((t, i) => g.fillText(t, w / 2, 300 + i * 40));
  });
  M.add('engr', new THREE.CylinderGeometry(0.743, 0.743, 0.92, 32, 1, true, -1.25, 2.5), mat(0, 0.55, 0), 'keep');

  // ---- dining court entrance behind her: flat canopy, lettered fascia, glazed doors
  const F = facade([-941.3 - X, 190.55 - Z], [-934.1 - X, 190.55 - Z]);
  F.box(M, 'canopy', F.L / 2, 3.95, 0.85, F.L + 1.4, 0.42, 2.0);
  F.box(M, 'cream', F.L / 2, 3.45, 0.06, F.L, 0.56, 0.12);
  F.plane(M, 'court', F.L / 2, 3.45, 0.125, 5.2, 0.46);
  for (let i = 0; i < 6; i++) {
    const s0 = 0.45 + i * ((F.L - 0.9) / 6) + (F.L - 0.9) / 12;
    F.plane(M, 'doorGlass', s0, 1.55, 0.04, (F.L - 0.9) / 6 - 0.14, 2.9);
    F.box(M, 'alu', s0 - (F.L - 0.9) / 12, 1.57, 0.08, 0.08, 3.15, 0.1);
    F.box(M, 'alu', s0 + 0.22, 1.1, 0.1, 0.04, 0.5, 0.05);
  }
  F.box(M, 'alu', F.L - 0.45, 1.57, 0.08, 0.08, 3.15, 0.1);
  F.box(M, 'alu', F.L / 2, 3.1, 0.08, F.L - 0.8, 0.09, 0.1);
  for (const sx of [0.2, F.L - 0.2]) { const [px, pz] = F.at(sx, 1.55); M.add('cream', new THREE.CylinderGeometry(0.17, 0.17, 3.75, 14), mat(px, 1.87, pz), 1); ctx.collide.addCircle(X + px, Z + pz, 0.2, 0, 3.75); }
  glowPlane(M, 'pool', F.at(F.L / 2, 1.2)[0], 0.07, F.at(F.L / 2, 1.2)[1], 9, 5);

  const court = textTex(1024, 92, (g, w, h) => { g.fillStyle = '#e9e2cf'; g.fillRect(0, 0, w, h); g.fillStyle = '#17140f'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 60px Georgia, serif'; g.fillText('EARHART DINING COURT', w / 2, h / 2 + 3); });
  const lit = (m) => { night.add(m, 0, 1); m.emissive.set(0x140c06); return m; };
  G.mats = {
    pave: wx(ctx, { map: paverTex('concrete'), color: 0xd9b7a4, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 }, 0.5, 0.45),
    band: wx(ctx, { map: concreteTex(), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -7 }, 0.45),
    lime: addPhoto(wx(ctx, { map: limestoneTex(false), color: 0xf4efe6, roughness: 0.7 }, 0.35), ctx, 'limestone', { tile: 1.6, color: [0.6, 0.56, 0.48] }),
    bronze: lit(wx(ctx, { color: 0x6d4f36, metalness: 0.62, roughness: 0.36, bumpMap: noiseBump('bronze'), bumpScale: 1.4 }, 0.15)),
    bronzeD: lit(wx(ctx, { color: 0x564030, metalness: 0.62, roughness: 0.44, bumpMap: noiseBump('bronze'), bumpScale: 1.6 }, 0.15)),
    engr: new THREE.MeshStandardMaterial({ map: eng, transparent: true, alphaTest: 0.25, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    canopy: wx(ctx, { color: 0xc9b9ae, roughness: 0.6 }, 0.25),
    cream: wx(ctx, { color: 0xe9e2cf, roughness: 0.7 }, 0.25),
    court: signMat(night, court, 0.75, 0.02),
    doorGlass: lamp(night, 0x51677a, 0xffdcaa, 0.26, 0, 0.04),
    alu: wx(ctx, { color: 0xa9aeb2, metalness: 0.7, roughness: 0.35 }, 0.1, 0.3),
    pool: glowMat(night, 0xffd9a0, 0.45),
  };
  G.noCast = ['pave', 'band', 'engr', 'pool', 'court', 'doorGlass'];
  ctx.collide.addCircle(X, Z, 0.76, 0, 3.6);
  ctx.labels.add({ name: 'Amelia Earhart Statue', x: X, z: Z, r: 11 });
}

// =====================================================================================  John Purdue's grave
// Memorial Mall, just east of the 1894 fountain: a plain arched stone (weathered blank) on a slab, the Class of
// 1946's bronze tablet in front of it, juniper around.
function buildGrave(ctx, night, site) {
  const X = -42.5, Z = 221.5;
  const G = site('grave', X, Z, 260, 110);
  const M = G.M;
  const YAW = -Math.PI / 2; // faces the fountain
  G.far.rotation.y = G.near.rotation.y = YAW;
  M.add('mulch', new THREE.CircleGeometry(1.95, 32).rotateX(-Math.PI / 2), mat(0, 0.04, 0), 'keep');
  M.box('slab', 0.9, 0.14, 0.62, 0, 0.07, -0.05, 0, 1);
  const arch = (w, h) => { const p = [-w / 2, 0, w / 2, 0]; for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; p.push(Math.cos(a) * w / 2, h - w / 2 + Math.sin(a) * w / 2); } return p; };
  M.add('stone', extrudePoly(arch(0.62, 0.98), 0.24, { bevel: 0.025 }), mat(0, 0.14, -0.14), 0.8);
  M.add('stone', extrudePoly(arch(0.55, 0.9), 0.05, { bevel: 0.014 }), mat(0, 0.14, -0.005), 0.8);
  // tablet, sloped toward the reader
  M.box('slab', 0.92, 0.1, 0.5, 0, 0.05, 0.48, 0, 1);
  M.add('tablet', new THREE.PlaneGeometry(0.84, 0.44), mat(0, 0.155, 0.48, -Math.PI / 2 + 0.2, 0, 0), 'keep');
  const tab = textTex(768, 402, (g, w, h) => {
    g.fillStyle = '#4a3420'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9a766'; g.lineWidth = 10; g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = '#e6cd92'; g.textAlign = 'center';
    g.font = 'bold 44px Georgia, serif'; g.fillText('Class of 1946 Memorial Gifts', w / 2, 66);
    g.font = 'bold 36px Georgia, serif'; g.fillText('Dedicated April 26, 1997', w / 2, 208);
    lines(g, [[92, 9, 660], [115, 9, 680], [138, 9, 640], [161, 9, 340], [238, 9, 670], [261, 9, 650], [284, 9, 690], [307, 9, 660], [330, 9, 590]], w);
  });
  // juniper round the back and sides
  const r = rng(29);
  for (let i = 0; i < 520; i++) {
    const a = r() * TAU, d = 0.55 + Math.sqrt(r()) * 1.3, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (z > -0.1 && Math.abs(x) < 0.66) continue;
    const s = 0.065 + r() * 0.085;
    M.add('juniper', new THREE.IcosahedronGeometry(s, 0), mat(x, 0.08 + s * 0.3, z, r(), r() * TAU, r(), 1, 0.6, 1), 0.3);
  }
  G.mats = {
    mulch: wx(ctx, { color: 0x6a4c36, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 }, 0.4),
    slab: wx(ctx, { map: concreteTex(), color: 0xaaa69c, roughness: 0.9 }, 0.45),
    stone: wx(ctx, { map: limestoneTex(false), color: 0xbfc3c4, bumpMap: noiseBump('lime'), bumpScale: 0.8, roughness: 0.85 }, 0.45),
    tablet: wx(ctx, { map: tab, metalness: 0.65, roughness: 0.42 }, 0.1, 0.15),
    juniper: wx(ctx, { map: leafTex(), color: 0xd4ecd8, roughness: 0.95, flatShading: true }, 0.3, 0.42),
  };
  G.noCast = ['mulch', 'tablet'];
  ctx.collide.addBox(X + 0.14, Z, 0.3, 0.66, 0, 0, 1.15);
  ctx.labels.add({ name: 'John Purdue’s Grave', x: X, z: Z, r: 6 });
}

// =====================================================================================  Boilermaker statue
// Jon Hair's 18 ft bronze (2005) on University Drive beside Ross-Ade: a boilermaker in a brimmed hard hat,
// hammer raised over an anvil on its block, on a faceted black granite base. Faces east, away from the stadium.
function buildBoilermaker(ctx, night, site) {
  const X = -257.4, Z = -816.3;
  const G = site('boilermakerStatue', X, Z, 650, 200);
  const M = G.M;
  G.far.rotation.y = G.near.rotation.y = Math.PI / 2;
  const PH = 1.9;
  const frustum = (w0, d0, w1, d1, y0, y1) => {
    const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = p.getY(i) > 0; p.setXYZ(i, p.getX(i) * (t ? w1 : w0), t ? y1 : y0, p.getZ(i) * (t ? d1 : d0)); }
    const gg = g.toNonIndexed(); gg.computeVertexNormals(); return gg;
  };
  M.add('granite', frustum(4.3, 3.9, 3.7, 3.3, 0, PH - 0.22), null, 2);
  M.add('granite', frustum(3.95, 3.55, 3.95, 3.55, PH - 0.22, PH), null, 2);
  const SC = 2.55, FZ = -0.35, Y0 = PH;
  const J = {
    pelvis: [0, 0.83, 0], chest: [0.01, 1.13, 0.09], neck: [0.0, 1.35, 0.17], head: [-0.02, 1.45, 0.24],
    rSh: [-0.21, 1.29, 0.13], rEl: [-0.45, 1.46, 0.08], rWr: [-0.38, 1.73, 0.14],
    lSh: [0.22, 1.29, 0.16], lEl: [0.36, 1.06, 0.3], lWr: [0.27, 0.93, 0.52],
    rHip: [-0.1, 0.8, 0], rKn: [-0.34, 0.45, -0.07], rAn: [-0.54, 0.08, -0.14],
    lHip: [0.1, 0.8, 0.02], lKn: [0.3, 0.5, 0.26], lAn: [0.33, 0.08, 0.16],
  };
  const body = new Merger();
  figure(body, 'bronze', J, SC, 1.2);
  for (const [k2, list] of body.parts) for (const g of list) M.add(k2, g, mat(0, Y0, FZ));
  const at3 = (n) => V(...J[n]).multiplyScalar(SC).add(V(0, Y0, FZ));
  const hd = at3('head');
  M.add('bronze', new THREE.SphereGeometry(0.135 * SC, 22, 10, 0, TAU, 0, Math.PI * 0.5), mat(hd.x, hd.y + 0.05 * SC, hd.z, 0.2, 0, 0), 1);
  M.add('bronze', new THREE.CylinderGeometry(0.18 * SC, 0.185 * SC, 0.018 * SC, 26), mat(hd.x, hd.y + 0.052 * SC, hd.z, 0.2, 0, 0), 1);
  // hammer in the raised hand, head square to the swing
  const rh = at3('rWr').add(V(0, 0.14, 0));
  rod(M, 'bronze', rh.clone().add(V(-0.3, -0.05, 0)), rh.clone().add(V(0.55, 0.12, 0)), 0.055, 8);
  M.add('bronze', new THREE.CylinderGeometry(0.15, 0.15, 0.55, 8), mat(rh.x + 0.55, rh.y + 0.12, rh.z, Math.PI / 2, 0, 0), 1);
  // anvil on its block with the boiler plate being riveted
  const lh = at3('lWr');
  const AY = lh.y - 0.24, AZ = Math.max(0.75, lh.z - 0.1), BH = AY - PH - 0.52;
  M.box('bronze', 0.82, BH, 0.82, 0, PH + BH / 2, AZ);
  M.box('bronze', 0.7, 0.14, 0.55, 0, PH + BH + 0.07, AZ);
  M.box('bronze', 0.34, 0.26, 0.32, 0, PH + BH + 0.26, AZ);
  M.box('bronze', 0.95, 0.18, 0.46, -0.05, AY - 0.04, AZ);
  M.add('bronze', new THREE.ConeGeometry(0.17, 0.55, 10), mat(0.69, AY - 0.04, AZ, 0, 0, -Math.PI / 2), 1);
  M.add('bronze', new THREE.CylinderGeometry(0.85, 0.85, 0.66, 20, 1, true, -0.9, 1.8), mat(0.05, AY + 0.1 - 0.85 * Math.cos(0), AZ, 0, 0, 0), 1);
  rod(M, 'bronze', lh, V(lh.x + 0.12, AY + 0.14, AZ), 0.035, 6);
  rod(M, 'bronze', V(-1.15, PH + 0.1, 0.85), V(-0.45, PH + 1.25, 0.2), 0.05, 6); // sledge leaning at his feet
  M.add('bronze', new THREE.CylinderGeometry(0.14, 0.14, 0.34, 8), mat(-1.18, PH + 0.14, 0.9, 0, 0, Math.PI / 2), 1);
  // planting round the base
  const r = rng(77);
  for (let i = 0; i < 150; i++) {
    const t = r() * 4, side = Math.floor(t), f = (t - side) * 2 - 1, s = 0.18 + r() * 0.2;
    const x = side === 0 ? f * 2.6 : side === 1 ? f * 2.6 : side === 2 ? -2.6 : 2.6, z = side === 0 ? -2.4 : side === 1 ? 2.4 : f * 2.4;
    M.add('shrub', new THREE.IcosahedronGeometry(s, 0), mat(x + (r() - 0.5) * 0.3, s * 0.55, z + (r() - 0.5) * 0.3, r(), r() * TAU, r()), 0.4);
  }
  for (const sx of [-1.4, 1.4]) { M.box('fixture', 0.34, 0.16, 0.34, sx, 0.08, 3.05); M.add('lens', new THREE.CircleGeometry(0.12, 10).rotateX(-Math.PI / 2), mat(sx, 0.17, 3.05), 'keep'); }
  glowPlane(M, 'pool', 0, 0.06, 1.0, 10, 9);
  const br = wx(ctx, { color: 0x33231a, metalness: 0.82, roughness: 0.34, bumpMap: noiseBump('bronze'), bumpScale: 0.6 }, 0.15);
  night.add(br, 0, 1); br.emissive.set(0x1c1006); // floodlit after dark
  G.mats = {
    granite: wx(ctx, { map: graniteTex(true), color: 0x1c1d21, metalness: 0.2, roughness: 0.12 }, 0.1),
    bronze: br,
    shrub: wx(ctx, { map: leafTex(), color: 0xc8d8a0, roughness: 0.95, flatShading: true }, 0.3, 0.8),
    fixture: wx(ctx, { color: 0x18181a, roughness: 0.5, metalness: 0.6 }, 0.1),
    lens: lamp(night, 0x333330, WARM_LIGHT, 3.5),
    pool: glowMat(night, 0xffd49a, 0.55),
  };
  G.noCast = ['pool', 'lens'];
  ctx.collide.addBox(X, Z, 3.6, 4.1, 0, 0, PH);
  ctx.labels.add({ name: 'Boilermaker Statue', x: X, z: Z, r: 16 });
}

// =====================================================================================  PURDUE hedge letters
// Little-leaf boxwood letters on the lawn at the Memorial Union's front steps (the graduation photo spot).
function buildTopiary(ctx, night, site) {
  const X = 251.3, Z = 318.2;
  const G = site('topiary', X, Z, 420, 140);
  const M = G.M;
  const W = 1.6, H = 2.6, GAP = 0.42, T = 0.5; // letter cell, stroke
  // letters in a unit frame: u 0..W (left to right), v 0..H (bottom = nearest the street)
  const rows = {
    P: { out: [0, 0, T, 0, T, H * 0.4, W * 0.72, H * 0.4, W, H * 0.55, W, H * 0.86, W * 0.72, H, 0, H], holes: [[T, H * 0.4 + T * 0.8, W - T, H * 0.4 + T * 0.8, W - T, H - T * 0.8, T, H - T * 0.8]] },
    U: { out: [W * 0.22, 0, W * 0.78, 0, W, H * 0.16, W, H, W - T, H, W - T, T, T, T, T, H, 0, H, 0, H * 0.16] },
    R: { out: [0, 0, T, 0, T, H * 0.4, W * 0.45, H * 0.4, W - T * 1.05, 0, W, 0, W * 0.74, H * 0.43, W, H * 0.57, W, H * 0.86, W * 0.72, H, 0, H], holes: [[T, H * 0.4 + T * 0.8, W - T, H * 0.4 + T * 0.8, W - T, H - T * 0.8, T, H - T * 0.8]] },
    D: { out: [0, 0, W * 0.66, 0, W, H * 0.22, W, H * 0.78, W * 0.66, H, 0, H], holes: [[T, T, W - T, T + 0.1, W - T, H - T - 0.1, T, H - T]] },
    E: { out: [0, 0, W, 0, W, T, T, T, T, H / 2 - T / 2, W * 0.82, H / 2 - T / 2, W * 0.82, H / 2 + T / 2, T, H / 2 + T / 2, T, H - T, W, H - T, W, H, 0, H] },
  };
  const word = 'PURDUE', total = word.length * W + (word.length - 1) * GAP;
  [...word].forEach((ch, i) => {
    const def = rows[ch], x0 = -total / 2 + i * (W + GAP);
    const g = extrudePoly(def.out, 0.62, { bevel: 0.11, holes: def.holes || [] });
    // shape xy -> ground: u stays x, v runs north (-z), extrusion is up
    g.rotateX(-Math.PI / 2);
    g.translate(x0, 0.32, H / 2);
    M.add('hedge', g, null, 0.9);
    ctx.collide.addBox(X + x0 + W / 2, Z, W, H, 0, 0, 0.62);
    const r = rng(100 + i); // sprigs break up the clipped faces
    const p = g.attributes.position;
    for (let k = 0; k < 90; k++) {
      const j = Math.floor(r() * p.count / 3) * 3;
      const a = V().fromBufferAttribute(p, j), b = V().fromBufferAttribute(p, j + 1), c = V().fromBufferAttribute(p, j + 2);
      const u = r(), v = r() * (1 - u);
      const q = a.multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v);
      G.D.add('hedge', new THREE.IcosahedronGeometry(0.05 + r() * 0.035, 0), mat(q.x, q.y, q.z, r() * 3, r() * 3, 0), 0.3);
    }
  });
  M.add('mulch', flatPoly([-total / 2 - 0.45, -H / 2 - 0.45, total / 2 + 0.45, -H / 2 - 0.45, total / 2 + 0.45, H / 2 + 0.45, -total / 2 - 0.45, H / 2 + 0.45], 0.045, 2));
  G.mats = {
    hedge: wx(ctx, { map: leafTex(), bumpMap: leafTex(), bumpScale: 2, color: 0xfaffd8, roughness: 0.92 }, 0.3, 0.85),
    mulch: wx(ctx, { color: 0x6b4a30, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 }, 0.4),
  };
  G.noCast = ['mulch'];
  ctx.labels.add({ name: 'PURDUE Topiary', x: X, z: Z, r: 12 });
}

// =====================================================================================  Rush Crossing
// 52 ft of the old campus railroad line set into Centennial Mall (crossed southbound as a new student and
// northbound at graduation): brick bed, two flush rails between stone bands, a tablet in the middle.
function buildRush(ctx, night, site) {
  const X = 25.9, Z = 96.7, L = 15.85;
  const G = site('rushCrossing', X, Z, 260, 100);
  const M = G.M;
  const flat = (key, z, w, y, s = 1.6) => M.add(key, flatPoly([-L / 2, z - w / 2, L / 2, z - w / 2, L / 2, z + w / 2, -L / 2, z + w / 2], y, s));
  flat('brick', 0, 3.9, 0.07);
  for (const sz of [-1, 1]) {
    flat('stone', sz * 1.13, 0.46, 0.074, 2);
    M.box('rail', L, 0.05, 0.11, 0, 0.078, sz * 0.98);
    flat('stone', sz * 2.06, 0.22, 0.074, 2);
  }
  M.box('stone', 0.96, 0.05, 0.96, 0, 0.065, 0);
  M.add('tablet', new THREE.PlaneGeometry(0.76, 0.76).rotateX(-Math.PI / 2), mat(0, 0.093, 0), 'keep');
  const tab = textTex(512, 512, (g, w) => {
    g.fillStyle = '#4d5358'; g.fillRect(0, 0, w, w); g.strokeStyle = '#aeb4b8'; g.lineWidth = 6; g.strokeRect(14, 14, w - 28, w - 28);
    g.fillStyle = '#e4e6e2'; g.textAlign = 'center';
    g.font = 'bold 54px Georgia, serif'; g.fillText('Rush Crossing', w / 2, 92);
    g.font = 'italic 30px Georgia, serif'; g.fillText('“Crossing the Tracks”', w / 2, 150);
    lines(g, [[200, 9, 360], [226, 9, 400], [252, 9, 340], [308, 9, 390], [334, 9, 360], [360, 9, 300], [416, 9, 400], [442, 9, 370]], w);
  });
  G.mats = {
    brick: wx(ctx, { map: paverTex('brick'), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12 }, 0.45, 0.3),
    stone: wx(ctx, { map: concreteTex(), color: 0xe2d9c4, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -16 }, 0.4, 0.4),
    rail: wx(ctx, { color: 0x2b2a2b, metalness: 0.8, roughness: 0.3 }, 0.1, 0.35),
    tablet: wx(ctx, { map: tab, metalness: 0.55, roughness: 0.45 }, 0.1, 0.2),
  };
  G.noCast = ['brick', 'stone', 'rail', 'tablet'];
  ctx.labels.add({ name: 'Rush Crossing', x: X, z: Z, r: 11 });
}

// =====================================================================================  Class of 1897 Gateway
// Two rock-faced limestone piers from the old university entrance, carved ’97, on the Memorial Mall walk.
function buildGateway97(ctx, night, site) {
  const X = 8.3, Z = 249.8;
  const G = site('gateway1897', X, Z, 320, 130);
  const M = G.M;
  const r = rng(97);
  const rock = (w, h, d, x, y, z, amp) => {
    const g = new THREE.BoxGeometry(w, h, d, 4, 8, 4).toNonIndexed(), p = g.attributes.position, seen = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!seen.has(k)) seen.set(k, [(r() - 0.5) * amp, (r() - 0.5) * amp * 0.5, (r() - 0.5) * amp]);
      const o = seen.get(k); p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
    }
    g.computeVertexNormals();
    M.add('rock', g, mat(x, y, z), 1.6);
  };
  for (const sz of [-1.9, 1.9]) {
    rock(0.98, 0.28, 0.98, 0, 0.14, sz, 0.04);
    rock(0.74, 1.92, 0.74, 0, 1.24, sz, 0.055);
    rock(0.98, 0.4, 0.98, 0, 2.4, sz, 0.09);
    rock(0.7, 0.14, 0.7, 0, 2.66, sz, 0.06);
    for (const face of [1, -1]) { // carved year and a small bronze tablet on the walk faces
      const ry = face > 0 ? Math.PI / 2 : -Math.PI / 2;
      M.add('year', new THREE.PlaneGeometry(0.54, 0.38), mat(face * 0.405, 1.52, sz, 0, ry, 0), 'keep');
      M.add('plate', new THREE.BoxGeometry(0.46, 0.2, 0.03), mat(face * 0.41, 1.95, sz, 0, ry, 0), 'keep');
    }
    // low wall and iron fence running away from each pier
    const s = Math.sign(sz), z0 = sz + s * 0.45, len = 1.9;
    rock(0.45, 0.7, len, 0, 0.35, z0 + s * len / 2, 0.04);
    G.D.box('iron', 0.05, 0.05, len, 0, 1.62, z0 + s * len / 2);
    G.D.box('iron', 0.05, 0.05, len, 0, 0.86, z0 + s * len / 2);
    for (let k = 0; k <= 10; k++) {
      const z = z0 + s * (k / 10) * len;
      G.D.box('iron', 0.035, 1.15, 0.035, 0, 1.27, z);
      G.D.add('iron', new THREE.ConeGeometry(0.05, 0.14, 4), mat(0, 1.91, z));
    }
    ctx.collide.addBox(X, Z + sz, 0.9, 0.9, 0, 0, 2.7);
    ctx.collide.addBox(X, Z + z0 + s * len / 2, 0.45, len, 0, 0, 1.85);
  }
  // Hello Walk marker set in the paving on the approach
  M.add('hello', new THREE.PlaneGeometry(1.3, 0.66).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), mat(2.2, 0.075, 0), 'keep');
  const year = textTex(256, 180, (g, w, h) => {
    g.fillStyle = '#b7b1a2'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 118px Georgia, serif';
    g.fillStyle = '#6a6458'; g.fillText('’97', w / 2 - 4, h / 2 + 4); g.fillStyle = '#e8e2d2'; g.fillText('’97', w / 2 + 2, h / 2 + 10); g.fillStyle = '#8d877a'; g.fillText('’97', w / 2, h / 2 + 7);
  });
  const hello = textTex(512, 260, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#c7cbc8'; g.beginPath(); g.moveTo(w / 2, 4); g.lineTo(w - 4, h / 2); g.lineTo(w / 2, h - 4); g.lineTo(4, h / 2); g.closePath(); g.fill();
    g.strokeStyle = '#5b605e'; g.lineWidth = 6; g.stroke(); g.fillStyle = '#2d302f'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 58px Georgia, serif'; g.fillText('Hello Walk', w / 2, h / 2 + 2);
  });
  G.mats = {
    rock: wx(ctx, { map: limestoneTex(false), color: 0xb6b2a8, bumpMap: noiseBump('lime'), bumpScale: 1.2, roughness: 0.9, flatShading: true }, 0.45),
    year: wx(ctx, { map: year, roughness: 0.85 }, 0.4, 0.1),
    plate: wx(ctx, { color: 0x6a4a28, metalness: 0.8, roughness: 0.4 }, 0.1),
    iron: wx(ctx, { color: 0x121214, metalness: 0.7, roughness: 0.45 }, 0.1, 0.4),
    hello: wx(ctx, { map: hello, alphaTest: 0.5, metalness: 0.4, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -18 }, 0.1, 0.1),
  };
  G.noCast = ['year', 'hello', 'plate'];
  ctx.labels.add({ name: 'Class of 1897 Gateway', x: X, z: Z, r: 10 });
}

// =====================================================================================  John Wooden
// Julie Rotblatt-Amrany's bronze of Wooden as a Purdue player, ball at his shoulder, beside Mackey Arena.
function buildWooden(ctx, night, site) {
  const X = -227.1, Z = -705.8;
  const G = site('wooden', X, Z, 260, 110);
  const M = G.M;
  G.far.rotation.y = G.near.rotation.y = -Math.PI * 0.62; // out from the arena, toward the west
  M.box('granite', 1.5, 0.6, 1.3, 0, 0.3, 0, 0, 2);
  const SC = 1.28, Y0 = 0.6;
  const J = {
    pelvis: [0, 0.84, -0.05], chest: [-0.03, 1.13, 0.04], neck: [-0.04, 1.34, 0.1], head: [-0.02, 1.47, 0.15],
    rSh: [-0.23, 1.29, 0.04], rEl: [-0.43, 1.05, 0.04], rWr: [-0.45, 1.3, 0.14],
    lSh: [0.16, 1.3, 0.11], lEl: [0.07, 1.11, 0.36], lWr: [-0.24, 1.3, 0.3],
    rHip: [-0.1, 0.81, -0.05], rKn: [-0.27, 0.47, 0.02], rAn: [-0.37, 0.08, -0.06],
    lHip: [0.1, 0.81, -0.03], lKn: [0.22, 0.51, 0.2], lAn: [0.24, 0.08, 0.1],
  };
  const body = new Merger();
  figure(body, 'bronze', J, SC, 1.08);
  for (const [k2, list] of body.parts) for (const g of list) M.add(k2, g, mat(0, Y0, 0));
  for (const n of ['l', 'r']) { // basketball trunks over the thighs
    const a = V(...J[n + 'Hip']), b = V(...J[n + 'Kn']), c = a.clone().lerp(b, 0.3).multiplyScalar(SC).add(V(0, Y0, 0));
    const q = new THREE.Quaternion().setFromUnitVectors(UP, a.clone().sub(b).normalize());
    M.add('bronze', new THREE.CylinderGeometry(0.11 * SC, 0.105 * SC, 0.3 * SC, 14, 1, true), new THREE.Matrix4().compose(c, q, V(1, 1, 1)), 0.7);
  }
  M.add('bronze', new THREE.SphereGeometry(0.165, 20, 14), mat(-0.42 * SC, Y0 + 1.37 * SC, 0.25 * SC), 0.4);
  // the stepped steel panel behind him (its lettering is left off)
  M.add('panel', extrudePoly([-1.7, 0, 1.7, 0, 0.25, 2.6, -0.25, 2.6], 0.1, { bevel: 0.01 }), mat(0, 0, -1.25), 1.5);
  for (let i = 1; i < 5; i++) M.box('granite', 3.4 - i * 0.6, 0.02, 0.02, 0, i * 0.52, -1.19);
  glowPlane(M, 'pool', 0, 0.05, 0.3, 5, 5);
  G.mats = {
    granite: wx(ctx, { map: graniteTex(true), color: 0x6a6a70, roughness: 0.3, metalness: 0.1 }, 0.2),
    bronze: wx(ctx, { map: bronzeMat().map, color: 0xe0b088, metalness: 0.62, roughness: 0.36 }, 0.15),
    panel: wx(ctx, { color: 0xb9bec2, metalness: 0.75, roughness: 0.34 }, 0.1, 0.5),
    pool: glowMat(night, 0xffd9a0, 0.5),
  };
  G.noCast = ['pool'];
  ctx.collide.addBox(X, Z, 1.6, 1.6, 0, 0, 2.6);
  ctx.labels.add({ name: 'John Wooden Statue', x: X, z: Z, r: 10 });
}

// =====================================================================================  Triple XXX
// 2 N. Salisbury, “on the hill but on the level”: a two-storey box in vertical orange and black stripes, neon
// TRIPLE XXX / ROOT BEER on the roof, the oval logo sign on the State Street corner, a low orange wall and the
// old drive-in carport behind.
function stripeTex() {
  return canvasTex('g4_xxx_stripes', 512, 512, (g, w, h) => { // 1 tile = 4.2 m wide, the full 6.1 m wall high
    const widths = [78, 92, 84, 80, 92, 86], col = ['#dd6a1f', '#211c1c'];
    let x = 0;
    widths.forEach((wd, i) => { g.fillStyle = col[i % 2]; g.fillRect(x, 0, wd, h); g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(x, 0, 2, h); x += wd; });
    g.fillStyle = '#211c1c'; g.fillRect(0, h * (1 - 3.62 / 6.1), w, 17); // floor band
    const r = rng(3);
    for (let i = 0; i < 2500; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)'; g.fillRect(r() * w, r() * h, 1.5, 6 + r() * 14); }
  });
}
function xxxLogo() {
  return textTex(384, 640, (g, w, h) => {
    g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d6180f'; g.beginPath(); g.ellipse(w / 2, 232, 180, 210, 0, 0, TAU); g.fill();
    g.fillStyle = '#ffd400'; g.textAlign = 'center';
    g.font = 'bold 108px "Arial Narrow", Impact, sans-serif'; g.fillText('TRIPLE', w / 2, 210);
    g.font = 'bold 136px "Arial Narrow", Impact, sans-serif'; g.fillText('XXX', w / 2, 334);
    g.fillStyle = '#ffd400'; g.fillRect(14, 450, w - 28, 170); g.strokeStyle = '#111'; g.lineWidth = 8; g.strokeRect(22, 458, w - 44, 154);
    g.fillStyle = '#c4140c'; g.font = 'bold 40px Arial, sans-serif'; g.fillText('F A M I L Y', w / 2, 512);
    g.font = 'bold 56px "Arial Narrow", Impact, sans-serif'; g.fillText('RESTAURANT', w / 2, 584);
  });
}
function buildTripleXXX(ctx, night, site) {
  const OX = 732, OZ = 505;
  const G = site('tripleXXX', OX, OZ, 700, 170);
  const M = G.M, H = 6.1;
  const ring = [[737.8, 501.1], [738.9, 501.6], [733, 512.3], [727.7, 509.4], [727.1, 507.9], [727.5, 506.9], [725.9, 506.2], [725.8, 497.8], [728.3, 497.9], [732, 498.1]].map(([x, z]) => [x - OX, z - OZ]);
  // walls, outward facing: walk the ring so each edge runs left->right seen from outside
  let area = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const seq = area > 0 ? ring.slice().reverse() : ring;
  let u = 0;
  for (let i = 0; i < seq.length; i++) {
    const a = seq[i], b = seq[(i + 1) % seq.length], F = facade(a, b);
    M.add('wall', wallQuad(a[0], a[1], b[0], b[1], 0, H, 4.2, H, u));
    u += F.L;
    F.box(M, 'trim', F.L / 2, H - 0.02, 0.16, F.L + 0.3, 0.2, 0.34);
    F.box(M, 'roofDk', F.L / 2, H + 0.16, 0.1, F.L + 0.24, 0.16, 0.26);
  }
  M.add('roofDk', flatPoly(ring.flat(), H + 0.2, 2));
  ctx.collide.addPolygon(ring.flatMap(([x, z]) => [x + OX, z + OZ]), 0, H);
  const win = (F, s, y0, y1, w, key = 'glass') => {
    const h = y1 - y0, y = (y0 + y1) / 2;
    F.plane(M, key, s, y, 0.035, w, h);
    for (const [dx, dy, bw, bh] of [[0, h / 2, w + 0.14, 0.09], [0, -h / 2, w + 0.18, 0.11], [-w / 2, 0, 0.09, h], [w / 2, 0, 0.09, h], [0, 0, 0.05, h]]) F.box(M, 'trim', s + dx, y + dy, 0.06, bw, bh, 0.07);
    F.box(M, 'roofDk', s, y1 + 0.13, 0.03, w + 0.34, 0.14, 0.05); F.box(M, 'roofDk', s, y0 - 0.13, 0.03, w + 0.34, 0.12, 0.05);
  };
  // ---- east face (the photographed front): three diner windows, the double window, two upstairs
  const E = facade([733 - OX, 512.3 - OZ], [738.9 - OX, 501.6 - OZ]);
  win(E, 1.25, 1.12, 3.02, 1.8, 'diner'); win(E, 3.5, 1.12, 3.02, 1.78, 'diner'); win(E, 5.6, 1.12, 3.02, 1.7, 'diner');
  win(E, 9.75, 1.72, 2.85, 1.45);
  win(E, 1.45, 4.65, 6.0 - 0.3, 1.1); win(E, 6.75, 4.5, 5.75, 1.55);
  E.plane(M, 'open', 5.85, 2.45, 0.1, 0.95, 0.42);
  // ---- State Street and west faces (window placing is approximate)
  const S = facade([727.7 - OX, 509.4 - OZ], [733 - OX, 512.3 - OZ]);
  win(S, 1.6, 1.12, 3.0, 1.4, 'diner'); win(S, 4.3, 0.1, 2.6, 1.05, 'diner'); win(S, 1.8, 4.6, 5.7, 1.1); win(S, 4.3, 4.6, 5.7, 1.1);
  const Wf = facade([725.8 - OX, 497.8 - OZ], [725.9 - OX, 506.2 - OZ]);
  win(Wf, 2.0, 1.15, 2.95, 1.6, 'diner'); win(Wf, 5.6, 1.15, 2.95, 1.6, 'diner'); win(Wf, 2.0, 4.6, 5.7, 1.2); win(Wf, 6.0, 4.6, 5.7, 1.2);
  // ---- low orange block wall with pipe rail, brick panel to the right
  E.box(M, 'orange', 3.9, 0.45, 0.42, 8.2, 0.9, 0.22);
  E.box(M, 'orange', 3.9, 0.93, 0.42, 8.3, 0.08, 0.28);
  E.box(M, 'brickP', 10.0, 0.95, 0.06, 3.9, 1.9, 0.08);
  for (let s = 8.3; s < 11.9; s += 0.9) E.box(G.D, 'orange', s, 0.55, 0.42, 0.06, 1.1, 0.06);
  E.box(G.D, 'orange', 10.0, 1.1, 0.42, 3.5, 0.06, 0.06);
  for (let s = 0; s < 8.1; s += 1.2) E.box(G.D, 'trim', s + 0.3, 3.5, 0.07, 1.1, 0.05, 0.05); // exposed conduit
  { const [cx, cz] = E.at(3.9, 0.42); ctx.collide.addBox(OX + cx, OZ + cz, 8.2, 0.26, E.ry, 0, 0.97); }
  // ---- rooftop neon
  const neon = textTex(512, 190, (g, w, h) => {
    g.fillStyle = '#0d0a0a'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 76px Arial, sans-serif';
    for (const [t, y] of [['TRIPLE XXX', 54], ['ROOT BEER', 138]]) { g.shadowColor = '#ff2a1a'; g.shadowBlur = 16; g.strokeStyle = '#ff4a38'; g.lineWidth = 9; g.strokeText(t, w / 2, y); g.shadowBlur = 0; g.fillStyle = '#ffd9d2'; g.fillText(t, w / 2, y); }
  });
  E.box(M, 'signBox', 2.5, H + 1.45, -0.55, 2.75, 1.08, 0.22);
  E.plane(M, 'neon', 2.5, H + 1.45, -0.435, 2.65, 0.98);
  for (const s of [1.5, 3.5]) E.box(M, 'iron', s, H + 0.55, -0.55, 0.1, 0.75, 0.1);
  // ---- projecting logo sign on the State Street corner
  {
    const [px, pz] = E.at(-0.05, 0.62);
    const ry = E.ry + Math.PI / 2;
    M.add('signBox', new THREE.BoxGeometry(1.34, 2.24, 0.24), mat(px, 6.55, pz, 0, ry, 0));
    for (const f of [1, -1]) M.add('logo', new THREE.PlaneGeometry(1.24, 2.1), mat(px + Math.sin(ry) * 0.126 * f, 6.55, pz + Math.cos(ry) * 0.126 * f, 0, ry + (f > 0 ? 0 : Math.PI), 0), 'keep');
    const [qx, qz] = E.at(-0.05, 0.05);
    M.box('orange', 0.3, 5.4, 0.3, qx, 2.7, qz, E.ry);
    strut(M, 'iron', V(qx, 6.2, qz), V(px, 6.2, pz), 0.08, 0.08);
  }
  // ---- carport behind: orange posts, braced, white-fascia flat roof
  const port = [[728.3, 497.9], [731.8, 477], [741.5, 478.6], [737.8, 501.1], [732, 498.1]].map(([x, z]) => [x - OX, z - OZ]);
  M.add('roofDk', flatPoly(port.flat(), 3.78, 2));
  M.add('trim', flatPoly(port.flat().slice(), 3.42, 2).scale(1, 1, 1));
  for (let i = 0; i < port.length; i++) { const a = port[i], b = port[(i + 1) % port.length], F = facade(a, b); F.box(M, 'trim', F.L / 2, 3.6, 0, F.L, 0.36, 0.14); }
  for (const [x, z] of [[729.6, 492], [731.2, 485], [732.4, 478.6], [740.4, 480.4], [739.0, 488.5], [737.7, 496]]) {
    M.box('orange', 0.24, 3.45, 0.24, x - OX, 1.72, z - OZ);
    for (const s of [-1, 1]) strut(G.D, 'orange', V(x - OX, 2.55, z - OZ), V(x - OX + s * 0.14, 3.42, z - OZ + s * 0.72), 0.09, 0.09);
    ctx.collide.addCircle(x, z, 0.18, 0, 3.4);
    M.add('lens', new THREE.CircleGeometry(0.16, 10).rotateX(Math.PI / 2), mat(x - OX + (x < 735 ? 1.1 : -1.1), 3.4, z - OZ), 'keep');
  }
  glowPlane(M, 'pool', E.at(3.6, 2.2)[0], 0.07, E.at(3.6, 2.2)[1], 11, 9);
  glowPlane(M, 'pool', 3, 0.07, -18, 9, 18);

  const openT = textTex(256, 112, (g, w, h) => {
    g.fillStyle = '#101418'; g.fillRect(0, 0, w, h); g.strokeStyle = '#3d7cff'; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = '#ff4a3a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 66px Arial, sans-serif'; g.fillText('OPEN', w / 2, h / 2 + 3);
  });
  const openMat = new THREE.MeshStandardMaterial({ map: openT, emissive: 0xffffff, emissiveMap: openT, roughness: 0.4 });
  const logo = xxxLogo();
  G.mats = {
    wall: wx(ctx, { map: stripeTex(), roughness: 0.82 }, 0.3, 0.2),
    trim: wx(ctx, { color: 0xe8e6e0, roughness: 0.6 }, 0.2),
    roofDk: wx(ctx, { color: 0x1c1a1b, roughness: 0.85 }, 0.35),
    orange: wx(ctx, { color: 0xd9661c, roughness: 0.8 }, 0.3),
    brickP: wx(ctx, { map: paverTex('brick'), color: 0xd8b090, roughness: 0.9 }, 0.4, 0),
    glass: lamp(night, 0x1c2830, 0xffd9a0, 0.08, 0, 0.07),
    diner: new THREE.MeshStandardMaterial({ color: 0x2a3438, emissive: 0xffd9a0, emissiveIntensity: 0.02, roughness: 0.07 }),
    open: openMat,
    neon: signMat(night, neon, 2.4, 0.5),
    logo: signMat(night, logo, 0.85, 0.05),
    signBox: wx(ctx, { color: 0x181214, roughness: 0.5 }, 0.2),
    iron: wx(ctx, { color: 0x1a1a1c, roughness: 0.5, metalness: 0.6 }, 0.1),
    lens: lamp(night, 0xd8d4c8, WARM_LIGHT, 2.2),
    pool: glowMat(night, 0xffb070, 0.42),
  };
  G.noCast = ['pool', 'glass', 'diner', 'open', 'lens', 'logo', 'neon'];
  const dinerM = G.mats.diner;
  night.hour.push((hr) => { // posted hours 7am-10pm; a night light stays on after closing
    const open = hr >= 7 && hr < 22;
    openMat.emissiveIntensity = open ? 1.8 : 0.04;
    dinerM.emissiveIntensity = !open ? 0.07 : hr >= 17 || hr < 8 ? 0.55 : 0.06;
  });
}

// =====================================================================================  Harry’s + Von’s
// 329 W. State Street: the 1900s cream-painted block with brown pilasters and cornice, a brown shingled pent
// roof over the storefronts; Harry’s takes the corner (oval sign, painted side wall), Von’s runs east of it.
function creamBrickTex() {
  return canvasTex('g4_cream', 512, 512, (g, w, h) => { // 1 tile = 2 m
    g.fillStyle = '#d6cba6'; g.fillRect(0, 0, w, h);
    const r = rng(13), rows = 24, rh = h / rows, cw = w / 8;
    for (let y = 0; y < rows; y++) for (let x = -1; x < 8; x++) { g.fillStyle = `hsl(46,${34 + r() * 10}%,${74 + r() * 6}%)`; g.fillRect(x * cw + (y % 2) * cw / 2 + 1, y * rh + 1, cw - 2, rh - 2); }
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(120,100,70,0.06)'; g.fillRect(r() * w, r() * h, 4 + r() * 20, 30 + r() * 80); }
  });
}
function shingleTex() {
  return canvasTex('g4_shingle', 256, 256, (g, w, h) => { // 1 tile = 1.2 m
    g.fillStyle = '#3c2418'; g.fillRect(0, 0, w, h);
    const r = rng(23);
    for (let y = 0; y < 8; y++) for (let x = -1; x < 6; x++) { g.fillStyle = `hsl(${16 + r() * 8},${40 + r() * 12}%,${24 + r() * 10}%)`; g.fillRect(x * 46 + (y % 2) * 23, y * 32, 43, 29); }
  });
}
function buildHarrys(ctx, night, site) {
  const OX = 440, OZ = 386;
  const G = site('harrys', OX, OZ, 700, 170);
  const M = G.M, H = 10.1;
  const ring = [[464.8, 375.8], [462.2, 401.9], [453.2, 401.7], [453.2, 401], [441.3, 400.5], [441.4, 395], [420.4, 394.6], [420.1, 373.9]].map(([x, z]) => [x - OX, z - OZ]);
  let area = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const seq = area > 0 ? ring.slice().reverse() : ring;
  for (let i = 0; i < seq.length; i++) { const a = seq[i], b = seq[(i + 1) % seq.length]; M.add('cream', wallQuad(a[0], a[1], b[0], b[1], 0, H, 2, 2)); }
  M.add('roofDk', flatPoly(ring.flat(), H - 0.1, 2));
  ctx.collide.addPolygon(ring.flatMap(([x, z]) => [x + OX, z + OZ]), 0, H);
  const N = facade([464.8 - OX, 375.8 - OZ], [420.1 - OX, 373.9 - OZ]); // State Street: Harry's at the right end
  const W = facade([420.1 - OX, 373.9 - OZ], [420.4 - OX, 394.6 - OZ]);
  const sash = (F, s, y0, y1, w) => {
    const h = y1 - y0, y = (y0 + y1) / 2;
    F.plane(M, 'glass', s, y, 0.03, w, h);
    F.box(M, 'brown', s, y1 + 0.09, 0.07, w + 0.24, 0.16, 0.14); F.box(M, 'brown', s, y0 - 0.08, 0.09, w + 0.26, 0.14, 0.18);
    for (const dx of [-w / 2, w / 2]) F.box(M, 'brown', s + dx, y, 0.05, 0.1, h, 0.09);
    F.box(M, 'brown', s, y, 0.05, w, 0.07, 0.07);
  };
  // ---- upper storeys and cornice on both street faces
  for (const [F, bays] of [[N, 12], [W, 5]]) {
    const bw = F.L / bays;
    for (let i = 0; i <= bays; i++) {
      const s = Math.min(F.L - 0.24, Math.max(0.24, i * bw));
      if (F === N || i === 0 || i === bays) { F.box(M, 'brown', s, 7.2, 0.09, 0.46, 4.7, 0.18); F.box(M, 'brown', s, 4.95, 0.13, 0.6, 0.3, 0.26); F.box(M, 'brown', s, 9.45, 0.14, 0.62, 0.34, 0.28); }
    }
    for (let i = 0; i < bays; i++) {
      const c = (i + 0.5) * bw;
      if (F === N) { sash(F, c - 0.78, 5.45, 7.85, 0.95); sash(F, c + 0.78, 5.45, 7.85, 0.95); for (const d of [-0.78, 0.78]) sash(F, c + d, 8.55, 9.1, 0.72); }
      else { sash(F, c, 6.6, 8.7, 0.85); if (i < 3) sash(F, c + 1.0, 3.4 + (i === 0 ? -1.7 : 0), 5.0 - (i === 0 ? 1.6 : 0), 0.7); }
    }
    F.box(M, 'brown', F.L / 2, H - 0.12, 0.2, F.L + 0.4, 0.3, 0.42);
    F.box(M, 'brown', F.L / 2, H - 0.42, 0.1, F.L + 0.2, 0.26, 0.2);
    for (let s = 0.4; s < F.L; s += 0.75) F.box(G.D, 'brown', s, H - 0.38, 0.24, 0.16, 0.24, 0.24);
  }
  // ---- shingled pent roof: the length of State Street, returning a little round the corner
  const pent = (F, s0, s1, extra0, extra1) => {
    const y0 = 3.3, y1 = 4.95, out = 1.25;
    const q = (a, b, c, d) => {
      const P = [a, b, c, a, c, d].flat(), U = [], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      for (const [u, v] of [[0, 0], [L, 0], [L, 2], [0, 0], [L, 2], [0, 2]]) U.push(u / 1.2, v / 1.2);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals(); return g;
    };
    const P = (s, y, off) => { const [x, z] = F.at(s, off); return [x, y, z]; };
    M.add('shingle', q(P(s0 - extra0, y0, out), P(s1 + extra1, y0, out), P(s1, y1, 0.05), P(s0, y1, 0.05)));
    M.add('brown', q(P(s0, y0 - 0.02, 0.02), P(s1, y0 - 0.02, 0.02), P(s1 + extra1, y0 - 0.02, out), P(s0 - extra0, y0 - 0.02, out)));
    F.box(M, 'brown', (s0 - extra0 + s1 + extra1) / 2, y0 - 0.02, out - 0.03, s1 - s0 + extra0 + extra1, 0.14, 0.08);
  };
  pent(N, 0, N.L, 0.1, 1.25);
  pent(W, 0, 4.6, 1.25, 0.1);
  // ---- storefronts
  const shop = (F, s0, s1, key) => {
    const n = Math.max(1, Math.round((s1 - s0) / 1.35)), pw = (s1 - s0) / n;
    F.box(M, 'brown', (s0 + s1) / 2, 0.38, 0.09, s1 - s0, 0.76, 0.18);
    F.box(M, 'brown', (s0 + s1) / 2, 3.02, 0.07, s1 - s0, 0.5, 0.14);
    for (let i = 0; i < n; i++) { F.plane(M, key, s0 + (i + 0.5) * pw, 1.76, 0.04, pw - 0.08, 1.98); F.box(M, 'alu', s0 + i * pw, 1.76, 0.1, 0.08, 2.0, 0.08); }
    F.box(M, 'alu', s1, 1.76, 0.1, 0.08, 2.0, 0.08);
    for (const y of [0.78, 2.74]) F.box(M, 'alu', (s0 + s1) / 2, y, 0.1, s1 - s0, 0.07, 0.08);
    F.plane(M, 'photos', (s0 + s1) / 2, 3.02, 0.145, s1 - s0 - 0.2, 0.34);
  };
  const HS = N.L - 13.6; // Harry's frontage
  shop(N, 0.3, HS * 0.33 - 0.7, 'vons'); shop(N, HS * 0.33 + 0.7, HS - 0.9, 'vons');
  N.plane(M, 'door', HS * 0.33, 1.3, 0.04, 1.25, 2.55); N.plane(M, 'door', HS - 0.3, 1.3, 0.04, 1.0, 2.55);
  shop(N, HS + 0.3, N.L - 1.6, 'bar'); shop(W, 1.6, 4.4, 'bar');
  N.plane(M, 'door', N.L - 0.85, 1.3, 0.05, 1.2, 2.5); W.plane(M, 'door', 0.85, 1.3, 0.05, 1.2, 2.5);
  { const [px, pz] = N.at(N.L + 0.55, 0.62); M.box('brown', 0.16, 3.3, 0.16, px, 1.65, pz); ctx.collide.addCircle(OX + px, OZ + pz, 0.12, 0, 3.3); }
  for (const s of [N.L - 7.6, N.L - 3.9]) N.plane(M, 'glassName', s, 1.95, 0.065, 1.15, 0.62);
  // ---- signs: Harry's oval on the pent roof, Von's boards along it
  const tilt = -Math.atan2(1.2, 1.65);
  const onPent = (key, s, w, h, t = 0.5) => M.add(key, new THREE.PlaneGeometry(w, h), N.m(s, 3.3 + 1.65 * t, 1.25 - 1.2 * t + 0.09, tilt), 'keep');
  onPent('oval', N.L - 5.6, 3.1, 1.55, 0.52);
  ['VON’S', 'BOOKS', 'BEADS', 'MUSIC·VIDEO·COMICS', 'POSTERS'].forEach((t, i) => {
    const key = 'vs' + i;
    onPent(key, 2.6 + i * ((HS - 5) / 4), i === 3 ? 3.2 : 2.0, 0.66, 0.45);
  });
  // ---- painted side wall
  W.plane(M, 'wallBand', 6.4, 5.35, 0.025, 4.6, 0.85);
  W.plane(M, 'wallAd', 11.6, 2.5, 0.025, 5.0, 3.6);

  const oval = textTex(1024, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#c9a54a'; g.beginPath(); g.ellipse(w / 2, h / 2, 508, 252, 0, 0, TAU); g.fill();
    g.fillStyle = '#3d4246'; g.beginPath(); g.ellipse(w / 2, h / 2, 488, 234, 0, 0, TAU); g.fill();
    g.fillStyle = '#f2c33c'; g.textAlign = 'center';
    g.font = 'italic bold 190px "Brush Script MT", "Segoe Script", cursive'; g.fillText('Harry’s', w / 2, 230);
    g.beginPath(); g.moveTo(130, 405); g.lineTo(215, 290); g.quadraticCurveTo(w / 2, 245, 900, 272); g.quadraticCurveTo(w / 2, 390, 130, 405); g.fill();
    g.fillStyle = '#2a2d30'; g.font = 'bold 68px "Arial Narrow", Arial, sans-serif'; g.save(); g.translate(w / 2 - 20, 332); g.rotate(-0.055); g.fillText('CHOCOLATE SHOP', 0, 0); g.restore();
    g.fillStyle = '#f2c33c'; g.font = 'bold 40px Georgia, serif'; g.fillText('SINCE 1919', w / 2 + 90, 442);
  });
  const barWin = textTex(256, 384, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#241408'); gr.addColorStop(1, '#4a2a12'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const r = rng(8);
    for (let y = 90; y < 260; y += 44) { g.fillStyle = '#1a0d06'; g.fillRect(0, y + 30, w, 6); for (let x = 8; x < w; x += 16) { g.fillStyle = `hsl(${20 + r() * 110},55%,${28 + r() * 30}%)`; g.fillRect(x, y + 4 + r() * 8, 7, 26); } }
    for (let i = 0; i < 5; i++) { g.fillStyle = '#ffd890'; g.beginPath(); g.arc(20 + i * 56, 46, 9, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(10,6,4,0.7)'; for (let i = 0; i < 4; i++) { const x = 20 + r() * 200; g.beginPath(); g.arc(x, 285, 17, 0, TAU); g.fill(); g.fillRect(x - 26, 300, 52, 90); }
  });
  const vonsWin = textTex(256, 384, (g, w, h) => {
    g.fillStyle = '#20222a'; g.fillRect(0, 0, w, h);
    const r = rng(9);
    for (let y = 120; y < 330; y += 105) { // a couple of display shelves and posters behind the glass
      g.fillStyle = '#4a3522'; g.fillRect(0, y + 62, w, 9);
      for (let x = 14; x < w - 40; x += 30 + r() * 42) { g.fillStyle = `hsl(${r() * 360},${20 + r() * 30}%,${26 + r() * 30}%)`; const hh = 26 + r() * 36; g.fillRect(x, y + 62 - hh, 18 + r() * 22, hh); }
    }
  });
  const photos = textTex(1024, 64, (g, w, h) => {
    g.fillStyle = '#20120a'; g.fillRect(0, 0, w, h);
    const r = rng(4);
    for (let x = 4; x < w - 40; x += 34 + r() * 26) { const s = 28 + r() * 24; g.fillStyle = '#d9d2c0'; g.fillRect(x, 6 + r() * 6, s, 44); g.fillStyle = `hsl(${r() * 40},20%,${25 + r() * 30}%)`; g.fillRect(x + 3, 14, s - 6, 30); }
  });
  const glassName = textTex(256, 138, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#e5bd55'; g.textAlign = 'center'; g.font = 'bold 30px Georgia, serif'; g.fillText('THE', w / 2, 36); g.fillText('CHOCOLATE', w / 2, 80); g.fillText('SHOP', w / 2, 122); });
  const band = textTex(1024, 190, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(240,238,228,0.92)'; g.fillRect(90, 20, w - 180, h - 40);
    g.fillStyle = '#4a6a78'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 84px "Arial Narrow", Arial, sans-serif'; g.fillText('CHOCOLATE SHOP', w / 2, h / 2 + 4);
    for (const x of [95, w - 95]) { g.fillStyle = '#b5261e'; g.beginPath(); g.arc(x, h / 2, 90, 0, TAU); g.fill(); }
  });
  const ad = textTex(1000, 720, (g, w) => {
    g.clearRect(0, 0, w, 720); g.textAlign = 'center';
    g.fillStyle = 'rgba(110,48,28,0.97)'; g.font = 'italic bold 100px "Brush Script MT", "Segoe Script", cursive'; g.fillText('Harry’s', 500, 110);
    g.font = 'bold 72px "Arial Narrow", Arial, sans-serif'; g.fillText('CHOCOLATE SHOP', 640, 200);
    g.fillStyle = 'rgba(80,56,44,0.88)'; g.font = 'bold 56px "Arial Narrow", Arial, sans-serif'; g.fillText('SANDWICHES', 660, 380); g.fillText('CHILI', 660, 540);
    g.save(); g.translate(250, 420); g.rotate(-0.12); g.fillStyle = 'rgba(70,40,32,0.9)'; g.font = 'bold 80px "Arial Narrow", Arial, sans-serif'; g.fillText('HOT WINGS', 0, 0); g.fillText('COLD BEER', 40, 100); g.restore();
  });
  const barM = signMat(night, barWin, 0.95, 0.08); barM.roughness = 0.1;
  const vonsM = signMat(night, vonsWin, 0.22, 0.04); vonsM.roughness = 0.1;
  const decal = (map, o = {}) => wx(ctx, { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3, roughness: 0.85, ...o }, 0.25, 0);
  G.mats = {
    cream: wx(ctx, { map: creamBrickTex(), roughness: 0.86 }, 0.35, 0.3),
    brown: wx(ctx, { color: 0x4a2f27, roughness: 0.7 }, 0.3),
    roofDk: wx(ctx, { color: 0x232124, roughness: 0.9 }, 0.3),
    shingle: wx(ctx, { map: shingleTex(), roughness: 0.9, side: THREE.DoubleSide }, 0.35),
    glass: lamp(night, 0x1a232b, 0xffd39a, 0.07, 0, 0.07),
    alu: wx(ctx, { color: 0xb9b6ac, metalness: 0.5, roughness: 0.45 }, 0.1, 0.3),
    bar: barM,
    vons: vonsM,
    door: lamp(night, 0x1c1612, 0xffc27a, 0.22, 0, 0.1),
    photos: signMat(night, photos, 0.35, 0.02),
    glassName: night.add(new THREE.MeshStandardMaterial({ map: glassName, emissive: 0xffffff, emissiveMap: glassName, transparent: true, depthWrite: false }), 0.05, 0.8),
    oval: night.add(new THREE.MeshStandardMaterial({ map: oval, emissive: 0xffffff, emissiveMap: oval, alphaTest: 0.5, roughness: 0.5 }), 0.03, 0.75),
    wallBand: decal(band),
    wallAd: decal(ad),
    pool: glowMat(night, 0xffb870, 0.4),
  };
  ['VON’S', 'BOOKS', 'BEADS', 'MUSIC · VIDEO · COMICS', 'POSTERS'].forEach((t, i) => {
    const w = i === 3 ? 640 : 400;
    const tx = textTex(w, 132, (g, ww, h) => {
      g.fillStyle = ['#f2ead8', '#f2ead8', '#e8eef2', '#e7c23a', '#f4f0f0'][i]; g.fillRect(0, 0, ww, h);
      g.fillStyle = ['#8c1d1d', '#1d4a6b', '#2b6b7a', '#7a1a12', '#b0282e'][i]; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `bold ${i === 3 ? 50 : 72}px "Arial Narrow", Arial, sans-serif`; g.fillText(t, ww / 2, h / 2 + 4);
    });
    G.mats['vs' + i] = signMat(night, tx, 0.7, 0.03);
  });
  glowPlane(M, 'pool', N.at(N.L - 7, 2.6)[0], 0.07, N.at(N.L - 7, 2.6)[1], 17, 8);
  G.noCast = ['glass', 'bar', 'vons', 'door', 'photos', 'glassName', 'wallBand', 'wallAd', 'pool'];
  ctx.labels.add({ name: 'Harry’s Chocolate Shop', x: 424, z: 372, r: 14 });
}

// =====================================================================================  Purdue Pete
// The mascot on the Ross-Ade sideline next to the cheer squad: oversized square-jawed head, pinstriped black hard
// hat, black jersey over pads, gold pants, and his hammer with the P. Lives in gameday's field frame so he shows
// up exactly when the game does.
function buildPete(ctx) {
  const root = new THREE.Group(); root.name = 'Purdue Pete';
  const M = new Merger(), A = new Merger(); // body, hammer arm (pivots at the shoulder)
  const cyl = (mm, key, r0, r1, h, x, y, z, rx = 0, rz = 0) => mm.add(key, new THREE.CylinderGeometry(r0, r1, h, 12), mat(x, y, z, rx, 0, rz));
  const ell = (mm, key, rx, ry, rz, x, y, z, seg = 16) => mm.add(key, new THREE.SphereGeometry(1, seg, 10), mat(x, y, z, 0, 0, 0, rx, ry, rz));
  for (const sx of [-1, 1]) {
    cyl(M, 'gold', 0.115, 0.09, 0.48, sx * 0.13, 0.74, 0);
    cyl(M, 'gold', 0.09, 0.07, 0.3, sx * 0.14, 0.38, 0);
    cyl(M, 'black', 0.072, 0.065, 0.2, sx * 0.14, 0.17, 0);
    M.box('black', 0.15, 0.1, 0.3, sx * 0.14, 0.05, 0.05);
  }
  ell(M, 'gold', 0.23, 0.14, 0.17, 0, 0.98, 0);
  cyl(M, 'black', 0.28, 0.2, 0.5, 0, 1.26, 0);
  ell(M, 'black', 0.4, 0.15, 0.22, 0, 1.47, 0);           // shoulder pads
  M.add('jersey', new THREE.CylinderGeometry(0.284, 0.236, 0.32, 24, 1, true, -0.85, 1.7), mat(0, 1.29, 0), 'keep');
  // left arm, fist on hip
  cyl(M, 'black', 0.085, 0.07, 0.34, 0.42, 1.31, 0, 0, 0.45);
  cyl(M, 'black', 0.065, 0.055, 0.3, 0.41, 1.08, 0.06, -0.5, -0.65);
  ell(M, 'black', 0.07, 0.07, 0.07, 0.31, 1.0, 0.13);
  // head: skin, heavy square jaw, blue eyes, black brows and hair
  const HY = 1.93;
  ell(M, 'skin', 0.29, 0.31, 0.27, 0, HY, 0, 24);
  M.add('skin', extrudePoly([-0.22, 0.04, -0.2, -0.2, -0.11, -0.3, 0.11, -0.3, 0.2, -0.2, 0.22, 0.04], 0.3, { bevel: 0.06 }), mat(0, HY - 0.06, 0.09));
  ell(M, 'skin', 0.075, 0.09, 0.085, 0, HY - 0.04, 0.29, 10);
  for (const sx of [-1, 1]) {
    ell(M, 'white', 0.06, 0.07, 0.03, sx * 0.1, HY + 0.05, 0.25, 12);
    ell(M, 'blue', 0.038, 0.048, 0.02, sx * 0.095, HY + 0.048, 0.277, 10);
    ell(M, 'black', 0.018, 0.024, 0.012, sx * 0.095, HY + 0.048, 0.294, 8);
    M.box('black', 0.14, 0.035, 0.05, sx * 0.11, HY + 0.145, 0.255, 0, 1, 0, sx * 0.12);
    ell(M, 'skin', 0.05, 0.09, 0.06, sx * 0.29, HY - 0.02, 0, 8);
    ell(M, 'black', 0.07, 0.17, 0.17, sx * 0.245, HY + 0.07, -0.06, 10);
  }
  M.box('lip', 0.2, 0.022, 0.03, 0, HY - 0.155, 0.305);
  ell(M, 'black', 0.27, 0.22, 0.2, 0, HY + 0.02, -0.1);
  M.add('hat', new THREE.SphereGeometry(0.335, 28, 12, 0, TAU, 0, Math.PI * 0.5), mat(0, HY + 0.17, -0.01, 0, 0, 0, 1, 0.92, 1), 'keep');
  M.add('black', new THREE.CylinderGeometry(0.39, 0.4, 0.028, 28), mat(0, HY + 0.175, 0.02, 0.05, 0, 0, 1, 1, 1.06));
  // hammer arm
  const PIV = V(-0.38, 1.46, 0);
  cyl(A, 'black', 0.07, 0.085, 0.34, -0.09, -0.12, 0.02, 0, -0.62);
  rod(A, 'black', V(-0.18, -0.25, 0.02), V(-0.2, -0.14, 0.3), 0.062, 10);
  ell(A, 'black', 0.075, 0.075, 0.075, -0.2, -0.13, 0.32);
  rod(A, 'wood', V(-0.2, -0.42, 0.34), V(-0.2, 0.5, 0.34), 0.033, 8);
  A.box('black', 0.42, 0.22, 0.18, -0.2, 0.6, 0.34);
  A.add('pBadge', new THREE.PlaneGeometry(0.18, 0.17), mat(-0.2, 0.6, 0.433), 'keep');
  const jersey = textTex(256, 224, (g, w, h) => { g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.fillStyle = '#cfb991'; g.font = 'bold 50px Georgia, serif'; g.fillText('PURDUE', w / 2, 56); g.fillStyle = '#fff'; g.font = 'bold 150px "Arial Black", Arial, sans-serif'; g.fillText('P', w / 2, 200); });
  const stripes = canvasTex('g4_petehat', 256, 64, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#d9bd72'; for (let x = 4; x < w; x += 14) g.fillRect(x, 0, 2.5, h); });
  const badge = textTex(128, 128, (g, w) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, w); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic bold 112px "Arial Black", Arial, sans-serif'; g.strokeStyle = '#fff'; g.lineWidth = 9; g.strokeText('P', w / 2, w / 2 + 6); g.fillStyle = '#cfb991'; g.fillText('P', w / 2, w / 2 + 6); });
  const std = (o) => { const m = new THREE.MeshStandardMaterial(o); const k = { value: 0.4 }; m.onBeforeCompile = (sh) => { sh.uniforms.uPeteN = ctx.uniforms.uNight; sh.uniforms.uPeteK = k; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uPeteN; uniform float uPeteK;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uPeteN * uPeteK;'); }; m.customProgramCacheKey = () => 'g4pete'; return m; }; // lit by the stadium lights at night
  const mats = {
    gold: std({ color: 0xc5a868, roughness: 0.5, metalness: 0.25 }), black: std({ color: 0x141414, roughness: 0.55 }),
    skin: std({ color: 0xe8bd95, roughness: 0.45 }), white: std({ color: 0xf4f4f0, roughness: 0.3 }), blue: std({ color: 0x3f7fc4, roughness: 0.25 }),
    lip: std({ color: 0x9a5a4a, roughness: 0.5 }), hat: std({ map: stripes, roughness: 0.25, metalness: 0.2 }), wood: std({ color: 0xc79a5e, roughness: 0.6 }),
    jersey: std({ map: jersey, roughness: 0.7, alphaTest: 0.4 }), pBadge: std({ map: badge, roughness: 0.5 }),
  };
  M.build(mats, { group: root, noCast: ['jersey', 'white', 'blue', 'lip'] });
  const arm = new THREE.Group(); arm.position.copy(PIV);
  A.build(mats, { group: arm, noCast: ['pBadge'] });
  root.add(arm);
  root.scale.setScalar(1.05);
  return { root, arm };
}

// =====================================================================================  assembly
export function build(ctx) {
  const root = new THREE.Group(); root.name = 'traditions';
  const night = makeNightList(); night.fx = []; night.hour = [];
  const sites = [];
  // one culled pair of groups per place: `far` (the massing) and `near` (small detail, shorter distance)
  const site = (name, x, z, farD, nearD) => {
    const S = { name, x, z, farD, nearD, far: new THREE.Group(), near: new THREE.Group(), M: new Merger(), D: new Merger(), mats: null, noCast: [] };
    S.far.name = 'trad_' + name; S.near.name = 'trad_' + name + '_detail';
    S.far.position.set(x, 0, z); S.near.position.set(x, 0, z);
    sites.push(S);
    return S;
  };
  for (const make of [buildSlayter, buildEarhart, buildGrave, buildBoilermaker, buildTopiary, buildRush, buildGateway97, buildWooden, buildTripleXXX, buildHarrys]) {
    try {
      const before = sites.length;
      make(ctx, night, site);
      const S = sites[before];
      S.M.build(S.mats, { group: S.far, noCast: S.noCast });
      if (S.D.parts.size) S.D.build(S.mats, { group: S.near, noCast: Object.keys(S.mats) });
      root.add(S.far, S.near);
    } catch (e) { console.warn(`[traditions] ${make.name} failed:`, e); }
  }

  // Purdue Pete rides along in the game-day group (built just before this module)
  let pete = null;
  const game = ctx.scene.getObjectByName('Gameday');
  if (game) {
    pete = buildPete(ctx);
    pete.root.position.set(22.5, 0.05, -27.4);
    pete.root.rotation.y = Math.PI;                 // facing the home stands with the cheer squad
    game.add(pete.root);
  }

  let lastN = -1;
  function update(dt, env) {
    const cam = env?.camera || ctx.camera;
    for (const S of sites) {
      const d = Math.hypot(cam.position.x - S.x, cam.position.y * 0.5, cam.position.z - S.z);
      S.far.visible = d < S.farD; S.near.visible = d < S.nearD;
    }
    const n = env?.night ?? ctx.uniforms.uNight.value;
    if (Math.abs(n - lastN) > 0.002) { lastN = n; night.update(n); for (const f of night.fx) f(n); }
    const hr = env?.hour ?? ctx.env?.hour;
    if (Number.isFinite(hr)) for (const f of night.hour) f(hr);
    if (pete && game.visible) {
      const t = ctx.uniforms.uTime.value;
      pete.arm.rotation.x = Math.sin(t * 2.1) > 0.55 ? Math.sin(t * 9) * 0.35 - 0.25 : 0;
      pete.root.position.y = 0.05 + Math.max(0, Math.sin(t * 4.2)) * 0.07 * (Math.sin(t * 0.37) > 0.3 ? 1 : 0);
    }
  }
  update(0, ctx.env);
  return { group: root, update };
}
