// Social life for the campus crowd (driven by js/world/life.js): little scenes staged around the player.
//
// Everything here uses a pool of extra crowd agents ("actors") that the crowd draws like everyone else, moving them
// only along validated footway-graph edges (or between points checked against buildings / water / colliders), so
// nobody walks through a wall to reach a scene. Scenes start just outside the view when possible and end with the
// actors walking off (into a door, or out of range) before they are recycled.
//
// Scenes: dropped papers + a passer-by helping, two people arguing, a harmless shoving scuffle that a third person
// breaks up, friends meeting with a high five, skateboarders and e-scooter riders on the paths, someone running late,
// a dog walker, a campus tour led by a guide walking backwards (stopping at real buildings), club members handing
// out flyers (passers-by stop for one), football / frisbee catch and hacky-sack circles on Memorial Mall and the
// Purdue (Engineering) Mall lawns. Props (paper, sack, boards, scooters, dogs, leashes) are small instanced meshes.
//
//   const social = createSocial(ctx, parent, S)    S = crowd API (see life.js buildCrowd)
//   social.update(dt, env)                          once per frame, before the crowd draws
//   social.stats()
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Math.hypot is ~10x slower than this in V8, and these run hundreds of times a frame
const hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);

const rnd = Math.random;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ang = (d) => Math.atan2(Math.sin(d), Math.cos(d));

// ---------------------------------------------------------------- lines (kept short and friendly)
export const LINES = {
  papersDrop: ['Oh no — my notes!', 'Nooo, my problem set!', 'Ugh, not today…', 'Wait wait wait—'],
  papersHelp: ['Here, I got some.', 'Let me help!', 'I got these ones.', "Don't worry, got 'em."],
  papersThanks: ['Thank you so much!', "You're a lifesaver.", 'Thanks! Good luck on finals!', 'Appreciate it!'],
  papersBye: ['No worries!', 'Happens to everyone.', 'Boiler Up!', 'Good luck!'],
  argueA: ['You said you’d send the slides!', 'That was MY parking spot!', 'You ate my leftovers. Again.', 'We agreed on 7, not 7:45!', 'You told everyone about the group chat?!', 'It’s pronounced GIF.'],
  argueB: ['I did! Check your email!', 'There’s no name on it!', 'They were in the shared fridge!', 'The bus was late, okay?', 'It slipped out!', 'No, it’s JIF. Look it up.'],
  argueMore: ['Unbelievable.', 'Whatever.', 'Are you serious right now?', 'You always do this.', 'Okay, okay.', 'Don’t even start.'],
  scuffle: ['Back off!', 'Don’t push me!', 'Hey!', 'Get out of my face!'],
  breakUp: ['Whoa, whoa — chill!', 'Guys. Not worth it.', 'Break it up, come on.', 'Walk it off, both of you.'],
  calm: ['Fine. Sorry.', 'Yeah… my bad.', 'I’m good. I’m good.', 'Whatever, I’m leaving.'],
  greet: ['Ayyy!', 'Yooo!', 'No way, hi!', 'There they are!', 'Hey hey!'],
  late: ['Late late late!', 'Ugh, my 9:30!', 'Sorry — excuse me!', 'Quiz in two minutes!', 'Coming through!'],
  flyer: ['Free pizza at our meeting tonight!', 'Purdue Space Program — come say hi!', 'Dance Marathon sign-ups!', 'Want a flyer? Club fair this week!', 'Habitat for Humanity build Saturday!', 'Intramural volleyball — need one more!'],
  flyerThanks: ['Oh cool, thanks.', 'Maybe! Thanks.', 'Pizza? I’m in.'],
  catchA: ['Go long!', 'Nice catch!', 'Heads up!', 'Over here!'],
  hacky: ['Keep it up!', 'Ooh, so close.', 'Twenty-three!', 'My bad, my bad.'],
  dog: ['Good girl!', 'No — leave the squirrel.', 'Come on, buddy.'],
  skate: ['On your left!', 'Coming through!', 'Behind you!'],
};

