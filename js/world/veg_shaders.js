// Vegetation materials: near trees/shrubs/hedges (one BatchedMesh), their shadow depth material, the billboard
// impostors (+ depth) and the impostor bake material. All lit materials are patched MeshStandardMaterials, so they
// keep three's lighting, shadow and fog chunks (and any aerial-perspective fog patched into THREE.ShaderChunk).
import * as THREE from 'three';
import { patch, weatherGLSL, WU } from './shaders.js';
import { VT, ATLAS_COLS, ATLAS_ROWS } from './veg_textures.js';
import { SPECIES, FIRST_SHRUB } from './veg_trees.js';

const NS = SPECIES.length;

// albedo calibration (linear): foliage ~0.08-0.12, bark ~0.12-0.15. Index = atlas cell.
export const LEAF_GAIN_PROC = [0.62, 0.6, 0.58, 0.6, 1.0, 1.0, 0.95, 2.1, 0.75, 0.6, 0.62, 0.6];
export const LEAF_GAIN_PHOTO = [0.3, 0.43, 0.42, 0.33, 1.45, 1.0, 1.05, 3.4, 0.5, 0.45, 1.0, 0.3];
export const VU = {
  uTime: null, uWind: { value: 1 },
  uViewPos: { value: new THREE.Vector3() },
  uFadeN: { value: new THREE.Vector4(55, 68, 38, 48) }, // tree band, shrub band (near -> impostor crossfade)
  uFar: { value: new THREE.Vector2(1600, 260) },
  uLeafGain: { value: LEAF_GAIN_PROC.slice() },
  uBarkGain: { value: new THREE.Vector2(1.1, 1.1) },
  tImpC: { value: null }, tImpN: { value: null },
  uImpRows: { value: 16 },
  uImpSize: { value: Array.from({ length: NS }, () => new THREE.Vector2(10, 15)) },
  uBareRow: { value: new Array(NS).fill(-1) },
  uSpCell: { value: new Array(NS).fill(0) },
  uSpProf: { value: new Array(NS).fill(0) },
  uImpOn: { value: 0 },
};
export function setPhotoGains(on) {
  const src = on ? LEAF_GAIN_PHOTO : LEAF_GAIN_PROC;
  for (let i = 0; i < 12; i++) VU.uLeafGain.value[i] = src[i];
  VU.uBarkGain.value.set(on ? 0.6 : 1.1, on ? 0.82 : 1.1);
}

