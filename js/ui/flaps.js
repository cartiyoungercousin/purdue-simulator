// Split-flap (Solari) text. Each cell has static top/bottom halves plus two hinged flappers;
// changing text walks each cell through the drum alphabet with a staggered rotateX flip.
// Uses the Web Animations API (compositor-friendly, restarts without forcing layout).

const DRUM = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:.-/%°·—&\'!?+';
const HALF_MS = 55;

let reduceMotion = false;
export function setFlapReducedMotion(v) { reduceMotion = !!v; }

class Cell {
  constructor() {
    const el = document.createElement('span');
    el.className = 'fl';
    el.innerHTML = '<i class="fl-t"></i><i class="fl-b"></i><i class="fl-ft"></i><i class="fl-fb"></i>';
    this.el = el;
    [this.t, this.b, this.ft, this.fb] = el.children;
    this.cur = ' ';
    this.target = ' ';
    this.busy = false;
    this.timer = 0;
    this.maxSteps = 4;
    this._paint(' ');
  }
  _paint(c) {
    for (const x of [this.t, this.b, this.ft, this.fb]) x.dataset.c = c;
  }
  set(ch, delay, maxSteps) {
    this.target = ch;
    this.maxSteps = maxSteps;
    if (reduceMotion || typeof this.ft.animate !== 'function') {
      clearTimeout(this.timer); this.cur = ch; this._paint(ch); return;
    }
    if (this.busy || this.cur === ch) return;
    clearTimeout(this.timer);
    this.busy = true;
    this.queue = this._path(this.cur, ch);
    this.timer = setTimeout(() => this._step(), delay);
  }
  /** Shows a character immediately, cancelling any flip in progress. */
  jump(ch) {
    clearTimeout(this.timer);
    this.busy = false; this.queue = [];
    this.ft.getAnimations?.().forEach((a) => a.cancel());
    this.fb.getAnimations?.().forEach((a) => a.cancel());
    this.cur = this.target = ch;
    this._paint(ch);
  }
  _path(a, b) {
    const ia = DRUM.indexOf(a), ib = DRUM.indexOf(b);
    if (ia < 0 || ib < 0) return [b];
    const out = [];
    let dist = (ib - ia + DRUM.length) % DRUM.length;
    let i = ia;
    if (dist > this.maxSteps) { i = (ib - this.maxSteps + DRUM.length) % DRUM.length; dist = this.maxSteps; out.push(DRUM[i]); }
    while (i !== ib) { i = (i + 1) % DRUM.length; out.push(DRUM[i]); }
    return out;
  }
  _step() {
    // retarget mid-run
    if (this.queue.length === 0 || this.queue[this.queue.length - 1] !== this.target) this.queue = this._path(this.cur, this.target);
    const next = this.queue.shift();
    if (next == null || next === this.cur) { this.busy = false; return; }
    const prev = this.cur;
    this.t.dataset.c = next;      // revealed as the top flapper falls
    this.ft.dataset.c = prev;     // falling top flapper shows the old top
    this.b.dataset.c = prev;      // old bottom stays until covered
    this.fb.dataset.c = next;     // rising bottom flapper brings the new bottom
    const top = this.ft.animate([{ transform: 'rotateX(0deg)', filter: 'brightness(1)' }, { transform: 'rotateX(-90deg)', filter: 'brightness(.55)' }], { duration: HALF_MS, easing: 'cubic-bezier(.55,0,1,.45)' });
    const bot = this.fb.animate([{ transform: 'rotateX(90deg)', filter: 'brightness(1.5)' }, { transform: 'rotateX(0deg)', filter: 'brightness(1)' }], { duration: HALF_MS, delay: HALF_MS, easing: 'cubic-bezier(.2,.9,.35,1.15)', fill: 'backwards' });
    top.onfinish = () => { this.ft.dataset.c = next; };
    bot.onfinish = () => {
      this.cur = next;
      this.b.dataset.c = next;
      if (this.cur === this.target && this.queue.length === 0) { this.busy = false; return; }
      this._step();
    };
  }
}

export class Flaps {
  /**
   * @param {number} n number of cells
   * @param {{ cls?: string, align?: 'left'|'right'|'center' }} opts
   */
  constructor(n, { cls = '', align = 'left' } = {}) {
    this.n = n;
    this.align = align;
    this.text = '';
    this.el = document.createElement('span');
    this.el.className = `flaps ${cls}`;
    this.el.setAttribute('aria-hidden', 'true');
    this.cells = Array.from({ length: n }, () => new Cell());
    for (const c of this.cells) this.el.append(c.el);
  }
  _fit(text) {
    let s = String(text ?? '').toUpperCase();
    if (s.length > this.n) s = s.slice(0, this.n);
    const pad = this.n - s.length;
    if (this.align === 'right') s = ' '.repeat(pad) + s;
    else if (this.align === 'center') s = ' '.repeat(Math.floor(pad / 2)) + s + ' '.repeat(Math.ceil(pad / 2));
    else s = s + ' '.repeat(pad);
    return s;
  }
  /** Sets text instantly (no flip). */
  jump(text) {
    const s = this._fit(text);
    this.text = s;
    for (let i = 0; i < this.n; i++) this.cells[i].jump(s[i]);
  }
  /** Sets text (upper-cased, padded/truncated). delay ms before first cell, stagger ms per cell. */
  set(text, { delay = 0, stagger = 24, steps = 4 } = {}) {
    const s = this._fit(text);
    if (s === this.text) return;
    this.text = s;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const c = this.cells[i];
      if (c.target === s[i] && (c.busy || c.cur === s[i])) continue;
      c.set(s[i], delay + k * stagger, steps);
      k++;
    }
  }
}
