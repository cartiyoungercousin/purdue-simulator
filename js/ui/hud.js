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

  const el = h('div', { class: 'pu-hud' },
    compass,
    h('div', { class: 'pu-hud-tr' }, counter, toasts),
    h('div', { class: 'pu-hud-tl' }, readout),
    h('div', { class: 'pu-hud-bl' }, minimapEl),
    label, prompt, crosshair);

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

  return {
    el, setHeading, setClock, setWeather, setFps, setLabel, setPrompt, toast, setCollectibles,
    setFpsVisible(v) { fps.hidden = !v; lastFps = ''; },
    setLabelsVisible(v) { label.classList.toggle('is-suppressed', !v); },
    setCrosshair(v) { crosshair.classList.toggle('is-on', !!v); },
    setMinimapVisible(v) { minimapEl.classList.toggle('is-hidden', !v); },
  };
}
