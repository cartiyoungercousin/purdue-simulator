// "First night" slip: a torn notebook strip taped under the clock that walks a new player through their first
// minute, one line at a time. It never blocks play, can be thrown away, and is remembered so it shows only once.
// DOM changes only when a step is ticked (main.js polls a few cheap conditions a few times a second).
import { h } from './dom.js';

const KEY = 'purdue.firstNight';
const seen = () => { try { return localStorage.getItem(KEY) === 'done'; } catch { return false; } };
const remember = () => { try { localStorage.setItem(KEY, 'done'); } catch { /* private mode */ } };

export function createFirstNight(root, { touch = false, sfx = null } = {}) {
  if (seen()) return { active: false, show() {}, done() {}, skip() {} };
  const STEPS = [
    { id: 'walk', text: 'Walk up to the Bell Tower.', sub: touch ? 'Left thumb walks, right thumb looks.' : 'W A S D to walk, mouse to look.' },
    { id: 'talk', text: 'Somebody is always up. Go say hi.', sub: touch ? 'Stand close and tap the prompt.' : 'Stand close and press E.' },
    { id: 'bell', text: 'Ring the bell from the foot of the tower.', sub: (touch ? 'Tap the prompt. ' : 'Press E. ') + 'Go around, not under: under means a fifth year.' },
    { id: 'train', text: 'Find a golden train. One is hiding close by.', sub: 'The map shows the ones still out there.' },
    { id: 'ride', text: 'Now try a ride.', sub: touch ? 'Tap one in the row at the bottom.' : 'Keys 1 to 7, or the row at the bottom.' },
  ];
  const got = new Set();
  let cur = 0, shown = false, over = false;
  const count = h('span', { class: 'pu-fn-count', text: '1 of 5' });
  const tick = h('span', { class: 'pu-fn-tick', 'aria-hidden': 'true' });
  const text = h('span', { class: 'pu-fn-text' }), sub = h('span', { class: 'pu-fn-sub' });
  const skipB = h('button', { class: 'pu-fn-skip', type: 'button', text: 'skip', title: 'Throw this note away', onclick: () => api.skip() });
  const el = h('div', { class: 'pu-fn', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'pu-fn-head' }, h('span', { class: 'pu-fn-title', text: 'First night' }), count, skipB),
    h('div', { class: 'pu-fn-line' }, tick, h('div', { class: 'pu-fn-words' }, text, sub)));
  root.append(el);
  const paint = () => { const s = STEPS[cur]; text.textContent = s.text; sub.textContent = s.sub; count.textContent = `${cur + 1} of ${STEPS.length}`; };
  const finish = (msg) => {
    over = true; api.active = false; remember();
    if (msg) { text.textContent = msg; sub.textContent = 'Press H for the rest of the keys.'; count.textContent = ''; skipB.remove(); }
    setTimeout(() => { el.classList.remove('is-on'); setTimeout(() => el.remove(), 700); }, msg ? 4200 : 0);
  };
  const advance = () => {
    while (cur < STEPS.length && got.has(STEPS[cur].id)) cur++;
    el.classList.remove('is-ticked');
    if (cur >= STEPS.length) finish('That is the tour. Campus is yours.'); else paint();
  };
  const api = {
    active: true,
    show() { if (shown || over) return; shown = true; paint();
      const ro = root.querySelector('.pu-readout')?.getBoundingClientRect(); if (ro && ro.height) el.style.top = Math.round(ro.bottom - root.getBoundingClientRect().top + 14) + 'px'; // under the clock
      requestAnimationFrame(() => el.classList.add('is-on')); },
    done(id) {
      if (over || got.has(id) || !STEPS.some((s) => s.id === id)) return;
      got.add(id);
      if (STEPS[cur].id !== id || el.classList.contains('is-ticked')) return;
      el.classList.add('is-ticked'); sfx?.();
      setTimeout(advance, 1500);
    },
    skip() { if (!over) finish(null); },
  };
  return api;
}
