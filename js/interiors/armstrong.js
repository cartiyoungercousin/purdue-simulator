// Neil Armstrong Hall of Engineering (2007): walk-in interior.
// The local frame is the exterior landmark's frame (js/landmarks/armstrong.js): x ~ east, z ~ south, origin at the
// landmark anchor, so the NE glass atrium edge, the south-court curtain wall and their entrances line up exactly.
//
// Modelled (from Purdue news releases / College of Engineering pages):
//  * the Kurz Atrium: a 53-ft (16 m), full-height glass atrium behind the NE "prow" entrance on Stadium Ave, with
//    two balcony levels (glass railings), a monumental open stair to level 2 and a second stair to level 3;
//  * the full-scale Apollo 1 command module replica (on loan from the Kansas Cosmosphere) hanging in the atrium,
//    honouring Purdue alumni Gus Grissom and Roger Chaffee and their crewmate Ed White;
//  * the Boeing X-20 Dyna-Soar replica hung near it (installed 2014);
//  * the Apollo 17 lunar sample (loaned through Martha Chaffee) at the centre of the curved, floor-to-ceiling,
//    ~50 ft first-floor exhibit (the College's "Because Dreams Need Doing" interactive exhibit);
//  * from photos of the atrium: red brick with a limestone band, the "Herman & Heddy Kurz Atrium" lettering, the
//    13'9" x 7'9" LED video wall over a doorway, the framed National Medals portraits, a light polished floor, the
//    white-framed glass curtain wall and glazed roof, wood benches, study booths along the glass, exposed concrete
//    walkways crossing the atrium on levels 2 and 3 and exposed ducts; the patents wall by the atrium;
//  * the departments housed here (Aeronautics & Astronautics, Materials Engineering, Engineering Education,
//    First-Year Engineering, EPICS, Women in Engineering, Minority Engineering Program, the Dean's office) as
//    room signage, the ground-floor main corridor with classroom / lab doors, and the two-storey south-court lobby.
// Room numbers and exact positions are a plausible layout, not a survey.
import * as THREE from 'three';
import { makeArt, makeSigns } from './armstrong_art.js';

// ---------------------------------------------------------------- frame & plan constants (local metres)
const L2 = 5.4, L3 = 10.6, TOP = 16.2, SLAB = 0.45;
const N = [64.246, -19.977], S = [84.012, 6.059]; // footprint NE edge (the glass), north end -> south end
const GL = Math.hypot(S[0] - N[0], S[1] - N[1]);
const GD = [(S[0] - N[0]) / GL, (S[1] - N[1]) / GL]; // along the glass, N -> S
const GO = [GD[1], -GD[0]], GI = [-GD[1], GD[0]]; // outward / inward normals of the glass
const GIN = 0.45; // interior glass plane inset from the footprint edge
const gpt = (t, ins = GIN) => [N[0] + GD[0] * t + GI[0] * ins, N[1] + GD[1] * t + GI[1] * ins];
const tAtZ = (z, ins = GIN) => (z - N[1] - GI[1] * ins) / GD[1];
const ZN = -19.2, ZS = 9.6, XW = 44, XB = 50, ZB = 3.6; // atrium north / south / west walls, balcony void edges
const T0 = tAtZ(ZN), T1 = tAtZ(5.5);
const G0 = gpt(T0), G1 = gpt(T1), GB = gpt(tAtZ(ZB)), E1 = [80.4, 9.6];
const MID = [(N[0] + S[0]) / 2, (N[1] + S[1]) / 2];
const ATRIUM = [[XW, ZN], G0, G1, E1, [XW, ZS]];
const BALC = [[XW, ZN], [XB, ZN], [XB, ZB], GB, G1, E1, [XW, ZS]];
const ZG = 10.15; // south-court glass line
const yawOf = (fx, fz) => Math.atan2(-fx, -fz); // player yaw facing (fx, fz)
const ryOf = (fx, fz) => Math.atan2(fx, fz); // object whose local +z faces (fx, fz)
const ryAlong = (dx, dz) => Math.atan2(-dz, dx); // object whose local +x runs along (dx, dz)
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function inPoly(P, x, z) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; } return c; }

export function meta(ctx) {
  const lm = ctx.data?.landmarks?.armstrong; if (!lm) return null;
  const a = (lm.a ?? -3.1125) + Math.PI;
  return {
    name: 'Neil Armstrong Hall of Engineering',
    origin: [lm.x, lm.z], rot: -a,
    doors: [
      { out: [MID[0] + GO[0] * 2.7, MID[1] + GO[1] * 2.7], outYaw: yawOf(GO[0], GO[1]), in: [MID[0] + GI[0] * 2.7, MID[1] + GI[1] * 2.7], inYaw: yawOf(GI[0], GI[1]), label: 'Kurz Atrium (Stadium Ave)' },
      { out: [-1, 13.4], outYaw: Math.PI, in: [-1, 8.0], inYaw: 0, label: 'South Court' },
    ],
    light: { color: 0xfff6ec, ground: 0xd6cab6, hemi: 1.55, dir: 1.0, dirColor: 0xfff1dc, env: 0.5, sun: 0.55, exposure: 1.0 },
  };
}

