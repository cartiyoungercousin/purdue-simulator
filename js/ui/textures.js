// Real-feeling materials for the interface: wool felt, notebook paper, cork, campus brick, limestone, brass.
// Each is a small tile painted once on a canvas at startup (~15 ms in total) and handed to the stylesheet as a
// custom property (--tx-felt, --tx-paper, ...), so nothing has to be downloaded and nothing is animated.

let seed = 1869;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function tile(w, h, paint) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); paint(g, w, h);
  return cv;
}
/** draws a stroke and its wrapped copies so the tile repeats without a seam */
function wrap(g, w, h, x, y, reach, draw) {
  for (const ox of x < reach ? [0, w] : x > w - reach ? [0, -w] : [0]) for (const oy of y < reach ? [0, h] : y > h - reach ? [0, -h] : [0]) { g.save(); g.translate(x + ox, y + oy); draw(); g.restore(); }
}

const PAINT = {
  // short crossing wool fibres, light and dark, over a transparent ground: works on any felt colour
  felt: [160, 160, (g, w, h) => {
    for (let i = 0; i < 3600; i++) {
      const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI, len = 1.5 + rnd() * 4, b = (rnd() - 0.5) * 3, light = rnd() < 0.5, al = 0.05 + rnd() * 0.12;
      wrap(g, w, h, x, y, 13, () => { g.rotate(a); g.strokeStyle = light ? `rgba(255,248,230,${al})` : `rgba(0,0,0,${al * 1.35})`; g.lineWidth = 0.5 + rnd() * 0.7; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len / 2, b, len, 0); g.stroke(); });
    }
  }],
  // paper tooth: faint specks and a few pulp fibres
  paper: [180, 180, (g, w, h) => {
    for (let i = 0; i < 1500; i++) { g.fillStyle = rnd() < 0.5 ? `rgba(110,85,50,${0.02 + rnd() * 0.045})` : `rgba(255,255,255,${0.1 + rnd() * 0.25})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.4, 1 + rnd()); }
    for (let i = 0; i < 26; i++) { const x = rnd() * w, y = rnd() * h, a = rnd() * 6.3; wrap(g, w, h, x, y, 12, () => { g.rotate(a); g.strokeStyle = 'rgba(120,90,55,.09)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(5, 3, 10, 0); g.stroke(); }); }
  }],
  cork: [220, 220, (g, w, h) => {
    g.fillStyle = '#c1925f'; g.fillRect(0, 0, w, h);
    const cols = ['#a97a48', '#d3a877', '#8d6238', '#c99a66', '#dcb98a', '#74502d'];
    for (let i = 0; i < 1500; i++) { const x = rnd() * w, y = rnd() * h, s = 1 + rnd() * rnd() * 5, a = rnd() * 3.1, c = cols[(rnd() * cols.length) | 0]; wrap(g, w, h, x, y, 7, () => { g.rotate(a); g.globalAlpha = 0.35 + rnd() * 0.4; g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, s, s * (0.4 + rnd() * 0.5), 0, 0, 6.3); g.fill(); }); }
    g.globalAlpha = 1;
  }],
  // Purdue brick in running bond with pale mortar
  brick: [128, 80, (g, w, h) => {
    g.fillStyle = '#cdbca4'; g.fillRect(0, 0, w, h);
    const bw = 32, bh = 10, cols = ['#a4503a', '#96442f', '#b05b43', '#8b3d2b', '#a85540', '#9c4b37'];
    for (let r = 0; r < h / bh; r++) for (let i = -1; i <= w / bw; i++) {
      const id = ((i + 4) % 4) * 7 + r * 3, x = i * bw + (r % 2 ? bw / 2 : 0), y = r * bh;
      g.fillStyle = cols[id % cols.length]; g.fillRect(x + 0.9, y + 0.9, bw - 1.8, bh - 1.8);
      g.fillStyle = 'rgba(255,225,200,.16)'; g.fillRect(x + 0.9, y + 0.9, bw - 1.8, 1.2); g.fillStyle = 'rgba(40,10,0,.2)'; g.fillRect(x + 0.9, y + bh - 2.1, bw - 1.8, 1.2);
    }
    for (let i = 0; i < 500; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(50,15,5,.16)' : 'rgba(255,220,190,.12)'; g.fillRect(rnd() * w, rnd() * h, 1.5, 1); }
  }],
  stone: [140, 140, (g, w, h) => {
    g.fillStyle = '#d8cdb6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { g.fillStyle = rnd() < 0.5 ? `rgba(120,102,72,${0.05 + rnd() * 0.12})` : `rgba(255,252,240,${0.1 + rnd() * 0.25})`; const s = 0.8 + rnd() * 2; g.fillRect(rnd() * w, rnd() * h, s, s * 0.8); }
  }],
};

export function installTextures(el = document.documentElement) {
  for (const [k, [w, h, paint]] of Object.entries(PAINT)) {
    try { el.style.setProperty(`--tx-${k}`, `url("${tile(w, h, paint).toDataURL('image/png')}")`); } catch { /* plain colour underneath is fine */ }
  }
}
