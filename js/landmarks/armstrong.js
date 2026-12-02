// Neil Armstrong Hall of Engineering (2007) — modern brick + limestone bars with two angled wings that
// embrace a south-facing entry court, a full-height curved glass curtain-wall atrium bulging into the court,
// a cantilevered silver entrance canopy, flat roofs with zinc copings. In the court: the bronze statue of a
// young Neil Armstrong seated on a stone block (books beside him), a trail of 20 lunar-boot footprints in
// the pavement leading to it, and a moon-rock style plaque.
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, edgesOf, wallsGeo, capGeo, bandGeos, parapetGeos,
  facadeWindows, frameM, boxGeo, cylGeo, xform, customTex, textTex, updateNight, label, slabAlong, stripAlong, polyFace, geoFrom, rng,
  weatherize, nightMat, windowTex,
} from './_sharedB.js';

// capsule limb from p0 to p1
const _Y = new THREE.Vector3(0, 1, 0);
function limb(p0, p1, r, seg = 8) {
  const a = new THREE.Vector3(...p0), c = new THREE.Vector3(...p1); const len = a.distanceTo(c);
  const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len), 3, seg);
  const q = new THREE.Quaternion().setFromUnitVectors(_Y, c.clone().sub(a).normalize());
  const m = new THREE.Matrix4().compose(a.add(c).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
  return g.applyMatrix4(m);
}

