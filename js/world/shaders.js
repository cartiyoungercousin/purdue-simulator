// Material patching helpers (onBeforeCompile) shared by world materials.
import * as THREE from 'three';

// Shared "world" uniforms (clouds, rain, sun). initWorldUniforms() wires core's objects in when present.
export const WU = {
  uCloudCover: { value: 0.35 },
  uWindC: { value: new THREE.Vector2(3, 1) },
  uSunDirW: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
  tCloud: { value: null },
  uTimeC: { value: 0 },
  uRain: { value: 0 },
  uSeasonV: { value: new THREE.Vector4(1, 0, 0, 0) }, // foliage, autumn, spring, dormant (see seasons.js)
  uLitter: { value: 0.1 },
  uBare: { value: 0 },
  tGMask: { value: null }, // RG ground detail mask (R lawn density, G worn), built in nature.js
  uGMaskXf: { value: new THREE.Vector3(0, 0, 1) },
  uGMaskOn: { value: 0 },
  tContact: { value: null }, // building-base contact AO (contact.js)
  uContactXf: { value: new THREE.Vector3(0, 0, 1) },
  uContactOn: { value: 0 },
};
export function initWorldUniforms(ctx, tex) {
  const U = ctx.uniforms || {};
  if (U.uCloudCover) WU.uCloudCover = U.uCloudCover;
  if (U.uWind) WU.uWindC = U.uWind;
  if (U.uTime) WU.uTimeC = U.uTime;
  WU.tCloud.value = tex.macro;
}
// per-frame: sun direction and rain flag (no allocation)
export function updateWorldUniforms(env) {
  if (env.sunDir) WU.uSunDirW.value.copy(env.sunDir);
  const w = env.weather;
  const target = w === 'rain' || w === 'storm' ? 1 : 0;
  WU.uRain.value += (target - WU.uRain.value) * 0.05;
}

const CLOUD_PARS = /* glsl */`
uniform float uCloudCover; uniform vec2 uWindC; uniform vec3 uSunDirW; uniform sampler2D tCloud; uniform float uTimeC;
float cloudShadow(vec3 wp) {
  vec2 p = wp.xz - uSunDirW.xz / max(uSunDirW.y, 0.2) * wp.y;
  p -= uWindC * uTimeC;
  float n = texture2D(tCloud, p / 1100.0).r * 0.62 + texture2D(tCloud, p / 380.0 + 0.37).g * 0.38;
  float cov = clamp(uCloudCover, 0.0, 1.0);
  float m = smoothstep(0.6 - cov * 0.3, 0.7 - cov * 0.3, n);
  float amp = mix(0.38, 0.68, cov) * (1.0 - smoothstep(0.72, 0.95, cov)) * step(0.02, cov);
  return 1.0 - m * amp;
}
`;


export const GLSL_COMMON = /* glsl */`
float wHash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float wBox(vec2 p, vec2 lo, vec2 hi, vec2 w) {
  vec2 a = smoothstep(lo - w, lo + w, p) * (1.0 - smoothstep(hi - w, hi + w, p));
  return a.x * a.y;
}
// derivative tangent frame (no tangent attribute needed); eyePos = -vViewPosition, N = view-space normal
mat3 wTBN(vec3 eyePos, vec3 N, vec2 uv) {
  vec3 q0 = dFdx(eyePos), q1 = dFdy(eyePos);
  vec2 st0 = dFdx(uv), st1 = dFdy(uv);
  vec3 q1perp = cross(q1, N), q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  return mat3(T * sc, B * sc, N);
}
// apply a GL-convention normal-map sample (0..1 rgb) with strength
vec3 wNormalMap(vec3 N, vec3 eyePos, vec2 uv, vec3 nm, float strength) {
  vec3 m = nm * 2.0 - 1.0;
  m.xy *= strength;
  return normalize(wTBN(eyePos, N, uv) * m);
}
float wBand(float x, float lo, float hi, float w) { return smoothstep(lo - w, lo + w, x) * (1.0 - smoothstep(hi - w, hi + w, x)); }
// derivative bump (Mikkelsen) in view space
vec3 wBump(vec3 n, float h, vec3 vpos) {
  vec3 dpdx = dFdx(vpos), dpdy = dFdy(vpos);
  float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx);
  float det = dot(dpdx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  return normalize(abs(det) * n - g);
}
`;

