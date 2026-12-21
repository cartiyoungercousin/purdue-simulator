// Sculpted cars shared by parked cars (life.js) and traffic (traffic.js). The body is one smooth skin lofted along the
// side profile (hood, windshield, roof, tail) with rounded shoulders and tumblehome; everything thin or flat on it
// (windows, pillars, door gaps, handles, lamps, grille, plates, wheel arches, alloy spokes) is drawn by the shader from
// the car-space position, so it stays crisp up close and costs no triangles.
// aBody codes: < 2 = the older flat parts (0 glass, 0.5 matt, 1 paint); 10 + 10 * type + part: 0 side skin, 1 top skin, 2 wheel disc
import * as THREE from 'three';

// profile: [x, y] of the centreline from the front bumper over the roof to the rear bumper (x forward, metres)
export const CAR_TYPES = [
  { // sedan
    L2: 2.34, hw: 0.91, belt: 0.93, roof: 1.42, yb: 0.22, A: [0.98, 0.2, -1.0, -1.72], xB: -0.3, wf: 1.42, wr: -1.36, r: 0.335, head: 0.66, tail: 0.84,
    prof: [[2.27, 0.24], [2.33, 0.36], [2.34, 0.5], [2.31, 0.63], [2.2, 0.74], [1.95, 0.8], [1.5, 0.86], [1.05, 0.92], [0.98, 0.94], [0.6, 1.18], [0.2, 1.38], [-0.15, 1.42], [-0.6, 1.415], [-1.0, 1.35], [-1.4, 1.17], [-1.72, 1.02], [-2.0, 1.0], [-2.22, 0.98], [-2.31, 0.9], [-2.34, 0.7], [-2.33, 0.48], [-2.27, 0.28]] },
  { // SUV
    L2: 2.42, hw: 0.97, belt: 1.12, roof: 1.76, yb: 0.3, A: [1.1, 0.42, -1.85, -2.2], xB: -0.32, wf: 1.48, wr: -1.42, r: 0.385, head: 0.86, tail: 1.08,
    prof: [[2.34, 0.32], [2.4, 0.46], [2.42, 0.66], [2.39, 0.84], [2.28, 0.95], [2.0, 1.01], [1.5, 1.07], [1.17, 1.11], [1.1, 1.13], [0.78, 1.42], [0.42, 1.69], [0.0, 1.76], [-0.7, 1.77], [-1.4, 1.74], [-1.9, 1.67], [-2.12, 1.4], [-2.27, 1.13], [-2.36, 1.02], [-2.41, 0.8], [-2.41, 0.56], [-2.34, 0.36]] },
  { // hatchback
    L2: 2.06, hw: 0.885, belt: 0.95, roof: 1.49, yb: 0.22, A: [0.92, 0.2, -1.42, -1.82], xB: -0.32, wf: 1.24, wr: -1.26, r: 0.325, head: 0.7, tail: 0.92,
    prof: [[1.98, 0.24], [2.04, 0.36], [2.06, 0.52], [2.03, 0.66], [1.92, 0.78], [1.65, 0.85], [1.3, 0.9], [0.98, 0.94], [0.92, 0.96], [0.55, 1.23], [0.2, 1.43], [-0.15, 1.49], [-0.7, 1.49], [-1.2, 1.44], [-1.48, 1.35], [-1.7, 1.14], [-1.87, 0.96], [-1.99, 0.86], [-2.05, 0.68], [-2.05, 0.48], [-1.98, 0.28]] },
  { // crew-cab pickup
    L2: 2.84, hw: 1.0, belt: 1.24, roof: 1.88, yb: 0.36, A: [1.38, 0.72, -0.74, -0.96], xB: 0.02, wf: 1.76, wr: -1.82, r: 0.42, head: 0.98, tail: 1.02,
    prof: [[2.76, 0.4], [2.82, 0.54], [2.84, 0.76], [2.82, 0.98], [2.72, 1.1], [2.4, 1.15], [1.9, 1.19], [1.45, 1.23], [1.38, 1.25], [1.06, 1.56], [0.72, 1.82], [0.3, 1.88], [-0.3, 1.88], [-0.76, 1.84], [-0.9, 1.5], [-0.98, 1.24], [-1.02, 1.22], [-1.9, 1.22], [-2.72, 1.22], [-2.82, 1.16], [-2.84, 0.9], [-2.83, 0.62], [-2.76, 0.42]] },
];

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const LOW = [[0, 0.93], [0.1, 0.97], [0.34, 1.0], [0.62, 0.998], [0.82, 0.975], [1, 0.93]];   // lower body: [height 0..1, width factor]

