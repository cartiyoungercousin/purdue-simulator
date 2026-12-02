// PURDUE SIMULATOR — UI entry. See ARCHITECTURE.md "UI API".
import { QUALITY, DEFAULTS } from '../core/settings.js';
import { h } from './dom.js';
import { createMenu } from './menu.js';
import { createHUD } from './hud.js';
import { Minimap, FullMap } from './minimap.js';
import { buildCampusModel, prerenderCampus } from './campusMap.js';

/**
 * @param {{ settings: any, data?: any, mapKey?: boolean }} opts
 *   mapKey (default true): the UI listens for 'M' itself to toggle the full map while the HUD is visible.
 */
export function createUI({ settings, data = null, mapKey = true } = {}) {
  const root = document.getElementById('ui') || document.body.appendChild(h('div', { id: 'ui' }));
  root.classList.add('pu-root');

  const menu = createMenu({ settings, QUALITY, DEFAULTS });
  const minimap = new Minimap();
  const hud = createHUD(minimap.el);
  const mapCbs = [];
  const fullMap = new FullMap({ onClose: () => toggleMap(false) });
  root.append(hud.el, fullMap.el, menu.el);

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
    } catch (e) {
      console.warn('[ui] map build failed', e);
    }
  }
  function setData(d) {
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
  };
  settings.onChange?.((k, v) => {
    if (k === 'camera') firstPerson = v === 'first';
    applySettings();
  hud.setGadget({ active: 'walk', fuel: 1, flying: false });
  });
  applySettings();

  // ---------------------------------------------------------------- state
  let menuOpen = true;
  let collectibles = [];
  const player = { x: 0, z: 0, heading: 0 };
  root.classList.add('is-menu');

  function toggleMap(force) {
    const open = force == null ? !fullMap.open : !!force;
    if (open === fullMap.open) return fullMap.open;
    if (open) {
      if (menuOpen) return false;
      if (!pre && campusData) buildMaps();
      fullMap.setPlayer(player.x, player.z, player.heading);
      fullMap.collectibles = collectibles;
      try { document.exitPointerLock?.(); } catch { /* ignore */ }
      fullMap.show();
      root.classList.add('is-map');
    } else {
      fullMap.hide();
      root.classList.remove('is-map');
    }
    for (const cb of mapCbs) { try { cb(open); } catch (e) { console.error(e); } }
    try { window.dispatchEvent(new CustomEvent('ui:sfx', { detail: { name: 'map' } })); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('ui:mapchange', { detail: { open } }));
    return open;
  }

  if (mapKey) {
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target, tag = (t && t.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable) return;
      if (menuOpen && !fullMap.open) return;
      toggleMap();
    });
  }
  window.addEventListener('keydown', (e) => {
    if (!fullMap.open) return;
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
      if (fullMap.open) toggleMap(false);
      menuOpen = true;
      root.classList.add('is-menu');
      menu.show(paused);
    },
    hideMenu() {
      menuOpen = false;
      root.classList.remove('is-menu');
      menu.hide();
      requestAnimationFrame(() => minimap.resize());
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
      if (typeof fp === 'boolean' && fp !== firstPerson) { firstPerson = fp; hud.setCrosshair(fp); }
      if (menuOpen) return;
      hud.setHeading(player.heading);
      hud.setClock(hour);
      hud.setWeather(weather, tempC);
      hud.setFps(fps, performance.now());
      if (altitude !== undefined || speed !== undefined) hud.setAir(altitude, speed);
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
      if (fullMap.open) { toggleMap(false); return true; }
      return menu.handleEscape();
    },
    setData,
    setGadget: (g) => hud.setGadget(g || {}),
    setHudVisible(v) { root.classList.toggle('is-hud-hidden', !v); },
    setCameraMode(mode) { firstPerson = mode === 'first'; hud.setCrosshair(firstPerson); },
    // extras
    toggleMap,
    isMapOpen: () => fullMap.open,
    onMapToggle(cb) { if (typeof cb === 'function') mapCbs.push(cb); },
    openPanel: (id) => menu.openPanel(id),
    closePanel: () => menu.closePanel(),
    root,
  };
  return ui;
}

export default createUI;
