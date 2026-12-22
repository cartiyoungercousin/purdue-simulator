// The statues: body shape, pose, clothing, hair and props for each figure.
// Coordinates: metres, figure facing +z, the figure's right hand at -x, y up.
import * as M from './mesh.mjs';
import { human, Pose, posed, deg, Q } from './human.mjs';
import { groupMesh } from './mh.mjs';
import * as G from './garments.mjs';
import { tagRest, rest, cutRest, eyes, hairShell, boot, slab, orientOutward, sphereMesh } from './parts.mjs';

const { V, getP, setP, normals, smoothstep, clamp, fbm, panel, offset, smooth, merge, PointGrid, subdivide, tube, lathe, roundBox, basis } = M;
const MAC = (n) => 'macrodetails/' + n;
const lerp = (a, b, t) => a + (b - a) * t;
/** piecewise-linear lookup: pts [[x, y], ...] sorted by x */
const pw = (pts) => (x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; const t = (x - x0) / (x1 - x0); return y0 + (y1 - y0) * t * t * (3 - 2 * t); } return pts[pts.length - 1][1]; };
const unionGrid = (list, cell = 0.03) => { const m = merge(list.map((x) => new M.Mesh(x.P, x.T))); return new PointGrid(m, cell); };

// =====================================================================================  John Purdue
// Julie Rotblatt-Amrany's bronze (2013, 1 1/4 life size) on Memorial Mall: seated upright at the right end of a
// long bench (the free seat to his right, the viewer's left); heavy, older, clean-shaven, receding hair brushed
// back over the ears. Open knee-length frock coat whose skirts lie on the bench; waistcoat with buttons and a
// watch chain; high collar and bow tie; full trousers over ankle boots, right foot forward. Open book under his
// right hand on his right thigh; cane in his left hand, knob at his waist, tip by his right foot.
export const JP = { SEAT: 0.5625, BENCH: { x0: -2.25, x1: 0.5, z0: -0.44, z1: 0.17 } };
function johnPurdue(mh) {
  const fig = human(mh, {
    scale: 1.25, headScale: 1.07,
    targets: [[MAC('caucasian-male-old'), 0.6], [MAC('caucasian-male-young'), 0.4], [MAC('universal-male-old-averagemuscle-maxweight'), 0.85],
      ['nose/nose-scale-horiz-incr', 0.15], ['chin/chin-prominent-incr', 0.2], ['mouth/mouth-angles-down', 0.1]],
  });
  const B = fig.B, SOLE = 0.022;
  const hip0 = B['upperleg01.L'].head, ank0 = B['foot.L'].head[1];
  const CANE = V.norm([-0.33, -1, 0.42]); // from the knob down to the tip
  // ---------------------------------------------------------------- pose (two passes: hand on the book)
  const makePose = (wrR, wrL) => {
    const p = new Pose(fig);
    p.move([0, JP.SEAT + 0.125 - hip0[1], -0.13 - hip0[2]]);
    p.op('root', { rot: [1, 0, 0], a: deg(-6) });
    p.op('spine04', { rot: [1, 0, 0], a: deg(4) });
    p.op('spine02', { rot: [1, 0, 0], a: deg(3) });
    p.op('neck02', { rot: [1, 0, 0], a: deg(-3) });
    p.op('head', { rot: [0, 1, 0], a: deg(5) }); p.op('head', { rot: [1, 0, 0], a: deg(3) });
    p.limb('leg', 'R', [-0.24, ank0 + SOLE, 0.56], [0, 1, 0.6]);
    p.limb('leg', 'L', [0.2, ank0 + SOLE, 0.42], [0, 1, 0.6]);
    p.op('foot.R', { world: Q.axis([0, 1, 0], deg(-16)) }); p.op('foot.L', { world: Q.axis([0, 1, 0], deg(6)) });
    p.limb('arm', 'R', wrR, [-1, -0.6, -0.5]);
    p.limb('arm', 'L', wrL, [1, -0.8, -0.5]);
    p.handFrame('R', [-0.12, -0.22, 1], [0.05, -1, 0.2]);
    p.handFrame('L', V.cross(V.mul(CANE, -1), [-1, 0, 0.25]), [-1, 0, 0.25]);
    p.fingers('R', [0.15, [0.1, 0.12, 0.1], [0.12, 0.16, 0.1], [0.16, 0.2, 0.12], [0.22, 0.25, 0.15]], { spread: 0.3 });
    // the thumb lies along the shaft, pointing up it
    p.fingers('L', [[0.4, 0.5, 0.45], [1.15, 1.35, 0.9], [1.25, 1.4, 1.0], [1.3, 1.45, 1.0], [1.35, 1.45, 1.0]], { thumbOpp: -0.3 });
    return p.run();
  };
  const bodyR = tagRest(G.bodyRest(fig));
  const wrR = [-0.215, 0.88, 0.16], wrL = [0.205, 0.85, 0.27];
  let pose = makePose(wrR, wrL);
  // where the book lies: on top of the right thigh under the palm
  const handW = G.boneWeight(fig, bodyR, /^(metacarpal|finger|wrist)/);
  const palmOf = (pz) => { const bp = posed(fig, bodyR, pz); let c = [0, 0, 0], n = 0, under = 1e9; for (let i = 0; i < bp.nv; i++) { const r = rest(bp, i); if (r[0] < -0.3 && handW[i] > 0.6 && true) { const q = getP(bp, i); c = V.add(c, q); n++; under = Math.min(under, q[1]); } } return { c: V.mul(c, 1 / n), under, bp }; };
  let pr = palmOf(pose);
  const legTop = (bp, x, z) => { let y = -1; for (let i = 0; i < bp.nv; i++) { const r = rest(bp, i); if (r[1] > hip0[1] || Math.abs(r[0]) > 0.3) continue; const q = getP(bp, i); if (Math.hypot(q[0] - x, q[2] - z) < 0.025) y = Math.max(y, q[1]); } return y; };
  const BOOK = { T: 0.013, board: 0.006 };
  const bookAt = [pr.c[0] + 0.005, 0, pr.c[2] + 0.01];
  const thighTop = legTop(pr.bp, bookAt[0], bookAt[2]) + 0.011; // over the trouser cloth
  bookAt[1] = thighTop;
  const bookTop = thighTop + BOOK.board + BOOK.T + 0.001;
  wrR[1] += bookTop - pr.under + 0.001;
  pose = makePose(wrR, wrL);
  pr = palmOf(pose);
  const body = pr.bp;
  // ---------------------------------------------------------------- rest-pose cuts
  const L = {
    waist: B.spine03.head[1], neck: B.neck01.head[1],
    wrist: { L: B['wrist.L'].head, R: B['wrist.R'].head }, elbow: { L: B['lowerarm01.L'].head, R: B['lowerarm01.R'].head },
  };
  const foreS = (q, side) => { const w = L.wrist[side], e = L.elbow[side], d = V.norm(V.sub(w, e)); return V.dot(V.sub(q, w), d); };
  const sideOf = (q) => (q[0] >= 0 ? 'L' : 'R');
  const tR = tagRest(G.tights(fig, 1));
  const armW = G.boneWeight(fig, tR, /^(upperarm|lowerarm|shoulder|wrist)/);
  const isSide = (q, s) => Math.sign(q[0]) === (s === 'L' ? 1 : -1);
  // trousers: waist to just above the boot, legs loosened into straight tubes
  let trous = G.cut(tR, (q, i) => Math.max(q[1] - (L.waist - 0.02), (ank0 + 0.055) - q[1], armW[i] - 0.5));
  for (const s of ['L', 'R']) {
    const kn = B['lowerleg01.' + s].head, an = B['foot.' + s].head, hp = B['upperleg01.' + s].head;
    G.inflate(trous, kn, [an[0], an[1] - 0.02, an[2]], (t) => lerp(0.074, 0.086, t), (q) => (isSide(q, s) ? 1 : 0));
    G.inflate(trous, V.lerp(hp, kn, 0.45), kn, (t) => lerp(0.085, 0.074, t), (q) => (isSide(q, s) ? 1 : 0));
  }
  // waistcoat: high V neck, pointed fronts below the waist
  const fr = (q) => smoothstep(-0.06, 0.04, q[2]); // 0 at the back, 1 at the front
  const vNeck = (q) => lerp(L.neck + 0.01, L.neck - 0.2 + Math.abs(q[0]) * 1.6, fr(q));
  const vBot = (q) => lerp(L.waist - 0.05, L.waist - 0.165 + 0.075 * smoothstep(0.0, 0.12, Math.abs(q[0])), fr(q));
  let vest = G.cut(tR, (q, i) => Math.max(vBot(q) - q[1], q[1] - vNeck(q), armW[i] - 0.35));
  // shirt front in the V, with a placket
  let shirt = G.cut(tR, (q, i) => Math.max(L.neck - 0.24 - q[1], q[1] - (L.neck + 0.03), armW[i] - 0.3, -q[2]));
  // coat body and sleeves above the waist seam, open down the front
  const edge = pw([[L.waist, 0.1], [L.waist + 0.12, 0.11], [L.waist + 0.2, 0.112], [L.neck - 0.14, 0.085], [L.neck - 0.02, 0.06], [L.neck + 0.1, 0.06]]);
  const neckLine = (q) => L.neck + 0.005 + 0.025 * smoothstep(0.0, -0.08, q[2]);
  let coat = G.cut(tR, (q, i) => {
    const s = sideOf(q), fa = armW[i] > 0.5 ? foreS(q, s) + 0.035 : -1;
    const open = q[2] > 0.0 && armW[i] < 0.5 ? edge(q[1]) - Math.abs(q[0]) : -1;
    return Math.max(armW[i] < 0.5 ? L.waist - q[1] : -1, q[1] - neckLine(q), fa, open);
  });
  for (const s of ['L', 'R']) {
    const sh = B['upperarm01.' + s].head, el = B['lowerarm01.' + s].head, wr = B['wrist.' + s].head;
    const mine = (q) => (isSide(q, s) && Math.abs(q[0]) > 0.2 ? 1 : 0);
    G.inflate(coat, V.lerp(sh, el, 0.3), el, () => 0.066, mine);
    G.inflate(coat, el, wr, (t) => lerp(0.062, 0.058, t), mine);
  }
  // ---------------------------------------------------------------- pose the cloth, let it settle on the layers below
  const sk = (m) => posed(fig, m, pose);
  const helperEyes = sk(groupMesh(mh, fig.P, ['helper-l-eye', 'helper-r-eye']));
  trous = sk(trous); vest = sk(vest); shirt = sk(shirt); coat = sk(coat);
  // what the cloth rests on: the body with its anatomy (chest, belly, groin, deltoids) smoothed away; the face,
  // hands and feet are kept
  const proxy = body.clone();
  { const pin = new Uint8Array(proxy.nv); for (let i = 0; i < proxy.nv; i++) { const r = rest(proxy, i); pin[i] = r[1] > L.neck + 0.02 || r[1] < ank0 + 0.04 || (Math.abs(r[0]) > 0.3 && foreS(r, sideOf(r)) > -0.02) ? 1 : 0; } smooth(proxy, 40, 1, { pin }); }
  // and a soft filler in the fork of the thighs, so the trousers span the lap instead of following the body in
  const hipC = V.mul(V.add(pose.H[B['upperleg01.L'].i], pose.H[B['upperleg01.R'].i]), 0.5);
  const filler = sphereMesh([0, 0, 0], 1, 3);
  for (let i = 0; i < filler.nv; i++) { const q = getP(filler, i); setP(filler, i, [hipC[0] + q[0] * 0.08, hipC[1] - 0.008 + q[1] * 0.06, hipC[2] + 0.12 + q[2] * 0.16]); }
  const bodyGrid = unionGrid([proxy, filler], 0.04);
  // the lap: cloth bridges the groin and the fold of the hips (extra relaxation there)
  const lapK = (i) => { const r = rest(trous, i); return 1 + 6 * smoothstep(0.1, 0.02, Math.abs(r[0])) * smoothstep(hip0[1] - 0.25, hip0[1] - 0.05, r[1]) * smoothstep(L.waist + 0.02, L.waist - 0.12, r[1]); };
  G.clothRelax(trous, bodyGrid, 0.007, { iters: 30, maxR: 0.06, w: (i) => Math.min(1.6, 0.4 * lapK(i)) });
  for (const s of ['L', 'R']) {
    const hp = pose.H[B['upperleg01.' + s].i], kn = pose.H[B['lowerleg01.' + s].i], an = pose.H[B['foot.' + s].i];
    const mine = (q, i) => (isSide(rest(trous, i), s) ? 1 : 0);
    G.jointFolds(trous, hp, kn, an, { amp: 0.009, radius: 0.2, k: 7, phase: s === 'L' ? 0 : 1.3, mask: mine, outer: 0.12 });
    G.jointFolds(trous, pose.H[B.spine03.i], hp, kn, { amp: 0.006, radius: 0.22, k: 6, phase: s === 'L' ? 0.5 : 2, mask: (q, i) => mine(q, i) * smoothstep(0.02, 0.1, Math.abs(rest(trous, i)[0])), outer: 0.0 });
    const NN = normals(trous);
    for (let i = 0; i < trous.nv; i++) { // the break: ripples just above the hem
      if (!mine(null, i)) continue; const r = rest(trous, i); const h = r[1] - (ank0 + 0.055); if (h > 0.16) continue;
      const a = 0.005 * smoothstep(0.16, 0.02, h) * (0.6 + 0.4 * Math.sin(Math.atan2(r[0] - B['foot.' + s].head[0], r[2]) * 2 + 1));
      const d = a * Math.sin(h * 55 + fbm(r[0] * 30, r[1] * 9, r[2] * 30) * 2.5);
      setP(trous, i, V.add(getP(trous, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], d)));
    }
  }
  G.rumple(trous, 0.0022, 7, 1);
  G.clothRelax(shirt, bodyGrid, 0.004, { iters: 10, maxR: 0.06 });
  G.clothRelax(vest, unionGrid([proxy, filler, trous, shirt], 0.04), 0.008, { iters: 14, maxR: 0.06 });
  G.rumple(vest, 0.0012, 8, 5);
  G.clothRelax(coat, unionGrid([proxy, vest, trous, shirt], 0.04), 0.011, { iters: 16, maxR: 0.07 });
  for (const s of ['L', 'R']) {
    const sh = pose.H[B['upperarm01.' + s].i], el = pose.H[B['lowerarm01.' + s].i], wr = pose.H[B['wrist.' + s].i];
    G.jointFolds(coat, sh, el, wr, { amp: 0.008, radius: 0.18, k: 7, phase: s === 'L' ? 0.3 : 1.9, mask: (q, i) => (isSide(rest(coat, i), s) && Math.abs(rest(coat, i)[0]) > 0.25 ? 1 : 0), outer: 0.1 });
  }
  G.rumple(coat, 0.0018, 6, 3);
  // ---------------------------------------------------------------- lapels, collars, cuffs, buttons, chain
  const lapW = pw([[L.waist + 0.03, 0.0], [L.waist + 0.13, 0.04], [L.neck - 0.17, 0.072], [L.neck - 0.08, 0.08], [L.neck - 0.055, 0.065]]);
  let lapel = cutRest(coat, (q) => {
    if (q[2] < 0.0) return 1;
    return Math.max(Math.abs(q[0]) - (edge(q[1]) + lapW(q[1])), q[1] - (L.neck - 0.05), L.waist + 0.03 - q[1]);
  });
  const lapelP = panel(lapel, 0.006, -0.002, { closed: true, round: 0.003 });
  const neckO = pose.H[B.neck01.i], neckUp = V.norm(V.sub(pose.H[B.head.i], neckO));
  const fwd = V.norm(V.cross([1, 0, 0], neckUp));
  const coatCollar = collarBand(body, neckO, neckUp, fwd, { y0: -0.025, y1: 0.035, open: 0.8, out: 0.032, roll: 0.03, lean: 0.25, th: 0.006 });
  const shirtCollar = collarBand(body, neckO, neckUp, fwd, { y0: 0.0, y1: 0.078, open: 0.1, out: 0.007, roll: 0, lean: 0.03, th: 0.003 });
  const tieC = V.add(neckO, V.add(V.mul(neckUp, 0.03), V.mul(fwd, collarRadius(body, neckO, neckUp, fwd, 0.03, 0) + 0.014)));
  const tie = bowTie(tieC, fwd, neckUp);
  const vN = normals(vest), sN = normals(shirt);
  const onMesh = (m, NN, rx, ry) => { let best = -1, bd = 1e9; for (let i = 0; i < m.nv; i++) { const r = rest(m, i); if (r[2] < 0) continue; const d = Math.hypot(r[0] - rx, r[1] - ry); if (d < bd) { bd = d; best = i; } } return { p: getP(m, best), n: [NN[best * 3], NN[best * 3 + 1], NN[best * 3 + 2]] }; };
  const buttons = [];
  for (let k = 0; k < 6; k++) { const s = onMesh(vest, vN, 0, L.neck - 0.215 - k * 0.052); buttons.push(button(s.p, s.n, 0.0085)); }
  for (let k = 0; k < 2; k++) { const s = onMesh(shirt, sN, 0, L.neck - 0.06 - k * 0.06); buttons.push(button(s.p, s.n, 0.0045)); }
  const placket = (() => { const pts = []; for (let k = 0; k <= 8; k++) { const s = onMesh(shirt, sN, 0, L.neck - 0.01 - k * 0.022); pts.push(V.add(s.p, V.mul(s.n, 0.0015))); } return tube(pts, () => [0.011, 0.0018], { seg: 8, side: [1, 0, 0] }); })();
  // watch chain: from the buttonhole, a shallow loop to the pocket; snapped to the cloth then smoothed and lifted
  let chainPts = []; for (let k = 0; k <= 24; k++) { const t = k / 24; chainPts.push(onMesh(vest, vN, lerp(0.004, 0.125, t), L.waist - 0.025 - Math.sin(t * Math.PI) * 0.045 + t * 0.012).p); }
  for (let it = 0; it < 12; it++) chainPts = chainPts.map((p, k) => (k === 0 || k === chainPts.length - 1 ? p : V.mul(V.add(V.add(chainPts[k - 1], chainPts[k + 1]), V.mul(p, 2)), 0.25)));
  { const vg = new PointGrid(vest, 0.03); chainPts = chainPts.map((p) => { const s = vg.sd(p, 0.05); return s.i >= 0 ? V.add(p, V.mul(s.n, 0.0035 - s.d)) : p; }); }
  const chain = tube(chainPts, 0.0024, { seg: 6 });
  const pocket = (() => { const s = onMesh(vest, vN, 0.135, L.waist - 0.012); return roundBox([0.032, 0.0022, 0.004], 0.0018, { o: V.add(s.p, V.mul(s.n, 0.001)), ...basis(s.n, [0, 1, 0]) }); })();
  const cuffs = [];
  for (const s of ['L', 'R']) {
    const el = pose.H[B['lowerarm01.' + s].i], wr = pose.H[B['wrist.' + s].i], d = V.norm(V.sub(wr, el));
    const ref = [0, 1, 0];
    // the coat cuff: the end of the sleeve itself, thickened into a turned-back band
    const band = cutRest(coat, (q) => { if (!isSide(q, s) || Math.abs(q[0]) < 0.2) return 1; const f = foreS(q, s); return Math.max(-0.085 - f, f + 0.034); });
    offset(band, 0.0025);
    cuffs.push(panel(band, 0.004, 0.0, { closed: true, round: 0.002 }));
    const r0 = Math.max(...[-0.045, -0.03, -0.015].map((o) => collarRadius(body, V.add(wr, V.mul(d, o)), d, ref, 0, 0))) + 0.004;
    cuffs.push(orientOutward(G.loft([-0.05, -0.036, -0.012, -0.006].map((o, k) => G.ring(V.add(wr, V.mul(d, o)), d, ref, 24, r0 + (k === 0 || k === 3 ? 0.0 : 0.0025))))));
  }
  // ---------------------------------------------------------------- coat skirts draped on the bench
  const skirt = coatSkirts(fig, pose, coat, [proxy, trous, vest, coat], { L, len: 0.44 });
  // ---------------------------------------------------------------- boots
  const boots = [];
  for (const s of ['L', 'R']) {
    const foot = []; for (let i = 0; i < body.nv; i++) { const r = rest(body, i); if (isSide(r, s) && r[1] < ank0 + 0.03) foot.push(getP(body, i)); }
    const an = pose.H[B['foot.' + s].i], toe = pose.H[B['toe3-1.' + s].i], kn = pose.H[B['lowerleg01.' + s].i];
    const leg = V.norm(V.sub(kn, an));
    const ra = B['foot.' + s].head; // rest: the shin is near vertical, so measure the leg there
    const legR = (h) => { let r = 0.035; for (let i = 0; i < body.nv; i++) { const rr = rest(body, i); if (!isSide(rr, s) || Math.abs(rr[1] - (ank0 + Math.max(h, 0.02))) > 0.01) continue; const d = Math.hypot(rr[0] - ra[0], rr[2] - ra[2]); if (d < 0.09) r = Math.max(r, d); } return Math.min(r, 0.065); };
    boots.push(...boot(foot, an, toe, leg, legR, { soleY: SOLE }));
  }
  // ---------------------------------------------------------------- head: hair and eyes
  const hair = jpHair(body, [0, B['eye.L'].head[1] + 0.015, B.head.head[2] - 0.03]);
  const eyeBalls = eyes(fig, helperEyes, pose, { s: 1.25, depth: 0.0008, pupil: 0.0028 });
  // ---------------------------------------------------------------- props
  const book = openBook(pose, B, bookAt, BOOK);
  const K = avgP(['finger2-1', 'finger3-1', 'finger4-1', 'finger5-1'].map((n) => pose.H[B[n + '.L'].i]));
  const D = avgP(['finger2-3', 'finger3-3', 'finger4-3', 'finger5-3'].map((n) => pose.H[B[n + '.L'].i]));
  const grip = V.lerp(K, D, 0.5);
  const tipT = grip[1] / -CANE[1];
  const cane = caneProp(V.sub(grip, V.mul(CANE, 0.14)), V.add(grip, V.mul(CANE, tipT)));
  // ---------------------------------------------------------------- the skin that shows: face, neck under the collar, hands
  const vis = (q) => q[1] > L.neck - 0.02 || (Math.abs(q[0]) > 0.3 && foreS(q, sideOf(q)) > -0.04);
  const bodyVis = M.subset(body, (t) => [0, 1, 2].some((k) => vis(rest(body, body.T[t * 3 + k]))));
  const parts = [
    { m: bodyVis, snw: 0.2 },
    ...eyeBalls.map((m) => ({ m, snw: 0 })),
    { m: panel(trous, 0.0, 0.006, { round: 0.003 }), dec: 0.5 },
    { m: panel(vest, 0.0, 0.006, { round: 0.003 }), dec: 0.5 },
    { m: panel(shirt, 0.0, 0.003) }, { m: placket },
    { m: panel(coat, 0.0, 0.008, { round: 0.005 }), dec: 0.55 },
    { m: lapelP, dec: 0.6 },
    { m: coatCollar }, { m: shirtCollar }, { m: tie },
    ...buttons.map((m) => ({ m, pol: 0.25 })), { m: chain, pol: 0.5 }, { m: pocket },
    ...cuffs.map((m) => ({ m })),
    { m: skirt, dec: 0.85 },
    ...boots.map((m) => ({ m })),
    { m: hair, snw: 1, dec: 0.7 },
    ...book.map((m) => ({ m, pol: 0.15 })),
    ...cane.map((m, k) => ({ m, pol: k === 0 ? 0.7 : 0.2 })),
  ];
  return { parts, far: 6000, aoDist: 0.2 };
}
const avgP = (a) => V.mul(a.reduce((s, p) => V.add(s, p), [0, 0, 0]), 1 / a.length);
/** radius of the posed body around axis (o, up) at height h, direction a (radians from fwd) */
function collarRadius(body, o, up, fwd, h, a) {
  const f = G.surfaceRadius(body, V.add(o, V.mul(up, h)), up, fwd, 48, { maxR: 0.2, band: 0.012 });
  return f(a);
}
/**
 * A collar band round the neck: rises from y0 to y1 along the neck axis, sits `out` off the skin, rolls over
 * (roll > 0: folded down at the top, like a coat collar), open at the front over +-open radians.
 */
