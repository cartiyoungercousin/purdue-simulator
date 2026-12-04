// Atmosphere: global shader-chunk patches + a CPU model of the sky and sun.
//
//  * Aerial perspective: THREE.ShaderChunk fog_* are replaced so EVERY material that uses scene.fog (built-in
//    materials, onBeforeCompile-patched ones, and ShaderMaterials that include the four fog chunks) gets
//    view-direction-aware, height-dependent atmospheric scattering instead of flat FogExp2.
//    Extra parameters travel in shared uniforms (FOG_U). Their values are Float32Arrays, which
//    UniformsUtils.clone() copies BY REFERENCE, so one write here updates every material.
//  * Two-cascade sun shadows in one shadow-map atlas (no extra texture unit): the directional shadow lookup picks
//    the near cascade inside its box and blends to the far cascade toward the edge (CSC_U, see shadows.js).
//  * CPU port of the Preetham sky (three/addons Sky.js + our saturation patch), used to calibrate the
//    sky's absolute brightness against the physical sun and to colour the fog toward any view direction.
//
// Imported (and therefore applied) by sky.js before any material is compiled.
import * as THREE from 'three';

// ------------------------------------------------------------------ shared fog uniforms
const v4 = () => ({ value: new Float32Array(4) });
export const FOG_U = {
  fogP0: v4(), // rgb: inscatter term linear in cos(view, sun)        w: mode (0 = classic exp2, 1 = simple, 2 = aerial+height)
  fogP1: v4(), // rgb: inscatter term quadratic in cos(view, sun)     w: height falloff b (1/m)
  fogP2: v4(), // xyz: direction toward the sun                        w: extinction coefficient at y = 0 (1/m)
  fogP3: v4(), // rgb: per-channel extinction weights (Rayleigh tint) w: unused
  fogP4: v4(), // rgb: forward-scatter (Mie) glow around the sun       w: glow exponent
};
FOG_U.fogP3.value.set([1, 1, 1, 0]);
FOG_U.fogP4.value[3] = 16;

// Add the shared uniforms to every built-in shader that has fog, and to UniformsLib.fog (which custom
// ShaderMaterials merge). Uniform objects are cloned per material but the Float32Array values are shared.
for (const k of Object.keys(THREE.ShaderLib)) {
  const u = THREE.ShaderLib[k].uniforms;
  if (u && u.fogColor) Object.assign(u, FOG_U);
}
Object.assign(THREE.UniformsLib.fog, FOG_U);

const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogView;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vFogView = mvPosition.xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogView;
	uniform vec4 fogP0; uniform vec4 fogP1; uniform vec4 fogP2; uniform vec4 fogP3; uniform vec4 fogP4;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`;
// fogColor = in-scattered radiance perpendicular to the sun (also what other shaders read as "the horizon tone").
C.fog_fragment = `#ifdef USE_FOG
	#ifdef FOG_EXP2
	if ( fogP0.w < 0.5 ) {
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	} else {
		float fDist = length( vFogView );
		vec3 fDir = ( vec4( vFogView, 0.0 ) * viewMatrix ).xyz / max( fDist, 1e-4 );
		float fOD = fogP2.w * fDist;
		if ( fogP0.w > 1.5 ) {
			// density(y) = s0 * exp(-b*y), integrated along the view ray
			float fb = fogP1.w;
			float fk = max( fb * fDir.y * fDist, -60.0 );
			fOD *= exp( - fb * max( cameraPosition.y, 0.0 ) ) * ( abs( fk ) > 1e-3 ? ( 1.0 - exp( - fk ) ) / fk : 1.0 - 0.5 * fk );
		}
		vec3 fT = exp( - fOD * fogP3.rgb );
		float fc = dot( fDir, fogP2.xyz );
		vec3 fIn = max( fogColor + fogP0.rgb * fc + fogP1.rgb * ( fc * fc ), vec3( 0.0 ) );
		fIn += fogP4.rgb * pow( max( fc, 0.0 ), fogP4.w );
		gl_FragColor.rgb = gl_FragColor.rgb * fT + fIn * ( 1.0 - fT );
	}
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	#endif
#endif`;

