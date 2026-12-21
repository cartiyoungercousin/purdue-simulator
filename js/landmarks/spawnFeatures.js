// The things around the Bell Tower that every Purdue student knows, modelled from university photos:
//  - Hail Purdue Wall (2014): between Elliott Hall and the tower. Two red-brick end piers with grooved limestone caps,
//    three etched glass panels in a steel frame, on a two-course limestone plinth; lit at night.
//  - Lions Fountain (Class of 1903 drinking fountain), southeast of Stanley Coulter Hall: carved limestone pier with a
//    lion head spout on each face. The water is off from early November to late March, as on campus.
//  - Sinninger Pond / Reflection Park at the foot of the tower: stone coping, raised limestone spillways, iris beds,
//    seat boulders and the plaque for the superintendent who planted ten thousand trees.
// Plus the ploughed-snow banks that edge the walks around spawn in winter.
import * as THREE from 'three';
import {
  Merger, mat, rng, canvasTex, brickTextures, limestoneTex, graniteTex, noiseBump, lathe, makeNightList,
  plaqueTextures, addWeather, addPhoto, paverTex,
} from './_sharedA.js';

const WALL = { x: -31.5, z: -26 }; // lawn south of Elliott Hall, clear of the drive and walks
const LIONS = { x: 10.5, z: 126 };
const PLOUGH_R = 85; // snow banks only on the walks a new player can see from spawn

function std(o) { return new THREE.MeshStandardMaterial(o); }

// ---------------------------------------------------------------- Hail Purdue Wall
/** Etched lettering: the title, then the verses as fine engraved strokes (the song's words are not reproduced). */
function etchTex(key, title, lines, seed) {
  return canvasTex(key, 512, 768, (g, w, h) => {
    const r = rng(seed);
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(244,250,246,0.96)';
    let y = 96;
    if (title) { g.font = 'bold 76px Georgia, serif'; g.fillText(title, w / 2, 90); y = 232; }
    g.strokeStyle = 'rgba(232,242,236,0.85)'; g.lineWidth = 5; g.lineCap = 'round';
    for (let i = 0; i < lines; i++, y += 70) {
      const width = w * (0.55 + r() * 0.3);
      let x = (w - width) / 2;
      while (x < (w + width) / 2 - 12) {
        const word = 22 + r() * 46;
        g.beginPath();
        for (let px = 0; px <= word; px += 5) g.lineTo(x + px, y + (r() - 0.5) * (px % 15 ? 11 : 19));
        g.stroke();
        x += word + 14;
      }
    }
  }, { repeat: false });
}