function collarBand(body, o, up, fwd, { y0, y1, open, out, roll = 0, lean = 0, n = 40, th = 0.005 }) {
  const R = [];
  for (const h of [y0, (y0 + y1) / 2, y1]) R.push(G.surfaceRadius(body, V.add(o, V.mul(up, h)), up, fwd, 64, { maxR: 0.25, band: 0.012 }));
  const side = V.norm(V.cross(up, fwd));
  const at = (a, h, extra) => { // a from front, around
    const k = (h - y0) / (y1 - y0), r = (k < 0.5 ? lerp(R[0](a), R[1](a), k * 2) : lerp(R[1](a), R[2](a), k * 2 - 1)) + extra + lean * (h - y0);
    const dir = V.add(V.mul(fwd, Math.cos(a)), V.mul(side, Math.sin(a)));
    return V.add(o, V.add(V.mul(up, h), V.mul(dir, r)));
  };
  const cols = []; for (let j = 0; j <= n; j++) cols.push(open + (j / n) * (Math.PI * 2 - 2 * open));
  const rows = [];
  // cloth centre-line: up the neck, and for a rolled collar over the top and down the outside
  const prof = roll > 0
    ? [[y0, out], [y1 - 0.012, out + 0.001], [y1 - 0.002, out + 0.006], [y1 - 0.004, out + 0.015], [y1 - roll * 0.6, out + roll * 0.75], [y1 - roll, out + roll * 0.95]]
    : [[y0, out], [(y0 + y1) / 2, out], [y1, out + 0.001]];
  for (const [h, e] of prof) rows.push(cols.map((a) => at(a, h, e)));
  const m = G.loft(rows, { wrap: false });
  return panel(m, th / 2, th / 2, { closed: true, round: th * 0.5 });
}
function bowTie(c, fwd, up) {
  const side = V.norm(V.cross(up, fwd)), parts = [];
  for (const s of [-1, 1]) {
    const lobe = sphereMesh([0, 0, 0], 1, 2);
    for (let i = 0; i < lobe.nv; i++) {
      const [x, y, z] = getP(lobe, i); const w = 0.028, h = 0.018 * (0.55 + 0.45 * Math.abs(x)), d = 0.009;
      const lx = (x * 0.5 + 0.5) * w * s, pinch = 1 - 0.5 * smoothstep(0.4, 0, Math.abs(lx) / w);
      const pp = V.add(c, V.add(V.mul(side, lx), V.add(V.mul(up, y * h * pinch), V.mul(fwd, z * d * pinch))));
      setP(lobe, i, pp);
    }
    parts.push(lobe);
  }
  const knot = sphereMesh([0, 0, 0], 1, 2); for (let i = 0; i < knot.nv; i++) { const [x, y, z] = getP(knot, i); setP(knot, i, V.add(c, V.add(V.mul(side, x * 0.008), V.add(V.mul(up, y * 0.01), V.mul(fwd, 0.004 + z * 0.007))))); }
  parts.push(knot);
  return merge(parts);
}
function button(p, n, r) {
  const B = basis(n, [0, 1, 0]);
  return lathe([[0.0001, 0.0035], [r * 0.6, 0.0033], [r, 0.0018], [r * 1.02, 0.0], [r * 0.9, -0.002]], 14, { o: p, ax: B.ax, ay: B.az, az: B.ay });
}
/** draped frock-coat skirts from the posed waist seam, lying on the bench and over the thighs */
function coatSkirts(fig, pose, coat, layers, { L, len }) {
  // the seam: coat boundary vertices whose rest height is at the waist cut
  const loops = M.boundaryLoops(coat);
  let seam = [];
  for (const lp of loops) { const s = lp.filter((v) => Math.abs(rest(coat, v)[1] - L.waist) < 0.004); if (s.length > seam.length) seam = s; }
  // order around the back: by rest angle from the front (+z), from the left front edge (+x) round to the right
  const ang = (v) => { const r = rest(coat, v); let a = Math.atan2(r[0], r[2]); if (a < 0) a += Math.PI * 2; return a; };
  seam = seam.filter((v) => Math.abs(rest(coat, v)[0]) < 0.4).sort((a, b) => ang(a) - ang(b));
  const C = 60, R = 30;
  const top = resamplePoly(seam.map((v) => getP(coat, v)), C);
  // the skirts lie under the arms: collide with the torso and legs only
  const noArms = layers.map((m) => { if (!m.W || !m.W.length) return m; const w = G.boneWeight(fig, m, /^(upperarm|lowerarm|wrist|metacarpal|finger)/); return M.subset(m, (t) => w[m.T[t * 3]] < 0.4 && w[m.T[t * 3 + 1]] < 0.4 && w[m.T[t * 3 + 2]] < 0.4); });
  const grid = unionGrid(noArms, 0.03);
  const { x0, x1, z0, z1 } = JP.BENCH, SEAT = JP.SEAT, TH = 0.009;
  const hc = V.mul(V.add(pose.H[fig.B['upperleg01.L'].i], pose.H[fig.B['upperleg01.R'].i]), 0.5);
  const collide = (q) => {
    let p = q;
    if (p[0] > x0 && p[0] < x1 && p[2] > z0 && p[2] < z1 && p[1] < SEAT + TH) {
      const dTop = SEAT + TH - p[1], dBack = p[2] - z0, dFront = z1 - p[2], dEnd = x1 - p[0];
      const m = Math.min(dTop, dBack, dFront, dEnd);
      p = m === dTop ? [p[0], SEAT + TH, p[2]] : m === dBack ? [p[0], p[1], z0 - TH] : m === dFront ? [p[0], p[1], z1 + TH] : [x1 + TH, p[1], p[2]];
    }
    if (p[1] < 0.01) p = [p[0], 0.01, p[2]];
    for (let k = 0; k < 2; k++) { const s = grid.sd(p, 0.06); if (s.i >= 0 && s.d < TH) p = V.add(p, V.mul(s.n, TH - s.d)); }
    return p;
  };
  // each column of cloth falls from the seam under its own weight, a little stiff, and slides off whatever it
  // meets (hips, thighs, the bench top), like a hanging strip
  const cols = top.map((t, c) => {
    const u = c / (C - 1), h = (len / (R - 1)) * (0.35 + 0.65 * smoothstep(0, 0.2, u) * smoothstep(1, 0.8, u)); // rounded front corners
    const out = V.norm([t[0] - hc[0], 0, t[2] - hc[2]]);
    let pos = t, dir = V.norm(V.add(V.mul(out, 0.3), [0, -1, 0]));
    const col = [t];
    for (let r = 1; r < R; r++) {
      const fr = smoothstep(0.25, 0.0, Math.min(u, 1 - u)), st = lerp(0.72, 0.35, fr); // the front corners hang limp
      const nd = V.norm(V.add(V.mul(dir, st), V.add([0, -(1 - st), 0], V.mul(out, 0.16 * (1 - fr)))));
      let np = V.add(pos, V.mul(nd, h));
      for (let k = 0; k < 4; k++) { np = collide(np); np = V.add(pos, V.mul(V.norm(V.sub(np, pos)), h)); }
      dir = V.norm(V.sub(np, pos)); if (dir[1] > 0) dir = V.norm([dir[0], 0, dir[2]]); // hanging cloth never climbs
      pos = np; col.push(np);
    }
    return col;
  });
  // let neighbouring columns agree (cloth is one piece), then collide again
  for (let it = 0; it < 30; it++) {
    const nx = cols.map((col, c) => col.map((p, r) => { if (r === 0) return p; const a = cols[Math.max(0, c - 1)][r], b = cols[Math.min(C - 1, c + 1)][r], u = col[r - 1], d = col[Math.min(R - 1, r + 1)];
      const lap = V.add(V.mul(V.add(a, b), 0.3), V.mul(V.add(u, d), r === R - 1 ? 0 : 0.1)); return collide(V.add(V.mul(p, r === R - 1 ? 0.4 : 0.2), lap)); }));
    for (let c = 0; c < C; c++) cols[c] = nx[c];
  }
  const sheet = new M.Mesh();
  for (let c = 0; c < C; c++) for (let r = 0; r < R; r++) sheet.P.push(...cols[c][r]);
  const vent = (c) => c === Math.floor((C - 1) / 2); // the back vent between the two tails
  for (let c = 0; c < C - 1; c++) for (let r = 0; r < R - 1; r++) { if (vent(c) && r > 3) continue; const a = c * R + r, b = (c + 1) * R + r; sheet.T.push(a, a + 1, b, b, a + 1, b + 1); }
  orientOutwardFrom(sheet, hc);
  // soft folds that open out toward the hem (pressed flat where the cloth lies on the bench)
  const NN = normals(sheet);
  for (let c = 0; c < C; c++) for (let r = 1; r < R; r++) {
    const i = c * R + r, t = r / (R - 1);
    const w = Math.sin(c * 0.44 + fbm(c * 0.21, t * 2, 3.1) * 2.4);
    const a = 0.016 * smoothstep(0.05, 0.7, t) * (Math.pow(Math.max(0, w), 1.5) - 0.25 * Math.pow(Math.max(0, -w), 2));
    setP(sheet, i, collide(V.add(getP(sheet, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], a))));
  }
  smooth(sheet, 2, 0.5);
  return panel(sheet, 0.0035, 0.0035, { closed: true, round: 0.0035 });
}
/** flip triangles so the normals face away from a point */
function orientOutwardFrom(m, o) {
  const NN = normals(m); let s = 0;
  for (let i = 0; i < m.nv; i++) s += V.dot(V.sub(getP(m, i), o), [NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]]);
  if (s < 0) for (let t = 0; t < m.T.length; t += 3) { const k = m.T[t + 1]; m.T[t + 1] = m.T[t + 2]; m.T[t + 2] = k; }
  return m;
}
function resamplePoly(pts, n) {
  const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + V.dist(pts[i], pts[i - 1]));
  const out = []; let j = 0;
  for (let k = 0; k < n; k++) { const s = (k / (n - 1)) * d[d.length - 1]; while (j < d.length - 2 && d[j + 1] < s) j++; const t = (s - d[j]) / (d[j + 1] - d[j] || 1); out.push(V.lerp(pts[j], pts[j + 1], t)); }
  return out;
}
/** John Purdue's hair: receding, brushed straight back, full over the tops of the ears and at the nape */
function jpHair(body, c) {
  // hairline as an elevation (from the cranium centre c) for each azimuth from the front: high and receding at
  // the forehead and temples, above the ears, low at the nape
  const E = pw([[0, 0.66], [0.4, 0.76], [0.7, 0.64], [1.1, 0.46], [1.4, 0.4], [1.75, 0.28], [2.0, 0.02], [2.5, -0.38], [Math.PI, -0.52]]);
  const dirOf = (q) => V.norm(V.sub(q, c));
  const keep = (q) => { const d = dirOf(q), az = Math.atan2(Math.abs(d[0]), d[2]); return Math.asin(clamp(d[1], -1, 1)) - E(az); };
  const thick = (q) => { const d = dirOf(q), az = Math.atan2(Math.abs(d[0]), d[2]), el = Math.asin(clamp(d[1], -1, 1)); return lerp(0.007, 0.015, smoothstep(0.5, 2.3, az)) + 0.005 * smoothstep(1.1, 1.7, az) * smoothstep(0.9, 0.3, el); };
  const locks = (q, p, dist) => {
    // strands sweep from the hairline straight back and, at the sides, back and down behind the ears
    const phi = Math.atan2(q[0], (q[1] - (c[1] - 0.05)));
    // broad combed locks with narrow partings between them (irregular in width), finer strands on top
    const w = Math.sin(phi * 11 + fbm(q[0] * 7, q[1] * 7, q[2] * 4) * 3.2);
    const lock = -0.0034 * Math.pow(1 - Math.abs(w), 5) * (0.6 + 0.4 * fbm(q[0] * 9 + 3, q[1] * 9, q[2] * 9));
    const cross = 0.0007 * Math.sin(phi * 62 + fbm(q[0] * 25, q[1] * 25, q[2] * 8) * 3) + fbm(q[0] * 30, q[1] * 30, q[2] * 30) * 0.0005;
    return (lock + cross) * smoothstep(0.004, 0.02, dist);
  };
  return hairShell(body, keep, thick, locks, { levels: 2 });
}
/** open book on the right thigh under the right hand (boards, page blocks curving into the gutter) */
function openBook(pose, B, at, { T = 0.013 } = {}) {
  const kn = pose.H[B['lowerleg01.R'].i], hp = pose.H[B['upperleg01.R'].i];
  const thighDir = V.norm(V.sub(kn, hp));
  const c = [at[0], at[1] + 0.003, at[2]];
  // book frame: z along the spine (across the thigh), x across the open pages (along the thigh), y up
  const bx = V.norm([thighDir[0], 0, thighDir[2]]), by = [0, 1, 0], bz = V.cross(bx, by);
  const W = 0.105, H = 0.15, OPEN = 0.13;
  const toW = (q) => V.add(c, V.add(V.mul(bx, q[0]), V.add(V.mul(by, q[1]), V.mul(bz, q[2]))));
  const parts = [];
  for (const s of [-1, 1]) {
    const a = s * OPEN, ca = Math.cos(a), sa = Math.sin(a);
    const lx = [ca, sa, 0], ly = [-sa, ca, 0], lz = [0, 0, 1];
    const local = (q) => V.add(V.mul(lx, q[0]), V.add(V.mul(ly, q[1]), V.mul(lz, q[2])));
    const board = roundBox([W / 2, 0.003, H / 2 + 0.004], 0.0022, { o: local([s * (W / 2 + 0.004), 0, 0]) });
    const pages = roundBox([W / 2 - 0.005, T / 2, H / 2 - 0.002], 0.0035, { o: local([s * (W / 2 + 0.001), T / 2 + 0.002, 0]) });
    for (const m of [board, pages]) for (let i = 0; i < m.nv; i++) {
      const q = getP(m, i);
      // pages curve down into the gutter; boards stay flat
      const dip = m === pages ? 0.009 * smoothstep(0.045, 0.0, Math.abs(q[0])) * smoothstep(-0.002, T, q[1]) : 0;
      const sw = m === pages ? 0.0015 * Math.sin(q[0] * 60) * smoothstep(0.0, 0.01, q[1]) : 0; // faint page edges
      setP(m, i, toW([q[0], q[1] - dip + sw * 0, q[2]]));
    }
    parts.push(orientOutward(board), orientOutward(pages));
  }
  const spine = tube([toW([0, -0.004, -H / 2 - 0.004]), toW([0, -0.004, H / 2 + 0.004])], 0.008, { seg: 10 });
  parts.push(spine);
  return parts;
}
function caneProp(top, tip) {
  const d = V.norm(V.sub(tip, top)), L = V.dist(top, tip);
  const B = basis(d, [1, 0, 0]);
  const shaft = lathe([[0.0001, -0.002], [0.011, 0.0], [0.0125, 0.03], [0.0115, L * 0.5], [0.0102, L - 0.035], [0.0125, L - 0.032], [0.0125, L - 0.004], [0.0001, L]], 12, { o: top, ax: B.ax, ay: B.az, az: B.ay });
  // knob: a gently pear-shaped silver-style handle above the grip
  const kc = V.add(top, V.mul(d, -0.02));
  const knob = lathe([[0.0001, 0.0], [0.016, 0.004], [0.022, 0.016], [0.024, 0.028], [0.019, 0.042], [0.0001, 0.048]], 18, { o: V.add(top, V.mul(d, 0.008)), ax: B.ax, ay: V.mul(B.az, -1), az: B.ay });
  return [orientOutward(knob), orientOutward(shaft)];
}