const AC = ATLAS_COLS.toFixed(1), AR = ATLAS_ROWS.toFixed(1);
// ---------------------------------------------------------------- shared GLSL
export const VEG_FRAG_COMMON = /* glsl */`
float vegH12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 vegCellUV(float cell, vec2 uv) {
  uv = clamp(uv, 0.006, 0.994);
  float cy = floor((cell + 0.5) / ${AC});
  float cx = cell - cy * ${AC};
  return vec2((cx + uv.x) / ${AC}, 1.0 - (cy + 1.0 - uv.y) / ${AR});
}
// alpha with mip compensation (coverage would otherwise thin out with distance)
float vegMipAlpha(sampler2D t, vec2 auv) {
  vec2 ts = vec2(textureSize(t, 0));
  vec2 dx = dFdx(auv * ts), dy = dFdy(auv * ts);
  float lod = 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8));
  return texture(t, auv).r * (1.0 + clamp(lod, 0.0, 6.0) * 0.22);
}
float vegVN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vegH12(i), vegH12(i + vec2(1.0, 0.0)), f.x), mix(vegH12(i + vec2(0.0, 1.0)), vegH12(i + vec2(1.0, 1.0)), f.x), f.y);
}
// season profile carried in the card kind: 2.0 = by atlas cell, 2.1 elm, 2.2 linden, 2.3 ginkgo
float vegProf(float kind) { return floor((kind - 2.0) * 10.0 + 0.5); }
bool vegDecid(float cell, float prof) { return prof > 0.5 || cell < 3.5 || cell > 9.5; }
// cell a card shows this season: its leaf cell, or the bare twig cell (7) once it has dropped its leaves
float vegCardCell(float cell, float prof, float cardR, float treeR, vec4 S) {
  if (!vegDecid(cell, prof)) return cell;
  float keep = S.x;
  if (prof < 0.5) {
    if (cell < 0.5) keep = max(keep, 0.055 * (1.0 - S.z));           // a few dry oak leaves hang on; more read as floating clumps
    if (cell > 2.5 && cell < 3.5 || cell > 9.5) keep = max(keep, S.z); // crabapple / redbud bloom before leaf-out
  }
  float on = prof > 2.5 ? smoothstep(0.3, 0.5, keep) * 1.1 - 0.05      // ginkgo drops nearly all at once
                        : keep * 1.1 - 0.05 + (treeR - 0.5) * 0.14;
  return cardR < on ? cell : 7.0;
}
// bare crowns: half of the twig cards are dropped so a leafless crown stays see-through (leafy crowns need the
// extra cards for mass, bare ones would turn into a dark felt)
bool vegThin(float cell, float cardR) { return cell > 6.5 && cell < 7.5 && fract(cardR * 13.7) > 0.5; }
// seasonal leaf colour, detail preserving (c = calibrated base albedo)
vec3 vegSeason(vec3 c, float cell, float prof, float cardR, float treeR, vec4 S) {
  c *= vec3(0.9, 0.97, 0.8); // photo leaves read a little yellow-lime; deepen toward real canopy green
  if (!vegDecid(cell, prof)) {
    if (cell > 5.5 && cell < 6.5) c = mix(c, c * vec3(1.18, 0.9, 0.55), S.w * 0.45); // arborvitae bronzes in winter
    return c * mix(1.0, 0.86, S.w);
  }
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float k = clamp(lum / 0.095, 0.35, 2.2);
  float v = fract(treeR * 7.13);
  vec3 au;
  if (prof > 2.5) au = vec3(0.56, 0.42, 0.02);                                                      // ginkgo butter yellow
  else if (prof > 1.5) au = mix(vec3(0.42, 0.34, 0.06), vec3(0.36, 0.25, 0.05), v);                 // linden yellow
  else if (prof > 0.5) au = mix(vec3(0.36, 0.28, 0.05), vec3(0.27, 0.16, 0.05), v);                // elm: yellow / tan
  else if (cell < 0.5) au = mix(vec3(0.17, 0.065, 0.022), vec3(0.28, 0.13, 0.035), v);                 // oak: russet / brown
  else if (cell < 1.5) au = v < 0.38 ? vec3(0.42, 0.025, 0.012) : (v < 0.72 ? vec3(0.5, 0.15, 0.008) : vec3(0.48, 0.3, 0.012)); // red / orange / yellow maples
  else if (cell < 2.5) au = vec3(0.42, 0.3, 0.025);                                                // honey locust gold
  else if (cell < 3.5) au = vec3(0.36, 0.2, 0.03);                                                 // crabapple
  else au = vec3(0.4, 0.32, 0.05);                                                                 // redbud yellow
  float t = clamp(S.y * 1.7 - (1.0 - cardR) * (prof > 2.5 ? 0.15 : 0.7) + (treeR - 0.5) * 0.35, 0.0, 1.0);
  c = mix(c, au * k, t);
  if (cell < 0.5 && prof < 0.5) c = mix(c, vec3(0.33, 0.2, 0.105) * mix(1.0, k, 0.6), clamp((1.0 - S.x) * (1.0 - S.z) * 1.3, 0.0, 1.0)); // winter-held oak leaves
  c = mix(c, c * vec3(1.2, 1.32, 0.68), S.z * 0.55);  // spring flush
  if (prof < 0.5 && (cell > 2.5 && cell < 3.5 || cell > 9.5)) {        // blossoms
    float b = S.z * step(0.3, fract(cardR * 5.3)) * (1.0 - S.x * 0.6);
    vec3 bc = cell < 3.5 ? (treeR < 0.5 ? vec3(0.62, 0.56, 0.56) : vec3(0.62, 0.3, 0.4)) : vec3(0.42, 0.1, 0.3);
    c = mix(c, bc * clamp(k, 0.6, 1.3), clamp(b, 0.0, 1.0));
  }
  return c;
}
`;

