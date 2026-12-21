// Character customisation panel: live front-elevation preview + pickers.
import { h } from './dom.js';
import { HAT_ICONS } from './icons.js';
import { createCharPreview } from './charPreview.js';
import { outfitFor } from '../core/character.js';

const INK = '#0d0c0b';

const OPTIONS = {
  skin: [['#f6d7c3', 'Porcelain'], ['#f0c8a8', 'Fair'], ['#eac09a', 'Light'], ['#d6a77f', 'Warm beige'], ['#c99a74', 'Medium'], ['#a8714b', 'Tan'], ['#8d5a3a', 'Bronze'], ['#7a4a2c', 'Brown'], ['#5c3720', 'Dark brown'], ['#4a2c1c', 'Deep']],
  shirt: [['#cfb991', 'Old gold'], ['#daaa00', 'Rush gold'], ['#1c1c1c', 'Black'], ['#f2f2f2', 'White'], ['#8a8d91', 'Heather grey'], ['#1f2c46', 'Navy'], ['#6e2430', 'Maroon'], ['#3d5a40', 'Forest']],
  pants: [['#1c1c1c', 'Black'], ['#2b3a55', 'Denim'], ['#5d7590', 'Light wash'], ['#b9a27a', 'Khaki'], ['#6b6e72', 'Grey'], ['#4a4f3a', 'Olive']],
  shoes: [['#f2f2f2', 'White'], ['#1c1c1c', 'Black'], ['#cfb991', 'Gold'], ['#6b4a2e', 'Brown'], ['#b33a2e', 'Red'], ['#8a8d91', 'Grey']],
  hair: [['#1a1410', 'Black'], ['#2b1d14', 'Espresso'], ['#5a3a22', 'Brown'], ['#a8743e', 'Caramel'], ['#d9b77a', 'Blonde'], ['#8e3b1f', 'Auburn'], ['#b8b8b8', 'Silver']],
};
const HATS = [['none', 'None'], ['cap', 'Ball cap'], ['beanie', 'Beanie'], ['bucket', 'Bucket'], ['hardhat', 'Hard hat'], ['engineer', 'Engineer']];
const HAIRSTYLES = [['crop', 'Crop'], ['buzz', 'Buzz'], ['curly', 'Curly'], ['bun', 'Bun'], ['ponytail', 'Ponytail'], ['long', 'Long']];
const BUILDS = [['slim', 'Slim'], ['regular', 'Athletic'], ['broad', 'Linebacker']];
// one-click outfits (keep skin / hair colour and hairstyle)
const PRESETS = [
  ['Game day', { shirt: '#cfb991', pants: '#1c1c1c', shoes: '#1c1c1c', hat: 'cap', backpack: false, glasses: false }],
  ['Engineer', { shirt: '#1c1c1c', pants: '#2b3a55', shoes: '#6b4a2e', hat: 'hardhat', backpack: true, glasses: true }],
  ['Finals week', { shirt: '#8a8d91', pants: '#6b6e72', shoes: '#f2f2f2', hat: 'beanie', backpack: true, glasses: true }],
  ['Summer', { shirt: '#f2f2f2', pants: '#b9a27a', shoes: '#f2f2f2', hat: 'bucket', backpack: false, glasses: false }],
  ['Boilermaker', { shirt: '#1c1c1c', pants: '#1c1c1c', shoes: '#cfb991', hat: 'engineer', backpack: false, glasses: false }],
];

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(Math.min(255, ((n >> 16) & 255) * k)), g = Math.round(Math.min(255, ((n >> 8) & 255) * k)), b = Math.round(Math.min(255, (n & 255) * k));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Stylised front view, 200 x 300 drawing units. */
export function characterSVG(c) {
  const o = `stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"`;
  const limb = (x1, y1, x2, y2, w, col) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-width="${w + 4.4}" stroke-linecap="round"/>` +
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
  const shirtD = shade(c.shirt, 0.82), pantsD = shade(c.pants, 0.8);
  let hat = '';
  if (c.hat === 'cap') {
    hat = `<path d="M75 68 Q76 41 100 40 Q124 41 125 68 Z" fill="#1d1b19" ${o}/>
      <path d="M100 40 V68" stroke="#3a3632" stroke-width="1.4"/><path d="M86 44 Q84 56 84 68 M114 44 Q116 56 116 68" stroke="#3a3632" stroke-width="1.2" fill="none"/>
      <text x="100" y="62" text-anchor="middle" font-family="Graduate, Rockwell, serif" font-size="15" fill="#cfb991">P</text>
      <path d="M68 69 Q100 80 132 69 Q100 62 68 69 Z" fill="#141312" ${o}/><circle cx="100" cy="39.5" r="2.6" fill="#cfb991" stroke="${INK}" stroke-width="1.2"/>`;
  } else if (c.hat === 'hardhat') {
    hat = `<path d="M73 68 Q72 34 100 33 Q128 34 127 68 Z" fill="#daaa00" ${o}/>
      <path d="M100 33.5 V66 M92 35 Q90 50 90 66 M108 35 Q110 50 110 66" stroke="#9c7a00" stroke-width="1.6" fill="none"/>
      <rect x="64" y="64" width="72" height="8.5" rx="4.2" fill="#e8bb12" ${o}/>
      <path d="M78 48 Q80 42 86 40" stroke="#ffe27a" stroke-width="2.2" fill="none" opacity=".8"/>`;
  } else if (c.hat === 'engineer') {
    hat = `<defs><pattern id="hickory" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#e9e6df"/><rect width="2.6" height="6" fill="#3e5674"/></pattern></defs>
      <path d="M72 66 Q66 40 100 37 Q134 40 128 66 Z" fill="url(#hickory)" ${o}/>
      <path d="M74 66 Q100 71 126 66" stroke="${INK}" stroke-width="1.6" fill="none"/>
      <path d="M78 67 Q100 82 122 67 Q100 72 78 67 Z" fill="#1f2a38" ${o}/><circle cx="100" cy="37.5" r="2.4" fill="#3e5674" stroke="${INK}" stroke-width="1.2"/>`;
  }
  if (c.hat === 'beanie') {
    hat = `<path d="M74 68 Q72 34 100 33 Q128 34 126 68 Z" fill="#151413" ${o}/><rect x="72" y="60" width="56" height="10" rx="3" fill="#1c1b19" ${o}/>
      <path d="M73 64 H127" stroke="#cfb991" stroke-width="2.2"/><circle cx="100" cy="31" r="7" fill="#cfb991" ${o}/>`;
  } else if (c.hat === 'bucket') {
    hat = `<path d="M77 66 Q76 38 100 37 Q124 38 123 66 Z" fill="#cfb991" ${o}/><path d="M64 70 Q100 58 136 70 L130 76 Q100 66 70 76 Z" fill="#c2ab80" ${o}/>`;
  }
  const specs = c.glasses ? `<rect x="84" y="73" width="14" height="11" rx="3" fill="#9fb4c4" fill-opacity=".25" ${o}/><rect x="102" y="73" width="14" height="11" rx="3" fill="#9fb4c4" fill-opacity=".25" ${o}/><path d="M98 77 Q100 75 102 77" stroke="${INK}" stroke-width="1.8" fill="none"/>` : '';
  const hair = c.hat === 'none' || c.hat === 'engineer' || c.hat === 'cap'
    ? `<path d="M75.5 74 Q72 45 100 43 Q128 45 124.5 74 Q121 60 110 56 Q96 62 82 58 Q77 64 75.5 74 Z" fill="${c.hair}" ${o}/>`
    : `<path d="M76 74 Q76 66 80 64 L120 64 Q124 66 124 74 Q118 68 100 68 Q82 68 76 74 Z" fill="${c.hair}" ${o}/>`;
  const pack = c.backpack
    ? `<path d="M63 122 Q63 112 76 112 H124 Q137 112 137 122 V178 Q137 184 130 184 H70 Q63 184 63 178 Z" fill="#2c2a27" ${o}/>
       <path d="M64 168 H136" stroke="#cfb991" stroke-width="1.4" opacity=".8"/>`
    : '';
  const straps = c.backpack
    ? `<path d="M84 111 Q80 140 82 172" stroke="${INK}" stroke-width="9.5" fill="none" stroke-linecap="round"/>
       <path d="M84 111 Q80 140 82 172" stroke="#34312d" stroke-width="5.5" fill="none" stroke-linecap="round"/>
       <path d="M116 111 Q120 140 118 172" stroke="${INK}" stroke-width="9.5" fill="none" stroke-linecap="round"/>
       <path d="M116 111 Q120 140 118 172" stroke="#34312d" stroke-width="5.5" fill="none" stroke-linecap="round"/>
       <rect x="78.5" y="146" width="7" height="5" rx="1" fill="#cfb991" stroke="${INK}" stroke-width="1"/><rect x="114.5" y="146" width="7" height="5" rx="1" fill="#cfb991" stroke="${INK}" stroke-width="1"/>`
    : '';
  return `<svg class="pu-char-svg" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg" aria-label="Character preview">
  <ellipse cx="100" cy="287" rx="46" ry="5.5" fill="#000" opacity=".35"/>
  ${pack}
  ${limb(68, 124, 60, 154, 15, c.shirt)}${limb(132, 124, 140, 154, 15, c.shirt)}
  ${limb(60, 156, 56, 192, 10.5, c.skin)}${limb(140, 156, 144, 192, 10.5, c.skin)}
  <circle cx="56" cy="196" r="7" fill="${c.skin}" ${o}/><circle cx="144" cy="196" r="7" fill="${c.skin}" ${o}/>
  <path d="M76 274 L74 190 Q74 182 82 182 H118 Q126 182 126 190 L124 274 H103 L101 206 H99 L97 274 Z" fill="${c.pants}" ${o}/>
  <path d="M100 196 V206" stroke="${INK}" stroke-width="1.4"/><path d="M78 196 H122" stroke="${pantsD}" stroke-width="3" opacity=".7"/>
  <path d="M71 284 Q70 272 78 271 H96 Q99 271 99 276 V284 Z" fill="${c.shoes}" ${o}/>
  <path d="M129 284 Q130 272 122 271 H104 Q101 271 101 276 V284 Z" fill="${c.shoes}" ${o}/>
  <path d="M71 280.5 H99 M101 280.5 H129" stroke="${shade(c.shoes, 0.75)}" stroke-width="1.6"/>
  <path d="M70 124 Q71 112 86 110 L114 110 Q129 112 130 124 L127 188 Q100 193 73 188 Z" fill="${c.shirt}" ${o}/>
  <path d="M73 180 Q100 185 127 180" stroke="${shirtD}" stroke-width="2.4" fill="none" opacity=".8"/>
  <path d="M93 104 H107 V112 Q100 118 93 112 Z" fill="${shade(c.skin, 0.86)}" ${o}/>
  <path d="M90 110 L100 122 L110 110" fill="none" stroke="${shirtD}" stroke-width="2.4"/>
  ${straps}
  <circle cx="76.5" cy="78" r="5.5" fill="${c.skin}" ${o}/><circle cx="123.5" cy="78" r="5.5" fill="${c.skin}" ${o}/>
  <ellipse cx="100" cy="76" rx="24" ry="27" fill="${c.skin}" ${o}/>
  ${hair}
  <path d="M88 72.5 Q91.5 70.5 95 72.5 M105 72.5 Q108.5 70.5 112 72.5" stroke="${shade(c.hair, 0.9)}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
  <ellipse cx="91.5" cy="79" rx="2.3" ry="2.7" fill="${INK}"/><ellipse cx="108.5" cy="79" rx="2.3" ry="2.7" fill="${INK}"/>
  <circle cx="86" cy="87" r="3.6" fill="#e0806a" opacity=".22"/><circle cx="114" cy="87" r="3.6" fill="#e0806a" opacity=".22"/>
  <path d="M100 81 Q98.5 86 101 86.8" stroke="${shade(c.skin, 0.7)}" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <path d="M93.5 91.5 Q100 96.5 106.5 91.5" stroke="${INK}" stroke-width="1.9" fill="none" stroke-linecap="round"/>
  ${specs}
  ${hat}
</svg>`;
}

/**
 * Builds the customise panel body.
 * @returns {{ el: HTMLElement, sync(): void }}
 */
export function buildCharacterPanel(settings) {
  const get = () => ({ ...settings.get('character') });
  const update = (patch) => settings.set('character', { ...get(), ...patch });

  const preview = h('div', { class: 'pu-char-preview' });
  // live 3D turntable over the SVG (the SVG stays as the fallback until WebGL is up, or if it fails)
  const canvas = h('canvas', { class: 'pu-char-3d', 'aria-label': 'Your character in 3D. Drag to rotate, scroll to zoom.' });
  let pv = null, pvStarted = false;
  const viewBtns = {};
  const setView = (v) => { pv?.setView(v); for (const [k, b] of Object.entries(viewBtns)) b.classList.toggle('is-on', k === v); };
  for (const [k, label] of [['body', 'Full body'], ['face', 'Face']]) viewBtns[k] = h('button', { type: 'button', class: 'pu-char-view' + (k === 'body' ? ' is-on' : ''), text: label, onclick: () => setView(k) });
  const startPreview = () => {
    if (pvStarted) return; pvStarted = true;
    createCharPreview(canvas).then((p) => { if (!p) return; pv = p; pv.apply(outfitFor(get(), settings.get('weather'))); figure.classList.add('has-3d'); }).catch((e) => console.warn('character preview', e));
  };
  const figure = h('figure', { class: 'pu-char-fig' },
    h('div', { class: 'pu-char-stage' },
      preview, canvas,
      h('div', { class: 'pu-char-floor', 'aria-hidden': 'true' }),
      h('div', { class: 'pu-char-views' }, viewBtns.body, viewBtns.face),
    ),
    h('figcaption', null, matchMedia('(pointer: coarse)').matches ? 'Drag to spin' : 'Drag to spin, scroll to zoom'),
  );

  const rows = [];
  const swatchRow = (key, label, opts, allowCustom) => {
    const name = `pu-char-${key}`;
    const inputs = [];
    const group = h('div', { class: 'pu-swatches', role: 'radiogroup', 'aria-label': label });
    for (const [col, title] of opts) {
      const inp = h('input', { type: 'radio', name, value: col, class: 'pu-vh', onchange: () => update({ [key]: col }) });
      inputs.push(inp);
      group.append(h('label', { class: 'pu-swatch', title }, inp, h('span', { class: 'pu-swatch-dot', style: { background: col } }), h('span', { class: 'pu-vh', text: title })));
    }
    let custom = null, customWrap = null;
    if (allowCustom) {
      custom = h('input', { type: 'color', class: 'pu-color', 'aria-label': `Custom ${label.toLowerCase()} color`, oninput: (e) => update({ [key]: e.target.value }) });
      customWrap = h('label', { class: 'pu-swatch pu-swatch-custom', title: 'Mix your own' }, custom, h('span', { class: 'pu-swatch-dot' }, h('span', { text: '+' })));
      group.append(customWrap);
    }
    const value = h('span', { class: 'pu-field-val' });
    const row = h('div', { class: 'pu-field' }, h('div', { class: 'pu-field-head' }, h('span', { class: 'pu-field-label', text: label }), value), group);
    rows.push(row);
    return () => {
      const v = String(get()[key] || '').toLowerCase();
      let matched = false;
      for (const i of inputs) { i.checked = i.value.toLowerCase() === v; matched ||= i.checked; }
      const hit = opts.find(([c]) => c.toLowerCase() === v);
      value.textContent = hit ? hit[1].toLowerCase() : 'your own color';
      if (custom) {
        if (/^#[0-9a-f]{6}$/i.test(v)) custom.value = v;
        customWrap.classList.toggle('is-on', !matched);
        customWrap.querySelector('.pu-swatch-dot').style.background = matched ? '' : v;
      }
    };
  };

  const segRow = (key, label, opts, cls = 'pu-seg') => {
    const inputs = [];
    const group = h('div', { class: cls, role: 'radiogroup', 'aria-label': label });
    for (const [v, name] of opts) {
      const inp = h('input', { type: 'radio', name: `pu-char-${key}`, value: v, class: 'pu-vh', onchange: () => update({ [key]: v }) });
      inputs.push(inp);
      group.append(h('label', { class: 'pu-card' }, inp, h('span', { class: 'pu-card-name', text: name })));
    }
    rows.push(h('div', { class: 'pu-field' }, h('div', { class: 'pu-field-head' }, h('span', { class: 'pu-field-label', text: label })), group));
    return () => { const v = get()[key]; for (const i of inputs) i.checked = i.value === v; };
  };

  // outfit presets
  const presetRow = h('div', { class: 'pu-char-presets' });
  for (const [name, look] of PRESETS) presetRow.append(h('button', { type: 'button', class: 'pu-btn-ghost pu-char-preset', text: name, onclick: () => update(look) }));
  rows.push(h('div', { class: 'pu-field' }, h('div', { class: 'pu-field-head' }, h('span', { class: 'pu-field-label', text: 'Grab an outfit' })), presetRow));

  const syncs = [
    swatchRow('skin', 'Skin tone', OPTIONS.skin, false),
    swatchRow('shirt', 'Shirt', OPTIONS.shirt, true),
    swatchRow('pants', 'Pants', OPTIONS.pants, true),
    swatchRow('shoes', 'Shoes', OPTIONS.shoes, true),
    swatchRow('hair', 'Hair color', OPTIONS.hair, true),
    segRow('hairStyle', 'Hairstyle', HAIRSTYLES, 'pu-seg pu-seg-wrap'),
    segRow('build', 'Build', BUILDS),
  ];
  // height
  const hVal = h('span', { class: 'pu-field-val' });
  const hIn = h('input', { type: 'range', class: 'pu-range', min: '0.94', max: '1.10', step: '0.01', 'aria-label': 'Height',
    oninput: (e) => update({ height: +e.target.value }) });
  const ftIn = (k) => { const inches = Math.round(70 * k); return `${Math.floor(inches / 12)}′${inches % 12}″`; };
  rows.push(h('div', { class: 'pu-field' }, h('div', { class: 'pu-field-head' }, h('span', { class: 'pu-field-label', text: 'Height' }), hVal), hIn,
    h('div', { class: 'pu-range-scale' }, h('span', { text: ftIn(0.94) }), h('span', { text: ftIn(1.1) }))));
  syncs.push(() => { const v = +get().height || 1.05; hIn.value = String(v); hIn.style.setProperty('--p', `${((v - 0.94) / 0.16) * 100}%`); hVal.textContent = ftIn(v); });

  // hats
  const hatInputs = [];
  const hatGroup = h('div', { class: 'pu-cards pu-cards-4 pu-cards-sm', role: 'radiogroup', 'aria-label': 'Hat' });
  for (const [v, label] of HATS) {
    const inp = h('input', { type: 'radio', name: 'pu-char-hat', value: v, class: 'pu-vh', onchange: () => update({ hat: v }) });
    hatInputs.push(inp);
    hatGroup.append(h('label', { class: 'pu-card' }, inp, h('span', { class: 'pu-card-ico', html: HAT_ICONS[v] }), h('span', { class: 'pu-card-name', text: label })));
  }
  rows.push(h('div', { class: 'pu-field' }, h('div', { class: 'pu-field-head' }, h('span', { class: 'pu-field-label', text: 'Hat' })), hatGroup));

  const pack = h('input', { type: 'checkbox', role: 'switch', class: 'pu-vh', onchange: (e) => update({ backpack: e.target.checked }) });
  const specs = h('input', { type: 'checkbox', role: 'switch', class: 'pu-vh', onchange: (e) => update({ glasses: e.target.checked }) });
  rows.push(h('label', { class: 'pu-toggle' }, specs, h('span', { class: 'pu-toggle-text' }, 'Glasses', h('small', { text: 'Black frames, slightly crooked' })), h('span', { class: 'pu-switch', 'aria-hidden': 'true' })));
  rows.push(h('label', { class: 'pu-toggle' }, pack, h('span', { class: 'pu-toggle-text' }, 'Backpack', h('small', { text: 'Black and gold, weighs a ton' })), h('span', { class: 'pu-switch', 'aria-hidden': 'true' })));

  const coat = h('input', { type: 'checkbox', role: 'switch', class: 'pu-vh', onchange: (e) => update({ coat: e.target.checked }) });
  rows.push(h('label', { class: 'pu-toggle' }, coat, h('span', { class: 'pu-toggle-text' }, 'Coat when it snows', h('small', { text: 'Puffer, gloves and a beanie over your outfit' })), h('span', { class: 'pu-switch', 'aria-hidden': 'true' })));

  const shuffle = () => {
    const pick = (a) => a[Math.floor(Math.random() * a.length)][0];
    update({ skin: pick(OPTIONS.skin), shirt: pick(OPTIONS.shirt), pants: pick(OPTIONS.pants), shoes: pick(OPTIONS.shoes), hair: pick(OPTIONS.hair), hat: pick(HATS), backpack: Math.random() > 0.35,
      hairStyle: pick(HAIRSTYLES), glasses: Math.random() < 0.3, build: pick(BUILDS), height: +(0.97 + Math.random() * 0.11).toFixed(2) });
  };
  const actions = h('div', { class: 'pu-panel-actions' },
    h('button', { class: 'pu-btn-ghost', type: 'button', onclick: shuffle, text: 'Surprise me' }),
    h('span', { class: 'pu-note', text: 'Your look saves itself' }));

  const el = h('div', { class: 'pu-char' }, figure, h('div', { class: 'pu-char-controls' }, ...rows, actions));

  let lastKey = '';
  function sync() {
    const c = get();
    const worn = outfitFor(c, settings.get('weather'));
    const key = JSON.stringify(worn) + c.coat;
    if (key !== lastKey) { lastKey = key; preview.innerHTML = characterSVG(worn); pv?.apply(worn); }
    startPreview();
    for (const f of syncs) f();
    for (const i of hatInputs) i.checked = i.value === c.hat;
    pack.checked = !!c.backpack;
    specs.checked = !!c.glasses;
    coat.checked = c.coat !== false;
  }
  sync();
  return { el, sync };
}