// development: a row of heads with different body targets (not shipped)
// =====================================================================================  Neil Armstrong
// Chas Fagan's bronze (2007) outside Neil Armstrong Hall: Armstrong as a 1950s Purdue student, 125% life size,
// sitting on the front edge of a tall limestone plinth, legs hanging, looking up and back over his left shoulder;
// zip windbreaker over an Oxford shirt, cuffed khakis, loafers; right hand on a stack of books, slide rule and its
// case on the stone beside him. Frame: origin on the plinth top, plinth front edge at z = ARM.EDGE, facing +z.
export const ARM = { EDGE: 0.2 };
function armstrong(mh) {
  const fig = human(mh, {
    scale: 1.25, headScale: 1.04,
    targets: [[MAC('caucasian-male-young'), 1.0], [MAC('universal-male-young-averagemuscle-minweight'), 0.3], ['chin/chin-prominent-incr', 0.15], ['nose/nose-scale-horiz-incr', -0.05]],
  });
  const B = fig.B;
  const hip0 = B['upperleg01.L'].head, ank0 = B['foot.L'].head[1];
  const BOOKS = { x: -0.47, z: 0.04, h: 0.206 };
  const makePose = (wrR) => {
    const p = new Pose(fig);
    p.move([0, 0.12 - hip0[1], -0.03 - hip0[2]]);
    p.op('root', { rot: [1, 0, 0], a: deg(-3) });
    p.op('spine04', { rot: [1, 0, 0], a: deg(5) }); p.op('spine04', { rot: [0, 1, 0], a: deg(7) });
    p.op('spine02', { rot: [0, 1, 0], a: deg(5) });
    p.op('neck01', { rot: [0, 1, 0], a: deg(12) });
    p.op('neck02', { rot: [1, 0, 0], a: deg(-8) });
    p.op('head', { rot: [0, 1, 0], a: deg(20) }); p.op('head', { rot: [1, 0, 0], a: deg(-12) });
    p.limb('leg', 'R', [-0.13, -0.36, 0.5], [0, 1, 0.6]);
    p.limb('leg', 'L', [0.13, -0.39, 0.4], [0, 1, 0.6]);
    p.op('foot.R', { world: Q.axis([0, 1, 0], deg(-8)) }); p.op('foot.L', { world: Q.axis([0, 1, 0], deg(10)) });
    p.limb('arm', 'R', wrR, [-1, -0.5, -0.6]);
    p.limb('arm', 'L', [0.175, 0.21, 0.3], [1, -0.8, -0.4]);
    p.handFrame('R', [-0.15, -0.12, 1], [0.02, -1, 0.1]);
    p.handFrame('L', [-0.25, -0.15, 1], [0.05, -1, 0.05]);
    p.fingers('R', [0.2, [0.15, 0.35, 0.3], [0.12, 0.4, 0.35], [0.15, 0.45, 0.35], [0.2, 0.5, 0.35]], { spread: 0.25 });
    p.fingers('L', [0.25, [0.2, 0.3, 0.2], [0.25, 0.35, 0.25], [0.3, 0.4, 0.25], [0.35, 0.45, 0.3]], { spread: 0.2 });
    return p.run();
  };
  const bodyR = tagRest(G.bodyRest(fig));
  const handW = G.boneWeight(fig, bodyR, /^(metacarpal|finger|wrist)/);
  const palmUnder = (pz) => { const bp = posed(fig, bodyR, pz); let under = 1e9; for (let i = 0; i < bp.nv; i++) if (rest(bp, i)[0] < -0.3 && handW[i] > 0.6) under = Math.min(under, getP(bp, i)[1]); return { under, bp }; };
  const wrR = [-0.41, BOOKS.h + 0.04, BOOKS.z - 0.06];
  let pose = makePose(wrR);
  wrR[1] += BOOKS.h + 0.002 - palmUnder(pose).under;
  pose = makePose(wrR);
  const body = palmUnder(pose).bp;
  const L = { waist: B.spine03.head[1], neck: B.neck01.head[1], wrist: { L: B['wrist.L'].head, R: B['wrist.R'].head }, elbow: { L: B['lowerarm01.L'].head, R: B['lowerarm01.R'].head } };
  const foreS = (q, side) => { const w = L.wrist[side], e = L.elbow[side], d = V.norm(V.sub(w, e)); return V.dot(V.sub(q, w), d); };
  const sideOf = (q) => (q[0] >= 0 ? 'L' : 'R');
  const isSide = (q, s) => Math.sign(q[0]) === (s === 'L' ? 1 : -1);
  const tR = tagRest(G.tights(fig, 1));
  const armW = G.boneWeight(fig, tR, /^(upperarm|lowerarm|shoulder|wrist)/);
  // ---------------------------------------------------------------- cut in the rest pose
  let trous = G.cut(tR, (q, i) => Math.max(q[1] - (L.waist - 0.03), (ank0 + 0.012) - q[1], armW[i] - 0.5));
  for (const s of ['L', 'R']) {
    const kn = B['lowerleg01.' + s].head, an = B['foot.' + s].head, hp = B['upperleg01.' + s].head;
    G.inflate(trous, kn, [an[0], an[1] - 0.02, an[2]], (t) => lerp(0.066, 0.07, t), (q) => (isSide(q, s) ? 1 : 0));
    G.inflate(trous, V.lerp(hp, kn, 0.45), kn, (t) => lerp(0.078, 0.068, t), (q) => (isSide(q, s) ? 1 : 0));
  }
  const HEM = L.waist - 0.14;
  let jacket = G.cut(tR, (q, i) => {
    const s = sideOf(q), fa = armW[i] > 0.5 ? foreS(q, s) + 0.012 : -1;
    const neckOpen = q[2] > 0 && armW[i] < 0.5 && q[1] > L.neck - 0.12 ? (0.02 + (q[1] - (L.neck - 0.12)) * 0.5) - Math.abs(q[0]) : -1;
    return Math.max(armW[i] < 0.5 ? HEM - q[1] : -1, q[1] - (L.neck + 0.005 + 0.02 * smoothstep(0, -0.08, q[2])), fa, neckOpen);
  });
  for (const s of ['L', 'R']) {
    const sh = B['upperarm01.' + s].head, el = B['lowerarm01.' + s].head, wr = B['wrist.' + s].head;
    const mine = (q) => (isSide(q, s) && Math.abs(q[0]) > 0.2 ? 1 : 0);
    G.inflate(jacket, V.lerp(sh, el, 0.3), el, () => 0.068, mine);
    G.inflate(jacket, el, wr, (t) => lerp(0.064, 0.056, t), mine);
  }
  let shirt = G.cut(tR, (q, i) => Math.max(L.neck - 0.16 - q[1], q[1] - (L.neck + 0.03), armW[i] - 0.3, -q[2]));
  // ---------------------------------------------------------------- pose and settle
  const sk = (m) => posed(fig, m, pose);
  const helperEyes = sk(groupMesh(mh, fig.P, ['helper-l-eye', 'helper-r-eye']));
  trous = sk(trous); jacket = sk(jacket); shirt = sk(shirt);
  const proxy = body.clone();
  { const pin = new Uint8Array(proxy.nv); for (let i = 0; i < proxy.nv; i++) { const r = rest(proxy, i); pin[i] = r[1] > L.neck + 0.02 || r[1] < ank0 + 0.04 || (Math.abs(r[0]) > 0.3 && foreS(r, sideOf(r)) > -0.02) ? 1 : 0; } smooth(proxy, 40, 1, { pin }); }
  const hipC = V.mul(V.add(pose.H[B['upperleg01.L'].i], pose.H[B['upperleg01.R'].i]), 0.5);
  const filler = sphereMesh([0, 0, 0], 1, 3);
  for (let i = 0; i < filler.nv; i++) { const q = getP(filler, i); setP(filler, i, [hipC[0] + q[0] * 0.07, hipC[1] - 0.008 + q[1] * 0.055, hipC[2] + 0.12 + q[2] * 0.16]); }
  const bodyGrid = unionGrid([proxy, filler], 0.04);
  G.clothRelax(trous, bodyGrid, 0.006, { iters: 30, maxR: 0.06 });
  for (const s of ['L', 'R']) {
    const hp = pose.H[B['upperleg01.' + s].i], kn = pose.H[B['lowerleg01.' + s].i], an = pose.H[B['foot.' + s].i];
    const mine = (q, i) => (isSide(rest(trous, i), s) ? 1 : 0);
    G.jointFolds(trous, hp, kn, an, { amp: 0.008, radius: 0.2, k: 7, phase: s === 'L' ? 0.4 : 1.7, mask: mine, outer: 0.12 });
    G.jointFolds(trous, pose.H[B.spine03.i], hp, kn, { amp: 0.005, radius: 0.22, k: 6, phase: s === 'L' ? 0.5 : 2, mask: (q, i) => mine(q, i) * smoothstep(0.02, 0.1, Math.abs(rest(trous, i)[0])), outer: 0.0 });
  }
  G.rumple(trous, 0.002, 7, 2);
  G.clothRelax(shirt, bodyGrid, 0.004, { iters: 10, maxR: 0.06 });
  // the windbreaker: roomy, gathered at the hem band and cuffs, so it blouses and creases
  const jGrid = unionGrid([proxy, filler, trous, shirt], 0.04);
  G.clothRelax(jacket, jGrid, 0.03, { iters: 18, maxR: 0.1 });
  { // nylon hangs straight over the chest and shoulders: smooth the body of the jacket hard, then let it rest on
    // what is underneath with a little room
    const jArm = G.boneWeight(fig, jacket, /^(lowerarm|wrist)/);
    smooth(jacket, 30, (i) => 1 - smoothstep(0.2, 0.6, jArm[i]));
    G.pushOut(jacket, jGrid, 0.01, { iters: 3, maxR: 0.1, relax: 0.3 });
  }
  // sitting on the stone: nothing goes below the plinth top behind its front edge
  const onStone = (m) => { for (let i = 0; i < m.nv; i++) { const q = getP(m, i); if (q[2] < ARM.EDGE - 0.01 && q[1] < 0.004) setP(m, i, [q[0], 0.004, q[2]]); } };
  onStone(trous); onStone(jacket);
  for (const s of ['L', 'R']) {
    const sh = pose.H[B['upperarm01.' + s].i], el = pose.H[B['lowerarm01.' + s].i], wr = pose.H[B['wrist.' + s].i];
    G.jointFolds(jacket, sh, el, wr, { amp: 0.015, radius: 0.2, k: 8, phase: s === 'L' ? 0.3 : 1.9, mask: (q, i) => (isSide(rest(jacket, i), s) && Math.abs(rest(jacket, i)[0]) > 0.25 ? 1 : 0), outer: 0.2 });
  }
  { // blousing above the hem band: soft vertical folds round the waist
    const NN = normals(jacket), jArm = G.boneWeight(fig, jacket, /^(upperarm|lowerarm|wrist)/);
    for (let i = 0; i < jacket.nv; i++) {
      const r = rest(jacket, i); if (jArm[i] > 0.3) continue;
      const h = r[1] - HEM; if (h < 0 || h > 0.25) continue;
      const a = Math.atan2(r[0], r[2]), w = Math.sin(a * 7 + fbm(r[0] * 9, r[1] * 4, r[2] * 9) * 2.2), d = 0.011 * smoothstep(0.25, 0.05, h) * smoothstep(0.0, 0.05, h) * (Math.max(0, w) ** 1.5 - 0.3);
      setP(jacket, i, V.add(getP(jacket, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], d)));
    }
  }
  G.rumple(jacket, 0.0035, 5, 4);
  // ---------------------------------------------------------------- bands, zip, collars
  const hemBand = cutRest(jacket, (q) => (Math.abs(q[0]) > 0.3 && q[1] > HEM + 0.1 ? 1 : Math.max(HEM - q[1], q[1] - (HEM + 0.045))));
  offset(hemBand, 0.004);
  const cuffs = [];
  for (const s of ['L', 'R']) {
    const band = cutRest(jacket, (q) => { if (!isSide(q, s) || Math.abs(q[0]) < 0.2) return 1; const f = foreS(q, s); return Math.max(-0.07 - f, f + 0.012); });
    offset(band, 0.003);
    cuffs.push(panel(band, 0.004, 0.0, { closed: true, round: 0.002 }));
  }
  const trouCuffs = [];
  for (const s of ['L', 'R']) {
    const band = cutRest(trous, (q) => (!isSide(q, s) ? 1 : Math.max(ank0 + 0.012 - q[1], q[1] - (ank0 + 0.058))));
    offset(band, 0.004);
    trouCuffs.push(panel(band, 0.004, 0.0, { closed: true, round: 0.002 }));
  }
  const jN = normals(jacket);
  const onJ = (rx, ry) => { let best = -1, bd = 1e9; for (let i = 0; i < jacket.nv; i++) { const r = rest(jacket, i); if (r[2] < 0) continue; const d = Math.hypot(r[0] - rx, r[1] - ry); if (d < bd) { bd = d; best = i; } } return getP(jacket, best); };
  let zipPts = []; for (let k = 0; k <= 30; k++) zipPts.push(onJ(0, lerp(HEM + 0.01, L.neck - 0.125, k / 30)));
  for (let it = 0; it < 10; it++) zipPts = zipPts.map((p, k) => (k === 0 || k === zipPts.length - 1 ? p : V.mul(V.add(V.add(zipPts[k - 1], zipPts[k + 1]), V.mul(p, 2)), 0.25)));
  { const jg = new PointGrid(jacket, 0.03); zipPts = zipPts.map((p) => { const s = jg.sd(p, 0.05); return s.i >= 0 ? V.add(p, V.mul(s.n, 0.002 - s.d)) : p; }); }
  const zip = tube(zipPts, () => [0.007, 0.0022], { seg: 8, side: [1, 0, 0] });
  const pull = roundBox([0.006, 0.014, 0.002], 0.0015, { o: V.add(zipPts[zipPts.length - 1], [0, -0.016, 0.004]) });
  const neckO = pose.H[B.neck01.i], neckUp = V.norm(V.sub(pose.H[B.head.i], neckO));
  const fwd = V.norm(V.cross([1, 0, 0], neckUp));
  const jacketCollar = collarBand(body, neckO, neckUp, fwd, { y0: -0.035, y1: 0.012, open: 0.5, out: 0.024, roll: 0.0, lean: 0.25, th: 0.006 });
  const shirtCollar = collarBand(body, neckO, neckUp, fwd, { y0: -0.005, y1: 0.042, open: 0.38, out: 0.005, roll: 0.022, lean: 0.05, th: 0.003 });
  // ---------------------------------------------------------------- loafers
  const shoes = [];
  for (const s of ['L', 'R']) {
    const foot = []; for (let i = 0; i < body.nv; i++) { const r = rest(body, i); if (isSide(r, s) && r[1] < ank0 + 0.03) foot.push(getP(body, i)); }
    const an = pose.H[B['foot.' + s].i], toe = pose.H[B['toe3-1.' + s].i], kn = pose.H[B['lowerleg01.' + s].i];
    const leg = V.norm(V.sub(kn, an)), ra = B['foot.' + s].head;
    const legR = (h) => { let r = 0.035; for (let i = 0; i < body.nv; i++) { const rr = rest(body, i); if (!isSide(rr, s) || Math.abs(rr[1] - (ank0 + Math.max(h, 0.02))) > 0.01) continue; const d = Math.hypot(rr[0] - ra[0], rr[2] - ra[2]); if (d < 0.09) r = Math.max(r, d); } return Math.min(r, 0.06); };
    let minY = Infinity; for (const q of foot) minY = Math.min(minY, q[1]);
    shoes.push(...boot(foot, an, toe, leg, legR, { soleY: minY - 0.004, sole0: minY - 0.017, shaftH: 0.03, thick: 0.006 }));
  }
  // ---------------------------------------------------------------- head
  const hair = armHair(body, [0, B['eye.L'].head[1] + 0.015, B.head.head[2] - 0.03]);
  const eyeBalls = eyes(fig, helperEyes, pose, { s: 1.25, depth: 0.0008, pupil: 0.0026 });
  // ---------------------------------------------------------------- props: books, slide rule and case
  const props = [];
  let by = 0;
  for (const [w, h, d, ry, dx] of [[0.34, 0.075, 0.25, 0.05, 0], [0.31, 0.062, 0.235, -0.1, -0.01], [0.29, 0.069, 0.21, 0.2, 0.005]]) {
    const ax = [Math.cos(ry), 0, -Math.sin(ry)], az = [Math.sin(ry), 0, Math.cos(ry)];
    props.push(roundBox([w / 2, h / 2, d / 2], 0.006, { o: [BOOKS.x + dx, by + h / 2, BOOKS.z], ax, ay: [0, 1, 0], az }));
    // page block: a slightly inset lighter band is not possible in one bronze; incise the page edges instead
    by += h;
  }
  { const ry = -0.35, ax = [Math.cos(ry), 0, -Math.sin(ry)], az = [Math.sin(ry), 0, Math.cos(ry)];
    props.push(roundBox([0.195, 0.01, 0.028], 0.003, { o: [0.5, 0.01, 0.1], ax, ay: [0, 1, 0], az }));
    props.push(roundBox([0.02, 0.0035, 0.031], 0.0015, { o: V.add([0.5, 0.021, 0.1], V.mul(ax, 0.04)), ax, ay: [0, 1, 0], az })); }
  { const ry = -0.15, ax = [Math.cos(ry), 0, -Math.sin(ry)], az = [Math.sin(ry), 0, Math.cos(ry)];
    props.push(roundBox([0.205, 0.016, 0.037], 0.008, { o: [0.6, 0.016, -0.13], ax, ay: [0, 1, 0], az })); }
  // ---------------------------------------------------------------- what shows of the body
  const vis = (q) => q[1] > L.neck - 0.02 || (Math.abs(q[0]) > 0.3 && foreS(q, sideOf(q)) > -0.03);
  const bodyVis = M.subset(body, (t) => [0, 1, 2].some((k) => vis(rest(body, body.T[t * 3 + k]))));
  const parts = [
    { m: bodyVis, snw: 0.2 },
    ...eyeBalls.map((m) => ({ m, snw: 0 })),
    { m: panel(trous, 0.0, 0.006, { round: 0.003 }), dec: 0.6 },
    { m: panel(shirt, 0.0, 0.003) },
    { m: panel(G.smoothEdges(jacket), 0.0, 0.007, { round: 0.004 }), dec: 0.75 },
    { m: panel(hemBand, 0.005, 0.0, { closed: true, round: 0.003 }) },
    ...cuffs.map((m) => ({ m })), ...trouCuffs.map((m) => ({ m })),
    { m: zip, pol: 0.12 }, { m: pull, pol: 0.3 },
    { m: jacketCollar }, { m: shirtCollar },
    ...shoes.map((m) => ({ m, pol: 0.25 })),
    { m: hair, snw: 1, dec: 0.75 },
    ...props.map((m) => ({ m, pol: 0.1 })),
  ];
  return { parts, far: 6000, aoDist: 0.2 };
}
/** Armstrong's hair: a short 1950s cut, full hairline, a little fuller and combed back on top, short at the sides */
function armHair(body, c) {
  const E = pw([[0, 0.5], [0.45, 0.52], [0.8, 0.42], [1.15, 0.2], [1.3, 0.08], [1.55, 0.14], [1.9, 0.0], [2.4, -0.33], [Math.PI, -0.45]]);
  const dirOf = (q) => V.norm(V.sub(q, c));
  const keep = (q) => { const d = dirOf(q), az = Math.atan2(Math.abs(d[0]), d[2]); return Math.asin(clamp(d[1], -1, 1)) - E(az); };
  const thick = (q) => { const d = dirOf(q), el = Math.asin(clamp(d[1], -1, 1)); return 0.004 + 0.009 * smoothstep(0.3, 1.1, el) * (1 + 0.3 * smoothstep(0.0, 0.5, d[2])); };
  const locks = (q, p, dist) => {
    const phi = Math.atan2(q[0] - 0.02, (q[1] - (c[1] - 0.05)));
    const w = Math.sin(phi * 14 + fbm(q[0] * 9, q[1] * 9, q[2] * 5) * 3.0);
    const lock = -0.0022 * Math.pow(1 - Math.abs(w), 5) * (0.6 + 0.4 * fbm(q[0] * 9 + 3, q[1] * 9, q[2] * 9));
    const cross = 0.0004 * Math.sin(phi * 60 + fbm(q[0] * 25, q[1] * 25, q[2] * 8) * 3);
    return (lock + cross) * smoothstep(0.004, 0.02, dist);
  };
  return hairShell(body, keep, thick, locks, { levels: 2 });
}