// translucency: wrap + back-scatter for foliage, added inside three's direct-light loop so it respects shadows
export const VEG_RE = /* glsl */`
float gVegT; vec3 gVegTC;
void RE_Direct_Veg(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  if (gVegT > 0.0) {
    float nl = dot(geometryNormal, directLight.direction);
    float wrap = clamp((nl + 0.45) / 1.45, 0.0, 1.0) - clamp(nl, 0.0, 1.0);
    float through = clamp(-nl, 0.0, 1.0);
    float fwd = pow(clamp(dot(-geometryViewDir, directLight.direction), 0.0, 1.0), 4.0);
    reflectedLight.directDiffuse += directLight.color * gVegTC * gVegT * (0.55 * wrap + 0.6 * through + 1.6 * fwd * (0.4 + 0.6 * through)) * RECIPROCAL_PI;
  }
}
#undef RE_Direct
#define RE_Direct RE_Direct_Veg
// skylight inside a crown has bounced off (and passed through) other leaves: it arrives warmer and greener than raw blue sky
void RE_IndirectDiffuse_Veg(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  vec3 ir = irradiance;
  if (gVegT > 0.0) { float l = dot(ir, vec3(0.2126, 0.7152, 0.0722)); ir = mix(ir, l * vec3(1.12, 1.06, 0.74), 0.65 * gVegT) * (1.0 + 0.45 * gVegT); }
  RE_IndirectDiffuse_Physical(ir, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
#undef RE_IndirectDiffuse
#define RE_IndirectDiffuse RE_IndirectDiffuse_Veg
`;

const PERTURB = /* glsl */`
vec3 vegPerturb(vec3 eye_pos, vec3 surf_norm, vec3 mapN, vec2 uv, float faceDir) {
  vec3 q0 = dFdx(eye_pos); vec3 q1 = dFdy(eye_pos);
  vec2 st0 = dFdx(uv); vec2 st1 = dFdy(uv);
  vec3 N = surf_norm;
  vec3 q1perp = cross(q1, N); vec3 q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float scale = (det == 0.0) ? 0.0 : faceDir * inversesqrt(det);
  return normalize(T * (mapN.x * scale) + B * (mapN.y * scale) + N * mapN.z);
}
`;

// ---------------------------------------------------------------- near material (BatchedMesh)
const NEAR_VPARS = /* glsl */`
attribute vec4 aV; attribute float aCard;
uniform float uTime; uniform float uWind; uniform vec3 uViewPos; uniform vec4 uFadeN;
varying vec4 vV; varying float vCard; varying float vTreeR; varying float vFadeN; varying vec2 vUv2;
`;
// instance colour carries tint (rgb) + 4 * class in red (0 tree, 1 shrub, 2 hedge = no impostor)
const NEAR_VBEGIN = (main) => /* glsl */`
  vV = aV; vCard = aCard; vUv2 = uv;
  #ifdef USE_BATCHING
    vec3 ip_ = batchingMatrix[3].xyz; mat3 bm_ = mat3(batchingMatrix);
  #else
    vec3 ip_ = vec3(0.0); mat3 bm_ = mat3(1.0);
  #endif
  float cls_ = 0.0;
  #ifdef USE_BATCHING_COLOR
    vec3 bc_ = getBatchingColor(getIndirectIndex(gl_DrawID));
    cls_ = floor(bc_.r / 4.0);
    ${main ? 'vColor = color.rgb * (bc_ - vec3(cls_ * 4.0, 0.0, 0.0));' : ''}
  #endif
  vTreeR = fract(sin(dot(ip_.xz, vec2(12.9898, 78.233))) * 43758.5453);
  float dv_ = distance(ip_.xz, uViewPos.xz);
  vFadeN = cls_ > 1.5 ? 0.0 : (cls_ > 0.5 ? smoothstep(uFadeN.z, uFadeN.w, dv_) : smoothstep(uFadeN.x, uFadeN.y, dv_));
  {
    float t_ = uTime;
    vec2 wd_ = vec2(0.94, 0.34);
    float gust_ = 0.65 + 0.35 * sin(t_ * 0.27 + dot(ip_.xz, vec2(0.011, 0.007)));
    float h_ = max(position.y, 0.0);
    float ph_ = vTreeR * 6.2832;
    float sway_ = (0.55 + 0.45 * sin(t_ * 0.8 + ph_) + 0.2 * sin(t_ * 1.9 + ph_ * 1.7)) * gust_ * uWind;
    vec3 off_ = vec3(wd_.x, 0.0, wd_.y) * sway_ * 0.0009 * h_ * h_;
    // spatial phase: neighbouring points of parent and child branches move together, so nothing detaches
    float bp_ = dot(position, vec3(0.9, 0.55, 0.7)) + ph_;
    off_ += (vec3(wd_.x, 0.0, wd_.y) * sin(t_ * 1.7 + bp_) + vec3(-wd_.y * 0.5, 0.55, wd_.x * 0.5) * sin(t_ * 2.3 + bp_ * 1.3)) * aV.z * 0.1 * gust_ * uWind;
    if (aV.x > 1.5 && aV.x < 2.5) off_ += normal * sin(t_ * 6.5 + aCard * 40.0 + bp_) * 0.04 * uv.y * uWind;
    mat3 ibm_ = inverse(bm_);
    if (aV.x > 2.5 && aV.x < 3.5) {
      // clipped hedge: soft world-space lumps along the surface normal (continuous across neighbouring segments)
      vec3 wp_ = ip_ + bm_ * position;
      vec3 wn_ = normalize(transpose(ibm_) * normal);
      float hn_ = sin(wp_.x * 1.73 + wp_.z * 0.61 + wp_.y * 1.7) * sin(wp_.z * 1.37 - wp_.x * 0.53 - wp_.y * 1.3) * 0.55
                + sin(wp_.x * 4.1 - wp_.z * 3.3 + wp_.y * 3.0) * 0.25 + sin(wp_.z * 5.7 + wp_.x * 2.9 - wp_.y * 4.1) * 0.2;
      off_ += wn_ * hn_ * 0.035 * smoothstep(0.0, 0.3, position.y);
    }
    transformed += ibm_ * off_;
  }
`;
const BATCH_WPOS = /* glsl */`
  #ifdef USE_BATCHING
    vWPos = (modelMatrix * batchingMatrix * vec4(transformed, 1.0)).xyz;
  #endif
`;

