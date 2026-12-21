// Procedural buildings: per-floor facade shader (brick / limestone / curtain wall / siding / parking ...),
// cornices + parapets, pitched roofs for houses, rooftop clutter, colliders, labels.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  hash2, rng, signedArea, ccw, cw, cleanRing, centroid, pointInPoly, bbox, offsetRing, triangulate,
  ChunkedBatches, cleanName, yieldFrame,
} from './util.js';
import { InstanceSet, cullStatic } from './instances.js';
import { patch, weatherGLSL } from './shaders.js';
import { photoArrayUniforms, photoArrayPars } from './photo.js';

export const CHUNK = 420;

// style ids (must match the GLSL below)
const S = { BRICK: 0, STONE: 1, MODERN: 2, SIDING: 3, PARKING: 4, RESBRICK: 5, GREEN: 6, INDUS: 7, TRIM: 8, CONC: 9, RETAIL: 10, METAL: 11, BRICKHOUSE: 12 };
const BAYW = { 0: 3.1, 1: 3.3, 2: 1.6, 3: 3.4, 4: 7.5, 5: 2.7, 6: 0.8, 7: 4.0, 10: 3.4, 12: 3.3 };

// Purdue's warm red-orange brick family (plus a few deeper reds / browns for variety)
const BRICKS = ['#b25b3a', '#a9512f', '#bb6640', '#a04a31', '#c4714a', '#a85640', '#94452f', '#b6603f', '#c27a52', '#9c4b37', '#b8583a', '#ad6a4c', '#8a4433'];
const SIDING = ['#ece8de', '#ddd0b2', '#b5b9b9', '#8d9ca8', '#e3d7a2', '#a9b292', '#f2efe8', '#c9bfae', '#8a4234', '#5f7186'];
const SHINGLE = ['#3c3c3e', '#4b4541', '#5b5751', '#30333a', '#6b5547', '#4f3b34', '#606368', '#46484c'];
const TILES = ['#a8553c', '#b5603f', '#9e4b33', '#b8684a', '#a4583f'];
const BUFF = ['#c9ad85', '#cdb48f', '#bfa27c', '#d4bd98'];   // tan / cream brick
const SLATE = ['#4a4d52', '#53565b', '#45474b'];
const FLATROOF = ['#8e8d88', '#a3a29d', '#7a7974', '#b4b2ab', '#6e6d69', '#99938a'];
const MODERN_RE = /Data Science|Lawson|Wang|Seng-Liang|Flex Lab|Innovation|Bechtel|Convergence|Birck|Bindley|Discovery|Aspire|Hilton|Chaney|Hockmeyer|Krach|Wilmeth|Gateway|Dudley|Lambertus|Herrick|Pao|Niswonger|Neil Armstrong|Drug Discovery|Burton Morgan|Hall for Discovery|Rawls|Agricultural and Biological Eng|Continuum|Hub|Lodge|Rise|Fowler/;
const STONE_RE = /Stewart Center|Loeb|Memorial|Purdue Memorial Union|Fowler Hall|Krannert Center|Rawls Hall|Hicks|Lilly Hall/;

// style + quantised seed (exactly representable so per-window hashes are stable under interpolation)
const encSW = (style, seed) => style + Math.floor(seed * 250) / 256;

const tmpC = new THREE.Color();
function lin(hex, jitter = 0, r = Math.random) {
  tmpC.set(hex);
  if (jitter) { const j = 1 + (r() - 0.5) * jitter; tmpC.r *= j; tmpC.g *= 1 + (r() - 0.5) * jitter * 0.6 + (j - 1) * 0.5; tmpC.b *= j; }
  return [tmpC.r, tmpC.g, tmpC.b];
}

// ---------------------------------------------------------------- materials
const ENV_SCENE_FALLBACK = { value: 0 }; // core sets ctx.uniforms.uEnvScene = 1 when a campus reflection probe is active
function makeMaterials(ctx, tex) {
  const U = ctx.uniforms;
  const wall = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  patch(wall, {
    key: 'world-facade-v5', world: true, clouds: true,
    uniforms: { tBrick: { value: tex.brick }, tStone: { value: tex.stone }, tConc: { value: tex.concrete }, tRoom: { value: tex.room }, tMacroF: { value: tex.macro }, uNight: U.uNight, uWet: U.uWet, uSnow: U.uSnow, uEnvScene: U.uEnvScene || ENV_SCENE_FALLBACK, ...photoArrayUniforms(['brick', 'limestone', 'concrete'], 'CNR') },
    vertexPars: 'attribute vec4 aFac; varying vec4 vFac; varying vec2 vFUv; varying vec3 vWN;',
    vBegin: 'vFac = aFac; vFUv = uv; vWN = normal;',
    fragmentPars: 'uniform sampler2D tBrick; uniform sampler2D tStone; uniform sampler2D tConc; uniform sampler2D tRoom; uniform sampler2D tMacroF; varying vec3 vWN; uniform float uNight; uniform float uWet; uniform float uSnow; uniform float uEnvScene; varying vec4 vFac; varying vec2 vFUv;' + photoArrayPars(['brick', 'limestone', 'concrete'], 'CNR'),
    frag: {
      color_fragment: { replace: FACADE_GLSL },
      roughnessmap_fragment: { after: 'roughnessFactor = fRough;' },
      metalnessmap_fragment: { after: 'metalnessFactor = fMetal;' },
      normal_fragment_maps: { after: `
        normal = wBump(normal, fBump, -vViewPosition);
        if (uPHQ > 0.5 && far < 0.6) {
          float ns_ = 0.0; vec2 nuv_ = fuv; vec3 nm_ = vec3(0.5, 0.5, 1.0);
          if ((stoneM > 0.5 || wallKind == 1) && uLimestoneOn > 0.5) { nuv_ = sUv; nm_ = phTN(PH_LIMESTONE, sUv).rgb; ns_ = 0.75; }
          else if (wallKind == 0 && uBrickOn > 0.5) { nuv_ = bUv; nm_ = phTN(PH_BRICK, bUv).rgb; ns_ = 1.0; }
          else if (wallKind == 2 && uConcreteOn > 0.5) { nuv_ = cUv; nm_ = phTN(PH_CONCRETE, cUv).rgb; ns_ = 0.6; }
          ns_ *= (1.0 - win) * (1.0 - far) * (1.0 - ivy);
          if (ns_ > 0.01) normal = wNormalMap(normal, -vViewPosition, nuv_, nm_, ns_);
        }
      ` },
      emissivemap_fragment: { after: 'totalEmissiveRadiance += fEmit;' },
      lights_physical_fragment: { before: weatherGLSL(1.0, 0.22, 0.25) },
    },
  });

  const roof = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  patch(roof, {
    key: 'world-roof-v6', world: true, clouds: true,
    uniforms: { tRoof: { value: tex.roof }, tShingle: { value: tex.shingle }, tConc: { value: tex.concrete }, uWet: U.uWet, uSnow: U.uSnow, ...photoArrayUniforms(['gravel', 'slate', 'concrete', 'rooftile'], 'CN') },
    vertexPars: 'attribute float aRT; varying float vRT; varying vec2 vRUv;',
    vBegin: 'vRT = aRT; vRUv = uv;',
    fragmentPars: 'uniform sampler2D tRoof; uniform sampler2D tShingle; uniform sampler2D tConc; uniform float uWet; uniform float uSnow; varying float vRT; varying vec2 vRUv;' + photoArrayPars(['gravel', 'slate', 'concrete', 'rooftile'], 'CN'),
    frag: {
      color_fragment: {
        after: `
        vec3 rt_;
        float rr_ = 0.85;
        vec2 ruv_ = vRUv; float rn_ = 0.0; vec3 rnm_ = vec3(0.5, 0.5, 1.0);
        float rh_ = fract(dot(vColor, vec3(13.1, 7.7, 3.3)) * 9.0); // per-building pick
        // photo maps are used as luminance-normalised detail so the per-building vertex colour keeps the hue
        if (vRT < 0.5) {
          rt_ = texture2D(tRoof, vRUv * 0.25).rgb;
          if (uGravelOn > 0.5 && rh_ < 0.55) { ruv_ = vRUv / 2.2; rt_ = phTC(PH_GRAVEL, ruv_).rgb * 6.0; rr_ = 0.95; rn_ = 0.8; if (uPHQ > 0.5) rnm_ = phTN(PH_GRAVEL, ruv_).rgb; }
          { // membrane lap seams, patched repairs and ponding stains, so big roofs don't read as blank slabs
            vec2 q_ = vRUv, fw_ = fwidth(q_);
            float fade_ = 1.0 - smoothstep(0.12, 0.7, max(fw_.x, fw_.y));
            float seam_ = max(step(fract(q_.x / 3.05), 0.03), step(fract(q_.y / 11.0), 0.009));
            vec2 cell_ = floor((q_ + vec2(rh_ * 31.0, 0.0)) / vec2(6.1, 4.3));
            float h_ = fract(sin(dot(cell_, vec2(12.99, 78.23))) * 43758.55);
            float st_ = sin(q_.x * 0.21 + sin(q_.y * 0.13) * 2.0) * sin(q_.y * 0.17 + sin(q_.x * 0.11) * 2.0);
            rt_ *= 1.0 - seam_ * fade_ * (rh_ < 0.55 ? 0.05 : 0.2);
            rt_ *= h_ > 0.9 ? 0.82 : (h_ < 0.07 ? 1.14 : 1.0);
            rt_ *= 1.0 - smoothstep(0.35, 0.95, st_) * 0.16;
          }
        } else if (vRT < 1.5) {
          rt_ = texture2D(tShingle, vRUv * 0.5).rgb; rr_ = 0.78;
          if (uSlateOn > 0.5) { ruv_ = vRUv / 2.5; rt_ = phTC(PH_SLATE, ruv_).rgb * 24.0; rr_ = 0.6; rn_ = 0.9; if (uPHQ > 0.5) rnm_ = phTN(PH_SLATE, ruv_).rgb; }
        } else if (vRT < 2.5) {
          rt_ = texture2D(tConc, vRUv * 0.25).rgb * 1.15; rr_ = 0.92;
          if (uConcreteOn > 0.5) { ruv_ = vRUv / 3.0; rt_ = phTC(PH_CONCRETE, ruv_).rgb * 1.65; rn_ = 0.5; if (uPHQ > 0.5) rnm_ = phTN(PH_CONCRETE, ruv_).rgb; }
        } else if (vRT < 3.5) {
          rt_ = texture2D(tShingle, vRUv * 0.5).rgb; rr_ = 0.72;
          if (uRooftileOn > 0.5) { ruv_ = vRUv / vec2(3.0, 2.7); rt_ = phTC(PH_ROOFTILE, ruv_).rgb / vec3(0.275, 0.105, 0.056) * 0.85; rr_ = 0.65; rn_ = 1.0; if (uPHQ > 0.5) rnm_ = phTN(PH_ROOFTILE, ruv_).rgb; }
        } else { // parking garage top deck: concrete with painted stalls (same 2.75 m x 18 m bay frame as the cars in life.js)
          rt_ = texture2D(tConc, vRUv * 0.25).rgb * 1.05; rr_ = 0.9;
          float pv_ = mod(vRUv.y, 18.0);
          float fu_ = max(fwidth(vRUv.x), 1e-3), fv_ = max(fwidth(vRUv.y), 1e-3);
          float lu_ = 1.0 - smoothstep(0.07, 0.07 + fu_, abs(fract(vRUv.x / 2.75 + 0.5) - 0.5) * 2.75);
          float lv_ = 1.0 - smoothstep(0.07, 0.07 + fv_, min(pv_, 18.0 - pv_));
          float paint_ = clamp(lu_ * (step(pv_, 5.4) + step(12.6, pv_)) + lv_, 0.0, 1.0) * (1.0 - smoothstep(0.3, 1.4, max(fu_, fv_)));
          float oil_ = smoothstep(0.55, 1.0, sin(vRUv.x * 2.285) * sin(vRUv.y * 0.349 + 0.6));
          rt_ *= 1.0 - 0.14 * oil_;
          rt_ = mix(rt_, vec3(1.9, 1.86, 1.7), paint_);
        }
        diffuseColor.rgb *= rt_;
        `,
      },
      roughnessmap_fragment: { after: 'roughnessFactor = rr_;' },
      normal_fragment_maps: { after: 'if (rn_ > 0.0 && uPHQ > 0.5) normal = wNormalMap(normal, -vViewPosition, ruv_, rnm_, rn_);' },
      lights_physical_fragment: { before: weatherGLSL(1.15, 0.3, 0.5) },
    },
  });

  const hvac = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
  return { wall, roof, hvac };
}

