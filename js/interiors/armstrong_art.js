// Neil Armstrong Hall of Engineering interior: canvas artwork. Two 2048 px atlases (art + signage) so the whole
// interior's graphics cost two textures / three materials. Every region returns a UV rect [u0, v0, u1, v1].
import * as THREE from 'three';

const FONT = 'Helvetica Neue, Helvetica, Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const GOLD = '#cfb991', GOLD_D = '#8e6f3e', BLACK = '#1d1d1f';

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function mkAtlas(W, H) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  let sx = 0, sy = 0, rowH = 0;
  const uv = (x, y, w, h) => [(x + 1) / W, 1 - (y + h - 1) / H, (x + w - 1) / W, 1 - (y + 1) / H];
  const at = (x, y, w, h, draw) => {
    if (g) { g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore(); }
    return uv(x, y, w, h);
  };
  return {
    tex, g, W, H, at,
    // shelf allocator for the remaining space below `y0`
    shelf(y0) { sy = y0; sx = 0; rowH = 0; },
    alloc(w, h, draw) {
      if (sx + w > W) { sx = 0; sy += rowH; rowH = 0; }
      const x = sx, y = sy; sx += w; rowH = Math.max(rowH, h);
      if (y + h > H) console.warn('[armstrong] atlas overflow');
      return at(x, y, w, h, draw);
    },
  };
}

function fit(g, s, maxW, size, weight = 'bold', font = FONT) {
  let z = size; g.font = `${weight} ${z}px ${font}`;
  while (z > 6 && g.measureText(s).width > maxW) { z -= 1; g.font = `${weight} ${z}px ${font}`; }
  return z;
}
function text(g, s, x, y, size, color, o = {}) {
  g.fillStyle = color; g.textAlign = o.align || 'center'; g.textBaseline = o.base || 'middle';
  if (o.spacing) { try { g.letterSpacing = o.spacing + 'px'; } catch { /* */ } }
  fit(g, s, (o.maxW || 4000) - (o.spacing || 0) * s.length * 0.15, size, o.weight || 'bold', o.font || FONT);
  g.fillText(s, x, y);
  if (o.spacing) { try { g.letterSpacing = '0px'; } catch { /* */ } }
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function stars(g, w, h, n, r) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; const s = r() < 0.06 ? 2 : 1; g.fillRect(r() * w, r() * h, s, s); } }

