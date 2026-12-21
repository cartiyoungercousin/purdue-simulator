// Purdue Memorial Union interior: canvas textures (limestone ashlar, oak, parquet, flagstones, quarry tile,
// carpets, rugs, leaded / stained glass, flame) and two atlases (signage + art / plaques / flags), all drawn once.
import * as THREE from 'three';

const GOLD = '#cfb991', AGED = '#8e6f3e', BLACK = '#1b1b1b';

function prng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function speckle(g, w, h, n, cols, r, a = 0.25, sz = 2) {
  for (let i = 0; i < n; i++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.globalAlpha = a * r(); g.fillRect(r() * w, r() * h, sz * (0.5 + r()), sz * (0.5 + r())); }
  g.globalAlpha = 1;
}

export function makeTextures(K) {
  const T = {};
  // Indiana limestone ashlar: 2.4 m square, 4 courses of 0.6 m, blocks 1.2 m (half-bond)
  T.lime = K.tex('lime', 512, 512, (g, w, h) => {
    const r = prng(11);
    g.fillStyle = '#cbbd9c'; g.fillRect(0, 0, w, h);
    const ch = h / 4;
    for (let row = 0; row < 4; row++) {
      const off = row % 2 ? w / 4 : 0;
      for (let k = -1; k < 3; k++) {
        const x = off + k * (w / 2);
        const l = 196 + r() * 22, c = `rgb(${l + 8},${l - 2},${l - 30})`;
        g.fillStyle = c; g.fillRect(x + 2, row * ch + 2, w / 2 - 4, ch - 4);
        // tooled face: faint vertical drags
        g.globalAlpha = 0.08; g.fillStyle = '#7d6f55';
        for (let d = 0; d < 26; d++) g.fillRect(x + 4 + r() * (w / 2 - 8), row * ch + 4, 1, ch - 8);
        g.globalAlpha = 1;
      }
    }
    speckle(g, w, h, 5000, ['#a89a7c', '#e6dcc4', '#8f8268'], r, 0.35, 1.5);
    g.fillStyle = '#a3977d';
    for (let row = 0; row <= 4; row++) g.fillRect(0, row * ch - 2, w, 3);
    for (let row = 0; row < 4; row++) { const off = row % 2 ? w / 4 : 0; for (let k = -1; k < 3; k++) g.fillRect(off + k * (w / 2) - 1, row * ch, 3, ch); }
  });
  // smooth dressed limestone for trim / mouldings
  T.limeSmooth = K.tex('limeSmooth', 256, 256, (g, w, h) => {
    const r = prng(5); g.fillStyle = '#d8cbab'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 2500, ['#b9ab8d', '#efe6d0', '#a2957a'], r, 0.3, 1.2);
  });
  T.plaster = K.tex('plaster', 256, 256, (g, w, h) => {
    const r = prng(7); g.fillStyle = '#e8dcc3'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 1800, ['#d6c8ab', '#f3ead8'], r, 0.25, 6);
  });
  // dark fumed oak grain (beams, doors, furniture)
  T.oak = K.tex('oak', 512, 512, (g, w, h) => {
    const r = prng(3); g.fillStyle = '#4b2f1c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const y = r() * h, a = 2 + r() * 6, f = 0.004 + r() * 0.01, ph = r() * 6;
      g.strokeStyle = r() < 0.5 ? 'rgba(30,17,9,0.45)' : 'rgba(110,72,42,0.35)'; g.lineWidth = 0.6 + r() * 1.8;
      g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * f + ph) * a); g.stroke();
    }
  });
  // raised-panel oak wainscot, 1.2 m square tile (two panels across, one tier)
  T.panel = K.tex('panel', 512, 512, (g, w, h) => {
    const r = prng(9);
    g.drawImage(T.oak.image, 0, 0, w, h);
    g.fillStyle = 'rgba(25,14,7,0.35)'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2; k++) {
      const x0 = k * w / 2 + 34, y0 = 40, pw = w / 2 - 68, ph = h - 80;
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x0, y0, pw, ph);
      g.drawImage(T.oak.image, 0, r() * 200, 256, 300, x0 + 10, y0 + 10, pw - 20, ph - 20);
      g.fillStyle = 'rgba(255,220,170,0.10)'; g.fillRect(x0 + 10, y0 + 10, pw - 20, 6); g.fillRect(x0 + 10, y0 + 10, 6, ph - 20);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x0 + 10, y0 + ph - 16, pw - 20, 6); g.fillRect(x0 + pw - 16, y0 + 10, 6, ph - 20);
    }
  });
  // oak herringbone parquet, 1.6 m tile
  T.parquet = K.tex('parquet', 512, 512, (g, w, h) => {
    const r = prng(21); g.fillStyle = '#6a4325'; g.fillRect(0, 0, w, h);
    const L = 128, S = 32;
    g.save();
    for (let i = -8; i < 24; i++) for (let j = -8; j < 24; j++) {
      const x = i * S * 2 + (j % 2) * 0, y = j * S * 2;
      for (const flip of [0, 1]) {
        const l = 98 + r() * 18;
        g.fillStyle = `rgb(${l + 34},${l + 2},${l - 34})`;
        g.save(); g.translate(x + flip * S * 2, y); g.rotate(flip ? -Math.PI / 4 : Math.PI / 4);
        g.fillRect(0, 0, L * 0.7, S * 0.7); g.strokeStyle = 'rgba(40,20,8,0.45)'; g.lineWidth = 1.2; g.strokeRect(0, 0, L * 0.7, S * 0.7);
        g.restore();
      }
    }
    g.restore();
    g.fillStyle = 'rgba(255,230,190,0.05)'; g.fillRect(0, 0, w, h);
  });
  // black-and-white geometric floor (8Eleven bistro), 1.2 m tile
  T.geo = K.tex('geo', 256, 256, (g, w, h) => {
    g.fillStyle = '#e8e4da'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d1c1b';
    const s = w / 4;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { g.beginPath(); g.moveTo(i * s, j * s - s * 0.34); g.lineTo(i * s + s * 0.34, j * s); g.lineTo(i * s, j * s + s * 0.34); g.lineTo(i * s - s * 0.34, j * s); g.fill(); }
    g.strokeStyle = '#1d1c1b'; g.lineWidth = 2;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.strokeRect(i * s + s * 0.34, j * s + s * 0.34, s * 0.32, s * 0.32);
  });
  // Great Hall flagstones (limestone / travertine), 2.4 m tile
  T.flags = K.tex('flagstone', 512, 512, (g, w, h) => {
    const r = prng(31); g.fillStyle = '#8c8270'; g.fillRect(0, 0, w, h);
    const rows = [0, 128, 224, 352, 512];
    for (let i = 0; i < 4; i++) {
      let x = (i % 2) * 70 - 70;
      while (x < w) {
        const bw = 120 + r() * 110, l = 178 + r() * 26;
        g.fillStyle = `rgb(${l + 6},${l - 2},${l - 20})`;
        g.fillRect(x + 3, rows[i] + 3, bw - 6, rows[i + 1] - rows[i] - 6);
        x += bw;
      }
    }
    speckle(g, w, h, 4000, ['#9d927d', '#e2d8c2', '#7f7563'], r, 0.3, 1.5);
  });
  // corridor floor: red quarry tile with small black/gold inset diamonds, 1.2 m tile
  T.quarry = K.tex('quarry', 512, 512, (g, w, h) => {
    const r = prng(41); g.fillStyle = '#3a2418'; g.fillRect(0, 0, w, h);
    const n = 4, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const l = 120 + r() * 26; g.fillStyle = `rgb(${l + 40},${l - 38},${l - 62})`;
      g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
    }
    speckle(g, w, h, 2500, ['#5a2a1a', '#c47a5a'], r, 0.3, 2);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      g.fillStyle = (i + j) % 2 ? '#1c1714' : '#b8995c';
      g.beginPath(); g.moveTo(i * s, j * s - 14); g.lineTo(i * s + 14, j * s); g.lineTo(i * s, j * s + 14); g.lineTo(i * s - 14, j * s); g.fill();
    }
  });
  // 118 Lounge carpet: oxblood with a small gold diaper motif, 1 m tile
  T.carpet = K.tex('carpet', 256, 256, (g, w, h) => {
    const r = prng(51); g.fillStyle = '#5c1d1f'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 3000, ['#3e1012', '#7a2a2a'], r, 0.4, 2);
    g.strokeStyle = 'rgba(200,160,90,0.55)'; g.lineWidth = 3;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = i * 64 + 32, cy = j * 64 + 32;
      g.beginPath(); g.moveTo(cx, cy - 14); g.lineTo(cx + 14, cy); g.lineTo(cx, cy + 14); g.lineTo(cx - 14, cy); g.closePath(); g.stroke();
    }
  });
  // hotel lobby carpet (navy / gold geometric, 2020 renovation feel), 1.5 m tile
  T.hotelCarpet = K.tex('hotelCarpet', 256, 256, (g, w, h) => {
    const r = prng(61); g.fillStyle = '#1f2a3d'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 2500, ['#14202f', '#2d3a52'], r, 0.5, 2);
    g.strokeStyle = 'rgba(207,185,145,0.6)'; g.lineWidth = 4;
    g.beginPath(); g.arc(0, 0, 128, 0, Math.PI / 2); g.stroke(); g.beginPath(); g.arc(256, 256, 128, Math.PI, Math.PI * 1.5); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 100, 0, Math.PI / 2); g.stroke(); g.beginPath(); g.arc(256, 256, 100, Math.PI, Math.PI * 1.5); g.stroke();
  });
  // big Persian-style area rug (uv 0..1 over the rug)
  T.rug = K.tex('rug', 1024, 640, (g, w, h) => {
    const r = prng(71);
    g.fillStyle = '#6d1c1a'; g.fillRect(0, 0, w, h);
    const band = (m, c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.strokeRect(m, m, w - 2 * m, h - 2 * m); };
    band(24, '#1f2b45', 40); band(60, '#c79c52', 10); band(84, '#2e3b58', 22); band(104, '#c79c52', 4);
    g.fillStyle = '#c79c52';
    for (let x = 40; x < w - 30; x += 34) { g.beginPath(); g.arc(x, 24, 7, 0, 7); g.arc(x, h - 24, 7, 0, 7); g.fill(); }
    // central medallion
    g.save(); g.translate(w / 2, h / 2);
    for (let k = 0; k < 4; k++) { g.fillStyle = ['#1f2b45', '#c79c52', '#8a2a24', '#e4d2a8'][k]; g.beginPath(); g.ellipse(0, 0, 230 - k * 50, 150 - k * 34, 0, 0, 7); g.fill(); }
    g.restore();
    for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? 'rgba(200,156,82,0.35)' : 'rgba(30,40,70,0.35)'; g.fillRect(130 + r() * (w - 260), 130 + r() * (h - 260), 4, 4); }
    for (const [cx, cy] of [[130, 130], [w - 130, 130], [130, h - 130], [w - 130, h - 130]]) { g.fillStyle = '#1f2b45'; g.beginPath(); g.arc(cx, cy, 46, 0, 7); g.fill(); g.fillStyle = '#c79c52'; g.beginPath(); g.arc(cx, cy, 22, 0, 7); g.fill(); }
  }, { clamp: true });
  // leaded quarry glazing (diamond panes) with alpha; ~0.5 m per repeat
  T.leaded = K.tex('leaded', 256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(214,226,224,0.22)'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,40,38,0.95)'; g.lineWidth = 5;
    g.beginPath();
    for (let k = -2; k <= 2; k++) { g.moveTo(k * 128, 0); g.lineTo(k * 128 + 256, 256); g.moveTo(k * 128 + 256, 0); g.lineTo(k * 128, 256); }
    g.stroke();
  }, { repeat: [2, 2] });
  // stained glass (Collegiate Gothic: quarries with a coloured shield medallion), uv 0..1 per window
  T.stained = K.tex('stained', 256, 512, (g, w, h) => {
    const r = prng(81);
    g.fillStyle = '#d9cfa4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { const c = ['#e7dcb0', '#c9c08a', '#efe6c4', '#b9b47e'][Math.floor(r() * 4)]; g.fillStyle = c; g.fillRect(Math.floor(r() * 8) * 32, Math.floor(r() * 16) * 32, 32, 32); }
    // border
    g.fillStyle = '#7a1f22'; g.fillRect(0, 0, 18, h); g.fillRect(w - 18, 0, 18, h);
    g.fillStyle = '#1e3a6e'; for (let y = 10; y < h; y += 40) { g.fillRect(0, y, 18, 18); g.fillRect(w - 18, y, 18, 18); }
    // shield medallion
    g.save(); g.translate(w / 2, h * 0.52);
    g.fillStyle = '#2a4a8a'; g.beginPath(); g.arc(0, 0, 92, 0, 7); g.fill();
    g.fillStyle = '#b99a3c'; g.beginPath(); g.moveTo(-50, -60); g.lineTo(50, -60); g.lineTo(50, 10); g.quadraticCurveTo(50, 60, 0, 78); g.quadraticCurveTo(-50, 60, -50, 10); g.closePath(); g.fill();
    g.fillStyle = '#1b1b1b'; g.fillRect(-6, -60, 12, 135); g.fillRect(-50, -18, 100, 12);
    g.fillStyle = '#8a1f1f'; g.beginPath(); g.arc(0, -12, 14, 0, 7); g.fill();
    g.restore();
    g.strokeStyle = 'rgba(30,30,30,0.9)'; g.lineWidth = 3;
    for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  }, { clamp: true });
  // fire: alpha flame tongues
  T.fire = K.tex('fire', 256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const r = prng(91);
    for (let i = 0; i < 9; i++) {
      const x = 30 + r() * (w - 60), fh = 120 + r() * 120, fw = 30 + r() * 30;
      const gr = g.createLinearGradient(0, h, 0, h - fh);
      gr.addColorStop(0, 'rgba(255,190,80,0.95)'); gr.addColorStop(0.45, 'rgba(255,120,30,0.8)'); gr.addColorStop(1, 'rgba(200,40,10,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(x - fw, h); g.quadraticCurveTo(x - fw * 0.4, h - fh * 0.5, x, h - fh); g.quadraticCurveTo(x + fw * 0.4, h - fh * 0.5, x + fw, h); g.fill();
    }
  }, { clamp: true });
  // books on shelves (spines), 1 m tile
  T.books = K.tex('books', 512, 512, (g, w, h) => {
    const r = prng(101); g.fillStyle = '#2b1a0f'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 4; row++) {
      let x = 4; const y1 = (row + 1) * 128 - 10;
      while (x < w - 6) {
        const bw = 10 + r() * 16, bh = 70 + r() * 40;
        g.fillStyle = ['#6b1d1d', '#1f3550', '#2f4a2c', '#7b5a2b', '#3b2b4a', '#a08a5a', '#222'][Math.floor(r() * 7)];
        g.fillRect(x, y1 - bh, bw - 1, bh);
        g.fillStyle = 'rgba(220,190,120,0.6)'; g.fillRect(x + 2, y1 - bh + 10, bw - 5, 2); g.fillRect(x + 2, y1 - 16, bw - 5, 2);
        x += bw;
      }
      g.fillStyle = '#4a2e1b'; g.fillRect(0, y1, w, 10);
    }
  });
  return T;
}

