// Vegetation textures: shared uniform objects (VT) that start with small procedural canvases and are swapped for the
// photo-scanned CC0 textures in assets/veg/ once those have loaded (see assets/LICENSES.md). A failed fetch simply
// keeps the procedural look. Leaf atlas layout (4 x 3 cells, content anchored bottom-centre, growing up):
//   0 oak  1 maple  2 honey locust  3 crabapple | 4 spruce  5 white pine  6 arborvitae  7 bare twigs |
//   8 boxwood hedge tile (seamless)  9 shrub cluster  10 redbud  11 single leaves (2 x 2, litter)
import * as THREE from 'three';
import { rng } from './util.js';

export const ATLAS_COLS = 4, ATLAS_ROWS = 3;
export const CELL = { oak: 0, maple: 1, locust: 2, crabapple: 3, spruce: 4, pine: 5, thuja: 6, twig: 7, hedge: 8, shrub: 9, redbud: 10, litter: 11 };

export const VT = {
  tLeafC: { value: null }, tLeafA: { value: null },
  tBark0C: { value: null }, tBark0N: { value: null }, // broadleaf bark (colour, normal.xy + AO)
  tBark1C: { value: null }, tBark1N: { value: null }, // conifer bark
  tLawnC: { value: null }, tLitterC: { value: null }, tLitterA: { value: null },
  uPhoto: { value: 0 }, // 1 once the photo textures are in
  // leaf-litter drift mask (R8, built in nature.js): high against trunks, hedges, building bases and path edges
  tDrift: { value: null }, uDriftXf: { value: new THREE.Vector3(0, 0, 1) }, uDriftOn: { value: 0 },
};

