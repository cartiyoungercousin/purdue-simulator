// The drawn icon set. Everything is ink outline + flat paint on a 48 × 48 card, like a sheet of stickers, so one
// icon always looks like it belongs next to the next. Colours are the campus ones: old gold, coal black, brick,
// limestone, lawn green, winter sky.

const INK = '#241e19', GOLD = '#cfb991', RUSH = '#e2b21f', DEEP = '#9a7a3f', COAL = '#2d2823', CREAM = '#fbf6ea', BRICK = '#a9513a',
  BRICKD = '#83392a', STONE = '#ddd2ba', LAWN = '#6d8f47', LAWND = '#4c6b33', SKY = '#8fc0da', SKYD = '#4f87a8', DENIM = '#3d5f8a', FIRE = '#ee7d2b', SKIN = '#dba67c', STEEL = '#8f9499';

const svg = (body, vb = '0 0 48 48', cls = '') => `<svg class="pu-i${cls ? ' ' + cls : ''}" viewBox="${vb}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
/** path with fill (outlined) */
const p = (d, f = 'none', x = '') => `<path d="${d}" fill="${f}" ${x}/>`;
/** painted shape without outline: shading, highlights */
const q = (d, f, o = 1) => `<path d="${d}" fill="${f}" stroke="none"${o < 1 ? ` opacity="${o}"` : ''}/>`;
const c = (x, y, r, f = 'none', e = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${e}/>`;
const r = (x, y, w, h, rx, f = 'none', e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" ${e}/>`;
const l = (d, col = INK, w = 1.7, e = '') => `<path d="${d}" stroke="${col}" stroke-width="${w}" ${e}/>`;
const NS = 'stroke="none"';

// ------------------------------------------------------------------ the Boilermaker Special
const wheel = (x, y, R) => c(x, y, R, COAL) + c(x, y, R * 0.72, GOLD, `stroke-width="1"`) + [0, 45, 90, 135].map((a) => { const s = Math.sin(a * Math.PI / 180) * R * 0.7, k = Math.cos(a * Math.PI / 180) * R * 0.7; return l(`M${(x - s).toFixed(1)} ${(y - k).toFixed(1)}L${(x + s).toFixed(1)} ${(y + k).toFixed(1)}`, COAL, 1.1); }).join('') + c(x, y, R * 0.24, RUSH, 'stroke-width=".8"');
const LOCO = `${q('M6 52 H116', INK)}
${p('M4 47 L17 32 H26 V47 Z', GOLD)}${l('M9 47 L18 34 M14.5 47 L20.5 34 M20 47 V34', INK, 1.1)}
${r(18, 28, 88, 7, 1.5, BRICKD)}${q('M19 29 H105 V30.6 H19 Z', '#fff', 0.25)}
${p('M24 12 H70 V31 H24 Q20 31 20 21.500 Q20 12 24 12 Z', COAL)}${q('M24 14 H69 V17 H23 Q23 14.500 24 14 Z', '#fff', 0.28)}
${l('M31 12 V31 M44 12 V31 M57 12 V31', GOLD, 1.8)}
${p('M27 12 L25 3 H37 L35 12 Z', COAL)}${r(23.500, 0.800, 15, 3.200, 1.400, RUSH)}
${p('M46 12 Q46 6.500 50.500 6.500 Q55 6.500 55 12 Z', RUSH)}${p('M60 12 V9 Q60 7.500 61.500 7.500 H64 V12 Z', COAL)}
${l('M39.500 12 V6 H44 V12', INK, 1.3)}${p('M39.800 10 Q41.700 3.500 43.700 10 Z', RUSH, 'stroke-width="1.1"')}
${c(18.500, 17, 5, CREAM)}${c(18.500, 17, 2.600, '#ffe27a', 'stroke-width="1"')}
${r(70, 6, 34, 27, 1.500, COAL)}${r(67, 2.600, 40, 4.800, 2, RUSH)}
${r(75, 11, 10.500, 9, 1, SKY)}${r(89, 11, 10.500, 9, 1, SKY)}${q('M76 18 L82 12 H84 L77 19.200 Z M90 18 L96 12 H98 L91 19.200 Z', '#fff', 0.55)}
${r(73.500, 23, 27.500, 7.400, 1, GOLD, 'stroke-width="1"')}
<text x="87.200" y="29" text-anchor="middle" font-family="Graduate, Rockwell, serif" font-size="6.400" fill="${INK}" stroke="none">PURDUE</text>
${wheel(32, 42, 7.5)}${wheel(52, 42, 7.5)}${wheel(76, 43.5, 6)}${wheel(95, 43.5, 6)}
${l('M32 44.500 H52', RUSH, 2.4)}${l('M32 44.500 H52', INK, 0.7)}`;
export const TRAIN_ICON = svg(LOCO, '0 -2 120 54', 'pu-ico-train');

// ------------------------------------------------------------------ ways to get around
export const MODE_ICONS = {
  walk: svg(`${p('M6 34 V13 q0-2 2-2 h9.500 q2 0 2.500 2 l1.500 5.500 q1.200 4 6 5.300 l9.500 2.600 q6 1.700 6 7.600 z', COAL)}${q('M8 13 h3 v20 h-3z', '#fff', 0.14)}
    ${p('M33 26.400 l4 1.100 q6 1.700 6 6.900 H30.500 q-.4-5 2.500-8z', CREAM)}${p('M4.500 34 H43.500 q1.500 0 1.500 2 v2 q0 2.500-2.500 2.500 H7 q-3 0-3-3 v-2.500 q0-1 .5-1z', CREAM)}${l('M5 37.300 H44.500', RUSH, 1.8)}
    ${l('M18.500 15.500 l5-1.800 M19.800 19.200 l5-2 M22.500 22.600 l4.400-2.800 M26.400 24.600 l3.400-3.600', CREAM, 1.9)}${c(12.500, 20, 4.200, RUSH)}${l('M10.700 20.200 l1.500 1.500 l2.500-3', INK, 1.4)}${l('M6 28.500 q7 1.500 10 5.500', GOLD, 1.3)}`),
  jetpack: svg(`${q('M10.500 36 h9 q.5 5-4.500 11 q-5-6-4.500-11z M28.500 36 h9 q.5 5-4.500 11 q-5-6-4.500-11z', FIRE)}${q('M12.800 36 h4.400 q0 4-2.200 7 q-2.200-3-2.200-7z M30.800 36 h4.400 q0 4-2.200 7 q-2.200-3-2.200-7z', '#ffe27a')}
    ${r(19, 12, 10, 13, 2, COAL)}${c(24, 16.500, 2.300, '#7fc46a', 'stroke-width="1.1"')}${l('M21.500 21.500 h5', GOLD, 1.4)}
    ${r(8.500, 6, 13, 25, 6.300, RUSH)}${r(26.500, 6, 13, 25, 6.300, RUSH)}${q('M8.500 20 h13 v4 h-13z M26.500 20 h13 v4 h-13z', COAL)}${q('M11 12 q0-3 2.200-3.600 v9 h-2.200z M29 12 q0-3 2.200-3.600 v9 H29z', '#fff', 0.6)}
    ${p('M11 31 h8 l2 5 h-12z M29 31 h8 l2 5 h-12z', STEEL)}${l('M13 6 q2-3.500 4 0 M31 6 q2-3.500 4 0', INK, 1.5)}`),
  glider: svg(`${p('M24 5 L46 24 Q35 20 24 25 Q13 20 2 24 Z', RUSH)}${q('M24 5 L33.500 21.300 Q28 21.500 24 25 Q20 21.500 14.500 21.300 Z', COAL)}${q('M24 5 L20 14 L6 22.500 Z', '#fff', 0.35)}${l('M24 5 V25 M24 5 L14.500 21.300 M24 5 L33.500 21.300', INK, 1.2)}
    ${p('M24 26 L16 40 H32 Z', 'none', 'stroke-width="1.6"')}${l('M10 36.500 q8-4.500 17-2', DENIM, 5.4)}${l('M10 36.500 q8-4.500 17-2', INK, 0)}${l('M25 35 l7 3', BRICK, 3)}${c(31.500, 33, 3.200, SKIN, 'stroke-width="1.3"')}${q('M28.300 32.500 a3.200 3.200 0 0 1 6.400 0z', COAL)}`),
  board: svg(`<g transform="rotate(-27 24 24)">${r(8.500, 11.500, 7, 25, 2.500, CREAM)}${r(32.500, 11.500, 7, 25, 2.500, CREAM)}${l('M12 14 V34 M36 14 V34', RUSH, 1.6)}${r(2.500, 15.500, 43, 17, 8.500, COAL)}
    ${q('M18 16.300 h12 l-4 15.400 h-12z', RUSH)}${q('M31.500 16.300 h2.200 l-4 15.400 h-2.200z', CREAM)}${q('M9 18 H39 q3 0 4 2.500 q-2-1-4-1 H9 q-2 0-4 1 q1-2.500 4-2.500z', '#fff', 0.22)}${[[8, 21], [11.500, 21], [8, 27], [11.500, 27], [36.500, 21], [40, 21], [36.500, 27], [40, 27]].map(([x, y]) => c(x, y, 0.9, STONE, NS)).join('')}</g>`),
  plane: svg(`${p('M3 14 h5.500 l6 7.500 L22 19 q3-6.500 9.500-6.500 q4.500 0 6.500 6 q6 .7 6.300 4.700 q0 4.300-6 5.300 L18 31 Q8 29.500 3 14z', CREAM)}${p('M24 19 q2.500-4.300 7.500-4.300 q2.800 0 4.300 4z', SKY)}${l('M30 14.800 V18.800', INK, 1.1)}
    ${q('M9.500 21.500 Q24 26 44 23 q0 2.300-2 3.500 Q24 29 12 25.500z', RUSH)}${q('M12 25.500 Q24 29 42 26.500 l-3 1.500 L18 30.200 Q14.500 29.500 12 25.500z', COAL)}${p('M20 26.500 h14 l-9 8.500 h-11z', GOLD)}${q('M21 27.500 h4 l-7 6.500 h-2.500z', '#fff', 0.4)}
    ${p('M3 14 h5.500 l4 5 -5 .5z', COAL)}${l('M35 28.500 l1.500 5 M22 35 v2', INK, 1.4)}${c(37, 35.500, 2.600, COAL)}${c(22, 38.500, 2.300, COAL)}<ellipse cx="45" cy="23.500" rx="1.500" ry="10" fill="${SKY}" opacity=".7" stroke-width="1"/>${c(44.500, 23.500, 1.700, RUSH, 'stroke-width="1.1"')}`),
  bike: svg(`${[11.500, 36.500].map((x) => c(x, 31, 9.300, 'none', 'stroke-width="3"') + c(x, 31, 9.300, 'none', `stroke="${STONE}" stroke-width=".8"`) + [0, 30, 60, 90, 120, 150].map((a) => { const s = Math.sin(a * 0.01745) * 8, k = Math.cos(a * 0.01745) * 8; return l(`M${(x - s).toFixed(1)} ${(31 - k).toFixed(1)}L${(x + s).toFixed(1)} ${(31 + k).toFixed(1)}`, STEEL, 0.7); }).join('')).join('')}
    ${l('M11.500 31 L18.500 17.500 H32 L36.500 31 M18.500 17.500 L23.500 31 L32 17.500 M11.500 31 H23.500', INK, 5)}${l('M11.500 31 L18.500 17.500 H32 L36.500 31 M18.500 17.500 L23.500 31 L32 17.500 M11.500 31 H23.500', RUSH, 2.6)}
    ${l('M18.500 17.500 L17.300 13.500 M32 17.500 L30.800 12.500 q0-2 2-2 h4', INK, 2)}${p('M12.500 12 h9.500 q0 2.500-3 2.500 h-3.500 q-3 0-3-2.500z', COAL)}${c(23.500, 31, 3.300, COAL)}${c(23.500, 31, 1.200, GOLD, NS)}${l('M23.500 31 l3 4.800 h2.500', INK, 1.7)}${r(33.500, 14, 9, 6.500, 1.500, BRICK, 'stroke-width="1.3"')}${l('M36.500 14 v6.500 M39.500 14 v6.500 M33.500 17.200 h9', INK, 0.8)}`),
  scooter: svg(`${l('M33 9 L37.500 36', INK, 5.600)}${l('M33 9 L37.500 36', '#2fa59b', 3)}${l('M27 8.500 h11', INK, 4)}${l('M27 8.500 h2.500 M35.500 8.500 h2.500', RUSH, 2)}${c(35.500, 15.500, 2.500, '#ffe27a')}
    ${p('M9 32.500 H30 q3 0 5-2.500 l1.500 3 q-2.500 4-6.500 4 H9z', COAL)}${l('M11 34 H30', RUSH, 1.4)}${p('M3 33.500 q1-5.500 7-5.500 l1.500 4.500z', '#2fa59b')}${c(9.500, 38, 4.600, COAL)}${c(9.500, 38, 1.700, STONE, NS)}${c(38, 38, 4.600, COAL)}${c(38, 38, 1.700, STONE, NS)}${l('M20 23 l-4 0 M22 27 h-7 M24 19 h-5', SKYD, 1.5)}`),
};

// ------------------------------------------------------------------ weather + seasons
const cloud = (f, dy = 0, s = STONE) => p(`M12 ${32 + dy} h24 a7.500 7.500 0 0 0 1-15 a11 11 0 0 0-21-2 a8.600 8.600 0 0 0-4 17z`, f) + q(`M12 ${31 + dy} h24 a6.500 6.500 0 0 0 6-4 q-15 2.500-36-1 q1.500 4.500 6 5z`, s, 0.75) + q(`M17.500 ${15.500 + dy} q3-5 8.500-5 q-5 2-6.500 6z`, '#fff', 0.8);
const rays = (x, y, a, b, n = 8) => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2, w = 0.2, P = (R, o) => `${(x + Math.sin(t + o) * R).toFixed(1)} ${(y - Math.cos(t + o) * R).toFixed(1)}`; return p(`M${P(a, -w)}L${P(b, 0)}L${P(a, w)}Z`, i % 2 ? FIRE : RUSH, 'stroke-width="1.2"'); }).join('');
const drop = (x, y) => p(`M${x} ${y} q3.200 4.200 0 6.400 q-3.200-2.200 0-6.400z`, SKYD, 'stroke-width="1.1"');
const flake = (x, y, s = 3) => l(`M${x - s} ${y} h${2 * s} M${x - s / 2} ${y - s * 0.87} l${s} ${s * 1.74} M${x + s / 2} ${y - s * 0.87} l${-s} ${s * 1.74}`, SKYD, 1.4);
const tower = (x, y, k = 1, f = BRICK) => `<g transform="translate(${x} ${y}) scale(${k})">${p('M-6 42 V14 H6 V42Z', f)}${q('M2.500 14 H6 V42 H2.500Z', BRICKD, 0.55)}${p('M-7 14 V11.500 H7 V14Z', STONE)}${p('M-5.500 11.500 V3 H5.500 V11.500Z', STONE)}${p('M-3 11.500 V7 a3 3 0 0 1 6 0 V11.500Z', COAL, 'stroke-width="1.1"')}${c(0, 9, 1.500, RUSH, 'stroke-width=".8"')}${p('M-7 3 L0-4 L7 3Z', '#5f7f78')}${l('M0-4 V-8', INK, 1.5)}${c(0, 20, 3.200, CREAM, 'stroke-width="1.2"')}${l('M0 18 V20 L1.500 21', INK, 1)}</g>`;
const WX = {
  clear: rays(24, 24, 13, 21, 12) + c(24, 24, 10.500, '#ffcf46') + q('M16.500 21 a8 8 0 0 1 8-6 q-5 2-6 7z', '#fff', 0.75),
  cloudy: rays(32, 15, 8.500, 14, 10) + c(32, 15, 7, '#ffcf46') + cloud('#f5f3ec', 6),
  rain: cloud('#cdd6db', -3, '#9fb0ba') + drop(15, 33) + drop(24, 36) + drop(33, 33),
  snow: cloud('#eef3f6', -4, '#c5d4dc') + flake(14, 35) + flake(24, 40) + flake(34, 35),
  storm: cloud('#7d8794', -4, '#59626e') + p('M26 25 L17 37 H23.500 L20 46 L32 33 H25.500 L29.500 25Z', RUSH),
  fog: tower(24, 8, 0.9) + q('M2 26 H46 V31 H2Z M0 35 H48 V42 H0Z', '#eef1f0', 0.88) + l('M4 24 q5-3 10 0 t10 0 t10 0 t10 0 M2 33 q5-3 10 0 t10 0 t10 0 t10 0 M6 43 q5-3 10 0 t10 0 t10 0', STEEL, 1.7),
  live: p('M5 11 Q24 2 43 11 V39 Q24 47 5 39Z', CREAM) + q('M7 13 Q24 5 41 13 V25 H7Z', SKY) + c(30, 17, 4.500, '#ffcf46', 'stroke-width="1.2"') + q('M7 25 q8-5 16-1 q9-6 18 0 V38 Q24 45 7 38Z', LAWN) + tower(16, 14.500, 0.500) + l('M24 5 V44 M5 25 H43', INK, 1.4),
};
export function weatherIcon(kind) { return svg(WX[kind] || WX.cloudy, '0 0 48 48', 'pu-ico-wx'); }

