// Set dressing around the spawn: the first thing everyone sees. Student-org tabling tents (pop-up canopies,
// draped tables with banners, A-frame signs, giveaways) on the lawn edge of the walks toward the Bell Tower
// (positions from ctx.spawnSpots, chosen in world/infill.js so life.js can staff them), plus sidewalk chalk.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, segDist2 } from './util.js';
import { layerY } from './ground.js';
import { snowCap } from './shaders.js';
import { SPAWN } from './infill.js';

const ORGS = [
  { name: 'BOILER UP CS CLUB', sub: 'free pizza · Thursday 7pm', c0: '#151515', c1: '#cfb991' },
  { name: 'SOLAR RACING', sub: 'join the team!', c0: '#cfb991', c1: '#151515' },
  { name: 'DANCE MARATHON', sub: 'For the kids · sign up', c0: '#f4f2ec', c1: '#8e6f3e' },
  { name: 'OUTING CLUB', sub: 'weekend trips · gear rental', c0: '#1f3a5f', c1: '#f0e6c8' },
];
const CHALK = [
  ['BOILER UP!', '#ffcf2e'], ['HAMMER DOWN', '#ff5fa2'], ['IU who? 44-3', '#33b8ff'], ['finals: you got this ♥', '#ff7a3d'],
  ['ROBOTICS → ARMS 7PM', '#3fd46b'], ['GO BOILERS', '#b36bff'],
];
const CW = 1024, CH = 1280, CR = 128; // atlas: banners 512x128 (4 rows), chalk 1024x128 rows from y = 512

