// Post-processing chain (all HDR until the last pass):
//   ScenePass : scene → MSAA half-float target with a depth texture; then (high/ultra) depth-only GTAO
//               (half or full res, 4×4-interleaved, depth-aware blur); one full-screen pass composes
//               sanitize (NaN/Inf scrub) + exposure + bilateral-upsampled AO.
//   Bloom     : UnrealBloomPass on pre-exposed values with a soft knee → only real highlights bloom.
//   Final     : subtle physical sun glare / god rays, grade, AgX tone mapping with a mild look,
//               contrast-adaptive sharpening (stronger when the adaptive resolution drops), sRGB, dither.
// Composer ping-pong targets are single-sample (only the scene render needs MSAA).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const DEPTH_FN = `
  uniform vec4 uProj; // P[0][0], P[1][1], near, far
  float viewZ(float d) { return (uProj.z * uProj.w) / (uProj.w - (uProj.w - uProj.z) * d); }   // positive distance
`;

// ---- depth-only GTAO (Jimenez et al. 2016), normals reconstructed from depth, no normal pass needed
const AOShader = {
  defines: { SLICES: 2, STEPS: 4 },
  uniforms: { tDepth: { value: null }, uProj: { value: new THREE.Vector4() }, uRes: { value: new THREE.Vector2() }, uDepthTexel: { value: new THREE.Vector2() },
    uRadius: { value: 1.4 }, uMaxPx: { value: 48 }, uFade: { value: 160 } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDepth; uniform vec2 uRes; uniform vec2 uDepthTexel; uniform float uRadius; uniform float uMaxPx; uniform float uFade; varying vec2 vUv;
    ${DEPTH_FN}
    vec3 viewPos(vec2 uv) {
      float z = viewZ(texture2D(tDepth, uv).x);
      return vec3((uv * 2.0 - 1.0) * z / uProj.xy, -z);
    }
    float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
    float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }   // 16 levels over a 4x4 tile
    void main() {
      float d = texture2D(tDepth, vUv).x;
      if (d >= 1.0) { gl_FragColor = vec4(1.0, uProj.w, 0.0, 1.0); return; }
      vec3 P = viewPos(vUv);
      float z = -P.z;
      // normal from depth: pick the smaller-difference neighbour on each axis (edges stay crisp)
      vec3 pr = viewPos(vUv + vec2(uDepthTexel.x, 0.0)), pl = viewPos(vUv - vec2(uDepthTexel.x, 0.0));
      vec3 pu = viewPos(vUv + vec2(0.0, uDepthTexel.y)), pd = viewPos(vUv - vec2(0.0, uDepthTexel.y));
      vec3 dx = abs(pr.z - P.z) < abs(P.z - pl.z) ? pr - P : P - pl;
      vec3 dy = abs(pu.z - P.z) < abs(P.z - pd.z) ? pu - P : P - pd;
      vec3 N = normalize(cross(dx, dy));
      vec3 V = normalize(-P);
      if (dot(N, V) < 0.0) N = -N;
      float rPx = min(uRadius * uProj.y / z * 0.5 * uRes.y, uMaxPx);
      if (rPx < 1.5 || z > uFade) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
      float nA = bayer4(gl_FragCoord.xy);
      float nS = fract(nA * 7.0 + 0.37);
      float vis = 0.0;
      const float PI = 3.14159265;
      for (int s = 0; s < SLICES; s++) {
        float phi = (float(s) + nA) * PI / float(SLICES);
        vec2 om = vec2(cos(phi), sin(phi));
        vec3 dir = vec3(om, 0.0);
        vec3 ortho = dir - dot(dir, V) * V;
        vec3 axis = normalize(cross(dir, V));
        vec3 pn = N - axis * dot(N, axis);
        float pl2 = max(length(pn), 1e-4);
        float n = sign(dot(ortho, pn)) * acos(clamp(dot(pn, V) / pl2, -1.0, 1.0));
        for (int side = 0; side < 2; side++) {
          float sg = side == 0 ? 1.0 : -1.0;
          float hc = -1.0;
          for (int k = 0; k < STEPS; k++) {
            float t = (float(k) + nS) / float(STEPS);
            vec2 off = om * sg * max(t * t * rPx, float(k) + 1.0) / uRes;
            vec2 suv = vUv + off;
            if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) continue;
            vec3 S = viewPos(suv) - P;
            float l = length(S);
            float c = dot(S / max(l, 1e-4), V);
            float fall = clamp(1.0 - l * l / (uRadius * uRadius), 0.0, 1.0);
            fall *= 1.0 - smoothstep(0.35, 0.9, S.z / uRadius);   // thin foreground occluders (leaf cards, poles) count less
            hc = max(hc, mix(-1.0, c, fall));
          }
          float h = sg * acos(clamp(hc, -1.0, 1.0));
          h = side == 0 ? n + min(h - n, PI * 0.5) : n + max(h - n, -PI * 0.5);
          vis += pl2 * 0.25 * (-cos(2.0 * h - n) + cos(n) + 2.0 * h * sin(n));
        }
      }
      float ao = clamp(vis / float(SLICES), 0.0, 1.0);
      ao = mix(ao, 1.0, smoothstep(uFade * 0.55, uFade, z));
      // depth-discontinuous pixels (foliage cards, fences, silhouettes) get little AO: horizons there are noise
      float jag = max(max(abs(pr.z - P.z), abs(pl.z - P.z)), max(abs(pu.z - P.z), abs(pd.z - P.z))) / z;
      ao = mix(ao, 1.0, smoothstep(0.012, 0.05, jag));
      gl_FragColor = vec4(ao, z, 0.0, 1.0);
    }`,
};

