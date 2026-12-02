// Neil Armstrong Hall of Engineering (2007), matched to Commons photos: red brick bars with thin limestone bands,
// tall paired-storey windows and a recessed top-floor ribbon of glazing under a deep white metal overhang; at the
// NE corner on Stadium Ave a full-height glass atrium (lit interior, suspended capsule) crowned by the huge rust-
// red folded metal prow; a flat glass curtain wall with sun-shade blades and red coping on the south court. In
// front of the NE entrance: the bronze statue of a young Neil Armstrong seated on a limestone block, a trail of
// 20 lunar-boot prints leading to it, a name plaque and a moon-rock style plaque.
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, edgesOf, wallsGeo, capGeo, bandGeos, parapetGeos,
  facadeWindows, frameM, boxGeo, cylGeo, xform, customTex, updateNight, label, polyFace, rng,
  weatherize, nightMat, windowTex, offsetPoly, ringGeo, beamGeo, lodify,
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
  const a = (lm.a ?? -3.112) + Math.PI; // local +x = east, +z = south
  const ox = lm.x, oz = lm.z;
  const group = new THREE.Group(); group.name = 'Neil Armstrong Hall of Engineering';
  group.position.set(ox, 0, oz); group.rotation.y = -a;
  const P = orientOut(cleanPoly(toLocal(lm.p, ox, oz, a)));
  const b = new Bucket(); const rnd = rng(1969);
  const add = (k, gs) => b.add(k, gs);
  const HB = 12.2, HG = 15.6, H = 16.6; // brick top, ribbon-glazing top, roof

  // ---- key edges: the NE diagonal (glass atrium under the prow, Stadium Ave entrance) and the south court front
  const E = edgesOf(P);
  const ne = E.filter((e) => e.n[0] > 0.4 && e.n[1] < -0.4).sort((p, q) => q.len - p.len)[0];
  const front = E.filter((e) => e.n[1] > 0.95 && e.len > 40).sort((p, q) => q.len - p.len)[0];
  const isNE = (e) => ne && Math.abs(e.mid[0] - ne.mid[0]) < 0.01 && Math.abs(e.mid[1] - ne.mid[1]) < 0.01;
  const FZ = front ? front.mid[1] : 10.6;
  const GX0 = -17, GX1 = 15; // south glass curtain wall span on the court front
  const inSouthGlass = (x, z) => Math.abs(z - FZ) < 0.6 && x > GX0 - 0.5 && x < GX1 + 0.5;

  // ---- main mass (photos): modern red brick with thin limestone bands, tall paired-storey windows, a recessed
  //      continuous ribbon of glazing on the top floor under a deep white metal overhang
  for (const e of E) if (!isNE(e)) add('brickModern', wallsGeo([e.a, e.b], 0, HB, false));
  add('lime', bandGeos(P, 0.06, 0, 0.9));
  add('limeSmooth', bandGeos(P, 0.05, 6.1, 6.35));
  add('limeSmooth', bandGeos(P, 0.08, HB - 0.35, HB));
  const PI = offsetPoly(P, -0.7);
  { const g = wallsGeo(PI, HB, HG); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.6, (uv.getY(i) - HB) / (HG - HB)); add('curtainLit', g); }
  add('limeSmooth', ringGeo(PI, P, HB, true));
  add('white', bandGeos(P, 1.6, HG, H)); add('white', ringGeo(offsetPoly(P, -0.05), offsetPoly(P, 1.6), HG, false));
  add('roofFlat', capGeo(P, H - 0.02, true));
  facadeWindows(b, P, {
    seed: 7, bay: 4.2, margin: 2.0, minLen: 5, glass: 'curtain', trim: 'limeSmooth', litRatio: 0.8,
    skip: (e) => isNE(e), skipAt: (x, z) => inSouthGlass(x, z),
    floors: [{ y: 1.4, h: 9.4, w: 1.25, lintel: 'none', surround: 0.12, depth: 0.25, mullions: 0 }],
  });
  b.box('metal', -20, H + 1.2, -8, 14, 2.4, 7); b.box('metalDark', 25, H + 0.9, -10, 9, 1.8, 5);

  // ---- south court: flat glass curtain wall with horizontal sun-shade blades and a red sloped coping
  {
    const w = GX1 - GX0, cx = (GX0 + GX1) / 2, gz = FZ + 0.4, gh = H + 1.6;
    const g = new THREE.PlaneGeometry(w, gh); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 3.0, uv.getY(i) * gh / 4.6);
    b.add('curtainLit', xform(g, cx, gh / 2, gz));
    for (let x = GX0; x <= GX1 + 0.01; x += 1.6) b.box('metal', x, gh / 2, gz + 0.08, 0.1, gh, 0.16);
    for (let y = 6; y < gh - 1; y += 1.8) b.box('silver', cx, y, gz + 0.55, w, 0.06, 0.7);
    b.add('rustPanel', polyFace([[GX0 - 0.4, gh + 0.9, gz - 6], [GX1 + 0.4, gh - 0.2, gz - 6], [GX1 + 0.4, gh - 0.2, gz + 1.4], [GX0 - 0.4, gh + 0.9, gz + 1.4]], [0, 1, 0]));
    b.box('rustPanel', cx, gh - 0.1, gz + 1.4, w + 0.8, 0.5, 0.12);
    b.box('limeSmooth', cx, (H + gh) / 2, gz - 3, w, gh - H + 0.6, 6);
    b.add('storefrontLit', xform(new THREE.PlaneGeometry(6, 3.0), cx, 1.5, gz + 0.3));
    b.box('silver', cx, 3.3, gz + 1.5, 8.5, 0.3, 2.6);
  }

  // ---- NE corner: full-height glass atrium (Stadium Ave entrance) with visible lit interior + the red prow
  let SM = null, statueWorld = null, nem = null;
  if (ne) {
    const n3 = [ne.n[0], 0, ne.n[1]]; const mid = ne.mid; const L = ne.len;
    nem = frameM(mid[0], 0, mid[1], ne.n[0], ne.n[1]); const T = (x, y, z) => nem.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    const ct = windowTex('curtain');
    M.atriumGlass = M.atriumGlass || nightMat(new THREE.MeshStandardMaterial({ map: ct.map, color: '#d8ecf4', transparent: true, opacity: 0.34, roughness: 0.04, metalness: 0.25, depthWrite: false, emissive: new THREE.Color('#ffd9a0') }), 0, 0.12);
    M.atriumWall = M.atriumWall || weatherize(ctx, nightMat(new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.8, emissive: new THREE.Color('#ffe2b5') }), 0.05, 0.75), { snow: 0 });
    const AH = H + 2.2, D = 11; // atrium height, depth of the lit interior wedge
    { const g = new THREE.PlaneGeometry(L, AH); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / 3.0, uv.getY(i) * AH / 4.6); b.add('atriumGlass', g, T(0, AH / 2, 0.02)); }
    for (let x = -L / 2; x <= L / 2 + 0.01; x += 1.5) b.add('metal', boxGeo(0.1, AH, 0.2), T(x, AH / 2, 0.1));
    for (const y of [0.15, 5.4, 10.6, 15.6, AH - 0.2]) b.add('metal', boxGeo(L, 0.18, 0.22), T(0, y, 0.1));
    for (const sx of [-1, 1]) b.add('limeSmooth', boxGeo(1.0, AH + 0.4, 1.2), T(sx * (L / 2 + 0.4), (AH + 0.4) / 2, -0.3));
    // interior wedge: lit back walls, floors with glass rails and downlights, suspended capsule model
    const A = [-L / 2, 0], B = [L / 2, 0], I = [0, -D];
    for (const [p, q] of [[A, I], [I, B]]) b.add('atriumWall', polyFace([[p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], AH, q[1]], [p[0], AH, p[1]]].map(([x, y, z]) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(nem); return [v.x, v.y, v.z]; }), (() => { const v = new THREE.Vector3((p[1] + q[1]) / 2 * 0 + 0, 0, 1).transformDirection(nem); return [v.x, v.y, v.z]; })()));
    const tri = (y, s, key) => b.add(key, polyFace([[A[0] * s, y, -D * (1 - s)], [B[0] * s, y, -D * (1 - s)], [0, y, -D]].map(([x, yy, z]) => { const v = new THREE.Vector3(x, yy, z).applyMatrix4(nem); return [v.x, v.y, v.z]; }), [0, 1, 0]));
    tri(0.05, 1, 'paving'); tri(AH - 0.1, 1, 'white');
    for (const y of [5.4, 10.6]) { tri(y, 0.55, 'white'); b.add('atriumGlass', new THREE.PlaneGeometry(L * 0.55, 1.0), T(0, y + 0.5, -D * 0.45)); b.add('lamp', boxGeo(L * 0.5, 0.05, 0.25), T(0, y - 0.05, -D * 0.45 + 0.2)); }
    const cm = T(0, 11.8, -4.0).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, 0.5, Math.PI / 2 - 0.3)));
    b.add('silver', xform(new THREE.ConeGeometry(1.2, 1.45, 18, 1), 0, 2.7, 0), cm);
    b.add('metalDark', xform(new THREE.CylinderGeometry(1.22, 1.22, 0.12, 18), 0, 1.95, 0), cm);
    b.add('white', xform(new THREE.CylinderGeometry(1.2, 1.2, 3.1, 18), 0, 0.3, 0), cm);
    b.add('metalDark', xform(new THREE.CylinderGeometry(0.33, 0.78, 1.3, 12, 1, true), 0, -1.9, 0), cm);
    for (const dx of [-1.5, 1.4]) b.add('metalDark', xform(cylGeo(0.012, 0.012, AH - 12.4, 4), dx, 12.4, -4.0), nem);
    // entrance doors + slim canopy at the foot of the glass
    b.add('storefrontLit', new THREE.PlaneGeometry(7.0, 3.0), T(0, 1.5, 0.12));
    b.add('silver', boxGeo(9.0, 0.3, 2.4), T(0, 3.35, 1.2));
    // the prow: a huge rust-red folded metal blade rising from the roof over the atrium to a point
    const W = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(nem); return [v.x, v.y, v.z]; };
    const tip = W(0, 38.5, 13.5), root = W(0, H + 0.6, -24), bl = W(-L / 2 - 1.5, H + 0.4, -3), br = W(L / 2 + 1.5, H + 0.4, -3), vtx = W(0, H + 6.5, 1.5);
    add('rustPanel', polyFace([root, bl, tip], [0, 1, 0])); add('rustPanel', polyFace([root, tip, br], [0, 1, 0]));
    add('rustPanel', polyFace([bl, vtx, tip], [0, -1, 0])); add('rustPanel', polyFace([vtx, br, tip], [0, -1, 0])); // folded underside (the V seen through the opening)
    b.add('rustPanel', beamGeo(W(0, H + 0.5, -1.5), W(0, 26, 6.5), 0.6, 0.6)); // strut
    // lettering on the brick beside the atrium
    const lt = customTex('armstrongLetters', 1024, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#d9dde0'; g.font = 'bold 44px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '4px'; } catch { /* */ } g.fillText('NEIL ARMSTRONG HALL OF ENGINEERING', w / 2, h / 2); }, { clamp: true });
    M.armstrongLetters = M.armstrongLetters || new THREE.MeshStandardMaterial({ map: lt, transparent: true, alphaTest: 0.4, roughness: 0.3, metalness: 0.8 });
    const side = E.filter((e) => !isNE(e) && e.len > 12).map((e) => ({ e, d: Math.hypot(e.a[0] - ne.b[0], e.a[1] - ne.b[1]) })).sort((p, q) => p.d - q.d)[0];
    if (side) { const e = side.e; const m = frameM(e.a[0] + e.d[0] * 9, 0, e.a[1] + e.d[1] * 9, e.n[0], e.n[1]); b.add('armstrongLetters', new THREE.PlaneGeometry(13, 0.8), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 4.0, 0.05))); }
    // plaza in front of the corner + statue frame (seated figure faces out toward Stadium Ave)
    add('paving', capGeo(orientOut([W(-L / 2 - 4, 0, 0), W(L / 2 + 4, 0, 0), W(L / 2 + 12, 0, 18), W(-L / 2 - 12, 0, 18)].map((v) => [v[0], v[2]])), 0.035, true));
    SM = nem.clone().multiply(new THREE.Matrix4().makeTranslation(-L / 2 + 5.5, 0, 4.2));
    statueWorld = new THREE.Vector3(0, 0, 0).applyMatrix4(SM);
    void n3;
  }

  // ---- the statue on its limestone block, books, patina, name plaque, moon-rock plaque, boot-print trail
  if (SM) {
    const S = (g, key) => b.add(key, g, SM);
    S(xform(boxGeo(3.6, 0.3, 2.6), 0, 0.15, 0), 'granite');
    S(xform(boxGeo(2.6, 0.95, 1.2), 0, 0.3 + 0.475, 0), 'lime');
    const pat = customTex('armstrongPatina', 256, 256, (g, w, h, r) => {
      g.fillStyle = '#6b4a2a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '84,56,30' : '120,86,48'},${0.25 * r()})`; g.beginPath(); g.arc(r() * w, r() * h, 4 + r() * 22, 0, Math.PI * 2); g.fill(); }
      for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(78,128,108,${0.18 + 0.3 * r()})`; g.fillRect(r() * w, r() * h, 1.5 + r() * 4, 10 + r() * 60); }
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(214,170,110,${0.25 * r()})`; g.beginPath(); g.arc(r() * w, r() * h, 3 + r() * 9, 0, Math.PI * 2); g.fill(); }
    }, { size: [0.6, 0.6] });
    M.bronzePatina = M.bronzePatina || weatherize(ctx, new THREE.MeshStandardMaterial({ map: pat, roughness: 0.48, metalness: 0.78 }));
    const fig = SM.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(-0.35, 1.25, 0.1), new THREE.Quaternion(), new THREE.Vector3(1.15, 1.15, 1.15)));
    for (const g of statueGeos()) b.add('bronzePatina', g, fig);
    let by = 1.25; for (const [w, h, d, r] of [[0.3, 0.06, 0.23, 0.02], [0.28, 0.05, 0.21, -0.12], [0.25, 0.065, 0.19, 0.25]]) { S(xform(boxGeo(w, h, d), 0.45, by + h / 2, 0.15, r), 'bronzePatina'); by += h; }
    const ntex = customTex('armstrongName', 512, 96, (g, w, h) => {
      g.fillStyle = '#5e4124'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9a25e'; g.lineWidth = 5; g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = '#e6c88a'; g.font = 'bold 38px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NEIL ARMSTRONG · 1930–2012', w / 2, h / 2 + 2);
    }, { clamp: true });
    M.armstrongName = M.armstrongName || weatherize(ctx, new THREE.MeshStandardMaterial({ map: ntex, roughness: 0.35, metalness: 0.8 }));
    S(xform(new THREE.PlaneGeometry(1.3, 0.24), 0, 0.8, 0.605), 'armstrongName');
    const rock = new THREE.IcosahedronGeometry(0.6, 1); const p = rock.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.18 * Math.sin(x * 9.1 + y * 4.3) * Math.cos(z * 7.7 - x * 3.1); p.setXYZ(i, x * k, y * k * 0.72, z * k); }
    rock.computeVertexNormals();
    M.moonRock = M.moonRock || weatherize(ctx, new THREE.MeshStandardMaterial({ color: '#57534e', roughness: 0.95, flatShading: true }));
    S(xform(rock, 3.4, 0.38, 2.6), 'moonRock');
    const ptex = customTex('armstrongPlaque', 512, 320, (g, w, h) => {
      g.fillStyle = '#6b4b28'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9a25e'; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#e2c27e'; g.textAlign = 'center'; g.font = 'bold 40px Georgia, serif'; g.fillText('NEIL A. ARMSTRONG', w / 2, 80);
      g.font = '26px Georgia, serif'; g.fillText('B.S. Aeronautical Engineering, Purdue 1955', w / 2, 130);
      g.fillText('First person to walk on the Moon', w / 2, 175); g.fillText('July 20, 1969', w / 2, 215);
      g.font = 'italic 22px Georgia, serif'; g.fillText('"One small step for a man..."', w / 2, 262);
    });
    M.armstrongPlaque = M.armstrongPlaque || new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.35, metalness: 0.8 });
    const pm = SM.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(3.4, 0.78, 2.75), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.75, 0.35, 0, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    b.add('armstrongPlaque', new THREE.PlaneGeometry(0.62, 0.39), pm);
  }

  const meshes = b.build(group, M, { noCast: ['atriumGlass', 'atriumWall', 'curtainLit', 'curtainDim', 'lamp', 'paving', 'armstrongLetters', 'armstrongPlaque', 'armstrongName', 'storefrontLit'] });

  // ---- 20 lunar boot prints (InstancedMesh) leading from the plaza to the statue
  if (SM) {
    const bootMat = new THREE.MeshStandardMaterial({ map: bootTexture(), transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const bootGeo = new THREE.PlaneGeometry(0.17, 0.34); bootGeo.rotateX(-Math.PI / 2);
    const boots = new THREE.InstancedMesh(bootGeo, bootMat, 20); boots.name = 'armstrongFootprints'; boots.receiveShadow = true;
    const dm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < 20; i++) {
      const z = 1.6 + (19 - i) * 0.72, side = i % 2 ? 1 : -1, x = side * 0.17 + Math.sin(i * 0.4) * 0.12;
      q.setFromEuler(e.set(0, side * 0.08 + Math.PI, 0)); dm.compose(new THREE.Vector3(x, 0.045, z), q, new THREE.Vector3(1, 1, 1));
      boots.setMatrixAt(i, SM.clone().multiply(dm));
    }
    boots.instanceMatrix.needsUpdate = true; group.add(boots);
  }
  lodify(group, meshes, ['brickModern', 'curtainLit', 'white', 'roofFlat', 'rustPanel', 'atriumGlass'], { dist: 240 });
  group.updateMatrixWorld(true);

  // ---- colliders & labels
  ctx.collide.addPolygon(lm.p, 0, H);
  const W2 = (x, z) => toWorld([[x, z]], ox, oz, a);
  if (statueWorld) {
    const [x, z] = W2(statueWorld.x, statueWorld.z);
    ctx.collide.addBox(x, z, 2.6, 1.2, -a + Math.atan2(ne.n[0], ne.n[1]), 0, 1.25); ctx.collide.addCircle(x, z, 0.45, 1.2, 2.3);
    label(ctx, 'Neil Armstrong Statue', x, z, 14);
  }
  label(ctx, 'Neil Armstrong Hall of Engineering', lm.x, lm.z, 90);
  void rnd;
  return { group, update() { updateNight(ctx); } };
}
