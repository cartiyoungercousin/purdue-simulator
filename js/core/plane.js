// Flyable Purdue Aviation trainer (gadget 5, or [E] Fly out at KLAF).
//
// Arcade "mouse-aim" flight: the plane banks and pitches to fly where the camera looks. Keyboard-only also works
// (A/D bank-turn, arrows pitch). W/S throttle, Shift boost, Space wheel brakes, E get out (stopped on the ground),
// V cockpit / chase view, 1-4 bail out into that gadget (3 mid-air = glider bail-out).
// Rotate at ~55 kt, stall below ~45 kt, cruise ~115 kt, boosted ~140 kt (Shift: afterburner-style turbo FX). Crash on hard landings / hitting buildings.
//
//   createPlane(ctx, player) -> api (also player.plane, ctx.plane)
//   api.spawnAt({ x, z, y = ground, yaw, speed = 0, throttle = 0 })   e.g. the KLAF runway 28 threshold
import * as THREE from 'three';
import { createPlaneModel } from './plane_model.js';

const G = 9.81;
const V_STALL = 23, V_ROTATE = 28, KT = 1.94384, FT = 3.28084;
// thrust tapers with airspeed (THRUST * (1 - min(v / V_TAPER, 0.6))) against DRAG * v^2:
// level cruise ≈ 59 m/s (115 kt), Shift boost ≈ 71 m/s (138 kt); was 51 / 61 m/s. Takeoff roll is a little shorter.
const THRUST = 12.5, BOOST = 19, DRAG = 0.00195, V_TAPER = 130;
const ROLL_MAX = 1.15, PITCH_MAX = 1.2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// ------------------------------------------------------------------ turbo FX
// World-space camera-facing ribbon (wingtip vortices / exhaust heat haze). Points are pushed by distance travelled
// and age out over `life` seconds; per-point intensity lets a trail dissipate naturally after the boost ends.
function makeRibbon(scene, { n = 56, life = 1.6, width = 0.18, color = [1, 1, 1], spacing = 2.2, haze = 0 } = {}) {
  const pos = new Float32Array(n * 2 * 3), tan = new Float32Array(n * 2 * 3), side = new Float32Array(n * 2), age = new Float32Array(n * 2), inten = new Float32Array(n * 2);
  const P = new Float32Array(n * 3), T = new Float32Array(n * 3), born = new Float64Array(n), I = new Float32Array(n);
  for (let i = 0; i < n; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; born[i] = -1e9; }
  const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), aTan = new THREE.BufferAttribute(tan, 3).setUsage(THREE.DynamicDrawUsage);
  const aAge = new THREE.BufferAttribute(age, 1).setUsage(THREE.DynamicDrawUsage), aInt = new THREE.BufferAttribute(inten, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aTan', aTan); geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geo.setAttribute('aAge', aAge); geo.setAttribute('aInt', aInt); geo.setIndex(idx);
  const U = { uWidth: { value: width }, uCol: { value: new THREE.Color(...color) }, uTime: { value: 0 }, uHaze: { value: haze } };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    blending: haze ? THREE.NormalBlending : THREE.AdditiveBlending,
    vertexShader: `uniform float uWidth, uTime, uHaze; attribute vec3 aTan; attribute float aSide, aAge, aInt;
      varying float vA, vS;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 t = (modelViewMatrix * vec4(aTan, 0.0)).xyz;
        vec3 s = cross(normalize(t + vec3(1e-5)), normalize(-mv.xyz));
        float w = uWidth * (0.3 + 1.8 * aAge);
        float wob = uHaze * sin(uTime * 23.0 + aAge * 40.0) * 0.35 * w;
        mv.xyz += normalize(s + vec3(1e-6)) * (aSide * w + wob);
        vA = aInt * (1.0 - aAge) * (1.0 - aAge) * smoothstep(0.0, 0.05, aAge);
        vS = aSide;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uCol; uniform float uHaze, uTime; varying float vA, vS;
      void main(){
        float edge = 1.0 - vS * vS;
        float a = vA * edge;
        if (uHaze > 0.0) a *= 0.55 + 0.45 * sin(vS * 9.0 + uTime * 31.0);   // shimmering bands
        if (a < 0.002) discard;
        gl_FragColor = uHaze > 0.0 ? vec4(uCol, a) : vec4(uCol * a, 1.0);
      }`,
  }));
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 8; mesh.name = 'plane-trail';
  scene.add(mesh);
  const R = new Float64Array(3); // 0 time, 1 any alive, 2 have head
  function writeAll() {
    const now = R[0]; let alive = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.min(1, (now - born[i]) / life), k = I[i] * (a < 1 ? 1 : 0);
      if (k > 0.001) alive = 1;
      for (let s = 0; s < 2; s++) {
        const v = i * 2 + s;
        pos[v * 3] = P[i * 3]; pos[v * 3 + 1] = P[i * 3 + 1]; pos[v * 3 + 2] = P[i * 3 + 2];
        tan[v * 3] = T[i * 3]; tan[v * 3 + 1] = T[i * 3 + 1]; tan[v * 3 + 2] = T[i * 3 + 2];
        age[v] = a; inten[v] = k;
      }
    }
    R[1] = alive; mesh.visible = alive > 0;
    aPos.needsUpdate = aTan.needsUpdate = aAge.needsUpdate = aInt.needsUpdate = true;
  }
  return {
    mesh,
    // feed the emitter's world position every frame with the current intensity 0..1
    update(dt, x, y, z, intensity) {
      R[0] += dt; U.uTime.value = R[0] % 1000;
      if (!R[2]) { for (let i = 0; i < n; i++) { P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; } R[2] = 1; }
      const dx = x - P[3], dy = y - P[4], dz = z - P[5], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > spacing * spacing) { // shift back, new head
        P.copyWithin(3, 0, (n - 1) * 3); T.copyWithin(3, 0, (n - 1) * 3); born.copyWithin(1, 0, n - 1); I.copyWithin(1, 0, n - 1);
        if (d2 > 400) { for (let i = 1; i < n; i++) I[i] = 0; } // teleport: drop the old trail
      }
      // head follows the emitter exactly; its tangent = direction to the previous point
      const tx = x - P[3], ty = y - P[4], tz = z - P[5], tl = Math.hypot(tx, ty, tz) || 1;
      P[0] = x; P[1] = y; P[2] = z; T[0] = tx / tl; T[1] = ty / tl; T[2] = tz / tl; born[0] = R[0]; I[0] = intensity;
      if (T[3] === 0 && T[4] === 0 && T[5] === 0) { T[3] = T[0]; T[4] = T[1]; T[5] = T[2]; }
      if (intensity > 0.001 || R[1]) writeAll();
    },
    reset() { R[2] = 0; I.fill(0); mesh.visible = false; R[1] = 0; },
  };
}