// ---------------------------------------------------------------- materials
function materials(K, artTex, signTex, ledTex) {
  const tz = K.tex('terrazzo', 512, 512, (g, w, h) => {
    const r = rng(11); g.fillStyle = '#cbc9c4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h, rad = 30 + r() * 80, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(${r() < 0.5 ? '255,255,255' : '130,128,122'},0.08)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
    const cols = ['#a9a59d', '#eceae4', '#918e88', '#dddad3', '#b7b3aa'];
    for (let i = 0; i < 8000; i++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; const s = 1 + r() * 1.6; g.fillRect(r() * w, r() * h, s, s); }
  });
  const ct = K.tex('ceilTile', 256, 256, (g, w, h) => {
    const r = rng(5); g.fillStyle = '#f1f0ec'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(120,115,105,${0.12 + r() * 0.22})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1); }
    g.fillStyle = '#c2bfb7'; for (const p of [0, 128]) { g.fillRect(p, 0, 3, h); g.fillRect(0, p, w, 3); }
  });
  const cr = K.tex('cream', 512, 512, (g, w, h) => {
    const r = rng(7); g.fillStyle = '#e3d9c6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '170,150,120' : '255,250,240'},0.18)`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 2); }
    g.fillStyle = '#bcb09b'; for (const y of [0, 128, 256, 384]) g.fillRect(0, y, w, 3); for (const x of [0, 256]) g.fillRect(x, 0, 3, h);
  });
  const br = K.tex('brick', 512, 512, (g, w, h) => {
    const r = rng(3); g.fillStyle = '#a89c90'; g.fillRect(0, 0, w, h); const bw = 64, bh = 512 / 24;
    for (let row = 0; row < 24; row++) {
      const vals = []; for (let c = 0; c < 8; c++) vals.push([r(), r()]);
      for (let c = -1; c < 9; c++) {
        const x = c * bw + (row % 2 ? bw / 2 : 0), [v, q] = vals[(c + 8) % 8], k = q < 0.14 ? 0.68 : 1;
        g.fillStyle = `rgb(${((106 + v * 50) * k) | 0},${((44 + v * 20) * k) | 0},${((36 + v * 12) * k) | 0})`; g.fillRect(x + 1.5, row * bh + 1.5, bw - 3, bh - 3);
        g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(x + 1.5, row * bh + bh - 4, bw - 3, 2.5);
      }
    }
  });
  const wd = K.tex('wood', 256, 256, (g, w, h) => {
    const r = rng(9); g.fillStyle = '#b48552'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) { g.strokeStyle = `rgba(${r() < 0.5 ? '90,55,25' : '210,165,110'},${0.15 + r() * 0.2})`; g.lineWidth = 1 + r() * 2; const x = r() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 20, h * 0.3, x + (r() - 0.5) * 20, h * 0.7, x + (r() - 0.5) * 10, h); g.stroke(); }
  });
  const cmt = K.tex('cm', 1024, 512, (g, w, h) => {
    const r = rng(17);
    for (let x = 0; x < w; x += 4) { const v = 200 + Math.sin(x * 0.05) * 14 + r() * 18; g.fillStyle = `rgb(${v | 0},${(v + 3) | 0},${(v + 7) | 0})`; g.fillRect(x, 0, 4, h); }
    g.fillStyle = 'rgba(80,85,92,0.45)'; for (let k = 0; k < 24; k++) g.fillRect(k * w / 24, 0, 2, h);
    for (const v of [0.12, 0.3, 0.5, 0.7, 0.86]) g.fillRect(0, h * (1 - v), w, 2);
    g.fillStyle = 'rgba(40,40,44,0.9)'; g.fillRect(0, 0, w, h * 0.07); // forward compartment cover
    // side hatch (u ~0.0) and rendezvous windows, RCS quads
    g.strokeStyle = 'rgba(60,62,66,0.9)'; g.lineWidth = 4; g.strokeRect(w * 0.955, h * 0.38, w * 0.09, h * 0.26); g.strokeRect(-w * 0.045, h * 0.38, w * 0.09, h * 0.26);
    g.fillStyle = '#16181b'; for (const u of [0.07, 0.93]) { g.beginPath(); g.ellipse(u * w, h * 0.33, 12, 16, 0, 0, Math.PI * 2); g.fill(); }
    for (const u of [0.25, 0.75]) { g.beginPath(); g.ellipse(u * w, h * 0.55, 14, 14, 0, 0, Math.PI * 2); g.fill(); }
    for (let k = 0; k < 4; k++) { g.fillStyle = '#2b2d31'; g.fillRect(((k * 0.25 + 0.125) * w) - 14, h * 0.2, 28, 22); }
    g.fillStyle = 'rgba(30,30,34,0.85)'; g.font = 'bold 26px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.fillText('UNITED STATES', w * 0.5, h * 0.75);
  });
  const sk = K.tex('roofSky', 512, 512, (g, w, h) => {
    const r = rng(21); g.fillStyle = '#9fb8d0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { const x = r() * w, y = r() * h, rad = 30 + r() * 90, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(236,240,245,${0.25 + r() * 0.3})`); gr.addColorStop(1, 'rgba(236,240,245,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
  });
  const bf = K.tex('boothFab', 256, 256, (g, w, h) => {
    const r = rng(31); g.fillStyle = '#5c544c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { g.fillStyle = ['#3f3a36', '#8b7c66', '#6d6258', '#b0a083', '#4b4641'][Math.floor(r() * 5)]; g.fillRect(0, y, w, 2 + r() * 2); }
    for (let i = 0; i < 3000; i++) { g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(r() * w, r() * h, 2, 1); }
  });
  K.mat('skyRoof', { color: '#000000', emissive: '#ffffff', emissiveMap: sk, emissiveIntensity: 0.62, roughness: 0.3 });
  K.mat('boothFab', { map: bf, roughness: 1 });
  K.mat('limestone', { color: '#cfc0a2', roughness: 0.85 });
  K.mat('concreteExp', { map: tz, color: '#aaa59c', roughness: 0.85 });
  K.mat('joint', { color: '#8d8a84', roughness: 0.35, metalness: 0.5 });
  K.mat('duct', { color: '#b4babf', roughness: 0.38, metalness: 0.65 });
  K.mat('trash', { color: '#17181a', roughness: 0.45, metalness: 0.3 });
  K.mat('artLit', { map: artTex, emissive: '#ffffff', emissiveMap: artTex, emissiveIntensity: 0.55, roughness: 0.5 });
  K.mat('artFlat', { map: artTex, transparent: true, alphaTest: 0.35, emissive: '#ffffff', emissiveMap: artTex, emissiveIntensity: 0.16, roughness: 0.55 });
  K.mat('led', { color: '#000000', emissive: '#ffffff', emissiveMap: ledTex, emissiveIntensity: 0.95, roughness: 0.35 });
  K.mat('terrazzo', { map: tz, roughness: 0.3 });
  K.mat('terrazzoDk', { map: tz, color: '#6f6b64', roughness: 0.32 });
  K.mat('tread', { map: tz, color: '#c4bfb5', roughness: 0.35 });
  K.mat('ceilTile', { map: ct, roughness: 0.95 });
  K.mat('cream', { map: cr, roughness: 0.8 });
  K.mat('brick', { map: br, roughness: 0.9 });
  K.mat('wood', { map: wd, roughness: 0.55 });
  K.mat('paint', { color: '#ebe7df', roughness: 0.92 });
  K.mat('accent', { color: '#3a4656', roughness: 0.85 });
  K.mat('white', { color: '#f3f2ef', roughness: 0.85, side: THREE.DoubleSide });
  K.mat('steel', { color: '#e4e5e5', roughness: 0.45, metalness: 0.25 });
  K.mat('steelDk', { color: '#3a3e43', roughness: 0.45, metalness: 0.55 });
  K.mat('stainless', { color: '#c8ccd0', roughness: 0.22, metalness: 0.9 });
  K.mat('glass', new THREE.MeshStandardMaterial({ color: '#d5ecef', transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  K.mat('glassWin', new THREE.MeshStandardMaterial({ color: '#c4dde6', transparent: true, opacity: 0.1, roughness: 0.03, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false }));
  K.mat('light', { color: '#ffffff', emissive: '#fff4e0', emissiveIntensity: 2.2, roughness: 0.4 });
  K.mat('signs', { map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.3, roughness: 0.5 });
  K.mat('signsGlow', { map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 1.2, roughness: 0.4 });
  K.mat('art', { map: artTex, emissive: '#ffffff', emissiveMap: artTex, emissiveIntensity: 0.18, roughness: 0.6 });
  K.mat('artCut', { map: artTex, transparent: true, alphaTest: 0.35, roughness: 0.35, metalness: 0.4 });
  K.mat('screen', { map: artTex, emissive: '#ffffff', emissiveMap: artTex, emissiveIntensity: 1.0, roughness: 0.3 });
  K.mat('alu', { color: '#a7abb0', roughness: 0.38, metalness: 0.65 });
  K.mat('rubber', { color: '#38362f', roughness: 0.9 });
  K.mat('fabGold', { color: '#c49a45', roughness: 1 });
  K.mat('fabBlack', { color: '#2a2a2d', roughness: 1 });
  K.mat('fabGray', { color: '#767b82', roughness: 1 });
  K.mat('fabRust', { color: '#8f4a32', roughness: 1 });
  K.mat('laminate', { color: '#f1eee8', roughness: 0.45 });
  K.mat('blackMetal', { color: '#212225', roughness: 0.45, metalness: 0.5 });
  K.mat('cm', { map: cmt, roughness: 0.32, metalness: 0.7, side: THREE.DoubleSide });
  K.mat('cmShield', { color: '#6c4f34', roughness: 0.75, metalness: 0.3, side: THREE.DoubleSide });
  K.mat('x20', { color: '#1d1f22', roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide });
  K.mat('leaf', { color: '#3e6a33', roughness: 0.8, flatShading: true });
  K.mat('planter', { color: '#4a4643', roughness: 0.6 });
  K.mat('rock', { color: '#56524c', roughness: 0.95, flatShading: true });
  K.mat('rockMars', { color: '#3e2f28', roughness: 0.9, flatShading: true });
  K.mat('gold', { color: '#c28e0e', roughness: 0.35, metalness: 0.8 });
  K.mat('red', { color: '#b3261e', roughness: 0.5 });
  K.mat('cable', { color: '#9aa0a6', roughness: 0.4, metalness: 0.8 });
  K.mat('lapScreen', { color: '#223', emissive: '#9cbcff', emissiveIntensity: 0.65, roughness: 0.3 });
}

// ---------------------------------------------------------------- build
export async function build(ctx, K) {
  const R = rng(1969);
  const { tex: artTex, R: ART, led: ledTex } = makeArt();
  const { tex: signTex, S: SG } = makeSigns();
  materials(K, artTex, signTex, ledTex);

  // ---------- primitives
  const D = (m, x, y, z, w, h, d, ry = 0, o = {}) => K.box(m, x, y, z, w, h, d, { ry, solid: false, ...o });
  const rot = (x, z, ry, lx, lz) => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
  const quadGeo = (w, h, uv) => { const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1])); return g; };
  const Q = (m, uv, x, y, z, w, h, ry = 0, rx = 0) => K.add(m, quadGeo(w, h, uv), M4(x, y, z, rx, ry, 0));
  const subUV = (uv, f0, f1) => [uv[0] + (uv[2] - uv[0]) * f0, uv[1], uv[0] + (uv[2] - uv[0]) * f1, uv[3]];
  const quad4 = (m, a, b, c, d) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    g.computeVertexNormals(); K.add(m, g);
  };
  const cyl = (m, x, y, z, r, h, seg = 12) => K.cyl(m, x, y, z, r, r, h, { seg, solid: false });

  // ---------- people helpers
  const SEAT = 0.46;
  const sit = (x, z, ry, y = SEAT, o = {}) => K.person(x, y, z, ry, { pose: 'sit', ...o });
  const stand = (x, z, ry, y = 0, o = {}) => K.person(x, y, z, ry, { pose: 'stand', ...o });
  const group = (x, z, n, y = 0, o = {}) => {
    const a0 = R() * 6.283, rad = 0.4 + n * 0.07;
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.4, px = x + Math.sin(a) * rad, pz = z + Math.cos(a) * rad; stand(px, pz, Math.atan2(x - px, z - pz), y, o); }
  };
  const walk = (path, n, o = {}) => { for (let i = 0; i < n; i++) K.walker(path, { pingpong: o.loop ? false : true, y: o.y ?? 0, speed: 1.0 + R() * 0.5, offset: R() * 400, pack: 0.6 }); };

  // ---------- furniture
  function chair(x, z, ry, mat = 'fabBlack', y0 = 0, occ = 0) {
    const P = (lx, lz) => rot(x, z, ry, lx, lz);
    for (const sx of [-0.2, 0.2]) { const [a, b] = P(sx, 0); D('blackMetal', a, y0 + 0.22, b, 0.025, 0.44, 0.42, ry); }
    { const [a, b] = P(0, 0.02); D(mat, a, y0 + SEAT - 0.03, b, 0.46, 0.06, 0.44, ry); }
    { const [a, b] = P(0, -0.21); D(mat, a, y0 + SEAT + 0.27, b, 0.44, 0.4, 0.05, ry, { rx: -0.1 }); }
    K.solid(x, z, 0.46, 0.46, { ry, y0, y1: y0 + 0.85 });
    if (R() < occ) { const [a, b] = P(0, 0.04); sit(a, b, ry, y0 + SEAT, { phone: 0.15, pack: 0.5 }); return true; }
    return false;
  }
  function laptop(x, z, ry, y) { // (x,z) centre on the desk, ry = direction the user faces
    D('alu', x, y + 0.01, z, 0.32, 0.018, 0.22, ry);
    const [a, b] = rot(x, z, ry, 0, 0.11); K.add('blackMetal', new THREE.BoxGeometry(0.32, 0.21, 0.01), M4(a, y + 0.115, b, 0.3, ry, 0));
    const [c, d] = rot(x, z, ry, 0, 0.098); K.add('lapScreen', new THREE.PlaneGeometry(0.29, 0.18), M4(c, y + 0.118, d, -0.3, ry + Math.PI, 0));
  }
  function table(x, z, ry, w, d, y0 = 0, o = {}) {
    const h = o.h ?? 0.74;
    D(o.top || 'laminate', x, y0 + h - 0.015, z, w, 0.03, d, ry);
    D('blackMetal', x, y0 + h - 0.06, z, w - 0.12, 0.06, d - 0.14, ry);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const [a, b] = rot(x, z, ry, sx * (w / 2 - 0.08), sz * (d / 2 - 0.08)); D('blackMetal', a, y0 + (h - 0.03) / 2, b, 0.04, h - 0.03, 0.04, ry); }
    K.solid(x, z, w, d, { ry, y0, y1: y0 + h });
  }
  function studyTable(x, z, ry, o = {}) {
    const w = o.w ?? 1.8, d = o.d ?? 0.9, y0 = o.y ?? 0, occ = o.occ ?? 0.72, mat = o.mat || 'fabBlack';
    table(x, z, ry, w, d, y0);
    const n = Math.max(1, Math.floor(w / 0.7));
    for (const side of (o.sides || [-1, 1])) for (let i = 0; i < n; i++) {
      const lx = -w / 2 + (w / n) * (i + 0.5); const [cx, cz] = rot(x, z, ry, lx, side * (d / 2 + 0.3));
      const cry = side > 0 ? ry + Math.PI : ry;
      const seated = chair(cx, cz, cry, mat, y0, occ);
      const [px, pz] = rot(x, z, ry, lx, side * (d / 2 - 0.2));
      if (seated && R() < 0.72) laptop(px, pz, cry, y0 + 0.74);
      else if (R() < 0.45) D(R() < 0.5 ? 'laminate' : 'fabRust', px, y0 + 0.75, pz, 0.22, 0.02, 0.29, cry + (R() - 0.5) * 0.5);
    }
  }
  function roundTable(x, z, n = 4, o = {}) {
    const y0 = o.y ?? 0;
    K.cyl('laminate', x, y0 + 0.725, z, 0.48, 0.48, 0.03, { seg: 20, solid: false });
    cyl('blackMetal', x, y0 + 0.36, z, 0.04, 0.7, 8); K.cyl('blackMetal', x, y0 + 0.02, z, 0.25, 0.28, 0.04, { seg: 12, solid: false });
    K.solidCircle(x, z, 0.5, y0, y0 + 0.75);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + (o.a0 ?? 0.4), cx = x + Math.sin(a) * 0.82, cz = z + Math.cos(a) * 0.82; if (chair(cx, cz, a + Math.PI, o.mat || 'fabGold', y0, o.occ ?? 0.65) && R() < 0.5) laptop(x + Math.sin(a) * 0.25, z + Math.cos(a) * 0.25, a + Math.PI, y0 + 0.74); }
  }
  function lounge(x, z, ry, mat = 'fabGold', y0 = 0, occ = 0.55) {
    const P = (lx, lz) => rot(x, z, ry, lx, lz);
    D(mat, x, y0 + 0.2, z, 0.8, 0.28, 0.76, ry);
    { const [a, b] = P(0, 0.05); D(mat, a, y0 + 0.39, b, 0.6, 0.1, 0.62, ry); }
    { const [a, b] = P(0, -0.31); D(mat, a, y0 + 0.6, b, 0.8, 0.52, 0.14, ry); }
    for (const s of [-1, 1]) { const [a, b] = P(s * 0.34, 0); D(mat, a, y0 + 0.5, b, 0.12, 0.24, 0.76, ry); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const [a, b] = P(sx * 0.33, sz * 0.3); D('blackMetal', a, y0 + 0.03, b, 0.05, 0.06, 0.05, ry); }
    K.solid(x, z, 0.8, 0.78, { ry, y0, y1: y0 + 0.86 });
    if (R() < occ) { const [a, b] = P(0, 0.08); sit(a, b, ry, y0 + 0.45, { phone: 0.5 }); }
  }
  function coffee(x, z, ry = 0, y0 = 0) {
    D('wood', x, y0 + 0.4, z, 0.95, 0.05, 0.55, ry);
    for (const sx of [-1, 1]) { const [a, b] = rot(x, z, ry, sx * 0.4, 0); D('blackMetal', a, y0 + 0.19, b, 0.04, 0.38, 0.46, ry); }
    K.solid(x, z, 0.95, 0.55, { ry, y0, y1: y0 + 0.43 });
  }
  function cluster(x, z, y0 = 0, mats = ['fabGold', 'fabGray']) {
    coffee(x, z, 0, y0);
    lounge(x, z - 1.05, 0, mats[0], y0); lounge(x, z + 1.05, Math.PI, mats[0], y0);
    lounge(x - 1.15, z, Math.PI / 2, mats[1], y0); lounge(x + 1.15, z, -Math.PI / 2, mats[1], y0);
  }
  function plant(x, z, y0 = 0, big = false) {
    K.cyl('planter', x, y0 + 0.3, z, big ? 0.38 : 0.28, big ? 0.32 : 0.24, 0.6, { seg: 12 });
    const n = big ? 7 : 4, top = big ? 2.1 : 1.1;
    if (big) cyl('wood', x, y0 + 1.1, z, 0.04, 1.4, 6);
    for (let i = 0; i < n; i++) { const a = R() * 6.28, rr = (big ? 0.35 : 0.15) * R(), y = y0 + (big ? 1.3 : 0.75) + R() * (top - (big ? 1.3 : 0.75)); K.add('leaf', new THREE.IcosahedronGeometry(big ? 0.38 + R() * 0.2 : 0.22 + R() * 0.1, 0), M4(x + Math.sin(a) * rr, y, z + Math.cos(a) * rr, R(), R() * 6, 0, 1, 0.8, 1)); }
  }
  function bench(x, z, ry, len = 1.8, y0 = 0, occ = 0.4) {
    D('wood', x, y0 + 0.44, z, len, 0.06, 0.46, ry);
    for (const s of [-1, 1]) { const [a, b] = rot(x, z, ry, s * (len / 2 - 0.15), 0); D('steelDk', a, y0 + 0.21, b, 0.06, 0.42, 0.42, ry); }
    K.solid(x, z, len, 0.46, { ry, y0, y1: y0 + 0.47 });
    const n = Math.floor(len / 0.62);
    for (let i = 0; i < n; i++) if (R() < occ) { const [a, b] = rot(x, z, ry, -len / 2 + (len / n) * (i + 0.5), 0.02); sit(a, b, ry, y0 + 0.47, { phone: 0.6 }); }
  }

  // ---------- wall-mounted things. (x,z) = point on the wall face, f = direction out of the wall
  function door(x, z, fx, fz, o = {}) {
    const y0 = o.y ?? 0, ry = ryOf(fx, fz), W = o.w ?? 1.0, Hd = o.h ?? 2.2, n = o.double ? 2 : 1, TW = W * n;
    const P = (lx, lz) => rot(x, z, ry, lx, lz);
    for (const s of [-1, 1]) { const [a, b] = P(s * (TW / 2 + 0.035), 0.03); D('alu', a, y0 + Hd / 2 + 0.03, b, 0.07, Hd + 0.06, 0.07, ry); }
    { const [a, b] = P(0, 0.03); D('alu', a, y0 + Hd + 0.035, b, TW + 0.14, 0.07, 0.07, ry); }
    for (let i = 0; i < n; i++) {
      const cx = -TW / 2 + W * (i + 0.5);
      if (o.glass) {
        for (const s of [-1, 1]) { const [c, d] = P(cx + s * (W / 2 - 0.05), 0.035); D('alu', c, y0 + Hd / 2, d, 0.08, Hd, 0.045, ry); }
        { const [c, d] = P(cx, 0.035); D('alu', c, y0 + 0.11, d, W - 0.1, 0.22, 0.045, ry); D('alu', c, y0 + Hd - 0.05, d, W - 0.1, 0.1, 0.045, ry); }
        { const [c, d] = P(cx, 0.02); Q('art', subUV(ART.office, 0.1 + 0.4 * i, 0.5 + 0.4 * i), c, y0 + Hd / 2 + 0.05, d, W - 0.12, Hd - 0.3, ry); }
        { const [c, d] = P(cx, 0.04); K.plane('glass', c, y0 + Hd / 2 + 0.05, d, W - 0.12, Hd - 0.3, { ry }); }
        { const [c, d] = P(cx, 0.09); D('stainless', c, y0 + 1.05, d, W - 0.3, 0.035, 0.035, ry); }
      } else {
        { const [c, d] = P(cx, 0.03); D(o.mat || 'wood', c, y0 + Hd / 2, d, W - 0.02, Hd, 0.045, ry, { tile: 1.2 }); }
        const lite = cx + (n === 2 ? (i ? -0.24 : 0.24) : 0.24);
        if (!o.solidLeaf) { const [c, d] = P(lite, 0.054); const f0 = R() * 0.7; Q('art', subUV(ART[o.view || 'classroom'], f0, f0 + 0.18), c, y0 + 1.45, d, 0.16, 0.75, ry); D('alu', c, y0 + 1.45, d - 0.0, 0.2, 0.79, 0.006, ry); }
        const hx = n === 2 ? cx + (i ? -W / 2 + 0.12 : W / 2 - 0.12) : cx - W / 2 + 0.12;
        { const [c, d] = P(hx, 0.08); D('stainless', c, y0 + 1.02, d, 0.14, 0.025, 0.025, ry); }
        { const [c, d] = P(cx, 0.055); D('stainless', c, y0 + 0.14, d, W - 0.12, 0.25, 0.006, ry); }
      }
    }
    if (o.sign) { const [a, b] = P(TW / 2 + 0.38, 0.012); Q('signs', o.sign, a, y0 + 1.55, b, 0.4, 0.25, ry); }
    if (o.exit) { const [a, b] = P(0, 0.08); D('white', a, y0 + Hd + 0.32, b, 0.38, 0.18, 0.06, ry); const [c, d] = P(0, 0.112); Q('signsGlow', SG.exit(), c, y0 + Hd + 0.32, d, 0.34, 0.13, ry); }
  }
  function elevator(x, z, fx, fz, y0, floor) {
    const ry = ryOf(fx, fz), P = (lx, lz) => rot(x, z, ry, lx, lz);
    for (const cx of [-0.85, 0.85]) {
      { const [a, b] = P(cx, 0.03); D('stainless', a, y0 + 1.1, b, 1.25, 2.3, 0.05, ry); }
      for (const s of [-1, 1]) { const [a, b] = P(cx + s * 0.27, 0.06); D('stainless', a, y0 + 1.07, b, 0.52, 2.12, 0.02, ry); }
      { const [a, b] = P(cx, 0.062); D('blackMetal', a, y0 + 1.07, b, 0.012, 2.12, 0.02, ry); }
      { const [a, b] = P(cx, 0.05); D('blackMetal', a, y0 + 2.42, b, 0.32, 0.12, 0.03, ry); }
    }
    { const [a, b] = P(0, 0.04); D('stainless', a, y0 + 1.1, b, 0.12, 0.3, 0.02, ry); D('light', a, y0 + 1.15, b, 0.04, 0.04, 0.05, ry); }
    { const [a, b] = P(0, 0.015); Q('signs', SG.elevator(floor), a, y0 + 1.65, b, 0.16, 0.2, ry); }
  }
  function wallCase(x, z, fx, fz, y0 = 0, w = 1.8) { // shallow lit wall showcase with models
    const ry = ryOf(fx, fz), P = (lx, lz) => rot(x, z, ry, lx, lz);
    { const [a, b] = P(0, 0.025); D('accent', a, y0 + 1.5, b, w + 0.1, 1.3, 0.05, ry); }
    { const [a, b] = P(0, 0.2); D('wood', a, y0 + 0.88, b, w + 0.1, 0.08, 0.4, ry); D('wood', a, y0 + 2.12, b, w + 0.1, 0.1, 0.4, ry); D('light', a, y0 + 2.065, b, w - 0.1, 0.012, 0.25, ry); }
    { const [a, b] = P(0, 0.4); K.plane('glass', a, y0 + 1.5, b, w, 1.15, { ry }); }
    for (const s of [-1, 1]) { const [a, b] = P(s * w / 2, 0.2); K.plane('glass', a, y0 + 1.5, b, 0.36, 1.15, { ry: ry + Math.PI / 2 }); }
    { const [a, b] = P(0, 0.2); D('glass', a, y0 + 1.42, b, w - 0.04, 0.012, 0.34, ry); }
    // models: rocket stack, wing, sample discs
    const k = Math.floor(R() * 3);
    for (let i = 0; i < 4; i++) {
      const lx = -w / 2 + 0.3 + i * (w - 0.6) / 3, [a, b] = P(lx, 0.2), sy = i % 2 ? y0 + 1.43 : y0 + 0.93;
      if (k === 0) { cyl('white', a, sy + 0.18, b, 0.035, 0.36, 8); K.add('blackMetal', new THREE.ConeGeometry(0.035, 0.08, 8), M4(a, sy + 0.4, b)); }
      else if (k === 1) { K.add('stainless', new THREE.BoxGeometry(0.3, 0.015, 0.1), M4(a, sy + 0.12, b, 0, ry + 0.4, 0.15)); cyl('steelDk', a, sy + 0.05, b, 0.01, 0.1, 6); }
      else { for (let j = 0; j < 3; j++) K.add(['gold', 'stainless', 'red'][j], new THREE.CylinderGeometry(0.04, 0.04, 0.012, 12), M4(a + (j - 1) * 0.1 * Math.cos(ry), sy + 0.02, b - (j - 1) * 0.1 * Math.sin(ry))); }
    }
    K.solid(...P(0, 0.2), w + 0.1, 0.42, { ry, y0: y0 + 0.82, y1: y0 + 2.2 });
  }
  function board(x, z, fx, fz, y0 = 0) {
    const ry = ryOf(fx, fz), [a, b] = rot(x, z, ry, 0, 0.02), [c, d] = rot(x, z, ry, 0, 0.035);
    D('alu', a, y0 + 1.5, b, 2.06, 1.06, 0.03, ry); Q('art', ART.flyers, c, y0 + 1.5, d, 2.0, 1.0, ry);
  }
  function tv(x, z, fx, fz, y0 = 0, uv = ART.screen1, w = 1.3) {
    const ry = ryOf(fx, fz), [a, b] = rot(x, z, ry, 0, 0.05), [c, d] = rot(x, z, ry, 0, 0.081);
    D('blackMetal', a, y0 + 1.75, b, w, w * 0.5625, 0.06, ry); Q('screen', uv, c, y0 + 1.75, d, w - 0.06, w * 0.5625 - 0.06, ry);
  }
  function fountain(x, z, fx, fz, y0 = 0) {
    const ry = ryOf(fx, fz), P = (lz) => rot(x, z, ry, 0, lz);
    { const [a, b] = P(0.2); D('stainless', a, y0 + 0.88, b, 0.46, 0.22, 0.4, ry); }
    { const [a, b] = P(0.06); D('stainless', a, y0 + 1.5, b, 0.36, 0.7, 0.12, ry); }
    { const [a, b] = P(0.125); D('blackMetal', a, y0 + 1.62, b, 0.2, 0.12, 0.005, ry); }
    K.solid(...P(0.2), 0.46, 0.4, { ry, y0: y0 + 0.7, y1: y0 + 1.0 });
  }
  function extinguisher(x, z, fx, fz, y0 = 0) { const ry = ryOf(fx, fz), [a, b] = rot(x, z, ry, 0, 0.06); D('red', a, y0 + 1.25, b, 0.32, 0.6, 0.12, ry); }
  function baseboard(x0, z0, x1, z1, y0 = 0) { const L = Math.hypot(x1 - x0, z1 - z0); D('rubber', (x0 + x1) / 2, y0 + 0.05, (z0 + z1) / 2, L, 0.1, 0.014, ryAlong((x1 - x0) / L, (z1 - z0) / L)); }

  // ---------- railings & stairs
  function rail(x0, z0, x1, z1, y) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.08) return;
    const ux = (x1 - x0) / L, uz = (z1 - z0) / L, ry = ryAlong(ux, uz), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const n = Math.max(1, Math.round(L / 1.5)), pw = L / n;
    for (let i = 0; i < n; i++) { const t = -L / 2 + pw * (i + 0.5); K.plane('glass', cx + ux * t, y + 0.56, cz + uz * t, pw - 0.03, 0.92, { ry }); }
    D('stainless', cx, y + 1.06, cz, L, 0.05, 0.07, ry);
    D('stainless', cx, y + 0.05, cz, L, 0.1, 0.08, ry);
    K.solid(cx, cz, L, 0.14, { ry, y0: y, y1: y + 1.15 });
  }
  function railLine(x0, z0, x1, z1, y, gaps = []) {
    const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, at = (s) => [x0 + ux * s, z0 + uz * s];
    let cur = 0;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > cur) rail(...at(cur), ...at(a), y); cur = Math.max(cur, b); }
    if (cur < L) rail(...at(cur), ...at(L), y);
  }
  function srail(xa, za, ya, xb, zb, yb) {
    const Lh = Math.hypot(xb - xa, zb - za), ux = (xb - xa) / Lh, uz = (zb - za) / Lh, ry = ryAlong(ux, uz);
    quad4('glass', [xa, ya + 0.1, za], [xb, yb + 0.1, zb], [xb, yb + 0.98, zb], [xa, ya + 0.98, za]);
    D('stainless', (xa + xb) / 2, (ya + yb) / 2 + 1.06, (za + zb) / 2, Math.hypot(Lh, yb - ya), 0.05, 0.07, ry, { rz: Math.atan2(yb - ya, Lh) });
    const n = Math.ceil(Lh / 0.35);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, yy = ya + (yb - ya) * t; K.solid(xa + (xb - xa) * t, za + (zb - za) * t, Lh / n + 0.03, 0.14, { ry, y0: yy - 0.4, y1: yy + 1.15 }); }
  }
  function flight(x0, z0, dx, dz, w, n, rise, run, y0) {
    const top = K.stairs('tread', x0, z0, dx, dz, w, n, rise, run, y0, { tile: 1.2 });
    const L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, px = -uz, pz = ux, ry = ryAlong(ux, uz);
    for (let i = 0; i < n; i++) { const s = run * i + 0.03; D('rubber', x0 + ux * s, y0 + (i + 1) * rise + 0.004, z0 + uz * s, 0.05, 0.01, w - 0.04, ry); }
    const runL = run * n, riseL = rise * n, ang = Math.atan2(riseL, runL), len = Math.hypot(runL, riseL);
    for (const s of [-1, 1]) D('steel', x0 + ux * runL / 2 + px * s * (w / 2 + 0.04), y0 + riseL / 2 - 0.12, z0 + uz * runL / 2 + pz * s * (w / 2 + 0.04), len + 0.25, 0.46, 0.07, ry, { rz: ang });
    const hw = w / 2 + 0.07, ex = x0 + ux * runL, ez = z0 + uz * runL, yt = top.y - 2 * rise - 0.02;
    quad4('white', [x0 + px * hw, y0 - 0.02, z0 + pz * hw], [x0 - px * hw, y0 - 0.02, z0 - pz * hw], [ex - px * hw, yt, ez - pz * hw], [ex + px * hw, yt, ez + pz * hw]);
    for (const s of [-1, 1]) { const ox = px * s * (w / 2 - 0.05), oz = pz * s * (w / 2 - 0.05); srail(x0 + ox, z0 + oz, y0 + rise, ex + ox, ez + oz, top.y); }
    return top;
  }
  function landing(x0, z0, x1, z1, y) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.abs(x1 - x0), d = Math.abs(z1 - z0);
    D('tread', cx, y - 0.15, cz, w, 0.3, d, 0, { tile: 1.2 });
    D('white', cx, y - 0.36, cz, w + 0.08, 0.12, d + 0.08);
    K.walkable([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y, 0.3);
  }

  // ================================================================ KURZ ATRIUM shell
  K.floor('terrazzo', ATRIUM, 0, { tile: 2.5 });
  // where a line x = v (axis 0) or z = v (axis 1) enters and leaves the atrium plan
  const chord = (axis, v) => {
    const out = [];
    for (let i = 0; i < ATRIUM.length; i++) { const a = ATRIUM[i], b = ATRIUM[(i + 1) % ATRIUM.length]; if ((a[axis] > v) !== (b[axis] > v)) out.push(a[1 - axis] + (b[1 - axis] - a[1 - axis]) * (v - a[axis]) / (b[axis] - a[axis])); }
    return out.sort((p, q) => p - q);
  };
  // control joints in the polished floor
  for (let x = XW + 3.6; x < 82; x += 3.6) { const c = chord(0, x); if (c.length === 2) D('joint', x, 0.002, (c[0] + c[1]) / 2, 0.022, 0.003, c[1] - c[0] - 0.3); }
  for (let z = ZN + 3.6; z < ZS - 0.5; z += 3.6) { const c = chord(1, z); if (c.length === 2) D('joint', (c[0] + c[1]) / 2, 0.0025, z, c[1] - c[0] - 0.3, 0.003, 0.022); }
  // glazed roof: sky panels in a white steel grid
  K.ceiling('skyRoof', ATRIUM, TOP, { tile: 24 }); K.solidPoly(ATRIUM, TOP, TOP + 0.5);
  for (let x = XW + 1.5; x < 82; x += 1.5) { const c = chord(0, x); if (c.length === 2) D('steel', x, TOP - 0.06, (c[0] + c[1]) / 2, 0.06, 0.1, c[1] - c[0]); }
  for (let z = ZN + 2.4; z < ZS - 0.3; z += 2.4) { const c = chord(1, z); if (c.length === 2) D('steel', (c[0] + c[1]) / 2, TOP - 0.09, z, c[1] - c[0], 0.14, 0.09); }
  // north (exterior) wall: tall paired windows on each level toward Stadium Ave
  const winX = [47.5, 53.5, 59.5], winY = [[0.9, 4.2], [6.3, 9.9], [11.5, 15.3]], wo = [];
  for (const wx of winX) wo.push({ a: wx - XW + 0.15 - 1.5, b: wx - XW + 0.15 + 1.5, y0: winY[0][0], y1: winY[2][1] });
  K.wall('brick', XW - 0.15, ZN, G0[0] + 0.35, ZN, { h: TOP, t: 0.3, openings: wo, tile: 1.6 });
  for (const wx of winX) for (let i = 0; i < 2; i++) D('brick', wx, (winY[i][1] + winY[i + 1][0]) / 2, ZN, 3.0, winY[i + 1][0] - winY[i][1], 0.3, 0, { tile: 1.6 });
  for (const wx of winX) for (const [y0, y1] of winY) {
    K.plane('glassWin', wx, (y0 + y1) / 2, ZN, 3.0, y1 - y0);
    D('alu', wx, (y0 + y1) / 2, ZN + 0.05, 0.07, y1 - y0, 0.1); D('alu', wx, (y0 + y1) / 2, ZN + 0.05, 3.0, 0.06, 0.1);
    D('limestone', wx, y0 - 0.06, ZN + 0.14, 3.2, 0.12, 0.32);
    D('limestone', wx, y1 + 0.11, ZN + 0.165, 3.3, 0.22, 0.04);
    for (const s of [-1, 1]) D('alu', wx + s * 1.47, (y0 + y1) / 2, ZN + 0.06, 0.06, y1 - y0, 0.12);
  }
  // west brick wall with the doorway to the main corridor (LED wall above it); limestone-panel south wall; brick by the nose
  K.wall('brick', XW, ZS + 0.15, XW, ZN - 0.15, { h: TOP, t: 0.3, tile: 1.6, openings: [{ a: ZS + 0.15 - 1.6, b: ZS + 0.15 + 1.6, y0: 0, y1: 2.55 }] });
  for (const [z0, z1] of [[-6.95, -6.75], [-3.25, -1.75], [1.75, ZS - 0.15]]) D('limestone', XW + 0.165, 1.26, (z0 + z1) / 2, 0.03, 0.22, z1 - z0);
  for (const [x0, x1] of [[XW + 0.15, 46], [49, 52], [55, 58], [61, G0[0]]]) D('limestone', (x0 + x1) / 2, 1.26, ZN + 0.165, x1 - x0, 0.22, 0.03);
  for (const s of [-1, 1]) D('limestone', XW + 0.17, 1.27, s * 1.68, 0.06, 2.54, 0.16);
  K.wall('cream', E1[0] + 0.2, ZS, XW - 0.15, ZS, { h: TOP, t: 0.3, tile: 3 });
  K.wall('brick', G1[0] + 0.15, G1[1] - 0.2, E1[0], E1[1], { h: TOP, t: 0.3, tile: 1.6 });
  // ---- the NE glass curtain wall (inner face) with mullions aligned to the exterior's 1.5 m grid
  const gcx = (G0[0] + G1[0]) / 2, gcz = (G0[1] + G1[1]) / 2, gw = Math.hypot(G1[0] - G0[0], G1[1] - G0[1]), gry = ryAlong(GD[0], GD[1]);
  K.plane('glassWin', gcx, TOP / 2, gcz, gw, TOP, { ry: gry });
  K.solid(gcx, gcz, gw + 0.4, 0.3, { ry: gry, y0: 0, y1: TOP });
  const tD0 = GL / 2 - 3.5, tD1 = GL / 2 + 3.5;
  for (let k = 0; k < 24; k++) {
    const t = GL - 1.5 * k; if (t < T0 + 0.05 || t > T1 - 0.05) continue;
    const [mx, mz] = gpt(t, GIN + 0.09), inDoor = t > tD0 + 0.1 && t < tD1 - 0.1;
    D('steel', mx, inDoor ? (TOP + 3.3) / 2 : TOP / 2, mz, 0.09, inDoor ? TOP - 3.3 : TOP, 0.18, gry);
  }
  for (const y of [0.1, 3.3, 5.4, 8.0, 10.6, 13.1, 15.6]) { const [mx, mz] = [gcx + GI[0] * 0.09, gcz + GI[1] * 0.09]; D('steel', mx, y, mz, gw, y < 0.2 ? 0.2 : 0.12, 0.18, gry); }
  // entrance: two pairs of automatic sliding doors
  for (let i = 0; i <= 4; i++) { const [mx, mz] = gpt(tD0 + i * 1.75, GIN + 0.1); D('steel', mx, 1.65, mz, 0.1, 3.3, 0.2, gry); }
  for (let i = 0; i < 4; i++) { const [mx, mz] = gpt(tD0 + 0.875 + i * 1.75, GIN + 0.12); D('stainless', mx, 1.0, mz, 1.2, 0.04, 0.04, gry); D('steel', mx, 0.1, mz, 1.65, 0.16, 0.08, gry); }
  { const [mx, mz] = gpt(GL / 2, GIN + 1.4); D('rubber', mx, 0.006, mz, 7.2, 0.012, 2.4, gry); }
  { const [mx, mz] = gpt(GL / 2, GIN + 0.12); D('steel', mx, 3.6, mz, 7.4, 0.5, 0.25, gry); }

  // ---- balconies (levels 2 & 3), fascias, soffits with downlights, railings
  for (const L of [L2, L3]) {
    K.floor('terrazzo', BALC, L, { tile: 2.5 }); K.walkable(BALC, L, SLAB);
    K.ceiling('white', BALC, L - SLAB);
    D('white', XB + 0.05, L - 0.33, (ZN + ZB) / 2, 0.1, 0.74, ZB - ZN);
    D('white', (XB + GB[0]) / 2, L - 0.33, ZB - 0.05, GB[0] - XB, 0.74, 0.1);
    D('light', XB + 0.04, L - 0.71, (ZN + ZB) / 2, 0.06, 0.02, ZB - ZN - 0.4);
    D('light', (XB + GB[0]) / 2, L - 0.71, ZB - 0.04, GB[0] - XB - 0.4, 0.02, 0.06);
    for (let z = ZN + 1.5; z < ZS - 0.5; z += 3) for (const x of [45.6, 48.4]) D('light', x, L - SLAB - 0.012, z, 0.2, 0.02, 0.2);
    for (let x = XB + 1.5; x < 79.5; x += 3) for (const z of [5.1, 8.1]) D('light', x, L - SLAB - 0.012, z, 0.2, 0.02, 0.2);
    baseboard(XW + 0.15, ZN + 0.16, XW + 0.15, ZS - 0.16, L); baseboard(XW + 0.16, ZS - 0.15, E1[0], ZS - 0.15, L); baseboard(XW + 0.16, ZN + 0.15, G0[0], ZN + 0.15, L);
  }
  baseboard(XW + 0.15, ZN + 0.16, XW + 0.15, -1.6, 0); baseboard(XW + 0.15, 1.6, XW + 0.15, ZS - 0.16, 0); baseboard(XW + 0.16, ZS - 0.15, E1[0], ZS - 0.15, 0); baseboard(XW + 0.16, ZN + 0.15, G0[0], ZN + 0.15, 0);
  // level-2 rails (gaps: grand stair arrival, stair to level 3)
  railLine(XB - 0.06, ZN + 0.12, XB - 0.06, ZB + 0.06, L2, [[-2 - (ZN + 0.12), 1.0 - (ZN + 0.12)]]);
  const BX0 = 55, BX1 = 57.4, bgap = [BX0 - (XB - 0.06), BX1 - (XB - 0.06)]; // the two crossing walkways
  railLine(XB - 0.06, ZB + 0.06, GB[0] - 0.15, ZB + 0.06, L2, [bgap, [63.7 - (XB - 0.06), 66.4 - (XB - 0.06)]]);
  railLine(XB - 0.06, ZN + 0.12, XB - 0.06, ZB + 0.06, L3, [[-14.6 - (ZN + 0.12), -12.12 - (ZN + 0.12)]]);
  railLine(XB - 0.06, ZB + 0.06, GB[0] - 0.15, ZB + 0.06, L3, [bgap]);
  // exposed concrete walkways crossing the atrium on levels 2 and 3
  for (const L of [L2, L3]) {
    const cx = (BX0 + BX1) / 2, cz = (ZN + ZB) / 2, len = ZB - ZN;
    D('concreteExp', cx, L - 0.26, cz, BX1 - BX0, 0.5, len - 0.02, 0, { tile: 2 });
    K.floor('terrazzo', [[BX0, ZN], [BX1, ZN], [BX1, ZB], [BX0, ZB]], L + 0.002, { tile: 2.5 });
    K.walkable([[BX0, ZN], [BX1, ZN], [BX1, ZB + 0.12], [BX0, ZB + 0.12]], L, SLAB);
    railLine(BX0 + 0.06, ZN + 0.16, BX0 + 0.06, ZB + 0.06, L); railLine(BX1 - 0.06, ZN + 0.16, BX1 - 0.06, ZB + 0.06, L);
    for (let z = ZN + 1.8; z < ZB - 0.5; z += 3) D('light', cx, L - 0.52, z, 0.22, 0.02, 0.22);
    door(cx, ZN + 0.15, 0, 1, { y: L, mat: 'steel', solidLeaf: true });
  }
  // exposed ductwork under the balconies and beside the glazed roof
  const duct = (x0, z0, x1, z1, y, rad, m = 'duct') => {
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = Math.hypot(x1 - x0, z1 - z0);
    K.cyl(m, (x0 + x1) / 2, y, (z0 + z1) / 2, rad, rad, len, { seg: 10, solid: false, rx: along ? 0 : Math.PI / 2, rz: along ? Math.PI / 2 : 0 });
    for (let s = 1; s < len - 0.5; s += 2.4) { const px = x0 + (x1 - x0) * s / len, pz = z0 + (z1 - z0) * s / len; K.cyl('joint', px, y, pz, rad + 0.015, rad + 0.015, 0.05, { seg: 10, solid: false, rx: along ? 0 : Math.PI / 2, rz: along ? Math.PI / 2 : 0 }); }
  };
  for (const L of [L2, L3]) { duct(49, ZN + 0.4, 49, ZB - 0.4, L - SLAB - 0.22, 0.2); duct(XB + 0.6, 6.6, 78.6, 6.6, L - SLAB - 0.24, 0.22); }
  duct(44.55, ZN + 0.4, 44.55, ZS - 0.4, TOP - 1.1, 0.3); duct(45.3, ZS - 0.55, 79.4, ZS - 0.55, TOP - 1.1, 0.3);
  duct(44.5, ZS - 0.3, 79.4, ZS - 0.3, TOP - 1.55, 0.05, 'red');

  // ---- monumental open stair: ground -> level 2 along the south balcony (two flights, mid landing)
  flight(53, 2.2, 1, 0, 2.8, 15, 0.18, 0.29, 0);
  landing(57.35, 0.8, 59.35, 3.6, 2.7); rail(57.35, 0.85, 59.35, 0.85, 2.7); rail(57.35, 3.55, 59.35, 3.55, 2.7);
  flight(59.35, 2.2, 1, 0, 2.8, 15, 0.18, 0.29, 2.7);
  landing(63.7, 0.8, 66.4, 3.6, L2); rail(63.7, 0.85, 66.35, 0.85, L2); rail(66.35, 0.85, 66.35, 3.6, L2);
  // level 2 -> level 3 along the west balcony edge
  const r23 = (L3 - L2) / 28;
  landing(50, -2, 52.4, 1.0, L2); rail(52.35, -2, 52.35, 0.95, L2); rail(50, 0.95, 52.35, 0.95, L2);
  flight(51.2, -2, 0, -1, 2.4, 14, r23, 0.29, L2);
  landing(50, -8.06, 52.4, -6.06, L2 + 14 * r23); rail(50.05, -8.06, 50.05, -6.06, L2 + 14 * r23); rail(52.35, -8.06, 52.35, -6.06, L2 + 14 * r23);
  flight(51.2, -8.06, 0, -1, 2.4, 14, r23, 0.29, L2 + 14 * r23);
  landing(50, -14.6, 52.4, -12.12, L3); rail(52.35, -14.55, 52.35, -12.12, L3); rail(50, -14.55, 52.35, -14.55, L3);

  // ---- atrium roof structure: exposed white steel beams, skylight slots, big drum pendants
  for (const z of [-17, -12, -7, -2, 3, 8]) { const xe = Math.min(gpt(tAtZ(z), GIN)[0], z > 5.5 ? E1[0] + (G1[0] - E1[0]) * (ZS - z) / (ZS - G1[1]) : 1e9) - 0.2; D('steel', (XW + xe) / 2, TOP - 0.35, z, xe - XW, 0.7, 0.3); }
  for (const [px, pz] of [[55.5, -4.5], [70, 0], [56, -18], [75, -1.5]]) { cyl('cable', px, (TOP + 13.6) / 2, pz, 0.01, TOP - 13.6, 4); K.cyl('white', px, 13.4, pz, 0.75, 0.75, 0.4, { seg: 20, solid: false, open: true }); K.cyl('light', px, 13.22, pz, 0.72, 0.72, 0.03, { seg: 20, solid: false }); }

  // ================================================================ exhibits
  // ---- Apollo 1 command module replica, hanging in re-entry attitude
  {
    const M = M4(65.8, 8.3, -6.4, 0.42, 0.7, 0.22);
    const body = [[1.96, 0.1], [1.99, 0.18], [1.98, 0.28], [1.93, 0.38], [1.6, 0.94], [1.2, 1.63], [0.8, 2.32], [0.52, 2.8], [0.47, 3.0], [0.42, 3.18], [0.34, 3.34], [0.001, 3.36]];
    const lg = new THREE.LatheGeometry(body.map(([r, h]) => new THREE.Vector2(r, h)), 36), p = lg.attributes.position, uv = lg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, (p.getY(i) - 0.1) / 3.26);
    K.add('cm', lg, M);
    const sh = [[0.001, -0.24], [0.7, -0.2], [1.3, -0.1], [1.7, 0.0], [1.92, 0.07], [1.97, 0.11]];
    K.add('cmShield', new THREE.LatheGeometry(sh.map(([r, h]) => new THREE.Vector2(r, h)), 36), M);
    K.add('steelDk', new THREE.TorusGeometry(1.965, 0.035, 4, 36), M.clone().multiply(M4(0, 0.12, 0, Math.PI / 2)));
    const onCone = (phi, h, w, hh, d, mat) => { const r = 1.93 - 0.5826 * (h - 0.38) + d / 2; K.add(mat, new THREE.BoxGeometry(w, hh, d), M.clone().multiply(M4(r * Math.sin(phi), h, r * Math.cos(phi), -0.527, phi, 0))); };
    onCone(0, 1.35, 0.8, 0.85, 0.05, 'stainless'); onCone(0, 1.35, 0.5, 0.5, 0.07, 'steelDk');
    for (let k = 0; k < 4; k++) onCone(k * Math.PI / 2 + Math.PI / 4, 2.05, 0.24, 0.24, 0.14, 'steelDk');
    onCone(Math.PI, 1.0, 0.45, 0.3, 0.06, 'steelDk');
    const v = new THREE.Vector3();
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.3; v.set(0.95 * Math.sin(a), 2.25, 0.95 * Math.cos(a)).applyMatrix4(M); cyl('cable', v.x, (v.y + TOP) / 2, v.z, 0.012, TOP - v.y, 4); }
  }
  // ---- Boeing X-20 Dyna-Soar replica (10.8 m long, 6.3 m span, tip fins), flying toward the NE glass
  {
    const M = M4(61, 13.0, -12.5, 0.12, Math.atan2(0.6, 0.8), 0.07);
    const wing = new THREE.Shape([new THREE.Vector2(5.4, 0), new THREE.Vector2(-4.25, 3.17), new THREE.Vector2(-5.35, 3.17), new THREE.Vector2(-5.1, 0), new THREE.Vector2(-5.35, -3.17), new THREE.Vector2(-4.25, -3.17)]);
    const wg = new THREE.ExtrudeGeometry(wing, { depth: 0.3, bevelEnabled: false }); wg.rotateX(-Math.PI / 2); wg.translate(0, -0.15, 0);
    K.add('x20', wg, M);
    const fus = new THREE.LatheGeometry([[0.001, -5.25], [0.5, -5.25], [0.62, -4], [0.66, -1], [0.6, 1.5], [0.45, 3.5], [0.25, 4.8], [0.08, 5.35], [0.001, 5.45]].map(([r, h]) => new THREE.Vector2(r, h)), 16);
    fus.rotateZ(-Math.PI / 2); fus.scale(1, 0.62, 1); fus.translate(0, 0.12, 0);
    K.add('x20', fus, M);
    for (const s of [-1, 1]) {
      const fin = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-5.35, -0.25), new THREE.Vector2(-3.9, 0), new THREE.Vector2(-4.65, 1.25), new THREE.Vector2(-5.55, 1.25)]), { depth: 0.06, bevelEnabled: false });
      fin.translate(0, 0, s * 3.17 - 0.03); K.add('x20', fin, M);
      K.add('steelDk', new THREE.BoxGeometry(0.5, 0.04, 2.0), M.clone().multiply(M4(-5.4, -0.05, s * 1.8, 0, 0, 0.1)));
    }
    K.add('blackMetal', new THREE.BoxGeometry(1.0, 0.16, 0.52), M.clone().multiply(M4(3.3, 0.42, 0, 0, 0, -0.18)));
    K.add('stainless', new THREE.BoxGeometry(9.5, 0.02, 0.9), M.clone().multiply(M4(-0.2, -0.17, 0)));
    const v = new THREE.Vector3();
    for (const [lx, lz] of [[2.5, 0], [-3.2, 2.2], [-3.2, -2.2]]) { v.set(lx, 0.3, lz).applyMatrix4(M); cyl('cable', v.x, (v.y + TOP) / 2, v.z, 0.012, TOP - v.y, 4); }
  }
  // ---- Apollo 17 lunar sample and the Lafayette (Mars) meteorite in pedestal cases
  const exhibitCase = (x, z, card, rockMat, rs, f) => {
    const ry = ryOf(f[0], f[1]);
    D('blackMetal', x, 0.5, z, 0.62, 1.0, 0.62, ry); D('stainless', x, 1.01, z, 0.66, 0.02, 0.66, ry);
    D('glass', x, 1.3, z, 0.5, 0.56, 0.5, ry); D('stainless', x, 1.59, z, 0.52, 0.02, 0.52, ry);
    cyl('stainless', x, 1.06, z, 0.06, 0.09, 12); D('light', x, 1.57, z, 0.2, 0.01, 0.2, ry);
    const rk = new THREE.IcosahedronGeometry(rs, 1), rp = rk.attributes.position;
    for (let i = 0; i < rp.count; i++) { const k = 0.8 + 0.4 * Math.abs(Math.sin(rp.getX(i) * 91 + rp.getZ(i) * 47)); rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k * 0.7, rp.getZ(i) * k); }
    K.add(rockMat, rk, M4(x, 1.12 + rs * 0.5, z));
    const [cx, cz] = rot(x, z, ry, 0, 0.33); Q('art', card, cx, 0.86, cz, 0.42, 0.26, ry, -0.6);
    K.solid(x, z, 0.66, 0.66, { ry, y0: 0, y1: 1.6 });
    stand(...rot(x, z, ry, 0.25, 1.0), ry + Math.PI - 0.2); if (R() < 0.7) stand(...rot(x, z, ry, -0.4, 0.95), ry + Math.PI + 0.3);
  };
  // the curved floor-to-ceiling exhibit on the first floor, with the Apollo 17 lunar sample at its centre
  {
    const za = -19.05, zb = -6.95, hx = (z) => 44.45 + 1.95 * ((z + 13) / 6.05) ** 2, n = 16, len0 = zb - za;
    for (let i = 0; i < n; i++) {
      const z0 = za + len0 * i / n, z1 = za + len0 * (i + 1) / n, x0 = hx(z0), x1 = hx(z1), len = Math.hypot(x1 - x0, z1 - z0);
      const ux = (x1 - x0) / len, uz = (z1 - z0) / len, nx = uz, nz = -ux, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ra = ryAlong(ux, uz);
      D('blackMetal', cx, 2.45, cz, len + 0.03, 4.9, 0.08, ra);
      Q('artLit', subUV(ART.exhibit, (zb - z1) / len0, (zb - z0) / len0), cx + nx * 0.055, 2.55, cz + nz * 0.055, len + 0.006, 4.5, ryOf(nx, nz));
      D('stainless', cx + nx * 0.06, 0.14, cz + nz * 0.06, len + 0.02, 0.28, 0.06, ra);
      D('light', cx + nx * 0.12, 4.86, cz + nz * 0.12, len, 0.04, 0.08, ra);
      K.solid(cx, cz, len + 0.03, 0.2, { ry: ra, y0: 0, y1: 4.9 });
    }
    D('blackMetal', (XW + 0.15 + hx(zb)) / 2, 2.45, zb, hx(zb) - XW - 0.15, 4.9, 0.08); K.solid((XW + 0.15 + hx(zb)) / 2, zb, hx(zb) - XW - 0.15, 0.14, { y0: 0, y1: 4.9 });
  }
  exhibitCase(45.35, -13, ART.moonCard, 'rock', 0.035, [1, 0]);
  // Apollo 1 memorial lectern under the capsule
  { const x = 63.4, z = -9.0, ry = ryOf(0.45, 0.89); D('steelDk', x, 0.55, z, 0.12, 1.1, 0.12, ry); const [a, b] = rot(x, z, ry, 0, 0.05); D('steelDk', a, 1.12, b, 0.7, 0.04, 0.42, ry, { rx: 0.45 }); const [c, d] = rot(x, z, ry, 0, 0.06); Q('art', ART.apollo1, c, 1.145, d, 0.64, 0.32, ry, -Math.PI / 2 + 0.45); K.solidCircle(x, z, 0.3, 0, 1.2); stand(...rot(x, z, ry, 0.1, 0.85), ry + Math.PI); }
  // digital directory kiosk near the entrance
  { const x = 69.6, z = -2.4, ry = ryOf(0.86, -0.5); D('blackMetal', x, 0.85, z, 0.62, 1.7, 0.12, ry); const [a, b] = rot(x, z, ry, 0, 0.062); Q('screen', ART.directory, a, 1.15, b, 0.52, 0.52, ry); D('blackMetal', x, 0.02, z, 0.7, 0.04, 0.45, ry); K.solid(x, z, 0.62, 0.2, { ry, y0: 0, y1: 1.7 }); }
  studyTable(71.0, 1.0, 0, { occ: 0.75, mat: 'fabGold' }); studyTable(75.0, 1.2, 0, { occ: 0.75 });
  // west brick wall: LED video wall over the corridor doorway, atrium lettering, national-medals portraits
  {
    const fx = XW + 0.16, ry = Math.PI / 2;
    D('white', fx + 0.02, 3.75, 0, 0.05, 2.42, 4.34);
    K.plane('led', fx + 0.052, 3.75, 0, 4.2, 2.3, { ry });
    let tl = 0; K.onUpdate((dt) => { tl += dt; ledTex.offset.x = (Math.floor(tl / 7) % 3) / 3; });
    Q('artFlat', ART.kurzLetters, fx + 0.05, 3.72, -4.6, 4.4, 1.1, ry);
    Q('artFlat', ART.medals, fx + 0.02, 1.95, 3.1, 2.0, 1.5, ry);
    for (const [L, fl] of [[0, 1], [L2, 2], [L3, 3]]) elevator(fx, -5.0, 1, 0, L, fl);
    bench(XW + 0.45, 6.9, Math.PI / 2, 1.8, 0, 0.5);
    // viewing-spot sticker for the video wall
    K.add('blackMetal', new THREE.CircleGeometry(0.34, 24), M4(51.5, 0.005, 0, -Math.PI / 2));
    K.add('gold', new THREE.RingGeometry(0.2, 0.28, 24), M4(51.5, 0.008, 0, -Math.PI / 2));
    K.add('gold', new THREE.CircleGeometry(0.07, 12), M4(51.5, 0.009, 0, -Math.PI / 2));
  }
  // wood benches under the north windows
  bench(47.3, ZN + 0.42, 0, 1.8, 0, 0.5); bench(61.4, ZN + 0.42, 0, 1.6, 0, 0.5);
  // study booths along the floor-to-ceiling glass
  for (const t of [2.8, 5.6, 8.4, 11.2, 22.2, 25.0, 27.8]) {
    const [cx, cz] = gpt(t, GIN + 0.95), ry = ryAlong(GD[0], GD[1]), P = (lx, lz) => rot(cx, cz, ry, lx, lz);
    for (const s of [-1, 1]) {
      { const [a, b] = P(s * 0.72, 0); D('boothFab', a, 0.24, b, 0.5, 0.42, 1.2, ry, { tile: 0.8 }); D('blackMetal', a, 0.02, b, 0.44, 0.04, 1.14, ry); }
      { const [a, b] = P(s * 1.0, 0); D('boothFab', a, 0.84, b, 0.14, 0.82, 1.22, ry, { tile: 0.8 }); D('blackMetal', a, 1.27, b, 0.16, 0.04, 1.24, ry); }
      K.solid(...P(s * 0.78, 0), 0.62, 1.26, { ry, y0: 0, y1: 1.3 });
      if (R() < 0.82) {
        const [a, b] = P(s * 0.68, (R() - 0.5) * 0.3), face = ryOf(-s * GD[0], -s * GD[1]);
        sit(a, b, face, 0.45, { phone: 0.2, pack: 0.5 });
        if (R() < 0.7) laptop(...P(s * 0.17, (R() - 0.5) * 0.3), face, 0.745);
      }
    }
    D('wood', cx, 0.72, cz, 0.56, 0.045, 1.1, ry); D('blackMetal', cx, 0.36, cz, 0.08, 0.68, 0.5, ry);
    K.solid(cx, cz, 0.56, 1.1, { ry, y0: 0, y1: 0.75 });
  }

  // ---- level-1 doors along the atrium south wall (lecture hall ARMS 1010 in the SE wing, restrooms, studio, stair)
  const fS = ZS - 0.15;
  door(47.5, fS, 0, -1, { double: true, sign: SG.room('ARMS 1010', 'Lecture Hall') });
  door(55.0, fS, 0, -1, { sign: SG.room('Women', '', { icon: 'w' }), solidLeaf: true });
  door(57.2, fS, 0, -1, { sign: SG.room('Men', '', { icon: 'm' }), solidLeaf: true });
  fountain(59.6, fS, 0, -1);
  door(63.5, fS, 0, -1, { double: true, sign: SG.room('ARMS 1010', 'Lecture Hall') });
  door(69.8, fS, 0, -1, { sign: SG.room('ARMS 1028', 'First-Year Engineering Learning Studio') });
  door(77.6, fS, 0, -1, { sign: SG.room('Stair 2', ''), solidLeaf: true, exit: true, mat: 'steel' });
  // vending alcove
  for (const x of [72.9, 73.95]) { D('blackMetal', x, 0.93, fS - 0.42, 0.98, 1.86, 0.8); K.solid(x, fS - 0.42, 0.98, 0.8, { y0: 0, y1: 1.86 }); }
  Q('screen', ART.vending, 73.43, 1.2, fS - 0.82 - 0.005, 1.94, 1.25, Math.PI);
  // level 2 / level 3 doors (offices, studios, labs)
  const upper = {
    [L2]: { west: [[-17.2, 'ARMS 2001', 'School of Engineering Education', 1], [-12.6, 'ARMS 2005', 'Women in Engineering Program'], [-9.2, 'ARMS 2009', 'Office'], [-0.6, 'ARMS 2016', 'Conference Room'], [3.6, 'ARMS 2021', 'Office'], [7.8, 'ARMS 2027', 'Classroom']],
      south: [[49.2, 'ARMS 2040', 'Classroom'], [54.6, 'ARMS 2045', 'Minority Engineering Program', 1], [60.0, 'ARMS 2050', 'Classroom'], [66.8, 'ARMS 2055', 'Studio'], [75.8, 'ARMS 2065', 'Office']] },
    [L3]: { west: [[-17.2, 'ARMS 3001', 'School of Aeronautics and Astronautics', 1], [-12.6, 'ARMS 3005', 'Office'], [-9.2, 'ARMS 3009', 'Office'], [-0.6, 'ARMS 3016', 'Office of the Dean of Engineering', 1], [3.6, 'ARMS 3021', 'Conference Room'], [7.8, 'ARMS 3027', 'Office']],
      south: [[49.2, 'ARMS 3040', 'Lab'], [54.6, 'ARMS 3045', 'Studio'], [60.0, 'ARMS 3050', 'Lab'], [68.8, 'ARMS 3058', 'Seminar Room'], [75.8, 'ARMS 3065', 'Lab']] },
  };
  for (const L of [L2, L3]) {
    for (const [z, num, name, glass] of upper[L].west) door(XW + 0.15, z, 1, 0, { y: L, double: !!glass, glass: !!glass, sign: SG.room(num, name), view: 'office' });
    for (const [x, num, name, glass] of upper[L].south) door(x, fS, 0, -1, { y: L, double: !!glass, glass: !!glass, sign: SG.room(num, name), view: /Lab|Studio/.test(name) ? 'lab' : 'classroom' });
    extinguisher(XW + 0.15, -14.8, 1, 0, L); fountain(63.4, fS, 0, -1, L);
  }

  // ================================================================ MAIN CORRIDOR (level 1, running west from the atrium)
  const CX0 = -58, CX1 = XW, CZ = 1.6, CH = 3.6;
  K.floor('terrazzo', [[CX0, -CZ], [CX1, -CZ], [CX1, CZ], [CX0, CZ]], 0, { tile: 2.5 });
  K.floor('terrazzoDk', [[CX0, -CZ], [CX1, -CZ], [CX1, -CZ + 0.3], [CX0, -CZ + 0.3]], 0.004, { tile: 2.5 });
  K.floor('terrazzoDk', [[CX0, CZ - 0.3], [CX1, CZ - 0.3], [CX1, CZ], [CX0, CZ]], 0.004, { tile: 2.5 });
  K.ceiling('ceilTile', [[CX0, -CZ], [CX1, -CZ], [CX1, CZ], [CX0, CZ]], CH, { tile: 1.2 }); K.solidPoly([[CX0, -CZ], [CX1, -CZ], [CX1, CZ], [CX0, CZ]], CH, CH + 0.4);
  K.wall('paint', CX0 - 0.1, -CZ, CX1, -CZ, { h: CH + 0.1, t: 0.2 });
  K.wall('paint', CX0 - 0.1, CZ, -17.2, CZ, { h: CH + 0.1, t: 0.2 });
  K.wall('paint', 15.2, CZ, CX1, CZ, { h: CH + 0.1, t: 0.2 });
  K.wall('paint', CX0, -CZ - 0.1, CX0, CZ + 0.1, { h: CH + 0.1, t: 0.2 });
  baseboard(CX0, -CZ + 0.1, CX1 - 0.15, -CZ + 0.1); baseboard(CX0, CZ - 0.1, -17.2, CZ - 0.1); baseboard(15.2, CZ - 0.1, CX1 - 0.15, CZ - 0.1);
  for (let x = CX0 + 1.5; x < CX1 - 0.5; x += 3) D('light', x, CH - 0.015, 0, 0.3, 0.03, 1.2);
  // wood accent wainscot strip
  D('wood', (CX0 + CX1) / 2, 1.02, -CZ + 0.11, CX1 - CX0, 0.08, 0.02, 0, { tile: 1.2 });
  door(CX0 + 0.1, 0, 1, 0, { double: true, sign: SG.room('Stair 4', ''), exit: true, mat: 'steel', solidLeaf: true });
  const nDoors = [[40, '1021', 'Classroom'], [33, '1028', 'Classroom'], [26, '1032', 'Lab', 'lab'], [18, '1041', 'Project Room', 'lab'], [10, '1046', 'Lab', 'lab'], [2, '1055', 'Office', 'office'],
    [-6, '1061', 'Office', 'office'], [-14, '1071', 'Lab', 'lab'], [-22, '1081', 'Classroom'], [-30, '1093', 'Classroom'], [-38, '1103', 'Learning Studio'], [-46, '1109', 'Learning Studio'], [-53, '1115', 'Computer Lab', 'lab']];
  for (const [x, num, name, view] of nDoors) door(x, -CZ + 0.1, 0, 1, { sign: SG.room('ARMS ' + num, name), view: view || 'classroom', double: name === 'Learning Studio' });
  const sDoors = [[41, '1010', 'Lecture Hall', 1], [34, '1014', 'Classroom'], [27, '1018', 'Classroom'], [20, '1020', 'Lab', 0, 'lab'], [-21, '1100', 'Classroom'], [-28, '1104', 'Classroom'], [-44, '1112', 'Classroom'], [-51, '1118', 'Classroom']];
  for (const [x, num, name, dbl, view] of sDoors) door(x, CZ - 0.1, 0, -1, { sign: SG.room('ARMS ' + num, name), double: !!dbl, view: view || 'classroom' });
  door(-35, CZ - 0.1, 0, -1, { sign: SG.room('Women', '', { icon: 'w' }), solidLeaf: true });
  door(-37.4, CZ - 0.1, 0, -1, { sign: SG.room('Men', '', { icon: 'm' }), solidLeaf: true });
  // corridor furnishings between the doors
  // the patents wall by the atrium, and glass-walled labs looking onto the corridor
  Q('art', ART.patents, 36.5, 1.75, -CZ + 0.128, 4.0, 2.0, 0);
  const labWindow = (x, z, ry, uv, w, h, y) => {
    const n = [Math.sin(ry), Math.cos(ry)], a = [Math.cos(ry), -Math.sin(ry)];
    Q('art', uv, x + n[0] * 0.012, y, z + n[1] * 0.012, w, h, ry); K.plane('glassWin', x + n[0] * 0.05, y, z + n[1] * 0.05, w, h, { ry });
    for (const s of [-1, 1]) D('alu', x + n[0] * 0.05, y + s * (h / 2 + 0.03), z + n[1] * 0.05, w + 0.12, 0.06, 0.08, ry);
    for (let k = 0; k <= 3; k++) { const o = -w / 2 + (w * k) / 3; D('alu', x + a[0] * o + n[0] * 0.05, y, z + a[1] * o + n[1] * 0.05, 0.05, h, 0.08, ry); }
  };
  labWindow(14, -CZ + 0.1, 0, ART.windtunnel, 3.8, 1.6, 1.75); labWindow(-18, -CZ + 0.1, 0, ART.lab, 3.8, 1.6, 1.75);
  wallCase(-49.5, -CZ + 0.1, 0, 1);
  duct(CX0 + 0.3, -CZ + 0.34, CX1 - 0.3, -CZ + 0.34, CH - 0.24, 0.13);
  duct(CX0 + 0.3, CZ - 0.2, CX1 - 0.3, CZ - 0.2, CH - 0.14, 0.04, 'red');
  for (const x of [29.5, 6, -26, -42]) board(x, -CZ + 0.1, 0, 1);
  for (const x of [22, -2, -10, -34]) bench(x, -CZ + 0.34, 0, 1.8, 0, 0.45);
  extinguisher(-56.4, -CZ + 0.1, 0, 1); extinguisher(-0.5, -CZ + 0.1, 0, 1);
  tv(30.5, CZ - 0.1, 0, -1, 0, ART.screen2); tv(-31.5, CZ - 0.1, 0, -1, 0, ART.screen1);
  for (const x of [37.5, -24.5, -47.5]) bench(x, CZ - 0.34, Math.PI, 1.8, 0, 0.45);
  fountain(23.5, CZ - 0.1, 0, -1); fountain(-40.6, CZ - 0.1, 0, -1);
  board(-55, CZ - 0.1, 0, -1); wallCase(17.4 + 0.3, CZ - 0.1, 0, -1, 0, 1.2);
  { D('white', CX1 - 0.4, CH - 0.25, 0, 0.06, 0.18, 0.38, Math.PI / 2); Q('signsGlow', SG.exit(), CX1 - 0.435, CH - 0.25, 0, 0.34, 0.13, -Math.PI / 2); }

  // ================================================================ SOUTH COURT LOBBY (two storeys behind the curtain wall)
  const LX0 = -17.2, LX1 = 15.2, LH = 10.4, lob = [[LX0, CZ], [LX1, CZ], [LX1, ZG], [LX0, ZG]];
  K.floor('terrazzo', lob, 0, { tile: 2.5 });
  K.ceiling('white', lob, LH); K.solidPoly(lob, LH, LH + 0.4);
  K.wall('cream', LX0, CZ - 0.1, LX0, ZG + 0.15, { h: LH, t: 0.2, tile: 3 });
  K.wall('cream', LX1, CZ - 0.1, LX1, ZG + 0.15, { h: LH, t: 0.2, tile: 3 });
  K.wall('paint', LX0, CZ, LX1, CZ, { y0: CH, h: LH - CH, t: 0.2 });
  D('steel', (LX0 + LX1) / 2, CH - 0.2, CZ, LX1 - LX0, 0.4, 0.3);
  for (const x of [-9.2, 7.2]) K.cyl('steel', x, CH / 2, CZ, 0.25, 0.25, CH, { seg: 16 });
  baseboard(LX0 + 0.1, CZ, LX0 + 0.1, ZG); baseboard(LX1 - 0.1, CZ, LX1 - 0.1, ZG);
  // curtain wall (inner face), mullions on the exterior's 1.6 m grid, transoms, entrance doors
  K.plane('glassWin', (LX0 + LX1) / 2, LH / 2, ZG, LX1 - LX0, LH, { ry: Math.PI });
  K.solid((LX0 + LX1) / 2, ZG + 0.05, LX1 - LX0, 0.25, { y0: 0, y1: LH });
  for (let x = -17; x <= 15.01; x += 1.6) { const door0 = x > -4.1 && x < 2.1; D('steelDk', x, door0 ? (LH + 3) / 2 : LH / 2, ZG - 0.08, 0.08, door0 ? LH - 3 : LH, 0.16); }
  for (const y of [0.1, 3.0, 6.0, 8.6]) D('steelDk', (LX0 + LX1) / 2, y, ZG - 0.08, LX1 - LX0, 0.1, 0.16);
  for (const x of [-4, -2.5, -1, 0.5, 2]) D('steelDk', x, 1.5, ZG - 0.08, 0.1, 3.0, 0.18);
  for (const x of [-3.25, -1.75, -0.25, 1.25]) D('stainless', x, 1.0, ZG - 0.18, 1.0, 0.04, 0.04);
  D('rubber', -1, 0.006, ZG - 1.2, 6.4, 0.012, 2.0);
  // upper north wall: interior windows into level-2 classrooms, big screen, lettering
  for (const x of [-14, -9.5, 3.5, 8, 12.5]) { Q('art', ART.classroom, x, 5.6, CZ + 0.105, 3.4, 1.7, 0); K.plane('glassWin', x, 5.6, CZ + 0.13, 3.5, 1.8); D('alu', x, 4.66, CZ + 0.16, 3.6, 0.08, 0.12); D('alu', x, 6.54, CZ + 0.16, 3.6, 0.06, 0.1); }
  tv(-1, CZ + 0.1, 0, 1, 3.85, ART.screen2, 3.6);
  // the level-3 rooms looking down into the lobby
  for (const x of [-14, -9.5, -5, -0.5, 3.5, 8, 12.5]) { Q('art', ART.office, x, 8.55, CZ + 0.105, 3.4, 1.6, 0); K.plane('glassWin', x, 8.55, CZ + 0.13, 3.5, 1.7); D('alu', x, 7.66, CZ + 0.16, 3.6, 0.08, 0.12); D('alu', x, 9.44, CZ + 0.16, 3.6, 0.06, 0.1); D('alu', x, 8.55, CZ + 0.15, 0.05, 1.7, 0.08); }
  D('limestone', (LX0 + LX1) / 2, 7.2, CZ + 0.12, LX1 - LX0, 0.22, 0.04);
  labWindow(LX0 + 0.1, 5.9, Math.PI / 2, ART.windtunnel, 5.2, 2.4, 2.0);
  labWindow(LX1 - 0.1, 5.9, -Math.PI / 2, ART.lab, 5.2, 2.4, 2.0);
  for (let x = -15; x <= 13.1; x += 4) for (const z of [4.2, 7.6]) { cyl('cable', x, (LH + 7.6) / 2, z, 0.008, LH - 7.6, 3); K.cyl('steelDk', x, 7.45, z, 0.32, 0.32, 0.3, { seg: 14, solid: false, open: true }); K.cyl('light', x, 7.31, z, 0.3, 0.3, 0.02, { seg: 14, solid: false }); }
  // study tables, a counter with stools along the glass, a couple of lounge chairs
  for (const x of [-14.2, -10.2, -6.4, 4.4, 8.2, 12.2]) for (const z of [3.9, 6.4]) studyTable(x, z, 0, { occ: 0.78, mat: R() < 0.5 ? 'fabGold' : 'fabBlack' });
  for (const [x0, x1] of [[-16.8, -4.6], [2.6, 14.8]]) {
    D('wood', (x0 + x1) / 2, 1.04, ZG - 0.45, x1 - x0, 0.05, 0.5, 0, { tile: 1.2 }); D('steelDk', (x0 + x1) / 2, 0.52, ZG - 0.25, x1 - x0, 1.0, 0.06);
    K.solid((x0 + x1) / 2, ZG - 0.45, x1 - x0, 0.5, { y0: 0, y1: 1.06 });
    for (let x = x0 + 0.45; x < x1 - 0.3; x += 0.8) {
      const z = ZG - 1.05; cyl('blackMetal', x, 0.37, z, 0.03, 0.74, 6); K.cyl('fabBlack', x, 0.75, z, 0.19, 0.19, 0.05, { seg: 12, solid: false }); K.solidCircle(x, z, 0.2, 0, 0.78);
      if (R() < 0.7) { sit(x, z + 0.02, 0, 0.78); if (R() < 0.6) laptop(x, ZG - 0.55, 0, 1.065); }
    }
  }
  plant(-16.4, 2.4, 0, true); plant(14.4, 2.4, 0, true);
  group(-2.2, 6.6, 3); group(3.4, 8.1, 2); group(-15.8, 8.2, 2); group(13.9, 8.3, 2);

  // ================================================================ ATRIUM furnishing & people
  // level 1 void: study tables, round tables, lounge clusters under the balcony
  for (const [x, z] of [[54.4, -17.6], [58.4, -17.6], [54.4, -14.4], [58.4, -14.4], [54.4, -11.2], [58.4, -11.2], [62.2, -16.3]]) studyTable(x, z, 0, { occ: 0.75 });
  roundTable(63.6, -12.9); roundTable(65.0, -10.1, 3);
  studyTable(51.5, 5.8, 0, { occ: 0.8, mat: 'fabGold' }); studyTable(61.4, 5.8, 0, { occ: 0.7 }); studyTable(65.3, 5.8, 0, { occ: 0.7, mat: 'fabGold' });
  cluster(56.7, 5.8); cluster(70.1, 5.8, 0, ['fabRust', 'fabGold']); cluster(77.0, 5.8, 0, ['fabGray', 'fabGold']);
  bench(47.5, -13.5, -Math.PI / 2, 2.4, 0, 0.5); bench(47.5, 5.6, -Math.PI / 2, 2.4, 0, 0.5);
  { const [x, z] = gpt(30.0, GIN + 1.0); plant(x, z, 0, true); }
  // standing / chatting
  // people on the crossing walkways
  walk([[56.6, -18], [56.6, 2.8]], 2, { y: L2 }); walk([[55.8, -18], [55.8, 2.8]], 2, { y: L3 });
  for (const [z, L] of [[-12.4, L2], [-3.6, L2], [-9.0, L3]]) stand(55.5, z, -Math.PI / 2 + (R() - 0.5) * 0.5, L);
  for (const [z, L] of [[-7.2, L2], [-14.0, L3]]) { stand(56.9, z, Math.PI / 2, L); stand(56.9, z + 0.8, Math.PI / 2 + 0.6, L); }
  group(56.3, -7.6, 3); group(60.6, -4.6, 2); group(57.2, -2.9, 4); group(66.3, -1.9, 3); group(53.6, -8.4, 2); group(61.8, 0.6, 3); group(74.4, -3.6, 2);
  group(48.5, -2.6, 3); group(47.6, 8.6, 2); group(66.8, 8.4, 3);
  stand(46.5, -15.0, -Math.PI / 2 + 0.2); stand(46.4, -11.4, -Math.PI / 2 - 0.3);
  stand(46.3, 4.6, -Math.PI / 2); stand(46.1, 6.9, -Math.PI / 2 + 0.2);
  // people on the stairs
  stand(54.0, 1.6, Math.PI / 2, 4 * 0.18); stand(55.8, 2.8, -Math.PI / 2, 10 * 0.18); stand(60.6, 1.8, Math.PI / 2, 2.7 + 5 * 0.18); stand(51.6, -4.4, Math.PI, L2 + 9 * r23);
  // level 2
  for (const [z] of [[-18.2], [-16.8], [2.6]]) lounge(48.7, z, Math.PI / 2, 'fabGold', L2, 0.7);
  studyTable(47.8, -12.4, Math.PI / 2, { y: L2, occ: 0.75 }); studyTable(47.8, -8.6, Math.PI / 2, { y: L2, occ: 0.7, mat: 'fabGold' });
  studyTable(52.6, 5.5, 0, { y: L2, occ: 0.75 }); studyTable(69.8, 5.5, 0, { y: L2, occ: 0.75, mat: 'fabGold' });
  cluster(57.6, 5.7, L2); cluster(75.2, 5.7, L2, ['fabRust', 'fabGray']);
  for (const x of [55.0, 60.4, 67.6, 72.5, 79.0]) stand(x + R() * 0.4, ZB + 0.45, Math.PI, L2);
  for (const z of [-15.2, -10.4, -4.4]) stand(XB - 0.45, z, Math.PI / 2, L2);
  group(46.1, -14.6, 2, L2); group(62.0, 8.4, 3, L2); group(45.9, 5.6, 2, L2);
  plant(45, -18.6, L2); plant(79.6, 3.4, L2); plant(45, 9.0, L2);
  // level 3
  studyTable(47.8, -17.6, Math.PI / 2, { y: L3, occ: 0.7 }); lounge(48.7, -9.4, Math.PI / 2, 'fabGray', L3, 0.7); lounge(48.7, -8.0, Math.PI / 2, 'fabGray', L3, 0.7);
  studyTable(47.8, -2.8, Math.PI / 2, { y: L3, occ: 0.7, mat: 'fabGold' }); studyTable(47.8, 1.6, Math.PI / 2, { y: L3, occ: 0.6 });
  studyTable(53.2, 5.5, 0, { y: L3, occ: 0.7 }); studyTable(57.4, 5.5, 0, { y: L3, occ: 0.7, mat: 'fabGold' }); cluster(64.2, 5.7, L3); studyTable(70.4, 5.5, 0, { y: L3, occ: 0.7 }); cluster(76.0, 5.7, L3, ['fabGold', 'fabBlack']);
  for (const x of [60.6, 66.9, 73.3]) stand(x + R() * 0.4, ZB + 0.45, Math.PI, L3);
  for (const z of [-11.0, -5.6]) stand(XB - 0.45, z, Math.PI / 2, L3);
  group(46.1, -6.4, 2, L3); group(68.0, 8.5, 2, L3);
  plant(45, -18.6, L3); plant(79.6, 3.4, L3);

  // ---- walkers
  walk([[72.0, -5.0], [62, -1.4], [52, -0.2], [46, 0]], 3);
  walk([[71.2, -4.4], [58, -0.6], [52.0, 0.2]], 2);
  walk([[45.5, 7.65], [78.5, 7.65]], 3);
  walk([[52.2, -18.6], [52.2, -3.5], [60.5, -7.0], [66.0, -7.6]], 2);
  // people climbing the two atrium stairs (height follows the treads / landings)
  const stairY = [];
  const climb = (path, n, yf) => { for (let i = 0; i < n; i++) { K.walker(path, { pingpong: true, speed: 0.8 + R() * 0.3, offset: R() * 300, pack: 0.7 }); stairY.push([K.walkers[K.walkers.length - 1].person, yf]); } };
  const ramp = (s, s0, y0, rise) => y0 + Math.max(0, Math.min(15, (s - s0) / 0.29)) * rise;
  climb([[47.2, 1.4], [52.4, 2.0], [65.0, 2.0], [65.2, 7.6], [72.5, 7.6]], 3, (x, z) => (x > 63.7 ? L2 : x < 57.35 ? ramp(x, 53, 0, 0.18) : x < 59.35 ? 2.7 : ramp(x, 59.35, 2.7, 0.18)));
  climb([[46.6, -0.4], [51.2, -0.6], [51.2, -13.6], [46.8, -13.8]], 2, (x, z) => (x < 50 && z > -3 ? L2 : x < 50 ? L3 : z > -6.06 ? L2 + Math.max(0, Math.min(14, (-2 - z) / 0.29)) * r23 : z > -8.06 ? L2 + 14 * r23 : Math.min(L3, L2 + 14 * r23 + Math.max(0, (-8.06 - z) / 0.29) * r23)));
  K.onUpdate(() => { for (const [p, f] of stairY) p.y = f(p.x, p.z); });
  walk([[CX0 + 2, -0.6], [CX1 + 1.5, -0.6], [CX1 + 1.5, 0.6], [CX0 + 2, 0.6]], 16, { loop: true });
  walk([[-1, -0.2], [-1, 8.6]], 2); walk([[-12, 0.2], [-8.3, 2.6], [-8.3, 8.2], [-2.2, 8.9]], 1); walk([[10, -0.4], [9.9, 2.4], [6.0, 5.1], [1.4, 8.6]], 1);
  walk([[46.8, -18.4], [46.8, 7.7], [78.2, 7.7]], 3, { y: L2 }); walk([[46.8, -18.4], [46.8, 7.7], [78.2, 7.7]], 2, { y: L3 });
  // corridor groups
  for (const [x, z, n] of [[-44.5, -0.9, 2], [-29.5, 0.75, 3], [-12.6, -0.9, 2], [8.2, 0.9, 2], [24.5, -0.95, 3], [35.6, 0.9, 2], [-51.5, 0.9, 2], [-3.6, 0.95, 2]]) group(x, z, n);
  // students sitting on the floor against the corridor wall, waiting for class
  for (const [x, z, ry] of [[-56.6, -1.18, 0], [-55.9, -1.2, 0.15], [-20.6, -1.18, 0], [-19.9, -1.2, -0.2], [42.6, 1.18, Math.PI]]) K.person(x, 0, z, ry, { pose: 'lawn', phone: 0.7, pack: 0.8 });
  // more life on the atrium balconies and under them
  for (const [x, z, n, y] of [[54.2, 8.5, 2, L2], [71.6, 8.4, 2, L2], [45.9, -10.8, 2, L2], [57.2, 8.5, 3, L3], [45.9, -14.0, 2, L3], [73.2, 8.4, 2, L3]]) group(x, z, n, y);
  // recycling / trash stations
  for (const [x, z] of [[44.55, -2.4], [44.55, 4.9], [3.6, -1.25], [-32.4, -1.25], [-16.6, 9.6]]) for (const [dx, m] of [[-0.22, 'trash'], [0.22, 'accent']]) { K.cyl(m, x + dx, 0.45, z, 0.2, 0.2, 0.9, { seg: 12 }); K.cyl('stainless', x + dx, 0.93, z, 0.21, 0.21, 0.07, { seg: 12, solid: false }); }
  D('wood', (CX0 - 17.2) / 2, 1.02, CZ - 0.11, -17.2 - CX0, 0.08, 0.02, 0, { tile: 1.2 }); D('wood', (15.2 + CX1) / 2, 1.02, CZ - 0.11, CX1 - 15.2, 0.08, 0.02, 0, { tile: 1.2 });

  SG.done();
  if (K.people.length > 500) console.warn('[armstrong] too many people', K.people.length);
  exteriorSwap(ctx, K);
}

