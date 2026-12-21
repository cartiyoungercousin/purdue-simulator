// Conversation panel (talking to campus people) and overheard speech bubbles above NPC heads.
// Self-contained: builds its own DOM and injects its stylesheet on first use (a name tag on notebook
// paper, using the type and paper from css/ui.css). Number keys 1-3 pick a reply while the panel is open (captured before the
// gadget shortcuts); E / walking away is handled by the crowd (js/world/life.js).
//   const dlg = createDialogue()
//   dlg.open({ name, sub, text, choices: [label...] }, onChoose(i))   dlg.close()   dlg.isOpen()
//   dlg.bubbles(list | null, camera, talkingAgent, groundY)   list = [{ a: {x, z, y, h, dist, inView}, text }]
import * as THREE from 'three';

const CSS = `
.pu-dlg { position: fixed; left: 50%; bottom: calc(var(--u, 14px) * 8.2); transform: translate(-50%, 18px) rotate(.6deg); width: min(38em, 88vw); z-index: 30; pointer-events: none;
  font-family: var(--sign); color: var(--ink); font-size: calc(var(--u, 14px) * 1.02); opacity: 0; transition: opacity .2s, transform .35s cubic-bezier(.2,1.3,.4,1); filter: drop-shadow(0 9px 12px rgba(20,12,4,.42)); }
.pu-dlg.is-on { opacity: 1; transform: translate(-50%, 0) rotate(-.4deg); }
.pu-dlg-page { padding: 3.3em 1.5em .75em; border-radius: 3px 3px 5px 5px; background: var(--tx-paper), linear-gradient(90deg, transparent 0 1em, rgba(190,70,50,.32) 1em calc(1em + 1.5px), transparent 0), #fcfaf2; }
.pu-dlg-tag { position: absolute; left: 1.6em; top: -1.15em; min-width: 10.5em; transform: rotate(-2.6deg); border-radius: .5em; overflow: hidden; background: #fffef9; box-shadow: 0 2px 4px rgba(20,12,4,.35); text-align: center; border: 2px solid #221c17; }
.pu-dlg-tag small { display: block; padding: .3em 1em .22em; background: #221c17; color: var(--gold); font: 400 .72em/1.1 var(--varsity); letter-spacing: .05em; }
.pu-dlg-name { display: block; padding: .18em .8em .05em; font: 700 1.55em/1.25 var(--hand); color: #27406b; white-space: nowrap; }
.pu-dlg-sub { position: absolute; right: 1.6em; top: 1.1em; max-width: 52%; color: #7b684b; font: 400 1em/1.2 var(--hand); text-align: right; }
.pu-dlg-text { line-height: 1.4; font-size: 1.16em; font-weight: 600; min-height: 1.4em; padding: 0 .2em .55em .4em; }
.pu-dlg-choices { display: flex; flex-direction: column; gap: .34em; padding: 0 0 .5em .4em; }
.pu-dlg-choice { display: flex; gap: .65em; align-items: center; font: 400 1.1em/1.25 var(--hand); color: #27406b; }
.pu-dlg-foot { padding: .45em 0 .1em .4em; color: #7b684b; font-size: .84em; border-top: 1.5px dashed rgba(90,66,34,.35); }
body:has(.pu-dlg.is-on) :is(.pu-prompt, .pu-label, .pu-hints) { opacity: 0 !important; }
@media (max-width: 700px) { .pu-dlg { bottom: 13.5em; width: 92vw; } .pu-dlg-sub { font-size: .9em; } }
@media (pointer: coarse) { .pu-dlg.is-on .pu-dlg-choice { pointer-events: auto; padding: .35em 0; } }
.pu-bubbles { position: fixed; inset: 0; pointer-events: none; z-index: 20; overflow: hidden; }
.pu-root:is(.is-map, .is-ovl, .is-menu) ~ .pu-bubbles { display: none; }
.pu-bubble { position: absolute; left: 0; top: 0; max-width: 15.5em; padding: .3em .75em .22em; border-radius: 1.1em; white-space: normal; text-align: center; background: #fffdf6; color: #241e19;
  border: 2px solid #241e19; font: 700 14px/1.22 var(--hand); transform-origin: 50% 100%; transition: opacity .2s; will-change: transform; }
.pu-bubble::before, .pu-bubble::after { content: ''; position: absolute; left: 50%; border: 8px solid transparent; border-bottom: 0; }
.pu-bubble::before { bottom: -10px; margin-left: -8px; border-top-color: #241e19; }
.pu-bubble::after { bottom: -6px; margin-left: -6px; border-width: 6px; border-bottom: 0; border-top-color: #fffdf6; }
.pu-bubble.is-me { background: #f3dc9b; }
.pu-bubble.is-me::after { border-top-color: #f3dc9b; }
`;

export function createDialogue() {
  const hasDOM = typeof document !== 'undefined' && !!document.body && typeof document.createElement === 'function';
  let root = null, nameEl, subEl, textEl, choicesEl, footEl, layer = null, onChoose = null, open = false, nChoices = 0;
  const pool = [];
  const ensure = () => {
    if (root || !hasDOM) return !!root;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    root = document.createElement('div'); root.className = 'pu-dlg';
    root.innerHTML = '<div class="pu-dlg-page"><span class="pu-dlg-sub"></span><div class="pu-dlg-text"></div><div class="pu-dlg-choices"></div><div class="pu-dlg-foot"></div></div><div class="pu-dlg-tag"><small>Hello, my name is</small><span class="pu-dlg-name"></span></div>';
    nameEl = root.querySelector('.pu-dlg-name'); subEl = root.querySelector('.pu-dlg-sub'); textEl = root.querySelector('.pu-dlg-text');
    choicesEl = root.querySelector('.pu-dlg-choices'); footEl = root.querySelector('.pu-dlg-foot');
    document.body.appendChild(root);
    layer = document.createElement('div'); layer.className = 'pu-bubbles'; document.body.appendChild(layer);
    choicesEl.addEventListener('click', (e) => { const i = [...choicesEl.children].indexOf(e.target.closest('.pu-dlg-choice')); if (open && i >= 0 && i < nChoices && onChoose) onChoose(i); });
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
        const k = document.createElement('kbd'); k.className = 'pu-dlg-key'; k.textContent = String(i + 1);
        const t = document.createElement('span'); t.textContent = c;
        row.append(k, t); choicesEl.appendChild(row);
      });
      footEl.textContent = matchMedia('(pointer: coarse)').matches ? (nChoices ? 'Tap an answer, or just wander off.' : 'Wander off whenever you like.') : nChoices ? `Press ${nChoices > 1 ? `1 to ${nChoices}` : '1'} to answer, E to say bye, or just wander off.` : 'Press E to say bye, or just wander off.';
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
        let sx = (v.x * 0.5 + 0.5) * W; const s = Math.max(0.7, Math.min(1.15, 9 / Math.max(4, a.dist)));
        let sy = (-v.y * 0.5 + 0.5) * H;
        const bw = Math.min(15 * 13, sp.text.length * 6.4 + 20) * s, bh = (sp.text.length > 30 ? 40 : 24) * s;
        if (sx > 0 && sx < W) sx = Math.max(bw / 2 + 14, Math.min(W - bw / 2 - 14, sx)); // whole line stays on narrow screens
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