const NEAR_FPARS = /* glsl */`
uniform sampler2D tLeafC; uniform sampler2D tLeafA;
uniform sampler2D tBark0C; uniform sampler2D tBark0N; uniform sampler2D tBark1C; uniform sampler2D tBark1N;
uniform float uLeafGain[12]; uniform vec2 uBarkGain;
uniform float uSnow; uniform float uWet; uniform float uNight;
varying vec4 vV; varying float vCard; varying float vTreeR; varying float vFadeN; varying vec2 vUv2;
` + VEG_FRAG_COMMON + PERTURB;

const NEAR_COLOR = /* glsl */`
  float kind_ = vV.x;
  gVegT = 0.0; gVegTC = vec3(0.0);
  if (vFadeN > 0.0 && vegH12(gl_FragCoord.xy) < vFadeN) discard;   // complementary to the impostor dither
  float cdist_ = length(vViewPosition);
  vec3 alb_; float a_ = 1.0;
  vec3 bn_ = vec3(0.5, 0.5, 1.0);
  float hl_ = 0.0;
  if (kind_ < 1.5) {
    if (kind_ < 0.5) { alb_ = texture2D(tBark0C, vUv2).rgb * uBarkGain.x; bn_ = texture2D(tBark0N, vUv2).rgb; }
    else { alb_ = texture2D(tBark1C, vUv2).rgb * uBarkGain.y; bn_ = texture2D(tBark1N, vUv2).rgb; }
    alb_ *= mix(1.0, bn_.b, 0.75) * vec3(1.06, 0.98, 0.88);
    alb_ = mix(alb_, alb_ * vec3(0.8, 0.95, 0.75), smoothstep(0.6, 0.9, vegH12(floor(vUv2 * vec2(3.0, 1.5)))) * 0.4); // lichen / moss tint
  } else if (kind_ < 2.5) {
    float prof_ = vegProf(kind_);
    float cell_ = vegCardCell(vV.y, prof_, vCard, vTreeR, uSeasonV);
    if (vegThin(cell_, vCard)) discard;
    vec2 auv_ = vegCellUV(cell_, vUv2);
    // bare twigs thin out with distance instead of filling in: a winter crown is a haze you can see the sky through
    a_ = cell_ > 6.5 && cell_ < 7.5 ? mix(vegMipAlpha(tLeafA, auv_), texture2D(tLeafA, auv_).r, 0.55) : vegMipAlpha(tLeafA, auv_);
    // very close to the camera, cutouts shrink smoothly (no dotted dither); edge-on cards fade out
    a_ -= (1.0 - smoothstep(0.35, 1.6, cdist_)) * 0.7;
    vec3 gN_ = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    a_ -= (1.0 - smoothstep(0.06, 0.28, abs(dot(gN_, normalize(vViewPosition))))) * 0.55;
    vec3 lc_ = texture2D(tLeafC, auv_).rgb * uLeafGain[int(cell_ + 0.5)];
    lc_ *= 0.88 + 0.24 * fract(vCard * 7.31);
    lc_ *= mix(vec3(1.0), vec3(1.07, 1.0, 0.84), fract(vCard * 3.17) * 0.7);
    if (cell_ < 6.5 || cell_ > 7.5) {
      lc_ = vegSeason(lc_, vV.y, prof_, vCard, vTreeR, uSeasonV);
      gVegT = 1.0; gVegTC = lc_ * vec3(1.05, 1.18, 0.62);
    }
    alb_ = lc_;
  } else {
    // clipped hedge: seamless boxwood texture projected in world space
    vec3 wn_ = inverseTransformDirection(normalize(vNormal), viewMatrix);
    vec2 hd_ = normalize(vec2(-wn_.z, wn_.x) + vec2(1e-4, 0.0));
    vec2 g_ = (abs(wn_.y) > 0.6 ? vWPos.xz : vec2(dot(vWPos.xz, hd_), vWPos.y)) * 2.6;
    vec2 cs_ = vec2(1.0 / ${AC}, 1.0 / ${AR});
    vec2 auv_ = vegCellUV(8.0, fract(g_));
    vec3 tc_ = textureGrad(tLeafC, auv_, dFdx(g_) * cs_, dFdy(g_) * cs_).rgb;
    hl_ = dot(tc_, vec3(0.3, 0.59, 0.11));
    // smooth large-scale tone variation (no blocky per-cell patches) + darker, sparser growth near the ground
    alb_ = tc_ * uLeafGain[8] * (0.84 + 0.3 * vegVN(vWPos.xz * 0.45 + vWPos.y * 0.3)) * mix(0.72, 1.0, smoothstep(0.05, 0.6, vWPos.y));
    alb_ = vegSeason(alb_, 8.0, 0.0, 0.5, vTreeR, uSeasonV);
    gVegT = 0.5; gVegTC = alb_ * vec3(1.0, 1.1, 0.7);
  }
  diffuseColor.rgb = alb_ * vColor;
  gVegTC *= vColor;
  diffuseColor.a = a_;
`;
const NEAR_NORMAL = /* glsl */`
  if (kind_ < 1.5) {
    vec3 mapN_ = vec3((bn_.rg * 2.0 - 1.0) * 1.3, 0.0);
    mapN_.z = sqrt(max(0.05, 1.0 - dot(mapN_.xy, mapN_.xy)));
    normal = vegPerturb(-vViewPosition, normal, normalize(mapN_), vUv2, faceDirection);
  } else if (kind_ < 2.5) {
    normal = normalize(vNormal); // crown-radial foliage normal on both faces
  } else {
    normal = wBump(normal, hl_ * 0.05, -vViewPosition);
  }
`;