export const SEASON_ICONS = {
  live: svg(`${r(6, 9, 36, 33, 3, CREAM)}${q('M6.800 11 q0-1.200 1.200-1.200 h32 q1.200 0 1.200 1.200 v7.200 H6.800z', BRICK)}${l('M6 18.500 H42 M14 5.500 V12 M34 5.500 V12', INK, 2)}${[0, 1, 2].map((j) => [0, 1, 2, 3].map((i) => r(10.500 + i * 7.300, 22.500 + j * 6, 4.600, 3.800, 0.6, i === 2 && j === 1 ? RUSH : STONE, 'stroke-width=".8"')).join('')).join('')}${l('M23 26.500 q5-3 8 1 q1 5-4 5 q-5-1-3.500-5', BRICKD, 1.4)}`),
  spring: svg(`${l('M5 43 Q18 34 25 22 Q29 14 41 7 M22 27 Q31 27 39 31 M17 33 Q12 28 9 19', '#6b4a35', 3)}${[[41, 9, 1], [31, 15, 1.1], [38, 31, 1.1], [28, 27, 0.9], [10, 20, 1.15], [20, 31, 0.8], [23, 12, 0.75]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-3.600" rx="2.500" ry="3.300" transform="rotate(${a})" fill="#d877a8" stroke-width="1"/>`).join('')}${c(0, 0, 1.500, '#ffe27a', 'stroke-width=".8"')}</g>`).join('')}`),
  summer: svg(`${p('M24 3 Q34 12 33 27 Q32 37 24 41 Q16 37 15 27 Q14 12 24 3Z', '#f6cb3d')}${[0, 1, 2, 3, 4, 5].map((j) => [0, 1, 2].map((i) => c(19.500 + i * 4.500, 11 + j * 4.900, 1.900, '#ffe27a', 'stroke-width=".8"')).join('')).join('')}${p('M24 44 Q8 42 7 21 Q15 25 19 33 Q21 38 24 44Z', LAWN)}${p('M24 44 Q40 42 41 21 Q33 25 29 33 Q27 38 24 44Z', LAWND)}${l('M10 26 Q14 36 22 42 M38 26 Q34 36 26 42', INK, 1)}`),
  autumn: svg(`${p('M24 4 Q29 6 28 11 Q34 8 36 13 Q35 17 31 18 Q39 17 41 22 Q39 28 32 26 Q38 30 35 35 Q29 36 25.500 31 L24 44 L22.500 31 Q19 36 13 35 Q10 30 16 26 Q9 28 7 22 Q9 17 17 18 Q13 17 12 13 Q14 8 20 11 Q19 6 24 4Z', FIRE)}${q('M24 6 Q27.500 7 26.500 13 Q33 10 34.500 13.500 Q33 16.500 26 18 Q37 18 39 22 Q36 26 26 23 Q34 30 33.500 33.500 Q28 34 24 27Z', RUSH, 0.65)}${l('M24 10 V44 M24 19 L32 13.500 M24 19 L16 13.500 M24 25 L36 22 M24 25 L12 22 M24 30 L31 33 M24 30 L17 33', BRICKD, 1.2)}`),
  winter: svg(`${q('M2 40 Q24 34 46 40 V46 H2Z', '#d5e6ee')}${c(24, 34, 9.500, '#fdfefe')}${c(24, 19.500, 7, '#fdfefe')}${q('M29 27 q5 6 1 15 q6-2 4-10z', SKY, 0.6)}${p('M17.500 13.500 h13 M19.500 13.500 V5.500 h9 V13.500', COAL)}${q('M20.300 10.500 h7.400 v2.200 h-7.400z', RUSH)}${c(21.500, 18.500, 1, INK, NS)}${c(26.500, 18.500, 1, INK, NS)}${p('M24 20.500 l7 1.500 -7 1z', FIRE, 'stroke-width="1"')}${l('M17.500 25.500 Q24 29.500 30.500 25.500', RUSH, 3.400)}${l('M28 27 l1.500 6', RUSH, 3.400)}${l('M15 32 L6 25 M7.500 28.500 L4.500 28 M33 32 L42 26 M41 29.500 l3.500-.5', '#6b4a35', 1.8)}${c(24, 33, 1, INK, NS)}${c(24, 38, 1, INK, NS)}`),
};

