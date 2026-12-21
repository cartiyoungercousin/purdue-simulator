// "Out the window": the dorm window with the sun and moon crossing the campus skyline, then weather, season and clock.
import { h, wlNow, fmtHour } from './dom.js';
import { goldenHour } from '../core/env.js';
import { radioCards, segmented, slider, toggle, section, field, WEATHER_CHOICES, SEASON_CHOICES, SPEED_CHOICES } from './panels.js';

const PRESETS = [['First class', 7.5], ['Lunch', 12.5], ['Golden hour', 'golden'], ['Dusk', 17.4], ['Late night', 22]];

// campus from a fourth-floor window: power plant, Mackey, Hovde, the Bell Tower, Elliott, the stadium. Three depths of
// silhouette (far, buildings, roofs) plus trees; the colours follow the time of day in css/ui.css.
const box = (x, y, w, h2) => `M${x} ${y}h${w}v${h2}h-${w}z`;
const windows = (x, y, nx, ny, dx, dy, w = 2.4, hh = 3.6) => { let s = ''; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if ((i * 7 + j * 5 + x) % 4 > 0) s += box(x + i * dx, y + j * dy, w, hh); return s; };
const trees = [-132, -112, -97, -58, -44, 20, 34, 52, 110, 122, 182, 196, 292, 306, 322, 398, 416, 436, 452].map((x, i) => { const r = 7 + (i * 5) % 5; return `<circle cx="${x}" cy="${143 - (i % 3)}" r="${r}"/><circle cx="${x + r * 0.8}" cy="146" r="${r * 0.8}"/>`; }).join('');
const SKYLINE = `<path class="f" d="M-140 152V122l30-4 40 3 50-5 60 4 70-6 60 5 70-4 60 3 80-6 80 5V152Z"/>
  <path class="b" d="${box(-134, 112, 44, 40)}${box(-124, 72, 7, 42)}${box(-80, 122, 66, 30)}${box(6, 114, 92, 38)}${box(143, 72, 15, 80)}${box(206, 106, 84, 46)}${box(222, 98, 52, 10)}${box(330, 126, 90, 26)}${box(338, 96, 4, 32)}${box(408, 96, 4, 32)}${box(432, 116, 40, 36)}"/>
  <path class="s" d="M-80 122Q-47 98 -14 122Z M2 114 14 104H90L102 114Z M34 114 52 101 70 114Z M140 72 150.500 58 161 72Z M202 106 214 98H282L294 106Z M330 126 336 114H414L420 126Z M428 116 452 104 476 116Z ${box(149.7, 48, 1.6, 12)}${box(-126, 70, 11, 3)}${box(333, 90, 14, 7)}${box(403, 90, 14, 7)}"/>
  <path class="c" d="${box(38, 116, 2.600, 22)}${box(45, 116, 2.600, 22)}${box(52, 116, 2.600, 22)}${box(59, 116, 2.600, 22)}${box(64.5, 116, 2.600, 22)}${box(142, 88, 17, 2)}${box(142, 72, 17, 2)}${box(230, 110, 36, 2)}${box(-80, 121, 66, 2)}"/>
  <circle class="c" cx="150.500" cy="82" r="3.4"/><g class="t">${trees}</g>`;
const LIT = `<path d="${windows(-130, 118, 6, 3, 7, 8)}${windows(-74, 128, 9, 1, 7, 8)}${windows(11, 118, 4, 3, 6, 8)}${windows(74, 118, 4, 3, 6, 8)}${windows(212, 118, 11, 3, 7, 9)}${windows(437, 121, 5, 3, 7, 8)}"/><circle cx="150.500" cy="82" r="3.4"/><rect x="334" y="91" width="12" height="5"/><rect x="404" y="91" width="12" height="5"/>`;