function buildWall(ctx, night) {
  const g = new THREE.Group(); g.name = 'hailPurdueWall';
  g.position.set(WALL.x, 0, WALL.z);
  const rotY = Math.atan2(WALL.x, WALL.z); // front faces Elliott, so the tower stands behind the glass
  g.rotation.y = rotY;
  const bk = brickTextures('purdue');
  const M = new Merger();
  const brick = addWeather(std({ map: bk.map, bumpMap: bk.bump, bumpScale: 1.2, roughness: 0.88 }), ctx, { wet: 0.4 });
  const lime = std({ map: limestoneTex(true), bumpMap: noiseBump('lime'), bumpScale: 0.4, roughness: 0.78, color: 0xe9e0cc });
  addWeather(lime, ctx, { wet: 0.45 });
  const mats = {
    brick, lime,
    groove: std({ color: 0x8f8673, roughness: 0.9 }),
    steel: std({ color: 0x9aa0a3, roughness: 0.32, metalness: 0.85 }),
    glass: std({ color: 0x26433a, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.55, depthWrite: false }),
    lamp: night.add(std({ color: 0x333333, emissive: 0xffe6b8, roughness: 0.4 }), 0, 2.4),
    walk: addWalk(ctx),
  };
  // plinth: two limestone courses with a projecting ledge
  M.box('lime', 5.7, 0.34, 1.05, 0, 0.17, 0, 0, 1.4);
  M.box('lime', 5.56, 0.32, 0.9, 0, 0.5, 0, 0, 1.4);
  M.box('lime', 5.66, 0.09, 1.0, 0, 0.705, 0, 0, 1.4);
  for (const s of [-1, 1]) {
    const x = s * 2.26;
    M.box('lime', 0.82, 0.08, 0.68, x, 0.79, 0, 0, 1.4);
    M.box('brick', 0.7, 1.86, 0.56, x, 1.76, 0, 0, bk.size);
    M.box('lime', 0.8, 0.07, 0.66, x, 2.725, 0, 0, 1.4);
    M.box('lime', 0.76, 0.36, 0.62, x, 2.94, 0, 0, 1.4);
    for (let k = -2; k <= 2; k++) for (const f of [-1, 1]) M.box('groove', 0.022, 0.3, 0.012, x + k * 0.13, 2.95, f * 0.314, 0, 1);
  }
  // steel frame and posts, then the three glass panels
  for (let i = 0; i < 4; i++) M.box('steel', 0.075, 2.36, 0.11, -1.86 + i * 1.24, 1.93, 0, 0, 1);
  M.box('steel', 3.8, 0.075, 0.11, 0, 0.79, 0, 0, 1);
  M.box('steel', 3.8, 0.075, 0.11, 0, 3.05, 0, 0, 1);
  for (let i = -1; i <= 1; i++) M.box('glass', 1.165, 2.19, 0.028, i * 1.24, 1.92, 0, 0, 1);
  // ground lights washing the glass, and a paved apron in front
  for (let i = -1; i <= 1; i++) for (const f of [-1, 1]) M.box('lamp', 0.3, 0.035, 0.09, i * 1.24, 0.77, f * 0.3, 0, 1);
  M.box('walk', 6.6, 0.03, 2.6, 0, 0.03, 1.1, 0, 2);
  M.build(mats, { group: g, noCast: ['glass', 'lamp', 'walk', 'groove'] });
  [['hpwL', '', 8, 11], ['hpwC', 'Hail Purdue', 8, 23], ['hpwR', '', 8, 37]].forEach(([key, title, n, seed], i) => {
    const map = etchTex(key, title, n, seed);
    const m = night.add(std({ map, emissiveMap: map, emissive: 0xdfeee6, transparent: true, depthWrite: false, roughness: 0.6, side: THREE.DoubleSide }), 0.08, 0.95);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.72), m);
    p.position.set((i - 1) * 1.24, 2.02, 0.02); p.renderOrder = 3;
    g.add(p);
  });
  ctx.collide.addBox(WALL.x, WALL.z, 5.7, 1.05, rotY, 0, 3.1);
  ctx.labels.add({ name: 'Hail Purdue Wall', x: WALL.x, z: WALL.z, r: 9 });
  return g;
}
function addWalk(ctx) {
  const m = std({ color: 0xbdb8ab, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  addWeather(m, ctx, { wet: 0.5 });
  return m;
}

// ---------------------------------------------------------------- Lions Fountain
/** A carved lion head facing +z, about 0.5 m across: mane locks, brow, muzzle, open mouth with its brass spout. */
function lionHead(M, base) {
  const at = (x, y, z, sx, sy, sz, rz = 0, rx = 0) => base.clone().multiply(mat(x, y, z, rx, 0, rz, sx, sy, sz));
  const ball = () => new THREE.SphereGeometry(1, 10, 8);
  // two rings of mane locks
  for (let ring = 0; ring < 2; ring++) {
    const n = ring ? 13 : 17, R = ring ? 0.16 : 0.225;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.2;
      const x = Math.cos(a) * R, y = Math.sin(a) * R * 1.08 - 0.01;
      M.add('carve', ball(), at(x, y, 0.02 + ring * 0.03, 0.04, 0.095, 0.042, a - Math.PI / 2 + 0.25 * Math.sign(Math.cos(a) || 1)));
    }
  }
  M.add('carve', ball(), at(0, 0.02, 0.05, 0.14, 0.155, 0.1));          // face
  M.add('carve', ball(), at(0, 0.085, 0.125, 0.11, 0.04, 0.05));        // brow
  M.add('carve', ball(), at(0, 0.015, 0.14, 0.042, 0.075, 0.055));      // nose bridge
  M.add('carve', ball(), at(0, -0.025, 0.19, 0.038, 0.026, 0.02));      // nose
  for (const s of [-1, 1]) {
    M.add('carve', ball(), at(s * 0.042, -0.058, 0.165, 0.052, 0.04, 0.045)); // muzzle pads
    M.add('shadow', ball(), at(s * 0.055, 0.055, 0.142, 0.02, 0.012, 0.012)); // eyes
    M.add('carve', ball(), at(s * 0.115, 0.165, 0.06, 0.038, 0.045, 0.025));  // ears
  }
  M.add('shadow', ball(), at(0, -0.105, 0.14, 0.05, 0.032, 0.03));      // open mouth
  M.add('carve', ball(), at(0, -0.15, 0.12, 0.062, 0.035, 0.045));      // lower jaw
  M.add('brass', new THREE.CylinderGeometry(0.011, 0.011, 0.12, 8), at(0, -0.115, 0.2, 1, 1, 1, 0, Math.PI / 2 + 0.35));
}

function buildLions(ctx) {
  const g = new THREE.Group(); g.name = 'lionsFountain';
  g.position.set(LIONS.x, 0, LIONS.z);
  g.rotation.y = Math.PI; // inscription faces north, toward the tower
  const M = new Merger();
  const stone = std({ map: limestoneTex(false), bumpMap: noiseBump('lime'), bumpScale: 0.5, roughness: 0.75, color: 0xe6e2d6 });
  addWeather(stone, ctx, { wet: 0.45 });
  const carve = std({ color: 0xcfcabd, roughness: 0.72, bumpMap: noiseBump('lime'), bumpScale: 0.6 });
  addWeather(carve, ctx, { wet: 0.45 });
  const mats = { stone, carve, shadow: std({ color: 0x57534a, roughness: 0.9 }), brass: std({ color: 0x9c7c3c, roughness: 0.35, metalness: 0.8 }), pave: std({ map: paverTex('brick'), color: 0xc9bcb4, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }) };
  addWeather(mats.pave, ctx, { wet: 0.45 });
  const square = (rTop, rBot, h, y) => M.add('stone', new THREE.CylinderGeometry(rTop * Math.SQRT2, rBot * Math.SQRT2, h, 4, 1).rotateY(Math.PI / 4), mat(0, y + h / 2, 0), 1.1);
  M.add('pave', new THREE.CircleGeometry(2.6, 40).rotateX(-Math.PI / 2), mat(0, 0.035, 0), 1.2);
  square(0.86, 0.9, 0.16, 0);      // step
  square(0.68, 0.74, 0.16, 0.16);  // chamfered plinth
  square(0.6, 0.62, 0.9, 0.32);    // inscribed block
  square(0.66, 0.6, 0.07, 1.22);
  square(0.48, 0.66, 0.09, 1.29);
  square(0.44, 0.46, 0.74, 1.38);  // lion block
  square(0.54, 0.46, 0.09, 2.12);  // egg-and-dart cornice
  square(0.58, 0.58, 0.09, 2.21);
  square(0.2, 0.5, 0.16, 2.3);     // low pyramidal top
  for (let f = 0; f < 4; f++) {
    const psi = (f * Math.PI) / 2;
    const face = new THREE.Matrix4().makeRotationY(psi);
    lionHead(M, face.clone().multiply(mat(0, 1.75, 0.44)));
    for (let i = -4; i <= 4; i++) M.add('carve', new THREE.SphereGeometry(0.035, 8, 6), face.clone().multiply(mat(i * 0.1, 2.17, 0.5, 0, 0, 0, 0.9, 1.25, 0.7)));
    // corner scrolls
    M.add('carve', new THREE.TorusGeometry(0.085, 0.042, 8, 14), new THREE.Matrix4().makeRotationY(psi + Math.PI / 4).multiply(mat(0, 2.13, 0.72, 0, Math.PI / 2, 0)));
  }
  M.build(mats, { group: g, noCast: ['pave', 'shadow', 'brass'] });
  const classTex = canvasTex('lions1903', 512, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '600 70px Georgia, serif';
    c.fillStyle = 'rgba(255,252,240,0.8)'; c.fillText('CLASS OF 1903', w / 2 + 2, h / 2 + 3);
    c.fillStyle = '#5f594c'; c.fillText('CLASS OF 1903', w / 2, h / 2);
  }, { repeat: false });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.26), std({ map: classTex, transparent: true, roughness: 0.8 }));
  plate.position.set(0, 0.82, 0.615); g.add(plate);
  // four thin arcs of water, only while the fountain is running (no freezing weather)
  const water = new THREE.Group();
  const wm = std({ color: 0xcfe8f5, roughness: 0.08, transparent: true, opacity: 0.65 });
  for (let f = 0; f < 4; f++) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 1.62, 0.7), new THREE.Vector3(0, 1.62, 0.88), new THREE.Vector3(0, 1.24, 0.9));
    const s = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.008, 5), wm);
    s.rotation.y = (f * Math.PI) / 2; water.add(s);
  }
  g.add(water);
  ctx.collide.addBox(LIONS.x, LIONS.z, 1.7, 1.7, 0, 0, 2.5);
  ctx.labels.add({ name: 'Lions Fountain', x: LIONS.x, z: LIONS.z, r: 9 });
  return { group: g, water };
}

