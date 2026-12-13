// _sharedB.js — shared toolkit for the hand-modelled landmark buildings
// (memorialUnion, hovde, elliott, armstrong, mackey, rossAde). Used only by those modules.
//
// Everything is built in a building-local frame (x along the main axis, z = outward of the main facade,
// y up) and merged per material through a Bucket so each building costs a handful of draw calls.
// UVs are in METERS everywhere; tiling textures carry repeat = 1 / tileSize.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PH_LAYER, PHQ, loadPhotoTextures, photoArrayUniforms, photoArrayPars } from '../world/photo.js';

export { THREE };
export const PURDUE_GOLD = '#CFB991';
export const PURDUE_BLACK = '#1b1b1b';

// ------------------------------------------------------------------ random
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ canvas textures
const TEX = new Map();
let ANISO = 8;
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const clamp255 = (v) => Math.max(0, Math.min(255, v | 0));
const rgb = (r, g, b) => `rgb(${clamp255(r)},${clamp255(g)},${clamp255(b)})`;
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

function finish(c, { srgb = true, size = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ANISO;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (size) t.repeat.set(1 / size[0], 1 / size[1]);
  return t;
}
function cached(key, make) { if (!TEX.has(key)) TEX.set(key, make()); return TEX.get(key); }

// tangent-space normal map from a greyscale height canvas
function normalFromHeight(hc, strength = 2) {
  const w = hc.width, h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = mkCanvas(w, h); const og = out.getContext('2d');
  const img = og.createImageData(w, h); const d = img.data;
  if (!src || !d) return out;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
    const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4;
    d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  return out;
}
function speckle(g, w, h, n, r, alpha, rnd, light = 255, dark = 0) {
  for (let i = 0; i < n; i++) {
    const v = rnd() < 0.5 ? light : dark;
    g.fillStyle = `rgba(${v},${v},${v},${alpha * rnd()})`;
    g.fillRect(rnd() * w, rnd() * h, r * (0.5 + rnd()), r * (0.5 + rnd()));
  }
}

// Running-bond brick. Tile = cols bricks x rows courses (0.225 x 0.075 m per brick incl. joint).
export function brickTex(key = 'brick', o = {}) {
  return cached('brick:' + key, () => {
    const { base = '#8b4632', vary = 26, mortar = '#b3a999', cols = 8, rows = 16, seed = 7, dark = 0.08, header = 0 } = o;
    const W = 512, Hh = 512, bw = W / cols, bh = Hh / rows, jx = Math.max(2, bw * 0.045), jy = Math.max(2, bh * 0.13);
    const c = mkCanvas(W, Hh), g = c.getContext('2d');
    const hc = mkCanvas(W, Hh), hg = hc.getContext('2d');
    const rnd = rng(seed); const [br, bgc, bb] = hexRgb(base); const [mr, mg, mb] = hexRgb(mortar);
    g.fillStyle = mortar; g.fillRect(0, 0, W, Hh);
    hg.fillStyle = '#404040'; hg.fillRect(0, 0, W, Hh);
    speckle(g, W, Hh, 4000, 2, 0.25, rnd);
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * bw * 0.5;
      const isHeader = header && r % header === header - 1;
      const n = isHeader ? cols * 2 : cols; const ww = isHeader ? bw / 2 : bw;
      for (let k = -1; k <= n; k++) {
        const x = k * ww + off + (isHeader ? 0 : 0), y = r * bh;
        let v = (rnd() - 0.5) * vary; let tint = (rnd() - 0.5) * 10;
        let R = br + v + tint, G = bgc + v * 0.8, B = bb + v * 0.7 - tint * 0.5;
        if (rnd() < dark) { R *= 0.62; G *= 0.6; B *= 0.62; }
        if (rnd() < 0.05) { R += 22; G += 16; B += 10; }
        const grd = g.createLinearGradient(x, y, x, y + bh);
        grd.addColorStop(0, rgb(R + 8, G + 6, B + 5)); grd.addColorStop(1, rgb(R - 10, G - 8, B - 7));
        g.fillStyle = grd; g.fillRect(x + jx / 2, y + jy / 2, ww - jx, bh - jy);
        const hv = 200 + rnd() * 30; hg.fillStyle = rgb(hv, hv, hv);
        hg.fillRect(x + jx / 2, y + jy / 2, ww - jx, bh - jy);
        hg.fillStyle = '#9a9a9a'; hg.fillRect(x + jx / 2, y + jy / 2, ww - jx, 1); hg.fillRect(x + jx / 2, y + jy / 2, 1, bh - jy);
      }
    }
    // pitting / soot speckles over bricks
    speckle(g, W, Hh, 9000, 1.6, 0.18, rnd, 230, 20);
    g.fillStyle = `rgba(${mr},${mg},${mb},0.04)`; g.fillRect(0, 0, W, Hh);
    const size = [cols * 0.225, rows * 0.075];
    return { map: finish(c, { size }), normal: finish(normalFromHeight(hc, 3.2), { srgb: false, size }) };
  });
}

// Indiana limestone ashlar (or smooth when joints = false)
export function limestoneTex(key = 'lime', o = {}) {
  return cached('lime:' + key, () => {
    const { base = '#ddd0b2', joints = true, seed = 11, course = 0.6, tile = [2.4, 2.4] } = o;
    const W = 512, Hh = 512, c = mkCanvas(W, Hh), g = c.getContext('2d');
    const hc = mkCanvas(W, Hh), hg = hc.getContext('2d');
    const rnd = rng(seed); const [r0, g0, b0] = hexRgb(base);
    g.fillStyle = base; g.fillRect(0, 0, W, Hh); hg.fillStyle = '#c8c8c8'; hg.fillRect(0, 0, W, Hh);
    // cloudy mottling
    for (let i = 0; i < 120; i++) {
      const x = rnd() * W, y = rnd() * Hh, rr = 6 + rnd() * 28, v = (rnd() - 0.5) * 8;
      const grd = g.createRadialGradient(x, y, 0, x, y, rr);
      grd.addColorStop(0, `rgba(${clamp255(r0 + v)},${clamp255(g0 + v)},${clamp255(b0 + v * 1.2)},0.35)`); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    speckle(g, W, Hh, 14000, 1.3, 0.16, rnd, 250, 60);
    speckle(hg, W, Hh, 6000, 1.5, 0.3, rnd, 255, 120);
    if (joints) {
      const rows = Math.round(tile[1] / course), ph = Hh / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * ph; g.fillStyle = 'rgba(120,108,88,0.55)'; g.fillRect(0, y, W, 2); hg.fillStyle = '#505050'; hg.fillRect(0, y, W, 2);
        let x = rnd() * 80;
        while (x < W + 200) {
          const xx = x % W; g.fillStyle = 'rgba(120,108,88,0.5)'; g.fillRect(xx, y, 2, ph); hg.fillRect(xx, y, 2, ph);
          // slight per-block tone
          g.fillStyle = `rgba(${rnd() < 0.5 ? '255,250,235' : '120,105,80'},${0.05 * rnd()})`; g.fillRect(xx + 2, y + 2, 110 + rnd() * 80, ph - 2);
          x += 110 + rnd() * 90;
        }
      }
    }
    return { map: finish(c, { size: tile }), normal: finish(normalFromHeight(hc, 1.6), { srgb: false, size: tile }) };
  });
}

// slate shingles (tile 1.2 x 1.2 m, 0.3 x 0.2 m exposure)
export function slateTex(key = 'slate', o = {}) {
  return cached('slate:' + key, () => {
    const { base = '#4c535c', vary = 18, seed = 5, cols = 4, rows = 6 } = o;
    const W = 512, Hh = 512, c = mkCanvas(W, Hh), g = c.getContext('2d'), hc = mkCanvas(W, Hh), hg = hc.getContext('2d');
    const rnd = rng(seed); const [r0, g0, b0] = hexRgb(base); const sw = W / cols, sh = Hh / rows;
    g.fillStyle = '#25282c'; g.fillRect(0, 0, W, Hh); hg.fillStyle = '#000'; hg.fillRect(0, 0, W, Hh);
    for (let r = 0; r < rows; r++) for (let k = -1; k <= cols; k++) {
      const x = k * sw + (r % 2) * sw / 2, y = r * sh; const v = (rnd() - 0.5) * vary, p = (rnd() - 0.5) * 8;
      g.fillStyle = rgb(r0 + v + p, g0 + v, b0 + v - p); g.fillRect(x + 2, y + 1, sw - 4, sh - 2);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x + 2, y + 1, sw - 4, 3);
      const grd = hg.createLinearGradient(0, y, 0, y + sh); grd.addColorStop(0, '#606060'); grd.addColorStop(1, '#e0e0e0');
      hg.fillStyle = grd; hg.fillRect(x + 2, y + 1, sw - 4, sh - 2);
    }
    speckle(g, W, Hh, 6000, 1.4, 0.12, rnd, 220, 0);
    const size = [cols * 0.3, rows * 0.2];
    return { map: finish(c, { size }), normal: finish(normalFromHeight(hc, 2.5), { srgb: false, size }) };
  });
}

