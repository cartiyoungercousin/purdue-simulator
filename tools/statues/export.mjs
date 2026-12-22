// Compact binary statue meshes (decoded by js/landmarks/sculpt.js loadStatue):
//   gzip( 'PSB1' u32 levels, then per level: u32 nv, u32 nt, f32 min[3], f32 step[3],
//         pos u16 x nv, y nv, z nv (deltas in vertex order, mod 65536), nrm i8 oct u nv, v nv,
//         att u8 ao nv, cv nv, pol nv, snw nv, idx (u16 if nv < 65536 else u32) high-watermark coded; 4-byte padded )
// Vertices are reordered by first use in the index buffer so that new vertices code as 0 and deltas stay small.
// Positions are snapped to every 8th step (13 bits: ~0.3 mm on a 2.5 m figure; normals are stored separately) and the baked masks to 64 levels,
// which costs nothing visible and lets gzip pack the deltas much tighter.
import zlib from 'node:zlib';

function octEnc(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / l, v = y / l;
  if (z < 0) { const ou = u; u = (1 - Math.abs(v)) * Math.sign(ou || 1); v = (1 - Math.abs(ou)) * Math.sign(v || 1); }
  return [Math.round(u * 127), Math.round(v * 127)];
}

/** level: { P, T, N (Float64Array per vertex), att: [ao, cv, pol, snw] arrays 0..1 } */
function encodeLevel(L) {
  const nv0 = L.P.length / 3, T0 = L.T;
  const remap = new Int32Array(nv0).fill(-1), order = []; const T = new Array(T0.length);
  for (let i = 0; i < T0.length; i++) { const v = T0[i]; if (remap[v] < 0) { remap[v] = order.length; order.push(v); } T[i] = remap[v]; }
  const nv = order.length, nt = T.length / 3;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const v of order) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], L.P[v * 3 + c]); mx[c] = Math.max(mx[c], L.P[v * 3 + c]); }
  const step = mx.map((x, c) => Math.max(1e-6, (x - mn[c]) / 65535));
  const wide = nv >= 65536;
  const pad = (n) => (n + 3) & ~3;
  const size = 8 + 24 + pad(nv * 6) + pad(nv * 2) + pad(nv * 4) + pad(nt * 3 * (wide ? 4 : 2));
  const buf = Buffer.alloc(size); let o = 0;
  buf.writeUInt32LE(nv, o); o += 4; buf.writeUInt32LE(nt, o); o += 4;
  for (let c = 0; c < 3; c++) { buf.writeFloatLE(mn[c], o); o += 4; } for (let c = 0; c < 3; c++) { buf.writeFloatLE(step[c], o); o += 4; }
  for (let c = 0; c < 3; c++) {
    let prev = 0;
    for (const v of order) { const q = Math.min(65535, Math.round((L.P[v * 3 + c] - mn[c]) / step[c] / 8) * 8); buf.writeUInt16LE((q - prev) & 0xffff, o); o += 2; prev = q; }
  }
  o = 32 + pad(nv * 6);
  const oct = order.map((v) => octEnc(L.N[v * 3], L.N[v * 3 + 1], L.N[v * 3 + 2]));
  for (let c = 0; c < 2; c++) for (const e of oct) { buf.writeInt8(e[c], o); o += 1; }
  o = 32 + pad(nv * 6) + pad(nv * 2);
  for (let c = 0; c < 4; c++) for (const v of order) { buf.writeUInt8(Math.max(0, Math.min(255, Math.round(L.att[c][v] * 63) * 4)), o); o += 1; }
  o = 32 + pad(nv * 6) + pad(nv * 2) + pad(nv * 4);
  let hw = 0;
  for (let i = 0; i < T.length; i++) { const code = hw - T[i]; if (T[i] === hw) hw++; if (wide) { buf.writeUInt32LE(code, o); o += 4; } else { buf.writeUInt16LE(code, o); o += 2; } }
  return buf;
}

export function encodeStatue(levels) {
  const head = Buffer.alloc(8); head.write('PSB1', 0, 'latin1'); head.writeUInt32LE(levels.length, 4);
  const raw = Buffer.concat([head, ...levels.map(encodeLevel)]);
  return zlib.gzipSync(raw, { level: 9 });
}
