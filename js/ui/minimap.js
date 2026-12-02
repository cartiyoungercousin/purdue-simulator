// Circular rotating minimap + full-screen blueprint site plan.
import { h, clamp } from './dom.js';
import { drawCampus, drawTrainGlyph, MAP_COLORS } from './campusMap.js';
import { CLOSE_ICON } from './icons.js';

const RANGE_M = 150; // meters from centre to ring

function ringSVG() {
  let ticks = '';
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const major = i % 18 === 0, mid = i % 6 === 0;
    const r1 = major ? 44.2 : mid ? 45.6 : 46.6, r2 = 48;
    const sx = Math.sin(a), cy = -Math.cos(a);
    ticks += `<line x1="${(50 + r1 * sx).toFixed(2)}" y1="${(50 + r1 * cy).toFixed(2)}" x2="${(50 + r2 * sx).toFixed(2)}" y2="${(50 + r2 * cy).toFixed(2)}" class="${major ? 'maj' : mid ? 'mid' : ''}"/>`;
  }
  return `<svg class="pu-mm-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49.3" class="o"/><circle cx="50" cy="50" r="48" class="i"/>${ticks}</svg>`;
}

export class Minimap {
  constructor() {
    this.canvas = h('canvas', { class: 'pu-mm-canvas' });
    this.ctx = this.canvas.getContext('2d');
    this.ring = h('div', { class: 'pu-mm-ringwrap', html: ringSVG() });
    this.nWrap = h('div', { class: 'pu-mm-nwrap' }, h('span', { class: 'pu-mm-n', text: 'N' }));
    this.nLabel = this.nWrap.firstChild;
    this.el = h('div', { class: 'pu-minimap', 'aria-label': 'Minimap' },
      this.canvas, this.ring, this.nWrap,
      h('div', { class: 'pu-mm-scale' }, h('i'), h('span', { text: '100 m' })));
    this.model = null; this.pre = null;
    this.last = { x: NaN, z: NaN, hd: NaN };
    this.dirty = true;
    this.size = 0;
    this.lastRot = NaN;
  }
  setMap(model, pre) { this.model = model; this.pre = pre; this.dirty = true; }
  resize() {
    const r = this.el.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.max(64, Math.round(r.width * dpr));
    if (px !== this.size) { this.size = px; this.canvas.width = this.canvas.height = px; this.dirty = true; }
    // scale bar: 100 m in css px
    const bar = this.el.querySelector('.pu-mm-scale i');
    if (bar && r.width) bar.style.width = `${(r.width / 2 / RANGE_M) * 50}px`;
    const lab = this.el.querySelector('.pu-mm-scale span');
    if (lab) lab.textContent = '50 m';
  }
  draw(x, z, heading, collectibles) {
    if (!this.size) this.resize();
    const L = this.last;
    if (!this.dirty && Math.abs(L.x - x) < 0.02 && Math.abs(L.z - z) < 0.02 && Math.abs(L.hd - heading) < 0.0008) return;
    L.x = x; L.z = z; L.hd = heading; this.dirty = false;
    // rotate ring + N marker (CSS transform only)
    if (Math.abs(this.lastRot - heading) > 0.0008 || Number.isNaN(this.lastRot)) {
      this.lastRot = heading;
      const deg = (heading * 180) / Math.PI;
      this.ring.style.transform = `rotate(${deg.toFixed(2)}deg)`;
      this.nWrap.style.transform = `rotate(${deg.toFixed(2)}deg)`;
      this.nLabel.style.transform = `translate(-50%,-50%) rotate(${(-deg).toFixed(2)}deg)`;
    }
    const c = this.ctx, W = this.size, r = W / 2;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, W);
    c.save();
    c.beginPath(); c.arc(r, r, r, 0, Math.PI * 2); c.clip();
    c.fillStyle = MAP_COLORS.bg; c.fillRect(0, 0, W, W);
    const ppm = r / RANGE_M; // device px per meter
    c.translate(r, r);
    c.rotate(heading);
    const pre = this.pre;
    if (pre) {
      const k = ppm / pre.s;
      c.save();
      c.scale(k, k);
      const ox = (x - pre.minx) * pre.s, oz = (z - pre.minz) * pre.s;
      const R = RANGE_M * pre.s * 1.02;
      const sx0 = Math.max(0, ox - R), sz0 = Math.max(0, oz - R);
      const sx1 = Math.min(pre.canvas.width, ox + R), sz1 = Math.min(pre.canvas.height, oz + R);
      if (sx1 > sx0 && sz1 > sz0) c.drawImage(pre.canvas, sx0, sz0, sx1 - sx0, sz1 - sz0, sx0 - ox, sz0 - oz, sx1 - sx0, sz1 - sz0);
      c.restore();
    }
    // blueprint grid every 50 m (world-aligned)
    c.strokeStyle = 'rgba(207,185,145,0.07)';
    c.lineWidth = 1;
    c.beginPath();
    const g = 50, ext = RANGE_M * 1.5;
    for (let gx = Math.ceil((x - ext) / g) * g; gx <= x + ext; gx += g) { c.moveTo((gx - x) * ppm, -ext * ppm); c.lineTo((gx - x) * ppm, ext * ppm); }
    for (let gz = Math.ceil((z - ext) / g) * g; gz <= z + ext; gz += g) { c.moveTo(-ext * ppm, (gz - z) * ppm); c.lineTo(ext * ppm, (gz - z) * ppm); }
    c.stroke();
    c.restore();
    // collectibles (found only), kept upright
    if (collectibles && collectibles.length) {
      const cs = Math.cos(heading), sn = Math.sin(heading);
      const sz = Math.max(12, W * 0.085);
      for (const it of collectibles) {
        if (!it.found) continue;
        const dx = (it.x - x) * ppm, dz = (it.z - z) * ppm;
        const px = dx * cs - dz * sn, pz = dx * sn + dz * cs;
        if (px * px + pz * pz > (r - sz * 0.5) ** 2) continue;
        drawTrainGlyph(c, r + px, r + pz, sz);
      }
    }
    // view cone + player arrow (always pointing up)
    const u = W / 100;
    const grad = c.createRadialGradient(r, r, 0, r, r, r * 0.55);
    grad.addColorStop(0, 'rgba(218,170,0,0.28)'); grad.addColorStop(1, 'rgba(218,170,0,0)');
    c.fillStyle = grad;
    c.beginPath(); c.moveTo(r, r); c.arc(r, r, r * 0.55, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(r, r - 5.2 * u); c.lineTo(r + 3.6 * u, r + 3.8 * u); c.lineTo(r, r + 2 * u); c.lineTo(r - 3.6 * u, r + 3.8 * u); c.closePath();
    c.fillStyle = '#daaa00'; c.strokeStyle = '#0b0b0c'; c.lineWidth = Math.max(1.5, 0.9 * u); c.lineJoin = 'round';
    c.stroke(); c.fill();
    // inner vignette
    const vg = c.createRadialGradient(r, r, r * 0.72, r, r, r);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = vg; c.beginPath(); c.arc(r, r, r, 0, Math.PI * 2); c.fill();
  }
}