// ---------------------------------------------------------------- props
function lin(h) { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }
function colored(g, col) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[3 * i] = col[0]; c[3 * i + 1] = col[1]; c[3 * i + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const box = (w, h, d, x, y, z, col) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return colored(g, col); };
const cyl = (r, l, x, y, z, col, axis = 'x') => { const g = new THREE.CylinderGeometry(r, r, l, 10); if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return colored(g, col); };
function skateGeo() {
  const W = lin('#e8e2d0'), D = lin('#2a2a2a'), T = lin('#9a9da1');
  const P = [box(0.8, 0.018, 0.21, 0, 0.085, 0, D), box(0.8, 0.006, 0.2, 0, 0.074, 0, lin('#b5651d'))];
  for (const x of [-0.27, 0.27]) { P.push(box(0.05, 0.03, 0.16, x, 0.06, 0, T)); for (const z of [-0.085, 0.085]) P.push(cyl(0.028, 0.03, x, 0.028, z, W, 'z')); }
  for (const g of P) if (g.attributes.position) { /* z wheels */ }
  return mergeGeometries(P.map((g) => (g.index ? g.toNonIndexed() : g)));
}
function scooterGeo() {
  const K = lin('#1b1d20'), G = lin('#6c7176'), R = lin('#202020');
  const P = [box(0.12, 0.05, 0.95, 0, 0.09, 0.0, K), cyl(0.1, 0.05, 0, 0.1, 0.52, R), cyl(0.1, 0.05, 0, 0.1, -0.5, R)];
  const stem = new THREE.CylinderGeometry(0.022, 0.022, 1.0, 8); stem.rotateX(-0.22); stem.translate(0, 0.6, 0.5); P.push(colored(stem, G));
  P.push(cyl(0.016, 0.48, 0, 1.08, 0.6, K));
  return mergeGeometries(P.map((g) => (g.index ? g.toNonIndexed() : g)));
}
function paperGeo() { return colored(new THREE.BoxGeometry(0.21, 0.003, 0.28).translate(0, 0.004, 0), [0.95, 0.95, 0.93]); }
function sackGeo() { return colored(new THREE.IcosahedronGeometry(0.032, 1), lin('#c8462a')); }
function leashGeo() { return colored(new THREE.BoxGeometry(0.012, 0.012, 1).translate(0, 0, 0.5), lin('#b22222')); }
// dog along +z, ~0.55 m tall; legs carry aLeg (+1/-1 diagonal pairs, 0 = body) for a trot in the vertex shader
function dogGeo() {
  const parts = [];
  const add = (g, leg, col) => { g = colored(g, col); g.setAttribute('aLeg', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(leg), 1)); parts.push(g); };
  const B = [1, 1, 1], N = lin('#1a1412');
  const body = new THREE.SphereGeometry(1, 14, 10); body.scale(0.15, 0.15, 0.36); body.translate(0, 0.42, 0); add(body, 0, B);
  const chest = new THREE.SphereGeometry(1, 12, 8); chest.scale(0.14, 0.16, 0.16); chest.translate(0, 0.45, 0.2); add(chest, 0, B);
  const neck = new THREE.CylinderGeometry(0.06, 0.08, 0.22, 10); neck.rotateX(-0.7); neck.translate(0, 0.56, 0.3); add(neck, 0, B);
  const head = new THREE.SphereGeometry(1, 14, 10); head.scale(0.085, 0.085, 0.11); head.translate(0, 0.66, 0.38); add(head, 0, B);
  const snout = new THREE.SphereGeometry(1, 10, 8); snout.scale(0.045, 0.045, 0.08); snout.translate(0, 0.63, 0.48); add(snout, 0, B);
  add(new THREE.SphereGeometry(0.018, 8, 6).translate(0, 0.645, 0.555), 0, N);
  for (const s of [-1, 1]) { const ear = new THREE.SphereGeometry(1, 8, 6); ear.scale(0.03, 0.06, 0.045); ear.rotateZ(s * 0.5); ear.translate(s * 0.065, 0.72, 0.36); add(ear, 0, lin('#5a3b26').map((v) => v * 1)); }
  const tail = new THREE.CylinderGeometry(0.018, 0.03, 0.26, 6); tail.rotateX(-0.9); tail.translate(0, 0.53, -0.42); add(tail, 0, B);
  for (const [x, z, leg] of [[0.08, 0.22, 1], [-0.08, 0.22, -1], [0.08, -0.24, -1], [-0.08, -0.24, 1]]) {
    const l = new THREE.CylinderGeometry(0.03, 0.025, 0.36, 8); l.translate(x, 0.18, z); add(l, leg, B);
  }
  add(new THREE.TorusGeometry(0.075, 0.012, 6, 14).rotateX(1.1).translate(0, 0.565, 0.29), 0, lin('#c41e3a'));
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

class PropSet {
  constructor(parent, geo, mat, cap, shadow = false) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = true;
    this.cap = cap; this.k = 0;
    parent.add(this.mesh);
  }
  begin() { this.k = 0; }
  put(m4, r = 1, g = 1, b = 1) { if (this.k >= this.cap) return -1; const k = this.k++; this.mesh.setMatrixAt(k, m4); const c = this.mesh.instanceColor.array; c[3 * k] = r; c[3 * k + 1] = g; c[3 * k + 2] = b; return k; }
  end() { this.mesh.count = this.k; if (this.k) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true; } }
}

