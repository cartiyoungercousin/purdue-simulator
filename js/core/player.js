// Player controller: WASD + mouse look, sprint, jump, first/third person, collision, touch support.
import * as THREE from 'three';
import { Character } from './character.js';
import { STEP } from './collision.js';

const RADIUS = 0.32, HEIGHT = 1.8, EYE = 1.62;
const WALK = 4.2, SPRINT = 9.0, ACCEL = 14, AIR = 3, GRAVITY = 22, JUMP = 7.2;

export class Player {
  constructor(ctx, collision, canvas) {
    this.ctx = ctx;
    this.col = collision;
    this.canvas = canvas;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;       // camera yaw (0 = north / -z, + = turn left)
    this.pitch = -0.12;
    this.facing = 0;    // character facing yaw
    this.grounded = true;
    this.mode = ctx.settings.get('camera') || 'third';
    this.boom = 4.6; this.boomTarget = 4.6; this._boomCur = 4.6;
    this.keys = new Set();
    this.enabled = false;
    this.speed = 0;
    this.character = new Character();
    this.character.apply(ctx.settings.get('character'));
    ctx.scene.add(this.character.root);
    ctx.settings.onChange((k, v) => {
      if (k === 'character') this.character.apply(v);
      if (k === 'camera') this.mode = v;
    });
    this.touch = { move: new THREE.Vector2(), active: false };
    this._bind();
  }

  _bind() {
    const c = this.canvas;
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
      if (e.code === 'KeyV') this.ctx.settings.set('camera', this.mode === 'first' ? 'third' : 'first');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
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
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * s * inv, -1.45, 1.35);
    });
    addEventListener('wheel', (e) => {
      if (!this.enabled || this.mode !== 'third') return;
      this.boomTarget = THREE.MathUtils.clamp(this.boomTarget + Math.sign(e.deltaY) * 0.8, 2.2, 14);
    }, { passive: true });

    // --- touch: left half = joystick, right half = look, double tap = jump
    let lookId = null, moveId = null, lx = 0, ly = 0, mx0 = 0, my0 = 0, lastTap = 0;
    c.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth / 2 && moveId === null) { moveId = t.identifier; mx0 = t.clientX; my0 = t.clientY; this.touch.active = true; }
        else if (lookId === null) {
          lookId = t.identifier; lx = t.clientX; ly = t.clientY;
          const now = performance.now(); if (now - lastTap < 300) this.keys.add('TouchJump'); lastTap = now;
        }
      }
      e.preventDefault();
    }, { passive: false });
    c.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === moveId) this.touch.move.set((t.clientX - mx0) / 60, (t.clientY - my0) / 60).clampLength(0, 1);
        if (t.identifier === lookId) {
          const s = 0.005 * (this.ctx.settings.get('sensitivity') || 1);
          this.yaw -= (t.clientX - lx) * s; this.pitch = THREE.MathUtils.clamp(this.pitch - (t.clientY - ly) * s, -1.45, 1.35);
          lx = t.clientX; ly = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === moveId) { moveId = null; this.touch.move.set(0, 0); this.touch.active = false; }
        if (t.identifier === lookId) lookId = null;
      }
    };
    c.addEventListener('touchend', end); c.addEventListener('touchcancel', end);
  }

  spawn(x, z, yaw = 0) {
    // find a free spot by spiralling outwards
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
  }

  update(dt) {
    const k = this.keys;
    // input direction in camera space
    let fx = 0, fz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fz -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) fx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) fx += 1;
    if (this.touch.active) { fx += this.touch.move.x; fz -= this.touch.move.y; }
    const len = Math.hypot(fx, fz);
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || (this.touch.active && this.touch.move.length() > 0.95);
    const maxS = (sprint ? SPRINT : WALK) * Math.min(1, len);
    let wx = 0, wz = 0;
    if (len > 0.01) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      // forward = (-sin, -cos), right = (cos, -sin)
      wx = (-s * fz + c * fx) / Math.max(1, len);
      wz = (-c * fz - s * fx) / Math.max(1, len);
      const n = Math.hypot(wx, wz) || 1; wx /= n; wz /= n;
    }
    const a = this.grounded ? ACCEL : AIR;
    const tx = wx * maxS, tz = wz * maxS;
    this.vel.x += (tx - this.vel.x) * Math.min(1, a * dt);
    this.vel.z += (tz - this.vel.z) * Math.min(1, a * dt);

    if ((k.has('Space') || k.has('TouchJump')) && this.grounded) { this.vel.y = JUMP; this.grounded = false; }
    k.delete('TouchJump');
    this.vel.y -= GRAVITY * dt;

    // integrate horizontally in sub-steps (avoid tunnelling)
    const steps = Math.max(1, Math.ceil((Math.hypot(this.vel.x, this.vel.z) * dt) / 0.25));
    for (let i = 0; i < steps; i++) {
      this.pos.x += (this.vel.x * dt) / steps;
      this.pos.z += (this.vel.z * dt) / steps;
      this.col.resolve(this.pos, RADIUS, HEIGHT);
    }
    // vertical
    this.pos.y += this.vel.y * dt;
    const g = this.col.groundAt(this.pos.x, this.pos.z, Math.max(this.pos.y, this.pos.y - this.vel.y * dt), RADIUS);
    if (this.pos.y <= g) {
      this.pos.y = g; this.vel.y = 0; this.grounded = true;
    } else if (this.grounded && this.pos.y - g < STEP && this.vel.y <= 0) {
      this.pos.y = g; this.vel.y = 0; // stick to small step-downs
    } else {
      this.grounded = false;
    }
    if (this.pos.y < -20) this.spawn(0, 40, 0);

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.speed > 0.3) {
      const target = Math.atan2(-this.vel.x, -this.vel.z);
      let d = target - this.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 10);
    }
    const ch = this.character;
    ch.root.position.copy(this.pos);
    ch.root.rotation.y = this.facing + Math.PI;
    ch.animate(dt, this.speed, this.grounded, this.vel.y);
    ch.root.visible = this.mode !== 'first';
  }

  updateCamera(camera, dt) {
    const fov = this.ctx.settings.get('fov') || 70;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dir = _dir.set(-Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp);
    if (this.mode === 'first') {
      const bob = this.grounded ? Math.sin(this.character.phase * 1) * 0.035 * Math.min(1, this.speed / 4) : 0;
      camera.position.set(this.pos.x, this.pos.y + EYE + bob, this.pos.z);
      camera.lookAt(_t.copy(camera.position).add(dir));
      return;
    }
    // third person: orbit behind, over the right shoulder
    const head = _h.set(this.pos.x, this.pos.y + 1.55, this.pos.z);
    const right = _r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    head.addScaledVector(right, 0.45);
    this.boom += (this.boomTarget - this.boom) * Math.min(1, dt * 8);
    const want = _w.copy(head).addScaledVector(dir, -this.boom);
    want.y = Math.max(want.y, this.pos.y + 0.3);
    const f = this.col.march(head, want, 20);
    const dist = Math.max(0.6, this.boom * f - 0.25);
    // smooth only when extending (snap in when blocked)
    this._boomCur = dist < this._boomCur ? dist : this._boomCur + (dist - this._boomCur) * Math.min(1, dt * 4);
    camera.position.copy(head).addScaledVector(dir, -this._boomCur);
    if (camera.position.y < 0.25) camera.position.y = 0.25;
    camera.lookAt(_t.copy(head).addScaledVector(dir, 2));
  }
}
const _dir = new THREE.Vector3(), _t = new THREE.Vector3(), _h = new THREE.Vector3(), _r = new THREE.Vector3(), _w = new THREE.Vector3();