/** Body skin (indexed, smooth normals, attributes position/normal/color/aBody/aLight). lo = distant version. */
function skin(ti, lo) {
  const T = CAR_TYPES[ti], prof = lo ? T.prof.filter((p, i) => i % 2 === 0 || i === T.prof.length - 1) : T.prof;
  const low = lo ? [LOW[0], LOW[2], LOW[5]] : LOW, up = lo ? [1] : [0.35, 0.7, 1], nt = lo ? 2 : 6;
  const code = 10 + 10 * ti, pos = [], body = [], idx = [], ns = prof.length, rows = low.length + up.length;
  const ring = [];                                          // one half-ring per station: [y, z] from the sill up to the roof edge
  const sill = (x) => T.yb + 0.05 * smooth(T.L2 - 0.6, T.L2, Math.abs(x)), py = prof.map(([x, y]) => Math.max(y, sill(x) + 0.035));
  for (const [i, [x]] of prof.entries()) {
    const yt = py[i], plan = 1 - 0.24 * Math.pow(smooth(T.L2 - 0.75, T.L2 + 0.02, Math.abs(x)), 1.6), w = T.hw * plan;
    const yb = sill(x), top = Math.max(yb + 0.01, yt - 0.03), bl = Math.min(T.belt, top), h = Math.max(0.01, bl - yb), r = [];
    for (const [t, f] of low) r.push([yb + t * h, w * f]);
    const g = Math.max(0, top - bl), gw = 0.93 - 0.17 * (g / (T.roof - T.belt));
    for (const t of up) r.push([bl + g * t, w * (0.93 + (gw - 0.93) * t) - (t === 1 ? 0.012 : 0)]);
    ring.push(r);
  }
  const V = (x, y, z, b) => { pos.push(x, y, z); body.push(b); return body.length - 1; };
  for (const s of [1, -1]) {
    const b0 = body.length;
    for (let i = 0; i < ns; i++) for (let j = 0; j < rows; j++) V(prof[i][0], ring[i][j][0], s * ring[i][j][1], code);
    for (let i = 0; i < ns - 1; i++) for (let j = 0; j < rows - 1; j++) { const a = b0 + i * rows + j, c = a + rows; if (s > 0) idx.push(a, a + 1, c, a + 1, c + 1, c); else idx.push(a, c, a + 1, a + 1, c, c + 1); }
  }
  const b1 = body.length;
  for (let i = 0; i < ns; i++) {
    const [ye, ze] = ring[i][rows - 1], crown = py[i] - ye;
    for (let j = 0; j <= nt; j++) { const u = 1 - (2 * j) / nt, z = ze * Math.sign(u) * Math.pow(Math.abs(u), 0.8); V(prof[i][0], ye + crown * (1 - Math.pow(Math.abs(z / ze), 3)) + 0.012 * (1 - (z / ze) ** 2), z, code + 1); }
  }
  for (let i = 0; i < ns - 1; i++) for (let j = 0; j < nt; j++) { const a = b1 + i * (nt + 1) + j, c = a + nt + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // smooth across the shoulder: the side's top row and the top skin's outer columns share their normals
  const N = g.attributes.normal.array;
  for (let si = 0; si < 2; si++) for (let i = 0; i < ns; i++) {
    const a = 3 * ((si * ns + i) * rows + rows - 1), b = 3 * (b1 + i * (nt + 1) + (si ? nt : 0));
    const x = N[a] + N[b], y = N[a + 1] + N[b + 1], z = N[a + 2] + N[b + 2], l = Math.hypot(x, y, z) || 1;
    N[a] = N[b] = x / l; N[a + 1] = N[b + 1] = y / l; N[a + 2] = N[b + 2] = z / l;
  }
  const n = body.length;
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.setAttribute('aBody', new THREE.Float32BufferAttribute(body, 1));
  g.setAttribute('aLight', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  return g.toNonIndexed();
}

function flat(g, col, code) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
  const n = g.attributes.position.count;
  if (col) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(col, 3 * i); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  g.setAttribute('aBody', new THREE.BufferAttribute(new Float32Array(n).fill(code), 1));
  g.setAttribute('aLight', new THREE.BufferAttribute(new Float32Array(n), 1));
  return g;
}

/** All parts of a car (non-indexed geometries, ready for mergeGeometries). */
export function carParts(ti, { lo = false } = {}) {
  const T = CAR_TYPES[ti], P = [skin(ti, lo)], TY = [0.008, 0.008, 0.009], DK = [0.012, 0.013, 0.014];
  P.push(flat(new THREE.BoxGeometry(2 * T.L2 - 0.5, 0.14, 2 * T.hw - 0.3).translate(0, T.yb + 0.04, 0), DK, 0.5));       // floor pan
  const seg = lo ? 8 : 18;
  for (const wx of [T.wf, T.wr]) for (const s of [1, -1]) {
    const zo = s * (T.hw + 0.004);
    if (!lo) P.push(flat(new THREE.CylinderGeometry(T.r, T.r, 0.22, seg, 1, true).rotateX(Math.PI / 2).translate(wx, T.r, zo - s * 0.11), TY, 0.5));
    else P.push(flat(new THREE.CylinderGeometry(T.r, T.r, 0.2, seg, 1, true).rotateX(Math.PI / 2).translate(wx, T.r, zo - s * 0.1), TY, 0.5));
    // wheel face: sidewall + alloy drawn by the shader from the disc coordinates stored in the colour attribute
    const d = new THREE.CircleGeometry(T.r, seg); if (s < 0) d.rotateY(Math.PI);
    const p = d.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { c[3 * i] = p.getX(i) / T.r * 0.5 + 0.5; c[3 * i + 1] = p.getY(i) / T.r * 0.5 + 0.5; }
    d.setAttribute('color', new THREE.BufferAttribute(c, 3)); d.translate(wx, T.r, zo + s * 0.001);
    P.push(flat(d, null, 12 + 10 * ti));
  }
  if (!lo) {
    const mx = T.A[0] - 0.12, my = T.belt + 0.07;
    for (const s of [1, -1]) {
      P.push(flat(new THREE.SphereGeometry(1, 8, 6).scale(0.075, 0.062, 0.1).translate(mx, my, s * (T.hw + 0.05)), [1, 1, 1], 1));
      P.push(flat(new THREE.BoxGeometry(0.04, 0.03, 0.12).translate(mx + 0.01, my - 0.05, s * (T.hw - 0.02)), DK, 0.5));
      if (ti === 1) P.push(flat(new THREE.BoxGeometry(1.9, 0.03, 0.035).translate(-0.75, T.roof + 0.045, s * T.hw * 0.69), DK, 0.5));  // roof rails
    }
  }
  return P;
}

const f = (n) => (Number.isInteger(n) ? n + '.0' : String(n));
const arr = (name, fn) => `vec4 ${name}(int t) { ${CAR_TYPES.map((T, i) => `${i < CAR_TYPES.length - 1 ? `if (t == ${i}) ` : ''}return vec4(${fn(T).map(f).join(', ')});`).join(' ')} }\n`;
export const CAR_VARY = 'varying vec3 vCarP; varying vec2 vCarW;\n';
export const CAR_VERT = ' vCarP = position; vCarW = color.rg * 2.0 - 1.0;\n';
/** carPaint(code, paint colour in/out, roughness, metalness) returns the lamp id: 0 none, 1 head lamp, 2 tail lamp */
export const CAR_GLSL = CAR_VARY + arr('carA', (T) => T.A) + arr('carB', (T) => [T.belt, T.roof, T.wf, T.wr]) + arr('carC', (T) => [T.r, T.L2, T.head, T.tail]) + arr('carD', (T) => [T.xB, T.hw, T.yb, 0]) + /* glsl */`
float cBox(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float cIn(float d, float w) { return 1.0 - smoothstep(-w, w, d); }
float carPaint(float code, inout vec3 col, inout float rough, inout float metal) {
  int ty = int((code - 10.0) / 10.0 + 0.01); float part = code - 10.0 - 10.0 * float(ty);
  vec4 A = carA(ty), B = carB(ty), C = carC(ty), D = carD(ty);
  vec3 p = vCarP; float az = abs(p.z), lamp = 0.0;
  vec3 blk = vec3(0.012, 0.013, 0.014), gls = vec3(0.016, 0.022, 0.027);
  if (part > 1.5) {                                        // wheel: tyre wall, rim lip, five double spokes, hub, brake disc behind
    float r = length(vCarW), a = atan(vCarW.y, vCarW.x), w = fwidth(r) + 0.004;
    float sp = abs(fract(a * 0.795775) - 0.5) * 2.0, half_ = mix(0.34, 0.5, smoothstep(0.2, 0.66, r));
    float spoke = 1.0 - smoothstep(half_ - 0.05 - w, half_ + 0.05 + w, abs(sp - 0.5) * 2.0 * 0.5 + 0.18);
    vec3 alloy = vec3(0.42, 0.43, 0.45), well = mix(vec3(0.02), vec3(0.16), cIn(r - 0.46, w));
    vec3 rim = mix(well, alloy, max(max(spoke, cIn(abs(r - 0.68) - 0.035, w)), cIn(r - 0.16, w)));
    float inR = cIn(r - 0.715, w);
    col = mix(vec3(0.011) * (1.0 + 0.6 * cIn(abs(r - 0.86) - 0.015, w)), rim, inR);
    rough = mix(0.85, 0.32, inR); metal = inR * 0.6 * step(0.1, rim.r);
    return 0.0;
  }
  float fw = max(fwidth(p.x) + fwidth(p.y), 0.001), fz = max(fwidth(p.z) + fwidth(p.y), 0.001), fin = 1.0 - smoothstep(0.012, 0.05, min(fw, fz));
  rough = 0.26; metal = 0.3;
  float glass = 0.0, dark = 0.0, gap = 0.0;
  if (part < 0.5) {                                        // ---- sides
    vec2 q = p.xy; float k = clamp((q.y - B.x) / (B.y - B.x), 0.0, 1.0);
    float xf = mix(A.x, A.y, k) - 0.1, xr = mix(A.w, A.z, k) + 0.12;
    float d = max(max(B.x + 0.035 - q.y, q.y - (B.y - 0.085)), max(q.x - xf, xr - q.x));
    glass = cIn(d, fw); dark = cIn(d - 0.022, fw);
    dark = max(dark, 0.0); glass *= 1.0 - cIn(abs(q.x - D.x) - 0.045, fw);
    if (ty == 1) glass *= 1.0 - cIn(abs(q.x + 1.3) - 0.04, fw);
    float lw = 0.0035, body = step(q.y, B.x + 0.02) * step(D.z + 0.09, q.y);
    float x0 = A.x - 0.06, x2 = max(A.w + (ty == 3 ? 0.1 : 0.42), B.w + C.x * 0.72);
    gap = max(max(cIn(abs(q.x - x0) - lw, fw * 0.7), cIn(abs(q.x - D.x) - lw, fw * 0.7)), cIn(abs(q.x - x2) - lw, fw * 0.7)) * body;
    gap = max(gap, cIn(abs(q.y - D.z - 0.09) - lw, fw * 0.7) * step(x2, q.x) * step(q.x, x0));
    float hd = min(cBox(q, vec2(D.x + 0.17, B.x - 0.12), vec2(0.085, 0.013), 0.01), cBox(q, vec2(x2 + 0.19, B.x - 0.12), vec2(0.085, 0.013), 0.01));
    col *= 1.0 - 0.5 * cIn(hd - 0.012, fw) * fin; col = mix(col, col * 1.25 + 0.03, cIn(hd, fw) * fin);
    col *= 1.0 - 0.14 * smoothstep(B.x - 0.2, B.x - 0.24, q.y) * smoothstep(B.x - 0.42, B.x - 0.24, q.y);  // crease shadow under the shoulder
    dark = max(dark, cIn(q.y - D.z - 0.055, fw));
    float dw = min(length(q - vec2(B.z, C.x)), length(q - vec2(B.w, C.x)));
    float arch = cIn(dw - C.x - 0.045, fw);
    if (ty == 1 || ty == 3) dark = max(dark, cIn(dw - C.x - 0.085, fw));
    if (arch > 0.5) { col = vec3(0.004); rough = 1.0; metal = 0.0; return 0.0; }
    float hl = cBox(q, vec2(C.y - 0.16, C.z + 0.035), vec2(0.2, 0.055), 0.03), tl = cBox(q, vec2(-C.y + 0.1, C.w), vec2(0.17, ty == 1 || ty == 3 ? 0.13 : 0.065), 0.025);
    if (cIn(hl, fw) > 0.5) lamp = 1.0; else if (cIn(tl, fw) > 0.5) lamp = 2.0;
  } else {                                                 // ---- hood, glass, roof, boot, bumpers
    vec2 q = p.zy; float k = clamp((p.y - B.x) / (B.y - B.x), 0.0, 1.0);
    float ze = D.y * mix(0.93, 0.76, k);
    if (p.y > B.x - 0.005 && p.x < A.x + 0.02 && p.x > A.w - 0.12) {
      float dz = az - (ze - 0.075);
      float fr = max(max(A.y + 0.015 - p.x, dz), B.x + 0.05 - p.y), re = max(max(p.x - A.z - 0.03, dz), B.x + 0.06 - p.y);
      float d = min(fr, re); glass = cIn(d, fz); dark = cIn(d - 0.028, fz);
      if (p.x > A.x - 0.14) dark = max(dark, cIn(az - ze + 0.03, fz) * step(p.y, B.x + 0.05));                 // cowl
    } else if (p.x > 0.0) {                                // hood + front fascia
      gap = cIn(abs(az - D.y * 0.76) - 0.0035, fz * 0.7) * step(p.x, C.y - 0.2) * step(C.z, p.y);
      gap = max(gap, cIn(abs(p.y - C.z - 0.105) - 0.0035, fz * 0.7) * step(C.y - 0.35, p.x) * step(az, D.y * 0.76));
      if (p.x > C.y - 0.3) {
        float gr = cBox(q, vec2(0.0, C.z - 0.07), vec2(ty == 3 ? 0.62 : 0.46, ty == 1 || ty == 3 ? 0.13 : 0.075), 0.04);
        float lo_ = cBox(q, vec2(0.0, D.z + 0.13), vec2(0.62, 0.055), 0.03);
        float g = cIn(gr, fz); dark = max(g, cIn(lo_, fz));
        if (g > 0.5) { float sl = smoothstep(0.35, 0.5, abs(fract(p.y * 22.0) - 0.5) * 2.0); col = mix(blk, vec3(0.2), (1.0 - sl) * 0.6 * fin); dark = 0.0; rough = 0.4; metal = 0.6; }
        float ring = cIn(abs(gr) - 0.008, fz); if (ring > 0.5) { col = vec3(0.45); dark = 0.0; metal = 0.8; rough = 0.2; }
        float em = length(q - vec2(0.0, C.z - 0.05)) - 0.045; if (cIn(em, fz) > 0.5) { col = vec3(0.6); dark = 0.0; metal = 0.9; rough = 0.18; }
        float hl = cBox(vec2(az, p.y), vec2(D.y * 0.72, C.z + 0.02), vec2(0.17, ty == 3 ? 0.1 : 0.06), 0.035);
        if (cIn(hl, fz) > 0.5) lamp = 1.0;
        float fg = length(vec2(az, p.y) - vec2(D.y * 0.72, D.z + 0.14)) - 0.04; if (cIn(fg, fz) > 0.5) { col = vec3(0.35); dark = 0.0; rough = 0.15; }
      }
    } else {                                               // boot lid / tailgate + rear bumper
      if (ty == 3 && p.x > -C.y + 0.1 && az < D.y * 0.82) { col = blk * 1.4; rough = 0.8; metal = 0.0; }        // tonneau cover
      gap = cIn(abs(az - D.y * 0.7) - 0.0035, fz * 0.7) * step(C.w - 0.22, p.y);
      gap = max(gap, cIn(abs(p.y - C.w + 0.22) - 0.0035, fz * 0.7) * step(az, D.y * 0.7) * step(p.x, -C.y + 0.35));
      if (p.x < -C.y + 0.3) {
        float tl = cBox(vec2(az, p.y), vec2(D.y * 0.74, C.w), vec2(ty == 3 ? 0.09 : 0.19, ty == 1 || ty == 3 ? 0.13 : 0.065), 0.025);
        if (cIn(tl, fz) > 0.5) lamp = 2.0;
        dark = max(dark, cIn(p.y - D.z - 0.14, fz));
        float pl = cBox(q, vec2(0.0, C.w - 0.11), vec2(0.155, 0.078), 0.012);
        dark = max(dark, cIn(pl - 0.03, fz));
        if (cIn(pl, fz) > 0.5) { dark = 0.0; col = mix(vec3(0.72, 0.74, 0.76), vec3(0.03, 0.06, 0.18), cIn(cBox(vec2(abs(fract(p.z * 24.0) - 0.5), p.y), vec2(0.0, C.w - 0.115), vec2(0.3, 0.026), 0.0), 0.02) * fin); rough = 0.5; metal = 0.0; }
        float rf = cBox(vec2(az, p.y), vec2(D.y * 0.7, D.z + 0.2), vec2(0.09, 0.016), 0.01); if (cIn(rf, fz) > 0.5) { col = vec3(0.35, 0.01, 0.01); dark = 0.0; }
      }
    }
  }
  if (dark > 0.0) { col = mix(col, blk, dark); rough = mix(rough, 0.45, dark); metal *= 1.0 - dark; }
  col *= 1.0 - 0.8 * gap * fin; rough = mix(rough, 0.9, gap * fin);
  if (glass > 0.0) { col = mix(col, gls, glass); rough = mix(rough, 0.04, glass); metal = mix(metal, 0.35, glass); }
  if (lamp > 1.5) { col = vec3(0.3, 0.008, 0.008) * (0.75 + 0.5 * step(0.5, fract(p.y * 26.0))); rough = 0.12; metal = 0.1; }
  else if (lamp > 0.5) { float b = length(vec2(fract((part < 0.5 ? p.x : p.z) * 9.0) - 0.5, (p.y - C.z - 0.02) * 9.0)); col = mix(vec3(0.62, 0.64, 0.66), vec3(0.12, 0.13, 0.14), smoothstep(0.28, 0.4, b) * 0.75); rough = 0.08; metal = 0.3; }
  return lamp;
}
`;
