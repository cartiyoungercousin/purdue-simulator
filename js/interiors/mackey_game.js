// Mackey Arena interior: a live Purdue vs Indiana game on Keady Court, simulated possession by possession.
//  * NCAA rules, roughly: two 20-minute halves (+ overtime), 30-second shot clock (20 after an offensive rebound),
//    team fouls with the one-and-one (7) and double bonus (10), media timeouts at the first dead ball under 16/12/8/4,
//    team timeouts after a run, halftime, final horn, then a fresh game starts after the post-game celebration.
//  * Possessions: inbound / back-court bring-up / half-court set (passes, cuts, relocations) / action (three, pull-up,
//    drive to a layup or dunk, post hook), steals and fast breaks, blocks, shooting and reach-in fouls, free throws
//    with the lane lined up, live rebounds (offensive putbacks, kick-outs), loose balls, shot-clock violations.
//  * Purdue (home whites) is the better team; a mild rubber band keeps it close-ish but Purdue usually wins.
//  * Everyone on the floor is one instanced mesh (mackey_floor.js): 10 players, 3 officials, both benches and coaching
//    staffs, 12 cheerleaders (stunts at timeouts), the Golden Girl and Purdue Pete.
//  * Everything audible or crowd-relevant is reported through onEvent(type, data) for the audio + crowd director.
import * as THREE from 'three';
import { createFloorPeople, M, F } from './mackey_floor.js';

const BL = 14.325, SL = 7.62, RIM_IN = 1.6, RIM_Y = 3.05, FT_D = 5.79, ARC = 6.75;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angTo = (a, b, k) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * Math.min(1, k); };
const MEDIA = [960, 720, 480, 240];
const ROSTER = [
  { h: [1.85, 1.96, 2.01, 2.06, 2.21], num: [3, 4, 2, 10, 15] },     // Purdue: big centre, shooters
  { h: [1.88, 1.93, 2.0, 2.06, 2.11], num: [1, 11, 5, 21, 33] },
];
const OFF_SPOTS = [[0, 8.6], [5.9, 6.2], [-6.2, 5.0], [-2.3, 2.2], [1.9, 1.5]];
const ALT_SPOTS = [[-7.0, 0.9], [7.0, 0.9], [-2.0, 5.9], [2.0, 5.9], [-3.4, 7.8], [3.4, 7.8], [-2.7, 1.0], [2.7, 1.0], [0, 4.6], [-4.6, 2.8], [4.6, 2.8], [0, 7.0]];
const PCT = [
  { three: 0.37, mid: 0.43, lay: 0.52, dunk: 0.94, hook: 0.5, ft: 0.76 },
  { three: 0.32, mid: 0.38, lay: 0.47, dunk: 0.9, hook: 0.43, ft: 0.7 },
];