// standing-seam metal (copper patina / zinc / silver)
export function seamTex(key, o = {}) {
  return cached('seam:' + key, () => {
    const { base = '#5f9c86', alt = '#4b8574', streak = 'rgba(40,70,60,0.25)', seam = 'rgba(255,255,255,0.35)', seed = 3, pitch = 0.5, tile = [2, 2] } = o;
    const W = 256, Hh = 256, c = mkCanvas(W, Hh), g = c.getContext('2d'), hc = mkCanvas(W, Hh), hg = hc.getContext('2d');
    const rnd = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, W, Hh); hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, Hh);
    for (let i = 0; i < 120; i++) { g.fillStyle = rnd() < 0.5 ? alt : streak; g.globalAlpha = 0.15 + rnd() * 0.25; g.fillRect(rnd() * W, rnd() * Hh, 2 + rnd() * 8, 20 + rnd() * 120); }
    g.globalAlpha = 1;
    const n = Math.round(tile[0] / pitch);
    for (let k = 0; k < n; k++) { const x = (k / n) * W; g.fillStyle = seam; g.fillRect(x, 0, 2, Hh); hg.fillStyle = '#fff'; hg.fillRect(x - 1, 0, 3, Hh); }
    speckle(g, W, Hh, 1500, 1.2, 0.12, rnd);
    return { map: finish(c, { size: tile }), normal: finish(normalFromHeight(hc, 2), { srgb: false, size: tile }) };
  });
}

// terracotta barrel tiles: tile 1.2 x 1.2 m (6 courses x 5 tiles)
export function tileTex(key = 'terracotta', o = {}) {
  return cached('tile:' + key, () => {
    const { base = '#b4583a', seed = 41 } = o;
    const W = 256, H = 256, c = mkCanvas(W, H), g = c.getContext('2d'), hc = mkCanvas(W, H), hg = hc.getContext('2d');
    const rnd = rng(seed); const [r0, g0, b0] = hexRgb(base); const cols = 5, rows = 6, tw = W / cols, th = H / rows;
    for (let r = 0; r < rows; r++) for (let k = -1; k <= cols; k++) {
      const x = k * tw + (r % 2) * tw * 0.5, y = r * th; const v = (rnd() - 0.5) * 34, o2 = (rnd() - 0.5) * 12;
      const gr = g.createLinearGradient(x, 0, x + tw, 0);
      gr.addColorStop(0, rgb((r0 + v) * 0.62, (g0 + v) * 0.62, (b0 + v) * 0.62)); gr.addColorStop(0.45, rgb(r0 + v + 18 + o2, g0 + v + 10, b0 + v + 4)); gr.addColorStop(1, rgb((r0 + v) * 0.7, (g0 + v) * 0.66, (b0 + v) * 0.66));
      g.fillStyle = gr; g.fillRect(x, y, tw, th);
      g.fillStyle = 'rgba(30,10,5,0.35)'; g.fillRect(x, y + th - 3, tw, 3);
      const hg2 = hg.createLinearGradient(x, 0, x + tw, 0); hg2.addColorStop(0, '#303030'); hg2.addColorStop(0.5, '#f0f0f0'); hg2.addColorStop(1, '#303030');
      hg.fillStyle = hg2; hg.fillRect(x, y, tw, th);
    }
    speckle(g, W, H, 3500, 1.5, 0.14, rnd, 240, 30);
    for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(60,70,40,0.08)'; g.fillRect(rnd() * W, rnd() * H, 6 + rnd() * 30, 3 + rnd() * 8); } // lichen
    const size = [1.2, 1.2];
    return { map: finish(c, { size }), normal: finish(normalFromHeight(hc, 3), { srgb: false, size }) };
  });
}
// rectangular metal cladding panels (rust-red), tile 4 x 4 m with 1.33 x 1 m panels
export function panelTex(key = 'rust') {
  return cached('panel:' + key, () => {
    const W = 256, c = mkCanvas(W, W), g = c.getContext('2d'); const rnd = rng(13);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) {
      const v = (rnd() - 0.5) * 16; g.fillStyle = rgb(138 + v, 58 + v * 0.6, 38 + v * 0.5); g.fillRect((k * W) / 3, (r * W) / 4, W / 3, W / 4);
      const gr = g.createLinearGradient(0, (r * W) / 4, 0, ((r + 1) * W) / 4); gr.addColorStop(0, 'rgba(255,190,150,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0.12)'); g.fillStyle = gr; g.fillRect((k * W) / 3, (r * W) / 4, W / 3, W / 4);
    }
    g.fillStyle = 'rgba(30,10,5,0.7)'; for (let r = 0; r <= 4; r++) g.fillRect(0, (r * W) / 4 - 1, W, 2); for (let k = 0; k <= 3; k++) g.fillRect((k * W) / 3 - 1, 0, 2, W);
    return finish(c, { size: [4, 4] });
  });
}

// Distance LOD: moves everything currently in `group` into the near level and builds a cheap far level from
// shared geometry of the listed bucket meshes (no extra memory). center = LOD pivot in group-local space.
export function lodify(group, meshes, farKeys, o = {}) {
  const { dist = 230, center = [0, 0], extraFar = [] } = o;
  const lod = new THREE.LOD(); lod.name = (group.name || 'landmark') + ' LOD'; lod.position.set(center[0], 0, center[1]);
  const near = new THREE.Group(), far = new THREE.Group(); near.position.set(-center[0], 0, -center[1]); far.position.copy(near.position);
  while (group.children.length) near.add(group.children[0]);
  const addFar = (m) => { const f = new THREE.Mesh(m.geometry, m.material); f.name = m.name + '~far'; f.castShadow = m.castShadow; f.receiveShadow = false; f.matrixAutoUpdate = false; f.matrix.copy(m.matrix); far.add(f); };
  for (const k of farKeys) if (meshes[k]) addFar(meshes[k]);
  for (const m of extraFar) addFar(m);
  lod.addLevel(near, 0); lod.addLevel(far, dist);
  group.add(lod);
  return lod;
}

export function concreteTex(key = 'concrete', o = {}) {
  return cached('conc:' + key, () => {
    const { base = '#b9b6ae', seed = 9, lines = 0, tile = [4, 4], speck = 0.2 } = o;
    const W = 256, c = mkCanvas(W, W), g = c.getContext('2d'); const rnd = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 90; i++) { const x = rnd() * W, y = rnd() * W, r = 8 + rnd() * 40; const grd = g.createRadialGradient(x, y, 0, x, y, r); const v = rnd() < 0.5 ? '255,255,255' : '0,0,0'; grd.addColorStop(0, `rgba(${v},0.06)`); grd.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grd; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    speckle(g, W, W, 5000, 1.2, speck, rnd);
    if (lines) { g.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 0; k < lines; k++) { g.fillRect(0, (k / lines) * W, W, 1.5); g.fillRect((k / lines) * W, 0, 1.5, W); } }
    return { map: finish(c, { size: tile }) };
  });
}

