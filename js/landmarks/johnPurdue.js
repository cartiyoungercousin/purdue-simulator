// John Purdue statue (bronze, seated on a limestone bench beside room for visitors, 2013) and the John Purdue
// Memorial Fountain (octagonal limestone basin with a two-tier spilling bowl) on Memorial Mall.
import * as THREE from 'three';
import {
  Merger, mat, limestoneTex, noiseBump, lathe, flat, bronzeMat, textTex, paverTex, groundMat,
  polarRing, rippleWaterMat, curtainMat, createJets, makeNightList, toWorld, addWeather, WARM_LIGHT,
  addPhoto,
} from './_sharedA.js';

// ---------------------------------------------------------------- sculpted figure helpers (smooth bronze forms)
// tube swept along a smooth curve through pts with an elliptical section prof(t) -> [rN, rB]; the section's N axis
// is the `side` vector made perpendicular to the curve. Ends optionally capped.
function sweep(pts, prof, { seg = 14, steps = 22, side = [1, 0, 0], cap0 = false, cap1 = false } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const S = new THREE.Vector3(...side), pos = [], nor = [], uv = [], idx = [];
  const N = new THREE.Vector3(), B = new THREE.Vector3();
  const ring = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, c = curve.getPointAt(t), T = curve.getTangentAt(t);
    N.copy(S).addScaledVector(T, -S.dot(T)).normalize(); B.crossVectors(T, N);
    const [rx, ry] = prof(t); ring.push([c, rx, ry]);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      pos.push(c.x + N.x * ca * rx + B.x * sa * ry, c.y + N.y * ca * rx + B.y * sa * ry, c.z + N.z * ca * rx + B.z * sa * ry);
      const nx = N.x * ca * ry + B.x * sa * rx, ny = N.y * ca * ry + B.y * sa * rx, nz = N.z * ca * ry + B.z * sa * rx, l = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / l, ny / l, nz / l); uv.push(j / seg, t * curve.getLength());
    }
  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const capAt = (i, dir) => {
    const t = i / steps, c = curve.getPointAt(t), T = curve.getTangentAt(t).multiplyScalar(dir);
    const ci = pos.length / 3; pos.push(c.x + T.x * ring[i][1] * 0.35, c.y + T.y * ring[i][1] * 0.35, c.z + T.z * ring[i][1] * 0.35); nor.push(T.x, T.y, T.z); uv.push(0.5, 0);
    for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j; if (dir > 0) idx.push(ci, a, a + 1); else idx.push(ci, a + 1, a); }
  };
  if (cap0) capAt(0, -1); if (cap1) capAt(steps, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // winding: make faces agree with the outward normals
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array, va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), fn = new THREE.Vector3();
  for (let k = 0; k < ix.length; k += 3) {
    va.fromBufferAttribute(p, ix[k]); vb.fromBufferAttribute(p, ix[k + 1]); vc.fromBufferAttribute(p, ix[k + 2]);
    fn.subVectors(vb, va).cross(vc.clone().sub(va));
    if (fn.dot(new THREE.Vector3().fromBufferAttribute(n, ix[k])) < 0) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; }
  }
  return g;
}
const lerpK = (keys) => (t) => { // keys: [[t, a, b], ...] -> [a, b] linearly interpolated (smoothstepped)
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, a0, b0] = keys[i], [t1, a1, b1] = keys[i + 1];
    if (t <= t1) { let u = (t - t0) / (t1 - t0 || 1); u = u * u * (3 - 2 * u); return [a0 + (a1 - a0) * u, b0 + (b1 - b0) * u]; }
  }
  const k = keys[keys.length - 1]; return [k[1], k[2]];
};
const ell = (rx, ry, rz, seg = 16) => new THREE.SphereGeometry(1, seg, Math.max(8, seg * 0.6 | 0)).scale(rx, ry, rz);