// 4×4 depth-aware box blur: exactly averages the 16 interleaved slice rotations
const AOBlurShader = {
  uniforms: { tAO: { value: null }, uTexel: { value: new THREE.Vector2() } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tAO; uniform vec2 uTexel; varying vec2 vUv;
    void main() {
      vec2 c = texture2D(tAO, vUv).rg;
      float s = 0.0, ws = 0.0;
      for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
        vec2 t = texture2D(tAO, vUv + vec2(float(x), float(y)) * uTexel).rg;
        float w = max(0.0, 1.0 - abs(t.y - c.y) / (c.y * 0.04 + 0.08));
        s += t.x * w; ws += w;
      }
      gl_FragColor = vec4(s / max(ws, 1e-4), c.y, 0.0, 1.0);
    }`,
};

// sanitize + exposure + AO compose
const ComposeShader = {
  uniforms: { tColor: { value: null }, tDepth: { value: null }, tAO: { value: null }, uExposure: { value: 1 }, uAO: { value: 0 },
    uAORes: { value: new THREE.Vector2(1, 1) }, uProj: { value: new THREE.Vector4() } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tAO; uniform float uExposure; uniform float uAO; uniform vec2 uAORes; varying vec2 vUv;
    ${DEPTH_FN}
    void main() {
      vec3 c = texture2D(tColor, vUv).rgb;
      if (!(c.r >= 0.0) || !(c.g >= 0.0) || !(c.b >= 0.0) || c.r > 65000.0 || c.g > 65000.0 || c.b > 65000.0) c = vec3(0.0);
      c = min(c * uExposure, vec3(64.0));
      if (uAO > 0.0) {
        float d = texture2D(tDepth, vUv).x;
        if (d < 1.0) {
          float z = viewZ(d);
          vec2 p = vUv * uAORes - 0.5, f = fract(p), t = 1.0 / uAORes;
          vec2 b = (floor(p) + 0.5) * t;
          vec2 a0 = texture2D(tAO, b).rg, a1 = texture2D(tAO, b + vec2(t.x, 0.0)).rg;
          vec2 a2 = texture2D(tAO, b + vec2(0.0, t.y)).rg, a3 = texture2D(tAO, b + t).rg;
          vec4 wb = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
          vec4 dz = abs(vec4(a0.y, a1.y, a2.y, a3.y) - z) / (z * 0.03 + 0.05);
          vec4 w = wb / (1.0 + dz * dz * 4.0) + 1e-5;
          float ao = dot(w, vec4(a0.x, a1.x, a2.x, a3.x)) / dot(w, vec4(1.0));
          // AO belongs to ambient light: fade it on brightly (directly) lit pixels
          float lit = smoothstep(0.25, 1.2, dot(c, vec3(0.2126, 0.7152, 0.0722)));
          c *= mix(1.0, ao, uAO * (1.0 - 0.6 * lit));
        }
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
};

class ScenePass extends Pass {
  constructor(scene, camera, w, h, samples) {
    super();
    this.scene = scene; this.camera = camera;
    this.needsSwap = true;
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
    this.sceneRT.depthTexture = new THREE.DepthTexture(w, h);
    this.aoRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false });
    this.aoRT2 = this.aoRT.clone();
    this.aoMat = new THREE.ShaderMaterial({ ...AOShader, defines: { ...AOShader.defines }, uniforms: THREE.UniformsUtils.clone(AOShader.uniforms), depthTest: false, depthWrite: false });
    this.blurMat = new THREE.ShaderMaterial({ ...AOBlurShader, uniforms: THREE.UniformsUtils.clone(AOBlurShader.uniforms), depthTest: false, depthWrite: false });
    this.compMat = new THREE.ShaderMaterial({ ...ComposeShader, uniforms: THREE.UniformsUtils.clone(ComposeShader.uniforms), depthTest: false, depthWrite: false });
    this.aoMat.uniforms.tDepth.value = this.sceneRT.depthTexture;
    this.blurMat.uniforms.tAO.value = this.aoRT.texture;
    this.compMat.uniforms.tColor.value = this.sceneRT.texture;
    this.compMat.uniforms.tDepth.value = this.sceneRT.depthTexture;
    this.compMat.uniforms.tAO.value = this.aoRT2.texture;
    this.quad = new FullScreenQuad(null);
    this.aoMode = false; // false | 'half' | 'full'
    this.aoStrength = 0;
    this.exposure = 1;
    this.w = w; this.h = h;
  }
  setAO(mode, q) {
    this.aoMode = mode || false;
    const full = mode === 'full';
    this.aoMat.defines.SLICES = full ? 3 : 2;
    this.aoMat.defines.STEPS = full ? 6 : 4;
    this.aoMat.needsUpdate = true;
    this.aoMat.uniforms.uRadius.value = full ? 1.2 : 1.0;
    this.aoMat.uniforms.uMaxPx.value = full ? 80 : 40;
    this.aoStrength = q?.aoStrength ?? (full ? 0.75 : 0.6);
    this.setSize(this.w, this.h);
  }
  setSize(w, h) {
    this.w = w; this.h = h;
    this.sceneRT.setSize(w, h);
    const k = this.aoMode === 'full' ? 1 : 0.5;
    const aw = Math.max(1, Math.round(w * k)), ah = Math.max(1, Math.round(h * k));
    this.aoRT.setSize(aw, ah); this.aoRT2.setSize(aw, ah);
    this.aoMat.uniforms.uRes.value.set(aw, ah);
    this.aoMat.uniforms.uDepthTexel.value.set(1 / w, 1 / h);
    this.blurMat.uniforms.uTexel.value.set(1 / aw, 1 / ah);
    this.compMat.uniforms.uAORes.value.set(aw, ah);
  }
  render(renderer, writeBuffer) {
    const cam = this.camera;
    renderer.setRenderTarget(this.sceneRT);
    renderer.clear();
    renderer.render(this.scene, cam);
    const pm = cam.projectionMatrix.elements;
    const proj = this.aoMat.uniforms.uProj.value.set(pm[0], pm[5], cam.near, cam.far);
    this.compMat.uniforms.uProj.value.copy(proj);
    const useAO = !!this.aoMode && this.aoStrength > 0;
    if (useAO) {
      this.quad.material = this.aoMat;
      renderer.setRenderTarget(this.aoRT); this.quad.render(renderer);
      this.quad.material = this.blurMat;
      renderer.setRenderTarget(this.aoRT2); this.quad.render(renderer);
    }
    this.compMat.uniforms.uAO.value = useAO ? this.aoStrength : 0;
    this.compMat.uniforms.uExposure.value = this.exposure;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.sceneRT.dispose(); this.aoRT.dispose(); this.aoRT2.dispose(); this.quad.dispose(); }
}

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uSharpen: { value: 0.2 }, uNight: { value: 0 }, uTime: { value: 0 },
    uVignette: { value: 0.12 }, uWarm: { value: 0 }, uSunUV: { value: new THREE.Vector2(0.5, 0.5) }, uSunOn: { value: 0 }, uRays: { value: 1 },
    uAspect: { value: 1.6 }, uFlash: { value: 0 }, uSat: { value: 1.06 }, uLookPow: { value: 1.08 }, uLookSat: { value: 1.12 }, uGain: { value: 1 }, uShade: { value: 0 } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uSharpen; uniform float uNight; uniform float uTime; uniform float uVignette; uniform float uWarm;
    uniform vec2 uSunUV; uniform float uSunOn; uniform float uRays; uniform float uAspect; uniform float uFlash; uniform float uSat; uniform float uLookPow; uniform float uLookSat; uniform float uGain; uniform float uShade;
    varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    vec3 rein(vec3 c) { return c / (1.0 + c); }
    // AgX (three.js r170 / Troy Sobotka) with an ASC-CDL style look applied in the sigmoid's output space
    const mat3 LIN_SRGB_TO_REC2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
    const mat3 LIN_REC2020_TO_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
    vec3 agxContrast(vec3 x) { vec3 x2 = x * x; vec3 x4 = x2 * x2;
      return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
    vec3 agx(vec3 color) {
      const mat3 inset = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
      const mat3 outset = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
      color = inset * (LIN_SRGB_TO_REC2020 * color);
      color = clamp((log2(max(color, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
      color = agxContrast(color);
      color = pow(max(color, 0.0), vec3(uLookPow));
      float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = l + uLookSat * (color - l);
      color = outset * color;
      color = pow(max(vec3(0.0), color), vec3(2.2));
      return clamp(LIN_REC2020_TO_SRGB * color, 0.0, 1.0);
    }
    vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // ---- contrast-adaptive sharpening (FidelityFX CAS, cross kernel) on a compressed copy of the HDR image
      if (uSharpen > 0.001) {
        vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb, s = texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb;
        vec3 e = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb, w = texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb;
        vec3 cc = rein(c), nn = rein(n), ss = rein(s), ee = rein(e), ww = rein(w);
        vec3 mn = min(cc, min(min(nn, ss), min(ee, ww))), mx = max(cc, max(max(nn, ss), max(ee, ww)));
        vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
        vec3 wgt = -amp / mix(8.0, 5.0, clamp(uSharpen, 0.0, 1.0));
        vec3 r = clamp((cc + (nn + ss + ee + ww) * wgt) / (1.0 + 4.0 * wgt), 0.0, 0.999);
        r = mix(cc, r, min(1.0, uSharpen * 2.0));
        c = r / (1.0 - r);
      }
      c *= uGain;                                                  // daylight print exposure (after bloom: glow levels stay put)
      // ---- sun: soft veiling glare + faint god rays, only when the sun disc is actually visible
      if (uSunOn > 0.001) {
        float vis = 0.0;
        if (uSunUV.x > 0.0 && uSunUV.x < 1.0 && uSunUV.y > 0.0 && uSunUV.y < 1.0) {
          for (int i = 0; i < 6; i++) {
            vec2 o = vec2(float(i - (i / 3) * 3) - 1.0, float(i / 3) - 0.5) * 0.006;
            vis += step(3.0, dot(texture2D(tDiffuse, uSunUV + o).rgb, vec3(0.3333)));
          }
          vis /= 6.0;
        }
        vec2 d = (vUv - uSunUV) * vec2(uAspect, 1.0);
        float r = length(d);
        c += vec3(1.0, 0.9, 0.75) * (exp(-r * 5.0) * 0.35 + exp(-r * 30.0) * 1.2) * vis * uSunOn;
        if (uRays > 0.5) {
          vec2 stepv = (uSunUV - vUv) / 24.0;
          vec2 uv = vUv; float illum = 0.0, decay = 1.0;
          for (int k = 0; k < 24; k++) {
            uv += stepv;
            vec3 sm = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
            illum += max(dot(sm, vec3(0.3333)) - 2.0, 0.0) * decay;
            decay *= 0.92;
          }
          c += vec3(1.0, 0.88, 0.7) * min(illum, 80.0) * 0.0035 * uSunOn;
        }
      }
      c *= 1.0 + uFlash * 0.6;
      // ---- grade (linear, pre tone map)
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, uSat - uNight * 0.15), 0.0);
      c *= mix(vec3(1.0), vec3(0.9, 0.95, 1.08), uNight * 0.8);    // cool moonlight
      // open shade is lit by blue sky; eyes (and cameras) balance most of that out, so ease the cast in the darker tones
      float sh = uShade * (1.0 - smoothstep(0.02, 0.5, l)), blue = clamp((c.b - c.r) / max(c.b, 1e-4), 0.0, 1.0);
      c = mix(c, mix(vec3(l) * vec3(1.02, 1.0, 1.0), c, 0.5), sh * smoothstep(0.1, 0.6, blue));
      c *= mix(vec3(1.0), vec3(1.03, 1.0, 0.96), uWarm);            // a touch of warmth at golden hour
      vec2 dv = vUv - 0.5;
      c *= 1.0 - dot(dv, dv) * uVignette * 1.6;
      // ---- tone map + encode + dither
      vec3 o = toSRGB(agx(c));
      o += (h(vUv * 1000.0 + uTime) + h(vUv * 1371.0 - uTime) - 1.0) / 255.0;
      gl_FragColor = vec4(o, 1.0);
    }`,
};

