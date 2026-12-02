// Slow cinematic flyover of real landmarks, shown behind the menu.
import * as THREE from 'three';

// Each shot: anchor key, duration, and a camera path from -> to (relative to the anchor,
// in polar form: [angle (rad, 0 = south of anchor, + = counter-clockwise), radius, height]) plus look-at height.
const SHOTS = [
  { key: 'bellTower', dur: 14, from: [0.35, 58, 9], to: [1.05, 44, 30], look: 22 },
  { key: 'engineeringFountain', dur: 13, from: [2.6, 46, 5], to: [3.3, 30, 10], look: 4 },
  { key: 'memorialUnion', dur: 13, from: [3.9, 95, 14], to: [4.5, 80, 28], look: 12 },
  { key: 'rossAde', dur: 15, from: [0.4, 300, 70], to: [1.2, 260, 110], look: 0 },
  { key: 'hovde', dur: 13, from: [2.2, 70, 6], to: [2.7, 52, 16], look: 10 },
  { key: 'mackey', dur: 13, from: [5.4, 150, 40], to: [6.1, 130, 60], look: 12 },
  { key: 'armstrong', dur: 13, from: [0.0, 85, 8], to: [0.6, 70, 22], look: 8 },
  { key: '@overview', dur: 18, from: [0.2, 520, 240], to: [1.0, 480, 280], look: 0 },
];
const FADE = 0.9; // seconds of fade at each cut

const ease = (t) => t * t * (3 - 2 * t);

export class Cinematic {
  constructor(ctx, fadeEl) {
    this.ctx = ctx;
    this.fadeEl = fadeEl;
    this.shots = SHOTS.filter((s) => s.key === '@overview' || ctx.data.landmarks[s.key]);
    this.i = 0; this.t = 0;
    this.focus = new THREE.Vector3();
    this._p = new THREE.Vector3(); this._l = new THREE.Vector3();
    this.active = false;
  }
  start() {
    this.active = true;
    this.t = 0;
    this._setFade(1);
    requestAnimationFrame(() => this._setFade(0));
  }
  stop() { this.active = false; this._setFade(0); }
  _setFade(v) { if (this.fadeEl) this.fadeEl.style.opacity = String(v); }

  update(dt, camera) {
    if (!this.active || !this.shots.length) return false;
    const s = this.shots[this.i % this.shots.length];
    this.t += dt;
    if (this.t >= s.dur) { this.t = 0; this.i++; return this.update(0, camera); }
    const lm = s.key === '@overview' ? { x: 0, z: -150 } : this.ctx.data.landmarks[s.key];
    const k = ease(this.t / s.dur);
    const a = THREE.MathUtils.lerp(s.from[0], s.to[0], k);
    const r = THREE.MathUtils.lerp(s.from[1], s.to[1], k);
    const h = THREE.MathUtils.lerp(s.from[2], s.to[2], k);
    camera.position.set(lm.x + Math.sin(a) * r, h, lm.z + Math.cos(a) * r);
    // never sit inside a solid
    const col = this.ctx.collision;
    if (col) for (let n = 0; n < 12 && col.solidAt(camera.position.x, camera.position.y, camera.position.z); n++) camera.position.y += 6;
    this._l.set(lm.x, s.look, lm.z);
    camera.lookAt(this._l);
    const fov = 55;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    // fade near cuts
    const edge = Math.min(this.t, s.dur - this.t);
    this._setFade(edge < FADE ? 1 - edge / FADE : 0);
    // shadow/LOD focus = what we're looking at
    this.focus.set(lm.x, 0, lm.z);
    return true;
  }
}
