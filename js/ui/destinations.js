// Destinations (fast travel) board: a second split-flap board, one departure per destination.
import { h } from './dom.js';
import { Flaps } from './flaps.js';
import { createSearchBox } from './search.js';

const COLS = { dest: 22, plat: 2, stat: 7 };

/**
 * @param {{ onPick(id: string): void, onHover?(): void }} opts
 * @returns {{ el: HTMLElement, setList(list: Array<{id,name,sub}>): void, reveal(): void, focusFirst(): void, sync(): void }}
 */
export function buildDestinationsBoard({ onPick, onHover, onGo }) {
  const search = createSearchBox({ onGo });
  const list = h('div', { class: 'pu-dest-rows', role: 'list' });
  const empty = h('div', { class: 'pu-dest-empty', text: 'Timetable pending — destinations appear once the campus has loaded.' });
  const el = h('div', { class: 'pu-dest' },
    search.el,
    h('div', { class: 'pu-board-cols pu-dest-cols', 'aria-hidden': 'true' },
      h('span', { class: 'c-dest', text: 'DESTINATION' }), h('span', { class: 'c-plat', text: 'PLAT' }), h('span', { class: 'c-stat', text: 'STATUS' })),
    list, empty,
    h('div', { class: 'pu-dest-foot' }, h('kbd', { text: '↑' }), h('kbd', { text: '↓' }), ' CHOOSE  ', h('kbd', { text: 'ENTER' }), ' DEPART'));
  let rows = [];

  function setList(items) {
    rows = [];
    list.replaceChildren();
    (Array.isArray(items) ? items : []).forEach((d, i) => {
      if (!d || d.id == null) return;
      const f = { dest: new Flaps(COLS.dest, { cls: 'c-dest' }), plat: new Flaps(COLS.plat, { cls: 'c-plat', align: 'center' }), stat: new Flaps(COLS.stat, { cls: 'c-stat' }) };
      const name = String(d.name || d.id);
      const btn = h('button', {
        class: 'pu-row pu-dest-row', type: 'button', role: 'listitem', dataset: { id: d.id },
        'aria-label': `${name}${d.sub ? ', ' + d.sub : ''}. Platform ${i + 1}`,
        onclick: () => onPick(String(d.id)),
        onmouseenter: () => onHover?.(),
        onfocus: () => onHover?.(),
      },
      h('span', { class: 'pu-row-rule', 'aria-hidden': 'true' }),
      h('span', { class: 'pu-dest-name' }, f.dest.el, h('small', { class: 'pu-dest-sub', text: d.sub || '' })),
      f.plat.el, f.stat.el);
      rows.push({ btn, f, name, plat: String(i + 1) });
      list.append(btn);
    });
    empty.hidden = rows.length > 0;
    reveal();
  }

  /** Blank the cells and flip every row in, top to bottom. */
  function reveal() {
    rows.forEach((r, i) => {
      r.f.dest.jump(''); r.f.plat.jump(''); r.f.stat.jump('');
      const d = 80 + i * 70;
      r.f.dest.set(r.name, { delay: d, stagger: 16, steps: 3 });
      r.f.plat.set(r.plat, { delay: d + 260 });
      r.f.stat.set('ON TIME', { delay: d + 300, stagger: 18, steps: 3 });
    });
  }

  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const btns = rows.map((r) => r.btn);
    let i = btns.indexOf(document.activeElement);
    i = i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
    btns[i]?.focus({ preventScroll: false });
    e.preventDefault();
    e.stopPropagation();
  });

  return {
    el, setList, reveal,
    focusFirst() { search.focus(); },
    focusRows() { rows[0]?.btn.focus({ preventScroll: true }); },
    sync() {},
  };
}