// ------------------------------------------------------------------ cascaded sun shadow (atlas)
// The sun's shadow map is a 2:1 atlas (near cascade left, far cascade right, see shadows.js). Shaders get only the
// near cascade's matrix; far-cascade coords = near * puCsc0.xyz + puCsc1.xyz. puCsc0.w = 1 enables cascades.
export const CSC_U = { puCsc0: v4(), puCsc1: v4() };
for (const k of Object.keys(THREE.ShaderLib)) {
  const u = THREE.ShaderLib[k].uniforms;
  if (u && u.directionalShadowMap) Object.assign(u, CSC_U);
}
Object.assign(THREE.UniformsLib.lights, CSC_U);
const CASCADE_FN = `
	#if NUM_DIR_LIGHT_SHADOWS > 0
	uniform vec4 puCsc0; uniform vec4 puCsc1;
	float puCascadeShadow( sampler2D map, DirectionalLightShadow d, vec4 sc ) {
		vec3 p0 = sc.xyz / sc.w;
		vec2 sz = vec2( d.shadowMapSize.x * 2.0, d.shadowMapSize.y );
		vec2 e0 = abs( vec2( p0.x * 2.0, p0.y ) - 0.5 );
		float w = smoothstep( 0.41, 0.47, max( e0.x, e0.y ) );
		if ( p0.z > 1.0 || p0.z < 0.0 ) w = 1.0;
		float s = 1.0;
		if ( w < 0.999 ) s = getShadow( map, sz, d.shadowIntensity, d.shadowBias, d.shadowRadius, vec4( p0, 1.0 ) );
		if ( w > 0.001 ) {
			vec3 p1 = p0 * puCsc0.xyz + puCsc1.xyz;
			vec2 e1 = abs( vec2( ( p1.x - 0.5 ) * 2.0, p1.y ) - 0.5 );
			float m1 = max( e1.x, e1.y );
			float s1 = m1 < 0.49 ? getShadow( map, sz, d.shadowIntensity, d.shadowBias, d.shadowRadius, vec4( p1, 1.0 ) ) : 1.0;
			s = mix( s, mix( s1, 1.0, smoothstep( 0.42, 0.49, m1 ) ), w );
		}
		return s;
	}
	float puDirShadow( sampler2D map, DirectionalLightShadow d, vec4 sc ) {
		float r = 1.0;
		if ( puCsc0.w > 0.5 ) r = puCascadeShadow( map, d, sc );
		else r = getShadow( map, d.shadowMapSize, d.shadowIntensity, d.shadowBias, d.shadowRadius, sc );
		return r;
	}
	#endif
#endif`;
{
  const src = C.shadowmap_pars_fragment;
  const i = src.lastIndexOf('#endif');
  const DIR_OLD = 'getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )';
  const MASK_OLD = 'getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] )';
  if (i < 0 || !C.lights_fragment_begin.includes(DIR_OLD) || !C.shadowmask_pars_fragment.includes(MASK_OLD)) {
    console.warn('[atmosphere] three.js shadow chunks changed; cascades disabled');
  } else {
    C.shadowmap_pars_fragment = src.slice(0, i) + CASCADE_FN + src.slice(i + 6);
    C.lights_fragment_begin = C.lights_fragment_begin.replace(DIR_OLD, 'puDirShadow( directionalShadowMap[ i ], directionalLightShadow, vDirectionalShadowCoord[ i ] )');
    C.shadowmask_pars_fragment = C.shadowmask_pars_fragment.replace(MASK_OLD, 'puDirShadow( directionalShadowMap[ i ], directionalLight, vDirectionalShadowCoord[ i ] )');
  }
}