/** Map a free-text weather description to an icon kind. */
export function weatherKind(text) {
  const t = String(text || '').toLowerCase();
  if (/snow|sleet|flurr|ice/.test(t)) return 'snow';
  if (/storm|thunder|lightning/.test(t)) return 'storm';
  if (/rain|drizzle|shower/.test(t)) return 'rain';
  if (/fog|mist|haze|smoke/.test(t)) return 'fog';
  if (/cloud|overcast/.test(t)) return 'cloudy';
  if (/clear|sun|fair/.test(t)) return 'clear';
  return 'cloudy';
}

// ------------------------------------------------------------------ places, menu, messages
export const ICONS = {
  tower: svg(q('M3 43 Q24 38 45 43 V46 H3Z', LAWN) + tower(24, 9, 0.840) + q('M8 40 q2-7 6 0z M34 41 q3-9 7 0z', LAWND)),
  signpost: svg(`${r(21.500, 5, 5, 40, 1, '#8a6240')}${q('M24.500 6 h1.500 v38 h-1.500z', '#5e402a', 0.6)}${p('M10 8 H38 L44 13 L38 18 H10Z', RUSH)}${p('M38 21 H11 L5 26 L11 31 H38Z', COAL)}${l('M15 13 H33', INK, 2)}${l('M16 26 H33', GOLD, 2)}${q('M11 9 H37.500 l1.500 1.300 H11z', '#fff', 0.45)}${q('M9 45 q15-6 30 0z', LAWN)}`),
  jacket: svg(`${p('M17 7 L8 12 L3 34 L9 36 L12 24 V43 H36 V24 L39 36 L45 34 L40 12 L31 7 Q24 13 17 7Z', COAL)}${p('M8 12 L3 34 L9 36 L13.500 17Z M40 12 L45 34 L39 36 L34.500 17Z', GOLD)}${p('M17 7 Q24 13 31 7 L28.500 5 Q24 8 19.500 5Z', RUSH)}${l('M24 11 V43', CREAM, 1.300)}${r(12, 39.500, 24, 3.500, 0.500, RUSH, 'stroke-width="1.200"')}${l('M3.600 31 l6 2 M44.400 31 l-6 2', INK, 1.300)}${[17, 23, 29, 35].map((y) => c(25.500, y, 0.900, RUSH, NS)).join('')}<text x="18.300" y="25" text-anchor="middle" font-family="Graduate, serif" font-size="9.500" fill="${GOLD}" stroke="none">69</text>`),
  wrench: svg(`${p('M8 40 Q5 37 8 34 L24 19 Q21 9 30 5 Q34 4 37 5 L31 11 L33 16 L38 18 L44 12 Q45 21 38 24 Q34 26 30 25 L14 41 Q11 43 8 40Z', STEEL)}${q('M10 35.500 L26 20.500 L28 22 L12 37.500Z', '#fff', 0.5)}${c(11.500, 37, 1.600, INK, NS)}<g transform="translate(33 35)">${Array.from({ length: 8 }, (_, i) => `<rect x="-2" y="-10.500" width="4" height="5" rx="1" transform="rotate(${i * 45})" fill="${RUSH}" stroke-width="1.400"/>`).join('')}${c(0, 0, 7.300, RUSH)}${c(0, 0, 2.900, CREAM)}${l('M-5-2 a5.500 5.500 0 0 1 4-3.300', '#fff', 1.500)}</g>`),
  keys: svg(`${[[17, 5, 'W'], [3.500, 20, 'A'], [17, 20, 'S'], [30.500, 20, 'D']].map(([x, y, t], i) => r(x, y + 1.500, 13, 13, 2.500, i ? STONE : DEEP) + r(x + 1, y, 11, 10.500, 2, i ? CREAM : RUSH, 'stroke-width="1.300"') + `<text x="${x + 6.500}" y="${y + 8.300}" text-anchor="middle" font-family="Overpass, sans-serif" font-weight="800" font-size="8" fill="${INK}" stroke="none">${t}</text>`).join('')}${r(8, 37, 32, 7.500, 2.500, STONE)}${r(9.500, 36, 29, 5.500, 2, CREAM, 'stroke-width="1.300"')}`),
  bell: svg(`${p('M22 5 a2 2 0 0 1 4 0 v3 h-4z', DEEP)}${p('M24 7 Q35 8 35 22 Q35 31 40 36 H8 Q13 31 13 22 Q13 8 24 7Z', RUSH)}${q('M17 20 Q17 12 22 10 Q19 18 19.500 30 H15.500 Q17 26 17 20Z', '#fff', 0.55)}${p('M7 36 H41 V39 H7Z', GOLD)}${p('M20.500 39 a3.500 3.500 0 0 0 7 0z', COAL)}${l('M5 14 q-3 5-1 10 M43 14 q3 5 1 10', DEEP, 1.800)}`),
  football: svg(`<g transform="rotate(-32 24 24)">${p('M3 24 Q12 9 24 9 Q36 9 45 24 Q36 39 24 39 Q12 39 3 24Z', '#8d4f2c')}${q('M8 21 Q15 12 26 12 Q18 14 12 22Z', '#fff', 0.28)}${l('M10.500 16 Q14 24 10.500 32 M37.500 16 Q34 24 37.500 32', CREAM, 2.600)}${l('M17 24 H31 M19.500 21 v6 M24 21 v6 M28.500 21 v6', CREAM, 1.900)}</g>`),
  basketball: svg(`${c(24, 24, 18, FIRE)}${q('M10 19 Q13 9 23 8 Q15 12 13 21Z', '#fff', 0.4)}${l('M24 6 V42 M6 24 H42 M11 11.500 Q21 24 11 36.500 M37 11.500 Q27 24 37 36.500', INK, 1.600)}`),
  book: svg(`${p('M5 11 Q15 6 24 12 Q33 6 43 11 V38 Q33 33 24 39 Q15 33 5 38Z', BRICK)}${p('M8 10 Q16 7 24 13 V36 Q16 31 8 34Z M40 10 Q32 7 24 13 V36 Q32 31 40 34Z', CREAM)}${l('M11.500 16 q5-1 9 1.500 M11.500 20.500 q5-1 9 1.500 M11.500 25 q5-1 9 1.500 M27.500 17.500 q4-2.500 9-1.500 M27.500 22 q4-2.500 9-1.500', STEEL, 1.300)}${p('M30 9 V27 l3-2.500 3 2.500 V8.700Z', RUSH, 'stroke-width="1.200"')}`),
  dorm: svg(`${p('M6 43 V18 L24 7 L42 18 V43Z', BRICK)}${p('M3 19.500 L24 6 L45 19.500 L43 22 L24 10 L5 22Z', '#5b5048')}${[[12, 23], [21, 23], [30, 23], [12, 32], [30, 32]].map(([x, y], i) => r(x, y, 6, 6.500, 0.500, i === 1 || i === 3 ? '#ffe27a' : SKY, 'stroke-width="1.200"') + l(`M${x + 3} ${y} v6.500`, INK, 0.900)).join('')}${p('M20.500 43 V34 a3.500 3.500 0 0 1 7 0 V43Z', COAL)}${q('M3 43 H45 V46 H3Z', LAWN)}`),
  flask: svg(`${p('M19 5 H29 V8 H27.500 V18 L39 38 Q41 43 35 43 H13 Q7 43 9 38 L20.500 18 V8 H19Z', CREAM)}${q('M15.500 28.500 H32.500 L38 38.500 Q39.200 42 35 42 H13 Q8.800 42 10 38.500Z', '#7fb95a')}${c(19, 35, 2.200, '#fff', `${NS} opacity=".7"`)}${c(27, 32.500, 1.500, '#fff', `${NS} opacity=".7"`)}${c(28, 38, 1.800, '#fff', `${NS} opacity=".7"`)}${l('M22.500 9 V18', '#fff', 1.500)}${l('M31 21 l3-1 M33 24.500 l3-1', STEEL, 1.300)}`),
  gear: svg(`<g transform="translate(20 21)">${Array.from({ length: 10 }, (_, i) => `<rect x="-2.600" y="-17" width="5.200" height="7" rx="1.200" transform="rotate(${i * 36})" fill="${GOLD}"/>`).join('')}${c(0, 0, 13, GOLD)}${c(0, 0, 13, 'none', `stroke="${GOLD}" stroke-width="0"`)}${c(0, 0, 5, CREAM)}${l('M-9-4 a10 10 0 0 1 7-6', '#fff', 2)}</g><g transform="translate(36 36)">${Array.from({ length: 8 }, (_, i) => `<rect x="-1.700" y="-10" width="3.400" height="4.500" rx=".8" transform="rotate(${i * 45})" fill="${STEEL}" stroke-width="1.400"/>`).join('')}${c(0, 0, 7, STEEL)}${c(0, 0, 2.500, CREAM)}</g>`),
  laptop: svg(`${r(8, 9, 32, 23, 2.500, COAL)}${r(11, 12, 26, 17, 1, '#1d3b34', 'stroke-width="1.100"')}${l('M14 16 h7 M16.500 19.500 h10 M16.500 23 h6 M14 26.200 h3', '#8fe0a0', 1.500)}${l('M29 16 h4 M28 19.500 h2', RUSH, 1.500)}${p('M4 34 H44 L46 39 Q46 41 44 41 H4 Q2 41 2 39Z', STONE)}${r(19, 35.500, 10, 2.500, 0.800, STEEL, 'stroke-width="1"')}`),
  music: svg(`${p('M18 34 V10 L39 6 V30', 'none', 'stroke-width="3.200"')}${p('M18 10 L39 6 V13 L18 17Z', BRICK)}<ellipse cx="13" cy="35" rx="6" ry="4.600" fill="${RUSH}" transform="rotate(-18 13 35)"/><ellipse cx="34" cy="31" rx="6" ry="4.600" fill="${RUSH}" transform="rotate(-18 34 31)"/>${l('M6 13 q3-3 5 0 t5 0', GOLD, 1.800)}`),
  drum: svg(`${p('M6 17 V33 Q6 41 24 41 Q42 41 42 33 V17Z', COAL)}${l('M7 20 L14 38 L20 22 L27 40 L33 22 L38 37 L41 20', GOLD, 1.700)}<ellipse cx="24" cy="17" rx="18" ry="7" fill="${CREAM}"/><ellipse cx="24" cy="17" rx="18" ry="7" fill="none" stroke="${RUSH}" stroke-width="2.600"/><ellipse cx="24" cy="17" rx="19.300" ry="8.200" fill="none" stroke-width="1.300"/>${l('M21 16 L41 5', '#8a6240', 2.600)}${c(20.500, 16.200, 2.300, STONE, 'stroke-width="1.200"')}${l('M27 17.500 L8 4', '#8a6240', 2.600)}${c(27.500, 17.800, 2.300, STONE, 'stroke-width="1.200"')}`),
  fountain: svg(`${p('M4 34 H44 L40 42 H8Z', STONE)}<ellipse cx="24" cy="34" rx="20" ry="4.500" fill="${SKY}"/>${p('M20 34 L22 9 H26 L28 34Z', '#cfc7b6')}${l('M24 9 Q22 2 14 7 Q9 12 9 30 M24 9 Q26 2 34 7 Q39 12 39 30 M24 8 Q19 6 16.500 14 Q15 20 15 31 M24 8 Q29 6 31.500 14 Q33 20 33 31', SKYD, 2)}${c(6, 27, 1.300, SKY, 'stroke-width=".9"')}${c(42, 26, 1.300, SKY, 'stroke-width=".9"')}`),
  tree: svg(`${p('M21 44 L22 30 H26 L27.500 44Z', '#7a5338')}${p('M24 4 Q32 3 34 10 Q43 11 42 20 Q43 29 33 30 Q28 34 24 31 Q19 34 14 30 Q5 29 6 20 Q5 11 14 10 Q16 3 24 4Z', LAWN)}${q('M34 11 Q42 13 41 20 Q41 28 33 29 Q28 32 24 30 Q36 25 34 11Z', LAWND, 0.8)}${l('M14 17 q2-3 5-1 M24 12 q3-2 5 1 M17 24 q3-2 5 0', LAWND, 1.500)}`),
  food: svg(`${p('M4 25 H44 Q43 38 31 41 H17 Q5 38 4 25Z', CREAM)}${q('M30 40 Q41 36 42.500 26.500 H37 Q37 36 30 40Z', STONE)}${l('M8 30 Q24 34 40 30', RUSH, 2)}${p('M8 25 Q8 17 15 18 Q18 11 24 15 Q31 10 34 18 Q41 17 40 25Z', '#e8a24c')}${l('M16 21 q2 1.500 4 0 M26 19 q2 1.500 4 0 M21 23 h3', BRICKD, 1.400)}${l('M17 11 q-3-3 0-6 M25 9 q-3-3 0-6 M32 11 q-3-3 0-6', STEEL, 1.600)}`),
  cup: svg(`${p('M12 15 H36 L33 43 H15Z', CREAM)}${p('M13.200 23 H34.800 L33.800 33 H14.200Z', DEEP)}${c(24, 28, 3.300, GOLD, 'stroke-width="1.100"')}${p('M10 10.500 H38 V15 H10Z', COAL)}${p('M13 6.500 H35 L36.500 10.500 H11.500Z', COAL)}${l('M20 3.500 q2-2 4 0 t4 0', STEEL, 1.500)}`),
  bag: svg(`${p('M9 15 H39 L42 43 H6Z', COAL)}${l('M17 19 V12 a7 7 0 0 1 14 0 V19', GOLD, 2.600)}${q('M10 16.500 H14 L11 41.500 H8Z', '#fff', 0.18)}${p('M15 27 H33 V37 H15Z', GOLD, 'stroke-width="1.200"')}<text x="24" y="34.600" text-anchor="middle" font-family="Graduate, serif" font-size="7.500" fill="${INK}" stroke="none">UBS</text>`),
  columns: svg(`${p('M3 17 L24 5 L45 17Z', CREAM)}${c(24, 12.500, 2.200, RUSH, 'stroke-width="1.100"')}${p('M5 17 H43 V21 H5Z', STONE)}${[8, 17.500, 27, 36.500].map((x) => r(x, 21, 4.500, 17, 0.500, CREAM) + q(`M${x + 2.800} 21.500 h1.200 v16 h-1.200z`, STEEL, 0.6)).join('')}${p('M3 38 H45 V43 H3Z', STONE)}`),
  church: svg(`${p('M8 43 V25 L24 15 L40 25 V43Z', STONE)}${p('M18 43 V14 L24 7 L30 14 V43Z', CREAM)}${l('M24 7 V1.500 M21.800 3.300 H26.200', INK, 1.600)}${p('M20.500 43 V34 a3.500 3.500 0 0 1 7 0 V43Z', '#8a6240')}${c(24, 22, 3.200, SKY)}${l('M24 18.800 V25.200 M20.800 22 H27.200', INK, 1)}${p('M12 37 V31 a2 2 0 0 1 4 0 V37Z M32 37 V31 a2 2 0 0 1 4 0 V37Z', SKYD, 'stroke-width="1.200"')}`),
  cow: svg(`${p('M9 14 Q3 12 4 19 Q8 22 12 20Z M39 14 Q45 12 44 19 Q40 22 36 20Z', '#e9b9a4')}${p('M13 11 Q24 6 35 11 L34 28 Q34 42 24 42 Q14 42 14 28Z', CREAM)}${q('M13.800 12 Q18 9.500 22 9.300 Q22 20 14.500 23Z', COAL)}${q('M33 24 q1 6-1 10 q-4-2-3-7z', COAL)}<ellipse cx="24" cy="35" rx="8.500" ry="6.200" fill="#e9b9a4"/>${c(20.500, 34.500, 1.200, INK, NS)}${c(27.500, 34.500, 1.200, INK, NS)}${c(18, 22.500, 1.700, CREAM, 'stroke-width="1"')}${c(18, 22.500, 0.900, INK, NS)}${c(30, 22.500, 1.500, INK, NS)}${l('M14 10 Q12 5 15 3 M34 10 Q36 5 33 3', DEEP, 2.600)}`),
  plant: svg(`${p('M12 29 H36 L33 44 H15Z', BRICK)}${p('M10.500 25 H37.500 V30 H10.500Z', '#c2664a')}${l('M24 25 V11', LAWND, 2.400)}${p('M24 18 Q12 19 9 8 Q21 6 24 18Z', LAWN)}${p('M24 14 Q35 15 39 4 Q26 2 24 14Z', '#87ab58')}${l('M12 10 Q19 12 23 17 M36 6 Q29 8 25 13', LAWND, 1.100)}`),
  car: svg(`${p('M5 30 V25 Q5 22 9 21 L14 13 Q15 11 18 11 H29 Q32 11 34 13 L39 21 L42 22 Q45 23 45 26 V30Z', GOLD)}${p('M15.500 21 L19 14.500 H24 V21Z M26.500 21 V14.500 H30 L35 21Z', SKY, 'stroke-width="1.300"')}${q('M7 26 H43 V29 H7Z', DEEP, 0.7)}${c(14, 32, 5, COAL)}${c(14, 32, 1.900, STONE, NS)}${c(35, 32, 5, COAL)}${c(35, 32, 1.900, STONE, NS)}${r(41.500, 23.500, 3.500, 3, 1, '#ffe27a', 'stroke-width="1"')}`),
  house: svg(`${p('M8 43 V22 H40 V43Z', '#e6dcc4')}${p('M3 23 L24 6 L45 23 L42 26 L24 12 L6 26Z', BRICK)}${p('M31 10 V5 H36 V14Z', BRICKD)}${p('M20 43 V31 H28 V43Z', '#8a6240')}${r(12, 28, 6, 6.500, 0.500, '#ffe27a', 'stroke-width="1.200"')}${r(30.500, 28, 6, 6.500, 0.500, SKY, 'stroke-width="1.200"')}${c(26, 37.500, 0.900, RUSH, NS)}`),
  heart: svg(`${p('M24 42 Q5 29 5 17 Q6 7 15 7 Q21 7 24 13 Q27 7 33 7 Q42 7 43 17 Q43 29 24 42Z', RUSH)}${q('M10 17 Q10 11 15.500 11 Q12 14 12 21Z', '#fff', 0.7)}${l('M14 21 h5 l2.500-5 4 11 2.500-6 h6', INK, 2)}`),
  swim: svg(`${q('M2 30 q5.500-4 11 0 t11 0 t11 0 t11 0 V45 H2Z', SKY)}${l('M2 30 q5.500-4 11 0 t11 0 t11 0 t11 0 M2 37 q5.500-4 11 0 t11 0 t11 0 t11 0', SKYD, 2)}${c(34, 19, 5, SKIN)}${q('M29 18.500 a5 5 0 0 1 10 0z', RUSH)}${l('M29 26 Q22 13 11 15', INK, 6)}${l('M29 26 Q22 13 11 15', SKIN, 3.200)}`),
  camera: svg(`${p('M5 14 H14 L17 9 H31 L34 14 H43 V39 H5Z', COAL)}${q('M5.800 18 H42.200 V24 H5.800Z', GOLD)}${c(24, 26.500, 9, CREAM)}${c(24, 26.500, 6.200, SKYD)}${q('M20 25 a4.500 4.500 0 0 1 4-3.500 q-2 1.500-2.500 4z', '#fff', 0.9)}${c(38, 18, 1.700, BRICK, 'stroke-width="1"')}${r(8, 10.500, 5, 3.500, 0.800, STEEL, 'stroke-width="1.200"')}`),
  clock: svg(`${c(24, 24, 18.500, DEEP)}${c(24, 24, 15, CREAM)}${Array.from({ length: 12 }, (_, i) => `<path d="M24 11 v${i % 3 ? 1.600 : 3}" transform="rotate(${i * 30} 24 24)" stroke-width="${i % 3 ? 1.200 : 2}"/>`).join('')}${l('M24 24 V15.500 M24 24 L30 27.500', INK, 2.400)}${c(24, 24, 1.900, RUSH, 'stroke-width="1"')}${q('M9 20 Q11 11 20 9 Q13 13 11.500 21Z', '#fff', 0.35)}`),
  mouse: svg(`${l('M24 9 Q24 3 31 4 Q38 5 38 1', INK, 1.700)}${p('M12 22 Q12 9 24 9 Q36 9 36 22 V31 Q36 44 24 44 Q12 44 12 31Z', CREAM)}${p('M12 22 Q12 9 24 9 V22Z', RUSH)}${l('M12 22 H36 M24 9 V22', INK, 1.500)}${r(22, 13, 4, 7, 2, COAL, 'stroke-width="1"')}${q('M31 25 V32 Q31 40 25 42.500 Q34.500 42 35 31 V25Z', STONE)}`),
  eye: svg(`${p('M3 24 Q13 10 24 10 Q35 10 45 24 Q35 38 24 38 Q13 38 3 24Z', CREAM)}${c(24, 24, 9, SKYD)}${c(24, 24, 4.200, COAL)}${c(21.500, 21, 1.800, '#fff', NS)}${l('M9 13 L6.500 9 M17 8.500 L16 4.500 M31 8.500 L32 4.500 M39 13 L41.500 9', INK, 1.700)}`),
  palette: svg(`${p('M24 6 Q43 6 43 22 Q43 31 33 30 Q27 29.500 28.500 35 Q30 42 22 42 Q5 41 5 24 Q6 7 24 6Z', '#c79a68')}${c(15, 18, 3.300, BRICK, 'stroke-width="1.200"')}${c(24.500, 13, 3.300, RUSH, 'stroke-width="1.200"')}${c(34, 18, 3.300, LAWN, 'stroke-width="1.200"')}${c(13, 28.500, 3.300, SKYD, 'stroke-width="1.200"')}${c(20.500, 35, 2.400, CREAM, 'stroke-width="1.200"')}`),
  note: svg(`${p('M8 7 H36 L41 12 V42 H8Z', CREAM)}${p('M36 7 V12 H41Z', STONE)}${l('M13 18 H35 M13 24 H35 M13 30 H29', SKYD, 1.500)}${p('M15 3 q3-1.500 5 1 v10 q-2 2.500-4 0 V7', 'none', `stroke="${STEEL}" stroke-width="1.800"`)}`),
  star: svg(`${p('M24 4 L30 17 L44 18.500 L33.500 28 L36.500 42 L24 35 L11.500 42 L14.500 28 L4 18.500 L18 17Z', RUSH)}${q('M24 7 L19.500 18.500 L9 20 L18 20.500Z', '#fff', 0.6)}`),
  gate: svg(`${p('M7 43 V20 H16 V43Z M32 43 V20 H41 V43Z', BRICK)}${p('M5.500 20 V16.500 H17.500 V20Z M30.500 20 V16.500 H42.500 V20Z', STONE)}${l('M13 16.500 Q13 6 24 6 Q35 6 35 16.500', COAL, 5)}${l('M14 14 Q15 7 24 7 Q33 7 34 14', RUSH, 1.400)}${l('M8 27 H15 M8 34 H15 M33 27 H40 M33 34 H40', BRICKD, 1.200)}${c(11.500, 24, 0, CREAM)}${q('M4 43 H44 V46 H4Z', DEEP)}`),
  blockp: svg(`${p('M8 39 H40 V44 H8Z', STONE)}${p('M13 39 V9 H27 Q37 9 37 18 Q37 27 27 27 H22.500 V39Z', '#cfc4a9')}${p('M22.500 15 H26 Q28.500 15 28.500 18 Q28.500 21 26 21 H22.500Z', '#a89c80')}${l('M16 14 v5 M17 24 v7 M31 23 l2-2', '#8b8069', 1.300)}${q('M5 44 H43 V46.500 H5Z', LAWN)}`),
  train: TRAIN_ICON,
  plane: MODE_ICONS.plane,
  glider: MODE_ICONS.glider,
  shoe: MODE_ICONS.walk,
};

