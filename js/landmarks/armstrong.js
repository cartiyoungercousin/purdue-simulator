// Neil Armstrong Hall of Engineering (2007, RATIO Architects), matched to Commons photos + the metal fabricator's
// write-up: red brick bars with thin limestone bands, tall paired-storey windows and a recessed top-floor ribbon of
// glazing under a deep white metal overhang; at the NE corner (Stadium & Northwestern Aves) a full-height glass
// atrium under the "wing-like cantilever roof" in Mayflower-red composite panels (thin, warped, upturned at both
// tips, sharp leading edge) and an entrance vestibule + canopy in grey "Sea Wolf" panels; a glass curtain wall with
// outrigger sun-shade blades on the south court. Kirk Plaza in front of the NE corner: Chas Fagan's 125%-scale bronze
// of a young Armstrong (1950s student: windbreaker, Oxford shirt, cuffed khakis, loafers) seated on a stone plinth,
// right hand on a stack of books, slide rule out of its case, gazing over his left shoulder; an elliptical stone
// "trajectory" arc inscribed "ONE SMALL STEP..." leading to 20 lunar boot prints that follow his gaze.
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, edgesOf, wallsGeo, capGeo, bandGeos, ringGeo,
  facadeWindows, frameM, boxGeo, cylGeo, xform, customTex, updateNight, label, polyFace, rng,
  weatherize, nightMat, windowTex, offsetPoly, beamGeo, lodify, geoFrom, rectFrameGeo,
} from './_sharedB.js';

