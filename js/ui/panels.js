// Settings + Controls panel bodies.
import { h, fmtHour, wlNow, fmtClock } from './dom.js';
import { weatherIcon } from './icons.js';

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
      o.meter != null ? h('span', { class: 'pu-meter', 'aria-hidden': 'true' }, [0, 1, 2, 3].map((i) => h('i', { class: i <= o.meter ? 'on' : '' }))) : null));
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

export const section = (title, ...kids) => h('section', { class: 'pu-sec' }, h('h3', { class: 'pu-sec-title' }, h('span', { text: title })), ...kids);
export const field = (label, control) => h('div', { class: 'pu-field' }, h('div', { class: 'pu-field-head' }, h('span', { class: 'pu-field-label', text: label })), control);

// ------------------------------------------------------------------ settings
export function buildSettingsPanel(settings, QUALITY, DEFAULTS) {
  const g = (k) => settings.get(k);
  const st = (k) => (v) => settings.set(k, v);
  const q = (k) => QUALITY[k] || {};
  const qsub = (k) => `${q(k).shadows ? 'Shadows' : 'No shadows'} · ${q(k).drawDistance || '—'} m`;
  const widgets = [];
  const add = (w) => (widgets.push(w), w.el);

  const quality = radioCards('pu-quality', [
    { value: 'low', label: 'Low', sub: qsub('low'), meter: 0 },
    { value: 'medium', label: 'Medium', sub: qsub('medium'), meter: 1 },
    { value: 'high', label: 'High', sub: qsub('high'), meter: 2 },
    { value: 'ultra', label: 'Ultra', sub: qsub('ultra'), meter: 3 },
  ], () => g('quality'), st('quality'), 'pu-cards pu-cards-4');
  widgets.push(quality);

  const cam = segmented('pu-camera', [{ value: 'first', label: 'First person' }, { value: 'third', label: 'Third person' }], () => g('camera'), st('camera'));
  widgets.push(cam);

  const timeSeg = segmented('pu-time', [{ value: 'golden', label: 'Golden hour' }, { value: 'live', label: 'Live clock' }, { value: 'fixed', label: 'Fixed hour' }], () => g('timeMode'), st('timeMode'));
  widgets.push(timeSeg);
  const hour = slider('Hour of day', { min: 0, max: 24, step: 0.25, get: () => g('fixedHour'), set: st('fixedHour'), fmt: (v) => (v >= 24 ? '12:00 AM' : fmtHour(v)) });
  widgets.push(hour);
  const liveNote = h('div', { class: 'pu-live-note' }, h('span', { class: 'pu-dot' }), h('span', { class: 'pu-live-text' }));

  const wx = radioCards('pu-weather', ['live', 'clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'].map((v) => ({
    value: v, label: v === 'live' ? 'Live' : v[0].toUpperCase() + v.slice(1), icon: weatherIcon(v),
  })), () => g('weather'), st('weather'), 'pu-cards pu-cards-7 pu-cards-sm');
  widgets.push(wx);
  const speed = segmented('pu-speed', [{ value: '1', label: '1×' }, { value: '60', label: '60×' }, { value: '600', label: '600×' }], () => g('timeSpeed') ?? 1, (v) => settings.set('timeSpeed', Number(v)));
  widgets.push(speed);
  const season = segmented('pu-season', [{ value: 'live', label: 'Live' }, { value: 'spring', label: 'Spring' }, { value: 'summer', label: 'Summer' }, { value: 'autumn', label: 'Autumn' }, { value: 'winter', label: 'Winter' }], () => g('season') ?? 'live', (v) => settings.set('season', v));
  widgets.push(season);

  const body = h('div', { class: 'pu-settings' },
    h('div', { class: 'pu-col' },
      section('Graphics', field('Quality preset', quality.el)),
      section('Camera',
        field('View', cam.el),
        add(slider('Field of view', { min: 50, max: 100, step: 1, get: () => g('fov'), set: st('fov'), fmt: (v) => `${Math.round(v)}°` }))),
      section('Mouse',
        add(slider('Sensitivity', { min: 0.2, max: 3, step: 0.05, get: () => g('sensitivity'), set: st('sensitivity'), fmt: (v) => `${v.toFixed(2)}×` })),
        add(toggle('Invert Y axis', 'Push forward to look down', () => g('invertY'), st('invertY'))))),
    h('div', { class: 'pu-col' },
      section('Time of day', field('Clock', timeSeg.el), h('div', { class: 'pu-hour-wrap' }, hour.el, liveNote), field('Time-lapse speed', speed.el)),
      section('Weather', field('Conditions', wx.el), field('Season', season.el)),
      section('Interface',
        add(toggle('Minimap', 'Bottom-left site plan', () => g('showMinimap'), st('showMinimap'))),
        add(toggle('Building labels', 'Names fade in as you approach', () => g('showLabels'), st('showLabels'))),
        add(toggle('FPS counter', 'Also toggled with F', () => g('showFps'), st('showFps'))),
        add(toggle('Show controls card', 'On-screen key guide · also H', () => g('showControls') ?? true, st('showControls')))),
      section('Audio',
        add(slider('Sound effects', { min: 0, max: 1, step: 0.01, get: () => g('volume') ?? 0.6, set: st('volume'), fmt: (v) => `${Math.round(v * 100)}%` })),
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
    h('button', { class: 'pu-btn-ghost', type: 'button', onclick: reset, text: 'Reset to defaults' }),
    h('span', { class: 'pu-note', text: 'Changes apply instantly and are saved on this device' }));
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
    liveText.textContent = `Following West Lafayette time · ${fmtClock(t.h, t.m)}`;
  }
  sync();
  return { el, sync, tick };
}

// ------------------------------------------------------------------ controls
const KB_ROWS = [
  [['Esc', 1.25, 'MENU']],
  [['`'], ['1', 1, 'WALK'], ['2', 1, 'JET'], ['3', 1, 'GLIDE'], ['4', 1, 'BOARD'], ['5', 1, 'PLANE'], ['6', 1, 'BIKE'], ['7', 1, 'SCOOT']],
  [['Tab', 1.5], ['Q'], ['W', 1, 'FWD'], ['E', 1, 'USE'], ['R', 1, 'SPAWN'], ['T', 1, 'TIME'], ['Y'], ['U'], ['I'], ['O', 1, 'SKY'], ['P', 1, 'PHOTO']],
  [['Caps', 1.75], ['A', 1, 'LEFT'], ['S', 1, 'BACK'], ['D', 1, 'RIGHT'], ['F', 1, 'FPS'], ['G'], ['H', 1, 'KEYS'], ['J', 1, 'TRAVEL'], ['K'], ['L']],
  [['Shift', 2.25, 'SPRINT'], ['Z'], ['X'], ['C', 1, 'FOLLOW'], ['V', 1, 'VIEW'], ['B', 1, 'BELL'], ['N'], ['M', 1, 'MAP']],
  [['Ctrl', 1.5], ['Alt', 1.25], ['Space', 6.25, 'JUMP · THRUST']],
];
const LEGEND = [
  [['W', 'A', 'S', 'D'], 'Walk', 'move', 'W/S pitch · A/D bank while gliding'],
  [['Shift'], 'Sprint · boost', 'Shift'],
  [['Space'], 'Jump', 'Space', 'Hold to thrust (jetpack) · tap mid-air to deploy glider'],
  [['1', '2', '3', '4', '5', '6', '7'], 'Select gadget', 'gadgets', 'Walk · Jetpack · Glider · Skateboard · Plane (fly where you look, W/S throttle, Shift turbo) · Bike · E-scooter'],
  [['B'], 'Bike bell · scooter beep', 'B', 'Shift: out-of-the-saddle sprint (bike) · tuck (scooter) · Space hops'],
  [['Mouse'], 'Look around', 'Mouse'],
  [['V'], 'First / third person', 'V'],
  [['C'], 'Camera follow', 'C', 'Toggle while flying'],
  [['P'], 'Photo mode', 'P', 'Hides HUD · free camera · scroll for FOV'],
  [['M'], 'Full campus map', 'M'],
  [['J'], 'Destinations', 'J', 'Fast travel board'],
  [['O'], 'Quick conditions', 'O', 'Weather · time of day · time-lapse'],
  [['R'], 'Return to spawn', 'R', 'Back to the Bell Tower'],
  [['E'], 'Interact', 'E'],
  [['T'], 'Cycle time of day', 'T', '+1 h in fixed mode'],
  [['F'], 'Toggle FPS counter', 'F'],
  [['H'], 'Controls card', 'H', 'Show / hide the on-screen key guide'],
  [['Esc'], 'Menu · back', 'Esc'],
];

export function buildControlsPanel() {
  const keys = {};
  const kb = h('div', { class: 'pu-kb', 'aria-hidden': 'true' });
  for (const row of KB_ROWS) {
    const r = h('div', { class: 'pu-kb-row' });
    for (const [k, w = 1, act] of row) {
      const key = h('div', { class: `pu-key${act ? ' is-active' : ''}`, style: { '--w': w } },
        h('span', { class: 'pu-key-cap', text: k }), act ? h('span', { class: 'pu-key-act', text: act }) : null);
      keys[k] = key;
      r.append(key);
    }
    kb.append(r);
  }
  // bracket under WASD
  const mouse = h('div', { class: 'pu-mouse', 'aria-hidden': 'true', html: `<svg viewBox="0 0 120 170" fill="none" stroke="currentColor" stroke-width="1.3">
    <rect x="30" y="34" width="60" height="96" rx="30"/><path d="M60 34 V74 M30 74 H90" opacity=".7"/><rect x="56" y="46" width="8" height="16" rx="4"/>
    <path d="M60 8 V24 M54 14 L60 8 L66 14 M60 156 V140 M54 150 L60 156 L66 150 M6 82 H22 M12 76 L6 82 L12 88 M114 82 H98 M108 76 L114 82 L108 88" class="pu-mouse-arrows"/>
    </svg><span class="pu-key-act">LOOK</span>` });
  keys.Mouse = mouse;

  const legend = h('ul', { class: 'pu-legend' });
  for (const [caps, label, ref, sub] of LEGEND) {
    const li = h('li', { tabIndex: 0 },
      h('span', { class: 'pu-legend-keys' }, caps.map((c) => h('kbd', { text: c }))),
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
      h('div', { class: 'pu-kb-caption' }, h('span', { class: 'pu-mono-tag', text: 'CONTROL DIAGRAM' }), ' · HOVER A ROW TO LIGHT ITS KEYS')),
    legend);
  return { el, sync() {} };
}
