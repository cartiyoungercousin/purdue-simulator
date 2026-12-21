// Contact sheets for judging looks quickly: `const L = await import('/dev/look.js'); await L.ready(); await L.sheet('name', [L.at('gateway', 13), ...])`
// Posts one JPEG to the local receiver on port 8650.
export async function ready() {
  for (let i = 0; i < 100 && !(window.__purdue?.traffic && window.__purdue.interiors && performance.getEntriesByName('purdue-ready').length); i++) await new Promise((r) => setTimeout(r, 300));
  await new Promise((r) => setTimeout(r, 4000));
  window.requestAnimationFrame = () => 0;
  const c = window.__purdue; c.settings.set('timeMode', 'fixed'); c.settings.set('fixedHour', 13);
  return c;
}
const travel = (id, n = 90) => { const c = window.__purdue; c.debugCam = null; window.dispatchEvent(new CustomEvent('ui:travel', { detail: { id } })); for (let i = 0; i < n; i++) c.debugTick(1 / 60); };
const cam = (p, t, fov = 60) => (k) => { k.position.set(...p); k.lookAt(...t); if (k.fov !== fov) { k.fov = fov; k.updateProjectionMatrix(); } k.updateMatrixWorld(); };
/** the player's own view at a fast-travel spot */
export const at = (id, hour = 13) => ({ label: `${id} ${hour}`, hour, go: () => travel(id, 140) });
/** a fixed camera: travel near first so the area is populated */
export const view = (label, near, p, t, fov, hour = 13) => ({ label, hour, go: () => { travel(near); window.__purdue.debugCam = cam(p, t, fov); } });
/** close-up of the nth nearest instance of a named mesh (traffic-sedan, pedestrians_mid, ...) from distance d at angle a */
export const inst = (label, near, name, n, d, a, h = 1.4, fov = 45) => ({ label, hour: 13, go: () => {
  travel(near); const c = window.__purdue, im = c.scene.getObjectByName(name); if (!im || im.count <= n) return;
  const e = im.instanceMatrix.array, o = 16 * n, x = e[o + 12], y = e[o + 13], z = e[o + 14], ry = Math.atan2(-e[o + 2], e[o]) + a;
  c.debugCam = cam([x + Math.cos(ry) * d, y + h, z - Math.sin(ry) * d], [x, y + 0.7, z], fov);
} });
export async function sheet(name, shots, { cols = 2, w = 800, settle = 6 } = {}) {
  const c = window.__purdue, el = c.renderer.domElement, h = Math.round(w * el.height / el.width), cv = document.createElement('canvas');
  cv.width = cols * w; cv.height = Math.ceil(shots.length / cols) * h; const g = cv.getContext('2d'); g.font = '14px sans-serif';
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i]; if (c.settings.get('fixedHour') !== s.hour) c.settings.set('fixedHour', s.hour);
    s.go(); for (let k = 0; k < settle; k++) c.debugTick(1 / 200);
    const x = (i % cols) * w, y = Math.floor(i / cols) * h; g.drawImage(el, x, y, w, h); g.fillStyle = '#fff'; g.fillText(s.label, x + 8, y + 16);
    await new Promise((r) => setTimeout(r));
  }
  c.debugCam = (k) => { k.fov = 60; k.updateProjectionMatrix(); }; c.debugTick(1 / 60); c.debugCam = null;
  await fetch(`http://localhost:8650/${name}.jpg`, { method: 'POST', body: cv.toDataURL('image/jpeg', 0.88) });
  return shots.length;
}