// ---- lofted tube through points with per-point radii ([rx, rz] = across / second axis); smooth normals, capped
function tube(pts, rad, seg = 10, cap = true) {
  const V = pts.map((p) => new THREE.Vector3(...p)); const n = V.length;
  const pos = [], idx = [];
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), ref = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    T.subVectors(V[Math.min(n - 1, i + 1)], V[Math.max(0, i - 1)]).normalize();
    ref.set(1, 0, 0); if (Math.abs(T.x) > 0.85) ref.set(0, 0, 1);
    N.copy(ref).addScaledVector(T, -ref.dot(T)).normalize(); B.crossVectors(T, N).normalize();
    const r = rad[i]; const rx = Array.isArray(r) ? r[0] : r, rz = Array.isArray(r) ? r[1] : r;
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(V[i].x + N.x * rx * c + B.x * rz * s, V[i].y + N.y * rx * c + B.y * rz * s, V[i].z + N.z * rx * c + B.z * rz * s);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) {
    const a = i * seg + k, b = i * seg + ((k + 1) % seg), c = a + seg, d = b + seg;
    idx.push(a, c, b, b, c, d);
  }
  if (cap) for (const [i, flip] of [[0, true], [n - 1, false]]) {
    const ci = pos.length / 3; pos.push(V[i].x, V[i].y, V[i].z);
    for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + ((k + 1) % seg); if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  // tube winding depends on the frame handedness: make normals point away from the axis
  const P = g.attributes.position, Nn = g.attributes.normal; let dotSum = 0;
  for (let i = 0; i < Math.min(n * seg, 40); i++) { const ring = Math.floor(i / seg); dotSum += (P.getX(i) - V[ring].x) * Nn.getX(i) + (P.getY(i) - V[ring].y) * Nn.getY(i) + (P.getZ(i) - V[ring].z) * Nn.getZ(i); }
  if (dotSum < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}
const ell = (rx, ry, rz, x, y, z, ry0 = 0, rx0 = 0, rz0 = 0, ws = 12, hs = 8) => xform(new THREE.SphereGeometry(1, ws, hs), x, y, z, ry0, rx0, rz0, rx, ry, rz);
// quadratic / cubic Bezier helpers (2D)
const bez = (P, t) => { const u = 1 - t; return [0, 1].map((k) => u * u * u * P[0][k] + 3 * u * u * t * P[1][k] + 3 * u * t * t * P[2][k] + t * t * t * P[3][k]); };

// Chas Fagan's seated student, figure-local: origin on the seat (plinth top), facing +z, y up, real (100%) size;
// the build scales it 1.25. Right side = -x. Right hand rests on the book stack beside him, left forearm on the left
// thigh, head turned over the left shoulder.
function statueGeos() {
  const G = []; const S = (g) => G.push(g);
  // ---- legs in cuffed khakis + penny loafers (right foot a little forward, left drawn back)
  for (const [sx, kz, az] of [[-1, 0.46, 0.52], [1, 0.42, 0.4]]) {
    const hip = [sx * 0.1, 0.1, 0.02], knee = [sx * 0.135, 0.11, kz], ankle = [sx * 0.17, -0.37, az];
    S(tube([hip, [sx * 0.115, 0.11, 0.22], [sx * 0.128, 0.115, kz - 0.08], knee], [[0.105, 0.092], [0.098, 0.088], [0.08, 0.077], [0.075, 0.075]], 12));
    S(ell(0.077, 0.08, 0.08, knee[0], knee[1], knee[2])); // knee under the cloth
    const calf = [sx * 0.15, (knee[1] + ankle[1]) / 2 + 0.03, (knee[2] + ankle[2]) / 2 - 0.02];
    S(tube([[knee[0], knee[1] - 0.02, knee[2] + 0.01], calf, [ankle[0], ankle[1] + 0.06, ankle[2]], [ankle[0], ankle[1] - 0.005, ankle[2]]], [0.074, 0.076, 0.07, 0.072], 12));
    S(tube([[ankle[0], ankle[1] + 0.035, ankle[2]], [ankle[0], ankle[1] - 0.012, ankle[2]]], [0.078, 0.078], 12)); // turned-up cuff
    // loafer: heel -> instep -> rounded toe, sole slab underneath
    const fy = ankle[1] - 0.06;
    S(tube([[ankle[0], fy + 0.01, ankle[2] - 0.07], [ankle[0], fy + 0.02, ankle[2] + 0.04], [ankle[0] + sx * 0.005, fy + 0.0, ankle[2] + 0.16], [ankle[0] + sx * 0.01, fy - 0.01, ankle[2] + 0.2]], [[0.04, 0.045], [0.048, 0.05], [0.045, 0.03], [0.02, 0.018]], 10));
    S(xform(boxGeo(0.085, 0.018, 0.27), ankle[0] + sx * 0.005, fy - 0.03, ankle[2] + 0.06));
    S(xform(boxGeo(0.06, 0.012, 0.025), ankle[0] + sx * 0.005, fy + 0.055, ankle[2] + 0.07)); // penny strap
  }
  // ---- pelvis, torso in a zip windbreaker (slight forward lean, shoulders turning toward the gaze)
  S(ell(0.18, 0.11, 0.15, 0, 0.09, 0.0));
  const sp = [[0, 0.07, -0.01], [0, 0.2, 0.0], [0, 0.34, 0.015], [0, 0.45, 0.03], [0, 0.52, 0.035], [0, 0.58, 0.03], [0, 0.61, 0.03]];
  S(xform(tube(sp, [[0.18, 0.125], [0.178, 0.122], [0.195, 0.13], [0.21, 0.135], [0.215, 0.125], [0.16, 0.1], [0.07, 0.06]], 16), 0, 0, 0, 0.12));
  S(xform(ell(0.225, 0.075, 0.125, 0, 0.525, 0.03), 0, 0, 0, 0.12)); // rounded shoulder yoke
  S(xform(tube([[0, 0.12, 0], [0, 0.16, 0]], [[0.18, 0.13], [0.18, 0.13]], 16, false), 0, 0, 0, 0.12)); // jacket hem band
  S(xform(boxGeo(0.012, 0.42, 0.01), 0.0, 0.36, 0.152, 0.12)); // zip line
  S(xform(tube([[0, 0.56, 0.03], [0, 0.63, 0.02]], [[0.095, 0.085], [0.075, 0.068]], 12, false), 0, 0, 0, 0.12)); // stand collar
  for (const sx of [-1, 1]) S(xform(new THREE.ConeGeometry(0.03, 0.06, 3), sx * 0.025, 0.6, 0.095, 0, 0.9, sx * 0.5, 1, 1, 0.25)); // Oxford shirt collar points
  // ---- neck + head turned over the left shoulder (+x)
  S(tube([[0, 0.58, 0.02], [0, 0.7, 0.025]], [0.05, 0.048], 10));
  const head = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.8, 0.03), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.05, 0.62, 0.04, 'YXZ')), new THREE.Vector3(1, 1, 1));
  const H = (g) => S(g.applyMatrix4(head));
  H(ell(0.092, 0.115, 0.105, 0, 0.0, 0.0, 0, 0, 0, 16, 12)); // skull
  H(ell(0.07, 0.06, 0.07, 0, -0.06, 0.035)); // jaw / cheeks
  H(ell(0.032, 0.025, 0.03, 0, -0.105, 0.065)); // chin
  H(xform(new THREE.ConeGeometry(0.018, 0.05, 6), 0, -0.01, 0.103, 0, Math.PI / 2 - 0.25)); // nose
  for (const sx of [-1, 1]) H(ell(0.012, 0.03, 0.02, sx * 0.088, -0.005, 0.0)); // ears
  H(ell(0.097, 0.078, 0.104, 0, 0.042, -0.016, 0, -0.15)); // short 1950s cut, hugging the skull
  // ---- arms: windbreaker sleeves with gathered cuffs, hands
  const arms = [
    { sh: [-0.2, 0.515, 0.02], el: [-0.3, 0.29, -0.05], wr: [-0.37, 0.215, 0.12], hand: [-0.385, 0.19, 0.17], hr: [0, 0.15, 0] }, // right: on the books
    { sh: [0.2, 0.515, 0.04], el: [0.27, 0.3, 0.12], wr: [0.2, 0.2, 0.33], hand: [0.18, 0.205, 0.39], hr: [0.35, 0, 0] }, // left: on the left thigh
  ];
  for (const a of arms) {
    S(ell(0.068, 0.066, 0.068, ...a.sh));
    S(tube([a.sh, [(a.sh[0] + a.el[0]) / 2, (a.sh[1] + a.el[1]) / 2, (a.sh[2] + a.el[2]) / 2], a.el], [0.068, 0.063, 0.058], 10));
    S(ell(0.058, 0.058, 0.058, ...a.el));
    const cuff = a.wr.map((v, k) => a.el[k] + (v - a.el[k]) * 0.88);
    S(tube([a.el, [(a.el[0] + a.wr[0]) / 2, (a.el[1] + a.wr[1]) / 2, (a.el[2] + a.wr[2]) / 2], cuff, a.wr], [0.056, 0.054, 0.05, 0.042], 10));
    const hm = new THREE.Matrix4().compose(new THREE.Vector3(...a.hand), new THREE.Quaternion().setFromEuler(new THREE.Euler(a.hr[0], a.hr[1], a.hr[2])), new THREE.Vector3(1, 1, 1));
    S(ell(0.042, 0.02, 0.05, 0, 0, 0).applyMatrix4(hm)); // palm, resting flat
    S(ell(0.038, 0.016, 0.035, 0, -0.004, 0.055).applyMatrix4(hm)); // fingers
    S(ell(0.012, 0.012, 0.03, -Math.sign(a.hand[0]) * 0.04, 0.0, 0.03, 0.5).applyMatrix4(hm)); // thumb
  }
  // ---- props on the plinth (bronze, cast with the figure): book stack under the right hand, slide rule + open case
  let by = 0; for (const [w, h, d, r, x] of [[0.27, 0.06, 0.2, 0.05, -0.39], [0.25, 0.05, 0.19, -0.1, -0.4], [0.23, 0.055, 0.17, 0.2, -0.39]]) { S(xform(boxGeo(w, h, d), x, by + h / 2, 0.14, r)); by += h; }
  S(xform(boxGeo(0.31, 0.016, 0.045), 0.44, 0.008, 0.12, -0.35)); // Pickett N4-ES slide rule
  S(xform(boxGeo(0.032, 0.004, 0.047), 0.43, 0.018, 0.125, -0.35)); // cursor
  S(xform(boxGeo(0.33, 0.028, 0.06), 0.5, 0.014, -0.08, -0.15)); // leather case beside it
  return G;
}