// Facade fragment code. Inputs: vFac = (bayCoord|-1, heightAboveBase, wallHeight, style+seed), vFUv = metres, vColor = tint.
const FACADE_GLSL = /* glsl */`
  int sti = int(floor(vFac.w + 0.001));
  float seedQ = floor((vFac.w - float(sti)) * 256.0 + 0.5);
  float seed = seedQ / 256.0;
  float hy = vFac.y;
  float H = vFac.z;
  float bay = vFac.x;
  vec3 tint = vColor;
  vec2 fuv = vFUv;

  vec4 tB = texture2D(tBrick, fuv * 0.625);
  vec4 tS = texture2D(tStone, fuv * 0.3333);
  vec3 tC = texture2D(tConc, fuv * 0.25).rgb;
  // ---- photo-scanned CC0 sets (swap in when loaded). Real scale: brick tile 2.05 x 1.65 m (24 courses, ~10 bricks)
  vec2 bUv = fuv / vec2(2.05, 1.65);
  vec2 sUv = fuv / 3.3;
  vec2 cUv = fuv / 3.0;
  float age = 0.65 + 0.7 * fract(seed * 7.77); // per-building weathering / batch age
  if (uBrickOn > 0.5) {
    vec3 pb_ = phTC(PH_BRICK, bUv).rgb;
    if (uPHQ > 0.5) pb_ = mix(pb_, phTC(PH_BRICK, bUv * 0.31 + 0.37).rgb, 0.35 * smoothstep(0.35, 0.7, texture2D(tMacroF, fuv / 23.0).g));
    tB = vec4(pb_, 1.0);
  }
  if (uLimestoneOn > 0.5) {
    vec3 ps_ = phTC(PH_LIMESTONE, sUv).rgb;
    float pl_ = dot(ps_, vec3(0.3, 0.59, 0.11));
    tS = vec4(mix(vec3(pl_), ps_, 0.38) * vec3(1.05, 1.0, 0.88) * 1.04, 1.0); // travertine -> Indiana limestone cream
  }
  if (uConcreteOn > 0.5) tC = phTC(PH_CONCRETE, cUv).rgb * 0.85;
  float phAO = 1.0, phR = -1.0;

  float fh = 3.9;
  vec4 wr = vec4(0.2, 0.3, 0.8, 0.86);
  float parH = 1.0;
  int wallKind = 0;
  int mull = 1;
  vec3 frameCol = vec3(0.10, 0.09, 0.085);
  float surround = 1.0;
  float litFrac = 0.35 + 0.3 * seed;
  vec3 glassF0 = vec3(0.30, 0.34, 0.38);
  vec3 trimCol = tS.rgb;

  if (sti == 1) { wallKind = 1; wr = vec4(0.25, 0.28, 0.75, 0.86); surround = 0.0; frameCol = vec3(0.16, 0.13, 0.10); trimCol = tS.rgb * 0.86; }
  else if (sti == 2) { wallKind = 4; fh = 4.2; wr = vec4(0.03, 0.26, 0.97, 0.985); mull = 0; surround = 0.0; frameCol = vec3(0.13, 0.14, 0.15); glassF0 = vec3(0.24, 0.34, 0.39); parH = 0.8; trimCol = tint * 0.6; }
  else if (sti == 3) { wallKind = 3; fh = 2.9; wr = vec4(0.32, 0.3, 0.68, 0.8); mull = 2; surround = 0.0; frameCol = vec3(0.9, 0.89, 0.86); parH = 0.15; litFrac = 0.45 + 0.3 * seed; }
  else if (sti == 4) { wallKind = 2; fh = 3.2; wr = vec4(0.055, 0.36, 0.945, 0.95); mull = 0; surround = 0.0; parH = 0.5; }
  else if (sti == 5) { fh = 3.0; wr = vec4(0.25, 0.3, 0.75, 0.84); surround = 0.5; litFrac = 0.5 + 0.25 * seed; }
  else if (sti == 6) { wallKind = 2; fh = 1.0; wr = vec4(0.03, 0.03, 0.97, 0.97); mull = 0; surround = 0.0; frameCol = vec3(0.86); glassF0 = vec3(0.4, 0.46, 0.42); parH = 0.0; }
  else if (sti == 7) { wallKind = 2; fh = 4.5; wr = vec4(0.04, 0.55, 0.96, 0.8); mull = 3; surround = 0.0; frameCol = vec3(0.2); }
  else if (sti == 8) { wallKind = 1; }
  else if (sti == 9) { wallKind = 2; }
  else if (sti == 10) { fh = 3.6; }
  else if (sti == 11) { wallKind = 4; }
  else if (sti == 12) { fh = 2.9; wr = vec4(0.32, 0.3, 0.68, 0.8); mull = 2; surround = 0.0; frameCol = vec3(0.9, 0.89, 0.86); parH = 0.15; litFrac = 0.45 + 0.3 * seed; }
  if ((sti == 0 || sti == 1 || sti == 5) && fract(seed * 5.31) < 0.6) { mull = 4; frameCol = mix(frameCol, vec3(0.78, 0.76, 0.7), step(0.5, fract(seed * 3.7))); }

  vec3 wallCol;
  float wallRough = 0.88;
  float bump = 0.0;
  if (wallKind == 0) {
    if (uBrickOn > 0.5) { wallCol = tB.rgb * mix(vec3(1.0), tint / vec3(0.356, 0.162, 0.098), 0.35) * 1.3; bump = 0.0; }
    else { wallCol = mix(tB.rgb, tB.rgb * tint * 1.32, tB.a); bump = (tB.a - 1.0) * 0.006; }
  }
  else if (wallKind == 1) { wallCol = tS.rgb * tint; bump = (tS.a - 1.0) * 0.004; wallRough = 0.8; }
  else if (wallKind == 2) { wallCol = tC * tint; wallRough = 0.92; }
  else if (wallKind == 3) { float s_ = fract(hy / 0.2); wallCol = tint * (0.8 + 0.2 * smoothstep(0.0, 0.85, s_)) * (0.93 + 0.07 * tC.r); bump = s_ * 0.012; wallRough = 0.7; }
  else { wallCol = tint * (0.8 + 0.25 * tC.r); wallRough = 0.42; }

  if (uPHQ > 0.5) {
    vec3 rah_ = vec3(-1.0);
    if (wallKind == 0 && uBrickOn > 0.5) rah_ = phTR(PH_BRICK, bUv).rgb;
    else if (wallKind == 1 && uLimestoneOn > 0.5) rah_ = phTR(PH_LIMESTONE, sUv).rgb;
    else if (wallKind == 2 && uConcreteOn > 0.5) rah_ = phTR(PH_CONCRETE, cUv).rgb;
    if (rah_.x >= 0.0) { phAO = mix(1.0, rah_.y, 0.75); phR = rah_.x; wallCol *= phAO; wallRough = mix(0.7, 0.97, phR); }
  }
  // --- window grid
  float nF = max(1.0, floor((H - parH) / fh + 0.2));
  float fc = hy / fh;
  float fl = floor(fc);
  float fy = fract(fc);
  float bi = floor(bay);
  float bx = fract(bay);
  vec2 cw = max(fwidth(vec2(bay, fc)), vec2(1e-4)) * 0.75;
  float far = smoothstep(0.1, 0.35, max(cw.x, cw.y));
  float okW = step(0.0, bay) * step(fl, nF - 1.0) * step(0.0, hy) * step(2.6, H);
  if (sti == 8 || sti == 9 || sti == 11) okW = 0.0;
  if (sti == 10 && fl < 0.5) { wr = vec4(0.06, 0.05, 0.94, 0.84); mull = 1; frameCol = vec3(0.08); }
  if (sti == 2 && fl < 0.5) { wr.y = 0.03; }
  // occasional ground-floor service doors (painted steel) on older / industrial facades
  float isDoor = 0.0;
  if ((sti == 0 || sti == 1 || sti == 5 || sti == 7) && fl < 0.5 && okW > 0.5 && far < 0.5 && wHash12(vec2(bi, seedQ) + 3.7) < 0.04) {
    isDoor = 1.0; wr = vec4(0.32, 0.0, 0.68, min(wr.w, 0.78));
  }
  vec2 cell = vec2(bx, fy);
  float winA = wBox(cell, wr.xy, wr.zw, cw);
  float avgW = (wr.z - wr.x) * (wr.w - wr.y);
  float win = mix(winA, avgW, far) * okW;

  // --- limestone trim (base course, belt course, cornice band, window surrounds)
  float stoneM = 0.0;
  float bw = max(fwidth(hy), 1e-3);
  if (sti == 0 || sti == 5 || sti == 10 || sti == 1) {
    stoneM = max(stoneM, 1.0 - smoothstep(0.85 - bw, 0.85 + bw, hy));
    stoneM = max(stoneM, smoothstep(H - 0.75 - bw, H - 0.75 + bw, hy) * step(3.0, H));
    if ((sti == 0 || sti == 1) && nF > 1.5) stoneM = max(stoneM, wBand(hy, fh - 0.22, fh + 0.02, bw));
    if (surround > 0.0) {
      float sur;
      if (sti == 5) {
        sur = wBox(cell, vec2(wr.x - 0.04, wr.w), vec2(wr.z + 0.04, wr.w + 0.05), cw) + wBox(cell, vec2(wr.x - 0.03, wr.y - 0.03), vec2(wr.z + 0.03, wr.y), cw);
      } else {
        sur = wBox(cell, vec2(wr.x - 0.045, wr.y - 0.035), vec2(wr.z + 0.045, wr.w + 0.075), cw);
      }
      stoneM = max(stoneM, clamp(sur, 0.0, 1.0) * okW * (1.0 - far));
    }
  }
  if (sti == 3 || sti == 12) stoneM = max(stoneM, 1.0 - smoothstep(0.45 - bw, 0.45 + bw, hy)); // foundation
  if (sti == 3 || sti == 12) trimCol = tC * 0.85;
  if (sti == 2 || sti == 7) stoneM = max(stoneM, smoothstep(H - parH - bw, H - parH + bw, hy) * step(3.0, H));
  if (sti == 6) { stoneM = 1.0 - smoothstep(0.6 - bw, 0.6 + bw, hy); trimCol = tC; }
  if (sti == 4) { stoneM = 0.0; }

  // shutters on some houses
  float shut = 0.0;
  if ((sti == 3 || sti == 12) && seed > 0.45) {
    shut = (wBox(cell, vec2(wr.x - 0.11, wr.y), vec2(wr.x - 0.015, wr.w), cw) + wBox(cell, vec2(wr.z + 0.015, wr.y), vec2(wr.z + 0.11, wr.w), cw)) * okW * (1.0 - far);
  }

  // --- window interior: frame + mullions
  vec2 wsz = vec2(wr.z - wr.x, wr.w - wr.y);
  vec2 lc = (cell - wr.xy) / wsz;
  vec2 lw = cw / wsz;
  float frame = 1.0 - wBox(lc, vec2(0.05, 0.04), vec2(0.95, 0.96), lw);
  if (mull == 1) frame = max(frame, max(wBand(lc.x, 0.485, 0.515, lw.x), wBand(lc.y, 0.70, 0.725, lw.y)));
  else if (mull == 2) frame = max(frame, max(wBand(lc.x, 0.48, 0.52, lw.x), wBand(lc.y, 0.48, 0.52, lw.y)));
  else if (mull == 3) frame = max(frame, wBand(fract(lc.x * 6.0), 0.0, 0.05, lw.x * 6.0));
  else if (mull == 4) frame = max(frame, max(max(wBand(lc.x, 0.325, 0.342, lw.x), wBand(lc.x, 0.658, 0.675, lw.x)), max(max(wBand(lc.y, 0.245, 0.258, lw.y), wBand(lc.y, 0.495, 0.508, lw.y)), wBand(lc.y, 0.745, 0.758, lw.y))));
  if (sti == 2) frame = max(frame, wBand(fract(lc.y * 2.0), 0.0, 0.02, lw.y * 2.0));
  if (sti == 6) frame = max(frame, max(wBand(fract(lc.x * 2.0), 0.0, 0.06, lw.x * 2.0), wBand(fract(lc.y * 3.0), 0.0, 0.06, lw.y * 3.0)));
  if (sti == 4) frame = 0.0;
  frame = mix(frame, 0.22, far);
  float glass = win * (1.0 - frame);
  float doorP = glass * isDoor;
  glass *= 1.0 - isDoor;
  float frm = win * frame;

  // --- per-window variation (lights at night, blinds)
  // big-glass facades: rooms span ~2 bays, fewer lit, warm 3000K, dimmer
  float bigGlass = (sti == 2 || sti == 7) ? 1.0 : 0.0;
  float biW = bigGlass > 0.5 ? floor(bi * 0.5) : bi;
  vec2 wid = vec2(biW + seedQ * 0.37, fl + seedQ * 0.71);
  float r1 = wHash12(wid), r2 = wHash12(wid + 19.19), r3 = wHash12(wid + 7.7);
  if (bigGlass > 0.5) litFrac = 0.3 + 0.1 * seed;
  float lit = step(r1, litFrac);
  float blind = step(0.3, r2) * step(1.0 - (r2 - 0.3) * 0.9, lc.y);
  vec3 glow = mix(vec3(1.0, 0.64, 0.34), vec3(1.0, 0.8, 0.58), step(0.7, r3));
  if (sti == 0 || sti == 1) glow = mix(glow, vec3(0.9, 0.93, 1.0), step(0.72, r3));
  float inten = (0.65 + 0.9 * r2) * (0.6 + 0.5 * lc.y);
  if (bigGlass > 0.5) { glow = mix(vec3(1.0, 0.6, 0.3), vec3(1.0, 0.7, 0.42), r3); inten = (0.12 + 0.4 * r2 * r2) * (0.55 + 0.45 * lc.y); }
  vec3 emit = glow * inten * lit * mix(1.0, 0.7, blind);
  vec3 inside = mix(vec3(0.045, 0.05, 0.06), vec3(0.58, 0.53, 0.44), blind);
  float isPark = 0.0;
  if (sti == 4) { isPark = 1.0; blind = 0.0; emit = vec3(0.8, 0.9, 1.0) * (0.35 + 0.35 * lc.y); inside = vec3(0.06) + vec3(0.06) * lc.y; }
  if (sti == 6) { inside = vec3(0.22, 0.32, 0.2); emit = vec3(1.0, 0.55, 0.85) * 0.35 * lit; blind = 0.0; }
  emit = mix(emit, glow * litFrac * mix(1.0, 0.45, bigGlass), far * (1.0 - isPark));

  // --- interior mapping: parallax room box behind the glass (back wall + decor, side walls, floor, ceiling light,
  // mid-depth furniture silhouette, curtains). Rooms span one bay (two on curtain walls).
  vec3 room = inside;
  float fres = 0.0;
  float useRoom = 0.0;
  if (glass > 0.002 && isPark < 0.5 && sti != 6 && far < 0.9) {
    vec3 Vw = normalize(vWPos - cameraPosition);
    vec3 Nw = normalize(vec3(vWN.x, 0.0, vWN.z) + vec3(1e-5, 0.0, 0.0));
    vec3 Tw = vec3(-Nw.z, 0.0, Nw.x);
    float bwm = sti == 2 ? 1.6 : ((sti == 3 || sti == 12) ? 3.4 : (sti == 5 ? 2.7 : 3.2));
    vec3 rd = vec3(dot(Vw, Tw) / bwm, Vw.y / fh, max(dot(Vw, -Nw), 1e-3) / bwm);
    if (bigGlass > 0.5) rd.x *= 0.5;
    float D = 1.15;
    vec3 p0 = vec3(bigGlass > 0.5 ? fract(bay * 0.5) : bx, fy, 0.0);
    float tx = (step(0.0, rd.x) - p0.x) / (rd.x >= 0.0 ? max(rd.x, 1e-4) : min(rd.x, -1e-4));
    float ty = (step(0.0, rd.y) - p0.y) / (rd.y >= 0.0 ? max(rd.y, 1e-4) : min(rd.y, -1e-4));
    float tz = D / rd.z;
    float th = min(min(tx, ty), tz);
    vec3 hp = p0 + rd * th;
    float rid = wHash12(wid + 3.3);
    vec3 wallC = rid < 0.33 ? vec3(0.8, 0.76, 0.68) : (rid < 0.66 ? vec3(0.7, 0.74, 0.77) : vec3(0.84, 0.81, 0.75));
    vec3 floorC = r3 < 0.5 ? vec3(0.36, 0.25, 0.16) : vec3(0.3, 0.32, 0.36);
    vec3 rc;
    if (th == tz) {
      vec4 a_ = texture2D(tRoom, vec2((floor(rid * 3.99) + clamp(hp.x, 0.02, 0.98)) * 0.25, 0.5 + clamp(hp.y, 0.02, 0.98) * 0.5));
      rc = mix(wallC, a_.rgb, a_.a) * 0.85;
    } else if (th == ty) {
      if (rd.y > 0.0) {
        rc = vec3(0.86, 0.85, 0.82);
        float lp_ = 1.0 - smoothstep(0.1, 0.15, max(abs(hp.x - 0.5), abs(hp.z - D * 0.5) * 0.6));
        rc += vec3(1.0, 0.92, 0.75) * lp_;
      } else rc = floorC * (0.86 + 0.14 * step(0.5, fract(hp.z * 6.0)));
    } else rc = wallC * 0.72;
    rc *= 1.0 - 0.42 * clamp(hp.z / D, 0.0, 1.0);
    float tf = D * 0.55 / rd.z;
    if (tf < th) {
      vec3 hf = p0 + rd * tf;
      if (hf.x > 0.0 && hf.x < 1.0 && hf.y > 0.0 && hf.y < 0.5) {
        vec4 fa_ = texture2D(tRoom, vec2((floor(r2 * 3.99) + hf.x) * 0.25, hf.y));
        rc = mix(rc, fa_.rgb * 0.8, fa_.a);
      }
    }
    float cur = step(0.55, rid) * (1.0 - smoothstep(0.13, 0.16, min(lc.x, 1.0 - lc.x)));
    rc = mix(rc, (rid > 0.8 ? vec3(0.55, 0.16, 0.12) : vec3(0.78, 0.74, 0.64)), cur);
    room = rc;
    useRoom = 1.0 - smoothstep(0.6, 0.9, far);
    fres = pow(1.0 - abs(dot(Vw, Nw)), 3.0);
  }

  // --- glass reflection: one env-map (PMREM sky) sample along the reflected view vector, Schlick Fresnel,
  // per-pane waviness + tint. Curtain walls: near-mirror blue-grey. Older multi-pane: darker, softer, wavier.
  vec3 gRefl = vec3(0.0);
  float gF = 0.0;
  if (glass > 0.002 && isPark < 0.5) {
    vec3 Nw0 = normalize(vec3(vWN.x, 0.0, vWN.z) + vec3(1e-5, 0.0, 0.0));
    vec3 Tw0 = vec3(-Nw0.z, 0.0, Nw0.x);
    vec3 Vw0 = normalize(cameraPosition - vWPos);
    float modern = bigGlass;
    float wav = mix(0.05, 0.014, modern);
    vec2 pt = vec2(r1 - 0.5, r2 - 0.5) * wav + (lc - 0.5) * vec2(0.5, 0.8) * wav * (1.0 - modern) * (r3 - 0.35);
    vec3 Ng = normalize(Nw0 + Tw0 * pt.x + vec3(0.0, pt.y, 0.0));
    vec3 Rw0 = reflect(-Vw0, Ng);
    float cosT = clamp(dot(Ng, Vw0), 0.0, 1.0);
    // Fresnel: F0 ~0.06 (plain glass) / ~0.09 (coated curtain wall), rising quickly toward ~0.9 at grazing
    float F0g = mix(0.06, 0.09, modern);
    gF = F0g + (0.92 - F0g) * pow(1.0 - cosT, 3.0);
    // env sample: scene.environment is already scaled by envMapIntensity (= scene.environmentIntensity, which
    // carries day/night); nothing else scales it down.
    vec3 envC;
    #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
      envC = textureCubeUV(envMap, envMapRotation * Rw0, mix(0.06, 0.015, modern)).rgb * envMapIntensity;
    #else
      envC = mix(vec3(0.75, 0.8, 0.86), vec3(0.3, 0.5, 0.85), clamp(Rw0.y, 0.0, 1.0)) * (1.0 - uNight * 0.93);
    #endif
    // the env holds only sky: directions at/below the horizon really see trees & buildings -> blend smoothly
    // toward a muted grey-green version of the horizon/fog tone (never black)
    #ifdef USE_FOG
      vec3 grd_ = fogColor * 0.6 * vec3(0.9, 1.0, 0.88);
    #else
      vec3 grd_ = vec3(0.32, 0.36, 0.3) * (1.0 - uNight * 0.9);
    #endif
    // with a real campus reflection probe (uEnvScene = 1) the env already holds buildings/trees below the horizon
    envC = mix(envC, grd_, smoothstep(0.03, -0.14, Rw0.y) * (1.0 - 0.9 * uEnvScene));
    vec3 gTint = modern > 0.5 ? vec3(0.74, 0.86, 0.97) : vec3(0.9, 0.92, 0.9) * (0.88 + 0.1 * r3);
    gTint *= 0.95 + 0.1 * vec3(r2, r1, r3);
    float gStr = mix(1.0, 1.25, modern) * (1.0 + 0.3 * uWet) * (1.0 - blind * 0.65);
    // curtain walls keep a strong mirror floor even head-on; older glass lets the room show head-on
    gRefl = envC * gTint * gStr * (gF + modern * 0.45 * (1.0 - gF));
  }

  // --- compose
  vec3 col = wallCol;
  col = mix(col, trimCol, stoneM);
  col = mix(col, (seed > 0.72 ? vec3(0.32, 0.06, 0.05) : vec3(0.06, 0.09, 0.07)), clamp(shut, 0.0, 1.0));
  col = mix(col, frameCol, frm);
  // window reveal: lintel shadow along the top and one jamb, dark AO ring on the wall around the opening
  float reveal = ((1.0 - smoothstep(0.0, 0.12, 1.0 - lc.y)) * 0.6 + (1.0 - smoothstep(0.0, 0.07, lc.x)) * 0.35) * (1.0 - far) * (1.0 - isPark);
  float aoRing = clamp(wBox(cell, wr.xy - vec2(0.035, 0.03), wr.zw + vec2(0.035, 0.03), cw) - winA, 0.0, 1.0) * okW * (1.0 - far);
  col *= 1.0 - 0.22 * aoRing * (1.0 - stoneM * 0.5);
  vec3 gcol = mix(vec3(0.028, 0.032, 0.036) + glassF0 * 0.04, inside, max(blind, isPark)) * (1.0 - reveal * 0.65);
  col = mix(col, gcol, glass);
  col = mix(col, (fract(seed * 9.1) < 0.5 ? vec3(0.32, 0.3, 0.27) : vec3(0.12, 0.2, 0.16)) * (0.85 + 0.15 * step(0.5, fract(lc.y * 6.0))), doorP);
  // dark plinth band at grade on modern / industrial / concrete buildings
  if (sti == 2 || sti == 7 || sti == 9) col = mix(col, col * 0.55, 1.0 - smoothstep(0.38 - bw, 0.38 + bw, hy));
  // weathering: vertical streaks + ground splash
  float streak = texture2D(tConc, vec2(fuv.x * 0.07, fuv.y * 0.006)).r;
  col *= (0.86 + 0.18 * streak) * (0.8 + 0.2 * smoothstep(0.0, 0.7, hy));
  {
    // contact grime at grade, shadow line under the cornice, rain streaks under sills and copings
    float stk_ = texture2D(tMacroF, vec2(fuv.x * 0.23, fuv.y * 0.011)).r;
    float grime_ = 1.0 - (1.0 - smoothstep(0.0, 1.5, hy)) * 0.32 * age;
    float under_ = (sti == 0 || sti == 1 || sti == 5 || sti == 10) ? wBand(hy, H - 1.08, H - 0.76, bw) * 0.22 : 0.0;
    float sillX_ = wBox(vec2(bx, 0.5), vec2(wr.x + 0.04, 0.0), vec2(wr.z - 0.04, 1.0), cw);
    float sill_ = okW * sillX_ * step(fy, wr.y) * smoothstep(wr.y - 0.45, wr.y - 0.02, fy) * smoothstep(0.35, 0.75, stk_) * 0.2 * (1.0 - far);
    float cop_ = smoothstep(H - 3.2, H - 0.9, hy) * step(hy, H - 0.75) * smoothstep(0.45, 0.8, stk_) * 0.16;
    col *= grime_ * (1.0 - under_) * (1.0 - (sill_ + cop_) * age * (1.0 - glass));
  }

  // --- ivy on a few older brick buildings: grows up from the base in patches; December = red-brown + some evergreen
  float ivy = 0.0, leafy = 0.0;
  if ((sti == 0 || sti == 5 || sti == 12) && seed < 0.14) {
    float ivH = 3.0 + fract(seed * 7.3) * max(H - 1.0, 1.0);
    float pn = texture2D(tMacroF, vec2(fuv.x / 18.0, 0.13)).b;
    float n1 = texture2D(tMacroF, fuv / 7.0).r * 0.6 + texture2D(tMacroF, fuv / 1.9).g * 0.4;
    float grow = 1.0 - hy / (ivH * (0.55 + pn * 0.9));
    ivy = smoothstep(0.42, 0.5, n1 * 0.7 + grow * 0.55 + pn * 0.2 - 0.15) * (1.0 - win * 0.85) * step(0.0, hy);
    leafy = wHash12(floor(fuv * 11.0));
    vec3 ivc = mix(vec3(0.3, 0.085, 0.05), vec3(0.07, 0.15, 0.06), step(0.62, pn)) * (0.6 + 0.6 * leafy);
    col = mix(col, ivc, ivy);
  }
  diffuseColor.rgb = col;

  float fRough = mix(mix(wallRough, 0.78, stoneM), 0.45, frm);
  fRough = mix(fRough, mix(0.32, 0.9, isPark), glass);
  fRough = mix(fRough, 0.72, ivy);
  float fMetal = 0.0; // glass reflection is handled explicitly below (gRefl)
  vec3 roomEmit = room * ((1.0 - uNight) * 0.09 * (1.0 - gF) + uNight * (lit * glow * inten * 1.25 + 0.012)) * (1.0 - blind) * (1.0 - reveal * 0.5);
  vec3 fEmit = mix(emit * uNight * 1.2 * (1.0 - reveal * 0.45), roomEmit + emit * blind * uNight * 0.9, useRoom) * glass * (1.0 - gF * 0.75);
  fEmit += gRefl * glass * (1.0 - reveal * 0.25);
  fEmit += col * 0.012 * uNight;
  if ((sti == 0 || sti == 1 || sti == 10) && seed > 0.3) fEmit += vec3(1.0, 0.72, 0.42) * exp(-hy * 0.42) * 0.14 * uNight * (1.0 - glass) * (0.6 + 0.4 * col.r);
  float fBump = (bump * (1.0 - stoneM) + (tS.a - 1.0) * 0.004 * stoneM) * (1.0 - win) * (1.0 - far) - win * 0.035 * (1.0 - far);
  fBump += ivy * (0.012 + 0.02 * leafy) * (1.0 - far);
`;