// =====================================================================================  shared kit (standing figures)
function kit(mh, fig) {
  const B = fig.B, ank0 = B['foot.L'].head[1];
  const L = { waist: B.spine03.head[1], neck: B.neck01.head[1], wrist: { L: B['wrist.L'].head, R: B['wrist.R'].head }, elbow: { L: B['lowerarm01.L'].head, R: B['lowerarm01.R'].head }, knee: B['lowerleg01.L'].head[1] };
  const foreS = (q, side) => { const w = L.wrist[side], e = L.elbow[side], d = V.norm(V.sub(w, e)); return V.dot(V.sub(q, w), d); };
  const sideOf = (q) => (q[0] >= 0 ? 'L' : 'R');
  const isSide = (q, s) => Math.sign(q[0]) === (s === 'L' ? 1 : -1);
  const tR = tagRest(G.tights(fig, 1));
  const armW = G.boneWeight(fig, tR, /^(upperarm|lowerarm|shoulder|wrist)/);
  const bodyR = tagRest(G.bodyRest(fig));
  const K = { B, ank0, L, foreS, sideOf, isSide, tR, armW, bodyR };
  /** the body with its anatomy smoothed away (what cloth rests on); face, hands, feet and `keep` regions pinned */
  K.proxyOf = (body, pose, { keep = () => false, iters = 40, fill = true } = {}) => {
    const handW = G.boneWeight(fig, body, /^(metacarpal|finger|wrist)/);
    const proxy = body.clone();
    const pin = new Uint8Array(proxy.nv);
    for (let i = 0; i < proxy.nv; i++) { const r = rest(proxy, i); pin[i] = r[1] > L.neck + 0.02 || r[1] < ank0 + 0.04 || (Math.abs(r[0]) > 0.3 && foreS(r, sideOf(r)) > -0.02) || keep(r) ? 1 : 0; }
    smooth(proxy, iters, 1, { pin });
    const list = [proxy];
    if (fill) {
      const hipC = V.mul(V.add(pose.H[B['upperleg01.L'].i], pose.H[B['upperleg01.R'].i]), 0.5);
      const knC = V.mul(V.add(pose.H[B['lowerleg01.L'].i], pose.H[B['lowerleg01.R'].i]), 0.5);
      const d = V.norm(V.sub(knC, hipC)), bs = basis(d, [0, 1, 0]);
      const f = sphereMesh([0, 0, 0], 1, 3);
      for (let i = 0; i < f.nv; i++) { const q = getP(f, i); setP(f, i, V.add(V.add(hipC, V.mul(d, 0.1)), V.add(V.mul(bs.ax, q[0] * 0.065), V.add(V.mul(bs.ay, q[1] * 0.05), V.mul(bs.az, q[2] * 0.13))))); }
      list.push(f);
    }
    // sleeves are not pushed about by the hands
    const noHands = M.subset(proxy, (t) => handW[proxy.T[t * 3]] < 0.3 && handW[proxy.T[t * 3 + 1]] < 0.3 && handW[proxy.T[t * 3 + 2]] < 0.3);
    return { proxy, list, noHands: [noHands, ...list.slice(1)], grid: unionGrid(list, 0.04) };
  };
  /** trousers: tights from `top` (below the waist) to `hem` (height above the ankle joint), legs made into tubes */
  K.trousers = ({ top = -0.03, hem = 0.012, thigh = [0.085, 0.075], shin = [0.07, 0.074], shorts = null }) => {
    const lo = shorts != null ? shorts : ank0 + hem;
    const t = G.cut(tR, (q, i) => Math.max(q[1] - (L.waist + top), lo - q[1], armW[i] - 0.5));
    for (const s of ['L', 'R']) {
      const kn = B['lowerleg01.' + s].head, an = B['foot.' + s].head, hp = B['upperleg01.' + s].head, mine = (q) => (isSide(q, s) ? 1 : 0);
      G.inflate(t, kn, [an[0], an[1] - 0.02, an[2]], (u) => lerp(shin[0], shin[1], u), mine);
      G.inflate(t, V.lerp(hp, kn, 0.45), kn, (u) => lerp(thigh[0], thigh[1], u), mine);
    }
    return t;
  };
  /** a band cut out of a posed garment by its rest coordinates, raised and thickened (cuffs, hems, waistbands) */
  K.band = (m, f, { lift = 0.003, th = 0.004 } = {}) => { const b = cutRest(m, f); offset(b, lift); return panel(b, th, 0.0, { closed: true, round: Math.min(th, 0.003) }); };
  /** shoes / boots over the posed feet, standing on y = soleY */
  K.shoes = (body, pose, { soleY = 0.022, sole0 = null, shaftH = 0.05, thick = 0.006, maxR = 0.062 } = {}) => {
    const out = [];
    for (const s of ['L', 'R']) {
      const foot = []; for (let i = 0; i < body.nv; i++) { const r = rest(body, i); if (isSide(r, s) && r[1] < ank0 + 0.03) foot.push(getP(body, i)); }
      const an = pose.H[B['foot.' + s].i], toe = pose.H[B['toe3-1.' + s].i], kn = pose.H[B['lowerleg01.' + s].i];
      const leg = V.norm(V.sub(kn, an)), ra = B['foot.' + s].head;
      const legR = (h) => { let r = 0.035; for (let i = 0; i < body.nv; i++) { const rr = rest(body, i); if (!isSide(rr, s) || Math.abs(rr[1] - (ank0 + Math.max(h, 0.02))) > 0.01) continue; const d = Math.hypot(rr[0] - ra[0], rr[2] - ra[2]); if (d < 0.09) r = Math.max(r, d); } return Math.min(r, maxR); };
      out.push(...boot(foot, an, toe, leg, legR, { soleY, sole0, shaftH, thick }));
    }
    return out;
  };
  /** snap a polyline to a garment's front by rest (x, y), smooth it and lift it off the cloth */
  K.onFront = (m, pts, lift) => {
    let P = pts.map(([rx, ry]) => { let best = -1, bd = 1e9; for (let i = 0; i < m.nv; i++) { const r = rest(m, i); if (r[2] < 0) continue; const d = Math.hypot(r[0] - rx, r[1] - ry); if (d < bd) { bd = d; best = i; } } return getP(m, best); });
    for (let it = 0; it < 10; it++) P = P.map((p, k) => (k === 0 || k === P.length - 1 ? p : V.mul(V.add(V.add(P[k - 1], P[k + 1]), V.mul(p, 2)), 0.25)));
    const g = new PointGrid(m, 0.03); return P.map((p) => { const s = g.sd(p, 0.05); return s.i >= 0 ? V.add(p, V.mul(s.n, lift - s.d)) : p; });
  };
  K.neckFrame = (pose) => { const o = pose.H[B.neck01.i], up = V.norm(V.sub(pose.H[B.head.i], o)); return { o, up, fwd: V.norm(V.cross([1, 0, 0], up)) }; };
  K.visBody = (body, vis) => M.subset(body, (t) => [0, 1, 2].some((k) => vis(rest(body, body.T[t * 3 + k]))));
  K.palm = (pose, s) => avgP(['finger2-1', 'finger3-1', 'finger4-1', 'finger5-1', 'wrist'].map((n) => pose.H[B[n + '.' + s].i]));
  return K;
}

