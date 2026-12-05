// Mackey Arena interior: a live game (Purdue in home whites vs Indiana in crimson) on Keady Court. Ten players run
// half-court sets, pass, shoot, rebound and run the floor; three officials follow the play; the ball is a mesh.
// Players are Kit walkers with zero-length paths (the Kit leaves them alone); this module drives their positions,
// facing and pose (stand / walk / run cadence) every frame.
import * as THREE from 'three';

const BL = 14.325, RIM_D = 1.6, RIM_Y = 3.05;
const SPOTS = { // [lateral x, distance from baseline]
  base: [[0, 8.3], [-5.7, 5.4], [5.7, 5.4], [-2.3, 2.6], [1.8, 1.6]],
  alt: [[-6.4, 0.7], [6.4, 0.7], [-1.9, 5.7], [1.9, 5.7], [-3.2, 7.6], [3.2, 7.6], [-2.7, 0.9], [2.7, 0.9], [0, 4.4], [-4.4, 2.6], [4.4, 2.6]],
};

// the campus person shader picks trouser colour from fract(key * 7.13); find a key in the wanted band
function pantsKey(r, [a, b]) { for (let i = 0; i < 200; i++) { const k = r(); const f = (k * 7.13) % 1; if (f >= a && f < b) return k; } return 0.1; }

