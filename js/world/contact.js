// Baked contact AO around building bases: footprints rasterised at ~1.35 m/px, blurred, stored as R8.
// Ground/path/plaza shaders darken where the blurred coverage is high (outside the footprint itself it falls off
// over ~2-3 m), so buildings sit in the ground instead of floating on the lawn.
import * as THREE from 'three';
import { WU } from './shaders.js';

export function buildContactAO(data, footprints) {
  const [bx0, bz0, bx1, bz1] = data.bounds;
  const N = 2048;
  const size = Math.max(bx1 - bx0, bz1 - bz0) + 120;
  const x0 = (bx0 + bx1) / 2 - size / 2, z0 = (bz0 + bz1) / 2 - size / 2;
  const k = N / size;
  const m = new Float32Array(N * N);
  const xs = [];
  for (const f of footprints) {
    if (f.mh > 2) continue; // raised parts (canopies, bridges) don't touch the ground
    const rings = [f.p, ...(f.holes || [])];
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 1; i < f.p.length; i += 2) { minZ = Math.min(minZ, f.p[i]); maxZ = Math.max(maxZ, f.p[i]); }
    const j0 = Math.max(0, Math.floor((minZ - z0) * k)), j1 = Math.min(N - 1, Math.ceil((maxZ - z0) * k));
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) / k;
      xs.length = 0;
      for (const r of rings) {
        const n = r.length;
        for (let i = 0, q = n - 2; i < n; q = i, i += 2) {
          const za = r[q + 1], zb = r[i + 1];
          if ((za > z) !== (zb > z)) xs.push(r[q] + ((z - za) / (zb - za)) * (r[i] - r[q]));
        }
      }
      xs.sort((a, b) => a - b);
      for (let t = 0; t + 1 < xs.length; t += 2) {
        const ia = Math.max(0, Math.ceil((xs[t] - x0) * k - 0.5)), ib = Math.min(N - 1, Math.floor((xs[t + 1] - x0) * k - 0.5));
        for (let i = ia; i <= ib; i++) m[j * N + i] = 1;
      }
    }
  }
  // two separable box-blur passes (radius 2 px) ~ soft 2-3 m falloff
  const tmp = new Float32Array(N * N);
  const blur = (src, dst, horiz, R) => {
    for (let a = 0; a < N; a++) {
      let acc = 0;
      for (let b = -R; b <= R; b++) { const bb = Math.min(N - 1, Math.max(0, b)); acc += horiz ? src[a * N + bb] : src[bb * N + a]; }
      for (let b = 0; b < N; b++) {
        if (horiz) dst[a * N + b] = acc / (2 * R + 1); else dst[b * N + a] = acc / (2 * R + 1);
        const add = Math.min(N - 1, b + R + 1), rem = Math.max(0, b - R);
        acc += horiz ? src[a * N + add] - src[a * N + rem] : src[add * N + a] - src[rem * N + a];
      }
    }
  };
  blur(m, tmp, true, 2); blur(tmp, m, false, 2);
  blur(m, tmp, true, 1); blur(tmp, m, false, 1);
  const out = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) out[i] = Math.min(255, m[i] * 1.6 * 255);
  const t = new THREE.DataTexture(out, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.needsUpdate = true;
  WU.tContact.value = t;
  WU.uContactXf.value.set(x0, z0, 1 / size);
  WU.uContactOn.value = 1;
  return t;
}
