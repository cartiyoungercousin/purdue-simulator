// Sky dome, clouds, stars, moon, sun/moon light, hemisphere light, fog, environment map.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { solarPosition, dirFromAngles, moonPhase } from './env.js';

const tmpC = new THREE.Color();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class SkySystem {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, renderer } = ctx;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.moonDir = new THREE.Vector3(0, 1, 0);
    this.elevation = 0.5;
    this.sunColor = new THREE.Color();

    // --- Preetham sky
    this.sky = new Sky();
    this.sky.scale.setScalar(9000);
    this.sky.material.depthWrite = false;
    this.sky.renderOrder = -10;
    // richer, deeper sky: boost saturation + contrast of the Preetham output before tone mapping
    this.sky.material.uniforms.uSkySat = { value: 1.75 };
    this.sky.material.fragmentShader = this.sky.material.fragmentShader
      .replace('uniform vec3 up;', 'uniform vec3 up;\nuniform float uSkySat;')
      .replace('gl_FragColor = vec4( retColor, 1.0 );',
        'float skyL = dot(retColor, vec3(0.2126, 0.7152, 0.0722));\n' +
        'retColor = max(mix(vec3(skyL), retColor, uSkySat), 0.0) * mix(0.82, 1.0, smoothstep(0.0, 0.4, direction.y));\n' +
        'gl_FragColor = vec4( retColor, 1.0 );');
    this.sky.frustumCulled = false;
    const u = this.sky.material.uniforms;
    u.turbidity.value = 4; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    scene.add(this.sky);

    // --- Stars
    const N = 2600, pos = new Float32Array(N * 3), size = new Float32Array(N), seed = new Float32Array(N);
    let s = 1234567;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      const z = rnd() * 0.97 + 0.03, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
      pos.set([Math.cos(t) * r * 4000, z * 4000, Math.sin(t) * r * 4000], i * 3);
      size[i] = 0.6 + Math.pow(rnd(), 6) * 3.2; seed[i] = rnd() * 100;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('size', new THREE.BufferAttribute(size, 1));
    sg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0 }, uTime: ctx.uniforms.uTime, uPR: { value: renderer.getPixelRatio() } },
      vertexShader: `attribute float size; attribute float seed; uniform float uTime; uniform float uPR; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
          vA = 0.65 + 0.35 * sin(uTime * (1.5 + fract(seed) * 3.0) + seed);
          gl_PointSize = size * uPR * 1.4; }`,
      fragmentShader: `uniform float uOpacity; varying float vA;
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = 1.0 - smoothstep(0.0, 0.5, d);
          gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * 1.6, a * vA * uOpacity); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.stars = new THREE.Points(sg, this.starMat);
    this.stars.frustumCulled = false; this.stars.renderOrder = -9;
    scene.add(this.stars);

    // --- Moon (sprite with phase shading)
    const mc = document.createElement('canvas'); mc.width = mc.height = 256;
    this.moonCanvas = mc;
    this.moonTex = new THREE.CanvasTexture(mc); this.moonTex.colorSpace = THREE.SRGBColorSpace;
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.moonTex, transparent: true, depthWrite: false, fog: false, color: 0xffffff }));
    this.moon.scale.setScalar(260); this.moon.renderOrder = -8;
    scene.add(this.moon);
    this._drawMoon(moonPhase(new Date()));

    // --- Cloud dome (procedural fbm)
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: ctx.uniforms.uTime, uCover: { value: 0.35 }, uSun: { value: this.sunDir }, uSunCol: { value: new THREE.Color(1, 1, 1) },
        uAmb: { value: new THREE.Color(0.6, 0.65, 0.75) }, uNight: ctx.uniforms.uNight, uWind: { value: new THREE.Vector2(0.004, 0.0015) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform float uTime; uniform float uCover; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uAmb; uniform float uNight; uniform vec2 uWind; varying vec3 vDir;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<6;i++){ s += a*n(p); p = p*2.03 + 17.1; a *= 0.5; } return s; }
        void main(){
          if (vDir.y < 0.0) discard;
          vec2 uv = vDir.xz / (vDir.y + 0.12) * 1.25;
          vec2 w = uWind * uTime * 60.0;
          // cumulus: billowy base shape + erosion detail
          float base = fbm(uv * 0.9 + w);
          float detail = fbm(uv * 3.3 - w * 1.6);
          float d = base * 0.78 + detail * 0.32;
          float edge = 0.76 - uCover * 0.62;
          float c = smoothstep(edge - 0.02, edge + 0.16, d);
          // self-shadow: sample density a little toward the sun -> bright tops, grey bellies
          vec2 sdir = normalize(uSun.xz + 1e-4) * 0.11;
          float d2 = fbm((uv + sdir) * 0.9 + w) * 0.78 + fbm((uv + sdir) * 3.3 - w * 1.6) * 0.32;
          float lit = clamp(0.62 + (d - d2) * 4.0, 0.25, 1.15);
          float thick = smoothstep(edge, edge + 0.45, d);
          float sunAmt = pow(max(dot(normalize(vDir), uSun), 0.0), 8.0);
          vec3 col = uAmb * mix(1.05, 0.62, thick * (0.4 + uCover * 0.6)) + uSunCol * lit * (0.55 + 0.8 * sunAmt) * (1.0 - thick * 0.35);
          // silver lining near the sun
          col += uSunCol * sunAmt * (1.0 - c) * 0.6;
          float horizon = smoothstep(0.0, 0.2, vDir.y);
          gl_FragColor = vec4(col, c * horizon * 0.97);
        }`,
      transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
    });
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), this.cloudMat);
    this.clouds.renderOrder = -7; this.clouds.frustumCulled = false;
    scene.add(this.clouds);

    // --- Lights
    this.hemi = new THREE.HemisphereLight(0xbfd6ff, 0x5a4a38, 0.6);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = !!ctx.quality.shadows;
    const sc = this.sun.shadow.camera;
    sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 10; sc.far = 900;
    this.sun.shadow.mapSize.setScalar(ctx.quality.shadowMapSize);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    this.sun.shadow.radius = 3;
    scene.add(this.sun, this.sun.target);

    // --- Fog
    scene.fog = new THREE.FogExp2(0xbfd0e0, 0.0012);

    // --- Environment map from the sky (regenerated occasionally)
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky(); this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);
    this.envRT = null;
    this._envTimer = 999;
    this._lastEnvElev = 99;
  }

  _drawMoon(phase) {
    const c = this.moonCanvas.getContext('2d');
    c.clearRect(0, 0, 256, 256);
    const g = c.createRadialGradient(128, 128, 20, 128, 128, 128);
    g.addColorStop(0, 'rgba(220,225,255,0.35)'); g.addColorStop(1, 'rgba(220,225,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    c.save(); c.beginPath(); c.arc(128, 128, 38, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#1b1d24'; c.fillRect(0, 0, 256, 256);
    // lit part: ellipse terminator
    const k = Math.cos(phase * Math.PI * 2); // 1 new .. -1 full
    c.fillStyle = '#f4f1e6';
    c.beginPath();
    const waxing = phase < 0.5;
    c.arc(128, 128, 38, -Math.PI / 2, Math.PI / 2, !waxing);
    c.ellipse(128, 128, Math.abs(k) * 38, 38, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === waxing ? !waxing : waxing);
    c.fill();
    c.fillStyle = 'rgba(120,120,130,0.25)';
    for (const [x, y, r] of [[118, 115, 9], [140, 135, 6], [125, 145, 5], [138, 110, 4]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    c.restore();
    this.moonTex.needsUpdate = true;
  }

  // date = Date representing the simulated instant
  update(dt, env, date, weatherState) {
    const { ctx } = this;
    const sp = solarPosition(date);
    this.elevation = sp.elevation;
    dirFromAngles(sp.elevation, sp.azimuth, this.sunDir);
    // crude moon: opposite azimuth shifted by phase
    const ph = moonPhase(date);
    const moonAz = sp.azimuth + Math.PI + (ph - 0.5) * Math.PI * 2 * 0.9;
    const moonEl = -sp.elevation * 0.85 + 0.25;
    dirFromAngles(moonEl, moonAz, this.moonDir);

    const elevDeg = sp.elevation * 180 / Math.PI;
    const night = 1 - smooth(-9, 3, elevDeg);
    env.night = night;
    ctx.uniforms.uNight.value = night;
    env.sunDir.copy(this.sunDir);

    const cover = weatherState.cover; // 0..1
    const overcast = weatherState.overcast; // 0..1 (rain/snow/fog)

    // sky uniforms
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.turbidity.value = 2.2 + overcast * 12;
    u.rayleigh.value = THREE.MathUtils.lerp(2.3, 0.6, overcast) + (1 - smooth(-2, 15, elevDeg)) * 1.2;
    u.mieCoefficient.value = 0.0022 + overcast * 0.02;
    const cam = env.camera;
    this.sky.position.copy(cam.position);
    this.clouds.position.copy(cam.position);
    this.stars.position.copy(cam.position);
    this.stars.rotation.y = (env.elapsed * 0.002) % (Math.PI * 2);
    this.starMat.uniforms.uOpacity.value = night * (1 - overcast * 0.9) * (1 - cover * 0.6);
    this.moon.position.copy(cam.position).addScaledVector(this.moonDir, 3800);
    this.moon.material.opacity = smooth(-0.05, 0.1, moonEl) * (1 - overcast * 0.85) * (0.25 + 0.75 * night);

    // sun colour by elevation
    const warm = 1 - smooth(2, 25, elevDeg);
    const sunCol = this.sunColor.setRGB(1, 1 - warm * 0.35, 1 - warm * 0.62);
    const dayI = smooth(-4, 10, elevDeg);
    const moonI = night * 0.28 * (0.3 + 0.7 * (1 - Math.abs(ph - 0.5) * 2));
    const useMoon = dayI < 0.08;
    const lightDir = useMoon ? this.moonDir : this.sunDir;
    this.sun.color.copy(useMoon ? tmpC.setRGB(0.62, 0.72, 1.0) : sunCol);
    this.sun.intensity = useMoon ? moonI * (1 - overcast * 0.7) : (0.12 + 3.1 * dayI) * (1 - overcast * 0.72) * (1 - cover * 0.25);
    // shadow camera follows player, snapped to texels
    const p = env.player;
    const texel = 220 / this.sun.shadow.mapSize.x;
    const tx = Math.round(p.x / texel) * texel, tz = Math.round(p.z / texel) * texel;
    const ld = lightDir.y > 0.05 ? lightDir : tmpV.set(lightDir.x, 0.05, lightDir.z).normalize();
    this.sun.position.set(tx + ld.x * 400, ld.y * 400, tz + ld.z * 400);
    this.sun.target.position.set(tx, 0, tz);
    this.sun.target.updateMatrixWorld();

    // hemisphere
    this.hemi.intensity = THREE.MathUtils.lerp(0.2, 0.78, dayI) * (1 - overcast * 0.2) + overcast * 0.45 * dayI;
    this.hemi.color.setRGB(0.62 + 0.15 * dayI, 0.72 + 0.1 * dayI, 1.0).lerp(tmpC.setRGB(0.75, 0.78, 0.82), overcast);
    this.hemi.groundColor.setRGB(0.32 * (0.3 + dayI), 0.27 * (0.3 + dayI), 0.22 * (0.3 + dayI));
    if (night > 0.5) this.hemi.color.lerp(tmpC.setRGB(0.25, 0.3, 0.5), (night - 0.5) * 1.6);

    // fog colour ~ horizon colour
    const fogDay = tmpC.setRGB(0.74, 0.82, 0.9).lerp(tmpC2.setRGB(0.95, 0.72, 0.55), warm * dayI * 0.7);
    fogDay.lerp(tmpC2.setRGB(0.68, 0.7, 0.73), overcast);
    const fogNight = tmpC3.setRGB(0.035, 0.045, 0.075);
    ctx.scene.fog.color.copy(fogNight).lerp(fogDay, dayI);
    const q = ctx.quality.fog;
    ctx.scene.fog.density = (0.00055 + overcast * 0.0016 + (weatherState.kind === 'fog' ? 0.006 : 0) + night * 0.0003) * q;

    // clouds
    const cm = this.cloudMat.uniforms;
    cm.uCover.value = THREE.MathUtils.clamp(cover * 0.85 + overcast * 0.35, 0.05, 0.98);
    cm.uSunCol.value.copy(sunCol).multiplyScalar(dayI * (1 - overcast * 0.5) + night * 0.05);
    cm.uAmb.value.setRGB(0.55, 0.6, 0.68).multiplyScalar(0.12 + 0.88 * dayI);
    if (night > 0.6) cm.uAmb.value.setRGB(0.05, 0.06, 0.09);
    cm.uSun.value.copy(this.sunDir);

    // lightning flash (storms) + shared cloud uniforms for world shaders
    const fl = weatherState.flash || 0;
    ctx.uniforms.uFlash.value = fl;
    ctx.uniforms.uCloudCover.value = cm.uCover.value;
    if (fl > 0.001) {
      this.hemi.intensity += fl * 2.6;
      this.hemi.color.lerp(tmpC.setRGB(0.8, 0.85, 1.0), fl);
      ctx.scene.fog.color.lerp(tmpC.setRGB(0.55, 0.58, 0.7), fl * 0.7);
      cm.uAmb.value.lerp(tmpC.setRGB(0.85, 0.88, 1.0), fl);
    }

    // exposure
    ctx.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.82, 0.58, dayI) * (1 + overcast * 0.12);

    // environment map refresh
    this._envTimer += dt;
    if (this._envTimer > 20 || Math.abs(this._lastEnvElev - elevDeg) > 2.5) {
      this._envTimer = 0; this._lastEnvElev = elevDeg;
      const eu = this.envSky.material.uniforms;
      for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) eu[k].value = u[k].value;
      eu.sunPosition.value.copy(this.sunDir);
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
      ctx.scene.environment = this.envRT.texture;
    }
    ctx.scene.environmentIntensity = THREE.MathUtils.lerp(0.08, 0.62, dayI) * (1 - overcast * 0.2);
    this.night = night; this.dayI = dayI;
  }

  setShadows(q) {
    this.sun.castShadow = !!q.shadows;
    if (this.sun.shadow.mapSize.x !== q.shadowMapSize) {
      this.sun.shadow.mapSize.setScalar(q.shadowMapSize);
      this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    }
  }
}
const tmpV = new THREE.Vector3();
const tmpC2 = new THREE.Color();
const tmpC3 = new THREE.Color();
