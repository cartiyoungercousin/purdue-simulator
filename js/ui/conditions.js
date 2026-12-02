// Quick conditions overlay body: animated sun/moon arc, weather, time of day, time-lapse.
import { h, wlNow } from './dom.js';
import { weatherIcon } from './icons.js';
import { goldenHour } from '../core/env.js';
import { radioCards, segmented, slider, toggle, section, field } from './panels.js';

const PRESETS = [['Sunrise', 7.2], ['Noon', 12.5], ['Golden hour', 'golden'], ['Dusk', 17.4], ['Night', 22]];
const WEATHER = ['live', 'clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'];

const hhmm = (hr) => {
  const t = ((hr % 24) + 24) % 24;
  let H = Math.floor(t), M = Math.round((t - H) * 60);
  if (M === 60) { H = (H + 1) % 24; M = 0; }
  return `${String(H).padStart(2, '0')}:${String(M).padStart(2, '0')}`;
};
function phaseOf(hr) {
  const t = ((hr % 24) + 24) % 24;
  if (t < 5) return ['night', 'NIGHT'];
  if (t < 7.6) return ['dawn', 'SUNRISE'];
  if (t < 16) return ['day', t > 11.5 && t < 13.5 ? 'HIGH NOON' : 'DAYLIGHT'];
  if (t < 17.2) return ['golden', 'GOLDEN HOUR'];
  if (t < 18.7) return ['dusk', 'DUSK'];
  return ['night', 'NIGHT'];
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
  return `<svg class="pu-arc" viewBox="0 0 320 150" aria-hidden="true">
    <defs>
      <radialGradient id="pu-sun-glow"><stop offset="0" stop-color="#ffd75a" stop-opacity=".9"/><stop offset=".45" stop-color="#daaa00" stop-opacity=".35"/><stop offset="1" stop-color="#daaa00" stop-opacity="0"/></radialGradient>
      <mask id="pu-moon-cut"><rect x="-20" y="-20" width="40" height="40" fill="#fff"/><circle cx="5" cy="-3" r="8" fill="#000"/></mask>
    </defs>
    <g class="pu-arc-stars">${Array.from({ length: 18 }, (_, i) => `<circle cx="${(17 + i * 53) % 300 + 10}" cy="${(i * 37) % 90 + 10}" r="${i % 3 ? 0.8 : 1.3}"/>`).join('')}</g>
    <path class="pu-arc-track" d="M40 124 A120 120 0 0 1 280 124"/>
    <path class="pu-arc-done" d="M40 124 A120 120 0 0 1 280 124" pathLength="1"/>
    <g class="pu-arc-ticks">${ticks}</g>
    <g class="pu-arc-body">
      <g class="pu-sun"><circle r="26" fill="url(#pu-sun-glow)"/><circle r="9.5"/></g>
      <g class="pu-moon"><circle r="9" mask="url(#pu-moon-cut)"/></g>
    </g>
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
  const wx = radioCards('pu-cq-weather', WEATHER.map((v) => ({ value: v, label: v === 'live' ? 'Live' : v[0].toUpperCase() + v.slice(1), icon: weatherIcon(v) })),
    () => g('weather'), (v) => settings.set('weather', v), 'pu-cards pu-cards-7 pu-cards-sm');
  widgets.push(wx);

  // ---- time
  const live = toggle('Live clock', 'Follow West Lafayette time', () => g('timeMode') === 'live', (v) => { if (!v && g('timeMode') === 'golden') settings.set('fixedHour', goldenHour()); settings.set('timeMode', v ? 'live' : 'fixed'); });
  widgets.push(live);
  const hour = slider('Hour (24 h)', {
    min: 0, max: 24, step: 0.05, get: () => g('fixedHour') ?? 14, fmt: (v) => (v >= 24 ? '24:00' : hhmm(v)),
    set: (v) => { if (g('timeMode') !== 'fixed') settings.set('timeMode', 'fixed'); settings.set('fixedHour', Math.min(23.99, v)); },
  });
  widgets.push(hour);
  const presetBtns = PRESETS.map(([label, hr]) => h('button', {
    class: 'pu-chip', type: 'button', dataset: { h: hr },
    onclick: () => { if (hr === 'golden') settings.set('timeMode', 'golden'); else { settings.set('timeMode', 'fixed'); settings.set('fixedHour', hr); } },
  }, h('span', { text: label }), h('small', { text: hr === 'golden' ? hhmm(goldenHour()) : hhmm(hr) })));
  const presets = h('div', { class: 'pu-chips' }, presetBtns);
  const speed = segmented('pu-cq-speed', [{ value: '1', label: '1×' }, { value: '60', label: '60×' }, { value: '600', label: '600×' }],
    () => g('timeSpeed') ?? 1, (v) => settings.set('timeSpeed', Number(v)));
  widgets.push(speed);
  const season = segmented('pu-cq-season', [{ value: 'live', label: 'Live' }, { value: 'spring', label: 'Spring' }, { value: 'summer', label: 'Summer' }, { value: 'autumn', label: 'Autumn' }, { value: 'winter', label: 'Winter' }], () => g('season') ?? 'live', (v) => settings.set('season', v));
  widgets.push(season);

  const el = h('div', { class: 'pu-cond' },
    sky,
    h('div', { class: 'pu-cond-grid' },
      section('Weather', wx.el, field('Season', season.el)),
      section('Time of day', live.el, hour.el, field('Presets', presets), field('Time-lapse', speed.el))));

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
    timeT.textContent = hhmm(t);
    phaseT.textContent = label;
    for (const b of presetBtns) b.classList.toggle('is-on', b.dataset.h === 'golden' ? g('timeMode') === 'golden' : g('timeMode') === 'fixed' && Math.abs(+b.dataset.h - (g('fixedHour') ?? -9)) < 0.01);
  }

  function sync() {
    for (const w of widgets) w.sync();
    const sp = g('timeSpeed') ?? 1;
    modeT.textContent = `${g('timeMode') === 'fixed' ? 'FIXED' : g('timeMode') === 'golden' ? 'GOLDEN HOUR' : 'LIVE'}${sp > 1 ? ` · ${sp}×` : ''}`;
    lastH = NaN;
    if (g('timeMode') === 'fixed' && sp <= 1) setHour(g('fixedHour'));
    else if (g('timeMode') === 'golden' && sp <= 1) setHour(goldenHour());
  }
  sync();
  setHour(NaN);
  return { el, sync, setHour };
}
