// Flyable Purdue Aviation trainer (gadget 5, or [E] Fly out at KLAF).
//
// Arcade "mouse-aim" flight: the plane banks and pitches to fly where the camera looks. Keyboard-only also works
// (A/D bank-turn, arrows pitch). W/S throttle, Shift boost, Space wheel brakes, E get out (stopped on the ground),
// V cockpit / chase view, 1-4 bail out into that gadget (3 mid-air = glider bail-out).
// Rotate at ~55 kt, stall below ~45 kt, cruise ~120 kt, boosted ~170 kt. Crash on hard landings / hitting buildings.
//
//   createPlane(ctx, player) -> api (also player.plane, ctx.plane)
//   api.spawnAt({ x, z, y = ground, yaw, speed = 0, throttle = 0 })   e.g. the KLAF runway 28 threshold
import * as THREE from 'three';
import { createPlaneModel } from './plane_model.js';

const G = 9.81;
const V_STALL = 23, V_ROTATE = 28, KT = 1.94384, FT = 3.28084;
const THRUST = 9.5, BOOST = 15, DRAG = 0.00195;           // top speed ≈ sqrt(9.5/0.00195) ≈ 70 m/s, boost ≈ 88
const ROLL_MAX = 1.15, PITCH_MAX = 1.2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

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

  // ---------------------------------------------------------------- HUD (own DOM, bottom-left above the hotbar)
  const hud = document.createElement('div');
  hud.className = 'pu-plane-hud';
  hud.innerHTML = `<style>
    .pu-plane-hud{position:fixed;right:14px;top:30%;display:none;flex-direction:column;gap:7px;align-items:stretch;font:600 12px/1.1 ui-monospace,Menlo,Consolas,monospace;color:#f3ead7;text-shadow:0 1px 2px #000a;pointer-events:none;z-index:6}
    .pu-plane-hud.on{display:flex}
    .pu-root.is-menu .pu-plane-hud,.pu-root.is-hud-hidden .pu-plane-hud,.pu-root.is-menu .pu-plane-aim,.pu-root.is-hud-hidden .pu-plane-aim,.pu-root.is-menu .pu-plane-nose,.pu-root.is-hud-hidden .pu-plane-nose{display:none!important}
    body.pu-plane-on .pu-air{display:none!important}
    .pu-plane-hud .c{background:#0f0f10b0;border:1px solid #cfb99155;border-radius:8px;padding:6px 10px;min-width:74px;text-align:center}
    .pu-plane-hud .c span{display:block;font-size:10px;letter-spacing:.12em;color:#cfb991}
    .pu-plane-hud .c b{font-size:20px}
    .pu-plane-hud .thr{width:120px}.pu-plane-hud .bar{height:6px;background:#ffffff22;border-radius:3px;margin-top:5px;overflow:hidden}
    .pu-plane-hud .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#cfb991,#f0d58a)}
    .pu-plane-hud .warn{position:fixed;left:50%;top:22%;transform:translateX(-50%);font-size:22px;color:#ff5a4a;letter-spacing:.2em;display:none}
    .pu-plane-aim{position:fixed;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;border:2px solid #f3ead7cc;border-radius:50%;pointer-events:none;display:none;z-index:6;box-shadow:0 0 3px #000a}
    .pu-plane-nose{position:fixed;left:0;top:0;width:12px;height:12px;margin:-6px 0 0 -6px;pointer-events:none;display:none;z-index:6}
    .pu-plane-nose:before,.pu-plane-nose:after{content:'';position:absolute;background:#cfb991;box-shadow:0 0 2px #000}
    .pu-plane-nose:before{left:5px;top:0;width:2px;height:12px}.pu-plane-nose:after{top:5px;left:0;width:12px;height:2px}
  </style>
  <div class="c"><span>KIAS</span><b data-k="spd">0</b></div>
  <div class="c"><span>ALT FT</span><b data-k="alt">0</b></div>
  <div class="c"><span>V/S FPM</span><b data-k="vs">0</b></div>
  <div class="c thr"><span>THROTTLE <em data-k="boost" style="font-style:normal;color:#ffb04a"></em></span><b data-k="thr">0%</b><div class="bar"><i data-k="bar"></i></div></div>
  <div class="c"><span>HDG</span><b data-k="hdg">000</b></div>
  <div class="warn" data-k="warn">STALL</div>`;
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
    o1.start(); o2.start(); lfo.start(); ns.start();
    Object.assign(snd, { on: true, ac, out, lp, o1, o2, lfo, ng, nf });
  }
  function updateSound(active, rpm01, airspeed) {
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
  }

  // ---------------------------------------------------------------- state
  const S = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, rpm: 0, onGround: true, sink: 0, stall: false, crashT: 0, brake: false,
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
      if (S.onGround) ctx.ui?.toast?.('Cleared for takeoff. W throttle up · look up to rotate at 55 kt · A/D bank · Shift boost · Space brakes · E exit when stopped', 7);
      else ctx.ui?.toast?.('Fly where you look. W/S throttle · A/D bank · Shift boost · press 3 to bail out with the glider', 5);
      player.events.push('deploy');
    },
    // leave the plane. bail: keep momentum (glider/jetpack/walk mid-air); silent: no toast (fast travel)
    exit({ silent = false } = {}) {
      if (!player.flying) return;
      player.flying = false;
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
      else ctx.ui?.toast?.(S.onGround ? 'Slow down (Space brakes) to get out' : 'Bail out mid-air with 3 (glider) or 2 (jetpack)', 2.5);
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
      ctx.ui?.toast?.('💥 Crashed! You walked away from it. Press 5 to try again.', 4);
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
      const thrust = (boost ? BOOST : THRUST) * S.rpm * (1 - clamp(S.speed / 110, 0, 0.6)) * (0.55 + 0.45 * clamp(S.speed / 30, 0, 1));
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
      model.setProp(clamp(S.rpm, 0, 1), dt);
      model.update(dt, env.elapsed || 0);
      const first = player.mode === 'first';
      model.pilot.visible = !first;
      model.cockpit.forEach((m) => { m.visible = first; });

      // ---- keep the player in sync (LOD focus, minimap, labels, wind sound)
      player.pos.copy(S.pos); player.vel.copy(S.vel); player.speed = S.speed; player.facing = S.yaw;
      player.grounded = S.onGround; player.thrust = 0;
      updateSound(true, clamp(S.rpm, 0, 1.15) / 1.15, S.speed);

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
        H.boost.textContent = boost ? 'BOOST' : '';
        let hdg = Math.round(((-S.yaw * 180 / Math.PI) % 360 + 360) % 360); if (hdg === 0) hdg = 360;
        H.hdg.textContent = String(hdg).padStart(3, '0');
        H.warn.style.display = S.stall && S.pos.y - gnd > 2 ? 'block' : 'none';
      }
    },

    updateCamera(camera, dt) {
      const baseFov = ctx.settings.get('fov') || 70;
      const fov = baseFov + clamp((S.speed - 30) / 50, 0, 1) * 10;
      if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 2); camera.updateProjectionMatrix(); }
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
  };
  player.plane = api; ctx.plane = api;
  return api;
}
