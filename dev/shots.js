// Renders fixed views and posts them as JPEGs to a local receiver (visual regression between two builds).
export const VIEWS = [
  ['bellTower', null], ['gateway', null], ['memorialUnion', null], ['greek', null], ['rossAde', null], ['mackey', null], ['engineeringFountain', null],
];
export async function shots(tag, { ids = VIEWS.map((v) => v[0]), cams = [], port = 8650, w = 1280 } = {}) {
  const c = window.__purdue, R = c.renderer; window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 100));
  if (Math.abs(R.getPixelRatio() - 1.25) > 0.01) { R.setPixelRatio(1.25); c.post.composer.setPixelRatio(1.25); dispatchEvent(new Event('resize')); }
  const cv = document.createElement('canvas'), out = [];
  for (const s of [...ids, ...cams]) {
    if (typeof s === 'string') { c.debugCam = null; dispatchEvent(new CustomEvent('ui:travel', { detail: { id: s } })); }
    else { if (s.at) { c.debugCam = null; dispatchEvent(new CustomEvent('ui:travel', { detail: { id: s.at } })); for (let i = 0; i < 30; i++) c.debugTick(1 / 60); } c.debugCam = s.cam; }
    for (let i = 0; i < 150; i++) { c.debugTick(1 / 60); if (i % 50 === 0) await new Promise((r) => setTimeout(r, 30)); }
    c.debugTick(1 / 60);
    const el = R.domElement; cv.width = w; cv.height = Math.round(w * el.height / el.width); cv.getContext('2d').drawImage(el, 0, 0, cv.width, cv.height);
    const name = `${tag}-${typeof s === 'string' ? s : s.name}`.replace(/@/g, '');
    await fetch(`http://localhost:${port}/${name}.jpg`, { method: 'POST', body: cv.toDataURL('image/jpeg', 0.88) }); out.push(name);
  }
  c.debugCam = null; return out;
}
const V = (n, at, p, t, move) => { let k = 0; return { name: n, at, cam: (cam) => { const m = move ? (k++ % 1e9) * move : 0; cam.position.set(p[0] + m, p[1], p[2]); cam.lookAt(t[0] + m, t[1], t[2]); cam.updateMatrixWorld(); } }; };
// fixed cameras: x east, z south, origin Bell Tower
export const CAMS = [V('fountain', 'engineeringFountain', [-14, 3, -60], [-14, 3, -100]), V('aerial', 'bellTower', [60, 130, 420], [0, 0, 60]), V('mall', 'bellTower', [-20, 2.2, 60], [-26, 3, 260]), V('moving', 'bellTower', [-60, 2.2, 60], [-66, 3, 260], 0.25)];