// ---------------------------------------------------------------- Sinninger Pond
function buildPond(ctx, night) {
  const area = (ctx.data.areas || []).find((a) => a.n === 'Sinninger Pond');
  if (!area) return null;
  const P = [];
  for (let i = 0; i < area.p.length; i += 2) P.push([area.p[i], area.p[i + 1]]);
  const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cz = P.reduce((s, p) => s + p[1], 0) / P.length;
  const g = new THREE.Group(); g.name = 'sinningerPond';
  const M = new Merger();
  const r = rng(1943);
  const lime = std({ map: limestoneTex(false), bumpMap: noiseBump('lime'), bumpScale: 0.6, roughness: 0.8, color: 0xd8d0bd });
  addWeather(lime, ctx, { wet: 0.5 });
  const rock = std({ map: graniteTex(false), roughness: 0.85, color: 0xd6cfc4 });
  addWeather(rock, ctx, { wet: 0.4 });
  const summer = std({ color: 0x4f7a33, roughness: 0.8, side: THREE.DoubleSide });
  const winter = std({ color: 0xa08a5a, roughness: 0.9, side: THREE.DoubleSide });
  const plaqT = plaqueTextures('sinninger', 512, 360, [
    { text: 'TEN THOUSAND TREES', font: 'bold 38px Georgia, serif', y: 0.2 }, { text: '1943 – 1982', font: 'bold 34px Georgia, serif', y: 0.34 },
    { text: 'JAMES D. SINNINGER', font: 'bold 34px Georgia, serif', y: 0.62 }, { text: 'SUPERINTENDENT OF GROUNDS', font: '24px Georgia, serif', y: 0.76 },
  ], { stone: false });
  const plaque = std({ map: plaqT.map, bumpMap: plaqT.bump, bumpScale: 2, metalness: 0.6, roughness: 0.4 });
  const out = (p, d) => { const dx = p[0] - cx, dz = p[1] - cz, L = Math.hypot(dx, dz) || 1; return [p[0] + (dx / L) * d, p[1] + (dz / L) * d]; };
  // coping: cut limestone blocks round the water's edge
  for (let i = 0; i < P.length; i++) {
    const a = out(P[i], 0.16), b = out(P[(i + 1) % P.length], 0.16);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    M.box('lime', L + 0.06, 0.2 + r() * 0.03, 0.46, (a[0] + b[0]) / 2, 0.1, (a[1] + b[1]) / 2, ry, 1.2);
  }
  // two raised spillway blocks with a sheet of water (ice in winter) down their face
  const spill = [];
  for (const i of [Math.floor(P.length * 0.1), Math.floor(P.length * 0.6)]) {
    const [x, z] = out(P[i], 0.2), ry = Math.atan2(cx - x, cz - z);
    M.box('lime', 1.05, 0.5, 0.7, x, 0.25, z, ry, 1);
    M.box('lime', 1.2, 0.12, 0.82, x, 0.56, z, ry, 1);
    spill.push([x, z, ry]);
  }
  // iris beds just inside the edge
  const blade = new THREE.ConeGeometry(0.014, 1, 3).translate(0, 0.5, 0);
  const nB = 1400, grassS = new THREE.InstancedMesh(blade, summer, nB);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const clumps = [];
  for (let i = 0; i < P.length; i += 1) if (i % 3 !== 2) clumps.push(out(P[i], -0.42 - r() * 0.2));
  for (let i = 0; i < nB; i++) {
    const c = clumps[i % clumps.length], a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.34;
    e.set((r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5); q.setFromEuler(e);
    v.set(c[0] + Math.cos(a) * d, 0.02, c[1] + Math.sin(a) * d); s.set(1, 0.45 + r() * 0.55, 1);
    grassS.setMatrixAt(i, m4.compose(v, q, s));
  }
  grassS.castShadow = false; grassS.receiveShadow = true;
  g.add(grassS);
  // seat boulders and limestone benches round the outside
  for (let i = 1; i < P.length; i += 2) {
    const [x, z] = out(P[i], 1.3 + r() * 0.7);
    const geo = new THREE.IcosahedronGeometry(0.42 + r() * 0.22, 2), gp = geo.attributes.position;
    for (let k = 0; k < gp.count; k++) { const X = gp.getX(k), Y = gp.getY(k), Z = gp.getZ(k), n = 1 + 0.16 * Math.sin(X * 9 + i) * Math.sin(Z * 8 + Y * 5); gp.setXYZ(k, X * n, Y * n, Z * n); }
    geo.computeVertexNormals();
    M.add('rock', geo, mat(x, 0.14, z, 0, r() * 6, 0, 1.3, 0.5, 1), 1);
  }
  // the plaque, set on its own granite stone at the walk side
  const [px, pz] = out(P[Math.floor(P.length * 0.35)], 1.5), pry = Math.atan2(px - cx, pz - cz);
  M.box('rock', 0.9, 0.55, 0.45, px, 0.26, pz, pry, 1);
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.44), plaque);
  pl.position.set(px + Math.sin(pry) * 0.231, 0.3, pz + Math.cos(pry) * 0.231); pl.rotation.y = pry; g.add(pl);
  M.build({ lime, rock }, { group: g });
  const spillMat = std({ color: 0xd6ecf8, roughness: 0.1, transparent: true, opacity: 0.55, emissive: 0x7fa8c0, emissiveIntensity: 0.1 });
  night.add(spillMat, 0.02, 0.35);
  for (const [x, z, ry] of spill) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.5), spillMat);
    w.position.set(x + Math.sin(ry) * 0.43, 0.27, z + Math.cos(ry) * 0.43); w.rotation.set(-0.12, ry, 0, 'YXZ'); g.add(w);
  }
  ctx.labels.add({ name: 'Sinninger Pond', x: cx, z: cz, r: 10 });
  return { group: g, grass: grassS, summer, winter };
}