// =====================================================================================  Amelia Earhart
// Ernest Shelton's figure (cast 2009 from his 1969 original) outside Earhart Hall: Earhart standing at ease in a
// flight jacket and slacks, her right hand resting on the tip of a tall two-bladed propeller stood on end beside her.
// Frame: feet on the bronze base top (y = 0), facing +z; built at 130%.
function earhart(mh) {
  const fig = human(mh, { scale: 1.3, headScale: 1.03, targets: [[MAC('caucasian-female-young'), 1.0], [MAC('universal-female-young-averagemuscle-minweight'), 0.7], ['chin/chin-prominent-incr', 0.1]] });
  const K = kit(mh, fig), { B, ank0, L, foreS, sideOf, isSide } = K;
  const shR = B['upperarm01.R'].head, ankR = B['foot.R'].head, ankL = B['foot.L'].head;
  const p = new Pose(fig);
  p.move([0.01, -0.012, 0]);
  p.op('root', { rot: [0, 0, 1], a: deg(2.5) }); p.op('spine03', { rot: [0, 0, 1], a: deg(-3) }); p.op('spine04', { rot: [0, 1, 0], a: deg(-4) });
  p.op('neck02', { rot: [1, 0, 0], a: deg(-3) }); p.op('head', { rot: [0, 1, 0], a: deg(-6) }); p.op('head', { rot: [0, 0, 1], a: deg(2) });
  p.limb('leg', 'R', [ankR[0] + 0.01, ankR[1], ankR[2]], [0, 0, 1]);
  p.limb('leg', 'L', [ankL[0] - 0.035, ankL[1], ankL[2] + 0.14], [0.1, 0, 1]);
  p.op('foot.R', { world: Q.axis([0, 1, 0], deg(-10)) }); p.op('foot.L', { world: Q.axis([0, 1, 0], deg(14)) });
  const WR = [shR[0] - 0.31, shR[1] + 0.03, shR[2] + 0.13];
  p.limb('arm', 'R', WR, [-0.3, -1, -0.6]);
  p.limb('arm', 'L', [B['upperleg01.L'].head[0] + 0.13, B['upperleg01.L'].head[1] - 0.02, 0.06], [1, 0, -0.5]);
  p.handFrame('R', [-0.35, -0.25, 1], [0.05, -1, 0.1]);
  p.handFrame('L', [0.05, -1, 0.2], [-1, 0, 0.1]);
  p.fingers('R', [0.25, [0.35, 0.6, 0.4], [0.35, 0.65, 0.45], [0.4, 0.7, 0.45], [0.45, 0.7, 0.45]], { spread: 0.15 });
  p.fingers('L', [0.3, [0.25, 0.35, 0.25], [0.3, 0.4, 0.3], [0.35, 0.45, 0.3], [0.4, 0.5, 0.3]], { spread: 0.1 });
  const pose = p.run();
  const body = posed(fig, K.bodyR, pose);
  // ---------------------------------------------------------------- clothes, cut at rest
  let slacks = K.trousers({ top: -0.02, hem: 0.0, thigh: [0.1, 0.088], shin: [0.084, 0.09] });
  const HEM = L.waist - 0.1;
  let jacket = G.cut(K.tR, (q, i) => {
    const s = sideOf(q), fa = K.armW[i] > 0.5 ? foreS(q, s) + 0.025 : -1;
    const v = q[2] > 0 && K.armW[i] < 0.5 && q[1] > L.neck - 0.16 ? (0.01 + (q[1] - (L.neck - 0.16)) * 0.5) - Math.abs(q[0]) : -1; // open V
    return Math.max(K.armW[i] < 0.5 ? HEM - q[1] : -1, q[1] - (L.neck + 0.005 + 0.02 * smoothstep(0, -0.08, q[2])), fa, v);
  });
  for (const s of ['L', 'R']) {
    const sh = B['upperarm01.' + s].head, el = B['lowerarm01.' + s].head, wr = B['wrist.' + s].head, mine = (q) => (isSide(q, s) && Math.abs(q[0]) > 0.18 ? 1 : 0);
    G.inflate(jacket, V.lerp(sh, el, 0.3), el, () => 0.07, mine);
    G.inflate(jacket, el, wr, (t) => lerp(0.066, 0.056, t), mine);
  }
  let shirt = G.cut(K.tR, (q, i) => Math.max(L.neck - 0.25 - q[1], q[1] - (L.neck + 0.03), K.armW[i] - 0.3, -q[2]));
  // ---------------------------------------------------------------- pose the cloth and settle it
  const sk = (m) => posed(fig, m, pose);
  const helperEyes = sk(groupMesh(mh, fig.P, ['helper-l-eye', 'helper-r-eye']));
  slacks = sk(slacks); jacket = sk(jacket); shirt = sk(shirt);

  const PX = K.proxyOf(body, pose, { iters: 90 });
  G.clothRelax(slacks, PX.grid, 0.007, { iters: 30, maxR: 0.07 });
  for (const s of ['L', 'R']) {
    const hp = pose.H[B['upperleg01.' + s].i], kn = pose.H[B['lowerleg01.' + s].i], an = pose.H[B['foot.' + s].i];
    G.jointFolds(slacks, hp, kn, an, { amp: 0.008, radius: 0.2, k: 6, phase: s === 'L' ? 0.4 : 1.7, mask: (q, i) => (isSide(rest(slacks, i), s) ? 1 : 0), outer: 0.1 });
  }
  { // trouser legs break over the shoes
    const NN = normals(slacks);
    for (let i = 0; i < slacks.nv; i++) { const r = rest(slacks, i), h = r[1] - ank0; if (h > 0.18) continue; const d = 0.006 * smoothstep(0.18, 0.02, h) * Math.sin(h * 50 + fbm(r[0] * 30, r[1] * 9, r[2] * 30) * 2.5); setP(slacks, i, V.add(getP(slacks, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], d))); }
  }
  G.rumple(slacks, 0.0018, 6, 5);
  // the jacket hangs straight from the bust: an ellipsoid under it fills the hollow the cloth would bridge
  let apex = null;
  for (let i = 0; i < body.nv; i++) { const r = rest(body, i); if (Math.abs(r[0]) > 0.16 || r[1] < L.neck - 0.4 || r[1] > L.neck - 0.12) continue; const q = getP(body, i); if (!apex || q[2] > apex[2]) apex = q; }
  const bridge = sphereMesh([0, 0, 0], 1, 3);
  for (let i = 0; i < bridge.nv; i++) { const q = getP(bridge, i); setP(bridge, i, [q[0] * 0.15, apex[1] - 0.11 + q[1] * 0.17, apex[2] - 0.085 + q[2] * 0.085]); }
  G.clothRelax(shirt, unionGrid([...PX.list, bridge], 0.04), 0.005, { iters: 14, maxR: 0.06 });
  const jGrid = unionGrid([...PX.noHands, bridge, slacks, shirt], 0.04);
  G.clothRelax(jacket, jGrid, 0.026, { iters: 18, maxR: 0.1 });

  { const jArm = G.boneWeight(fig, jacket, /^(lowerarm|wrist)/); smooth(jacket, 30, (i) => 1 - smoothstep(0.2, 0.6, jArm[i])); G.pushOut(jacket, jGrid, 0.01, { iters: 3, maxR: 0.1, relax: 0.3 }); }

  for (const s of ['L', 'R']) {
    const sh = pose.H[B['upperarm01.' + s].i], el = pose.H[B['lowerarm01.' + s].i], wr = pose.H[B['wrist.' + s].i];
    G.jointFolds(jacket, sh, el, wr, { amp: 0.014, radius: 0.2, k: 8, phase: s === 'L' ? 0.3 : 1.9, mask: (q, i) => (isSide(rest(jacket, i), s) && Math.abs(rest(jacket, i)[0]) > 0.22 ? 1 : 0), outer: 0.2 });
  }
  { const NN = normals(jacket), jArm = G.boneWeight(fig, jacket, /^(upperarm|lowerarm|wrist)/);
    for (let i = 0; i < jacket.nv; i++) { const r = rest(jacket, i); if (jArm[i] > 0.3) continue; const h = r[1] - HEM; if (h < 0 || h > 0.25) continue; const a = Math.atan2(r[0], r[2]), w = Math.sin(a * 7 + fbm(r[0] * 9, r[1] * 4, r[2] * 9) * 2.2); setP(jacket, i, V.add(getP(jacket, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], 0.012 * smoothstep(0.25, 0.05, h) * smoothstep(0.0, 0.05, h) * (Math.max(0, w) ** 1.5 - 0.3)))); } }
  G.rumple(jacket, 0.004, 5, 6);

  // ---------------------------------------------------------------- bands, collar, pockets, zip
  const hemBand = K.band(jacket, (q) => (Math.abs(q[0]) > 0.3 && q[1] > HEM + 0.1 ? 1 : Math.max(HEM - q[1], q[1] - (HEM + 0.05))), { lift: 0.004, th: 0.005 });
  const nf = K.neckFrame(pose);
  const collar = collarBand(body, nf.o, nf.up, nf.fwd, { y0: -0.03, y1: 0.03, open: 0.55, out: 0.03, roll: 0.06, lean: 0.25, th: 0.007 });
  const shirtCollar = collarBand(body, nf.o, nf.up, nf.fwd, { y0: -0.005, y1: 0.04, open: 0.45, out: 0.005, roll: 0.025, lean: 0.05, th: 0.003 });
  const zipPts = K.onFront(jacket, Array.from({ length: 25 }, (_, k) => [0, lerp(HEM + 0.01, L.neck - 0.175, k / 24)]), 0.002);
  const zip = tube(zipPts, () => [0.007, 0.002], { seg: 8, side: [1, 0, 0] });
  const pockets = [];
  for (const sx of [-1, 1]) {
    const pts = K.onFront(jacket, [[sx * 0.1, L.neck - 0.27], [sx * 0.1, L.neck - 0.265]], 0.003);
    const sd = new PointGrid(jacket, 0.03).sd(pts[0], 0.05), n = V.norm([sd.n[0], 0.15 * sd.n[1], sd.n[2]]);
    pockets.push(roundBox([0.052, 0.034, 0.0025], 0.0022, { o: V.add(pts[0], [0, -0.032, 0]), ...basis(n, [0, 1, 0]) }));
    pockets.push(roundBox([0.056, 0.016, 0.0035], 0.003, { o: V.add(pts[0], V.mul(n, 0.004)), ...basis(n, [0, 1, 0]) }));
  }
  // ---------------------------------------------------------------- shoes, hair, eyes
  const shoes = K.shoes(body, pose, { soleY: 0.022, sole0: 0.0, shaftH: 0.05 });
  const c = [0, B['eye.L'].head[1] + 0.015, B.head.head[2] - 0.03];
  const E = pw([[0, 0.42], [0.5, 0.45], [0.9, 0.3], [1.2, 0.12], [1.45, -0.05], [1.9, -0.12], [2.4, -0.38], [Math.PI, -0.5]]);
  const dirOf = (q) => V.norm(V.sub(q, c));
  // an irregular hairline (wisps over the forehead), then short tousled locks: overlapping comma-shaped lumps
  const hair = hairShell(body, (q) => { const d = dirOf(q), az = Math.atan2(Math.abs(d[0]), d[2]); return Math.asin(clamp(d[1], -1, 1)) - E(az) + 0.06 * fbm(q[0] * 30, q[1] * 30, q[2] * 30); },
    (q) => { const d = dirOf(q), el = Math.asin(clamp(d[1], -1, 1)); return 0.008 + 0.012 * smoothstep(-0.2, 0.8, el); },
    (q, pp, dist) => {
      const w = fbm(q[0] * 11, q[1] * 11, q[2] * 11) * 4;
      const lumps = Math.pow(Math.abs(Math.sin(q[0] * 55 + w) * Math.sin(q[1] * 48 + q[2] * 30 - w * 0.7)), 0.5);
      return (0.009 * lumps + 0.006 * fbm(q[0] * 20, q[1] * 20, q[2] * 20) - 0.004) * smoothstep(0.002, 0.025, dist);
    }, { levels: 2 });
  const eyeBalls = eyes(fig, helperEyes, pose, { s: 1.3, depth: 0.0008, pupil: 0.0026 });
  // ---------------------------------------------------------------- the propeller under her right hand
  const palm = K.palm(pose, 'R');
  const prop = propeller([palm[0] + 0.005, 0, palm[2] + 0.01], palm[1] - 0.035);
  const vis = (q) => q[1] > L.neck - 0.02 || (Math.abs(q[0]) > 0.3 && foreS(q, sideOf(q)) > -0.03);
  const parts = [
    { m: K.visBody(body, vis), snw: 0.2 },
    ...eyeBalls.map((m) => ({ m, snw: 0 })),
    { m: panel(slacks, 0.0, 0.006, { round: 0.003 }), dec: 0.6 },
    { m: panel(shirt, 0.0, 0.003) },
    { m: panel(G.smoothEdges(jacket), 0.0, 0.007, { round: 0.004 }), dec: 0.75 },
    { m: hemBand },
    { m: collar }, { m: shirtCollar }, { m: zip, pol: 0.12 }, ...pockets.map((m) => ({ m })),
    ...shoes.map((m) => ({ m, pol: 0.2 })),
    { m: hair, snw: 1, dec: 0.7 },
    ...prop.map((m) => ({ m, pol: 0.35 })),
  ];
  return { parts, far: 6000, aoDist: 0.2 };
}
/** a two-bladed propeller stood on the tip of one blade, the other tip at height `top`, axis of rotation along z */
function propeller(at, top) {
  const hubY = top / 2, R = top / 2, parts = [];
  for (const sgn of [1, -1]) {
    const rings = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16, r = lerp(0.075, R - 0.004, t);
      const chord = 0.2 * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95))) * (t > 0.88 ? Math.sqrt(Math.max(0.05, (1 - t) / 0.12)) : 1);
      const thick = chord * lerp(0.22, 0.09, t), tw = sgn * lerp(0.75, 0.2, t);
      const ring = [];
      for (let j = 0; j < 24; j++) {
        const a = (j / 24) * Math.PI * 2, x = Math.cos(a) * chord / 2, y0 = Math.sin(a);
        const z = (y0 > 0 ? y0 * thick * 0.75 : y0 * thick * 0.25) * (1 - 0.6 * (x / (chord / 2)) ** 2) + 0.0; // cambered section
        ring.push([at[0] + x * Math.cos(tw) - z * Math.sin(tw), hubY + sgn * r, at[2] + x * Math.sin(tw) + z * Math.cos(tw)]);
      }
      rings.push(ring);
    }
    parts.push(orientOutward(G.loft(rings, { wrap: true, capA: false, capB: true })));
  }
  // hub: a short barrel along the axis with a bored centre and a flange
  const ax = [1, 0, 0], ay = [0, 0, 1], az = [0, 1, 0];
  parts.push(lathe([[0.0001, -0.075], [0.03, -0.075], [0.034, -0.07], [0.078, -0.068], [0.082, -0.06], [0.082, 0.06], [0.078, 0.068], [0.034, 0.07], [0.03, 0.062], [0.0001, 0.062]], 32, { o: [at[0], hubY, at[2]], ax, ay, az }));
  for (const sz of [-1, 1]) parts.push(lathe([[0.0001, 0], [0.11, 0], [0.112, 0.006], [0.108, 0.014], [0.0001, 0.014]], 32, { o: [at[0], hubY, at[2] + sz * 0.05 - (sz > 0 ? 0 : 0.014)], ax, ay, az })); // flanges
  return parts;
}