// ---------------- atlases ----------------
// Shelf-packed regions on one canvas; each region gets uv rect [u0, v0, u1, v1] (v measured up from the bottom).
export class Atlas {
  constructor(size = 2048) { this.size = size; this.items = []; this.x = 0; this.y = 0; this.rowH = 0; this.page = 0; this.rect = {}; }
  add(name, w, h, draw) {
    if (this.x + w > this.size) { this.x = 0; this.y += this.rowH + 2; this.rowH = 0; }
    if (this.y + h > this.size) { this.page++; this.x = 0; this.y = 0; this.rowH = 0; }
    const it = { name, x: this.x, y: this.y, w, h, draw, page: this.page };
    this.items.push(it); this.x += w + 2; this.rowH = Math.max(this.rowH, h);
    const S = this.size; this.rect[name] = { page: this.page, uv: [it.x / S, 1 - (it.y + h) / S, (it.x + w) / S, 1 - it.y / S] };
    return this;
  }
  get pages() { return this.page + 1; }
  paint(g, page) { for (const it of this.items) { if (it.page !== page) continue; g.save(); g.beginPath(); g.rect(it.x, it.y, it.w, it.h); g.clip(); g.translate(it.x, it.y); it.draw(g, it.w, it.h); g.restore(); } }
}

