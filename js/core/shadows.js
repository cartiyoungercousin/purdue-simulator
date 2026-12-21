// Sun shadows: view-fitted, texel-snapped shadow cameras; one cascade on medium, two on high/ultra.
//
// Both cascades live in ONE shadow-map atlas (2:1, near cascade left, far cascade right) owned by the sun light,
// so cascades cost no extra texture unit in any material (materials here already use up to 16 samplers).
// The renderer draws the casters once per cascade viewport. Only the near cascade's matrix reaches the shaders;
// the far cascade's coordinates are an affine remap of it (same light orientation), passed in the shared
// uniforms CSC_U and applied by the shadow chunks patched in atmosphere.js.
//
// Each cascade covers a horizontal square of receivers centred AHEAD of the camera (its size never changes as you
// turn → no shimmer), from the ground to a little above the camera. The light-space box is fitted tightly
// around that volume (at a low sun this roughly doubles resolution along the shadows), its extents are
// quantised, and its centre is snapped to whole shadow-map texels.
import * as THREE from 'three';
import { CSC_U } from './atmosphere.js';

const UP = new THREE.Vector3(0, 1, 0);
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3(), _t = new THREE.Vector3();
const _pm = new THREE.Matrix4();
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const HALF_X = new THREE.Matrix4().makeScale(0.5, 1, 1);

// receiver half-sizes (m) per tier: [near, far]
const LAYOUT = { medium: [95], high: [42, 175], ultra: [50, 240] };
// The far cascade is cached: it is re-rendered every FAR_EVERY frames (sooner when the view has swung or moved away from
// the area it covers, or the light moved), and on the frames between only the near half of the atlas is cleared and drawn.
const FAR_EVERY = 4, FAR_SLACK = 14; // frames, metres
/** which cascade is being drawn (0 near, 1 far): lets small near-only casters skip the far one in onBeforeShadow */
export const SHADOW_PASS = { cascade: 0 };
const CASTER_REACH = 420; // m toward the sun that casters are still captured (long low-sun shadows)

export class SunShadows {
  constructor(scene, sunLight) {
    this.light = sunLight;
    this.boxes = [{ pos: new THREE.Vector3() }, { pos: new THREE.Vector3() }];
    this.L = new THREE.Vector3(0, 1, 0);
    this.n = 0;
    this.farAge = 1e9; this.farX = 0; this.farZ = 0; this.farY = 0; this.farL = new THREE.Vector3();
    const sh = sunLight.shadow, self = this;
    // per-viewport matrices: viewport 0 = near cascade (its matrix goes to the shaders), 1 = far cascade
    sh.updateMatrices = function (light, vp = 0) {
      const b = self.boxes[vp], cam = this.camera;
      SHADOW_PASS.cascade = vp;
      if (cam.left !== -b.hw || cam.top !== b.hh || cam.far !== b.far) {
        cam.left = -b.hw; cam.right = b.hw; cam.top = b.hh; cam.bottom = -b.hh; cam.near = 1; cam.far = b.far;
        cam.updateProjectionMatrix();
      }
      cam.position.copy(b.pos);
      cam.lookAt(_t.copy(b.pos).sub(self.L));
      cam.updateMatrixWorld();
      _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(_pm);
      if (vp === 0) {
        this.matrix.multiplyMatrices(BIAS, _pm);
        if (self.n === 2) this.matrix.premultiply(HALF_X);
      }
    };
  }

  apply(q) {
    const lay = !q.shadows ? null : (q.cascades ?? 2) >= 2 ? (LAYOUT[q.name] || LAYOUT.high) : LAYOUT.medium;
    this.layout = lay;
    this.n = lay ? lay.length : 0;
    const light = this.light, sh = light.shadow;
    light.castShadow = !!lay;
    CSC_U.puCsc0.value[3] = this.n === 2 ? 1 : 0;
    if (!lay) return;
    const size = q.shadowMapSize || 2048;
    sh._frameExtents.set(this.n, 1);
    sh._viewportCount = this.n;
    sh._viewports = this.n === 2 ? [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(1, 0, 1, 1)] : [new THREE.Vector4(0, 0, 1, 1)];
    const want = size * this.n;
    if (sh.mapSize.x !== size || !sh.map || sh.map.width !== want) {
      sh.mapSize.set(size, size);
      sh.map?.dispose(); sh.map = null;
    }
    if (sh.map) sh.map.scissorTest = false;
    sh.autoUpdate = true;
    this.farAge = 1e9;
  }