// ---------------------------------------------------------------- ploughed snow along the walks
function buildBanks(ctx) {
  const walks = (ctx.data.roads || []).filter((r) => r.t === 'footway' || r.t === 'path' || r.t === 'pedestrian' || r.t === 'cycleway');
  const segs = [];
  for (const rd of ctx.data.roads || []) {
    for (let i = 0; i + 3 < rd.p.length; i += 2) {
      const s = { ax: rd.p[i], az: rd.p[i + 1], bx: rd.p[i + 2], bz: rd.p[i + 3], hw: (rd.w || 2.4) / 2, rd };
      if (Math.min(Math.hypot(s.ax, s.az), Math.hypot(s.bx, s.bz)) < PLOUGH_R + 30) segs.push(s);
    }
  }
  const onWalk = (x, z, self) => segs.some((s) => {
    if (s.rd === self) return false;
    const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2));
    return Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.hw + 0.35;
  });
  const r = rng(77), spots = [];
  for (const rd of walks) {
    for (let i = 0; i + 3 < rd.p.length; i += 2) {
      const ax = rd.p[i], az = rd.p[i + 1], dx = rd.p[i + 2] - ax, dz = rd.p[i + 3] - az, L = Math.hypot(dx, dz);
      if (L < 0.5) continue;
      for (let d = 0.3; d < L; d += 0.55) {
        for (const side of [-1, 1]) {
          const off = (rd.w || 2.4) / 2 + 0.16 + r() * 0.14;
          const x = ax + (dx / L) * d - (dz / L) * off * side, z = az + (dz / L) * d + (dx / L) * off * side;
          if (Math.hypot(x, z) > PLOUGH_R || onWalk(x, z, rd) || r() < 0.12) continue;
          spots.push([x, z, Math.atan2(-dz, dx)]);
        }
      }
    }
  }
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 0.85 + 0.3 * Math.abs(Math.sin(p.getX(i) * 7.1 + p.getZ(i) * 5.3)); p.setXYZ(i, p.getX(i) * k, Math.max(-0.2, p.getY(i)) * k, p.getZ(i) * k); }
  geo.computeVertexNormals();
  const m = std({ color: 0xf2f6fd, roughness: 0.92, emissive: 0x141c2c, emissiveIntensity: 0.35 });
  const im = new THREE.InstancedMesh(geo, m, Math.max(1, spots.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  spots.forEach(([x, z, ry], i) => {
    q.setFromAxisAngle(Y, ry + (r() - 0.5) * 0.3); v.set(x, 0.015, z);
    s.set(0.38 + r() * 0.2, 0.11 + r() * r() * 0.19, 0.19 + r() * 0.13);
    im.setMatrixAt(i, m4.compose(v, q, s));
  });
  im.count = spots.length; im.receiveShadow = true; im.castShadow = false;
  im.name = 'snowBanks';
  return im;
}

export function build(ctx) {
  const group = new THREE.Group(); group.name = 'spawnFeatures';
  const night = makeNightList();
  group.add(buildWall(ctx, night));
  const lions = buildLions(ctx); group.add(lions.group);
  const pond = buildPond(ctx, night); if (pond) group.add(pond.group);
  const banks = buildBanks(ctx); group.add(banks);
  const near = [lions.group, pond?.group].filter(Boolean);
  function update(dt, env) {
    night.update(env?.night ?? ctx.uniforms.uNight.value);
    const snow = ctx.uniforms.uSnow.value;
    banks.visible = snow > 0.45;
    lions.water.visible = snow < 0.05;
    if (pond) pond.grass.material = snow > 0.3 ? pond.winter : pond.summer;
    const pp = env?.player;
    if (pp) for (const o of near) o.visible = (pp.x * pp.x + pp.z * pp.z) < 420 * 420;
  }
  update(0, ctx.env);
  return { group, update };
}
