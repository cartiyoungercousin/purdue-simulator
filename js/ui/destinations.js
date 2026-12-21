// Fast travel: a corkboard of postcards. Every photo was taken inside the simulator (dev/postcards.js).
import { h } from './dom.js';
import { createSearchBox } from './search.js';
import { POSTCARDS, placeInfo } from './lore.js';
import { icon } from './icons.js';

/**
 * @param {{ onPick(id: string): void, onHover?(): void }} opts
 * @returns {{ el: HTMLElement, setList(list: Array<{id,name,sub}>): void, reveal(): void, focusFirst(): void, sync(): void }}
 */
export function buildDestinationsBoard({ onPick, onHover, onGo }) {
  const search = createSearchBox({ onGo });
  const outside = h('div', { class: 'pu-cork', role: 'list', 'aria-label': 'Around campus' });
  const inside = h('div', { class: 'pu-cork', role: 'list', 'aria-label': 'Inside' });
  const inHead = h('h3', { class: 'pu-cork-head' }, 'Come on in');
  const empty = h('p', { class: 'pu-dest-empty', text: 'The postcards are still at the printer. Give campus a second to load.' });
  const el = h('div', { class: 'pu-dest is-empty' }, search.el, empty,
    h('div', { class: 'pu-corkboard' }, h('h3', { class: 'pu-cork-head' }, 'Around campus'), outside, inHead, inside));
  let cards = [], loaded = false;

  function setList(items) {
    cards = [];
    outside.replaceChildren(); inside.replaceChildren();
    (Array.isArray(items) ? items : []).forEach((d, i) => {
      if (!d || d.id == null) return;
      const id = String(d.id), isIn = id.startsWith('@in:');
      const name = String(d.name || d.id).replace(/^Inside: /, '').replace(/ \(spawn\)$/, '').replace(/ \(KLAF\)$/, '');
      const [photo, line] = POSTCARDS[id] || [null, placeInfo(name).note];
      const img = photo ? h('img', { alt: '', decoding: 'async', draggable: 'false', 'data-src': `assets/postcards/${photo}.webp` }) : null;
      const btn = h('button', {
        class: 'pu-postcard', type: 'button', role: 'listitem', dataset: { id }, 'aria-label': `${isIn ? 'Inside ' : ''}${name}${d.sub ? ', ' + d.sub : ''}`,
        style: { '--r': `${((((i * 53) % 13) - 6) * 0.32).toFixed(2)}deg` }, onclick: () => onPick(id), onmouseenter: () => onHover?.(), onfocus: () => onHover?.(),
      },
      h('i', { class: 'pu-pin', 'aria-hidden': 'true', dataset: { c: i % 4 } }),
      h('span', { class: 'pu-pc-photo' }, img, h('span', { class: 'pu-pc-stamp', html: icon(placeInfo(name).icon) })),
      h('span', { class: 'pu-pc-name', text: name }), h('span', { class: 'pu-pc-line', text: line }));
      cards.push(btn);
      (isIn ? inside : outside).append(btn);
    });
    empty.hidden = cards.length > 0;
    el.classList.toggle('is-empty', !cards.length);
    inHead.hidden = !inside.children.length;
    if (loaded) loadPhotos();
  }
  // photos are only fetched the first time the board is opened
  function loadPhotos() { loaded = true; for (const im of el.querySelectorAll('img[data-src]')) { im.src = im.dataset.src; delete im.dataset.src; } }

  el.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 'd', ArrowUp: 'u' }[e.key];
    let i = cards.indexOf(document.activeElement);
    if (!step || i < 0) return;
    if (typeof step === 'number') i = (i + step + cards.length) % cards.length;
    else { // nearest card in the row above / below
      const a = cards[i].getBoundingClientRect(), s = step === 'd' ? 1 : -1; let best = -1, bd = 1e9;
      cards.forEach((c, k) => { const b = c.getBoundingClientRect(), dy = (b.top - a.top) * s; if (dy < a.height * 0.5) return; const d = dy * 3 + Math.abs(b.left - a.left); if (d < bd) { bd = d; best = k; } });
      if (best >= 0) i = best;
    }
    cards[i].focus({ preventScroll: true }); cards[i].scrollIntoView({ block: 'nearest' });
    e.preventDefault(); e.stopPropagation();
  });

  return {
    el, setList,
    reveal() { loadPhotos(); el.classList.remove('is-dealt'); void el.offsetWidth; el.classList.add('is-dealt'); },
    focusFirst() { search.focus(); },
    focusRows() { cards[0]?.focus({ preventScroll: true }); },
    sync() {},
  };
}