// =====================================================================================  The Boilermaker
// The worker on the black granite base by the Neil Armstrong Hall / Purdue Mall corner: a muscular boilermaker in a
// hard hat and sleeveless undershirt, work trousers and boots, in a wide stance with the hammer raised over his
// head, left hand holding a rivet set on a curved boiler plate laid over the anvil. Built life size at 1.25 and
// scaled up by BM.K; frame: feet on the base top (y = 0), facing +z.
export const BM = { K: 1.85 };
function boilermaker(mh) {
  const fig = human(mh, { scale: 1.25, headScale: 1.0, targets: [[MAC('caucasian-male-young'), 1.0], [MAC('universal-male-young-maxmuscle-averageweight'), 1.0], ['chin/chin-prominent-incr', 0.25]] });
  const K = kit(mh, fig), { B, ank0, L, foreS, sideOf, isSide } = K;
  const ankR = B['foot.R'].head, ankL = B['foot.L'].head;
  const ANV = { x: 0.0, z: 0.6, face: 0.95 }; // anvil face centre (build scale)
  const p = new Pose(fig);
  p.move([0, -0.17, -0.06]);
  p.op('spine04', { rot: [1, 0, 0], a: deg(9) }); p.op('spine03', { rot: [1, 0, 0], a: deg(7) }); p.op('spine02', { rot: [1, 0, 0], a: deg(6) });
  p.op('spine03', { rot: [0, 1, 0], a: deg(-9) }); p.op('spine01', { rot: [0, 1, 0], a: deg(-5) });
  p.op('neck01', { rot: [1, 0, 0], a: deg(-6) }); p.op('head', { rot: [1, 0, 0], a: deg(4) }); p.op('head', { rot: [0, 1, 0], a: deg(12) });
  p.limb('leg', 'L', [ankL[0] + 0.13, ankL[1], ankL[2] + 0.3], [0.25, 0, 1]);
  p.limb('leg', 'R', [ankR[0] - 0.1, ankR[1] + 0.02, ankR[2] - 0.5], [-0.1, 0, 1]);
  p.op('foot.L', { world: Q.axis([0, 1, 0], deg(18)) }); p.op('foot.R', { world: Q.mul(Q.axis([0, 1, 0], deg(-28)), Q.axis([1, 0, 0], deg(8))) });
  const shR = p.at('upperarm01.R'), shL = p.at('upperarm01.L');
  p.limb('arm', 'R', V.add(shR, [-0.1, 0.5, -0.1]), [-1, 0.1, -0.3]);
  const HD = V.norm([0.45, 0.55, -0.7]); // from the grip toward the hammer head
  const PR = V.norm(V.sub([0, 0.2, 1], V.mul(HD, V.dot([0, 0.2, 1], HD))));
  p.handFrame('R', V.cross(PR, HD), PR);
  p.limb('arm', 'L', [ANV.x + 0.07, ANV.face + 0.24, ANV.z - 0.03], [1, -0.3, -0.4]);
  const PD = [0, -1, 0], PL = V.norm([-0.25, 0, -1]);
  p.handFrame('L', V.cross(PL, PD), PL);
  const grip = [[0.6, 0.5, 0.6], [1.0, 1.35, 0.9], [1.05, 1.4, 0.9], [1.1, 1.4, 0.9], [1.15, 1.4, 0.9]];
  p.fingers('R', [[0.9, 0.8, 0.7], ...grip.slice(1)], { thumbOpp: 1.2 }); p.fingers('L', grip, { thumbOpp: 0.7 });
  const pose = p.run();
  const body = posed(fig, K.bodyR, pose);
  // ---------------------------------------------------------------- clothes
  let trousers = K.trousers({ top: -0.02, hem: 0.05, thigh: [0.11, 0.1], shin: [0.09, 0.092] });
  // sleeveless undershirt: scooped neck, deep armholes
  let vest = G.cut(K.tR, (q, i) => {
    const neck = q[2] > 0 ? L.neck - 0.13 + 6 * q[0] * q[0] : L.neck - 0.045 + 3 * q[0] * q[0];
    return Math.max(L.waist - 0.06 - q[1], q[1] - neck, K.armW[i] - 0.35);
  });
  const sk = (m) => posed(fig, m, pose);
  const helperEyes = sk(groupMesh(mh, fig.P, ['helper-l-eye', 'helper-r-eye']));
  trousers = sk(trousers); vest = sk(vest);
  const PX = K.proxyOf(body, pose, { iters: 50 });
  G.clothRelax(trousers, PX.grid, 0.012, { iters: 30, maxR: 0.08 });
  for (const s of ['L', 'R']) {
    const hp = pose.H[B['upperleg01.' + s].i], kn = pose.H[B['lowerleg01.' + s].i], an = pose.H[B['foot.' + s].i];
    G.jointFolds(trousers, hp, kn, an, { amp: 0.013, radius: 0.22, k: 7, phase: s === 'L' ? 0.4 : 2.1, mask: (q, i) => (isSide(rest(trousers, i), s) ? 1 : 0), outer: 0.15 });
  }
  { // heavy trousers bunch over the boot tops
    const NN = normals(trousers);
    for (let i = 0; i < trousers.nv; i++) { const r = rest(trousers, i), h = r[1] - ank0; if (h > 0.25) continue; const d = 0.008 * smoothstep(0.25, 0.06, h) * Math.sin(h * 40 + fbm(r[0] * 30, r[1] * 9, r[2] * 30) * 2.5); setP(trousers, i, V.add(getP(trousers, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], d))); }
  }
  G.rumple(trousers, 0.003, 6, 11);
  // the undershirt clings: relax onto the (lightly smoothed) body so the chest and back still read
  const PXv = K.proxyOf(body, pose, { iters: 6, fill: false });
  G.clothRelax(vest, PXv.grid, 0.005, { iters: 10, maxR: 0.05 });
  { const NN = normals(vest);
    for (let i = 0; i < vest.nv; i++) { const r = rest(vest, i), h = r[1] - (L.waist - 0.06); if (h > 0.22) continue; const a = Math.atan2(r[0], r[2]), w = Math.sin(a * 9 + fbm(r[0] * 9, r[1] * 4, r[2] * 9) * 2); setP(vest, i, V.add(getP(vest, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], 0.006 * smoothstep(0.22, 0.03, h) * Math.max(0, w) ** 2))); } }
  G.rumple(vest, 0.0015, 8, 12);
  const belt = K.band(trousers, (q) => Math.max(L.waist - 0.1 - q[1], q[1] - (L.waist - 0.045)), { lift: 0.006, th: 0.006 });
  const shoes = K.shoes(body, pose, { soleY: 0.03, sole0: 0.0, shaftH: 0.16, maxR: 0.075 });
  // ---------------------------------------------------------------- head: cropped hair, eyes, hard hat
  const hb = B.head, hi = hb.i, toPose = (x) => V.add(pose.H[hi], Q.rot(pose.R[hi], V.sub(x, hb.head)));
  const c = [0, B['eye.L'].head[1] + 0.015, hb.head[2] - 0.03];
  const hair = armHair(body, c);
  const eyeBalls = eyes(fig, helperEyes, pose, { s: 1.2, depth: 0.0009, pupil: 0.003 });
  // hard hat: the dome fitted over the skull above the brow, a brim all round with a longer peak at the front
  let rx = 0, rz = 0, top = 0, zc = 0, n = 0; const brow = B['eye.L'].head[1] + 0.045;
  for (let i = 0; i < fig.P.length / 3 && i < 13380; i++) { const q = [fig.P[i * 3], fig.P[i * 3 + 1], fig.P[i * 3 + 2]]; if (q[1] < brow) continue; rx = Math.max(rx, Math.abs(q[0])); top = Math.max(top, q[1]); zc += q[2]; n++; }
  zc /= n; for (let i = 0; i < 13380; i++) { const q = [fig.P[i * 3], fig.P[i * 3 + 1], fig.P[i * 3 + 2]]; if (q[1] >= brow) rz = Math.max(rz, Math.abs(q[2] - zc)); }
  const hatO = [0, brow + 0.012, zc], hH = top - brow + 0.012;
  const prof = [];
  for (let k = 0; k <= 14; k++) { const t = k / 14, a = t * Math.PI / 2; prof.push([Math.cos(a) * 1.0 + 0.0001, Math.sin(a) * 1.0]); }
  const dome = lathe(prof.map(([r, h]) => [r, h]), 40, { o: [0, 0, 0], ax: [1, 0, 0], ay: [0, 1, 0], az: [0, 0, 1] });
  for (let i = 0; i < dome.nv; i++) { const q = getP(dome, i); const ridge = 0.012 * Math.exp(-((q[0] / 0.09) ** 2)) * smoothstep(0.3, 0.9, q[1]); setP(dome, i, toPose([hatO[0] + q[0] * (rx + 0.009), hatO[1] + q[1] * hH + ridge, hatO[2] + q[2] * (rz + 0.009)])); }
  const domeP = panel(orientOutward(dome), 0.006, 0.0, { closed: true });
  const brimRings = [];
  for (const [r0, y] of [[0.0, -0.004], [1.0, 0.0], [1.0, 0.007], [0.0, 0.005]]) {
    const ring = [];
    for (let j = 0; j < 48; j++) { const a = (j / 48) * Math.PI * 2, s = Math.sin(a), cz = Math.cos(a); const ext = 0.01 + 0.026 * smoothstep(0.2, 0.9, cz) + 0.01 * smoothstep(0.3, 0.95, -cz); const ex = rx + 0.006 + r0 * ext, ez = rz + 0.006 + r0 * ext; ring.push(toPose([s * ex, hatO[1] + y - 0.01 * smoothstep(0.4, 1, cz) * r0 + 0.012 * r0 * smoothstep(0.5, 1, -cz), hatO[2] + cz * ez])); }
    brimRings.push(ring);
  }
  const brim = orientOutward(G.loft(brimRings, { wrap: true }));
  // ---------------------------------------------------------------- props: hammer, rivet set, plate, anvil and its block
  // each fist closes round a bar: its centre is the middle of the knuckle ring, its axis runs little finger -> index
  const fist = (s, want) => {
    const H = (n) => pose.H[B[n + '.' + s].i];
    const o = avgP(['finger2-1', 'finger3-1', 'finger4-1', 'finger5-1', 'finger2-3', 'finger3-3', 'finger4-3', 'finger5-3'].map(H));
    let a = V.norm(V.sub(V.add(H('finger2-1'), H('finger2-2')), V.add(H('finger5-1'), H('finger5-2'))));
    if (V.dot(a, want) < 0) a = V.mul(a, -1);
    return { o, a };
  };
  const fR = fist('R', HD), fL = fist('L', PD);
  const gR = fR.o, gL = fL.o, hd = fR.a;
  const hEnd = V.add(gR, V.mul(hd, -0.1)), hTop = V.add(gR, V.mul(hd, 0.72));
  const handle = tube([hEnd, V.lerp(hEnd, hTop, 0.5), hTop], (t) => [0.02 + 0.004 * smoothstep(0.6, 1, t), 0.02 + 0.004 * smoothstep(0.6, 1, t)], { seg: 12, side: [1, 0, 0] });
  const headAx = V.norm(V.cross(hd, [1, 0, 0])); // the striking faces fore and aft of the swing
  const hamHead = roundBox([0.045, 0.045, 0.12], 0.012, { o: V.add(hTop, V.mul(hd, 0.02)), ...basis(headAx, hd) });
  const plateTop = ANV.face + 0.06;
  const setTop = V.add(gL, V.mul(fL.a, -0.075)), setBot = V.add(gL, V.mul(fL.a, (gL[1] - plateTop) / Math.max(0.3, -fL.a[1])));
  const rivetSet = tube([setTop, V.lerp(setTop, setBot, 0.5), setBot], (t) => { const r = t < 0.06 ? 0.026 : lerp(0.018, 0.013, t); return [r, r]; }, { seg: 12, side: [1, 0, 0] });
  // the curved plate: a cylinder segment, axis along x, convex side up, draped over the anvil
  const PR0 = 0.5, plate = [];
  { const rings = [];
    for (let k = 0; k <= 20; k++) { const x = lerp(-0.3, 0.3, k / 20), ring = [];
      for (let j = 0; j <= 24; j++) { const a = lerp(-0.5, 0.5, j / 24); ring.push([ANV.x + x, plateTop - PR0 + PR0 * Math.cos(a), ANV.z + PR0 * Math.sin(a)]); }
      rings.push(ring); }
    const sheet = G.loft(rings, { wrap: false }); orientOutwardFrom(sheet, [ANV.x, plateTop - PR0, ANV.z]); plate.push(panel(sheet, 0.0, 0.022, { closed: true, round: 0.006 }));
    for (let k = 0; k < 7; k++) { const a = -0.42 + k * 0.14, o = [ANV.x - 0.25, plateTop - PR0 + PR0 * Math.cos(a), ANV.z + PR0 * Math.sin(a)]; plate.push(sphereMesh(o, 0.016, 2)); } // a row of rivet heads
  }
  // anvil (London pattern) on a squared timber block; heights so the face sits under the plate
  const F = ANV.face, ax = [1, 0, 0], ay = [0, 1, 0], az = [0, 0, 1], anvil = [];
  const blockH = F - 0.3;
  anvil.push(roundBox([0.17, blockH / 2, 0.16], 0.02, { o: [ANV.x, blockH / 2, ANV.z], ax, ay, az }));
  anvil.push(roundBox([0.2, 0.04, 0.12], 0.01, { o: [ANV.x, blockH + 0.04, ANV.z], ax, ay, az }));
  anvil.push(roundBox([0.12, 0.09, 0.075], 0.015, { o: [ANV.x, blockH + 0.16, ANV.z], ax, ay, az }));
  anvil.push(roundBox([0.22, 0.05, 0.09], 0.008, { o: [ANV.x - 0.02, F - 0.05, ANV.z], ax, ay, az }));
  anvil.push(orientOutward(G.loft(Array.from({ length: 9 }, (_, k) => { const t = k / 8, r = lerp(0.075, 0.006, t ** 0.8); return Array.from({ length: 16 }, (_, j) => { const a = (j / 16) * Math.PI * 2; return [ANV.x + 0.2 + t * 0.26, F - 0.045 + Math.sin(a) * r * 0.9 - t * 0.025, ANV.z + Math.cos(a) * r]; }); }), { wrap: true, capB: true })));
  // ---------------------------------------------------------------- assemble, then scale the whole sculpture up
  const vis = (q) => q[1] > L.waist - 0.02 || Math.abs(q[0]) > 0.3;
  const parts = [
    { m: K.visBody(body, vis), snw: 0.25 },
    ...eyeBalls.map((m) => ({ m, snw: 0 })),
    { m: panel(trousers, 0.0, 0.008, { round: 0.004 }), dec: 0.55 },
    { m: panel(G.smoothEdges(vest), 0.0, 0.004, { round: 0.003 }), dec: 0.8 },
    { m: belt },
    ...shoes.map((m) => ({ m, pol: 0.2 })),
    { m: hair, snw: 1, dec: 0.6 },
    { m: domeP, pol: 0.3, snw: 1 }, { m: brim, pol: 0.3 },
    { m: handle, pol: 0.4 }, { m: hamHead, pol: 0.6 }, { m: rivetSet, pol: 0.5 },
    ...plate.map((m) => ({ m, pol: 0.35 })), ...anvil.map((m) => ({ m, pol: 0.25 })),
  ];
  for (const pt of parts) for (let i = 0; i < pt.m.P.length; i++) pt.m.P[i] *= BM.K;
  return { parts, far: 7000, aoDist: 0.2 * BM.K };
}