function txt(g, s, x, y, size, color, o = {}) {
  g.font = `${o.weight || ''} ${size}px ${o.font || 'Georgia, "Times New Roman", serif'}`.trim();
  g.fillStyle = color; g.textAlign = o.align || 'center'; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = (o.ls || 0) + 'px';
  if (o.max) { const m = g.measureText(s).width; if (m > o.max) { g.save(); g.translate(x, y); g.scale(o.max / m, 1); g.fillText(s, 0, 0); g.restore(); if ('letterSpacing' in g) g.letterSpacing = '0px'; return; } }
  g.fillText(s, x, y);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
}
const SANS = 'Helvetica, Arial, sans-serif';

function bronze(g, w, h) {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#6d5130'); gr.addColorStop(0.5, '#8f6e40'); gr.addColorStop(1, '#5a4024');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#c9a565'; g.lineWidth = Math.max(3, w * 0.012); g.strokeRect(g.lineWidth, g.lineWidth, w - 2 * g.lineWidth, h - 2 * g.lineWidth);
}
function nameLines(g, x0, y0, w, h, cols, r, color = '#e2c98f') {
  g.fillStyle = color; const cw = w / cols;
  for (let c = 0; c < cols; c++) for (let y = y0; y < y0 + h; y += 9) { const lw = cw * (0.45 + r() * 0.4); g.globalAlpha = 0.85; g.fillRect(x0 + c * cw + 6, y, lw, 3.5); }
  g.globalAlpha = 1;
}

// simplified national flags for the International Flag Display (128 x 80 cells)
const FLAGS = [
  ['v', '#0055a4', '#ffffff', '#ef4135'], ['v', '#009246', '#ffffff', '#ce2b37'], ['h', '#000000', '#dd0000', '#ffce00'],
  ['india'], ['china'], ['japan'], ['korea'], ['brazil'], ['canada'], ['v', '#006847', '#ffffff', '#ce1126'],
  ['v', '#008751', '#ffffff', '#008751'], ['h', '#ff0000', '#ffffff'], ['h', '#ffffff', '#dc143c'], ['h', '#0057b7', '#ffd700'],
  ['h', '#ae1c28', '#ffffff', '#21468b'], ['h', '#aa151b', '#f1bf00', '#f1bf00', '#aa151b'], ['v', '#169b62', '#ffffff', '#ff883e'],
  ['v', '#000000', '#fdda24', '#ef3340'], ['h', '#fcd116', '#fcd116', '#003893', '#ce1126'], ['thai'], ['vietnam'], ['turkey'],
  ['bangla'], ['nordic', '#006aa7', '#fecc00'], ['nordic', '#ba0c2f', '#ffffff', '#00205b'], ['nordic', '#ffffff', '#002f6c'],
  ['nordic', '#c8102e', '#ffffff'], ['swiss'], ['uk'], ['usa'], ['h', '#0d5eaf', '#ffffff', '#0d5eaf', '#ffffff', '#0d5eaf'],
  ['h', '#74acdf', '#ffffff', '#74acdf'], ['h', '#ce1126', '#ffffff', '#000000'], ['v', '#d91023', '#ffffff', '#d91023'],
  ['h', '#ffffff', '#ffffff', '#d52b1e'], ['h', '#006b3f', '#fcd116', '#ce1126'], ['h', '#000000', '#bb0000', '#006600'],
  ['pak'], ['h', '#ce1126', '#ffffff', '#002868'], ['phil'],
];
function drawFlag(g, f, w, h) {
  const k = f[0];
  if (k === 'v' || k === 'h') { const c = f.slice(1); c.forEach((col, i) => { g.fillStyle = col; if (k === 'v') g.fillRect((i * w) / c.length, 0, w / c.length + 1, h); else g.fillRect(0, (i * h) / c.length, w, h / c.length + 1); }); return; }
  const disc = (x, y, rr, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); };
  switch (k) {
    case 'india': drawFlag(g, ['h', '#ff9933', '#ffffff', '#138808'], w, h); g.strokeStyle = '#000080'; g.lineWidth = 2; g.beginPath(); g.arc(w / 2, h / 2, h * 0.12, 0, 7); g.stroke(); break;
    case 'china': g.fillStyle = '#de2910'; g.fillRect(0, 0, w, h); disc(w * 0.17, h * 0.27, h * 0.12, '#ffde00'); for (const [x, y] of [[0.33, 0.12], [0.4, 0.22], [0.4, 0.38], [0.33, 0.48]]) disc(w * x, h * y, h * 0.04, '#ffde00'); break;
    case 'japan': g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); disc(w / 2, h / 2, h * 0.3, '#bc002d'); break;
    case 'korea': g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); disc(w / 2, h / 2, h * 0.25, '#cd2e3a'); g.fillStyle = '#0047a0'; g.beginPath(); g.arc(w / 2, h / 2, h * 0.25, 0, Math.PI); g.fill(); break;
    case 'brazil': g.fillStyle = '#009c3b'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffdf00'; g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w - 8, h / 2); g.lineTo(w / 2, h - 6); g.lineTo(8, h / 2); g.fill(); disc(w / 2, h / 2, h * 0.22, '#002776'); break;
    case 'canada': drawFlag(g, ['v', '#d80621', '#ffffff', '#ffffff', '#d80621'], w, h); g.fillStyle = '#d80621'; g.beginPath(); g.moveTo(w / 2, h * 0.18); g.lineTo(w * 0.6, h * 0.5); g.lineTo(w * 0.53, h * 0.62); g.lineTo(w * 0.53, h * 0.8); g.lineTo(w * 0.47, h * 0.8); g.lineTo(w * 0.47, h * 0.62); g.lineTo(w * 0.4, h * 0.5); g.fill(); break;
    case 'thai': drawFlag(g, ['h', '#a51931', '#f4f5f8', '#2d2a4a', '#2d2a4a', '#f4f5f8', '#a51931'], w, h); break;
    case 'vietnam': g.fillStyle = '#da251d'; g.fillRect(0, 0, w, h); star(g, w / 2, h / 2, h * 0.28, '#ffcd00'); break;
    case 'turkey': g.fillStyle = '#e30a17'; g.fillRect(0, 0, w, h); disc(w * 0.38, h / 2, h * 0.25, '#fff'); disc(w * 0.42, h / 2, h * 0.2, '#e30a17'); star(g, w * 0.58, h / 2, h * 0.1, '#fff'); break;
    case 'bangla': g.fillStyle = '#006a4e'; g.fillRect(0, 0, w, h); disc(w * 0.45, h / 2, h * 0.3, '#f42a41'); break;
    case 'nordic': g.fillStyle = f[1]; g.fillRect(0, 0, w, h); g.fillStyle = f[2]; g.fillRect(w * 0.3, 0, h * 0.2, h); g.fillRect(0, h * 0.4, w, h * 0.2); if (f[3]) { g.fillStyle = f[3]; g.fillRect(w * 0.33, 0, h * 0.1, h); g.fillRect(0, h * 0.45, w, h * 0.1); } break;
    case 'swiss': g.fillStyle = '#da291c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(w / 2 - 6, h * 0.2, 12, h * 0.6); g.fillRect(w / 2 - h * 0.3, h / 2 - 6, h * 0.6, 12); break;
    case 'uk': g.fillStyle = '#012169'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 14; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke(); g.strokeStyle = '#c8102e'; g.lineWidth = 5; g.stroke(); g.fillStyle = '#fff'; g.fillRect(w / 2 - 12, 0, 24, h); g.fillRect(0, h / 2 - 12, w, 24); g.fillStyle = '#c8102e'; g.fillRect(w / 2 - 7, 0, 14, h); g.fillRect(0, h / 2 - 7, w, 14); break;
    case 'usa': for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#fff' : '#b22234'; g.fillRect(0, (i * h) / 13, w, h / 13 + 1); } g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, w * 0.4, h * 0.54); g.fillStyle = '#fff'; for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) g.fillRect(4 + j * 8, 4 + i * 8, 2.5, 2.5); break;
    case 'pak': g.fillStyle = '#01411c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, 0, w * 0.25, h); disc(w * 0.62, h / 2, h * 0.26, '#fff'); disc(w * 0.66, h * 0.45, h * 0.22, '#01411c'); break;
    case 'phil': g.fillStyle = '#0038a8'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#ce1126'; g.fillRect(0, h / 2, w, h / 2); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.45, h / 2); g.lineTo(0, h); g.fill(); disc(w * 0.15, h / 2, h * 0.1, '#fcd116'); break;
    default: g.fillStyle = '#888'; g.fillRect(0, 0, w, h);
  }
}
function star(g, x, y, R, c) {
  g.fillStyle = c; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? R * 0.4 : R; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.fill();
}
export const FLAG_COUNT = FLAGS.length;