export function createGame(K, { onEvent } = {}) {
  let seed = 4321; const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const emit = (type, d = {}) => { try { onEvent && onEvent(type, d); } catch (e) { console.warn('[mackey] event', type, e); } };
  const FP = createFloorPeople(K.ctx, 72);
  K.extra.push(FP.mesh);

  // ------------------------------------------------------------------------------------------------ actors
  const actors = [];
  const actor = (look, o = {}) => {
    const a = { id: FP.add(look), x: o.x ?? 0, z: o.z ?? 0, y: 0, vx: 0, vz: 0, tx: o.x ?? 0, tz: o.z ?? 0, ry: o.ry ?? 0, face: null,
      h: o.h ?? 1, g: o.g ?? 1, vmax: o.vmax ?? 5, ph: r() * TAU, mode: M.IDLE, amp: 0, prm: 0, act: null, force: null, sq: 0, hidden: false, lean: 0, hy: 0 };
    actors.push(a); return a;
  };
  const PUR = { shirt: '#f3f1ea', pants: '#f3f1ea', flags: F.DARKSHOES }, IU = { shirt: '#9d1a22', pants: '#9d1a22', flags: 0 };
  const players = [];
  for (let team = 0; team < 2; team++) for (let i = 0; i < 5; i++) {
    const look = { ...(team ? IU : PUR), skin: r(), hair: r() * 0.8 };
    const a = actor(look, { h: ROSTER[team].h[i] / 1.75, g: 0.95 + (i > 2 ? 0.08 : 0), vmax: 7 - i * 0.25 });
    Object.assign(a, { team, idx: i, num: ROSTER[team].num[i], spot: OFF_SPOTS[i] });
    players.push(a);
  }
  const refs = [];
  for (let i = 0; i < 3; i++) refs.push(actor({ shirt: '#f2f2f2', pants: '#111111', skin: r(), hair: 0.3 + r() * 0.6, flags: F.STRIPES | F.SHORTSLEEVE | F.LONGPANTS | F.DARKSHOES }, { h: 1.02, vmax: 5.5 }));
  // benches (east sideline): Purdue north half (z < 0), Indiana south half
  const bench = [[], []], staff = [[], []], coach = [];
  for (let team = 0; team < 2; team++) {
    const sz = team ? 1 : -1;
    for (let i = 0; i < 9; i++) {
      const a = actor({ shirt: team ? '#7d141b' : '#161616', pants: team ? '#9d1a22' : '#f3f1ea', skin: r(), hair: r() * 0.8, flags: team ? 0 : F.DARKSHOES }, { h: (1.9 + r() * 0.25) / 1.75 });
      a.seat = [10.47, sz * (5.6 + i * 0.55 + (i > 4 ? 0.55 : 0))]; a.team = team;
      bench[team].push(a);
    }
    for (let i = 0; i < 3; i++) {
      const a = actor({ shirt: team ? '#3a2326' : ['#1d1d20', '#2b2b2e', '#c9a227'][i], pants: '#1a1a1c', skin: r(), hair: 0.2 + r() * 0.8, flags: F.LONGSLEEVE | F.LONGPANTS | F.DARKSHOES }, { h: 1.0 });
      a.seat = [11.67, sz * (6 + i * 1.2)]; a.team = team; staff[team].push(a);
    }
    coach.push(actor({ shirt: team ? '#26262b' : '#121418', pants: '#121418', skin: team ? 0.1 : 0.15, hair: 0.85, flags: F.LONGSLEEVE | F.LONGPANTS | F.DARKSHOES }, { h: 1.03, vmax: 2 }));
    coach[team].team = team;
  }
  // spirit squad
  const cheer = [];
  for (let i = 0; i < 12; i++) {
    const girl = i < 8;
    const a = actor(girl ? { shirt: i % 2 ? '#111111' : '#c9a227', pants: i % 2 ? '#c9a227' : '#111111', skin: r() * 0.9, hair: r(), acc: i % 3 === 0 ? 1 : 0, flags: F.POM | F.SKIRT | F.HAIR }
      : { shirt: '#111111', pants: '#111111', skin: r(), hair: r() * 0.7, flags: F.DARKSHOES | F.LONGPANTS }, { h: girl ? 0.95 : 1.03, vmax: 6 });
    a.girl = girl; a.home = [(i % 2 ? 1 : -1) * (7.4 + (i >> 1) % 3 * 0.9) , 16.0 + ((i >> 1) >= 3 ? 0.8 : 0)];
    cheer.push(a);
  }
  const gg = actor({ shirt: '#d9ad2b', pants: '#d9ad2b', skin: 0.25, hair: 0.75, flags: F.BATON | F.SPARKLE | F.HAIR | F.SKIRT }, { h: 0.96, vmax: 5 });
  gg.home = [-11.2, 15.2];
  const pete = actor({ shirt: '#c9a227', pants: '#1a1a1a', skin: 0.1, flags: F.PETE | F.HAMMER | F.LONGPANTS | F.DARKSHOES | F.LONGSLEEVE }, { h: 1.05, g: 1.1, vmax: 5 });
  pete.home = [6.0, 16.6];

  // ------------------------------------------------------------------------------------------------ ball
  const ballTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const g = cv.getContext('2d');
    if (g) {
      g.fillStyle = '#c4581d'; g.fillRect(0, 0, 128, 64);
      for (let i = 0; i < 1200; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * 128, Math.random() * 64, 1, 1); }
      g.strokeStyle = '#1a0d06'; g.lineWidth = 2;
      for (const x of [0, 32, 64, 96, 128]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
      g.beginPath(); g.moveTo(0, 32); g.lineTo(128, 32); g.stroke();
      for (const x of [16, 80]) { g.beginPath(); g.ellipse(x, 32, 10, 30, 0, 0, TAU); g.stroke(); }
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.7 }));
  ball.name = 'basketball'; K.extra.push(ball);
  const B = { holder: null, fly: null, loose: null, drib: 0, x: 0, y: 0.12, z: 0 };

  // ------------------------------------------------------------------------------------------------ state
  const S = {
    half: 2, clock: 12 * 60 + 23, shot: 30, home: 55, away: 47, fouls: [4, 5], tos: [3, 2], arrow: 1, off: 0,
    ph: 'bring', pt: 0, clockOn: true, shotOn: true, media: new Set([960]), mediaDue: false, run: [0, 0], lastScore: -1,
    setLen: 8, passT: 1.5, action: null, msg: '', msgT: 0, beat: 0, quiet: 0, periodOver: false, game: 1, stall: 0,
    timeoutKind: null, ftTeam: 0, possT: 0,
  };
  const dir = (team) => ((team === 0) === (S.half % 2 === 0) ? 1 : -1);          // Purdue attacks +z in the 2nd half
  const rimZ = (team) => dir(team) * (BL - RIM_IN);
  const spot = (team, sp) => [sp[0] * dir(team), dir(team) * (BL - sp[1])];
  const O = () => players.filter((p) => p.team === S.off);
  const D = () => players.filter((p) => p.team !== S.off);
  const mateOf = (p) => players[(p.team ? 0 : 5) + p.idx];                        // matchup (same position)
  const distRim = (p, team = p.team) => Math.hypot(p.x, p.z - rimZ(team));
  const tm = { t: 0 };

  // ------------------------------------------------------------------------------------------------ ball helpers
  function give(p) { B.holder = p; B.fly = null; B.loose = null; B.drib = 0; }
  function flyBall(from, to, dur, apex, end, o = {}) {
    B.holder = null; B.loose = null;
    B.fly = { from, to, dur, apex, t: 0, end, bounce: o.bounce || false, bounced: false, kind: o.kind || 'pass', spin: o.spin ?? 8 };
  }
  const hand = (p, up = 1.0) => {
    const c = Math.cos(p.ry), s = Math.sin(p.ry);
    return [p.x - 0.3 * c + 0.34 * s, p.y + up * p.h, p.z + 0.3 * s + 0.34 * c];
  };
  const overHead = (p) => [p.x + Math.sin(p.ry) * 0.25, p.y + 2.25 * p.h, p.z + Math.cos(p.ry) * 0.25];
  function pass(from, to, o = {}) {
    const a = hand(from, 1.15), b = [to.x, 1.2 * to.h, to.z], d = Math.hypot(b[0] - a[0], b[2] - a[2]);
    from.act = { mode: M.PASS, t: 0, dur: 0.45 };
    const bounce = o.bounce ?? (d < 7 && r() < 0.3);
    emit('pass', { x: a[0], z: a[2], d });
    flyBall(a, b, 0.3 + d * 0.045 + (bounce ? 0.1 : 0), bounce ? 0 : Math.min(0.6, d * 0.03), () => { give(to); emit('catch', { x: to.x, z: to.z }); o.then && o.then(); }, { bounce });
    to.face = [from.x, from.z];
  }
  function looseBall(x, z, vx, vz, team = -1) {
    B.holder = null; B.fly = null;
    B.loose = { x, z, vx, vz, y: 0.12, vy: 2.2, t: 0, team };
  }

  // ------------------------------------------------------------------------------------------------ phases
  function go(ph, o = {}) { S.ph = ph; S.pt = 0; S.o = o; S.stall = 0; }
  function possession(team, how = 'bring') {
    if (team !== S.off) { S.run[team] = S.run[team]; }
    S.off = team; S.shot = 30; S.shotOn = true; S.possT = 0;
    for (const p of O()) p.spot = OFF_SPOTS[p.idx];
    go(how);
  }
  function deadBall(next) {
    // first dead ball under a media mark -> TV timeout first
    S.clockOn = false;
    if (S.mediaDue) { S.mediaDue = false; timeout(-1, next); return true; }
    next(); return false;
  }
  function timeout(team, after) {
    S.clockOn = false;
    if (team >= 0) { S.tos[team] = Math.max(0, S.tos[team] - 1); emit('whistle', { kind: 'timeout', x: refs[0].x, z: refs[0].z }); }
    emit('timeout', { team, media: team < 0 });
    S.timeoutKind = team < 0 ? 'media' : team;
    go('timeout', { team, after, dur: team < 0 ? 46 : 32 });
  }
  // shooting foul, called once the shot has been resolved (made -> and-one, missed -> 2 or 3 shots)
  function shootingFoul(shooter, made, pts) {
    const fouler = mateOf(shooter);
    S.fouls[fouler.team]++;
    emit('foul', { team: fouler.team, on: shooter.team, shooting: true, and1: made, x: shooter.x, z: shooter.z });
    S.clockOn = false;
    go('foul', { shooter, n: made ? 1 : pts, oneAndOne: false, team: shooter.team, side: false });
  }
  function commonFoul(victim) {
    const fouler = mateOf(victim);
    S.fouls[fouler.team]++;
    const tf = S.fouls[fouler.team];
    emit('whistle', { kind: 'foul', x: victim.x, z: victim.z });
    emit('foul', { team: fouler.team, on: victim.team, shooting: false, x: victim.x, z: victim.z });
    S.clockOn = false;
    if (tf >= 10) go('foul', { shooter: victim, n: 2, team: victim.team });
    else if (tf >= 7) go('foul', { shooter: victim, n: 2, oneAndOne: true, team: victim.team });
    else go('foul', { shooter: null, team: victim.team, side: true, x: victim.x, z: victim.z });
  }

  // shot: kind three|mid|lay|dunk|hook|ft|putback
  function shoot(p, kind, o = {}) {
    const team = p.team, rz = rimZ(team), d = distRim(p);
    let pct = PCT[team][kind === 'putback' ? 'lay' : kind] ?? 0.5;
    const diff = S.home - S.away, late = S.half >= 2 && S.clock < 600;
    if (diff < 8) pct += team === 0 ? 0.05 : -0.05;
    if (late && diff < 3) pct += team === 0 ? 0.06 : -0.06;
    if (diff > 20) pct += team === 0 ? -0.08 : 0.05;
    if (o.fouled) pct *= 0.55;
    const made = r() < pct;
    const pts = kind === 'ft' ? 1 : (d > ARC + 0.05 && kind === 'three') ? 3 : 2;
    const dunk = kind === 'dunk';
    const dur = kind === 'ft' ? 1.15 : dunk ? 0.75 : kind === 'lay' || kind === 'putback' ? 0.95 : 1.05;
    const jump = kind === 'ft' ? 0.04 : dunk ? 0.95 : kind === 'lay' || kind === 'putback' ? 0.7 : kind === 'hook' ? 0.45 : 0.55;
    p.act = { mode: dunk ? M.JUMP : M.SHOOT, t: 0, dur, amp: kind === 'lay' || kind === 'putback' ? 1 : 0, jump, rel: dunk ? 0.45 : 0.38 };
    p.face = [0, rz];
    S.clockOn = kind === 'ft' ? false : S.clockOn;
    S.action = { kind, made, pts, shooter: p, fouled: !!o.fouled, released: false, dunk, blocked: !!o.blocked };
    if (kind !== 'ft') emit('shot', { team, kind, pts, x: p.x, z: p.z });
    // the closest defender contests
    if (kind !== 'ft') { const dfd = mateOf(p); if (Math.hypot(dfd.x - p.x, dfd.z - p.z) < 3.2) dfd.act = { mode: M.JUMP, t: 0.1, dur: 0.85, jump: kind === 'three' ? 0.35 : 0.6 }; }
    go('shot', { kind });
  }
  function release() {
    const A = S.action, p = A.shooter, rz = rimZ(p.team), from = overHead(p);
    A.released = true; S.shotOn = false;
    if (A.blocked) {
      const dfd = mateOf(p);
      emit('block', { team: dfd.team, x: p.x, z: p.z });
      const a = Math.atan2(p.x, p.z - rz) + (r() - 0.5) * 1.5;
      flyBall(from, [p.x + Math.sin(a) * 4, 0.12, clamp(p.z + Math.cos(a) * 4, -BL + 0.5, BL - 0.5)], 0.6, 0.6, () => { emit('bounce', { x: B.x, z: B.z, v: 1 }); looseBall(B.x, B.z, Math.sin(a) * 2, Math.cos(a) * 2); go('loose'); }, { kind: 'block' });
      return;
    }
    if (A.dunk) {
      const to = [p.x * 0.2, RIM_Y + 0.25, rz - dir(p.team) * 0.15];
      flyBall(from, to, 0.18, 0.05, () => shotArrive(), { kind: 'dunk', spin: 0 });
      return;
    }
    const d = Math.hypot(p.x, p.z - rz);
    const air = A.kind === 'three' && !A.made && r() < 0.05;
    A.air = air;
    const to = air ? [p.x * 0.15, 2.2, rz - dir(p.team) * 0.9] : [0, RIM_Y + 0.12, rz];
    const dur = A.kind === 'ft' ? 1.0 : 0.55 + d * 0.06, apex = A.kind === 'lay' || A.kind === 'putback' ? 0.45 : 0.9 + d * 0.17;
    flyBall(from, to, dur, apex, () => shotArrive(), { kind: 'shot' });
  }
  function shotArrive() {
    const A = S.action, p = A.shooter, team = p.team, rz = rimZ(team), dz = dir(team);
    if (A.air) { emit('airball', { team, x: B.x, z: B.z }); looseBall(B.x, B.z, (r() - 0.5) * 2, dz * 1.5); S.action = null; go('loose', { air: true }); return; }
    if (A.made) {
      const how = A.dunk ? 'dunk' : A.kind === 'lay' || A.kind === 'putback' ? (r() < 0.45 ? 'bank' : 'rimIn') : A.kind === 'ft' ? (r() < 0.65 ? 'swish' : 'rimIn') : (r() < 0.6 ? 'swish' : 'rimIn');
      if (how === 'rimIn') emit('rim', { x: 0, z: rz, soft: true });
      if (how === 'bank') emit('backboard', { x: 0, z: rz });
      if (how === 'dunk') emit('dunk', { team, x: 0, z: rz });
      emit('swish', { x: 0, z: rz, how });
      if (team === 0) S.home += A.pts; else S.away += A.pts;
      S.run[team] += A.pts; S.run[1 - team] = 0;
      S.lastScore = team;
      if (team === 0) S.hype = A.dunk || A.pts === 3 || A.fouled ? 1.6 : 1.0;
      emit('score', { team, pts: A.pts, kind: A.kind, how, and1: A.fouled, ft: A.kind === 'ft', x: p.x, z: p.z, num: p.num, home: S.home, away: S.away });
      if (A.dunk) { p.act = { mode: M.HANG, t: 0, dur: 0.55, jump: 0, hang: true }; p.y = Math.max(p.y, 0.95); }
      // through the net, onto the floor
      flyBall([0, RIM_Y - 0.05, rz], [r() - 0.5, 0.12, rz + dz * (0.3 + r() * 0.6)], 0.5, 0, () => { emit('bounce', { x: B.x, z: B.z, v: 1 }); looseBall(B.x, B.z, (r() - 0.5) * 1.2, dz * 0.8, -2); }, { kind: 'net', spin: 3 });
      S.action = null;
      if (A.fouled && A.kind !== 'ft') { shootingFoul(p, true, 1); return; }
      if (A.kind === 'ft') { go('ft', { ...S.o, next: true, made: true }); return; }
      afterMake(team);
      return;
    }
    // miss: rim / backboard, then a live rebound
    const off = r() < 0.5;
    emit(off ? 'backboard' : 'rim', { x: 0, z: rz, hard: A.kind === 'three' || A.kind === 'mid' });
    if (A.fouled && A.kind !== 'ft') { // missed and fouled: ball comes off the rim dead, shooter goes to the line
      S.action = null; emit('miss', { team, kind: A.kind, fouled: true });
      flyBall([0, RIM_Y, rz], [(r() - 0.5) * 2, 0.12, rz - dz * 1.2], 0.6, 0.6, () => { emit('bounce', { x: B.x, z: B.z, v: 0.9 }); looseBall(B.x, B.z, 0.2, -dz * 0.6, -2); });
      shootingFoul(p, false, A.pts);
      return;
    }
    if (A.kind === 'ft' && S.o.left > 1 && !S.o.oneAndOne) { // not the last free throw: ball comes back to the official
      S.action = null; emit('miss', { team, kind: 'ft' });
      flyBall([0, RIM_Y, rz], [0.6, 0.12, rz + dz * 0.8], 0.5, 0.3, () => { emit('bounce', { x: B.x, z: B.z, v: 0.8 }); looseBall(B.x, B.z, 0.3, dz * 0.5, -2); });
      go('ft', { ...S.o, next: true, made: false });
      return;
    }
    emit('miss', { team, kind: A.kind, x: p.x, z: p.z });
    S.action = null;
    rebound(team, rz, dz, A.kind);
  }
  function afterMake(team) {
    // the other team inbounds under the basket that was just scored on
    if (S.half >= 2 && S.clock < 60) S.clockOn = false;
    if (maybeTeamTimeout(team)) return;
    go('postMake', { team: 1 - team });
  }
  function maybeTeamTimeout(scorer) {
    const victim = 1 - scorer;
    if (S.run[scorer] >= 8 && S.tos[victim] > 0 && r() < 0.75) { S.run[scorer] = 0; timeout(victim, () => possession(victim, 'inbound')); return true; }
    if (S.mediaDue) { S.mediaDue = false; timeout(-1, () => possession(victim, 'inbound')); return true; }
    return false;
  }
  function rebound(team, rz, dz, kind) {
    const ang = (r() - 0.5) * 2.4, dist = kind === 'three' ? 2.5 + r() * 3 : 1.4 + r() * 2.6;
    let lx = Math.sin(ang) * dist, lz = rz - dz * Math.abs(Math.cos(ang)) * dist;
    lx = clamp(lx, -SL + 0.6, SL - 0.6); lz = clamp(lz, -BL + 0.5, BL - 0.5);
    let best = null, bd = 1e9;
    for (const p of players) {
      const d = Math.hypot(p.x - lx, p.z - lz) * (p.team === team ? 1.5 : 1.0) * (p.idx >= 3 ? 0.75 : 1) * (0.85 + r() * 0.3);
      if (d < bd) { bd = d; best = p; }
    }
    const flight = 0.75;
    best.tx = lx; best.tz = lz; best.chase = true;
    S.rebounder = best;
    go('rebound', { lx, lz, team, who: best });
    flyBall([0, RIM_Y + 0.15, rz], [lx, 2.55, lz], flight, 1.0, () => {
      const p = best, dd = Math.hypot(p.x - lx, p.z - lz);
      p.chase = false;
      if (dd < 1.6) {
        give(p);
        p.act = { mode: M.JUMP, t: 0.35, dur: 0.75, jump: 0.55 };
        emit('rebound', { team: p.team, off: p.team === team, x: lx, z: lz });
        if (p.team === team) { S.shot = Math.max(S.shot, 20); S.shotOn = true; afterOffReb(p); }
        else { S.run[p.team] = S.run[p.team]; possession(p.team, 'bring'); give(p); }
      } else {
        emit('bounce', { x: lx, z: lz, v: 1 });
        looseBall(lx, lz, (r() - 0.5) * 3, (r() - 0.5) * 3);
        go('loose');
      }
    }, { kind: 'reb' });
  }
  function afterOffReb(p) {
    if (distRim(p) < 2.6 && r() < 0.5) { go('putback', { p }); return; }
    go('set', { kick: true });
    S.setLen = 2.5 + r() * 4; S.passT = 0.6;
  }

  // ------------------------------------------------------------------------------------------------ actors: movement
  function steer(a, dt) {
    const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
    const want = Math.min(a.vmax * (a.slow || 1), d * 2.4);
    const wx = d > 1e-3 ? (dx / d) * want : 0, wz = d > 1e-3 ? (dz / d) * want : 0;
    const k = Math.min(1, dt * (a.acc || 5));
    const ovx = a.vx, ovz = a.vz;
    a.vx += (wx - a.vx) * k; a.vz += (wz - a.vz) * k;
    a.x += a.vx * dt; a.z += a.vz * dt;
    // sneaker squeaks on hard cuts
    if (a.team !== undefined && a.idx !== undefined) {
      a.sq -= dt;
      const acc = Math.hypot(a.vx - ovx, a.vz - ovz) / Math.max(dt, 1e-3), sp = Math.hypot(a.vx, a.vz);
      if (a.sq <= 0 && acc > 7.5 && sp > 1.6) { a.sq = 0.45 + r() * 0.4; emit('squeak', { x: a.x, z: a.z, v: Math.min(1, acc / 16) }); }
    }
  }
  function animate(a, dt) {
    const sp = Math.hypot(a.vx, a.vz);
    let mode = M.IDLE, amp = 0, prm = a.hands ? 1 : 0;
    const stride = 0.7 + 0.12 * sp;
    if (sp > 0.3) { a.ph += dt * TAU * sp / (2 * stride); mode = M.RUN; amp = clamp((sp - 1.6) / 5, 0, 1); prm = 0; }
    if (a === B.holder && !B.fly && S.ph !== 'ft' && a.dribble !== false && !a.act) { mode = M.DRIB; amp = clamp(sp / 6, 0, 1); prm = B.drib; }
    if (a.def && sp < 3.8 && !a.act) { mode = M.DEF; prm = a.contest || 0; if (sp > 0.3) a.ph += dt * 4; }
    if (a.force !== null) { mode = a.force; amp = a.famp ?? 1; prm = a.fprm ?? 0; if (mode === M.CHEER || mode === M.PETE || mode === M.TWIRL) a.ph = a.fph ?? a.ph; }
    const A = a.act;
    if (A) { mode = A.mode; amp = A.amp ?? 0; prm = A.prm ?? (A.u ?? 1); }
    a.mode = mode;
    FP.set(a.id, a.x, a.hidden ? -60 : a.y + (a.lift || 0), a.z, a.ry, a.h, a.g);
    FP.pose(a.id, mode, a.ph, amp, prm);
    FP.pose2(a.id, a.lean || 0, 0, a.hy || 0);
  }

  // ------------------------------------------------------------------------------------------------ formations
  function defend(dt) {
    const rz = rimZ(S.off);
    for (const p of D()) {
      const m = mateOf(p), dx = 0 - m.x, dz = rz - m.z, d = Math.hypot(dx, dz) || 1;
      const onBall = m === B.holder;
      const gap = onBall ? 1.05 : 1.6 + Math.min(2, d * 0.12);
      p.tx = m.x + (dx / d) * Math.min(gap, d * 0.55) + (onBall ? 0 : dx / d * 0.4);
      p.tz = m.z + (dz / d) * Math.min(gap, d * 0.55);
      p.face = [m.x, m.z]; p.def = true; p.contest = onBall && S.ph === 'set' ? 0.35 + 0.3 * Math.sin(tm.t * 2 + p.idx) : 0;
    }
    for (const p of O()) { p.def = false; p.contest = 0; }
  }
  function toSpots() { for (const p of O()) { if (p === B.holder || p.chase) continue; [p.tx, p.tz] = spot(S.off, p.spot); p.face = B.holder ? [B.holder.x, B.holder.z] : null; } }
  function refsFollow() {
    const s = dir(S.off), bz = B.holder ? B.holder.z : B.z;
    refs[0].tx = 2.5 * s * 0 + 3.2; refs[0].tz = s * (BL + 0.6); refs[0].face = [0, 0];               // lead on the baseline
    refs[1].tx = -SL - 0.6; refs[1].tz = clamp(bz - s * 5, -11, 11); refs[1].face = [0, bz];             // trail
    refs[2].tx = SL + 0.6; refs[2].tz = clamp(bz, -10, 10); refs[2].face = [0, bz];                     // centre
    refs[0].tx *= s;
  }
  function benchSit(t, dt = 1 / 60) {
    for (let team = 0; team < 2; team++) {
      for (const a of bench[team]) { a.tx = a.seat[0]; a.tz = a.seat[1]; if (Math.hypot(a.x - a.tx, a.z - a.tz) < 0.3) { a.force = M.SIT; a.famp = a.hype > 0 ? 1 : 0; a.ry = -Math.PI / 2; a.face = [0, a.z]; } else a.force = null; }
      for (const a of staff[team]) { a.tx = a.seat[0]; a.tz = a.seat[1]; if (Math.hypot(a.x - a.tx, a.z - a.tz) < 0.3) { a.force = M.SIT; a.famp = 0; a.face = [0, a.z]; } else a.force = null; }
      const c = coach[team], sz = team ? 1 : -1;
      if (!c.wp || Math.hypot(c.x - c.wp[0], c.z - c.wp[1]) < 0.2) { c.wp = [8.3 + r() * 0.4, sz * (3.6 + r() * 4.6)]; c.wait = 1 + r() * 4; }
      c.wait -= dt;
      if (c.wait > 0) { c.tx = c.x; c.tz = c.z; c.face = [0, c.z]; c.force = (Math.floor(t / 3 + team) % 3 === 0) ? M.CLAP : (Math.floor(t / 4 + team) % 2 ? M.IDLE : null); c.fprm = 0; c.hands = true; }
      else { c.tx = c.wp[0]; c.tz = c.wp[1]; c.force = null; c.hands = false; }
    }
  }
  function spiritIdle(t, energy) {
    cheer.forEach((a, i) => {
      a.tx = a.home[0]; a.tz = a.home[1]; a.face = [a.home[0] * 0.3, 0];
      const there = Math.hypot(a.x - a.tx, a.z - a.tz) < 0.4;
      a.force = there ? (energy > 0.5 ? M.CHEER : M.KNEEL) : null;
      a.famp = energy > 0.5 ? 1 : 0.3 * energy; a.fprm = i % 4; a.fph = S.beat * Math.PI; a.lift = 0;
    });
    gg.tx = gg.home[0]; gg.tz = gg.home[1]; gg.face = [0, 0]; gg.force = Math.hypot(gg.x - gg.tx, gg.z - gg.tz) < 0.4 ? (energy > 0.5 ? M.TWIRL : M.IDLE) : null; gg.fph = t * 3;
    // Pete patrols the south baseline pumping his hammer
    if (!pete.wp || Math.hypot(pete.x - pete.wp[0], pete.z - pete.wp[1]) < 0.3) pete.wp = [(r() < 0.5 ? -1 : 1) * (1.6 + r() * 4.6), 16.2 + r() * 0.6];
    pete.tx = pete.wp[0]; pete.tz = pete.wp[1]; pete.face = [pete.x, 0];
    pete.force = energy > 0.6 ? M.CELEB : M.PETE; pete.famp = 1; pete.fph = pete.ph;
    pete.vmax = 1.4;
  }

  // ------------------------------------------------------------------------------------------------ timeout show
  function timeoutShow(t, dur) {
    const on = t > 3 && t < dur - 5;
    // huddles: starters around the head coach, bench players standing around them
    for (let team = 0; team < 2; team++) {
      const sz = team ? 1 : -1, hx = 8.6, hz = sz * 8.2;
      const five = players.filter((p) => p.team === team);
      five.forEach((p, i) => { const a = Math.PI + (i - 2) * 0.55; p.tx = hx + Math.cos(a) * 1.4; p.tz = hz + Math.sin(a) * 1.4; p.face = [hx, hz]; p.def = false; p.force = Math.hypot(p.x - p.tx, p.z - p.tz) < 0.4 ? M.HUDDLE : null; p.fprm = 0; });
      const c = coach[team]; c.tx = hx + 0.1; c.tz = hz; c.face = [hx - 2, hz]; c.force = Math.hypot(c.x - c.tx, c.z - c.tz) < 0.4 ? M.HUDDLE : null; c.fprm = 1;
      bench[team].forEach((a, i) => { const ang = Math.PI * 0.5 + (i - 4) * 0.36; a.tx = hx + 0.2 + Math.cos(ang) * 2.5 * (i % 2 ? 1 : 0.86); a.tz = hz + Math.sin(ang) * 2.3; a.face = [hx, hz]; a.force = Math.hypot(a.x - a.tx, a.z - a.tz) < 0.4 ? M.CLAP : null; a.fprm = 0; });
      staff[team].forEach((a, i) => { a.tx = hx + 1.6; a.tz = hz + (i - 1) * 0.8; a.face = [hx, hz]; a.force = Math.hypot(a.x - a.tx, a.z - a.tz) < 0.4 ? M.IDLE : null; a.fprm = 1; });
    }
    // spirit squad: two stunt groups + pompom line at centre court, the Golden Girl in front, Pete running laps
    const faceW = Math.floor(t / 8) % 2 === 0;
    const fx = faceW ? -1 : 1;
    cheer.forEach((a, i) => {
      let px, pz;
      if (i < 6) { px = -fx * 0.6; pz = -5 + i * 2; }                                         // pompom line
      else { const g = i < 9 ? 0 : 1, k = (i - 6) % 3; px = fx * 1.4 - (k === 2 ? 0 : fx * 0.1); pz = (g ? 3.0 : -3.0) + (k === 0 ? -0.45 : k === 1 ? 0.45 : 0); }
      a.tx = on ? px : a.home[0]; a.tz = on ? pz : a.home[1]; a.face = [px + fx * 10, pz];
      const there = Math.hypot(a.x - a.tx, a.z - a.tz) < 0.5;
      a.lift = 0;
      if (!on || !there) { a.force = null; return; }
      a.fph = S.beat * Math.PI; a.fprm = (i % 3); a.famp = 1; a.force = M.CHEER;
      if (i >= 6) { // stunts: men (8..11) are bases, girls 6,7 fly; group of three: base, base, flyer
        const st = (t - 5) % 12, up = st > 1.5 && st < 8;
        const k = (i - 6) % 3;
        const flyer = (i === 8 || i === 11);
        if (!flyer) { a.force = up ? M.BASE : M.CHEER; }
        else { a.force = up ? M.FLYER : M.CHEER; a.famp = up ? 1 : 1; a.lift = up ? 1.75 * clamp((st - 1.5) / 0.5, 0, 1) * clamp((8 - st) / 0.4, 0, 1) : 0; }
        void k;
      }
    });
    gg.tx = on ? fx * -3.2 : gg.home[0]; gg.tz = on ? 0 : gg.home[1]; gg.face = [fx * -12, 0];
    gg.force = on && Math.hypot(gg.x - gg.tx, gg.z - gg.tz) < 0.5 ? M.TWIRL : null; gg.fph = t * 3.2;
    if (on) { // Pete: laps around the court
      const a = t * 0.3, rx = 6.9, rz = 13.4;
      pete.tx = Math.cos(a) * rx; pete.tz = Math.sin(a) * rz; pete.vmax = 4.2; pete.force = M.PETE; pete.fph = pete.ph; pete.face = null;
    } else spiritIdle(t, 0);
    refs.forEach((a, i) => { a.tx = -SL - 0.8 + (i === 0 ? 0 : i === 1 ? 0.9 : 0.45); a.tz = (i - 1) * 0.9; a.face = [0, 0]; a.force = null; a.def = false; });
  }

  // ------------------------------------------------------------------------------------------------ main update
  function step(dt) {
    tm.t += dt; S.pt += dt; S.possT += dt; S.beat += dt * (S.bpm || 2.2);
    S.msgT = Math.max(0, S.msgT - dt);
    // clocks
    if (S.clockOn && S.clock > 0) {
      const before = S.clock;
      S.clock = Math.max(0, S.clock - dt);
      for (const m of MEDIA) if (before > m && S.clock <= m && !S.media.has(m)) { S.media.add(m); S.mediaDue = true; }
      if (S.shotOn) {
        S.shot -= dt;
        if (S.shot <= 0 && !S.action && ['set', 'bring', 'drive', 'post'].includes(S.ph)) {
          S.shot = 0; emit('buzzer', { kind: 'shot' }); emit('whistle', { kind: 'violation', x: refs[0].x, z: refs[0].z }); emit('violation', { team: S.off });
          const team = 1 - S.off; S.clockOn = false;
          go('dead', { next: () => deadBall(() => possession(team, 'inbound')), dur: 2.5 });
        }
      }
      if (S.clock <= 0) { S.clock = 0; S.clockOn = false; S.periodOver = true; emit('buzzer', { kind: 'end', half: S.half }); }
    }
    if (S.periodOver && !S.action && !B.fly && !['halftime', 'final', 'otbreak', 'timeout'].includes(S.ph)) endPeriod();

    const ph = S.ph, pt = S.pt;
    // defaults
    for (const p of players) { p.force = null; p.hidden = p.out || false; }
    refs.forEach((a) => { a.force = null; });
    const inPlay = ['bring', 'set', 'drive', 'post', 'shot', 'rebound', 'loose', 'putback', 'inbound', 'postMake', 'tip', 'dead', 'foul', 'ft', 'ftShot'].includes(ph);
    S.hype = Math.max(0, (S.hype || 0) - dt * 0.22);
    for (const a of bench[0]) a.hype = S.hype > 0.5 ? 1 : 0;
    if (inPlay) { benchSit(tm.t, dt); spiritIdle(tm.t, Math.max(S.hype, ['foul', 'ft', 'ftShot', 'dead'].includes(ph) ? 0.7 : 0)); }
    if (inPlay && ph !== 'ft' && ph !== 'tip') refsFollow();

    switch (ph) {
      case 'tip': {
        // jump ball at centre court
        S.clockOn = false;
        for (const p of players) {
          const s = -dir(p.team), i = p.idx;
          const pos = i === 4 ? [0, s * 0.55] : [[-2.6, 2.8], [2.6, 2.8], [-3.5, 0.9], [3.5, 0.9]][i].map((v, k) => (k === 1 ? v * s : v * (p.team ? -1 : 1)));
          p.tx = pos[0]; p.tz = pos[1]; p.face = [0, 0]; p.def = false;
        }
        refs[0].tx = 0.9; refs[0].tz = 0; refs[0].face = [0, 0]; refs[1].tx = -SL - 0.5; refs[1].tz = -4; refs[2].tx = SL + 0.5; refs[2].tz = 4;
        if (pt < 2.2) { B.holder = refs[0]; refs[0].dribble = false; }
        if (pt > 2.2 && !S.o.tossed) {
          S.o.tossed = true; refs[0].act = { mode: M.PASS, t: 0, dur: 0.4 };
          flyBall([0.5, 1.4, 0], [0, 3.7, 0], 0.65, 0, () => {});
          emit('tip', {});
        }
        if (pt > 2.5 && !S.o.jumped) { S.o.jumped = true; for (const p of players) if (p.idx === 4) p.act = { mode: M.JUMP, t: 0, dur: 0.95, jump: 0.75 }; }
        if (pt > 2.95 && !S.o.won) {
          S.o.won = true; const w = r() < 0.6 ? 0 : 1; S.arrow = 1 - w;
          const pg = players[w * 5];
          refs[0].dribble = true;
          flyBall([0, 3.6, 0], [pg.x, 1.3, pg.z], 0.55, 0.3, () => { give(pg); S.clockOn = true; possession(w, 'bring'); give(pg); });
        }
        break;
      }
      case 'inbound': case 'postMake': {
        // ball goes out under the basket the offence defends; their big man inbounds to the point guard
        const team = ph === 'postMake' ? S.o.team : S.off;
        if (ph === 'postMake' && pt < 0.05) { S.off = team; S.shot = 30; S.shotOn = true; for (const p of O()) p.spot = OFF_SPOTS[p.idx]; }
        const side = S.o.side;
        const s = dir(team), inb = players[team * 5 + (S.o.who ?? (side ? 2 : 4))], pg = players[team * 5];
        S.shotOn = false;
        const ix = side ? (S.o.x > 0 ? SL + 0.45 : -SL - 0.45) : 1.3, iz = side ? clamp(S.o.z ?? 0, -10, 10) : -s * (BL + 0.45);
        inb.tx = ix; inb.tz = iz; inb.face = [0, iz * 0.5];
        pg.tx = side ? ix * 0.55 : -1.6; pg.tz = side ? iz - s * 1.5 : -s * (BL - 4.2); pg.face = [inb.x, inb.z];
        for (const p of O()) if (p !== inb && p !== pg) { const sp = spot(team, p.spot); p.tx = side ? sp[0] : sp[0] * 0.6; p.tz = side ? sp[1] : sp[1] * 0.2; p.face = [inb.x, inb.z]; }
        defend(dt);
        // ball to the inbounder (picked up off the floor / handed by an official)
        if (!B.holder && !B.fly && (!B.loose || Math.hypot(B.loose.x - inb.x, B.loose.z - inb.z) < 2.5 || pt > 2.2)) {
          if (Math.hypot(inb.x - ix, inb.z - iz) < 0.8 || pt > 3) give(inb);
        }
        if (B.holder === inb) { inb.dribble = false; }
        if (B.holder === inb && pt > (side ? 2.4 : 1.6) && Math.hypot(inb.x - ix, inb.z - iz) < 0.6 && !S.o.passed) {
          S.o.passed = true;
          pass(inb, pg, { then: () => { inb.dribble = true; S.clockOn = S.clock > 0; possession(team, 'bring'); give(pg); } });
        }
        if (pt > 9 && !S.o.passed) { give(pg); S.clockOn = S.clock > 0; possession(team, 'bring'); }
        break;
      }
      case 'bring': {
        S.clockOn = S.clock > 0 && !S.periodOver;
        const h = B.holder;
        if (!h || h.team !== S.off) { if (!B.fly && !B.loose) give(O()[0]); break; }
        const s = dir(S.off);
        [h.tx, h.tz] = spot(S.off, [h.spot[0] * 0.3, 8.9]);
        h.face = [0, rimZ(S.off)];
        toSpots(); defend(dt);
        // a big man with the ball outlets to the point guard
        if (h.idx !== 0 && pt > 0.5 && !S.o.outlet && !B.fly) { S.o.outlet = true; pass(h, O()[0]); break; }
        // fast break: defence not back yet -> attack the rim
        if (pt < 3 && pt > 0.6 && !S.o.checked) {
          S.o.checked = true;
          const back = D().filter((p) => (p.z - h.z) * s > 2).length;
          if (back <= 1 && Math.abs(h.z - rimZ(S.off)) > 8 && r() < 0.3) { go('drive', { fast: true, p: h }); break; }
        }
        if ((h.z * s > BL - 9.6 && pt > 2.5) || pt > 7.5) { go('set'); S.setLen = 10 + r() * 10; S.passT = 0.8 + r() * 1.2; }
        break;
      }
      case 'set': {
        S.clockOn = S.clock > 0 && !S.periodOver;
        const h = B.holder;
        toSpots(); defend(dt);
        if (h && h.team === S.off) { h.tx = h.x + (spot(S.off, h.spot)[0] - h.x) * 0.5; h.tz = h.z + (spot(S.off, h.spot)[1] - h.z) * 0.5; h.face = [0, rimZ(S.off)]; }
        if (r() < dt * 0.7) { const p = pick(O()); if (p !== B.holder) p.spot = pick(ALT_SPOTS); }
        if (!h && !B.fly && !B.loose) { give(O()[0]); break; }
        if (!h || h.team !== S.off || B.fly) break;
        // reach-in foul / steal
        if (r() < dt * 0.012) { commonFoul(h); break; }
        if (pt > S.passT) {
          const shotClockLow = S.shot < 5;
          if (pt > S.setLen || shotClockLow || S.o.kick) { decide(h); break; }
          S.passT = pt + 1.3 + r() * 1.6;
          const mates = O().filter((p) => p !== h);
          const to = pick(mates);
          if (r() < 0.045) { // stolen
            const thief = mateOf(to);
            const a = hand(h, 1.15);
            emit('pass', { x: a[0], z: a[2], d: 3 });
            flyBall(a, [thief.x, 1.1, thief.z], 0.3, 0.1, () => { give(thief); emit('steal', { team: thief.team, x: thief.x, z: thief.z }); possession(thief.team, 'bring'); give(thief); go('drive', { fast: true, p: thief }); });
            break;
          }
          pass(h, to);
        }
        break;
      }
      case 'drive': {
        const h = S.o.p || B.holder;
        if (!h || B.holder !== h) { if (!B.fly) go('set'); break; }
        S.clockOn = S.clock > 0 && !S.periodOver;
        const rz = rimZ(h.team), s = dir(h.team);
        const side = S.o.side ?? (S.o.side = (h.x >= 0 ? 1 : -1) * (0.5 + r() * 0.6));
        h.tx = side; h.tz = rz - s * 1.25; h.vmax = S.o.fast ? 7.6 : 6.4; h.face = [0, rz];
        toSpots(); defend(dt);
        const dfd = mateOf(h); dfd.tx = h.x + (0 - h.x) * 0.2; dfd.tz = h.z + s * 0.9; dfd.def = false;
        if (S.o.fast) for (const p of D()) { p.tx = p.x * 0.5; p.tz = rz - s * 3; }
        if (Math.hypot(h.x - h.tx, h.z - h.tz) < 1.1 || pt > 4.5) {
          h.vmax = 7 - h.idx * 0.25;
          const big = h.idx >= 3, dunkP = S.o.fast ? (h.team === 0 ? 0.3 : 0.18) : big ? 0.08 : h.idx === 2 ? 0.04 : 0.01;
          const fouled = r() < 0.13, blocked = !fouled && r() < 0.07;
          const kind = r() < dunkP && !blocked ? 'dunk' : 'lay';
          shoot(h, kind, { fouled, blocked });
          if (fouled) S.action.fouledLater = true;
        }
        break;
      }
      case 'post': {
        const h = B.holder; toSpots(); defend(dt);
        if (!h) break;
        const rz = rimZ(h.team), s = dir(h.team);
        h.tx = h.x * 0.9; h.tz = rz - s * 2.0; h.face = [h.x * 2, rz - s * 6]; h.vmax = 1.2; h.dribble = true;
        if (pt > 2.2) { h.vmax = 6; shoot(h, r() < 0.08 ? 'dunk' : 'hook', { fouled: r() < 0.12 }); if (S.action?.fouled) S.action.fouledLater = true; }
        break;
      }
      case 'putback': {
        const p = S.o.p; defend(dt);
        if (pt > 0.25 && B.holder === p) shoot(p, distRim(p) < 1.8 && p.idx >= 3 && r() < 0.4 ? 'dunk' : 'putback', { fouled: r() < 0.12 });
        else if (pt > 2) go('set');
        break;
      }
      case 'shot': {
        const A = S.action; toSpots(); defend(dt);
        if (!A) break;
        const p = A.shooter;
        p.tx = p.x; p.tz = p.z;
        if (!A.released && p.act && p.act.t >= p.act.dur * p.act.rel) release();
        // crash the boards
        const rz = rimZ(p.team), s = dir(p.team);
        for (const q of players) { if (q === p) continue; if (q.idx >= 3) { q.tx = q.x * 0.6 + (q.team === p.team ? 1 : -1) * 0.4; q.tz = rz - s * (q.team === p.team ? 2.2 : 1.6); } }
        if (A.released && A.fouledLater && !A.foulCalled) { A.foulCalled = true; }
        if (pt > 4) { S.action = null; go('set'); }
        break;
      }
      case 'rebound': {
        defend(dt); toSpots();
        const w = S.o.who; w.tx = S.o.lx; w.tz = S.o.lz;
        for (const q of players) if (q !== w && q.idx >= 3) { q.tx = S.o.lx + (q.x - S.o.lx) * 0.6; q.tz = S.o.lz + (q.z - S.o.lz) * 0.6; }
        if (B.fly && B.fly.t > B.fly.dur - 0.38 && !S.o.jumped) { S.o.jumped = true; w.act = { mode: M.JUMP, t: 0, dur: 0.8, jump: 0.6 }; }
        if (pt > 3 && !B.fly && !B.holder && !B.loose) { looseBall(S.o.lx, S.o.lz, 0, 0); go('loose'); }
        break;
      }
      case 'loose': {
        // everyone near chases the ball; first to it secures it
        const L = B.loose;
        if (!L) { if (B.holder) { possession(B.holder.team, 'bring'); } else if (!B.fly) go('set'); break; }
        let best = null, bd = 1e9;
        for (const p of players) { const d = Math.hypot(p.x - L.x, p.z - L.z); if (d < bd) { bd = d; best = p; } }
        const byD = players.slice().sort((a, b) => Math.hypot(a.x - L.x, a.z - L.z) - Math.hypot(b.x - L.x, b.z - L.z));
        byD.slice(0, 3).forEach((p) => { p.tx = L.x; p.tz = L.z; p.face = [L.x, L.z]; });
        byD.slice(3).forEach((p) => { p.tx = p.x; p.tz = p.z; });
        if (bd < 0.75 && L.y < 1.2) {
          const team = best.team, was = S.off;
          give(best); emit('rebound', { team, off: team === was, x: L.x, z: L.z });
          if (S.o.air && team !== was) emit('airballChant', { team: was });
          if (team === was) { S.shot = Math.max(20, S.shot); afterOffReb(best); } else possession(team, 'bring');
          give(best);
        }
        // out of bounds -> other team's ball
        if (Math.abs(L.x) > SL + 0.3 || Math.abs(L.z) > BL + 0.3) {
          emit('whistle', { kind: 'out', x: L.x, z: L.z });
          const team = r() < 0.5 ? 0 : 1; B.loose = null;
          go('dead', { dur: 2.2, next: () => deadBall(() => { possession(team, 'inbound'); S.o.side = Math.abs(L.x) > SL; S.o.x = L.x; S.o.z = L.z; }) });
        }
        if (pt > 10) { give(best); possession(best.team, 'bring'); }
        break;
      }
      case 'dead': {
        for (const p of players) { p.tx = p.x; p.tz = p.z; p.def = false; }
        if (pt > (S.o.dur || 2)) S.o.next();
        break;
      }
      case 'foul': {
        // official runs in, signals, reports to the table; players drift
        S.clockOn = false; S.shotOn = false;
        const o = S.o;
        for (const p of players) { p.tx = p.x + (p.tx - p.x) * 0.2; p.tz = p.z + (p.tz - p.z) * 0.2; p.def = false; }
        const ref = refs[1];
        if (pt < 2.2) { ref.force = null; ref.act = ref.act || { mode: M.SIGNAL, t: 0, dur: 1.8, prm: 0 }; }
        else if (pt < 4) { ref.tx = SL + 0.8; ref.tz = 0; ref.face = [10, 0]; if (pt > 3.2 && !o.sig) { o.sig = true; ref.act = { mode: M.SIGNAL, t: 0, dur: 1.2, prm: 4 }; } }
        if (pt > 4.2) {
          const next = () => {
            if (o.shooter && o.n) { S.off = o.team; go('ft', { shooter: o.shooter, left: o.n, total: o.n, oneAndOne: !!o.oneAndOne, team: o.team }); }
            else { possession(o.team, 'inbound'); S.o.side = true; S.o.x = o.x ?? SL; S.o.z = o.z ?? 0; }
          };
          deadBall(next);
        }
        break;
      }
      case 'ft': {
        S.clockOn = false; S.shotOn = false;
        const o = S.o, sh = o.shooter, team = o.team, s = dir(team), rz = rimZ(team);
        if (o.next) { // after an attempt: next one, rebound, or inbound
          o.next = false;
          const made = o.made; o.left--;
          if (o.oneAndOne && !made && o.left === o.total - 1) o.left = 0;
          if (o.left > 0) { o.stage = 0; o.st = pt; }
          else if (made) { o.done = true; o.st = pt; }
        }
        if (o.done) { if (pt - o.st > 1.2) { o.done = false; afterMake(team); } break; }
        o.stage = o.stage ?? 0; o.st = o.st ?? 0;
        S.ftTeam = team;
        // line up
        sh.tx = 0; sh.tz = s * (BL - FT_D - 0.4) ; sh.face = [0, rz];
        const lane = [[2.25, 2.13], [-2.25, 2.13], [2.25, 3.05], [-2.25, 3.05], [-2.25, 3.96]];
        const Ot = players.filter((p) => p.team === team && p !== sh), Dt = players.filter((p) => p.team !== team);
        const put = (p, sp) => { [p.tx, p.tz] = spot(team, sp); p.face = [0, rz]; p.def = false; };
        put(Dt[3], lane[0]); put(Dt[4], lane[1]); put(Ot[2], lane[2]); put(Ot[3], lane[3]); put(Dt[2], lane[4]);
        put(Ot[0], [4.8, 8.8]); put(Ot[1], [-4.8, 8.8]); put(Dt[0], [3.2, 9.3]); put(Dt[1], [-3.2, 9.3]);
        refs[0].tx = 1.6 * s; refs[0].tz = s * (BL + 0.5); refs[0].face = [0, 0];
        refs[1].tx = -3.5; refs[1].tz = s * (BL - 8.5); refs[2].tx = SL + 0.6; refs[2].tz = s * (BL - 9);
        const ls = pt - o.st;
        if (o.stage === 0 && ls > 1.2 && Math.hypot(sh.x - sh.tx, sh.z - sh.tz) < 0.6) {
          o.stage = 1;
          emit('ftSetup', { team, n: o.total - o.left + 1, of: o.total });
          flyBall([refs[0].x, 1.0, refs[0].z], [sh.x, 1.1, sh.z], 0.75, 0, () => { give(sh); sh.dribble = false; }, { bounce: true });
        }
        if (o.stage === 1 && B.holder === sh) { o.stage = 2; o.st2 = pt; }
        if (o.stage === 2) {
          const k = pt - o.st2;
          // three dribbles at the line
          sh.dribble = k > 0.4 && k < 2.0;
          if (k > 2.7) { o.stage = 3; sh.dribble = true; shoot(sh, 'ft'); S.o = o; S.ph = 'ftShot'; }
        }
        break;
      }
      case 'ftShot': {
        const A = S.action;
        if (A && !A.released && A.shooter.act && A.shooter.act.t >= A.shooter.act.dur * A.shooter.act.rel) release();
        break;
      }
      case 'timeout': {
        timeoutShow(pt, S.o.dur);
        if (pt > S.o.dur - 2 && !S.o.horn) { S.o.horn = true; emit('buzzer', { kind: 'timeoutEnd' }); }
        if (pt > S.o.dur) { emit('timeoutEnd', {}); const a = S.o.after; S.timeoutKind = null; for (const p of players) p.force = null; a ? a() : possession(S.off, 'inbound'); }
        break;
      }
      case 'halftime': case 'final': case 'otbreak': {
        const fin = ph === 'final', dur = fin ? 50 : ph === 'otbreak' ? 30 : 64;
        const winner = S.home > S.away ? 0 : 1;
        if (ph !== 'otbreak' && pt > 3) timeoutShow(Math.min(pt, dur - 6), dur); else { benchSit(tm.t, dt); spiritIdle(tm.t, 1); }
        for (const p of players) {
          p.force = null;
          const tun = p.team === 0 ? [-11.6, -17.2] : [11.6, 17.2];
          if (fin && pt < 16 && p.team === winner) { p.tx = (p.idx - 2) * 0.9; p.tz = 0.5 * (p.idx % 2 ? 1 : -1); p.face = [0, 0]; if (pt > 1 && !p.act && r() < 0.03) p.act = { mode: M.JUMP, t: 0, dur: 0.8, jump: 0.5 }; p.force = M.CELEB; }
          else if (ph === 'otbreak') { const sz = p.team ? 1 : -1; p.tx = 8.6 + Math.cos(Math.PI + (p.idx - 2) * 0.55) * 1.4; p.tz = sz * 8.2 + Math.sin(Math.PI + (p.idx - 2) * 0.55) * 1.4; p.face = [8.6, sz * 8.2]; }
          else { p.tx = tun[0]; p.tz = tun[1]; p.face = null; if (Math.hypot(p.x - tun[0], p.z - tun[1]) < 0.8) p.out = true; }
          p.def = false;
        }
        if (fin && pt < 25) for (const a of bench[winner]) { a.force = M.CLAP; a.fprm = 1; a.tx = a.x; a.tz = a.z; }
        refs.forEach((a) => { a.tx = 11.5; a.tz = 17; if (Math.hypot(a.x - 11.5, a.z - 17) < 0.8) a.hidden = true; });
        if (pt > dur) {
          refs.forEach((a) => { a.hidden = false; });
          if (fin) newGame();
          else {
            for (const p of players) { p.out = false; }
            if (ph === 'halftime') { S.half = 2; S.fouls = [0, 0]; S.tos = [Math.min(4, S.tos[0] + 1), Math.min(4, S.tos[1] + 1)]; S.media = new Set(); }
            else { S.half++; }
            S.clock = ph === 'otbreak' ? 300 : 1200; S.periodOver = false;
            const team = S.arrow; S.arrow = 1 - team;
            emit('periodStart', { half: S.half });
            possession(team, 'inbound'); S.o.side = true; S.o.x = SL; S.o.z = 0;
          }
        }
        break;
      }
      case 'pregame': {
        for (const p of players) { p.out = false; const s = -dir(p.team); p.tx = (p.idx - 2) * 1.6; p.tz = s * (4 + (p.idx % 2) * 1.2); p.face = [0, 0]; }
        benchSit(tm.t, dt); spiritIdle(tm.t, 1);
        if (pt > 14) { emit('periodStart', { half: 1 }); go('tip', {}); }
        break;
      }
      default: break;
    }
    // stall watchdog: never let a possession hang
    S.stall += dt;
    if (S.stall > 45 && !['timeout', 'halftime', 'final', 'otbreak', 'pregame'].includes(S.ph)) { give(O()[0]); possession(S.off, 'bring'); }
  }
  function decide(h) {
    const team = h.team, d = distRim(h);
    if (h.idx === 4 && d < 3.5) { go('post'); return; }
    const x = r();
    // inside the arc with a shooter open on the perimeter: kick it out for a catch-and-shoot three
    if (!S.o.kick && d < ARC + 0.2 && x < 0.4 && S.shot > 6) {
      const out = O().filter((p) => p !== h && p.idx <= 2 && distRim(p) > ARC + 0.3);
      if (out.length) { const to = pick(out); pass(h, to, { then: () => { S.o.kick = true; S.passT = 0; } }); S.passT = 1e9; return; }
    }
    if (d > ARC + 0.2 && x < (S.o.kick ? 0.8 : team === 0 ? 0.55 : 0.5)) { shoot(h, 'three', { fouled: r() < 0.02 }); if (S.action?.fouled) S.action.fouledLater = true; return; }
    if (x < 0.55 && d > 3.5) {
      // post entry to the big man
      const c = players[team * 5 + 4];
      if (distRim(c) < 3.2 && r() < 0.4) { pass(h, c, { then: () => go('post') }); S.ph = 'set'; S.passT = 1e9; S.setLen = 1e9; return; }
    }
    if (x < 0.66) { go('drive', { p: h }); return; }
    if (d < ARC - 0.3) { shoot(h, 'mid', { fouled: r() < 0.04 }); if (S.action?.fouled) S.action.fouledLater = true; return; }
    // otherwise step in for a pull-up
    go('drive', { p: h });
  }
  function endPeriod() {
    S.periodOver = false; S.action = null; S.clockOn = false;
    if (S.half === 1) { emit('halftime', { home: S.home, away: S.away }); go('halftime'); }
    else if (S.home === S.away) { emit('overtime', {}); go('otbreak'); }
    else { emit('final', { home: S.home, away: S.away, win: S.home > S.away ? 0 : 1 }); go('final'); }
    B.holder = null; B.loose = null; B.fly = null; B.x = 0; B.y = 0.12; B.z = 0;
  }
  function newGame() {
    S.game++; S.half = 1; S.clock = 1200; S.home = 0; S.away = 0; S.fouls = [0, 0]; S.tos = [4, 4]; S.media = new Set(); S.mediaDue = false;
    S.run = [0, 0]; S.periodOver = false;
    for (const p of players) { p.out = false; const tun = p.team === 0 ? [-11.6, -17.2] : [11.6, 17.2]; p.x = tun[0]; p.z = tun[1]; }
    emit('newGame', {});
    go('pregame');
  }
  // the whistle blows as a fouled shot goes up; it is resolved in shotArrive (made -> and-one, missed -> 2/3 FTs)
  function shootingFoulCheck() {
    const A = S.action;
    if (A && A.fouled && A.released && !A.whistled && A.kind !== 'ft') { A.whistled = true; emit('whistle', { kind: 'foul', x: A.shooter.x, z: A.shooter.z }); }
  }
  // per-actor action timers, jump height and facing: simulation side (runs even when nothing is drawn)
  function tick(a, dt) {
    const sp = Math.hypot(a.vx, a.vz);
    let want = a.ry;
    if (a.face) want = Math.atan2(a.face[0] - a.x, a.face[1] - a.z);
    if (sp > 1.3) want = Math.atan2(a.vx, a.vz);
    a.ry = angTo(a.ry, want, dt * 8);
    a.y = 0;
    if (a.act) {
      const A = a.act; A.t += dt;
      const u = clamp(A.t / A.dur, 0, 1);
      if (A.jump) a.y = A.jump * Math.max(0, Math.sin(Math.PI * clamp((u - 0.12) / 0.76, 0, 1)));
      if (A.hang) a.y = 0.95 * (1 - u * u);
      A.u = u;
      if (A.t >= A.dur) { a.lastAct = A; a.act = null; }
    }
  }

  // ------------------------------------------------------------------------------------------------ ball update
  function updateBall(dt) {
    const f = B.fly;
    if (f) {
      f.t += dt; const u = Math.min(1, f.t / f.dur);
      if (f.bounce) {
        // bounce pass: down to the floor at 55 %, then up to the receiver
        const k = 0.55;
        if (u < k) { const v = u / k; B.x = f.from[0] + (f.to[0] - f.from[0]) * u; B.z = f.from[2] + (f.to[2] - f.from[2]) * u; B.y = f.from[1] + (0.12 - f.from[1]) * v; }
        else { if (!f.bounced) { f.bounced = true; emit('bounce', { x: B.x, z: B.z, v: 0.8 }); } const v = (u - k) / (1 - k); B.x = f.from[0] + (f.to[0] - f.from[0]) * u; B.z = f.from[2] + (f.to[2] - f.from[2]) * u; B.y = 0.12 + (f.to[1] - 0.12) * v + Math.sin(v * Math.PI) * 0.2; }
      } else {
        B.x = f.from[0] + (f.to[0] - f.from[0]) * u; B.z = f.from[2] + (f.to[2] - f.from[2]) * u;
        B.y = f.from[1] + (f.to[1] - f.from[1]) * u + 4 * f.apex * u * (1 - u);
      }
      ball.rotation.x += dt * f.spin;
      if (u >= 1) { B.fly = null; f.end && f.end(); }
    } else if (B.loose) {
      const L = B.loose; L.t += dt;
      L.vy -= 9.8 * dt; L.y += L.vy * dt;
      if (L.y < 0.12) { L.y = 0.12; if (Math.abs(L.vy) > 0.6) { emit('bounce', { x: L.x, z: L.z, v: Math.min(1, Math.abs(L.vy) / 4) }); L.vy = -L.vy * 0.62; } else L.vy = 0; }
      L.vx *= Math.exp(-dt * 0.7); L.vz *= Math.exp(-dt * 0.7);
      L.x += L.vx * dt; L.z += L.vz * dt;
      B.x = L.x; B.y = L.y; B.z = L.z; ball.rotation.x += dt * Math.hypot(L.vx, L.vz) * 6;
      // a made basket's ball rolls toward the inbounder
      if (L.team === -2 && L.t > 2.5) B.loose = null;
    } else if (B.holder) {
      const h = B.holder;
      const drib = h.dribble !== false && !h.act && h.force === null && (h.team !== undefined) && S.ph !== 'ftShot';
      if (drib) {
        const sp = Math.hypot(h.vx, h.vz), prev = B.drib;
        B.drib = (B.drib + dt * (1.7 + sp * 0.16)) % 1;
        if (prev < 0.5 && B.drib >= 0.5) emit('bounce', { x: B.x, z: B.z, v: 0.55 + sp * 0.06 });
        const [hx, , hz] = hand(h);
        B.x = hx; B.z = hz; B.y = 0.12 + (0.82 * h.h - 0.12) * Math.abs(Math.cos(Math.PI * B.drib));
        ball.rotation.x += dt * 6;
      } else {
        const a = h.act && (h.act.mode === M.SHOOT || h.act.mode === M.JUMP) ? overHead(h) : hand(h, 1.12);
        if (!h.act && h.team !== undefined) { const c = Math.sin(h.ry), s = Math.cos(h.ry); a[0] = h.x + c * 0.32; a[2] = h.z + s * 0.32; a[1] = h.y + 1.12 * h.h; }
        B.x = a[0]; B.y = a[1]; B.z = a[2];
      }
    }
    ball.position.set(B.x, B.y, B.z);
  }

  // ------------------------------------------------------------------------------------------------ public update
  let acc = 0;
  function update(dt, visual = true) {
    dt = Math.min(dt, 0.05);
    acc += dt;
    // fixed-ish sub-steps keep the steering stable at low frame rates
    const n = Math.min(3, Math.max(1, Math.round(dt / 0.02)));
    for (let k = 0; k < n; k++) {
      const h = dt / n;
      step(h);
      shootingFoulCheck();
      for (const a of actors) { steer(a, h); tick(a, h); }
      updateBall(h);
    }
    if (!visual) return;
    for (const a of actors) animate(a, dt);
    FP.commit();
  }
  startState();
  function startState() {
    // first entry: second half, Purdue up 8, under-12 TV timeout coming up
    const s = dir(0);
    players.forEach((p) => { const sp = p.team === 0 ? spot(0, OFF_SPOTS[p.idx]) : spot(0, OFF_SPOTS[p.idx]); p.x = sp[0] * 0.8 + (p.team ? 0.8 : 0); p.z = sp[1] - s * (8 + (p.team ? -1.2 : 0)); });
    for (const a of [...bench[0], ...bench[1], ...staff[0], ...staff[1]]) { a.x = a.seat[0]; a.z = a.seat[1]; }
    coach.forEach((c, t) => { c.x = 8.4; c.z = (t ? 1 : -1) * 5; });
    cheer.forEach((a) => { a.x = a.home[0]; a.z = a.home[1]; });
    gg.x = gg.home[0]; gg.z = gg.home[1]; pete.x = pete.home[0]; pete.z = pete.home[1];
    refs.forEach((a, i) => { a.x = [3, -SL - 0.6, SL + 0.6][i]; a.z = [BL, -2, 2][i]; });
    for (const a of actors) { a.tx = a.x; a.tz = a.z; }
    possession(0, 'bring'); give(players[0]);
  }

  const fmt = (t) => {
    if (t < 60) return `${Math.floor(t)}.${Math.floor((t % 1) * 10)}`;
    const m = Math.floor(t / 60), sec = Math.floor(t % 60); return `${m}:${String(sec).padStart(2, '0')}`;
  };
  return {
    S, B, update, ball, players, refs, cheer, actors, floor: FP,
    clockText: () => fmt(S.clock),
    shotText: () => (S.shotOn && S.shot < S.clock && !['timeout', 'halftime', 'final', 'otbreak', 'pregame', 'ft', 'ftShot', 'foul', 'dead'].includes(S.ph) ? String(Math.max(0, Math.ceil(S.shot))) : ''),
    periodText: () => (S.ph === 'final' ? 'FINAL' : S.ph === 'halftime' ? 'HALF' : S.ph === 'pregame' ? 'PRE' : S.half === 1 ? '1ST' : S.half === 2 ? '2ND' : 'OT'),
    inPlay: () => ['bring', 'set', 'drive', 'post', 'shot', 'rebound', 'loose', 'putback'].includes(S.ph),
  };
}
