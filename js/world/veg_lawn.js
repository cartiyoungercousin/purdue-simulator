// Lawn shading hook for the ground shader (owned by the world agent) and the near grass tufts (nature.js).
//
//   import { lawnShading } from './veg_lawn.js';
//   const L = lawnShading(ctx);
//   patch(terrain, { ..., uniforms: { ...existing, ...L.uniforms }, fragmentPars: existing + L.glslPars, ... });
//   // inside TERRAIN_GLSL, grass branch (vT < 0.5 || vT > 3.5), before the ground-mask block:
//   //   c = vegLawn(wp, vT < 0.5 ? 1.0 : 0.0);        (== L.glslFrag)
//
// Reads: vec2 wp (world x/z in metres), vT (area type), the built-in cameraPosition and vWPos, and the season
// uniforms uSeasonV / uLitter that patch({season: true}) already provides. Writes: vec3 c = linear lawn albedo
// (photo grass at 3 scales with anti-tiling, large-scale colour variation, view-dependent mowing stripes,
// winter dormancy, spring flush and autumn leaf litter). It replaces the old tGrass sampling, the mowing-stripe
// block and the season block; keep the ground-mask, clover and wood-floor code that follows, and `c *= vColor`.
import { VT, initVegTextures, loadPhotoTextures } from './veg_textures.js';

export const LAWN_GLSL = /* glsl */`
uniform sampler2D tVegLawn; uniform sampler2D tVegLitterC; uniform sampler2D tVegLitterA; uniform float uVegPhoto;
uniform sampler2D tVegDrift; uniform vec3 uVegDriftXf; uniform float uVegDriftOn;
float vegLH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vegLN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vegLH(i), vegLH(i + vec2(1.0, 0.0)), f.x), mix(vegLH(i + vec2(0.0, 1.0)), vegLH(i + vec2(1.0, 1.0)), f.x), f.y);
}
// two rotated/offset lookups blended by low-frequency noise, variance-preserving (no visible repeat, no seams)
vec3 vegLawnTex(vec2 uv, float seed) {
  const vec3 M = vec3(0.106, 0.135, 0.031);
  vec2 r = vec2(cos(1.13 + seed), sin(1.13 + seed));
  vec3 a = texture2D(tVegLawn, uv).rgb;
  vec3 b = texture2D(tVegLawn, vec2(uv.x * r.x - uv.y * r.y, uv.x * r.y + uv.y * r.x) + vec2(0.37, 0.71) + seed).rgb;
  float w = smoothstep(0.3, 0.7, vegLN(uv * 0.43 + seed * 7.0));
  vec3 c = mix(a, b, w);
  return M + (c - M) / sqrt(w * w + (1.0 - w) * (1.0 - w));
}
vec3 vegLawn(vec2 p, float stripes) {
  float fw = length(fwidth(p));
  vec3 fine = vegLawnTex(p / 1.4, 0.0);
  vec3 mid = vegLawnTex(p / 5.3, 2.1);
  vec3 c = mix(mix(fine, mid, 0.4), mid, smoothstep(0.08, 0.6, fw));
  c *= 0.78; // albedo ~0.09 (photo-scanned lawn is a little bright)
  // large-scale variation: lush/dark vs dry/yellow patches at 15..150 m
  float n1 = vegLN(p / 37.0), n2 = vegLN(p / 141.0 + 3.7), n3 = vegLN(p / 13.0 + 9.1);
  c *= 0.84 + 0.3 * n2 + 0.1 * (n3 - 0.5);
  c = mix(c, c * vec3(1.22, 1.08, 0.72), smoothstep(0.55, 0.85, n1) * 0.55);
  c = mix(c, c * vec3(0.84, 0.96, 0.86), smoothstep(0.6, 0.9, 1.0 - n1) * 0.4);
  // mowing stripes: 4.5 m passes; light/dark swaps with the viewing direction (blades lean toward/away)
  if (stripes > 0.5) {
    vec2 sd = vec2(0.8, 0.6);
    float sp = dot(p, sd) / 9.0;
    float sw = fwidth(sp);
    float s = smoothstep(0.5 - 2.0 * sw, 0.5 + 2.0 * sw, abs(fract(sp) - 0.5) * 2.0) * 2.0 - 1.0;
    vec2 vd = normalize(vWPos.xz - cameraPosition.xz + 1e-4);
    float amp = 0.035 + 0.06 * abs(dot(vd, sd));
    c *= 1.0 + s * amp * sign(dot(vd, sd) + 1e-3) * (1.0 - smoothstep(0.25, 0.5, sw));
  }
  // seasons: dormant straw-olive in winter, fresh flush in spring
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 straw = vec3(lum) * vec3(1.45, 1.08, 0.55);
  c = mix(c, mix(c * vec3(1.05, 0.94, 0.7), straw, 0.65 + 0.25 * n3), uSeasonV.w * 0.8);
  c *= mix(vec3(1.0), vec3(1.04, 1.12, 0.86), uSeasonV.z);
  // autumn leaf litter: sparse scatter on open lawn, drifts against trunks, hedges, building bases and path edges.
  // uLitter (seasons.js) peaks ~0.5 late Oct - mid Nov, ~0.25 early Dec, 0 by late Dec / under snow.
  float drift = uVegDriftOn > 0.5 ? texture2D(tVegDrift, (p - uVegDriftXf.xy) * uVegDriftXf.z).r : 0.3;
  float amt = clamp(uLitter * (0.3 + 1.6 * drift) * (0.75 + 0.5 * n3), 0.0, 0.85) * (1.0 - uSeasonV.z);
  if (amt > 0.005) {
    vec2 lu = p / 1.9;
    float la = smoothstep(0.35, 0.65, texture2D(tVegLitterA, lu).r);
    vec3 lc = texture2D(tVegLitterC, lu).rgb * 0.6;
    float kn = vegLN(p * 3.7 + 3.3) * 0.7 + vegLN(p * 0.83 + 7.7) * 0.3;
    float thr = 0.5 + (min(amt / 0.6, 1.0) - 0.5) * 0.62; // value-noise quantile ~ wanted coverage (la covers ~60%)
    float keep = 1.0 - smoothstep(thr - 0.06, thr + 0.06, kn);
    float cov = la * keep;
    cov = mix(cov, amt * 0.6, smoothstep(0.1, 0.5, fw)); // far: average tint, no shimmer
    c = mix(c, uVegPhoto > 0.5 ? lc : vec3(0.15, 0.07, 0.025), cov);
  }
  return c;
}
`;

