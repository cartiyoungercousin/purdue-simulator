// University Book Store interior: canvas art. Two atlases: MERCH (garments, prints, book spines, frames,
// supplies; multiplied by per-vertex colour) and SIGNS (department headers, murals, heritage panels, course tags).
import * as THREE from 'three';

export const GOLD = '#cfb991', RUSH = '#daaa00', BLACK = '#121212', AGED = '#8e6f3e', DUST = '#ebd99f', STEEL = '#555960';

/** Shelf-packed canvas atlas; spills onto extra pages (each W x H) when full. cells[name].page tells which. */
export class Atlas {
  constructor(W, H) { this.W = W; this.H = H; this.pages = []; this.pageCells = []; this.cells = {}; this._page(); }
  _page() {
    const cv = document.createElement('canvas'); cv.width = this.W; cv.height = this.H;
    this.pages.push({ cv, g: cv.getContext('2d') }); this.pageCells.push({}); this.x = 0; this.y = 0; this.rowH = 0;
    this.add('white', 16, 16, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); });
  }
  add(name, w, h, draw) {
    if (this.x + w > this.W) { this.x = 0; this.y += this.rowH + 4; this.rowH = 0; }
    if (this.y + h > this.H) this._page();
    if (this.x + w > this.W) { this.x = 0; this.y += this.rowH + 4; this.rowH = 0; }
    const x = this.x, y = this.y, pi = this.pages.length - 1, g = this.pages[pi].g;
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    try { draw(g, w, h); } catch (e) { console.warn(e); }
    g.restore();
    this.x += w + 4; this.rowH = Math.max(this.rowH, h);
    const c = { u0: (x + 0.5) / this.W, u1: (x + w - 0.5) / this.W, v0: 1 - (y + h - 0.5) / this.H, v1: 1 - (y + 0.5) / this.H, aspect: w / h, page: pi };
    this.pageCells[pi][name] = c; if (name !== 'white') this.cells[name] = c;
  }
  texture(i = 0) {
    const t = new THREE.CanvasTexture(this.pages[i].cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
  }
}

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const SANS = 'Arial, Helvetica, sans-serif', HEAVY = '"Arial Black", "Arial Bold", Arial, sans-serif', SERIF = '"Times New Roman", Georgia, serif';

function fit(g, text, x, y, maxW, size, font, weight = 'bold', style = '') {
  let s = size; g.font = `${style} ${weight} ${s}px ${font}`;
  while (g.measureText(text).width > maxW && s > 6) { s -= 2; g.font = `${style} ${weight} ${s}px ${font}`; }
  g.fillText(text, x, y); return s;
}
function spaced(g, text, x, y, maxW, size, font, sp, weight = 'bold') {
  g.font = `${weight} ${size}px ${font}`; try { g.letterSpacing = sp + 'px'; } catch { /* */ }
  let s = size; while (g.measureText(text).width > maxW && s > 6) { s -= 2; g.font = `${weight} ${s}px ${font}`; }
  g.fillText(text, x, y); try { g.letterSpacing = '0px'; } catch { /* */ }
}

/** Purdue "Motion P": heavy italic P in gold, black keyline, three speed bars trailing left. */
export function motionP(g, cx, cy, size, fill = GOLD, line = BLACK, bars = true) {
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `italic 900 ${size}px ${HEAVY}`;
  g.lineJoin = 'round'; g.lineWidth = size * 0.09; g.strokeStyle = line; g.fillStyle = fill;
  if (bars) {
    for (let i = 0; i < 3; i++) {
      const y = cy - size * 0.22 + i * size * 0.17, x1 = cx - size * 0.3 - i * size * 0.05, w = size * (0.42 - i * 0.08);
      g.beginPath(); g.moveTo(x1 - w, y); g.lineTo(x1, y); g.lineTo(x1 - size * 0.03, y + size * 0.09); g.lineTo(x1 - w - size * 0.03, y + size * 0.09); g.closePath();
      g.lineWidth = size * 0.05; g.stroke(); g.fill();
    }
  }
  g.lineWidth = size * 0.09; g.strokeText('P', cx + size * 0.05, cy); g.fillText('P', cx + size * 0.05, cy);
  g.restore();
}

