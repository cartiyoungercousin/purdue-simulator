// Conversation panel (talking to campus people) and overheard speech bubbles above NPC heads.
// Self-contained: builds its own DOM and injects its stylesheet on first use (matches the HUD look in css/ui.css:
// ink panel, gold rule, condensed type). Number keys 1-3 pick a reply while the panel is open (captured before the
// gadget shortcuts); E / walking away is handled by the crowd (js/world/life.js).
//   const dlg = createDialogue()
//   dlg.open({ name, sub, text, choices: [label...] }, onChoose(i))   dlg.close()   dlg.isOpen()
//   dlg.bubbles(list | null, camera, talkingAgent, groundY)   list = [{ a: {x, z, y, h, dist, inView}, text }]
import * as THREE from 'three';

const CSS = `
.pu-dlg { position: fixed; left: 50%; bottom: 7.5vh; transform: translate(-50%, 14px); width: min(36em, 86vw); z-index: 30; pointer-events: none;
  font-family: var(--cond, 'Barlow Condensed', 'Arial Narrow', sans-serif); color: var(--paper, #f1eadb); font-size: calc(var(--u, 14px) * 0.95);
  background: rgba(11, 11, 12, 0.84); border: 1px solid var(--line-2, rgba(207,185,145,.3)); border-left: 3px solid var(--rush, #daaa00);
  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); opacity: 0; transition: opacity .25s, transform .35s cubic-bezier(.22,.8,.24,1); }
.pu-dlg.is-on { opacity: 1; transform: translate(-50%, 0); }
.pu-dlg-head { display: flex; align-items: baseline; gap: .7em; padding: .7em 1em .1em; }
.pu-dlg-name { font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--gold, #cfb991); font-size: 1.05em; }
.pu-dlg-sub { color: var(--mute, rgba(241,234,219,.62)); font-size: .82em; letter-spacing: .05em; }
.pu-dlg-text { padding: .25em 1em .7em; line-height: 1.35; font-size: 1.12em; min-height: 1.4em; }
.pu-dlg-choices { display: flex; flex-direction: column; gap: .25em; padding: 0 1em .55em; }
.pu-dlg-choice { display: flex; gap: .65em; align-items: baseline; color: var(--paper, #f1eadb); opacity: .92; }
.pu-dlg-key { display: inline-block; min-width: 1.5em; text-align: center; font-family: var(--mono, monospace); font-size: .8em; padding: .05em .3em;
  border: 1px solid var(--gold, #cfb991); color: var(--gold, #cfb991); }
.pu-dlg-foot { padding: .35em 1em .6em; color: var(--dim, rgba(241,234,219,.4)); font-size: .78em; letter-spacing: .06em; border-top: 1px solid var(--hair, rgba(207,185,145,.16)); }
.pu-bubbles { position: fixed; inset: 0; pointer-events: none; z-index: 20; overflow: hidden; }
.pu-bubble { position: absolute; left: 0; top: 0; max-width: 15em; padding: .32em .65em; border-radius: .7em; white-space: normal; text-align: center;
  background: rgba(250, 247, 240, 0.93); color: #1a1917; font: 600 13px/1.25 var(--cond, 'Barlow Condensed', 'Arial Narrow', sans-serif); letter-spacing: .01em;
  box-shadow: 0 2px 6px rgba(0,0,0,.25); transform-origin: 50% 100%; transition: opacity .2s; will-change: transform; }
.pu-bubble::after { content: ''; position: absolute; left: 50%; bottom: -6px; margin-left: -6px; border: 6px solid transparent; border-bottom: 0; border-top-color: rgba(250,247,240,.93); }
.pu-bubble.is-me { background: rgba(207, 185, 145, 0.95); }
.pu-bubble.is-me::after { border-top-color: rgba(207,185,145,.95); }
`;