// =====================================================================================  John Wooden
// The statue outside Mackey Arena: Wooden as a young Purdue All-American in a 1930s sleeveless jersey, high-waisted
// shorts, socks and high-top sneakers, in mid-stride with the basketball held up at his right shoulder in both
// hands. Built at 125%; frame: feet on the granite top (y = 0), facing +z.
export const WD = { BALL_R: 0.15 };
function wooden(mh) {
  const fig = human(mh, { scale: 1.25, headScale: 1.03, targets: [[MAC('caucasian-male-young'), 1.0], [MAC('universal-male-young-averagemuscle-minweight'), 0.55], [MAC('universal-male-young-maxmuscle-averageweight'), 0.25], ['chin/chin-prominent-incr', 0.15]] });
  const K = kit(mh, fig), { B, ank0, L, foreS, sideOf, isSide } = K;
  const ankR = B['foot.R'].head, ankL = B['foot.L'].head;
  const R = WD.BALL_R;
  let BALL = null;
  const toB = (d) => V.norm(d);
  const dR = toB([-0.55, -0.35, -0.75]), dL = toB([0.85, -0.05, 0.45]);
  const makePose = (wr) => {
    const p = new Pose(fig);
    p.move([0, -0.07, 0]);
    p.op('spine04', { rot: [1, 0, 0], a: deg(5) }); p.op('spine03', { rot: [0, 1, 0], a: deg(-10) }); p.op('spine01', { rot: [0, 1, 0], a: deg(-8) });
    p.op('spine02', { rot: [0, 0, 1], a: deg(4) });
    p.op('neck01', { rot: [0, 1, 0], a: deg(10) }); p.op('head', { rot: [0, 1, 0], a: deg(12) }); p.op('head', { rot: [1, 0, 0], a: deg(-2) });
    p.limb('leg', 'R', [ankR[0] - 0.1, ankR[1] + 0.01, ankR[2] - 0.22], [-0.2, 0, 1]);
    p.limb('leg', 'L', [ankL[0] + 0.06, ankL[1], ankL[2] + 0.26], [0.1, 0, 1]);
    p.op('foot.R', { world: Q.axis([0, 1, 0], deg(-30)) }); p.op('foot.L', { world: Q.axis([0, 1, 0], deg(8)) });
    if (!BALL) { const sh = p.at('upperarm01.R'); BALL = V.add(sh, [-0.02, 0.03, 0.26]); }
    p.limb('arm', 'R', wr.R, [-1, -0.8, -0.2]);
    p.limb('arm', 'L', wr.L, [0.3, -1, -0.2]);
    // palms on the ball, fingers spread up and round it
    const up = (d) => V.norm(V.sub([0, 1, 0], V.mul(d, d[1])));
    p.handFrame('R', V.norm(V.add(up(dR), V.mul(V.cross(dR, [0, 1, 0]), 0.3))), V.mul(dR, -1));
    p.handFrame('L', V.norm(V.add(up(dL), [0, 0, 0.3])), V.mul(dL, -1));
    p.fingers('R', [[0.15, 0.2, 0.2], [0.25, 0.3, 0.2], [0.3, 0.3, 0.2], [0.3, 0.3, 0.2], [0.35, 0.3, 0.2]], { spread: 1.0, thumbOpp: 0.3 });
    p.fingers('L', [[0.15, 0.2, 0.2], [0.25, 0.3, 0.2], [0.3, 0.3, 0.2], [0.3, 0.3, 0.2], [0.35, 0.3, 0.2]], { spread: 1.0, thumbOpp: 0.3 });
    return p.run();
  };
  // pass 1 with a guess, then move each wrist so the palm centre lands on the ball's surface
  const palmOf = (pose, s) => avgP(['finger2-1', 'finger3-1', 'finger4-1', 'finger5-1', 'wrist', 'wrist'].map((n) => pose.H[B[n + '.' + s].i]));
  let wr = { R: [-0.45, 1.6, 0.15], L: [-0.1, 1.6, 0.3] };
  let pose = makePose(wr);
  for (let it = 0; it < 3; it++) {
    for (const [s, d] of [['R', dR], ['L', dL]]) { const want = V.add(BALL, V.mul(d, R + 0.018)), off = V.sub(palmOf(pose, s), pose.H[B['wrist.' + s].i]); wr[s] = V.sub(want, off); }
    pose = makePose(wr);
  }
  const body = posed(fig, K.bodyR, pose);
  // ---------------------------------------------------------------- uniform
  const SH = B['lowerleg01.L'].head[1] + 0.2;
  let shorts = K.trousers({ top: 0.035, shorts: SH, thigh: [0.13, 0.13], shin: [0.07, 0.07] });
  let jersey = G.cut(K.tR, (q, i) => {
    const neck = q[2] > 0 ? L.neck - 0.1 + 5 * q[0] * q[0] : L.neck - 0.04 + 3 * q[0] * q[0];
    return Math.max(L.waist - 0.04 - q[1], q[1] - neck, K.armW[i] - 0.3);
  });
  let socks = G.cut(K.tR, (q) => Math.max(q[1] - (ank0 + 0.24), ank0 - 0.02 - q[1]));
  const sk = (m) => posed(fig, m, pose);
  const helperEyes = sk(groupMesh(mh, fig.P, ['helper-l-eye', 'helper-r-eye']));
  shorts = sk(shorts); jersey = sk(jersey); socks = sk(socks);
  const PX = K.proxyOf(body, pose, { iters: 40 });
  G.clothRelax(socks, PX.grid, 0.003, { iters: 6, maxR: 0.03 });
  { const NN = normals(socks); for (let i = 0; i < socks.nv; i++) { const r = rest(socks, i), h = r[1] - ank0; const d = 0.0025 * smoothstep(0.1, 0.2, h) * Math.max(0, Math.sin(h * 120 + fbm(r[0] * 20, r[1] * 5, r[2] * 20) * 3)); setP(socks, i, V.add(getP(socks, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], d))); } }
  G.clothRelax(jersey, PX.grid, 0.009, { iters: 16, maxR: 0.06 });
  { const NN = normals(jersey);
    for (let i = 0; i < jersey.nv; i++) { const r = rest(jersey, i), h = r[1] - (L.waist - 0.04); if (h > 0.2) continue; const a = Math.atan2(r[0], r[2]), w = Math.sin(a * 8 + fbm(r[0] * 9, r[1] * 4, r[2] * 9) * 2); setP(jersey, i, V.add(getP(jersey, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], 0.008 * smoothstep(0.2, 0.02, h) * Math.max(0, w) ** 2))); } }
  G.rumple(jersey, 0.002, 7, 21);
  G.clothRelax(shorts, unionGrid([...PX.list, jersey], 0.04), 0.02, { iters: 24, maxR: 0.08 });
  for (const s of ['L', 'R']) {
    const hp = pose.H[B['upperleg01.' + s].i], kn = pose.H[B['lowerleg01.' + s].i], an = pose.H[B['foot.' + s].i];
    G.jointFolds(shorts, hp, kn, an, { amp: 0.008, radius: 0.15, k: 6, phase: s === 'L' ? 0.9 : 2.4, mask: (q, i) => (isSide(rest(shorts, i), s) ? 1 : 0), outer: 0.1 });
  }
  G.rumple(shorts, 0.0025, 6, 22);
  const waistband = K.band(shorts, (q) => Math.max(L.waist + 0.0 - q[1], q[1] - (L.waist + 0.035)), { lift: 0.004, th: 0.005 });
  const legBands = ['L', 'R'].map((s) => K.band(shorts, (q) => (isSide(q, s) ? Math.max(SH - q[1], q[1] - (SH + 0.025)) : 1), { lift: 0.003, th: 0.004 }));
  const shoes = K.shoes(body, pose, { soleY: 0.024, sole0: 0.0, shaftH: 0.11, maxR: 0.06 });
  // ---------------------------------------------------------------- hair, eyes, ball
  const c = [0, B['eye.L'].head[1] + 0.015, B.head.head[2] - 0.03];
  const hair = armHair(body, c);
  const eyeBalls = eyes(fig, helperEyes, pose, { s: 1.25, depth: 0.0009, pupil: 0.0028 });
  const ball = sphereMesh([0, 0, 0], 1, 4);
  { const e1 = [1, 0, 0], e2 = [0, 1, 0], e3 = V.norm([0, 0, 1]);
    for (let i = 0; i < ball.nv; i++) { const q = V.norm(getP(ball, i));
      const g = Math.min(Math.abs(V.dot(q, e1)), Math.abs(V.dot(q, e2)), Math.abs(Math.abs(V.dot(q, e3)) - 0.72));
      const pebble = 0.004 * fbm(q[0] * 40, q[1] * 40, q[2] * 40);
      const rr = R * (1 - 0.03 * Math.exp(-((g / 0.035) ** 2))) + pebble * 0.15 * R;
      const tilt = Q.axis(V.norm([0.3, 0.2, 1]), 0.5);
      setP(ball, i, V.add(BALL, Q.rot(tilt, V.mul(q, rr)))); } }
  const vis = (q) => q[1] > L.waist - 0.06 || Math.abs(q[0]) > 0.3 || (q[1] < SH + 0.01 && q[1] > ank0 + 0.2);
  const parts = [
    { m: K.visBody(body, vis), snw: 0.25 },
    ...eyeBalls.map((m) => ({ m, snw: 0 })),
    { m: panel(shorts, 0.0, 0.006, { round: 0.003 }), dec: 0.7 },
    { m: panel(G.smoothEdges(jersey), 0.0, 0.004, { round: 0.003 }), dec: 0.75 },
    { m: panel(socks, 0.0, 0.003, { round: 0.002 }), dec: 0.7 },
    { m: waistband }, ...legBands.map((m) => ({ m })),
    ...shoes.map((m) => ({ m, pol: 0.2 })),
    { m: hair, snw: 1, dec: 0.7 },
    { m: ball, pol: 0.3, snw: 1 },
  ];
  return { parts, far: 6000, aoDist: 0.2 };
}