export function nearMaterial(ctx) {
  const msaa = ctx.quality?.name !== 'low';
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: msaa, roughness: 0.8, metalness: 0 });
  VU.uTime = ctx.uniforms.uTime;
  patch(m, {
    key: 'veg-near-v3', world: true, clouds: true, season: true,
    uniforms: {
      uTime: ctx.uniforms.uTime, uWind: VU.uWind, uViewPos: VU.uViewPos, uFadeN: VU.uFadeN,
      tLeafC: VT.tLeafC, tLeafA: VT.tLeafA, tBark0C: VT.tBark0C, tBark0N: VT.tBark0N, tBark1C: VT.tBark1C, tBark1N: VT.tBark1N,
      uLeafGain: VU.uLeafGain, uBarkGain: VU.uBarkGain, uSnow: ctx.uniforms.uSnow, uWet: ctx.uniforms.uWet, uNight: ctx.uniforms.uNight,
    },
    vertexPars: NEAR_VPARS,
    vBegin: NEAR_VBEGIN(true),
    vEnd: BATCH_WPOS,
    fragmentPars: NEAR_FPARS,
    frag: {
      lights_physical_pars_fragment: { after: VEG_RE },
      color_fragment: { after: NEAR_COLOR },
      normal_fragment_maps: { after: NEAR_NORMAL },
      roughnessmap_fragment: { after: 'roughnessFactor = kind_ < 1.5 ? 0.93 : 0.62;' },
      lights_physical_fragment: { before: weatherGLSL(0.9, 0.18, 0.35), after: 'material.specularColor *= kind_ < 1.5 ? 0.45 : 0.4; material.specularF90 = 0.35;' },
    },
  });
  return m;
}