function hoodiePath(g, w, h) {
  g.beginPath(); g.moveTo(w * 0.36, h * 0.13); g.quadraticCurveTo(w * 0.5, h * 0.0, w * 0.64, h * 0.13);
  g.lineTo(w * 0.81, h * 0.18); g.lineTo(w * 0.97, h * 0.8); g.lineTo(w * 0.86, h * 0.84); g.lineTo(w * 0.76, h * 0.44);
  g.lineTo(w * 0.77, h * 0.97); g.lineTo(w * 0.23, h * 0.97); g.lineTo(w * 0.24, h * 0.44); g.lineTo(w * 0.14, h * 0.84);
  g.lineTo(w * 0.03, h * 0.8); g.lineTo(w * 0.19, h * 0.18); g.closePath();
}
function teePath(g, w, h) {
  g.beginPath(); g.moveTo(w * 0.38, h * 0.08); g.quadraticCurveTo(w * 0.5, h * 0.16, w * 0.62, h * 0.08);
  g.lineTo(w * 0.8, h * 0.13); g.lineTo(w * 0.98, h * 0.33); g.lineTo(w * 0.87, h * 0.43); g.lineTo(w * 0.77, h * 0.34);
  g.lineTo(w * 0.77, h * 0.97); g.lineTo(w * 0.23, h * 0.97); g.lineTo(w * 0.23, h * 0.34); g.lineTo(w * 0.13, h * 0.43);
  g.lineTo(w * 0.02, h * 0.33); g.lineTo(w * 0.2, h * 0.13); g.closePath();
}
function tankPath(g, w, h) {
  g.beginPath(); g.moveTo(w * 0.36, h * 0.05); g.quadraticCurveTo(w * 0.5, h * 0.3, w * 0.64, h * 0.05);
  g.lineTo(w * 0.72, h * 0.05); g.quadraticCurveTo(w * 0.72, h * 0.3, w * 0.8, h * 0.36); g.lineTo(w * 0.8, h * 0.97);
  g.lineTo(w * 0.2, h * 0.97); g.lineTo(w * 0.2, h * 0.36); g.quadraticCurveTo(w * 0.28, h * 0.3, w * 0.28, h * 0.05); g.closePath();
}
function shade(g, w, h) { // soft fabric shading over the current clip
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(0,0,0,0.18)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}
function garment(g, w, h, path, col, print) {
  g.clearRect(0, 0, w, h); path(g, w, h); g.fillStyle = col; g.fill();
  g.save(); path(g, w, h); g.clip(); shade(g, w, h); print(g, w, h); g.restore();
  path(g, w, h); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; g.stroke();
}
function wordmark(g, txt, cx, cy, maxW, size, fill, line) {
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${size}px ${HEAVY}`;
  let s = size; while (g.measureText(txt).width > maxW && s > 8) { s -= 2; g.font = `900 ${s}px ${HEAVY}`; }
  if (line) { g.lineWidth = s * 0.16; g.strokeStyle = line; g.lineJoin = 'round'; g.strokeText(txt, cx, cy); }
  g.fillStyle = fill; g.fillText(txt, cx, cy);
}
function collegiate(g, txt, cx, cy, maxW, size, fill, line) { // arched varsity lettering
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold ${size}px ${SERIF}`; let s = size; while (g.measureText(txt).width > maxW && s > 8) { s -= 2; g.font = `bold ${s}px ${SERIF}`; }
  const n = txt.length, tw = g.measureText(txt).width;
  let x = cx - tw / 2;
  for (let i = 0; i < n; i++) {
    const cw = g.measureText(txt[i]).width, t = (x + cw / 2 - cx) / (tw / 2 || 1), y = cy + t * t * s * 0.35;
    g.save(); g.translate(x + cw / 2, y); g.rotate(t * 0.18);
    if (line) { g.lineWidth = s * 0.14; g.strokeStyle = line; g.strokeText(txt[i], 0, 0); }
    g.fillStyle = fill; g.fillText(txt[i], 0, 0); g.restore(); x += cw;
  }
  g.restore();
}