  // camera: the view camera; L: unit vector toward the light; enabled=false freezes the map (overcast)
  update(camera, L, enabled = true) {
    const lay = this.layout;
    if (!lay) return;
    const sh = this.light.shadow;
    sh.autoUpdate = enabled;
    if (!enabled) return;
    this.L.copy(L);
    this._fit(this.boxes[0], camera, L, lay[0], 0.55, this.n === 1 ? 45 : 30);
    if (this.n === 2) {
      const b = this.boxes[1], H = lay[1], map = sh.map;
      camera.getWorldDirection(_f);
      const fl = Math.hypot(_f.x, _f.z), ahead = H * 0.62 * Math.min(1, fl * 1.5) / Math.max(fl, 1e-4);
      const cx = camera.position.x + _f.x * ahead, cz = camera.position.z + _f.z * ahead;
      const off = Math.hypot(cx - this.farX, cz - this.farZ), age = ++this.farAge;
      const far = !map || age >= FAR_EVERY || (age >= 2 && off > FAR_SLACK) || off > H * 0.4 || Math.abs(camera.position.y - this.farY) > 20 || this.farL.dot(L) < 0.9999995;
      if (far) {
        this._fit(b, camera, L, H, 0.62, 70);
        this.farAge = 0; this.farX = cx; this.farZ = cz; this.farY = camera.position.y; this.farL.copy(L);
      }
      sh._viewportCount = far ? 2 : 1;
      if (map) { map.scissorTest = !far; map.scissor.set(0, 0, far ? map.width : map.width >> 1, map.height); }
    }
    if (this.n === 2) {
      // far-cascade atlas coords = near atlas coords * S + O  (see puCascadeShadow)
      const a = this.boxes[0], b = this.boxes[1];
      const sx = a.hw / b.hw, sy = a.hh / b.hh, sz = (a.far - 1) / (b.far - 1);
      const ox = 0.5 - 0.5 * sx + (a.cx - b.cx) / (2 * b.hw), oy = 0.5 - 0.5 * sy + (a.cy - b.cy) / (2 * b.hh);
      const oz = (b.zPos - a.zPos) / (b.far - 1);
      const S = CSC_U.puCsc0.value, O = CSC_U.puCsc1.value;
      S[0] = sx; S[1] = sy; S[2] = sz;
      O[0] = 0.5 + 0.5 * ox; O[1] = oy; O[2] = oz - b.extraBias;
    }
    // light direction for the lighting uniforms (position − target)
    this.light.target.position.copy(this.boxes[0].pos).sub(L);
    this.light.position.copy(this.boxes[0].pos);
    this.light.updateMatrixWorld(); this.light.target.updateMatrixWorld();
  }

  _fit(box, camera, L, H, aheadK, yMin) {
    const cp = camera.position;
    camera.getWorldDirection(_f);
    const fl = Math.hypot(_f.x, _f.z);
    const ahead = H * aheadK * Math.min(1, fl * 1.5);
    const cx0 = cp.x + (fl > 1e-4 ? _f.x / fl : 0) * ahead, cz0 = cp.z + (fl > 1e-4 ? _f.z / fl : 0) * ahead;
    const yTop = Math.max(yMin, cp.y + 10);
    // light basis (matches Object3D.lookAt for a camera looking along -L with up = +y)
    _x.crossVectors(UP, L);
    if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0);
    _x.normalize();
    _y.crossVectors(L, _x);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      _p.set(cx0 + (k & 1 ? H : -H), k & 2 ? yTop : 0, cz0 + (k & 4 ? H : -H));
      const a = _p.dot(_x), b = _p.dot(_y), c = _p.dot(L);
      if (a < x0) x0 = a; if (a > x1) x1 = a;
      if (b < y0) y0 = b; if (b > y1) y1 = b;
      if (c < z0) z0 = c; if (c > z1) z1 = c;
    }
    const size = this.light.shadow.mapSize.x;
    const q = Math.max(2, H / 16);
    const hw = Math.ceil((x1 - x0) * 0.5 / q) * q, hh = Math.ceil((y1 - y0) * 0.5 / q) * q;
    const tx = 2 * hw / size, ty = 2 * hh / size;
    const cx = Math.round((x0 + x1) * 0.5 / tx) * tx, cy = Math.round((y0 + y1) * 0.5 / ty) * ty;
    const zPos = Math.ceil((z1 + CASTER_REACH) / 10) * 10;
    box.pos.set(0, 0, 0).addScaledVector(_x, cx).addScaledVector(_y, cy).addScaledVector(L, zPos);
    box.hw = hw; box.hh = hh; box.cx = cx; box.cy = cy; box.zPos = zPos;
    box.far = Math.ceil((zPos - z0 + 20) / 50) * 50;
    const texel = Math.max(tx, ty);
    box.texel = texel;
    box.extraBias = 0;
    const sh = this.light.shadow;
    if (box === this.boxes[0]) {
      // one normal offset for both cascades (it is applied in the vertex shader): ~1.5 near texels;
      // the far cascade gets an additional constant depth bias through its remap (extraBias)
      sh.normalBias = texel * 1.5;
      sh.bias = -(texel * 0.35) / box.far;
    } else {
      box.extraBias = (texel * 1.2) / box.far;
    }
  }
}