// John Purdue (bronze, 1 1/4 life size, Julie Rotblatt-Amrany, dedicated 2013) seated at one end of a long
// limestone bench, leaving room for visitors to sit beside him: frock coat with lapels and tails lying on the
// bench, waistcoat, cravat, trousers and shoes, an open book in his left hand on his knee, his right hand on the
// knob of a cane. The bench is inscribed "For John Purdue, education was the flame that lit the world."
function buildStatue(ctx, at, faceYaw) {
  const g = new THREE.Group();
  g.name = 'johnPurdueStatue';
  g.position.set(at.x, 0, at.z);
  g.rotation.y = faceYaw;
  const M = new Merger();
  const LS = 2.4, S = 0.46; // bench seat height
  const BX0 = -0.5, BX1 = 2.3, BZ0 = -0.44, BZ1 = 0.16, bcx = (BX0 + BX1) / 2;
  // ---- bench: plinth course, seat block with a rounded front arris, inscription on the front face
  M.box('lime', BX1 - BX0 - 0.1, 0.08, BZ1 - BZ0 - 0.1, bcx, 0.04, (BZ0 + BZ1) / 2, 0, LS);
  M.box('lime', BX1 - BX0 - 0.16, S - 0.14, BZ1 - BZ0 - 0.14, bcx, 0.08 + (S - 0.14) / 2 - 0.01, (BZ0 + BZ1) / 2 - 0.02, 0, LS);
  M.box('lime', BX1 - BX0, 0.08, BZ1 - BZ0, bcx, S - 0.04 - 0.02, (BZ0 + BZ1) / 2, 0, LS);
  M.add('lime', new THREE.CylinderGeometry(0.04, 0.04, BX1 - BX0, 10, 1).rotateZ(Math.PI / 2), mat(bcx, S - 0.04, BZ1 - 0.04), LS);
  M.box('lime', BX1 - BX0, 0.04, BZ1 - BZ0 - 0.04, bcx, S - 0.02, (BZ0 + BZ1) / 2 - 0.02, 0, LS);
  M.add('inscr', new THREE.PlaneGeometry(BX1 - BX0 - 0.5, 0.17), mat(bcx, 0.25, BZ1 - 0.07 + 0.001), 'keep');
  // ---- legs: trousers swept hip -> knee -> ankle, shoes
  const legs = [
    { hip: [0.12, 0.58, -0.1], knee: [0.17, 0.57, 0.43], ankle: [0.19, 0.11, 0.72] },
    { hip: [-0.12, 0.58, -0.1], knee: [-0.16, 0.56, 0.41], ankle: [-0.23, 0.11, 0.66] },
  ];
  for (const L of legs) {
    const mid = [(L.hip[0] + L.knee[0]) / 2, (L.hip[1] + L.knee[1]) / 2 + 0.005, (L.hip[2] + L.knee[2]) / 2];
    M.add('bronze', sweep([L.hip, mid, L.knee, [L.knee[0] + (L.ankle[0] - L.knee[0]) * 0.5, (L.knee[1] + L.ankle[1]) / 2, L.knee[2] + (L.ankle[2] - L.knee[2]) * 0.45], L.ankle],
      lerpK([[0, 0.135, 0.12], [0.35, 0.12, 0.105], [0.52, 0.092, 0.092], [0.8, 0.078, 0.078], [1, 0.084, 0.08]]), { side: [1, 0, 0], steps: 26, cap1: true }), null, 0.6);
    const [ax, , az] = L.ankle, dz = Math.sign(L.ankle[2] - L.knee[2]) || 1;
    M.add('bronze', sweep([[ax, 0.055, az - 0.07], [ax + Math.sign(ax) * 0.01, 0.05, az + 0.08 * dz], [ax + Math.sign(ax) * 0.02, 0.038, az + 0.22 * dz]],
      lerpK([[0, 0.045, 0.05], [0.45, 0.055, 0.05], [1, 0.042, 0.03]]), { side: [1, 0, 0], steps: 10, cap0: true, cap1: true }), null, 0.6);
    M.add('bronze', new THREE.CylinderGeometry(0.062, 0.062, 0.03, 14), mat(ax, 0.075, az - 0.02), 0.6); // sole / welt
  }
  // ---- torso (coat) lofted up the spine, waistcoat front, lapels, buttons
  const spine = [[0, 0.6, -0.15], [0, 0.82, -0.16], [0, 1.05, -0.13], [0, 1.2, -0.115]];
  M.add('bronze', sweep(spine, lerpK([[0, 0.225, 0.18], [0.3, 0.205, 0.16], [0.7, 0.235, 0.155], [0.9, 0.235, 0.14], [1, 0.14, 0.1]]), { side: [1, 0, 0], steps: 20, seg: 18, cap1: true }), null, 0.6);
  for (const sx of [-1, 1]) { // lapels rolling from the collar to the waist
    M.add('bronze', sweep([[sx * 0.05, 1.18, -0.02], [sx * 0.085, 1.06, 0.005], [sx * 0.06, 0.92, 0.008], [sx * 0.03, 0.84, -0.005]], lerpK([[0, 0.02, 0.008], [0.4, 0.045, 0.01], [1, 0.012, 0.006]]), { side: [1, 0, 0], steps: 10, seg: 8 }), null, 0.6);
  }
  for (let i = 0; i < 4; i++) M.add('bronze', new THREE.SphereGeometry(0.012, 8, 6), mat(0, 0.86 + i * 0.055, -0.008 + i * 0.002), 0.6);
  // frock-coat skirts: open at the front, the tails lying back on the bench
  {
    const pos = [], nor = [], uv = [], idx = [], R = 10, A = 18, a0 = 0.55;
    for (let i = 0; i <= R; i++) {
      const t = i / R, y = 0.86 - 0.36 * t, cz = -0.15 - 0.06 * t, rx = 0.235 + 0.07 * t, rz = 0.18 + 0.13 * t;
      for (let j = 0; j <= A; j++) {
        const a = -Math.PI / 2 + a0 + (j / A) * (Math.PI * 2 - 2 * a0); // starts beside the front opening
        const yy = Math.max(S + 0.012, y - 0.03 * Math.sin(j * 1.7) * t);
        pos.push(Math.cos(a) * rx, yy, cz - Math.sin(a) * rz); nor.push(Math.cos(a), 0.15, -Math.sin(a)); uv.push(j / A, t);
      }
    }
    for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) { const a = i * (A + 1) + j, b = a + A + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const sk = new THREE.BufferGeometry(); sk.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sk.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); sk.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sk.setIndex(idx);
    M.add('bronze2', sk, null, 0.6);
  }
  // ---- neck, collar, cravat, head (looking down at the book)
  M.add('bronze', sweep([[0, 1.17, -0.11], [0, 1.25, -0.095], [0, 1.31, -0.08]], () => [0.058, 0.058], { steps: 4 }), null, 0.6);
  M.add('bronze', new THREE.TorusGeometry(0.075, 0.022, 8, 20), mat(0, 1.2, -0.1, Math.PI / 2 - 0.25, 0, 0), 0.6);
  M.add('bronze', ell(0.045, 0.035, 0.03, 10), mat(0, 1.17, -0.025), 0.6);
  M.add('bronze', ell(0.022, 0.06, 0.018, 8), mat(0, 1.115, -0.02, 0.15), 0.6);
  const hm = mat(0, 1.41, -0.055, 0.32, 0, 0);
  const H = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => M.add('bronze', geo, hm.clone().multiply(mat(x, y, z, rx, ry, rz)), 0.6);
  H(ell(0.1, 0.122, 0.118, 20), 0, 0.01, -0.005);                 // cranium
  H(ell(0.083, 0.075, 0.09, 16), 0, -0.055, 0.03);                // cheeks / jaw
  H(ell(0.04, 0.032, 0.035, 10), 0, -0.098, 0.07);                // chin
  H(ell(0.082, 0.02, 0.03, 12), 0, 0.03, 0.095);                  // brow
  H(ell(0.016, 0.034, 0.028, 8), 0, -0.012, 0.118, -0.25);        // nose
  H(ell(0.022, 0.012, 0.015, 8), 0, -0.04, 0.118);                // nostrils / tip
  H(ell(0.03, 0.008, 0.012, 8), 0, -0.068, 0.103);                // lips
  for (const sx of [-1, 1]) {
    H(ell(0.014, 0.034, 0.024, 8), sx * 0.1, -0.012, -0.005);     // ears
    H(ell(0.016, 0.009, 0.01, 8), sx * 0.034, 0.008, 0.103);      // upper lids
    H(ell(0.026, 0.05, 0.05, 10), sx * 0.085, -0.02, -0.02);      // side hair
  }
  H(new THREE.SphereGeometry(0.108, 18, 10, Math.PI / 2 + 0.8, Math.PI * 2 - 1.6, 0.25, 1.55).scale(1, 1.06, 1.05), 0, 0.012, -0.012); // hair, back and crown
  // ---- arms: left hand holds the open book on his knee, right hand rests on the cane
  const armProf = lerpK([[0, 0.092, 0.092], [0.45, 0.08, 0.08], [0.55, 0.076, 0.076], [0.93, 0.062, 0.06], [1, 0.07, 0.068]]);
  const LA = { sh: [0.235, 1.15, -0.12], el: [0.3, 0.87, -0.04], wr: [0.19, 0.74, 0.2] };
  const RA = { sh: [-0.235, 1.15, -0.12], el: [-0.35, 0.89, -0.02], wr: [-0.34, 0.86, 0.25] };
  for (const A of [LA, RA]) {
    M.add('bronze', ell(0.1, 0.09, 0.1, 14), mat(...A.sh), 0.6); // shoulder
    const m1 = [(A.sh[0] + A.el[0]) / 2 + Math.sign(A.sh[0]) * 0.01, (A.sh[1] + A.el[1]) / 2, (A.sh[2] + A.el[2]) / 2];
    const m2 = [(A.el[0] + A.wr[0]) / 2, (A.el[1] + A.wr[1]) / 2 - 0.01, (A.el[2] + A.wr[2]) / 2];
    M.add('bronze', sweep([A.sh, m1, A.el, m2, A.wr], armProf, { side: [0, 0, 1], steps: 24 }), null, 0.6);
  }
  // shoulder yoke: one continuous form across the back of the shoulders (no ball joints)
  M.add('bronze', sweep([LA.sh, [0.1, 1.2, -0.13], [-0.1, 1.2, -0.13], RA.sh], () => [0.1, 0.085], { side: [0, 1, 0], steps: 12 }), null, 0.6);
  // left hand, palm up under the book; the book open in a shallow V
  M.add('bronze', ell(0.05, 0.022, 0.075, 12), mat(0.17, 0.72, 0.28, 0.4, -0.2, 0), 0.6);
  M.add('bronze', ell(0.014, 0.014, 0.04, 6), mat(0.215, 0.745, 0.27, 0.4, -0.6, 0), 0.6); // thumb over the page edge
  const bm = mat(0.12, 0.765, 0.3, -0.55, -0.25, 0.05);
  for (const sx of [-1, 1]) {
    M.add('bronze', new THREE.BoxGeometry(0.15, 0.022, 0.23), bm.clone().multiply(mat(sx * 0.074, 0, 0, 0, 0, sx * 0.14)), 0.6);
    M.add('bronzeP', new THREE.BoxGeometry(0.14, 0.004, 0.215), bm.clone().multiply(mat(sx * 0.072, 0.012, 0, 0, 0, sx * 0.14)), 0.4);
  }
  M.add('bronze', new THREE.CylinderGeometry(0.012, 0.012, 0.23, 8).rotateX(Math.PI / 2), bm.clone().multiply(mat(0, -0.01, 0)), 0.6); // spine
  // right hand: a loose fist around the cane knob; the cane to the ground
  const knob = new THREE.Vector3(-0.35, 0.88, 0.32), tip = new THREE.Vector3(-0.41, 0.0, 0.6);
  M.add('bronze', ell(0.052, 0.045, 0.06, 12), mat(knob.x, knob.y - 0.01, knob.z - 0.005, 0.2, 0, 0), 0.6);
  for (let i = 0; i < 4; i++) M.add('bronze', ell(0.014, 0.016, 0.02, 6), mat(knob.x + 0.04, knob.y - 0.035 + i * 0.022, knob.z + 0.035, 0, 0, 0), 0.6); // knuckles
  M.add('bronzeP', new THREE.SphereGeometry(0.032, 12, 8), mat(knob.x, knob.y + 0.045, knob.z), 0.4);
  M.add('bronzeP', sweep([[knob.x, knob.y + 0.02, knob.z], [tip.x, tip.y + 0.02, tip.z]], (t) => [0.016 - 0.004 * t, 0.016 - 0.004 * t], { steps: 4, seg: 8, cap1: true }), null, 0.4);
  M.add('bronzeP', new THREE.CylinderGeometry(0.018, 0.016, 0.04, 8), mat(tip.x, 0.02, tip.z), 0.4); // ferrule

  const insTex = textTex(2048, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.fillStyle = 'rgba(70,58,40,0.9)'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '54px Georgia, "Times New Roman", serif'; try { c.letterSpacing = '6px'; } catch { /* */ }
    c.fillText('FOR JOHN PURDUE, EDUCATION WAS THE FLAME THAT LIT THE WORLD', w / 2, h / 2 + 2);
  });
  const lime = new THREE.MeshStandardMaterial({ map: limestoneTex(false), bumpMap: noiseBump('lime'), bumpScale: 0.3, roughness: 0.78 });
  const mats = {
    lime,
    bronze: bronzeMat(false),
    bronze2: bronzeMat(false),
    bronzeP: bronzeMat(true), // knob, cane and page edges polished by hands
    inscr: new THREE.MeshStandardMaterial({ map: insTex, transparent: true, alphaTest: 0.3, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  mats.bronze2.side = THREE.DoubleSide;
  addWeather(mats.lime, ctx, { wet: 0.5 });
  addPhoto(mats.lime, ctx, 'limestone', { tile: 2.4, color: [0.58, 0.53, 0.43] });
  for (const k of ['bronze', 'bronze2', 'bronzeP']) addWeather(mats[k], ctx, { wet: 0.15 });
  M.build(mats, { group: g, noCast: ['inscr'] });
  return g;
}

function buildMemorialFountain(ctx, lm, night, curtain) {
  const g = new THREE.Group();
  g.name = 'purdueMemorialFountain';
  g.position.set(lm.x, 0, lm.z);
  let R = 3.0;
  if (lm.p && lm.p.length >= 6) {
    let s = 0;
    for (let i = 0; i < lm.p.length; i += 2) s += Math.hypot(lm.p[i] - lm.x, lm.p[i + 1] - lm.z);
    R = THREE.MathUtils.clamp(s / (lm.p.length / 2), 2, 6);
  }
  const RI = R - 0.42, RIM_H = 0.5, WY = 0.36, LS = 2.4;
  const M = new Merger();
  // octagonal basin with moulded coping
  M.add('lime', flat(lathe([RI, 0, R, 0, R, 0.12, R - 0.05, 0.16, R - 0.05, RIM_H - 0.12, R + 0.04, RIM_H - 0.08, R + 0.04, RIM_H, RI - 0.04, RIM_H, RI - 0.04, RIM_H - 0.08, RI, RIM_H - 0.12, RI, 0], 8, Math.PI / 8)), null, LS);
  M.add('floor', new THREE.CircleGeometry(RI + 0.02, 8, Math.PI / 8).rotateX(-Math.PI / 2).translate(0, 0.03, 0), null, 2);
  // pedestal column, lower bowl, stem, upper bowl, finial
  M.add('lime', lathe([0.001, 0, 0.55, 0, 0.55, 0.1, 0.45, 0.16, 0.42, 0.26, 0.3, 0.32, 0.25, 0.4, 0.22, 0.8, 0.26, 0.86, 0.2, 0.95, 0.001, 0.95], 24), null, LS);
  M.add('lime', lathe([0.18, 0.92, 0.5, 0.98, 0.82, 1.1, 1.02, 1.26, 1.1, 1.36, 1.1, 1.42, 1.02, 1.42, 0.9, 1.34, 0.001, 1.32], 40), null, LS);
  M.add('lime', lathe([0.001, 1.3, 0.16, 1.3, 0.12, 1.42, 0.1, 1.7, 0.14, 1.78, 0.11, 1.84, 0.001, 1.84], 20), null, LS);
  M.add('lime', lathe([0.08, 1.8, 0.3, 1.86, 0.48, 1.96, 0.56, 2.04, 0.56, 2.08, 0.5, 2.08, 0.42, 2.03, 0.001, 2.02], 32), null, LS);
  M.add('bronzeF', lathe([0.001, 2.0, 0.06, 2.0, 0.07, 2.08, 0.04, 2.14, 0.05, 2.2, 0.001, 2.24], 12), null, 'keep');
  // plaza ring
  M.add('paver', polarRing(R - 0.05, R + 1.6, 64, 1.6, 0.03), null, 'keep');
  // underwater lights
  const lens = new THREE.CircleGeometry(0.1, 10).rotateX(-Math.PI / 2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    M.add('lens', lens.clone(), mat(Math.cos(a) * 1.15, 0.05, Math.sin(a) * 1.15), 'keep');
  }
  const water = rippleWaterMat(ctx, { center: [lm.x, lm.z], color: 0x35666f, opacity: 0.8, strength: 0.8, rings: 1.4 });
  night.add(water, 0, 0.2);
  const lensMat = night.add(new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: WARM_LIGHT }), 0, 3.5);
  M.build({
    lime: addPhoto(addWeather(new THREE.MeshStandardMaterial({ map: limestoneTex(true), bumpMap: noiseBump('lime'), bumpScale: 0.4, roughness: 0.78 }), ctx, { wet: 0.5 }), ctx, 'limestone', { tile: 2.4, color: [0.56, 0.51, 0.41] }),
    floor: new THREE.MeshStandardMaterial({ map: limestoneTex(false), color: 0x7f9ea3, roughness: 0.7 }),
    bronzeF: bronzeMat(true),
    paver: addPhoto(addWeather(groundMat(paverTex('brick')), ctx, { wet: 0.45 }), ctx, 'pavers', { tile: 1.6, color: [0.33, 0.12, 0.075], grime: 0, streak: 0 }),
    lens: lensMat,
  }, { group: g, noCast: ['floor', 'paver', 'lens'] });
  // water: basin, lower bowl, upper bowl
  const WM = new Merger();
  WM.add('w', new THREE.CircleGeometry(RI + 0.01, 8, Math.PI / 8).rotateX(-Math.PI / 2).translate(0, WY, 0), null, 'keep');
  WM.add('w', new THREE.CircleGeometry(1.03, 40).rotateX(-Math.PI / 2).translate(0, 1.39, 0), null, 'keep');
  WM.add('w', new THREE.CircleGeometry(0.52, 32).rotateX(-Math.PI / 2).translate(0, 2.05, 0), null, 'keep');
  WM.build({ w: water }, { group: g, noCast: ['w'] }).meshes.w.renderOrder = 1;
  // spill curtains (open cylinders with circumference-scaled UVs)
  const CM = new Merger();
  for (const [rTop, rBot, yTop, yBot] of [[1.12, 1.24, 1.42, WY], [0.58, 0.66, 2.08, 1.39]]) {
    const cg = new THREE.CylinderGeometry(rTop, rBot, yTop - yBot, 40, 1, true);
    const uv = cg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * rTop, uv.getY(i) * (yTop - yBot) / 1.2);
    CM.add('c', cg, mat(0, (yTop + yBot) / 2, 0), 'keep');
  }
  CM.build({ c: curtain.material }, { group: g, noCast: ['c'], noReceive: ['c'] }).meshes.c.renderOrder = 2;
  // bubbler
  const jp = createJets(ctx, [
    { o: [0, 2.22, 0], v: [0, 2.6, 0], spread: 0.35, count: 260, size: 0.05, floorY: 2.05, jitter: 0.04 },
  ], { opacity: 0.75, seed: 29 });
  jp.points.renderOrder = 3;
  g.add(jp.points);
  // colliders: 8 rim segments + pedestal
  const ap = R * Math.cos(Math.PI / 8) - 0.2, edge = 2 * R * Math.sin(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.collide.addBox(lm.x + Math.cos(a) * ap, lm.z + Math.sin(a) * ap, edge + 0.1, 0.46, Math.atan2(-Math.cos(a), -Math.sin(a)), 0, RIM_H);
  }
  ctx.collide.addCircle(lm.x, lm.z, 0.6, 0, 2.2);
  return { group: g, jets: jp };
}