// ---------------------------------------------------------------- geometry helpers
function addWallRing(B, ring, y0, y1, o, uStart = 0) {
  // ring oriented so (dz,-dx) is the outward (visible) side
  const n = ring.length / 2;
  if (n < 2) return uStart;
  const len = new Array(n), turn = new Array(n);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    len[i] = Math.hypot(ring[2 * j] - ring[2 * i], ring[2 * j + 1] - ring[2 * i + 1]);
  }
  for (let i = 0; i < n; i++) {
    const p = (i - 1 + n) % n, j = (i + 1) % n;
    const ax = ring[2 * i] - ring[2 * p], az = ring[2 * i + 1] - ring[2 * p + 1];
    const bx = ring[2 * j] - ring[2 * i], bz = ring[2 * j + 1] - ring[2 * i + 1];
    const c = (ax * bx + az * bz) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1);
    turn[i] = c < 0.82; // corner if turning more than ~35°
  }
  let start = turn.indexOf(true);
  const closedRun = start < 0;
  if (start < 0) start = 0;
  // per-vertex bay coordinate along runs
  const bayAt = new Float32Array(n + 1);
  const bayEnd = new Float32Array(n); // bay coordinate at end of edge i (handles run wrap)
  let off = 0;
  let k = 0;
  while (k < n) {
    // collect run from vertex (start+k)
    const runEdges = [];
    let L = 0;
    do {
      const e = (start + k) % n;
      runEdges.push(e); L += len[e]; k++;
    } while (k < n && !turn[(start + k) % n]);
    const nb = o.bayW > 0 && L >= 2.2 ? Math.max(1, Math.round(L / o.bayW)) : 0;
    let s = 0;
    for (const e of runEdges) {
      bayAt[e] = nb ? off + (nb * s) / L : -1;
      s += len[e];
      bayEnd[e] = nb ? off + (nb * s) / L : -1;
    }
    off += nb;
  }
  void closedRun;
  let u = uStart;
  const col = o.tint;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = ring[2 * i], az = ring[2 * i + 1], bx = ring[2 * j], bz = ring[2 * j + 1];
    const L = len[i];
    if (L < 0.01) continue;
    const nx = (bz - az) / L, nz = -(bx - ax) / L;
    const ba = bayAt[i], bb = bayEnd[i];
    const fa0 = [ba, y0 - o.base, o.H, o.sw], fb0 = [bb, y0 - o.base, o.H, o.sw];
    const fa1 = [ba, y1 - o.base, o.H, o.sw], fb1 = [bb, y1 - o.base, o.H, o.sw];
    const i0 = B.vert(ax, y0, az, nx, 0, nz, u, y0, col, { aFac: fa0 });
    const i1 = B.vert(bx, y0, bz, nx, 0, nz, u + L, y0, col, { aFac: fb0 });
    const i2 = B.vert(bx, y1, bz, nx, 0, nz, u + L, y1, col, { aFac: fb1 });
    const i3 = B.vert(ax, y1, az, nx, 0, nz, u, y1, col, { aFac: fa1 });
    B.tri(i0, i3, i2); B.tri(i0, i2, i1);
    u += L;
  }
  return u;
}