/**
 * patch(material, opts)
 *  key        unique program cache key (REQUIRED – onBeforeCompile closures share source text)
 *  uniforms   {name: uniformObject}
 *  vertexPars / fragmentPars   GLSL declarations
 *  world      true -> varying vec3 vWPos (world position) available in both stages
 *  vBegin     GLSL after <begin_vertex> (modify `transformed`)
 *  vEnd       GLSL after <project_vertex> (gl_Position available)
 *  frag       {chunkName: {before?, after?, replace?}}  e.g. {color_fragment: {replace: '...'}}
 *  layerBias  true -> attribute float aLayer pushes depth toward camera (decal layering)
 */
export function patch(mat, o) {
  mat.customProgramCacheKey = () => o.key;
  mat.onBeforeCompile = (sh) => {
    if (o.uniforms) Object.assign(sh.uniforms, o.uniforms);
    if (o.clouds) Object.assign(sh.uniforms, { uCloudCover: WU.uCloudCover, uWindC: WU.uWindC, uSunDirW: WU.uSunDirW, tCloud: WU.tCloud, uTimeC: WU.uTimeC });
    if (o.puddles) Object.assign(sh.uniforms, { uRain: WU.uRain, uTimeC: WU.uTimeC });
    if (o.season) Object.assign(sh.uniforms, { uSeasonV: WU.uSeasonV, uLitter: WU.uLitter, uBare: WU.uBare });
    const SEASON_PARS = o.season ? 'uniform vec4 uSeasonV; uniform float uLitter; uniform float uBare;\n' : '';
    let vp = SEASON_PARS + (o.vertexPars || '') + '\n';
    if (o.world) vp += 'varying vec3 vWPos;\n';
    if (o.layerBias) vp += 'attribute float aLayer;\n';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vp);
    if (o.vert) {
      for (const name in o.vert) {
        const f = o.vert[name];
        const tag = `#include <${name}>`;
        const body = f.replace !== undefined ? f.replace : tag;
        sh.vertexShader = sh.vertexShader.replace(tag, (f.before || '') + '\n' + body + '\n' + (f.after || ''));
      }
    }
    if (o.vBegin) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + o.vBegin);
    let vEnd = '';
    if (o.world) {
      vEnd += `
        vec4 wp_ = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_;
        #endif
        vWPos = (modelMatrix * wp_).xyz;
      `;
    }
    if (o.layerBias) vEnd += '\n gl_Position.z -= aLayer * 6.0e-7 * gl_Position.w;\n';
    if (o.vEnd) vEnd += o.vEnd;
    if (vEnd) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + vEnd);

    // vWPos is declared before fragmentPars so helper functions passed in fragmentPars may use it
    let fp = (o.world ? 'varying vec3 vWPos;\n' : '') + GLSL_COMMON + (o.clouds ? CLOUD_PARS : '') +
      (o.puddles ? 'uniform float uRain;\n' + (o.clouds ? '' : 'uniform float uTimeC;\n') : '') +
      SEASON_PARS + (o.fragmentPars || '') + '\n';
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + fp);
    if (o.clouds && o.world) {
      // cloud shadows dim only the direct (sun) light
      sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>',
        '{ float cs_ = cloudShadow(vWPos); reflectedLight.directDiffuse *= cs_; reflectedLight.directSpecular *= cs_; }\n#include <aomap_fragment>');
    }
    if (o.frag) {
      for (const name in o.frag) {
        const f = o.frag[name];
        const tag = `#include <${name}>`;
        if (!sh.fragmentShader.includes(tag)) { console.warn('[world] missing chunk', name); continue; }
        const body = f.replace !== undefined ? f.replace : tag;
        sh.fragmentShader = sh.fragmentShader.replace(tag, (f.before || '') + '\n' + body + '\n' + (f.after || ''));
      }
    }
  };
  return mat;
}