export function nearDepthMaterial(ctx) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  patch(m, {
    key: 'veg-near-depth-v2', season: true,
    uniforms: { uTime: ctx.uniforms.uTime, uWind: VU.uWind, uViewPos: VU.uViewPos, uFadeN: VU.uFadeN, tLeafA: VT.tLeafA },
    vertexPars: NEAR_VPARS,
    vBegin: NEAR_VBEGIN(false),
    fragmentPars: 'uniform sampler2D tLeafA; varying vec4 vV; varying float vCard; varying float vTreeR; varying float vFadeN; varying vec2 vUv2;' + VEG_FRAG_COMMON,
    frag: {
      alphatest_fragment: {
        before: `
          if (vFadeN > 0.0 && vegH12(gl_FragCoord.xy) < vFadeN) discard;
          if (vV.x > 1.5 && vV.x < 2.5) {
            float cell_ = vegCardCell(vV.y, vegProf(vV.x), vCard, vTreeR, uSeasonV);
            if (vegThin(cell_, vCard)) discard;
            if (vegMipAlpha(tLeafA, vegCellUV(cell_, vUv2)) < 0.5) discard;
          }`,
      },
    },
  });
  return m;
}

// ---------------------------------------------------------------- impostors
const IMP_VPARS = /* glsl */`
attribute vec4 iA; attribute vec4 iB;
uniform vec3 uViewPos; uniform vec4 uFadeN; uniform vec2 uFar; uniform vec2 uImpSize[${NS}];
varying vec2 vImpUv; varying float vImpK; varying vec4 vImpI; varying float vFadeI; varying vec3 vRight; varying vec3 vToC;
float gImpHW;
`;
const IMP_VBEGIN = /* glsl */`
  {
    int sp_ = int(iB.x + 0.5);
    bool shrub_ = iB.x > ${FIRST_SHRUB - 0.5};
    vec2 sz_ = uImpSize[sp_] * vec2(iB.y, iA.w);
    gImpHW = sz_.x * 0.5;
    vec3 base_ = vec3(iA.x, 0.0, iA.y);
    float d_ = distance(base_.xz, uViewPos.xz);
    vFadeI = shrub_ ? smoothstep(uFadeN.z, uFadeN.w, d_) : smoothstep(uFadeN.x, uFadeN.y, d_);
    float far_ = shrub_ ? uFar.y : uFar.x;
    #ifdef IMP_SHADOW
      vec2 tc_ = normalize(uSunDirW.xz + vec2(1e-4, 0.0));
    #else
      vec2 tc_ = normalize(cameraPosition.xz - base_.xz + vec2(1e-4, 0.0));
    #endif
    vec3 right_ = vec3(tc_.y, 0.0, -tc_.x);
    transformed = base_ + right_ * position.x * sz_.x + vec3(0.0, position.y * sz_.y, 0.0);
    if (vFadeI <= 0.0 || d_ > far_) transformed = base_;
    float c_ = cos(iA.z), s_ = sin(iA.z);
    vec2 loc_ = vec2(tc_.x * c_ - tc_.y * s_, tc_.x * s_ + tc_.y * c_);
    float kf_ = atan(loc_.x, loc_.y) / 0.7853982;
    vImpK = kf_ < 0.0 ? kf_ + 8.0 : kf_;
    vImpUv = vec2(position.x + 0.5, position.y);
    vImpI = iB;
    vRight = right_; vToC = vec3(tc_.x, 0.0, tc_.y);
  }
`;
const IMP_FPARS_COMMON = /* glsl */`
uniform sampler2D tImpC; uniform sampler2D tImpN; uniform float uImpRows; uniform float uBareRow[${NS}]; uniform float uSpCell[${NS}]; uniform float uSpProf[${NS}];
varying vec2 vImpUv; varying float vImpK; varying vec4 vImpI; varying float vFadeI; varying vec3 vRight; varying vec3 vToC;
` + VEG_FRAG_COMMON + /* glsl */`
// samples (leafy or bare) row with view blending; returns colour/alpha, normal/leafness
void vegImp(float row, out vec4 c, out vec4 n) {
  float k0 = floor(vImpK); float w = vImpK - k0; float k1 = mod(k0 + 1.0, 8.0);
  vec2 u = clamp(vImpUv, vec2(0.004), vec2(0.996));
  vec2 a = vec2((k0 + u.x) / 8.0, (row + u.y) / uImpRows), b = vec2((k1 + u.x) / 8.0, (row + u.y) / uImpRows);
  vec4 ca = texture(tImpC, a), cb = texture(tImpC, b);
  c = mix(ca, cb, w); n = mix(texture(tImpN, a), texture(tImpN, b), w);
  vec2 ts = vec2(textureSize(tImpC, 0));
  vec2 dx = dFdx(a * ts), dy = dFdy(a * ts);
  float lod = 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8));
  c.a *= 1.0 + clamp(lod, 0.0, 5.0) * 0.18;
}
float vegImpLeaf(float prof, float cell, float bareRow, vec2 uv, out float cardR) {
  vec2 cu = uv * vec2(24.0, 31.0); float cs = vImpI.w * 40.0;     // ragged leaf clumps (warped cells), not a visible grid
  cu += 0.55 * sin(cu.yx * vec2(2.3, 2.9) + cs) + 0.3 * sin(cu.yx * vec2(7.1, 6.3) - cs);
  cardR = vegH12(floor(cu) + vImpI.w * 91.0);
  if (bareRow < 0.0) return 1.0;
  float cc = vegCardCell(cell, prof, cardR, vImpI.w, uSeasonV);
  return cc < 6.5 || cc > 7.5 ? 1.0 : 0.0;
}
`;
const IMP_COLOR = /* glsl */`
  gVegT = 0.0; gVegTC = vec3(0.0);
  if (vegH12(gl_FragCoord.xy) >= vFadeI) discard;
  int spI_ = int(vImpI.x + 0.5);
  float br_ = uBareRow[spI_];
  float cell_ = uSpCell[spI_];
  vec4 cL_, nL_, cB_ = vec4(0.0), nB_ = vec4(0.5, 0.5, 1.0, 0.0);
  vegImp(vImpI.x, cL_, nL_);
  if (br_ >= 0.0) { vegImp(br_, cB_, nB_); cB_.a *= 0.8; }
  float cardR_;
  float prof_ = uSpProf[spI_];
  float on_ = vegImpLeaf(prof_, cell_, br_, vImpUv, cardR_);
  float aL_ = cL_.a * on_;
  bool useL_ = aL_ > 0.5 || br_ < 0.0;
  vec3 col_ = useL_ ? cL_.rgb : cB_.rgb;
  vec4 nn_ = useL_ ? nL_ : nB_;
  if (useL_ && nn_.a > 0.5) {
    col_ = vegSeason(col_, cell_, prof_, cardR_, vImpI.w, uSeasonV);
    gVegT = 1.0; gVegTC = col_ * vec3(1.05, 1.18, 0.62);
  }
  float tint_ = vImpI.z;
  diffuseColor.rgb = col_ * tint_;
  gVegTC *= tint_;
  diffuseColor.a = max(aL_, cB_.a);
  vec3 nb_ = nn_.xyz * 2.0 - 1.0;
  vec3 impNW_ = normalize(vRight * nb_.x + vec3(0.0, nb_.y, 0.0) + vToC * nb_.z);
`;