// window glass textures, UV 0..1 over the opening. Returns { map, emi }.
export function windowTex(kind) {
  return cached('win:' + kind, () => {
    const W = 256, Hh = 512;
    const c = mkCanvas(W, Hh), g = c.getContext('2d'), e = mkCanvas(W, Hh), eg = e.getContext('2d');
    const rnd = rng(kind.length * 31 + 7);
    // glass: a dim room seen through the pane (ceiling darker, floor/back wall warmer), a soft sky reflection
    // fading down the pane, a faint tree-line band, and a diagonal sheen; panes vary slightly in tone
    const glass = (x, y, w, h) => {
      const k = 0.85 + rnd() * 0.3;
      const room = g.createLinearGradient(x, y, x, y + h);
      room.addColorStop(0, rgb(34 * k, 36 * k, 40 * k)); room.addColorStop(0.55, rgb(52 * k, 48 * k, 44 * k)); room.addColorStop(1, rgb(70 * k, 60 * k, 50 * k));
      g.fillStyle = room; g.fillRect(x, y, w, h);
      const sky = g.createLinearGradient(x, y, x + w * 0.25, y + h);
      sky.addColorStop(0, 'rgba(170,196,220,0.62)'); sky.addColorStop(0.42, 'rgba(120,146,168,0.32)'); sky.addColorStop(0.62, 'rgba(70,92,70,0.22)'); sky.addColorStop(1, 'rgba(40,50,45,0.05)');
      g.fillStyle = sky; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); g.moveTo(x + w * 0.1, y + h); g.lineTo(x + w * 0.38, y + h); g.lineTo(x + w * 0.82, y); g.lineTo(x + w * 0.54, y); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, y, w, Math.max(2, h * 0.04)); // shadow of the rail above
    };
    // drapes gathered at both sides of an opening (cream / sage / burgundy), translucent warm at night
    const drapes = (x, y, w, h) => {
      const cols = ['226,214,190', '176,184,160', '132,58,52', '214,204,182'];
      const c0 = cols[Math.floor(rnd() * cols.length)], dw = w * (0.16 + rnd() * 0.08);
      for (const [dx, dir] of [[x, 1], [x + w - dw, -1]]) {
        for (let i = 0; i < 5; i++) { const t = i / 5; g.fillStyle = `rgba(${c0},${0.78 + (i % 2) * 0.12})`; g.fillRect(dx + t * dw, y, dw / 5 + 0.5, h); }
        eg.fillStyle = 'rgba(120,70,30,0.55)'; eg.fillRect(dx, y, dw, h);
        void dir;
      }
    };
    const lit = (x, y, w, h, warm = true) => {
      const grd = eg.createLinearGradient(x, y, x, y + h);
      const a = warm ? [255, 214, 150] : [235, 240, 255];
      const k = 0.75 + rnd() * 0.25;
      grd.addColorStop(0, rgb(a[0] * k * 0.85, a[1] * k * 0.85, a[2] * k * 0.85)); grd.addColorStop(1, rgb(a[0] * k, a[1] * k, a[2] * k));
      eg.fillStyle = grd; eg.fillRect(x, y, w, h);
    };
    g.fillStyle = '#000'; eg.fillStyle = '#000'; eg.fillRect(0, 0, W, Hh);
    if (kind === 'sash') {
      const fr = '#ece6d8', f = 14;
      g.fillStyle = fr; g.fillRect(0, 0, W, Hh);
      const panes = (y0, y1) => {
        const cols = 3, rows = 2, mw = 5;
        const pw = (W - 2 * f - (cols - 1) * mw) / cols, ph = (y1 - y0 - (rows - 1) * mw) / rows;
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
          const x = f + i * (pw + mw), y = y0 + j * (ph + mw); glass(x, y, pw, ph); lit(x, y, pw, ph);
        }
      };
      panes(f, Hh / 2 - 6); panes(Hh / 2 + 6, Hh - f);
      // roller blind part-way down the upper sash, drapes either side seen through the muntins
      g.fillStyle = 'rgba(232,224,204,0.88)'; g.fillRect(f, f, W - 2 * f, Hh * 0.17);
      g.fillStyle = 'rgba(120,110,90,0.6)'; g.fillRect(f, f + Hh * 0.17 - 3, W - 2 * f, 3);
      eg.fillStyle = 'rgba(150,110,60,0.9)'; eg.fillRect(f, f, W - 2 * f, Hh * 0.17);
      g.save(); g.beginPath(); for (const [y0, y1] of [[f, Hh / 2 - 6], [Hh / 2 + 6, Hh - f]]) g.rect(f, y0, W - 2 * f, y1 - y0); g.clip();
      drapes(f, f + Hh * 0.17, W - 2 * f, Hh - 2 * f - Hh * 0.17); g.restore();
      // re-draw the muntins over the drapes, and the thicker meeting rail
      g.fillStyle = fr; const pw = (W - 2 * f - 10) / 3;
      for (const i of [1, 2]) g.fillRect(f + i * pw + (i - 1) * 5, f, 5, Hh - 2 * f);
      g.fillRect(0, Hh / 2 - 9, W, 18);
      for (const [y0, y1] of [[f, Hh / 2 - 6], [Hh / 2 + 6, Hh - f]]) g.fillRect(f, y0 + (y1 - y0 - 5) / 2, W - 2 * f, 5);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, Hh / 2 + 9, W, 3);
    } else if (kind === 'leaded') {
      const stone = '#d4c9ae';
      g.fillStyle = stone; g.fillRect(0, 0, W, Hh);
      const m = 16, mul = 14, tr = Hh * 0.62;
      const lights = [[m, (W - mul) / 2 - m / 2], [(W + mul) / 2 - m / 2 + m / 2, W - m]];
      for (const [x0, x1] of lights) for (const [y0, y1] of [[m, tr - 6], [tr + 6, Hh - m]]) {
        const w = x1 - x0, h = y1 - y0;
        const grd = g.createLinearGradient(x0, y0, x0, y1); grd.addColorStop(0, '#7f9188'); grd.addColorStop(1, '#3a4741');
        g.fillStyle = grd; g.fillRect(x0, y0, w, h); lit(x0, y0, w, h);
        // stained accents
        for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '190,150,70' : '120,40,40'},0.25)`; g.fillRect(x0 + rnd() * w, y0 + rnd() * h, 10, 12); eg.fillStyle = 'rgba(255,170,90,0.4)'; eg.fillRect(x0 + rnd() * w, y0 + rnd() * h, 10, 12); }
        // diamond leading
        g.strokeStyle = 'rgba(30,30,30,0.85)'; eg.strokeStyle = 'rgba(0,0,0,0.9)'; g.lineWidth = eg.lineWidth = 1.5;
        const s = 22;
        for (let k = -h; k < w + h; k += s) {
          for (const ctx2 of [g, eg]) {
            ctx2.save(); ctx2.beginPath(); ctx2.rect(x0, y0, w, h); ctx2.clip();
            ctx2.beginPath(); ctx2.moveTo(x0 + k, y0); ctx2.lineTo(x0 + k + h * 0.6, y0 + h); ctx2.moveTo(x0 + k, y0); ctx2.lineTo(x0 + k - h * 0.6, y0 + h); ctx2.stroke(); ctx2.restore();
          }
        }
      }
    } else if (kind === 'curtain' || kind === 'storefront') {
      // 2 x 4 panes of a curtain wall bay, thin dark mullions
      const mul = kind === 'curtain' ? 6 : 9; const cols = 2, rows = kind === 'curtain' ? 3 : 2;
      g.fillStyle = '#2b3034'; g.fillRect(0, 0, W, Hh);
      const pw = (W - mul) / cols, ph = (Hh - mul) / rows;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const x = mul / 2 + i * pw + mul / 2, y = mul / 2 + j * ph + mul / 2, w = pw - mul, h = ph - mul;
        const grd = g.createLinearGradient(x, y, x + w * 0.4, y + h);
        grd.addColorStop(0, '#9fbccc'); grd.addColorStop(0.5, '#56778a'); grd.addColorStop(1, '#2d4250');
        g.fillStyle = grd; g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(x + w * 0.15, y, w * 0.18, h);
        if (rnd() < 0.82) lit(x, y, w, h, rnd() < 0.6);
      }
    } else if (kind === 'door') {
      g.fillStyle = '#3b2618'; g.fillRect(0, 0, W, Hh);
      for (const x of [16, W / 2 + 8]) for (let j = 0; j < 3; j++) {
        g.fillStyle = '#2a1a10'; g.fillRect(x, 20 + j * 160, W / 2 - 24, 140); g.fillStyle = '#4a3020'; g.fillRect(x + 6, 26 + j * 160, W / 2 - 36, 128);
      }
      g.fillStyle = '#c9a54a'; g.fillRect(W / 2 - 10, Hh * 0.5, 6, 30); g.fillRect(W / 2 + 4, Hh * 0.5, 6, 30);
      eg.fillStyle = '#000'; eg.fillRect(0, 0, W, Hh);
    }
    const map = finish(c), emi = finish(e);
    return { map, emi };
  });
}

// text/lettering texture (transparent background unless bg given)
export function textTex(key, lines, o = {}) {
  return cached('text:' + key, () => {
    const { w = 1024, h = 128, font = 'bold 84px Georgia, serif', color = PURDUE_GOLD, bg = null, stroke = null, sw = 4, spacing = 0, align = 'center', shadow = null } = o;
    const c = mkCanvas(w, h), g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    const arr = Array.isArray(lines) ? lines : [lines];
    g.font = font; g.textAlign = align; g.textBaseline = 'middle';
    try { g.letterSpacing = spacing + 'px'; } catch { /* old browsers */ }
    arr.forEach((t, i) => {
      const y = (h / arr.length) * (i + 0.5); const x = align === 'center' ? w / 2 : align === 'left' ? 10 : w - 10;
      if (shadow) { g.fillStyle = shadow; g.fillText(t, x + 3, y + 3); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = sw; g.strokeText(t, x, y); }
      g.fillStyle = color; g.fillText(t, x, y);
    });
    const t = finish(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  });
}

// custom canvas texture (cached), draw(g, w, h)
export function customTex(key, w, h, draw, o = {}) {
  return cached('custom:' + key, () => { const c = mkCanvas(w, h); draw(c.getContext('2d'), w, h, rng(key.length * 13 + 1)); const t = finish(c, o); if (o.clamp) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; });
}

// ------------------------------------------------------------------ materials
const M = {};
const NIGHT = []; // [material, dayIntensity, nightIntensity]
export function nightMat(m, day, night) { NIGHT.push([m, day, night]); return m; }
const NIGHT_FN = new Set();
export function onNight(fn) { NIGHT_FN.add(fn); return fn; }
// opacity driven by night (additive light cones etc.); hidden by day
export function nightOpacity(m, max) { return onNight((n) => { m.opacity = max * n; m.visible = n > 0.02; }); }
let _lastN = -1;
export function updateNight(ctx) {
  const n = ctx?.uniforms?.uNight?.value ?? 0;
  if (n === _lastN) return; _lastN = n;
  for (const [m, d, k] of NIGHT) m.emissiveIntensity = d + (k - d) * n;
  for (const fn of NIGHT_FN) fn(n);
}

// ---- weather + night facade wash, injected into MeshStandardMaterial via onBeforeCompile
//  * snow: whitens up-facing surfaces (world normal y) scaled by uSnow (noisy edge)
//  * wet: darkens albedo + lowers roughness, strongest on up-facing surfaces, scaled by uWet
//  * wash: warm floodlight gradient up vertical walls from the ground at night (uNight), with light pools
const WX_FRAG_SURF = `#include <metalnessmap_fragment>
  {
    float upB = clamp( vWNB.y, 0.0, 1.0 );
    float wetB = uWetB * uWetKB * ( 0.35 + 0.65 * upB );
    diffuseColor.rgb *= 1.0 - 0.42 * wetB;
    // subtle large-scale tone variation + ground grime on walls (weathering)
    float lvB = sin( vWPB.x * 0.071 + vWPB.y * 0.05 ) * sin( vWPB.z * 0.063 - vWPB.x * 0.031 ) + 0.5 * sin( vWPB.x * 0.23 + vWPB.z * 0.19 );
    diffuseColor.rgb *= 1.0 + 0.055 * lvB * uGrimeKB;
    float grB = ( 1.0 - smoothstep( 0.0, 1.4, vWPB.y ) ) * ( 1.0 - abs( vWNB.y ) );
    diffuseColor.rgb *= 1.0 - 0.22 * grB * uGrimeKB;
    float stColB = fract( sin( floor( vUvB.x * 2.3 ) * 91.7 + 3.1 ) * 4375.85 );
    float stB = step( 0.55, stColB ) * pow( 1.0 - fract( ( vWPB.y + 0.4 ) / 3.9 ), 2.0 ) * ( 1.0 - abs( vWNB.y ) );
    diffuseColor.rgb *= ( 1.0 - 0.1 * stB * uGrimeKB ) * ( 1.0 - 0.18 * max( 0.0, - vWNB.y ) * uGrimeKB );
    roughnessFactor = mix( roughnessFactor, 0.1, wetB * 0.85 );
    float nB = fract( sin( dot( floor( vWPB.xz * 1.7 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    float snowB = uSnowB * uSnowKB * smoothstep( 0.4 + 0.15 * nB, 0.75, vWNB.y );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.92, 0.94, 0.97 ), snowB );
    roughnessFactor = mix( roughnessFactor, 0.85, snowB );
    metalnessFactor = mix( metalnessFactor, 0.0, snowB );
  }`;
const WX_FRAG_EMI = `#include <emissivemap_fragment>
  {
    float sideB = 1.0 - abs( vWNB.y );
    float poolB = 0.55 + 0.45 * cos( vWPB.x * 0.75 ) * cos( vWPB.z * 0.75 );
    float hB = 1.0 - smoothstep( 0.0, uWashHB, vWPB.y );
    totalEmissiveRadiance += uWashColB * diffuseColor.rgb * ( uNightB * uWashB * sideB * poolB * hB * hB );
  }`;
const PH_TBN_GLSL = `
mat3 phTBNB( vec3 eyePos, vec3 N, vec2 uv ) {
  vec3 q0 = dFdx( eyePos ), q1 = dFdy( eyePos ); vec2 st0 = dFdx( uv ), st1 = dFdy( uv );
  vec3 q1perp = cross( q1, N ), q0perp = cross( N, q0 );
  vec3 T = q1perp * st0.x + q0perp * st1.x, B = q1perp * st0.y + q0perp * st1.y;
  float det = max( dot( T, T ), dot( B, B ) ); float sc = det == 0.0 ? 0.0 : inversesqrt( det );
  return mat3( T * sc, B * sc, N );
}`;
// photo-scanned set (js/world/photo.js) sampled at real scale through the geometry's metre UVs; procedural fallback
// while the set is not loaded (headless harness, failed fetch). 3 samples: colour, packed rah, normal (high only).
function photoSurf(K, L) {
  return `
  float phOnB = 0.0; vec2 phUvB = vUvB / uPhTileB;
  if ( u${K}On > 0.5 ) {
    phOnB = 1.0;
    vec3 pc_ = phTC( ${L}, phUvB ).rgb;
    float pl_ = dot( pc_, vec3( 0.2126, 0.7152, 0.0722 ) );
    pc_ = mix( vec3( pl_ ), pc_, 1.0 - uPhDesatB ) * uPhTintB * diffuse;
    vec3 rah_ = phTR( ${L}, phUvB ).rgb;
    diffuseColor.rgb = pc_ * mix( 1.0, rah_.g, uPhAOB );
    roughnessFactor = mix( uPhRoughB.x, uPhRoughB.y, rah_.r );
  }`;
}
function photoNorm(K, L) {
  return `#include <normal_fragment_maps>
  if ( phOnB > 0.5 && uPHQ > 0.5 ) {
    vec3 pn_ = phTN( ${L}, phUvB ).rgb * 2.0 - 1.0; pn_.xy *= uPhNrmB;
    normal = normalize( phTBNB( - vViewPosition, nonPerturbedNormal, phUvB ) * pn_ );
  }`;
}
export function weatherize(ctx, mat, o = {}) {
  if (!mat || mat.userData.wxB) return mat;
  const { wash = 0, washH = 13, washCol = '#ffcb8e', snow = 1, wet = 1, grime = 1, photo = null } = o;
  const U = ctx?.uniforms || {};
  const u = { uWashB: { value: wash }, uWashHB: { value: washH }, uWashColB: { value: new THREE.Color(washCol) }, uSnowKB: { value: snow }, uWetKB: { value: wet }, uGrimeKB: { value: grime } };
  let K = null, L = null, maps = 'CR';
  if (photo && PH_LAYER[photo.set] !== undefined) {
    K = photo.set[0].toUpperCase() + photo.set.slice(1); L = 'PH_' + photo.set.toUpperCase();
    maps = PHQ.value > 0.5 ? 'CNR' : 'CR'; // shared texture arrays: <= 3 photo samplers; normal array only on high
    Object.assign(u, photoArrayUniforms([photo.set], maps), {
      uPhTileB: { value: new THREE.Vector2(...(photo.tile || [2, 2])) }, uPhTintB: { value: new THREE.Vector3(...(photo.tint || [1, 1, 1])) },
      uPhDesatB: { value: photo.desat ?? 0 }, uPhNrmB: { value: photo.nrm ?? 1 }, uPhAOB: { value: photo.ao ?? 0.7 }, uPhRoughB: { value: new THREE.Vector2(...(photo.rough || [0.6, 0.97])) },
    });
  }
  mat.userData.wxB = u;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r);
    sh.uniforms.uSnowB = U.uSnow || { value: 0 }; sh.uniforms.uWetB = U.uWet || { value: 0 }; sh.uniforms.uNightB = U.uNight || { value: 0 };
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWNB;\nvarying vec3 vWPB;\nvarying vec2 vUvB;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWNB = normalize( mat3( modelMatrix ) * objectNormal );')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPB = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvUvB = uv;');
    let pars = '#include <common>\nvarying vec3 vWNB;\nvarying vec3 vWPB;\nvarying vec2 vUvB;\nuniform float uSnowB, uWetB, uNightB, uWashB, uWashHB, uSnowKB, uWetKB, uGrimeKB;\nuniform vec3 uWashColB;';
    if (K) pars += '\n' + photoArrayPars([photo.set], maps) + 'uniform vec2 uPhTileB, uPhRoughB; uniform vec3 uPhTintB; uniform float uPhDesatB, uPhNrmB, uPhAOB;' + PH_TBN_GLSL;
    let fs = sh.fragmentShader.replace('#include <common>', pars)
      .replace('#include <metalnessmap_fragment>', K ? WX_FRAG_SURF.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>' + photoSurf(K, L)) : WX_FRAG_SURF)
      .replace('#include <emissivemap_fragment>', WX_FRAG_EMI);
    if (K && maps.includes('N')) fs = fs.replace('#include <normal_fragment_maps>', photoNorm(K, L));
    sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => 'wxB4' + (K || '') + maps + (prev && prev !== THREE.Material.prototype.onBeforeCompile ? 'p' : '');
  return mat;
}
const std = (o) => new THREE.MeshStandardMaterial(o);
const nscale = (s) => new THREE.Vector2(s, s);

// photo-set parameters (tint is relative to the scanned set; diffuse colour of the material multiplies too)
export const PHOTO = {
  brick: { set: 'brick', tile: [2.05, 1.65], tint: [1.08, 0.94, 0.86], rough: [0.7, 0.97] },
  limestone: { set: 'limestone', tile: [5.4, 3.6], desat: 0.55, tint: [1.2, 1.12, 0.94], nrm: 0.75, rough: [0.6, 0.92] },
  concrete: { set: 'concrete', tile: [3.0, 3.0], desat: 0.5, tint: [0.95, 0.95, 0.94], nrm: 0.6, rough: [0.75, 0.98] },
  rooftile: { set: 'rooftile', tile: [3.0, 2.7], tint: [1.0, 1.0, 1.0], rough: [0.55, 0.85] },
  slate: { set: 'slate', tile: [2.5, 2.5], desat: 0.7, tint: [2.0, 2.15, 2.4], nrm: 0.9, rough: [0.45, 0.75] },
  pavers: { set: 'pavers', tile: [2.4, 2.4], tint: [1.0, 1.0, 1.0], rough: [0.75, 0.95] },
};
export function getMats(ctx) {
  if (M._ready) return M;
  loadPhotoTextures(ctx); // idempotent; the world build normally started it already
  ANISO = ctx?.quality?.anisotropy || 8;
  const brick = brickTex('purdue', { base: '#9d4b2f', vary: 24, dark: 0.07 });
  M.brick = std({ map: brick.map, normalMap: brick.normal, normalScale: nscale(0.9), roughness: 0.9 });
  const brick2 = brickTex('dark', { base: '#7a3b2b', vary: 30, dark: 0.14, seed: 21 });
  M.brickDark = std({ map: brick2.map, normalMap: brick2.normal, normalScale: nscale(0.9), roughness: 0.9 });
  const brick3 = brickTex('modern', { base: '#94503a', vary: 14, dark: 0.03, seed: 33, mortar: '#9d968c' });
  M.brickModern = std({ map: brick3.map, normalMap: brick3.normal, normalScale: nscale(0.6), roughness: 0.85 });
  const lime = limestoneTex('ashlar');
  M.lime = std({ map: lime.map, normalMap: lime.normal, normalScale: nscale(0.7), roughness: 0.82 });
  const limeS = limestoneTex('smooth', { joints: false, seed: 4, tile: [2, 2] });
  M.limeSmooth = std({ map: limeS.map, normalMap: limeS.normal, normalScale: nscale(0.4), roughness: 0.7 });
  const slate = slateTex('slate');
  M.slate = std({ map: slate.map, normalMap: slate.normal, normalScale: nscale(1.0), roughness: 0.78, metalness: 0.05 });
  const cop = seamTex('copper');
  M.copper = std({ map: cop.map, normalMap: cop.normal, roughness: 0.6, metalness: 0.25 });
  const zinc = seamTex('zinc', { base: '#6d737a', alt: '#5d636a', streak: 'rgba(30,30,35,0.2)', seam: 'rgba(255,255,255,0.25)' });
  M.zinc = std({ map: zinc.map, normalMap: zinc.normal, roughness: 0.5, metalness: 0.55 });
  const silver = seamTex('silver', { base: '#d9dde0', alt: '#c8cdd1', streak: 'rgba(120,130,140,0.15)', seam: 'rgba(255,255,255,0.7)', pitch: 1.2, tile: [4.8, 4.8] });
  M.silver = std({ map: silver.map, normalMap: silver.normal, roughness: 0.32, metalness: 0.75 });
  const memb = concreteTex('membrane', { base: '#8d8a84', tile: [6, 6], speck: 0.15 });
  M.roofFlat = std({ map: memb.map, roughness: 0.95 });
  const conc = concreteTex('concrete');
  M.concrete = std({ map: conc.map, roughness: 0.92 });
  const concL = concreteTex('concreteLight', { base: '#cfccc4', seed: 2, lines: 4 });
  M.concreteLight = std({ map: concL.map, roughness: 0.9 });
  const pave = concreteTex('paving', { base: '#c2bcb0', seed: 12, lines: 8, tile: [4, 4] });
  M.paving = std({ map: pave.map, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.granite = std({ color: '#8e8a86', roughness: 0.55 });
  M.metalDark = std({ color: '#2c2f33', roughness: 0.45, metalness: 0.7 });
  M.metal = std({ color: '#9aa1a8', roughness: 0.35, metalness: 0.85 });
  M.black = std({ color: '#151515', roughness: 0.55, metalness: 0.2 });
  M.gold = std({ color: PURDUE_GOLD, roughness: 0.35, metalness: 0.75 });
  M.goldPaint = std({ color: PURDUE_GOLD, roughness: 0.55, metalness: 0.1 });
  M.bronze = std({ color: '#6f4f2c', roughness: 0.38, metalness: 0.85 });
  M.wood = std({ color: '#4a2f1e', roughness: 0.7 });
  M.white = std({ color: '#f2f0ea', roughness: 0.6 });
  for (const kind of ['sash', 'leaded', 'curtain', 'storefront']) {
    const t = windowTex(kind);
    const base = { map: t.map, emissiveMap: t.emi, emissive: new THREE.Color('#ffffff'), roughness: kind === 'leaded' ? 0.22 : 0.05, metalness: kind === 'curtain' ? 0.5 : 0.35, envMapIntensity: 1.0 };
    M[kind + 'Lit'] = nightMat(std(base), 0, kind === 'leaded' ? 1.6 : 1.25);
    M[kind + 'Dim'] = nightMat(std(base), 0, 0.12);
  }
  const door = windowTex('door');
  M.door = std({ map: door.map, roughness: 0.6 });
  // warm lamp glass (lanterns, sconces)
  M.lamp = nightMat(std({ color: '#fff3d6', emissive: new THREE.Color('#ffd28a'), roughness: 0.3 }), 0.05, 2.5);
  // extra materials for night architecture lighting
  M.limeUplit = std({ map: limeS.map, normalMap: limeS.normal, normalScale: nscale(0.4), roughness: 0.7 });
  M.lantern = nightMat(std({ color: '#2e2418', emissive: new THREE.Color('#ffb257'), roughness: 0.6 }), 0, 1.9);
  M.goldGlow = nightMat(std({ color: PURDUE_GOLD, emissive: new THREE.Color('#ffc65c'), roughness: 0.35, metalness: 0.6 }), 0, 1.7);
  const ct = windowTex('curtain');
  M.curtainGrand = nightMat(std({ map: ct.map, emissiveMap: ct.emi, emissive: new THREE.Color('#ffffff'), roughness: 0.08, metalness: 0.4 }), 0, 2.3);
  M.frame = std({ color: '#ebe5d6', roughness: 0.5 });
  // terracotta barrel-tile roofs (Hovde, Elliott), copper-tan standing seam (Mackey dome),
  // rust-red metal panels (Armstrong prow), cream metal fascia
  const tile = tileTex('terracotta');
  M.tile = std({ map: tile.map, normalMap: tile.normal, normalScale: nscale(1.2), roughness: 0.72 });
  const ctan = seamTex('copperTan', { base: '#c09468', alt: '#b0855c', streak: 'rgba(90,60,35,0.18)', seam: 'rgba(255,240,215,0.5)', pitch: 0.9, tile: [5.4, 5.4] });
  M.copperTan = std({ map: ctan.map, normalMap: ctan.normal, roughness: 0.42, metalness: 0.6 });
  M.rustPanel = std({ map: panelTex('rust'), roughness: 0.48, metalness: 0.45, side: THREE.DoubleSide });
  M.fascia = std({ color: '#ddd0b2', roughness: 0.55, metalness: 0.15 });
  weatherize(ctx, M.tile, { photo: PHOTO.rooftile });
  for (const k of ['copperTan', 'rustPanel']) weatherize(ctx, M[k]);
  weatherize(ctx, M.fascia, { wash: 0.9 });
  // weather + facade wash on every opaque architectural material
  const W = (k, o) => weatherize(ctx, M[k], o);
  // photo sets at real scale (brick tile 2.05 x 1.65 m = 24 courses; limestone ashlar 0.9 x 0.6 m blocks),
  // tinted to Purdue's warm orange-red brick and warm-cream Indiana limestone
  W('brick', { wash: 0.85, photo: PHOTO.brick });
  W('brickDark', { wash: 0.85, photo: { ...PHOTO.brick, tint: [0.76, 0.64, 0.62] } });
  W('brickModern', { wash: 0.85, photo: { ...PHOTO.brick, tint: [0.94, 0.8, 0.78], desat: 0.1 } });
  W('lime', { wash: 0.6, photo: PHOTO.limestone });
  W('limeSmooth', { wash: 0.6, photo: { ...PHOTO.limestone, tile: [7.2, 4.8], nrm: 0.4 } });
  W('limeUplit', { wash: 1.7, washH: 14, photo: { ...PHOTO.limestone, tile: [7.2, 4.8], nrm: 0.4 } });
  W('concrete', { wash: 0.35, photo: PHOTO.concrete });
  W('concreteLight', { wash: 0.35, photo: { ...PHOTO.concrete, tint: [1.2, 1.18, 1.14] } });
  W('granite', { wash: 0.35, photo: { ...PHOTO.concrete, tint: [1.0, 1.0, 1.0], rough: [0.35, 0.6] } });
  for (const k of ['white', 'frame']) W(k, { wash: 0.35 });
  W('slate', { photo: PHOTO.slate }); W('paving', { photo: PHOTO.pavers }); W('roofFlat', { photo: { set: 'gravel', tile: [2.2, 2.2], tint: [1.6, 1.55, 1.5], rough: [0.85, 1.0] } });
  for (const k of ['copper', 'zinc', 'silver', 'metalDark', 'metal', 'black', 'gold', 'goldPaint', 'bronze', 'wood', 'door']) W(k);
  M._ready = true;
  return M;
}

// ------------------------------------------------------------------ geometry primitives
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

export function xform(g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _m4.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
  g.applyMatrix4(_m4); return g;
}
export function boxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv;
  const s = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * s[f][0], uv.getY(k) * s[f][1]); }
  return g;
}
export function cylGeo(rt, rb, h, seg = 16, open = false) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open); const uv = g.attributes.uv; const C = Math.PI * (rt + rb);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * C, uv.getY(i) * h);
  return g;
}
export function latheGeo(profile, seg = 16) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  const g = new THREE.LatheGeometry(pts, seg); const uv = g.attributes.uv;
  const maxR = Math.max(...profile.map((p) => p[0])), H = profile[profile.length - 1][1] - profile[0][1];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * maxR, uv.getY(i) * Math.abs(H));
  return g;
}
// planar polygon face from 3D points (fan). `hint` = desired normal direction (flips winding if needed)
export function polyFace(pts, hint = null) {
  const n = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; n.x += (a[1] - b[1]) * (a[2] + b[2]); n.y += (a[2] - b[2]) * (a[0] + b[0]); n.z += (a[0] - b[0]) * (a[1] + b[1]); }
  n.normalize();
  let P = pts;
  if (hint && n.x * hint[0] + n.y * hint[1] + n.z * hint[2] < 0) { P = pts.slice().reverse(); n.negate(); }
  // tangent: horizontal direction in plane (or x if face is horizontal)
  const t = new THREE.Vector3(-n.z, 0, n.x); if (t.lengthSq() < 1e-6) t.set(1, 0, 0); t.normalize();
  const bt = new THREE.Vector3().crossVectors(n, t).normalize();
  const pos = [], nor = [], uv = [];
  const o = P[0];
  const push = (p) => { pos.push(p[0], p[1], p[2]); nor.push(n.x, n.y, n.z); const dx = p[0] - o[0], dy = p[1] - o[1], dz = p[2] - o[2]; uv.push(dx * t.x + dy * t.y + dz * t.z, dx * bt.x + dy * bt.y + dz * bt.z); };
  for (let i = 1; i < P.length - 1; i++) { push(P[0]); push(P[i]); push(P[i + 1]); }
  return geoFrom(pos, nor, uv);
}
export function geoFrom(pos, nor, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
// box beam from p0 to p1 ([x,y,z]) with cross-section w (horizontal-ish) x h
export function beamGeo(p0, p1, w, h) {
  const a = new THREE.Vector3(...p0), c = new THREE.Vector3(...p1); const L = a.distanceTo(c);
  const g = boxGeo(w, h, L); const m = new THREE.Matrix4();
  const dir = c.clone().sub(a).normalize(); const up = Math.abs(dir.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  m.lookAt(a, c, up); m.setPosition(a.add(c).multiplyScalar(0.5));
  return g.applyMatrix4(m);
}
// matrix for a facade frame: origin (x,y,z), outward normal (nx,nz). Local X runs along the wall, Z outward.
export function frameM(x, y, z, nx, nz) {
  const m = new THREE.Matrix4();
  m.makeBasis(new THREE.Vector3(nz, 0, -nx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz));
  m.setPosition(x, y, z); return m;
}

// ------------------------------------------------------------------ bucket (merge per material)
function prep(g) {
  let n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
  if (!n.attributes.normal) n.computeVertexNormals();
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  n.morphAttributes = {}; n.clearGroups();
  return n;
}
export class Bucket {
  constructor() { this.L = new Map(); }
  add(key, g, m = null) {
    if (Array.isArray(g)) { g.forEach((x) => this.add(key, x, m)); return g; }
    if (m) g.applyMatrix4(m); let l = this.L.get(key); if (!l) this.L.set(key, (l = [])); l.push(g); return g; }
  box(key, x, y, z, w, h, d, ry = 0, m = null) { return this.add(key, xform(boxGeo(w, h, d), x, y, z, ry), m); }
  cyl(key, x, y, z, rt, rb, h, seg = 16, m = null) { return this.add(key, xform(cylGeo(rt, rb, h, seg), x, y + h / 2, z), m); }
  build(group, mats, opts = {}) {
    const noCast = new Set(opts.noCast || []); const meshes = {};
    for (const [key, list] of this.L) {
      if (!list.length) continue;
      const mat = mats[key]; if (!mat) throw new Error('Bucket: no material ' + key);
      const geos = list.map(prep);
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat); mesh.name = key;
      mesh.castShadow = !noCast.has(key); mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      group.add(mesh); meshes[key] = mesh;
    }
    this.L.clear();
    return meshes;
  }
}

// ------------------------------------------------------------------ polygons ([[x,z],...])
export function toLocal(flat, ox, oz, a) {
  const c = Math.cos(a), s = Math.sin(a), P = [];
  for (let i = 0; i < flat.length; i += 2) { const dx = flat[i] - ox, dz = flat[i + 1] - oz; P.push([dx * c + dz * s, -dx * s + dz * c]); }
  return P;
}
export function toWorld(P, ox, oz, a) {
  const c = Math.cos(a), s = Math.sin(a), out = [];
  for (const [x, z] of P) out.push(ox + x * c - z * s, oz + x * s + z * c);
  return out;
}
export function area2(P) { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s; }
export function cleanPoly(P, eps = 0.15) {
  const out = [];
  for (const p of P) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > eps) out.push(p); }
  while (out.length > 3 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= eps) out.pop();
  // drop collinear points
  const res = [];
  for (let i = 0; i < out.length; i++) {
    const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (l > 0 && Math.abs(cr) / l < 0.02) continue;
    res.push(b);
  }
  return res.length >= 3 ? res : out;
}
// orientation such that the outward normal of edge a->b is (-dz, dx)
export function orientOut(P) { return area2(P) > 0 ? P.slice().reverse() : P.slice(); }
export function edgesOf(P) {
  const E = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length]; const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const d = [dx / len, dz / len];
    E.push({ i, a, b, len, d, n: [-d[1], d[0]], mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] });
  }
  return E;
}
export function pointInPoly(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
export function offsetPoly(P, d) {
  const n = P.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n];
    let d1x = b[0] - a[0], d1z = b[1] - a[1]; let l = Math.hypot(d1x, d1z) || 1; d1x /= l; d1z /= l;
    let d2x = c[0] - b[0], d2z = c[1] - b[1]; l = Math.hypot(d2x, d2z) || 1; d2x /= l; d2z /= l;
    const n1 = [-d1z, d1x], n2 = [-d2z, d2x];
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1]; const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) { mx = n1[0]; mz = n1[1]; } else { mx /= ml; mz /= ml; }
    let k = d / Math.max(0.25, mx * n1[0] + mz * n1[1]);
    if (Math.abs(k) > 3 * Math.abs(d)) k = 3 * d * Math.sign(k);
    out.push([b[0] + mx * k, b[1] + mz * k]);
  }
  return out;
}
// clip polygon by half-plane (axis 'x'|'z', keep >= c when keepGreater)
export function clipHalf(P, ax, c, keepGreater) {
  const k = ax === 'x' ? 0 : 1; const ins = (p) => (keepGreater ? p[k] >= c : p[k] <= c); const out = [];
  for (let i = 0; i < P.length; i++) {
    const A = P[i], B = P[(i + 1) % P.length], ia = ins(A), ib = ins(B);
    if (ia) out.push(A);
    if (ia !== ib) { const t = (c - A[k]) / (B[k] - A[k]); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
  }
  return out;
}
// vertical strip following an open polyline Q (u = 0..1 along length), offset `off` along the left normal (-dz,dx)
export function stripAlong(Q, y0, y1, off = 0) {
  const pos = [], nor = [], uv = []; let L = 0; const seg = [];
  for (let i = 0; i < Q.length - 1; i++) { const l = Math.hypot(Q[i + 1][0] - Q[i][0], Q[i + 1][1] - Q[i][1]); seg.push(l); L += l; }
  let u = 0;
  for (let i = 0; i < Q.length - 1; i++) {
    const a = Q[i], bq = Q[i + 1], l = seg[i]; if (l < 1e-6) continue;
    const nx = -(bq[1] - a[1]) / l, nz = (bq[0] - a[0]) / l;
    const A = [a[0] + nx * off, a[1] + nz * off], B = [bq[0] + nx * off, bq[1] + nz * off]; const u0 = u / L, u1 = (u + l) / L;
    const vs = [[A, y0, u0, 0], [B, y0, u1, 0], [B, y1, u1, 1], [A, y0, u0, 0], [B, y1, u1, 1], [A, y1, u0, 1]];
    for (const [p, y, uu, vv] of vs) { pos.push(p[0], y, p[1]); nor.push(nx, 0, nz); uv.push(uu, vv); }
    u += l;
  }
  return geoFrom(pos, nor, uv);
}
// horizontal slab following an open polyline Q, projecting d along the left normal, from y0..y1
export function slabAlong(Q, d, y0, y1) {
  const n = Q.length, O = [];
  for (let i = 0; i < n; i++) {
    const a = Q[Math.max(0, i - 1)], c = Q[Math.min(n - 1, i + 1)]; const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
    O.push([Q[i][0] - (dz / l) * d, Q[i][1] + (dx / l) * d]);
  }
  const out = [wallsGeo(O, y0, y1, false)];
  const top = [], bot = [];
  for (let i = 0; i < n - 1; i++) {
    top.push(polyFace([[Q[i][0], y1, Q[i][1]], [Q[i + 1][0], y1, Q[i + 1][1]], [O[i + 1][0], y1, O[i + 1][1]], [O[i][0], y1, O[i][1]]], [0, 1, 0]));
    bot.push(polyFace([[Q[i][0], y0, Q[i][1]], [Q[i + 1][0], y0, Q[i + 1][1]], [O[i + 1][0], y0, O[i + 1][1]], [O[i][0], y0, O[i][1]]], [0, -1, 0]));
  }
  // end caps
  for (const i of [0, n - 1]) out.push(polyFace([[Q[i][0], y0, Q[i][1]], [O[i][0], y0, O[i][1]], [O[i][0], y1, O[i][1]], [Q[i][0], y1, Q[i][1]]], i === 0 ? [Q[0][0] - Q[1][0], 0, Q[0][1] - Q[1][1]] : [Q[n - 1][0] - Q[n - 2][0], 0, Q[n - 1][1] - Q[n - 2][1]]));
  return out.concat(top, bot);
}
export function bboxOf(P) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
}

// vertical walls along a closed (or open) polyline; normals = (-dz, dx) (outward for orientOut polygons)
export function wallsGeo(P, y0, y1, closed = true, u0 = 0) {
  const pos = [], nor = [], uv = []; let u = u0;
  const n = closed ? P.length : P.length - 1;
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % P.length]; const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const nx = -dz / len, nz = dx / len;
    const A0 = [a[0], y0, a[1]], B0 = [b[0], y0, b[1]], B1 = [b[0], y1, b[1]], A1 = [a[0], y1, a[1]];
    const tri = (p, q, r, up, uq, ur) => { for (const [v, t] of [[p, up], [q, uq], [r, ur]]) { pos.push(...v); nor.push(nx, 0, nz); uv.push(...t); } };
    tri(A0, B0, B1, [u, y0], [u + len, y0], [u + len, y1]); tri(A0, B1, A1, [u, y0], [u + len, y1], [u, y1]);
    u += len;
  }
  return geoFrom(pos, nor, uv);
}
// horizontal cap (with optional holes); up = normal +y
export function capGeo(P, y, up = true, holes = []) {
  const contour = P.map(([x, z]) => new THREE.Vector2(x, z)); const hv = holes.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)));
  const tris = THREE.ShapeUtils.triangulateShape(contour, hv);
  const all = contour.concat(...hv);
  const pos = [], nor = [], uv = [];
  for (const t of tris) {
    let [a, b, c] = t.map((i) => all[i]);
    const cy = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y); // y-component of (b-a)x(c-a) in xz
    if ((cy > 0) !== up) [b, c] = [c, b];
    for (const p of [a, b, c]) { pos.push(p.x, y, p.y); nor.push(0, up ? 1 : -1, 0); uv.push(p.x, -p.y); }
  }
  return geoFrom(pos, nor, uv);
}
export function prismGeos(P, y0, y1, bottom = false) {
  const out = [wallsGeo(P, y0, y1), capGeo(P, y1, true)]; if (bottom) out.push(capGeo(P, y0, false)); return out;
}
// horizontal ring between polygon A (inner) and B (outer, same vertex count) at height y
export function ringGeo(A, B, y, up = true) {
  const pos = [], nor = [], uv = []; const ny = up ? 1 : -1;
  for (let i = 0; i < A.length; i++) {
    const j = (i + 1) % A.length; const q = [A[i], A[j], B[j], B[i]];
    const tri = (p, r, s) => {
      let pts = [p, r, s]; const cy = (pts[1][1] - pts[0][1]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]);
      if ((cy > 0) !== up) pts = [p, s, r];
      for (const v of pts) { pos.push(v[0], y, v[1]); nor.push(0, ny, 0); uv.push(v[0], v[1]); }
    };
    tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]);
  }
  return geoFrom(pos, nor, uv);
}
// projecting band (string course / cornice layer) around polygon P from y0..y1 projecting d
export function bandGeos(P, d, y0, y1) {
  const O = offsetPoly(P, d); const I = offsetPoly(P, -0.05);
  return [wallsGeo(O, y0, y1), ringGeo(I, O, y1, true), ringGeo(I, O, y0, false)];
}
// stacked cornice profile: [[projection, height], ...] bottom -> top
export function corniceGeos(P, y, profile) {
  const out = []; let yy = y;
  for (const [d, h] of profile) { out.push(...bandGeos(P, d, yy, yy + h)); yy += h; }
  return out;
}
// parapet wall flush with P, thickness t, from y0..y1 (+ coping projecting cp)
export function parapetGeos(P, t, y0, y1, cp = 0.08, ch = 0.12) {
  const I = offsetPoly(P, -t);
  const out = [wallsGeo(P, y0, y1), wallsGeo(I.slice().reverse(), y0, y1), ringGeo(I, P, y1, true)];
  if (cp > 0) out.push(...bandGeos(P, cp, y1, y1 + ch), wallsGeo(offsetPoly(I, -cp).reverse(), y1, y1 + ch), ringGeo(offsetPoly(I, -cp), offsetPoly(P, cp), y1 + ch, true));
  return out;
}

// ------------------------------------------------------------------ roofs
// hipped roof over rect centred (cx,cz) with half extents (hx along local x', hz), rotated ry
export function hipRoofGeos(cx, cz, L, W, ry, eaveY, pitch, oh = 0.6) {
  const hx = L / 2 + oh, hz = W / 2 + oh; const rise = hz * Math.tan(pitch); const r = Math.max(0, hx - hz);
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (x, y, z) => [cx + x * c + z * s, y, cz - x * s + z * c];
  const a = P(-hx, eaveY, -hz), b = P(hx, eaveY, -hz), cc = P(hx, eaveY, hz), d = P(-hx, eaveY, hz);
  const r1 = P(-r, eaveY + rise, 0), r2 = P(r, eaveY + rise, 0);
  const up = [0, 1, 0];
  return {
    roof: [polyFace([a, b, r2, r1], up), polyFace([cc, d, r1, r2], up), polyFace([b, cc, r2], up), polyFace([d, a, r1], up)],
    soffit: [polyFace([a, b, cc, d], [0, -1, 0])], rise, ridge: [r1, r2],
  };
}
// gabled roof: ridge along local x' (length L incl. overhang at gables), span W; returns roof planes + gable triangles
export function gableRoofGeos(cx, cz, L, W, ry, eaveY, pitch, oh = 0.5, maxRise = Infinity) {
  const hz = W / 2 + oh; let rise = hz * Math.tan(pitch); const flat = rise > maxRise; if (flat) rise = maxRise;
  const fz = flat ? hz - maxRise / Math.tan(pitch) : 0;
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (x, y, z) => [cx + x * c + z * s, y, cz - x * s + z * c];
  const hx = L / 2; const yR = eaveY + rise;
  const out = { roof: [], gable: [], flat: [], rise };
  out.roof.push(polyFace([P(-hx, eaveY, -hz), P(hx, eaveY, -hz), P(hx, yR, -fz), P(-hx, yR, -fz)], [0, 1, 0]));
  out.roof.push(polyFace([P(hx, eaveY, hz), P(-hx, eaveY, hz), P(-hx, yR, fz), P(hx, yR, fz)], [0, 1, 0]));
  if (flat) out.flat.push(polyFace([P(-hx, yR, -fz), P(hx, yR, -fz), P(hx, yR, fz), P(-hx, yR, fz)], [0, 1, 0]));
  // gable walls (inset by oh at ends so they sit on the wall line), from eave to ridge
  const gx = hx - oh * 0.0; const w2 = W / 2; const rIn = w2 * Math.tan(pitch); const rr = Math.min(rIn, rise);
  const fz2 = rIn > rise ? w2 - rise / Math.tan(pitch) : 0;
  for (const sx of [-1, 1]) {
    const x = sx * (gx - oh);
    const pts = fz2 > 0 ? [P(x, eaveY, -w2), P(x, eaveY, w2), P(x, eaveY + rr, fz2), P(x, eaveY + rr, -fz2)] : [P(x, eaveY, -w2), P(x, eaveY, w2), P(x, eaveY + rr, 0)];
    out.gable.push(polyFace(pts, [sx * c, 0, -sx * s]));
  }
  out.underside = [polyFace([P(-hx, eaveY, -hz), P(hx, eaveY, -hz), P(hx, eaveY, hz), P(-hx, eaveY, hz)], [0, -1, 0])];
  return out;
}

// ------------------------------------------------------------------ openings
export function archShape(w, h, kind = 'round') {
  const s = new THREE.Shape(); const hw = w / 2;
  let rise = kind === 'round' ? hw : kind === 'pointed' ? w * 0.866 : kind === 'tudor' ? w * 0.32 : kind === 'seg' ? w * 0.18 : 0;
  rise = Math.min(rise, h * 0.6);
  const ys = h - rise;
  s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, ys);
  if (kind === 'round') s.absarc(0, ys, hw, 0, Math.PI, false);
  else if (kind === 'pointed') { const R = (hw * hw + rise * rise) / (2 * hw), th = Math.acos((R - hw) / R); s.absarc(hw - R, ys, R, 0, th, false); s.absarc(R - hw, ys, R, Math.PI - th, Math.PI, false); }
  else if (kind === 'tudor') { s.quadraticCurveTo(hw, ys + rise * 0.72, hw * 0.55, ys + rise * 0.82); s.lineTo(0, ys + rise); s.lineTo(-hw * 0.55, ys + rise * 0.82); s.quadraticCurveTo(-hw, ys + rise * 0.72, -hw, ys); }
  else if (kind === 'seg') { s.quadraticCurveTo(0, ys + rise * 2, -hw, ys); }
  else s.lineTo(-hw, ys);
  s.lineTo(-hw, 0);
  return s;
}
export function archGlassGeo(w, h, kind, seg = 8) {
  if (kind === 'rect' || !kind) { const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0); return g; }
  const g = new THREE.ShapeGeometry(archShape(w, h, kind), seg); const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, p.getY(i) / h);
  return g;
}
// stone surround ring (extruded) around an arched opening, depth d (protruding +z from wall), border b
export function archRingGeo(w, h, kind, b, d, seg = 8) {
  const outer = archShape(w + 2 * b, h + b, kind); outer.holes.push(archShape(w, h, kind));
  const g = new THREE.ExtrudeGeometry(outer, { depth: d, bevelEnabled: false, curveSegments: seg });
  return g;
}

// window assembly in a facade frame (matrix m: X along wall, Z outward, origin at wall base)
// o: { x, y, w, h, kind, glass:'sashLit', trim:'lime', depth, sill, lintel:'flat'|'key'|'none'|'hood', surround, mullions, muntinKey }
export const STATS = { windows: 0 };
export function addWindow(b, m, o) {
  STATS.windows++;
  const { x = 0, y = 1, w = 1.4, h = 2.4, kind = 'rect', glass = 'sashLit', trim = 'lime', depth = 0.22, sill = true, lintel = 'flat', surround = 0.14, mullions = 0, mullKey = trim } = o;
  const add = (key, g) => b.add(key, g, m);
  add(glass, xform(archGlassGeo(w, h, kind), x, y, 0.025));
  if (kind === 'rect') {
    add(trim, xform(boxGeo(surround, h, depth), x - w / 2 - surround / 2, y + h / 2, depth / 2));
    add(trim, xform(boxGeo(surround, h, depth), x + w / 2 + surround / 2, y + h / 2, depth / 2));
    if (lintel === 'none') add(trim, xform(boxGeo(w + 2 * surround, surround, depth), x, y + h + surround / 2, depth / 2));
  } else if (surround > 0) {
    add(trim, xform(archRingGeo(w, h, kind, surround, depth), x, y, 0));
  }
  if (sill) add(trim, xform(boxGeo(w + 2 * surround + 0.2, 0.12, depth + 0.1), x, y - 0.06, (depth + 0.1) / 2));
  if (lintel === 'flat' || lintel === 'key') add(trim, xform(boxGeo(w + 2 * surround + 0.3, 0.34, depth), x, y + h + 0.17, depth / 2));
  if (lintel === 'key') add(trim, xform(boxGeo(0.38, 0.52, depth + 0.06), x, y + h + 0.2, (depth + 0.06) / 2));
  if (lintel === 'hood') { // Tudor drip-mould hood
    add(trim, xform(boxGeo(w + 2 * surround + 0.36, 0.14, depth + 0.1), x, y + h + surround + 0.12, (depth + 0.1) / 2));
    for (const sx of [-1, 1]) add(trim, xform(boxGeo(0.14, 0.42, depth + 0.1), x + sx * (w / 2 + surround + 0.11), y + h + surround - 0.09, (depth + 0.1) / 2));
  }
  // inner sash frame: front ring + inward reveal faces (gives the glass real depth)
  if (o.frame !== false) {
    const fk = o.frameKey || (glass.startsWith('curtain') || glass.startsWith('storefront') ? 'metalDark' : 'frame');
    const fw = o.frameW || Math.min(0.09, w * 0.07), fd = 0.07;
    const fm = m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, 0.025));
    b.add(fk, kind === 'rect' ? rectFrameGeo(w, h, fw, fd) : archFrameGeo(w, h, kind, fw, fd), fm);
  }
  for (let k = 1; k <= mullions; k++) { const mx = x - w / 2 + (w * k) / (mullions + 1); add(mullKey, xform(boxGeo(0.1, h * (kind === 'rect' ? 1 : 0.9), 0.12), mx, y + h * (kind === 'rect' ? 0.5 : 0.45), 0.06)); }
}

// frame ring inside a w x h rectangular opening (origin bottom-centre): 4 front quads + 4 inner reveal quads
export function rectFrameGeo(w, h, fw, fd) {
  const pos = [], nor = [], uv = []; const x0 = -w / 2, x1 = w / 2;
  const q = (a, b, c, d, n) => { for (const p of [a, b, c, a, c, d]) { pos.push(...p); nor.push(...n); uv.push(p[0], p[1] + p[2]); } };
  const F = (xa, ya, xb, yb) => q([xa, ya, fd], [xb, ya, fd], [xb, yb, fd], [xa, yb, fd], [0, 0, 1]);
  F(x0, 0, x1, fw); F(x0, h - fw, x1, h); F(x0, fw, x0 + fw, h - fw); F(x1 - fw, fw, x1, h - fw);
  const ix0 = x0 + fw, ix1 = x1 - fw, iy0 = fw, iy1 = h - fw;
  q([ix0, iy0, 0], [ix1, iy0, 0], [ix1, iy0, fd], [ix0, iy0, fd], [0, 1, 0]);
  q([ix1, iy1, 0], [ix0, iy1, 0], [ix0, iy1, fd], [ix1, iy1, fd], [0, -1, 0]);
  q([ix0, iy1, 0], [ix0, iy0, 0], [ix0, iy0, fd], [ix0, iy1, fd], [1, 0, 0]);
  q([ix1, iy0, 0], [ix1, iy1, 0], [ix1, iy1, fd], [ix1, iy0, fd], [-1, 0, 0]);
  return geoFrom(pos, nor, uv);
}
export function archFrameGeo(w, h, kind, fw, fd) {
  const outer = archShape(w, h, kind);
  const inner = archShape(w - 2 * fw, h - 2 * fw, kind).getPoints(3).map((p) => new THREE.Vector2(p.x, p.y + fw));
  outer.holes.push(new THREE.Path(inner));
  return new THREE.ShapeGeometry(outer, 3).translate(0, 0, fd); // front ring only (cheap)
}
// Gothic Y-tracery for a pointed opening (origin bottom-centre): two pointed sub-arches + a cusped oculus in the head
export function traceryGeos(w, h, d = 0.18, bar = 0.12) {
  const out = []; const sw = (w - bar) / 2, sh = h * 0.74;
  for (const sx of [-1, 1]) out.push(xform(archRingGeo(sw - bar, sh - bar * 0.5, 'pointed', bar * 0.5, d, 6), sx * (sw / 2 + bar / 4), 0, 0));
  const r = Math.min(w * 0.2, (h - sh) * 0.42);
  out.push(xform(new THREE.TorusGeometry(r, bar * 0.45, 5, 18), 0, sh + r * 1.15, d / 2));
  for (let i = 0; i < 3; i++) { const t = (i / 3) * Math.PI * 2 + Math.PI / 2; out.push(xform(new THREE.TorusGeometry(r * 0.42, bar * 0.28, 4, 10), Math.cos(t) * r * 0.45, sh + r * 1.15 + Math.sin(t) * r * 0.45, d / 2)); }
  return out;
}
// lay windows along every polygon edge. opts:
//  floors: [{ y, h, w, kind, lintel, glass }], bay, margin, minLen, skip(e)->bool, trim, depth, litRatio, seed, edgeOpts(e)->partial
export function facadeWindows(b, P, opts) {
  const E = edgesOf(P); const rnd = rng(opts.seed || 1);
  const { bay = 3.4, margin = 1.2, minLen = 3, litRatio = 0.68 } = opts;
  for (const e of E) {
    if (e.len < minLen) continue; if (opts.skip && opts.skip(e)) continue;
    const eo = opts.edgeOpts ? opts.edgeOpts(e) || {} : {};
    const by = eo.bay || bay; const mg = eo.margin ?? margin;
    const usable = e.len - 2 * mg; let nb = Math.floor(usable / by);
    const floors = eo.floors || opts.floors; const maxW = Math.max(...floors.map((f) => f.w));
    if (nb < 1) { if (e.len > maxW + 1.2) nb = 1; else continue; }
    const sp = usable / nb;
    for (let k = 0; k < nb; k++) {
      const s = mg + (k + 0.5) * sp;
      const px = e.a[0] + e.d[0] * s, pz = e.a[1] + e.d[1] * s;
      const m = frameM(px, 0, pz, e.n[0], e.n[1]);
      for (const f of floors) {
        if (f.skipBay && f.skipBay(k, nb, e)) continue;
        if ((f.skipAt && f.skipAt(px, pz)) || (opts.skipAt && opts.skipAt(px, pz, f))) continue;
        const kindG = f.glass || opts.glass || 'sash';
        const lit = rnd() < (f.lit ?? litRatio);
        addWindow(b, m, { ...opts.win, ...f, x: 0, glass: f.glassKey || kindG + (lit ? 'Lit' : 'Dim'), trim: f.trim || opts.trim || 'lime', depth: f.depth || opts.depth || 0.22 });
      }
      if (opts.perBay) opts.perBay(b, m, k, nb, e, s);
    }
  }
}

// quoins at convex corners of P from y0..y1 (alternating long/short blocks)
export function quoinGeos(P, y0, y1, o = {}) {
  const { course = 0.55, long = 0.9, short = 0.5, proj = 0.05, minEdge = 2.5 } = o; const out = [];
  const n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], c = P[i], d = P[(i + 1) % n];
    const l1 = Math.hypot(c[0] - a[0], c[1] - a[1]), l2 = Math.hypot(d[0] - c[0], d[1] - c[1]);
    if (l1 < minEdge || l2 < minEdge) continue;
    const d1 = [(c[0] - a[0]) / l1, (c[1] - a[1]) / l1], d2 = [(d[0] - c[0]) / l2, (d[1] - c[1]) / l2];
    const turn = d1[0] * d2[1] - d1[1] * d2[0]; if (turn > -0.5) continue; // convex & roughly square corners only
    const n1 = [-d1[1], d1[0]], n2 = [-d2[1], d2[0]];
    let k = 0;
    for (let y = y0; y + course <= y1 + 0.01; y += course, k++) {
      const L1 = k % 2 ? long : short, L2 = k % 2 ? short : long;
      // block on face 1 (edge a->c), ending at the corner
      const m1 = frameM(c[0] - d1[0] * L1 / 2 + n1[0] * proj / 2, y + course / 2, c[1] - d1[1] * L1 / 2 + n1[1] * proj / 2, n1[0], n1[1]);
      out.push(xform(boxGeo(L1, course - 0.04, proj + 0.02), 0, 0, 0).applyMatrix4(m1));
      const m2 = frameM(c[0] + d2[0] * L2 / 2 + n2[0] * proj / 2, y + course / 2, c[1] + d2[1] * L2 / 2 + n2[1] * proj / 2, n2[0], n2[1]);
      out.push(boxGeo(L2, course - 0.04, proj + 0.02).applyMatrix4(m2));
    }
  }
  return out;
}

// merlons (crenellation) along polygon edges on top of a parapet at y, block w x h, thickness t, spacing sp
export function merlonGeos(P, y, o = {}) {
  const { w = 0.9, h = 0.8, t = 0.45, sp = 1.8, inset = 0 } = o; const out = [];
  for (const e of edgesOf(P)) {
    const n = Math.max(1, Math.floor(e.len / sp)); const st = e.len / n;
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * st; const px = e.a[0] + e.d[0] * s - e.n[0] * (t / 2 + inset), pz = e.a[1] + e.d[1] * s - e.n[1] * (t / 2 + inset);
      out.push(boxGeo(Math.min(w, st * 0.6), h, t).applyMatrix4(frameM(px, y + h / 2, pz, e.n[0], e.n[1])));
    }
  }
  return out;
}

// simple flagpole-free label helper
export function label(ctx, name, x, z, r) { try { ctx.labels?.add({ name, x, z, r }); } catch (err) { console.warn(err); } }

// ray from (cx,cz) at angle th to polygon boundary -> distance
export function rayToPoly(P, cx, cz, th) {
  const dx = Math.cos(th), dz = Math.sin(th); let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length]; const ex = b[0] - a[0], ez = b[1] - a[1];
    const den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - cx) * ez - (a[1] - cz) * ex) / den; const u = ((a[0] - cx) * dz - (a[1] - cz) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
}