const BASE = new URL('../../assets/veg/', import.meta.url).href;
let inited = false;
const listeners = [];
export function onVegTextures(fn) { listeners.push(fn); }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function texFrom(img, srgb, aniso = 4, wrap = false) {
  const t = img && img.isTexture ? img : new THREE.Texture(img);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- procedural fallbacks (cheap, same layout)
function procAtlas() {
  const S = 256, W = S * ATLAS_COLS, H = S * ATLAS_ROWS;
  const cc = canvas(W, H), ca = canvas(W, H);
  const gc = cc.getContext('2d'), ga = ca.getContext('2d');
  if (!gc || !ga || !gc.fillRect) return { c: cc, a: ca };
  gc.fillStyle = '#26361a'; gc.fillRect(0, 0, W, H);
  ga.fillStyle = '#000'; ga.fillRect(0, 0, W, H);
  const LEAF = { 0: ['#55702e', 22, 0.62], 1: ['#5d7d2c', 22, 0.95], 2: ['#7a8f3a', 12, 0.45], 3: ['#5f7e36', 15, 0.6], 9: ['#4d6a2c', 14, 0.75], 10: ['#3f5f24', 19, 0.9] };
  for (let i = 0; i < 12; i++) {
    const ox = (i % ATLAS_COLS) * S, oy = Math.floor(i / ATLAS_COLS) * S;
    const r = rng(0.1 + i * 0.07);
    const draw = (fn) => { for (const [g, mask] of [[gc, false], [ga, true]]) { g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox, oy); fn(g, mask); g.restore(); } };
    const twig = (g, mask, x0, y0, a, L, w, col) => {
      g.strokeStyle = mask ? '#fff' : col; g.lineWidth = w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0, y0); const x1 = x0 + Math.sin(a) * L, y1 = y0 - Math.cos(a) * L; g.lineTo(x1, y1); g.stroke();
      return [x1, y1];
    };
    if (LEAF[i]) {
      const [col, len, wid] = LEAF[i];
      const seeds = [];
      for (let k = 0; k < 46; k++) seeds.push([r(), r(), r(), r()]);
      draw((g, mask) => {
        const tips = [];
        const [mx, my] = twig(g, mask, S / 2, S, 0, S * 0.7, 3, '#4a3e32');
        tips.push([mx, my, 0]);
        for (let k = 0; k < 5; k++) { const t = 0.2 + 0.15 * k; const s = k % 2 ? 1 : -1; tips.push([...twig(g, mask, S / 2, S - S * 0.7 * t, s * 0.8, S * 0.28, 2, '#4a3e32'), s * 0.8]); }
        seeds.forEach(([a, b, c, d], k) => {
          const tp = tips[k % tips.length];
          const ang = tp[2] + (a - 0.5) * 2.4, L = len * (0.8 + b * 0.5);
          const x = tp[0] + (c - 0.5) * 26, y = tp[1] + (d - 0.5) * 26;
          g.save(); g.translate(x, y); g.rotate(ang);
          const v = 0.7 + 0.5 * (k / seeds.length);
          g.fillStyle = mask ? '#fff' : shade(col, v * (0.9 + c * 0.2));
          g.beginPath();
          if (i === 1) { for (let p = 0; p <= 10; p++) { const aa = (p / 10) * Math.PI * 2, rr = (p % 2 ? 0.45 : 1) * L * 0.55; g.lineTo(Math.sin(aa) * rr, -L * 0.5 - Math.cos(aa) * rr); } }
          else g.ellipse(0, -L * 0.5, L * wid * 0.5, L * 0.5, 0, 0, Math.PI * 2);
          g.fill(); g.restore();
        });
      });
    } else if (i === 4 || i === 5 || i === 6) {
      const col = i === 4 ? '#2d4a2f' : i === 5 ? '#3d5d4c' : '#4f6e2c';
      draw((g, mask) => {
        twig(g, mask, S / 2, S, 0, S * 0.8, 3, '#4a3e32');
        for (let k = 0; k < 220; k++) {
          const t = r(), y = S - S * 0.85 * t, w = (1 - t * 0.7) * S * 0.36 * (i === 6 ? 0.7 : 1);
          const x = S / 2 + (r() - 0.5) * 2 * w;
          g.strokeStyle = mask ? '#fff' : shade(col, 0.7 + r() * 0.5); g.lineWidth = i === 5 ? 1.2 : 2.2;
          g.beginPath(); g.moveTo(S / 2 + (x - S / 2) * 0.2, y + 8); g.lineTo(x, y - (i === 5 ? 18 : 6)); g.stroke();
        }
      });
    } else if (i === 7) {
      draw((g, mask) => {
        const br = (x, y, a, L, w, d) => {
          const [x1, y1] = twig(g, mask, x, y, a, L, w, '#4d4238');
          if (d <= 0) return;
          br(x1, y1, a - 0.45 - r() * 0.3, L * 0.68, w * 0.65, d - 1);
          br(x1, y1, a + 0.4 + r() * 0.3, L * 0.68, w * 0.65, d - 1);
        };
        br(S / 2, S, 0, S * 0.3, 3.5, 6);
      });
    } else if (i === 8) {
      draw((g, mask) => {
        g.fillStyle = mask ? '#fff' : '#1d2a12'; g.fillRect(0, 0, S, S);
        for (let k = 0; k < 900; k++) {
          const x = r() * S, y = r() * S;
          g.fillStyle = mask ? '#fff' : shade('#4f6a2a', 0.55 + r() * 0.7);
          g.beginPath(); g.ellipse(x, y, 4, 2.4, r() * 6.3, 0, Math.PI * 2); g.fill();
        }
      });
    } else if (i === 11) {
      draw((g, mask) => {
        for (let q = 0; q < 4; q++) {
          g.fillStyle = mask ? '#fff' : shade('#6f7a36', 0.9 + q * 0.05);
          g.beginPath(); g.ellipse((q % 2) * S / 2 + S / 4, Math.floor(q / 2) * S / 2 + S / 4, S * 0.13, S * 0.2, 0, 0, Math.PI * 2); g.fill();
        }
      });
    }
  }
  return { c: cc, a: ca };
}
function shade(hex, v) {
  const n = parseInt(hex.slice(1), 16);
  const f = (x) => Math.max(0, Math.min(255, Math.round(x * v)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
function procBark(conifer) {
  const W = 128, H = 256, c = canvas(W, H), g = c.getContext('2d');
  if (!g || !g.fillRect) return c;
  const r = rng(conifer ? 0.31 : 0.17);
  g.fillStyle = conifer ? '#5a4232' : '#5e574e'; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 160; k++) {
    const x = r() * W, w = 1 + r() * 4, v = 0.6 + r() * 0.6;
    g.fillStyle = shade(conifer ? '#6e5240' : '#6b645a', v);
    for (const ox of [-W, 0, W]) g.fillRect(x + ox, r() * H - 40, w, 20 + r() * 90);
  }
  return c;
}
function procLawn() {
  const S = 256, c = canvas(S, S), g = c.getContext('2d');
  if (!g || !g.fillRect) return c;
  const r = rng(0.555);
  g.fillStyle = '#4d6a2a'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 5000; k++) {
    const x = r() * S, y = r() * S;
    g.strokeStyle = shade(r() < 0.1 ? '#7a7a3a' : '#557a2c', 0.55 + r() * 0.75);
    g.lineWidth = 1;
    const a = (r() - 0.5) * 0.9, L = 3 + r() * 5;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.sin(a) * L, y + oy - Math.cos(a) * L); g.stroke(); }
  }
  return c;
}
function flatNormal() {
  const d = new Uint8Array([128, 128, 230, 255]);
  const t = new THREE.DataTexture(d, 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

export function initVegTextures(ctx) {
  if (inited) return VT;
  inited = true;
  const an = Math.min(8, ctx.quality?.anisotropy || 4);
  const at = procAtlas();
  VT.tLeafC.value = texFrom(at.c, true, an);
  VT.tLeafA.value = texFrom(at.a, false, an);
  VT.tBark0C.value = texFrom(procBark(false), true, an, true);
  VT.tBark1C.value = texFrom(procBark(true), true, an, true);
  VT.tBark0N.value = flatNormal(); VT.tBark1N.value = VT.tBark0N.value;
  VT.tLawnC.value = texFrom(procLawn(), true, an, true);
  const lc = canvas(4, 4), la = canvas(4, 4);
  VT.tLitterC.value = texFrom(lc, true, 1, true);
  VT.tLitterA.value = texFrom(la, false, 1, true);
  return VT;
}

// Load the photo textures (non-blocking). Each group swaps in when all of its images decoded; then listeners run
// (vegetation re-bakes its impostor atlas).
let loading = null;
export function loadPhotoTextures(ctx) {
  if (loading) return loading;
  loading = loadPhoto(ctx);
  return loading;
}
function loadPhoto(ctx) {
  if (typeof Image === 'undefined' || typeof window === 'undefined' || !window.document || !ctx.renderer?.render) return Promise.resolve(false);
  const an = Math.min(16, ctx.quality?.anisotropy || 4);
  const load = (p) => new Promise((res, rej) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('veg texture failed: ' + p));
    im.src = BASE + p;
  });
  const groups = [
    [['leaves/atlas_c.jpg', 'leaves/atlas_a.jpg'], ([c, a]) => { swap(VT.tLeafC, texFrom(c, true, an)); swap(VT.tLeafA, texFrom(a, false, an)); }],
    [['bark/broadleaf_c.jpg', 'bark/broadleaf_n.jpg', 'bark/conifer_c.jpg', 'bark/conifer_n.jpg'], ([c0, n0, c1, n1]) => {
      swap(VT.tBark0C, texFrom(c0, true, an, true)); swap(VT.tBark0N, texFrom(n0, false, an, true));
      swap(VT.tBark1C, texFrom(c1, true, an, true)); swap(VT.tBark1N, texFrom(n1, false, an, true));
    }],
    [['lawn/grass_c.jpg', 'lawn/litter_c.jpg', 'lawn/litter_a.jpg'], ([g, lc, la]) => {
      swap(VT.tLawnC, texFrom(g, true, an, true)); swap(VT.tLitterC, texFrom(lc, true, an, true)); swap(VT.tLitterA, texFrom(la, false, an, true));
    }],
  ];
  return Promise.all(groups.map(([files, apply]) => Promise.all(files.map(load)).then((imgs) => { apply(imgs); return true; }).catch((e) => { console.warn('[veg]', e.message); return false; })))
    .then((ok) => {
      if (ok[0]) VT.uPhoto.value = 1;
      for (const fn of listeners) { try { fn(ok); } catch (e) { console.warn('[veg] texture listener', e); } }
      return ok.every(Boolean);
    });
}
function swap(u, t) {
  const old = u.value;
  u.value = t;
  if (old && old !== t && old.dispose && !old.isDataTexture) old.dispose();
}
