// PURDUE SIMULATOR — UI entry. See ARCHITECTURE.md "UI API".
import { QUALITY, DEFAULTS } from '../core/settings.js';
import { donateTag } from './donate.js';
import { h } from './dom.js';
import { createMenu, sfx, sfxHover, DEST_SHEET } from './menu.js';
import { createHUD } from './hud.js';
import { Minimap, FullMap } from './minimap.js';
import { buildAirportModel, buildCampusModel, prerenderCampus } from './campusMap.js';
import { buildDestinationsBoard } from './destinations.js';
import { setSearchData } from './search.js';
import { buildConditions } from './conditions.js';
import { sheet } from './sheet.js';
import { installTextures } from './textures.js';
import { createControlsCard, createHintStrip } from './guides.js';

/** In-game overlay: a sheet of paper over the dimmed campus (postcards, weather). */
function overlayShell({ cls, icon, tone, title, sub, body, onClose }) {
  const card = sheet({ cls: 'pu-ovl-card', icon, tone, title, sub, body, onClose });
  const el = h('div', { class: `pu-ovl ${cls}`, 'aria-hidden': 'true' }, card);
  el.inert = true;
  // click on the dim backdrop closes
  el.addEventListener('pointerdown', (e) => { if (e.target === el) onClose(); });
  return { el, card };
}

/**
 * @param {{ settings: any, data?: any, mapKey?: boolean }} opts
 *   mapKey (default true): the UI listens for M / J / O itself while the HUD is visible.
 */