export function createDialogue() {
  const hasDOM = typeof document !== 'undefined' && !!document.body && typeof document.createElement === 'function';
  let root = null, nameEl, subEl, textEl, choicesEl, footEl, layer = null, onChoose = null, open = false, nChoices = 0;
  const pool = [];
  const ensure = () => {
    if (root || !hasDOM) return !!root;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    root = document.createElement('div'); root.className = 'pu-dlg';
    root.innerHTML = '<div class="pu-dlg-head"><span class="pu-dlg-name"></span><span class="pu-dlg-sub"></span></div><div class="pu-dlg-text"></div><div class="pu-dlg-choices"></div><div class="pu-dlg-foot"></div>';
    nameEl = root.querySelector('.pu-dlg-name'); subEl = root.querySelector('.pu-dlg-sub'); textEl = root.querySelector('.pu-dlg-text');
    choicesEl = root.querySelector('.pu-dlg-choices'); footEl = root.querySelector('.pu-dlg-foot');
    document.body.appendChild(root);
    layer = document.createElement('div'); layer.className = 'pu-bubbles'; document.body.appendChild(layer);
    // reply keys win over the gadget shortcuts while a conversation is open
    addEventListener('keydown', (e) => {
      if (!open || !nChoices) return;
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (!m) return;
      const i = +m[1] - 1;
      if (i >= nChoices) return;
      e.stopImmediatePropagation(); e.preventDefault();
      const cb = onChoose; if (cb) cb(i);
      dispatchEvent(new CustomEvent('ui:sfx', { detail: { kind: 'click' } }));
    }, true);
    return true;
  };
  const api = {
    isOpen: () => open,
    open(o, cb) {
      if (!ensure()) return;
      onChoose = cb; open = true;
      nameEl.textContent = o.name || ''; subEl.textContent = o.sub || ''; textEl.textContent = o.text || '';
      choicesEl.textContent = '';
      nChoices = (o.choices || []).length;
      (o.choices || []).forEach((c, i) => {
        const row = document.createElement('div'); row.className = 'pu-dlg-choice';
        const k = document.createElement('span'); k.className = 'pu-dlg-key'; k.textContent = String(i + 1);
        const t = document.createElement('span'); t.textContent = c;
        row.append(k, t); choicesEl.appendChild(row);
      });
      footEl.textContent = nChoices ? `[${nChoices > 1 ? `1–${nChoices}` : '1'}] reply · [E] say bye · walk away to leave` : '[E] say bye · walk away to leave';
      root.classList.add('is-on');
    },
    close() { if (!root) return; open = false; onChoose = null; nChoices = 0; root.classList.remove('is-on'); },
    bubbles(list, camera, talking, groundY = 0) {
      if (!hasDOM) return;
      if ((!list || !list.length) && !pool.some((b) => b.on)) return;
      if (!ensure()) return;
      const W = innerWidth, H = innerHeight;
      const hide = !list || !camera;
      // nearest in view first, at most 5
      const show = [];
      if (!hide) for (const sp of list) { const a = sp.a; if (a.inView && a.dist < 24 && a !== talking) show.push(sp); }
      show.sort((p, q) => p.a.dist - q.a.dist);
      show.length = Math.min(show.length, 5);
      while (pool.length < show.length) { const el = document.createElement('div'); el.className = 'pu-bubble'; el.style.opacity = '0'; layer.appendChild(el); pool.push({ el, on: false, text: '' }); }
      const v = api._v || (api._v = new THREE.Vector3());
      const placed = [];                                    // screen rects already used: nearer bubbles win, others stack above
      for (let i = 0; i < pool.length; i++) {
        const b = pool[i], sp = show[i];
        if (!sp) { if (b.on) { b.on = false; b.el.style.opacity = '0'; } continue; }
        const a = sp.a;
        v.set(a.x, (a.y || groundY) + 1.95 * (a.h || 1) + (a.pose === 2 || a.pose === 4 ? -0.45 : 0), a.z).project(camera);
        if (v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.2) { if (b.on) { b.on = false; b.el.style.opacity = '0'; } continue; }
        if (b.text !== sp.text) { b.text = sp.text; b.el.textContent = sp.text; }
        const sx = (v.x * 0.5 + 0.5) * W, s = Math.max(0.7, Math.min(1.15, 9 / Math.max(4, a.dist)));
        let sy = (-v.y * 0.5 + 0.5) * H;
        const bw = Math.min(15 * 13, sp.text.length * 6.4 + 20) * s, bh = (sp.text.length > 30 ? 40 : 24) * s;
        for (let k = 0; k < placed.length; k++) {
          const r = placed[k];
          if (Math.abs(r[0] - sx) < (r[2] + bw) / 2 && sy > r[1] - r[3] && sy - bh < r[1]) { sy = r[1] - r[3] - 6; k = -1; }
        }
        placed.push([sx, sy, bw, bh]);
        b.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%) scale(${s.toFixed(3)})`;
        if (!b.on) { b.on = true; b.el.style.opacity = '1'; }
      }
    },
  };
  return api;
}