/** Quality presets: the same oak, drawn with more and more patience. */
const OAK = q('M4 43 Q24 38 44 43 V46 H4Z', LAWN);
export const QUALITY_ICONS = [
  svg(`${OAK}${p('M22 43 V28 H26 V43Z', '#7a5338')}${c(24, 19, 12.500, LAWN)}`),
  svg(`${OAK}${p('M21.500 43 L22.500 28 H25.500 L26.500 43Z', '#7a5338')}${c(16.500, 21, 9, LAWN)}${c(31.500, 21, 9, LAWN)}${c(24, 14.500, 10, LAWN)}${q('M15 21 q9 7 18 0 l-2 7 H17z', LAWN)}`),
  ICONS.tree,
  svg(`${q('M8 44 Q30 37 47 43 L40 46 H8Z', LAWND, 0.55)}${OAK}${p('M20 44 Q22 38 21.500 30 L15 23 M22 31 L31 22 M21.500 30 H26 Q26 38 28.500 44Z', '#7a5338')}${p('M24 3 Q33 1 35 8.500 Q45 9 43.500 19 Q46 28 35 30 Q29 35 24 31 Q18 35 13 30 Q2 28 4.500 19 Q3 9 13 8.500 Q15 1 24 3Z', '#87ab58')}${q('M35 9 Q44 12 42.500 19 Q44 27 35 29 Q28 33 23 30 Q38 24 35 9Z', LAWND, 0.85)}${[[13, 14], [20, 9], [29, 8], [36, 15], [10, 21], [18, 18], [26, 16], [33, 22], [15, 26], [24, 25], [38, 23]].map(([x, y], i) => q(`M${x} ${y} q2.500-3 5 0 q-2.500 2.500-5 0z`, i % 3 ? LAWN : '#b8d07a')).join('')}${l('M3 9 q2-2.500 4 0 q2-2.500 4 0', INK, 1.300)}${c(11, 40.500, 2.400, '#a56a3c', 'stroke-width="1"')}${l('M8.700 40 q-3-3-1-5', '#a56a3c', 2.200)}`),
];

