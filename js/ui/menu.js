// Main menu: "WEST LAFAYETTE STATION" — a night-time departure hall over the live 3D campus.
// Split-flap departure board (rows = menu items), wordmark + enamel roundel, ticket stub, notice-board panels.
import { h, setText, wlNow, wlZone, fmtClock, clamp, prefersReducedMotion } from './dom.js';
import { TRAIN_ICON, CLOSE_ICON, weatherIcon, weatherKind } from './icons.js';
import { buildSettingsPanel, buildControlsPanel } from './panels.js';
import { buildCharacterPanel } from './character.js';
import { Flaps, setFlapReducedMotion } from './flaps.js';
import { buildDestinationsBoard } from './destinations.js';
import { landingKeyStrip } from './guides.js';

const COLS = { time: 5, dest: 20, plat: 2, stat: 11 };
const ROWS = [
  { id: 'play', plat: '1', dest: 'CAMPUS — FREE ROAM', status: 'LOADING 0%', label: 'Play' },
  { id: 'spawn', plat: '0', dest: 'RETURN TO SPAWN', status: 'DEPARTING', label: 'Return to spawn and resume', offset: 0 },
  { id: 'character', plat: '2', dest: 'CUSTOMIZE CHARACTER', status: 'ON TIME', label: 'Customize character', offset: 6, title: 'Customize Character', sub: 'PASSENGER LIVERY' },
  { id: 'settings', plat: '3', dest: 'SETTINGS', status: 'ON TIME', label: 'Settings', offset: 13, title: 'Settings', sub: 'GRAPHICS · CAMERA · ENVIRONMENT · AUDIO' },
  { id: 'controls', plat: '4', dest: 'CONTROLS', status: 'ON TIME', label: 'Controls', offset: 21, title: 'Controls', sub: 'KEYBOARD · MOUSE · GADGETS' },
  { id: 'destinations', plat: '5', dest: 'DESTINATIONS', status: 'SELECT', label: 'Destinations (fast travel)', offset: 28, title: 'Destinations', sub: 'FAST TRAVEL · CHOOSE A PLATFORM' },
];

export function sfx(name) {
  try { window.dispatchEvent(new CustomEvent('ui:sfx', { detail: { name } })); } catch { /* no window */ }
}
let lastHover = 0;
export function sfxHover() {
  const t = performance.now();
  if (t - lastHover < 80) return;
  lastHover = t;
  sfx('hover');
}

function roundel() {
  return `<svg class="pu-roundel" viewBox="0 0 120 120" aria-hidden="true">
  <defs>
    <path id="pu-ring-path" d="M60 60 m-44 0 a44 44 0 1 1 88 0 a44 44 0 1 1 -88 0"/>
    <linearGradient id="pu-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>
  <circle cx="60" cy="60" r="58" fill="#0d0d0c"/>
  <circle cx="60" cy="60" r="55" fill="#cfb991"/>
  <circle cx="60" cy="60" r="35" fill="#111110" stroke="#8e6f3e" stroke-width="1.5"/>
  <text font-family="'Big Shoulders Display','Barlow Condensed',Impact,sans-serif" font-weight="800" font-size="15.5" fill="#141412">
    <textPath href="#pu-ring-path" startOffset="0" textLength="272" lengthAdjust="spacing">BOILER UP · EST. 1869 · </textPath>
  </text>
  <g transform="translate(36 47) scale(1)" fill="none" stroke="#daaa00" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${TRAIN_ICON.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</g>
  <circle cx="60" cy="60" r="55" fill="url(#pu-gloss)"/>
  <circle cx="60" cy="60" r="57.2" fill="none" stroke="#8e6f3e" stroke-width="1"/>
</svg>`;
}

const pad2 = (n) => String(n).padStart(2, '0');