// afterburner-style exhaust flames (two stubs under the cowling) + heat glow sprites, children of the airframe
function makeExhaust(model) {
  const group = new THREE.Group(); group.name = 'plane-exhaust';
  const geo = new THREE.ConeGeometry(1, 1, 12, 6, true).translate(0, 0.5, 0).rotateX(Math.PI / 2); // base at 0, tip at +z
  const U = { uTime: { value: 0 }, uBoost: { value: 0 }, uPow: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `uniform float uTime; varying float vT; varying float vF;
      void main(){
        vT = position.z;
        vec3 p = position;
        float fl = 1.0 + 0.12 * sin(uTime * 61.0 + p.z * 9.0) + 0.08 * sin(uTime * 97.0);
        p.xy *= (1.0 - 0.25 * vT) * fl;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uTime, uBoost, uPow; varying float vT; varying float vF;
      void main(){
        float t = vT;
        vec3 col = mix(vec3(0.55, 0.75, 1.3), vec3(1.25, 0.8, 0.35), smoothstep(0.05, 0.35, t));
        col = mix(col, vec3(1.0, 0.3, 0.06), smoothstep(0.45, 0.95, t));
        float diamonds = 0.75 + 0.25 * cos(t * 26.0 - uTime * 4.0) * uBoost;
        float a = pow(1.0 - t, 1.3) * smoothstep(0.0, 0.05, t) * pow(vF, 1.2) * uPow * diamonds;
        gl_FragColor = vec4(col * a * 1.6, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  // glow sprite texture
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  if (g) { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,210,140,0.75)'); gr.addColorStop(0.6, 'rgba(255,120,30,0.22)'); gr.addColorStop(1, 'rgba(255,80,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const flames = [], sprites = [];
  const stubMat = new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.5, metalness: 0.7, emissive: 0xff5a10, emissiveIntensity: 0 });
  const stubGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.22, 10, 1, true).rotateX(Math.PI / 2);
  for (const s of [-1, 1]) {
    const x = s * 0.3, y = -0.5, z = -2.62;
    const stub = new THREE.Mesh(stubGeo, stubMat); stub.position.set(x, y, z); stub.rotation.x = 0.12; group.add(stub);
    const f = new THREE.Mesh(geo, mat); f.position.set(x, y - 0.012, z + 0.1); f.rotation.x = 0.12; f.frustumCulled = false; f.renderOrder = 7; f.visible = false;
    group.add(f); flames.push(f);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(1.6, 0.9, 0.5), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
    sp.position.set(x, y - 0.02, z + 0.2); sp.renderOrder = 7; sp.visible = false; group.add(sp); sprites.push(sp);
  }
  model.body.add(group);
  return {
    U,
    update(dt, rpm, boost, t) {
      U.uTime.value = t % 1000; U.uBoost.value = boost;
      const pow = 0.12 * Math.max(0, rpm - 0.55) / 0.45 + 0.95 * boost;
      U.uPow.value = Math.min(1.1, pow);
      const len = 0.25 + 0.25 * rpm + 1.7 * boost, w = 0.06 + 0.07 * boost;
      const on = pow > 0.01;
      const fl = 0.9 + 0.1 * Math.sin(t * 53) * Math.sin(t * 37 + 1.1);
      for (const f of flames) { f.visible = on; f.scale.set(w, w, len * fl); }
      for (const sp of sprites) { sp.visible = on; const k = (0.25 + 0.9 * boost) * fl; sp.scale.set(k, k, 1); sp.material.opacity = Math.min(1, pow); }
      stubMat.emissiveIntensity = 0.4 * rpm + 3.5 * boost;
    },
  };
}

export function createPlane(ctx, player) {
  const model = createPlaneModel({ tail: 'N522PU', scheme: 'purdue' });
  const root = model.group; root.visible = false; root.name = 'player-plane';
  ctx.scene.add(root);
  // simple cockpit: instrument panel + glare shield (seen in first person)
  {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 0.06), new THREE.MeshStandardMaterial({ color: '#1d1f22', roughness: 0.7 }));
    panel.position.set(0, 0.32, -1.78); panel.rotation.x = -0.25; model.body.add(panel);
    const scr = new THREE.MeshBasicMaterial({ color: '#16304a' });
    for (const x of [-0.27, 0.27]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.24), scr); s.position.set(x, 0.33, -1.745); s.rotation.x = -0.25; model.body.add(s); }
    const shield = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.3), panel.material); shield.position.set(0, 0.5, -1.86); model.body.add(shield);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.05), panel.material); yoke.position.set(-0.24, 0.3, -1.45); model.body.add(yoke);
    model.cockpit = [panel, shield, yoke];
    model.cockpit.forEach((m) => { m.visible = false; });
  }
  // turbo FX: exhaust flames + glow, wingtip vortex trails, exhaust heat-haze ribbon
  const exhaust = makeExhaust(model);
  const trails = {
    l: makeRibbon(ctx.scene, { n: 60, life: 1.8, width: 0.05, color: [0.85, 0.88, 0.95], spacing: 2.5 }),
    r: makeRibbon(ctx.scene, { n: 60, life: 1.8, width: 0.05, color: [0.85, 0.88, 0.95], spacing: 2.5 }),
    h: makeRibbon(ctx.scene, { n: 28, life: 0.7, width: 0.32, color: [0.62, 0.6, 0.58], spacing: 1.6, haze: 1 }),
  };
  const TIP_L = new THREE.Vector3(-6.1, -0.08, -0.45), TIP_R = new THREE.Vector3(6.1, -0.08, -0.45), HAZE = new THREE.Vector3(0, -0.62, -1.9);
  const _tp = new THREE.Vector3();

  // ---------------------------------------------------------------- HUD (own DOM, bottom-left above the hotbar)
  const hud = document.createElement('div');
  hud.className = 'pu-plane-hud';
  hud.innerHTML = `<style>
    .pu-plane-hud{position:fixed;right:18px;top:50%;transform:translateY(-54%);display:none;grid-template-columns:1fr 1fr;gap:10px;padding:16px;color:#f6efdc;pointer-events:none;z-index:6;border-radius:14px;
      background:radial-gradient(circle at 9px 9px,#8d8877 0 3px,#0000 3.6px),radial-gradient(circle at calc(100% - 9px) 9px,#8d8877 0 3px,#0000 3.6px),radial-gradient(circle at 9px calc(100% - 9px),#8d8877 0 3px,#0000 3.6px),radial-gradient(circle at calc(100% - 9px) calc(100% - 9px),#8d8877 0 3px,#0000 3.6px),linear-gradient(160deg,#4a463d,#2f2c26);
      box-shadow:0 10px 24px #1a0f0580,inset 0 1px 0 #ffffff30,inset 0 -2px 0 #0006}
    .pu-plane-hud.on{display:grid}
    .pu-root.is-menu .pu-plane-hud,.pu-root.is-hud-hidden .pu-plane-hud,.pu-root.is-menu .pu-plane-aim,.pu-root.is-hud-hidden .pu-plane-aim,.pu-root.is-menu .pu-plane-nose,.pu-root.is-hud-hidden .pu-plane-nose{display:none!important}
    body.pu-plane-on .pu-air{display:none!important}
    .pu-plane-hud .c{position:relative;width:98px;height:98px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;border:3px solid #171310;box-shadow:0 0 0 2px #9a917c,inset 0 3px 8px #000c;
      background:radial-gradient(circle,#1b1815 0 63%,#0000 64%),repeating-conic-gradient(from -2deg,#f6efdc 0 4deg,#1b1815 4deg 30deg)}
    .pu-plane-hud .c i{position:absolute;left:50%;top:50%;width:4px;height:42px;margin:-42px 0 0 -2px;transform-origin:50% 100%;transform:rotate(var(--n,0deg));background:linear-gradient(#e8a02c 0 32%,#0000 32%);border-radius:2px;transition:transform .12s linear}
    .pu-plane-hud .c span{font:700 10px/1 var(--sign);color:#cfb991}.pu-plane-hud .c b{font:800 21px/1.12 var(--sign);font-variant-numeric:tabular-nums}.pu-plane-hud .c small{font:600 9.5px/1 var(--sign);color:#cdc3aa}
    .pu-plane-hud .thr{grid-column:1/-1;display:flex;align-items:center;gap:9px;font:700 11px/1 var(--sign);color:#cfb991}.pu-plane-hud .thr b{color:#f6efdc;font-size:14px;min-width:3em;text-align:right}
    .pu-plane-hud .bar{flex:1;height:14px;padding:2px;background:#171310;border-radius:4px;box-shadow:inset 0 2px 4px #000}
    .pu-plane-hud .bar u{display:block;height:100%;width:0;border-radius:2px;background:repeating-linear-gradient(90deg,#e8b12c 0 7px,#c98f18 7px 9px)}
    .pu-plane-hud .thr em{font-style:normal;color:#ff9b3d}
    .pu-plane-hud .warn{position:fixed;right:18px;top:-44px;padding:7px 16px 5px;font:400 21px/1 var(--varsity);color:#fff6e4;background:#b3341f;border:2px solid #fff6e4;border-radius:5px;transform:rotate(-2deg);display:none}
    .pu-plane-aim{position:fixed;left:50%;top:50%;width:30px;height:30px;margin:-15px 0 0 -15px;border:3px solid #fff8e6;border-radius:50%;pointer-events:none;display:none;z-index:6;box-shadow:0 0 0 1.5px #241e19b0,inset 0 0 0 1.5px #241e19b0}
    .pu-plane-nose{position:fixed;left:0;top:0;width:14px;height:14px;margin:-7px 0 0 -7px;pointer-events:none;display:none;z-index:6}
    .pu-plane-nose:before,.pu-plane-nose:after{content:'';position:absolute;background:#e8b12c;box-shadow:0 0 0 1.2px #241e19}
    .pu-plane-nose:before{left:5.5px;top:0;width:3px;height:14px}.pu-plane-nose:after{top:5.5px;left:0;width:14px;height:3px}
  </style>
  <div class="c" data-c="spd"><i></i><span>airspeed</span><b data-k="spd">0</b><small>knots</small></div>
  <div class="c" data-c="alt"><i></i><span>altitude</span><b data-k="alt">0</b><small>feet</small></div>
  <div class="c" data-c="vs"><i></i><span>climb</span><b data-k="vs">0</b><small>ft / min</small></div>
  <div class="c" data-c="hdg"><i></i><span>heading</span><b data-k="hdg">0</b><small>degrees</small></div>
  <div class="thr">throttle <em data-k="boost"></em><div class="bar"><u data-k="bar"></u></div><b data-k="thr">0%</b></div>
  <div class="warn" data-k="warn">Stall! Nose down!</div>`;
  const hudRoot = document.querySelector('.pu-root') || document.body;
  hudRoot.appendChild(hud);
  const aim = document.createElement('div'); aim.className = 'pu-plane-aim'; hudRoot.appendChild(aim);
  const nose = document.createElement('div'); nose.className = 'pu-plane-nose'; hudRoot.appendChild(nose);
  const H = {}; hud.querySelectorAll('[data-k]').forEach((e) => { H[e.dataset.k] = e; });
  let hudT = 0;

  // ---------------------------------------------------------------- engine sound (lazy WebAudio)
  const snd = { on: false };
  function ensureSound() {
    const A = ctx.audio; if (!A?.ac || snd.on) return; const ac = A.ac;
    const out = ac.createGain(); out.gain.value = 0; out.connect(A.sfx || A.master || ac.destination);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.7; lp.connect(out);
    const o1 = ac.createOscillator(); o1.type = 'sawtooth'; const o2 = ac.createOscillator(); o2.type = 'square';
    const g1 = ac.createGain(); g1.gain.value = 0.5; const g2 = ac.createGain(); g2.gain.value = 0.22;
    o1.connect(g1).connect(lp); o2.connect(g2).connect(lp);
    // prop "thrum": amplitude modulation at blade-pass frequency
    const am = ac.createGain(); am.gain.value = 0.75; lp.disconnect(); lp.connect(am).connect(out);
    const lfo = ac.createOscillator(); lfo.type = 'sine'; const lg = ac.createGain(); lg.gain.value = 0.25; lfo.connect(lg).connect(am.gain);
    // wind noise
    const n = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ns = ac.createBufferSource(); ns.buffer = n; ns.loop = true;
    const nf = ac.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 700; nf.Q.value = 0.5;
    const ng = ac.createGain(); ng.gain.value = 0; ns.connect(nf).connect(ng).connect(A.sfx || A.master || ac.destination);
    // boost layer: low afterburner roar + airy whoosh (noise), both silent until Shift
    const rf = ac.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 260; rf.Q.value = 0.9;
    const rg = ac.createGain(); rg.gain.value = 0; ns.connect(rf).connect(rg).connect(A.sfx || A.master || ac.destination);
    const wf = ac.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 1300; wf.Q.value = 0.6;
    const wg = ac.createGain(); wg.gain.value = 0; ns.connect(wf).connect(wg).connect(A.sfx || A.master || ac.destination);
    o1.start(); o2.start(); lfo.start(); ns.start();
    Object.assign(snd, { on: true, ac, out, lp, o1, o2, lfo, ng, nf, rg, rf, wg, wf });
  }
  function updateSound(active, rpm01, airspeed, boost = 0) {
    if (!snd.on) { if (active) ensureSound(); if (!snd.on) return; }
    const t = snd.ac.currentTime, k = 0.08;
    const f = 34 + rpm01 * 62; // ~2000-2700 rpm feel
    snd.o1.frequency.setTargetAtTime(f, t, k); snd.o2.frequency.setTargetAtTime(f * 0.5, t, k);
    snd.lfo.frequency.setTargetAtTime(f * 1.5, t, k);
    snd.lp.frequency.setTargetAtTime(500 + rpm01 * 1400, t, k);
    const first = player.mode === 'first';
    snd.out.gain.setTargetAtTime(active ? (0.05 + rpm01 * 0.09) * (first ? 1.15 : 0.85) : 0, t, active ? 0.1 : 0.25);
    snd.ng.gain.setTargetAtTime(active ? clamp((airspeed - 10) / 60, 0, 1) * 0.05 : 0, t, 0.2);
    snd.nf.frequency.setTargetAtTime(400 + airspeed * 12, t, 0.2);
    const b = active ? boost : 0;
    snd.rg.gain.setTargetAtTime(b * 0.16, t, b > 0.05 ? 0.15 : 0.3);
    snd.rf.frequency.setTargetAtTime(180 + b * 220, t, 0.2);
    snd.wg.gain.setTargetAtTime(b * 0.05, t, 0.2);
    snd.wf.frequency.setTargetAtTime(900 + airspeed * 14, t, 0.2);
  }

  // ---------------------------------------------------------------- state
  const S = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, rpm: 0, onGround: true, sink: 0, stall: false, crashT: 0, brake: false, boostT: 0, boostOn: false, fxT: 0,
  };
  const _f = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3();
  const fwdOf = (yaw, pitch, out) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const col = () => player.col;
  const groundAt = (x, z, y) => col().groundAt(x, z, y, 1.2);

  // airframe probe points (local, relative to the ground point under the main wheels): nose, wingtips, tail, fin top
  const PROBES = [[0, 1.2, -4.1], [5.9, 1.0, -0.5], [-5.9, 1.0, -0.5], [0, 1.35, 3.9], [0, 2.6, 3.6], [2.8, 0.9, -0.6], [-2.8, 0.9, -0.6], [0, 1.2, -2]];
  function hitsSolid() {
    _e.set(S.pitch, S.yaw, S.roll); _q.setFromEuler(_e);
    for (const [x, y, z] of PROBES) {
      _p.set(x, y, z).applyQuaternion(_q).add(S.pos);
      if (col().solidAt(_p.x, _p.y, _p.z)) return true;
    }
    return false;
  }
  function roomToPark(x, y, z, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [lx, , lz] of PROBES) { const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c; if (col().solidAt(wx, y + 1.0, wz) || col().solidAt(wx, y + 2.2, wz)) return false; }
    return true;
  }

  const api = {
    model, state: S,
    get active() { return player.flying; },
    // board the plane where the player stands (gadget 5) or at an explicit spot
    enter(opt = {}) {
      ctx.interiors?.leaveSilently?.();
      const air = opt.speed != null ? opt.speed > V_STALL
        : opt.x != null ? (opt.y != null && opt.y - groundAt(opt.x, opt.z, opt.y) > 3) // explicit spot (KLAF fly-out): on the ground unless told otherwise
        : !player.grounded && player.pos.y - groundAt(player.pos.x, player.pos.z, player.pos.y) > 3;
      // pressing 5 on the ramp at KLAF would aim you at the parked fleet, so you get towed out to the runway instead
      const kl = ctx.data?.landmarks?.airport, rwy = ctx.airport?.flyOut?.rwy28;
      const towed = !air && opt.x == null && kl && rwy && Math.hypot(player.pos.x - kl.x, player.pos.z - kl.z) < 700;
      if (towed) opt = { ...rwy, speed: 0, throttle: 0 };
      let x = opt.x ?? player.pos.x, z = opt.z ?? player.pos.z, yaw = opt.yaw ?? player.yaw, y;
      if (air) {
        y = opt.y ?? Math.max(player.pos.y, groundAt(x, z, 1e4) + 40);
        S.speed = opt.speed ?? Math.max(42, Math.hypot(player.vel.x, player.vel.z));
        S.throttle = opt.throttle ?? 0.75; S.onGround = false;
      } else {
        y = opt.y ?? groundAt(x, z, player.pos.y + 0.5);
        S.speed = opt.speed ?? 0; S.throttle = opt.throttle ?? 0; S.onGround = true;
        if (opt.x == null && !roomToPark(x, y, z, yaw)) { // no room for an 11.7 m wingspan here: air start overhead instead
          y = Math.max(y, 0) + 160; S.speed = 45; S.throttle = 0.8; S.onGround = false;
          ctx.ui?.toast?.('No room to park a plane here, so you get an air start. Fly where you look!', 4);
        }
      }
      S.pos.set(x, y, z); S.yaw = yaw; S.pitch = S.onGround ? 0 : 0.02; S.roll = 0; S.sink = 0; S.stall = false; S.rpm = S.throttle;
      fwdOf(S.yaw, S.pitch, S.vel).multiplyScalar(S.speed);
      player.flying = true; player.gliding = false;
      player.yaw = yaw; player.pitch = S.onGround ? -0.08 : 0;
      player.pos.copy(S.pos);
      root.visible = true;
      hud.classList.add('on'); document.body.classList.add('pu-plane-on');
      ensureSound();
      if (towed) ctx.ui?.toast?.('Towed you out to Runway 28. Hold W for throttle, then look up at 55 knots.', 7);
      else if (S.onGround) ctx.ui?.toast?.('Cleared for takeoff! Hold W for throttle, then look up at 55 knots.', 7);
      else ctx.ui?.toast?.('You have the plane. Fly where you look, and press 3 if you need to bail out.', 5);
      player.events.push('deploy');
    },
    // leave the plane. bail: keep momentum (glider/jetpack/walk mid-air); silent: no toast (fast travel)
    exit({ silent = false } = {}) {
      if (!player.flying) return;
      player.flying = false;
      for (const k in trails) trails[k].reset(); S.boostT = 0; S.boostOn = false;
      root.visible = false; hud.classList.remove('on'); document.body.classList.remove('pu-plane-on'); aim.style.display = 'none'; nose.style.display = 'none'; H.warn.style.display = 'none';
      if (S.onGround) {
        // step out beside the left wing root
        const c = Math.cos(S.yaw), s = Math.sin(S.yaw);
        player.pos.set(S.pos.x - 2.2 * c, S.pos.y, S.pos.z + 2.2 * s);
        player.pos.y = col().groundAt(player.pos.x, player.pos.z, S.pos.y + 0.5);
        player.vel.set(0, 0, 0); player.grounded = true;
      } else {
        player.pos.copy(S.pos).y += 0.6; player.vel.copy(S.vel); player.grounded = false;
      }
      player.facing = S.yaw;
      if (player.gadget === 'plane') { player.gadget = 'walk'; player._syncGadgetVisibility?.(); player.onGadgetChange?.('walk'); }
      if (!silent && S.onGround) ctx.ui?.toast?.('Shut down and parked. Press 5 for another plane any time.', 3);
      updateSound(false, 0, 0);
    },
    tryExit() {
      if (!player.flying) return;
      if (S.onGround && S.speed < 4) api.exit();
      else ctx.ui?.toast?.(S.onGround ? 'Whoa, stop first. Space is the brakes.' : 'Long way down! Press 3 for the glider or 2 for the jetpack.', 2.5);
    },
    spawnAt(o = {}) {
      if (player.driving) player.vehicle?.exit(false);
      if (player.flying) api.exit({ silent: true });
      player.setGadget('plane', o);
    },
    crash(strength = 1) {
      player.events.push('crash:' + clamp(strength, 0, 1).toFixed(2));
      player._shakeKick = 2;
      S.onGround = true; S.speed = 0;
      const gy = col().groundAt(S.pos.x, S.pos.z, S.pos.y + 1);
      S.pos.y = Math.max(gy, Math.min(S.pos.y, gy + 0.5));
      api.exit({ silent: true });
      // land the pilot on clear ground next to the wreck
      player.spawn(player.pos.x, player.pos.z, S.yaw);
      ctx.ui?.toast?.('Crash! You walked away from it. Insurance didn’t. Press 5 to try again.', 4);
    },

    update(dt, env) {
      const k = player.keys;
      dt = Math.min(dt, 0.05);
      // ---- inputs
      if (k.has('KeyW')) S.throttle = Math.min(1, S.throttle + dt * 0.7);
      if (k.has('KeyS')) S.throttle = Math.max(0, S.throttle - dt * 0.9);
      const boost = (k.has('ShiftLeft') || k.has('ShiftRight')) && S.throttle > 0.6;
      S.brake = k.has('Space');
      let turnIn = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
      if (player.touch?.active) { turnIn -= player.touch.move.x; S.throttle = clamp(S.throttle - player.touch.move.y * dt * 0.8, 0, 1); }
      const pitchIn = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
      if (pitchIn) player.pitch = clamp(player.pitch + pitchIn * dt * 0.7, -1.3, 1.25);
      S.rpm += ((boost ? 1.15 : S.throttle) - S.rpm) * Math.min(1, dt * 2.2);

      // ---- aim target (camera direction); keyboard turning drags the aim along
      if (turnIn) player.yaw += turnIn * dt * (S.onGround ? 0.9 : 0.55);
      const yawErr = angDiff(S.yaw, player.yaw);
      const pitchTarget = clamp(player.pitch + (player.mode === 'first' ? 0 : 0.1), -PITCH_MAX, PITCH_MAX);

      // ---- longitudinal
      const thrust = (boost ? BOOST : THRUST) * S.rpm * (1 - clamp(S.speed / V_TAPER, 0, 0.6)) * (0.55 + 0.45 * clamp(S.speed / 30, 0, 1));
      let acc = thrust - DRAG * S.speed * S.speed;
      if (S.onGround) acc -= (S.brake ? 7 : S.rpm > 0.05 ? 1.0 : 0.6) * Math.sign(S.speed);
      else acc -= G * Math.sin(S.pitch);
      S.speed = Math.max(0, S.speed + acc * dt);
      if (S.onGround && S.speed < 0.05 && S.rpm < 0.05) S.speed = 0;

      const lift = clamp((S.speed - V_STALL * 0.7) / (V_STALL * 0.3), 0, 1); // 0 = no lift, 1 = flying
      S.stall = !S.onGround && S.speed < V_STALL;

      if (S.onGround) {
        // taxi / takeoff roll: steer the nosewheel toward the aim, rotate once fast enough
        const steer = clamp(yawErr * 1.6, -1, 1) * (S.speed < 18 ? 0.75 : 0.75 * 18 / S.speed);
        S.yaw += steer * dt * Math.min(1, S.speed / 3 + 0.15) * (S.speed > 0.2 ? 1 : 0);
        S.roll += (0 - S.roll) * Math.min(1, dt * 6);
        const wantPitch = S.speed > V_ROTATE ? clamp(pitchTarget, 0, 0.2) : 0;
        S.pitch += clamp(wantPitch - S.pitch, -0.5 * dt, 0.35 * dt);
        if (S.speed < V_ROTATE * 0.9) S.pitch = Math.max(0, S.pitch - dt * 0.4);
      } else {
        // bank to turn toward the aim; coordinated turn rate; pitch toward the aim
        const auth = clamp(S.speed / V_STALL, 0.25, 1.2);
        const wantRoll = clamp(yawErr * 2.4, -ROLL_MAX, ROLL_MAX) * (turnIn ? 1 : 1) + turnIn * 0.25;
        S.roll += clamp(wantRoll - S.roll, -1.6 * dt * auth, 1.6 * dt * auth);
        const yawRate = (G * Math.tan(clamp(S.roll, -1.3, 1.3)) / Math.max(15, S.speed)) * lift + clamp(yawErr, -0.15, 0.15) * 0.5;
        S.yaw += yawRate * dt;
        let pt = pitchTarget;
        if (S.stall) pt = Math.min(pt, -0.25 * (1 - lift)); // stalled: nose drops
        const pRate = 0.9 * auth * (1 - 0.3 * Math.abs(Math.sin(S.roll)));
        S.pitch += clamp(pt - S.pitch, -pRate * dt, pRate * dt);
      }
      S.pitch = clamp(S.pitch, -PITCH_MAX, PITCH_MAX);
      S.yaw = ((S.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;

      // ---- velocity: along the nose when flying, plus sink when slow
      fwdOf(S.yaw, S.onGround ? 0 : S.pitch, S.vel).multiplyScalar(S.speed);
      if (S.onGround && S.speed > V_ROTATE && S.pitch > 0.06) { S.onGround = false; S.vel.y = S.speed * Math.sin(S.pitch) * 0.5; }
      if (!S.onGround) {
        S.sink += (G * (1 - lift) - S.sink * (0.6 + lift * 2.5)) * dt;
        S.vel.y -= S.sink;
      } else S.sink = 0;

      // ---- integrate with sub-steps; ground + solid collisions
      const steps = Math.max(1, Math.ceil(S.vel.length() * dt / 2));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const py = S.pos.y;
        S.pos.addScaledVector(S.vel, h);
        const g = groundAt(S.pos.x, S.pos.z, Math.max(py, S.pos.y) + 0.3);
        if (S.onGround) {
          // follow the ground; roll off ledges
          if (S.pos.y - g < 0.6) S.pos.y = g;
          else S.onGround = false;
        } else if (S.pos.y <= g) {
          const vs = -S.vel.y;
          if (vs > 6.5 || S.pitch < -0.3 || Math.abs(S.roll) > 0.6 || (S.stall && vs > 4.5)) { S.pos.y = g; api.crash(clamp(vs / 15, 0.4, 1)); return; }
          S.pos.y = g; S.onGround = true; S.vel.y = 0; S.sink = 0;
          player.events.push('land:' + clamp(vs / 10, 0.1, 0.6).toFixed(2));
          if (vs > 2.5) player._shakeKick = 0.6;
        }
        if (hitsSolid()) {
          if (S.speed > 9) { api.crash(clamp(S.speed / 40, 0.5, 1)); return; }
          S.pos.addScaledVector(S.vel, -h * 1.5); S.speed = 0; S.vel.set(0, 0, 0);
          break;
        }
      }
      if (S.pos.y > 3000) S.pos.y = 3000;

      // ---- model
      root.position.copy(S.pos);
      _e.set(S.pitch, S.yaw, S.roll); root.quaternion.setFromEuler(_e);
      model.gear.visible = true;
      // ---- turbo: eased 0..1 (in ~0.5 s, out ~1 s) drives flames, prop blur, trails, FOV, shake and the roar
      const bT = boost && !S.onGround ? 1 : boost ? 0.6 : 0;
      S.boostT += (bT - S.boostT) * (1 - Math.exp(-dt * (bT > S.boostT ? 3.2 : 1.6)));
      if (S.boostT < 0.002 && !bT) S.boostT = 0;
      if (boost && !S.boostOn) { // engage: kick + whoosh
        player._shakeKick = Math.max(player._shakeKick, 0.55);
        const A = ctx.audio; if (A?.ac && A._noise) { const t0 = A.ac.currentTime; A._noise(t0, { dur: 1.1, gain: 0.13, f0: 250, f1: 2600, q: 0.6 }); A._noise(t0 + 0.05, { dur: 0.6, gain: 0.08, type: 'lowpass', f0: 500, f1: 140, q: 0.7 }); }
      }
      S.boostOn = boost;
      player._shakeAmp = Math.max(player._shakeAmp, 0.32 * S.boostT * (S.onGround ? 0.6 : 1));
      model.setProp(clamp(S.rpm, 0, 1), dt, S.boostT);
      exhaust.update(dt, clamp(S.rpm, 0, 1), S.boostT, env.elapsed || 0);
      root.updateMatrixWorld(true);
      {
        const mw = model.body.matrixWorld, airborne = S.onGround ? 0 : 1;
        // vortices: from ~60 m/s, stronger when pulling hard (bank) or boosting
        const vx = airborne * clamp(clamp((S.speed - 55) / 25, 0, 1) * 0.35 + S.boostT * 0.55 + Math.abs(Math.sin(S.roll)) * clamp((S.speed - 35) / 30, 0, 1) * 0.35, 0, 1);
        _tp.copy(TIP_L).applyMatrix4(mw); trails.l.update(dt, _tp.x, _tp.y, _tp.z, vx * 0.3);
        _tp.copy(TIP_R).applyMatrix4(mw); trails.r.update(dt, _tp.x, _tp.y, _tp.z, vx * 0.3);
        _tp.copy(HAZE).applyMatrix4(mw); trails.h.update(dt, _tp.x, _tp.y, _tp.z, 0.06 * clamp(S.rpm, 0, 1) + 0.3 * S.boostT);
      }
      model.update(dt, env.elapsed || 0);
      const first = player.mode === 'first';
      model.pilot.visible = !first;
      model.cockpit.forEach((m) => { m.visible = first; });

      // ---- keep the player in sync (LOD focus, minimap, labels, wind sound)
      player.pos.copy(S.pos); player.vel.copy(S.vel); player.speed = S.speed; player.facing = S.yaw;
      player.grounded = S.onGround; player.thrust = 0;
      updateSound(true, clamp(S.rpm, 0, 1.15) / 1.15, S.speed, S.boostT);

      // ---- HUD
      hudT -= dt;
      if (hudT <= 0) {
        hudT = 0.1;
        const gnd = groundAt(S.pos.x, S.pos.z, S.pos.y + 0.3);
        H.spd.textContent = Math.round(S.speed * KT);
        H.alt.textContent = Math.round(Math.max(0, S.pos.y - gnd + (S.onGround ? 0 : 0)) * FT / 10) * 10;
        H.vs.textContent = Math.round(S.vel.y * FT * 60 / 50) * 50;
        H.thr.textContent = Math.round(S.throttle * 100) + '%';
        H.bar.style.width = Math.round(S.throttle * 100) + '%';
        H.boost.textContent = boost ? 'TURBO' : '';
        let hdg = Math.round(((-S.yaw * 180 / Math.PI) % 360 + 360) % 360); if (hdg === 0) hdg = 360;
        H.hdg.textContent = String(hdg).padStart(3, '0');
        // needles: airspeed 0–200 kt, altitude 1,000 ft per lap, climb ±2,000 ft/min, heading as a compass
        const dial = (k, deg) => H[k].parentElement.style.setProperty('--n', deg.toFixed(1) + 'deg');
        dial('spd', Math.min(330, S.speed * KT * 1.65)); dial('alt', (Math.max(0, S.pos.y - gnd) * FT * 0.36)); dial('vs', -90 + Math.max(-160, Math.min(160, S.vel.y * FT * 60 * 0.08))); dial('hdg', hdg);
        H.warn.style.display = S.stall && S.pos.y - gnd > 2 ? 'block' : 'none';
      }
    },

    updateCamera(camera, dt) {
      const baseFov = ctx.settings.get('fov') || 70;
      const fov = baseFov + clamp((S.speed - 30) / 50, 0, 1) * 10 + S.boostT * 9;
      if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * (fov > camera.fov ? 3 : 1.5)); camera.updateProjectionMatrix(); }
      const cp = Math.cos(player.pitch), sp = Math.sin(player.pitch);
      const dir = _v.set(-Math.sin(player.yaw) * cp, sp, -Math.cos(player.yaw) * cp);
      _e.set(S.pitch, S.yaw, S.roll); _q.setFromEuler(_e);
      if (player.mode === 'first') {
        _t.set(-0.24, model.dims.gearY + 0.72, -1.05).applyQuaternion(_q).add(S.pos);
        camera.position.copy(_t);
        camera.up.set(0, 1, 0).applyQuaternion(_q).lerp(_w.set(0, 1, 0), 0.35).normalize();
        camera.lookAt(_p.copy(_t).add(dir));
        camera.up.set(0, 1, 0);
        aim.style.display = 'none';
      } else {
        const boom = 13 + (player.userBoom - 4.6) * 1.5;
        const head = _t.set(S.pos.x, S.pos.y + 2.4, S.pos.z);
        const want = _w.copy(head).addScaledVector(dir, -boom); want.y += 1.2;
        want.y = Math.max(want.y, groundAt(want.x, want.z, want.y) + 0.6);
        const f = col().march(head, want, 16);
        camera.position.copy(head).lerp(want, Math.max(0.12, f - 0.04));
        camera.lookAt(_p.copy(head).addScaledVector(dir, 40));
        aim.style.display = 'block';
      }
      // nose marker: where the plane is actually pointing
      fwdOf(S.yaw, S.pitch, _p).multiplyScalar(300).add(S.pos); _p.y += model.dims.gearY;
      _p.project(camera);
      if (_p.z < 1 && Math.abs(_p.x) < 1.2 && Math.abs(_p.y) < 1.2) {
        nose.style.display = 'block';
        nose.style.transform = `translate(${((_p.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - _p.y) / 2 * innerHeight).toFixed(1)}px)`;
      } else nose.style.display = 'none';
      if (player._applyShake) player._applyShake(camera);
    },
    // sound off when the plane isn't in use (called every frame by the player)
    idle() { if (snd.on) updateSound(false, 0, 0); },
    get boostFx() { return player.flying ? S.boostT : 0; },
  };
  player.plane = api; ctx.plane = api;
  return api;
}
