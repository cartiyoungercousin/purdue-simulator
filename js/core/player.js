// Player controller: walking, jetpack, glider, skateboard, bike, e-scooter, photo mode, collision, cameras, touch support.
import * as THREE from 'three';
import { Character } from './character.js';
import { STEP } from './collision.js';

const RADIUS = 0.32, HEIGHT = 1.8, EYE = 1.62;
const WALK = 4.2, SPRINT = 9.0, ACCEL = 14, AIR = 3, GRAVITY = 22, JUMP = 7.2;
// jetpack
const JET_THRUST = 56, JET_VUP = 14, JET_VUP_BOOST = 21, JET_KICK = 7, JET_AIR = 16, JET_BOOST = 34;
const JET_DRAIN = 0.031, JET_BOOST_DRAIN = 1.8, JET_REFILL = 0.45, CEILING = 400; // ~32 s of thrust (18 s boosting)
// glider
const GLIDE_SPEED = 15, GLIDE_FAST = 23, GLIDE_SLOW = 9.5, GLIDE_SINK = 1.7, GLIDE_TURN = 1.0, UPDRAFT = 19;
// skateboard
const BOARD_MAX = 11.5, BOARD_BOOST = 16, BOARD_ACCEL = 5.5, BOARD_TURN = 2.6, BOARD_JUMP = 7.8, BOARD_PUSH = 0.78; // push cycle (s)
// bike / e-scooter (models + rider IK in rides.js). Shift = bike: out-of-the-saddle sprint, scooter: tuck.
// Scooter: kick to ~1.6 m/s, then the motor takes over (capped like the real ones, ~15 mph).
const RIDE = {
  bike: { max: 7.6, boost: 11.2, accel: 2.5, boostAccel: 3.6, brake: 7.5, coast: 0.3, turn: 2.3, jump: 4.2, lean: 1 },
  scooter: { max: 6.3, boost: 7.0, accel: 2.1, boostAccel: 2.4, brake: 6, coast: 0.55, turn: 2.6, jump: 3.3, lean: 0.55, kickMin: 1.6, kickT: 0.78, kick: 1.15 },
};

export const GADGETS = ['walk', 'jetpack', 'glider', 'board', 'plane', 'bike', 'scooter'];