function bootTexture() {
  return customTex('armstrongBoot', 128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // lunar overshoe sole outline with chevron tread ribs (impression = darker concrete)
    g.fillStyle = 'rgba(52,52,54,0.92)';
    g.beginPath(); g.ellipse(w / 2, h * 0.28, w * 0.42, h * 0.25, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(w / 2, h * 0.74, w * 0.36, h * 0.22, 0, 0, Math.PI * 2); g.fill();
    g.fillRect(w * 0.18, h * 0.3, w * 0.64, h * 0.42);
    g.strokeStyle = 'rgba(165,160,150,0.9)'; g.lineWidth = 6;
    for (let y = h * 0.08; y < h * 0.95; y += 16) { g.beginPath(); g.moveTo(w * 0.14, y + 6); g.lineTo(w * 0.5, y); g.lineTo(w * 0.86, y + 6); g.stroke(); }
    g.strokeStyle = 'rgba(215,212,204,0.85)'; g.lineWidth = 5; g.beginPath(); g.ellipse(w / 2, h * 0.5, w * 0.44, h * 0.47, 0, 0, Math.PI * 2); g.stroke();
  });
}

// ---- open-path helpers (the NE atrium edge is left out of every band / ribbon so nothing pokes through the glass)
function offsetOpen(Q, d) {
  const n = Q.length, out = [];
  for (let i = 0; i < n; i++) {
    const nrm = (p, q) => { const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; };
    let m;
    if (i === 0) m = nrm(Q[0], Q[1]); else if (i === n - 1) m = nrm(Q[n - 2], Q[n - 1]);
    else { const n1 = nrm(Q[i - 1], Q[i]), n2 = nrm(Q[i], Q[i + 1]); let mx = n1[0] + n2[0], mz = n1[1] + n2[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml; const k = 1 / Math.max(0.35, mx * n1[0] + mz * n1[1]); m = [mx * k, mz * k]; }
    out.push([Q[i][0] + m[0] * d, Q[i][1] + m[1] * d]);
  }
  return out;
}
function flatRing(A, B, y, up) { // horizontal faces between two open polylines
  const out = [];
  for (let i = 0; i < A.length - 1; i++) out.push(polyFace([[A[i][0], y, A[i][1]], [A[i + 1][0], y, A[i + 1][1]], [B[i + 1][0], y, B[i + 1][1]], [B[i][0], y, B[i][1]]], [0, up ? 1 : -1, 0]));
  return out;
}
function openBand(Q, d, y0, y1) {
  const O = offsetOpen(Q, d), I = offsetOpen(Q, -0.05);
  const out = [wallsGeo(O, y0, y1, false), ...flatRing(I, O, y1, true), ...flatRing(I, O, y0, false)];
  for (const [i, j] of [[0, 1], [Q.length - 1, Q.length - 2]]) { // end caps
    const dir = [Q[i][0] - Q[j][0], 0, Q[i][1] - Q[j][1]];
    out.push(polyFace([[I[i][0], y0, I[i][1]], [O[i][0], y0, O[i][1]], [O[i][0], y1, O[i][1]], [I[i][0], y1, I[i][1]]], dir));
  }
  return out;
}

// Entrance vestibule (frame m: x along the wall, z outward, origin at the wall base): grey metal-clad box with the
// glazed doors set back inside its front frame, a canopy slab projecting past it, downlights in the soffit.
function vestibule(b, m, w, h, dep, o = {}) {
  const { canopy = 2.2, clad = 'seaWolf', glass = 'atriumGlass', pairs = 2 } = o;
  const A = (k, g) => b.add(k, g, m);
  const t = 0.3, inset = 0.35, gz = dep - inset;
  for (const sx of [-1, 1]) A(clad, xform(boxGeo(t, h, dep), sx * (w / 2 - t / 2), h / 2, dep / 2)); // side walls
  A(clad, xform(boxGeo(w + 0.2, 0.5, dep + canopy), 0, h + 0.25, (dep + canopy) / 2)); // roof + canopy
  A(clad, xform(boxGeo(w + 0.2, 0.06, 0.06), 0, h - 0.02, dep + canopy - 0.03)); // drip edge
  for (let k = 0; k < 3; k++) A('lamp', xform(boxGeo(0.5, 0.04, 0.5), -w / 3 + (k * w) / 3, h - 0.01, dep + canopy * 0.45));
  A('granite', xform(boxGeo(w - 2 * t, 0.04, dep), 0, 0.02, dep / 2)); // threshold / vestibule floor
  // glazed front: frame head + jambs, transom, door leaves with stiles and push bars
  const gw = w - 2 * t, dh = 2.5;
  A(glass, xform(new THREE.PlaneGeometry(gw, h), 0, h / 2, gz));
  A('metalDark', xform(rectFrameGeo(gw, h, 0.1, 0.12), 0, 0, gz - 0.06));
  A('metalDark', xform(boxGeo(gw, 0.12, 0.14), 0, dh, gz));
  const nd = pairs * 2, dw = Math.min(1.0, (gw - 0.2) / (nd + 1)); const x0 = -(nd * dw) / 2;
  for (let k = 0; k <= nd; k++) A('metalDark', xform(boxGeo(0.07, dh, 0.14), x0 + k * dw, dh / 2, gz)); // door stiles
  for (const sx of [-1, 1]) for (let k = 1; k < 3; k++) A('metalDark', xform(boxGeo(0.08, h - dh, 0.12), sx * (k * gw) / 6, dh + (h - dh) / 2, gz)); // sidelight mullions
  for (let k = 0; k < nd; k++) A('silver', xform(boxGeo(dw * 0.7, 0.04, 0.05), x0 + (k + 0.5) * dw, 1.05, gz + 0.09)); // push bars
  A('metalDark', xform(boxGeo(gw, 0.08, 0.14), 0, 0.04, gz)); // sill
  // inner glass line at the building face + interior side faces so the vestibule reads as a lit volume
  for (const sx of [-1, 1]) A('atriumWall', xform(new THREE.PlaneGeometry(dep - inset, h), sx * (gw / 2 - 0.001), h / 2, (dep - inset) / 2, -sx * Math.PI / 2));
}

export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const a = (lm.a ?? -3.112) + Math.PI; // local +x = east, +z = south
  const ox = lm.x, oz = lm.z;
  const group = new THREE.Group(); group.name = 'Neil Armstrong Hall of Engineering';
  group.position.set(ox, 0, oz); group.rotation.y = -a;
  const P = orientOut(cleanPoly(toLocal(lm.p, ox, oz, a)));
  const b = new Bucket(); const rnd = rng(1969);
  const add = (k, gs) => b.add(k, gs);
  const HB = 12.2, HG = 15.6, H = 16.6; // brick top, ribbon-glazing top, roof

  const ct = windowTex('curtain');
  M.atriumGlass = M.atriumGlass || nightMat(new THREE.MeshStandardMaterial({ map: ct.map, color: '#d8ecf4', transparent: true, opacity: 0.34, roughness: 0.04, metalness: 0.25, depthWrite: false, emissive: new THREE.Color('#ffd9a0') }), 0, 0.12);
  M.atriumWall = M.atriumWall || weatherize(ctx, nightMat(new THREE.MeshStandardMaterial({ color: '#e4dccb', roughness: 0.8, emissive: new THREE.Color('#ffe2b5') }), 0.05, 0.75), { snow: 0 });
  // "Sea Wolf" grey composite panels of the entrance canopy + vestibule (fabricator's write-up)
  M.seaWolf = M.seaWolf || weatherize(ctx, new THREE.MeshStandardMaterial({ color: '#7f858a', roughness: 0.38, metalness: 0.55 }));

  // ---- key edges: the NE diagonal (glass atrium under the wing roof, Stadium Ave entrance) and the south court front
  const E = edgesOf(P);
  const ne = E.filter((e) => e.n[0] > 0.4 && e.n[1] < -0.4).sort((p, q) => q.len - p.len)[0];
  const front = E.filter((e) => e.n[1] > 0.95 && e.len > 40).sort((p, q) => q.len - p.len)[0];
  const isNE = (e) => ne && Math.abs(e.mid[0] - ne.mid[0]) < 0.01 && Math.abs(e.mid[1] - ne.mid[1]) < 0.01;
  const FZ = front ? front.mid[1] : 10.6;
  const GX0 = -17, GX1 = 15; // south glass curtain wall span on the court front
  const inSouthGlass = (x, z) => Math.abs(z - FZ) < 0.6 && x > GX0 - 0.5 && x < GX1 + 0.5;
  // the facade as an open path that starts and ends at the atrium (or the closed polygon if there is no NE edge)
  const Q = ne ? [...P.slice(ne.i + 1), ...P.slice(0, ne.i + 1)] : [...P, P[0]];

  // ---- main mass (photos): modern red brick with thin limestone bands, tall paired-storey windows, a recessed
  //      continuous ribbon of glazing on the top floor under a deep white metal overhang
  for (const e of E) if (!isNE(e)) add('brickModern', wallsGeo([e.a, e.b], 0, HB, false));
  add('lime', openBand(Q, 0.06, 0, 0.9));
  add('limeSmooth', openBand(Q, 0.05, 6.1, 6.35));
  add('limeSmooth', openBand(Q, 0.08, HB - 0.35, HB));
  const QI = offsetOpen(Q, -0.7);
  { const g = wallsGeo(QI, HB, HG, false); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.6, (uv.getY(i) - HB) / (HG - HB)); add('curtainLit', g); }
  add('limeSmooth', flatRing(QI, Q, HB, true));
  add('white', openBand(Q, 1.6, HG, H)); add('white', flatRing(offsetOpen(Q, -0.05), offsetOpen(Q, 1.6), HG, false));
  add('roofFlat', capGeo(P, H - 0.02, true));
  facadeWindows(b, P, {
    seed: 7, bay: 4.2, margin: 2.0, minLen: 5, glass: 'curtain', trim: 'limeSmooth', litRatio: 0.8,
    skip: (e) => isNE(e), skipAt: (x, z) => inSouthGlass(x, z),
    floors: [{ y: 1.4, h: 9.4, w: 1.25, lintel: 'none', surround: 0.12, depth: 0.25, mullions: 0 }],
  });
  b.box('metal', -20, H + 1.2, -8, 14, 2.4, 7); b.box('metalDark', 25, H + 0.9, -10, 9, 1.8, 5);

  // ---- south court: glass curtain wall with outrigger sun-shade blades (Kawneer Versoleil) and a red sloped coping
  {
    // stands 1.75 m proud of the brick line so the white overhang band runs behind it (no clipping through glass)
    const w = GX1 - GX0, cx = (GX0 + GX1) / 2, gz = FZ + 1.75, gh = H + 1.6;
    const g = new THREE.PlaneGeometry(w, gh); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 3.0, uv.getY(i) * gh / 4.6);
    b.add('curtainLit', xform(g, cx, gh / 2, gz));
    for (let x = GX0; x <= GX1 + 0.01; x += 1.6) b.box('metal', x, gh / 2, gz + 0.08, 0.1, gh, 0.16);
    for (const x of [GX0 - 0.2, GX1 + 0.2]) b.box('limeSmooth', x, gh / 2, (FZ + gz) / 2, 0.4, gh, gz - FZ + 0.1); // jamb returns into the brick
    add('paving', capGeo(orientOut([[cx - 5.5, gz], [cx + 5.5, gz], [cx + 6.5, gz + 8], [cx - 6.5, gz + 8]]), 0.03, true)); // entrance apron
    for (let y = 6; y < gh - 1; y += 1.8) { // blades on outrigger arms
      b.box('silver', cx, y, gz + 0.55, w, 0.05, 0.62);
      for (let x = GX0 + 0.8; x < GX1; x += 3.2) b.box('metal', x, y - 0.02, gz + 0.3, 0.05, 0.1, 0.6);
    }
    // sloped coping: a closed wedge (top, underside, front and end faces), sitting on the curtain wall head
    const c0 = gh + 1.4, c1 = gh + 0.5, zb = gz - 6, zf = gz + 1.4, xa = GX0 - 0.4, xb = GX1 + 0.4;
    b.add('metalDark', polyFace([[xa, gh, gz + 0.02], [xb, gh, gz + 0.02], [xb, c1 - 0.5, gz + 0.02], [xa, c0 - 0.5, gz + 0.02]], [0, 0, 1])); // spandrel under the coping
    b.add('rustPanel', polyFace([[xa, c0, zb], [xb, c1, zb], [xb, c1, zf], [xa, c0, zf]], [0, 1, 0]));
    b.add('rustPanel', polyFace([[xa, c0 - 0.5, zb], [xb, c1 - 0.5, zb], [xb, c1 - 0.5, zf], [xa, c0 - 0.5, zf]], [0, -1, 0]));
    b.add('rustPanel', polyFace([[xa, c0 - 0.5, zf], [xb, c1 - 0.5, zf], [xb, c1, zf], [xa, c0, zf]], [0, 0, 1]));
    for (const [x, y] of [[xa, c0], [xb, c1]]) b.add('rustPanel', polyFace([[x, y - 0.5, zb], [x, y - 0.5, zf], [x, y, zf], [x, y, zb]], [x < cx ? -1 : 1, 0, 0]));
    b.box('limeSmooth', cx, (H + gh) / 2, gz - 3, w, gh - H + 0.02, 6);
    vestibule(b, frameM(cx, 0, gz, 0, 1), 7.0, 3.3, 2.6, { canopy: 1.8, pairs: 2 });
  }

  // ---- NE corner: full-height glass atrium (Stadium Ave entrance) under the red wing roof
  let SM = null, statueWorld = null, nem = null;
  if (ne) {
    const mid = ne.mid; const L = ne.len;
    nem = frameM(mid[0], 0, mid[1], ne.n[0], ne.n[1]); const T = (x, y, z) => nem.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    const W = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(nem); return [v.x, v.y, v.z]; };
    // wing roof: thin warped slab rooted on the roof behind the atrium, rising toward Stadium/Northwestern and
    // cantilevered far past the glass; swept leading edge, both tips upturned (the "wing at both ends")
    const WB = L / 2 + 3, WF = L / 2 + 7, zB = -16, yBt = H + 1.0, yBb = H + 0.12;
    const zF = (u) => 7.5 - 8.5 * u * u, yFt = (u) => 22.6 + 2.4 * u ** 4, yFb = (u) => yFt(u) - 0.3;
    const wt = (u, t) => [u * (WB + t * (WF - WB)), yBt + t * (yFt(u) - yBt), zB + t * (zF(u) - zB)];
    const wbm = (u, t) => [u * (WB + t * (WF - WB)), yBb + t * (yFb(u) - yBb), zB + t * (zF(u) - zB)];
    const soffitY = (x, z) => { let u = Math.max(-1, Math.min(1, x / WB)), t = 0; for (let k = 0; k < 8; k++) { t = (z - zB) / (zF(u) - zB); u = Math.max(-1, Math.min(1, x / (WB + t * (WF - WB)))); } return yBb + t * (yFb(u) - yBb); };
    {
      const NU = 16, NT = 6; const Wp = (p) => W(...p);
      for (let i = 0; i < NU; i++) for (let j = 0; j < NT; j++) {
        const u0 = -1 + (2 * i) / NU, u1 = -1 + (2 * (i + 1)) / NU, t0 = j / NT, t1 = (j + 1) / NT;
        b.add('rustPanel', polyFace([wt(u0, t0), wt(u1, t0), wt(u1, t1), wt(u0, t1)].map(Wp), [0, 1, 0]));
        b.add('rustPanel', polyFace([wbm(u0, t0), wbm(u1, t0), wbm(u1, t1), wbm(u0, t1)].map(Wp), [0, -1, 0]));
      }
      for (let i = 0; i < NU; i++) { // sharp leading edge (silver nosing) + root fascia down onto the roof
        const u0 = -1 + (2 * i) / NU, u1 = -1 + (2 * (i + 1)) / NU;
        b.add('silver', polyFace([wbm(u0, 1), wbm(u1, 1), wt(u1, 1), wt(u0, 1)].map(Wp), W(0, 0, 1).map((v, k) => v - nem.elements[12 + k] * (k !== 1 ? 1 : 0))));
        const r0 = wt(u0, 0), r1 = wt(u1, 0);
        b.add('rustPanel', polyFace([[r0[0], H - 0.05, r0[2]], [r1[0], H - 0.05, r1[2]], r1, r0].map(Wp)));
      }
      for (const u of [-1, 1]) for (let j = 0; j < NT; j++) { // tip edges
        const t0 = j / NT, t1 = (j + 1) / NT;
        b.add('rustPanel', polyFace([wbm(u, t0), wbm(u, t1), wt(u, t1), wt(u, t0)].map(Wp)));
      }
    }
    // glass wall: from the paving up to the wing's soffit, mullions + transoms, limestone end piers
    {
      const NX = 22, xs = [...Array(NX + 1)].map((_, i) => -L / 2 + (i * L) / NX); const top = xs.map((x) => soffitY(x, 0.02) - 0.02);
      const pos = [], nor = [], uv = [];
      for (let i = 0; i < NX; i++) {
        const q = [[xs[i], 0], [xs[i + 1], 0], [xs[i + 1], top[i + 1]], [xs[i], 0], [xs[i + 1], top[i + 1]], [xs[i], top[i]]];
        for (const [x, y] of q) { pos.push(x, y, 0.02); nor.push(0, 0, 1); uv.push(x / 3.0, y / 4.6); }
      }
      b.add('atriumGlass', geoFrom(pos, nor, uv), nem);
      for (let x = -L / 2; x <= L / 2 + 0.01; x += 1.5) { const y1 = soffitY(x, 0.1); b.add('metal', boxGeo(0.1, y1, 0.2), T(x, y1 / 2, 0.1)); }
      for (const y of [0.15, 5.4, 10.6, 15.6]) b.add('metal', boxGeo(L, 0.18, 0.22), T(0, y, 0.1));
      for (let i = 0; i < NX; i++) b.add('metal', beamGeo([xs[i], top[i] - 0.1, 0.1], [xs[i + 1], top[i + 1] - 0.1, 0.1], 0.22, 0.2), nem); // head
      for (const sx of [-1, 1]) { const y1 = soffitY(sx * (L / 2 + 0.4), -0.3) + 0.05; b.add('limeSmooth', boxGeo(1.0, y1, 1.2), T(sx * (L / 2 + 0.4), y1 / 2, -0.3)); }
    }
    // interior wedge: lit back walls up to the soffit, two gallery floors with glass rails + downlights, and the
    // suspended capsule model
    const D = 11; const A0 = [-L / 2, 0], B0 = [L / 2, 0], I0 = [0, -D];
    for (const [p, q] of [[A0, I0], [I0, B0]]) for (let k = 0; k < 6; k++) {
      const f0 = k / 6, f1 = (k + 1) / 6; const x0 = p[0] + (q[0] - p[0]) * f0, z0 = p[1] + (q[1] - p[1]) * f0, x1 = p[0] + (q[0] - p[0]) * f1, z1 = p[1] + (q[1] - p[1]) * f1;
      const inw = W(0, 0, 1).map((v, kk) => v - [nem.elements[12], 0, nem.elements[14]][kk]);
      b.add('atriumWall', polyFace([W(x0, 0, z0), W(x1, 0, z1), W(x1, soffitY(x1, z1), z1), W(x0, soffitY(x0, z0), z0)], inw));
      // offices / labs looking into the atrium: a glazed band per floor + the slab edge, set just proud of the wall
      const off = 0.04, ox0 = x0 + inw[0] * 0, oz0 = z0 + off, ox1 = x1, oz1 = z1 + off;
      for (const [y0, y1, key] of [[1.0, 4.2, 'curtainLit'], [6.2, 9.6, 'curtainLit'], [11.4, 14.8, 'curtainDim']]) b.add(key, polyFace([W(ox0, y0, oz0), W(ox1, y0, oz1), W(ox1, y1, oz1), W(ox0, y1, oz0)], inw));
      for (const y of [5.2, 10.4, 15.6]) if (y < Math.min(soffitY(x0, z0), soffitY(x1, z1)) - 0.5) b.add('white', polyFace([W(ox0, y, oz0 + 0.01), W(ox1, y, oz1 + 0.01), W(ox1, y + 0.5, oz1 + 0.01), W(ox0, y + 0.5, oz0 + 0.01)], inw));
    }
    const tri = (y, s, key) => b.add(key, polyFace([[A0[0] * s, y, -D * (1 - s)], [B0[0] * s, y, -D * (1 - s)], [0, y, -D]].map(([x, yy, z]) => W(x, yy, z)), [0, 1, 0]));
    tri(0.05, 1, 'paving');
    for (const y of [5.4, 10.6]) { tri(y, 0.55, 'white'); b.add('atriumGlass', new THREE.PlaneGeometry(L * 0.55, 1.0), T(0, y + 0.5, -D * 0.45)); b.add('metal', boxGeo(L * 0.55, 0.06, 0.08), T(0, y + 1.03, -D * 0.45)); b.add('lamp', boxGeo(L * 0.5, 0.05, 0.25), T(0, y - 0.05, -D * 0.45 + 0.2)); }
    const cm = T(0, 11.8, -4.0).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, 0.5, Math.PI / 2 - 0.3)));
    b.add('silver', xform(new THREE.ConeGeometry(1.2, 1.45, 18, 1), 0, 2.7, 0), cm);
    b.add('metalDark', xform(new THREE.CylinderGeometry(1.22, 1.22, 0.12, 18), 0, 1.95, 0), cm);
    b.add('white', xform(new THREE.CylinderGeometry(1.2, 1.2, 3.1, 18), 0, 0.3, 0), cm);
    b.add('metalDark', xform(new THREE.CylinderGeometry(0.33, 0.78, 1.3, 12, 1, true), 0, -1.9, 0), cm);
    for (const dx of [-1.5, 1.4]) { const y1 = soffitY(dx, -4.0); b.add('metalDark', xform(cylGeo(0.012, 0.012, y1 - 12.4, 4), dx, (12.4 + y1) / 2, -4.0), nem); }
    // entrance: grey-clad vestibule with recessed glass doors, canopy beyond
    vestibule(b, nem, 8.0, 3.6, 3.0, { canopy: 2.6, pairs: 2 });
    // lettering on the brick beside the atrium
    const lt = customTex('armstrongLetters', 1024, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#d9dde0'; g.font = 'bold 44px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '4px'; } catch { /* */ } g.fillText('NEIL ARMSTRONG HALL OF ENGINEERING', w / 2, h / 2); }, { clamp: true });
    M.armstrongLetters = M.armstrongLetters || new THREE.MeshStandardMaterial({ map: lt, transparent: true, alphaTest: 0.4, roughness: 0.3, metalness: 0.8 });
    const side = E.filter((e) => !isNE(e) && e.len > 12).map((e) => ({ e, d: Math.hypot(e.a[0] - ne.b[0], e.a[1] - ne.b[1]) })).sort((p, q) => p.d - q.d)[0];
    if (side) { const e = side.e; const m = frameM(e.a[0] + e.d[0] * 9, 0, e.a[1] + e.d[1] * 9, e.n[0], e.n[1]); b.add('armstrongLetters', new THREE.PlaneGeometry(13, 0.8), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 4.0, 0.05))); }
    // Kirk Plaza in front of the corner; the statue sits to the left of the doors facing out toward the intersection
    add('paving', capGeo(orientOut([W(-L / 2 - 4, 0, 0), W(L / 2 + 4, 0, 0), W(L / 2 + 12, 0, 19), W(-L / 2 - 12, 0, 19)].map((v) => [v[0], v[2]])), 0.035, true));
    SM = nem.clone().multiply(new THREE.Matrix4().makeTranslation(-L / 2 + 5.5, 0, 4.6));
    statueWorld = new THREE.Vector3(0, 0, 0).applyMatrix4(SM);
  }

  // ---- the statue (125% bronze) on its stone plinth, feet on the base slab; name plaque on the plinth front
  const GAZE = 0.62, gdir = [Math.sin(GAZE), Math.cos(GAZE)];
  const ARC = [[-1.6, 0.95], [-1.45, 3.1], [1.8 - 1.2 * gdir[0], 3.0 - 1.2 * gdir[1]], [1.8, 3.0]]; // stone trajectory arc
  if (SM) {
    const S = (g, key) => b.add(key, g, SM);
    S(xform(boxGeo(3.4, 0.15, 2.2), 0, 0.075, 0.05), 'granite');
    S(xform(boxGeo(2.5, 0.59, 1.0), 0, 0.15 + 0.295, 0), 'lime');
    S(xform(boxGeo(2.56, 0.05, 1.06), 0, 0.74 - 0.025, 0), 'limeSmooth'); // dressed top course
    const pat = customTex('armstrongPatina', 256, 256, (g, w, h, r) => {
      g.fillStyle = '#6b4a2a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '84,56,30' : '120,86,48'},${0.25 * r()})`; g.beginPath(); g.arc(r() * w, r() * h, 4 + r() * 22, 0, Math.PI * 2); g.fill(); }
      for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(78,128,108,${0.18 + 0.3 * r()})`; g.fillRect(r() * w, r() * h, 1.5 + r() * 4, 10 + r() * 60); }
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(214,170,110,${0.25 * r()})`; g.beginPath(); g.arc(r() * w, r() * h, 3 + r() * 9, 0, Math.PI * 2); g.fill(); }
    }, { size: [0.6, 0.6] });
    M.bronzePatina = M.bronzePatina || weatherize(ctx, new THREE.MeshStandardMaterial({ map: pat, roughness: 0.48, metalness: 0.78 }));
    const fig = SM.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0.3, 0.74, 0.5 - 0.16 * 1.25), new THREE.Quaternion(), new THREE.Vector3(1.25, 1.25, 1.25)));
    for (const g of statueGeos()) b.add('bronzePatina', g, fig);
    const ntex = customTex('armstrongName', 512, 96, (g, w, h) => {
      g.fillStyle = '#5e4124'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9a25e'; g.lineWidth = 5; g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = '#e6c88a'; g.font = 'bold 38px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NEIL A. ARMSTRONG', w / 2, h / 2 + 2);
    }, { clamp: true });
    M.armstrongName = M.armstrongName || weatherize(ctx, new THREE.MeshStandardMaterial({ map: ntex, roughness: 0.35, metalness: 0.8 }));
    S(xform(new THREE.PlaneGeometry(1.0, 0.19), -0.6, 0.45, 0.503), 'armstrongName');
    // elliptical stone arc set into the paving, inscribed with the first words spoken on the Moon
    const atex = customTex('armstrongArc', 2048, 64, (g, w, h) => {
      g.fillStyle = '#4a4744'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,0.06)'; for (let i = 0; i < 300; i++) g.fillRect((i * 37) % w, (i * 13) % h, 3, 2);
      g.fillStyle = '#d8d2c4'; g.font = 'bold 34px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '5px'; } catch { /* */ }
      g.fillText('“ONE SMALL STEP FOR A MAN, ONE GIANT LEAP FOR MANKIND.”', w / 2, h / 2 + 2, w - 40);
      g.fillStyle = '#2f2d2b'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
    }, { clamp: true });
    M.armstrongArc = M.armstrongArc || weatherize(ctx, new THREE.MeshStandardMaterial({ map: atex, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    const NS = 28, pts = [...Array(NS + 1)].map((_, i) => bez(ARC, i / NS)); const hw = 0.22, pos = [], nor = [], uv = [];
    for (let i = 0; i < NS; i++) {
      const side = (k) => { const p = pts[k], q = pts[Math.min(NS, k + 1)], o = pts[Math.max(0, k - 1)]; const dx = q[0] - o[0], dz = q[1] - o[1], l = Math.hypot(dx, dz); return [[p[0] - (dz / l) * hw, p[1] + (dx / l) * hw], [p[0] + (dz / l) * hw, p[1] - (dx / l) * hw]]; };
      const [a0, a1] = side(i), [b0, b1] = side(i + 1); const u0 = i / NS, u1 = (i + 1) / NS;
      for (const [p, uu, vv] of [[a0, u0, 0], [a1, u0, 1], [b1, u1, 1], [a0, u0, 0], [b1, u1, 1], [b0, u1, 0]]) { pos.push(p[0], 0.045, p[1]); nor.push(0, 1, 0); uv.push(uu, vv); }
    }
    const ag = geoFrom(pos, nor, uv); { const n = ag.attributes.position; const v = new THREE.Vector3(); const c = new THREE.Vector3(); const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(); v.fromBufferAttribute(n, 0); c.fromBufferAttribute(n, 1); e1.subVectors(c, v); c.fromBufferAttribute(n, 2); e2.subVectors(c, v); if (e1.cross(e2).y < 0) { const idx = n.array; for (let i = 0; i < idx.length; i += 9) for (let k = 0; k < 3; k++) { const t = idx[i + 3 + k]; idx[i + 3 + k] = idx[i + 6 + k]; idx[i + 6 + k] = t; } const uva = ag.attributes.uv.array; for (let i = 0; i < uva.length; i += 6) for (let k = 0; k < 2; k++) { const t = uva[i + 2 + k]; uva[i + 2 + k] = uva[i + 4 + k]; uva[i + 4 + k] = t; } } }
    S(ag, 'armstrongArc');
  }

  const meshes = b.build(group, M, { noCast: ['atriumGlass', 'atriumWall', 'curtainLit', 'curtainDim', 'lamp', 'paving', 'armstrongLetters', 'armstrongArc', 'armstrongName', 'storefrontLit'] });

  // ---- 20 lunar boot prints (InstancedMesh) leading on from the end of the arc, along the statue's gaze
  if (SM) {
    const bootMat = new THREE.MeshStandardMaterial({ map: bootTexture(), transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const bootGeo = new THREE.PlaneGeometry(0.17, 0.34); bootGeo.rotateX(-Math.PI / 2);
    const boots = new THREE.InstancedMesh(bootGeo, bootMat, 20); boots.name = 'armstrongFootprints'; boots.receiveShadow = true;
    const dm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); const perp = [gdir[1], -gdir[0]];
    const yaw = Math.atan2(gdir[0], gdir[1]) + Math.PI;
    for (let i = 0; i < 20; i++) {
      const s = 0.6 + i * 0.62, side = i % 2 ? 1 : -1; const x = ARC[3][0] + gdir[0] * s + perp[0] * side * 0.15, z = ARC[3][1] + gdir[1] * s + perp[1] * side * 0.15;
      q.setFromEuler(e.set(0, yaw + side * 0.06, 0)); dm.compose(new THREE.Vector3(x, 0.045, z), q, new THREE.Vector3(1, 1, 1));
      boots.setMatrixAt(i, SM.clone().multiply(dm));
    }
    boots.instanceMatrix.needsUpdate = true; group.add(boots);
  }
  lodify(group, meshes, ['brickModern', 'curtainLit', 'white', 'roofFlat', 'rustPanel', 'atriumGlass', 'silver'], { dist: 240 });
  group.updateMatrixWorld(true);

  // ---- colliders & labels
  ctx.collide.addPolygon(lm.p, 0, H);
  const W2 = (x, z) => toWorld([[x, z]], ox, oz, a);
  if (statueWorld) {
    const [x, z] = W2(statueWorld.x, statueWorld.z);
    ctx.collide.addBox(x, z, 2.5, 1.0, -a + Math.atan2(ne.n[0], ne.n[1]), 0, 0.74);
    label(ctx, 'Neil Armstrong Statue', x, z, 14);
  }
  label(ctx, 'Neil Armstrong Hall of Engineering', lm.x, lm.z, 90);
  void rnd;
  return { group, update() { updateNight(ctx); } };
}