// Common weather tweak (inserted before lights_physical_fragment): snow on up-facing, wet darkening.
// Needs uniforms uSnow, uWet and `normal` (view space). snowAmt/wetAmt scale the effect.
export function weatherGLSL(snowAmt = 1.0, wetDark = 0.3, wetGloss = 0.6) {
  return /* glsl */`
  {
    vec3 wN_ = inverseTransformDirection(normal, viewMatrix);
    float up_ = smoothstep(0.55, 0.95, wN_.y);
    float sn_ = clamp(uSnow * ${snowAmt.toFixed(3)} * up_, 0.0, 1.0);
    diffuseColor.rgb *= 1.0 - uWet * ${wetDark.toFixed(3)} * (1.0 - sn_);
    roughnessFactor = mix(roughnessFactor, 0.18, uWet * ${wetGloss.toFixed(3)} * up_ * (1.0 - sn_));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), sn_);
    roughnessFactor = mix(roughnessFactor, 0.75, sn_);
  }
  `;
}

// Puddles in low-frequency noise patches (mirror-like via env map) + rain ripples. Needs `world`, `puddles`
// and a macro-noise sampler named `tex`. Insert before lights_physical_fragment (after weatherGLSL).
export function puddleGLSL(tex = 'tMacro', strength = 1.0) {
  return /* glsl */`
  {
    float pn_ = texture2D(${tex}, vWPos.xz / 23.0).g * 0.7 + texture2D(${tex}, vWPos.xz / 6.5).b * 0.3;
    float pud_ = smoothstep(0.57, 0.65, pn_) * uWet * ${strength.toFixed(2)};
    diffuseColor.rgb *= 1.0 - 0.42 * pud_;
    roughnessFactor = mix(roughnessFactor, 0.04, pud_);
    if (uRain > 0.01 && pud_ > 0.01) {
      vec2 g_ = vWPos.xz * 1.7; vec2 id_ = floor(g_); vec2 f_ = fract(g_) - 0.5;
      float t_ = fract(uTimeC * 0.85 + wHash12(id_));
      vec2 c_ = (vec2(wHash12(id_ + 1.7), wHash12(id_ + 4.1)) - 0.5) * 0.45;
      float d_ = length(f_ - c_) - t_ * 0.48;
      float ring_ = sin(d_ * 48.0) * exp(-abs(d_) * 20.0) * (1.0 - t_);
      normal = wBump(normal, ring_ * 0.003 * pud_ * uRain, -vViewPosition);
    }
  }
  `;
}

// building-base contact darkening for ground materials (needs world + uniforms from contactUniforms())
export const CONTACT_PARS = 'uniform sampler2D tContact; uniform vec3 uContactXf; uniform float uContactOn;\n';
export function contactUniforms() { return { tContact: WU.tContact, uContactXf: WU.uContactXf, uContactOn: WU.uContactOn }; }
export const CONTACT_GLSL = `
  if (uContactOn > 0.5) {
    float cao_ = texture2D(tContact, (vWPos.xz - uContactXf.xy) * uContactXf.z).r;
    diffuseColor.rgb *= 1.0 - 0.55 * cao_;
  }
`;

