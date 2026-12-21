// The shared pieces of paper: a taped-up sheet with a felt banner for a title (every panel and overlay uses it), the
// train spotter's punch card, and the felt pennant shape.
import { h, setText } from './dom.js';
import { CLOSE_ICON, ICONS, TRAIN_ICON } from './icons.js';

/** felt pennant shape with a running stitch along its edges; `tip` is how far the point narrows (0..50 %) */
export const felt = (tip = 30, cls = '') => h('span', { class: `pu-felt ${cls}`, 'aria-hidden': 'true', style: { '--tip': `${tip}%` },
  html: `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M9 9 L98.6 ${tip + 3} V${97 - tip} L9 91" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="7 4.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>` });

/** the paper itself; the caller decides where it sits */
export function sheet({ cls = '', icon, title, sub, body, onClose, tone = 'black' }) {
  const el = h('section', { class: `pu-sheet ${cls}`, role: 'dialog', 'aria-label': title },
    h('i', { class: 'pu-tape tl', 'aria-hidden': 'true' }), h('i', { class: 'pu-tape tr', 'aria-hidden': 'true' }),
    h('header', { class: `pu-sheet-head tone-${tone}` },
      h('span', { class: 'pu-patch', 'aria-hidden': 'true', html: ICONS[icon] || '' }),
      h('div', { class: 'pu-sheet-titles' }, h('h2', { text: title }), h('p', { text: sub })),
      h('button', { class: 'pu-x', type: 'button', 'aria-label': `Close ${title}`, onclick: () => onClose() }, h('span', { class: 'pu-x-ico', html: CLOSE_ICON }), h('kbd', { text: 'Esc' }))),
    h('div', { class: 'pu-sheet-body' }, body));
  el.tabIndex = -1;
  return el;
}

/** "Find the 12 trains" card: every train found gets its sticker. */
export function spotterCard(cls = '') {
  const row = h('div', { class: 'pu-spot-row' });
  const count = h('b', { text: '0 of 12' });
  const el = h('div', { class: `pu-spot ${cls}` },
    h('div', { class: 'pu-spot-head' }, h('span', { text: 'Train spotter’s card' }), count), row);
  let last = -1, tot = 0;
  return {
    el,
    set(found, total) {
      if (total !== tot) {
        tot = total;
        row.replaceChildren(...Array.from({ length: total }, (_, i) => h('span', { class: 'pu-spot-hole', style: { '--r': `${((i * 37) % 23) - 11}deg` } }, h('small', { text: String(i + 1) }), h('i', { html: TRAIN_ICON }))));
      }
      [...row.children].forEach((s, i) => { s.classList.toggle('is-found', i < found); s.classList.toggle('is-new', last >= 0 && i >= last && i < found); });
      last = found;
      setText(count, found >= total && total ? 'All of them!' : `${found} of ${total}`);
      el.setAttribute('aria-label', `Trains found: ${found} of ${total}`);
    },
  };
}
