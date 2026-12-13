// On-screen key guides: the in-game controls card (H), the contextual hint strip above the hotbar,
// and the compact key strip used on the landing board. Touch devices get touch wording instead.
import { h } from './dom.js';

export function isCoarsePointer() {
  try { return window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches; } catch { return false; }
}

const TOUCH_LINE = [['LEFT SIDE', 'move'], ['RIGHT SIDE', 'look'], ['DOUBLE-TAP', 'jump / thrust']];

/** Renders [[keys, label], ...] as kbd chips + labels into a container. keys: string | string[]. */
function chips(items, { sep = true } = {}) {
  const out = [];
  items.forEach(([k, t, pre], i) => {
    if (sep && i > 0) out.push(h('i', { class: 'pu-kh-sep', 'aria-hidden': 'true', text: '·' }));
    const keys = Array.isArray(k) ? k : [k];
    out.push(h('span', { class: 'pu-kh' },
      pre ? h('em', { text: pre }) : null,
      keys.map((x) => h('kbd', { text: x })),
      h('span', { text: t })));
  });
  return out;
}

// ------------------------------------------------------------------------ controls card
const CARD_KEYS = [
  ['WASD', 'Move'], ['SHIFT', 'Sprint'], ['SPACE', 'Jump'], ['MOUSE', 'Look'], ['1–7', 'Gadgets'], ['E', 'Interact'],
  ['M', 'Map'], ['J', 'Travel'], ['O', 'Weather & time'], ['R', 'Spawn'], ['V', 'Camera'], ['P', 'Photo'], ['ESC', 'Menu'],
];
const CARD_TOUCH = [['LEFT', 'Move'], ['RIGHT', 'Look'], ['2× TAP', 'Jump / thrust'], ['☰', 'Menu']];

/**
 * @param {{ onToggle(): void }} opts
 */
export function createControlsCard({ onToggle }) {
  const touch = isCoarsePointer();
  const list = h('ul', { class: 'pu-keys-list' },
    (touch ? CARD_TOUCH : CARD_KEYS).map(([k, t]) => h('li', null, h('kbd', { text: k }), h('span', { text: t }))));
  const card = h('section', { class: 'pu-keys-card', 'aria-label': 'Controls' },
    h('button', { class: 'pu-keys-head', type: 'button', 'aria-label': 'Hide controls (H)', onclick: () => onToggle() },
      h('span', { class: 'pu-keys-title', text: 'CONTROLS' }),
      touch ? null : h('kbd', { text: 'H' }),
      h('span', { class: 'pu-keys-min', 'aria-hidden': 'true', text: '–' })),
    list);
  const pill = h('button', { class: 'pu-keys-pill', type: 'button', 'aria-label': 'Show controls (H)', onclick: () => onToggle() },
    touch ? null : h('kbd', { text: 'H' }), h('span', { text: 'Controls' }));
  const el = h('div', { class: 'pu-keys' }, card, pill);
  let shown = null, pulseT = 0;
  return {
    el,
    setShown(v) {
      v = !!v;
      if (v === shown) return;
      shown = v;
      el.classList.toggle('is-collapsed', !v);
    },
    pulse() {
      el.classList.remove('is-pulse');
      void el.offsetWidth;
      el.classList.add('is-pulse');
      clearTimeout(pulseT);
      pulseT = setTimeout(() => el.classList.remove('is-pulse'), 3200);
    },
  };
}