// ------------------------------------------------------------------ physical sun
// Kasten–Young relative air mass (finite at the horizon).
export function airMass(elevDeg) {
  const h = Math.max(elevDeg, -1.5);
  return 1 / (Math.sin(h * Math.PI / 180) + 0.50572 * Math.pow(h + 6.07995, -1.6364));
}
// Zenith optical depths for the R/G/B primaries (~680/550/440 nm): Rayleigh (λ^-4.05), ozone (Chappuis band),
// aerosol by Ångström (α = 1.3) scaled by beta (0.03 crisp winter air .. 0.15 humid haze).
const TAU_R = [0.042, 0.098, 0.244], TAU_O = [0.011, 0.024, 0.002], ANG = [1.65, 2.17, 2.91];
// Direct sun irradiance per channel, normalised so a zenith sun in clean air is (1,1,1).
export function sunTransmittance(elevDeg, beta, out) {
  const m = airMass(elevDeg) - 1;
  for (let c = 0; c < 3; c++) out[c] = Math.exp(-m * (TAU_R[c] + TAU_O[c] + ANG[c] * beta));
  const disc = smooth(-0.6, 0.5, elevDeg); // sun disc sinking below the horizon
  out[0] *= disc; out[1] *= disc; out[2] *= disc;
  return out;
}
// Clear-sky diffuse illuminance on a horizontal surface, as a fraction of the zenith-sun normal illuminance.
// Fitted to measured clear-sky data in photometric units (skylight has higher luminous efficacy than sunlight):
// ~0.14 at 60°, ~0.10 at 27°, ~0.05 at 6.5°, ~0.024 at sunset, then an exponential twilight tail.
export function skyDiffuseFrac(elevDeg) {
  if (elevDeg >= 0) return 0.024 + 0.13 * Math.pow(Math.sin(elevDeg * Math.PI / 180), 0.7);
  return 0.024 * Math.exp(elevDeg * 0.55);
}

// ------------------------------------------------------------------ CPU Preetham sky (matches Sky.js + patch)
const TR = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
const CUTOFF = 1.6110731556870734, STEEP = 1.5, EE = 1000;
export function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
// p = { turbidity, rayleigh, mieCoefficient, mieDirectionalG, sat }; sun = unit vector; writes linear rgb (raw units)
export function preetham(dx, dy, dz, sun, p, out) {
  const sunE = EE * Math.max(0, 1 - Math.exp(-((CUTOFF - Math.acos(Math.min(1, Math.max(-1, sun.y)))) / STEEP)));
  const zen = Math.acos(Math.max(0, dy));
  const inv = 1 / (Math.cos(zen) + 0.15 * Math.pow(93.885 - zen * 180 / Math.PI, -1.253));
  const sR = 8.4e3 * inv, sM = 1.25e3 * inv;
  const cosT = dx * sun.x + dy * sun.y + dz * sun.z;
  const rp = 0.05968310365946075 * (1 + Math.pow(cosT * 0.5 + 0.5, 2));
  const g = p.mieDirectionalG, g2 = g * g;
  const mp = 0.07957747154594767 * (1 - g2) / Math.pow(1 - 2 * g * cosT + g2, 1.5);
  const tm = 0.434 * (0.2 * p.turbidity * 10e-18) * p.mieCoefficient;
  const blend = Math.min(1, Math.max(0, Math.pow(1 - sun.y, 5)));
  let l = 0;
  for (let c = 0; c < 3; c++) {
    const bR = TR[c] * p.rayleigh, bM = tm * MIE[c];
    const fex = Math.exp(-(bR * sR + bM * sM));
    const ratio = (bR * rp + bM * mp) / (bR + bM);
    let lin = Math.pow(sunE * ratio * (1 - fex), 1.5);
    lin *= 1 + (Math.sqrt(sunE * ratio * fex) - 1) * blend;
    const tex = (lin + 0.1 * fex) * 0.04 + (c === 0 ? 0 : c === 1 ? 0.0003 : 0.00075);
    out[c] = Math.pow(tex, 1 / 2.4);
  }
  l = 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2];
  const hz = 0.82 + 0.18 * smooth(0, 0.4, dy);
  for (let c = 0; c < 3; c++) out[c] = Math.max(l + (out[c] - l) * p.sat, 0) * hz;
  return out;
}
// Cosine-weighted irradiance (luminance) of the upper hemisphere of the raw Preetham sky.
const _c = [0, 0, 0];
export function preethamIrradiance(sun, p) {
  const NE = 9, NA = 18;
  let e = 0;
  for (let i = 0; i < NE; i++) {
    const el = (i + 0.5) / NE * Math.PI / 2, ce = Math.cos(el), se = Math.sin(el);
    let row = 0;
    for (let j = 0; j < NA; j++) {
      const az = (j + 0.5) / NA * Math.PI * 2;
      preetham(Math.cos(az) * ce, se, Math.sin(az) * ce, sun, p, _c);
      row += 0.2126 * _c[0] + 0.7152 * _c[1] + 0.0722 * _c[2];
    }
    e += row / NA * se * ce; // L * cos(zenith) * dω (sin(zenith)) per unit
  }
  return e * (Math.PI / 2 / NE) * 2 * Math.PI;
}
export const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