// Horizontal polygon (with holes). up=true -> normal +y.
function addFlat(B, ring, holes, y, up, col, ex, uvScale = 1) {
  const { pts, tris } = triangulate(ring, holes);
  if (!tris.length) return;
  const base = B.n;
  const ny = up ? 1 : -1;
  for (const p of pts) { const uv = typeof uvScale === 'function' ? uvScale(p.x, p.y) : [p.x * uvScale, p.y * uvScale]; B.vert(p.x, y, p.y, 0, ny, 0, uv[0], uv[1], col, ex); }
  for (const t of tris) {
    const a = pts[t[0]], b = pts[t[1]], c = pts[t[2]];
    const cy = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y);
    if ((cy > 0) === up) B.tri(base + t[0], base + t[1], base + t[2]);
    else B.tri(base + t[0], base + t[2], base + t[1]);
  }
}

// Horizontal strip between two rings with equal vertex counts.
// rooftop air handler in unit space (scaled per instance to w x h x d): curb, casing, lid, louvres, door seam, fans
function airHandlerGeo() {
  const parts = [];
  const add = (g, k) => {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[3 * i] = k; a[3 * i + 1] = k; a[3 * i + 2] = k * 1.02; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts.push(g);
  };
  const bx = (w, h, d, x, y, z, k) => add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), k);
  bx(1.06, 0.07, 1.06, 0, 0.035, 0, 0.42);                  // curb
  bx(1, 0.84, 1, 0, 0.49, 0, 1);                            // casing
  bx(1.04, 0.05, 1.04, 0, 0.935, 0, 0.78);                  // lid
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) bx(0.4, 0.045, 0.02, -0.22, 0.24 + i * 0.12, s * 0.505, 0.45); // louvres
  for (const s of [-1, 1]) { bx(0.012, 0.66, 0.016, 0.12, 0.49, s * 0.505, 0.5); bx(0.05, 0.1, 0.022, 0.17, 0.52, s * 0.505, 0.28); }
  bx(0.02, 0.5, 0.7, 0.505, 0.47, 0, 0.62);                 // service panel
  for (const x of [-0.24, 0.24]) {                          // fan shrouds with guards
    add(new THREE.CylinderGeometry(0.19, 0.2, 0.09, 12).translate(x, 1.0, 0), 0.6);
    add(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 12).translate(x, 1.05, 0), 0.16);
    bx(0.32, 0.012, 0.022, x, 1.062, 0, 0.7); bx(0.022, 0.012, 0.32, x, 1.062, 0, 0.7);
  }
  return mergeGeometries(parts);
}