// =====================================================================================  Memorial Union busts
// Bronze portrait busts on limestone pedestals: the beardless Lincoln in the Great Hall (Class of 1904; its nose
// rubbed bright by students) and two generic gentlemen for the Presidential Gallery / Ross busts (no likenesses
// are claimed for those). Truncated level across the chest; frame: the base of the turned socle at y = 0,
// facing +z.
export const BUST = { SOCLE: 0.11 };
function makeBust(mh, kind) {
  const T = {
    lincoln: { scale: 1.1, targets: [[MAC('caucasian-male-young'), 0.5], [MAC('caucasian-male-old'), 0.5], [MAC('universal-male-young-averagemuscle-minweight'), 1.0], ['nose/nose-scale-vert-incr', 0.6], ['nose/nose-scale-depth-incr', 0.5], ['nose/nose-hump-incr', 0.3], ['chin/chin-height-incr', 0.6], ['chin/chin-prominent-incr', 0.5], ['chin/chin-width-decr', 0.3]], turn: -8, pitch: 2 },
    a: { scale: 1.08, targets: [[MAC('caucasian-male-old'), 0.9], [MAC('universal-male-old-averagemuscle-maxweight'), 0.5], ['chin/chin-prominent-incr', 0.2], ['nose/nose-scale-depth-incr', 0.2]], turn: 9, pitch: 1 },
    b: { scale: 1.08, targets: [[MAC('caucasian-male-young'), 0.5], [MAC('caucasian-male-old'), 0.5], [MAC('universal-male-young-averagemuscle-minweight'), 0.4], ['chin/chin-width-incr', 0.3], ['nose/nose-greek-incr', 0.3]], turn: -4, pitch: -2 },
  }[kind];
  const fig = human(mh, { scale: T.scale, headScale: 1.0, targets: T.targets });
  const K = kit(mh, fig), { B, L, foreS, sideOf, isSide } = K;
  const p = new Pose(fig);
  for (const s of ['L', 'R']) { const sx = s === 'L' ? 1 : -1; p.op('upperarm01.' + s, { dir: [sx * 0.18, -1, -0.02] }); p.op('upperarm02.' + s, { dir: [sx * 0.18, -1, -0.02] }); }
  p.op('neck01', { rot: [0, 1, 0], a: deg(T.turn * 0.4) }); p.op('head', { rot: [0, 1, 0], a: deg(T.turn * 0.6) }); p.op('head', { rot: [1, 0, 0], a: deg(T.pitch) });
  const pose = p.run();
  const body = posed(fig, K.bodyR, pose);
  const Y0 = L.neck - 0.3 * T.scale / 1.1; // the truncation (posed y)
  const keepArm = (q, i) => (K.armW[i] > 0.5 ? foreS(q, sideOf(q)) + 0.12 : -1);
  // coat with an open V (lapels), a shirt (and for Lincoln a waistcoat) inside it
  const VB = L.neck - (kind === 'lincoln' ? 0.2 : 0.24);
  const vOpen = (q, w0) => (q[2] > 0 && q[1] > VB ? (w0 + (q[1] - VB) * 0.55) - Math.abs(q[0]) : -1);
  let coat = G.cut(K.tR, (q, i) => Math.max(Y0 - 0.06 - q[1], q[1] - (L.neck + 0.005 + 0.025 * smoothstep(0, -0.08, q[2])), keepArm(q, i), vOpen(q, 0.004)));
  let shirt = G.cut(K.tR, (q, i) => Math.max(Y0 - 0.06 - q[1], q[1] - (L.neck + 0.03), K.armW[i] - 0.3, -q[2]));
  for (const s of ['L', 'R']) { const sh = B['upperarm01.' + s].head, el = B['lowerarm01.' + s].head; G.inflate(coat, V.lerp(sh, el, 0.25), el, () => 0.068 * T.scale / 1.1, (q) => (isSide(q, s) && Math.abs(q[0]) > 0.18 ? 1 : 0)); }
  const sk = (m) => posed(fig, m, pose);
  const helperEyes = sk(groupMesh(mh, fig.P, ['helper-l-eye', 'helper-r-eye']));
  coat = sk(coat); shirt = sk(shirt);
  const PX = K.proxyOf(body, pose, { iters: 60, fill: false });
  G.clothRelax(shirt, PX.grid, 0.004, { iters: 10, maxR: 0.05 });
  let inner = [shirt];
  if (kind === 'lincoln') { // waistcoat: a deep V of its own
    let vest = G.cut(K.tR, (q, i) => Math.max(Y0 - 0.06 - q[1], q[1] - (L.neck - 0.02), K.armW[i] - 0.3, vOpen({ 0: q[0], 1: q[1] + 0.09, 2: q[2] }, 0.006)));
    vest = sk(vest); G.clothRelax(vest, unionGrid([PX.proxy, shirt], 0.04), 0.007, { iters: 12, maxR: 0.05 }); G.rumple(vest, 0.001, 9, 31); inner.push(vest);
  }
  G.clothRelax(coat, unionGrid([PX.proxy, ...inner], 0.04), 0.012, { iters: 16, maxR: 0.07 });
  { const NN = normals(coat); // soft drag folds from the shoulders toward the chest
    for (let i = 0; i < coat.nv; i++) { const r = rest(coat, i); const a = Math.atan2(r[0], r[2]); const w = Math.sin(a * 6 + r[1] * 18 + fbm(r[0] * 8, r[1] * 8, r[2] * 8) * 2); setP(coat, i, V.add(getP(coat, i), V.mul([NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]], 0.003 * w * smoothstep(L.neck - 0.05, Y0, r[1])))); } }
  G.rumple(coat, 0.0015, 7, 32);
  // lapels: a raised band along the V edge
  const lapel = cutRest(coat, (q) => { if (q[2] < 0) return 1; const e = 0.004 + (q[1] - VB) * 0.55; return Math.max(Math.abs(q[0]) - (e + 0.065), q[1] - (L.neck - 0.035), VB - 0.08 - q[1]); });
  const nf = K.neckFrame(pose);
  const coatCollar = collarBand(body, nf.o, nf.up, nf.fwd, { y0: -0.03, y1: 0.012, open: 0.75, out: 0.016, roll: 0.012, lean: 0.3, th: 0.005 });
  const shirtCollar = collarBand(body, nf.o, nf.up, nf.fwd, kind === 'lincoln' ? { y0: 0.0, y1: 0.05, open: 0.16, out: 0.006, roll: 0.004, lean: 0.03, th: 0.003 } : { y0: -0.005, y1: 0.045, open: 0.2, out: 0.006, roll: 0.018, lean: 0.03, th: 0.003 });
  const extra = [];
  if (kind === 'lincoln') {
    const tieC = V.add(nf.o, V.add(V.mul(nf.up, 0.03), V.mul(nf.fwd, collarRadius(body, nf.o, nf.up, nf.fwd, 0.03, 0) + 0.014)));
    const bt = bowTie(tieC, nf.fwd, nf.up); for (let i = 0; i < bt.nv; i++) setP(bt, i, V.add(tieC, V.mul(V.sub(getP(bt, i), tieC), 1.35))); extra.push(bt);
  } else { // four-in-hand: knot under the collar, blade down the shirt front
    const pts = K.onFront(shirt, Array.from({ length: 12 }, (_, k) => [0, lerp(L.neck - 0.005, Y0 - 0.01, k / 11)]), 0.004);
    const strip = [];
    for (let k = 0; k < pts.length; k++) { const t = k / (pts.length - 1), w = t < 0.08 ? 0.016 : lerp(0.02, 0.034, t); strip.push([V.add(pts[k], [-w, 0, 0]), V.add(pts[k], [w, 0, 0])]); }
    const tie = G.loft(strip, { wrap: false }); orientOutwardFrom(tie, V.add(nf.o, [0, -0.2, -0.05]));
    extra.push(panel(tie, 0.004, 0.0, { closed: true, round: 0.002 }));
    const kn = V.norm(V.sub(pts[0], V.add(nf.o, [0, 0, -0.05]))); extra.push(roundBox([0.013, 0.012, 0.006], 0.005, { o: V.add(pts[0], V.mul(kn, 0.004)), ...basis(kn, [0, 1, 0]) }));
  }
  // ---------------------------------------------------------------- hair, eyes
  const c = [0, B['eye.L'].head[1] + 0.015, B.head.head[2] - 0.03], dirOf = (q) => V.norm(V.sub(q, c));
  let hair;
  if (kind === 'lincoln') { // thick, unruly, over the tops of the ears, parted on his left
    const E = pw([[0, 0.48], [0.5, 0.46], [0.9, 0.3], [1.25, -0.05], [1.6, -0.2], [2.2, -0.38], [Math.PI, -0.5]]);
    hair = hairShell(body, (q) => { const d = dirOf(q), az = Math.atan2(Math.abs(d[0]), d[2]); return Math.asin(clamp(d[1], -1, 1)) - E(az); },
      (q) => { const d = dirOf(q), el = Math.asin(clamp(d[1], -1, 1)), az = Math.atan2(Math.abs(d[0]), d[2]); return (0.008 + 0.026 * smoothstep(-0.2, 0.8, el)) * (0.35 + 0.65 * smoothstep(0.0, 0.45, el - E(az))); },
      (q, pp, dist) => { const phi = Math.atan2(q[0] - 0.03, q[1] - c[1]); const w = Math.sin(phi * 8 + fbm(q[0] * 9, q[1] * 9, q[2] * 9) * 4);
        const lump = Math.pow(Math.abs(Math.sin(q[0] * 60 + fbm(q[0] * 8, q[1] * 8, q[2] * 8) * 5) * Math.sin(q[1] * 50 - q[2] * 30)), 0.6);
        return (-0.005 * Math.pow(1 - Math.abs(w), 4) + 0.007 * lump - 0.003 + 0.003 * fbm(q[0] * 25, q[1] * 25, q[2] * 25)) * smoothstep(0.003, 0.025, dist); }, { levels: 2 });
  } else if (kind === 'a') { // receding: a fringe round the back and sides
    const E = pw([[0, 1.3], [0.8, 1.0], [1.3, 0.25], [1.6, 0.05], [2.2, -0.2], [Math.PI, -0.35]]);
    hair = hairShell(body, (q) => { const d = dirOf(q), az = Math.atan2(Math.abs(d[0]), d[2]), el = Math.asin(clamp(d[1], -1, 1)); return Math.min(el - E(az), 0.5 + 0.35 * smoothstep(1.6, 2.6, az) - el); },
      () => 0.006, (q, pp, dist) => 0.0008 * Math.sin(q[1] * 300 + fbm(q[0] * 20, q[1] * 20, q[2] * 20) * 4) * smoothstep(0.002, 0.01, dist), { levels: 2 });
  } else hair = armHair(body, c);
  const eyeBalls = eyes(fig, helperEyes, pose, { s: 1.2, depth: 0.0008, pupil: 0.0028 });
  // ---------------------------------------------------------------- truncate, close the cut, socle
  const below = (m) => (i) => getP(m, i)[1] - Y0;
  const flip = (f) => (i) => -f(i);
  const vis = (q) => q[1] > L.neck - 0.16 && Math.abs(q[0]) < 0.22;
  const clipY = (m) => M.clip(m, flip(below(m)));
  const coatC = clipY(coat), shirtC = clipY(shirt), innerC = inner.slice(1).map(clipY);
  // the underside: a fan over each loop of the coat's cut edge
  const caps = [];
  for (const loop of M.boundaryLoops(coatC)) {
    const pts = loop.map((v) => getP(coatC, v)); if (pts.length < 6 || Math.max(...pts.map((q) => Math.abs(q[1] - Y0))) > 0.004) continue;
    const ctr = avgP(pts), cap = new M.Mesh([], []);
    cap.P.push(...ctr); for (const q of pts) cap.P.push(q[0], Y0, q[2]);
    for (let k = 0; k < pts.length; k++) cap.T.push(0, 1 + k, 1 + ((k + 1) % pts.length));
    caps.push(orientOutwardFrom(cap, [ctr[0], Y0 + 1, ctr[2]]) || cap);
  }
  // socle under the chest, centred on the torso
  const tc = avgP(M.boundaryLoops(coatC).flat().map((v) => getP(coatC, v)));
  const SO = BUST.SOCLE;
  const socle = lathe([[0.0001, 0], [0.105, 0], [0.105, 0.016], [0.092, 0.024], [0.07, 0.034], [0.062, 0.06], [0.07, 0.085], [0.09, 0.098], [0.1, SO - 0.006], [0.0001, SO]], 40, { o: [tc[0], Y0 - SO, tc[2]], ax: [1, 0, 0], ay: [0, 1, 0], az: [0, 0, 1] });
  // the Lincoln nose, polished bright by students' hands
  let nose = [0, 0, -1];
  for (let i = 0; i < body.nv; i++) { const r = rest(body, i); if (r[1] < L.neck) continue; const q = getP(body, i); if (Math.abs(r[0]) < 0.01 && q[2] > nose[2]) nose = q; }
  const bodyM = K.visBody(body, vis);
  const parts = [
    { m: bodyM, snw: 0, pol: kind === 'lincoln' ? (i, q) => smoothstep(0.03, 0.01, V.dist(q, nose)) : undefined },
    ...eyeBalls.map((m) => ({ m, snw: 0 })),
    { m: panel(coatC, 0.0, 0.005, { round: 0.003 }), dec: 0.45 },
    { m: panel(shirtC, 0.0, 0.003), dec: 0.5 }, ...innerC.map((m) => ({ m: panel(m, 0.0, 0.003), dec: 0.5 })),
    { m: panel(lapel, 0.005, -0.001, { closed: true, round: 0.0025 }), dec: 0.6 },
    { m: coatCollar }, { m: shirtCollar }, ...extra.map((m) => ({ m })),
    { m: hair, dec: kind === 'lincoln' ? 0.6 : 0.5 },
    ...caps.map((m) => ({ m })),
    { m: socle, pol: 0 },
  ];
  // move the frame: socle base at the origin
  for (const pt of parts) for (let i = 0; i < pt.m.P.length; i += 3) { pt.m.P[i] -= tc[0]; pt.m.P[i + 1] -= Y0 - SO; pt.m.P[i + 2] -= tc[2]; }
  if (kind === 'lincoln') { nose = [nose[0] - tc[0], nose[1] - (Y0 - SO), nose[2] - tc[2]]; }
  return { parts, far: 2000, aoDist: 0.12 };
}
const bustLincoln = (mh) => makeBust(mh, 'lincoln'), bustA = (mh) => makeBust(mh, 'a'), bustB = (mh) => makeBust(mh, 'b');

export const FIGURES = { johnPurdue, armstrong, earhart, boilermaker, wooden, bustLincoln, bustA, bustB };
