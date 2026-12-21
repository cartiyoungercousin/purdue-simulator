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
export function logoCell() { return (g, w, h) => { g.clearRect(0, 0, w, h); g.translate(w / 2, h / 2); g.scale(w / h, 1); g.translate(-w / 2, -h / 2); g.fillStyle = '#141414'; g.beginPath(); g.arc(w / 2, h / 2, Math.min(w, h) * 0.48, 0, TAU); g.fill(); g.strokeStyle = GOLD; g.lineWidth = h * 0.03; g.stroke(); motionP(g, w / 2 + h * 0.04, h / 2, h * 0.55); }; }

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

// ribbon board: scrolling messages; st (optional) = live score shown in the first segment
export function drawRibbon(g, w, h, st = null) {
  g.fillStyle = '#050505'; g.fillRect(0, 0, w, h);
  const segs = [['BOILER UP!', GOLD], ['PURDUE BASKETBALL', '#ffffff'], ['HAMMER DOWN', RUSH], ['PAINT CREW', GOLD], ['MACKEY ARENA', '#ffffff'], ['GO BOILERS', RUSH]];
  if (st && st.msg) segs[3] = [st.msg, st.msgCol || RUSH];
  const sw = w / segs.length;
  segs.forEach(([t, c], i) => {
    g.fillStyle = i % 2 ? '#0d0d0d' : '#141006'; g.fillRect(i * sw, 0, sw, h);
    if (st && i === 0) {
      g.fillStyle = GOLD; g.fillRect(i * sw, 0, sw * 0.5, h); g.fillStyle = '#9b111e'; g.fillRect(i * sw + sw * 0.5, 0, sw * 0.5, h);
      fitText(g, `PUR ${st.home}`, i * sw + sw * 0.25, h * 0.53, h * 0.72, sw * 0.44, { color: '#111' });
      fitText(g, `IU ${st.away}`, i * sw + sw * 0.75, h * 0.53, h * 0.72, sw * 0.44, { color: '#fff' });
      return;
    }
    if (st && i === 2) { fitText(g, `${st.period}  ${st.clock}`, i * sw + sw / 2, h * 0.53, h * 0.72, sw * 0.86, { color: '#fff', spacing: 3 }); return; }
    fitText(g, t, i * sw + sw / 2, h * 0.53, h * 0.72, sw * 0.86, { color: c, spacing: 3 });
  });
  // LED pixel grid
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
}
// baseline / scorer's-table LED boards: rotating sponsor-free messages, or a live call ("DEFENSE", "THREE!", ...)
export function drawLedBoard(g, w, h, msg = null, phase = 0) {
  g.fillStyle = '#060606'; g.fillRect(0, 0, w, h);
  if (msg) {
    const n = 4, sw = w / n;
    for (let i = 0; i < n; i++) {
      const on = (i + phase) % 2 === 0;
      g.fillStyle = on ? (msg.bg || '#1a1405') : '#060606'; g.fillRect(i * sw, 0, sw, h);
      if (msg.fence) { // DEFENSE with a picket fence
        g.fillStyle = on ? GOLD : '#f4f2ea';
        for (let k = 0; k < 9; k++) { const x = i * sw + sw * 0.06 + k * sw * 0.1; g.fillRect(x, h * 0.2, sw * 0.03, h * 0.7); g.beginPath(); g.moveTo(x - 2, h * 0.2); g.lineTo(x + sw * 0.015, h * 0.06); g.lineTo(x + sw * 0.03 + 2, h * 0.2); g.fill(); }
        g.fillRect(i * sw + sw * 0.05, h * 0.38, sw * 0.88, h * 0.07); g.fillRect(i * sw + sw * 0.05, h * 0.68, sw * 0.88, h * 0.07);
        fitText(g, msg.t, i * sw + sw / 2, h * 0.55, h * 0.62, sw * 0.8, { color: on ? '#111' : GOLD, stroke: on ? GOLD : '#000', strokeW: 6, spacing: 4 });
      } else fitText(g, msg.t, i * sw + sw / 2, h * 0.53, h * 0.62, sw * 0.86, { color: on ? (msg.c || GOLD) : '#fff', spacing: 4, italic: !!msg.italic });
    }
  } else {
    const segs = [['PURDUE', GOLD], ['BOILERMAKERS', '#fff'], ['BOILER UP!', RUSH], ['#BOILERUP', '#fff']];
    const sw = w / segs.length;
    segs.forEach(([t, c], i) => {
      if (i % 2) { g.fillStyle = '#1a1405'; g.fillRect(i * sw, 0, sw, h); }
      motionP(g, i * sw + h * 0.6, h * 0.5, h * 0.55, { fill: GOLD });
      fitText(g, t, i * sw + sw * 0.58, h * 0.53, h * 0.55, sw * 0.68, { color: c, spacing: 2 });
    });
  }
  g.fillStyle = 'rgba(0,0,0,0.3)'; for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h);
}