export function build(ctx) {
  const L = ctx.data.landmarks;
  const statueAt = L.johnPurdueStatue || { x: -49.4, z: 237.8 };
  const fountainAt = L.purdueMemorialFountain || { x: -53.6, z: 221.6, p: null };
  const root = new THREE.Group();
  root.name = 'johnPurdue';
  const night = makeNightList();
  const curtain = curtainMat();
  night.add(curtain.material, 0, 0.5);

  // statue faces east, toward the centre of Memorial Mall
  const yaw = Math.PI / 2;
  const statue = buildStatue(ctx, statueAt, yaw);
  root.add(statue);
  const c = toWorld(statue, 0, 0, 0);
  // bench (seat height) with the figure's end raised to his height
  const cb = toWorld(statue, 0.9, 0, -0.14); ctx.collide.addBox(cb.x, cb.z, 2.8, 0.6, yaw, 0, 0.46);
  ctx.collide.addBox(c.x, c.z, 0.7, 0.75, yaw, 0, 1.6);
  ctx.labels.add({ name: 'John Purdue Statue', x: statueAt.x, z: statueAt.z, r: 14 });

  const f = buildMemorialFountain(ctx, fountainAt, night, curtain);
  root.add(f.group);
  ctx.labels.add({ name: 'John Purdue Memorial', x: fountainAt.x, z: fountainAt.z, r: 16 });

  function update(dt, env) {
    night.update(env?.night ?? ctx.uniforms.uNight.value);
    curtain.scroll(dt, 1.0);
    f.jets.update();
  }
  update(0, ctx.env);
  return { group: root, update };
}
