// Low-wing single-engine trainer in the style of Purdue Aviation's Cirrus SR20 fleet: white airframe with a black
// and old-gold cheat line, Motion P on the tail, tail number on the fuselage, 3-blade prop, fixed tricycle gear with
// wheel pants, tinted canopy. ~7.9 m long, 11.7 m span, 2.7 m tall.
//
//   const pl = createPlaneModel({ tail: 'N522PU', scheme: 'purdue' | 'white' | 'red' | 'blue', detail: true });
//   pl.group     origin = point on the ground under the main wheels; nose points local -z; up +y
//   pl.prop      spin it: pl.setProp(rpm01, dt)
//   pl.pilot     a seated pilot silhouette (visible by default; hide for first person)
//   pl.lights    { nav, strobe } meshes; pl.update(dt, t) blinks strobes
//   pl.dims      { length, span, height, gearY (cg height above ground), noseZ, tailZ, wingZ }
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TEX = new Map();
function tailTex(tail, scheme) {
  const k = tail + ':' + scheme;
  if (TEX.has(k)) return TEX.get(k);
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 512, 256);
    g.fillStyle = scheme === 'purdue' ? '#111' : '#333';
    g.font = 'bold 120px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(tail, 256, 128, 490);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  TEX.set(k, t); return t;
}
function motionPTex() {
  if (TEX.has('P')) return TEX.get('P');
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 256, 256);
    g.save(); g.translate(128, 128); g.transform(1, 0, -0.25, 1, 0, 0);
    g.fillStyle = '#cfb991'; g.strokeStyle = '#111'; g.lineWidth = 10;
    const P = () => { g.beginPath(); g.moveTo(-50, 90); g.lineTo(-50, -90); g.lineTo(20, -90); g.arc(20, -40, 50, -Math.PI / 2, Math.PI / 2); g.lineTo(-10, 10); g.lineTo(-10, 90); g.closePath(); };
    P(); g.stroke(); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(16, -40, 18, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 3; i++) g.fillRect(-110, -60 + i * 34, 48 - i * 8, 14);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  TEX.set('P', t); return t;
}

// prop blur: three smeared blade sweeps (dark, fading behind each blade) + the yellow tips blurred into a ring
function discTex() {
  if (TEX.has('disc')) return TEX.get('disc');
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  if (g) {
    const img = g.createImageData(N, N), d = img.data;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N * 2 - 1, dy = (y + 0.5) / N * 2 - 1, r = Math.hypot(dx, dy), i = (y * N + x) * 4;
      if (r > 1) { d[i + 3] = 0; continue; }
      const a = Math.atan2(dy, dx), ph = ((a / (Math.PI * 2 / 3)) % 1 + 1) % 1;   // 0..1 between blades
      const sweep = Math.pow(1 - ph, 3);                                           // dense at the blade, fading behind
      const hub = Math.min(1, Math.max(0, (r - 0.18) / 0.1));
      const tip = Math.exp(-Math.pow((r - 0.93) / 0.045, 2));
      let al = hub * (0.25 + 0.75 * sweep) * (0.55 + 0.45 * r) * (r > 0.985 ? 0.4 : 1);
      let R = 26, G = 26, B = 28;
      if (tip > 0.05) { const k = tip * (0.6 + 0.4 * sweep); R = R + (232 - R) * k; G = G + (195 - G) * k; B = B + (58 - B) * k; al = Math.max(al, k * 0.9); }
      d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = Math.round(Math.min(1, al) * 255);
    }
    g.putImageData(img, 0, 0);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  TEX.set('disc', t); return t;
}

const SCHEMES = {
  purdue: { body: '#f4f3ef', stripeA: '#111111', stripeB: '#c8a95a', spinner: '#c8a95a' },
  white: { body: '#f2f2f0', stripeA: '#2b4f8a', stripeB: '#9aa7b8', spinner: '#e8e8e8' },
  red: { body: '#f0efeb', stripeA: '#9c1c22', stripeB: '#3a3a3a', spinner: '#9c1c22' },
  blue: { body: '#eef1f4', stripeA: '#1d3f73', stripeB: '#d2a52a', spinner: '#1d3f73' },
};

