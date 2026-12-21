// WALC interior: canvas textures + material registry (see walc.js).
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const PLATES = [
  ['1018', 'CLASSROOM'], ['1087', 'CLASSROOM'], ['1121', 'CLASSROOM'], ['1132', 'CLASSROOM'],
  ['2124', 'CLASSROOM'], ['2051', 'CLASSROOM'], ['2121', 'CLASSROOM'], ['2127', 'CLASSROOM'],
  ['2088', 'CLASSROOM'], ['2087', 'CLASSROOM'], ['3060', 'GROUP STUDY'], ['3068', 'GROUP STUDY'],
  ['3076', 'GROUP STUDY'], ['3132', 'CLASSROOM'], ['3138', 'CLASSROOM'], ['3148', 'CLASSROOM'],
  ['3154', 'CLASSROOM'], ['2095', 'GROUP STUDY'], ['2097', 'GROUP STUDY'], ['2133', 'GROUP STUDY'],
  ['2135', 'GROUP STUDY'], ['STAIR 1', 'EXIT'], ['STAIR 3', 'EXIT'], ['WOMEN', 'RESTROOM'],
  ['MEN', 'RESTROOM'], ['ALL GENDER', 'RESTROOM'], ['ELEVATOR', ''], ['1055', 'HILER THEATER'],
  ['3054', 'CLASSROOM'], ['3087', 'CLASSROOM'], ['OFFICES', 'LIBRARY FACULTY'], ['QUIET', 'STUDY ZONE'],
];

export const BANNERS = [
  ['THOMAS S. AND HARVEY D. WILMETH ACTIVE LEARNING CENTER', 'dark'],
  ['LIBRARY OF ENGINEERING AND SCIENCE', 'dark'],
  ['CENTENNIAL STATION', 'cafe'],
  ['HILER THEATER', 'dark'],
  ['MULLINS READING ROOM  ·  QUIET STUDY', 'wood'],
  ['LIBRARY SERVICE DESK  ·  ASK US', 'gold'],
  ['INFORMATION', 'gold'],
  ['HEATING AND POWER PLANT NORTH  ·  1924', 'sepia'],
];

function font(px, w = 700) { return `${w} ${px}px "Helvetica Neue", Arial, sans-serif`; }