function atlas() {
  const c = document.createElement('canvas'); c.width = CW; c.height = CH;
  const g = c.getContext('2d'); g.clearRect(0, 0, CW, CH);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  ORGS.forEach((o, i) => {
    const y = i * 128;
    g.fillStyle = o.c0; g.fillRect(0, y, 512, 128);
    g.fillStyle = o.c1; g.fillRect(0, y + 6, 512, 6); g.fillRect(0, y + 116, 512, 6);
    g.font = 'bold 46px Impact, "Arial Black", sans-serif'; g.fillStyle = o.c1; g.fillText(o.name, 256, y + 52, 480);
    g.font = '600 24px "Trebuchet MS", Arial, sans-serif'; g.fillText(o.sub, 256, y + 94, 470);
    // valance strip for the tent: the org name small, repeated (right half)
    g.fillStyle = o.c1; g.fillRect(512, y, 512, 64);
    g.font = 'bold 34px Impact, "Arial Black", sans-serif'; g.fillStyle = o.c0; g.fillText(o.name, 768, y + 33, 490);
  });
  CHALK.forEach(([txt, col], i) => {
    const y = 512 + i * CR, r = rng(7 + i);
    let px = 110; const font = (n) => `900 ${n}px "Arial Rounded MT Bold", "Comic Sans MS", "Segoe Print", sans-serif`;
    g.font = font(px); while (g.measureText(txt).width > 960 && px > 30) { px -= 4; g.font = font(px); }
    g.save(); g.translate(512, y + CR / 2 + 4); g.rotate((r() - 0.5) * 0.05);
    g.lineJoin = 'round'; g.lineWidth = px * 0.08; g.strokeStyle = col; g.fillStyle = col; g.globalAlpha = 0.95;
    g.strokeText(txt, 0, 0); g.fillText(txt, 0, 0);
    g.restore();
    // chalky breakup: erase speckles so it reads as dusty chalk, not paint
    g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 2600; k++) { g.fillStyle = `rgba(0,0,0,${0.15 + r() * 0.5})`; g.fillRect(r() * CW, y + r() * CR, 1 + r() * 3, 1 + r() * 2); }
    g.globalCompositeOperation = 'source-over';
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const uvRect = (x, y, w, h) => [x / CW, 1 - (y + h) / CH, (x + w) / CW, 1 - y / CH];

function colorize(g, hex) {
  if (g.index) g = g.toNonIndexed();
  const c = new THREE.Color(hex); c.convertSRGBToLinear();
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[3 * i] = c.r; a[3 * i + 1] = c.g; a[3 * i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
const box = (w, h, d, x, y, z, col) => colorize(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col);
function quad(w, h, uv) { // facing +z, centred
  const g = new THREE.PlaneGeometry(w, h); const a = g.attributes.uv;
  a.setXY(0, uv[0], uv[3]); a.setXY(1, uv[2], uv[3]); a.setXY(2, uv[0], uv[1]); a.setXY(3, uv[2], uv[1]);
  return g;
}

export function buildDressing(ctx, parent, helpers) {
  const spots = (ctx.spawnSpots || []).filter((s) => s.kind === 'tent');
  const grp = new THREE.Group(); grp.name = 'spawn dressing';
  const tex = atlas();
  const solid = [], printed = [], bulbs = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), pv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const y0 = 0; // tents stand on the lawn

  spots.forEach((t, i) => {
    const o = ORGS[i % ORGS.length];
    const parts = [], tp = [];
    const S = 3.0, H = 2.25, A = 2.95; // 10 ft canopy
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(0.045, H, 0.045, sx * S / 2, H / 2, sz * S / 2, '#c9ccd0'));
    for (const sz of [-1, 1]) parts.push(box(S, 0.05, 0.04, 0, H - 0.03, sz * S / 2, '#c9ccd0'));
    for (const sx of [-1, 1]) parts.push(box(0.04, 0.05, S, sx * S / 2, H - 0.03, 0, '#c9ccd0'));
    // canopy: four sloped panels to the apex
    const cv = [];
    const P = [[-S / 2 - 0.05, H, -S / 2 - 0.05], [S / 2 + 0.05, H, -S / 2 - 0.05], [S / 2 + 0.05, H, S / 2 + 0.05], [-S / 2 - 0.05, H, S / 2 + 0.05]];
    for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4]; cv.push(...a, ...b, 0, A, 0); cv.push(...b, ...a, 0, A - 0.02, 0); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cv, 3)); cg.computeVertexNormals();
    parts.push(colorize(cg, o.c0 === '#f4f2ec' ? '#f4f2ec' : o.c0));
    // valances (printed) on all four sides
    const vuv = uvRect(512, i * 128, 512, 64);
    for (let k = 0; k < 4; k++) {
      const v = quad(S + 0.1, 0.26, vuv); v.translate(0, H - 0.13, S / 2 + 0.055); v.applyMatrix4(new THREE.Matrix4().makeRotationY(k * Math.PI / 2)); tp.push(v);
    }
    // table with a floor-length cloth, banner on the front drape, a few things on top
    parts.push(box(1.85, 0.74, 0.76, 0, 0.37, 0.25, o.c0 === '#151515' ? '#1d1d1f' : o.c0));
    const b = quad(1.8, 0.45, uvRect(0, i * 128, 512, 128)); b.translate(0, 0.45, 0.25 + 0.385); tp.push(b);
    parts.push(box(0.36, 0.26, 0.26, -0.55, 0.87, 0.2, '#e8e2d0'), box(0.5, 0.03, 0.34, 0.25, 0.755, 0.3, '#f5f5f0'), box(0.28, 0.05, 0.28, 0.6, 0.765, 0.18, '#d23b2a'));
    parts.push(box(0.05, 0.35, 0.05, 0.62, 0.95, 0.15, '#2a62c9'), box(0.05, 0.35, 0.05, 0.7, 0.95, 0.22, '#cfb991'));
    // A-frame sign to one side
    const sign = box(0.6, 0.9, 0.05, 1.95, 0.47, 1.1, '#2b2b2b'); parts.push(sign);
    const sp = quad(0.54, 0.4, uvRect(0, i * 128, 512, 128)); sp.translate(1.95, 0.62, 1.13); tp.push(sp);

    // place: local +z faces the walk (t.fx, t.fz)
    const yaw = Math.atan2(t.fx, t.fz);
    q.setFromAxisAngle(Y, yaw); pv.set(t.x, y0, t.z); m4.compose(pv, q, one);
    // a string of warm bulbs under the valance, all four sides
    for (let k = 0; k < 4; k++) for (let j = 0; j < 9; j++) {
      const bulb = new THREE.OctahedronGeometry(0.028, 1).translate(-S / 2 + (j + 0.5) * S / 9, H - 0.29 - 0.025 * Math.sin(Math.PI * ((j % 3) + 0.5) / 3), S / 2 + 0.05);
      bulb.applyMatrix4(new THREE.Matrix4().makeRotationY(k * Math.PI / 2)).applyMatrix4(m4); bulbs.push(bulb);
    }
    for (const g of parts) { g.applyMatrix4(m4); solid.push(g); }
    for (const g of tp) { g.applyMatrix4(m4); printed.push(g); }
    for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      ctx.collide.addCircle(t.x + lx * c + lz * s, t.z - lx * s + lz * c, 0.08, 0, 2.3);
    }
    { const c = Math.cos(yaw), s = Math.sin(yaw); ctx.collide.addBox(t.x + 0.25 * s, t.z + 0.25 * c, 1.85, 0.76, -yaw, 0, 0.76); }
  });

  if (solid.length) {
    const g = mergeGeometries(solid.map((x) => { x.deleteAttribute('uv'); return x; }));
    const m = new THREE.Mesh(g, snowCap(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05, side: THREE.DoubleSide }), ctx.uniforms, 'world-tent-snow-v1', 2.1));
    m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }
  if (bulbs.length) {
    const m = new THREE.Mesh(mergeGeometries(bulbs), new THREE.MeshBasicMaterial({ color: '#ffcf85' }));
    m.onBeforeRender = () => m.material.color.setRGB(1, 0.66, 0.3).multiplyScalar(0.5 + 2.2 * (ctx.uniforms.uNight?.value || 0));
    grp.add(m);
  }
  if (printed.length) {
    const g = mergeGeometries(printed.map((x) => { if (x.attributes.color) x.deleteAttribute('color'); return x; }));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
    m.receiveShadow = true; grp.add(m);
  }

  // ---- sidewalk chalk on the walks around the spawn, written to be read by someone walking from the spawn
  const bt = ctx.data.landmarks?.bellTower || { x: 0, z: 0 };
  const sx = bt.x + SPAWN.dx, sz = bt.z + SPAWN.dz;
  const chalk = [], used = [];
  const { segGrid } = helpers;
  const r = rng(0.3131);
  const cands = [];
  segGrid.query(sx, sz, 60, (s) => {
    if (s.veh || s.cross || s.hw < 1.1) return;
    const L = Math.hypot(s.bx - s.ax, s.bz - s.az);
    for (let t = 2.5; t < L - 2.5; t += 2.5) {
      const x = s.ax + s.dx * t, z = s.az + s.dz * t, d = Math.hypot(x - sx, z - sz);
      if (d < 6 || d > 55) continue;
      cands.push({ s, x, z, score: Math.abs(d - 16) + r() * 6 });
    }
  });
  cands.sort((a, b) => a.score - b.score);
  for (const { s, x, z } of cands) {
    if (chalk.length >= CHALK.length) break;
    if (used.some((u) => Math.hypot(u[0] - x, u[1] - z) < 10)) continue;
    // another walk crossing here? (no chalk across junctions)
    if (segGrid.query(x, z, 4, (o) => o.id !== s.id && !o.veh && segDist2(x, z, o.ax, o.az, o.bx, o.bz) < (o.hw + 1.5) ** 2)) continue;
    used.push([x, z]);
    // stretched along the walk like road markings, so it doesn't foreshorten into a smudge
    const k = chalk.length, w = Math.min(s.hw * 2 - 0.25, 4.2), h = w / 8 * 2.2;
    const g = quad(w, h, uvRect(0, 512 + k * CR, 1024, CR));
    g.rotateX(-Math.PI / 2);
    // text runs across the walk; its top points away from the spawn so it reads on approach
    const away = (x - sx) * s.dx + (z - sz) * s.dz > 0 ? 1 : -1;
    const yaw = Math.atan2(s.dx * away, s.dz * away);
    q.setFromAxisAngle(Y, yaw + Math.PI); pv.set(x, layerY(12) + 0.004, z); m4.compose(pv, q, one); g.applyMatrix4(m4);
    chalk.push(g);
  }
  if (chalk.length) {
    const m = new THREE.Mesh(mergeGeometries(chalk), new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.receiveShadow = true; m.renderOrder = 2; grp.add(m);
  }

  parent.add(grp);
  // hide beyond 400 m (cheap: ~2 draw calls total)
  return {
    stats: { tents: spots.length, chalk: chalk.length },
    update(dt, env) { if (env?.player) grp.visible = Math.hypot(env.player.x - sx, env.player.z - sz) < 400; },
  };
}