export function buildMerchAtlas() {
  const A = new Atlas(2048, 2048), r = rng(11);
  // ---- hoodies (face-out silhouettes)
  const HOOD = {
    hoodBlk: ['#161617', (g, w, h) => { collegiate(g, 'PURDUE', w / 2, h * 0.4, w * 0.48, 40, GOLD, '#fff'); g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2; g.strokeRect(w * 0.33, h * 0.62, w * 0.34, h * 0.16); }],
    hoodGold: [GOLD, (g, w, h) => { wordmark(g, 'PURDUE', w / 2, h * 0.38, w * 0.46, 36, BLACK); motionP(g, w / 2, h * 0.6, 44, BLACK, BLACK, false); }],
    hoodGray: ['#9b9c9f', (g, w, h) => { motionP(g, w / 2, h * 0.44, 74, GOLD, BLACK); }],
    hoodChar: ['#3b3c40', (g, w, h) => { wordmark(g, 'BOILERMAKERS', w / 2, h * 0.4, w * 0.48, 30, GOLD); g.fillStyle = GOLD; g.fillRect(w * 0.3, h * 0.47, w * 0.4, 3); }],
    hoodWhite: ['#ecebe6', (g, w, h) => { collegiate(g, 'PURDUE', w / 2, h * 0.38, w * 0.46, 40, BLACK, GOLD); wordmark(g, 'UNIVERSITY', w / 2, h * 0.52, w * 0.36, 16, BLACK); }],
    hoodRush: [RUSH, (g, w, h) => { wordmark(g, 'BOILER UP', w / 2, h * 0.42, w * 0.48, 34, BLACK); }],
  };
  for (const [k, [c, p]] of Object.entries(HOOD)) A.add(k, 256, 256, (g, w, h) => garment(g, w, h, hoodiePath, c, (g2, w2, h2) => {
    p(g2, w2, h2); g2.strokeStyle = 'rgba(0,0,0,0.25)'; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(w2 * 0.46, h2 * 0.14); g2.lineTo(w2 * 0.45, h2 * 0.3); g2.moveTo(w2 * 0.54, h2 * 0.14); g2.lineTo(w2 * 0.55, h2 * 0.3); g2.stroke();
    g2.fillStyle = 'rgba(0,0,0,0.12)'; g2.fillRect(w2 * 0.23, h2 * 0.9, w2 * 0.54, h2 * 0.07);
  }));
  // ---- tees
  const TEE = {
    teeBlk: ['#151516', (g, w, h) => motionP(g, w / 2, h * 0.42, 70, GOLD, '#fff')],
    teeGold: [GOLD, (g, w, h) => wordmark(g, 'PURDUE', w / 2, h * 0.38, w * 0.46, 40, BLACK)],
    teeGray: ['#a3a4a6', (g, w, h) => { wordmark(g, 'BOILER UP!', w / 2, h * 0.36, w * 0.46, 34, BLACK); motionP(g, w / 2, h * 0.55, 40, GOLD, BLACK, false); }],
    teeWhite: ['#efeee9', (g, w, h) => { collegiate(g, 'PURDUE', w / 2, h * 0.38, w * 0.46, 40, GOLD, BLACK); }],
    teeHarrys: ['#2b3a55', (g, w, h) => { g.textAlign = 'center'; g.fillStyle = '#f3e7c9'; fit(g, "Harry's", w / 2, h * 0.38, w * 0.46, 46, SERIF, 'bold', 'italic'); fit(g, 'CHOCOLATE SHOP', w / 2, h * 0.5, w * 0.44, 16, SANS); fit(g, 'EST. 1919', w / 2, h * 0.58, w * 0.3, 12, SANS); }],
    teeXXX: ['#1a1a1a', (g, w, h) => { g.textAlign = 'center'; g.fillStyle = '#f15a24'; fit(g, 'TRIPLE', w / 2, h * 0.33, w * 0.4, 26, HEAVY, '900'); fit(g, 'XXX', w / 2, h * 0.47, w * 0.44, 50, HEAVY, '900'); g.fillStyle = '#fff'; fit(g, 'FAMILY RESTAURANT', w / 2, h * 0.56, w * 0.44, 12, SANS); }],
    teeKids: ['#e9c46a', (g, w, h) => { motionP(g, w / 2, h * 0.42, 60, BLACK, '#fff', false); }],
  };
  for (const [k, [c, p]] of Object.entries(TEE)) A.add(k, 256, 256, (g, w, h) => garment(g, w, h, teePath, c, p));
  A.add('jersey', 256, 256, (g, w, h) => garment(g, w, h, tankPath, '#141414', (g2, w2, h2) => {
    g2.strokeStyle = GOLD; g2.lineWidth = 6; tankPath(g2, w2, h2); g2.stroke();
    wordmark(g2, 'PURDUE', w2 / 2, h2 * 0.42, w2 * 0.5, 30, GOLD); wordmark(g2, '1', w2 / 2, h2 * 0.64, w2 * 0.4, 70, '#fff', GOLD);
  }));
  // ---- folded stacks: front edge (layered folds) and top (folded print)
  const FOLD = { Blk: ['#18181a', GOLD], Gold: [GOLD, BLACK], Gray: ['#a2a3a5', BLACK], White: ['#efeee9', GOLD], Char: ['#3b3c40', GOLD], Rush: [RUSH, BLACK] };
  for (const [k, [c, ink]] of Object.entries(FOLD)) {
    A.add('stack' + k, 128, 96, (g, w, h) => {
      g.fillStyle = c; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) { const y = (i + 1) * h / 8.5; g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, y + 2, w, 1); }
      g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h);
    });
    A.add('foldTop' + k, 128, 128, (g, w, h) => {
      g.fillStyle = c; g.fillRect(0, 0, w, h); shade(g, w, h);
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.36, 0); g.quadraticCurveTo(w * 0.5, h * 0.14, w * 0.64, 0); g.stroke();
      if (k === 'Gray' || k === 'Char') motionP(g, w / 2, h * 0.52, 48, GOLD, BLACK); else wordmark(g, 'PURDUE', w / 2, h * 0.5, w * 0.8, 26, ink);
    });
  }
  // ---- caps
  A.add('capP', 128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); motionP(g, w * 0.55, h / 2, 86, GOLD, BLACK); });
  A.add('capPW', 128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); motionP(g, w * 0.55, h / 2, 86, BLACK, '#fff'); });
  // ---- book spines (textbooks, some with yellow USED stickers)
  for (let s = 0; s < 4; s++) A.add('spines' + s, 512, 128, (g, w, h) => {
    const pal = ['#1d3557', '#7a1f2b', '#2a5d34', '#e9e3d0', '#204a87', '#b5651d', '#3a3a3a', '#6a1b4d', '#0b6e75', '#c9a227', '#8b1e1e', '#1f1f1f', '#f2f2f2', '#4d5d2c', '#2c2c54', '#a33b20'];
    let x = 0;
    while (x < w) {
      const bw = 14 + Math.floor(r() * 26), c = pal[Math.floor(r() * pal.length)], top = Math.floor(r() * 22);
      g.fillStyle = '#2a2622'; g.fillRect(x, 0, bw, h);
      g.fillStyle = c; g.fillRect(x + 1, top, bw - 2, h - top);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + 2, top, 2, h - top);
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.75)' : 'rgba(20,20,20,0.7)';
      g.fillRect(x + bw * 0.25, top + 10 + r() * 10, bw * 0.5, 30 + r() * 30);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x + 3, h - 14, bw - 6, 6);
      if (r() < 0.35) { g.fillStyle = '#ffd400'; g.fillRect(x + 2, h - 34, bw - 4, 14); g.fillStyle = '#111'; g.font = 'bold 9px Arial'; g.textAlign = 'center'; g.fillText('USED', x + bw / 2, h - 24); }
      x += bw;
    }
  });
  // trade books / Purdue history (wall shelving), face-out covers
  // Angie Klink's "Purdue Pete Finds His Hammer" is sold at the University Book Store (Purdue Exponent); plain cover art
  A.add('coverHist', 128, 180, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.textAlign = 'center'; fit(g, 'PURDUE PETE', w / 2, 30, w - 12, 20, HEAVY, '900'); fit(g, 'Finds His Hammer', w / 2, 50, w - 12, 14, SERIF, 'bold', 'italic'); drawPete(g, w / 2, 122, 0.55); g.fillStyle = '#eee'; fit(g, 'ANGIE KLINK', w / 2, 170, w - 20, 11, SANS); });
  // quilted bag fabrics (the store carries Vera Bradley)
  [['#1f3a63', '#e8c9d6', '#7fb2c9'], ['#6b2a4f', '#f0d9a0', '#c96f8e'], ['#274e3d', '#f3e7c9', '#d9822b']].forEach(([bg, a, b], k) => A.add('quilt' + k, 128, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, s = 5 + r() * 9; g.fillStyle = i % 2 ? a : b; for (let p = 0; p < 5; p++) { const t = p * 1.2566; g.beginPath(); g.ellipse(x + Math.cos(t) * s * 0.6, y + Math.sin(t) * s * 0.6, s * 0.45, s * 0.28, t, 0, 7); g.fill(); } g.fillStyle = '#fff'; g.fillRect(x - 1.5, y - 1.5, 3, 3); }
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5; for (let i = -h; i < w; i += 26) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); }
  }));
  A.add('coverBells', 128, 180, (g, w, h) => { g.fillStyle = '#e8dfc8'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a1f2b'; g.textAlign = 'center'; fit(g, 'PURDUE', w / 2, 46, w - 16, 26, SERIF); motionP(g, w / 2, 112, 66); });
  // ---- frames, flags, pennants, supplies
  A.add('diploma', 256, 200, (g, w, h) => {
    g.fillStyle = '#1b1b1b'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a2b1c'; g.fillRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#111'; g.fillRect(14, 14, w - 28, h - 28); g.fillStyle = GOLD; g.fillRect(20, 20, w - 40, h - 40);
    g.fillStyle = '#faf6ec'; g.fillRect(34, 32, w - 68, h - 64); g.fillStyle = '#222'; g.textAlign = 'center';
    fit(g, 'Purdue University', w / 2, 62, w - 90, 20, SERIF, 'bold', 'italic'); g.font = '8px serif';
    for (let i = 0; i < 5; i++) g.fillRect(60, 78 + i * 9, w - 120, 2);
    g.fillStyle = '#b8901f'; g.beginPath(); g.arc(w / 2, h - 52, 13, 0, 7); g.fill();
  });
  A.add('diplomaMed', 256, 200, (g, w, h) => {
    g.fillStyle = '#5a3a1e'; g.fillRect(0, 0, w, h); g.fillStyle = BLACK; g.fillRect(12, 12, w - 24, h - 24); g.fillStyle = '#faf6ec'; g.fillRect(36, 30, w - 72, h - 60);
    g.fillStyle = '#222'; g.textAlign = 'center'; fit(g, 'PURDUE UNIVERSITY', w / 2, 58, w - 90, 16, SERIF); for (let i = 0; i < 4; i++) g.fillRect(64, 76 + i * 10, w - 128, 2);
    g.fillStyle = GOLD; g.beginPath(); g.arc(46, h - 42, 14, 0, 7); g.fill(); motionP(g, w - 52, h - 44, 30);
  });
  A.add('flag', 256, 160, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); motionP(g, w * 0.32, h / 2, 96); wordmark(g, 'PURDUE', w * 0.7, h / 2, w * 0.4, 30, GOLD); });
  A.add('pennant', 256, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h / 2); g.lineTo(0, h); g.closePath(); g.fillStyle = BLACK; g.fill();
    g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 16, h); g.save(); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h / 2); g.lineTo(0, h); g.clip(); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = GOLD; fit(g, 'PURDUE', 26, h / 2, w * 0.55, 34, HEAVY, '900'); g.restore();
  });
  A.add('notebook', 128, 160, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = '#bbb'; for (let y = 8; y < h; y += 10) g.fillRect(4, y, 8, 4); motionP(g, w * 0.58, h * 0.42, 60); g.fillStyle = GOLD; g.textAlign = 'center'; fit(g, 'PURDUE', w * 0.58, h * 0.75, w * 0.7, 18, HEAVY, '900'); });
  A.add('notebookG', 128, 160, (g, w, h) => { g.fillStyle = GOLD; g.fillRect(0, 0, w, h); g.fillStyle = '#ddd'; for (let y = 8; y < h; y += 10) g.fillRect(4, y, 8, 4); g.fillStyle = BLACK; g.textAlign = 'center'; fit(g, 'ENGINEERING', w * 0.58, h * 0.3, w * 0.75, 14, SANS); fit(g, 'COMPUTATION', w * 0.58, h * 0.4, w * 0.75, 12, SANS); g.strokeStyle = 'rgba(0,0,0,0.3)'; for (let x = 24; x < w; x += 8) { g.beginPath(); g.moveTo(x, h * 0.5); g.lineTo(x, h * 0.9); g.stroke(); } });
  A.add('calc', 96, 192, (g, w, h) => { g.fillStyle = '#1d2533'; g.fillRect(0, 0, w, h); g.fillStyle = '#9fb59a'; g.fillRect(12, 18, w - 24, 56); g.fillStyle = '#333'; for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { g.fillStyle = j === 4 && i < 2 ? '#2e5fa8' : '#3c4353'; g.fillRect(10 + j * 16, 90 + i * 15, 12, 10); } });
  A.add('printP', 128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); motionP(g, w / 2, h * 0.45, 70, GOLD, '#fff'); });
  A.add('printPurdue', 256, 96, (g, w, h) => { g.clearRect(0, 0, w, h); collegiate(g, 'PURDUE', w / 2, h * 0.5, w * 0.9, 60, GOLD, '#fff'); });
  A.add('printBU', 256, 96, (g, w, h) => { g.clearRect(0, 0, w, h); wordmark(g, 'BOILER UP', w / 2, h * 0.5, w * 0.9, 44, BLACK); });
  A.add('mugWrap', 128, 96, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); motionP(g, w * 0.28, h / 2, 50); motionP(g, w * 0.78, h / 2, 50); g.fillStyle = GOLD; g.fillRect(0, 0, w, 5); });
  A.add('box', 128, 128, (g, w, h) => { g.fillStyle = '#c8a878'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, h / 2 - 6, w, 12); g.fillStyle = '#fff'; g.fillRect(14, 20, 50, 30); g.fillStyle = '#000'; for (let i = 0; i < 6; i++) g.fillRect(18 + i * 7, 26, 3, 18); });
  A.add('bag', 128, 160, (g, w, h) => { g.fillStyle = '#efe9dc'; g.fillRect(0, 0, w, h); g.fillStyle = BLACK; g.textAlign = 'center'; fit(g, 'UNIVERSITY', w / 2, h * 0.42, w - 20, 16, SERIF); fit(g, 'BOOK STORE', w / 2, h * 0.55, w - 20, 16, SERIF); g.fillStyle = GOLD; g.fillRect(16, h * 0.62, w - 32, 3); g.fillStyle = '#fff'; g.fillRect(w - 46, 10, 36, 22); g.fillStyle = '#000'; g.font = 'bold 9px Arial'; g.fillText('ORDER', w - 28, 24); });
  A.add('plaid', 128, 128, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(207,185,145,0.55)'; for (let i = 0; i < w; i += 32) { g.fillRect(i, 0, 10, h); g.fillRect(0, i, w, 10); } });
  A.add('stickers', 128, 128, (g, w, h) => { g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9; i++) { const x = 8 + (i % 3) * 40, y = 8 + Math.floor(i / 3) * 40; g.fillStyle = [BLACK, GOLD, '#fff'][i % 3]; g.fillRect(x, y, 34, 34); motionP(g, x + 17, y + 17, 26, i % 3 === 1 ? BLACK : GOLD, i % 3 === 1 ? '#fff' : BLACK, false); } });
  return A;
}

