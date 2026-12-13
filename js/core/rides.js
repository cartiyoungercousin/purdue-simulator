// Personal rides: a Purdue city bike (gadget 6) and a shared electric scooter (gadget 7), plus skateboard sound FX.
// Models are procedural (black & old gold), parented to the character root (feet at y=0, facing +z, left = +x).
// The player owns the physics (player.js RIDE table); these objects animate the model, pose the rider through
// character.ride (IK targets, see character.js) and run their own small WebAudio graphs via ctx.audio.
//
//   createRides(ctx) -> {
//     bike:    { group, update(dt, env, player, active), bell() }
//     scooter: { group, update(dt, env, player, active), beep() }
//     skate:   { update(dt, player, active), pop(), push(), clack(strength) }   (sounds only)
//   }
// player.ride (written by player.js): { throttle 0..1, boost 0..1 (smoothed), kick 0..1 phase (scooter / board push),
//   yawRate, lean, grind 0..1 }
// Updates do not allocate.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const GOLD = 0xcfb991, RUSH = 0xdaaa00, INK = 0x141416;
const AH = 0.085, BF = 0.12;          // character ankle height / ball-of-foot forward (character.js)
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ geometry helpers (build time only)
const _up = new THREE.Vector3(0, 1, 0);
function paint(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function merge(list) {
  const geos = list.map((g0) => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.color) paint(g, 0xffffff);
    return g;
  });
  const m = mergeGeometries(geos, false);
  m.computeBoundingSphere();
  return m;
}
function tube(a, b, r0, r1 = r0, seg = 8) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()));
  return g.translate(a.x, a.y, a.z);
}
function curve(points, r, seg = 24, rs = 8) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), seg, r, rs, false);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// wheel with axle along x: tyre, rim, spokes (or a solid hub), coloured by vertex
function wheelGeo(R, tyreR, { spokes = 18, hubR = 0.025, rimCol = 0x1b1b1d, tyreCol = 0x121212, hubCol = 0xbfc3c8, wall = null, disc = false } = {}, hi = true) {
  const parts = [];
  const rs = hi ? 36 : 22;
  parts.push(paint(new THREE.TorusGeometry(R - tyreR, tyreR, hi ? 8 : 6, rs), tyreCol));
  if (wall) parts.push(paint(new THREE.TorusGeometry(R - tyreR * 1.9, tyreR * 0.45, 4, rs), wall)); // gum / tan sidewall stripe
  parts.push(paint(new THREE.TorusGeometry(R - tyreR * 2.2, tyreR * 0.42, 5, rs), rimCol));
  if (disc) {
    parts.push(paint(new THREE.CylinderGeometry(R - tyreR * 2.2, R - tyreR * 2.2, 0.05, rs, 1).rotateX(Math.PI / 2), rimCol));
    for (let k = 0; k < 5; k++) { // spoke-shaped recesses so spin reads
      const a = (k / 5) * TAU;
      parts.push(paint(new THREE.BoxGeometry(0.03, R * 0.5, 0.058).translate(0, R * 0.36, 0).rotateZ(a), hubCol));
    }
    parts.push(paint(new THREE.CylinderGeometry(hubR, hubR, 0.07, 12).rotateX(Math.PI / 2), hubCol));
  } else {
    const rimIn = R - tyreR * 2.3;
    for (let k = 0; k < spokes; k++) {
      const a = (k / spokes) * TAU, s = k % 2 ? 1 : -1;
      const p0 = V(Math.cos(a + s * 0.25) * hubR, Math.sin(a + s * 0.25) * hubR, s * 0.022), p1 = V(Math.cos(a) * rimIn, Math.sin(a) * rimIn, 0);
      const g = tube(p0, p1, 0.0016, 0.0016, 3);
      parts.push(paint(g, 0xd6d9dd));
    }
    parts.push(paint(new THREE.CylinderGeometry(hubR, hubR, 0.09, 10).rotateX(Math.PI / 2), hubCol));
  }
  const m = merge(parts);
  m.rotateY(Math.PI / 2); // torus axis z -> x
  return m;
}

function makeMats(ctx) {
  const env = 1;
  return {
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.35, envMapIntensity: env }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.95 }),
    rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff1cf, emissiveIntensity: 0.4, roughness: 0.2 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x5a0a08, emissive: 0xff2010, emissiveIntensity: 0.3, roughness: 0.3 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x0b1015, emissive: 0x9fd8ff, emissiveIntensity: 0.6, roughness: 0.15 }),
  };
}
function mesh(geo, mat, cast = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; return m; }