function impUniforms(ctx) {
  return {
    uViewPos: VU.uViewPos, uFadeN: VU.uFadeN, uFar: VU.uFar, uImpSize: VU.uImpSize,
    tImpC: VU.tImpC, tImpN: VU.tImpN, uImpRows: VU.uImpRows, uBareRow: VU.uBareRow, uSpCell: VU.uSpCell, uSpProf: VU.uSpProf,
    uSnow: ctx.uniforms.uSnow, uWet: ctx.uniforms.uWet, uSunDirW: WU.uSunDirW,
  };
}
export function impostorMaterial(ctx) {
  const msaa = ctx.quality?.name !== 'low';
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: msaa, roughness: 0.75, metalness: 0 });
  patch(m, {
    key: 'veg-imp-v4', world: true, clouds: true, season: true,
    uniforms: impUniforms(ctx),
    vertexPars: 'uniform vec3 uSunDirW;' + IMP_VPARS,
    vBegin: IMP_VBEGIN,
    vert: {
      shadowmap_vertex: {
        before: `
          #ifdef USE_SHADOWMAP
            vec4 impWP0_ = worldPosition;
            worldPosition.xyz += uSunDirW * gImpHW / max(length(uSunDirW.xz), 0.35);
          #endif`,
        after: `
          #ifdef USE_SHADOWMAP
            worldPosition = impWP0_;
          #endif`,
      },
    },
    fragmentPars: 'uniform float uSnow; uniform float uWet;' + IMP_FPARS_COMMON,
    frag: {
      lights_physical_pars_fragment: { after: VEG_RE },
      color_fragment: { after: IMP_COLOR },
      normal_fragment_maps: { after: 'normal = normalize((viewMatrix * vec4(impNW_, 0.0)).xyz);' },
      lights_physical_fragment: { before: weatherGLSL(0.8, 0.15, 0.2), after: 'material.specularColor *= 0.4; material.specularF90 = 0.35;' },
    },
  });
  return m;
}
export function impostorDepthMaterial(ctx) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.defines = { IMP_SHADOW: '' };
  patch(m, {
    key: 'veg-imp-depth-v3', season: true,
    uniforms: impUniforms(ctx),
    vertexPars: 'uniform vec3 uSunDirW;' + IMP_VPARS,
    vBegin: IMP_VBEGIN,
    fragmentPars: IMP_FPARS_COMMON,
    frag: {
      alphatest_fragment: {
        before: `
          if (vegH12(gl_FragCoord.xy) >= vFadeI) discard;
          int spI_ = int(vImpI.x + 0.5);
          float br_ = uBareRow[spI_];
          vec4 cL_, nL_, cB_ = vec4(0.0), nB_;
          vegImp(vImpI.x, cL_, nL_);
          if (br_ >= 0.0) vegImp(br_, cB_, nB_);
          float cardR_;
          float on_ = vegImpLeaf(uSpProf[spI_], uSpCell[spI_], br_, vImpUv, cardR_);
          if (max(cL_.a * on_, cB_.a) < 0.5) discard;`,
      },
    },
  });
  return m;
}