// ---------------------------------------------------------------- signs
function header(g, w, h, txt, o = {}) {
  g.fillStyle = o.bg ?? BLACK; g.fillRect(0, 0, w, h);
  if (o.bar !== false) { g.fillStyle = o.barC ?? GOLD; g.fillRect(0, h - h * 0.1, w, h * 0.1); }
  g.fillStyle = o.fg ?? '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  spaced(g, txt, w / 2, h * (o.sub ? 0.4 : 0.47), w * 0.9, o.size ?? h * 0.5, o.font ?? HEAVY, o.sp ?? 4, '900');
  if (o.sub) { g.fillStyle = o.subC ?? GOLD; spaced(g, o.sub, w / 2, h * 0.75, w * 0.86, h * 0.2, SANS, 2); }
}
function cutout(g, w, h, txt, fill, size, font = HEAVY) { g.clearRect(0, 0, w, h); g.fillStyle = fill; g.textAlign = 'center'; g.textBaseline = 'middle'; spaced(g, txt, w / 2, h / 2, w * 0.96, size, font, 6, '900'); }

function drawPete(g, cx, cy, s, full = false) { // stylised Purdue Pete: hard hat, square jaw, hammer
  g.save(); g.translate(cx, cy); g.scale(s, s); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = '#111';
  if (full) { // body: black shirt w/ gold P, khaki legs, hammer over shoulder
    g.fillStyle = '#c9b48a'; g.fillRect(-60, 170, 50, 190); g.fillRect(10, 170, 50, 190); g.strokeRect(-60, 170, 50, 190); g.strokeRect(10, 170, 50, 190);
    g.fillStyle = '#3a2a1a'; g.fillRect(-70, 350, 64, 26); g.fillRect(6, 350, 64, 26);
    g.fillStyle = '#151515'; g.beginPath(); g.moveTo(-90, 40); g.lineTo(90, 40); g.lineTo(80, 190); g.lineTo(-80, 190); g.closePath(); g.fill(); g.stroke();
    motionP(g, 0, 110, 70, GOLD, '#fff', false);
    g.fillStyle = '#e8b98f'; g.beginPath(); g.ellipse(-104, 150, 18, 20, 0, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#151515'; g.beginPath(); g.moveTo(-90, 48); g.lineTo(-120, 140); g.lineTo(-90, 150); g.lineTo(-70, 70); g.closePath(); g.fill(); g.stroke();
    g.save(); g.translate(100, 40); g.rotate(-0.5); g.fillStyle = '#8a5a2b'; g.fillRect(-8, -10, 16, 170); g.strokeRect(-8, -10, 16, 170); g.fillStyle = '#777'; g.fillRect(-40, -40, 80, 36); g.strokeRect(-40, -40, 80, 36); g.restore();
    g.fillStyle = '#151515'; g.beginPath(); g.moveTo(90, 48); g.lineTo(118, 120); g.lineTo(96, 132); g.lineTo(72, 70); g.closePath(); g.fill(); g.stroke();
  }
  g.fillStyle = '#efc39a'; g.beginPath(); g.moveTo(-58, -40); g.lineTo(58, -40); g.lineTo(62, 10); g.quadraticCurveTo(60, 52, 0, 56); g.quadraticCurveTo(-60, 52, -62, 10); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#111'; g.beginPath(); g.ellipse(-22, -6, 7, 9, 0, 0, 7); g.ellipse(22, -6, 7, 9, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(-34, -22); g.lineTo(-10, -18); g.moveTo(34, -22); g.lineTo(10, -18); g.stroke();
  g.beginPath(); g.moveTo(-22, 26); g.quadraticCurveTo(0, 40, 22, 26); g.stroke();
  g.fillStyle = GOLD; g.beginPath(); g.ellipse(0, -44, 74, 18, 0, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(-56, -44); g.quadraticCurveTo(-54, -104, 0, -106); g.quadraticCurveTo(54, -104, 56, -44); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#111'; g.fillRect(-6, -104, 12, 58);
  g.restore();
}

export const COURSES = [
  ['MA 16100', 'Calculus I'], ['MA 16200', 'Calculus II'], ['MA 26100', 'Multivariate Calculus'], ['MA 26500', 'Linear Algebra'], ['MA 26600', 'Ordinary Diff. Equations'],
  ['CHM 11500', 'General Chemistry'], ['CHM 11600', 'General Chemistry II'], ['CHM 25500', 'Organic Chemistry'], ['PHYS 17200', 'Modern Mechanics'], ['PHYS 27200', 'Electric & Magnetic Interactions'],
  ['ENGR 13100', 'Ideas to Innovation I'], ['ENGR 13200', 'Ideas to Innovation II'], ['ME 27000', 'Basic Mechanics I'], ['ECE 20001', 'Electrical Eng. Fundamentals'], ['AAE 20300', 'Aeromechanics I'],
  ['CS 18000', 'Problem Solving & OOP'], ['CS 18200', 'Foundations of CS'], ['CS 25100', 'Data Structures'], ['STAT 35000', 'Intro to Statistics'], ['ECON 25100', 'Microeconomics'],
  ['ECON 25200', 'Macroeconomics'], ['MGMT 20000', 'Intro Accounting'], ['ENGL 10600', 'First-Year Composition'], ['COM 11400', 'Speech Communication'], ['PSY 12000', 'Elementary Psychology'],
  ['BIOL 11000', 'Fundamentals of Biology I'], ['HIST 15100', 'American History to 1877'], ['SOC 10000', 'Intro Sociology'], ['NUTR 30300', 'Essentials of Nutrition'], ['PHIL 11000', 'Intro to Philosophy'],
];
export const DEPTS = ['MATHEMATICS', 'CHEMISTRY', 'PHYSICS', 'ENGINEERING', 'COMPUTER SCIENCE', 'ECONOMICS · MGMT', 'ENGLISH · COM', 'BIOLOGY', 'LIBERAL ARTS', 'STATISTICS', 'AERO · ECE · ME', 'PSYCHOLOGY'];

export function buildSignAtlas() {
  const A = new Atlas(2048, 2048);
  // department wayfinding (the store's own website categories)
  A.add('deptBand', 2048, 128, (g, w, h) => {
    g.fillStyle = '#141414'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 8, w, 5); g.fillRect(0, h - 13, w, 5);
    g.textAlign = 'center'; g.textBaseline = 'middle'; spaced(g, 'MEN  ·  WOMEN  ·  KIDS  ·  GIFTS  ·  HOLIDAY  ·  GRADUATION  ·  TEXTBOOKS', w / 2, h * 0.52, w * 0.82, 52, HEAVY, 4, '900');
    motionP(g, 90, h * 0.5, 84); motionP(g, w - 90, h * 0.5, 84);
  });
  A.add('fascia', 2048, 96, (g, w, h) => {
    g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.textAlign = 'center'; g.textBaseline = 'middle';
    spaced(g, 'TEXTBOOKS   ·   SCHOOL SUPPLIES   ·   GRADUATION   ·   UPPER LEVEL', w / 2, h * 0.5, w * 0.9, 54, HEAVY, 8, '900');
    g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, w, 4);
  });
  A.add('purdueBig', 1024, 256, (g, w, h) => cutout(g, w, h, 'PURDUE', GOLD, 210, SERIF));
  A.add('peteFrame', 384, 480, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(14, 14, w - 28, h - 28); g.fillStyle = '#f3efe4'; g.fillRect(34, 34, w - 68, h - 68); drawPete(g, w / 2, h * 0.58, 1.9); });
  A.add('vPurdue', 96, 512, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(w / 2, h / 2); g.rotate(-Math.PI / 2); spaced(g, 'PURDUE', 0, 0, h * 0.86, 62, HEAVY, 8, '900'); g.restore(); });
  A.add('directory', 384, 512, (g, w, h) => {
    g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 10); g.textAlign = 'center'; g.textBaseline = 'middle';
    fit(g, 'UNIVERSITY BOOK STORE', w / 2, 46, w - 30, 28, SERIF);
    g.fillRect(30, 80, w - 60, 3); fit(g, 'UPPER LEVEL', w / 2, 116, w - 40, 26, HEAVY, '900');
    g.fillStyle = '#f4f0e6'; ['Textbooks', 'School Supplies', 'Graduation', 'Postal Station · UPS'].forEach((t, i) => fit(g, t, w / 2, 156 + i * 34, w - 40, 22, SANS));
    g.fillStyle = GOLD; g.fillRect(30, 296, w - 60, 3); fit(g, 'GROUND FLOOR', w / 2, 330, w - 40, 26, HEAVY, '900');
    g.fillStyle = '#f4f0e6'; ['Men · Women · Kids', 'Hats · Jerseys', 'Gifts · Holiday', "Harry's · Triple XXX"].forEach((t, i) => fit(g, t, w / 2, 370 + i * 34, w - 40, 22, SANS));
  });
  A.add('logo', 1024, 256, (g, w, h) => {
    g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(40, 30, w - 80, 4); g.fillRect(40, h - 34, w - 80, 4);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#efe6d2'; spaced(g, 'UNIVERSITY BOOK STORE', w / 2, h * 0.44, w * 0.88, 88, SERIF, 8, 'bold');
    g.fillStyle = GOLD; spaced(g, 'WEST LAFAYETTE  ·  SINCE 1939', w / 2, h * 0.76, w * 0.6, 26, SANS, 8);
  });
  A.add('since', 1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = GOLD; g.textAlign = 'center'; g.textBaseline = 'middle'; spaced(g, 'SUPPLYING PURDUE', w / 2, h * 0.34, w * 0.9, 96, SERIF, 8, 'bold');
    g.fillStyle = '#efe6d2'; spaced(g, 'SINCE 1939', w / 2, h * 0.76, w * 0.6, 80, SERIF, 14, 'bold');
  });
  A.add('pete', 512, 1024, (g, w, h) => { g.clearRect(0, 0, w, h); drawPete(g, w / 2, 330, 1.25, true); });
  A.add('motionP', 512, 512, (g, w, h) => { g.clearRect(0, 0, w, h); motionP(g, w / 2 + 20, h / 2, 400); });
  A.add('boilerUp', 1024, 256, (g, w, h) => cutout(g, w, h, 'BOILER UP!', GOLD, 170));
  A.add('bannerP', 256, 640, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 16); g.fillRect(0, h - 16, w, 16); motionP(g, w / 2, h * 0.36, 190); g.textAlign = 'center'; g.fillStyle = GOLD; spaced(g, 'PURDUE', w / 2, h * 0.72, w * 0.86, 56, HEAVY, 4, '900'); g.fillStyle = '#fff'; spaced(g, 'BOILERMAKERS', w / 2, h * 0.82, w * 0.86, 22, SANS, 3); });
  A.add('bannerG', 256, 640, (g, w, h) => { g.fillStyle = GOLD; g.fillRect(0, 0, w, h); g.fillStyle = BLACK; g.fillRect(0, 0, w, 16); g.fillRect(0, h - 16, w, 16); g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(w / 2, h / 2); g.rotate(-Math.PI / 2); spaced(g, 'BOILER UP', 0, 0, h * 0.84, 120, HEAVY, 6, '900'); g.restore(); });
  const HDR = {
    mens: ["MEN'S"], womens: ["WOMEN'S"], kids: ['KIDS'], gifts: ['GIFTS & SOUVENIRS'], hats: ['HATS'], sweats: ['SWEATSHIRTS', 'HOODIES · CREWS · QUARTER-ZIPS'],
    tees: ['TEES'], grad: ['GRADUATION', 'DIPLOMA FRAMES · ALUMNI · GIFTS'], supplies: ['SCHOOL SUPPLIES'], textbooks: ['TEXTBOOKS', 'BUY  ·  SELL  ·  RENT'],
    holiday: ['HOLIDAY GIFTS'], postal: ['POSTAL STATION', 'U.S. POSTAL SERVICE  ·  UPS ACCESS POINT'], athletics: ['TEXTBOOKS', 'OFFICIAL TEXTBOOK SOURCE FOR PURDUE ATHLETICS'],
    pickup: ['COURSE MATERIALS', 'ORDER PICKUP  ·  RENTAL RETURNS  ·  BUYBACK'], fitting: ['FITTING ROOMS'], champion: ['CHAMPION'], newarr: ['NEW ARRIVALS'], gameday: ['GAME DAY'],
    tech: ['CALCULATORS & TECH'], mugs: ['MUGS & GLASSWARE'], auto: ['AUTO · GOLF · HOME'], books: ['PURDUE BOOKS'], jerseys: ['JERSEYS'],
    vera: ['VERA BRADLEY', null, { bg: '#f3e6ee', fg: '#6b2a4f', barC: '#b25d8a', font: SERIF }],
  };
  for (const [k, [t, sub, o]] of Object.entries(HDR)) A.add('h_' + k, 512, 128, (g, w, h) => header(g, w, h, t, { sub, ...(o || {}) }));
  A.add('h_harrys', 512, 128, (g, w, h) => { g.fillStyle = '#2b3a55'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3e7c9'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, "Harry's Chocolate Shop", w / 2, h * 0.42, w * 0.9, 50, SERIF, 'bold', 'italic'); g.font = `bold 18px ${SANS}`; g.fillText('EST. 1919', w / 2, h * 0.78); });
  A.add('h_xxx', 512, 128, (g, w, h) => { g.fillStyle = '#101010'; g.fillRect(0, 0, w, h); g.fillStyle = '#f15a24'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, 'TRIPLE XXX', w / 2, h * 0.42, w * 0.86, 70, HEAVY, '900'); g.fillStyle = '#fff'; g.font = `bold 18px ${SANS}`; g.fillText('FAMILY RESTAURANT', w / 2, h * 0.8); });
  A.add('checkout', 512, 128, (g, w, h) => header(g, w, h, 'CHECKOUT', { size: 70 }));
  A.add('upper', 1024, 128, (g, w, h) => header(g, w, h, 'UPPER LEVEL  ↑', { sub: 'TEXTBOOKS  ·  COURSE MATERIALS  ·  SCHOOL SUPPLIES  ·  GRADUATION', size: 54 }));
  A.add('delivery', 1024, 160, (g, w, h) => header(g, w, h, 'FREE DELIVERY', { sub: 'TO PURDUE RESIDENCE HALLS  ·  ORDER AT PURDUEU.COM', bg: GOLD, fg: BLACK, subC: BLACK, barC: BLACK, size: 64 }));
  A.add('rent', 512, 256, (g, w, h) => { g.fillStyle = GOLD; g.fillRect(0, 0, w, h); g.fillStyle = BLACK; g.textAlign = 'center'; g.textBaseline = 'middle'; spaced(g, 'RENT · BUY · SELL', w / 2, h * 0.3, w * 0.9, 54, HEAVY, 2, '900'); g.font = `bold 34px ${SANS}`; g.fillText('TEXTBOOKS', w / 2, h * 0.58); g.fillText('YEAR-ROUND', w / 2, h * 0.76); });
  A.add('nextCashier', 256, 96, (g, w, h) => header(g, w, h, 'NEXT CASHIER', { size: 30, sp: 1 }));
  A.add('waitHere', 256, 96, (g, w, h) => header(g, w, h, 'PLEASE WAIT HERE', { size: 24, sp: 1, bg: GOLD, fg: BLACK, barC: BLACK }));
  A.add('exit', 192, 80, (g, w, h) => { g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff2a2a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 58px ${SANS}`; g.fillText('EXIT', w / 2, h / 2 + 3); });
  A.add('employees', 256, 64, (g, w, h) => { g.fillStyle = '#e8e6e1'; g.fillRect(0, 0, w, h); g.fillStyle = '#333'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, 'EMPLOYEES ONLY', w / 2, h / 2, w - 16, 28, SANS); });
  A.add('elevator', 256, 64, (g, w, h) => { g.fillStyle = '#2b2b2b'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, 'ELEVATOR', w / 2, h / 2, w - 16, 30, SANS); });
  A.add('sale', 256, 160, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = BLACK; g.fillRect(0, 0, w, 44); g.fillStyle = GOLD; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 30px ${HEAVY}`; g.fillText('PURDUE', w / 2, 23); g.fillStyle = BLACK; g.font = `900 66px ${HEAVY}`; g.fillText('SALE', w / 2, 102); });
  A.add('newTent', 256, 160, (g, w, h) => { g.fillStyle = GOLD; g.fillRect(0, 0, w, h); g.fillStyle = BLACK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 40px ${HEAVY}`; g.fillText('NEW', w / 2, 56); g.fillText('ARRIVALS', w / 2, 106); });
  A.add('elevPanel', 64, 128, (g, w, h) => { g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, h); g.fillStyle = '#222'; g.beginPath(); g.arc(w / 2, 46, 10, 0, 7); g.arc(w / 2, 80, 10, 0, 7); g.fill(); g.fillStyle = '#7cf'; g.font = 'bold 18px Arial'; g.textAlign = 'center'; g.fillText('1', w / 2, 20); });
  A.add('screen', 128, 96, (g, w, h) => { g.fillStyle = '#0c1a2b'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8ecf2'; g.fillRect(6, 6, w - 12, 18); g.fillStyle = '#1e90ff'; g.fillRect(6, 30, 56, 26); g.fillRect(66, 30, 56, 26); g.fillStyle = '#2ecc71'; g.fillRect(6, 62, w - 12, 26); g.fillStyle = '#000'; g.font = 'bold 11px Arial'; g.fillText('TOTAL  $48.97', 10, 19); });
  A.add('mirror', 64, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#dfe6ea'); gr.addColorStop(0.45, '#9aa6ad'); gr.addColorStop(0.55, '#c9d3d8'); gr.addColorStop(1, '#8a969c'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  for (let i = 0; i < DEPTS.length; i++) A.add('d_' + i, 384, 96, (g, w, h) => header(g, w, h, DEPTS[i], { size: 40, sp: 2 }));
  for (let i = 0; i < COURSES.length; i++) A.add('c_' + i, 256, 64, (g, w, h) => {
    g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, 10, h); g.fillStyle = BLACK; g.textAlign = 'left'; g.textBaseline = 'middle';
    fit(g, COURSES[i][0], 20, h * 0.34, w - 30, 28, HEAVY, '900'); g.fillStyle = '#444'; fit(g, COURSES[i][1], 20, h * 0.75, w - 30, 16, SANS, 'bold');
  });
  for (let i = 0; i < 4; i++) A.add('poster' + i, 256, 384, (g, w, h) => {
    g.fillStyle = [BLACK, GOLD, '#1d1d1d', '#f1ede4'][i]; g.fillRect(0, 0, w, h); const ink = i === 1 || i === 3 ? BLACK : GOLD;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (i === 0) { motionP(g, w / 2, h * 0.36, 170); g.fillStyle = '#fff'; spaced(g, 'GAME DAY READY', w / 2, h * 0.78, w * 0.86, 30, HEAVY, 2, '900'); }
    if (i === 1) { g.fillStyle = ink; spaced(g, 'HAIL', w / 2, h * 0.3, w * 0.8, 90, SERIF, 4, 'bold'); spaced(g, 'PURDUE', w / 2, h * 0.5, w * 0.86, 64, SERIF, 4, 'bold'); motionP(g, w / 2, h * 0.76, 90); }
    if (i === 2) { drawPete(g, w / 2, h * 0.42, 0.9); g.fillStyle = GOLD; spaced(g, 'BOILER UP', w / 2, h * 0.82, w * 0.86, 40, HEAVY, 2, '900'); }
    if (i === 3) { g.fillStyle = BLACK; spaced(g, 'GRADUATING?', w / 2, h * 0.2, w * 0.86, 34, HEAVY, 1, '900'); g.font = `bold 24px ${SANS}`; g.fillText('DIPLOMA FRAMES', w / 2, h * 0.4); g.fillStyle = '#3a2b1c'; g.fillRect(48, h * 0.52, w - 96, 120); g.fillStyle = '#faf6ec'; g.fillRect(64, h * 0.52 + 16, w - 128, 88); }
  });
  return A;
}

// ---------------------------------------------------------------- tiling textures (drawn into K.tex)
export function drawWood(g, w, h) {
  const r = rng(5), rows = 8, rh = h / rows;
  for (let i = 0; i < rows; i++) {
    let x = -r() * w * 0.5;
    while (x < w) {
      const L = w * (0.35 + r() * 0.4), l = 62 + r() * 14;
      g.fillStyle = `hsl(${30 + r() * 6},${32 + r() * 10}%,${l}%)`; g.fillRect(x, i * rh, L, rh);
      for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(110,70,30,${0.04 + r() * 0.06})`; g.fillRect(x, i * rh + r() * rh, L, 1 + r() * 1.5); }
      g.fillStyle = 'rgba(60,40,20,0.35)'; g.fillRect(x, i * rh, 1.5, rh);
      x += L;
    }
    g.fillStyle = 'rgba(60,40,20,0.3)'; g.fillRect(0, i * rh, w, 1.5);
  }
}
export function drawTile(g, w, h) {
  const r = rng(9); g.fillStyle = '#d6d1c8'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = `hsl(36,${8 + r() * 4}%,${80 + r() * 4}%)`; g.fillRect(i * w / 2 + 2, j * h / 2 + 2, w / 2 - 4, h / 2 - 4); }
  for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '90,80,70'},${0.05 + r() * 0.06})`; g.fillRect(r() * w, r() * h, 2, 2); }
  g.fillStyle = '#b3aca0'; g.fillRect(0, 0, w, 2); g.fillRect(0, h / 2 - 1, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(w / 2 - 1, 0, 2, h);
}
export function drawCarpet(g, w, h) {
  const r = rng(3); g.fillStyle = '#3a3b3f'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 9000; k++) { const v = 40 + r() * 30; g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
  for (let k = 0; k < 220; k++) { g.fillStyle = 'rgba(207,185,145,0.35)'; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
}
export function drawCeil(g, w, h) {
  const r = rng(4); g.fillStyle = '#ecebe6'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 1800; k++) { g.fillStyle = `rgba(120,115,105,${0.08 + r() * 0.1})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1); }
  g.fillStyle = '#f8f8f6'; g.fillRect(0, 0, w, 4); g.fillRect(0, 0, 4, h); g.fillStyle = '#c8c6c0'; g.fillRect(0, 4, w, 1); g.fillRect(4, 0, 1, h);
}
export function drawSlat(g, w, h) {
  g.fillStyle = '#efede8'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += h / 8) { g.fillStyle = '#9d9a94'; g.fillRect(0, y, w, 5); g.fillStyle = '#5f5c57'; g.fillRect(0, y + 2, w, 2); }
}
export function drawOak(g, w, h) {
  const r = rng(8); g.fillStyle = '#b08458'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 120; k++) { g.strokeStyle = `rgba(${r() < 0.5 ? '90,55,25' : '210,170,120'},${0.1 + r() * 0.12})`; g.lineWidth = 1 + r() * 2; g.beginPath(); const y = r() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 12, w * 0.6, y + (r() - 0.5) * 12, w, y + (r() - 0.5) * 6); g.stroke(); }
}
export function drawMat(g, w, h) { g.fillStyle = '#2f3032'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { g.fillStyle = '#3e3f42'; g.fillRect(x, 0, 4, h); } }
export function drawPeg(g, w, h) { g.fillStyle = '#ebe8e2'; g.fillRect(0, 0, w, h); g.fillStyle = '#b9b5ad'; for (let x = 8; x < w; x += 16) for (let y = 8; y < h; y += 16) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); } }
