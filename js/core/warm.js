// Pre-uploads geometry and textures so nothing has to be sent to the GPU in the middle of play. three.js uploads a mesh
// the first time it is drawn: walking up to a building for the first time used to cost 15-40 ms in a single frame.
import * as THREE from 'three';

const dummyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
let target = null, scene = null, cam = null, plain = null, inst = null;

function init() {
  target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false;
  cam = new THREE.Camera();
}
const upMat = () => {                                     // one shared program per kind; never writes a pixel
  plain = new THREE.Mesh(new THREE.BufferGeometry(), dummyMat); plain.frustumCulled = false;
  inst = new THREE.InstancedMesh(new THREE.BufferGeometry(), dummyMat, 1); inst.frustumCulled = false;
};

/** Upload everything under `root` (hidden objects too). Works in slices of `budget` ms, calling `pause()` in between. */
export async function warmBuffers(renderer, root, { budget = 30, pause = () => new Promise((r) => setTimeout(r)) } = {}) {
  if (!target) { init(); upMat(); }
  const props = renderer.properties, seen = new Set(), jobs = [];
  const tex = (t) => {
    if (!t || !t.isTexture || seen.has(t) || t.isRenderTargetTexture || t.isVideoTexture) return;
    seen.add(t);
    if (!t.version || !(t.image || t.mipmaps?.length || t.isDataTexture)) return;
    if (t.image && t.image.complete === false) return;
    jobs.push(() => { if (props.get(t).__version !== t.version) renderer.initTexture(t); });
  };
  root.traverse((o) => {
    for (const m of o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []) {
      if (seen.has(m)) continue; seen.add(m);
      for (const k in m) if (m[k] && m[k].isTexture) tex(m[k]);
      const u = props.get(m).uniforms || m.uniforms;       // textures handed to patched materials through extra uniforms
      if (u) for (const k in u) { const v = u[k] && u[k].value; if (Array.isArray(v)) v.forEach(tex); else tex(v); }
    }
    if (o.isBatchedMesh) { tex(o._matricesTexture); tex(o._indirectTexture); tex(o._colorsTexture); }
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position || g.attributes.position.isGLBufferAttribute || !(o.isMesh || o.isPoints || o.isLine)) return;
    if (seen.has(g) && !o.isInstancedMesh) return;
    seen.add(g);
    jobs.push(() => {
      if (!g.attributes.position) return;                  // disposed / emptied in the meantime
      const d = o.isInstancedMesh ? inst : plain, s = g.drawRange.start, c = g.drawRange.count, ic = g.instanceCount;
      d.geometry = g;
      if (d === inst) { inst.instanceMatrix = o.instanceMatrix; inst.instanceColor = o.instanceColor; }
      if (g.isInstancedBufferGeometry) g.instanceCount = 1;
      const grp = g.groups; g.groups = [];
      g.setDrawRange(0, 3);
      scene.children.length = 0; scene.children.push(d);
      try { renderer.render(scene, cam); } finally { g.setDrawRange(s, c); g.groups = grp; if (g.isInstancedBufferGeometry) g.instanceCount = ic; }
    });
  });
  const auto = renderer.shadowMap.autoUpdate, need = renderer.shadowMap.needsUpdate;
  const run = (fn) => {
    const rt = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    try { fn(); } catch { /* one odd object must not stop the rest */ } finally { renderer.setRenderTarget(rt); renderer.shadowMap.autoUpdate = auto; renderer.shadowMap.needsUpdate = need; }
  };
  let t = performance.now();
  for (const j of jobs) { run(j); if (performance.now() - t > budget) { await pause(); t = performance.now(); } }
  return jobs.length;
}