function phaseOf(hr) {
  const t = ((hr % 24) + 24) % 24;
  if (t < 5) return ['night', 'You should be asleep'];
  if (t < 7.6) return ['dawn', 'Sun’s coming up'];
  if (t < 16) return ['day', t > 11.5 && t < 13.5 ? 'Lunch, probably' : t < 11.5 ? 'Morning classes' : 'Afternoon'];
  if (t < 17.2) return ['golden', 'Golden hour'];
  if (t < 18.7) return ['dusk', 'Streetlights are on'];
  return ['night', 'Night on campus'];
}

function arcSVG() {
  let ticks = '';
  for (const hr of [6, 9, 12, 15, 18]) {
    const a = Math.PI * (1 - (hr - 6) / 12);
    const x1 = 160 + 112 * Math.cos(a), y1 = 124 - 112 * Math.sin(a);
    const x2 = 160 + 120 * Math.cos(a), y2 = 124 - 120 * Math.sin(a);
    const tx = 160 + 134 * Math.cos(a), ty = 124 - 134 * Math.sin(a) + 3;
    ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/><text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" data-d="${String(hr).padStart(2, '0')}" data-n="${String((hr + 12) % 24).padStart(2, '0')}">${String(hr).padStart(2, '0')}</text>`;
  }
  return `<svg class="pu-arc" viewBox="-140 -9 600 161" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <radialGradient id="pu-sun-glow"><stop offset="0" stop-color="#ffd75a" stop-opacity=".9"/><stop offset=".45" stop-color="#daaa00" stop-opacity=".35"/><stop offset="1" stop-color="#daaa00" stop-opacity="0"/></radialGradient>
      <mask id="pu-moon-cut"><rect x="-20" y="-20" width="40" height="40" fill="#fff"/><circle cx="5" cy="-3" r="8" fill="#000"/></mask>
    </defs>
    <g class="pu-arc-stars">${Array.from({ length: 34 }, (_, i) => `<circle cx="${(17 + i * 153) % 590 - 135}" cy="${(i * 37) % 92 + 4}" r="${i % 3 ? 0.8 : 1.3}"/>`).join('')}</g>
    <path class="pu-arc-track" d="M40 124 A120 120 0 0 1 280 124"/>
    <path class="pu-arc-done" d="M40 124 A120 120 0 0 1 280 124" pathLength="1"/>
    <g class="pu-arc-ticks">${ticks}</g>
    <g class="pu-arc-body">
      <g class="pu-sun"><circle r="26" fill="url(#pu-sun-glow)"/><circle r="9.5"/></g>
      <g class="pu-moon"><circle r="9" mask="url(#pu-moon-cut)"/></g>
    </g>
    <g class="pu-skyline">${SKYLINE}<g class="pu-lit">${LIT}</g></g>
  </svg>`;
}

/**
 * @returns {{ el: HTMLElement, sync(): void, setHour(h: number): void }}
 */