function addStrip(B, r0, r1, y, up, col, ex) {
  const n = r0.length / 2;
  const ny = up ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = B.vert(r0[2 * i], y, r0[2 * i + 1], 0, ny, 0, r0[2 * i], r0[2 * i + 1], col, ex);
    const b = B.vert(r0[2 * j], y, r0[2 * j + 1], 0, ny, 0, r0[2 * j], r0[2 * j + 1], col, ex);
    const c = B.vert(r1[2 * j], y, r1[2 * j + 1], 0, ny, 0, r1[2 * j], r1[2 * j + 1], col, ex);
    const d = B.vert(r1[2 * i], y, r1[2 * i + 1], 0, ny, 0, r1[2 * i], r1[2 * i + 1], col, ex);
    const ax = r0[2 * i], az = r0[2 * i + 1];
    const cyv = (r0[2 * j + 1] - az) * (r1[2 * j] - ax) - (r0[2 * j] - ax) * (r1[2 * j + 1] - az);
    if ((cyv > 0) === up) { B.tri(a, b, c); B.tri(a, c, d); } else { B.tri(a, c, b); B.tri(a, d, c); }
  }
}

// sloped band between an outer ring at y0 and an inner (inset) ring at y1 (same vertex count), roof material
function addSlope(B, r0, r1, y0, y1, col) {
  const n = r0.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const P = [[r0[2 * i], y0, r0[2 * i + 1]], [r0[2 * j], y0, r0[2 * j + 1]], [r1[2 * j], y1, r1[2 * j + 1]], [r1[2 * i], y1, r1[2 * i + 1]]];
    const ex = P[1][0] - P[0][0], ez = P[1][2] - P[0][2];
    const L = Math.hypot(ex, ez);
    if (L < 0.05) continue;
    const tx = ex / L, tz = ez / L;
    const ux = P[3][0] - P[0][0], uy = P[3][1] - P[0][1], uz = P[3][2] - P[0][2];
    let nx = tz * uy - 0 * uz, ny = 0 * ux - (tx * uz - tz * ux) * -1, nz = 0;
    // n = t x u  (t = edge dir, u = up-slope)
    nx = 0 * uz - tz * uy; ny = tz * ux - tx * uz; nz = tx * uy - 0 * ux;
    let flip = false;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; flip = true; }
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const sl = Math.hypot(ux, uy, uz);
    const UV = [[0, 0], [L, 0], [L, sl], [0, sl]];
    const o = B.n;
    for (let k = 0; k < 4; k++) B.vert(P[k][0], P[k][1], P[k][2], nx, ny, nz, UV[k][0], UV[k][1], col, { aRT: [3] });
    if (!flip) { B.tri(o, o + 1, o + 2); B.tri(o, o + 2, o + 3); } else { B.tri(o, o + 2, o + 1); B.tri(o, o + 3, o + 2); }
  }
}

function convexHull(p) {
  const pts = [];
  for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = pts.length - 1; i >= 0; i--) { const q = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up).flat();
}

// Minimum-area oriented bounding rectangle -> {ux,uz, o:[x,z], u0,u1,v0,v1} with u along the long side
function obb(p) {
  const h = convexHull(p);
  let best = null;
  const n = h.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    let ux = h[2 * j] - h[2 * i], uz = h[2 * j + 1] - h[2 * i + 1];
    const l = Math.hypot(ux, uz);
    if (l < 1e-6) continue;
    ux /= l; uz /= l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < p.length; k += 2) {
      const u = p[k] * ux + p[k + 1] * uz, v = -p[k] * uz + p[k + 1] * ux;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const a = (u1 - u0) * (v1 - v0);
    if (!best || a < best.a) best = { a, ux, uz, u0, u1, v0, v1 };
  }
  if (!best) return null;
  if (best.v1 - best.v0 > best.u1 - best.u0) {
    // swap axes: new u = old v direction
    const { ux, uz, u0, u1, v0, v1 } = best;
    best = { a: best.a, ux: -uz, uz: ux, u0: v0, u1: v1, v0: -u1, v1: -u0 };
  }
  return best;
}

// ---------------------------------------------------------------- style selection
function pickStyle(b, seed, area, r) {
  const k = b.k, n = b.n || '';
  if (k === 'parking' || /Garage|Parking/.test(n)) return S.PARKING;
  if (k === 'greenhouse' || /Greenhouse/i.test(n)) return S.GREEN;
  if (k === 'industrial') return S.INDUS;
  if (k === 'stadium') return S.CONC;
  // researched exterior material (data/building_facts.json via tools/apply_facts.mjs); keep in sync with family()
  if (b.st) {
    const res = k === 'dorm' || k === 'apt';
    switch (b.st) {
      case 'limestone': case 'concrete': return S.STONE;
      case 'glass-metal': return S.MODERN;
      case 'siding': return S.SIDING;
      case 'metal': return S.INDUS;
      default: return res ? S.RESBRICK : S.BRICK; // red / buff brick, brick+limestone, brick+glass (brick-dominant)
    }
  }
  if (k === 'house') return b.m === 'brick' || seed < 0.28 ? S.BRICKHOUSE : S.SIDING;
  if (k === 'garage' || k === 'shed') return seed < 0.2 ? S.BRICKHOUSE : S.SIDING;
  if (k === 'apt') return b.m === 'brick' ? S.RESBRICK : seed < 0.55 ? S.RESBRICK : seed < 0.8 ? S.SIDING : S.MODERN;
  if (k === 'dorm') return seed < 0.6 ? S.BRICK : S.RESBRICK;
  if (k === 'retail') return S.RETAIL;
  if (k === 'church') return seed < 0.6 ? S.BRICK : S.STONE;
  if (b.c) return S.MODERN;
  if (b.m === 'brick') return S.BRICK;
  if (STONE_RE.test(n)) return S.STONE;
  if (MODERN_RE.test(n)) return S.MODERN;
  if (b.h < 5 && area < 120) return S.CONC;
  const x = r();
  if (x < 0.66) return S.BRICK;
  if (x < 0.78) return S.STONE;
  if (x < 0.9) return S.MODERN;
  if (x < 0.96) return S.RESBRICK;
  return S.INDUS;
}

function wallTint(style, b, r) {
  if (b.c && style === S.MODERN) return lin(b.c, 0.06, r);
  if (b.st === 'buff-brick' && style !== S.MODERN) return lin(BUFF[Math.floor(r() * BUFF.length)], 0.06, r);
  if (b.st === 'concrete') return lin('#d9d4ca', 0.04, r);
  switch (style) {
    case S.BRICK: case S.RESBRICK: case S.RETAIL: case S.BRICKHOUSE: return lin(BRICKS[Math.floor(r() * BRICKS.length)], 0.1, r);
    case S.STONE: return lin('#ffffff', 0.06, r);
    case S.MODERN: return lin(['#8a8f94', '#5d636a', '#b8b4aa', '#9a9a96', '#c9c3b4', '#6f6a64'][Math.floor(r() * 6)], 0.05, r);
    case S.SIDING: return lin(SIDING[Math.floor(r() * SIDING.length)], 0.05, r);
    case S.PARKING: return lin('#c9c5bc', 0.05, r);
    case S.GREEN: return lin('#d8d8d0', 0, r);
    case S.INDUS: return lin(['#b9b6ae', '#a8aeb2', '#cfc9bb'][Math.floor(r() * 3)], 0.04, r);
    case S.CONC: return lin('#c2beb5', 0.06, r);
    default: return [1, 1, 1];
  }
}