// near-camera snow surface: drifts, footprints (TR = how trodden), sparkle and the soft sky glow at night.
// Needs a tMacro sampler, uSnow and `world`; insert before lights_physical_fragment.
export const snowDetailGLSL = (K, TR) => /* glsl */`
  if (uSnow > 0.02) {
    float sd_ = length(vViewPosition);
    float sk_ = (${K}) * (1.0 - smoothstep(50.0, 95.0, sd_));
    if (sk_ > 0.003) {
      vec2 sq_ = vWPos.xz;
      float tr_ = ${TR};
      float sh_ = texture2D(tMacro, sq_ / 11.0).r * 0.65 + texture2D(tMacro, sq_ / 2.7).g * 0.35;
      vec2 fc_ = sq_ / vec2(0.46, 0.8); vec2 fi_ = floor(fc_);
      float fh_ = wHash12(fi_);
      vec2 ff_ = fract(fc_) - 0.5 + (vec2(wHash12(fi_ + 7.1), wHash12(fi_ + 3.7)) - 0.5) * 0.45;
      float fp_ = (1.0 - smoothstep(0.45, 1.0, length(ff_ * vec2(3.4, 2.1)))) * step(1.0 - 0.6 * tr_, fh_) * (1.0 - smoothstep(22.0, 40.0, sd_));
      float pk_ = tr_ * smoothstep(0.35, 0.6, texture2D(tMacro, sq_ / 5.0).b);
      vec3 sc_ = mix(vec3(0.70, 0.78, 0.96), vec3(1.0, 1.0, 1.0), smoothstep(0.28, 0.7, sh_));
      sc_ *= 1.0 - 0.12 * pk_;
      sc_ = mix(sc_, vec3(0.55, 0.62, 0.8), fp_ * 0.55);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * sc_ * 1.07, sk_);
      normal = wBump(normal, (sh_ * mix(0.3, 0.08, tr_) - fp_ * 0.035) * sk_, -vViewPosition);
      float sg_ = wHash12(floor(sq_ * 70.0));
      vec3 sv_ = normalize(vViewPosition);
      float sp_ = step(0.992, sg_) * smoothstep(0.75, 1.0, sin(sg_ * 400.0 + dot(sv_.xy, vec2(31.0, 23.0)) + dot(sq_, vec2(1.7, 1.3))));
      totalEmissiveRadiance += vec3(0.75, 0.85, 1.0) * sp_ * sk_ * (1.0 - fp_) * (1.0 - smoothstep(6.0, 26.0, sd_)) * 0.5;
      totalEmissiveRadiance += vec3(0.030, 0.040, 0.066) * sk_;
    }
  }
`;

// cleared walks: packed snow in patches over damp concrete, trodden all over, so paving still reads as paving
export function shovelledGLSL() {
  return /* glsl */`
  float cov_ = smoothstep(0.34, 0.66, texture2D(tMacro, vWPos.xz / 8.0).r * 0.55 + texture2D(tMacro, vWPos.xz / 2.1).g * 0.45);
  {
    float up_ = smoothstep(0.55, 0.95, inverseTransformDirection(normal, viewMatrix).y);
    float k_ = clamp(uSnow * up_, 0.0, 1.0);
    diffuseColor.rgb *= 1.0 - 0.2 * k_ * (1.0 - cov_);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.95), k_ * mix(0.2, 0.88, cov_));
    roughnessFactor = mix(roughnessFactor, mix(0.32, 0.8, cov_), k_);
  }
  ` + snowDetailGLSL('clamp(uSnow * mix(0.35, 0.95, cov_), 0.0, 1.0)', '1.0');
}

// snow lying on the tops of things that otherwise use a plain material (benches, bins, tent canopies).
// `minY` keeps it off anything sheltered below that height.
export function snowCap(mat, uniforms, key, minY = -100) {
  return patch(mat, {
    key, world: true, uniforms: { uSnow: uniforms.uSnow },
    fragmentPars: 'uniform float uSnow;',
    frag: { lights_physical_fragment: { before: `
      if (uSnow > 0.02) {
        float up_ = smoothstep(0.6, 0.9, inverseTransformDirection(normal, viewMatrix).y) * step(${minY.toFixed(2)}, vWPos.y);
        float n_ = wHash12(floor(vWPos.xz * 14.0));
        float k_ = clamp(uSnow * up_ * (0.85 + 0.25 * n_), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.97), k_);
        roughnessFactor = mix(roughnessFactor, 0.78, k_);
        totalEmissiveRadiance += vec3(0.022, 0.03, 0.05) * k_;
      }
    ` } },
  });
}