// Motion-P style mark (simplified block P with the slanted cut) for Purdue signage
function blockP(g, x, y, s, col = GOLD, edge = BLACK) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.transform(1, 0, -0.18, 1, 0, 0);
  const P = () => { g.beginPath(); g.moveTo(-30, 50); g.lineTo(-30, -50); g.lineTo(18, -50); g.quadraticCurveTo(48, -50, 48, -18); g.quadraticCurveTo(48, 14, 18, 14); g.lineTo(-2, 14); g.lineTo(-2, 50); g.closePath(); };
  g.lineWidth = 14; g.strokeStyle = edge; P(); g.stroke(); g.fillStyle = col; P(); g.fill();
  g.fillStyle = edge; g.beginPath(); g.rect(-2, -26, 22, 18); g.fill();
  g.restore();
}

export function makeAtlas(K) {
  const A = new Atlas(2048);
  const r = prng(2024);
  const carved = (label, sub) => (g, w, h) => { // carved limestone sign with gilt letters
    g.drawImage(K.tex('limeSmooth').image, 0, 0, w, h);
    g.strokeStyle = 'rgba(90,75,50,0.6)'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    txt(g, label, w / 2, sub ? h * 0.42 : h / 2, h * (sub ? 0.36 : 0.46), '#7a5a24', { ls: 6, max: w - 40 });
    if (sub) txt(g, sub, w / 2, h * 0.78, h * 0.16, '#5c4a2c', { ls: 3, max: w - 40 });
  };
  const brass = (label, sub) => (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d9b871'); gr.addColorStop(1, '#9a7a3c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = '#5c4320'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
    txt(g, label, w / 2, sub ? h * 0.38 : h / 2, h * (sub ? 0.32 : 0.42), '#2b1d0c', { ls: 3, max: w - 24 });
    if (sub) txt(g, sub, w / 2, h * 0.74, h * 0.2, '#3a2a12', { max: w - 24 });
  };
  A.add('greatHall', 768, 128, carved('GREAT HALL'))
    .add('westLounge', 640, 112, carved('WEST MAIN LOUNGE'))
    .add('eastLounge', 640, 112, carved('EAST MAIN LOUNGE'))
    .add('lounge118', 400, 112, carved('118 LOUNGE'))
    .add('westGreat', 768, 150, carved('WEST GREAT HALL', 'INTERNATIONAL FLAG DISPLAY'))
    .add('presGallery', 512, 128, brass('PRESIDENTIAL GALLERY', 'Busts of the Presidents of Purdue University'))
    .add('southBall', 384, 96, brass('SOUTH BALLROOM'))
    .add('northBall', 384, 96, brass('NORTH BALLROOM'))
    .add('powmia', 256, 128, brass('POW / MIA', 'Chair of Honor'))
    .add('lincolnPlq', 256, 96, brass('ABRAHAM LINCOLN', 'Gift of the Class of 1904'))
    .add('rossPlq', 256, 96, brass('DAVID E. ROSS', 'Benefactor'));
  // info desk, wayfinding and venue signs (lit)
  A.add('info', 512, 128, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, h - 10, w, 10); txt(g, 'INFORMATION', w / 2 - 30, h * 0.42, h * 0.36, '#fff', { font: SANS, weight: 'bold', ls: 8 }); txt(g, 'Purdue Memorial Union  ·  Welcome Desk', w / 2 - 30, h * 0.76, h * 0.15, GOLD, { font: SANS }); g.fillStyle = GOLD; g.beginPath(); g.arc(w - 50, h / 2, 30, 0, 7); g.fill(); txt(g, 'i', w - 50, h / 2 + 2, 44, '#111', { font: SANS, weight: 'bold' }); });
  A.add('leaps', 640, 160, (g, w, h) => {
    g.fillStyle = '#16302a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d8c79a'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20);
    txt(g, 'LEAPS', w / 2, h * 0.42, h * 0.46, '#f1e6c8', { ls: 18, weight: 'bold' }); txt(g, 'C O F F E E', w / 2, h * 0.78, h * 0.15, '#d8c79a', { font: SANS, ls: 6 });
    // leaping-frog-ish arc mark
    g.strokeStyle = '#d8c79a'; g.lineWidth = 5; g.beginPath(); g.arc(70, h * 0.62, 34, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.beginPath(); g.arc(w - 70, h * 0.62, 34, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  });
  const menu = (title, items) => (g, w, h) => {
    g.fillStyle = '#161616'; g.fillRect(0, 0, w, h); g.strokeStyle = '#6a5a3a'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    txt(g, title, w / 2, 30, 26, '#e9dcb8', { weight: 'bold', ls: 4 });
    items.forEach((it, i) => { txt(g, it[0], 24, 70 + i * 30, 19, '#f3f0e8', { font: SANS, align: 'left' }); txt(g, it[1], w - 24, 70 + i * 30, 19, '#d8c79a', { font: SANS, align: 'right' }); });
  };
  A.add('menu1', 384, 288, menu('ESPRESSO', [['Drip Coffee', '2.75'], ['Americano', '3.45'], ['Latte', '4.65'], ['Cappuccino', '4.45'], ['Mocha', '4.95'], ['Cold Brew', '4.25'], ['Chai Latte', '4.75']]))
    .add('menu2', 384, 288, menu('BAKERY & TEA', [['Croissant', '3.25'], ['Blueberry Muffin', '3.50'], ['Scone of the Day', '3.75'], ['Breakfast Sandwich', '6.95'], ['Hot Tea', '2.95'], ['Matcha Latte', '5.25'], ['Hot Chocolate', '3.95']]));
  A.add('boilerUp', 768, 160, (g, w, h) => {
    g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, w, h);
    g.shadowColor = '#f5d27a'; g.shadowBlur = 18;
    txt(g, 'BOILER UP BAR', w / 2, h * 0.5, h * 0.48, '#f8dc8c', { weight: 'bold', ls: 6, font: SANS });
    g.shadowBlur = 0;
  });
  A.add('eightEleven', 768, 160, (g, w, h) => {
    g.fillStyle = '#1d1d1f'; g.fillRect(0, 0, w, h);
    txt(g, '8ELEVEN', w / 2, h * 0.42, h * 0.46, '#f2efe8', { font: SANS, weight: '300', ls: 14 });
    g.fillStyle = GOLD; g.fillRect(w / 2 - 120, h * 0.66, 240, 2);
    txt(g, 'MODERN BISTRO', w / 2, h * 0.8, h * 0.13, GOLD, { font: SANS, ls: 8 });
  });
  A.add('unionClub', 896, 192, (g, w, h) => {
    g.fillStyle = '#1b2333'; g.fillRect(0, 0, w, h);
    txt(g, 'THE UNION CLUB HOTEL', w / 2, h * 0.38, h * 0.26, '#e9dcb8', { ls: 10, max: w - 60 });
    txt(g, 'AT PURDUE UNIVERSITY', w / 2, h * 0.64, h * 0.12, GOLD, { font: SANS, ls: 8 });
    txt(g, 'AUTOGRAPH COLLECTION HOTELS', w / 2, h * 0.84, h * 0.08, '#b9b2a2', { font: SANS, ls: 6 });
  });
  A.add('ucArrow', 640, 112, (g, w, h) => { g.fillStyle = '#1b2333'; g.fillRect(0, 0, w, h); txt(g, 'Union Club Hotel  ·  Leaps Coffee  ·  Boiler Up Bar  →', w / 2, h / 2, 30, '#e9dcb8', { font: SANS, max: w - 30 }); });
  A.add('pfcu', 768, 128, (g, w, h) => {
    g.fillStyle = '#f7f7f5'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.fillRect(0, 0, 128, h); blockP(g, 64, h / 2, 80);
    txt(g, 'Purdue Federal', 148, h * 0.38, h * 0.3, '#111', { font: SANS, weight: 'bold', align: 'left' }); txt(g, 'CREDIT UNION', 150, h * 0.72, h * 0.18, '#8e6f3e', { font: SANS, ls: 8, align: 'left' });
  });
  A.add('atm', 160, 128, (g, w, h) => { g.fillStyle = '#0e2a4a'; g.fillRect(0, 0, w, h); txt(g, 'Welcome', w / 2, h * 0.35, 22, '#fff', { font: SANS }); txt(g, 'Insert card', w / 2, h * 0.65, 15, '#9fc4ea', { font: SANS }); });
  A.add('ups', 512, 128, (g, w, h) => { g.fillStyle = '#351c15'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffb500'; g.beginPath(); g.moveTo(30, 20); g.lineTo(100, 20); g.lineTo(100, 80); g.quadraticCurveTo(65, 112, 30, 80); g.fill(); txt(g, 'ups', 65, 58, 30, '#351c15', { font: SANS, weight: 'bold' }); txt(g, 'The UPS Store', 300, h / 2, 46, '#fff', { font: SANS, weight: 'bold', max: 370 }); });
  A.add('fidelity', 512, 128, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#368727'; g.fillRect(0, h - 14, w, 14); txt(g, 'Fidelity', w / 2, h * 0.38, 54, '#368727', { font: SANS, weight: 'bold' }); txt(g, 'INVESTMENTS', w / 2, h * 0.74, 22, '#368727', { font: SANS, ls: 10 }); });
  A.add('evans', 512, 128, (g, w, h) => { g.fillStyle = '#20343f'; g.fillRect(0, 0, w, h); txt(g, 'EVANS & TAYLOR', w / 2, h * 0.4, 44, '#fff', { font: SANS, ls: 3, max: w - 30 }); txt(g, 'EYE CARE GROUP', w / 2, h * 0.75, 20, '#9cc6d8', { font: SANS, ls: 6 }); });
  A.add('ucSales', 512, 96, (g, w, h) => { g.fillStyle = '#1b2333'; g.fillRect(0, 0, w, h); txt(g, 'Union Club Hotel  ·  Sales & Events', w / 2, h / 2, 28, '#e9dcb8', { max: w - 30 }); });
  A.add('wayfind', 640, 256, (g, w, h) => {
    g.fillStyle = '#121212'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, 10, h);
    const L = [['↑', 'South Ballroom'], ['↓', 'Ground Floor · Atlas Family Marketplace'], ['←', 'West Great Hall · Main Lounges'], ['→', 'Great Hall · 118 · Union Club Hotel']];
    L.forEach(([a, s], i) => { txt(g, a, 46, 36 + i * 60, 40, GOLD, { font: SANS, weight: 'bold' }); txt(g, s, 90, 36 + i * 60, 28, '#f2f2f2', { font: SANS, align: 'left', max: w - 110 }); });
  });
  A.add('market', 640, 256, (g, w, h) => {
    g.fillStyle = '#121212'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, h - 10, w, 10);
    txt(g, 'ATLAS FAMILY MARKETPLACE', w / 2, 40, 34, GOLD, { font: SANS, weight: 'bold', ls: 3, max: w - 30 });
    txt(g, 'Ground Floor  ↓', w / 2, 82, 24, '#fff', { font: SANS });
    const v = ['Starbucks', 'Walk-On\'s', 'Sushi Boss', 'Choolaah', 'Burgers + Fries', 'Anyway You Slice It', 'KNOW Eatery', 'Zen', 'DSJ Asian Grill', 'Tenders, Love & Chicken', 'Boilermaker Market', 'Food Lab'];
    v.forEach((s, i) => txt(g, s, 40 + (i % 2) * 300, 120 + Math.floor(i / 2) * 22, 18, '#ddd', { font: SANS, align: 'left' }));
  });
  A.add('restroom', 256, 128, (g, w, h) => { g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, w, h); txt(g, 'RESTROOMS', w / 2, h * 0.78, 24, '#fff', { font: SANS, ls: 3 }); g.fillStyle = '#fff'; g.beginPath(); g.arc(90, 26, 9, 0, 7); g.arc(166, 26, 9, 0, 7); g.fill(); g.fillRect(83, 38, 14, 40); g.beginPath(); g.moveTo(166, 38); g.lineTo(182, 78); g.lineTo(150, 78); g.fill(); });
  // bronze memorials
  A.add('memorial', 640, 400, (g, w, h) => {
    bronze(g, w, h);
    txt(g, 'PURDUE MEMORIAL UNION', w / 2, 50, 34, '#f0d9a0', { ls: 4 });
    txt(g, 'ERECTED BY STUDENTS, ALUMNI AND FRIENDS', w / 2, 100, 20, '#e8cf94', { ls: 2 });
    txt(g, 'IN MEMORY OF THE PURDUE MEN AND WOMEN', w / 2, 140, 20, '#e8cf94', { ls: 2 });
    txt(g, 'WHO SERVED AND THOSE WHO GAVE THEIR LIVES', w / 2, 170, 20, '#e8cf94', { ls: 2 });
    txt(g, 'FOR THEIR COUNTRY', w / 2, 200, 20, '#e8cf94', { ls: 2 });
    g.strokeStyle = '#e2c98f'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2 - 120, 236); g.lineTo(w / 2 + 120, 236); g.stroke();
    nameLines(g, 40, 260, w - 80, 110, 4, r);
  });
  A.add('honor1', 384, 512, (g, w, h) => { bronze(g, w, h); txt(g, 'WORLD WAR I', w / 2, 40, 28, '#f0d9a0', { ls: 3 }); txt(g, 'HONOR ROLL', w / 2, 74, 20, '#e8cf94', { ls: 3 }); nameLines(g, 24, 104, w - 48, h - 140, 2, r); });
  A.add('honor2', 384, 512, (g, w, h) => { bronze(g, w, h); txt(g, 'WORLD WAR II', w / 2, 40, 28, '#f0d9a0', { ls: 3 }); txt(g, 'HONOR ROLL', w / 2, 74, 20, '#e8cf94', { ls: 3 }); nameLines(g, 24, 104, w - 48, h - 140, 3, r); });
  A.add('korea', 320, 256, (g, w, h) => { bronze(g, w, h); txt(g, 'KOREAN CONFLICT', w / 2, 36, 22, '#f0d9a0', { ls: 2 }); txt(g, 'MEMORIAL', w / 2, 64, 16, '#e8cf94', { ls: 3 }); nameLines(g, 24, 90, w - 48, h - 120, 2, r); });
  A.add('vietnam', 320, 256, (g, w, h) => { bronze(g, w, h); txt(g, 'VIETNAM CONFLICT', w / 2, 36, 22, '#f0d9a0', { ls: 2 }); txt(g, 'MEMORIAL', w / 2, 64, 16, '#e8cf94', { ls: 3 }); nameLines(g, 24, 90, w - 48, h - 120, 2, r); });
  A.add('donors', 512, 256, (g, w, h) => { bronze(g, w, h); txt(g, 'LIFE MEMBERS', w / 2, 34, 24, '#f0d9a0', { ls: 4 }); nameLines(g, 24, 60, w - 48, h - 84, 5, r); });
  // portraits of presidents (oil, dark backgrounds) and sepia history photos
  for (let i = 0; i < 4; i++) A.add('portrait' + i, 192, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h * 0.5, h * 0.7); gr.addColorStop(0, ['#5a4a35', '#4a4f45', '#55403a', '#3f4655'][i]); gr.addColorStop(1, '#16110c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1a1a1a'; g.beginPath(); g.ellipse(w / 2, h * 0.92, w * 0.42, h * 0.32, 0, 0, 7); g.fill();
    g.fillStyle = '#e8e2d6'; g.beginPath(); g.moveTo(w / 2 - 16, h * 0.62); g.lineTo(w / 2 + 16, h * 0.62); g.lineTo(w / 2, h * 0.8); g.fill();
    g.fillStyle = ['#d8b49a', '#cfa88a', '#d9b8a0', '#c89c80'][i]; g.beginPath(); g.ellipse(w / 2, h * 0.42, w * 0.17, h * 0.15, 0, 0, 7); g.fill();
    g.fillStyle = ['#ccc', '#3a2a1a', '#888', '#5a4a3a'][i]; g.beginPath(); g.ellipse(w / 2, h * 0.31, w * 0.17, h * 0.07, 0, Math.PI, 0); g.fill();
    g.strokeStyle = '#b8954c'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
  });
  const photoScenes = [
    (g, w, h) => { g.fillStyle = '#c9b48f'; g.fillRect(0, h * 0.55, w, h); g.fillStyle = '#8a6a48'; g.fillRect(w * 0.15, h * 0.2, w * 0.7, h * 0.4); g.fillStyle = '#6a4e34'; g.fillRect(w * 0.44, h * 0.05, w * 0.12, h * 0.35); for (let i = 0; i < 7; i++) g.fillRect(w * 0.2 + i * w * 0.09, h * 0.3, w * 0.04, h * 0.08); },
    (g, w, h) => { g.fillStyle = '#b8a07a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 30; i++) { g.fillStyle = '#4a3a2a'; g.beginPath(); g.arc(20 + (i % 10) * (w - 40) / 9, h * 0.35 + Math.floor(i / 10) * 40, 9, 0, 7); g.fill(); g.fillRect(12 + (i % 10) * (w - 40) / 9, h * 0.35 + Math.floor(i / 10) * 40 + 8, 16, 26); } },
    (g, w, h) => { g.fillStyle = '#d0bd98'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a4630'; g.fillRect(0, h * 0.7, w, h); g.fillStyle = '#3a2e20'; g.beginPath(); g.moveTo(w * 0.1, h * 0.7); g.lineTo(w * 0.3, h * 0.3); g.lineTo(w * 0.5, h * 0.7); g.fill(); g.fillRect(w * 0.55, h * 0.45, w * 0.35, h * 0.25); },
    (g, w, h) => { g.fillStyle = '#c4ad86'; g.fillRect(0, 0, w, h); g.fillStyle = '#4d3b28'; g.fillRect(w * 0.1, h * 0.5, w * 0.8, h * 0.12); for (let i = 0; i < 6; i++) g.fillRect(w * 0.12 + i * w * 0.13, h * 0.62, w * 0.04, h * 0.25); g.fillStyle = '#7a6040'; g.fillRect(w * 0.3, h * 0.15, w * 0.4, h * 0.3); },
  ];
  for (let i = 0; i < 4; i++) A.add('photo' + i, 256, 192, (g, w, h) => { photoScenes[i](g, w, h); g.fillStyle = 'rgba(120,90,50,0.25)'; g.fillRect(0, 0, w, h); speckle(g, w, h, 800, ['#2a2016', '#efe0c0'], r, 0.2, 1.5); g.strokeStyle = '#f2ead8'; g.lineWidth = 12; g.strokeRect(0, 0, w, h); });
  A.add('pmu100', 512, 256, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 8); txt(g, 'PMU 100', w / 2, 70, 64, GOLD, { font: SANS, weight: 'bold', ls: 6 }); txt(g, '1924 – 2024', w / 2, 128, 28, '#fff', { font: SANS, ls: 4 }); txt(g, 'A Century as the Living Room of Campus', w / 2, 180, 22, '#ddd', { max: w - 40 }); });
  // TV screens: Purdue basketball broadcast, and a highlights screen
  A.add('tv1', 384, 216, (g, w, h) => {
    g.fillStyle = '#c99a5b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(w / 2, h * 0.6, 40, 0, 7); g.stroke(); g.strokeRect(-2, h * 0.3, w * 0.25, h * 0.6); g.strokeRect(w * 0.75, h * 0.3, w * 0.26, h * 0.6);
    g.fillStyle = '#000'; g.font = 'bold 40px Georgia'; g.globalAlpha = 0.25; blockP(g, w / 2, h * 0.6, 50, '#000', '#000'); g.globalAlpha = 1;
    for (let i = 0; i < 10; i++) { const x = 40 + r() * (w - 80), y = h * 0.35 + r() * h * 0.5; g.fillStyle = i < 5 ? '#ddd' : '#111'; g.fillRect(x, y, 8, 20); g.fillStyle = '#3a2a1a'; g.beginPath(); g.arc(x + 4, y - 4, 4, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillRect(10, h - 34, w - 20, 26); txt(g, 'PUR 71  ·  IU 64   2nd 4:12', w / 2, h - 21, 16, '#fff', { font: SANS, weight: 'bold' });
  });
  A.add('tv2', 384, 216, (g, w, h) => { g.fillStyle = '#2b6b2b'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 2; for (let x = 20; x < w; x += 38) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillRect(10, h - 34, w - 20, 26); txt(g, 'PURDUE 24  ·  MICH ST 17   3rd 8:40', w / 2, h - 21, 15, '#fff', { font: SANS, weight: 'bold' }); for (let i = 0; i < 12; i++) { g.fillStyle = i < 6 ? GOLD : '#fff'; g.fillRect(80 + (i % 6) * 40 + r() * 10, 70 + Math.floor(i / 6) * 40, 9, 16); } });
  A.add('laptop', 64, 40, (g, w, h) => { g.fillStyle = '#dfe8f2'; g.fillRect(0, 0, w, h); g.fillStyle = '#3d6fb6'; g.fillRect(0, 0, w, 6); g.fillStyle = '#9aa'; for (let y = 10; y < h - 4; y += 5) g.fillRect(4, y, 20 + (y * 7) % 30, 2); });
  A.add('laptop2', 64, 40, (g, w, h) => { g.fillStyle = '#1e1e1e'; g.fillRect(0, 0, w, h); g.fillStyle = '#c586c0'; for (let y = 4; y < h - 2; y += 4) { g.fillStyle = ['#569cd6', '#ce9178', '#6a9955', '#dcdcaa'][(y / 4) % 4]; g.fillRect(4 + (y % 12), y, 14 + (y * 13) % 34, 2); } });
  A.add('campusModel', 512, 384, (g, w, h) => {
    g.fillStyle = '#6f8f4f'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8d0bc';
    g.fillRect(0, h * 0.48, w, 10); g.fillRect(w * 0.45, 0, 10, h); g.fillRect(w * 0.2, h * 0.2, w * 0.6, 6); g.fillRect(w * 0.7, 0, 6, h);
    g.fillStyle = '#4f6f3a'; for (let i = 0; i < 160; i++) { g.beginPath(); g.arc(r() * w, r() * h, 3 + r() * 3, 0, 7); g.fill(); }
    g.fillStyle = '#3a6ea5'; g.beginPath(); g.arc(w * 0.47, h * 0.3, 10, 0, 7); g.fill();
  });
  A.add('hotelArt', 512, 320, (g, w, h) => { // vintage Purdue photo collage wall
    g.fillStyle = '#1b2333'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 12; i++) { const x = 10 + (i % 4) * 125, y = 10 + Math.floor(i / 4) * 102; g.fillStyle = '#f2ead8'; g.fillRect(x, y, 115, 92); g.save(); g.translate(x + 6, y + 6); g.beginPath(); g.rect(0, 0, 103, 80); g.clip(); photoScenes[i % 4](g, 103, 80); g.fillStyle = 'rgba(120,90,50,0.3)'; g.fillRect(0, 0, 103, 80); g.restore(); }
  });
  A.add('pBanner', 256, 512, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 12); g.fillRect(0, h - 70, w, 4); blockP(g, w / 2, h * 0.4, 150); txt(g, 'BOILER UP', w / 2, h - 36, 34, GOLD, { font: SANS, weight: 'bold', ls: 4 }); });
  A.add('pastry', 256, 96, (g, w, h) => { g.fillStyle = '#f3ead8'; g.fillRect(0, 0, w, h); for (let i = 0; i < 14; i++) { g.fillStyle = ['#c58a45', '#9b5a2a', '#e3b46a', '#6b3a1f'][i % 4]; g.beginPath(); g.ellipse(16 + (i % 7) * 34, 26 + Math.floor(i / 7) * 44, 14, 10, 0, 0, 7); g.fill(); } });
  A.add('bottles', 512, 256, (g, w, h) => { g.fillStyle = '#20150e'; g.fillRect(0, 0, w, h); for (let row = 0; row < 3; row++) { g.fillStyle = '#5a3a20'; g.fillRect(0, (row + 1) * 85 - 6, w, 6); for (let i = 0; i < 22; i++) { const x = 8 + i * 23, bh = 40 + r() * 25, y = (row + 1) * 85 - 6; g.fillStyle = ['#3a5a2a', '#7a4a1a', '#c9b07a', '#2a2a40', '#8a1a1a', '#ddd'][Math.floor(r() * 6)]; g.fillRect(x, y - bh, 14, bh); g.fillRect(x + 4, y - bh - 14, 6, 14); } } });
  A.add('frieze', 512, 64, (g, w, h) => { g.fillStyle = '#3a2416'; g.fillRect(0, 0, w, h); g.fillStyle = '#b08a4a'; g.fillRect(0, 4, w, 3); g.fillRect(0, h - 7, w, 3); for (let x = 0; x < w; x += 64) { g.fillStyle = '#7a2420'; g.beginPath(); g.moveTo(x + 32, 12); g.lineTo(x + 52, 32); g.lineTo(x + 32, 52); g.lineTo(x + 12, 32); g.fill(); g.fillStyle = '#c9a25a'; g.beginPath(); g.arc(x + 32, 32, 6, 0, 7); g.fill(); g.fillStyle = '#2a4a6a'; g.fillRect(x + 2, 28, 8, 8); g.fillRect(x + 54, 28, 8, 8); } });
  A.add('elevator', 256, 64, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); txt(g, 'ELEVATORS', w / 2, h / 2, 26, '#e9dcb8', { font: SANS, ls: 5 }); });
  A.add('frontDesk', 512, 96, (g, w, h) => { g.fillStyle = '#1b2333'; g.fillRect(0, 0, w, h); txt(g, 'FRONT DESK  ·  CHECK-IN', w / 2, h / 2, 30, '#e9dcb8', { font: SANS, ls: 4, max: w - 30 }); });
  A.add('lobbyBar', 384, 96, (g, w, h) => { g.fillStyle = '#1b2333'; g.fillRect(0, 0, w, h); txt(g, 'LOBBY BAR', w / 2, h / 2, 40, GOLD, { ls: 8 }); });
  // cork notice board with pinned sheets (deliberately unreadable: no invented events)
  A.add('bulletin', 384, 288, (g, w, h) => {
    g.fillStyle = '#4b2f1c'; g.fillRect(0, 0, w, h); g.fillStyle = '#a97f50'; g.fillRect(14, 14, w - 28, h - 28);
    speckle(g, w, h, 1400, ['#8a6238', '#c49a68'], r, 0.5, 2);
    for (let i = 0; i < 11; i++) {
      const pw = 54 + r() * 34, ph = 66 + r() * 40, x = 24 + (i % 4) * 86 + r() * 10, y = 24 + Math.floor(i / 4) * 82 + r() * 8;
      g.fillStyle = ['#f2efe6', '#f2efe6', GOLD, '#dbe6ee', '#1b1b1b'][i % 5]; g.fillRect(x, y, pw, Math.min(ph, h - 24 - y));
      g.fillStyle = i % 5 === 4 ? GOLD : '#444'; g.globalAlpha = 0.65; g.fillRect(x + 6, y + 8, pw - 12, 7); for (let k = 0; k < 5; k++) g.fillRect(x + 6, y + 24 + k * 8, (pw - 12) * (0.4 + r() * 0.6), 2.5); g.globalAlpha = 1;
      g.fillStyle = '#b3261e'; g.beginPath(); g.arc(x + pw / 2, y + 3, 3.5, 0, 7); g.fill();
    }
  });
  // wood collage of the campus (8Eleven): inlaid strips of different timbers
  A.add('woodCollage', 768, 320, (g, w, h) => {
    const woods = ['#7a5230', '#946a40', '#5e3d22', '#b08a58', '#4a2e1a', '#c4a070', '#855a36'];
    const pick = () => woods[Math.floor(r() * woods.length)];
    for (let y = 0; y < h; y += 16) { let x = -r() * 60; while (x < w) { const bw = 40 + r() * 90; g.fillStyle = pick(); g.fillRect(x, y, bw, 16); g.strokeStyle = 'rgba(30,18,8,0.55)'; g.strokeRect(x, y, bw, 16); x += bw; } }
    const block = (x, top, bw, col) => { g.fillStyle = col; g.fillRect(x, top, bw, h - 40 - top); g.strokeStyle = '#2a1a0c'; g.lineWidth = 3; g.strokeRect(x, top, bw, h - 40 - top); g.fillStyle = 'rgba(30,18,8,0.7)'; for (let yy = top + 14; yy < h - 60; yy += 26) for (let xx = x + 10; xx < x + bw - 12; xx += 22) g.fillRect(xx, yy, 9, 14); };
    block(40, 150, 130, '#8a4a30'); block(180, 180, 110, '#a85f3c'); block(300, 40, 46, '#9a5434'); block(360, 160, 150, '#8a4a30'); block(530, 190, 90, '#c4a070'); block(630, 140, 100, '#8a4a30');
    g.fillStyle = '#2a1a0c'; g.beginPath(); g.moveTo(296, 40); g.lineTo(323, 8); g.lineTo(350, 40); g.fill(); g.fillStyle = '#e8dcc0'; g.beginPath(); g.arc(323, 74, 14, 0, 7); g.fill(); // the Bell Tower
    g.fillStyle = '#5e3d22'; g.fillRect(0, h - 40, w, 40);
    g.strokeStyle = '#2a1a0c'; g.lineWidth = 14; g.strokeRect(0, 0, w, h);
  });
  // chemical structure diagram (Boiler Up Bar): a plain fused-ring drawing
  A.add('chem', 512, 256, (g, w, h) => {
    g.fillStyle = '#14120f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8c79a'; g.fillStyle = '#d8c79a'; g.lineWidth = 3;
    const hex = (cx, cy, R2) => { const p = []; for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; p.push([cx + Math.cos(a) * R2, cy + Math.sin(a) * R2]); } g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke(); for (let i = 0; i < 6; i += 2) { const [a, b] = p[i], [c, d] = p[(i + 1) % 6]; g.beginPath(); g.moveTo(a * 0.8 + cx * 0.2, b * 0.8 + cy * 0.2); g.lineTo(c * 0.8 + cx * 0.2, d * 0.8 + cy * 0.2); g.stroke(); } };
    hex(150, 128, 48); hex(233, 128, 48); hex(274, 200 - 0.0, 48);
    g.beginPath(); g.moveTo(108, 104); g.lineTo(66, 80); g.lineTo(34, 100); g.moveTo(275, 104); g.lineTo(318, 80); g.lineTo(360, 104); g.lineTo(402, 80); g.lineTo(444, 104); g.moveTo(360, 104); g.lineTo(360, 150); g.stroke();
    txt(g, 'OH', 34, 112, 26, '#d8c79a', { font: SANS }); txt(g, 'O', 360, 168, 26, '#d8c79a', { font: SANS }); txt(g, 'OH', 466, 116, 26, '#d8c79a', { font: SANS });
    g.strokeStyle = GOLD; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
  });
  A.add('exit', 192, 80, (g, w, h) => { g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, w, h); txt(g, 'EXIT', w / 2, h / 2 + 2, 52, '#b3261e', { font: SANS, weight: 'bold', ls: 6 }); });
  // flags of the International Flag Display
  FLAGS.forEach((f, i) => A.add('flag' + i, 128, 80, (g, w, h) => drawFlag(g, f, w, h)));
  A.add('flagUSA', 192, 120, (g, w, h) => drawFlag(g, ['usa'], w, h));
  A.add('flagIN', 192, 120, (g, w, h) => { g.fillStyle = '#002469'; g.fillRect(0, 0, w, h); g.fillStyle = '#c9a54a'; g.beginPath(); g.moveTo(w / 2 - 10, h * 0.62); g.lineTo(w / 2, h * 0.3); g.lineTo(w / 2 + 10, h * 0.62); g.fill(); for (let i = 0; i < 19; i++) { const a = Math.PI + (i / 18) * Math.PI; g.fillRect(w / 2 + Math.cos(a) * 40 - 2, h * 0.5 + Math.sin(a) * 34 - 2, 4, 4); } });
  A.add('flagPurdue', 192, 120, (g, w, h) => { g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, h * 0.82, w, h * 0.18); blockP(g, w / 2, h * 0.45, 70); });
  A.add('flagPOW', 192, 120, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); txt(g, 'POW*MIA', w / 2, 20, 18, '#fff', { font: SANS, weight: 'bold' }); g.fillStyle = '#eee'; g.beginPath(); g.arc(w / 2, h * 0.55, 26, 0, 7); g.fill(); txt(g, 'YOU ARE NOT FORGOTTEN', w / 2, h - 12, 11, '#fff', { font: SANS }); });
  return A;
}