// ---------------------------------------------------------------- main
export async function buildBuildings(ctx, tex, parent, lod) {
  const { data } = ctx;
  const detail = ctx.quality.detail || 'high';
  const mats = makeMaterials(ctx, tex);
  const wallBatches = new ChunkedBatches(CHUNK, { aFac: 4 });
  const roofBatches = new ChunkedBatches(CHUNK, { aRT: 1 });
  const hvac = []; // [x, z, y, w, d, h, rot, r, g, b]
  const roofProps = []; // [type, x, z, y, rot, scale]
  const footprints = []; // for vegetation/props exclusion
  const decks = []; // parking garage top decks: life.js parks cars on them
  const list = data.buildings;
  const TRIM_TINT = [1, 1, 1];

  for (let bi = 0; bi < list.length; bi++) {
    const b = list[bi];
    if (bi % 150 === 0) { ctx.progress(bi / list.length, 'Raising buildings'); await yieldFrame(); }
    let ring = cleanRing(b.p);
    if (ring.length < 6) continue;
    ring = ccw(ring);
    const holes = (b.holes || []).map((h) => cw(cleanRing(h))).filter((h) => h.length >= 6);
    const area = Math.abs(signedArea(ring));
    const [cx, cz] = centroid(ring);
    footprints.push({ p: ring, holes, bb: bbox(ring), h: b.h, lm: !!b.lm, k: b.k, mh: b.mh || 0, area, named: !!b.n, n: b.n || null });
    if (b.lm) continue;

    const base = b.mh || 0;
    let top = b.h || 6;
    if (top - base < 0.6) top = base + 0.6;
    const seed = hash2(cx, cz);
    const r = rng(seed);

    // colliders
    if (holes.length) {
      const { pts, tris } = triangulate(ring, holes);
      for (const t of tris) ctx.collide.addPolygon([pts[t[0]].x, pts[t[0]].y, pts[t[1]].x, pts[t[1]].y, pts[t[2]].x, pts[t[2]].y], base, top);
    } else ctx.collide.addPolygon(ring, base, top);

    const WB = wallBatches.get('wall', cx, cz);
    const RB = roofBatches.get('roof', cx, cz);

    // ---- canopies (walk-under roofs)
    if (b.k === 'roof') {
      const sw = encSW(S.CONC, seed);
      const o = { base, H: top - base, sw, tint: lin('#bdb9b0', 0.05, r), bayW: 0 };
      addWallRing(WB, ring, base, top, o);
      addFlat(RB, ring, null, top, true, lin('#9d9b96'), { aRT: [2] });
      addFlat(RB, ring, null, base, false, lin('#b8b5ae'), { aRT: [2] });
      if (base > 0.5) {
        // posts at vertices (sparse)
        const n = ring.length / 2;
        const step = Math.max(1, Math.round(n / 10));
        const inner = offsetRing(ring, -0.4);
        for (let i = 0; i < n; i += step) {
          const px = inner[2 * i], pz = inner[2 * i + 1], s2 = 0.16;
          const sq = [px - s2, pz - s2, px + s2, pz - s2, px + s2, pz + s2, px - s2, pz + s2];
          addWallRing(WB, sq, 0, base, { base: 0, H: base, sw: encSW(S.METAL, 0.5), tint: lin('#3a3c3e'), bayW: 0 });
          ctx.collide.addCircle(px, pz, 0.2, 0, base);
        }
      }
      continue;
    }

    let style = pickStyle(b, seed, area, r);
    const tint = wallTint(style, b, r);
    const sw = encSW(style, seed);
    const bayW = BAYW[style] || 0;

    // ---- pitched roof?
    const kindPitched = b.k === 'house' || b.k === 'garage' || b.k === 'shed' || b.k === 'church' || (b.k === 'apt' && area < 700 && top < 17);
    let pitched = null;
    if (kindPitched && !holes.length && ring.length <= 40 && top - base > 3.2) {
      const hull = convexHull(ring);
      const ha = Math.abs(signedArea(hull));
      if (ha / area < 1.12) pitched = obb(ring);
    }

    if (pitched) {
      const ob = pitched;
      const hw = (ob.v1 - ob.v0) / 2;
      const vc = (ob.v0 + ob.v1) / 2;
      const slope = 0.55 + r() * 0.3;
      let roofH = Math.min(hw * slope, (top - base) * 0.5, 6);
      if (top - roofH - base < 2.4) roofH = Math.max(0.8, top - base - 2.4);
      const eave = top - roofH;
      const s = roofH / Math.max(hw, 0.5);
      const gabled = r() < 0.55 || b.k === 'church';
      let r0 = ob.u0, r1 = ob.u1;
      if (!gabled) { r0 = ob.u0 + hw; r1 = ob.u1 - hw; if (r1 < r0) r0 = r1 = (ob.u0 + ob.u1) / 2; }
      const ux = ob.ux, uz = ob.uz, vx = -uz, vz = ux; // v axis such that p = u*U + v*V
      const ridgeAt = (s_) => [ux * s_ + vx * vc, uz * s_ + vz * vc];
      addWallRing(WB, ring, base, eave, { base, H: eave - base + 0.4, sw, tint, bayW });
      const roofCol = lin(SHINGLE[Math.floor(r() * SHINGLE.length)], 0.12, r);
      const ov = 0.45;
      const outer = offsetRing(ring, ov, 1.6);
      const n = ring.length / 2;
      const proj = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = ring[2 * i] * ux + ring[2 * i + 1] * uz;
        proj[i] = Math.min(r1, Math.max(r0, t));
      }
      const yE = eave - ov * s;
      const k2 = Math.sqrt(1 + 1 / (s * s));
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const si = proj[i], sj = proj[j];
        const Ri = ridgeAt(si), Rj = ridgeAt(sj);
        // gable wall triangle if this edge is (nearly) perpendicular to the ridge at an end
        const ex = ring[2 * j] - ring[2 * i], ez = ring[2 * j + 1] - ring[2 * i + 1];
        const el = Math.hypot(ex, ez) || 1;
        const along = Math.abs((ex * ux + ez * uz) / el);
        const sameEnd = Math.abs(si - sj) < 0.05;
        if (gabled && sameEnd && along < 0.5 && (Math.abs(si - r0) < 0.05 || Math.abs(si - r1) < 0.05)) {
          // vertical gable: triangle (Pi, Pj, R) in wall material
          const nx = ez / el, nz = -ex / el;
          const R = ridgeAt(si);
          const fa = [-1, eave - base, top - base + 2, sw];
          const ft = [-1, top - base, top - base + 2, sw];
          const a = WB.vert(ring[2 * i], eave, ring[2 * i + 1], nx, 0, nz, 0, eave, tint, { aFac: fa });
          const bq = WB.vert(ring[2 * j], eave, ring[2 * j + 1], nx, 0, nz, el, eave, tint, { aFac: fa });
          const c = WB.vert(R[0], top, R[1], nx, 0, nz, el / 2, top, tint, { aFac: ft });
          // winding: want normal (nx,0,nz)
          WB.tri(a, c, bq);
          continue;
        }
        // roof face on the overhang ring
        const P = [outer[2 * i], yE, outer[2 * i + 1]], Q = [outer[2 * j], yE, outer[2 * j + 1]];
        let Ra = [Ri[0], top, Ri[1]], Rb = [Rj[0], top, Rj[1]];
        if (gabled) {
          const ext = (s_) => (Math.abs(s_ - r0) < 0.05 ? -ov : Math.abs(s_ - r1) < 0.05 ? ov : 0);
          Ra = [Ri[0] + ux * ext(si), top, Ri[1] + uz * ext(si)];
          Rb = [Rj[0] + ux * ext(sj), top, Rj[1] + uz * ext(sj)];
        }
        const eux = (Q[0] - P[0]) / el, euz = (Q[2] - P[2]) / el;
        const tri = (A, Bv, C) => {
          const e1x = Bv[0] - A[0], e1y = Bv[1] - A[1], e1z = Bv[2] - A[2];
          const e2x = C[0] - A[0], e2y = C[1] - A[1], e2z = C[2] - A[2];
          let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
          const nl = Math.hypot(nx, ny, nz);
          if (nl < 1e-6) return;
          nx /= nl; ny /= nl; nz /= nl;
          let flip = false;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; flip = true; }
          const uvOf = (V) => [V[0] * eux + V[2] * euz, (V[1] - yE) * k2];
          const ua = uvOf(A), ub = uvOf(Bv), uc = uvOf(C);
          const ia = RB.vert(A[0], A[1], A[2], nx, ny, nz, ua[0], ua[1], roofCol, { aRT: [1] });
          const ib = RB.vert(Bv[0], Bv[1], Bv[2], nx, ny, nz, ub[0], ub[1], roofCol, { aRT: [1] });
          const ic = RB.vert(C[0], C[1], C[2], nx, ny, nz, uc[0], uc[1], roofCol, { aRT: [1] });
          if (flip) RB.tri(ia, ic, ib); else RB.tri(ia, ib, ic);
        };
        if (sameEnd && !gabled) tri(P, Q, Ra);
        else if (sameEnd && gabled) tri(P, Q, Ra);
        else { tri(P, Q, Rb); tri(P, Rb, Ra); }
      }
      // ridge cap: shallow inverted-V strip along the ridge
      if (r1 - r0 > 0.2) {
        const e0 = gabled ? r0 - ov : r0, e1 = gabled ? r1 + ov : r1;
        const A0 = ridgeAt(e0), A1 = ridgeAt(e1);
        const capC = roofCol.map((v) => v * 0.78);
        for (const sd of [1, -1]) {
          const ox = vx * 0.2 * sd, oz = vz * 0.2 * sd;
          const P = [[A0[0], top + 0.07, A0[1]], [A1[0], top + 0.07, A1[1]], [A1[0] + ox, top - 0.05, A1[1] + oz], [A0[0] + ox, top - 0.05, A0[1] + oz]];
          let nx = ox * 0.12, ny = 0.2 * 0.2, nz = oz * 0.12;
          const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          const o = RB.n;
          for (let k = 0; k < 4; k++) RB.vert(P[k][0], P[k][1], P[k][2], nx, ny, nz, k === 1 || k === 2 ? e1 - e0 : 0, k >= 2 ? 0.2 : 0, capC, { aRT: [1] });
          // winding: want normal with +y
          const ux = P[1][0] - P[0][0], uz = P[1][2] - P[0][2], wx = P[3][0] - P[0][0], wy = P[3][1] - P[0][1], wz = P[3][2] - P[0][2];
          const cy = uz * wx - ux * wz;
          if (cy > 0) { RB.tri(o, o + 1, o + 2); RB.tri(o, o + 2, o + 3); } else { RB.tri(o, o + 2, o + 1); RB.tri(o, o + 3, o + 2); }
          void wy;
        }
      }
      // fascia/soffit underside is covered by DoubleSide roof material
      continue;
    }

    // ---- flat roof buildings
    const H = top - base;
    // researched roof type wins; otherwise ~45% of older brick/stone academic buildings get the classic red tile roof
    const rf = b.rf || '';
    const tileRoof = detail !== 'low' && H > 6 && !holes.length && (rf
      ? /tile|slate|shingle|metal-gabled/.test(rf) && area > 120
      : (style === S.BRICK || style === S.STONE) && area > 250 && hash2(cz * 1.37, cx * 0.71) < 0.45);
    const parapet = !tileRoof && (style === S.BRICK || style === S.STONE || style === S.RESBRICK || style === S.RETAIL || style === S.MODERN || style === S.PARKING || style === S.INDUS) && H > 4 && area > 60;
    const roofY = parapet ? top - (style === S.PARKING ? 1.1 : style === S.MODERN ? 0.6 : 0.9) : top;
    const o = { base, H, sw, tint, bayW };
    const rings = [ring, ...holes];
    let u = 0;
    for (const rg of rings) u = addWallRing(WB, rg, base, top, o, u);
    if (base > 0.2) addFlat(RB, ring, holes, base, false, lin('#b1aea6'), { aRT: [2] });

    const isRes = style === S.SIDING || style === S.BRICKHOUSE;
    let roofCol;
    let rt = 0;
    if (style === S.PARKING) { roofCol = lin('#8f8c86'); rt = 2; }
    else if (isRes) { roofCol = lin(SHINGLE[Math.floor(r() * SHINGLE.length)], 0.1, r); rt = 0; }
    else roofCol = lin(FLATROOF[Math.floor(r() * FLATROOF.length)], 0.08, r);
    if (style === S.PARKING && parapet) {
      // stall frame along the longest wall, so rows run parallel to the building
      let cx = 0, cz = 0, ux = 1, uz = 0, best = 0;
      for (let i = 0; i < ring.length; i += 2) { cx += ring[i]; cz += ring[i + 1]; }
      cx /= ring.length / 2; cz /= ring.length / 2;
      for (let i = 0; i < ring.length; i += 2) { const j = (i + 2) % ring.length, dx = ring[j] - ring[i], dz = ring[j + 1] - ring[i + 1], l = Math.hypot(dx, dz); if (l > best) { best = l; ux = dx / l; uz = dz / l; } }
      addFlat(RB, ring, holes, roofY, true, lin('#77746e'), { aRT: [4] }, (x, z) => [(x - cx) * ux + (z - cz) * uz, -(x - cx) * uz + (z - cz) * ux + 2]);
      decks.push({ ring, holes, y: roofY, cx, cz, ux, uz });
      // deck light poles down the drive aisles
      for (let v = -5; v <= 5; v++) for (let u = -5; u <= 5; u++) {
        const du = u * 22, dv = v * 18 + 9 - 2;
        const px = cx + ux * du - uz * dv, pz = cz + uz * du + ux * dv;
        if (pointInPoly(px, pz, ring, holes) && pointInPoly(px + 3, pz, ring, holes) && pointInPoly(px - 3, pz, ring, holes) && pointInPoly(px, pz + 3, ring, holes) && pointInPoly(px, pz - 3, ring, holes)) roofProps.push(9, px, pz, roofY, Math.atan2(uz, ux), 1);
      }
    } else if (!tileRoof) addFlat(RB, ring, holes, roofY, true, roofCol, { aRT: [rt] });

    // ---- red clay-tile hipped roof (Hovde-era Purdue academic buildings): limestone cornice, then a sloped
    // tile band from the eave ring up to an inset ring, flat (hidden) top inside.
    if (tileRoof) {
      const ob = obb(ring);
      // inset from the narrowest wing (area / perimeter ~ half the wing width for long or L-shaped plans), so the
      // hips nearly meet in a ridge like the real ~35 deg clay-tile and slate roofs without the inset ring inverting
      let per = 0; for (let i = 0; i < ring.length; i += 2) { const j = (i + 2) % ring.length; per += Math.hypot(ring[j] - ring[i], ring[j + 1] - ring[i + 1]); }
      const hw = Math.min(ob ? (ob.v1 - ob.v0) / 2 : 6, per > 0 ? (area * 2) / per : 6);
      const d = Math.max(2, Math.min(7, hw * 0.86));
      const rise = d * (/slate/.test(rf) ? 0.78 : 0.68);
      const to = { base, H, sw: encSW(S.TRIM, seed), tint: TRIM_TINT, bayW: 0 };
      const pal = /slate/.test(rf) ? SLATE : /shingle/.test(rf) ? SHINGLE : /metal/.test(rf) ? ['#6d7379'] : TILES;
      const tc = lin(pal[Math.floor(r() * pal.length)], 0.08, r);
      const y0 = top + 0.1, y1 = y0 + rise;
      const inners = [];
      for (const rg of rings) {
        const out = offsetRing(rg, 0.55, 2);
        const yb = top - 0.45;
        addWallRing(WB, out, yb, y0, to);
        addStrip(WB, rg, out, yb, false, TRIM_TINT, { aFac: [-1, yb - base, H, to.sw] });
        const inner = offsetRing(rg, -d, 1.6);
        addSlope(RB, out, inner, y0, y1, tc);
        inners.push(inner);
      }
      addFlat(RB, inners[0], inners.slice(1), y1, true, tc, { aRT: [3] });
    }

    if (parapet) {
      const corn = style === S.BRICK || style === S.STONE || style === S.RESBRICK || style === S.RETAIL;
      const trimStyle = style === S.MODERN ? S.METAL : style === S.PARKING || style === S.INDUS ? S.CONC : S.TRIM;
      const trimTint = style === S.MODERN ? lin('#55585c') : style === S.PARKING || style === S.INDUS ? tint : TRIM_TINT;
      const to = { base, H, sw: encSW(trimStyle, seed), tint: trimTint, bayW: 0 };
      for (const rg of rings) {
        const inner = offsetRing(rg, -0.3, 2);
        // inner parapet face (visible from the roof): reversed inner ring
        const innerRev = [];
        for (let i = inner.length / 2 - 1; i >= 0; i--) innerRev.push(inner[2 * i], inner[2 * i + 1]);
        const capY = corn && detail !== 'low' ? top + 0.12 : top + 0.05;
        addWallRing(WB, innerRev, roofY, capY, to);
        if (corn && detail !== 'low') {
          const out = offsetRing(rg, 0.28, 2);
          const yb = top - 0.5;
          addWallRing(WB, out, yb, top + 0.12, to);
          addStrip(WB, rg, out, yb, false, trimTint, { aFac: [-1, yb - base, H, to.sw] });
          addStrip(WB, out, inner, top + 0.12, true, trimTint, { aFac: [-1, top - base, H, to.sw] });
        } else {
          // metal coping: slight overhang + cap
          const cop = { base, H, sw: encSW(S.METAL, seed), tint: lin(style === S.MODERN ? '#4c4f53' : '#7d8082'), bayW: 0 };
          const out = offsetRing(rg, 0.06, 2);
          addWallRing(WB, out, top - 0.16, top + 0.05, cop);
          addStrip(WB, rg, out, top - 0.16, false, cop.tint, { aFac: [-1, top - 0.16 - base, H, cop.sw] });
          addStrip(WB, out, inner, top + 0.05, true, cop.tint, { aFac: [-1, top - base, H, cop.sw] });
        }
      }
    }

    // ---- rooftop clutter
    if (detail !== 'low' && !tileRoof && !isRes && style !== S.PARKING && style !== S.GREEN && area > 250 && H > 5) {
      const [x0, z0, x1, z1] = bbox(ring);
      // main axis from obb
      const ob = obb(ring);
      const rot = ob ? Math.atan2(ob.uz, ob.ux) : 0;
      const count = Math.min(detail === 'high' ? 16 : 5, 1 + Math.floor(area / 280));
      let placed = 0;
      for (let t = 0; t < count * 6 && placed < count; t++) {
        const px = x0 + r() * (x1 - x0), pz = z0 + r() * (z1 - z0);
        const big = placed === 0 && area > 1500 && r() < 0.6;
        const w = big ? 6 + r() * 8 : 1.4 + r() * 3.2, d = big ? 5 + r() * 6 : 1.2 + r() * 2.4, hh = big ? 2.6 + r() * 1.2 : 0.9 + r() * 1.4;
        const rr = Math.hypot(w, d) / 2 + 0.6;
        if (!pointInPoly(px, pz, ring, holes)) continue;
        let ok = true;
        for (let a = 0; a < 6 && ok; a++) {
          const an = (a / 6) * Math.PI * 2;
          if (!pointInPoly(px + Math.cos(an) * rr, pz + Math.sin(an) * rr, ring, holes)) ok = false;
        }
        if (!ok) continue;
        const g = big ? 0.62 + r() * 0.1 : 0.6 + r() * 0.25;
        const c = big ? lin(['#b9b2a2', '#a8a59e', '#8f9296'][Math.floor(r() * 3)]) : [g, g, g * 1.02];
        hvac.push(px, pz, roofY, w, d, hh, rot + (r() < 0.2 ? Math.PI / 2 : 0), c[0], c[1], c[2]);
        placed++;
      }
      // vents, exhaust stacks, skylights, antennas scaled to roof area
      const spot = (rad) => {
        for (let t = 0; t < 8; t++) {
          const px = x0 + r() * (x1 - x0), pz = z0 + r() * (z1 - z0);
          if (!pointInPoly(px, pz, ring, holes)) continue;
          let ok = true;
          for (let a = 0; a < 4 && ok; a++) { const an = (a / 4) * Math.PI * 2 + 0.4; if (!pointInPoly(px + Math.cos(an) * rad, pz + Math.sin(an) * rad, ring, holes)) ok = false; }
          if (ok) return [px, pz];
        }
        return null;
      };
      const nV = Math.min(detail === 'high' ? 18 : 5, Math.floor(area / 110));
      for (let k = 0; k < nV; k++) { const p2 = spot(1.2); if (p2) roofProps.push(0, p2[0], p2[1], roofY, r() * 6.28, 0.8 + r() * 0.5); }
      if (area > 700) for (let k = 0; k < 1 + Math.floor(r() * 3); k++) { const p2 = spot(1.5); if (p2) roofProps.push(1, p2[0], p2[1], roofY, 0, 0.8 + r() * 0.8); }
      if (area > 1200 && r() < 0.6) {
        const p2 = spot(5);
        if (p2) { const nS = 2 + Math.floor(r() * 4); for (let k = 0; k < nS; k++) roofProps.push(2, p2[0] + Math.cos(rot) * (k - nS / 2) * 2.4, p2[1] + Math.sin(rot) * (k - nS / 2) * 2.4, roofY, rot, 1); }
      }
      if (area > 2200 && r() < 0.25) { const p2 = spot(2); if (p2) roofProps.push(3, p2[0], p2[1], roofY, r() * 6.28, 0.8 + r() * 0.6); }
      // duct and pipe runs follow the building's main axis; big roofs get a stair/elevator head and cooling towers
      const axis = () => rot + (r() < 0.3 ? Math.PI / 2 : 0);
      if (area > 450) for (let k = 0, n = Math.min(detail === 'high' ? 7 : 2, Math.floor(area / 650) + 1); k < n; k++) { const p2 = spot(3.4); if (p2) roofProps.push(4, p2[0], p2[1], roofY, axis(), 0.8 + r() * 0.3); }
      if (area > 450) for (let k = 0, n = Math.min(detail === 'high' ? 5 : 2, Math.floor(area / 800) + 1); k < n; k++) { const p2 = spot(3.6); if (p2) roofProps.push(5, p2[0], p2[1], roofY, axis(), 1); }
      if (area > 900) { const p2 = spot(3); if (p2) roofProps.push(6, p2[0], p2[1], roofY, rot, 0.9 + r() * 0.25); }
      if (area > 800) for (let k = 0, n = Math.min(detail === 'high' ? 3 : 1, Math.floor(area / 1600) + 1); k < n; k++) { const p2 = spot(3.2); if (p2) roofProps.push(8, p2[0], p2[1], roofY, axis(), 1); }
      if (area > 2400) for (let k = 0, n = 1 + Math.floor(r() * 2); k < n; k++) { const p2 = spot(3); if (p2) roofProps.push(7, p2[0], p2[1], roofY, rot, 1); }
    }
  }

  ctx.progress(0.95, 'Merging building meshes');
  await yieldFrame();
  const meshes = wallBatches.build(parent, { wall: mats.wall }, { cast: true, receive: true }, lod).concat(roofBatches.build(parent, { roof: mats.roof }, { cast: true, receive: true }, lod));

  // HVAC instanced boxes
  const nH = hvac.length / 10;
  if (nH) {
    const g = airHandlerGeo();
    const im = new THREE.InstancedMesh(g, mats.hvac, nH);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), yA = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    for (let i = 0; i < nH; i++) {
      const o = i * 10;
      p.set(hvac[o], hvac[o + 2], hvac[o + 1]);
      q.setFromAxisAngle(yA, -hvac[o + 6]);
      sc.set(hvac[o + 3], hvac[o + 5], hvac[o + 4]);
      m.compose(p, q, sc);
      im.setMatrixAt(i, m);
      im.setColorAt(i, c.setRGB(hvac[o + 7], hvac[o + 8], hvac[o + 9]));
    }
    im.castShadow = true; im.receiveShadow = true;
    cullStatic(im, 1400, parent);
  }

  // ---- rooftop props (distance culled: vents, exhaust stacks, skylights, antennas)
  const propSets = [];
  if (roofProps.length) {
    const col = (g, c) => { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[3 * i] = c[0]; a[3 * i + 1] = c[1]; a[3 * i + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const cyl = (r0, r1, h, sg, y, c) => { const g = new THREE.CylinderGeometry(r1, r0, h, sg); g.translate(0, y + h / 2, 0); return col(g, c); };
    const bx = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return col(g, c); };
    const G = lin('#9a9c9e'), DK = lin('#3d3f42'), GL = lin('#2b3a48');
    const vent = mergeGeometries([cyl(0.16, 0.16, 0.45, 8, 0, G), cyl(0.3, 0.06, 0.2, 8, 0.45, G)]);
    const stack = mergeGeometries([cyl(0.24, 0.2, 2.6, 8, 0, DK), cyl(0.28, 0.28, 0.12, 8, 2.6, lin('#2a2b2d'))]);
    const sky = mergeGeometries([bx(1.7, 0.3, 1.3, 0, 0.15, 0, lin('#b7b8b4')), (() => { const g = new THREE.CylinderGeometry(0.62, 0.62, 1.5, 4, 1); g.rotateY(Math.PI / 4); g.scale(1, 0.25, 0.72); g.rotateZ(Math.PI / 2); g.translate(0, 0.42, 0); return col(g, GL); })()]);
    const ant = mergeGeometries([bx(0.06, 4.2, 0.06, 0, 2.1, 0, DK), bx(0.9, 0.04, 0.04, 0, 3.6, 0, DK), bx(0.6, 0.04, 0.04, 0, 3.1, 0, DK), cyl(0.12, 0.12, 0.25, 6, 0, DK)]);
    const merge = (list) => mergeGeometries(list);
    // ductwork on sleepers, with flanges and an elbow dropping into the roof
    const DU = lin('#b4b8ba'), FL = lin('#80858a'), duct = [bx(5.2, 0.55, 0.7, 0, 0.62, 0, DU), bx(0.55, 0.9, 0.7, 2.6, 0.45, 0, DU)];
    for (let i = -2; i <= 2; i++) duct.push(bx(0.07, 0.64, 0.79, i * 1.15, 0.62, 0, FL), bx(0.16, 0.34, 0.9, i * 1.15 + 0.4, 0.17, 0, DK));
    // stair / elevator head: brick walls, limestone coping, door, louvre and a lamp
    const BR = lin('#9a6a50'), ST = lin('#c9bfa8');
    const head = [bx(4.2, 2.8, 3.2, 0, 1.4, 0, BR), bx(4.45, 0.22, 3.45, 0, 2.9, 0, ST), bx(1.0, 2.1, 0.08, -0.9, 1.05, 1.62, DK), bx(1.16, 0.12, 0.14, -0.9, 2.18, 1.63, ST), bx(0.14, 0.14, 0.1, -0.2, 1.85, 1.65, lin('#f2e2b0'))];
    for (let i = 0; i < 6; i++) head.push(bx(1.2, 0.07, 0.07, 0.95, 1.1 + i * 0.16, 1.62, FL));
    // pipe run on blocks, with a walkway pad beside it
    const PI_ = lin('#8d9296'), PAD = lin('#55575a'), pipes = [bx(6.6, 0.14, 0.14, 0, 0.34, -0.14, PI_), bx(6.6, 0.11, 0.11, 0, 0.32, 0.16, lin('#a8742f'))];
    for (let i = -3; i <= 3; i++) pipes.push(bx(0.2, 0.26, 0.62, i * 1.05, 0.13, 0, DK));
    for (let i = -3; i <= 3; i++) pipes.push(bx(0.92, 0.04, 0.7, i * 1.0, 0.025, 0.95, PAD));
    // condenser bank behind a low rail
    const COND = lin('#c4c6c3'), bank = [];
    for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 1.25; bank.push(bx(1.1, 0.9, 1.1, x, 0.6, 0, COND), bx(1.14, 0.08, 1.14, x, 0.19, 0, DK), cyl(0.4, 0.4, 0.07, 10, 1.05, DK).translate(x, 0, 0), cyl(0.09, 0.09, 0.09, 6, 1.1, FL).translate(x, 0, 0)); }
    bank.push(bx(5.3, 0.06, 0.06, 0, 1.15, 0.85, FL), bx(5.3, 0.06, 0.06, 0, 1.15, -0.85, FL));
    for (const x of [-2.62, 0, 2.62]) for (const z of [-0.85, 0.85]) bank.push(bx(0.06, 1.15, 0.06, x, 0.575, z, FL));
    // cooling tower: basin, slatted casing and fan stack
    const CT = lin('#aeb3b5'), tower = [bx(2.6, 0.3, 2.6, 0, 0.15, 0, DK), bx(2.4, 1.9, 2.4, 0, 1.25, 0, CT), cyl(0.95, 0.85, 0.7, 14, 2.2, CT), cyl(0.8, 0.8, 0.05, 14, 2.88, DK)];
    for (let i = 0; i < 5; i++) for (const z of [-1.22, 1.22]) tower.push(bx(2.3, 0.08, 0.06, 0, 0.55 + i * 0.22, z, FL));
    // roofProps types: 0 vent, 1 stack, 2 skylight, 3 antenna, 4 duct, 5 pipe run, 6 stair head, 7 cooling tower, 8 condenser bank
    const lamp = merge([cyl(0.09, 0.06, 4.6, 8, 0, DK), cyl(0.2, 0.2, 0.35, 8, 0, lin('#b9b6ac')), bx(1.3, 0.07, 0.07, 0, 4.6, 0, DK), bx(0.45, 0.14, 0.3, -0.7, 4.56, 0, lin('#e8e2cc')), bx(0.45, 0.14, 0.3, 0.7, 4.56, 0, lin('#e8e2cc'))]);
    const geos = [vent, stack, sky, ant, merge(duct), merge(pipes), merge(head), merge(tower), merge(bank), lamp];
    const counts = geos.map(() => 0);
    for (let i = 0; i < roofProps.length; i += 6) counts[roofProps[i]]++;
    const sets = geos.map((g, k) => { g.computeBoundingSphere(); return new InstanceSet(g, null, mats.hvac, counts[k]); });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), yA = new THREE.Vector3(0, 1, 0), wc = new THREE.Color(1, 1, 1);
    for (let i = 0; i < roofProps.length; i += 6) {
      const k = roofProps[i];
      p.set(roofProps[i + 1], roofProps[i + 3], roofProps[i + 2]); q.setFromAxisAngle(yA, -roofProps[i + 4]); sc.setScalar(roofProps[i + 5]);
      sets[k].add(m.compose(p, q, sc), wc, roofProps[i + 1], roofProps[i + 2]);
    }
    for (const st of sets) { st.finalize(parent, detail === 'high'); propSets.push(st); }
  }

  // ---- labels (all named buildings, including landmarks), merged by name
  const byName = new Map();
  for (const b of list) {
    if (!b.n) continue;
    const nm = cleanName(b.n);
    const [x0, z0, x1, z1] = bbox(b.p);
    let e = byName.get(nm);
    if (e && (Math.abs((e.x0 + e.x1) / 2 - (x0 + x1) / 2) > 400 || Math.abs((e.z0 + e.z1) / 2 - (z0 + z1) / 2) > 400)) e = null;
    if (!e) { e = { name: nm, x0, z0, x1, z1 }; byName.set(nm + (byName.has(nm) ? '#' + byName.size : ''), e); }
    else { e.x0 = Math.min(e.x0, x0); e.z0 = Math.min(e.z0, z0); e.x1 = Math.max(e.x1, x1); e.z1 = Math.max(e.z1, z1); }
  }
  for (const e of byName.values()) {
    const x = (e.x0 + e.x1) / 2, z = (e.z0 + e.z1) / 2;
    const rad = Math.hypot(e.x1 - e.x0, e.z1 - e.z0) / 2;
    ctx.labels.add({ name: e.name, x, z, r: Math.max(25, rad + 15) });
  }

  let plx = Infinity, plz = Infinity;
  const propD = detail === 'high' ? 380 : 220;
  return {
    meshes, footprints, decks, materials: mats,
    update(dt, env) {
      const pp = env.player; if (!pp) return;
      const mv = (pp.x - plx) ** 2 + (pp.z - plz) ** 2;
      if (mv < 400) return;
      plx = pp.x; plz = pp.z;
      for (const st of propSets) st.update(pp.x, pp.z, propD);
    },
  };
}