// vertex-stage approximation (no derivatives): ground albedo under a grass tuft so blades match the lawn
export const LAWN_GLSL_VERT = /* glsl */`
uniform sampler2D tVegLawn;
float vegLHv(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vegLNv(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vegLHv(i), vegLHv(i + vec2(1.0, 0.0)), f.x), mix(vegLHv(i + vec2(0.0, 1.0)), vegLHv(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 vegLawnV(vec2 p) {
  vec3 c = mix(textureLod(tVegLawn, p / 1.4, 3.0).rgb, textureLod(tVegLawn, p / 5.3 + 0.37, 3.0).rgb, 0.4) * 0.78;
  float n1 = vegLNv(p / 37.0), n2 = vegLNv(p / 141.0 + 3.7), n3 = vegLNv(p / 13.0 + 9.1);
  c *= 0.84 + 0.3 * n2 + 0.1 * (n3 - 0.5);
  c = mix(c, c * vec3(1.22, 1.08, 0.72), smoothstep(0.55, 0.85, n1) * 0.55);
  c = mix(c, c * vec3(0.84, 0.96, 0.86), smoothstep(0.6, 0.9, 1.0 - n1) * 0.4);
  vec2 sd = vec2(0.8, 0.6);
  float s = step(0.5, abs(fract(dot(p, sd) / 9.0) - 0.5) * 2.0) * 2.0 - 1.0;
  vec2 vd = normalize(p - cameraPosition.xz + 1e-4);
  c *= 1.0 + s * (0.035 + 0.06 * abs(dot(vd, sd))) * sign(dot(vd, sd) + 1e-3);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, mix(c * vec3(1.05, 0.94, 0.7), vec3(lum) * vec3(1.45, 1.08, 0.55), 0.65 + 0.25 * n3), uSeasonV.w * 0.8);
  c *= mix(vec3(1.0), vec3(1.04, 1.12, 0.86), uSeasonV.z);
  return c;
}
`;

let cached = null;
export function lawnShading(ctx) {
  initVegTextures(ctx);
  loadPhotoTextures(ctx);
  if (!cached) {
    cached = {
      uniforms: { tVegLawn: VT.tLawnC, tVegLitterC: VT.tLitterC, tVegLitterA: VT.tLitterA, uVegPhoto: VT.uPhoto, tVegDrift: VT.tDrift, uVegDriftXf: VT.uDriftXf, uVegDriftOn: VT.uDriftOn },
      glslPars: LAWN_GLSL,
      glslFrag: 'c = vegLawn(wp, vT < 0.5 ? 1.0 : 0.0);',
    };
  }
  return cached;
}
