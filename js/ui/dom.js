// Small DOM + time helpers shared by the UI modules. No top-level DOM access.

export const SVGNS = 'http://www.w3.org/2000/svg';

const PROP_KEYS = new Set(['value', 'checked', 'disabled', 'min', 'max', 'step', 'type', 'name', 'id', 'title', 'tabIndex']);

/** h('div', { class: 'x', onclick: fn, text: 'hi' }, child, 'text', [more]) */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  applyProps(el, props);
  appendKids(el, kids);
  return el;
}

/** SVG element factory (attributes only). */
export function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  appendKids(el, kids);
  return el;
}

function applyProps(el, props) {
  if (!props) return;
  for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') { for (const sk in v) { if (sk.startsWith('--')) el.style.setProperty(sk, v[sk]); else el.style[sk] = v[sk]; } }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (PROP_KEYS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}

function appendKids(el, kids) {
  for (const c of kids.flat(3)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/** Sets textContent only when it changes (avoids layout churn in per-frame code). */
export function setText(el, txt) {
  if (el._t !== txt) { el._t = txt; el.textContent = txt; }
}

export function prefersReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

// ---------------------------------------------------------------- West Lafayette time
export const TZ = 'America/Indiana/Indianapolis';
let partsFmt = null, zoneFmt = null;

/** Current wall-clock time in West Lafayette, IN. */
export function wlNow(date = new Date()) {
  try {
    partsFmt ||= new Intl.DateTimeFormat('en-US', {
      timeZone: TZ, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
      year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
    });
    const o = {};
    for (const p of partsFmt.formatToParts(date)) o[p.type] = p.value;
    return { h: (+o.hour) % 24, m: +o.minute, s: +o.second, y: o.year, mo: o.month, d: o.day, wd: o.weekday };
  } catch {
    return { h: date.getHours(), m: date.getMinutes(), s: date.getSeconds(), y: String(date.getFullYear()), mo: String(date.getMonth() + 1).padStart(2, '0'), d: String(date.getDate()).padStart(2, '0'), wd: '' };
  }
}

/** 'EST' / 'EDT' */
export function wlZone(date = new Date()) {
  try {
    zoneFmt ||= new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'short' });
    const p = zoneFmt.formatToParts(date).find((x) => x.type === 'timeZoneName');
    return p ? p.value : 'ET';
  } catch { return 'ET'; }
}

/** 14.5 -> "2:30 PM" (or with seconds). */
export function fmtClock(h, m, sec) {
  const hh = ((h % 24) + 24) % 24;
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  const mm = String(m).padStart(2, '0');
  const ss = sec == null ? '' : ':' + String(sec).padStart(2, '0');
  return `${h12}:${mm}${ss} ${hh < 12 ? 'AM' : 'PM'}`;
}

export function fmtHour(hour) {
  const t = ((hour % 24) + 24) % 24;
  let hh = Math.floor(t), mm = Math.round((t - hh) * 60);
  if (mm === 60) { hh = (hh + 1) % 24; mm = 0; }
  return fmtClock(hh, mm);
}

/** Splits "Elliott Hall of Music (ELLT)" -> { name: 'Elliott Hall of Music', code: 'ELLT' } */
export function splitName(n) {
  const m = /^(.*?)\s*\(([A-Z0-9&]{2,8})\)\s*$/.exec(n || '');
  return m ? { name: m[1], code: m[2] } : { name: n || '', code: '' };
}