// ---- small drawings reused in several pieces
function capsuleIcon(g, x, y, s, col = '#d9dde2') {
  g.fillStyle = col; g.beginPath(); g.moveTo(x - s, y + s * 0.55); g.lineTo(x - s * 0.22, y - s * 0.9); g.lineTo(x + s * 0.22, y - s * 0.9); g.lineTo(x + s, y + s * 0.55); g.closePath(); g.fill();
  g.fillStyle = '#7a5a3a'; g.beginPath(); g.ellipse(x, y + s * 0.6, s, s * 0.16, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#20252b'; g.fillRect(x - s * 0.32, y - s * 0.25, s * 0.18, s * 0.2); g.fillRect(x + s * 0.1, y - s * 0.25, s * 0.18, s * 0.2);
}
function rocket(g, x, y, w, h) {
  g.fillStyle = '#eceae4'; g.fillRect(x - w / 2, y - h * 0.62, w, h * 0.62);
  g.fillStyle = '#1d1d1f'; for (let k = 0; k < 4; k++) g.fillRect(x - w / 2, y - h * 0.62 + k * h * 0.15, w * 0.5, h * 0.05);
  g.fillStyle = '#eceae4'; g.fillRect(x - w * 0.36, y - h * 0.82, w * 0.72, h * 0.2);
  g.beginPath(); g.moveTo(x - w * 0.36, y - h * 0.82); g.lineTo(x, y - h * 0.97); g.lineTo(x + w * 0.36, y - h * 0.82); g.fill();
  g.strokeStyle = '#d9d6cf'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - h * 0.97); g.lineTo(x, y - h * 1.04); g.stroke();
  for (const sx of [-1, 1]) { g.fillStyle = '#2c2c2e'; g.beginPath(); g.moveTo(x + sx * w / 2, y - h * 0.12); g.lineTo(x + sx * w * 0.95, y); g.lineTo(x + sx * w / 2, y); g.fill(); }
  const fl = g.createLinearGradient(0, y, 0, y + h * 0.3); fl.addColorStop(0, 'rgba(255,240,190,0.95)'); fl.addColorStop(0.4, 'rgba(255,150,60,0.8)'); fl.addColorStop(1, 'rgba(255,90,30,0)');
  g.fillStyle = fl; g.beginPath(); g.moveTo(x - w * 0.4, y); g.lineTo(x + w * 0.4, y); g.lineTo(x, y + h * 0.32); g.fill();
}
function seatedRoom(g, w, h, r, o = {}) {
  // a lit classroom / studio seen through a door lite: back wall, screen, tables, students' backs
  g.fillStyle = o.wall || '#e9e5dc'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#cfcac0'; g.fillRect(0, h * 0.62, w, h * 0.38);
  g.fillStyle = '#f6f6f2'; g.fillRect(0, 0, w, h * 0.08);
  for (let x = 20; x < w; x += 70) { g.fillStyle = 'rgba(255,255,240,0.95)'; g.fillRect(x, h * 0.02, 40, 6); }
  if (o.screen !== false) { g.fillStyle = '#fbfbfb'; g.fillRect(w * 0.2, h * 0.14, w * 0.6, h * 0.3); g.fillStyle = '#2b4d7a'; g.fillRect(w * 0.23, h * 0.17, w * 0.54, h * 0.06); g.fillStyle = '#9aa7b7'; for (let k = 0; k < 4; k++) g.fillRect(w * 0.25, h * (0.27 + k * 0.035), w * (0.3 + r() * 0.2), h * 0.015); }
  if (o.lab) { g.fillStyle = '#5b6168'; g.fillRect(0, h * 0.42, w, h * 0.04); for (let x = 10; x < w; x += 46) { g.fillStyle = ['#3d4a5a', '#7a7f86', '#b7bbc0'][Math.floor(r() * 3)]; g.fillRect(x, h * 0.3, 30, h * 0.12); } }
  for (let row = 0; row < 3; row++) {
    const y = h * (0.6 + row * 0.13), s = 9 + row * 3;
    g.fillStyle = '#ddd8cc'; g.fillRect(0, y + s * 1.1, w, s * 0.5);
    for (let x = 18 + (row % 2) * 20; x < w - 10; x += s * 3.2) {
      if (r() < 0.25) continue;
      g.fillStyle = ['#1c1c1c', '#cfb991', '#2a3550', '#8a8d90', '#5a1f24', '#e6e4df', '#2f4a36'][Math.floor(r() * 7)];
      g.beginPath(); g.ellipse(x, y + s * 0.9, s * 0.8, s * 0.9, 0, Math.PI, Math.PI * 2); g.fill();
      g.fillStyle = ['#2a1d14', '#4b3322', '#1a1a1a', '#8a6b45'][Math.floor(r() * 4)]; g.beginPath(); g.arc(x, y - s * 0.15, s * 0.5, 0, Math.PI * 2); g.fill();
    }
  }
}

