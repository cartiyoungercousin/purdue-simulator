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
  ['MEN', 'RESTROOM'], ['ALL GENDER', 'RESTROOM'], ['ELEVATOR', 'FLOORS B-3'], ['1055', 'HILER THEATER'],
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
  const concrete = K.tex('floorC', 512, 512, (g, w, h) => {
    g.fillStyle = '#c3c0ba'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x = R() * w, y = R() * h, r = 40 + R() * 120, gr = g.createRadialGradient(x, y, 0, x, y, r);
      const d = R() < 0.5; gr.addColorStop(0, d ? 'rgba(120,115,108,0.10)' : 'rgba(235,232,226,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,88,84' : '240,238,232'},${0.1 + R() * 0.2})`; g.fillRect(R() * w, R() * h, 1.5, 1.5); }
    g.fillStyle = 'rgba(80,78,74,0.55)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
  });
  M('floorC', { map: concrete, roughness: 0.32, metalness: 0.02 });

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
  M('carpet', { map: carpetTex('carpet', '#61656c', '#4b4e54', ['#7d6e4c', '#565a62', '#3f6467', '#6e7178'], 11), roughness: 0.97, ...off });
  M('carpetCls', { map: carpetTex('carpetCls', '#45484e', '#383a3f', ['#3d5f63', '#50535a'], 23), roughness: 0.97, ...off });
  M('carpetRR', { map: carpetTex('carpetRR', '#3a3f4c', '#2e323d', ['#5b4a36', '#46404a'], 37), roughness: 0.97, ...off });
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
  M('paintWarm', { color: 0xe4ddd0, roughness: 0.9 });
  M('teal', { color: 0x2f6c72, roughness: 0.85 });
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
  M('slats', { map: grain('slats', '#9a6f45', '#3d2715', 13, 8), roughness: 0.7 });
  M('tread', { map: grain('tread', '#b8935f', '#6b4b28', 17), roughness: 0.5 });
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
      g.fillStyle = '#a7abb0'; g.fillRect(0, y0 + rowH - 10, w, 10);
      g.fillStyle = '#6e7277'; g.fillRect(0, y0 + rowH - 2, w, 2);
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
    const sections = [
      ['BREAKFAST', ['Egg & Cheese Croissant', 'Bacon Egg Bagel', 'Steel-cut Oatmeal', 'Fruit & Yogurt Parfait']],
      ['SANDWICHES', ['Turkey Club', 'Caprese Panini', 'Chicken Pesto', 'Tuna Salad Wrap']],
      ['SOUPS', ['Broccoli Cheddar', 'Chicken Noodle', 'Tomato Basil', 'Daily Chili']],
      ['COFFEE & ESPRESSO', ['Drip Coffee', 'Latte / Cappuccino', 'Cold Brew', 'Chai Tea Latte']],
    ];
    sections.forEach(([t, items], i) => {
      const x = 20 + i * 252;
      g.fillStyle = '#d7b46a'; g.font = font(26); g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(t, x, 26);
      g.fillStyle = '#d7b46a'; g.fillRect(x, 62, 220, 3);
      items.forEach((s, j) => {
        g.fillStyle = '#f2ecdf'; g.font = font(19, 500); g.fillText(s, x, 86 + j * 62);
        g.fillStyle = '#bdb6a6'; g.font = font(17, 400); g.fillText('$' + (3 + ((i * 7 + j * 3) % 6) + 0.49).toFixed(2), x, 112 + j * 62);
      });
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

  // large painting for the reading room
  const painting = K.tex('painting', 512, 320, (g, w, h) => {
    const r = rng(99);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#9cb7cf'); gr.addColorStop(0.55, '#e8d9b5'); gr.addColorStop(1, '#6b7a45');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7a3b2a'; g.fillRect(190, 120, 140, 90); g.fillRect(250, 40, 22, 90);
    g.fillStyle = '#d9cfb8'; g.fillRect(246, 30, 30, 14); for (let k = 0; k < 6; k++) g.fillRect(200 + k * 22, 140, 10, 30);
    for (let k = 0; k < 40; k++) { g.fillStyle = `hsl(${90 + r() * 40},35%,${22 + r() * 18}%)`; g.beginPath(); g.arc(r() * w, 190 + r() * 60, 18 + r() * 30, 0, 7); g.fill(); }
    for (let k = 0; k < 3000; k++) { g.fillStyle = `rgba(${r() * 255 | 0},${r() * 200 | 0},${r() * 120 | 0},0.05)`; g.fillRect(r() * w, r() * h, 4, 2); }
  }, { clamp: true });
  M('painting', { map: painting, roughness: 0.8 });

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

  return { plateUV, bannerUV, slideUV };
}
