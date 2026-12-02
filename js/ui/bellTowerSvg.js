// Line-art south elevation of the Purdue Bell Tower (48.8 m), generated as an SVG string.
// Drawing units: 1 m = 10 units, ground line at y = 0, up is -y.
// Every stroked element carries pathLength="1" so CSS can "draw" it in with stroke-dashoffset.

const U = 10;
const f = (v) => +v.toFixed(2);
const X = (m) => f(m * U);
const Y = (m) => f(-m * U);

const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

export const CLOCK = { cx: 0, cy: 36.6, r: 1.95 };
export const TOWER_HEIGHT = 48.8;

export function bellTowerSVG() {
  const G = { ground: [], struct: [], detail: [], hatch: [], clock: [], ent: [], annot: [], fills: [], text: [], arrows: [], dash: [] };
  const P = 'pathLength="1"';

  // ---- primitives (meters) -------------------------------------------------
  const line = (g, x1, y1, x2, y2) => G[g].push(`<line x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}" ${P}/>`);
  const pathM = (g, d, extra = '') => G[g].push(`<path d="${d}" ${P}${extra}/>`);
  const rect = (g, x1, y1, x2, y2) => pathM(g, `M${X(x1)} ${Y(y1)}H${X(x2)}V${Y(y2)}H${X(x1)}Z`);
  const circle = (g, cx, cy, r) => G[g].push(`<circle cx="${X(cx)}" cy="${Y(cy)}" r="${f(r * U)}" ${P}/>`);
  const poly = (pts, close = true) => 'M' + pts.map(([x, y]) => `${X(x)} ${Y(y)}`).join('L') + (close ? 'Z' : '');
  // round arch opening: legs from yb up to spring ys, semicircle radius r centred at cx
  const archD = (cx, r, yb, ys, close = false) =>
    `M${X(cx - r)} ${Y(yb)}V${Y(ys)}A${f(r * U)} ${f(r * U)} 0 0 1 ${X(cx + r)} ${Y(ys)}V${Y(yb)}` + (close ? 'Z' : '');
  const text = (x, y, str, cls = '', anchor = 'start', rot = 0) =>
    G.text.push(`<text x="${X(x)}" y="${Y(y)}" text-anchor="${anchor}"${cls ? ` class="${cls}"` : ''}${rot ? ` transform="rotate(${rot} ${X(x)} ${Y(y)})"` : ''}>${str}</text>`);
  const arrow = (x, y, dir) => {
    // small filled arrowhead with tip at (x,y) pointing dir: 'u','d','l','r'
    const a = 0.75, b = 0.22;
    const pts = { u: [[x, y], [x - b, y - a], [x + b, y - a]], d: [[x, y], [x - b, y + a], [x + b, y + a]],
      l: [[x, y], [x + a, y - b], [x + a, y + b]], r: [[x, y], [x - a, y - b], [x - a, y + b]] }[dir];
    G.arrows.push(`<path d="${poly(pts)}"/>`);
  };

  // ---- ground --------------------------------------------------------------
  G.ground.push(`<line class="bt-groundline" x1="${X(-24)}" y1="0" x2="${X(24)}" y2="0" ${P}/>`);
  {
    let d = '';
    for (let x = -23.4; x <= 23.4; x += 0.9) {
      if (Math.abs(x) < 4.6) continue; // plaza slab under the tower
      d += `M${X(x)} ${Y(0)}L${X(x - 0.55)} ${Y(-0.55)}`;
    }
    pathM('ground', d, ' class="bt-earth"');
    // plaza slab
    rect('ground', -6.2, -0.35, 6.2, 0);
    line('ground', -6.2, -0.35, -6.6, -0.35);
  }

  // ---- structure -----------------------------------------------------------
  const W0 = 3.9, W1 = 3.7, WS = 3.45, PIER = 2.45;
  // plinth (split by the passage)
  rect('struct', -W0, 0, -1.6, 0.9);
  rect('struct', 1.6, 0, W0, 0.9);
  line('detail', -W0, 0.45, -1.6, 0.45);
  line('detail', 1.6, 0.45, W0, 0.45);
  for (const x of [-3.1, -2.3, 2.3, 3.1]) line('detail', x, 0, x, 0.45);
  for (const x of [-2.7, 2.7]) line('detail', x, 0.45, x, 0.9);
  // base storey with the arched passage
  pathM('struct', `M${X(-W1)} ${Y(0.9)}V${Y(6.4)}H${X(W1)}V${Y(0.9)}`);
  pathM('struct', archD(0, 1.6, 0, 3.6));
  pathM('detail', archD(0, 1.32, 0, 3.6), ' class="bt-faint"'); // far reveal seen through the passage
  for (const y of [0.0]) line('detail', -1.32, y + 0.6, 1.32, y + 0.6);
  // voussoir ring + keystone
  pathM('struct', `M${X(-2.25)} ${Y(3.6)}A${2.25 * U} ${2.25 * U} 0 0 1 ${X(2.25)} ${Y(3.6)}`);
  {
    let d = '';
    const n = 13;
    for (let i = 1; i < n; i++) {
      const a = Math.PI - (i * Math.PI) / n;
      const c = Math.cos(a), sn = Math.sin(a);
      if (i === 6 || i === 7) continue;
      d += `M${X(1.6 * c)} ${Y(3.6 + 1.6 * sn)}L${X(2.25 * c)} ${Y(3.6 + 2.25 * sn)}`;
    }
    pathM('detail', d);
    // keystone (projecting)
    const k1 = Math.PI / 2 + 0.13, k2 = Math.PI / 2 - 0.13;
    pathM('struct', poly([[1.6 * Math.cos(k1), 3.6 + 1.6 * Math.sin(k1)], [2.55 * Math.cos(k1 + 0.02), 3.6 + 2.55], [2.55 * Math.cos(k2 - 0.02), 3.6 + 2.55], [1.6 * Math.cos(k2), 3.6 + 1.6 * Math.sin(k2)]]));
  }
  // impost band
  for (const sgn of [-1, 1]) {
    rect('detail', sgn * 2.25, 3.45, sgn * W1, 3.78);
    rect('detail', sgn * 1.6, 3.45, sgn * 2.25, 3.6);
  }
  // string course
  rect('struct', -3.85, 6.4, 3.85, 7.0);
  line('detail', -3.85, 6.58, 3.85, 6.58);

  // shaft
  line('struct', -WS, 7.0, -WS, 33.6);
  line('struct', WS, 7.0, WS, 33.6);
  line('struct', -PIER, 7.0, -PIER, 38.9);
  line('struct', PIER, 7.0, PIER, 38.9);
  // mid band
  rect('struct', -3.55, 20.0, 3.55, 20.45);
  // recessed panels (lower: flat head, upper: round head) with inner reveal
  rect('detail', -1.85, 8.0, 1.85, 19.4);
  rect('detail', -1.62, 8.25, 1.62, 19.15);
  pathM('detail', archD(0, 1.85, 21.0, 29.8, true));
  pathM('detail', archD(0, 1.62, 21.25, 29.8, true));
  // narrow lancet slit in the upper panel
  pathM('detail', archD(0, 0.28, 23.2, 27.6, true));
  // sill blocks
  rect('detail', -2.0, 7.65, 2.0, 8.0);
  rect('detail', -2.0, 20.6, 2.0, 21.0);
  G.fills.push(`<path class="bt-recess" d="M${X(-1.62)} ${Y(8.25)}H${X(1.62)}V${Y(19.15)}H${X(-1.62)}Z"/>`);
  G.fills.push(`<path class="bt-recess" d="${archD(0, 1.62, 21.25, 29.8, true)}"/>`);

  // band under the clock stage
  rect('struct', -3.7, 33.6, 3.7, 34.3);
  line('detail', -3.7, 33.82, 3.7, 33.82);
  line('struct', -WS, 34.3, -WS, 38.9);
  line('struct', WS, 34.3, WS, 38.9);
  // clock surround
  rect('detail', -2.25, 34.45, 2.25, 38.75);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const cx = sx * 1.95, cy = 36.6 + sy * 1.85;
    pathM('detail', poly([[cx, cy + 0.16], [cx + 0.16, cy], [cx, cy - 0.16], [cx - 0.16, cy]]));
  }
  // clock face
  const { cx: CX, cy: CY } = CLOCK;
  circle('clock', CX, CY, 1.95);
  circle('clock', CX, CY, 1.78);
  circle('clock', CX, CY, 1.08);
  {
    let d = '';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const r1 = i % 5 === 0 ? 1.5 : 1.64, r2 = 1.76;
      const sn = Math.sin(a), c = Math.cos(a);
      d += `M${X(CX + r1 * sn)} ${Y(CY + r1 * c)}L${X(CX + r2 * sn)} ${Y(CY + r2 * c)}`;
    }
    pathM('clock', d);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 1.3;
      const x = CX + r * Math.sin(a), y = CY + r * Math.cos(a) - 0.1;
      G.text.push(`<text class="bt-roman" x="${X(x)}" y="${Y(y)}" text-anchor="middle" transform="rotate(${f((a * 180) / Math.PI)} ${X(x)} ${Y(y + 0.1)})">${ROMAN[i]}</text>`);
    }
  }

  // band under the belfry
  rect('struct', -3.7, 38.9, 3.7, 39.5);
  line('detail', -3.7, 39.12, 3.7, 39.12);
  // belfry
  line('struct', -WS, 39.5, -WS, 43.4);
  line('struct', WS, 39.5, WS, 43.4);
  pathM('struct', archD(0, 1.25, 39.8, 41.9, true));
  pathM('detail', `M${X(-1.52)} ${Y(41.9)}A${1.52 * U} ${1.52 * U} 0 0 1 ${X(1.52)} ${Y(41.9)}`);
  for (const sgn of [-1, 1]) {
    const cx = sgn * 2.35;
    pathM('struct', archD(cx, 0.5, 39.8, 42.4, true));
    // louvres
    let d = '';
    for (let y = 40.05; y < 42.75; y += 0.27) {
      let half = 0.5;
      if (y > 42.4) half = Math.sqrt(Math.max(0, 0.25 - (y - 42.4) ** 2));
      if (half < 0.1) continue;
      d += `M${X(cx - half + 0.04)} ${Y(y)}L${X(cx + half - 0.04)} ${Y(y - 0.1)}`;
    }
    pathM('hatch', d, ' class="bt-louvre"');
    rect('detail', cx - 0.62, 39.62, cx + 0.62, 39.8);
  }
  rect('detail', -1.4, 39.62, 1.4, 39.8);
  // balustrade in the centre opening
  {
    let d = `M${X(-1.25)} ${Y(40.35)}H${X(1.25)}M${X(-1.25)} ${Y(40.42)}H${X(1.25)}`;
    for (let x = -1.05; x <= 1.06; x += 0.3) d += `M${X(x)} ${Y(39.8)}V${Y(40.35)}`;
    pathM('detail', d);
  }
  // bell silhouette + headstock
  {
    const bell = `M${X(-0.78)} ${Y(40.62)}C${X(-0.62)} ${Y(40.75)} ${X(-0.5)} ${Y(41.0)} ${X(-0.46)} ${Y(41.45)}` +
      `C${X(-0.44)} ${Y(41.85)} ${X(-0.3)} ${Y(42.02)} ${X(0)} ${Y(42.02)}` +
      `C${X(0.3)} ${Y(42.02)} ${X(0.44)} ${Y(41.85)} ${X(0.46)} ${Y(41.45)}` +
      `C${X(0.5)} ${Y(41.0)} ${X(0.62)} ${Y(40.75)} ${X(0.78)} ${Y(40.62)}Z`;
    G.fills.push(`<path class="bt-bell" d="${bell}"/>`);
    pathM('detail', bell);
    line('detail', -0.7, 40.74, 0.7, 40.74);
    line('detail', -1.0, 42.3, 1.0, 42.3);
    line('detail', -1.0, 42.42, 1.0, 42.42);
    line('detail', 0, 42.02, 0, 42.3);
    circle('detail', 0, 40.5, 0.09);
  }

  // cornice
  rect('struct', -3.65, 43.4, 3.65, 43.7);
  rect('struct', -3.85, 43.7, 3.85, 44.05);
  rect('struct', -4.05, 44.05, 4.05, 44.4);
  {
    let d = '';
    for (let x = -3.7; x <= 3.71; x += 0.25) d += `M${X(x)} ${Y(43.72)}V${Y(43.92)}`;
    pathM('hatch', d);
  }
  // pyramidal cap with standing seams + finial
  pathM('struct', poly([[-3.75, 44.4], [0, 47.6], [3.75, 44.4]], false));
  {
    let d = '';
    for (let x = -3.4; x <= 3.41; x += 0.425) {
      if (Math.abs(x) < 0.05) continue;
      const top = 44.4 + 3.2 * (1 - Math.abs(x) / 3.75);
      d += `M${X(x)} ${Y(44.4)}V${Y(top)}`;
    }
    pathM('hatch', d, ' class="bt-seam"');
  }
  rect('struct', -0.13, 47.6, 0.13, 47.75);
  circle('struct', 0, 47.96, 0.2);
  line('struct', 0, 48.16, 0, 48.8);
  line('detail', -0.22, 48.45, 0.22, 48.45);

  // ---- brick coursing (one path per zone; drawn bottom to top) -------------
  {
    let d = '';
    const course = 0.5;
    const zones = [
      [1.1, 3.35, -W1, -2.25], [1.1, 3.35, 2.25, W1],
      [3.95, 6.3, -W1, -2.0], [3.95, 6.3, 2.0, W1],
    ];
    let row = 0;
    for (let y = 7.25; y < 33.5; y += course, row++) {
      if (y > 19.9 && y < 20.6) continue;
      d += `M${X(-WS)} ${Y(y)}H${X(-PIER)}M${X(PIER)} ${Y(y)}H${X(WS)}`;
      const off = row % 2 ? 0.25 : 0.62;
      d += `M${X(-WS + off)} ${Y(y)}V${Y(y + course)}M${X(PIER + off)} ${Y(y)}V${Y(y + course)}`;
    }
    for (const [y0, y1, x0, x1] of zones) for (let y = y0; y < y1; y += course) d += `M${X(x0)} ${Y(y)}H${X(x1)}`;
    // brick field around the panels (lighter)
    pathM('hatch', d, ' class="bt-brick"');
    let d2 = '';
    for (let y = 7.25; y < 33.5; y += course * 2) {
      if (y > 19.9 && y < 20.6) continue;
      if ((y > 8.0 && y < 19.4) || (y > 21.0 && y < 31.65)) {
        const half = y > 29.8 ? Math.sqrt(Math.max(0, 1.85 ** 2 - (y - 29.8) ** 2)) : 1.85;
        d2 += `M${X(-PIER)} ${Y(y)}H${X(-half)}M${X(half)} ${Y(y)}H${X(PIER)}`;
      } else d2 += `M${X(-PIER)} ${Y(y)}H${X(PIER)}`;
    }
    for (let y = 34.55; y < 38.7; y += course) d2 += `M${X(-WS)} ${Y(y)}H${X(-PIER)}M${X(PIER)} ${Y(y)}H${X(WS)}`;
    pathM('hatch', d2, ' class="bt-brick bt-faint"');
  }

  // ---- entourage: people + trees ------------------------------------------
  const PERSON = [[0, 0.8], [0.04, 0.45], [0.04, 0.08], [0.03, 0], [0.19, 0], [0.13, 0.09], [0.15, 0.48], [0.18, 0.92], [0.18, 1.0],
    [0.19, 1.24], [0.22, 0.86], [0.22, 0.78], [0.28, 0.78], [0.29, 1.1], [0.25, 1.4], [0.07, 1.47], [0.05, 1.54]];
  const person = (x, sc = 1, lean = 0) => {
    const right = PERSON.map(([px, py]) => [x + px * sc + lean * py, py * sc]);
    const left = PERSON.slice().reverse().map(([px, py]) => [x - px * sc + lean * py, py * sc]);
    const d = poly([...right, ...left]);
    G.fills.push(`<path class="bt-person" d="${d}"/>`);
    pathM('ent', d);
    circle('ent', x + lean * 1.64, 1.66 * sc, 0.115 * sc);
  };
  person(-6.2, 1.02);
  person(5.4, 0.95, 0.02);
  person(0.55, 0.9);
  person(-0.35, 0.62); // child walking through the passage

  const scallop = (cx, cy, rx, ry, n) => {
    let d = '';
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2 + 0.2;
      pts.push([X(cx + rx * Math.cos(t)), Y(cy) + ry * U * Math.sin(t)]);
    }
    d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 1; i <= n; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const r = Math.hypot(x1 - x0, y1 - y0) * 0.62;
      d += `A${f(r)} ${f(r)} 0 0 1 ${f(x1)} ${f(y1)}`;
    }
    return d;
  };
  const tree = (x, h, rx, ry) => {
    const trunkTop = h - ry * 1.55;
    pathM('ent', `M${X(x - 0.22)} ${Y(0)}L${X(x - 0.12)} ${Y(trunkTop)}M${X(x + 0.22)} ${Y(0)}L${X(x + 0.12)} ${Y(trunkTop)}`);
    // branches
    const cy = h - ry;
    pathM('ent', `M${X(x)} ${Y(trunkTop)}L${X(x)} ${Y(cy + ry * 0.55)}M${X(x)} ${Y(trunkTop + 0.4)}L${X(x - rx * 0.55)} ${Y(cy + ry * 0.25)}` +
      `M${X(x)} ${Y(trunkTop + 0.9)}L${X(x + rx * 0.6)} ${Y(cy + ry * 0.3)}M${X(x - rx * 0.3)} ${Y(cy)}L${X(x - rx * 0.62)} ${Y(cy - ry * 0.25)}`, ' class="bt-faint"');
    pathM('ent', scallop(x, cy, rx, ry, 15));
    pathM('ent', scallop(x + rx * 0.08, cy + ry * 0.05, rx * 0.7, ry * 0.68, 11), ' class="bt-faint"');
  };
  tree(-15.2, 8.2, 3.4, 2.9);
  tree(11.7, 6.4, 2.2, 2.4);
  tree(15.5, 9.2, 2.8, 3.1);

  // ---- annotation ----------------------------------------------------------
  // overall height dimension
  {
    const dx = 8.8;
    line('annot', 4.4, 0, dx + 0.6, 0);
    line('annot', 0.4, 48.8, dx + 0.6, 48.8);
    line('annot', dx, 0, dx, 21.5);
    line('annot', dx, 27.3, dx, 48.8);
    arrow(dx, 0, 'd'); arrow(dx, 48.8, 'u');
    text(dx + 0.38, 24.4, '48.80 m', 'bt-dim', 'middle', -90);
    text(dx + 1.65, 24.4, "160′-0″", 'bt-dim bt-small', 'middle', -90);
  }
  // chain dimension
  {
    const cx = 6.3;
    const marks = [0, 6.4, 33.6, 39.5, 44.4, 48.8];
    for (let i = 0; i < marks.length; i++) {
      const y = marks[i];
      line('annot', cx - 0.35, y - 0.35, cx + 0.35, y + 0.35); // architectural tick
      if (i > 0) {
        const y0 = marks[i - 1];
        line('annot', cx, y0, cx, y);
        const len = y - y0;
        text(cx - 0.35, (y0 + y) / 2, len.toFixed(1), 'bt-dim bt-small', 'middle', -90);
      }
      if (y > 0 && y < 48.8) line('annot', 4.0, y, cx + 0.6, y);
    }
  }
  // width dimension
  {
    const y = -2.0;
    line('annot', -W0, -0.5, -W0, y - 0.6);
    line('annot', W0, -0.5, W0, y - 0.6);
    line('annot', -W0, y, -1.3, y);
    line('annot', 1.3, y, W0, y);
    arrow(-W0, y, 'l'); arrow(W0, y, 'r');
    text(0, y - 0.32, '7.80 m', 'bt-dim', 'middle');
  }
  // elevation datums (left)
  const datum = (y, label, x = -6.0) => {
    line('annot', x - 0.2, y, -W0 - 0.3, y);
    circle('annot', x - 0.7, y, 0.45);
    G.arrows.push(`<path d="M${X(x - 0.7)} ${Y(y)}V${Y(y + 0.45)}A${0.45 * U} ${0.45 * U} 0 0 1 ${X(x - 0.25)} ${Y(y)}Z"/>`);
    G.arrows.push(`<path d="M${X(x - 0.7)} ${Y(y)}V${Y(y - 0.45)}A${0.45 * U} ${0.45 * U} 0 0 1 ${X(x - 1.15)} ${Y(y)}Z"/>`);
    text(x - 1.45, y + 0.3, label, 'bt-dim', 'end');
  };
  datum(0, 'EL. +0.00', -5.4);
  datum(48.8, 'EL. +48.80', -2.0);

  // leader callouts (left)
  const callout = (ty, label, sub, tx, tyTarget) => {
    const xText = -11.2;
    const knee = -7.4;
    pathM('annot', `M${X(xText + 0.35)} ${Y(ty)}H${X(knee)}L${X(tx)} ${Y(tyTarget)}`);
    G.arrows.push(`<circle cx="${X(tx)}" cy="${Y(tyTarget)}" r="2.1"/>`);
    text(xText, ty - 0.33, label, 'bt-call', 'end');
    if (sub) text(xText, ty - 1.55, sub, 'bt-call bt-sub', 'end');
  };
  callout(46.6, 'PYRAMIDAL CAP', 'STANDING-SEAM COPPER', -1.9, 46.0);
  callout(43.2, 'LIMESTONE CORNICE', 'DENTIL COURSE', -3.95, 44.2);
  callout(40.4, 'BELFRY', 'LOUVRED OPENINGS', -2.35, 41.3);
  callout(36.7, 'CLOCK FACE', 'Ø 3.90 m · EL. +36.60', -1.55, 37.6);
  callout(26.6, 'RECESSED PANEL', null, -1.1, 25.2);
  callout(15.4, 'BRICK PIER', 'RUNNING BOND', -2.95, 14.0);
  callout(10.6, 'ARCHED PASSAGE', 'LIMESTONE VOUSSOIRS', -1.85, 4.4);

  // section-cut symbol through the shaft
  {
    const y = 23.6;
    G.dash.push(`<path class="bt-cut" d="M${X(-5.2)} ${Y(y)}H${X(4.6)}"/>`);
    for (const [x, dir] of [[-5.9, -1], [5.3, 1]]) {
      circle('annot', x, y, 0.72);
      line('annot', x - 0.72, y, x + 0.72, y);
      G.arrows.push(`<path d="${poly([[x - 0.5 * dir * 0 - 0.42, y + 0.68], [x + 0.42, y + 0.68], [x, y + 1.42]])}"/>`);
      G.text.push(`<text class="bt-bubble" x="${X(x)}" y="${Y(y + 0.17)}" text-anchor="middle">A</text>`);
      G.text.push(`<text class="bt-bubble bt-small" x="${X(x)}" y="${Y(y - 0.52)}" text-anchor="middle">A-201</text>`);
    }
  }

  // drawing title
  {
    const y = -4.6;
    circle('annot', -11.4, y, 1.15);
    line('annot', -12.55, y, -10.25, y);
    G.text.push(`<text class="bt-bubble" x="${X(-11.4)}" y="${Y(y + 0.2)}" text-anchor="middle">1</text>`);
    G.text.push(`<text class="bt-bubble bt-small" x="${X(-11.4)}" y="${Y(y - 0.75)}" text-anchor="middle">A-101</text>`);
    line('annot', -9.8, y - 0.2, 9.0, y - 0.2);
    text(-9.8, y + 0.25, 'SOUTH ELEVATION — PURDUE BELL TOWER', 'bt-title');
    text(-9.8, y - 1.25, 'SCALE 1:200 · BRICK & INDIANA LIMESTONE · DED. 1995', 'bt-dim bt-small');
  }

  // clock hands (updated live)
  const hands = `<g class="bt-hands" id="bt-hands">
    <line id="bt-hour" x1="${X(CX)}" y1="${Y(CY - 0.18)}" x2="${X(CX)}" y2="${Y(CY + 0.95)}"/>
    <line id="bt-min" x1="${X(CX)}" y1="${Y(CY - 0.24)}" x2="${X(CX)}" y2="${Y(CY + 1.45)}"/>
    <circle cx="${X(CX)}" cy="${Y(CY)}" r="1"/>
  </g>`;

  const grp = (cls, arr, delay, dur) => `<g class="bt-g ${cls}" style="--d:${delay}s;--t:${dur}s">${arr.join('')}</g>`;
  return `<svg class="bt-svg" viewBox="-250 -515 500 575" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Line drawing: south elevation of the Purdue Bell Tower" xmlns="http://www.w3.org/2000/svg">
  <g class="bt-fills">${G.fills.join('')}</g>
  ${grp('bt-ground', G.ground, 0, 0.9)}
  ${grp('bt-struct', G.struct, 0.25, 1.35)}
  ${grp('bt-detail', G.detail, 0.75, 1.2)}
  ${grp('bt-hatch', G.hatch, 1.05, 1.15)}
  ${grp('bt-clock', G.clock, 1.2, 0.9)}
  ${grp('bt-ent', G.ent, 1.0, 1.1)}
  ${grp('bt-annot', G.annot, 1.45, 0.95)}
  <g class="bt-fade bt-dash" style="--d:1.8s">${G.dash.join('')}</g>
  <g class="bt-fade bt-arrows" style="--d:1.9s">${G.arrows.join('')}</g>
  <g class="bt-fade bt-text" style="--d:1.95s">${G.text.join('')}</g>
  <g class="bt-fade" style="--d:2.1s">${hands}</g>
</svg>`;
}

/** Points the clock hands at the given time. */
export function setBellClock(svgRoot, h, m, s) {
  if (!svgRoot) return;
  const hr = svgRoot.querySelector('#bt-hour'), mn = svgRoot.querySelector('#bt-min');
  if (!hr || !mn) return;
  const cx = X(CLOCK.cx), cy = Y(CLOCK.cy);
  hr.setAttribute('transform', `rotate(${f(((h % 12) + m / 60) * 30)} ${cx} ${cy})`);
  mn.setAttribute('transform', `rotate(${f((m + s / 60) * 6)} ${cx} ${cy})`);
}
