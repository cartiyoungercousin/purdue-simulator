// Live 3D preview of the player's own Character for the customise panel (its own small WebGL canvas).
// Turntable: drag to rotate, wheel / buttons to zoom between full body and face, idle animation with a slow auto-spin.
// Renders only while the canvas is on screen; returns null if WebGL is unavailable (the SVG preview stays).
//
//   const pv = await createCharPreview(canvas);   pv.apply(look)   pv.setView('body' | 'face')   pv.dispose()
import * as THREE from 'three';
import { Character } from '../core/character.js';

export async function createCharPreview(canvas) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' }); } catch { return null; }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  // soft studio: warm key, cool fill, gold rim, sky/ground ambient; a room environment for the sheen on skin/fabric
  try {
    const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.32;
    pm.dispose();
  } catch { /* no env: lights only */ }
  scene.add(new THREE.HemisphereLight('#dfe8f5', '#3a3026', 0.9));
  const key = new THREE.DirectionalLight('#fff1dc', 2.0); key.position.set(1.6, 3.2, 2.4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 2.4, bottom: -0.2, near: 0.5, far: 8 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#b9cdf0', 0.7); fill.position.set(-2.4, 1.6, 1.2); scene.add(fill);
  const rim = new THREE.DirectionalLight('#e8c98a', 1.6); rim.position.set(-0.8, 2.6, -2.6); scene.add(rim);

  // turntable plinth: dark disc with a thin gold ring
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.06, 48), new THREE.MeshStandardMaterial({ color: '#151413', roughness: 0.55, metalness: 0.2 }));
  plinth.position.y = -0.03; plinth.receiveShadow = true; scene.add(plinth);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.006, 6, 64), new THREE.MeshStandardMaterial({ color: '#cfb991', roughness: 0.3, metalness: 0.8 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.002; scene.add(ring);

  const ch = new Character();
  ch.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  const spin = new THREE.Group(); spin.add(ch.root); scene.add(spin);

  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
  const VIEWS = { body: { y: 1.02, d: 4.1, ty: 0.98 }, face: { y: 1.78, d: 1.05, ty: 1.74 } };
  let view = 0, viewT = 0; // 0 body .. 1 face
  let yaw = -0.45, yawV = 0, drag = null, idle = 0, alive = true, raf = 0, last = performance.now();

  const onDown = (e) => { drag = { x: e.clientX, yaw }; idle = 0; canvas.setPointerCapture?.(e.pointerId); canvas.classList.add('is-drag'); };
  const onMove = (e) => { if (!drag) return; const ny = drag.yaw + (e.clientX - drag.x) * 0.012; yawV = (ny - yaw) * 30; yaw = ny; };
  const onUp = () => { drag = null; canvas.classList.remove('is-drag'); };
  const onWheel = (e) => { e.preventDefault(); viewT = THREE.MathUtils.clamp(viewT + (e.deltaY < 0 ? 0.25 : -0.25), 0, 1); idle = 0; };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function size() {
    const w = canvas.clientWidth | 0, h = canvas.clientHeight | 0;
    if (!w || !h) return false;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    }
    return true;
  }
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!canvas.isConnected || !canvas.offsetParent || !size()) return; // panel closed / hidden: idle cheaply
    idle += dt;
    if (!drag) { yawV *= Math.exp(-dt * 4); yaw += yawV * dt; if (idle > 2.5) yaw += dt * 0.35; }
    spin.rotation.y = yaw;
    view += (viewT - view) * (1 - Math.exp(-dt * 6));
    const a = VIEWS.body, b = VIEWS.face, s = (ch.root.scale.y || 1);
    cam.position.set(0, THREE.MathUtils.lerp(a.y, b.y, view) * (view > 0.5 ? s : 1), THREE.MathUtils.lerp(a.d, b.d, view));
    cam.lookAt(0, THREE.MathUtils.lerp(a.ty, b.ty * s, view), 0);
    ch.animate(dt, 0, true, 0);
    renderer.render(scene, cam);
  }
  raf = requestAnimationFrame(frame);

  return {
    apply(look) { ch.apply(look); },
    setView(v) { viewT = v === 'face' ? 1 : 0; idle = 0; },
    get view() { return viewT > 0.5 ? 'face' : 'body'; },
    dispose() {
      alive = false; cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp); canvas.removeEventListener('wheel', onWheel);
      renderer.dispose();
    },
  };
}
