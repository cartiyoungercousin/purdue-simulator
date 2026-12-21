// Takes the photographs used on the travel postcards (assets/postcards/*.webp) inside the simulator itself.
//   const P = await import('/dev/postcards.js'); await P.shoot(['spawn', ...]) / await P.shoot()  → posts <key>.webp to port 8650
import { ready, view, at } from './look.js';

const W = 600, H = 400;
// key: [travel near, camera position, look at, fov, hour, season]
export const SHOTS = {
  spawn: ['spawn', [9, 2.2, 74], [0, 17, 0], 58, 15.5, 'autumn'],
  engineeringFountain: ['engineeringFountain', [36, 2.2, -122], [21, 6.5, -152], 50, 11, 'summer'],
  hovde: ['engineeringFountain', [14, 5, -146], [-31, 9, -106], 52, 10, 'autumn'],
  elliott: ['elliott', [-30, 6, -4], [-70, 9, -55], 55, 14.5, 'autumn'],
  gateway: ['gateway', [306, 2.9, 356.4], [296.5, 4.6, 345.5], 60, 16.4, 'autumn'],
  memorialUnion: ['gateway', [286, 6, 332], [249, 10, 296], 58, 15, 'autumn'],
  bookstore: ['bookstore', [309, 4.5, 371], [334, 9, 343], 55, 10.5, 'spring'],
  boilermaker: ['boilermaker', [181, 2.0, 213.5], [189, 1.9, 220], 46, 15, 'autumn'],
  blockP: ['blockP', [75, 1.8, 184.5], [79.8, 2.1, 175.5], 50, 16, 'spring'],
  loebFountain: ['loebFountain', [-139, 2.4, 266], [-150.5, 1.8, 250], 52, 13, 'summer'],
  johnPurdueStatue: ['johnPurdueStatue', [-45.5, 1.9, 243.5], [-49.6, 1.9, 237.6], 46, 14, 'autumn'],
  armstrong: ['armstrong', [-82, 3.2, -352], [-80, 10, -409], 62, 10.5, 'spring'],
  mackey: ['mackey', [-196, 3, -566], [-178, 10, -668], 60, 16.2, 'winter'],
  rossAde: ['rossAde', [-352, 15, -740], [-378, 8, -810], 66, 15.5, 'autumn'],
  greek: ['greek', [-316, 3.2, -24], [-348, 6, -34], 60, 16, 'autumn'],
  airport: ['airport', [-1445, 3.2, 1262], [-1420, 1.6, 1290], 55, 17.0, 'summer'],
  '@sky': ['spawn', [170, 190, 360], [-60, 0, -160], 58, 16.4, 'autumn'],
};
export const INSIDE = ['memorialUnion', 'elliott', 'mackey', 'armstrong', 'walc', 'bookstore'];

async function grab(key) {
  const c = window.__purdue, el = c.renderer.domElement, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), k = Math.min(el.width / W, el.height / H), sw = W * k, sh = H * k; g.imageSmoothingQuality = 'high';
  g.drawImage(el, (el.width - sw) / 2, (el.height - sh) / 2, sw, sh, 0, 0, W, H);
  await fetch(`http://localhost:8650/${key.replace(/[@:]/g, '')}.webp`, { method: 'POST', body: cv.toDataURL('image/webp', 0.82) });
}
const noBeams = (c) => { for (const o of c.scene.children) if (o.type === 'Group' && !o.name) o.visible = false; c.scene.traverse((o) => { if (o.isMesh && o.geometry?.type === 'CylinderGeometry' && o.geometry.parameters.height === 40) o.material.opacity = 0; }); };

export async function shoot(keys = Object.keys(SHOTS)) {
  const c = window.__purdue; noBeams(c); c.settings.set('camera', 'first');
  for (const key of keys) {
    const [near, p, t, fov, hour, season] = SHOTS[key];
    if (c.settings.get('season') !== season) { c.settings.set('season', season); for (let i = 0; i < 30; i++) c.debugTick(1 / 30); await new Promise((r) => setTimeout(r, 400)); }
    c.settings.set('fixedHour', hour); view(key, near, p, t, fov, hour).go();
    for (let i = 0; i < 14; i++) c.debugTick(1 / 120);
    await grab(key); await new Promise((r) => setTimeout(r));
  }
  c.debugCam = null; return keys.length;
}
export async function shootInside(keys = INSIDE, back = 0) {
  const c = window.__purdue; c.settings.set('camera', 'first'); c.debugCam = null;
  for (const key of keys) {
    window.dispatchEvent(new CustomEvent('ui:travel', { detail: { id: '@in:' + key } }));
    for (let i = 0; i < 40; i++) { c.debugTick(1 / 60); await new Promise((r) => setTimeout(r, 60)); }
    for (let i = 0; i < 20; i++) c.debugTick(1 / 60);
    await grab('in-' + key);
  }
  return keys.length;
}
export { ready };
/** contact sheet of the saved postcards */
export async function contact(name = 'pcs', keys = [...Object.keys(SHOTS), ...INSIDE.map((k) => 'in-' + k)]) {
  const cv = document.createElement('canvas'), cols = 6, w = 320, h = 213; cv.width = cols * w; cv.height = Math.ceil(keys.length / cols) * h; const g = cv.getContext('2d'); g.font = '14px sans-serif';
  await Promise.all(keys.map(async (k, i) => { const im = new Image(); im.src = `/assets/postcards/${k.replace('@', '')}.webp?${Date.now()}`; try { await im.decode(); } catch { return; } const x = (i % cols) * w, y = Math.floor(i / cols) * h; g.drawImage(im, x, y, w, h); g.fillStyle = '#fff'; g.fillText(k, x + 6, y + 16); }));
  await fetch(`http://localhost:8650/${name}.jpg`, { method: 'POST', body: cv.toDataURL('image/jpeg', 0.88) });
}