export const HAT_ICONS = (() => {
  const head = c(24, 31, 10.500, SKIN) + c(20.500, 31.500, 1.200, INK, NS) + c(27.500, 31.500, 1.200, INK, NS) + l('M21 36 q3 2.200 6 0', INK, 1.400);
  return {
    none: svg(`${c(24, 28, 11.500, SKIN)}${p('M11.500 28 Q9 12 24 11 Q39 12 36.500 28 Q34 20 30 18 Q22 22 16 19.500 Q13 22 11.500 28Z', '#5a3a22')}${l('M19 14 q3-2 7-1.500', '#a8743e', 1.700)}${c(20, 29, 1.300, INK, NS)}${c(28, 29, 1.300, INK, NS)}${l('M20.500 34.500 q3.500 2.500 7 0', INK, 1.500)}`),
    cap: svg(`${head}${p('M13 25 Q12 9 24 9 Q36 9 35 25Z', COAL)}${l('M24 9 V25 M18 10.500 Q16 17 16.500 24.500 M30 10.500 Q32 17 31.500 24.500', '#5b5048', 1.100)}${p('M11 25.500 Q24 31.500 42 26 Q36 20.500 24 22 Q16 22.500 11 25.500Z', RUSH)}${c(24, 8.500, 1.500, RUSH, 'stroke-width="1"')}${c(24, 16.500, 3.600, GOLD, 'stroke-width="1.200"')}`),
    beanie: svg(`${head}${p('M13 24 Q12 7 24 7 Q36 7 35 24Z', COAL)}${q('M13.800 14 Q24 10.500 34.200 14 L35 19 Q24 15.500 13 19Z', RUSH)}${r(11.500, 20.500, 25, 6.500, 3, GOLD)}${l('M16 21 v5.500 M20 21 v5.500 M24 21 v5.500 M28 21 v5.500 M32 21 v5.500', DEEP, 1.200)}${c(24, 5.500, 3.600, CREAM)}`),
    bucket: svg(`${head}${p('M14.500 21 L17 9 Q24 7 31 9 L33.500 21Z', GOLD)}${q('M15 17.500 L15.800 14 Q24 12 32.200 14 L33 17.500 Q24 15.500 15 17.500Z', COAL)}${p('M14.500 20 Q24 17.500 33.500 20 L41 28.500 Q24 22 7 28.500Z', GOLD)}${l('M12.500 24.800 Q24 20.800 35.500 24.800', DEEP, 1.200, 'stroke-dasharray="2 1.600"')}`),
    hardhat: svg(`${head}${p('M12 24 Q11 7 24 7 Q37 7 36 24Z', RUSH)}${p('M21 7.300 Q24 5.800 27 7.300 V24 H21Z', '#f4cf55')}${l('M16.500 11 Q15 17 15.500 24 M31.500 11 Q33 17 32.500 24', DEEP, 1.400)}${p('M8 23 H40 Q42 27 38 27.500 H10 Q6 27 8 23Z', RUSH)}${q('M15 14 Q17 10 20 9 Q17.500 13 17 19 H14.500Z', '#fff', 0.65)}`),
    engineer: svg(`${head}${p('M10.500 21 Q6 8 24 7 Q42 8 37.500 21 L36 25 H12Z', CREAM)}${l('M13 11.500 V24 M17 9 V24.500 M21 7.800 V24.500 M25 7.600 V24.500 M29 8.300 V24.500 M33 10 V24.500 M36.500 13 V22', DENIM, 1.900)}${l('M11.500 21.500 Q24 24.500 36.500 21.500', INK, 1.400)}${p('M13 25 Q24 32.500 35 25 Q24 27.500 13 25Z', DENIM)}`),
  };
})();

// ------------------------------------------------------------------ small marks
export const CLOSE_ICON = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" aria-hidden="true"><path d="M4 4.600 C8 8.200 12 12 16.200 15.800 M15.800 4 C12.400 7.600 8 12.200 4.400 16"/></svg>`;
export const icon = (name) => ICONS[name] || ICONS.note;