// ---------------------------------------------------------------- hide the exterior shell's fake atrium while inside
// The landmark draws a lit "interior wedge", a capsule, floor triangles and glass rails behind the NE glass (and band /
// wall faces behind the south curtain wall). While the player is in this interior those triangles are swapped out of
// the landmark's merged meshes (a pre-filtered geometry copy), and restored as soon as they leave.
function exteriorSwap(ctx, K) {
  const grp = ctx.scene?.getObjectByName('Neil Armstrong Hall of Engineering');
  if (!grp) return;
  grp.updateMatrixWorld(true);
  const ein = 0.03, ge = (z) => gpt(tAtZ(z, ein), ein);
  const zones = [
    { y0: -0.3, y1: TOP + 0.25, pts: [[XW, ZN - 0.05], ge(ZN - 0.05), ge(5.5), E1, [XW, ZS]] },
    { y0: -0.3, y1: 10.55, pts: [[-17.3, 1.5], [15.3, 1.5], [15.3, 10.7], [-17.3, 10.7]] },
  ];
  const recs = [];
  grp.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || /~far$/.test(m.name)) return;
    const g = m.geometry, pos = g.attributes.position; if (!pos) return;
    const idx = g.index, nTri = (idx ? idx.count : pos.count) / 3, e = m.matrixWorld.elements;
    const keep = new Uint8Array(nTri); let kept = 0;
    for (let t = 0; t < nTri; t++) {
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < 3; k++) { const i = idx ? idx.getX(t * 3 + k) : t * 3 + k, x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); cx += e[0] * x + e[4] * y + e[8] * z + e[12]; cy += e[1] * x + e[5] * y + e[9] * z + e[13]; cz += e[2] * x + e[6] * y + e[10] * z + e[14]; }
      cx /= 3; cy /= 3; cz /= 3;
      const [lx, lz] = K.toLocal(cx, cz);
      let hit = false; for (const zn of zones) if (cy >= zn.y0 && cy <= zn.y1 && inPoly(zn.pts, lx, lz)) { hit = true; break; }
      if (!hit) { keep[t] = 1; kept++; }
    }
    if (kept === nTri) return;
    const alt = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) {
      const sz = attr.itemSize, src = attr.array, arr = new src.constructor(kept * 3 * sz); let o = 0;
      for (let t = 0; t < nTri; t++) if (keep[t]) for (let k = 0; k < 3; k++) { const i = idx ? idx.getX(t * 3 + k) : t * 3 + k; for (let c = 0; c < sz; c++) arr[o++] = src[i * sz + c]; }
      alt.setAttribute(name, new THREE.BufferAttribute(arr, sz, attr.normalized));
    }
    alt.computeBoundingSphere();
    recs.push({ m, orig: g, alt });
  });
  if (!recs.length) return;
  let on = false;
  const set = (v) => { if (v === on) return; on = v; for (const r of recs) r.m.geometry = v ? r.alt : r.orig; };
  K.onUpdate(() => set(true));
  const inside = () => (ctx.interiors?.current ?? window.__interiors?.current) === 'armstrong';
  const watch = () => { if (on && !inside()) set(false); requestAnimationFrame(watch); };
  requestAnimationFrame(watch);
}
