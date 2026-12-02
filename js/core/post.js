// Post-processing chain: (MSAA) render -> GTAO -> bloom -> grade/vignette -> output (tone map + sRGB).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uNight: { value: 0 }, uVignette: { value: 0.2 }, uTime: { value: 0 }, uWarm: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uNight; uniform float uVignette; uniform float uTime; uniform float uWarm; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      // gentle filmic grade (linear HDR space, before tone mapping)
      float l = dot(c.rgb, vec3(0.2126,0.7152,0.0722));
      c.rgb = mix(vec3(l), c.rgb, 1.03 - uNight * 0.15);                 // saturation
      c.rgb *= mix(vec3(1.0), vec3(0.9, 0.95, 1.08), uNight * 0.8);    // cool moonlight
      c.rgb *= mix(vec3(1.0), vec3(1.06, 1.0, 0.92), uWarm);             // golden hour
      vec2 d = vUv - 0.5; float v = 1.0 - dot(d, d) * uVignette * 2.2;
      c.rgb *= v;
      c.rgb += (h(vUv * 1000.0 + uTime) - 0.5) * 0.012;                  // film grain / dither
      gl_FragColor = c;
    }`,
};

// Scrubs NaN/Inf/negative pixels so one bad fragment can't be smeared across the screen by bloom.
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      if (!(c.r >= 0.0) || !(c.g >= 0.0) || !(c.b >= 0.0) || c.r > 65000.0 || c.g > 65000.0 || c.b > 65000.0) c.rgb = vec3(0.0);
      gl_FragColor = vec4(min(c.rgb, vec3(64.0)), 1.0); }`,
};

export class Post {
  constructor(ctx) {
    this.ctx = ctx;
    const { renderer, scene, camera } = ctx;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: ctx.quality.name === 'low' ? 0 : 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(new ShaderPass(SanitizeShader));
    this.ao = new GTAOPass(scene, camera, size.x, size.y);
    this.ao.output = GTAOPass.OUTPUT.Default;
    this.ao.blendIntensity = 0.85;
    this.ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 2.0, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.35, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.apply(ctx.quality);
  }

  apply(q) {
    this.ao.enabled = !!q.ao;
    this.bloom.enabled = !!q.bloom;
  }

  setSize(w, h) { this.composer.setSize(w, h); }

  render(dt, env) {
    const n = env.night;
    this.bloom.strength = 0.1 + n * 0.3;
    this.bloom.threshold = 0.97 - n * 0.17;
    this.grade.uniforms.uNight.value = n;
    this.grade.uniforms.uTime.value = env.elapsed % 100;
    const el = env.sunDir.y;
    this.grade.uniforms.uWarm.value = Math.max(0, 1 - Math.abs(el - 0.12) / 0.15) * (1 - n);
    this.composer.render(dt);
  }
}