const _sp = new THREE.Vector3(), _cd = new THREE.Vector3(), _sz = new THREE.Vector2();

const DAY_GAIN = 2.0;
export class Post {
  constructor(ctx) {
    this.ctx = ctx;
    const { renderer, scene, camera } = ctx;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: false });
    this.composer = new EffectComposer(renderer, rt);
    this.scenePass = new ScenePass(scene, camera, size.x, size.y, ctx.quality.msaa ?? (ctx.quality.name === 'low' ? 0 : 4));
    this.composer.addPass(this.scenePass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.2, 0.55, 2.0);
    this.bloom.highPassUniforms.smoothWidth.value = 1.0;
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.sharpenOverride = null;
    // size every target from CSS size × pixel ratio (the composer would otherwise scale the drawing-buffer size again)
    const pr = renderer.getPixelRatio();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(size.x / pr, size.y / pr);
    this.apply(ctx.quality);
  }

  apply(q) {
    this.final.uniforms.uRays.value = q.name === 'high' || q.name === 'ultra' ? 1 : 0;
    this.bloom.enabled = !!q.bloom;
    const samples = q.msaa ?? (q.name === 'low' ? 0 : 4);
    if (this.scenePass.sceneRT.samples !== samples) { this.scenePass.sceneRT.samples = samples; this.scenePass.sceneRT.dispose(); }
    this.scenePass.setAO(q.ao, q);
  }

  // explicit sharpening (0..1); pass null to go back to automatic (follows the adaptive resolution)
  setSharpen(amount) { this.sharpenOverride = amount; }

  setSize(w, h) {
    this.composer.setSize(w, h);
    this.ctx.renderer.getDrawingBufferSize(_sz);
    this.final.uniforms.uTexel.value.set(1 / _sz.x, 1 / _sz.y);
  }

  render(dt, env) {
    const { ctx } = this, r = ctx.renderer;
    // reflection probe / env map work happens before the main render
    ctx.sky?.probe?.update(dt, env.camera.position);
    const n = env.night;
    const exposure = ctx.sky?.exposure ?? r.toneMappingExposure;
    this.scenePass.exposure = exposure;
    this.bloom.strength = 0.16 + n * 0.26;
    this.bloom.threshold = 2.2 - n * 1.5;
    this.bloom.radius = 0.5;
    const U = this.final.uniforms;
    // sharpening: light by default, stronger when the render resolution is below the screen's
    const q = ctx.quality, base = Math.min(devicePixelRatio, q.pixelRatio), pr = r.getPixelRatio();
    const down = Math.max(1 - pr / base, 1 - pr / devicePixelRatio);
    U.uSharpen.value = this.sharpenOverride ?? (0.15 + 0.7 * Math.min(1, Math.max(0, down / 0.45)));
    r.getDrawingBufferSize(_sz);
    U.uTexel.value.set(1 / _sz.x, 1 / _sz.y);
    U.uNight.value = n;
    U.uTime.value = env.elapsed % 100;
    const cam = env.camera;
    cam.updateMatrixWorld();
    _sp.copy(cam.position).addScaledVector(env.sunDir, 1000).project(cam);
    cam.getWorldDirection(_cd);
    const facing = _cd.dot(env.sunDir);
    U.uSunUV.value.set(_sp.x * 0.5 + 0.5, _sp.y * 0.5 + 0.5);
    U.uAspect.value = cam.aspect;
    U.uFlash.value = ctx.uniforms.uFlash?.value || 0;
    const up = Math.min(1, Math.max(0, (env.sunDir.y + 0.02) / 0.08));
    U.uSunOn.value = facing > 0 ? Math.min(1, facing * 1.6) * up * (1 - n) * (1 - (env.overcast || 0)) : 0;
    const el = env.sunDir.y;
    U.uWarm.value = Math.max(0, 1 - Math.abs(el - 0.1) / 0.15) * (1 - n);
    // daylight look: a brighter, crisper print by day; night and interiors keep the gentle curve
    const d = ctx.sky?.dayLook ?? 0;
    U.uGain.value = 1 + DAY_GAIN * d + 0.55 * (ctx.sky?.nightLook ?? 0); U.uLookPow.value = 1.08 + 0.27 * d; U.uLookSat.value = 1.12 + 0.08 * d; U.uShade.value = d;
    this.composer.render(dt);
  }
}
