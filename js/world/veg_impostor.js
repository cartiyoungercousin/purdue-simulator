// Billboard impostors baked at startup from the near tree models: 8 view angles per species, albedo (sRGB) +
// view-space normal / leafness atlases. Leafy rows 0..N-1 (one per species), bare rows for deciduous species after.
// The bake uses the very geometry the near BatchedMesh draws (same origin, same height/width extents as the quad),
// so the crossfade never swaps to a different shape or shifts the crown.
// One instanced quad per tree/shrub; the shader picks and blends the two nearest views and crossfades with the near
// BatchedMesh using a complementary screen-space dither (no popping).
import * as THREE from 'three';
import { VU, bakeMaterial, impostorMaterial, impostorDepthMaterial } from './veg_shaders.js';
import { SPECIES } from './veg_trees.js';

const VIEWS = 8;
export const IMP_CELL = 128;
export const IMP_ROWS = 16;

export function impostorLayout() {
  let next = SPECIES.length;
  const bare = SPECIES.map((s) => (s.decid ? next++ : -1));
  return { bare, rows: Math.max(IMP_ROWS, next) };
}

export function setupImpostorUniforms(geos) {
  const { bare, rows } = impostorLayout();
  VU.uImpRows.value = rows;
  geos.forEach((g, i) => {
    const bb = g.boundingBox;
    const w = 2 * Math.max(Math.abs(bb.min.x), bb.max.x, Math.abs(bb.min.z), bb.max.z) * 1.03;
    VU.uImpSize.value[i].set(w, bb.max.y * 1.02);
    VU.uBareRow.value[i] = bare[i];
    VU.uSpCell.value[i] = SPECIES[i].cell;
    VU.uSpProf.value[i] = SPECIES[i].prof || 0;
  });
}

let atlas = null, rowRT = null, bakeMat = null, copyMat = null;
const bakeScene = new THREE.Scene();
const copyScene = new THREE.Scene();
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
const copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// Bakes (or re-bakes) every species into the atlas. Safe to call again after textures change.
export function bakeImpostors(renderer, geos) {
  if (!renderer || !renderer.render || typeof renderer.setRenderTarget !== 'function') return false;
  const { bare, rows } = impostorLayout();
  const W = VIEWS * IMP_CELL, H = rows * IMP_CELL;
  if (!atlas) {
    const mk = (srgb) => {
      const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
      rt.texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      rt.texture.anisotropy = 4;
      return rt;
    };
    atlas = { c: mk(true), n: mk(false) };
    rowRT = new THREE.WebGLRenderTarget(W, IMP_CELL, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: false, minFilter: THREE.LinearFilter });
    bakeMat = bakeMaterial();
    copyMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: rowRT.texture } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D tSrc; varying vec2 vUv; void main() { gl_FragColor = texture2D(tSrc, vUv); }',
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat);
    q.frustumCulled = false;
    copyScene.add(q);
    VU.tImpC.value = atlas.c.texture; VU.tImpN.value = atlas.n.texture;
  }
  const prevRT = renderer.getRenderTarget();
  const prevAuto = renderer.autoClear;
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.autoClear = false;
  const mesh = new THREE.Mesh(geos[0], bakeMat);
  mesh.frustumCulled = false;
  bakeScene.add(mesh);
  const BG_LEAF = new THREE.Color(0.05, 0.075, 0.03), BG_BARE = new THREE.Color(0.11, 0.095, 0.08), BG_N = new THREE.Color(0.5, 0.5, 1.0);
  try {
    for (let s = 0; s < geos.length; s++) {
      const g = geos[s];
      mesh.geometry = g;
      const sz = VU.uImpSize.value[s];
      const hw = sz.x / 2, hh = sz.y / 2;
      ortho.left = -hw; ortho.right = hw; ortho.top = hh; ortho.bottom = -hh;
      ortho.near = 0.1; ortho.far = sz.x * 2 + 20;
      ortho.updateProjectionMatrix();
      for (const variant of bare[s] >= 0 ? [1, 0] : [1]) {
        const row = variant ? s : bare[s];
        bakeMat.uniforms.uFol.value = variant;
        for (let mode = 0; mode < 2; mode++) {
          bakeMat.uniforms.uMode.value = mode;
          rowRT.scissorTest = false; rowRT.viewport.set(0, 0, W, IMP_CELL);
          renderer.setRenderTarget(rowRT);
          renderer.setClearColor(mode ? BG_N : (variant ? BG_LEAF : BG_BARE), 0);
          renderer.clear(true, true, false);
          for (let k = 0; k < VIEWS; k++) {
            const th = (k / VIEWS) * Math.PI * 2;
            const D = sz.x + 10;
            ortho.position.set(Math.sin(th) * D, hh, Math.cos(th) * D);
            ortho.lookAt(0, hh, 0);
            ortho.updateMatrixWorld();
            rowRT.viewport.set(k * IMP_CELL, 0, IMP_CELL, IMP_CELL);
            rowRT.scissor.set(k * IMP_CELL, 0, IMP_CELL, IMP_CELL);
            rowRT.scissorTest = true;
            renderer.setRenderTarget(rowRT);
            renderer.render(bakeScene, ortho);
          }
          const dst = mode ? atlas.n : atlas.c;
          dst.viewport.set(0, row * IMP_CELL, W, IMP_CELL);
          dst.scissor.set(0, row * IMP_CELL, W, IMP_CELL);
          dst.scissorTest = true;
          renderer.setRenderTarget(dst);
          renderer.render(copyScene, copyCam);
        }
      }
    }
  } finally {
    bakeScene.remove(mesh);
    rowRT.scissorTest = false;
    renderer.setRenderTarget(prevRT);
    renderer.autoClear = prevAuto;
    renderer.setClearColor(prevClear, prevAlpha);
  }
  VU.uImpOn.value = 1;
  return true;
}

// instanced quads: iA = (x, z, yaw, height scale), iB = (species, width scale, tint, random)
export function buildImpostorMesh(ctx, list) {
  const n = list.length / 8;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new Float32Array(n * 4), B = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { A[i * 4 + k] = list[i * 8 + k]; B[i * 4 + k] = list[i * 8 + 4 + k]; }
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4));
  g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4));
  g.instanceCount = n;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const mesh = new THREE.Mesh(g, impostorMaterial(ctx));
  mesh.customDepthMaterial = impostorDepthMaterial(ctx);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  mesh.name = 'veg-impostors';
  return mesh;
}
