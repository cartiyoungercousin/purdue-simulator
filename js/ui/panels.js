// Settings + Controls panel bodies.
import { h, fmtHour, wlNow, fmtClock } from './dom.js';
import { weatherIcon, SEASON_ICONS, QUALITY_ICONS, ICONS, MODE_ICONS } from './icons.js';

// ------------------------------------------------------------------ form widgets
export function radioCards(name, options, get, set, cls = 'pu-cards') {
  const inputs = [];
  const el = h('div', { class: cls, role: 'radiogroup' });
  for (const o of options) {
    const inp = h('input', { type: 'radio', name, value: o.value, class: 'pu-vh', onchange: () => set(o.value) });
    inputs.push(inp);
    el.append(h('label', { class: 'pu-card' }, inp,
      o.icon ? h('span', { class: 'pu-card-ico', html: o.icon }) : null,
      h('span', { class: 'pu-card-name', text: o.label }),
      o.sub ? h('span', { class: 'pu-card-sub', text: o.sub }) : null,
      h('i', { class: 'pu-tick', 'aria-hidden': 'true' })));
  }
  return { el, sync() { const v = get(); for (const i of inputs) i.checked = i.value === String(v); } };
}

export function segmented(name, options, get, set) {
  return radioCards(name, options, get, set, 'pu-seg');
}

export function slider(label, { min, max, step, get, set, fmt }) {
  const val = h('span', { class: 'pu-field-val' });
  const inp = h('input', { type: 'range', class: 'pu-range', min, max, step, 'aria-label': label });
  const paint = () => {
    const p = ((+inp.value - min) / (max - min)) * 100;
    inp.style.setProperty('--p', p + '%');
    val.textContent = fmt(+inp.value);
  };
  inp.addEventListener('input', () => { paint(); set(+inp.value); });
  const el = h('div', { class: 'pu-field' }, h('div', { class: 'pu-field-head' }, h('span', { class: 'pu-field-label', text: label }), val), inp,
    h('div', { class: 'pu-range-scale', 'aria-hidden': 'true' }, h('span', { text: fmt(min) }), h('span', { text: fmt(max) })));
  return { el, inp, sync() { inp.value = get(); paint(); } };
}

export function toggle(label, sub, get, set) {
  const inp = h('input', { type: 'checkbox', role: 'switch', class: 'pu-vh', onchange: () => set(inp.checked) });
  const el = h('label', { class: 'pu-toggle' }, inp, h('span', { class: 'pu-toggle-text' }, label, sub ? h('small', { text: sub }) : null), h('span', { class: 'pu-switch', 'aria-hidden': 'true' }));
  return { el, sync() { inp.checked = !!get(); } };
}

export const WEATHER_CHOICES = [['live', 'Real'], ['clear', 'Sunny'], ['cloudy', 'Gray'], ['rain', 'Rain'], ['storm', 'Storm'], ['snow', 'Snow'], ['fog', 'Fog']].map(([value, label]) => ({ value, label, icon: weatherIcon(value) }));
export const SEASON_CHOICES = [['live', 'Real'], ['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Fall'], ['winter', 'Winter']].map(([value, label]) => ({ value, label, icon: SEASON_ICONS[value] }));
export const SPEED_CHOICES = [{ value: '1', label: 'Normal' }, { value: '60', label: '1 min = 1 hr' }, { value: '600', label: 'Whoosh' }];
const SEC_ICONS = { Picture: ICONS.palette, Camera: ICONS.camera, Mouse: ICONS.mouse, Clock: ICONS.clock, 'Weather + seasons': weatherIcon('cloudy'), 'On screen': ICONS.eye, Sound: ICONS.drum };
export const section = (title, ...kids) => h('section', { class: 'pu-sec' }, h('h3', { class: 'pu-sec-title' }, h('span', { class: 'pu-sec-ico', 'aria-hidden': 'true', html: SEC_ICONS[title] || '' }), h('span', { text: title })), ...kids);
export const field = (label, control) => h('div', { class: 'pu-field' }, h('div', { class: 'pu-field-head' }, h('span', { class: 'pu-field-label', text: label })), control);

