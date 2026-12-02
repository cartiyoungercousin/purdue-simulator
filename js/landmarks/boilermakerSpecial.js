// The Boilermaker Special — Purdue's official mascot: a black-and-gold replica steam locomotive built on a
// truck chassis (rubber tyres). Matched to a photo of the Boilermaker Special VII: gold "7" plate on the
// smokebox door, big gold-spoked wheels, twin round lamps low on the front beam, gold canopy fascia.
// createBoilermakerSpecial() is also used for the gold collectible trains. build() uses a far LOD.
import * as THREE from 'three';
import { Merger, mat, lathe, canvasTex, PAL, makeNightList, addWeather } from './_sharedA.js';

const LEN = 11.1;
const BOILER_Y = 2.1, BOILER_R = 0.8, SMOKE_R = 0.86;
const RB_Y = 1.34;           // running-board top
const BODY_BOT = 1.06;       // underside of cab / tender
const HALF_W = 1.3;
const STACK_X = 3.65;
const TIRE_R = 0.52;

// ---------------------------------------------------------------- shared resources
let _mats = null;
function textAtlas() {
  return canvasTex('bsAtlas', 2048, 512, (g, W) => {
    g.clearRect(0, 0, W, 512);
    const gold = g.createLinearGradient(0, 0, 0, 128);
    gold.addColorStop(0, '#f3e3b5'); gold.addColorStop(0.5, '#cfb991'); gold.addColorStop(1, '#9c7d45');
    const txt = (s, x, y, size, w, font = 'Georgia, "Times New Roman", serif', fill = gold) => {
      g.font = `bold ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = Math.max(3, size * 0.08); g.strokeStyle = '#3a2a10'; g.strokeText(s, x, y, w);
      g.fillStyle = fill; g.fillText(s, x, y, w);
    };
    // A: BOILERMAKER SPECIAL  (0,0)-(2048,128)
    txt('BOILERMAKER SPECIAL', 1024, 66, 104, 1960);
    // B: PURDUE  (0,128)-(1024,384)
    const gB = g.createLinearGradient(0, 160, 0, 360);
    gB.addColorStop(0, '#f6e7bb'); gB.addColorStop(0.5, '#cfb991'); gB.addColorStop(1, '#94743c');
    txt('PURDUE', 512, 262, 200, 960, 'Georgia, serif', gB);
    g.strokeStyle = '#cfb991'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(60, 150); g.lineTo(964, 150); g.moveTo(60, 370); g.lineTo(964, 370); g.stroke();
    // C: P emblem (1024,128)-(1280,384)
    g.fillStyle = '#cfb991'; g.beginPath(); g.arc(1152, 256, 124, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(1152, 256, 108, 0, Math.PI * 2); g.fill();
    txt('P', 1152, 262, 150, 200, 'Georgia, serif');
    // D: "7" number plate (1280,128)-(1536,384)
    g.fillStyle = '#cfb991'; g.beginPath(); g.arc(1408, 256, 124, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#141414'; g.beginPath(); g.arc(1408, 256, 110, 0, Math.PI * 2); g.fill();
    txt('7', 1408, 266, 170, 200, 'Georgia, serif');
    // F: gold spoked wheel (1536,128)-(1792,384), transparent between the spokes
    const wc = 1664, wcy = 256;
    g.strokeStyle = '#cfb991'; g.lineWidth = 22; g.beginPath(); g.arc(wc, wcy, 104, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#a5874d'; g.lineWidth = 4; g.beginPath(); g.arc(wc, wcy, 92, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#d8c28f'; g.lineWidth = 11;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      g.beginPath(); g.moveTo(wc + Math.cos(a) * 24, wcy + Math.sin(a) * 24); g.lineTo(wc + Math.cos(a) * 96, wcy + Math.sin(a) * 96); g.stroke();
    }
    g.fillStyle = '#cfb991'; g.beginPath(); g.arc(wc, wcy, 30, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#7d6436'; g.beginPath(); g.arc(wc, wcy, 10, 0, Math.PI * 2); g.fill();
    // E: PURDUE UNIVERSITY (0,384)-(2048,512)
    txt('PURDUE UNIVERSITY', 1024, 450, 100, 1900);
  }, { repeat: false });
}
function getMats() {
  if (_mats) return _mats;
  const atlas = textAtlas();
  _mats = {
    // deep piano-black paint: metallic flake base under a mirror clearcoat
    black: new THREE.MeshPhysicalMaterial({ color: 0x08080a, roughness: 0.32, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3 }),
    gold: new THREE.MeshPhysicalMaterial({ color: PAL.gold, metalness: 1, roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.08 }),
    chrome: new THREE.MeshPhysicalMaterial({ color: 0xf4f5f7, metalness: 1, roughness: 0.05, clearcoat: 0.3, envMapIntensity: 1.4 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xdba645, metalness: 1, roughness: 0.18 }),
    goldDark: new THREE.MeshStandardMaterial({ color: 0x9c7d45, metalness: 1, roughness: 0.34 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x36373a, metalness: 0.8, roughness: 0.45 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x1b252c, roughness: 0.05, metalness: 0.6, emissive: 0xffc77a, emissiveIntensity: 0 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xfff1c8, emissiveIntensity: 0.6, roughness: 0.1 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff2010, emissiveIntensity: 0.3, roughness: 0.2 }),
    decal: new THREE.MeshStandardMaterial({
      map: atlas, transparent: true, alphaTest: 0.08, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      metalness: 0.85, roughness: 0.3,
    }),
  };
  return _mats;
}

// atlas regions in canvas pixels [x0, y0, x1, y1]
const REG = { A: [0, 0, 2048, 128], B: [0, 128, 1024, 384], C: [1024, 128, 1280, 384], D: [1280, 128, 1536, 384], E: [0, 384, 2048, 512], F: [1536, 128, 1792, 384] };
function regionUV(geo, r) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    uv.setXY(i, (r[0] + u * (r[2] - r[0])) / 2048, 1 - (r[3] - v * (r[3] - r[1])) / 512);
  }
  return geo;
}
const _up = new THREE.Vector3(0, 1, 0);
function rodGeo(a, b, r, seg = 8) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const alongX = (g) => g.rotateZ(-Math.PI / 2);   // lathe/cylinder axis y -> +x
const alongZ = (g) => g.rotateX(Math.PI / 2);    // axis y -> +z

// ---------------------------------------------------------------- high detail
function buildHigh(M) {
  // chassis + running gear
  for (const z of [-0.55, 0.55]) M.box('black', 9.8, 0.3, 0.16, -0.4, 0.86, z, 0, 1);
  M.box('black', 0.2, 0.3, 1.3, 4.5, 0.86, 0, 0, 1);
  // tyres: front singles at x 3.3, rear duals at -2.3 / -3.7
  const tire = lathe([0.3, -0.13, 0.46, -0.13, 0.5, -0.11, TIRE_R, -0.06, TIRE_R, 0.06, 0.5, 0.11, 0.46, 0.13, 0.3, 0.13], 18);
  const wheels = [];
  for (const s of [-1, 1]) {
    wheels.push([3.3, s * 1.1, s]);
    wheels.push([-2.3, s * 0.86, 0], [-2.3, s * 1.14, s], [-3.7, s * 0.86, 0], [-3.7, s * 1.14, s]);
  }
  for (const [x, z, outer] of wheels) {
    M.add('rubber', alongZ(tire.clone()), mat(x, TIRE_R, z), 'keep');
    M.add('black', alongZ(new THREE.CylinderGeometry(0.31, 0.31, 0.22, 12)), mat(x, TIRE_R, z), 'keep');
    if (outer) {
      const zo = z + outer * 0.135;
      // gold spoked wheel face (decal) + hub
      M.add('decal', regionUV(new THREE.CircleGeometry(0.49, 20), REG.F).rotateY(outer > 0 ? 0 : Math.PI), mat(x, TIRE_R, zo + outer * 0.006), 'keep');
      M.add('gold', alongZ(lathe([0.001, 0.0, 0.11, 0, 0.1, 0.05, 0.05, 0.09, 0.001, 0.1], 10)).rotateY(outer > 0 ? 0 : Math.PI), mat(x, TIRE_R, zo), 'keep');
    }
  }
  // steam cylinders, crossheads, main + side rods (gold)
  for (const s of [-1, 1]) {
    const z = s * 1.12;
    M.add('black', alongX(new THREE.CylinderGeometry(0.26, 0.26, 0.9, 20)), mat(2.0, 0.78, z), 'keep');
    for (const x of [1.58, 2.42]) M.add('gold', alongX(new THREE.CylinderGeometry(0.275, 0.275, 0.05, 20)), mat(x, 0.78, z), 'keep');
    M.add('gold', alongX(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8)), mat(1.1, 0.78, s * 1.36), 'keep');
    M.box('gold', 0.3, 0.16, 0.1, 0.62, 0.78, s * 1.38, 0, 1);
    const pinA = V(-2.3 + 0.2, TIRE_R + 0.12, s * 1.41), pinB = V(-3.7 + 0.2, TIRE_R + 0.12, s * 1.41);
    M.add('gold', rodGeo(V(0.62, 0.78, s * 1.41), pinA, 0.045), null, 'keep');
    M.add('gold', rodGeo(pinA, pinB, 0.04), null, 'keep');
    for (const p of [pinA, pinB]) M.add('gold', alongZ(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10)), mat(p.x, p.y, p.z + s * 0.03), 'keep');
  }

  // pilot (cowcatcher) + buffer beam
  M.box('black', 0.18, 0.42, 2.5, 4.62, 1.06, 0, 0, 1);
  for (const s of [-1, 1]) {   // twin round lamps low on the front beam
    M.add('lamp', new THREE.CircleGeometry(0.13, 14).rotateY(Math.PI / 2), mat(4.725, 1.07, s * 0.82), 'keep');
    M.add('chrome', alongX(new THREE.TorusGeometry(0.14, 0.025, 5, 14).rotateX(Math.PI / 2)), mat(4.72, 1.07, s * 0.82), 'keep');
  }
  M.box('gold', 0.02, 0.05, 2.5, 4.72, 1.24, 0, 0, 1);
  M.box('gold', 0.02, 0.05, 2.5, 4.72, 0.88, 0, 0, 1);
  M.box('chrome', 0.4, 0.16, 0.22, 4.85, 1.0, 0, 0, 1);        // coupler
  const N = 13;
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1), z = -1.15 + 2.3 * t;
    const top = V(4.68, 0.86, z), bot = V(5.52 - Math.abs(z) * 0.72, 0.24, z * 0.35);
    M.add('gold', rodGeo(top, bot, 0.028, 6), null, 'keep');
  }
  M.add('black', rodGeo(V(4.7, 0.25, -1.1), V(5.52, 0.24, 0), 0.05), null, 'keep');
  M.add('black', rodGeo(V(4.7, 0.25, 1.1), V(5.52, 0.24, 0), 0.05), null, 'keep');
  M.add('black', rodGeo(V(4.7, 0.86, -1.15), V(4.7, 0.86, 1.15), 0.05), null, 'keep');

  // running boards + valance (lettering goes on the valance)
  for (const s of [-1, 1]) {
    M.box('black', 6.0, 0.06, 0.5, 1.6, RB_Y - 0.03, s * (HALF_W - 0.25), 0, 1);
    M.box('black', 6.0, 0.26, 0.05, 1.6, 1.19, s * HALF_W, 0, 1);
    M.box('gold', 6.0, 0.035, 0.02, 1.6, RB_Y - 0.02, s * (HALF_W + 0.02), 0, 1);
    M.box('gold', 6.0, 0.025, 0.02, 1.6, 1.07, s * (HALF_W + 0.02), 0, 1);
  }
  // smokebox + door
  M.add('black', alongX(new THREE.CylinderGeometry(SMOKE_R, SMOKE_R, 1.4, 40)), mat(3.8, BOILER_Y, 0), 'keep');
  M.box('black', 1.4, 0.6, 1.2, 3.8, BOILER_Y - 0.65, 0, 0, 1);    // saddle
  M.add('black', alongX(lathe([0.84, 0, 0.84, 0.03, 0.72, 0.08, 0.42, 0.12, 0.001, 0.13], 40)), mat(4.5, BOILER_Y, 0), 'keep');
  M.add('gold', alongX(new THREE.TorusGeometry(0.8, 0.03, 8, 40).rotateX(Math.PI / 2)), mat(4.53, BOILER_Y, 0), 'keep');
  for (const x of [3.12, 4.48]) M.add('gold', alongX(new THREE.CylinderGeometry(SMOKE_R + 0.012, SMOKE_R + 0.012, 0.05, 40, 1, true)), mat(x, BOILER_Y, 0), 'keep');
  for (const y of [0.42, -0.42]) M.box('gold', 0.03, 0.05, 1.1, 4.6, BOILER_Y + y, 0, 0, 1); // hinge straps
  M.add('decal', regionUV(new THREE.CircleGeometry(0.24, 32), [1280, 128, 1536, 384]).rotateY(Math.PI / 2), mat(4.645, BOILER_Y + 0.05, 0), 'keep');
  M.box('gold', 0.04, 0.05, 0.36, 4.64, BOILER_Y - 0.28, 0, 0, 1);
  // boiler + bands
  M.add('black', alongX(new THREE.CylinderGeometry(BOILER_R, BOILER_R, 4.2, 40)), mat(1.0, BOILER_Y, 0), 'keep');
  for (const x of [-0.85, 0.2, 1.25, 2.3, 3.0]) M.add('gold', alongX(new THREE.CylinderGeometry(BOILER_R + 0.012, BOILER_R + 0.012, 0.07, 40, 1, true)), mat(x, BOILER_Y, 0), 'keep');
  // domes, bell, whistle, sand pipes
  const dome = [0.52, -0.3, 0.56, 0, 0.44, 0.06, 0.4, 0.3, 0.38, 0.42, 0.3, 0.52, 0.16, 0.58, 0.001, 0.59];
  M.add('black', lathe(dome, 28), mat(0.55, BOILER_Y + BOILER_R - 0.1, 0), 'keep');
  M.add('gold', lathe(dome.map((v, i) => (i % 2 ? v * 1.0 : v * 1.01)), 28), mat(1.85, BOILER_Y + BOILER_R - 0.1, 0), 'keep');
  M.add('gold', new THREE.CylinderGeometry(0.405, 0.405, 0.05, 28, 1, true), mat(0.55, BOILER_Y + BOILER_R + 0.18, 0), 'keep');
  for (const s of [-1, 1]) M.add('gold', rodGeo(V(0.55, BOILER_Y + BOILER_R + 0.05, s * 0.3), V(0.2, RB_Y + 0.1, s * 1.0), 0.025, 6), null, 'keep');
  M.box('black', 0.08, 0.5, 0.06, 2.65, BOILER_Y + BOILER_R + 0.2, 0.3, 0, 1);
  M.box('black', 0.08, 0.5, 0.06, 2.65, BOILER_Y + BOILER_R + 0.2, -0.3, 0, 1);
  M.add('black', alongZ(new THREE.CylinderGeometry(0.035, 0.035, 0.66, 8)), mat(2.65, BOILER_Y + BOILER_R + 0.42, 0), 'keep');
  M.add('brass', lathe([0.001, 0, 0.2, 0, 0.21, 0.03, 0.16, 0.08, 0.12, 0.2, 0.11, 0.3, 0.07, 0.36, 0.001, 0.37], 24), mat(2.65, BOILER_Y + BOILER_R + 0.03, 0), 'keep');
  M.add('brass', lathe([0.001, 0, 0.05, 0, 0.05, 0.22, 0.07, 0.24, 0.07, 0.3, 0.03, 0.34, 0.001, 0.35], 12), mat(-0.7, BOILER_Y + BOILER_R - 0.03, 0.25), 'keep');
  // smokestack
  M.add('black', lathe([0.001, -0.2, 0.42, -0.2, 0.42, 0, 0.3, 0.1, 0.24, 0.25, 0.24, 0.72, 0.3, 0.92, 0.35, 1.04, 0.35, 1.1, 0.3, 1.1, 0.22, 0.98, 0.001, 0.95], 28), mat(STACK_X, BOILER_Y + SMOKE_R - 0.08, 0), 'keep');
  M.add('gold', new THREE.TorusGeometry(0.345, 0.03, 8, 28).rotateX(Math.PI / 2), mat(STACK_X, BOILER_Y + SMOKE_R + 1.0, 0), 'keep');
  M.add('gold', new THREE.CylinderGeometry(0.245, 0.245, 0.06, 28, 1, true), mat(STACK_X, BOILER_Y + SMOKE_R + 0.45, 0), 'keep');
  // headlamp
  const hy = BOILER_Y + SMOKE_R + 0.3;
  M.box('black', 0.15, 0.3, 0.16, 4.3, hy - 0.25, 0, 0, 1);
  M.box('black', 0.42, 0.46, 0.46, 4.3, hy, 0, 0, 1);
  M.box('gold', 0.44, 0.04, 0.48, 4.3, hy + 0.25, 0, 0, 1);
  M.box('black', 0.3, 0.12, 0.3, 4.3, hy + 0.32, 0, 0, 1);
  M.add('chrome', alongX(new THREE.TorusGeometry(0.19, 0.03, 8, 24).rotateX(Math.PI / 2)), mat(4.52, hy, 0), 'keep');
  M.add('chrome', alongX(lathe([0.17, -0.06, 0.2, -0.02, 0.21, 0.0], 24)), mat(4.53, hy, 0), 'keep');
  M.add('chrome', alongX(new THREE.CylinderGeometry(0.035, 0.05, 0.3, 10)), mat(4.4, hy + 0.36, 0.0), 'keep');
  M.add('lamp', new THREE.CircleGeometry(0.17, 24).rotateY(Math.PI / 2), mat(4.515, hy, 0), 'keep');
  // handrails + stanchions, air tanks
  for (const s of [-1, 1]) {
    M.add('gold', alongX(new THREE.CylinderGeometry(0.022, 0.022, 5.2, 8)), mat(1.7, BOILER_Y + 0.35, s * (BOILER_R + 0.12)), 'keep');
    for (const x of [-0.8, 0.5, 1.8, 3.1, 4.2]) M.add('chrome', alongZ(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 6)), mat(x, BOILER_Y + 0.35, s * (BOILER_R + 0.05)), 'keep');
    M.add('black', alongX(new THREE.CylinderGeometry(0.2, 0.2, 1.6, 20)), mat(1.1, RB_Y + 0.2, s * 1.02), 'keep');
    for (const x of [0.5, 1.7]) M.add('gold', alongX(new THREE.CylinderGeometry(0.205, 0.205, 0.04, 20, 1, true)), mat(x, RB_Y + 0.2, s * 1.02), 'keep');
    M.add('decal', regionUV(new THREE.PlaneGeometry(4.2, 0.2625), REG.A).rotateY(s > 0 ? 0 : Math.PI), mat(1.75, 1.2, s * (HALF_W + 0.027)), 'keep');
  }

  // cab
  const CX0 = -3.3, CX1 = -1.0, CY1 = 3.45, cx = (CX0 + CX1) / 2, cl = CX1 - CX0;
  M.box('black', cl, CY1 - BODY_BOT, HALF_W * 2, cx, (BODY_BOT + CY1) / 2, 0, 0, 1);
  // arched roof
  const roof = new THREE.Shape(), RW = 1.5, RISE = 0.24, TH = 0.08, NS = 16;
  for (let i = 0; i <= NS; i++) { const z = -RW + (2 * RW * i) / NS; const y = RISE * (1 - (z / RW) ** 2) + TH; i === 0 ? roof.moveTo(z, y) : roof.lineTo(z, y); }
  for (let i = NS; i >= 0; i--) { const z = -RW + (2 * RW * i) / NS; roof.lineTo(z, RISE * (1 - (z / RW) ** 2)); }
  const roofG = new THREE.ExtrudeGeometry(roof, { depth: cl + 0.5, bevelEnabled: false });
  roofG.translate(0, 0, -(cl + 0.5) / 2).rotateY(Math.PI / 2);
  M.add('black', roofG, mat(cx, CY1, 0), 'keep');
  for (const s of [-1, 1]) {
    M.box('gold', cl + 0.5, 0.13, 0.03, cx, CY1 + 0.07, s * (RW - 0.01), 0, 1);   // gold canopy fascia
    const zf = s * (HALF_W + 0.006);
    for (const wx of [-2.72, -1.65]) {
      M.add('glass', new THREE.PlaneGeometry(0.62, 0.72).rotateY(s > 0 ? 0 : Math.PI), mat(wx, 2.82, zf), 'keep');
      M.box('gold', 0.72, 0.05, 0.03, wx, 3.2, zf, 0, 1); M.box('gold', 0.72, 0.05, 0.03, wx, 2.44, zf, 0, 1);
      M.box('gold', 0.05, 0.8, 0.03, wx - 0.34, 2.82, zf, 0, 1); M.box('gold', 0.05, 0.8, 0.03, wx + 0.34, 2.82, zf, 0, 1);
    }
    M.add('decal', regionUV(new THREE.PlaneGeometry(1.84, 0.46), REG.B).rotateY(s > 0 ? 0 : Math.PI), mat(cx, 1.86, s * (HALF_W + 0.008)), 'keep');
    for (const y of [1.5, 2.25]) M.box('gold', cl - 0.1, 0.035, 0.02, cx, y, s * (HALF_W + 0.01), 0, 1);
    for (const x of [CX0 + 0.03, CX1 - 0.03]) M.box('gold', 0.035, CY1 - BODY_BOT - 0.1, 0.02, x, (BODY_BOT + CY1) / 2, s * (HALF_W + 0.01), 0, 1);
    // grab irons + steps
    M.add('gold', new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6), mat(CX1 + 0.08, 2.1, s * (HALF_W + 0.06)), 'keep');
    M.box('chrome', 0.4, 0.04, 0.25, CX1 - 0.25, 0.75, s * (HALF_W + 0.05), 0, 1);
    M.box('chrome', 0.04, 0.35, 0.04, CX1 - 0.44, 0.92, s * (HALF_W + 0.15), 0, 1);
    M.box('chrome', 0.4, 0.04, 0.25, CX1 - 0.25, 0.42, s * (HALF_W + 0.05), 0, 1);
    // front cab windows beside the boiler
    M.add('glass', new THREE.PlaneGeometry(0.42, 0.42).rotateY(Math.PI / 2), mat(CX1 + 0.006, 3.0, s * 0.95), 'keep');
    M.add('gold', alongX(new THREE.TorusGeometry(0.22, 0.025, 6, 20).rotateX(Math.PI / 2)), mat(CX1 + 0.01, 3.0, s * 0.95), 'keep');
  }

  M.add('brass', lathe([0.001, 0, 0.06, 0, 0.06, 0.3, 0.08, 0.33, 0.08, 0.4, 0.04, 0.44, 0.001, 0.45], 12), mat(cx + 0.4, CY1 + 0.3, 0), 'keep');
  for (const s of [-1, 1]) M.add('chrome', alongX(lathe([0.001, -0.35, 0.03, -0.35, 0.035, 0.0, 0.07, 0.15, 0.09, 0.2, 0.001, 0.2], 12)), mat(cx - 0.3, CY1 + 0.34, s * 0.25), 'keep');

  // rear tender / passenger deck
  const TX0 = -5.5, TX1 = CX0, TY1 = 2.85, tx = (TX0 + TX1) / 2, tl = TX1 - TX0;
  M.box('black', tl, TY1 - BODY_BOT, HALF_W * 2 - 0.1, tx, (BODY_BOT + TY1) / 2, 0, 0, 1);
  M.box('gold', tl + 0.04, 0.05, HALF_W * 2 - 0.06, tx, TY1, 0, 0, 1);
  for (const s of [-1, 1]) {
    const zf = s * (HALF_W - 0.05 + 0.006);
    M.add('decal', regionUV(new THREE.PlaneGeometry(0.95, 0.95), REG.C).rotateY(s > 0 ? 0 : Math.PI), mat(tx, 2.0, zf), 'keep');
    for (const y of [1.25, 2.68]) M.box('gold', tl - 0.12, 0.035, 0.02, tx, y, zf, 0, 1);
    // deck railing
    for (let k = 0; k <= 5; k++) M.add('gold', new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6), mat(TX0 + 0.1 + (k * (tl - 0.2)) / 5, TY1 + 0.3, s * (HALF_W - 0.12)), 'keep');
    M.add('gold', alongX(new THREE.CylinderGeometry(0.025, 0.025, tl - 0.15, 8)), mat(tx, TY1 + 0.6, s * (HALF_W - 0.12)), 'keep');
  }
  for (let k = 0; k <= 4; k++) M.add('gold', new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6), mat(TX0 + 0.1, TY1 + 0.3, -1.1 + k * 0.55), 'keep');
  M.add('gold', alongZ(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 8)), mat(TX0 + 0.1, TY1 + 0.6, 0), 'keep');
  M.add('decal', regionUV(new THREE.PlaneGeometry(2.1, 0.13125), REG.E).rotateY(-Math.PI / 2), mat(TX0 - 0.006, 2.45, 0), 'keep');
  for (const s of [-1, 1]) M.add('tail', new THREE.CircleGeometry(0.09, 16).rotateY(-Math.PI / 2), mat(TX0 - 0.008, 1.45, s * 0.9), 'keep');
  M.box('black', 0.2, 0.3, 2.4, TX0 - 0.05, 0.92, 0, 0, 1);
  M.box('gold', 0.02, 0.04, 2.4, TX0 - 0.16, 1.02, 0, 0, 1);
}

// ---------------------------------------------------------------- low detail (< 2k triangles)
function buildLow(M, allGold) {
  const B = allGold ? 'goldDark' : 'black';
  M.add(B, alongX(new THREE.CylinderGeometry(BOILER_R, BOILER_R, 5.5, 12, 1)), mat(1.75, BOILER_Y, 0), 'keep');
  M.add(B, alongX(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 12, 1)), mat(4.52, BOILER_Y, 0), 'keep');
  M.box(B, 2.3, 2.4, 2.6, -2.15, 2.25, 0, 0, 1);
  M.box(B, 2.6, 0.14, 3.0, -2.15, 3.5, 0, 0, 1);
  M.box(B, 2.2, 1.8, 2.4, -4.4, 1.95, 0, 0, 1);
  M.box(B, 9.6, 0.3, 2.5, 0, 1.2, 0, 0, 1);
  M.add(B, new THREE.CylinderGeometry(0.34, 0.24, 1.1, 8, 1), mat(STACK_X, 3.4, 0), 'keep');
  M.add('gold', new THREE.SphereGeometry(0.4, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(1.8, 2.8, 0), 'keep');
  M.add('gold', new THREE.ConeGeometry(1.2, 0.95, 4, 1).rotateY(Math.PI / 4).rotateZ(-Math.PI / 2).scale(1, 0.55, 1), mat(5.0, 0.6, 0), 'keep');
  M.box('gold', 0.42, 0.42, 0.42, 4.3, 3.25, 0, 0, 1);
  for (const x of [-0.85, 1.25, 3.1]) M.add('gold', alongX(new THREE.CylinderGeometry(BOILER_R + 0.03, BOILER_R + 0.03, 0.1, 12, 1, true)), mat(x, BOILER_Y, 0), 'keep');
  M.box('gold', 9.8, 0.06, 2.62, 0, 1.36, 0, 0, 1);
  for (const x of [3.3, -2.3, -3.7]) for (const s of [-1, 1]) {
    M.add(B, alongZ(new THREE.CylinderGeometry(TIRE_R, TIRE_R, 0.3, 10, 1)), mat(x, TIRE_R, s * 1.08), 'keep');
    M.add('gold', alongZ(new THREE.CylinderGeometry(0.3, 0.3, 0.32, 8, 1)), mat(x, TIRE_R, s * 1.08), 'keep');
  }
}

/** Boilermaker Special model. Local origin at ground centre, facing +x, ~11 m long at scale 1. */
export function createBoilermakerSpecial({ scale = 1, detail = 'high', allGold } = {}) {
  const mats = getMats();
  const M = new Merger();
  if (detail === 'low') buildLow(M, allGold ?? true);
  else buildHigh(M);
  const { group } = M.build(mats, { noCast: ['decal', 'lamp', 'tail', 'glass'], noReceive: ['decal'] });
  if (detail === 'low') group.traverse((o) => { if (o.isMesh) o.castShadow = scale > 0.5; });
  group.name = 'boilermakerSpecial';
  group.scale.setScalar(scale);
  group.userData.stackTop = new THREE.Vector3(STACK_X, BOILER_Y + SMOKE_R + 1.02, 0);
  group.userData.length = LEN;
  return group;
}

// ---------------------------------------------------------------- smoke
function createSmoke(ctx, origin, count = 90) {
  const pos = new Float32Array(count * 3), par = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos.set([origin.x, origin.y, origin.z], i * 3);
    par.set([i / count, 3.2 + (i % 7) * 0.15, 0.55 + ((i * 37) % 11) / 22, (i * 2.399) % (Math.PI * 2)], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aPar', new THREE.BufferAttribute(par, 4));
  geo.boundingSphere = new THREE.Sphere(origin.clone().add(new THREE.Vector3(-1.5, 3, 0)), 6);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 }, uBurst: { value: 0 } }]);
  uniforms.uTime = ctx.uniforms.uTime;
  uniforms.uNight = ctx.uniforms.uNight;
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: true,
    vertexShader: /* glsl */`
      uniform float uTime; uniform float uScale; uniform float uBurst;
      attribute vec4 aPar;
      varying float vA; varying float vK;
      #include <fog_pars_vertex>
      void main() {
        float life = aPar.y;
        float t = mod(uTime + aPar.x * life, life);
        float k = t / life;
        float born = uTime - t;
        float puff = smoothstep(0.35, 0.95, 0.5 + 0.5 * sin(born * 3.4));
        puff = mix(puff, 1.0, uBurst);
        vec3 p = position;
        float rise = 2.2 * t - 0.18 * t * t;
        p.y += rise * (1.0 + uBurst * 0.6);
        p.x -= 0.55 * t * t * 0.3 + 0.25 * t;
        p.x += cos(aPar.w) * 0.35 * k * 2.0;
        p.z += sin(aPar.w) * 0.35 * k * 2.0;
        vA = smoothstep(0.0, 0.08, k) * (1.0 - k) * puff;
        vK = k;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(aPar.z * (0.5 + 2.6 * k) * (1.0 + uBurst * 0.5) * uScale / max(0.3, -mvPosition.z), 1.0, 256.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uNight;
      varying float vA; varying float vK;
      #include <fog_pars_fragment>
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float a = 1.0 - smoothstep(0.1, 0.5, d);
        float shade = mix(0.92, 0.62, smoothstep(-0.2, 0.4, c.y)) * mix(1.0, 0.75, vK);
        vec3 col = vec3(shade) * mix(1.0, 0.22, uNight);
        gl_FragColor = vec4(col, a * vA * 0.55);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const pts = new THREE.Points(geo, material);
  pts.name = 'bsSmoke';
  return { points: pts, uniforms };
}

// ---------------------------------------------------------------- placement
export function build(ctx) {
  const L = ctx.data.landmarks;
  // Parked on the paved walk between Stewart Center and the Purdue Memorial Union, nose to the north.
  const spot = { x: 188.0, z: 218.0, rotY: Math.PI / 2 };
  void L;
  const high = createBoilermakerSpecial({ scale: 1, detail: 'high' });
  const train = new THREE.LOD();
  train.name = 'boilermakerSpecialLOD';
  train.addLevel(high, 0);
  train.addLevel(createBoilermakerSpecial({ scale: 1, detail: 'low', allGold: false }), 140);
  train.userData.stackTop = high.userData.stackTop;
  train.position.set(spot.x, 0, spot.z);
  train.rotation.y = spot.rotY;
  const mats = getMats();
  if (!mats._wx) {
    mats._wx = true;
    addWeather(mats.black, ctx, { wet: 0.06, snow: 1 });
    addWeather(mats.gold, ctx, { wet: 0.03, snow: 0.8 });
    addWeather(mats.goldDark, ctx, { wet: 0.03, snow: 0.8 });
    addWeather(mats.chrome, ctx, { wet: 0.0, snow: 0.5 });
    addWeather(mats.rubber, ctx, { wet: 0.15, snow: 0.6 });
  }
  const night = makeNightList();
  night.add(mats.lamp, 0.6, 4.5);
  night.add(mats.tail, 0.3, 2.5);
  night.add(mats.glass, 0, 0.5);

  const smoke = createSmoke(ctx, train.userData.stackTop);
  smoke.points.renderOrder = 3;
  high.add(smoke.points);

  // collider + label + whistle interaction
  ctx.collide.addBox(spot.x, spot.z, LEN + 0.3, 2.75, spot.rotY, 0, 4.1);
  ctx.labels.add({ name: 'Boilermaker Special', x: spot.x, z: spot.z, r: 16 });
  let burst = 0;
  ctx.interact?.add({
    x: spot.x, z: spot.z, r: 8, prompt: '[E] Blow the whistle',
    action: () => { try { ctx.audio?.whistle?.(); } catch (e) { /* audio optional */ } burst = 1; },
  });

  const tmp = new THREE.Vector2();
  function update(dt, env) {
    night.update(env?.night ?? ctx.uniforms.uNight.value);
    burst = Math.max(0, burst - dt * 0.35);
    smoke.uniforms.uBurst.value = burst;
    let h = 800;
    if (ctx.renderer?.getDrawingBufferSize) h = ctx.renderer.getDrawingBufferSize(tmp).y || h;
    const fov = ctx.camera?.fov || 70;
    smoke.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360));
  }
  update(0, ctx.env);
  return { group: train, update };
}
