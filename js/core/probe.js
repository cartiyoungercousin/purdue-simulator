// scene.environment: procedural sky PMREM, plus (high/ultra) a dynamic reflection probe of the real campus.
//
// Every refresh renders a 256² "composite" cube — the env sky (Preetham, same calibration as the visible sky, no
// sun disc, ground bounce colour below the horizon) with the last captured scene cube alpha-blended over it —
// and PMREMs it into ONE reused render target, so materials never recompile or re-bind.
//
// The scene capture (high/ultra) renders the static campus from the player's eye into a small cube, one face per
// frame (no hitch), with the visible sky, weather, people, traffic, particles and the player hidden and the
// clear alpha = 0, so alpha tells "geometry" from "sky". Captured content dominates near/below the horizon;
// straight up the probe fades toward the sky so a wall next to the player doesn't paint every rooftop.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

const COMPOSITE_SIZE = 256;

export function patchSkyShader(mat, env) {
  // shared by the visible sky and the env sky: saturation/contrast lift, horizon darkening, absolute scale,
  // overcast blend (CIE overcast distribution), optional sun disc and (env only) ground below the horizon.
  mat.uniforms.uSkySat = { value: 1.75 };
  mat.uniforms.uSkyScale = { value: 1 };
  mat.uniforms.uDisk = { value: 1 };
  mat.uniforms.uOvc = { value: new THREE.Vector4(0, 0, 0, 0) }; // rgb zenith radiance (absolute), w amount
  mat.uniforms.uGround = { value: new THREE.Color(0, 0, 0) };
  mat.fragmentShader = mat.fragmentShader
    .replace('uniform vec3 up;', 'uniform vec3 up;\nuniform float uSkySat; uniform float uSkyScale; uniform float uDisk; uniform vec4 uOvc; uniform vec3 uGround;')
    .replace('L0 += ( vSunE * 19000.0 * Fex ) * sundisk;', 'L0 += ( vSunE * 19000.0 * Fex ) * sundisk * uDisk;')
    .replace('gl_FragColor = vec4( retColor, 1.0 );',
      'float skyL = dot(retColor, vec3(0.2126, 0.7152, 0.0722));\n' +
      'retColor = max(mix(vec3(skyL), retColor, uSkySat), 0.0) * mix(0.82, 1.0, smoothstep(0.0, 0.4, direction.y));\n' +
      'retColor = mix(retColor * uSkyScale, uOvc.rgb * (1.0 + 2.0 * max(direction.y, 0.0)) / 3.0, uOvc.w);\n' +
      (env ? 'retColor = mix(retColor, uGround, smoothstep(0.0, -0.06, direction.y));\n' : '') +
      'gl_FragColor = vec4( retColor, 1.0 );');
  return mat;
}