// additive headlight beam cone (no real light), pointing along local +z
function beamMesh(len = 7, r = 1.4) {
  const g = new THREE.ConeGeometry(r, len, 14, 1, true).rotateX(-Math.PI / 2).translate(0, 0, len / 2).rotateX(0.12);
  const U = { uI: { value: 0 }, uLen: { value: len } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    vertexShader: `uniform float uLen; varying float vT; varying float vF;
      void main(){ vT = clamp(length(position) / uLen, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uI; varying float vT; varying float vF;
      void main(){ float a = uI * pow(1.0 - vT, 2.0) * vF * vF * 0.22;
        gl_FragColor = vec4(vec3(1.0, 0.95, 0.82) * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false; m.visible = false; m.renderOrder = 4;
  return { mesh: m, U };
}

// ------------------------------------------------------------------ shared sound graph (lazy, allocation-free per frame)
function makeSound(ctx, build) {
  const s = { on: false };
  s.ensure = () => {
    const A = ctx.audio; if (s.on || !A?.ac) return s.on;
    try { build(A, A.ac, s); s.on = true; } catch (e) { console.warn('[rides] sound', e); s.on = false; s.ensure = () => false; }
    return s.on;
  };
  return s;
}
let NOISE = null;
function noiseBuf(ac) {
  if (NOISE && NOISE.sampleRate === ac.sampleRate) return NOISE;
  NOISE = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = NOISE.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return NOISE;
}
function noiseSrc(ac, type, f, q) {
  const src = ac.createBufferSource(); src.buffer = noiseBuf(ac); src.loop = true;
  const flt = ac.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
  src.connect(flt); src.start(0, Math.random() * 1.5);
  return { src, flt };
}

// ================================================================== BIKE
// Purdue-style city bike: step-through black frame with gold pinstripes, gold fenders & chain guard, swept-back bars,
// front wire basket with a lamp, rear rack, comfort saddle, tan-wall tyres, kickstand. 700c wheels, ~1.05 m wheelbase.
const BK = {
  R: 0.34, rearZ: -0.52, frontZ: 0.53, BB: V(0, 0.29, -0.09), crank: 0.17,
  seat: V(0, 0.905, -0.3), headLo: V(0, 0.62, 0.41), headHi: V(0, 0.88, 0.37),
  grip: V(0.265, 1.005, 0.24),
};
function buildBike(ctx, M, hi) {
  const group = new THREE.Group(); group.name = 'ride-bike'; group.visible = false;
  const { R, rearZ, frontZ, BB } = BK;
  const paintP = [], metalP = [], rubberP = [];
  const pin = 0.0045;
  // --- frame (step-through): twin curved down tubes, seat tube, stays
  const HL = BK.headLo, HH = BK.headHi, ST = V(0, 0.8, -0.235);
  paintP.push(paint(curve([V(0, 0.8, 0.395), V(0, 0.6, 0.3), V(0, 0.36, 0.08), BB.clone().add(V(0, 0.02, 0.02))], 0.024, hi ? 28 : 16), INK));
  paintP.push(paint(curve([V(0, 0.66, 0.4), V(0, 0.48, 0.3), V(0, 0.31, 0.14), V(0, 0.29, -0.03)], 0.017, hi ? 24 : 14), INK));
  paintP.push(paint(tube(BB, ST, 0.019, 0.017), INK));
  paintP.push(paint(tube(HL, HH, 0.026, 0.026, 12), INK));                                             // head tube
  for (const s of [-1, 1]) {
    paintP.push(paint(tube(BB.clone().add(V(s * 0.03, 0, 0)), V(s * 0.06, R, rearZ), 0.011, 0.009), INK)); // chain stays
    paintP.push(paint(tube(V(s * 0.012, 0.78, -0.25), V(s * 0.06, R + 0.01, rearZ + 0.01), 0.01, 0.008), INK)); // seat stays
  }
  // gold pinstripes + head badge
  for (const s of [-1, 1]) paintP.push(paint(curve([V(s * 0.021, 0.8, 0.392), V(s * 0.021, 0.6, 0.297), V(s * 0.021, 0.36, 0.077), V(s * 0.019, 0.31, -0.06)], pin, hi ? 28 : 16, 4), GOLD));
  paintP.push(paint(new RoundedBoxGeometry(0.03, 0.085, 0.012, 1, 0.004).rotateX(-0.15).translate(0, 0.755, 0.416), GOLD));
  // gold fenders (partial tori over each wheel) + chain guard
  // torus angle theta lands at (0, sin, -cos) after rotateY: 0 = behind the axle, PI/2 = on top, PI = in front
  const fender = (z, a0, a1) => { const g = new THREE.TorusGeometry(R + 0.03, 0.026, 4, hi ? 28 : 16, a1 - a0); g.rotateZ(a0); g.scale(1, 1, 1.15); g.rotateY(Math.PI / 2); return g.translate(0, R, z); };
  paintP.push(paint(fender(rearZ, -Math.PI * 0.06, Math.PI * 0.6), GOLD));
  paintP.push(paint(fender(frontZ, Math.PI * 0.4, Math.PI * 1.02), GOLD));
  paintP.push(paint(new RoundedBoxGeometry(0.012, 0.075, 0.5, 1, 0.005).translate(-0.075, 0.33, (BB.z + rearZ) / 2 - 0.02).rotateX(0), GOLD));
  // rear rack (black) + red reflector
  metalP.push(paint(new RoundedBoxGeometry(0.13, 0.012, 0.34, 1, 0.005).translate(0, 0.745, -0.56), INK));
  for (const s of [-1, 1]) metalP.push(paint(tube(V(s * 0.06, 0.745, -0.7), V(s * 0.06, R, rearZ), 0.005), INK), paint(tube(V(s * 0.05, 0.745, -0.42), V(s * 0.012, 0.79, -0.26), 0.004), INK));
  // seatpost + saddle (black leather with gold rail) + springs
  metalP.push(paint(tube(ST, V(0, 0.88, -0.27), 0.0135), 0xc4c8ce));
  rubberP.push(paint(new RoundedBoxGeometry(0.19, 0.055, 0.25, 2, 0.024).translate(0, BK.seat.y - 0.012, BK.seat.z), 0x231a14));
  rubberP.push(paint(new RoundedBoxGeometry(0.09, 0.04, 0.12, 1, 0.015).translate(0, BK.seat.y - 0.005, BK.seat.z + 0.15), 0x231a14));
  for (const s of [-1, 1]) metalP.push(paint(new THREE.TorusGeometry(0.014, 0.004, 4, 10).rotateY(Math.PI / 2).scale(1, 1.6, 1).translate(s * 0.05, BK.seat.y - 0.06, BK.seat.z - 0.08), 0xc4c8ce));
  // drivetrain: gold chainring (right side = -x), chain loop
  metalP.push(paint(new THREE.TorusGeometry(0.095, 0.007, 4, hi ? 24 : 14).rotateY(Math.PI / 2).translate(-0.062, BB.y, BB.z), RUSH));
  metalP.push(paint(new THREE.CylinderGeometry(0.04, 0.04, 0.01, 12).rotateZ(Math.PI / 2).translate(-0.062, R, rearZ), 0x8a8d92));
  for (const y of [0.095, -0.095]) metalP.push(paint(tube(V(-0.062, BB.y + y, BB.z), V(-0.062, R + y * 0.42, rearZ), 0.0035), 0x3b3c40));
  // kickstand (left side, folded up)
  metalP.push(paint(tube(V(0.04, BB.y - 0.01, BB.z - 0.06), V(0.07, 0.17, BB.z - 0.32), 0.007), 0x2b2c30));
  const frame = new THREE.Group();
  frame.add(mesh(merge(paintP), M.paint), mesh(merge(metalP), M.metal), mesh(merge(rubberP), M.rubber));
  const tl = mesh(new RoundedBoxGeometry(0.06, 0.03, 0.012, 1, 0.004).translate(0, 0.725, -0.735), M.tail, false); frame.add(tl);
  group.add(frame);

  // --- steering assembly (pivots on the head tube axis): fork, front wheel, stem, bars, basket, lamp, bell
  const steer = new THREE.Group(); steer.position.copy(HL); group.add(steer);
  const axis = new THREE.Vector3().subVectors(HH, HL).normalize();
  const sp = [], sm = [], sr = [];
  const L = (v) => v.clone().sub(HL); // to steer-local
  for (const s of [-1, 1]) sp.push(paint(curve([L(V(s * 0.03, 0.62, 0.41)), L(V(s * 0.045, 0.5, 0.45)), L(V(s * 0.05, R, frontZ))], 0.012, 10, 6), INK));
  sp.push(paint(tube(L(V(-0.035, 0.62, 0.41)), L(V(0.035, 0.62, 0.41)), 0.02), INK));
  sm.push(paint(tube(L(HH), L(V(0, 0.985, 0.35)), 0.013), 0xc4c8ce));                               // steerer / quill
  sm.push(paint(tube(L(V(0, 0.98, 0.35)), L(V(0, 0.99, 0.39)), 0.012), 0xc4c8ce));                  // stem
  // swept-back city bar
  const bar = [V(-0.29, 1.0, 0.22), V(-0.24, 1.0, 0.31), V(-0.12, 0.995, 0.385), V(0, 0.99, 0.39), V(0.12, 0.995, 0.385), V(0.24, 1.0, 0.31), V(0.29, 1.0, 0.22)];
  sm.push(paint(curve(bar.map(L), 0.011, hi ? 30 : 16, 6), 0xc4c8ce));
  for (const s of [-1, 1]) {
    sr.push(paint(curve([V(s * 0.215, 1.0, 0.315), V(s * 0.255, 1.003, 0.268), V(s * 0.285, 1.004, 0.215)].map(L), 0.017, 8, 8), 0x1a1614)); // grips
    sm.push(paint(tube(L(V(s * 0.19, 1.0, 0.34)), L(V(s * 0.2, 0.985, 0.41)), 0.004), 0x8a8d92));   // brake levers
  }
  // gold bell on the left bar
  sm.push(paint(new THREE.SphereGeometry(0.026, 12, 6, 0, TAU, 0, Math.PI / 2).translate(0.165 - HL.x, 1.012 - HL.y, 0.36 - HL.z), RUSH));
  // wire basket (black) over the front wheel, with its lamp
  const bz = 0.62, by = 0.86, bw = 0.17, bd = 0.14, bh = 0.2;
  const wires = [];
  for (const yy of [0, bh * 0.5, bh]) {
    wires.push(tube(V(-bw, by + yy, bz - bd), V(bw, by + yy, bz - bd), 0.0035, 0.0035, 4), tube(V(-bw, by + yy, bz + bd), V(bw, by + yy, bz + bd), 0.0035, 0.0035, 4));
    wires.push(tube(V(-bw, by + yy, bz - bd), V(-bw, by + yy, bz + bd), 0.0035, 0.0035, 4), tube(V(bw, by + yy, bz - bd), V(bw, by + yy, bz + bd), 0.0035, 0.0035, 4));
  }
  for (let i = 0; i <= 6; i++) { const x = -bw + (i / 6) * 2 * bw; wires.push(tube(V(x, by, bz - bd), V(x, by + bh, bz - bd), 0.003, 0.003, 3), tube(V(x, by, bz + bd), V(x, by + bh, bz + bd), 0.003, 0.003, 3)); }
  for (let i = 1; i < 5; i++) { const z = bz - bd + (i / 5) * 2 * bd; wires.push(tube(V(-bw, by, z), V(-bw, by + bh, z), 0.003, 0.003, 3), tube(V(bw, by, z), V(bw, by + bh, z), 0.003, 0.003, 3), tube(V(-bw, by, z), V(bw, by, z), 0.003, 0.003, 3)); }
  sm.push(...wires.map((w) => paint(w.translate(-HL.x, -HL.y, -HL.z), 0x1d1d20)));
  sm.push(paint(tube(L(V(0, 0.86, 0.48)), L(V(0, 0.9, 0.38)), 0.008), 0x1d1d20));
  for (const s of [-1, 1]) sm.push(paint(tube(L(V(s * 0.12, 0.86, 0.52)), L(V(s * 0.05, R, frontZ)), 0.004), 0x1d1d20));
  sm.push(paint(new THREE.CylinderGeometry(0.032, 0.026, 0.05, 12).rotateX(Math.PI / 2).translate(0, 0.83, bz + bd + 0.03).translate(-HL.x, -HL.y, -HL.z), INK));
  steer.add(mesh(merge(sp), M.paint), mesh(merge(sm), M.metal), mesh(merge(sr), M.rubber));
  const lamp = mesh(new THREE.CircleGeometry(0.024, 14).translate(0, 0.83 - HL.y, bz + bd + 0.056 - HL.z), M.lamp, false); steer.add(lamp);
  const beam = beamMesh(8, 1.6); beam.mesh.position.set(0, 0.83 - HL.y, bz + bd + 0.06 - HL.z); steer.add(beam.mesh);
  // front wheel spins inside the steer group
  const wg = wheelGeo(R, 0.024, { wall: 0xb08a5a }, hi);
  const front = mesh(wg, M.rubber); front.position.copy(L(V(0, R, frontZ))); steer.add(front);
  const rear = mesh(wg, M.rubber); rear.position.set(0, R, rearZ); group.add(rear);
  // cranks + pedals (pedals are level: placed every frame)
  const crank = new THREE.Group(); crank.position.copy(BB); group.add(crank);
  const cg = merge([paint(new THREE.BoxGeometry(0.014, BK.crank + 0.03, 0.026).translate(-0.085, -BK.crank / 2, 0), 0xc4c8ce),
    paint(new THREE.BoxGeometry(0.014, BK.crank + 0.03, 0.026).translate(0.085, BK.crank / 2, 0), 0xc4c8ce),
    paint(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 10).rotateZ(Math.PI / 2), 0x8a8d92)]);
  crank.add(mesh(cg, M.metal));
  const pg = merge([paint(new RoundedBoxGeometry(0.1, 0.022, 0.065, 1, 0.006), 0x18181a), paint(new THREE.BoxGeometry(0.104, 0.024, 0.008).translate(0, 0, 0.034), RUSH)]);
  const pedL = mesh(pg, M.rubber), pedR = mesh(pg, M.rubber); group.add(pedL, pedR);

  // --- state & scratch
  const S = new Float64Array(10); // 0 crank angle, 1 wheel angle, 2 steer, 3 stand, 4 bellCooldown, 5 tick acc, 6 bob
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), g0 = L(BK.grip);
  const sound = makeSound(ctx, (A, ac, s) => {
    const out = ac.createGain(); out.gain.value = 1; out.connect(A.sfx || A.master);
    const roll = noiseSrc(ac, 'bandpass', 420, 0.7); s.rollG = ac.createGain(); s.rollG.gain.value = 0; roll.flt.connect(s.rollG).connect(out); s.rollF = roll.flt;
    // freewheel ticking: hi-passed noise gated by a square LFO at the pawl rate
    const tick = noiseSrc(ac, 'highpass', 5200, 0.8); const am = ac.createGain(); am.gain.value = 0;
    s.tickLfo = ac.createOscillator(); s.tickLfo.type = 'square'; s.tickLfo.frequency.value = 20;
    const lg = ac.createGain(); lg.gain.value = 0.5; s.tickLfo.connect(lg).connect(am.gain); s.tickLfo.start();
    s.tickG = ac.createGain(); s.tickG.gain.value = 0; tick.flt.connect(am).connect(s.tickG).connect(out);
    // chain whirr while pedalling
    const ch = noiseSrc(ac, 'bandpass', 1900, 2.5); s.chainG = ac.createGain(); s.chainG.gain.value = 0; ch.flt.connect(s.chainG).connect(out);
  });

  function bell() {
    const A = ctx.audio; if (!A?.ac || S[4] > 0) return; S[4] = 0.5;
    const t = A.ac.currentTime;
    for (const [dt, g] of [[0, 1], [0.16, 0.85]]) {
      A._tone?.(t + dt, 2640, { dur: 0.9, gain: 0.05 * g, type: 'sine', rev: true });
      A._tone?.(t + dt, 3960, { dur: 0.55, gain: 0.025 * g, type: 'sine' });
      A._tone?.(t + dt, 6010, { dur: 0.25, gain: 0.012 * g, type: 'triangle' });
      A._noise?.(t + dt, { dur: 0.02, gain: 0.04, f0: 5000, q: 2 });
    }
  }

  function update(dt, env, pl, active) {
    dt = Math.min(dt || 0, 0.1);
    S[4] = Math.max(0, S[4] - dt);
    if (!active) { if (sound.on) { const t = ctx.audio.ac.currentTime; sound.rollG.gain.setTargetAtTime(0, t, 0.1); sound.tickG.gain.setTargetAtTime(0, t, 0.1); sound.chainG.gain.setTargetAtTime(0, t, 0.1); } return; }
    const st = pl.ride, v = pl.speed, grounded = pl.grounded;
    const pedal = grounded && st.throttle > 0.05;
    const stand = st.boost;
    S[3] = stand;
    // cranks turn with the rear wheel while pedalling (gear ~2.6), freewheel otherwise; a slow turn when pushing off
    const cad = pedal ? Math.max(v, 1.2) / R / (2.6 + 0.3 * stand) : 0;
    S[0] = (S[0] + cad * dt) % TAU;
    S[1] = (S[1] + (v / R) * dt) % TAU;
    rear.rotation.x = S[1]; front.rotation.x = S[1];
    crank.rotation.x = S[0];
    // steering: kinematic angle from yaw rate (counter-steer feel is in the lean), wobble while standing
    const want = clamp(st.yawRate * 1.05 / Math.max(v, 1.4), -0.55, 0.55) + stand * 0.06 * Math.sin(S[0]) * (pedal ? 1 : 0);
    S[2] += (want - S[2]) * damp(10, dt);
    q.setFromAxisAngle(axis, S[2]); steer.quaternion.copy(q);
    // standing sprint: the bike rocks under the rider in time with the pedal strokes
    const rock = stand * (pedal ? 0.13 : 0.03) * Math.sin(S[0]);
    group.rotation.z = rock;
    // pedals (level, slight ankle tilt)
    const c = Math.cos(S[0]), s = Math.sin(S[0]), Lc = BK.crank;
    pedR.position.set(-0.13, BB.y - Lc * c, BB.z - Lc * s);
    pedL.position.set(0.13, BB.y + Lc * c, BB.z + Lc * s);
    // lights
    const night = env?.night ?? ctx.uniforms.uNight?.value ?? 0;
    const lit = clamp((night - 0.15) / 0.5, 0, 1);
    M.lamp.emissiveIntensity = 0.4 + lit * 5; M.tail.emissiveIntensity = 0.3 + lit * 3;
    beam.U.uI.value = lit; beam.mesh.visible = lit > 0.01;

    // ---- rider pose
    const R_ = pl.character.ride;
    const sit = 1 - stand;
    // pelvis: seated on the saddle / standing up out of it, forward over the bars; rocks opposite the bike
    R_.hips[0] = -rock * 0.9;
    R_.hips[1] = 0.995 * sit + 1.06 * stand;
    R_.hips[2] = -0.255 * sit - 0.1 * stand;
    R_.pitch = 0.22 * sit + 0.5 * stand + clamp(v / 11, 0, 1) * 0.06;
    R_.spine = 0.14 * sit + 0.22 * stand; R_.chest = 0.08 * sit + 0.1 * stand;
    R_.roll = -rock * 1.4 + (grounded ? 0 : 0);
    R_.look = -0.05 + 0.3 * stand;
    R_.knee = 0.12 + 0.06 * stand;
    // hands on the grips (steered)
    p.copy(g0); p.x = Math.abs(p.x); p.applyQuaternion(q).add(HL);
    p.applyAxisAngle(_Z, rock); // grips move with the rocking bike
    R_.hand[0] = p.x; R_.hand[1] = p.y + 0.035; R_.hand[2] = p.z - 0.06;
    p.copy(g0); p.x = -Math.abs(p.x); p.applyQuaternion(q).add(HL).applyAxisAngle(_Z, rock);
    if (!R_.handR) R_.handR = new Float32Array(3); // (once)
    R_.handR[0] = p.x; R_.handR[1] = p.y + 0.035; R_.handR[2] = p.z - 0.06;
    // feet on the pedals (ball of the foot on the pedal), light ankling
    footOn(R_.footL, pedL.position, 0.1 + 0.12 * (0.5 - 0.5 * c), rock);
    footOn(R_.footR, pedR.position, 0.1 + 0.12 * (0.5 + 0.5 * c), rock);

    // ---- sound
    if (sound.ensure()) {
      const t = ctx.audio.ac.currentTime, k = 0.08;
      const rollAmt = grounded ? clamp(v / 9, 0, 1) : 0;
      sound.rollG.gain.setTargetAtTime(rollAmt * 0.05, t, k);
      sound.rollF.frequency.setTargetAtTime(260 + v * 60, t, k);
      sound.tickG.gain.setTargetAtTime(!pedal && v > 0.8 ? 0.025 * clamp(v / 5, 0.3, 1) : 0, t, 0.05);
      sound.tickLfo.frequency.setTargetAtTime(clamp(v * 4.5, 4, 60), t, 0.1);
      sound.chainG.gain.setTargetAtTime(pedal ? 0.008 + 0.012 * stand : 0, t, 0.1);
    }
  }
  return { group, update, bell };
}
const _Z = new THREE.Vector3(0, 0, 1);
// ankle target from a pedal centre: ball of the foot on top of the pedal, foot pitch p (toes down +)
function footOn(out, ped, p, rock) {
  const cp = Math.cos(p), sp = Math.sin(p);
  _fp.set(ped.x * 0.9, ped.y + 0.014 + AH * cp + BF * sp, ped.z - (BF * cp - AH * sp)).applyAxisAngle(_Z, rock);
  out[0] = _fp.x; out[1] = _fp.y; out[2] = _fp.z; out[3] = p;
}
const _fp = new THREE.Vector3();

// ================================================================== SCOOTER
// Shared e-scooter (Bird / Veo style) in Purdue colours: black deck and stem with old-gold trim, chunky 10" tyres,
// rear hub motor, folding stem with a lit display, LED headlight + tail light, kickstand, QR plate.
const SC = { R: 0.125, frontZ: 0.4, rearZ: -0.43, deckY: 0.155, stemLo: V(0, 0.2, 0.37), stemHi: V(0, 1.03, 0.25), grip: V(0.235, 1.035, 0.245) };
function buildScooter(ctx, M, hi) {
  const group = new THREE.Group(); group.name = 'ride-scooter'; group.visible = false;
  const { R, frontZ, rearZ, deckY } = SC;
  const pp = [], mp = [], rp = [];
  // deck: body + grip-tape top + gold side stripes + battery belly
  pp.push(paint(new RoundedBoxGeometry(0.17, 0.06, 0.66, 2, 0.02).translate(0, deckY - 0.025, -0.06), INK));
  rp.push(paint(new RoundedBoxGeometry(0.15, 0.008, 0.6, 1, 0.003).translate(0, deckY + 0.006, -0.07), 0x232325));
  for (const s of [-1, 1]) pp.push(paint(new THREE.BoxGeometry(0.004, 0.012, 0.6).translate(s * 0.086, deckY - 0.015, -0.06), GOLD));
  pp.push(paint(new RoundedBoxGeometry(0.13, 0.05, 0.5, 1, 0.015).translate(0, deckY - 0.075, -0.05), 0x1c1c1f));
  // rear fender + tail light housing, front neck
  const fen = new THREE.TorusGeometry(R + 0.02, 0.035, 4, hi ? 18 : 10, Math.PI * 0.62); fen.rotateZ(-Math.PI * 0.03); fen.scale(1, 1, 1.1); fen.rotateY(Math.PI / 2);
  pp.push(paint(fen.translate(0, R, rearZ), INK));
  pp.push(paint(curve([V(0, deckY - 0.02, 0.24), V(0, deckY + 0.02, 0.32), SC.stemLo.clone()], 0.03, 10, 8), INK));
  // stem (folding joint in gold), handlebar
  const stemDir = new THREE.Vector3().subVectors(SC.stemHi, SC.stemLo).normalize();
  const steer = new THREE.Group(); steer.position.copy(SC.stemLo); group.add(steer);
  const L = (v) => v.clone().sub(SC.stemLo);
  const sp = [], sm = [], sr = [];
  sp.push(paint(tube(L(SC.stemLo), L(SC.stemHi), 0.026, 0.022, 12), INK));
  sp.push(paint(tube(L(SC.stemLo.clone().addScaledVector(stemDir, 0.06)), L(SC.stemLo.clone().addScaledVector(stemDir, 0.12)), 0.031, 0.031, 12), GOLD));
  for (const s of [-1, 1]) sp.push(paint(tube(L(V(s * 0.035, 0.22, 0.375)), L(V(s * 0.045, R, frontZ)), 0.013), INK)); // fork
  sm.push(paint(tube(L(V(-0.25, 1.035, 0.245)), L(V(0.25, 1.035, 0.245)), 0.012, 0.012, 8), 0x2a2b2e));
  for (const s of [-1, 1]) {
    sr.push(paint(tube(L(V(s * 0.18, 1.035, 0.245)), L(V(s * 0.265, 1.035, 0.245)), 0.017, 0.017, 10), 0x111112)); // grips
    sm.push(paint(tube(L(V(s * 0.15, 1.04, 0.262)), L(V(s * 0.2, 1.03, 0.31)), 0.004), 0x8a8d92));               // brake / throttle levers
  }
  // display pod with gold bezel, QR plate, headlight housing
  sp.push(paint(new RoundedBoxGeometry(0.11, 0.035, 0.08, 1, 0.012).translate(0, 1.055, 0.25).translate(-SC.stemLo.x, -SC.stemLo.y, -SC.stemLo.z), INK));
  sp.push(paint(new RoundedBoxGeometry(0.116, 0.02, 0.086, 1, 0.008).translate(0, 1.044, 0.25).translate(-SC.stemLo.x, -SC.stemLo.y, -SC.stemLo.z), GOLD));
  sp.push(paint(new RoundedBoxGeometry(0.075, 0.1, 0.008, 1, 0.003).translate(0, 0.66, 0.335).translate(-SC.stemLo.x, -SC.stemLo.y, -SC.stemLo.z), 0xf0efe9));
  sp.push(paint(new THREE.CylinderGeometry(0.035, 0.03, 0.05, 14).rotateX(Math.PI / 2).translate(0, 0.86, 0.315).translate(-SC.stemLo.x, -SC.stemLo.y, -SC.stemLo.z), INK));
  sm.push(paint(new THREE.SphereGeometry(0.02, 10, 5, 0, TAU, 0, Math.PI / 2).translate(-0.13, 1.045, 0.245).translate(-SC.stemLo.x, -SC.stemLo.y, -SC.stemLo.z), RUSH)); // bell
  steer.add(mesh(merge(sp), M.paint), mesh(merge(sm), M.metal), mesh(merge(sr), M.rubber));
  const scr = mesh(new THREE.PlaneGeometry(0.07, 0.045).rotateX(-Math.PI / 2 + 0.35).translate(0, 1.074, 0.245).translate(-SC.stemLo.x, -SC.stemLo.y, -SC.stemLo.z), M.screen, false); steer.add(scr);
  // QR code dots on the plate
  {
    const qc = []; let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) if (r() < 0.5 || (i < 2 && j < 2) || (i > 4 && j < 2) || (i < 2 && j > 4)) qc.push(new THREE.PlaneGeometry(0.008, 0.008).translate(-0.028 + i * 0.0093, 0.69 - j * 0.0093, 0.3395).translate(-SC.stemLo.x, -SC.stemLo.y, -SC.stemLo.z));
    if (qc.length) steer.add(mesh(paint(mergeGeometries(qc), 0x111111), new THREE.MeshBasicMaterial({ vertexColors: true }), false));
  }
  const lamp = mesh(new THREE.CircleGeometry(0.026, 14).translate(0, 0.86 - SC.stemLo.y, 0.341 - SC.stemLo.z), M.lamp, false); steer.add(lamp);
  const beam = beamMesh(7, 1.3); beam.mesh.position.set(0, 0.86 - SC.stemLo.y, 0.345 - SC.stemLo.z); steer.add(beam.mesh);
  // kickstand + rear motor hub
  mp.push(paint(tube(V(0.08, deckY - 0.06, -0.12), V(0.1, 0.03, -0.3), 0.007), 0x2b2c30));
  group.add(mesh(merge(pp), M.paint), mesh(merge(mp), M.metal), mesh(merge(rp), M.rubber));
  const tl = mesh(new RoundedBoxGeometry(0.07, 0.022, 0.012, 1, 0.004).translate(0, R + 0.1, rearZ - 0.13).rotateX(0), M.tail, false); group.add(tl);
  const wg = wheelGeo(R, 0.034, { disc: true, rimCol: 0x232326, hubCol: GOLD, hubR: 0.045 }, hi);
  const front = mesh(wg, M.rubber); front.position.copy(L(V(0, R, frontZ))); steer.add(front);
  const rear = mesh(wg, M.rubber); rear.position.set(0, R, rearZ); group.add(rear);

  const S = new Float64Array(8); // 0 wheel angle, 1 steer, 2 beep cooldown, 3 last kick phase, 4 tuck
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), g0 = L(SC.grip);
  const sound = makeSound(ctx, (A, ac, s) => {
    const out = ac.createGain(); out.gain.value = 1; out.connect(A.sfx || A.master);
    s.mot = ac.createOscillator(); s.mot.type = 'sawtooth'; s.mot.frequency.value = 200;
    s.mot2 = ac.createOscillator(); s.mot2.type = 'sine'; s.mot2.frequency.value = 400;
    const lp = ac.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 900; lp.Q.value = 1.2; s.motF = lp;
    s.motG = ac.createGain(); s.motG.gain.value = 0;
    const g2 = ac.createGain(); g2.gain.value = 0.4;
    s.mot.connect(lp); s.mot2.connect(g2).connect(lp); lp.connect(s.motG).connect(out);
    s.mot.start(); s.mot2.start();
    const roll = noiseSrc(ac, 'bandpass', 600, 0.8); s.rollG = ac.createGain(); s.rollG.gain.value = 0; roll.flt.connect(s.rollG).connect(out); s.rollF = roll.flt;
  });
  function beep() {
    const A = ctx.audio; if (!A?.ac || S[2] > 0) return; S[2] = 0.35;
    const t = A.ac.currentTime;
    A._tone?.(t, 1760, { dur: 0.09, gain: 0.04, type: 'square' });
    A._tone?.(t + 0.12, 1760, { dur: 0.12, gain: 0.04, type: 'square' });
  }

  function update(dt, env, pl, active) {
    dt = Math.min(dt || 0, 0.1);
    S[2] = Math.max(0, S[2] - dt);
    if (!active) { if (sound.on) { const t = ctx.audio.ac.currentTime; sound.motG.gain.setTargetAtTime(0, t, 0.1); sound.rollG.gain.setTargetAtTime(0, t, 0.1); } return; }
    const st = pl.ride, v = pl.speed, grounded = pl.grounded;
    S[0] = (S[0] + (v / R) * dt) % TAU;
    front.rotation.x = S[0]; rear.rotation.x = S[0];
    const want = clamp(st.yawRate * 0.95 / Math.max(v, 1.2), -0.6, 0.6);
    S[1] += (want - S[1]) * damp(12, dt);
    q.setFromAxisAngle(stemDir, S[1]); steer.quaternion.copy(q);
    const night = env?.night ?? ctx.uniforms.uNight?.value ?? 0;
    const lit = clamp((night - 0.15) / 0.5, 0, 1);
    M.lamp.emissiveIntensity = 0.4 + lit * 5; M.tail.emissiveIntensity = 0.3 + lit * 3 + (st.throttle < 0.05 && v > 0.5 ? 2 : 0);
    M.screen.emissiveIntensity = 0.6 + 0.6 * lit;
    beam.U.uI.value = lit; beam.mesh.visible = lit > 0.01;

    // ---- rider: standing, left foot forward on the deck; right foot kicks; Shift = tuck
    const tuck = st.boost; S[4] = tuck;
    const kick = st.kick;                 // 0 = on deck; 0..1 kick cycle
    const kAct = kick > 0 ? 1 : 0;
    const R_ = pl.character.ride;
    // kick foot path (root space): lift off deck -> plant beside the deck ahead -> push back -> lift -> return
    let kx = -0.07, ky = deckY + 0.012, kz = -0.2, kp = 0.0;
    if (kAct) {
      const u = kick;
      if (u < 0.2) { const a = smooth(0, 0.2, u); kx = -0.07 - 0.13 * a; ky = deckY + 0.012 + 0.08 * Math.sin(Math.PI * a) - deckY * a; kz = -0.2 + 0.22 * a; }
      else if (u < 0.65) { const a = (u - 0.2) / 0.45; kx = -0.2; ky = 0; kz = 0.02 - 0.62 * a; kp = 0.5 * a; }
      else { const a = smooth(0.65, 1, u); kx = -0.2 + 0.13 * a; ky = 0.15 * Math.sin(Math.PI * a) + deckY * a; kz = -0.6 + 0.4 * a; kp = 0.5 * (1 - a); }
      if (st.kickPrev < 0.2 && u >= 0.2) pl.character._step?.('R', 0.55); // foot plant -> footstep sound
    }
    st.kickPrev = kick;
    const push = kAct && kick > 0.2 && kick < 0.65 ? 1 : 0;
    // pelvis over the front foot; dips onto the standing leg while kicking
    R_.hips[0] = 0.02 * kAct; R_.hips[2] = -0.06 - 0.06 * tuck - 0.05 * kAct;
    R_.hips[1] = deckY + 0.935 - 0.02 - 0.14 * tuck - 0.07 * kAct * (0.5 + 0.5 * push);
    R_.pitch = 0.08 + 0.42 * tuck + 0.12 * kAct; R_.spine = 0.06 + 0.25 * tuck + 0.06 * kAct; R_.chest = 0.04 + 0.12 * tuck;
    R_.roll = clamp(-st.lean * 0.4, -0.2, 0.2) - 0.05 * kAct;
    R_.look = -0.05 + 0.45 * tuck;
    R_.knee = 0.1 + 0.1 * tuck;
    p.copy(g0); p.x = Math.abs(p.x); p.applyQuaternion(q).add(SC.stemLo);
    R_.hand[0] = p.x; R_.hand[1] = p.y + 0.03; R_.hand[2] = p.z - 0.055;
    p.copy(g0); p.x = -Math.abs(p.x); p.applyQuaternion(q).add(SC.stemLo);
    if (!R_.handR) R_.handR = new Float32Array(3);
    R_.handR[0] = p.x; R_.handR[1] = p.y + 0.03; R_.handR[2] = p.z - 0.055;
    // front (left) foot flat on the deck, angled slightly; back foot behind it or kicking
    setFoot(R_.footL, 0.035, deckY + 0.012, 0.06, 0.0);
    setFoot(R_.footR, kx, ky, kz, kp);

    if (sound.ensure()) {
      const t = ctx.audio.ac.currentTime, k = 0.08;
      const motor = grounded && v > 0.3 ? clamp(st.throttle, 0, 1) : 0;
      sound.mot.frequency.setTargetAtTime(110 + v * 42, t, k);
      sound.mot2.frequency.setTargetAtTime(220 + v * 84, t, k);
      sound.motF.frequency.setTargetAtTime(700 + v * 160, t, k);
      sound.motG.gain.setTargetAtTime(motor * (0.014 + 0.01 * tuck) + (v > 0.5 && grounded ? 0.003 : 0), t, 0.12);
      sound.rollG.gain.setTargetAtTime(grounded ? clamp(v / 7, 0, 1) * 0.04 : 0, t, k);
      sound.rollF.frequency.setTargetAtTime(380 + v * 90, t, k);
    }
  }
  return { group, update, beep };
}
// ankle target for a foot whose sole rests at height y (foot pitch p, toes down +): (x, y, z) is the ankle's ground point
function setFoot(out, x, y, z, p) {
  out[0] = x; out[1] = y + AH * Math.cos(p) + BF * Math.sin(p) * 0.5; out[2] = z; out[3] = p;
}

// ================================================================== SKATEBOARD SOUNDS (pop, landing clack, wall grind)
function buildSkateFx(ctx) {
  const S = new Float64Array(2);
  const sound = makeSound(ctx, (A, ac, s) => {
    const n = noiseSrc(ac, 'bandpass', 2600, 1.6);
    s.am = ac.createGain(); s.am.gain.value = 0.6;
    s.lfo = ac.createOscillator(); s.lfo.type = 'sawtooth'; s.lfo.frequency.value = 31; const lg = ac.createGain(); lg.gain.value = 0.4; s.lfo.connect(lg).connect(s.am.gain); s.lfo.start();
    s.g = ac.createGain(); s.g.gain.value = 0; n.flt.connect(s.am).connect(s.g).connect(A.sfx || A.master); s.f = n.flt;
  });
  return {
    pop() { const A = ctx.audio; if (!A?.ac) return; const t = A.ac.currentTime; A._noise?.(t, { dur: 0.05, gain: 0.16, f0: 1400, q: 1.4 }); A._tone?.(t, 180, { dur: 0.08, gain: 0.06, type: 'triangle', f1: 90 }); },
    push() { const A = ctx.audio; if (!A?.ac) return; const t = A.ac.currentTime; A._noise?.(t, { dur: 0.22, gain: 0.05, f0: 900, f1: 500, q: 0.7 }); },
    clack(k = 0.5) { const A = ctx.audio; if (!A?.ac) return; const t = A.ac.currentTime; A._noise?.(t, { dur: 0.07, gain: 0.08 + 0.12 * k, f0: 900, q: 1 }); A._tone?.(t, 120, { dur: 0.12, gain: 0.05 + 0.06 * k, type: 'triangle', f1: 60 }); },
    update(dt, pl, active) {
      const g = active ? clamp(pl.ride.grind, 0, 1) : 0;
      if (g <= 0 && !sound.on) return;
      if (!sound.ensure()) return;
      S[0] += (g - S[0]) * damp(g > S[0] ? 30 : 8, dt);
      const t = ctx.audio.ac.currentTime;
      sound.g.gain.setTargetAtTime(S[0] * 0.07, t, 0.03);
      sound.f.frequency.setTargetAtTime(1800 + pl.speed * 160, t, 0.05);
      sound.lfo.frequency.setTargetAtTime(14 + pl.speed * 3, t, 0.05);
    },
  };
}

// ================================================================== entry
export function createRides(ctx) {
  const hi = (ctx.quality?.detail || 'high') !== 'low';
  const M = makeMats(ctx);
  return { bike: buildBike(ctx, M, hi), scooter: buildScooter(ctx, M, hi), skate: buildSkateFx(ctx) };
}