// ------------------------------------------------------------------ settings
export function buildSettingsPanel(settings, QUALITY, DEFAULTS) {
  const g = (k) => settings.get(k);
  const st = (k) => (v) => settings.set(k, v);
  const q = (k) => QUALITY[k] || {};
  const qsub = (k) => `see ${q(k).drawDistance || '?'} m`;
  const widgets = [];
  const add = (w) => (widgets.push(w), w.el);

  const quality = radioCards('pu-quality', [
    { value: 'low', label: 'Low', sub: qsub('low'), icon: QUALITY_ICONS[0] },
    { value: 'medium', label: 'Medium', sub: qsub('medium'), icon: QUALITY_ICONS[1] },
    { value: 'high', label: 'High', sub: qsub('high'), icon: QUALITY_ICONS[2] },
    { value: 'ultra', label: 'Ultra', sub: qsub('ultra'), icon: QUALITY_ICONS[3] },
  ], () => g('quality'), st('quality'), 'pu-cards pu-cards-4 pu-cards-sm');
  widgets.push(quality);

  const cam = segmented('pu-camera', [{ value: 'first', label: 'Through my eyes' }, { value: 'third', label: 'Over my shoulder' }], () => g('camera'), st('camera'));
  widgets.push(cam);

  const timeSeg = segmented('pu-time', [{ value: 'golden', label: 'Golden hour' }, { value: 'live', label: 'Real time' }, { value: 'fixed', label: 'Stop the clock' }], () => g('timeMode'), st('timeMode'));
  widgets.push(timeSeg);
  const hour = slider('Set it to', { min: 0, max: 24, step: 0.25, get: () => g('fixedHour'), set: st('fixedHour'), fmt: (v) => (v >= 24 ? '12:00 AM' : fmtHour(v)) });
  widgets.push(hour);
  const liveNote = h('div', { class: 'pu-live-note' }, h('span', { class: 'pu-dot' }), h('span', { class: 'pu-live-text' }));

  const wx = radioCards('pu-weather', WEATHER_CHOICES, () => g('weather'), st('weather'), 'pu-cards pu-cards-7 pu-cards-sm');
  widgets.push(wx);
  const speed = segmented('pu-speed', SPEED_CHOICES, () => g('timeSpeed') ?? 1, (v) => settings.set('timeSpeed', Number(v)));
  widgets.push(speed);
  const season = radioCards('pu-season', SEASON_CHOICES, () => g('season') ?? 'live', (v) => settings.set('season', v), 'pu-cards pu-cards-5 pu-cards-sm');
  widgets.push(season);

  const body = h('div', { class: 'pu-settings' },
    h('div', { class: 'pu-col' },
      section('Picture', field('How much detail your computer can carry', quality.el)),
      section('Camera',
        field('Where you look from', cam.el),
        add(slider('How wide you see', { min: 50, max: 100, step: 1, get: () => g('fov'), set: st('fov'), fmt: (v) => `${Math.round(v)}°` }))),
      section('Mouse',
        add(slider('How fast you turn', { min: 0.2, max: 3, step: 0.05, get: () => g('sensitivity'), set: st('sensitivity'), fmt: (v) => `${v.toFixed(2)}×` })),
        add(toggle('Flip up and down', 'Push the mouse forward to look at your shoes', () => g('invertY'), st('invertY'))))),
    h('div', { class: 'pu-col' },
      section('Clock', field('What time is it?', timeSeg.el), h('div', { class: 'pu-hour-wrap' }, hour.el, liveNote), field('How fast time goes', speed.el)),
      section('Weather + seasons', field('Outside', wx.el), field('Time of year', season.el)),
      section('On screen',
        add(toggle('Pocket map', 'The round one, bottom left', () => g('showMinimap'), st('showMinimap'))),
        add(toggle('Building signs', 'Pop up when you walk by', () => g('showLabels'), st('showLabels'))),
        add(toggle('Frame rate', 'For the curious. F also works', () => g('showFps'), st('showFps'))),
        add(toggle('Cheat sheet', 'The key list, bottom right. H also works', () => g('showControls') ?? true, st('showControls')))),
      section('Sound',
        add(slider('Campus: bells, crowds, squirrels', { min: 0, max: 1, step: 0.01, get: () => g('volume') ?? 0.6, set: st('volume'), fmt: (v) => `${Math.round(v * 100)}%` })),
        add(slider('Music', { min: 0, max: 1, step: 0.01, get: () => g('music') ?? 0.35, set: st('music'), fmt: (v) => `${Math.round(v * 100)}%` })))),
  );

  const reset = () => {
    for (const k of Object.keys(DEFAULTS)) {
      if (k === 'collected' || k === 'character') continue;
      settings.set(k, structuredClone(DEFAULTS[k]));
    }
    if (!('music' in DEFAULTS)) settings.set('music', 0.35);
    if (!('timeSpeed' in DEFAULTS)) settings.set('timeSpeed', 1);
  };
  const actions = h('div', { class: 'pu-panel-actions' },
    h('button', { class: 'pu-btn-ghost', type: 'button', onclick: reset, text: 'Put it all back' }),
    h('span', { class: 'pu-note', text: 'Saves itself as you go' }));
  const el = h('div', null, body, actions);

  const liveText = liveNote.querySelector('.pu-live-text');
  function sync() {
    for (const w of widgets) w.sync();
    const live = g('timeMode') === 'live';
    hour.inp.disabled = live;
    hour.el.classList.toggle('is-disabled', live);
    liveNote.hidden = !live;
    tick();
  }
  function tick() {
    if (g('timeMode') !== 'live') return;
    const t = wlNow();
    liveText.textContent = `It’s ${fmtClock(t.h, t.m)} in West Lafayette, so it’s ${fmtClock(t.h, t.m)} here`;
  }
  sync();
  return { el, sync, tick };
}