// shot-clock / game-clock unit on top of each backboard (both faces use the same canvas)
export function drawShotClock(g, w, h, st) {
  g.fillStyle = '#050505'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#333'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
  fitText(g, st.clock || '', w / 2, h * 0.24, h * 0.3, w * 0.86, { color: '#ffcf3a', font: '"Courier New", monospace', weight: '700' });
  const sc = st.shot;
  fitText(g, sc === '' ? '' : String(sc), w / 2, h * 0.68, h * 0.56, w * 0.8, { color: sc !== '' && +sc <= 5 ? '#ff2a1a' : '#ff5a2a', font: '"Courier New", monospace', weight: '700' });
  g.fillStyle = 'rgba(0,0,0,0.3)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
}

// prop atlas for the crowd (8 x 4 square cells): 16 "big head" cut-outs, 4 signs (2 cells wide), 3 flags, a towel, white
const SKINS = ['#f1c9a5', '#e0ac85', '#c68a62', '#a86c48', '#7a4b30', '#55331f'];
const HAIRS = ['#1a1209', '#3a2412', '#6b4423', '#b88a4a', '#d8b86a', '#8a2d12', '#222', '#555'];
export function drawPropAtlas(g, W, H) {
  const cw = W / 8, ch = H / 4, r = rnd(42);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  // big heads
  for (let i = 0; i < 16; i++) {
    const cx = (i % 8) * cw + cw / 2, cy = Math.floor(i / 8) * ch + ch / 2, R = cw * 0.47;
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.clip();
    g.fillStyle = i % 3 === 0 ? GOLD : i % 3 === 1 ? '#111' : '#f4f2ea'; g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    if (i === 14 || i === 15) { // Purdue Pete style: hard hat, big grin
      g.fillStyle = '#f2d2b0'; g.beginPath(); g.ellipse(cx, cy + R * 0.12, R * 0.62, R * 0.7, 0, 0, TAU); g.fill();
      g.fillStyle = '#d9a520'; g.beginPath(); g.ellipse(cx, cy - R * 0.38, R * 0.72, R * 0.42, 0, Math.PI, TAU); g.fill(); g.fillRect(cx - R * 0.85, cy - R * 0.42, R * 1.7, R * 0.12);
      g.fillStyle = '#111'; fitText(g, 'P', cx, cy - R * 0.6, R * 0.3, R, { color: '#111' });
      g.fillStyle = '#111'; g.beginPath(); g.arc(cx - R * 0.22, cy, R * 0.07, 0, TAU); g.arc(cx + R * 0.22, cy, R * 0.07, 0, TAU); g.fill();
      g.strokeStyle = '#6b1d0e'; g.lineWidth = R * 0.07; g.beginPath(); g.arc(cx, cy + R * 0.22, R * 0.3, 0.15, Math.PI - 0.15); g.stroke();
      g.restore(); g.strokeStyle = '#fff'; g.lineWidth = R * 0.08; g.beginPath(); g.arc(cx, cy, R * 0.96, 0, TAU); g.stroke();
      continue;
    }
    if (i === 13) { motionP(g, cx + R * 0.05, cy, R * 1.1, { fill: GOLD }); g.restore(); continue; }
    const skin = SKINS[Math.floor(r() * SKINS.length)], hair = HAIRS[Math.floor(r() * HAIRS.length)], style = Math.floor(r() * 5);
    // hair back (long)
    if (style === 3) { g.fillStyle = hair; g.beginPath(); g.ellipse(cx, cy + R * 0.15, R * 0.75, R * 0.85, 0, 0, TAU); g.fill(); }
    // face
    g.fillStyle = skin; g.beginPath(); g.ellipse(cx, cy + R * 0.08, R * 0.58, R * 0.7, 0, 0, TAU); g.fill();
    // ears
    g.beginPath(); g.ellipse(cx - R * 0.58, cy + R * 0.1, R * 0.1, R * 0.16, 0, 0, TAU); g.ellipse(cx + R * 0.58, cy + R * 0.1, R * 0.1, R * 0.16, 0, 0, TAU); g.fill();
    // hair top
    g.fillStyle = hair;
    if (style === 0) { g.beginPath(); g.ellipse(cx, cy - R * 0.42, R * 0.6, R * 0.32, 0, Math.PI, TAU); g.fill(); }
    else if (style === 1) { for (let k = 0; k < 14; k++) { g.beginPath(); g.arc(cx - R * 0.55 + k * R * 0.085, cy - R * 0.45 - Math.sin(k / 13 * Math.PI) * R * 0.18, R * 0.14, 0, TAU); g.fill(); } }
    else if (style === 2) { g.fillStyle = i % 2 ? GOLD : '#111'; g.beginPath(); g.ellipse(cx, cy - R * 0.4, R * 0.62, R * 0.38, 0, Math.PI, TAU); g.fill(); g.fillRect(cx - R * 0.64, cy - R * 0.45, R * 1.28, R * 0.12); }
    else if (style === 3) { g.beginPath(); g.ellipse(cx, cy - R * 0.4, R * 0.62, R * 0.34, 0, Math.PI, TAU); g.fill(); }
    // brows, eyes (some winking / sunglasses), nose, big mouth (yelling or grinning)
    const eyeY = cy - R * 0.02;
    g.strokeStyle = hair; g.lineWidth = R * 0.05;
    g.beginPath(); g.moveTo(cx - R * 0.34, eyeY - R * 0.16); g.lineTo(cx - R * 0.12, eyeY - R * 0.2); g.moveTo(cx + R * 0.34, eyeY - R * 0.16); g.lineTo(cx + R * 0.12, eyeY - R * 0.2); g.stroke();
    if (style === 4) { g.fillStyle = '#111'; g.fillRect(cx - R * 0.42, eyeY - R * 0.1, R * 0.36, R * 0.18); g.fillRect(cx + R * 0.06, eyeY - R * 0.1, R * 0.36, R * 0.18); g.fillRect(cx - R * 0.1, eyeY - R * 0.06, R * 0.2, R * 0.04); }
    else {
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(cx - R * 0.22, eyeY, R * 0.1, R * 0.08, 0, 0, TAU); g.ellipse(cx + R * 0.22, eyeY, R * 0.1, R * 0.08, 0, 0, TAU); g.fill();
      g.fillStyle = '#2a1a0e'; g.beginPath(); g.arc(cx - R * 0.2, eyeY, R * 0.05, 0, TAU); g.arc(cx + R * 0.24, eyeY, R * 0.05, 0, TAU); g.fill();
    }
    g.strokeStyle = 'rgba(80,40,20,0.6)'; g.lineWidth = R * 0.035; g.beginPath(); g.moveTo(cx, eyeY + R * 0.05); g.lineTo(cx - R * 0.06, eyeY + R * 0.24); g.lineTo(cx + R * 0.04, eyeY + R * 0.26); g.stroke();
    g.fillStyle = '#5a1410';
    if (r() < 0.5) { g.beginPath(); g.ellipse(cx, cy + R * 0.42, R * 0.2, R * 0.16, 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.fillRect(cx - R * 0.14, cy + R * 0.29, R * 0.28, R * 0.05); }
    else { g.beginPath(); g.arc(cx, cy + R * 0.3, R * 0.26, 0.1, Math.PI - 0.1); g.fill(); g.fillStyle = '#fff'; g.fillRect(cx - R * 0.2, cy + R * 0.32, R * 0.4, R * 0.06); }
    // face paint stripes on some
    if (r() < 0.4) { g.fillStyle = GOLD; g.fillRect(cx - R * 0.48, cy + R * 0.12, R * 0.16, R * 0.06); g.fillStyle = '#111'; g.fillRect(cx + R * 0.32, cy + R * 0.12, R * 0.16, R * 0.06); }
    g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = R * 0.08; g.beginPath(); g.arc(cx, cy, R * 0.96, 0, TAU); g.stroke();
  }
  // signs (row 2, 2 cells wide)
  const SIGNS = [
    { t: 'BOILER UP!', bg: '#111', fg: GOLD },
    { t: 'PAINT CREW', bg: GOLD, fg: '#111', sub: 'LOUD & PROUD' },
    { t: 'HAMMER DOWN', bg: '#f4f2ea', fg: '#111', sub: 'BEAT IU' },
    { t: 'DE-FENSE', bg: '#111', fg: '#f4f2ea', fence: true },
  ];
  SIGNS.forEach((s, i) => {
    const x = i * 2 * cw, y = 2 * ch, w = 2 * cw, h = ch;
    g.fillStyle = s.bg; g.fillRect(x, y, w, h);
    g.strokeStyle = s.fg; g.lineWidth = 8; g.strokeRect(x + 10, y + 10, w - 20, h - 20);
    if (s.fence) { g.fillStyle = GOLD; for (let k = 0; k < 8; k++) { const fx = x + 40 + k * 60; g.fillRect(fx, y + h * 0.6, 22, h * 0.32); } g.fillRect(x + 30, y + h * 0.7, w - 60, 10); }
    fitText(g, s.t, x + w / 2, y + h * (s.sub ? 0.42 : s.fence ? 0.36 : 0.52), h * 0.36, w * 0.86, { color: s.fg, spacing: 2 });
    if (s.sub) fitText(g, s.sub, x + w / 2, y + h * 0.77, h * 0.16, w * 0.8, { color: s.fg, weight: '700' });
  });
  // flags (row 3)
  for (let i = 0; i < 3; i++) {
    const x = i * 2 * cw, y = 3 * ch, w = 2 * cw, h = ch;
    if (i === 0) { g.fillStyle = '#111'; g.fillRect(x, y, w, h); motionP(g, x + w * 0.5, y + h * 0.5, h * 0.7, { fill: GOLD }); }
    else if (i === 1) { g.fillStyle = GOLD; g.fillRect(x, y, w, h); fitText(g, 'BOILER UP!', x + w / 2, y + h * 0.5, h * 0.34, w * 0.88, { color: '#111', italic: true }); }
    else { for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#111' : GOLD; g.fillRect(x, y + k * h / 6, w, h / 6 + 1); } g.fillStyle = '#111'; g.beginPath(); g.arc(x + w * 0.5, y + h * 0.5, h * 0.36, 0, TAU); g.fill(); motionP(g, x + w * 0.52, y + h * 0.5, h * 0.44, { fill: GOLD }); }
  }
  // rally towel (tinted per instance): white with a black block P
  { const x = 6 * cw, y = 3 * ch; g.fillStyle = '#ffffff'; g.fillRect(x, y, cw, ch); g.strokeStyle = '#999'; g.lineWidth = 6; g.strokeRect(x + 8, y + 8, cw - 16, ch - 16); motionP(g, x + cw * 0.55, y + ch * 0.5, ch * 0.5, { fill: '#ffffff', outline: '#111' }); }
  // white (sticks, untextured)
  g.fillStyle = '#ffffff'; g.fillRect(7 * cw, 3 * ch, cw, ch);
}

// centre-hung videoboard (redrawn live). st: { home, away, clock, shot, period, fouls:[h,a], tos:[h,a], bonus:[h,a],
//   frame, players:[{x,z,team}], ball:{x,z}, mode: 'live'|'msg'|'defense'|'noise'|'fan'|'final', msg, msgSub, flash, meter }
export function drawVideoboard(g, w, h, st) {
  const top = h * 0.84;
  const mode = st.mode || 'live';
  const r = rnd(7 + (st.frame % 6));
  if (mode === 'live' || mode === 'fan') {
    const gr = g.createLinearGradient(0, 0, 0, top); gr.addColorStop(0, '#1b1712'); gr.addColorStop(0.45, '#2b2219'); gr.addColorStop(1, '#3a2a1a');
    g.fillStyle = gr; g.fillRect(0, 0, w, top);
    // crowd band (bobbing)
    for (let i = 0; i < 700; i++) { const c = ['#111', GOLD, '#eee', '#555', RUSH][Math.floor(r() * 5)]; g.fillStyle = c; g.fillRect(r() * w, top * 0.05 + r() * top * 0.33 + (st.frame % 2) * 2 * r(), 6, 8); }
    if (mode === 'fan') {
      // "fan cam": a few big crowd heads
      for (let i = 0; i < 7; i++) {
        const x = w * (0.08 + i * 0.14), y = top * 0.68 + Math.sin(st.frame * 0.9 + i) * 10;
        g.fillStyle = i % 2 ? GOLD : '#111'; g.fillRect(x - 46, y, 92, top - y);
        g.fillStyle = SKINS[i % SKINS.length]; g.beginPath(); g.ellipse(x, y - 34, 34, 42, 0, 0, TAU); g.fill();
        g.fillStyle = i % 3 ? '#111' : GOLD; g.fillRect(x - 34, y - 40, 34, 10); g.fillStyle = i % 3 ? GOLD : '#111'; g.fillRect(x, y - 40, 34, 10);
        g.fillStyle = '#5a1410'; g.beginPath(); g.ellipse(x, y - 14, 14, 12, 0, 0, TAU); g.fill();
        g.strokeStyle = SKINS[i % SKINS.length]; g.lineWidth = 16; g.beginPath(); g.moveTo(x - 40, y + 10); g.lineTo(x - 60, y - 90 - Math.sin(st.frame + i) * 20); g.moveTo(x + 40, y + 10); g.lineTo(x + 60, y - 90 - Math.cos(st.frame + i) * 20); g.stroke();
      }
      fitText(g, st.msg || 'PAINT CREW CAM', w / 2, top * 0.14, top * 0.13, w * 0.8, { color: GOLD, stroke: '#000', strokeW: 8, italic: true });
    } else {
      // court in perspective with the live players
      g.fillStyle = '#c99c62'; g.beginPath(); g.moveTo(w * 0.02, top * 0.98); g.lineTo(w * 0.98, top * 0.98); g.lineTo(w * 0.82, top * 0.43); g.lineTo(w * 0.18, top * 0.43); g.closePath(); g.fill();
      const P = (x, z) => { const v = 0.5 + z / 30, u = clamp01(0.5 + x / 16); const y = top * (0.43 + 0.55 * u); const half = w * (0.32 + 0.16 * u); return [w / 2 + (v - 0.5) * 2 * half, y]; };
      g.fillStyle = '#17120e'; for (const s of [-1, 1]) { const a = P(-1.83, s * 14.3), b = P(1.83, s * 14.3), c = P(1.83, s * 8.5), d = P(-1.83, s * 8.5); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.lineTo(...d); g.closePath(); g.fill(); }
      g.strokeStyle = '#111'; g.lineWidth = 2; { const a = P(0, -14.3), b = P(0, 14.3); void a; void b; const m0 = P(-7.6, 0), m1 = P(7.6, 0); g.beginPath(); g.moveTo(...m0); g.lineTo(...m1); g.stroke(); }
      const [mx, my] = P(0, 0); motionP(g, mx, my, top * 0.12);
      const ps = (st.players || []).slice().sort((a, b) => a.x - b.x);
      for (const p of ps) {
        const [X, Y] = P(p.x, p.z), k = 0.7 + 0.5 * clamp01(0.5 + p.x / 16);
        g.fillStyle = p.team ? '#9b111e' : '#f4f4f2'; g.fillRect(X - 7 * k, Y - 34 * k, 14 * k, 24 * k);
        g.fillStyle = '#5a3a26'; g.fillRect(X - 4 * k, Y - 45 * k, 8 * k, 10 * k); g.fillRect(X - 5 * k, Y - 10 * k, 4 * k, 10 * k); g.fillRect(X + 1 * k, Y - 10 * k, 4 * k, 10 * k);
      }
      if (st.ball) { const [X, Y] = P(st.ball.x, st.ball.z); g.fillStyle = '#d8661e'; g.beginPath(); g.arc(X, Y - (st.ball.y || 0) * 14, 6, 0, TAU); g.fill(); }
      g.fillStyle = '#e02020'; g.beginPath(); g.arc(w * 0.04, h * 0.05, 8, 0, TAU); g.fill();
      fitText(g, 'LIVE', w * 0.085, h * 0.05, h * 0.035, w * 0.08, { color: '#fff', font: 'Arial, sans-serif', weight: '700' });
    }
  } else {
    // full-screen graphics
    const bg = mode === 'defense' ? ['#0c0c0c', '#2b2205'] : mode === 'noise' ? ['#2a1e04', '#0a0a0a'] : mode === 'final' ? ['#111', '#3b2f12'] : ['#1d1606', '#060606'];
    const gr = g.createLinearGradient(0, 0, w, top); gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]);
    g.fillStyle = gr; g.fillRect(0, 0, w, top);
    // radiating stripes
    g.save(); g.translate(w / 2, top * 0.55); g.rotate(st.frame * 0.06);
    for (let i = 0; i < 16; i++) { g.rotate(TAU / 16); g.fillStyle = i % 2 ? 'rgba(207,185,145,0.10)' : 'rgba(0,0,0,0.12)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, -w * 0.2); g.lineTo(w, w * 0.2); g.fill(); }
    g.restore();
    if (mode === 'defense') {
      g.fillStyle = GOLD;
      for (let k = 0; k < 13; k++) { const x = w * 0.06 + k * w * 0.072, y = top * 0.55; g.fillRect(x, y, w * 0.03, top * 0.38); g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x + w * 0.015, y - 22); g.lineTo(x + w * 0.03 + 3, y); g.fill(); }
      g.fillRect(w * 0.04, top * 0.66, w * 0.92, 14); g.fillRect(w * 0.04, top * 0.84, w * 0.92, 14);
      const on = st.frame % 2 === 0;
      fitText(g, 'DE-FENSE!', w / 2, top * 0.3, top * 0.3, w * 0.9, { color: on ? GOLD : '#fff', stroke: '#000', strokeW: 12, italic: true, spacing: 6 });
    } else if (mode === 'noise') {
      fitText(g, 'MAKE SOME', w / 2, top * 0.2, top * 0.17, w * 0.8, { color: '#fff', stroke: '#000', strokeW: 8, spacing: 6 });
      fitText(g, 'NOISE!', w / 2, top * 0.43, top * 0.3, w * 0.86, { color: GOLD, stroke: '#000', strokeW: 12, italic: true, spacing: 6 });
      const m = clamp01(st.meter ?? 0.5), bw = w * 0.8, bx = w * 0.1, by = top * 0.66, bh = top * 0.16;
      g.fillStyle = '#111'; g.fillRect(bx, by, bw, bh); g.strokeStyle = GOLD; g.lineWidth = 6; g.strokeRect(bx, by, bw, bh);
      for (let i = 0; i < 30; i++) { if (i / 30 > m) break; g.fillStyle = i < 18 ? GOLD : i < 25 ? RUSH : '#ff4a1a'; g.fillRect(bx + 6 + i * (bw - 12) / 30, by + 6, (bw - 12) / 30 - 4, bh - 12); }
      fitText(g, `${Math.round(88 + m * 30)} dB`, w / 2, top * 0.93, top * 0.08, w * 0.4, { color: '#fff' });
    } else if (mode === 'final') {
      fitText(g, 'FINAL', w / 2, top * 0.18, top * 0.16, w * 0.5, { color: '#fff', spacing: 8 });
      fitText(g, `PURDUE ${st.home}  ·  INDIANA ${st.away}`, w / 2, top * 0.42, top * 0.15, w * 0.92, { color: GOLD, stroke: '#000', strokeW: 8 });
      fitText(g, st.home > st.away ? 'BOILERS WIN!' : 'GOOD GAME', w / 2, top * 0.7, top * 0.2, w * 0.86, { color: st.home > st.away ? GOLD : '#fff', stroke: '#000', strokeW: 10, italic: true });
    } else {
      const k = 1 + 0.06 * Math.sin(st.frame * 1.7);
      g.save(); g.translate(w / 2, top * 0.42); g.scale(k, k);
      fitText(g, st.msg || 'BOILER UP!', 0, 0, top * 0.36, w * 0.9, { color: GOLD, stroke: '#000', strokeW: 14, italic: true, spacing: 4 });
      g.restore();
      if (st.msgSub) fitText(g, st.msgSub, w / 2, top * 0.78, top * 0.11, w * 0.86, { color: '#fff', stroke: '#000', strokeW: 6, spacing: 4 });
      motionP(g, w * 0.08, top * 0.85, top * 0.14); motionP(g, w * 0.94, top * 0.85, top * 0.14);
    }
  }
  // score bug
  g.fillStyle = 'rgba(0,0,0,0.92)'; g.fillRect(0, top, w, h - top);
  g.fillStyle = GOLD; g.fillRect(0, top, w * 0.36, h - top);
  g.fillStyle = '#9b111e'; g.fillRect(w * 0.64, top, w * 0.36, h - top);
  fitText(g, 'PURDUE', w * 0.115, h * 0.905, h * 0.07, w * 0.19, { color: '#111' });
  fitText(g, String(st.home), w * 0.29, h * 0.92, h * 0.12, w * 0.12, { color: '#111' });
  fitText(g, 'INDIANA', w * 0.885, h * 0.905, h * 0.07, w * 0.19, { color: '#fff' });
  fitText(g, String(st.away), w * 0.71, h * 0.92, h * 0.12, w * 0.12, { color: '#fff' });
  const tf = (n) => '•'.repeat(Math.max(0, Math.min(4, n)));
  fitText(g, `TOL ${tf(st.tos?.[0] ?? 0)}${st.bonus?.[0] ? '  BONUS' : ''}`, w * 0.115, h * 0.968, h * 0.03, w * 0.2, { color: '#111', weight: '700', font: 'Arial, sans-serif' });
  fitText(g, `${st.bonus?.[1] ? 'BONUS  ' : ''}TOL ${tf(st.tos?.[1] ?? 0)}`, w * 0.885, h * 0.968, h * 0.03, w * 0.2, { color: '#fff', weight: '700', font: 'Arial, sans-serif' });
  fitText(g, st.clock, w * 0.5, h * 0.89, h * 0.08, w * 0.2, { color: '#fff' });
  fitText(g, `${st.period || '2ND'}${st.shot !== '' && st.shot !== undefined ? '  ·  SHOT ' + st.shot : ''}`, w * 0.5, h * 0.962, h * 0.042, w * 0.24, { color: RUSH, weight: '700', font: 'Arial, sans-serif' });
  if (st.arrow !== undefined) { g.fillStyle = '#fff'; const ax = st.arrow === 0 ? w * 0.385 : w * 0.615, d = st.arrow === 0 ? -1 : 1; g.beginPath(); g.moveTo(ax + d * 10, h * 0.92); g.lineTo(ax - d * 6, h * 0.9); g.lineTo(ax - d * 6, h * 0.94); g.fill(); }
  if (st.flash > 0 && (mode === 'live')) {
    g.fillStyle = `rgba(0,0,0,${Math.min(0.85, st.flash)})`; g.fillRect(0, 0, w, top);
    fitText(g, st.msg || 'BOILER UP!', w / 2, top * 0.48, top * 0.3, w * 0.9, { color: GOLD, stroke: '#000', strokeW: 10, italic: true });
  }
  g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ------------------------------------------------------------------------------------------------- concourse exhibits
// Museum-style wall panels. Headlines only (no invented plaques or captions): the artwork is silhouettes,
// jerseys, trophies and stripes in black and gold.
function figure(g, x, y, hgt, col, dunk) { // basketball player silhouette: jump shot, or driving dunk
  g.save(); g.translate(x, y); const s = hgt / 620; g.scale(s, s); g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
  const limb = (pts, w0) => { for (let i = 1; i < pts.length; i++) { g.lineWidth = w0 * (1 - (i - 1) * 0.28); g.beginPath(); g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); g.stroke(); } };
  const shoe = (px, py, a) => { g.beginPath(); g.ellipse(px, py, 30, 14, a, 0, TAU); g.fill(); };
  if (dunk) {
    limb([[-20, -250], [-105, -175], [-150, -75]], 52); shoe(-156, -62, 0.9);
    limb([[22, -250], [75, -135], [58, -28]], 52); shoe(68, -20, 0.2);
  } else {
    limb([[-18, -250], [-52, -135], [-46, -20]], 52); shoe(-34, -14, 0);
    limb([[24, -250], [50, -140], [92, -40]], 52); shoe(108, -34, 0.35);
  }
  g.beginPath(); g.moveTo(-52, -428); g.quadraticCurveTo(0, -446, 56, -428); g.lineTo(32, -330); g.lineTo(36, -278); g.lineTo(-32, -278); g.lineTo(-30, -330); g.closePath(); g.fill(); // jersey
  g.beginPath(); g.moveTo(-38, -282); g.lineTo(40, -282); g.lineTo(56, -212); g.lineTo(10, -200); g.lineTo(0, -232); g.lineTo(-10, -200); g.lineTo(-54, -212); g.closePath(); g.fill(); // shorts
  g.beginPath(); g.ellipse(8, -478, 30, 36, 0.1, 0, TAU); g.fill();
  if (dunk) { limb([[44, -418], [104, -488], [128, -566]], 34); limb([[-42, -418], [-112, -392], [-158, -448]], 34); }
  else { limb([[46, -418], [96, -470], [70, -548]], 34); limb([[-42, -418], [-22, -490], [34, -548]], 34); }
  const bx = dunk ? 136 : 62, by = dunk ? -598 : -584;
  g.fillStyle = '#c8641c'; g.beginPath(); g.arc(bx, by, 32, 0, TAU); g.fill(); g.strokeStyle = '#4a2408'; g.lineWidth = 3; g.beginPath(); g.moveTo(bx - 32, by); g.lineTo(bx + 32, by); g.moveTo(bx, by - 32); g.lineTo(bx, by + 32); g.stroke();
  g.restore();
}
function jersey(g, x, y, s, col, ink, num) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.fillStyle = col; g.beginPath();
  g.moveTo(-34, -48); g.lineTo(-16, -55); g.quadraticCurveTo(0, -38, 16, -55); g.lineTo(34, -48); g.quadraticCurveTo(26, -20, 40, -6); g.lineTo(38, 55); g.lineTo(-38, 55); g.lineTo(-40, -6); g.quadraticCurveTo(-26, -20, -34, -48); g.fill();
  g.strokeStyle = ink; g.lineWidth = 3; g.stroke();
  fitText(g, num, 0, 8, 40, 56, { color: ink });
  g.restore();
}
/** 512 x 256 headline strip for above a display case or along a wall. */
export function headlineCell(text, sub) {
  return (g, w, h) => {
    g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, w, h);
    g.fillStyle = GOLD; g.fillRect(0, 0, w, h * 0.07); g.fillRect(0, h * 0.93, w, h * 0.07);
    motionP(g, h * 0.62, h * 0.5, h * 0.5);
    fitText(g, text, w * 0.58, sub ? h * 0.4 : h * 0.52, h * 0.3, w * 0.68, { color: GOLD, spacing: 2 });
    if (sub) fitText(g, sub, w * 0.58, h * 0.7, h * 0.18, w * 0.68, { color: '#f4f1e8', weight: '700', font: 'Arial, sans-serif', spacing: 2 });
  };
}
/** Tall exhibit panel (cell aspect ~ 1:1.5). kind: 'player' | 'dunk' | 'jerseys' | 'stripes' */
export function panelCell(words, kind, gold) {
  return (g, w, h) => {
    const bg = gold ? GOLD : '#101010', fg = gold ? '#111' : GOLD;
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.save(); g.globalAlpha = gold ? 0.16 : 0.12; g.fillStyle = gold ? '#111' : GOLD;
    for (let i = -8; i < 14; i++) { g.beginPath(); g.moveTo(i * w * 0.14, h); g.lineTo(i * w * 0.14 + w * 0.06, h); g.lineTo(i * w * 0.14 + w * 0.6, h * 0.4); g.lineTo(i * w * 0.14 + w * 0.54, h * 0.4); g.fill(); }
    g.restore();
    words.forEach((t, i) => fitText(g, t, w / 2, h * (0.1 + i * 0.12), h * 0.11, w * 0.88, { color: fg, spacing: 2 }));
    if (kind === 'player' || kind === 'dunk') figure(g, w / 2, h * 0.93, h * 0.62, gold ? '#111' : '#cfb991', kind === 'dunk');
    else if (kind === 'jerseys') for (let i = 0; i < 4; i++) jersey(g, w * (0.28 + (i % 2) * 0.44), h * (0.5 + Math.floor(i / 2) * 0.27), h * 0.22, ['#111', '#f2f2f0', '#cfb991', '#111'][i], i % 3 === 0 ? GOLD : '#111', 'P');
    else motionP(g, w / 2, h * 0.64, h * 0.4, { fill: gold ? '#111' : GOLD, outline: gold ? GOLD : BLK });
    g.strokeStyle = fg; g.lineWidth = w * 0.025; g.strokeRect(w * 0.025, w * 0.025, w - w * 0.05, h - w * 0.05);
  };
}
/** Wide backing board of a display case: framed jerseys and team photos. */
export function caseBackCell(seed) {
  return (g, w, h) => {
    const r = rnd(seed);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f2e8d0'); gr.addColorStop(0.25, '#b9a883'); gr.addColorStop(1, '#6d5f43');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const slot = (x) => { g.fillStyle = '#17130d'; g.fillRect(x - w * 0.085, h * 0.08, w * 0.17, h * 0.56); g.strokeStyle = '#c9a565'; g.lineWidth = 4; g.strokeRect(x - w * 0.085, h * 0.08, w * 0.17, h * 0.56); };
    for (let i = 0; i < 5; i++) {
      const x = w * (0.1 + i * 0.2); slot(x);
      if (i % 2 === 0) jersey(g, x, h * 0.36, h * 0.42, r() < 0.5 ? '#f2f2f0' : GOLD, '#111', 'P');
      else { // team photo: rows of small figures
        g.fillStyle = '#8b7756'; g.fillRect(x - w * 0.07, h * 0.14, w * 0.14, h * 0.44);
        for (let row = 0; row < 3; row++) for (let k = 0; k < 5; k++) { g.fillStyle = '#2b2118'; const fx = x - w * 0.056 + k * w * 0.028, fy = h * (0.22 + row * 0.12); g.beginPath(); g.arc(fx, fy, h * 0.022, 0, TAU); g.fill(); g.fillRect(fx - h * 0.028, fy + h * 0.02, h * 0.056, h * 0.07); }
      }
    }
  };
}
