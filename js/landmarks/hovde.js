// Hovde Hall of Administration — neoclassical red brick, 4 storeys, rusticated limestone ground floor,
// monumental limestone Ionic portico + pediment facing the Purdue Mall (NE), slate hipped roof with
// dormers and a clock cupola. Footprint-fitted to the OSM outline.
import {
  THREE, getMats, Bucket, toLocal, toWorld, cleanPoly, orientOut, edgesOf, wallsGeo, capGeo, corniceGeos, bandGeos,
  quoinGeos, hipRoofGeos, gableRoofGeos, facadeWindows, addWindow, frameM, boxGeo, cylGeo, latheGeo, xform,
  archGlassGeo, customTex, nightMat, updateNight, label, polyFace, rng, beamGeo, geoFrom, weatherize,
} from './_sharedB.js';

// extrude a side profile [[z,y],...] (CCW in z-y) between x0..x1
function profilePrism(prof, x0, x1) {
  const out = [];
  const L = prof.map(([z, y]) => [x0, y, z]), R = prof.map(([z, y]) => [x1, y, z]);
  out.push(polyFace(L, [-1, 0, 0]), polyFace(R, [1, 0, 0]));
  for (let i = 0; i < prof.length; i++) {
    const j = (i + 1) % prof.length; const [z0, y0] = prof[i], [z1, y1] = prof[j];
    const n = [0, z1 - z0, -(y1 - y0)]; // perpendicular in z-y plane (outward for CCW-in-(z,y) when viewed from +x)
    const mz = (z0 + z1) / 2, my = (y0 + y1) / 2; const cz = prof.reduce((s, p) => s + p[0], 0) / prof.length, cy = prof.reduce((s, p) => s + p[1], 0) / prof.length;
    const sgn = (n[1] * (my - cy) + n[2] * (mz - cz)) >= 0 ? 1 : -1;
    out.push(polyFace([[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]], [0, n[1] * sgn, n[2] * sgn]));
  }
  return out;
}

// fluted column shaft: profile [[r, y], ...], `flutes` concave channels separated by narrow fillets
function flutedShaft(profile, flutes = 24) {
  const seg = flutes * 3; const pos = [], idx = [], uv = [];
  for (let j = 0; j < profile.length; j++) {
    const [r, y] = profile[j];
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2; const ph = (i % 3) / 3; // 0 = fillet, 1/3 & 2/3 = channel
      const rr = r * (ph === 0 ? 1.0 : 0.955);
      pos.push(Math.cos(t) * rr, y, Math.sin(t) * rr); uv.push((i / seg) * Math.PI * 2 * r, y);
    }
  }
  const row = seg + 1;
  for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < seg; i++) {
    const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function clockTexture() {
  return customTex('hovdeClock', 256, 256, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#c9b27a'; g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f6f1e2'; g.beginPath(); g.arc(c, c, c * 0.9, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c * 0.84, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#1a1a1a'; g.font = 'bold 26px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const R = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * Math.PI * 2; g.fillText(R[i], c + Math.sin(t) * c * 0.68, c - Math.cos(t) * c * 0.68);
      g.fillRect(c + Math.sin(t) * c * 0.82 - 2, c - Math.cos(t) * c * 0.82 - 2, 4, 4);
    }
    g.lineCap = 'round';
    g.strokeStyle = '#111'; g.lineWidth = 8; g.beginPath(); g.moveTo(c, c); g.lineTo(c + c * 0.32, c - c * 0.28); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.moveTo(c, c); g.lineTo(c - c * 0.08, c - c * 0.6); g.stroke();
    g.fillStyle = '#b8902f'; g.beginPath(); g.arc(c, c, 8, 0, Math.PI * 2); g.fill();
  });
}

