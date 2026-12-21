// Sky dome, clouds, stars, moon, sun/moon light, shadows, aerial-perspective fog, environment map, exposure.
//
// Daylight is physically calibrated. Units: S0 = illuminance of a zenith sun in clean air.
//   sun   = S0 · per-channel transmittance along the air mass (Rayleigh + ozone + aerosol)  → colour and
//           intensity both follow the elevation, so golden hour is low, warm and long-shadowed by itself.
//   sky   = the Preetham sky scaled so its cosine-weighted irradiance equals the measured clear-sky diffuse
//           fraction for this elevation; the same scaled sky is drawn, lights the scene (scene.environment)
//           and colours the fog, so fill light, horizon and haze always agree.
//   ground bounce = albedo · (sun + sky) / π below the horizon of the env map (or the real campus from the
//           reflection probe on high/ultra).
//   exposure = partial adaptation to the scene illuminance (E^-0.75), like an eye or an auto-exposing camera.
// Night (sun < −5°) keeps the previous hand-tuned look; twilight blends the two regimes in log space.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { solarPosition, dirFromAngles, moonPhase } from './env.js';
import { FOG_U, sunTransmittance, skyDiffuseFrac, preetham, preethamIrradiance, smooth, lum } from './atmosphere.js';
import { SunShadows } from './shadows.js';
import { EnvProbe, patchSkyShader } from './probe.js';

const S0 = 4.0;              // three.js intensity of a zenith sun in clean air
const EXPOSURE_KEY = 2.66;   // exposure = KEY · E_ref^-P  (≈1.06 at a December noon, ≈3.3 at golden hour)
const EXPOSURE_P = 0.75;
const GROUND_ALBEDO = 0.17;
const tmpC = new THREE.Color();
const tmpV = new THREE.Vector3();
const tmpC2 = new THREE.Color();
const T = [0, 0, 0], RGB = [0, 0, 0], RGB2 = [0, 0, 0], RGB3 = [0, 0, 0];
const lerp = THREE.MathUtils.lerp;
const logLerp = (a, b, t) => Math.exp(lerp(Math.log(Math.max(a, 1e-6)), Math.log(Math.max(b, 1e-6)), t));