// ---------------------------------------------------------------------------------------------
export class FullMap {
  constructor({ onClose }) {
    this.onClose = onClose;
    this.canvas = h('canvas', { class: 'pu-map-canvas' });
    this.ctx = this.canvas.getContext('2d');
    this.scaleBar = h('div', { class: 'pu-map-scale' }, h('div', { class: 'pu-map-scale-bar' }, h('i'), h('i'), h('i'), h('i')), h('div', { class: 'pu-map-scale-txt' }, h('span', { text: '0' }), h('span', { class: 'end', text: '200 m' })));
    this.coordTxt = h('span', { class: 'pu-map-coord', text: '' });
    const btn = (label, title, fn) => h('button', { class: 'pu-map-btn', type: 'button', title, 'aria-label': title, onclick: fn, html: label });
    this.el = h('div', { class: 'pu-map', role: 'dialog', 'aria-label': 'Campus map', 'aria-hidden': 'true' },
      this.canvas,
      h('div', { class: 'pu-map-frame', 'aria-hidden': 'true' }),
      h('header', { class: 'pu-map-head' },
        h('div', { class: 'pu-bubble' }, h('span', { text: '0' }), h('span', { text: 'A-001' })),
        h('div', null, h('div', { class: 'pu-map-title', text: 'Site Plan' }), h('div', { class: 'pu-map-sub', text: 'PURDUE UNIVERSITY · WEST LAFAYETTE CAMPUS · DATUM: BELL TOWER (0,0)' })),
        h('button', { class: 'pu-map-close', type: 'button', 'aria-label': 'Close map', onclick: () => this.onClose?.(), html: `${CLOSE_ICON}<span>M · ESC</span>` })),
      h('div', { class: 'pu-map-legend' },
        ...[['lm', 'Landmark'], ['bldg', 'Building'], ['grass', 'Lawn / park'], ['water', 'Water'], ['parking', 'Parking'], ['road', 'Road'], ['foot', 'Footpath']]
          .map(([k, t]) => h('div', null, h('i', { style: { background: MAP_COLORS[k] === MAP_COLORS.bldg ? MAP_COLORS.bldgUniv : MAP_COLORS[k] }, class: `k-${k}` }), t)),
        h('div', null, h('i', { class: 'k-you' }), 'You'),
        h('div', null, h('i', { class: 'k-train' }), 'Train found')),
      h('div', { class: 'pu-map-tools' },
        btn('+', 'Zoom in', () => this.zoomBy(1.4)),
        btn('&minus;', 'Zoom out', () => this.zoomBy(1 / 1.4)),
        btn('<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="10" cy="10" r="3"/><circle cx="10" cy="10" r="7"/><path d="M10 0v4M10 16v4M0 10h4M16 10h4"/></svg>', 'Centre on me', () => this.center())),
      h('div', { class: 'pu-map-foot' }, this.scaleBar, h('div', { class: 'pu-map-hint' }, 'SCROLL ZOOM · DRAG PAN · ', this.coordTxt)),
    );
    this.model = null; this.pre = null;
    this.open = false;
    this.view = { cx: 0, cz: 0, scale: 1.2 };
    this.player = { x: 0, z: 0, heading: 0 };
    this.collectibles = [];
    this.raf = 0;
    this.W = 0; this.H = 0; this.dpr = 1;
    this._bind();
  }
  setMap(model, pre) { this.model = model; this.pre = pre; }
  setPlayer(x, z, heading) { this.player.x = x; this.player.z = z; this.player.heading = heading; }