function statueGeos() {
  // figure-local: origin at the seat surface, facing +z, y up (metres, life size)
  const G = [];
  const S = (g) => G.push(g);
  // thighs, shins, feet (slightly splayed, relaxed)
  for (const sx of [-1, 1]) {
    const hip = [sx * 0.11, 0.1, 0.02], knee = [sx * 0.17, 0.13, 0.47], ankle = [sx * 0.2, -0.36, 0.55];
    S(limb(hip, knee, 0.1)); S(limb(knee, ankle, 0.076));
    S(xform(boxGeo(0.12, 0.09, 0.28), ankle[0], ankle[1] - 0.06, ankle[2] + 0.07));
    S(xform(new THREE.SphereGeometry(0.075, 8, 6), knee[0], knee[1], knee[2])); // knee
  }
  S(xform(new THREE.SphereGeometry(0.17, 10, 8), 0, 0.12, -0.02, 0, 0, 0, 1.25, 0.7, 1.0)); // seat/hips
  // torso (slight forward lean) + shirt collar
  // tapered torso (lathe: waist -> chest -> shoulders), shirt collar, belt
  S(xform(new THREE.LatheGeometry([[0.001, 0], [0.13, 0.0], [0.135, 0.12], [0.15, 0.3], [0.158, 0.42], [0.15, 0.5], [0.1, 0.56], [0.055, 0.58], [0.001, 0.58]].map(([r, y]) => new THREE.Vector2(r, y)), 12), 0, 0.1, -0.03, 0, 0.1, 0, 1.3, 1, 0.78));
  S(xform(new THREE.TorusGeometry(0.135, 0.02, 4, 14), 0, 0.17, -0.025, 0, Math.PI / 2 + 0.1, 0, 1.3, 0.78, 1));
  S(xform(new THREE.TorusGeometry(0.06, 0.018, 4, 10), 0, 0.665, 0.0, 0, Math.PI / 2 - 0.3, 0));
  S(xform(cylGeo(0.05, 0.058, 0.12, 8), 0, 0.68, 0.0));
  // head: skull, face, ears, hair
  S(xform(new THREE.SphereGeometry(0.105, 14, 10), 0, 0.84, 0.02, 0, 0, 0, 0.9, 1.05, 1.0));
  S(xform(new THREE.SphereGeometry(0.06, 8, 6), 0, 0.8, 0.085, 0, 0, 0, 1.2, 1.0, 0.7)); // jaw/face
  S(xform(new THREE.SphereGeometry(0.03, 6, 4), 0, 0.83, 0.13)); // nose
  for (const sx of [-1, 1]) S(xform(new THREE.SphereGeometry(0.025, 6, 4), sx * 0.095, 0.84, 0.01, 0, 0, 0, 0.6, 1.2, 1));
  S(xform(new THREE.SphereGeometry(0.112, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.86, 0.0, 0, 0, -0.15, 0.95, 0.8, 1.05));
  // arms: right forearm resting on the right knee, left hand on the books
  // left hand (+x) rests on the stacked books, right forearm on the right knee
  const shL = [0.19, 0.6, -0.05], elL = [0.36, 0.37, 0.0], haL = [0.56, 0.17, 0.06];
  const shR = [-0.19, 0.6, -0.05], elR = [-0.27, 0.35, 0.14], haR = [-0.19, 0.21, 0.4];
  for (const [sh, el, ha] of [[shR, elR, haR], [shL, elL, haL]]) {
    S(xform(new THREE.SphereGeometry(0.068, 8, 6), ...sh));
    S(limb(sh, el, 0.064)); S(limb(el, ha, 0.054));
    S(xform(new THREE.SphereGeometry(0.052, 8, 6), ha[0], ha[1], ha[2], 0, 0, 0, 1, 0.6, 1.3));
  }
  return G;
}

function bootTexture() {
  return customTex('armstrongBoot', 128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // lunar overshoe sole outline with chevron tread ribs (impression = darker concrete)
    g.fillStyle = 'rgba(70,68,64,0.85)';
    g.beginPath(); g.ellipse(w / 2, h * 0.28, w * 0.42, h * 0.25, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(w / 2, h * 0.74, w * 0.36, h * 0.22, 0, 0, Math.PI * 2); g.fill();
    g.fillRect(w * 0.18, h * 0.3, w * 0.64, h * 0.42);
    g.strokeStyle = 'rgba(165,160,150,0.9)'; g.lineWidth = 6;
    for (let y = h * 0.08; y < h * 0.95; y += 16) { g.beginPath(); g.moveTo(w * 0.14, y + 6); g.lineTo(w * 0.5, y); g.lineTo(w * 0.86, y + 6); g.stroke(); }
    g.strokeStyle = 'rgba(40,40,40,0.7)'; g.lineWidth = 3; g.beginPath(); g.ellipse(w / 2, h * 0.5, w * 0.44, h * 0.47, 0, 0, Math.PI * 2); g.stroke();
  });
}

export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const a = (lm.a ?? -3.112) + Math.PI; // local +z = south (the entry court / Stadium Mall side)
  const ox = lm.x, oz = lm.z;
  const group = new THREE.Group(); group.name = 'Neil Armstrong Hall of Engineering';
  group.position.set(ox, 0, oz); group.rotation.y = -a;
  const P = orientOut(cleanPoly(toLocal(lm.p, ox, oz, a)));
  const b = new Bucket(); const rnd = rng(1969);
  const add = (k, gs) => b.add(k, gs);
  const H = 16.5;

  // ---- court geometry: the concave front edge (z ~ 10.6) between the wings
  const front = edgesOf(P).filter((e) => e.n[1] > 0.95 && e.len > 40).sort((p, q) => q.len - p.len)[0];
  const FZ = front ? front.mid[1] : 10.6; const FXa = front ? Math.min(front.a[0], front.b[0]) : -40, FXb = front ? Math.max(front.a[0], front.b[0]) : 38;
  const AX0 = -17, AX1 = 15, SAG = 7.0, AH = 19.2; // curved atrium
  const arc = []; { const half = (AX1 - AX0) / 2, R = (half * half + SAG * SAG) / (2 * SAG), cx = (AX0 + AX1) / 2, cz = FZ + SAG - R; const th = Math.asin(half / R);
    for (let i = 0; i <= 24; i++) { const t = -th + (2 * th * i) / 24; arc.push([cx + R * Math.sin(t), cz + R * Math.cos(t)]); } }
  const isAtrium = (e) => e.n[1] > 0.95 && e.len > 40;

  // ---- main mass: limestone base, modern brick, limestone bands, zinc coping
  add('brickModern', wallsGeo(P, 0, H - 1.0));
  add('lime', bandGeos(P, 0.1, 0, 1.4));
  add('limeSmooth', bandGeos(P, 0.06, 4.8, 5.2));
  add('limeSmooth', bandGeos(P, 0.06, 9.8, 10.2));
  add('limeSmooth', wallsGeo(P, H - 2.6, H - 1.0).applyMatrix4(new THREE.Matrix4())); // limestone attic band (flush)
  add('zinc', parapetGeos(P, 0.3, H - 1.0, H, 0.15, 0.12));
  add('roofFlat', capGeo(P, H - 1.0, true));
  facadeWindows(b, P, {
    seed: 7, bay: 3.1, margin: 1.4, minLen: 3.5, glass: 'curtain', trim: 'limeSmooth', litRatio: 0.8,
    skip: (e) => isAtrium(e),
    floors: [
      { y: 1.6, h: 2.6, w: 2.3, lintel: 'none', surround: 0.12, depth: 0.25 },
      { y: 5.7, h: 3.2, w: 2.3, lintel: 'none', surround: 0.12, depth: 0.25 },
      { y: 10.7, h: 3.0, w: 2.3, lintel: 'none', surround: 0.12, depth: 0.25 },
    ],
  });
  // the front edge outside the atrium: limestone-clad with tall window slots
  if (front) {
    for (const [x0, x1] of [[FXa, AX0], [AX1, FXb]]) {
      const n = Math.max(1, Math.floor((x1 - x0 - 2) / 3.1)), sp = (x1 - x0 - 2) / n;
      b.box('limeSmooth', (x0 + x1) / 2, (H - 1) / 2, FZ + 0.05, x1 - x0, H - 1, 0.12);
      for (let k = 0; k < n; k++) {
        const x = x0 + 1 + (k + 0.5) * sp;
        b.add(rnd() < 0.8 ? 'curtainLit' : 'curtainDim', xform(new THREE.PlaneGeometry(1.6, 12.4), x, 1.6 + 6.2, FZ + 0.13));
        b.box('metalDark', x, 7.8, FZ + 0.1, 1.85, 12.65, 0.05);
        for (const y of [5.0, 10.0]) b.box('metalDark', x, y, FZ + 0.16, 1.6, 0.12, 0.06);
      }
    }
  }
  // wing-tip glass prows: vertical glass at the two southern tips
  for (const e of edgesOf(P)) {
    if (e.len < 3 || e.len > 9 || e.mid[1] < 20) continue;
    const m = frameM(e.mid[0], 0, e.mid[1], e.n[0], e.n[1]);
    b.add('curtainLit', xform(new THREE.PlaneGeometry(e.len - 0.8, H - 3.2), 0, (H - 3.2) / 2 + 1.4, 0.06), m);
  }

  // ---- curved glass atrium
  {
    const pos = [], nor = [], uv = []; let u = 0;
    for (let i = 0; i < arc.length - 1; i++) {
      const p = arc[i], q = arc[i + 1]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l;
      // arc goes from AX0 to AX1 (west->east); left normal must point south (+z)
      const s = nz >= 0 ? 1 : -1;
      const vs = [[p, 0, u], [q, 0, u + l], [q, AH, u + l], [p, 0, u], [q, AH, u + l], [p, AH, u]];
      const tri = s > 0 ? vs : [vs[0], vs[2], vs[1], vs[3], vs[5], vs[4]];
      for (const [pp, y, uu] of tri) { pos.push(pp[0], y, pp[1]); nor.push(nx * s, 0, nz * s); uv.push(uu / 3.0, y / 4.6); }
      u += l;
    }
    add('atriumGlass', geoFrom(pos, nor, uv));
    // vertical fins & floor transoms
    for (let i = 0; i < arc.length; i += 1) { const [x, z] = arc[i]; b.add('metal', xform(boxGeo(0.12, AH, 0.35), x, AH / 2, z, Math.atan2(x - (AX0 + AX1) / 2, 30))); }
    for (const y of [0.15, 5.0, 10.0, 15.0]) add('metal', slabAlong(arc, 0.25, y, y + 0.3));
    // roof slab + zinc fascia band
    add('zinc', slabAlong(arc, 1.2, AH, AH + 0.9));
    add('roofFlat', polyFace([...arc.map(([x, z]) => [x, AH + 0.9, z]), [AX1, AH + 0.9, FZ - 6], [AX0, AH + 0.9, FZ - 6]], [0, 1, 0]));
    b.box('limeSmooth', (AX0 + AX1) / 2, (H - 1 + AH + 0.9) / 2, FZ - 3.05, AX1 - AX0, AH + 0.9 - H + 1, 5.9);
  }
  // ---- visible atrium interior behind the (transparent) curved glass: floor, lit back wall with
  //      balcony windows, three cantilevered floor levels with glass balustrades and downlights,
  //      and a suspended Apollo command/service-module model hanging on cables
  {
    const ct = windowTex('curtain');
    M.atriumGlass = new THREE.MeshStandardMaterial({ map: ct.map, color: '#d8ecf4', transparent: true, opacity: 0.32, roughness: 0.04, metalness: 0.25, depthWrite: false, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0 });
    nightMat(M.atriumGlass, 0, 0.12);
    M.atriumWall = weatherize(ctx, nightMat(new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.8, emissive: new THREE.Color('#ffe2b5') }), 0.05, 0.75), { snow: 0 });
    const chordIn = (s) => arc.map(([x, z]) => [x, FZ + (z - FZ) * s]);
    const floorPoly = orientOut(chordIn(0.97));
    add('paving', capGeo(floorPoly, 0.04, true));
    b.box('atriumWall', (AX0 + AX1) / 2, AH / 2, FZ + 0.03, AX1 - AX0, AH, 0.06);
    for (const y of [5.6, 10.6, 15.4]) for (const x of [-12, -6, 0, 6, 11]) b.add('curtainLit', xform(new THREE.PlaneGeometry(4.2, 2.8), x, y + 1.4, FZ + 0.08));
    for (const y of [5.0, 10.0, 15.0]) {
      const S = orientOut(chordIn(0.42));
      add('white', wallsGeo(S, y - 0.35, y)); add('white', capGeo(S, y, true)); add('white', capGeo(S, y - 0.35, false));
      const edge = chordIn(0.42);
      for (let i = 0; i < edge.length - 1; i += 2) {
        const [x0, z0] = edge[i], [x1, z1] = edge[Math.min(edge.length - 1, i + 2)];
        b.add('atriumGlass', xform(new THREE.PlaneGeometry(Math.hypot(x1 - x0, z1 - z0), 1.0), (x0 + x1) / 2, y + 0.5, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0)));
        b.box('lamp', (x0 + x1) / 2, y - 0.38, (z0 + z1) / 2 - 0.3, 0.6, 0.04, 0.3);
      }
      add('metal', slabAlong(edge, 0.05, y + 1.0, y + 1.06));
    }
    // suspended Apollo CSM model (tilted), on three cables
    const mx = -1.5, my = 12.6, mz = FZ + 4.1;
    const cm = new THREE.Matrix4().compose(new THREE.Vector3(mx, my, mz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.4, Math.PI / 2 - 0.25, 'YXZ')), new THREE.Vector3(1, 1, 1));
    b.add('silver', xform(new THREE.ConeGeometry(1.25, 1.5, 20, 1), 0, 2.75, 0), cm); // command module
    b.add('metalDark', xform(new THREE.CylinderGeometry(1.27, 1.27, 0.12, 20), 0, 2.0, 0), cm); // heat shield
    b.add('white', xform(new THREE.CylinderGeometry(1.25, 1.25, 3.2, 20), 0, 0.3, 0), cm); // service module
    b.add('gold', xform(new THREE.CylinderGeometry(1.27, 1.27, 0.25, 20), 0, 1.4, 0), cm);
    b.add('metalDark', xform(new THREE.CylinderGeometry(0.35, 0.8, 1.4, 14, 1, true), 0, -2.0, 0), cm); // SPS engine bell
    for (let k = 0; k < 4; k++) b.add('metal', xform(boxGeo(0.25, 0.25, 0.25), Math.cos(k * Math.PI / 2) * 1.3, 1.0, Math.sin(k * Math.PI / 2) * 1.3), cm); // RCS quads
    for (const [dx, dz] of [[-1.6, 0], [1.4, 0.6], [1.0, -0.8]]) b.add('metalDark', xform(cylGeo(0.012, 0.012, AH - my, 4), mx + dx, my + 0.6, mz + dz));
  }
  // curved cantilevered silver entrance canopy following the glass, lettering on its fascia
  const CD = 4.6, CA = arc.slice(5, 20);
  add('silver', slabAlong(CA, CD, 4.4, 4.75));
  const CO = CA.map((p, i) => { const pa = CA[Math.max(0, i - 1)], pb = CA[Math.min(CA.length - 1, i + 1)]; const dx = pb[0] - pa[0], dz = pb[1] - pa[1], l = Math.hypot(dx, dz); return [p[0] - (dz / l) * CD, p[1] + (dx / l) * CD]; });
  const CZ0 = CO[7][1] - CD, CW = 13;
  for (const i of [1, CO.length - 2]) b.cyl('metal', CO[i][0] - (CO[i][0] > 0 ? 0.5 : -0.5) * 0, 0, CO[i][1] - 0.5, 0.11, 0.11, 4.4, 10);
  const fasc = textTex('armstrongFascia', 'NEIL ARMSTRONG HALL OF ENGINEERING', { w: 2048, h: 96, font: 'bold 64px Helvetica, Arial, sans-serif', color: '#1d1d1d', bg: '#d4d8db', spacing: 10 });
  M.armstrongFascia = new THREE.MeshStandardMaterial({ map: fasc, roughness: 0.4, metalness: 0.5 });
  b.add('armstrongFascia', stripAlong(CO, 4.42, 4.73, 0.015));
  for (let i = 1; i < CO.length - 1; i += 2) b.box('lamp', (CA[i][0] + CO[i][0]) / 2, 4.37, (CA[i][1] + CO[i][1]) / 2, 0.45, 0.05, 0.45);
  void CW;
  // rooftop mechanical penthouses
  b.box('metal', -20, H + 1.4, -8, 16, 2.8, 8); b.box('metalDark', 25, H + 1.0, -10, 10, 2.0, 6); b.box('metal', 55, H + 0.9, 0, 6, 1.8, 6);

  // ---- entry court paving
  const court = [[FXa + 0.5, FZ + 0.05], [FXb - 0.5, FZ + 0.05], [FXb + 15, FZ + 18.2], [FXb + 2, FZ + 29], [8, FZ + 37], [-10, FZ + 37], [FXa + 2, FZ + 27], [FXa - 3.2, FZ + 25], [FXa + 5, FZ + 12.6], [FXa + 8.3, FZ + 9.7]];
  add('paving', capGeo(court.map(([x, z]) => [x, z]), 0.035, true));
  // seat-wall ring around the statue (open to the south for the footprint trail)
  const SX = -1, SZ = 30.5, RR = 6.5;
  for (let i = 0; i < 28; i++) {
    const t = (i / 28) * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) < 0.45) continue; // gap facing +z
    const x = SX + Math.sin(t) * RR, z = SZ + Math.cos(t) * RR;
    b.box('limeSmooth', x, 0.24, z, 1.48, 0.48, 0.5, t);
  }
  add('granite', capGeo([...Array(32)].map((_, i) => { const t = -(i / 32) * Math.PI * 2; return [SX + Math.sin(t) * (RR - 0.3), SZ + Math.cos(t) * (RR - 0.3)]; }), 0.05, true));

  // ---- the statue: plinth, limestone block, bronze figure, books
  b.box('granite', SX, 0.16, SZ, 3.2, 0.32, 2.4);
  b.box('lime', SX, 0.32 + 0.31, SZ, 2.1, 0.62, 0.9);
  // weathered bronze: brown base, verdigris runs, hand-polished highlights
  const pat = customTex('armstrongPatina', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#6b4a2a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '84,56,30' : '120,86,48'},${0.25 * r()})`; g.beginPath(); g.arc(r() * w, r() * h, 4 + r() * 22, 0, Math.PI * 2); g.fill(); }
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(78,128,108,${0.18 + 0.3 * r()})`; const x = r() * w; g.fillRect(x, r() * h, 1.5 + r() * 4, 10 + r() * 60); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(214,170,110,${0.25 * r()})`; g.beginPath(); g.arc(r() * w, r() * h, 3 + r() * 9, 0, Math.PI * 2); g.fill(); }
  }, { size: [0.6, 0.6] });
  M.bronzePatina = weatherize(ctx, new THREE.MeshStandardMaterial({ map: pat, roughness: 0.48, metalness: 0.78 }));
  // bronze name plaque on the front of the block
  const ntex = customTex('armstrongName', 512, 96, (g, w, h) => {
    g.fillStyle = '#5e4124'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9a25e'; g.lineWidth = 5; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#e6c88a'; g.font = 'bold 38px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NEIL ARMSTRONG · 1930–2012', w / 2, h / 2 + 2);
  }, { clamp: true });
  M.armstrongName = weatherize(ctx, new THREE.MeshStandardMaterial({ map: ntex, roughness: 0.35, metalness: 0.8 }));
  b.add('armstrongName', xform(new THREE.PlaneGeometry(1.3, 0.24), SX, 0.62, SZ + 0.452));
  b.box('bronze', SX, 0.62, SZ + 0.44, 1.36, 0.3, 0.02);
  const sm = new THREE.Matrix4().compose(new THREE.Vector3(SX - 0.25, 0.94, SZ + 0.05), new THREE.Quaternion(), new THREE.Vector3(1.12, 1.12, 1.12));
  for (const g of statueGeos()) b.add('bronzePatina', g, sm);
  // books stacked beside him
  const bk = [[0.3, 0.06, 0.23, 0.02], [0.28, 0.05, 0.21, -0.12], [0.25, 0.065, 0.19, 0.25]];
  let by = 0.94;
  for (const [w, h, d, r] of bk) { b.add('bronzePatina', xform(boxGeo(w, h, d), SX + 0.42, by + h / 2, SZ + 0.1, r)); by += h; }
  // moon-rock style plaque near the trail
  {
    const rock = new THREE.IcosahedronGeometry(0.6, 1); const p = rock.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.18 * Math.sin(x * 9.1 + y * 4.3) * Math.cos(z * 7.7 - x * 3.1); p.setXYZ(i, x * k, y * k * 0.72, z * k); }
    rock.computeVertexNormals();
    M.moonRock = M.moonRock || weatherize(ctx, new THREE.MeshStandardMaterial({ color: '#57534e', roughness: 0.95, flatShading: true }));
    b.add('moonRock', xform(rock, SX + 3.3, 0.38, SZ + 2.9));
    const ptex = customTex('armstrongPlaque', 512, 320, (g, w, h) => {
      g.fillStyle = '#6b4b28'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9a25e'; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#e2c27e'; g.textAlign = 'center'; g.font = 'bold 40px Georgia, serif'; g.fillText('NEIL A. ARMSTRONG', w / 2, 80);
      g.font = '26px Georgia, serif'; g.fillText('B.S. Aeronautical Engineering, Purdue 1955', w / 2, 130);
      g.fillText('First person to walk on the Moon', w / 2, 175); g.fillText('July 20, 1969', w / 2, 215);
      g.font = 'italic 22px Georgia, serif'; g.fillText('"One small step for a man..."', w / 2, 262);
    });
    M.armstrongPlaque = new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.35, metalness: 0.8 });
    const pm = new THREE.Matrix4().compose(new THREE.Vector3(SX + 3.3, 0.78, SZ + 3.05), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.75, 0.35, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    b.add('armstrongPlaque', new THREE.PlaneGeometry(0.62, 0.39), pm);
    b.add('bronze', xform(boxGeo(0.66, 0.43, 0.03), 0, 0, -0.02), pm);
  }

  b.build(group, M, { noCast: ['atriumGlass', 'atriumWall', 'curtainLit', 'curtainDim', 'lamp', 'paving', 'armstrongName', 'armstrongFascia', 'armstrongPlaque'] });

  // ---- 20 lunar boot prints (InstancedMesh), alternating feet, leading north to the statue
  const bootMat = new THREE.MeshStandardMaterial({ map: bootTexture(), transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const bootGeo = new THREE.PlaneGeometry(0.17, 0.34); bootGeo.rotateX(-Math.PI / 2);
  const boots = new THREE.InstancedMesh(bootGeo, bootMat, 20); boots.name = 'armstrongFootprints'; boots.receiveShadow = true;
  const dm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < 20; i++) {
    const z = SZ + 1.5 + (19 - i) * 0.72, side = i % 2 ? 1 : -1, x = SX + side * 0.17 + Math.sin(i * 0.4) * 0.12;
    q.setFromEuler(e.set(0, side * 0.08 + Math.PI, 0)); dm.compose(new THREE.Vector3(x, 0.045, z), q, new THREE.Vector3(1, 1, 1));
    boots.setMatrixAt(i, dm);
  }
  boots.instanceMatrix.needsUpdate = true; group.add(boots);
  group.updateMatrixWorld(true);

  // ---- colliders & labels
  ctx.collide.addPolygon(lm.p, 0, H);
  ctx.collide.addPolygon(toWorld([...arc, [AX1, FZ - 1], [AX0, FZ - 1]], ox, oz, a), 0, AH);
  const W = (x, z) => toWorld([[x, z]], ox, oz, a);
  { const [x, z] = W(SX, SZ); ctx.collide.addBox(x, z, 2.2, 1.0, -a, 0, 0.94); ctx.collide.addCircle(x, z, 0.45, 0.9, 2.0); label(ctx, 'Neil Armstrong Statue', x, z, 14); }
  { const [x, z] = W(SX + 3.3, SZ + 2.9); ctx.collide.addCircle(x, z, 0.55, 0, 0.8); }
  for (const i of [1, CO.length - 2]) { const [x, z] = W(CO[i][0], CO[i][1] - 0.5); ctx.collide.addCircle(x, z, 0.2, 0, 4.4); }
  void CZ0;
  label(ctx, 'Neil Armstrong Hall of Engineering', lm.x, lm.z, 90);
  return { group, update() { updateNight(ctx); } };
}