export function build(ctx, lm) {
  if (!lm || !lm.p) return null;
  const M = getMats(ctx);
  const a = lm.a ?? -2.264, ox = lm.x, oz = lm.z;
  const group = new THREE.Group(); group.name = 'Hovde Hall';
  group.position.set(ox, 0, oz); group.rotation.y = -a;
  const P = orientOut(cleanPoly(toLocal(lm.p, ox, oz, a)));
  const b = new Bucket();
  const add = (k, gs) => (Array.isArray(gs) ? gs : [gs]).forEach((g) => b.add(k, g));

  const Y1 = 3.75, YB = 10.85, YC = 14.0;
  // ---- main mass: rusticated limestone ground floor, brick above
  add('lime', wallsGeo(P, 0, Y1));
  add('brick', wallsGeo(P, Y1, YC));
  add('lime', bandGeos(P, 0.14, 0, 0.85)); // water table
  for (let y = 0.95; y < Y1 - 0.4; y += 0.52) add('limeSmooth', bandGeos(P, 0.045, y, y + 0.44)); // rustication
  add('lime', corniceGeos(P, Y1, [[0.08, 0.1], [0.16, 0.14], [0.1, 0.06]])); // string course
  add('lime', bandGeos(P, 0.07, YB, YB + 0.2)); // sill belt of the attic storey
  add('limeSmooth', corniceGeos(P, YC, [[0.06, 0.28], [0.14, 0.12], [0.24, 0.1], [0.46, 0.2], [0.56, 0.1]]));
  add('roofFlat', capGeo(P, YC + 0.8, true));
  add('lime', quoinGeos(P, Y1 + 0.2, YC, { course: 0.6, long: 1.0, short: 0.55, proj: 0.06 }));
  // dentil course under the cornice
  for (const e of edgesOf(P)) {
    if (e.len < 1.2) continue; const n = Math.floor(e.len / 0.32);
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * (e.len / n);
      b.add('limeSmooth', boxGeo(0.14, 0.18, 0.18), frameM(e.a[0] + e.d[0] * s + e.n[0] * 0.13, YC + 0.38, e.a[1] + e.d[1] * s + e.n[1] * 0.13, e.n[0], e.n[1]));
    }
  }

  // ---- portico projection (local z 9.8..13.8, x -8..6.9) faces the Mall at +z
  const PX0 = -8.0, PX1 = 6.9, PZ = 13.8, PCX = (PX0 + PX1) / 2, PW = PX1 - PX0;
  const isPortico = (e) => e.mid[1] > 9.5 && e.mid[0] > PX0 - 0.6 && e.mid[0] < PX1 + 0.6;
  b.box('limeSmooth', PCX, YC / 2, PZ + 0.03, PW + 0.12, YC, 0.08);
  b.box('limeSmooth', PX0 - 0.03, YC / 2, 11.8, 0.08, YC, 4.0);
  b.box('limeSmooth', PX1 + 0.03, YC / 2, 11.8, 0.08, YC, 4.0);

  // ---- windows
  facadeWindows(b, P, {
    seed: 17, bay: 3.3, margin: 1.7, minLen: 3.2, glass: 'sash', trim: 'lime',
    skip: isPortico,
    floors: [
      { y: 1.15, h: 1.95, w: 1.25, lintel: 'key', trim: 'limeSmooth' },
      { y: 4.55, h: 2.6, w: 1.42, lintel: 'key' },
      { y: 8.0, h: 2.45, w: 1.42, lintel: 'flat' },
      { y: 11.45, h: 1.75, w: 1.3, lintel: 'none', surround: 0.12 },
    ],
  });

  // ---- portico: stylobate, steps, cheek walls, Ionic columns, entablature, pediment
  const SZ0 = PZ, SZ1 = 17.6, SY = 2.4, SX0 = PX0 - 1.5, SX1 = PX1 + 1.5;
  b.box('granite', PCX, SY / 2, (SZ0 + SZ1) / 2, SX1 - SX0, SY, SZ1 - SZ0);
  const NSTEP = 15, TREAD = 0.36, RISE = SY / (NSTEP + 1);
  for (let k = 0; k < NSTEP; k++) {
    const top = SY - (k + 1) * RISE, z1 = SZ1 + (k + 1) * TREAD;
    b.box('granite', PCX, top / 2, (SZ1 + z1) / 2, SX1 - SX0, top, z1 - SZ1);
  }
  const ZEND = SZ1 + NSTEP * TREAD;
  // bronze handrails down the monumental steps (posts + sloped rail + level returns)
  for (const hx of [PCX - 4.4, PCX + 4.4]) {
    const top = [hx, SY + 0.95, SZ1 - 0.6], bot = [hx, RISE + 0.95, ZEND - 0.25];
    b.add('bronze', beamGeo([hx, SY + 0.95, SZ1 - 1.4], top, 0.07, 0.07));
    b.add('bronze', beamGeo(top, bot, 0.07, 0.07));
    b.add('bronze', beamGeo(bot, [hx, RISE + 0.95, ZEND + 0.5], 0.07, 0.07));
    for (let k = 0; k <= NSTEP; k += 3) {
      const z = SZ1 + k * TREAD + TREAD * 0.5, y0 = Math.max(0, SY - (k + 1) * RISE);
      b.add('bronze', xform(cylGeo(0.03, 0.03, 0.95, 6), hx, y0 + 0.475, Math.min(z, ZEND - 0.25)));
    }
    b.add('bronze', xform(cylGeo(0.03, 0.03, 0.95, 6), hx, SY + 0.475, SZ1 - 1.4));
  }
  for (const x of [SX0 - 0.55, SX1 + 0.55]) {
    add('lime', profilePrism([[SZ0, 0], [ZEND + 0.3, 0], [ZEND + 0.3, 1.1], [SZ1 + 0.4, SY + 0.95], [SZ0, SY + 0.95]], x - 0.55, x + 0.55));
    b.box('limeSmooth', x, 1.25, ZEND, 1.3, 2.5, 1.3);
    b.box('limeSmooth', x, 2.55, ZEND, 1.45, 0.15, 1.45);
    // bronze lamp standard with lantern
    b.cyl('bronze', x, 2.6, ZEND, 0.07, 0.11, 2.2, 10);
    b.box('bronze', x, 4.85, ZEND, 0.55, 0.08, 0.55);
    b.box('lamp', x, 5.25, ZEND, 0.42, 0.7, 0.42);
    b.add('bronze', xform(latheGeo([[0.34, 0], [0.2, 0.22], [0.04, 0.4]], 8), x, 5.6, ZEND));
  }
  // Ionic columns
  const colZ = 16.25, colH = 10.0, NC = 6, colSp = (PW - 2.0) / (NC - 1);
  const shaft = [[0.7, 0], [0.7, 0.12], [0.62, 0.18], [0.57, 0.27], [0.64, 0.35], [0.66, 0.4], [0.54, 0.48], [0.54, 0.62], [0.535, 3.2], [0.51, 6.4], [0.46, 9.3], [0.51, 9.36], [0.51, 9.46], [0.46, 9.5], [0.56, 9.72], [0.6, 9.8], [0.0, 9.8]];
  const colXs = [];
  for (let i = 0; i < NC; i++) {
    const x = PX0 + 1.0 + i * colSp; colXs.push(x);
    b.box('limeUplit', x, SY + 0.12, colZ, 1.45, 0.24, 1.45);
    // Attic base + capital mouldings (lathe) and a 24-flute shaft with entasis
    b.add('limeUplit', xform(latheGeo([...shaft.slice(0, 8), [0, 0.62]], 20), x, SY + 0.24, colZ));
    b.add('limeUplit', xform(latheGeo([[0, 9.3], ...shaft.slice(10)], 20), x, SY + 0.24, colZ));
    b.add('limeUplit', flutedShaft([[0.54, 0.62], [0.535, 3.2], [0.51, 6.4], [0.46, 9.3]], 24), new THREE.Matrix4().makeTranslation(x, SY + 0.24, colZ));
    // Ionic capital: bolsters with spiral volutes on both faces, abacus
    const cy = SY + 0.24 + 9.62;
    for (const sx of [-1, 1]) {
      b.add('limeUplit', xform(cylGeo(0.16, 0.16, 1.05, 10), x + sx * 0.5, cy, colZ, 0, Math.PI / 2));
      for (const sz of [-1, 1]) {
        b.add('limeUplit', xform(new THREE.TorusGeometry(0.17, 0.045, 4, 14), x + sx * 0.5, cy, colZ + sz * 0.53));
        b.add('limeUplit', xform(new THREE.TorusGeometry(0.085, 0.035, 4, 10), x + sx * 0.5 + sx * 0.02, cy + 0.02, colZ + sz * 0.55));
        b.add('limeUplit', xform(new THREE.SphereGeometry(0.04, 6, 4), x + sx * 0.5 + sx * 0.03, cy + 0.03, colZ + sz * 0.56));
      }
    }
    b.box('limeUplit', x, SY + 0.24 + 9.88, colZ, 1.3, 0.16, 1.3);
  }
  const ET = SY + colH + 0.04; // entablature bottom (12.44)
  const EX0 = PX0 - 0.45, EX1 = PX1 + 0.45, EW = EX1 - EX0, EZ0 = PZ, EZ1 = colZ + 0.72;
  b.box('limeSmooth', PCX, ET + 0.34, (EZ0 + EZ1) / 2, EW, 0.68, EZ1 - EZ0); // architrave
  b.box('limeSmooth', PCX, ET + 0.71, EZ1 - 0.02, EW + 0.06, 0.06, 0.12);
  b.box('lime', PCX, ET + 1.08, (EZ0 + EZ1 - 0.1) / 2, EW - 0.1, 0.72, EZ1 - EZ0 - 0.1); // frieze
  for (const [d, h, y] of [[0.16, 0.12, 1.44], [0.3, 0.14, 1.56], [0.48, 0.2, 1.7]]) b.box('limeSmooth', PCX, ET + y + h / 2, (EZ0 + EZ1 + d) / 2, EW + 2 * d, h, EZ1 - EZ0 + d);
  const EC = ET + 1.9; // top of horizontal cornice
  for (let k = 0; k < Math.floor(EW / 0.34); k++) b.box('limeSmooth', EX0 + 0.17 + k * 0.34, ET + 1.5, EZ1 + 0.1, 0.15, 0.17, 0.2);
  // frieze inscription
  const insc = customTex('hovdeInsc', 1024, 64, (g, w, h) => {
    g.fillStyle = '#cfc4a8'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a5244'; g.font = 'bold 40px "Times New Roman", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '10px'; } catch { /* */ } g.fillText('HOVDE HALL OF ADMINISTRATION', w / 2, h / 2 + 2);
  });
  const inscMat = weatherize(ctx, new THREE.MeshStandardMaterial({ map: insc, roughness: 0.8 }), { wash: 0.6 });
  M.hovdeInsc = inscMat;
  b.add('hovdeInsc', xform(new THREE.PlaneGeometry(EW * 0.72, 0.5), PCX, ET + 1.08, EZ1 - 0.04));
  // pediment + portico roof
  const pitch = THREE.MathUtils.degToRad(17);
  const pr = gableRoofGeos(PCX, 13.0, 8.9, EW + 0.4, Math.PI / 2, EC, pitch, 0.5);
  add('slate', pr.roof); add('limeSmooth', pr.gable); add('limeSmooth', pr.underside);
  // raking cornices
  const halfW = (EW + 0.4) / 2 + 0.5, rise = halfW * Math.tan(pitch), rl = Math.hypot(halfW, rise);
  for (const sx of [-1, 1]) {
    b.add('limeSmooth', boxGeo(rl + 0.2, 0.42, 0.6), (() => { const m = new THREE.Matrix4(); m.makeRotationZ(-sx * pitch); m.setPosition(PCX + sx * halfW / 2, EC + rise / 2 + 0.12, EZ1 + 0.28); return m; })());
  }
  // acroterion
  b.box('limeSmooth', PCX, EC + rise + 0.45, EZ1 + 0.2, 0.7, 0.6, 0.4);
  // carved tympanum relief (university seal flanked by laurel garlands and torches)
  {
    const tw = EW - 0.3, th = (tw / 2) * Math.tan(pitch);
    const tex = customTex('hovdeTympanum', 1024, 160, (g, w, h, r) => {
      g.fillStyle = '#d8cdb3'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,250,235' : '90,80,60'},${0.08 * r()})`; g.fillRect(r() * w, r() * h, 2, 2); }
      const pass = (dx, dy, col) => {
        g.save(); g.translate(dx, dy); g.strokeStyle = col; g.fillStyle = col; g.lineCap = 'round';
        g.lineWidth = 7; g.beginPath(); g.arc(w / 2, h * 0.56, h * 0.36, 0, Math.PI * 2); g.stroke();
        g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h * 0.56, h * 0.27, 0, Math.PI * 2); g.stroke();
        g.font = 'bold 30px "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1869', w / 2, h * 0.58);
        for (const s of [-1, 1]) { // laurel garlands
          g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2 + s * h * 0.4, h * 0.62); g.quadraticCurveTo(w / 2 + s * w * 0.18, h * 0.95, w / 2 + s * w * 0.36, h * 0.84); g.stroke();
          for (let k = 1; k < 12; k++) { const t = k / 12, px = w / 2 + s * (h * 0.4 + t * (w * 0.36 - h * 0.4)), py = h * 0.62 + Math.sin(t * Math.PI) * h * 0.24 + t * h * 0.1; g.beginPath(); g.ellipse(px, py - 8, 5, 11, s * 0.6, 0, Math.PI * 2); g.fill(); }
          g.lineWidth = 8; g.beginPath(); g.moveTo(w / 2 + s * w * 0.4, h * 0.95); g.lineTo(w / 2 + s * w * 0.43, h * 0.68); g.stroke(); // torch
          g.beginPath(); g.ellipse(w / 2 + s * w * 0.433, h * 0.6, 7, 14, 0, 0, Math.PI * 2); g.fill();
        }
        g.restore();
      };
      pass(3, 3, 'rgba(105,94,72,0.6)'); pass(-2, -2, 'rgba(252,248,236,0.7)'); pass(0, 0, '#c8bb9b');
    });
    M.hovdeTympanum = weatherize(ctx, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), { wash: 0.6 });
    const tg = geoFrom([-tw / 2, 0, 0, tw / 2, 0, 0, 0, th, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0.5, 1]);
    b.add('hovdeTympanum', tg, new THREE.Matrix4().makeTranslation(PCX, EC + 0.05, EZ1 + 0.01));
  }
  // portico ceiling (coffered soffit) between entablature and wall
  b.box('limeSmooth', PCX, ET - 0.05, (PZ + EZ1) / 2, EW, 0.1, EZ1 - PZ);

  // entrance wall behind the colonnade (doors + tall windows)
  const fm = frameM(0, 0, PZ + 0.07, 0, 1);
  for (let i = 0; i < NC - 1; i++) {
    const x = (colXs[i] + colXs[i + 1]) / 2;
    if (i >= 1 && i <= 3) {
      b.add('door', xform(new THREE.PlaneGeometry(1.7, 3.1), x, SY + 1.55, 0.03), fm);
      addWindow(b, fm, { x, y: SY + 3.15, w: 1.7, h: 1.2, kind: 'round', glass: 'sashLit', trim: 'limeSmooth', sill: false, lintel: 'none', surround: 0.2, depth: 0.3 });
      b.add('limeSmooth', boxGeo(2.4, 0.3, 0.4), fm.clone().multiply(new THREE.Matrix4().makeTranslation(x, SY + 3.15, 0.2)));
      for (const sx of [-1, 1]) b.add('limeSmooth', boxGeo(0.28, 3.15, 0.34), fm.clone().multiply(new THREE.Matrix4().makeTranslation(x + sx * 1.0, SY + 1.57, 0.17)));
    } else {
      addWindow(b, fm, { x, y: SY + 0.9, w: 1.45, h: 2.6, glass: 'sashLit', trim: 'limeSmooth', lintel: 'key' });
    }
    addWindow(b, fm, { x, y: 7.6, w: 1.5, h: 2.9, glass: i % 2 ? 'sashDim' : 'sashLit', trim: 'limeSmooth', lintel: 'flat', kind: 'rect' });
    addWindow(b, fm, { x, y: 11.4, w: 1.3, h: 0.8, glass: 'sashDim', trim: 'limeSmooth', lintel: 'none', sill: false, surround: 0.1 });
  }

  // ---- main hipped roof (slate) over the central body
  const RZ0 = -10.8, RZ1 = 10.2, RX0 = -35.4, RX1 = 34.8;
  const roofY = YC + 0.8, rp = THREE.MathUtils.degToRad(27);
  const hr = hipRoofGeos((RX0 + RX1) / 2, (RZ0 + RZ1) / 2, RX1 - RX0, RZ1 - RZ0, 0, roofY, rp, 0.55);
  add('slate', hr.roof); add('limeSmooth', hr.soffit);
  const ridgeY = roofY + hr.rise;
  // copper ridge & hip cap
  const [r1, r2] = hr.ridge; b.box('copper', (r1[0] + r2[0]) / 2, ridgeY + 0.08, r1[2], Math.abs(r2[0] - r1[0]) + 0.3, 0.18, 0.32);
  // dormers on both long slopes
  const slopeY = (dz) => roofY + dz * Math.tan(rp); // dz = distance in from the eave line
  const drnd = rng(5);
  const dormer = (x, side) => {
    const eave = side > 0 ? RZ1 + 0.55 : RZ0 - 0.55; const zf = side > 0 ? RZ1 - 0.9 : RZ0 + 0.9;
    const y0 = slopeY(Math.abs(eave - zf)) - 0.4, y1 = y0 + 2.5, dep = 3.4;
    const zc = zf - side * dep / 2;
    b.box('slate', x, (y0 + y1) / 2, zc, 2.0, y1 - y0, dep);
    b.box('white', x, (y0 + y1) / 2, zf + side * 0.04, 2.0, y1 - y0, 0.08);
    const dr = gableRoofGeos(x, zf - side * 1.6, 3.5, 2.0, Math.PI / 2, y1, THREE.MathUtils.degToRad(42), 0.18);
    add('slate', dr.roof); add('white', dr.gable); add('white', dr.underside);
    const m = frameM(x, 0, zf + side * 0.09, 0, side);
    addWindow(b, m, { x: 0, y: y0 + 0.55, w: 1.05, h: 1.45, glass: drnd() < 0.6 ? 'sashLit' : 'sashDim', trim: 'white', depth: 0.1, surround: 0.1, lintel: 'none' });
  };
  for (const x of [-27, -19, 15, 23]) dormer(x, 1);
  for (const x of [-26, -18, -10, -2, 6, 14, 22]) dormer(x, -1);
  // chimneys
  for (const x of [-22, 21]) {
    b.box('brick', x, ridgeY - 0.5, -2.6, 1.3, 3.6, 2.4);
    b.box('limeSmooth', x, ridgeY + 1.38, -2.6, 1.55, 0.2, 2.65);
    for (const dz of [-0.6, 0, 0.6]) b.cyl('concrete', x, ridgeY + 1.48, -2.6 + dz, 0.15, 0.15, 0.45, 8);
  }

  // ---- clock cupola at the centre of the ridge
  const CX = (RX0 + RX1) / 2 + 0.2, CZ = (RZ0 + RZ1) / 2;
  const cb = ridgeY - 1.4, cbh = 3.6;
  b.box('limeSmooth', CX, cb + cbh / 2, CZ, 4.4, cbh, 4.4);
  b.box('limeSmooth', CX, cb + 0.1, CZ, 4.7, 0.2, 4.7);
  for (const [d, h, y] of [[4.65, 0.15, cbh], [4.9, 0.18, cbh + 0.15], [5.1, 0.14, cbh + 0.33]]) b.box('limeSmooth', CX, cb + y + h / 2, CZ, d, h, d);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('limeSmooth', CX + sx * 2.1, cb + cbh / 2, CZ + sz * 2.1, 0.45, cbh, 0.45);
  const clock = clockTexture();
  M.hovdeClock = nightMat(new THREE.MeshStandardMaterial({ map: clock, emissiveMap: clock, emissive: new THREE.Color('#fff2c8'), roughness: 0.5 }), 0, 0.9);
  for (let i = 0; i < 4; i++) {
    const th = (i * Math.PI) / 2, nx = Math.sin(th), nz = Math.cos(th);
    const m = frameM(CX + nx * 2.22, cb + cbh * 0.52, CZ + nz * 2.22, nx, nz);
    b.add('hovdeClock', new THREE.CircleGeometry(1.15, 32), m);
    b.add('bronze', new THREE.TorusGeometry(1.2, 0.07, 6, 32), m);
  }
  // octagonal lantern with arched openings
  const ly = cb + cbh + 0.47, lh = 3.1, lr = 1.75;
  b.add('white', xform(cylGeo(lr, lr, lh, 8), CX, ly + lh / 2, CZ, Math.PI / 8));
  for (let i = 0; i < 8; i++) {
    const th = (i * Math.PI) / 4, ap = lr * Math.cos(Math.PI / 8) + 0.02;
    const m = frameM(CX + Math.sin(th) * ap, ly + 0.45, CZ + Math.cos(th) * ap, Math.sin(th), Math.cos(th));
    b.add('lantern', archGlassGeo(0.85, 1.9, 'round'), m);
    b.add('white', boxGeo(0.12, 2.3, 0.12), m.clone().multiply(new THREE.Matrix4().makeTranslation(0.68, 1.1, 0.03)));
  }
  b.add('white', xform(cylGeo(lr + 0.22, lr + 0.22, 0.28, 8), CX, ly + lh + 0.14, CZ, Math.PI / 8));
  b.add('copper', xform(latheGeo([[lr + 0.05, 0], [lr * 0.98, 0.45], [lr * 0.82, 1.05], [lr * 0.55, 1.5], [lr * 0.2, 1.8], [0.12, 1.88], [0.12, 2.3], [0, 2.3]], 20), CX, ly + lh + 0.28, CZ));
  b.add('gold', xform(new THREE.SphereGeometry(0.22, 12, 8), CX, ly + lh + 2.75, CZ));
  b.add('gold', xform(cylGeo(0.02, 0.05, 1.2, 6), CX, ly + lh + 2.95, CZ));

  b.build(group, M, { noCast: ['sashLit', 'sashDim', 'hovdeClock', 'hovdeInsc', 'lamp', 'lantern'] });
  group.updateMatrixWorld(true);

  // ---- colliders & label (world space)
  ctx.collide.addPolygon(lm.p, 0, YC + 1);
  const W = (x, z) => toWorld([[x, z]], ox, oz, a);
  {
    const [cx, cz] = W(PCX, (SZ0 + SZ1) / 2); ctx.collide.addBox(cx, cz, SX1 - SX0, SZ1 - SZ0, -a, 0, SY);
    for (let k = 0; k < NSTEP; k++) {
      const top = SY - (k + 1) * RISE, z0 = SZ1 + k * TREAD, z1 = z0 + TREAD;
      const [sx, sz] = W(PCX, (z0 + z1) / 2); ctx.collide.addBox(sx, sz, SX1 - SX0, TREAD, -a, 0, top);
    }
    for (const x of colXs) { const [cx2, cz2] = W(x, colZ); ctx.collide.addCircle(cx2, cz2, 0.6, SY, SY + colH); }
    for (const x of [SX0 - 0.55, SX1 + 0.55]) { const [cx3, cz3] = W(x, (SZ0 + ZEND) / 2); ctx.collide.addBox(cx3, cz3, 1.2, ZEND - SZ0 + 0.6, -a, 0, 3.4); }
  }
  label(ctx, 'Hovde Hall', lm.x, lm.z, 70);

  return { group, update() { updateNight(ctx); } };
}
