// Final pass: merge the parts, normals per part, baked AO / convexity / polish / snow mask, a light far LOD, encode.
import { Mesh, merge, normals, bakeAO, convexity, decimate, weld, neighbors, smoothScalar, PointGrid, getP } from './mesh.mjs';
import { encodeStatue } from './export.mjs';

/**
 * spec: { parts: [{ m: Mesh, pol?: number | (i, p) => number, snw?: number | fn }], far: tris, aoDist, name }
 * each part's normals are computed on its own (separate parts meet with a crease, like separately modelled forms).
 */
export function finish(spec) {
  const parts = spec.parts.filter((p) => p.m && p.m.nt);
  parts.forEach((p, k) => { const bad = p.m.P.findIndex((x) => !Number.isFinite(x)); if (bad >= 0) throw new Error(`part ${k}: non-finite position (vertex ${bad / 3 | 0} of ${p.m.nv})`); });
  const meshes = parts.map((p) => {
    let m = new Mesh(p.m.P.slice(), p.m.T.slice());
    if (p.dec && p.dec < 1) { const w = weld(m, 1e-6); m = decimate(w, Math.round(w.nt * p.dec)); }
    const N = p.N || normals(m);
    const pol = m.attr('pol'), snw = m.attr('snw');
    for (let i = 0; i < m.nv; i++) {
      const q = getP(m, i);
      pol.d[i] = typeof p.pol === 'function' ? p.pol(i, q) : p.pol ?? (p.m.A.pol ? p.m.A.pol.d[i] : 0);
      snw.d[i] = typeof p.snw === 'function' ? p.snw(i, q) : p.snw ?? (p.m.A.snw ? p.m.A.snw.d[i] : 1);
    }
    const n = m.attr('n', 3); for (let i = 0; i < N.length; i++) n.d[i] = N[i];
    return m;
  });
  const all = merge(meshes);
  const N = Float64Array.from(all.A.n.d);
  const ao = bakeAO(all, { rays: spec.aoRays || 32, dist: spec.aoDist || 0.22, N });
  const aoS = smoothScalar(all, ao, 1);
  let cv = convexity(all, spec.cvScale || 0.004, N);
  cv = smoothScalar(all, cv, 2);
  const att = [Array.from(aoS, (x) => Math.min(1, x * 1.05)), Array.from(cv, (x) => Math.max(0, Math.min(1, x * 0.5 + 0.0))), all.A.pol.d, all.A.snw.d];
  const near = { P: all.P, T: all.T, N, att };
  // far: decimate a welded copy and pull attributes from the nearest near vertex
  const w = weld(new Mesh(all.P.slice(), all.T.slice()), 2e-4);
  const farM = decimate(w, spec.far || 5000);
  const fN = normals(farM);
  const grid = new PointGrid(all, 0.02, N);
  const fatt = [[], [], [], []];
  for (let i = 0; i < farM.nv; i++) {
    const j = grid.nearest(getP(farM, i), 0.08);
    for (let c = 0; c < 4; c++) fatt[c].push(j >= 0 ? att[c][j] : (c === 0 ? 1 : c === 3 ? 1 : 0));
  }
  const far = { P: farM.P, T: farM.T, N: fN, att: fatt };
  const buf = encodeStatue([near, far]);
  return { buf, info: `${all.nt} tris near (${all.nv} v), ${farM.nt} far` };
}
