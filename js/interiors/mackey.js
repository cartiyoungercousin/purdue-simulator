// Mackey Arena (Purdue men's & women's basketball, opened 1967, renovated 2011, ~14,800 seats): walk-in interior.
//
// Local frame = world axes (rot 0), origin at the centre of the round arena. The court runs north-south (local z),
// team benches and the scorer's table on the east sideline, courtside seats in the west "pit".
// Collision is 2.5D with ground never below y = 0, so the court sits at y = 0 and the concourse ring at CY above it
// (in the real building the court is sunk below grade and you enter at concourse level; here you enter in ground-
// floor lobbies at the three real entrances and climb a grand stair to the concourse).
//
//   y 0        Keady Court, floor seating, team tunnels; entrance lobbies (SW main, SE, NW)
//   y 0.4-5.1  lower bowl (15 rows, rounded-rectangle rows morphing into the circular cross aisle; Paint Crew
//              bleachers behind both baskets, Purdue band in the SW corner)
//   y CY       cross aisle (r 30-32), 16 vomitory portals (r 32-39) and the concourse ring (r 39-46.3) with
//              concession stands, two team shops, restrooms, murals, trophy cases, TVs
//   y CY..13   upper bowl (16 steep rows over the concourse, Paint Crew upper section behind the north basket)
//   y 13-25.5  drum wall with slit windows and the ribbon board, the shallow ribbed dome, sports lights,
//              centre-hung videoboard, championship and honoured-jersey banners
import * as THREE from 'three';
import {
  drawCourt, COURT_W, COURT_D, Atlas, signCell, restroomCell, bigSignCell, logoCell, bannerCell, menuCell, muralCell,
  drawMerch, drawRibbon, drawLedBoard, drawVideoboard, drawPropAtlas, drawShotClock, headlineCell, panelCell, caseBackCell, GOLD,
} from './mackey_tex.js';
import { buildFans } from './mackey_fans.js';
import { createGame } from './mackey_game.js';
import { createLive, registerOutside } from './mackey_live.js';

const D2R = Math.PI / 180, TAU = Math.PI * 2;
const CY = 5.4;                         // concourse / cross-aisle level
const FA = 13, FB = 19, FRC = 5;        // arena floor: rounded rectangle half-sizes (x, z) and corner radius
const NL = 15, RX = 30, RX2 = 32;       // lower bowl rows, cross aisle inner / outer radius
const NU = 16, TU = 0.83, HU = 0.45;    // upper bowl rows, tread, rise
const RIN = 39;                         // concourse inner wall
const RW = 46.45, RWI = 46.3;           // drum wall centre / inner face (footprint radius >= 47.0)
const DOME_Y = 18, DOME_RISE = 7.5;
const NS = 192, DS = TAU / NS;          // angular segments (3 per 5.625-degree sector)
const LOB_HALF = 18.75;                 // lobby half-width (deg) = 10 segments
const LOBBIES = [
  { deg: 135, name: 'SOUTHWEST ENTRANCE', label: 'Southwest Entrance', out: 57.0 },
  { deg: 45, name: 'SOUTHEAST ENTRANCE', label: 'Southeast Entrance', out: 73.0 },
  { deg: 225, name: 'NORTHWEST ENTRANCE', label: 'Northwest Entrance', out: 49.9 },
];
const yL = (k) => 0.4 + k * (CY - 0.4) / NL;          // lower row k tread height
const yU = (k) => CY + (k + 1) * HU;                  // upper row k tread height
const rU = (k) => RX2 + k * TU;                       // upper row k inner radius

export function meta(ctx) {
  const lm = ctx.data?.landmarks?.mackey;
  if (!lm) return null;
  registerOutside(ctx, [lm.x, lm.z]); // the game can be heard from outside the doors
  const doors = LOBBIES.map((L) => {
    const t = L.deg * D2R, c = Math.cos(t), s = Math.sin(t);
    return { out: [c * L.out, s * L.out], outYaw: Math.atan2(-c, -s), in: [c * 44.2, s * 44.2], inYaw: Math.atan2(c, s), label: L.label };
  });
  return {
    name: 'Mackey Arena', origin: [lm.x, lm.z], rot: 0, doors,
    light: { color: 0xfff6ea, ground: 0x8c7c68, hemi: 1.3, dir: 1.2, dirColor: 0xfff3e0, env: 0.32, sun: 0.05, exposure: 1.0 },
  };
}

// rounded-rectangle floor: distance from the centre along angle th
function rf(th) {
  const ax = Math.abs(Math.cos(th)), az = Math.abs(Math.sin(th));
  let t = Math.min(ax > 1e-9 ? FA / ax : Infinity, az > 1e-9 ? FB / az : Infinity);
  if (t * ax > FA - FRC && t * az > FB - FRC) {
    const cx = FA - FRC, cz = FB - FRC, b = ax * cx + az * cz, c = cx * cx + cz * cz - FRC * FRC;
    t = b + Math.sqrt(Math.max(0, b * b - c));
  }
  return t;
}