const CompositeShader = {
  uniforms: { tCap: { value: null }, uOn: { value: 1 } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform samplerCube tCap; uniform float uOn; varying vec3 vDir;
    void main(){
      vec3 d = normalize(vDir);
      vec4 c = textureCube(tCap, d);
      float w = c.a * mix(1.0, 0.35, smoothstep(0.08, 0.7, d.y)) * uOn;
      gl_FragColor = vec4(min(c.rgb, vec3(40.0)), clamp(w, 0.0, 1.0));
    }`,
};

export class EnvProbe {
  constructor(ctx) {
    this.ctx = ctx;
    const r = ctx.renderer;
    this.pmrem = new THREE.PMREMGenerator(r);
    // env scene: sky + composite sphere
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    patchSkyShader(this.envSky.material, true);
    this.envSky.material.uniforms.uDisk.value = 0;
    this.envScene.add(this.envSky);
    this.compMat = new THREE.ShaderMaterial({ ...CompositeShader, uniforms: THREE.UniformsUtils.clone(CompositeShader.uniforms),
      side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false });
    this.compMesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), this.compMat);
    this.compMesh.renderOrder = 10; this.compMesh.frustumCulled = false; this.compMesh.visible = false;
    this.envScene.add(this.compMesh);
    this.compRT = new THREE.WebGLCubeRenderTarget(COMPOSITE_SIZE, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.compCam = new THREE.CubeCamera(1, 3000, this.compRT);
    this.envRT = null;
    // scene capture
    this.capRT = null; this.capCam = null; this.capSize = 0;
    this.enabled = false;
    this.face = -1;           // >= 0 while a capture is in progress
    this.capPos = new THREE.Vector3(1e9, 0, 0);
    this.capAge = 1e9;
    this.hasCapture = false;
    this.hidden = [];
    this._hideScan = -1;
    this._cc = new THREE.Color();
    this.dirty = true;
    this.stats = { captures: 0, refreshes: 0 };
  }

  setQuality(q) {
    const on = !!q.probe;
    const size = q.probeSize || 128;
    if (on && (!this.capRT || this.capSize !== size)) {
      this.capRT?.dispose();
      this.capRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
      this.capCam = new THREE.CubeCamera(0.5, 420, this.capRT);
      this.capSize = size;
      this.hasCapture = false;
      this.compMat.uniforms.tCap.value = this.capRT.texture;
    }
    this.enabled = on;
    if (!on) { this.face = -1; this.hasCapture = false; }
    this.compMesh.visible = on && this.hasCapture;
    this.ctx.uniforms.uEnvScene && (this.ctx.uniforms.uEnvScene.value = this.compMesh.visible ? 1 : 0);
    this.dirty = true;
  }

  // copy the current sky look into the env sky
  syncSky(visibleSkyUniforms, sunDir, envScale, ovc, ground) {
    const eu = this.envSky.material.uniforms;
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG', 'uSkySat']) eu[k].value = visibleSkyUniforms[k].value;
    eu.sunPosition.value.copy(sunDir);
    eu.uSkyScale.value = envScale;
    eu.uOvc.value.copy(ovc);
    eu.uGround.value.copy(ground);
  }

  // dynamic objects that must not appear in reflections
  _collectHidden() {
    const { ctx } = this, out = [];
    const sky = ctx.sky;
    if (sky) out.push(sky.sky, sky.clouds, sky.stars, sky.moon);
    const w = ctx.weather;
    if (w) out.push(w.rain, w.snow);
    if (ctx.player?.character?.root) out.push(ctx.player.character.root);
    ctx.scene.traverse((o) => {
      if (o === ctx.scene) return;
      const n = o.name || '';
      if (o.isPoints || o.isSprite || o.isLine ||
        (o.isInstancedMesh && o.frustumCulled === false && o.instanceMatrix.usage === THREE.DynamicDrawUsage) ||
        /^(traffic|character|drivableBoilermaker|gadget|jetpack|glider|board|bs-beam|bs-smoke|pedestrians)/.test(n) ||
        (o.material && !Array.isArray(o.material) && o.material.blending === THREE.AdditiveBlending)) out.push(o);
    });
    // Never hide a light (or a group holding one): a different light set during the capture gives every material a
    // different shader variant, so three.js would swap (and destroy + recompile) programs on capture frames -> hitches.
    const final = [];
    for (const o of out) {
      if (!o) continue;
      if (o.isLight) continue;
      let hasLight = false;
      o.traverse((c) => { if (c.isLight) hasLight = true; });
      if (!hasLight) { final.push(o); continue; }
      o.traverse((c) => { if (c !== o && !c.isLight && (c.isMesh || c.isPoints || c.isLine || c.isSprite)) final.push(c); });
    }
    this.hidden = final;
  }

  // called once per frame before the main render. pos = eye position, moved = distance since last capture
  update(dt, pos) {
    const r = this.ctx.renderer;
    this.capAge += dt;
    if (this.enabled) {
      if (this.face < 0 && (this.capAge > 15 || this.capPos.distanceToSquared(pos) > 40 * 40)) {
        this.face = 0;
        this.capCam.position.set(pos.x, Math.max(1.6, pos.y), pos.z);
        this.capCam.updateMatrixWorld(true);
        if (this._hideScan < 0 || this.stats.captures % 5 === 0) { this._collectHidden(); this._hideScan = 0; }
      }
      if (this.face >= 0) {
        this._captureFace(r, this.face);
        this.face++;
        if (this.face === 6) {
          this.face = -1; this.capAge = 0; this.capPos.copy(this.capCam.position);
          this.hasCapture = true; this.compMesh.visible = true;
          if (this.ctx.uniforms.uEnvScene) this.ctx.uniforms.uEnvScene.value = 1;
          this.stats.captures++;
          this.dirty = true;
        }
        return; // never do the PMREM refresh on a face-capture frame (it runs alone on the next one)
      }
    }
    if (this.dirty && this.face < 0) this._refresh(r);
  }

  _captureFace(r, face) {
    const scene = this.ctx.scene;
    const vis = this.hidden.map((o) => o.visible);
    for (const o of this.hidden) o.visible = false;
    const sm = r.shadowMap, au = sm.autoUpdate, nu = sm.needsUpdate;
    sm.autoUpdate = false; sm.needsUpdate = false;
    const prevRT = r.getRenderTarget(), prevFace = r.getActiveCubeFace(), prevMip = r.getActiveMipmapLevel();
    r.getClearColor(this._cc); const ca = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    const prevXR = r.xr.enabled; r.xr.enabled = false;
    const cam = this.capCam.children[face];
    if (this.capCam.coordinateSystem !== r.coordinateSystem) { this.capCam.coordinateSystem = r.coordinateSystem; this.capCam.updateCoordinateSystem(); }
    r.setRenderTarget(this.capRT, face);
    r.clear();
    r.render(scene, cam);
    r.setRenderTarget(prevRT, prevFace, prevMip);
    r.xr.enabled = prevXR;
    r.setClearColor(this._cc, ca);
    sm.autoUpdate = au; sm.needsUpdate = nu;
    this.hidden.forEach((o, i) => { o.visible = vis[i]; });
  }

  refreshNow() { this._refresh(this.ctx.renderer); }

  _refresh(r) {
    this.dirty = false;
    const prevTM = r.toneMapping;
    this.compCam.update(r, this.envScene);
    r.toneMapping = prevTM;
    if (!this.envRT) this.envRT = this.pmrem.fromCubemap(this.compRT.texture);
    else this.pmrem.fromCubemap(this.compRT.texture, this.envRT);
    this.ctx.scene.environment = this.envRT.texture;
    this.stats.refreshes++;
  }
}