  _bind() {
    const cv = this.canvas;
    let drag = null;
    cv.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, cx: this.view.cx, cz: this.view.cz };
      cv.setPointerCapture?.(e.pointerId);
      cv.classList.add('is-drag');
    });
    cv.addEventListener('pointermove', (e) => {
      this._hover(e);
      if (!drag) return;
      this.view.cx = drag.cx - (e.clientX - drag.x) / this.view.scale;
      this.view.cz = drag.cz - (e.clientY - drag.y) / this.view.scale;
      this._clampView();
    });
    const end = () => { drag = null; cv.classList.remove('is-drag'); };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const f = Math.exp(-clamp(e.deltaY, -300, 300) * (e.deltaMode === 1 ? 0.05 : 0.0016));
      this.zoomBy(f, e.clientX, e.clientY);
    }, { passive: false });
    cv.addEventListener('dblclick', (e) => this.zoomBy(1.8, e.clientX, e.clientY));
  }
  _hover(e) {
    const r = this.canvas.getBoundingClientRect();
    const wx = this.view.cx + (e.clientX - r.left - this.W / 2) / this.view.scale;
    const wz = this.view.cz + (e.clientY - r.top - this.H / 2) / this.view.scale;
    this.coordTxt.textContent = `${wx >= 0 ? 'E' : 'W'} ${Math.abs(wx).toFixed(0)} m · ${wz >= 0 ? 'S' : 'N'} ${Math.abs(wz).toFixed(0)} m`;
  }
  _minScale() {
    if (!this.model) return 0.15;
    const m = this.model;
    return Math.max(0.12, Math.min(this.W / (m.maxx - m.minx), this.H / (m.maxz - m.minz)) * 0.9);
  }
  _clampView() {
    const m = this.model;
    this.view.scale = clamp(this.view.scale, this._minScale(), 9);
    if (!m) return;
    this.view.cx = clamp(this.view.cx, m.minx, m.maxx);
    this.view.cz = clamp(this.view.cz, m.minz, m.maxz);
  }
  zoomBy(f, clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const mx = clientX == null ? this.W / 2 : clientX - r.left, my = clientY == null ? this.H / 2 : clientY - r.top;
    const v = this.view;
    const wx = v.cx + (mx - this.W / 2) / v.scale, wz = v.cz + (my - this.H / 2) / v.scale;
    v.scale = clamp(v.scale * f, this._minScale(), 9);
    v.cx = wx - (mx - this.W / 2) / v.scale;
    v.cz = wz - (my - this.H / 2) / v.scale;
    this._clampView();
  }
  center() { this.view.cx = this.player.x; this.view.cz = this.player.z; this._clampView(); }

  show() {
    if (this.open) return;
    this.open = true;
    this.el.classList.add('is-open');
    this.el.setAttribute('aria-hidden', 'false');
    this.resize();
    this.center();
    const loop = (t) => { if (!this.open) return; this.render(t); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  hide() {
    if (!this.open) return;
    this.open = false;
    cancelAnimationFrame(this.raf);
    this.el.classList.remove('is-open');
    this.el.setAttribute('aria-hidden', 'true');
  }
  resize() {
    const r = this.el.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = r.width || window.innerWidth; this.H = r.height || window.innerHeight;
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
  }

  render(t = 0) {
    const c = this.ctx, dpr = this.dpr, W = this.W, H = this.H, v = this.view;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#0e0e0d';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.model) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = 'rgba(207,185,145,.7)'; c.font = '12px "JetBrains Mono", monospace'; c.textAlign = 'center';
      c.fillText('SURVEYING CAMPUS…', W / 2, H / 2);
      return;
    }
    const k = v.scale * dpr; // device px per meter
    const ox = W * dpr / 2 - v.cx * k, oz = H * dpr / 2 - v.cz * k;
    const view = [v.cx - W / 2 / v.scale, v.cz - H / 2 / v.scale, v.cx + W / 2 / v.scale, v.cz + H / 2 / v.scale];
    const pre = this.pre;
    if (pre && k <= pre.s * 1.35) {
      const q = k / pre.s;
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.setTransform(q, 0, 0, q, ox + pre.minx * k, oz + pre.minz * k);
      c.drawImage(pre.canvas, 0, 0);
    } else {
      c.setTransform(k, 0, 0, k, ox, oz);
      c.fillStyle = MAP_COLORS.bg;
      c.fillRect(view[0], view[1], view[2] - view[0], view[3] - view[1]);
      drawCampus(c, this.model, view, k);
    }
    // grid
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const steps = [25, 50, 100, 250, 500, 1000];
    const step = steps.find((st) => st * v.scale >= 90) || 1000;
    c.lineWidth = 1;
    c.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
    c.textBaseline = 'top';
    const sx = (wx) => (wx - v.cx) * v.scale + W / 2, sz = (wz) => (wz - v.cz) * v.scale + H / 2;
    c.beginPath();
    for (let gx = Math.ceil(view[0] / step) * step; gx <= view[2]; gx += step) { const X = Math.round(sx(gx)) + 0.5; c.moveTo(X, 0); c.lineTo(X, H); }
    for (let gz = Math.ceil(view[1] / step) * step; gz <= view[3]; gz += step) { const Y = Math.round(sz(gz)) + 0.5; c.moveTo(0, Y); c.lineTo(W, Y); }
    c.strokeStyle = 'rgba(207,185,145,0.075)';
    c.stroke();
    c.fillStyle = 'rgba(207,185,145,0.5)';
    c.textAlign = 'left';
    for (let gx = Math.ceil(view[0] / step) * step; gx <= view[2]; gx += step) c.fillText(gx === 0 ? '0' : `${gx > 0 ? 'E' : 'W'}${Math.abs(gx)}`, Math.round(sx(gx)) + 4, 74);
    for (let gz = Math.ceil(view[1] / step) * step; gz <= view[3]; gz += step) if (sz(gz) > 90) c.fillText(gz === 0 ? '0' : `${gz > 0 ? 'S' : 'N'}${Math.abs(gz)}`, 34, Math.round(sz(gz)) + 4);

    // labels
    this._labels(c, sx, sz, W, H);

    // collectibles
    for (const it of this.collectibles) {
      if (!it.found) continue;
      const X = sx(it.x), Y = sz(it.z);
      if (X < -20 || Y < -20 || X > W + 20 || Y > H + 20) continue;
      drawTrainGlyph(c, X, Y, 20);
    }
    // player
    const P = this.player, X = sx(P.x), Y = sz(P.z);
    const pulse = (t / 1400) % 1;
    c.strokeStyle = `rgba(218,170,0,${0.6 * (1 - pulse)})`;
    c.lineWidth = 1.5;
    c.beginPath(); c.arc(X, Y, 8 + pulse * 22, 0, Math.PI * 2); c.stroke();
    c.save();
    c.translate(X, Y); c.rotate(-P.heading);
    c.beginPath(); c.moveTo(0, -12); c.lineTo(8, 9); c.lineTo(0, 4.5); c.lineTo(-8, 9); c.closePath();
    c.fillStyle = '#daaa00'; c.strokeStyle = '#0b0b0c'; c.lineWidth = 2.2; c.lineJoin = 'round';
    c.stroke(); c.fill();
    c.restore();
    c.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
    c.textAlign = 'left'; c.textBaseline = 'middle';
    this._halo(c, 'YOU', X + 16, Y - 10, '#daaa00');

    // scale bar (DOM, only when changed)
    if (this._lastScale !== v.scale) {
      this._lastScale = v.scale;
      const nice = [10, 20, 50, 100, 200, 250, 500, 1000];
      const len = nice.find((n) => n * v.scale >= 110) || 1000;
      this.scaleBar.querySelector('.pu-map-scale-bar').style.width = `${len * v.scale}px`;
      this.scaleBar.querySelector('.end').textContent = `${len} m`;
    }
  }
  _halo(c, txt, x, y, fill) {
    c.lineWidth = 3.5; c.strokeStyle = 'rgba(12,12,11,0.9)'; c.lineJoin = 'round';
    c.strokeText(txt, x, y);
    c.fillStyle = fill; c.fillText(txt, x, y);
  }
  _labels(c, sx, sz, W, H) {
    const v = this.view;
    const placed = [];
    const hit = (r) => placed.some((p) => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1]);
    let n = 0;
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    for (const l of this.model.labels) {
      if (n > 160) break;
      const X = sx(l.x), Y = sz(l.z);
      if (Y < 60 || Y > H - 40 || X < -300 || X > W + 300) continue;
      const pxArea = l.area * v.scale * v.scale;
      if (!l.lm && !l.poi && pxArea < 380) continue;
      let txt, font, color;
      if (l.lm) {
        txt = l.name; font = `700 ${Math.round(clamp(13 + v.scale * 2, 14, 20))}px "Barlow Condensed", "Arial Narrow", sans-serif`; color = '#e9d7ad';
      } else {
        const short = v.scale < 0.75 && l.code;
        if (v.scale < 0.45 && !l.code && !l.poi) continue;
        txt = (short ? l.code : l.name).toUpperCase();
        font = `500 ${v.scale > 2.5 ? 11 : 10}px "JetBrains Mono", ui-monospace, monospace`;
        color = l.poi ? 'rgba(170,200,150,0.85)' : 'rgba(236,228,212,0.82)';
      }
      c.font = font;
      const w = c.measureText(txt).width;
      const r = [X - w / 2 - 4, Y - 8, X + w / 2 + 4, Y + 8];
      if (r[0] < 24 || r[2] > W - 24 || hit(r)) continue;
      placed.push(r);
      this._halo(c, txt, X, Y, color);
      n++;
    }
  }
}