export function buildConditions(settings) {
  const g = (k) => settings.get(k);
  const widgets = [];

  // ---- sky arc
  const sky = h('div', { class: 'pu-sky', html: arcSVG() });
  const svg = sky.querySelector('svg');
  const body = svg.querySelector('.pu-arc-body'), done = svg.querySelector('.pu-arc-done');
  const tickTexts = [...svg.querySelectorAll('.pu-arc-ticks text')];
  let wasDay = null;
  const timeT = h('b', { class: 'pu-sky-time', text: '--:--' });
  const phaseT = h('span', { class: 'pu-sky-phase', text: '' });
  const modeT = h('span', { class: 'pu-sky-mode', text: '' });
  sky.append(h('div', { class: 'pu-sky-read' }, timeT, h('div', null, phaseT, modeT)));

  // ---- weather
  const wx = radioCards('pu-cq-weather', WEATHER_CHOICES,
    () => g('weather'), (v) => settings.set('weather', v), 'pu-cards pu-cards-7 pu-cards-sm');
  widgets.push(wx);

  // ---- time
  const live = toggle('Real time', 'Same clock as West Lafayette', () => g('timeMode') === 'live', (v) => { if (!v && g('timeMode') === 'golden') settings.set('fixedHour', goldenHour()); settings.set('timeMode', v ? 'live' : 'fixed'); });
  widgets.push(live);
  const hour = slider('Or set it yourself', {
    min: 0, max: 24, step: 0.05, get: () => g('fixedHour') ?? 14, fmt: (v) => fmtHour(Math.min(v, 23.99)),
    set: (v) => { if (g('timeMode') !== 'fixed') settings.set('timeMode', 'fixed'); settings.set('fixedHour', Math.min(23.99, v)); },
  });
  widgets.push(hour);
  const presetBtns = PRESETS.map(([label, hr]) => h('button', {
    class: 'pu-chip', type: 'button', dataset: { h: hr },
    onclick: () => { if (hr === 'golden') settings.set('timeMode', 'golden'); else { settings.set('timeMode', 'fixed'); settings.set('fixedHour', hr); } },
  }, h('span', { text: label }), h('small', { text: fmtHour(hr === 'golden' ? goldenHour() : hr) })));
  const presets = h('div', { class: 'pu-chips' }, presetBtns);
  const speed = segmented('pu-cq-speed', SPEED_CHOICES,
    () => g('timeSpeed') ?? 1, (v) => settings.set('timeSpeed', Number(v)));
  widgets.push(speed);
  const season = radioCards('pu-cq-season', SEASON_CHOICES, () => g('season') ?? 'live', (v) => settings.set('season', v), 'pu-cards pu-cards-5 pu-cards-sm');
  widgets.push(season);

  const el = h('div', { class: 'pu-cond' },
    sky,
    h('div', { class: 'pu-cond-grid' },
      section('Weather + seasons', wx.el, field('Time of year', season.el)),
      section('Clock', live.el, hour.el, field('Or jump to', presets), field('How fast time goes', speed.el))));

  let lastH = NaN;
  function setHour(hr) {
    if (!Number.isFinite(hr)) { const t = wlNow(); hr = t.h + t.m / 60 + t.s / 3600; }
    if (Math.abs(hr - lastH) < 0.004) return;
    lastH = hr;
    const t = ((hr % 24) + 24) % 24;
    const isDay = t >= 6 && t < 18;
    const k = isDay ? (t - 6) / 12 : (((t - 18) + 24) % 24) / 12;
    const a = Math.PI * (1 - k);
    const x = 160 + 120 * Math.cos(a), y = 124 - 120 * Math.sin(a);
    body.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
    done.style.strokeDashoffset = (1 - k).toFixed(4);
    const [ph, label] = phaseOf(t);
    if (sky.dataset.phase !== ph) sky.dataset.phase = ph;
    sky.classList.toggle('is-night', !isDay);
    if (isDay !== wasDay) { wasDay = isDay; for (const t2 of tickTexts) t2.textContent = isDay ? t2.dataset.d : t2.dataset.n; }
    timeT.textContent = fmtHour(t);
    phaseT.textContent = label;
    for (const b of presetBtns) b.classList.toggle('is-on', b.dataset.h === 'golden' ? g('timeMode') === 'golden' : g('timeMode') === 'fixed' && Math.abs(+b.dataset.h - (g('fixedHour') ?? -9)) < 0.01);
  }

  function sync() {
    for (const w of widgets) w.sync();
    const sp = g('timeSpeed') ?? 1;
    modeT.textContent = `${g('timeMode') === 'live' ? 'real time' : 'clock stopped'}${sp > 1 ? `, running ${sp}× fast` : ''}`;
    lastH = NaN;
    if (g('timeMode') === 'fixed' && sp <= 1) setHour(g('fixedHour'));
    else if (g('timeMode') === 'golden' && sp <= 1) setHour(goldenHour());
  }
  sync();
  setHour(NaN);
  return { el, sync, setHour };
}
