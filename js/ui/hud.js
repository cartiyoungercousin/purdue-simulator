// In-game HUD: brass compass, tower clock + weather patch, spotter's card, taped notes, campus place sign, key prompt,
// enamel mode pins, flight readout, minimap host.
import { h, setText, fmtHour, splitName } from './dom.js';
import { MODE_ICONS, weatherIcon, icon } from './icons.js';
import { spotterCard } from './sheet.js';
import { placeInfo } from './lore.js';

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
  const spot = spotterCard('is-hud');
  const counter = spot.el;
  const toasts = h('div', { class: 'pu-toasts', 'aria-live': 'polite' });

  const track = compassTrack();
  const bearing = h('span', { class: 'pu-compass-deg', text: '000°' });
  const compass = h('div', { class: 'pu-compass', 'aria-hidden': 'true' },
    h('div', { class: 'pu-compass-window' }, track),
    h('span', { class: 'pu-compass-caret' }), bearing);

  // the Bell Tower's clock face, with hands that keep campus time
  const face = h('span', { class: 'pu-ro-clock', 'aria-hidden': 'true', html: `<svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="28.5" fill="#9a7a3f" stroke="#1d1814" stroke-width="2"/><circle cx="30" cy="30" r="23.5" fill="#fbf6ea" stroke="#1d1814" stroke-width="1.4"/>${Array.from({ length: 12 }, (_, i) => `<path d="M30 9.5 V${i % 3 ? 12.5 : 15}" transform="rotate(${i * 30} 30 30)" stroke="#241e19" stroke-width="${i % 3 ? 1.6 : 3}"/>`).join('')}<path class="hh" d="M30 33 V18.5" stroke="#241e19" stroke-width="4" stroke-linecap="round"/><path class="mh" d="M30 34 V11.5" stroke="#241e19" stroke-width="2.6" stroke-linecap="round"/><circle cx="30" cy="30" r="2.6" fill="#daaa00" stroke="#241e19"/></svg>` });
  const hh = face.querySelector('.hh'), mh = face.querySelector('.mh');
  const clockT = h('span', { class: 'pu-ro-time', text: '--:--' });
  const wxIco = h('span', { class: 'pu-ro-ico' });
  const wxT = h('span', { class: 'pu-ro-wx', text: '' });
  const fps = h('div', { class: 'pu-fps', hidden: true }, h('span', { text: '--' }), h('small', { text: 'FPS' }));
  const fpsT = fps.firstChild;
  const readout = h('div', { class: 'pu-readout pu-cloth' }, face, h('div', { class: 'pu-ro-text' }, clockT, wxT, fps), wxIco);

  // place name: the campus building sign, black panel on a brick base with a limestone cap
  const labelName = h('div', { class: 'pu-sign-name' });
  const labelNote = h('div', { class: 'pu-sign-note' });
  const labelCode = h('div', { class: 'pu-sign-code' });
  const labelIco = h('span', { class: 'pu-patch', 'aria-hidden': 'true' });
  const label = h('div', { class: 'pu-label', 'aria-live': 'polite' },
    h('div', { class: 'pu-sign' }, labelIco, h('div', { class: 'pu-sign-txt' }, labelName, labelNote), labelCode),
    h('div', { class: 'pu-sign-base', 'aria-hidden': 'true' }));

  const promptKey = h('kbd', { class: 'pu-prompt-key' });
  const promptTxt = h('span', { class: 'pu-prompt-txt' });
  const tapE = () => { for (const t of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(t, { code: 'KeyE', key: 'e', bubbles: true })); }; // phones: tap the note instead of pressing E
  const prompt = h('div', { class: 'pu-prompt', onclick: tapE }, promptKey, promptTxt);

  const crosshair = h('div', { class: 'pu-crosshair', 'aria-hidden': 'true' });

  // ---- gadget hotbar
  const GADGETS = [
    ['walk', '1', 'Walk'], ['jetpack', '2', 'Jetpack'], ['glider', '3', 'Glider'], ['board', '4', 'Skateboard'],
    ['plane', '5', 'Plane'], ['bike', '6', 'Bike'], ['scooter', '7', 'Scooter'],
  ];
  const slots = {};
  const fuelBar = h('i');
  const fuel = h('span', { class: 'pu-fuel', title: 'Jetpack fuel' }, fuelBar);
  const gadgets = h('div', { class: 'pu-gadgets', role: 'toolbar', 'aria-label': 'Ways to get around' },
    GADGETS.map(([id, key, label]) => {
      const b = h('button', { class: 'pu-gslot', type: 'button', dataset: { id }, 'aria-label': label,
        onclick: () => window.dispatchEvent(new CustomEvent('ui:gadget', { detail: { id } })) },
        h('span', { class: 'pu-gslot-ico', html: MODE_ICONS[id] }),
        h('kbd', { text: key }),
        h('span', { class: 'pu-gslot-lbl', text: label }),
        id === 'jetpack' ? fuel : null);
      slots[id] = b;
      return b;
    }));
  const altT = h('b', { text: '0' });
  const spdT = h('b', { text: '0' });
  const kmhT = h('small', { text: '0 km/h' });
  const air = h('div', { class: 'pu-air pu-cloth', 'aria-hidden': 'true' },
    h('div', { class: 'pu-air-cell' }, h('span', { text: 'up' }), altT, h('em', { text: 'm' })),
    h('div', { class: 'pu-air-cell' }, h('span', { text: 'going' }), spdT, h('em', { text: 'm/s' }), kmhT));
  const bottom = h('div', { class: 'pu-hud-bc' }, air, gadgets);

  const el = h('div', { class: 'pu-hud' },
    compass,
    h('div', { class: 'pu-hud-tr' }, counter, toasts),
    h('div', { class: 'pu-hud-tl' }, readout),
    h('div', { class: 'pu-hud-bl' }, minimapEl),
    label, prompt, crosshair, bottom);

  // ---------------------------------------------------------------- state
  let lastBearing = NaN, lastClock = '', lastWx = '', lastFpsT = 0, lastFps = '', curLabel = null, labelTimer = 0, labelHide = 0, curPrompt = null;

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
    if (t !== lastClock) {
      lastClock = t; clockT.textContent = t;
      hh.setAttribute('transform', `rotate(${((hour % 12) * 30).toFixed(1)} 30 30)`); mh.setAttribute('transform', `rotate(${((hour % 1) * 360).toFixed(1)} 30 30)`);
    }
  }

  function setWeather(weather, tempC) {
    if (weather == null && tempC == null) return;
    const key = `${weather}|${tempC == null ? '' : Math.round(tempC)}`;
    if (key === lastWx) return;
    lastWx = key;
    const w = weather || '';
    wxIco.innerHTML = w ? weatherIcon(w) : '';
    const tc = tempC == null || !Number.isFinite(tempC) ? '' : `${Math.round(tempC * 9 / 5 + 32)}°F / ${Math.round(tempC)}°C`;
    wxT.textContent = [w && w[0].toUpperCase() + w.slice(1), tc].filter(Boolean).join(', ');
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
    clearTimeout(labelHide);
    const apply = () => {
      if (!n) return;
      let { name: nm, code } = splitName(n);
      if (!code) { const m = /\s*[·•]\s*([A-Z0-9]{2,5})$/.exec(nm); if (m) { code = m[1]; nm = nm.slice(0, m.index); } }
      labelName.textContent = nm;
      const info = placeInfo(n);
      labelIco.innerHTML = icon(info.icon); labelNote.textContent = info.note;
      labelCode.textContent = code; labelCode.hidden = !code;
      label.classList.add('is-on');
      labelHide = setTimeout(() => label.classList.remove('is-on'), 5000); // say where you are, then get out of the way
    };
    if (label.classList.contains('is-on')) {
      label.classList.remove('is-on');
      if (n) labelTimer = setTimeout(apply, 260);
    } else apply();
  }
  let lastFound = null, spotHide = 0;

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

  let toastN = 0;
  const TOAST_ICONS = [[/welcome/i, 'tower'], [/crash/i, 'plane'], [/bell|strikes/i, 'bell'], [/train|special|whistle/i, 'train'], [/photo/i, 'camera'], [/time|clock|hour/i, 'clock'], [/graphics|fps/i, 'wrench'], [/plane|runway|klaf|throttle|stall|land/i, 'plane'], [/glid/i, 'glider'], [/camera|view/i, 'eye'], [/touchdown|yard|kickoff/i, 'football'], [/three|basket|tip-?off/i, 'basketball']];
  const toastIcon = (text) => { const a = /^Arrived: (.*)/.exec(text); if (a) return placeInfo(a[1]).icon; const hit = TOAST_ICONS.find(([re]) => re.test(text)); return hit ? hit[1] : 'note'; };
  function toast(text, seconds = 3) {
    const t = h('div', { class: 'pu-toast', style: { '--r': `${((++toastN * 7) % 5 - 2) * 0.5}deg` } }, h('i', { class: 'pu-tape', 'aria-hidden': 'true' }), h('span', { class: 'pu-toast-ico', html: icon(toastIcon(text)) }), h('span', { class: 'pu-toast-txt', text: String(text).replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '') }));
    toasts.prepend(t);
    while (toasts.children.length > 4) toasts.lastChild.remove();
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('is-in')));
    setTimeout(() => {
      t.classList.remove('is-in'); t.classList.add('is-out');
      setTimeout(() => t.remove(), 450);
    }, Math.max(0.8, seconds) * 1000);
  }

  function setCollectibles(found, total) {
    spot.set(found, total);
    if (lastFound != null && found > lastFound) {
      counter.classList.add('is-on'); clearTimeout(spotHide);
      spotHide = setTimeout(() => counter.classList.remove('is-on'), 7000);
    }
    lastFound = found;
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
