// Main menu: blueprint drawing sheet with title, play button, menu items, panels and title block.
import { h, s, setText, wlNow, wlZone, fmtClock, clamp, prefersReducedMotion } from './dom.js';
import { bellTowerSVG, setBellClock } from './bellTowerSvg.js';
import { TRAIN_ICON, NORTH_ARROW, CLOSE_ICON, ARROW_RIGHT, weatherIcon, weatherKind } from './icons.js';
import { buildSettingsPanel, buildControlsPanel } from './panels.js';
import { buildCharacterPanel } from './character.js';

const PANELS = [
  { id: 'character', n: 1, label: 'Customize character', title: 'Customize Character', sub: 'FIGURE & FINISHES' },
  { id: 'settings', n: 2, label: 'Settings', title: 'Settings', sub: 'GRAPHICS · CAMERA · ENVIRONMENT' },
  { id: 'controls', n: 3, label: 'Controls', title: 'Controls', sub: 'KEYBOARD & MOUSE' },
];

function sheetBorder() {
  const cols = (cls) => h('div', { class: `pu-zone pu-zone-x ${cls}` }, Array.from({ length: 12 }, (_, i) => h('span', { text: String(i + 1) })));
  const rows = (cls) => h('div', { class: `pu-zone pu-zone-y ${cls}` }, 'ABCDEFGH'.split('').map((c) => h('span', { text: c })));
  return h('div', { class: 'pu-sheet', 'aria-hidden': 'true' },
    h('div', { class: 'pu-frame-o' }), h('div', { class: 'pu-frame-i' }),
    cols('top'), cols('bottom'), rows('left'), rows('right'),
    ...['tl', 'tr', 'bl', 'br'].map((c) => h('i', { class: `pu-crop ${c}` })),
    h('div', { class: 'pu-edge-note left', text: 'PURDUE SIMULATOR · CAMPUS SITE MODEL · ISSUED FOR CONSTRUCTION' }),
    h('div', { class: 'pu-edge-note right', text: 'BOILER UP · HAMMER DOWN · EST. 1869' }));
}

function bubble(top, bottom, cls = '') {
  return h('div', { class: `pu-bubble ${cls}` }, h('span', { text: top }), h('span', { text: bottom }));
}