// ---------------------------------------------------------------- impostor bake (unlit albedo / view normal + leafness)
export function bakeMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMode: { value: 0 }, uFol: { value: 1 },
      tLeafC: VT.tLeafC, tLeafA: VT.tLeafA, tBark0C: VT.tBark0C, tBark0N: VT.tBark0N, tBark1C: VT.tBark1C, tBark1N: VT.tBark1N,
      uLeafGain: VU.uLeafGain, uBarkGain: VU.uBarkGain,
    },
    vertexShader: /* glsl */`
      attribute vec4 aV; attribute float aCard; attribute vec3 color;
      varying vec4 vV; varying float vCard; varying vec2 vUv2; varying vec3 vN; varying vec3 vAO;
      void main() {
        vV = aV; vCard = aCard; vUv2 = uv; vAO = color;
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uMode; uniform float uFol;
      uniform sampler2D tLeafC; uniform sampler2D tLeafA; uniform sampler2D tBark0C; uniform sampler2D tBark0N; uniform sampler2D tBark1C; uniform sampler2D tBark1N;
      uniform float uLeafGain[12]; uniform vec2 uBarkGain;
      varying vec4 vV; varying float vCard; varying vec2 vUv2; varying vec3 vN; varying vec3 vAO;
      ${VEG_FRAG_COMMON}
      void main() {
        vec3 alb; float leaf = 0.0;
        vec3 n = normalize(vN);
        if (vV.x < 1.5) {
          vec3 bn = vV.x < 0.5 ? texture(tBark0N, vUv2).rgb : texture(tBark1N, vUv2).rgb;
          alb = (vV.x < 0.5 ? texture(tBark0C, vUv2).rgb * uBarkGain.x : texture(tBark1C, vUv2).rgb * uBarkGain.y) * mix(1.0, bn.b, 0.75) * vec3(1.06, 0.98, 0.88);
          if (!gl_FrontFacing) n = -n;
        } else {
          float cell = (uFol < 0.5 && vegDecid(vV.y, vegProf(vV.x))) ? 7.0 : vV.y;
          if (vegThin(cell, vCard)) discard;
          vec2 auv = vegCellUV(cell, vUv2);
          if (vegMipAlpha(tLeafA, auv) < 0.5) discard;
          alb = texture(tLeafC, auv).rgb * uLeafGain[int(cell + 0.5)] * (0.88 + 0.24 * fract(vCard * 7.31));
          leaf = cell > 6.5 && cell < 7.5 ? 0.0 : 1.0;
        }
        alb *= vAO;
        gl_FragColor = uMode < 0.5 ? vec4(alb, 1.0) : vec4(n * 0.5 + 0.5, leaf);
      }`,
  });
}
