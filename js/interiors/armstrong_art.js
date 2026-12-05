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
function face(g, x, y, s, r, o = {}) {
  const skins = ['#f1d0b4', '#e2b593', '#c58c66', '#8d5a3b', '#f5dcc6', '#d8a47f'];
  const hairs = ['#2a1d14', '#4b3322', '#8a6b45', '#1a1a1a', '#6b4e2e', '#b9a07a', '#9a9a9a'];
  const suits = ['#e8772e', '#ecebe6', '#2a3f7a', '#ecebe6', '#2a3f7a'];
  const suit = o.suit || suits[Math.floor(r() * suits.length)];
  g.fillStyle = suit; g.beginPath(); g.moveTo(x - s * 1.3, y + s * 2.2); g.quadraticCurveTo(x - s * 1.25, y + s * 0.95, x, y + s * 0.95); g.quadraticCurveTo(x + s * 1.25, y + s * 0.95, x + s * 1.3, y + s * 2.2); g.fill();
  if (suit !== '#2a3f7a') { g.fillStyle = '#c33'; g.fillRect(x + s * 0.45, y + s * 1.25, s * 0.3, s * 0.18); g.fillStyle = '#23408e'; g.fillRect(x - s * 0.75, y + s * 1.25, s * 0.3, s * 0.3); }
  g.fillStyle = skins[Math.floor(r() * skins.length)]; g.beginPath(); g.ellipse(x, y, s * 0.62, s * 0.78, 0, 0, Math.PI * 2); g.fill();
  g.fillRect(x - s * 0.22, y + s * 0.6, s * 0.44, s * 0.4);
  g.fillStyle = hairs[Math.floor(r() * hairs.length)]; g.beginPath(); g.ellipse(x, y - s * 0.42, s * 0.66, s * (0.38 + r() * 0.12), 0, Math.PI, Math.PI * 2); g.fill();
  if (r() < 0.35) { g.beginPath(); g.ellipse(x - s * 0.55, y - s * 0.05, s * 0.12, s * 0.45, 0, 0, Math.PI * 2); g.ellipse(x + s * 0.55, y - s * 0.05, s * 0.12, s * 0.45, 0, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = 'rgba(40,30,25,0.8)'; g.fillRect(x - s * 0.3, y - s * 0.08, s * 0.14, s * 0.07); g.fillRect(x + s * 0.16, y - s * 0.08, s * 0.14, s * 0.07);
  g.fillStyle = 'rgba(120,60,50,0.7)'; g.fillRect(x - s * 0.18, y + s * 0.38, s * 0.36, s * 0.05);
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

export function makeArt() {
  const A = mkAtlas(2048, 2048), R = {};
  const r = rng(1955);

  // ---------- A: "Cradle of Astronauts" wall, 24 Purdue alumni astronauts
  R.astronauts = A.at(0, 0, 1024, 1024, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#101318'); bg.addColorStop(1, '#1c2129'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    stars(g, w, 150, 160, r);
    g.fillStyle = GOLD; g.fillRect(0, 150, w, 6);
    text(g, 'PURDUE UNIVERSITY', w / 2, 48, 34, GOLD, { spacing: 8 });
    text(g, 'CRADLE OF ASTRONAUTS', w / 2, 100, 58, '#ffffff', { spacing: 4, maxW: 960 });
    text(g, 'Purdue engineers who have flown in space', w / 2, 136, 22, '#c9ccd2', { weight: 'normal' });
    const names = ['Neil A. Armstrong', 'Virgil I. "Gus" Grissom', 'Roger B. Chaffee', 'Eugene A. Cernan', 'Jerry L. Ross', 'John E. Blaha',
      'Roy D. Bridges Jr.', 'Richard O. Covey', 'Guy S. Gardner', 'Loren J. Shriver', 'Charles D. Walker', 'Mark N. Brown',
      'Gary E. Payton', 'Donald E. Williams', 'Michael J. McCulley', 'Gregory J. Harbaugh', 'Janice E. Voss', 'Mary Ellen Weber',
      'David A. Wolf', 'Mark L. Polansky', 'Andrew J. Feustel', 'Scott D. Tingle', "Loral O'Hara", 'Beth Moses'];
    const cols = 6, cw = w / cols, ch = (h - 180) / 4;
    names.forEach((nm, i) => {
      const cx = (i % cols) * cw, cy = 172 + Math.floor(i / cols) * ch;
      const px = cx + 14, py = cy + 8, pw = cw - 28, ph = ch - 54;
      const pg = g.createLinearGradient(0, py, 0, py + ph); pg.addColorStop(0, '#3b5f93'); pg.addColorStop(1, '#1c2f52'); g.fillStyle = pg; g.fillRect(px, py, pw, ph);
      g.fillStyle = 'rgba(255,255,255,0.08)'; for (let k = 0; k < 6; k++) g.fillRect(px + pw * 0.62, py + k * ph / 6, pw * 0.38, ph / 12);
      g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip(); face(g, px + pw / 2, py + ph * 0.42, pw * 0.2, r, { suit: i < 4 ? '#ecebe6' : undefined }); g.restore();
      g.strokeStyle = GOLD; g.lineWidth = 3; g.strokeRect(px, py, pw, ph);
      text(g, nm, cx + cw / 2, cy + ch - 30, 19, '#ffffff', { maxW: cw - 10 });
      if (i < 3) text(g, ['Apollo 11', 'Mercury · Gemini · Apollo 1', 'Apollo 1'][i], cx + cw / 2, cy + ch - 10, 14, GOLD, { weight: 'normal', maxW: cw - 10 });
    });
  });

  // ---------- B: mural honouring Roger B. Chaffee and the Apollo 1 crew
  R.chaffee = A.at(1024, 0, 1024, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#05070d'); bg.addColorStop(1, '#141c2c'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    stars(g, w, h, 500, r);
    const eg = g.createRadialGradient(140, h + 520, 520, 140, h + 520, 640); eg.addColorStop(0, '#2c6fb5'); eg.addColorStop(0.85, '#1b4c8a'); eg.addColorStop(0.97, '#8fc3ff'); eg.addColorStop(1, 'rgba(140,190,255,0)');
    g.fillStyle = eg; g.beginPath(); g.arc(140, h + 520, 640, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 18; i++) { g.beginPath(); g.ellipse(60 + r() * 380, h - 30 - r() * 90, 30 + r() * 50, 6 + r() * 6, -0.3, 0, Math.PI * 2); g.fill(); }
    rocket(g, 860, 430, 54, 330);
    capsuleIcon(g, 640, 150, 62);
    // portrait medallion
    g.fillStyle = '#c9a25e'; g.beginPath(); g.arc(330, 190, 128, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#26303f'; g.beginPath(); g.arc(330, 190, 116, 0, Math.PI * 2); g.fill();
    g.save(); g.beginPath(); g.arc(330, 190, 116, 0, Math.PI * 2); g.clip(); face(g, 330, 175, 56, rng(57), { suit: '#ecebe6' }); g.restore();
    text(g, 'ROGER B. CHAFFEE', 330, 352, 40, '#ffffff', { spacing: 3 });
    text(g, 'B.S. Aeronautical Engineering, Purdue 1957  ·  1935 – 1967', 330, 388, 18, GOLD, { weight: 'normal' });
    // Apollo 1 crew patch
    g.fillStyle = '#e8e4d8'; g.beginPath(); g.arc(640, 360, 82, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1b3a73'; g.beginPath(); g.arc(640, 360, 74, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#c33'; g.fillRect(600, 330, 80, 8); g.fillStyle = '#fff'; g.fillRect(600, 342, 80, 8);
    text(g, 'APOLLO I', 640, 386, 22, '#ffffff');
    text(g, 'GRISSOM · WHITE · CHAFFEE', 640, 410, 11, GOLD);
    text(g, '"The conquest of space is worth the risk of life." — Gus Grissom', w / 2, h - 34, 20, '#d8dbe2', { weight: 'italic', font: SERIF });
  });

  // ---------- C: Purdue engineering timeline (Giant Leaps)
  R.timeline = A.at(1024, 512, 1024, 256, (g, w, h) => {
    g.fillStyle = '#f2efe8'; g.fillRect(0, 0, w, h);
    g.fillStyle = BLACK; g.fillRect(0, 0, w, 54); text(g, 'GIANT LEAPS  ·  A CENTURY OF PURDUE ENGINEERING', w / 2, 28, 26, GOLD, { spacing: 2 });
    g.fillStyle = GOLD_D; g.fillRect(30, 128, w - 60, 4);
    const ev = [['1874', 'Purdue opens its doors'], ['1930', 'First university-owned airport'], ['1936', "Earhart's Electra 'Flying Laboratory'"], ['1955', 'Neil Armstrong earns BSAE'], ['1965', 'Grissom flies Gemini 3'], ['1969', 'Apollo 11: first steps on the Moon'], ['1972', "Cernan: last steps on the Moon"], ['2007', 'Armstrong Hall dedicated']];
    ev.forEach(([y, s], i) => {
      const x = 70 + i * (w - 140) / (ev.length - 1);
      g.fillStyle = GOLD_D; g.beginPath(); g.arc(x, 130, 10, 0, Math.PI * 2); g.fill();
      text(g, y, x, 96, 30, BLACK);
      g.fillStyle = '#3a3a3c'; g.font = `15px ${FONT}`; g.textAlign = 'center';
      const words = s.split(' '); let line = '', ly = 166;
      for (const wd of words) { if (g.measureText(line + wd).width > 112) { g.fillText(line, x, ly); line = ''; ly += 19; } line += wd + ' '; }
      g.fillText(line, x, ly);
    });
  });
  R.lettering = A.at(1024, 768, 1024, 128, (g, w, h) => { g.clearRect(0, 0, w, h); text(g, 'PURDUE ENGINEERING', w / 2, h / 2 + 4, 96, '#2b2b2d', { spacing: 10, maxW: 1000 }); });
  R.kurz = A.at(1024, 896, 512, 128, (g, w, h) => { g.clearRect(0, 0, w, h); text(g, 'KURZ ATRIUM', w / 2, h / 2 + 4, 70, '#3a3a3c', { spacing: 8, maxW: 500 }); });
  R.dedication = A.at(1536, 896, 256, 128, (g, w, h) => {
    g.fillStyle = '#6b4b28'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d6b071'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
    text(g, 'NEIL ARMSTRONG HALL', w / 2, 30, 20, '#ecd193', { font: SERIF }); text(g, 'OF ENGINEERING', w / 2, 52, 20, '#ecd193', { font: SERIF });
    text(g, 'Dedicated October 27, 2007', w / 2, 82, 14, '#ecd193', { weight: 'normal', font: SERIF });
    text(g, 'Purdue University · College of Engineering', w / 2, 104, 11, '#ecd193', { weight: 'normal', font: SERIF });
  });
  R.apollo1 = A.at(1792, 896, 256, 128, (g, w, h) => {
    g.fillStyle = '#25282d'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 5);
    text(g, 'APOLLO 1 COMMAND MODULE', w / 2, 22, 15, '#ffffff'); text(g, 'full-scale replica', w / 2, 40, 11, GOLD, { weight: 'normal' });
    text(g, 'Virgil I. "Gus" Grissom (BSME 1950)', w / 2, 62, 11, '#e6e6e6', { weight: 'normal' });
    text(g, 'Edward H. White II', w / 2, 78, 11, '#e6e6e6', { weight: 'normal' });
    text(g, 'Roger B. Chaffee (BSAE 1957)', w / 2, 94, 11, '#e6e6e6', { weight: 'normal' });
    text(g, 'January 27, 1967 · On loan from the Kansas Cosmosphere', w / 2, 114, 9, '#a9adb3', { weight: 'normal' });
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
  const screen = (title, lines, accent) => (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#111'); bg.addColorStop(1, '#2a2a2c'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = accent; g.fillRect(0, 0, w, 50); text(g, title, 20, 26, 26, BLACK, { align: 'left' });
    text(g, 'PURDUE ENGINEERING', w - 16, 26, 16, BLACK, { align: 'right' });
    lines.forEach((s, i) => { g.fillStyle = i % 2 ? '#2f3034' : '#26272a'; g.fillRect(16, 66 + i * 52, w - 32, 46); text(g, s[0], 30, 89 + i * 52, 20, GOLD, { align: 'left' }); text(g, s[1], 150, 89 + i * 52, 18, '#f2f2f2', { align: 'left', weight: 'normal', maxW: w - 170 }); });
  };
  R.screen1 = A.at(1536, 1024, 512, 288, screen('TODAY IN ARMSTRONG', [['9:30', 'ENGR 13100 Learning Studio · ARMS 1109'], ['12:30', 'AAE Seminar: Hypersonics · ARMS 1010'], ['3:30', 'EPICS Team Meetings · ARMS 1041'], ['6:00', 'Purdue Space Day Volunteers · Atrium']], GOLD));
  R.screen2 = A.at(1312, 1568, 512, 288, screen('ENGINEERING NEWS', [['AAE', 'Senior design: lunar lander prototype'], ['MSE', 'Materials Day poster session'], ['ENE', 'First-Year Design Expo · Fri'], ['WIEP', 'Mentoring mixer in Armstrong']], '#9fd0ff'));

  // ---------- department banners (5 x 160 x 640)
  const banners = [['AERONAUTICS', '& ASTRONAUTICS'], ['MATERIALS', 'ENGINEERING'], ['ENGINEERING', 'EDUCATION'], ['FIRST-YEAR', 'ENGINEERING'], ['EPICS', 'SERVICE-LEARNING']];
  R.banners = banners.map((b, i) => A.at(i * 160, 1280, 160, 640, (g, w, h) => {
    g.fillStyle = i % 2 ? GOLD : BLACK; g.fillRect(0, 0, w, h);
    const fg = i % 2 ? BLACK : GOLD;
    g.fillStyle = fg; g.fillRect(14, 14, w - 28, 4); g.fillRect(14, h - 18, w - 28, 4);
    g.save(); g.translate(w / 2, h * 0.47); g.rotate(-Math.PI / 2);
    text(g, b[0], 0, -22, 40, fg, { maxW: h * 0.8 }); text(g, b[1], 0, 26, 30, fg, { maxW: h * 0.8, weight: 'normal' });
    g.restore();
    g.strokeStyle = fg; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h - 80, 30, 0, Math.PI * 2); g.stroke();
    text(g, 'P', w / 2, h - 78, 40, fg, { font: SERIF });
  }));
  R.moonCard = A.at(800, 1280, 256, 160, (g, w, h) => {
    g.fillStyle = '#1f2125'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 5);
    text(g, 'LUNAR SAMPLE', w / 2, 26, 22, '#fff'); text(g, 'Apollo 17 · Taurus-Littrow · 1972', w / 2, 52, 12, GOLD, { weight: 'normal' });
    ['A 2-gram fragment of the Moon returned', 'by the last Apollo crew, commanded by', 'Purdue alumnus Eugene A. Cernan.', 'On loan from NASA through the', 'generosity of Martha Chaffee.'].forEach((s, i) => text(g, s, w / 2, 76 + i * 16, 11, '#d6d6d6', { weight: 'normal' }));
  });
  R.marsCard = A.at(1056, 1280, 256, 160, (g, w, h) => {
    g.fillStyle = '#1f2125'; g.fillRect(0, 0, w, h); g.fillStyle = '#c0592e'; g.fillRect(0, 0, w, 5);
    text(g, 'LAFAYETTE METEORITE', w / 2, 26, 19, '#fff'); text(g, 'A piece of Mars', w / 2, 52, 12, '#e8a27e', { weight: 'normal' });
    ['Recognised in a Purdue geology', 'drawer in 1931. Formed on Mars', '1.3 billion years ago and touched', 'by liquid water before it was', 'blasted into space.'].forEach((s, i) => text(g, s, w / 2, 76 + i * 16, 11, '#d6d6d6', { weight: 'normal' }));
  });
  R.flyers = A.at(1312, 1312, 512, 256, (g, w, h) => {
    g.fillStyle = '#b08955'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '90,60,30' : '210,170,120'},0.25)`; g.fillRect(r() * w, r() * h, 2, 2); }
    const fl = [['#f4e04d', 'SPACE DAY', 'Volunteer!'], ['#ffffff', 'AIAA', 'General Meeting'], ['#9fd0ff', 'EPICS', 'Info Session'], ['#cfb991', 'SWE', 'Career Fair Prep'], ['#ffb3a7', 'TUTORING', 'ENGR 13200'], ['#c8f0c0', 'Purdue', 'Space Program'], ['#ffffff', 'HOUSING', 'Sublease Spring'], ['#f6c26b', 'ROCKETRY', 'Launch Sat'], ['#e0d4ff', 'MSE', 'Seminar 3:30']];
    fl.forEach((f, i) => {
      const x = 14 + (i % 5) * 100 + r() * 8, y = 12 + Math.floor(i / 5) * 122 + r() * 10, fw = 84, fh = 108;
      g.save(); g.translate(x + fw / 2, y + fh / 2); g.rotate((r() - 0.5) * 0.12);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-fw / 2 + 3, -fh / 2 + 3, fw, fh); g.fillStyle = f[0]; g.fillRect(-fw / 2, -fh / 2, fw, fh);
      text(g, f[1], 0, -fh / 2 + 22, 15, BLACK, { maxW: fw - 8 }); text(g, f[2], 0, -fh / 2 + 42, 11, '#333', { weight: 'normal', maxW: fw - 8 });
      g.fillStyle = 'rgba(0,0,0,0.35)'; for (let k = 0; k < 4; k++) g.fillRect(-fw / 2 + 8, -fh / 2 + 58 + k * 10, fw - 16 - r() * 20, 3);
      g.fillStyle = '#d33'; g.beginPath(); g.arc(0, -fh / 2 + 4, 4, 0, Math.PI * 2); g.fill();
      g.restore();
    });
  });
  R.whiteboard = A.at(800, 1440, 512, 256, (g, w, h) => {
    g.fillStyle = '#f8f8f6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2050a0'; g.lineWidth = 3; g.font = `italic 22px ${SERIF}`; g.fillStyle = '#2050a0';
    g.fillText('F = ma   ->  ΣF = m dv/dt', 20, 40); g.fillStyle = '#b02828'; g.fillText('Isp = F / (mdot g0)', 20, 80);
    g.fillStyle = '#1d6b2a'; g.fillText('Δv = Isp g0 ln(m0/mf)', 20, 120); g.beginPath(); g.moveTo(300, 200); g.lineTo(480, 200); g.moveTo(300, 200); g.lineTo(300, 60); g.stroke();
    g.beginPath(); g.moveTo(300, 190); g.bezierCurveTo(360, 80, 420, 90, 470, 160); g.stroke(); g.fillStyle = '#333'; g.fillText('exam 2 Thu!', 30, 210);
  });
  R.giantLeaps = A.at(800, 1696, 512, 256, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, 0); bg.addColorStop(0, '#0d0f13'); bg.addColorStop(1, '#2a2f38'); g.fillStyle = bg; g.fillRect(0, 0, w, h); stars(g, w, h, 140, r);
    g.fillStyle = '#9a9a96'; g.beginPath(); g.arc(w * 0.82, h * 0.3, 60, 0, Math.PI * 2); g.fill(); g.fillStyle = '#7d7d79'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(w * 0.82 + (r() - 0.5) * 90, h * 0.3 + (r() - 0.5) * 90, 4 + r() * 10, 0, Math.PI * 2); g.fill(); }
    text(g, 'ONE SMALL STEP', 30, 70, 46, GOLD, { align: 'left' }); text(g, 'ONE GIANT LEAP', 30, 124, 46, '#ffffff', { align: 'left' });
    text(g, 'Purdue Engineering · West Lafayette, Indiana', 30, 176, 18, '#c9ccd2', { align: 'left', weight: 'normal' });
    g.fillStyle = 'rgba(120,120,120,0.9)'; for (let i = 0; i < 6; i++) { g.save(); g.translate(60 + i * 64, 228 - (i % 2) * 10); g.beginPath(); g.ellipse(0, 0, 10, 20, 0.2, 0, Math.PI * 2); g.fill(); g.restore(); }
  });
  R.quote = A.at(1824, 1312, 224, 512, (g, w, h) => {
    g.fillStyle = '#1b1c1f'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, 8, h);
    g.save(); g.beginPath(); g.rect(20, 20, w - 40, 210); g.clip(); g.fillStyle = '#2d3a50'; g.fillRect(20, 20, w - 40, 210); face(g, w / 2, 110, 46, rng(30), { suit: '#ecebe6' }); g.restore();
    text(g, '"Research is', w / 2, 278, 24, '#fff', { font: SERIF, weight: 'italic' }); text(g, 'creating new', w / 2, 308, 24, '#fff', { font: SERIF, weight: 'italic' }); text(g, 'knowledge."', w / 2, 338, 24, '#fff', { font: SERIF, weight: 'italic' });
    text(g, 'NEIL A. ARMSTRONG', w / 2, 400, 18, GOLD); text(g, 'BSAE 1955', w / 2, 426, 15, '#c9ccd2', { weight: 'normal' });
    text(g, '1930 – 2012', w / 2, 450, 15, '#c9ccd2', { weight: 'normal' });
  });
  R.directory = A.at(1824, 1824, 224, 224, (g, w, h) => {
    g.fillStyle = '#26282c'; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 30); text(g, 'ARMS DIRECTORY', w / 2, 16, 15, BLACK);
    [['3', 'Aeronautics & Astronautics'], ['3', 'Office of the Dean'], ['2', 'Engineering Education'], ['2', 'Women in Engineering'], ['1', 'First-Year Engineering'], ['1', 'Minority Engineering Prog.'], ['1', 'EPICS Design Labs'], ['B', 'Materials Engineering Labs']].forEach(([f, s], i) => {
      text(g, f, 18, 50 + i * 22, 15, GOLD, { align: 'left' }); text(g, s, 38, 50 + i * 22, 12, '#eee', { align: 'left', weight: 'normal', maxW: w - 46 });
    });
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
  R.epicsWall = A.at(400, 1920, 400, 128, (g, w, h) => {
    g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, h - 8, w, 8);
    text(g, 'SCHOOL OF', w / 2, 34, 24, '#fff', { spacing: 3 }); text(g, 'ENGINEERING EDUCATION', w / 2, 78, 34, GOLD, { maxW: w - 20 });
  });
  R.aaeWall = A.at(1312, 1856, 512, 128, (g, w, h) => {
    g.fillStyle = BLACK; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, h - 8, w, 8);
    text(g, 'SCHOOL OF AERONAUTICS', w / 2, 40, 34, GOLD, { maxW: w - 20 }); text(g, 'AND ASTRONAUTICS', w / 2, 84, 30, '#fff', { spacing: 3 });
  });
  return { tex: A.tex, R };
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
