// Mackey Arena interior: canvas drawings (court, signage, banners, menus, murals, boards).
// Every function draws into a 2D context; mackey.js wraps them in K.tex() textures.

export const GOLD = '#cfb991';   // Boilermaker (old) gold
export const RUSH = '#daaa00';   // Rush gold
export const BLK = '#121212';
const FONT = '"Arial Black", "Arial Bold", Impact, sans-serif';

function rnd(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/** Text centred at (x,y) in the current transform, fitted to maxW. */
export function fitText(g, str, x, y, size, maxW, o = {}) {
  g.save();
  g.font = `${o.weight || '900'} ${o.italic ? 'italic ' : ''}${size}px ${o.font || FONT}`;
  g.textAlign = o.align || 'center'; g.textBaseline = 'middle';
  try { g.letterSpacing = (o.spacing || 0) + 'px'; } catch { /* */ }
  const w = g.measureText(str).width;
  const k = maxW && w > maxW ? maxW / w : 1;
  g.translate(x, y); g.scale(k * (o.sx || 1), 1);
  if (o.stroke) { g.lineJoin = 'round'; g.lineWidth = o.strokeW || size * 0.12; g.strokeStyle = o.stroke; g.strokeText(str, 0, 0); }
  g.fillStyle = o.color || '#fff'; g.fillText(str, 0, 0);
  g.restore();
}

/** Purdue "Motion P": italic block P with black outline and three speed bars trailing to the left. */
export function motionP(g, cx, cy, hgt, o = {}) {
  g.save();
  g.translate(cx, cy);
  const s = hgt / 100; g.scale(s, s);
  g.transform(1, 0, -0.22, 1, 0, 0); // italic shear
  const P = new Path2D();
  // stem + bowl (units: 100 high, origin centre)
  P.moveTo(-26, 50); P.lineTo(-26, -50); P.lineTo(18, -50);
  P.bezierCurveTo(44, -50, 52, -36, 52, -18); P.bezierCurveTo(52, 2, 42, 14, 16, 14);
  P.lineTo(4, 14); P.lineTo(4, 50); P.closePath();
  const H = new Path2D(); H.moveTo(4, -28); H.lineTo(14, -28); H.bezierCurveTo(22, -28, 24, -24, 24, -18); H.bezierCurveTo(24, -11, 21, -8, 13, -8); H.lineTo(4, -8); H.closePath();
  g.lineJoin = 'round';
  g.lineWidth = 9; g.strokeStyle = o.outline || BLK; g.stroke(P);
  g.fillStyle = o.fill || GOLD; g.fill(P);
  g.fillStyle = o.hole || o.outline || BLK; g.fill(H);
  // speed bars
  g.fillStyle = o.outline || BLK;
  for (let i = 0; i < 3; i++) g.fillRect(-78 + i * 8, -40 + i * 30, 44 - i * 6, 14);
  g.fillStyle = o.fill || GOLD;
  for (let i = 0; i < 3; i++) g.fillRect(-75 + i * 8, -37 + i * 30, 38 - i * 6, 8);
  g.restore();
}

// ------------------------------------------------------------------------------------------------- court
// Floor sheet 26 m (x) by 38 m (z); canvas top = north (local -z). Keady Court: natural maple, black lanes with
// gold borders, black-stained apron with gold PURDUE in both end zones, big Motion P at centre court, Big Ten logos.
export const COURT_W = 26, COURT_D = 38;
export function drawCourt(g, W, H) {
  const sx = W / COURT_W, sz = H / COURT_D, r = rnd(11);
  const M = (fn) => { g.save(); g.setTransform(sx, 0, 0, sz, W / 2, H / 2); fn(); g.restore(); };
  // planks (run along z)
  const planks = (x0, x1, z0, z1, base, vary) => {
    const bw = 0.0571;
    for (let x = x0; x < x1; x += bw) {
      let z = z0 - r() * 1.5;
      while (z < z1) {
        const L = 0.6 + r() * 1.8, v = (r() - 0.5) * vary;
        const c = base.map((ch) => Math.max(0, Math.min(255, Math.round(ch * (1 + v)))));
        g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        g.fillRect(x, Math.max(z, z0), bw - 0.004, Math.min(z + L, z1) - Math.max(z, z0) - 0.004);
        z += L;
      }
    }
  };
  M(() => {
    g.fillStyle = '#1e1813'; g.fillRect(-13, -19, 26, 38);
    planks(-13, 13, -19, 19, [44, 35, 28], 0.35);              // black-stained apron
    planks(-7.62, 7.62, -14.325, 14.325, [222, 182, 128], 0.12); // natural maple
    const BL = 14.325, SL = 7.62, LW = 0.051;
    g.lineWidth = LW; g.strokeStyle = BLK;
    // lanes, FT circles, arcs (both ends)
    for (const s of [-1, 1]) {
      const bz = s * (BL - 1.6);                                    // rim centre
      const ft = s * (BL - 5.79);                                   // free-throw line
      g.fillStyle = '#17120e'; g.fillRect(-1.83, Math.min(s * BL, ft), 3.66, 5.79); // black lane
      g.strokeStyle = GOLD; g.lineWidth = 0.08; g.strokeRect(-1.83, Math.min(s * BL, ft), 3.66, 5.79);
      g.strokeStyle = BLK; g.lineWidth = LW;
      // lane space marks
      for (const d of [2.13, 3.05, 3.96, 4.88]) for (const sd of [-1, 1]) { g.fillStyle = BLK; g.fillRect(sd > 0 ? 1.87 : -2.02, s * (BL - d) - 0.025, 0.15, 0.05); }
      g.fillStyle = GOLD; for (const sd of [-1, 1]) g.fillRect(sd > 0 ? 1.87 : -2.02, s * (BL - 2.13) - 0.15, 0.15, 0.3); // block
      // free-throw circle (top half solid, bottom dashed in the lane)
      g.beginPath(); g.arc(0, ft, 1.83, s > 0 ? Math.PI : 0, s > 0 ? TAU : Math.PI); g.stroke();
      g.save(); g.setLineDash([0.3, 0.3]); g.beginPath(); g.arc(0, ft, 1.83, s > 0 ? 0 : Math.PI, s > 0 ? Math.PI : TAU); g.strokeStyle = GOLD; g.stroke(); g.restore();
      // restricted area arc
      g.beginPath(); g.arc(0, bz, 1.22, s > 0 ? Math.PI : 0, s > 0 ? TAU : Math.PI); g.stroke();
      // three-point line: corners 6.60 m, arc 6.75 m
      const zc = Math.sqrt(6.75 * 6.75 - 6.6 * 6.6), a = Math.atan2(zc, 6.6);
      g.beginPath();
      g.moveTo(-6.6, s * BL); g.lineTo(-6.6, bz - s * zc);
      if (s > 0) g.arc(0, bz, 6.75, Math.PI + a, TAU - a); else g.arc(0, bz, 6.75, Math.PI - a, a, true);
      g.lineTo(6.6, s * BL); g.lineWidth = 0.06; g.stroke(); g.lineWidth = LW;
      // coaching box marks
      g.fillStyle = BLK; g.fillRect(SL, s * (BL - 8.53) - 0.025, 0.9, 0.05); g.fillRect(-SL - 0.9, s * (BL - 8.53) - 0.025, 0.9, 0.05);
    }
    // boundary + midcourt + centre circle
    g.strokeStyle = BLK; g.lineWidth = 0.06; g.strokeRect(-SL, -BL, 2 * SL, 2 * BL);
    g.beginPath(); g.moveTo(-SL, 0); g.lineTo(SL, 0); g.stroke();
    g.beginPath(); g.arc(0, 0, 1.83, 0, TAU); g.fillStyle = 'rgba(207,185,145,0.35)'; g.fill(); g.stroke();
  });
  // Motion P at centre court and the lettering (pixel space)
  const px = (x) => W / 2 + x * sx, pz = (z) => H / 2 + z * sz;
  motionP(g, px(0), pz(0), 3.4 * sz, { fill: GOLD, outline: BLK });
  for (const s of [-1, 1]) {
    g.save(); g.translate(px(0), pz(s * 16.7)); if (s < 0) g.rotate(Math.PI);
    fitText(g, 'PURDUE', 0, 0, 1.75 * sz, 11.5 * sx, { color: GOLD, stroke: '#0a0a0a', strokeW: 0.1 * sz, spacing: 0.4 * sx });
    g.restore();
  }
  g.save(); g.translate(px(-9.0), pz(0)); g.rotate(Math.PI / 2);
  fitText(g, 'GENE KEADY COURT', 0, 0, 0.9 * sz, 15 * sx, { color: GOLD, spacing: 0.25 * sx });
  g.restore();
  g.save(); g.translate(px(8.35), pz(0)); g.rotate(-Math.PI / 2);
  fitText(g, 'MACKEY ARENA', 0, 0, 0.55 * sz, 8 * sx, { color: '#e8e2d2', spacing: 0.2 * sx });
  g.restore();
  // Big Ten logos (B1G) on the court near the sidelines
  for (const [x, z, rot] of [[-5.2, -5.3, Math.PI / 2], [5.2, 5.3, -Math.PI / 2]]) {
    g.save(); g.translate(px(x), pz(z)); g.rotate(rot);
    fitText(g, 'B1G', 0, 0, 1.1 * sz, 2.6 * sx, { color: '#1d1d1d', spacing: 0.04 * sx });
    g.globalAlpha = 0.9; fitText(g, 'BIG TEN', 0, 0.78 * sz, 0.28 * sz, 2.2 * sx, { color: '#1d1d1d' });
    g.restore();
  }
  // varnish sheen
  const gr = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, H * 0.6);
  gr.addColorStop(0, 'rgba(255,240,210,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0.06)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
}
const TAU = Math.PI * 2;

// ------------------------------------------------------------------------------------------------- atlases
export class Atlas {
  constructor(cols, rows) { this.cols = cols; this.rows = rows; this.jobs = []; }
  /** Register a cell drawing; returns its uv rect [u0,v0,u1,v1]. */
  cell(draw) {
    const i = this.jobs.length; if (i >= this.cols * this.rows) throw new Error('atlas full');
    this.jobs.push(draw);
    const c = i % this.cols, rw = Math.floor(i / this.cols);
    return [c / this.cols, 1 - (rw + 1) / this.rows, (c + 1) / this.cols, 1 - rw / this.rows];
  }
  draw(g, W, H) {
    const cw = W / this.cols, ch = H / this.rows;
    this.jobs.forEach((fn, i) => {
      const c = i % this.cols, rw = Math.floor(i / this.cols);
      g.save(); g.translate(c * cw, rw * ch); g.beginPath(); g.rect(0, 0, cw, ch); g.clip(); fn(g, cw, ch); g.restore();
    });
  }
}

/** Sign: style 'gold' (gold on black), 'black' (black on gold), 'white' (white on charcoal). */
export function signCell(text, sub, style = 'gold') {
  return (g, w, h) => {
    const bg = style === 'black' ? GOLD : style === 'white' ? '#26282b' : '#0e0e0e';
    const fg = style === 'black' ? '#111' : style === 'white' ? '#f4f2ec' : GOLD;
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = style === 'black' ? '#111' : GOLD; g.lineWidth = h * 0.04; g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1);
    if (sub) { fitText(g, text, w / 2, h * 0.4, h * 0.42, w * 0.9, { color: fg, spacing: 3 }); fitText(g, sub, w / 2, h * 0.78, h * 0.2, w * 0.9, { color: fg, weight: '700', font: 'Arial, sans-serif', spacing: 2 }); }
    else fitText(g, text, w / 2, h * 0.52, h * 0.5, w * 0.9, { color: fg, spacing: 4 });
  };
}
export function restroomCell(kind) {
  return (g, w, h) => {
    g.fillStyle = '#1b1d20'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2f2f2';
    const fig = (x, dress) => {
      g.beginPath(); g.arc(x, h * 0.25, h * 0.09, 0, TAU); g.fill();
      if (dress) { g.beginPath(); g.moveTo(x - h * 0.06, h * 0.38); g.lineTo(x + h * 0.06, h * 0.38); g.lineTo(x + h * 0.16, h * 0.72); g.lineTo(x - h * 0.16, h * 0.72); g.fill(); }
      else g.fillRect(x - h * 0.09, h * 0.38, h * 0.18, h * 0.34);
      g.fillRect(x - h * 0.07, h * 0.7, h * 0.05, h * 0.2); g.fillRect(x + h * 0.02, h * 0.7, h * 0.05, h * 0.2);
    };
    if (kind === 'M') fig(h * 0.45, false); else if (kind === 'W') fig(h * 0.45, true); else { fig(h * 0.35, false); fig(h * 0.7, true); }
    fitText(g, kind === 'M' ? 'MEN' : kind === 'W' ? 'WOMEN' : 'FAMILY', w * 0.62, h * 0.5, h * 0.36, w * 0.5, { color: '#f2f2f2', spacing: 3 });
  };
}
export function bigSignCell(lines) {
  return (g, w, h) => {
    g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, w, h);
    motionP(g, h * 0.55, h * 0.5, h * 0.62);
    const n = lines.length;
    lines.forEach((t, i) => fitText(g, t, w * 0.58, h * (0.5 + (i - (n - 1) / 2) * 0.36), h * (i === 0 ? 0.34 : 0.2), w * 0.72, { color: i === 0 ? GOLD : '#f0ede4', spacing: 3, weight: i === 0 ? '900' : '700' }));
  };
}
export function logoCell() { return (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#141414'; g.beginPath(); g.arc(w / 2, h / 2, Math.min(w, h) * 0.48, 0, TAU); g.fill(); g.strokeStyle = GOLD; g.lineWidth = h * 0.03; g.stroke(); motionP(g, w / 2 + h * 0.04, h / 2, h * 0.55); }; }

// banners hanging from the dome: black with gold border, Motion P, text lines
export function bannerCell(b) {
  return (g, w, h) => {
    const bg = b.bg || '#0f0f0f', fg = b.fg || GOLD;
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.fillRect(0, 0, w, h * 0.03); g.fillRect(0, h * 0.97, w, h * 0.03);
    g.fillRect(w * 0.06, 0, w * 0.025, h); g.fillRect(w * 0.915, 0, w * 0.025, h);
    // swallow-tail bottom cut
    g.fillStyle = '#000'; g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.moveTo(w * 0.25, h); g.lineTo(w * 0.5, h * 0.93); g.lineTo(w * 0.75, h); g.fill();
    g.globalCompositeOperation = 'source-over';
    motionP(g, w * 0.52, h * 0.13, h * 0.12, { fill: fg === GOLD ? GOLD : fg, outline: bg === '#0f0f0f' ? '#000' : '#111' });
    let y = h * 0.3;
    for (const [t, size, col] of b.lines) {
      fitText(g, t, w / 2, y, h * size, w * 0.78, { color: col || fg, spacing: 1 });
      y += h * size * 1.25;
    }
  };
}

// menu boards for the concession stands
export function menuCell(title, items) {
  return (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1a1a1c'); gr.addColorStop(1, '#0b0b0c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = GOLD; g.fillRect(0, 0, w, h * 0.2);
    fitText(g, title, w / 2, h * 0.105, h * 0.13, w * 0.92, { color: '#111', spacing: 2 });
    const n = items.length;
    items.forEach(([it, pr], i) => {
      const y = h * (0.3 + (i + 0.5) * (0.66 / n));
      g.font = `700 ${Math.round(h * 0.075)}px Arial, sans-serif`; g.textBaseline = 'middle';
      g.textAlign = 'left'; g.fillStyle = '#f2efe6'; g.fillText(it, w * 0.06, y);
      g.textAlign = 'right'; g.fillStyle = RUSH; g.fillText(pr, w * 0.94, y);
    });
    // food photo strip
    for (let i = 0; i < 3; i++) { g.fillStyle = ['#a8541f', '#d9a33b', '#6e2f1a'][i]; g.beginPath(); g.ellipse(w * (0.2 + i * 0.3), h * 0.965, w * 0.08, h * 0.02, 0, 0, TAU); g.fill(); }
  };
}

// concourse murals (stylised photo graphics)
export function muralCell(m) {
  return (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, m.c0); gr.addColorStop(1, m.c1);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const r = rnd(m.seed || 3);
    // halftone crowd
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.06})`; g.beginPath(); g.arc(r() * w, h * 0.55 + r() * h * 0.45, 2 + r() * 5, 0, TAU); g.fill(); }
    // silhouette of a player
    g.save(); g.translate(w * (m.px || 0.72), h * 0.98); g.scale(h / 520, h / 520); g.fillStyle = m.fig || 'rgba(10,10,10,0.85)';
    g.beginPath(); g.arc(0, -430, 34, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(-50, -390); g.lineTo(50, -390); g.lineTo(65, -200); g.lineTo(40, -195); g.lineTo(45, 0); g.lineTo(10, 0); g.lineTo(0, -180); g.lineTo(-10, 0); g.lineTo(-45, 0); g.lineTo(-40, -195); g.lineTo(-65, -200); g.closePath(); g.fill();
    g.lineWidth = 24; g.lineCap = 'round'; g.strokeStyle = g.fillStyle;
    g.beginPath(); g.moveTo(40, -380); g.lineTo(95, -470); g.lineTo(110, -560); g.stroke();
    g.beginPath(); g.moveTo(-40, -380); g.lineTo(-80, -300); g.stroke();
    g.fillStyle = '#d2691e'; g.beginPath(); g.arc(118, -590, 30, 0, TAU); g.fill();
    g.restore();
    fitText(g, m.big, w * 0.36, h * 0.3, h * 0.2, w * 0.62, { color: m.fg || GOLD, spacing: 4 });
    fitText(g, m.sub, w * 0.36, h * 0.46, h * 0.075, w * 0.62, { color: '#f4f1e8', weight: '700', font: 'Arial, sans-serif', spacing: 3 });
    if (m.sub2) fitText(g, m.sub2, w * 0.36, h * 0.56, h * 0.06, w * 0.62, { color: '#d8d2c0', weight: '400', font: 'Arial, sans-serif', spacing: 2 });
    g.strokeStyle = GOLD; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
  };
}

// team shop wall: hanging jerseys and hoodies
export function drawMerch(g, w, h) {
  g.fillStyle = '#2a2a2c'; g.fillRect(0, 0, w, h);
  const cols = ['#111', GOLD, '#f2f2f2', '#111', '#8a8d90', RUSH, '#111'];
  const r = rnd(5);
  for (let row = 0; row < 3; row++) {
    g.fillStyle = '#9a9a9a'; g.fillRect(0, h * (0.06 + row * 0.33), w, 3);
    for (let i = 0; i < 9; i++) {
      const x = (i + 0.5) * (w / 9), y = h * (0.08 + row * 0.33), c = cols[Math.floor(r() * cols.length)];
      g.fillStyle = c; g.beginPath();
      g.moveTo(x - 30, y + 8); g.lineTo(x - 12, y); g.lineTo(x + 12, y); g.lineTo(x + 30, y + 8); g.lineTo(x + 26, y + 26); g.lineTo(x + 20, y + 24); g.lineTo(x + 20, y + 88); g.lineTo(x - 20, y + 88); g.lineTo(x - 20, y + 24); g.lineTo(x - 26, y + 26); g.closePath(); g.fill();
      fitText(g, c === '#111' ? 'P' : String(Math.floor(r() * 40)), x, y + 50, 26, 34, { color: c === '#111' ? GOLD : '#111' });
    }
  }
}

// ribbon board: scrolling messages
export function drawRibbon(g, w, h) {
  g.fillStyle = '#050505'; g.fillRect(0, 0, w, h);
  const segs = [['BOILER UP!', GOLD], ['PURDUE BASKETBALL', '#ffffff'], ['HAMMER DOWN', RUSH], ['PAINT CREW', GOLD], ['MACKEY ARENA', '#ffffff'], ['GO BOILERS', RUSH]];
  const sw = w / segs.length;
  segs.forEach(([t, c], i) => {
    g.fillStyle = i % 2 ? '#0d0d0d' : '#141006'; g.fillRect(i * sw, 0, sw, h);
    fitText(g, t, i * sw + sw / 2, h * 0.53, h * 0.72, sw * 0.86, { color: c, spacing: 3 });
  });
  // LED pixel grid
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
}
export function drawLedBoard(g, w, h) {
  g.fillStyle = '#060606'; g.fillRect(0, 0, w, h);
  const segs = [['PURDUE', GOLD], ['BOILERMAKERS', '#fff'], ['BOILER UP!', RUSH], ['#BOILERUP', '#fff']];
  const sw = w / segs.length;
  segs.forEach(([t, c], i) => {
    if (i % 2) { g.fillStyle = '#1a1405'; g.fillRect(i * sw, 0, sw, h); }
    motionP(g, i * sw + h * 0.6, h * 0.5, h * 0.55, { fill: GOLD });
    fitText(g, t, i * sw + sw * 0.58, h * 0.53, h * 0.55, sw * 0.68, { color: c, spacing: 2 });
  });
  g.fillStyle = 'rgba(0,0,0,0.3)'; for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h);
}

// centre-hung videoboard (redrawn live)
export function drawVideoboard(g, w, h, st) {
  // live game shot (stylised): court, players, crowd
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1b1712'); gr.addColorStop(0.45, '#2b2219'); gr.addColorStop(1, '#3a2a1a');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // crowd band
  const r = rnd(7 + (st.frame % 4));
  for (let i = 0; i < 500; i++) { const c = ['#111', GOLD, '#eee', '#555'][Math.floor(r() * 4)]; g.fillStyle = c; g.fillRect(r() * w, h * 0.06 + r() * h * 0.26, 5, 7); }
  // court in perspective
  g.fillStyle = '#c99c62'; g.beginPath(); g.moveTo(w * 0.02, h * 0.82); g.lineTo(w * 0.98, h * 0.82); g.lineTo(w * 0.82, h * 0.36); g.lineTo(w * 0.18, h * 0.36); g.closePath(); g.fill();
  g.fillStyle = '#17120e'; g.beginPath(); g.moveTo(w * 0.62, h * 0.82); g.lineTo(w * 0.82, h * 0.82); g.lineTo(w * 0.72, h * 0.42); g.lineTo(w * 0.6, h * 0.42); g.closePath(); g.fill();
  motionP(g, w * 0.42, h * 0.58, h * 0.16);
  // players (from the live sim)
  for (const p of st.players || []) {
    const u = 0.5 + p.x / 18, v = 0.5 + p.z / 34;
    const X = w * (0.18 + 0.64 * v + (u - 0.5) * 0.25 * 0), Y = h * (0.38 + 0.42 * u);
    g.fillStyle = p.team ? '#9b111e' : '#f4f4f2'; g.fillRect(X - 6, Y - 30, 12, 22);
    g.fillStyle = '#5a3a26'; g.fillRect(X - 4, Y - 40, 8, 9); g.fillRect(X - 5, Y - 8, 4, 10); g.fillRect(X + 1, Y - 8, 4, 10);
  }
  // score bug
  g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillRect(0, h * 0.84, w, h * 0.16);
  g.fillStyle = GOLD; g.fillRect(0, h * 0.84, w * 0.36, h * 0.16);
  g.fillStyle = '#9b111e'; g.fillRect(w * 0.64, h * 0.84, w * 0.36, h * 0.16);
  fitText(g, 'PURDUE', w * 0.12, h * 0.92, h * 0.085, w * 0.2, { color: '#111' });
  fitText(g, String(st.home), w * 0.29, h * 0.92, h * 0.12, w * 0.12, { color: '#111' });
  fitText(g, 'INDIANA', w * 0.88, h * 0.92, h * 0.085, w * 0.2, { color: '#fff' });
  fitText(g, String(st.away), w * 0.71, h * 0.92, h * 0.12, w * 0.12, { color: '#fff' });
  fitText(g, st.clock, w * 0.5, h * 0.895, h * 0.08, w * 0.2, { color: '#fff' });
  fitText(g, '2ND  ·  SHOT ' + st.shot, w * 0.5, h * 0.965, h * 0.045, w * 0.22, { color: RUSH, weight: '700', font: 'Arial, sans-serif' });
  if (st.flash > 0) {
    g.fillStyle = `rgba(0,0,0,${Math.min(0.85, st.flash)})`; g.fillRect(0, 0, w, h * 0.84);
    fitText(g, st.msg || 'BOILER UP!', w / 2, h * 0.42, h * 0.26, w * 0.9, { color: GOLD, stroke: '#000', strokeW: 10, italic: true });
  }
  g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
}
