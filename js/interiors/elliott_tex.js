// Elliott Hall of Music interior: canvas textures, the material set and two sign atlases (printed + glowing).
// Signs are limited to wayfinding and posters for the Purdue Christmas Show and PMO ensembles (purdue.edu); no
// plaques, portraits or history text are drawn, since none could be checked against the real building.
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
  M('glassClear', { color: 0xbcd0da, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.08, depthWrite: false });
  T.flute = K.tex('flute', 128, 64, (g, w, h) => { g.fillStyle = '#d3c6a8'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, '#f0e7d0'); gr.addColorStop(0.45, '#d3c6a8'); gr.addColorStop(0.85, '#98896a'); gr.addColorStop(1, '#b4a686'); g.fillStyle = gr; g.fillRect(x, 0, 16, h); } });
  M('flute', { map: T.flute, roughness: 0.75 });
  return T;
}

// ------------------------------------------------------------------ sign atlases
// Regions are [x, y, w, h] in canvas pixels. sign(K, atlas, key, ...) builds a plane mapped to the region.
const ATLAS = 2048;
export const SIGNS = {
  poster: [0, 0, 512, 768], posterB: [512, 0, 384, 512], posterC: [896, 0, 384, 512], posterD: [1280, 0, 384, 512],
  boxOffice: [512, 512, 768, 128], tickets: [1280, 512, 768, 128],
  women: [0, 768, 256, 128], men: [256, 768, 256, 128],
  mainFloor: [512, 768, 512, 128], balcony: [0, 896, 512, 128], ushers: [512, 896, 512, 128], stageDoor: [0, 1024, 768, 128],
  noPhoto: [768, 1024, 512, 128], first: [1024, 1152, 512, 128], second: [1024, 1280, 512, 128],
  relief: [0, 1152, 512, 768], flagUS: [1536, 1664, 256, 160], flagP: [1792, 1664, 256, 160],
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
    // smaller lobby posters (the show and two of its ensembles)
    const poster = (k, bg0, bg1, top, big, foot, art) => {
      const [x, y, w, h] = SIGNS[k]; const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, bg0); gr.addColorStop(1, bg1); g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.strokeStyle = '#d9b45a'; g.lineWidth = 6; g.strokeRect(x + 10, y + 10, w - 20, h - 20); g.lineWidth = 2; g.strokeRect(x + 20, y + 20, w - 40, h - 40);
      { let fs = 24; g.font = 'bold ' + fs + 'px Georgia'; while (g.measureText(top).width > w - 56 && fs > 10) { fs--; g.font = 'bold ' + fs + 'px Georgia'; } txt(g, top, x + w / 2, y + 58, 'bold ' + fs + 'px Georgia', '#e8cf8a'); }
      art(x + w / 2, y + 205);
      big.forEach((t, i) => txt(g, t, x + w / 2, y + 355 + i * 48, 'italic bold 42px Georgia', '#ffffff'));
      txt(g, foot, x + w / 2, y + h - 42, '20px Georgia', '#e8cf8a');
    };
    const tree = (cx, cy) => { g.fillStyle = '#1f5a2c'; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(cx, cy - 100 + i * 45); g.lineTo(cx - 45 - i * 22, cy - 10 + i * 42); g.lineTo(cx + 45 + i * 22, cy - 10 + i * 42); g.closePath(); g.fill(); } g.fillStyle = '#ffd27a'; for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(cx + Math.sin(i * 2.4) * (10 + i * 2.6), cy - 70 + i * 6.4, 4, 0, 6.3); g.fill(); } };
    const notes = (cx, cy) => { g.strokeStyle = '#e8cf8a'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(cx - 150, cy - 40 + i * 20); g.bezierCurveTo(cx - 50, cy - 80 + i * 20, cx + 50, cy + i * 20, cx + 150, cy - 40 + i * 20); g.stroke(); } g.fillStyle = '#fff'; for (const [dx, dy] of [[-90, -30], [-20, 0], [45, 20], [105, -12]]) { g.beginPath(); g.ellipse(cx + dx, cy + dy, 15, 11, -0.3, 0, 6.3); g.fill(); g.fillRect(cx + dx + 12, cy + dy - 62, 4, 62); } };
    const flakes = (cx, cy) => { g.strokeStyle = '#eef3ff'; g.lineWidth = 3; for (const [dx, dy, r] of [[0, 0, 76], [-112, -60, 26], [108, 56, 32], [104, -70, 18], [-100, 70, 20]]) for (let k = 0; k < 6; k++) { const a = k * 1.047; g.beginPath(); g.moveTo(cx + dx, cy + dy); g.lineTo(cx + dx + Math.cos(a) * r, cy + dy + Math.sin(a) * r); g.stroke(); } };
    poster('posterB', '#5a1019', '#22060c', 'PURDUE MUSICAL ORGANIZATIONS', ['Purdue', 'Christmas Show'], 'Elliott Hall of Music', tree);
    poster('posterC', '#101a46', '#05081c', 'PURDUE', ['Varsity', 'Glee Club'], 'Purdue Musical Organizations', notes);
    poster('posterD', '#123a2a', '#06140e', 'PURDUE', ['Purduettes'], 'Purdue Musical Organizations', flakes);
    // Art Deco relief panel: lyre in a sunburst (ornament only, no lettering)
    { const [x, y, w, h] = SIGNS.relief; const cx = x + w / 2, cy = y + h * 0.5; g.fillStyle = '#d6c7a4'; g.fillRect(x, y, w, h);
      g.save(); g.beginPath(); g.rect(x + 34, y + 34, w - 68, h - 68); g.clip();
      for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; g.fillStyle = i % 2 ? '#c4ab74' : '#e4d8ba'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 520, a, a + Math.PI / 14); g.closePath(); g.fill(); }
      g.restore();
      g.strokeStyle = '#7a5a26'; g.lineWidth = 12; g.strokeRect(x + 16, y + 16, w - 32, h - 32); g.lineWidth = 4; g.strokeRect(x + 34, y + 34, w - 68, h - 68);
      g.fillStyle = '#ded0ae'; g.beginPath(); g.ellipse(cx, cy, 170, 250, 0, 0, Math.PI * 2); g.fill(); g.lineWidth = 6; g.stroke();
      const lyre = (dx, dy, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round';
        for (const sg of [1, -1]) { g.beginPath(); g.moveTo(cx + dx + sg * 34, cy + dy + 130); g.bezierCurveTo(cx + dx + sg * 130, cy + dy + 80, cx + dx + sg * 120, cy + dy - 40, cx + dx + sg * 70, cy + dy - 90); g.bezierCurveTo(cx + dx + sg * 40, cy + dy - 130, cx + dx + sg * 100, cy + dy - 175, cx + dx + sg * 112, cy + dy - 140); g.stroke(); }
        g.beginPath(); g.moveTo(cx + dx - 80, cy + dy - 92); g.lineTo(cx + dx + 80, cy + dy - 92); g.moveTo(cx + dx - 58, cy + dy + 132); g.lineTo(cx + dx + 58, cy + dy + 132); g.moveTo(cx + dx - 70, cy + dy + 165); g.lineTo(cx + dx + 70, cy + dy + 165); g.stroke(); };
      lyre(5, 6, 'rgba(60,40,10,0.45)', 24); lyre(0, 0, '#9a7632', 22); lyre(-2, -3, '#e3c57a', 7);
      g.strokeStyle = '#7a5a26'; g.lineWidth = 3; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(cx + i * 17, cy - 90); g.lineTo(cx + i * 14, cy + 128); g.stroke(); }
    }
    panel('boxOffice', 'BOX OFFICE', 'bold 78px Georgia'); panel('tickets', 'TICKETS', 'bold 78px Georgia');
    panel('women', 'WOMEN', 'bold 56px Georgia'); panel('men', 'MEN', 'bold 56px Georgia');
    panel('mainFloor', 'MAIN FLOOR', 'bold 64px Georgia'); panel('balcony', 'BALCONY  ↑', 'bold 64px Georgia'); panel('ushers', 'USHERS', 'bold 64px Georgia');
    panel('stageDoor', 'STAGE · AUTHORIZED PERSONNEL ONLY', 'bold 40px Georgia', '#3a0d10', '#f2e6c8');
    panel('noPhoto', 'NO PHOTOGRAPHY OR RECORDING', 'bold 30px Georgia');
    panel('first', 'FIRST BALCONY', 'bold 56px Georgia'); panel('second', 'SECOND BALCONY', 'bold 52px Georgia');
    panel('exitDoor', 'EXIT', 'bold 72px Georgia', '#3a0d10', '#f2e6c8');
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
      txt(g, 'ELLIOTT HALL OF MUSIC', x + w / 2, y + 60, 'bold 44px Arial', '#ffd27a'); txt(g, 'Purdue Christmas Show', x + w / 2, y + 150, 'italic bold 70px Georgia', '#ffffff');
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