// ------------------------------------------------------------------ controls
const KB_ROWS = [
  [['Esc', 1.25, 'menu']],
  [['`'], ['1', 1, 'walk'], ['2', 1, 'jetpack'], ['3', 1, 'glider'], ['4', 1, 'board'], ['5', 1, 'plane'], ['6', 1, 'bike'], ['7', 1, 'scooter']],
  [['Tab', 1.5], ['Q'], ['W', 1, 'go'], ['E', 1, 'use'], ['R', 1, 'tower'], ['T', 1, 'time'], ['Y'], ['U'], ['I'], ['O', 1, 'sky'], ['P', 1, 'photo']],
  [['Caps', 1.75], ['A', 1, 'left'], ['S', 1, 'back'], ['D', 1, 'right'], ['F', 1, 'fps'], ['G'], ['H', 1, 'keys'], ['J', 1, 'travel'], ['K'], ['L']],
  [['Shift', 2.25, 'run'], ['Z'], ['X'], ['C', 1, 'follow'], ['V', 1, 'view'], ['B', 1, 'bell'], ['N'], ['M', 1, 'map']],
  [['Ctrl', 1.5], ['Alt', 1.25], ['Space', 6.25, 'jump, or hold to fly']],
];
const KEY_ICONS = { 1: 'walk', 2: 'jetpack', 3: 'glider', 4: 'board', 5: 'plane', 6: 'bike', 7: 'scooter' };
const LEGEND = [
  [['W', 'A', 'S', 'D'], 'Walk', 'move', 'In the glider, W and S pitch, A and D bank'],
  [['Mouse'], 'Look around', 'Mouse'],
  [['Shift'], 'Run, or boost', 'Shift'],
  [['Space'], 'Jump', 'Space', 'Hold it with the jetpack. Tap it mid-air to open the glider'],
  [['E'], 'Talk, open doors, ring the bell', 'E'],
  [['1', '7'], 'Change your ride', 'gadgets', 'Shoes, jetpack, glider, skateboard, plane, bike, scooter'],
  [['B'], 'Bike bell, scooter beep', 'B'],
  [['M'], 'Unfold the campus map', 'M'],
  [['J'], 'Postcards: jump anywhere', 'J'],
  [['O'], 'Weather, season and time', 'O'],
  [['T'], 'An hour later', 'T'],
  [['V'], 'Your eyes, or over the shoulder', 'V'],
  [['C'], 'Camera follows you when flying', 'C'],
  [['P'], 'Take a photo', 'P', 'Hides everything. Scroll to zoom'],
  [['R'], 'Back to the Bell Tower', 'R'],
  [['H'], 'Cheat sheet on or off', 'H'],
  [['F'], 'Frame rate', 'F'],
  [['Esc'], 'Menu, or go back', 'Esc'],
];