export async function build(ctx, K) {
  const R = K.rand;
  const C = [], S = [];
  for (let j = 0; j <= NS; j++) { C.push(Math.cos(j * DS)); S.push(Math.sin(j * DS)); }
  const RF = C.map((_, j) => rf(j * DS));
  const rL = (k, j) => RF[j] + (RX - RF[j]) * k / NL;
  const angOf = (j) => (j * DS) / D2R;
  const inLobby = (deg) => LOBBIES.some((L) => { const d = Math.abs(((deg - L.deg + 540) % 360) - 180); return d < LOB_HALF - 1e-6; });
  const segLobby = (j) => inLobby(angOf(j + 0.5));
  const isVomSeg = (j) => j % 12 < 3;                       // upper vomitory sectors (16)
  const lowerTunnel = (j) => [41, 42, 9, 10].includes(Math.floor(j / 3));
  const lowerAisle = (j) => j % 12 === 1;
  const upperAisle = (j) => j % 12 === 1 || j % 12 === 7;
  const studentLower = (deg) => (deg > 55 && deg < 125) || (deg > 235 && deg < 305);
  const studentUpper = (deg) => deg > 245 && deg < 295;
  const bandZone = (deg, k) => deg > 127 && deg < 149 && k >= 6 && k <= 12;

  // ================================================================================================ materials
  const T = THREE;
  const noiseTex = (name, base, spread, size = 256, speck = 0) => K.tex(name, size, size, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h / 6; i++) { const v = (R() - 0.5) * spread; g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
    for (let i = 0; i < speck; i++) { g.fillStyle = ['#d8cbb0', '#3a3530', '#b8a07a', '#efe8da', '#8f8578'][i % 5]; g.beginPath(); g.arc(R() * w, R() * h, 1 + R() * 2.5, 0, TAU); g.fill(); }
  });
  const brickTex = K.tex('brick', 512, 512, (g, w, h) => {
    g.fillStyle = '#b9a99a'; g.fillRect(0, 0, w, h);
    const bh = h / 16, bw = w / 4;
    for (let r = 0; r < 16; r++) for (let c = -1; c < 5; c++) {
      const x = c * bw + (r % 2 ? bw / 2 : 0), v = R();
      g.fillStyle = `rgb(${150 + v * 40 | 0},${72 + v * 22 | 0},${48 + v * 16 | 0})`; g.fillRect(x + 3, r * bh + 3, bw - 6, bh - 6);
    }
  });
  const courtTex = K.tex('court', 1408, 2048, drawCourt, { clamp: true, aniso: 16 });
  const netTex = K.tex('net', 128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = '#ffffff'; g.lineWidth = 5;
    for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 128, h); g.stroke(); g.beginPath(); g.moveTo(i * 32 + 128, 0); g.lineTo(i * 32, h); g.stroke(); }
  }, { repeat: [4, 2] });
  const mat = (n, o) => K.mat(n, o);
  mat('court', { map: courtTex, emissiveMap: courtTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 0.22, roughness: 0.32, metalness: 0.0 });
  mat('concrete', { map: noiseTex('conc', '#8e8a84', 0.18), roughness: 0.92 });
  mat('aisle', { map: noiseTex('aisle', '#a19c94', 0.16), roughness: 0.9 });
  mat('riser', { color: '#3d3c3b', roughness: 0.9 });
  mat('seatBlack', { color: '#1b1b1c', roughness: 0.55, side: T.DoubleSide });
  mat('seatGold', { color: '#b89a5c', roughness: 0.55, side: T.DoubleSide });
  mat('bench', { color: '#9ea2a6', roughness: 0.35, metalness: 0.7 });
  mat('nosing', { color: '#d9b51c', roughness: 0.6, emissive: new T.Color('#3a3000') });
  mat('rail', { color: '#2a2b2d', roughness: 0.35, metalness: 0.75 });
  mat('glass', { color: '#cfe3ea', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false });
  mat('terrazzo', { map: noiseTex('terr', '#bdb6a8', 0.12, 512, 2600), roughness: 0.28 });
  mat('brick', { map: brickTex, roughness: 0.88 });
  mat('ceil', { color: '#45474b', roughness: 0.9, emissive: new T.Color('#111214') });
  mat('led', { color: '#ffffff', emissive: new T.Color('#fff4dc'), emissiveIntensity: 1.3 });
  mat('dome', { color: '#6d7075', roughness: 0.85, side: T.DoubleSide, map: noiseTex('domeTex', '#9a9ca0', 0.1) });
  mat('rib', { color: '#c9cbcd', roughness: 0.6, metalness: 0.4 });
  mat('sportLight', { color: '#ffffff', emissive: new T.Color('#fffaf0'), emissiveIntensity: 4 });
  mat('drumDark', { color: '#232426', roughness: 0.9 });
  mat('slit', { color: '#cfe2f0', emissive: new T.Color('#a8c4dc'), emissiveIntensity: 0.9, roughness: 0.1 });
  mat('doorGlass', { color: '#dfe9ef', emissive: new T.Color('#cfe0ea'), emissiveIntensity: 1.1, roughness: 0.1 });
  mat('black', { color: '#141414', roughness: 0.6 });
  mat('gold', { color: '#c9ad6e', roughness: 0.45, metalness: 0.3 });
  mat('goldShiny', { color: '#e0b84a', roughness: 0.25, metalness: 0.9 });
  mat('white', { color: '#ecebe7', roughness: 0.6 });
  mat('lime', { color: '#d6ccb4', roughness: 0.75, map: noiseTex('limeTex', '#d6ccb4', 0.1) });
  mat('pad', { color: '#c4a15a', roughness: 0.7 });
  mat('padBlack', { color: '#1a1a1a', roughness: 0.7 });
  mat('backboard', { color: '#e8f2f6', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, depthWrite: false });
  mat('rim', { color: '#e0561b', roughness: 0.4, metalness: 0.5 });
  mat('net', { map: netTex, transparent: true, alphaTest: 0.3, side: T.DoubleSide, roughness: 0.8 });
  mat('chair', { color: '#c2a35d', roughness: 0.55 });
  mat('table', { color: '#1d1d1f', roughness: 0.5 });
  mat('stainless', { color: '#b9bcbf', roughness: 0.3, metalness: 0.85 });
  mat('tile', { color: '#e9e6e0', roughness: 0.35, map: K.tex('tileTex', 128, 128, (g, w, h) => { g.fillStyle = '#efece6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#bdb8ae'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); } for (let r = 0; r < 4; r++) for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * 64 + (r % 2) * 32, r * 32); g.lineTo(i * 64 + (r % 2) * 32, r * 32 + 32); g.stroke(); } }) });
  mat('counter', { color: '#161616', roughness: 0.55 });
  mat('dark', { color: '#0b0b0c', roughness: 0.9 });
  mat('warm', { color: '#ffb35a', emissive: new T.Color('#ff9a3c'), emissiveIntensity: 1.2 });
  mat('wood', { color: '#8a6440', roughness: 0.6 });
  mat('innerWall', { roughness: 0.82, emissive: new T.Color('#0a0a0a'), map: K.tex('innerWallTex', 256, 256, (g, w, h) => { g.fillStyle = '#2c2c2e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.12)'; g.fillRect(R() * w, R() * h, 2 + R() * 3, 1 + R() * 2); } g.fillStyle = '#1b1b1c'; g.fillRect(0, 0, 3, h); g.fillRect(0, 0, w, 3); g.fillStyle = '#3d3d40'; g.fillRect(3, 0, 2, h); }) });
  mat('duct', { color: '#8d9095', roughness: 0.42, metalness: 0.55, emissive: new T.Color('#1a1b1d') });
  mat('red', { color: '#a5161c', roughness: 0.5, emissive: new T.Color('#1d0203') });

  // ---- atlases (signs, banners, menus, murals)
  const SA = new Atlas(4, 12), BA = new Atlas(8, 4), MA = new Atlas(2, 4), WA = new Atlas(2, 2);
  const portalCell = [];
  for (let i = 0; i < 16; i++) portalCell.push(SA.cell(signCell(`SECTIONS ${101 + 2 * i}–${102 + 2 * i}`, `LOWER LEVEL SECTION ${i + 1}  ·  UPPER ${101 + 2 * i}–${102 + 2 * i}`, i % 2 ? 'gold' : 'black')));
  // menu items follow published Mackey concession round-ups; names are plain and no prices are shown
  const STANDS = {
    GRILL: { t: 'GRILL', menu: [['Mackey Burger', ''], ['Pork Tenderloin', ''], ['Chicken Sausage', ''], ['Fountain Drink', '']] },
    PIZZA: { t: 'PIZZA', menu: [['Cheese Pizza', ''], ['Pepperoni Pizza', ''], ['Breadsticks', ''], ['Fountain Drink', '']] },
    POPCORN: { t: 'POPCORN & PRETZELS', menu: [['Popcorn', ''], ['Soft Pretzel', ''], ['Candy', ''], ['Bottled Water', '']] },
    TACOS: { t: 'WALKING TACOS', menu: [['Walking Taco', ''], ['Nachos', ''], ['BBQ Nachos', ''], ['Bottled Water', '']] },
    DOGS: { t: 'HOT DOGS', menu: [['Hot Dog', ''], ['Chili Cheese Dog', ''], ['BBQ on a Bun', ''], ['Fountain Drink', '']] },
    BEER: { t: 'BEVERAGES', menu: [['Beer', ''], ['Wine', ''], ['Fountain Drink', ''], ['Bottled Water', '']] },
    SWEET: { t: 'SWEETS', menu: [['Ice Cream', ''], ['Cookies', ''], ['Candy', ''], ['Hot Chocolate', '']] },
    CONC: { t: 'CONCESSIONS', menu: [['Hot Dog', ''], ['Popcorn', ''], ['Nachos', ''], ['Commemorative Cup', '']] },
  };
  for (const k in STANDS) { STANDS[k].cell = SA.cell(signCell(STANDS[k].t, null, 'gold')); STANDS[k].menuCell = MA.cell(menuCell(STANDS[k].t, STANDS[k].menu)); }
  const shopCell = SA.cell(signCell('PURDUE TEAM STORE', null, 'black'));
  const menCell = SA.cell(restroomCell('M')), womenCell = SA.cell(restroomCell('W'));
  const guestCell = SA.cell(signCell('GUEST SERVICES', 'LOST & FOUND  ·  ASSISTANCE', 'white'));
  const aidCell = SA.cell(signCell('FIRST AID', null, 'white'));
  const entCell = LOBBIES.map((L) => SA.cell(signCell(L.name, 'MACKEY ARENA', 'gold')));
  const homeTunCell = SA.cell(signCell('BOILERMAKERS', null, 'black'));
  const visTunCell = SA.cell(signCell('VISITORS', null, 'white'));
  const paintCell = SA.cell(signCell('PAINT CREW', null, 'black'));
  const bigCell = SA.cell(bigSignCell(['MACKEY ARENA', 'HOME OF THE BOILERMAKERS', 'GENE KEADY COURT']));
  const logoUV = SA.cell(logoCell());
  const ticketCell = SA.cell(signCell('ATHLETICS TICKET OFFICE', null, 'gold'));
  const passCell = SA.cell(signCell('PASS LIST ENTRANCE', null, 'white'));
  const progCell = SA.cell(signCell('PROGRAMS', null, 'black'));
  const cashCell = SA.cell(signCell('CASHLESS VENUE', 'NO CASH ACCEPTED', 'white'));
  const scanCell = SA.cell(signCell('SCAN TICKET', null, 'gold'));
  // exhibit art (headlines only)
  const HA = new Atlas(1, 8), PA = new Atlas(4, 2), CA = new Atlas(1, 4);
  const HEAD = {
    mbbAA: HA.cell(headlineCell("MEN'S BASKETBALL", 'ALL-AMERICANS')), champs99: HA.cell(headlineCell('1999 NATIONAL CHAMPIONS', "WOMEN'S BASKETBALL")),
    keady: HA.cell(headlineCell('COACH GENE KEADY', 'KEADY COURT')), wooden: HA.cell(headlineCell('JOHN WOODEN', 'PURDUE ALL-AMERICAN')),
    wbbAA: HA.cell(headlineCell("WOMEN'S BASKETBALL", 'ALL-AMERICANS')), legacy: HA.cell(headlineCell('MACKEY ARENA', 'OPENED 1967')),
    poy: HA.cell(headlineCell('BIG TEN', 'PLAYERS OF THE YEAR')),
  };
  const PANEL = [
    PA.cell(panelCell(['BOILER', 'UP'], 'player', false)), PA.cell(panelCell(['HAMMER', 'DOWN'], 'dunk', true)),
    PA.cell(panelCell(['PURDUE', 'BASKETBALL'], 'jerseys', false)), PA.cell(panelCell(['BOILERMAKERS'], 'logo', false)),
    PA.cell(panelCell(['BIG TEN', 'CHAMPIONS'], 'player', true)), PA.cell(panelCell(['FINAL', 'FOUR'], 'dunk', false)),
    PA.cell(panelCell(['KEADY', 'COURT'], 'logo', true)), PA.cell(panelCell(['HAIL', 'PURDUE'], 'jerseys', true)),
  ];
  const caseBacks = [3, 11, 19, 27].map((s) => CA.cell(caseBackCell(s)));
  const headTex = K.tex('headlines', 1024, 2048, (g, w, h) => HA.draw(g, w, h), { clamp: true });
  const panelTex = K.tex('panels', 2048, 1536, (g, w, h) => PA.draw(g, w, h), { clamp: true });
  const caseTex = K.tex('caseBacks', 1024, 1024, (g, w, h) => CA.draw(g, w, h), { clamp: true });
  mat('headline', { map: headTex, emissiveMap: headTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 0.55, roughness: 0.6 });
  mat('panelArt', { map: panelTex, emissiveMap: panelTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 0.32, roughness: 0.7, side: T.DoubleSide });
  mat('caseBack', { map: caseTex, emissiveMap: caseTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 0.6, roughness: 0.7 });
  const W_ = '#f4f1e8';
  const BANNERS = [
    { lines: [['BIG TEN', 0.08], ['CHAMPIONS', 0.065], ['1911  1912', 0.05, W_], ['1921  1922', 0.05, W_], ['1926  1928', 0.05, W_]] },
    { lines: [['BIG TEN', 0.08], ['CHAMPIONS', 0.065], ['1930  1932', 0.05, W_], ['1934  1935', 0.05, W_], ['1936  1938', 0.05, W_]] },
    { lines: [['HELMS', 0.08], ['NATIONAL', 0.065], ['CHAMPIONS', 0.065], ['1932', 0.1, W_]] },
    { lines: [['WOODEN', 0.085], ['ALL-AMERICAN', 0.045, W_], ['1930  1931', 0.045, W_], ['1932', 0.045, W_]] },
    { lines: [['MURPHY', 0.085], ['ALL-AMERICAN', 0.045, W_], ['1929  1930', 0.045, W_]] },
    { lines: [['BIG TEN', 0.08], ['CHAMPIONS', 0.065], ['1940  1969', 0.05, W_], ['1979  1984', 0.05, W_], ['1987  1988', 0.05, W_]] },
    { lines: [['NCAA', 0.08], ['FINAL FOUR', 0.07], ['1969', 0.1, W_], ['NATIONAL', 0.04, W_], ['RUNNER-UP', 0.04, W_]] },
    { lines: [['MOUNT', 0.085], ['10', 0.2, W_], ['ALL-AMERICAN', 0.04]] },
    { lines: [['DISCHINGER', 0.07], ['ALL-AMERICAN', 0.045, W_], ['1960  1961', 0.045, W_], ['1962', 0.045, W_]] },
    { lines: [['NIT', 0.1], ['CHAMPIONS', 0.065], ['1974', 0.1, W_]] },
    { lines: [['NCAA', 0.08], ['FINAL FOUR', 0.07], ['1980', 0.1, W_]] },
    { lines: [['SCHELLHASE', 0.07], ['ALL-AMERICAN', 0.045, W_], ['1966', 0.045, W_]] },
    { lines: [['CARROLL', 0.085], ['ALL-AMERICAN', 0.045, W_], ['1979  1980', 0.045, W_]] },
    { lines: [['BIG TEN', 0.08], ['CHAMPIONS', 0.065], ['1994  1995', 0.05, W_], ['1996  2010', 0.05, W_], ['2017  2019', 0.05, W_]] },
    { lines: [['ROBINSON', 0.08], ['13', 0.2, W_], ['NATIONAL PLAYER', 0.035], ['OF THE YEAR 1994', 0.035]] },
    { bg: '#cfb991', fg: '#111111', lines: [['NCAA', 0.08], ['NATIONAL', 0.07], ['CHAMPIONS', 0.065], ['1999', 0.1], ['WOMEN', 0.045]] },
    { lines: [['WHITE', 0.085], ['ALL-AMERICAN', 0.045, W_], ['WOMEN  1999', 0.045, W_]] },
    { lines: [['DOUGLAS', 0.085], ['ALL-AMERICAN', 0.045, W_], ['WOMEN  2001', 0.045, W_]] },
    { lines: [['BIG TEN', 0.08], ['CHAMPIONS', 0.065], ['WOMEN', 0.05, W_], ['1991  1994', 0.05, W_], ['1997  2001', 0.05, W_]] },
    { lines: [['HUMMEL', 0.085], ['ALL-AMERICAN', 0.045, W_], ['2010  2012', 0.045, W_]] },
    { lines: [['BIG TEN', 0.08], ['CHAMPIONS', 0.065], ['2023', 0.09, W_], ['2024', 0.09, W_]] },
    { lines: [['EDEY', 0.09], ['15', 0.2, W_], ['NATIONAL PLAYER', 0.035], ['OF THE YEAR', 0.035], ['2023  2024', 0.035]] },
    { lines: [['NCAA', 0.08], ['FINAL FOUR', 0.07], ['2024', 0.1, W_], ['NATIONAL', 0.04, W_], ['RUNNER-UP', 0.04, W_]] },
    { lines: [['KEADY', 0.085], ['HEAD COACH', 0.045, W_], ['1980–2005', 0.045, W_], ['6 BIG TEN TITLES', 0.035]] },
  ];
  const bannerCells = BANNERS.map((b) => BA.cell(bannerCell(b)));
  const MURALS = [
    { big: 'PAINT CREW', sub: 'PURDUE STUDENT SECTION', c0: '#2a2205', c1: '#0c0c0c', seed: 3 },
    { big: '2024 FINAL FOUR', sub: 'NATIONAL RUNNER-UP  ·  BIG TEN CHAMPIONS', sub2: 'A RECORD 26 BIG TEN TITLES', c0: '#3b2f12', c1: '#111', seed: 5, px: 0.8 },
    { big: 'GENE KEADY', sub: 'HEAD COACH 1980–2005  ·  512 WINS', sub2: 'THE COURT BEARS HIS NAME', c0: '#1e1e1e', c1: '#4a3b16', seed: 7 },
    { big: 'RICK MOUNT', sub: '1969 FINAL FOUR  ·  "THE ROCKET"', sub2: 'MACKEY ARENA OPENED DEC. 2, 1967', c0: '#333', c1: '#141414', seed: 9, fig: 'rgba(207,185,145,0.85)' },
  ];
  const muralCells = MURALS.map((m) => WA.cell(muralCell(m)));
  const signTex = K.tex('signs', 2048, 1216, (g, w, h) => SA.draw(g, w, h), { clamp: true });
  const bannerTex = K.tex('banners', 2048, 2048, (g, w, h) => BA.draw(g, w, h), { clamp: true });
  const menuTex = K.tex('menus', 1024, 1024, (g, w, h) => MA.draw(g, w, h), { clamp: true });
  const muralTex = K.tex('murals', 2048, 1024, (g, w, h) => WA.draw(g, w, h), { clamp: true });
  const merchTex = K.tex('merch', 1024, 512, drawMerch, { repeat: [1, 1] });
  const ribbonTex = K.tex('ribbon', 2048, 64, drawRibbon, { repeat: [-6, 1] });
  const ledTex = K.tex('ledboard', 2048, 128, drawLedBoard, { repeat: [1, 1] });
  const vbTex = K.tex('videoboard', 1024, 512, (g, w, h) => drawVideoboard(g, w, h, { home: 55, away: 47, clock: '12:23', shot: '', players: [], frame: 0 }), { clamp: true });
  const shotTex = K.tex('shotclock', 256, 160, (g, w, h) => drawShotClock(g, w, h, { clock: '12:23', shot: '30' }), { clamp: true });
  const propTex = K.tex('fanProps', 2048, 1024, drawPropAtlas, { clamp: true });
  mat('signs', { map: signTex, emissiveMap: signTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 0.85, roughness: 0.5, transparent: true, alphaTest: 0.05 });
  mat('banners', { map: bannerTex, side: T.DoubleSide, roughness: 0.9, transparent: true, alphaTest: 0.4, emissiveMap: bannerTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 0.12 });
  mat('menus', { map: menuTex, emissiveMap: menuTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 1.0 });
  mat('murals', { map: muralTex, emissiveMap: muralTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 0.3, roughness: 0.8 });
  mat('merch', { map: merchTex, roughness: 0.85 });
  mat('ribbon', { map: ribbonTex, emissiveMap: ribbonTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 1.4, side: T.BackSide });
  mat('ledBoard', { map: ledTex, emissiveMap: ledTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 1.3 });
  mat('shotclock', { map: shotTex, emissiveMap: shotTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 1.5 });
  mat('vb', { map: vbTex, emissiveMap: vbTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 1.25, roughness: 0.4 });

  // ================================================================================================ helpers
  const QD = new Map();
  /** Quad a-b-c-d ([x,y,z]); flipped so its normal agrees with hint [x,y,z]. */
  const quad = (m, a, b, c, d, hint) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let L = QD.get(m); if (!L) QD.set(m, (L = []));
    if (nx * hint[0] + ny * hint[1] + nz * hint[2] >= 0) L.push(...a, ...b, ...c, ...a, ...c, ...d);
    else L.push(...a, ...c, ...b, ...a, ...d, ...c);
  };
  const TILES = { concrete: 2, aisle: 2, riser: 2, terrazzo: 3, ceil: 3, dome: 6, brick: 2.4, lime: 2 };
  const flushQuads = () => {
    for (const [m, arr] of QD) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(arr, 3)); g.computeVertexNormals();
      K.add(m, g, null, TILES[m] ? { tile: TILES[m] } : {});
    }
    QD.clear();
  };
  const P = (r, j, y) => [r * C[j], y, r * S[j]];
  const inward = (j) => { const t = (j + 0.5) * DS; return [-Math.cos(t), 0, -Math.sin(t)]; };
  const UP = [0, 1, 0], DOWN = [0, -1, 0];

  /** Frame at angle deg on radius r; face +1 = looking toward the centre, -1 = looking outward.
   *  Returns pos(u,w) (u along local x, w along the facing direction) and ry for boxes/planes/people. */
  const fr = (deg, r, face = 1) => {
    const t = deg * D2R, nx = -Math.cos(t) * face, nz = -Math.sin(t) * face;
    const ry = Math.atan2(nx, nz), lx = Math.cos(ry), lz = -Math.sin(ry);
    const bx = Math.cos(t) * r, bz = Math.sin(t) * r;
    return { ry, pos: (u, w) => [bx + u * lx + w * nx, bz + u * lz + w * nz], face: ry };
  };
  const boxF = (F, m, u, w, y, sx, sy, sz, o = {}) => { const [x, z] = F.pos(u, w); K.box(m, x, y, z, sx, sy, sz, { ...o, ry: F.ry + (o.ry || 0) }); };
  const mtx = (x, y, z, ry = 0, rx = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, 0, 'YXZ')), new T.Vector3(1, 1, 1));
  const cellPlane = (m, uv, w, h, x, y, z, ry, rx = 0) => {
    const g = new T.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1]));
    K.add(m, g, mtx(x, y, z, ry, rx));
  };
  const planeF = (F, m, uv, u, w, y, sw, sh) => { const [x, z] = F.pos(u, w); cellPlane(m, uv, sw, sh, x, y, z, F.ry); };
  const facing = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  const sectorPoly = (rin, rout, j0, j1) => { const p = []; for (let j = j0; j <= j1; j++) p.push([rin(j) * C[j], rin(j) * S[j]]); for (let j = j1; j >= j0; j--) p.push([rout(j) * C[j], rout(j) * S[j]]); return p; };
  const fans = [];
  const addFan = (x, y, z, team) => { fans.push(x, y, z, facing(x, z, 0, Math.max(-10, Math.min(10, z))), team); };

  // ================================================================================================ floor + court
  {
    const g = new T.PlaneGeometry(COURT_W, COURT_D); g.rotateX(-Math.PI / 2); g.translate(0, 0.004, 0);
    K.add('court', g);
  }
  // ================================================================================================ lower bowl
  for (let k = 0; k < NL; k++) {
    const y = yL(k), yPrev = k === 0 ? 0 : yL(k - 1);
    for (let j = 0; j < NS; j++) {
      const cut = lowerTunnel(j) && k <= 6;
      const deg = angOf(j + 0.5);
      const ri0 = rL(k, j), ri1 = rL(k, j + 1), ro0 = rL(k + 1, j), ro1 = rL(k + 1, j + 1);
      if (cut) continue;
      const aisle = lowerAisle(j);
      quad(aisle ? 'aisle' : 'concrete', P(ri0, j, y), P(ri1, j + 1, y), P(ro1, j + 1, y), P(ro0, j, y), UP);
      const yb = lowerTunnel(j) && k === 7 ? 0 : yPrev;
      quad('riser', P(ri0, j, yb), P(ri1, j + 1, yb), P(ri1, j + 1, y), P(ri0, j, y), inward(j));
      if (aisle) { quad('nosing', P(ri0, j, y + 0.004), P(ri1, j + 1, y + 0.004), P(ri1 + 0.07, j + 1, y + 0.004), P(ri0 + 0.07, j, y + 0.004), UP); continue; }
      const stu = studentLower(deg);
      if (stu) { // Paint Crew bleachers: aluminium plank on a riser
        quad('bench', P(ro0 - 0.48, j, y + 0.43), P(ro1 - 0.48, j + 1, y + 0.43), P(ro1 - 0.18, j + 1, y + 0.43), P(ro0 - 0.18, j, y + 0.43), UP);
        quad('bench', P(ro0 - 0.48, j, y + 0.3), P(ro1 - 0.48, j + 1, y + 0.3), P(ro1 - 0.48, j + 1, y + 0.43), P(ro0 - 0.48, j, y + 0.43), inward(j));
      } else {
        quad('seatBlack', P(ro0 - 0.5, j, y + 0.44), P(ro1 - 0.5, j + 1, y + 0.44), P(ro1 - 0.1, j + 1, y + 0.44), P(ro0 - 0.1, j, y + 0.44), UP);
        quad('seatBlack', P(ro0 - 0.12, j, y + 0.44), P(ro1 - 0.12, j + 1, y + 0.44), P(ro1 - 0.12, j + 1, y + 0.88), P(ro0 - 0.12, j, y + 0.88), inward(j));
      }
      // spectators
      const rs0 = ro0 - 0.62, rs1 = ro1 - 0.62, len = Math.hypot(rs1 * C[j + 1] - rs0 * C[j], rs1 * S[j + 1] - rs0 * S[j]);
      const n = Math.max(1, Math.round(len / 0.52));
      const band = bandZone(deg, k);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, th = (j + t) * DS, rr = rs0 + (rs1 - rs0) * t;
        if (!band && R() > (stu ? 0.97 : 0.94)) continue;
        addFan(Math.cos(th) * rr, y + 0.03, Math.sin(th) * rr, band ? 3 : stu ? 1 : 0);
      }
    }
    // collision (one prism per 5.625-degree sector)
    for (let s = 0; s < 64; s++) {
      if (lowerTunnel(s * 3) && k <= 6) continue;
      K.solidPoly(sectorPoly((j) => rL(k, j), (j) => rL(k + 1, j) + 0.02, s * 3, s * 3 + 3), 0, y);
    }
  }
  // riser from the top lower row up to the cross aisle
  for (let j = 0; j < NS; j++) quad('riser', P(RX, j, yL(NL - 1)), P(RX, j + 1, yL(NL - 1)), P(RX, j + 1, CY), P(RX, j, CY), inward(j));
  // team tunnels in the lower bowl (home NW corner, visitors SE corner): stepped side walls, rails, back wall + doors
  for (const [s0, cell] of [[41, homeTunCell], [9, visTunCell]]) {
    const ja = s0 * 3, jb = s0 * 3 + 6;
    for (const jj of [ja, jb]) {
      const th = jj * DS;
      for (let k = 0; k <= 6; k++) {
        const r0 = rL(k, jj), r1 = rL(k + 1, jj), rm = (r0 + r1) / 2, y = yL(k);
        K.box('riser', rm * Math.cos(th), y / 2, rm * Math.sin(th), r1 - r0 + 0.02, y, 0.2, { ry: -th });
        K.box('glass', rm * Math.cos(th), y + 0.45, rm * Math.sin(th), r1 - r0, 0.9, 0.04, { ry: -th });
        K.box('rail', rm * Math.cos(th), y + 0.92, rm * Math.sin(th), r1 - r0, 0.05, 0.06, { ry: -th, solid: false });
      }
    }
    // back wall at row 7 with double doors and sign
    const jm = s0 * 3 + 3, rb = rL(7, jm), degm = angOf(jm), F = fr(degm, rb, 1);
    const wdt = 2 * rb * Math.sin(3 * DS);
    boxF(F, 'black', 0, -0.1, yL(7) / 2, wdt, yL(7), 0.2);
    boxF(F, 'dark', 0, 0.01, 1.15, 2.4, 2.3, 0.04, { solid: false });
    boxF(F, 'stainless', 0, 0.04, 1.15, 0.05, 2.3, 0.04, { solid: false });
    planeF(F, 'signs', cell, 0, 0.05, 2.52, 2.4, 0.42);
    boxF(F, 'glass', 0, 0.12, yL(7) + 0.45, wdt, 0.9, 0.04);
    // tunnel floor (rubber)
    const tp = sectorPoly((j) => rL(0, j) - 0.3, (j) => rL(7, j), ja, jb);
    K.floor('dark', tp, 0.006);
  }

  // ================================================================================================ cross aisle
  for (let j = 0; j < NS; j++) {
    quad('aisle', P(RX, j, CY), P(RX, j + 1, CY), P(RX2, j + 1, CY), P(RX2, j, CY), UP);
    if (j % 3 === 0) K.solidPoly(sectorPoly(() => RX - 0.05, () => RX2 + 0.05, j, j + 3), CY - 0.3, CY);
    // glass rail above the lower bowl, open at the lower aisles
    if (!lowerAisle(j)) {
      const th = (j + 0.5) * DS, len = 2 * (RX + 0.12) * Math.sin(DS / 2);
      K.box('glass', (RX + 0.12) * Math.cos(th), CY + 0.42, (RX + 0.12) * Math.sin(th), len + 0.01, 0.84, 0.03, { ry: Math.atan2(-Math.cos(th), -Math.sin(th)) });
      K.box('rail', (RX + 0.12) * Math.cos(th), CY + 0.86, (RX + 0.12) * Math.sin(th), len + 0.01, 0.05, 0.07, { ry: Math.atan2(-Math.cos(th), -Math.sin(th)), solid: false });
    }
  }
  // PAINT CREW signs on the cross-aisle rail over both student sections
  for (const deg of [90, 270]) { const F = fr(deg, RX + 0.08, 1); planeF(F, 'signs', paintCell, 0, 0, CY + 0.42, 6.5, 0.8); }

  // ================================================================================================ upper bowl
  for (let k = 0; k <= NU; k++) {
    const y = k < NU ? yU(k) : CY + (NU + 1) * HU, yPrev = k === 0 ? CY : yU(k - 1);
    const ri = rU(k), ro = k < NU ? rU(k + 1) : RWI;
    for (let j = 0; j < NS; j++) {
      const vom = isVomSeg(j);
      if (vom && k <= 5) continue;
      const deg = angOf(j + 0.5), aisle = upperAisle(j) && k < NU;
      quad(aisle ? 'aisle' : 'concrete', P(ri, j, y), P(ri, j + 1, y), P(ro, j + 1, y), P(ro, j, y), UP);
      quad('riser', P(ri, j, vom && k === 6 ? CY + 2.6 : yPrev), P(ri, j + 1, vom && k === 6 ? CY + 2.6 : yPrev), P(ri, j + 1, y), P(ri, j, y), inward(j));
      if (k === NU) continue;
      if (aisle) { quad('nosing', P(ri, j, y + 0.004), P(ri, j + 1, y + 0.004), P(ri + 0.07, j + 1, y + 0.004), P(ri + 0.07, j, y + 0.004), UP); continue; }
      const stu = studentUpper(deg);
      if (stu) {
        quad('bench', P(ro - 0.48, j, y + 0.43), P(ro - 0.48, j + 1, y + 0.43), P(ro - 0.18, j + 1, y + 0.43), P(ro - 0.18, j, y + 0.43), UP);
        quad('bench', P(ro - 0.48, j, y + 0.3), P(ro - 0.48, j + 1, y + 0.3), P(ro - 0.48, j + 1, y + 0.43), P(ro - 0.48, j, y + 0.43), inward(j));
      } else {
        quad('seatGold', P(ro - 0.5, j, y + 0.44), P(ro - 0.5, j + 1, y + 0.44), P(ro - 0.1, j + 1, y + 0.44), P(ro - 0.1, j, y + 0.44), UP);
        quad('seatGold', P(ro - 0.12, j, y + 0.44), P(ro - 0.12, j + 1, y + 0.44), P(ro - 0.12, j + 1, y + 0.88), P(ro - 0.12, j, y + 0.88), inward(j));
      }
      const rs = ro - 0.62, len = rs * DS, n = Math.max(1, Math.round(len / 0.52));
      const away = deg > 18 && deg < 40 && k >= 1 && k <= 9;
      for (let i = 0; i < n; i++) {
        if (R() > (stu ? 0.97 : k > 12 ? 0.84 : 0.91)) continue;
        const th = (j + (i + 0.5) / n) * DS;
        addFan(Math.cos(th) * rs, y + 0.03, Math.sin(th) * rs, stu ? 1 : away && R() < 0.8 ? 2 : 0);
      }
    }
    for (let s = 0; s < 64; s++) {
      const vom = s % 4 === 0;
      if (vom && k <= 5) continue;
      const slab = ri >= RIN - 0.4;
      const y0 = slab ? y - 0.35 : vom ? CY + 2.75 : CY;
      K.solidPoly(sectorPoly(() => ri, () => ro + 0.02, s * 3, s * 3 + 3), y0, y);
    }
  }
  // vomitories: stepped side walls with glass rails, tunnel roof, fascia with section sign
  for (let i = 0; i < 16; i++) {
    const ja = i * 12, jb = ja + 3, jm = ja + 1.5, degm = angOf(jm);
    for (const jj of [ja, jb]) {
      const th = jj * DS, cs = Math.cos(th), sn = Math.sin(th);
      for (let k = 0; k <= 5; k++) {
        const r0 = rU(k), r1 = rU(k + 1), rm = (r0 + r1) / 2, y = yU(k);
        K.box('riser', rm * cs, (CY + y) / 2, rm * sn, TU + 0.02, y - CY, 0.2, { ry: -th });
        K.box('glass', rm * cs, y + 0.45, rm * sn, TU, 0.9, 0.04, { ry: -th });
        K.box('rail', rm * cs, y + 0.92, rm * sn, TU, 0.05, 0.06, { ry: -th, solid: false });
      }
      const r0 = rU(6), rm = (r0 + RIN) / 2;
      K.box('riser', rm * cs, CY + 1.3, rm * sn, RIN - r0, 2.6, 0.2, { ry: -th });
    }
    const r6 = rU(6), wd = 2 * r6 * Math.sin(1.5 * DS);
    const F = fr(degm, r6, 1);
    boxF(F, 'black', 0, 0, CY + 2.6 + (yU(6) - CY - 2.6) / 2, wd, yU(6) - CY - 2.6 + 0.02, 0.12, { solid: false });
    boxF(F, 'glass', 0, -0.06, yU(6) + 0.45, wd, 0.9, 0.04);
    boxF(F, 'rail', 0, -0.06, yU(6) + 0.92, wd, 0.05, 0.06, { solid: false });
    planeF(F, 'signs', portalCell[i], 0, 0.07, CY + 2.95, 2.2, 0.44);
    const Fr = fr(degm, (r6 + RIN) / 2, 1);
    boxF(Fr, 'ceil', 0, 0, CY + 2.68, 2 * RIN * Math.sin(1.5 * DS) + 0.2, 0.16, RIN - r6 + 0.1, { solid: false });
    // tunnel floor slab
    K.solidPoly(sectorPoly(() => RX2 - 0.05, () => RIN + 0.1, ja, jb), CY - 0.3, CY);
    for (let j = ja; j < jb; j++) quad('aisle', P(RX2, j, CY + 0.003), P(RX2, j + 1, CY + 0.003), P(RIN, j + 1, CY + 0.003), P(RIN, j, CY + 0.003), UP);
    // section-number plates on the bowl side
  }

  // ================================================================================================ concourse
  for (let j = 0; j < NS; j++) {
    const lob = segLobby(j), ro = lob ? 41.6 : RWI;
    quad('terrazzo', P(RIN, j, CY + 0.002), P(RIN, j + 1, CY + 0.002), P(ro, j + 1, CY + 0.002), P(ro, j, CY + 0.002), UP);
    K.solidPoly(sectorPoly(() => RIN - 0.1, () => (lob ? 41.65 : RWI + 0.1), j, j + 1), CY - 0.3, CY);
    // ceiling + LED light lines
    quad('ceil', P(RIN, j, CY + 4), P(RIN, j + 1, CY + 4), P(RWI, j + 1, CY + 4), P(RWI, j, CY + 4), DOWN);
    for (const rr of [41.0, 44.2]) quad('led', P(rr, j, CY + 3.97), P(rr, j + 1, CY + 3.97), P(rr + 0.22, j + 1, CY + 3.97), P(rr + 0.22, j, CY + 3.97), DOWN);
    // inner wall (r 39) with the vomitory openings; gold stripe band
    const th = (j + 0.5) * DS, cs = Math.cos(th), sn = Math.sin(th), len = 2 * RIN * Math.sin(DS / 2) + 0.02, ry = Math.atan2(-cs, -sn);
    if (isVomSeg(j)) K.box('innerWall', RIN * cs, CY + 3.3, RIN * sn, len, 1.4, 0.2, { ry, tile: 2 });
    else {
      K.box('innerWall', RIN * cs, CY + 2, RIN * sn, len, 4, 0.2, { ry, tile: 2 });
      K.box('gold', (RIN + 0.11) * cs, CY + 3.72, (RIN + 0.11) * sn, len, 0.05, 0.02, { ry, solid: false });
      K.box('gold', (RIN + 0.11) * cs, CY + 1.15, (RIN + 0.11) * sn, len, 0.12, 0.02, { ry, solid: false });
      K.box('gold', (RIN + 0.11) * cs, CY + 0.08, (RIN + 0.11) * sn, len, 0.16, 0.02, { ry, solid: false });
    }
    if (lob) K.box('lime', RIN * cs, CY / 2, RIN * sn, len, CY, 0.2, { ry });
    // drum wall: brick at concourse level (and lobby height), dark above the top row; slit windows
    const lw = 2 * RW * Math.sin(DS / 2) + 0.03;
    const degj = angOf(j + 0.5);
    const doorSeg = LOBBIES.some((L) => Math.abs(((degj - L.deg + 540) % 360) - 180) < 4.7);
    if (lob) {
      if (doorSeg) K.box('brick', RW * cs, (3.4 + CY + 4) / 2, RW * sn, lw, CY + 0.6, 0.3, { ry, solid: false, tile: 2.4 });
      else K.box('brick', RW * cs, (CY + 4) / 2, RW * sn, lw, CY + 4, 0.3, { ry, solid: false, tile: 2.4 });
    } else K.box('brick', RW * cs, CY + 2, RW * sn, lw, 4, 0.3, { ry, solid: false, tile: 2.4 });
    K.box('drumDark', RW * cs, (yU(NU - 1) + DOME_Y) / 2, RW * sn, lw, DOME_Y - yU(NU - 1), 0.3, { ry, solid: false });
    K.solid(RW * cs, RW * sn, lw, 0.34, { ry, y0: 0, y1: DOME_Y + 2 });
    K.box('lime', (RWI - 0.02) * cs, CY + 4 - 0.1, (RWI - 0.02) * sn, lw, 0.2, 0.06, { ry, solid: false });
  }
  // ---- detail helpers
  const cylF = (F, m, u, w, y, rt, rb, h, o = {}) => { const [x, z] = F.pos(u, w); K.cyl(m, x, y, z, rt, rb, h, { solid: false, seg: 8, ...o }); };
  const bin = (F, u, w, y = CY) => { cylF(F, 'black', u, w, y + 0.45, 0.24, 0.21, 0.9, { solid: true, seg: 10 }); cylF(F, 'gold', u, w, y + 0.93, 0.25, 0.25, 0.07, { seg: 10 }); };
  const stanchion = (F, u, w, y = CY) => { cylF(F, 'stainless', u, w, y + 0.5, 0.028, 0.028, 1.0, { solid: true, seg: 6 }); cylF(F, 'black', u, w, y + 0.02, 0.17, 0.17, 0.04); };
  const belt = (F, u, w0, w1, y = CY) => boxF(F, 'black', u, (w0 + w1) / 2, y + 0.92, 0.012, 0.06, w1 - w0, { solid: false });
  function popcornMachine(F, u, w, y0) {
    boxF(F, 'red', u, w, y0 + 0.1, 0.8, 0.2, 0.55, { solid: false }); boxF(F, 'red', u, w, y0 + 0.91, 0.84, 0.14, 0.58, { solid: false });
    for (const sx of [-1, 1]) for (const dw of [-0.25, 0.25]) boxF(F, 'stainless', u + sx * 0.38, w + dw, y0 + 0.51, 0.035, 0.66, 0.035, { solid: false });
    boxF(F, 'glass', u, w, y0 + 0.51, 0.76, 0.64, 0.52, { solid: false });
    for (let i = 0; i < 26; i++) { const [x, z] = F.pos(u + (R() - 0.5) * 0.62, w + (R() - 0.5) * 0.36); K.add('gold', new T.IcosahedronGeometry(0.06, 0), mtx(x, y0 + 0.24 + R() * 0.13, z, R() * 3)); }
  }
  function standKit(F, key, wid) {
    const y = CY;
    boxF(F, 'gold', 0, 2.02, y + 3.07, wid, 0.07, 0.04, { solid: false });
    boxF(F, 'led', 0, 1.9, y + 3.08, wid - 0.8, 0.02, 0.12, { solid: false });
    planeF(F, 'signs', cashCell, -wid / 2 + 1.25, 1.97, y + 0.42, 1.5, 0.3);
    for (const u of [-wid / 2 + 1.1, wid / 2 - 1.1]) { // napkins and condiment bottles
      boxF(F, 'stainless', u, 1.72, y + 1.16, 0.18, 0.15, 0.12, { solid: false });
      cylF(F, 'red', u + 0.22, 1.72, y + 1.2, 0.035, 0.035, 0.22, { seg: 6 }); cylF(F, 'gold', u + 0.31, 1.7, y + 1.2, 0.035, 0.035, 0.22, { seg: 6 });
    }
    // back counter: cups, drink tower with taps
    boxF(F, 'stainless', 0, 0.45, y + 0.88, 2.2, 0.06, 0.5, { solid: false });
    boxF(F, 'black', 0, 0.45, y + 0.43, 2.2, 0.84, 0.46, { solid: false });
    boxF(F, 'stainless', 0, 0.38, y + 1.25, 0.9, 0.62, 0.3, { solid: false });
    for (let i = 0; i < 5; i++) { boxF(F, 'black', -0.32 + i * 0.16, 0.56, y + 1.36, 0.05, 0.16, 0.06, { solid: false }); boxF(F, i % 2 ? 'red' : 'white', -0.32 + i * 0.16, 0.54, y + 1.52, 0.11, 0.09, 0.02, { solid: false }); }
    for (let i = 0; i < 6; i++) cylF(F, 'white', 0.6 + (i % 3) * 0.14, 0.45 + (i > 2 ? 0.14 : 0), y + 1.05, 0.055, 0.04, 0.28, { seg: 7 });
    if (key === 'POPCORN') popcornMachine(F, wid / 2 - 2.0, 1.62, y + 1.09);
    else if (key === 'DOGS' || key === 'GRILL' || key === 'CONC') { // roller grill
      const u = wid / 2 - 2.0;
      boxF(F, 'stainless', u, 1.66, y + 1.16, 0.95, 0.14, 0.45, { solid: false });
      for (let i = 0; i < 5; i++) { const [x, z] = F.pos(u, 1.5 + i * 0.08); K.add('stainless', new T.CylinderGeometry(0.02, 0.02, 0.85, 6), mtx(x, y + 1.25, z, F.ry, 0).multiply(new T.Matrix4().makeRotationZ(Math.PI / 2))); }
      for (let i = 0; i < 8; i++) { const [x, z] = F.pos(u - 0.33 + (i % 4) * 0.22, 1.54 + Math.floor(i / 4) * 0.16); K.add('rim', new T.CylinderGeometry(0.022, 0.022, 0.17, 6), mtx(x, y + 1.29, z, F.ry, 0).multiply(new T.Matrix4().makeRotationZ(Math.PI / 2))); }
      boxF(F, 'glass', u, 1.66, y + 1.48, 0.95, 0.04, 0.45, { solid: false, rx: 0.25 });
    } else if (key === 'PIZZA' || key === 'TACOS' || key === 'SWEET') { // warmer / display shelf
      const u = wid / 2 - 2.0;
      boxF(F, 'glass', u, 1.64, y + 1.42, 1.1, 0.64, 0.45, { solid: false });
      for (const h of [1.11, 1.42, 1.74]) boxF(F, 'stainless', u, 1.64, y + h, 1.14, 0.03, 0.48, { solid: false });
      for (let i = 0; i < 6; i++) boxF(F, key === 'SWEET' ? 'white' : 'warm', u - 0.36 + (i % 3) * 0.36, 1.64, y + (i > 2 ? 1.48 : 1.17), 0.26, 0.08, 0.3, { solid: false });
    }
    // queue posts and belts along both lines, bins at the pilasters, extinguisher cabinet
    for (const sx of [-1, 1]) {
      const u = sx * 1.25;
      stanchion(F, u, 2.45); stanchion(F, u, 3.55); belt(F, u, 2.45, 3.55);
      // no bin where it would narrow the top of a lobby stair
      { const [x, z] = F.pos(sx * (wid / 2 + 0.12), 2.3), a = (Math.atan2(z, x) / D2R + 360) % 360; if (!inLobby(a) && !inLobby(a + 3) && !inLobby(a - 3)) bin(F, sx * (wid / 2 + 0.12), 2.3); }
    }
    boxF(F, 'red', wid / 2 + 0.15, 2.03, CY + 1.35, 0.24, 0.6, 0.08, { solid: false });
    boxF(F, 'white', wid / 2 + 0.15, 2.075, CY + 1.45, 0.14, 0.24, 0.01, { solid: false });
  }
  // flat T-shirt outline (about 0.55 x 0.7 m), hung facing along the frame normal
  const tee = (m, x, y, z, ry, s = 1) => {
    const sh = new T.Shape(); const P_ = [[-0.09, 0.34], [-0.27, 0.27], [-0.34, 0.1], [-0.23, 0.05], [-0.19, 0.11], [-0.2, -0.36], [0.2, -0.36], [0.19, 0.11], [0.23, 0.05], [0.34, 0.1], [0.27, 0.27], [0.09, 0.34], [0, 0.28]];
    sh.moveTo(P_[0][0], P_[0][1]); for (const [a, b] of P_.slice(1)) sh.lineTo(a, b);
    for (const back of [0, Math.PI]) { const g = new T.ShapeGeometry(sh); g.scale(s, s, 1); K.add(m, g, mtx(x, y, z, ry + back)); } // both faces
  };
  const SHIRTS = ['black', 'chair', 'white', 'concrete'];
  function shirtRack(F, u, w, y, i) {
    for (const du of [-0.98, 0.98]) boxF(F, 'stainless', u + du, w, y + 0.85, 0.04, 1.7, 0.04, { solid: false });
    boxF(F, 'stainless', u, w, y + 1.7, 2.0, 0.04, 0.04, { solid: false });
    boxF(F, 'black', u, w, y + 0.22, 2.0, 0.44, 0.5);
    for (let k = 0; k < 9; k++) {
      const du = -0.8 + k * 0.2, [x, z] = F.pos(u + du, w + (k % 2 ? 0.07 : -0.07));
      tee(SHIRTS[(i + Math.floor(k / 2)) % 4], x, y + 1.3, z, F.ry + (k % 3 - 1) * 0.12, 0.98);
      boxF(F, 'stainless', u + du, w + (k % 2 ? 0.035 : -0.035), y + 1.66, 0.012, 0.1, 0.012, { solid: false });
    }
    for (let k = 0; k < 6; k++) for (let n = 0; n < 2 + ((k + i) % 3); n++) boxF(F, SHIRTS[(k + i + n) % 4], u - 0.75 + k * 0.3, w, y + 0.47 + n * 0.045, 0.26, 0.04, 0.34, { solid: false });
  }
  function storeFittings(F, wid, y) {
    const cap = (m, x, cy, z, ry) => { K.add(m, new T.SphereGeometry(0.12, 8, 4, 0, TAU, 0, Math.PI / 2), mtx(x, cy, z, ry)); K.add(m, new T.BoxGeometry(0.15, 0.015, 0.12), mtx(x + Math.sin(ry) * 0.14, cy + 0.005, z + Math.cos(ry) * 0.14, ry)); };
    for (const sx of [-1, 1]) for (let s = 0; s < 3; s++) { // side wall shelves: caps and basketballs
      const u = sx * (wid / 2 - 0.9), h = y + 0.75 + s * 0.62;
      boxF(F, 'wood', u, 0.22, h, 1.6, 0.04, 0.4, { solid: false });
      for (let k = 0; k < 4; k++) { const [x, z] = F.pos(u - 0.57 + k * 0.38, 0.22); if (s === 0) K.add('rim', new T.SphereGeometry(0.12, 10, 7), mtx(x, h + 0.14, z)); else cap(SHIRTS[(k + s) % 3], x, h + 0.03, z, F.ry); }
    }
    for (const sx of [-1, 1]) { // mannequins in gear
      const [x, z] = F.pos(sx * (wid / 2 - 0.45), 0.55);
      K.cyl('black', x, y + 0.02, z, 0.24, 0.24, 0.04, { solid: false, seg: 10 }); K.cyl('stainless', x, y + 0.45, z, 0.025, 0.025, 0.9, { solid: false, seg: 6 }); K.solidCircle(x, z, 0.28, y, y + 1.6);
      K.cyl('black', x, y + 0.82, z, 0.15, 0.13, 0.34, { solid: false, seg: 8 });
      K.cyl(sx < 0 ? 'chair' : 'black', x, y + 1.22, z, 0.2, 0.15, 0.5, { solid: false, seg: 8 });
      K.cyl('white', x, y + 1.51, z, 0.045, 0.05, 0.08, { solid: false, seg: 6 });
      K.add('white', new T.SphereGeometry(0.11, 8, 6), mtx(x, y + 1.66, z, 0));
    }
    planeF(F, 'signs', cashCell, wid / 2 - 1.2, 1.56, y + 0.6, 1.3, 0.28);
    for (let k = 0; k < 16; k++) { const [x, z] = F.pos(-wid / 2 + 0.9 + k * (wid - 1.8) / 15, 0.1); tee(SHIRTS[(k + (k > 7)) % 4], x, y + 2.75, z, F.ry, 0.82); }
    boxF(F, 'stainless', 0, 0.09, y + 3.07, wid - 1.2, 0.035, 0.035, { solid: false });
  }

  // ---- concourse features on the outer wall
  const workerTop = ['#1c1c1c', '#c28e0e'];
  const qPeople = (F, n, w0 = 2.5) => { for (let i = 0; i < n; i++) { const [x, z] = F.pos((R() - 0.5) * 0.5 + (i % 2 ? 0.2 : -0.2) * (i > 2 ? 1 : 0), w0 + i * 0.62); K.person(x, CY, z, F.ry + Math.PI + (R() - 0.5) * 0.3, { pose: 'stand', phone: 0.35 }); } };
  const stand = (deg, key, wid = 7.2) => {
    const F = fr(deg, RWI, 1), st = STANDS[key], y = CY;
    boxF(F, 'tile', 0, 0.15, y + 1.8, wid, 3.6, 0.3, { solid: false, tile: 1 });
    for (const sx of [-1, 1]) boxF(F, 'brick', sx * (wid / 2 + 0.15), 1.0, y + 2, 0.3, 4, 2.0, { tile: 2.4 });
    boxF(F, 'counter', 0, 1.65, y + 0.52, wid - 0.4, 1.04, 0.6);
    boxF(F, 'gold', 0, 1.96, y + 0.75, wid - 0.4, 0.1, 0.02, { solid: false });
    boxF(F, 'stainless', 0, 1.62, y + 1.065, wid - 0.3, 0.05, 0.78, { solid: false });
    boxF(F, 'black', 0, 1.0, y + 3.55, wid, 0.9, 2.0, { solid: false });
    planeF(F, 'signs', st.cell, 0, 2.01, y + 3.55, wid - 0.6, 0.72);
    for (const u of [-wid / 3.2, 0, wid / 3.2]) planeF(F, 'menus', st.menuCell, u, 0.31, y + 2.55, 1.8, 0.9);
    // equipment along the back: fountain machine, warmers
    boxF(F, 'stainless', -wid / 3, 0.55, y + 0.5, 1.4, 1.0, 0.6, { solid: false });
    boxF(F, 'warm', wid / 3.4, 0.6, y + 1.25, 1.2, 0.5, 0.5, { solid: false });
    boxF(F, 'stainless', wid / 3.4, 0.6, y + 0.5, 1.4, 1.0, 0.6, { solid: false });
    for (let i = 0; i < 4; i++) { const u = -wid / 2 + 0.6 + i * (wid - 1.2) / 3; boxF(F, 'dark', u, 1.62, y + 1.2, 0.35, 0.22, 0.25, { solid: false }); }
    for (let i = 0; i < 3; i++) { const [x, z] = F.pos(-wid / 3 + i * wid / 3 + (R() - 0.5) * 0.4, 0.95); K.person(x, y, z, F.ry, { pose: 'stand', top: workerTop[i % 2] }); }
    standKit(F, key, wid, deg);
    for (let q = 0; q < 2; q++) qPeople(fr(deg + (q ? 2.2 : -2.2), RWI, 1), 2 + Math.floor(R() * 3));
  };
  const restrooms = (deg) => {
    { const F = fr(deg, RWI, 1); // drinking fountain between the two entrances
      boxF(F, 'stainless', 0, 0.2, CY + 0.95, 0.5, 0.16, 0.36); boxF(F, 'stainless', 0, 0.08, CY + 0.55, 0.3, 0.7, 0.14, { solid: false });
      boxF(F, 'stainless', 0.12, 0.3, CY + 1.08, 0.04, 0.1, 0.04, { solid: false }); boxF(F, 'white', 0, 0.02, CY + 1.55, 0.6, 0.5, 0.02, { solid: false }); }
    for (const [dd, cell] of [[-2.4, menCell], [2.4, womenCell]]) {
      const F = fr(deg + dd, RWI, 1);
      for (const sx of [-1, 1]) boxF(F, 'tile', sx * 1.35, 0.7, CY + 1.6, 0.2, 3.2, 1.4);
      boxF(F, 'dark', 0, 0.05, CY + 1.5, 2.5, 3.0, 0.1, { solid: false });
      boxF(F, 'tile', 0, 0.6, CY + 1.2, 1.8, 2.4, 0.15, { solid: false }); // privacy screen
      boxF(F, 'black', 0, 0.75, CY + 3.25, 2.9, 0.5, 1.5, { solid: false });
      planeF(F, 'signs', cell, 0, 1.51, CY + 3.25, 2.2, 0.44);
    }
  };
  const teamShop = (deg) => {
    const F = fr(deg, RWI, 1), wid = 10.5, y = CY;
    planeF(F, 'merch', [0, 0, 1, 1], 0, 0.02, y + 1.75, wid - 0.4, 3.1);
    for (const sx of [-1, 1]) boxF(F, 'brick', sx * (wid / 2 + 0.15), 1.6, y + 2, 0.3, 4, 3.2, { tile: 2.4 });
    boxF(F, 'black', 0, 1.6, y + 3.6, wid, 0.8, 3.2, { solid: false });
    planeF(F, 'signs', shopCell, 0, 3.21, y + 3.6, wid - 1.5, 0.66);
    boxF(F, 'wood', 0, 0.6, y + 0.02, wid, 0.04, 1.2, { solid: false });
    for (let i = 0; i < 3; i++) shirtRack(F, -3.2 + i * 3.2, 2.0, y, i);
    storeFittings(F, wid, y);
    boxF(F, 'counter', wid / 2 - 1.2, 1.2, y + 0.52, 1.6, 1.04, 0.7);
    { const [x, z] = F.pos(wid / 2 - 1.2, 0.65); K.person(x, y, z, F.ry, { pose: 'stand', top: '#c28e0e' }); }
    for (let i = 0; i < 7; i++) { const [x, z] = F.pos(-4.6 + i * 1.5 + (R() - 0.5) * 0.4, i % 2 ? 1.2 : 2.75); K.person(x, y, z, F.ry + Math.PI + (R() - 0.5) * 2, { pose: 'stand', phone: 0.1 }); }
  };
  const kiosk = (deg, cell, kind) => {
    const F = fr(deg, RWI, 1);
    if (kind === 'GUEST') { // guest services, first aid and lost & found share one desk (south end)
      planeF(F, 'signs', aidCell, 0, 0.02, CY + 2.25, 2.0, 0.4);
      for (const [dx, dy, w, h] of [[0, 0, 0.14, 0.42], [0, 0, 0.42, 0.14]]) boxF(F, 'red', -1.45 + dx, 0.05, CY + 2.25 + dy, w, h, 0.03, { solid: false });
      boxF(F, 'white', -1.45, 0.02, CY + 2.25, 0.6, 0.6, 0.02, { solid: false });
      boxF(F, 'red', 1.35, 0.14, CY + 1.45, 0.45, 0.55, 0.22, { solid: false }); // AED cabinet
      for (const [u, w] of [[-0.7, 1.75], [0.35, 1.85], [0.9, 2.3]]) { const [px, pz] = F.pos(u, w); K.person(px, CY, pz, F.ry + Math.PI + (R() - 0.5) * 0.5, { pose: 'stand' }); }
    } else if (kind === 'POPCART') {
      popcornMachine(F, -0.95, 1.05, CY + 1.14);
      for (const [u, w] of [[0.1, 1.85], [0.3, 2.5]]) { const [px, pz] = F.pos(u, w); K.person(px, CY, pz, F.ry + Math.PI + (R() - 0.5) * 0.3, { pose: 'stand', phone: 0.4 }); }
    } else {
      for (let i = 0; i < 4; i++) for (let k = 0; k < 2 + (i % 3); k++) boxF(F, k % 2 ? 'gold' : 'white', -1.0 + i * 0.42, 1.0, CY + 1.165 + k * 0.022, 0.24, 0.02, 0.32, { solid: false });
    }
    boxF(F, 'counter', 0, 1.0, CY + 0.55, 3.0, 1.1, 0.7);
    boxF(F, 'stainless', 0, 1.0, CY + 1.12, 3.1, 0.05, 0.8, { solid: false });
    boxF(F, 'black', 0, 0.3, CY + 2.9, 3.6, 0.6, 0.4, { solid: false });
    planeF(F, 'signs', cell, 0, 0.51, CY + 2.9, 3.0, 0.55);
    const [x, z] = F.pos(0, 0.45); K.person(x, CY, z, F.ry, { pose: 'stand', top: '#c28e0e' });
  };
  const OUTER = [
    [68.5, 'GRILL'], [78, 'RR'], [90, 'SHOP'], [102, 'GUEST'], [111.5, 'RR'],
    [158.5, 'PIZZA'], [168, 'RR'], [177.5, 'BEER'], [187, 'TACOS'], [196, 'RR'], [203, 'POPCART'],
    [248.5, 'DOGS'], [258, 'RR'], [270, 'SHOP'], [281.5, 'GRILL'], [291, 'RR'], [300.5, 'SWEET'], [310, 'RR'], [319.5, 'BEER'],
    [329, 'PIZZA'], [338.5, 'RR'], [348, 'POPCORN'], [357.5, 'CONC'], [367, 'RR'], [375.5, 'TACOS'], [383, 'PROG'],
  ];
  for (const [deg, kind] of OUTER) {
    if (kind === 'RR') restrooms(deg); else if (kind === 'SHOP') teamShop(deg);
    else if (kind === 'PROG') kiosk(deg, progCell, 'PROG'); else if (kind === 'GUEST') kiosk(deg, guestCell, 'GUEST');
    else if (kind === 'POPCART') kiosk(deg, STANDS.POPCORN.cell, 'POPCART'); else stand(deg, kind);
  }
  // ---- concourse features on the inner wall: murals, trophy cases, drink rails, portal signs; hanging TVs
  for (let i = 0; i < 16; i++) {
    const pdeg = angOf(i * 12 + 1.5);
    { const F = fr(pdeg, RIN + 0.11, -1); planeF(F, 'signs', portalCell[i], 0, 0.0, CY + 3.25, 3.0, 0.6); }
    // ushers flanking the portal
    { const F = fr(pdeg, RIN + 0.6, -1); for (const u of [-2.3, 2.3]) { const [x, z] = F.pos(u, 0.1); K.person(x, CY, z, F.ry + (u > 0 ? -0.6 : 0.6), { pose: 'stand', top: '#c9a227' }); } }
    const gdeg = pdeg + 11.25, F = fr(gdeg, RIN + 0.1, -1), kind = i % 4;
    if (kind === 0 || kind === 2) { planeF(F, 'murals', muralCells[(i / 2) % 4 | 0], 0, 0.03, CY + 2.15, 6.4, 3.2); }
    if (kind === 1) { // display case
      const n = (i - 1) / 4;
      displayCase(F, CY, [HEAD.mbbAA, HEAD.champs99, HEAD.keady, HEAD.wooden][n], n);
      for (let p = 0; p < 2; p++) { const [x, z] = F.pos(-1 + p * 2 + (R() - 0.5) * 0.6, 1.4 + R() * 0.4); K.person(x, CY, z, F.ry + Math.PI + (R() - 0.5) * 0.5, { pose: 'stand' }); }
    }
    if (kind === 3) { // drink rail with people
      boxF(F, 'wood', 0, 0.2, CY + 1.08, 5.6, 0.06, 0.4, { solid: false });
      for (let p = 0; p < 4; p++) { if (R() < 0.25) continue; const [x, z] = F.pos(-2.2 + p * 1.45, 0.75); K.person(x, CY, z, F.ry + Math.PI, { pose: 'stand', phone: 0.4 }); }
      planeF(F, 'murals', muralCells[3 - ((i >> 2) % 4)], 0, 0.03, CY + 2.55, 4.6, 2.3);
    }
    // TV hanging in the middle of the concourse
    { const Ft = fr(gdeg + 5.5, 42.8, 1); boxF(Ft, 'black', 0, 0, CY + 3.1, 1.5, 0.88, 0.1, { solid: false }); boxF(Ft, 'rail', 0, 0, CY + 3.75, 0.05, 0.5, 0.05, { solid: false });
      planeF(Ft, 'vb', [0, 0, 1, 1], 0, 0.051, CY + 3.1, 1.4, 0.79); const Fb = fr(gdeg + 5.5, 42.8, -1); planeF(Fb, 'vb', [0, 0, 1, 1], 0, 0.051, CY + 3.1, 1.4, 0.79); }
  }

  // ---- inner wall exhibit panels, drink cups, floor inlays, exposed ceiling
  const HEADS = [HEAD.legacy, HEAD.poy, HEAD.wbbAA];
  for (let i = 0; i < 16; i++) {
    const gdeg = angOf(i * 12 + 1.5) + 11.25;
    for (const [sd, n] of [[-1, (i * 2) % 8], [1, (i * 2 + 3) % 8]]) {
      const F = fr(gdeg + sd * 6.55, RIN + 0.1, -1);
      planeF(F, 'panelArt', PANEL[n], 0, 0.035, CY + 2.3, 1.34, 2.0);
      boxF(F, 'stainless', 0, 0.012, CY + 2.3, 1.42, 2.08, 0.02, { solid: false });
      boxF(F, 'led', 0, 0.14, CY + 3.4, 0.9, 0.03, 0.08, { solid: false });
      const P2 = fr(gdeg + sd * 7.85, RIN + 0.1, -1); // slim pilaster with a gold reveal
      boxF(P2, 'black', 0, 0.06, CY + 2.0, 0.26, 4.0, 0.12, { solid: false });
      boxF(P2, 'gold', 0, 0.125, CY + 2.0, 0.05, 4.0, 0.012, { solid: false });
    }
    const F = fr(gdeg, RIN + 0.1, -1);
    if (i % 4 === 0 || i % 4 === 2) { planeF(F, 'headline', HEADS[(i / 2) % 3 | 0], 0, 0.035, CY + 0.62, 3.2, 0.62); }
    if (i % 4 === 3) for (let c = 0; c < 6; c++) cylF(F, c % 3 ? 'white' : 'gold', -2.3 + c * 0.9 + R() * 0.3, 0.2, CY + 1.18, 0.045, 0.035, 0.14, { seg: 7 });
  }
  for (let j = 0; j < NS; j++) { // terrazzo border bands (inner and outer edge)
    const lob = segLobby(j), y = CY + 0.006;
    const band = (m, a, b, yy) => quad(m, P(a, j, yy), P(a, j + 1, yy), P(b, j + 1, yy), P(b, j, yy), UP);
    band('black', RIN + 0.1, RIN + 0.38, y); band('gold', RIN + 0.38, RIN + 0.47, y);
    const ro = lob ? 41.5 : RWI - 0.06;
    band('black', ro - 0.28, ro, y); band('gold', ro - 0.37, ro - 0.28, y);
  }
  for (let i = 0; i < 16; i++) { // gold strips framing each portal mouth
    const a0 = angOf(i * 12), a1 = angOf(i * 12 + 3);
    for (const a of [a0, a1]) { const F = fr(a, RIN + 2.2, -1); boxF(F, 'gold', 0, 0, CY + 0.005, 0.07, 0.008, 3.6, { solid: false }); }
    if (i % 2 === 0) { const t = (angOf(i * 12 + 1.5) + 11.25) * D2R; const [x, z] = [42.6 * Math.cos(t), 42.6 * Math.sin(t)]; if (!inLobby(t / D2R)) cellPlane('signs', logoUV, 2.1, 2.1, x, CY + 0.012, z, Math.atan2(Math.cos(t), Math.sin(t)), -Math.PI / 2); }
  }
  for (let s = 0; s < 64; s++) { // exposed black ceiling: radial steel, spiral ducts, sprinkler main
    const a = (s + 0.5) * 5.625, F = fr(a, 42.7, 1);
    boxF(F, 'riser', 0, 0, CY + 3.9, 0.2, 0.2, 7.0, { solid: false });
    for (const [rr, rad, yy] of [[42.75, 0.3, 3.56], [45.45, 0.2, 3.62]]) {
      const len = 2 * rr * Math.sin(2.8125 * D2R) + 0.03, G = fr(a, rr, 1), [x, z] = G.pos(0, 0);
      const g = new T.CylinderGeometry(rad, rad, len, 10, 1, true); g.rotateZ(Math.PI / 2); K.add('duct', g, mtx(x, CY + yy, z, G.ry));
      if (s % 2 === 0) { const c = new T.CylinderGeometry(rad + 0.025, rad + 0.025, 0.07, 10, 1, true); c.rotateZ(Math.PI / 2); K.add('riser', c, mtx(x, CY + yy, z, G.ry)); }
      if (s % 4 === 1) boxF(G, 'black', 0, 0, CY + yy - rad - 0.02, 0.6, 0.06, 0.24, { solid: false });
    }
    { const G = fr(a, 39.9, 1), len = 2 * 39.9 * Math.sin(2.8125 * D2R) + 0.02; boxF(G, 'red', 0, 0, CY + 3.82, len, 0.07, 0.07, { solid: false }); }
  }
  // portal tunnels: gold wayfinding band and an exit sign over the concourse mouth
  for (let i = 0; i < 16; i++) {
    for (const [jj, sd] of [[i * 12, 1], [i * 12 + 3, -1]]) {
      const th = jj * DS, r0 = rU(2), rm = (r0 + RIN) / 2, o = sd * 0.11;
      K.box('gold', rm * Math.cos(th) - o * Math.sin(th), CY + 1.15, rm * Math.sin(th) + o * Math.cos(th), RIN - r0, 0.12, 0.02, { ry: -th, solid: false });
    }
  }

  // ================================================================================================ lobbies
  LOBBIES.forEach((L, li) => {
    const c = L.deg, j0 = Math.round((c - LOB_HALF) / (DS / D2R)), j1 = Math.round((c + LOB_HALF) / (DS / D2R));
    for (let j = j0; j < j1; j++) {
      const jj = ((j % NS) + NS) % NS;
      quad('terrazzo', P(RIN + 0.1, jj, 0.003), P(RIN + 0.1, jj + 1, 0.003), P(RWI, jj + 1, 0.003), P(RWI, jj, 0.003), UP);
      quad('ceil', P(RIN + 0.1, jj, CY - 0.3), P(RIN + 0.1, jj + 1, CY - 0.3), P(41.6, jj + 1, CY - 0.3), P(41.6, jj, CY - 0.3), DOWN);
      quad('lime', P(41.6, jj, CY - 0.3), P(41.6, jj + 1, CY - 0.3), P(41.6, jj + 1, CY + 0.002), P(41.6, jj, CY + 0.002), [-inward(jj)[0], 0, -inward(jj)[2]]);
      // bridge rail (concourse level, over the atrium)
      const th = (jj + 0.5) * DS, len = 2 * 41.7 * Math.sin(DS / 2) + 0.01, ry = Math.atan2(-Math.cos(th), -Math.sin(th));
      K.box('glass', 41.7 * Math.cos(th), CY + 0.53, 41.7 * Math.sin(th), len, 1.06, 0.03, { ry });
      K.box('rail', 41.7 * Math.cos(th), CY + 1.08, 41.7 * Math.sin(th), len, 0.06, 0.08, { ry, solid: false });
    }
    // atrium pendant lights (drum pendants hanging from the concourse ceiling)
    for (const a of [-12, -4, 4, 12]) {
      const t = (c + a) * D2R, x = 44.0 * Math.cos(t), z = 44.0 * Math.sin(t);
      K.box('rail', x, CY + 3.2, z, 0.03, 1.6, 0.03, { solid: false });
      K.cyl('black', x, CY + 2.3, z, 0.55, 0.55, 0.35, { solid: false, seg: 16 });
      K.cyl('led', x, CY + 2.115, z, 0.5, 0.5, 0.02, { solid: false, seg: 16 });
    }
    // floor logo
    { const F = fr(c, 42.6, 1); const [x, z] = F.pos(0, 0); cellPlane('signs', logoUV, 3.2, 3.2, x, 0.01, z, F.ry, -Math.PI / 2); }
    // side walls of the lobby
    for (const sd of [-1, 1]) {
      const th = (c + sd * LOB_HALF) * D2R, cs = Math.cos(th), sn = Math.sin(th);
      K.wall('lime', (RIN + 0.1) * cs, (RIN + 0.1) * sn, RWI * cs, RWI * sn, { h: CY, t: 0.3, tile: 2 });
      // short radial rail closing the gap between the bridge rail and the stair at the concourse edge
      K.box('glass', 42.05 * cs, CY + 0.53, 42.05 * sn, 0.75, 1.06, 0.03, { ry: -th });
    }
    // columns under the bridge
    for (const a of [-15, -9, 9, 15]) {
      const t = (c + a) * D2R, x = 41.6 * Math.cos(t), z = 41.6 * Math.sin(t);
      K.cyl('lime', x, (CY - 0.3) / 2, z, 0.28, 0.28, CY - 0.3, { seg: 14 });
      K.cyl('black', x, 0.2, z, 0.31, 0.33, 0.4, { solid: false, seg: 14 });
      K.cyl('gold', x, 0.43, z, 0.295, 0.295, 0.06, { solid: false, seg: 14 });
      K.cyl('black', x, CY - 0.55, z, 0.33, 0.3, 0.5, { solid: false, seg: 14 });
      K.cyl('gold', x, CY - 0.83, z, 0.3, 0.3, 0.06, { solid: false, seg: 14 });
    }
    // grand stairs up to the concourse (both sides)
    for (const sd of [-1, 1]) {
      const ta = (c + sd * 5.625) * D2R, tb = (c + sd * LOB_HALF) * D2R, rr = 44.25;
      const ax = rr * Math.cos(ta), az = rr * Math.sin(ta), bx = rr * Math.cos(tb), bz = rr * Math.sin(tb);
      const L_ = Math.hypot(bx - ax, bz - az), n = 30, ux = (bx - ax) / L_, uz = (bz - az) / L_;
      K.stairs('terrazzo', ax, az, ux, uz, 3.6, n, CY / n, L_ / n, 0, { solidBelow: true, tile: 1.5 });
      // inner rail (toward the centre)
      let px = -uz, pz = ux; if (px * (ax + bx) + pz * (az + bz) > 0) { px = -px; pz = -pz; }
      const ang = Math.atan2(CY, L_), ry = Math.atan2(-uz, ux);
      const mx = (ax + bx) / 2 + px * 1.85, mz = (az + bz) / 2 + pz * 1.85;
      K.add('glass', new T.BoxGeometry(Math.hypot(L_, CY), 0.95, 0.03), new T.Matrix4().compose(new T.Vector3(mx, CY / 2 + 0.5, mz), new T.Quaternion().setFromEuler(new T.Euler(0, ry, ang, 'YXZ')), new T.Vector3(1, 1, 1)));
      K.add('rail', new T.BoxGeometry(Math.hypot(L_, CY), 0.06, 0.07), new T.Matrix4().compose(new T.Vector3(mx, CY / 2 + 0.98, mz), new T.Quaternion().setFromEuler(new T.Euler(0, ry, ang, 'YXZ')), new T.Vector3(1, 1, 1)));
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, top = (i + 1) * CY / n; K.solid(ax + (bx - ax) * t + px * 1.85, az + (bz - az) * t + pz * 1.85, L_ / n + 0.02, 0.1, { ry, y0: top - 0.05, y1: top + 1.0 }); }
      // people on the stairs (standing, a few steps apart)
      for (let i = 4; i < n; i += 7) { const t = (i + 0.5) / n; K.person(ax + (bx - ax) * t + px * (R() - 0.5) * 1.6, (i + 1) * CY / n, az + (bz - az) * t + pz * (R() - 0.5) * 1.6, Math.atan2(ux, uz) + (R() < 0.3 ? Math.PI : 0), { pose: 'stand' }); }
    }
    // entrance doors (daylight glass), transom, sign; ticket scanners
    const Fd = fr(c, RWI - 0.02, 1);
    planeF(Fd, 'doorGlass', [0, 0, 1, 1], 0, 0, 1.7, 7.4, 3.4);
    for (let m = -4; m <= 4; m++) boxF(Fd, 'rail', m * 0.92, 0.04, 1.7, 0.08, 3.4, 0.08, { solid: false });
    boxF(Fd, 'rail', 0, 0.04, 2.45, 7.5, 0.08, 0.08, { solid: false });
    for (let m = -4; m < 4; m++) boxF(Fd, 'stainless', m * 0.92 + 0.46 + (m % 2 ? 0.3 : -0.3), 0.09, 1.1, 0.03, 0.4, 0.05, { solid: false });
    planeF(Fd, 'signs', entCell[li], 0, 0.06, 4.0, 5.5, 1.0);
    planeF(Fd, 'signs', bigCell, 0, 0.06, CY + 2.2, 9.0, 1.8);
    const Fs = fr(c, 45.3, 1);
    for (let m = -3; m <= 3; m++) {
      if (m === 0) continue;
      boxF(Fs, 'black', m * 0.95, 0, 0.5, 0.28, 1.0, 0.32);
      boxF(Fs, 'stainless', m * 0.95, 0.0, 1.05, 0.26, 0.06, 0.2, { solid: false, rx: -0.4 });
      { const [x, z] = Fs.pos(m * 0.95, 0.005); cellPlane('signs', scanCell, 0.23, 0.15, x, 1.088, z, Fs.ry + Math.PI, -Math.PI / 2 + 0.4); }
    }
    for (const m of [-2.5, 0.5, 2.0]) { const [x, z] = Fs.pos(m * 0.95 + 0.45, -0.5); K.person(x, 0, z, Fs.ry + Math.PI, { pose: 'stand', top: '#c9a227' }); }
    // big lobby wall graphic under the bridge
    { const Fw = fr(c, RIN + 0.27, -1); planeF(Fw, 'murals', muralCells[li], 0, 0, 2.5, 8.0, 4.0); }
    // fans arriving: walkers from the doors toward the stairs
    for (let w = 0; w < 6; w++) {
      const sd = w % 2 ? 1 : -1, F2 = fr(c, 44.5, 1);
      const a = F2.pos((R() - 0.5) * 3, -0.5), b = fr(c + sd * 5.0, 44.25, 1).pos(0, 0);
      K.walker([a, b], { y: 0, pingpong: true, speed: 0.8 + R() * 0.5 });
    }
    for (let g = 0; g < 2; g++) { const F3 = fr(c + (g ? 3 : -3), 41.0, 1); for (let p = 0; p < 3; p++) { const [x, z] = F3.pos(Math.cos(p * 2.1) * 0.6, Math.sin(p * 2.1) * 0.6); const [cx, cz] = F3.pos(0, 0); K.person(x, 0, z, facing(x, z, cx, cz), { pose: 'stand' }); } }
    lobbyDressing(c, li);
  });

  // memorabilia case against the inner wall (frame F faces outward, w = depth from the wall)
  function displayCase(F, y, head, n) {
    boxF(F, 'black', 0, 0.35, y + 0.4, 4.2, 0.8, 0.6);
    boxF(F, 'gold', 0, 0.66, y + 0.74, 4.2, 0.05, 0.02, { solid: false });
    boxF(F, 'wood', 0, 0.35, y + 0.82, 4.12, 0.04, 0.56, { solid: false });
    planeF(F, 'caseBack', caseBacks[n % 4], 0, 0.045, y + 1.58, 4.1, 1.34);
    for (const u of [-2.08, -0.7, 0.7, 2.08]) boxF(F, 'stainless', u, 0.64, y + 1.55, 0.035, 1.44, 0.035, { solid: false });
    boxF(F, 'glass', 0, 0.65, y + 1.55, 4.14, 1.42, 0.02, { solid: false });
    boxF(F, 'black', 0, 0.35, y + 2.33, 4.2, 0.12, 0.64, { solid: false });
    boxF(F, 'led', 0, 0.42, y + 2.26, 3.9, 0.02, 0.1, { solid: false });
    planeF(F, 'headline', head, 0, 0.035, y + 2.86, 3.4, 0.85);
    const trophy = (u, s) => {
      boxF(F, 'black', u, 0.34, y + 0.89, 0.2 * s, 0.1, 0.2 * s, { solid: false });
      cylF(F, 'goldShiny', u, 0.34, y + 0.94 + 0.1 * s, 0.025 * s, 0.05 * s, 0.2 * s);
      cylF(F, 'goldShiny', u, 0.34, y + 0.94 + 0.3 * s, 0.12 * s, 0.045 * s, 0.2 * s, { seg: 10 });
    };
    const ball = (u) => { const [x, z] = F.pos(u, 0.34); cylF(F, 'black', u, 0.34, y + 0.87, 0.07, 0.09, 0.06); K.add('rim', new T.SphereGeometry(0.12, 10, 7), mtx(x, y + 1.01, z)); };
    if (n === 1) { // the 1999 title
      trophy(0, 2.0); trophy(-0.75, 1.1); trophy(0.75, 1.1); ball(-1.5); ball(1.5);
    } else if (n === 2) { // corner of Coach Keady's desk
      boxF(F, 'wood', -1.2, 0.36, y + 1.2, 0.9, 0.07, 0.42, { solid: false });
      boxF(F, 'wood', -1.55, 0.36, y + 1.0, 0.1, 0.34, 0.36, { solid: false });
      boxF(F, 'wood', -0.9, 0.36, y + 1.0, 0.1, 0.34, 0.36, { solid: false });
      trophy(-1.0, 0.8); ball(0.0); trophy(0.75, 1.2); trophy(1.45, 0.9);
    } else if (n === 3) { // John Wooden's letter sweater
      const [x, z] = F.pos(0, 0.3); tee('black', x, y + 1.42, z, F.ry, 1.15);
      for (const [du, dy, w, h] of [[-0.06, 0, 0.045, 0.24], [0.0, 0.1, 0.12, 0.045], [0.05, 0.05, 0.045, 0.13], [0.0, 0.0, 0.12, 0.045]]) boxF(F, 'gold', du, 0.315, y + 1.45 + dy, w, h, 0.012, { solid: false });
      trophy(-1.4, 1.0); ball(-0.75); ball(0.75); trophy(1.4, 1.0);
    } else {
      for (let t = 0; t < 5; t++) trophy(-1.6 + t * 0.8, 0.85 + ((t * 7) % 3) * 0.25);
      ball(-1.2); ball(1.2);
    }
  }

  function lobbyDressing(c, li) {
    const inW = RIN + 0.1;
    // memorabilia case left of the mural, under the bridge
    displayCase(fr(c - 12.6, inW + 0.02, -1), 0, [HEAD.legacy, HEAD.poy, HEAD.wbbAA][li], [0, 1, 0][li]);
    for (const du of [-13.8, -11.4]) { const [x, z] = fr(c + du, 40.6, 1).pos(0, 0), [tx, tz] = fr(c + du, 39.5, 1).pos(0, 0); K.person(x, 0, z, facing(x, z, tx, tz), { pose: 'stand', phone: 0.2 }); }
    const Fr_ = fr(c + 12.6, inW, -1);
    if (li === 1) { // ticket office (east side, off Northwestern Ave.) and the pass list entrance beside it
      for (const u of [-2.12, 2.12]) { boxF(Fr_, 'black', u, 0.62, 1.65, 0.12, 3.3, 1.24); boxF(Fr_, 'gold', u, 1.245, 1.65, 0.05, 3.3, 0.012, { solid: false }); }
      boxF(Fr_, 'black', 0, 1.0, 0.52, 4.1, 1.04, 0.45);
      boxF(Fr_, 'stainless', 0, 1.06, 1.07, 4.1, 0.05, 0.6, { solid: false });
      boxF(Fr_, 'gold', 0, 1.24, 0.82, 4.1, 0.08, 0.02, { solid: false });
      boxF(Fr_, 'black', 0, 1.0, 2.95, 4.5, 0.75, 0.5, { solid: false });
      planeF(Fr_, 'signs', ticketCell, 0, 1.26, 2.95, 4.2, 0.62);
      for (let i = 0; i < 4; i++) boxF(Fr_, 'stainless', -1.95 + i * 1.3, 1.12, 1.85, 0.06, 1.5, 0.06, { solid: false });
      for (let i = 0; i < 3; i++) {
        const u = -1.3 + i * 1.3;
        boxF(Fr_, 'glass', u, 1.12, 1.95, 1.22, 1.2, 0.02, { solid: false });
        boxF(Fr_, 'dark', u - 0.34, 0.98, 1.24, 0.34, 0.26, 0.05, { solid: false });
        const [x, z] = Fr_.pos(u, 0.45); K.person(x, 0, z, Fr_.ry, { pose: 'stand', top: '#1c1c1c' });
      }
      planeF(Fr_, 'signs', passCell, 0, 0.04, 3.85, 3.0, 0.45);
      for (const u of [-1.3, 0, 1.3]) for (let k = 0; k < (u === 0 ? 3 : 2); k++) { const [x, z] = Fr_.pos(u + (R() - 0.5) * 0.2, 1.75 + k * 0.62); if (Math.hypot(x, z) < 42.0) K.person(x, 0, z, Fr_.ry + Math.PI + (R() - 0.5) * 0.3, { pose: 'stand', phone: 0.4 }); }
      for (const u of [-0.65, 0.65]) { stanchion(Fr_, u, 1.55, 0); stanchion(Fr_, u, 2.55, 0); belt(Fr_, u, 1.55, 2.55, 0); }
    } else { // program sellers and exhibit panels
      planeF(Fr_, 'panelArt', PANEL[li === 0 ? 0 : 2], -1.55, 0.04, 2.45, 1.4, 2.1);
      planeF(Fr_, 'panelArt', PANEL[li === 0 ? 1 : 7], 1.55, 0.04, 2.45, 1.4, 2.1);
      planeF(Fr_, 'signs', progCell, 0, 0.04, 2.9, 1.5, 0.3);
      boxF(Fr_, 'black', 0, 1.2, 0.46, 1.9, 0.92, 0.6);
      boxF(Fr_, 'gold', 0, 1.51, 0.62, 1.9, 0.14, 0.01, { solid: false });
      for (let i = 0; i < 5; i++) for (let k = 0; k < 2 + ((i * 3) % 4); k++) boxF(Fr_, k % 2 ? 'gold' : 'white', -0.72 + i * 0.36, 1.2, 0.935 + k * 0.022, 0.24, 0.02, 0.32, { solid: false });
      { const [x, z] = Fr_.pos(0, 0.55); K.person(x, 0, z, Fr_.ry, { pose: 'stand', top: '#c28e0e' }); }
      for (const [u, w] of [[-0.45, 2.0], [0.55, 2.15]]) { const [x, z] = Fr_.pos(u, w); K.person(x, 0, z, Fr_.ry + Math.PI + (R() - 0.5) * 0.4, { pose: 'stand' }); }
    }
    for (const sd of [-1, 1]) { // the short side walls
      const th = (c + sd * LOB_HALF) * D2R, nx = sd * Math.sin(th), nz = -sd * Math.cos(th);
      const x = 40.7 * Math.cos(th) + nx * 0.17, z = 40.7 * Math.sin(th) + nz * 0.17, ry = Math.atan2(nx, nz);
      cellPlane('panelArt', PANEL[(li * 2 + (sd > 0 ? 1 : 0) + 3) % 8], 1.6, 2.4, x, 2.35, z, ry);
    }
    // banners on the brick above both grand stairs
    for (const sd of [-1, 1]) [7.6, 11.7, 15.8].forEach((a, k) => {
      const yb = (a - 5.625) / 13.125 * CY + 3.15, F = fr(c + sd * a, RWI - 0.02, 1);
      planeF(F, 'panelArt', PANEL[(k * 3 + li + (sd > 0 ? 4 : 0)) % 8], 0, 0.02, yb, 1.15, 1.72);
      boxF(F, 'stainless', 0, 0.04, yb + 0.9, 1.3, 0.04, 0.04, { solid: false });
    });
    // tall banners hanging in the open volume above the bridge
    for (const [a, n] of [[-13.5, 4], [-9.5, 0], [9.5, 1], [13.5, 5]]) {
      const F = fr(c + a, 43.2, 1);
      planeF(F, 'panelArt', PANEL[(n + li * 2) % 8], 0, 0, CY + 2.45, 1.2, 1.8);
      boxF(F, 'stainless', 0, 0, CY + 3.37, 1.3, 0.035, 0.035, { solid: false });
      for (const u of [-0.55, 0.55]) boxF(F, 'rail', u, 0, CY + 3.69, 0.012, 0.62, 0.012, { solid: false });
    }
    // LED ribbon on the bridge fascia
    const j0 = Math.round((c - LOB_HALF) / (DS / D2R)), j1 = Math.round((c + LOB_HALF) / (DS / D2R));
    for (let j = j0; j < j1; j++) {
      const th = (j + 0.5) * DS, u0 = ((j1 - 1 - j) % 6) / 6;
      cellPlane('ledBoard', [u0, 0, u0 + 1 / 6, 1], 2 * 41.62 * Math.sin(DS / 2) + 0.004, 0.27, 41.63 * Math.cos(th), CY - 0.16, 41.63 * Math.sin(th), Math.atan2(Math.cos(th), Math.sin(th)));
    }
    // downlights under the bridge
    for (let a = -16; a <= 16; a += 4) for (const rr of [39.9, 41.0]) { const t = (c + a) * D2R; K.cyl('led', rr * Math.cos(t), CY - 0.315, rr * Math.sin(t), 0.11, 0.11, 0.015, { solid: false, seg: 8 }); }
    // terrazzo inlay: black and gold bands, lines to the doors
    for (let j = j0; j < j1; j++) {
      const jj = ((j % NS) + NS) % NS;
      const band = (m, a, b) => quad(m, P(a, jj, 0.008), P(a, jj + 1, 0.008), P(b, jj + 1, 0.008), P(b, jj, 0.008), UP);
      band('gold', 39.85, 39.95); band('black', 42.0, 42.18); band('gold', 42.18, 42.26);
    }
    for (let j = j0; j < j1; j++) { // dado on the back wall: dark base course and a gold line
      const th = (j + 0.5) * DS, len = 2 * inW * Math.sin(DS / 2) + 0.02;
      for (const [m, y, h] of [['black', 0.13, 0.26], ['black', 1.0, 0.14], ['gold', 1.09, 0.035]]) K.box(m, (inW + 0.02) * Math.cos(th), y, (inW + 0.02) * Math.sin(th), len, h, 0.02, { ry: Math.atan2(Math.cos(th), Math.sin(th)), solid: false });
    }
    for (const a of [-5.4, 5.4]) { const F = fr(c + a, 44.4, 1); boxF(F, 'black', 0, 0, 0.006, 0.16, 0.008, 3.8, { solid: false }); }
  }

  // ================================================================================================ drum, ribbon, dome
  // slit-window groups (14) matching the exterior pilaster bays
  for (let i = 0; i < 28; i += 2) {
    const tm = (i / 28) * 360 + 180 / 28, F = fr(tm, RWI - 0.16, 1);
    for (let k = -2; k <= 2; k++) planeF(F, 'slit', [0, 0, 1, 1], k * 0.85, 0, 14.55, 0.42, 2.5);
  }
  {
    const g = new T.CylinderGeometry(RWI - 0.2, RWI - 0.2, 0.85, 128, 1, true); g.translate(0, 13.95 + 0.425 + 2.0, 0);
    K.add('ribbon', g);
    const g2 = new T.CylinderGeometry(RWI - 0.18, RWI - 0.18, 0.12, 128, 1, true); g2.translate(0, 16.9, 0); K.add('black', g2);
  }
  const SR = (RWI * RWI + DOME_RISE * DOME_RISE) / (2 * DOME_RISE), yDome = (r) => DOME_Y + Math.sqrt(Math.max(0, SR * SR - r * r)) - (SR - DOME_RISE);
  {
    const pts = []; for (let i = 0; i <= 20; i++) { const r = RWI * (1 - i / 20); pts.push(new T.Vector2(Math.max(r, 0.001), yDome(r))); }
    K.add('dome', new T.LatheGeometry(pts, 96), null, { tile: 6 });
  }
  // radial ribs, ring girders, catwalk, sports lights, compression ring
  for (let i = 0; i < 24; i++) {
    const th = (i / 24) * TAU;
    for (let s = 0; s < 8; s++) {
      const r0 = 4.5 + (RWI - 4.6) * s / 8, r1 = 4.5 + (RWI - 4.6) * (s + 1) / 8, y0 = yDome(r0) - 0.35, y1 = yDome(r1) - 0.35, rm = (r0 + r1) / 2;
      const len = Math.hypot(r1 - r0, y1 - y0);
      K.box('rib', rm * Math.cos(th), (y0 + y1) / 2, rm * Math.sin(th), len + 0.05, 0.6, 0.3, { ry: -th, rz: Math.atan2(y1 - y0, r1 - r0), solid: false });
    }
  }
  for (const rr of [12, 24, 36]) {
    for (let i = 0; i < 48; i++) {
      const th = ((i + 0.5) / 48) * TAU, len = 2 * rr * Math.sin(Math.PI / 48) + 0.05;
      K.box('rib', rr * Math.cos(th), yDome(rr) - 0.45, rr * Math.sin(th), len, 0.4, 0.25, { ry: Math.atan2(-Math.cos(th), -Math.sin(th)), solid: false });
    }
  }
  K.cyl('rib', 0, yDome(0) - 0.6, 0, 4.6, 4.6, 1.1, { solid: false, seg: 32 });
  K.cyl('black', 0, yDome(0) - 1.2, 0, 4.0, 4.0, 0.2, { solid: false, seg: 32 });
  for (const [rr, n, yy] of [[15, 32, 21.6], [27, 40, 20.4]]) {
    for (let i = 0; i < n; i++) { // catwalk + light fixtures
      const th = ((i + 0.5) / n) * TAU, len = 2 * rr * Math.sin(Math.PI / n) + 0.05, ry = Math.atan2(-Math.cos(th), -Math.sin(th));
      K.box('black', rr * Math.cos(th), yy, rr * Math.sin(th), len, 0.12, 0.9, { ry, solid: false });
      K.box('rail', (rr + 0.45) * Math.cos(th), yy + 0.5, (rr + 0.45) * Math.sin(th), len, 0.04, 0.04, { ry, solid: false });
      const lx = (rr - 0.6) * Math.cos(th), lz = (rr - 0.6) * Math.sin(th);
      K.box('black', lx, yy - 0.25, lz, 0.75, 0.32, 0.55, { ry, solid: false });
      K.box('sportLight', lx, yy - 0.42, lz, 0.62, 0.03, 0.44, { ry, solid: false });
    }
  }
  // banners hanging from the dome, facing the court
  BANNERS.forEach((b, i) => {
    const deg = (i / BANNERS.length) * 360 + 7, rr = 40.2, F = fr(deg, rr, 1), top = yDome(rr) - 0.6;
    planeF(F, 'banners', bannerCells[i], 0, 0, top - 1.85, 1.75, 3.7);
    boxF(F, 'rail', 0, 0, top + 0.04, 1.9, 0.05, 0.05, { solid: false });
    boxF(F, 'rail', 0, 0, (top + yDome(rr)) / 2, 0.02, yDome(rr) - top, 0.02, { solid: false });
  });

  // ================================================================================================ videoboard
  {
    const yc = 12.6, hx = 2.7, hz = 4.1, hh = 2.4;
    K.box('black', 0, yc, 0, hx * 2, hh * 2, hz * 2, { solid: false });
    for (const sx of [-1, 1]) cellPlane('vb', [0, 0, 1, 1], hz * 2 - 0.3, hh * 2 - 0.3, sx * (hx + 0.01), yc, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
    for (const sz of [-1, 1]) cellPlane('vb', [0.12, 0, 0.88, 1], hx * 2 - 0.3, hh * 2 - 0.3, 0, yc, sz * (hz + 0.01), sz > 0 ? 0 : Math.PI);
    // top + bottom LED rings
    for (const [yy, s, h] of [[yc + hh + 0.4, 1.0, 0.7], [yc - hh - 0.45, 0.88, 0.8]]) {
      K.box('black', 0, yy, 0, hx * 2 * s + 0.1, h + 0.1, hz * 2 * s + 0.1, { solid: false });
      for (const sx of [-1, 1]) cellPlane('ledBoard', [0, 0, 0.5, 1], hz * 2 * s, h, sx * (hx * s + 0.06), yy, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
      for (const sz of [-1, 1]) cellPlane('ledBoard', [0.5, 0, 0.82, 1], hx * 2 * s, h, 0, yy, sz * (hz * s + 0.06), sz > 0 ? 0 : Math.PI);
    }
    cellPlane('signs', logoUV, 3.6, 3.6, 0, yc - hh - 0.86, 0, 0, Math.PI / 2);
    for (const [cx, cz] of [[-2, -3], [2, -3], [-2, 3], [2, 3]]) K.box('rail', cx * 0.7, (yc + hh + 0.8 + yDome(0) - 1.2) / 2, cz * 0.7, 0.04, yDome(0) - 1.2 - (yc + hh + 0.8), 0.04, { solid: false });
  }

  // ================================================================================================ court furniture
  const BL = 14.325;
  for (const s of [-1, 1]) {
    // portable stanchion: padded base, padded pole, boom, glass board, rim, net
    K.box('padBlack', 0, 0.5, s * 16.9, 1.6, 1.0, 2.6);
    K.box('pad', 0, 0.5, s * (16.9 - 1.31), 1.62, 1.0, 0.02, { solid: false });
    K.box('padBlack', 0, 2.25, s * 15.95, 0.46, 2.5, 0.46);
    K.box('pad', 0, 2.25, s * (15.95 - 0.24), 0.47, 2.5, 0.02, { solid: false });
    K.box('rail', 0, 3.72, s * 14.6, 0.22, 0.26, 2.75, { solid: false });
    K.add('rail', new T.BoxGeometry(0.12, 0.12, 2.0), mtx(0, 3.15, s * 15.0, 0, s * 0.55));
    K.box('backboard', 0, 3.435, s * 13.105, 1.83, 1.07, 0.03, { solid: false });
    for (const [w, h, x, y] of [[1.83, 0.05, 0, 3.97], [1.83, 0.05, 0, 2.9], [0.05, 1.07, 0.915, 3.435], [0.05, 1.07, -0.915, 3.435]]) K.box('black', x, y, s * 13.105, w, h, 0.05, { solid: false });
    for (const [w, h, x, y] of [[0.61, 0.04, 0, 3.53], [0.61, 0.04, 0, 3.10], [0.04, 0.457, 0.305, 3.32], [0.04, 0.457, -0.305, 3.32]]) K.box('white', x, y, s * (13.105 - 0.02), w, h, 0.01, { solid: false });
    K.box('pad', 0, 2.87, s * 13.105, 1.95, 0.09, 0.1, { solid: false });
    K.box('black', 0, 4.27, s * 13.13, 0.82, 0.56, 0.2, { solid: false });
    cellPlane('shotclock', [0, 0, 1, 1], 0.76, 0.48, 0, 4.27, s * (13.13 - 0.105), s > 0 ? Math.PI : 0);
    cellPlane('shotclock', [0, 0, 1, 1], 0.76, 0.48, 0, 4.27, s * (13.13 + 0.105), s > 0 ? 0 : Math.PI);
    const tor = new T.TorusGeometry(0.2286, 0.012, 6, 28); tor.rotateX(Math.PI / 2); K.add('rim', tor, mtx(0, 3.05, s * 12.725));
    K.box('rim', 0, 3.02, s * 12.98, 0.14, 0.06, 0.16, { solid: false });
    const net = new T.CylinderGeometry(0.225, 0.15, 0.45, 14, 1, true); K.add('net', net, mtx(0, 3.05 - 0.225, s * 12.725));
    // baseline LED boards and photographers
    for (const sx of [-1, 1]) {
      const cx = sx * 6.9;
      K.box('black', cx, 0.45, s * 17.75, 9.2, 0.9, 0.35);
      cellPlane('ledBoard', [0, 0, 1, 1], 9.0, 0.78, cx, 0.46, s * (17.75 - 0.18), s > 0 ? Math.PI : 0);
      for (let p = 0; p < 3; p++) { const x = sx * (2.6 + p * 1.5); K.person(x, 0, s * (BL + 0.75), s > 0 ? Math.PI : 0, { pose: 'lawn', top: '#1c1c1c' }); K.box('black', x + 0.15, 0.35, s * (BL + 0.45), 0.12, 0.14, 0.32, { solid: false }); }
    }
  }
  // scorer's table (east sideline) with LED front, monitors and officials
  K.box('table', 9.3, 0.38, 0, 0.8, 0.76, 9.4);
  cellPlane('ledBoard', [0, 0, 1, 1], 9.3, 0.62, 8.885, 0.4, 0, -Math.PI / 2);
  for (let i = -3; i <= 3; i++) { K.box('dark', 9.45, 0.9, i * 1.2, 0.05, 0.26, 0.42, { solid: false, ry: 0.15 }); }
  for (let i = -2; i <= 2; i++) { K.box('chair', 10.15, 0.46, i * 1.6, 0.48, 0.07, 0.48, { solid: false }); K.person(10.12, 0.48, i * 1.6, -Math.PI / 2, { pose: 'sit', top: i === 0 ? '#2b2b2d' : '#1c1c1c' }); }
  // team benches: Purdue (north half), Indiana (south half)
  for (const [sz, topA, topB] of [[-1, '#1c1c1c', '#c28e0e'], [1, '#a3121d', '#e9e6df']]) {
    for (let i = 0; i < 14; i++) {
      const z = sz * (5.6 + i * 0.55);
      K.box('chair', 10.5, 0.45, z, 0.48, 0.08, 0.46, { solid: false });
      K.box('chair', 10.73, 0.75, z, 0.07, 0.55, 0.46, { solid: false });
    }
    K.solid(10.6, sz * 9.2, 0.6, 7.9, { y0: 0, y1: 1.0 });
    for (let i = 0; i < 6; i++) { const z = sz * (6 + i * 1.2); K.box('chair', 11.7, 0.45, z, 0.48, 0.08, 0.46, { solid: false }); void topA; void topB; }
    K.box('stainless', 11.0, 0.45, sz * 13.6, 0.5, 0.9, 0.5); // water cooler
    K.cyl(sz < 0 ? 'gold' : 'rim', 11.0, 1.05, sz * 13.6, 0.18, 0.18, 0.3, { solid: false });
  }
  // (players, benches, coaches, officials, cheerleaders, the Golden Girl and Purdue Pete are animated by mackey_game.js)
  // west "pit": two rows of courtside chairs with fans
  for (const x of [-10.0, -11.15]) {
    for (let z = -12.1; z <= 12.1; z += 0.56) {
      K.box('chair', x, 0.45, z, 0.46, 0.07, 0.46, { solid: false });
      K.box('chair', x - 0.23, 0.72, z, 0.06, 0.5, 0.46, { solid: false });
      if (R() < 0.95) fans.push(x + 0.3, 0.03, z, Math.PI / 2, 0);
    }
    K.solid(x, 0, 0.6, 24.8, { y0: 0, y1: 0.9 });
  }
  // band instruments (sousaphone bells, drums) in the SW-corner band section
  for (let i = 0; i < 7; i++) {
    const k = 7 + (i % 5), th = (130 + i * 2.6) * D2R, j = Math.floor(th / DS), rr = rL(k + 1, j) - 0.55;
    K.cyl('goldShiny', rr * Math.cos(th), yL(k) + 1.55, rr * Math.sin(th), 0.32, 0.12, 0.3, { solid: false, open: true, seg: 14 });
  }
  for (let i = 0; i < 3; i++) { const th = (137 + i * 3) * D2R, j = Math.floor(th / DS), rr = rL(13, j) - 0.4; K.cyl('white', rr * Math.cos(th), yL(12) + 0.75, rr * Math.sin(th), 0.3, 0.3, 0.35, { solid: false, rx: 1.2, ry: th }); }

  // ================================================================================================ concourse life
  const ring = (rr, a0, a1, step = 4) => { const p = []; for (let a = a0; a <= a1 + 1e-6; a += step) p.push([rr * Math.cos(a * D2R), rr * Math.sin(a * D2R)]); return p; };
  for (let i = 0; i < 32; i++) {
    const cw = i % 2 === 0, rr = cw ? 40.25 : 41.05, p = ring(rr, 0, 356, 4);
    K.walker(cw ? p : p.slice().reverse(), { y: CY, offset: i * 23.7 + R() * 10, speed: 1.0 + R() * 0.45 });
  }
  for (let i = 0; i < 16; i++) { // through the portals to the cross aisle and a few rows in
    const a = angOf(i * 12 + 1.5) + (R() - 0.5) * 2, t = a * D2R;
    const r0 = inLobby(a) || inLobby(a + 2) || inLobby(a - 2) ? 41.2 : 42.0; // stay on the bridge: the lobbies are open beyond its rail
    const p = [[r0 * Math.cos(t), r0 * Math.sin(t)], [31.0 * Math.cos(t), 31.0 * Math.sin(t)], [31.0 * Math.cos(t + 0.06), 31.0 * Math.sin(t + 0.06)]];
    K.walker(p, { y: CY, pingpong: true, speed: 0.9 + R() * 0.4 });
  }
  for (let i = 0; i < 10; i++) { const a0 = R() * 340; K.walker(ring(31.0, a0, a0 + 12 + R() * 15, 3), { y: CY, pingpong: true, speed: 0.9 + R() * 0.4 }); }
  // chatting groups in the open concourse between stands
  const busy = OUTER.map(([d]) => ((d % 360) + 360) % 360);
  for (let g = 0; g < 20; g++) {
    let deg = R() * 360, tries = 0;
    while ((inLobby(deg) || busy.some((d) => Math.abs(((deg - d + 540) % 360) - 180) < 5.5)) && tries++ < 40) deg = R() * 360;
    if (tries >= 40) continue;
    const rr = 42.5 + R() * 1.2, cx = rr * Math.cos(deg * D2R), cz = rr * Math.sin(deg * D2R);
    const n = 2 + Math.floor(R() * 3);
    for (let p = 0; p < n; p++) { const a = (p / n) * TAU + R() * 0.4, x = cx + Math.cos(a) * 0.55, z = cz + Math.sin(a) * 0.55; K.person(x, CY, z, facing(x, z, cx, cz), { pose: 'stand', phone: 0.2 }); }
    void busy;
  }

  // ================================================================================================ geometry flush, crowd, game
  flushQuads();
  const crowd = buildFans(ctx, fans, 2024, { atlas: propTex });
  K.extra.push(crowd.mesh, crowd.meshNear, ...crowd.props);
  K.onUpdate(() => { const c = ctx.camera.position, [cx, cz] = K.toLocal(c.x, c.z); crowd.sort(cx, c.y - K.oy, cz, false); });
  let live = null;
  const game = createGame(K, { onEvent: (type, d) => live && live.onEvent(type, d) });
  live = createLive(ctx, K, { game, crowd, vbTex, ledTex, ribbonTex, shotTex });
  K.onUpdate((dt) => live.update(dt));
  K.live = live;
  K.stats = { fans: crowd.count, fanTris: crowd.tris };

  // The exterior model caps the low concourse ring with a flat roof whose triangulation spans the arena at y ~9;
  // seen from the upper bowl it would hide the court. Hide it while we are inside, restore it once outside
  // (restored from the exterior brick mesh's onBeforeRender, which runs whenever the arena is in view).
  let ext = null;
  ctx.scene?.traverse((o) => { if (!ext && o.name === 'Mackey Arena' && o.children.length && !o.name.startsWith('interior')) ext = o; });
  if (ext) {
    const roofs = [], anchors = [];
    ext.traverse((o) => { if (o.isMesh && /^roofFlat/.test(o.name)) roofs.push(o); if (o.isMesh && /^brick/.test(o.name)) anchors.push(o); });
    const inside = () => (ctx.interiors || window.__interiors)?.current === 'mackey';
    K.onUpdate(() => { for (const m of roofs) m.visible = false; });
    for (const a of anchors) {
      const prev = a.onBeforeRender;
      a.onBeforeRender = function (...args) { if (!inside()) for (const m of roofs) m.visible = true; return prev.apply(this, args); };
    }
  }
}
