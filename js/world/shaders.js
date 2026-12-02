// Material patching helpers (onBeforeCompile) shared by world materials.

export const GLSL_COMMON = /* glsl */`
float wHash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float wBox(vec2 p, vec2 lo, vec2 hi, vec2 w) {
  vec2 a = smoothstep(lo - w, lo + w, p) * (1.0 - smoothstep(hi - w, hi + w, p));
  return a.x * a.y;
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
    let vp = (o.vertexPars || '') + '\n';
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

    let fp = GLSL_COMMON + (o.fragmentPars || '') + '\n';
    if (o.world) fp += 'varying vec3 vWPos;\n';
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + fp);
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