export function buildControlsPanel() {
  const keys = {};
  const kb = h('div', { class: 'pu-kb', 'aria-hidden': 'true' });
  for (const row of KB_ROWS) {
    const r = h('div', { class: 'pu-kb-row' });
    for (const [k, w = 1, act] of row) {
      const key = h('div', { class: `pu-key${act ? ' is-active' : ''}`, style: { '--w': w } },
        h('span', { class: 'pu-key-cap', text: k }), KEY_ICONS[k] ? h('span', { class: 'pu-key-ico', html: MODE_ICONS[KEY_ICONS[k]] }) : act ? h('span', { class: 'pu-key-act', text: act }) : null);
      keys[k] = key;
      r.append(key);
    }
    kb.append(r);
  }
  // bracket under WASD
  const mouse = h('div', { class: 'pu-mouse', 'aria-hidden': 'true', html: `<svg viewBox="0 0 120 170" stroke="#241e19" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M60 34 Q60 12 84 14" fill="none"/><path d="M30 76 V66 Q30 34 60 34 Q90 34 90 66 V100 Q90 132 60 132 Q30 132 30 100 Z" fill="#fbf6ea"/><path d="M30 74 V66 Q30 34 60 34 V74 Z" fill="#e2b21f"/><path d="M30 74 H90 M60 34 V74" fill="none"/><rect x="55" y="45" width="10" height="19" rx="5" fill="#2d2823"/><path d="M80 84 V100 Q80 122 62 128 Q87 126 87 100 V84 Z" fill="#ddd2ba" stroke="none"/><g fill="none" stroke="#a9513a" class="pu-mouse-arrows"><path d="M60 158 V144 M53 151 L60 158 L67 151 M8 84 H20 M15 77 L8 84 L15 91 M112 84 H100 M105 77 L112 84 L105 91"/></g></svg><span class="pu-key-act">look</span>` });
  keys.Mouse = mouse;

  const legend = h('ul', { class: 'pu-legend' });
  for (const [caps, label, ref, sub] of LEGEND) {
    const li = h('li', { tabIndex: 0 },
      h('span', { class: 'pu-legend-keys' }, caps.flatMap((c, i) => ref === 'gadgets' && i ? [h('em', { text: 'to' }), h('kbd', { text: c })] : [h('kbd', { text: c })])),
      h('span', { class: 'pu-legend-dots', 'aria-hidden': 'true' }),
      h('span', { class: 'pu-legend-label' }, label, sub ? h('small', { text: sub }) : null));
    const targets = ref === 'move' ? ['W', 'A', 'S', 'D'] : ref === 'gadgets' ? ['1', '2', '3', '4', '5', '6', '7'] : [ref];
    const on = (v) => targets.forEach((t) => keys[t]?.classList.toggle('is-hot', v));
    li.addEventListener('mouseenter', () => on(true));
    li.addEventListener('mouseleave', () => on(false));
    li.addEventListener('focus', () => on(true));
    li.addEventListener('blur', () => on(false));
    legend.append(li);
  }

  const el = h('div', { class: 'pu-controls' },
    h('div', { class: 'pu-kb-wrap' }, kb, mouse,
      null),
    legend);
  return { el, sync() {} };
}
