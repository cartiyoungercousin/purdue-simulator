// Rain streaks and snowflakes in a box that follows the camera; wetness / snow cover ramps.
import * as THREE from 'three';

const BOX = 70, HALF = BOX / 2, TOP = 40;

export class WeatherFX {
  constructor(ctx) {
    this.ctx = ctx;
    this.state = { kind: 'clear', cover: 0.16, overcast: 0, intensity: 0 };
    this.target = { kind: 'clear', cover: 0.16, overcast: 0, intensity: 0 };

    // rain: instanced thin quads stretched vertically
    const RN = 9000;
    const rg = new THREE.InstancedBufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.012, 0, 0, 0.012, 0, 0, 0.012, 1, 0, -0.012, 1, 0]), 3));
    rg.setIndex([0, 1, 2, 0, 2, 3]);
    const off = new Float32Array(RN * 4);
    for (let i = 0; i < RN; i++) off.set([Math.random() * BOX - HALF, Math.random() * TOP, Math.random() * BOX - HALF, Math.random()], i * 4);
    rg.setAttribute('offset', new THREE.InstancedBufferAttribute(off, 4));
    rg.instanceCount = 0;
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: { uTime: ctx.uniforms.uTime, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2(1.5, 0.5) }, uOpacity: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute vec4 offset; uniform float uTime; uniform vec3 uCam; uniform vec2 uWind; varying float vY;
        void main(){
          float speed = 16.0 + offset.w * 6.0;
          vec3 p = offset.xyz;
          p.y = mod(p.y - uTime * speed, ${TOP.toFixed(1)});
          p.xz += uWind * (p.y / speed);
          p.xz = mod(p.xz - uCam.xz + ${HALF.toFixed(1)}, ${BOX.toFixed(1)}) - ${HALF.toFixed(1)} + uCam.xz;
          p.y += uCam.y - 12.0;
          // billboard around y towards camera
          vec3 toCam = normalize(vec3(uCam.x - p.x, 0.0, uCam.z - p.z));
          vec3 side = vec3(toCam.z, 0.0, -toCam.x);
          vec3 wp = p + side * position.x * 1.0 + vec3(uWind.x, -speed, uWind.y) * position.y * 0.045;
          vY = position.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: `uniform float uOpacity; uniform vec3 uLight; varying float vY; void main(){ gl_FragColor = vec4(uLight * 0.8, uOpacity * (0.25 + 0.5 * vY)); }`,
      transparent: true, depthWrite: false,
    });
    this.rain = new THREE.Mesh(rg, this.rainMat);
    this.rain.frustumCulled = false;
    ctx.scene.add(this.rain);

    // snow: points
    const SN = 7000;
    const sp = new Float32Array(SN * 3), ss = new Float32Array(SN);
    for (let i = 0; i < SN; i++) { sp.set([Math.random() * BOX - HALF, Math.random() * TOP, Math.random() * BOX - HALF], i * 3); ss[i] = Math.random(); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sg.setAttribute('seed', new THREE.BufferAttribute(ss, 1));
    this.snowMat = new THREE.ShaderMaterial({
      uniforms: { uTime: ctx.uniforms.uTime, uCam: { value: new THREE.Vector3() }, uOpacity: { value: 0 }, uPR: { value: ctx.renderer.getPixelRatio() }, uLight: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute float seed; uniform float uTime; uniform vec3 uCam; uniform float uPR; varying float vS;
        void main(){
          vec3 p = position;
          float sp = 1.0 + seed * 0.9;
          p.y = mod(p.y - uTime * sp, ${TOP.toFixed(1)});
          p.x += sin(uTime * 0.7 + seed * 40.0) * 1.2 + uTime * 0.6;
          p.z += cos(uTime * 0.5 + seed * 23.0) * 1.2;
          p.xz = mod(p.xz - uCam.xz + ${HALF.toFixed(1)}, ${BOX.toFixed(1)}) - ${HALF.toFixed(1)} + uCam.xz;
          p.y += uCam.y - 12.0;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min((2.0 + seed * 3.0) * uPR * (22.0 / max(1.0, -mv.z)), 7.0 * uPR);
          vS = seed;
        }`,
      fragmentShader: `uniform float uOpacity; uniform vec3 uLight; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
          gl_FragColor = vec4(uLight, uOpacity * (1.0 - smoothstep(0.1, 0.5, d))); }`,
      transparent: true, depthWrite: false,
    });
    this.snow = new THREE.Points(sg, this.snowMat);
    this.snow.frustumCulled = false;
    ctx.scene.add(this.snow);
  }

  setTarget(kind, cloud = null) {
    const t = this.target;
    t.kind = kind;
    t.cover = cloud ?? ({ clear: 0.16, cloudy: 0.75, rain: 0.95, storm: 1, snow: 0.95, fog: 0.8 }[kind] ?? 0.3);
    t.overcast = { clear: 0, cloudy: 0.25, rain: 0.85, storm: 0.95, snow: 0.75, fog: 0.7 }[kind] ?? 0;
    t.intensity = kind === 'rain' || kind === 'snow' || kind === 'storm' ? 1 : 0;
  }

  /** Skip the ramp: the world opens with this weather already here (snow on the ground, puddles filled). */
  settle() {
    Object.assign(this.state, this.target);
    const u = this.ctx.uniforms, k = this.target.kind;
    u.uSnow.value = k === 'snow' ? 1 : 0; u.uWet.value = k === 'rain' || k === 'storm' ? 1 : 0;
  }

  update(dt, env) {
    const s = this.state, t = this.target, k = Math.min(1, dt * 0.4);
    s.cover += (t.cover - s.cover) * k;
    s.overcast += (t.overcast - s.overcast) * k;
    if (s.kind !== t.kind) { s.intensity -= dt * 0.5; if (s.intensity <= 0) { s.intensity = 0; s.kind = t.kind; } }
    else s.intensity += (t.intensity - s.intensity) * k;
    const u = this.ctx.uniforms;
    // wetness builds during rain and dries slowly; snow accumulates while snowing
    if (s.kind === 'rain' || s.kind === 'storm') u.uWet.value = Math.min(1, u.uWet.value + dt * 0.05 * s.intensity);
    else u.uWet.value = Math.max(0, u.uWet.value - dt * 0.004);
    if (s.kind === 'snow') u.uSnow.value = Math.min(1, u.uSnow.value + dt * 0.012 * s.intensity);
    else u.uSnow.value = Math.max(0, u.uSnow.value - dt * 0.003);
    env.weather = s.kind; env.wet = u.uWet.value; env.snow = u.uSnow.value;

    const cam = env.camera.position;
    const light = 0.25 + 0.75 * (1 - env.night);
    const rain = s.kind === 'rain' ? s.intensity : s.kind === 'storm' ? Math.min(1, s.intensity * 1.25) : 0;
    // lightning: random bolts during storms; flash decays quickly with a flicker
    this.flash = Math.max(0, (this.flash || 0) - dt * 3.2);
    if (s.kind === 'storm' && s.intensity > 0.5) {
      this._bolt = (this._bolt ?? 6) - dt;
      if (this._bolt <= 0) {
        this._bolt = 4 + Math.random() * 11;
        this.flash = 1;
        this._flicker = Math.random() < 0.6 ? 0.18 : 0;
        const dist = 0.4 + Math.random() * 2.6; // km -> thunder delay ~ 3 s/km
        this.onLightning?.(dist * 2.9, Math.max(0.25, 1 - dist / 3.2));
      }
      if (this._flicker && this.flash < 0.55) { this.flash = 0.9; this._flicker = 0; }
    }
    s.flash = this.flash;
    const snow = s.kind === 'snow' ? s.intensity : 0;
    this.rain.visible = rain > 0.01;
    this.snow.visible = snow > 0.01;
    this.rain.geometry.instanceCount = Math.floor(9000 * rain);
    this.rainMat.uniforms.uOpacity.value = 0.55 * rain;
    this.rainMat.uniforms.uCam.value.copy(cam);
    this.rainMat.uniforms.uLight.value.setScalar(light);
    this.snowMat.uniforms.uOpacity.value = 0.95 * snow;
    this.snowMat.uniforms.uCam.value.copy(cam);
    this.snowMat.uniforms.uLight.value.setScalar(0.35 + 0.65 * light);
    this.snow.geometry.setDrawRange(0, Math.floor(7000 * snow));
  }
}