// ---------------------------------------------------------------- main
export function createSocial(ctx, parent, S) {
  const hi = S.hi;
  const POOL = hi ? 64 : S.med ? 40 : 20;
  const actors = [];
  for (let i = 0; i < POOL; i++) { const a = S.mk(); a.free = true; actors.push(a); }
  const take = (n) => {
    const out = [];
    for (const a of actors) if (a.free) { out.push(a); if (out.length === n) break; }
    if (out.length < n) return null;
    for (const a of out) { a.free = false; S.reset(a); }
    return out;
  };
  const release = (a) => { a.free = true; a.on = false; a.scene = null; a.fade = 0; a.say = null; a.talk = false; };

  // ---- materials / props
  const pm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 });
  const dogMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  const dogU = { uTime: ctx.uniforms.uTime };
  dogMat.customProgramCacheKey = () => 'life-dog-v1';
  dogMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, dogU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; attribute float aLeg;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float sp_ = instanceColor.r > 1.5 ? 0.0 : 1.0; float ph_ = uTime * 11.0 + instanceMatrix[3][0] * 0.7;
          if (abs(aLeg) > 0.5) { float a_ = 0.45 * sin(ph_) * aLeg * sp_; float y0_ = 0.36; float dy_ = transformed.y - y0_; transformed.z += -sin(a_) * dy_; transformed.y = y0_ + cos(a_) * dy_; }
          else { transformed.y += 0.012 * abs(sin(ph_)) * sp_; if (transformed.z < -0.3) transformed.x += 0.06 * sin(uTime * 14.0) * (-transformed.z - 0.3) * 4.0; } }`)
      .replace('#include <color_vertex>', '#include <color_vertex>\n #ifdef USE_INSTANCING_COLOR\n vColor.rgb = color.rgb * mix(vec3(1.0), min(instanceColor, vec3(1.0)), step(0.99, color.r * color.g * color.b)); \n #endif');
  };
  // instanceColor must not tint everything for the dog: colour only the white body (handled above)
  const P = {
    paper: new PropSet(parent, paperGeo(), pm, 40),
    sack: new PropSet(parent, sackGeo(), pm, 8, true),
    skate: new PropSet(parent, skateGeo(), pm, 6, true),
    scoot: new PropSet(parent, scooterGeo(), pm, 6, true),
    dog: new PropSet(parent, dogGeo(), dogMat, 6, true),
    leash: new PropSet(parent, leashGeo(), pm, 6),
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1), Yax = new THREE.Vector3(0, 1, 0), e3 = new THREE.Euler();
  const mat = (x, y, z, ry, sx = 1, sy = 1, sz = 1) => { v3.set(x, y, z); q.setFromAxisAngle(Yax, ry); s3.set(sx, sy, sz); return m4.compose(v3, q, s3); };

  // ---- scene helpers
  const scenes = [];
  let t = 0;
  const say = (a, list, dur = 2.6) => S.say(a, typeof list === 'string' ? list : pick(list), dur);
  const face = (a, x, z, k = 1) => { const d = ang(Math.atan2(x - a.x, z - a.z) - a.ry); a.ry += d * k; };
  const lookAway = (a) => { a.head = 0; };
  // an edge near the player, preferring ones just outside the view
  const edgeNear = (rMin, rMax, ok, wantHidden = false) => {
    for (let tr = 0; tr < 30; tr++) {
      const e = S.randomEdge();
      if (!e || e.blocked || e.leaf || e.cross) continue;
      const d = hypot(e.mx - S.px, e.mz - S.pz);
      if (d < rMin || d > rMax) continue;
      if (ok && !ok(e)) continue;
      if (wantHidden && tr < 20 && S.visible(e.mx, e.mz)) continue;
      return e;
    }
    return null;
  };
  // walk actor a along its route; at the end -> cb
  const walk = (a, dt, speed) => { a.speed = speed; return S.step(a, dt, speed); };
  const exitScene = (sc, list) => { for (const a of list) { a.scene = null; S.leave(a); a.exitT = 0; } sc.done = true; };

  // ---------------------------------------------------------------- scene: dropped papers
  function papers() {
    const e = edgeNear(14, 45, (e) => e.L > 14 && e.latL + e.latR > 0.6);
    if (!e) return null;
    const A = take(2); if (!A) return null;
    const [a, b] = A;
    const dir = rnd() < 0.5 ? 1 : -1, sStop = e.L * (0.4 + rnd() * 0.2);
    S.putOnEdge(a, e, clamp(sStop - dir * 9, 0, e.L), dir, 0.3); S.style(a, { pack: 0.9, phone: 0 });
    S.putOnEdge(b, e, clamp(sStop + dir * 14, 0, e.L), -dir, 0.3); S.style(b, { pack: 0.6, phone: 0.1 });
    const sheets = [];
    const sc = { kind: 'papers', actors: A, st: 0, T: 0, sheets };
    sc.update = (dt) => {
      sc.T += dt;
      if (sc.st === 0) {                                          // A walks to the stop point; B approaches
        S.moveOn(a, dt, 1.25, sStop);
        S.moveOn(b, dt, 1.2, null);
        if (Math.abs(a.s - sStop) < 0.05) {
          sc.st = 1; sc.T = 0; say(a, LINES.papersDrop);
          for (let i = 0; i < 5; i++) {
            for (let k = 0; k < 6; k++) {
              const r = 0.35 + rnd() * 0.9, th = rnd() * 6.28, x = a.x + Math.cos(th) * r, z = a.z + Math.sin(th) * r;
              if (S.free(x, z)) { sheets.push({ x, z, ry: rnd() * 6.28, on: true }); break; }
            }
          }
        }
      } else if (sc.st === 1) {                                   // A crouches, B arrives and helps
        a.pose = 12; a.D = Math.min(1, sc.T * 2.5); a.freq = 0;
        if (sc.T > 1.5 && sheets[0]) { const k = Math.floor((sc.T - 1.5) / 1.6); for (let i = 0; i < sheets.length; i++) if (i < k) sheets[i].on = false; }
        const gap = Math.abs(b.s - a.s);
        if (b.c === a.c && gap > 1.05) S.moveOn(b, dt, 1.2, a.s + dir * 1.0);
        else if (!b.helping) { b.helping = true; b.pose = 12; b.D = 0; say(b, LINES.papersHelp); b.helpT = 0; }
        if (b.helping) { b.helpT += dt; b.D = Math.min(1, b.helpT * 2.5); b.pose = 12; b.freq = 0; face(b, a.x, a.z, 0.2); }
        if (b.c !== a.c && !b.helping) { S.moveOn(b, dt, 1.2, null); }
        if (sc.T > 9) { sc.st = 2; sc.T = 0; for (const s of sheets) s.on = false; a.pose = 3; a.D = 1; say(a, LINES.papersThanks); if (b.helping) { b.pose = 3; b.D = 2; } }
      } else if (sc.st === 2) {
        if (b.helping) { face(a, b.x, b.z, 0.2); face(b, a.x, a.z, 0.2); }
        if (sc.T > 2.6 && b.helping && !sc.bye) { sc.bye = true; b.D = 4; say(b, LINES.papersBye); }
        if (sc.T > 4.2) exitScene(sc, A);
      }
    };
    sc.draw = () => { for (const s of sheets) if (s.on) P.paper.put(mat(s.x, S.pathY, s.z, s.ry)); };
    return sc;
  }

  // ---------------------------------------------------------------- scene: argument (optionally a scuffle someone breaks up)
  function argue(scuffle) {
    const e = edgeNear(12, 40, (e) => e.L > 12 && e.hw >= 1);
    if (!e) return null;
    const A = take(scuffle ? 3 : 2); if (!A) return null;
    const [a, b, c] = A;
    const sMid = e.L * (0.35 + rnd() * 0.3);
    const side = e.latL >= e.latR ? 1 : -1, off = Math.min(side > 0 ? e.latL : e.latR, 0.9) * side;
    // the two meet at the spot from opposite sides
    S.putOnEdge(a, e, clamp(sMid - 7, 0, e.L), 1, off); S.putOnEdge(b, e, clamp(sMid + 7, 0, e.L), -1, -off);
    S.style(a, { pack: 0.5 }); S.style(b, { pack: 0.5 });
    if (c) { S.putOnEdge(c, e, clamp(sMid + (rnd() < 0.5 ? -16 : 16), 0, e.L), 1, 0.2); S.style(c, { pack: 0.7 }); c.on = false; }
    const sc = { kind: scuffle ? 'scuffle' : 'argue', actors: A, st: 0, T: 0, turn: 0, shoves: 0 };
    let pA = null, pB = null;
    sc.update = (dt) => {
      sc.T += dt;
      if (sc.st === 0) {
        S.moveOn(a, dt, 1.3, sMid - 0.55); S.moveOn(b, dt, 1.3, sMid + 0.55);
        if (Math.abs(a.s - (sMid - 0.55)) < 0.05 && Math.abs(b.s - (sMid + 0.55)) < 0.05) {
          sc.st = 1; sc.T = 0; pA = [a.x, a.z]; pB = [b.x, b.z]; say(a, LINES.argueA, 3); sc.next = 3;
        }
        if (sc.T > 25) exitScene(sc, A);
      } else if (sc.st === 1) {                                   // arguing: turns, big gestures
        face(a, b.x, b.z, 0.15); face(b, a.x, a.z, 0.15);
        const spk = sc.turn % 2 ? b : a, lis = sc.turn % 2 ? a : b;
        spk.pose = 9; lis.pose = rnd() < 0.002 ? 9 : lis.pose === 9 && sc.T < 0.6 ? 9 : 3; if (lis.pose === 3) lis.D = 2;
        if (sc.T > sc.next) { sc.turn++; sc.T = 0; sc.next = 2.4 + rnd() * 1.5; say(sc.turn % 2 ? b : a, sc.turn === 1 ? LINES.argueB : LINES.argueMore, 2.6); }
        if (scuffle && sc.turn >= 3 && sc.shoves < 2 && sc.T > 1) { sc.st = 2; sc.T = 0; say(a, LINES.scuffle, 1.8); }
        if (!scuffle && sc.turn >= 5) { sc.st = 9; sc.T = 0; }
      } else if (sc.st === 2) {                                   // shove: a pushes, b stumbles back half a metre
        const k = sc.T;
        a.pose = 10; a.D = k < 0.25 ? k / 0.25 : Math.max(0, 1 - (k - 0.25) / 0.5);
        const back = k < 0.25 ? 0 : k < 0.65 ? (k - 0.25) / 0.4 : Math.max(0, 1 - (k - 0.65) / 1.6);
        b.pose = 11; b.D = Math.min(1, back * 1.4);
        const ux = pB[0] - pA[0], uz = pB[1] - pA[1], ul = hypot(ux, uz) || 1;
        const bx = pB[0] + ux / ul * 0.5 * back, bz = pB[1] + uz / ul * 0.5 * back;
        if (S.free(bx, bz)) { b.x = bx; b.z = bz; }
        if (k > 2.3) {
          sc.shoves++; b.x = pB[0]; b.z = pB[1]; a.pose = 9; b.pose = 9;
          if (c && !c.on) { c.on = true; S.routeToward(c, e, sMid); }
          if (sc.shoves === 1) { sc.st = 1; sc.T = 0; sc.next = 1.6; say(b, LINES.scuffle, 1.8); } else { sc.st = 3; sc.T = 0; }
        }
      } else if (sc.st === 3 || (sc.st === 1 && c && c.on && c.arrived)) {
        if (sc.st !== 3) { sc.st = 3; sc.T = 0; }
        face(a, b.x, b.z, 0.15); face(b, a.x, a.z, 0.15); a.pose = 9; b.pose = 9;
        if (sc.T > 6) { sc.st = 9; sc.T = 0; }
      } else if (sc.st === 9) {                                   // calm down and part ways
        a.pose = 3; b.pose = 3; a.D = 2; b.D = 2;
        if (!sc.calm) { sc.calm = true; say(rnd() < 0.5 ? a : b, LINES.calm); }
        if (sc.T > 3) exitScene(sc, A);
      }
      // the peacemaker walks over, stands between them with arms out
      if (c && c.on && !sc.done) {
        if (!c.arrived) {
          const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
          const reached = S.moveOn(c, dt, 1.9, sMid);
          if (reached || hypot(c.x - mx, c.z - mz) < 1.2) {
            const nx = -(b.z - a.z), nz = b.x - a.x, nl = hypot(nx, nz) || 1;
            for (const sgn of [1, -1]) { const x = mx + nx / nl * 0.45 * sgn, z = mz + nz / nl * 0.45 * sgn; if (S.free(x, z)) { c.x = x; c.z = z; break; } }
            c.arrived = true; c.pinned = true; say(c, LINES.breakUp, 3); c.pose = 13; c.freq = 0; c.ry = Math.atan2(mx - c.x, mz - c.z);
            if (sc.st === 1 || sc.st === 2) { sc.st = 3; sc.T = 0; a.x = pA[0]; a.z = pA[1]; b.x = pB[0]; b.z = pB[1]; }
          }
        } else { c.pose = sc.st === 9 ? 3 : 13; c.D = 1; }
      }
    };
    return sc;
  }

  // ---------------------------------------------------------------- scene: friends meet, high five, quick chat
  function highFive() {
    const e = edgeNear(12, 40, (e) => e.L > 16);
    if (!e) return null;
    const A = take(2); if (!A) return null;
    const [a, b] = A;
    S.putOnEdge(a, e, e.L * 0.05, 1, 0.3); S.putOnEdge(b, e, e.L * 0.95, -1, -0.3);
    const meet = e.L * (0.4 + rnd() * 0.2);
    const sc = { kind: 'highfive', actors: A, st: 0, T: 0 };
    sc.update = (dt) => {
      sc.T += dt;
      if (sc.st === 0) {
        const ra = S.moveOn(a, dt, 1.3, meet - 0.4), rb = S.moveOn(b, dt, 1.3, meet + 0.4);
        if (ra && rb) { sc.st = 1; sc.T = 0; say(a, LINES.greet, 1.6); say(b, LINES.greet, 1.6); }
        if (sc.T > 30) exitScene(sc, A);
      } else if (sc.st === 1) {
        face(a, b.x, b.z, 0.3); face(b, a.x, a.z, 0.3);
        a.pose = b.pose = 3; a.D = b.D = sc.T < 1.1 ? 4 : 3;
        if (sc.T > 2) { sc.st = 2; sc.T = 0; }
      } else if (sc.st === 2) {
        face(a, b.x, b.z, 0.2); face(b, a.x, a.z, 0.2);
        const spk = Math.floor(sc.T / 2.8) % 2; a.D = spk ? 2 : 1; b.D = spk ? 1 : 2;
        if (sc.T > 2.8 && !sc.l1) { sc.l1 = true; S.chatLine(a); }
        if (sc.T > 5.6 && !sc.l2) { sc.l2 = true; S.chatLine(b); }
        if (sc.T > 8.5) exitScene(sc, A);
      }
    };
    return sc;
  }

  // ---------------------------------------------------------------- scene: wheels (skateboard / e-scooter) and runners
  function rider(kind) {
    const e = edgeNear(30, 90, (e) => e.hw >= 1, true);
    if (!e) return null;
    const A = take(1); if (!A) return null;
    const a = A[0];
    S.putOnEdge(a, e, rnd() * e.L, rnd() < 0.5 ? 1 : -1, 0.3);
    if (!S.randomRoute(a, 120)) { release(a); return null; }
    S.style(a, { pack: kind === 'run' ? 0.95 : 0.5, phone: 0 });
    const speed = kind === 'skate' ? 4.2 + rnd() : kind === 'scoot' ? 5.2 + rnd() : 3.3 + rnd() * 0.5;
    const sc = { kind, actors: A, T: 0, said: false };
    sc.update = (dt) => {
      sc.T += dt;
      const end = S.step(a, dt, speed, true);
      a.pose = kind === 'skate' ? 16 : kind === 'scoot' ? 17 : 1;
      a.freq = kind === 'run' ? (Math.PI * 2 * speed) / (2.2 * a.h) : 0;
      if (kind === 'skate') { a.ry = a.travel + Math.PI / 2; a.head = -1.35; a.y = S.pathY + 0.1; }
      else if (kind === 'scoot') { a.ry = a.travel; a.head = 0; a.y = S.pathY + 0.11; }
      if (!sc.said && a.dist < 9) { sc.said = true; if (rnd() < 0.6) say(a, kind === 'run' ? LINES.late : LINES.skate, 1.8); }
      if (end || (sc.T > 8 && a.dist > 110)) { sc.done = true; release(a); }
    };
    sc.draw = () => {
      if (!a.on || a.free) return;
      const fx = Math.sin(a.travel), fz = Math.cos(a.travel);
      if (kind === 'skate') P.skate.put(mat(a.x, S.pathY, a.z, a.travel + Math.PI / 2));
      else if (kind === 'scoot') P.scoot.put(mat(a.x + fx * 0.1, S.pathY, a.z + fz * 0.1, a.travel));
    };
    return sc;
  }

  // ---------------------------------------------------------------- scene: dog walker
  const DOG_COLS = [[0.85, 0.65, 0.35], [0.15, 0.12, 0.1], [0.95, 0.92, 0.85], [0.55, 0.35, 0.2], [0.7, 0.7, 0.72]];
  function dogWalker() {
    const e = edgeNear(25, 80, (e) => e.hw >= 0.9, true);
    if (!e) return null;
    const A = take(1); if (!A) return null;
    const a = A[0];
    S.putOnEdge(a, e, rnd() * e.L, rnd() < 0.5 ? 1 : -1, 0.2);
    if (!S.randomRoute(a, 150)) { release(a); return null; }
    S.style(a, { pack: 0.1, phone: 0.15 });
    const col = pick(DOG_COLS), dog = { x: a.x, z: a.z, ry: 0, stop: 0 };
    const sc = { kind: 'dog', actors: A, T: 0 };
    sc.update = (dt) => {
      sc.T += dt;
      const end = S.step(a, dt, 1.15, true);
      a.pose = 18; a.freq = (Math.PI * 2 * 1.15) / (1.45 * a.h);
      // dog trots a little ahead on the walker's left, inside the safe walkway
      const fx = Math.sin(a.travel), fz = Math.cos(a.travel);
      let tx = a.x + fx * 0.85 + fz * 0.55, tz = a.z + fz * 0.85 - fx * 0.55;
      if (!S.free(tx, tz)) { tx = a.x + fx * 0.9; tz = a.z + fz * 0.9; }
      const k = 1 - Math.exp(-6 * dt);
      dog.x += (tx - dog.x) * k; dog.z += (tz - dog.z) * k;
      let d = ang(a.travel - dog.ry); dog.ry += d * k;
      if (a.dist < 10 && rnd() < dt * 0.05) say(a, LINES.dog, 2);
      if (end || (sc.T > 8 && a.dist > 110)) { sc.done = true; release(a); }
    };
    sc.draw = () => {
      if (!a.on || a.free || a.dist > 90) return;
      P.dog.put(mat(dog.x, S.pathY, dog.z, dog.ry, 1, 1, 1), col[0], col[1], col[2]);
      // leash from the left hand to the collar
      const fx = Math.sin(a.travel), fz = Math.cos(a.travel);
      const hx = a.x + fz * 0.2 * a.g + fx * 0.32, hz = a.z - fx * 0.2 * a.g + fz * 0.32, hy = S.pathY + 0.98 * a.h;
      const cx = dog.x + Math.sin(dog.ry) * 0.3, cz = dog.z + Math.cos(dog.ry) * 0.3, cy = S.pathY + 0.56;
      const dx = cx - hx, dy = cy - hy, dz = cz - hz, L = hypot(dx, dy, dz);
      v3.set(hx, hy, hz); e3.set(-Math.asin(clamp(dy / L, -1, 1)), Math.atan2(dx, dz), 0, 'YXZ'); q.setFromEuler(e3); s3.set(1, 1, L);
      P.leash.put(m4.compose(v3, q, s3));
    };
    return sc;
  }

  // ---------------------------------------------------------------- scene: campus tour (guide walks backwards, stops at buildings)
  function tour() {
    const e = edgeNear(25, 80, (e) => e.latL + e.latR >= 1.25 && e.L > 8 && e.busy > 0.3, true);
    if (!e) return null;
    const n = hi ? 9 + Math.floor(rnd() * 4) : 6;
    const A = take(n + 1); if (!A) return null;
    const g = A[0], fol = A.slice(1);
    S.putOnEdge(g, e, rnd() * e.L, rnd() < 0.5 ? 1 : -1, 0);
    if (!S.randomRoute(g, 220, true)) { for (const a of A) release(a); return null; }
    S.style(g, { pack: 0, phone: 0, top: '#cfb991' });
    g.rd = 0;
    fol.forEach((a, i) => {
      S.copyRoute(a, g); a.rd = 0; a.gap = 2.2 + Math.floor(i / 3) * 1.0 + rnd() * 0.3; a.lane = ((i % 3) - 1) * 0.65 + (rnd() - 0.5) * 0.15;
      S.style(a, { pack: 0.25, phone: 0.2, older: i < 3 && rnd() < 0.7 });
    });
    const sc = { kind: 'tour', actors: A, st: 0, T: 0, nextStop: 25 + rnd() * 15 };
    const sp = 0.75;
    sc.update = (dt) => {
      sc.T += dt;
      if (sc.st === 0) {
        const end = S.step(g, dt, sp, true, 0);
        g.rd += sp * dt;
        g.pose = 15; g.freq = -(Math.PI * 2 * sp) / (1.3 * g.h); g.ry = g.travel + Math.PI; g.head = 0;
        if (sc.T > sc.nextStop) { sc.st = 1; sc.T = 0; sc.talk = S.tourLine(g.x, g.z); say(g, sc.talk, 4.5); }
        if (end) { exitScene(sc, A); return; }
      } else {
        g.pose = 3; g.D = 1; g.freq = 0;
        if (sc.T > 5 && !sc.t2) { sc.t2 = true; say(g, S.tourLine2(), 3.5); }
        if (sc.T > 10) { sc.st = 0; sc.T = 0; sc.nextStop = 30 + rnd() * 20; sc.t2 = false; }
      }
      for (const a of fol) {
        if (!a.on) continue;
        const target = g.rd - a.gap;
        if (sc.st === 0 || a.rd < target - 0.5) {
          const v = clamp(sp + 1.4 * (target - a.rd), 0, 1.5);
          S.step(a, dt, v, true, a.lane);
          a.rd += v * dt;
          a.pose = v > 0.12 ? 0 : 3; a.D = 2; a.freq = (Math.PI * 2 * Math.max(v, 0.4)) / (1.45 * a.h);
          if (v < 0.12) face(a, g.x, g.z, 0.1);
        } else { a.pose = 3; a.D = 2; a.freq = 0; face(a, g.x, g.z, 0.1); }
      }
    };
    // advance the guide (and the group behind) so they start strung out instead of stacked on one spot
    for (let k = 0; k < 90 && !sc.done; k++) sc.update(0.1);
    sc.T = 0;
    return sc;
  }

  // ---------------------------------------------------------------- scene: club members handing out flyers
  const flyerSpots = [];
  function flyers() {
    const e = edgeNear(15, 50, (e) => e.hw >= 1.5 && e.busy > 0.35 && Math.max(e.latL, e.latR) > 1.1);
    if (!e) return null;
    const A = take(2); if (!A) return null;
    const side = e.latL >= e.latR ? 1 : -1, off = (side > 0 ? e.latL : e.latR) * side;
    const s0 = e.L * (0.3 + rnd() * 0.4);
    const pts = [];
    for (const ds of [-1.0, 1.0]) { S.pointOn(e, s0 + ds, off * 0.95, pts); }
    for (let i = 0; i < 2; i++) if (!S.free(pts[2 * i], pts[2 * i + 1])) { for (const a of A) release(a); return null; }
    const top = pick(['#cfb991', '#1c1c1c', '#2a3550', '#9c2f2f', '#2f4a36']);
    A.forEach((a, i) => {
      a.x = pts[2 * i]; a.z = pts[2 * i + 1]; a.y = S.pathY; a.pose = 3; a.D = 6; a.on = true; a.pinned = true;
      S.style(a, { pack: 0, phone: 0, top }); a.talkable = true; a.club = true;
    });
    // face the walkway: the normal from the spot back to the centre line
    const cl = []; S.pointOn(e, s0, 0, cl);
    for (const a of A) a.ry = Math.atan2(cl[0] - a.x, cl[1] - a.z) + (rnd() - 0.5) * 0.4;
    const spot = { x: (pts[0] + pts[2]) / 2, z: (pts[1] + pts[3]) / 2, actors: A };
    flyerSpots.push(spot);
    const sc = { kind: 'flyers', actors: A, T: 0, life: 120 + rnd() * 120, nextLine: 3 };
    sc.update = (dt) => {
      sc.T += dt;
      for (const a of A) { a.D = a.talk ? 1 : 6; }
      if (sc.T > sc.nextLine) { sc.nextLine = sc.T + 6 + rnd() * 6; say(pick(A), LINES.flyer, 3); }
      if (sc.T > sc.life && !S.visible(spot.x, spot.z)) { sc.done = true; for (const a of A) release(a); flyerSpots.splice(flyerSpots.indexOf(spot), 1); }
    };
    return sc;
  }

  // ---------------------------------------------------------------- lawn games (persistent while the player is near a mall)
  const lawns = S.lawnAreas();      // [{ name, ring, holes, bb, cx, cz }]
  const games = [];
  function lawnGame(L, kind) {
    const spot = S.lawnSpot(L, kind === 'catch' ? 6 : 2.5);
    if (!spot) return null;
    if (kind === 'catch') {
      const A = take(2); if (!A) return null;
      for (let tr = 0; tr < 12; tr++) {
        const a0 = rnd() * 6.28, D = 9 + rnd() * 4, bx = spot[0] + Math.sin(a0) * D, bz = spot[1] + Math.cos(a0) * D;
        if (!S.lawnOK(L, bx, bz)) continue;
        const [a, b] = A;
        a.x = spot[0]; a.z = spot[1]; b.x = bx; b.z = bz; a.y = b.y = 0;
        a.pose = 5; b.pose = 6; a.ry = a0; b.ry = a0 + Math.PI; a.D = D; b.D = 0; a.ph0 = b.ph0 = rnd() * 6;
        S.style(a, { pack: 0, phone: 0 }); S.style(b, { pack: 0, phone: 0 });
        if (rnd() < 0.55) a.bits |= 256;                          // football instead of a disc
        a.on = b.on = true; a.pinned = b.pinned = true;
        return { kind, actors: A, L, T: 0 };
      }
      for (const a of A) release(a);
      return null;
    }
    const n = 3 + (rnd() < 0.5 ? 1 : 0);
    const A = take(n); if (!A) return null;
    const pos = [];
    for (let i = 0; i < n; i++) { const th = (i / n) * 6.28 + rnd() * 0.3, r = 1.1; pos.push([spot[0] + Math.cos(th) * r, spot[1] + Math.sin(th) * r]); }
    if (!pos.every((p) => S.lawnOK(L, p[0], p[1]))) { for (const a of A) release(a); return null; }
    A.forEach((a, i) => { a.x = pos[i][0]; a.z = pos[i][1]; a.y = 0; a.pose = 14; a.ry = Math.atan2(spot[0] - a.x, spot[1] - a.z); a.on = true; a.pinned = true; S.style(a, { pack: 0, phone: 0 }); });
    return { kind, actors: A, L, T: 0, sack: { from: 0, to: 1, t0: 0, dur: 0.9, cx: spot[0], cz: spot[1] } };
  }
  const gameFoot = (a) => [a.x + Math.sin(a.ry) * 0.25, a.z + Math.cos(a.ry) * 0.25];
  function updateGames(dt, env) {
    const weather = env.weather || 'clear', hour = env.hour ?? 12;
    const ok = (weather === 'clear' || weather === 'cloudy') && hour >= 9.5 && hour < 18.5 && (env.snow || 0) < 0.3;
    for (const L of lawns) {
      const near = hypot(L.cx - S.px, L.cz - S.pz) < L.r + 140;
      if (near && ok && !L.games) {
        L.games = [];
        const warm = S.warm, nCatch = warm ? (hi ? 3 : 2) : 1, nHacky = warm ? (hi ? 2 : 1) : (rnd() < 0.6 ? 1 : 0);
        for (let i = 0; i < nCatch; i++) { const gm = lawnGame(L, 'catch'); if (gm) L.games.push(gm); }
        for (let i = 0; i < nHacky; i++) { const gm = lawnGame(L, 'hacky'); if (gm) L.games.push(gm); }
      } else if (L.games && (!near || !ok)) {
        const vis = L.games.some((gm) => gm.actors.some((a) => a.inView));
        if (!near || !vis) { for (const gm of L.games) for (const a of gm.actors) release(a); L.games = null; }
      }
      if (!L.games) continue;
      for (const gm of L.games) {
        gm.T += dt;
        if (gm.kind === 'hacky') {
          const s = gm.sack, A = gm.actors, n = A.length, tt = t;
          if (tt > s.t0 + s.dur) { s.from = s.to; let nx = Math.floor(rnd() * (n - 1)); if (nx >= s.from) nx++; s.to = nx; s.t0 = tt; s.dur = 0.8 + rnd() * 0.35; if (rnd() < 0.04 && A[0].dist < 15) say(pick(A), LINES.hacky, 1.6); }
          // the receiver's kick lands as the sack arrives; the others stay put
          for (let i = 0; i < n; i++) {
            const a = A[i], z = a.ph0;
            a.D = i === s.to ? (((s.t0 + s.dur + z) / 2.4 - 0.08) % 1 + 1) % 1 : (((tt + z) / 2.4 - 0.5) % 1 + 1) % 1;
          }
        } else if (gm.actors[0].dist < 14 && rnd() < dt * 0.04) say(pick(gm.actors), LINES.catchA, 1.5);
      }
    }
  }
  function drawGames() {
    for (const L of lawns) if (L.games) for (const gm of L.games) {
      if (gm.kind !== 'hacky' || gm.actors[0].dist > 70) continue;
      const s = gm.sack, A = gm.actors, u = clamp((t - s.t0) / s.dur, 0, 1);
      const [x0, z0] = gameFoot(A[s.from]), [x1, z1] = gameFoot(A[s.to]);
      const x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u, y = 0.32 + 1.1 * 4 * u * (1 - u);
      P.sack.put(mat(x, y, z, t * 5));
    }
  }

  // ---------------------------------------------------------------- director
  let dirT = 3, nScenes = 0;
  const KINDS = [
    ['papers', 1.0, () => papers()], ['argue', 0.7, () => argue(false)], ['scuffle', 0.35, () => argue(true)], ['highfive', 1.0, () => highFive()],
    ['skate', 0.9, () => rider('skate')], ['scoot', 0.8, () => rider('scoot')], ['run', 0.7, () => rider('run')], ['dog', 0.8, () => dogWalker()],
    ['tour', 0.35, () => tour()], ['flyers', 0.5, () => flyers()],
  ];
  const counts = {};
  function director(dt, env) {
    dirT -= dt;
    if (dirT > 0) return;
    dirT = 2.5 + rnd() * 3;
    const hour = env.hour ?? 12, w = env.weather || 'clear';
    const day = hour >= 7.5 && hour < 22, wet = w === 'rain' || w === 'storm' || w === 'snow';
    const live = scenes.filter((s) => !s.done && s.kind !== 'flyers').length;
    const maxS = hi ? 6 : S.med ? 4 : 2;
    if (live >= maxS || S.dens < 0.05) return;
    const kinds = KINDS.filter(([k]) => {
      if (!day && (k === 'tour' || k === 'flyers' || k === 'papers')) return false;
      if (wet && (k === 'skate' || k === 'scoot' || k === 'flyers' || k === 'tour' || k === 'dog')) return false;
      if (k === 'tour' && !(hour >= 9.5 && hour < 16.5)) return false;
      if (k === 'flyers' && (scenes.filter((s) => s.kind === 'flyers' && !s.done).length >= (hi ? 2 : 1) || hour > 17)) return false;
      if ((k === 'tour') && scenes.some((s) => s.kind === 'tour' && !s.done)) return false;
      return true;
    });
    let sum = 0; for (const k of kinds) sum += k[1];
    let r = rnd() * sum;
    for (const k of kinds) { r -= k[1]; if (r <= 0) { const sc = k[2](); if (sc) { scenes.push(sc); nScenes++; counts[k[0]] = (counts[k[0]] || 0) + 1; } break; } }
  }

  function update(dt, env) {
    t = env.elapsed || 0;
    director(dt, env);
    for (const sc of scenes) if (!sc.done) sc.update(dt);
    // leaving actors: walk off, released once out of sight / inside
    for (const a of actors) if (!a.free && !a.scene && a.leaving) {
      a.exitT += dt;
      const end = S.step(a, dt, a.speed || 1.25, true);
      a.pose = a.speed > 2.5 ? 1 : 0; a.D = 0; a.freq = (Math.PI * 2 * (a.speed || 1.25)) / ((a.speed > 2.5 ? 2.2 : 1.45) * a.h);
      if (end || a.hiddenNow || (a.exitT > 4 && a.dist > 60 && !a.inView) || a.exitT > 90) release(a);
    }
    for (let i = scenes.length - 1; i >= 0; i--) if (scenes[i].done) { for (const a of scenes[i].actors) if (!a.free && !a.leaving) release(a); scenes.splice(i, 1); }
    updateGames(dt, env);
    // passers-by occasionally stop for a flyer
    for (const sp of flyerSpots) S.flyerPass(sp, dt);
    // props
    for (const k in P) P[k].begin();
    for (const sc of scenes) if (sc.draw) sc.draw();
    drawGames();
    for (const k in P) P[k].end();
  }
  for (const a of actors) a.scene = null;
  return {
    update, actors, flyerSpots,
    stats: () => ({ live: scenes.length, started: nScenes, byKind: counts, freeActors: actors.filter((a) => a.free).length }),
    debugStart: (k) => { const e = KINDS.find((x) => x[0] === k); const sc = e && e[2](); if (sc) { scenes.push(sc); nScenes++; } return !!sc; },
    scenes,
  };
}