export class SkySystem {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, renderer } = ctx;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.moonDir = new THREE.Vector3(0, 1, 0);
    this.elevation = 0.5;
    this.sunColor = new THREE.Color();
    this.exposure = 1;
    if (!ctx.uniforms.uEnvScene) ctx.uniforms.uEnvScene = { value: 0 }; // 1 when scene.environment contains the captured campus

    // --- Preetham sky (visible)
    this.sky = new Sky();
    this.sky.scale.setScalar(9000);
    this.sky.material.depthWrite = false;
    this.sky.renderOrder = -10;
    patchSkyShader(this.sky.material, false);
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
          float base = fbm(uv * 0.9 + w);
          float detail = fbm(uv * 3.3 - w * 1.6);
          float d = base * 0.78 + detail * 0.32;
          float edge = 0.76 - uCover * 0.62;
          float c = smoothstep(edge - 0.02, edge + 0.16, d);
          vec2 sdir = normalize(uSun.xz + 1e-4) * 0.11;
          float d2 = fbm((uv + sdir) * 0.9 + w) * 0.78 + fbm((uv + sdir) * 3.3 - w * 1.6) * 0.32;
          float lit = clamp(0.62 + (d - d2) * 4.0, 0.25, 1.15);
          float thick = smoothstep(edge, edge + 0.45, d);
          float sunAmt = pow(max(dot(normalize(vDir), uSun), 0.0), 8.0);
          vec3 col = uAmb * mix(1.05, 0.62, thick * (0.4 + uCover * 0.6)) + uSunCol * lit * (0.55 + 0.8 * sunAmt) * (1.0 - thick * 0.35);
          col += uSunCol * sunAmt * (1.0 - c) * 0.6;
          float horizon = smoothstep(0.0, 0.2, vDir.y);
          gl_FragColor = vec4(col, c * horizon * 0.97);
        }`,
      transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
    });
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), this.cloudMat);
    this.clouds.renderOrder = -7; this.clouds.frustumCulled = false;
    scene.add(this.clouds);

    // --- Lights: the sun (owns the cascaded shadow atlas) and a hemisphere light (small daytime fill, night ambience)
    this.hemi = new THREE.HemisphereLight(0xbfd6ff, 0x5a4a38, 0.6);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.name = 'sun';
    scene.add(this.sun, this.sun.target);
    this.shadows = new SunShadows(scene, this.sun);
    this.shadows.apply(ctx.quality);

    // --- Fog: FogExp2 keeps three's fog uniforms/defines; atmosphere.js replaces the maths
    scene.fog = new THREE.FogExp2(0xbfd0e0, 0.0012);

    // --- Environment (sky PMREM + reflection probe)
    this.probe = new EnvProbe(ctx);
    this.probe.setQuality(ctx.quality);
    this._env = { t: 999, elev: 99, o: -1, cover: -1, w: -1 };
    this._irr = { key: '', e: 1 };
    this._ovc = new THREE.Vector4();
    this._ovcEnv = new THREE.Vector4();
    this._ground = new THREE.Color();
    this._sp = { turbidity: 2, rayleigh: 1, mieCoefficient: 0.005, mieDirectionalG: 0.82, sat: 1.75 };
    this.light = { sunLum: 0, Edh: 0, kSky: 1, w: 1 }; // last computed values (debugging)
  }

  _drawMoon(phase) {
    const c = this.moonCanvas.getContext('2d');
    c.clearRect(0, 0, 256, 256);
    const g = c.createRadialGradient(128, 128, 20, 128, 128, 128);
    g.addColorStop(0, 'rgba(220,225,255,0.35)'); g.addColorStop(1, 'rgba(220,225,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    c.save(); c.beginPath(); c.arc(128, 128, 38, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#1b1d24'; c.fillRect(0, 0, 256, 256);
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

  // irradiance of the raw Preetham sky for the current parameters (cached; ~160 CPU sky evaluations)
  _preethamE() {
    const p = this._sp, d = this.sunDir;
    const key = `${d.x.toFixed(3)},${d.y.toFixed(3)},${d.z.toFixed(3)},${p.turbidity.toFixed(2)},${p.rayleigh.toFixed(2)},${p.mieCoefficient.toFixed(4)}`;
    if (key !== this._irr.key) { this._irr.key = key; this._irr.e = preethamIrradiance(d, p); }
    return this._irr.e;
  }

  // date = Date representing the simulated instant
  update(dt, env, date, weatherState) {
    const { ctx } = this;
    const sp = solarPosition(date);
    this.elevation = sp.elevation;
    dirFromAngles(sp.elevation, sp.azimuth, this.sunDir);
    const ph = moonPhase(date);
    const moonAz = sp.azimuth + Math.PI + (ph - 0.5) * Math.PI * 2 * 0.9;
    const moonEl = -sp.elevation * 0.85 + 0.25;
    dirFromAngles(moonEl, moonAz, this.moonDir);

    const elevDeg = sp.elevation * 180 / Math.PI;
    const night = 1 - smooth(-9, 3, elevDeg);
    env.night = night;
    ctx.uniforms.uNight.value = night;
    env.sunDir.copy(this.sunDir);
    const q = ctx.quality;

    const cover = weatherState.cover;       // 0..1
    const o = weatherState.overcast;        // 0..1 (rain/snow/fog)

    // --- sky shape
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.turbidity.value = 2.2 + o * 12;
    u.rayleigh.value = lerp(2.3, 0.6, o) + (1 - smooth(-2, 15, elevDeg)) * 1.2;
    u.mieCoefficient.value = 0.0022 + o * 0.02;
    Object.assign(this._sp, { turbidity: u.turbidity.value, rayleigh: u.rayleigh.value, mieCoefficient: u.mieCoefficient.value, mieDirectionalG: u.mieDirectionalG.value, sat: u.uSkySat.value });
    const cam = env.camera;
    this.sky.position.copy(cam.position);
    this.clouds.position.copy(cam.position);
    this.stars.position.copy(cam.position);
    this.stars.rotation.y = (env.elapsed * 0.002) % (Math.PI * 2);
    this.starMat.uniforms.uOpacity.value = night * (1 - o * 0.9) * (1 - cover * 0.6);
    this.moon.position.copy(cam.position).addScaledVector(this.moonDir, 3800);
    this.moon.material.opacity = smooth(-0.05, 0.1, moonEl) * (1 - o * 0.85) * (0.25 + 0.75 * night);

    // --- physical daylight (S0 units)
    const beta = 0.04 + 0.035 * cover * (1 - o) + 0.08 * o;            // aerosol turbidity
    sunTransmittance(elevDeg, beta, T);
    const sd = (1 - smooth(0.12, 0.65, o)) * (1 - 0.18 * smooth(0.45, 0.9, cover) * (1 - o)); // direct beam left by cloud
    const sunLum = lum(T[0], T[1], T[2]);
    const sinH = Math.max(0, Math.sin(sp.elevation));
    const EdhClear = skyDiffuseFrac(elevDeg);
    const EsunHClear = sunLum * sinH;
    const ovcK = smooth(0.1, 0.8, o);
    const Edh = lerp(EdhClear * (1 + 0.6 * cover * (1 - o)), 0.34 * (EsunHClear + EdhClear), ovcK);
    const EsunN = sunLum * sd;
    const kSky = Math.min(50, (Edh * S0) / Math.max(this._preethamE(), 1e-4));
    const Lz = 9 * Edh * S0 / (7 * Math.PI);                            // CIE overcast zenith radiance
    const groundL = GROUND_ALBEDO * (EsunN * sinH + Edh) * S0 / Math.PI;
    const Eref = (EsunN * sinH + Edh + 0.5 * EsunN) * S0;
    const expDay = Math.min(8, EXPOSURE_KEY * Math.pow(Math.max(Eref, 1e-4), -EXPOSURE_P) * (1 - 0.25 * ovcK)); // overcast stays a little moodier

    // --- regimes: w = 1 physical day, 0 = previous night look
    const w = smooth(-5, 1.5, elevDeg);
    const dayIOld = smooth(-4, 10, elevDeg);
    this.dayI = dayIOld;
    const useMoon = elevDeg < -1.0;
    const moonI = night * 0.28 * (0.3 + 0.7 * (1 - Math.abs(ph - 0.5) * 2));
    const lightDir = useMoon ? this.moonDir : this.sunDir;
    const tmax = Math.max(T[0], T[1], T[2], 1e-6);
    // sun colour: from the transmittance, held at its horizon value once the disc has set (twilight cloud glow)
    sunTransmittance(Math.max(elevDeg, 0.6), beta, RGB);
    const cmax = Math.max(RGB[0], RGB[1], RGB[2], 1e-6);
    this.sunColor.setRGB(RGB[0] / cmax, RGB[1] / cmax, RGB[2] / cmax);
    if (useMoon) {
      this.sun.color.setRGB(0.62, 0.72, 1.0);
      this.sun.intensity = moonI * (1 - o * 0.7);
    } else {
      this.sun.color.copy(this.sunColor);
      this.sun.intensity = S0 * tmax * sd;
    }
    const L = lightDir.y > 0.05 ? lightDir : tmpV.set(lightDir.x, 0.05, lightDir.z).normalize();
    this.shadows.update(cam, L, this.sun.intensity > 0.01);

    // hemisphere: by day a fixed 20 % share of the sky + ground fill (the other 80 % comes from scene.environment,
    // so the total matches the calibrated sky and the fill can never drop to zero); at night the previous look
    const hemiOld = lerp(0.2, 0.78, dayIOld) * (1 - o * 0.2) + o * 0.45 * dayIOld;
    this.hemi.color.setRGB(0.62 + 0.15 * dayIOld, 0.72 + 0.1 * dayIOld, 1.0).lerp(tmpC.setRGB(0.75, 0.78, 0.82), o);
    this.hemi.groundColor.setRGB(0.32 * (0.3 + dayIOld), 0.27 * (0.3 + dayIOld), 0.22 * (0.3 + dayIOld));
    if (night > 0.5) this.hemi.color.lerp(tmpC.setRGB(0.25, 0.3, 0.5), (night - 0.5) * 1.6);
    const HEMI_SHARE = 0.2;
    const hemiDay = Math.max(HEMI_SHARE * Edh * S0, 0.02);
    const gk = GROUND_ALBEDO * (EsunN * sinH + Edh) / Math.max(Edh, 1e-4);
    this.hemi.intensity = lerp(hemiOld, hemiDay, w);
    this.hemi.color.lerp(tmpC.setRGB(0.78, 0.87, 1.0).lerp(tmpC2.setRGB(0.92, 0.94, 0.97), ovcK), w);
    this.hemi.groundColor.lerp(tmpC.setRGB(gk, gk * 0.95, gk * 0.84), w);

    // sky brightness (visible + env), overcast blend, ground bounce
    const visScale = logLerp(1.0, kSky, w);
    const envScale = logLerp(0.08 * (1 - o * 0.2), kSky * (1 - HEMI_SHARE), w);
    u.uSkyScale.value = visScale;
    this._ovc.set(Lz * 0.96, Lz * 0.99, Lz * 1.05, ovcK * 0.92 * w);
    u.uOvc.value.copy(this._ovc);
    this._ovcEnv.copy(this._ovc).multiplyScalar(1 - HEMI_SHARE * w); this._ovcEnv.w = this._ovc.w;
    preetham(0, 0.03, -1, this.sunDir, this._sp, RGB);                  // a horizon sample for the night ground tone
    const gN = 0.04 * lum(RGB[0], RGB[1], RGB[2]);
    const gd = groundL * (1 - HEMI_SHARE);
    this._ground.setRGB(lerp(gN * 0.9, gd, w), lerp(gN, gd * 0.95, w), lerp(gN * 1.1, gd * 0.84, w));

    // --- aerial perspective: in-scatter colour = the (scaled) sky just above the horizon toward the view direction
    this._fog(env, o, cover, weatherState, kSky, Lz, ovcK, w, night, q, sunLum, sd);

    // clouds: lit like white diffuse surfaces by the same sun and sky
    const cm = this.cloudMat.uniforms;
    cm.uCover.value = THREE.MathUtils.clamp(cover * 0.85 + o * 0.35, 0.05, 0.98);
    const ambDay = (Edh * S0 / Math.PI) * 1.05;
    const sunDay = S0 * tmax * sd / Math.PI * 0.8 * (1 - o * 0.4) + S0 * tmax * (1 - sd) * 0.04;
    cm.uAmb.value.setRGB(ambDay * 0.93, ambDay * 0.97, ambDay * 1.04);
    cm.uSunCol.value.copy(this.sunColor).multiplyScalar(sunDay);
    // previous night look
    tmpC.setRGB(0.55, 0.6, 0.68).multiplyScalar(0.12 + 0.88 * dayIOld);
    if (night > 0.6) tmpC.setRGB(0.05, 0.06, 0.09);
    cm.uAmb.value.lerp(tmpC, 1 - w);
    tmpC2.copy(this.sunColor).multiplyScalar(dayIOld * (1 - o * 0.5) + night * 0.05);
    cm.uSunCol.value.lerp(tmpC2, 1 - w);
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

    // exposure (applied in post before bloom; kept on the renderer too for anything rendered directly)
    this.exposure = logLerp(0.82 * (1 + o * 0.12), expDay, w);
    this.dayLook = w * (1 - 0.35 * ovcK); this.nightLook = night;
    ctx.renderer.toneMappingExposure = this.exposure;

    // environment map: refresh when the light changed (the probe also schedules its own scene captures)
    const e = this._env;
    e.t += dt;
    if (e.t > 4 || Math.abs(e.elev - elevDeg) > 0.4 || Math.abs(e.o - o) > 0.03 || Math.abs(e.cover - cover) > 0.05 || Math.abs(e.w - w) > 0.03) {
      e.t = 0; e.elev = elevDeg; e.o = o; e.cover = cover; e.w = w;
      this.probe.syncSky(u, this.sunDir, envScale, this._ovcEnv, this._ground);
      this.probe.dirty = true;
    }
    // scene.environment must be valid from the very first frame (boot calls update() before compiling)
    if (!this.probe.envRT || ctx.scene.environment !== this.probe.envRT.texture) {
      this.probe.syncSky(u, this.sunDir, envScale, this._ovcEnv, this._ground);
      this.probe.refreshNow();
    }
    ctx.scene.environmentIntensity = 1;
    this.night = night;
    Object.assign(this.light, { sunLum, Edh, kSky, w, Eref, expDay, EsunN });
  }

  _fog(env, o, cover, ws, kSky, Lz, ovcK, w, night, q, sunLum, sd) {
    const fog = this.ctx.scene.fog, sun = this.sunDir, p = this._sp;
    // three horizon samples (2° up): toward the sun's azimuth, perpendicular, away
    const hx = sun.x, hz = sun.z, hl = Math.hypot(hx, hz) || 1, ax = hx / hl, az = hz / hl;
    const ce = Math.cos(0.035), se = Math.sin(0.035);
    preetham(ax * ce, se, az * ce, sun, p, RGB);       // toward
    preetham(-az * ce, se, ax * ce, sun, p, RGB2);     // perpendicular
    preetham(-ax * ce, se, -az * ce, sun, p, RGB3);    // away
    const c1 = ax * ce * sun.x + se * sun.y + az * ce * sun.z;  // cos(view, sun) of the "toward" sample
    const c0 = se * sun.y, cm1 = -ax * ce * sun.x + se * sun.y - az * ce * sun.z;
    const ovH = Lz * (1 + 2 * se) / 3, ovA = ovcK * 0.92 * w;
    const night0 = [0.035, 0.045, 0.075];
    const P0 = FOG_U.fogP0.value, P1 = FOG_U.fogP1.value, P2 = FOG_U.fogP2.value, P3 = FOG_U.fogP3.value, P4 = FOG_U.fogP4.value;
    const ovTint = [0.96, 0.99, 1.05];
    // quadratic in cos through the three samples: f(c) = A + B c + C c²
    for (let c = 0; c < 3; c++) {
      const f1 = lerp(RGB[c] * kSky, ovH * ovTint[c], ovA), f0 = lerp(RGB2[c] * kSky, ovH * ovTint[c], ovA), fm = lerp(RGB3[c] * kSky, ovH * ovTint[c], ovA);
      // solve with the actual sample cosines (c0 ≈ 0)
      const d1 = c1 - c0, dm = cm1 - c0;
      const Cq = ((f1 - f0) / d1 - (fm - f0) / dm) / (d1 - dm);
      const Bq = (f1 - f0) / d1 - Cq * d1;
      const A = f0 - Bq * c0 + Cq * c0 * c0;
      const B = Bq - 2 * Cq * c0;
      RGB[c] = lerp(night0[c], A, w);
      P0[c] = B * w; P1[c] = Cq * w;
    }
    fog.color.setRGB(Math.max(0, RGB[0]), Math.max(0, RGB[1]), Math.max(0, RGB[2]));
    // Mie glow near a low sun (the quadratic can't hold the sharp forward peak)
    const low = 1 - smooth(8, 30, this.elevation * 180 / Math.PI);
    const glow = sunLum * sd * S0 * 0.012 * low * w * (1 - o);
    P4[0] = glow * this.sunColor.r; P4[1] = glow * this.sunColor.g; P4[2] = glow * this.sunColor.b; P4[3] = 18;
    // density: visibility ~10 km on a clear Midwest day, ~3 km rain, ~350 m fog; height falloff = haze layer
    const kind = ws.kind;
    const vis = kind === 'fog' ? 350 : lerp(lerp(10000, 7000, cover), kind === 'snow' ? 1500 : kind === 'storm' ? 2000 : 3000, smooth(0.3, 0.85, o));
    const sigma = (3.9 / vis) * q.fog * (1 + night * 0.25);
    const b = kind === 'fog' ? 1 / 45 : lerp(1 / 300, 1 / 220, o);
    P2[0] = sun.x; P2[1] = sun.y; P2[2] = sun.z; P2[3] = sigma;
    P1[3] = b;
    P0[3] = q.fogMode === 'simple' ? 1 : 2;
    const chroma = (1 - o) * w * 0.12;
    P3[0] = 1 - chroma; P3[1] = 1; P3[2] = 1 + chroma * 1.25;
    fog.density = Math.sqrt(sigma / 600) * 0.6; // only used by the classic fallback path
  }

  setShadows(q) {
    this.shadows.apply(q);
    this.probe.setQuality(q);
  }
}