// ------------------------------------------------------------------------ contextual hint strip
const HINTS = {
  walk: [['SPACE', 'Jump'], ['SHIFT', 'Sprint']],
  jetpack: [['SPACE', 'Thrust', 'Hold'], ['SHIFT', 'Boost'], ['WASD', 'Steer'], ['3', 'Switch to glider mid-air']],
  gliderGround: [['SPACE', 'Updraft launch · then glide']],
  gliding: [[['A', 'D'], 'Bank'], ['W', 'Dive'], ['S', 'Flare'], ['SPACE', 'Release']],
  drive: [[['W', 'S'], 'Throttle / brake'], [['A', 'D'], 'Steer'], ['G', 'Whistle'], ['B', 'Bell'], ['C', 'Camera'], ['E', 'Get out']],
  board: [['W', 'Push'], [['A', 'D'], 'Carve'], ['S', 'Brake'], ['SHIFT', 'Bomb it'], ['SPACE', 'Ollie']],
  bike: [['W', 'Pedal'], [['A', 'D'], 'Steer'], ['S', 'Brake'], ['SHIFT', 'Sprint'], ['SPACE', 'Hop'], ['B', 'Bell']],
  scooter: [['W', 'Kick · throttle'], [['A', 'D'], 'Steer'], ['S', 'Brake'], ['SHIFT', 'Tuck'], ['SPACE', 'Hop'], ['B', 'Beep']],
  plane: [['MOUSE', 'Aim'], [['W', 'S'], 'Throttle'], [['A', 'D'], 'Bank'], ['SHIFT', 'Turbo'], ['SPACE', 'Brakes'], ['E', 'Exit'], ['3', 'Bail out']],
  photo: [['WASD', 'Fly'], [['SPACE', 'Q'], 'Up / down'], ['SCROLL', 'Zoom'], ['ENTER', 'Save photo'], ['P', 'Exit']],
};

export function createHintStrip() {
  const touch = isCoarsePointer();
  const inner = h('div', { class: 'pu-hints-inner' });
  const el = h('div', { class: 'pu-hints', 'aria-live': 'polite' }, inner);
  const st = { active: 'walk', flying: false, gliding: false, grounded: true, photo: false, intro: false };
  let curKey = null, photoTimer = 0, introTimer = 0;

  function pick() {
    if (st.photo) return st.photoIdle ? null : 'photo';
    if (touch) {
      if (st.intro || (st.active && st.active !== 'walk')) return 'touch';
      return null;
    }
    switch (st.active) {
      case 'jetpack': return 'jetpack';
      case 'glider': return (st.gliding || (st.flying && !st.grounded)) ? 'gliding' : 'gliderGround';
      case 'board': return 'board';
      case 'bike': return 'bike';
      case 'scooter': return 'scooter';
      case 'drive': return 'drive';
      case 'plane': return 'plane';
      default: return st.intro ? 'walk' : null;
    }
  }
  function render() {
    const key = pick();
    if (key === curKey) return;
    curKey = key;
    if (key) {
      const items = key === 'touch' ? TOUCH_LINE : HINTS[key];
      inner.replaceChildren(...chips(items));
      el.dataset.mode = key;
    }
    el.classList.toggle('is-on', !!key);
    document.getElementById('ui')?.classList.toggle('has-hints', !!key && !st.photo);
  }

  const bumpPhoto = () => {
    if (!st.photo) return;
    st.photoIdle = false;
    render();
    clearTimeout(photoTimer);
    photoTimer = setTimeout(() => { st.photoIdle = true; render(); }, 6000);
  };
  window.addEventListener('keydown', bumpPhoto);
  window.addEventListener('wheel', bumpPhoto, { passive: true });

  return {
    el,
    /** state from ui.setGadget — cheap: only re-renders when the chosen hint changes */
    setGadget({ active, flying, gliding, grounded } = {}) {
      if (active) st.active = active;
      if (typeof flying === 'boolean') st.flying = flying;
      if (typeof gliding === 'boolean') st.gliding = gliding;
      if (typeof grounded === 'boolean') st.grounded = grounded;
      render();
    },
    setPhoto(v) {
      v = !!v;
      if (v === st.photo) return;
      st.photo = v;
      if (v) bumpPhoto(); else { clearTimeout(photoTimer); st.photoIdle = false; render(); }
    },
    /** show the walking intro hints for `ms` (first play) */
    intro(ms = 20000) {
      st.intro = true; render();
      clearTimeout(introTimer);
      introTimer = setTimeout(() => { st.intro = false; render(); }, ms);
    },
  };
}

// ------------------------------------------------------------------------ landing key strip
export function landingKeyStrip() {
  const touch = isCoarsePointer();
  const items = touch ? TOUCH_LINE : [['WASD', 'move'], ['MOUSE', 'look'], ['1–7', 'gadgets'], ['M', 'map'], ['J', 'travel'], ['O', 'weather'], ['H', 'all controls']];
  return h('div', { class: 'pu-keystrip', 'aria-label': 'Key controls' }, chips(items));
}
