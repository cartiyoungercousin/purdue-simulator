// Elliott Hall of Music interior: canvas textures, the material set and two sign atlases (printed + glowing).
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const noise = (g, w, h, n, cols, a, sz = 2, seed = 3) => {
  const r = rng(seed);
  for (let i = 0; i < n; i++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.globalAlpha = a * (0.4 + r() * 0.6); const s = sz * (0.5 + r()); g.fillRect(r() * w, r() * h, s, s); }
  g.globalAlpha = 1;
};

export function materials(K) {
  const T = {};
  T.plaster = K.tex('plaster', 256, 256, (g, w, h) => { g.fillStyle = '#e6d8bd'; g.fillRect(0, 0, w, h); noise(g, w, h, 2600, ['#f4ead6', '#cbbb9c'], 0.25, 3); });
  T.house = K.tex('housePlaster', 256, 256, (g, w, h) => { g.fillStyle = '#b89d72'; g.fillRect(0, 0, w, h); noise(g, w, h, 2400, ['#cdb489', '#9d8158'], 0.22, 3, 5); });
  T.walnut = K.tex('walnut', 256, 512, (g, w, h) => {
    g.fillStyle = '#5b3b23'; g.fillRect(0, 0, w, h); const r = rng(9);
    for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(${r() < 0.5 ? '40,24,12' : '120,82,50'},${0.15 + r() * 0.25})`; g.lineWidth = 1 + r() * 2; const x = r() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 8 * (r() - 0.5), h / 3, x + 10 * (r() - 0.5), h * 0.66, x + 6 * (r() - 0.5), h); g.stroke(); }
    g.fillStyle = 'rgba(25,14,6,0.8)'; g.fillRect(0, 0, 3, h); g.fillRect(w / 2, 0, 2, h);
  });
  T.slats = K.tex('slats', 256, 256, (g, w, h) => {
    g.fillStyle = '#2a1a10'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { const x = i * 32; const gr = g.createLinearGradient(x, 0, x + 26, 0); gr.addColorStop(0, '#8a6038'); gr.addColorStop(0.5, '#a9784a'); gr.addColorStop(1, '#6e4a2a'); g.fillStyle = gr; g.fillRect(x + 3, 0, 26, h); }
  });
  T.carpet = K.tex('carpet', 256, 256, (g, w, h) => {
    g.fillStyle = '#5e1b24'; g.fillRect(0, 0, w, h); noise(g, w, h, 3000, ['#4a141b', '#73252f'], 0.5, 2, 11);
    g.strokeStyle = 'rgba(201,163,92,0.75)'; g.lineWidth = 4;
    for (const [cx, cy] of [[64, 64], [192, 192], [192, 64], [64, 192]]) { g.beginPath(); g.moveTo(cx, cy - 34); g.lineTo(cx + 34, cy); g.lineTo(cx, cy + 34); g.lineTo(cx - 34, cy); g.closePath(); g.stroke(); g.fillStyle = 'rgba(201,163,92,0.6)'; g.fillRect(cx - 5, cy - 5, 10, 10); }
  });
  T.floorDark = K.tex('floorDark', 128, 128, (g, w, h) => { g.fillStyle = '#3a1b1c'; g.fillRect(0, 0, w, h); noise(g, w, h, 1500, ['#2a1213', '#4a2526'], 0.5, 2, 13); });
  T.terrazzo = K.tex('terrazzo', 512, 512, (g, w, h) => {
    g.fillStyle = '#d8c9a8'; g.fillRect(0, 0, w, h); noise(g, w, h, 16000, ['#efe4cc', '#a8977a', '#8a6f52', '#c4ad86', '#6a5a48'], 0.7, 3, 17);
    g.fillStyle = 'rgba(126,92,58,0.32)'; g.fillRect(0, 0, w, 64); g.fillRect(0, 0, 64, h);
    g.strokeStyle = '#a07a3e'; g.lineWidth = 4; g.strokeRect(0, 0, w, h); g.strokeRect(64, 64, w - 64, h - 64);
    g.beginPath(); g.arc(w * 0.56, h * 0.56, 150, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(w * 0.56, 64); g.lineTo(w, h * 0.56); g.lineTo(w * 0.56, h); g.lineTo(64, h * 0.56); g.closePath(); g.stroke();
  });
  T.marble = K.tex('marble', 512, 256, (g, w, h) => {
    g.fillStyle = '#d9cdb4'; g.fillRect(0, 0, w, h); noise(g, w, h, 4000, ['#e8dec8', '#bfae8c'], 0.35, 4, 19);
    const r = rng(21); g.lineWidth = 1.5;
    for (let i = 0; i < 14; i++) { g.strokeStyle = `rgba(120,100,70,${0.2 + r() * 0.3})`; g.beginPath(); let x = r() * w, y = 0; g.moveTo(x, y); while (y < h) { x += (r() - 0.5) * 40; y += 20 + r() * 30; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(60,40,20,0.5)'; g.fillRect(0, 0, 2, h);
  });
  T.lime = K.tex('limestone', 256, 256, (g, w, h) => { g.fillStyle = '#d8ccb0'; g.fillRect(0, 0, w, h); noise(g, w, h, 3000, ['#e6dcc4', '#bba98a'], 0.3, 3, 23); g.fillStyle = 'rgba(120,105,80,0.35)'; g.fillRect(0, 126, w, 3); g.fillRect(126, 0, 3, 128); g.fillRect(0, 0, 3, h); });
  T.coffer = K.tex('foyerCoffer', 512, 512, (g, w, h) => {
    g.fillStyle = '#e9dfc8'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 4; k++) { const m = 40 + k * 28; g.fillStyle = k % 2 ? '#ddd0b3' : '#efe6d2'; g.fillRect(m, m, w - 2 * m, h - 2 * m); }
    g.strokeStyle = '#b08d4c'; g.lineWidth = 6; g.strokeRect(40, 40, w - 80, h - 80); g.lineWidth = 3; g.strokeRect(124, 124, w - 248, h - 248);
    g.fillStyle = '#c6a25a'; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.beginPath(); g.moveTo(w / 2, h / 2); g.arc(w / 2, h / 2, 70, a, a + 0.25); g.closePath(); g.fill(); }
    g.fillStyle = '#8d6b34'; g.fillRect(0, 0, w, 14); g.fillRect(0, 0, 14, h);
  });
  T.ceil = K.tex('houseCeiling', 256, 256, (g, w, h) => { g.fillStyle = '#e8dcc2'; g.fillRect(0, 0, w, h); noise(g, w, h, 1800, ['#f2e9d6', '#cdbd9c'], 0.2, 3, 29); g.strokeStyle = 'rgba(170,140,90,0.35)'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(0, i * 64 + 32); g.lineTo(w, i * 64 + 32); g.stroke(); } });
  T.stage = K.tex('stageFloor', 256, 256, (g, w, h) => {
    g.fillStyle = '#3d2a1c'; g.fillRect(0, 0, w, h); const r = rng(31);
    for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '20,12,6' : '90,62,40'},${0.25 + r() * 0.3})`; g.fillRect(0, i * 16, w, 15); g.fillStyle = 'rgba(10,6,3,0.9)'; g.fillRect(0, i * 16 + 15, w, 1); g.fillRect(Math.floor(r() * w), i * 16, 1, 16); }
  });
  T.velvet = K.tex('velvet', 256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 8; i++) gr.addColorStop(i / 8, i % 2 ? '#7a1220' : '#3e0710');
    g.fillStyle = gr; g.fillRect(0, 0, w, h); noise(g, w, h, 1500, ['#9a2232', '#2a0408'], 0.2, 2, 37);
  });
  T.cyc = K.tex('cyc', 2048, 768, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1240'); gr.addColorStop(0.55, '#24308a'); gr.addColorStop(1, '#6a3a9a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const r = rng(41);
    const flake = (x, y, s, a) => { g.save(); g.translate(x, y); g.strokeStyle = `rgba(235,242,255,${a})`; g.lineWidth = Math.max(1.5, s / 9); for (let k = 0; k < 6; k++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, s); g.moveTo(0, s * 0.55); g.lineTo(s * 0.25, s * 0.75); g.moveTo(0, s * 0.55); g.lineTo(-s * 0.25, s * 0.75); g.stroke(); } g.restore(); };
    for (let i = 0; i < 70; i++) flake(r() * w, r() * h, 10 + r() * 46, 0.25 + r() * 0.5);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.6})`; g.fillRect(r() * w, r() * h, 2, 2); }
    g.fillStyle = 'rgba(255,248,230,0.95)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'italic bold 150px Georgia, "Times New Roman", serif'; g.shadowColor = 'rgba(255,220,150,0.9)'; g.shadowBlur = 30;
    g.fillText('Purdue Christmas Show', w / 2, h * 0.24); g.shadowBlur = 0;
  });
  T.treeLights = K.tex('treeLights', 256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const r = rng(43); const C = ['#ffd27a', '#ff4a3a', '#4ad2ff', '#ffffff', '#7aff6a', '#ffcf3a'];
    for (let i = 0; i < 70; i++) { g.fillStyle = C[Math.floor(r() * C.length)]; g.beginPath(); g.arc(r() * w, r() * h, 3 + r() * 2, 0, Math.PI * 2); g.fill(); }
  });
  T.tree = K.tex('treeNeedles', 256, 256, (g, w, h) => { g.fillStyle = '#123a1c'; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, ['#0b2a12', '#1f5a2c', '#2d6b36'], 0.6, 3, 47); });
  T.garland = K.tex('garland', 256, 64, (g, w, h) => { g.fillStyle = '#123a1c'; g.fillRect(0, 0, w, h); noise(g, w, h, 1600, ['#0b2a12', '#2d6b36'], 0.7, 3, 53); const r = rng(55); for (let i = 0; i < 18; i++) { g.fillStyle = ['#ffd27a', '#ff4a3a', '#fff'][i % 3]; g.beginPath(); g.arc(r() * w, 12 + r() * 40, 3, 0, Math.PI * 2); g.fill(); } });
  T.garlandGlow = K.tex('garlandGlow', 256, 64, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const r = rng(55); for (let i = 0; i < 18; i++) { g.fillStyle = ['#ffd27a', '#ff4a3a', '#fff'][i % 3]; g.beginPath(); g.arc(r() * w, 12 + r() * 40, 3, 0, Math.PI * 2); g.fill(); } });
  T.grille = K.tex('grille', 256, 128, (g, w, h) => { g.fillStyle = '#3a2c1a'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 12) { g.fillStyle = '#c9a256'; g.fillRect(x, 0, 6, h); } g.fillStyle = '#d8b46a'; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x + 32, 10); g.lineTo(x + 64, h / 2); g.lineTo(x + 32, h - 10); g.closePath(); g.fill(); } });
  T.deco = K.tex('decoBand', 512, 64, (g, w, h) => {
    g.fillStyle = '#b68f45'; g.fillRect(0, 0, w, h); g.fillStyle = '#e2c47a';
    for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, 6); g.lineTo(x + 64, h); g.closePath(); g.fill(); g.fillStyle = '#7a5a26'; g.fillRect(x + 30, 14, 4, h - 14); g.fillStyle = '#e2c47a'; }
    g.fillStyle = '#5e4420'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
  });

  const M = (name, p) => K.mat(name, p);
  M('plaster', { map: T.plaster, roughness: 0.9 });
  M('house', { map: T.house, roughness: 0.92 });
  M('walnut', { map: T.walnut, roughness: 0.55 });
  M('slats', { map: T.slats, roughness: 0.7 });
  M('carpet', { map: T.carpet, roughness: 0.95 });
  M('floorDark', { map: T.floorDark, roughness: 0.95 });
  M('terrazzo', { map: T.terrazzo, roughness: 0.35, metalness: 0.02 });
  M('marble', { map: T.marble, roughness: 0.3 });
  M('lime', { map: T.lime, roughness: 0.85 });
  M('coffer', { map: T.coffer, roughness: 0.85 });
  M('ceil', { map: T.ceil, roughness: 0.9, emissive: 0x3a2e1c, emissiveIntensity: 0.8 });
  M('gold', { color: 0xd6ad5c, roughness: 0.35, metalness: 0.45, emissive: 0x4a3410, emissiveIntensity: 0.7 });
  M('deco', { map: T.deco, roughness: 0.4, metalness: 0.35, emissive: 0x4a3410, emissiveIntensity: 0.6 });
  M('bronze', { color: 0x5a4024, roughness: 0.4, metalness: 0.75 });
  M('stage', { map: T.stage, roughness: 0.5, emissive: 0x3a2412, emissiveIntensity: 0.8 });
  M('velvet', { map: T.velvet, roughness: 0.95, emissive: 0x200306, emissiveIntensity: 0.6 });
  M('black', { color: 0x141414, roughness: 0.95 });
  M('riser', { color: 0x2c2c30, roughness: 0.9, emissive: 0x0c0c12, emissiveIntensity: 1 });
  M('lamp', { color: 0xfff1d6, emissive: 0xffe2b0, emissiveIntensity: 2.2 });
  M('cove', { color: 0xffe0a8, emissive: 0xffc878, emissiveIntensity: 1.4 });
  M('down', { color: 0xfff4e0, emissive: 0xffdcaa, emissiveIntensity: 1.1 });
  M('amber', { color: 0xffb040, emissive: 0xff9a20, emissiveIntensity: 1.6 });
  M('glass', { color: 0x9fb4c0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.25, depthWrite: false });
  M('tree', { map: T.tree, emissiveMap: T.treeLights, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.9 });
  M('garland', { map: T.garland, emissiveMap: T.garlandGlow, emissive: 0xffffff, emissiveIntensity: 1.3, roughness: 0.9 });
  M('red', { color: 0xa8121e, roughness: 0.7 });
  M('leaf', { color: 0x2f5a2a, roughness: 0.8 });
  M('piano', { color: 0x0a0a0c, roughness: 0.15, metalness: 0.3 });
  M('wood', { color: 0x7a3e18, roughness: 0.4 });
  M('copper', { color: 0xb87333, roughness: 0.3, metalness: 0.85 });
  M('chrome', { color: 0x9a9a9a, roughness: 0.25, metalness: 0.9 });
  M('cyc', { map: T.cyc, emissiveMap: T.cyc, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 1 });
  M('grille', { map: T.grille, roughness: 0.5, metalness: 0.4 });
  M('white', { color: 0xf0ece4, roughness: 0.8 });
  M('counter', { color: 0x3a2618, roughness: 0.4 });
  M('stone', { color: 0x8a7a62, roughness: 0.8 });
  return T;
}

// ------------------------------------------------------------------ sign atlases
// Regions are [x, y, w, h] in canvas pixels. sign(K, atlas, key, ...) builds a plane mapped to the region.
const ATLAS = 2048;
export const SIGNS = {
  poster: [0, 0, 512, 768], plaque: [512, 0, 1024, 384], portrait: [1536, 0, 384, 512],
  boxOffice: [512, 384, 768, 128], willCall: [512, 512, 768, 128], coatCheck: [1280, 512, 768, 128], refresh: [512, 640, 768, 128],
  menu: [1280, 640, 512, 384], women: [0, 768, 256, 128], men: [256, 768, 256, 128],
  mainFloor: [512, 768, 512, 128], balcony: [0, 896, 512, 128], ushers: [512, 896, 512, 128], stageDoor: [0, 1024, 768, 128],
  photos: [0, 1152, 1024, 384], noPhoto: [768, 1024, 512, 128], first: [1024, 1152, 512, 128], second: [1024, 1280, 512, 128],
  dedication: [1024, 1408, 1024, 256], history: [0, 1536, 1024, 512], flagUS: [1536, 1664, 256, 160], flagP: [1792, 1664, 256, 160],
  exitDoor: [1536, 1824, 512, 128],
};
export const GLOWS = { exit: [0, 0, 256, 128], marquee: [256, 0, 768, 384], box: [0, 128, 256, 128] };

function txt(g, s, x, y, font, col, align = 'center') { g.font = font; g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); }

export function signAtlas(K) {
  return K.tex('signs', ATLAS, ATLAS, (g) => {
    g.fillStyle = '#222'; g.fillRect(0, 0, ATLAS, ATLAS);
    const box = (k, bg, fg, border) => { const [x, y, w, h] = SIGNS[k]; g.fillStyle = bg; g.fillRect(x, y, w, h); if (border) { g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(x + 6, y + 6, w - 12, h - 12); } return [x, y, w, h]; };
    const panel = (k, s, font, bg = '#1c1a17', fg = '#e9cf8e') => { const [x, y, w, h] = box(k, bg, fg, '#b08d4c'); txt(g, s, x + w / 2, y + h / 2 + 2, font, fg); };
    // poster on easels
    { const [x, y, w, h] = SIGNS.poster; const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#0f1a4a'); gr.addColorStop(1, '#3a1450'); g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.strokeStyle = '#d9b45a'; g.lineWidth = 10; g.strokeRect(x + 14, y + 14, w - 28, h - 28);
      txt(g, 'PURDUE MUSICAL', x + w / 2, y + 90, 'bold 40px Georgia', '#e8cf8a'); txt(g, 'ORGANIZATIONS', x + w / 2, y + 136, 'bold 40px Georgia', '#e8cf8a');
      txt(g, 'presents', x + w / 2, y + 200, 'italic 32px Georgia', '#fff');
      txt(g, 'Purdue', x + w / 2, y + 300, 'italic bold 92px Georgia', '#fff'); txt(g, 'Christmas', x + w / 2, y + 395, 'italic bold 92px Georgia', '#fff'); txt(g, 'Show', x + w / 2, y + 490, 'italic bold 92px Georgia', '#fff');
      txt(g, 'Varsity Glee Club · Purduettes', x + w / 2, y + 580, '28px Georgia', '#e8cf8a'); txt(g, 'All-Campus & Community Chorale', x + w / 2, y + 618, '28px Georgia', '#e8cf8a');
      txt(g, 'ELLIOTT HALL OF MUSIC', x + w / 2, y + 690, 'bold 34px Georgia', '#fff'); }
    { const [x, y, w, h] = box('plaque', '#6a4e26', '#e8cf8e', '#c9a256');
      txt(g, 'EDWARD C. ELLIOTT HALL OF MUSIC', x + w / 2, y + 80, 'bold 62px "Times New Roman"', '#f0dca0');
      txt(g, 'DEDICATED AS THE PURDUE HALL OF MUSIC MAY 3-4, 1940', x + w / 2, y + 170, 'bold 34px "Times New Roman"', '#ecd9a6');
      txt(g, 'WALTER SCHOLER, ARCHITECT  ·  J. ANDRE FOUILHOUX, CONSULTING ARCHITECT', x + w / 2, y + 230, '28px "Times New Roman"', '#ecd9a6');
      txt(g, 'NAMED IN 1958 FOR EDWARD CHARLES ELLIOTT', x + w / 2, y + 290, 'bold 32px "Times New Roman"', '#ecd9a6');
      txt(g, 'PRESIDENT OF PURDUE UNIVERSITY 1922-1945', x + w / 2, y + 336, '30px "Times New Roman"', '#ecd9a6'); }
    { const [x, y, w, h] = SIGNS.portrait; g.fillStyle = '#b08d4c'; g.fillRect(x, y, w, h); g.fillStyle = '#2b2218'; g.fillRect(x + 24, y + 24, w - 48, h - 48);
      const gr = g.createRadialGradient(x + w / 2, y + 190, 10, x + w / 2, y + 220, 240); gr.addColorStop(0, '#5a4a36'); gr.addColorStop(1, '#1d160f'); g.fillStyle = gr; g.fillRect(x + 24, y + 24, w - 48, h - 48);
      g.fillStyle = '#1a1a20'; g.beginPath(); g.moveTo(x + 70, y + h - 24); g.quadraticCurveTo(x + w / 2, y + 250, x + w - 70, y + h - 24); g.fill();
      g.fillStyle = '#e8e2d6'; g.beginPath(); g.moveTo(x + w / 2 - 34, y + 300); g.lineTo(x + w / 2, y + 380); g.lineTo(x + w / 2 + 34, y + 300); g.fill();
      g.fillStyle = '#5a1f24'; g.fillRect(x + w / 2 - 6, y + 300, 12, 70);
      g.fillStyle = '#c99a7a'; g.beginPath(); g.ellipse(x + w / 2, y + 200, 62, 82, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#d8d4cc'; g.beginPath(); g.ellipse(x + w / 2, y + 140, 66, 34, 0, Math.PI, Math.PI * 2); g.fill();
      g.strokeStyle = '#2a2a2a'; g.lineWidth = 4; g.strokeRect(x + w / 2 - 44, y + 188, 34, 20); g.strokeRect(x + w / 2 + 10, y + 188, 34, 20);
      txt(g, 'EDWARD C. ELLIOTT', x + w / 2, y + h - 44, 'bold 22px Georgia', '#d8b46a'); }
    panel('boxOffice', 'BOX OFFICE', 'bold 78px Georgia'); panel('willCall', 'WILL CALL', 'bold 78px Georgia'); panel('coatCheck', 'COAT CHECK', 'bold 78px Georgia'); panel('refresh', 'REFRESHMENTS', 'bold 74px Georgia');
    { const [x, y, w, h] = box('menu', '#141414', '#fff', '#b08d4c'); txt(g, 'Concessions', x + w / 2, y + 46, 'italic bold 44px Georgia', '#e9cf8e');
      const items = [['Hot Cocoa', '$3'], ['Coffee', '$3'], ['Hot Apple Cider', '$3'], ['Bottled Water', '$3'], ['Christmas Cookies', '$2'], ['Candy', '$3'], ['Popcorn', '$4']];
      items.forEach(([a, b], i) => { txt(g, a, x + 40, y + 100 + i * 38, '30px Georgia', '#f4f0e6', 'left'); txt(g, b, x + w - 40, y + 100 + i * 38, '30px Georgia', '#f4f0e6', 'right'); }); }
    panel('women', 'WOMEN', 'bold 56px Georgia'); panel('men', 'MEN', 'bold 56px Georgia');
    panel('mainFloor', 'MAIN FLOOR', 'bold 64px Georgia'); panel('balcony', 'BALCONY  ↑', 'bold 64px Georgia'); panel('ushers', 'USHERS', 'bold 64px Georgia');
    panel('stageDoor', 'STAGE · AUTHORIZED PERSONNEL ONLY', 'bold 40px Georgia', '#3a0d10', '#f2e6c8');
    panel('noPhoto', 'NO PHOTOGRAPHY OR RECORDING', 'bold 30px Georgia');
    panel('first', 'FIRST BALCONY', 'bold 56px Georgia'); panel('second', 'SECOND BALCONY', 'bold 52px Georgia');
    panel('exitDoor', 'EXIT', 'bold 72px Georgia', '#3a0d10', '#f2e6c8');
    { const [x, y, w, h] = box('photos', '#3a2818', '#fff', '#b08d4c'); const r = rng(61);
      const caps = ['Purdue Varsity Glee Club', 'Purduettes', 'Purdue Christmas Show', 'Hall of Music, 1940'];
      for (let i = 0; i < 4; i++) { const px = x + 30 + i * 248, py = y + 40; g.fillStyle = '#eee7d6'; g.fillRect(px, py, 220, 250); g.fillStyle = i === 3 ? '#8a8070' : '#50483e'; g.fillRect(px + 12, py + 12, 196, 196);
        if (i < 3) for (let row = 0; row < 4; row++) for (let k = 0; k < 9; k++) { g.fillStyle = i === 1 ? '#7a1a22' : '#111'; g.fillRect(px + 22 + k * 20 + (row % 2) * 8, py + 60 + row * 34, 12, 26); g.fillStyle = '#d8b090'; g.beginPath(); g.arc(px + 28 + k * 20 + (row % 2) * 8, py + 54 + row * 34, 6, 0, 6.3); g.fill(); }
        else { g.fillStyle = '#5a4a3a'; g.fillRect(px + 30, py + 90, 160, 110); g.beginPath(); g.ellipse(px + 110, py + 90, 80, 40, 0, Math.PI, 0); g.fill(); g.fillStyle = '#c8bca4'; for (let k = 0; k < 6; k++) g.fillRect(px + 40 + k * 26, py + 120, 8, 70); }
        txt(g, caps[i], px + 110, py + 232, '19px Georgia', '#2a2018'); void r; }
      txt(g, 'PURDUE MUSICAL ORGANIZATIONS', x + w / 2, y + 340, 'bold 34px Georgia', '#e9cf8e'); }
    { const [x, y, w, h] = box('dedication', '#d9cfb6', '#3a3226', '#a08a62'); txt(g, 'HALL OF MUSIC', x + w / 2, y + 90, 'bold 92px "Times New Roman"', '#3a3226'); txt(g, 'MCMXL', x + w / 2, y + 190, 'bold 56px "Times New Roman"', '#5a4e3a'); }
    { const [x, y, w, h] = box('history', '#f1ead8', '#2a2018', '#8a6a3a');
      txt(g, 'One of the Largest Proscenium Theaters in the World', x + w / 2, y + 60, 'bold 38px Georgia', '#2a2018');
      const L = ['6,005 seats on the main floor, first and second balconies -', 'forty-five more than Radio City Music Hall.', 'Built 1938-1940 for $1.2 million with help from the', 'Public Works Administration. Stage: 136 ft wide, 37 ft deep.', 'Home of Purdue Convocations, commencement and', 'the Purdue Christmas Show since the 1930s.'];
      L.forEach((s, i) => txt(g, s, x + w / 2, y + 140 + i * 52, '30px Georgia', '#3a2e22')); }
    { const [x, y, w, h] = SIGNS.flagUS; for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#f4f4f4' : '#b22234'; g.fillRect(x, y + i * h / 13, w, h / 13 + 1); } g.fillStyle = '#3c3b6e'; g.fillRect(x, y, w * 0.42, h * 7 / 13); g.fillStyle = '#fff'; for (let i = 0; i < 30; i++) g.fillRect(x + 6 + (i % 6) * 17, y + 6 + Math.floor(i / 6) * 16, 4, 4); }
    { const [x, y, w, h] = SIGNS.flagP; g.fillStyle = '#111'; g.fillRect(x, y, w, h); g.fillStyle = '#cfb991'; g.fillRect(x, y + h - 22, w, 22); txt(g, 'P', x + w / 2, y + h / 2 - 8, 'bold 110px Arial Black, Arial', '#cfb991'); }
  }, { clamp: true, aniso: 8 });
}

export function glowAtlas(K) {
  return K.tex('glows', 1024, 512, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512);
    { const [x, y, w, h] = GLOWS.exit; g.fillStyle = '#2a0303'; g.fillRect(x, y, w, h); txt(g, 'EXIT', x + w / 2, y + h / 2 + 4, 'bold 96px Arial', '#ff2a1a'); }
    { const [x, y, w, h] = GLOWS.box; g.fillStyle = '#3a2a10'; g.fillRect(x, y, w, h); const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#ffe7b0'); gr.addColorStop(1, '#c89a50'); g.fillStyle = gr; g.fillRect(x + 10, y + 10, w - 20, h - 20); g.strokeStyle = '#3a2a10'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(x + 10 + i * 30, y + 10); g.lineTo(x + 10 + i * 30, y + h - 10); g.stroke(); } }
    { const [x, y, w, h] = GLOWS.marquee; g.fillStyle = '#05060c'; g.fillRect(x, y, w, h); g.strokeStyle = '#d9b45a'; g.lineWidth = 8; g.strokeRect(x + 8, y + 8, w - 16, h - 16);
      txt(g, 'TONIGHT  ·  7:30 PM', x + w / 2, y + 60, 'bold 44px Arial', '#ffd27a'); txt(g, 'Purdue Christmas Show', x + w / 2, y + 150, 'italic bold 70px Georgia', '#ffffff');
      txt(g, 'Purdue Musical Organizations', x + w / 2, y + 230, '40px Georgia', '#ffd27a'); txt(g, 'Performance in progress - please wait for an usher', x + w / 2, y + 310, '30px Arial', '#ff8a6a'); }
  }, { clamp: true, aniso: 8 });
}

/** Plane facing +z (before ry) textured with an atlas region. */
export function signGeo(region, atlasW, atlasH, w, h) {
  const [x, y, rw, rh] = region; const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv;
  const u0 = x / atlasW, u1 = (x + rw) / atlasW, v1 = 1 - y / atlasH, v0 = 1 - (y + rh) / atlasH;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
  return g;
}
export const ATLAS_SIZE = ATLAS;