export function createUI({ settings, data = null, mapKey = true } = {}) {
  const root = document.getElementById('ui') || document.body.appendChild(h('div', { id: 'ui' }));
  root.classList.add('pu-root');
  document.body.append(donateTag());
  installTextures();

  const menu = createMenu({ settings, QUALITY, DEFAULTS });
  const minimap = new Minimap();
  const hud = createHUD(minimap.el);
  const mapCbs = [];
  const fullMap = new FullMap({ onClose: () => setOverlay(null) });

  // in-game overlays
  const destBoard = buildDestinationsBoard({
    onPick: (id) => {
      try { window.dispatchEvent(new CustomEvent('ui:travel', { detail: { id } })); } catch { /* ignore */ }
      sfx('click');
      setOverlay(null);
    },
    onHover: sfxHover,
    onGo: () => { sfx('click'); setOverlay(null); },
  });
  const destShell = overlayShell({ cls: 'pu-ovl-dest', ...DEST_SHEET, body: destBoard.el, onClose: () => setOverlay(null) });
  const cond = buildConditions(settings);
  const condShell = overlayShell({ cls: 'pu-ovl-cond', icon: 'eye', tone: 'blue', title: 'Out the window', sub: 'You get to pick the weather. Use it wisely.', body: cond.el, onClose: () => setOverlay(null) });
  condShell.el.addEventListener('change', (e) => { if (e.target.matches('input[type=radio], input[type=checkbox]')) sfx('toggle'); });
  condShell.el.addEventListener('click', (e) => { if (e.target.closest('.pu-chip')) sfx('toggle'); });

  const keysCard = createControlsCard({ onToggle: () => settings.set('cheatSheet', !(settings.get('cheatSheet') ?? false)) });
  hud.el.append(keysCard.el);
  const hints = createHintStrip();
  root.append(hud.el, hints.el, fullMap.el, destShell.el, condShell.el, menu.el);

  // ---------------------------------------------------------------- map data
  let model = null, pre = null, buildTimer = 0, campusData = null;
  function buildMaps() {
    clearTimeout(buildTimer); buildTimer = 0;
    if (!campusData || pre) return;
    try {
      model = buildCampusModel(campusData);
      pre = prerenderCampus(model);
      minimap.setMap(model, pre);
      fullMap.setMap(model, pre);
      const campus = model, tile = pre;
      fetch('data/airport.json').then((r) => r.json()).then((a) => { // the airfield joins the map as a second piece
        const air = buildAirportModel(a);
        tile.airport = prerenderCampus(air); campus.airport = air;
        campus.minx = Math.min(campus.minx, air.minx); campus.minz = Math.min(campus.minz, air.minz); campus.maxx = Math.max(campus.maxx, air.maxx); campus.maxz = Math.max(campus.maxz, air.maxz);
        campus.labels.push({ name: 'Purdue University Airport', code: 'KLAF', x: -1433, z: 1254, area: 9000, lm: true }, ...air.labels);
        minimap.setMap(campus, tile);
      }).catch(() => { /* campus map alone is fine */ });
    } catch (e) {
      console.warn('[ui] map build failed', e);
    }
  }
  function setData(d) {
    try { setSearchData(d); } catch (e) { console.warn('[search]', e); }
    if (!d || d === campusData) return;
    campusData = d; model = null; pre = null;
    // build when the main thread is idle (or on first need)
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
    buildTimer = 1;
    idle(() => { if (buildTimer) buildMaps(); }, { timeout: 2500 });
  }
  if (data) setData(data);

  // ---------------------------------------------------------------- settings -> HUD
  let firstPerson = settings.get('camera') === 'first';
  const applySettings = () => {
    hud.setMinimapVisible(!!settings.get('showMinimap'));
    hud.setLabelsVisible(settings.get('showLabels') !== false);
    hud.setFpsVisible(!!settings.get('showFps'));
    hud.setCrosshair(firstPerson);
    keysCard.setShown(settings.get('cheatSheet') ?? false);
  };
  settings.onChange?.((k, v) => {
    if (k === 'camera') firstPerson = v === 'first';
    applySettings();
    if (k === 'weather' || k === 'season' || k === 'timeMode' || k === 'fixedHour' || k === 'timeSpeed') cond.sync();
  });
  applySettings();
  hud.setGadget({ active: 'walk', fuel: 1, flying: false });

  // ---------------------------------------------------------------- state
  let menuOpen = true;
  let collectibles = [];
  let lastHour = NaN;
  let firstPlay = true;
  const player = { x: 0, z: 0, heading: 0 };
  root.classList.add('is-menu');

  // ---------------------------------------------------------------- overlays (map / destinations / conditions)
  let current = null; // 'map' | 'dest' | 'cond' | null
  const OVL = {
    map: {
      show() {
        if (!pre && campusData) buildMaps();
        fullMap.setPlayer(player.x, player.z, player.heading);
        fullMap.collectibles = collectibles;
        fullMap.show();
        root.classList.add('is-map');
        sfx('map');
      },
      hide() { fullMap.hide(); root.classList.remove('is-map'); sfx('map'); },
    },
    dest: {
      show() { openShell(destShell); destBoard.reveal(); sfx('flap'); setTimeout(() => destBoard.focusFirst(), 60); },
      hide() { closeShell(destShell); sfx('close'); },
    },
    cond: {
      show() { cond.sync(); cond.setHour(lastHour); openShell(condShell); sfx('open'); setTimeout(() => condShell.card.focus({ preventScroll: true }), 60); },
      hide() { closeShell(condShell); sfx('close'); },
    },
  };
  function openShell(s) { s.el.inert = false; s.el.setAttribute('aria-hidden', 'false'); s.el.classList.add('is-open'); root.classList.add('is-ovl'); }
  function closeShell(s) {
    s.el.classList.remove('is-open'); s.el.setAttribute('aria-hidden', 'true'); s.el.inert = true;
    if (document.activeElement && s.el.contains(document.activeElement)) document.activeElement.blur();
  }

  /** Opens one overlay (closing any other) or closes all with null. Returns the open overlay name. */
  function setOverlay(name) {
    if (name && !OVL[name]) return current;
    if (name === current) return current;
    if (name && menuOpen) return current;
    const wasOpen = !!current;
    if (current) OVL[current].hide();
    current = name || null;
    if (current) {
      try { document.exitPointerLock?.(); } catch { /* ignore */ }
      OVL[current].show();
    } else root.classList.remove('is-ovl');
    const open = !!current;
    if (open !== wasOpen) {
      for (const cb of mapCbs) { try { cb(open); } catch (e) { console.error(e); } }
      window.dispatchEvent(new CustomEvent('ui:mapchange', { detail: { open, overlay: current } }));
    }
    return current;
  }
  const toggle = (name, force) => {
    const want = force == null ? current !== name : !!force;
    if (want) setOverlay(name); else if (current === name) setOverlay(null);
    return current === name;
  };
  function toggleMap(force) { return toggle('map', force); }

  if (mapKey) {
    const KEYS = { KeyM: 'map', KeyJ: 'dest', KeyO: 'cond' };
    window.addEventListener('keydown', (e) => {
      const name = KEYS[e.code];
      if ((!name && e.code !== 'KeyH') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target, tag = (t && t.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable) return;
      if (menuOpen) return;
      if (e.code === 'KeyH') { settings.set('cheatSheet', !(settings.get('cheatSheet') ?? false)); sfx('toggle'); return; }
      toggle(name);
    });
  }
  window.addEventListener('keydown', (e) => {
    if (current !== 'map') return;
    if (e.key === '+' || e.key === '=') fullMap.zoomBy(1.3);
    else if (e.key === '-' || e.key === '_') fullMap.zoomBy(1 / 1.3);
    else if (e.key === 'c' || e.key === 'C') fullMap.center();
  });

  let resizeQueued = false;
  window.addEventListener('resize', () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => { resizeQueued = false; minimap.resize(); if (fullMap.open) fullMap.resize(); });
  });

  // ---------------------------------------------------------------- public API
  const ui = {
    setProgress: (frac, text) => menu.setProgress(frac, text),
    setReady: () => { menu.setReady(); root.classList.add('is-ready'); if (campusData && !pre && buildTimer) buildMaps(); },
    onPlay: (cb) => menu.onPlay(cb),
    showMenu(paused = true) {
      if (current) setOverlay(null);
      menuOpen = true;
      root.classList.add('is-menu');
      menu.show(paused);
    },
    hideMenu() {
      menuOpen = false;
      root.classList.remove('is-menu');
      menu.hide();
      requestAnimationFrame(() => minimap.resize());
      if (firstPlay) {
        firstPlay = false;
        hints.intro(9000);
        setTimeout(() => keysCard.pulse(), 700);
      }
    },
    isMenuOpen: () => menuOpen,
    setCollectibles(found, total) {
      menu.setCollectibles(found, total);
      hud.setCollectibles(found, total);
    },
    toast: (text, seconds = 3) => hud.toast(text, seconds),
    setLabel: (name) => hud.setLabel(name),
    setPrompt: (text) => hud.setPrompt(text),
    updateHUD(st = {}) {
      const { x, z, heading, hour, weather, tempC, fps, firstPerson: fp, altitude, speed } = st;
      if (Number.isFinite(x)) player.x = x;
      if (Number.isFinite(z)) player.z = z;
      if (Number.isFinite(heading)) player.heading = heading;
      if (Number.isFinite(hour)) lastHour = hour;
      if (typeof fp === 'boolean' && fp !== firstPerson) { firstPerson = fp; hud.setCrosshair(fp); }
      if (menuOpen) return;
      hud.setHeading(player.heading);
      hud.setClock(hour);
      hud.setWeather(weather, tempC);
      hud.setFps(fps, performance.now());
      if (altitude !== undefined || speed !== undefined) hud.setAir(altitude, speed);
      if (current === 'cond') cond.setHour(lastHour);
      if (fullMap.open) fullMap.setPlayer(player.x, player.z, player.heading);
      else if (settings.get('showMinimap')) {
        if (!pre && campusData && buildTimer) buildMaps();
        minimap.draw(player.x, player.z, player.heading, collectibles);
      }
    },
    setInfo: (info) => menu.setInfo(info),
    markCollectibles(list) {
      collectibles = Array.isArray(list) ? list : [];
      fullMap.collectibles = collectibles;
      minimap.dirty = true;
    },
    handleEscape() {
      if (current) { setOverlay(null); return true; }
      return menu.handleEscape();
    },
    setData,
    setDestinations(list) {
      menu.setDestinations(list);
      destBoard.setList(list);
    },
    setGadget: (g) => { hud.setGadget(g || {}); hints.setGadget(g || {}); },
    setPhotoHints: (v) => hints.setPhoto(v),
    setHudVisible(v) { root.classList.toggle('is-hud-hidden', !v); },
    setCameraMode(mode) { firstPerson = mode === 'first'; hud.setCrosshair(firstPerson); },
    // extras
    toggleMap,
    toggleDestinations: (force) => toggle('dest', force),
    toggleConditions: (force) => toggle('cond', force),
    /** True while ANY pointer-releasing overlay is open (map, destinations, conditions). */
    isMapOpen: () => !!current,
    isOverlayOpen: () => !!current,
    overlay: () => current,
    onMapToggle(cb) { if (typeof cb === 'function') mapCbs.push(cb); },
    openPanel: (id) => menu.openPanel(id),
    closePanel: () => menu.closePanel(),
    root,
  };
  return ui;
}

export default createUI;