export function createMenu({ settings, QUALITY, DEFAULTS }) {
  const reduce = prefersReducedMotion();
  const state = { ready: false, paused: false, open: true, panel: null, progress: 0, info: {}, online: navigator.onLine !== false, found: 0, total: 12 };
  const playCbs = [];

  // ---- background
  const grid = h('div', { class: 'pu-grid' });
  const bg = h('div', { class: 'pu-bg', 'aria-hidden': 'true' }, grid, h('div', { class: 'pu-grain' }), h('div', { class: 'pu-vignette' }));

  // ---- top bar
  const counterNum = h('b', { text: '0' });
  const counterTot = h('span', { text: '12' });
  const pips = h('div', { class: 'pu-pips' }, Array.from({ length: 12 }, () => h('i')));
  const counter = h('div', { class: 'pu-counter', title: 'Boilermaker Special replicas found' },
    h('span', { class: 'pu-counter-ico', html: TRAIN_ICON }),
    h('div', null, h('div', { class: 'pu-counter-row' }, h('span', { class: 'pu-counter-lbl', text: 'TRAINS' }), h('span', { class: 'pu-counter-val' }, counterNum, '/', counterTot)), pips));
  const topbar = h('header', { class: 'pu-top' },
    h('div', { class: 'pu-north-block' }, h('span', { html: NORTH_ARROW }),
      h('div', null, h('div', { class: 'pu-coords', text: '40.4237° N   86.9212° W' }), h('div', { class: 'pu-coords-sub', text: 'WGS 84 · TIPPECANOE CO., INDIANA' }))),
    counter);

  // ---- left column
  const title = h('h1', { class: 'pu-title' }, h('span', { class: 'pu-title-a', text: 'PURDUE' }), h('span', { class: 'pu-title-b', text: 'SIMULATOR' }));
  const playLabel = h('span', { class: 'pu-play-label', text: 'LOADING' });
  const playPct = h('span', { class: 'pu-play-pct', text: '0%' });
  const play = h('button', { class: 'pu-play', type: 'button', disabled: true, 'aria-label': 'Loading', onclick: () => firePlay() },
    h('span', { class: 'pu-play-fill' }),
    playLabel, playPct, h('span', { class: 'pu-play-arrow', html: ARROW_RIGHT }));
  const hair = h('div', { class: 'pu-hair' }, h('i'));
  const status = h('div', { class: 'pu-status' }, h('span', { class: 'pu-status-txt', text: 'Surveying site…' }), h('span', { class: 'pu-status-key', text: '' }));
  const statusTxt = status.firstChild, statusKey = status.lastChild;
  const navBtns = PANELS.map((p) => h('button', { class: 'pu-item', type: 'button', dataset: { panel: p.id }, onclick: () => togglePanel(p.id) },
    h('span', { class: 'pu-item-num', text: String(p.n).padStart(2, '0') }),
    h('span', { class: 'pu-item-lbl', text: p.label }),
    h('span', { class: 'pu-item-ref', text: `DET. ${p.n}` })));
  const nav = h('nav', { class: 'pu-nav', 'aria-label': 'Main menu' }, navBtns);
  const pausedTag = h('div', { class: 'pu-paused' }, h('i'), 'SESSION PAUSED');
  const left = h('section', { class: 'pu-left' },
    h('div', { class: 'pu-eyebrow' }, h('span', { text: 'A WALKABLE 1:1 SITE MODEL' }), pausedTag),
    title,
    h('p', { class: 'pu-tagline', html: 'West Lafayette campus, surveyed and rebuilt at full scale — every hall, lawn and footpath.' }),
    h('div', { class: 'pu-play-wrap' }, play, hair, status),
    nav);

  // ---- drawing
  const drawing = h('figure', { class: 'pu-drawing', html: bellTowerSVG() });
  const svgRoot = drawing.querySelector('svg');
  if (!reduce) drawing.classList.add('is-drawing');
  else drawing.classList.add('is-drawn');
  setTimeout(() => { drawing.classList.remove('is-drawing'); drawing.classList.add('is-drawn'); }, reduce ? 0 : 3600);

  // ---- panels
  const builders = {
    character: () => buildCharacterPanel(settings),
    settings: () => buildSettingsPanel(settings, QUALITY, DEFAULTS),
    controls: () => buildControlsPanel(),
  };
  const bodies = {};
  const panelEls = {};
  const panelHost = h('div', { class: 'pu-panelhost' });
  for (const p of PANELS) {
    const body = builders[p.id]();
    bodies[p.id] = body;
    const el = h('section', { class: `pu-panel pu-panel-${p.id}`, role: 'dialog', 'aria-label': p.title, 'aria-hidden': 'true', dataset: { panel: p.id } },
      h('header', { class: 'pu-panel-head' },
        bubble(String(p.n), 'A-101'),
        h('div', { class: 'pu-panel-titles' }, h('h2', { text: p.title }), h('div', { class: 'pu-panel-sub', text: `DETAIL ${p.n} / A-101 · ${p.sub}` })),
        h('button', { class: 'pu-panel-close', type: 'button', 'aria-label': 'Close panel', onclick: () => closePanel(), html: `${CLOSE_ICON}<span>ESC</span>` })),
      h('div', { class: 'pu-panel-body' }, body.el));
    el.inert = true;
    el.tabIndex = -1;
    panelEls[p.id] = el;
    panelHost.append(el);
  }
  const leader = s('svg', { class: 'pu-leader', 'aria-hidden': 'true' }, s('path', { d: '' }), s('circle', { r: '3' }));

  // ---- title block
  const tbTime = h('span', { class: 'pu-tb-v' });
  const tbZone = h('small');
  const tbWx = h('span', { class: 'pu-tb-v' });
  const tbWxIco = h('span', { class: 'pu-tb-ico' });
  const tbStatus = h('span', { class: 'pu-tb-v pu-online' }, h('i'), h('span'));
  const now = wlNow();
  const cell = (label, value, cls = '') => h('div', { class: `pu-tb-cell ${cls}` }, h('span', { class: 'pu-tb-k', text: label }), value);
  const titleBlock = h('div', { class: 'pu-tb' },
    h('div', { class: 'pu-tb-head' },
      h('div', { class: 'pu-tb-mark', 'aria-hidden': 'true', text: 'P' }),
      h('div', null, h('div', { class: 'pu-tb-org', text: 'PURDUE UNIVERSITY — WEST LAFAYETTE, IN' }), h('div', { class: 'pu-tb-proj', text: 'PROJECT: PURDUE SIMULATOR · CAMPUS SITE MODEL' }))),
    h('div', { class: 'pu-tb-row pu-tb-meta' },
      cell('SHEET', h('span', { class: 'pu-tb-v pu-tb-big', text: 'A-101' })),
      cell('SCALE', h('span', { class: 'pu-tb-v', text: '1:1' })),
      cell('DRAWN', h('span', { class: 'pu-tb-v', text: 'BOILERMAKER' })),
      cell('DATE', h('span', { class: 'pu-tb-v', text: `${now.y}-${now.mo}-${now.d}` })),
      cell('REV.', h('span', { class: 'pu-tb-v', text: '04' }))));
  const infoBlock = h('div', { class: 'pu-info', 'aria-label': 'West Lafayette conditions' },
    h('div', { class: 'pu-info-head' }, h('span', { text: 'SITE CONDITIONS' }), h('span', { text: 'WEST LAFAYETTE' })),
    cell('LOCAL TIME', h('span', { class: 'pu-tb-v' }, tbTime, ' ', tbZone), 'pu-info-row'),
    cell('WEATHER', h('span', { class: 'pu-tb-v' }, tbWxIco, tbWx), 'pu-info-row'),
    cell('STATUS', tbStatus, 'pu-info-row'));

  const content = h('div', { class: 'pu-content' }, topbar, left, drawing, titleBlock, infoBlock, panelHost, leader);
  const el = h('div', { class: 'pu-menu is-open', role: 'dialog', 'aria-label': 'Purdue Simulator main menu' }, bg, sheetBorder(), content);
  // the sheet is a fixed drawing: never let focus()/scrollIntoView shift it
  el.addEventListener('scroll', () => { if (el.scrollTop || el.scrollLeft) { el.scrollTop = 0; el.scrollLeft = 0; } });
  content.addEventListener('scroll', () => { if (content.scrollTop) content.scrollTop = 0; });

  // ------------------------------------------------------------------ behaviour
  function firePlay() {
    if (!state.ready) return;
    for (const cb of playCbs) { try { cb(); } catch (e) { console.error(e); } }
  }

  function setProgress(frac, text) {
    if (state.ready) return;
    const p = clamp(+frac || 0, 0, 1);
    state.progress = Math.max(state.progress, p);
    const pct = Math.floor(state.progress * 100);
    setText(playPct, `${pct}%`);
    play.style.setProperty('--p', state.progress.toFixed(4));
    hair.style.setProperty('--p', state.progress.toFixed(4));
    play.setAttribute('aria-label', `Loading ${pct}%`);
    if (text) setText(statusTxt, text);
  }

  function setReady() {
    state.ready = true;
    play.disabled = false;
    play.classList.add('is-ready');
    hair.style.setProperty('--p', 1);
    play.style.setProperty('--p', 1);
    el.classList.add('is-ready');
    refreshPlay();
    setText(statusTxt, 'Site model ready');
    setText(statusKey, 'ENTER ↵');
    if (state.open && !state.panel && (!document.activeElement || document.activeElement === document.body)) play.focus({ preventScroll: true });
  }

  function refreshPlay() {
    if (!state.ready) return;
    const t = state.paused ? 'RESUME' : 'PLAY';
    setText(playLabel, t);
    setText(playPct, '');
    play.setAttribute('aria-label', t);
    el.classList.toggle('is-paused', state.paused);
  }

  let closeTimer = 0;
  function show(paused = true) {
    state.paused = !!paused;
    state.open = true;
    clearTimeout(closeTimer);
    el.hidden = false;
    el.inert = false;
    requestAnimationFrame(() => el.classList.add('is-open'));
    refreshPlay();
    startLoops();
    setTimeout(() => { if (state.open && !state.panel) play.focus({ preventScroll: true }); }, 30);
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
    if (state.panel === id) return;
    const prev = state.panel;
    if (prev) { panelEls[prev].classList.remove('is-open'); panelEls[prev].setAttribute('aria-hidden', 'true'); panelEls[prev].inert = true; }
    state.panel = id;
    bodies[id].sync();
    const p = panelEls[id];
    p.inert = false;
    p.setAttribute('aria-hidden', 'false');
    p.classList.remove('is-open');
    void p.offsetWidth;
    p.classList.add('is-open');
    el.classList.add('has-panel');
    navBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.panel === id));
    navBtns.forEach((b) => b.setAttribute('aria-expanded', b.dataset.panel === id ? 'true' : 'false'));
    requestAnimationFrame(drawLeader);
    // focus the dialog itself (no visible ring); Tab moves into its controls
    setTimeout(() => { if (state.panel === id) p.focus({ preventScroll: true }); }, 60);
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
    navBtns.forEach((b) => { b.classList.remove('is-active'); b.setAttribute('aria-expanded', 'false'); });
    leader.classList.remove('is-on');
    if (!silent) navBtns.find((b) => b.dataset.panel === id)?.focus({ preventScroll: true });
    return true;
  }
  function togglePanel(id) { if (state.panel === id) closePanel(); else openPanel(id); }

  function drawLeader() {
    if (!state.panel) return;
    const btn = navBtns.find((b) => b.dataset.panel === state.panel);
    const p = panelEls[state.panel];
    const cr = content.getBoundingClientRect();
    const br = btn.querySelector('.pu-item-lbl').getBoundingClientRect();
    const pr = p.getBoundingClientRect();
    if (pr.left - br.right < 30 || getComputedStyle(drawing).display === 'none') { leader.classList.remove('is-on'); return; }
    const x0 = br.right - cr.left + 14, y0 = br.top + br.height / 2 - cr.top;
    const x2 = pr.left - cr.left, y2 = pr.top - cr.top + 34;
    const xm = x0 + Math.max(20, (x2 - x0) * 0.45);
    const path = leader.querySelector('path'), dot = leader.querySelector('circle');
    path.setAttribute('d', `M${x0} ${y0} H${xm} L${xm + Math.abs(y2 - y0) * 0.0} ${y2} H${x2}`);
    path.setAttribute('pathLength', '1');
    dot.setAttribute('cx', x0); dot.setAttribute('cy', y0);
    leader.classList.remove('is-on'); void leader.getBoundingClientRect();
    leader.classList.add('is-on');
  }

  function handleEscape() {
    if (state.open && state.panel) { closePanel(); return true; }
    return false;
  }

  // keyboard navigation (only while the menu is open)
  const focusables = () => [play, ...navBtns].filter((b) => !b.disabled);
  el.addEventListener('keydown', (e) => {
    if (!state.open) return;
    const tag = (e.target.tagName || '').toLowerCase();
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
      const list = focusables();
      let i = list.indexOf(document.activeElement);
      i = i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      list[i].focus();
      e.preventDefault();
    } else if (e.key === 'Enter' && tag !== 'button' && tag !== 'input') {
      firePlay();
    }
  });
  // Enter anywhere (focus on body) starts the game once ready
  window.addEventListener('keydown', (e) => {
    if (!state.open || state.panel || e.key !== 'Enter' || e.repeat) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    firePlay();
  });

  // ------------------------------------------------------------------ live info
  function setInfo(info = {}) {
    Object.assign(state.info, info);
    if (typeof info.online === 'boolean') state.online = info.online;
    renderInfo();
  }
  function renderInfo() {
    const i = state.info;
    const wx = i.weatherText || '—';
    const txt = [wx, i.tempText].filter(Boolean).join(' · ');
    setText(tbWx, txt);
    const kind = weatherKind(wx);
    if (tbWxIco._k !== kind) { tbWxIco._k = kind; tbWxIco.innerHTML = i.weatherText ? weatherIcon(kind) : ''; }
    tbStatus.classList.toggle('is-off', !state.online);
    setText(tbStatus.lastChild, state.online ? 'ONLINE' : 'OFFLINE');
  }
  window.addEventListener('online', () => { if (typeof state.info.online !== 'boolean') { state.online = true; renderInfo(); } });
  window.addEventListener('offline', () => { if (typeof state.info.online !== 'boolean') { state.online = false; renderInfo(); } });

  function tickClock() {
    const t = wlNow();
    if (state.info.timeText) { setText(tbTime, state.info.timeText); setText(tbZone, ''); }
    else { setText(tbTime, fmtClock(t.h, t.m, t.s)); setText(tbZone, wlZone()); }
    setBellClock(svgRoot, t.h, t.m, t.s);
    if (state.panel === 'settings') bodies.settings.tick?.();
  }

  function setCollectibles(found, total) {
    state.found = found; state.total = total;
    setText(counterNum, String(found));
    setText(counterTot, String(total));
    const pipEls = pips.children;
    // rebuild pips if total changed
    if (pipEls.length !== total && total > 0 && total <= 40) {
      pips.replaceChildren(...Array.from({ length: total }, () => h('i')));
    }
    [...pips.children].forEach((p, i) => p.classList.toggle('on', i < found));
  }

  // ------------------------------------------------------------------ parallax + loops
  let clockInt = 0, raf = 0;
  const par = { tx: 0, ty: 0, x: 0, y: 0 };
  const onMove = (e) => {
    par.tx = (e.clientX / window.innerWidth - 0.5);
    par.ty = (e.clientY / window.innerHeight - 0.5);
  };
  // Only touches the DOM while the pointer-driven offset is still settling.
  // (Never set inherited custom properties here: that restarts the SVG draw-in animations.)
  function parallax() {
    const dx = par.tx - par.x, dy = par.ty - par.y;
    if (Math.abs(dx) > 0.0004 || Math.abs(dy) > 0.0004) {
      par.x += dx * 0.06;
      par.y += dy * 0.06;
      grid.style.transform = `translate3d(${(-par.x * 18).toFixed(2)}px, ${(-par.y * 14).toFixed(2)}px, 0)`;
      drawing.style.transform = `translate3d(${(par.x * 6).toFixed(2)}px, ${(par.y * 5).toFixed(2)}px, 0)`;
    }
    raf = requestAnimationFrame(parallax);
  }
  function startLoops() {
    if (!clockInt) { tickClock(); clockInt = setInterval(tickClock, 1000); }
    if (!reduce && !raf) { window.addEventListener('pointermove', onMove); raf = requestAnimationFrame(parallax); }
  }
  function stopLoops() {
    clearInterval(clockInt); clockInt = 0;
    cancelAnimationFrame(raf); raf = 0;
    window.removeEventListener('pointermove', onMove);
  }

  // fit "SIMULATOR" letter-spacing to the width of "PURDUE"
  const titleA = title.firstChild, titleB = title.lastChild;
  let fitRetry = 0;
  function fitTitle() {
    const prevLs = titleB.style.letterSpacing, prevMr = titleB.style.marginRight;
    titleB.style.letterSpacing = '0px';
    titleB.style.marginRight = '0px';
    const wa = titleA.getBoundingClientRect().width, wb = titleB.getBoundingClientRect().width;
    if (!wa || !wb) {
      titleB.style.letterSpacing = prevLs; titleB.style.marginRight = prevMr;
      if (fitRetry++ < 20) setTimeout(fitTitle, 200);
      return;
    }
    fitRetry = 0;
    const n = titleB.textContent.length;
    const ls = Math.max(0, (wa - wb) / (n - 1));
    titleB.style.letterSpacing = `${ls}px`;
    titleB.style.marginRight = `${-ls}px`;
  }
  const onResize = () => { fitTitle(); if (state.panel) drawLeader(); };
  window.addEventListener('resize', onResize);
  try {
    document.fonts?.ready.then(fitTitle);
    document.fonts?.addEventListener?.('loadingdone', fitTitle);
  } catch { /* no font loading API */ }
  // the serif web font swapping in changes PURDUE's width -> refit
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = 0;
    new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w !== lastW) { lastW = w; fitTitle(); }
    }).observe(titleA);
  }
  requestAnimationFrame(fitTitle);

  // keep panels in sync with external setting changes (e.g. F toggles FPS)
  settings.onChange?.((k) => {
    if (!state.panel) return;
    if (k === 'character' && state.panel === 'character') bodies.character.sync();
    else if (state.panel === 'settings') bodies.settings.sync();
  });

  setInfo({});
  startLoops();

  return {
    el, setProgress, setReady, show, hide, handleEscape, setInfo, setCollectibles,
    onPlay(cb) { if (typeof cb === 'function') playCbs.push(cb); },
    isOpen: () => state.open,
    panelOpen: () => !!state.panel,
    openPanel, closePanel,
  };
}
