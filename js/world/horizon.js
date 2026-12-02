// Distant landscape so the campus sits in the Tippecanoe County countryside: rolling hills ring, dense tree-lines,
// the Wabash River valley (east of campus, between West Lafayette and Lafayette, as in reality), and far rooftops
// of West Lafayette / downtown Lafayette with a few lit windows at night. Everything is cheap and fog-blended.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, Batch } from './util.js';
import { patch } from './shaders.js';

const tmpC = new THREE.Color();
const lin = (h, k = 1) => { tmpC.set(h); return [tmpC.r * k, tmpC.g * k, tmpC.b * k]; };

// Wabash centreline (x east, z south), ~1.4 km east of the Bell Tower, flowing NNE -> SSW
const RIVER = [2400, -4200, 2050, -2600, 1750, -1500, 1520, -600, 1400, 200, 1300, 1100, 1130, 2000, 850, 3000, 450, 4200];
function riverDist(x, z) {
  let best = Infinity;
  for (let i = 0; i < RIVER.length / 2 - 1; i++) {
    const ax = RIVER[2 * i], az = RIVER[2 * i + 1], bx = RIVER[2 * i + 2], bz = RIVER[2 * i + 3];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best) best = d;
  }
  return best;
}
function noise1(a, r) { // smooth periodic noise on the circle
  return Math.sin(a * 3 + r[0]) * 0.5 + Math.sin(a * 7 + r[1]) * 0.28 + Math.sin(a * 13 + r[2]) * 0.14 + Math.sin(a * 29 + r[3]) * 0.08;
}