// shared materials per scheme (many parked / AI planes reuse them)
const MATS = new Map();
function mats(scheme) {
  if (MATS.has(scheme)) return MATS.get(scheme);
  const S = SCHEMES[scheme] || SCHEMES.purdue;
  const M = {
    body: new THREE.MeshStandardMaterial({ color: S.body, roughness: 0.32, metalness: 0.1 }),
    stripeA: new THREE.MeshStandardMaterial({ color: S.stripeA, roughness: 0.35, metalness: 0.1 }),
    stripeB: new THREE.MeshStandardMaterial({ color: S.stripeB, roughness: 0.35, metalness: 0.35 }),
    glass: new THREE.MeshStandardMaterial({ color: '#1b2430', roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.72 }),
    dark: new THREE.MeshStandardMaterial({ color: '#1a1a1c', roughness: 0.6, metalness: 0.3 }),
    tyre: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 }),
    metal: new THREE.MeshStandardMaterial({ color: '#9aa0a6', roughness: 0.35, metalness: 0.8 }),
    spinner: new THREE.MeshStandardMaterial({ color: S.spinner, roughness: 0.25, metalness: 0.6 }),
    prop: new THREE.MeshStandardMaterial({ color: '#202022', roughness: 0.5, metalness: 0.2 }),
    propTip: new THREE.MeshStandardMaterial({ color: '#e8c33a', roughness: 0.5 }),
    pilot: new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.8 }),
    skin: new THREE.MeshStandardMaterial({ color: '#c99a7a', roughness: 0.8 }),
    navR: new THREE.MeshBasicMaterial({ color: '#ff2a1a' }),
    navG: new THREE.MeshBasicMaterial({ color: '#2aff6a' }),
    strobe: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 }),
    beacon: new THREE.MeshBasicMaterial({ color: '#ff3020', transparent: true, opacity: 0 }),
  };
  MATS.set(scheme, M); return M;
}