// Artwork sticks to things that exist in Armstrong Hall (Purdue news releases / College of Engineering pages and
// photos): the Kurz Atrium lettering and LED video wall, the national-medals portraits, the patents wall, the curved
// first-floor exhibit and the Apollo 17 lunar sample. Portraits are plain silhouettes, not likenesses.
export function makeArt() {
  const A = mkAtlas(2048, 2048), R = {};
  const r = rng(1955);

  // ---------- curved first-floor exhibit: health / energy / environment / space, Chaffee panel at the centre
  R.exhibit = A.at(0, 0, 1024, 384, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#0b0f18'); bg.addColorStop(1, '#1b2231'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = GOLD; g.fillRect(0, 62, w, 4);
    text(g, 'BECAUSE DREAMS NEED DOING', w / 2, 33, 34, '#ffffff', { spacing: 6, maxW: w - 40 });
    const sec = [['HEALTH', '#c8506a', 0], ['ENERGY', '#e3a23c', 1], ['ENVIRONMENT', '#4fa36b', 3], ['SPACE', '#4f8fd6', 4]];
    const cw = w / 5;
    for (const [name, col, i] of sec) {
      const x = i * cw;
      g.fillStyle = col; g.fillRect(x + 14, 82, cw - 28, 6);
      text(g, name, x + cw / 2, 108, 24, '#ffffff', { maxW: cw - 24, spacing: 2 });
      const sg = g.createLinearGradient(x, 130, x + cw, 270); sg.addColorStop(0, col); sg.addColorStop(1, '#10151f');
      g.fillStyle = sg; rrect(g, x + 18, 132, cw - 36, 132, 10); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 5; g.beginPath();
      const cx = x + cw / 2, cy = 198;
      if (i === 0) { g.moveTo(cx - 60, cy); g.lineTo(cx - 24, cy); g.lineTo(cx - 12, cy - 36); g.lineTo(cx + 8, cy + 32); g.lineTo(cx + 22, cy); g.lineTo(cx + 62, cy); }
      else if (i === 1) { g.moveTo(cx + 10, cy - 46); g.lineTo(cx - 22, cy + 4); g.lineTo(cx + 2, cy + 4); g.lineTo(cx - 10, cy + 48); g.lineTo(cx + 26, cy - 10); g.lineTo(cx + 2, cy - 10); g.closePath(); }
      else if (i === 3) { g.moveTo(cx, cy + 46); g.quadraticCurveTo(cx - 62, cy - 6, cx, cy - 46); g.quadraticCurveTo(cx + 62, cy - 6, cx, cy + 46); g.moveTo(cx, cy + 46); g.lineTo(cx, cy - 24); }
      else { g.arc(cx, cy, 28, 0, Math.PI * 2); g.moveTo(cx + 58, cy - 16); g.ellipse(cx, cy, 62, 18, -0.28, 0, Math.PI * 2); }
      g.stroke();
      for (let k = 0; k < 3; k++) { g.fillStyle = 'rgba(220,228,240,0.5)'; g.fillRect(x + 22, 280 + k * 14, (cw - 44) * (0.55 + r() * 0.45), 5); }
      g.fillStyle = '#e8edf5'; rrect(g, x + 30, 326, cw - 60, 34, 6); g.fill(); g.fillStyle = col; g.fillRect(x + 40, 338, (cw - 80) * 0.6, 9);
    }
    const x0 = 2 * cw;
    g.fillStyle = '#05070d'; g.fillRect(x0 + 6, 74, cw - 12, h - 82);
    g.save(); g.translate(x0, 74); stars(g, cw, h - 82, 120, r); g.restore();
    capsuleIcon(g, x0 + cw / 2, 158, 52);
    text(g, 'ROGER B. CHAFFEE', x0 + cw / 2, 244, 24, '#ffffff', { maxW: cw - 20 });
    text(g, 'Purdue BSAE 1957', x0 + cw / 2, 272, 17, GOLD, { weight: 'normal', maxW: cw - 20 });
    text(g, '1935 – 1967', x0 + cw / 2, 298, 16, '#c9ccd2', { weight: 'normal' });
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2; for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(k * cw, 70); g.lineTo(k * cw, h); g.stroke(); }
  });

  // ---------- "National Medals of Science & Technology": sign + eight framed black-and-white portraits (2 x 4)
  R.medals = A.at(0, 384, 512, 384, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#141416'; g.fillRect(96, 6, w - 192, 72);
    text(g, 'NATIONAL MEDALS OF', w / 2, 28, 22, '#e8e8e8', { maxW: 300 }); text(g, 'SCIENCE & TECHNOLOGY', w / 2, 58, 25, '#ffffff', { maxW: 300 });
    const names = ['Nancy W. Y. Ho', 'Rakesh Agrawal', 'Leslie A. Geddes', 'Jerry M. Woodall', 'Stephen Bechtel Jr.', 'Sam B. Williams', 'F. Kenneth Iverson', 'Edward Purcell'];
    names.forEach((nm, i) => {
      const x = 12 + (i % 4) * 124, y = 92 + Math.floor(i / 4) * 146;
      g.fillStyle = '#17171a'; g.fillRect(x, y, 116, 138);
      g.fillStyle = '#ecece8'; g.fillRect(x + 7, y + 7, 102, 124);
      const pg = g.createLinearGradient(0, y + 12, 0, y + 100); pg.addColorStop(0, '#b4b4b4'); pg.addColorStop(1, '#6e6e70'); g.fillStyle = pg; g.fillRect(x + 14, y + 12, 88, 92);
      g.fillStyle = '#2c2c2e'; g.beginPath(); g.ellipse(x + 58, y + 104, 38, 32, 0, Math.PI, Math.PI * 2); g.fill();
      g.fillStyle = '#4a4a4c'; g.beginPath(); g.ellipse(x + 58, y + 52, 19, 24, 0, 0, Math.PI * 2); g.fill();
      text(g, nm, x + 58, y + 119, 13, '#1b1b1b', { maxW: 98 });
    });
  });

  // ---------- "PATENTS" wall: tall lettering and rows of silver plates
  R.patents = A.at(1024, 0, 1024, 512, (g, w, h) => {
    g.fillStyle = '#c9cacc'; g.fillRect(0, 0, w, h);
    g.save(); g.translate(112, h / 2); g.rotate(-Math.PI / 2); text(g, 'PATENTS', 0, 0, 108, '#3c3d40', { spacing: 8, maxW: h - 40 }); g.restore();
    for (let c = 0; c < 9; c++) for (let row = 0; row < 7; row++) {
      const x = 196 + c * 90, y = 28 + row * 66;
      const pg = g.createLinearGradient(x, y, x + 82, y + 58); pg.addColorStop(0, '#eef0f2'); pg.addColorStop(1, '#a9adb3'); g.fillStyle = pg; g.fillRect(x, y, 82, 58);
      g.fillStyle = 'rgba(40,42,46,0.6)'; for (let k = 0; k < 6; k++) g.fillRect(x + 8, y + 8 + k * 8, 40 + r() * 26, 2);
      g.fillStyle = '#6c7076'; for (const [px, py] of [[3, 3], [79, 3], [3, 55], [79, 55]]) g.fillRect(x + px - 1, y + py - 1, 3, 3);
    }
  });

  // ---------- the atrium's dimensional lettering
  R.kurzLetters = A.at(1024, 512, 1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (const [dx, dy, col] of [[7, 8, 'rgba(25,12,10,0.65)'], [0, 0, '#dfe1e4']]) {
      text(g, 'Herman & Heddy', w / 2 - 60 + dx, 76 + dy, 112, col, { maxW: 860 });
      text(g, 'Kurz Atrium', w / 2 + 70 + dx, 190 + dy, 112, col, { maxW: 860 });
    }
  });

  // ---------- glass-walled lab: low-speed wind tunnel
  R.windtunnel = A.at(1024, 768, 512, 256, (g, w, h) => {
    g.fillStyle = '#dfe3e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#8f949a'; g.fillRect(0, h * 0.78, w, h * 0.22);
    g.fillStyle = 'rgba(255,255,255,0.95)'; for (let x = 24; x < w; x += 96) g.fillRect(x, 8, 62, 7);
    g.fillStyle = '#35609a'; g.beginPath(); g.moveTo(20, 66); g.lineTo(130, 96); g.lineTo(130, 156); g.lineTo(20, 186); g.fill();
    g.fillRect(330, 96, 70, 60); g.beginPath(); g.moveTo(400, 96); g.lineTo(492, 70); g.lineTo(492, 182); g.lineTo(400, 156); g.fill();
    g.fillStyle = '#b9d3e4'; g.fillRect(130, 96, 200, 60); g.strokeStyle = '#4a4f55'; g.lineWidth = 6; g.strokeRect(130, 96, 200, 60);
    for (let x = 196; x < 300; x += 66) { g.beginPath(); g.moveTo(x, 96); g.lineTo(x, 156); g.stroke(); }
    g.fillStyle = '#5c6168'; g.beginPath(); g.moveTo(200, 130); g.lineTo(262, 120); g.lineTo(276, 128); g.lineTo(262, 134); g.closePath(); g.fill();
    g.fillStyle = '#4a4f55'; for (const x of [40, 150, 310, 470]) g.fillRect(x, 156, 10, 60);
    g.fillStyle = '#22252a'; g.fillRect(360, 176, 80, 46); g.fillStyle = '#7fb4ff'; g.fillRect(366, 181, 68, 34);
    g.fillStyle = '#c9a018'; g.fillRect(0, h * 0.86, w, 6);
  });

  R.apollo1 = A.at(1792, 896, 256, 128, (g, w, h) => {
    g.fillStyle = '#25282d'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 5);
    text(g, 'APOLLO 1 COMMAND MODULE', w / 2, 22, 15, '#ffffff'); text(g, 'full-scale replica', w / 2, 40, 11, GOLD, { weight: 'normal' });
    text(g, 'Virgil I. "Gus" Grissom', w / 2, 62, 11, '#e6e6e6', { weight: 'normal' });
    text(g, 'Edward H. White II', w / 2, 78, 11, '#e6e6e6', { weight: 'normal' });
    text(g, 'Roger B. Chaffee', w / 2, 94, 11, '#e6e6e6', { weight: 'normal' });
    text(g, 'On loan from the Kansas Cosmosphere', w / 2, 114, 9, '#a9adb3', { weight: 'normal' });
  });

  // ---------- views through door lites and office glass
  R.classroom = A.at(0, 1024, 512, 256, (g, w, h) => seatedRoom(g, w, h, r));
  R.lab = A.at(512, 1024, 512, 256, (g, w, h) => seatedRoom(g, w, h, r, { lab: true, screen: false, wall: '#e3e6e8' }));
  R.office = A.at(1024, 1024, 512, 256, (g, w, h) => {
    g.fillStyle = '#ebe7df'; g.fillRect(0, 0, w, h); g.fillStyle = '#c9c2b4'; g.fillRect(0, h * 0.66, w, h * 0.34);
    g.fillStyle = '#9a7a52'; g.fillRect(w * 0.08, h * 0.5, w * 0.5, h * 0.06); g.fillRect(w * 0.1, h * 0.56, 10, h * 0.2); g.fillRect(w * 0.54, h * 0.56, 10, h * 0.2);
    g.fillStyle = '#2b2b2e'; g.fillRect(w * 0.25, h * 0.32, w * 0.14, h * 0.17);
    g.fillStyle = '#7c8b9c'; g.fillRect(w * 0.26, h * 0.335, w * 0.12, h * 0.14);
    g.fillStyle = '#5a4634'; g.fillRect(w * 0.7, h * 0.1, w * 0.22, h * 0.6);
    for (let k = 0; k < 4; k++) for (let b = 0; b < 9; b++) { g.fillStyle = ['#7a2e3a', '#2a3550', '#cfb991', '#2f4a36', '#ddd'][Math.floor(r() * 5)]; g.fillRect(w * 0.71 + b * 11, h * (0.13 + k * 0.14), 8, h * 0.1); }
    g.fillStyle = BLACK; g.fillRect(w * 0.08, h * 0.12, w * 0.3, h * 0.12); text(g, 'PURDUE', w * 0.23, h * 0.18, 20, GOLD);
    g.fillStyle = '#3b6a3a'; g.beginPath(); g.arc(w * 0.62, h * 0.55, 22, 0, Math.PI * 2); g.fill();
  });
  // plain brand screens (no timetable or event claims)
  const screen = (head, lines) => (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#111'); bg.addColorStop(1, '#2a2a2c'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = GOLD; g.fillRect(0, 0, w, 50); text(g, head, w / 2, 26, 26, BLACK, { maxW: w - 30 });
    lines.forEach((s, i) => text(g, s, w / 2, 96 + i * 46, 26, i % 2 ? GOLD : '#f2f2f2', { weight: 'normal', maxW: w - 40 }));
  };
  R.screen1 = A.at(1536, 1024, 512, 288, screen('PURDUE ENGINEERING', ['Aeronautics & Astronautics', 'Materials Engineering', 'Engineering Education', 'First-Year Engineering']));
  R.screen2 = A.at(1312, 1568, 512, 288, screen('NEIL ARMSTRONG HALL OF ENGINEERING', ['College of Engineering', 'Purdue University', 'Boiler Up', 'Hammer Down']));

  R.moonCard = A.at(800, 1280, 256, 160, (g, w, h) => {
    g.fillStyle = '#1f2125'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 5);
    text(g, 'LUNAR SAMPLE', w / 2, 30, 22, '#fff'); text(g, 'Apollo 17', w / 2, 58, 13, GOLD, { weight: 'normal' });
    ['On loan from NASA', 'through Martha Chaffee.'].forEach((s, i) => text(g, s, w / 2, 92 + i * 20, 13, '#d6d6d6', { weight: 'normal' }));
  });
  R.flyers = A.at(1312, 1312, 512, 256, (g, w, h) => {
    g.fillStyle = '#b08955'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '90,60,30' : '210,170,120'},0.25)`; g.fillRect(r() * w, r() * h, 2, 2); }
    const fl = [['#f4e04d', 'PSP'], ['#ffffff', 'AIAA'], ['#9fd0ff', 'EPICS'], ['#cfb991', 'SWE'], ['#ffb3a7', 'ASME'], ['#c8f0c0', 'IEEE'], ['#ffffff', 'NSBE'], ['#f6c26b', 'SHPE'], ['#e0d4ff', 'MSE'], ['#cfe6ff', 'WIEP']];
    fl.forEach((f, i) => {
      const x = 14 + (i % 5) * 100 + r() * 8, y = 12 + Math.floor(i / 5) * 122 + r() * 10, fw = 84, fh = 108;
      g.save(); g.translate(x + fw / 2, y + fh / 2); g.rotate((r() - 0.5) * 0.12);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-fw / 2 + 3, -fh / 2 + 3, fw, fh); g.fillStyle = f[0]; g.fillRect(-fw / 2, -fh / 2, fw, fh);
      text(g, f[1], 0, -fh / 2 + 24, 18, BLACK, { maxW: fw - 8 });
      g.fillStyle = 'rgba(0,0,0,0.35)'; for (let k = 0; k < 6; k++) g.fillRect(-fw / 2 + 8, -fh / 2 + 44 + k * 10, fw - 16 - r() * 20, 3);
      g.fillStyle = '#d33'; g.beginPath(); g.arc(0, -fh / 2 + 4, 4, 0, Math.PI * 2); g.fill();
      g.restore();
    });
  });
  R.directory = A.at(1824, 1824, 224, 224, (g, w, h) => {
    g.fillStyle = '#26282c'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 30); text(g, 'ARMSTRONG HALL', w / 2, 16, 15, BLACK);
    ['Aeronautics & Astronautics', 'Materials Engineering', 'Engineering Education', 'First-Year Engineering', 'EPICS', 'Women in Engineering', 'Minority Engineering Program', 'Dean of Engineering']
      .forEach((s, i) => text(g, s, 14, 50 + i * 22, 13, '#eee', { align: 'left', weight: 'normal', maxW: w - 24 }));
  });
  R.vending = A.at(0, 1920, 400, 128, (g, w, h) => {
    g.fillStyle = '#1b1b1e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2; i++) {
      const x0 = i * 200 + 10; g.fillStyle = i ? '#c4262e' : '#1f4fa0'; g.fillRect(x0, 4, 180, 120);
      g.fillStyle = '#d8e6ee'; g.fillRect(x0 + 10, 14, 120, 100);
      for (let rr = 0; rr < 5; rr++) for (let c = 0; c < 6; c++) { g.fillStyle = ['#e33', '#fc3', '#3a3', '#36c', '#f80', '#eee'][Math.floor(r() * 6)]; g.fillRect(x0 + 14 + c * 19, 18 + rr * 19, 14, 14); }
      g.fillStyle = '#333'; g.fillRect(x0 + 140, 30, 30, 50);
    }
  });
  return { tex: A.tex, R, led: makeLed() };
}

// LED video wall over the atrium doorway (its own canvas: three frames side by side, cycled by offset). The subjects
// are the ones the College of Engineering lists for the real wall; the drawings are stylised.
function makeLed() {
  const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 288;
  const g = cv.getContext('2d'), r = rng(150);
  if (g) {
    const frame = (i, title, scene) => {
      g.save(); g.translate(i * 512, 0); g.beginPath(); g.rect(0, 0, 512, 288); g.clip();
      g.fillStyle = '#e9ebee'; g.fillRect(0, 0, 512, 288);
      for (const [pts, col] of [[[0, 0, 512, 0, 480, 46, 32, 46], '#c9ced5'], [[0, 0, 32, 46, 32, 262, 0, 288], '#b4bac3'], [[512, 0, 480, 46, 480, 262, 512, 288], '#d6dae0'], [[0, 288, 32, 262, 480, 262, 512, 288], '#f6f7f9']]) { g.fillStyle = col; g.beginPath(); g.moveTo(pts[0], pts[1]); g.lineTo(pts[2], pts[3]); g.lineTo(pts[4], pts[5]); g.lineTo(pts[6], pts[7]); g.fill(); }
      g.save(); g.beginPath(); g.rect(32, 46, 448, 216); g.clip(); g.translate(32, 46); scene(448, 216); g.restore();
      text(g, title, 256, 24, 24, '#23262b', { spacing: 3, maxW: 440 });
      g.restore();
    };
    frame(0, 'PURDUE SPACE PROGRAM', (w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#5b8fd0'); sky.addColorStop(1, '#f1d9a8'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = '#9a7b52'; g.fillRect(0, h * 0.8, w, h * 0.2); rocket(g, w * 0.62, h * 0.74, 20, 130);
      g.fillStyle = '#4a4c52'; g.fillRect(w * 0.2, h * 0.34, 8, h * 0.48); for (let k = 0; k < 6; k++) g.fillRect(w * 0.2 - 10, h * (0.36 + k * 0.08), 28, 3);
    });
    frame(1, 'AMELIA EARHART', (w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#c98d55'); sky.addColorStop(1, '#f3dfbb'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = '#cfd3d8'; g.beginPath(); g.ellipse(w * 0.5, h * 0.52, 150, 22, -0.04, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(w * 0.42, h * 0.5); g.lineTo(w * 0.6, h * 0.82); g.lineTo(w * 0.66, h * 0.8); g.lineTo(w * 0.56, h * 0.5); g.fill();
      g.beginPath(); g.moveTo(w * 0.79, h * 0.5); g.lineTo(w * 0.86, h * 0.24); g.lineTo(w * 0.9, h * 0.25); g.lineTo(w * 0.86, h * 0.52); g.fill();
      g.fillStyle = '#6d7178'; g.beginPath(); g.arc(w * 0.42, h * 0.64, 20, 0, Math.PI * 2); g.fill();
      text(g, 'Lockheed 10-E Electra', w / 2, h - 18, 16, '#3a2a18', { weight: 'normal' });
    });
    frame(2, 'NEIL ARMSTRONG', (w, h) => {
      g.fillStyle = '#05070d'; g.fillRect(0, 0, w, h); stars(g, w, h, 120, r);
      g.fillStyle = '#9b9b97'; g.beginPath(); g.ellipse(w * 0.5, h * 1.5, w * 0.9, h * 0.8, 0, 0, Math.PI * 2); g.fill();
      const eg = g.createRadialGradient(w * 0.76, h * 0.3, 4, w * 0.76, h * 0.3, 40); eg.addColorStop(0, '#9fd0ff'); eg.addColorStop(1, '#1b4c8a'); g.fillStyle = eg; g.beginPath(); g.arc(w * 0.76, h * 0.3, 36, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e8e8e4'; g.fillRect(w * 0.3, h * 0.42, 40, 62); g.beginPath(); g.arc(w * 0.3 + 20, h * 0.37, 20, 0, Math.PI * 2); g.fill(); g.fillRect(w * 0.3 + 2, h * 0.7, 14, 30); g.fillRect(w * 0.3 + 24, h * 0.7, 14, 30);
      g.fillStyle = '#c9a018'; g.beginPath(); g.ellipse(w * 0.3 + 20, h * 0.37, 12, 10, 0, 0, Math.PI * 2); g.fill();
    });
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  tex.repeat.set(1 / 3, 1);
  return tex;
}

// Signage atlas: room plaques, wayfinding, exit signs (shelf-allocated cells)
export function makeSigns() {
  const A = mkAtlas(2048, 2048), cache = new Map();
  A.shelf(0);
  const S = {
    room(num, name, o = {}) {
      const k = 'r' + num + name; if (cache.has(k)) return cache.get(k);
      const uv = A.alloc(256, 160, (g, w, h) => {
        g.fillStyle = '#2a2c30'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 10);
        text(g, num, w / 2, 58, 50, '#ffffff', { maxW: w - 20 });
        if (name) {
          g.fillStyle = '#e8e8e8'; g.font = `18px ${FONT}`; g.textAlign = 'center';
          const words = name.split(' '); let line = '', y = 104, lines = [];
          for (const wd of words) { if (g.measureText(line + wd).width > w - 24) { lines.push(line); line = ''; } line += wd + ' '; }
          lines.push(line); lines.slice(0, 2).forEach((l, i) => { fit(g, l, w - 16, lines.length > 1 ? 18 : 20, 'normal'); g.fillText(l.trim(), w / 2, y + i * 24); });
        }
        g.fillStyle = 'rgba(255,255,255,0.55)'; for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) if ((i * 7 + j * 3) % 5 < 3) { g.beginPath(); g.arc(80 + i * 12, 146 + j * 7, 2, 0, Math.PI * 2); g.fill(); }
        if (o.icon === 'w' || o.icon === 'm') {
          g.fillStyle = '#fff'; const x = 40, y0 = 52; g.beginPath(); g.arc(x, y0 - 22, 8, 0, Math.PI * 2); g.fill();
          if (o.icon === 'w') { g.beginPath(); g.moveTo(x, y0 - 12); g.lineTo(x - 14, y0 + 16); g.lineTo(x + 14, y0 + 16); g.fill(); g.fillRect(x - 6, y0 + 16, 4, 14); g.fillRect(x + 2, y0 + 16, 4, 14); }
          else { g.fillRect(x - 9, y0 - 12, 18, 26); g.fillRect(x - 8, y0 + 14, 6, 16); g.fillRect(x + 2, y0 + 14, 6, 16); }
        }
      });
      cache.set(k, uv); return uv;
    },
    wide(l1, l2, o = {}) {
      const k = 'w' + l1 + '|' + l2; if (cache.has(k)) return cache.get(k);
      const uv = A.alloc(512, 128, (g, w, h) => {
        g.fillStyle = o.bg || '#2a2c30'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, h - 8, w, 8);
        text(g, l1, w / 2, l2 ? 46 : 62, l2 ? 44 : 54, o.fg || '#ffffff', { maxW: w - 30 });
        if (l2) text(g, l2, w / 2, 94, 26, GOLD, { maxW: w - 30, weight: 'normal' });
      });
      cache.set(k, uv); return uv;
    },
    exit() {
      if (cache.has('exit')) return cache.get('exit');
      const uv = A.alloc(256, 96, (g, w, h) => { g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, w, h); text(g, 'EXIT', w / 2, h / 2 + 3, 70, '#e0261b', { spacing: 6 }); });
      cache.set('exit', uv); return uv;
    },
    elevator(floor) {
      const k = 'e' + floor; if (cache.has(k)) return cache.get(k);
      const uv = A.alloc(128, 160, (g, w, h) => { g.fillStyle = '#2a2c30'; g.fillRect(0, 0, w, h); text(g, String(floor), w / 2, 70, 90, '#fff'); text(g, 'FLOOR', w / 2, 136, 22, GOLD); });
      cache.set(k, uv); return uv;
    },
    done() { A.tex.needsUpdate = true; },
  };
  return { tex: A.tex, S };
}