export function walcMaterials(K) {
  const M = (n, p) => K.mat(n, p);
  const R = rng(4242);

  // ---- floors ----
  const planks = K.tex('floorW', 512, 512, (g, w, h) => {
    const r = rng(61); g.fillStyle = '#5e5146'; g.fillRect(0, 0, w, h);
    const ph = 512 / 16, pw = 256;
    for (let row = 0; row < 16; row++) {
      const off = (row * 97) % pw, v = [];
      for (let c = 0; c < 2; c++) v.push([r(), r()]);
      for (let c = -1; c < 3; c++) {
        const x = c * pw + off, [a, b] = v[(c + 2) % 2];
        g.fillStyle = `hsl(${24 + a * 10},${24 + b * 12}%,${38 + a * 17}%)`; g.fillRect(x + 1, row * ph + 1, pw - 2, ph - 2);
        for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '60,40,25' : '235,210,180'},${0.08 + r() * 0.12})`; g.fillRect(x + 2 + r() * (pw - 60), row * ph + 2 + r() * (ph - 5), 20 + r() * 40, 1.2); }
      }
    }
  });
  M('floorC', { map: planks, roughness: 0.34, metalness: 0.02 });
  const concrete = K.tex('floorC', 512, 512, (g, w, h) => {
    g.fillStyle = '#c3c0ba'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x = R() * w, y = R() * h, r = 40 + R() * 120, gr = g.createRadialGradient(x, y, 0, x, y, r);
      const d = R() < 0.5; gr.addColorStop(0, d ? 'rgba(120,115,108,0.10)' : 'rgba(235,232,226,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,88,84' : '240,238,232'},${0.1 + R() * 0.2})`; g.fillRect(R() * w, R() * h, 1.5, 1.5); }
    g.fillStyle = 'rgba(80,78,74,0.55)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
    g.fillStyle = 'rgba(70,68,64,0.4)'; for (let x = 64; x < w; x += 128) for (let y = 64; y < h; y += 128) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  });

  const carpetTex = (name, base, line, accents, seed) => K.tex(name, 512, 512, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const c = 128;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const acc = r() < 0.16 ? accents[Math.floor(r() * accents.length)] : null;
      if (acc) { g.fillStyle = acc; g.fillRect(i * c, j * c, c, c); }
      g.strokeStyle = line; g.lineWidth = 1.5;
      for (let k = 3; k < c; k += 6) {
        g.globalAlpha = 0.25 + r() * 0.3; g.beginPath();
        if ((i + j) % 2) { g.moveTo(i * c, j * c + k); g.lineTo(i * c + c, j * c + k + (r() - 0.5) * 3); }
        else { g.moveTo(i * c + k, j * c); g.lineTo(i * c + k + (r() - 0.5) * 3, j * c + c); }
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.07})`; g.fillRect(r() * w, r() * h, 1, 1); }
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let i = 0; i <= 4; i++) { g.fillRect(i * c - 1, 0, 2, h); g.fillRect(0, i * c - 1, w, 2); }
  });
  const off = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };
  const striped = (name, base, cols, seed, step = 7) => K.tex(name, 512, 512, (g, w, h) => {
    const r = rng(seed); g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += step) for (let y = -((x * 37) % 90); y < h;) { const l = 30 + r() * 110; g.fillStyle = cols[Math.floor(r() * cols.length)]; g.globalAlpha = 0.3 + r() * 0.6; g.fillRect(x, y, 2 + r() * (step - 3), l); y += l + r() * 26; }
    g.globalAlpha = 1;
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},0.07)`; g.fillRect(r() * w, r() * h, 2, 2); }
  });
  M('carpet', { map: striped('carpetS', '#8b877e', ['#b3ada0', '#6f6c66', '#9d957f', '#c6c0b2', '#5f625f'], 11), roughness: 0.97, ...off });
  M('carpetCls', { map: carpetTex('carpetCls', '#55514d', '#46433f', ['#605b55', '#4c4a48'], 23), roughness: 0.97, ...off });
  M('carpetRR', { map: striped('carpetG', '#4f5650', ['#6f786b', '#3a403c', '#7d7a66', '#59655f'], 37, 6), roughness: 0.97, ...off });
  M('rug', { map: striped('rug', '#7d8386', ['#2f8f9a', '#c9b648', '#d5d6d2', '#4c5458', '#5fa3b4'], 41, 22), roughness: 0.97, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  M('paver', { map: K.tex('paver', 256, 256, (g, w, h) => {
    g.fillStyle = '#a8a39b'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) { g.fillStyle = `hsl(30,6%,${55 + R() * 10}%)`; g.fillRect(x * 128 + 2, y * 64 + 2, 124, 60); }
  }), roughness: 0.9 });

  // ---- walls ----
  const brick = K.tex('brick', 512, 512, (g, w, h) => {
    g.fillStyle = '#9b9285'; g.fillRect(0, 0, w, h);
    const bw = w / 6, bh = h / 16;
    for (let r = 0; r < 16; r++) for (let c = -1; c < 7; c++) {
      const x = c * bw + (r % 2 ? bw / 2 : 0);
      const l = 30 + R() * 12, s = 45 + R() * 15;
      g.fillStyle = `hsl(${8 + R() * 10},${s}%,${l}%)`; g.fillRect(x + 3, r * bh + 3, bw - 6, bh - 6);
      g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(x + 3, r * bh + bh - 7, bw - 6, 4);
      for (let k = 0; k < 20; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,220,200'},0.08)`; g.fillRect(x + 3 + R() * (bw - 8), r * bh + 3 + R() * (bh - 8), 3, 2); }
    }
  });
  M('brick', { map: brick, roughness: 0.9 });
  M('paint', { color: 0xeeece7, roughness: 0.9 });
  M('cream', { color: 0xd9ceb6, roughness: 0.85 });
  M('orange', { color: 0xd9822b, roughness: 0.8 });
  M('green', { color: 0x8aad3c, roughness: 0.8 });
  // blackened-steel wall panels with seams and bolt heads
  M('blackSteel', { map: K.tex('blackSteel', 512, 512, (g, w, h) => {
    const r = rng(8); g.fillStyle = '#34373b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.035})`; g.beginPath(); g.ellipse(r() * w, r() * h, 10 + r() * 60, 8 + r() * 30, r() * 3, 0, 7); g.fill(); }
    for (let c = 0; c < 2; c++) for (let j = 0; j < 2; j++) {
      const x = c * 256, y = j * 256; g.fillStyle = '#17181a'; g.fillRect(x, y, 256, 4); g.fillRect(x, y, 4, 256); g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(x + 4, y + 4, 252, 2);
      for (const [bx, by] of [[18, 18], [240, 18], [18, 240], [240, 240]]) { g.fillStyle = '#62676d'; g.beginPath(); g.arc(x + bx, y + by, 6, 0, 7); g.fill(); g.fillStyle = '#222427'; g.beginPath(); g.arc(x + bx, y + by, 2.4, 0, 7); g.fill(); }
    }
  }), roughness: 0.55, metalness: 0.35 });
  // reclaimed perforated walkway grating
  M('grate', { map: K.tex('grate', 256, 256, (g, w, h) => {
    g.fillStyle = '#4a4742'; g.fillRect(0, 0, w, h); g.fillStyle = '#131314';
    for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(i * 21.3 + (j % 2 ? 16 : 6), j * 21.3 + 10, 7.5, 0, 7); g.fill(); }
  }), roughness: 0.5, metalness: 0.55 });
  M('steelTruss', { color: 0x3d434b, roughness: 0.5, metalness: 0.45 });
  M('turbine', { color: 0x8fa6b4, roughness: 0.45, metalness: 0.45 });
  M('brass', { color: 0xb8923e, roughness: 0.3, metalness: 0.85 });
  M('stainDoor', { color: 0xc6cacd, roughness: 0.34, metalness: 0.3 });
  // glass guard panels with the vertical frit stripes
  M('frit', { map: K.tex('frit', 256, 256, (g, w, h) => {
    const r = rng(12); g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(214,232,236,0.1)'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) for (let y = -r() * 60; y < h; y += 80 + r() * 80) { g.fillStyle = 'rgba(205,232,228,0.36)'; g.fillRect(x + 4, y, 4, 40 + r() * 60); }
  }), transparent: true, roughness: 0.15, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
  M('paintWarm', { color: 0xe4ddd0, roughness: 0.9 });
  M('teal', { color: 0x3692ae, roughness: 0.85 });
  M('gold', { color: 0xc5a868, roughness: 0.7 });
  M('concrete', { map: concrete, color: 0xd2cec6, roughness: 0.8 });
  M('steel', { color: 0x3a3d42, roughness: 0.5, metalness: 0.35 });
  M('steelLt', { color: 0xa4a9ae, roughness: 0.35, metalness: 0.7 });
  M('glass', { color: 0xd7e8ee, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.25, depthWrite: false, side: THREE.DoubleSide });
  M('frost', { color: 0xeef3f4, transparent: true, opacity: 0.62, roughness: 0.4, depthWrite: false, side: THREE.DoubleSide });

  const grain = (name, base, dark, seed, stripes) => K.tex(name, 512, 512, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = dark; g.globalAlpha = 0.05 + r() * 0.12; g.lineWidth = 0.6 + r() * 2.2;
      const y = r() * h; g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 4 + (r() - 0.5) * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
    if (stripes) { g.fillStyle = 'rgba(0,0,0,0.35)'; for (let x = 0; x < w; x += w / stripes) g.fillRect(x, 0, 5, h); }
  });
  M('oak', { map: grain('oak', '#c8a678', '#7a5a34', 5), roughness: 0.55 });
  M('walnut', { map: grain('walnut', '#6d4a30', '#2c1b10', 9), roughness: 0.6 });
  M('slats', { map: grain('slats', '#9a6b42', '#3d2715', 13, 8), roughness: 0.7, side: THREE.DoubleSide });
  M('cherry', { map: grain('cherry', '#6e3a26', '#2f140b', 25), roughness: 0.5 });
  M('tread', { map: K.tex('treadT', 256, 256, (g, w, h) => {
    const r = rng(17); g.fillStyle = '#aaa59b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = ['#7f7b73', '#d8d4ca', '#55524d', '#c2bcae'][Math.floor(r() * 4)]; g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5); }
  }), roughness: 0.45 });
  M('boothFab', { map: K.tex('boothFab', 256, 256, (g, w, h) => {
    const r = rng(31); g.fillStyle = '#665d55'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { g.fillStyle = ['#453f3a', '#968570', '#74685c', '#bba98a', '#504a45'][Math.floor(r() * 5)]; g.fillRect(0, y, w, 2 + r() * 2); }
    g.strokeStyle = 'rgba(235,228,210,0.45)'; g.lineWidth = 1.4; for (let k = 0; k < 9; k++) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, k * 30 + Math.sin(x * 0.07 + k) * 9); g.stroke(); }
  }), roughness: 1 });
  M('sconce', { map: K.tex('sconce', 128, 256, (g, w, h) => {
    g.fillStyle = '#fff1d2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4a3a26'; g.lineWidth = 7; g.strokeRect(4, 4, w - 8, h - 8);
    g.lineWidth = 3; g.beginPath(); for (let y = 0; y < h; y += 42) { g.moveTo(8, y); g.lineTo(w - 8, y + 42); g.moveTo(w - 8, y); g.lineTo(8, y + 42); } g.moveTo(w / 2, 4); g.lineTo(w / 2, h - 4); g.stroke();
  }), emissive: 0xffdcae, emissiveIntensity: 0.55, roughness: 0.5 });
  M('door', { map: grain('door', '#a27b52', '#5a3d22', 21), roughness: 0.55 });

  M('ceil', { map: K.tex('ceil', 256, 256, (g, w, h) => {
    g.fillStyle = '#f2f1ec'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(120,120,115,${R() * 0.25})`; g.fillRect(R() * w, R() * h, 1.2, 1.2); }
    g.fillStyle = '#c9c9c4'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); g.fillRect(0, h / 2 - 1, w, 3); g.fillRect(w / 2 - 1, 0, 3, h);
  }), roughness: 0.95 });
  M('ceilDark', { color: 0x3b3e43, roughness: 0.9 });

  // ---- light ----
  M('lamp', { color: 0xffffff, emissive: 0xfff4e2, emissiveIntensity: 1.6, roughness: 0.4 });
  M('lampWarm', { color: 0xffe8c0, emissive: 0xffd9a0, emissiveIntensity: 1.8, roughness: 0.4 });
  M('sky', { color: 0xdfefff, emissive: 0xd8ecff, emissiveIntensity: 1.25, roughness: 0.3 });

  // ---- furniture ----
  M('chairBlk', { color: 0x26282c, roughness: 0.7 });
  M('chairGold', { color: 0xc49a3c, roughness: 0.75 });
  M('chairTeal', { color: 0x35757b, roughness: 0.8 });
  M('fabric', { color: 0x777b82, roughness: 0.95 });
  M('fabricGold', { color: 0xb98d3a, roughness: 0.95 });
  M('fabricRed', { color: 0x8e3a33, roughness: 0.95 });
  M('laminate', { color: 0xe9e6df, roughness: 0.5 });
  M('counter', { color: 0x2d2b2a, roughness: 0.35, metalness: 0.1 });
  M('laptop', { color: 0x9da2a8, roughness: 0.35, metalness: 0.6 });
  M('lapScr', { color: 0x000000, emissive: 0x9fc4ff, emissiveIntensity: 0.75, roughness: 0.3 });
  M('screenOff', { color: 0x111214, roughness: 0.3, metalness: 0.2 });
  M('plant', { color: 0x3c6a33, roughness: 0.85, flatShading: true });
  M('pot', { color: 0x2e2f31, roughness: 0.6 });
  M('pastry', { color: 0xc58a4a, roughness: 0.7 });
  M('redAcc', { color: 0x8b2b2b, roughness: 0.6 });
  M('cup', { color: 0xf3f1ec, roughness: 0.5 });

  M('books', { map: K.tex('books', 512, 512, (g, w, h) => {
    g.fillStyle = '#2c2c2e'; g.fillRect(0, 0, w, h);
    const rowH = h / 4;
    const cols = ['#7b2d26', '#26466e', '#2f5a3a', '#b9a37a', '#e3dccb', '#5a3c6e', '#a5642a', '#1f1f22', '#8e8f90', '#c9b16a', '#3b6f8c', '#9c3a3a', '#d9d4c7'];
    for (let r = 0; r < 4; r++) {
      let x = 2; const y0 = r * rowH;
      while (x < w - 4) {
        const bw = 7 + R() * 14, bh = rowH * (0.62 + R() * 0.3);
        if (R() < 0.05) { x += bw; continue; }
        g.fillStyle = cols[Math.floor(R() * cols.length)]; g.fillRect(x, y0 + rowH - 10 - bh, bw - 1, bh);
        g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 1, y0 + rowH - 10 - bh + bh * 0.15, bw - 3, 2); g.fillRect(x + 1, y0 + rowH - 10 - bh * 0.25, bw - 3, 2);
        x += bw;
      }
      g.fillStyle = '#1b1c1e'; g.fillRect(0, y0 + rowH - 10, w, 10);
      g.fillStyle = '#45484d'; g.fillRect(0, y0 + rowH - 10, w, 2);
    }
  }), roughness: 0.85 });

  // ---- sign atlases ----
  const plateUV = {};
  const plates = K.tex('plates', 2048, 1024, (g) => {
    PLATES.forEach(([t, s], i) => {
      const cx = (i % 4) * 512, cy = Math.floor(i / 4) * 128;
      g.fillStyle = '#2a2c30'; g.fillRect(cx, cy, 512, 128);
      g.fillStyle = '#c5a868'; g.fillRect(cx, cy, 18, 128);
      g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = font(t.length > 5 ? 52 : 70); g.fillText(t, cx + 44, cy + (s ? 52 : 64));
      if (s) { g.font = font(26, 600); g.fillStyle = '#d8d8d8'; g.fillText(s, cx + 46, cy + 102); }
      g.fillStyle = 'rgba(255,255,255,0.18)'; for (let k = 0; k < 4; k++) g.fillRect(cx + 400 + k * 22, cy + 96, 10, 10);
    });
  }, { clamp: true });
  PLATES.forEach(([t], i) => { const c = i % 4, r = Math.floor(i / 4); plateUV[t] = [c / 4, 1 - (r + 1) / 8, (c + 1) / 4, 1 - r / 8]; });
  M('plates', { map: plates, roughness: 0.5, emissive: 0xffffff, emissiveMap: plates, emissiveIntensity: 0.15 });

  const bannerUV = [];
  const banners = K.tex('banners', 2048, 1024, (g) => {
    BANNERS.forEach(([t, style], i) => {
      const y = i * 128;
      const bg = { dark: '#202226', cafe: '#173a2e', wood: '#4a3020', gold: '#c5a868', sepia: '#5b4a36' }[style];
      const fg = style === 'gold' ? '#1b1b1b' : style === 'cafe' ? '#f4ead2' : '#ffffff';
      g.font = font(t.length > 40 ? 66 : 82, 700);
      const tw = Math.min(2000, g.measureText(t).width + 120);
      const x0 = (2048 - tw) / 2;
      g.fillStyle = bg; g.fillRect(x0, y + 4, tw, 120);
      if (style === 'dark') { g.fillStyle = '#c5a868'; g.fillRect(x0, y + 114, tw, 10); }
      if (style === 'cafe') { g.strokeStyle = '#d7b46a'; g.lineWidth = 4; g.strokeRect(x0 + 10, y + 14, tw - 20, 100); }
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 1024, y + 66);
      bannerUV.push({ uv: [x0 / 2048, 1 - (i + 1) / 8 + 2 / 1024, (x0 + tw) / 2048, 1 - i / 8 - 2 / 1024], aspect: tw / 124 });
    });
  }, { clamp: true });
  M('banners', { map: banners, roughness: 0.6, emissive: 0xffffff, emissiveMap: banners, emissiveIntensity: 0.22 });

  // lecture slides (2x2)
  const slides = K.tex('slides', 1024, 640, (g) => {
    const sl = [
      ['ECE 20001', 'Electrical Engineering Fundamentals I', 'circuit'],
      ['MA 26100', 'Multivariate Calculus — Lesson 14', 'eq'],
      ['CS 18000', 'Problem Solving and Object-Oriented Programming', 'code'],
      ['ENGR 13100', 'Team Activity: 15 minutes', 'team'],
    ];
    sl.forEach(([a, b, k], i) => {
      const x = (i % 2) * 512, y = Math.floor(i / 2) * 320;
      g.fillStyle = '#fbfbf8'; g.fillRect(x, y, 512, 320);
      g.fillStyle = '#000000'; g.fillRect(x, y, 512, 46);
      g.fillStyle = '#c5a868'; g.fillRect(x, y + 46, 512, 6);
      g.fillStyle = '#ffffff'; g.font = font(26); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(a, x + 16, y + 24);
      g.font = font(13, 600); g.fillText('PURDUE UNIVERSITY', x + 360, y + 24);
      g.fillStyle = '#1b1b1b'; g.font = font(20); g.fillText(b, x + 16, y + 80);
      g.strokeStyle = '#333'; g.lineWidth = 3; g.font = font(18, 500);
      if (k === 'circuit') {
        g.beginPath(); g.moveTo(x + 60, y + 260); g.lineTo(x + 60, y + 130); g.lineTo(x + 200, y + 130);
        for (let z = 0; z < 6; z++) g.lineTo(x + 210 + z * 10, y + 120 + (z % 2) * 20); g.lineTo(x + 300, y + 130); g.lineTo(x + 440, y + 130); g.lineTo(x + 440, y + 260); g.lineTo(x + 60, y + 260); g.stroke();
        g.beginPath(); g.arc(x + 60, y + 195, 22, 0, 7); g.fillStyle = '#fff'; g.fill(); g.stroke();
        g.fillStyle = '#1b1b1b'; g.fillText('Vₛ = 12 V', x + 90, y + 200); g.fillText('R = 4.7 kΩ', x + 220, y + 165); g.fillText('Find i(t)', x + 300, y + 230);
      } else if (k === 'eq') {
        g.fillStyle = '#1b1b1b';
        ['∬ᴅ f(x,y) dA = ∫₀² ∫₀ˣ (x² + y) dy dx', '∇f = ⟨fₓ, fᵧ, fᵩ⟩', 'Find critical points of f(x,y) = x³ − 3xy + y³'].forEach((s, j) => g.fillText(s, x + 24, y + 140 + j * 50));
      } else if (k === 'code') {
        g.fillStyle = '#272822'; g.fillRect(x + 16, y + 110, 480, 190);
        g.font = '16px monospace';
        ['public class Main {', '  public static void main(String[] a) {', '    int[] grades = {92, 88, 75};', '    System.out.println(avg(grades));', '  }', '}'].forEach((s, j) => { g.fillStyle = j % 2 ? '#a6e22e' : '#f8f8f2'; g.fillText(s, x + 30, y + 132 + j * 27); });
      } else {
        g.fillStyle = '#1b1b1b';
        ['1. Sketch three concepts with your team', '2. Score against the design criteria', '3. Post your best idea to Brightspace'].forEach((s, j) => g.fillText(s, x + 24, y + 140 + j * 44));
        g.fillStyle = '#c5a868'; g.fillRect(x + 360, y + 250, 130, 50); g.fillStyle = '#000'; g.font = font(28); g.fillText('14:59', x + 383, y + 276);
      }
    });
  }, { clamp: true });
  const slideUV = [0, 1, 2, 3].map((i) => { const c = i % 2, r = Math.floor(i / 2); return [c / 2, 1 - (r + 1) / 2, (c + 1) / 2, 1 - r / 2]; });
  M('slides', { color: 0x000000, emissive: 0xffffff, emissiveMap: slides, emissiveIntensity: 0.95, roughness: 0.4 });

  // Centennial Station menu board
  const menu = K.tex('menu', 1024, 384, (g, w, h) => {
    g.fillStyle = '#1c1d1b'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d7b46a'; g.font = font(44); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CENTENNIAL STATION', w / 2, 52);
    g.fillRect(60, 92, w - 120, 4);
    ['BREAKFAST', 'SANDWICHES', 'SOUPS', 'BAKED GOODS', 'COFFEE'].forEach((t, i) => {
      const x = 112 + i * 200;
      g.fillStyle = '#2a2b28'; g.fillRect(x - 90, 130, 180, 214);
      g.fillStyle = '#f2ecdf'; g.font = font(t.length > 9 ? 22 : 26); g.fillText(t, x, 318);
      g.strokeStyle = '#d7b46a'; g.lineWidth = 6; g.beginPath();
      if (i === 0) { g.arc(x, 222, 44, 0, 7); g.moveTo(x + 18, 222); g.arc(x, 222, 18, 0, 7); }
      else if (i === 1) { g.moveTo(x - 52, 250); g.lineTo(x, 180); g.lineTo(x + 52, 250); g.closePath(); g.moveTo(x - 46, 232); g.lineTo(x + 46, 232); }
      else if (i === 2) { g.moveTo(x - 48, 214); g.lineTo(x + 48, 214); g.arc(x, 214, 48, 0, Math.PI); g.moveTo(x - 14, 196); g.quadraticCurveTo(x, 180, x - 6, 164); g.moveTo(x + 14, 196); g.quadraticCurveTo(x + 28, 180, x + 22, 164); }
      else if (i === 3) { g.moveTo(x - 40, 216); g.quadraticCurveTo(x - 46, 172, x, 176); g.quadraticCurveTo(x + 46, 172, x + 40, 216); g.closePath(); g.moveTo(x - 32, 218); g.lineTo(x - 22, 260); g.lineTo(x + 22, 260); g.lineTo(x + 32, 218); }
      else { g.moveTo(x - 36, 188); g.lineTo(x - 28, 258); g.lineTo(x + 28, 258); g.lineTo(x + 36, 188); g.closePath(); g.moveTo(x + 34, 200); g.arc(x + 34, 218, 18, -1.57, 1.57); }
      g.stroke();
    });
  }, { clamp: true });
  M('menu', { map: menu, emissive: 0xffffff, emissiveMap: menu, emissiveIntensity: 0.55, roughness: 0.5 });

  // historic photo panels (1924 Heating and Power Plant North)
  const photos = K.tex('photos', 1024, 256, (g) => {
    for (let i = 0; i < 4; i++) {
      const x = i * 256, r = rng(70 + i);
      const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#d9c7a3'); gr.addColorStop(1, '#8a7353');
      g.fillStyle = gr; g.fillRect(x, 0, 256, 256);
      g.fillStyle = '#4a3a28';
      if (i === 0 || i === 2) {
        g.fillRect(x + 30, 130, 190, 100);
        for (let k = 0; k < 3; k++) g.fillRect(x + 60 + k * 50, 30 + k * 6, 16, 110);
        g.fillStyle = 'rgba(80,70,60,0.35)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(x + 80 + k * 50, 24, 30, 12, 0, 0, 7); g.fill(); }
        g.fillStyle = '#d9c7a3'; for (let k = 0; k < 8; k++) g.fillRect(x + 40 + k * 22, 160, 10, 26);
      } else {
        g.fillRect(x, 190, 256, 66);
        for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + 40 + k * 45, 120, 12, 0, 7); g.fill(); g.fillRect(x + 30 + k * 45, 132, 20, 60); }
        g.beginPath(); g.arc(x + 128, 70, 40, 0, 7); g.lineWidth = 8; g.strokeStyle = '#4a3a28'; g.stroke();
      }
      for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(40,30,20,${r() * 0.15})`; g.fillRect(x + r() * 256, r() * 256, 2, 2); }
      g.strokeStyle = '#f3ead8'; g.lineWidth = 10; g.strokeRect(x + 5, 5, 246, 246);
    }
  }, { clamp: true });
  M('photos', { map: photos, roughness: 0.7 });

  // the reading room's copy of "Washington Crossing the Delaware" (stylised from the well-known composition)
  const painting = K.tex('painting', 1024, 600, (g, w, h) => {
    const r = rng(99);
    const sky = g.createLinearGradient(0, 0, w, h * 0.6); sky.addColorStop(0, '#5d6154'); sky.addColorStop(0.35, '#e3c98c'); sky.addColorStop(0.62, '#b9a878'); sky.addColorStop(1, '#565a52');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '70,72,66' : '240,224,180'},0.14)`; g.beginPath(); g.ellipse(r() * w, r() * h * 0.45, 40 + r() * 110, 12 + r() * 30, 0, 0, 7); g.fill(); }
    const river = g.createLinearGradient(0, h * 0.55, 0, h); river.addColorStop(0, '#77806f'); river.addColorStop(1, '#2f3a34'); g.fillStyle = river; g.fillRect(0, h * 0.56, w, h * 0.44);
    for (let i = 0; i < 90; i++) { const x = r() * w, y = h * 0.6 + r() * h * 0.38, s = 10 + r() * 40; g.fillStyle = `rgba(214,220,206,${0.35 + r() * 0.5})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y - s * 0.22); g.lineTo(x + s * 1.6, y + s * 0.1); g.lineTo(x + s * 0.5, y + s * 0.28); g.fill(); }
    const man = (x, y, s, coat, lean = 0) => { g.save(); g.translate(x, y); g.rotate(lean); g.fillStyle = coat; g.beginPath(); g.moveTo(-s * 0.45, s * 1.5); g.lineTo(-s * 0.3, 0); g.lineTo(s * 0.3, 0); g.lineTo(s * 0.45, s * 1.5); g.fill(); g.fillStyle = '#c9a080'; g.beginPath(); g.arc(0, -s * 0.28, s * 0.24, 0, 7); g.fill(); g.fillStyle = '#201a14'; g.fillRect(-s * 0.34, -s * 0.55, s * 0.68, s * 0.16); g.restore(); };
    // flag and pole
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 7; g.beginPath(); g.moveTo(w * 0.585, h * 0.72); g.lineTo(w * 0.63, h * 0.16); g.stroke();
    g.save(); g.translate(w * 0.63, h * 0.17); g.rotate(0.12); for (let k = 0; k < 9; k++) { g.fillStyle = k % 2 ? '#d8cdb4' : '#8e2b22'; g.fillRect(0, k * 9, 120 - k * 4, 9); } g.fillStyle = '#2b3553'; g.fillRect(0, 0, 50, 42); g.restore();
    for (const [x, y, s, c, l] of [[0.17, 0.57, 58, '#5a2c24', -0.3], [0.27, 0.55, 62, '#2c3a2e', -0.18], [0.36, 0.56, 58, '#23283a', 0.22], [0.58, 0.47, 70, '#4a3b25', 0.12], [0.66, 0.54, 64, '#6a5a3a', -0.1], [0.74, 0.57, 58, '#3b2c22', 0.3], [0.83, 0.60, 52, '#2d3440', 0.42], [0.89, 0.62, 46, '#522a22', 0.5]]) man(x * w, y * h, s, c, l);
    man(w * 0.485, h * 0.33, 96, '#1f2a44', 0.04); g.fillStyle = '#b08d4a'; g.fillRect(w * 0.47, h * 0.40, 30, 8); g.fillStyle = '#d9cfae'; g.fillRect(w * 0.475, h * 0.47, 24, 54);
    g.fillStyle = '#3e2a18'; g.beginPath(); g.moveTo(w * 0.08, h * 0.68); g.quadraticCurveTo(w * 0.5, h * 0.83, w * 0.93, h * 0.69); g.lineTo(w * 0.85, h * 0.82); g.quadraticCurveTo(w * 0.5, h * 0.9, w * 0.17, h * 0.81); g.fill();
    g.strokeStyle = '#6a4a26'; g.lineWidth = 8; for (const [a, b, c, d] of [[0.2, 0.62, 0.05, 0.93], [0.33, 0.66, 0.24, 0.96], [0.72, 0.66, 0.83, 0.95], [0.86, 0.66, 0.99, 0.88]]) { g.beginPath(); g.moveTo(a * w, b * h); g.lineTo(c * w, d * h); g.stroke(); }
    for (let k = 0; k < 6000; k++) { g.fillStyle = `rgba(${r() * 220 | 0},${r() * 180 | 0},${r() * 110 | 0},0.07)`; g.fillRect(r() * w, r() * h, 5, 2); }
  }, { clamp: true });
  M('painting', { map: painting, roughness: 0.8, emissive: 0xffffff, emissiveMap: painting, emissiveIntensity: 0.22 });

  // ---- sepia historic imagery: campus from the air (with the power plant's tall stack) and the plant's crew
  const speck = (g, r, w, h, n) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '50,35,20' : '250,238,210'},${r() * 0.16})`; g.fillRect(r() * w, r() * h, 2, 2); } };
  const aerial = K.tex('aerial', 1024, 384, (g, w, h) => {
    const r = rng(1934); g.fillStyle = '#c3ac84'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '120,100,70' : '220,204,170'},0.35)`; g.fillRect(r() * w, r() * h, 40 + r() * 140, 20 + r() * 60); }
    g.strokeStyle = '#e8dbb8'; g.lineWidth = 9; for (const [a, b, c, d] of [[0, 120, w, 90], [0, 290, w, 320], [260, 0, 220, h], [700, 0, 760, h], [260, 200, 700, 190]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
    for (let i = 0; i < 90; i++) { const x = r() * w, y = 20 + r() * (h - 40), bw = 20 + r() * 58, bh = 13 + r() * 30; g.fillStyle = 'rgba(40,28,16,0.45)'; g.fillRect(x + 8, y + 8, bw, bh); g.fillStyle = ['#8a7050', '#a08a66', '#6d573c', '#b7a27c'][Math.floor(r() * 4)]; g.fillRect(x, y, bw, bh); g.fillStyle = 'rgba(255,240,210,0.35)'; g.fillRect(x, y, bw, bh / 2); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${60 + r() * 30 | 0},${48 + r() * 20 | 0},28,0.55)`; g.beginPath(); g.arc(r() * w, r() * h, 2 + r() * 6, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(40,28,16,0.4)'; g.beginPath(); g.moveTo(520, 250); g.lineTo(660, 330); g.lineTo(668, 320); g.lineTo(532, 244); g.fill();
    g.fillStyle = '#6e5438'; g.fillRect(470, 210, 100, 60); g.fillStyle = '#d8c59a'; g.fillRect(520, 70, 20, 172); g.fillStyle = '#5a442c'; g.fillRect(534, 70, 6, 172); g.fillRect(516, 68, 28, 8);
    speck(g, r, w, h, 5000);
  }, { clamp: true });
  M('aerial', { map: aerial, roughness: 0.7 });
  const crew = K.tex('crew', 512, 384, (g, w, h) => {
    const r = rng(1924); const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#cdb78d'); bg.addColorStop(1, '#8c7452'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = '#6f593c'; for (let k = 0; k < 4; k++) g.fillRect(20 + k * 130, 20, 90, 230); g.fillStyle = '#a58d66'; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(65 + k * 130, 90, 34, 0, 7); g.fill(); }
    g.strokeStyle = '#3e2f1e'; g.lineWidth = 14; g.beginPath(); g.moveTo(0, 190); g.lineTo(w, 170); g.stroke(); g.lineWidth = 7; g.beginPath(); g.arc(250, 176, 40, 0, 7); g.moveTo(210, 176); g.lineTo(290, 176); g.moveTo(250, 136); g.lineTo(250, 216); g.stroke();
    // four of the plant's people: overalls, sleeves, faces and flat caps
    for (const [x, s, cl] of [[82, 1, '#3b2d1f'], [170, 1.1, '#2e2419'], [338, 1.04, '#453524'], [432, 0.94, '#33281c']]) {
      const top = 356 - 190 * s;
      g.fillStyle = 'rgba(30,20,10,0.3)'; g.beginPath(); g.ellipse(x + 8, 372, 40 * s, 9, 0, 0, 7); g.fill();
      g.fillStyle = cl; for (const d of [-1, 1]) g.fillRect(x + d * 12 * s - 9 * s, top + 100 * s, 18 * s, 90 * s);
      g.beginPath(); g.moveTo(x - 27 * s, top + 12 * s); g.quadraticCurveTo(x, top - 2, x + 27 * s, top + 12 * s); g.lineTo(x + 21 * s, top + 108 * s); g.lineTo(x - 21 * s, top + 108 * s); g.fill();
      g.strokeStyle = cl; g.lineWidth = 12 * s; g.lineCap = 'round'; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x + d * 24 * s, top + 18 * s); g.lineTo(x + d * 34 * s, top + 62 * s); g.lineTo(x + d * 26 * s, top + 98 * s); g.stroke(); }
      g.fillStyle = '#d2b78c'; g.beginPath(); g.ellipse(x, top - 15 * s, 14 * s, 17 * s, 0, 0, 7); g.fill(); g.fillRect(x - 6 * s, top - 2 * s, 12 * s, 9 * s);
      for (const d of [-1, 1]) { g.beginPath(); g.arc(x + d * 26 * s, top + 104 * s, 6 * s, 0, 7); g.fill(); }
      g.fillStyle = '#2a1f14'; g.beginPath(); g.ellipse(x, top - 27 * s, 17 * s, 8 * s, 0, Math.PI, 0); g.fill(); g.fillRect(x - 6 * s, top - 29 * s, 25 * s, 4 * s);
      g.fillStyle = 'rgba(50,30,20,0.75)'; g.fillRect(x - 7 * s, top - 16 * s, 4 * s, 2.5); g.fillRect(x + 3 * s, top - 16 * s, 4 * s, 2.5); g.fillRect(x - 5 * s, top - 7 * s, 10 * s, 2);
    }
    speck(g, r, w, h, 3500); g.strokeStyle = '#f0e6cf'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  }, { clamp: true });
  M('crew', { map: crew, roughness: 0.7 });

  // ---- boiler gauge board (displayed in a wall case)
  const gauges = K.tex('gauges', 384, 512, (g, w, h) => {
    const r = rng(55); g.fillStyle = '#3a3c3b'; g.fillRect(0, 0, w, h); g.fillStyle = '#b9bcb6'; g.fillRect(60, 30, 264, 450);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) {
      const x = 108 + i * 84, y = 76 + j * 78 + (j > 1 ? 20 : 0), rr = j < 2 ? 32 : 24;
      g.fillStyle = '#26272a'; g.beginPath(); g.arc(x, y, rr + 6, 0, 7); g.fill(); g.fillStyle = '#efe9da'; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
      g.strokeStyle = '#222'; g.lineWidth = 2; for (let k = 0; k <= 8; k++) { const a = Math.PI * (0.75 + k * 0.1875); g.beginPath(); g.moveTo(x + Math.cos(a) * rr * 0.72, y + Math.sin(a) * rr * 0.72); g.lineTo(x + Math.cos(a) * rr * 0.9, y + Math.sin(a) * rr * 0.9); g.stroke(); }
      const a = Math.PI * (0.8 + r() * 1.3); g.strokeStyle = '#8e2018'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * rr * 0.75, y + Math.sin(a) * rr * 0.75); g.stroke();
    }
    g.fillStyle = '#1f2022'; for (let i = 0; i < 6; i++) g.fillRect(80 + i * 40, 410, 22, 46);
    g.strokeStyle = '#6a5d48'; g.lineWidth = 16; for (const x of [24, 356]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    speck(g, r, w, h, 1500);
  }, { clamp: true });
  M('gauges', { map: gauges, roughness: 0.4, metalness: 0.2 });

  // ---- wayfinding / exhibit graphics (one atlas)
  const boardUV = {};
  const boards = K.tex('boards', 2048, 1024, (g) => {
    const cell = (k, x, y, cw, ch, draw) => { g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, cw, ch); g.clip(); draw(cw, ch); g.restore(); boardUV[k] = [(x + 1) / 2048, 1 - (y + ch - 1) / 1024, (x + cw - 1) / 2048, 1 - (y + 1) / 1024]; };
    const t = (s, x, y, px, col, align = 'center', wt = 700, maxW = 2000) => { let z = px; g.font = font(z, wt); while (z > 8 && g.measureText(s).width > maxW) g.font = font(--z, wt); g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
    cell('wilmeth', 0, 0, 1536, 192, (w, h) => { g.fillStyle = '#2d2f33'; g.fillRect(0, 0, w, h); t('THOMAS S. AND HARVEY D. WILMETH', w / 2, 62, 80, '#f2f2ee', 'center', 700, w - 60); t('ACTIVE LEARNING CENTER', w / 2, 142, 74, '#f2f2ee', 'center', 700, w - 60); });
    cell('way', 0, 192, 1024, 256, (w, h) => {
      g.fillStyle = '#23252a'; g.fillRect(0, 0, w, h); g.fillStyle = '#c5a868'; g.fillRect(0, 0, w, 12);
      t('↑  Library of Engineering and Science · Floor 2', 36, 66, 40, '#fff', 'left', 700, w - 60);
      t('←  Classrooms 1087 · 1132 · 1121', 36, 132, 40, '#fff', 'left', 500, w - 60);
      t('→  Centennial Station · Hiler Theater · Elevators', 36, 198, 40, '#fff', 'left', 500, w - 60);
    });
    cell('directory', 1536, 0, 384, 512, (w, h) => {
      g.fillStyle = '#1e2024'; g.fillRect(0, 0, w, h); g.fillStyle = '#c5a868'; g.fillRect(0, 0, w, 62); t('WALC', w / 2, 33, 40, '#111');
      [['3', 'Classrooms', 'Group study · The Bridge'], ['2', 'Library of Engineering', 'and Science · Reading Room'], ['1', 'Classrooms', 'Centennial Station · Hiler Theater']].forEach(([n, a, b], i) => {
        const y = 110 + i * 136; t(n, 46, y + 34, 70, '#c5a868'); t(a, 96, y + 18, 26, '#fff', 'left', 700, w - 110); t(b, 96, y + 56, 20, '#c8cbd0', 'left', 500, w - 104); g.fillStyle = '#3a3d43'; g.fillRect(20, y + 100, w - 40, 3);
      });
    });
    cell('placard', 0, 448, 256, 320, (w, h) => {
      g.fillStyle = '#222326'; g.fillRect(0, 0, w, h); g.fillStyle = '#d9b23c'; g.fillRect(12, 12, w - 24, 44); t('HEATING & POWER PLANT', w / 2, 35, 19, '#151515', 'center', 700, w - 36);
      g.fillStyle = 'rgba(235,235,230,0.75)'; for (let i = 0; i < 13; i++) g.fillRect(22, 80 + i * 17, i % 5 === 4 ? 120 : 212, 5);
    });
    const portrait = (k, x, name) => cell(k, x, 448, 256, 320, (w, h) => {
      g.fillStyle = '#4a3322'; g.fillRect(0, 0, w, h); g.fillStyle = '#c9b48a'; g.fillRect(16, 16, w - 32, 250);
      g.fillStyle = '#5b4a34'; g.beginPath(); g.ellipse(w / 2, 266, 92, 78, 0, Math.PI, 0); g.fill(); g.fillStyle = '#7d6747'; g.beginPath(); g.ellipse(w / 2, 128, 46, 58, 0, 0, 7); g.fill();
      t(name, w / 2, 294, 22, '#f2e7cc', 'center', 700, w - 20);
    });
    portrait('tom', 256, 'Thomas S. Wilmeth'); portrait('harvey', 512, 'Harvey D. Wilmeth');
    cell('mural3', 768, 512, 1280, 448, (w, h) => {
      const r = rng(83); const sk = g.createLinearGradient(0, 0, 0, h); sk.addColorStop(0, '#c9a971'); sk.addColorStop(1, '#8b6b43'); g.fillStyle = sk; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 28; i++) { g.fillStyle = 'rgba(240,226,196,0.3)'; g.beginPath(); g.ellipse(640 + r() * 360, 20 + r() * 90, 40 + r() * 70, 18 + r() * 24, 0, 0, 7); g.fill(); }
      g.fillStyle = '#4d3921'; g.fillRect(380, 210, 480, 238); g.fillRect(300, 280, 90, 168); g.fillRect(850, 260, 150, 188);
      g.fillStyle = '#d9c291'; for (let k = 0; k < 9; k++) g.fillRect(410 + k * 50, 250, 24, 130);
      g.fillStyle = '#3a2915'; g.fillRect(660, 40, 46, 180); g.fillRect(652, 34, 62, 16);
      g.strokeStyle = '#2c1f10'; g.lineWidth = 16; g.beginPath(); g.moveTo(0, 360); g.lineTo(300, 360); g.lineTo(300, 300); g.moveTo(1000, 330); g.lineTo(w, 330); g.stroke();
      for (const [x, y, s] of [[140, 280, 76], [1130, 250, 92]]) { g.lineWidth = 14; g.beginPath(); g.arc(x, y, s, 0, 7); g.stroke(); for (let k = 0; k < 8; k++) { const a = k * 0.785; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * s * 1.18, y + Math.sin(a) * s * 1.18); g.stroke(); } }
      speck(g, r, w, h, 7000);
    });
  }, { clamp: true });
  M('boards', { map: boards, roughness: 0.55, emissive: 0xffffff, emissiveMap: boards, emissiveIntensity: 0.2 });

  // whiteboard scribbles
  const wb = K.tex('wb', 512, 256, (g, w, h) => {
    const r = rng(5);
    g.fillStyle = '#f7f7f4'; g.fillRect(0, 0, w, h);
    const cols = ['#1c3f8a', '#1b1b1b', '#a12b2b', '#1f6b3a'];
    g.font = '22px "Comic Sans MS", cursive'; g.textBaseline = 'top';
    ['F = ma', 'ΣM = 0', 'x(t) = v₀t + ½at²', 'Group 4 → prototype', 'due Fri!', 'dy/dx = 3x²'].forEach((s, i) => {
      g.fillStyle = cols[i % 4]; g.fillText(s, 20 + (i % 2) * 250, 20 + Math.floor(i / 2) * 70 + r() * 10);
    });
    g.strokeStyle = '#1c3f8a'; g.lineWidth = 2;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(r() * w, r() * h); g.bezierCurveTo(r() * w, r() * h, r() * w, r() * h, r() * w, r() * h); g.stroke(); }
  }, { clamp: true });
  M('wb', { map: wb, roughness: 0.25 });

  return { plateUV, bannerUV, slideUV, boardUV };
}