const GEO = new Map();
function geos() {
  if (GEO.size) return GEO;
  // fuselage: lathe along z (nose at -z). profile [z, radius]
  const prof = [[-3.95, 0.0], [-3.9, 0.2], [-3.75, 0.36], [-3.4, 0.5], [-2.8, 0.6], [-2.0, 0.66], [-1.0, 0.68], [0.0, 0.62], [1.0, 0.48], [2.0, 0.32], [3.0, 0.2], [3.85, 0.12], [3.95, 0.0]];
  const pts = prof.map(([z, r]) => new THREE.Vector2(r, z));
  const fus = new THREE.LatheGeometry(pts, 20);
  fus.rotateX(Math.PI / 2); // lathe axis y -> z
  // flatten the bottom slightly / deepen the cabin: scale y
  { const p = fus.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, y * (y > 0 ? 1.08 : 0.9)); } fus.computeVertexNormals(); }
  // rotateX(+90°) maps the profile's axis onto +z unchanged, so the nose (profile z = -3.95) points -z
  GEO.set('fus', fus);
  // cheat-line stripes: thin bands on the fuselage sides
  const stripe = (y, h) => { const g = new THREE.CylinderGeometry(0.705, 0.705, h, 20, 1, true, 0, Math.PI * 2); g.rotateX(Math.PI / 2); g.scale(1, 1, 5.2 / h); return g; };
  void stripe;
  // canopy: half ellipsoid over the cabin
  const can = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  can.scale(0.6, 0.55, 1.5); can.translate(0, 0.42, -1.3);
  GEO.set('canopy', can);
  // wing: tapered, slight dihedral, airfoil-ish box
  const wing = (side) => {
    const g = new THREE.BoxGeometry(5.6, 0.16, 1.55, 6, 1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), t = (x + 2.8) / 5.6;              // 0 root .. 1 tip
      const chord = 1.0 - 0.38 * t;
      p.setZ(i, p.getZ(i) * chord + 0.18 * t);                 // taper + sweep of the leading edge
      p.setY(i, p.getY(i) * (1 - 0.45 * t) + t * 0.32);        // thinner tip + dihedral
    }
    g.computeVertexNormals();
    g.translate(2.8 + 0.45, 0, 0);
    if (side < 0) g.scale(-1, 1, 1);
    return g;
  };
  const wR = wing(1), wL = wing(-1);
  // mirrored geometry flips winding: fix by swapping index order
  { const ix = wL.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } wL.computeVertexNormals(); }
  const wings = mergeGeometries([wR, wL]); wings.translate(0, -0.42, -0.55);
  GEO.set('wings', wings);
  // wingtip caps (stripe colour) + nav light pods
  const tips = mergeGeometries([new THREE.BoxGeometry(0.12, 0.1, 0.9).translate(6.05, -0.1, -0.4), new THREE.BoxGeometry(0.12, 0.1, 0.9).translate(-6.05, -0.1, -0.4)]);
  GEO.set('tips', tips);
  // horizontal stabiliser + elevator
  const hs = new THREE.BoxGeometry(3.9, 0.08, 0.85); { const p = hs.attributes.position; for (let i = 0; i < p.count; i++) { const t = Math.abs(p.getX(i)) / 1.95; p.setZ(i, p.getZ(i) * (1 - 0.35 * t) + 0.2 * t); } hs.computeVertexNormals(); }
  hs.translate(0, 0.12, 3.45); GEO.set('hstab', hs);
  // vertical fin (swept trapezoid) as a thin extrude
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(1.25, 0); fin.lineTo(1.1, 1.45); fin.lineTo(0.55, 1.45); fin.closePath();
  const fg = new THREE.ExtrudeGeometry(fin, { depth: 0.09, bevelEnabled: false });
  fg.rotateY(-Math.PI / 2); fg.translate(0.045, 0.15, 2.65);
  GEO.set('fin', fg);
  // tail decal planes (Motion P both sides)
  const pPlane = new THREE.PlaneGeometry(0.85, 0.85);
  GEO.set('pR', pPlane.clone().rotateY(Math.PI / 2).translate(0.06, 0.95, 3.45));
  GEO.set('pL', pPlane.clone().rotateY(-Math.PI / 2).translate(-0.06, 0.95, 3.45));
  // decals that hug the fuselage skin: x = R(z)·sqrt(1 - (y / (R·sy))²) + off, on side s (±1)
  const R = (z) => { for (let i = 1; i < prof.length; i++) if (z <= prof[i][0]) { const [z0, r0] = prof[i - 1], [z1, r1] = prof[i]; return r0 + (r1 - r0) * (z - z0) / (z1 - z0); } return 0; };
  const hug = (g, side, off) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i), r = Math.max(0.02, R(z)), sy = y > 0 ? 1.08 : 0.9; const q = Math.min(0.995, Math.abs(y) / (r * sy)); p.setX(i, side * (r * Math.sqrt(1 - q * q) + off)); }
    g.computeVertexNormals(); return g;
  };
  // tail number on the aft fuselage, both sides (plane faces +x after rotateY(+90°) / -x after -90°)
  const nPlane = new THREE.PlaneGeometry(1.45, 0.3, 16, 6);
  GEO.set('nR', hug(nPlane.clone().rotateY(Math.PI / 2).translate(0, 0.08, 1.35), 1, 0.012));
  GEO.set('nL', hug(nPlane.clone().rotateY(-Math.PI / 2).translate(0, 0.08, 1.35), -1, 0.012));
  // cheat line: black + old-gold bands running nose to tail, sweeping up slightly toward the tail
  const line = (y, h) => {
    const L = [];
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(6.9, h, 48, 2).rotateY(side * Math.PI / 2).translate(0, 0, -0.15);
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + y + Math.max(0, p.getZ(i)) * 0.05);
      L.push(hug(g, side, 0.008));
    }
    return mergeGeometries(L);
  };
  GEO.set('lineA', line(-0.2, 0.1));
  GEO.set('lineB', line(-0.09, 0.05));
  // cowling inlet + exhaust
  GEO.set('cowl', new THREE.TorusGeometry(0.3, 0.05, 6, 16).translate(0, -0.02, -3.92));
  // spinner + prop (3 blades) built around the origin of the prop group
  GEO.set('spinner', new THREE.ConeGeometry(0.2, 0.42, 14).rotateX(-Math.PI / 2).translate(0, 0, -0.18));
  const blade = new THREE.BoxGeometry(0.13, 0.95, 0.04); blade.translate(0, 0.55, 0);
  { const p = blade.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - (y - 0.1) * 0.45)); } blade.computeVertexNormals(); }
  const blades = []; for (let k = 0; k < 3; k++) blades.push(blade.clone().rotateZ((k * Math.PI * 2) / 3));
  GEO.set('blades', mergeGeometries(blades));
  const tip = new THREE.BoxGeometry(0.1, 0.1, 0.045).translate(0, 0.98, 0); const tipsP = []; for (let k = 0; k < 3; k++) tipsP.push(tip.clone().rotateZ((k * Math.PI * 2) / 3));
  GEO.set('propTips', mergeGeometries(tipsP));
  GEO.set('disc', new THREE.CircleGeometry(1.03, 28));
  // gear: struts, wheel pants, tyres
  const gearParts = [], pantParts = [], tyreParts = [];
  const wheel = (x, z, r, strutTop) => {
    gearParts.push(new THREE.CylinderGeometry(0.035, 0.045, strutTop - r, 6).translate(x * 0.7, (strutTop + r) / 2, z));
    pantParts.push(new THREE.SphereGeometry(1, 12, 8).scale(0.13, r * 1.15, r * 2.1).translate(x, r, z));
    tyreParts.push(new THREE.CylinderGeometry(r, r, 0.14, 14).rotateZ(Math.PI / 2).translate(x, r, z));
  };
  wheel(1.55, 0.05, 0.27, 1.05); wheel(-1.55, 0.05, 0.27, 1.05); wheel(0, -2.85, 0.22, 1.1);
  GEO.set('struts', mergeGeometries(gearParts)); GEO.set('pants', mergeGeometries(pantParts)); GEO.set('tyres', mergeGeometries(tyreParts));
  // pilot silhouette: head + shoulders in the left seat
  GEO.set('pilotBody', new THREE.BoxGeometry(0.42, 0.45, 0.3).translate(-0.24, 0.32, -1.15));
  GEO.set('pilotHead', new THREE.SphereGeometry(0.12, 10, 8).scale(1, 1.15, 1.05).translate(-0.24, 0.7, -1.15));
  GEO.set('headset', new THREE.TorusGeometry(0.125, 0.025, 6, 12, Math.PI).translate(-0.24, 0.74, -1.15));
  // antennas, step, pitot
  GEO.set('ant', mergeGeometries([new THREE.BoxGeometry(0.03, 0.28, 0.12).translate(0, 0.82, 0.4), new THREE.BoxGeometry(0.02, 0.18, 0.1).translate(0, -0.66, 0.6)]));
  // nav lights
  GEO.set('navR', new THREE.SphereGeometry(0.06, 8, 6).translate(-6.1, -0.08, -0.82));
  GEO.set('navG', new THREE.SphereGeometry(0.06, 8, 6).translate(6.1, -0.08, -0.82));
  GEO.set('strobes', mergeGeometries([new THREE.SphereGeometry(0.05, 6, 4).translate(-6.12, -0.06, -0.3), new THREE.SphereGeometry(0.05, 6, 4).translate(6.12, -0.06, -0.3), new THREE.SphereGeometry(0.05, 6, 4).translate(0, 1.62, 3.9)]));
  GEO.set('beacon', new THREE.SphereGeometry(0.06, 8, 6).translate(0, 0.86, 0.4));
  return GEO;
}

