// Go anywhere by typing: building names and codes (WALC, LWSN…), landmarks, places and streets are matched
// offline as you type; street addresses ("500 N Russell St") are looked up with OpenStreetMap's Nominatim
// geocoder when you press Enter. Picking a result dispatches `ui:goto` { x, z, name } on window.
import { h } from './dom.js';

const SUFFIX = { street: 'st', st: 'st', avenue: 'ave', ave: 'ave', av: 'ave', drive: 'dr', dr: 'dr', road: 'rd', rd: 'rd',
  boulevard: 'blvd', blvd: 'blvd', lane: 'ln', ln: 'ln', court: 'ct', ct: 'ct', place: 'pl', pl: 'pl', mall: 'mall',
  north: 'n', n: 'n', south: 's', s: 's', east: 'e', e: 'e', west: 'w', w: 'w', hall: 'hall', center: 'ctr', centre: 'ctr', ctr: 'ctr' };
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[’'`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map((t) => SUFFIX[t] || t);

let index = null, origin = null, bounds = null, KX = 0;
const KZ = 110574;

/** Called once campus data is loaded. */
export function setSearchData(data) {
  if (!data) return;
  origin = data.origin || { lat: 40.4272802, lon: -86.9140681 };
  bounds = data.bounds || [-1700, -1100, 1000, 1200];
  KX = 111320 * Math.cos(origin.lat * Math.PI / 180);
  const items = [], seen = new Set();
  const add = (name, sub, x, z, weight = 1) => {
    if (!name || !Number.isFinite(x) || !Number.isFinite(z)) return;
    const key = name.toLowerCase() + '|' + Math.round(x / 30) + ',' + Math.round(z / 30);
    if (seen.has(key)) return; seen.add(key);
    const code = (name.match(/\(([A-Z0-9]{2,6})\)\s*$/) || [])[1];
    items.push({ name: name.replace(/\s*\([A-Z0-9]{2,6}\)\s*$/, ''), sub, x, z, weight, toks: norm(name), code: code && code.toLowerCase() });
  };
  const centroid = (p) => { let x = 0, z = 0; const n = p.length / 2; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [x / n, z / n]; };
  for (const [k, l] of Object.entries(data.landmarks || {})) if (l.n) add(l.n, 'Landmark', l.x, l.z, 3);
  for (const p of data.pois || []) add(p.n, p.t ? p.t[0].toUpperCase() + p.t.slice(1) : 'Place', p.x, p.z, 2);
  for (const b of data.buildings || []) {
    if (!b.n) continue;
    const [x, z] = centroid(b.p);
    add(b.n, b.lm === 'greek' ? (b.g ? `${b.g} · Greek house` : 'Greek house') : b.k === 'dorm' ? 'Residence hall' : b.k === 'house' || b.k === 'apt' ? 'Residence' : 'Building', x, z, b.lm ? 2.5 : 1.5);
  }
  // streets: one entry per name, at the point of that street closest to the campus centre
  const streets = new Map();
  for (const r of data.roads || []) {
    if (!r.n || /footway|path|steps|cycleway|corridor/.test(r.t)) continue;
    for (let i = 0; i < r.p.length; i += 2) {
      const d = r.p[i] ** 2 + r.p[i + 1] ** 2, s = streets.get(r.n);
      if (!s || d < s.d) streets.set(r.n, { d, x: r.p[i], z: r.p[i + 1] });
    }
  }
  for (const [n, s] of streets) add(n, 'Street', s.x, s.z, 1);
  index = items;
}

function offline(q, limit = 7) {
  if (!index) return [];
  const qt = norm(q); if (!qt.length) return [];
  const qs = qt.join(' ');
  const out = [];
  for (const it of index) {
    let score = 0;
    if (it.code && qt.length === 1 && it.code.startsWith(qt[0])) score = 10 + (it.code === qt[0] ? 5 : 0);
    else {
      let all = true, pre = 0;
      for (const t of qt) {
        const hit = it.toks.find((w) => w.startsWith(t));
        if (!hit) { all = false; break; }
        if (hit === t) pre += 1; else pre += 0.6;
      }
      if (!all) continue;
      score = pre + (it.toks.join(' ').startsWith(qs) ? 2 : 0) - it.toks.length * 0.05;
    }
    out.push({ ...it, score: score + it.weight * 0.4 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

// ---------- online geocoding (OpenStreetMap Nominatim): only on Enter / button, ≤ 1 request per second, cached
const cache = new Map();
let lastReq = 0;
function toLatLon(x, z) { return { lat: origin.lat - z / KZ, lon: origin.lon + x / KX }; }
async function online(q) {
  const key = q.trim().toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const wait = lastReq + 1100 - performance.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastReq = performance.now();
  const nw = toLatLon(bounds[0] - 300, bounds[1] - 300), se = toLatLon(bounds[2] + 300, bounds[3] + 300);
  const city = /lafayette|indiana|\bin\b|\d{5}/i.test(q) ? '' : ', West Lafayette, Indiana';
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=us&bounded=1`
    + `&viewbox=${nw.lon.toFixed(5)},${nw.lat.toFixed(5)},${se.lon.toFixed(5)},${se.lat.toFixed(5)}&q=${encodeURIComponent(q + city)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`geocoder ${res.status}`);
  const list = (await res.json()).map((r) => {
    const x = (+r.lon - origin.lon) * KX, z = -(+r.lat - origin.lat) * KZ;
    const parts = String(r.display_name || '').split(',').map((s) => s.trim());
    return { name: parts.slice(0, 2).join(' '), sub: parts.slice(2, 4).join(', ') || 'Address', x, z, online: true };
  }).filter((r) => r.x >= bounds[0] && r.x <= bounds[2] && r.z >= bounds[1] && r.z <= bounds[3]);
  // the plain street address first, then places (shops, offices) at other spots; drop near-duplicates
  list.sort((a, b) => (/^\d/.test(b.name) ? 1 : 0) - (/^\d/.test(a.name) ? 1 : 0));
  const out = [];
  for (const r of list) if (!out.some((o) => Math.hypot(o.x - r.x, o.z - r.z) < 12 && /^\d/.test(o.name))) out.push(r);
  cache.set(key, out);
  return out;
}

/**
 * Search box UI. opts.onGo() is called after a result is chosen (e.g. to close the overlay).
 * @returns {{ el: HTMLElement, focus(): void, clear(): void }}
 */
export function createSearchBox({ onGo } = {}) {
  const input = h('input', { class: 'pu-search-input', type: 'search', placeholder: 'Type an address or building — e.g. WALC, 500 N Russell St', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search an address or building' });
  const btn = h('button', { class: 'pu-search-go', type: 'button', text: 'GO' });
  const list = h('div', { class: 'pu-search-results', role: 'listbox' });
  const status = h('div', { class: 'pu-search-status', 'aria-live': 'polite' });
  const el = h('div', { class: 'pu-search' }, h('div', { class: 'pu-search-bar' }, h('span', { class: 'pu-search-ico', html: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>' }), input, btn), status, list);
  let results = [], sel = -1, token = 0, looked = '';
  const shouldGo = (q) => results.length && (q === looked || !/\d/.test(q));

  const go = (r) => {
    if (!r) return;
    try { window.dispatchEvent(new CustomEvent('ui:goto', { detail: { x: r.x, z: r.z, name: r.name } })); } catch { /* ignore */ }
    input.value = ''; render([]); status.textContent = '';
    onGo?.();
  };
  function render(rs) {
    results = rs; sel = rs.length ? 0 : -1;
    list.replaceChildren(...rs.map((r, i) => h('button', {
      class: 'pu-search-item' + (i === sel ? ' is-sel' : ''), type: 'button', role: 'option',
      onclick: () => go(r), onmouseenter: () => mark(i),
    }, h('b', { text: r.name }), h('small', { text: (r.online ? '📍 ' : '') + r.sub }))));
  }
  function mark(i) { sel = i; [...list.children].forEach((c, j) => c.classList.toggle('is-sel', j === i)); }
  async function lookup() {
    const q = input.value.trim(); if (q.length < 2) return;
    if (!index) { status.textContent = 'Campus is still loading…'; return; }
    const my = ++token;
    status.textContent = 'Searching addresses…';
    try {
      const on = await online(q);
      if (my !== token) return;
      const merged = [...on, ...offline(q, 7 - Math.min(on.length, 4))].slice(0, 8);
      render(merged); looked = q;
      status.textContent = merged.length ? '' : 'No match inside the simulated area — try a building name or street.';
    } catch {
      if (my !== token) return;
      status.textContent = 'Address lookup is unavailable offline — building and street names still work.';
    }
  }
  input.addEventListener('input', () => {
    token++;
    const q = input.value.trim();
    status.textContent = q && /\d/.test(q) ? 'Press Enter to look up this address' : '';
    render(q ? offline(q) : []);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return;           // let the overlay close
    e.stopPropagation();                      // typing must never move the player or toggle panels
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (results.length) mark((sel + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
      e.preventDefault();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const q = input.value.trim();
      // a typed address (has a number) or nothing found offline → ask the geocoder; otherwise take the highlighted hit
      if (shouldGo(q)) go(results[sel]); else lookup();
    }
  });
  input.addEventListener('keyup', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  btn.addEventListener('click', () => { if (shouldGo(input.value.trim())) go(results[sel]); else lookup(); });
  return { el, focus() { input.focus({ preventScroll: true }); }, clear() { input.value = ''; render([]); status.textContent = ''; } };
}
