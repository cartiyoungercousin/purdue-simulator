// Title / pause screen: the wall above a dorm desk. Felt pennants are the menu, a ticket stub has the weather, a sticky
// note passes on advice, and the Boilermaker Special pulls the loading bar along the bottom of the live campus.
import { h, setText, wlNow, wlZone, fmtClock, clamp } from './dom.js';
import { TRAIN_ICON, ICONS, weatherIcon, weatherKind } from './icons.js';
import { buildSettingsPanel, buildControlsPanel } from './panels.js';
import { buildCharacterPanel } from './character.js';
import { buildDestinationsBoard } from './destinations.js';
import { landingKeyStrip } from './guides.js';
import { sheet, spotterCard, felt } from './sheet.js';
import { NOTES } from './lore.js';

export const DEST_SHEET = { icon: 'signpost', tone: 'green', title: 'Wish you were here', sub: 'Pick a postcard and you’re there. Or look up any building or street.' };
const ROWS = [
  { id: 'play', icon: 'tower', tone: 'gold', name: 'Walk onto campus', note: 'starts at the Bell Tower' },
  { id: 'spawn', icon: 'bell', tone: 'cream', name: 'Back to the Bell Tower', note: 'got lost? happens to everyone' },
  { id: 'character', icon: 'jacket', tone: 'black', name: 'Get dressed', note: 'hats, hoodies, the good sneakers', title: 'Get dressed', sub: 'Nobody’s judging. It’s an 8:30.' },
  { id: 'destinations', name: 'Pick a postcard', note: 'jump straight to a favorite spot', ...DEST_SHEET },
  { id: 'settings', icon: 'wrench', tone: 'blue', name: 'Settings', note: 'picture, sound, seasons, clock', title: 'Settings', sub: 'Turn the knobs. Nothing here can break campus.' },
  { id: 'controls', icon: 'keys', tone: 'cream', name: 'How to get around', note: 'every key on one page', title: 'How to get around', sub: 'Point at a line and its keys light up.' },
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

/** The big one: letters shrink toward the tip, the way real pennants are lettered. */
function bigPennant() {
  const S = [150, 137, 125, 113, 101, 90];
  let x = 122, letters = '';
  'PURDUE'.split('').forEach((ch, i) => {
    const s = S[i], t = `x="${x.toFixed(1)}" y="${(127 + s * 0.35).toFixed(1)}" font-size="${s}"`;
    letters += `<text ${t} fill="#000" opacity=".5" transform="translate(4 6)">${ch}</text><text ${t} fill="#7c5f2a" stroke="#7c5f2a" stroke-width="7" stroke-linejoin="round">${ch}</text><text ${t} fill="#e0c896">${ch}</text><text ${t} fill="none" stroke="#a5834a" stroke-width="1.4" stroke-dasharray="5 4">${ch}</text>`;
    x += s * 0.8 + 4;
  });
  return `<svg viewBox="0 0 880 262" role="img" aria-label="Purdue Simulator">
    <defs><filter id="pu-wool" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".55 .4" numOctaves="3" seed="18"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .96  0 0 0 0 .88  0 0 0 -1.5 .85"/><feComposite in2="SourceGraphic" operator="in"/></filter></defs>
    <path d="M20 14 L868 104 Q876 126 868 148 L20 242 Z" fill="#1f1b18"/>
    <path d="M20 14 L868 104 Q876 126 868 148 L20 242 Z" fill="#fff" filter="url(#pu-wool)" opacity=".17"/>
    <path d="M112 34 L852 112 V140 L112 222" fill="none" stroke="#cfb991" stroke-width="2.6" stroke-dasharray="11 7" stroke-linecap="round"/>
    <path d="M20 14 L98 22.3 V233.3 L20 242 Z" fill="#cfb991"/><path d="M20 14 L98 22.3 V233.3 L20 242 Z" fill="#000" filter="url(#pu-wool)" opacity=".3"/>
    <path d="M28 23 L90 29.5 M28 233 L90 226" stroke="#6d5326" stroke-width="2" stroke-dasharray="8 5" stroke-linecap="round"/>
    <path d="M20 50 q-16 2-14 14 M20 206 q-16-2-14-14" stroke="#cfb991" stroke-width="7" fill="none" stroke-linecap="round"/>
    <text transform="translate(72 128) rotate(-90)" text-anchor="middle" font-family="Graduate, Rockwell, serif" font-size="35" fill="#2a231b" textLength="150">1869</text>
    <g font-family="Graduate, Rockwell, 'Courier New', serif">${letters}</g></svg>
    <span class="pu-brand-sew">Simulator</span>`;
}

export function createMenu({ settings, QUALITY, DEFAULTS }) {
  const state = { ready: false, paused: false, open: true, panel: null, progress: 0, info: {}, online: navigator.onLine !== false, pendingTravel: null };
  const playCbs = [];

  // ---------------------------------------------------------------- backdrop: a photo of campus until the real one is up
  const atmo = h('div', { class: 'pu-atmo', 'aria-hidden': 'true' }, h('div', { class: 'pu-photo' }), h('div', { class: 'pu-shade' }));

  const brand = h('header', { class: 'pu-brand' },
    h('h1', { class: 'pu-brand-pennant', html: bigPennant() }),
    h('p', { class: 'pu-brand-tag', text: 'Every hall, lawn and shortcut in West Lafayette, at full size. Go for a walk.' }));

  // ---------------------------------------------------------------- pennants
  const rowEls = [], names = {}, notes = {};
  for (const r of ROWS) {
    const btn = h('button', {
      class: `pu-pen pu-pen-${r.id} tone-${r.tone}`, type: 'button', dataset: { id: r.id }, 'aria-label': r.name,
      onclick: () => activate(r.id), onmouseenter: () => { if (!btn.disabled) sfxHover(); }, onfocus: () => sfxHover(),
    },
    h('span', { class: 'pu-pen-slip' }, notes[r.id] = h('span', { text: r.note })),
    felt(r.id === 'play' ? 22 : 25),
    h('span', { class: 'pu-patch', html: ICONS[r.icon] }),
    names[r.id] = h('span', { class: 'pu-pen-name', text: r.name }));
    if (r.id === 'play') btn.disabled = true;
    rowEls.push(btn);
  }
  const nav = h('nav', { class: 'pu-pens', 'aria-label': 'Main menu' }, rowEls);

  // ---------------------------------------------------------------- railway along the bottom
  const loco = h('span', { class: 'pu-loco' }, h('i', { class: 'pu-puff a' }), h('i', { class: 'pu-puff b' }), h('i', { class: 'pu-puff c' }), h('span', { html: TRAIN_ICON }));
  const footTxt = h('span', { class: 'pu-foot-txt', 'aria-live': 'polite', text: 'Unrolling the map' });
  const rail = h('div', { class: 'pu-rail', 'aria-hidden': 'true' }, h('div', { class: 'pu-rail-bed' }), h('div', { class: 'pu-rail-run' }, loco));
  const foot = h('footer', { class: 'pu-foot' }, h('div', { class: 'pu-foot-line' }, footTxt, landingKeyStrip()), rail);

  // ---------------------------------------------------------------- right side: sticky note, punch card, ticket
  const tkPlace = h('div', { class: 'pu-tk-place', text: 'Out there tonight' });
  const tkTime = h('b'), tkZone = h('small'), tkWx = h('b'), tkWxIco = h('span', { class: 'pu-tk-ico' });
  const tkStatus = h('span', { class: 'pu-online' }, h('i'), h('span'));
  const now = wlNow();
  const ticket = h('div', { class: 'pu-ticket', 'aria-label': 'West Lafayette right now' },
    h('div', { class: 'pu-tk-stub', 'aria-hidden': 'true' }, [['Sec', '18'], ['Row', '6'], ['Seat', '9']].map(([a, b]) => h('span', null, h('small', { text: a }), h('b', { text: b })))),
    h('div', { class: 'pu-tk-main' },
      h('div', { class: 'pu-tk-top' }, tkWxIco, h('div', null, tkPlace, tkWx)),
      h('div', { class: 'pu-tk-row' }, h('span', null, tkTime, ' ', tkZone), h('span', { text: `${+now.mo}/${+now.d}/${now.y}` }), tkStatus)));
  const noteT = h('b'), noteB = h('span');
  const sticky = h('button', { class: 'pu-sticky', type: 'button', 'aria-label': 'Next note', onclick: () => { nextNote(); sfx('map'); } },
    h('i', { class: 'pu-pin', 'aria-hidden': 'true', dataset: { c: 1 } }), noteT, noteB, h('small', { text: 'next note' }));
  let noteI = Math.floor(Math.random() * NOTES.length);
  function nextNote() { noteI = (noteI + 1) % NOTES.length; setText(noteT, NOTES[noteI][0]); setText(noteB, NOTES[noteI][1]); }
  nextNote();
  const spot = spotterCard('is-big');
  const aside = h('aside', { class: 'pu-aside' }, sticky, spot.el, ticket);

  // ---------------------------------------------------------------- panels
  const builders = {
    character: () => buildCharacterPanel(settings),
    settings: () => buildSettingsPanel(settings, QUALITY, DEFAULTS),
    controls: () => buildControlsPanel(),
    destinations: () => buildDestinationsBoard({ onPick: (id) => travel(id), onHover: sfxHover, onGo: () => sfx('click') }),
  };
  const bodies = {}, panelEls = {};
  const panelHost = h('div', { class: 'pu-panelhost' });
  for (const r of ROWS.filter((x) => builders[x.id])) {
    const body = builders[r.id]();
    bodies[r.id] = body;
    const p = sheet({ cls: `pu-panel pu-panel-${r.id}`, icon: r.icon, title: r.title, sub: r.sub, body: body.el, tone: r.tone, onClose: () => closePanel() });
    p.setAttribute('aria-hidden', 'true'); p.dataset.panel = r.id; p.inert = true;
    panelEls[r.id] = p;
    panelHost.append(p);
  }
  // one 'toggle' sound for any control change inside the panels
  panelHost.addEventListener('change', (e) => { if (e.target.matches('input[type=radio], input[type=checkbox], input[type=color]')) sfx('toggle'); });

  const stage = h('div', { class: 'pu-stage' }, brand, nav, aside, foot, panelHost);
  const el = h('div', { class: 'pu-menu is-open', role: 'dialog', 'aria-label': 'Purdue Simulator main menu' }, atmo, stage);
  // the menu is a fixed composition: never let focus()/scrollIntoView shift it
  for (const s of [el, stage]) s.addEventListener('scroll', () => { if (s.scrollTop || s.scrollLeft) { s.scrollTop = 0; s.scrollLeft = 0; } });

  // ---------------------------------------------------------------- behaviour
  function refreshPlay() {
    el.classList.toggle('is-paused', state.paused);
    const pct = Math.floor(state.progress * 100);
    setText(names.play, !state.ready ? 'Building campus' : state.paused ? 'Keep walking' : 'Walk onto campus');
    setText(notes.play, !state.ready ? `${pct}% there` : state.paused ? 'right where you left off' : 'starts at the Bell Tower');
    rowEls[0].setAttribute('aria-label', !state.ready ? `Loading ${pct}%` : state.paused ? 'Resume' : 'Play');
  }
  function travel(id) {
    if (!state.ready) {
      // remember the choice; it departs when Play is pressed
      state.pendingTravel = id;
      closePanel(true);
      setText(footTxt, 'Postcard’s in your pocket. We’ll go there as soon as campus is up');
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
    const before = Math.floor(state.progress * 100);
    state.progress = Math.max(state.progress, clamp(+frac || 0, 0, 1));
    rail.style.setProperty('--p', state.progress.toFixed(4));
    if (Math.floor(state.progress * 100) !== before) refreshPlay();
    if (text && !state.pendingTravel) setText(footTxt, text);
  }

  function setReady() {
    if (state.ready) return;
    state.ready = true;
    rail.style.setProperty('--p', 1);
    rowEls[0].disabled = false;
    el.classList.add('is-ready');
    refreshPlay();
    if (!state.pendingTravel) setText(footTxt, matchMedia('(pointer: coarse)').matches ? 'All aboard! Tap anywhere to start' : 'All aboard! Click anywhere, or press Enter');
    sfx('flap');
    if (state.open && !state.panel && (!document.activeElement || document.activeElement === document.body)) rowEls[0].focus({ preventScroll: true });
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
    if (paused) setText(footTxt, 'Take your time. Campus will wait');
    startLoops();
    if (!was) { nextNote(); sfx('flap'); }
    setTimeout(() => { if (state.open && !state.panel) (state.ready ? rowEls[0] : rowEls[2]).focus({ preventScroll: true }); }, 30);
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

  function setPanelOpen(id, on) {
    const p = panelEls[id];
    p.classList.toggle('is-open', on);
    p.setAttribute('aria-hidden', on ? 'false' : 'true');
    p.inert = !on;
  }
  function openPanel(id) {
    if (!panelEls[id] || state.panel === id) return;
    if (state.panel) setPanelOpen(state.panel, false);
    state.panel = id;
    bodies[id].sync();
    if (id === 'destinations') bodies[id].reveal();
    setPanelOpen(id, true);
    el.classList.add('has-panel');
    rowEls.forEach((b) => {
      const on = b.dataset.id === id;
      b.classList.toggle('is-active', on);
      if (b.dataset.id !== 'play') b.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    sfx('open');
    // focus the dialog itself (no visible ring); Tab moves into its controls
    setTimeout(() => { if (state.panel !== id) return; if (id === 'destinations') bodies[id].focusFirst(); else panelEls[id].focus({ preventScroll: true }); }, 60);
  }
  function closePanel(silent) {
    const id = state.panel;
    if (!id) return false;
    state.panel = null;
    setPanelOpen(id, false);
    el.classList.remove('has-panel');
    rowEls.forEach((b) => { b.classList.remove('is-active'); if (b.dataset.id !== 'play') b.setAttribute('aria-expanded', 'false'); });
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
    if (e.target.closest?.('button, a, input, select, label, textarea, .pu-panel, .pu-ticket, .pu-spot')) return;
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
    const i = state.info, wx = i.weatherText || '';
    setText(tkWx, wx ? [wx, i.tempText].filter(Boolean).join(', ') : 'Looking out the window');
    const kind = wx ? weatherKind(wx) : 'live';
    if (tkWxIco._k !== kind) { tkWxIco._k = kind; tkWxIco.innerHTML = weatherIcon(kind); }
    // the ticket describes the campus you're about to walk into; it only says "live" when clock and weather both are
    setText(tkPlace, i.live ? 'Right now on campus' : i.night ? 'Out there tonight' : 'Out there today');
    tkStatus.style.visibility = i.live ? '' : 'hidden';
    tkStatus.classList.toggle('is-off', !state.online);
    setText(tkStatus.lastChild, state.online ? 'live' : 'offline');
  }
  window.addEventListener('online', () => { if (typeof state.info.online !== 'boolean') { state.online = true; renderInfo(); } });
  window.addEventListener('offline', () => { if (typeof state.info.online !== 'boolean') { state.online = false; renderInfo(); } });

  let clockInt = 0, ticks = 0;
  function tickClock() {
    const t = wlNow();
    if (state.info.timeText) { setText(tkTime, state.info.timeText); setText(tkZone, ''); }
    else { setText(tkTime, fmtClock(t.h, t.m)); setText(tkZone, wlZone()); }
    if (state.panel === 'settings') bodies.settings.tick?.();
    if (++ticks % 14 === 0 && !state.panel) nextNote();
  }
  function startLoops() { if (!clockInt) { tickClock(); clockInt = setInterval(tickClock, 1000); } }
  function stopLoops() { clearInterval(clockInt); clockInt = 0; }

  // keep panels in sync with external setting changes (e.g. F toggles FPS)
  settings.onChange?.((k) => {
    if (!state.panel) return;
    if (k === 'character' && state.panel === 'character') bodies.character.sync();
    else if (state.panel === 'settings') bodies.settings.sync();
  });

  spot.set(0, 12);
  refreshPlay();
  setInfo({});
  startLoops();

  return {
    el, setProgress, setReady, show, hide, handleEscape, setInfo,
    setCollectibles: (found, total) => spot.set(found, total),
    onPlay(cb) { if (typeof cb === 'function') playCbs.push(cb); },
    isOpen: () => state.open,
    panelOpen: () => !!state.panel,
    openPanel, closePanel,
    setDestinations(list) { bodies.destinations.setList(list); },
  };
}