export function buildHorizon(ctx, parent, groundMats) {
  const { data } = ctx;
  const detail = ctx.quality.detail || 'high';
  const [bx0, bz0, bx1, bz1] = data.bounds;
  const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
  const r = rng(0.5151);
  const ph = [r() * 6, r() * 6, r() * 6, r() * 6];
  const meshes = [];

  // ---- hills ring (polar grid), lower toward the river valley in the east
  {
    const A = detail === 'high' ? 160 : 96, Rn = 9;
    const R0 = 2350, R1 = 7000;
    const B = new Batch();
    const idx = [];
    const H = (x, z, a, t) => {
      const valley = Math.exp(-((riverDist(x, z) / 900) ** 2));
      const bluff = Math.exp(-(((riverDist(x, z) - 1300) / 600) ** 2)) * 25;
      const base = 18 + 34 * (noise1(a, ph) * 0.5 + 0.5) + 30 * Math.max(0, Math.sin(a * 2.0 + ph[2]));
      return Math.max(0, (base + bluff) * (1 - 0.85 * valley)) * t - 6 * (1 - t) * valley;
    };
    for (let i = 0; i <= A; i++) {
      const a = (i / A) * Math.PI * 2;
      for (let j = 0; j <= Rn; j++) {
        const f = j / Rn;
        const rad = R0 + (R1 - R0) * f * f;
        const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
        const t = THREE.MathUtils.smoothstep(f, 0, 0.6);
        const y = H(x, z, a, t) * (1 + f * 0.6);
        const fields = Math.sin(x * 0.004 + Math.sin(z * 0.003)) * Math.sin(z * 0.005);
        const c = fields > 0.2 ? lin('#9a8f6a') : fields < -0.3 ? lin('#5f6e45') : lin('#7c8456');
        B.vert(x, y, z, 0, 1, 0, 0, 0, c);
      }
    }
    for (let i = 0; i < A; i++) for (let j = 0; j < Rn; j++) {
      const a0 = i * (Rn + 1) + j, a1 = (i + 1) * (Rn + 1) + j;
      idx.push(a0, a0 + 1, a1 + 1, a0, a1 + 1, a1);
    }
    B.idx = idx;
    const g = B.toGeometry();
    g.computeVertexNormals();
    // ensure upward-facing winding (flip if needed)
    const n0 = g.attributes.normal.getY(0) + g.attributes.normal.getY(5);
    if (n0 < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.computeVertexNormals(); }
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    patch(m, {
      key: 'world-hills-v2', world: true, clouds: true, season: true,
      uniforms: { uSnow: ctx.uniforms.uSnow },
      fragmentPars: 'uniform float uSnow;',
      frag: { lights_physical_fragment: { before: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(1.25, 1.1, 0.75), uSeasonV.w * 0.6); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.9, 0.94), uSnow * 0.9);' } },
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.matrixAutoUpdate = false;
    mesh.name = 'world-hills';
    parent.add(mesh);
    meshes.push(mesh);
    // tree-lines: blobs along field edges in the near hills band and along the river
    const parts = [];
    const nT = detail === 'high' ? 2600 : 1300;
    const blob = new THREE.IcosahedronGeometry(1, 0);
    const pos = [], col = [];
    const bp = blob.attributes.position;
    const addBlob = (x, y, z, s, sy, c) => {
      for (let k = 0; k < bp.count; k++) { pos.push(x + bp.getX(k) * s, y + bp.getY(k) * s * sy + s * 0.6, z + bp.getZ(k) * s); col.push(...c); }
    };
    let placed = 0;
    for (let t = 0; t < nT * 3 && placed < nT; t++) {
      const a = r() * Math.PI * 2;
      const nearRiver = r() < 0.25;
      let x, z;
      if (nearRiver) {
        const k = Math.floor(r() * (RIVER.length / 2 - 1)), u = r();
        const off = (r() < 0.5 ? -1 : 1) * (70 + r() * 120);
        const ax = RIVER[2 * k], az = RIVER[2 * k + 1], bx = RIVER[2 * k + 2], bz = RIVER[2 * k + 3];
        const L = Math.hypot(bx - ax, bz - az);
        x = ax + (bx - ax) * u + ((bz - az) / L) * off; z = az + (bz - az) * u - ((bx - ax) / L) * off;
      } else {
        const rad = 2250 + Math.pow(r(), 1.6) * 2600;
        // clumps along "field edges": snap angle to a coarse grid with jitter
        x = cx + Math.cos(a) * rad; z = cz + Math.sin(a) * rad;
        if (Math.abs(Math.sin(x * 0.006)) > 0.25 && Math.abs(Math.sin(z * 0.006)) > 0.25 && r() < 0.7) continue;
      }
      if (x > bx0 - 150 && x < bx1 + 150 && z > bz0 - 150 && z < bz1 + 150) continue;
      const rr = Math.hypot(x - cx, z - cz);
      const aa = Math.atan2(z - cz, x - cx);
      const f = THREE.MathUtils.clamp((rr - 2350) / 4650, 0, 1);
      const y = rr > 2350 ? H(x, z, aa, THREE.MathUtils.smoothstep(Math.sqrt(f), 0, 0.6)) * (1 + Math.sqrt(f) * 0.6) : 0;
      const s = 6 + r() * 7;
      const k = r();
      const c = k < 0.45 ? lin('#55503f', 0.9 + r() * 0.2) : k < 0.75 ? lin('#3f4a30', 0.9 + r() * 0.2) : lin('#6a5a44', 0.9 + r() * 0.2);
      addBlob(x, y - 1, z, s, 0.9 + r() * 0.5, c);
      placed++;
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    tg.computeVertexNormals();
    // soft, rounded lighting: bend normals up
    const nn = tg.attributes.normal;
    for (let k = 0; k < nn.count; k++) { const y = nn.getY(k) * 0.5 + 0.6; const l = Math.hypot(nn.getX(k) * 0.6, y, nn.getZ(k) * 0.6); nn.setXYZ(k, nn.getX(k) * 0.6 / l, y / l, nn.getZ(k) * 0.6 / l); }
    tg.computeBoundingSphere();
    const tm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    patch(tm, {
      key: 'world-treeline-v2', world: true, clouds: true, season: true,
      uniforms: { uSnow: ctx.uniforms.uSnow },
      fragmentPars: 'uniform float uSnow;',
      frag: { lights_physical_fragment: { before: '{ float l_ = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l_) * vec3(1.15, 1.0, 0.88), (1.0 - uSeasonV.x) * 0.75); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l_) * vec3(1.7, 1.05, 0.45), uSeasonV.y * uSeasonV.x * 0.6); } { vec3 wn_ = inverseTransformDirection(normal, viewMatrix); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.92), uSnow * 0.7 * smoothstep(0.4, 0.9, wn_.y)); }' } },
    });
    const tmesh = new THREE.Mesh(tg, tm);
    tmesh.matrixAutoUpdate = false;
    parent.add(tmesh);
    meshes.push(tmesh);
    void parts;
  }

  // ---- the Wabash river ribbon (+ darker banks)
  {
    const B = new Batch({ aLayer: 1 });
    const pts = RIVER;
    const n = pts.length / 2;
    for (let pass = 0; pass < 1; pass++) {
      const w = 95;
      const base = B.n;
      for (let i = 0; i < n; i++) {
        const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1);
        let dx = pts[2 * q] - pts[2 * p], dz = pts[2 * q + 1] - pts[2 * p + 1];
        const l = Math.hypot(dx, dz); dx /= l; dz /= l;
        const ww = w * (0.85 + 0.3 * Math.sin(i * 1.7));
        B.vert(pts[2 * i] + dz * ww / 2, 0.06, pts[2 * i + 1] - dx * ww / 2, 0, 1, 0, 0, 0, lin('#0e2226'), { aLayer: [9] });
        B.vert(pts[2 * i] - dz * ww / 2, 0.06, pts[2 * i + 1] + dx * ww / 2, 0, 1, 0, 0, 0, lin('#0e2226'), { aLayer: [9] });
      }
      for (let i = 0; i < n - 1; i++) {
        const a = base + 2 * i;
        const ax = B.pos[a * 3], az = B.pos[a * 3 + 2], bxx = B.pos[(a + 1) * 3], bzz = B.pos[(a + 1) * 3 + 2], cxx = B.pos[(a + 3) * 3], czz = B.pos[(a + 3) * 3 + 2];
        const cy = (bzz - az) * (cxx - ax) - (bxx - ax) * (czz - az);
        if (cy > 0) { B.tri(a, a + 1, a + 3); B.tri(a, a + 3, a + 2); } else { B.tri(a, a + 3, a + 1); B.tri(a, a + 2, a + 3); }
      }
    }
    const mesh = new THREE.Mesh(B.toGeometry(), groundMats.water);
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    meshes.push(mesh);
  }

  // ---- distant rooftops: West Lafayette (north/east), downtown Lafayette across the river (taller), farmsteads W/S
  {
    const P = [], C = [], WN = [];
    const box = (x, z, w, d, h, ry, wall, roof, win = 1) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.rotateY(ry); g.translate(x, h / 2, z);
      const gi = g.toNonIndexed();
      const pp = gi.attributes.position, nn = gi.attributes.normal;
      for (let k = 0; k < pp.count; k++) { P.push(pp.getX(k), pp.getY(k), pp.getZ(k)); const c = nn.getY(k) > 0.5 ? roof : wall; C.push(c[0], c[1], c[2]); WN.push(win); }
    };
    // gabled roof prism on top of a w x d footprint at height h (ridge along local x)
    const gable = (x, z, w, d, h, rh, ry, roof, wall) => {
      const cs = Math.cos(ry), sn = Math.sin(ry);
      const T = (lx, ly, lz) => [x + lx * cs + lz * sn, ly, z - lx * sn + lz * cs];
      const a = T(-w / 2, h, -d / 2), b = T(w / 2, h, -d / 2), c = T(w / 2, h, d / 2), e = T(-w / 2, h, d / 2);
      const r0 = T(-w / 2, h + rh, 0), r1 = T(w / 2, h + rh, 0);
      const tri = (p, q, s, col) => {
        // keep outward/upward winding: flip if normal points down/inward
        const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = s[0] - p[0], vy = s[1] - p[1], vz = s[2] - p[2];
        const ny = uz * vx - ux * vz, nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
        const mx = (p[0] + q[0] + s[0]) / 3 - x, mz = (p[2] + q[2] + s[2]) / 3 - z;
        const out = ny > 1e-6 || (Math.abs(ny) <= 1e-6 && nx * mx + nz * mz > 0);
        const L = out ? [p, q, s] : [p, s, q];
        for (const v of L) { P.push(v[0], v[1], v[2]); C.push(col[0], col[1], col[2]); WN.push(0); }
      };
      tri(a, b, r1, roof); tri(a, r1, r0, roof); tri(e, r0, r1, roof); tri(e, r1, c, roof);
      tri(a, r0, e, wall); tri(b, c, r1, wall);
    };
    const blobG = new THREE.IcosahedronGeometry(1, 0);
    const bpp = blobG.attributes.position;
    const tree = (x, z, s) => {
      const col = r() < 0.5 ? lin('#4a4a36') : lin('#3d4a2e');
      for (let k = 0; k < bpp.count; k++) { P.push(x + bpp.getX(k) * s, s * 1.2 + bpp.getY(k) * s * 1.1, z + bpp.getZ(k) * s); C.push(col[0], col[1], col[2]); WN.push(0); }
    };
    const WALLS = ['#a35a40', '#9a8c7a', '#c9c1b0', '#8c4a36', '#b8ab95', '#7d7f80', '#d8d2c4'];
    const ROOFS = ['#3c3c3e', '#4f4a45', '#5c5852', '#6e6a64', '#3a3632'];
    const count = detail === 'high' ? 2200 : detail === 'med' ? 1200 : 500;
    let made = 0;
    for (let t = 0; t < count * 4 && made < count; t++) {
      const rad = 300 + Math.pow(r(), 0.8) * 1150;
      const a = r() * Math.PI * 2;
      const x = cx + Math.cos(a) * (rad + (bx1 - bx0) / 2), z = cz + Math.sin(a) * (rad + (bz1 - bz0) / 2);
      if (x > bx0 - 60 && x < bx1 + 60 && z > bz0 - 60 && z < bz1 + 60) continue;
      const rd = riverDist(x, z);
      if (rd < 90) continue;
      const east = x > bx1 + 60;
      const acrossRiver = east && x > 1450 && rd > 120;
      const north = z < bz0 - 60;
      // density by region
      let pKeep = 0.15; // farmland W/S
      if (east) pKeep = 0.95; else if (north) pKeep = 0.65;
      if (r() > pKeep) continue;
      const downtown = acrossRiver && Math.hypot(x - 2250, z - 700) < 700;
      const ry = Math.round(r() * 3) * (Math.PI / 2) + (r() - 0.5) * 0.1 + (east ? -0.12 : 0);
      if (downtown) {
        const h = 9 + Math.pow(r(), 2.5) * 45;
        box(x, z, 14 + r() * 22, 14 + r() * 26, h, ry, lin(WALLS[Math.floor(r() * WALLS.length)]), lin(ROOFS[Math.floor(r() * ROOFS.length)]));
      } else if (east || north) {
        const w = 8 + r() * 6, d = 9 + r() * 6, hh = 4.5 + r() * 3, wc = lin(WALLS[Math.floor(r() * WALLS.length)]);
        box(x, z, w, d, hh, ry, wc, wc);
        gable(x, z, w + 0.6, d + 0.6, hh, 1.8 + r() * 1.6, ry + (w < d ? Math.PI / 2 : 0) * 0, lin(ROOFS[Math.floor(r() * ROOFS.length)]), wc);
        if (r() < 0.7) tree(x + (r() - 0.5) * 22, z + (r() - 0.5) * 22, 3.5 + r() * 3);
      } else {
        // farmstead: house + big barn/silo
        box(x, z, 10, 12, 6, ry, lin('#d8d2c4'), lin('#3c3c3e'));
        if (r() < 0.6) box(x + 25, z + 10, 18, 30, 9, ry, lin('#8c3a2c'), lin('#5c5852'));
      }
      made++;
    }
    // a few landmark-ish taller spires downtown (courthouse dome/towers)
    box(2250, 700, 30, 30, 38, 0.05, lin('#c9c1b0'), lin('#5d7a6a'));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute('aWin', new THREE.Float32BufferAttribute(WN, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    patch(m, {
      key: 'world-town-v1', world: true, clouds: true,
      uniforms: { uNight: ctx.uniforms.uNight, uSnow: ctx.uniforms.uSnow },
      vertexPars: 'varying vec3 vTN; attribute float aWin; varying float vWin;',
      vBegin: 'vTN = normal; vWin = aWin;',
      fragmentPars: 'uniform float uNight; uniform float uSnow; varying vec3 vTN; varying float vWin;',
      frag: {
        color_fragment: {
          after: `
            float side_ = (1.0 - step(0.5, abs(vTN.y))) * step(0.5, vWin);
            vec2 wq_ = vec2(abs(vTN.x) > 0.5 ? vWPos.z : vWPos.x, vWPos.y);
            vec2 cell_ = vec2(wq_.x / 3.0, (wq_.y - 0.8) / 3.2);
            vec2 f_ = fract(cell_);
            float win_ = side_ * step(0.25, f_.x) * step(f_.x, 0.75) * step(0.3, f_.y) * step(f_.y, 0.8) * step(0.8, vWPos.y);
            float lit_ = step(wHash12(floor(cell_) + floor(vWPos.xz / 40.0) * 7.0), 0.22);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.12, 0.14), win_ * 0.85);
            vec3 townEmit_ = vec3(1.0, 0.7, 0.4) * win_ * lit_ * uNight * 1.1;
            if (vTN.y > 0.3) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.9, 0.94), uSnow * 0.9 * smoothstep(0.3, 0.7, vTN.y));
          `,
        },
        emissivemap_fragment: { after: 'totalEmissiveRadiance += townEmit_;' },
      },
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.matrixAutoUpdate = false;
    mesh.name = 'world-town';
    parent.add(mesh);
    meshes.push(mesh);
  }
  void mergeGeometries;
  return { meshes };
}