export function createPlaneModel(o = {}) {
  const scheme = o.scheme || 'purdue', M = mats(scheme), G = geos();
  const group = new THREE.Group(); group.name = 'plane';
  const body = new THREE.Group(); // airframe, origin at the cg; raised to gear height
  const GEAR_Y = 1.22; body.position.y = GEAR_Y;
  group.add(body);
  const add = (geo, mat, cast = true, parent = body) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  add(G.get('fus'), M.body);
  add(G.get('lineA'), M.stripeA, false); add(G.get('lineB'), M.stripeB, false);
  add(G.get('canopy'), M.glass, false);
  add(G.get('wings'), M.body);
  add(G.get('tips'), M.stripeA, false);
  add(G.get('hstab'), M.body);
  add(G.get('fin'), M.body);
  const pm = new THREE.MeshStandardMaterial({ map: motionPTex(), transparent: true, alphaTest: 0.3, roughness: 0.4 });
  add(G.get('pR'), pm, false); add(G.get('pL'), pm, false);
  const nm = new THREE.MeshStandardMaterial({ map: tailTex(o.tail || 'N522PU', scheme), transparent: true, alphaTest: 0.3, roughness: 0.4 });
  add(G.get('nR'), nm, false);
  { const g = G.get('nL'); const m = add(g, nm, false); m.scale.x = 1; } // text reads mirrored on the left: flip uv below
  add(G.get('cowl'), M.dark, false);
  add(G.get('ant'), M.dark, false);
  // gear stays at group level (wheels on the ground)
  const gear = new THREE.Group(); group.add(gear);
  add(G.get('struts'), M.metal, true, gear); add(G.get('pants'), M.body, true, gear); add(G.get('tyres'), M.tyre, true, gear);
  // prop
  const prop = new THREE.Group(); prop.position.set(0, -0.02, -3.98); body.add(prop);
  add(G.get('spinner'), M.spinner, true, prop);
  const blades = add(G.get('blades'), M.prop, true, prop);
  const btips = add(G.get('propTips'), M.propTip, false, prop);
  // (no map until setProp runs: airport.js bakes parked planes and skips the invisible, map-less disc)
  const discMat = new THREE.MeshBasicMaterial({ color: '#202022', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(G.get('disc'), discMat); disc.position.z = -0.02; prop.add(disc);
  disc.renderOrder = 3; disc.rotation.order = 'XYZ';
  // pilot
  const pilot = new THREE.Group(); body.add(pilot);
  add(G.get('pilotBody'), M.pilot, false, pilot); add(G.get('pilotHead'), M.skin, false, pilot); add(G.get('headset'), M.dark, false, pilot);
  // lights
  add(G.get('navR'), M.navR, false); add(G.get('navG'), M.navG, false);
  const strobe = add(G.get('strobes'), M.strobe.clone(), false);
  const beacon = add(G.get('beacon'), M.beacon.clone(), false);
  let ang = 0;
  const pl = {
    group, body, gear, prop, pilot,
    dims: { length: 7.9, span: 11.7, height: 2.7, gearY: GEAR_Y, noseZ: -4.2, tailZ: 3.95, wingZ: -0.5 },
    // rpm01 0..1 (+ boost 0..1: faster, denser blur with a bright tip ring). The disc's streak texture turns at an
    // aliased "camera shutter" rate so the blur visibly speeds up instead of freezing.
    setProp(rpm01, dt, boost = 0) {
      if (!discMat.map) { discMat.map = discTex(); discMat.needsUpdate = true; }
      ang += dt * (8 + rpm01 * 140 * (1 + 0.35 * boost));
      prop.rotation.z = ang;
      const fast = rpm01 > 0.25;
      blades.visible = !fast || rpm01 < 0.35; btips.visible = blades.visible;
      discMat.opacity = fast ? Math.min(0.62, 0.16 + 0.2 * rpm01 + 0.26 * boost) : 0;
      disc.rotation.z = -ang * 0.994 + ang * 0.006 * (1 + 2.5 * boost); // net slow drift relative to the hub
      discMat.color.setScalar(1 + 0.6 * boost);
    },
    update(dt, t) {
      strobe.material.opacity = (t % 1.2) < 0.06 ? 1 : 0;
      beacon.material.opacity = 0.5 + 0.5 * Math.sin(t * 7.5) > 0.7 ? 1 : 0.05;
    },
  };
  return pl;
}