export function createMenu({ settings, QUALITY, DEFAULTS }) {
  const reduce = prefersReducedMotion();
  setFlapReducedMotion(reduce);
  const state = { ready: false, paused: false, open: true, panel: null, progress: 0, info: {}, online: navigator.onLine !== false, found: 0, total: 12, revealed: false };
  const playCbs = [];

  // ---------------------------------------------------------------- atmosphere
  const atmo = h('div', { class: 'pu-atmo', 'aria-hidden': 'true' },
    h('div', { class: 'pu-night' }, h('i', { class: 'pu-bokeh a' }), h('i', { class: 'pu-bokeh b' }), h('i', { class: 'pu-bokeh c' })),
    h('div', { class: 'pu-scrim' }),
    h('div', { class: 'pu-leak' }),
    h('div', { class: 'pu-grain' }));

  // ---------------------------------------------------------------- wordmark
  const brand = h('header', { class: 'pu-brand' },
    h('div', { class: 'pu-brand-kicker' }, h('span', { class: 'pu-lamp' }), h('span', { text: 'WEST LAFAYETTE STATION' }), h('span', { class: 'pu-brand-paused', text: 'SERVICE PAUSED' })),
    h('h1', { class: 'pu-word' },
      h('span', { class: 'pu-word-a', text: 'PURDUE' }),
      h('span', { class: 'pu-word-b', text: 'SIMULATOR' })),
    h('div', { class: 'pu-roundel-wrap', html: roundel() }),
    h('p', { class: 'pu-brand-tag', text: 'The whole West Lafayette campus at 1:1 scale. Every hall, lawn and footpath. All aboard.' }));

  // ---------------------------------------------------------------- departure board
  const clockFl = new Flaps(8, { cls: 'pu-fl-clock' });
  const rowEls = [];
  const rowFl = {};
  for (const r of ROWS) {
    const f = {
      time: new Flaps(COLS.time, { cls: 'c-time' }),
      dest: new Flaps(COLS.dest, { cls: 'c-dest' }),
      plat: new Flaps(COLS.plat, { cls: 'c-plat', align: 'center' }),
      stat: new Flaps(COLS.stat, { cls: 'c-stat' }),
    };
    rowFl[r.id] = f;
    const btn = h('button', {
      class: `pu-row pu-row-${r.id}`, type: 'button', dataset: { id: r.id }, 'aria-label': r.label,
      onclick: () => activate(r.id),
      onmouseenter: () => { if (!btn.disabled) sfxHover(); },
      onfocus: () => sfxHover(),
    }, h('span', { class: 'pu-row-rule', 'aria-hidden': 'true' }), f.time.el, f.dest.el, f.plat.el, f.stat.el,
      h('span', { class: 'pu-row-dot', 'aria-hidden': 'true' }));
    if (r.id === 'play') btn.disabled = true;
    rowEls.push(btn);
  }
  const infoFl = {
    wx: { time: new Flaps(COLS.time, { cls: 'c-time' }), dest: new Flaps(COLS.dest, { cls: 'c-dest' }), plat: new Flaps(COLS.plat, { cls: 'c-plat' }), stat: new Flaps(COLS.stat, { cls: 'c-stat' }) },
    tr: { time: new Flaps(COLS.time, { cls: 'c-time' }), dest: new Flaps(COLS.dest, { cls: 'c-dest' }), plat: new Flaps(COLS.plat, { cls: 'c-plat' }), stat: new Flaps(COLS.stat, { cls: 'c-stat' }) },
  };
  const infoRow = (f, label) => h('div', { class: 'pu-row pu-row-info', role: 'note', 'aria-label': label }, h('span', { class: 'pu-row-rule' }), f.time.el, f.dest.el, f.plat.el, f.stat.el);
  const wxRow = infoRow(infoFl.wx, 'Weather');
  const trRow = infoRow(infoFl.tr, 'Trains found');

  const railFill = h('i', { class: 'pu-rail-fill' });
  let rail = null;
  const railLoco = h('span', { class: 'pu-rail-loco', html: TRAIN_ICON });
  const footTxt = h('span', { class: 'pu-foot-txt', text: 'Preparing the line…' });
  // while the campus streams in, point people at the character customiser
  const footCta = h('button', { type: 'button', class: 'pu-foot-cta', text: 'Customize your character while you wait', onclick: (e) => { e.stopPropagation(); sfx('click'); if (state.panel !== 'character') togglePanel('character'); } });
  const footKeys = h('span', { class: 'pu-foot-keys' }, h('kbd', { text: '↑' }), h('kbd', { text: '↓' }), ' SELECT ', h('kbd', { text: 'ENTER' }), ' BOARD');
  const board = h('section', { class: 'pu-board', 'aria-label': 'Departures' },
    h('i', { class: 'pu-rivet tl' }), h('i', { class: 'pu-rivet tr' }), h('i', { class: 'pu-rivet bl' }), h('i', { class: 'pu-rivet br' }),
    h('div', { class: 'pu-board-head' },
      h('div', { class: 'pu-board-title' }, h('span', { class: 'pu-bt-a', text: 'WEST LAFAYETTE' }), h('span', { class: 'pu-bt-dot', text: '·' }), h('span', { class: 'pu-bt-b', text: 'DEPARTURES' })),
      h('div', { class: 'pu-board-clock', 'aria-label': 'Local time' }, clockFl.el)),
    h('div', { class: 'pu-board-body' },
      h('div', { class: 'pu-board-cols', 'aria-hidden': 'true' },
        h('span', { class: 'c-time', text: 'TIME' }), h('span', { class: 'c-dest', text: 'DESTINATION' }), h('span', { class: 'c-plat', text: 'PLAT' }), h('span', { class: 'c-stat', text: 'STATUS' })),
      h('nav', { class: 'pu-rows', 'aria-label': 'Main menu' }, rowEls),
      h('div', { class: 'pu-rows-sep', 'aria-hidden': 'true' }),
      h('div', { class: 'pu-rows pu-rows-info' }, wxRow, trRow)),
    h('div', { class: 'pu-board-foot' },
      (rail = h('div', { class: 'pu-rail', 'aria-hidden': 'true' }, railFill, railLoco)),
      h('div', { class: 'pu-foot-line' }, footTxt, footCta, footKeys),
      landingKeyStrip()));

  // ---------------------------------------------------------------- ticket stub
  const tkTime = h('b');
  const tkZone = h('small');
  const tkWx = h('b');
  const tkWxIco = h('span', { class: 'pu-tk-ico' });
  const tkStatus = h('b', { class: 'pu-online' }, h('i'), h('span'));
  const now = wlNow();
  const ticket = h('aside', { class: 'pu-ticket', 'aria-label': 'West Lafayette conditions' },
    h('div', { class: 'pu-tk-stub' },
      h('span', { class: 'pu-tk-no', text: 'No. 001869' }),
      h('span', { class: 'pu-tk-train', html: TRAIN_ICON })),
    h('div', { class: 'pu-tk-main' },
      h('div', { class: 'pu-tk-top' }, h('span', { class: 'pu-tk-admit', text: 'ADMIT ONE' }), h('span', { class: 'pu-tk-class', text: '1ST CLASS' })),
      h('div', { class: 'pu-tk-place', text: 'WEST LAFAYETTE, IN' }),
      h('div', { class: 'pu-tk-coord', text: '40.4237° N · 86.9212° W' }),
      h('dl', { class: 'pu-tk-rows' },
        h('div', null, h('dt', { text: 'LOCAL TIME' }), h('dd', null, tkTime, ' ', tkZone)),
        h('div', null, h('dt', { text: 'WEATHER' }), h('dd', null, tkWxIco, tkWx)),
        h('div', null, h('dt', { text: 'STATUS' }), h('dd', null, tkStatus))),
      h('div', { class: 'pu-tk-foot' }, h('span', { text: `ISSUED ${now.y}-${now.mo}-${now.d}` }), h('span', { text: 'NOT TRANSFERABLE' }))));

  // ---------------------------------------------------------------- notice-board panels
  const builders = {
    character: () => buildCharacterPanel(settings),
    settings: () => buildSettingsPanel(settings, QUALITY, DEFAULTS),
    controls: () => buildControlsPanel(),
    destinations: () => buildDestinationsBoard({ onPick: (id) => travel(id), onHover: sfxHover, onGo: () => sfx('click') }),
  };
  const bodies = {};
  const panelEls = {};
  const panelHost = h('div', { class: 'pu-panelhost' });
  for (const r of ROWS.filter((x) => builders[x.id])) {
    const body = builders[r.id]();
    bodies[r.id] = body;
    const el = h('section', { class: `pu-panel pu-panel-${r.id}`, role: 'dialog', 'aria-label': r.title, 'aria-hidden': 'true', dataset: { panel: r.id } },
      h('i', { class: 'pu-rivet tl' }), h('i', { class: 'pu-rivet tr' }), h('i', { class: 'pu-rivet bl' }), h('i', { class: 'pu-rivet br' }),
      h('header', { class: 'pu-panel-head' },
        h('div', { class: 'pu-plat-badge', 'aria-hidden': 'true' }, h('small', { text: 'PLAT' }), h('b', { text: r.plat })),
        h('div', { class: 'pu-panel-titles' }, h('h2', { text: r.title }), h('div', { class: 'pu-panel-sub', text: r.sub })),
        h('button', { class: 'pu-panel-close', type: 'button', 'aria-label': 'Close panel', onclick: () => closePanel(), html: `${CLOSE_ICON}<span>ESC</span>` })),
      h('div', { class: 'pu-panel-body' }, body.el));
    el.inert = true;
    el.tabIndex = -1;
    panelEls[r.id] = el;
    panelHost.append(el);
  }
  // generic 'toggle' sound for any control change inside panels
  panelHost.addEventListener('change', (e) => { if (e.target.matches('input[type=radio], input[type=checkbox], input[type=color]')) sfx('toggle'); });

  const stage = h('div', { class: 'pu-stage' }, brand, board, ticket, panelHost);
  const el = h('div', { class: 'pu-menu is-open', role: 'dialog', 'aria-label': 'Purdue Simulator main menu' }, atmo, stage);
  // the menu is a fixed composition: never let focus()/scrollIntoView shift it
  el.addEventListener('scroll', () => { if (el.scrollTop || el.scrollLeft) { el.scrollTop = 0; el.scrollLeft = 0; } });
  stage.addEventListener('scroll', () => { if (stage.scrollTop || stage.scrollLeft) { stage.scrollTop = 0; stage.scrollLeft = 0; } });

  // ---------------------------------------------------------------- board text
  function statusFor(id) {
    if (id === 'play') {
      if (!state.ready) return `LOADING ${Math.floor(state.progress * 100)}%`;
      return state.paused ? 'RESUME' : 'BOARDING';
    }
    if (id === 'spawn') return 'DEPARTING';
    if (state.panel === id) return 'AT PLATFORM';
    if (id === 'character' && !state.ready) return 'TRY IT NOW';
    return id === 'destinations' ? 'SELECT' : 'ON TIME';
  }
  function timeFor(r, t) {
    if (r.id === 'play' || r.id === 'spawn') return 'NOW';
    let m = t.h * 60 + t.m + r.offset;
    m %= 1440;
    return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
  }
  function wxTexts() {
    const i = state.info;
    const dest = i.weatherText ? `WEATHER · ${i.weatherText}` : 'WEATHER · —';
    const stat = i.tempText ? String(i.tempText).replace(/\s*\/\s*/g, '/').replace(/\s+/g, '') : 'LIVE';
    return { dest, stat };
  }
  let burstT = 0;
  function burst() { const t = performance.now(); if (t - burstT > 140) { burstT = t; sfx('flap'); } }

  function renderBoard(first = false) {
    const t = wlNow();
    ROWS.forEach((r, i) => {
      const f = rowFl[r.id];
      const d = first ? 350 + i * 170 : 0;
      f.time.set(timeFor(r, t), { delay: d });
      f.dest.set(r.dest, { delay: d + 60 });
      f.plat.set(r.plat, { delay: d + 520 });
      f.stat.set(statusFor(r.id), { delay: d + 560 });
    });
    const wx = wxTexts();
    const d1 = first ? 350 + ROWS.length * 170 : 0;
    infoFl.wx.time.set('LIVE', { delay: d1 });
    infoFl.wx.dest.set(wx.dest, { delay: d1 + 60 });
    infoFl.wx.stat.set(wx.stat, { delay: d1 + 560 });
    infoFl.tr.time.set('', { delay: d1 + 170 });
    infoFl.tr.dest.set('TRAINS FOUND', { delay: d1 + 230 });
    infoFl.tr.stat.set(`${state.found} OF ${state.total}`, { delay: d1 + 730 });
  }
  function setStatus(id) { rowFl[id].stat.set(statusFor(id), { stagger: 20 }); }

  // ---------------------------------------------------------------- behaviour
  function travel(id) {
    if (!state.ready) {
      // remember the choice; it departs when Play is pressed
      state.pendingTravel = id;
      closePanel(true);
      setText(footTxt, 'Destination booked. Departs when the line is ready.');
      sfx('click');
      return;
    }
    try { window.dispatchEvent(new CustomEvent('ui:travel', { detail: { id } })); } catch { /* ignore */ }
    firePlay();
  }
  function firePlay() {
    if (!state.ready) return;
    if (state.pendingTravel) {
      const id = state.pendingTravel; state.pendingTravel = null;
      try { window.dispatchEvent(new CustomEvent('ui:travel', { detail: { id } })); } catch { /* ignore */ }
    }
    sfx('click');
    for (const cb of playCbs) { try { cb(); } catch (e) { console.error(e); } }
  }
  function activate(id) {
    if (id === 'play') return firePlay();
    if (id === 'spawn') return travel('spawn');
    sfx('click');
    togglePanel(id);
  }

  function setProgress(frac, text) {
    if (state.ready) return;
    const p = clamp(+frac || 0, 0, 1);
    const prevPct = Math.floor(state.progress * 100);
    state.progress = Math.max(state.progress, p);
    const pct = Math.floor(state.progress * 100);
    rail.style.setProperty('--p', state.progress.toFixed(4));
    rowEls[0].setAttribute('aria-label', `Loading ${pct}%`);
    if (pct !== prevPct && state.revealed) setStatus('play');
    if (text) setText(footTxt, text);
  }

  function setReady() {
    if (state.ready) return;
    state.ready = true;
    rail.style.setProperty('--p', 1);
    rowEls[0].disabled = false;
    el.classList.add('is-ready');
    refreshPlay();
    if (state.revealed) setStatus('character');
    setText(footTxt, 'All aboard. Click anywhere or press Enter to board.');
    burst();
    if (state.open && !state.panel && (!document.activeElement || document.activeElement === document.body)) rowEls[0].focus({ preventScroll: true });
  }

  function refreshPlay() {
    el.classList.toggle('is-paused', state.paused);
    if (!state.ready) return;
    rowEls[0].setAttribute('aria-label', state.paused ? 'Resume' : 'Play');
    if (state.revealed) setStatus('play');
  }

  let closeTimer = 0;
  function show(paused = true) {
    const was = state.open;
    state.paused = !!paused;
    state.open = true;
    clearTimeout(closeTimer);
    el.hidden = false;
    el.inert = false;
    requestAnimationFrame(() => el.classList.add('is-open'));
    refreshPlay();
    startLoops();
    if (!was) { burst(); }
    setTimeout(() => { if (state.open && !state.panel) (state.ready ? rowEls[0] : rowEls[1]).focus({ preventScroll: true }); }, 30);
  }
  function hide() {
    state.open = false;
    closePanel(true);
    el.classList.remove('is-open');
    el.inert = true;
    if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
    closeTimer = setTimeout(() => { if (!state.open) el.hidden = true; }, 520);
    stopLoops();
  }

  function openPanel(id) {
    if (!panelEls[id] || state.panel === id) return;
    const prev = state.panel;
    if (prev) { panelEls[prev].classList.remove('is-open'); panelEls[prev].setAttribute('aria-hidden', 'true'); panelEls[prev].inert = true; }
    state.panel = id;
    bodies[id].sync();
    if (id === 'destinations') bodies[id].reveal();
    const p = panelEls[id];
    p.inert = false;
    p.setAttribute('aria-hidden', 'false');
    p.classList.add('is-open');
    el.classList.add('has-panel');
    rowEls.forEach((b) => {
      const on = b.dataset.id === id;
      b.classList.toggle('is-active', on);
      if (b.dataset.id !== 'play') b.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    if (prev) setStatus(prev);
    setStatus(id);
    burst();
    sfx('open');
    // focus the dialog itself (no visible ring); Tab moves into its controls
    setTimeout(() => { if (state.panel !== id) return; if (id === 'destinations') bodies[id].focusFirst(); else p.focus({ preventScroll: true }); }, 60);
  }
  function closePanel(silent) {
    const id = state.panel;
    if (!id) return false;
    state.panel = null;
    const p = panelEls[id];
    p.classList.remove('is-open');
    p.setAttribute('aria-hidden', 'true');
    p.inert = true;
    el.classList.remove('has-panel');
    rowEls.forEach((b) => { b.classList.remove('is-active'); if (b.dataset.id !== 'play') b.setAttribute('aria-expanded', 'false'); });
    setStatus(id);
    if (!silent) {
      sfx('close');
      rowEls.find((b) => b.dataset.id === id)?.focus({ preventScroll: true });
    }
    return true;
  }
  function togglePanel(id) { if (state.panel === id) closePanel(); else openPanel(id); }

  function handleEscape() {
    if (state.open && state.panel) { closePanel(); return true; }
    return false;
  }

  // keyboard navigation (only while the menu is open)
  el.addEventListener('keydown', (e) => {
    if (!state.open) return;
    if (state.panel) {
      // keep focus within the open panel with Tab
      if (e.key === 'Tab') {
        const p = panelEls[state.panel];
        const list = [...p.querySelectorAll('button, input:not([type=radio]), input[type=radio]:checked, [tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent !== null);
        if (!list.length) return;
        const i = list.indexOf(document.activeElement);
        if (e.shiftKey && (i <= 0)) { e.preventDefault(); list[list.length - 1].focus(); }
        else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus(); }
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const list = rowEls.filter((b) => !b.disabled && b.offsetParent !== null);
      let i = list.indexOf(document.activeElement);
      i = i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      list[i].focus({ preventScroll: true });
      e.preventDefault();
    }
  });
  // Enter with nothing focused boards the train once ready
  window.addEventListener('keydown', (e) => {
    if (!state.open || state.panel || e.key !== 'Enter' || e.repeat) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    firePlay();
  });
  // A click anywhere that isn't a control boards the train too (or closes an open panel first)
  el.addEventListener('click', (e) => {
    if (!state.open || e.button !== 0) return;
    if (e.target.closest?.('button, a, input, select, label, textarea, .pu-panel, .pu-ticket')) return;
    if (state.panel) { closePanel(); return; }
    firePlay();
  });

  // ---------------------------------------------------------------- live info
  function setInfo(info = {}) {
    Object.assign(state.info, info);
    if (typeof info.online === 'boolean') state.online = info.online;
    renderInfo();
  }
  function renderInfo() {
    const i = state.info;
    const wx = i.weatherText || '—';
    setText(tkWx, [wx, i.tempText].filter(Boolean).join(' · '));
    const kind = weatherKind(wx);
    if (tkWxIco._k !== kind) { tkWxIco._k = kind; tkWxIco.innerHTML = i.weatherText ? weatherIcon(kind) : ''; }
    tkStatus.classList.toggle('is-off', !state.online);
    setText(tkStatus.lastChild, state.online ? 'ONLINE' : 'OFFLINE');
    if (state.revealed) {
      const w = wxTexts();
      infoFl.wx.dest.set(w.dest);
      infoFl.wx.stat.set(w.stat);
    }
  }
  window.addEventListener('online', () => { if (typeof state.info.online !== 'boolean') { state.online = true; renderInfo(); } });
  window.addEventListener('offline', () => { if (typeof state.info.online !== 'boolean') { state.online = false; renderInfo(); } });

  let lastMinute = -1;
  function tickClock() {
    const t = wlNow();
    clockFl.set(`${pad2(t.h)}:${pad2(t.m)}:${pad2(t.s)}`, { stagger: 0, steps: 2 });
    if (state.info.timeText) { setText(tkTime, state.info.timeText); setText(tkZone, ''); }
    else { setText(tkTime, fmtClock(t.h, t.m, t.s)); setText(tkZone, wlZone()); }
    if (state.revealed && t.m !== lastMinute) {
      if (lastMinute >= 0) ROWS.forEach((r) => rowFl[r.id].time.set(timeFor(r, t)));
      lastMinute = t.m;
    }
    if (state.panel === 'settings') bodies.settings.tick?.();
  }

  function setCollectibles(found, total) {
    state.found = found; state.total = total;
    if (state.revealed) infoFl.tr.stat.set(`${found} OF ${total}`);
  }

  // ---------------------------------------------------------------- loops
  let clockInt = 0;
  function startLoops() { if (!clockInt) { tickClock(); clockInt = setInterval(tickClock, 1000); } }
  function stopLoops() { clearInterval(clockInt); clockInt = 0; }

  // fit the outlined "SIMULATOR" to the width of "PURDUE" (tracking only; font size stays)
  const wordA = brand.querySelector('.pu-word-a'), wordB = brand.querySelector('.pu-word-b');
  let fitTries = 0;
  function fitWord() {
    const prevLs = wordB.style.letterSpacing, prevMr = wordB.style.marginRight;
    wordB.style.letterSpacing = '0px'; wordB.style.marginRight = '0px';
    const wa = wordA.getBoundingClientRect().width, wb = wordB.getBoundingClientRect().width;
    if (!wa || !wb) {
      wordB.style.letterSpacing = prevLs; wordB.style.marginRight = prevMr;
      if (fitTries++ < 20) setTimeout(fitWord, 200);
      return;
    }
    fitTries = 0;
    const ls = Math.max(0, (wa - wb) / (wordB.textContent.length - 1));
    wordB.style.letterSpacing = `${ls.toFixed(2)}px`;
    wordB.style.marginRight = `${(-ls).toFixed(2)}px`;
  }
  window.addEventListener('resize', fitWord);
  try { document.fonts?.ready.then(fitWord); document.fonts?.addEventListener?.('loadingdone', fitWord); } catch { /* no font API */ }
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = 0;
    new ResizeObserver((en) => { const w = Math.round(en[0].contentRect.width); if (w !== lastW) { lastW = w; fitWord(); } }).observe(wordA);
  }
  requestAnimationFrame(fitWord);

  // keep panels in sync with external setting changes (e.g. F toggles FPS)
  settings.onChange?.((k) => {
    if (!state.panel) return;
    if (k === 'character' && state.panel === 'character') bodies.character.sync();
    else if (state.panel === 'settings') bodies.settings.sync();
  });

  setInfo({});
  startLoops();
  // board rows flip in one after another
  requestAnimationFrame(() => {
    state.revealed = true;
    lastMinute = wlNow().m;
    renderBoard(true);
    setTimeout(burst, 350);
  });

  return {
    el, setProgress, setReady, show, hide, handleEscape, setInfo, setCollectibles,
    onPlay(cb) { if (typeof cb === 'function') playCbs.push(cb); },
    isOpen: () => state.open,
    panelOpen: () => !!state.panel,
    openPanel, closePanel,
    setDestinations(list) { bodies.destinations.setList(list); },
  };
}
