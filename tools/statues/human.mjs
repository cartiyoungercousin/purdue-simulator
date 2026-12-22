// A posed MakeHuman figure: morph, scale to metres, skeleton, pose helpers (IK for limbs, hand frames, finger
// curls), skinning of any mesh that carries base weights.
import { Mesh, V, normals, getP } from './mesh.mjs';
import { morph, groupMesh, skeleton, fk, skin, ik2, Q } from './mh.mjs';

const R = (x) => x * Math.PI / 180;
export const deg = R;

/**
 * mh: loaded MakeHuman; o: { targets: [[name, w]], scale (life = 1), extra: (P) => void }
 * returns figure with rest meshes and pose() building posed meshes.
 */
export function human(mh, o) {
  const P = morph(mh, o.targets);
  const s = 0.1 * (o.scale || 1);
  for (let i = 0; i < P.length; i++) P[i] *= s;
  // soles of the (body) feet at y = 0
  let minY = Infinity; for (let i = 1; i < 13380 * 3; i += 3) minY = Math.min(minY, P[i]);
  for (let i = 1; i < P.length; i += 3) P[i] -= minY;
  let sk = skeleton(mh, P);
  if (o.headScale && o.headScale !== 1) { // sculptor's licence: a slightly larger head, blended down the neck
    const hb = sk.byName.head, c = hb.head, ids = new Set(sk.bones.filter((b) => isHeadBone(sk, b)).map((b) => b.i));
    for (let v = 0; v < P.length / 3; v++) { const L = mh.W[v]; let w = 0; for (let k = 0; k < L.length; k += 2) if (ids.has(L[k])) w += L[k + 1]; if (!w) continue; const f = 1 + (o.headScale - 1) * w; for (let a = 0; a < 3; a++) P[v * 3 + a] = c[a] + (P[v * 3 + a] - c[a]) * f; }
    sk = skeleton(mh, P);
  }
  const B = sk.byName;
  const fig = { mh, P, sk, B, s, spec: {} };
  // hand reference frames in rest: finger direction, palm normal (toward the palm), thumb side
  fig.hand = {};
  for (const side of ['L', 'R']) {
    const w = B['wrist.' + side].head, idx = B['finger2-1.' + side].head, pk = B['finger5-1.' + side].head, mid = B['finger3-1.' + side].head;
    const dir = V.norm(V.sub(mid, w)), lat = V.norm(V.sub(idx, pk));
    let palm = V.norm(V.cross(dir, lat)); if (side === 'R') palm = V.mul(palm, -1);
    // check: the palm faces the body's midline in the A pose
    const toMid = V.norm([-w[0], 0, 0]); if (V.dot(palm, toMid) < 0) palm = V.mul(palm, -1);
    const lat2 = V.norm(V.cross(palm, dir)); // a right-handed frame: dir x palm
    fig.hand[side] = { dir, palm, lat: V.norm(V.sub(lat, V.mul(dir, V.dot(lat, dir)))), curlAxis: V.norm(V.cross(dir, palm)) };
  }
  return fig;
}
/** the head bone and everything parented under it (face, eyes, jaw, tongue) */
function isHeadBone(sk, b) { while (b) { if (b.name === 'head') return true; b = b.parent >= 0 ? sk.bones[b.parent] : null; } return false; }
export const len = (fig, a, b) => V.dist(fig.B[a].head, fig.B[b].head);

/** a pose builder: accumulate ops then run fk */
export class Pose {
  constructor(fig) { this.fig = fig; this.spec = {}; }
  op(bone, o) { (this.spec[bone] ||= []).push(o); return this; }
  move(v) { this.spec.$move = v; return this; }
  run() { this.res = fk(this.fig.sk, this.spec); return this.res; }
  /** world position of a bone head under the current spec */
  at(bone) { const r = fk(this.fig.sk, this.spec); return r.H[this.fig.B[bone].i]; }
  tail(bone) { const r = fk(this.fig.sk, this.spec); return r.tail(this.fig.B[bone].i); }
  /** two-bone limb IK: arm (side L/R) or leg; target = wrist/ankle head position; pole = direction for elbow/knee */
  limb(kind, side, target, pole, { twist1 = 0, twist2 = 0 } = {}) {
    const f = this.fig;
    const [a, b, c] = kind === 'arm' ? ['upperarm01.', 'lowerarm01.', 'wrist.'] : ['upperleg01.', 'lowerleg01.', 'foot.'];
    const [a2, b2] = kind === 'arm' ? ['upperarm02.', 'lowerarm02.'] : ['upperleg02.', 'lowerleg02.'];
    const root = this.at(a + side);
    const l1 = len(f, a + side, b + side), l2 = len(f, b + side, c + side);
    const [d1, d2] = ik2(root, l1, l2, target, pole);
    this.op(a + side, { dir: d1 }); this.op(a2 + side, { dir: d1 });
    if (twist1) { this.op(a + side, { twist: twist1 / 2 }); this.op(a2 + side, { twist: twist1 / 2 }); }
    this.op(b + side, { dir: d2 }); this.op(b2 + side, { dir: d2 });
    if (twist2) { this.op(b + side, { twist: twist2 / 2 }); this.op(b2 + side, { twist: twist2 / 2 }); }
    return this;
  }
  /** orient a hand: fingers along `dir`, palm facing `palm` (world) */
  handFrame(side, dir, palm) {
    const h = this.fig.hand[side];
    // rest vectors are carried by the parent chain; the frame op maps carried rest vectors to targets
    this.op('wrist.' + side, { frame: [h.dir, h.palm, V.norm(dir), V.norm(palm)], restFrame: true });
    return this;
  }
  /** curl fingers: c = [thumb, index, middle, ring, little] each a number (radians per joint) or [j1, j2, j3]; spread */
  fingers(side, c, { spread = 0, thumbOpp = 0, thumbRoll = 0 } = {}) {
    const h = this.fig.hand[side];
    const names = [1, 2, 3, 4, 5];
    names.forEach((fi, k) => {
      const v = c[k]; const js = Array.isArray(v) ? v : [v, v * 1.1, v * 0.8];
      if (fi === 1) {
        // thumb: opposition about the hand's finger axis, then flexion about the palm normal-ish axis
        if (thumbOpp) this.op('finger1-1.' + side, { raxis: h.dir, a: thumbOpp * (side === 'L' ? 1 : -1) });
        if (thumbRoll) this.op('finger1-1.' + side, { raxis: h.palm, a: thumbRoll * (side === 'L' ? 1 : -1) });
        for (let j = 0; j < 3; j++) if (js[j]) this.op(`finger1-${j + 1}.${side}`, { raxis: h.curlAxis, a: js[j] * 0.8, rpalm: true });
        return;
      }
      const spreadA = spread * (fi - 3) * 0.12 * (side === 'L' ? -1 : 1);
      if (spreadA) this.op(`finger${fi}-1.${side}`, { raxis: h.palm, a: spreadA });
      for (let j = 0; j < 3; j++) if (js[j]) this.op(`finger${fi}-${j + 1}.${side}`, { raxis: h.curlAxis, a: js[j] });
    });
    return this;
  }
}

/** posed copy of a skinned mesh */
export function posed(fig, m, res) { return skin(m, fig.sk, res); }
export { Q };
