// In-game HUD: compass, counter, toasts, label, prompt, clock/weather, FPS, crosshair, minimap host.
import { h, setText, fmtHour, splitName } from './dom.js';
import { TRAIN_ICON, weatherIcon } from './icons.js';

const CARD = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

function compassTrack() {
  const track = h('div', { class: 'pu-compass-track' });
  for (let d = -180; d <= 540; d += 5) {
    const deg = ((d % 360) + 360) % 360;
    const left = ((d + 180) / 720) * 100;
    const card = CARD[deg];
    const cls = card ? (card.length === 1 ? 'pu-ct is-card' : 'pu-ct is-inter') : deg % 15 === 0 ? 'pu-ct is-mid' : 'pu-ct';
    const t = h('span', { class: cls, style: { left: `${left}%` } });
    if (card) t.append(h('b', { text: card }));
    else if (deg % 15 === 0) t.append(h('em', { text: String(deg) }));
    track.append(t);
  }
  return track;
}

export function createHUD(minimapEl) {
  const counterNum = h('span', { class: 'pu-count-num', text: '0' });
  const counterTot = h('span', { class: 'pu-count-tot', text: '12' });
  const counter = h('div', { class: 'pu-hud-counter' },
    h('span', { class: 'pu-count-ico', html: TRAIN_ICON }),
    h('span', { class: 'pu-count-lbl', text: 'TRAINS' }),
    h('span', { class: 'pu-count-val' }, counterNum, h('span', { class: 'pu-count-sep', text: '/' }), counterTot));
  const toasts = h('div', { class: 'pu-toasts', 'aria-live': 'polite' });

  const track = compassTrack();
  const bearing = h('span', { class: 'pu-compass-deg', text: '000°' });
  const compass = h('div', { class: 'pu-compass', 'aria-hidden': 'true' },
    h('div', { class: 'pu-compass-window' }, track),
    h('span', { class: 'pu-compass-caret' }), bearing);

  const clockT = h('span', { class: 'pu-ro-time', text: '--:--' });
  const wxIco = h('span', { class: 'pu-ro-ico' });
  const wxT = h('span', { class: 'pu-ro-wx', text: '' });
  const fps = h('div', { class: 'pu-fps', hidden: true }, h('span', { text: '--' }), h('small', { text: 'FPS' }));
  const fpsT = fps.firstChild;
  const readout = h('div', { class: 'pu-readout' }, h('div', { class: 'pu-ro-row' }, clockT), h('div', { class: 'pu-ro-row pu-ro-sub' }, wxIco, wxT), fps);

  const labelName = h('div', { class: 'pu-label-name' });
  const labelCode = h('div', { class: 'pu-label-code' });
  const label = h('div', { class: 'pu-label', 'aria-live': 'polite' }, h('span', { class: 'pu-label-rule' }), labelName, labelCode);

  const promptKey = h('kbd', { class: 'pu-prompt-key' });
  const promptTxt = h('span', { class: 'pu-prompt-txt' });
  const prompt = h('div', { class: 'pu-prompt' }, promptKey, promptTxt);

  const crosshair = h('div', { class: 'pu-crosshair', 'aria-hidden': 'true' });

  // ---- gadget hotbar
  const GADGETS = [
    ['walk', '1', 'WALK', '<circle cx="12" cy="4.6" r="2"/><path d="M12 7.5 L10.6 13 L13.6 16 L14.6 21 M10.6 13 L8.6 21 M11.6 9 L8 11.5 M12 9 L15.6 11.6"/>'],
    ['jetpack', '2', 'JETPACK', '<rect x="6" y="4" width="5" height="11" rx="2.5"/><rect x="13" y="4" width="5" height="11" rx="2.5"/><path d="M11 7 H13 M7.5 15 L8.5 19.5 L9.5 15 M14.5 15 L15.5 19.5 L16.5 15"/>'],
    ['glider', '3', 'GLIDER', '<path d="M2 14 L12 6 L22 14 L12 11.5 Z"/><path d="M12 11.5 V17 M9.5 19 L12 17 L14.5 19"/>'],
    ['board', '4', 'SKATEBOARD', '<path d="M2.5 12.5 Q3 14.5 5.5 14.5 H18.5 Q21 14.5 21.5 12.5"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'],
    ['plane', '5', 'PLANE', '<path d="M12 2.5 C12.9 2.5 13.2 3.6 13.2 5 V9.5 L21.5 12.5 V14 L13.2 12.6 V17.5 L15.8 19.3 V20.6 L12 19.8 L8.2 20.6 V19.3 L10.8 17.5 V12.6 L2.5 14 V12.5 L10.8 9.5 V5 C10.8 3.6 11.1 2.5 12 2.5 Z"/>'],
    ['bike', '6', 'BIKE', '<circle cx="5.5" cy="16" r="3.6"/><circle cx="18.5" cy="16" r="3.6"/><path d="M5.5 16 L9 9.5 H15.5 L18.5 16 M9 9.5 L12 16 L15.5 9.5 M8 7.5 H10.5 M15 7 L16.5 6.5"/>'],
    ['scooter', '7', 'SCOOTER', '<path d="M15.5 4 H19 M17 4 L18.6 17 M4 17 H15.5"/><circle cx="5" cy="18" r="2"/><circle cx="18.6" cy="18" r="2"/>'],
  ];
  const slots = {};
  const fuelBar = h('i');
  const fuel = h('span', { class: 'pu-fuel', title: 'Jetpack fuel' }, fuelBar);
  const gadgets = h('div', { class: 'pu-gadgets', role: 'toolbar', 'aria-label': 'Gadgets' },
    GADGETS.map(([id, key, label, ico]) => {
      const b = h('button', { class: 'pu-gslot', type: 'button', dataset: { id }, 'aria-label': label,
        onclick: () => window.dispatchEvent(new CustomEvent('ui:gadget', { detail: { id } })) },
        h('kbd', { text: key }),
        h('span', { class: 'pu-gslot-ico', html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ico}</svg>` }),
        h('span', { class: 'pu-gslot-lbl', text: label }),
        id === 'jetpack' ? fuel : null);
      slots[id] = b;
      return b;
    }));
  const altT = h('b', { text: '0' });
  const spdT = h('b', { text: '0' });
  const kmhT = h('small', { text: '0 km/h' });
  const air = h('div', { class: 'pu-air', 'aria-hidden': 'true' },
    h('div', { class: 'pu-air-cell' }, h('span', { text: 'ALT' }), altT, h('em', { text: 'm' })),
    h('div', { class: 'pu-air-cell' }, h('span', { text: 'SPD' }), spdT, h('em', { text: 'm/s' }), kmhT));
  const bottom = h('div', { class: 'pu-hud-bc' }, air, gadgets);

  const el = h('div', { class: 'pu-hud' },
    compass,
    h('div', { class: 'pu-hud-tr' }, counter, toasts),
    h('div', { class: 'pu-hud-tl' }, readout),
    h('div', { class: 'pu-hud-bl' }, minimapEl),
    label, prompt, crosshair, bottom);

  // ---------------------------------------------------------------- state
  let lastBearing = NaN, lastClock = '', lastWx = '', lastFpsT = 0, lastFps = '', curLabel = null, labelTimer = 0, curPrompt = null;

  function setHeading(heading) {
    let b = (-heading * 180) / Math.PI;
    b = ((b % 360) + 360) % 360;
    if (Math.abs(b - lastBearing) < 0.04) return;
    lastBearing = b;
    track.style.transform = `translate3d(${(-(b + 180) / 720 * 100).toFixed(3)}%,0,0)`;
    const r = Math.round(b) % 360;
    const card = CARD[Math.round(b / 45) * 45 % 360];
    setText(bearing, `${String(r).padStart(3, '0')}° ${card}`);
  }

  function setClock(hour) {
    if (hour == null || !Number.isFinite(hour)) return;
    const t = fmtHour(hour);
    if (t !== lastClock) { lastClock = t; clockT.textContent = t; }
  }

  function setWeather(weather, tempC) {
    if (weather == null && tempC == null) return;
    const key = `${weather}|${tempC == null ? '' : Math.round(tempC)}`;
    if (key === lastWx) return;
    lastWx = key;
    const w = weather || '';
    wxIco.innerHTML = w ? weatherIcon(w) : '';
    const tc = tempC == null || !Number.isFinite(tempC) ? '' : `${Math.round(tempC)}°C · ${Math.round(tempC * 9 / 5 + 32)}°F`;
    wxT.textContent = [w.toUpperCase(), tc].filter(Boolean).join('  ·  ');
  }

  function setFps(v, now) {
    if (v == null || fps.hidden) return;
    if (now - lastFpsT < 250) return;
    lastFpsT = now;
    const s = String(Math.round(v));
    if (s !== lastFps) {
      lastFps = s; fpsT.textContent = s;
      fps.dataset.level = v >= 50 ? 'ok' : v >= 30 ? 'mid' : 'low';
    }
  }

  function setLabel(name) {
    const n = name || null;
    if (n === curLabel) return;
    curLabel = n;
    clearTimeout(labelTimer);
    const apply = () => {
      if (!n) return;
      const { name: nm, code } = splitName(n);
      labelName.textContent = nm;
      labelCode.textContent = code ? `BUILDING · ${code}` : 'PURDUE UNIVERSITY';
      label.classList.add('is-on');
    };
    if (label.classList.contains('is-on')) {
      label.classList.remove('is-on');
      if (n) labelTimer = setTimeout(apply, 260);
    } else apply();
  }

  function setPrompt(text) {
    const t = text || null;
    if (t === curPrompt) return;
    curPrompt = t;
    if (!t) { prompt.classList.remove('is-on'); return; }
    const m = /^\s*\[([^\]]+)\]\s*(.*)$/.exec(t);
    promptKey.textContent = m ? m[1] : 'E';
    promptTxt.textContent = m ? m[2] : t;
    prompt.classList.add('is-on');
  }

  function toast(text, seconds = 3) {
    const t = h('div', { class: 'pu-toast' }, h('span', { class: 'pu-toast-rule' }), h('span', { class: 'pu-toast-txt', text }));
    toasts.prepend(t);
    while (toasts.children.length > 4) toasts.lastChild.remove();
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('is-in')));
    setTimeout(() => {
      t.classList.remove('is-in'); t.classList.add('is-out');
      setTimeout(() => t.remove(), 450);
    }, Math.max(0.8, seconds) * 1000);
  }

  function setCollectibles(found, total) {
    setText(counterNum, String(found));
    setText(counterTot, String(total));
    counter.classList.toggle('is-complete', total > 0 && found >= total);
    counter.classList.remove('is-bump');
    void counter.offsetWidth;
    counter.classList.add('is-bump');
  }

  let gActive = null, gFuel = -1, gLow = null, gFly = null, airOn = false, lastAlt = '', lastSpd = '';
  function setGadget({ active, fuel: f, flying } = {}) {
    if (active && active !== gActive) {
      gActive = active;
      for (const id in slots) slots[id].classList.toggle('is-active', id === active);
    }
    if (typeof f === 'number' && Number.isFinite(f)) {
      const v = Math.max(0, Math.min(1, f));
      if (Math.abs(v - gFuel) > 0.004) { gFuel = v; fuelBar.style.transform = `scaleX(${v.toFixed(3)})`; }
      const low = v < 0.2;
      if (low !== gLow) { gLow = low; fuel.classList.toggle('is-low', low); }
    }
    if (typeof flying === 'boolean' && flying !== gFly) { gFly = flying; gadgets.classList.toggle('is-flying', flying); }
  }
  function setAir(altitude, speed) {
    const alt = Number.isFinite(altitude) ? altitude : 0;
    const spd = Number.isFinite(speed) ? speed : 0;
    const want = airOn ? (alt > 0.8 || spd > 6.5) : (alt > 1.5 || spd > 8);
    if (want !== airOn) { airOn = want; air.classList.toggle('is-on', want); el.classList.toggle('has-air', want); }
    if (!airOn) return;
    const a = String(Math.round(alt));
    if (a !== lastAlt) { lastAlt = a; altT.textContent = a; }
    const sp = spd.toFixed(1);
    if (sp !== lastSpd) { lastSpd = sp; spdT.textContent = sp; kmhT.textContent = `${Math.round(spd * 3.6)} km/h`; }
  }

  return {
    setGadget, setAir,
    el, setHeading, setClock, setWeather, setFps, setLabel, setPrompt, toast, setCollectibles,
    setFpsVisible(v) { fps.hidden = !v; lastFps = ''; },
    setLabelsVisible(v) { label.classList.toggle('is-suppressed', !v); },
    setCrosshair(v) { crosshair.classList.toggle('is-on', !!v); },
    setMinimapVisible(v) { minimapEl.classList.toggle('is-hidden', !v); },
  };
}