export function createGame(K, { onEvent } = {}) {
  let seed = 4321; const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const players = [], refs = [];
  const TOP = ['#f4f4f2', '#a3121d'];
  for (let team = 0; team < 2; team++) for (let i = 0; i < 5; i++) {
    const z = team ? -3 - i : 3 + i, x = (i - 2) * 2.2;
    K.walker([[x, z], [x, z]], { pingpong: true, speed: 2.6, top: TOP[team], h: [1.08, 1.11, 1.13, 1.16, 1.19][i], bits: r() < 0.5 ? 2 : 0 });
    const person = K.people[K.people.length - 1];
    person.g = 0.95;
    person.bits = 8 | 16 | (r() < 0.5 ? 2 : 0);                       // shorts + jersey (tee)
    person.key = pantsKey(r, team ? [0.5, 0.68] : [0.8, 0.9]);       // dark shorts for IU, light for Purdue whites
    players.push({ team, idx: i, x, z, vx: 0, vz: 0, tx: x, tz: z, person, spot: SPOTS.base[i], mode: -1 });
  }
  for (let i = 0; i < 3; i++) {
    K.walker([[0, 0], [0, 0]], { pingpong: true, speed: 1.6, top: '#2b2b2d', h: 1.0, bits: 0 });
    const person = K.people[K.people.length - 1];
    person.bits = 16; person.key = pantsKey(r, [0.5, 0.68]);      // officials: black trousers
    refs.push({ x: [8.3, -8.3, 3][i], z: [-6, 0, 15][i], vx: 0, vz: 0, tx: 0, tz: 0, person, mode: -1 });
  }
  // ball
  const ballMat = new THREE.MeshStandardMaterial({ color: '#c65a1e', roughness: 0.65 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), ballMat);
  ball.name = 'basketball'; K.extra.push(ball);

  const S = {
    off: 0, phase: 'bring', timer: 0, setLen: 8, passT: 2, holder: 0, home: 64, away: 57,
    clock: 8 * 60 + 42, shot: 30, flight: null, t: 0, players,
  };
  const rimZ = (team) => (team === 0 ? 1 : -1) * (BL - RIM_D);   // Purdue attacks the south (+z) basket
  const sgn = (team) => (team === 0 ? 1 : -1);
  const spotXZ = (team, sp) => [sp[0] * sgn(team), sgn(team) * (BL - sp[1])];
  const offense = () => players.filter((p) => p.team === S.off);
  const holderP = () => players[S.holder];

  function startPossession(team, inbound) {
    S.off = team; S.phase = 'bring'; S.timer = 0; S.shot = 30;
    const O = offense();
    O.forEach((p, i) => { p.spot = SPOTS.base[i]; });
    S.holder = players.indexOf(O[0]);
    if (inbound) { const h = holderP(); h.x = 1.5 * sgn(team); h.z = -sgn(team) * (BL - 1); }
    S.flight = null;
  }
  startPossession(0, false);

  function pass(to) {
    const a = holderP(), b = players[to];
    S.flight = { kind: 'pass', t: 0, dur: 0.42 + Math.hypot(a.x - b.x, a.z - b.z) * 0.02, from: [a.x, 1.25, a.z], to: b, apex: 0.4 };
    S.holder = -1;
  }
  function shoot() {
    const a = holderP(), rz = rimZ(S.off);
    const d = Math.hypot(a.x, a.z - rz);
    const made = r() < (S.off === 0 ? 0.56 : 0.47);
    S.flight = { kind: 'shot', t: 0, dur: 0.75 + d * 0.06, from: [a.x, 2.45, a.z], to3: [0, RIM_Y + 0.12, rz], apex: 1.6 + d * 0.12, made, pts: d > 6.75 ? 3 : 2, shooter: S.holder };
    S.holder = -1; S.phase = 'shot';
  }

  const bpos = new THREE.Vector3();
  function updateBall(dt) {
    const f = S.flight;
    if (f) {
      f.t += dt; const u = Math.min(1, f.t / f.dur);
      if (f.kind === 'pass') {
        const tx = f.to.x, tz = f.to.z;
        bpos.set(f.from[0] + (tx - f.from[0]) * u, f.from[1] + (1.2 - f.from[1]) * u + Math.sin(u * Math.PI) * f.apex, f.from[2] + (tz - f.from[2]) * u);
        if (u >= 1) { S.holder = players.indexOf(f.to); S.flight = null; }
      } else if (f.kind === 'shot') {
        bpos.set(f.from[0] + (f.to3[0] - f.from[0]) * u, f.from[1] + (f.to3[1] - f.from[1]) * u + Math.sin(u * Math.PI) * f.apex, f.from[2] + (f.to3[2] - f.from[2]) * u);
        if (u >= 1) {
          const rz = f.to3[2];
          if (f.made) {
            if (S.off === 0) S.home += f.pts; else S.away += f.pts;
            onEvent && onEvent('score', S.off, f.pts);
            S.flight = { kind: 'drop', t: 0, dur: 0.9, from: [0, RIM_Y, rz] };
          } else {
            const a = r() * Math.PI * 2, d = 1.5 + r() * 2.5;
            const lx = Math.cos(a) * d, lz = rz - sgn(S.off) * Math.abs(Math.sin(a) * d);
            S.flight = { kind: 'miss', t: 0, dur: 0.75, from: [f.to3[0], RIM_Y + 0.1, rz], to3: [lx, 1.6, lz], apex: 1.2 };
            onEvent && onEvent('miss', S.off, 0);
          }
        }
      } else if (f.kind === 'drop') {
        const tt = f.t;
        const y = tt < 0.35 ? RIM_Y - tt * 6 : 0.12 + Math.abs(Math.sin((tt - 0.35) * 7)) * 0.6 * Math.max(0, 1 - (tt - 0.35) * 1.6);
        bpos.set(0, Math.max(0.12, y), f.from[2]);
        if (f.t >= f.dur) startPossession(1 - S.off, true);
      } else if (f.kind === 'miss') {
        bpos.set(f.from[0] + (f.to3[0] - f.from[0]) * u, f.from[1] + (f.to3[1] - f.from[1]) * u + Math.sin(u * Math.PI) * f.apex, f.from[2] + (f.to3[2] - f.from[2]) * u);
        if (u >= 1) {
          // nearest player wins the rebound (defence favoured)
          let best = null, bd = 1e9;
          for (const p of players) { const d = Math.hypot(p.x - f.to3[0], p.z - f.to3[2]) * (p.team === S.off ? 1.6 : 1); if (d < bd) { bd = d; best = p; } }
          if (best.team === S.off) { S.holder = players.indexOf(best); S.flight = null; S.phase = 'set'; S.timer = 0; S.setLen = 3 + r() * 5; S.shot = 30; }
          else { startPossession(best.team, false); S.holder = players.indexOf(best); }
        }
      }
    } else if (S.holder >= 0) {
      const h = holderP(), dribble = S.phase === 'bring' || Math.hypot(h.vx, h.vz) > 0.6 || Math.sin(S.t * 0.9 + S.holder) > -0.2;
      const fx = Math.sin(h.person.ry), fz = Math.cos(h.person.ry);
      const side = 0.32;
      bpos.set(h.x + fx * 0.35 + fz * side, dribble ? 0.13 + Math.abs(Math.sin(S.t * 7.5)) * 0.85 : 1.15, h.z + fz * 0.35 - fx * side);
    }
    ball.position.copy(bpos);
  }

  const steer = (p, maxV, dt, accel = 5) => {
    const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
    const want = Math.min(maxV, d * 2.2);
    const wx = d > 1e-3 ? (dx / d) * want : 0, wz = d > 1e-3 ? (dz / d) * want : 0;
    const k = Math.min(1, dt * accel);
    p.vx += (wx - p.vx) * k; p.vz += (wz - p.vz) * k;
    p.x += p.vx * dt; p.z += p.vz * dt;
    p.x = Math.max(-8.6, Math.min(8.6, p.x)); p.z = Math.max(-15.4, Math.min(15.4, p.z));
  };
  const face = (p, lx, lz, dt) => {
    const sp = Math.hypot(p.vx, p.vz);
    const want = sp > 1.2 ? Math.atan2(p.vx, p.vz) : Math.atan2(lx - p.x, lz - p.z);
    let d = want - p.person.ry; d = Math.atan2(Math.sin(d), Math.cos(d));
    p.person.ry += d * Math.min(1, dt * 7);
  };

  let iAux = null, iPal = null;
  const setPose = (p) => {
    const sp = Math.hypot(p.vx, p.vz);
    const mode = sp < 0.45 ? 0 : sp < 2.6 ? 1 : 2;
    if (mode === p.mode) return false;
    p.mode = mode;
    p.person.pose = mode === 0 ? 3 : 0;
    p.person.freq = mode === 2 ? (Math.PI * 2 * 3.4) / (1.45 * p.person.h) : (Math.PI * 2 * 1.5) / (1.45 * p.person.h);
    return true;
  };

  function update(dt) {
    dt = Math.min(dt, 0.05);
    S.t += dt; S.timer += dt;
    S.clock -= dt; if (S.clock <= 0) S.clock = 20 * 60;
    S.shot = Math.max(0, S.shot - dt);
    const O = offense(), D = players.filter((p) => p.team !== S.off);
    const rz = rimZ(S.off), s = sgn(S.off);
    // phase logic
    if (S.phase === 'bring') {
      O.forEach((p) => { [p.tx, p.tz] = spotXZ(S.off, p.spot); });
      const h = holderP();
      if (h && s * h.z > 2 && S.timer > 3.5) { S.phase = 'set'; S.timer = 0; S.setLen = 6 + r() * 8; S.passT = 1 + r() * 1.5; }
    } else if (S.phase === 'set') {
      if (S.timer > S.passT && S.holder >= 0 && !S.flight) {
        S.passT = S.timer + 1.4 + r() * 2.0;
        const mates = O.filter((p) => players.indexOf(p) !== S.holder);
        pass(players.indexOf(mates[Math.floor(r() * mates.length)]));
      }
      if (r() < dt * 0.6) { // off-ball movement: someone cuts / relocates
        const p = O[Math.floor(r() * 5)];
        if (players.indexOf(p) !== S.holder) p.spot = SPOTS.alt[Math.floor(r() * SPOTS.alt.length)];
      }
      O.forEach((p) => { [p.tx, p.tz] = spotXZ(S.off, p.spot); });
      if ((S.timer > S.setLen || S.shot < 3) && S.holder >= 0 && !S.flight) shoot();
    } else if (S.phase === 'shot') {
      O.forEach((p, i) => { if (i >= 3) { p.tx = (i === 3 ? -1.4 : 1.4); p.tz = rz - s * 1.6; } });
    }
    // defence: between man and rim
    D.forEach((p, i) => {
      const m = O[i]; const dx = 0 - m.x, dz = rz - m.z, d = Math.hypot(dx, dz) || 1;
      const gap = players.indexOf(m) === S.holder ? 1.0 : 1.7;
      p.tx = m.x + (dx / d) * Math.min(gap, d * 0.5); p.tz = m.z + (dz / d) * Math.min(gap, d * 0.5);
      if (S.phase === 'shot') { p.tx = m.x * 0.6; p.tz = rz - s * 2.2 + (i - 2) * 0.3; }
    });
    const fast = S.phase === 'bring' ? 6.3 : 4.2;
    for (const p of players) steer(p, p.team === S.off && players.indexOf(p) === S.holder && S.phase === 'bring' ? 4.8 : fast, dt);
    updateBall(dt);
    for (const p of players) face(p, ball.position.x, ball.position.z, dt);
    // officials: lead on the baseline, trail and centre on the sidelines
    const bz = ball.position.z;
    refs[0].tx = 8.25; refs[0].tz = Math.max(-11, Math.min(11, bz - s * 4));
    refs[1].tx = -8.25; refs[1].tz = Math.max(-12, Math.min(12, bz));
    refs[2].tx = -s * 3.5; refs[2].tz = s * (BL + 0.7);
    for (const p of refs) { steer(p, 4.5, dt, 3); face(p, ball.position.x, ball.position.z, dt); }
    // write people
    for (const p of players.concat(refs)) { p.person.x = p.x; p.person.z = p.z; }
    if (K.peopleMesh) {
      let ch = false;
      for (const p of players.concat(refs)) ch = setPose(p) || ch;
      if (ch) K.touchPeople();
      K._writePeople(false);
    }
  }
  const fmt = (t) => { const m = Math.floor(t / 60), sec = Math.floor(t % 60); return `${m}:${String(sec).padStart(2, '0')}`; };
  return { S, update, clockText: () => fmt(S.clock), ball, players, refs };
}