const clamp = THREE.MathUtils.clamp;
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Player {
  constructor(ctx, collision, canvas) {
    this.ctx = ctx;
    this.col = collision;
    this.canvas = canvas;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;       // camera yaw (0 = north / -z, + = turn left)
    this.pitch = -0.12;
    this.facing = 0;    // character / vehicle heading
    this.grounded = true;
    this.mode = ctx.settings.get('camera') || 'third';
    this.boom = 4.6; this.boomTarget = 4.6; this._boomCur = 4.6; this.userBoom = 4.6;
    this.keys = new Set();
    this.enabled = false;
    this.speed = 0;
    // gadgets
    this.gadget = 'walk';
    this.fuel = 1;
    this.thrust = 0;
    this.jetBoost = 0;            // 1 while Shift-boosting the jetpack (bigger flames)
    this._jetOn = false;
    // camera shake (smooth sine noise): sustained amplitude + decaying ignition kick
    this._shakeAmp = 0; this._shakeKick = 0; this._shakeT = 0;
    this.gliding = false;
    this.gliderOpen = 0;
    this.bank = 0;
    this.followCam = true;
    this.updraftReady = true;
    this.gadgets = null;          // models from gadgets.js (attached later)
    this.driving = false;         // in the Boilermaker Special (vehicle.js sets these)
    this.vehicle = null;
    this.flying = false;          // in the plane (plane.js sets these)
    this.plane = null;
    this.events = [];             // 'jump' | 'land:<strength>' | 'deploy' | 'stow' | 'updraft' (drained by main for sounds)
    this._lastVy = 0;
    // photo mode
    this.photo = false;
    this.photoPos = new THREE.Vector3();
    this.photoFov = 60;
    // ride state shared with rides.js / character (bike, scooter, skateboard push + ollie)
    this.ride = { throttle: 0, boost: 0, kick: 0, kickPrev: 0, yawRate: 0, lean: 0, grind: 0, pop: 0, fx: 0 };
    ctx.player = this;

    this.character = new Character();
    // snowing and still in the stock tee: put him in a black Purdue jacket, beanie and gloves (any chosen outfit is left alone)
    const dress = () => { const c = ctx.settings.get('character') || {}; const cold = ctx.settings.get('weather') === 'snow' && (c.shirt || '#cfb991') === '#cfb991' && (c.hat || 'none') === 'none';
      this.character.apply(cold ? { ...c, shirt: '#1c1c1c', hat: 'beanie', winter: true } : { ...c, winter: false }); };
    dress();
    ctx.scene.add(this.character.root);
    ctx.settings.onChange((k, v) => {
      if (k === 'character' || k === 'weather') dress();
      if (k === 'camera') this.mode = v;
    });
    this.touch = { move: new THREE.Vector2(), active: false };
    this._bind();
  }

  attachGadgets(g) {
    this.gadgets = g;
    const root = this.character.root;
    if (g.jetpack?.group) { g.jetpack.group.position.set(0, 1.18, -0.2); root.add(g.jetpack.group); }
    if (g.glider?.group) { g.glider.group.position.set(0, 1.55, 0.15); root.add(g.glider.group); }
    // the board is built along its local x: turn it so the nose points along the rider root's +z (travel)
    if (g.board?.group) { g.board.group.rotation.y = -Math.PI / 2; root.add(g.board.group); }
    if (g.bike?.group) root.add(g.bike.group);
    if (g.scooter?.group) root.add(g.scooter.group);
    if (g.speedLines?.object) this.ctx.scene.add(g.speedLines.object);
    this._syncGadgetVisibility();
  }

  setGadget(id, opt) {
    if (this.driving && GADGETS.includes(id)) this.vehicle?.exit(true); // picking a gadget gets you out of the train
    if (!GADGETS.includes(id) || (id === this.gadget && !(id === 'plane' && opt))) return;
    if (id !== 'walk' && this.ctx.interiors?.current && !(id === 'plane' && opt)) return; // indoors: on foot only
    if (this.flying && id !== 'plane') this.plane?.exit({ silent: true }); // bail out of the plane into the chosen gadget
    if (id === 'plane') {
      if (!this.plane) return;
      if (this.gliding) this._stow();
      this.gadget = 'plane';
      this._syncGadgetVisibility();
      this.plane.enter(opt || {});
      this.onGadgetChange?.(id);
      return;
    }
    const wasJetFlying = this.gadget === 'jetpack' && !this.grounded;
    if (RIDE[id]) { // hop on at a speed the ride can actually do
      const hs = Math.hypot(this.vel.x, this.vel.z), cap = RIDE[id].max;
      if (hs > cap) { this.vel.x *= cap / hs; this.vel.z *= cap / hs; }
      if (hs > 0.5) this.facing = Math.atan2(-this.vel.x, -this.vel.z);
    }
    this.gadget = id;
    if (id !== 'glider' && this.gliding) this._stow();
    if (id === 'glider' && !this.grounded) this._deploy(wasJetFlying); // jetpack -> glider mid-air combo
    this._syncGadgetVisibility();
    this.onGadgetChange?.(id);
  }

  _syncGadgetVisibility() {
    const g = this.gadgets;
    if (!g) return;
    if (g.jetpack?.group) g.jetpack.group.visible = this.gadget === 'jetpack';
    if (g.glider?.group) g.glider.group.visible = this.gadget === 'glider' && (this.gliding || (g.glider.openAmount ?? this.gliderOpen) > 0.01);
    if (g.board?.group) g.board.group.visible = this.gadget === 'board';
    if (g.bike?.group) g.bike.group.visible = this.gadget === 'bike';
    if (g.scooter?.group) g.scooter.group.visible = this.gadget === 'scooter';
    if (!RIDE[this.gadget]) { this.character.root.rotation.z = 0; this.ride.lean = 0; }
    this.ride.kick = 0; this.ride.boost = 0; this.ride.pop = 0;
    // hide the school backpack under the jetpack
    const pack = this.character.pack;
    if (pack) pack.visible = this.gadget !== 'jetpack' && !!this.ctx.settings.get('character')?.backpack;
  }

  _deploy(fromJet = false) {
    if (this.gliding) return;
    this.gliding = true;
    // keep momentum, align heading with travel direction (or camera if hovering)
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > 2) this.facing = Math.atan2(-this.vel.x, -this.vel.z);
    else if (!fromJet) this.facing = this.yaw;
    this.events.push('deploy');
  }
  _stow() { if (!this.gliding) return; this.gliding = false; this.events.push('stow'); }

  _bind() {
    const c = this.canvas;
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.repeat && this.keys.has(e.code)) return;
      this.keys.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        if (this.photo || this.driving) return;
        if (this.gadget === 'glider') {
          if (this.gliding) this._stow();
          else if (!this.grounded) this._deploy();
        }
      }
      if (e.code === 'KeyV') this.ctx.settings.set('camera', this.mode === 'first' ? 'third' : 'first');
      if (e.code === 'KeyC' && !this.driving) this.followCam = !this.followCam; // (vehicle.js: C = cab view)
      if (e.code === 'Digit1') this.setGadget('walk');
      if (e.code === 'Digit2') this.setGadget('jetpack');
      if (e.code === 'Digit3') this.setGadget('glider');
      if (e.code === 'Digit4') this.setGadget('board');
      if (e.code === 'Digit5') this.setGadget('plane');
      if (e.code === 'Digit6') this.setGadget('bike');
      if (e.code === 'Digit7') this.setGadget('scooter');
      if (e.code === 'KeyB' && !this.driving && !this.flying && !this.photo) {
        if (this.gadget === 'bike') this.gadgets?.bike?.bell();
        else if (this.gadget === 'scooter') this.gadgets?.scooter?.beep();
      }
      if (e.code === 'KeyE' && this.flying) this.plane?.tryExit();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('ui:gadget', (e) => this.setGadget(e.detail?.id));
    c.addEventListener('click', () => { if (this.enabled && document.pointerLockElement !== c) { try { c.requestPointerLock?.()?.catch?.(() => {}); } catch {} } });
    // fallback when pointer lock is refused (embedded frames, some browsers): drag to look
    let dragging = false;
    c.addEventListener('mousedown', () => { dragging = true; });
    addEventListener('mouseup', () => { dragging = false; });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement !== c && !dragging) return;
      const s = 0.0022 * (this.ctx.settings.get('sensitivity') || 1);
      this.yaw -= e.movementX * s;
      const inv = this.ctx.settings.get('invertY') ? -1 : 1;
      this.pitch = clamp(this.pitch - e.movementY * s * inv, -1.45, 1.35);
      this._mouseT = performance.now();
    });
    addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      if (this.photo) { this.photoFov = clamp(this.photoFov + Math.sign(e.deltaY) * 3, 15, 100); return; }
      if (this.mode !== 'third') return;
      this.userBoom = clamp(this.userBoom + Math.sign(e.deltaY) * 0.8, 2.2, 16);
    }, { passive: true });

    // --- touch: left half = joystick, right half = look, double tap = jump / thrust
    let lookId = null, moveId = null, lx = 0, ly = 0, mx0 = 0, my0 = 0, lastTap = 0;
    c.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth / 2 && moveId === null) { moveId = t.identifier; mx0 = t.clientX; my0 = t.clientY; this.touch.active = true; }
        else if (lookId === null) {
          lookId = t.identifier; lx = t.clientX; ly = t.clientY;
          const now = performance.now();
          if (now - lastTap < 300) { this.keys.add('Space'); this._touchSpace = true; if (this.gadget === 'glider') { if (this.gliding) this._stow(); else if (!this.grounded) this._deploy(); } }
          lastTap = now;
        }
      }
      e.preventDefault();
    }, { passive: false });
    c.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === moveId) this.touch.move.set((t.clientX - mx0) / 60, (t.clientY - my0) / 60).clampLength(0, 1);
        if (t.identifier === lookId) {
          const s = 0.005 * (this.ctx.settings.get('sensitivity') || 1);
          this.yaw -= (t.clientX - lx) * s; this.pitch = clamp(this.pitch - (t.clientY - ly) * s, -1.45, 1.35);
          lx = t.clientX; ly = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === moveId) { moveId = null; this.touch.move.set(0, 0); this.touch.active = false; }
        if (t.identifier === lookId) { lookId = null; if (this._touchSpace) { this.keys.delete('Space'); this._touchSpace = false; } }
      }
    };
    c.addEventListener('touchend', end); c.addEventListener('touchcancel', end);
  }

  spawn(x, z, yaw = 0, pitch = null) {
    if (this.driving) this.vehicle?.exit(false); // respawn / fast travel leaves the train parked where it is
    if (this.flying) this.plane?.exit({ silent: true });
    const p = this.pos.set(x, 0, z);
    for (let r = 0; r < 60; r += 1.5) {
      let ok = false;
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
        p.set(x + Math.cos(a) * r, 0, z + Math.sin(a) * r);
        if (!this.col.solidAt(p.x, 0.9, p.z) && !this.col.solidAt(p.x + RADIUS, 0.9, p.z) && !this.col.solidAt(p.x - RADIUS, 0.9, p.z)) { ok = true; break; }
        if (r === 0) break;
      }
      if (ok) break;
    }
    p.y = this.col.groundAt(p.x, p.z, 1);
    this.vel.set(0, 0, 0);
    this.yaw = this.facing = yaw;
    if (pitch !== null) this.pitch = pitch;
    this.gliding = false;
  }

  setPhoto(on, camera) {
    this.photo = on;
    this.keys.clear();
    if (on) { this.photoPos.copy(camera.position); this.photoFov = camera.fov; }
  }

  // ------------------------------------------------------------------ simulation
  update(dt, env) {
    const k = this.keys;
    if (this.photo) { this._updatePhoto(dt); this._animate(dt, env); return; }
    if (this.driving && this.vehicle) { this.vehicle.update(dt, env, true); this._animate(dt, env); return; }
    if (this.flying && this.plane) {
      this.plane.update(dt, env);
      if (this.vehicle) this.vehicle.update(dt, env, false);
      this._shakeKick *= Math.exp(-dt * 5); this._shakeAmp *= Math.exp(-dt * 5); this._shakeT = (this._shakeT + dt) % 1000;
      this._animate(dt, env); return;
    }
    this.plane?.idle();

    // input in camera space
    let fx = 0, fz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fz -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) fx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) fx += 1;
    if (this.touch.active) { fx += this.touch.move.x; fz -= this.touch.move.y; }
    const len = Math.hypot(fx, fz);
    const shift = k.has('ShiftLeft') || k.has('ShiftRight') || (this.touch.active && this.touch.move.length() > 0.95);
    const space = k.has('Space');
    let wx = 0, wz = 0;
    if (len > 0.01) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      wx = -s * fz + c * fx; wz = -c * fz - s * fx;
      const n = Math.hypot(wx, wz) || 1; wx /= n; wz /= n;
    }
    const inMag = Math.min(1, len);

    this.thrust = 0;
    const ride = RIDE[this.gadget];
    const spd0 = Math.hypot(this.vel.x, this.vel.z);
    const wasBoost = this.jetBoost;
    this.jetBoost = 0;
    const wasGrounded = this.grounded;

    if (this.gliding) {
      this._updateGlide(dt, fx, fz);
    } else if (this.gadget === 'board' && this.grounded) {
      this._updateBoard(dt, wx, wz, inMag, shift);
      if (space) { // ollie: tail pop
        this.vel.y = BOARD_JUMP; this.grounded = false; this.events.push('jump');
        this.ride.pop = 1; this.ride.kick = 0; this.gadgets?.skateFx?.pop();
      }
    } else if (ride && this.grounded) {
      this._updateRide(dt, wx, wz, inMag, shift, ride);
      if (space) { this.vel.y = ride.jump; this.grounded = false; this.events.push('jump'); this.ride.kick = 0; } // bunny hop
    } else if (ride) {
      // airborne on a bike / scooter: keep momentum, a little air steering
      this.vel.x += (wx * spd0 * 0.15) * Math.min(1, dt);
      this.vel.z += (wz * spd0 * 0.15) * Math.min(1, dt);
    } else {
      // walking / airborne / jetpack
      const jetAir = this.gadget === 'jetpack' && !this.grounded;
      const maxS = jetAir ? (shift ? JET_BOOST : JET_AIR) * inMag : (shift ? SPRINT : WALK) * inMag;
      const jetting = this.gadget === 'jetpack' && space && this.fuel > 0;
      const a = this.grounded ? ACCEL : jetAir ? (jetting ? (shift ? 6 : 5) : 3.2) : this.gadget === 'board' ? 1.2 : AIR;
      this.vel.x += (wx * maxS - this.vel.x) * Math.min(1, a * dt);
      this.vel.z += (wz * maxS - this.vel.z) * Math.min(1, a * dt);

      if (this.gadget === 'jetpack') {
        if (jetting) {
          const ceil = clamp((CEILING - this.pos.y) / 40, 0, 1);
          if (!this._jetOn) { // ignition: snappy lift-off + camera kick
            this._shakeKick = 1;
            if (this.grounded) this.vel.y = Math.max(this.vel.y, JET_KICK);
          }
          this.thrust = 1;
          this.jetBoost = shift ? 1 : 0;
          if (this.jetBoost && !wasBoost) this._shakeKick = Math.max(this._shakeKick, 0.6);
          this.vel.y += JET_THRUST * (shift ? 1.3 : 1) * ceil * dt;
          const vup = shift ? JET_VUP_BOOST : JET_VUP;
          if (this.vel.y > vup) this.vel.y = vup;
          this.fuel = Math.max(0, this.fuel - JET_DRAIN * dt * (shift ? JET_BOOST_DRAIN : 1));
          this.grounded = false;
        } else if (!this.grounded && this.vel.y < 0 && !space) {
          // gentle hover-drag so falling with a jetpack feels controllable
          this.vel.y = Math.max(this.vel.y, -26);
        }
      } else if (space && this.grounded) {
        if (this.gadget === 'glider' && this.updraftReady) {
          this.vel.y = UPDRAFT; this.updraftReady = false; this.events.push('updraft');
        } else this.vel.y = JUMP;
        this.grounded = false;
        if (this.gadget !== 'glider') this.events.push('jump');
      }
      // glider auto-deploys once you're falling with it equipped
      if (this.gadget === 'glider' && !this.grounded && this.vel.y < -3.5) this._deploy();
    }

    if (!this.gliding) this.vel.y -= GRAVITY * dt;
    if (this.grounded && this.gadget === 'jetpack') this.fuel = Math.min(1, this.fuel + JET_REFILL * dt);
    else if (this.gadget === 'jetpack' && !this.thrust) this.fuel = Math.min(1, this.fuel + 0.03 * dt);
    this._jetOn = this.thrust > 0;

    // integrate horizontally in sub-steps (avoid tunnelling)
    const steps = Math.max(1, Math.ceil((Math.hypot(this.vel.x, this.vel.z) * dt) / 0.25));
    let hitWall = false;
    for (let i = 0; i < steps; i++) {
      const px = this.pos.x, pz = this.pos.z;
      this.pos.x += (this.vel.x * dt) / steps;
      this.pos.z += (this.vel.z * dt) / steps;
      if (this.col.resolve(this.pos, RADIUS, HEIGHT)) {
        hitWall = true;
        // slide: keep only the velocity component that actually moved
        const mx = (this.pos.x - px) / (dt / steps), mz = (this.pos.z - pz) / (dt / steps);
        if (this.gliding || this.gadget === 'board' || ride) { this.vel.x = mx * 0.9; this.vel.z = mz * 0.9; }
      }
    }
    if (hitWall && this.gliding && Math.hypot(this.vel.x, this.vel.z) < 4) this._stow();
    // skateboard: grinding along a wall / ledge scrapes; bike / scooter: a hard hit jolts the camera
    this.ride.grind = this.gadget === 'board' && hitWall && spd0 > 2.5 ? Math.min(1, spd0 / 10) : Math.max(0, this.ride.grind - dt * 6);
    if (hitWall && ride) {
      const lost = spd0 - Math.hypot(this.vel.x, this.vel.z);
      if (lost > 3.5) { this._shakeKick = Math.max(this._shakeKick, Math.min(1, lost / 8)); this.events.push('land:' + Math.min(1, lost / 12).toFixed(2)); }
    }
    // vertical
    const prevY = this.pos.y;
    this.pos.y += this.vel.y * dt;
    const g = this.col.groundAt(this.pos.x, this.pos.z, Math.max(this.pos.y, prevY), RADIUS);
    if (this.pos.y <= g) {
      if (!wasGrounded) {
        const impact = -this._lastVy;
        if (impact > 3) this.events.push('land:' + Math.min(1, impact / 22).toFixed(2));
        if (this.gadget === 'board' && impact > 1.5) this.gadgets?.skateFx?.clack(Math.min(1, impact / 9));
        if (this.gliding) this._stow();
      }
      this.pos.y = g; this.vel.y = 0; this.grounded = true; this.updraftReady = true;
    } else if (this.grounded && this.pos.y - g < STEP && this.vel.y <= 0) {
      this.pos.y = g; this.vel.y = 0;
    } else {
      this.grounded = false;
    }
    this._lastVy = this.vel.y;
    if (this.pos.y < -20) this.spawn(0, 40, 0);
    if (this.vehicle) { this.vehicle.update(dt, env, false); this.vehicle.pushOut(this.pos, RADIUS); } // parked train: smoke + solid body

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (!this.gliding && this.gadget !== 'board' && !ride && this.speed > 0.3) {
      const target = Math.atan2(-this.vel.x, -this.vel.z);
      this.facing += angDiff(this.facing, target) * Math.min(1, dt * 10);
    }
    // camera follows heading while gliding/boarding unless the mouse moved recently
    const mouseIdle = performance.now() - (this._mouseT || 0) > 1200;
    if (this.followCam && mouseIdle && (this.gliding || ((this.gadget === 'board' || ride) && this.speed > 3) || (this.gadget === 'jetpack' && !this.grounded && this.speed > 6))) {
      this.yaw += angDiff(this.yaw, this.facing) * Math.min(1, dt * 1.6);
      if (this.gliding) this.pitch += (-0.22 - this.pitch) * Math.min(1, dt * 1.2);
    }
    // jetpack rumble: sustained while thrusting (stronger when boosting) + decaying ignition kick
    // ride boost (bike sprint / scooter tuck / board Shift): eased 0..1 drives speed lines, FOV kick and a light rumble
    const fxT = (ride || this.gadget === 'board') && this.grounded && shift && inMag > 0.05 && this.speed > 2.5 ? 1 : 0;
    this.ride.fx += (fxT - this.ride.fx) * Math.min(1, dt * (fxT ? 2.5 : 1.8));
    const shTarget = this.thrust ? 0.5 + 0.5 * this.jetBoost : this.ride.fx * (this.gadget === 'bike' ? 0.1 : 0.06) * Math.min(1, this.speed / 8);
    this._shakeAmp += (shTarget - this._shakeAmp) * Math.min(1, dt * 5);
    this._shakeKick *= Math.exp(-dt * 5);
    this._shakeT = (this._shakeT + dt) % 1000;
    this._animate(dt, env);
  }

  // Smooth (sum-of-sines) shake applied in camera space after the camera is placed.
  _applyShake(camera) {
    const a = this._shakeAmp + this._shakeKick * 1.4;
    if (a < 0.002) return;
    const t = this._shakeT, k = (this.mode === 'first' ? 0.3 : 1) * a; // heavily damped in first person
    const n1 = Math.sin(t * 23.1) * 0.6 + Math.sin(t * 37.7 + 1.3) * 0.4;
    const n2 = Math.sin(t * 19.3 + 2.1) * 0.6 + Math.sin(t * 41.9 + 0.7) * 0.4;
    const n3 = Math.sin(t * 29.7 + 4.2) * 0.5 + Math.sin(t * 13.1) * 0.5;
    camera.rotateX(n1 * 0.005 * k); camera.rotateY(n2 * 0.005 * k); camera.rotateZ(n3 * 0.003 * k);
    camera.translateX(n2 * 0.025 * k); camera.translateY(n1 * 0.025 * k);
  }

  _updateGlide(dt, fx, fz) {
    // A/D turn (bank), W dive, S flare
    const turn = -fx;
    this.bank += (turn - this.bank) * Math.min(1, dt * 3);
    this.facing += this.bank * GLIDE_TURN * dt;
    const target = fz > 0.1 ? GLIDE_FAST : fz < -0.1 ? GLIDE_SLOW : GLIDE_SPEED;
    const fwdX = -Math.sin(this.facing), fwdZ = -Math.cos(this.facing);
    const cur = Math.hypot(this.vel.x, this.vel.z);
    const sp = cur + (target - cur) * Math.min(1, dt * 0.9);
    this.vel.x = fwdX * sp; this.vel.z = fwdZ * sp;
    const sink = fz > 0.1 ? 4.2 : fz < -0.1 ? 0.9 : GLIDE_SINK + Math.abs(this.bank) * 0.8;
    this.vel.y += (-sink - this.vel.y) * Math.min(1, dt * 2.5);
  }

  // bike / scooter: steer toward the stick direction (camera space), pedal / throttle up to the cap, brake by pulling back
  _updateRide(dt, wx, wz, inMag, shift, R) {
    const st = this.ride, f0 = this.facing;
    let sp = Math.hypot(this.vel.x, this.vel.z), thr = 0;
    if (inMag > 0.05) {
      const target = Math.atan2(-wx, -wz);
      const d = angDiff(this.facing, target);
      if (Math.abs(d) > 2.4 && sp < 0.8) { this.facing += clamp(d, -2.4 * dt, 2.4 * dt); sp = 0; } // stopped: walk it round
      else if (Math.abs(d) > 2.4) sp = Math.max(0, sp - R.brake * dt); // pull back = brake
      else {
        const rate = R.turn * clamp(0.45 + sp * 0.35, 0.45, 1) / (1 + Math.max(0, sp - 5) * 0.07);
        this.facing += clamp(d, -rate * dt, rate * dt);
        thr = inMag * clamp(Math.cos(d) * 1.3, 0.35, 1);
        const max = (shift ? R.boost : R.max) * inMag;
        if (R.kickMin && (sp < R.kickMin || st.kick > 0)) {
          // e-scooter: kick-start. The motor only engages once rolling, each kick pushes during its plant phase.
          if (st.kick <= 0 && sp < R.kickMin) st.kick = 0.001;
          thr *= sp < R.kickMin * 0.85 ? 0.15 : 1;
        }
        if (sp < max) sp = Math.min(max, sp + (shift ? R.boostAccel : R.accel) * thr * (1 - 0.55 * (sp / max) * (sp / max)) * dt);
        else sp = Math.max(max, sp - R.coast * 3 * dt);
      }
    } else sp = Math.max(0, sp - R.coast * dt);
    if (st.kick > 0) {
      const k0 = st.kick;
      st.kick += dt / R.kickT;
      if (st.kick > 0.2 && k0 < 0.65) sp += R.kick * (Math.min(st.kick, 0.65) - Math.max(k0, 0.2)) / 0.45; // push phase
      if (st.kick >= 1) st.kick = sp < R.kickMin && inMag > 0.05 ? 0.001 : 0;
    }
    st.throttle += (thr - st.throttle) * Math.min(1, dt * 8);
    st.boost += ((shift && thr > 0.05 ? 1 : 0) - st.boost) * Math.min(1, dt * (shift ? 4 : 3));
    // lean into turns: tan(lean) = v * yawRate / g
    const yr = angDiff(f0, this.facing) / Math.max(dt, 1e-4);
    st.yawRate += (yr - st.yawRate) * Math.min(1, dt * 10);
    const leanT = R.lean * clamp(Math.atan(sp * st.yawRate / 9.81), -0.6, 0.6);
    st.lean += (leanT - st.lean) * Math.min(1, dt * 6);
    this.vel.x = -Math.sin(this.facing) * sp;
    this.vel.z = -Math.cos(this.facing) * sp;
  }

  _updateBoard(dt, wx, wz, inMag, shift) {
    const cur = Math.hypot(this.vel.x, this.vel.z), st = this.ride;
    let sp = cur, pushing = false;
    if (inMag > 0.05) {
      const target = Math.atan2(-wx, -wz);
      const d = angDiff(this.facing, target);
      const backwards = Math.abs(d) > 2.4;
      if (backwards && sp < 0.8) { this.facing += clamp(d, -2.4 * dt, 2.4 * dt); sp = 0; } // stopped: turn the board round
      else if (backwards) sp = Math.max(0, sp - 9 * dt); // brake when pulling back
      else {
        const turn = clamp(d, -BOARD_TURN * dt, BOARD_TURN * dt);
        this.facing += turn;
        this.bank += (clamp(d * 1.5, -1, 1) - this.bank) * Math.min(1, dt * 5);
        const max = (shift ? BOARD_BOOST : BOARD_MAX) * inMag;
        // push off with the back foot in strokes while below the cruising speed
        pushing = sp < max - 0.3;
        if (pushing && st.kick <= 0) st.kick = 0.001;
        if (sp >= max) sp -= BOARD_ACCEL * dt;
        else if (st.kick > 0.2 && st.kick < 0.65) sp = Math.min(max, sp + BOARD_ACCEL * 2.2 * dt);
        else if (st.kick <= 0) sp = Math.min(max, sp + BOARD_ACCEL * 0.6 * dt);
      }
    } else {
      sp = Math.max(0, sp - 1.4 * dt); // coast
      this.bank *= 1 - Math.min(1, dt * 4);
    }
    if (st.kick > 0) {
      const k0 = st.kick;
      st.kick += dt / BOARD_PUSH;
      if (k0 < 0.2 && st.kick >= 0.2) this.gadgets?.skateFx?.push(); // shoe scuffs the ground
      if (st.kick >= 1) st.kick = pushing ? 0.001 : 0;
    }
    this.vel.x = -Math.sin(this.facing) * sp;
    this.vel.z = -Math.cos(this.facing) * sp;
  }

  _updatePhoto(dt) {
    const k = this.keys;
    const s = (k.has('ShiftLeft') || k.has('ShiftRight') ? 45 : 10) * dt;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fwd = _dir.set(-Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp);
    const right = _r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    if (k.has('KeyW')) this.photoPos.addScaledVector(fwd, s);
    if (k.has('KeyS')) this.photoPos.addScaledVector(fwd, -s);
    if (k.has('KeyA')) this.photoPos.addScaledVector(right, -s);
    if (k.has('KeyD')) this.photoPos.addScaledVector(right, s);
    if (k.has('Space') || k.has('KeyE')) this.photoPos.y += s;
    if (k.has('ControlLeft') || k.has('KeyQ')) this.photoPos.y -= s;
    this.photoPos.y = Math.max(0.3, this.photoPos.y);
  }

  _animate(dt, env) {
    const ch = this.character;
    if (this.flying) { // in the plane: the plane model has its own pilot
      ch.root.visible = false;
      const sl = this.gadgets?.speedLines;
      if (sl) { sl.setAmount(this.photo ? 0 : clamp((this.speed - 60) / 40, 0, 0.25) + (this.plane?.boostFx || 0) * 0.7); sl.update(dt, env, env.camera); }
      return;
    }
    if (this.driving) { // seated out of sight in the cab; gadgets are stowed (setGadget('walk') on entry)
      ch.root.visible = false;
      const sl = this.gadgets?.speedLines;
      if (sl) { sl.setAmount(this.photo ? 0 : clamp((this.speed - 11) / 12, 0, 0.7)); sl.update(dt, env, env.camera); }
      return;
    }
    ch.root.position.copy(this.pos);
    ch.root.rotation.y = this.facing + Math.PI;
    const ride = RIDE[this.gadget];
    ch.root.rotation.z = ride ? -this.ride.lean : 0; // bikes / scooters lean into the turn about the tyre contact line
    ch.pose = this.gliding ? 'glide' : this.gadget === 'board' ? 'skate' : ride ? 'ride' : this.gadget === 'jetpack' && !this.grounded ? 'jetpack' : 'normal';
    ch.lean = this.bank;
    this.ride.pop = Math.max(0, this.ride.pop - dt * 1.45);
    ch.skatePush = this.gadget === 'board' && this.grounded ? this.ride.kick : 0;
    ch.skatePop = this.gadget === 'board' ? this.ride.pop : 0;
    ch.animate(dt, this.gadget === 'board' || ride ? 0 : this.speed, this.grounded || this.gliding, this.vel.y);
    // tiny body vibration while the jetpack fires (visual only; jetpack + flames ride along)
    const vib = this._shakeAmp + this._shakeKick;
    if (vib > 0.01 && this.gadget === 'jetpack' && !this.photo) {
      const t = this._shakeT;
      ch.root.position.x += Math.sin(t * 61.0) * 0.006 * vib;
      ch.root.position.y += Math.sin(t * 47.0 + 1.1) * 0.005 * vib;
      ch.root.position.z += Math.sin(t * 53.0 + 2.3) * 0.006 * vib;
    }
    // the character's skate IK plants the feet on the deck top
    if (this.gadgets?.board) ch.skateDeck = this.gadgets.board.deckTop ?? 0.093;
    ch.root.visible = this.mode !== 'first' || this.photo;
    // gadget models
    const g = this.gadgets;
    this.gliderOpen += ((this.gliding ? 1 : 0) - this.gliderOpen) * Math.min(1, dt * (this.gliding ? 5 : 8));
    if (g) {
      if (g.jetpack) { g.jetpack.setThrust(this.thrust); g.jetpack.setBoost?.(this.jetBoost); g.jetpack.update(dt, env); }
      if (g.glider) {
        g.glider.group.visible = this.gadget === 'glider' && (this.gliding || (g.glider.openAmount ?? this.gliderOpen) > 0.01);
        g.glider.setOpen(this.gliding ? 1 : 0); g.glider.setBank(-this.bank); g.glider.update(dt, env);
      }
      if (g.board) g.board.update(dt, env, this.gadget === 'board' ? this.speed : 0, this.gadget === 'board' ? this.ride.pop : 0);
      if (g.bike) g.bike.update(dt, env, this, this.gadget === 'bike');
      if (g.scooter) g.scooter.update(dt, env, this, this.gadget === 'scooter');
      if (g.skateFx) g.skateFx.update(dt, this, this.gadget === 'board');
      if (g.speedLines) {
        const sp3 = Math.hypot(this.speed, this.vel.y);
        g.speedLines.setAmount(this.photo ? 0 : clamp((sp3 - 12) / 14 + this.ride.fx * 0.55, 0, 1));
        g.speedLines.update(dt, env, env.camera);
      }
    }
  }

  // ------------------------------------------------------------------ cameras
  updateCamera(camera, dt) {
    const baseFov = this.ctx.settings.get('fov') || 70;
    if (this.photo) {
      if (camera.fov !== this.photoFov) { camera.fov = this.photoFov; camera.updateProjectionMatrix(); }
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      camera.position.copy(this.photoPos);
      camera.lookAt(_t.set(this.photoPos.x - Math.sin(this.yaw) * cp, this.photoPos.y + sp, this.photoPos.z - Math.cos(this.yaw) * cp));
      return;
    }
    if (this.driving && this.vehicle) { this.vehicle.updateCamera(camera, dt); return; }
    if (this.flying && this.plane) { this.plane.updateCamera(camera, dt); return; }
    const sp3 = Math.hypot(this.speed, this.vel.y);
    const fov = baseFov + clamp((sp3 - 8) / 20, 0, 1) * 12 + this.ride.fx * 5;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
    const cp = Math.cos(this.pitch), spn = Math.sin(this.pitch);
    const dir = _dir.set(-Math.sin(this.yaw) * cp, spn, -Math.cos(this.yaw) * cp);
    if (this.mode === 'first') {
      const rd = RIDE[this.gadget];
      const bob = this.grounded && this.gadget !== 'board' && !rd ? Math.sin(this.character.phase) * 0.035 * Math.min(1, this.speed / 4) : 0;
      const eye = this.gliding ? 1.0 : this.gadget === 'board' ? EYE - 0.15 : this.gadget === 'bike' ? EYE - 0.04 + 0.06 * this.ride.boost
        : this.gadget === 'scooter' ? EYE + 0.1 - 0.15 * this.ride.boost : EYE;
      camera.position.set(this.pos.x, this.pos.y + eye + bob, this.pos.z);
      if (rd) camera.position.addScaledVector(_r.set(Math.cos(this.facing), 0, -Math.sin(this.facing)), -Math.sin(this.ride.lean) * eye * 0.8);
      camera.lookAt(_t.copy(camera.position).add(dir));
      this._applyShake(camera);
      return;
    }
    // third person: orbit behind, over the right shoulder; pull back when flying
    this.boomTarget = this.userBoom + (this.gliding ? 5 : (!this.grounded && this.gadget === 'jetpack') ? 3 : this.gadget === 'board' ? 1 : RIDE[this.gadget] ? 1.2 : 0);
    const head = _h.set(this.pos.x, this.pos.y + (this.gliding ? 1.2 : 1.55), this.pos.z);
    const right = _r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    head.addScaledVector(right, this.gliding ? 0 : 0.45);
    this.boom += (this.boomTarget - this.boom) * Math.min(1, dt * 4);
    const want = _w.copy(head).addScaledVector(dir, -this.boom);
    want.y = Math.max(want.y, this.pos.y + 0.3);
    const f = this.col.march(head, want, 20);
    const dist = Math.max(0.6, this.boom * f - 0.25);
    this._boomCur = dist < this._boomCur ? dist : this._boomCur + (dist - this._boomCur) * Math.min(1, dt * 4);
    camera.position.copy(head).addScaledVector(dir, -this._boomCur);
    if (camera.position.y < 0.25) camera.position.y = 0.25;
    camera.lookAt(_t.copy(head).addScaledVector(dir, 2));
    this._applyShake(camera);
  }
}
const _dir = new THREE.Vector3(), _t = new THREE.Vector3(), _h = new THREE.Vector3(), _r = new THREE.Vector3(), _w = new THREE.Vector3();
